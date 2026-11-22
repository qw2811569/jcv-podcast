// One human delegation, not a general author-marker bypass or a new card budget.
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { withProductionLock, productionLockPath } from './production-lock.mjs'
import { acquireGuard, releaseGuard } from '../cowork-session-guard.mjs'
import { processGroupAlive } from './run-child.mjs'

const PIN = Object.freeze({ episode: 'ep64', airDate: '2026-10-16',
  stateSha: '0f30cfc040bc9725501dcda0183bb8b942e344ffe8d2eea51aaa2f5f237c4b8e',
  transactionSha: '872d84ffb32aedeeab679a2fa265aa6bdfbd9dcb823a90184e29b336a90c4172',
  previewGeneration: 'g1792148664384-896380-defec415',
  previewJsonSha: 'd2dd75bd87fd49f862d3c08c59b14b8f6082586654be2012a70060e32885d71c',
  previewMdSha: '943770deeaa31ba8e6bf328ee502a2f920fdc74133a30dda3fbf6177eb201ab7' })
export const RESCUE_DIR = 'data/ep64-card-rescue'
export const AUTHORIZATION = Object.freeze({ observed_time: '2026-10-16(Fri) 19:4x Asia/Taipei',
  decision: '授權補入口，週末出卡',
  option: 'Codex 加一個只給 EP64 用一次的補做入口，把研究主線沒走完的那段做完，圖卡就能照常產出。會先在開發機測過、審過才上正式機。不補造名單，也不關檢查。' })
const capabilities = new WeakMap()
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
const fail = reason => { throw Error(`EP64_RESCUE_${reason}`) }

export function validateEp64Binding(binding) {
  for (const [key, value] of Object.entries(PIN)) if (binding[key] !== value) fail(`BINDING_${key}`)
  if (!/^[a-f0-9]{64}$/u.test(binding.expectedScriptSha ?? '') || binding.scriptSha !== binding.expectedScriptSha) fail('STAGED_SCRIPT_SHA')
  const time = binding.now?.getTime?.()
  // 20:00 is the ordinary release lane's start, not an invented authorization minute.
  if (!Number.isFinite(time) || time < Date.parse('2026-10-16T20:00:00+08:00')
    || time > Date.parse('2026-10-18T23:59:59.999+08:00')) fail('TIME_WINDOW')
}

function safeFile(root, relative) {
  let file = root
  for (const part of relative.split('/')) {
    file = path.join(file, part)
    if (fs.lstatSync(file).isSymbolicLink()) fail(`SYMLINK ${relative}`)
  }
  if (!fs.statSync(file).isFile()) fail(`NOT_FILE ${relative}`)
  return file
}
function safeMkdir(root, relative) {
  let dir = root
  for (const part of relative.split('/')) {
    dir = path.join(dir, part)
    try { fs.mkdirSync(dir) } catch (error) { if (error.code !== 'EEXIST') throw error }
    const stat = fs.lstatSync(dir)
    if (!stat.isDirectory() || stat.isSymbolicLink()) fail(`DIRECTORY ${relative}`)
  }
  return dir
}
function facts(root, expectedScriptSha) {
  const read = rel => fs.readFileSync(safeFile(root, rel))
  const registry = JSON.parse(read('episode-registry.json'))
  const row = registry.episodes?.ep64
  if (registry.active_episode !== 'ep64' || row?.slot_type !== 'fri'
    || !['planned', 'in_production'].includes(row?.status)) fail('REGISTRY')
  const preview = `ep64/biaotai-preview/generations/${PIN.previewGeneration}`
  return { episode: registry.active_episode, airDate: row.air_date,
    stateSha: sha(read('data/author-jobs/ep64/latest.json')),
    transactionSha: sha(read('ep64/cowork/author-transaction.json')),
    previewGeneration: PIN.previewGeneration, previewJsonSha: sha(read(`${preview}/biaotai-scan.json`)),
    previewMdSha: sha(read(`${preview}/biaotai-scan.md`)),
    expectedScriptSha, scriptSha: sha(read('ep64/cowork/staged/broadcast-script.md')), now: new Date() }
}
export function reserveRescue(root, receipt) {
  const dir = safeMkdir(root, RESCUE_DIR)
  const file = path.join(dir, 'reservation.json')
  fs.writeFileSync(file, `${JSON.stringify(receipt, null, 2)}\n`, { flag: 'wx', mode: 0o600 })
  return file
}
export async function withProducerFlock(root, fn) {
  if (process.platform !== 'linux') fail('LINUX_REQUIRED')
  const dir = safeMkdir(root, '.tmp/post-close')
  const lock = path.join(dir, 'producer.lock')
  let fd
  try {
    fd = fs.openSync(lock, fs.constants.O_CREAT | fs.constants.O_RDWR | fs.constants.O_NOFOLLOW, 0o600)
    const opened = fs.fstatSync(fd)
    if (!opened.isFile()) fail('PRODUCER_NOT_FILE')
    const acquired = spawnSync('/usr/bin/flock', ['-n', '-E', '75', '3'], { stdio: ['ignore', 'ignore', 'pipe', fd] })
    if (acquired.error || acquired.status !== 0) fail('PRODUCER_BUSY')
    const assertHeld = () => {
      const current = fs.lstatSync(lock)
      if (current.isSymbolicLink() || current.ino !== opened.ino || current.dev !== opened.dev) fail('PRODUCER_INODE')
    }
    assertHeld()
    return await fn(assertHeld, fd)
  } catch (error) {
    if (error.code === 'ELOOP') fail('PRODUCER_SYMLINK')
    throw error
  } finally { if (fd !== undefined) fs.closeSync(fd) }
}

export function treeSnapshot(root) {
  const result = {}
  const external = new Map()
  const inside = (base, target) => target === base || target.startsWith(`${base}${path.sep}`)
  const dependencyDigest = directory => {
    if (external.has(directory)) return external.get(directory)
    const rows = []
    const visit = (file, ancestors = new Set()) => {
      const real = fs.realpathSync(file)
      if (!inside(directory, real)) fail(`DEPENDENCY_ALIAS ${file}`)
      const stat = fs.statSync(real)
      if (stat.isDirectory()) {
        if (ancestors.has(real)) fail(`DEPENDENCY_CYCLE ${file}`)
        const next = new Set([...ancestors, real])
        for (const name of fs.readdirSync(real).sort()) visit(path.join(real, name), next)
      } else if (stat.isFile()) rows.push([path.relative(directory, file), stat.mode, sha(fs.readFileSync(real))])
      else fail(`DEPENDENCY_SPECIAL ${file}`)
    }
    visit(directory)
    const digest = sha(JSON.stringify(rows))
    external.set(directory, digest)
    return digest
  }
  const walk = relative => {
    const file = path.join(root, relative)
    const stat = fs.lstatSync(file)
    if (stat.isSymbolicLink()) {
      const target = fs.realpathSync(file)
      const identity = fs.statSync(target)
      let digest = ''
      if (!inside(root, target)) {
        // Two sealed EP62 test aliases already exist in production. Their
        // dependency target is read-only evidence and its bytes remain bound.
        const legacy = /^data\/card-jobs\/ep62\/(?:r064-copy\/baseline-gates|r063-copy\/baseline-before-r063)\/node_modules$/u.test(relative)
        const modules = path.resolve(root, '../node_modules')
        if (!legacy || fs.realpathSync(modules) !== target) fail(`EXTERNAL_SYMLINK ${relative}`)
        digest = dependencyDigest(target)
      }
      result[relative] = `symlink:${fs.readlinkSync(file)}:${target}:${identity.dev}:${identity.ino}:${digest}`
    }
    else if (stat.isFile()) result[relative] = `${stat.mode}:${sha(fs.readFileSync(file))}`
    else if (stat.isDirectory()) {
      result[relative] = 'directory'
      for (const name of fs.readdirSync(file).sort()) walk(relative ? `${relative}/${name}` : name)
    } else fail(`SPECIAL_FILE ${relative}`)
  }
  walk('')
  return result
}
export function assertAllowedChanges(before, after, allowed) {
  const changed = [...new Set([...Object.keys(before), ...Object.keys(after)])]
    .filter(rel => before[rel] !== after[rel] && !allowed(rel))
  const symlinks = Object.keys(after).filter(rel => before[rel] !== after[rel] && after[rel].startsWith('symlink:'))
  if (symlinks.length) fail(`OUTPUT_SYMLINK ${symlinks.join(', ')}`)
  if (changed.length) fail(`PROTECTED_DRIFT ${changed.join(', ')}`)
}
export async function auditedChild(root, allowed, fn, record = () => {}) {
  const before = treeSnapshot(root)
  try { return await fn() }
  finally {
    const after = treeSnapshot(root)
    record(before, after)
    assertAllowedChanges(before, after, allowed)
  }
}
export function assertEp64Idle(root) {
  try {
    fs.lstatSync(path.join(root, 'data/card-jobs/ep64/.worker-lock'))
    fail('WORKER_LOCK_PRESENT')
  } catch (error) { if (error.code !== 'ENOENT') throw error }
  for (const lane of ['author-jobs', 'card-jobs', 'mainline-jobs', 'delivery-jobs']) {
    for (const name of ['latest.json', 'state.json']) {
      const file = `data/${lane}/ep64/${name}`
      let value
      try { value = JSON.parse(fs.readFileSync(safeFile(root, file))) }
      catch (error) { if (error.code === 'ENOENT') continue; throw error }
      if (value.active_child && processGroupAlive(value.active_child.pgid)) fail(`ACTIVE_CHILD ${file}`)
    }
  }
  const ps = spawnSync('/bin/ps', ['-eo', 'pid=,args='], { encoding: 'utf8' })
  if (ps.error || ps.status !== 0) fail('AUTHOR_PROCESS_UNKNOWN')
  if (ps.stdout.split('\n').some(line => {
    const tokens = line.trim().split(/\s+/u)
    return /^node(?:js)?$/u.test(path.basename(tokens[1] ?? ''))
      && tokens.slice(2).some(token => /(?:^|\/)run-podcast-author-job\.mjs$/u.test(token))
  })) fail('AUTHOR_PROCESS_ALIVE')
}
export function requireEp64CardAuthority(capability, root) {
  const context = capability && typeof capability === 'object' ? capabilities.get(capability) : null
  if (!context || context.root !== path.resolve(root)) fail('CAPABILITY')
  context.assertCurrent()
  return context
}

// Only this validated, locked, one-shot scope can mint an in-memory capability.
// No environment variable, CLI flag or serialized receipt can reconstruct it.
export async function withEp64CardAuthority(root, expectedScriptSha, fn) {
  root = path.resolve(root)
  if (fs.realpathSync(root) !== root) fail('ROOT_ALIAS')
  // No lock or directory may be written through an alias before validation.
  validateEp64Binding(facts(root, expectedScriptSha))
  treeSnapshot(root)
  const locked = await withProductionLock(root, async () => {
    const guard = acquireGuard({ podcastDirArg: root, episodeArg: 'ep64', actor: 'code' })
    let retain = false
    try {
      return await withProducerFlock(root, async (assertHeld, producerFd) => {
        assertEp64Idle(root)
        const binding = facts(root, expectedScriptSha)
        validateEp64Binding(binding)
        const reservation = reserveRescue(root, { schema_version: 'ep64-card-rescue/v1',
          authorization: AUTHORIZATION, binding: { ...binding, now: binding.now.toISOString() },
          status: 'RESERVED', reserved_at: new Date().toISOString(), pid: process.pid })
        const reservationSha = sha(fs.readFileSync(reservation))
        const backupDir = safeMkdir(root, `${RESCUE_DIR}/raw-before`)
        const original = treeSnapshot(root)
        const manifest = {}
        for (const rel of Object.keys(original)) {
          if (original[rel] === 'directory' || !(rel.startsWith('data/author-jobs/ep64/')
            || rel.startsWith('data/card-jobs/ep64/') || rel === 'ep64/cowork/author-transaction.json'
            || rel === 'ep64/cowork/staged/broadcast-script.md')) continue
          const bytes = fs.readFileSync(safeFile(root, rel))
          const digest = sha(bytes)
          if (!fs.existsSync(path.join(backupDir, digest))) fs.writeFileSync(path.join(backupDir, digest), bytes, { flag: 'wx', mode: 0o600 })
          manifest[rel] = { sha256: digest, bytes: bytes.length }
        }
        const scriptBackup = fs.readFileSync(path.join(backupDir, expectedScriptSha))
        if (sha(scriptBackup) !== expectedScriptSha
          || !scriptBackup.equals(fs.readFileSync(safeFile(root, 'ep64/cowork/staged/broadcast-script.md')))) fail('SCRIPT_BACKUP')
        fs.writeFileSync(path.join(root, RESCUE_DIR, 'raw-manifest.json'), JSON.stringify(manifest, null, 2), { flag: 'wx' })
        const capability = Object.freeze({})
        const context = { root, producerFd, assertCurrent: () => {
          assertHeld()
          validateEp64Binding(facts(root, expectedScriptSha))
          if (sha(fs.readFileSync(reservation)) !== reservationSha
            || fs.readFileSync(productionLockPath(root), 'utf8') !== `${process.pid}\n`
            || fs.readFileSync(path.join(guard.lockDir, 'owner'), 'utf8') !== guard.token) fail('LEASE_CHANGED')
        } }
        capabilities.set(capability, context)
        try { return await fn(capability) }
        finally {
          capabilities.delete(capability)
          let heldReason = null
          for (;;) {
            try { assertEp64Idle(root); break }
            catch (error) {
              retain = true
              if (heldReason !== error.message) {
                try { fs.appendFileSync(path.join(root, RESCUE_DIR, 'events.jsonl'), JSON.stringify({ at: new Date().toISOString(), status: 'HOLDING_LOCKS', error: error.message }) + '\n') }
                catch (logError) { process.stderr.write(`EP64_RESCUE_HOLDING_LOCKS_LOG_FAILED ${logError.message}\n`) }
                heldReason = error.message
              }
              await new Promise(resolve => setTimeout(resolve, 1000))
            }
          }
          retain = false
        }
      })
    } finally {
      if (!retain) releaseGuard({ podcastDirArg: root, episodeArg: 'ep64', token: guard.token })
    }
  })
  if (locked.busy) fail('PRODUCTION_BUSY')
  return locked.value
}
