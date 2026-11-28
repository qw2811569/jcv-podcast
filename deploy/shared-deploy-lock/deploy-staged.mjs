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
// TICK_ALREADY_RUNNING (exit 0).  Liveness by name is a diagnostic of that
// module; it never authorises anything here.
//
// Authorisation (all before the lock is taken, so before any business write):
//   1. a root-written trust anchor ANCHOR_DIR/<sha256 of the registry>.json
//      (root-owned path, not group/other writable) names this registry and one
//      sealed controller package (seal.json digest) -- the caller supplies no
//      digest at all;
//   2. the package's seal.json has that digest, and this file and reaper.py are
//      the sealed artifacts (this process runs from the package itself);
//   3. the runtime root's lock module, the lock owner, the entry's argv, cwd,
//      files, dependencies and exact allowed operation arguments come from the
//      anchored registry.
// The lock is held until reaper.py (child subreaper) reports on its private
// fd 3 that every descendant ended, and the process group is empty.  Without
// that report (e.g. the reaper was killed) the chain is unproven: the lock is
// left in place (a visible dead-holder lock, never cleared here) and the exit
// code is 72.  It is only unlinked when the path still names the inode this
// process created with its own PID inside.
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn, spawnSync } from 'node:child_process'
import { setTimeout as delay } from 'node:timers/promises'

export const EXIT = Object.freeze({ USAGE: 64, REFUSED: 65, LOCK_IDENTITY: 70, CHAIN_UNPROVEN: 72, BUSY: 75 })
export const ANCHOR_DIR = '/etc/jcv-podcast/jp107-anchor.d'
const MODULE = 'podcast/tools/lib/production-lock.mjs'
const SELF_ARTIFACT = 'shared-deploy-lock/deploy-staged.mjs'
const REAPER_ARTIFACT = 'shared-deploy-lock/reaper.py'

export class Refusal extends Error {
  constructor(code, detail = {}) { super(code); this.code = code; this.detail = detail }
}
const need = (ok, code, detail) => { if (!ok) throw new Refusal(code, detail) }
const sha256 = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
const HEX64 = /^[0-9a-f]{64}$/u
const octal = mode => (mode & 0o7777).toString(8).padStart(4, '0')

export function parseArgs(argv) {
  const out = { passthrough: [] }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--') { out.passthrough = argv.slice(i + 1); break }
    if (!['--registry', '--entry'].includes(a)) throw new Refusal('USAGE', { arg: a })
    const v = argv[++i]
    if (v === undefined) throw new Refusal('USAGE', { arg: a })
    out[a.slice(2)] = v
  }
  for (const k of ['registry', 'entry']) need(typeof out[k] === 'string' && out[k], 'USAGE', { missing: k })
  return out
}

// Read one file without following links; the bytes returned are the lstat'ed inode.
function readNoFollow(file) {
  const st = fs.lstatSync(file)
  const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW)
  try {
    const fst = fs.fstatSync(fd)
    need(fst.ino === st.ino && fst.dev === st.dev, 'CHANGED_DURING_READ', { file })
    return { st, bytes: fs.readFileSync(fd) }
  } finally { fs.closeSync(fd) }
}

const rootOwned = (st, dir) => (dir ? st.isDirectory() : st.isFile()) && st.uid === 0 && (st.mode & 0o022) === 0

// The anchor for exactly this registry digest, written by root.
export function verifyAnchor(registryDigest) {
  let p = '/'
  for (const part of ANCHOR_DIR.split('/').filter(Boolean)) {
    p = path.join(p, part)
    let st
    try { st = fs.lstatSync(p) } catch { throw new Refusal('ANCHOR_MISSING', { path: p }) }
    need(rootOwned(st, true), 'ANCHOR_DIR_NOT_ROOT_OWNED', { path: p })
  }
  const file = path.join(ANCHOR_DIR, `${registryDigest}.json`)
  let read
  try { read = readNoFollow(file) } catch (error) {
    if (error instanceof Refusal) throw error
    throw new Refusal('REGISTRY_NOT_ANCHORED', { registry_sha256: registryDigest })
  }
  need(rootOwned(read.st, false) && read.st.nlink === 1, 'ANCHOR_FILE_NOT_ROOT_OWNED', { file })
  const anchor = JSON.parse(read.bytes.toString('utf8'))
  need(anchor?.schema === 'jp107-trust-anchor/v1' && anchor.registry_sha256 === registryDigest
    && HEX64.test(String(anchor.controller_seal_sha256)), 'ANCHOR_CONTENT', { file })
  return anchor
}

export function loadRegistry(file) {
  const bytes = readNoFollow(file).bytes
  const digest = sha256(bytes)
  const anchor = verifyAnchor(digest)
  const reg = JSON.parse(bytes.toString('utf8'))
  need(reg?.schema === 'jp107-shared-deploy-lock-registry/v2', 'REGISTRY_SCHEMA')
  need(path.isAbsolute(String(reg.runtime_root ?? '')), 'REGISTRY_ROOT')
  need(path.isAbsolute(String(reg.package_dir ?? '')), 'REGISTRY_PACKAGE')
  need(path.isAbsolute(String(reg.python ?? '')), 'REGISTRY_PYTHON')
  need(path.isAbsolute(String(reg.node ?? '')), 'REGISTRY_NODE')
  need(HEX64.test(String(reg.node_sha256)), 'REGISTRY_NODE_SHA256')
  need(Number.isSafeInteger(reg.lock_owner_uid), 'REGISTRY_OWNER')
  need(HEX64.test(String(reg.production_lock_module_sha256)), 'REGISTRY_LOCK_MODULE')
  need(Array.isArray(reg.retained), 'REGISTRY_RETAINED')
  return { reg, digest, anchor }
}

// Every component from / to file root-owned, not group/other writable; the
// file a regular single link.  A non-root account cannot have replaced it.
export function rootOwnedChain(file) {
  let cur = '/'
  const parts = fs.realpathSync(file).split('/').filter(Boolean)
  return parts.every((part, i) => {
    cur = path.join(cur, part)
    const st = fs.lstatSync(cur)
    const last = i === parts.length - 1
    return (last ? st.isFile() && st.nlink === 1 : st.isDirectory()) && st.uid === 0 && (st.mode & 0o022) === 0
  })
}

// The sealed package named by the anchor: seal.json digest, then this file and
// reaper.py against the seal's artifacts.
export function verifyPackage(reg, anchor, self) {
  need(fs.realpathSync(reg.package_dir) === reg.package_dir, 'PACKAGE_NOT_PHYSICAL', { dir: reg.package_dir })
  const seal = readNoFollow(path.join(reg.package_dir, 'seal.json')).bytes
  need(sha256(seal) === anchor.controller_seal_sha256, 'PACKAGE_SEAL_NOT_ANCHORED')
  const artifacts = JSON.parse(seal.toString('utf8')).artifacts ?? {}
  const wrapper = path.join(reg.package_dir, SELF_ARTIFACT)
  need(fs.realpathSync(self) === wrapper, 'WRAPPER_NOT_FROM_PACKAGE', { self })
  // JP-107 r6: owner-approved install premise (11/28 23:5x): from / to each file root-owned, not group/other
  // writable -- seal, wrapper and reaper -- enforced before the lock.
  for (const rel of ['seal.json', SELF_ARTIFACT, REAPER_ARTIFACT]) {
    need(rootOwnedChain(path.join(reg.package_dir, rel)), 'PACKAGE_NOT_ROOT_OWNED_INSTALL', { rel })
  }
  for (const rel of [SELF_ARTIFACT, REAPER_ARTIFACT]) {
    need(HEX64.test(String(artifacts[rel])), 'PACKAGE_ARTIFACT_MISSING', { rel })
    need(sha256(readNoFollow(path.join(reg.package_dir, rel)).bytes) === artifacts[rel], 'PACKAGE_DRIFT', { rel })
  }
  const installRootOwned = ['seal.json', SELF_ARTIFACT, REAPER_ARTIFACT].every(rel => rootOwnedChain(path.join(reg.package_dir, rel)))
  return { wrapper, reaper: path.join(reg.package_dir, REAPER_ARTIFACT), reaperSha: artifacts[REAPER_ARTIFACT],
    selfSha: artifacts[SELF_ARTIFACT], installRootOwned }
}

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
    const got = sha256(readNoFollow(spec.path).bytes)
    need(got === spec.sha256, 'DEPENDENCY_SHA_MISMATCH', { path: spec.path, want: spec.sha256, got })
  }
  return { path: spec.path, type, mode: octal(st.mode), uid: st.uid, ino: st.ino }
}

export function checkEntry(reg, entry) {
  return [...(entry.files ?? []), ...(entry.dependencies ?? [])].map(checkPath)
}

// The runtime root's own lock module, imported from the verified bytes.
export async function loadLockModule(reg) {
  const { bytes } = readNoFollow(path.join(reg.runtime_root, MODULE))
  const got = sha256(bytes)
  need(got === reg.production_lock_module_sha256, 'LOCK_MODULE_MISMATCH', { want: reg.production_lock_module_sha256, got })
  return import(`data:text/javascript;base64,${bytes.toString('base64')}`)
}

export function preflight(reg, entryId, { uid = process.getuid?.() } = {}) {
  need(fs.realpathSync(reg.runtime_root) === reg.runtime_root, 'ROOT_NOT_PHYSICAL', { root: reg.runtime_root })
  // The interpreter running this wrapper is the anchored one (children check the same /proc exe).
  need(fs.realpathSync(process.execPath) === reg.node, 'NODE_NOT_REGISTERED', { exe: process.execPath })
  // the running interpreter image (not the path) is the anchored one, and nothing was preloaded into it
  need(sha256(fs.readFileSync('/proc/self/exe')) === reg.node_sha256, 'NODE_IMAGE_NOT_ANCHORED')
  need(process.execArgv.length === 0 && !process.env.NODE_OPTIONS, 'NODE_PRELOAD_NOT_ALLOWED', { execArgv: process.execArgv })
  need(uid === reg.lock_owner_uid, 'LOCK_OWNER_MISMATCH', { want: reg.lock_owner_uid, got: uid })
  const entry = reg.retained.find(e => e?.id === entryId)
  need(entry, 'ENTRY_NOT_RETAINED', { entry: entryId })
  need(Array.isArray(entry.argv) && entry.argv.length && entry.argv.every(a => typeof a === 'string'), 'ENTRY_ARGV')
  need(path.isAbsolute(entry.argv[0]) && path.isAbsolute(String(entry.cwd ?? '')), 'ENTRY_ARGV_ABSOLUTE')
  return { entry, checked: checkEntry(reg, entry) }
}

// Operation arguments are not caller-chosen: only exact vectors listed for the
// entry (default: none) are accepted.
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

export function release(lockPath, held) {
  const own = ownsLock(lockPath, held)
  if (own) fs.unlinkSync(lockPath)
  try { fs.closeSync(held.fd) } catch {}
  return own
}

export function groupMembers(pgid) {
  if (!fs.existsSync('/proc/self/stat')) return null
  const members = []
  for (const name of fs.readdirSync('/proc')) {
    if (!/^\d+$/u.test(name)) continue
    try {
      const text = fs.readFileSync(`/proc/${name}/stat`, 'utf8')
      const fields = text.slice(text.lastIndexOf(')') + 2).split(' ')
      if (Number(fields[2]) === pgid && fields[0] !== 'Z') members.push(Number(name))
    } catch {}
  }
  return members
}

const status = line => process.stderr.write(`${JSON.stringify({ tool: 'jp107-deploy-staged', at: new Date().toISOString(), ...line })}\n`)
const SIGNO = { SIGHUP: 1, SIGINT: 2, SIGKILL: 9, SIGTERM: 15 }

// JP-107 r5: this instance's attestation for its children.  An unlinked file
// (only reachable through the inherited fd 4, which this process keeps open
// until it exits) naming exactly what this instance checked: its own bytes as
// read at start, the anchored registry digest it authorised against, the
// entry, the allowed arguments it accepted, the lock inode it holds.  A child
// proves the attestation comes from the lock holder by finding the same inode
// among the holder's open fds (lockcheck.py).  It is the holder's statement;
// it cannot prove which code a same-account process executes (listed blocker).
export function attestation(fields) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jp107-att-'))
  const file = path.join(dir, 'attestation.json')
  const wfd = fs.openSync(file, 'wx', 0o600)
  let rfd
  try {
    fs.writeFileSync(wfd, JSON.stringify({ schema: 'jp107-holder-attestation/v1', ...fields }))
    fs.fsyncSync(wfd)
    rfd = fs.openSync(file, 'r')  // children receive a read-only descriptor of the same inode
  } finally {
    fs.closeSync(wfd)
    fs.unlinkSync(file)
    fs.rmdirSync(dir)
  }
  return rfd
}

export async function main(argv = process.argv.slice(2)) {
  const t0 = process.hrtime.bigint()
  // the bytes this instance was started from (sealed-artifact check below compares the same file)
  let selfAtStart = null
  try { selfAtStart = sha256(readNoFollow(process.argv[1]).bytes) } catch {}
  const ms = () => Number(process.hrtime.bigint() - t0) / 1e6
  let args, reg, digest, anchor, pkg, entry, lockMod
  try {
    args = parseArgs(argv)
    ;({ reg, digest, anchor } = loadRegistry(args.registry))
    pkg = verifyPackage(reg, anchor, process.argv[1])
    need(selfAtStart === pkg.selfSha, 'WRAPPER_BYTES_AT_START_NOT_SEALED')
    ;({ entry } = preflight(reg, args.entry))
    checkArgs(entry, args.passthrough)
    lockMod = await loadLockModule(reg)
  } catch (error) {
    const code = error instanceof Refusal ? error.code : 'PREFLIGHT_ERROR'
    status({ status: 'REFUSED_BEFORE_LOCK', code, detail: error.detail ?? { error: error.message }, elapsed_ms: ms() })
    return code === 'USAGE' ? EXIT.USAGE : EXIT.REFUSED
  }
  const lockPath = lockMod.productionLockPath(path.join(reg.runtime_root, 'podcast'))
  let lockDirOk = false
  try { lockDirOk = fs.realpathSync(path.dirname(lockPath)) === path.dirname(lockPath) && fs.lstatSync(path.dirname(lockPath)).isDirectory() } catch {}
  if (!lockDirOk) {
    status({ status: 'REFUSED_BEFORE_LOCK', code: 'LOCK_DIR_NOT_PHYSICAL', detail: { dir: path.dirname(lockPath) }, elapsed_ms: ms() })
    return EXIT.REFUSED
  }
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
  status({ status: 'LOCK_HELD', entry: entry.id, lock: lockPath, pid: process.pid, inode: held.ino, registry_sha256: digest,
    controller_seal_sha256: anchor.controller_seal_sha256, elapsed_ms: ms() })
  // Until the child is started the lock may be released (nothing ran).  From
  // spawn on it is kept unless the whole chain is proven ended: any failure,
  // exception or missing proof leaves it in place.
  let releaseAllowed = true
  try {
    try { checkEntry(reg, entry); checkPath({ path: pkg.reaper, type: 'file', sha256: pkg.reaperSha }) } catch (error) {
      status({ status: 'REFUSED_UNDER_LOCK', code: error.code ?? 'CHECK_ERROR', detail: error.detail ?? { error: error.message }, elapsed_ms: ms() })
      return EXIT.REFUSED
    }
    if (early) { status({ status: 'SIGNALLED_BEFORE_SPAWN', signal: early, elapsed_ms: ms() }); return 128 + SIGNO[early] }
    // fd 3 is a private report channel of the reaper (it is made
    // non-inheritable there, so no descendant can write the report).
    const attFd = attestation({ holder_pid: process.pid, lock_dev: held.dev, lock_ino: held.ino,
      registry_realpath: fs.realpathSync(args.registry), registry_sha256: digest, controller_seal_sha256: anchor.controller_seal_sha256,
      wrapper_sha256_at_start: selfAtStart, entry: entry.id, args: args.passthrough, args_allowed_by_registry: true,
      install_root_owned: pkg.installRootOwned })
    releaseAllowed = false
    const child = spawn(reg.python, ['-B', pkg.reaper, ...entry.argv, ...args.passthrough], {
      cwd: entry.cwd, detached: true, stdio: ['ignore', 'pipe', 'pipe', 'pipe', attFd],
      // Set here (caller values overwritten); they only locate the registry.
      // Children re-check the anchor and prove the lock from OS facts.
      // PYTHONDONTWRITEBYTECODE: no __pycache__ in retained/package dirs.
      env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1', JCV_SHARED_DEPLOY_LOCK: lockPath,
        JCV_SHARED_DEPLOY_REGISTRY: path.resolve(args.registry), JCV_SHARED_DEPLOY_ATTEST_FD: '4' } })
    const pgid = child.pid
    let report = ''
    child.stdio[3]?.on('data', chunk => { report += chunk })
    child.stdout.pipe(process.stdout)
    child.stderr.pipe(process.stderr)
    const forward = signal => () => {
      status({ status: 'SIGNAL_FORWARDED', signal, pgid })
      try { process.kill(pgid, signal) } catch {}
    }
    const handlers = Object.fromEntries(['SIGINT', 'SIGTERM', 'SIGHUP'].map(s => [s, forward(s)]))
    for (const [s, h] of Object.entries(handlers)) process.on(s, h)
    for (const [s, h] of Object.entries(earlyHandlers)) process.off(s, h)
    const [exitCode, signal] = await new Promise((resolve, reject) => {
      child.once('error', reject)
      child.once('close', (c, s) => resolve([c, s]))
    }).catch(error => {
      status({ status: 'SPAWN_FAILED', error: error.message, started: Boolean(child.pid) })
      if (!child.pid) releaseAllowed = true  // no process was created at all
      return [null, null]
    })
    if (!child.pid) return EXIT.REFUSED
    status({ status: 'CHILD_CLOSED', exit_code: exitCode, signal, elapsed_ms: ms() })
    // Proof of the whole chain: the reaper's own report, exactly once, with
    // the exit status it is about to return.
    const m = /^REAPED_ALL (-?\d+)\n$/u.exec(report)
    const proven = Boolean(m) && signal === null && Number(m[1]) === exitCode
    let last = 0
    let groupEmpty = false
    for (;;) {
      const members = groupMembers(pgid)  // throws -> finally keeps the lock
      if (members === null) break         // no /proc: unprovable
      if (members.length === 0) { groupEmpty = true; break }
      if (ms() - last > 30_000) { last = ms(); status({ status: 'CHAIN_STILL_RUNNING', pgid, members, elapsed_ms: ms() }) }
      await delay(100)
    }
    for (const [s, h] of Object.entries(handlers)) process.off(s, h)
    if (!proven || !groupEmpty) {
      status({ status: 'CHAIN_DRAIN_UNPROVEN', exit_code: exitCode, signal, report_seen: Boolean(m), group_empty: groupEmpty, elapsed_ms: ms() })
      return EXIT.CHAIN_UNPROVEN
    }
    releaseAllowed = true
    status({ status: 'CHAIN_DRAINED', exit_code: exitCode, elapsed_ms: ms() })
    return exitCode
  } catch (error) {
    status({ status: 'WRAPPER_ERROR', error: String(error?.message ?? error), release_allowed: releaseAllowed, elapsed_ms: ms() })
    return releaseAllowed ? EXIT.REFUSED : EXIT.CHAIN_UNPROVEN
  } finally {
    for (const [s, h] of Object.entries(earlyHandlers)) process.off(s, h)
    if (!releaseAllowed) {
      try { fs.closeSync(held.fd) } catch {}
      status({ status: 'CHAIN_DRAIN_UNPROVEN_LOCK_LEFT', lock: lockPath, elapsed_ms: ms() })
      process.exitCode = EXIT.CHAIN_UNPROVEN
    } else {
      const own = release(lockPath, held)
      status({ status: own ? 'LOCK_RELEASED' : 'LOCK_IDENTITY_CHANGED_LEFT_IN_PLACE', lock: lockPath, elapsed_ms: ms() })
      if (!own) process.exitCode = EXIT.LOCK_IDENTITY
    }
  }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(new URL(import.meta.url).pathname)) {
  const code = await main()
  process.exitCode = process.exitCode || code
}
