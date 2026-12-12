import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { SLOT_ORIGINALS } from './lib/drive-session/card-materials.mjs'
import { buildSession, validatePacket, sha, INBOX, DRYRUN, PACKET_ID, routedOutsidePacket } from './prepare-drive-session.mjs'
const packet = { episode: 'ep68', air_date: '2026-10-30', slot: 'fri', data_as_of: '2026-10-30', phase: 'writing', feed_number: 1 }
function snapshot() {
  const entry = { episode: 68, air_date: packet.air_date, slot_type: 'fri', status: 'in_production' }
  const registry = { active_episode: 'ep68', episodes: { ep68: entry, ep66: { episode: 66, air_date: '2026-10-23', slot_type: 'fri', status: 'published' } } }
  const originals = {
    'episode-registry.json': registry,
    'ep68/每週台股大小事/calendar.json': { window: { start: '2026-11-02', end: '2026-11-08' }, events: [] },
    'ep68/editorial-intake-sources/research/research-news.json': { episode: 'ep68', as_of_date: '2026-10-30', articles: [] },
    'ep68/sector-board.json': { episode: 'ep68', window: { baseline_date: '2026-10-23', as_of: '2026-10-30' } },
    'ep68/weekly-scorecard-delivery.json': { episode: 'ep68', window: { week_start: '2026-10-23', end: '2026-10-30' } },
    'ep68/weekly-scorecard-2026-10-30-data.csv': 'code,day\n2330,2026-10-30(Fri)\n',
  }
  for (const p of ['reveal-scan-contract.json', 'reveal-daily.json', 'verdicts.computed.json']) originals['ep68/' + p] = { episode: 'ep68' }
  for (const p of ['event-forward-register.json', 'published-calls.json', 'frozen-calls.json', 'forecast-contracts.json']) originals['ep66/' + p] = { episode: 'ep66' }
  const s = { episode: 'ep68', active_episode: 'ep68', registry_entry: entry, at_utc: '2026-10-30T08:30:00Z', identity: { 'instance/name': 'jcv-dev', 'project/project-id': 'jcv-dev-joyce-20260605' }, files: Object.entries(originals).map(([p, value]) => {
    const raw = Buffer.from(typeof value === 'string' ? value : JSON.stringify(value))
    return { path: p, bytes: raw.length, sha256: sha(raw), base64: raw.toString('base64') }
  }) }
  const original = s.files.find(r => r.path.includes('/research/'))
  addJson(s, 'ep68/cowork/brief.research.json', { episode: 'ep68', air_date: packet.air_date, slot_type: 'fri', phase: 'research', required_inputs: [
    { role: 'research_news', path: original.path, bytes: original.bytes, sha256: original.sha256 },
  ] })
  return s
}
function run(s, options = {}) {
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'drive-session-'))
  const out = path.join(parent, 'session')
  try { return options.inspect ? options.inspect(buildSession({ snapshot: s, out, dataAsOf: packet.data_as_of, ...options }), out) : buildSession({ snapshot: s, out, dataAsOf: packet.data_as_of, ...options }) }
  finally { fs.rmSync(parent, { recursive: true, force: true }) }
}
const registryContract = JSON.parse(fs.readFileSync(new URL('./lib/fixtures/friday-brief-registry-publish.json', import.meta.url)))
for (const spec of registryContract.cases.filter(spec => !spec.omit_bytes)) {
  test(`packet registry binding: ${spec.name}`, () => {
    const edits = (value, changes = []) => {
      for (const change of changes) {
        const parent = change.slice(0, -2).reduce((value, key) => value[key], value)
        parent[change.at(-2)] = change.at(-1)
      }
    }
    const before = structuredClone(registryContract.registry); edits(before, spec.before)
    const bound = Buffer.from(`${JSON.stringify(before, null, 2)}\n${spec.before_suffix ?? ''}`)
    const current = structuredClone(before); edits(current, spec.after)
    const raw = Buffer.from(`${JSON.stringify(current, null, spec.after_indent ?? 2)}\n${spec.after_suffix ?? ''}`)
    const s = snapshot()
    const row = s.files.find(row => row.path === 'episode-registry.json')
    Object.assign(row, { base64: raw.toString('base64'), bytes: raw.length, sha256: sha(raw) })
    s.registry_entry = current.episodes.ep68; s.active_episode = current.active_episode
    const ref = { role: 'episode_registry', path: row.path, sha256: spec.sha_override ?? sha(bound), bytes: bound.length + (spec.bytes_delta ?? 0) }
    setBrief(s, { ...readBrief(s), air_date: before.episodes.ep68.air_date, slot_type: before.episodes.ep68.slot_type,
      required_inputs: [...readBrief(s).required_inputs, ref] })
    if (!spec.accepted) {
      assert.throws(() => run(s, { dataAsOf: current.episodes.ep68.air_date }), /REQUIRED_RESEARCH_RAW_BINDING_MISMATCH|CURRENT_WRITABLE_FORMAL_EPISODE_REQUIRED|PACKET_DATE_OR_WEEKDAY_MISMATCH|RESEARCH_BRIEF_IDENTITY_OR_INPUTS_MISMATCH/u)
      return
    }
    run(s, { inspect(result) {
      assert.equal(result.status, 'READY')
      assert.equal(result.core_ready, true)
      assert.equal(result.bound_input_count, 2)
      const manifest = JSON.parse(fs.readFileSync(result.manifest))
      const emitted = manifest.files.find(row => row.source === 'episode-registry.json')
      assert.deepEqual(fs.readFileSync(emitted.local_path), raw)
      assert.equal(emitted.sha256, sha(raw))
      const brief = manifest.files.find(row => row.source === 'ep68/cowork/brief.research.json')
      assert.deepEqual(JSON.parse(fs.readFileSync(brief.local_path)).required_inputs.at(-1), ref)
    } })
  })
}
test('packet binds exact card inventory and preserves research readiness when materials are missing', () => {
  run(snapshot(), { inspect(result) {
    const manifest = JSON.parse(fs.readFileSync(result.manifest))
    assert.equal(manifest.core_ready, true)
    assert.equal(manifest.ready, true)
    assert.ok(manifest.card_materials, JSON.stringify(manifest.card_materials_gaps))
    const binding = manifest.card_materials
    const raw = fs.readFileSync(binding.local_path)
    assert.equal(binding.folder_path, 'card-materials/ep68/originals')
    assert.equal(binding.local_path, path.join(path.dirname(result.manifest), 'cards/card-materials/ep68/originals/card-materials-manifest.json'))
    assert.equal(raw.length, binding.bytes)
    assert.equal(sha(raw), binding.sha256)
    const cards = JSON.parse(raw)
    assert.equal(cards.episode, manifest.episode)
    assert.equal(cards.slot, 'fri')
    assert.equal(cards.complete, false)
    assert.ok(manifest.card_materials_gaps.length)
    assert.ok(manifest.gaps.some(gap => gap.startsWith('card-materials: ')))
    for (const row of cards.files) assert.equal(sha(fs.readFileSync(row.local_path)), row.sha256)
    assert.match(fs.readFileSync(manifest.files.at(-2).local_path, 'utf8'), /card-materials\/ep68/)
    assert.equal(manifest.files.at(-1).publish_last, true)
  } })
})
test('card plan identity errors keep research packet; ambiguous predecessor remains a hard stop', () => {
  for (const fault of ['identity', 'ambiguous']) {
    const s = snapshot()
    const registry = JSON.parse(Buffer.from(s.files[0].base64, 'base64'))
    if (fault === 'identity') registry.episodes.ep68.episode = 999
    else registry.episodes.ep64 = { episode: 64, air_date: '2026-10-23', slot_type: 'fri', status: 'published' }
    s.registry_entry = registry.episodes.ep68
    s.files.shift(); addJson(s, 'episode-registry.json', registry)
    if (fault === 'ambiguous') {
      assert.throws(() => run(s), /上一個週五.*同一天/u)
      continue
    }
    run(s, { inspect(result) {
      const m = JSON.parse(fs.readFileSync(result.manifest))
      assert.equal(result.core_ready, true)
      assert.equal(m.card_materials, undefined)
      assert.ok(m.card_materials_gaps.some(gap => gap.includes('CARD_PLAN_ERROR')))
      assert.match(fs.readFileSync(m.files.at(-2).local_path, 'utf8'), /CARD_PLAN_ERROR/u)
      assert.deepEqual(JSON.parse(fs.readFileSync(m.files.at(-1).local_path)), packet)
    } })
  }
})
test('card writer error keeps research packet and records final readiness gap', () => {
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'drive-session-card-error-'))
  const out = path.join(parent, 'session')
  const original = fs.mkdirSync
  fs.mkdirSync = function (target, ...args) {
    if (target === path.join(out, 'cards')) throw Error('SYNTHETIC_CARD_WRITE_FAILURE')
    return original.call(this, target, ...args)
  }
  try {
    const result = buildSession({ snapshot: snapshot(), out, dataAsOf: packet.data_as_of })
    const m = JSON.parse(fs.readFileSync(result.manifest))
    assert.equal(result.core_ready, true)
    assert.equal(m.card_materials, undefined)
    for (const value of [result, m, JSON.parse(fs.readFileSync(path.join(out, 'readiness.json')))])
      assert.ok(value.card_materials_gaps.some(gap => /CARD_PLAN_ERROR.*SYNTHETIC_CARD_WRITE_FAILURE/u.test(gap)))
    assert.deepEqual(JSON.parse(fs.readFileSync(m.files.at(-1).local_path)), packet)
  } finally { fs.mkdirSync = original; fs.rmSync(parent, { recursive: true, force: true }) }
})
test('five-field contract rejects extra, empty, impossible dates and wrong weekdays', () => {
  assert.deepEqual(validatePacket(packet), packet)
  for (const bad of [{ ...packet, nonce: 'x' }, { ...packet, phase: '' }, { ...packet, air_date: '2026-02-30' }, { ...packet, slot: 'wed' }]) assert.throws(() => validatePacket(bad))
})
test('15:35 preclose packet uses the source-bound earlier data date without claiming today closed', () => {
  const s = snapshot()
  setBrief(s, { ...readBrief(s), data_as_of: '2026-10-29' })
  run(s, { dataAsOf: '2026-10-29', deadlineReached: true, inspect(result) {
    assert.equal(result.status, 'READY_PARTIAL')
    const m = JSON.parse(fs.readFileSync(result.manifest))
    assert.equal(JSON.parse(fs.readFileSync(m.files.at(-1).local_path)).data_as_of, '2026-10-29')
  } })
})
test('START-HERE names only selected prior actual transcripts with bound SHA and review status', () => {
  const s = snapshot()
  s.registry_entry.previous_published_episode = 'ep67'
  const registry = JSON.parse(Buffer.from(s.files[0].base64, 'base64'))
  registry.episodes.ep68.previous_published_episode = 'ep67'
  registry.episodes.ep67 = { air_date: '2026-10-28', slot_type: 'wed', status: 'published', previous_published_episode: 'ep66' }
  s.files.shift()
  s.files.unshift({ path: 'episode-registry.json', bytes: Buffer.byteLength(JSON.stringify(registry)), sha256: sha(JSON.stringify(registry)), base64: Buffer.from(JSON.stringify(registry)).toString('base64') })
  addJson(s, 'ep67/transcript-authority.json', { episode: 'ep67', generation: 1, selection: { path: 'ep67/transcript-selection.g1.json', sha256: sha('selection') } })
  addJson(s, 'ep67/transcript-selection.g1.json', { episode: 'ep67', review_status: 'human_reviewed', selected: { path: 'ep67/actual-transcript.md', sha256: sha('actual transcript'), bytes: 17 } })
  const selected = s.files.at(-1), selectionRaw = Buffer.from(selected.base64, 'base64')
  const pointer = s.files.at(-2), pointerValue = JSON.parse(Buffer.from(pointer.base64, 'base64'))
  pointerValue.selection.sha256 = sha(selectionRaw)
  const pointerRaw = Buffer.from(JSON.stringify(pointerValue)); pointer.base64 = pointerRaw.toString('base64'); pointer.bytes = pointerRaw.length; pointer.sha256 = sha(pointerRaw)
  const actual = Buffer.from('actual transcript')
  s.files.push({ path: 'ep67/actual-transcript.md', bytes: actual.length, sha256: sha(actual), base64: actual.toString('base64') })
  addJson(s, 'ep67/draft.md', 'old unselected script')
  run(s, { inspect(result) {
    const m = JSON.parse(fs.readFileSync(result.manifest))
    const note = fs.readFileSync(m.files.at(-2).local_path, 'utf8')
    assert.match(note, /ep67\/actual-transcript.md.*sha256=.*review_status=human_reviewed/u)
    assert.doesNotMatch(note, /ep67\/draft.md/u)
    assert.match(note, /ep66.*缺.*實錄/u)
  } })
})
test('START-HERE gates market narrative to air date 2026-11-02 onward and derives Friday inputs', () => {
  for (const date of ['2026-10-30', '2026-11-06']) {
    const s = snapshot()
    if (date !== packet.air_date) {
      s.registry_entry.air_date = date
      const registry = JSON.parse(Buffer.from(s.files[0].base64, 'base64'))
      registry.episodes.ep68.air_date = date
      s.files.shift(); addJson(s, 'episode-registry.json', registry)
      setBrief(s, { ...readBrief(s), air_date: date, data_as_of: packet.data_as_of })
    }
    run(s, { inspect(result) {
      const m = JSON.parse(fs.readFileSync(result.manifest))
      const note = fs.readFileSync(m.files.at(-2).local_path, 'utf8')
      if (date >= '2026-11-02') {
        assert.match(note, /14CwPIq1n58fOtDxBNmY9DWzhEWkAlOPz/u)
        assert.match(note, /最新週評.*檔名.*一句主命題/u)
        assert.match(note, /18:10.*官方/u)
      } else assert.doesNotMatch(note, /14CwPIq1n58fOtDxBNmY9DWzhEWkAlOPz|2026-11-02/u)
      assert.ok(note.includes(SLOT_ORIGINALS.fri.join('／')))
    } })
  }
})
test('Friday normal input emits byte-exact raw files and updates single pinned packet LAST', () => {
  run(snapshot(), { inspect(result, out) {
    assert.equal(result.status, 'READY')
    const m = JSON.parse(fs.readFileSync(result.manifest))
    assert.ok(m.files.every(f => f.folder_id === INBOX))
    const last = m.files.at(-1)
    assert.equal(last.file_id, PACKET_ID); assert.equal(last.operation, 'update'); assert.equal(last.publish_last, true)
    assert.deepEqual(JSON.parse(fs.readFileSync(last.local_path)), packet)
    for (const f of m.files) assert.equal(sha(fs.readFileSync(f.local_path)), f.sha256)
  } })
})
test('uploader manifest excludes the raw NN-snapshot and patrol-only history originals', () => {
  const s = snapshot()
  const sentinel = 'PATROL_ONLY_ORIGINAL_MUST_STAY_LOCAL'
  s.ig_publication_bindings = { files: [{ path: 'tools/biaotai-history.json', base64: Buffer.from(sentinel).toString('base64') }] }
  s.raw_snapshot_path = '01-snapshot.json'
  run(s, { inspect(result, out) {
    const manifest = JSON.parse(fs.readFileSync(result.manifest))
    assert.ok(manifest.files.every(row => !/\d+-snapshot\.json$/u.test(row.local_path)))
    for (const row of manifest.files) assert.ok(!fs.readFileSync(row.local_path, 'utf8').includes(sentinel))
    const material = JSON.parse(fs.readFileSync(manifest.card_materials.local_path))
    assert.ok(material.files.every(row => !/\d+-snapshot\.json$/u.test(row.source)))
    const uploader = fs.readFileSync(new URL('./drive-cycle.py', import.meta.url), 'utf8')
    assert.doesNotMatch(uploader, /NN-snapshot\.json|[0-9]{2}-snapshot\.json/u)
  } })
})
test('core ready with missing supplements is READY_PARTIAL and emits an uploadable packet with named gaps', () => {
  const s = snapshot(); s.files = s.files.filter(r => !r.path.endsWith('event-forward-register.json') && !r.path.endsWith('sector-board.json'))
  run(s, { inspect(result) {
    assert.equal(result.status, 'READY_PARTIAL')
    const manifest = JSON.parse(fs.readFileSync(result.manifest))
    assert.equal(manifest.ready, true); assert.equal(manifest.core_ready, true)
    assert.ok(result.gaps.some(gap => gap.includes('上週預告清單缺件：')))
    assert.ok(!result.gaps.some(gap => gap.includes('sector-board')))
    const note = fs.readFileSync(manifest.files.at(-2).local_path, 'utf8')
    assert.match(note, /未讀到：上週預告清單缺件：[\s\S]*ep66\/event-forward-register.json/)
    assert.deepEqual(JSON.parse(fs.readFileSync(manifest.files.at(-1).local_path)), packet)
  } })
})
test('missing research originals or brief ships bound raw materials with explicit research gap', () => {
  for (const missing of ['brief', 'research']) {
    const s = snapshot()
    s.files = s.files.filter(r => missing === 'brief' ? !r.path.endsWith('brief.research.json') : !r.path.includes('/research/'))
    for (const deadlineReached of [false, true]) run(s, { deadlineReached, inspect(result) {
      assert.equal(result.status, deadlineReached ? 'READY_PARTIAL' : 'NOT_READY')
      assert.equal(result.research_ready, false)
      if (!deadlineReached) { assert.equal(result.manifest, null); return }
      const manifest = JSON.parse(fs.readFileSync(result.manifest))
      assert.equal(manifest.research_ready, false)
      assert.ok(result.core_gaps.length)
      assert.equal(manifest.files.at(-1).publish_last, true)
    } })
  }
  const empty = snapshot(); empty.files = empty.files.filter(r => r.path === 'episode-registry.json')
  assert.equal(run(empty, { deadlineReached: true }).status, 'STOPPED')
})
test('brief method and code inputs handled outside the formal raw reader do not delay a bound packet', () => {
  const s = snapshot()
  setBrief(s, { ...readBrief(s), required_inputs: [
    ...readBrief(s).required_inputs,
    { role: 'editorial_method', path: 'editorial-method.md', bytes: 10, sha256: 'a'.repeat(64) },
    { role: 'episode_types', path: 'tools/episode-types.json', bytes: 10, sha256: 'b'.repeat(64) },
  ] })
  assert.equal(run(s).status, 'READY')
})
test('raw tampering, path traversal, wrong active episode and published episode stop', () => {
  const corrupt = snapshot(); corrupt.files[1].sha256 = '0'.repeat(64); assert.throws(() => run(corrupt))
  const escape = snapshot(); escape.files[1].path = '../private'; assert.throws(() => run(escape))
  const other = snapshot(); other.active_episode = 'ep69'; assert.throws(() => run(other))
  const published = snapshot(); published.registry_entry.status = 'published'; assert.throws(() => run(published))
})
test('historical incomplete replay stays in explicit dryrun folder; test inbox is never a target', () => {
  const s = snapshot(); s.files = s.files.filter(r => !r.path.endsWith('event-forward-register.json'))
  run(s, { dryrun: true, inspect(result) {
    assert.equal(result.status, 'DRYRUN_INCOMPLETE')
    const m = JSON.parse(fs.readFileSync(result.manifest))
    assert.ok(m.files.every(f => f.folder_id === DRYRUN && f.folder_id !== '1VU0wOKFfaPaPNpw1IZ3250recfAehnoV' && !f.file_id))
  } })
})
test('stale optional weekly source warns while Friday sector-board is not required', () => {
  const s = snapshot()
  s.files.find(r => r.path.endsWith('-data.csv')).path = 'ep68/weekly-scorecard-2025-10-30-data.csv'
  assert.equal(run(s).status, 'READY_PARTIAL')
  const noBoard = snapshot(); noBoard.files = noBoard.files.filter(r => !r.path.endsWith('sector-board.json'))
  assert.equal(run(noBoard).status, 'READY')
})
test('method plan only proposes same-ID conditional updates in the method folder', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'drive-method-'))
  try {
    for (const name of ['editorial-method.md', 'voice-profile-奎叔.md', 'voice-lexicon-奎叔.md', 'audience-and-tone.md', 'pre-write-transcript-review.md']) fs.writeFileSync(path.join(root, name), 'method original\n')
    fs.cpSync(new URL('../method/', import.meta.url), path.join(root, 'method'), { recursive: true })
    run(snapshot(), { methodRoot: root, inspect(result) {
      const manifest = JSON.parse(fs.readFileSync(result.manifest))
      assert.equal(manifest.method_candidates.length, 8)
      assert.deepEqual(manifest.method_candidates.slice(-3).map(item => item.file_name), ['app-card-rules.md', 'app-writing-rules.md', 'delivery-contract.md'])
      for (const item of manifest.method_candidates) {
        assert.equal(item.folder_id, '1q6b1oHfy5TIWzmNdjYgRBDqY4B_9tqWW')
        assert.equal(item.operation, 'update_existing_id_only_if_raw_sha_differs')
        assert.equal(item.sha256, sha(fs.readFileSync(item.local_path)))
      }
      assert.equal(manifest.files.at(-2).file_name, 'START-HERE-EP68.md')
      assert.equal(manifest.files.at(-2).operation, 'update_or_create_unique')
    } })
  } finally { fs.rmSync(root, { recursive: true, force: true }) }
})

function addJson(s, relative, value) {
  const raw = Buffer.from(JSON.stringify(value))
  s.files.push({ path: relative, bytes: raw.length, sha256: sha(raw), base64: raw.toString('base64') })
}
function readBrief(s) { return JSON.parse(Buffer.from(s.files.find(row => row.path.endsWith('brief.research.json')).base64, 'base64')) }
function setBrief(s, value) {
  const row = s.files.find(row => row.path.endsWith('brief.research.json'))
  const raw = Buffer.from(JSON.stringify(value))
  Object.assign(row, { bytes: raw.length, sha256: sha(raw), base64: raw.toString('base64') })
}
function withBrief() {
  const s = snapshot(), original = s.files.find(r => r.path.includes('/research/'))
  setBrief(s, { episode: 'ep68', air_date: packet.air_date, slot_type: 'fri', phase: 'research', required_inputs: [
    { role: 'research_news', path: original.path, bytes: original.bytes, sha256: original.sha256 },
    { role: 'research_news_source_2', path: 'data/raw/missing.txt', bytes: 4, sha256: sha('news') },
  ] })
  return s
}
test('brief required research inputs control research readiness; raw materials ship with gaps', () => {
  assert.equal(run(withBrief()).status, 'NOT_READY')
  run(withBrief(), { deadlineReached: true, inspect(result) {
    assert.equal(result.status, 'READY_PARTIAL'); assert.equal(result.core_ready, false)
    assert.match(result.core_basis, /brief.research.json:required_inputs/)
    const manifest = JSON.parse(fs.readFileSync(result.manifest))
    assert.equal(manifest.ready, true); assert.equal(manifest.deadline_reached, true)
    assert.match(fs.readFileSync(manifest.files.at(-2).local_path, 'utf8'), /研究原件齊備=false[\s\S]*data\/raw\/missing.txt/)
  } })
  const complete = withBrief(); addJson(complete, 'data/raw/missing.txt', 'news')
  // required refs are raw bytes, not reserialized text.
  const row = complete.files.at(-1), raw = Buffer.from('news')
  Object.assign(row, { bytes: raw.length, sha256: sha(raw), base64: raw.toString('base64') })
  assert.equal(run(complete).status, 'READY')
})
test('brief identity or bound bytes mismatch is an error even at cutoff', () => {
  const stale = withBrief()
  const row = stale.files.find(r => r.path.endsWith('brief.research.json'))
  const value = JSON.parse(Buffer.from(row.base64, 'base64')); value.episode = 'ep67'
  const raw = Buffer.from(JSON.stringify(value)); Object.assign(row, { bytes: raw.length, sha256: sha(raw), base64: raw.toString('base64') })
  assert.throws(() => run(stale, { deadlineReached: true }), /RESEARCH_BRIEF_IDENTITY/)
  const changed = withBrief(), original = changed.files.find(r => r.path.includes('/research/'))
  const revised = Buffer.from('changed'); Object.assign(original, { bytes: revised.length, sha256: sha(revised), base64: revised.toString('base64') })
  assert.throws(() => run(changed, { deadlineReached: true }), /REQUIRED_RESEARCH_RAW_BINDING/)
})

test('empty brief never claims research ready while raw materials still ship', () => {
  const s = snapshot()
  setBrief(s, { episode: 'ep68', air_date: packet.air_date, slot_type: 'fri', phase: 'research', required_inputs: [] })
  assert.equal(run(s).status, 'NOT_READY')
  const result = run(s, { deadlineReached: true })
  assert.equal(result.status, 'READY_PARTIAL'); assert.equal(result.bound_input_count, 0); assert.equal(result.core_ready, false); assert.equal(result.research_ready, false)
})

// The prior Friday is a registry identity, never a row-order tie breaker.
test('missing previous Friday inputs remain named gaps while available materials ship', () => {
  for (const name of ['published-calls.json','frozen-calls.json','forecast-contracts.json']) {
    const s = snapshot(); s.files = s.files.filter(row => row.path !== `ep66/${name}`)
    const before = run(s), cutoff = run(s, { deadlineReached: true })
    assert.equal(before.status, 'NOT_READY'); assert.equal(cutoff.status, 'READY_PARTIAL'); assert.equal(cutoff.research_ready, false)
    assert.equal(cutoff.core_ready, false); assert.ok(cutoff.manifest)
    assert.ok(cutoff.core_gaps.some(gap => gap.includes(`ep66/${name}`)))
  }
  for (const invalid of [null, []]) {
    const s = snapshot(); s.files = s.files.filter(row => row.path !== 'ep66/published-calls.json')
    addJson(s, 'ep66/published-calls.json', invalid)
    const cutoff = run(s, { deadlineReached: true })
    assert.equal(cutoff.status, 'READY_PARTIAL'); assert.ok(cutoff.core_gaps.some(gap => gap.includes('published-calls.json')))
  }
})
test('previous R075 recorded source has no legacy frozen/contract requirement', () => {
  const s = snapshot()
  s.files = s.files.filter(row => !['ep66/published-calls.json','ep66/frozen-calls.json','ep66/forecast-contracts.json'].includes(row.path))
  addJson(s, 'ep66/published-calls.json', { episode: 'EP66', source: 'owner-ruled-card', verdict_source: 'recorded' })
  run(s, { deadlineReached: true, inspect(result) {
    assert.equal(result.core_ready, true)
    assert.equal(result.core_gaps.some(gap => /ep66\/(frozen|forecast)/u.test(gap)), false)
  } })
})
test('Friday packet refuses ambiguous prior Friday even at cutoff', () => {
  const s = snapshot()
  const registryRow = s.files.find(row => row.path === 'episode-registry.json')
  const registry = JSON.parse(Buffer.from(registryRow.base64, 'base64'))
  registry.episodes.ep66.episode = 66
  registry.episodes.ep65 = { ...registry.episodes.ep66, episode: 65 }
  const raw = Buffer.from(JSON.stringify(registry))
  Object.assign(registryRow, { base64: raw.toString('base64'), bytes: raw.length, sha256: sha(raw) })
  assert.throws(() => run(s), /上一個週五.*同一天/u)
  assert.throws(() => run(s, { deadlineReached: true }), /上一個週五.*同一天/u)
})

for (const mode of ['missing', 'header', 'body-hash']) test(`method ${mode} is a gap only for absent originals; invalid versions stop`, () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'drive-rule-stop-'))
  try {
    for (const name of ['editorial-method.md', 'voice-profile-奎叔.md', 'voice-lexicon-奎叔.md', 'audience-and-tone.md', 'pre-write-transcript-review.md']) fs.writeFileSync(path.join(root, name), 'method original\n')
    fs.cpSync(new URL('../method/', import.meta.url), path.join(root, 'method'), { recursive: true })
    const target = path.join(root, 'method/app-card-rules.md')
    if (mode === 'missing') fs.unlinkSync(target)
    else if (mode === 'body-hash') fs.appendFileSync(target, 'uncommitted rule drift')
    else fs.writeFileSync(target, fs.readFileSync(target, 'utf8').split('\n').slice(1).join('\n'))
    const out = path.join(root, 'out')
    if (mode === 'missing') {
      const result = buildSession({ snapshot: snapshot(), out, dataAsOf: packet.data_as_of, methodRoot: root })
      assert.equal(result.research_ready, false)
      const manifest = JSON.parse(fs.readFileSync(result.manifest))
      const first = fs.readFileSync(manifest.files.at(-2).local_path, 'utf8').split('## 本集固定單元')[0]
      assert.match(first, /app-card-rules.md.*原件缺檔/u)
      assert.equal(manifest.method_candidates.some(row => row.file_name === 'app-card-rules.md'), false)
    } else {
      assert.throws(() => buildSession({ snapshot: snapshot(), out, dataAsOf: packet.data_as_of, methodRoot: root }))
      assert.equal(fs.existsSync(path.join(out, 'upload-manifest.json')), false)
    }
  } finally { fs.rmSync(root, { recursive: true, force: true }) }
})

test('Wednesday numeric and canonical episode IDs refer to the same sector board only', () => {
  for (const boardEpisode of [69, 'ep69', 68, '69', 'ep068']) {
    const s = snapshot()
    s.episode = s.active_episode = 'ep69'
    s.registry_entry = { episode: 69, air_date: '2026-11-04', slot_type: 'wed', status: 'in_production' }
    s.files = s.files.filter(row => row.path !== 'episode-registry.json').map(row => ({ ...row, path: row.path.replace(/^ep68/u, 'ep69') }))
    addJson(s, 'episode-registry.json', { active_episode: 'ep69', episodes: { ep69: s.registry_entry } })
    const brief = s.files.find(r => r.path === 'ep69/cowork/brief.research.json')
    const b = JSON.parse(Buffer.from(brief.base64, 'base64')); b.episode = 'ep69'; b.air_date = '2026-11-04'; b.slot_type = 'wed'
    b.required_inputs.forEach(r => { r.path = r.path.replace(/^ep68/u, 'ep69') })
    s.files = s.files.filter(r => r !== brief && r.path !== 'ep69/sector-board.json')
    addJson(s, 'ep69/cowork/brief.research.json', b)
    addJson(s, 'ep69/sector-board.json', { episode: boardEpisode, window: { as_of: '2026-11-04' } })
    run(s, { dataAsOf: '2026-11-04', inspect(result) {
      assert.equal(result.other_gaps.some(gap => gap.startsWith('ep69/sector-board.json:')), ![69, 'ep69'].includes(boardEpisode))
    } })
  }
})

test('Friday first -> supplement exports only new originals, pins episode and preserves all first bytes', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'friday-two-feeds-'))
  try {
    const s = snapshot(); s.files = s.files.filter(r => !r.path.endsWith('brief.research.json'))
    addJson(s, 'ep66/每週台股大小事/card-data.json', { events: [{ date: '2026-10-26', event_id: 'original-preview' }] })
    const first = buildSession({ snapshot: s, out: path.join(root, 'first'), dataAsOf: packet.data_as_of, deadlineReached: true })
    const m1 = JSON.parse(fs.readFileSync(first.manifest))
    const before = new Map(m1.files.map(r => [r.local_path, fs.readFileSync(r.local_path)]))
    assert.equal(first.research_ready, false)
    assert.ok(first.material_originals.includes('ep66/每週台股大小事/card-data.json'))
    assert.ok(first.material_originals.includes('ep68/每週台股大小事/calendar.json'))
    const note1 = fs.readFileSync(m1.files.at(-2).local_path, 'utf8')
    for (const unit of JSON.parse(fs.readFileSync(new URL('./episode-types.json', import.meta.url))).types.fri.fixed_units)
      assert.ok(note1.indexOf(unit.label) > note1.indexOf('## 本次缺件'))
    addJson(s, 'ep68/new-postclose.json', { source: 'SYNTHETIC', received_at: '2026-10-30T18:40:00+08:00' })
    const old = s.files.find(r => r.path.includes('/research/'))
    const changed = Buffer.from('{"source":"changed but withheld"}')
    Object.assign(old, { bytes: changed.length, sha256: sha(changed), base64: changed.toString('base64') })
    addJson(s, 'ep68/cowork/brief.research.json', { episode: 'ep68', air_date: packet.air_date, slot_type: 'fri', phase: 'research', required_inputs: [{ path: old.path, bytes: old.bytes, sha256: old.sha256 }] })
    const second = buildSession({ snapshot: s, out: path.join(root, 'second'), dataAsOf: packet.data_as_of, feedNumber: 2, previousManifest: m1 })
    const m2 = JSON.parse(fs.readFileSync(second.manifest))
    assert.equal(second.research_ready, false)
    assert.ok(second.core_gaps.some(gap => gap.includes('首批已有研究來源變更')))
    assert.deepEqual(m2.files.filter(r => !r.publish_last && r.source !== 'generated routing note').map(r => r.source), ['ep68/new-postclose.json', 'ep68/cowork/brief.research.json'])
    assert.equal(m2.card_materials, undefined)
    assert.deepEqual(m2.method_candidates, [])
    assert.equal(m2.files.at(-2).file_name, 'START-HERE-EP68-feed-2.md')
    assert.equal(m2.files.at(-2).operation, 'upload_or_reuse_exact')
    assert.deepEqual(JSON.parse(fs.readFileSync(m2.files.at(-1).local_path)), { ...packet, feed_number: 2 })
    const note2 = fs.readFileSync(m2.files.at(-2).local_path, 'utf8')
    assert.match(note2, /18:40 第 2 次補料多半趕不上錄音/u)
    assert.match(note2, /already delivered; changed bytes withheld/u)
    assert.match(note2, /本次不重交卡料，沿第 1 次/u)
    assert.doesNotMatch(note2, /卡料規劃.*失敗|卡料完整=false/u)
    for (const row of m2.files) assert.equal(sha(fs.readFileSync(row.local_path)), row.sha256)
    for (const [file, raw] of before) assert.deepEqual(fs.readFileSync(file), raw)
    assert.throws(() => buildSession({ snapshot: s, out: path.join(root, 'bad'), dataAsOf: packet.data_as_of, feedNumber: 2, previousManifest: { ...m1, episode: 'ep70' } }), /FIRST_FEED_MANIFEST_REQUIRED/u)
  } finally { fs.rmSync(root, { recursive: true, force: true }) }
})

test('Friday feed_number is an optional closed extension; Wednesday and legacy packets retain five fields', () => {
  const { feed_number, ...legacy } = packet
  assert.deepEqual(validatePacket(legacy), legacy)
  assert.deepEqual(validatePacket({ ...legacy, feed_number: 2 }), { ...legacy, feed_number: 2 })
  for (const value of [0, 3, '2', true, null]) assert.throws(() => validatePacket({ ...legacy, feed_number: value }))
  assert.throws(() => validatePacket({ episode: 'ep69', air_date: '2026-11-04', slot: 'wed', data_as_of: '2026-11-04', phase: 'writing', feed_number: 1 }))
})


test('Wednesday previous preview uses the latest published Wednesday and reports same-date ambiguity', () => {
  for (const ambiguous of [false, true]) for (const reverse of [false, true]) {
    const entry = { episode: 71, air_date: '2026-11-11', slot_type: 'wed', status: 'in_production' }
    const pairs = [['ep71', entry], ['ep69', { episode: 69, air_date: '2026-11-04', slot_type: 'wed', status: 'published' }],
      ['ep67', { episode: 67, air_date: ambiguous ? '2026-11-04' : '2026-10-28', slot_type: 'wed', status: 'published' }]]
    const registry = { active_episode: 'ep71', episodes: Object.fromEntries(reverse ? pairs.reverse() : pairs) }
    const s = { episode: 'ep71', active_episode: 'ep71', registry_entry: entry, at_utc: '2026-11-11T08:30:00Z',
      identity: { 'instance/name': 'jcv-dev', 'project/project-id': 'jcv-dev-joyce-20260605' }, files: [] }
    addJson(s, 'episode-registry.json', registry)
    for (const ep of ['ep69', 'ep67']) addJson(s, ep + '/event-forward-register.json', { events: [] })
    run(s, { dataAsOf: '2026-11-11', deadlineReached: true, inspect(result) {
      if (ambiguous) {
        assert.ok(result.other_gaps.some(gap => gap.includes('同日多集歧義')))
        assert.ok(!result.material_originals.some(name => name.endsWith('event-forward-register.json')))
      } else {
        assert.ok(result.material_originals.includes('ep69/event-forward-register.json'))
        assert.ok(!result.material_originals.includes('ep67/event-forward-register.json'))
      }
    } })
  }
})

test('Wednesday waits for core or cutoff then ships available material even without bound inputs', () => {
  for (const missing of ['none', 'brief', 'raw', 'one-of-two']) for (const deadlineReached of [false, true]) {
    const s = snapshot(), date = '2026-11-04'
    const registry = JSON.parse(Buffer.from(s.files.find(row => row.path === 'episode-registry.json').base64, 'base64'))
    registry.episodes.ep68.air_date = date; registry.episodes.ep68.slot_type = 'wed'
    s.registry_entry = registry.episodes.ep68
    s.files = s.files.filter(row => row.path !== 'episode-registry.json' && !row.path.includes('calendar') && !row.path.includes('weekly-scorecard-2026-10-30-data'))
    addJson(s, 'episode-registry.json', registry)
    addJson(s, 'ep68/weekly-scorecard-2026-11-04-data.json', {})
    for (const [relative, value] of [['ep68/sector-board.json', { episode: 'ep68', window: { as_of: date } }],
      ['ep68/weekly-scorecard-delivery.json', { episode: 'ep68', window: { end: date } }]]) {
      s.files = s.files.filter(row => row.path !== relative); addJson(s, relative, value)
    }
    const brief = readBrief(s); brief.air_date = date; brief.slot_type = 'wed'
    if (missing === 'one-of-two') brief.required_inputs.push({ path: 'ep68/missing.json', bytes: 1, sha256: sha('x') })
    setBrief(s, brief)
    if (missing === 'brief') s.files = s.files.filter(row => !row.path.endsWith('brief.research.json'))
    if (missing === 'raw') s.files = s.files.filter(row => !row.path.includes('/research/'))
    const result = run(s, { dataAsOf: date, deadlineReached })
    const ready = result.material_count > 0 && ((result.core_ready && result.bound_input_count > 0) || deadlineReached)
    assert.equal(Boolean(result.manifest), ready)
    assert.equal(result.status, ready ? (missing === 'none' ? 'READY' : 'READY_PARTIAL') : deadlineReached ? 'STOPPED' : 'NOT_READY')
    assert.ok(result.other_gaps.some(gap => gap.startsWith('下週行事曆原件缺件')))
  }
})

test('JP54 EP73 first screen names research and card omissions before fixed units', () => {
  const s = snapshot(), episode = 'ep73', date = '2026-11-18'
  s.episode = s.active_episode = episode
  s.registry_entry = { episode: 73, air_date: date, slot_type: 'wed', status: 'in_production' }
  s.files = []
  addJson(s, 'episode-registry.json', { active_episode: episode, episodes: { [episode]: s.registry_entry } })
  addJson(s, 'ep73/holdings-source.md', { fixture: '測試原件，不含真交易' })
  assert.equal(run(s, { dataAsOf: date }).status, 'NOT_READY')
  run(s, { dataAsOf: date, deadlineReached: true, inspect(result) {
    assert.equal(result.status, 'READY_PARTIAL')
    assert.equal(result.research_ready, false)
    const manifest = JSON.parse(fs.readFileSync(result.manifest))
    const note = fs.readFileSync(manifest.files.find(row => row.source === 'generated routing note').local_path, 'utf8')
    const first = note.split('## 固定單元必備原件')[0]
    assert.match(first, /brief.research.json/u)
    for (const gap of result.card_materials_gaps) assert.ok(first.includes(gap), gap)
    assert.equal(manifest.files.at(-1).publish_last, true)
  } })
  s.files = s.files.filter(row => row.path === 'episode-registry.json')
  assert.equal(run(s, { dataAsOf: date, deadlineReached: true }).status, 'STOPPED')
})

// JP-41: an extension compares lower-cased; presentation brief inputs (C-P4-01) never become upload rows.
function addRaw(s, relative, raw) {
  raw = Buffer.from(raw)
  s.files = s.files.filter(row => row.path !== relative)
  s.files.push({ path: relative, bytes: raw.length, sha256: sha(raw), base64: raw.toString('base64') })
  return { path: relative, bytes: raw.length, sha256: sha(raw) }
}
test('JP-41 upper-case research originals ship under their own names with lower-case MIME; .CSV scorecard is not missing', () => {
  const s = snapshot()
  s.files = s.files.filter(row => row.path !== 'ep68/weekly-scorecard-2026-10-30-data.csv')
  addRaw(s, 'ep68/weekly-scorecard-2026-10-30-data.CSV', 'code,day\n2330,2026-10-30(Fri)\n')
  const refs = [addRaw(s, 'ep68/research/2026Q3 法說會.PDF', '%PDF-1.7'), addRaw(s, 'ep68/research/筆記.MD', '# n'),
    addRaw(s, 'ep68/research/明細.CSV', 'a\n'), addRaw(s, 'ep68/research/買賣超.JSON', '{}')]
  setBrief(s, { ...readBrief(s), required_inputs: [...readBrief(s).required_inputs, ...refs.map((ref, n) => ({ role: 'r' + n, ...ref }))] })
  run(s, { inspect(result) {
    assert.equal(result.status, 'READY', JSON.stringify(result.gaps))
    assert.ok(!result.gaps.some(gap => gap.includes('json|csv: missing')))
    const manifest = JSON.parse(fs.readFileSync(result.manifest))
    const mime = Object.fromEntries(manifest.files.map(row => [row.source, [row.mime_type, row.file_name]]))
    assert.equal(mime['ep68/research/2026Q3 法說會.PDF'][0], 'application/pdf')
    assert.match(mime['ep68/research/2026Q3 法說會.PDF'][1], /\.PDF$/u)
    assert.equal(mime['ep68/research/筆記.MD'][0], 'text/markdown')
    assert.equal(mime['ep68/research/明細.CSV'][0], 'text/csv')
    assert.equal(mime['ep68/research/買賣超.JSON'][0], 'application/json')
    assert.equal(mime['ep68/weekly-scorecard-2026-10-30-data.CSV'][0], 'text/csv')
  } })
})
test('JP-41 presentation brief inputs are listed not transported and never become upload rows, even when the snapshot carries their bytes', () => {
  const baseline = run(snapshot())
  const s = snapshot()
  const deck = addRaw(s, 'ep68/research/法說會 Deck.PPTX', 'PK deck')
  const old = { path: 'ep68/research/old.ppt', bytes: 3, sha256: 'c'.repeat(64) }
  setBrief(s, { ...readBrief(s), required_inputs: [...readBrief(s).required_inputs, { role: 'deck', ...deck }, { role: 'old', ...old }] })
  s.not_transported = [deck.path, old.path]  // the reader checked both and left them unread
  run(s, { inspect(result) {
    assert.equal(result.status, baseline.status)
    assert.equal(result.bound_input_count, baseline.bound_input_count)
    assert.deepEqual(result.not_transported, [deck.path, old.path])
    const manifest = JSON.parse(fs.readFileSync(result.manifest))
    assert.deepEqual(manifest.not_transported, [deck.path, old.path])
    assert.ok(!manifest.files.some(row => /\.pptx?$/iu.test(row.source) || /\.pptx?$/iu.test(row.file_name)), JSON.stringify(manifest.files.map(r => r.source)))
    const material = JSON.parse(fs.readFileSync(manifest.card_materials.local_path))
    assert.ok(!material.files.some(row => /\.pptx?$/iu.test(row.source)))
    const note = fs.readFileSync(manifest.files.at(-2).local_path, 'utf8')
    assert.match(note, /未傳原件（簡報，C-P4-01）\n- ep68\/research\/法說會 Deck\.PPTX\n- ep68\/research\/old\.ppt/u)
  } })
})
test('JP-41 unselected previous .MD/.TXT scripts are dropped like .md/.txt; the selected .MD transcript ships', () => {
  const s = snapshot()
  s.registry_entry.previous_published_episode = 'ep67'
  const registry = JSON.parse(Buffer.from(s.files[0].base64, 'base64'))
  registry.episodes.ep68.previous_published_episode = 'ep67'
  registry.episodes.ep67 = { air_date: '2026-10-28', slot_type: 'wed', status: 'published', previous_published_episode: 'ep66' }
  s.files.shift()
  s.files.unshift({ path: 'episode-registry.json', bytes: Buffer.byteLength(JSON.stringify(registry)), sha256: sha(JSON.stringify(registry)), base64: Buffer.from(JSON.stringify(registry)).toString('base64') })
  const actual = addRaw(s, 'ep67/actual-transcript.MD', 'actual transcript')
  const selection = addRaw(s, 'ep67/transcript-selection.g1.json', JSON.stringify({ episode: 'ep67', review_status: 'human_reviewed', selected: actual }))
  addRaw(s, 'ep67/transcript-authority.json', JSON.stringify({ episode: 'ep67', generation: 1, selection: { path: selection.path, sha256: selection.sha256 } }))
  for (const name of ['draft.MD', 'broadcast-script.TXT', 'transcript.Md', 'published-transcript.txt']) addRaw(s, 'ep67/' + name, 'old unselected ' + name)
  addRaw(s, 'ep67/Draft.md', 'not a script name: the name itself is never case-folded')
  run(s, { inspect(result) {
    const manifest = JSON.parse(fs.readFileSync(result.manifest))
    const sources = manifest.files.map(row => row.source)
    assert.ok(sources.includes('ep67/actual-transcript.MD'))
    assert.equal(manifest.files.find(row => row.source === 'ep67/actual-transcript.MD').mime_type, 'text/markdown')
    for (const name of ['draft.MD', 'broadcast-script.TXT', 'transcript.Md', 'published-transcript.txt']) assert.ok(!sources.includes('ep67/' + name), name)
    assert.ok(sources.includes('ep67/Draft.md'))
  } })
})
test('JP-41 a presentation the reader did not verify is a missing original, never NOT_TRANSPORTED', () => {
  const s = snapshot()
  const deck = { path: 'ep68/research/deck.PPTX', bytes: 3, sha256: 'b'.repeat(64) }
  setBrief(s, { ...readBrief(s), required_inputs: [...readBrief(s).required_inputs, { role: 'deck', ...deck }] })
  for (const listed of [undefined, [], ['ep68/research/other.pptx']]) {
    s.not_transported = listed
    const result = run(s)
    assert.equal(result.status, 'NOT_READY')
    assert.deepEqual(result.not_transported, [])
    assert.ok(result.core_gaps.includes('ep68/research/deck.PPTX: presentation original not verified by the formal reader'), JSON.stringify(result.core_gaps))
  }
})
test('JP-41 Friday sector-board is routed outside the packet whatever the case of its extension', () => {
  for (const name of ['ep68/sector-board.json', 'ep68/sector-board.JSON', 'ep68/sector-board.Json']) assert.equal(routedOutsidePacket(name, 'ep68', 'fri'), true, name)
  assert.equal(routedOutsidePacket('ep68/sector-board.JSON', 'ep68', 'wed'), false)
  assert.equal(routedOutsidePacket('ep68/Sector-board.json', 'ep68', 'fri'), false)  // the name is never case-folded
})
test('JP-41 a snapshot holding two extension-case variants of one original is refused', () => {
  for (const pair of [['ep68/event-a.json', 'ep68/event-a.JSON'], ['ep68/event-b.JSON', 'ep68/event-b.Json']]) {
    const s = snapshot()
    for (const relative of pair) addRaw(s, relative, '{}')
    assert.throws(() => run(s), /RAW_SOURCE_EXTENSION_CASE_AMBIGUOUS/u)
  }
})
test('JP-41 the scorecard delivery found as its one .JSON variant is read, not reported missing', () => {
  const s = snapshot()
  const row = s.files.find(f => f.path === 'ep68/weekly-scorecard-delivery.json')
  assert.ok(row)
  row.path = 'ep68/weekly-scorecard-delivery.JSON'
  run(s, { inspect(result) {
    assert.equal(result.status, 'READY', JSON.stringify(result.gaps))
    assert.ok(!result.gaps.some(gap => gap.includes('weekly-scorecard-delivery')), JSON.stringify(result.gaps))
  } })
})
