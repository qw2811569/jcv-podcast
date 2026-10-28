import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { NativePhaseError } from './podcast-native-errors.mjs'
export { NativePhaseError } from './podcast-native-errors.mjs'
import * as writer from './podcast-native-writer.mjs'
import { buildNativeCoworkBrief, CoworkBriefError } from '../build-cowork-brief.mjs'
import {
  createNativeReadContext, assertNativeReadContext, releaseNativeReadContext,
  nativeReadSourceSnapshot, isNativeReadContextError,
  createNativeResourceLedger, releaseNativeResourceLedger, reserveNativeResource,
  commitNativeResource, cancelNativeResource, chargeNativeResourceContent,
} from './podcast-native-read-context.mjs'
import { isDeepStrictEqual as equal } from 'node:util'
import { AUTHORITY_BINDING_FILE, AUTHORITY_ANCHOR_FILE, resolveFixedAuthorityRoot, resolveStagingRoot } from './podcast-web-session.mjs'
import { parseNativeJson } from './podcast-native-json.mjs'
import { validateNativeResearchPacket } from './podcast-native-research-packet.mjs'

const SHA = /^[a-f0-9]{64}$/u
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
const fail = (code, detail = '', cause) => { throw new NativePhaseError(code, detail, cause) }

function fields(value, required, code) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail(code)
  const keys = Reflect.ownKeys(value)
  if (keys.length !== required.length || keys.some(key => typeof key !== 'string' || !required.includes(key))) fail(code)
  for (const key of keys) { const descriptor = Object.getOwnPropertyDescriptor(value, key); if (!descriptor?.enumerable || !Object.hasOwn(descriptor, 'value')) fail(code) }
  return value
}
function root(value) {
  if (typeof value !== 'string' || !path.isAbsolute(value) || path.resolve(value) !== value || path.basename(value) !== 'podcast' || value.includes('\0')) fail('NATIVE_PHASE_ROOT_INVALID')
  return value
}
function safeRelative(value) {
  if (typeof value !== 'string' || value.startsWith('/') || value.includes('\0') || value.split('/').some(part => !part || part === '.' || part === '..')) fail('NATIVE_PHASE_PACKET_INVALID')
  return value
}
const signature = stat => ['dev', 'ino', 'mode', 'uid', 'gid', 'size', 'mtimeNs', 'ctimeNs', 'nlink'].map(key => String(stat[key])).join(':')
class ReadScope {
  constructor(resourceLedger) { this.ownsResourceLedger = resourceLedger === undefined; this.resourceLedger = resourceLedger ?? createNativeResourceLedger(Object.freeze({ kind: 'phase-read' })); this.dirs = new Map(); this.files = []; this.fds = []; this.byPath = new Map(); this.inventories = [] }
  verify() {
    for (const dir of this.dirs.values()) {
      const held = fs.fstatSync(dir.fd), named = fs.lstatSync(dir.parent ? `/proc/self/fd/${dir.parent.fd}/${dir.name}` : '/')
      if (!held.isDirectory() || !named.isDirectory() || held.dev !== dir.dev || held.ino !== dir.ino || named.dev !== dir.dev || named.ino !== dir.ino || fs.readlinkSync(`/proc/self/fd/${dir.fd}`) !== dir.path) fail('NATIVE_PHASE_PACKET_INVALID', 'ancestor generation')
    }
    for (const file of this.files) {
      if (signature(fs.fstatSync(file.fd, { bigint: true })) !== file.generation ||
          signature(fs.lstatSync(`/proc/self/fd/${file.dir.fd}/${file.name}`, { bigint: true })) !== file.generation) fail('NATIVE_PHASE_PACKET_INVALID', 'file generation')
    }
    for (const item of this.inventories) {
      if (signature(fs.fstatSync(item.dir.fd, { bigint: true })) !== item.generation ||
          !equal(fs.readdirSync(`/proc/self/fd/${item.dir.fd}`).sort(), item.names)) fail('NATIVE_PHASE_PACKET_INVALID', 'directory inventory changed')
    }
  }
  directory(absolute) {
    if (typeof absolute !== 'string' || !path.isAbsolute(absolute) || path.resolve(absolute) !== absolute || absolute.includes('\0')) fail('NATIVE_PHASE_PACKET_INVALID')
    if (this.dirs.has(absolute)) { this.verify(); return this.dirs.get(absolute) }
    const parent = absolute === '/' ? null : this.directory(path.dirname(absolute)), name = absolute === '/' ? '' : path.basename(absolute)
    const namedPath = parent ? `/proc/self/fd/${parent.fd}/${name}` : '/'
    const before = fs.lstatSync(namedPath)
    if (!before.isDirectory() || before.isSymbolicLink()) fail('NATIVE_PHASE_PACKET_INVALID', 'directory')
    const reservation = reserveNativeResource(this.resourceLedger, 'directory'); let fd
    try { fd = fs.openSync(namedPath, fs.constants.O_RDONLY | fs.constants.O_DIRECTORY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK) }
    catch (error) { cancelNativeResource(this.resourceLedger, reservation); throw error }
    this.fds.push(fd)
    const after = fs.fstatSync(fd), named = fs.lstatSync(namedPath)
    if (after.dev !== before.dev || after.ino !== before.ino || named.dev !== after.dev || named.ino !== after.ino || fs.readlinkSync(`/proc/self/fd/${fd}`) !== absolute) fail('NATIVE_PHASE_PACKET_INVALID', 'directory swap')
    commitNativeResource(this.resourceLedger, reservation, after)
    const dir = { path: absolute, parent, name, fd, dev: after.dev, ino: after.ino }; this.dirs.set(absolute, dir); this.verify(); return dir
  }
  read(absolute) {
    if (this.byPath.has(absolute)) { this.verify(); return Buffer.from(this.byPath.get(absolute).raw) }
    const dir = this.directory(path.dirname(absolute)), name = path.basename(absolute), file = `/proc/self/fd/${dir.fd}/${name}`
    this.verify(); const named = fs.lstatSync(file, { bigint: true })
    if (!named.isFile() || named.nlink !== 1n) fail('NATIVE_PHASE_PACKET_INVALID', 'regular file required')
    const reservation = reserveNativeResource(this.resourceLedger, 'file'); let fd
    try { fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK) }
    catch (error) { cancelNativeResource(this.resourceLedger, reservation); throw error }
    this.fds.push(fd)
    const before = fs.fstatSync(fd, { bigint: true }), generation = signature(before)
    if (generation !== signature(named) || fs.readlinkSync(`/proc/self/fd/${fd}`) !== absolute || before.size > BigInt(Number.MAX_SAFE_INTEGER)) fail('NATIVE_PHASE_PACKET_INVALID', 'file identity')
    commitNativeResource(this.resourceLedger, reservation, before); chargeNativeResourceContent(this.resourceLedger, before)
    const size = Number(before.size), raw = Buffer.alloc(size); let offset = 0
    while (offset < size) { const count = fs.readSync(fd, raw, offset, size - offset, offset); if (!count) fail('NATIVE_PHASE_PACKET_INVALID', 'incomplete bytes'); offset += count }
    if (fs.readSync(fd, Buffer.alloc(1), 0, 1, size) !== 0 || signature(fs.fstatSync(fd, { bigint: true })) !== generation || signature(fs.lstatSync(file, { bigint: true })) !== generation) fail('NATIVE_PHASE_PACKET_INVALID', 'readback drift')
    const snapshot = { fd, dir, name, generation, raw: Buffer.from(raw) }
    this.files.push(snapshot); this.byPath.set(absolute, snapshot); this.verify(); return raw
  }
  list(absolute) {
    const dir = this.directory(absolute); this.verify()
    const generation = signature(fs.fstatSync(dir.fd, { bigint: true })), names = fs.readdirSync(`/proc/self/fd/${dir.fd}`).sort()
    if (signature(fs.fstatSync(dir.fd, { bigint: true })) !== generation) fail('NATIVE_PHASE_PACKET_INVALID', 'directory enumeration drift')
    this.inventories.push({ dir, generation, names }); this.verify(); return names
  }
  close(primary) { let secondary; for (const fd of this.fds.reverse()) { try { fs.closeSync(fd) } catch (error) { secondary ??= error } } this.fds=[]; if (this.ownsResourceLedger) try { releaseNativeResourceLedger(this.resourceLedger) } catch (error) { secondary ??= error }; if (!primary && secondary) throw new NativePhaseError('NATIVE_PHASE_PACKET_INVALID', 'packet close failed', secondary) }
}
function intentFile(state) { return path.join(path.dirname(path.dirname(path.dirname(state.request_ref.path))), 'intent.json') }
function pendingIntent(scope, state) {
  try { return parseNativeJson(scope.read(intentFile(state)), { code: 'NATIVE_PHASE_PACKET_INVALID' }) }
  catch (error) { if (error.code === 'ENOENT') return null; throw error }
}
function cloneFrozen(value) {
  const copy = structuredClone(value); const freeze = item => { if (item && typeof item === 'object') { Object.values(item).forEach(freeze); Object.freeze(item) } }; freeze(copy); return copy
}
function requireWriter(name) {
  if (typeof writer[name] !== 'function') fail('NATIVE_PHASE_WRITER_API_UNAVAILABLE', name)
  return writer[name]
}
function heldWriterState(args, scope, permit) {
  const ref = fields(args.writerRef, ['schema', 'owner_id', 'request_id', 'request_sha256', 'authority_binding_id', 'subject_id'], 'NATIVE_PHASE_PACKET_INVALID')
  if (typeof ref.request_id !== 'string' || !/^\d{8}T\d{6}Z-[a-z0-9]{6,32}$/u.test(ref.request_id)) fail('NATIVE_PHASE_PACKET_INVALID', 'writer request path')
  scope.directory(args.podcastDir)
  const binding = parseNativeJson(scope.read(path.join(args.podcastDir, AUTHORITY_BINDING_FILE)), { code: 'NATIVE_PHASE_PACKET_INVALID' })
  const location = resolveFixedAuthorityRoot({ podcastDir: args.podcastDir }); scope.verify()
  const anchor = parseNativeJson(scope.read(path.join(location.authority_root, AUTHORITY_ANCHOR_FILE)), { code: 'NATIVE_PHASE_PACKET_INVALID' })
  if (binding.authority_root !== location.authority_root || binding.binding_id !== ref.authority_binding_id ||
      anchor.binding_id !== ref.authority_binding_id || anchor.authority_root !== location.authority_root) fail('NATIVE_PHASE_PACKET_INVALID', 'held authority binding')
  const base = path.join(location.authority_root, 'native-writer'), owner = path.join(base, 'requests', ref.request_id)
  if (!equal(scope.list(owner), ['events', 'records', 'request.json'])) fail('NATIVE_PHASE_PACKET_INVALID', 'held owner inventory')
  const requestPath = path.join(owner, 'request.json'), request = parseNativeJson(scope.read(requestPath), { code: 'NATIVE_PHASE_PACKET_INVALID' })
  const recordNames = scope.list(path.join(owner, 'records')), eventNames = scope.list(path.join(owner, 'events'))
  const expected = Array.from({ length: recordNames.length }, (_, index) => String(index + 1).padStart(8, '0') + '.json')
  if (!recordNames.length || recordNames.length > 5 || !equal(recordNames, expected) || !equal(eventNames, expected)) fail('NATIVE_PHASE_PACKET_INVALID', 'held history inventory')
  for (const name of recordNames) { scope.read(path.join(owner, 'records', name)); scope.read(path.join(owner, 'events', name)) }
  const recordPath = path.join(owner, 'records', recordNames.at(-1)), eventPath = path.join(owner, 'events', eventNames.at(-1))
  const record = parseNativeJson(scope.read(recordPath), { code: 'NATIVE_PHASE_PACKET_INVALID' })
  const event = parseNativeJson(scope.read(eventPath), { code: 'NATIVE_PHASE_PACKET_INVALID' })
  if (record.state !== 'CANCELLED') {
    scope.list(base)
    scope.read(path.join(base, 'active.json'))
    try { scope.read(path.join(base, 'intent.json')) } catch (error) { if (error.code !== 'ENOENT') throw error }
  }
  scope.verify()
  const state = writer.readNativeWriter({ podcastDir: args.podcastDir, writerRef: ref, ...(permit === undefined ? {} : { permit }) })
  scope.verify()
  const matches = (value, absolute) => {
    fields(value, ['path', 'bytes', 'sha256'], 'NATIVE_PHASE_PACKET_INVALID')
    const held = scope.byPath.get(absolute)
    if (!held || value.path !== absolute || value.bytes !== held.raw.length || value.sha256 !== sha(held.raw)) fail('NATIVE_PHASE_PACKET_INVALID', 'W returned a different held original')
  }
  matches(state.request_ref, requestPath); matches(state.record_ref, recordPath); matches(state.event_ref, eventPath)
  if (!equal(state.writer_ref, ref) || !equal(state.request, request) || !equal(record.writer_ref, ref) ||
      !equal(record.request_ref, state.request_ref) || !equal(record.event_ref, state.event_ref) ||
      state.state !== record.state || state.sequence !== record.sequence || state.observed_at !== record.observed_at ||
      event.state !== record.state || event.sequence !== record.sequence || event.observed_at !== record.observed_at ||
      event.owner_id !== ref.owner_id || event.request_sha256 !== ref.request_sha256) fail('NATIVE_PHASE_PACKET_INVALID', 'held W state binding')
  if (state.schema === 'podcast-native-writer-read/v4') for (const key of ['phase_ref', 'packet_ref', 'grant_packet_ref', 'provider_ref']) {
    if (!equal(state[key], record[key])) fail('NATIVE_PHASE_PACKET_INVALID', 'held W phase binding')
  }
  scope.verify(); return state
}
function packetSnapshot(args, state, scope) {
  const { stagingRoot, phaseRef } = args
  fields(phaseRef, ['schema', 'owner_id', 'request_sha256', 'phase', 'packet_ref', 'parent_phase_receipt_ref'], 'NATIVE_PHASE_PACKET_INVALID')
  const packetRef = phaseRef.packet_ref
  fields(packetRef, ['packet_id', 'manifest_ref'], 'NATIVE_PHASE_PACKET_INVALID')
  if (!SHA.test(packetRef.packet_id)) fail('NATIVE_PHASE_PACKET_INVALID')
  fields(packetRef.manifest_ref, ['path', 'bytes', 'sha256'], 'NATIVE_PHASE_PACKET_INVALID')
  const packetDir = path.join(stagingRoot, packetRef.packet_id), manifestPath = path.join(packetDir, 'manifest.json')
  if (packetRef.manifest_ref.path !== manifestPath) fail('NATIVE_PHASE_PACKET_INVALID')
  const manifestBytes = scope.read(manifestPath)
  if (manifestBytes.length !== packetRef.manifest_ref.bytes || sha(manifestBytes) !== packetRef.manifest_ref.sha256) fail('NATIVE_PHASE_PACKET_INVALID')
  const manifest = parseNativeJson(manifestBytes, { code: 'NATIVE_PHASE_PACKET_INVALID' })
  let observedAt
  if (state.schema === 'podcast-native-writer-read/v4') {
    if (!equal(state.phase_ref, phaseRef)) fail('NATIVE_PHASE_PACKET_INVALID', 'original frozen phase')
    const recordPath = path.join(path.dirname(state.request_ref.path), 'records/00000002.json')
    const frozen = parseNativeJson(scope.read(recordPath), { code: 'NATIVE_PHASE_PACKET_INVALID' })
    if (frozen.schema !== 'podcast-native-writer-record/v4' || frozen.state !== 'SOURCE_FROZEN' || !equal(frozen.phase_ref, phaseRef)) fail('NATIVE_PHASE_PACKET_INVALID', 'original frozen record')
    observedAt = frozen.observed_at
  } else {
    const pending = pendingIntent(scope, state)
    if (!pending || pending.schema !== 'podcast-native-writer-intent/v4' || pending.operation !== 'prepare-research' ||
        !equal(pending.writer_ref, args.writerRef) || !equal(pending.request, state.request) || pending.preparation?.output_root !== stagingRoot) fail('NATIVE_PHASE_PACKET_INVALID', 'original preparation intent')
    observedAt = pending.observed_at
  }
  if (manifest.core?.observed_at !== observedAt) fail('NATIVE_PHASE_PACKET_INVALID', 'original intent time')
  const memberSnapshots = [], filesRoot = path.join(packetDir, 'files')
  const visit = (directory, relative = '') => {
    const dir = scope.directory(directory); scope.verify()
    for (const name of scope.list(dir.path)) {
      safeRelative(name); const relativePath = relative ? relative + '/' + name : name
      const target = path.join(directory, name), stat = fs.lstatSync(`/proc/self/fd/${dir.fd}/${name}`)
      if (stat.isDirectory() && !stat.isSymbolicLink()) visit(target, relativePath)
      else memberSnapshots.push({ path: relativePath, bytes: scope.read(target) })
    }
  }
  const packetDirectory = scope.directory(packetDir)
  if (!equal(scope.list(packetDirectory.path), ['files', 'manifest.json'])) fail('NATIVE_PHASE_PACKET_INVALID', 'packet inventory')
  visit(filesRoot); scope.verify(); return { manifestBytes, memberSnapshots }
}

export function readNativePhasePacket(input) {
  const scope = new ReadScope(); let primary
  try {
    const args = fields(input, ['podcastDir', 'writerRef', 'phaseRef', 'stagingRoot'], 'NATIVE_PHASE_INPUT_INVALID')
    root(args.podcastDir)
    resolveStagingRoot({ outputRoot: args.stagingRoot, podcastDir: args.podcastDir, protectedRoots: [path.dirname(args.podcastDir)] })
    const state = heldWriterState(args, scope)
    const snapshot = packetSnapshot(args, state, scope)
    const checked = validateNativeResearchPacket({ request: state.request, writerRef: args.writerRef, phaseRef: args.phaseRef, ...snapshot })
    scope.verify()
    const result = cloneFrozen({ status: 'NATIVE_PHASE_PACKET_READ', writer_ref: args.writerRef, phase_ref: args.phaseRef, packet_ref: args.phaseRef.packet_ref, manifest: checked.manifest })
    scope.verify(); return result
  } catch (error) {
    if (isNativeReadContextError(error)) { primary = error; throw error }
    primary = error instanceof NativePhaseError || error instanceof writer.NativeWriterError ? error : new NativePhaseError('NATIVE_PHASE_PACKET_INVALID', 'packet read failed', error)
    throw primary
  } finally { scope.close(primary) }
}

export async function prepareNativePhasePacket(input) {
  try {
    const args = fields(input, ['podcastDir', 'writerRef', 'phase', 'outputRoot'], 'NATIVE_PHASE_INPUT_INVALID')
    root(args.podcastDir); if (args.phase !== 'research') fail('NATIVE_PHASE_NOT_AUTHORIZED')
    resolveStagingRoot({ outputRoot: args.outputRoot, podcastDir: args.podcastDir, protectedRoots: [path.dirname(args.podcastDir)] })
    return await writer.withNativeWriterMutex({ podcastDir: args.podcastDir }, async permit => {
      const resourceLedger = writer.nativeWriterResourceLedger(permit)
      const state = writer.readNativeWriter({ podcastDir: args.podcastDir, writerRef: args.writerRef, permit })
      const scope = new ReadScope(resourceLedger); let pending, primary
      try { pending = pendingIntent(scope, state) } catch (error) { primary = error; throw error } finally { scope.close(primary) }
      if (state.state !== 'PREPARING') {
        if (!['SOURCE_FROZEN', 'GRANTED', 'STARTED'].includes(state.state) || !state.phase_ref || packetRoot(state.phase_ref) !== args.outputRoot) fail('NATIVE_PHASE_PACKET_INVALID', 'phase output conflict')
        if (!pending) {
          const checked = readNativePhasePacket({ podcastDir: args.podcastDir, writerRef: args.writerRef, phaseRef: state.phase_ref, stagingRoot: args.outputRoot })
          return cloneFrozen({ status: 'NATIVE_RESEARCH_PACKET_READY', writer_ref: args.writerRef, phase_ref: state.phase_ref, packet_ref: state.packet_ref, observed_at: checked.manifest.core.observed_at, air_date: state.request.air_date })
        }
        if (state.state !== 'SOURCE_FROZEN' || pending.operation !== 'prepare-research') throw new writer.NativeWriterError('NATIVE_WRITER_OWNERSHIP_UNKNOWN', 'partial phase transition')
      } else {
        if (pending) throw new writer.NativeWriterError('NATIVE_WRITER_OWNERSHIP_UNKNOWN', 'pending preparation')
        const diagnosticScope = new ReadScope(resourceLedger); let context, diagnosticPrimary
        try {
          const observedState = heldWriterState(args, diagnosticScope, permit)
          if (!equal(state, observedState)) fail('NATIVE_PHASE_PACKET_INVALID', 'diagnostic writer changed under mutex')
          context = createNativeReadContext({ podcastDir: args.podcastDir, episodeArg: `ep${state.request.episode}`,
            assertFresh: () => diagnosticScope.verify(), ownedFiles: new Map(), ownedDirectories: new Map(), namespaces: new Map(), resourceLedger })
          try {
            const brief = buildNativeCoworkBrief({ context, podcastDir: args.podcastDir, episodeArg: `ep${state.request.episode}`, phase: 'research' })
            if (!Array.isArray(brief.required_inputs) || !brief.required_inputs.length) fail('NATIVE_PHASE_SOURCE_INVALID')
            assertNativeReadContext(context)
          } catch (error) {
            if (isNativeReadContextError(error) || error instanceof NativePhaseError || error instanceof writer.NativeWriterError) throw error
            // Only the original business missing-input error and the same
            // context's retained initial absence may become WAITING_SOURCE.
            const marker = ' 缺檔或無法讀取：', at = error instanceof CoworkBriefError ? error.message.indexOf(marker) : -1
            if (at >= 0) {
              const relative = error.message.slice(at + marker.length).split('（')[0]
              safeRelative(relative); let missing = false
              try { nativeReadSourceSnapshot(context, relative) }
              catch (observed) { if (isNativeReadContextError(observed) || observed.code !== 'ENOENT') throw observed; missing = true }
              assertNativeReadContext(context)
              if (missing) return cloneFrozen({ status: 'WAITING_SOURCE', writer_ref: args.writerRef, state: state.state, phase: 'research', observed_at: state.observed_at, air_date: state.request.air_date, issues: [error.message] })
            }
            throw error
          }
        } catch (error) { diagnosticPrimary = error; throw error }
        finally {
          let cleanup
          try { diagnosticScope.close(diagnosticPrimary) } catch (error) { cleanup = error }
          if (context) { try { releaseNativeReadContext(context) } catch (error) { cleanup ??= error } }
          if (!diagnosticPrimary && cleanup) throw cleanup
        }
      }
      const begun = requireWriter('beginNativeResearchPreparation')({ podcastDir: args.podcastDir, writerRef: args.writerRef, outputRoot: args.outputRoot, permit })
      const made = await requireWriter('materializeNativeResearchPreparation')({ podcastDir: args.podcastDir, preparationHandle: begun.preparation_handle, permit })
      readNativePhasePacket({ podcastDir: args.podcastDir, writerRef: args.writerRef, phaseRef: made.phase_ref, stagingRoot: args.outputRoot })
      const frozen = await requireWriter('freezeNativeResearchPacket')({ podcastDir: args.podcastDir, writerRef: args.writerRef, phaseRef: made.phase_ref, preparationHandle: begun.preparation_handle, permit })
      return cloneFrozen({ status: 'NATIVE_RESEARCH_PACKET_READY', writer_ref: args.writerRef, phase_ref: frozen.phase_ref, packet_ref: frozen.packet_ref, observed_at: frozen.observed_at, air_date: state.request.air_date })
    })
  } catch (error) {
    if (isNativeReadContextError(error) || error instanceof NativePhaseError || error instanceof writer.NativeWriterError) throw error
    fail('NATIVE_PHASE_PREPARATION_FAILED', 'research preparation failed', error)
  }
}
function packetRoot(phaseRef) { return path.dirname(path.dirname(phaseRef.packet_ref.manifest_ref.path)) }
