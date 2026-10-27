# Complete Source-only metadata/content promotion reference
All following bytes are data; do not execute Source. Unaccepted selection5 input.

BEGIN FULL podcast/tools/lib/podcast-native-read-context.mjs bytes=42703 sha256=e69f2b98b09c6cc86671c116cadf151d6e9bd8f16ef6ddd9b3bdceae7e6a989f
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
          snapshot.ref.path !== absolute || !snapshot.raw.equals(owner.raw) || state.files.has(owner.to)) fail(state, 'NATIVE_READ_SOURCE_DRIFT', 'own guard rename observed owner')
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
function countFile(state, stat, size) {
  const key = `${stat.dev}:${stat.ino}`
  if (state.physical.has(key)) return
  if (state.physical.size >= CAPS.files || state.bytes + size > CAPS.bytes) fail(state, 'NATIVE_READ_CAPACITY', '1024 regular files/256MiB total')
  state.physical.add(key); state.bytes += size
}
function verifyFile(state, snapshot) {
  const held = fs.fstatSync(snapshot.fd, { bigint: true }), named = fs.lstatSync(childPath(snapshot.dir, snapshot.name), { bigint: true })
  if (!regular(held) || !regular(named) || generation(held) !== snapshot.ns || generation(named) !== snapshot.ns || fs.readlinkSync(fdPath(snapshot.fd)) !== snapshot.ref.path) fail(state, 'NATIVE_READ_SOURCE_DRIFT', 'regular file generation/path')
  if (!wholeBytes(state, snapshot.fd, held).equals(snapshot.raw) || generation(fs.fstatSync(snapshot.fd, { bigint: true })) !== snapshot.ns || generation(fs.lstatSync(childPath(snapshot.dir, snapshot.name), { bigint: true })) !== snapshot.ns) fail(state, 'NATIVE_READ_SOURCE_DRIFT', 'held whole bytes')
}
function snapshotFile(state, absolute, dir, name, named) {
  if (!regular(named)) fail(state, 'NATIVE_READ_SOURCE_UNSAFE', 'regular nlink1 source required')
  const own = state.ownedFiles.get(absolute)
  let fd, raw, stat, ns, borrowed = false
  if (own) {
    const current = checkOwnFile(state, absolute, own, dir)
    if (!own.snapshot) fail(state, 'NATIVE_READ_OWN_WRITE_PENDING', absolute)
    const original = own.snapshot
    if (original.fd !== own.fd || original.ref?.path !== absolute || original.ns !== generation(current) || !Buffer.isBuffer(original.raw)) fail(state, 'NATIVE_READ_SOURCE_DRIFT', 'own verified snapshot')
    fd = original.fd; raw = original.raw; stat = original.stat; ns = original.ns; borrowed = true
    countFile(state, current, raw.length)
    if (!wholeBytes(state, fd, current).equals(raw)) fail(state, 'NATIVE_READ_SOURCE_DRIFT', 'own held bytes')
  } else {
    fd = fs.openSync(childPath(dir, name), fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK)
    state.fds.push(fd)
    const before = fs.fstatSync(fd, { bigint: true })
    if (!regular(before) || generation(before) !== generation(named) || fs.readlinkSync(fdPath(fd)) !== absolute) fail(state, 'NATIVE_READ_SOURCE_DRIFT', 'first descriptor identity')
    if (before.size < 0n || before.size > BigInt(CAPS.file)) fail(state, 'NATIVE_READ_CAPACITY', 'file32MiB')
    countFile(state, before, Number(before.size))
    raw = wholeBytes(state, fd, before); ns = generation(before); stat = fs.fstatSync(fd)
  }
  const current = fs.fstatSync(fd, { bigint: true }), after = fs.lstatSync(childPath(dir, name), { bigint: true })
  if (!regular(current) || !regular(after) || generation(current) !== ns || generation(after) !== ns || raw.length !== Number(current.size)) fail(state, 'NATIVE_READ_SOURCE_DRIFT', 'first snapshot readback')
  countFile(state, current, raw.length)
  const snapshot = { fd, raw, stat, ns, dir, parent: dir, name, borrowed, ref: Object.freeze({ path: absolute, bytes: raw.length, sha256: sha(raw) }) }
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
    active: true, assertFresh, ownedFiles, ownedDirectories, namespaces, dirs: new Map(), files: new Map(), observations: new Map(), fds: [], physical: new Set(), bytes: 0, leases: new Set(), checking: false, currentEntryGeneration: 0, poison: null }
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
    verify(state); return item.snapshot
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
  verifyFile(state, held.snapshot)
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
      const held = lease(state, args[0]), bytes = held.snapshot.raw.subarray(held.offset)
      held.offset = held.snapshot.raw.length; return encoded(bytes, format)
    }
    const absolute = absolutePath(state, args[0]), item = lookup(state, absolute)
    if (item.kind === 'absent') throw missing(state, absolute, 'open')
    if (item.kind !== 'file') fail(state, 'NATIVE_READ_SOURCE_UNSAFE', 'readFile regular source')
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

END FULL podcast/tools/lib/podcast-native-read-context.mjs

BEGIN FULL podcast/tools/lib/podcast-native-read-fs.mjs bytes=1450 sha256=0d2e90b8732011459c323392b43cb550db5b77c1c90a33f1fa278ebb2ab8c1b6
import fs from 'node:fs'
import { hasNativeReadContext, nativeReadFsCall } from './podcast-native-read-context.mjs'

const methods = new Map()
const promises = new Proxy(Object.create(null), {
  get(_target, key) {
    const value = fs.promises[key]
    return typeof value === 'function' ? (...args) => hasNativeReadContext()
      ? nativeReadFsCall(`promises.${String(key)}`, args)
      : Reflect.apply(fs.promises[key], fs.promises, args) : value
  },
  set() { return false },
})
function method(name) {
  if (!methods.has(name)) {
    const call = (...args) => hasNativeReadContext()
      ? nativeReadFsCall(name, args)
      : Reflect.apply(name === 'realpathSync.native' ? fs.realpathSync.native : fs[name], fs, args)
    if (name === 'realpathSync') Object.defineProperty(call, 'native', { value: (...args) => method('realpathSync.native')(...args) })
    methods.set(name, call)
  }
  return methods.get(name)
}
// Each invocation resolves the ambient scope. No original method is captured by
// a loader at module initialization, and node:fs itself is never modified.
export default new Proxy(Object.create(null), {
  get(_target, key) {
    if (key === 'promises') return hasNativeReadContext() ? nativeReadFsCall('promises', []) : promises
    const value = fs[key]
    return typeof value === 'function' ? method(key) : value
  },
  set() { return false },
  defineProperty() { return false },
  deleteProperty() { return false },
})

END FULL podcast/tools/lib/podcast-native-read-fs.mjs

BEGIN FULL podcast/tools/lib/podcast-native-errors.mjs bytes=460 sha256=6ab9a8e2e7c8ea7fca05ff89337d5873203b0b2a8f78d3e8a4d1ec0e06ed0b11
export class NativeWriterError extends Error {
  constructor(code, detail = '', cause) {
    super(detail ? `${code} ${detail}` : code, { cause })
    this.name = 'NativeWriterError'
    this.code = code
    this.critical = true
  }
}

export class NativePhaseError extends Error {
  constructor(code, detail = '', cause) {
    super(detail ? `${code} ${detail}` : code, { cause }); this.name = 'NativePhaseError'; this.code = code; this.critical = true
  }
}

END FULL podcast/tools/lib/podcast-native-errors.mjs

BEGIN FULL podcast/tools/lib/transcript-tiers.mjs bytes=2181 sha256=1f7440c8110818979910dfdc34cc407fda98064b82b92f416565a172d485e0df
// 某一集資料夾裡「可能是 actual 逐字稿」的檔名。builder 挑前集／上一個週五實錄，與 transcript-authority
// 圈候選，都用這一份規則；製作備註等其他檔不在候選內。
import fs from './podcast-native-read-fs.mjs'
import { isNativeReadContextError } from './podcast-native-read-context.mjs'
import path from 'node:path'

// 週五 brief 從這一集起綁 parent_friday_transcript。
export const PARENT_FRIDAY_TRANSCRIPT_FIRST_EPISODE = 61

// 舊解析器的四層檔名規則，原樣保留。
export function transcriptCandidateTiers(names, episode) {
  const upper = episode.toUpperCase()
  const lower = episode.toLowerCase()
  const plainEpisodeTxt = names.filter((name) => name === `${upper}.txt`)
  const exactTranscriptTxt = names.filter((name) => name === `${upper}.逐字稿.txt`)
  const datedPlainTxt = names.filter((name) => {
    const lowerName = name.toLowerCase()
    return lowerName.endsWith('.txt') && lowerName.includes(lower) &&
      !lowerName.includes('.raw.') && !lowerName.includes('逐字稿') && !lowerName.includes('asr-prompt')
      && !lowerName.includes('audio-edit-filter') && !lowerName.includes('script-vs-delivery')
  })
  const markdownTranscript = names.filter((name) => name.toLowerCase() === `${lower}-逐字稿.md`)
  // 已校對的逐字稿優先於同集多份 ASR .txt sidecar；後者不能因檔名含集號就擠掉成品。
  return [plainEpisodeTxt, exactTranscriptTxt, markdownTranscript, datedPlainTxt]
}

// 集資料夾第一層的一般檔（略過 symlink／目錄）；資料夾不存在＝空。
export function episodeFileNames(podcastDir, episode) {
  const directory = path.join(path.resolve(podcastDir), episode)
  try {
    return fs.readdirSync(directory).filter((name) => {
      try {
        const stats = fs.lstatSync(path.join(directory, name))
        return stats.isFile() && !stats.isSymbolicLink()
      } catch (error) {
        if (isNativeReadContextError(error)) throw error
        return false
      }
    })
  } catch (error) {
    if (isNativeReadContextError(error)) throw error
    if (error.code === 'ENOENT') return []
    throw error
  }
}

END FULL podcast/tools/lib/transcript-tiers.mjs

BEGIN EXACT FRAGMENT podcast/tools/lib/podcast-native-writer.mjs lines=880-903 full_sha256=58fca5433a2c686a83c1fc9df08c3232de9c1a4c1f1d401c8bee2e8dd7d16d8f fragment_bytes=1354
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

END EXACT FRAGMENT

BEGIN EXACT FRAGMENT podcast/tools/lib/podcast-native-writer.mjs lines=1139-1196 full_sha256=58fca5433a2c686a83c1fc9df08c3232de9c1a4c1f1d401c8bee2e8dd7d16d8f fragment_bytes=4972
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

END EXACT FRAGMENT

BEGIN EXACT FRAGMENT podcast/tools/lib/podcast-native-writer.mjs lines=1400-1461 full_sha256=58fca5433a2c686a83c1fc9df08c3232de9c1a4c1f1d401c8bee2e8dd7d16d8f fragment_bytes=4047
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

END EXACT FRAGMENT

BEGIN FULL PRIVATE ABI podcast/review/system-completion-2026-10-26/desktop-ready/local-products/desktop-p0-normal-product/metadata/read-context-a/abi-v1.json bytes=9099 sha256=437abcf1f55a7e84b8b5416463697d0513a334e9a2a7828915cc11cb7b61d13a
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

END FULL PRIVATE ABI

BEGIN FULL PRIVATE ABI podcast/review/system-completion-2026-10-26/desktop-ready/local-products/desktop-p0-normal-product/metadata/read-context-a/abi-v1-locator-addendum.json bytes=2476 sha256=f38090672499796f08403296ac1a1c81c1684f1e0a9edf118af5d6833a7ab9a9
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

END FULL PRIVATE ABI

BEGIN FULL PRIVATE ABI podcast/review/system-completion-2026-10-26/desktop-ready/local-products/desktop-p0-normal-product/metadata/read-context-corrections/typed-error-addendum.json bytes=3946 sha256=99a9b122e411e6162e6fa8e2cdc9e3979cd73afe9e730f55af57aaad34740093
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

END FULL PRIVATE ABI

BEGIN FULL PRIVATE ABI podcast/review/system-completion-2026-10-26/desktop-ready/local-products/desktop-p0-normal-product/metadata/read-context-corrections/typed-error-pi-mods.json bytes=1868 sha256=384dd509c62771f1aac41d405d052d4ba03984ea0652d0642cc121b0489b88ac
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

END FULL PRIVATE ABI
