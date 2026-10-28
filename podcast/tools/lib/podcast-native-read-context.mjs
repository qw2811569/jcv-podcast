import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { isDeepStrictEqual as equal } from 'node:util'
import crypto from 'node:crypto'
import { NativeWriterError, NativePhaseError } from './podcast-native-errors.mjs'

const CONTEXTS = new WeakMap(), TOKENS = new WeakMap(), ERRORS = new WeakSet(), MISSING = new WeakSet()
const RESOURCE_LEDGERS = new WeakMap(), RESOURCE_RESERVATIONS = new WeakMap()
const LEASES = new Map(), STACK = []
const CODE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const CAPS = Object.freeze({ file: 32 * 1024 * 1024, bytes: 256 * 1024 * 1024, files: 1024, directories: 256, depth: 32 })
const KEYS = ['dev', 'ino', 'mode', 'uid', 'gid', 'size', 'mtimeNs', 'ctimeNs', 'nlink']
let ambient = null, nextGeneration = 0, nextEntryGeneration = 0, nextLease = -1
const fdPath = fd => `/proc/self/fd/${fd}`
const childPath = (dir, name) => `${fdPath(dir.fd)}/${name}`
const generation = stat => KEYS.map(key => String(stat[key])).join(':')
const identity = (a, b) => a.dev === b.dev && a.ino === b.ino && a.mode === b.mode && a.uid === b.uid && a.gid === b.gid
const regular = stat => stat.isFile() && stat.nlink === 1n
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex')

// Private, process-local resource accounting shared by every native reader in
// one writer operation.  It deliberately carries no paths or authority.
export function createNativeResourceLedger(operation) {
  if (operation === null || typeof operation !== 'object') fail(null, 'NATIVE_READ_CONTEXT_INVALID', 'resource operation')
  const handle = Object.freeze(Object.create(null))
  RESOURCE_LEDGERS.set(handle, { operation, pid: process.pid, generation: Symbol('native-resource-ledger'), active: true,
    files: new Map(), directories: new Set(), bytes: 0, reservations: new Set(), poison: null })
  return handle
}
function resourceState(handle) {
  const state = handle && typeof handle === 'object' ? RESOURCE_LEDGERS.get(handle) : null
  if (!state || !state.active || state.pid !== process.pid) fail(null, 'NATIVE_READ_CONTEXT_INVALID', 'resource ledger lifetime')
  if (state.poison) throw state.poison
  return state
}
export function reserveNativeResource(handle, kind) {
  const state = resourceState(handle)
  if (!['file', 'directory'].includes(kind)) fail(null, 'NATIVE_READ_CONTEXT_INVALID', 'resource kind')
  const used = kind === 'file' ? state.files.size : state.directories.size
  const pending = [...state.reservations].filter(item => item.kind === kind).length
  const cap = kind === 'file' ? CAPS.files : CAPS.directories
  if (used + pending >= cap) fail(null, 'NATIVE_READ_CAPACITY', kind === 'file' ? '1024 regular files' : '256 held directories including ancestors')
  const reservation = Object.freeze(Object.create(null)), record = { state, kind, active: true }
  state.reservations.add(record); RESOURCE_RESERVATIONS.set(reservation, record); return reservation
}
export function commitNativeResource(handle, reservation, stat) {
  const state = resourceState(handle), record = RESOURCE_RESERVATIONS.get(reservation)
  if (!record || !record.active || record.state !== state) fail(null, 'NATIVE_READ_CONTEXT_INVALID', 'resource reservation')
  record.active = false; state.reservations.delete(record); RESOURCE_RESERVATIONS.delete(reservation)
  const key = `${stat.dev}:${stat.ino}`
  if (record.kind === 'file') state.files.set(key, Math.max(state.files.get(key) ?? 0, 0))
  else state.directories.add(key)
}
export function cancelNativeResource(handle, reservation) {
  const state = resourceState(handle), record = RESOURCE_RESERVATIONS.get(reservation)
  if (!record || !record.active || record.state !== state) fail(null, 'NATIVE_READ_CONTEXT_INVALID', 'resource reservation')
  record.active = false; state.reservations.delete(record); RESOURCE_RESERVATIONS.delete(reservation)
}
export function chargeNativeResourceContent(handle, stat) {
  const state = resourceState(handle)
  if (!stat?.isFile?.() || stat.nlink !== 1n && stat.nlink !== 1 || stat.size < 0 || BigInt(stat.size) > BigInt(CAPS.file)) fail(null, 'NATIVE_READ_CAPACITY', 'regular file <=32MiB')
  const key = `${stat.dev}:${stat.ino}`, size = Number(stat.size), prior = state.files.get(key) ?? 0, delta = Math.max(0, size - prior)
  if (!Number.isSafeInteger(size) || state.bytes + delta > CAPS.bytes) fail(null, 'NATIVE_READ_CAPACITY', '256MiB total')
  state.files.set(key, Math.max(prior, size)); state.bytes += delta
}
export function releaseNativeResourceLedger(handle) {
  const state = resourceState(handle)
  if (state.reservations.size) fail(null, 'NATIVE_READ_CONTEXT_INVALID', 'outstanding resource reservation')
  state.active = false; RESOURCE_LEDGERS.delete(handle)
}

function poison(state, error) {
  if (!(error instanceof NativeWriterError) && !(error instanceof NativePhaseError)) {
    error = new NativeWriterError('NATIVE_WRITER_OWNERSHIP_UNKNOWN', `NATIVE_READ_IO_FAILED ${error?.message ?? String(error)}`, error)
  }
  ERRORS.add(error)
  if (state) state.poison ??= error
  return state?.poison ?? error
}
function fail(state, code, detail = '', cause) {
  const family = ['NATIVE_READ_SOURCE_DRIFT', 'NATIVE_READ_SOURCE_UNSAFE', 'NATIVE_READ_RECORDING_MARKER_PRESENT'].includes(code)
    ? 'NATIVE_WRITER_OWNERSHIP_UNKNOWN' : 'NATIVE_WRITER_PREPARATION_INVALID'
  throw poison(state, new NativeWriterError(family, detail ? `${code} ${detail}` : code, cause))
}
export function isNativeReadContextError(error) { return error !== null && typeof error === 'object' && ERRORS.has(error) }
function live(handle, { poisoned = true } = {}) {
  const state = handle && typeof handle === 'object' ? CONTEXTS.get(handle) : null
  if (!state || state.pid !== process.pid || !state.active) fail(state, 'NATIVE_READ_CONTEXT_INVALID', 'handle/PID/lifetime')
  if (poisoned && state.poison) throw state.poison
  return state
}
function guarded(state, action) {
  try { return action() }
  catch (error) { if (MISSING.has(error)) throw error; throw poison(state, error) }
}
function canonicalRoot(value) {
  return typeof value === 'string' && path.isAbsolute(value) && path.resolve(value) === value && !value.includes('\0') && path.basename(value) === 'podcast'
}
function rootFor(state, absolute) {
  const roots = state.roots.filter(root => absolute === root || absolute.startsWith(root + path.sep)).sort((a, b) => b.length - a.length)
  if (!roots.length) {
    if (state.roots.some(root => root.startsWith(absolute === '/' ? '/' : absolute + path.sep))) return null
    fail(state, 'NATIVE_READ_PATH_UNSUPPORTED', absolute)
  }
  const root = roots[0], relative = path.relative(root, absolute)
  if (relative && relative.split(path.sep).length > CAPS.depth) fail(state, 'NATIVE_READ_CAPACITY', 'depth32')
  return root
}
function absolutePath(state, value) {
  let file = value
  if (file instanceof URL) {
    if (file.protocol !== 'file:') fail(state, 'NATIVE_READ_PATH_UNSUPPORTED', 'URL scheme')
    try { file = fileURLToPath(file) }
    catch (error) { fail(state, 'NATIVE_READ_PATH_UNSUPPORTED', 'file URL', error) }
  } else if (Buffer.isBuffer(file)) {
    const decoded = file.toString('utf8')
    if (!Buffer.from(decoded, 'utf8').equals(file)) fail(state, 'NATIVE_READ_PATH_UNSUPPORTED', 'lossless UTF8 Buffer required')
    file = decoded
  }
  if (typeof file !== 'string' || !file || file.includes('\0')) fail(state, 'NATIVE_READ_PATH_UNSUPPORTED', 'path type/NUL')
  const absolute = path.resolve(file)
  rootFor(state, absolute)
  return absolute
}
function missing(state, absolute, syscall) {
  const error = new Error(`ENOENT: no such file or directory, ${syscall} '${absolute}'`)
  Object.assign(error, { code: 'ENOENT', errno: -2, syscall, path: absolute }); MISSING.add(error)
  return error
}
function ownDirectory(state, absolute, named) {
  const fact = state.ownedDirectories.get(absolute)
  return fact && named.isDirectory() && !named.isSymbolicLink() && String(fact.dev) === String(named.dev) && String(fact.ino) === String(named.ino)
}
function checkOwnFile(state, absolute, fact, parent = null) {
  if (!fact || !Number.isInteger(fact.fd) || !fact.stat) fail(state, 'NATIVE_READ_SOURCE_DRIFT', 'unproven own file')
  const dir = parent ?? directory(state, path.dirname(absolute))
  verifyDirectory(state, dir)
  const held = fs.fstatSync(fact.fd, { bigint: true }), named = fs.lstatSync(childPath(dir, path.basename(absolute)), { bigint: true })
  if (!regular(held) || !regular(named) || !identity(held, named) ||
      String(held.dev) !== String(fact.stat.dev) || String(held.ino) !== String(fact.stat.ino) ||
      String(held.mode) !== String(fact.stat.mode) || String(held.uid) !== String(fact.stat.uid) || String(held.gid) !== String(fact.stat.gid) ||
      fs.readlinkSync(fdPath(fact.fd)) !== absolute) fail(state, 'NATIVE_READ_SOURCE_DRIFT', 'own descriptor identity')
  return held
}
function namespaceChainMatches(fact, initialGeneration, initialNames) {
  let change = fact
  const chain = []
  while (change.generation !== initialGeneration) {
    if (!change.previous || !change.operation || chain.length > CAPS.files + CAPS.directories) return false
    chain.push(change); change = change.previous
  }
  if (initialNames !== null && !equal(change.names, initialNames)) return false
  for (const step of chain.reverse()) {
    const names = new Set(step.previous.names), { name, added, own } = step.operation
    if (step.operation.kind || typeof name !== 'string' || name.includes('/') || typeof added !== 'boolean' || (added ? !own || names.has(name) : !names.has(name))) return false
    if (added) names.add(name); else names.delete(name)
    if (!equal([...names].sort(), step.names)) return false
  }
  return true
}
function calibrateDirectory(state, dir, current) {
  const fact = state.namespaces.get(dir.path)
  if (!fact || !fact.dir || fact.dir.path !== dir.path || !Array.isArray(fact.names) || fact.generation !== generation(current) ||
      !namespaceChainMatches(fact, dir.generation, dir.names)) return false
  const owner = fs.fstatSync(fact.dir.fd, { bigint: true })
  if (!owner.isDirectory() || !identity(owner, current) || generation(owner) !== fact.generation || fs.readlinkSync(fdPath(fact.dir.fd)) !== dir.path) return false
  const names = fs.readdirSync(fdPath(dir.fd)).sort()
  if (!equal(names, fact.names) || generation(fs.fstatSync(dir.fd, { bigint: true })) !== fact.generation) return false
  dir.big = current; dir.stat = fs.fstatSync(dir.fd); dir.generation = fact.generation
  if (dir.names !== null) dir.names = [...fact.names]
  return true
}
function applyPreparationGuardRenames(state) {
  for (const [destination, fact] of state.namespaces) {
    const operation = fact.operation
    if (operation?.kind !== 'preparation-guard-rename') continue
    const dir = state.dirs.get(operation.from)
    if (!dir) continue
    const from = path.join(state.root, state.episode, 'cowork', '.session-lock')
    const parentPath = path.join(path.dirname(from), '.session-lock-released'), token = path.basename(destination)
    const owner = operation.owner, source = operation.sourceParent, target = operation.targetParent
    if (operation.from !== from || operation.to !== destination || destination !== path.join(parentPath, token) ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u.test(token) ||
        state.dirs.has(destination) || dir.parent?.path !== path.dirname(from) ||
        !fact.previous || fact.previous.generation !== generation(operation.before) || fact.generation !== generation(operation.after) ||
        !equal(fact.names, ['owner']) || !equal(fact.previous.names, fact.names) || !identity(dir.big, operation.before) ||
        !namespaceChainMatches(fact.previous, dir.generation, dir.names) ||
        ['dev', 'ino', 'mode', 'uid', 'gid', 'size', 'mtimeNs', 'nlink'].some(key => operation.before[key] !== operation.after[key]) ||
        source?.after?.previous !== source?.before || target?.after?.previous !== target?.before ||
        state.namespaces.get(path.dirname(from)) !== source?.after || state.namespaces.get(parentPath) !== target?.after ||
        source?.after?.operation?.name !== '.session-lock' || source.after.operation.added !== false ||
        target?.after?.operation?.name !== token || target.after.operation.added !== true ||
        String(target.after.operation.own?.dev) !== String(operation.after.dev) || String(target.after.operation.own?.ino) !== String(operation.after.ino) ||
        !namespaceChainMatches(source.after, source.before.generation, source.before.names) ||
        !namespaceChainMatches(target.after, target.before.generation, target.before.names) ||
        state.ownedDirectories.get(destination) !== operation.directoryOwn || !operation.directoryOwn || state.ownedDirectories.has(from) ||
        !owner || owner.from !== path.join(from, 'owner') || owner.to !== path.join(destination, 'owner') ||
        state.ownedFiles.get(owner.to) !== owner.own || !owner.own || state.ownedFiles.has(owner.from) ||
        owner.own.fd !== owner.fd || owner.own.snapshot !== owner.snapshot || owner.snapshot.ns !== owner.ns ||
        owner.snapshot.ref.path !== owner.to || owner.ref.path !== owner.from || !owner.snapshot.raw.equals(owner.raw)) {
      fail(state, 'NATIVE_READ_SOURCE_DRIFT', 'own guard rename receipt')
    }
    const previousParent = dir.parent, nextParent = directory(state, parentPath)
    const held = fs.fstatSync(dir.fd, { bigint: true }), named = fs.lstatSync(childPath(nextParent, token), { bigint: true })
    const writerHeld = fs.fstatSync(fact.dir.fd, { bigint: true })
    if (!held.isDirectory() || !named.isDirectory() || named.isSymbolicLink() || !identity(dir.big, held) ||
        generation(held) !== fact.generation || generation(named) !== fact.generation || generation(writerHeld) !== fact.generation ||
        fs.readlinkSync(fdPath(dir.fd)) !== destination || fs.readlinkSync(fdPath(fact.dir.fd)) !== destination ||
        !equal(fs.readdirSync(fdPath(dir.fd)).sort(), fact.names)) fail(state, 'NATIVE_READ_SOURCE_DRIFT', 'own guard rename held directory')
    const ownerHeld = fs.fstatSync(owner.fd, { bigint: true }), ownerNamed = fs.lstatSync(childPath(dir, 'owner'), { bigint: true })
    if (!regular(ownerHeld) || !regular(ownerNamed) || generation(ownerHeld) !== owner.ns || generation(ownerNamed) !== owner.ns ||
        fs.readlinkSync(fdPath(owner.fd)) !== owner.to || !wholeBytes(state, owner.fd, ownerHeld).equals(owner.raw) ||
        generation(fs.fstatSync(owner.fd, { bigint: true })) !== owner.ns ||
        generation(fs.lstatSync(childPath(dir, 'owner'), { bigint: true })) !== owner.ns ||
        generation(fs.fstatSync(dir.fd, { bigint: true })) !== fact.generation) fail(state, 'NATIVE_READ_SOURCE_DRIFT', 'own guard rename unchanged owner')
    const files = [...state.files].filter(([absolute]) => absolute.startsWith(from + path.sep))
    const observations = [...state.observations].filter(([absolute]) => absolute === from || absolute.startsWith(from + path.sep))
    for (const [absolute] of state.dirs) if (absolute.startsWith(from + path.sep)) fail(state, 'NATIVE_READ_SOURCE_DRIFT', 'unexpected guard descendant directory')
    for (const [absolute, snapshot] of files) {
      if (absolute !== owner.from || snapshot.dir !== dir || snapshot.fd !== owner.fd || snapshot.ns !== owner.ns ||
          snapshot.ref.path !== absolute || snapshot.ownSnapshot !== owner.snapshot ||
          snapshot.raw !== null && (!Buffer.isBuffer(snapshot.raw) || !snapshot.raw.equals(owner.raw)) ||
          snapshot.raw === null && Reflect.ownKeys(snapshot.ref).some(key => key !== 'path') ||
          state.files.has(owner.to)) fail(state, 'NATIVE_READ_SOURCE_DRIFT', 'own guard rename observed owner')
    }
    for (const [absolute, item] of observations) {
      const suffix = absolute.slice(from.length), relocated = destination + suffix
      if (state.observations.has(relocated) || item.kind === 'directory' && item.dir !== dir ||
          item.kind === 'file' && (absolute !== owner.from || item.snapshot !== state.files.get(absolute)) ||
          item.kind === 'absent' && (!suffix || !absolute.endsWith(path.join(...item.parts)) ||
            path.join(item.dir.path, ...item.parts) !== absolute || item.pending && item.pending !== owner.own)) {
        fail(state, 'NATIVE_READ_SOURCE_DRIFT', 'own guard rename observation custody')
      }
    }
    // Only already-held observations move; their bytes/full file generation do
    // not change. The old names become absence proven by the same parent remove.
    state.dirs.delete(from)
    Object.assign(dir, { path: destination, name: token, parent: nextParent, big: held, stat: fs.fstatSync(dir.fd), generation: fact.generation })
    if (dir.names !== null) dir.names = [...fact.names]
    state.dirs.set(destination, dir)
    for (const [absolute, snapshot] of files) {
      snapshot.ref = Object.freeze({ ...snapshot.ref, path: owner.to })
      state.files.delete(absolute); state.files.set(owner.to, snapshot)
    }
    for (const [absolute, item] of observations) {
      const suffix = absolute.slice(from.length), parts = suffix ? suffix.slice(1).split(path.sep) : []
      const relocated = item.kind === 'absent' ? { ...item, path: destination + suffix, dir, parts } : item
      state.observations.set(destination + suffix, relocated)
      state.observations.set(absolute, { kind: 'absent', path: absolute, dir: previousParent, parts: ['.session-lock', ...parts], previous: item, rename: fact })
    }
    if (!state.observations.has(from)) state.observations.set(from, { kind: 'absent', path: from, dir: previousParent, parts: ['.session-lock'], rename: fact })
  }
}
function verifyDirectory(state, dir) {
  const held = fs.fstatSync(dir.fd, { bigint: true }), named = fs.lstatSync(dir.parent ? childPath(dir.parent, dir.name) : '/', { bigint: true })
  if (!held.isDirectory() || !named.isDirectory() || named.isSymbolicLink() || held.nlink < 1n ||
      named.nlink < 1n || held.nlink !== named.nlink || !identity(dir.big, held) || !identity(held, named) ||
      fs.readlinkSync(fdPath(dir.fd)) !== dir.path) fail(state, 'NATIVE_READ_SOURCE_DRIFT', 'directory identity')
  // An ancestor above all fixed roots only locates our named next component.
  // Its unrelated children may change; roots and actual data observations do
  // retain the complete generation, including size/nlink and nanosecond times.
  if (dir.locator && !dir.direct) return
  if (generation(held) !== generation(named)) fail(state, 'NATIVE_READ_SOURCE_DRIFT', 'directory named generation')
  if (generation(held) !== dir.generation && !calibrateDirectory(state, dir, held)) fail(state, 'NATIVE_READ_SOURCE_DRIFT', 'directory generation')
  if (dir.names !== null) {
    const names = fs.readdirSync(fdPath(dir.fd)).sort()
    if (!equal(names, dir.names) || generation(fs.fstatSync(dir.fd, { bigint: true })) !== dir.generation) fail(state, 'NATIVE_READ_SOURCE_DRIFT', 'complete directory inventory')
  }
}
function directory(state, absolute) {
  const old = state.dirs.get(absolute)
  if (old) { verifyDirectory(state, old); return old }
  if (state.dirs.size >= CAPS.directories) fail(state, 'NATIVE_READ_CAPACITY', '256 held directories including ancestors')
  const parent = absolute === '/' ? null : directory(state, path.dirname(absolute)), name = absolute === '/' ? '' : path.basename(absolute)
  if (state.dirs.size >= CAPS.directories) fail(state, 'NATIVE_READ_CAPACITY', '256 held directories including ancestors')
  const file = parent ? childPath(parent, name) : '/'
  const locator = !state.roots.some(root => absolute === root || absolute.startsWith(root + path.sep))
  if (parent) verifyDirectory(state, parent)
  const named = fs.lstatSync(file, { bigint: true })
  if (!named.isDirectory() || named.isSymbolicLink() || named.nlink < 1n) fail(state, 'NATIVE_READ_SOURCE_UNSAFE', 'directory required')
  const reservation = reserveNativeResource(state.resourceLedger, 'directory')
  let fd
  try { fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_DIRECTORY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK) }
  catch (error) { cancelNativeResource(state.resourceLedger, reservation); throw error }
  state.fds.push(fd)
  const held = fs.fstatSync(fd, { bigint: true }), after = fs.lstatSync(file, { bigint: true })
  if (!held.isDirectory() || !after.isDirectory() || !identity(named, held) || !identity(held, after) || held.nlink < 1n || held.nlink !== after.nlink ||
      !locator && (generation(named) !== generation(held) || generation(held) !== generation(after)) || fs.readlinkSync(fdPath(fd)) !== absolute) fail(state, 'NATIVE_READ_SOURCE_DRIFT', 'ancestor open')
  commitNativeResource(state.resourceLedger, reservation, held)
  const dir = { fd, path: absolute, name, parent, big: held, stat: fs.fstatSync(fd), generation: generation(held), names: null, locator, direct: false, dev: Number(held.dev), ino: Number(held.ino) }
  state.dirs.set(absolute, dir)
  if (parent) verifyDirectory(state, parent)
  return dir
}
function observedDirectory(state, absolute) {
  const dir = directory(state, absolute)
  if (dir.locator && !dir.direct) {
    // This is the first data observation of an otherwise addressing-only FD.
    // No previously observed root/data generation is ever refreshed here.
    const first = fs.fstatSync(dir.fd, { bigint: true })
    verifyDirectory(state, dir)
    dir.direct = true; dir.big = first; dir.stat = fs.fstatSync(dir.fd); dir.generation = generation(first)
    verifyDirectory(state, dir)
  }
  return dir
}
function wholeBytes(state, fd, stat) {
  if (!regular(stat) || stat.size < 0n || stat.size > BigInt(CAPS.file) || stat.size > BigInt(Number.MAX_SAFE_INTEGER)) fail(state, 'NATIVE_READ_CAPACITY', 'regular file <=32MiB')
  chargeNativeResourceContent(state.resourceLedger, stat)
  const raw = Buffer.alloc(Number(stat.size)); let offset = 0
  while (offset < raw.length) {
    const count = fs.readSync(fd, raw, offset, raw.length - offset, offset)
    if (!count) fail(state, 'NATIVE_READ_SOURCE_DRIFT', 'incomplete whole bytes')
    offset += count
  }
  if (fs.readSync(fd, Buffer.alloc(1), 0, 1, raw.length) !== 0) fail(state, 'NATIVE_READ_SOURCE_DRIFT', 'whole EOF')
  return raw
}
function countFile(state, stat) {
  const key = `${stat.dev}:${stat.ino}`
  if (state.physical.has(key)) return
  const reservation = reserveNativeResource(state.resourceLedger, 'file')
  commitNativeResource(state.resourceLedger, reservation, stat); state.physical.add(key)
}
function contentCharge(state, stat) {
  const key = `${stat.dev}:${stat.ino}`
  if (state.content.has(key)) return null
  const size = Number(stat.size)
  if (!Number.isSafeInteger(size) || size < 0 || state.bytes + size > CAPS.bytes) fail(state, 'NATIVE_READ_CAPACITY', '256MiB total')
  return { key, size }
}
function verifyFile(state, snapshot) {
  const held = fs.fstatSync(snapshot.fd, { bigint: true }), named = fs.lstatSync(childPath(snapshot.dir, snapshot.name), { bigint: true })
  if (!regular(held) || !regular(named) || generation(held) !== snapshot.ns || generation(named) !== snapshot.ns || fs.readlinkSync(fdPath(snapshot.fd)) !== snapshot.ref.path) fail(state, 'NATIVE_READ_SOURCE_DRIFT', 'regular file generation/path')
  if (snapshot.raw !== null && !Buffer.isBuffer(snapshot.raw)) fail(state, 'NATIVE_READ_SOURCE_DRIFT', 'snapshot content state')
  if (snapshot.raw !== null && (!wholeBytes(state, snapshot.fd, held).equals(snapshot.raw) || generation(fs.fstatSync(snapshot.fd, { bigint: true })) !== snapshot.ns || generation(fs.lstatSync(childPath(snapshot.dir, snapshot.name), { bigint: true })) !== snapshot.ns)) fail(state, 'NATIVE_READ_SOURCE_DRIFT', 'held whole bytes')
}
function ensureContent(state, snapshot) {
  verifyFile(state, snapshot)
  if (snapshot.raw !== null) return snapshot
  const before = fs.fstatSync(snapshot.fd, { bigint: true })
  const charge = contentCharge(state, before)
  if (snapshot.borrowed &&
      (state.ownedFiles.get(snapshot.ref.path) !== snapshot.own || snapshot.own?.fd !== snapshot.fd || snapshot.own?.snapshot !== snapshot.ownSnapshot ||
        snapshot.ownSnapshot?.fd !== snapshot.fd || snapshot.ownSnapshot?.ref?.path !== snapshot.ref.path ||
        snapshot.ownSnapshot?.ns !== snapshot.ns || !Buffer.isBuffer(snapshot.ownSnapshot?.raw))) {
    fail(state, 'NATIVE_READ_SOURCE_DRIFT', 'own content custody')
  }
  const raw = wholeBytes(state, snapshot.fd, before)
  const held = fs.fstatSync(snapshot.fd, { bigint: true }), named = fs.lstatSync(childPath(snapshot.dir, snapshot.name), { bigint: true })
  if (!regular(held) || !regular(named) || generation(before) !== snapshot.ns || generation(held) !== snapshot.ns || generation(named) !== snapshot.ns ||
      fs.readlinkSync(fdPath(snapshot.fd)) !== snapshot.ref.path || snapshot.borrowed &&
        (snapshot.ownSnapshot?.fd !== snapshot.fd || snapshot.ownSnapshot?.ref?.path !== snapshot.ref.path ||
          snapshot.ownSnapshot?.ns !== snapshot.ns || !Buffer.isBuffer(snapshot.ownSnapshot?.raw) || !snapshot.ownSnapshot.raw.equals(raw))) {
    fail(state, 'NATIVE_READ_SOURCE_DRIFT', 'content promotion')
  }
  if (charge) { state.content.add(charge.key); state.bytes += charge.size }
  snapshot.raw = raw
  snapshot.ref = Object.freeze({ path: snapshot.ref.path, bytes: raw.length, sha256: sha(raw) })
  return snapshot
}
function snapshotFile(state, absolute, dir, name, named) {
  if (!regular(named)) fail(state, 'NATIVE_READ_SOURCE_UNSAFE', 'regular nlink1 source required')
  const own = state.ownedFiles.get(absolute)
  let fd, stat, ns, ownSnapshot = null, borrowed = false
  if (own) {
    const current = checkOwnFile(state, absolute, own, dir)
    if (!own.snapshot) fail(state, 'NATIVE_READ_OWN_WRITE_PENDING', absolute)
    const original = own.snapshot
    if (original.fd !== own.fd || original.ref?.path !== absolute || original.ns !== generation(current) || !Buffer.isBuffer(original.raw)) fail(state, 'NATIVE_READ_SOURCE_DRIFT', 'own verified snapshot')
    fd = original.fd; stat = original.stat; ns = original.ns; ownSnapshot = original; borrowed = true
    countFile(state, current)
  } else {
    const reservation = reserveNativeResource(state.resourceLedger, 'file')
    fd = fs.openSync(childPath(dir, name), fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK)
    state.fds.push(fd)
    const before = fs.fstatSync(fd, { bigint: true })
    if (!regular(before) || generation(before) !== generation(named) || fs.readlinkSync(fdPath(fd)) !== absolute) fail(state, 'NATIVE_READ_SOURCE_DRIFT', 'first descriptor identity')
    commitNativeResource(state.resourceLedger, reservation, before)
    countFile(state, before)
    ns = generation(before); stat = fs.fstatSync(fd)
  }
  const current = fs.fstatSync(fd, { bigint: true }), after = fs.lstatSync(childPath(dir, name), { bigint: true })
  if (!regular(current) || !regular(after) || generation(current) !== ns || generation(after) !== ns) fail(state, 'NATIVE_READ_SOURCE_DRIFT', 'first snapshot readback')
  countFile(state, current)
  const snapshot = { fd, raw: null, stat, ns, dir, parent: dir, name, borrowed, own, ownSnapshot, ref: Object.freeze({ path: absolute }) }
  state.files.set(absolute, snapshot); verifyFile(state, snapshot)
  return snapshot
}
function verifyAbsence(state, observation) {
  let dir = observation.dir
  verifyDirectory(state, dir)
  for (let index = 0; index < observation.parts.length; index++) {
    const name = observation.parts[index], absolute = path.join(dir.path, name)
    let named
    try { named = fs.lstatSync(childPath(dir, name), { bigint: true }) }
    catch (error) {
      if (error.code === 'ENOENT') {
        if (observation.pending) fail(state, 'NATIVE_READ_SOURCE_DRIFT', 'own pending leaf disappeared')
        return
      }
      throw error
    }
    if (index < observation.parts.length - 1) {
      if (!ownDirectory(state, absolute, named)) fail(state, 'NATIVE_READ_SOURCE_DRIFT', 'foreign absent ancestor appeared')
      dir = directory(state, absolute)
    } else {
      if (ownDirectory(state, absolute, named)) {
        state.observations.set(observation.path, { kind: 'directory', dir: directory(state, absolute) })
        return
      }
      const own = state.ownedFiles.get(absolute)
      checkOwnFile(state, absolute, own, dir)
      if (own.snapshot) {
        const snapshot = snapshotFile(state, absolute, dir, name, named)
        state.observations.set(observation.path, { kind: 'file', snapshot })
      } else observation.pending = own
      return
    }
  }
}
function lookup(state, absolute) {
  const old = state.observations.get(absolute)
  if (old) {
    if (old.kind === 'absent') {
      verifyAbsence(state, old)
      const updated = state.observations.get(absolute)
      if (updated !== old) return updated
      if (old.pending) fail(state, 'NATIVE_READ_OWN_WRITE_PENDING', absolute)
      return old
    }
    if (old.kind === 'directory') verifyDirectory(state, old.dir)
    else verifyFile(state, old.snapshot)
    return old
  }
  if (state.roots.some(root => root === absolute || root.startsWith(absolute === '/' ? '/' : absolute + path.sep))) {
    const result = { kind: 'directory', dir: observedDirectory(state, absolute) }; state.observations.set(absolute, result); return result
  }
  const root = rootFor(state, absolute), parts = path.relative(root, absolute).split(path.sep)
  let dir = directory(state, root)
  for (let index = 0; index < parts.length; index++) {
    const name = parts[index], current = path.join(dir.path, name)
    verifyDirectory(state, dir)
    let named
    try { named = fs.lstatSync(childPath(dir, name), { bigint: true }) }
    catch (error) {
      if (error.code !== 'ENOENT') throw error
      const result = { kind: 'absent', path: absolute, dir, parts: parts.slice(index) }; state.observations.set(absolute, result); return result
    }
    if (named.isSymbolicLink()) fail(state, 'NATIVE_READ_SOURCE_UNSAFE', 'symlink')
    if (index < parts.length - 1 || named.isDirectory()) {
      dir = directory(state, current)
      if (index === parts.length - 1) { const result = { kind: 'directory', dir }; state.observations.set(absolute, result); return result }
    } else {
      const snapshot = snapshotFile(state, current, dir, name, named), result = { kind: 'file', snapshot }
      state.observations.set(absolute, result); return result
    }
  }
  fail(state, 'NATIVE_READ_PATH_UNSUPPORTED', absolute)
}
function verify(state) {
  if (state.poison) throw state.poison
  if (state.checking) return
  state.checking = true
  try {
    const freshness = state.assertFresh()
    if (freshness && typeof freshness.then === 'function') fail(state, 'NATIVE_READ_CONTEXT_INVALID', 'asynchronous freshness guard')
    applyPreparationGuardRenames(state)
    for (const dir of state.dirs.values()) verifyDirectory(state, dir)
    for (const file of state.files.values()) verifyFile(state, file)
    for (const item of state.observations.values()) if (item.kind === 'absent') verifyAbsence(state, item)
    for (const dir of state.dirs.values()) verifyDirectory(state, dir)
  } catch (error) { throw poison(state, error) }
  finally { state.checking = false }
}
export function createNativeReadContext({ podcastDir, episodeArg, assertFresh, ownedFiles, ownedDirectories, namespaces, resourceLedger }) {
  if (!canonicalRoot(podcastDir) || typeof episodeArg !== 'string' || !/^ep[1-9]\d*$/u.test(episodeArg) || typeof assertFresh !== 'function' ||
      !(ownedFiles instanceof Map) || !(ownedDirectories instanceof Map) || !(namespaces instanceof Map)) fail(null, 'NATIVE_READ_CONTEXT_INVALID', 'internal mint arguments')
  if (ambient !== null || process.platform !== 'linux' || ['O_NOFOLLOW', 'O_NONBLOCK', 'O_DIRECTORY'].some(key => typeof fs.constants[key] !== 'number')) fail(null, 'NATIVE_READ_CONTEXT_INVALID', 'platform/ambient mint')
  if (!Number.isSafeInteger(nextGeneration + 1)) fail(null, 'NATIVE_READ_CAPACITY', 'context generation exhausted')
  const ownsResourceLedger = resourceLedger === undefined
  if (ownsResourceLedger) resourceLedger = createNativeResourceLedger(Object.freeze({ kind: 'read-context' }))
  else resourceState(resourceLedger)
  const handle = Object.freeze(Object.create(null)), state = { handle, root: podcastDir, episode: episodeArg, roots: [...new Set([podcastDir, CODE_ROOT])], pid: process.pid, generation: ++nextGeneration,
    active: true, assertFresh, ownedFiles, ownedDirectories, namespaces, dirs: new Map(), files: new Map(), observations: new Map(), fds: [], physical: new Set(), content: new Set(), bytes: 0, leases: new Set(), checking: false, currentEntryGeneration: 0, poison: null }
  state.resourceLedger = resourceLedger; state.ownsResourceLedger = ownsResourceLedger
  CONTEXTS.set(handle, state)
  try {
    guarded(state, () => {
      directory(state, podcastDir); directory(state, CODE_ROOT)
      for (const relative of ['recording-binding.json', 'cowork/recording-completed.json', 'cowork/author-transaction.json', 'cowork/inbox-transaction.json']) {
        const marker = lookup(state, path.join(podcastDir, episodeArg, relative))
        if (marker.kind !== 'absent') fail(state, 'NATIVE_READ_RECORDING_MARKER_PRESENT', relative)
      }
      verify(state)
    })
    return handle
  } catch (error) {
    try { releaseNativeReadContext(handle) } catch {}
    throw error
  }
}
export function assertNativeReadContext(handle) { const state = live(handle); guarded(state, () => verify(state)) }
export function enterNativeReadContext(handle, { podcastDir, episodeArg, phase }) {
  const state = live(handle)
  if (podcastDir !== state.root || episodeArg !== state.episode || phase !== 'research' || ambient && ambient !== state) fail(state, 'NATIVE_READ_CONTEXT_INVALID', 'entry binding/cross transaction')
  assertNativeReadContext(handle)
  if (!Number.isSafeInteger(nextEntryGeneration + 1)) fail(state, 'NATIVE_READ_CAPACITY', 'entry generation exhausted')
  const token = Object.freeze(Object.create(null)), previous = ambient
  const record = { state, pid: process.pid, generation: state.generation, entryGeneration: ++nextEntryGeneration,
    previousEntryGeneration: state.currentEntryGeneration, depth: STACK.length, previous, active: true }
  state.currentEntryGeneration = record.entryGeneration
  TOKENS.set(token, record); STACK.push(token); ambient = state
  return token
}
export function leaveNativeReadContext(token) {
  const record = token && typeof token === 'object' ? TOKENS.get(token) : null
  if (!record || !record.active || record.pid !== process.pid || !record.state.active || record.generation !== record.state.generation ||
      record.entryGeneration !== record.state.currentEntryGeneration || STACK.at(-1) !== token || record.depth !== STACK.length - 1 || ambient !== record.state) fail(record?.state ?? ambient, 'NATIVE_READ_CONTEXT_INVALID', 'restore token/LIFO')
  STACK.pop(); ambient = record.previous; record.state.currentEntryGeneration = record.previousEntryGeneration
  record.active = false; TOKENS.delete(token)
}
export function hasNativeReadContext() { return ambient !== null }
export function releaseNativeReadContext(handle) {
  const state = live(handle, { poisoned: false })
  if (ambient === state || STACK.some(token => TOKENS.get(token)?.state === state)) fail(state, 'NATIVE_READ_CONTEXT_INVALID', 'release while entered')
  state.active = false
  for (const id of state.leases) LEASES.delete(id)
  state.leases.clear()
  let cleanup
  for (const fd of state.fds.reverse()) { try { fs.closeSync(fd) } catch (error) { cleanup ??= error } }
  state.fds.length = 0; state.files.clear(); state.dirs.clear(); state.observations.clear()
  if (state.ownsResourceLedger) { try { releaseNativeResourceLedger(state.resourceLedger) } catch (error) { cleanup ??= error } }
  if (cleanup) throw poison(state, cleanup)
}
export function nativeReadSourceSnapshot(handle, relative) {
  const state = live(handle)
  return guarded(state, () => {
    if (typeof relative !== 'string' || !relative || path.isAbsolute(relative) || relative.includes('\0') || relative.includes('\\') || relative.split('/').some(part => !part || part === '.' || part === '..')) fail(state, 'NATIVE_READ_PATH_UNSUPPORTED', 'source relative path')
    verify(state)
    const absolute = path.join(state.root, relative), item = lookup(state, absolute)
    if (item.kind === 'absent') { verify(state); throw missing(state, absolute, 'open') }
    if (item.kind !== 'file') fail(state, 'NATIVE_READ_SOURCE_UNSAFE', 'source file required')
    ensureContent(state, item.snapshot); verify(state); return item.snapshot
  })
}

function options(state, input, allowed) {
  if (input === undefined || input === null) return {}
  if (typeof input !== 'object' || Array.isArray(input) || Reflect.ownKeys(input).some(key => typeof key !== 'string' || !allowed.includes(key))) fail(state, 'NATIVE_READ_OPTIONS_UNSUPPORTED')
  const result = {}
  for (const key of Reflect.ownKeys(input)) {
    const value = Object.getOwnPropertyDescriptor(input, key)
    if (!value || !Object.hasOwn(value, 'value')) fail(state, 'NATIVE_READ_OPTIONS_UNSUPPORTED', 'accessor')
    result[key] = value.value
  }
  return result
}
function encoding(state, value, { buffer = false } = {}) {
  if (value === undefined || value === null) return null
  if (buffer && value === 'buffer') return 'buffer'
  if (typeof value !== 'string' || !Buffer.isEncoding(value)) fail(state, 'NATIVE_READ_OPTIONS_UNSUPPORTED', 'encoding')
  return value
}
function encoded(bytes, format) { return format === null || format === 'buffer' ? Buffer.from(bytes) : bytes.toString(format) }
function readFlags(state, flags = 'r') {
  if (flags === 'r' || flags === 'rs' || flags === 'sr') return
  const allowed = fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK | (fs.constants.O_CLOEXEC ?? 0) | (fs.constants.O_SYNC ?? 0)
  if (!Number.isSafeInteger(flags) || flags < 0 || flags > 0x7fffffff || (flags & ~allowed) !== 0) fail(state, 'NATIVE_READ_OPTIONS_UNSUPPORTED', 'read-only flags')
}
function statOptions(state, value) {
  const result = options(state, value, ['bigint', 'throwIfNoEntry'])
  if (result.bigint !== undefined && typeof result.bigint !== 'boolean' || result.throwIfNoEntry !== undefined && typeof result.throwIfNoEntry !== 'boolean') fail(state, 'NATIVE_READ_OPTIONS_UNSUPPORTED', 'stat options')
  return result
}
function leaseRecord(state, id) {
  const held = LEASES.get(id)
  if (!held || !held.active || held.state !== state || held.pid !== process.pid) fail(state, 'NATIVE_READ_FD_INVALID', 'closed/foreign lease')
  return held
}
function lease(state, id) {
  const held = leaseRecord(state, id)
  verifyFile(state, held.snapshot); return held
}
function makeLease(state, snapshot) {
  if (!Number.isSafeInteger(nextLease - 1)) fail(state, 'NATIVE_READ_CAPACITY', 'lease generation exhausted')
  const id = nextLease--, held = { state, snapshot, pid: process.pid, active: true, offset: 0 }
  LEASES.set(id, held); state.leases.add(id); return id
}
function statOf(state, item, value) {
  const stat = fs.fstatSync(item.kind === 'file' ? item.snapshot.fd : item.dir.fd, { bigint: value.bigint ?? false })
  return stat
}
function positionValue(state, input) {
  if (input === undefined || input === null) return null
  if (typeof input === 'bigint') {
    if (input < 0n || input > BigInt(Number.MAX_SAFE_INTEGER)) fail(state, 'NATIVE_READ_OPTIONS_UNSUPPORTED', 'position')
    return Number(input)
  }
  if (!Number.isSafeInteger(input) || input < 0) fail(state, 'NATIVE_READ_OPTIONS_UNSUPPORTED', 'position')
  return input
}
function readLease(state, args) {
  const held = leaseRecord(state, args[0]); let target, value
  if (ArrayBuffer.isView(args[1])) {
    target = args[1]
    if (args[2] !== null && typeof args[2] === 'object') value = options(state, args[2], ['offset', 'length', 'position'])
    else value = { offset: args[2], length: args[3], position: args[4] }
  } else {
    value = options(state, args[1], ['buffer', 'offset', 'length', 'position']); target = value.buffer
    if (!ArrayBuffer.isView(target)) fail(state, 'NATIVE_READ_OPTIONS_UNSUPPORTED', 'read buffer required')
  }
  const buffer = Buffer.from(target.buffer, target.byteOffset, target.byteLength), offset = value.offset ?? 0, length = value.length ?? buffer.length - offset
  if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(length) || length < 0 || offset + length > buffer.length) fail(state, 'NATIVE_READ_OPTIONS_UNSUPPORTED', 'buffer bounds')
  const position = positionValue(state, value.position), start = position ?? held.offset
  ensureContent(state, held.snapshot)
  const count = Math.min(length, Math.max(0, held.snapshot.raw.length - start))
  if (count) held.snapshot.raw.copy(buffer, offset, start, start + count)
  if (position === null) held.offset = start + count
  verifyFile(state, held.snapshot); return count
}
function dirent(name, parentPath, kind) {
  return Object.freeze({ name, parentPath, path: parentPath,
    isFile: () => kind === 'file', isDirectory: () => kind === 'directory', isSymbolicLink: () => false,
    isBlockDevice: () => false, isCharacterDevice: () => false, isFIFO: () => false, isSocket: () => false })
}
function validateCall(state, method, args) {
  if (method === 'closeSync') { leaseRecord(state, args[0]); return }
  if (method === 'fstatSync') { statOptions(state, args[1]); leaseRecord(state, args[0]); return }
  if (method === 'readSync') {
    leaseRecord(state, args[0]); let target, value
    if (ArrayBuffer.isView(args[1])) {
      target = args[1]
      value = args[2] !== null && typeof args[2] === 'object' ? options(state, args[2], ['offset', 'length', 'position']) : { offset: args[2], length: args[3], position: args[4] }
    } else {
      value = options(state, args[1], ['buffer', 'offset', 'length', 'position']); target = value.buffer
    }
    if (!ArrayBuffer.isView(target)) fail(state, 'NATIVE_READ_OPTIONS_UNSUPPORTED', 'read buffer required')
    const offset = value.offset ?? 0, length = value.length ?? target.byteLength - offset
    if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(length) || length < 0 || offset + length > target.byteLength) fail(state, 'NATIVE_READ_OPTIONS_UNSUPPORTED', 'buffer bounds')
    positionValue(state, value.position); return
  }
  if (method === 'readFileSync') {
    const value = typeof args[1] === 'string' ? { encoding: args[1] } : options(state, args[1], ['encoding', 'flag'])
    encoding(state, value.encoding); readFlags(state, value.flag)
    if (typeof args[0] === 'number') leaseRecord(state, args[0])
    else if (rootFor(state, absolutePath(state, args[0])) === null) fail(state, 'NATIVE_READ_PATH_UNSUPPORTED', 'above-root content read')
    return
  }
  if (method === 'openSync') {
    readFlags(state, args[1])
    if (args[2] !== undefined && !Number.isInteger(args[2])) fail(state, 'NATIVE_READ_OPTIONS_UNSUPPORTED', 'mode')
    if (rootFor(state, absolutePath(state, args[0])) === null) fail(state, 'NATIVE_READ_PATH_UNSUPPORTED', 'above-root file open')
    return
  }
  if (method === 'existsSync') { absolutePath(state, args[0]); return }
  if (method === 'statSync' || method === 'lstatSync') { statOptions(state, args[1]); absolutePath(state, args[0]); return }
  if (method === 'realpathSync' || method === 'realpathSync.native' || method === 'readdirSync') {
    const isList = method === 'readdirSync'
    const value = typeof args[1] === 'string' ? { encoding: args[1] } : options(state, args[1], isList ? ['encoding', 'withFileTypes'] : ['encoding'])
    encoding(state, value.encoding, { buffer: true })
    if (isList && value.withFileTypes !== undefined && typeof value.withFileTypes !== 'boolean') fail(state, 'NATIVE_READ_OPTIONS_UNSUPPORTED', 'Dirent')
    const absolute = absolutePath(state, args[0])
    if (isList && rootFor(state, absolute) === null) fail(state, 'NATIVE_READ_PATH_UNSUPPORTED', 'above-root enumeration')
    return
  }
  fail(state, 'NATIVE_READ_IO_UNSUPPORTED', String(method))
}
function dispatch(state, method, args) {
  if (method === 'readSync') return readLease(state, args)
  if (method === 'closeSync') {
    const held = lease(state, args[0]); held.active = false; LEASES.delete(args[0]); state.leases.delete(args[0]); return
  }
  if (method === 'fstatSync') {
    const value = statOptions(state, args[1]), held = lease(state, args[0])
    return fs.fstatSync(held.snapshot.fd, { bigint: value.bigint ?? false })
  }
  if (method === 'readFileSync') {
    const value = typeof args[1] === 'string' ? { encoding: args[1] } : options(state, args[1], ['encoding', 'flag'])
    const format = encoding(state, value.encoding); readFlags(state, value.flag)
    if (typeof args[0] === 'number') {
      const held = lease(state, args[0]); ensureContent(state, held.snapshot)
      const bytes = held.snapshot.raw.subarray(held.offset)
      held.offset = held.snapshot.raw.length; return encoded(bytes, format)
    }
    const absolute = absolutePath(state, args[0]), item = lookup(state, absolute)
    if (item.kind === 'absent') throw missing(state, absolute, 'open')
    if (item.kind !== 'file') fail(state, 'NATIVE_READ_SOURCE_UNSAFE', 'readFile regular source')
    ensureContent(state, item.snapshot)
    return encoded(item.snapshot.raw, format)
  }
  if (method === 'openSync') {
    readFlags(state, args[1])
    if (args[2] !== undefined && !Number.isInteger(args[2])) fail(state, 'NATIVE_READ_OPTIONS_UNSUPPORTED', 'mode')
    const absolute = absolutePath(state, args[0]), item = lookup(state, absolute)
    if (item.kind === 'absent') throw missing(state, absolute, 'open')
    if (item.kind !== 'file') fail(state, 'NATIVE_READ_SOURCE_UNSAFE', 'read lease regular source')
    return makeLease(state, item.snapshot)
  }
  if (method === 'existsSync') return lookup(state, absolutePath(state, args[0])).kind !== 'absent'
  if (method === 'statSync' || method === 'lstatSync') {
    const value = statOptions(state, args[1]), absolute = absolutePath(state, args[0]), item = lookup(state, absolute)
    if (item.kind === 'absent') {
      if (value.throwIfNoEntry === false) return undefined
      throw missing(state, absolute, 'stat')
    }
    return statOf(state, item, value)
  }
  if (method === 'realpathSync' || method === 'realpathSync.native') {
    const value = typeof args[1] === 'string' ? { encoding: args[1] } : options(state, args[1], ['encoding'])
    const format = encoding(state, value.encoding, { buffer: true }), absolute = absolutePath(state, args[0]), item = lookup(state, absolute)
    if (item.kind === 'absent') throw missing(state, absolute, 'realpath')
    return format === 'buffer' ? Buffer.from(absolute) : format === null ? absolute : Buffer.from(absolute).toString(format)
  }
  if (method === 'readdirSync') {
    const value = typeof args[1] === 'string' ? { encoding: args[1] } : options(state, args[1], ['encoding', 'withFileTypes'])
    const format = encoding(state, value.encoding ?? 'utf8', { buffer: true })
    if (value.withFileTypes !== undefined && typeof value.withFileTypes !== 'boolean') fail(state, 'NATIVE_READ_OPTIONS_UNSUPPORTED', 'Dirent')
    const absolute = absolutePath(state, args[0]), item = lookup(state, absolute)
    if (item.kind === 'absent') throw missing(state, absolute, 'scandir')
    if (item.kind !== 'directory') fail(state, 'NATIVE_READ_SOURCE_UNSAFE', 'directory enumeration')
    const dir = item.dir; verifyDirectory(state, dir)
    const before = dir.generation, entries = fs.readdirSync(fdPath(dir.fd)), names = [...entries].sort()
    if (generation(fs.fstatSync(dir.fd, { bigint: true })) !== before) fail(state, 'NATIVE_READ_SOURCE_DRIFT', 'directory enumeration generation')
    if (dir.names !== null && !equal(dir.names, names)) fail(state, 'NATIVE_READ_SOURCE_DRIFT', 'directory names')
    dir.names = names
    const results = entries.map(name => {
      const resultName = encoded(Buffer.from(name), format)
      if (!value.withFileTypes) return resultName
      const named = fs.lstatSync(childPath(dir, name), { bigint: true })
      if (named.isSymbolicLink() || !named.isDirectory() && !regular(named)) fail(state, 'NATIVE_READ_SOURCE_UNSAFE', 'enumerated entry type')
      return dirent(resultName, absolute, named.isDirectory() ? 'directory' : 'file')
    })
    verifyDirectory(state, dir); return results
  }
  fail(state, 'NATIVE_READ_IO_UNSUPPORTED', String(method))
}
// Only the module-local facade uses this dispatch; it mints no authority and
// never accepts a context or a caller-supplied read callback.
export function nativeReadFsCall(method, args) {
  const state = ambient
  if (!state) fail(null, 'NATIVE_READ_CONTEXT_INVALID', 'facade dispatch outside context')
  live(state.handle)
  return guarded(state, () => {
    validateCall(state, method, args)
    verify(state)
    let result
    try { result = dispatch(state, method, args) }
    catch (error) { if (MISSING.has(error)) verify(state); throw error }
    verify(state); return result
  })
}
