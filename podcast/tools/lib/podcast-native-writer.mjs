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
  createNativeResourceLedger, releaseNativeResourceLedger, reserveNativeResource,
  commitNativeResource, cancelNativeResource, chargeNativeResourceContent,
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
function readHeldFile(fd, size, resourceLedger) {
  if (resourceLedger) chargeNativeResourceContent(resourceLedger, fs.fstatSync(fd, { bigint: true }))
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
  constructor(resourceLedger) { platform(); this.resourceLedger = resourceLedger; this.dirs = new Map(); this.resources = []; this.createdDirs = new Map() }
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
    let fd, primary, reservation = reserveNativeResource(this.resourceLedger, 'directory')
    try {
      fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_DIRECTORY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK)
      const stat = fs.fstatSync(fd), after = fs.lstatSync(file)
      if (!stat.isDirectory() || stat.dev !== named.dev || stat.ino !== named.ino ||
          after.dev !== stat.dev || after.ino !== stat.ino || !after.isDirectory() ||
          fs.readlinkSync(fdPath(fd)) !== absolute) unknown('directory drift')
      const dir = { fd, path: absolute, name, parent, dev: stat.dev, ino: stat.ino }
      commitNativeResource(this.resourceLedger, reservation, stat); reservation = null
      this.resources.push(fd); this.dirs.set(absolute, dir); fd = undefined
      if (created) { guard(); this.verify(); fs.fsyncSync(dir.fd); this.verifyDir(dir) }
      return dir
    } catch (error) { primary = error; throw error }
    finally { if (reservation) cancelNativeResource(this.resourceLedger, reservation); if (fd !== undefined) closeFd(fd, primary) }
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
    let fd, primary, reservation = reserveNativeResource(this.resourceLedger, 'file')
    try {
      // A FIFO substitution between lstat and open cannot block the process.
      fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK)
      const before = fs.fstatSync(fd)
      if (!regular(before) || !sameIdentity(named, before) || fs.readlinkSync(fdPath(fd)) !== absolute) unknown('file identity')
      commitNativeResource(this.resourceLedger, reservation, before); reservation = null
      chargeNativeResourceContent(this.resourceLedger, before)
      const raw = readHeldFile(fd, before.size, this.resourceLedger), after = fs.fstatSync(fd), current = fs.lstatSync(file)
      if (!regular(after) || !regular(current) || !sameIdentity(before, after) ||
          !sameIdentity(after, current) || raw.length !== after.size || raw.length === 0) unknown('file drift')
      this.verify()
      const snapshot = { dir, name, stat: after, ns: fullIdentity(fs.fstatSync(fd, { bigint: true })), raw, ref: freeze({ path: absolute, bytes: raw.length, sha256: sha(raw) }) }
      if (keep) { snapshot.fd = fd; this.resources.push(fd); fd = undefined }
      return snapshot
    } catch (error) { primary = error; throw error }
    finally { if (reservation) cancelNativeResource(this.resourceLedger, reservation); if (fd !== undefined) closeFd(fd, primary) }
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
  let scope, fd, primary, held, permit, resourceLedger
  try {
    const { podcastDir } = options(input, ['podcastDir'], ['podcastDir'], 'NATIVE_WRITER_PODCAST_ROOT_INVALID')
    const root = assertRoot(podcastDir)
    if (typeof action !== 'function') fail('NATIVE_WRITER_MUTEX_ACTION_INVALID')
    resourceLedger = createNativeResourceLedger(Object.freeze({ kind: 'writer-mutex' }))
    scope = new FileScope(resourceLedger); scope.dir(root)
    const dir = scope.dir(path.join(root, 'data', 'author-jobs'), { create: true })
    const lock = path.join(dir.path, 'worker.lock'), namedPath = childPath(dir, 'worker.lock')
    let before
    try { before = fs.lstatSync(namedPath) }
    catch (error) { if (error.code !== 'ENOENT') throw error }
    if (before && !regular(before)) fail('NATIVE_WRITER_MUTEX_INVALID')
    scope.verify()
    const lockReservation = reserveNativeResource(resourceLedger, 'file')
    try { fd = fs.openSync(namedPath, fs.constants.O_RDWR | fs.constants.O_CREAT | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK, 0o600) }
    catch (error) { cancelNativeResource(resourceLedger, lockReservation); throw error }
    const stat = fs.fstatSync(fd), named = fs.lstatSync(namedPath)
    if (!regular(stat) || !regular(named) || stat.dev !== named.dev || stat.ino !== named.ino ||
        before && (before.dev !== stat.dev || before.ino !== stat.ino) || fs.readlinkSync(fdPath(fd)) !== lock) fail('NATIVE_WRITER_MUTEX_INVALID')
    commitNativeResource(resourceLedger, lockReservation, stat)
    const child = spawnSync('/usr/bin/flock', ['-n', '-E', '75', '3'], {
      stdio: ['ignore', 'ignore', 'pipe', fd], encoding: 'utf8', timeout: 5000,
      killSignal: 'SIGKILL', maxBuffer: 65536,
    })
    if (child.error) throw critical(child.error, 'NATIVE_WRITER_MUTEX_FAILED')
    if (child.status === 75) return freeze({ status: 'AUTHOR_WORKER_BUSY' })
    if (child.status !== 0) fail('NATIVE_WRITER_MUTEX_FAILED', child.stderr || String(child.status))
    if (!Number.isSafeInteger(generation + 1)) fail('NATIVE_WRITER_MUTEX_FAILED', 'generation exhausted')
    permit = Object.freeze({})
    held = { root, fd, dir, lock, scope, resourceLedger, dev: stat.dev, ino: stat.ino, pid: process.pid, generation: ++generation, active: true, handles: new Set() }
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
    if (resourceLedger) { try { releaseNativeResourceLedger(resourceLedger) } catch (error) { cleanup ??= error } }
    if (!primary && cleanup) throw critical(cleanup, 'NATIVE_WRITER_CLOSE_FAILED')
  }
}

function withPermit(root, permit, action) {
  if (permit === undefined) return withNativeWriterMutex({ podcastDir: root }, action)
  checkPermit(root, permit)
  return action(permit)
}

function inContext(root, permit, action) {
  const heldPermit = permit === undefined ? null : checkPermit(root, permit)
  const resourceLedger = heldPermit?.resourceLedger ?? createNativeResourceLedger(Object.freeze({ kind: 'writer-read' }))
  const ownsResourceLedger = heldPermit === null
  const scope = new FileScope(resourceLedger); let retained = false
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
  finally { if (!retained) { closePreparationContext({ scope, preparationEntry: scope.preparation }, primary); if (ownsResourceLedger) releaseNativeResourceLedger(resourceLedger) } }
}

export function nativeWriterResourceLedger(permit) { return checkPermit(PERMITS.get(permit)?.root, permit).resourceLedger }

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
    const raw = readHeldFile(fd, written.size, ctx.scope.resourceLedger)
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
  if (!readHeldFile(guard.owner.fd, guard.owner.raw.length, ctx.scope.resourceLedger).equals(guard.owner.raw)) unknown('native guard held bytes')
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
      !readHeldFile(guard.owner.fd, guard.owner.raw.length, ctx.scope.resourceLedger).equals(guard.owner.raw) ||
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
  if (!readHeldFile(entry.intent.snapshot.fd, entry.intent.snapshot.stat.size, ctx.scope.resourceLedger).equals(entry.intent.snapshot.raw)) unknown('held intent bytes')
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
  const captured = captureNativeIndustryMapBinding({ podcastDir: ctx.root, contract, resourceLedger: ctx.scope.resourceLedger })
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
    if (snapshot && !readHeldFile(snapshot.fd, snapshot.raw.length, entry.ctx.scope.resourceLedger).equals(snapshot.raw)) unknown('preparation view held bytes')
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
    ctx.guard(); const raw = readHeldFile(fd, written.size, ctx.scope.resourceLedger)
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
          assertFresh: ctx.guard, ownedFiles: entry.creatingFiles, ownedDirectories: ctx.scope.createdDirs, namespaces: entry.namespaces,
          resourceLedger: ctx.scope.resourceLedger })
        // The context is a child of the writer transaction and shares its non-refundable ledger.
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
