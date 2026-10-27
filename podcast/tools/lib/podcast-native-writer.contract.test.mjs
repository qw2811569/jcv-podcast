import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import {
  contractCase, EXPECTED, HarnessError, NotReached, ProductViolation, inventory, sameTree,
  requestId, cancelValue, metadataRef, jsonBytes, sha, utc, requireSuccess, requireError,
} from '../testlib/native-writer-contract-fixture.mjs'

const nextRequest = f => ({ ...f.request, request_id: requestId() })
const request = (context, f, value = f.request, extra = {}) =>
  context.call({ operation: 'request', podcastDir: f.root, request: value, ...extra })
const read = (context, f, ref = f.writerRef, extra = {}) =>
  context.call({ operation: 'read', podcastDir: f.root, writerRef: ref, ...extra })
const cancel = (context, f, value = cancelValue('contract case complete'), extra = {}) =>
  context.call({ operation: 'cancel', podcastDir: f.root, writerRef: f.writerRef, cancel: value, ...extra })
function writeJson(file, value) { fs.writeFileSync(file, jsonBytes(value)) }
function editRegistry(f, mutate) {
  const registry = JSON.parse(fs.readFileSync(f.registryFile, 'utf8'))
  mutate(registry, registry.episodes[f.ep]); writeJson(f.registryFile, registry)
}
function assertBusyOrUnknown(result) {
  if (result.ok) { assert.equal(result.value.status, 'WRITER_BUSY'); assert.equal(result.value.model_counter, 0) }
  else requireError(result, 'NATIVE_WRITER_OWNERSHIP_UNKNOWN')
}
function assertNoJournal(context, f, before, label = 'zero journal effect') {
  context.check(() => sameTree(inventory(f.base), before), label)
}
async function barrier(context, f, operation, role, point) {
  const payload = { operation, podcastDir: f.root, barrier: { role, point } }
  if (operation === 'request') payload.request = f.request
  else Object.assign(payload, { writerRef: f.writerRef, cancel: cancelValue('durable cancel') })
  const worker = await context.worker(payload)
  try {
    const actual = await worker.waitEvent(event => event.event === 'BARRIER' && event.role === role && event.point === point)
    if (!actual) {
      const result = await worker.finish()
      context.artifact('boundary-not-reached-' + worker.number + '.json', { requested: { operation, role, point }, result, actualTrace: worker.events })
      throw new NotReached('actual public ' + operation + ' did not reach ' + role + '/' + point)
    }
    assert.equal(actual.pid, worker.pid); assert.equal(actual.operation, operation)
    context.snapshot('at-barrier-' + worker.number, f.base)
    const ended = await worker.kill('SIGKILL')
    assert.equal(ended.signal, 'SIGKILL')
    context.artifact('barrier-kill-' + worker.number + '.json', { actual, ended, argv: worker.argv, startTicks: worker.startTicks })
    return worker
  } finally { await worker.cleanup() }
}
async function terminalCrash(context, t) {
  const f = await context.checkpoint(t)
  await barrier(context, f, 'cancel', 'RECORD', 'DIR-FSYNC')
  const result = await read(context, f)
  requireSuccess(result, 'WRITER_READ')
  assert.equal(result.value.state, 'CANCELLED')
  f.read = result.value
  return f
}
function findIntent(f) {
  const global = path.join(f.base, 'intent.json')
  if (fs.existsSync(global)) return global
  const observed = inventory(f.base).find(row => row.type === 'file' && row.path.endsWith('/intent.json'))
  if (!observed) throw new NotReached('actual terminal IO has no surviving intent')
  return path.join(f.base, observed.path)
}
function rewriteRecord(f, mutateRecord, mutateEvent = null) {
  const file = f.read.record_ref.path; const record = JSON.parse(fs.readFileSync(file, 'utf8'))
  if (mutateEvent) {
    const event = JSON.parse(fs.readFileSync(record.event_ref.path, 'utf8'))
    mutateEvent(event); writeJson(record.event_ref.path, event); record.event_ref = metadataRef(record.event_ref.path)
  }
  mutateRecord(record); writeJson(file, record)
  const active = path.join(f.base, 'active.json')
  if (fs.existsSync(active)) {
    const pointer = JSON.parse(fs.readFileSync(active, 'utf8'))
    if (pointer.record_ref.path === file) { pointer.record_ref = metadataRef(file); writeJson(active, pointer) }
  }
}

const handlers = {
  'G-FIXTURE-LEGAL': async (context, t) => {
    const f = await context.fixture(t)
    assert.equal(f.provision.status, 'AUTHORITY_PROVISIONED')
    assert.equal(f.contract.episode, f.number)
    assert.equal(f.contract.registry.air_date, f.request.air_date)
    assert.equal(f.contract.registry.slot_type, f.request.slot_type)
    assert.match(f.request.request_id, /^\d{8}T\d{6}Z-[a-z0-9]{6,32}$/u)
    const seededResearch = path.join(f.root, f.ep, 'cowork/staged/research-pack.md')
    context.artifact('accepted-raw-seed.json', { path: seededResearch,
      present: fs.existsSync(seededResearch), ref: fs.existsSync(seededResearch) ? metadataRef(seededResearch) : null,
      scope: 'accepted raw fixture observation; K does not consume or claim new research' })
    assert.equal(fs.existsSync(f.base), false)
    const raw = fs.readFileSync(f.registryFile)
    context.artifact('golden.json', { rawBase64: raw.toString('base64'), bytes: raw.length, sha256: sha(raw),
      genuineEpisodeSource: EXPECTED.contract_sources.fixture84, authoritySource: EXPECTED.contract_sources.authority84 })
  },
  'G-FS-BARRIER': async context => {
    const probeRoot = path.join(context.directory, 'probe-live'); fs.mkdirSync(probeRoot)
    const worker = await context.worker({ operation: 'probe', probeRoot })
    try {
      const ready = await worker.waitEvent(event => event.event === 'PROBE_READY')
      if (!ready) { await worker.finish(); throw new HarnessError('real IO control did not finish readback') }
      const actual = fs.readFileSync(ready.file)
      assert.equal(sha(actual), ready.sha256); assert.equal(actual.length, ready.bytes)
      assert.equal(actual.toString('base64'), ready.original)
      assert.ok(worker.events.some(event => event.event === 'IO_BOUNDARY' && event.role === 'PROBE' && event.point === 'FILE-FSYNC'))
      assert.ok(worker.events.some(event => event.event === 'IO_BOUNDARY' && event.role === 'PROBE' && event.point === 'DIR-FSYNC'))
      const exit = await worker.kill('SIGKILL'); assert.equal(exit.signal, 'SIGKILL')
      context.artifact('golden-io.json', { ready, exit, observed: metadataRef(ready.file) })
    } finally { await worker.cleanup() }
  },
  'K-NORMAL-OS-CHAIN': async (context, t) => {
    const f = await context.fixture(t)
    const a = requireSuccess(await request(context, f), 'WRITER_RESERVED'); f.writerRef = a.writer_ref
    assert.equal(a.state, 'PREPARING')
    const reordered = Object.fromEntries(Object.entries(f.request).reverse())
    const b = requireSuccess(await context.call({ operation: 'batch', podcastDir: f.root, steps: [
      { operation: 'read', args: { writerRef: f.writerRef } },
      { operation: 'request', args: { request: reordered } },
      { operation: 'cancel', args: { writerRef: f.writerRef, cancel: cancelValue('B closes A') } },
      { operation: 'read', args: { writerRef: f.writerRef } },
    ] }))
    requireSuccess(b[0], 'WRITER_READ'); requireSuccess(b[1], 'WRITER_REUSED')
    requireSuccess(b[2], 'WRITER_CANCELLED'); requireSuccess(b[3], 'WRITER_READ')
    assert.equal(b[3].value.state, 'CANCELLED'); assert.equal(b[3].value.sequence, 2)
    const c = requireSuccess(await request(context, f, nextRequest(f)), 'WRITER_RESERVED')
    const before = context.snapshot('C-before-old-history', f.base)
    const historical = requireSuccess(await context.call({ operation: 'batch', podcastDir: f.root, steps: [
      { operation: 'read', args: { writerRef: f.writerRef } },
      { operation: 'request', args: { request: f.request } },
      { operation: 'cancel', args: { writerRef: f.writerRef, cancel: cancelValue('B closes A') } },
    ] }))
    for (const result of historical) requireSuccess(result)
    assert.equal(historical[0].value.state, 'CANCELLED')
    assert.equal(historical[1].value.status, 'WRITER_REUSED'); assert.equal(historical[2].value.status, 'WRITER_REUSED')
    sameTree(inventory(f.base), before)
    context.artifact('normal-chain.json', { a, b, c, historical,
      pids: [...context.children].map(worker => ({ pid: worker.pid, startTicks: worker.startTicks, closed: worker.closed })) })
  },
  'K-WIRE-EXPORTS': async (context, t) => {
    const f = await context.fixture(t)
    const value = requireSuccess(await context.call({ operation: 'wire', podcastDir: f.root, request: f.request }))
    { // ROOT_P0_API_ALLOWLIST_BEGIN: the only changed original assertion statement.
      let allowlist
      try {
        const bytes = fs.readFileSync(new URL('../../review/system-completion-2026-10-26/desktop-ready/cloud-workorders/desktop-p0-writer-api-allowlist.json', import.meta.url))
        assert.equal(bytes.length, 376)
        assert.equal(sha(bytes), 'fcceebd879a368cff6d9c9a45a5f204d899414fbf542b1a269718ca6a2de7df6')
        allowlist = JSON.parse(bytes)
        assert.deepEqual(Object.keys(allowlist).sort(), ['schema', 'writer_exports'])
        assert.equal(allowlist.schema, 'podcast-p0-writer-api-allowlist/v1')
        assert.ok(Array.isArray(allowlist.writer_exports))
        assert.equal(allowlist.writer_exports.length, 10)
        assert.equal(new Set(allowlist.writer_exports).size, 10)
        assert.ok(allowlist.writer_exports.every(name => typeof name === 'string' && name.length > 0))
      } catch (cause) { throw new HarnessError('Root P0 API allowlist missing/invalid/drift', { cause }) }
      assert.deepEqual(value.writerExports, [...allowlist.writer_exports].sort())
    } // ROOT_P0_API_ALLOWLIST_END
    assert.deepEqual(value.jsonExports, [...EXPECTED.api.json_exports].sort())
    requireSuccess(value.legal, 'WRITER_RESERVED')
    requireSuccess(value.read, 'WRITER_READ')
    assert.equal(value.frozenResult, true); assert.equal(value.frozenRef, true); assert.equal(value.frozenRead, true)
    requireError(value.bad, 'NATIVE_WRITER_REQUEST_INVALID')
    assert.equal(value.error.name, 'NativeWriterError'); assert.equal(value.error.critical, true)
    assert.equal(value.error.cause.message, 'mechanical cause')
  },
  'K-MUTEX-BUSY': async (context, t) => {
    const f = await context.fixture(t); const holder = await context.worker({ operation: 'hold', podcastDir: f.root })
    try {
      const locked = await holder.waitEvent(event => event.event === 'LOCKED')
      if (!locked) { await holder.finish(); throw new NotReached('real withMutex did not enter holder') }
      const lock = path.join(f.root, 'data/author-jobs/worker.lock'); const inode = fs.lstatSync(lock).ino
      const before = context.snapshot('while-held', f.base)
      const result = requireSuccess(await request(context, f))
      assert.deepEqual(result, { status: 'AUTHOR_WORKER_BUSY' }); sameTree(inventory(f.base), before)
      assert.equal(holder.closed, undefined, 'holder must still be alive during caller')
      holder.child.stdin.write('R'); requireSuccess(await holder.finish())
      assert.equal(fs.lstatSync(lock).ino, inode)
      requireSuccess(await request(context, f), 'WRITER_RESERVED')
    } finally { await holder.cleanup() }
  },
  'K-REQUEST-CLOSED': async (context, t) => {
    const f = await context.fixture(t); const before = context.snapshot('shape-before', f.base)
    const malformed = [
      { ...f.request, extra: true }, { ...f.request, episode: 'ep58' },
      { ...f.request, mode: false }, Object.fromEntries(Object.entries(f.request).filter(([key]) => key !== 'schema')),
    ]
    for (const value of malformed) {
      const result = await request(context, f, value)
      context.check(() => requireError(result, 'NATIVE_WRITER_REQUEST_INVALID'), 'request shape')
    }
    assertNoJournal(context, f, before)
    const reserved = requireSuccess(await request(context, f), 'WRITER_RESERVED'); f.writerRef = reserved.writer_ref
    const valid = requireSuccess(await read(context, f), 'WRITER_READ')
    assert.deepEqual(valid.writer_ref, f.writerRef)
    for (const ref of [{ ...f.writerRef, extra: true }, { ...f.writerRef, owner_id: true }]) {
      const result = await read(context, f, ref)
      context.check(() => requireError(result, 'NATIVE_WRITER_REF_INVALID'), 'ref shape')
    }
    const result = await cancel(context, f, { ...cancelValue('shape'), extra: true })
    context.check(() => requireError(result, 'NATIVE_WRITER_CANCEL_INVALID'), 'cancel shape')
  },
  'K-REQUEST-ID': async (context, t) => {
    const f = await context.fixture(t); const before = context.snapshot('id-before', f.base)
    for (const id of ['kernel-bad', '20261027T010101Z-colon:x', '../outside', '20261027T010101Z-' + 'a'.repeat(33)]) {
      const result = await request(context, f, { ...f.request, request_id: id })
      context.check(() => requireError(result, 'NATIVE_WRITER_REQUEST_INVALID'), 'original ID grammar ' + id)
    }
    assertNoJournal(context, f, before)
    const g = await context.fixture(t)
    requireSuccess(await request(context, g), 'WRITER_RESERVED')
  },
  'K-REQUEST-CONFLICT': async (context, t) => {
    const f = await context.checkpoint(t)
    const before = context.snapshot('conflict-before', f.base)
    const result = await request(context, f, { ...f.request, mode: 'normal' })
    requireError(result, 'NATIVE_WRITER_REQUEST_CONFLICT'); sameTree(inventory(f.base), before)
    requireSuccess(await cancel(context, f, cancelValue('original')), 'WRITER_CANCELLED')
    const terminal = context.snapshot('terminal-before-conflict', f.base)
    requireError(await cancel(context, f, cancelValue('different')), 'NATIVE_WRITER_CANCEL_CONFLICT')
    sameTree(inventory(f.base), terminal)
  },
  'K-REQUEST-ORDER': async (context, t) => {
    const f = await context.checkpoint(t); const before = context.snapshot('order-before', f.base)
    const result = requireSuccess(await request(context, f, Object.fromEntries(Object.entries(f.request).reverse())), 'WRITER_REUSED')
    assert.deepEqual(result.writer_ref, f.writerRef); assert.equal(result.observed_at, f.read.observed_at)
    const reordered = Object.fromEntries(Object.entries(f.writerRef).reverse())
    requireSuccess(await read(context, f, reordered), 'WRITER_READ'); sameTree(inventory(f.base), before)
    const canonical = Object.fromEntries(Object.entries(f.request).sort(([a], [b]) => a.localeCompare(b)))
    assert.equal(f.writerRef.request_sha256, sha(Buffer.from(JSON.stringify(canonical))))
  },
  'K-ADMISSION-REGISTRY': async (context, t) => {
    for (const mutation of [
      (_r, e) => { e.status = 'recorded' },
      (r, _e) => { r.active_episode = 'ep999' },
      (_r, e) => { const day = new Date(e.air_date + 'T12:00:00Z'); day.setUTCDate(day.getUTCDate() + 7); e.air_date = day.toISOString().slice(0, 10) },
    ]) {
      const f = await context.fixture(t); editRegistry(f, mutation); const before = context.snapshot('registry-before-' + context.fixtures.length, f.base)
      const result = await request(context, f); context.check(() => requireError(result), 'fresh registry gate')
      assertNoJournal(context, f, before)
    }
  },
  'K-ADMISSION-DATE': async (context, t) => {
    const normal = await context.fixture(t); const before = context.snapshot('normal-date-before', normal.base)
    requireError(await request(context, normal, { ...normal.request, mode: 'normal' }))
    assertNoJournal(context, normal, before)
    const past = await context.fixture(t); const date = new Date(past.entry.air_date + 'T12:00:00Z'); date.setUTCDate(date.getUTCDate() - 21)
    const day = date.toISOString().slice(0, 10); editRegistry(past, (_r, e) => { e.air_date = day })
    const requestPast = { ...past.request, air_date: day }; const old = context.snapshot('past-before', past.base)
    requireError(await request(context, past, requestPast)); assertNoJournal(context, past, old)
    const future = await context.fixture(t); const value = requireSuccess(await request(context, future), 'WRITER_RESERVED')
    assert.notEqual(value.observed_at.slice(0, 10), future.request.air_date)
  },
  'K-ADMISSION-RECORDING': async (context, t) => {
    for (const relative of ['recording-binding.json', 'cowork/recording-completed.json', 'cowork/author-transaction.json', 'cowork/inbox-transaction.json']) {
      const f = await context.fixture(t); const marker = path.join(f.root, f.ep, relative)
      fs.mkdirSync(path.dirname(marker), { recursive: true }); fs.writeFileSync(marker, '{"local_fixture":true}\n')
      const before = context.snapshot('marker-before-' + context.fixtures.length, f.base); const original = metadataRef(marker)
      const result = await request(context, f)
      context.check(() => requireError(result, 'NATIVE_WRITER_ADMISSION_BLOCKED'), relative)
      assertNoJournal(context, f, before); context.check(() => assert.deepEqual(metadataRef(marker), original), 'blocker bytes')
    }
  },
  'K-ADMISSION-DANGLING-INBOX': async (context, t) => {
    const f = await context.fixture(t); const file = path.join(f.root, f.ep, 'cowork/inbox-transaction.json')
    fs.mkdirSync(path.dirname(file), { recursive: true }); fs.symlinkSync(path.join(f.workspace, 'missing-target'), file)
    const inode = fs.lstatSync(file).ino; const before = context.snapshot('dangling-before', f.base)
    const result = await request(context, f)
    context.check(() => requireError(result, 'NATIVE_WRITER_ADMISSION_BLOCKED'), 'dangling lexists')
    assertNoJournal(context, f, before); assert.equal(fs.lstatSync(file).ino, inode)
  },
  'K-HISTORY-DRIFT': async (context, t) => {
    const f = await context.checkpoint(t)
    editRegistry(f, (_r, e) => { e.status = 'recorded' })
    fs.writeFileSync(path.join(f.root, f.ep, 'recording-binding.json'), '{}\n')
    const late = new Date(f.request.air_date + 'T12:00:00Z'); late.setUTCDate(late.getUTCDate() + 2)
    const before = context.snapshot('history-drift-before', f.base)
    requireSuccess(await read(context, f, f.writerRef, { syntheticNow: late.toISOString() }), 'WRITER_READ')
    requireSuccess(await request(context, f, f.request, { syntheticNow: late.toISOString() }), 'WRITER_REUSED')
    sameTree(inventory(f.base), before)
    requireSuccess(await cancel(context, f, cancelValue('late own cleanup'), { syntheticNow: late.toISOString() }), 'WRITER_CANCELLED')
    const terminal = context.snapshot('late-terminal', f.base)
    requireError(await request(context, f, nextRequest(f))); assertNoJournal(context, f, terminal)
  },
  'K-INTENT-ORDER': async (context, t) => {
    const f = await context.fixture(t); const worker = await context.worker({ operation: 'request', podcastDir: f.root, request: f.request })
    try {
      requireSuccess(await worker.finish(), 'WRITER_RESERVED')
      const trace = worker.events
      const firstEffect = trace.findIndex(row => row.event === 'IO_MKDIR' && row.role === 'OWNER' ||
        row.event === 'IO_WRITE' && ['REQUEST', 'EVENT', 'RECORD', 'ACTIVE'].includes(row.role))
      const durable = trace.findIndex(row => row.event === 'IO_BOUNDARY' && row.role === 'INTENT' && row.point === 'DIR-FSYNC')
      const readback = trace.findIndex(row => row.event === 'IO_READ' && row.role === 'INTENT')
      context.artifact('order-observed.json', { firstEffect, durable, readback, trace })
      assert.ok(firstEffect >= 0, 'actual reservation effects must be observed')
      assert.ok(durable >= 0 && durable < firstEffect, 'global intent durable before reservation effects')
      assert.ok(readback > durable && readback < firstEffect, 'same global intent readback precedes owner effects')
      const raw = trace.find(row => row.event === 'IO_WRITE' && row.role === 'INTENT')
      assert.ok(raw)
      const intent = JSON.parse(Buffer.from(raw.rawBase64, 'base64'))
      assert.deepEqual(Object.keys(intent).sort(), [...EXPECTED.disk.intent.keys].sort())
      assert.equal(intent.operation, 'reserve'); assert.equal(intent.previous_record_ref, null); assert.equal(intent.cancel, null)
      assert.deepEqual(intent.request, f.request)
      const result = trace.findLast(row => row.event === 'API_END' && row.operation === 'request')
      assert.deepEqual(intent.writer_ref, result.result.value.writer_ref)
      assert.equal(new Date(intent.observed_at).toISOString(), intent.observed_at)
      const reread = trace[readback]
      assert.equal(reread.sha256, raw.sha256); assert.equal(reread.bytes, raw.bytes)
    } finally { await worker.cleanup() }
  },
  'K-OLD-PARTIAL-HOLD': async (context, t) => {
    for (const kind of ['legacy-v1', 'legacy-v2', 'orphan', 'partial-event', 'malformed-intent']) {
      const f = await context.checkpoint(t)
      if (kind.startsWith('legacy-')) writeJson(path.join(f.base, 'active.json'), { schema: 'podcast-native-writer-active/' + kind.slice(7), owner_id: f.writerRef.owner_id })
      else if (kind === 'orphan') fs.unlinkSync(path.join(f.base, 'active.json'))
      else if (kind === 'partial-event') fs.writeFileSync(f.read.event_ref.path, '{"schema":')
      else writeJson(path.join(f.base, 'intent.json'), { schema: 'unknown', request: f.request })
      const before = context.snapshot('partial-' + kind, f.base)
      const result = await request(context, f, nextRequest(f))
      context.check(() => requireError(result, 'NATIVE_WRITER_OWNERSHIP_UNKNOWN'), kind)
      assertNoJournal(context, f, before)
    }
  },
  'K-TERMINAL-RETRY': async (context, t) => {
    const f = await terminalCrash(context, t)
    const oldRecord = metadataRef(f.read.record_ref.path)
    const result = requireSuccess(await cancel(context, f, cancelValue('durable cancel')))
    assert.equal(result.state, 'CANCELLED')
    assert.deepEqual(metadataRef(f.read.record_ref.path), oldRecord)
    assert.equal(fs.existsSync(path.join(f.base, 'active.json')), false)
    requireSuccess(await request(context, f, nextRequest(f)), 'WRITER_RESERVED')
  },
  'K-TERMINAL-CORRUPT-INTENT': async (context, t) => {
    for (const kind of ['operation', 'schema', 'request', 'previous', 'cancel', 'unknown']) {
      const f = await terminalCrash(context, t); const intentFile = findIntent(f)
      context.check(() => assert.equal(intentFile, path.join(f.base, 'intent.json')), 'fixed global intent slot ' + kind)
      const value = JSON.parse(fs.readFileSync(intentFile, 'utf8'))
      if (kind === 'operation') value.operation = 'foreign'
      else if (kind === 'schema') value.schema = 'podcast-native-writer-intent/v1'
      else if (kind === 'request') value.request = { ...value.request, request_id: requestId() }
      else if (kind === 'previous') value.previous_record_ref = { ...value.previous_record_ref, sha256: '0'.repeat(64) }
      else if (kind === 'cancel') value.cancel = cancelValue('different intent')
      else value.unknown = true
      writeJson(intentFile, value)
      const before = context.snapshot('corrupt-intent-before-' + kind, f.base)
      const result = await cancel(context, f, cancelValue('durable cancel'))
      context.check(() => requireError(result, 'NATIVE_WRITER_OWNERSHIP_UNKNOWN'), 'corrupt intent refused ' + kind)
      assertNoJournal(context, f, before, 'no unlink before intent validation ' + kind)
    }
  },
  'K-TERMINAL-FOREIGN': async (context, t) => {
    const f = await context.checkpoint(t); const first = f.read
    requireSuccess(await cancel(context, f, cancelValue('A closed')), 'WRITER_CANCELLED')
    requireSuccess(await request(context, f, nextRequest(f)), 'WRITER_RESERVED')
    const before = context.snapshot('C-before-A-replay', f.base)
    requireSuccess(await cancel(context, f, cancelValue('A closed')), 'WRITER_REUSED'); sameTree(inventory(f.base), before)
    writeJson(path.join(f.base, 'intent.json'), { schema: 'podcast-native-writer-intent/v3', operation: 'cancel',
      writer_ref: f.writerRef, request: f.request, observed_at: first.observed_at,
      previous_record_ref: first.record_ref, cancel: cancelValue('A closed') })
    const foreign = context.snapshot('foreign-intent-before-A', f.base)
    const result = await cancel(context, f, cancelValue('A closed'))
    context.check(() => requireError(result, 'NATIVE_WRITER_OWNERSHIP_UNKNOWN'), 'inconsistent foreign active recovery')
    assertNoJournal(context, f, foreign)
  },
  'K-HISTORY-CHAIN': async (context, t) => {
    for (const kind of ['subject', 'authority', 'request', 'path', 'hash', 'length', 'previous', 'sequence', 'state', 'transition', 'nested-duplicate', 'time', 'cancel']) {
      const f = await context.checkpoint(t)
      if (kind === 'cancel') {
        requireSuccess(await cancel(context, f), 'WRITER_CANCELLED'); f.read = requireSuccess(await read(context, f), 'WRITER_READ')
        rewriteRecord(f, record => { record.cancel = { wrong: true } }, event => { event.transition.cancel = { wrong: true } })
      } else if (kind === 'subject') rewriteRecord(f, record => { record.writer_ref.subject_id = 'a'.repeat(64) })
      else if (kind === 'authority') rewriteRecord(f, record => { record.writer_ref.authority_binding_id = 'b'.repeat(64) })
      else if (kind === 'request') {
        const value = JSON.parse(fs.readFileSync(f.read.request_ref.path, 'utf8')); value.request_id = requestId()
        writeJson(f.read.request_ref.path, value)
        rewriteRecord(f, record => { record.request_ref = metadataRef(f.read.request_ref.path) })
      } else if (kind === 'path') {
        const alias = path.join(f.base, 'request-role-alias.json'); fs.copyFileSync(f.read.request_ref.path, alias)
        rewriteRecord(f, record => { record.request_ref = metadataRef(alias) })
      } else if (kind === 'hash') rewriteRecord(f, record => { record.event_ref.sha256 = '0'.repeat(64) })
      else if (kind === 'length') rewriteRecord(f, record => { record.request_ref.bytes++ })
      else if (kind === 'previous') rewriteRecord(f, () => {}, event => { event.previous_ref = f.read.request_ref })
      else if (kind === 'sequence') rewriteRecord(f, record => { record.sequence = 2 })
      else if (kind === 'state') rewriteRecord(f, record => { record.state = 'STARTED' })
      else if (kind === 'transition') rewriteRecord(f, () => {}, event => { event.transition = { request_ref: event.transition.request_ref, unknown: true } })
      else if (kind === 'nested-duplicate') {
        const event = JSON.parse(fs.readFileSync(f.read.event_ref.path, 'utf8'))
        const fields = Object.entries(event).map(([key, value]) => JSON.stringify(key) + ':' +
          (key === 'transition' ? '{"request_ref":' + JSON.stringify(value.request_ref) +
            ',"request_ref":' + JSON.stringify(value.request_ref) + '}' : JSON.stringify(value)))
        fs.writeFileSync(f.read.event_ref.path, '{' + fields.join(',') + '}\n')
        rewriteRecord(f, record => { record.event_ref = metadataRef(f.read.event_ref.path) })
      }
      else rewriteRecord(f, record => { record.observed_at = 'not-a-time' }, event => { event.observed_at = 'not-a-time' })
      const before = context.snapshot('tampered-' + kind, f.base)
      const result = kind === 'cancel' ? await read(context, f) : await request(context, f, nextRequest(f))
      context.check(() => requireError(result), kind + ' full reader chain')
      assertNoJournal(context, f, before)
    }
  },
  'K-PHYSICAL-ALIAS': async (context, t) => {
    const f = await context.fixture(t); const alias = path.join(f.workspace, 'podcast-alias'); fs.symlinkSync(f.root, alias)
    const before = context.snapshot('alias-before', f.base)
    requireError(await context.call({ operation: 'request', podcastDir: alias, request: f.request }))
    requireError(await context.call({ operation: 'request', podcastDir: path.relative(process.cwd(), f.root), request: f.request }))
    assertNoJournal(context, f, before)
    const g = await context.fixture(t); const outside = path.join(g.workspace, 'redirect-owned'); fs.mkdirSync(outside)
    fs.mkdirSync(path.join(g.root, 'data'), { recursive: true })
    fs.symlinkSync(outside, path.join(g.root, 'data/author-jobs'))
    const redirected = inventory(outside); const answer = await request(context, g)
    context.check(() => requireError(answer), 'symlink lock ancestor')
    context.check(() => sameTree(inventory(outside), redirected), 'no redirected write')
    const h = await context.checkpoint(t); const hard = path.join(h.workspace, 'conformance-extra'); fs.mkdirSync(hard)
    fs.linkSync(h.read.record_ref.path, path.join(hard, 'record-alias'))
    const linked = context.snapshot('hardlink-before-read', h.base); const result = await read(context, h)
    context.check(() => requireError(result), 'hardlinked state file refused'); assertNoJournal(context, h, linked)
  },
}

// Register every writer case with an actual operation; no source-text gate or status prefill.
for (const id of EXPECTED.required_case_ids.filter(value => !value.startsWith('J-'))) {
  contractCase(id, async (context, t) => {
    if (handlers[id]) {
      await handlers[id](context, t); return
    }
    if (id.startsWith('K-PERMIT-')) {
      const f = await context.fixture(t); const variant = id.slice('K-PERMIT-'.length).toLowerCase()
      const other = variant === 'crossroot' ? await context.fixture(t) : null
      const before = context.snapshot('permit-before', f.base)
      const otherBefore = other ? context.snapshot('other-permit-before', other.base) : null
      const result = await context.call({ operation: 'permit', variant, podcastDir: f.root, request: f.request,
        ...(other ? { otherPodcastDir: other.root, otherRequest: other.request } : {}) })
      if (variant === 'nested') {
        const value = requireSuccess(result); requireSuccess(value.first, 'WRITER_RESERVED'); requireSuccess(value.read, 'WRITER_READ')
      } else {
        requireError(result, 'NATIVE_WRITER_MUTEX_PERMIT_INVALID'); sameTree(inventory(f.base), before)
        if (other) sameTree(inventory(other.base), otherBefore)
      }
      return
    }
    if (id === 'K-LOCK-INODE-SWAP') {
      const f = await context.fixture(t)
      const worker = await context.worker({ operation: 'permit', variant: 'swap', podcastDir: f.root, request: f.request })
      try {
        const ready = await worker.waitEvent(event => event.event === 'LOCK_SWAP_READY')
        if (!ready) { await worker.finish(); throw new NotReached('actual live permit checkpoint did not reach named-lock swap') }
        const lock = path.join(f.root, 'data/author-jobs/worker.lock')
        const old = lock + '.held-original'; fs.renameSync(lock, old); fs.writeFileSync(lock, '')
        const identities = { held: fs.lstatSync(old).ino, named: fs.lstatSync(lock).ino }
        assert.notEqual(identities.held, identities.named)
        const before = context.snapshot('lock-swap-before-call', f.base)
        worker.child.stdin.write('R'); const result = await worker.finish()
        context.check(() => requireError(result), 'named lock must still match held fd')
        assertNoJournal(context, f, before); context.artifact('lock-inodes.json', identities)
      } finally { await worker.cleanup() }
      return
    }
    if (id === 'K-PHYSICAL-FIFO') {
      const f = await context.checkpoint(t); const target = f.read.record_ref.path
      const worker = await context.worker({ operation: 'read', podcastDir: f.root, writerRef: f.writerRef, fifoSwap: target })
      try {
        const ready = await worker.waitEvent(event => event.event === 'FIFO_SWAP_READY')
        if (!ready) { await worker.finish(); throw new NotReached('actual read did not reach target open') }
        context.snapshot('fifo-original', f.base); fs.renameSync(target, target + '.regular-original')
        const start = utc(); const mkfifo = spawnSync('/usr/bin/mkfifo', ['-m', '600', target], { encoding: 'utf8' })
        context.artifact('mkfifo.json', { argv: ['/usr/bin/mkfifo', '-m', '600', target], pid: mkfifo.pid,
          status: mkfifo.status, signal: mkfifo.signal, stdout: mkfifo.stdout, stderr: mkfifo.stderr, start, end: utc() })
        if (mkfifo.error || mkfifo.status !== 0) throw new HarnessError('test FIFO creation failed')
        const before = context.snapshot('fifo-before-read', f.base); worker.child.stdin.write('R')
        const result = await worker.finish(1500)
        requireError(result); sameTree(inventory(f.base), before)
      } finally { await worker.cleanup() }
      return
    }
    if (id === 'K-CRASH-BOOTSTRAP') {
      const f = await context.fixture(t); await barrier(context, f, 'request', 'BOOTSTRAP', 'CREATED')
      const before = context.snapshot('bootstrap-crash', f.base)
      requireError(await request(context, f, nextRequest(f)), 'NATIVE_WRITER_OWNERSHIP_UNKNOWN')
      sameTree(inventory(f.base), before); return
    }
    const crash = /^K-CRASH-([RC])-(INTENT|REQUEST|EVENT|RECORD|ACTIVE)-(FILE-FSYNC|DIR-FSYNC|AFTER-UNLINK|UNLINK-DIR-FSYNC)$/u.exec(id)
    if (crash) {
      const [, phase, role, point] = crash
      const f = phase === 'R' ? await context.fixture(t) : await context.checkpoint(t)
      await barrier(context, f, phase === 'R' ? 'request' : 'cancel', role, point)
      const before = context.snapshot('after-actual-crash', f.base)
      const foreign = await request(context, f, nextRequest(f))
      if (phase === 'C' && role === 'INTENT' && point.includes('UNLINK')) {
        const current = requireSuccess(foreign, 'WRITER_RESERVED')
        const currentBefore = context.snapshot('new-C-after-terminal', f.base)
        const historical = requireSuccess(await context.call({ operation: 'batch', podcastDir: f.root, steps: [
          { operation: 'read', args: { writerRef: f.writerRef } },
          { operation: 'request', args: { request: f.request } },
          { operation: 'cancel', args: { writerRef: f.writerRef, cancel: cancelValue('durable cancel') } },
        ] }))
        requireSuccess(historical[0], 'WRITER_READ')
        requireSuccess(historical[1], 'WRITER_REUSED')
        requireSuccess(historical[2], 'WRITER_REUSED')
        assert.equal(historical[0].value.state, 'CANCELLED')
        assert.equal(historical[1].value.state, 'CANCELLED')
        sameTree(inventory(f.base), currentBefore)
        context.artifact('terminal-then-C.json', { current, historical })
        return
      }
      context.check(() => assertBusyOrUnknown(foreign), 'new ID cannot buy after partial')
      assertNoJournal(context, f, before)
      if (phase === 'C' && (role === 'RECORD' && point === 'DIR-FSYNC' || point.includes('UNLINK'))) {
        const retry = requireSuccess(await cancel(context, f, cancelValue('durable cancel')))
        assert.equal(retry.state, 'CANCELLED')
        const state = requireSuccess(await read(context, f), 'WRITER_READ'); assert.equal(state.state, 'CANCELLED')
        if (role === 'ACTIVE' && point.includes('UNLINK')) {
          requireSuccess(await request(context, f, nextRequest(f)), 'WRITER_RESERVED')
        }
      }
      return
    }
    throw new HarnessError('writer case has no actual implementation: ' + id)
  })
}
