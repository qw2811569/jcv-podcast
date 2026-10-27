import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { syncBuiltinESMExports } from 'node:module'
import childProcess from 'node:child_process'

// v3 is a new observer. The sealed v2 worker is never modified by this file.
const RealDate = Date
const names = ['openSync', 'closeSync', 'readSync', 'writeSync', 'writeFileSync', 'readFileSync',
  'fsyncSync', 'fdatasyncSync', 'mkdirSync', 'unlinkSync', 'fstatSync', 'lstatSync', 'readlinkSync', 'realpathSync',
  'renameSync', 'copyFileSync', 'readdirSync']
const native = Object.fromEntries(names.map(name => [name, fs[name].bind(fs)]))
let observerDepth = 0
const faultState = { primary: null, secondary: null, primaryThrown: false, secondaryThrown: false }
const observed = { boundaries: [], reads: [] }
let lastOwnedHandle, lastOwnedPermit
let writerErrorClass, phaseErrorClass
// Observer verification and protocol IO cannot recursively masquerade as product
// IO even when a Node helper internally calls another public fs binding.
const original = Object.fromEntries(names.map(name => [name, (...args) => {
  observerDepth++
  try { return native[name](...args) } finally { observerDepth-- }
}]))
const utc = () => new RealDate().toISOString()
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
const emit = event => original.writeSync(1, JSON.stringify({ ...event, pid: process.pid, realUtc: utc() }) + '\n')
let input
let installed = false
function waitByte() {
  const byte = Buffer.alloc(1); const deadline = RealDate.now() + 15000
  while (RealDate.now() < deadline) {
    try { if (original.readSync(0, byte, 0, 1, null) === 1) return byte.toString() }
    catch (error) { if (!['EAGAIN', 'EWOULDBLOCK', 'EINTR'].includes(error.code)) throw error }
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5)
  }
  throw new Error('test control pipe deadline')
}

export function bootstrapWorker() {
  if (input) throw new Error('worker bootstrap twice')
  // A synchronous IO barrier needs a nonblocking control fd; the parent also
  // owns a finite deadline and identity-checked kill/wait path.
  if (typeof process.stdin._handle?.setBlocking !== 'function') throw new Error('nonblocking control pipe unavailable')
  process.stdin._handle.setBlocking(false)
  input = JSON.parse(original.readFileSync(process.argv[2], 'utf8'))
  const stat = original.readFileSync('/proc/self/stat', 'utf8')
  const startTicks = stat.slice(stat.lastIndexOf(')') + 2).split(' ')[19]
  emit({ event: 'WORKER_READY', ppid: process.ppid, argv: process.argv, startTicks, observer: 'native-writer-io/v3' })
  waitByte()
  installObserver()
  if (input.syntheticNow) {
    const epoch = RealDate.parse(input.syntheticNow)
    if (!Number.isFinite(epoch)) throw new Error('bad test synthetic clock')
    globalThis.Date = class extends RealDate {
      constructor(...args) { super(...(args.length ? args : [epoch])) }
      static now() { return epoch }
    }
    emit({ event: 'TEST_CLOCK', syntheticNow: input.syntheticNow, actualNow: utc() })
  }
  return { input, emit, waitByte, original, RealDate, utc }
}

function installObserver() {
  if (installed) throw new Error('observer installed twice')
  installed = true
  const fdInfo = new Map(); const pending = []
  let barrierUsed = false; let fifoUsed = false
  function gap(operation, details = {}) {
    emit({ event: 'HARNESS_ERROR', origin: 'observer-gap', error: { name: 'ObserverGap', code: 'OBSERVER_GAP',
      message: 'legal IO is outside this observer: ' + operation }, operation, ...details })
  }
  // Resolve only the parent/name for pathname effects. An unlinked fd retains its
  // already observed name; it is never confused with a pathname reopened later.
  function normalized(value) {
    if (value instanceof URL) value = fileURLToPath(value)
    if (Buffer.isBuffer(value)) value = value.toString()
    if (typeof value !== 'string') return String(value)
    const anchored = /^\/proc\/(?:self|[0-9]+)\/fd\/([0-9]+)(?:\/(.*))?$/u.exec(value)
    if (anchored) {
      const prefix = value.slice(0, value.indexOf('/fd/') + 4) + anchored[1]
      try {
        const target = original.readlinkSync(prefix)
        return anchored[2] === undefined ? target : path.resolve(target, anchored[2])
      } catch (error) {
        emit({ event: 'IO_PATH_UNRESOLVED', suppliedPath: value, code: error.code })
        return path.resolve(value)
      }
    }
    const absolute = path.resolve(value)
    try { return path.join(original.realpathSync(path.dirname(absolute)), path.basename(absolute)) }
    catch { return absolute }
  }
  function roleOf(file) {
    if (input.probeRoot && file.startsWith(path.resolve(input.probeRoot) + path.sep)) return 'PROBE'
    if (/\/native-writer\/intent\.json$/u.test(file)) return 'INTENT'
    if (/\/native-writer\/active\.json$/u.test(file)) return 'ACTIVE'
    if (/\/native-writer\/requests\/[^/]+\/request\.json$/u.test(file)) return 'REQUEST'
    if (/\/native-writer\/requests\/[^/]+\/events\/[0-9]+\.json$/u.test(file)) return 'EVENT'
    if (/\/native-writer\/requests\/[^/]+\/records\/[0-9]+\.json$/u.test(file)) return 'RECORD'
    if (file === path.join(input.podcastDir, 'web-normal-authority-binding.json')) return 'BINDING'
    if (file === path.join(input.authorityRoot, 'authority.json')) return 'ANCHOR'
    if (/\/cowork\/brief\.research\.json$/u.test(file) || /\/cowork\/\.brief-.*\.tmp$/u.test(file)) return 'RESEARCH_BRIEF'
    if (/\/cowork\/source-freeze\.json(?:\.[^/]+\.tmp)?$/u.test(file)) return 'SOURCE_FREEZE'
    if (/\/cowork\/method-snapshots$/u.test(file)) return 'METHOD_DIRECTORY'
    if (/\/method-snapshots\/(?:manifest\.json|\.manifest-.*\.tmp)$/u.test(file)) return 'METHOD_MANIFEST'
    if (/\/method-snapshots\/[^/]+\.bin$/u.test(file)) return 'METHOD_SNAPSHOT'
    if (file.startsWith(path.resolve(input.outputRoot) + path.sep)) {
      if (/\/(?:manifest\.json|\.manifest[^/]*\.tmp)$/u.test(file)) return 'PACKET_MANIFEST'
      if (file.includes('/files/')) return 'PACKET_MEMBER'
      return 'PACKET_DIRECTORY'
    }
    if (file.startsWith(path.resolve(input.podcastDir) + path.sep)) return 'SOURCE'
    return null
  }
  function infoFor(fd, suppliedPath, flags) {
    let name = normalized(suppliedPath)
    try { name = original.readlinkSync('/proc/self/fd/' + fd) } catch {}
    const stat = original.fstatSync(fd)
    const writable = typeof flags === 'number' ? Boolean(flags & (fs.constants.O_WRONLY | fs.constants.O_RDWR)) :
      typeof flags === 'string' && /[wa+]/u.test(flags)
    return { fd, path: name, suppliedPath: typeof suppliedPath === 'string' ? suppliedPath : String(suppliedPath),
      role: roleOf(name), writable, directory: stat.isDirectory(), regular: stat.isFile(), dev: stat.dev, ino: stat.ino,
      mode: stat.mode, readGeneration: 0, writeGeneration: 0, readSnapshot: null, reads: [], dirty: false, lastWriteSha: null }
  }
  const publicInfo = item => ({ fd: item.fd, path: item.path, suppliedPath: item.suppliedPath, role: item.role,
    writable: item.writable, directory: item.directory, dev: item.dev, ino: item.ino, mode: item.mode,
    fd_kind: item.observerOnly ? 'observer-verification-only' : 'product-open',
    product_fd: item.observerOnly ? null : item.fd })
  function itemFor(fd) {
    if (!fdInfo.has(fd)) {
      try { fdInfo.set(fd, infoFor(fd, '/proc/self/fd/' + fd, 0)) } catch { return null }
    }
    return fdInfo.get(fd)
  }
  function boundary(role, point, details = {}) {
    const event = { event: 'IO_BOUNDARY', ...details, operation: input.operation, role, point }
    observed.boundaries.push(event); emit(event)
    const b = input.barrier
    const matches = b && b.role === role && b.point === point &&
      (!b.pathSuffix || String(details.path ?? details.target).endsWith(b.pathSuffix))
    if (matches) {
      b.observed = (b.observed ?? 0) + 1
      if (!barrierUsed && b.observed === (b.ordinal ?? 1)) {
        barrierUsed = true; emit({ event: 'BARRIER', ...event, event: 'BARRIER' }); waitByte()
      }
    }
    if (!faultState.primaryThrown && input.fault?.role === role && input.fault?.point === point) {
      faultState.primary = input.fault.sourceCritical && typeof writerErrorClass === 'function'
        ? new writerErrorClass('NATIVE_WRITER_INJECTED_PRIMARY', 'LOCAL_SYNTHETIC_SOURCE_CRITICAL')
        : Object.assign(new Error('P0_INJECTED_PRIMARY'), { code: 'P0_INJECTED_PRIMARY' })
      faultState.primaryThrown = true; emit({ event: 'FAULT_THROWN', which: 'primary', role, point, ...details })
      throw faultState.primary
    }
  }
  function secondaryAfterClose(item) {
    if (input.fault?.secondaryClose && faultState.primaryThrown && !faultState.secondaryThrown && item &&
      [input.podcastDir, input.authorityRoot, input.outputRoot].some(root => item.path === root || item.path.startsWith(root + path.sep))) {
      faultState.secondary = Object.assign(new Error('P0_INJECTED_CLOSE_SECONDARY'), { code: 'P0_INJECTED_CLOSE_SECONDARY' })
      faultState.secondaryThrown = true; emit({ event: 'FAULT_THROWN', which: 'secondary', phase: 'after-real-close', ...publicInfo(item) })
      throw faultState.secondary
    }
  }
  function beforeOpen(file, flags) {
    let physical = normalized(file)
    try { physical = original.realpathSync(file) } catch {}
    const writable = typeof flags === 'number' ? Boolean(flags & (fs.constants.O_WRONLY | fs.constants.O_RDWR)) :
      typeof flags === 'string' && /[wa+]/u.test(flags)
    const creates = typeof flags === 'number' ? Boolean(flags & fs.constants.O_CREAT) : typeof flags === 'string' && /[wa]/u.test(flags)
    const truncates = typeof flags === 'number' ? Boolean(flags & fs.constants.O_TRUNC) : typeof flags === 'string' && /w/u.test(flags)
    let exists = null
    try { original.lstatSync(file); exists = true } catch (error) {
      if (error.code === 'ENOENT') exists = false
      else if (roleOf(normalized(file))) gap('open-existence', { path: normalized(file), code: error.code })
    }
    const effect = truncates ? 'truncate' : creates && exists === false ? 'create' : 'none'
    if ((writable || creates || truncates) && roleOf(normalized(file))) boundary(roleOf(normalized(file)), 'BEFORE-OPEN', { path: normalized(file), flags,
      open_creates_flag: creates, open_truncates_flag: truncates, named_existed_before: exists, open_material_effect: effect })
    if (!fifoUsed && input.fifoSwap && physical === path.resolve(input.fifoSwap) && !writable) {
      fifoUsed = true
      emit({ event: 'FIFO_SWAP_READY', target: normalized(file), flags }); waitByte()
      emit({ event: 'FIFO_OPEN_ENTER', target: normalized(file), flags })
    }
  }
  function coldWrite(item, via) {
    if (!item?.role || !item.regular) return
    try {
      const before = original.fstatSync(item.fd)
      // This is explicitly observer cold verification of a real successful write,
      // never evidence that the PRODUCT read its bytes back.
      const bytes = original.readFileSync('/proc/self/fd/' + item.fd)
      const after = original.fstatSync(item.fd)
      if (before.dev !== item.dev || before.ino !== item.ino || before.size !== after.size || bytes.length !== after.size) {
        gap('write-snapshot-drift', publicInfo(item)); return
      }
      const digest = sha(bytes)
      // Generic temporary filenames are classified from actual written bytes,
      // not by demanding one pathname-writing strategy from the product.
      try {
        const value = JSON.parse(bytes)
        if (value.schema === 'podcast-native-phase-packet/v1') item.role = 'PACKET_MANIFEST'
        else if (value.schema_version === 'podcast-source-freeze/v1') item.role = 'SOURCE_FREEZE'
        else if (value.phase === 'research' && Array.isArray(value.required_inputs)) item.role = 'RESEARCH_BRIEF'
        else if (typeof value.brief_sha256 === 'string' && Array.isArray(value.inputs)) item.role = 'METHOD_MANIFEST'
      } catch {}
      if (item.lastWriteSha !== digest) {
        emit({ event: 'IO_WRITE', ...publicInfo(item), via, evidence_kind: 'observer-cold-after-product-write',
          bytes: bytes.length, sha256: digest, rawBase64: bytes.toString('base64') })
        item.lastWriteSha = digest
      }
    } catch (error) { gap('write-snapshot', { ...publicInfo(item), code: error.code }) }
  }
  function recordWrite(fd, bytesWritten, via, complete = false) {
    const item = itemFor(fd)
    if (!item?.role) return
    item.writeGeneration++; item.reads = []; item.readSnapshot = null
    if (!Number.isSafeInteger(bytesWritten) || bytesWritten < 0) gap('write-byte-count', { ...publicInfo(item), via })
    item.dirty = true
    emit({ event: 'IO_WRITE_CHUNK', ...publicInfo(item), via, bytesWritten })
    if (complete) coldWrite(item, via)
  }
  function fdReadFact(item, via) {
    if (!item?.role || !item.regular) return null
    try {
      const stat = original.fstatSync(item.fd, { bigint: true })
      const info = original.readFileSync('/proc/self/fdinfo/' + item.fd, 'utf8')
      const match = /^pos:[ \t]*([0-9]+)$/mu.exec(info)
      const position = match ? Number(match[1]) : NaN
      const size = Number(stat.size)
      if (!stat.isFile() || !Number.isSafeInteger(position) || !Number.isSafeInteger(size)) throw Error('unobservable regular fd position/size')
      return { position, size, signature: [stat.dev, stat.ino, stat.size, stat.mtimeNs, stat.ctimeNs].map(String).join(':'),
        write_generation: item.writeGeneration }
    } catch (error) { gap('actual-fd-position', { ...publicInfo(item), via, message: error.message }); return null }
  }
  function recordRead(item, bytes, position, via, before) {
    if (!item?.role || !item.regular) return
    const after = fdReadFact(item, via)
    if (!before || !after) { item.reads = []; item.readSnapshot = null; return }
    const implicit = position === null || position === undefined
    const offset = implicit ? before.position : Number(position)
    if (!Number.isSafeInteger(offset) || offset < 0 || before.signature !== after.signature ||
      before.write_generation !== after.write_generation || after.position !== (implicit ? before.position + bytes.length : before.position)) {
      item.reads = []; item.readSnapshot = null
      gap('read-position-or-generation-drift', { ...publicInfo(item), via, supplied_position: position, before, after }); return
    }
    const snapshot = before.signature + ':' + before.write_generation
    if (item.readSnapshot !== snapshot) { item.readGeneration++; item.reads = []; item.readSnapshot = snapshot }
    for (const previous of item.reads) {
      const start = Math.max(previous.offset, offset), end = Math.min(previous.offset + previous.bytes.length, offset + bytes.length)
      if (end > start && !previous.bytes.subarray(start - previous.offset, end - previous.offset).equals(bytes.subarray(start - offset, end - offset))) {
        item.reads = []; item.readSnapshot = null
        gap('same-generation-read-overlap-drift', { ...publicInfo(item), via }); return
      }
    }
    item.reads.push({ offset, bytes: Buffer.from(bytes) })
    emit({ event: 'IO_READ_CHUNK', ...publicInfo(item), via, offset, bytes: bytes.length, sha256: sha(bytes),
      supplied_position: position, actual_position_before: before.position, actual_position_after: after.position,
      read_generation: item.readGeneration, write_generation: item.writeGeneration, snapshot_signature: before.signature })
    const stat = original.fstatSync(item.fd)
    if (!stat.isFile() || stat.dev !== item.dev || stat.ino !== item.ino) { gap('read-fd-drift', publicInfo(item)); return }
    // Only bytes actually returned to product code may cover this snapshot.
    const rows = [...item.reads].sort((a, b) => a.offset - b.offset)
    let end = 0; const output = []
    for (const row of rows) {
      if (row.offset > end) break
      const skip = end - row.offset
      if (skip < row.bytes.length) { const part = row.bytes.subarray(skip); output.push(part); end += part.length }
    }
    if (end === stat.size) {
      const raw = Buffer.concat(output)
      emit({ event: 'IO_READ', ...publicInfo(item), via, evidence_kind: 'product-returned-complete-bytes',
        bytes: raw.length, sha256: sha(raw), rawBase64: raw.toString('base64'), read_generation: item.readGeneration,
        write_generation: item.writeGeneration, snapshot_signature: before.signature })
      observed.reads.push({ role: item.role, path: item.path, bytes: raw.length, sha256: sha(raw) })
      boundary(item.role, 'PRODUCT-READBACK', { ...publicInfo(item), bytes: raw.length, sha256: sha(raw) })
      item.reads = []
    }
  }
  function returnedBytes(value, encoding) {
    if (Buffer.isBuffer(value)) return value
    if (ArrayBuffer.isView(value)) return Buffer.from(value.buffer, value.byteOffset, value.byteLength)
    if (typeof value === 'string') return Buffer.from(value, typeof encoding === 'string' ? encoding : encoding?.encoding ?? 'utf8')
    return null
  }
  function syncComplete(fd, via) {
    const item = itemFor(fd)
    if (!item) return
    const dataOnly = via === 'fdatasyncSync' || via === 'FileHandle.datasync'
    const kind = dataOnly ? 'fdatasync' : 'fsync'
    if (!item.directory && item.role) {
      if (item.dirty) coldWrite(item, via)
      pending.push({ role: item.role, parent: path.dirname(item.path), kind: 'write', path: item.path })
      boundary(item.role, dataOnly ? 'FILE-FDATASYNC' : 'FILE-FSYNC', { ...publicInfo(item), via, sync_kind: kind })
    } else if (item.directory) {
      const rows = pending.filter(row => row.parent === item.path)
      if (!dataOnly) for (let at = pending.length - 1; at >= 0; at--) if (pending[at].parent === item.path) pending.splice(at, 1)
      for (const row of rows) boundary(row.role, row.kind === 'unlink'
        ? (dataOnly ? 'UNLINK-DIR-FDATASYNC' : 'UNLINK-DIR-FSYNC') : (dataOnly ? 'DIR-FDATASYNC' : 'DIR-FSYNC'),
      { ...publicInfo(item), target: row.path, path: row.path, via, sync_kind: kind })
    }
  }
  function readSpec(args, resultBuffer) {
    const options = args[1] && typeof args[1] === 'object' ? args[1] : null
    if (ArrayBuffer.isView(args[0])) return { buffer: resultBuffer ?? args[0], offset: options ? options.offset ?? 0 : args[1] ?? 0,
      position: options ? options.position : args[3] }
    const first = args[0] ?? {}
    return { buffer: resultBuffer ?? first.buffer, offset: first.offset ?? 0, position: first.position }
  }
  function pathItem(file) {
    const fd = original.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NONBLOCK)
    return { ...infoFor(fd, file, 0), observerOnly: true }
  }
  function pathnameBefore(file) {
    const name = normalized(file)
    if (!roleOf(name)) return null
    const suppliedPath = file instanceof URL ? fileURLToPath(file) : Buffer.isBuffer(file) ? file.toString() : String(file)
    const alias = /^\/proc\/(self|[0-9]+)\/fd\/([0-9]+)$/u.exec(suppliedPath)
    const selfAlias = alias && (alias[1] === 'self' || alias[1] === String(process.pid))
    const facts = stat => ({ dev: Number(stat.dev), ino: Number(stat.ino), mode: Number(stat.mode),
      uid: Number(stat.uid), gid: Number(stat.gid), size: Number(stat.size), nlink: Number(stat.nlink),
      mtimeNs: String(stat.mtimeNs), ctimeNs: String(stat.ctimeNs), regular: stat.isFile(),
      directory: stat.isDirectory(), symlink: stat.isSymbolicLink(),
      signature: ['dev', 'ino', 'mode', 'uid', 'gid', 'size', 'nlink', 'mtimeNs', 'ctimeNs'].map(key => String(stat[key])).join(':') })
    try {
      if (!selfAlias) return { name, suppliedPath, identity_kind: 'pathname', ...facts(original.lstatSync(file, { bigint: true })) }
      const fd = Number(alias[2]), item = fdInfo.get(fd)
      // This is a pathname read through a known held product fd, not a product
      // read on that fd's current offset. No observer cold-read supplies bytes.
      if (!item || item.observerOnly) throw Error('self fd alias has no observed live product open')
      const held = facts(original.fstatSync(fd, { bigint: true }))
      const value = { name, suppliedPath, identity_kind: 'self-fd-alias', alias_fd: fd, ...held,
        proc_link: facts(original.lstatSync(file, { bigint: true })), link_target: original.readlinkSync(file),
        named: facts(original.lstatSync(name, { bigint: true })),
        binding: { fd: item.fd, path: item.path, dev: item.dev, ino: item.ino,
          read_generation: item.readGeneration, write_generation: item.writeGeneration } }
      Object.defineProperty(value, 'sourceItem', { value: item })
      return value
    } catch (error) {
      return { name, suppliedPath, identity_kind: selfAlias ? 'self-fd-alias' : 'pathname', regular: false,
        error: { name: error.name, code: error.code, message: error.message } }
    }
  }
  function pathnameRead(before, file, bytes, via) {
    if (!before) return
    const after = pathnameBefore(file)
    const aliasValid = value => value.identity_kind !== 'self-fd-alias' || value.proc_link?.symlink === true &&
      value.named?.regular === true && value.signature === value.named.signature && value.link_target === value.name &&
      value.binding?.fd === value.alias_fd && value.binding.path === value.name &&
      value.binding.dev === value.dev && value.binding.ino === value.ino
    if (!bytes || !after || !before.regular || !after.regular || before.name !== after.name ||
        before.identity_kind !== after.identity_kind || before.signature !== after.signature ||
        !Number.isSafeInteger(after.size) || bytes.length !== after.size || !aliasValid(before) || !aliasValid(after) ||
        before.identity_kind === 'self-fd-alias' && (before.sourceItem !== after.sourceItem ||
          before.alias_fd !== after.alias_fd || before.link_target !== after.link_target ||
          before.binding.read_generation !== after.binding.read_generation || before.binding.write_generation !== after.binding.write_generation)) {
      gap('pathname-read-identity-or-completeness', { path: before.name, suppliedPath: before.suppliedPath, via,
        returned_bytes: bytes?.length ?? null, before, after }); return
    }
    emit({ event: 'IO_READ', path: before.name, suppliedPath: before.suppliedPath, role: roleOf(before.name),
      fd: null, product_fd: null, fd_kind: 'pathname-return-before-after', dev: before.dev, ino: before.ino, via,
      pathname_identity_kind: before.identity_kind, before, after,
      evidence_kind: 'product-returned-complete-bytes', bytes: bytes.length, sha256: sha(bytes), rawBase64: bytes.toString('base64') })
  }
  fs.openSync = function(file, flags, ...rest) {
    if (observerDepth) return original.openSync(file, flags, ...rest)
    beforeOpen(file, flags)
    const fd = original.openSync(file, flags, ...rest); const item = infoFor(fd, file, flags)
    fdInfo.set(fd, item)
    if (item.role) emit({ event: 'IO_OPEN', ...publicInfo(item), flags })
    return fd
  }
  fs.closeSync = function(fd) {
    if (observerDepth) return original.closeSync(fd)
    const item = itemFor(fd)
    try { const value = original.closeSync(fd); secondaryAfterClose(item); return value } finally { fdInfo.delete(fd) }
  }
  fs.writeSync = function(fd, ...args) {
    if (observerDepth) return original.writeSync(fd, ...args)
    const item = itemFor(fd); if (item?.role) boundary(item.role, 'BEFORE-WRITE', publicInfo(item))
    const count = original.writeSync(fd, ...args); recordWrite(fd, count, 'writeSync'); return count
  }
  fs.readSync = function(fd, ...args) {
    if (observerDepth) return original.readSync(fd, ...args)
    const item = itemFor(fd), spec = readSpec(args), before = fdReadFact(item, 'readSync')
    const count = original.readSync(fd, ...args)
    if (spec.buffer) recordRead(item, returnedBytes(spec.buffer).subarray(spec.offset, spec.offset + count), spec.position, 'readSync', before)
    else if (itemFor(fd)?.role) gap('readSync-overload', publicInfo(itemFor(fd)))
    return count
  }
  fs.fsyncSync = function(fd) { const result = original.fsyncSync(fd); if (!observerDepth) syncComplete(fd, 'fsyncSync'); return result }
  fs.fdatasyncSync = function(fd) { const result = original.fdatasyncSync(fd); if (!observerDepth) syncComplete(fd, 'fdatasyncSync'); return result }
  fs.writeFileSync = function(file, value, ...rest) {
    if (observerDepth) return original.writeFileSync(file, value, ...rest)
    const callRole = typeof file === 'number' ? itemFor(file)?.role : roleOf(normalized(file))
    if (callRole) emit({ event: 'IO_WRITE_CALL', role: callRole, path: typeof file === 'number' ? itemFor(file).path : normalized(file), via: 'writeFileSync' })
    if (typeof file !== 'number') beforeOpen(file, typeof rest[0] === 'object' ? rest[0]?.flag ?? 'w' : 'w')
    const result = original.writeFileSync(file, value, ...rest)
    if (typeof file === 'number') recordWrite(file, returnedBytes(value, rest[0])?.length, 'writeFileSync', true)
    else if (roleOf(normalized(file))) {
      const returned = returnedBytes(value, rest[0])
      if (!returned) gap('writeFileSync-path-input', { path: normalized(file) })
      else emit({ event: 'IO_WRITE_CHUNK', role: roleOf(normalized(file)), path: normalized(file), via: 'writeFileSync-path',
        fd: null, product_fd: null, fd_kind: 'pathname-api-return', bytesWritten: returned.length })
      const item = pathItem(file)
      try { item.dirty = true; coldWrite(item, 'writeFileSync-path') }
      finally { original.closeSync(item.fd) }
      // No implicit open/fsync is invented. A later actual sync must be observed.
      if (rest[0]?.flush) gap('writeFileSync-internal-flush', { path: normalized(file) })
    }
    return result
  }
  fs.readFileSync = function(file, ...rest) {
    if (observerDepth) return original.readFileSync(file, ...rest)
    const before = typeof file === 'number' ? null : pathnameBefore(file)
    const fdBefore = typeof file === 'number' ? fdReadFact(itemFor(file), 'readFileSync') : null
    const value = original.readFileSync(file, ...rest); const bytes = returnedBytes(value, rest[0])
    if (typeof file === 'number') { if (bytes) recordRead(itemFor(file), bytes, null, 'readFileSync', fdBefore) }
    else pathnameRead(before, file, bytes, 'readFileSync-path')
    return value
  }
  function created(file, existed) {
    if (existed) return
    const name = normalized(file)
    if (/\/native-writer$/u.test(name)) boundary('BOOTSTRAP', 'CREATED', { path: name, suppliedPath: String(file) })
    const role = roleOf(name)
    if (role) { emit({ event: 'IO_MKDIR', role, path: name, suppliedPath: String(file) }); pending.push({ role, parent: path.dirname(name), path: name, kind: 'mkdir' }); boundary(role, 'AFTER-MKDIR', { path: name }) }
  }
  function existed(file) {
    try { original.lstatSync(file); return true } catch (error) { if (error.code === 'ENOENT') return false; throw error }
  }
  fs.mkdirSync = function(file, ...rest) {
    if (observerDepth) return original.mkdirSync(file, ...rest)
    const before = existed(file); const result = original.mkdirSync(file, ...rest); created(file, before); return result
  }
  function unlinked(name, suppliedPath) {
    const role = roleOf(name)
    if (role) { pending.push({ role, parent: path.dirname(name), kind: 'unlink', path: name }); boundary(role, 'AFTER-UNLINK', { path: name, suppliedPath: String(suppliedPath) }) }
  }
  fs.unlinkSync = function(file) {
    if (observerDepth) return original.unlinkSync(file)
    const name = normalized(file) // Resolve the still-live parent fd BEFORE unlink.
    if (roleOf(name)) boundary(roleOf(name), 'BEFORE-UNLINK', { path: name })
    const result = original.unlinkSync(file); unlinked(name, file); return result
  }
  const promises = fs.promises
  const asyncOriginal = Object.fromEntries(['open', 'mkdir', 'unlink', 'readFile', 'writeFile'].map(name => [name, promises[name].bind(promises)]))
  promises.open = async function(file, flags, ...rest) {
    beforeOpen(file, flags)
    const handle = await asyncOriginal.open(file, flags, ...rest)
    const fd = handle.fd; const item = infoFor(fd, file, flags); fdInfo.set(fd, item)
    if (item.role) emit({ event: 'IO_OPEN', ...publicInfo(item), flags })
    const operations = Object.fromEntries(['sync', 'datasync', 'close', 'readFile', 'writeFile', 'read', 'write', 'readv', 'writev']
      .map(name => [name, handle[name].bind(handle)]))
    handle.sync = async () => { const result = await operations.sync(); syncComplete(fd, 'FileHandle.sync'); return result }
    handle.datasync = async () => { const result = await operations.datasync(); syncComplete(fd, 'FileHandle.datasync'); return result }
    handle.write = async (...args) => { const result = await operations.write(...args); recordWrite(fd, result.bytesWritten, 'FileHandle.write'); return result }
    handle.writeFile = async (...args) => { const result = await operations.writeFile(...args); recordWrite(fd, returnedBytes(args[0], args[1])?.length, 'FileHandle.writeFile', true); return result }
    handle.read = async (...args) => {
      const before = fdReadFact(item, 'FileHandle.read')
      const result = await operations.read(...args); const spec = readSpec(args, result.buffer)
      recordRead(item, returnedBytes(result.buffer).subarray(spec.offset, spec.offset + result.bytesRead), spec.position, 'FileHandle.read', before); return result
    }
    handle.readFile = async (...args) => {
      const before = fdReadFact(item, 'FileHandle.readFile')
      const value = await operations.readFile(...args); const bytes = returnedBytes(value, args[0])
      if (bytes) recordRead(item, bytes, null, 'FileHandle.readFile', before); else if (item.role) gap('FileHandle.readFile-result', publicInfo(item))
      return value
    }
    for (const name of ['readv', 'writev']) handle[name] = async (...args) => {
      if (item.role) gap('FileHandle.' + name, publicInfo(item))
      return operations[name](...args)
    }
    for (const name of ['appendFile', 'truncate', 'createReadStream', 'createWriteStream']) {
      const operation = handle[name].bind(handle)
      handle[name] = function(...args) { if (item.role) gap('FileHandle.' + name, publicInfo(item)); return operation(...args) }
    }
    handle.close = async () => { try { const value = await operations.close(); secondaryAfterClose(item); return value } finally { fdInfo.delete(fd) } }
    return handle
  }
  promises.mkdir = async function(file, ...rest) { const before = existed(file); const result = await asyncOriginal.mkdir(file, ...rest); created(file, before); return result }
  promises.unlink = async function(file) { const name = normalized(file); if (roleOf(name)) boundary(roleOf(name), 'BEFORE-UNLINK', { path: name }); const result = await asyncOriginal.unlink(file); unlinked(name, file); return result }
  promises.readFile = async function(file, ...args) {
    if (typeof file?.readFile === 'function') return file.readFile(...args)
    const before = pathnameBefore(file)
    const value = await asyncOriginal.readFile(file, ...args)
    pathnameRead(before, file, returnedBytes(value, args[0]), 'promises.readFile')
    return value
  }
  promises.writeFile = async function(file, ...args) {
    if (typeof file?.writeFile === 'function') return file.writeFile(...args)
    if (roleOf(normalized(file))) emit({ event: 'IO_WRITE_CALL', role: roleOf(normalized(file)), path: normalized(file), via: 'promises.writeFile' })
    beforeOpen(file, typeof args[1] === 'object' ? args[1]?.flag ?? 'w' : 'w')
    const result = await asyncOriginal.writeFile(file, ...args)
    if (roleOf(normalized(file))) {
      const returned = returnedBytes(args[0], args[1])
      if (!returned) gap('promises.writeFile-path-input', { path: normalized(file) })
      else emit({ event: 'IO_WRITE_CHUNK', role: roleOf(normalized(file)), path: normalized(file), via: 'promises.writeFile-path',
        fd: null, product_fd: null, fd_kind: 'pathname-api-return', bytesWritten: returned.length })
      const item = pathItem(file)
      try { item.dirty = true; coldWrite(item, 'promises.writeFile') }
      finally { original.closeSync(item.fd) }
      if (args[1]?.flush) gap('promises.writeFile-internal-flush', { path: normalized(file) })
    }
    return result
  }
  // Detect unsupported but legal alternatives explicitly. They are HARNESS /
  // OBSERVER_GAP, never silent NOT_REACHED or a demand to rewrite product IO.
  for (const name of ['open', 'read', 'write', 'readFile', 'writeFile', 'fsync', 'fdatasync', 'readv', 'writev',
    'readvSync', 'writevSync', 'createReadStream', 'createWriteStream', 'rename', 'copyFile']) {
    const operation = fs[name].bind(fs)
    fs[name] = function(first, ...args) {
      if (observerDepth) return operation(first, ...args)
      const item = typeof first === 'number' ? itemFor(first) : null
      const targetRole = ['rename', 'renameSync', 'copyFile', 'copyFileSync'].includes(name) ? roleOf(normalized(args[0])) : null
      if (item?.role || targetRole || typeof first !== 'number' && roleOf(normalized(first))) gap(name, item ? publicInfo(item) : { path: normalized(first) })
      return operation(first, ...args)
    }
  }
  function renamed(from, to, via) {
    const target = normalized(to), role = roleOf(target)
    if (role) {
      pending.push({ role, parent: path.dirname(target), kind: 'write', path: target })
      boundary(role, 'AFTER-RENAME', { path: target, from: normalized(from), via })
    }
  }
  fs.renameSync = function(from, to, ...rest) {
    if (!observerDepth && roleOf(normalized(to))) boundary(roleOf(normalized(to)), 'BEFORE-RENAME', { path: normalized(to), from: normalized(from) })
    const result = original.renameSync(from, to, ...rest)
    if (!observerDepth) renamed(from, to, 'renameSync')
    return result
  }
  const renameAsync = promises.rename.bind(promises)
  promises.rename = async function(from, to, ...rest) {
    if (roleOf(normalized(to))) boundary(roleOf(normalized(to)), 'BEFORE-RENAME', { path: normalized(to), from: normalized(from) })
    const result = await renameAsync(from, to, ...rest); renamed(from, to, 'promises.rename'); return result
  }
  fs.copyFileSync = function(from, to, ...rest) {
    const role = roleOf(normalized(to))
    if (role) boundary(role, 'BEFORE-COPY', { path: normalized(to), source: normalized(from), copy_flags: rest[0] ?? 0 })
    const result = original.copyFileSync(from, to, ...rest)
    const target = normalized(to)
    if (role) {
      emit({ event: 'IO_COPY', role, path: target, source: normalized(from), via: 'copyFileSync' })
      pending.push({ role, parent: path.dirname(target), path: target, kind: 'write' })
    }
    return result
  }
  for (const name of ['appendFile', 'appendFileSync', 'truncate', 'truncateSync', 'ftruncate', 'ftruncateSync', 'cp', 'cpSync']) {
    const operation = fs[name].bind(fs)
    fs[name] = function(first, ...args) {
      if (observerDepth) return operation(first, ...args)
      const item = typeof first === 'number' ? itemFor(first) : null
      if (item?.role || typeof first !== 'number' && roleOf(normalized(first)) || name.startsWith('cp') && roleOf(normalized(args[0]))) {
        gap(name, item ? publicInfo(item) : { path: normalized(first) })
      }
      return operation(first, ...args)
    }
  }
  for (const name of ['copyFile', 'cp', 'appendFile', 'truncate']) {
    const operation = promises[name].bind(promises)
    promises[name] = async function(first, ...args) {
      if (roleOf(normalized(first)) || ['copyFile', 'cp'].includes(name) && roleOf(normalized(args[0]))) gap('promises.' + name, { path: normalized(first) })
      return operation(first, ...args)
    }
  }
  // Builtin named ESM bindings must see the same observers as default fs imports.
  syncBuiltinESMExports()
}


function serialized(error, seen = new Set()) {
  if (!error || seen.has(error)) return null
  seen.add(error)
  return { name: error.name, code: error.code, critical: error.critical, message: String(error.message ?? error),
    stack: error.stack, is_injected_primary: error === faultState.primary, is_injected_secondary: error === faultState.secondary,
    instanceof_native_writer_error: typeof writerErrorClass === 'function' && error instanceof writerErrorClass,
    instanceof_native_phase_error: typeof phaseErrorClass === 'function' && error instanceof phaseErrorClass,
    has_own_cause: Object.hasOwn(error, 'cause'), cause_is_error: error.cause instanceof Error,
    cause: serialized(error.cause, seen) }
}
function shape(value, seen = new Set()) {
  if (value === null || typeof value !== 'object' || seen.has(value)) return { type: value === null ? 'null' : typeof value }
  seen.add(value)
  return { type: Array.isArray(value) ? 'array' : 'object', frozen: Object.isFrozen(value),
    properties: Reflect.ownKeys(value).map(key => {
      const d = Object.getOwnPropertyDescriptor(value, key)
      return { key: typeof key === 'symbol' ? { symbol: String(key) } : key, enumerable: d.enumerable,
        getter: typeof d.get === 'function', setter: typeof d.set === 'function',
        ...(Object.hasOwn(d, 'value') ? { value: shape(d.value, seen) } : {}) }
    }) }
}
function fdCensus() {
  const rows = []
  for (const n of original.readdirSync('/proc/self/fd')) {
    try {
      const target = original.readlinkSync('/proc/self/fd/' + n)
      if ([input.podcastDir, input.authorityRoot, input.outputRoot].some(root => target === root || target.startsWith(root + '/'))) rows.push({ fd: Number(n), target })
    } catch {}
  }
  return rows
}
async function load(relative, names) {
  const file = fileURLToPath(new URL(relative, import.meta.url))
  emit({ event: 'CAPABILITY_ATTEMPT', module: relative, path: file, required: names, exists: fs.existsSync(file) })
  if (!fs.existsSync(file)) return null
  let namespace
  try { namespace = await import(relative) }
  catch (error) { emit({ event: 'HARNESS_ERROR', error: { code: error.code, message: 'existing module has missing/broken runtime closure: ' + relative, cause: serialized(error) } }); throw error }
  emit({ event: 'CAPABILITY_NAMESPACE', module: relative, exports: Object.keys(namespace).sort() })
  if (relative === '../lib/podcast-native-writer.mjs') writerErrorClass = namespace.NativeWriterError
  if (relative === '../lib/podcast-native-phases.mjs') phaseErrorClass = namespace.NativePhaseError
  if (names.some(name => typeof namespace[name] !== 'function')) return null
  return namespace
}
function missing(module, names) { return { status: 'NOT_REACHED', capability_attempt: { module, names } } }
async function api(name, action) {
  emit({ event: 'API_ENTER', name, utc: new RealDate().toISOString() })
  try {
    const returned = action()
    emit({ event: 'API_CALL_KIND', name, thenable: Boolean(returned && typeof returned.then === 'function') })
    const value = await returned; emit({ event: 'API_RETURN', name, value, shape: shape(value) }); return value
  }
  catch (error) { emit({ event: 'API_THROW', name, error: serialized(error) }); throw error }
}
function checkpoint(name) {
  emit({ event: 'CHECKPOINT', role: 'CONTROL', point: name })
  if (input.barrier?.role === 'CONTROL' && input.barrier?.point === name) { emit({ event: 'BARRIER', role: 'CONTROL', point: name }); waitByte() }
}
function observeSubprocesses() {
  const sync = childProcess.spawnSync.bind(childProcess), asyncSpawn = childProcess.spawn.bind(childProcess)
  const guard = command => {
    if (['claude', 'codex', 'gemini'].includes(path.basename(String(command)))) {
      emit({ event: 'HARNESS_ERROR', error: { message: 'a model command is forbidden in this synthetic P0 suite' } })
      throw Object.assign(new Error('P0_MODEL_COMMAND_FORBIDDEN'), { fixture_failure: true })
    }
  }
  childProcess.spawnSync = function(command, args, options) {
    guard(command); const started = new RealDate().toISOString()
    const result = sync(command, args, options)
    emit({ event: 'SUBPROCESS_SYNC', requested_argv: [command, ...(args ?? [])], pid: result.pid, started_utc: started,
      ended_utc: new RealDate().toISOString(), status: result.status, signal: result.signal,
      stdout_base64: result.stdout == null ? null : Buffer.from(result.stdout).toString('base64'),
      stderr_base64: result.stderr == null ? null : Buffer.from(result.stderr).toString('base64'), error: serialized(result.error),
      actual_kernel_argv: null, observation: 'synchronous builtin returned after wait; requested argv is not a cold /proc sample' })
    return result
  }
  childProcess.spawn = function(command, args, options) {
    guard(command); const child = asyncSpawn(command, args, options)
    const out = [], err = []
    const tee = (stream, into) => {
      if (!stream) return
      const push = stream.push
      stream.push = function(bytes, ...rest) { if (bytes !== null) into.push(Buffer.from(bytes)); return push.call(this, bytes, ...rest) }
    }
    tee(child.stdout, out); tee(child.stderr, err)
    emit({ event: 'SUBPROCESS_SPAWN', requested_argv: [command, ...(args ?? [])], pid: child.pid, utc: new RealDate().toISOString() })
    child.once('close', (code, signal) => emit({ event: 'SUBPROCESS_CLOSE', pid: child.pid, code, signal,
      stdout_base64: Buffer.concat(out).toString('base64'), stderr_base64: Buffer.concat(err).toString('base64'),
      stdout_was_pipe: Boolean(child.stdout), stderr_was_pipe: Boolean(child.stderr), utc: new RealDate().toISOString() }))
    return child
  }
  syncBuiltinESMExports()
}
function safeFile(root, relative) {
  if (path.isAbsolute(relative) || relative.split('/').some(part => !part || part === '.' || part === '..')) throw Error('golden unsafe source path')
  let file = root
  for (const part of relative.split('/')) {
    file = path.join(file, part)
    try { if (original.lstatSync(file).isSymbolicLink()) throw Error('golden source symlink') } catch (error) { if (error.code !== 'ENOENT') throw error }
  }
  return file
}
async function producer(write = true) {
  const { buildCoworkBrief, writeCoworkBrief } = await import('../build-cowork-brief.mjs')
  const { checkCoworkBrief } = await import('../check-cowork-brief.mjs')
  const { freezeResearchSources } = await import('../lib/podcast-source-freeze.mjs')
  const brief = buildCoworkBrief({ podcastDir: input.podcastDir, episodeArg: input.ep, phase: 'research' })
  if (!write) return { brief }
  const written = writeCoworkBrief({ podcastDir: input.podcastDir, brief })
  const checked = checkCoworkBrief({ podcastDir: input.podcastDir, episodeArg: input.ep, phase: 'research' })
  if (!checked.ok) throw Object.assign(new Error('original raw golden checker failed: ' + checked.errors.join('\n')), { fixture_failure: true })
  const registry = JSON.parse(original.readFileSync(path.join(input.podcastDir, 'episode-registry.json'), 'utf8'))
  const steps = []
  const frozen = freezeResearchSources({ root: input.podcastDir, episode: input.ep, entry: registry.episodes[input.ep],
    windowId: 'LOCAL_SYNTHETIC_P0_CONTROL', attempt: 1,
    sourceFreezeFile: safeFile(input.podcastDir, input.ep + '/cowork/source-freeze.json'), safeFile,
    fingerprint: (root, relative) => {
      const file = safeFile(root, relative)
      try { return sha(original.readFileSync(file)) } catch (error) { if (error.code === 'ENOENT') return null; throw error }
    }, record: (label, value) => steps.push({ label, value }) })
  const rechecked = checkCoworkBrief({ podcastDir: input.podcastDir, episodeArg: input.ep, phase: 'research' })
  if (!rechecked.ok) throw Object.assign(new Error('original frozen checker failed'), { fixture_failure: true })
  return { brief, written, checked, frozen, rechecked, steps }
}
function invalidArgs(args, variant) {
  const value = structuredClone(args); let getterCalls = 0, callbackCalls = 0
  const callback = () => { callbackCalls++; throw Error('P0_FORBIDDEN_CALLBACK_INVOKED') }
  if (variant === 'unknown') value.unknown = true
  else if (variant === 'hidden') Object.defineProperty(value, 'hidden', { value: true, enumerable: false })
  else if (variant === 'symbol') value[Symbol('P0-foreign')] = true
  else if (variant === 'getter') Object.defineProperty(value, 'unknown', { enumerable: true, get() { getterCalls++; return true } })
  else if (variant === 'prototype') Object.setPrototypeOf(value, { inherited: true })
  else if (variant === 'wrong-type') value.podcastDir = 17
  else if (variant === 'nested') {
    if (value.writerRef) value.writerRef.owner_id = 17
    else value.packetRef = { packet_id: 17 }
  } else if (variant === 'nativeMechanics') value.nativeMechanics = { assertFresh: callback }
  else if (variant === 'preparationHandle') value.preparationHandle = Object.freeze({})
  else if (variant === 'sourceEffect') value.sourceEffect = callback
  else if (variant === 'checker') value.checker = callback
  else if (variant === 'producer') value.producer = callback
  else if (variant === 'completed') { value.operation = 'complete'; value.researchReturn = true }
  return { value, counters: () => ({ getter_calls: getterCalls, callback_calls: callbackCalls }) }
}
async function controlled(writer, phases) {
  let reservation = null
  let writerRef = input.writerRef
  if (!writerRef) { reservation = await api('requestNativeWriter', () => writer.requestNativeWriter({ podcastDir: input.podcastDir, request: input.request })); writerRef = reservation.writer_ref }
  const value = await writer.withNativeWriterMutex({ podcastDir: input.podcastDir }, async permit => {
    if (!input.recoveryOnly) {
      await api('readNativeWriter-held', () => writer.readNativeWriter({ podcastDir: input.podcastDir, writerRef, permit }))
      await producer(false)
    }
    const begun = await api('beginNativeResearchPreparation', () => writer.beginNativeResearchPreparation({ podcastDir: input.podcastDir, writerRef, outputRoot: input.outputRoot, permit }))
    lastOwnedHandle = begun.preparation_handle; lastOwnedPermit = permit
    checkpoint('BEGIN_RETURN')
    const made = await api('materializeNativeResearchPreparation', () => writer.materializeNativeResearchPreparation({ podcastDir: input.podcastDir, preparationHandle: begun.preparation_handle, permit }))
    checkpoint('MATERIALIZE_RETURN')
    let readerRef = made.phase_ref
    if (input.rebindManifestForRead) {
      // Test-only caller rebinding: the parent injected duplicate raw keys while
      // the real private handle stayed in this callback. Canonical content/ID
      // is unchanged; the public reader must reject the actual raw JSON.
      readerRef = structuredClone(made.phase_ref)
      const file = readerRef.packet_ref.manifest_ref.path; const raw = original.readFileSync(file)
      readerRef.packet_ref.manifest_ref = { path: file, bytes: raw.length, sha256: sha(raw) }
      emit({ event: 'TEST_REBOUND_READER_REF', phase_ref: readerRef })
    }
    const read = await api('readNativePhasePacket', () => phases.readNativePhasePacket({ podcastDir: input.podcastDir, writerRef,
      phaseRef: readerRef, stagingRoot: input.outputRoot }))
    const frozen = await api('freezeNativeResearchPacket', () => writer.freezeNativeResearchPacket({ podcastDir: input.podcastDir,
      writerRef, phaseRef: made.phase_ref, preparationHandle: begun.preparation_handle, permit }))
    return { begun: { observed_at: begun.observed_at, intent_ref: begun.intent_ref, handle_shape: shape(begun.preparation_handle) }, made, read, frozen, writer_ref: writerRef }
  })
  return { reservation, ...value }
}
async function permitCase(writer, phases) {
  let handle, oldPermit
  const args = { podcastDir: input.podcastDir, writerRef: input.writerRef, outputRoot: input.outputRoot }
  const variant = input.variant
  if (variant === 'forged') return writer.withNativeWriterMutex({ podcastDir: input.podcastDir }, permit =>
    api('materialize-forged', () => writer.materializeNativeResearchPreparation({ podcastDir: input.podcastDir, preparationHandle: Object.freeze({}), permit })))
  const start = await writer.withNativeWriterMutex({ podcastDir: input.podcastDir }, async permit => {
    const begun = writer.beginNativeResearchPreparation({ ...args, permit }); handle = begun.preparation_handle; oldPermit = permit
    emit({ event: 'PREPARATION_HANDLE_OBSERVED', shape: shape(handle), observed_at: begun.observed_at, intent_ref: begun.intent_ref })
    if (variant === 'begin-release') return { transported_handle: structuredClone(handle), observed_at: begun.observed_at, intent_ref: begun.intent_ref }
    if (['expired', 'generation'].includes(variant)) return null
    if (variant === 'public-handle') return api('public-P-with-private-handle', () => phases.prepareNativePhasePacket({
      podcastDir: input.podcastDir, writerRef: input.writerRef, phase: 'research', outputRoot: input.outputRoot, preparationHandle: handle }))
    const suppliedHandle = variant === 'clone' ? structuredClone(handle) : handle
    const suppliedPermit = variant === 'permit' ? Object.freeze({}) : permit
    const root = variant === 'crossroot' ? input.foreignRoot : input.podcastDir
    if (variant === 'freeze-reuse') {
      const made = await writer.materializeNativeResearchPreparation({ podcastDir: root, preparationHandle: handle, permit })
      await phases.readNativePhasePacket({ podcastDir: root, writerRef: input.writerRef, phaseRef: made.phase_ref, stagingRoot: input.outputRoot })
      await writer.freezeNativeResearchPacket({ podcastDir: root, writerRef: input.writerRef, phaseRef: made.phase_ref, preparationHandle: handle, permit })
    }
    return api('materialize-' + variant, () => writer.materializeNativeResearchPreparation({ podcastDir: root, preparationHandle: suppliedHandle, permit: suppliedPermit }))
  })
  if (variant === 'expired') return api('materialize-expired', () => writer.materializeNativeResearchPreparation({ podcastDir: input.podcastDir, preparationHandle: handle, permit: oldPermit }))
  if (variant === 'generation') return writer.withNativeWriterMutex({ podcastDir: input.podcastDir }, permit =>
    api('materialize-new-generation', () => writer.materializeNativeResearchPreparation({ podcastDir: input.podcastDir, preparationHandle: handle, permit })))
  return start
}
async function main() {
  if (input.operation === 'golden-produce') return producer(true)
  if (input.operation === 'preflight') return producer(false)
  if (input.operation === 'check-original') {
    const { checkCoworkBrief } = await import('../check-cowork-brief.mjs')
    return checkCoworkBrief({ podcastDir: input.podcastDir, episodeArg: input.ep, phase: 'research' })
  }
  const writerNames = { request: ['requestNativeWriter'], 'read-writer': ['readNativeWriter'], cancel: ['cancelNativeWriter'],
    grant: ['grantNativeWriter'], start: ['startNativeWriter'], 'grant-start': ['grantNativeWriter', 'startNativeWriter'],
    'controlled-prepare': ['requestNativeWriter', 'readNativeWriter', 'withNativeWriterMutex', 'beginNativeResearchPreparation', 'materializeNativeResearchPreparation', 'freezeNativeResearchPacket'],
    permit: ['withNativeWriterMutex', 'beginNativeResearchPreparation', 'materializeNativeResearchPreparation', 'freezeNativeResearchPacket'],
    'begin-only': ['withNativeWriterMutex', 'beginNativeResearchPreparation'],
    'foreign-handle': ['withNativeWriterMutex', 'materializeNativeResearchPreparation'] }
  const names = writerNames[input.operation] ?? []
  const writer = await load('../lib/podcast-native-writer.mjs', ['NativeWriterError', ...names])
  if (!writer) return missing('../lib/podcast-native-writer.mjs', names)
  let phases
  if (['prepare', 'read-phase', 'controlled-prepare', 'phase-exports'].includes(input.operation) || input.operation === 'permit' && ['freeze-reuse', 'public-handle'].includes(input.variant)) {
    const needed = input.operation === 'prepare' || input.variant === 'public-handle' ? ['prepareNativePhasePacket'] : ['readNativePhasePacket']
    phases = await load('../lib/podcast-native-phases.mjs', ['NativePhaseError', ...needed])
    if (!phases) return missing('../lib/podcast-native-phases.mjs', needed)
  }
  const before = fdCensus(); emit({ event: 'OWN_FDS_BEFORE', rows: before })
  try {
    if (input.operation === 'controlled-prepare') return await controlled(writer, phases)
    if (input.operation === 'permit') return await permitCase(writer, phases)
    if (input.operation === 'begin-only') return await writer.withNativeWriterMutex({ podcastDir: input.podcastDir }, permit =>
      api('beginNativeResearchPreparation', () => writer.beginNativeResearchPreparation({ podcastDir: input.podcastDir,
        writerRef: input.writerRef, outputRoot: input.outputRoot, permit })))
    if (input.operation === 'foreign-handle') return await writer.withNativeWriterMutex({ podcastDir: input.podcastDir }, permit =>
      api('materialize-cross-process', () => writer.materializeNativeResearchPreparation({ podcastDir: input.podcastDir, preparationHandle: input.transportedHandle, permit })))
    if (input.operation === 'phase-exports') return { exports: Object.keys(phases).sort() }
    if (input.operation === 'grant-start') {
      const grant = await api('grantNativeWriter', () => writer.grantNativeWriter({ podcastDir: input.podcastDir, writerRef: input.writerRef, packetRef: input.packetRef }))
      const start = await api('startNativeWriter', () => writer.startNativeWriter({ podcastDir: input.podcastDir, writerRef: input.writerRef, packetRef: input.packetRef, providerRef: input.providerRef }))
      return { grant, start }
    }
    const methods = { request: [writer, 'requestNativeWriter'], 'read-writer': [writer, 'readNativeWriter'], cancel: [writer, 'cancelNativeWriter'],
      grant: [writer, 'grantNativeWriter'], start: [writer, 'startNativeWriter'], prepare: [phases, 'prepareNativePhasePacket'], 'read-phase': [phases, 'readNativePhasePacket'] }
    const pair = methods[input.operation]
    if (!pair) throw Object.assign(new Error('unknown worker command'), { fixture_failure: true })
    const variant = invalidArgs(input.args, input.invalid)
    emit({ event: 'INPUT_WIRE_OBSERVATION', own_keys: Reflect.ownKeys(variant.value).map(String),
      own_inherited: Object.hasOwn(variant.value, 'inherited'), inherited_present: 'inherited' in variant.value,
      prototype_is_plain: Object.getPrototypeOf(variant.value) === Object.prototype })
    try { return await api(pair[1], () => pair[0][pair[1]](variant.value)) }
    finally { emit({ event: 'INPUT_CALLBACK_OBSERVATION', ...variant.counters() }) }
  } finally {
    if (faultState.primaryThrown && lastOwnedHandle) {
      try {
        const value = await writer.materializeNativeResearchPreparation({ podcastDir: input.podcastDir,
          preparationHandle: lastOwnedHandle, permit: lastOwnedPermit })
        emit({ event: 'POST_FAILURE_HANDLE_ATTEMPT', value })
      } catch (error) { emit({ event: 'POST_FAILURE_HANDLE_ATTEMPT', error: serialized(error) }) }
    }
    emit({ event: 'OWN_FDS_AFTER', rows: fdCensus(), before })
    emit({ event: 'FAULT_OBSERVATION', primary_thrown: faultState.primaryThrown, secondary_thrown: faultState.secondaryThrown })
  }
}
bootstrapWorker()
observeSubprocesses()
let terminalStatus
try {
  const value = await main()
  emit({ event: 'RESULT', value, shape: shape(value), pid: process.pid, utc: new RealDate().toISOString() })
  terminalStatus = 'API_RETURNED'
} catch (error) {
  if (error.fixture_failure) emit({ event: 'HARNESS_ERROR', error: serialized(error) })
  emit({ event: 'RESULT', error: serialized(error), pid: process.pid, utc: new RealDate().toISOString() })
  terminalStatus = 'API_REJECTED'
  if (error.fixture_failure) process.exitCode = 1
} finally {
  emit({ event: 'WORKER_FINISHED', protocol: 'podcast-p0-child/v1', result_count: 1, status: terminalStatus,
    pid: process.pid, utc: new RealDate().toISOString() })
}
