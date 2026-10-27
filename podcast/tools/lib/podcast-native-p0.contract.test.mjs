import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { spawnSync } from 'node:child_process'
import {
  CaseContext, HarnessError, NotReached, ProductViolation, META, SELECTORS, META_ERROR, INPUT_PINS, PROJECT_ROOT,
  canonicalBytes, cancelValue, contentInventory, exact, fileRef, inventory, jsonBytes, passiveIdentity,
  requireSuccess, requireTyped, sha, verifyPacket, newRequestId, bindPreparationOracle,
} from '../testlib/native-p0-contract-fixture.mjs'

// SOURCE_ONLY_NOT_EXECUTED. All 26 identities are Root's immutable specification.
const IDS = ['P0-G-RAW-PRODUCER', 'P0-G-PERMISSION', 'P0-NORMAL-OS-CHAIN', 'P0-PUBLIC-CLOSED',
  'P0-PARENT-NULL', 'P0-COMPLETE-MEMBERS', 'P0-RESEARCH-ABSENT', 'P0-REAL-CHECKER', 'P0-WAITING-SOURCE',
  'P0-METHOD-FREEZE', 'P0-FRESH-ADMISSION', 'P0-TWO-OS-WINNER', 'P0-PERMIT', 'P0-EXACT-NOOP',
  'P0-CONFLICT', 'P0-HISTORY-V3-V4', 'P0-PRESTART-CANCEL', 'P0-STARTED-NO-CANCEL', 'P0-FOREIGN-DRIFT',
  'P0-CRASH-PREPARE', 'P0-CRASH-TRANSITIONS', 'P0-RETURN-DIR', 'P0-OUTSIDE-ROOTS', 'P0-PHASE-I-ONLY',
  'P0-CLEANUP-PRIMARY', 'P0-REGRESSION-K68-FULL']
const handlers = new Map()
const writeJson = (file, value) => fs.writeFileSync(file, jsonBytes(value))
const syntheticProvider = id => ({ kind: 'claude-native', run_id: 'LOCAL_SYNTHETIC_' + id })
const prepareArgs = f => ({ podcastDir: f.root, writerRef: f.writerRef, phase: 'research', outputRoot: f.outputRoot })
const readArgs = f => ({ podcastDir: f.root, writerRef: f.writerRef, phaseRef: f.phaseRef, stagingRoot: f.outputRoot })
const grantArgs = f => ({ podcastDir: f.root, writerRef: f.writerRef, packetRef: f.packetRef })
const startArgs = f => ({ ...grantArgs(f), providerRef: f.providerRef })
const stateSnapshot = f => ({ journal: inventory(f.base), output: inventory(f.outputRoot),
  cowork: inventory(path.join(f.root, f.ep, 'cowork')) })
function noEffects(f, before) { assert.deepEqual(stateSnapshot(f), before, 'no next journal/packet/producer effect') }
function rawResultShape(event, expected) {
  exact(event.value, expected)
  const properties = event.shape?.properties
  assert.ok(Array.isArray(properties), 'actual result descriptor observation required')
  assert.deepEqual(properties.map(row => row.key).sort(), [...expected].sort())
  for (const row of properties) assert.ok(row.enumerable && !row.getter && !row.setter && typeof row.key === 'string')
}
async function reserve(ctx, f) {
  const value = requireSuccess(await ctx.call(f, { operation: 'request', args: { podcastDir: f.root, request: f.request } }), 'WRITER_RESERVED')
  f.writerRef = value.writer_ref; f.initialActive = fs.readFileSync(path.join(f.base, 'active.json'))
  f.initialHistory = contentInventory(path.join(f.base, 'requests', f.request.request_id))
  return f
}
async function reserved(ctx, t) { return reserve(ctx, await ctx.fixture(t)) }
async function prepare(ctx, f) {
  const event = await ctx.call(f, { operation: 'prepare', args: prepareArgs(f) })
  const value = requireSuccess(event, 'NATIVE_RESEARCH_PACKET_READY')
  rawResultShape(event, META.public_and_internal_abi_proposal.prepareNativePhasePacket.ready_keys)
  Object.assign(f, { phaseRef: value.phase_ref, packetRef: value.packet_ref, prepared: value })
  bindPreparationOracle(ctx, f, event.process)
  f.packet = verifyPacket(f, f.packetRef, f.phaseRef); return event
}
async function ready(ctx, t) { const f = await reserved(ctx, t); await prepare(ctx, f); return f }
async function grant(ctx, f) {
  const event = await ctx.call(f, { operation: 'grant', args: grantArgs(f) })
  requireSuccess(event, ['WRITER_GRANTED', 'WRITER_REUSED']); rawResultShape(event, META.public_and_internal_abi_proposal.grantNativeWriter.output_keys)
  return event
}
async function start(ctx, f) {
  f.providerRef ??= syntheticProvider(ctx.id)
  const event = await ctx.call(f, { operation: 'start', args: startArgs(f) })
  requireSuccess(event, ['WRITER_STARTED', 'WRITER_REUSED']); rawResultShape(event, META.public_and_internal_abi_proposal.startNativeWriter.output_keys)
  return event
}
async function readState(ctx, f, state) {
  const event = await ctx.call(f, { operation: 'read-writer', args: { podcastDir: f.root, writerRef: f.writerRef } })
  const value = requireSuccess(event, 'WRITER_READ'); assert.equal(value.state, state)
  rawResultShape(event, META.closed_schemas_proposal[state === 'PREPARING' || state === 'CANCELLED' && value.schema === undefined ? 'v3_read' : 'v4_read'].exact_keys)
  return value
}
function records(f) {
  const dir = path.join(f.base, 'requests', f.request.request_id)
  return fs.readdirSync(path.join(dir, 'records')).sort().map(name => {
    const file = path.join(dir, 'records', name); const value = JSON.parse(fs.readFileSync(file)); return { file, value, ref: fileRef(file) }
  })
}
function verifyHistory(f, expectedStates) {
  const rows = records(f); assert.deepEqual(rows.map(row => row.value.state), expectedStates)
  const eventRows = []
  for (const [i, row] of rows.entries()) {
    const r = row.value; assert.equal(r.sequence, i + 1)
    const eventFile = r.event_ref.path; assert.deepEqual(fileRef(eventFile), r.event_ref)
    const event = JSON.parse(fs.readFileSync(eventFile)); eventRows.push({ file: eventFile, value: event, ref: fileRef(eventFile) })
    assert.equal(event.sequence, i + 1); assert.equal(event.state, r.state); assert.deepEqual(r.writer_ref, f.writerRef)
    assert.deepEqual(fileRef(r.request_ref.path), r.request_ref)
    if (i === 0) {
      assert.equal(r.schema, 'podcast-native-writer-record/v3'); assert.equal(event.previous_ref, null)
    } else {
      exact(r, META.closed_schemas_proposal.v4_record.exact_keys)
      assert.equal(r.schema, 'podcast-native-writer-record/v4')
      exact(event, META.closed_schemas_proposal.v4_event.exact_keys)
      exact(event.transition, META.closed_schemas_proposal.v4_event.transition_keys)
      assert.deepEqual(r.previous_record_ref, rows[i - 1].ref)
      assert.deepEqual(event.previous_ref, eventRows[i - 1].ref)
      assert.deepEqual(event.transition.previous_record_ref, rows[i - 1].ref)
      for (const key of ['phase_ref', 'packet_ref', 'grant_packet_ref', 'provider_ref', 'cancel']) assert.ok(Object.hasOwn(r, key))
    }
  }
  if (expectedStates.at(-1) !== 'CANCELLED') assert.deepEqual(fs.readFileSync(path.join(f.base, 'active.json')), f.initialActive)
  return rows
}
function sourceMember(f) {
  const role = f.packet.manifest.core.sources.find(row => !row.path.includes('method-snapshots/'))
  assert.ok(role, 'actual required source population missing'); return role
}
async function preflight(ctx, f) {
  const result = requireSuccess(await ctx.call(f, { operation: 'preflight' }))
  assert.ok(result.brief.required_inputs.length > 0); return result.brief
}
async function barrier(ctx, f, operation, args, point, extra = {}) {
  const child = await ctx.worker(f, { operation, args, writerRef: f.writerRef, request: f.request, barrier: point, ...extra })
  const hit = await child.event(row => row.event === 'BARRIER')
  if (!hit) {
    const result = await child.finish()
    if (result.value?.status === 'NOT_REACHED') throw new NotReached(JSON.stringify(result.value.capability_attempt))
    const gap = child.events.find(row => row.event === 'HARNESS_ERROR')
    if (gap) throw new HarnessError('IO observer unsupported: ' + JSON.stringify(gap))
    throw new HarnessError('required boundary not observable; no product failure inferred from an absent IO observation: ' +
      JSON.stringify({ point, result, observer_gap: true }))
  }
  ctx.artifact('barriers/' + child.number + '.json', { hit, pid: child.pid, identity: passiveIdentity(child.pid) })
  if (['prepare', 'controlled-prepare'].includes(operation)) bindPreparationOracle(ctx, f, child)
  if (hit.point.includes('FSYNC')) assert.ok(['fsyncSync', 'FileHandle.sync'].includes(hit.via), 'required boundary must be a real fsync syscall')
  return child
}
function nextMutation(events, after) {
  return events.slice(after).filter(row => row.event === 'IO_WRITE_CALL' || row.event === 'IO_WRITE_CHUNK' || row.event === 'IO_WRITE' || row.event === 'IO_MKDIR' ||
    row.event === 'IO_COPY' || row.event === 'IO_BOUNDARY' && (['BEFORE-WRITE', 'BEFORE-COPY', 'BEFORE-RENAME', 'AFTER-UNLINK'].includes(row.point) ||
      row.point === 'BEFORE-OPEN' && row.open_material_effect !== 'none')))
}
async function goldenPacket(ctx, t) {
  const f = await ctx.fixture(t)
  const produced = requireSuccess(await ctx.call(f, { operation: 'golden-produce' }))
  assert.equal(produced.checked.ok, true); assert.equal(produced.rechecked.ok, true)
  const relativeRef = relative => ({ ...fileRef(path.join(f.root, relative)), path: relative })
  const method = JSON.parse(fs.readFileSync(path.join(f.root, f.ep, 'cowork/method-snapshots/manifest.json')))
  const owner = { schema: 'podcast-native-writer-ref/v1', owner_id: sha(Buffer.from('LOCAL_SYNTHETIC_PERMISSION_OWNER')),
    request_id: f.request.request_id, request_sha256: sha(canonicalBytes(f.request)),
    authority_binding_id: f.provision.binding_id, subject_id: f.subject.id }
  const sources = produced.brief.required_inputs.map(row => ({ role: row.role, path: row.path, bytes: row.bytes,
    sha256: row.sha256, producer_lane: row.producer_lane })).sort((a, b) => a.role < b.role ? -1 : a.role > b.role ? 1 : 0)
  const manifest = { schema: 'podcast-native-phase-packet/v1', phase: 'research', owner_ref: owner,
    core: { episode: f.ep, air_date: f.entry.air_date, slot_type: 'wed', mode: f.request.mode, observed_at: f.syntheticNow,
      research_brief: relativeRef(f.ep + '/cowork/brief.research.json'), writing_brief: null,
      source_freeze: relativeRef(f.ep + '/cowork/source-freeze.json'), method_manifest: relativeRef(f.ep + '/cowork/method-snapshots/manifest.json'),
      method_inputs: method.inputs, sources, research_stage: [] }, parent_phase_receipt_ref: null }
  const id = sha(canonicalBytes(manifest)); const directory = path.join(f.outputRoot, id)
  const union = new Map()
  for (const row of [manifest.core.research_brief, manifest.core.source_freeze, manifest.core.method_manifest,
    ...method.inputs.map(row => ({ path: row.snapshot_path, bytes: row.bytes, sha256: row.sha256 })), ...sources]) {
    const value = { path: row.path, bytes: row.bytes, sha256: row.sha256 }
    if (union.has(row.path)) assert.deepEqual(union.get(row.path), value)
    else union.set(row.path, value)
  }
  for (const row of union.values()) {
    const target = path.join(directory, 'files', row.path); fs.mkdirSync(path.dirname(target), { recursive: true })
    const bytes = fs.readFileSync(path.join(f.root, row.path)); assert.equal(sha(bytes), row.sha256); assert.equal(bytes.length, row.bytes)
    fs.writeFileSync(target, bytes, { flag: 'wx', mode: 0o600 })
  }
  const manifestPath = path.join(directory, 'manifest.json'); fs.writeFileSync(manifestPath, jsonBytes(manifest), { flag: 'wx', mode: 0o600 })
  const packetRef = { packet_id: id, manifest_ref: fileRef(manifestPath) }
  const packet = verifyPacket(f, packetRef, null, { permissionControl: true })
  ctx.artifact('golden-control.json', { purpose: 'Independent original producer/permission fixture; NOT P0 API or identity attestation',
    owner_is_synthetic: true, P0_identity_not_attested: true, real_subject: f.subject,
    originalProducer: produced, packetRef, members: packet.members })
  return { f, packet }
}

handlers.set('P0-G-RAW-PRODUCER', async (ctx, t) => {
  const f = await ctx.fixture(t)
  assert.ok(f.forbidden.every(file => !fs.existsSync(file)))
  assert.equal(fs.existsSync(f.base), false)
  const result = requireSuccess(await ctx.call(f, { operation: 'golden-produce' }))
  assert.equal(result.checked.ok, true); assert.equal(result.rechecked.ok, true)
  const required = result.brief.required_inputs
  assert.ok(required.length > 0); assert.equal(new Set(required.map(row => row.role)).size, required.length)
  for (const row of required) {
    const bytes = fs.readFileSync(path.join(f.root, row.path)); assert.equal(bytes.length, row.bytes); assert.equal(sha(bytes), row.sha256)
  }
  assert.equal(fs.existsSync(f.base), false, 'raw golden does not reserve or call missing P0 APIs')
  assert.equal(fs.existsSync(path.join(f.root, f.ep, 'cowork/staged/research-pack.md')), false)
  ctx.artifact('raw-producer-result.json', result)
})

handlers.set('P0-G-PERMISSION', async (ctx, t) => {
  const { f, packet } = await goldenPacket(ctx, t)
  const returnDir = ctx.createReturnDir(f, 'permission-golden')
  const child = await ctx.provider(f, packet, returnDir)
  assert.ok(child.events.findIndex(row => row.event === 'P3_READ_DENIED') < child.events.findIndex(row => row.event === 'MEMBER_READ'))
  assert.equal(fs.existsSync(f.base), false, 'permission golden is independent of W begin/P prepare')
})

handlers.set('P0-NORMAL-OS-CHAIN', async (ctx, t) => {
  const f = await ctx.fixture(t)
  const a = await ctx.call(f, { operation: 'controlled-prepare', request: f.request })
  const chain = requireSuccess(a); f.writerRef = chain.writer_ref
  bindPreparationOracle(ctx, f, a.process)
  f.initialActive = fs.readFileSync(path.join(f.base, 'active.json'))
  assert.equal(chain.reservation.status, 'WRITER_RESERVED'); assert.equal(chain.frozen.status, 'NATIVE_RESEARCH_SOURCE_FROZEN')
  Object.assign(f, { phaseRef: chain.made.phase_ref, packetRef: chain.made.packet_ref })
  f.packet = verifyPacket(f, f.packetRef, f.phaseRef)
  const writes = a.process.events
  const beginReturn = writes.findIndex(row => row.event === 'API_RETURN' && row.name === 'beginNativeResearchPreparation')
  const firstProducer = writes.findIndex(row => ['IO_WRITE_CHUNK', 'IO_WRITE'].includes(row.event) && ['RESEARCH_BRIEF', 'METHOD_SNAPSHOT', 'SOURCE_FREEZE'].includes(row.role))
  assert.ok(beginReturn >= 0 && firstProducer > beginReturn)
  assert.ok(writes.slice(0, beginReturn).some(row => row.event === 'IO_BOUNDARY' && row.role === 'INTENT' && row.point === 'PRODUCT-READBACK'))
  assert.ok(writes.filter(row => row.event === 'API_CALL_KIND' && ['beginNativeResearchPreparation', 'readNativePhasePacket'].includes(row.name)).every(row => !row.thenable))
  const returnDir = ctx.createReturnDir(f, 'normal'); const provider = await ctx.provider(f, f.packet, returnDir)
  const b = await ctx.call(f, { operation: 'grant-start', writerRef: f.writerRef, packetRef: f.packetRef, providerRef: syntheticProvider(ctx.id) })
  const value = requireSuccess(b); assert.equal(value.grant.status, 'WRITER_GRANTED'); assert.equal(value.start.status, 'WRITER_STARTED')
  assert.notEqual(a.process.pid, b.process.pid); assert.notEqual(a.process.identity.start_ticks + ':' + a.process.pid, b.process.identity.start_ticks + ':' + b.process.pid)
  await readState(ctx, f, 'STARTED'); verifyHistory(f, ['PREPARING', 'SOURCE_FROZEN', 'GRANTED', 'STARTED'])
  assert.ok(provider.closed.utc <= b.process.started_utc, 'full permission receipt precedes OS B grant/start')
  assert.equal(fs.existsSync(path.join(f.root, f.ep, 'cowork/staged/research-pack.md')), false)
  ctx.artifact('normal-chain.json', { chain, grant_start: value, identities: [a.process.identity, b.process.identity],
    provider_invocation_claim: 'independent permission control only; STARTED has no provider callback' })
})

handlers.set('P0-PUBLIC-CLOSED', async (ctx, t) => {
  const f = await ready(ctx, t)
  for (const [operation, args] of [['prepare', prepareArgs(f)], ['read-phase', readArgs(f)], ['grant', grantArgs(f)]]) {
    const legal = await ctx.call(f, { operation, args }); requireSuccess(legal)
    const stable = stateSnapshot(f)
    const inherited = await ctx.call(f, { operation, args, invalid: 'prototype' }); requireSuccess(inherited)
    const inheritedWire = inherited.process.events.findLast(row => row.event === 'INPUT_WIRE_OBSERVATION')
    assert.equal(inheritedWire.own_inherited, false); assert.equal(inheritedWire.inherited_present, true)
    noEffects(f, stable)
    for (const invalid of ['unknown', 'hidden', 'symbol', 'getter', 'wrong-type', 'nested', 'nativeMechanics', 'preparationHandle', 'sourceEffect', 'checker', 'producer']) await ctx.subcase(operation + '-' + invalid, async () => {
      const before = stateSnapshot(f); const bad = await ctx.call(f, { operation, args, invalid })
      requireTyped(bad); noEffects(f, before)
      const observed = bad.process.events.findLast(row => row.event === 'INPUT_CALLBACK_OBSERVATION')
      assert.deepEqual({ getter: observed.getter_calls, callback: observed.callback_calls }, { getter: 0, callback: 0 })
    })
  }
  f.providerRef = syntheticProvider(ctx.id); await start(ctx, f)
  const stable = stateSnapshot(f)
  requireSuccess(await ctx.call(f, { operation: 'start', args: startArgs(f), invalid: 'prototype' })); noEffects(f, stable)
  for (const invalid of ['unknown', 'hidden', 'symbol', 'getter', 'nested', 'sourceEffect']) await ctx.subcase('start-' + invalid, async () => {
    const before = stateSnapshot(f); requireTyped(await ctx.call(f, { operation: 'start', args: startArgs(f), invalid })); noEffects(f, before)
  })
  await ctx.subcase('actual-duplicate-escaped-raw-JSON', async () => {
    const g = await reserved(ctx, t)
    const child = await barrier(ctx, g, 'controlled-prepare', null,
      { role: 'CONTROL', point: 'MATERIALIZE_RETURN' }, { rebindManifestForRead: true })
    const made = child.events.findLast(row => row.event === 'API_RETURN' && row.name === 'materializeNativeResearchPreparation').value
    const file = made.packet_ref.manifest_ref.path; const original = fs.readFileSync(file)
    const changed = original.toString().replace('"phase": "research"', '"phase": "research", "pha\\u0073e": "research"')
    assert.notEqual(changed, original.toString()); ctx.bytes('duplicate-manifest-original.bin', original)
    fs.writeFileSync(file, changed); const injected = fs.readFileSync(file); child.send()
    const result = await child.finish(); requireTyped(result)
    const rejectedAtReader = child.events.find(row => row.event === 'API_THROW' && row.name === 'readNativePhasePacket')
    assert.ok(rejectedAtReader, 'duplicate must fail at actual public reader, not only a later freeze ref mismatch')
    assert.deepEqual(fs.readFileSync(file), injected)
    assert.equal(child.events.some(row => row.event === 'API_ENTER' && row.name === 'freezeNativeResearchPacket'), false)
  })
})

handlers.set('P0-PARENT-NULL', async (ctx, t) => {
  const normal = await ready(ctx, t)
  const good = requireSuccess(await ctx.call(normal, { operation: 'read-phase', args: readArgs(normal) }), 'NATIVE_PHASE_PACKET_READ')
  assert.equal(good.manifest.parent_phase_receipt_ref, null); assert.equal(good.phase_ref.parent_phase_receipt_ref, null)
  for (const variant of ['omitted', 'wrong-parent', 'owner', 'request', 'packet', 'phase']) await ctx.subcase(variant, async () => {
    const f = await ready(ctx, t); const args = readArgs(f); args.phaseRef = structuredClone(args.phaseRef)
    if (variant === 'omitted') delete args.phaseRef.parent_phase_receipt_ref
    if (variant === 'wrong-parent') args.phaseRef.parent_phase_receipt_ref = {}
    if (variant === 'owner') args.phaseRef.owner_id = '0'.repeat(64)
    if (variant === 'request') args.phaseRef.request_sha256 = '0'.repeat(64)
    if (variant === 'packet') args.phaseRef.packet_ref.manifest_ref.sha256 = '0'.repeat(64)
    if (variant === 'phase') args.phaseRef.phase = 'writing'
    const before = stateSnapshot(f); requireTyped(await ctx.call(f, { operation: 'read-phase', args })); noEffects(f, before)
  })
  for (const key of ['parent_phase_receipt_ref', 'schema']) await ctx.subcase('manifest-' + key, async () => {
    const f = await ready(ctx, t); const value = JSON.parse(fs.readFileSync(f.packet.manifest_path)); delete value[key]
    writeJson(f.packet.manifest_path, value)
    const args = readArgs(f); args.phaseRef = structuredClone(f.phaseRef); args.phaseRef.packet_ref.manifest_ref = fileRef(f.packet.manifest_path)
    const before = stateSnapshot(f); requireTyped(await ctx.call(f, { operation: 'read-phase', args })); noEffects(f, before)
  })
})

handlers.set('P0-COMPLETE-MEMBERS', async (ctx, t) => {
  const f = await ready(ctx, t); const packet = verifyPacket(f, f.packetRef, f.phaseRef)
  const read = requireSuccess(await ctx.call(f, { operation: 'read-phase', args: readArgs(f) }), 'NATIVE_PHASE_PACKET_READ')
  assert.deepEqual(read.manifest, packet.manifest)
  await ctx.provider(f, packet, ctx.createReturnDir(f, 'full-population'))
  ctx.artifact('complete-population.json', packet.members)
  for (const kind of ['missing', 'extra', 'byte-drift']) await ctx.subcase(kind, async () => {
    const g = await ready(ctx, t); const member = g.packet.members.at(-1)
    if (kind === 'missing') fs.unlinkSync(member.copy_path)
    else if (kind === 'extra') fs.writeFileSync(path.join(g.packet.directory, 'files', 'extra-member.bin'), 'foreign')
    else fs.appendFileSync(member.copy_path, '\nforeign')
    const before = stateSnapshot(g); requireTyped(await ctx.call(g, { operation: 'read-phase', args: readArgs(g) })); noEffects(g, before)
  })
})

handlers.set('P0-RESEARCH-ABSENT', async (ctx, t) => {
  const f = await reserved(ctx, t); assert.ok(f.forbidden.every(file => !fs.existsSync(file)))
  await prepare(ctx, f)
  assert.equal(f.packet.manifest.core.writing_brief, null); assert.deepEqual(f.packet.manifest.core.research_stage, [])
  for (const relative of ['cowork/staged/research-pack.md', 'cowork/brief.writing.json', 'cowork/staged/broadcast-script.md']) assert.equal(fs.existsSync(path.join(f.root, f.ep, relative)), false)
  await readState(ctx, f, 'SOURCE_FROZEN')
})

handlers.set('P0-REAL-CHECKER', async (ctx, t) => {
  const { f } = await goldenPacket(ctx, t)
  assert.equal(requireSuccess(await ctx.call(f, { operation: 'check-original' })).ok, true)
  const briefFile = path.join(f.root, f.ep, 'cowork/brief.research.json'); const brief = JSON.parse(fs.readFileSync(briefFile))
  brief.required_inputs[0].sha256 = '0'.repeat(64); writeJson(briefFile, brief)
  const rejected = requireSuccess(await ctx.call(f, { operation: 'check-original' }))
  assert.equal(rejected.ok, false); assert.ok(rejected.errors.length > 0)
  const g = await reserved(ctx, t)
  const held = await barrier(ctx, g, 'controlled-prepare', null, { role: 'CONTROL', point: 'BEGIN_RETURN' })
  const briefExpected = await preflight(ctx, g); const source = path.join(g.root, briefExpected.required_inputs[0].path)
  fs.appendFileSync(source, '\nforeign-after-begin'); const before = inventory(g.base); held.send()
  requireTyped(await held.finish()); assert.deepEqual(inventory(g.base), before)
  assert.equal(fs.existsSync(path.join(g.base, 'intent.json')), true)
})

handlers.set('P0-WAITING-SOURCE', async (ctx, t) => {
  const f = await reserved(ctx, t); const built = await preflight(ctx, f)
  const target = built.required_inputs.find(row => row.bytes > 0)
  assert.ok(target); const missing = path.join(f.root, target.path); const old = fs.readFileSync(missing)
  ctx.bytes('missing-source-original.bin', old); fs.unlinkSync(missing)
  const before = stateSnapshot(f); const event = await ctx.call(f, { operation: 'prepare', args: prepareArgs(f) })
  const value = requireSuccess(event, 'WAITING_SOURCE'); rawResultShape(event, META.public_and_internal_abi_proposal.prepareNativePhasePacket.waiting_keys)
  assert.ok(JSON.stringify(value.issues).includes(target.path)); noEffects(f, before)
  assert.equal(fs.existsSync(path.join(f.base, 'intent.json')), false)
  const g = await reserved(ctx, t); const expected = await preflight(ctx, g)
  const held = await barrier(ctx, g, 'controlled-prepare', null, { role: 'CONTROL', point: 'BEGIN_RETURN' })
  fs.unlinkSync(path.join(g.root, expected.required_inputs[0].path)); held.send(); requireTyped(await held.finish())
  assert.equal(fs.existsSync(path.join(g.base, 'intent.json')), true)
  const after = stateSnapshot(g); requireTyped(await ctx.call(g, { operation: 'prepare', args: prepareArgs(g) })); noEffects(g, after)
})

handlers.set('P0-METHOD-FREEZE', async (ctx, t) => {
  const f = await ready(ctx, t)
  const methods = JSON.parse(fs.readFileSync(path.join(f.root, f.ep, 'cowork/method-snapshots/manifest.json')))
  assert.equal(methods.brief_sha256, sha(fs.readFileSync(path.join(f.root, f.ep, 'cowork/brief.research.json'))))
  assert.deepEqual(f.packet.manifest.core.method_inputs, methods.inputs)
  for (const row of methods.inputs) assert.deepEqual(fs.readFileSync(path.join(f.root, row.source_path)), fs.readFileSync(path.join(f.root, row.snapshot_path)))
  for (const kind of ['snapshot', 'source', 'manifest']) await ctx.subcase(kind, async () => {
    const g = await ready(ctx, t); const m = g.packet.manifest.core.method_inputs[0]; assert.ok(m)
    const file = path.join(g.root, kind === 'snapshot' ? m.snapshot_path : kind === 'source' ? m.source_path : g.packet.manifest.core.method_manifest.path)
    fs.appendFileSync(file, '\nforeign'); const bytes = fs.readFileSync(file); const before = stateSnapshot(g)
    requireTyped(await ctx.call(g, { operation: 'read-phase', args: readArgs(g) })); noEffects(g, before); assert.deepEqual(fs.readFileSync(file), bytes)
  })
})

handlers.set('P0-FRESH-ADMISSION', async (ctx, t) => {
  for (const operation of ['prepare', 'grant', 'start']) for (const kind of ['active', 'date', 'slot', 'recording', 'transaction']) await ctx.subcase(operation + '-' + kind, async () => {
    const f = await reserved(ctx, t)
    if (operation !== 'prepare') await prepare(ctx, f)
    if (operation === 'start') { await grant(ctx, f); f.providerRef = syntheticProvider(ctx.id) }
    const registry = JSON.parse(fs.readFileSync(f.registryFile))
    if (kind === 'active') {
      registry.episodes.ep59 = { ...registry.episodes[f.ep], episode: 59 }; registry.active_episode = 'ep59'; writeJson(f.registryFile, registry)
    } else if (kind === 'date') {
      registry.episodes[f.ep].air_date = '2026-09-17'; writeJson(f.registryFile, registry)
    } else if (kind === 'slot') {
      registry.episodes[f.ep].slot_type = 'fri'; registry.episodes[f.ep].weekday = 'fri'; writeJson(f.registryFile, registry)
    } else {
      const file = path.join(f.root, f.ep, 'cowork', kind === 'recording' ? 'recording-completed.json' : 'author-transaction.json')
      writeJson(file, { schema: 'LOCAL_SYNTHETIC_FOREIGN_ADMISSION_MARKER', occupied: true })
    }
    const before = stateSnapshot(f)
    const args = operation === 'prepare' ? prepareArgs(f) : operation === 'grant' ? grantArgs(f) : startArgs(f)
    requireTyped(await ctx.call(f, { operation, args })); noEffects(f, before)
  })
  await ctx.subcase('future-asof-not-manufactured', async () => {
    const f = await ctx.fixture(t); const registry = JSON.parse(fs.readFileSync(f.registryFile))
    registry.episodes[f.ep].air_date = '2026-09-23'; writeJson(f.registryFile, registry)
    f.entry.air_date = '2026-09-23'; f.request = { ...f.request, air_date: '2026-09-23', mode: 'future-prepare' }
    await reserve(ctx, f); const before = stateSnapshot(f)
    const result = requireSuccess(await ctx.call(f, { operation: 'prepare', args: prepareArgs(f) }), 'WAITING_SOURCE')
    assert.ok(result.issues.length > 0); noEffects(f, before)
    assert.equal(fs.existsSync(path.join(f.base, 'intent.json')), false)
  })
})

handlers.set('P0-TWO-OS-WINNER', async (ctx, t) => {
  for (const operation of ['prepare', 'grant', 'start']) await ctx.subcase(operation, async () => {
    const f = await reserved(ctx, t)
    if (operation !== 'prepare') await prepare(ctx, f)
    if (operation === 'start') { await grant(ctx, f); f.providerRef = syntheticProvider(ctx.id) }
    const args = operation === 'prepare' ? prepareArgs(f) : operation === 'grant' ? grantArgs(f) : startArgs(f)
    const beforeRecords = records(f).length
    const holder = await barrier(ctx, f, operation, args, { role: 'INTENT', point: 'FILE-FSYNC' })
    const lockFile = path.join(f.root, 'data/author-jobs/worker.lock'); const lock = fs.statSync(lockFile)
    const b = await ctx.call(f, { operation, args })
    requireSuccess(b)
    assert.ok(['AUTHOR_WORKER_BUSY', 'WRITER_BUSY', 'NATIVE_PHASE_BUSY'].includes(b.value.status), 'contender must actually meet held lock')
    assert.equal(holder.closed, undefined); assert.notEqual(holder.pid, b.process.pid)
    assert.deepEqual({ dev: fs.statSync(lockFile).dev, ino: fs.statSync(lockFile).ino }, { dev: lock.dev, ino: lock.ino })
    holder.send(); const won = requireSuccess(await holder.finish())
    assert.equal(records(f).length, beforeRecords + 1)
    if (operation === 'prepare') {
      f.phaseRef = won.phase_ref; f.packetRef = won.packet_ref; f.packet = verifyPacket(f, f.packetRef, f.phaseRef)
    }
    const stable = stateSnapshot(f); const replay = requireSuccess(await ctx.call(f, { operation, args }))
    if (operation === 'prepare') assert.deepEqual(replay.packet_ref, f.packetRef)
    else assert.equal(replay.status, 'WRITER_REUSED')
    noEffects(f, stable)
    ctx.artifact('contenders-' + operation + '.json', { actual_holder: holder.identity, actual_contender: b.process.identity,
      lock: { dev: lock.dev, ino: lock.ino }, winner: won, loser: b.value, replay })
  })
})

handlers.set('P0-PERMIT', async (ctx, t) => {
  for (const variant of ['forged', 'clone', 'permit', 'expired', 'generation', 'crossroot', 'freeze-reuse']) await ctx.subcase(variant, async () => {
    const f = await reserved(ctx, t); const foreign = variant === 'crossroot' ? await ctx.fixture(t) : null
    const result = await ctx.call(f, { operation: 'permit', variant, writerRef: f.writerRef, foreignRoot: foreign?.root })
    requireTyped(result, 'NATIVE_WRITER_PREPARATION_INVALID')
    const observed = result.process.events.find(row => row.event === 'PREPARATION_HANDLE_OBSERVED')
    if (observed) { assert.equal(observed.shape.frozen, true); assert.deepEqual(observed.shape.properties, []) }
    const failedCall = result.process.events.findIndex(row => row.event === 'API_ENTER' && row.name.startsWith('materialize-'))
    assert.ok(failedCall >= 0); assert.deepEqual(nextMutation(result.process.events, failedCall + 1), [])
    const after = result.process.events.findLast(row => row.event === 'OWN_FDS_AFTER')
    assert.deepEqual(after.rows, after.before)
    if (!['forged', 'freeze-reuse'].includes(variant)) assert.equal(fs.existsSync(path.join(f.base, 'intent.json')), true)
  })
  await ctx.subcase('actual-cross-process-identity', async () => {
    const f = await reserved(ctx, t)
    const a = await ctx.call(f, { operation: 'permit', variant: 'begin-release', writerRef: f.writerRef })
    const value = requireSuccess(a); exact(value.transported_handle, [])
    const before = stateSnapshot(f)
    const b = await ctx.call(f, { operation: 'foreign-handle', transportedHandle: value.transported_handle })
    requireTyped(b, 'NATIVE_WRITER_PREPARATION_INVALID'); noEffects(f, before)
    assert.notEqual(a.process.pid, b.process.pid)
    ctx.artifact('cross-process-handle.json', { sender: a.process.identity, receiver: b.process.identity, value })
  })
  await ctx.subcase('public-P-rejects-a-real-private-handle', async () => {
    const f = await reserved(ctx, t)
    const event = await ctx.call(f, { operation: 'permit', variant: 'public-handle', writerRef: f.writerRef })
    requireTyped(event, /^NATIVE_PHASE_/u)
    const attempt = event.process.events.findIndex(row => row.event === 'API_ENTER' && row.name === 'public-P-with-private-handle')
    assert.ok(attempt >= 0); assert.deepEqual(nextMutation(event.process.events, attempt + 1), [])
  })
})

handlers.set('P0-EXACT-NOOP', async (ctx, t) => {
  const f = await ready(ctx, t); await grant(ctx, f); await start(ctx, f)
  const before = stateSnapshot(f)
  const p = requireSuccess(await ctx.call(f, { operation: 'prepare', args: prepareArgs(f) }), 'NATIVE_RESEARCH_PACKET_READY')
  assert.deepEqual(p.packet_ref, f.packetRef); assert.equal(p.observed_at, f.prepared.observed_at)
  assert.equal(requireSuccess(await grant(ctx, f)).status, 'WRITER_REUSED')
  assert.equal(requireSuccess(await start(ctx, f)).status, 'WRITER_REUSED'); noEffects(f, before)
  const state = await readState(ctx, f, 'STARTED'); assert.deepEqual(state.provider_ref, f.providerRef)
  ctx.artifact('noop-identity.json', { packet_ref: p.packet_ref, observed_at: p.observed_at, provider_ref: state.provider_ref,
    actual_journal: contentInventory(f.base), note: 'STARTED does not invoke a provider callback' })
  const g = await reserved(ctx, t)
  const held = await barrier(ctx, g, 'controlled-prepare', null, { role: 'INTENT', point: 'BEFORE-UNLINK' })
  const saved = records(g); assert.equal(saved.at(-1).value.state, 'SOURCE_FROZEN')
  const packetRef = saved.at(-1).value.packet_ref; const packet = verifyPacket(g, packetRef, saved.at(-1).value.phase_ref)
  const contents = { packet: contentInventory(g.outputRoot), records: saved.map(row => row.ref) }
  await held.kill()
  const recoveryEvent = await ctx.call(g, { operation: 'controlled-prepare', writerRef: g.writerRef, recoveryOnly: true })
  const recovery = requireSuccess(recoveryEvent); noReconstruction(recoveryEvent.process)
  assert.deepEqual(recovery.made.packet_ref, packetRef)
  assert.deepEqual(contentInventory(g.outputRoot), contents.packet); assert.deepEqual(records(g).map(row => row.ref), contents.records)
  assert.equal(fs.existsSync(path.join(g.base, 'intent.json')), false)
  assert.deepEqual(fs.readFileSync(packet.manifest_path), jsonBytes(packet.manifest))
})

handlers.set('P0-CONFLICT', async (ctx, t) => {
  for (const state of ['SOURCE_FROZEN', 'GRANTED', 'STARTED']) for (const variant of ['packet', 'outputRoot', 'run', 'request-body']) await ctx.subcase(state + '-' + variant, async () => {
    const f = await ready(ctx, t)
    if (state !== 'SOURCE_FROZEN') await grant(ctx, f)
    if (state === 'STARTED') await start(ctx, f)
    const before = stateSnapshot(f); let operation, args
    if (variant === 'packet') {
      operation = 'grant'; args = grantArgs(f); args.packetRef = structuredClone(f.packetRef); args.packetRef.packet_id = '0'.repeat(64)
    } else if (variant === 'outputRoot') {
      operation = 'prepare'; args = prepareArgs(f); args.outputRoot = fs.mkdtempSync(path.join(path.dirname(f.outputRoot), 'podcast-p0-conflict-'))
      f.returnDirs ??= []; f.returnDirs.push(args.outputRoot)
    } else if (variant === 'run') {
      if (state !== 'STARTED') { await grant(ctx, f); await start(ctx, f) }
      operation = 'start'; args = { ...startArgs(f), providerRef: syntheticProvider('OTHER_RUN') }
    } else { operation = 'request'; args = { podcastDir: f.root, request: { ...f.request, mode: 'future-prepare' } } }
    const actualBefore = variant === 'run' && state !== 'STARTED' ? stateSnapshot(f) : before
    requireTyped(await ctx.call(f, { operation, args })); noEffects(f, actualBefore)
    assert.deepEqual(fs.readFileSync(path.join(f.base, 'active.json')), f.initialActive)
  })
})

handlers.set('P0-HISTORY-V3-V4', async (ctx, t) => {
  const old = await reserved(ctx, t); const preparing = await readState(ctx, old, 'PREPARING')
  exact(preparing, META.closed_schemas_proposal.v3_read.exact_keys)
  requireSuccess(await ctx.call(old, { operation: 'cancel', args: { podcastDir: old.root, writerRef: old.writerRef, cancel: cancelValue('legacy') } }), 'WRITER_CANCELLED')
  const terminal = await readState(ctx, old, 'CANCELLED'); exact(terminal, META.closed_schemas_proposal.v3_read.exact_keys)
  const oldBytes = contentInventory(old.base)
  const f = await ready(ctx, t); verifyHistory(f, ['PREPARING', 'SOURCE_FROZEN'])
  await readState(ctx, f, 'SOURCE_FROZEN'); await grant(ctx, f); await readState(ctx, f, 'GRANTED')
  await start(ctx, f); await readState(ctx, f, 'STARTED'); verifyHistory(f, ['PREPARING', 'SOURCE_FROZEN', 'GRANTED', 'STARTED'])
  assert.deepEqual(contentInventory(old.base), oldBytes)
  for (const kind of ['gap', 'extra', 'tamper']) await ctx.subcase(kind, async () => {
    const g = await ready(ctx, t); await grant(ctx, g); const rows = records(g)
    if (kind === 'gap') fs.unlinkSync(rows[1].file)
    if (kind === 'extra') fs.writeFileSync(path.join(path.dirname(rows.at(-1).file), 'foreign.json'), '{}\n')
    if (kind === 'tamper') { const record = rows.at(-1).value; record.sequence += 1; writeJson(rows.at(-1).file, record) }
    const before = stateSnapshot(g)
    requireTyped(await ctx.call(g, { operation: 'read-writer', args: { podcastDir: g.root, writerRef: g.writerRef } }), 'NATIVE_WRITER_OWNERSHIP_UNKNOWN')
    noEffects(g, before)
  })
})

handlers.set('P0-PRESTART-CANCEL', async (ctx, t) => {
  for (const state of ['PREPARING', 'SOURCE_FROZEN', 'GRANTED']) await ctx.subcase(state, async () => {
    const f = await reserved(ctx, t)
    if (state !== 'PREPARING') await prepare(ctx, f)
    if (state === 'GRANTED') await grant(ctx, f)
    const held = await barrier(ctx, f, 'cancel', { podcastDir: f.root, writerRef: f.writerRef, cancel: cancelValue('prestart') }, { role: 'ACTIVE', point: 'BEFORE-UNLINK' })
    assert.equal(records(f).at(-1).value.state, 'CANCELLED')
    assert.ok(held.events.some(row => row.event === 'IO_READ' && row.role === 'RECORD'))
    assert.equal(fs.existsSync(path.join(f.base, 'active.json')), true)
    held.send(); requireSuccess(await held.finish(), 'WRITER_CANCELLED')
    assert.equal(fs.existsSync(path.join(f.base, 'active.json')), false)
    const cancelled = await readState(ctx, f, 'CANCELLED')
    exact(cancelled, META.closed_schemas_proposal[state === 'PREPARING' ? 'v3_read' : 'v4_read'].exact_keys)
    const historical = contentInventory(path.join(f.base, 'requests', f.request.request_id))
    const newer = { ...f.request, request_id: newRequestId() }; assert.notEqual(newer.request_id, f.request.request_id)
    const fresh = requireSuccess(await ctx.call(f, { operation: 'request', args: { podcastDir: f.root, request: newer } }), 'WRITER_RESERVED')
    const before = stateSnapshot(f)
    const noop = requireSuccess(await ctx.call(f, { operation: 'cancel', args: { podcastDir: f.root, writerRef: f.writerRef, cancel: cancelValue('prestart') } }), 'WRITER_REUSED')
    assert.deepEqual(noop.writer_ref, f.writerRef); noEffects(f, before)
    assert.deepEqual(contentInventory(path.join(f.base, 'requests', f.request.request_id)), historical)
    const active = JSON.parse(fs.readFileSync(path.join(f.base, 'active.json'))); assert.equal(active.owner_id, fresh.writer_ref.owner_id)
  })
})

handlers.set('P0-STARTED-NO-CANCEL', async (ctx, t) => {
  const f = await ready(ctx, t); await grant(ctx, f); await start(ctx, f)
  const before = stateSnapshot(f)
  requireTyped(await ctx.call(f, { operation: 'cancel', args: { podcastDir: f.root, writerRef: f.writerRef, cancel: cancelValue('provider stopped/PID old') } }), 'NATIVE_WRITER_OWNERSHIP_UNKNOWN')
  noEffects(f, before)
  const competing = requireSuccess(await ctx.call(f, { operation: 'request', args: { podcastDir: f.root,
    request: { ...f.request, request_id: newRequestId() } } }), 'WRITER_BUSY')
  assert.equal(competing.model_counter, 0); noEffects(f, before)
  const child = await ctx.worker(f, { operation: 'read-writer', args: { podcastDir: f.root, writerRef: f.writerRef }, barrier: { role: 'RECORD', point: 'PRODUCT-READBACK' } })
  const hit = await child.event(row => row.event === 'BARRIER')
  if (!hit) { requireSuccess(await child.finish()); throw new HarnessError('STARTED controller-crash reader boundary not observable') }
  await child.kill(); noEffects(f, before)
  requireTyped(await ctx.call(f, { operation: 'cancel', args: { podcastDir: f.root, writerRef: f.writerRef, cancel: cancelValue('after actual controller kill') } }), 'NATIVE_WRITER_OWNERSHIP_UNKNOWN')
  noEffects(f, before)
})

function foreignFile(f, kind, source) {
  if (kind === 'binding') return path.join(f.root, 'web-normal-authority-binding.json')
  if (kind === 'anchor') return path.join(f.authority, 'authority.json')
  if (kind === 'active') return path.join(f.base, 'active.json')
  if (kind === 'intent') return path.join(f.base, 'intent.json')
  if (kind === 'event') return records(f)[0].value.event_ref.path
  if (kind === 'source' || kind === 'source-inode' || kind === 'fifo') return source
  if (kind === 'packet') return f.packet.members[0].copy_path
  if (kind === 'manifest') return f.packet.manifest_path
  throw new HarnessError('unknown declared foreign target: ' + kind)
}
function inject(ctx, f, kind, source, label) {
  const target = foreignFile(f, kind, source); const before = fileRef(target); const bytes = fs.readFileSync(target)
  ctx.bytes('foreign/' + label + '.before.bin', bytes)
  let backup, originalIdentity, retainedIdentity, namespaceBefore, namespaceAfter, retention
  const identity = stat => ({ dev: stat.dev, ino: stat.ino, mode: stat.mode, nlink: stat.nlink,
    regular: stat.isFile(), fifo: stat.isFIFO(), bytes: stat.size })
  const otherEntries = () => inventory(path.dirname(target)).filter(row => row.path !== '.' && row.path !== path.basename(target))
  if (kind === 'source-inode' || kind === 'fifo') {
    const original = fs.lstatSync(target)
    assert.equal(original.isFile(), true); assert.equal(original.nlink, 1)
    originalIdentity = identity(original); namespaceBefore = otherEntries()
    retention = fs.mkdtempSync(path.join(path.dirname(f.workspace), 'podcast-p0-retention-'))
    f.retentionDirs ??= []; f.retentionDirs.push(retention)
    fs.chmodSync(retention, 0o700)
    assert.equal(fs.realpathSync(retention), retention)
    assert.ok(!retention.startsWith(f.workspace + path.sep), 'retention must be outside the complete source workspace namespace')
    assert.equal(fs.statSync(retention).dev, original.dev, 'original inode retained by same-filesystem rename')
    backup = path.join(retention, 'original.bin'); fs.renameSync(target, backup)
    retainedIdentity = identity(fs.lstatSync(backup))
    assert.equal(retainedIdentity.dev, originalIdentity.dev); assert.equal(retainedIdentity.ino, originalIdentity.ino)
    assert.deepEqual(fs.readFileSync(backup), bytes)
    if (kind === 'source-inode') {
      fs.writeFileSync(target, bytes, { flag: 'wx', mode: original.mode & 0o777 })
      fs.chmodSync(target, original.mode & 0o777)
    }
  }
  if (kind === 'fifo') {
    const value = spawnSync('/usr/bin/mkfifo', [target], { encoding: 'utf8', timeout: 5000, killSignal: 'SIGKILL' })
    ctx.artifact('foreign/' + label + '.mkfifo.json', { argv: ['/usr/bin/mkfifo', target], pid: value.pid, status: value.status,
      signal: value.signal, stdout: value.stdout, stderr: value.stderr, error: value.error?.message })
    if (value.error || value.status !== 0) throw new HarnessError('owned FIFO setup failed')
  } else if (kind !== 'source-inode') fs.appendFileSync(target, '\nP0_FOREIGN_' + label)
  const stat = fs.lstatSync(target)
  if (backup) {
    assert.equal(stat.dev, originalIdentity.dev); assert.notEqual(stat.ino, originalIdentity.ino)
    assert.equal(stat.nlink, 1)
    if (kind === 'source-inode') {
      assert.equal(stat.isFile(), true); assert.equal(stat.mode, originalIdentity.mode); assert.deepEqual(fs.readFileSync(target), bytes)
    } else assert.equal(stat.isFIFO(), true)
    namespaceAfter = otherEntries(); assert.deepEqual(namespaceAfter, namespaceBefore, 'all non-target namespace entries unchanged; no backup leaf pollution')
  }
  const after = stat.isFile() ? fileRef(target) : { path: target, type: stat.isFIFO() ? 'fifo' : 'special', dev: stat.dev, ino: stat.ino }
  ctx.artifact('foreign/' + label + '.json', { kind, target, before, after, backup, retention,
    original_identity: originalIdentity, retained_identity: retainedIdentity, replacement_identity: identity(stat),
    non_target_namespace_before: namespaceBefore, non_target_namespace_after: namespaceAfter })
  return { target, after, bytes: stat.isFile() ? fs.readFileSync(target) : null }
}
function foreignPreserved(value) {
  if (value.bytes) assert.deepEqual(fs.readFileSync(value.target), value.bytes)
  else { const s = fs.lstatSync(value.target); assert.equal(s.ino, value.after.ino); assert.equal(s.dev, value.after.dev); assert.equal(s.isFIFO(), true) }
}

handlers.set('P0-FOREIGN-DRIFT', async (ctx, t) => {
  const leaves = [
    { role: 'CONTROL', point: 'BEGIN_RETURN' }, { role: 'RESEARCH_BRIEF', point: 'DIR-FSYNC' },
    { role: 'METHOD_DIRECTORY', point: 'DIR-FSYNC' }, { role: 'METHOD_SNAPSHOT', point: 'DIR-FSYNC' },
    { role: 'METHOD_MANIFEST', point: 'DIR-FSYNC' }, { role: 'SOURCE_FREEZE', point: 'DIR-FSYNC' },
    { role: 'PACKET_MEMBER', point: 'DIR-FSYNC' }, { role: 'PACKET_MANIFEST', point: 'DIR-FSYNC' },
  ]
  for (const [leafIndex, leaf] of leaves.entries()) for (const kind of ['binding', 'anchor', 'active', 'intent', 'event', 'source', 'source-inode', 'fifo']) await ctx.subcase('leaf-' + leafIndex + '-' + kind, async () => {
    const f = await reserved(ctx, t); const built = await preflight(ctx, f)
    const source = path.join(f.root, built.required_inputs[0].path)
    const child = await barrier(ctx, f, 'controlled-prepare', null, leaf)
    const foreign = inject(ctx, f, kind, source, leafIndex + '-' + kind)
    const count = child.events.length; child.send(); const result = await child.finish()
    requireTyped(result); foreignPreserved(foreign)
    assert.deepEqual(nextMutation(child.events, count), [], 'next actual effect after drift must stop')
    assert.equal(fs.existsSync(path.join(f.base, 'intent.json')), true)
  })
  for (const operation of ['grant', 'start']) for (const kind of ['packet', 'manifest', 'source-inode']) await ctx.subcase(operation + '-' + kind, async () => {
    const f = await ready(ctx, t); if (operation === 'start') { await grant(ctx, f); f.providerRef = syntheticProvider(ctx.id) }
    const args = operation === 'grant' ? grantArgs(f) : startArgs(f)
    const child = await barrier(ctx, f, operation, args, { role: 'INTENT', point: 'DIR-FSYNC' })
    const source = path.join(f.root, sourceMember(f).path); const foreign = inject(ctx, f, kind, source, operation + '-' + kind)
    const count = child.events.length; child.send(); requireTyped(await child.finish()); foreignPreserved(foreign)
    assert.deepEqual(nextMutation(child.events, count), [])
  })
  // Ancestor replacement is a real inode/namespace change, not a wrong ref.
  await ctx.subcase('real-source-ancestor-swap', async () => {
    const f = await reserved(ctx, t); const built = await preflight(ctx, f)
    const parent = path.dirname(path.join(f.root, built.required_inputs.find(row => row.path.includes('/')).path))
    const child = await barrier(ctx, f, 'controlled-prepare', null, { role: 'CONTROL', point: 'BEGIN_RETURN' })
    const old = parent + '.p0-original'; fs.renameSync(parent, old); fs.mkdirSync(parent)
    fs.writeFileSync(path.join(parent, 'FOREIGN'), 'P0_FOREIGN_ANCESTOR')
    const injected = inventory(parent); const count = child.events.length; child.send()
    requireTyped(await child.finish()); assert.deepEqual(inventory(parent), injected)
    assert.deepEqual(nextMutation(child.events, count), [])
  })
})

function noReconstruction(child) {
  const writes = child.events.filter(row => ['IO_WRITE_CALL', 'IO_WRITE_CHUNK', 'IO_WRITE', 'IO_COPY', 'IO_MKDIR'].includes(row.event) ||
    row.event === 'IO_BOUNDARY' && ['BEFORE-WRITE', 'BEFORE-COPY', 'BEFORE-RENAME'].includes(row.point))
  assert.deepEqual(writes, [], 'recovery cannot reconstruct producer/member/state effects')
}
handlers.set('P0-CRASH-PREPARE', async (ctx, t) => {
  const points = [
    { role: 'INTENT', point: 'FILE-FSYNC' }, { role: 'INTENT', point: 'DIR-FSYNC' },
    { role: 'INTENT', point: 'PRODUCT-READBACK' }, { role: 'CONTROL', point: 'BEGIN_RETURN' },
    ...['RESEARCH_BRIEF', 'METHOD_SNAPSHOT', 'METHOD_MANIFEST', 'SOURCE_FREEZE', 'PACKET_MEMBER', 'PACKET_MANIFEST']
      .flatMap(role => ['FILE-FSYNC', 'DIR-FSYNC'].map(point => ({ role, point }))),
    { role: 'CONTROL', point: 'MATERIALIZE_RETURN' },
    { role: 'RECORD', point: 'DIR-FSYNC' }, { role: 'INTENT', point: 'BEFORE-UNLINK' },
  ]
  for (const [index, point] of points.entries()) await ctx.subcase('prepare-crash-' + index, async () => {
    const f = await reserved(ctx, t)
    const child = await barrier(ctx, f, 'controlled-prepare', null, point)
    const beforeKill = stateSnapshot(f); await child.kill()
    assert.deepEqual(stateSnapshot(f), beforeKill, 'the actual killed process must not finish effects')
    const beforeRows = records(f)
    let completeBefore = false
    if (beforeRows.at(-1).value.state === 'SOURCE_FROZEN') {
      try { verifyHistory(f, ['PREPARING', 'SOURCE_FROZEN']); verifyPacket(f, beforeRows.at(-1).value.packet_ref, beforeRows.at(-1).value.phase_ref); completeBefore = true } catch {}
    }
    const before = stateSnapshot(f)
    const retry = await ctx.call(f, { operation: completeBefore ? 'controlled-prepare' : 'prepare',
      writerRef: f.writerRef, args: prepareArgs(f), recoveryOnly: completeBefore })
    if (completeBefore) {
      const recovered = requireSuccess(retry)
      assert.deepEqual(records(f).map(row => row.ref), beforeRows.map(row => row.ref))
      assert.deepEqual(inventory(f.outputRoot), before.output); noReconstruction(retry.process)
      assert.equal(recovered.frozen.status, 'NATIVE_RESEARCH_SOURCE_FROZEN')
      assert.equal(fs.existsSync(path.join(f.base, 'intent.json')), false, 'complete after-state must retire its original own marker')
    } else {
      requireTyped(retry, 'NATIVE_WRITER_OWNERSHIP_UNKNOWN'); noEffects(f, before)
    }
    // Every partial remains blocked for a new normal preparation handle too.
    if (!completeBefore) {
      const againBefore = stateSnapshot(f)
      const normal = await ctx.call(f, { operation: 'begin-only', writerRef: f.writerRef })
      requireTyped(normal, 'NATIVE_WRITER_OWNERSHIP_UNKNOWN'); noEffects(f, againBefore); noReconstruction(normal.process)
    }
    ctx.artifact('crashes/prepare-' + index + '.json', { point, actual_killed_pid: child.pid, kill_receipt: child.closed,
      complete_before_retry: completeBefore, beforeKill, result: retry.value ?? retry.error })
  })
})

handlers.set('P0-CRASH-TRANSITIONS', async (ctx, t) => {
  for (const operation of ['grant', 'start', 'cancel']) {
    const points = ['INTENT', 'EVENT', 'RECORD'].flatMap(role => ['FILE-FSYNC', 'DIR-FSYNC'].map(point => ({ role, point })))
    points.push({ role: 'INTENT', point: 'BEFORE-UNLINK' }, { role: 'INTENT', point: 'AFTER-UNLINK' })
    if (operation === 'cancel') points.push({ role: 'ACTIVE', point: 'BEFORE-UNLINK' }, { role: 'ACTIVE', point: 'AFTER-UNLINK' }, { role: 'ACTIVE', point: 'UNLINK-DIR-FSYNC' })
    for (const [index, point] of points.entries()) await ctx.subcase(operation + '-' + index, async () => {
      const f = await ready(ctx, t)
      if (operation === 'start') { await grant(ctx, f); f.providerRef = syntheticProvider(ctx.id) }
      const args = operation === 'grant' ? grantArgs(f) : operation === 'start' ? startArgs(f) :
        { podcastDir: f.root, writerRef: f.writerRef, cancel: cancelValue('crash-transition') }
      const child = await barrier(ctx, f, operation, args, point)
      await child.kill(); const before = stateSnapshot(f); const beforeRecords = records(f).map(row => row.ref)
      const replay = await ctx.call(f, { operation, args })
      if (replay.error) { requireTyped(replay, 'NATIVE_WRITER_OWNERSHIP_UNKNOWN'); noEffects(f, before) }
      else {
        const value = requireSuccess(replay, operation === 'cancel' ? ['WRITER_REUSED', 'WRITER_CANCELLED'] : ['WRITER_REUSED', operation === 'grant' ? 'WRITER_GRANTED' : 'WRITER_STARTED'])
        assert.deepEqual(records(f).map(row => row.ref), beforeRecords, 'completed retry cannot append an operation')
        assert.deepEqual(inventory(f.outputRoot), before.output); noReconstruction(replay.process)
        const target = operation === 'grant' ? 'GRANTED' : operation === 'start' ? 'STARTED' : 'CANCELLED'
        assert.equal(records(f).at(-1).value.state, target)
        if (target !== 'CANCELLED') verifyHistory(f, target === 'STARTED' ? ['PREPARING', 'SOURCE_FROZEN', 'GRANTED', 'STARTED'] : ['PREPARING', 'SOURCE_FROZEN', 'GRANTED'])
        assert.ok(value.writer_ref)
      }
      ctx.artifact('crashes/' + operation + '-' + index + '.json', { point, actual_pid: child.pid, identity: child.identity,
        kill_receipt: child.closed, before_records: beforeRecords, replay: replay.value ?? replay.error })
    })
  }
})

handlers.set('P0-RETURN-DIR', async (ctx, t) => {
  const { f, packet } = await goldenPacket(ctx, t)
  const valid = ctx.createReturnDir(f, 'valid-return'); await ctx.provider(f, packet, valid)
  for (const kind of ['alias', 'missing', 'foreign', 'fifo']) await ctx.subcase(kind, async () => {
    const dir = ctx.createReturnDir(f, 'return-' + kind); let target = dir
    if (kind === 'alias') { target = dir + '-link'; fs.symlinkSync(dir, target); f.returnDirs.push(target) }
    if (kind === 'missing') fs.rmdirSync(dir)
    if (kind === 'foreign') { fs.rmdirSync(dir); fs.mkdirSync(dir) }
    if (kind === 'fifo') {
      fs.rmdirSync(dir)
      const result = spawnSync('/usr/bin/mkfifo', [dir], { timeout: 5000, killSignal: 'SIGKILL', encoding: 'utf8' })
      ctx.artifact('return-fifo-command.json', { argv: ['/usr/bin/mkfifo', dir], pid: result.pid, status: result.status, stdout: result.stdout, stderr: result.stderr })
      if (result.error || result.status !== 0) throw new HarnessError('return FIFO creation failed')
    }
    const count = ctx.children.size
    await assert.rejects(() => ctx.provider(f, packet, target))
    assert.equal(ctx.children.size, count, 'invalid return root rejected before any child spawn')
    ctx.artifact('return-' + kind + '.json', { target, observed_before_spawn: inventory(target), spawned_children_before: count, spawned_children_after: ctx.children.size })
  })
})

handlers.set('P0-OUTSIDE-ROOTS', async (ctx, t) => {
  for (const kind of ['P3', 'repo', 'authority', 'alias', 'escape']) await ctx.subcase(kind, async () => {
    const f = await reserved(ctx, t); let outputRoot
    if (kind === 'P3') outputRoot = f.root
    if (kind === 'repo') outputRoot = f.repo
    if (kind === 'authority') outputRoot = f.authority
    if (kind === 'alias') { outputRoot = f.outputRoot + '-alias'; fs.symlinkSync(f.outputRoot, outputRoot); f.returnDirs = [outputRoot] }
    if (kind === 'escape') outputRoot = path.join(f.outputRoot, '..', path.basename(f.root)) + '/../' + path.basename(f.root)
    const before = stateSnapshot(f); const workspaceBefore = contentInventory(f.workspace)
    requireTyped(await ctx.call(f, { operation: 'prepare', args: { ...prepareArgs(f), outputRoot } }))
    noEffects(f, before); assert.deepEqual(contentInventory(f.workspace), workspaceBefore)
  })
})

handlers.set('P0-PHASE-I-ONLY', async (ctx, t) => {
  const f = await ready(ctx, t); const before = stateSnapshot(f)
  requireTyped(await ctx.call(f, { operation: 'prepare', args: { ...prepareArgs(f), phase: 'writing' } }), 'NATIVE_PHASE_NOT_AUTHORIZED'); noEffects(f, before)
  for (const operation of ['prepare', 'grant', 'start']) await ctx.subcase(operation, async () => {
    const args = operation === 'prepare' ? prepareArgs(f) : operation === 'grant' ? grantArgs(f) : { ...grantArgs(f), providerRef: syntheticProvider(ctx.id) }
    const snapshot = stateSnapshot(f); requireTyped(await ctx.call(f, { operation, args, invalid: 'completed' })); noEffects(f, snapshot)
  })
  const phase = requireSuccess(await ctx.call(f, { operation: 'phase-exports' }))
  assert.deepEqual(phase.exports, ['NativePhaseError', 'prepareNativePhasePacket', 'readNativePhasePacket'].sort())
  const record = records(f).at(-1); const altered = { ...record.value, state: 'COMPLETED' }; writeJson(record.file, altered)
  const injected = fs.readFileSync(record.file); const after = stateSnapshot(f)
  requireTyped(await ctx.call(f, { operation: 'read-writer', args: { podcastDir: f.root, writerRef: f.writerRef } }), 'NATIVE_WRITER_OWNERSHIP_UNKNOWN')
  noEffects(f, after); assert.deepEqual(fs.readFileSync(record.file), injected)
})

handlers.set('P0-CLEANUP-PRIMARY', async (ctx, t) => {
  for (const sourceCritical of [false, true]) await ctx.subcase(sourceCritical ? 'already-critical-original-object' : 'OS-primary-cause', async () => {
    const f = await reserved(ctx, t)
    const result = await ctx.call(f, { operation: 'controlled-prepare', writerRef: f.writerRef,
      fault: { role: 'RESEARCH_BRIEF', point: 'BEFORE-OPEN', secondaryClose: true, sourceCritical } })
    requireTyped(result)
    const facts = result.process.events.findLast(row => row.event === 'FAULT_OBSERVATION')
    if (!facts?.primary_thrown || !facts?.secondary_thrown) throw new HarnessError('both actual primary IO failure and post-real-close secondary must be observable')
    if (sourceCritical) assert.equal(result.error.is_injected_primary, true, 'already critical original object must be rethrown unchanged')
    let error = result.error; let preserved = false
    while (error) {
      if (error.is_injected_primary) { preserved = true; assert.equal(error.code, sourceCritical ? 'NATIVE_WRITER_INJECTED_PRIMARY' : 'P0_INJECTED_PRIMARY') }
      assert.notEqual(error.is_injected_secondary, true, 'secondary cannot become primary chain')
      error = error.cause
    }
    assert.equal(preserved, true)
    if (!sourceCritical) assert.equal(result.error.cause_is_error, true, 'OS primary must retain a real Error cause chain')
    const fds = result.process.events.findLast(row => row.event === 'OWN_FDS_AFTER'); assert.deepEqual(fds.rows, fds.before)
    const retired = result.process.events.findLast(row => row.event === 'POST_FAILURE_HANDLE_ATTEMPT')
    requireTyped({ error: retired?.error }, 'NATIVE_WRITER_PREPARATION_INVALID')
    assert.equal(fs.existsSync(path.join(f.base, 'intent.json')), true)
    const before = stateSnapshot(f)
    const expired = await ctx.call(f, { operation: 'permit', variant: 'expired', writerRef: f.writerRef })
    requireTyped(expired); noEffects(f, before)
    assert.ok(result.process.closed && result.process.exit)
  })
})

handlers.set('P0-REGRESSION-K68-FULL', async (ctx, t) => {
  const file = path.join(PROJECT_ROOT, 'podcast/tools/lib/podcast-native-writer.contract.test.mjs')
  const current = fs.readFileSync(file, 'utf8')
  const begin = current.indexOf('    { // ROOT_P0_API_ALLOWLIST_BEGIN:')
  const endMarker = '    } // ROOT_P0_API_ALLOWLIST_END'
  const end = current.indexOf(endMarker)
  assert.ok(begin >= 0 && end > begin)
  const restored = current.slice(0, begin) + '    assert.deepEqual(value.writerExports, [...EXPECTED.api.writer_exports].sort())' + current.slice(end + endMarker.length)
  assert.equal(Buffer.byteLength(restored), 33937)
  assert.equal(sha(Buffer.from(restored)), 'ca834dc581417cee746ac7eb61780c52260d52215b350f8246d0c237a83b93e8')
  const allowlist = JSON.parse(fs.readFileSync(path.join(PROJECT_ROOT, INPUT_PINS[1].path)))
  exact(allowlist, ['schema', 'writer_exports']); assert.equal(allowlist.writer_exports.length, 10)
  const raw = fs.readFileSync('/proc/' + process.ppid + '/cmdline'); const argv = raw.toString().split('\0').filter(Boolean)
  const selected = argv.filter(value => value.endsWith('.test.mjs')).map(value => path.relative(PROJECT_ROOT, path.resolve(PROJECT_ROOT, value)))
  assert.deepEqual(selected, SELECTORS.selectors, 'actual parent Node launcher must run the full eleven fixed selectors once')
  assert.equal(SELECTORS.required_case_ids.length, 100); assert.equal(SELECTORS.golden_case_ids.length, 6)
  ctx.bytes('full-selector-parent.cmdline.bin', raw)
  ctx.artifact('regression-version-proof.json', { unchanged_original_bytes: Buffer.byteLength(restored), unchanged_original_sha256: sha(Buffer.from(restored)),
    before_actual_K_exports: 'capability is measured by original K-WIRE-EXPORTS case, not fabricated here', selected, allowlist })
  const f = await reserved(ctx, t); const read = await readState(ctx, f, 'PREPARING')
  exact(read, META.closed_schemas_proposal.v3_read.exact_keys)
})

for (const id of IDS) test(id, { concurrency: false }, async t => {
  const ctx = new CaseContext(id)
  let primary, status = 'PASS'
  try {
    if (META_ERROR) throw new HarnessError('Root metadata input missing/drift', { cause: META_ERROR })
    assert.deepEqual(IDS, META.required_case_ids); assert.equal(handlers.size, IDS.length)
    await handlers.get(id)(ctx, t)
    if (ctx.errors.length) throw new ProductViolation(JSON.stringify(ctx.errors))
  } catch (error) {
    primary = error
    status = error instanceof HarnessError || META?.golden_case_ids.includes(id) ? 'HARNESS_ERROR' :
      error instanceof NotReached ? 'NOT_REACHED' : 'EXPECTED_RED'
  } finally {
    try {
      const result = await ctx.persist(primary, status); status = result.status
      if (status === 'HARNESS_ERROR') primary = new HarnessError('P0 case capture/cleanup failed; primary retained in operation.json', { cause: primary })
    } catch (error) { primary ??= error; throw error }
  }
  if (primary) throw primary
})
