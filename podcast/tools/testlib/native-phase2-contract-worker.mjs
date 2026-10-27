import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { syncBuiltinESMExports, registerHooks } from 'node:module'
import childProcess from 'node:child_process'
import http from 'node:http'
import https from 'node:https'
import net from 'node:net'
import tls from 'node:tls'
import { AsyncLocalStorage } from 'node:async_hooks'

// SOURCE ONLY: latest P0 v3 source-reference mechanics plus owned PhaseII causal hooks. No claim of prior review/acceptance for this new combination.
const invocationScope = new AsyncLocalStorage()
const earlyInput = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'))
const PERMISSION_MODE = earlyInput.permissionProvider === true
if (PERMISSION_MODE) await permissionProvider(earlyInput)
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
const emit = event => original.writeSync(1, JSON.stringify({ ...event, causal_invocation: invocationScope.getStore()?.id ?? null, pid: process.pid, realUtc: utc() }) + '\n')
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
    if (/\/cowork\/\.session-lock(?:\/|$)/u.test(file)) return 'RESEARCH_GUARD'
    if (/\/cowork\/\.session-lock-released(?:\/|$)/u.test(file)) return 'RELEASED_GUARD'
    if (/\/cowork\/inbox-transaction\.json$/u.test(file)) return 'RESEARCH_MARKER'
    if (/\/cowork\/inbox-status\.json$/u.test(file)) return 'INBOX_STATUS'
    if (/\/cowork\/staged\/research-pack\.md$/u.test(file)) return 'RESEARCH_TARGET'
    if (/\/cowork\/brief\.writing\.json$/u.test(file)) return 'WRITING_BRIEF'
    if (/\/native-writer\/requests\/[^/]+\/receipts\/[^/]+\.research\.json$/u.test(file)) return 'RESEARCH_ACCEPTED'
    if (/\/native-writer\/requests\/[^/]+\/receipts\/[^/]+\.completion\.json$/u.test(file)) return 'COMPLETION_RECEIPT'
    if (file.includes('/normal-lineage/')) return 'RAW_LINEAGE'
    if (file.includes('/inbox-receipts/')) return 'RESEARCH_TRANSACTION'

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
    const event = { event: 'IO_BOUNDARY', ...details, operation: input.operation, role, point, held: heldState() }
    observed.boundaries.push(event); emit(event)
    const b = input.barrier
    const matches = b && b.role === role && (b.point === point || b.point === 'FILE-SYNC' && ['FILE-FSYNC','FILE-FDATASYNC'].includes(point)) &&
      (!b.pathSuffix || String(details.path ?? details.target).endsWith(b.pathSuffix))
    if (matches) {
      b.observed = (b.observed ?? 0) + 1
      if (!barrierUsed && b.observed === (b.ordinal ?? 1)) {
        barrierUsed = true; emit({ event: 'BARRIER', ...event, event: 'BARRIER' }); waitByte()
      }
    }
    if (!faultState.primaryThrown && input.fault?.role === role && (input.fault?.point === point || input.fault?.point === 'FILE-SYNC' && ['FILE-FSYNC','FILE-FDATASYNC'].includes(point)) && (!input.fault.pathSuffix || String(details.path ?? details.target).endsWith(input.fault.pathSuffix))) {
      faultState.primary = input.fault.nativeCritical && typeof globalThis.__phase2Observer?.writer?.NativeWriterError === 'function'
        ? new globalThis.__phase2Observer.writer.NativeWriterError('NATIVE_WRITER_OWNERSHIP_UNKNOWN', 'LOCAL_PHASE2_SOURCE_CRITICAL')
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
      return { position, size, signature: [stat.dev,stat.ino,stat.mode,stat.uid,stat.gid,stat.nlink,stat.size,stat.mtimeNs,stat.ctimeNs].map(String).join(':'),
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
      const finalFact=fdReadFact(item,via);if(!finalFact||finalFact.signature!==before.signature||finalFact.write_generation!==before.write_generation){item.reads=[];item.readSnapshot=null;gap('final-read-generation-drift',{...publicInfo(item),via,before,finalFact});return}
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
    if (!roleOf(normalized(file))) return null
    try {const stat=original.lstatSync(file,{bigint:true});return {name:normalized(file),dev:String(stat.dev),ino:String(stat.ino),size:Number(stat.size),regular:stat.isFile(),signature:[stat.dev,stat.ino,stat.mode,stat.uid,stat.gid,stat.nlink,stat.size,stat.mtimeNs,stat.ctimeNs].map(String).join(':')}}catch(error){if(error.code!=='ENOENT')gap('pathname-before',{path:normalized(file),code:error.code});return null}
  }
  function pathnameRead(before,file,bytes,via) {
    if(!before||!bytes)return
    const after=pathnameBefore(file)
    if(!after||!before.regular||!after.regular||before.signature!==after.signature||bytes.length!==after.size){gap('pathname-read-generation-or-completeness',{path:before.name,via,before,after});return}
    emit({event:'IO_READ',path:before.name,suppliedPath:String(file),role:roleOf(before.name),fd:null,product_fd:null,fd_kind:'pathname-return-before-after',dev:before.dev,ino:before.ino,via,evidence_kind:'product-returned-complete-bytes',bytes:bytes.length,sha256:sha(bytes),rawBase64:bytes.toString('base64'),snapshot_signature:before.signature})
    boundary(roleOf(before.name),'PRODUCT-READBACK',{path:before.name,dev:before.dev,ino:before.ino,via,fd_kind:'pathname-return-before-after',bytes:bytes.length,sha256:sha(bytes),snapshot_signature:before.signature})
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


function serialized(error,seen=new Set()) {
 if(!error||seen.has(error))return null;seen.add(error)
 return {name:error.name,code:error.code,critical:error.critical,message:String(error.message??error),stack:error.stack,
  is_injected_primary:error===faultState.primary,is_injected_secondary:error===faultState.secondary,is_native_writer_error_instance:typeof observer.writer?.NativeWriterError==='function'&&error instanceof observer.writer.NativeWriterError,is_native_phase_error_instance:typeof observer.phases?.NativePhaseError==='function'&&error instanceof observer.phases.NativePhaseError,cause:serialized(error.cause,seen)}
}
function shape(value,seen=new Set()){
 if(value===null||typeof value!=='object')return {type:value===null?'null':typeof value}
 if(seen.has(value))return {type:'seen'};seen.add(value)
 return {type:Array.isArray(value)?'array':'object',frozen:Object.isFrozen(value),keys:Reflect.ownKeys(value).map(String),properties:Reflect.ownKeys(value).map(key=>{const d=Object.getOwnPropertyDescriptor(value,key);return {key:typeof key==='symbol'?{symbol:String(key)}:key,enumerable:d.enumerable,getter:typeof d.get==='function',setter:typeof d.set==='function',...(Object.hasOwn(d,'value')?{value:shape(d.value,seen)}:{})}})}
}

function heldState(){
 const one=file=>{try{const s=original.lstatSync(file,{bigint:true});const b=s.isFile()?original.readFileSync(file):null;return {path:file,type:s.isDirectory()?'directory':s.isFile()?'file':'other',dev:String(s.dev),ino:String(s.ino),mode:String(s.mode),nlink:String(s.nlink),uid:String(s.uid),gid:String(s.gid),size:String(s.size),mtime_ns:String(s.mtimeNs),ctime_ns:String(s.ctimeNs),bytes:b?.length,sha256:b?sha(b):null}}catch(e){return {path:file,absent:e.code==='ENOENT',error:e.code}}}
 const cowork=path.join(input.podcastDir,input.ep,'cowork')
 return {guard:one(path.join(cowork,'.session-lock')),owner:one(path.join(cowork,'.session-lock/owner.json')),
  marker:one(path.join(cowork,'inbox-transaction.json')),intent:one(path.join(input.authorityRoot,'native-writer/intent.json'))}
}
function contentSnapshot(){
 const rows=[]
 function visit(file){let s;try{s=original.lstatSync(file,{bigint:true})}catch(e){if(e.code==='ENOENT'){rows.push({path:file,type:'absent'});return}throw e}
  if(s.isDirectory()){for(const n of original.readdirSync(file).sort())visit(path.join(file,n))}
  else if(s.isFile()){const b=original.readFileSync(file);rows.push({path:file,dev:String(s.dev),ino:String(s.ino),mtime_ns:String(s.mtimeNs),ctime_ns:String(s.ctimeNs),bytes:b.length,sha256:sha(b)})}
  else rows.push({path:file,type:s.isSymbolicLink()?'symlink':'special'})}
 for(const root of [input.podcastDir,input.authorityRoot,input.outputRoot])visit(root)
 return rows
}
function checkpoint(point,details={}) {emit({event:'CHECKPOINT',point,...details});if(input.controlBarrier?.point===point){emit({event:'BARRIER',role:'CONTROL',point,...details});waitByte()}}
const invocations=new Map();let invocationOrdinal=0
function mintInvocation(label,kind){const row={id:'inv-'+(++invocationOrdinal),label,kind,parent_id:invocationScope.getStore()?.id??null,started_utc:utc(),settled:false};invocations.set(row.id,row);return row}
function runInvocation(row,action){return invocationScope.run(row,()=>{emit({event:'INVOCATION_ENTER',invocation:{...row}});const finish=(value,error)=>{row.settled=true;row.ended_utc=utc();row.error=serialized(error);emit({event:'INVOCATION_SETTLED',invocation:{...row}});if(error)throw error;return value};try{const result=action();if(result&&typeof result.then==='function')return result.then(value=>finish(value,null),error=>finish(null,error));return finish(result,null)}catch(error){if(row.settled)throw error;return finish(null,error)}})}
const observer={writer:null,realNamespace:null,methods:null,handle:null,attacks:[],pending:[],hooked:[],lastMethod:null}
globalThis.__phase2Observer=observer
function actualAttack(label,fn){
 const before=contentSnapshot();const invocation=mintInvocation(label,'attack');let returned
 const finish=(value,error)=>{const row={event:'MECHANICS_ATTACK',label,value,error:serialized(error),before,after:contentSnapshot(),invocation_id:invocation.id};observer.attacks.push(row);emit(row);return row}
 try {returned=runInvocation(invocation,fn)}catch(error){return finish(null,error)}
 if(returned&&typeof returned.then==='function'){const p=returned.then(v=>finish(v,null),e=>finish(null,e));observer.pending.push(p);return p}
 return finish(returned,null)
}
observer.wrapOpen=(real,args)=>{
 const methods=real(args);observer.methods=methods;observer.handle=args.domainHandle
 emit({event:'MECHANICS_OPEN',keys:Reflect.ownKeys(methods).map(String),frozen:Object.isFrozen(methods),handle_shape:shape(args.domainHandle),held:heldState()})
 if(input.mechanicsAttack==='clone')actualAttack('clone',()=>real({domainHandle:structuredClone(args.domainHandle)}))
 if(input.mechanicsAttack==='forged')actualAttack('forged',()=>real({domainHandle:Object.freeze({})}))
 if(input.mechanicsAttack==='skip') {const last=Object.keys(methods).at(-1);actualAttack('skip:'+last,()=>methods[last]({}))}
 const wrapped={}
 for(const name of Reflect.ownKeys(methods)) {
  if(typeof name!=='string'||typeof methods[name]!=='function')throw new Error('product mechanics descriptor mismatch')
  wrapped[name]=function(...values){
   const call={event:'METHOD_ENTER',name,args:values,held:heldState()};emit(call);observer.lastMethod=name
   const invocation=mintInvocation(name,'normal-method');let value
   try{value=runInvocation(invocation,()=>Reflect.apply(methods[name],undefined,values))}catch(error){emit({event:'METHOD_THROW',name,error:serialized(error)});throw error}
   if(input.mechanicsAttack==='reentry'&&name==='prepareWritingSources'){emit({event:'REENTRY_ATTEMPT',first_invocation_id:invocation.id,first_settled:invocation.settled,returned_thenable:Boolean(value&&typeof value.then==='function')});actualAttack('reentry:'+name,()=>Reflect.apply(methods[name],undefined,values))}
   const done=result=>{
    emit({event:'METHOD_RETURN',name,invocation_id:invocation.id,value:result,shape:shape(result),held:heldState()})
    if(['repeat','borrowed'].includes(input.mechanicsAttack)&&name==='preflightResearch')actualAttack(input.mechanicsAttack+':'+name,()=>Reflect.apply(methods[name],input.mechanicsAttack==='borrowed'?{domainHandle:Object.freeze({}),podcastDir:'/LOCAL_FOREIGN_ROOT'}:undefined,values))
    checkpoint('AFTER_METHOD:'+name)
    return result
   }
   if(value&&typeof value.then==='function'){
    checkpoint('ASYNC_METHOD_PENDING:'+name)
    return value.then(done,error=>{emit({event:'METHOD_THROW',name,error:serialized(error)});throw error})
   }
   return done(value)
  }
 }
 return Object.freeze(wrapped)
}
function installDomainObservation(){
 const writerURL=new URL('../lib/podcast-native-writer.mjs',import.meta.url).href
 registerHooks({load(url,context,nextLoad){
  if(url!==writerURL)return nextLoad(url,context)
  const nativeURL=writerURL+'?phase2-original-native'
  const source=`export * from ${JSON.stringify(nativeURL)};\nimport * as real from ${JSON.stringify(nativeURL)};\nglobalThis.__phase2Observer.realNamespace=()=>real;\nexport function openNativeDomainMechanics(args){return globalThis.__phase2Observer.wrapOpen(real.openNativeDomainMechanics,args)}\n`
  observer.hooked.push({url,original_url:nativeURL,purpose:'narrow test spy only; genuine method delegates, no implementation/expected replacement'})
  emit({event:'TEST_EXPORT_SPY',url,original_url:nativeURL,source_sha256:sha(Buffer.from(source))})
  return {format:'module',source,shortCircuit:true}
 }})
}
function installFixedCheckerObservation(){
 const checkerURL=new URL('../check-cowork-staged.mjs',import.meta.url).href
 observer.callChecker=(name,fn,args)=>{if(typeof fn!=='function')throw Object.assign(new Error('frozen original checker capability missing'),{fixture_failure:true});emit({event:'ORIGINAL_CHECKER_ENTER',name,phase:args[0]?.phase,args_shape:Reflect.ownKeys(args[0]??{}).map(String),script_sha256:typeof args[0]?.script==='string'?sha(Buffer.from(args[0].script)):null,review_sha256:typeof args[0]?.reviewText==='string'?sha(Buffer.from(args[0].reviewText)):null});try{const result=Reflect.apply(fn,undefined,args);emit({event:'ORIGINAL_CHECKER_RETURN',name,phase:args[0]?.phase,result});return result}catch(error){emit({event:'ORIGINAL_CHECKER_THROW',name,error:serialized(error)});throw error}}
 registerHooks({load(url,context,nextLoad){if(url!==checkerURL)return nextLoad(url,context);const target=checkerURL+'?phase2-original-checker';return {format:'module',shortCircuit:true,source:`export * from ${JSON.stringify(target)};import * as real from ${JSON.stringify(target)};export function checkStagedContent(...args){return globalThis.__phase2Observer.callChecker('checkStagedContent',real.checkStagedContent,args)}export function checkCoworkStaged(...args){return globalThis.__phase2Observer.callChecker('checkCoworkStaged',real.checkCoworkStaged,args)}`}}})
}
async function api(name,fn){
 emit({event:'API_ENTER',name})
 try{const result=fn();emit({event:'API_CALL_KIND',name,thenable:Boolean(result&&typeof result.then==='function')});const v=await result;emit({event:'API_RETURN',name,value:v,shape:shape(v)});return v}
 catch(error){emit({event:'API_THROW',name,error:serialized(error)});throw error}
}
async function loadWriter(names){
 const file=new URL('../lib/podcast-native-writer.mjs',import.meta.url)
 emit({event:'CAPABILITY_ATTEMPT',path:fileURLToPath(file),required:names,exists:original.existsSync?original.existsSync(file):fs.existsSync(file)})
 if(!fs.existsSync(file))return null
 let loaded;try{loaded=await import(file.href)}catch(error){emit({event:'HARNESS_ERROR',origin:'existing-module-runtime-closure',error:serialized(error)});throw error}
 const real=observer.realNamespace?.()??loaded;if(!real)throw Object.assign(new Error('actual namespace spy missing'),{fixture_failure:true})
 emit({event:'CAPABILITY_NAMESPACE',exports:Object.keys(real).sort(),required:names})
 if(names.some(n=>typeof real[n]!=='function'))return null
 observer.writer=real;return real
}
function missing(names){return {status:'NOT_REACHED',capability_attempt:{path:'podcast/tools/lib/podcast-native-writer.mjs',names,observed:'actual imported native namespace'}}}
function restoreBuffers(value){if(Array.isArray(value))return value.map(restoreBuffers);if(value&&typeof value==='object'){if(value.type==='Buffer'&&Array.isArray(value.data))return Buffer.from(value.data);return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,restoreBuffers(v)]))}return value}
function safeFile(root,relative){if(path.isAbsolute(relative)||relative.split('/').some(x=>!x||x==='.'||x==='..'))throw Object.assign(new Error('bad original producer path'),{fixture_failure:true});return path.join(root,relative)}
async function producer(){
 const {buildCoworkBrief,writeCoworkBrief}=await import('../build-cowork-brief.mjs');const {checkCoworkBrief}=await import('../check-cowork-brief.mjs')
 const {freezeResearchSources}=await import('../lib/podcast-source-freeze.mjs')
 const brief=buildCoworkBrief({podcastDir:input.podcastDir,episodeArg:input.ep,phase:'research'})
 writeCoworkBrief({podcastDir:input.podcastDir,brief});const checked=checkCoworkBrief({podcastDir:input.podcastDir,episodeArg:input.ep,phase:'research'})
 if(!checked.ok)throw Object.assign(new Error('original brief golden rejected: '+checked.errors.join('\n')),{fixture_failure:true})
 const entry=JSON.parse(original.readFileSync(path.join(input.podcastDir,'episode-registry.json'))).episodes[input.ep]
 const steps=[];const frozen=freezeResearchSources({root:input.podcastDir,episode:input.ep,entry,windowId:'LOCAL_PHASE2_GOLDEN',attempt:1,
  sourceFreezeFile:safeFile(input.podcastDir,input.ep+'/cowork/source-freeze.json'),safeFile,
  fingerprint:(r,p)=>{try{return sha(original.readFileSync(safeFile(r,p)))}catch(e){if(e.code==='ENOENT')return null;throw e}},record:(label,v)=>steps.push({label,value:v})})
 const rechecked=checkCoworkBrief({podcastDir:input.podcastDir,episodeArg:input.ep,phase:'research'})
 if(!frozen||!rechecked.ok)throw Object.assign(new Error('original freeze/recheck golden failed'),{fixture_failure:true})
 return {brief,checked,frozen,rechecked,steps}
}
async function legacy({pending=false,delivery=false}={}){
 const produced=await producer();const {researchStagedMarkdown}=await import('../lib/podcast-web-session.test.mjs')
 const {runInboxJob}=await import('../run-podcast-inbox-job.mjs');const {buildCoworkBrief,writeCoworkBrief}=await import('../build-cowork-brief.mjs')
 const pack=researchStagedMarkdown(produced.brief);const id='20260909T090000Z-phase2legacy'
 const envelope={schema_version:'cowork-inbox/1',request_id:id,episode:input.ep,air_date:produced.brief.air_date,phase:'research',
  brief_sha256:sha(original.readFileSync(path.join(input.podcastDir,input.ep,'cowork/brief.research.json'))),prior_adopted:{'research-pack.md':null},files:{'research-pack.md':pack}}
 const inbox=path.join(input.podcastDir,input.ep,'cowork/inbox');original.mkdirSync(inbox,{recursive:true});original.writeFileSync(path.join(inbox,id+'.json'),JSON.stringify(envelope))
 const activity=[]
 const prepare=async({root,episode,logFile})=>{const held=heldState();activity.push({event:'LEGACY_PREPARE_ENTER',held,logFile});emit(activity.at(-1));
  if(input.legacyOptions?.criticalPrepare){const w=await loadWriter(['NativeWriterError']);if(!w)throw Object.assign(new Error('K error class unavailable for legacy injection'),{fixture_failure:true});faultState.primary=new w.NativeWriterError('NATIVE_WRITER_OWNERSHIP_UNKNOWN','LOCAL_LEGACY_PREPARE_PRIMARY');emit({event:'LEGACY_CRITICAL_THROW'});throw faultState.primary}
  if(pending)return {code:1};const b=buildCoworkBrief({podcastDir:root,episodeArg:episode,phase:'writing'});writeCoworkBrief({podcastDir:root,brief:b});return {code:0}}
 const results=[];for(let i=0;i<(pending?4:1);i++)results.push(await runInboxJob({podcastDir:input.podcastDir,now:new Date(input.dueNow),prepare,reconcile:()=>{}}))
 let consumer=null
 if(delivery){const {runDeliveryJob}=await import('../run-podcast-delivery-job.mjs');consumer=await runDeliveryJob({podcastDir:input.podcastDir,workspaceRoot:input.workspaceRoot,now:new Date(input.notDueNow),runner:()=>{throw Object.assign(new Error('model runner reached despite time gate'),{fixture_failure:true})},notionClient:()=>{throw Object.assign(new Error('Notion reached despite time gate'),{fixture_failure:true})},notifyRecordable:()=>{throw Object.assign(new Error('notify reached despite time gate'),{fixture_failure:true})}})}
 let originalWeb=null
 if(!pending){
  const web=await import('../lib/podcast-web-session.mjs');const {authorRaw3}=await import('../lib/podcast-web-session.test.mjs')
  const packet=web.exportWebNormalPacket({enabled:true,podcastDir:input.podcastDir,outputRoot:input.outputRoot,now:new Date(input.dueNow)})
  if(packet.status!=='PACKET_STAGED')throw Object.assign(new Error('original legacy exporter refused '+JSON.stringify(packet)),{fixture_failure:true})
  const manifest=web.readWebNormalPacket({stagingRoot:input.outputRoot,episode:input.ep,packetId:packet.packet_id})
  const registry=JSON.parse(original.readFileSync(path.join(input.podcastDir,'episode-registry.json')));const entry=registry.episodes[input.ep]
  const raw3=authorRaw3({slot:'wed',number:entry.episode,entry})
  const staged=web.stageWebNormalRaw3({enabled:true,podcastDir:input.podcastDir,outputRoot:input.outputRoot,packetId:packet.packet_id,raw3,requestId:'phase2-golden-r0',now:new Date(input.dueNow)})
  const lineage=web.readNormalLineage({podcastDir:input.podcastDir,episode:input.ep,airDate:entry.air_date,slotType:'wed'})
  originalWeb={packet,manifest,raw3,staged,lineage}
 }
 return {produced,envelope,results,activity,consumer,originalWeb}
}
async function main(){
 if(input.operation==='capabilities'){const file=new URL('../lib/podcast-native-writer.mjs',import.meta.url);emit({event:'CAPABILITY_ATTEMPT',path:fileURLToPath(file),required:[],exists:fs.existsSync(file),wrapped:false});if(!fs.existsSync(file))return {status:'CAPABILITIES_READ',writer_exports:[],exists:false};let ns;try{ns=await import(file.href)}catch(error){emit({event:'HARNESS_ERROR',origin:'unwrapped-capability-runtime-closure',error:serialized(error)});throw error}return {status:'CAPABILITIES_READ',writer_exports:Object.keys(ns).sort(),exists:true,wrapped:false}}
 if(input.operation==='legacy')return legacy(input.legacyOptions)
 if(input.operation==='producer')return producer()
 if(input.operation==='consume'){
  const w=await loadWriter(['NativeWriterError']);if(!w)return missing(['NativeWriterError'])
  const moduleURL=new URL('../run-podcast-inbox-job.mjs',import.meta.url);emit({event:'CAPABILITY_ATTEMPT',path:fileURLToPath(moduleURL),required:['consumeNativeAuthorCandidate'],exists:fs.existsSync(moduleURL)})
  if(!fs.existsSync(moduleURL))return {status:'NOT_REACHED',capability_attempt:{path:fileURLToPath(moduleURL),names:['consumeNativeAuthorCandidate']}}
  let inbox;try{inbox=await import(moduleURL.href)}catch(error){emit({event:'HARNESS_ERROR',origin:'native-consumer-runtime-closure',error:serialized(error)});throw error}
  emit({event:'CAPABILITY_NAMESPACE',module:'run-podcast-inbox-job.mjs',exports:Object.keys(inbox).sort()})
  if(typeof inbox.consumeNativeAuthorCandidate!=='function')return {status:'NOT_REACHED',capability_attempt:{path:fileURLToPath(moduleURL),names:['consumeNativeAuthorCandidate']}}
  return api('consumeNativeAuthorCandidate',()=>inbox.consumeNativeAuthorCandidate(restoreBuffers(input.args)))
 }
 if(input.operation==='lineage'){const {readNormalLineage}=await import('../lib/podcast-web-session.mjs');const e=JSON.parse(original.readFileSync(path.join(input.podcastDir,'episode-registry.json'))).episodes[input.ep];return readNormalLineage({podcastDir:input.podcastDir,episode:input.ep,airDate:e.air_date,slotType:e.slot_type})}
 if(input.operation==='consumer-gates'){
  const {runInboxJob}=await import('../run-podcast-inbox-job.mjs');const {runDeliveryJob}=await import('../run-podcast-delivery-job.mjs')
  return {inbox:await runInboxJob({podcastDir:input.podcastDir,now:new Date(input.consumerNow),reconcile:()=>{}}),
   delivery:await runDeliveryJob({podcastDir:input.podcastDir,workspaceRoot:input.workspaceRoot,now:new Date(input.consumerNow),runner:()=>{throw Object.assign(new Error('unexpected model runner'),{fixture_failure:true})},notionClient:()=>{throw Object.assign(new Error('unexpected Notion'),{fixture_failure:true})},notifyRecordable:()=>{throw Object.assign(new Error('unexpected notify'),{fixture_failure:true})}})}
 }
 const operations={request:['requestNativeWriter'],prepare:['prepareNativePhasePacket'],grant:['grantNativeWriter'],start:['startNativeWriter'],
  adopt:['adoptNativeResearchReturn'],writing:['prepareNativeWritingPacket'],raw:['stageNativeWritingRaw3'],complete:['completeNativeWriter'],
  read:['readNativeWriter'],open:['openNativeDomainMechanics'],state:['readNativePhaseState'],phaseRead:['readNativePhasePacket']}
 const nameBy={request:'requestNativeWriter',grant:'grantNativeWriter',start:'startNativeWriter',adopt:'adoptNativeResearchReturn',writing:'prepareNativeWritingPacket',raw:'stageNativeWritingRaw3',complete:'completeNativeWriter',read:'readNativeWriter',open:'openNativeDomainMechanics'}
 let needed=operations[input.operation]??[]
 const w=await loadWriter(['NativeWriterError',...needed.filter(n=>!['prepareNativePhasePacket','readNativePhaseState','readNativePhasePacket'].includes(n))]);if(!w)return missing(needed)
 let ns=w,name=nameBy[input.operation]
 if(['prepare','state','phaseRead'].includes(input.operation)){
  const file=new URL('../lib/podcast-native-phases.mjs',import.meta.url);emit({event:'CAPABILITY_ATTEMPT',path:fileURLToPath(file),required:needed,exists:fs.existsSync(file)})
  if(!fs.existsSync(file))return missing(needed);try{ns=await import(file.href)}catch(error){emit({event:'HARNESS_ERROR',origin:'phase-runtime-closure',error:serialized(error)});throw error}observer.phases=ns;name=needed[0];if(typeof ns[name]!=='function')return missing(needed)
 }
 if(!name)throw Object.assign(new Error('unknown test operation'),{fixture_failure:true})
 const args=restoreBuffers(input.args)
 checkpoint('BEFORE_PUBLIC_API');const value=await api(name,()=>ns[name](args))
 if(input.mechanicsAttack==='expired'&&observer.methods){const first=Object.keys(observer.methods)[0];actualAttack('expired:'+first,()=>observer.methods[first]({}));actualAttack('borrowed-after-close:'+first,()=>Reflect.apply(observer.methods[first],{domainHandle:Object.freeze({}),podcastDir:'/LOCAL_FOREIGN_ROOT'},[{}]))}
 await Promise.all(observer.pending)
 return value
}
function denyNetwork(){
 const deny=()=>{emit({event:'HARNESS_ERROR',origin:'network-forbidden',error:{code:'PHASE2_TEST_NETWORK_FORBIDDEN',message:'a pure local domain attempted network; no request sent'}});throw Object.assign(new Error('PHASE2_TEST_NETWORK_FORBIDDEN'),{fixture_failure:true})}
 for(const module of [http,https]){module.request=deny;module.get=deny}
 net.connect=deny;net.createConnection=deny;tls.connect=deny;globalThis.fetch=deny;syncBuiltinESMExports()
}
function observeProcesses(){
 const a=childProcess.spawn.bind(childProcess),s=childProcess.spawnSync.bind(childProcess)
 function guard(command,args){
  const name=path.basename(String(command));const allowedNode=path.resolve(String(command))===path.resolve(process.execPath)&&typeof args?.[0]==='string'&&['run-cowork-handoff.mjs','sync-tracking-universe.mjs','build-cowork-brief.mjs','check-cowork-brief.mjs'].includes(path.basename(args[0]))
  if(name==='git'&&(args??[]).some(x=>['fetch','pull','push','clone','checkout','reset','clean','add','commit'].includes(x)))throw Object.assign(new Error('mutating/network Git forbidden'),{fixture_failure:true})
  if(name==='flock'&&(!/^[0-9]+$/u.test(String(args?.at(-1)))||(args??[]).some(x=>x==='-c'||String(x).startsWith('--command'))))throw Object.assign(new Error('flock command mode is forbidden; inherited numeric FD mode only'),{fixture_failure:true})
  if(!(allowedNode||['git','flock','mkfifo'].includes(name)))throw Object.assign(new Error('forbidden unowned/external/model process '+name),{fixture_failure:true})
  emit({event:'PROCESS_REQUEST',requested_argv:[command,...(args??[])]})
 }
 childProcess.spawn=function(command,args,options){guard(command,args);const c=a(command,args,options);emit({event:'PROCESS_SPAWN',pid:c.pid,requested_argv:[command,...(args??[])]});c.once('close',(code,signal)=>emit({event:'PROCESS_CLOSE',pid:c.pid,code,signal}));return c}
 childProcess.spawnSync=function(command,args,options){guard(command,args);const r=s(command,args,options);emit({event:'PROCESS_SYNC',pid:r.pid,requested_argv:[command,...(args??[])],status:r.status,signal:r.signal,stdout_base64:r.stdout==null?null:Buffer.from(r.stdout).toString('base64'),stderr_base64:r.stderr==null?null:Buffer.from(r.stderr).toString('base64')});return r}
 syncBuiltinESMExports()
}
async function permissionProvider(p){
 let resultCount=0,terminalStatus;const output=v=>{if(v.event==='RESULT')resultCount++;fs.writeSync(1,JSON.stringify(v)+'\n')};output({event:'PROVIDER_READY',pid:process.pid,argv:process.argv,utc:new Date().toISOString()})
 const b=Buffer.alloc(1);if(fs.readSync(0,b,0,1,null)!==1||b.toString()!=='S')throw Error('permission start byte missing')
 const digest=b=>crypto.createHash('sha256').update(b).digest('hex')
 try{
  try{fs.readFileSync(p.canary);throw Error('P3 was readable before any P3 import')}catch(e){if(e.code!=='ERR_ACCESS_DENIED'||e.permission!=='FileSystemRead')throw e;output({event:'P3_READ_DENIED',code:e.code,permission:e.permission})}
  const manifest=fs.readFileSync(p.manifestPath);if(manifest.length!==p.manifestRef.bytes||digest(manifest)!==p.manifestRef.sha256)throw Error('manifest bytes/hash drift')
  const m=JSON.parse(manifest);if(!['podcast-web-normal-packet/v1','podcast-native-phase-packet/v1'].includes(m.schema))throw Error('unsupported genuine packet schema')
  fs.writeFileSync(path.join(p.returnDir,'manifest.bin'),manifest,{flag:'wx',mode:0o600});fs.mkdirSync(path.join(p.returnDir,'members'),{mode:0o700})
  for(const [i,row]of p.members.entries()){
   if(row.path!==path.join(p.packetRoot,'files',row.relative_path)||row.relative_path.split('/').some(x=>!x||['.','..'].includes(x)))throw Error('member path outside immutable packet')
   const bytes=fs.readFileSync(row.path);if(bytes.length!==row.bytes||digest(bytes)!==row.sha256)throw Error('member bytes/hash drift')
   const fd=fs.openSync(path.join(p.returnDir,'members',String(i).padStart(4,'0')+'.bin'),'wx',0o600);try{fs.writeFileSync(fd,bytes);fs.fsyncSync(fd)}finally{fs.closeSync(fd)}
   output({event:'MEMBER_READ',index:i,bytes:bytes.length,sha256:digest(bytes),path:row.relative_path})
  }
  output({event:'RESULT',value:{status:'PERMISSION_PACKET_READ',member_count:p.members.length}});terminalStatus='API_RETURNED'
 }catch(e){output({event:'RESULT',error:{name:e.name,code:e.code,message:e.message}});terminalStatus='API_REJECTED';process.exitCode=1}
 output({event:'WORKER_FINISHED',protocol:'podcast-phase2-child/v1',result_count:resultCount,status:terminalStatus,pid:process.pid,utc:new Date().toISOString()})
 // Normal path is guarded by PERMISSION_MODE below; let real stdio end and OS exit naturally.
}
if(!PERMISSION_MODE){
 bootstrapWorker();denyNetwork();observeProcesses();installFixedCheckerObservation();if(input.enableDomainSpy===true)installDomainObservation()
 let terminalResult,terminalStatus
 try{const value=await main();terminalResult={event:'RESULT',value,shape:shape(value)};terminalStatus='API_RETURNED'}
 catch(error){if(error.fixture_failure)emit({event:'HARNESS_ERROR',error:serialized(error)});terminalResult={event:'RESULT',error:serialized(error)};terminalStatus='API_REJECTED';if(error.fixture_failure)process.exitCode=1}
 process.stdin._handle?.unref?.()
 process.once('beforeExit',()=>{
  const unsettled=[...invocations.values()].filter(row=>!row.settled)
  if(unsettled.length){emit({event:'HARNESS_ERROR',origin:'unsettled-invocation',error:{message:'genuine invocation did not settle'},invocations:unsettled});process.exitCode=1}
  emit(terminalResult)
  emit({event:'WORKER_FINISHED',protocol:'podcast-phase2-child/v1',result_count:1,status:terminalStatus,held:heldState(),invocations:[...invocations.values()],hooked:observer.hooked})
 })
}
