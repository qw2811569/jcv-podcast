import fs from 'node:fs'
import path from 'node:path'
import childProcess from 'node:child_process'
import crypto from 'node:crypto'
import { syncBuiltinESMExports } from 'node:module'
import { bootstrapWorker, serialized } from './native-writer-contract-worker.mjs'

const { input, emit, original, waitByte, utc } = bootstrapWorker()
const clone = value => structuredClone(value)
function shape(value) {
  const rows = []; const seen = new WeakSet()
  function visit(item, at) {
    if (!item || typeof item !== 'object') return
    if (seen.has(item)) return
    seen.add(item)
    rows.push({ path: at, keys: Reflect.ownKeys(item).map(String).sort(), frozen: Object.isFrozen(item),
      array: Array.isArray(item), prototype: Object.getPrototypeOf(item) === null ? 'null' :
        Object.getPrototypeOf(item) === Object.prototype ? 'Object' : Object.getPrototypeOf(item)?.constructor?.name })
    for (const key of Object.keys(item)) visit(item[key], at + '/' + key)
  }
  visit(value, '')
  return rows
}
let writer
async function call(method, args) {
  emit({ event: 'API_ENTER', operation: method, request_id: args.request?.request_id, writer_ref: args.writerRef })
  try {
    const value = method === 'request' ? await writer.requestNativeWriter(args) :
      method === 'cancel' ? await writer.cancelNativeWriter(args) : writer.readNativeWriter(args)
    const syncRead = method !== 'read' || !value || typeof value.then !== 'function'
    const result = { ok: true, value, shape: shape(value), syncRead }
    emit({ event: 'API_END', operation: method, result }); return result
  } catch (error) {
    const result = { ok: false, error: serialized(error), nativeError: error instanceof writer.NativeWriterError }
    emit({ event: 'API_END', operation: method, result }); return result
  }
}
function mutate(action) {
  try { action(); return { ok: true } } catch (error) { return { ok: false, error: serialized(error) } }
}
function lockFds() {
  const lock = path.join(input.podcastDir, 'data/author-jobs/worker.lock')
  return fs.readdirSync('/proc/self/fd').filter(name => /^[0-9]+$/u.test(name)).flatMap(name => {
    try {
      const target = original.readlinkSync('/proc/self/fd/' + name)
      const stat = original.fstatSync(Number(name))
      return target === lock ? [{ fd: Number(name), path: target, dev: stat.dev, ino: stat.ino }] : []
    } catch { return [] }
  })
}

// Test-side syscall observation only. The public helper receives exactly its
// original {podcastDir} argument, without a checker/clock/root/Git override.
async function authorityCall() {
  const targets = input.authorityTargets
  const saved = Object.fromEntries(['openSync', 'closeSync', 'readSync', 'readFileSync', 'fstatSync'].map(name => [name, fs[name]]))
  const savedSpawn = childProcess.spawnSync
  const opened = []; const closed = []
  const savedStackLimit = Error.stackTraceLimit; Error.stackTraceLimit = 50
  let used = false
  function actualPath(value) {
    if (typeof value === 'number') {
      try { return original.readlinkSync('/proc/self/fd/' + value) } catch { return null }
    }
    const name = Buffer.isBuffer(value) ? value.toString() : String(value)
    const match = /^\/proc\/(?:self|[0-9]+)\/fd\/([0-9]+)(?:\/(.*))?$/u.exec(name)
    if (match) {
      try {
        const prefix = name.slice(0, name.indexOf('/fd/') + 4) + match[1]
        const parent = original.readlinkSync(prefix)
        return match[2] === undefined ? parent : path.resolve(parent, match[2])
      } catch { return null }
    }
    return path.resolve(name)
  }
  function role(value) {
    const name = actualPath(value)
    return Object.entries(targets).find(([, target]) => name === target)?.[0] ?? null
  }
  function helperFrame() {
    const stack = new Error('actual authority syscall boundary').stack
    return stack.includes('/podcast-web-session.mjs:') ? stack : null
  }
  function pause(point, value, details = {}) {
    const found = role(value); const stack = helperFrame()
    if (!found || !stack) return
    emit({ event: 'AUTHORITY_IO', role: found, point, actualPath: actualPath(value), supplied: String(value), stack, ...details })
    const fault = input.authorityFault
    if (!used && fault && found === fault.role && point === fault.point) {
      used = true
      emit({ event: 'AUTHORITY_BOUNDARY', role: found, point, actualPath: actualPath(value), supplied: String(value), stack, ...details })
      waitByte()
    }
  }
  function afterRead(value, bytes, via) {
    if (!bytes?.length) return
    pause('AFTER-READ', value, { via, bytes: bytes.length,
      sha256: cryptoSha(bytes), rawBase64: bytes.toString('base64') })
  }
  function cryptoSha(bytes) {
    // Uses the already imported Node crypto through no candidate validator.
    return crypto.createHash('sha256').update(bytes).digest('hex')
  }
  function authorityFds() {
    return fs.readdirSync('/proc/self/fd').flatMap(name => {
      try {
        const target = original.readlinkSync('/proc/self/fd/' + name)
        return Object.values(targets).includes(target) ? [{ fd: Number(name), path: target }] : []
      } catch { return [] }
    })
  }
  fs.openSync = function(file, flags, ...args) {
    pause('BEFORE-LEAF-OPEN', file, { via: 'openSync', flags })
    const fd = saved.openSync(file, flags, ...args)
    const found = role(fd)
    if (helperFrame()) {
      const stat = original.fstatSync(fd)
      const row = { role: found, fd, actualPath: actualPath(fd), flags,
        dev: stat.dev, ino: stat.ino, mode: stat.mode, regular: stat.isFile(), directory: stat.isDirectory() }
      opened.push(row); emit({ event: 'AUTHORITY_OPEN_RETURN', ...row })
    }
    return fd
  }
  fs.closeSync = function(fd) {
    const result = saved.closeSync(fd)
    if (opened.some(row => row.fd === fd)) { closed.push({ fd, at: utc() }); emit({ event: 'AUTHORITY_CLOSE_RETURN', fd }) }
    return result
  }
  fs.readFileSync = function(file, ...args) {
    if (typeof file !== 'number') pause('BEFORE-LEAF-OPEN', file, { via: 'readFileSync' })
    const value = saved.readFileSync(file, ...args)
    const bytes = Buffer.isBuffer(value) ? value : Buffer.from(value, typeof args[0] === 'string' ? args[0] : args[0]?.encoding ?? 'utf8')
    afterRead(file, bytes, 'readFileSync'); return value
  }
  fs.readSync = function(fd, buffer, ...args) {
    const count = saved.readSync(fd, buffer, ...args)
    const offset = !ArrayBuffer.isView(buffer) ? buffer?.offset ?? 0 : typeof args[0] === 'object' ? args[0]?.offset ?? 0 : args[0] ?? 0
    const data = ArrayBuffer.isView(buffer) ? buffer : buffer?.buffer
    if (data) afterRead(fd, Buffer.from(data.buffer, data.byteOffset, data.byteLength).subarray(offset, offset + count), 'readSync')
    return count
  }
  fs.fstatSync = function(fd, ...args) {
    const stat = saved.fstatSync(fd, ...args)
    if (role(fd) && helperFrame()) emit({ event: 'AUTHORITY_FSTAT', role: role(fd), fd, actualPath: actualPath(fd),
      dev: String(stat.dev), ino: String(stat.ino), size: String(stat.size), mode: String(stat.mode), regular: stat.isFile() })
    return stat
  }
  childProcess.spawnSync = function(command, args, options) {
    const isGit = typeof command === 'string' && path.basename(command) === 'git'
    if (isGit) emit({ event: 'GIT_SPAWN_ENTER', command, args, cwd: options?.cwd, timeout: options?.timeout,
      killSignal: options?.killSignal ?? 'SIGTERM', maxBuffer: options?.maxBuffer, startedUtc: utc() })
    const result = savedSpawn(command, args, options)
    if (isGit) emit({ event: 'GIT_SPAWN_RETURN', command, args, childPid: result.pid, status: result.status, signal: result.signal,
      error: result.error ? { code: result.error.code, errno: result.error.errno, syscall: result.error.syscall } : null,
      stdoutBytes: Buffer.byteLength(result.stdout ?? ''), stderrBytes: Buffer.byteLength(result.stderr ?? ''),
      finishedUtc: utc(), timeout: options?.timeout, killSignal: options?.killSignal ?? 'SIGTERM', maxBuffer: options?.maxBuffer })
    return result
  }
  syncBuiltinESMExports()
  const before = authorityFds()
  try {
    let web
    try { web = await import('../lib/podcast-web-session.mjs') }
    catch (error) { emit({ event: 'HARNESS_ERROR', origin: 'authority-module-load', error: serialized(error) }); return { ok: false, error: serialized(error) } }
    emit({ event: 'API_ENTER', operation: 'resolveLineageAuthority' })
    const value = web.resolveLineageAuthority({ podcastDir: input.podcastDir })
    if (value && typeof value.then === 'function') return { ok: false, error: { message: 'original sync public helper returned Promise' } }
    emit({ event: 'API_END', operation: 'resolveLineageAuthority', result: { ok: true, value } })
    const openFdsRemaining = opened.filter(row => {
      try { const stat = original.fstatSync(row.fd); return stat.dev === row.dev && stat.ino === row.ino } catch { return false }
    })
    return { ok: true, value: { authority: value, beforeFds: before, afterFds: authorityFds(), opened, closed, openFdsRemaining, faultReached: used } }
  } finally {
    for (const [name, operation] of Object.entries(saved)) fs[name] = operation
    childProcess.spawnSync = savedSpawn; Error.stackTraceLimit = savedStackLimit; syncBuiltinESMExports()
  }
}
async function main() {
  let injected = false; let targetFd = null
  const secondary = new Error('test-side close completed; secondary diagnostic')
  secondary.code = 'TEST_SECONDARY_CLOSE'
  const savedClose = fs.closeSync; const savedOpen = fs.promises.open
  if (input.operation === 'acceptance-critical' && input.secondaryClose) {
    fs.closeSync = function(fd) {
      const result = savedClose(fd)
      if (fd === targetFd && !injected) {
        injected = true; emit({ event: 'TEST_CLOSE_AFTER_SUCCESS', fd, secondary: serialized(secondary) }); throw secondary
      }
      return result
    }
    fs.promises.open = async function(...args) {
      const handle = await savedOpen(...args); const fd = handle.fd; const close = handle.close.bind(handle)
      handle.close = async () => {
        const result = await close()
        if (fd === targetFd && !injected) {
          injected = true; emit({ event: 'TEST_CLOSE_AFTER_SUCCESS', fd, secondary: serialized(secondary) }); throw secondary
        }
        return result
      }
      return handle
    }
    syncBuiltinESMExports()
  }
  try {
    if (['acceptance-authority', 'acceptance-git-bound'].includes(input.operation)) return await authorityCall()
    try { writer = await import('../lib/podcast-native-writer.mjs') }
    catch (error) { emit({ event: 'HARNESS_ERROR', origin: 'module-load', error: serialized(error) }); return { ok: false, error: serialized(error) } }
    emit({ event: 'MODULE_READY' })
    const root = { podcastDir: input.podcastDir }
    if (input.operation === 'acceptance-call') return call(input.method, { ...root, ...input.args })
    if (input.operation === 'acceptance-forged') return call('request', { ...root, request: input.request, permit: Object.freeze({}) })
    if (input.operation === 'acceptance-owned') {
      const originalRequest = clone(input.request)
      const options = { ...root, request: clone(input.request) }
      emit({ event: 'OWNED_REQUEST_ATTEMPT', original: originalRequest })
      const task = writer.requestNativeWriter(options)
      const requestMutation = mutate(() => { options.request.air_date = '1900-01-01'; options.request.mode = 'normal'; options.request.request_id = 'caller-mutated'; options.podcastDir = '/caller-mutated' })
      let reserved
      try { const value = await task; reserved = { ok: true, value, shape: shape(value) } }
      catch (error) { reserved = { ok: false, error: serialized(error) } }
      const result = { originalRequest, requestMutation, callerRequest: options.request, callerFrozen: shape(options), reserved }
      if (!reserved.ok) return { ok: true, value: result }
      const writerRef = clone(reserved.value.writer_ref)
      result.readBefore = await call('read', { ...root, writerRef })
      if (!result.readBefore.ok) return { ok: true, value: result }
      result.persistentRequest = JSON.parse(original.readFileSync(result.readBefore.value.request_ref.path, 'utf8'))
      const cancel = { schema: 'podcast-native-writer-cancel/v1', reason: 'owned cancellation original' }
      const cancelOptions = { ...root, writerRef: clone(writerRef), cancel: clone(cancel) }
      emit({ event: 'OWNED_CANCEL_ATTEMPT', writerRef, cancel })
      const cancellation = writer.cancelNativeWriter(cancelOptions)
      result.cancelMutation = mutate(() => { cancelOptions.cancel.reason = 'caller mutation after call'; cancelOptions.writerRef.subject_id = 'c'.repeat(64); cancelOptions.podcastDir = '/caller-mutated' })
      result.callerCancelFrozen = shape(cancelOptions)
      result.originalCancel = cancel
      try { const value = await cancellation; result.cancelled = { ok: true, value, shape: shape(value) } }
      catch (error) { result.cancelled = { ok: false, error: serialized(error) } }
      result.readAfter = await call('read', { ...root, writerRef })
      if (result.readAfter.ok) result.persistentRecord = JSON.parse(original.readFileSync(result.readAfter.value.record_ref.path, 'utf8'))
      return { ok: true, value: result }
    }
    if (input.operation === 'acceptance-frames') {
      const rows = []
      const reserve = await call('request', { ...root, request: input.request }); rows.push({ label: 'reserve', result: reserve })
      if (!reserve.ok) return { ok: true, value: rows }
      const writerRef = reserve.value.writer_ref
      rows.push({ label: 'reuse', result: await call('request', { ...root, request: Object.fromEntries(Object.entries(input.request).reverse()) }) })
      rows.push({ label: 'read', result: await call('read', { ...root, writerRef }) })
      rows.push({ label: 'foreignbusy', result: await call('request', { ...root, request: { ...input.request, request_id: input.otherRequestId } }) })
      const cancel = { schema: 'podcast-native-writer-cancel/v1', reason: 'exact frames cancellation' }
      rows.push({ label: 'cancel', result: await call('cancel', { ...root, writerRef, cancel }) })
      rows.push({ label: 'cancel-reuse', result: await call('cancel', { ...root, writerRef, cancel }) })
      rows.push({ label: 'terminal-read', result: await call('read', { ...root, writerRef }) })
      return { ok: true, value: rows }
    }
    if (input.operation === 'acceptance-critical') {
      const cause = new Error('original mechanical cause')
      const sentinel = new writer.NativeWriterError('NATIVE_WRITER_TEST_SENTINEL', 'critical primary identity', cause)
      const before = lockFds(); let during = []; let caught
      emit({ event: 'MUTEX_SENTINEL_ATTEMPT', secondaryClose: Boolean(input.secondaryClose), before })
      try {
        await writer.withNativeWriterMutex(root, async () => {
          during = lockFds()
          if (during.length !== 1) {
            emit({ event: 'HARNESS_ERROR', origin: 'test-close-target', error: { message: 'own live lock fd not uniquely observable' }, during })
            throw new Error('own lock fd observation missing')
          }
          targetFd = during[0].fd
          emit({ event: 'MUTEX_SENTINEL_THROW', during, primary: serialized(sentinel) })
          throw sentinel
        })
      } catch (error) { caught = error }
      const after = lockFds()
      return { ok: true, value: { before, during, after, injected, caught: caught ? serialized(caught) : null,
        sameIdentity: caught === sentinel, sameCause: caught?.cause === cause, critical: caught?.critical,
        nativeError: caught instanceof writer.NativeWriterError, secondary: serialized(secondary),
        secondaryClose: Boolean(input.secondaryClose) } }
    }
    emit({ event: 'HARNESS_ERROR', origin: 'unknown-acceptance-operation', error: { message: String(input.operation) } })
    return { ok: false, error: { message: 'unknown acceptance operation' } }
  } finally {
    fs.closeSync = savedClose; fs.promises.open = savedOpen; syncBuiltinESMExports()
  }
}
try { emit({ event: 'RESULT', ...await main() }) }
catch (error) { emit({ event: 'RESULT', ok: false, error: serialized(error) }) }
