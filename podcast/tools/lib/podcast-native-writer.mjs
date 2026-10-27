import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { isDeepStrictEqual as equal } from 'node:util'
import { hasExactKeys, parseNativeJson } from './podcast-native-json.mjs'
import { loadEpisodeContract } from './episode-contract.mjs'
import {
  AUTHORITY_ANCHOR_FILE, AUTHORITY_BINDING_FILE,
  normalSubject, resolveFixedAuthorityRoot, resolveLineageAuthority,
} from './podcast-web-session.mjs'

const REQUEST_KEYS = ['schema', 'request_id', 'episode', 'air_date', 'slot_type', 'mode']
const REF_KEYS = ['schema', 'owner_id', 'request_id', 'request_sha256', 'authority_binding_id', 'subject_id']
const FILE_KEYS = ['path', 'bytes', 'sha256']
const CANCEL_KEYS = ['schema', 'reason']
const INTENT_KEYS = ['schema', 'operation', 'writer_ref', 'request', 'observed_at', 'previous_record_ref', 'cancel']
const RECORD_KEYS = ['schema', 'request_ref', 'writer_ref', 'state', 'sequence', 'event_ref', 'cancel', 'observed_at']
const EVENT_KEYS = ['schema', 'owner_id', 'request_sha256', 'sequence', 'previous_ref', 'state', 'observed_at', 'transition']
const ACTIVE_KEYS = ['schema', 'owner_id', 'request_id', 'record_ref']
const SHA = /^[a-f0-9]{64}$/u
const REQUEST_ID = /^\d{8}T\d{6}Z-[a-z0-9]{6,32}$/u
const FILE_IDENTITY = ['dev', 'ino', 'mode', 'uid', 'gid', 'size', 'mtimeMs', 'ctimeMs', 'nlink']
const PERMITS = new WeakMap()
let generation = 0

export class NativeWriterError extends Error {
  constructor(code, detail = '', cause) {
    super(detail ? `${code} ${detail}` : code, { cause })
    this.name = 'NativeWriterError'
    this.code = code
    this.critical = true
  }
}
const fail = (code, detail = '', cause) => { throw new NativeWriterError(code, detail, cause) }
const unknown = (detail = '', cause) => fail('NATIVE_WRITER_OWNERSHIP_UNKNOWN', detail, cause)
const critical = (error, code) => error?.critical === true && typeof error.code === 'string'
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
  constructor() { platform(); this.dirs = new Map(); this.resources = [] }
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
      // Never adopt an EEXIST race while creating a journal ancestor.
      fs.mkdirSync(file, { mode: 0o700 })
      created = true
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
      const snapshot = { dir, name, stat: after, raw, ref: freeze({ path: absolute, bytes: raw.length, sha256: sha(raw) }) }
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
  }
  close(primary) {
    let cleanup
    for (const fd of this.resources.reverse()) {
      try { fs.closeSync(fd) } catch (error) { cleanup ??= error }
    }
    this.resources.length = 0; this.dirs.clear()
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
    held = { root, fd, dir, lock, scope, dev: stat.dev, ino: stat.ino, pid: process.pid, generation: ++generation, active: true }
    PERMITS.set(permit, held)
    checkPermit(root, permit)
    return await action(permit)
  } catch (error) { primary = critical(error, 'NATIVE_WRITER_MUTEX_FAILED'); throw primary }
  finally {
    if (held) { held.active = false; PERMITS.delete(permit) }
    let cleanup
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
  const scope = new FileScope()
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
    const ctx = { root, rootDir, scope, authority, authorityDir, base: path.join(authority.root, 'native-writer'), permit, checks: [] }
    ctx.guard = () => {
      if (permit !== undefined) checkPermit(root, permit)
      scope.unchanged(binding); scope.unchanged(anchor)
      for (const check of ctx.checks) check()
    }
    ctx.guard()
    return action(ctx)
  } catch (error) { primary = critical(error, 'NATIVE_WRITER_OWNERSHIP_UNKNOWN'); throw primary }
  finally { scope.close(primary) }
}

function writeOnce(ctx, dir, name, value) {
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
    ctx.guard()
    const raw = readHeldFile(fd, written.size)
    const after = fs.fstatSync(fd), named = fs.lstatSync(file)
    if (!raw.equals(body) || !regular(after) || !regular(named) ||
        !sameIdentity(written, after) || !sameIdentity(after, named)) unknown('write readback')
    ctx.guard()
    return { dir, name, stat: after, raw,
      ref: freeze({ path: path.join(dir.path, name), bytes: raw.length, sha256: sha(raw) }) }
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
function unlinkChecked(ctx, snapshot, beforeUnlink) {
  ctx.guard(); beforeUnlink()
  const current = ctx.scope.read(snapshot.dir, snapshot.name)
  if (!sameIdentity(snapshot.stat, current.stat) || !snapshot.raw.equals(current.raw)) unknown('unlink target drift')
  ctx.guard(); beforeUnlink()
  fs.unlinkSync(childPath(snapshot.dir, snapshot.name))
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
  if (![1, 2].includes(recordNames.length)) unknown('record count')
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
    const state = sequence === 1 ? 'PREPARING' : 'CANCELLED'
    if (!hasExactKeys(record, RECORD_KEYS) || record.schema !== 'podcast-native-writer-record/v3' ||
        record.state !== state || record.sequence !== sequence || !validTimestamp(record.observed_at)) unknown('record schema')
    boundRef(ctx, record.writer_ref, request)
    if (!writerRef) writerRef = record.writer_ref
    else if (!equal(writerRef, record.writer_ref)) unknown('writer chain')
    refMatches(record.request_ref, requestSnapshot); refMatches(record.event_ref, eventSnapshot)
    if (!hasExactKeys(event, EVENT_KEYS) || event.schema !== 'podcast-native-writer-event/v3' ||
        event.owner_id !== writerRef.owner_id || event.request_sha256 !== writerRef.request_sha256 ||
        event.sequence !== sequence || event.state !== state || event.observed_at !== record.observed_at) unknown('event schema / record binding')
    if (sequence === 1) {
      if (record.cancel !== null || event.previous_ref !== null ||
          !hasExactKeys(event.transition, ['request_ref']) || !equal(event.transition.request_ref, requestSnapshot.ref)) unknown('preparing transition')
    } else {
      validateCancel(record.cancel, 'NATIVE_WRITER_OWNERSHIP_UNKNOWN')
      if (!hasExactKeys(event.transition, ['cancel', 'previous_record_ref']) ||
          !equal(event.transition.cancel, record.cancel) || !equal(event.previous_ref, events[0].snapshot.ref) ||
          !equal(event.transition.previous_record_ref, records[0].snapshot.ref) || record.observed_at < records[0].value.observed_at) unknown('cancelled transition')
      refMatches(event.previous_ref, events[0].snapshot)
      refMatches(event.transition.previous_record_ref, records[0].snapshot)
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
  const snapshot = ctx.scope.read(baseDir, 'intent.json', { optional: true })
  if (!snapshot) return null
  const value = parse(snapshot)
  if (!hasExactKeys(value, INTENT_KEYS) || value.schema !== 'podcast-native-writer-intent/v3' ||
      !['reserve', 'cancel'].includes(value.operation) || !validTimestamp(value.observed_at)) unknown('intent schema')
  validateRequest(value.request, 'NATIVE_WRITER_OWNERSHIP_UNKNOWN')
  boundRef(ctx, value.writer_ref, value.request)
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
  const preparing = histories.filter(item => item.record.state === 'PREPARING')
  const pointer = readPointer(ctx, baseDir)
  if (preparing.length > 1 || preparing.length !== Number(Boolean(pointer))) unknown('orphan or multiple owners')
  if (pointer) {
    const active = histories.find(item => item.request.request_id === pointer.value.request_id)
    if (!active || active.record.state !== 'PREPARING') unknown('terminal active pointer')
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
          } else if (prior.record.state === 'PREPARING') {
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
      if (history.record.state === 'PREPARING') {
        const baseDir = journal(ctx)
        if (!baseDir) unknown('missing own active namespace')
        pointerMatches(readPointer(ctx, baseDir), history)
        const intent = readIntent(ctx, baseDir)
        if (intent) intentMatches(intent, history, 'reserve')
      }
      ctx.guard()
      return freeze({ status: 'WRITER_READ', writer_ref: copy(history.writerRef), request: copy(history.request),
        state: history.record.state, sequence: history.record.sequence, request_ref: copy(history.requestSnapshot.ref),
        event_ref: copy(history.events.at(-1).snapshot.ref), record_ref: copy(history.recordSnapshot.ref), observed_at: history.record.observed_at })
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
        if (intent) finishCancellation(ctx, baseDir, history, intent, true)
        return result(history, 'WRITER_REUSED')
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
