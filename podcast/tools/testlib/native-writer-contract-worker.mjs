import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { syncBuiltinESMExports } from 'node:module'

// v3 is a new observer. The sealed v2 worker is never modified by this file.
const RealDate = Date
const names = ['openSync', 'closeSync', 'readSync', 'writeSync', 'writeFileSync', 'readFileSync',
  'fsyncSync', 'fdatasyncSync', 'mkdirSync', 'unlinkSync', 'fstatSync', 'lstatSync', 'readlinkSync', 'realpathSync']
const native = Object.fromEntries(names.map(name => [name, fs[name].bind(fs)]))
let observerDepth = 0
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
    if (/\/native-writer\/requests\/[^/]+\/intent\.json$/u.test(file)) return 'LOCAL_INTENT'
    if (/\/native-writer\/active\.json$/u.test(file)) return 'ACTIVE'
    if (/\/native-writer\/requests\/[^/]+\/request\.json$/u.test(file)) return 'REQUEST'
    if (/\/native-writer\/requests\/[^/]+\/events\/[0-9]+\.json$/u.test(file)) return 'EVENT'
    if (/\/native-writer\/requests\/[^/]+\/records\/[0-9]+\.json$/u.test(file)) return 'RECORD'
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
      mode: stat.mode, readCursor: 0, reads: [], dirty: false, lastWriteSha: null }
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
    emit({ event: 'IO_BOUNDARY', ...details, operation: input.operation, role, point })
    if (!barrierUsed && input.barrier?.role === role && input.barrier?.point === point) {
      barrierUsed = true
      emit({ event: 'BARRIER', ...details, operation: input.operation, role, point })
      waitByte()
    }
  }
  function beforeOpen(file, flags) {
    let physical = normalized(file)
    try { physical = original.realpathSync(file) } catch {}
    const writable = typeof flags === 'number' ? Boolean(flags & (fs.constants.O_WRONLY | fs.constants.O_RDWR)) :
      typeof flags === 'string' && /[wa+]/u.test(flags)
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
    item.dirty = true
    emit({ event: 'IO_WRITE_CHUNK', ...publicInfo(item), via, bytesWritten })
    if (complete) coldWrite(item, via)
  }
  function recordRead(item, bytes, position, via) {
    if (!item?.role || !item.regular) return
    const offset = position === null || position === undefined ? item.readCursor : Number(position)
    if (!Number.isSafeInteger(offset) || offset < 0) { gap('read-position', publicInfo(item)); return }
    if (position === null || position === undefined) item.readCursor += bytes.length
    item.reads.push({ offset, bytes: Buffer.from(bytes) })
    emit({ event: 'IO_READ_CHUNK', ...publicInfo(item), via, offset, bytes: bytes.length, sha256: sha(bytes) })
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
        bytes: raw.length, sha256: sha(raw), rawBase64: raw.toString('base64') })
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
    if (!item.directory && item.role && (item.dirty || item.writable)) {
      if (item.dirty) coldWrite(item, via)
      pending.push({ role: item.role, parent: path.dirname(item.path), kind: 'write', path: item.path })
      boundary(item.role, 'FILE-FSYNC', { ...publicInfo(item), via })
    } else if (item.directory) {
      const index = pending.findLastIndex(row => row.parent === item.path)
      if (index >= 0) {
        const row = pending.splice(index, 1)[0]
        boundary(row.role, row.kind === 'unlink' ? 'UNLINK-DIR-FSYNC' : 'DIR-FSYNC',
          { ...publicInfo(item), target: row.path, via })
      }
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
    try { const stat = original.lstatSync(file); return { name: normalized(file), dev: stat.dev, ino: stat.ino, size: stat.size, regular: stat.isFile() } }
    catch { return null }
  }
  function pathnameRead(before, file, bytes, via) {
    if (!before || !bytes) return
    const after = original.lstatSync(file)
    if (!before.regular || !after.isFile() || before.dev !== after.dev || before.ino !== after.ino ||
        before.size !== after.size || bytes.length !== after.size) {
      gap('pathname-read-identity-or-completeness', { path: before.name, via }); return
    }
    emit({ event: 'IO_READ', path: before.name, suppliedPath: String(file), role: roleOf(before.name),
      fd: null, product_fd: null, fd_kind: 'pathname-return-before-after', dev: before.dev, ino: before.ino, via,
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
    try { return original.closeSync(fd) } finally { fdInfo.delete(fd) }
  }
  fs.writeSync = function(fd, ...args) {
    if (observerDepth) return original.writeSync(fd, ...args)
    const count = original.writeSync(fd, ...args); recordWrite(fd, count, 'writeSync'); return count
  }
  fs.readSync = function(fd, ...args) {
    if (observerDepth) return original.readSync(fd, ...args)
    const count = original.readSync(fd, ...args); const spec = readSpec(args)
    if (spec.buffer) recordRead(itemFor(fd), returnedBytes(spec.buffer).subarray(spec.offset, spec.offset + count), spec.position, 'readSync')
    else if (itemFor(fd)?.role) gap('readSync-overload', publicInfo(itemFor(fd)))
    return count
  }
  fs.fsyncSync = function(fd) { const result = original.fsyncSync(fd); if (!observerDepth) syncComplete(fd, 'fsyncSync'); return result }
  fs.fdatasyncSync = function(fd) { const result = original.fdatasyncSync(fd); if (!observerDepth) syncComplete(fd, 'fdatasyncSync'); return result }
  fs.writeFileSync = function(file, value, ...rest) {
    if (observerDepth) return original.writeFileSync(file, value, ...rest)
    const result = original.writeFileSync(file, value, ...rest)
    if (typeof file === 'number') recordWrite(file, returnedBytes(value, rest[0])?.length, 'writeFileSync', true)
    else if (roleOf(normalized(file))) {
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
    const value = original.readFileSync(file, ...rest); const bytes = returnedBytes(value, rest[0])
    if (typeof file === 'number') { if (bytes) recordRead(itemFor(file), bytes, null, 'readFileSync') }
    else pathnameRead(before, file, bytes, 'readFileSync-path')
    return value
  }
  function created(file, existed) {
    if (existed) return
    const name = normalized(file)
    if (/\/native-writer$/u.test(name)) boundary('BOOTSTRAP', 'CREATED', { path: name, suppliedPath: String(file) })
    if (/\/native-writer\/requests(?:\/|$)/u.test(name)) emit({ event: 'IO_MKDIR', role: 'OWNER', path: name, suppliedPath: String(file) })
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
      const result = await operations.read(...args); const spec = readSpec(args, result.buffer)
      recordRead(item, returnedBytes(result.buffer).subarray(spec.offset, spec.offset + result.bytesRead), spec.position, 'FileHandle.read'); return result
    }
    handle.readFile = async (...args) => {
      const value = await operations.readFile(...args); const bytes = returnedBytes(value, args[0])
      if (bytes) recordRead(item, bytes, null, 'FileHandle.readFile'); else if (item.role) gap('FileHandle.readFile-result', publicInfo(item))
      return value
    }
    for (const name of ['readv', 'writev']) handle[name] = async (...args) => {
      if (item.role) gap('FileHandle.' + name, publicInfo(item))
      return operations[name](...args)
    }
    handle.close = async () => { try { return await operations.close() } finally { fdInfo.delete(fd) } }
    return handle
  }
  promises.mkdir = async function(file, ...rest) { const before = existed(file); const result = await asyncOriginal.mkdir(file, ...rest); created(file, before); return result }
  promises.unlink = async function(file) { const name = normalized(file); const result = await asyncOriginal.unlink(file); unlinked(name, file); return result }
  promises.readFile = async function(file, ...args) {
    if (typeof file?.readFile === 'function') return file.readFile(...args)
    const before = pathnameBefore(file)
    const value = await asyncOriginal.readFile(file, ...args)
    pathnameRead(before, file, returnedBytes(value, args[0]), 'promises.readFile')
    return value
  }
  promises.writeFile = async function(file, ...args) {
    if (typeof file?.writeFile === 'function') return file.writeFile(...args)
    const result = await asyncOriginal.writeFile(file, ...args)
    if (roleOf(normalized(file))) {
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
    'readvSync', 'writevSync', 'createReadStream', 'createWriteStream', 'rename', 'renameSync', 'copyFile', 'copyFileSync']) {
    const operation = fs[name].bind(fs)
    fs[name] = function(first, ...args) {
      if (observerDepth) return operation(first, ...args)
      const item = typeof first === 'number' ? itemFor(first) : null
      const targetRole = ['rename', 'renameSync', 'copyFile', 'copyFileSync'].includes(name) ? roleOf(normalized(args[0])) : null
      if (item?.role || targetRole || typeof first !== 'number' && roleOf(normalized(first))) gap(name, item ? publicInfo(item) : { path: normalized(first) })
      return operation(first, ...args)
    }
  }
  // Builtin named ESM bindings must see the same observers as default fs imports.
  syncBuiltinESMExports()
}

export function serialized(error) {
  return { name: error?.name, code: error?.code, critical: error?.critical, message: String(error?.message ?? error),
    stack: error?.stack, cause: error?.cause ? { name: error.cause.name, code: error.cause.code, message: error.cause.message } : null }
}
let writer
async function invoke(operation, args, permit) {
  emit({ event: 'API_ENTER', operation, request_id: args.request?.request_id, writer_ref: args.writerRef })
  try {
    let value
    const options = { ...args }
    if (permit !== undefined) options.permit = permit
    if (operation === 'request') value = await writer.requestNativeWriter(options)
    else if (operation === 'read') {
      value = writer.readNativeWriter(options)
      if (value && typeof value.then === 'function') throw new Error('sync read returned Promise')
    } else if (operation === 'cancel') value = await writer.cancelNativeWriter(options)
    else throw new Error('bad worker operation')
    const result = { ok: true, value }
    emit({ event: 'API_END', operation, result }); return result
  } catch (error) {
    const result = { ok: false, error: serialized(error) }
    emit({ event: 'API_END', operation, result }); return result
  }
}
async function main() {
  if (input.operation === 'probe') {
    const file = path.join(input.probeRoot, 'probe.bin'); const bytes = Buffer.from('real local barrier\n')
    const fd = fs.openSync(file, fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_EXCL, 0o600)
    try { fs.writeFileSync(fd, bytes); fs.fsyncSync(fd) } finally { fs.closeSync(fd) }
    const dir = fs.openSync(input.probeRoot, fs.constants.O_RDONLY | fs.constants.O_DIRECTORY)
    try { fs.fsyncSync(dir) } finally { fs.closeSync(dir) }
    const raw = fs.readFileSync(file)
    emit({ event: 'PROBE_READY', file, bytes: raw.length, sha256: sha(raw), original: bytes.toString('base64') })
    waitByte(); return { ok: true, value: { status: 'PROBE_RELEASED' } }
  }
  try { writer = await import('../lib/podcast-native-writer.mjs') }
  catch (error) { emit({ event: 'HARNESS_ERROR', origin: 'module-load', error: serialized(error) }); return { ok: false, error: serialized(error) } }
  emit({ event: 'MODULE_READY' })
  if (input.operation === 'batch') {
    const results = []
    for (const step of input.steps) results.push(await invoke(step.operation, { podcastDir: input.podcastDir, ...step.args }))
    return { ok: true, value: results }
  }
  if (input.operation === 'wire') {
    const parser = await import('../lib/podcast-native-json.mjs')
    const legal = await invoke('request', { podcastDir: input.podcastDir, request: input.request })
    const read = legal.ok ? await invoke('read', { podcastDir: input.podcastDir, writerRef: legal.value.writer_ref }) : null
    const bad = await invoke('request', { podcastDir: input.podcastDir, request: { ...input.request, request_id: 'kernel-invalid' } })
    const error = new writer.NativeWriterError('NATIVE_WRITER_REFERENCE', 'test', new Error('mechanical cause'))
    return { ok: true, value: { writerExports: Object.keys(writer).sort(), jsonExports: Object.keys(parser).sort(), legal, read, bad,
      frozenResult: legal.ok ? Object.isFrozen(legal.value) : false,
      frozenRef: legal.ok ? Object.isFrozen(legal.value.writer_ref) : false,
      frozenRead: read?.ok ? Object.isFrozen(read.value) && Object.isFrozen(read.value.request) : false,
      error: serialized(error) } }
  }
  if (input.operation === 'hold') {
    const value = await writer.withNativeWriterMutex({ podcastDir: input.podcastDir }, async () => {
      emit({ event: 'LOCKED' }); waitByte(); return { status: 'RELEASED' }
    })
    return { ok: true, value }
  }
  if (input.operation === 'permit') {
    if (input.variant === 'forged') return invoke('request', { podcastDir: input.podcastDir, request: input.request, permit: Object.freeze({}) })
    if (input.variant === 'expired') {
      let captured
      await writer.withNativeWriterMutex({ podcastDir: input.podcastDir }, async permit => { captured = permit; return null })
      return invoke('request', { podcastDir: input.podcastDir, request: input.request }, captured)
    }
    return writer.withNativeWriterMutex({ podcastDir: input.podcastDir }, async permit => {
      if (input.variant === 'crossroot') return invoke('request', { podcastDir: input.otherPodcastDir, request: input.otherRequest }, permit)
      const first = await invoke('request', { podcastDir: input.podcastDir, request: input.request }, permit)
      if (!first.ok) return first
      if (input.variant === 'swap') { emit({ event: 'LOCK_SWAP_READY', writer_ref: first.value.writer_ref }); waitByte() }
      if (input.variant === 'swap') return invoke('request', { podcastDir: input.podcastDir, request: input.request }, permit)
      const read = await invoke('read', { podcastDir: input.podcastDir, writerRef: first.value.writer_ref }, permit)
      return { ok: true, value: { first, read } }
    })
  }
  const args = { podcastDir: input.podcastDir }
  if (input.operation === 'request') args.request = input.request
  if (input.operation === 'read' || input.operation === 'cancel') args.writerRef = input.writerRef
  if (input.operation === 'cancel') args.cancel = input.cancel
  return invoke(input.operation, args)
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  bootstrapWorker()
  try {
    const result = await main()
    emit({ event: 'RESULT', ...result })
  } catch (error) {
    emit({ event: 'RESULT', ok: false, error: serialized(error) })
  }
}
