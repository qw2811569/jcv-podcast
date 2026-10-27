# Complete Source-only native resource input, unaccepted candidate

BEGIN FULL podcast/tools/lib/podcast-native-read-context.mjs bytes=44784 sha256=8af3721c23132c54b85c50147115305221c0c01e5161f08cfd66c8cad1407549
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { isDeepStrictEqual as equal } from 'node:util'
import crypto from 'node:crypto'
import { NativeWriterError, NativePhaseError } from './podcast-native-errors.mjs'

const CONTEXTS = new WeakMap(), TOKENS = new WeakMap(), ERRORS = new WeakSet(), MISSING = new WeakSet()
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
  const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_DIRECTORY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK)
  state.fds.push(fd)
  const held = fs.fstatSync(fd, { bigint: true }), after = fs.lstatSync(file, { bigint: true })
  if (!held.isDirectory() || !after.isDirectory() || !identity(named, held) || !identity(held, after) || held.nlink < 1n || held.nlink !== after.nlink ||
      !locator && (generation(named) !== generation(held) || generation(held) !== generation(after)) || fs.readlinkSync(fdPath(fd)) !== absolute) fail(state, 'NATIVE_READ_SOURCE_DRIFT', 'ancestor open')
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
  if (state.physical.size >= CAPS.files) fail(state, 'NATIVE_READ_CAPACITY', '1024 regular files')
  state.physical.add(key)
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
    fd = fs.openSync(childPath(dir, name), fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK)
    state.fds.push(fd)
    const before = fs.fstatSync(fd, { bigint: true })
    if (!regular(before) || generation(before) !== generation(named) || fs.readlinkSync(fdPath(fd)) !== absolute) fail(state, 'NATIVE_READ_SOURCE_DRIFT', 'first descriptor identity')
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
export function createNativeReadContext({ podcastDir, episodeArg, assertFresh, ownedFiles, ownedDirectories, namespaces }) {
  if (!canonicalRoot(podcastDir) || typeof episodeArg !== 'string' || !/^ep[1-9]\d*$/u.test(episodeArg) || typeof assertFresh !== 'function' ||
      !(ownedFiles instanceof Map) || !(ownedDirectories instanceof Map) || !(namespaces instanceof Map)) fail(null, 'NATIVE_READ_CONTEXT_INVALID', 'internal mint arguments')
  if (ambient !== null || process.platform !== 'linux' || ['O_NOFOLLOW', 'O_NONBLOCK', 'O_DIRECTORY'].some(key => typeof fs.constants[key] !== 'number')) fail(null, 'NATIVE_READ_CONTEXT_INVALID', 'platform/ambient mint')
  if (!Number.isSafeInteger(nextGeneration + 1)) fail(null, 'NATIVE_READ_CAPACITY', 'context generation exhausted')
  const handle = Object.freeze(Object.create(null)), state = { handle, root: podcastDir, episode: episodeArg, roots: [...new Set([podcastDir, CODE_ROOT])], pid: process.pid, generation: ++nextGeneration,
    active: true, assertFresh, ownedFiles, ownedDirectories, namespaces, dirs: new Map(), files: new Map(), observations: new Map(), fds: [], physical: new Set(), content: new Set(), bytes: 0, leases: new Set(), checking: false, currentEntryGeneration: 0, poison: null }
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

END FULL

BEGIN FULL podcast/tools/lib/podcast-native-writer.mjs bytes=112625 sha256=5e16cfc6c48ec3da77ab33be6825912b14002b2522aee6234f1b8de8116d2b5f
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { isDeepStrictEqual as equal } from 'node:util'
import { NativeWriterError } from './podcast-native-errors.mjs'
export { NativeWriterError } from './podcast-native-errors.mjs'
import { hasExactKeys, parseNativeJson } from './podcast-native-json.mjs'
import { loadEpisodeContract } from './episode-contract.mjs'
import { buildNativeCoworkBrief, writeCoworkBrief } from '../build-cowork-brief.mjs'
import { checkNativeCoworkBrief } from '../check-cowork-brief.mjs'
import {
  createNativeReadContext, assertNativeReadContext, releaseNativeReadContext,
  nativeReadSourceSnapshot, isNativeReadContextError,
} from './podcast-native-read-context.mjs'
import { freezeResearchSources } from './podcast-source-freeze.mjs'
import { boundMethodRolesFor } from './bound-method-roles.mjs'
import {
  captureNativeIndustryMapBinding, assertNativeIndustryMapSnapshot,
  handoffNativeIndustryMapPreparation, releaseNativeIndustryMapSnapshot,
} from './industry-map-binding.mjs'
import { validateNativeResearchPacket } from './podcast-native-research-packet.mjs'
import {
  AUTHORITY_ANCHOR_FILE, AUTHORITY_BINDING_FILE,
  normalSubject, resolveFixedAuthorityRoot, resolveLineageAuthority, resolveStagingRoot,
} from './podcast-web-session.mjs'

const REQUEST_KEYS = ['schema', 'request_id', 'episode', 'air_date', 'slot_type', 'mode']
const REF_KEYS = ['schema', 'owner_id', 'request_id', 'request_sha256', 'authority_binding_id', 'subject_id']
const FILE_KEYS = ['path', 'bytes', 'sha256']
const CANCEL_KEYS = ['schema', 'reason']
const INTENT_KEYS = ['schema', 'operation', 'writer_ref', 'request', 'observed_at', 'previous_record_ref', 'cancel']
const RECORD_KEYS = ['schema', 'request_ref', 'writer_ref', 'state', 'sequence', 'event_ref', 'cancel', 'observed_at']
const EVENT_KEYS = ['schema', 'owner_id', 'request_sha256', 'sequence', 'previous_ref', 'state', 'observed_at', 'transition']
const ACTIVE_KEYS = ['schema', 'owner_id', 'request_id', 'record_ref']
const RECORD_V4_KEYS = [...RECORD_KEYS, 'previous_record_ref', 'phase_ref', 'packet_ref', 'grant_packet_ref', 'provider_ref']
const INTENT_V4_KEYS = ['schema', 'operation', 'writer_ref', 'request', 'observed_at', 'previous_record_ref', 'preparation', 'phase_ref', 'packet_ref', 'provider_ref', 'cancel']
const V4_STATES = ['SOURCE_FROZEN', 'GRANTED', 'STARTED', 'CANCELLED']
const SHA = /^[a-f0-9]{64}$/u
const REQUEST_ID = /^\d{8}T\d{6}Z-[a-z0-9]{6,32}$/u
const FILE_IDENTITY = ['dev', 'ino', 'mode', 'uid', 'gid', 'size', 'mtimeMs', 'ctimeMs', 'nlink']
const PERMITS = new WeakMap()
const PREPARATIONS = new WeakMap()
let generation = 0

const fail = (code, detail = '', cause) => { throw new NativeWriterError(code, detail, cause) }
const unknown = (detail = '', cause) => fail('NATIVE_WRITER_OWNERSHIP_UNKNOWN', detail, cause)
const critical = (error, code) => error instanceof NativeWriterError || isNativeReadContextError(error)
  ? error : new NativeWriterError(code, error?.message ?? String(error), error)
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
const canonical = value => Array.isArray(value) ? value.map(canonical) : value && typeof value === 'object'
  ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])])) : value
const digest = value => sha(Buffer.from(JSON.stringify(canonical(value)), 'utf8'))
const jsonBytes = value => Buffer.from(`${JSON.stringify(value, null, 2)}\n`, 'utf8')
function freeze(value) {
  if (value && typeof value === 'object') {
    for (const child of Object.values(value)) freeze(child)
    Object.freeze(value)
  }
  return value
}
const copy = value => freeze(structuredClone(value))
const timestamp = () => new Date().toISOString()
const fdPath = fd => `/proc/self/fd/${fd}`
const childPath = (dir, name) => `${fdPath(dir.fd)}/${name}`
const sameIdentity = (a, b) => FILE_IDENTITY.every(key => a[key] === b[key])
const regular = stat => stat.isFile() && stat.nlink === 1

function closeFd(fd, primary) {
  try { fs.closeSync(fd) }
  catch (error) { if (!primary) throw critical(error, 'NATIVE_WRITER_CLOSE_FAILED') }
}
function readHeldFile(fd, size) {
  const raw = Buffer.alloc(size)
  let offset = 0
  while (offset < size) {
    const count = fs.readSync(fd, raw, offset, size - offset, offset)
    if (count === 0) unknown('write readback incomplete')
    offset += count
  }
  if (fs.readSync(fd, Buffer.alloc(1), 0, 1, size) !== 0) unknown('write readback size')
  return raw
}

// Use data properties only: getters, symbols and hidden own keys cannot disappear
// during cloning and thereby turn an invalid wire object into a valid one.
function fields(value, required, allowed, code) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) fail(code)
  const keys = Reflect.ownKeys(value)
  if (keys.some(key => typeof key !== 'string' || !allowed.includes(key)) ||
      required.some(key => !keys.includes(key))) fail(code)
  const entries = keys.map(key => {
    const descriptor = Object.getOwnPropertyDescriptor(value, key)
    if (!descriptor?.enumerable || !Object.hasOwn(descriptor, 'value')) fail(code)
    return [key, descriptor.value]
  })
  return Object.fromEntries(entries)
}
function ownWire(value, keys, validate, code) {
  const result = fields(value, keys, keys, code)
  validate(result, code)
  return freeze(result)
}
function options(value, required, allowed, code) {
  return fields(value, required, allowed, code)
}
function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/u.test(value)) return false
  const date = new Date(`${value}T00:00:00.000Z`)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}
function validTimestamp(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/u.test(value)) return false
  const date = new Date(value)
  return Number.isFinite(date.getTime()) && date.toISOString() === value
}
function validateRequest(value, code = 'NATIVE_WRITER_REQUEST_INVALID') {
  if (!hasExactKeys(value, REQUEST_KEYS) || value.schema !== 'podcast-native-writer-request/v1' ||
      typeof value.request_id !== 'string' || !REQUEST_ID.test(value.request_id) ||
      !Number.isSafeInteger(value.episode) || value.episode <= 0 || !validDate(value.air_date) ||
      !['wed', 'fri'].includes(value.slot_type) || !['normal', 'future-prepare'].includes(value.mode)) fail(code)
}
function validateRef(value, code = 'NATIVE_WRITER_REF_INVALID') {
  if (!hasExactKeys(value, REF_KEYS) || value.schema !== 'podcast-native-writer-ref/v1' ||
      typeof value.request_id !== 'string' || !REQUEST_ID.test(value.request_id) ||
      ['owner_id', 'request_sha256', 'authority_binding_id', 'subject_id'].some(key =>
        typeof value[key] !== 'string' || !SHA.test(value[key]))) fail(code)
}
function validateCancel(value, code = 'NATIVE_WRITER_CANCEL_INVALID') {
  if (!hasExactKeys(value, CANCEL_KEYS) || value.schema !== 'podcast-native-writer-cancel/v1' ||
      typeof value.reason !== 'string' || !value.reason.trim() || [...value.reason].length > 500) fail(code)
}
function validateFileRef(value) {
  if (!hasExactKeys(value, FILE_KEYS) || typeof value.path !== 'string' ||
      !path.isAbsolute(value.path) || path.resolve(value.path) !== value.path || value.path.includes('\0') ||
      !Number.isSafeInteger(value.bytes) || value.bytes <= 0 || typeof value.sha256 !== 'string' || !SHA.test(value.sha256)) unknown('file ref')
}
function parse(snapshot) {
  try { return parseNativeJson(snapshot.raw, { code: 'NATIVE_WRITER_JSON_INVALID' }) }
  catch (error) { throw critical(error, 'NATIVE_WRITER_OWNERSHIP_UNKNOWN') }
}
function refMatches(value, snapshot) {
  validateFileRef(value)
  if (!equal(value, snapshot.ref)) unknown('derived file ref')
}
function assertRoot(input) {
  if (typeof input !== 'string' || !path.isAbsolute(input) || path.resolve(input) !== input ||
      input.includes('\0') || path.basename(input) !== 'podcast') fail('NATIVE_WRITER_PODCAST_ROOT_INVALID')
  return input
}
function platform() {
  if (process.platform !== 'linux' || ['O_NOFOLLOW', 'O_DIRECTORY', 'O_NONBLOCK'].some(key =>
    typeof fs.constants[key] !== 'number')) fail('NATIVE_WRITER_PLATFORM_UNSUPPORTED')
}

// Node has no openat binding. Linux's own descriptor namespace gives the same
// anchored parent lookup; every application ancestor remains open and verified.
// Absolute names are used only in refs and readback identity checks.
class FileScope {
  constructor() { platform(); this.dirs = new Map(); this.resources = []; this.createdDirs = new Map() }
  verifyDir(dir) {
    const held = fs.fstatSync(dir.fd)
    const named = fs.lstatSync(dir.parent ? childPath(dir.parent, dir.name) : '/')
    if (!held.isDirectory() || !named.isDirectory() || held.nlink < 1 ||
        held.dev !== dir.dev || held.ino !== dir.ino || named.dev !== dir.dev || named.ino !== dir.ino ||
        fs.readlinkSync(fdPath(dir.fd)) !== dir.path) unknown('directory identity')
  }
  verify() { for (const dir of this.dirs.values()) this.verifyDir(dir) }
  dir(absolute, { create = false, guard = () => {} } = {}) {
    if (typeof absolute !== 'string' || !path.isAbsolute(absolute) || path.resolve(absolute) !== absolute || absolute.includes('\0')) unknown('directory path')
    if (this.dirs.has(absolute)) {
      this.verify()
      return this.dirs.get(absolute)
    }
    const parent = absolute === '/' ? null : this.dir(path.dirname(absolute), { create, guard })
    const name = absolute === '/' ? '' : path.basename(absolute)
    const file = parent ? childPath(parent, name) : '/'
    let named, created = false
    try { named = fs.lstatSync(file) }
    catch (error) {
      if (error.code !== 'ENOENT' || !create) throw error
      guard(); this.verify()
      if (this.preparation) trackPreparationNamespace(this.preparation, parent)
      // Never adopt an EEXIST race while creating a journal ancestor.
      fs.mkdirSync(file, { mode: 0o700 })
      const own = fs.lstatSync(file)
      if (!own.isDirectory() || own.isSymbolicLink()) unknown('created directory identity')
      this.createdDirs.set(absolute, { dev: own.dev, ino: own.ino, mode: own.mode, uid: own.uid, gid: own.gid })
      if (this.preparation) advancePreparationNamespace(this.preparation, parent, name, true, own)
      created = true
      guard(); this.verify()
      fs.fsyncSync(parent.fd)
      named = fs.lstatSync(file)
    }
    if (named.isSymbolicLink() || !named.isDirectory() || named.nlink < 1) unknown('directory alias')
    let fd, primary
    try {
      fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_DIRECTORY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK)
      const stat = fs.fstatSync(fd), after = fs.lstatSync(file)
      if (!stat.isDirectory() || stat.dev !== named.dev || stat.ino !== named.ino ||
          after.dev !== stat.dev || after.ino !== stat.ino || !after.isDirectory() ||
          fs.readlinkSync(fdPath(fd)) !== absolute) unknown('directory drift')
      const dir = { fd, path: absolute, name, parent, dev: stat.dev, ino: stat.ino }
      this.resources.push(fd); this.dirs.set(absolute, dir); fd = undefined
      if (created) { guard(); this.verify(); fs.fsyncSync(dir.fd); this.verifyDir(dir) }
      return dir
    } catch (error) { primary = error; throw error }
    finally { if (fd !== undefined) closeFd(fd, primary) }
  }
  optionalDir(absolute) {
    try { return this.dir(absolute) }
    catch (error) { if (error.code === 'ENOENT') return null; throw error }
  }
  exists(dir, name) {
    this.verify()
    try { fs.lstatSync(childPath(dir, name)); return true }
    catch (error) { if (error.code === 'ENOENT') return false; throw error }
  }
  list(dir) {
    this.verify()
    const entries = fs.readdirSync(fdPath(dir.fd)).sort()
    this.verify()
    return entries
  }
  read(dir, name, { optional = false, keep = false } = {}) {
    this.verify()
    const file = childPath(dir, name), absolute = path.join(dir.path, name)
    let named
    try { named = fs.lstatSync(file) }
    catch (error) { if (optional && error.code === 'ENOENT') return null; throw error }
    if (!regular(named)) unknown('non-regular or aliased file')
    let fd, primary
    try {
      // A FIFO substitution between lstat and open cannot block the process.
      fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK)
      const before = fs.fstatSync(fd)
      if (!regular(before) || !sameIdentity(named, before) || fs.readlinkSync(fdPath(fd)) !== absolute) unknown('file identity')
      const raw = fs.readFileSync(fd), after = fs.fstatSync(fd), current = fs.lstatSync(file)
      if (!regular(after) || !regular(current) || !sameIdentity(before, after) ||
          !sameIdentity(after, current) || raw.length !== after.size || raw.length === 0) unknown('file drift')
      this.verify()
      const snapshot = { dir, name, stat: after, ns: fullIdentity(fs.fstatSync(fd, { bigint: true })), raw, ref: freeze({ path: absolute, bytes: raw.length, sha256: sha(raw) }) }
      if (keep) { snapshot.fd = fd; this.resources.push(fd); fd = undefined }
      return snapshot
    } catch (error) { primary = error; throw error }
    finally { if (fd !== undefined) closeFd(fd, primary) }
  }
  unchanged(snapshot) {
    this.verify()
    const stat = fs.lstatSync(childPath(snapshot.dir, snapshot.name))
    if (!regular(stat) || !sameIdentity(snapshot.stat, stat)) unknown('file changed')
    if (snapshot.fd !== undefined && !sameIdentity(snapshot.stat, fs.fstatSync(snapshot.fd))) unknown('held file changed')
    if (snapshot.ns && (snapshot.ns !== fullIdentity(fs.lstatSync(childPath(snapshot.dir, snapshot.name), { bigint: true })) || snapshot.fd !== undefined && snapshot.ns !== fullIdentity(fs.fstatSync(snapshot.fd, { bigint: true })))) unknown('file generation changed')
  }
  close(primary) {
    let cleanup
    for (const fd of this.resources.reverse()) {
      try { fs.closeSync(fd) } catch (error) { cleanup ??= error }
    }
    this.resources.length = 0; this.dirs.clear(); this.createdDirs.clear()
    if (!primary && cleanup) throw critical(cleanup, 'NATIVE_WRITER_CLOSE_FAILED')
  }
}

function checkPermit(root, permit) {
  const held = permit !== null && typeof permit === 'object' ? PERMITS.get(permit) : null
  if (!held || !held.active || held.root !== root || held.pid !== process.pid ||
      !Number.isSafeInteger(held.generation) || held.generation <= 0) fail('NATIVE_WRITER_MUTEX_PERMIT_INVALID')
  try {
    held.scope.verify()
    const stat = fs.fstatSync(held.fd), named = fs.lstatSync(childPath(held.dir, 'worker.lock'))
    if (!regular(stat) || !regular(named) || stat.dev !== held.dev || stat.ino !== held.ino ||
        named.dev !== held.dev || named.ino !== held.ino || fs.readlinkSync(fdPath(held.fd)) !== held.lock) fail('NATIVE_WRITER_MUTEX_PERMIT_INVALID')
  } catch (error) { throw critical(error, 'NATIVE_WRITER_MUTEX_PERMIT_INVALID') }
  return held
}

export async function withNativeWriterMutex(input, action) {
  let scope, fd, primary, held, permit
  try {
    const { podcastDir } = options(input, ['podcastDir'], ['podcastDir'], 'NATIVE_WRITER_PODCAST_ROOT_INVALID')
    const root = assertRoot(podcastDir)
    if (typeof action !== 'function') fail('NATIVE_WRITER_MUTEX_ACTION_INVALID')
    scope = new FileScope(); scope.dir(root)
    const dir = scope.dir(path.join(root, 'data', 'author-jobs'), { create: true })
    const lock = path.join(dir.path, 'worker.lock'), namedPath = childPath(dir, 'worker.lock')
    let before
    try { before = fs.lstatSync(namedPath) }
    catch (error) { if (error.code !== 'ENOENT') throw error }
    if (before && !regular(before)) fail('NATIVE_WRITER_MUTEX_INVALID')
    scope.verify()
    fd = fs.openSync(namedPath, fs.constants.O_RDWR | fs.constants.O_CREAT | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK, 0o600)
    const stat = fs.fstatSync(fd), named = fs.lstatSync(namedPath)
    if (!regular(stat) || !regular(named) || stat.dev !== named.dev || stat.ino !== named.ino ||
        before && (before.dev !== stat.dev || before.ino !== stat.ino) || fs.readlinkSync(fdPath(fd)) !== lock) fail('NATIVE_WRITER_MUTEX_INVALID')
    const child = spawnSync('/usr/bin/flock', ['-n', '-E', '75', '3'], {
      stdio: ['ignore', 'ignore', 'pipe', fd], encoding: 'utf8', timeout: 5000,
      killSignal: 'SIGKILL', maxBuffer: 65536,
    })
    if (child.error) throw critical(child.error, 'NATIVE_WRITER_MUTEX_FAILED')
    if (child.status === 75) return freeze({ status: 'AUTHOR_WORKER_BUSY' })
    if (child.status !== 0) fail('NATIVE_WRITER_MUTEX_FAILED', child.stderr || String(child.status))
    if (!Number.isSafeInteger(generation + 1)) fail('NATIVE_WRITER_MUTEX_FAILED', 'generation exhausted')
    permit = Object.freeze({})
    held = { root, fd, dir, lock, scope, dev: stat.dev, ino: stat.ino, pid: process.pid, generation: ++generation, active: true, handles: new Set() }
    PERMITS.set(permit, held)
    checkPermit(root, permit)
    return await action(permit)
  } catch (error) { primary = critical(error, 'NATIVE_WRITER_MUTEX_FAILED'); throw primary }
  finally {
    let preparationCleanup
    if (held) {
      for (const handle of held.handles) {
        const preparation = PREPARATIONS.get(handle)
        if (preparation) { preparation.active = false; try { closePreparationContext(preparation.ctx, primary) } catch (error) { preparationCleanup ??= error } }
        PREPARATIONS.delete(handle)
      }
      held.handles.clear(); held.active = false; PERMITS.delete(permit)
    }
    let cleanup = preparationCleanup
    if (fd !== undefined) { try { fs.closeSync(fd) } catch (error) { cleanup = error } }
    try { scope?.close(primary || cleanup) } catch (error) { cleanup ??= error }
    if (!primary && cleanup) throw critical(cleanup, 'NATIVE_WRITER_CLOSE_FAILED')
  }
}

function withPermit(root, permit, action) {
  if (permit === undefined) return withNativeWriterMutex({ podcastDir: root }, action)
  checkPermit(root, permit)
  return action(permit)
}

function inContext(root, permit, action) {
  const scope = new FileScope(); let retained = false
  let primary
  try {
    const rootDir = scope.dir(root)
    const location = resolveFixedAuthorityRoot({ podcastDir: root })
    const binding = scope.read(rootDir, AUTHORITY_BINDING_FILE, { optional: true, keep: true })
    if (!binding) fail('NATIVE_WRITER_AUTHORITY_WAITING')
    parse(binding)
    const authorityDir = scope.dir(location.authority_root)
    const anchor = scope.read(authorityDir, AUTHORITY_ANCHOR_FILE, { keep: true })
    parse(anchor)
    const authority = resolveLineageAuthority({ podcastDir: root })
    scope.unchanged(binding); scope.unchanged(anchor)
    if (authority.status !== 'AUTHORITY_BOUND' || authority.root !== location.authority_root ||
        typeof authority.binding_id !== 'string' || !SHA.test(authority.binding_id)) fail('NATIVE_WRITER_AUTHORITY_WAITING', authority.status)
    const ctx = { root, rootDir, scope, authority, authorityDir, base: path.join(authority.root, 'native-writer'), permit, checks: [], retain: () => { retained = true } }
    ctx.guard = () => {
      if (permit !== undefined) checkPermit(root, permit)
      scope.unchanged(binding); scope.unchanged(anchor)
      for (const check of ctx.checks) check()
      if (ctx.readContext) assertNativeReadContext(ctx.readContext)
    }
    ctx.guard()
    return action(ctx)
  } catch (error) { primary = critical(error, 'NATIVE_WRITER_OWNERSHIP_UNKNOWN'); throw primary }
  finally { if (!retained) closePreparationContext({ scope, preparationEntry: scope.preparation }, primary) }
}

function closePreparationContext(ctx, primary) {
  let cleanup
  const entry = ctx.preparationEntry ?? ctx.scope.preparation, capture = entry?.industryMapCapture
  const readContext = entry?.readContext ?? ctx.readContext
  if (capture?.active) {
    capture.active = false
    try { releaseNativeIndustryMapSnapshot({ snapshotHandle: capture.snapshot_handle }) } catch (error) { cleanup = error }
  }
  try { ctx.scope.close(primary || cleanup) } catch (error) { cleanup ??= error }
  if (readContext) {
    if (entry) entry.readContext = null
    ctx.readContext = null
    try { releaseNativeReadContext(readContext) } catch (error) { cleanup ??= error }
  }
  if (!primary && cleanup) throw critical(cleanup, 'NATIVE_WRITER_CLOSE_FAILED')
}

function writeOnce(ctx, dir, name, value, { keep = false } = {}) {
  const body = jsonBytes(value), file = childPath(dir, name)
  let fd, primary
  try {
    ctx.guard()
    fd = fs.openSync(file, fs.constants.O_RDWR | fs.constants.O_CREAT | fs.constants.O_EXCL | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK, 0o600)
    const created = fs.fstatSync(fd)
    if (!regular(created) || fs.readlinkSync(fdPath(fd)) !== path.join(dir.path, name)) unknown('new file identity')
    ctx.guard(); fs.writeFileSync(fd, body)
    ctx.guard(); fs.fsyncSync(fd)
    ctx.guard(); fs.fsyncSync(dir.fd)
    const written = fs.fstatSync(fd)
    if (!regular(written) || written.dev !== created.dev || written.ino !== created.ino ||
        written.mode !== created.mode || written.size !== body.length) unknown('write drift')
    const generation = keep ? fullIdentity(fs.fstatSync(fd, { bigint: true })) : null
    ctx.guard()
    const raw = readHeldFile(fd, written.size)
    const after = fs.fstatSync(fd), named = fs.lstatSync(file)
    if (!raw.equals(body) || !regular(after) || !regular(named) ||
        !sameIdentity(written, after) || !sameIdentity(after, named)) unknown('write readback')
    if (keep && (generation !== fullIdentity(fs.fstatSync(fd, { bigint: true })) ||
        generation !== fullIdentity(fs.lstatSync(file, { bigint: true })))) unknown('created file generation')
    ctx.guard()
    const snapshot = { dir, name, stat: after, raw,
      ref: freeze({ path: path.join(dir.path, name), bytes: raw.length, sha256: sha(raw) }) }
    if (keep) {
      snapshot.fd = fd; snapshot.ns = generation; ctx.scope.unchanged(snapshot)
      ctx.scope.resources.push(fd); fd = undefined
    }
    return snapshot
  } catch (error) { primary = critical(error, 'NATIVE_WRITER_OWNERSHIP_UNKNOWN'); throw primary }
  finally { if (fd !== undefined) closeFd(fd, primary) }
}
function syncExisting(ctx, snapshot) {
  let current, primary
  try {
    ctx.guard(); ctx.scope.unchanged(snapshot)
    current = ctx.scope.read(snapshot.dir, snapshot.name, { keep: true })
    if (!equal(snapshot.ref, current.ref) || !sameIdentity(snapshot.stat, current.stat)) unknown('durability readback')
    ctx.guard(); fs.fsyncSync(current.fd)
    ctx.guard(); fs.fsyncSync(snapshot.dir.fd)
    const after = ctx.scope.read(snapshot.dir, snapshot.name)
    if (!after.raw.equals(snapshot.raw) || !sameIdentity(snapshot.stat, after.stat)) unknown('durability drift')
  } catch (error) { primary = error; throw error }
  finally {
    if (current?.fd !== undefined) {
      const index = ctx.scope.resources.indexOf(current.fd)
      if (index >= 0) ctx.scope.resources.splice(index, 1)
      closeFd(current.fd, primary)
    }
  }
}
function unlinkChecked(ctx, snapshot, beforeUnlink, preparationEntry = null) {
  if (preparationEntry && preparationEntry.intent.snapshot !== snapshot) unknown('preparation retirement target')
  ctx.guard(); beforeUnlink()
  const current = ctx.scope.read(snapshot.dir, snapshot.name)
  if (!sameIdentity(snapshot.stat, current.stat) || !snapshot.raw.equals(current.raw)) unknown('unlink target drift')
  ctx.guard(); beforeUnlink()
  fs.unlinkSync(childPath(snapshot.dir, snapshot.name))
  if (preparationEntry) notePreparationIntentRetired(preparationEntry)
  ctx.guard(); fs.fsyncSync(snapshot.dir.fd)
  if (ctx.scope.exists(snapshot.dir, snapshot.name)) unknown('unlink readback')
}

function exactNames(actual, expected) {
  if (!equal(actual, [...expected].sort())) unknown('journal inventory')
}
function journal(ctx) {
  const baseDir = ctx.scope.optionalDir(ctx.base)
  if (!baseDir) return null
  const names = ctx.scope.list(baseDir)
  if (names.some(name => !['requests', 'active.json', 'intent.json'].includes(name))) unknown('namespace contents')
  return baseDir
}
const sequenceName = sequence => `${String(sequence).padStart(8, '0')}.json`
function ownerDirs(ctx, requestId, create = false) {
  if (typeof requestId !== 'string' || !REQUEST_ID.test(requestId)) unknown('request directory')
  const flags = { create, guard: ctx.guard }
  const requests = ctx.scope.dir(path.join(ctx.base, 'requests'), flags)
  const owner = ctx.scope.dir(path.join(requests.path, requestId), flags)
  const events = ctx.scope.dir(path.join(owner.path, 'events'), flags)
  const records = ctx.scope.dir(path.join(owner.path, 'records'), flags)
  return { requests, owner, events, records }
}
function boundRef(ctx, writerRef, request) {
  validateRef(writerRef, 'NATIVE_WRITER_OWNERSHIP_UNKNOWN')
  const subject = normalSubject({ episode: `ep${request.episode}`, airDate: request.air_date, slotType: request.slot_type })
  if (writerRef.request_id !== request.request_id || writerRef.request_sha256 !== digest(request) ||
      writerRef.authority_binding_id !== ctx.authority.binding_id || writerRef.subject_id !== subject.id) unknown('request / authority / subject binding')
}

// Load every immutable record and event belonging to this request, deriving each
// path from its role. No mutable active pointer selects a historical record.
function loadHistory(ctx, requestId, expectedRef) {
  const dirs = ownerDirs(ctx, requestId)
  exactNames(ctx.scope.list(dirs.owner), ['request.json', 'events', 'records'])
  const recordNames = ctx.scope.list(dirs.records), eventNames = ctx.scope.list(dirs.events)
  if (recordNames.length < 1 || recordNames.length > 5) unknown('record count')
  const expectedNames = Array.from({ length: recordNames.length }, (_, index) => sequenceName(index + 1))
  exactNames(recordNames, expectedNames); exactNames(eventNames, expectedNames)
  const requestSnapshot = ctx.scope.read(dirs.owner, 'request.json'), request = parse(requestSnapshot)
  validateRequest(request, 'NATIVE_WRITER_OWNERSHIP_UNKNOWN')
  if (request.request_id !== requestId) unknown('request directory identity')
  let writerRef
  const records = [], events = []
  for (let sequence = 1; sequence <= recordNames.length; sequence++) {
    const recordSnapshot = ctx.scope.read(dirs.records, sequenceName(sequence)), record = parse(recordSnapshot)
    const eventSnapshot = ctx.scope.read(dirs.events, sequenceName(sequence)), event = parse(eventSnapshot)
    const v3 = record.schema === 'podcast-native-writer-record/v3'
    const state = sequence === 1 ? 'PREPARING' : record.state
    if (!(v3 ? hasExactKeys(record, RECORD_KEYS) : hasExactKeys(record, RECORD_V4_KEYS)) ||
        v3 !== (sequence <= 2 && state === (sequence === 1 ? 'PREPARING' : 'CANCELLED')) ||
        !v3 && (record.schema !== 'podcast-native-writer-record/v4' || !V4_STATES.includes(state)) || record.sequence !== sequence || !validTimestamp(record.observed_at)) unknown('record schema')
    boundRef(ctx, record.writer_ref, request)
    if (!writerRef) writerRef = record.writer_ref
    else if (!equal(writerRef, record.writer_ref)) unknown('writer chain')
    refMatches(record.request_ref, requestSnapshot); refMatches(record.event_ref, eventSnapshot)
    if (!hasExactKeys(event, EVENT_KEYS) || event.schema !== (v3 ? 'podcast-native-writer-event/v3' : 'podcast-native-writer-event/v4') ||
        event.owner_id !== writerRef.owner_id || event.request_sha256 !== writerRef.request_sha256 ||
        event.sequence !== sequence || event.state !== state || event.observed_at !== record.observed_at) unknown('event schema / record binding')
    if (sequence === 1) {
      if (record.cancel !== null || event.previous_ref !== null ||
          !hasExactKeys(event.transition, ['request_ref']) || !equal(event.transition.request_ref, requestSnapshot.ref)) unknown('preparing transition')
    } else if (v3) {
      validateCancel(record.cancel, 'NATIVE_WRITER_OWNERSHIP_UNKNOWN')
      if (!hasExactKeys(event.transition, ['cancel', 'previous_record_ref']) ||
          !equal(event.transition.cancel, record.cancel) || !equal(event.previous_ref, events[0].snapshot.ref) ||
          !equal(event.transition.previous_record_ref, records[0].snapshot.ref) || record.observed_at < records[0].value.observed_at) unknown('cancelled transition')
      refMatches(event.previous_ref, events[0].snapshot)
      refMatches(event.transition.previous_record_ref, records[0].snapshot)
    } else {
      const previousRecord = records.at(-1), previousEvent = events.at(-1)
      if (!equal(record.previous_record_ref, previousRecord.snapshot.ref) ||
          !equal(event.previous_ref, previousEvent.snapshot.ref) ||
          !hasExactKeys(event.transition, ['operation', 'previous_record_ref', 'phase_ref', 'packet_ref', 'provider_ref', 'cancel']) ||
          !equal(event.transition.previous_record_ref, previousRecord.snapshot.ref) ||
          !equal(event.transition.phase_ref, record.phase_ref) || !equal(event.transition.packet_ref, record.packet_ref) ||
          !equal(event.transition.provider_ref, record.provider_ref) || !equal(event.transition.cancel, record.cancel) ||
          record.observed_at < previousRecord.value.observed_at) unknown('v4 transition')
      refMatches(record.previous_record_ref, previousRecord.snapshot); refMatches(event.previous_ref, previousEvent.snapshot)
      const priorState = previousRecord.value.state
      const operation = event.transition.operation
      if (!(state === 'SOURCE_FROZEN' && priorState === 'PREPARING' && operation === 'prepare-research' ||
            state === 'GRANTED' && priorState === 'SOURCE_FROZEN' && operation === 'grant-research' ||
            state === 'STARTED' && priorState === 'GRANTED' && operation === 'start-research' ||
            state === 'CANCELLED' && ['SOURCE_FROZEN', 'GRANTED'].includes(priorState) && operation === 'cancel-prestart')) unknown('illegal phase transition')
      validatePhaseRef(record.phase_ref, record.writer_ref)
      if (!equal(record.phase_ref.packet_ref, record.packet_ref)) unknown('phase packet mismatch')
      if (state !== 'SOURCE_FROZEN' && (!equal(record.phase_ref, previousRecord.value.phase_ref) ||
          !equal(record.packet_ref, previousRecord.value.packet_ref))) unknown('phase changed')
      if (state === 'SOURCE_FROZEN' && (record.grant_packet_ref !== null || record.provider_ref !== null || record.cancel !== null)) unknown('source frozen refs')
      if (state === 'GRANTED' && (!equal(record.grant_packet_ref, record.packet_ref) || record.provider_ref !== null || record.cancel !== null)) unknown('granted refs')
      if (state === 'STARTED' && (!equal(record.grant_packet_ref, record.packet_ref) || record.provider_ref === null || record.cancel !== null)) unknown('started refs')
      if (state === 'CANCELLED' && (record.provider_ref !== null || record.cancel === null || !equal(record.grant_packet_ref, previousRecord.value.grant_packet_ref))) unknown('cancelled refs')
      if (state === 'CANCELLED') validateCancel(record.cancel, 'NATIVE_WRITER_OWNERSHIP_UNKNOWN')
      if (state === 'STARTED') validateProviderRef(record.provider_ref, 'NATIVE_WRITER_OWNERSHIP_UNKNOWN')
    }
    records.push({ snapshot: recordSnapshot, value: record })
    events.push({ snapshot: eventSnapshot, value: event })
  }
  if (expectedRef && !equal(writerRef, expectedRef)) fail('NATIVE_WRITER_REF_INVALID')
  exactNames(ctx.scope.list(dirs.owner), ['request.json', 'events', 'records'])
  exactNames(ctx.scope.list(dirs.records), expectedNames); exactNames(ctx.scope.list(dirs.events), expectedNames)
  for (const snapshot of [requestSnapshot, ...records.map(item => item.snapshot), ...events.map(item => item.snapshot)]) ctx.scope.unchanged(snapshot)
  const latest = records.at(-1)
  return { dirs, request, requestSnapshot, writerRef, records, events, record: latest.value, recordSnapshot: latest.snapshot }
}
function readPointer(ctx, baseDir) {
  const snapshot = ctx.scope.read(baseDir, 'active.json', { optional: true })
  if (!snapshot) return null
  const value = parse(snapshot)
  if (!hasExactKeys(value, ACTIVE_KEYS) || value.schema !== 'podcast-native-writer-active/v3' ||
      typeof value.owner_id !== 'string' || !SHA.test(value.owner_id) || typeof value.request_id !== 'string' || !REQUEST_ID.test(value.request_id)) unknown('active schema')
  validateFileRef(value.record_ref)
  return { snapshot, value }
}
function pointerMatches(pointer, history) {
  if (!pointer || pointer.value.owner_id !== history.writerRef.owner_id || pointer.value.request_id !== history.request.request_id ||
      !equal(pointer.value.record_ref, history.records[0].snapshot.ref)) unknown('active preparing pointer')
}
function readIntent(ctx, baseDir) {
  const snapshot = ctx.scope.read(baseDir, 'intent.json', { optional: true, keep: true })
  if (!snapshot) return null
  const value = parse(snapshot)
  const v4 = value.schema === 'podcast-native-writer-intent/v4'
  if (!(v4 ? hasExactKeys(value, INTENT_V4_KEYS) : hasExactKeys(value, INTENT_KEYS)) ||
      !(v4 ? ['prepare-research', 'grant-research', 'start-research', 'cancel-prestart'].includes(value.operation)
        : value.schema === 'podcast-native-writer-intent/v3' && ['reserve', 'cancel'].includes(value.operation)) ||
      !validTimestamp(value.observed_at)) unknown('intent schema')
  validateRequest(value.request, 'NATIVE_WRITER_OWNERSHIP_UNKNOWN')
  boundRef(ctx, value.writer_ref, value.request)
  if (v4) {
    validateFileRef(value.previous_record_ref)
    if (value.operation === 'prepare-research') {
      if (!hasExactKeys(value.preparation, ['phase', 'output_root']) || value.preparation.phase !== 'research' ||
          typeof value.preparation.output_root !== 'string' || !path.isAbsolute(value.preparation.output_root) ||
          [value.phase_ref, value.packet_ref, value.provider_ref, value.cancel].some(item => item !== null)) unknown('prepare intent')
    } else {
      if (value.preparation !== null) unknown('transition intent preparation')
      validatePhaseRef(value.phase_ref, value.writer_ref); validatePacketRef(value.packet_ref)
      if (!equal(value.phase_ref.packet_ref, value.packet_ref)) unknown('intent phase packet')
      if (value.operation === 'start-research') { validateProviderRef(value.provider_ref); if (value.cancel !== null) unknown('start intent cancel') }
      else if (value.provider_ref !== null) unknown('prestart provider')
      if (value.operation === 'cancel-prestart') validateCancel(value.cancel, 'NATIVE_WRITER_OWNERSHIP_UNKNOWN')
      else if (value.cancel !== null) unknown('prestart cancel')
    }
    return { snapshot, value }
  }
  if (value.operation === 'reserve') {
    if (value.previous_record_ref !== null || value.cancel !== null) unknown('reserve intent')
  } else {
    validateFileRef(value.previous_record_ref)
    validateCancel(value.cancel, 'NATIVE_WRITER_OWNERSHIP_UNKNOWN')
  }
  return { snapshot, value }
}
function intentMatches(intent, history, operation) {
  if (!intent || intent.value.operation !== operation || !equal(intent.value.writer_ref, history.writerRef) ||
      !equal(intent.value.request, history.request) || intent.value.observed_at !== history.record.observed_at) unknown('intent history binding')
  if (operation === 'cancel' && (history.record.state !== 'CANCELLED' ||
      !equal(intent.value.previous_record_ref, history.records[0].snapshot.ref) || !equal(intent.value.cancel, history.record.cancel))) unknown('cancel intent history binding')
  if (operation === 'reserve' && history.record.state !== 'PREPARING') unknown('reserve after-state')
}
function stableHistory(ctx, history) {
  for (const snapshot of [history.requestSnapshot, ...history.events.map(item => item.snapshot), ...history.records.map(item => item.snapshot)]) ctx.scope.unchanged(snapshot)
  exactNames(ctx.scope.list(history.dirs.owner), ['request.json', 'events', 'records'])
  const expected = history.records.map((_item, index) => sequenceName(index + 1))
  exactNames(ctx.scope.list(history.dirs.events), expected); exactNames(ctx.scope.list(history.dirs.records), expected)
}
function stableFiles(ctx, history) {
  for (const snapshot of [history.requestSnapshot, ...history.events.map(item => item.snapshot), ...history.records.map(item => item.snapshot)]) ctx.scope.unchanged(snapshot)
}

// Only a new reservation examines all owners. A completed historical NOOP never
// follows a newer owner's mutable active pointer or repeats current admission.
function scanJournal(ctx, baseDir) {
  if (readIntent(ctx, baseDir)) unknown('pending global intent')
  const requestsDir = ctx.scope.dir(path.join(ctx.base, 'requests'))
  const names = ctx.scope.list(requestsDir)
  if (!names.length || names.some(name => !REQUEST_ID.test(name))) unknown('empty or unknown owners')
  const histories = names.map(name => loadHistory(ctx, name))
  const preparing = histories.filter(item => item.record.state !== 'CANCELLED')
  const pointer = readPointer(ctx, baseDir)
  if (preparing.length > 1 || preparing.length !== Number(Boolean(pointer))) unknown('orphan or multiple owners')
  if (pointer) {
    const active = histories.find(item => item.request.request_id === pointer.value.request_id)
    if (!active || active.record.state === 'CANCELLED') unknown('terminal active pointer')
    pointerMatches(pointer, active)
    for (const history of histories) stableHistory(ctx, history)
    return { histories, active, pointer }
  }
  for (const history of histories) stableHistory(ctx, history)
  return { histories, active: null, pointer: null }
}
function existingRequest(ctx, requestId) {
  const requestsDir = ctx.scope.optionalDir(path.join(ctx.base, 'requests'))
  if (!requestsDir || !ctx.scope.exists(requestsDir, requestId)) return null
  return loadHistory(ctx, requestId)
}

function admission(ctx, request) {
  // Let the original contract helper validate the real registry and type bytes;
  // its explicit source paths refer to our already verified regular descriptors.
  const registry = ctx.scope.read(ctx.rootDir, 'episode-registry.json', { keep: true })
  const tools = ctx.scope.dir(path.join(ctx.root, 'tools'))
  const types = ctx.scope.read(tools, 'episode-types.json', { keep: true })
  parse(registry); parse(types)
  const contract = loadEpisodeContract({ podcastDir: ctx.root, episodeArg: 'auto',
    episodeRegistryPath: fdPath(registry.fd), episodeTypesPath: fdPath(types.fd) })
  ctx.scope.unchanged(registry); ctx.scope.unchanged(types)
  if (contract.sources.episodeRegistry.sha256 !== registry.ref.sha256 || contract.sources.episodeTypes.sha256 !== types.ref.sha256) unknown('contract source drift')
  if (request.episode !== contract.episode || request.air_date !== contract.registry.air_date ||
      request.slot_type !== contract.registry.slot_type) fail('NATIVE_WRITER_REQUEST_INVALID')
  if (!['planned', 'in_production'].includes(contract.registry.status)) fail('NATIVE_WRITER_EPISODE_INACTIVE')
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(new Date())
  const day = Object.fromEntries(parts.map(item => [item.type, item.value]))
  const today = `${day.year}-${day.month}-${day.day}`
  if (request.mode === 'normal' && request.air_date !== today) fail('NATIVE_WRITER_NORMAL_DATE_INVALID')
  if (request.mode === 'future-prepare' && request.air_date <= today) fail('NATIVE_WRITER_FUTURE_DATE_INVALID')
  const markers = [['recording-binding.json'], ['cowork', 'recording-completed.json'],
    ['cowork', 'author-transaction.json'], ['cowork', 'inbox-transaction.json']]
  const check = () => {
    const freshParts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date())
    const freshDay = Object.fromEntries(freshParts.map(item => [item.type, item.value])); const currentDay = `${freshDay.year}-${freshDay.month}-${freshDay.day}`
    if (request.mode === 'normal' && request.air_date !== currentDay || request.mode === 'future-prepare' && request.air_date <= currentDay) fail('NATIVE_WRITER_ADMISSION_BLOCKED')
    ctx.scope.unchanged(registry); ctx.scope.unchanged(types)
    for (const relative of markers) {
      const directory = ctx.scope.optionalDir(path.join(ctx.root, `ep${request.episode}`, ...relative.slice(0, -1)))
      if (directory && ctx.scope.exists(directory, relative.at(-1))) fail('NATIVE_WRITER_ADMISSION_BLOCKED')
    }
  }
  check()
  ctx.checks.push(check)
  return contract
}
function result(history, status) {
  return freeze({ status, writer_ref: copy(history.writerRef), state: history.record.state, observed_at: history.record.observed_at })
}

function finishReservation(ctx, baseDir, history, intent, pointer, resync = false) {
  intentMatches(intent, history, 'reserve'); pointerMatches(pointer, history)
  const unchanged = () => {
    stableHistory(ctx, history)
    ctx.scope.unchanged(intent.snapshot); ctx.scope.unchanged(pointer.snapshot)
    if (!equal(readIntent(ctx, baseDir)?.value, intent.value) || !equal(readPointer(ctx, baseDir)?.value, pointer.value)) unknown('reserve cleanup binding')
  }
  unchanged()
  if (resync) {
    for (const snapshot of [history.requestSnapshot, history.events[0].snapshot, history.records[0].snapshot, pointer.snapshot]) syncExisting(ctx, snapshot)
  }
  unchanged()
  unlinkChecked(ctx, intent.snapshot, unchanged)
}
function finishCancellation(ctx, baseDir, history, intent, resync = false) {
  intentMatches(intent, history, 'cancel')
  const pointer = readPointer(ctx, baseDir)
  if (pointer) pointerMatches(pointer, history)
  const unchanged = () => {
    stableHistory(ctx, history); ctx.scope.unchanged(intent.snapshot)
    if (!equal(readIntent(ctx, baseDir)?.value, intent.value)) unknown('cancel cleanup intent')
    const current = readPointer(ctx, baseDir)
    if (pointer) {
      if (!current || !sameIdentity(pointer.snapshot.stat, current.snapshot.stat) || !equal(pointer.value, current.value)) unknown('cancel cleanup pointer')
    } else if (current) unknown('foreign pointer during cleanup')
  }
  unchanged()
  if (resync) {
    // A complete after-state can establish its durability on exact recovery;
    // partial events/records cannot reach this path and are never reconstructed.
    syncExisting(ctx, history.events[1].snapshot); syncExisting(ctx, history.records[1].snapshot)
  }
  unchanged()
  if (pointer) unlinkChecked(ctx, pointer.snapshot, unchanged)
  const released = () => {
    stableHistory(ctx, history); ctx.scope.unchanged(intent.snapshot)
    if (!equal(readIntent(ctx, baseDir)?.value, intent.value) || readPointer(ctx, baseDir)) unknown('cancel cleanup release')
  }
  released()
  unlinkChecked(ctx, intent.snapshot, released)
}

export async function requestNativeWriter(input) {
  try {
    const args = options(input, ['podcastDir', 'request'], ['podcastDir', 'request', 'permit'], 'NATIVE_WRITER_REQUEST_INVALID')
    const root = assertRoot(args.podcastDir)
    const request = ownWire(args.request, REQUEST_KEYS, validateRequest, 'NATIVE_WRITER_REQUEST_INVALID')
    const requestSha = digest(request)
    return await withPermit(root, args.permit, permit => inContext(root, permit, ctx => {
      let baseDir = journal(ctx)
      if (baseDir) {
        const intent = readIntent(ctx, baseDir)
        const prior = existingRequest(ctx, request.request_id)
        if (prior) {
          if (prior.writerRef.request_sha256 !== requestSha) fail('NATIVE_WRITER_REQUEST_CONFLICT')
          if (intent) {
            // A reserve is resumable only once its complete own after-state and
            // active pointer already exist. No missing journal bytes are made up.
            const pointer = readPointer(ctx, baseDir)
            finishReservation(ctx, baseDir, prior, intent, pointer, true)
          } else if (prior.record.state !== 'CANCELLED') {
            const scanned = scanJournal(ctx, baseDir)
            if (!scanned.active || !equal(scanned.active.writerRef, prior.writerRef)) unknown('own preparing owner')
          }
          return result(prior, 'WRITER_REUSED')
        }
        if (intent) unknown('pending global intent')
        const scanned = scanJournal(ctx, baseDir)
        if (scanned.active) return freeze({ status: 'WRITER_BUSY', model_counter: 0 })
        ctx.checks.push(() => { for (const history of scanned.histories) stableHistory(ctx, history) })
      }
      admission(ctx, request)
      ctx.guard()
      if (!baseDir) baseDir = ctx.scope.dir(ctx.base, { create: true, guard: ctx.guard })
      if (readIntent(ctx, baseDir) || readPointer(ctx, baseDir)) unknown('reservation pre-state changed')
      const subject = normalSubject({ episode: `ep${request.episode}`, airDate: request.air_date, slotType: request.slot_type })
      const writerRef = freeze({ schema: 'podcast-native-writer-ref/v1', owner_id: crypto.randomBytes(32).toString('hex'),
        request_id: request.request_id, request_sha256: requestSha, authority_binding_id: ctx.authority.binding_id, subject_id: subject.id })
      const at = timestamp()
      const intentSnapshot = writeOnce(ctx, baseDir, 'intent.json', { schema: 'podcast-native-writer-intent/v3', operation: 'reserve',
        writer_ref: writerRef, request, observed_at: at, previous_record_ref: null, cancel: null })
      const intentCheck = () => ctx.scope.unchanged(intentSnapshot)
      ctx.checks.push(intentCheck)
      // The global intent is durable and read back before any request directory.
      const dirs = ownerDirs(ctx, request.request_id, true)
      const requestSnapshot = writeOnce(ctx, dirs.owner, 'request.json', request)
      const eventSnapshot = writeOnce(ctx, dirs.events, sequenceName(1), { schema: 'podcast-native-writer-event/v3',
        owner_id: writerRef.owner_id, request_sha256: requestSha, sequence: 1, previous_ref: null,
        state: 'PREPARING', observed_at: at, transition: { request_ref: requestSnapshot.ref } })
      const recordSnapshot = writeOnce(ctx, dirs.records, sequenceName(1), { schema: 'podcast-native-writer-record/v3',
        request_ref: requestSnapshot.ref, writer_ref: writerRef, state: 'PREPARING', sequence: 1, event_ref: eventSnapshot.ref, cancel: null, observed_at: at })
      const activeSnapshot = writeOnce(ctx, baseDir, 'active.json', { schema: 'podcast-native-writer-active/v3',
        owner_id: writerRef.owner_id, request_id: request.request_id, record_ref: recordSnapshot.ref })
      const history = loadHistory(ctx, request.request_id, writerRef)
      ctx.checks.splice(ctx.checks.indexOf(intentCheck), 1)
      finishReservation(ctx, baseDir, history, { snapshot: intentSnapshot, value: parse(intentSnapshot) },
        { snapshot: activeSnapshot, value: parse(activeSnapshot) })
      return result(history, 'WRITER_RESERVED')
    }))
  } catch (error) { throw critical(error, 'NATIVE_WRITER_REQUEST_INVALID') }
}

export function readNativeWriter(input) {
  try {
    const args = options(input, ['podcastDir', 'writerRef'], ['podcastDir', 'writerRef', 'permit'], 'NATIVE_WRITER_REF_INVALID')
    const root = assertRoot(args.podcastDir)
    const writerRef = ownWire(args.writerRef, REF_KEYS, validateRef, 'NATIVE_WRITER_REF_INVALID')
    if (args.permit !== undefined) checkPermit(root, args.permit)
    return inContext(root, args.permit, ctx => {
      const history = loadHistory(ctx, writerRef.request_id, writerRef)
      const baseDir = journal(ctx)
      if (!baseDir) unknown('missing own namespace')
      if (history.record.state !== 'CANCELLED') pointerMatches(readPointer(ctx, baseDir), history)
      const intent = history.record.state === 'CANCELLED' ? null : readIntent(ctx, baseDir)
      if (intent && history.record.state === 'PREPARING') {
        if (intent.value.schema === 'podcast-native-writer-intent/v4') {
          if (intent.value.operation !== 'prepare-research' || !equal(intent.value.writer_ref, writerRef) ||
              !equal(intent.value.request, history.request) || !equal(intent.value.previous_record_ref, history.recordSnapshot.ref)) unknown('preparing phase intent')
        } else intentMatches(intent, history, 'reserve')
      } else if (intent && !equal(intent.value.writer_ref, writerRef)) unknown('foreign pending intent')
      ctx.guard()
      const value = { status: 'WRITER_READ', writer_ref: copy(history.writerRef), request: copy(history.request),
        state: history.record.state, sequence: history.record.sequence, request_ref: copy(history.requestSnapshot.ref),
        event_ref: copy(history.events.at(-1).snapshot.ref), record_ref: copy(history.recordSnapshot.ref), observed_at: history.record.observed_at }
      if (history.record.schema === 'podcast-native-writer-record/v4') Object.assign(value, {
        schema: 'podcast-native-writer-read/v4', phase_ref: copy(history.record.phase_ref), packet_ref: copy(history.record.packet_ref),
        grant_packet_ref: copy(history.record.grant_packet_ref), provider_ref: copy(history.record.provider_ref) })
      return freeze(value)
    })
  } catch (error) { throw critical(error, 'NATIVE_WRITER_OWNERSHIP_UNKNOWN') }
}

export async function cancelNativeWriter(input) {
  try {
    const args = options(input, ['podcastDir', 'writerRef', 'cancel'], ['podcastDir', 'writerRef', 'cancel', 'permit'], 'NATIVE_WRITER_CANCEL_INVALID')
    const root = assertRoot(args.podcastDir)
    const writerRef = ownWire(args.writerRef, REF_KEYS, validateRef, 'NATIVE_WRITER_REF_INVALID')
    const cancel = ownWire(args.cancel, CANCEL_KEYS, validateCancel, 'NATIVE_WRITER_CANCEL_INVALID')
    return await withPermit(root, args.permit, permit => inContext(root, permit, ctx => {
      const baseDir = journal(ctx)
      if (!baseDir) unknown('missing journal')
      const history = loadHistory(ctx, writerRef.request_id, writerRef)
      if (history.record.state === 'CANCELLED') {
        if (!equal(history.record.cancel, cancel)) fail('NATIVE_WRITER_CANCEL_CONFLICT')
        const intent = readIntent(ctx, baseDir)
        if (intent && equal(intent.value.writer_ref, history.writerRef)) { if (history.record.schema === 'podcast-native-writer-record/v4') finishPhase(ctx, baseDir, history, intent); else finishCancellation(ctx, baseDir, history, intent, true) }
        return result(history, 'WRITER_REUSED')
      }
      if (history.record.schema === 'podcast-native-writer-record/v4') {
        if (history.record.state === 'STARTED') unknown('started writer cannot cancel')
        const pending = readIntent(ctx, baseDir)
        if (pending) unknown('pending prestart transition')
        admission(ctx, history.request); pointerMatches(readPointer(ctx, baseDir), history)
        const source = history.records.find(row => row.value.state === 'SOURCE_FROZEN')
        if (!source) unknown('cancel research not frozen')
        const packet = packetSnapshot(ctx, history, history.record.phase_ref, source.value.observed_at)
        ctx.checks.push(() => checkPacketSnapshot(ctx, packet))
        cleanupRetiredPreparationGuard(ctx, baseDir, history, packet)
        ctx.checks.push(() => assertPreparationGuardAbsent(ctx, history))
        const completed = transition(ctx, baseDir, history, 'cancel-prestart', 'CANCELLED', {
          phase_ref: history.record.phase_ref, packet_ref: history.record.packet_ref, provider_ref: null,
          grant_packet_ref: history.record.grant_packet_ref }, cancel)
        finishPhase(ctx, baseDir, completed.history, completed.intent)
        return result(completed.history, 'WRITER_CANCELLED')
      }
      const scanned = scanJournal(ctx, baseDir)
      if (!scanned.active || !equal(scanned.active.writerRef, writerRef)) unknown('cancel foreign owner')
      pointerMatches(scanned.pointer, history)
      const at = timestamp()
      const intentSnapshot = writeOnce(ctx, baseDir, 'intent.json', { schema: 'podcast-native-writer-intent/v3', operation: 'cancel',
        writer_ref: writerRef, request: history.request, observed_at: at, previous_record_ref: history.records[0].snapshot.ref, cancel })
      const appendCheck = () => {
        stableFiles(ctx, history)
        ctx.scope.unchanged(intentSnapshot); ctx.scope.unchanged(scanned.pointer.snapshot)
      }
      ctx.checks.push(appendCheck)
      const eventSnapshot = writeOnce(ctx, history.dirs.events, sequenceName(2), { schema: 'podcast-native-writer-event/v3',
        owner_id: writerRef.owner_id, request_sha256: writerRef.request_sha256, sequence: 2, previous_ref: history.events[0].snapshot.ref,
        state: 'CANCELLED', observed_at: at, transition: { cancel, previous_record_ref: history.records[0].snapshot.ref } })
      writeOnce(ctx, history.dirs.records, sequenceName(2), { schema: 'podcast-native-writer-record/v3', request_ref: history.requestSnapshot.ref,
        writer_ref: writerRef, state: 'CANCELLED', sequence: 2, event_ref: eventSnapshot.ref, cancel, observed_at: at })
      const terminal = loadHistory(ctx, writerRef.request_id, writerRef)
      ctx.checks.splice(ctx.checks.indexOf(appendCheck), 1)
      finishCancellation(ctx, baseDir, terminal, { snapshot: intentSnapshot, value: parse(intentSnapshot) })
      return result(terminal, 'WRITER_CANCELLED')
    }))
  } catch (error) { throw critical(error, 'NATIVE_WRITER_CANCEL_INVALID') }
}

const PACKET_REF_KEYS = ['packet_id', 'manifest_ref']
const PROVIDER_REF_KEYS = ['kind', 'run_id']
const PHASE_REF_KEYS = ['schema', 'owner_id', 'request_sha256', 'phase', 'packet_ref', 'parent_phase_receipt_ref']
const fullIdentity = stat => ['dev', 'ino', 'mode', 'uid', 'gid', 'size', 'mtimeNs', 'ctimeNs', 'nlink'].map(key => String(stat[key])).join(':')
const compareText = (a, b) => a < b ? -1 : a > b ? 1 : 0
function validatePacketRef(value, code = 'NATIVE_WRITER_PACKET_INVALID') {
  if (!hasExactKeys(value, PACKET_REF_KEYS) || typeof value.packet_id !== 'string' || !SHA.test(value.packet_id)) fail(code)
  validateFileRef(value.manifest_ref)
}
function validatePhaseRef(value, writerRef) {
  if (!hasExactKeys(value, PHASE_REF_KEYS) || value.schema !== 'podcast-native-phase-ref/v1' || value.phase !== 'research' ||
      value.parent_phase_receipt_ref !== null || !SHA.test(value.owner_id) || !SHA.test(value.request_sha256) ||
      writerRef && (value.owner_id !== writerRef.owner_id || value.request_sha256 !== writerRef.request_sha256)) unknown('phase ref')
  validatePacketRef(value.packet_ref)
}
function validateProviderRef(value, code = 'NATIVE_WRITER_PROVIDER_INVALID') {
  if (!hasExactKeys(value, PROVIDER_REF_KEYS) || value.kind !== 'claude-native' ||
      typeof value.run_id !== 'string' || !/^[A-Za-z0-9._:-]{1,200}$/u.test(value.run_id)) fail(code)
}
function safeRelative(relative) {
  if (typeof relative !== 'string' || relative.includes('\0') || relative.includes('\\') || path.isAbsolute(relative) ||
      relative.split('/').some(part => !part || part === '.' || part === '..')) unknown('source relative path')
  return relative
}
function heldSource(ctx, relative) {
  safeRelative(relative)
  if (ctx.readContext) return nativeReadSourceSnapshot(ctx.readContext, relative)
  const dir = ctx.scope.dir(path.dirname(path.join(ctx.root, relative)))
  return ctx.scope.read(dir, path.basename(relative), { keep: true })
}
function outputDirectory(ctx, outputRoot) {
  let root
  try { root = resolveStagingRoot({ outputRoot, podcastDir: ctx.root, protectedRoots: [ctx.authority.root, path.dirname(ctx.root)] }) }
  catch (error) { throw new NativeWriterError('NATIVE_WRITER_PREPARATION_INVALID', 'isolated output root', error) }
  return ctx.scope.dir(root)
}
function packetRootFor(phaseRef) {
  validatePhaseRef(phaseRef)
  const root = path.dirname(path.dirname(phaseRef.packet_ref.manifest_ref.path))
  if (phaseRef.packet_ref.manifest_ref.path !== path.join(root, phaseRef.packet_ref.packet_id, 'manifest.json')) unknown('packet location')
  return root
}
function packetSnapshot(ctx, history, phaseRef, expectedTime = null) {
  validatePhaseRef(phaseRef, history.writerRef)
  const outputRoot = packetRootFor(phaseRef); outputDirectory(ctx, outputRoot)
  const directory = ctx.scope.dir(path.join(outputRoot, phaseRef.packet_ref.packet_id)), inventories = []
  const observe = dir => {
    const generation = fullIdentity(fs.fstatSync(dir.fd, { bigint: true })), names = ctx.scope.list(dir)
    if (generation !== fullIdentity(fs.fstatSync(dir.fd, { bigint: true }))) unknown('packet inventory changed during enumeration')
    inventories.push({ dir, generation, names }); return names
  }
  const verifyInventories = () => {
    for (const item of inventories) {
      if (fullIdentity(fs.fstatSync(item.dir.fd, { bigint: true })) !== item.generation ||
          !equal(ctx.scope.list(item.dir), item.names) ||
          fullIdentity(fs.fstatSync(item.dir.fd, { bigint: true })) !== item.generation) unknown('packet inventory drift')
    }
  }
  exactNames(observe(directory), ['files', 'manifest.json'])
  const manifest = ctx.scope.read(directory, 'manifest.json', { keep: true })
  refMatches(phaseRef.packet_ref.manifest_ref, manifest)
  const parsed = parse(manifest)
  if (expectedTime !== null && parsed.core?.observed_at !== expectedTime) unknown('original preparation time')
  const files = ctx.scope.dir(path.join(directory.path, 'files')), members = [], snapshots = [manifest]
  const visit = (dir, relative = '') => {
    for (const name of observe(dir)) {
      safeRelative(name)
      const file = childPath(dir, name), stat = fs.lstatSync(file)
      const relativePath = relative ? relative + '/' + name : name
      if (stat.isDirectory() && !stat.isSymbolicLink()) visit(ctx.scope.dir(path.join(dir.path, name)), relativePath)
      else {
        const snapshot = ctx.scope.read(dir, name, { keep: true }); snapshots.push(snapshot)
        members.push({ path: relativePath, bytes: snapshot.raw })
      }
    }
  }
  visit(files); verifyInventories()
  let checked
  try { checked = validateNativeResearchPacket({ request: history.request, writerRef: history.writerRef,
    phaseRef, manifestBytes: manifest.raw, memberSnapshots: members }) }
  catch (error) { throw new NativeWriterError('NATIVE_WRITER_PACKET_INVALID', 'complete research packet', error) }
  verifyInventories()
  for (const snapshot of snapshots) ctx.scope.unchanged(snapshot)
  const byPath = new Map(members.map(item => [item.path, item.bytes]))
  for (const item of checked.members) {
    const source = heldSource(ctx, item.path)
    if (!source.raw.equals(byPath.get(item.path))) unknown('packet source drift')
    snapshots.push(source)
  }
  verifyInventories()
  return { checked, outputRoot, snapshots, phaseRef, packetRef: phaseRef.packet_ref, verifyInventories }
}
function checkPacketSnapshot(ctx, packet) {
  packet.verifyInventories()
  for (const snapshot of packet.snapshots) ctx.scope.unchanged(snapshot)
  packet.verifyInventories()
}
function finishPhase(ctx, baseDir, history, intent, preparationEntry = null) {
  const record = history.record, previous = history.records.at(-2)
  if (!previous || intent.value.schema !== 'podcast-native-writer-intent/v4' ||
      !equal(intent.value.writer_ref, history.writerRef) || !equal(intent.value.request, history.request) ||
      !equal(intent.value.previous_record_ref, previous.snapshot.ref) || intent.value.observed_at !== record.observed_at ||
      intent.value.operation !== history.events.at(-1).value.transition.operation) unknown('phase complete intent')
  if (intent.value.operation === 'prepare-research') {
    if (previous.value.state !== 'PREPARING' || record.state !== 'SOURCE_FROZEN' || intent.value.preparation?.output_root !== packetRootFor(record.phase_ref) ||
        [intent.value.phase_ref, intent.value.packet_ref, intent.value.provider_ref, intent.value.cancel].some(value => value !== null)) unknown('prepare after-state')
  } else if (!equal(intent.value.phase_ref, record.phase_ref) || !equal(intent.value.packet_ref, record.packet_ref) ||
      !equal(intent.value.provider_ref, record.provider_ref) || !equal(intent.value.cancel, record.cancel)) unknown('intent after refs')
  const packet = packetSnapshot(ctx, history, record.phase_ref, history.records.find(row => row.value.state === 'SOURCE_FROZEN').value.observed_at)
  const unchanged = () => { stableHistory(ctx, history); checkPacketSnapshot(ctx, packet); ctx.scope.unchanged(intent.snapshot) }
  unchanged()
  for (const item of [history.events.at(-1).snapshot, history.recordSnapshot]) syncExisting(ctx, item)
  let beforeRetire = unchanged
  if (record.state === 'CANCELLED') {
    const pointer = readPointer(ctx, baseDir)
    if (pointer) { pointerMatches(pointer, history); unlinkChecked(ctx, pointer.snapshot, unchanged) }
    const released = () => {
      unchanged()
      if (readPointer(ctx, baseDir) !== null) unknown('cancel cleanup release')
    }
    released()
    beforeRetire = released
  } else pointerMatches(readPointer(ctx, baseDir), history)
  unlinkChecked(ctx, intent.snapshot, beforeRetire, preparationEntry)
}
function transition(ctx, baseDir, history, operation, state, refs, cancel = null, existingIntent = null) {
  const at = existingIntent?.value.observed_at ?? timestamp(), sequence = history.records.length + 1
  const previousRecord = history.recordSnapshot, previousEvent = history.events.at(-1).snapshot
  const value = { schema: 'podcast-native-writer-intent/v4', operation, writer_ref: history.writerRef,
    request: history.request, observed_at: at, previous_record_ref: previousRecord.ref, preparation: null,
    phase_ref: refs.phase_ref, packet_ref: refs.packet_ref, provider_ref: refs.provider_ref, cancel }
  const intent = existingIntent ?? (() => { const snapshot = writeOnce(ctx, baseDir, 'intent.json', value); return { snapshot, value } })()
  if (intent.value.operation !== operation || !equal(intent.value.writer_ref, history.writerRef) ||
      !equal(intent.value.previous_record_ref, previousRecord.ref)) unknown('original transition intent')
  const pointer = readPointer(ctx, baseDir); pointerMatches(pointer, history)
  const hold = () => { stableFiles(ctx, history); ctx.scope.unchanged(intent.snapshot); ctx.scope.unchanged(pointer.snapshot) }
  ctx.checks.push(hold)
  const event = writeOnce(ctx, history.dirs.events, sequenceName(sequence), {
    schema: 'podcast-native-writer-event/v4', owner_id: history.writerRef.owner_id,
    request_sha256: history.writerRef.request_sha256, sequence, previous_ref: previousEvent.ref, state, observed_at: at,
    transition: { operation, previous_record_ref: previousRecord.ref, phase_ref: refs.phase_ref,
      packet_ref: refs.packet_ref, provider_ref: refs.provider_ref, cancel } })
  writeOnce(ctx, history.dirs.records, sequenceName(sequence), {
    schema: 'podcast-native-writer-record/v4', request_ref: history.requestSnapshot.ref, writer_ref: history.writerRef,
    state, sequence, event_ref: event.ref, cancel, observed_at: at, previous_record_ref: previousRecord.ref,
    phase_ref: refs.phase_ref, packet_ref: refs.packet_ref,
    grant_packet_ref: state === 'SOURCE_FROZEN' ? null : state === 'CANCELLED' ? refs.grant_packet_ref : refs.packet_ref,
    provider_ref: refs.provider_ref })
  ctx.checks.splice(ctx.checks.indexOf(hold), 1)
  return { history: loadHistory(ctx, history.request.request_id, history.writerRef), intent }
}
function preparation(root, handle, permit) {
  let held
  try { held = checkPermit(root, permit) }
  catch (error) { throw new NativeWriterError('NATIVE_WRITER_PREPARATION_INVALID', 'live preparation permit required', error) }
  const entry = handle && typeof handle === 'object' ? PREPARATIONS.get(handle) : null
  if (!entry || !entry.active || entry.root !== root || entry.pid !== process.pid || entry.permit !== permit ||
      entry.generation !== held.generation || !held.handles.has(handle)) fail('NATIVE_WRITER_PREPARATION_INVALID')
  return entry
}
function invalidatePreparation(handle, primary) {
  const entry = PREPARATIONS.get(handle)
  if (!entry) return
  entry.active = false; PREPARATIONS.delete(handle); PERMITS.get(entry.permit)?.handles.delete(handle)
  closePreparationContext(entry.ctx, primary)
}
function acquirePreparationGuard(entry) {
  const ctx = entry.ctx, cowork = ctx.scope.dir(path.join(ctx.root, `ep${entry.history.request.episode}`, 'cowork'))
  ctx.guard()
  if (ctx.scope.exists(cowork, '.session-lock')) fail('NATIVE_WRITER_ADMISSION_BLOCKED', 'episode writer guard occupied')
  ctx.guard(); fs.mkdirSync(childPath(cowork, '.session-lock'), { mode: 0o700 })
  ctx.scope.createdDirs.set(path.join(cowork.path, '.session-lock'), fs.lstatSync(childPath(cowork, '.session-lock')))
  advancePreparationNamespace(entry, cowork, '.session-lock', true, fs.lstatSync(childPath(cowork, '.session-lock')))
  ctx.guard()
  fs.fsyncSync(cowork.fd)
  const directory = ctx.scope.dir(path.join(cowork.path, '.session-lock'))
  const token = crypto.randomUUID(), owner = writePreparationBytes(entry, path.join(directory.path, 'owner'), null, { cowork, directory, token }).snapshot
  entry.episodeGuard = { cowork, directory, owner, token, released: false }
  checkPreparationGuard(entry)
  ctx.guard()
}
function guardIdentity(stat) { return { dev: stat.dev, ino: stat.ino } }
function preparationGuardReceipt(entry) {
  const guard = entry.episodeGuard, ctx = entry.ctx
  const receipt = parse(guard.owner)
  if (!hasExactKeys(receipt, ['schema', 'writer_ref', 'intent_ref', 'token', 'owner_identity', 'directory_identity', 'parent_identity', 'intent_identity']) ||
      receipt.schema !== 'podcast-native-preparation-guard/v1' || !equal(receipt.writer_ref, entry.writerRef) || typeof receipt.token !== 'string' ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u.test(receipt.token) || receipt.token !== guard.token) unknown('native guard receipt')
  for (const [key, stat] of [['owner_identity', guard.owner.stat], ['directory_identity', guard.directory],
    ['parent_identity', guard.cowork]]) {
    const identity = receipt[key]
    if (!hasExactKeys(identity, ['dev', 'ino']) || !Number.isSafeInteger(identity.dev) || !Number.isSafeInteger(identity.ino) ||
        !equal(identity, guardIdentity(stat))) unknown('native guard inode binding')
  }
  validateFileRef(receipt.intent_ref)
  if (!hasExactKeys(receipt.intent_identity, ['dev', 'ino']) ||
      !Number.isSafeInteger(receipt.intent_identity.dev) || receipt.intent_identity.dev < 0 ||
      !Number.isSafeInteger(receipt.intent_identity.ino) || receipt.intent_identity.ino <= 0) unknown('native guard historical intent identity')
  ctx.scope.unchanged(guard.owner)
  if (!readHeldFile(guard.owner.fd, guard.owner.raw.length).equals(guard.owner.raw)) unknown('native guard held bytes')
  exactNames(ctx.scope.list(guard.directory), ['owner'])
  return receipt
}
function checkPreparationGuard(entry) {
  if (!entry.episodeGuard) return
  const receipt = preparationGuardReceipt(entry)
  if (entry.historicalPrepareIntent) {
    // This is a derived retired artifact ref, never a claim that its old fd or
    // inode still exists. The current intent must remain independently absent.
    if (!equal(receipt.intent_ref, entry.historicalPrepareIntent.ref)) unknown('retired prepare intent reference')
  } else if (!equal(receipt.intent_ref, entry.intent.snapshot.ref) ||
      !equal(receipt.intent_identity, guardIdentity(entry.intent.snapshot.stat))) unknown('native guard live intent binding')
}
function assertPreparationGuardAbsent(ctx, history) {
  const cowork = ctx.scope.dir(path.join(ctx.root, `ep${history.request.episode}`, 'cowork'))
  if (ctx.scope.exists(cowork, '.session-lock')) unknown('unreleased or foreign preparation guard')
}
function cleanupRetiredPreparationGuard(ctx, baseDir, history, packet) {
  const cowork = ctx.scope.dir(path.join(ctx.root, `ep${history.request.episode}`, 'cowork'))
  if (!ctx.scope.exists(cowork, '.session-lock')) return
  if (history.record.state !== 'SOURCE_FROZEN' || history.record.schema !== 'podcast-native-writer-record/v4' ||
      history.records.length !== 2 || ctx.scope.exists(baseDir, 'intent.json')) unknown('retired guard cleanup prestate')
  const directory = ctx.scope.dir(path.join(cowork.path, '.session-lock'))
  exactNames(ctx.scope.list(directory), ['owner'])
  const owner = ctx.scope.read(directory, 'owner', { keep: true })
  const entry = { ctx, root: ctx.root, history, writerRef: history.writerRef,
    episodeGuard: { cowork, directory, owner, token: parse(owner)?.token, released: false }, namespaces: new Map() }
  const receipt = preparationGuardReceipt(entry)
  // Recreate only the historical bytes under the original serializer/order.
  // writer_ref order comes from the retained native receipt; request and first
  // record refs come from their actual immutable history artifacts. Nothing is
  // published, reopened as an intent, or given a fictional held descriptor.
  const value = { schema: 'podcast-native-writer-intent/v4', operation: 'prepare-research', writer_ref: receipt.writer_ref,
    request: history.request, observed_at: history.record.observed_at, previous_record_ref: history.records[0].snapshot.ref,
    preparation: { phase: 'research', output_root: packet.outputRoot }, phase_ref: null, packet_ref: null, provider_ref: null, cancel: null }
  const raw = jsonBytes(value)
  entry.historicalPrepareIntent = { ref: freeze({ path: path.join(baseDir.path, 'intent.json'), bytes: raw.length, sha256: sha(raw) }) }
  checkPreparationGuard(entry)
  trackPreparationNamespace(entry, cowork); trackPreparationNamespace(entry, baseDir)
  const packetRoot = path.join(packet.outputRoot, packet.packetRef.packet_id)
  for (const snapshot of packet.snapshots) if (snapshot.ref.path.startsWith(packetRoot + path.sep)) trackPreparationNamespace(entry, snapshot.dir)
  const hold = () => {
    checkPermit(ctx.root, ctx.permit); stableHistory(ctx, history); checkPacketSnapshot(ctx, packet)
    pointerMatches(readPointer(ctx, baseDir), history)
    if (ctx.scope.exists(baseDir, 'intent.json')) unknown('new intent during retired guard cleanup')
    checkPreparationInputFacts(entry); checkPreparationGuard(entry)
  }
  const previousPreparation = ctx.scope.preparation
  ctx.checks.push(hold); ctx.scope.preparation = entry
  try {
    ctx.guard()
    releasePreparationGuard(entry)
    ctx.guard(); assertPreparationGuardAbsent(ctx, history)
  } finally {
    const index = ctx.checks.indexOf(hold)
    if (index >= 0) ctx.checks.splice(index, 1)
    ctx.scope.preparation = previousPreparation
  }
}
function recoverPreparationGuard(entry) {
  const ctx = entry.ctx, cowork = ctx.scope.dir(path.join(ctx.root, `ep${entry.history.request.episode}`, 'cowork'))
  if (!ctx.scope.exists(cowork, '.session-lock')) unknown('complete preparation guard missing')
  const directory = ctx.scope.dir(path.join(cowork.path, '.session-lock'))
  exactNames(ctx.scope.list(directory), ['owner'])
  const owner = ctx.scope.read(directory, 'owner', { keep: true }), receipt = parse(owner)
  entry.episodeGuard = { cowork, directory, owner, token: receipt.token, released: false }
  checkPreparationGuard(entry)
}
function releasePreparationGuard(entry) {
  const guard = entry.episodeGuard
  if (!guard || guard.released) return
  const ctx = entry.ctx; ctx.guard(); checkPreparationGuard(entry)
  exactNames(ctx.scope.list(guard.directory), ['owner'])
  const released = ctx.scope.dir(path.join(guard.cowork.path, '.session-lock-released'), { create: true, guard: ctx.guard })
  trackPreparationNamespace(entry, released)
  trackPreparationNamespace(entry, guard.directory)
  if (ctx.scope.exists(released, guard.token)) unknown('guard archive occupied')
  ctx.guard()
  const oldPath = guard.directory.path, newPath = path.join(released.path, guard.token)
  const oldOwnerPath = path.join(oldPath, 'owner'), newOwnerPath = path.join(newPath, 'owner')
  const previous = entry.namespaces.get(oldPath), before = preparationNamespaceSnapshot(entry, guard.directory)
  const beforeStat = fs.fstatSync(guard.directory.fd, { bigint: true })
  const sourceParent = entry.namespaces.get(guard.cowork.path), targetParent = entry.namespaces.get(released.path)
  const directoryOwn = ctx.scope.createdDirs.get(oldPath), ownerOwn = entry.creatingFiles?.get(oldOwnerPath)
  const ownerRef = guard.owner.ref
  if (oldPath !== path.join(guard.cowork.path, '.session-lock') || guard.directory.parent !== guard.cowork ||
      !previous || !sourceParent || !targetParent || entry.namespaces.has(newPath) || ctx.scope.dirs.has(newPath) ||
      previous.generation !== before.generation || !equal(previous.names, before.names) || !equal(before.names, ['owner']) ||
      fullIdentity(beforeStat) !== before.generation ||
      fullIdentity(fs.lstatSync(childPath(guard.cowork, '.session-lock'), { bigint: true })) !== before.generation ||
      guard.owner.dir !== guard.directory || guard.owner.name !== 'owner' || ownerRef.path !== oldOwnerPath ||
      directoryOwn && ['dev', 'ino', 'mode', 'uid', 'gid'].some(key => String(directoryOwn[key]) !== String(beforeStat[key])) ||
      ownerOwn && (ownerOwn.fd !== guard.owner.fd || ownerOwn.snapshot !== guard.owner) ||
      ctx.scope.createdDirs.has(newPath) || entry.creatingFiles?.has(newOwnerPath)) unknown('guard rename prestate')
  fs.renameSync(childPath(guard.cowork, '.session-lock'), childPath(released, guard.token))
  ctx.scope.dirs.delete(oldPath)
  Object.assign(guard.directory, { path: newPath, parent: released, name: guard.token })
  ctx.scope.dirs.set(newPath, guard.directory)
  // No full guard runs against the old generation after this own rename.
  // The owner file is unchanged; only the moved directory's ctime may differ.
  const afterStat = fs.fstatSync(guard.directory.fd, { bigint: true })
  if (!afterStat.isDirectory() ||
      ['dev', 'ino', 'mode', 'uid', 'gid', 'size', 'mtimeNs', 'nlink'].some(key => afterStat[key] !== beforeStat[key]) ||
      fullIdentity(fs.lstatSync(childPath(released, guard.token), { bigint: true })) !== fullIdentity(afterStat) ||
      fs.readlinkSync(fdPath(guard.directory.fd)) !== newPath || ctx.scope.exists(guard.cowork, '.session-lock')) unknown('guard rename directory afterstate')
  ctx.scope.unchanged(guard.owner)
  if (fs.readlinkSync(fdPath(guard.owner.fd)) !== newOwnerPath ||
      !readHeldFile(guard.owner.fd, guard.owner.raw.length).equals(guard.owner.raw) ||
      fullIdentity(fs.fstatSync(guard.owner.fd, { bigint: true })) !== guard.owner.ns ||
      fullIdentity(fs.lstatSync(childPath(guard.directory, 'owner'), { bigint: true })) !== guard.owner.ns) unknown('guard rename owner afterstate')
  const next = preparationNamespaceSnapshot(entry, guard.directory)
  if (next.generation !== fullIdentity(afterStat) || !equal(next.names, before.names)) unknown('guard rename namespace afterstate')
  advancePreparationNamespace(entry, guard.cowork, '.session-lock', false)
  advancePreparationNamespace(entry, released, guard.token, true, fs.fstatSync(guard.directory.fd))
  const sourceAfter = entry.namespaces.get(guard.cowork.path), targetAfter = entry.namespaces.get(released.path)
  if (sourceAfter.previous !== sourceParent || targetAfter.previous !== targetParent) unknown('guard rename parent chain')
  guard.owner.ref = freeze({ ...ownerRef, path: newOwnerPath })
  if (directoryOwn) { ctx.scope.createdDirs.delete(oldPath); ctx.scope.createdDirs.set(newPath, directoryOwn) }
  if (ownerOwn) { entry.creatingFiles.delete(oldOwnerPath); entry.creatingFiles.set(newOwnerPath, ownerOwn) }
  next.previous = previous
  next.operation = { kind: 'preparation-guard-rename', from: oldPath, to: newPath, before: beforeStat, after: afterStat,
    directoryOwn, owner: { from: oldOwnerPath, to: newOwnerPath, fd: guard.owner.fd, ns: guard.owner.ns, raw: guard.owner.raw,
      ref: ownerRef, snapshot: guard.owner, own: ownerOwn },
    sourceParent: { before: sourceParent, after: sourceAfter }, targetParent: { before: targetParent, after: targetAfter } }
  entry.namespaces.delete(oldPath); entry.namespaces.set(newPath, next)
  guard.released = true
  ctx.guard(); fs.fsyncSync(guard.cowork.fd)
  ctx.guard(); fs.fsyncSync(released.fd)
  ctx.scope.unchanged(guard.owner); ctx.guard()
}
function freshPreparation(entry) {
  preparation(entry.root, entry.handle, entry.permit)
  const ctx = entry.ctx
  checkPreparationInputFacts(entry)
  if (entry.readPins) for (const pin of entry.readPins.values()) refreshPreparationReadPin(entry, pin)
  if (entry.privateReadPins) for (const pin of entry.privateReadPins.values()) refreshPreparationReadPin(entry, pin)
  if (entry.intentRetired) {
    if (ctx.scope.exists(entry.baseDir, 'intent.json') ||
        entry.intentRetired.ns !== fullIdentity(fs.fstatSync(entry.intent.snapshot.fd, { bigint: true }))) unknown('retired preparation intent drift')
  } else ctx.scope.unchanged(entry.intent.snapshot)
  if (!readHeldFile(entry.intent.snapshot.fd, entry.intent.snapshot.stat.size).equals(entry.intent.snapshot.raw)) unknown('held intent bytes')
  if (entry.appending) stableFiles(ctx, entry.history); else stableHistory(ctx, entry.history)
  pointerMatches(readPointer(ctx, entry.baseDir), entry.history)
  for (const snapshot of entry.sources.values()) ctx.scope.unchanged(snapshot)
  for (const snapshot of entry.outputs) ctx.scope.unchanged(snapshot)
  if (entry.episodeGuard) checkPreparationGuard(entry)
}
function preparationNamespaceSnapshot(entry, dir) {
  const scope = entry.ctx.scope
  scope.verifyDir(dir)
  const before = fullIdentity(fs.fstatSync(dir.fd, { bigint: true })), names = scope.list(dir)
  if (before !== fullIdentity(fs.fstatSync(dir.fd, { bigint: true })) ||
      !equal(names, scope.list(dir))) unknown('preparation namespace changed during read')
  scope.verifyDir(dir)
  return { dir, generation: before, names }
}
function trackPreparationNamespace(entry, dir) {
  entry.namespaces ??= new Map()
  if (!entry.namespaces.has(dir.path)) entry.namespaces.set(dir.path, preparationNamespaceSnapshot(entry, dir))
}
function advancePreparationNamespace(entry, dir, name, added, ownStat = null) {
  const old = entry.namespaces?.get(dir.path)
  if (!old) return
  const expected = new Set(old.names)
  if (added ? expected.has(name) : !expected.has(name)) unknown('own namespace operation shape')
  if (added) {
    const named = fs.lstatSync(childPath(dir, name))
    if (!ownStat || named.dev !== ownStat.dev || named.ino !== ownStat.ino || named.mode !== ownStat.mode) unknown('own namespace new inode')
    expected.add(name)
  } else {
    if (entry.ctx.scope.exists(dir, name)) unknown('own namespace removal readback')
    expected.delete(name)
  }
  const next = preparationNamespaceSnapshot(entry, dir)
  if (!equal(next.names, [...expected].sort())) unknown('foreign namespace mutation during own effect')
  next.previous = old
  next.operation = { name, added, own: added ? guardIdentity(ownStat) : null }
  entry.namespaces.set(dir.path, next)
}
function checkPreparationInputFacts(entry) {
  for (const expected of entry.namespaces?.values() ?? []) {
    const current = preparationNamespaceSnapshot(entry, expected.dir)
    if (current.generation !== expected.generation || !equal(current.names, expected.names)) unknown('preparation namespace generation drift')
  }
  for (const pin of Object.values(entry.preparationFacts ?? {})) refreshPreparationReadPin(entry, pin)
  if (entry.industryMapCapture?.active) assertNativeIndustryMapSnapshot({
    snapshotHandle: entry.industryMapCapture.snapshot_handle, binding: entry.industryMapBinding })
}
function capturePreparationIndustryMap(entry) {
  const episode = `ep${entry.history.request.episode}`, ctx = entry.ctx
  const cowork = ctx.scope.dir(path.join(ctx.root, episode, 'cowork'))
  entry.creatingFiles ??= new Map(); entry.readPaths = new Set([
    `${episode}/cowork/industry-map-consumed.json`, `${episode}/cowork/brief.research.json`, `${episode}/cowork/source-freeze.json`])
  entry.readPins = new Map()
  for (const relative of entry.readPaths) entry.readPins.set(relative, pinPreparationReadPath(entry, relative))
  entry.preparationFacts = { marker: entry.readPins.get(`${episode}/cowork/industry-map-consumed.json`),
    research_brief: entry.readPins.get(`${episode}/cowork/brief.research.json`), source_freeze: entry.readPins.get(`${episode}/cowork/source-freeze.json`) }
  trackPreparationNamespace(entry, cowork)
  ctx.scope.preparation = entry; ctx.preparationEntry = entry
  ctx.checks.push(() => checkPreparationInputFacts(entry))
  const contract = { episode: entry.history.request.episode, episodeArg: episode,
    slotType: entry.history.request.slot_type, registry: { air_date: entry.history.request.air_date } }
  const captured = captureNativeIndustryMapBinding({ podcastDir: ctx.root, contract })
  if (!hasExactKeys(captured, ['binding', 'snapshot_handle'])) unknown('industry map capture shape')
  entry.industryMapCapture = { snapshot_handle: captured.snapshot_handle, active: captured.snapshot_handle !== null }
  entry.industryMapBinding = captured.binding === null ? null : copy(captured.binding)
  ctx.guard()
  if (captured.snapshot_handle !== null) {
    const observations = {}
    for (const [role, pin] of Object.entries(entry.preparationFacts)) observations[role] = {
      parent_fd: cowork.fd, file_fd: pin.snapshot?.fd ?? null }
    handoffNativeIndustryMapPreparation({ snapshotHandle: captured.snapshot_handle, observations })
    ctx.guard()
  } else if (captured.binding !== null) unknown('industry map binding without held capture')
}
function pinPreparationReadPath(entry, relative) {
  if (!entry.readPaths.has(relative) && !entry.privateReadPaths?.has(relative)) unknown('unlisted preparation read')
  const ctx = entry.ctx, parts = safeRelative(relative).split('/')
  let dir = ctx.rootDir
  for (let index = 0; index < parts.length; index++) {
    const name = parts[index]
    if (!ctx.scope.exists(dir, name)) return { path: relative, absent: { dir, parts: parts.slice(index) } }
    if (index < parts.length - 1) dir = ctx.scope.dir(path.join(dir.path, name))
    else return { path: relative, snapshot: entry.sources.get(relative) ?? ctx.scope.read(dir, name, { keep: true }) }
  }
  unknown('empty preparation read')
}
function refreshPreparationReadPin(entry, pin) {
  const ctx = entry.ctx
  if (pin.snapshot) { ctx.scope.unchanged(pin.snapshot); return }
  let { dir, parts } = pin.absent
  for (let index = 0; index < parts.length; index++) {
    const name = parts[index], absolute = path.join(dir.path, name)
    if (!ctx.scope.exists(dir, name)) { pin.absent = { dir, parts: parts.slice(index) }; pin.pending = null; return }
    const named = fs.lstatSync(childPath(dir, name))
    if (index < parts.length - 1) {
      const created = ctx.scope.createdDirs.get(absolute)
      if (!created || !named.isDirectory() || named.isSymbolicLink() || named.dev !== created.dev || named.ino !== created.ino) unknown('foreign preparation ancestor appeared')
      dir = ctx.scope.dir(absolute)
    } else {
      const own = entry.creatingFiles.get(absolute)
      if (!own || !regular(named) || named.dev !== own.stat.dev || named.ino !== own.stat.ino ||
          named.mode !== own.stat.mode || named.uid !== own.stat.uid || named.gid !== own.stat.gid ||
          !regular(fs.fstatSync(own.fd)) || fs.fstatSync(own.fd).dev !== own.stat.dev || fs.fstatSync(own.fd).ino !== own.stat.ino) unknown('foreign preparation leaf appeared')
      if (own.snapshot) { ctx.scope.unchanged(own.snapshot); pin.snapshot = own.snapshot; pin.pending = null }
      else pin.pending = own
      return
    }
  }
}
function initializePreparationReadView(entry) {
  const episode = `ep${entry.history.request.episode}`, methods = new Set(boundMethodRolesFor(episode))
  entry.readPaths = new Set(entry.brief.required_inputs.map(item => item.path))
  for (const relative of [`${episode}/cowork/brief.research.json`, `${episode}/cowork/source-freeze.json`, `${episode}/cowork/method-snapshots/manifest.json`,
    ...entry.brief.required_inputs.filter(item => methods.has(item.role)).map(item => `${episode}/cowork/method-snapshots/${item.sha256}.bin`)]) entry.readPaths.add(relative)
  const previous = entry.readPins
  entry.readPins = new Map()
  for (const relative of [...entry.readPaths].sort(compareText)) entry.readPins.set(relative, previous.get(relative) ?? pinPreparationReadPath(entry, relative))
  initializePreparationIndustryMap(entry)
}
function initializePreparationIndustryMap(entry) {
  const episode = `ep${entry.history.request.episode}`, date = entry.history.request.air_date
  const binding = entry.industryMapBinding
  if (binding === null) return
  const receiptInput = entry.brief.required_inputs.find(item => item.role === 'industry_map_freeze_receipt')
  if (!receiptInput) unknown('industry map receipt absent from actual brief')
  const receiptSnapshot = entry.sources.get(receiptInput.path)
  if (!receiptSnapshot) unknown('industry map receipt not held')
  const packetPath = `${episode}/cowork/industry-map-packet.json`
  const markerPath = `${episode}/cowork/industry-map-consumed.json`
  entry.privateReadPaths = new Set([markerPath, packetPath, `${episode}/cowork/brief.writing.json`])
  entry.privateReadPins = new Map()
  for (const relative of entry.privateReadPaths) {
    if (!entry.readPins.has(relative)) entry.privateReadPins.set(relative,
      relative === markerPath ? entry.preparationFacts.marker : pinPreparationReadPath(entry, relative))
  }
  const pinFor = relative => entry.readPins.get(relative) ?? entry.privateReadPins.get(relative)
  if (!entry.industryMapCapture?.active || binding.episode !== episode || binding.marketTradeDate !== date ||
      binding.packetPath !== packetPath || binding.receiptPath !== receiptInput.path || binding.receiptSha256 !== sha(receiptSnapshot.raw)) unknown('industry map held cap and source mismatch')
  if (binding.state === 'ready') {
    const packetInput = entry.brief.required_inputs.find(item => item.role === 'industry_map_packet')
    const snapshot = entry.sources.get(packetPath)
    if (!packetInput || packetInput.path !== packetPath || !snapshot || sha(snapshot.raw) !== binding.packetSha256) unknown('industry map held packet mismatch')
  } else if (binding.state !== 'deferred' || binding.packetSha256 !== null || pinFor(packetPath).snapshot) unknown('industry map held deferral mismatch')
  const marker = pinFor(markerPath).snapshot, expectedMarker = { schema: 'imap.consumed/v1', ...binding }
  if (marker && !equal(parse(marker), expectedMarker)) unknown('industry map consumed marker drift')
  const briefs = [pinFor(`${episode}/cowork/brief.research.json`).snapshot, pinFor(`${episode}/cowork/brief.writing.json`).snapshot]
  if (!marker && briefs.some(Boolean)) unknown('industry map consumed marker missing')
  for (const snapshot of briefs.filter(Boolean)) if (!equal(parse(snapshot).industry_map, binding)) unknown('industry map existing brief edition drift')
  const freezeSnapshot = pinFor(`${episode}/cowork/source-freeze.json`).snapshot
  if (freezeSnapshot && briefs[0]) {
    const refs = parse(briefs[0]).required_inputs.filter(item => ['industry_map_packet', 'industry_map_freeze_receipt'].includes(item.role))
    if (!equal(parse(freezeSnapshot).input_refs, refs)) unknown('industry map existing source freeze drift')
  }
  if (!equal(entry.brief.industry_map, binding)) unknown('industry map proposed brief differs from held proof')
  entry.industryMapBinding = copy(binding); entry.industryMapMarker = { path: markerPath, bytes: jsonBytes(expectedMarker) }
}
function writePreparationResearchBrief(entry, bytes) {
  const ctx = entry.ctx, relative = `ep${entry.history.request.episode}/cowork/brief.research.json`
  if (entry.industryMapBinding === null) return writePreparationBytes(entry, path.join(ctx.root, relative), bytes)
  const directory = ctx.scope.dir(path.join(ctx.root, 'data/industry-map'), { create: true, guard: ctx.guard })
  trackPreparationNamespace(entry, directory)
  ctx.guard()
  if (ctx.scope.exists(directory, '.import-lock')) fail('NATIVE_WRITER_ADMISSION_BLOCKED', 'industry map importer occupied')
  ctx.guard(); fs.mkdirSync(childPath(directory, '.import-lock'), { mode: 0o700 })
  ctx.scope.createdDirs.set(path.join(directory.path, '.import-lock'), fs.lstatSync(childPath(directory, '.import-lock')))
  advancePreparationNamespace(entry, directory, '.import-lock', true, fs.lstatSync(childPath(directory, '.import-lock')))
  const lock = ctx.scope.dir(path.join(directory.path, '.import-lock'))
  ctx.guard(); fs.fsyncSync(directory.fd)
  // No catch/finally mutation after a SourceCritical: a failed own transaction
  // retains the importer lock and all evidence instead of releasing authority.
  const marker = writePreparationBytes(entry, path.join(ctx.root, entry.industryMapMarker.path), entry.industryMapMarker.bytes)
  entry.sources.set(entry.industryMapMarker.path, marker.snapshot)
  const made = writePreparationBytes(entry, path.join(ctx.root, relative), bytes)
  ctx.guard(); exactNames(ctx.scope.list(lock), [])
  ctx.guard(); fs.rmdirSync(childPath(directory, '.import-lock'))
  ctx.scope.dirs.delete(lock.path)
  advancePreparationNamespace(entry, directory, '.import-lock', false)
  ctx.guard(); fs.fsyncSync(directory.fd)
  ctx.guard(); return made
}
function preparationReadView(entry) {
  const files = []
  for (const pin of entry.readPins.values()) {
    refreshPreparationReadPin(entry, pin)
    if (pin.pending) unknown('preparation read while own leaf incomplete')
    const snapshot = pin.snapshot
    if (snapshot && !readHeldFile(snapshot.fd, snapshot.raw.length).equals(snapshot.raw)) unknown('preparation view held bytes')
    files.push(Object.freeze({ path: pin.path, bytes: snapshot ? Buffer.from(snapshot.raw) : null }))
  }
  return Object.freeze({ files: Object.freeze(files), industry_map: entry.industryMapBinding === null ? null : copy(entry.industryMapBinding) })
}
function notePreparationIntentRetired(entry) {
  const snapshot = entry.intent.snapshot, stat = fs.fstatSync(snapshot.fd)
  if (entry.intentRetired || stat.nlink !== 0 ||
      ['dev', 'ino', 'mode', 'uid', 'gid', 'size', 'mtimeMs'].some(key => stat[key] !== snapshot.stat[key])) unknown('own intent unlink identity')
  entry.intentRetired = { ns: fullIdentity(fs.fstatSync(snapshot.fd, { bigint: true })) }
}
function writePreparationBytes(entry, absolute, bytes, guardOwner = null) {
  const ctx = entry.ctx
  let body = guardOwner ? null : Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes)
  freshPreparation(entry)
  const dir = ctx.scope.dir(path.dirname(absolute), { create: true, guard: ctx.guard }), name = path.basename(absolute)
  trackPreparationNamespace(entry, dir)
  const existing = ctx.scope.read(dir, name, { optional: true, keep: true })
  if (existing) {
    if (guardOwner) unknown('native guard owner already exists')
    if (!existing.raw.equals(body)) unknown('preparation leaf conflict')
    return { changed: false, snapshot: existing }
  }
  let fd, primary
  try {
    ctx.guard(); fd = fs.openSync(childPath(dir, name), fs.constants.O_RDWR | fs.constants.O_CREAT | fs.constants.O_EXCL | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK, 0o600)
    const created = fs.fstatSync(fd)
    if (!regular(created) || fs.readlinkSync(fdPath(fd)) !== absolute) unknown('created preparation file')
    const own = { fd, stat: created, snapshot: null }
    entry.creatingFiles?.set(absolute, own)
    advancePreparationNamespace(entry, dir, name, true, created)
    if (guardOwner) {
      if (absolute !== path.join(guardOwner.directory.path, 'owner') || guardOwner.directory.parent !== guardOwner.cowork ||
          guardOwner.directory.name !== '.session-lock') unknown('native guard owner target')
      body = jsonBytes({ schema: 'podcast-native-preparation-guard/v1', writer_ref: entry.writerRef,
        intent_ref: entry.intent.snapshot.ref, token: guardOwner.token, owner_identity: guardIdentity(created),
        directory_identity: guardIdentity(guardOwner.directory), parent_identity: guardIdentity(guardOwner.cowork),
        intent_identity: guardIdentity(entry.intent.snapshot.stat) })
    }
    ctx.guard(); fs.writeFileSync(fd, body)
    ctx.guard(); fs.fsyncSync(fd)
    ctx.guard(); fs.fsyncSync(dir.fd)
    const written = fs.fstatSync(fd), generation = fullIdentity(fs.fstatSync(fd, { bigint: true }))
    if (!regular(written) || written.dev !== created.dev || written.ino !== created.ino || written.size !== body.length) unknown('preparation write identity')
    ctx.guard(); const raw = readHeldFile(fd, written.size)
    const after = fs.fstatSync(fd), named = fs.lstatSync(childPath(dir, name))
    if (!regular(after) || !regular(named) || !sameIdentity(written, after) || !sameIdentity(after, named) ||
        generation !== fullIdentity(fs.fstatSync(fd, { bigint: true })) || generation !== fullIdentity(fs.lstatSync(childPath(dir, name), { bigint: true })) || !raw.equals(body)) unknown('preparation same-fd readback')
    ctx.guard()
    const snapshot = { dir, name, stat: after, ns: generation, raw, fd,
      ref: freeze({ path: absolute, bytes: raw.length, sha256: sha(raw) }) }
    own.snapshot = snapshot
    ctx.scope.resources.push(fd); fd = undefined; entry.outputs.push(snapshot)
    return { changed: true, snapshot }
  } catch (error) { primary = error; throw error }
  finally { if (fd !== undefined) closeFd(fd, primary) }
}
function captureSource(entry, relative, expected) {
  if (entry.sources.has(relative)) {
    const old = entry.sources.get(relative); entry.ctx.scope.unchanged(old)
    if (expected && (old.raw.length !== expected.bytes || sha(old.raw) !== expected.sha256)) unknown('source receipt conflict')
    return old
  }
  const snapshot = heldSource(entry.ctx, relative)
  if (expected && (snapshot.raw.length !== expected.bytes || sha(snapshot.raw) !== expected.sha256)) unknown('source receipt drift')
  entry.sources.set(relative, snapshot); return snapshot
}

export function beginNativeResearchPreparation(input) {
  try {
    const args = options(input, ['podcastDir', 'writerRef', 'outputRoot', 'permit'], ['podcastDir', 'writerRef', 'outputRoot', 'permit'], 'NATIVE_WRITER_PREPARATION_INVALID')
    const root = assertRoot(args.podcastDir), writerRef = ownWire(args.writerRef, REF_KEYS, validateRef, 'NATIVE_WRITER_REF_INVALID'), held = checkPermit(root, args.permit)
    return inContext(root, args.permit, ctx => {
      const baseDir = journal(ctx); if (!baseDir) unknown('missing journal')
      const history = loadHistory(ctx, writerRef.request_id, writerRef), pending = readIntent(ctx, baseDir)
      const output = outputDirectory(ctx, args.outputRoot)
      let recovered = null
      if (history.record.state !== 'PREPARING') {
        if (history.record.state !== 'SOURCE_FROZEN' || !pending || pending.value.operation !== 'prepare-research') unknown('preparation state')
        if (pending.value.preparation.output_root !== output.path) fail('NATIVE_WRITER_PREPARATION_INVALID')
        recovered = packetSnapshot(ctx, history, history.record.phase_ref, pending.value.observed_at)
        if (!equal(pending.value.writer_ref, writerRef) || !equal(pending.value.previous_record_ref, history.records[0].snapshot.ref) ||
            history.record.observed_at !== pending.value.observed_at) unknown('complete preparation recovery')
      } else {
        if (pending) unknown('partial preparation intent')
        pointerMatches(readPointer(ctx, baseDir), history); admission(ctx, history.request)
      }
      const handle = Object.freeze({}), entry = { active: true, handle, root, writerRef: copy(writerRef), outputRoot: output.path,
        ctx, baseDir, history, permit: args.permit, generation: held.generation, pid: process.pid,
        observedAt: pending?.value.observed_at ?? timestamp(), intent: pending, sources: new Map(), outputs: [],
        creatingFiles: new Map(), namespaces: new Map(), readContext: null,
        materialized: recovered ? { phase_ref: copy(history.record.phase_ref), packet_ref: copy(history.record.packet_ref) } : null,
        recovery: Boolean(recovered), appending: false }
      ctx.checks.push(() => {
        if (entry.appending) stableFiles(ctx, entry.history); else stableHistory(ctx, entry.history)
        pointerMatches(readPointer(ctx, baseDir), entry.history)
      })
      capturePreparationIndustryMap(entry)
      if (!recovered) {
        entry.readContext = createNativeReadContext({ podcastDir: root, episodeArg: `ep${history.request.episode}`,
          assertFresh: ctx.guard, ownedFiles: entry.creatingFiles, ownedDirectories: ctx.scope.createdDirs, namespaces: entry.namespaces })
        ctx.readContext = entry.readContext
        const brief = buildNativeCoworkBrief({ context: entry.readContext, podcastDir: root, episodeArg: `ep${history.request.episode}`, phase: 'research' })
        ctx.guard()
        if (!equal(brief.industry_map ?? null, entry.industryMapBinding)) unknown('builder differs from original held industry map capture')
        entry.brief = brief; entry.briefBytes = jsonBytes(brief)
        for (const item of brief.required_inputs) captureSource(entry, item.path, item)
        initializePreparationReadView(entry)
        ctx.checks.push(() => { for (const snapshot of entry.sources.values()) ctx.scope.unchanged(snapshot) })
        const value = { schema: 'podcast-native-writer-intent/v4', operation: 'prepare-research', writer_ref: writerRef,
          request: history.request, observed_at: entry.observedAt, previous_record_ref: history.recordSnapshot.ref,
          preparation: { phase: 'research', output_root: output.path }, phase_ref: null, packet_ref: null, provider_ref: null, cancel: null }
        const snapshot = writeOnce(ctx, baseDir, 'intent.json', value, { keep: true })
        entry.intent = { snapshot, value: parse(snapshot) }
        ctx.scope.unchanged(snapshot)
        if (!equal(entry.intent.value, value)) unknown('durable preparation readback')
      } else {
        entry.packet = recovered; for (const snapshot of recovered.snapshots) entry.outputs.push(snapshot)
        ctx.checks.push(() => checkPacketSnapshot(ctx, recovered))
        recoverPreparationGuard(entry)
      }
      PREPARATIONS.set(handle, entry); held.handles.add(handle)
      ctx.checks.push(() => freshPreparation(entry)); ctx.retain(); ctx.guard()
      return Object.freeze({ preparation_handle: handle, observed_at: entry.observedAt, intent_ref: copy(entry.intent.snapshot.ref) })
    })
  } catch (error) { throw critical(error, 'NATIVE_WRITER_PREPARATION_INVALID') }
}

export async function materializeNativeResearchPreparation(input) {
  let entry, handle
  try {
    const args = options(input, ['podcastDir', 'preparationHandle', 'permit'], ['podcastDir', 'preparationHandle', 'permit'], 'NATIVE_WRITER_PREPARATION_INVALID')
    handle = args.preparationHandle; entry = preparation(assertRoot(args.podcastDir), handle, args.permit)
    const ctx = entry.ctx; ctx.guard()
    if (entry.materialized) return copy(entry.materialized)
    acquirePreparationGuard(entry)
    const episode = `ep${entry.history.request.episode}`
    const methodRoles = new Map()
    const mechanics = Object.freeze({
      assertFresh: () => { ctx.guard(); return preparationReadView(entry) },
      writeResearchBrief: bytes => {
        if (!Buffer.from(bytes).equals(entry.briefBytes)) unknown('original brief payload changed')
        const made = writePreparationResearchBrief(entry, entry.briefBytes)
        entry.sources.set(`${episode}/cowork/brief.research.json`, made.snapshot); return made.changed
      },
      ensureMethodDirectory: () => { ctx.guard(); ctx.scope.dir(path.join(ctx.root, episode, 'cowork/method-snapshots'), { create: true, guard: ctx.guard }); ctx.guard() },
      writeMethodSnapshot: input => {
        const args = fields(input, ['role', 'bytes'], ['role', 'bytes'], 'NATIVE_WRITER_PREPARATION_INVALID')
        const source = methodRoles.get(args.role)
        if (!source || !Buffer.from(args.bytes).equals(source.raw)) unknown('original method role/bytes')
        const relative = `${episode}/cowork/method-snapshots/${sha(source.raw)}.bin`
        const made = writePreparationBytes(entry, path.join(ctx.root, relative), source.raw); entry.sources.set(relative, made.snapshot)
      },
      writeMethodManifest: bytes => {
        let value
        try { value = parseNativeJson(Buffer.from(bytes), { code: 'NATIVE_WRITER_PACKET_INVALID' }) } catch (error) { throw critical(error, 'NATIVE_WRITER_PACKET_INVALID') }
        if (value.episode !== episode || value.brief_sha256 !== sha(entry.briefBytes) || !Array.isArray(value.inputs)) unknown('method manifest binding')
        const allowed = new Set(boundMethodRolesFor(episode))
        const expected = entry.brief.required_inputs.filter(item => allowed.has(item.role)).map(item => ({ role: item.role, source_path: item.path, sha256: item.sha256, bytes: item.bytes, snapshot_path: `${episode}/cowork/method-snapshots/${item.sha256}.bin` })).sort((a, b) => compareText(a.role, b.role))
        if (!equal(value.inputs, expected)) unknown('complete method role population')
        for (const item of value.inputs) { const source = methodRoles.get(item.role); if (!source || item.sha256 !== sha(source.raw) || item.bytes !== source.raw.length || item.source_path !== entry.brief.required_inputs.find(row => row.role === item.role).path || item.snapshot_path !== `${episode}/cowork/method-snapshots/${item.sha256}.bin`) unknown('method manifest member') }
        const relative = `${episode}/cowork/method-snapshots/manifest.json`, made = writePreparationBytes(entry, path.join(ctx.root, relative), Buffer.from(bytes)); entry.sources.set(relative, made.snapshot)
      },
      writeSourceFreeze: bytes => {
        const raw = Buffer.from(bytes); let value
        try { value = parseNativeJson(raw, { code: 'NATIVE_WRITER_PACKET_INVALID' }) } catch (error) { throw critical(error, 'NATIVE_WRITER_PACKET_INVALID') }
        if (value.schema_version !== 'podcast-source-freeze/v1' || value.episode !== episode || value.air_date !== entry.history.request.air_date || value.brief_research_sha256 !== sha(entry.briefBytes)) unknown('source freeze binding')
        const relative = `${episode}/cowork/source-freeze.json`, made = writePreparationBytes(entry, path.join(ctx.root, relative), raw); entry.sources.set(relative, made.snapshot)
      },
    })
    ctx.guard(); const built = buildNativeCoworkBrief({ context: entry.readContext, podcastDir: ctx.root, episodeArg: episode, phase: 'research' }); ctx.guard()
    if (!jsonBytes(built).equals(entry.briefBytes)) unknown('producer changed after begin')
    for (const item of built.required_inputs) methodRoles.set(item.role, captureSource(entry, item.path, item))
    writeCoworkBrief({ podcastDir: ctx.root, brief: built }, mechanics); ctx.guard()
    const checked = checkNativeCoworkBrief({ context: entry.readContext, podcastDir: ctx.root, episodeArg: episode, phase: 'research' }); ctx.guard()
    if (!checked.ok) unknown('original research checker rejected')
    const registry = parse(ctx.scope.read(ctx.rootDir, 'episode-registry.json', { keep: true }))
    const safeFile = (base, relative) => {
      if (base !== ctx.root) unknown('freeze source root')
      const snapshot = captureSource(entry, relative); ctx.scope.unchanged(snapshot); return fdPath(snapshot.fd)
    }
    freezeResearchSources({ root: ctx.root, episode, entry: registry.episodes[episode], windowId: 'NATIVE_P0', attempt: 1,
      sourceFreezeFile: path.join(ctx.root, episode, 'cowork/source-freeze.json'), safeFile,
      fingerprint: (base, relative) => { if (base !== ctx.root) unknown('fingerprint root'); return sha(captureSource(entry, relative).raw) }, record: () => {} }, mechanics)
    ctx.guard()
    const reference = relative => { const snapshot = captureSource(entry, relative); return { path: relative, bytes: snapshot.raw.length, sha256: sha(snapshot.raw) } }
    const methodRef = reference(`${episode}/cowork/method-snapshots/manifest.json`)
    const methods = parseNativeJson(entry.sources.get(methodRef.path).raw, { code: 'NATIVE_WRITER_PACKET_INVALID' })
    const sources = built.required_inputs.map(({ role, path, bytes, sha256, producer_lane }) => ({ role, path, bytes, sha256, producer_lane })).sort((a, b) => compareText(a.role, b.role))
    const manifest = { schema: 'podcast-native-phase-packet/v1', phase: 'research', owner_ref: entry.writerRef,
      core: { episode, air_date: entry.history.request.air_date, slot_type: entry.history.request.slot_type, mode: entry.history.request.mode,
        observed_at: entry.observedAt, research_brief: reference(`${episode}/cowork/brief.research.json`), writing_brief: null,
        source_freeze: reference(`${episode}/cowork/source-freeze.json`), method_manifest: methodRef, method_inputs: methods.inputs, sources, research_stage: [] }, parent_phase_receipt_ref: null }
    const packetId = digest(manifest), packetRoot = path.join(entry.outputRoot, packetId)
    const wanted = new Map()
    for (const item of [manifest.core.research_brief, manifest.core.source_freeze, methodRef, ...methods.inputs.map(row => ({ path: row.snapshot_path, bytes: row.bytes, sha256: row.sha256 })), ...sources]) {
      const value = { path: item.path, bytes: item.bytes, sha256: item.sha256 }
      if (wanted.has(item.path) && !equal(wanted.get(item.path), value)) unknown('conflicting packet role')
      wanted.set(item.path, value)
    }
    for (const item of [...wanted.values()].sort((a, b) => compareText(a.path, b.path))) {
      const source = captureSource(entry, item.path, item)
      writePreparationBytes(entry, path.join(packetRoot, 'files', item.path), source.raw)
    }
    const manifestBytes = jsonBytes(manifest), manifestPath = path.join(packetRoot, 'manifest.json')
    const publication = writePreparationBytes(entry, manifestPath, manifestBytes)
    const packetRef = freeze({ packet_id: packetId, manifest_ref: copy(publication.snapshot.ref) })
    const phaseRef = freeze({ schema: 'podcast-native-phase-ref/v1', owner_id: entry.writerRef.owner_id,
      request_sha256: entry.writerRef.request_sha256, phase: 'research', packet_ref: packetRef, parent_phase_receipt_ref: null })
    entry.packet = packetSnapshot(ctx, entry.history, phaseRef, entry.observedAt)
    entry.materialized = { phase_ref: phaseRef, packet_ref: packetRef }
    ctx.guard(); return copy(entry.materialized)
  } catch (error) { const primary = critical(error, 'NATIVE_WRITER_PREPARATION_INVALID'); if (entry) invalidatePreparation(handle, primary); throw primary }
}

export async function freezeNativeResearchPacket(input) {
  let entry, handle
  try {
    const args = options(input, ['podcastDir', 'writerRef', 'phaseRef', 'preparationHandle', 'permit'], ['podcastDir', 'writerRef', 'phaseRef', 'preparationHandle', 'permit'], 'NATIVE_WRITER_PREPARATION_INVALID')
    handle = args.preparationHandle; entry = preparation(assertRoot(args.podcastDir), handle, args.permit)
    if (!entry.materialized || !equal(entry.writerRef, args.writerRef) || !equal(entry.materialized.phase_ref, args.phaseRef)) fail('NATIVE_WRITER_PREPARATION_INVALID')
    const ctx = entry.ctx; ctx.guard()
    const packet = packetSnapshot(ctx, entry.history, args.phaseRef, entry.observedAt); checkPacketSnapshot(ctx, packet)
    ctx.checks.push(() => checkPacketSnapshot(ctx, packet))
    let after = entry.history
    if (!entry.recovery) {
      entry.appending = true
      const completed = transition(ctx, entry.baseDir, entry.history, 'prepare-research', 'SOURCE_FROZEN', {
        phase_ref: args.phaseRef, packet_ref: args.phaseRef.packet_ref, provider_ref: null }, null, entry.intent)
      after = completed.history; entry.history = after; entry.appending = false
    }
    // Keep every source and the original episode guard fresh through full
    // after-state acceptance and the exact own intent unlink. Only that known
    // unlink calibrates the held intent's nlink/ctime for guard release.
    finishPhase(ctx, entry.baseDir, after, entry.intent, entry)
    releasePreparationGuard(entry)
    ctx.guard()
    const result = freeze({ status: 'NATIVE_RESEARCH_SOURCE_FROZEN', writer_ref: copy(entry.writerRef), phase_ref: copy(after.record.phase_ref), packet_ref: copy(after.record.packet_ref), observed_at: after.record.observed_at })
    invalidatePreparation(handle); return result
  } catch (error) { const primary = critical(error, 'NATIVE_WRITER_PREPARATION_INVALID'); if (entry) invalidatePreparation(handle, primary); throw primary }
}

async function advanceWriter(input, start) {
  const required = start ? ['podcastDir', 'writerRef', 'packetRef', 'providerRef'] : ['podcastDir', 'writerRef', 'packetRef']
  const args = options(input, required, required, start ? 'NATIVE_WRITER_PROVIDER_INVALID' : 'NATIVE_WRITER_PACKET_INVALID')
  const root = assertRoot(args.podcastDir), writerRef = ownWire(args.writerRef, REF_KEYS, validateRef, 'NATIVE_WRITER_REF_INVALID')
  const packetRef = ownWire(args.packetRef, PACKET_REF_KEYS, validatePacketRef, 'NATIVE_WRITER_PACKET_INVALID')
  const providerRef = start ? ownWire(args.providerRef, PROVIDER_REF_KEYS, validateProviderRef, 'NATIVE_WRITER_PROVIDER_INVALID') : null
  return withNativeWriterMutex({ podcastDir: root }, permit => inContext(root, permit, ctx => {
    const baseDir = journal(ctx); if (!baseDir) unknown('missing journal')
    let history = loadHistory(ctx, writerRef.request_id, writerRef)
    if (!equal(history.record.packet_ref, packetRef)) fail('NATIVE_WRITER_PACKET_CONFLICT')
    const source = history.records.find(row => row.value.state === 'SOURCE_FROZEN'); if (!source) unknown('research not frozen')
    const packet = packetSnapshot(ctx, history, history.record.phase_ref, source.value.observed_at)
    ctx.checks.push(() => checkPacketSnapshot(ctx, packet))
    const pending = readIntent(ctx, baseDir), operation = start ? 'start-research' : 'grant-research'
    if (history.record.state !== 'SOURCE_FROZEN') assertPreparationGuardAbsent(ctx, history)
    if (pending) {
      const finalState = start ? 'STARTED' : 'GRANTED'
      if (history.record.state !== finalState || pending.value.operation !== operation || start && !equal(history.record.provider_ref, providerRef)) unknown('partial transition')
      finishPhase(ctx, baseDir, history, pending)
    }
    if (!start && ['GRANTED', 'STARTED'].includes(history.record.state)) return freeze({ status: 'WRITER_REUSED', writer_ref: copy(writerRef), packet_ref: copy(packetRef), observed_at: history.records.find(row => row.value.state === 'GRANTED').value.observed_at })
    if (start && history.record.state === 'STARTED') {
      if (!equal(history.record.provider_ref, providerRef)) fail('NATIVE_WRITER_PROVIDER_CONFLICT')
      return freeze({ status: 'WRITER_REUSED', writer_ref: copy(writerRef), observed_at: history.record.observed_at })
    }
    admission(ctx, history.request); pointerMatches(readPointer(ctx, baseDir), history)
    if (history.record.state !== (start ? 'GRANTED' : 'SOURCE_FROZEN') || readIntent(ctx, baseDir)) unknown('transition prestate')
    cleanupRetiredPreparationGuard(ctx, baseDir, history, packet)
    ctx.checks.push(() => assertPreparationGuardAbsent(ctx, history))
    const done = transition(ctx, baseDir, history, operation, start ? 'STARTED' : 'GRANTED', {
      phase_ref: history.record.phase_ref, packet_ref: packetRef, provider_ref: providerRef })
    finishPhase(ctx, baseDir, done.history, done.intent)
    return start ? freeze({ status: 'WRITER_STARTED', writer_ref: copy(writerRef), observed_at: done.history.record.observed_at })
      : freeze({ status: 'WRITER_GRANTED', writer_ref: copy(writerRef), packet_ref: copy(packetRef), observed_at: done.history.record.observed_at })
  }))
}
export async function grantNativeWriter(input) { try { return await advanceWriter(input, false) } catch (error) { throw critical(error, 'NATIVE_WRITER_PACKET_INVALID') } }
export async function startNativeWriter(input) { try { return await advanceWriter(input, true) } catch (error) { throw critical(error, 'NATIVE_WRITER_PROVIDER_INVALID') } }

END FULL

BEGIN FULL podcast/tools/lib/industry-map-binding.mjs bytes=24666 sha256=c7ab8d4ec3948f1e647a5d7226c6b732eabb968cb96ac771a5747bcd88386fe9
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { createRequire } from 'node:module'
// Keep historical/Friday portable consumers independent of IMAP schema/Ajv.
// Node 24 require(esm) preserves the synchronous checker API; load only on use.
const require = createRequire(import.meta.url)
const helper = name => (...args) => require('../prepare-industry-map.mjs')[name](...args)
const contained = helper('contained'), read = helper('read'), write = helper('write')
const validPacket = helper('validPacket'), dateLabel = helper('dateLabel')
const protectEpisode = helper('protectEpisode'), withIndustryMapLock = helper('withIndustryMapLock')

const hash = bytes => createHash('sha256').update(bytes).digest('hex')
const json = value => Buffer.from(`${JSON.stringify(value, null, 2)}\n`)
const present = (root, relative) => Boolean(fs.lstatSync(contained(root, relative), { throwIfNoEntry: false }))
const fail = reason => { throw Error(`IMAP_BINDING_${reason}`) }

const descriptorPath = descriptor => `/proc/self/fd/${descriptor}`
const generation = stat => [stat.dev, stat.ino, stat.mode, stat.uid, stat.gid,
  stat.size, stat.nlink, stat.mtimeNs, stat.ctimeNs].map(String).join(':')
const regular = stat => stat.isFile() && stat.nlink === 1n
const directoryIdentity = stat => [stat.dev, stat.ino, stat.mode, stat.uid, stat.gid].map(String).join(':')

// Private to the fixed IMAP resolver. Descriptors and namespace observations
// remain held until the complete business result has been verified.
class BindingReadScope {
  constructor() {
    this.descriptors = []; this.directories = new Map(); this.files = new Map()
    this.absent = []; this.listings = []
    this.transferredFiles = new Set(); this.transferredNamespaces = new Set()
  }
  open(podcastDir) {
    if (process.platform !== 'linux' || !fs.constants.O_NOFOLLOW || !fs.constants.O_NONBLOCK || !fs.constants.O_DIRECTORY) fail('READ_SCOPE_UNSUPPORTED')
    this.root = path.resolve(podcastDir)
    let parent = null
    for (const name of ['/', ...this.root.split('/').filter(Boolean)]) {
      const absolute = parent ? path.join(parent.path, name) : '/'
      const named = parent ? `${descriptorPath(parent.fd)}/${name}` : '/'
      const before = fs.lstatSync(named, { bigint: true })
      if (!before.isDirectory() || before.isSymbolicLink()) fail('READ_SCOPE_PARENT')
      const fd = fs.openSync(named, fs.constants.O_RDONLY | fs.constants.O_DIRECTORY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK)
      this.descriptors.push(fd)
      const held = fs.fstatSync(fd, { bigint: true }), after = fs.lstatSync(named, { bigint: true })
      if (!held.isDirectory() || generation(before) !== generation(held) || generation(held) !== generation(after)
        || fs.readlinkSync(descriptorPath(fd)) !== absolute) fail('READ_SCOPE_PARENT_DRIFT')
      parent = { fd, path: absolute, named, stat: held }
      this.directories.set(absolute, parent)
    }
    this.rootDirectory = parent
  }
  parts(relative) {
    if (typeof relative !== 'string' || !relative || path.isAbsolute(relative)
      || relative.includes('\\') || relative.includes('\0') || relative.split('/').some(part => !part || part === '.' || part === '..')) fail('PATH_ESCAPE')
    return relative.split('/')
  }
  named(dir, name) { return `${descriptorPath(dir.fd)}/${name}` }
  stat(dir, name) {
    this.checkDirectory(dir)
    const namespace = generation(fs.fstatSync(dir.fd, { bigint: true }))
    try { return fs.lstatSync(this.named(dir, name), { bigint: true }) }
    catch (error) {
      if (error.code !== 'ENOENT') throw error
      if (namespace !== generation(fs.fstatSync(dir.fd, { bigint: true }))) fail('READ_SCOPE_NAMESPACE_DRIFT')
      this.absent.push({ dir, name, namespace }); return null
    }
  }
  directory(parts) {
    let dir = this.rootDirectory
    for (const name of parts) {
      const absolute = path.join(dir.path, name), cached = this.directories.get(absolute)
      if (cached) { this.checkDirectory(cached); dir = cached; continue }
      const before = this.stat(dir, name)
      if (!before) return null
      if (!before.isDirectory() || before.isSymbolicLink()) fail('READ_SCOPE_PARENT')
      const named = this.named(dir, name)
      const fd = fs.openSync(named, fs.constants.O_RDONLY | fs.constants.O_DIRECTORY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK)
      this.descriptors.push(fd)
      const held = fs.fstatSync(fd, { bigint: true }), after = fs.lstatSync(named, { bigint: true })
      if (!held.isDirectory() || generation(before) !== generation(held) || generation(held) !== generation(after)
        || fs.readlinkSync(descriptorPath(fd)) !== absolute) fail('READ_SCOPE_PARENT_DRIFT')
      dir = { fd, path: absolute, named, stat: held }; this.directories.set(absolute, dir)
    }
    return dir
  }
  leaf(relative) {
    if (this.files.has(relative)) return this.files.get(relative)
    const parts = this.parts(relative), name = parts.pop(), dir = this.directory(parts)
    if (!dir) { this.files.set(relative, null); return null }
    const stat = this.stat(dir, name)
    if (!stat) { this.files.set(relative, null); return null }
    if (!regular(stat)) fail('READ_SCOPE_NOT_REGULAR')
    const file = { dir, name, stat, path: path.join(dir.path, name), fd: null, raw: null }
    this.files.set(relative, file); return file
  }
  present(relative) { return Boolean(this.leaf(relative)) }
  whole(fd, size) {
    if (size < 0n || size > BigInt(Number.MAX_SAFE_INTEGER)) fail('READ_SCOPE_SIZE')
    const bytes = Buffer.alloc(Number(size))
    let offset = 0
    while (offset < bytes.length) {
      const count = fs.readSync(fd, bytes, offset, bytes.length - offset, offset)
      if (count === 0) fail('READ_SCOPE_SHORT_READ')
      offset += count
    }
    if (fs.readSync(fd, Buffer.alloc(1), 0, 1, offset) !== 0) fail('READ_SCOPE_TRAILING_BYTES')
    return bytes
  }
  read(relative) {
    const file = this.leaf(relative)
    if (!file) return null
    if (file.fd === null) {
      this.checkFile(file)
      file.fd = fs.openSync(this.named(file.dir, file.name), fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK)
      this.descriptors.push(file.fd)
      this.checkFile(file)
      file.raw = this.whole(file.fd, file.stat.size)
    }
    this.checkFile(file)
    return Buffer.from(file.raw)
  }
  list(relative) {
    const dir = this.directory(this.parts(relative))
    if (!dir) { const error = Error(`ENOENT: ${relative}`); error.code = 'ENOENT'; throw error }
    this.checkDirectory(dir)
    const namespace = generation(fs.fstatSync(dir.fd, { bigint: true }))
    const names = fs.readdirSync(descriptorPath(dir.fd)).sort()
    this.checkDirectory(dir)
    const after = fs.readdirSync(descriptorPath(dir.fd)).sort()
    if (!isDeepStrictEqual(names, after) || namespace !== generation(fs.fstatSync(dir.fd, { bigint: true }))) fail('READ_SCOPE_NAMESPACE_DRIFT')
    this.listings.push({ dir, names, namespace }); return names
  }
  checkDirectory(dir) {
    const held = fs.fstatSync(dir.fd, { bigint: true }), named = fs.lstatSync(dir.named, { bigint: true })
    if (!held.isDirectory() || !named.isDirectory() || named.isSymbolicLink()
      || directoryIdentity(held) !== directoryIdentity(dir.stat) || directoryIdentity(named) !== directoryIdentity(dir.stat)
      || fs.readlinkSync(descriptorPath(dir.fd)) !== dir.path) fail('READ_SCOPE_PARENT_DRIFT')
  }
  checkFile(file) {
    this.checkDirectory(file.dir)
    const named = fs.lstatSync(this.named(file.dir, file.name), { bigint: true })
    if (!regular(named) || generation(named) !== generation(file.stat)) fail('READ_SCOPE_FILE_DRIFT')
    if (file.fd !== null) {
      const held = fs.fstatSync(file.fd, { bigint: true })
      if (!regular(held) || generation(held) !== generation(file.stat)
        || fs.readlinkSync(descriptorPath(file.fd)) !== file.path) fail('READ_SCOPE_FILE_DRIFT')
    }
  }
  verify() {
    for (const file of this.files.values()) if (file && !this.transferredFiles.has(file.path)) {
      this.checkFile(file)
      if (file.fd !== null && !this.whole(file.fd, file.stat.size).equals(file.raw)) fail('READ_SCOPE_BYTES_DRIFT')
      this.checkFile(file)
    }
    for (const { dir, name, namespace } of this.absent) {
      if (this.transferredFiles.has(path.join(dir.path, name))) continue
      this.checkDirectory(dir)
      try { fs.lstatSync(this.named(dir, name)); fail('READ_SCOPE_ABSENCE_DRIFT') }
      catch (error) { if (error.code !== 'ENOENT') throw error }
      if (!this.transferredNamespaces.has(dir.path)
        && namespace !== generation(fs.fstatSync(dir.fd, { bigint: true }))) fail('READ_SCOPE_NAMESPACE_DRIFT')
    }
    for (const { dir, names, namespace } of this.listings) {
      this.checkDirectory(dir)
      if (!isDeepStrictEqual(names, fs.readdirSync(descriptorPath(dir.fd)).sort())
        || namespace !== generation(fs.fstatSync(dir.fd, { bigint: true }))) fail('READ_SCOPE_NAMESPACE_DRIFT')
      this.checkDirectory(dir)
    }
    for (const dir of this.directories.values()) this.checkDirectory(dir)
    for (const file of this.files.values()) if (file && !this.transferredFiles.has(file.path)) this.checkFile(file)
  }
  close(hasPrimary) {
    let secondary
    for (const descriptor of this.descriptors.reverse()) try { fs.closeSync(descriptor) } catch (error) { secondary ??= error }
    if (!hasPrimary && secondary) throw secondary
  }
}

const NATIVE_BINDINGS = new WeakMap()
const ACTIVE_NATIVE_BINDINGS = new Map()
const nativeKey = (root, episode) => JSON.stringify([root, episode])
const minimalContract = contract => ({ episode: contract.episode, episodeArg: contract.episodeArg,
  slotType: contract.slotType, registry: { air_date: contract.registry.air_date } })
const HANDOFF_NAMES = Object.freeze({
  marker: 'industry-map-consumed.json',
  research_brief: 'brief.research.json',
  source_freeze: 'source-freeze.json',
})

function nativeFields(input, keys) {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) fail('NATIVE_SNAPSHOT_ARGUMENT')
  const actual = Reflect.ownKeys(input)
  if (actual.length !== keys.length || actual.some(key => typeof key !== 'string' || !keys.includes(key))) fail('NATIVE_SNAPSHOT_ARGUMENT')
  const result = {}
  for (const key of keys) {
    const descriptor = Object.getOwnPropertyDescriptor(input, key)
    if (!descriptor?.enumerable || !Object.hasOwn(descriptor, 'value')) fail('NATIVE_SNAPSHOT_ARGUMENT')
    result[key] = descriptor.value
  }
  return result
}
function nativeEntry(handle) {
  const entry = handle && NATIVE_BINDINGS.get(handle)
  if (!entry || !entry.active || entry.pid !== process.pid) fail('NATIVE_SNAPSHOT_INVALID')
  const registered = ACTIVE_NATIVE_BINDINGS.get(entry.key)
  if (!registered || registered.entry !== entry || registered.generation !== entry.generation) fail('NATIVE_SNAPSHOT_INVALID')
  return entry
}
function ownedBinding(binding) {
  const value = structuredClone(binding)
  const freeze = item => {
    if (item !== null && typeof item === 'object') {
      for (const child of Object.values(item)) freeze(child)
      Object.freeze(item)
    }
    return item
  }
  return freeze(value)
}

// This capability retains the exact read transaction across the native builder.
// Public/legacy resolve calls still close their independent read transaction.
export function captureNativeIndustryMapBinding(input) {
  const { podcastDir, contract: suppliedContract } = nativeFields(input, ['podcastDir', 'contract'])
  const contract = ownedBinding(minimalContract(suppliedContract))
  const root = path.resolve(podcastDir), key = nativeKey(root, contract.episodeArg)
  if (ACTIVE_NATIVE_BINDINGS.has(key)) fail('NATIVE_SNAPSHOT_ALREADY_ACTIVE')
  if (!industryMapEnabled(contract)) return Object.freeze({ binding: null, snapshot_handle: null })
  if (typeof contract.episodeArg !== 'string' || !/^ep[1-9][0-9]*$/u.test(contract.episodeArg)) fail('NATIVE_SNAPSHOT_EPISODE')
  const scope = new BindingReadScope()
  let retained = false, hasPrimary = false
  try {
    scope.open(podcastDir)
    const binding = ownedBinding(resolveBinding(scope.root, contract, false, scope))
    scope.verify()
    const handle = Object.freeze({}), result = Object.freeze({ binding: ownedBinding(binding), snapshot_handle: handle })
    if (ACTIVE_NATIVE_BINDINGS.has(key)) fail('NATIVE_SNAPSHOT_ALREADY_ACTIVE')
    const entry = { active: true, pid: process.pid, scope, binding, key, generation: Symbol('native-industry-map'),
      contract, episode: contract.episodeArg, handedOff: false }
    NATIVE_BINDINGS.set(handle, entry)
    ACTIVE_NATIVE_BINDINGS.set(key, { entry, generation: entry.generation })
    retained = true
    return result
  } catch (error) { hasPrimary = true; throw error }
  finally { if (!retained) scope.close(hasPrimary) }
}

export function assertNativeIndustryMapSnapshot(input) {
  const { snapshotHandle, binding } = nativeFields(input, ['snapshotHandle', 'binding'])
  if (snapshotHandle === null && binding === null) return
  const entry = nativeEntry(snapshotHandle)
  if (!isDeepStrictEqual(binding, entry.binding)) fail('NATIVE_SNAPSHOT_BINDING_DRIFT')
  entry.scope.verify()
}

// W installs its own continuous namespace/file guards before this fixed handoff.
// The supplied descriptors are observations, never paths or write permission.
export function handoffNativeIndustryMapPreparation(input) {
  const { snapshotHandle, observations } = nativeFields(input, ['snapshotHandle', 'observations'])
  const entry = nativeEntry(snapshotHandle)
  if (entry.handedOff) fail('NATIVE_SNAPSHOT_ALREADY_HANDED_OFF')
  const supplied = nativeFields(observations, Object.keys(HANDOFF_NAMES))
  const scope = entry.scope, coworkPath = path.join(scope.root, entry.episode, 'cowork')
  const parent = scope.directories.get(coworkPath)
  if (!parent) fail('NATIVE_SNAPSHOT_PARENT_MISSING')
  scope.verify()
  const transferred = []
  for (const [role, name] of Object.entries(HANDOFF_NAMES)) {
    const { parent_fd: parentFd, file_fd: fileFd } = nativeFields(supplied[role], ['parent_fd', 'file_fd'])
    if (!Number.isSafeInteger(parentFd) || parentFd < 0
      || (fileFd !== null && (!Number.isSafeInteger(fileFd) || fileFd < 0))) fail('NATIVE_SNAPSHOT_DESCRIPTOR')
    const heldParent = fs.fstatSync(parent.fd, { bigint: true }), observedParent = fs.fstatSync(parentFd, { bigint: true })
    if (!observedParent.isDirectory() || generation(observedParent) !== generation(heldParent)
      || fs.readlinkSync(descriptorPath(parentFd)) !== coworkPath) fail('NATIVE_SNAPSHOT_PARENT_DRIFT')
    const relative = `${entry.episode}/cowork/${name}`
    if (!scope.files.has(relative)) fail('NATIVE_SNAPSHOT_UNOBSERVED_ROLE')
    const original = scope.files.get(relative), namedPath = scope.named(parent, name)
    if (!original) {
      if (fileFd !== null) fail('NATIVE_SNAPSHOT_ABSENCE_DRIFT')
      try { fs.lstatSync(namedPath); fail('NATIVE_SNAPSHOT_ABSENCE_DRIFT') }
      catch (error) { if (error.code !== 'ENOENT') throw error }
    } else {
      if (fileFd === null || original.fd === null) fail('NATIVE_SNAPSHOT_DESCRIPTOR')
      scope.checkFile(original)
      const held = fs.fstatSync(fileFd, { bigint: true }), named = fs.lstatSync(namedPath, { bigint: true })
      if (!regular(held) || !regular(named) || generation(held) !== generation(original.stat)
        || generation(named) !== generation(original.stat)
        || fs.readlinkSync(descriptorPath(fileFd)) !== original.path) fail('NATIVE_SNAPSHOT_FILE_DRIFT')
      if (!scope.whole(fileFd, held.size).equals(original.raw)) fail('NATIVE_SNAPSHOT_BYTES_DRIFT')
      const after = fs.fstatSync(fileFd, { bigint: true }), afterNamed = fs.lstatSync(namedPath, { bigint: true })
      if (!regular(after) || !regular(afterNamed) || generation(after) !== generation(original.stat)
        || generation(afterNamed) !== generation(original.stat)) fail('NATIVE_SNAPSHOT_FILE_DRIFT')
    }
    const afterParent = fs.fstatSync(parentFd, { bigint: true })
    if (!afterParent.isDirectory() || generation(afterParent) !== generation(heldParent)
      || fs.readlinkSync(descriptorPath(parentFd)) !== coworkPath) fail('NATIVE_SNAPSHOT_PARENT_DRIFT')
    transferred.push(path.join(coworkPath, name))
  }
  scope.verify()
  for (const absolute of transferred) scope.transferredFiles.add(absolute)
  scope.transferredNamespaces.add(coworkPath)
  entry.handedOff = true
}

export function releaseNativeIndustryMapSnapshot(input) {
  const { snapshotHandle } = nativeFields(input, ['snapshotHandle'])
  if (snapshotHandle === null) return
  const entry = NATIVE_BINDINGS.get(snapshotHandle)
  if (!entry || entry.pid !== process.pid) fail('NATIVE_SNAPSHOT_INVALID')
  if (!entry.active) return
  nativeEntry(snapshotHandle)
  ACTIVE_NATIVE_BINDINGS.delete(entry.key)
  entry.active = false
  const scope = entry.scope
  entry.scope = null
  scope.close(false)
}

export function industryMapEnabled(contract) {
  return Number(contract.episode) >= 63 && contract.slotType === 'wed'
    && dateLabel(contract.registry.air_date).endsWith('(Wed)')
}

export function deferIndustryMap({ podcastDir, episode, expectedDate, reason }) {
  dateLabel(expectedDate)
  return withIndustryMapLock(podcastDir, root => {
    protectEpisode(root, episode, 'freeze')
    // A refused/corrupt existing edition or consumed state needs repair, never a downgrade.
    for (const name of ['industry-map-packet.json', 'industry-map-consumed.json', 'brief.research.json', 'brief.writing.json']) {
      if (read(root, `${episode}/cowork/${name}`)) return
    }
    if (read(root, `${episode}/cowork/industry-map-deferred.json`)) return
    write(root, `${episode}/cowork/industry-map-deferred.json`, json({
      schema: 'imap.deferred/v1', episode, marketTradeDate: expectedDate,
      marketTradeDateLabel: dateLabel(expectedDate), reason,
      rankingClaims: 'deferred', cacheFallback: false,
    }), true)
  })
}

// Read-only checks validate the edition. A writer sets the durable marker under
// the importer lock before opening packet bytes for actual consumption.
export function resolveIndustryMapBinding({ podcastDir, contract, consume = false }) {
  if (!consume && typeof podcastDir === 'string') {
    const root = path.resolve(podcastDir), registered = ACTIVE_NATIVE_BINDINGS.get(nativeKey(root, contract.episodeArg))
    if (registered) {
      const entry = registered.entry
      if (!entry.active || entry.pid !== process.pid || entry.generation !== registered.generation
        || entry.scope.root !== podcastDir || !isDeepStrictEqual(minimalContract(contract), entry.contract)) fail('NATIVE_SNAPSHOT_CONTRACT_DRIFT')
      entry.scope.verify()
      return ownedBinding(entry.binding)
    }
  }
  if (!industryMapEnabled(contract)) return null
  if (consume) return withIndustryMapLock(podcastDir, root => resolveBinding(root, contract, consume))
  const scope = new BindingReadScope()
  let hasPrimary = false
  try {
    scope.open(podcastDir)
    const binding = resolveBinding(scope.root, contract, false, scope)
    scope.verify()
    return binding
  } catch (error) { hasPrimary = true; throw error }
  finally { scope.close(hasPrimary) }
}

function resolveBinding(root, contract, consume, scope = null) {
  const episode = contract.episodeArg, date = contract.registry.air_date
  const packetPath = `${episode}/cowork/industry-map-packet.json`
  const consumedPath = `${episode}/cowork/industry-map-consumed.json`
  const deferredPath = `${episode}/cowork/industry-map-deferred.json`
  const markerBytes = (scope ? scope.read(consumedPath) : read(root, consumedPath)), marker = markerBytes ? JSON.parse(markerBytes) : null
  const existingBriefs = ['research', 'writing'].map(phase => (scope ? scope.read(`${episode}/cowork/brief.${phase}.json`) : read(root, `${episode}/cowork/brief.${phase}.json`)))
  if (existingBriefs.some(Boolean) && !marker) fail('CONSUMED_MARKER_MISSING')
  let binding, receipt
  if (marker?.state === 'deferred' || (!(scope ? scope.present(packetPath) : present(root, packetPath)) && !marker)) {
    const bytes = (scope ? scope.read(deferredPath) : read(root, deferredPath))
    if (!bytes) fail('FREEZE_OR_DEFERRAL_MISSING')
    receipt = JSON.parse(bytes)
    if (receipt.schema !== 'imap.deferred/v1' || receipt.episode !== episode || receipt.marketTradeDate !== date
      || receipt.marketTradeDateLabel !== dateLabel(date) || receipt.rankingClaims !== 'deferred' || receipt.cacheFallback !== false) fail('DEFERRAL_INVALID')
    if ((scope ? scope.present(packetPath) : present(root, packetPath))) fail('DEFERRED_EDITION_CHANGED')
    binding = { state: 'deferred', episode, marketTradeDate: date, packetPath, packetSha256: null,
      receiptPath: deferredPath, receiptSha256: hash(bytes), requiredScenarios: [] }
  } else {
    // Freeze receipts are append-only. Once consumed, only the marker's exact
    // receipt is legal, including when new reuse receipts have been emitted.
    const directory = 'data/industry-map/receipts'
    const paths = marker ? [marker.receiptPath] : (scope ? scope.list(directory) : fs.readdirSync(`${root}/${directory}`).sort())
      .filter(name => name.startsWith(`${episode}-freeze-`) && name.endsWith('.json')).map(name => `${directory}/${name}`)
    for (const candidatePath of paths) {
      if (typeof candidatePath !== 'string' || !candidatePath.startsWith(`${directory}/${episode}-freeze-`)) fail('RECEIPT_PATH')
      const bytes = (scope ? scope.read(candidatePath) : read(root, candidatePath))
      if (!bytes) fail('RECEIPT_MISSING')
      const candidate = JSON.parse(bytes)
      if (candidate.schema === 'imap.consumer-receipt/v1' && candidate.episode === episode && candidate.mode === 'freeze'
        && candidate.expectedMarketTradeDate === date && candidate.marketTradeDate === date
        && candidate.plan?.report === 'ready' && candidate.plan?.action === 'freeze-new'
        && candidate.candidate?.status === 'ok' && Object.values(candidate.candidate?.checks ?? {}).length === 4
        && Object.values(candidate.candidate.checks).every(value => value === true)
        && candidate.candidate.packetSha256 === candidate.packetSha256 && candidate.candidate.releaseId === candidate.releaseId
        && candidate.candidate.marketTradeDate === date) {
        receipt = candidate
        binding = { state: 'ready', episode, marketTradeDate: date, packetPath, packetSha256: candidate.packetSha256,
          receiptPath: candidatePath, receiptSha256: hash(bytes), requiredScenarios: candidate.requiredScenarios ?? [] }
        break
      }
    }
    if (!binding) fail('FREEZE_RECEIPT_INVALID')
  }
  const expectedMarker = { schema: 'imap.consumed/v1', ...binding }
  if (marker && !isDeepStrictEqual(marker, expectedMarker)) fail('CONSUMED_SHA_DRIFT')
  // Existing research/writing editions must be identical even before a new
  // phase is built; never rebind a writing brief from a later research receipt.
  for (const bytes of existingBriefs.filter(Boolean)) {
    const brief = JSON.parse(bytes)
    if (!isDeepStrictEqual(brief.industry_map, binding)) fail('BRIEF_EDITION_DRIFT')
  }
  const sourceFreeze = (scope ? scope.read(`${episode}/cowork/source-freeze.json`) : read(root, `${episode}/cowork/source-freeze.json`))
  if (sourceFreeze && existingBriefs[0]) {
    const refs = JSON.parse(existingBriefs[0]).required_inputs.filter(input => ['industry_map_packet', 'industry_map_freeze_receipt'].includes(input.role))
    if (!isDeepStrictEqual(JSON.parse(sourceFreeze).input_refs, refs)) fail('SOURCE_FREEZE_REFS_DRIFT')
  }
  if (consume && !marker) write(root, consumedPath, json(expectedMarker), true)
  if (binding.state === 'ready') {
    const bytes = (scope ? scope.read(packetPath) : read(root, packetPath))
    if (!bytes || hash(bytes) !== binding.packetSha256) fail('PACKET_SHA_DRIFT')
    const packet = JSON.parse(bytes)
    if (!validPacket(packet) || packet.marketTradeDate !== date || packet.releaseId !== receipt.releaseId
      || packet.coverage.directions !== 20 || packet.coverage.repriced !== 20 || packet.coverage.notRepriced.length
      || packet.directions.length !== 20 || packet.directions.some(d => d.close.date !== date)
      || packet.judgment.sha256 !== receipt.judgmentSha256 || packet.rubric.sha256 !== receipt.rubricSha256
      || !binding.requiredScenarios.every(s => packet.directions.some(d => d.representative.code === s.code && d.scenarios.some(x => x.id === s.id && x.adopted)))) fail('PACKET_INVALID')
  }
  return binding
}

END FULL

BEGIN FULL podcast/tools/lib/podcast-native-phases.mjs bytes=21269 sha256=e516f18b7c85d99e7a8d6c96fdb08421bbff7fe1d4f0e185333461169c859d90
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { NativePhaseError } from './podcast-native-errors.mjs'
export { NativePhaseError } from './podcast-native-errors.mjs'
import * as writer from './podcast-native-writer.mjs'
import { buildNativeCoworkBrief, CoworkBriefError } from '../build-cowork-brief.mjs'
import {
  createNativeReadContext, assertNativeReadContext, releaseNativeReadContext,
  nativeReadSourceSnapshot, isNativeReadContextError,
} from './podcast-native-read-context.mjs'
import { isDeepStrictEqual as equal } from 'node:util'
import { AUTHORITY_BINDING_FILE, AUTHORITY_ANCHOR_FILE, resolveFixedAuthorityRoot, resolveStagingRoot } from './podcast-web-session.mjs'
import { parseNativeJson } from './podcast-native-json.mjs'
import { validateNativeResearchPacket } from './podcast-native-research-packet.mjs'

const SHA = /^[a-f0-9]{64}$/u
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
const fail = (code, detail = '', cause) => { throw new NativePhaseError(code, detail, cause) }

function fields(value, required, code) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail(code)
  const keys = Reflect.ownKeys(value)
  if (keys.length !== required.length || keys.some(key => typeof key !== 'string' || !required.includes(key))) fail(code)
  for (const key of keys) { const descriptor = Object.getOwnPropertyDescriptor(value, key); if (!descriptor?.enumerable || !Object.hasOwn(descriptor, 'value')) fail(code) }
  return value
}
function root(value) {
  if (typeof value !== 'string' || !path.isAbsolute(value) || path.resolve(value) !== value || path.basename(value) !== 'podcast' || value.includes('\0')) fail('NATIVE_PHASE_ROOT_INVALID')
  return value
}
function safeRelative(value) {
  if (typeof value !== 'string' || value.startsWith('/') || value.includes('\0') || value.split('/').some(part => !part || part === '.' || part === '..')) fail('NATIVE_PHASE_PACKET_INVALID')
  return value
}
const signature = stat => ['dev', 'ino', 'mode', 'uid', 'gid', 'size', 'mtimeNs', 'ctimeNs', 'nlink'].map(key => String(stat[key])).join(':')
class ReadScope {
  constructor() { this.dirs = new Map(); this.files = []; this.fds = []; this.byPath = new Map(); this.inventories = [] }
  verify() {
    for (const dir of this.dirs.values()) {
      const held = fs.fstatSync(dir.fd), named = fs.lstatSync(dir.parent ? `/proc/self/fd/${dir.parent.fd}/${dir.name}` : '/')
      if (!held.isDirectory() || !named.isDirectory() || held.dev !== dir.dev || held.ino !== dir.ino || named.dev !== dir.dev || named.ino !== dir.ino || fs.readlinkSync(`/proc/self/fd/${dir.fd}`) !== dir.path) fail('NATIVE_PHASE_PACKET_INVALID', 'ancestor generation')
    }
    for (const file of this.files) {
      if (signature(fs.fstatSync(file.fd, { bigint: true })) !== file.generation ||
          signature(fs.lstatSync(`/proc/self/fd/${file.dir.fd}/${file.name}`, { bigint: true })) !== file.generation) fail('NATIVE_PHASE_PACKET_INVALID', 'file generation')
    }
    for (const item of this.inventories) {
      if (signature(fs.fstatSync(item.dir.fd, { bigint: true })) !== item.generation ||
          !equal(fs.readdirSync(`/proc/self/fd/${item.dir.fd}`).sort(), item.names)) fail('NATIVE_PHASE_PACKET_INVALID', 'directory inventory changed')
    }
  }
  directory(absolute) {
    if (typeof absolute !== 'string' || !path.isAbsolute(absolute) || path.resolve(absolute) !== absolute || absolute.includes('\0')) fail('NATIVE_PHASE_PACKET_INVALID')
    if (this.dirs.has(absolute)) { this.verify(); return this.dirs.get(absolute) }
    const parent = absolute === '/' ? null : this.directory(path.dirname(absolute)), name = absolute === '/' ? '' : path.basename(absolute)
    const namedPath = parent ? `/proc/self/fd/${parent.fd}/${name}` : '/'
    const before = fs.lstatSync(namedPath)
    if (!before.isDirectory() || before.isSymbolicLink()) fail('NATIVE_PHASE_PACKET_INVALID', 'directory')
    const fd = fs.openSync(namedPath, fs.constants.O_RDONLY | fs.constants.O_DIRECTORY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK); this.fds.push(fd)
    const after = fs.fstatSync(fd), named = fs.lstatSync(namedPath)
    if (after.dev !== before.dev || after.ino !== before.ino || named.dev !== after.dev || named.ino !== after.ino || fs.readlinkSync(`/proc/self/fd/${fd}`) !== absolute) fail('NATIVE_PHASE_PACKET_INVALID', 'directory swap')
    const dir = { path: absolute, parent, name, fd, dev: after.dev, ino: after.ino }; this.dirs.set(absolute, dir); this.verify(); return dir
  }
  read(absolute) {
    if (this.byPath.has(absolute)) { this.verify(); return Buffer.from(this.byPath.get(absolute).raw) }
    const dir = this.directory(path.dirname(absolute)), name = path.basename(absolute), file = `/proc/self/fd/${dir.fd}/${name}`
    this.verify(); const named = fs.lstatSync(file, { bigint: true })
    if (!named.isFile() || named.nlink !== 1n) fail('NATIVE_PHASE_PACKET_INVALID', 'regular file required')
    const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK); this.fds.push(fd)
    const before = fs.fstatSync(fd, { bigint: true }), generation = signature(before)
    if (generation !== signature(named) || fs.readlinkSync(`/proc/self/fd/${fd}`) !== absolute || before.size > BigInt(Number.MAX_SAFE_INTEGER)) fail('NATIVE_PHASE_PACKET_INVALID', 'file identity')
    const size = Number(before.size), raw = Buffer.alloc(size); let offset = 0
    while (offset < size) { const count = fs.readSync(fd, raw, offset, size - offset, offset); if (!count) fail('NATIVE_PHASE_PACKET_INVALID', 'incomplete bytes'); offset += count }
    if (fs.readSync(fd, Buffer.alloc(1), 0, 1, size) !== 0 || signature(fs.fstatSync(fd, { bigint: true })) !== generation || signature(fs.lstatSync(file, { bigint: true })) !== generation) fail('NATIVE_PHASE_PACKET_INVALID', 'readback drift')
    const snapshot = { fd, dir, name, generation, raw: Buffer.from(raw) }
    this.files.push(snapshot); this.byPath.set(absolute, snapshot); this.verify(); return raw
  }
  list(absolute) {
    const dir = this.directory(absolute); this.verify()
    const generation = signature(fs.fstatSync(dir.fd, { bigint: true })), names = fs.readdirSync(`/proc/self/fd/${dir.fd}`).sort()
    if (signature(fs.fstatSync(dir.fd, { bigint: true })) !== generation) fail('NATIVE_PHASE_PACKET_INVALID', 'directory enumeration drift')
    this.inventories.push({ dir, generation, names }); this.verify(); return names
  }
  close(primary) { let secondary; for (const fd of this.fds.reverse()) { try { fs.closeSync(fd) } catch (error) { secondary ??= error } } this.fds=[]; if (!primary && secondary) throw new NativePhaseError('NATIVE_PHASE_PACKET_INVALID', 'packet close failed', secondary) }
}
function intentFile(state) { return path.join(path.dirname(path.dirname(path.dirname(state.request_ref.path))), 'intent.json') }
function pendingIntent(scope, state) {
  try { return parseNativeJson(scope.read(intentFile(state)), { code: 'NATIVE_PHASE_PACKET_INVALID' }) }
  catch (error) { if (error.code === 'ENOENT') return null; throw error }
}
function cloneFrozen(value) {
  const copy = structuredClone(value); const freeze = item => { if (item && typeof item === 'object') { Object.values(item).forEach(freeze); Object.freeze(item) } }; freeze(copy); return copy
}
function requireWriter(name) {
  if (typeof writer[name] !== 'function') fail('NATIVE_PHASE_WRITER_API_UNAVAILABLE', name)
  return writer[name]
}
function heldWriterState(args, scope) {
  const ref = fields(args.writerRef, ['schema', 'owner_id', 'request_id', 'request_sha256', 'authority_binding_id', 'subject_id'], 'NATIVE_PHASE_PACKET_INVALID')
  if (typeof ref.request_id !== 'string' || !/^\d{8}T\d{6}Z-[a-z0-9]{6,32}$/u.test(ref.request_id)) fail('NATIVE_PHASE_PACKET_INVALID', 'writer request path')
  scope.directory(args.podcastDir)
  const binding = parseNativeJson(scope.read(path.join(args.podcastDir, AUTHORITY_BINDING_FILE)), { code: 'NATIVE_PHASE_PACKET_INVALID' })
  const location = resolveFixedAuthorityRoot({ podcastDir: args.podcastDir }); scope.verify()
  const anchor = parseNativeJson(scope.read(path.join(location.authority_root, AUTHORITY_ANCHOR_FILE)), { code: 'NATIVE_PHASE_PACKET_INVALID' })
  if (binding.authority_root !== location.authority_root || binding.binding_id !== ref.authority_binding_id ||
      anchor.binding_id !== ref.authority_binding_id || anchor.authority_root !== location.authority_root) fail('NATIVE_PHASE_PACKET_INVALID', 'held authority binding')
  const base = path.join(location.authority_root, 'native-writer'), owner = path.join(base, 'requests', ref.request_id)
  if (!equal(scope.list(owner), ['events', 'records', 'request.json'])) fail('NATIVE_PHASE_PACKET_INVALID', 'held owner inventory')
  const requestPath = path.join(owner, 'request.json'), request = parseNativeJson(scope.read(requestPath), { code: 'NATIVE_PHASE_PACKET_INVALID' })
  const recordNames = scope.list(path.join(owner, 'records')), eventNames = scope.list(path.join(owner, 'events'))
  const expected = Array.from({ length: recordNames.length }, (_, index) => String(index + 1).padStart(8, '0') + '.json')
  if (!recordNames.length || recordNames.length > 5 || !equal(recordNames, expected) || !equal(eventNames, expected)) fail('NATIVE_PHASE_PACKET_INVALID', 'held history inventory')
  for (const name of recordNames) { scope.read(path.join(owner, 'records', name)); scope.read(path.join(owner, 'events', name)) }
  const recordPath = path.join(owner, 'records', recordNames.at(-1)), eventPath = path.join(owner, 'events', eventNames.at(-1))
  const record = parseNativeJson(scope.read(recordPath), { code: 'NATIVE_PHASE_PACKET_INVALID' })
  const event = parseNativeJson(scope.read(eventPath), { code: 'NATIVE_PHASE_PACKET_INVALID' })
  if (record.state !== 'CANCELLED') {
    scope.list(base)
    scope.read(path.join(base, 'active.json'))
    try { scope.read(path.join(base, 'intent.json')) } catch (error) { if (error.code !== 'ENOENT') throw error }
  }
  scope.verify()
  const state = writer.readNativeWriter({ podcastDir: args.podcastDir, writerRef: ref })
  scope.verify()
  const matches = (value, absolute) => {
    fields(value, ['path', 'bytes', 'sha256'], 'NATIVE_PHASE_PACKET_INVALID')
    const held = scope.byPath.get(absolute)
    if (!held || value.path !== absolute || value.bytes !== held.raw.length || value.sha256 !== sha(held.raw)) fail('NATIVE_PHASE_PACKET_INVALID', 'W returned a different held original')
  }
  matches(state.request_ref, requestPath); matches(state.record_ref, recordPath); matches(state.event_ref, eventPath)
  if (!equal(state.writer_ref, ref) || !equal(state.request, request) || !equal(record.writer_ref, ref) ||
      !equal(record.request_ref, state.request_ref) || !equal(record.event_ref, state.event_ref) ||
      state.state !== record.state || state.sequence !== record.sequence || state.observed_at !== record.observed_at ||
      event.state !== record.state || event.sequence !== record.sequence || event.observed_at !== record.observed_at ||
      event.owner_id !== ref.owner_id || event.request_sha256 !== ref.request_sha256) fail('NATIVE_PHASE_PACKET_INVALID', 'held W state binding')
  if (state.schema === 'podcast-native-writer-read/v4') for (const key of ['phase_ref', 'packet_ref', 'grant_packet_ref', 'provider_ref']) {
    if (!equal(state[key], record[key])) fail('NATIVE_PHASE_PACKET_INVALID', 'held W phase binding')
  }
  scope.verify(); return state
}
function packetSnapshot(args, state, scope) {
  const { stagingRoot, phaseRef } = args
  fields(phaseRef, ['schema', 'owner_id', 'request_sha256', 'phase', 'packet_ref', 'parent_phase_receipt_ref'], 'NATIVE_PHASE_PACKET_INVALID')
  const packetRef = phaseRef.packet_ref
  fields(packetRef, ['packet_id', 'manifest_ref'], 'NATIVE_PHASE_PACKET_INVALID')
  if (!SHA.test(packetRef.packet_id)) fail('NATIVE_PHASE_PACKET_INVALID')
  fields(packetRef.manifest_ref, ['path', 'bytes', 'sha256'], 'NATIVE_PHASE_PACKET_INVALID')
  const packetDir = path.join(stagingRoot, packetRef.packet_id), manifestPath = path.join(packetDir, 'manifest.json')
  if (packetRef.manifest_ref.path !== manifestPath) fail('NATIVE_PHASE_PACKET_INVALID')
  const manifestBytes = scope.read(manifestPath)
  if (manifestBytes.length !== packetRef.manifest_ref.bytes || sha(manifestBytes) !== packetRef.manifest_ref.sha256) fail('NATIVE_PHASE_PACKET_INVALID')
  const manifest = parseNativeJson(manifestBytes, { code: 'NATIVE_PHASE_PACKET_INVALID' })
  let observedAt
  if (state.schema === 'podcast-native-writer-read/v4') {
    if (!equal(state.phase_ref, phaseRef)) fail('NATIVE_PHASE_PACKET_INVALID', 'original frozen phase')
    const recordPath = path.join(path.dirname(state.request_ref.path), 'records/00000002.json')
    const frozen = parseNativeJson(scope.read(recordPath), { code: 'NATIVE_PHASE_PACKET_INVALID' })
    if (frozen.schema !== 'podcast-native-writer-record/v4' || frozen.state !== 'SOURCE_FROZEN' || !equal(frozen.phase_ref, phaseRef)) fail('NATIVE_PHASE_PACKET_INVALID', 'original frozen record')
    observedAt = frozen.observed_at
  } else {
    const pending = pendingIntent(scope, state)
    if (!pending || pending.schema !== 'podcast-native-writer-intent/v4' || pending.operation !== 'prepare-research' ||
        !equal(pending.writer_ref, args.writerRef) || !equal(pending.request, state.request) || pending.preparation?.output_root !== stagingRoot) fail('NATIVE_PHASE_PACKET_INVALID', 'original preparation intent')
    observedAt = pending.observed_at
  }
  if (manifest.core?.observed_at !== observedAt) fail('NATIVE_PHASE_PACKET_INVALID', 'original intent time')
  const memberSnapshots = [], filesRoot = path.join(packetDir, 'files')
  const visit = (directory, relative = '') => {
    const dir = scope.directory(directory); scope.verify()
    for (const name of scope.list(dir.path)) {
      safeRelative(name); const relativePath = relative ? relative + '/' + name : name
      const target = path.join(directory, name), stat = fs.lstatSync(`/proc/self/fd/${dir.fd}/${name}`)
      if (stat.isDirectory() && !stat.isSymbolicLink()) visit(target, relativePath)
      else memberSnapshots.push({ path: relativePath, bytes: scope.read(target) })
    }
  }
  const packetDirectory = scope.directory(packetDir)
  if (!equal(scope.list(packetDirectory.path), ['files', 'manifest.json'])) fail('NATIVE_PHASE_PACKET_INVALID', 'packet inventory')
  visit(filesRoot); scope.verify(); return { manifestBytes, memberSnapshots }
}

export function readNativePhasePacket(input) {
  const scope = new ReadScope(); let primary
  try {
    const args = fields(input, ['podcastDir', 'writerRef', 'phaseRef', 'stagingRoot'], 'NATIVE_PHASE_INPUT_INVALID')
    root(args.podcastDir)
    resolveStagingRoot({ outputRoot: args.stagingRoot, podcastDir: args.podcastDir, protectedRoots: [path.dirname(args.podcastDir)] })
    const state = heldWriterState(args, scope)
    const snapshot = packetSnapshot(args, state, scope)
    const checked = validateNativeResearchPacket({ request: state.request, writerRef: args.writerRef, phaseRef: args.phaseRef, ...snapshot })
    scope.verify()
    const result = cloneFrozen({ status: 'NATIVE_PHASE_PACKET_READ', writer_ref: args.writerRef, phase_ref: args.phaseRef, packet_ref: args.phaseRef.packet_ref, manifest: checked.manifest })
    scope.verify(); return result
  } catch (error) {
    if (isNativeReadContextError(error)) { primary = error; throw error }
    primary = error instanceof NativePhaseError || error instanceof writer.NativeWriterError ? error : new NativePhaseError('NATIVE_PHASE_PACKET_INVALID', 'packet read failed', error)
    throw primary
  } finally { scope.close(primary) }
}

export async function prepareNativePhasePacket(input) {
  try {
    const args = fields(input, ['podcastDir', 'writerRef', 'phase', 'outputRoot'], 'NATIVE_PHASE_INPUT_INVALID')
    root(args.podcastDir); if (args.phase !== 'research') fail('NATIVE_PHASE_NOT_AUTHORIZED')
    resolveStagingRoot({ outputRoot: args.outputRoot, podcastDir: args.podcastDir, protectedRoots: [path.dirname(args.podcastDir)] })
    return await writer.withNativeWriterMutex({ podcastDir: args.podcastDir }, async permit => {
      const state = writer.readNativeWriter({ podcastDir: args.podcastDir, writerRef: args.writerRef, permit })
      const scope = new ReadScope(); let pending, primary
      try { pending = pendingIntent(scope, state) } catch (error) { primary = error; throw error } finally { scope.close(primary) }
      if (state.state !== 'PREPARING') {
        if (!['SOURCE_FROZEN', 'GRANTED', 'STARTED'].includes(state.state) || !state.phase_ref || packetRoot(state.phase_ref) !== args.outputRoot) fail('NATIVE_PHASE_PACKET_INVALID', 'phase output conflict')
        if (!pending) {
          const checked = readNativePhasePacket({ podcastDir: args.podcastDir, writerRef: args.writerRef, phaseRef: state.phase_ref, stagingRoot: args.outputRoot })
          return cloneFrozen({ status: 'NATIVE_RESEARCH_PACKET_READY', writer_ref: args.writerRef, phase_ref: state.phase_ref, packet_ref: state.packet_ref, observed_at: checked.manifest.core.observed_at, air_date: state.request.air_date })
        }
        if (state.state !== 'SOURCE_FROZEN' || pending.operation !== 'prepare-research') throw new writer.NativeWriterError('NATIVE_WRITER_OWNERSHIP_UNKNOWN', 'partial phase transition')
      } else {
        if (pending) throw new writer.NativeWriterError('NATIVE_WRITER_OWNERSHIP_UNKNOWN', 'pending preparation')
        const diagnosticScope = new ReadScope(); let context, diagnosticPrimary
        try {
          const observedState = heldWriterState(args, diagnosticScope)
          if (!equal(state, observedState)) fail('NATIVE_PHASE_PACKET_INVALID', 'diagnostic writer changed under mutex')
          context = createNativeReadContext({ podcastDir: args.podcastDir, episodeArg: `ep${state.request.episode}`,
            assertFresh: () => diagnosticScope.verify(), ownedFiles: new Map(), ownedDirectories: new Map(), namespaces: new Map() })
          try {
            const brief = buildNativeCoworkBrief({ context, podcastDir: args.podcastDir, episodeArg: `ep${state.request.episode}`, phase: 'research' })
            if (!Array.isArray(brief.required_inputs) || !brief.required_inputs.length) fail('NATIVE_PHASE_SOURCE_INVALID')
            assertNativeReadContext(context)
          } catch (error) {
            if (isNativeReadContextError(error) || error instanceof NativePhaseError || error instanceof writer.NativeWriterError) throw error
            // Only the original business missing-input error and the same
            // context's retained initial absence may become WAITING_SOURCE.
            const marker = ' 缺檔或無法讀取：', at = error instanceof CoworkBriefError ? error.message.indexOf(marker) : -1
            if (at >= 0) {
              const relative = error.message.slice(at + marker.length).split('（')[0]
              safeRelative(relative); let missing = false
              try { nativeReadSourceSnapshot(context, relative) }
              catch (observed) { if (isNativeReadContextError(observed) || observed.code !== 'ENOENT') throw observed; missing = true }
              assertNativeReadContext(context)
              if (missing) return cloneFrozen({ status: 'WAITING_SOURCE', writer_ref: args.writerRef, state: state.state, phase: 'research', observed_at: state.observed_at, air_date: state.request.air_date, issues: [error.message] })
            }
            throw error
          }
        } catch (error) { diagnosticPrimary = error; throw error }
        finally {
          let cleanup
          try { diagnosticScope.close(diagnosticPrimary) } catch (error) { cleanup = error }
          if (context) { try { releaseNativeReadContext(context) } catch (error) { cleanup ??= error } }
          if (!diagnosticPrimary && cleanup) throw cleanup
        }
      }
      const begun = requireWriter('beginNativeResearchPreparation')({ podcastDir: args.podcastDir, writerRef: args.writerRef, outputRoot: args.outputRoot, permit })
      const made = await requireWriter('materializeNativeResearchPreparation')({ podcastDir: args.podcastDir, preparationHandle: begun.preparation_handle, permit })
      readNativePhasePacket({ podcastDir: args.podcastDir, writerRef: args.writerRef, phaseRef: made.phase_ref, stagingRoot: args.outputRoot })
      const frozen = await requireWriter('freezeNativeResearchPacket')({ podcastDir: args.podcastDir, writerRef: args.writerRef, phaseRef: made.phase_ref, preparationHandle: begun.preparation_handle, permit })
      return cloneFrozen({ status: 'NATIVE_RESEARCH_PACKET_READY', writer_ref: args.writerRef, phase_ref: frozen.phase_ref, packet_ref: frozen.packet_ref, observed_at: frozen.observed_at, air_date: state.request.air_date })
    })
  } catch (error) {
    if (isNativeReadContextError(error) || error instanceof NativePhaseError || error instanceof writer.NativeWriterError) throw error
    fail('NATIVE_PHASE_PREPARATION_FAILED', 'research preparation failed', error)
  }
}
function packetRoot(phaseRef) { return path.dirname(path.dirname(phaseRef.packet_ref.manifest_ref.path)) }

END FULL

BEGIN FULL podcast/review/system-completion-2026-10-26/desktop-ready/triad/p0-shared-resource-direction/report.md bytes=3673 sha256=5cabbaed33bb5a90ca5ad2132c84caf275a9e4dd15e14612fd7c477a782c35c3
本輪 **0工具／執行／寫入／派工**。兩項裁定分開如下，均非立即launch。

## 一、共享資源帳方向：ADOPT_MODS

方向成立；必須從**最早W FileScope、任何authority／journal讀取之前**起算，不能只補IMAP或A。

### 必要owner：W／A／IMAP／P四者

| Owner | 必要範圍 |
|---|---|
| W | 最早mint、permit私有綁定、FileScope有限同FD讀、交易最後退休 |
| A | 純opaque ledger、全部content讀取集中charge、metadata／content分離、promotion與ownrename |
| IMAP | native capture沿同帳；open／allocation前限制、原scope／handoff連續保留 |
| **P** | **必須列入**。public ReadScope不能留下同類無界首次讀；獨立呼叫自行mint，真同operation並存則共享W帳 |

ledger可放既有A module，不需新檔或filesystem manager。

### 必要修正界線

1. **生命週期與歸屬**
   - ledger須綁operation／PID及不可混用的generation。
   - permit公開前由W一次私有綁定；caller不能注入、改綁或換帳重買。
   - 子scope close不退款、不退休共享帳；最後owner在A／IMAP／P資源收尾後退休。
   - standalone scope只能退休自己mint的帳。

2. **open前預留，identity後核**
   - 未有可信held identity時，不能宣稱已完成dev:ino去重而先open。
   - 可保守預留slot，再以真named／held事實核對；不得短暫開過bound才拒。
   - speculative reservation核對與既有counter退款須分清；不能藉失敗、close或換generation恢復可用額度。

3. **content與metadata分帳**
   - metadata觀察不全文讀無關WAV。
   - 每次allocation／whole-read之前檢查file上限及共享剩額；verify重讀不重購額，但仍核原generation／bytes。
   - 同dev:ino只供計帳去重，**不授權接受內容變動**。
   - 合法own write／rename的receipt更新仍按原before/effect/after協定；若需讀新內容，須先charge。檔案增長採保守high-water／增量預留，不得因「已計過inode」漏算。

4. **typed與first poison**
   - 純capacity／resource契約違約沿已封`NATIVE_WRITER_PREPARATION_INVALID`語意；ownership／unsafe drift仍依原UNKNOWN分類，不能全混成quota錯。
   - 先建立真正共享Writer／Phase constructor物件，再brand及存first poison；既有真typed錯保同instance／cause。
   - 同帳任何後續guard／callee均不得繞過first poison。cleanup secondary不遮primary。

5. **quota不是authority**
   - ledger不含reader callback、pathname授權、approved flag或可設定limits。
   - 有剩額不代表檔案合法、資料完整、來源有效或可寫；仍需原intent、permit、held identity、namespace及業務驗證。
   - 自有寫入不得被誤判foreign drift；但「own」也不能豁免資源限制或重新採樣舊baseline。

原depth／容量常數只是拒收邊界，**不證合法EP≥63 Wed IMAP域可成功**。修後仍須完整Source與同凍結T核驗；B selection root窄修及W/P既有P1另保，不被帳本修正取代。

## 二、先行DIAGNOSTIC_ONLY dev1：本次REJECT該順序例外

維持原約定：**joint Source修完、完整覆核及closure凍結後，才使用產品dev1。**

不是說已知缺陷產品永遠不能診斷，而是本票已封Source前置門；`DIAGNOSTIC_ONLY`、`SourceReady:false`或synthetic fixture不自動解除它。此次缺口又跨最早W讀取、A、IMAP及P，尚非單一已封小窗口。

因此目前不授診斷執行；dev4＋unique final1仍全0、T100／11selectors／6goldens不變。後續診斷即使PASS，也不得洗掉舊REJECT、補Source接受或外推CI／formal。
END FULL

BEGIN FULL podcast/review/system-completion-2026-10-26/desktop-ready/local-products/desktop-p0-normal-product/metadata/read-context-a/abi-v1.json bytes=9099 sha256=437abcf1f55a7e84b8b5416463697d0513a334e9a2a7828915cc11cb7b61d13a
{
  "schema": "podcast-private-native-read-context-abi/v1",
  "status": "FROZEN_INTERFACE_SOURCE_ONLY_HELD_UNTESTED",
  "scope": "private draft only; no public caller input or authority; research bound replay=false resume=false",
  "imports": {
    "facade": "default fs from './podcast-native-read-fs.mjs' in lib; '../lib/podcast-native-read-fs.mjs' is not used by tools: tools use './lib/podcast-native-read-fs.mjs'",
    "context": "named exports from lib/podcast-native-read-context.mjs",
    "facadeInternalDispatch": "nativeReadFsCall(method,args): private facade dispatch only, no handle mint or public reader callback"
  },
  "exports": {
    "createNativeReadContext": "({podcastDir,episodeArg,assertFresh,ownedFiles,ownedDirectories,namespaces})->opaque frozen null-prototype handle. W/P internal mint only. W passes existing creatingFiles, scope.createdDirs, namespaces Map references; P uses private empty Maps. Root and code-relative podcast root both anchored and mutable data verified. Initial recording-completed.json absence is seeded.",
    "enterNativeReadContext": "(handle,{podcastDir,episodeArg,phase:'research'})->opaque restore token; exact root/episode/PID/live generation; strict LIFO; same-context nesting only. Entry calls original synchronous business body in try/finally, rejects thenable body results before leave. No async work may be spawned in fixed body.",
    "leaveNativeReadContext": "(token)->undefined; strict token/PID/context/entry-generation/LIFO; restores ambient only, never closes or releases observed resources. Preserve primary by try/catch/finally cleanup in fixed entry.",
    "hasNativeReadContext": "()->boolean; current synchronous ambient selection only; used only for same original in-process market checker core",
    "assertNativeReadContext": "(handle)->undefined; original assertFresh and all held paths/files/absence/inventory checked; own reentrancy suppresses only its recursive context check, not outer W guard/source checks; poison rethrows first branded object",
    "releaseNativeReadContext": "(handle)->undefined; rejects active ambient scope; closes only context-owned FDs, retires all leases, never disk cleanup; W borrows own FDs without double-close; release failure cannot replace caller primary",
    "nativeReadSourceSnapshot": "(handle,relative)->private W-compatible held snapshot {fd,raw,stat,ns,dir,parent,name,ref}; relative beneath podcastDir. Reuses same descriptor/whole bytes first observed through facade, no pathname read-then-adopt. W must not add FD to scope.resources or close it.",
    "isNativeReadContextError": "(error)->boolean via module-private WeakSet. Native unsafe IO/options/capacity/freshness errors and original assertFresh errors are branded and poison the context. Every business catch rethrows same object before conversion, false, missing, or result accumulation. Initial observed ENOENT is ordinary missing and recorded absence; later disappear/replacement is branded."
  },
  "facade": {
    "outsideContext": "every method call delegates original node:fs dynamically; no node:fs/global/process monkey patch",
    "nativeSupported": ["existsSync", "lstatSync", "statSync", "realpathSync", "realpathSync.native", "readdirSync", "readFileSync", "openSync", "readSync", "fstatSync", "closeSync"],
    "path": "absolute/relative string, Buffer, or file URL with no NUL; lexical containment in pinned podcast root or pinned code podcast root; exact held ancestors permitted for metadata only; symlink/FIFO/nonregular/nlink!=1 typed fail before content read; no live fallback",
    "statOptions": "undefined or {bigint:boolean,throwIfNoEntry:boolean}; stats retain isFile/isDirectory/isSymbolicLink methods; throwIfNoEntry:false returns undefined only for recorded initial absence",
    "realpathOptions": "undefined, encoding string, or {encoding}; returns pinned lexical path string or Buffer for encoding:'buffer'; native alias identical safe semantics",
    "readdirOptions": "undefined, encoding string, or {encoding,withFileTypes:boolean}; no recursive enumeration; returns whole held names or Dirent-compatible objects with name,parentPath,path and type predicate methods; encoding:'buffer' supported",
    "readFileOptions": "undefined, encoding string/null, or {encoding,flag}; flag only read-only r/rs or equivalent nonmutating numeric read flags. Path reads return whole snapshot; FD reads consume lease offset to EOF. Buffer raw or Buffer encoding semantics; caller receives byte copy",
    "openOptions": "path, flags r/rs or numeric O_RDONLY with O_NOFOLLOW/O_NONBLOCK/O_CLOEXEC/O_SYNC; optional mode accepted only numeric (read-only and unused); no mutation flags or directory FD opens",
    "fdLease": "unique monotonic virtual negative integer per open, never OS FD and never reused; scoped to original context/PID. close retires lease only; no underlying held FD close. fstat binds same snapshot. readSync supports Buffer/TypedArray/DataView positional form and {buffer,offset,length,position} or buffer+options; explicit numeric/bigint position does not advance offset; null/undefined position advances independent lease offset; readFileSync(fd) consumes remaining offset. Invalid/closed/foreign lease typed fail before IO. All reads copy bytes from held snapshot after before/after generation checks; held FD offset stays untouched",
    "unsupported": "any other function, async IO, promises, write/mutation method, path/options variant: typed native error before actual IO; constants and immutable values delegated"
  },
  "observations": {
    "secureRead": "directory-by-directory held ancestor lookup via /proc/self/fd; O_NOFOLLOW|O_NONBLOCK; regular nlink1; safe finite size; explicit-position complete bytes plus EOF; bigint dev/ino/mode/uid/gid/nlink/size/mtimeNs/ctimeNs full generation and named/held identity before and after; paths and all held resources rechecked on each operation and outer assert",
    "absence": "remember first absent component and held ancestor generation; later appearance accepted only exact W scope.createdDirs identity and W creatingFiles same FD/inode own O_EXCL facts. Pending own writes may pass freshness while same inode is held but cannot be read until own.snapshot verified. No isOwn boolean, pathname latest bytes, or same-SHA adoption",
    "inventory": "each actual readdir retains complete names plus full generation and every entry type; before/after check, retained until release. W-owned directory mutations calibrated only against W namespaces exact generation/names from real own operation. Directory generation changes without such exact fact are critical",
    "capacity": "private safety caps only, actual legal-domain compatibility HELD for Root: file 32MiB; distinct dev/ino first-read whole bytes total256MiB; 1024 distinct regular dev/ino; 256 all held directories including ancestors/enumerated directories; depth32 from belonging fixed root. Both roots/discovery/runtime/policy/schema/packet-source share counters, same physical file not recounted, each path observation retained, nlink1 checked before dedup. Exceed typed capacity, no truncate/fallback"
  },
  "wiring": {
    "builder": "B buildNativeCoworkBrief({context,podcastDir,episodeArg,phase:'research'}) enters same handle and dispatches original buildCoworkBrief; original export receives no new reader input",
    "checker": "C checkNativeCoworkBrief({context,podcastDir,episodeArg,phase:'research'}) enters same handle and dispatches original checkCoworkBrief; expected build uses original builder under same ambient handle",
    "W": "mint before first builder discovery; reuse for required inputs, materialize second build, checker/expected, packet acceptance, SOURCE_FROZEN, own intent retirement and guard release; leave entry ambient each time; release last at transaction success or failure without disk cleanup; preserve original branded primary",
    "P": "readonly no-source diagnosis under existing writer mutex only; own empty Maps; finally release; initial ordinary missing can produce original WAITING_SOURCE; branded errors never become WAITING_SOURCE"
  },
  "nonexecutedExamples": {
    "normal": "W creates context, builder readFileSync(source,'utf8') captures held whole bytes, leave retains FD; W nativeReadSourceSnapshot returns same fd/bytes; W O_EXCL output with validated own maps calibrates prior absence; second builder/checker/expected use same context; every assert passes only if exact retained observations and own facts match; release at end",
    "negative": "After original source captured, foreign swaps path to same-byte inode/FIFO/symlink or adds a name to enumerated directory. Next read/outer assert throws one branded critical object and poisons context; B/C catch rethrow same object; later reads cannot succeed; no FIFO content open without NONBLOCK, no WAITING_SOURCE, no release-time disk cleanup. These are descriptions only, no execution."
  },
  "execution": {"nodeSut":0,"pythonSut":0,"ast":0,"syntax":0,"compile":0,"import":0,"probe":0,"suite":0,"cloud":0,"ci":0,"model":0,"devUsed":0,"finalUsed":0}
}

END FULL

BEGIN FULL podcast/review/system-completion-2026-10-26/desktop-ready/local-products/desktop-p0-normal-product/metadata/read-context-a/abi-v1-locator-addendum.json bytes=2476 sha256=f38090672499796f08403296ac1a1c81c1684f1e0a9edf118af5d6833a7ab9a9
{
  "schema": "podcast-private-native-read-context-locator-addendum/v1",
  "baseAbiSha256": "437abcf1f55a7e84b8b5416463697d0513a334e9a2a7828915cc11cb7b61d13a",
  "reason": "Root Source review: unrelated legal fixture creation above fixed roots must not poison a transaction whose roots and observed data are unchanged.",
  "exactSemanticDelta": {
    "pureLocator": "Directory strictly above every fixed podcast root and not directly observed through facade metadata/enumeration/absence is an addressing ancestor. Keep FD, named/held isDirectory, original dev/ino/mode/uid/gid, exact readlink path, current named/held nlink>=1 and matching. Do not compare its unrelated children mtimeNs/ctimeNs/size/nlink against old values; safe directory open also uses identity for this role.",
    "dataDirectories": "Fixed roots themselves, all within-root held directories, all nearest absence parents, all actual inventories and any directly observed ancestor metadata remain full nanosecond generation. Complete enumerated names remain retained. Only W validated own operation previous-chain calibrates an already observed data directory. No late replacement of a data baseline.",
    "firstDirectObservation": "If a former pure locator is first directly requested for stat/realpath/exists metadata, establish its initial data generation under unchanged original inode/path/permissions. This is a first data observation, never a refresh of an existing data baseline. Subsequent changes are critical. Above-root readdir/open/readFile are unsupported before target IO.",
    "unchanged": "Opaque handles, exports, fixed entry ABI, caps and all-held-directory counting, bytes/FD lease/poison/catch/error identity, own facts, release and all execution gates remain unchanged. Original abi-v1.json is retained byte exact."
  },
  "nonexecutedExamples": {
    "legalParallel": "Create /tmp/unrelated-fixture while pinned /tmp/product/podcast and every observed file/within-root directory remain unchanged: the pure /tmp locator must retain identity and permit the transaction; no probe executed.",
    "negative": "Replace the pinned podcast root/observed within-root directory, add a name to an enumerated directory, change an absence parent, or alter ancestor inode/path/permissions: still branded critical and poison; no probe executed."
  },
  "execution": {"sut":0,"ast":0,"syntax":0,"import":0,"probe":0,"suite":0,"devUsed":0,"finalUsed":0},
  "status": "SOURCE_ONLY_HELD_UNTESTED"
}

END FULL

BEGIN FULL podcast/review/system-completion-2026-10-26/desktop-ready/local-products/desktop-p0-normal-product/metadata/read-context-corrections/typed-error-addendum.json bytes=3946 sha256=99a9b122e411e6162e6fa8e2cdc9e3979cd73afe9e730f55af57aaad34740093
{
  "schema": "podcast-private-native-read-context-typed-error-addendum/v1",
  "status": "FROZEN_INTERFACE_SOURCE_ONLY_HELD_UNTESTED_UNADOPTED",
  "baseAbi": {
    "path": "metadata/read-context-a/abi-v1.json",
    "sha256": "437abcf1f55a7e84b8b5416463697d0513a334e9a2a7828915cc11cb7b61d13a",
    "retainedByteExact": true
  },
  "locatorAddendumSha256": "f38090672499796f08403296ac1a1c81c1684f1e0a9edf118af5d6833a7ab9a9",
  "ownership": {
    "newProductOwnerNumber": 44,
    "module": "podcast/tools/lib/podcast-native-errors.mjs",
    "content": "Only the original NativeWriterError and NativePhaseError class definitions, moved byte-for-byte from W and P; no IO, clock, W/P import, callback or factory.",
    "imports": "W imports and re-exports NativeWriterError; P imports and re-exports NativePhaseError; context imports both directly from the same pure module, without a context-to-W/P cycle.",
    "publicSurface": "Original W ten and P three public exports remain the same names. Public constructor identity is the same shared constructor used by context; original class name, code, critical:true and complete cause behavior are unchanged."
  },
  "firstBoundary": {
    "fail": "Context first fail constructs a real NativeWriterError using an existing Writer-family code and a detail beginning with the original NATIVE_READ_* reason, then brands that object and stores first poison.",
    "ownershipCode": "NATIVE_WRITER_OWNERSHIP_UNKNOWN for NATIVE_READ_SOURCE_DRIFT, NATIVE_READ_SOURCE_UNSAFE and NATIVE_READ_RECORDING_MARKER_PRESENT; unbranded raw IO exceptions also become this typed family with original thrown value as cause and NATIVE_READ_IO_FAILED detail.",
    "preparationCode": "NATIVE_WRITER_PREPARATION_INVALID for context arguments/lifetime/LIFO, unsupported paths/options/IO, capacity, invalid leases and pending own-write contract violations; original NATIVE_READ_* reason remains in detail.",
    "identity": "An existing actual NativeWriterError, actual NativePhaseError or already WeakSet-branded object remains the same object. In particular the original Writer guard SourceCritical instance is not wrapped. No code string or caller-set critical flag substitutes for instanceof.",
    "cause": "A new wrapper retains the complete original error or thrown value as cause. A fail with an explicit cause passes it unchanged to the original constructor. All existing business catches continue rethrowing the identical branded object.",
    "firstPoison": "After first poison, all subsequent context rejection uses that first instance. Initial recorded ENOENT remains the existing ordinary missing observation."
  },
  "bufferPath": {
    "accepted": "Buffer paths must roundtrip through UTF-8 decoding and UTF-8 encoding with identical bytes before target IO.",
    "rejected": "A lossy UTF-8 Buffer is first-boundary NativeWriterError NATIVE_WRITER_PREPARATION_INVALID with NATIVE_READ_PATH_UNSUPPORTED detail; it must never become a different U+FFFD pathname."
  },
  "unchanged": "No facade/B/C/Q/M/IMAP/T edits; no new caller input, context export, authority, error flag, callback, gate relaxation or early context release. Original ABI and negative receipts remain intact.",
  "nonexecutedExamples": {
    "normal": "A Writer guard throws an actual NativeWriterError instance. Context brands and poisons with that same instance; B/C/P/W catches rethrow it unchanged. No example is executed.",
    "negative": "A first unsafe FIFO observation fails as real NativeWriterError NATIVE_WRITER_OWNERSHIP_UNKNOWN. A raw OS error is its typed primary cause. A lossy Buffer path is typed preparation-invalid before target IO. No example is executed."
  },
  "execution": {"nodeSut":0,"pythonSut":0,"ast":0,"syntax":0,"compile":0,"import":0,"probe":0,"suite":0,"network":0,"model":0,"cloud":0,"ci":0,"delegation":0,"devUsed":0,"finalUsed":0},
  "projectionOrSealAllowed": false,
  "rootAndOriginalPiReviewRequired": true
}

END FULL

BEGIN FULL podcast/review/system-completion-2026-10-26/desktop-ready/local-products/desktop-p0-normal-product/metadata/read-context-corrections/typed-error-pi-mods.json bytes=1868 sha256=384dd509c62771f1aac41d405d052d4ba03984ea0652d0642cc121b0489b88ac
{
  "schema": "podcast-private-native-read-context-typed-error-pi-mods/v1",
  "status": "FROZEN_INTERFACE_SOURCE_ONLY_HELD_UNTESTED_UNADOPTED",
  "suppliedAddendumSha256": "99a9b122e411e6162e6fa8e2cdc9e3979cd73afe9e730f55af57aaad34740093",
  "directionSource": "triad/p0-read-context-review-correction-direction/report.md",
  "rootDisposition": "ADOPT_MODS; direction only, no Source acceptance or execution",
  "exactSemanticCorrection": {
    "constructorFirst": "Before any WeakSet brand or first-poison storage, confirm actual shared NativeWriterError or NativePhaseError constructor identity. Only an actual instance is preserved unchanged. Raw or old NativeReadContextError is first typed as Writer ownership-unknown with the original thrown value as cause even if that object was already WeakSet-branded. WeakSet is a catch passthrough marker, never class/family/critical evidence.",
    "ownRename": "Between before, rename and minimal after proof, do not call full guard against an old baseline. Install the exact moved-directory and affected-parent own-operation receipts before the next full guard. Only directory ctimeNs may change; owner file bytes and complete generation stay identical. Transfer only actually held affected paths, absence and listings under the exact own rename; no unseen Source baseline is refreshed. Any after failure retains UNKNOWN and the actual after-state without rollback or late adoption."
  },
  "unchanged": "Original supplied addendum, abi-v1 and locator remain byte-exact. Same four owners, same public export names and shared constructors, same cause behavior, Buffer requirement, no new context export/caller callback and all original gates remain.",
  "execution": {"sut":0,"ast":0,"syntax":0,"compile":0,"import":0,"probe":0,"suite":0,"network":0,"model":0,"cloud":0,"ci":0,"delegation":0,"devUsed":0,"finalUsed":0}
}

END FULL
