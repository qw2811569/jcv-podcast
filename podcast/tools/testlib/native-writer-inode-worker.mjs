import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { syncBuiltinESMExports } from 'node:module'

// Independent test observer. Cold verification is suppressed and labelled; it
// never stands in for bytes returned by a product read.
const RealDate = Date
const sha = raw => crypto.createHash('sha256').update(raw).digest('hex')
const utc = () => new RealDate().toISOString()
const syncNames = ['openSync', 'closeSync', 'readSync', 'writeSync', 'readFileSync', 'writeFileSync',
  'fstatSync', 'lstatSync', 'statSync', 'fsyncSync', 'fdatasyncSync', 'readlinkSync', 'realpathSync']
const native = Object.fromEntries(syncNames.map(name => [name, fs[name].bind(fs)]))
let depth = 0
const original = Object.fromEntries(syncNames.map(name => [name, (...args) => {
  depth++
  try { return native[name](...args) } finally { depth-- }
}]))
let sequence = 0
const emit = row => original.writeSync(1, JSON.stringify({ ...row, sequence: ++sequence, pid: process.pid, realUtc: utc() }) + '\n')
const serialize = error => ({ name: error?.name, code: error?.code, critical: error?.critical,
  message: String(error?.message ?? error), stack: error?.stack,
  cause: error?.cause ? { name: error.cause.name, message: error.cause.message, code: error.cause.code } : null })
const identity = stat => ({ dev: stat.dev, ino: stat.ino, mode: stat.mode, nlink: stat.nlink,
  uid: stat.uid, gid: stat.gid, size: stat.size, mtimeMs: stat.mtimeMs, ctimeMs: stat.ctimeMs,
  regular: stat.isFile(), directory: stat.isDirectory() })
const generationKeys = ['dev', 'ino', 'mode', 'nlink', 'uid', 'gid', 'size', 'mtimeMs', 'ctimeMs', 'regular']
const sameGeneration = (a, b) => a && b && generationKeys.every(key => a[key] === b[key])

function controlByte() {
  const buffer = Buffer.alloc(1)
  // This pipe may block. There is deliberately NO claimed worker deadline:
  // the parent arms a real phase watchdog before S, verifies /proc identity,
  // and performs bounded TERM/KILL + close/reap. Any intervention is HARNESS /
  // UNKNOWN, never product timeout evidence or EXPECTED_RED.
  emit({ event: 'CONTROL_WAIT_ENTER', supervision: 'parent-watchdog-only' })
  for (;;) {
    try {
      const count = original.readSync(0, buffer, 0, 1, null)
      if (count === 1) { emit({ event: 'CONTROL_WAIT_EXIT', byte: buffer.toString() }); return buffer.toString() }
      if (count === 0) throw new Error('parent control pipe closed')
    } catch (error) { if (!['EAGAIN', 'EWOULDBLOCK', 'EINTR'].includes(error.code)) throw error }
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5)
  }
}

function installObserver(input) {
  const descriptors = new Map()
  let openSequence = 0
  let faultUsed = false
  function gap(operation, details = {}) {
    emit({ event: 'HARNESS_ERROR', origin: 'observer-gap', operation, ...details,
      error: { name: 'ObserverGap', code: 'OBSERVER_GAP', message: 'unsupported legal IO: ' + operation } })
  }
  function actualPath(value) {
    if (value instanceof URL) value = fileURLToPath(value)
    if (Buffer.isBuffer(value)) value = value.toString('utf8')
    if (typeof value !== 'string') return String(value)
    const anchor = /^\/proc\/(?:self|[0-9]+)\/fd\/([0-9]+)(?:\/(.*))?$/u.exec(value)
    if (anchor) {
      const prefix = value.slice(0, value.indexOf('/fd/') + 4) + anchor[1]
      try {
        const parent = original.readlinkSync(prefix)
        return anchor[2] === undefined ? parent : path.resolve(parent, anchor[2])
      } catch (error) { gap('parent-fd-name', { suppliedPath: value, code: error.code }); return value }
    }
    const absolute = path.resolve(value)
    try { return path.join(original.realpathSync(path.dirname(absolute)), path.basename(absolute)) }
    catch { return absolute }
  }
  function roleOf(name) {
    if (/\/native-writer\/intent\.json$/u.test(name)) return 'INTENT'
    if (/\/native-writer\/requests\/[^/]+\/request\.json$/u.test(name)) return 'REQUEST'
    if (/\/native-writer\/requests\/[^/]+\/records\/[0-9]+\.json$/u.test(name)) return 'RECORD'
    if (/\/native-writer\/requests\/[^/]+\/events\/[0-9]+\.json$/u.test(name)) return 'EVENT'
    if (/\/native-writer\/active\.json$/u.test(name)) return 'ACTIVE'
    return null
  }
  const publicItem = item => ({ open_id: item.openId, fd: item.fd, path: item.path,
    suppliedPath: item.suppliedPath, role: item.role, created: item.created, opened: item.opened,
    descriptor_kind: 'product-open' })
  function opened(fd, file, flags, via) {
    let name = actualPath(file)
    try { name = original.readlinkSync('/proc/self/fd/' + fd) } catch {}
    const stat = original.fstatSync(fd)
    const exclusive = typeof flags === 'number' ? Boolean(flags & fs.constants.O_EXCL) && Boolean(flags & fs.constants.O_CREAT)
      : typeof flags === 'string' && flags.includes('x')
    const item = { fd, path: name, suppliedPath: String(file), role: roleOf(name), openId: ++openSequence,
      created: exclusive && stat.isFile(), opened: identity(stat), reads: [], wrote: false,
      synced: false, completeRead: false, readGeneration: null, lastWriteSha: null, lastWriteIdentity: null }
    descriptors.set(fd, item)
    if (item.role) emit({ event: 'IO_OPEN', ...publicItem(item), flags, via })
    return item
  }
  function itemFor(fd) {
    if (!descriptors.has(fd)) {
      try { return opened(fd, '/proc/self/fd/' + fd, 0, 'previously-unobserved-descriptor') }
      catch { return null }
    }
    return descriptors.get(fd)
  }
  function readPosition(fd, explicit) {
    if (explicit !== null && explicit !== undefined) return Number(explicit)
    const text = original.readFileSync('/proc/self/fdinfo/' + fd, 'utf8')
    const match = /^pos:\s*([0-9]+)$/mu.exec(text)
    if (!match) throw new Error('own fd position unavailable')
    return Number(match[1])
  }
  function window(item, point) {
    if (faultUsed || !input.faultRole || item?.role !== input.faultRole || !item.created || !item.wrote || item.completeRead) return
    faultUsed = true
    emit({ event: 'SWAP_WINDOW', ...publicItem(item), point, synced: item.synced,
      complete_product_read_before_window: item.completeRead })
    if (controlByte() !== 'R') throw new Error('invalid parent swap resume byte')
    emit({ event: 'SWAP_RESUMED', ...publicItem(item), point })
  }
  function beforeRead(item, via) {
    window(item, 'BEFORE_PRODUCT_SAME_FD_READ')
    if (!item?.role || !item.opened.regular) return null
    const before = identity(original.fstatSync(item.fd))
    emit({ event: 'IO_READ_BEGIN', ...publicItem(item), via, identity: before,
      evidence_kind: 'observer-fstat-before-real-product-read' })
    return before
  }
  function coldWrite(item, via) {
    if (!item?.role || !item.wrote || !item.opened.regular) return
    try {
      const before = original.fstatSync(item.fd)
      const raw = original.readFileSync('/proc/self/fd/' + item.fd)
      const after = original.fstatSync(item.fd)
      if (before.dev !== item.opened.dev || before.ino !== item.opened.ino ||
          !sameGeneration(identity(before), identity(after)) || raw.length !== after.size) {
        gap('cold-write-snapshot-drift', publicItem(item)); return
      }
      if (sha(raw) !== item.lastWriteSha || !sameGeneration(item.lastWriteIdentity, identity(after))) {
        item.lastWriteSha = sha(raw)
        item.lastWriteIdentity = identity(after)
        emit({ event: 'IO_WRITE', ...publicItem(item), via, identity: identity(after), bytes: raw.length,
          sha256: sha(raw), rawBase64: raw.toString('base64'), evidence_kind: 'observer-cold-after-real-product-write' })
      }
    } catch (error) { gap('cold-write-snapshot', { ...publicItem(item), error: serialize(error) }) }
  }
  function wrote(fd, count, via, complete = false) {
    const item = itemFor(fd)
    if (!item?.role) return
    item.wrote ||= count > 0
    if (count > 0) { item.reads = []; item.readGeneration = null; item.completeRead = false; item.synced = false }
    emit({ event: 'IO_WRITE_CHUNK', ...publicItem(item), via, bytesWritten: count })
    if (complete) coldWrite(item, via)
  }
  function bytesOf(value, encoding) {
    if (Buffer.isBuffer(value)) return value
    if (ArrayBuffer.isView(value)) return Buffer.from(value.buffer, value.byteOffset, value.byteLength)
    if (typeof value === 'string') return Buffer.from(value, typeof encoding === 'string' ? encoding : encoding?.encoding ?? 'utf8')
    return null
  }
  function readReturned(item, raw, position, via, before) {
    if (!item?.role || !item.opened.regular) return
    if (!raw || !Number.isSafeInteger(position) || position < 0) { gap('read-buffer-or-position', publicItem(item)); return }
    const stat = original.fstatSync(item.fd)
    const after = identity(stat)
    emit({ event: 'IO_READ_CHUNK', ...publicItem(item), via, position, bytes: raw.length, sha256: sha(raw),
      identity: after, identityBefore: before, evidence_kind: 'product-returned-bytes' })
    if (!sameGeneration(before, after)) {
      emit({ event: 'IO_READ_GENERATION_DRIFT', ...publicItem(item), via, before, after })
      item.reads = []; item.readGeneration = null; item.completeRead = false; return
    }
    if (item.readGeneration && !sameGeneration(item.readGeneration, before)) {
      emit({ event: 'IO_READ_GENERATION_RESET', ...publicItem(item), via, previous: item.readGeneration, current: before })
      item.reads = []; item.completeRead = false
    }
    item.readGeneration = before
    item.reads.push({ position, raw: Buffer.from(raw) })
    let end = 0
    const parts = []
    for (const row of [...item.reads].sort((a, b) => a.position - b.position)) {
      if (row.position > end) break
      const skip = end - row.position
      if (skip < row.raw.length) { const part = row.raw.subarray(skip); parts.push(part); end += part.length }
    }
    if (stat.isFile() && stat.dev === item.opened.dev && stat.ino === item.opened.ino && stat.size > 0 && end === stat.size) {
      const full = Buffer.concat(parts)
      item.completeRead = true
      emit({ event: 'IO_READ', ...publicItem(item), via, identity: after, generation: before,
        identity_observation: 'observer snapshots; product comparison requires separate source review', bytes: full.length,
        sha256: sha(full), rawBase64: full.toString('base64'), evidence_kind: 'product-returned-complete-bytes' })
      item.reads = []
    }
  }
  function readSpec(args, returnedBuffer) {
    if (ArrayBuffer.isView(args[0])) {
      const options = args[1] && typeof args[1] === 'object' ? args[1] : null
      return { buffer: returnedBuffer ?? args[0], offset: options ? options.offset ?? 0 : args[1] ?? 0,
        position: options ? options.position : args[3] }
    }
    const options = args[0] ?? {}
    return { buffer: returnedBuffer ?? options.buffer, offset: options.offset ?? 0, position: options.position }
  }
  function afterSync(fd, via) {
    const item = itemFor(fd)
    if (!item) return
    if (item.role && item.opened.regular) {
      item.synced = true; coldWrite(item, via)
      emit({ event: 'IO_FILE_FSYNC', ...publicItem(item), via, identity: identity(original.fstatSync(fd)) })
    } else if (item.opened.directory && item.path.includes('/native-writer')) emit({ event: 'IO_DIR_FSYNC', ...publicItem(item), via })
  }
  function afterClose(item, via) {
    if (item?.role) {
      emit({ event: 'IO_CLOSE', ...publicItem(item), via, complete_product_read: item.completeRead })
      window(item, 'AFTER_CREATED_FD_CLOSE_BEFORE_READBACK')
    }
  }
  fs.openSync = function(file, flags, ...args) {
    if (depth) return original.openSync(file, flags, ...args)
    const fd = original.openSync(file, flags, ...args); opened(fd, file, flags, 'openSync'); return fd
  }
  fs.closeSync = function(fd) {
    if (depth) return original.closeSync(fd)
    const item = descriptors.get(fd)
    const result = original.closeSync(fd)
    descriptors.delete(fd); afterClose(item, 'closeSync'); return result
  }
  fs.writeSync = function(fd, ...args) {
    if (depth) return original.writeSync(fd, ...args)
    const count = original.writeSync(fd, ...args); wrote(fd, count, 'writeSync'); return count
  }
  fs.writeFileSync = function(file, value, ...args) {
    if (depth) return original.writeFileSync(file, value, ...args)
    const result = original.writeFileSync(file, value, ...args)
    if (typeof file === 'number') wrote(file, bytesOf(value, args[0])?.length ?? 0, 'writeFileSync', true)
    else if (roleOf(actualPath(file))) gap('writeFileSync-path-internal-open', { path: actualPath(file) })
    return result
  }
  fs.readSync = function(fd, ...args) {
    if (depth) return original.readSync(fd, ...args)
    const item = itemFor(fd); const before = beforeRead(item, 'readSync')
    const spec = readSpec(args); const position = readPosition(fd, spec.position)
    const count = original.readSync(fd, ...args)
    const raw = bytesOf(spec.buffer)
    if (raw) readReturned(item, raw.subarray(spec.offset, spec.offset + count), position, 'readSync', before)
    else if (item?.role) gap('readSync-overload', publicItem(item))
    return count
  }
  function pathnameRead(file, operation, encoding) {
    const name = actualPath(file), role = roleOf(name)
    const before = role ? original.lstatSync(file) : null
    const value = operation(); const raw = bytesOf(value, encoding)
    if (role) {
      const after = original.lstatSync(file)
      if (!raw || !before.isFile() || !after.isFile() || !sameGeneration(identity(before), identity(after)) ||
          raw.length !== after.size) gap('pathname-read-identity', { path: name, role })
      else emit({ event: 'IO_READ', path: name, suppliedPath: String(file), role, fd: null, open_id: null,
        created: false, descriptor_kind: 'pathname-return-before-after', via: 'readFile-path', identity: identity(after), generation: identity(before),
        bytes: raw.length, sha256: sha(raw), rawBase64: raw.toString('base64'), evidence_kind: 'product-returned-complete-bytes' })
    }
    return value
  }
  fs.readFileSync = function(file, ...args) {
    if (depth) return original.readFileSync(file, ...args)
    if (typeof file !== 'number') return pathnameRead(file, () => original.readFileSync(file, ...args), args[0])
    const item = itemFor(file); const before = beforeRead(item, 'readFileSync')
    const position = readPosition(file, null); const value = original.readFileSync(file, ...args)
    readReturned(item, bytesOf(value, args[0]), position, 'readFileSync', before); return value
  }
  for (const name of ['fsyncSync', 'fdatasyncSync']) fs[name] = function(fd) {
    if (depth) return original[name](fd)
    const result = original[name](fd); afterSync(fd, name); return result
  }
  fs.fstatSync = function(fd, ...args) {
    if (depth) return original.fstatSync(fd, ...args)
    const result = original.fstatSync(fd, ...args); const item = descriptors.get(fd)
    if (item?.role) emit({ event: 'IO_FSTAT', ...publicItem(item), identity: identity(result) })
    return result
  }
  for (const name of ['lstatSync', 'statSync']) fs[name] = function(file, ...args) {
    if (depth) return original[name](file, ...args)
    const result = original[name](file, ...args); const actual = actualPath(file); const role = roleOf(actual)
    if (role) emit({ event: 'IO_NAMED_STAT', path: actual, suppliedPath: String(file), role, via: name, identity: identity(result) })
    return result
  }
  const promises = fs.promises
  const asyncNative = Object.fromEntries(['open', 'readFile', 'writeFile'].map(name => [name, promises[name].bind(promises)]))
  promises.open = async function(file, flags, ...args) {
    const handle = await asyncNative.open(file, flags, ...args)
    const fd = handle.fd; const item = opened(fd, file, flags, 'promises.open')
    const operations = Object.fromEntries(['close', 'read', 'readFile', 'write', 'writeFile', 'sync', 'datasync', 'stat', 'readv', 'writev']
      .map(name => [name, handle[name].bind(handle)]))
    handle.close = async () => {
      const result = await operations.close(); descriptors.delete(fd); afterClose(item, 'FileHandle.close'); return result
    }
    handle.write = async (...values) => { const result = await operations.write(...values); wrote(fd, result.bytesWritten, 'FileHandle.write'); return result }
    handle.writeFile = async (...values) => { const result = await operations.writeFile(...values); wrote(fd, bytesOf(values[0], values[1])?.length ?? 0, 'FileHandle.writeFile', true); return result }
    handle.read = async (...values) => {
      const before = beforeRead(item, 'FileHandle.read'); const spec = readSpec(values); const position = readPosition(fd, spec.position)
      const result = await operations.read(...values); const raw = bytesOf(result.buffer)
      if (raw) readReturned(item, raw.subarray(spec.offset, spec.offset + result.bytesRead), position, 'FileHandle.read', before)
      else gap('FileHandle.read-buffer', publicItem(item))
      return result
    }
    handle.readFile = async (...values) => {
      const before = beforeRead(item, 'FileHandle.readFile'); const position = readPosition(fd, null); const value = await operations.readFile(...values)
      readReturned(item, bytesOf(value, values[0]), position, 'FileHandle.readFile', before); return value
    }
    for (const [name, via] of [['sync', 'FileHandle.sync'], ['datasync', 'FileHandle.datasync']]) handle[name] = async () => {
      const result = await operations[name](); afterSync(fd, via); return result
    }
    handle.stat = async (...values) => { const value = await operations.stat(...values); if (item.role) emit({ event: 'IO_FSTAT', ...publicItem(item), identity: identity(value) }); return value }
    for (const name of ['readv', 'writev']) handle[name] = async (...values) => {
      if (item.role) gap('FileHandle.' + name, publicItem(item)); return operations[name](...values)
    }
    return handle
  }
  promises.readFile = async function(file, ...args) {
    if (typeof file?.readFile === 'function') return file.readFile(...args)
    const name = actualPath(file), role = roleOf(name), before = role ? original.lstatSync(file) : null
    const value = await asyncNative.readFile(file, ...args), raw = bytesOf(value, args[0])
    if (role) {
      const after = original.lstatSync(file)
      if (!raw || !before.isFile() || !after.isFile() || !sameGeneration(identity(before), identity(after)) || raw.length !== after.size) gap('promises.readFile-path', { path: name, role })
      else emit({ event: 'IO_READ', path: name, role, fd: null, open_id: null, created: false,
        descriptor_kind: 'pathname-return-before-after', identity: identity(after), generation: identity(before), bytes: raw.length, sha256: sha(raw),
        rawBase64: raw.toString('base64'), evidence_kind: 'product-returned-complete-bytes' })
    }
    return value
  }
  promises.writeFile = async function(file, ...args) {
    if (typeof file?.writeFile === 'function') return file.writeFile(...args)
    const value = await asyncNative.writeFile(file, ...args)
    if (roleOf(actualPath(file))) gap('promises.writeFile-path-internal-open', { path: actualPath(file) })
    return value
  }
  for (const name of ['open', 'close', 'read', 'write', 'readFile', 'writeFile', 'fsync', 'fdatasync',
    'readv', 'writev', 'readvSync', 'writevSync', 'createReadStream', 'createWriteStream']) {
    const operation = fs[name].bind(fs)
    fs[name] = function(first, ...args) {
      if (depth) return operation(first, ...args)
      const item = typeof first === 'number' ? descriptors.get(first) : null
      if (item?.role || typeof first !== 'number' && roleOf(actualPath(first))) gap(name, item ? publicItem(item) : { path: actualPath(first) })
      return operation(first, ...args)
    }
  }
  syncBuiltinESMExports()
}

function shape(value) {
  const result = []
  function visit(item, at) {
    if (!item || typeof item !== 'object') return
    result.push({ path: at, frozen: Object.isFrozen(item), keys: Reflect.ownKeys(item).map(String).sort() })
    for (const key of Object.keys(item)) visit(item[key], at + '.' + key)
  }
  visit(value, '$'); return result
}

async function main() {
  const input = JSON.parse(original.readFileSync(process.argv[2], 'utf8'))
  if (!['request', 'read', 'cancel'].includes(input.method) ||
      input.faultRole && !['INTENT', 'REQUEST', 'RECORD'].includes(input.faultRole)) throw new Error('invalid test worker input')
  const stat = original.readFileSync('/proc/self/stat', 'utf8')
  const startTicks = stat.slice(stat.lastIndexOf(')') + 2).split(' ')[19]
  emit({ event: 'WORKER_READY', argv: process.argv, ppid: process.ppid, startTicks, observer: 'native-writer-inode-io/v1' })
  if (controlByte() !== 'S') throw new Error('invalid parent start byte')
  installObserver(input)
  const api = await import('../lib/podcast-native-writer.mjs')
  const args = { ...input.args, podcastDir: input.podcastDir }
  emit({ event: 'API_ENTER', method: input.method, args })
  try {
    const value = input.method === 'request' ? await api.requestNativeWriter(args)
      : input.method === 'read' ? api.readNativeWriter(args) : await api.cancelNativeWriter(args)
    emit({ event: 'RESULT', ok: true, value, shape: shape(value),
      syncRead: input.method === 'read' && !(value && typeof value.then === 'function') })
  } catch (error) {
    emit({ event: 'RESULT', ok: false, error: serialize(error), nativeError: error instanceof api.NativeWriterError })
  }
  emit({ event: 'WORKER_FINISHED' })
}
main().catch(error => { emit({ event: 'HARNESS_ERROR', origin: 'worker', error: serialize(error) }); process.exitCode = 2 })
