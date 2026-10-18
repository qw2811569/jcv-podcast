#!/usr/bin/env node
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn, spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { readLocalConfiguration } from './lib/workspace-roots.mjs'
import { sendOpsAlert } from './send-ops-alert.mjs'
import { runtimeTarget, isExpectedPostclosePending } from './lib/runtime-result.mjs'

export const lanes = Object.freeze({
  author: ['podcast-friday-author-trigger.sh'],
  cards: ['podcast-card-trigger.sh'],
  'friday-cards-deadline': ['friday-cards-deadline.mjs'],
  postclose: ['post-close-trigger.sh'],
  release: ['podcast-release-trigger.sh'],
  'mainline-preflight': ['podcast-mainline-preflight-trigger.sh'],
  'mainline-deadline': ['run-research-mainline-preflight.mjs'],
  'biaotai-preview': ['podcast-biaotai-preview.mjs'],
  'recording-preflight': ['podcast-recording-preflight.mjs'],
  'recording-refresh': ['refresh-recording-market-pack.mjs', '--episode', 'auto'],
  'recording-deadline': ['podcast-recording-deadline.mjs'],
})
const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
const dayTaipei = now => new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit',
}).format(now)

// production-vm（正式機，2026-10-09 交接）：不限日期，但只准設定的 writer 主機製作；
// 正式機的 .podcast-local.json 與開發機不同，所以設定 SHA 由該主機自己的 pin 釘住，manifest pin 也必填。
const PRODUCTION_MODE = 'production-vm'
const TEMPORARY_MODE = 'temporary-development-vm'
export function verifyRuntime(repoRoot, { env = process.env } = {}) {
  const bytes = fs.readFileSync(path.join(repoRoot, 'deploy/vm-runtime-manifest.json'))
  const configBytes = fs.readFileSync(path.join(repoRoot, '.podcast-local.json'))
  const production = JSON.parse(configBytes)?.mode === PRODUCTION_MODE
  const expected = env.PODCAST_VM_MANIFEST_SHA256
  if (production && !expected) throw Error('VM_RUNTIME_MANIFEST_PIN_REQUIRED')
  if (expected && hash(bytes) !== expected) throw Error('VM_RUNTIME_MANIFEST_PIN_MISMATCH')
  const manifest = JSON.parse(bytes)
  if (manifest.schema !== 'podcast-vm-runtime/v1' || !Array.isArray(manifest.files) || !manifest.files.length) throw Error('VM_RUNTIME_MANIFEST_INVALID')
  if (production) {
    if (!/^[a-f0-9]{64}$/u.test(env.PODCAST_VM_CONFIG_SHA256 ?? '') || hash(configBytes) !== env.PODCAST_VM_CONFIG_SHA256) throw Error('VM_RUNTIME_CONFIG_PIN_MISMATCH')
  } else {
    if (!/^[a-f0-9]{64}$/u.test(manifest.configuration_sha256 ?? '')) throw Error('VM_RUNTIME_CONFIG_SHA_REQUIRED')
    if (hash(configBytes) !== manifest.configuration_sha256) throw Error('VM_RUNTIME_CONFIG_CHANGED')
  }
  for (const file of manifest.files) {
    if (typeof file.path !== 'string' || path.isAbsolute(file.path) || file.path.split('/').some(p => !p || p === '..' || p === '.')) throw Error('VM_RUNTIME_PATH_INVALID')
    const absolute = path.join(repoRoot, file.path)
    if (!fs.lstatSync(absolute).isFile() || fs.lstatSync(absolute).isSymbolicLink()
      || hash(fs.readFileSync(absolute)) !== file.sha256) throw Error(`VM_RUNTIME_SOURCE_CHANGED ${file.path}`)
  }
  return hash(bytes)
}

// The gate a launch runs, also usable read-only for acceptance (never spawns, never writes a receipt).
// The unit states the mode it expects; in production the host is checked before any pin, so a
// non-writer host refuses on its own config alone.
export function verifyLaneGate({ lane, podcastDir = path.resolve(import.meta.dirname, '..'), expectedMode = TEMPORARY_MODE,
  hostname = os.hostname(), env = process.env, now = new Date() } = {}) {
  if (!Object.hasOwn(lanes, lane)) throw Error('VM_RUNTIME_UNKNOWN_LANE')
  const repoRoot = path.resolve(podcastDir, '..')
  const config = readLocalConfiguration(podcastDir)
  if (config.mode !== expectedMode || ![TEMPORARY_MODE, PRODUCTION_MODE].includes(expectedMode)) throw Error('VM_RUNTIME_MODE_MISMATCH')
  if (config.mode === PRODUCTION_MODE) {
    // Single writer: GCP reports the FQDN, the config names the short host.
    if (typeof config.writerHost !== 'string' || !config.writerHost.trim()) throw Error('VM_RUNTIME_WRITER_HOST_REQUIRED')
    if (String(hostname).split('.')[0] !== config.writerHost) throw Error('VM_RUNTIME_WRITER_HOST_MISMATCH')
  }
  const manifestSha = verifyRuntime(repoRoot, { env })
  if (config.mode === TEMPORARY_MODE) {
    const today = dayTaipei(now)
    if (!/^\d{4}-\d{2}-\d{2}$/u.test(config.temporaryRuntimeDate ?? '')) throw Error('VM_RUNTIME_TEMPORARY_DATE_REQUIRED')
    if (today !== config.temporaryRuntimeDate) return { ok: false, status: 'TEMPORARY_RUNTIME_EXPIRED', lane, today, runtime_date: config.temporaryRuntimeDate }
  }
  if (!Array.isArray(config.enabledLanes) || !config.enabledLanes.includes(lane)) throw Error('VM_RUNTIME_LANE_DISABLED')
  return { ok: true, lane, mode: config.mode, writer_host: config.writerHost ?? null, manifest_sha256: manifestSha }
}

// A host or unit that is simply not the writer exits quietly: no alert, no receipt over its own state.
export const startupFailureAction = error => /^VM_RUNTIME_(WRITER_HOST_MISMATCH|MODE_MISMATCH)$/u.test(error?.message ?? '') ? 'silent' : 'report'

const readResult = file => { try { return JSON.parse(fs.readFileSync(file, 'utf8')) } catch { return null } }

// Use the same persistent inode and native flock contract as the author
// trigger/resume. A busy result comes from this leaf, never model stdout,
// author state, PID/PGID liveness, or a later observer's guess. No unlink.
function authorWorkerBusy(podcastDir) {
  if (process.platform !== 'linux') return null
  const relative = 'data/author-jobs/worker.lock'
  let cursor = podcastDir, fd
  try {
    for (const part of relative.split('/')) {
      cursor = path.join(cursor, part)
      if (fs.lstatSync(cursor).isSymbolicLink()) return null
    }
    fd = fs.openSync(cursor, fs.constants.O_RDWR | fs.constants.O_NOFOLLOW)
    const stat = fs.fstatSync(fd)
    if (!stat.isFile() || stat.nlink !== 1) return null
    const leaf = spawnSync('/usr/bin/flock', ['-n', '-E', '75', '3'], {
      stdio: ['ignore', 'ignore', 'ignore', fd], timeout: 5000,
    })
    const current = fs.lstatSync(cursor)
    if (leaf.status !== 75 || leaf.signal || leaf.error || current.dev !== stat.dev || current.ino !== stat.ino) return null
    return { source: 'native-worker-flock/v1', native_exit_code: leaf.status, lock: relative,
      device: stat.dev, inode: stat.ino, observed_at: new Date().toISOString() }
  } catch { return null } finally { if (fd !== undefined) fs.closeSync(fd) }
}

export async function runTemporaryLane({ lane, podcastDir = path.resolve(import.meta.dirname, '..'), now = new Date(),
  hostname = os.hostname(), env = process.env, expectedMode = TEMPORARY_MODE, notify = sendOpsAlert } = {}) {
  const gate = verifyLaneGate({ lane, podcastDir, expectedMode, hostname, env, now })
  if (!gate.ok) { const { ok, ...expired } = gate; return expired }
  const manifestSha = gate.manifest_sha256
  const registry = readResult(path.join(podcastDir, 'episode-registry.json'))
  const target = runtimeTarget(registry)
  const fridaySlot = registry?.episodes?.[target?.episode]?.slot_type === 'fri'
  const today = dayTaipei(now)
  const friday = new Date(`${today}T12:00:00Z`).getUTCDay() === 5
  const route = lane === 'cards' && today >= '2026-10-23' && friday && fridaySlot && target?.date === today
    ? ['run-friday-cards-job.mjs'] : lanes[lane]
  const [script, ...args] = route
  const shell = script.endsWith('.sh')
  const command = shell ? '/bin/bash' : process.execPath
  const commandArgs = [path.join(podcastDir, 'tools', script), ...(shell ? [process.execPath] : args)]
  const dir = path.join(podcastDir, 'data/vm-runtime', lane)
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
  const started = new Date().toISOString()
  const file = path.join(dir, `${started.replaceAll(':', '-')}-${process.pid}.json`)
  const record = { schema: 'podcast-vm-lane/v1', lane, started_at: started, runtime_manifest_sha256: manifestSha, status: 'RUNNING', external_writes_verified: false }
  const save = () => {
    const temporary = `${file}.tmp`
    fs.writeFileSync(temporary, `${JSON.stringify(record, null, 2)}\n`, { mode: 0o600, flag: 'wx' })
    fs.renameSync(temporary, file)
    const latest = path.join(dir, 'latest.json')
    const tempLatest = `${latest}.${process.pid}.tmp`
    fs.writeFileSync(tempLatest, `${JSON.stringify(record, null, 2)}\n`, { mode: 0o600, flag: 'wx' })
    fs.renameSync(tempLatest, latest)
  }
  record.target = runtimeTarget(readResult(path.join(podcastDir, 'episode-registry.json')))
  save()
  const busy = lane === 'author' ? authorWorkerBusy(podcastDir) : null
  const child = busy ? null : spawn(command, commandArgs, { cwd: podcastDir, stdio: 'inherit',
    env: { ...process.env, TZ: 'Asia/Taipei', PODCAST_NODE_BIN: process.execPath,
      PATH: `${path.dirname(process.execPath)}:${process.env.HOME}/.local/bin:${process.env.PATH ?? '/usr/bin:/bin'}` },
  })
  const forward = signal => { child?.kill(signal) }
  const term = () => forward('SIGTERM')
  const interrupt = () => forward('SIGINT')
  process.on('SIGTERM', term)
  process.on('SIGINT', interrupt)
  try {
    const result = busy ? { exit_code: 1, signal: null } : await new Promise(resolve => {
      child.once('error', error => resolve({ exit_code: 127, error_code: /^[A-Z_]+$/u.test(error.code ?? '') ? error.code : 'SPAWN_ERROR' }))
      child.once('close', (code, signal) => resolve({ exit_code: code ?? 128, signal }))
    })
    Object.assign(record, result, { status: result.exit_code === 0 ? 'COMMAND_COMPLETED' : 'COMMAND_FAILED', finished_at: new Date().toISOString() })
    if (busy) {
      record.worker_lock_evidence = busy
      record.diagnostic = 'AUTHOR_WORKER_BUSY'
    }
    if (lane === 'postclose') {
      const witness = readResult(path.join(podcastDir, '.tmp/post-close/latest.json'))
      if (isExpectedPostclosePending({ record, witness, target: record.target,
        currentTarget: runtimeTarget(readResult(path.join(podcastDir, 'episode-registry.json'))) })) {
        // Keep only causal operational fields, never collector/model text.
        record.postclose_witness = Object.fromEntries(['schema_version','episode','air_date','date','status','phase','exit_code','started_at','updated_at']
          .filter(key => witness[key] !== undefined).map(key => [key, witness[key]]))
        record.diagnostic = 'OFFICIAL_DATA_PENDING'
      }
    }
    if (result.exit_code !== 0 && lane === 'postclose' && record.diagnostic !== 'OFFICIAL_DATA_PENDING') {
      try {
        record.notification = await notify({ podcastDir, title: '韭菜之聲｜VM 盤後製作待修',
          body: `今日 VM postclose 結束碼 ${result.exit_code}；請查看 ${podcastDir}/data/vm-runtime/postclose/latest.json 與該輪盤後回執。` })
      } catch { record.notification = { action: 'send_failed', error: 'VM_ALERT_FAILED' } }
    }
    try { save() } catch (error) { error.vmPhase = 'terminal-receipt'; throw error }
    return record
  } finally { process.off('SIGTERM', term); process.off('SIGINT', interrupt) }
}

export async function reportStartupFailure({ lane, podcastDir, phase = 'startup', notify = sendOpsAlert }) {
  const safeLane = Object.hasOwn(lanes, lane) ? lane : 'unknown'
  const record = { schema: 'podcast-vm-lane/v1', lane: safeLane, status: phase === 'terminal-receipt' ? 'TERMINAL_RECEIPT_FAILED' : 'START_FAILED', exit_code: 2,
    finished_at: new Date().toISOString(), external_writes_verified: false }
  if (['postclose', 'author', 'recording-preflight', 'recording-refresh', 'recording-deadline', 'friday-cards-deadline'].includes(safeLane)) {
    try { record.notification = await notify({ podcastDir, title: '韭菜之聲｜VM 製作入口待修', body: `今日 VM ${safeLane} 入口或回執寫入失敗；請查看該 lane 的 err.log 與 VM 終端回執。` }) }
    catch { record.notification = { action: 'send_failed', error: 'VM_ALERT_FAILED' } }
  }
  try {
    const dir = path.join(podcastDir, 'data/vm-runtime', safeLane)
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
    const temporary = path.join(dir, `startup-${process.pid}.tmp`)
    fs.writeFileSync(temporary, `${JSON.stringify(record, null, 2)}\n`, { mode: 0o600, flag: 'wx' })
    fs.renameSync(temporary, path.join(dir, 'latest.json'))
  } catch { record.receipt_write_failed = true }
  return record
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let lane = process.argv.at(-1)
  try {
    // [--mode production-vm] [--verify-only] <lane>; formal units pass --mode, temporary units do not.
    const args = process.argv.slice(2)
    const take = flag => { const i = args.indexOf(flag); if (i < 0) return null; const [, value] = args.splice(i, flag === '--mode' ? 2 : 1); return value ?? true }
    const expectedMode = take('--mode') ?? TEMPORARY_MODE
    const verifyOnly = take('--verify-only') === true
    if (args.length !== 1) throw Error('VM_RUNTIME_EXPECT_ONE_LANE')
    lane = args[0]
    if (verifyOnly) {
      console.log(JSON.stringify(verifyLaneGate({ lane, expectedMode })))
    } else {
      const result = await runTemporaryLane({ lane, expectedMode })
      console.log(JSON.stringify(result))
      process.exitCode = result.exit_code ?? 0
    }
  } catch (error) {
    console.error(/^VM_RUNTIME_[A-Z_]+(?: [a-zA-Z0-9_./-]+)?$/u.test(error.message) ? error.message : 'VM_RUNTIME_START_FAILED')
    if (startupFailureAction(error) === 'report' && !process.argv.includes('--verify-only')) {
      console.log(JSON.stringify(await reportStartupFailure({ lane, podcastDir: path.resolve(import.meta.dirname, '..'), phase: error.vmPhase })))
    }
    process.exitCode = 2
  }
}
