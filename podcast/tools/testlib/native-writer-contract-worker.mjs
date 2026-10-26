import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'

const RealDate = Date
const original = Object.fromEntries(['openSync', 'closeSync', 'readSync', 'writeSync', 'writeFileSync',
  'readFileSync', 'fsyncSync', 'mkdirSync', 'unlinkSync', 'fstatSync', 'lstatSync', 'readlinkSync',
  'realpathSync'].map(name => [name, fs[name].bind(fs)]))
const utc = () => new RealDate().toISOString()
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
const emit = event => original.writeSync(1, JSON.stringify({ ...event, pid: process.pid, realUtc: utc() }) + '\n')
const input = JSON.parse(original.readFileSync(process.argv[2], 'utf8'))
const startTicks = (() => {
  const text = original.readFileSync('/proc/self/stat', 'utf8')
  return text.slice(text.lastIndexOf(')') + 2).split(' ')[19]
})()
function waitByte() {
  const byte = Buffer.alloc(1); const deadline = RealDate.now() + 15000
  while (RealDate.now() < deadline) {
    try { if (original.readSync(0, byte, 0, 1, null) === 1) return byte.toString() }
    catch (error) { if (!['EAGAIN', 'EWOULDBLOCK', 'EINTR'].includes(error.code)) throw error }
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5)
  }
  throw new Error('test control pipe deadline')
}
emit({ event: 'WORKER_READY', ppid: process.ppid, argv: process.argv, startTicks })
waitByte()

const base = input.podcastDir ? null : input.probeRoot
const fdInfo = new Map(); const pending = []; let barrierUsed = false; let fifoUsed = false
const normalized = value => typeof value === 'string' ? path.resolve(value) : String(value)
function roleOf(file) {
  if (input.probeRoot && file.startsWith(path.resolve(input.probeRoot) + path.sep)) return 'PROBE'
  if (/\/native-writer\/intent\.json$/u.test(file)) return 'INTENT'
  if (/\/native-writer\/requests\/[^/]+\/intent\.json$/u.test(file)) return 'LOCAL_INTENT'
  if (/\/native-writer\/active\.json$/u.test(file)) return 'ACTIVE'
  if (/\/native-writer\/requests\/[^/]+\/request\.json$/u.test(file)) return 'REQUEST'
  if (/\/native-writer\/requests\/[^/]+\/events\/\d+\.json$/u.test(file)) return 'EVENT'
  if (/\/native-writer\/requests\/[^/]+\/records\/\d+\.json$/u.test(file)) return 'RECORD'
  return null
}
function infoFor(fd, file, flags) {
  let name = file
  try { name = original.readlinkSync('/proc/self/fd/' + fd) } catch {}
  const stat = original.fstatSync(fd)
  const writable = typeof flags === 'number' ? Boolean(flags & (fs.constants.O_WRONLY | fs.constants.O_RDWR)) :
    typeof flags === 'string' && /[wa+]/u.test(flags)
  return { fd, path: normalized(name), role: roleOf(normalized(name)), writable, directory: stat.isDirectory(),
    dev: stat.dev, ino: stat.ino, mode: stat.mode }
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
  if (!fifoUsed && input.fifoSwap && physical === path.resolve(input.fifoSwap)) {
    const writable = typeof flags === 'number' ? Boolean(flags & (fs.constants.O_WRONLY | fs.constants.O_RDWR)) :
      typeof flags === 'string' && /[wa+]/u.test(flags)
    if (!writable) {
      fifoUsed = true
      emit({ event: 'FIFO_SWAP_READY', target: normalized(file), flags })
      waitByte()
      emit({ event: 'FIFO_OPEN_ENTER', target: normalized(file), flags })
    }
  }
}
function syncComplete(fd) {
  const item = fdInfo.get(fd)
  if (!item) return
  if (!item.directory && item.writable && item.role) {
    pending.push({ role: item.role, parent: path.dirname(item.path), kind: 'write', path: item.path })
    boundary(item.role, 'FILE-FSYNC', item)
  } else if (item.directory) {
    const index = pending.findLastIndex(row => row.parent === item.path)
    if (index >= 0) {
      const row = pending.splice(index, 1)[0]
      boundary(row.role, row.kind === 'unlink' ? 'UNLINK-DIR-FSYNC' : 'DIR-FSYNC', { ...item, target: row.path })
    }
  }
}
fs.openSync = function(file, flags, ...rest) {
  beforeOpen(file, flags)
  const fd = original.openSync(file, flags, ...rest)
  const item = infoFor(fd, file, flags); fdInfo.set(fd, item)
  if (item.role) emit({ event: 'IO_OPEN', ...item, flags })
  return fd
}
fs.closeSync = function(fd) { try { return original.closeSync(fd) } finally { fdInfo.delete(fd) } }
fs.fsyncSync = function(fd) { const result = original.fsyncSync(fd); syncComplete(fd); return result }
fs.writeFileSync = function(file, value, ...rest) {
  const result = original.writeFileSync(file, value, ...rest)
  const item = typeof file === 'number' ? fdInfo.get(file) : { path: normalized(file), role: roleOf(normalized(file)) }
  if (item?.role) {
    const bytes = Buffer.isBuffer(value) ? value : Buffer.from(value)
    emit({ event: 'IO_WRITE', ...item, bytes: bytes.length, sha256: sha(bytes), rawBase64: bytes.toString('base64') })
  }
  return result
}
fs.readFileSync = function(file, ...rest) {
  const value = original.readFileSync(file, ...rest)
  const item = typeof file === 'number' ? fdInfo.get(file) : { path: normalized(file), role: roleOf(normalized(file)) }
  if (item?.role) {
    const bytes = Buffer.isBuffer(value) ? value : Buffer.from(value)
    emit({ event: 'IO_READ', ...item, bytes: bytes.length, sha256: sha(bytes) })
  }
  return value
}
fs.mkdirSync = function(file, ...rest) {
  let existed = true
  try { original.lstatSync(file) } catch (error) { if (error.code === 'ENOENT') existed = false; else throw error }
  const result = original.mkdirSync(file, ...rest)
  if (!existed && /\/native-writer$/u.test(normalized(file))) boundary('BOOTSTRAP', 'CREATED', { path: normalized(file) })
  if (!existed && /\/native-writer\/requests(?:\/|$)/u.test(normalized(file))) emit({ event: 'IO_MKDIR', role: 'OWNER', path: normalized(file) })
  return result
}
fs.unlinkSync = function(file) {
  const result = original.unlinkSync(file); const name = normalized(file); const role = roleOf(name)
  if (role) {
    pending.push({ role, parent: path.dirname(name), kind: 'unlink', path: name })
    boundary(role, 'AFTER-UNLINK', { path: name })
  }
  return result
}
// Observe actual FileHandle operations too; equivalent async IO is not source-text gated.
const promises = fs.promises
const asyncOpen = promises.open.bind(promises); const asyncMkdir = promises.mkdir.bind(promises); const asyncUnlink = promises.unlink.bind(promises)
promises.open = async function(file, flags, ...rest) {
  beforeOpen(file, flags)
  const handle = await asyncOpen(file, flags, ...rest)
  const item = infoFor(handle.fd, file, flags); fdInfo.set(handle.fd, item)
  if (item.role) emit({ event: 'IO_OPEN', ...item, flags })
  const sync = handle.sync.bind(handle); const close = handle.close.bind(handle)
  const readFile = handle.readFile.bind(handle)
  handle.sync = async () => { const result = await sync(); syncComplete(handle.fd); return result }
  handle.readFile = async (...args) => {
    const value = await readFile(...args); const bytes = Buffer.isBuffer(value) ? value : Buffer.from(value)
    if (item.role) emit({ event: 'IO_READ', ...item, bytes: bytes.length, sha256: sha(bytes) })
    return value
  }
  handle.close = async () => { const fd = handle.fd; try { return await close() } finally { fdInfo.delete(fd) } }
  return handle
}
promises.mkdir = async function(file, ...rest) {
  let existed = true
  try { original.lstatSync(file) } catch (error) { if (error.code === 'ENOENT') existed = false; else throw error }
  const result = await asyncMkdir(file, ...rest)
  if (!existed && /\/native-writer$/u.test(normalized(file))) boundary('BOOTSTRAP', 'CREATED', { path: normalized(file) })
  if (!existed && /\/native-writer\/requests(?:\/|$)/u.test(normalized(file))) emit({ event: 'IO_MKDIR', role: 'OWNER', path: normalized(file) })
  return result
}
promises.unlink = async function(file) {
  const result = await asyncUnlink(file); const name = normalized(file); const role = roleOf(name)
  if (role) { pending.push({ role, parent: path.dirname(name), kind: 'unlink', path: name }); boundary(role, 'AFTER-UNLINK', { path: name }) }
  return result
}
if (input.syntheticNow) {
  const epoch = RealDate.parse(input.syntheticNow)
  if (!Number.isFinite(epoch)) throw new Error('bad test synthetic clock')
  globalThis.Date = class extends RealDate {
    constructor(...args) { super(...(args.length ? args : [epoch])) }
    static now() { return epoch }
  }
  emit({ event: 'TEST_CLOCK', syntheticNow: input.syntheticNow, actualNow: utc() })
}
function serialized(error) {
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
try {
  const result = await main()
  emit({ event: 'RESULT', ...result })
} catch (error) {
  // A loaded product exception is behavioural; load/setup errors have explicit HARNESS_ERROR above.
  emit({ event: 'RESULT', ok: false, error: serialized(error) })
}
