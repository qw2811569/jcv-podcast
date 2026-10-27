import crypto from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { boundMethodRolesFor } from './bound-method-roles.mjs'
import { hasExactKeys, parseNativeJson } from './podcast-native-json.mjs'

const SHA = /^[a-f0-9]{64}$/u
const MANIFEST_KEYS = ['schema', 'phase', 'owner_ref', 'core', 'parent_phase_receipt_ref']
const CORE_KEYS = ['episode', 'air_date', 'slot_type', 'mode', 'observed_at', 'research_brief', 'writing_brief',
  'source_freeze', 'method_manifest', 'method_inputs', 'sources', 'research_stage']
const PHASE_KEYS = ['schema', 'owner_id', 'request_sha256', 'phase', 'packet_ref', 'parent_phase_receipt_ref']
const PACKET_KEYS = ['packet_id', 'manifest_ref']
const FILE_KEYS = ['path', 'bytes', 'sha256']
const SOURCE_KEYS = ['role', 'path', 'bytes', 'sha256', 'producer_lane']
const METHOD_KEYS = ['role', 'source_path', 'snapshot_path', 'bytes', 'sha256']
const REQUEST_KEYS = ['schema', 'request_id', 'episode', 'air_date', 'slot_type', 'mode']
const WRITER_KEYS = ['schema', 'owner_id', 'request_id', 'request_sha256', 'authority_binding_id', 'subject_id']

class NativeResearchPacketError extends Error {
  constructor(detail, cause) { super(`NATIVE_RESEARCH_PACKET_INVALID ${detail}`, { cause }); this.name = 'NativeResearchPacketError'; this.code = 'NATIVE_RESEARCH_PACKET_INVALID'; this.critical = true }
}
const fail = (detail, cause) => { throw new NativeResearchPacketError(detail, cause) }
const digest = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
const canonical = value => Array.isArray(value) ? value.map(canonical) : value && typeof value === 'object'
  ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])])) : value
const canonicalBytes = value => Buffer.from(JSON.stringify(canonical(value)), 'utf8')
const clone = value => structuredClone(value)

function plain(value, keys, label) {
  if (!hasExactKeys(value, keys)) fail(label)
  for (const key of Reflect.ownKeys(value)) {
    const descriptor = Object.getOwnPropertyDescriptor(value, key)
    if (!descriptor?.enumerable || !Object.hasOwn(descriptor, 'value')) fail(`${label}.${String(key)}`)
  }
  return value
}
function string(value, label) { if (typeof value !== 'string' || !value) fail(label); return value }
function hash(value, label) { if (typeof value !== 'string' || !SHA.test(value)) fail(label); return value }
function safePath(value, label) {
  string(value, label)
  if (value.startsWith('/') || value.includes('\0') || value.split('/').some(part => !part || part === '.' || part === '..')) fail(label)
  return value
}
function fileRef(value, label) {
  plain(value, FILE_KEYS, label); safePath(value.path, `${label}.path`)
  if (!Number.isSafeInteger(value.bytes) || value.bytes <= 0) fail(`${label}.bytes`)
  hash(value.sha256, `${label}.sha256`); return value
}
function timestamp(value, label) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/u.test(value) ||
      new Date(value).toISOString() !== value) fail(label)
}
function json(bytes, label) {
  try { return parseNativeJson(bytes, { code: 'NATIVE_RESEARCH_PACKET_INVALID' }) }
  catch (error) { fail(label, error) }
}
function snapshot(row, index) {
  if (row === null || typeof row !== 'object' || Array.isArray(row)) fail(`memberSnapshots[${index}]`)
  let relative, bytes
  if (hasExactKeys(row, ['path', 'bytes'])) { relative = row.path; bytes = row.bytes }
  else if (hasExactKeys(row, ['ref', 'bytes'])) { relative = row.ref?.path; bytes = row.bytes }
  else if (hasExactKeys(row, ['path', 'content'])) { relative = row.path; bytes = row.content }
  else if (hasExactKeys(row, ['ref', 'raw'])) { relative = row.ref?.path; bytes = row.raw }
  else fail(`memberSnapshots[${index}] shape`)
  safePath(relative, `memberSnapshots[${index}].path`)
  if (!Buffer.isBuffer(bytes) && !(bytes instanceof Uint8Array)) fail(`memberSnapshots[${index}].bytes`)
  return { path: relative, bytes: Buffer.from(bytes) }
}
function same(a, b, label) { if (!isDeepStrictEqual(a, b)) fail(label) }

export function validateNativeResearchPacket(input) {
  try {
    plain(input, ['request', 'writerRef', 'phaseRef', 'manifestBytes', 'memberSnapshots'], 'input')
    const { request, writerRef, phaseRef } = input
    plain(request, REQUEST_KEYS, 'request'); plain(writerRef, WRITER_KEYS, 'writerRef'); plain(phaseRef, PHASE_KEYS, 'phaseRef')
    if (request.schema !== 'podcast-native-writer-request/v1' || writerRef.schema !== 'podcast-native-writer-ref/v1' ||
        phaseRef.schema !== 'podcast-native-phase-ref/v1') fail('identity schema')
    if (!Number.isSafeInteger(request.episode) || request.episode <= 0 || !['wed', 'fri'].includes(request.slot_type) ||
        !['normal', 'future-prepare'].includes(request.mode)) fail('request values')
    hash(writerRef.owner_id, 'writerRef.owner_id'); hash(writerRef.request_sha256, 'writerRef.request_sha256')
    if (writerRef.request_id !== request.request_id || digest(canonicalBytes(request)) !== writerRef.request_sha256) fail('request binding')
    if (phaseRef.phase !== 'research' || phaseRef.parent_phase_receipt_ref !== null ||
        phaseRef.owner_id !== writerRef.owner_id || phaseRef.request_sha256 !== writerRef.request_sha256) fail('phase binding')
    plain(phaseRef.packet_ref, PACKET_KEYS, 'phaseRef.packet_ref'); hash(phaseRef.packet_ref.packet_id, 'packet_id')

    if (!Buffer.isBuffer(input.manifestBytes) && !(input.manifestBytes instanceof Uint8Array)) fail('manifest bytes type')
    const manifestRaw = Buffer.from(input.manifestBytes)
    const manifest = json(manifestRaw, 'manifest JSON')
    plain(manifest, MANIFEST_KEYS, 'manifest'); plain(manifest.core, CORE_KEYS, 'core')
    if (manifest.schema !== 'podcast-native-phase-packet/v1' || manifest.phase !== 'research' ||
        manifest.parent_phase_receipt_ref !== null) fail('manifest identity')
    same(manifest.owner_ref, writerRef, 'owner binding')
    const core = manifest.core
    if (core.episode !== `ep${request.episode}` || core.air_date !== request.air_date || core.slot_type !== request.slot_type ||
        core.mode !== request.mode || core.writing_brief !== null || !Array.isArray(core.research_stage) || core.research_stage.length) fail('core identity')
    timestamp(core.observed_at, 'core.observed_at')
    for (const [key, suffix] of [['research_brief', 'brief.research.json'], ['source_freeze', 'source-freeze.json'],
      ['method_manifest', 'method-snapshots/manifest.json']]) {
      fileRef(core[key], `core.${key}`)
      if (core[key].path !== `ep${request.episode}/cowork/${suffix}`) fail(`core.${key}.path`)
    }
    if (!Array.isArray(core.sources) || !Array.isArray(core.method_inputs)) fail('core arrays')
    const sources = core.sources.map((row, index) => {
      plain(row, SOURCE_KEYS, `sources[${index}]`); string(row.role, 'source role'); string(row.producer_lane, 'producer lane'); fileRef({ path: row.path, bytes: row.bytes, sha256: row.sha256 }, 'source ref'); return row
    })
    const methods = core.method_inputs.map((row, index) => {
      plain(row, METHOD_KEYS, `method_inputs[${index}]`); string(row.role, 'method role'); safePath(row.source_path, 'method source_path'); safePath(row.snapshot_path, 'method snapshot_path')
      if (!Number.isSafeInteger(row.bytes) || row.bytes <= 0) fail('method bytes'); hash(row.sha256, 'method sha256'); return row
    })
    const roleSorted = [...sources].sort((a, b) => a.role < b.role ? -1 : a.role > b.role ? 1 : 0)
    same(sources, roleSorted, 'source order'); if (new Set(sources.map(row => row.role)).size !== sources.length) fail('source roles')

    const actual = new Map()
    if (!Array.isArray(input.memberSnapshots)) fail('memberSnapshots')
    input.memberSnapshots.forEach((row, index) => { const item = snapshot(row, index); if (actual.has(item.path)) fail('duplicate member'); actual.set(item.path, item.bytes) })
    const readRequired = ref => {
      const bytes = actual.get(ref.path); if (!bytes || bytes.length !== ref.bytes || digest(bytes) !== ref.sha256) fail(`member ${ref.path}`); return bytes
    }
    const brief = json(readRequired(core.research_brief), 'research brief')
    if (!brief || !Array.isArray(brief.required_inputs)) fail('research brief required_inputs')
    const briefSources = brief.required_inputs.map((row, index) => {
      if (!row || typeof row !== 'object') fail(`required_inputs[${index}]`)
      const projected = { role: row.role, path: row.path, bytes: row.bytes, sha256: row.sha256, producer_lane: row.producer_lane }
      plain(projected, SOURCE_KEYS, `required_inputs[${index}]`); return projected
    }).sort((a, b) => a.role < b.role ? -1 : a.role > b.role ? 1 : 0)
    same(sources, briefSources, 'actual brief sources')
    if (brief.schema_version !== 'cowork-brief/v1' || brief.episode !== `ep${request.episode}` || brief.phase !== 'research' || brief.air_date !== request.air_date || brief.slot_type !== request.slot_type) fail('actual research brief identity')
    const freeze = json(readRequired(core.source_freeze), 'source freeze')
    const freezeKeys = ['schema_version', 'episode', 'air_date', 'brief_research_sha256', 'created_at', 'created_by', 'window', 'attempt', 'note']
    if (Object.hasOwn(freeze, 'input_refs')) freezeKeys.push('input_refs')
    plain(freeze, freezeKeys, 'source freeze shape')
    for (const key of ['created_by', 'window', 'note']) string(freeze[key], 'source freeze '+key)
    if (freeze.schema_version !== 'podcast-source-freeze/v1' || freeze.episode !== `ep${request.episode}` || freeze.air_date !== request.air_date || freeze.brief_research_sha256 !== core.research_brief.sha256 || !Number.isSafeInteger(freeze.attempt) || freeze.attempt <= 0) fail('source freeze binding')
    timestamp(freeze.created_at, 'freeze time')
    const imap = briefSources.filter(row => ['industry_map_packet', 'industry_map_freeze_receipt'].includes(row.role))
    if (Object.hasOwn(freeze, 'input_refs')) same(freeze.input_refs, brief.required_inputs.filter(row => ['industry_map_packet', 'industry_map_freeze_receipt'].includes(row.role)), 'source freeze IMAP')
    else if (imap.length) fail('source freeze missing IMAP refs')
    const methodManifest = json(readRequired(core.method_manifest), 'method manifest')
    plain(methodManifest, ['schema_version', 'episode', 'brief_sha256', 'inputs'], 'method manifest')
    if (methodManifest.schema_version !== 'podcast-bound-method-snapshots/v1' || methodManifest.episode !== `ep${request.episode}` || methodManifest.brief_sha256 !== core.research_brief.sha256 || !Array.isArray(methodManifest.inputs)) fail('method manifest inputs')
    same(methods, methodManifest.inputs, 'actual method inputs')
    const boundRoles = new Set(boundMethodRolesFor(`ep${request.episode}`))
    const expectedMethods = briefSources.filter(row => boundRoles.has(row.role)).map(row => ({ role: row.role, source_path: row.path, sha256: row.sha256, bytes: row.bytes, snapshot_path: `ep${request.episode}/cowork/method-snapshots/${row.sha256}.bin` })).sort((a, b) => a.role < b.role ? -1 : a.role > b.role ? 1 : 0)
    same(methods, expectedMethods, 'complete original bound method roles')

    const wanted = new Map()
    const add = ref => {
      const projected = fileRef({ path: ref.path, bytes: ref.bytes, sha256: ref.sha256 }, 'required member')
      const old = wanted.get(projected.path); if (old && !isDeepStrictEqual(old, projected)) fail('conflicting member identity'); wanted.set(projected.path, projected)
    }
    add(core.research_brief); add(core.source_freeze); add(core.method_manifest)
    for (const row of briefSources) add(row)
    for (const row of methodManifest.inputs) add({ path: row.snapshot_path, bytes: row.bytes, sha256: row.sha256 })
    if (actual.size !== wanted.size) fail('member closure')
    const members = [...wanted.values()].sort((a, b) => a.path.localeCompare(b.path))
    for (const ref of members) readRequired(ref)
    const packetId = digest(canonicalBytes(manifest))
    if (packetId !== phaseRef.packet_ref.packet_id) fail('packet canonical identity')
    const manifestRef = phaseRef.packet_ref.manifest_ref
    if (!hasExactKeys(manifestRef, FILE_KEYS) || typeof manifestRef.path !== 'string' || !manifestRef.path.startsWith('/') || !Number.isSafeInteger(manifestRef.bytes) || manifestRef.bytes !== manifestRaw.length ||
        manifestRef.sha256 !== digest(manifestRaw)) fail('manifest byte identity')
    return { manifest: clone(manifest), packet_id: packetId, members: clone(members) }
  } catch (error) {
    if (error instanceof NativeResearchPacketError) throw error
    fail('', error)
  }
}
