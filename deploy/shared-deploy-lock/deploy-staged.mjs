#!/usr/bin/env node
// JP-107 shared deploy lock holder (candidate, NO-GO until owner approval).
//
// One retained deploy/recovery entry runs as a child of this process while it
// holds the production common lock podcast/data/.production-tick.lock with the
// unchanged contract of podcast/tools/lib/production-lock.mjs: exclusive
// create ('wx'), mode 0600, content "<pid>\n", removed only by its holder.
//
// The file name is the deploy-tool slot that production-lock.mjs already
// recognises (isHolderCommand: node + deploy-staged.mjs).  That keeps the BASE
// lock module byte-identical (a3b86f1a...) while running lanes report a normal
// TICK_ALREADY_RUNNING (exit 0) instead of a dead-holder alert.  Liveness by
// name is a diagnostic of that module; it never authorises anything here.
//
// Authorisation comes only from a registry whose SHA-256 is supplied
// separately (trust anchor).  The caller names an entry id; argv, cwd, files,
// dependencies, the runtime root and the lock owner all come from the registry.
// Busy lock or any mismatch is refused before the child starts, i.e. before any
// business write.  The lock is held until the whole child chain has ended
// (reaper.py as child subreaper, then the process group and every inherited
// stdout/stderr), and is only unlinked when the
// path still names the inode this process created with its own PID inside.
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { spawn, spawnSync } from 'node:child_process'
import { setTimeout as delay } from 'node:timers/promises'

export const EXIT = Object.freeze({ USAGE: 64, REFUSED: 65, LOCK_IDENTITY: 70, BUSY: 75 })
const MODULE = 'podcast/tools/lib/production-lock.mjs'

export class Refusal extends Error {
  constructor(code, detail = {}) { super(code); this.code = code; this.detail = detail }
}
const need = (ok, code, detail) => { if (!ok) throw new Refusal(code, detail) }
const sha256 = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
const HEX64 = /^[0-9a-f]{64}$/u

export function parseArgs(argv) {
  const out = { passthrough: [] }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--') { out.passthrough = argv.slice(i + 1); break }
    if (!['--registry', '--registry-sha256', '--entry'].includes(a)) throw new Refusal('USAGE', { arg: a })
    const v = argv[++i]
    if (v === undefined) throw new Refusal('USAGE', { arg: a })
    out[a.slice(2)] = v
  }
  for (const k of ['registry', 'registry-sha256', 'entry']) need(typeof out[k] === 'string' && out[k], 'USAGE', { missing: k })
  return out
}

// Registry bytes are hashed and parsed from the same read.
export function loadRegistry(file, expected) {
  need(HEX64.test(String(expected)), 'REGISTRY_DIGEST_INVALID')
  const bytes = fs.readFileSync(file)
  const got = sha256(bytes)
  need(got === expected, 'REGISTRY_DIGEST_MISMATCH', { expected, got })
  const reg = JSON.parse(bytes.toString('utf8'))
  need(reg?.schema === 'jp107-shared-deploy-lock-registry/v1', 'REGISTRY_SCHEMA')
  need(path.isAbsolute(String(reg.runtime_root ?? '')), 'REGISTRY_ROOT')
  need(Number.isSafeInteger(reg.lock_owner_uid), 'REGISTRY_OWNER')
  need(HEX64.test(String(reg.production_lock_module_sha256)), 'REGISTRY_LOCK_MODULE')
  need(path.isAbsolute(String(reg.wrapper?.path ?? '')) && HEX64.test(String(reg.wrapper?.sha256)), 'REGISTRY_WRAPPER')
  need(path.isAbsolute(String(reg.wrapper?.reaper?.path ?? '')) && HEX64.test(String(reg.wrapper?.reaper?.sha256)), 'REGISTRY_REAPER')
  need(path.isAbsolute(String(reg.wrapper?.python ?? '')), 'REGISTRY_PYTHON')
  need(Array.isArray(reg.retained), 'REGISTRY_RETAINED')
  return { reg, digest: got }
}

const octal = mode => (mode & 0o7777).toString(8).padStart(4, '0')

// No-follow identity check of one registered path.  Any difference refuses.
export function checkPath(spec) {
  need(path.isAbsolute(String(spec?.path ?? '')), 'SPEC_PATH', { spec })
  let st
  try { st = fs.lstatSync(spec.path) } catch (error) { throw new Refusal('DEPENDENCY_MISSING', { path: spec.path, error: error.code }) }
  const type = st.isSymbolicLink() ? 'symlink' : st.isDirectory() ? 'dir' : st.isFile() ? 'file' : 'other'
  const want = spec.type ?? 'file'
  need(type === want, 'DEPENDENCY_TYPE_MISMATCH', { path: spec.path, want, got: type })
  if (spec.mode !== undefined) need(octal(st.mode) === spec.mode, 'DEPENDENCY_MODE_MISMATCH', { path: spec.path, want: spec.mode, got: octal(st.mode) })
  if (spec.uid !== undefined) need(st.uid === spec.uid, 'DEPENDENCY_OWNER_MISMATCH', { path: spec.path, want: spec.uid, got: st.uid })
  if (spec.nlink !== undefined) need(st.nlink === spec.nlink, 'DEPENDENCY_NLINK_MISMATCH', { path: spec.path, want: spec.nlink, got: st.nlink })
  if (want === 'file' && spec.sha256 !== undefined) {
    // O_NOFOLLOW + same-inode check: the hashed bytes are the lstat'ed file.
    const fd = fs.openSync(spec.path, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW)
    try {
      const fst = fs.fstatSync(fd)
      need(fst.ino === st.ino && fst.dev === st.dev, 'DEPENDENCY_CHANGED_DURING_CHECK', { path: spec.path })
      const got = sha256(fs.readFileSync(fd))
      need(got === spec.sha256, 'DEPENDENCY_SHA_MISMATCH', { path: spec.path, want: spec.sha256, got })
    } finally { fs.closeSync(fd) }
  }
  return { path: spec.path, type, mode: octal(st.mode), uid: st.uid, ino: st.ino }
}

export function checkEntry(reg, entry) {
  return [...(entry.files ?? []), ...(entry.dependencies ?? [])].map(checkPath)
}

// Load the runtime root's own lock module from the verified bytes (no second
// read between hashing and import).  Its only imports are node: builtins.
export async function loadLockModule(reg) {
  const file = path.join(reg.runtime_root, MODULE)
  const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW)
  let bytes
  try { bytes = fs.readFileSync(fd) } finally { fs.closeSync(fd) }
  const got = sha256(bytes)
  need(got === reg.production_lock_module_sha256, 'LOCK_MODULE_MISMATCH', { want: reg.production_lock_module_sha256, got })
  return import(`data:text/javascript;base64,${bytes.toString('base64')}`)
}

export function preflight(reg, entryId, { self = process.argv[1], uid = process.getuid?.() } = {}) {
  need(fs.realpathSync(reg.runtime_root) === reg.runtime_root, 'ROOT_NOT_PHYSICAL', { root: reg.runtime_root })
  need(uid === reg.lock_owner_uid, 'LOCK_OWNER_MISMATCH', { want: reg.lock_owner_uid, got: uid })
  need(fs.realpathSync(self) === reg.wrapper.path, 'WRAPPER_NOT_REGISTERED', { self })
  checkPath({ path: reg.wrapper.path, type: 'file', sha256: reg.wrapper.sha256 })
  checkPath({ path: reg.wrapper.reaper.path, type: 'file', sha256: reg.wrapper.reaper.sha256 })
  const entry = reg.retained.find(e => e?.id === entryId)
  need(entry, 'ENTRY_NOT_RETAINED', { entry: entryId })
  need(Array.isArray(entry.argv) && entry.argv.length && entry.argv.every(a => typeof a === 'string'), 'ENTRY_ARGV')
  need(path.isAbsolute(entry.argv[0]) && path.isAbsolute(String(entry.cwd ?? '')), 'ENTRY_ARGV_ABSOLUTE')
  return { entry, checked: checkEntry(reg, entry) }
}

// Operation arguments are not caller-chosen either: only exact vectors listed
// for the entry (default: none) are accepted.
export function checkArgs(entry, passthrough) {
  const allowed = entry.allowed_args ?? [[]]
  need(Array.isArray(allowed) && allowed.some(v => Array.isArray(v) && v.length === passthrough.length
    && v.every((x, i) => x === passthrough[i])), 'ENTRY_ARGS_NOT_ALLOWED', { args: passthrough })
}

// Exact production-lock.mjs contract: create-exclusive, 0600, "<pid>\n".
export function acquire(lockPath) {
  let fd
  try { fd = fs.openSync(lockPath, 'wx', 0o600) } catch (error) {
    if (error.code !== 'EEXIST') throw error
    let holder = null
    try { holder = fs.readFileSync(lockPath, 'utf8').trim() || null } catch {}
    return { busy: true, holder }
  }
  try {
    fs.writeFileSync(fd, `${process.pid}\n`)
    fs.fsyncSync(fd)
  } catch (error) {
    // Nothing else can own a path we created exclusively an instant ago.
    try { fs.closeSync(fd) } catch {}
    try { fs.unlinkSync(lockPath) } catch {}
    throw error
  }
  const st = fs.fstatSync(fd)
  return { busy: false, fd, dev: st.dev, ino: st.ino }
}

export function ownsLock(lockPath, held, pid = process.pid) {
  try {
    const st = fs.lstatSync(lockPath)
    if (!st.isFile() || st.dev !== held.dev || st.ino !== held.ino) return false
    return fs.readFileSync(lockPath, 'utf8') === `${pid}\n`
  } catch { return false }
}

// Release only our own inode; otherwise leave everything for the owner.
export function release(lockPath, held) {
  const own = ownsLock(lockPath, held)
  if (own) fs.unlinkSync(lockPath)
  try { fs.closeSync(held.fd) } catch {}
  return own
}

export function groupMembers(pgid) {
  if (fs.existsSync('/proc/self/stat')) {
    const members = []
    for (const name of fs.readdirSync('/proc')) {
      if (!/^\d+$/u.test(name)) continue
      try {
        const text = fs.readFileSync(`/proc/${name}/stat`, 'utf8')
        const fields = text.slice(text.lastIndexOf(')') + 2).split(' ')
        // fields[0]=state, [2]=pgrp; zombies are already gone for our purposes.
        if (Number(fields[2]) === pgid && fields[0] !== 'Z') members.push(Number(name))
      } catch {}
    }
    return members
  }
  const r = spawnSync('/bin/ps', ['-A', '-o', 'pid=,pgid=,stat='], { encoding: 'utf8' })
  if (r.status !== 0) return null
  return r.stdout.split('\n').map(l => l.trim().split(/\s+/u)).filter(f => Number(f[1]) === pgid && !String(f[2]).startsWith('Z')).map(f => Number(f[0]))
}

const status = line => process.stderr.write(`${JSON.stringify({ tool: 'jp107-deploy-staged', at: new Date().toISOString(), ...line })}\n`)

export async function main(argv = process.argv.slice(2)) {
  const t0 = process.hrtime.bigint()
  const ms = () => Number(process.hrtime.bigint() - t0) / 1e6
  let args, reg, digest, entry, lockMod
  try {
    args = parseArgs(argv)
    ;({ reg, digest } = loadRegistry(args.registry, args['registry-sha256']))
    ;({ entry } = preflight(reg, args.entry))
    checkArgs(entry, args.passthrough)
    lockMod = await loadLockModule(reg)
  } catch (error) {
    const code = error instanceof Refusal ? error.code : 'PREFLIGHT_ERROR'
    status({ status: 'REFUSED_BEFORE_LOCK', code, detail: error.detail ?? { error: error.message }, elapsed_ms: ms() })
    return code === 'USAGE' ? EXIT.USAGE : EXIT.REFUSED
  }
  const lockPath = lockMod.productionLockPath(path.join(reg.runtime_root, 'podcast'))
  // The lock directory must already exist as the physical runtime directory;
  // this tool never creates it.
  let lockDirOk = false
  try { lockDirOk = fs.realpathSync(path.dirname(lockPath)) === path.dirname(lockPath) && fs.lstatSync(path.dirname(lockPath)).isDirectory() } catch {}
  if (!lockDirOk) {
    status({ status: 'REFUSED_BEFORE_LOCK', code: 'LOCK_DIR_NOT_PHYSICAL', detail: { dir: path.dirname(lockPath) }, elapsed_ms: ms() })
    return EXIT.REFUSED
  }
  // A signal between acquiring and spawning must not kill us with the lock
  // left behind: remember it and skip the child.
  let early = null
  const earlyHandlers = Object.fromEntries(['SIGINT', 'SIGTERM', 'SIGHUP'].map(s => [s, () => { early = s }]))
  for (const [s, h] of Object.entries(earlyHandlers)) process.on(s, h)
  const held = acquire(lockPath)
  if (held.busy) {
    let lockMtimeMs = null
    try { lockMtimeMs = fs.statSync(lockPath).mtimeMs } catch {}
    status({ status: 'DEPLOY_LOCK_BUSY', entry: entry.id, lock: lockPath, holder_pid: held.holder,
      holder_alive: lockMod.lockHolderAlive(held.holder, { lockMtimeMs }), registry_sha256: digest, elapsed_ms: ms() })
    for (const [s, h] of Object.entries(earlyHandlers)) process.off(s, h)
    return EXIT.BUSY
  }
  status({ status: 'LOCK_HELD', entry: entry.id, lock: lockPath, pid: process.pid, inode: held.ino, registry_sha256: digest, elapsed_ms: ms() })
  let code = EXIT.REFUSED
  try {
    // Re-check after the lock: a dependency changed in between is refused
    // before the child starts.
    try { checkEntry(reg, entry) } catch (error) {
      status({ status: 'REFUSED_UNDER_LOCK', code: error.code ?? 'CHECK_ERROR', detail: error.detail ?? { error: error.message }, elapsed_ms: ms() })
      return EXIT.REFUSED
    }
    if (early) { status({ status: 'SIGNALLED_BEFORE_SPAWN', signal: early, elapsed_ms: ms() }); return 128 + (({ SIGHUP: 1, SIGINT: 2, SIGTERM: 15 })[early]) }
    // reaper.py (child subreaper) exits only after every descendant ended,
    // including ones that left the process group (GNU timeout does).
    checkPath({ path: reg.wrapper.reaper.path, type: 'file', sha256: reg.wrapper.reaper.sha256 })
    const child = spawn(reg.wrapper.python, ['-B', reg.wrapper.reaper.path, ...entry.argv, ...args.passthrough], {
      cwd: entry.cwd, detached: true, stdio: ['ignore', 'pipe', 'pipe'],
      // Set by this process (caller values are overwritten).  They only tell
      // the child where the already verified registry is; the child re-checks
      // its digest and proves the lock from OS facts (lockcheck.py).
      // PYTHONDONTWRITEBYTECODE: Python in the chain must not leave
      // __pycache__ in retained/package directories (drill finding).
      env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1', JCV_SHARED_DEPLOY_LOCK: lockPath,
        JCV_SHARED_DEPLOY_REGISTRY: path.resolve(args.registry), JCV_SHARED_DEPLOY_REGISTRY_SHA256: digest } })
    const pgid = child.pid
    child.stdout.pipe(process.stdout)
    child.stderr.pipe(process.stderr)
    const forward = signal => () => {
      status({ status: 'SIGNAL_FORWARDED', signal, pgid })
      // Only to the reaper: it passes the signal on to every descendant once
      // (also those outside the process group).
      try { process.kill(pgid, signal) } catch {}
    }
    const handlers = Object.fromEntries(['SIGINT', 'SIGTERM', 'SIGHUP'].map(s => [s, forward(s)]))
    for (const [s, h] of Object.entries(handlers)) process.on(s, h)
    for (const [s, h] of Object.entries(earlyHandlers)) process.off(s, h)
    // 'close' = child exited AND every holder of its stdout/stderr closed them.
    const [exitCode, signal] = await new Promise((resolve, reject) => {
      child.once('error', reject)
      child.once('close', (c, s) => resolve([c, s]))
    }).catch(error => { status({ status: 'SPAWN_FAILED', error: error.message }); return [null, null] })
    status({ status: 'CHILD_CLOSED', exit_code: exitCode, signal, elapsed_ms: ms() })
    let last = 0
    for (;;) {
      if (!pgid) break
      const members = groupMembers(pgid)
      if (members && members.length === 0) break
      if (ms() - last > 30_000) { last = ms(); status({ status: 'CHAIN_STILL_RUNNING', pgid, members, elapsed_ms: ms() }) }
      await delay(100)
    }
    for (const [s, h] of Object.entries(handlers)) process.off(s, h)
    code = exitCode ?? (signal ? 128 + (({ SIGHUP: 1, SIGINT: 2, SIGKILL: 9, SIGTERM: 15 })[signal] ?? 0) : EXIT.REFUSED)
    status({ status: 'CHAIN_DRAINED', exit_code: code, elapsed_ms: ms() })
    return code
  } finally {
    for (const [s, h] of Object.entries(earlyHandlers)) process.off(s, h)
    const own = release(lockPath, held)
    status({ status: own ? 'LOCK_RELEASED' : 'LOCK_IDENTITY_CHANGED_LEFT_IN_PLACE', lock: lockPath, elapsed_ms: ms() })
    if (!own) process.exitCode = EXIT.LOCK_IDENTITY
  }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(new URL(import.meta.url).pathname)) {
  const code = await main()
  process.exitCode = process.exitCode || code
}
