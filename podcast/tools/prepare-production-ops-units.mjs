#!/usr/bin/env node
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { lanes } from './run-temporary-vm-lane.mjs'

// This prepares an offline installation payload. The deployment owner's existing
// idle/lock/backup transaction installs it; this tool never enables or starts units.
export const opsUnits = Object.freeze(['jcv-podcast@.service', 'jcv-podcast-postclose.timer',
  'jcv-podcast-lane-health.service', 'jcv-podcast-lane-health.timer'])
const pinPaths = ['jcv-podcast@.service.d/runtime-pin.conf', 'jcv-podcast-lane-health.service.d/runtime-pin.conf']
const digest = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
const need = (condition, code) => { if (!condition) throw Error(`OPS_UNITS_${code}`) }

function safePath(file, directory = false) {
  const absolute = path.resolve(file)
  let cursor = path.parse(absolute).root
  for (const component of absolute.slice(cursor.length).split(path.sep)) {
    cursor = path.join(cursor, component)
    const st = fs.lstatSync(cursor)
    need(!st.isSymbolicLink(), 'PATH_ALIAS')
    need(cursor === absolute && !directory ? st.isFile() : st.isDirectory(), 'PATH_TYPE')
  }
  return absolute
}

export function prepareOpsUnitPlan({ repoRoot = path.resolve(import.meta.dirname, '../..'), manifestSha, configSha } = {}) {
  for (const pin of [manifestSha, configSha]) need(/^[a-f0-9]{64}$/u.test(pin ?? ''), 'PIN_REQUIRED')
  safePath(repoRoot, true)
  const manifestBytes = fs.readFileSync(safePath(path.join(repoRoot, 'deploy/vm-runtime-manifest.json')))
  need(digest(manifestBytes) === manifestSha, 'MANIFEST_PIN_MISMATCH')
  const manifest = JSON.parse(manifestBytes)
  need(manifest.schema === 'podcast-vm-runtime/v1' && Array.isArray(manifest.files) && manifest.files.length, 'MANIFEST_INVALID')
  const seen = new Set()
  for (const row of manifest.files) {
    need(typeof row.path === 'string' && !path.isAbsolute(row.path)
      && row.path.split('/').every(p => p && p !== '.' && p !== '..') && !seen.has(row.path), 'MANIFEST_PATH')
    seen.add(row.path)
    need(digest(fs.readFileSync(safePath(path.join(repoRoot, row.path)))) === row.sha256, 'SOURCE_CHANGED')
  }
  for (const relative of [...opsUnits.map(n => `deploy/systemd-user-formal/${n}`),
    'podcast/tools/lane-health-watch.mjs', 'podcast/tools/lib/production-notify.mjs',
    'podcast/tools/run-temporary-vm-lane.mjs', 'podcast/tools/post-close-trigger.sh',
    'podcast/tools/prepare-production-ops-units.mjs']) {
    need(seen.has(relative), 'SOURCE_NOT_MANIFESTED')
  }
  const files = opsUnits.map(name => ({ path: name, mode: 0o644,
    bytes: fs.readFileSync(path.join(repoRoot, 'deploy/systemd-user-formal', name)) }))
  const pin = Buffer.from(`[Service]\nEnvironment=PODCAST_VM_MANIFEST_SHA256=${manifestSha}\nEnvironment=PODCAST_VM_CONFIG_SHA256=${configSha}\n`)
  for (const name of pinPaths) files.push({ path: name, mode: 0o600, bytes: pin })
  return { schema: 'podcast-production-ops-units/v1', manifest_sha256: manifestSha,
    config_sha256: configSha, files }
}

export function stageOpsUnits(plan, stageDir) {
  need(path.isAbsolute(stageDir), 'STAGE_ABSOLUTE_REQUIRED')
  safePath(path.dirname(stageDir), true)
  // Existing destinations (including dangling aliases) are never reused.
  fs.mkdirSync(stageDir, { mode: 0o700 })
  for (const file of plan.files) {
    const target = path.join(stageDir, file.path)
    fs.mkdirSync(path.dirname(target), { recursive: true, mode: 0o700 })
    fs.writeFileSync(target, file.bytes, { flag: 'wx', mode: file.mode })
  }
  return { schema: plan.schema, manifest_sha256: plan.manifest_sha256,
    config_sha256: plan.config_sha256, activation_performed: false, installation_pending: true,
    files: plan.files.map(f => ({ path: f.path, sha256: digest(f.bytes), mode: f.mode })) }
}

function properties(text) {
  const result = {}
  for (const line of text.trim().split('\n')) {
    const i = line.indexOf('=')
    need(i > 0, 'SYSTEMD_RESPONSE')
    const key = line.slice(0, i), value = line.slice(i + 1)
    if (Object.hasOwn(result, key)) {
      need(['TimersCalendar', 'TimersMonotonic'].includes(key), 'SYSTEMD_DUPLICATE_PROPERTY')
      result[key] += ` ${value}`
    } else result[key] = value
  }
  return result
}

const directives = (text, key) => [...text.matchAll(new RegExp(`^${key}=(.+)$`, 'gm'))].map(m => m[1])
const execArgs = text => [...(text ?? '').matchAll(/path=([^;]+);\s*argv\[\]=([^;]+);\s*ignore_errors=(yes|no)\s*;/gu)]
  .map(m => ({ path: m[1].trim(), argv: m[2].trim(), ignore_errors: m[3] }))

function systemctlRead(args) {
  const result = spawnSync('systemctl', ['--user', ...args],
    { encoding: 'utf8', timeout: 10000, maxBuffer: 1024 * 1024 })
  need(result.status === 0 && !result.error, 'SYSTEMD_SHOW_FAILED')
  return result.stdout
}

export function verifyInstalledOpsUnits(plan, { unitRoot = path.join(os.homedir(), '.config/systemd/user'),
  showEnvironment = () => systemctlRead(['show-environment']),
  show = name => systemctlRead(['show', name, '--no-pager',
    '--property=LoadState,NeedDaemonReload,FragmentPath,DropInPaths,Environment,EnvironmentFiles,UnsetEnvironment,ExecStartPre,ExecStart,ExecStopPost,Unit,TimersCalendar,TimersMonotonic,Persistent,ActiveState,UnitFileState,NextElapseUSecRealtime']) } = {}) {
  safePath(unitRoot, true)
  for (const file of plan.files) {
    const installed = safePath(path.join(unitRoot, file.path))
    need(fs.readFileSync(installed).equals(file.bytes), 'INSTALLED_BYTES_MISMATCH')
  }
  // Manager-inherited values are absent from `show <unit>`. Read them once,
  // inspect only keys, and never return or log their potentially secret values.
  for (const line of showEnvironment().split('\n').filter(Boolean)) {
    const key = /^([A-Za-z_][A-Za-z0-9_]*)=/u.exec(line)?.[1]
    need(key && !/^(PODCAST_|TELEGRAM_)/u.test(key), 'MANAGER_ENVIRONMENT')
  }
  const results = []
  const services = [...Object.keys(lanes).map(l => `jcv-podcast@${l}.service`), 'jcv-podcast-lane-health.service']
  for (const name of [...services, 'jcv-podcast-postclose.timer', 'jcv-podcast-lane-health.timer']) {
    const state = properties(show(name))
    need(state.LoadState === 'loaded' && state.NeedDaemonReload === 'no', 'LOADED_STATE')
    const template = name.startsWith('jcv-podcast@') ? 'jcv-podcast@.service' : name
    need(state.FragmentPath === path.join(unitRoot, template), 'LOADED_FRAGMENT')
    const source = plan.files.find(f => f.path === template).bytes.toString()
    const dropins = (state.DropInPaths ?? '').trim().split(/\s+/u).filter(Boolean)
    const expectedDropins = services.includes(name) ? [path.join(unitRoot, `${template}.d/runtime-pin.conf`)] : []
    need(JSON.stringify(dropins) === JSON.stringify(expectedDropins), 'LOADED_DROPINS')
    if (services.includes(name)) {
      // systemctl omits empty array properties (EnvironmentFiles/Exec*) entirely.
      need(!(state.EnvironmentFiles ?? '') && !(state.UnsetEnvironment ?? ''), 'LOADED_ENVIRONMENT')
      const expectedEnv = [...directives(source, 'Environment'), `PODCAST_VM_MANIFEST_SHA256=${plan.manifest_sha256}`,
        `PODCAST_VM_CONFIG_SHA256=${plan.config_sha256}`].sort()
      const actualEnv = (state.Environment ?? '').trim().split(/\s+/u).filter(Boolean).sort()
      need(JSON.stringify(actualEnv) === JSON.stringify(expectedEnv), 'LOADED_ENVIRONMENT')
      for (const key of ['ExecStartPre', 'ExecStart', 'ExecStopPost']) {
        const expected = directives(source, key).map(s => ({ path: s.replace(/^-/, '').split(/\s+/u)[0],
          argv: s.replace(/^-/, '').replaceAll('%i', name.slice('jcv-podcast@'.length, -'.service'.length)),
          ignore_errors: s.startsWith('-') ? 'yes' : 'no' }))
        need(JSON.stringify(execArgs(state[key])) === JSON.stringify(expected), 'LOADED_EXEC')
      }
    } else if (name === 'jcv-podcast-postclose.timer') {
      need(state.Persistent === 'no', 'LOADED_TIMER_PERSISTENCE')
      need(state.Unit === directives(source, 'Unit')[0], 'LOADED_TIMER_TARGET')
      const expected = directives(source, 'OnCalendar').sort()
      const actual = [...(state.TimersCalendar ?? '').matchAll(/OnCalendar=([^;]+);/gu)].map(m => m[1].trim()).sort()
      need(JSON.stringify(actual) === JSON.stringify(expected) && !state.TimersMonotonic, 'LOADED_CALENDAR')
    } else {
      need(state.Persistent === 'no', 'LOADED_TIMER_PERSISTENCE')
      need(state.Unit === directives(source, 'Unit')[0], 'LOADED_TIMER_TARGET')
      const timers = [...(state.TimersMonotonic ?? '').matchAll(/(On[A-Za-z]+USec)=([^;]+);/gu)]
        .map(m => `${m[1]}=${m[2].trim()}`).sort()
      need(JSON.stringify(timers) === JSON.stringify(['OnBootUSec=5min', 'OnUnitActiveUSec=5min'])
        && !state.TimersCalendar, 'LOADED_HEALTH_SCHEDULE')
    }
    // Raw Environment and command output can contain local secrets. Never emit it.
    results.push({ unit: name, ok: true, active_state: state.ActiveState ?? null,
      unit_file_state: state.UnitFileState ?? null, next_elapse: state.NextElapseUSecRealtime ?? null })
  }
  return { schema: plan.schema, ok: true, activation_performed: false, runtime_delivery_proven: false, units: results }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const args = process.argv.slice(2), options = {}
    for (let i = 0; i < args.length; i++) {
      const key = args[i]
      need(['--stage', '--verify-only', '--unit-root', '--manifest-sha256', '--config-sha256'].includes(key) && !Object.hasOwn(options, key), 'ARGUMENTS')
      options[key] = key === '--verify-only' ? true : args[++i]
      need(options[key] !== undefined, 'ARGUMENTS')
    }
    need(Boolean(options['--stage']) !== Boolean(options['--verify-only']), 'MODE_REQUIRED')
    need(!options['--unit-root'] || options['--verify-only'], 'ARGUMENTS')
    const plan = prepareOpsUnitPlan({ manifestSha: options['--manifest-sha256'], configSha: options['--config-sha256'] })
    const result = options['--stage'] ? stageOpsUnits(plan, options['--stage'])
      : verifyInstalledOpsUnits(plan, { unitRoot: options['--unit-root'] })
    console.log(JSON.stringify(result))
  } catch (error) {
    console.error(/^OPS_UNITS_[A-Z_]+$/u.test(error.message) ? error.message : 'OPS_UNITS_PREPARATION_FAILED')
    process.exitCode = 2
  }
}
