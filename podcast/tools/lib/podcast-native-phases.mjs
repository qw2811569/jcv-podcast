import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

import { checkCoworkBrief } from '../check-cowork-brief.mjs'
import { checkCoworkStaged } from '../check-cowork-staged.mjs'
import { buildCoworkHandoffPlan, executeCoworkHandoffPlan } from '../run-cowork-handoff.mjs'
import { researchStageFiles } from '../run-podcast-author-job.mjs'
import { freezeResearchSources, inspectSourceFreeze } from './podcast-source-freeze.mjs'
import { bindNativeWritingPhase, freezeNativeResearchPacket, readNativeWriter, withNativeWriterMutex } from './podcast-native-writer.mjs'

const SHA = /^[a-f0-9]{64}$/u
const stable = value => Array.isArray(value) ? value.map(stable) : value && typeof value === 'object'
  ? Object.fromEntries(Object.keys(value).sort().map(key => [key, stable(value[key])])) : value
const digest = value => crypto.createHash('sha256').update(Buffer.isBuffer(value) ? value : Buffer.from(JSON.stringify(stable(value)))).digest('hex')
const exact = (value, keys) => value && typeof value === 'object' && !Array.isArray(value) &&
  Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key))
const now = () => new Date().toISOString()

export class NativePhaseError extends Error {
  constructor(code, detail = '', cause) { super(detail ? `${code} ${detail}` : code, { cause }); this.code = code; this.critical = true }
}
const fail = (code, detail, cause) => { throw new NativePhaseError(code, detail, cause) }

function rootOf(input) {
  if (typeof input !== 'string' || !path.isAbsolute(input) || path.resolve(input) !== input || path.basename(input) !== 'podcast') fail('NATIVE_PHASE_ROOT_INVALID')
  const root = fs.realpathSync(input)
  if (root !== input) fail('NATIVE_PHASE_ROOT_ALIAS')
  return root
}
function readRegular(file, within) {
  const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW)
  try {
    const stat = fs.fstatSync(fd)
    if (!stat.isFile()) fail('NATIVE_PHASE_FILE_INVALID', file)
    const real = fs.realpathSync(file); const rel = path.relative(within, real)
    if (rel === '..' || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel)) fail('NATIVE_PHASE_FILE_OUTSIDE_ROOT', file)
    return fs.readFileSync(fd)
  } finally { fs.closeSync(fd) }
}
function ref(root, relative, role) {
  const bytes = readRegular(path.join(root, relative), root)
  return { role, path: relative, bytes: bytes.length, sha256: digest(bytes) }
}
function plainRef(file, within) {
  const bytes = readRegular(file, within)
  return { path: file, bytes: bytes.length, sha256: digest(bytes) }
}
function writeOnce(file, bytes) {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 })
  const fd = fs.openSync(file, 'wx', 0o600)
  try { fs.writeFileSync(fd, bytes); fs.fsyncSync(fd) } finally { fs.closeSync(fd) }
}
function writerSnapshot(podcastDir, writerRef) {
  const value = readNativeWriter({ podcastDir, writerRef })
  const episode = `ep${value.request.episode}`
  return { value, episode, entry: { air_date: value.request.air_date, slot_type: value.request.slot_type } }
}
function stateDir(snapshot) { return path.join(path.dirname(snapshot.value.record_ref.path), 'phases') }
function stateFile(snapshot) { return path.join(stateDir(snapshot), 'state.json') }
function readState(snapshot) {
  try { return JSON.parse(readRegular(stateFile(snapshot), path.dirname(snapshot.value.record_ref.path))) }
  catch (error) { if (error.cause?.code === 'ENOENT' || error.code === 'ENOENT') return null; throw error }
}
function saveState(snapshot, value) {
  fs.mkdirSync(stateDir(snapshot), { recursive: true, mode: 0o700 })
  const file = stateFile(snapshot); const temp = `${file}.${process.pid}.${crypto.randomBytes(4).toString('hex')}`
  fs.writeFileSync(temp, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600, flag: 'wx' }); fs.renameSync(temp, file)
}

function prepareResearch(root, snapshot) {
  const checked = checkCoworkBrief({ podcastDir: root, episodeArg: snapshot.episode, phase: 'research' })
  if (!checked.ok) {
    const registry = JSON.parse(readRegular(path.join(root, 'episode-registry.json'), root))
    const plan = buildCoworkHandoffPlan({ registry, episodeArg: snapshot.episode, phase: 'research', mode: 'prepare' })
    executeCoworkHandoffPlan({ podcastDir: root, plan })
    const after = checkCoworkBrief({ podcastDir: root, episodeArg: snapshot.episode, phase: 'research' })
    if (!after.ok) fail('NATIVE_PHASE_RESEARCH_PREPARE_WAITING', after.errors?.join('; '))
  }
  if (inspectSourceFreeze({ podcastDir: root, episode: snapshot.episode, entry: snapshot.entry }).status !== 'SOURCE_FREEZE_VALID') {
    const fingerprint = (base, relative) => { try { return digest(readRegular(path.join(base, relative), base)) } catch { return null } }
    freezeResearchSources({ root, episode: snapshot.episode, entry: snapshot.entry, windowId: snapshot.value.request.request_id, attempt: 1,
      sourceFreezeFile: path.join(root, snapshot.episode, 'cowork/source-freeze.json'),
      safeFile: (base, relative) => path.join(base, relative), fingerprint, record: () => {},
      fail: message => new NativePhaseError(message), nativeWriter: { schema: 'podcast-native-writer-freeze/v1',
        request_id: snapshot.value.request.request_id, mode: snapshot.value.request.mode, observed_at: now() } })
  }
}

function coreFor(root, snapshot, phase, parent) {
  const freeze = inspectSourceFreeze({ podcastDir: root, episode: snapshot.episode, entry: snapshot.entry })
  if (freeze.status !== 'SOURCE_FREEZE_VALID') fail(freeze.status, freeze.errors?.join('; '))
  const researchBrief = ref(root, `${snapshot.episode}/cowork/brief.research.json`, 'research_brief')
  const researchValue = JSON.parse(readRegular(path.join(root, researchBrief.path), root))
  const sources = (researchValue.required_inputs ?? []).map(item => {
    const actual = ref(root, item.path, item.role)
    if (actual.sha256 !== item.sha256 || actual.bytes !== item.bytes) fail('NATIVE_PHASE_SOURCE_DRIFT', item.path)
    return actual
  })
  const methodInputs = freeze.method_manifest?.inputs ?? []
  let writingBrief = null; let researchStage = []
  if (phase === 'writing') {
    const checked = checkCoworkBrief({ podcastDir: root, episodeArg: snapshot.episode, phase: 'writing' })
    if (!checked.ok) fail('NATIVE_PHASE_WRITING_PREPARE_WAITING', checked.errors?.join('; '))
    writingBrief = ref(root, `${snapshot.episode}/cowork/brief.writing.json`, 'writing_brief')
    researchStage = researchStageFiles(snapshot.entry.slot_type).map(name => ref(root, `${snapshot.episode}/cowork/staged/${name}`, 'research_stage'))
  }
  return { episode: snapshot.episode, air_date: snapshot.entry.air_date, slot_type: snapshot.entry.slot_type,
    mode: snapshot.value.request.mode, observed_at: parent?.observed_at ?? now(), research_brief: researchBrief,
    writing_brief: writingBrief, source_freeze: freeze.freeze, method_manifest: freeze.method_manifest,
    method_inputs: methodInputs, sources, research_stage: researchStage }
}

function emitPacket({ root, snapshot, phase, outputRoot, parentRef = null, observedAt = null }) {
  const core = coreFor(root, snapshot, phase, observedAt ? { observed_at: observedAt } : null)
  if (phase === 'research') {
    const sourceRefs = [core.research_brief, core.source_freeze, core.method_manifest,
      ...(core.method_inputs ?? []), ...(core.sources ?? [])].filter(item => item && typeof item.path === 'string')
    const unique = [...new Map(sourceRefs.map(item => [item.path, item])).values()].sort((a, b) => a.path.localeCompare(b.path))
    const files = unique.map((item, index) => ({ role: item.role ?? 'source', source_path: item.path,
      packet_path: `files/${String(index).padStart(3, '0')}-${path.basename(item.path)}`, bytes: item.bytes, sha256: item.sha256 }))
    const packetCore = { writer_ref: snapshot.value.writer_ref, episode: core.episode, air_date: core.air_date,
      slot_type: core.slot_type, mode: core.mode, observed_at: core.observed_at, research_brief: core.research_brief,
      source_freeze: core.source_freeze, method_manifest: core.method_manifest, required_inputs: core.sources }
    const packetId = digest({ schema: 'podcast-native-research-packet/v2', core: packetCore, files })
    const directory = path.join(outputRoot, snapshot.episode, 'packets', packetId)
    for (const member of files) {
      const source = path.isAbsolute(member.source_path) ? member.source_path : path.join(root, member.source_path)
      const bytes = readRegular(source, root)
      const target = path.join(directory, member.packet_path)
      writeOnce(target, bytes)
      const copied = readRegular(target, directory)
      if (copied.length !== member.bytes || digest(copied) !== member.sha256) fail('NATIVE_PHASE_PACKET_COPY_DRIFT', member.source_path)
    }
    const manifest = { schema: 'podcast-native-research-packet/v2', packet_id: packetId, core: packetCore, files }
    const file = path.join(directory, 'manifest.json')
    writeOnce(file, Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`))
    const packetRef = { packet_id: packetId, manifest_ref: plainRef(file, outputRoot) }
    const phaseRef = { schema: 'podcast-native-phase-ref/v2', owner_id: snapshot.value.writer_ref.owner_id,
      request_sha256: snapshot.value.writer_ref.request_sha256, phase, packet_ref: packetRef, parent_phase_receipt_ref: null }
    return { manifest, packetRef, phaseRef }
  }
  const manifest = { schema: 'podcast-native-phase-packet/v1', phase, owner_ref: snapshot.value.writer_ref,
    core, parent_phase_receipt_ref: parentRef }
  const packetId = digest(manifest)
  const directory = path.join(outputRoot, snapshot.episode, 'packets', packetId)
  const file = path.join(directory, 'manifest.json')
  if (!fs.existsSync(file)) writeOnce(file, Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`))
  const packetRef = { packet_id: packetId, manifest_ref: plainRef(file, outputRoot) }
  const phaseRef = { schema: 'podcast-native-phase-ref/v1', owner_id: snapshot.value.writer_ref.owner_id,
    request_sha256: snapshot.value.writer_ref.request_sha256, phase, packet_ref: packetRef, parent_phase_receipt_ref: parentRef }
  return { manifest, packetRef, phaseRef }
}

export async function prepareNativePhasePacket({ podcastDir, writerRef, phase, outputRoot }) {
  const root = rootOf(podcastDir); const snapshot = writerSnapshot(root, writerRef)
  if (!['research', 'writing'].includes(phase) || typeof outputRoot !== 'string' || !path.isAbsolute(outputRoot)) fail('NATIVE_PHASE_ARGUMENT_INVALID')
  if (phase === 'research') {
    prepareResearch(root, snapshot)
    const state = readState(snapshot)
    if (state?.research_phase_ref) return { status: 'NATIVE_RESEARCH_PACKET_READY', writer_ref: writerRef,
      phase_ref: state.research_phase_ref, packet_ref: state.research_phase_ref.packet_ref, observed_at: state.observed_at, air_date: snapshot.entry.air_date }
    const made = emitPacket({ root, snapshot, phase, outputRoot })
    const frozen = await freezeNativeResearchPacket({ podcastDir: root, writerRef, phaseRef: made.phaseRef })
    saveState(snapshot, { schema: 'podcast-native-phase-state/v1', observed_at: made.manifest.core.observed_at,
      research_phase_ref: made.phaseRef, research_receipt_ref: null, writing_phase_ref: null })
    return { ...frozen, packet_ref: made.packetRef }
  }
  let state = readState(snapshot)
  if (!state?.research_receipt_ref) fail('NATIVE_PHASE_RESEARCH_NOT_ACCEPTED')
  if (state.writing_phase_ref) return { status: 'NATIVE_WRITING_PACKET_READY', writer_ref: writerRef,
    phase_ref: state.writing_phase_ref, packet_ref: state.writing_phase_ref.packet_ref, observed_at: state.observed_at, air_date: snapshot.entry.air_date }
  const registry = JSON.parse(readRegular(path.join(root, 'episode-registry.json'), root))
  executeCoworkHandoffPlan({ podcastDir: root, plan: buildCoworkHandoffPlan({ registry, episodeArg: snapshot.episode, phase: 'writing', mode: 'prepare' }) })
  const made = emitPacket({ root, snapshot, phase, outputRoot, parentRef: state.research_receipt_ref, observedAt: state.observed_at })
  await bindNativeWritingPhase({ podcastDir: root, writerRef, phaseRef: made.phaseRef, researchReceiptRef: state.research_receipt_ref })
  state = { ...state, writing_phase_ref: made.phaseRef }; saveState(snapshot, state)
  return { status: 'NATIVE_WRITING_PACKET_READY', writer_ref: writerRef, phase_ref: made.phaseRef,
    packet_ref: made.packetRef, observed_at: now(), air_date: snapshot.entry.air_date }
}

export function readNativePhasePacket({ podcastDir, writerRef, phaseRef, stagingRoot }) {
  const root = rootOf(podcastDir); const snapshot = writerSnapshot(root, writerRef)
  if (!exact(phaseRef, ['schema', 'owner_id', 'request_sha256', 'phase', 'packet_ref', 'parent_phase_receipt_ref']) ||
      !['podcast-native-phase-ref/v1', 'podcast-native-phase-ref/v2'].includes(phaseRef.schema) || phaseRef.owner_id !== writerRef.owner_id ||
      phaseRef.request_sha256 !== writerRef.request_sha256 || !['research', 'writing'].includes(phaseRef.phase)) fail('NATIVE_PHASE_REF_INVALID')
  const bytes = readRegular(phaseRef.packet_ref.manifest_ref.path, stagingRoot)
  if (bytes.length !== phaseRef.packet_ref.manifest_ref.bytes || digest(bytes) !== phaseRef.packet_ref.manifest_ref.sha256) fail('NATIVE_PHASE_PACKET_DRIFT')
  const manifest = JSON.parse(bytes)
  const packetDigest = manifest.schema === 'podcast-native-research-packet/v2'
    ? digest({ schema: manifest.schema, core: manifest.core, files: manifest.files }) : digest(manifest)
  if (packetDigest !== phaseRef.packet_ref.packet_id || (manifest.phase ?? 'research') !== phaseRef.phase ||
      (manifest.owner_ref ?? manifest.core.writer_ref).owner_id !== writerRef.owner_id || manifest.core.episode !== snapshot.episode ||
      JSON.stringify(manifest.parent_phase_receipt_ref) !== JSON.stringify(phaseRef.parent_phase_receipt_ref)) fail('NATIVE_PHASE_PACKET_INVALID')
  if (manifest.schema === 'podcast-native-research-packet/v2') {
    for (const member of manifest.files) {
      const actual = readRegular(path.join(path.dirname(phaseRef.packet_ref.manifest_ref.path), member.packet_path), path.dirname(phaseRef.packet_ref.manifest_ref.path))
      if (actual.length !== member.bytes || digest(actual) !== member.sha256) fail('NATIVE_PHASE_PACKET_DRIFT', member.packet_path)
    }
  } else for (const item of [manifest.core.research_brief, manifest.core.writing_brief, manifest.core.source_freeze,
    manifest.core.method_manifest, ...(manifest.core.method_inputs ?? []), ...(manifest.core.sources ?? []), ...(manifest.core.research_stage ?? [])].filter(Boolean)) {
    const file = path.isAbsolute(item.path) ? item.path : path.join(root, item.path); const actual = readRegular(file, path.isAbsolute(item.path) ? stagingRoot : root)
    if (actual.length !== item.bytes || digest(actual) !== item.sha256) fail('NATIVE_PHASE_SOURCE_DRIFT', item.path)
  }
  return { status: 'NATIVE_PHASE_PACKET_READ', writer_ref: writerRef, phase_ref: phaseRef, manifest }
}

export async function stageNativeResearchReturn({ podcastDir, writerRef, researchReturn, outputRoot }) {
  const root = rootOf(podcastDir)
  return withNativeWriterMutex({ podcastDir: root }, async () => {
    const snapshot = writerSnapshot(root, writerRef); const state = readState(snapshot)
    if (!exact(researchReturn, ['schema', 'phase_ref', 'provider_ref', 'files']) || researchReturn.schema !== 'podcast-native-research-return/v1' ||
        JSON.stringify(researchReturn.phase_ref) !== JSON.stringify(state?.research_phase_ref) ||
        JSON.stringify(researchReturn.provider_ref) !== JSON.stringify(snapshot.value.provider_ref)) fail('NATIVE_PHASE_RESEARCH_RETURN_INVALID')
    const names = researchStageFiles(snapshot.entry.slot_type)
    if (!exact(researchReturn.files, names)) fail('NATIVE_PHASE_RESEARCH_FILES_INVALID')
    if (state.research_receipt_ref) {
      const prior = JSON.parse(readRegular(state.research_receipt_ref.path, path.dirname(snapshot.value.record_ref.path)))
      if (names.every(name => digest(Buffer.from(researchReturn.files[name])) === prior.files[name].sha256)) return { status: 'NATIVE_RESEARCH_NOOP', writer_ref: writerRef,
        phase_ref: state.research_phase_ref, research_receipt_ref: state.research_receipt_ref, observed_at: now() }
      fail('NATIVE_RESEARCH_CONFLICT')
    }
    const rawDir = path.join(outputRoot, snapshot.episode, 'research-return', digest(researchReturn.phase_ref))
    const stagedDir = path.join(root, snapshot.episode, 'cowork/staged'); fs.mkdirSync(stagedDir, { recursive: true })
    const before = new Map(); const fileRefs = {}
    try {
      for (const name of names) {
        const bytes = Buffer.isBuffer(researchReturn.files[name]) ? researchReturn.files[name] : Buffer.from(researchReturn.files[name], 'utf8')
        if (!bytes.length || !new TextDecoder('utf-8', { fatal: true }).decode(bytes).trim()) fail('NATIVE_PHASE_RESEARCH_FILE_EMPTY', name)
        writeOnce(path.join(rawDir, name), bytes)
        const target = path.join(stagedDir, name); before.set(target, fs.existsSync(target) ? fs.readFileSync(target) : null)
        const temp = `${target}.${process.pid}.tmp`; fs.writeFileSync(temp, bytes, { mode: 0o600 }); fs.renameSync(temp, target)
        fileRefs[name] = ref(root, `${snapshot.episode}/cowork/staged/${name}`, 'research_stage')
      }
      const checked = checkCoworkStaged({ podcastDir: root, episodeArg: snapshot.episode, phase: 'research' })
      if (!checked.ok) fail('NATIVE_PHASE_RESEARCH_CHECK_FAILED', checked.errors?.join('; '))
      const receipt = { schema: 'podcast-native-research-accepted/v1', writer_ref: writerRef, phase_ref: state.research_phase_ref,
        provider_ref: researchReturn.provider_ref, files: fileRefs, checker_ref: { schema: 'podcast-native-checker/v1', ok: true }, observed_at: now() }
      const receiptFile = path.join(stateDir(snapshot), 'research-accepted.json'); writeOnce(receiptFile, Buffer.from(`${JSON.stringify(receipt, null, 2)}\n`))
      const receiptRef = plainRef(receiptFile, path.dirname(snapshot.value.record_ref.path))
      saveState(snapshot, { ...state, research_receipt_ref: receiptRef })
      return { status: 'NATIVE_RESEARCH_ACCEPTED', writer_ref: writerRef, phase_ref: state.research_phase_ref,
        research_receipt_ref: receiptRef, observed_at: receipt.observed_at }
    } catch (error) {
      for (const [target, bytes] of before) { if (bytes === null) fs.rmSync(target, { force: true }); else fs.writeFileSync(target, bytes) }
      throw error
    }
  })
}

export function readNativePhaseState({ podcastDir, writerRef }) {
  const snapshot = writerSnapshot(rootOf(podcastDir), writerRef); const state = readState(snapshot)
  if (!state) fail('NATIVE_PHASE_STATE_MISSING')
  return { status: 'NATIVE_PHASE_STATE_READ', writer_ref: writerRef, current_phase: state.writing_phase_ref ? 'writing' : 'research',
    phase_refs: { research: state.research_phase_ref, writing: state.writing_phase_ref }, research_receipt_ref: state.research_receipt_ref }
}
