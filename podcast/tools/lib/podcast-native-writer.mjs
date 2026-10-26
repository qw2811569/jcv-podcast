import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'

import { loadEpisodeContract } from './episode-contract.mjs'
import {
  exportWebNormalPacket, normalSubject, readNormalLineage, readWebNormalPacket,
  resolveLineageAuthority,
} from './podcast-web-session.mjs'

const REQUEST_KEYS = ['schema', 'request_id', 'episode', 'air_date', 'slot_type', 'mode']
const REF_KEYS = ['schema', 'owner_id', 'request_id', 'request_sha256', 'authority_binding_id', 'subject_id']
const PACKET_KEYS = ['packet_id', 'manifest_ref']
const FILE_KEYS = ['path', 'bytes', 'sha256']
const PROVIDER_KEYS = ['kind', 'run_id']
const CANCEL_KEYS = ['schema', 'reason']
const COMPLETION_KEYS = ['schema', 'provider_ref', 'packet_ref', 'revision', 'raw3_digest', 'context_digest', 'lineage_receipt_ref']
const REQUEST_ID = /^\d{8}T\d{6}Z-[a-z0-9]{6,32}$/u
const SHA = /^[a-f0-9]{64}$/u
const ACTIVE_STATES = new Set(['PREPARING', 'SOURCE_FROZEN', 'GRANTED', 'STARTED'])
const HANDLES = new WeakMap()
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
const stable = value => {
  if (Array.isArray(value)) return value.map(stable)
  if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).sort().map(key => [key, stable(value[key])]))
  return value
}
const stableBytes = value => Buffer.from(JSON.stringify(stable(value)), 'utf8')
const jsonBytes = value => Buffer.from(`${JSON.stringify(value, null, 2)}\n`, 'utf8')
const exact = (value, keys) => value && typeof value === 'object' && !Array.isArray(value) &&
  Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key))

export class NativeWriterError extends Error {
  constructor(code, detail = '', cause) {
    super(detail ? `${code} ${detail}` : code, { cause })
    this.name = 'NativeWriterError'; this.code = code; this.critical = true
  }
}
const fail = (code, detail, cause) => { throw new NativeWriterError(code, detail, cause) }
const observed = () => new Date().toISOString()

function physicalPodcastDir(input, requireLayout = true) {
  if (typeof input !== 'string' || !path.isAbsolute(input) || (requireLayout && path.basename(input) !== 'podcast') || path.resolve(input) !== input) {
    fail('NATIVE_WRITER_PODCAST_ROOT_INVALID', String(input))
  }
  let real
  try { real = fs.realpathSync(input) } catch (error) { fail('NATIVE_WRITER_PODCAST_ROOT_INVALID', input, error) }
  if (real !== input) fail('NATIVE_WRITER_PODCAST_ROOT_ALIAS', input)
  return real
}

function authority(podcastDir) {
  const root = physicalPodcastDir(podcastDir)
  const value = resolveLineageAuthority({ podcastDir: root })
  if (value.status !== 'AUTHORITY_BOUND') fail('NATIVE_WRITER_AUTHORITY_WAITING', value.status)
  return { root, authority: value, base: path.join(value.root, 'native-writer') }
}

function ensureStateBase(ctx) {
  try { fs.mkdirSync(ctx.base, { mode: 0o700 }) } catch (error) { if (error.code !== 'EEXIST') throw error }
  const stat = fs.lstatSync(ctx.base)
  if (stat.isSymbolicLink() || !stat.isDirectory()) fail('NATIVE_WRITER_STATE_PATH_INVALID', ctx.base)
}

function regular(file, withinRoot = null) {
  let stat
  try { stat = fs.lstatSync(file) } catch (error) { fail('NATIVE_WRITER_FILE_MISSING', file, error) }
  if (stat.isSymbolicLink() || !stat.isFile()) fail('NATIVE_WRITER_FILE_INVALID', file)
  const real = fs.realpathSync(file)
  if (withinRoot) {
    const rel = path.relative(withinRoot, real)
    if (rel === '..' || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel)) fail('NATIVE_WRITER_FILE_OUTSIDE_ROOT', file)
  }
  return fs.readFileSync(real)
}

function readJson(file, withinRoot) {
  try { return JSON.parse(regular(file, withinRoot)) } catch (error) {
    if (error instanceof NativeWriterError) throw error
    fail('NATIVE_WRITER_JSON_INVALID', file, error)
  }
}

function mkdirSafe(base, parts) {
  let current = base
  for (const part of parts) {
    current = path.join(current, part)
    try { fs.mkdirSync(current, { mode: 0o700 }) } catch (error) { if (error.code !== 'EEXIST') throw error }
    const stat = fs.lstatSync(current)
    if (stat.isSymbolicLink() || !stat.isDirectory()) fail('NATIVE_WRITER_STATE_PATH_INVALID', current)
  }
  return current
}

function writeOnce(file, value) {
  const fd = fs.openSync(file, 'wx', 0o600)
  try { fs.writeFileSync(fd, jsonBytes(value)); fs.fsyncSync(fd) } finally { fs.closeSync(fd) }
}
function replace(file, value) {
  const temp = `${file}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`
  fs.writeFileSync(temp, jsonBytes(value), { mode: 0o600, flag: 'wx' })
  fs.renameSync(temp, file)
}

function validateRequest(request, contract) {
  if (!exact(request, REQUEST_KEYS) || request.schema !== 'podcast-native-writer-request/v1' || !REQUEST_ID.test(request.request_id) ||
      !Number.isSafeInteger(request.episode) || request.episode <= 0 || !['wed', 'fri'].includes(request.slot_type) ||
      !['normal', 'future-prepare'].includes(request.mode) || request.episode !== Number(contract.episode) ||
      request.air_date !== contract.registry.air_date || request.slot_type !== contract.registry.slot_type) {
    fail('NATIVE_WRITER_REQUEST_INVALID')
  }
  if (!['planned', 'in_production'].includes(contract.registry.status)) fail('NATIVE_WRITER_EPISODE_INACTIVE')
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei' }).format(new Date())
  if (request.mode === 'future-prepare' && request.air_date <= today) fail('NATIVE_WRITER_FUTURE_DATE_INVALID')
  if (request.mode === 'normal' && request.air_date !== today) fail('NATIVE_WRITER_NORMAL_DATE_INVALID')
  return sha(stableBytes(request))
}

function eventDir(ctx, owner) { return mkdirSafe(ctx.base, ['events', owner]) }
function requestDir(ctx, id) { return mkdirSafe(ctx.base, ['requests', id]) }
function appendEvent(ctx, record, state, extra = {}) {
  const dir = eventDir(ctx, record.writer_ref.owner_id)
  const sequence = record.sequence + 1
  const event = { schema: 'podcast-native-writer-event/v1', sequence, state, observed_at: observed(), ...extra }
  writeOnce(path.join(dir, `${String(sequence).padStart(8, '0')}.json`), event)
  return { ...record, sequence, state, ...extra, observed_at: event.observed_at }
}
function activeFile(ctx) { return path.join(ctx.base, 'active.json') }
function loadActive(ctx) {
  let pointer
  try { pointer = readJson(activeFile(ctx), ctx.base) } catch (error) {
    if (error.cause?.code === 'ENOENT') return null
    throw error
  }
  if (!exact(pointer, ['schema', 'owner_id', 'request_id', 'record_ref']) || pointer.schema !== 'podcast-native-writer-active/v1') {
    fail('NATIVE_WRITER_OWNERSHIP_UNKNOWN')
  }
  const record = readJson(path.join(ctx.base, pointer.record_ref), ctx.base)
  if (record.writer_ref?.owner_id !== pointer.owner_id || record.request?.request_id !== pointer.request_id || !ACTIVE_STATES.has(record.state)) {
    fail('NATIVE_WRITER_OWNERSHIP_UNKNOWN')
  }
  return record
}
function saveRecord(ctx, record, active = true) {
  const relative = `requests/${record.request.request_id}/record.json`
  replace(path.join(ctx.base, relative), record)
  if (active) replace(activeFile(ctx), { schema: 'podcast-native-writer-active/v1', owner_id: record.writer_ref.owner_id,
    request_id: record.request.request_id, record_ref: relative })
  return record
}
function clearActive(ctx, record) {
  const current = loadActive(ctx)
  if (current.writer_ref.owner_id !== record.writer_ref.owner_id) fail('NATIVE_WRITER_OWNERSHIP_UNKNOWN')
  fs.unlinkSync(activeFile(ctx))
}
function validateRef(record, ref) {
  if (!exact(ref, REF_KEYS) || JSON.stringify(ref) !== JSON.stringify(record.writer_ref)) fail('NATIVE_WRITER_REF_INVALID')
}
function validateFileRef(ref) {
  if (!exact(ref, FILE_KEYS) || typeof ref.path !== 'string' || !path.isAbsolute(ref.path) || !Number.isSafeInteger(ref.bytes) || ref.bytes <= 0 || !SHA.test(ref.sha256)) {
    fail('NATIVE_WRITER_FILE_REF_INVALID')
  }
  const bytes = regular(ref.path)
  if (bytes.length !== ref.bytes || sha(bytes) !== ref.sha256) fail('NATIVE_WRITER_FILE_REF_DRIFT')
  return bytes
}
function packetRoot(ref, episode) {
  if (!exact(ref, PACKET_KEYS) || !SHA.test(ref.packet_id)) fail('NATIVE_WRITER_PACKET_REF_INVALID')
  validateFileRef(ref.manifest_ref)
  const suffix = path.join(episode, 'packets', ref.packet_id, 'manifest.json')
  if (!ref.manifest_ref.path.endsWith(suffix)) fail('NATIVE_WRITER_PACKET_REF_INVALID')
  return ref.manifest_ref.path.slice(0, -(suffix.length + 1))
}
function validatePacket(record, ref) {
  const root = packetRoot(ref, `ep${record.request.episode}`)
  const raw = readJson(ref.manifest_ref.path, root)
  if (raw?.schema === 'podcast-native-research-packet/v2') {
    const packetId = sha(stableBytes({ schema: raw.schema, core: raw.core, files: raw.files }))
    if (raw.packet_id !== ref.packet_id || packetId !== ref.packet_id || raw.core?.writer_ref?.owner_id !== record.writer_ref.owner_id ||
        raw.core?.writer_ref?.request_sha256 !== record.request_sha256 || raw.core?.episode !== `ep${record.request.episode}` ||
        raw.core?.air_date !== record.request.air_date || raw.core?.slot_type !== record.request.slot_type) fail('NATIVE_WRITER_PACKET_MISMATCH')
    for (const member of raw.files ?? []) {
      const bytes = regular(path.join(path.dirname(ref.manifest_ref.path), member.packet_path), root)
      if (bytes.length !== member.bytes || sha(bytes) !== member.sha256) fail('NATIVE_WRITER_PACKET_MISMATCH')
    }
    return raw
  }
  if (raw?.schema === 'podcast-native-phase-packet/v1') {
    if (raw.owner_ref?.owner_id !== record.writer_ref.owner_id || raw.owner_ref?.request_sha256 !== record.request_sha256 ||
        raw.core?.episode !== `ep${record.request.episode}` || raw.core?.air_date !== record.request.air_date ||
        raw.core?.slot_type !== record.request.slot_type || sha(stableBytes(raw)) !== ref.packet_id) {
      fail('NATIVE_WRITER_PACKET_MISMATCH')
    }
    return raw
  }
  const manifest = readWebNormalPacket({ stagingRoot: root, episode: `ep${record.request.episode}`, packetId: ref.packet_id })
  if (manifest.core.air_date !== record.request.air_date || manifest.core.slot_type !== record.request.slot_type ||
      JSON.stringify(ref) !== JSON.stringify(record.packet_ref ?? ref)) fail('NATIVE_WRITER_PACKET_MISMATCH')
  return manifest
}

export async function bindNativeWritingPhase({ podcastDir, writerRef, phaseRef, researchReceiptRef }) {
  return withNativeWriterMutex({ podcastDir }, async () => {
    const ctx = authority(podcastDir); let record = recordFor(ctx, writerRef)
    if (record.state !== 'STARTED') fail('NATIVE_WRITER_STATE_INVALID', record.state)
    if (phaseRef?.schema !== 'podcast-native-phase-ref/v1' || phaseRef.phase !== 'writing' ||
        phaseRef.owner_id !== record.writer_ref.owner_id || phaseRef.request_sha256 !== record.request_sha256 ||
        JSON.stringify(phaseRef.parent_phase_receipt_ref) !== JSON.stringify(researchReceiptRef)) fail('NATIVE_WRITER_PHASE_INVALID')
    validatePacket(record, phaseRef.packet_ref); validateFileRef(researchReceiptRef)
    if (record.phase_refs?.writing) {
      if (JSON.stringify(record.phase_refs.writing) !== JSON.stringify(phaseRef)) fail('NATIVE_WRITER_PHASE_CONFLICT')
      return { status: 'WRITING_PACKET_REUSED', writer_ref: record.writer_ref, phase_ref: record.phase_refs.writing }
    }
    record = appendEvent(ctx, record, 'STARTED', { phase_refs: { ...(record.phase_refs ?? {}), writing: phaseRef },
      grant_packet_ref: record.grant_packet_ref ?? record.packet_ref, research_receipt_ref: researchReceiptRef, packet_ref: phaseRef.packet_ref })
    saveRecord(ctx, record)
    return { status: 'WRITING_PACKET_BOUND', writer_ref: record.writer_ref, phase_ref: phaseRef, observed_at: record.observed_at }
  })
}
function recordFor(ctx, writerRef) {
  const active = loadActive(ctx)
  if (!active) fail('NATIVE_WRITER_OWNERSHIP_UNKNOWN')
  validateRef(active, writerRef)
  return active
}

export async function withNativeWriterMutex({ podcastDir }, action) {
  if (typeof action !== 'function') fail('NATIVE_WRITER_MUTEX_ACTION_INVALID')
  // The legacy author tests and replay roots predate the <repo>/podcast
  // layout. They share only this inode mutex; every ownership/state API still
  // passes through authority(), which enforces the exact physical layout.
  const root = physicalPodcastDir(podcastDir, false)
  const lock = path.join(root, 'data/author-jobs/worker.lock')
  fs.mkdirSync(path.dirname(lock), { recursive: true })
  const fd = fs.openSync(lock, fs.constants.O_RDWR | fs.constants.O_CREAT | fs.constants.O_NOFOLLOW, 0o600)
  if (!fs.fstatSync(fd).isFile()) { fs.closeSync(fd); fail('NATIVE_WRITER_MUTEX_INVALID') }
  // `fd` and flock's descriptor 3 refer to the same open-file-description.
  // The lock therefore remains owned by this process after the short helper
  // exits; using flock's file+command form would open a second inode handle and
  // fail to contend with the production trigger's inherited fd 9.
  const child = spawnSync('/usr/bin/flock', ['-n', '-E', '75', '3'],
    { stdio: ['ignore', 'ignore', 'pipe', fd], encoding: 'utf8', timeout: 5000 })
  try {
    if (child.status === 75) return { status: 'AUTHOR_WORKER_BUSY' }
    if (child.error || child.status !== 0) fail('NATIVE_WRITER_MUTEX_FAILED', child.stderr || child.error?.message)
    return await action()
  } finally {
    fs.closeSync(fd)
  }
}

export async function requestNativeWriter({ podcastDir, request }) {
  return withNativeWriterMutex({ podcastDir }, async () => {
    const ctx = authority(podcastDir)
    const contract = loadEpisodeContract({ podcastDir: ctx.root, episodeArg: 'auto' })
    const requestSha = validateRequest(request, contract)
    ensureStateBase(ctx)
    const existing = loadActive(ctx)
    if (existing) {
      if (existing.request.request_id === request.request_id && existing.request_sha256 !== requestSha) fail('NATIVE_WRITER_REQUEST_CONFLICT')
      if (existing.request_sha256 === requestSha) return { status: 'WRITER_REUSED', writer_ref: existing.writer_ref, state: existing.state, observed_at: observed() }
      return { status: 'WRITER_BUSY', writer_ref: existing.writer_ref, state: existing.state, observed_at: observed(), model_counter: 0 }
    }
    const dir = requestDir(ctx, request.request_id)
    const requestFile = path.join(dir, 'request.json')
    if (fs.existsSync(requestFile)) {
      const prior = readJson(requestFile, ctx.base)
      if (sha(stableBytes(prior)) !== requestSha) fail('NATIVE_WRITER_REQUEST_CONFLICT')
      fail('NATIVE_WRITER_OWNERSHIP_UNKNOWN')
    }
    writeOnce(requestFile, request)
    const subject = normalSubject({ episode: contract.episodeArg, airDate: request.air_date, slotType: request.slot_type })
    const writerRef = { schema: 'podcast-native-writer-ref/v1', owner_id: crypto.randomBytes(32).toString('hex'),
      request_id: request.request_id, request_sha256: requestSha, authority_binding_id: ctx.authority.binding_id, subject_id: subject.id }
    let record = { schema: 'podcast-native-writer-record/v1', request, request_sha256: requestSha, writer_ref: writerRef,
      state: 'EMPTY', sequence: 0, packet_ref: null, provider_ref: null, completion: null }
    record = appendEvent(ctx, record, 'PREPARING')
    saveRecord(ctx, record)
    return { status: 'WRITER_RESERVED', writer_ref: writerRef, state: 'PREPARING', observed_at: record.observed_at }
  })
}

export async function prepareNativeAuthorSource({ podcastDir, writerRef, outputRoot }) {
  return withNativeWriterMutex({ podcastDir }, async () => {
    const ctx = authority(podcastDir); let record = recordFor(ctx, writerRef)
    if (record.state === 'SOURCE_FROZEN') return { status: 'SOURCE_PREPARED', writer_ref: record.writer_ref, packet_ref: record.packet_ref,
      mode: record.request.mode, observed_at: observed(), air_date: record.request.air_date }
    if (record.state !== 'PREPARING') fail('NATIVE_WRITER_STATE_INVALID', record.state)
    const staged = exportWebNormalPacket({ enabled: true, podcastDir: ctx.root, outputRoot, mode: record.request.mode })
    const waiting = new Set(['WAITING_SOURCE', 'WAITING_RESEARCH', 'WAITING_WRITING_PREPARE', 'WAITING_SOURCE_FREEZE',
      'WAITING_WEB_NORMAL_AUTHORITY_BINDING', 'WAITING_CANONICAL_LINEAGE_BINDING'])
    if (staged.status !== 'PACKET_STAGED') {
      if (waiting.has(staged.status) || staged.status.startsWith('WAITING_')) return { status: staged.status, writer_ref: record.writer_ref, observed_at: observed() }
      fail('NATIVE_WRITER_PREPARE_BLOCKED', staged.status)
    }
    const bytes = regular(staged.manifest_path)
    const packetRef = { packet_id: staged.packet_id, manifest_ref: { path: staged.manifest_path, bytes: bytes.length, sha256: sha(bytes) } }
    validatePacket(record, packetRef)
    record = appendEvent(ctx, record, 'SOURCE_FROZEN', { packet_ref: packetRef })
    saveRecord(ctx, record)
    return { status: 'SOURCE_PREPARED', writer_ref: record.writer_ref, packet_ref: packetRef, mode: record.request.mode,
      observed_at: record.observed_at, air_date: record.request.air_date }
  })
}

export async function freezeNativeResearchPacket({ podcastDir, writerRef, phaseRef }) {
  return withNativeWriterMutex({ podcastDir }, async () => {
    const ctx = authority(podcastDir); let record = recordFor(ctx, writerRef)
    if (!['podcast-native-phase-ref/v1', 'podcast-native-phase-ref/v2'].includes(phaseRef?.schema) || phaseRef.phase !== 'research' ||
        phaseRef.owner_id !== record.writer_ref.owner_id || phaseRef.request_sha256 !== record.request_sha256 ||
        phaseRef.parent_phase_receipt_ref !== null) fail('NATIVE_WRITER_PHASE_INVALID')
    validatePacket(record, phaseRef.packet_ref)
    if (record.state === 'SOURCE_FROZEN') {
      if (JSON.stringify(record.packet_ref) !== JSON.stringify(phaseRef.packet_ref)) fail('NATIVE_WRITER_PACKET_MISMATCH')
      return { status: 'NATIVE_RESEARCH_PACKET_READY', writer_ref: record.writer_ref, phase_ref: record.phase_refs.research }
    }
    if (record.state !== 'PREPARING') fail('NATIVE_WRITER_STATE_INVALID', record.state)
    record = appendEvent(ctx, record, 'SOURCE_FROZEN', { packet_ref: phaseRef.packet_ref,
      grant_packet_ref: phaseRef.packet_ref, phase_refs: { research: phaseRef } })
    saveRecord(ctx, record)
    return { status: 'NATIVE_RESEARCH_PACKET_READY', writer_ref: record.writer_ref, phase_ref: phaseRef, observed_at: record.observed_at,
      air_date: record.request.air_date }
  })
}

export async function grantNativeWriter({ podcastDir, writerRef, packetRef }) {
  return withNativeWriterMutex({ podcastDir }, async () => {
    const ctx = authority(podcastDir); let record = recordFor(ctx, writerRef)
    validatePacket(record, packetRef)
    if (record.state === 'GRANTED') return { status: 'WRITER_REUSED', writer_ref: record.writer_ref, packet_ref: record.packet_ref, observed_at: observed() }
    if (record.state !== 'SOURCE_FROZEN') fail('NATIVE_WRITER_STATE_INVALID', record.state)
    record = appendEvent(ctx, record, 'GRANTED'); saveRecord(ctx, record)
    return { status: 'WRITER_GRANTED', writer_ref: record.writer_ref, packet_ref: record.packet_ref, observed_at: record.observed_at }
  })
}

function provider(ref) {
  if (!exact(ref, PROVIDER_KEYS) || ref.kind !== 'claude-native' || typeof ref.run_id !== 'string' || !ref.run_id ||
      ref.run_id.length > 200 || /[\u0000-\u001f\u007f]|https?:\/\//u.test(ref.run_id)) fail('NATIVE_WRITER_PROVIDER_REF_INVALID')
}
export async function startNativeWriter({ podcastDir, writerRef, packetRef, providerRef }) {
  return withNativeWriterMutex({ podcastDir }, async () => {
    const ctx = authority(podcastDir); let record = recordFor(ctx, writerRef); validatePacket(record, packetRef); provider(providerRef)
    if (record.state === 'STARTED') {
      if (JSON.stringify(record.provider_ref) !== JSON.stringify(providerRef)) fail('NATIVE_WRITER_PROVIDER_CONFLICT')
      return { status: 'WRITER_REUSED', writer_ref: record.writer_ref, observed_at: observed() }
    }
    if (record.state !== 'GRANTED') fail('NATIVE_WRITER_STATE_INVALID', record.state)
    record = appendEvent(ctx, record, 'STARTED', { provider_ref: providerRef }); saveRecord(ctx, record)
    return { status: 'WRITER_STARTED', writer_ref: record.writer_ref, observed_at: record.observed_at }
  })
}

export function readNativeWriter({ podcastDir, writerRef }) {
  const ctx = authority(podcastDir); const record = recordFor(ctx, writerRef)
  if (record.packet_ref) validatePacket(record, record.packet_ref)
  return { status: 'WRITER_READ', writer_ref: record.writer_ref, state: record.state, request: record.request,
    packet_ref: record.packet_ref, provider_ref: record.provider_ref, observed_at: observed(),
    record_ref: { path: path.join(ctx.base, `requests/${record.request.request_id}/record.json`) } }
}

export function openNativeWriterHandle({ podcastDir, writerRef, packetRef, purpose = 'writer' }) {
  if (!['writer', 'consumer'].includes(purpose)) fail('NATIVE_WRITER_HANDLE_PURPOSE_INVALID')
  const ctx = authority(podcastDir); const record = purpose === 'consumer'
    ? readJson(path.join(ctx.base, `requests/${writerRef.request_id}/record.json`), ctx.base)
    : recordFor(ctx, writerRef)
  validateRef(record, writerRef); validatePacket(record, packetRef)
  if (purpose === 'writer' && !['GRANTED', 'STARTED'].includes(record.state)) fail('NATIVE_WRITER_STATE_INVALID', record.state)
  if (purpose === 'consumer' && record.state !== 'COMPLETED') fail('NATIVE_WRITER_STATE_INVALID', record.state)
  const handle = Object.freeze({})
  HANDLES.set(handle, { podcastDir: ctx.root, writerRef, packetRef, purpose })
  return handle
}
export function consumeNativeWriterLeaf({ handle, effect }) {
  const privateValue = HANDLES.get(handle)
  if (!privateValue || typeof effect !== 'function') fail('NATIVE_WRITER_HANDLE_INVALID')
  const fresh = openNativeWriterHandle({ podcastDir: privateValue.podcastDir, writerRef: privateValue.writerRef,
    packetRef: privateValue.packetRef, purpose: privateValue.purpose })
  HANDLES.delete(fresh)
  const result = effect()
  if (result && typeof result.then === 'function') fail('NATIVE_WRITER_EFFECT_THENABLE_REFUSED')
  return result
}

export async function completeNativeWriter({ podcastDir, writerRef, completion }) {
  return withNativeWriterMutex({ podcastDir }, async () => {
    const ctx = authority(podcastDir); let record = recordFor(ctx, writerRef)
    if (!exact(completion, COMPLETION_KEYS) || completion.schema !== 'podcast-native-writer-completion/v1' || ![0, 1].includes(completion.revision) ||
        !SHA.test(completion.raw3_digest) || !SHA.test(completion.context_digest)) fail('NATIVE_WRITER_COMPLETION_INVALID')
    provider(completion.provider_ref); validatePacket(record, completion.packet_ref); validateFileRef(completion.lineage_receipt_ref)
    if (record.state !== 'STARTED' || JSON.stringify(record.provider_ref) !== JSON.stringify(completion.provider_ref)) fail('NATIVE_WRITER_STATE_INVALID')
    const lineage = readNormalLineage({ podcastDir: ctx.root, episode: `ep${record.request.episode}`, airDate: record.request.air_date, slotType: record.request.slot_type })
    if (lineage.status !== 'LINEAGE_READ') fail('NATIVE_WRITER_LINEAGE_INVALID', lineage.status)
    const reservation = lineage.reservations.find(item => item.revision === completion.revision)
    if (!reservation || reservation.packet_id !== completion.packet_ref.packet_id || reservation.raw3_digest !== completion.raw3_digest ||
        reservation.context_digest !== completion.context_digest || !lineage.completed?.[completion.revision]) fail('NATIVE_WRITER_LINEAGE_MISMATCH')
    record = appendEvent(ctx, record, 'COMPLETED', { completion }); clearActive(ctx, record); saveRecord(ctx, record, false)
    return { status: 'WRITER_COMPLETED', writer_ref: record.writer_ref, observed_at: record.observed_at }
  })
}

export async function cancelNativeWriter({ podcastDir, writerRef, cancel }) {
  return withNativeWriterMutex({ podcastDir }, async () => {
    const ctx = authority(podcastDir); let record = recordFor(ctx, writerRef)
    if (!exact(cancel, CANCEL_KEYS) || cancel.schema !== 'podcast-native-writer-cancel/v1' || typeof cancel.reason !== 'string' ||
        !cancel.reason.trim() || cancel.reason.length > 500) fail('NATIVE_WRITER_CANCEL_INVALID')
    if (!['PREPARING', 'SOURCE_FROZEN', 'GRANTED'].includes(record.state)) fail('NATIVE_WRITER_OWNERSHIP_UNKNOWN')
    record = appendEvent(ctx, record, 'CANCELLED', { cancel }); clearActive(ctx, record); saveRecord(ctx, record, false)
    return { status: 'WRITER_CANCELLED', writer_ref: record.writer_ref, observed_at: record.observed_at }
  })
}
