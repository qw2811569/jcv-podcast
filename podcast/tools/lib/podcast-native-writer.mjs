import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { isDeepStrictEqual } from 'node:util'
import { hasExactKeys, parseNativeJson } from './podcast-native-json.mjs'
import { loadEpisodeContract } from './episode-contract.mjs'
import { normalSubject, resolveLineageAuthority } from './podcast-web-session.mjs'

const REQUEST_KEYS = ['schema', 'request_id', 'episode', 'air_date', 'slot_type', 'mode']
const REF_KEYS = ['schema', 'owner_id', 'request_id', 'request_sha256', 'authority_binding_id', 'subject_id']
const FILE_KEYS = ['path', 'bytes', 'sha256']
const CANCEL_KEYS = ['schema', 'reason']
const SHA = /^[a-f0-9]{64}$/u
const REQUEST_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/u
const PERMITS = new WeakMap()
let generation = 0

export class NativeWriterError extends Error {
  constructor(code, detail = '', cause) {
    super(detail ? `${code} ${detail}` : code, { cause })
    this.name = 'NativeWriterError'; this.code = code; this.critical = true
  }
}
const fail = (code, detail = '', cause) => { throw new NativeWriterError(code, detail, cause) }
const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
const canonical = value => Array.isArray(value) ? value.map(canonical) : value && typeof value === 'object'
  ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])])) : value
const digest = value => hash(Buffer.from(JSON.stringify(canonical(value))))
const bytesOf = value => Buffer.from(`${JSON.stringify(value, null, 2)}\n`)
const frozen = value => {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) frozen(child)
    Object.freeze(value)
  }
  return value
}
const owned = value => frozen(structuredClone(value))
const now = () => new Date().toISOString()

function rootOf(input, layout = true) {
  if (typeof input !== 'string' || !path.isAbsolute(input) || path.resolve(input) !== input || input.includes('\0')) fail('NATIVE_WRITER_PODCAST_ROOT_INVALID')
  let root
  try { root = fs.realpathSync(input) } catch (cause) { fail('NATIVE_WRITER_PODCAST_ROOT_INVALID', input, cause) }
  if (root !== input) fail('NATIVE_WRITER_PODCAST_ROOT_ALIAS')
  if (layout && path.basename(root) !== 'podcast') fail('NATIVE_WRITER_PODCAST_ROOT_INVALID')
  return root
}

function context(podcastDir) {
  const root = rootOf(podcastDir)
  const authority = resolveLineageAuthority({ podcastDir: root })
  if (authority.status !== 'AUTHORITY_BOUND') fail('NATIVE_WRITER_AUTHORITY_WAITING', authority.status)
  return { root, authority, base: path.join(authority.root, 'native-writer') }
}

function safeDirectory(parent, name, create = false) {
  if (!/^[A-Za-z0-9._:-]+$/u.test(name)) fail('NATIVE_WRITER_STATE_PATH_INVALID')
  const target = path.join(parent, name)
  if (create) { try { fs.mkdirSync(target, { mode: 0o700 }) } catch (error) { if (error.code !== 'EEXIST') throw error } }
  const stat = fs.lstatSync(target)
  if (stat.isSymbolicLink() || !stat.isDirectory()) fail('NATIVE_WRITER_STATE_PATH_INVALID', target)
  return target
}

function ensureBase(ctx) {
  try { fs.mkdirSync(ctx.base, { mode: 0o700 }) } catch (error) { if (error.code !== 'EEXIST') throw error }
  const stat = fs.lstatSync(ctx.base)
  if (stat.isSymbolicLink() || !stat.isDirectory()) fail('NATIVE_WRITER_STATE_PATH_INVALID')
}

function readRegular(file, within) {
  const relative = path.relative(within, file)
  if (relative.startsWith('..') || path.isAbsolute(relative)) fail('NATIVE_WRITER_FILE_OUTSIDE_ROOT')
  let stat
  try { stat = fs.lstatSync(file) } catch (cause) { fail('NATIVE_WRITER_FILE_MISSING', file, cause) }
  if (stat.isSymbolicLink() || !stat.isFile()) fail('NATIVE_WRITER_FILE_INVALID', file)
  const real = fs.realpathSync(file)
  if (real !== file) fail('NATIVE_WRITER_FILE_INVALID', file)
  const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW)
  try {
    const before = fs.fstatSync(fd); const bytes = fs.readFileSync(fd); const after = fs.fstatSync(fd)
    if (!before.isFile() || before.dev !== after.dev || before.ino !== after.ino || before.size !== after.size) fail('NATIVE_WRITER_FILE_DRIFT')
    return bytes
  } finally { fs.closeSync(fd) }
}

function json(file, within) {
  try { return parseNativeJson(readRegular(file, within), { code: 'NATIVE_WRITER_JSON_INVALID' }) }
  catch (error) { if (error instanceof NativeWriterError) throw error; fail('NATIVE_WRITER_JSON_INVALID', file, error) }
}

function syncDir(dir) { const fd = fs.openSync(dir, fs.constants.O_RDONLY | fs.constants.O_DIRECTORY | fs.constants.O_NOFOLLOW); try { fs.fsyncSync(fd) } finally { fs.closeSync(fd) } }
function writeOnce(file, value, root) {
  const body = bytesOf(value); let fd
  try { fd = fs.openSync(file, fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_EXCL | fs.constants.O_NOFOLLOW, 0o600) }
  catch (cause) { fail(cause.code === 'EEXIST' ? 'NATIVE_WRITER_OWNERSHIP_UNKNOWN' : 'NATIVE_WRITER_WRITE_FAILED', file, cause) }
  try { fs.writeFileSync(fd, body); fs.fsyncSync(fd) } finally { fs.closeSync(fd) }
  syncDir(path.dirname(file))
  const readback = readRegular(file, root)
  if (!readback.equals(body)) fail('NATIVE_WRITER_WRITE_READBACK_FAILED', file)
  return frozen({ path: file, bytes: readback.length, sha256: hash(readback) })
}
function unlinkDurable(file) { fs.unlinkSync(file); syncDir(path.dirname(file)); if (fs.existsSync(file)) fail('NATIVE_WRITER_UNLINK_READBACK_FAILED') }

function validateFileRef(ref, ctx) {
  if (!hasExactKeys(ref, FILE_KEYS) || typeof ref.path !== 'string' || !path.isAbsolute(ref.path) || !Number.isSafeInteger(ref.bytes) || ref.bytes <= 0 || !SHA.test(ref.sha256)) fail('NATIVE_WRITER_OWNERSHIP_UNKNOWN')
  const bytes = readRegular(ref.path, ctx.base)
  if (bytes.length !== ref.bytes || hash(bytes) !== ref.sha256) fail('NATIVE_WRITER_OWNERSHIP_UNKNOWN')
  return bytes
}
function validateRequestShape(request) {
  if (!hasExactKeys(request, REQUEST_KEYS) || request.schema !== 'podcast-native-writer-request/v1' || !REQUEST_ID.test(request.request_id) ||
      !Number.isSafeInteger(request.episode) || request.episode <= 0 || !/^\d{4}-\d{2}-\d{2}$/u.test(request.air_date) ||
      !['wed', 'fri'].includes(request.slot_type) || !['normal', 'future-prepare'].includes(request.mode)) fail('NATIVE_WRITER_REQUEST_INVALID')
  return digest(request)
}
function validateRefShape(ref) {
  if (!hasExactKeys(ref, REF_KEYS) || ref.schema !== 'podcast-native-writer-ref/v1' || !SHA.test(ref.owner_id) || !REQUEST_ID.test(ref.request_id) ||
      !SHA.test(ref.request_sha256) || !SHA.test(ref.authority_binding_id) || !SHA.test(ref.subject_id)) fail('NATIVE_WRITER_REF_INVALID')
}
function validateCancel(cancel) {
  if (!hasExactKeys(cancel, CANCEL_KEYS) || cancel.schema !== 'podcast-native-writer-cancel/v1' || typeof cancel.reason !== 'string' ||
      !cancel.reason.trim() || [...cancel.reason].length > 500) fail('NATIVE_WRITER_CANCEL_INVALID')
}

function pathsFor(ctx, requestId, create = false) {
  const requests = safeDirectory(ctx.base, 'requests', create)
  const owner = safeDirectory(requests, requestId, create)
  const events = safeDirectory(owner, 'events', create); const records = safeDirectory(owner, 'records', create)
  return { owner, events, records, request: path.join(owner, 'request.json'), intent: path.join(owner, 'intent.json') }
}
const activeFile = ctx => path.join(ctx.base, 'active.json')
function recordFile(paths, sequence) { return path.join(paths.records, `${String(sequence).padStart(8, '0')}.json`) }
function eventFile(paths, sequence) { return path.join(paths.events, `${String(sequence).padStart(8, '0')}.json`) }

function validateRecord(ctx, value, expectedRef = null) {
  const keys = ['schema', 'request_ref', 'writer_ref', 'state', 'sequence', 'event_ref', 'cancel', 'observed_at']
  if (!hasExactKeys(value, keys) || value.schema !== 'podcast-native-writer-record/v3' || !['PREPARING', 'CANCELLED'].includes(value.state) ||
      ![1, 2].includes(value.sequence) || value.sequence !== (value.state === 'PREPARING' ? 1 : 2) || typeof value.observed_at !== 'string') fail('NATIVE_WRITER_OWNERSHIP_UNKNOWN')
  validateRefShape(value.writer_ref); validateFileRef(value.request_ref, ctx); validateFileRef(value.event_ref, ctx)
  if (expectedRef && !isDeepStrictEqual(value.writer_ref, expectedRef)) fail('NATIVE_WRITER_REF_INVALID')
  if ((value.state === 'PREPARING' && value.cancel !== null) || (value.state === 'CANCELLED' && (!value.cancel || typeof value.cancel !== 'object'))) fail('NATIVE_WRITER_OWNERSHIP_UNKNOWN')
  const request = parseNativeJson(validateFileRef(value.request_ref, ctx)); const requestSha = validateRequestShape(request)
  if (requestSha !== value.writer_ref.request_sha256 || request.request_id !== value.writer_ref.request_id) fail('NATIVE_WRITER_OWNERSHIP_UNKNOWN')
  const event = parseNativeJson(validateFileRef(value.event_ref, ctx))
  const eventKeys = ['schema', 'owner_id', 'request_sha256', 'sequence', 'previous_ref', 'state', 'observed_at', 'transition']
  if (!hasExactKeys(event, eventKeys) || event.schema !== 'podcast-native-writer-event/v3' || event.owner_id !== value.writer_ref.owner_id ||
      event.request_sha256 !== requestSha || event.sequence !== value.sequence || event.state !== value.state || event.observed_at !== value.observed_at) fail('NATIVE_WRITER_OWNERSHIP_UNKNOWN')
  return { record: value, request, event }
}

function recordFromRef(ctx, ref, expected = null) {
  const value = parseNativeJson(validateFileRef(ref, ctx))
  return validateRecord(ctx, value, expected)
}
function loadActive(ctx) {
  if (!fs.existsSync(activeFile(ctx))) return null
  const pointer = json(activeFile(ctx), ctx.base)
  if (!hasExactKeys(pointer, ['schema', 'owner_id', 'request_id', 'record_ref']) || pointer.schema !== 'podcast-native-writer-active/v3') fail('NATIVE_WRITER_OWNERSHIP_UNKNOWN')
  const loaded = recordFromRef(ctx, pointer.record_ref)
  if (loaded.record.state !== 'PREPARING' || loaded.record.writer_ref.owner_id !== pointer.owner_id || loaded.request.request_id !== pointer.request_id) fail('NATIVE_WRITER_OWNERSHIP_UNKNOWN')
  return { ...loaded, recordRef: pointer.record_ref }
}
function loadHistory(ctx, writerRef) {
  validateRefShape(writerRef)
  let paths
  try { paths = pathsFor(ctx, writerRef.request_id, false) } catch (error) { if (error.cause?.code === 'ENOENT' || error.code === 'ENOENT') fail('NATIVE_WRITER_OWNERSHIP_UNKNOWN'); throw error }
  const entries = fs.readdirSync(paths.records).sort()
  if (!entries.length || entries.some(name => !/^0000000[12]\.json$/u.test(name))) fail('NATIVE_WRITER_OWNERSHIP_UNKNOWN')
  let previous = null; let latest
  for (let sequence = 1; sequence <= entries.length; sequence++) {
    const file = recordFile(paths, sequence); const bytes = readRegular(file, ctx.base)
    latest = validateRecord(ctx, parseNativeJson(bytes), writerRef)
    if (latest.record.sequence !== sequence || latest.event.previous_ref === null !== (sequence === 1)) fail('NATIVE_WRITER_OWNERSHIP_UNKNOWN')
    if (sequence === 1 && !isDeepStrictEqual(latest.event.transition, { request_ref: latest.record.request_ref })) fail('NATIVE_WRITER_OWNERSHIP_UNKNOWN')
    if (sequence === 2 && (!isDeepStrictEqual(latest.event.previous_ref, previous.event_ref) || !isDeepStrictEqual(latest.event.transition, { cancel: latest.record.cancel, previous_record_ref: previous.record_ref }))) fail('NATIVE_WRITER_OWNERSHIP_UNKNOWN')
    previous = { event_ref: latest.record.event_ref, record_ref: { path: file, bytes: bytes.length, sha256: hash(bytes) } }
  }
  return { ...latest, recordRef: previous.record_ref, paths }
}
function historyByRequest(ctx, requestId) {
  const paths = pathsFor(ctx, requestId, false)
  const count = fs.readdirSync(paths.records).length
  if (!count) fail('NATIVE_WRITER_OWNERSHIP_UNKNOWN')
  const record = json(recordFile(paths, count), ctx.base)
  return loadHistory(ctx, record.writer_ref)
}
function pendingIntents(ctx) {
  const requests = path.join(ctx.base, 'requests')
  if (!fs.existsSync(requests)) return []
  const result = []
  for (const name of fs.readdirSync(requests)) {
    const intent = path.join(requests, name, 'intent.json')
    if (fs.existsSync(intent)) result.push(intent)
  }
  return result
}

function admission(ctx, request) {
  const contract = loadEpisodeContract({ podcastDir: ctx.root, episodeArg: 'auto' })
  if (request.episode !== contract.episode || request.air_date !== contract.registry.air_date || request.slot_type !== contract.registry.slot_type) fail('NATIVE_WRITER_REQUEST_INVALID')
  if (!['planned', 'in_production'].includes(contract.registry.status)) fail('NATIVE_WRITER_EPISODE_INACTIVE')
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei' }).format(new Date())
  if (request.mode === 'normal' && request.air_date !== today) fail('NATIVE_WRITER_NORMAL_DATE_INVALID')
  if (request.mode === 'future-prepare' && request.air_date <= today) fail('NATIVE_WRITER_FUTURE_DATE_INVALID')
  const ep = `ep${request.episode}`; const blockers = ['recording-binding.json', 'cowork/recording-completed.json', 'cowork/author-transaction.json', 'cowork/inbox-transaction.json']
  if (blockers.some(relative => fs.existsSync(path.join(ctx.root, ep, relative)))) fail('NATIVE_WRITER_ADMISSION_BLOCKED')
  return contract
}

function checkPermit(root, permit) {
  const held = PERMITS.get(permit)
  if (!held || !held.active || held.root !== root || held.pid !== process.pid || held.generation <= 0) fail('NATIVE_WRITER_MUTEX_PERMIT_INVALID')
  let stat
  try { stat = fs.fstatSync(held.fd) } catch (cause) { fail('NATIVE_WRITER_MUTEX_PERMIT_INVALID', '', cause) }
  if (!stat.isFile() || stat.dev !== held.dev || stat.ino !== held.ino) fail('NATIVE_WRITER_MUTEX_PERMIT_INVALID')
}
export async function withNativeWriterMutex({ podcastDir }, action) {
  if (typeof action !== 'function') fail('NATIVE_WRITER_MUTEX_ACTION_INVALID')
  const root = rootOf(podcastDir, false); const dir = path.join(root, 'data/author-jobs')
  fs.mkdirSync(dir, { recursive: true })
  const lock = path.join(dir, 'worker.lock'); const fd = fs.openSync(lock, fs.constants.O_RDWR | fs.constants.O_CREAT | fs.constants.O_NOFOLLOW, 0o600)
  try {
    const stat = fs.fstatSync(fd); if (!stat.isFile()) fail('NATIVE_WRITER_MUTEX_INVALID')
    const child = spawnSync('/usr/bin/flock', ['-n', '-E', '75', '3'], { stdio: ['ignore', 'ignore', 'pipe', fd], encoding: 'utf8', timeout: 5000 })
    if (child.status === 75) return frozen({ status: 'AUTHOR_WORKER_BUSY' })
    if (child.error || child.status !== 0) fail('NATIVE_WRITER_MUTEX_FAILED', child.stderr || child.error?.message)
    const permit = Object.freeze({}); const held = { root, fd, dev: stat.dev, ino: stat.ino, pid: process.pid, generation: ++generation, active: true }
    PERMITS.set(permit, held)
    try { return await action(permit) } finally { held.active = false; PERMITS.delete(permit) }
  } finally { fs.closeSync(fd) }
}
function withPermit({ podcastDir, permit }, action) {
  if (permit === undefined) return withNativeWriterMutex({ podcastDir }, action)
  const root = rootOf(podcastDir, false); checkPermit(root, permit); return Promise.resolve(action())
}

function response(loaded, status = 'WRITER_REUSED') {
  return frozen({ status, writer_ref: owned(loaded.record.writer_ref), state: loaded.record.state, observed_at: loaded.record.observed_at })
}
export async function requestNativeWriter({ podcastDir, request, permit }) {
  request = owned(request); const requestSha = validateRequestShape(request)
  return withPermit({ podcastDir, permit }, () => {
    const ctx = context(podcastDir); ensureBase(ctx)
    if (pendingIntents(ctx).length) fail('NATIVE_WRITER_OWNERSHIP_UNKNOWN')
    const active = loadActive(ctx)
    if (active) {
      if (active.request.request_id === request.request_id && active.record.writer_ref.request_sha256 !== requestSha) fail('NATIVE_WRITER_REQUEST_CONFLICT')
      if (active.record.writer_ref.request_sha256 === requestSha) return response(active)
      try {
        const prior = historyByRequest(ctx, request.request_id)
        if (prior.record.writer_ref.request_sha256 !== requestSha) fail('NATIVE_WRITER_REQUEST_CONFLICT')
        return response(prior)
      } catch (error) {
        if (!['ENOENT', 'NATIVE_WRITER_FILE_MISSING', 'NATIVE_WRITER_OWNERSHIP_UNKNOWN'].includes(error.code)) throw error
      }
      return frozen({ status: 'WRITER_BUSY', writer_ref: owned(active.record.writer_ref), state: active.record.state, observed_at: now(), model_counter: 0 })
    }
    const requestsDir = path.join(ctx.base, 'requests')
    if (fs.existsSync(requestsDir) && fs.readdirSync(requestsDir).includes(request.request_id)) {
      let existing
      try {
        existing = historyByRequest(ctx, request.request_id)
      } catch (error) { if (error.code === 'NATIVE_WRITER_REQUEST_CONFLICT') throw error; fail('NATIVE_WRITER_OWNERSHIP_UNKNOWN', '', error) }
      if (existing.record.writer_ref.request_sha256 !== requestSha) fail('NATIVE_WRITER_REQUEST_CONFLICT')
      return response(existing)
    }
    const contract = admission(ctx, request)
    const paths = pathsFor(ctx, request.request_id, true)
    const requestRef = writeOnce(paths.request, request, ctx.base)
    const subject = normalSubject({ episode: contract.episodeArg, airDate: request.air_date, slotType: request.slot_type })
    const writerRef = frozen({ schema: 'podcast-native-writer-ref/v1', owner_id: crypto.randomBytes(32).toString('hex'), request_id: request.request_id,
      request_sha256: requestSha, authority_binding_id: ctx.authority.binding_id, subject_id: subject.id })
    const at = now(); const intent = { schema: 'podcast-native-writer-intent/v3', operation: 'reserve', writer_ref: writerRef, request, observed_at: at, previous_record_ref: null, cancel: null }
    writeOnce(paths.intent, intent, ctx.base)
    const event = { schema: 'podcast-native-writer-event/v3', owner_id: writerRef.owner_id, request_sha256: requestSha, sequence: 1, previous_ref: null,
      state: 'PREPARING', observed_at: at, transition: { request_ref: requestRef } }
    const eventRef = writeOnce(eventFile(paths, 1), event, ctx.base)
    const record = { schema: 'podcast-native-writer-record/v3', request_ref: requestRef, writer_ref: writerRef, state: 'PREPARING', sequence: 1, event_ref: eventRef, cancel: null, observed_at: at }
    const recordRef = writeOnce(recordFile(paths, 1), record, ctx.base)
    writeOnce(activeFile(ctx), { schema: 'podcast-native-writer-active/v3', owner_id: writerRef.owner_id, request_id: request.request_id, record_ref: recordRef }, ctx.base)
    unlinkDurable(paths.intent)
    return response({ record }, 'WRITER_RESERVED')
  })
}

export function readNativeWriter({ podcastDir, writerRef, permit }) {
  writerRef = owned(writerRef); validateRefShape(writerRef); const root = rootOf(podcastDir)
  if (permit !== undefined) checkPermit(root, permit)
  const ctx = context(root); const loaded = loadHistory(ctx, writerRef)
  return frozen({ status: 'WRITER_READ', writer_ref: owned(loaded.record.writer_ref), request: owned(loaded.request), state: loaded.record.state,
    sequence: loaded.record.sequence, request_ref: owned(loaded.record.request_ref), event_ref: owned(loaded.record.event_ref), record_ref: owned(loaded.recordRef), observed_at: loaded.record.observed_at })
}

export async function cancelNativeWriter({ podcastDir, writerRef, cancel, permit }) {
  writerRef = owned(writerRef); cancel = owned(cancel); validateRefShape(writerRef); validateCancel(cancel)
  return withPermit({ podcastDir, permit }, () => {
    const ctx = context(podcastDir); const loaded = loadHistory(ctx, writerRef)
    if (loaded.record.state === 'CANCELLED') {
      if (!isDeepStrictEqual(loaded.record.cancel, cancel)) fail('NATIVE_WRITER_CANCEL_CONFLICT')
      const active = loadActive(ctx)
      if (active && isDeepStrictEqual(active.record.writer_ref, writerRef)) unlinkDurable(activeFile(ctx))
      if (fs.existsSync(loaded.paths.intent)) {
        const intent = json(loaded.paths.intent, ctx.base)
        if (intent.operation !== 'cancel' || !isDeepStrictEqual(intent.writer_ref, writerRef) || !isDeepStrictEqual(intent.cancel, cancel) ||
            !isDeepStrictEqual(intent.previous_record_ref, { path: recordFile(loaded.paths, 1), ...(() => {
              const bytes = readRegular(recordFile(loaded.paths, 1), ctx.base); return { bytes: bytes.length, sha256: hash(bytes) }
            })() })) fail('NATIVE_WRITER_OWNERSHIP_UNKNOWN')
        unlinkDurable(loaded.paths.intent)
      }
      return response(loaded)
    }
    if (loaded.record.state !== 'PREPARING') fail('NATIVE_WRITER_OWNERSHIP_UNKNOWN')
    const active = loadActive(ctx)
    if (!active || !isDeepStrictEqual(active.record.writer_ref, writerRef)) fail('NATIVE_WRITER_OWNERSHIP_UNKNOWN')
    const at = now(); const intent = { schema: 'podcast-native-writer-intent/v3', operation: 'cancel', writer_ref: writerRef, request: loaded.request, observed_at: at,
      previous_record_ref: loaded.recordRef, cancel }
    writeOnce(loaded.paths.intent, intent, ctx.base)
    const event = { schema: 'podcast-native-writer-event/v3', owner_id: writerRef.owner_id, request_sha256: writerRef.request_sha256, sequence: 2,
      previous_ref: loaded.record.event_ref, state: 'CANCELLED', observed_at: at, transition: { cancel, previous_record_ref: loaded.recordRef } }
    const eventRef = writeOnce(eventFile(loaded.paths, 2), event, ctx.base)
    const record = { schema: 'podcast-native-writer-record/v3', request_ref: loaded.record.request_ref, writer_ref: writerRef, state: 'CANCELLED', sequence: 2,
      event_ref: eventRef, cancel, observed_at: at }
    const recordRef = writeOnce(recordFile(loaded.paths, 2), record, ctx.base)
    validateRecord(ctx, parseNativeJson(validateFileRef(recordRef, ctx)), writerRef)
    const pointer = loadActive(ctx)
    if (!pointer || !isDeepStrictEqual(pointer.record.writer_ref, writerRef) || !isDeepStrictEqual(pointer.recordRef, loaded.recordRef)) fail('NATIVE_WRITER_OWNERSHIP_UNKNOWN')
    unlinkDurable(activeFile(ctx)); unlinkDurable(loaded.paths.intent)
    return response({ record }, 'WRITER_CANCELLED')
  })
}
