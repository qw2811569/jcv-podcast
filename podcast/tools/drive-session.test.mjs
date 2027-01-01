import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { SLOT_ORIGINALS } from './lib/drive-session/card-materials.mjs'
import { confirmedDualMarketClosure, requiredClosureRecheck } from './lib/market-closure.mjs'
import { buildSession, validatePacket, sha, INBOX, DRYRUN, PACKET_ID } from './prepare-drive-session.mjs'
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
      assert.throws(() => run(s, { dataAsOf: current.episodes.ep68.air_date }), /REQUIRED_RESEARCH_RAW_BINDING_MISMATCH|CURRENT_WRITABLE_FORMAL_EPISODE_REQUIRED|EPISODE_ALREADY_PUBLISHED|PACKET_DATE_OR_WEEKDAY_MISMATCH|RESEARCH_BRIEF_IDENTITY_OR_INPUTS_MISMATCH/u)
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
test('JP-74 Friday packet does not report retired originals as supplement or card gaps', () => {
  const s = snapshot()
  const retired = ['ep68/reveal-scan-contract.json', 'ep68/reveal-daily.json', 'ep68/verdicts.computed.json']
  s.files = s.files.filter(row => !retired.includes(row.path))
  const result = run(s)
  assert.deepEqual(result.gaps.filter(gap => retired.some(name => gap.includes(name))), [])
  assert.equal(result.status, 'READY')
  assert.ok(result.card_materials_gaps.includes('ep68/published-calls.json: missing/empty original'))
})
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
    const first = fs.readFileSync(manifest.files.at(-2).local_path, 'utf8').split('## 本集固定單元')[0]
    assert.deepEqual(cards.gaps, manifest.card_materials_gaps)
    assert.ok(cards.gaps.includes('研究主線名單未發行'))
    assert.ok(first.includes('研究主線名單'), first)
    assert.ok(first.includes('正式機本來就不產的'), first)
    assert.doesNotMatch(first, /research-mainline-shadow-settlement\.json/u)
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
test('market-closed Friday packet states the last complete session, never the air date', () => {
  const closedFriday = date => {
    const s = snapshot()
    s.registry_entry.air_date = date
    const registry = JSON.parse(Buffer.from(s.files[0].base64, 'base64'))
    registry.episodes.ep68.air_date = date
    s.files.shift(); addJson(s, 'episode-registry.json', registry)
    const { data_as_of: _, ...brief } = readBrief(s)
    setBrief(s, { ...brief, air_date: date })
    return s
  }
  const check = (s, date, asOf) => run(s, { dataAsOf: date, deadlineReached: true, inspect(result) {
    const m = JSON.parse(fs.readFileSync(result.manifest))
    assert.equal(JSON.parse(fs.readFileSync(m.files.at(-1).local_path)).data_as_of, asOf)
    assert.equal(JSON.parse(fs.readFileSync(m.files.at(-1).local_path)).air_date, date)
    const note = fs.readFileSync(m.files.at(-2).local_path, 'utf8')
    assert.match(note, new RegExp(`資料截至 ${asOf}\\(`, 'u'))
    if (asOf !== date) assert.match(note, new RegExp(`${date} 上市與上櫃.*休市；行情截至 ${asOf}，不存在 ${date} 收盤或當日法人資料`, 'u'))
    else assert.doesNotMatch(note, /休市；行情截至/u)
  } })
  check(closedFriday('2026-12-25'), '2026-12-25', '2026-12-24')
  check(closedFriday('2027-01-01'), '2027-01-01', '2026-12-31')
  check(closedFriday('2026-12-18'), '2026-12-18', '2026-12-18')
  // The brief is still missing at the cutoff: the closure table alone must bind the earlier date.
  const bare = closedFriday('2026-12-25')
  bare.files = bare.files.filter(row => row.path !== 'ep68/cowork/brief.research.json')
  check(bare, '2026-12-25', '2026-12-24')
})
test('2027 Lunar New Year closures use 2027-02-01 and open days remain open', () => {
  const datedSnapshot = (date, slot) => {
    const s = snapshot()
    s.registry_entry.air_date = date
    s.registry_entry.slot_type = slot
    const registry = JSON.parse(Buffer.from(s.files[0].base64, 'base64'))
    registry.episodes.ep68.air_date = date
    registry.episodes.ep68.slot_type = slot
    s.files.shift(); addJson(s, 'episode-registry.json', registry)
    const { data_as_of: _, ...brief } = readBrief(s)
    setBrief(s, { ...brief, air_date: date, slot_type: slot })
    return s
  }
  const check = (date, slot, asOf, reason) => run(datedSnapshot(date, slot), { dataAsOf: date, deadlineReached: true, inspect(result) {
    const m = JSON.parse(fs.readFileSync(result.manifest))
    const builtPacket = JSON.parse(fs.readFileSync(m.files.at(-1).local_path))
    assert.equal(builtPacket.data_as_of, asOf)
    assert.equal(builtPacket.air_date, date)
    assert.equal(builtPacket.slot, slot)
    const note = fs.readFileSync(m.files.at(-2).local_path, 'utf8')
    const firstScreen = note.split('\n## ')[0]
    assert.match(firstScreen, new RegExp(`資料截至 ${asOf}\\(`, 'u'))
    if (reason) {
      assert.match(firstScreen, new RegExp(`${date} 上市與上櫃${reason}休市；行情截至 ${asOf}，不存在 ${date} 收盤或當日法人資料。`, 'u'))
    } else {
      assert.doesNotMatch(firstScreen, /休市；行情截至/u)
    }
  } })
  check('2027-02-03', 'wed', '2027-02-01', '市場無交易，僅辦理結算交割作業')
  check('2027-02-05', 'fri', '2027-02-01', '農曆除夕及春節')
  check('2027-02-10', 'wed', '2027-02-01', '農曆除夕及春節')
  // Negative cases: open trading days must not be treated as closures.
  assert.equal(confirmedDualMarketClosure('2027-02-01'), null)
  assert.equal(requiredClosureRecheck('2027-02-01'), null)
  assert.equal(confirmedDualMarketClosure('2027-02-17'), null)
  assert.equal(requiredClosureRecheck('2027-02-17'), null)
  check('2027-02-17', 'wed', '2027-02-17', null)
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
    assert.match(note, /正式機本來就不產的 \d+ 個檔/)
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

test('JP-65 feed 2 withholds a malformed decision and still sends the late original', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mainline-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const s = snapshot()
  const first = buildSession({ snapshot: s, out: path.join(root, 'first'), dataAsOf: packet.data_as_of })
  const source = 'ep68/research-mainline-shadow-issuance.json'
  addJson(s, source, { episode: 'ep68', status: 'DRAFT' })
  addJson(s, 'ep68/late.json', { synthetic: true })
  const second = buildSession({ snapshot: s, out: path.join(root, 'second'), dataAsOf: packet.data_as_of,
    feedNumber: 2, previousManifest: JSON.parse(fs.readFileSync(first.manifest)) })
  const rows = JSON.parse(fs.readFileSync(second.manifest)).files
  assert.ok(rows.some(row => row.source === 'ep68/late.json'))
  assert.ok(!rows.some(row => row.source === source))
  assert.ok(second.gaps.some(gap => gap.includes('研究主線名單未發行')))
  assert.match(fs.readFileSync(rows.at(-2).local_path, 'utf8'), /- 研究主線名單：今天不會再有了/u)
})

test('JP-65 Friday feed 2 holds the read-back mainline and still supplies late originals', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mainline-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const s = snapshot()
  const first = buildSession({ snapshot: s, out: path.join(root, 'first'), dataAsOf: packet.data_as_of })
  const previousManifest = JSON.parse(fs.readFileSync(first.manifest))
  const source = 'ep68/research-mainline-shadow-issuance.json'
  addJson(s, source, { episode: 'ep68', status: 'FROZEN', selection_date: packet.air_date, calls: [{ kind: 'CASH' }] })
  const sha256 = s.files.at(-1).sha256
  addJson(s, 'ep68/late.json', { synthetic: true })
  for (const [mode, digest] of [['same', sha256], ['drift', 'a'.repeat(64)], ['unverified', null], ['absent', null]]) {
    const second = buildSession({ snapshot: s, out: path.join(root, mode), dataAsOf: packet.data_as_of, feedNumber: 2,
      previousManifest: { ...previousManifest, mainline_readback_failed: mode === 'unverified', mainline_supplement: digest && { source, sha256: digest } } })
    const manifest = JSON.parse(fs.readFileSync(second.manifest))
    assert.equal(manifest.files.some(row => row.source === source), mode === 'absent')
    assert.ok(manifest.files.some(row => row.source === 'ep68/late.json'))
    const note = fs.readFileSync(manifest.files.at(-2).local_path, 'utf8')
    if (digest) assert.match(note, /START-HERE-EP68-mainline.md/u)
    if (mode === 'unverified') assert.match(note, /回執無法核對/u)
    if (mode === 'drift') assert.match(note, /不覆蓋/u)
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
    assert.match(first, /brief\.research\.json/u)
    assert.ok(first.includes('這集該有、但還沒到'), first)
    assert.ok(first.includes('正式機本來就不產的'), first)
    assert.equal(manifest.files.at(-1).publish_last, true)
  } })
  s.files = s.files.filter(row => row.path === 'episode-registry.json')
  assert.equal(run(s, { dataAsOf: date, deadlineReached: true }).status, 'STOPPED')
})

// ---- JP-82: numbers-first + supplement + JP-79 capacity-skipped PDF ----
function replaceFile(s, relative, value) {
  s.files = s.files.filter(row => row.path !== relative)
  const raw = Buffer.isBuffer(value) ? value : Buffer.from(typeof value === 'string' ? value : JSON.stringify(value))
  s.files.push({ path: relative, bytes: raw.length, sha256: sha(raw), base64: raw.toString('base64') })
  return { path: relative, bytes: raw.length, sha256: sha(raw) }
}
function wedNumbersSnapshot({ date = '2026-11-04', dataAsOf = date, episode = 'ep69', withBrief = false, withScorecard = false, useRecordingPack = false } = {}) {
  const num = Number(episode.slice(2))
  const entry = { episode: num, air_date: date, slot_type: 'wed', status: 'in_production' }
  const s = {
    episode, active_episode: episode, registry_entry: entry, at_utc: date + 'T08:05:00Z',
    identity: { 'instance/name': 'jcv-dev', 'project/project-id': 'jcv-dev-joyce-20260605' },
    files: [], gaps: [],
  }
  addJson(s, 'episode-registry.json', { active_episode: episode, episodes: { [episode]: entry } })
  addJson(s, `${episode}/sector-board.json`, { episode: num, window: { as_of: dataAsOf } })
  addJson(s, `${episode}/${useRecordingPack ? 'recording-market-pack.json' : 'market-pack.json'}`, { episode: num, as_of: dataAsOf })
  addJson(s, `${episode}/deliverables.json`, { schema_version: 1, episode: num, slot: 'wed' })
  if (withScorecard) addJson(s, `${episode}/weekly-scorecard-delivery.json`, { episode, window: { end: '2026-11-03' } })
  if (withBrief) {
    const raw = replaceFile(s, `${episode}/editorial-intake-sources/research/r.json`, { episode, ok: true })
    addJson(s, `${episode}/cowork/brief.research.json`, { episode, air_date: date, slot_type: 'wed', phase: 'research', required_inputs: [{ role: 'research', ...raw }] })
  }
  return s
}
function friNumbersSnapshot({ date = '2026-10-30', dataAsOf = date, episode = 'ep68', withBrief = false } = {}) {
  const num = Number(episode.slice(2))
  const entry = { episode: num, air_date: date, slot_type: 'fri', status: 'in_production' }
  const s = {
    episode, active_episode: episode, registry_entry: entry, at_utc: date + 'T07:40:00Z',
    identity: { 'instance/name': 'jcv-dev', 'project/project-id': 'jcv-dev-joyce-20260605' },
    files: [], gaps: [],
  }
  addJson(s, 'episode-registry.json', {
    active_episode: episode,
    episodes: { [episode]: entry, ep66: { episode: 66, air_date: '2026-10-23', slot_type: 'fri', status: 'published' } },
  })
  for (const name of ['published-calls.json', 'frozen-calls.json', 'forecast-contracts.json']) {
    addJson(s, `ep66/${name}`, { episode: 'ep66' })
  }
  const mpPath = `${episode}/editorial-intake-sources/postclose/market-pack.postclose.json`
  const sbPath = `${episode}/editorial-intake-sources/postclose/sector-board.postclose.json`
  const mpRef = replaceFile(s, mpPath, { episode: num, as_of: dataAsOf })
  const sbRef = replaceFile(s, sbPath, { episode: num, window: { as_of: dataAsOf } })
  addJson(s, `${episode}/editorial-intake.postclose-delta.json`, {
    schema_version: 'editorial-intake/postclose-delta-v1',
    episode: episode.toUpperCase(),
    phase: 'postclose_delta',
    air_date: `${date}(Fri)`,
    market_delta: { after_as_of: `${dataAsOf}(Fri)` },
    current_source_receipts: [
      { id: 'current_market_pack', role: 'closing_market_delta', path: mpPath, sha256: mpRef.sha256 },
      { id: 'current_sector_board', role: 'closing_candidate_delta', path: sbPath, sha256: sbRef.sha256 },
    ],
  })
  if (withBrief) {
    const raw = replaceFile(s, `${episode}/editorial-intake-sources/research/r.json`, { episode, ok: true })
    addJson(s, `${episode}/cowork/brief.research.json`, { episode, air_date: date, slot_type: 'fri', phase: 'research', data_as_of: dataAsOf, required_inputs: [{ role: 'research', ...raw }] })
  }
  return s
}

test('JP-82 Wednesday numbers ready sends pack 1 immediately without scorecard or brief', () => {
  for (const useRecordingPack of [false, true]) {
    const s = wedNumbersSnapshot({ date: '2026-11-04', episode: 'ep69', withBrief: false, withScorecard: true, useRecordingPack })
    run(s, { dataAsOf: '2026-11-04', inspect(result) {
      assert.equal(result.status, 'READY_PARTIAL')
      assert.equal(result.core_ready, false)
      assert.equal(result.numbers_ready, true)
      assert.equal(result.send_reason, 'numbers')
      assert.ok(result.manifest)
      const manifest = JSON.parse(fs.readFileSync(result.manifest))
      assert.equal(manifest.numbers_ready, true)
      assert.equal(manifest.send_reason, 'numbers')
      const note = fs.readFileSync(manifest.files.at(-2).local_path, 'utf8')
      assert.match(note, /研究重點還沒到。先用這一包寫，不要停下來等；交件前再看一次 inbox，有 START-HERE-EP69-supplement\.md 就讀完再交，兩份說法不同時以那一份為準。過了 17:30 還沒有，就是今天不會來了，照這一包交，缺件寫「研究重點沒到」。已經錄完就不改稿，也不換 Notion 頁。/u)
      assert.deepEqual(JSON.parse(fs.readFileSync(manifest.files.at(-1).local_path)), {
        episode: 'ep69', air_date: '2026-11-04', slot: 'wed', data_as_of: '2026-11-04', phase: 'writing',
      })
    } })
  }
  // One corrupt pack does not hide the other valid pack.
  const both = wedNumbersSnapshot({ date: '2026-11-04', episode: 'ep69' })
  replaceFile(both, 'ep69/recording-market-pack.json', '{corrupt')
  const res = run(both, { dataAsOf: '2026-11-04' })
  assert.equal(res.numbers_ready, true)
  assert.equal(res.send_reason, 'numbers')
  assert.equal(res.status, 'READY_PARTIAL')
})

test('JP-82 both numbers and research ready uses send_reason=research with no supplement line', () => {
  const s = wedNumbersSnapshot({ date: '2026-11-04', episode: 'ep69', withBrief: true })
  run(s, { dataAsOf: '2026-11-04', inspect(result) {
    assert.equal(result.numbers_ready, true)
    assert.equal(result.core_ready, true)
    assert.equal(result.send_reason, 'research')
    const manifest = JSON.parse(fs.readFileSync(result.manifest))
    const note = fs.readFileSync(manifest.files.at(-2).local_path, 'utf8')
    assert.doesNotMatch(note, /START-HERE-EP69-supplement\.md/u)
  } })
})

test('JP-82 Wednesday numbers_ready negative cases return false without throwing', () => {
  const cases = [
    ['missing sector-board', s => { s.files = s.files.filter(r => r.path !== 'ep69/sector-board.json') }],
    ['missing both packs', s => { s.files = s.files.filter(r => !r.path.endsWith('market-pack.json')) }],
    ['missing deliverables', s => { s.files = s.files.filter(r => r.path !== 'ep69/deliverables.json') }],
    ['sector-board wrong date', s => replaceFile(s, 'ep69/sector-board.json', { episode: 69, window: { as_of: '2026-11-03' } })],
    ['sector-board wrong episode', s => replaceFile(s, 'ep69/sector-board.json', { episode: 68, window: { as_of: '2026-11-04' } })],
    ['sector-board corrupt json', s => replaceFile(s, 'ep69/sector-board.json', '{bad json')],
    ['market-pack wrong date', s => replaceFile(s, 'ep69/market-pack.json', { episode: 69, as_of: '2026-11-03' })],
    ['market-pack wrong episode', s => replaceFile(s, 'ep69/market-pack.json', { episode: 67, as_of: '2026-11-04' })],
    ['market-pack corrupt json', s => replaceFile(s, 'ep69/market-pack.json', 'not-json')],
    ['deliverables wrong episode', s => replaceFile(s, 'ep69/deliverables.json', { schema_version: 1, episode: 68, slot: 'wed' })],
    ['deliverables wrong slot', s => replaceFile(s, 'ep69/deliverables.json', { schema_version: 1, episode: 69, slot: 'fri' })],
    ['deliverables corrupt json', s => replaceFile(s, 'ep69/deliverables.json', '[broken')],
  ]
  for (const [label, mutate] of cases) {
    const s = wedNumbersSnapshot({ date: '2026-11-04', episode: 'ep69' })
    mutate(s)
    const result = run(s, { dataAsOf: '2026-11-04' })
    assert.equal(result.numbers_ready, false, label)
    assert.equal(result.status, 'NOT_READY', label)
    assert.equal(result.send_reason, null, label)
    assert.equal(result.manifest, null, label)
  }
})

test('JP-82 Friday numbers_ready positive and negative cases (including SHA mismatch) never throw', () => {
  const ok = friNumbersSnapshot({ date: '2026-10-30', episode: 'ep68' })
  run(ok, { dataAsOf: '2026-10-30', inspect(result) {
    assert.equal(result.numbers_ready, true)
    assert.equal(result.send_reason, 'numbers')
    assert.equal(result.status, 'READY_PARTIAL')
    assert.equal(result.core_ready, false)
    const m = JSON.parse(fs.readFileSync(result.manifest))
    const note = fs.readFileSync(m.files.at(-2).local_path, 'utf8')
    assert.match(note, /START-HERE-EP68-supplement\.md/u)
  } })
  const mpPath = 'ep68/editorial-intake-sources/postclose/market-pack.postclose.json'
  const sbPath = 'ep68/editorial-intake-sources/postclose/sector-board.postclose.json'
  const mutateDelta = (s, fn) => {
    const row = s.files.find(r => r.path === 'ep68/editorial-intake.postclose-delta.json')
    const val = JSON.parse(Buffer.from(row.base64, 'base64'))
    fn(val)
    replaceFile(s, row.path, val)
  }
  const cases = [
    ['missing postclose-delta', s => { s.files = s.files.filter(r => r.path !== 'ep68/editorial-intake.postclose-delta.json') }],
    ['corrupt postclose-delta', s => replaceFile(s, 'ep68/editorial-intake.postclose-delta.json', '{bad')],
    ['wrong episode', s => mutateDelta(s, d => { d.episode = 'EP67' })],
    ['wrong phase', s => mutateDelta(s, d => { d.phase = 'preclose' })],
    ['wrong after_as_of', s => mutateDelta(s, d => { d.market_delta.after_as_of = '2026-10-29(Thu)' })],
    ['missing market_pack receipt', s => mutateDelta(s, d => { d.current_source_receipts = d.current_source_receipts.filter(r => r.id !== 'current_market_pack') })],
    ['missing sector_board receipt', s => mutateDelta(s, d => { d.current_source_receipts = d.current_source_receipts.filter(r => r.id !== 'current_sector_board') })],
    ['market_pack missing from snapshot', s => { s.files = s.files.filter(r => r.path !== mpPath) }],
    ['sector_board missing from snapshot', s => { s.files = s.files.filter(r => r.path !== sbPath) }],
    ['market_pack sha mismatch', s => mutateDelta(s, d => { d.current_source_receipts[0].sha256 = '0'.repeat(64) })],
    ['sector_board sha mismatch', s => mutateDelta(s, d => { d.current_source_receipts[1].sha256 = '1'.repeat(64) })],
    ['market_pack wrong inner date', s => {
      const ref = replaceFile(s, mpPath, { episode: 68, as_of: '2026-10-29' })
      mutateDelta(s, d => { d.current_source_receipts[0].sha256 = ref.sha256 })
    }],
    ['sector_board wrong inner date', s => {
      const ref = replaceFile(s, sbPath, { episode: 68, window: { as_of: '2026-10-29' } })
      mutateDelta(s, d => { d.current_source_receipts[1].sha256 = ref.sha256 })
    }],
    ['market_pack corrupt json', s => {
      const ref = replaceFile(s, mpPath, '{broken')
      mutateDelta(s, d => { d.current_source_receipts[0].sha256 = ref.sha256 })
    }],
  ]
  for (const [label, mutate] of cases) {
    const s = friNumbersSnapshot({ date: '2026-10-30', episode: 'ep68' })
    mutate(s)
    const result = run(s, { dataAsOf: '2026-10-30' })
    assert.equal(result.numbers_ready, false, label)
    assert.equal(result.status, 'NOT_READY', label)
    assert.equal(result.send_reason, null, label)
  }
})

test('JP-82 holiday Friday checks numbers_ready against last complete trading session', () => {
  const ok = friNumbersSnapshot({ date: '2026-12-25', dataAsOf: '2026-12-24', episode: 'ep82' })
  const res = run(ok, { dataAsOf: '2026-12-25' })
  assert.equal(res.numbers_ready, true)
  assert.equal(res.send_reason, 'numbers')
  assert.equal(res.status, 'READY_PARTIAL')
  const wrong = friNumbersSnapshot({ date: '2026-12-25', dataAsOf: '2026-12-25', episode: 'ep82' })
  const resWrong = run(wrong, { dataAsOf: '2026-12-25' })
  assert.equal(resWrong.numbers_ready, false)
  assert.equal(resWrong.status, 'NOT_READY')
})

test('JP-82 2027 Lunar New Year closures and open-market counterexample check numbers_ready', () => {
  const closed = [
    ['2027-02-03', 'wed', '2027-02-01', 'ep91'],
    ['2027-02-05', 'fri', '2027-02-01', 'ep92'],
    ['2027-02-10', 'wed', '2027-02-01', 'ep93'],
  ]
  for (const [airDate, slot, expectedDataDate, episode] of closed) {
    const build = slot === 'wed' ? wedNumbersSnapshot : friNumbersSnapshot
    const ok = build({ date: airDate, dataAsOf: expectedDataDate, episode })
    run(ok, { dataAsOf: airDate, inspect(res) {
      assert.equal(res.numbers_ready, true, `${airDate} ok`)
      assert.equal(res.send_reason, 'numbers', `${airDate} ok`)
      assert.equal(res.status, 'READY_PARTIAL', `${airDate} ok`)
      const manifest = JSON.parse(fs.readFileSync(res.manifest))
      assert.equal(JSON.parse(fs.readFileSync(manifest.files.at(-1).local_path)).data_as_of, expectedDataDate, `${airDate} data_as_of`)
    } })
    const wrong = build({ date: airDate, dataAsOf: airDate, episode })
    const resWrong = run(wrong, { dataAsOf: airDate })
    assert.equal(resWrong.numbers_ready, false, `${airDate} wrong`)
    assert.equal(resWrong.status, 'NOT_READY', `${airDate} wrong`)
  }
  const openOk = wedNumbersSnapshot({ date: '2027-02-17', dataAsOf: '2027-02-17', episode: 'ep95' })
  run(openOk, { dataAsOf: '2027-02-17', inspect(res) {
    assert.equal(res.numbers_ready, true, '2027-02-17 ok')
    assert.equal(res.send_reason, 'numbers', '2027-02-17 ok')
    assert.equal(res.status, 'READY_PARTIAL', '2027-02-17 ok')
    const manifest = JSON.parse(fs.readFileSync(res.manifest))
    assert.equal(JSON.parse(fs.readFileSync(manifest.files.at(-1).local_path)).data_as_of, '2027-02-17', '2027-02-17 data_as_of')
  } })
  const openWrong = wedNumbersSnapshot({ date: '2027-02-17', dataAsOf: '2027-02-01', episode: 'ep95' })
  const resOpenWrong = run(openWrong, { dataAsOf: '2027-02-17' })
  assert.equal(resOpenWrong.numbers_ready, false, '2027-02-17 wrong')
  assert.equal(resOpenWrong.status, 'NOT_READY', '2027-02-17 wrong')
})

test('JP-82 Wednesday START-HERE prints industry map renewal note only after 2026-12-31 when not ready', () => {
  const renewalLine = '每日產業地圖續期中，今天沒有地圖，不算缺件。這一集不寫地圖排名，也不拿 2026-12-31(Thu) 以前的舊圖來講。'
  // 1) 2027-01-06 (Wed) without brief: prints renewal note, never in gaps / 未讀到.
  const sNoBrief = wedNumbersSnapshot({ date: '2027-01-06', episode: 'ep87', withBrief: false })
  run(sNoBrief, { dataAsOf: '2027-01-06', inspect(res, out) {
    const manifest = JSON.parse(fs.readFileSync(res.manifest))
    const readiness = JSON.parse(fs.readFileSync(path.join(out, 'readiness.json')))
    const note = fs.readFileSync(manifest.files.at(-2).local_path, 'utf8')
    assert.ok(note.includes(renewalLine))
    assert.ok(!note.split('\n').some(line => line.includes('沿用') && line.includes('產業地圖')), note)
    assert.ok(!note.split('\n').some(line => line.startsWith('- 未讀到：') && line.includes('產業地圖')))
    assert.ok(!manifest.gaps.some(gap => gap.includes('產業地圖')))
    assert.ok(!readiness.gaps.some(gap => gap.includes('產業地圖')))
  } })
  // 2) 2027-01-06 (Wed) supplement with brief industry_map.state === 'deferred': prints renewal note.
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'jp82-imap-'))
  try {
    const first = buildSession({ snapshot: sNoBrief, out: path.join(root, 'first'), dataAsOf: '2027-01-06' })
    const m1 = JSON.parse(fs.readFileSync(first.manifest))
    const sDef = wedNumbersSnapshot({ date: '2027-01-06', episode: 'ep87', withBrief: true })
    const briefRow = sDef.files.find(r => r.path === 'ep87/cowork/brief.research.json')
    const briefObj = JSON.parse(Buffer.from(briefRow.base64, 'base64'))
    briefObj.industry_map = { state: 'deferred' }
    replaceFile(sDef, briefRow.path, briefObj)
    const supp = buildSession({ snapshot: sDef, out: path.join(root, 'supp'), dataAsOf: '2027-01-06', supplement: true, previousManifest: m1 })
    const ms = JSON.parse(fs.readFileSync(supp.manifest))
    assert.equal(ms.files.at(-2).file_name, 'START-HERE-EP87-supplement.md')
    const suppNote = fs.readFileSync(ms.files.at(-2).local_path, 'utf8')
    assert.ok(suppNote.includes(renewalLine))
    assert.ok(!suppNote.split('\n').some(line => line.includes('沿用') && line.includes('產業地圖')), suppNote)
  } finally { fs.rmSync(root, { recursive: true, force: true }) }
  // 3) 2027-01-06 (Wed) with brief industry_map.state === 'ready': no renewal note.
  const sReady = wedNumbersSnapshot({ date: '2027-01-06', episode: 'ep87', withBrief: true })
  const rRow = sReady.files.find(r => r.path === 'ep87/cowork/brief.research.json')
  const rObj = JSON.parse(Buffer.from(rRow.base64, 'base64'))
  rObj.industry_map = { state: 'ready' }
  replaceFile(sReady, rRow.path, rObj)
  run(sReady, { dataAsOf: '2027-01-06', inspect(res) {
    const manifest = JSON.parse(fs.readFileSync(res.manifest))
    assert.ok(!fs.readFileSync(manifest.files.at(-2).local_path, 'utf8').includes(renewalLine))
  } })
  // 4) 2026-12-30 (Wed) without brief: no renewal note.
  const sBefore = wedNumbersSnapshot({ date: '2026-12-30', episode: 'ep86', withBrief: false })
  run(sBefore, { dataAsOf: '2026-12-30', inspect(res) {
    const manifest = JSON.parse(fs.readFileSync(res.manifest))
    assert.ok(!fs.readFileSync(manifest.files.at(-2).local_path, 'utf8').includes(renewalLine))
  } })
  // 5) 2027-01-08 (Fri) without brief: no renewal note.
  const sFri = friNumbersSnapshot({ date: '2027-01-08', episode: 'ep88', withBrief: false })
  run(sFri, { dataAsOf: '2027-01-08', inspect(res) {
    const manifest = JSON.parse(fs.readFileSync(res.manifest))
    assert.ok(!fs.readFileSync(manifest.files.at(-2).local_path, 'utf8').includes(renewalLine))
  } })
})

test('JP-82 fix-5 START-HERE A1-A5 messages and supplement headings', () => {
  const oldPromise = '到了會另外補一批'
  const a1Phrases = ['的官方收盤數字還沒到齊。', '的官方收盤數字還是沒到齊，', '的官方收盤數字到這一批還是沒到齊。']
  const a2Phrase = '的官方收盤數字在這一包，第一包沒有。'
  const a3Wed = '研究重點還沒到。先用這一包寫，不要停下來等；交件前再看一次 inbox，有 START-HERE-EP69-supplement.md 就讀完再交，兩份說法不同時以那一份為準。過了 17:30 還沒有，就是今天不會來了，照這一包交，缺件寫「研究重點沒到」。已經錄完就不改稿，也不換 Notion 頁。'
  const a3Fri = '研究重點還沒到。先用這一包寫，不要停下來等；交件前再看一次 inbox，有 START-HERE-EP68-supplement.md 就讀完再交，兩份說法不同時以那一份為準。過了 17:10 還沒有，就改看 18:40 的 START-HERE-EP68-feed-2.md。已經錄完就不改稿，也不換 Notion 頁。'
  const a4Phrase = '今天已經補送過，START-HERE-EP68-supplement.md 沒讀過的先讀。'
  const a5Line = '每日產業地圖續期中，今天沒有地圖，不算缺件。這一集不寫地圖排名，也不拿 2026-12-31(Thu) 以前的舊圖來講。'
  const assertCleanGaps = (res, out, manifest) => {
    const readiness = JSON.parse(fs.readFileSync(path.join(out, 'readiness.json')))
    const allTexts = [
      ...res.gaps, ...readiness.gaps, ...manifest.gaps,
      ...manifest.files.at(-2) ? fs.readFileSync(manifest.files.at(-2).local_path, 'utf8').split('\n').filter(l => l.startsWith('- 未讀到：')) : [],
    ]
    for (const bad of [...a1Phrases, a2Phrase, '研究重點還沒到。先用這一包寫', '今天已經補送過，', '每日產業地圖續期中']) {
      assert.ok(!allTexts.some(t => t.includes(bad)), `unexpected text in gaps: ${bad}`)
    }
  }

  // 1) Friday pack 1 at cutoff, no numbers, no brief: A1 pack-1 + A3 fri, no old promise.
  const friEmpty = {
    episode: 'ep68', active_episode: 'ep68',
    registry_entry: { episode: 68, air_date: '2026-10-30', slot_type: 'fri', status: 'in_production' },
    at_utc: '2026-10-30T08:00:00Z',
    identity: { 'instance/name': 'jcv-dev', 'project/project-id': 'jcv-dev-joyce-20260605' },
    files: [], gaps: [],
  }
  addJson(friEmpty, 'episode-registry.json', { active_episode: 'ep68', episodes: { ep68: friEmpty.registry_entry } })
  addJson(friEmpty, 'ep68/holdings-source.md', 'fixture')
  run(friEmpty, { dataAsOf: '2026-10-30', deadlineReached: true, inspect(res, out) {
    assert.equal(res.status, 'READY_PARTIAL')
    const manifest = JSON.parse(fs.readFileSync(res.manifest))
    const note = fs.readFileSync(manifest.files.at(-2).local_path, 'utf8')
    assert.ok(note.includes('2026-10-30(Fri) 的官方收盤數字還沒到齊。包裡的盤前檔是更早的數字，不要寫成當天的；到了會跟補送一起來。'), note)
    assert.ok(note.includes(a3Fri), note)
    assert.ok(!note.includes(oldPromise), note)
    assertCleanGaps(res, out, manifest)
  } })

  // 2) Wednesday pack 1, numbers ready, no brief: no A1, has A3 wed.
  const wedNum = wedNumbersSnapshot({ date: '2026-11-04', episode: 'ep69', withBrief: false })
  run(wedNum, { dataAsOf: '2026-11-04', inspect(res, out) {
    assert.equal(res.status, 'READY_PARTIAL')
    const manifest = JSON.parse(fs.readFileSync(res.manifest))
    const note = fs.readFileSync(manifest.files.at(-2).local_path, 'utf8')
    assert.ok(!a1Phrases.some(p => note.includes(p)), note)
    assert.ok(note.includes(a3Wed), note)
    assert.ok(!note.includes(oldPromise), note)
    assertCleanGaps(res, out, manifest)
  } })

  // 3) Wednesday pack 1, numbers AND brief ready: neither A1 nor A3.
  const wedBoth = wedNumbersSnapshot({ date: '2026-11-04', episode: 'ep69', withBrief: true })
  run(wedBoth, { dataAsOf: '2026-11-04', inspect(res, out) {
    const manifest = JSON.parse(fs.readFileSync(res.manifest))
    const note = fs.readFileSync(manifest.files.at(-2).local_path, 'utf8')
    assert.ok(!a1Phrases.some(p => note.includes(p)), note)
    assert.ok(!note.includes('研究重點還沒到。先用這一包寫'), note)
    assertCleanGaps(res, out, manifest)
  } })

  // 4) Supplement variants: numbers only, both, brief only, neither (wed & fri).
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'jp82-fix5-supp-'))
  try {
    const f1 = buildSession({ snapshot: friEmpty, out: path.join(root, 'f1'), dataAsOf: '2026-10-30', deadlineReached: true })
    const fm1 = JSON.parse(fs.readFileSync(f1.manifest))
    // 4a) Numbers only -> 數字補送 + A2.
    const friNumOnly = friNumbersSnapshot({ date: '2026-10-30', episode: 'ep68', withBrief: false })
    addJson(friNumOnly, 'ep68/holdings-source.md', 'fixture')
    const sNumOnly = buildSession({ snapshot: friNumOnly, out: path.join(root, 's-num'), dataAsOf: '2026-10-30', supplement: true, previousManifest: fm1, deadlineReached: true })
    const mNumOnly = JSON.parse(fs.readFileSync(sNumOnly.manifest))
    const nNumOnly = fs.readFileSync(mNumOnly.files.at(-2).local_path, 'utf8')
    assert.match(nNumOnly, /^# EP68 原料，數字補送$/mu)
    assert.ok(nNumOnly.includes('本頁為補送，'), nNumOnly)
    assert.ok(nNumOnly.includes('2026-10-30(Fri) 的官方收盤數字在這一包，第一包沒有。'), nNumOnly)
    assertCleanGaps(sNumOnly, path.join(root, 's-num'), mNumOnly)

    // 4b) Both numbers and brief -> 研究重點和數字補送 + A2.
    const friBoth = friNumbersSnapshot({ date: '2026-10-30', episode: 'ep68', withBrief: true })
    addJson(friBoth, 'ep68/holdings-source.md', 'fixture')
    const sBoth = buildSession({ snapshot: friBoth, out: path.join(root, 's-both'), dataAsOf: '2026-10-30', supplement: true, previousManifest: fm1 })
    const mBoth = JSON.parse(fs.readFileSync(sBoth.manifest))
    const nBoth = fs.readFileSync(mBoth.files.at(-2).local_path, 'utf8')
    assert.match(nBoth, /^# EP68 原料，研究重點和數字補送$/mu)
    assert.ok(nBoth.includes('本頁為補送，'), nBoth)
    assert.ok(nBoth.includes('2026-10-30(Fri) 的官方收盤數字在這一包，第一包沒有。'), nBoth)
    assertCleanGaps(sBoth, path.join(root, 's-both'), mBoth)

    // 4c) Brief only (pack 1 already had numbers) -> 研究重點補送, no A2.
    const w1 = buildSession({ snapshot: wedNum, out: path.join(root, 'w1'), dataAsOf: '2026-11-04' })
    const wm1 = JSON.parse(fs.readFileSync(w1.manifest))
    const sBriefOnly = buildSession({ snapshot: wedBoth, out: path.join(root, 's-brief'), dataAsOf: '2026-11-04', supplement: true, previousManifest: wm1 })
    const mBriefOnly = JSON.parse(fs.readFileSync(sBriefOnly.manifest))
    const nBriefOnly = fs.readFileSync(mBriefOnly.files.at(-2).local_path, 'utf8')
    assert.match(nBriefOnly, /^# EP69 原料，研究重點補送$/mu)
    assert.ok(!nBriefOnly.includes(a2Phrase), nBriefOnly)
    assertCleanGaps(sBriefOnly, path.join(root, 's-brief'), mBriefOnly)

    // 4d) Supplement still without numbers (Fri & Wed) -> 補送 heading + distinct A1 lines.
    const friLate = structuredClone(friEmpty)
    addJson(friLate, 'ep68/late.json', { code: '9991' })
    const sFriNoNum = buildSession({ snapshot: friLate, out: path.join(root, 's-fri-none'), dataAsOf: '2026-10-30', supplement: true, previousManifest: fm1, deadlineReached: true })
    const mFriNoNum = JSON.parse(fs.readFileSync(sFriNoNum.manifest))
    const nFriNoNum = fs.readFileSync(mFriNoNum.files.at(-2).local_path, 'utf8')
    assert.match(nFriNoNum, /^# EP68 原料，補送$/mu)
    assert.ok(nFriNoNum.includes('2026-10-30(Fri) 的官方收盤數字還是沒到齊，18:40 那批再看一次。'), nFriNoNum)

    const wedEmpty = {
      episode: 'ep69', active_episode: 'ep69',
      registry_entry: { episode: 69, air_date: '2026-11-04', slot_type: 'wed', status: 'in_production' },
      at_utc: '2026-11-04T08:30:00Z',
      identity: { 'instance/name': 'jcv-dev', 'project/project-id': 'jcv-dev-joyce-20260605' },
      files: [], gaps: [],
    }
    addJson(wedEmpty, 'episode-registry.json', { active_episode: 'ep69', episodes: { ep69: wedEmpty.registry_entry } })
    addJson(wedEmpty, 'ep69/holdings-source.md', 'fixture')
    const w0 = buildSession({ snapshot: wedEmpty, out: path.join(root, 'w0'), dataAsOf: '2026-11-04', deadlineReached: true })
    const wm0 = JSON.parse(fs.readFileSync(w0.manifest))
    const wedLate = structuredClone(wedEmpty)
    addJson(wedLate, 'ep69/late.json', { code: '9991' })
    const sWedNoNum = buildSession({ snapshot: wedLate, out: path.join(root, 's-wed-none'), dataAsOf: '2026-11-04', supplement: true, previousManifest: wm0, deadlineReached: true })
    const mWedNoNum = JSON.parse(fs.readFileSync(sWedNoNum.manifest))
    const nWedNoNum = fs.readFileSync(mWedNoNum.files.at(-2).local_path, 'utf8')
    assert.match(nWedNoNum, /^# EP69 原料，補送$/mu)
    assert.ok(nWedNoNum.includes('2026-11-04(Wed) 的官方收盤數字還是沒到齊，今天放料不會再補。'), nWedNoNum)

    // 5) Feed 2: A4 present iff supplement_delivered === true; A1 feed-2 line when no numbers.
    const f2WithSupp = buildSession({ snapshot: friEmpty, out: path.join(root, 'f2-supp'), dataAsOf: '2026-10-30', feedNumber: 2, previousManifest: { ...fm1, supplement_delivered: true } })
    const mF2With = JSON.parse(fs.readFileSync(f2WithSupp.manifest))
    const nF2With = fs.readFileSync(mF2With.files.at(-2).local_path, 'utf8')
    assert.ok(nF2With.includes(a4Phrase), nF2With)
    assert.ok(nF2With.includes('2026-10-30(Fri) 的官方收盤數字到這一批還是沒到齊。'), nF2With)
    assertCleanGaps(f2WithSupp, path.join(root, 'f2-supp'), mF2With)

    const f2NoSupp = buildSession({ snapshot: friEmpty, out: path.join(root, 'f2-nosupp'), dataAsOf: '2026-10-30', feedNumber: 2, previousManifest: fm1 })
    const mF2No = JSON.parse(fs.readFileSync(f2NoSupp.manifest))
    assert.ok(!fs.readFileSync(mF2No.files.at(-2).local_path, 'utf8').includes(a4Phrase))

    // 6) Holiday dates (2027-01-01 Fri, 2027-02-03 Wed) without numbers use last trading session in A1.
    for (const [airDate, slot, lastSession, ep] of [['2027-01-01', 'fri', '2026-12-31(Thu)', 'ep86'], ['2027-02-03', 'wed', '2027-02-01(Mon)', 'ep91']]) {
      const hol = {
        episode: ep, active_episode: ep,
        registry_entry: { episode: Number(ep.slice(2)), air_date: airDate, slot_type: slot, status: 'in_production' },
        at_utc: airDate + 'T08:30:00Z',
        identity: { 'instance/name': 'jcv-dev', 'project/project-id': 'jcv-dev-joyce-20260605' },
        files: [], gaps: [],
      }
      addJson(hol, 'episode-registry.json', { active_episode: ep, episodes: { [ep]: hol.registry_entry } })
      addJson(hol, `${ep}/holdings-source.md`, 'fixture')
      run(hol, { dataAsOf: airDate, deadlineReached: true, inspect(res, out) {
        const manifest = JSON.parse(fs.readFileSync(res.manifest))
        const note = fs.readFileSync(manifest.files.at(-2).local_path, 'utf8')
        assert.ok(note.includes(`${lastSession} 的官方收盤數字還沒到齊。`), `${airDate}: ${note}`)
        assert.ok(!new RegExp(`${airDate}\\([^)]+\\) 的官方收盤數字`, 'u').test(note), `${airDate} should not use air date in A1`)
        assertCleanGaps(res, out, manifest)
      } })
    }

    // 7) A5 industry map renewal note matches new wording without 沿用.
    const wed2027 = wedNumbersSnapshot({ date: '2027-01-06', episode: 'ep87', withBrief: false })
    run(wed2027, { dataAsOf: '2027-01-06', inspect(res, out) {
      const manifest = JSON.parse(fs.readFileSync(res.manifest))
      const note = fs.readFileSync(manifest.files.at(-2).local_path, 'utf8')
      assert.ok(note.includes(a5Line), note)
      assert.ok(!note.split('\n').some(line => line.includes('沿用') && line.includes('產業地圖')), note)
      assertCleanGaps(res, out, manifest)
    } })

    // 8) DRYRUN without numbers does not print A1 or A2.
    run(friEmpty, { dataAsOf: '2026-10-30', dryrun: true, inspect(res) {
      const manifest = JSON.parse(fs.readFileSync(res.manifest))
      const note = fs.readFileSync(manifest.files.at(-2).local_path, 'utf8')
      assert.ok(!a1Phrases.some(p => note.includes(p)), note)
      assert.ok(!note.includes(a2Phrase), note)
    } })
  } finally { fs.rmSync(root, { recursive: true, force: true }) }
})

test('JP-82 late-first does not trigger numbers-first or print supplement notice', () => {
  const s = friNumbersSnapshot({ date: '2026-10-30', episode: 'ep68' })
  const waiting = run(s, { dataAsOf: '2026-10-30', lateFirst: true })
  assert.equal(waiting.numbers_ready, true)
  assert.equal(waiting.status, 'NOT_READY')
  assert.equal(waiting.manifest, null)
  run(s, { dataAsOf: '2026-10-30', lateFirst: true, deadlineReached: true, inspect(result) {
    assert.equal(result.send_reason, 'cutoff')
    const m = JSON.parse(fs.readFileSync(result.manifest))
    const note = fs.readFileSync(m.files.at(-2).local_path, 'utf8')
    assert.doesNotMatch(note, /START-HERE-EP68-supplement\.md/u)
  } })
})

test('JP-82 supplement ships only diff + brief-pinned revised file, keeps packet identical, withholds unpinned revision', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'jp82-supp-'))
  try {
    const s = wedNumbersSnapshot({ date: '2026-11-04', episode: 'ep69', withBrief: false })
    addJson(s, 'data/industry-map-series-state.json', { version: 1 })
    addJson(s, 'ep69/unpinned-note.json', { version: 1 })
    const first = buildSession({ snapshot: s, out: path.join(root, 'first'), dataAsOf: '2026-11-04' })
    assert.equal(first.send_reason, 'numbers')
    const m1 = JSON.parse(fs.readFileSync(first.manifest))
    const p1Bytes = fs.readFileSync(m1.files.at(-1).local_path)
    const oldStateRow = m1.files.find(r => r.source === 'data/industry-map-series-state.json')
    // Before research arrives and before deadline -> NOT_READY (0 new files).
    const emptyWait = buildSession({ snapshot: s, out: path.join(root, 'empty-wait'), dataAsOf: '2026-11-04', supplement: true, previousManifest: m1 })
    assert.equal(emptyWait.status, 'NOT_READY')
    assert.equal(emptyWait.manifest, null)
    // At deadline with 0 new files -> NO_NEW_FILES, manifest null.
    const emptyCutoff = buildSession({ snapshot: s, out: path.join(root, 'empty-cutoff'), dataAsOf: '2026-11-04', supplement: true, previousManifest: m1, deadlineReached: true })
    assert.equal(emptyCutoff.status, 'NO_NEW_FILES')
    assert.equal(emptyCutoff.manifest, null)
    // Now research arrives, revising pinned industry-map-series-state.json and unpinned-note.json, plus adding a new file.
    const revisedState = replaceFile(s, 'data/industry-map-series-state.json', { version: 2 })
    replaceFile(s, 'ep69/unpinned-note.json', { version: 2 })
    const newsRef = replaceFile(s, 'ep69/editorial-intake-sources/research/news.json', { stock: '9991' })
    addJson(s, 'ep69/cowork/brief.research.json', {
      episode: 'ep69', air_date: '2026-11-04', slot_type: 'wed', phase: 'research',
      required_inputs: [
        { role: 'research_news', ...newsRef },
        { role: 'industry_map_state', ...revisedState },
      ],
    })
    const supp = buildSession({ snapshot: s, out: path.join(root, 'supp'), dataAsOf: '2026-11-04', supplement: true, previousManifest: m1 })
    assert.equal(supp.core_ready, true)
    assert.equal(supp.send_reason, 'research')
    const ms = JSON.parse(fs.readFileSync(supp.manifest))
    assert.equal(ms.feed_number, 'supplement')
    assert.equal(ms.previous_feed_packet_sha256, sha(p1Bytes))
    assert.equal(ms.card_materials, undefined)
    assert.deepEqual(ms.method_candidates, [])
    const sentSources = ms.files.filter(r => !r.publish_last && r.source !== 'generated routing note').map(r => r.source).sort()
    assert.deepEqual(sentSources, [
      'data/industry-map-series-state.json',
      'ep69/cowork/brief.research.json',
      'ep69/editorial-intake-sources/research/news.json',
    ])
    assert.deepEqual(fs.readFileSync(ms.files.at(-1).local_path), p1Bytes)
    assert.equal(ms.files.at(-2).file_name, 'START-HERE-EP69-supplement.md')
    const newStateRow = ms.files.find(r => r.source === 'data/industry-map-series-state.json')
    const note = fs.readFileSync(ms.files.at(-2).local_path, 'utf8')
    assert.ok(note.includes(newStateRow.file_name), note)
    assert.ok(note.includes(oldStateRow.file_name), note)
    assert.match(note, /unpinned-note\.json.*already delivered; changed bytes withheld/u)
  } finally { fs.rmSync(root, { recursive: true, force: true }) }
})

test('JP-82 supplement at cutoff with partial new files sends them with send_reason=cutoff', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'jp82-supp-partial-'))
  try {
    const s = wedNumbersSnapshot({ date: '2026-11-04', episode: 'ep69', withBrief: false })
    const first = buildSession({ snapshot: s, out: path.join(root, 'first'), dataAsOf: '2026-11-04' })
    const m1 = JSON.parse(fs.readFileSync(first.manifest))
    addJson(s, 'ep69/partial-late.json', { code: '9991' })
    const waiting = buildSession({ snapshot: s, out: path.join(root, 'wait'), dataAsOf: '2026-11-04', supplement: true, previousManifest: m1 })
    assert.equal(waiting.status, 'NOT_READY')
    const cutoff = buildSession({ snapshot: s, out: path.join(root, 'cutoff'), dataAsOf: '2026-11-04', supplement: true, previousManifest: m1, deadlineReached: true })
    assert.equal(cutoff.status, 'READY_PARTIAL')
    assert.equal(cutoff.send_reason, 'cutoff')
    const ms = JSON.parse(fs.readFileSync(cutoff.manifest))
    assert.deepEqual(ms.files.filter(r => !r.publish_last && r.source !== 'generated routing note').map(r => r.source), ['ep69/partial-late.json'])
  } finally { fs.rmSync(root, { recursive: true, force: true }) }
})

test('JP-82 JP-79 capacity-skipped PDF does not block core_ready in pack 1 or supplement', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'jp82-pdf-cap-'))
  try {
    const s = wedNumbersSnapshot({ date: '2026-11-04', episode: 'ep69', withBrief: false })
    const first = buildSession({ snapshot: s, out: path.join(root, 'first'), dataAsOf: '2026-11-04' })
    const m1 = JSON.parse(fs.readFileSync(first.manifest))
    const okRef = replaceFile(s, 'ep69/editorial-intake-sources/research/ok.json', { code: '9991' })
    const pdfPath = 'ep69/editorial-intake-sources/research/huge.pdf'
    s.gaps = [`${pdfPath}:capacity`]
    addJson(s, 'ep69/cowork/brief.research.json', {
      episode: 'ep69', air_date: '2026-11-04', slot_type: 'wed', phase: 'research',
      required_inputs: [
        { role: 'research_ok', ...okRef },
        { role: 'research_pdf', path: pdfPath, bytes: 40000000, sha256: 'a'.repeat(64) },
      ],
    })
    const supp = buildSession({ snapshot: s, out: path.join(root, 'supp'), dataAsOf: '2026-11-04', supplement: true, previousManifest: m1 })
    assert.equal(supp.core_ready, true)
    assert.equal(supp.status, 'READY_PARTIAL')
    assert.equal(supp.send_reason, 'research')
    assert.ok(supp.other_gaps.includes(`${pdfPath}:capacity`))
    assert.ok(supp.manifest)
    // Non-PDF missing required input still blocks core_ready.
    const sNonPdf = structuredClone(s)
    sNonPdf.gaps = ['ep69/editorial-intake-sources/research/missing.json:capacity']
    const brief = readBrief(sNonPdf)
    brief.required_inputs.push({ role: 'missing_json', path: 'ep69/editorial-intake-sources/research/missing.json', bytes: 100, sha256: 'b'.repeat(64) })
    setBrief(sNonPdf, brief)
    const blocked = buildSession({ snapshot: sNonPdf, out: path.join(root, 'blocked'), dataAsOf: '2026-11-04', supplement: true, previousManifest: m1 })
    assert.equal(blocked.core_ready, false)
    assert.equal(blocked.status, 'NOT_READY')
  } finally { fs.rmSync(root, { recursive: true, force: true }) }
})

test('JP-82 fix 6: yesterday numbers with incomplete brief carrying yesterday data_as_of are not numbers_ready', () => {
  const s = wedNumbersSnapshot({ date: '2026-11-04', episode: 'ep69', withBrief: false })
  replaceFile(s, 'ep69/sector-board.json', { episode: 69, window: { as_of: '2026-11-03' } })
  replaceFile(s, 'ep69/market-pack.json', { episode: 69, as_of: '2026-11-03' })
  addJson(s, 'ep69/cowork/brief.research.json', {
    episode: 'ep69', air_date: '2026-11-04', slot_type: 'wed', phase: 'research',
    data_as_of: '2026-11-03', required_inputs: [],
  })
  const result = run(s, { dataAsOf: '2026-11-03' })
  assert.equal(result.numbers_ready, false)
  assert.equal(result.status, 'NOT_READY')
  assert.equal(result.manifest, null)
})

test('JP-82 fix 9: supplement reuses pack 1 card gaps and lists skipped new keptOutOfInbox card files', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'jp82-fix9-'))
  try {
    const s = wedNumbersSnapshot({ date: '2026-11-04', episode: 'ep69', withBrief: false })
    const first = buildSession({ snapshot: s, out: path.join(root, 'first'), dataAsOf: '2026-11-04' })
    const m1 = JSON.parse(fs.readFileSync(first.manifest))
    m1.card_materials_gaps = ['synthetic-pack1-card-gap']
    replaceFile(s, 'ep69/本週族群榜/EP69-late.png', Buffer.from([137, 80, 78, 71]))
    replaceFile(s, 'ep69/late.json', { code: '9991' })
    const supp = buildSession({ snapshot: s, out: path.join(root, 'supp'), dataAsOf: '2026-11-04',
      supplement: true, previousManifest: m1, deadlineReached: true })
    assert.deepEqual(supp.card_materials_gaps, ['synthetic-pack1-card-gap'])
    const ms = JSON.parse(fs.readFileSync(supp.manifest))
    const note = fs.readFileSync(ms.files.at(-2).local_path, 'utf8')
    assert.match(note, /下列圖卡檔這次沒有送：[\s\S]*ep69\/本週族群榜\/EP69-late\.png/u)
  } finally { fs.rmSync(root, { recursive: true, force: true }) }
})

test('JP-82 fix 10: Friday pack 1 with bound brief and missing mainline decision omits supplement promise; publish-only registry not pinned', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'jp82-fix10-'))
  try {
    const s = friNumbersSnapshot({ date: '2026-10-30', episode: 'ep68', withBrief: true })
    const b = readBrief(s)
    b.required_inputs.push({ role: 'mainline', path: 'ep68/research-mainline-shadow-issuance.json', bytes: 100, sha256: 'c'.repeat(64) })
    setBrief(s, b)
    const first = buildSession({ snapshot: s, out: path.join(root, 'first'), dataAsOf: '2026-10-30' })
    assert.equal(first.core_ready, false)
    assert.equal(first.send_reason, 'research')
    const m1 = JSON.parse(fs.readFileSync(first.manifest))
    const note = fs.readFileSync(m1.files.at(-2).local_path, 'utf8')
    assert.doesNotMatch(note, /研究重點還沒到/u)

    // Friday publish-only registry compatibility must not be added to briefPinned.
    const spec = registryContract.cases.find(c => c.accepted && c.name === 'preceding Wednesday publish only')
    const before = structuredClone(registryContract.registry)
    const current = structuredClone(before)
    for (const change of spec.after) {
      const parent = change.slice(0, -2).reduce((v, k) => v[k], current)
      parent[change.at(-2)] = change.at(-1)
    }
    const boundRaw = Buffer.from(`${JSON.stringify(before, null, 2)}\n`)
    const curRaw = Buffer.from(`${JSON.stringify(current, null, 2)}\n`)
    const sr = snapshot()
    sr.registry_entry = current.episodes.ep68
    sr.active_episode = current.active_episode
    replaceFile(sr, 'episode-registry.json', curRaw)
    setBrief(sr, { ...readBrief(sr), air_date: before.episodes.ep68.air_date, slot_type: 'fri',
      required_inputs: [...readBrief(sr).required_inputs, { role: 'episode_registry', path: 'episode-registry.json', sha256: sha(boundRaw), bytes: boundRaw.length }] })
    const p1 = buildSession({ snapshot: sr, out: path.join(root, 'r1'), dataAsOf: current.episodes.ep68.air_date })
    const mr1 = JSON.parse(fs.readFileSync(p1.manifest))
    const changed = structuredClone(mr1)
    changed.files = changed.files.map(r => r.source === 'episode-registry.json' ? { ...r, sha256: 'f'.repeat(64) } : r)
    const s2 = buildSession({ snapshot: sr, out: path.join(root, 'r2'), dataAsOf: current.episodes.ep68.air_date,
      supplement: true, previousManifest: changed, deadlineReached: true })
    assert.equal(s2.status, 'NO_NEW_FILES')
  } finally { fs.rmSync(root, { recursive: true, force: true }) }
})

test('JP-82 fix-5b: pack 1 missing numbers with researchReadyCore omits supplement promise', () => {
  const sWed = wedNumbersSnapshot({ date: '2026-11-04', episode: 'ep69', withBrief: true })
  sWed.files = sWed.files.filter(f => f.path !== 'ep69/deliverables.json')
  run(sWed, { dataAsOf: '2026-11-04', inspect(res) {
    assert.equal(res.numbers_ready, false)
    assert.equal(res.core_ready, true)
    assert.equal(res.send_reason, 'research')
    const manifest = JSON.parse(fs.readFileSync(res.manifest))
    const note = fs.readFileSync(manifest.files.at(-2).local_path, 'utf8')
    assert.ok(note.includes('2026-11-04(Wed) 的官方收盤數字還沒到齊。包裡的盤前檔是更早的數字，不要寫成當天的；今天放料不會再補。'), note)
    assert.ok(!note.includes('補送一起來'), note)
    assert.ok(!note.includes('研究重點還沒到。先用這一包寫'), note)
  } })

  const sFri = friNumbersSnapshot({ date: '2026-10-30', episode: 'ep68', withBrief: true })
  sFri.files = sFri.files.filter(f => f.path !== 'ep68/editorial-intake.postclose-delta.json')
  run(sFri, { dataAsOf: '2026-10-30', inspect(res) {
    assert.equal(res.numbers_ready, false)
    assert.equal(res.core_ready, true)
    assert.equal(res.send_reason, 'research')
    const manifest = JSON.parse(fs.readFileSync(res.manifest))
    const note = fs.readFileSync(manifest.files.at(-2).local_path, 'utf8')
    assert.ok(note.includes('2026-10-30(Fri) 的官方收盤數字還沒到齊。包裡的盤前檔是更早的數字，不要寫成當天的；18:40 那批再看一次。'), note)
    assert.ok(!note.includes('補送一起來'), note)
  } })
})

test('JP-82 fix-6: supplement hides delivered card-materials gaps and renewal hides industry-map gap on first screen only', () => {
  const firstScreenOf = manifest => {
    const note = fs.readFileSync(manifest.files.at(-2).local_path, 'utf8')
    return note.split('## 本集固定單元')[0]
  }
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'jp82-fix6-'))
  try {
    // 1, 2, 3) Wednesday supplement: brief delivered now, sector-board delivered in pack 1,
    // prefix-only ep69/calls.json delivered while ep69/calls.json.bak is missing, and really-missing.json still missing.
    const w1Snap = wedNumbersSnapshot({ date: '2026-11-04', episode: 'ep69', withBrief: false })
    addJson(w1Snap, 'ep69/calls.json', { ok: true })
    const w1 = buildSession({ snapshot: w1Snap, out: path.join(root, 'w1'), dataAsOf: '2026-11-04' })
    const wm1 = JSON.parse(fs.readFileSync(w1.manifest))
    wm1.card_materials_gaps = [
      ...(wm1.card_materials_gaps ?? []),
      'ep69/cowork/brief.research.json: missing',
      'ep69/really-missing.json: missing',
      'ep69/sector-board.json: missing',
      'ep69/calls.json.bak: missing',
    ]
    const w2Snap = wedNumbersSnapshot({ date: '2026-11-04', episode: 'ep69', withBrief: true })
    addJson(w2Snap, 'ep69/calls.json', { ok: true })
    const wSuppOut = path.join(root, 'w-supp')
    const wSupp = buildSession({ snapshot: w2Snap, out: wSuppOut, dataAsOf: '2026-11-04', supplement: true, previousManifest: wm1 })
    const wsm = JSON.parse(fs.readFileSync(wSupp.manifest))
    const wsr = JSON.parse(fs.readFileSync(path.join(wSuppOut, 'readiness.json')))
    const wFirst = firstScreenOf(wsm)
    assert.ok(!wFirst.includes('ep69/cowork/brief.research.json: missing'), wFirst)
    assert.ok(!wFirst.includes('ep69/sector-board.json: missing'), wFirst)
    assert.ok(wFirst.includes('- ep69/really-missing.json：'), wFirst)
    assert.ok(wFirst.includes('- ep69/calls.json.bak：'), wFirst)
    for (const rawGap of ['ep69/cowork/brief.research.json: missing', 'ep69/really-missing.json: missing', 'ep69/sector-board.json: missing', 'ep69/calls.json.bak: missing']) {
      assert.ok(wsr.card_materials_gaps.includes(rawGap), `readiness.card_materials_gaps missing ${rawGap}`)
      assert.ok(wsm.card_materials_gaps.includes(rawGap), `manifest.card_materials_gaps missing ${rawGap}`)
      assert.ok(wsr.gaps.includes(`card-materials: ${rawGap}`), `readiness.gaps missing ${rawGap}`)
      assert.ok(wsm.gaps.includes(`card-materials: ${rawGap}`), `manifest.gaps missing ${rawGap}`)
    }

    // 4a) Friday supplement: hides delivered brief gap, keeps genuinely missing card gap, JSONs unchanged.
    const f1Snap = friNumbersSnapshot({ date: '2026-10-30', episode: 'ep68', withBrief: false })
    const f1 = buildSession({ snapshot: f1Snap, out: path.join(root, 'f1'), dataAsOf: '2026-10-30' })
    const fm1 = JSON.parse(fs.readFileSync(f1.manifest))
    fm1.card_materials_gaps = [
      ...(fm1.card_materials_gaps ?? []),
      'ep68/cowork/brief.research.json: missing',
      'ep68/really-missing.json: missing',
    ]
    const f2Snap = friNumbersSnapshot({ date: '2026-10-30', episode: 'ep68', withBrief: true })
    const fSuppOut = path.join(root, 'f-supp')
    buildSession({ snapshot: f2Snap, out: fSuppOut, dataAsOf: '2026-10-30', supplement: true, previousManifest: fm1 })
    const fsm = JSON.parse(fs.readFileSync(path.join(fSuppOut, 'upload-manifest.json')))
    const fsr = JSON.parse(fs.readFileSync(path.join(fSuppOut, 'readiness.json')))
    const fFirst = firstScreenOf(fsm)
    assert.ok(!fFirst.includes('ep68/cowork/brief.research.json: missing'), fFirst)
    assert.ok(fFirst.includes('- ep68/really-missing.json：'), fFirst)
    assert.ok(fsr.card_materials_gaps.includes('ep68/cowork/brief.research.json: missing'))
    assert.ok(fsm.card_materials_gaps.includes('ep68/cowork/brief.research.json: missing'))
    assert.ok(fsr.gaps.includes('card-materials: ep68/cowork/brief.research.json: missing'))
    assert.ok(fsm.gaps.includes('card-materials: ep68/cowork/brief.research.json: missing'))

    // 4b) Friday supplement where every gap is filtered out prints "- 無缺件" while JSONs keep the gap.
    const fc1Snap = friNumbersSnapshot({ date: '2026-10-30', episode: 'ep68', withBrief: false })
    for (const s of [fc1Snap]) {
      addJson(s, 'ep68/weekly-scorecard-delivery.json', { episode: 'ep68', window: { end: '2026-10-30' } })
      replaceFile(s, 'ep68/weekly-scorecard-2026-10-30-data.csv', 'code,day\n9991,2026-10-30(Fri)\n')
      addJson(s, 'ep66/event-forward-register.json', { episode: 'ep66' })
      addJson(s, 'ep68/每週台股大小事/calendar.json', { window: { start: '2026-11-02', end: '2026-11-08' }, events: [] })
    }
    const fc1 = buildSession({ snapshot: fc1Snap, out: path.join(root, 'fc1'), dataAsOf: '2026-10-30' })
    const fcm1 = JSON.parse(fs.readFileSync(fc1.manifest))
    fcm1.card_materials_gaps = ['ep68/cowork/brief.research.json: missing']
    fcm1.method_gaps = []
    const fc2Snap = friNumbersSnapshot({ date: '2026-10-30', episode: 'ep68', withBrief: true })
    addJson(fc2Snap, 'ep68/weekly-scorecard-delivery.json', { episode: 'ep68', window: { end: '2026-10-30' } })
    replaceFile(fc2Snap, 'ep68/weekly-scorecard-2026-10-30-data.csv', 'code,day\n9991,2026-10-30(Fri)\n')
    addJson(fc2Snap, 'ep66/event-forward-register.json', { episode: 'ep66' })
    addJson(fc2Snap, 'ep68/每週台股大小事/calendar.json', { window: { start: '2026-11-02', end: '2026-11-08' }, events: [] })
    const fcSuppOut = path.join(root, 'fc-supp')
    buildSession({ snapshot: fc2Snap, out: fcSuppOut, dataAsOf: '2026-10-30', supplement: true, previousManifest: fcm1 })
    const fcsm = JSON.parse(fs.readFileSync(path.join(fcSuppOut, 'upload-manifest.json')))
    const fcsr = JSON.parse(fs.readFileSync(path.join(fcSuppOut, 'readiness.json')))
    const fcFirst = firstScreenOf(fcsm)
    assert.ok(fcFirst.includes('這集該有的都到了'), fcFirst)
    assert.ok(!fcFirst.includes('ep68/cowork/brief.research.json'), fcFirst)
    assert.ok(!fcFirst.includes('- 未讀到：'), fcFirst)
    assert.ok(fcsr.gaps.includes('card-materials: ep68/cowork/brief.research.json: missing'))
    assert.ok(fcsm.gaps.includes('card-materials: ep68/cowork/brief.research.json: missing'))

    // 5) 2027-01-06 (Wed) deferred industry map: pack 1 and supplement hide industry-map-packet.json gap on first screen,
    // both with and without "card-materials: " prefix, keep renewal line, and preserve JSON gaps.
    const renewalLine = '每日產業地圖續期中，今天沒有地圖，不算缺件。這一集不寫地圖排名，也不拿 2026-12-31(Thu) 以前的舊圖來講。'
    const mapGap = 'ep87/cowork/industry-map-packet.json:missing'
    const s2027NoBrief = wedNumbersSnapshot({ date: '2027-01-06', episode: 'ep87', withBrief: false })
    s2027NoBrief.gaps = [mapGap]
    const s2027Def = wedNumbersSnapshot({ date: '2027-01-06', episode: 'ep87', withBrief: true })
    const b87Row = s2027Def.files.find(r => r.path === 'ep87/cowork/brief.research.json')
    const b87 = JSON.parse(Buffer.from(b87Row.base64, 'base64'))
    b87.industry_map = { state: 'deferred' }
    replaceFile(s2027Def, b87Row.path, b87)
    s2027Def.gaps = [mapGap]

    const p2027Out = path.join(root, 'p2027')
    buildSession({ snapshot: s2027Def, out: p2027Out, dataAsOf: '2027-01-06' })
    const pm2027 = JSON.parse(fs.readFileSync(path.join(p2027Out, 'upload-manifest.json')))
    const pr2027 = JSON.parse(fs.readFileSync(path.join(p2027Out, 'readiness.json')))
    const p2027First = firstScreenOf(pm2027)
    assert.ok(!p2027First.includes(mapGap), p2027First)
    assert.ok(p2027First.includes(renewalLine), p2027First)
    assert.ok(pr2027.gaps.includes(mapGap))
    assert.ok(pm2027.gaps.includes(mapGap))

    const p2027FirstNoBrief = buildSession({ snapshot: s2027NoBrief, out: path.join(root, 'p2027-nb'), dataAsOf: '2027-01-06' })
    const m2027Nb = JSON.parse(fs.readFileSync(p2027FirstNoBrief.manifest))
    m2027Nb.card_materials_gaps = [...(m2027Nb.card_materials_gaps ?? []), mapGap]
    const s2027SuppOut = path.join(root, 's2027-supp')
    buildSession({ snapshot: s2027Def, out: s2027SuppOut, dataAsOf: '2027-01-06', supplement: true, previousManifest: m2027Nb })
    const sm2027 = JSON.parse(fs.readFileSync(path.join(s2027SuppOut, 'upload-manifest.json')))
    const sr2027 = JSON.parse(fs.readFileSync(path.join(s2027SuppOut, 'readiness.json')))
    const s2027First = firstScreenOf(sm2027)
    assert.ok(!s2027First.includes(mapGap), s2027First)
    assert.ok(s2027First.includes(renewalLine), s2027First)
    assert.ok(sr2027.gaps.includes(mapGap))
    assert.ok(sm2027.gaps.includes(mapGap))
    assert.ok(sr2027.gaps.includes(`card-materials: ${mapGap}`))
    assert.ok(sm2027.gaps.includes(`card-materials: ${mapGap}`))

    // Counterexamples for 5: industry_map.state === 'ready' and Friday still print the gap.
    const s2027Ready = structuredClone(s2027Def)
    b87.industry_map = { state: 'ready' }
    replaceFile(s2027Ready, b87Row.path, b87)
    run(s2027Ready, { dataAsOf: '2027-01-06', inspect(res) {
      const m = JSON.parse(fs.readFileSync(res.manifest))
      assert.ok(firstScreenOf(m).includes('產業地圖包（ep87/cowork/industry-map-packet.json）'))
    } })
    const s2027Fri = friNumbersSnapshot({ date: '2027-01-08', episode: 'ep88', withBrief: true })
    s2027Fri.gaps = ['ep88/cowork/industry-map-packet.json:missing']
    run(s2027Fri, { dataAsOf: '2027-01-08', inspect(res) {
      const m = JSON.parse(fs.readFileSync(res.manifest))
      assert.ok(firstScreenOf(m).includes('- ep88/cowork/industry-map-packet.json：'))
    } })

    // 6) 2026-12-30 (Wed) still prints the gap and has no renewal line.
    const s2026 = wedNumbersSnapshot({ date: '2026-12-30', episode: 'ep86', withBrief: true })
    const b86Row = s2026.files.find(r => r.path === 'ep86/cowork/brief.research.json')
    const b86 = JSON.parse(Buffer.from(b86Row.base64, 'base64'))
    b86.industry_map = { state: 'deferred' }
    replaceFile(s2026, b86Row.path, b86)
    s2026.gaps = ['ep86/cowork/industry-map-packet.json:missing']
    run(s2026, { dataAsOf: '2026-12-30', inspect(res) {
      const m = JSON.parse(fs.readFileSync(res.manifest))
      const first = firstScreenOf(m)
      assert.ok(first.includes('產業地圖包（ep86/cowork/industry-map-packet.json）'), first)
      assert.ok(!first.includes('每日產業地圖續期中'), first)
    } })

    // 7) Pack 1 (non-supplement) still prints non-missing card-materials gaps even for delivered files.
    const p1CardGap = wedNumbersSnapshot({ date: '2026-11-04', episode: 'ep69', withBrief: false })
    p1CardGap.gaps = ['card-materials: ep69/sector-board.json: synthetic']
    run(p1CardGap, { dataAsOf: '2026-11-04', inspect(res) {
      const m = JSON.parse(fs.readFileSync(res.manifest))
      const first = firstScreenOf(m)
      assert.ok(first.includes('族群榜資料（ep69/sector-board.json）：synthetic'), first)
      for (const gap of m.card_materials_gaps) {
        assert.ok(!first.includes('card-materials: '), first)
        assert.ok(m.gaps.includes(`card-materials: ${gap}`), gap)
      }
    } })
  } finally { fs.rmSync(root, { recursive: true, force: true }) }
})

test('JP-82 fix-7: real card-materials snapshot gaps, non-missing reasons preserved, and pack-1 coreReady numbersMissingNote', () => {
  const firstScreenOf = manifest => {
    const note = fs.readFileSync(manifest.files.at(-2).local_path, 'utf8')
    return note.split('## 本集固定單元')[0]
  }
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'jp82-fix7-'))
  try {
    // 1) Real auto-generated card-materials snapshot gap (no hand-editing m1.card_materials_gaps).
    const w1Snap = wedNumbersSnapshot({ date: '2026-11-04', episode: 'ep69', withBrief: false })
    w1Snap.gaps = ['ep69/cowork/brief.research.json:missing']
    const w1 = buildSession({ snapshot: w1Snap, out: path.join(root, 'w1'), dataAsOf: '2026-11-04' })
    const wm1 = JSON.parse(fs.readFileSync(w1.manifest))
    assert.ok(wm1.card_materials_gaps.includes('snapshot: ep69/cowork/brief.research.json:missing'), JSON.stringify(wm1.card_materials_gaps))
    const w2Snap = wedNumbersSnapshot({ date: '2026-11-04', episode: 'ep69', withBrief: true })
    const wSuppOut = path.join(root, 'w-supp')
    buildSession({ snapshot: w2Snap, out: wSuppOut, dataAsOf: '2026-11-04', supplement: true, previousManifest: wm1 })
    const wsm = JSON.parse(fs.readFileSync(path.join(wSuppOut, 'upload-manifest.json')))
    const wsr = JSON.parse(fs.readFileSync(path.join(wSuppOut, 'readiness.json')))
    const wFirst = firstScreenOf(wsm)
    assert.ok(!wFirst.includes('ep69/cowork/brief.research.json:missing'), wFirst)
    assert.ok(wsr.card_materials_gaps.includes('snapshot: ep69/cowork/brief.research.json:missing'))
    assert.ok(wsm.card_materials_gaps.includes('snapshot: ep69/cowork/brief.research.json:missing'))
    assert.ok(wsr.gaps.includes('card-materials: snapshot: ep69/cowork/brief.research.json:missing'))
    assert.ok(wsm.gaps.includes('card-materials: snapshot: ep69/cowork/brief.research.json:missing'))

    // 2) Only missing / missing/empty original may be filtered; other reasons must stay visible.
    const wmCopy = structuredClone(wm1)
    wmCopy.card_materials_gaps = [
      'snapshot: ep69/cowork/brief.research.json:sha_mismatch',
      'ep69/cowork/brief.research.json: unresolved artifact placeholder',
      'ep69/sector-board.json: missing/empty original',
    ]
    const wReasonOut = path.join(root, 'w-reason')
    buildSession({ snapshot: w2Snap, out: wReasonOut, dataAsOf: '2026-11-04', supplement: true, previousManifest: wmCopy })
    const wrm = JSON.parse(fs.readFileSync(path.join(wReasonOut, 'upload-manifest.json')))
    const wrFirst = firstScreenOf(wrm)
    assert.ok(wrFirst.includes('研究重點（ep69/cowork/brief.research.json）：sha_mismatch；unresolved artifact placeholder'), wrFirst)
    assert.ok(!wrFirst.includes('ep69/sector-board.json'), wrFirst)

    // Renewal Wednesday still prints non-missing industry-map-packet.json reasons.
    const s2027Err = wedNumbersSnapshot({ date: '2027-01-06', episode: 'ep87', withBrief: true })
    const b87Row = s2027Err.files.find(r => r.path === 'ep87/cowork/brief.research.json')
    const b87 = JSON.parse(Buffer.from(b87Row.base64, 'base64'))
    b87.industry_map = { state: 'deferred' }
    replaceFile(s2027Err, b87Row.path, b87)
    s2027Err.gaps = ['ep87/cowork/industry-map-packet.json:read_error']
    run(s2027Err, { dataAsOf: '2027-01-06', inspect(res) {
      const m = JSON.parse(fs.readFileSync(res.manifest))
      assert.ok(firstScreenOf(m).includes('產業地圖包（ep87/cowork/industry-map-packet.json）：read_error'))
    } })

    // 3) Pack 1 missing numbers with coreReady === false prints supplement line (matches first_pack_needs_supplement).
    const sFri = friNumbersSnapshot({ date: '2026-10-30', episode: 'ep68', withBrief: true })
    const b = readBrief(sFri)
    b.required_inputs.push({ role: 'mainline', path: 'ep68/research-mainline-shadow-issuance.json', bytes: 100, sha256: 'c'.repeat(64) })
    setBrief(sFri, b)
    sFri.files = sFri.files.filter(f => f.path !== 'ep68/editorial-intake.postclose-delta.json')
    run(sFri, { dataAsOf: '2026-10-30', inspect(res) {
      assert.equal(res.numbers_ready, false)
      assert.equal(res.core_ready, false)
      assert.equal(res.send_reason, 'research')
      const m = JSON.parse(fs.readFileSync(res.manifest))
      const note = fs.readFileSync(m.files.at(-2).local_path, 'utf8')
      assert.ok(note.includes('2026-10-30(Fri) 的官方收盤數字還沒到齊。包裡的盤前檔是更早的數字，不要寫成當天的；到了會跟補送一起來。'), note)
      assert.ok(!note.includes('18:40 那批再看一次'), note)
      assert.ok(!note.includes('研究重點還沒到。先用這一包寫'), note)
    } })
  } finally { fs.rmSync(root, { recursive: true, force: true }) }
})

test('JP-88 supplementPromise distinguishes bound brief with partial core gaps from absent/unbound brief', () => {
  const expectedFor = ep => `研究重點已經在這一包，照它寫。還缺的原件列在上面「本次缺件」。交件前再看一次 inbox，有 START-HERE-${ep}-supplement.md 就一起讀，兩份說法不同時以那一份為準。已經錄完就不改稿，也不換 Notion 頁。`

  // 1) Friday pack 1: brief bound (boundCount > 0), but previous Friday published-calls.json missing.
  const sFri = friNumbersSnapshot({ date: '2026-10-30', episode: 'ep68', withBrief: true })
  sFri.files = sFri.files.filter(row => row.path !== 'ep66/published-calls.json')
  run(sFri, { dataAsOf: '2026-10-30', inspect(result) {
    assert.equal(result.send_reason, 'numbers')
    assert.equal(result.core_ready, false)
    assert.ok(result.bound_input_count > 0)
    const m = JSON.parse(fs.readFileSync(result.manifest))
    const note = fs.readFileSync(m.files.at(-2).local_path, 'utf8')
    assert.doesNotMatch(note, /研究重點還沒到/u)
    assert.ok(note.includes(expectedFor('EP68')), note)
  } })

  // 2) Wednesday pack 1: brief bound (boundCount > 0), but one required input missing.
  const sWed = wedNumbersSnapshot({ date: '2026-11-04', episode: 'ep69', withBrief: true })
  const bWed = readBrief(sWed)
  bWed.required_inputs.push({ role: 'research_missing', path: 'ep69/editorial-intake-sources/research/missing-9991.json', bytes: 12, sha256: sha('missing-9991') })
  setBrief(sWed, bWed)
  run(sWed, { dataAsOf: '2026-11-04', inspect(result) {
    assert.equal(result.send_reason, 'numbers')
    assert.equal(result.core_ready, false)
    assert.ok(result.bound_input_count > 0)
    const m = JSON.parse(fs.readFileSync(result.manifest))
    const note = fs.readFileSync(m.files.at(-2).local_path, 'utf8')
    assert.doesNotMatch(note, /研究重點還沒到/u)
    assert.ok(note.includes(expectedFor('EP69')), note)
  } })

  // 3) Pack 1 with brief present but boundCount === 0 keeps original "研究重點還沒到" wording.
  const sUnbound = wedNumbersSnapshot({ date: '2026-11-04', episode: 'ep69', withBrief: true })
  const bUnbound = readBrief(sUnbound)
  bUnbound.required_inputs = [{ role: 'research_missing', path: 'ep69/editorial-intake-sources/research/missing-9991.json', bytes: 12, sha256: sha('missing-9991') }]
  setBrief(sUnbound, bUnbound)
  run(sUnbound, { dataAsOf: '2026-11-04', inspect(result) {
    assert.equal(result.send_reason, 'numbers')
    assert.equal(result.bound_input_count, 0)
    const m = JSON.parse(fs.readFileSync(result.manifest))
    const note = fs.readFileSync(m.files.at(-2).local_path, 'utf8')
    assert.match(note, /研究重點還沒到/u)
    assert.doesNotMatch(note, /研究重點已經在這一包/u)
  } })
})

// ---- JP-94 item 1: institutional flows summary & same-day tag ----
function syntheticRecordingMarketPack({ episodeNum = 83, dates = ['2026-12-23'], fetchedAt = '2026-12-23 16:01:00', twseIt = -1234567890, twseTotal = 4567890123, tpexIt = 345678901, tpexTotal = -567890123, status = 'published', evidence = [] } = {}) {
  const flow = (net) => status === 'published'
    ? { buy_ntd: Math.max(net, 0) + 100000000, sell_ntd: Math.max(-net, 0) + 100000000, net_ntd: net, data_status: 'published' }
    : { buy_ntd: 0, sell_ntd: 0, net_ntd: 0, data_status: 'not_published' }
  const rows = dates.flatMap((date) => [
    { date, market: 'twse', index_id: 'TAIEX', index_basis: 'price_index', index_close: 20000, index_change_pts: 100, institutional_flows: { investment_trust: flow(twseIt), three_major_total: flow(twseTotal) } },
    { date, market: 'tpex', index_id: 'TPEX_WEIGHTED', index_basis: 'price_index', index_close: 250, index_change_pts: 1, institutional_flows: { investment_trust: flow(tpexIt), three_major_total: flow(tpexTotal) } },
  ])
  return { schema_version: 'market-pack/v1', episode: episodeNum, session_dates: dates, as_of: dates.at(-1), fetched_at: fetchedAt, rows, source_evidence: evidence }
}

test('JP-94 item 1: START-HERE prints institutional flows under recording-market-pack.json with 21:30 tag', () => {
  const cases = [
    { label: 'same-day 16:01', date: '2026-12-23', fetchedAt: '2026-12-23 16:01:00', expectedTag: '當天版，證交所晚上會修正', expectedDisplay: '2026-12-23 16:01' },
    { label: 'same-day 21:29:59 boundary', date: '2026-12-23', fetchedAt: '2026-12-23 21:29:59', expectedTag: '當天版，證交所晚上會修正', expectedDisplay: '2026-12-23 21:29' },
    { label: 'same-day 21:30:00 boundary', date: '2026-12-23', fetchedAt: '2026-12-23 21:30:00', expectedTag: '已是修正後', expectedDisplay: '2026-12-23 21:30' },
    { label: 'same-day 21:45', date: '2026-12-23', fetchedAt: '2026-12-23 21:45:00', expectedTag: '已是修正後', expectedDisplay: '2026-12-23 21:45' },
    { label: 'next-day 15:35', date: '2026-12-23', fetchedAt: '2026-12-24 15:35:00', expectedTag: '已是修正後', expectedDisplay: '2026-12-24 15:35' },
    { label: 'holiday EP86 12/31 fetched 1/1 15:35', date: '2026-12-31', fetchedAt: '2027-01-01 15:35:00', expectedTag: '已是修正後', expectedDisplay: '2027-01-01 15:35' },
    { label: 'ISO UTC 08:01Z = Taipei 16:01', date: '2026-12-23', fetchedAt: '2026-12-23T08:01:00Z', expectedTag: '當天版，證交所晚上會修正', expectedDisplay: '2026-12-23 16:01' },
    { label: 'ISO UTC 13:45Z = Taipei 21:45', date: '2026-12-23', fetchedAt: '2026-12-23T13:45:00Z', expectedTag: '已是修正後', expectedDisplay: '2026-12-23 21:45' },
  ]
  for (const c of cases) {
    const s = c.date === '2026-12-31'
      ? friNumbersSnapshot({ date: '2027-01-01', dataAsOf: '2026-12-31', episode: 'ep86' })
      : wedNumbersSnapshot({ date: '2026-12-23', dataAsOf: '2026-12-23', episode: 'ep83', useRecordingPack: true })
    const ep = c.date === '2026-12-31' ? 'ep86' : 'ep83'
    const epNum = c.date === '2026-12-31' ? 86 : 83
    const airDate = c.date === '2026-12-31' ? '2027-01-01' : '2026-12-23'
    const packObj = syntheticRecordingMarketPack({ episodeNum: epNum, dates: [c.date], fetchedAt: c.fetchedAt, twseIt: -1234567890, twseTotal: 4567890123, tpexIt: 345678901, tpexTotal: -567890123 })
    const packRaw = Buffer.from(JSON.stringify(packObj, null, 1) + '\n')
    replaceFile(s, `${ep}/recording-market-pack.json`, packRaw)
    run(s, { dataAsOf: c.date, deadlineReached: c.date === '2026-12-31', inspect(res) {
      const m = JSON.parse(fs.readFileSync(res.manifest))
      const emittedPack = m.files.find(r => r.source === `${ep}/recording-market-pack.json`)
      assert.deepEqual(fs.readFileSync(emittedPack.local_path), packRaw, `${c.label}: pack bytes must stay unchanged (${airDate})`)
      assert.equal(emittedPack.sha256, sha(packRaw), `${c.label}: pack sha must stay unchanged`)
      const note = fs.readFileSync(m.files.at(-2).local_path, 'utf8')
      const lines = note.split('\n')
      const packLineIdx = lines.findIndex(l => l.startsWith(`- ${ep}/recording-market-pack.json → `))
      assert.ok(packLineIdx >= 0, `${c.label}: pack line missing`)
      const block = lines.slice(packLineIdx + 1, packLineIdx + 8).join('\n')
      assert.ok(block.includes('上市（TWSE）法人淨額（億元）'), `${c.label}: ${block}`)
      assert.ok(block.includes(`${c.date}：上市投信 -12.3 億｜三大法人合計 +45.7 億（抓取 ${c.expectedDisplay}，${c.expectedTag}）`), `${c.label}: ${block}`)
      assert.ok(block.includes('上櫃（TPEx）法人淨額（億元）'), `${c.label}: ${block}`)
      assert.ok(block.includes(`${c.date}：上櫃投信 +3.5 億｜三大法人合計 -5.7 億（抓取 ${c.expectedDisplay}，${c.expectedTag}）`), `${c.label}: ${block}`)
      assert.ok(block.includes('這週合計用這張表加，不要拿上一集口播的數字加。'), `${c.label}: ${block}`)
      // Two markets must never be summed together (-12.3 + 3.5 = -8.8; 45.7 - 5.7 = 40.0).
      assert.ok(!block.includes('-8.8'), `${c.label}: must not mix TWSE and TPEx`)
      assert.ok(!block.includes('40.0'), `${c.label}: must not mix TWSE and TPEx`)
    } })
  }
})

test('JP-94 item 1: prefers source_evidence flow_primary fetched_at, avoids -0.0, handles not_published and missing/corrupt pack', () => {
  // Per-day/market flow_primary fetched_at overrides top-level pack.fetched_at.
  const sEv = wedNumbersSnapshot({ date: '2026-12-23', dataAsOf: '2026-12-23', episode: 'ep83', useRecordingPack: true })
  const evPack = syntheticRecordingMarketPack({
    episodeNum: 83,
    dates: ['2026-12-23'],
    fetchedAt: '2026-12-24 15:35:00',
    twseIt: -1000000,
    twseTotal: 0,
    evidence: [
      { role: 'flow_primary', market: 'twse', returned_date: '2026-12-23', fetched_at: '2026-12-23 16:01:00' },
      { role: 'flow_primary', market: 'tpex', returned_date: '2026-12-23', fetched_at: '2026-12-23 21:45:00' },
    ],
  })
  replaceFile(sEv, 'ep83/recording-market-pack.json', evPack)
  run(sEv, { dataAsOf: '2026-12-23', inspect(res) {
    const m = JSON.parse(fs.readFileSync(res.manifest))
    const note = fs.readFileSync(m.files.at(-2).local_path, 'utf8')
    assert.ok(note.includes('2026-12-23：上市投信 0.0 億｜三大法人合計 0.0 億（抓取 2026-12-23 16:01，當天版，證交所晚上會修正）'), note)
    assert.ok(!note.includes('-0.0'), note)
    assert.ok(note.includes('2026-12-23：上櫃投信 +3.5 億｜三大法人合計 -5.7 億（抓取 2026-12-23 21:45，已是修正後）'), note)
  } })

  // not_published prints 還沒公布 and never prints 0 / 0.0 億.
  const sUnpub = wedNumbersSnapshot({ date: '2026-12-23', dataAsOf: '2026-12-23', episode: 'ep83', useRecordingPack: true })
  replaceFile(sUnpub, 'ep83/recording-market-pack.json', syntheticRecordingMarketPack({ episodeNum: 83, dates: ['2026-12-23'], fetchedAt: '2026-12-23 16:01:00', status: 'not_published' }))
  run(sUnpub, { dataAsOf: '2026-12-23', inspect(res) {
    const m = JSON.parse(fs.readFileSync(res.manifest))
    const note = fs.readFileSync(m.files.at(-2).local_path, 'utf8')
    assert.ok(note.includes('2026-12-23：上市投信 還沒公布｜三大法人合計 還沒公布'), note)
    assert.ok(note.includes('2026-12-23：上櫃投信 還沒公布｜三大法人合計 還沒公布'), note)
    assert.ok(!note.includes('0.0 億'), note)
  } })

  // Corrupt JSON or empty rows still ships the packet and writes 這次沒有法人總額.
  for (const [label, payload] of [['corrupt json', '{corrupt'], ['empty rows', JSON.stringify({ schema_version: 'market-pack/v1', rows: [] })]]) {
    const sBad = wedNumbersSnapshot({ date: '2026-12-23', dataAsOf: '2026-12-23', episode: 'ep83', useRecordingPack: true })
    replaceFile(sBad, 'ep83/recording-market-pack.json', payload)
    run(sBad, { dataAsOf: '2026-12-23', deadlineReached: true, inspect(res) {
      assert.ok(res.manifest, `${label}: main packet must ship`)
      const m = JSON.parse(fs.readFileSync(res.manifest))
      const note = fs.readFileSync(m.files.at(-2).local_path, 'utf8')
      assert.ok(note.includes('這次沒有法人總額'), `${label}: ${note}`)
    } })
  }

  // Missing all 4 market-pack candidates still ships the packet and writes a standalone 這次沒有法人總額 line.
  const sMiss = wedNumbersSnapshot({ date: '2026-12-23', dataAsOf: '2026-12-23', episode: 'ep83', useRecordingPack: false })
  run(sMiss, { dataAsOf: '2026-12-23', inspect(res) {
    assert.ok(res.manifest)
    const m = JSON.parse(fs.readFileSync(res.manifest))
    const note = fs.readFileSync(m.files.at(-2).local_path, 'utf8')
    assert.ok(note.includes('\n- 這次沒有法人總額\n'), note)
    assert.ok(!note.includes('- ep83/recording-market-pack.json：這次沒有法人總額'), note)
  } })
})

// ---- JP-94 item 3: friday-published.json rule and Friday START-HERE pointer ----
test('JP-94 item 3: Friday START-HERE points to friday-published.json rule across feed 1, supplement, and feed 2; Wednesday omits it', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'jp94-item3-'))
  try {
    const f1Snap = friNumbersSnapshot({ date: '2026-10-30', episode: 'ep68', withBrief: false })
    const f1 = buildSession({ snapshot: f1Snap, out: path.join(root, 'f1'), dataAsOf: '2026-10-30' })
    const m1 = JSON.parse(fs.readFileSync(f1.manifest))
    const n1 = fs.readFileSync(m1.files.at(-2).local_path, 'utf8')
    const expected = '週五圖卡實際發文後，照 method/app-card-rules.md〈週五圖卡發文後回交（friday-published.json）〉在 outbox/ep68/cards/published/friday-published.json 補交發出去的那版（最晚週一 12:00）。'
    assert.ok(n1.includes(expected), n1)

    const fSuppSnap = friNumbersSnapshot({ date: '2026-10-30', episode: 'ep68', withBrief: true })
    const fSupp = buildSession({ snapshot: fSuppSnap, out: path.join(root, 'supp'), dataAsOf: '2026-10-30', supplement: true, previousManifest: m1 })
    const ms = JSON.parse(fs.readFileSync(fSupp.manifest))
    assert.ok(fs.readFileSync(ms.files.at(-2).local_path, 'utf8').includes(expected))

    const f2Snap = friNumbersSnapshot({ date: '2026-10-30', episode: 'ep68', withBrief: true })
    addJson(f2Snap, 'ep68/late-note.json', { ok: true })
    const f2 = buildSession({ snapshot: f2Snap, out: path.join(root, 'f2'), dataAsOf: '2026-10-30', feedNumber: 2, previousManifest: m1 })
    const m2 = JSON.parse(fs.readFileSync(f2.manifest))
    assert.ok(fs.readFileSync(m2.files.at(-2).local_path, 'utf8').includes(expected))

    const wSnap = wedNumbersSnapshot({ date: '2026-11-04', episode: 'ep69', withBrief: true })
    const w = buildSession({ snapshot: wSnap, out: path.join(root, 'wed'), dataAsOf: '2026-11-04' })
    const mw = JSON.parse(fs.readFileSync(w.manifest))
    assert.ok(!fs.readFileSync(mw.files.at(-2).local_path, 'utf8').includes('friday-published.json'))
  } finally { fs.rmSync(root, { recursive: true, force: true }) }
})

test('JP-94 item 3: app-card-rules.md defines friday-published.json path, timing, and exact schema after 交件前實看與交付', () => {
  const rules = fs.readFileSync(new URL('../method/app-card-rules.md', import.meta.url), 'utf8')
  const deliveryIdx = rules.indexOf('## 交件前實看與交付')
  const pubIdx = rules.indexOf('## 週五圖卡發文後回交（friday-published.json）')
  assert.ok(deliveryIdx >= 0 && pubIdx > deliveryIdx, 'new section must appear after 交件前實看與交付')
  const section = rules.slice(pubIdx)
  for (const needle of [
    'outbox/ep<N>/cards/published/friday-published.json',
    'outbox/ep86/cards/published/friday-published.json',
    'cards/r<N+1>',
    'friday-published-2.json',
    'Buffer 連接器',
    '最晚週一 12:00',
    '"schema": "friday-published/v1"',
  ]) {
    assert.ok(section.includes(needle), `missing ${needle}`)
  }
  const jsonMatch = /```json\n([\s\S]*?)\n```/u.exec(section)
  assert.ok(jsonMatch, 'missing JSON schema example')
  const sample = JSON.parse(jsonMatch[1])
  assert.deepEqual(Object.keys(sample), ['schema', 'episode', 'platform', 'publication_id', 'published_at', 'caption', 'alt_texts', 'last', 'next'])
  assert.equal(sample.schema, 'friday-published/v1')
  assert.ok(!section.includes('漏交要有人知道'), 'monitoring section belongs to a separate task')
})

// ---- JP-94 item 2: clean first-screen gap classification ----
const gapSamples1225 = JSON.parse(fs.readFileSync(new URL('./fixtures/start-here-gaps-1225.json', import.meta.url), 'utf8'))

test('JP-94 item 2: classifies real EP82, EP83, and EP84 gap samples to exact counts', async () => {
  const { classifyFirstScreenGaps, formatFirstScreenGaps } = await import('./lib/drive-session/start-here-gaps.mjs')

  // EP82 (Fri, 84 lines -> 42 unique: 40 collapsed, 2 expected)
  const ep82 = gapSamples1225.EP82
  const r82 = classifyFirstScreenGaps(ep82.gaps, { ...ep82, feedNumber: 1, supplement: false, presentPaths: new Set(), deliveredPaths: new Set() })
  assert.equal(r82.collapsed.length, 40, JSON.stringify(r82))
  assert.deepEqual(r82.expected.map(x => x.key), ['ep82/cowork/brief.research.json', 'ep82/research-mainline-shadow-settlement.json'])
  assert.equal(r82.lateScan.length, 0)
  const t82 = formatFirstScreenGaps(ep82.gaps, { ...ep82, feedNumber: 1, supplement: false, presentPaths: new Set(), deliveredPaths: new Set() })
  assert.ok(t82.startsWith('這集該有、但還沒到（2 項）：\n'), t82)
  assert.ok(t82.includes('研究重點（ep82/cowork/brief.research.json）：17:10 前會補送；沒有就看 18:40 的第 2 包'), t82)
  assert.ok(t82.includes('正式機本來就不產的 40 個檔（圖卡資料、開獎、預告清單、行事曆由寫稿端做，其他是停用的舊檔），不用等也不用找。'), t82)

  // EP83 (Wed, 27 lines -> 16 unique: 12 collapsed, 1 brief + 2 scorecard + 1 tracking escape when absent)
  const ep83 = gapSamples1225.EP83
  const r83Absent = classifyFirstScreenGaps(ep83.gaps, { ...ep83, feedNumber: 1, supplement: false, presentPaths: new Set(), deliveredPaths: new Set() })
  assert.equal(r83Absent.collapsed.length, 12, JSON.stringify(r83Absent))
  assert.deepEqual(r83Absent.expected.map(x => x.key), [
    'ep83/cowork/brief.research.json',
    'ep83/weekly-scorecard-delivery.json',
    'ep83/weekly-scorecard-2026-12-23-data.json|csv',
    '../.tmp/runtime-dependencies/workspace/docs/podcast/tracking-universe.md',
  ])
  assert.equal(r83Absent.scorecardAttachedDate, null)
  assert.equal(r83Absent.suppressedTrackingEscape, false)

  // EP83 with Tuesday scorecard (window.end=2026-12-22) AND tracking-universe.snapshot.md attached
  const ep83Present = new Set([
    'ep83/weekly-scorecard-delivery.json',
    'ep83/weekly-scorecard-2026-12-22-data.json',
    'ep83/editorial-intake-sources/preclose/tracking-universe.snapshot.md',
  ])
  const r83Attached = classifyFirstScreenGaps(ep83.gaps, {
    ...ep83, feedNumber: 1, supplement: false,
    presentPaths: ep83Present, deliveredPaths: ep83Present,
    weeklyScorecardDelivery: { episode: 'ep83', window: { end: '2026-12-22' } },
  })
  assert.equal(r83Attached.collapsed.length, 12, JSON.stringify(r83Attached))
  assert.deepEqual(r83Attached.expected.map(x => x.key), ['ep83/cowork/brief.research.json'])
  assert.equal(r83Attached.scorecardAttachedDate, '12/22(二)')
  assert.equal(r83Attached.suppressedTrackingEscape, true)
  const t83 = formatFirstScreenGaps(ep83.gaps, {
    ...ep83, feedNumber: 1, supplement: false,
    presentPaths: ep83Present, deliveredPaths: ep83Present,
    weeklyScorecardDelivery: { episode: 'ep83', window: { end: '2026-12-22' } },
  })
  assert.ok(t83.startsWith('這集該有、但還沒到（1 項）：\n'), t83)
  assert.ok(t83.includes('對帳單已附，資料截到 12/22(二)'), t83)
  assert.ok(!t83.includes('tracking-universe.md'), t83)
  assert.ok(t83.includes('正式機本來就不產的 12 個檔'), t83)

  // EP84 (Fri, 69 lines -> 36 unique: 32 collapsed, 2 lateScan, 2 expected)
  const ep84 = gapSamples1225.EP84
  const r84 = classifyFirstScreenGaps(ep84.gaps, { ...ep84, feedNumber: 1, supplement: false, presentPaths: new Set(), deliveredPaths: new Set() })
  assert.equal(r84.collapsed.length, 32, JSON.stringify(r84))
  assert.deepEqual(r84.lateScan.map(x => x.key).sort(), ['ep84/biaotai-raw-scan.complete.json', 'ep84/biaotai-raw-scan.json'])
  assert.deepEqual(r84.expected.map(x => x.key), ['ep84/cowork/brief.research.json', '研究主線名單未發行'])
  const t84 = formatFirstScreenGaps(ep84.gaps, { ...ep84, feedNumber: 1, supplement: false, presentPaths: new Set(), deliveredPaths: new Set() })
  assert.ok(t84.startsWith('這集該有、但還沒到（2 項）：\n'), t84)
  assert.ok(t84.includes('全市場掃描 20:00 左右才做好，不會放進這兩包'), t84)
  assert.ok(!t84.includes('biaotai-raw-scan.json：17:10'), t84)
  assert.ok(!t84.includes('biaotai-raw-scan.json：補送'), t84)
  assert.ok(t84.includes('正式機本來就不產的 32 個檔'), t84)
})

test('JP-94 item 2: counterexamples — non-missing reasons, present-but-invalid, unknown files, feed 2, tracking escape, scorecard data missing, all-arrived', async () => {
  const { formatFirstScreenGaps } = await import('./lib/drive-session/start-here-gaps.mjs')

  // 1) Non-produced file with non-missing reason (sha_mismatch) MUST stay listed.
  const tSha = formatFirstScreenGaps(['ep86/published-calls.json:sha_mismatch'], {
    episode: 'ep86', priorEpisode: 'ep84', slot: 'fri', dataAsOf: '2026-12-31', feedNumber: 1, supplement: false,
    presentPaths: new Set(['ep86/published-calls.json']), deliveredPaths: new Set(['ep86/published-calls.json']),
  })
  assert.ok(tSha.includes('ep86/published-calls.json：sha_mismatch'), tSha)
  assert.ok(!tSha.includes('正式機本來就不產'), tSha)

  // 2) published-calls.json present with missing/invalid AND missing -> more severe wins, says 有這個檔，但內容不對.
  const tInvalid = formatFirstScreenGaps([
    'ep80/published-calls.json: missing',
    'ep80/published-calls.json: missing/invalid previous Friday snapshot',
  ], {
    episode: 'ep82', priorEpisode: 'ep80', slot: 'fri', dataAsOf: '2026-12-18', feedNumber: 1, supplement: false,
    presentPaths: new Set(['ep80/published-calls.json']), deliveredPaths: new Set(['ep80/published-calls.json']),
  })
  assert.ok(tInvalid.includes('ep80/published-calls.json：有這個檔，但內容不對'), tInvalid)
  assert.ok(!tInvalid.includes('正式機本來就不產'), tInvalid)

  // 3) Unknown filename MUST stay listed with its original name.
  const tUnknown = formatFirstScreenGaps(['ep86/brand-new-file.json:missing'], {
    episode: 'ep86', priorEpisode: 'ep84', slot: 'fri', dataAsOf: '2026-12-31', feedNumber: 1, supplement: false,
    presentPaths: new Set(), deliveredPaths: new Set(),
  })
  assert.ok(tUnknown.includes('ep86/brand-new-file.json'), tUnknown)
  assert.ok(!tUnknown.includes('正式機本來就不產'), tUnknown)

  // 4) Brief missing on Friday feed 2 says 今天不會再有了, never 等補送 / 等第 2 包.
  const tFeed2 = formatFirstScreenGaps(['ep86/cowork/brief.research.json: missing producer brief'], {
    episode: 'ep86', priorEpisode: 'ep84', slot: 'fri', dataAsOf: '2026-12-31', feedNumber: 2, supplement: false,
    presentPaths: new Set(), deliveredPaths: new Set(),
  })
  assert.ok(tFeed2.includes('今天不會再有了'), tFeed2)
  assert.ok(!tFeed2.includes('補送'), tFeed2)
  assert.ok(!tFeed2.includes('18:40'), tFeed2)

  // 5) tracking-universe.md with read_error stays listed even when snapshot IS present.
  const tTrackErr = formatFirstScreenGaps(['card-materials: snapshot: ../.tmp/runtime-dependencies/workspace/docs/podcast/tracking-universe.md:read_error'], {
    episode: 'ep83', priorEpisode: 'ep81', slot: 'wed', dataAsOf: '2026-12-23', feedNumber: 1, supplement: false,
    presentPaths: new Set(['ep83/editorial-intake-sources/preclose/tracking-universe.snapshot.md']),
    deliveredPaths: new Set(['ep83/editorial-intake-sources/preclose/tracking-universe.snapshot.md']),
  })
  assert.ok(tTrackErr.includes('tracking-universe.md：read_error'), tTrackErr)

  // 6) Tuesday scorecard delivery present WITHOUT matching Tuesday data file does NOT hide the missing data gap.
  const tScMiss = formatFirstScreenGaps([
    'ep83/weekly-scorecard-delivery.json: missing/same-period mismatch',
    'ep83/weekly-scorecard-2026-12-23-data.json|csv: missing',
  ], {
    episode: 'ep83', priorEpisode: 'ep81', slot: 'wed', dataAsOf: '2026-12-23', feedNumber: 1, supplement: false,
    presentPaths: new Set(['ep83/weekly-scorecard-delivery.json']),
    deliveredPaths: new Set(['ep83/weekly-scorecard-delivery.json']),
    weeklyScorecardDelivery: { episode: 'ep83', window: { end: '2026-12-22' } },
  })
  assert.ok(tScMiss.includes('ep83/weekly-scorecard-2026-12-23-data.json|csv'), tScMiss)
  assert.ok(!tScMiss.includes('對帳單已附'), tScMiss)

  // 7) When all expected items arrived (only non-produced collapsed), says 這集該有的都到了.
  const tAll = formatFirstScreenGaps(['predictions.json:missing', 'event-horizon.json:missing'], {
    episode: 'ep86', priorEpisode: 'ep84', slot: 'fri', dataAsOf: '2026-12-31', feedNumber: 1, supplement: false,
    presentPaths: new Set(), deliveredPaths: new Set(),
  })
  assert.ok(tAll.startsWith('這集該有的都到了\n'), tAll)
  assert.ok(tAll.includes('正式機本來就不產的 2 個檔'), tAll)

  // 8) EP86+ has no 研究主線名單/結果 gap in normal Friday flow; updated wording in START-HERE.
  const s86 = friNumbersSnapshot({ date: '2027-01-01', dataAsOf: '2026-12-31', episode: 'ep86', withBrief: true })
  run(s86, { dataAsOf: '2026-12-31', deadlineReached: true, inspect(res) {
    const m = JSON.parse(fs.readFileSync(res.manifest))
    const note = fs.readFileSync(m.files.at(-2).local_path, 'utf8')
    assert.ok(!note.includes('研究主線名單') && !note.includes('研究主線結果'), note)
    assert.ok(note.includes('預告和行事曆由寫稿端自己查，正式機不附'), note)
    assert.ok(!note.includes('見具名 gap'), note)
    assert.ok(!note.includes('缺件照下列 gaps'), note)
    assert.ok(!note.includes('缺件統一列在第一屏'), note)
  } })

  // 9) Formatter error falls back to legacy "- 未讀到：" lines and still ships the packet.
  const sFallback = friNumbersSnapshot({ date: '2027-01-01', dataAsOf: '2026-12-31', episode: 'ep86', withBrief: true })
  sFallback.gaps = ['ep86/brand-new-file.json:missing']
  run(sFallback, {
    dataAsOf: '2026-12-31',
    deadlineReached: true,
    firstScreenGapFormatter: () => { throw Error('SYNTHETIC_FORMATTER_BOOM') },
    inspect(res) {
      assert.ok(res.manifest)
      const m = JSON.parse(fs.readFileSync(res.manifest))
      const note = fs.readFileSync(m.files.at(-2).local_path, 'utf8')
      assert.ok(note.includes('- 未讀到：ep86/brand-new-file.json:missing'), note)
    },
  })
})

test('JP-94 item 1: rejects malformed market packs and invalid timestamps without failing packet', async () => {
  const { formatInstitutionalFlowsSummary } = await import('./prepare-drive-session.mjs')

  // B1 / R1-blocker: duplicate market row, missing market, missing session_dates, as_of mismatch,
  // reversed dates, extra date, arithmetic mismatch, incomplete not_published -> 這次沒有法人總額.
  const basePack = syntheticRecordingMarketPack({ episodeNum: 83, dates: ['2026-12-22', '2026-12-23'], fetchedAt: '2026-12-23 16:01:00' })
  assert.ok(formatInstitutionalFlowsSummary(basePack).join('\n').includes('上市（TWSE）法人淨額'))
  const dupTwse = structuredClone(basePack)
  dupTwse.rows[1] = structuredClone(dupTwse.rows[0])
  assert.deepEqual(formatInstitutionalFlowsSummary(dupTwse), ['  - 這次沒有法人總額'])
  const missingTpex = structuredClone(basePack)
  missingTpex.rows = missingTpex.rows.filter(r => r.market === 'twse')
  assert.deepEqual(formatInstitutionalFlowsSummary(missingTpex), ['  - 這次沒有法人總額'])
  const noSessions = structuredClone(basePack); delete noSessions.session_dates
  assert.deepEqual(formatInstitutionalFlowsSummary(noSessions), ['  - 這次沒有法人總額'])
  const badAsOf = structuredClone(basePack); badAsOf.as_of = '2026-12-22'
  assert.deepEqual(formatInstitutionalFlowsSummary(badAsOf), ['  - 這次沒有法人總額'])
  const extraDate = structuredClone(basePack)
  extraDate.rows.push({ ...structuredClone(basePack.rows[0]), date: '2026-12-24' })
  assert.deepEqual(formatInstitutionalFlowsSummary(extraDate), ['  - 這次沒有法人總額'])
  const missingTotal = structuredClone(basePack)
  delete missingTotal.rows[0].institutional_flows.three_major_total
  assert.deepEqual(formatInstitutionalFlowsSummary(missingTotal), ['  - 這次沒有法人總額'])
  const badStatus = structuredClone(basePack)
  badStatus.rows[0].institutional_flows.investment_trust.data_status = 'unknown'
  assert.deepEqual(formatInstitutionalFlowsSummary(badStatus), ['  - 這次沒有法人總額'])
  const badNet = structuredClone(basePack)
  badNet.rows[0].institutional_flows.investment_trust.net_ntd = null
  assert.deepEqual(formatInstitutionalFlowsSummary(badNet), ['  - 這次沒有法人總額'])
  const missingAsOf = structuredClone(basePack); delete missingAsOf.as_of
  assert.deepEqual(formatInstitutionalFlowsSummary(missingAsOf), ['  - 這次沒有法人總額'])
  const reversedDates = structuredClone(basePack); reversedDates.session_dates = ['2026-12-23', '2026-12-22']
  assert.deepEqual(formatInstitutionalFlowsSummary(reversedDates), ['  - 這次沒有法人總額'])
  const badArithmetic = structuredClone(basePack)
  badArithmetic.rows[0].institutional_flows.investment_trust.net_ntd = 99900000000
  assert.deepEqual(formatInstitutionalFlowsSummary(badArithmetic), ['  - 這次沒有法人總額'])
  const badUnpub = structuredClone(basePack)
  badUnpub.rows[0].institutional_flows.investment_trust = { data_status: 'not_published' }
  assert.deepEqual(formatInstitutionalFlowsSummary(badUnpub), ['  - 這次沒有法人總額'])
  const nonZeroUnpub = structuredClone(basePack)
  nonZeroUnpub.rows[0].institutional_flows.investment_trust = { buy_ntd: 1, sell_ntd: 0, net_ntd: 1, data_status: 'not_published' }
  assert.deepEqual(formatInstitutionalFlowsSummary(nonZeroUnpub), ['  - 這次沒有法人總額'])
  // M1: invalid timestamps must NOT be marked 已是修正後.
  for (const badTs of ['2026-12-23 29:66:00', '2026-02-30 16:00:00', '2026-02-30T10:00:00Z', '2026-12-23T25:00:00+08:00']) {
    const p = syntheticRecordingMarketPack({ episodeNum: 83, dates: ['2026-12-23'], fetchedAt: badTs })
    const out = formatInstitutionalFlowsSummary(p).join('\n')
    assert.ok(out.includes('抓取時間不明'), `${badTs}: ${out}`)
    assert.ok(!out.includes('已是修正後'), `${badTs}: ${out}`)
  }
  // M1 residual (R3): invalid flow_primary.fetched_at MUST NOT fall back to pack.fetched_at.
  for (const badEvTs of ['2026-12-23 29:66:00', '2026-12-23T24:00:00Z', '2026-12-23T16:00:00+24:00', '2026-12-23T16:00:00-02:60', '']) {
    const p = syntheticRecordingMarketPack({
      episodeNum: 83,
      dates: ['2026-12-23'],
      fetchedAt: '2026-12-23 22:00:00',
      evidence: [{ role: 'flow_primary', market: 'twse', returned_date: '2026-12-23', fetched_at: badEvTs }],
    })
    const out = formatInstitutionalFlowsSummary(p)
    const twseLine = out.find(l => l.includes('上市投信'))
    const tpexLine = out.find(l => l.includes('上櫃投信'))
    assert.ok(twseLine?.includes('抓取 不明，抓取時間不明'), `${badEvTs}: ${twseLine}`)
    assert.ok(!twseLine?.includes('2026-12-23 22:00') && !twseLine?.includes('已是修正後'), `${badEvTs}: ${twseLine}`)
    assert.ok(tpexLine?.includes('抓取 2026-12-23 22:00，已是修正後'), `${badEvTs}: ${tpexLine}`)
  }
  // Integration check: packet still ships with duplicate TWSE row and prints 這次沒有法人總額.
  const sDup = wedNumbersSnapshot({ date: '2026-12-23', dataAsOf: '2026-12-23', episode: 'ep83', useRecordingPack: true })
  const dupRaw = Buffer.from(JSON.stringify(dupTwse))
  replaceFile(sDup, 'ep83/recording-market-pack.json', dupRaw)
  run(sDup, { dataAsOf: '2026-12-23', inspect(res) {
    assert.ok(res.manifest)
    const m = JSON.parse(fs.readFileSync(res.manifest))
    const note = fs.readFileSync(m.files.at(-2).local_path, 'utf8')
    assert.ok(note.includes('這次沒有法人總額'), note)
    assert.ok(!note.includes('這週合計用這張表加'), note)
    const emitted = m.files.find(r => r.source === 'ep83/recording-market-pack.json')
    assert.deepEqual(fs.readFileSync(emitted.local_path), dupRaw)
  } })
})

test('JP-94 item 1: selects latest valid market pack across 4 candidates, ignores check-audit, and omits unchanged feed-2 summary', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'jp94-fix1a-'))
  try {
    const provPath = ep => `${ep}/editorial-intake-sources/preclose/market-pack.provisional.json`
    const postPath = ep => `${ep}/editorial-intake-sources/postclose/market-pack.postclose.json`
    const recPath = ep => `${ep}/recording-market-pack.json`
    const mktPath = ep => `${ep}/market-pack.json`

    // 1) Friday pack 1 with ONLY provisional (validation.overall=FAIL, fetched prev evening 18:30).
    const sFriProv = friNumbersSnapshot({ date: '2026-12-18', dataAsOf: '2026-12-18', episode: 'ep82', withBrief: false })
    sFriProv.files = sFriProv.files.filter(r => r.path !== postPath('ep82'))
    const provPack = syntheticRecordingMarketPack({ episodeNum: 82, dates: ['2026-12-18'], fetchedAt: '2026-12-17 18:30:00', twseIt: -1000000000, twseTotal: 2000000000 })
    provPack.validation = { overall: 'FAIL', errors: ['provisional：盤中資料不得進 canonical'] }
    replaceFile(sFriProv, provPath('ep82'), provPack)
    run(sFriProv, { dataAsOf: '2026-12-18', deadlineReached: true, inspect(res) {
      const m = JSON.parse(fs.readFileSync(res.manifest))
      const note = fs.readFileSync(m.files.at(-2).local_path, 'utf8')
      const lines = note.split('\n')
      const idx = lines.findIndex(l => l.startsWith(`- ${provPath('ep82')} → `))
      assert.ok(idx >= 0, note)
      assert.ok(lines.slice(idx + 1, idx + 8).join('\n').includes('當天版，證交所晚上會修正'), note)
      assert.equal((note.match(/這週合計用這張表加/gu) ?? []).length, 1, note)
    } })

    // 2) Friday pack 1 with postclose + provisional -> picks newer postclose once.
    const sFriBoth = friNumbersSnapshot({ date: '2026-12-25', dataAsOf: '2026-12-24', episode: 'ep84', withBrief: false })
    replaceFile(sFriBoth, provPath('ep84'), syntheticRecordingMarketPack({ episodeNum: 84, dates: ['2026-12-24'], fetchedAt: '2026-12-23 18:30:00', twseIt: -1100000000 }))
    replaceFile(sFriBoth, postPath('ep84'), syntheticRecordingMarketPack({ episodeNum: 84, dates: ['2026-12-24'], fetchedAt: '2026-12-24 18:45:00', twseIt: -3300000000 }))
    run(sFriBoth, { dataAsOf: '2026-12-24', deadlineReached: true, inspect(res) {
      const m = JSON.parse(fs.readFileSync(res.manifest))
      const note = fs.readFileSync(m.files.at(-2).local_path, 'utf8')
      const lines = note.split('\n')
      const idx = lines.findIndex(l => l.startsWith(`- ${postPath('ep84')} → `))
      assert.ok(idx >= 0, note)
      assert.ok(lines.slice(idx + 1, idx + 8).join('\n').includes('-33.0 億'), note)
      assert.equal((note.match(/這週合計用這張表加/gu) ?? []).length, 1, note)
    } })

    // 3) Wednesday pack 1 with 3 files -> picks latest fetched_at; ties keep priority order (recording > market > postclose > provisional).
    const sWed3 = wedNumbersSnapshot({ date: '2026-12-23', dataAsOf: '2026-12-23', episode: 'ep83', useRecordingPack: true })
    replaceFile(sWed3, recPath('ep83'), syntheticRecordingMarketPack({ episodeNum: 83, dates: ['2026-12-23'], fetchedAt: '2026-12-23 16:01:00', twseIt: -1000000000 }))
    replaceFile(sWed3, postPath('ep83'), syntheticRecordingMarketPack({ episodeNum: 83, dates: ['2026-12-23'], fetchedAt: '2026-12-23 21:45:00', twseIt: -2000000000 }))
    replaceFile(sWed3, provPath('ep83'), syntheticRecordingMarketPack({ episodeNum: 83, dates: ['2026-12-23'], fetchedAt: '2026-12-23 15:30:00', twseIt: -3000000000 }))
    run(sWed3, { dataAsOf: '2026-12-23', inspect(res) {
      const m = JSON.parse(fs.readFileSync(res.manifest))
      const note = fs.readFileSync(m.files.at(-2).local_path, 'utf8')
      const lines = note.split('\n')
      const idx = lines.findIndex(l => l.startsWith(`- ${postPath('ep83')} → `))
      assert.ok(lines.slice(idx + 1, idx + 8).join('\n').includes('-20.0 億'), note)
      assert.equal((note.match(/這週合計用這張表加/gu) ?? []).length, 1, note)
    } })
    const sWedTie = wedNumbersSnapshot({ date: '2026-12-23', dataAsOf: '2026-12-23', episode: 'ep83', useRecordingPack: true })
    replaceFile(sWedTie, recPath('ep83'), syntheticRecordingMarketPack({ episodeNum: 83, dates: ['2026-12-23'], fetchedAt: '2026-12-23 21:45:00', twseIt: -1100000000 }))
    replaceFile(sWedTie, mktPath('ep83'), syntheticRecordingMarketPack({ episodeNum: 83, dates: ['2026-12-23'], fetchedAt: '2026-12-23 21:45:00', twseIt: -2200000000 }))
    replaceFile(sWedTie, postPath('ep83'), syntheticRecordingMarketPack({ episodeNum: 83, dates: ['2026-12-23'], fetchedAt: '2026-12-23 21:45:00', twseIt: -3300000000 }))
    run(sWedTie, { dataAsOf: '2026-12-23', inspect(res) {
      const m = JSON.parse(fs.readFileSync(res.manifest))
      const note = fs.readFileSync(m.files.at(-2).local_path, 'utf8')
      const lines = note.split('\n')
      const idx = lines.findIndex(l => l.startsWith(`- ${recPath('ep83')} → `))
      assert.ok(lines.slice(idx + 1, idx + 8).join('\n').includes('-11.0 億'), note)
    } })

    // 3b) Millisecond precision: later .900Z beats earlier .100Z even when earlier has higher priority order.
    const sWedMs = wedNumbersSnapshot({ date: '2026-12-23', dataAsOf: '2026-12-23', episode: 'ep83', useRecordingPack: true })
    replaceFile(sWedMs, recPath('ep83'), syntheticRecordingMarketPack({ episodeNum: 83, dates: ['2026-12-23'], fetchedAt: '2026-12-23T13:30:00.100Z', twseIt: -1100000000 }))
    replaceFile(sWedMs, mktPath('ep83'), syntheticRecordingMarketPack({ episodeNum: 83, dates: ['2026-12-23'], fetchedAt: '2026-12-23T13:30:00.900Z', twseIt: -2200000000 }))
    run(sWedMs, { dataAsOf: '2026-12-23', inspect(res) {
      const m = JSON.parse(fs.readFileSync(res.manifest))
      const note = fs.readFileSync(m.files.at(-2).local_path, 'utf8')
      const lines = note.split('\n')
      const idx = lines.findIndex(l => l.startsWith(`- ${mktPath('ep83')} → `))
      assert.ok(idx >= 0, note)
      assert.ok(lines.slice(idx + 1, idx + 8).join('\n').includes('-22.0 億'), note)
    } })

    // 4) Latest candidate corrupt -> falls back to next valid candidate.
    const sFallback = wedNumbersSnapshot({ date: '2026-12-23', dataAsOf: '2026-12-23', episode: 'ep83', useRecordingPack: true })
    replaceFile(sFallback, postPath('ep83'), '{corrupt')
    replaceFile(sFallback, recPath('ep83'), syntheticRecordingMarketPack({ episodeNum: 83, dates: ['2026-12-23'], fetchedAt: '2026-12-23 16:01:00', twseIt: -4400000000 }))
    run(sFallback, { dataAsOf: '2026-12-23', inspect(res) {
      const m = JSON.parse(fs.readFileSync(res.manifest))
      const note = fs.readFileSync(m.files.at(-2).local_path, 'utf8')
      assert.ok(note.includes('-44.0 億'), note)
      assert.ok(!note.includes('這次沒有法人總額'), note)
    } })

    // 5) None of the 4 candidates (check-audit ignored) -> pack 1 prints standalone 這次沒有法人總額.
    const sNone = friNumbersSnapshot({ date: '2026-12-18', dataAsOf: '2026-12-18', episode: 'ep82', withBrief: false })
    sNone.files = sNone.files.filter(r => r.path !== postPath('ep82'))
    addJson(sNone, 'ep82/editorial-intake-sources/postclose/market-pack.check-audit.json', syntheticRecordingMarketPack({ episodeNum: 82, dates: ['2026-12-18'], fetchedAt: '2026-12-18 22:00:00' }))
    run(sNone, { dataAsOf: '2026-12-18', deadlineReached: true, inspect(res) {
      const m = JSON.parse(fs.readFileSync(res.manifest))
      const note = fs.readFileSync(m.files.at(-2).local_path, 'utf8')
      assert.ok(note.includes('\n- 這次沒有法人總額\n'), note)
      assert.ok(!note.includes('這週合計用這張表加'), note)
    } })

    // 6) Feed 2 without new candidate prints NOTHING; feed 2 with new postclose prints the new table.
    const f1Snap = friNumbersSnapshot({ date: '2026-12-18', dataAsOf: '2026-12-18', episode: 'ep82', withBrief: false })
    replaceFile(f1Snap, postPath('ep82'), syntheticRecordingMarketPack({ episodeNum: 82, dates: ['2026-12-18'], fetchedAt: '2026-12-18 16:01:00', twseIt: -1000000000 }))
    const f1 = buildSession({ snapshot: f1Snap, out: path.join(root, 'f1'), dataAsOf: '2026-12-18', deadlineReached: true })
    const fm1 = JSON.parse(fs.readFileSync(f1.manifest))

    const f2NoNewSnap = structuredClone(f1Snap)
    addJson(f2NoNewSnap, 'ep82/late-note.json', { ok: true })
    const f2NoNew = buildSession({ snapshot: f2NoNewSnap, out: path.join(root, 'f2-none'), dataAsOf: '2026-12-18', feedNumber: 2, previousManifest: fm1 })
    const n2None = fs.readFileSync(JSON.parse(fs.readFileSync(f2NoNew.manifest)).files.at(-2).local_path, 'utf8')
    assert.ok(!n2None.includes('這次沒有法人總額'), n2None)
    assert.ok(!n2None.includes('這週合計用這張表加'), n2None)

    const f2NewSnap = friNumbersSnapshot({ date: '2026-12-18', dataAsOf: '2026-12-18', episode: 'ep82', withBrief: false })
    f2NewSnap.files = f2NewSnap.files.filter(r => r.path !== postPath('ep82'))
    const f1NoPost = buildSession({ snapshot: f2NewSnap, out: path.join(root, 'f1-nopost'), dataAsOf: '2026-12-18', deadlineReached: true })
    const fm1NoPost = JSON.parse(fs.readFileSync(f1NoPost.manifest))
    const f2WithPostSnap = structuredClone(f2NewSnap)
    addJson(f2WithPostSnap, postPath('ep82'), syntheticRecordingMarketPack({ episodeNum: 82, dates: ['2026-12-18'], fetchedAt: '2026-12-18 18:40:00', twseIt: -5500000000 }))
    const f2WithPost = buildSession({ snapshot: f2WithPostSnap, out: path.join(root, 'f2-post'), dataAsOf: '2026-12-18', feedNumber: 2, previousManifest: fm1NoPost })
    const n2Post = fs.readFileSync(JSON.parse(fs.readFileSync(f2WithPost.manifest)).files.at(-2).local_path, 'utf8')
    assert.ok(n2Post.includes('-55.0 億'), n2Post)
    assert.equal((n2Post.match(/這週合計用這張表加/gu) ?? []).length, 1, n2Post)
  } finally { fs.rmSync(root, { recursive: true, force: true }) }
})

test('JP-94 item 2: withheld scorecard revision, no false supplement promises, strict sector image regex, EP86 mainline errors and 終局紀錄 alias', async () => {
  const { formatFirstScreenGaps } = await import('./lib/drive-session/start-here-gaps.mjs')

  // Fix 2 (major): supplement with withheld revised weekly-scorecard-delivery.json reports ACTUALLY delivered 12/15(二), never 12/22(二).
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'jp94-r1-'))
  try {
    const w1Snap = wedNumbersSnapshot({ date: '2026-12-23', dataAsOf: '2026-12-23', episode: 'ep83', withBrief: false })
    addJson(w1Snap, 'ep83/weekly-scorecard-delivery.json', { episode: 'ep83', window: { end: '2026-12-15' } })
    addJson(w1Snap, 'ep83/weekly-scorecard-2026-12-15-data.json', { ok: true })
    const w1 = buildSession({ snapshot: w1Snap, out: path.join(root, 'w1'), dataAsOf: '2026-12-23' })
    const wm1 = JSON.parse(fs.readFileSync(w1.manifest))
    const w2Snap = structuredClone(w1Snap)
    replaceFile(w2Snap, 'ep83/weekly-scorecard-delivery.json', { episode: 'ep83', window: { end: '2026-12-22' } })
    addJson(w2Snap, 'ep83/weekly-scorecard-2026-12-22-data.json', { ok: true })
    const w2 = buildSession({ snapshot: w2Snap, out: path.join(root, 'w2'), dataAsOf: '2026-12-23', supplement: true, previousManifest: wm1, deadlineReached: true })
    const wm2 = JSON.parse(fs.readFileSync(w2.manifest))
    const n2 = fs.readFileSync(wm2.files.at(-2).local_path, 'utf8')
    assert.ok(n2.includes('對帳單已附，資料截到 12/15(二)'), n2)
    assert.ok(!n2.includes('對帳單已附，資料截到 12/22(二)'), n2)
    assert.ok(n2.includes('already delivered; changed bytes withheld'), n2)
  } finally { fs.rmSync(root, { recursive: true, force: true }) }

  // Fix 3 (major): no false supplement promise on Wed core_ready=true or Fri lateFirst=true.
  const wCore = wedNumbersSnapshot({ date: '2026-12-23', dataAsOf: '2026-12-23', episode: 'ep83', withBrief: true })
  wCore.files = wCore.files.filter(f => f.path !== 'ep83/sector-board.json')
  run(wCore, { dataAsOf: '2026-12-23', deadlineReached: true, inspect(res) {
    const m = JSON.parse(fs.readFileSync(res.manifest))
    const note = fs.readFileSync(m.files.at(-2).local_path, 'utf8')
    assert.ok(note.includes('族群榜資料（ep83/sector-board.json）：今天不會再有了'), note)
    assert.ok(!note.includes('收盤後會隨補送來'), note)
  } })
  const fLate = friNumbersSnapshot({ date: '2026-10-30', episode: 'ep68', withBrief: false })
  run(fLate, { dataAsOf: '2026-10-30', lateFirst: true, deadlineReached: true, inspect(res) {
    const m = JSON.parse(fs.readFileSync(res.manifest))
    const note = fs.readFileSync(m.files.at(-2).local_path, 'utf8')
    const first = note.split('## 本集固定單元')[0]
    assert.ok(first.includes('研究重點（ep68/cowork/brief.research.json）：今天不會再有了'), first)
    assert.ok(!first.includes('17:10 前會補送'), first)
    assert.ok(!first.includes('17:20 補送後'), first)
    assert.ok(!first.includes('18:40 的第 2 包'), first)
  } })

  // Fix 4 (major): unknown images in 本週族群榜 stay listed; canonical EP<N>-本週族群榜-YYYY-MM-DD.jpg collapses.
  const tImg = formatFirstScreenGaps([
    'ep83/本週族群榜/EP83-本週族群榜-2026-12-23.jpg:missing',
    'ep83/本週族群榜/new-unknown.png:missing',
    'ep83/本週族群榜/EP81-本週族群榜-2026-12-16.jpg:missing',
    'ep83/本週族群榜/EP83-本週族群榜-2026-13-99.jpg:missing',
  ], { episode: 'ep83', priorEpisode: 'ep81', slot: 'wed', dataAsOf: '2026-12-23', feedNumber: 1, supplement: false, presentPaths: new Set(), deliveredPaths: new Set() })
  assert.ok(tImg.includes('ep83/本週族群榜/new-unknown.png'), tImg)
  assert.ok(tImg.includes('ep83/本週族群榜/EP81-本週族群榜-2026-12-16.jpg'), tImg)
  assert.ok(tImg.includes('ep83/本週族群榜/EP83-本週族群榜-2026-13-99.jpg'), tImg)
  assert.ok(tImg.includes('正式機本來就不產的 1 個檔'), tImg)

  // Fix 5 (major): EP86+ hides bare retired mainline wait lines, keeps real read/validation errors visible without 17:20 promise.
  const t86Bare = formatFirstScreenGaps([
    'card-materials: 研究主線名單未發行',
    'ep86/research-mainline-shadow-settlement.json:missing',
    'card-materials: ep86/終局紀錄:missing',
  ], { episode: 'ep86', priorEpisode: 'ep84', slot: 'fri', dataAsOf: '2026-12-31', feedNumber: 1, supplement: false, presentPaths: new Set(), deliveredPaths: new Set() })
  assert.ok(t86Bare.startsWith('這集該有的都到了'), t86Bare)
  assert.ok(!t86Bare.includes('研究主線'), t86Bare)
  assert.ok(!t86Bare.includes('終局紀錄'), t86Bare)
  const t86Err = formatFirstScreenGaps([
    'card-materials: snapshot: 研究主線名單未發行（原件讀取或發行驗證未通過）',
  ], { episode: 'ep86', priorEpisode: 'ep84', slot: 'fri', dataAsOf: '2026-12-31', feedNumber: 1, supplement: false, presentPaths: new Set(), deliveredPaths: new Set() })
  assert.ok(t86Err.includes('研究主線名單未發行（原件讀取或發行驗證未通過）'), t86Err)
  assert.ok(!t86Err.includes('17:20'), t86Err)
})

test('JP-94 item 2: EP84_FEED_2 collapses 44 non-produced files, Wed brief/market-pack pair rules, and 0-byte empty original stays visible', async () => {
  const { classifyFirstScreenGaps, formatFirstScreenGaps } = await import('./lib/drive-session/start-here-gaps.mjs')

  // 1) Real EP84 feed-2 gap list: 1 expected (研究主線名單, 今天不會再有了), 44 collapsed, 2 lateScan.
  const ep84f2 = gapSamples1225.EP84_FEED_2
  const r84f2 = classifyFirstScreenGaps(ep84f2.gaps, { ...ep84f2, supplement: false, presentPaths: new Set(), deliveredPaths: new Set() })
  assert.equal(r84f2.collapsed.length, 44, JSON.stringify(r84f2.collapsed))
  assert.deepEqual(r84f2.expected.map(x => x.key), ['研究主線名單未發行'])
  assert.equal(r84f2.expected[0].arrival, '今天不會再有了')
  assert.deepEqual(r84f2.lateScan.map(x => x.key).sort(), ['ep84/biaotai-raw-scan.complete.json', 'ep84/biaotai-raw-scan.json'])
  const t84f2 = formatFirstScreenGaps(ep84f2.gaps, { ...ep84f2, supplement: false, presentPaths: new Set(), deliveredPaths: new Set() })
  assert.ok(t84f2.startsWith('這集該有、但還沒到（1 項）：\n'), t84f2)
  assert.ok(t84f2.includes('- 研究主線名單：今天不會再有了'), t84f2)
  assert.ok(t84f2.includes('正式機本來就不產的 44 個檔'), t84f2)

  // 2) Wednesday with research brief: forbidden 8 + cowork-daily valid ISO date collapse; bad date or non-missing stays listed.
  const wedGaps = [
    'ep83/research-codex.md:missing',
    'ep83/research-claude.md:missing',
    'ep83/editorial-debate.md:missing',
    'ep83/editorial-thesis.md:missing',
    'ep83/research.md:missing',
    'ep83/rundown.md:missing',
    'ep83/draft.md:missing',
    'ep83/title-and-description.md:missing',
    'data/cowork-daily/2026-12-23.md:missing',
    'data/cowork-daily/not-a-date.md:missing',
    'ep83/draft.md:read_error',
  ]
  const rWed = classifyFirstScreenGaps(wedGaps, { episode: 'ep83', priorEpisode: 'ep81', slot: 'wed', dataAsOf: '2026-12-23', feedNumber: 1, supplement: false, presentPaths: new Set(['ep83/draft.md']), deliveredPaths: new Set(['ep83/draft.md']) })
  assert.equal(rWed.collapsed.length, 8, JSON.stringify(rWed.collapsed))
  assert.deepEqual(rWed.expected.map(x => x.key).sort(), ['data/cowork-daily/not-a-date.md', 'ep83/draft.md'])

  // 3) Wednesday recording-market-pack.json / market-pack.json pair logic.
  const pairGaps = ['ep83/recording-market-pack.json:missing', 'ep83/market-pack.json:missing']
  const tRecOnly = formatFirstScreenGaps(pairGaps, { episode: 'ep83', priorEpisode: 'ep81', slot: 'wed', dataAsOf: '2026-12-23', feedNumber: 1, supplement: false, presentPaths: new Set(['ep83/recording-market-pack.json']), deliveredPaths: new Set(['ep83/recording-market-pack.json']) })
  assert.ok(tRecOnly.startsWith('這集該有的都到了'), tRecOnly)
  const tMktOnly = formatFirstScreenGaps(pairGaps, { episode: 'ep83', priorEpisode: 'ep81', slot: 'wed', dataAsOf: '2026-12-23', feedNumber: 1, supplement: false, presentPaths: new Set(['ep83/market-pack.json']), deliveredPaths: new Set(['ep83/market-pack.json']) })
  assert.ok(tMktOnly.startsWith('這集該有的都到了'), tMktOnly)
  const tBothMiss = formatFirstScreenGaps(pairGaps, { episode: 'ep83', priorEpisode: 'ep81', slot: 'wed', dataAsOf: '2026-12-23', feedNumber: 1, supplement: false, presentPaths: new Set(), deliveredPaths: new Set() })
  assert.ok(tBothMiss.startsWith('這集該有、但還沒到（1 項）：\n- 當天的盤後數字包：'), tBothMiss)
  const tOneBad = formatFirstScreenGaps(['ep83/recording-market-pack.json:read_error', 'ep83/market-pack.json:missing'], { episode: 'ep83', priorEpisode: 'ep81', slot: 'wed', dataAsOf: '2026-12-23', feedNumber: 1, supplement: false, presentPaths: new Set(['ep83/recording-market-pack.json']), deliveredPaths: new Set(['ep83/recording-market-pack.json']) })
  assert.ok(tOneBad.includes('ep83/recording-market-pack.json：read_error'), tOneBad)
  assert.ok(tOneBad.includes('當天的盤後數字包'), tOneBad)

  // 4) Round 4 major: 0-byte ep83/recording-binding.json reported as missing/empty original MUST NOT collapse.
  const sZero = wedNumbersSnapshot({ date: '2026-12-23', dataAsOf: '2026-12-23', episode: 'ep83', withBrief: true })
  sZero.files.push({ path: 'ep83/recording-binding.json', bytes: 0, sha256: sha(Buffer.alloc(0)), base64: '' })
  run(sZero, { dataAsOf: '2026-12-23', deadlineReached: true, inspect(res) {
    const m = JSON.parse(fs.readFileSync(res.manifest))
    const note = fs.readFileSync(m.files.at(-2).local_path, 'utf8')
    assert.ok(note.includes('ep83/recording-binding.json：有這個檔，但內容不對'), note)
    assert.ok(m.card_materials_gaps.includes('ep83/recording-binding.json: missing/empty original'), JSON.stringify(m.card_materials_gaps))
  } })

  // 5) Round 5 M1: corrupt, wrong-date, or 0-byte Wed market pack MUST still emit 當天的盤後數字包.
  for (const [label, payload] of [
    ['corrupt json', '{broken'],
    ['wrong as_of', syntheticRecordingMarketPack({ episodeNum: 83, dates: ['2026-12-22'], fetchedAt: '2026-12-22 18:30:00' })],
  ]) {
    const sBadPack = wedNumbersSnapshot({ date: '2026-12-23', dataAsOf: '2026-12-23', episode: 'ep83', useRecordingPack: true })
    replaceFile(sBadPack, 'ep83/recording-market-pack.json', payload)
    sBadPack.gaps = [...(sBadPack.gaps ?? []), 'ep83/market-pack.json:missing']
    run(sBadPack, { dataAsOf: '2026-12-23', deadlineReached: true, inspect(res) {
      const m = JSON.parse(fs.readFileSync(res.manifest))
      const note = fs.readFileSync(m.files.at(-2).local_path, 'utf8')
      assert.equal(res.numbers_ready, false, `${label}: numbers_ready must be false`)
      assert.ok(note.includes('- 當天的盤後數字包：'), `${label}: ${note}`)
    } })
  }
  const sBothZero = wedNumbersSnapshot({ date: '2026-12-23', dataAsOf: '2026-12-23', episode: 'ep83', useRecordingPack: true })
  replaceFile(sBothZero, 'ep83/recording-market-pack.json', Buffer.alloc(0))
  addJson(sBothZero, 'ep83/market-pack.json', {})
  replaceFile(sBothZero, 'ep83/market-pack.json', Buffer.alloc(0))
  sBothZero.gaps = [
    ...(sBothZero.gaps ?? []),
    'ep83/recording-market-pack.json: missing/empty original',
    'ep83/market-pack.json: missing/empty original',
  ]
  run(sBothZero, { dataAsOf: '2026-12-23', deadlineReached: true, inspect(res) {
    const m = JSON.parse(fs.readFileSync(res.manifest))
    const note = fs.readFileSync(m.files.at(-2).local_path, 'utf8')
    assert.ok(note.includes('ep83/recording-market-pack.json：有這個檔，但內容不對'), note)
    assert.ok(note.includes('ep83/market-pack.json：有這個檔，但內容不對'), note)
    assert.ok(note.includes('- 當天的盤後數字包：'), note)
  } })

  // 5b) Round 6 M1 residual: even with NO manually injected market-pack gaps, invalid/0-byte/supplement-invalid Wed packs emit 當天的盤後數字包 once.
  const sNoGapBad = wedNumbersSnapshot({ date: '2026-12-23', dataAsOf: '2026-12-23', episode: 'ep83', useRecordingPack: true })
  replaceFile(sNoGapBad, 'ep83/recording-market-pack.json', '{broken')
  addJson(sNoGapBad, 'ep83/market-pack.json', syntheticRecordingMarketPack({ episodeNum: 83, dates: ['2026-12-22'], fetchedAt: '2026-12-22 18:30:00' }))
  run(sNoGapBad, { dataAsOf: '2026-12-23', deadlineReached: true, inspect(res) {
    const m = JSON.parse(fs.readFileSync(res.manifest))
    const note = fs.readFileSync(m.files.at(-2).local_path, 'utf8')
    assert.equal(res.numbers_ready, false)
    assert.equal((note.match(/^- 當天的盤後數字包：/gmu) ?? []).length, 1, note)
  } })
  const sNoGapZero = wedNumbersSnapshot({ date: '2026-12-23', dataAsOf: '2026-12-23', episode: 'ep83', useRecordingPack: true })
  replaceFile(sNoGapZero, 'ep83/recording-market-pack.json', Buffer.alloc(0))
  addJson(sNoGapZero, 'ep83/market-pack.json', {})
  replaceFile(sNoGapZero, 'ep83/market-pack.json', Buffer.alloc(0))
  run(sNoGapZero, { dataAsOf: '2026-12-23', deadlineReached: true, inspect(res) {
    const m = JSON.parse(fs.readFileSync(res.manifest))
    const note = fs.readFileSync(m.files.at(-2).local_path, 'utf8')
    assert.equal(res.numbers_ready, false)
    assert.equal((note.match(/^- 當天的盤後數字包：/gmu) ?? []).length, 1, note)
  } })
  const r6Root = fs.mkdtempSync(path.join(os.tmpdir(), 'jp94-r6-'))
  try {
    const q1Snap = wedNumbersSnapshot({ date: '2026-12-23', dataAsOf: '2026-12-23', episode: 'ep83', withBrief: false })
    q1Snap.files = q1Snap.files.filter(r => r.path !== 'ep83/market-pack.json' && r.path !== 'ep83/recording-market-pack.json')
    const q1 = buildSession({ snapshot: q1Snap, out: path.join(r6Root, 'q1'), dataAsOf: '2026-12-23', deadlineReached: true })
    const qm1 = JSON.parse(fs.readFileSync(q1.manifest))
    qm1.card_materials_gaps = [
      ...(qm1.card_materials_gaps ?? []),
      'snapshot: ep83/recording-market-pack.json:missing',
      'snapshot: ep83/market-pack.json:missing',
    ]
    const q2Snap = structuredClone(q1Snap)
    addJson(q2Snap, 'ep83/recording-market-pack.json', {})
    replaceFile(q2Snap, 'ep83/recording-market-pack.json', '{broken')
    addJson(q2Snap, 'ep83/market-pack.json', syntheticRecordingMarketPack({ episodeNum: 83, dates: ['2026-12-22'], fetchedAt: '2026-12-22 18:30:00' }))
    const q2 = buildSession({ snapshot: q2Snap, out: path.join(r6Root, 'q2'), dataAsOf: '2026-12-23', supplement: true, previousManifest: qm1, deadlineReached: true })
    const qm2 = JSON.parse(fs.readFileSync(q2.manifest))
    const qNote2 = fs.readFileSync(qm2.files.at(-2).local_path, 'utf8')
    assert.equal(q2.numbers_ready, false)
    assert.equal((qNote2.match(/^- 當天的盤後數字包：今天不會再有了$/gmu) ?? []).length, 1, qNote2)
  } finally { fs.rmSync(r6Root, { recursive: true, force: true }) }

  // 6) Round 5 M2: supplement delivering 0-byte forbidden files while inheriting pack-1 :missing MUST NOT collapse.
  const r5Root = fs.mkdtempSync(path.join(os.tmpdir(), 'jp94-r5-'))
  try {
    const p1Snap = wedNumbersSnapshot({ date: '2026-12-23', dataAsOf: '2026-12-23', episode: 'ep83', withBrief: false })
    p1Snap.gaps = [
      ...(p1Snap.gaps ?? []),
      'ep83/draft.md:missing',
      'data/cowork-daily/2026-12-23.md:missing',
    ]
    const p1 = buildSession({ snapshot: p1Snap, out: path.join(r5Root, 'p1'), dataAsOf: '2026-12-23' })
    const pm1 = JSON.parse(fs.readFileSync(p1.manifest))
    pm1.card_materials_gaps = [
      ...(pm1.card_materials_gaps ?? []),
      'snapshot: ep83/draft.md:missing',
      'snapshot: data/cowork-daily/2026-12-23.md:missing',
    ]
    const p2Snap = structuredClone(p1Snap)
    p2Snap.files.push({ path: 'ep83/draft.md', bytes: 0, sha256: sha(Buffer.alloc(0)), base64: '' })
    p2Snap.files.push({ path: 'data/cowork-daily/2026-12-23.md', bytes: 0, sha256: sha(Buffer.alloc(0)), base64: '' })
    const p2 = buildSession({ snapshot: p2Snap, out: path.join(r5Root, 'p2'), dataAsOf: '2026-12-23', supplement: true, previousManifest: pm1, deadlineReached: true })
    const pm2 = JSON.parse(fs.readFileSync(p2.manifest))
    const note2 = fs.readFileSync(pm2.files.at(-2).local_path, 'utf8')
    assert.ok(note2.includes('ep83/draft.md：有這個檔，但內容不對'), note2)
    assert.ok(note2.includes('data/cowork-daily/2026-12-23.md：有這個檔，但內容不對'), note2)
    assert.ok(!note2.includes('正式機本來就不產的 2 個檔'), note2)
  } finally { fs.rmSync(r5Root, { recursive: true, force: true }) }

  // 7) Round 5 M3: 0-byte Tuesday scorecard data and 0-byte tracking-universe.snapshot.md MUST NOT suppress gaps.
  const sM3 = wedNumbersSnapshot({ date: '2026-12-23', dataAsOf: '2026-12-23', episode: 'ep83', withBrief: true })
  addJson(sM3, 'ep83/weekly-scorecard-delivery.json', { episode: 'ep83', window: { end: '2026-12-22' } })
  sM3.files.push({ path: 'ep83/weekly-scorecard-2026-12-22-data.json', bytes: 0, sha256: sha(Buffer.alloc(0)), base64: '' })
  sM3.files.push({ path: 'ep83/editorial-intake-sources/preclose/tracking-universe.snapshot.md', bytes: 0, sha256: sha(Buffer.alloc(0)), base64: '' })
  sM3.gaps = [
    ...(sM3.gaps ?? []),
    '../.tmp/runtime-dependencies/workspace/docs/podcast/tracking-universe.md:escape',
  ]
  run(sM3, { dataAsOf: '2026-12-23', deadlineReached: true, inspect(res) {
    const m = JSON.parse(fs.readFileSync(res.manifest))
    const note = fs.readFileSync(m.files.at(-2).local_path, 'utf8')
    assert.ok(!note.includes('對帳單已附'), note)
    assert.ok(note.includes('ep83/weekly-scorecard-2026-12-23-data.json|csv'), note)
    assert.ok(note.includes('tracking-universe.md：escape'), note)
  } })

  // 8) Round 5 m2: cowork-daily accepts any valid 4-digit ISO date, still rejects invalid calendar dates.
  const rDates = classifyFirstScreenGaps([
    'data/cowork-daily/1999-12-31.md:missing',
    'data/cowork-daily/2100-01-01.md:missing',
    'data/cowork-daily/2026-02-30.md:missing',
  ], { episode: 'ep83', priorEpisode: 'ep81', slot: 'wed', dataAsOf: '2026-12-23', feedNumber: 1, supplement: false, presentPaths: new Set(), deliveredPaths: new Set() })
  assert.equal(rDates.collapsed.length, 2, JSON.stringify(rDates.collapsed))
  assert.deepEqual(rDates.expected.map(x => x.key), ['data/cowork-daily/2026-02-30.md'])
})

test('JP-122 part A: prepare-drive-session throws EPISODE_ALREADY_PUBLISHED only for published status', () => {
  const s = snapshot()
  s.registry_entry.status = 'published'
  const reg = JSON.parse(Buffer.from(s.files.find(r => r.path === 'episode-registry.json').base64, 'base64'))
  reg.episodes.ep68.status = 'published'
  const regRaw = Buffer.from(JSON.stringify(reg))
  Object.assign(s.files.find(r => r.path === 'episode-registry.json'), { base64: regRaw.toString('base64'), bytes: regRaw.length, sha256: sha(regRaw) })
  assert.throws(() => run(s), /^Error: EPISODE_ALREADY_PUBLISHED$/u)

  for (const status of ['planned', 'cancelled']) {
    const s2 = snapshot()
    s2.registry_entry.status = status
    const reg2 = JSON.parse(Buffer.from(s2.files.find(r => r.path === 'episode-registry.json').base64, 'base64'))
    reg2.episodes.ep68.status = status
    const raw2 = Buffer.from(JSON.stringify(reg2))
    Object.assign(s2.files.find(r => r.path === 'episode-registry.json'), { base64: raw2.toString('base64'), bytes: raw2.length, sha256: sha(raw2) })
    assert.throws(() => run(s2), /^Error: CURRENT_WRITABLE_FORMAL_EPISODE_REQUIRED$/u)
  }
})

test('JP-122 part B: brief.research.json omitted from upload starting 2027-01-08 while required originals and readiness stay intact', async () => {
  const { classifyFirstScreenGaps } = await import('./lib/drive-session/start-here-gaps.mjs')
  // Synthetic stock codes only: 9999, 9998, 9997.
  const makeEpSnap = ({ episode, num, airDate, slot, withBrief = true, withDataRaw = true, includeMissing = false }) => {
    const entry = { episode: num, air_date: airDate, slot_type: slot, status: 'in_production' }
    const priorEp = slot === 'fri' ? 'ep84' : 'ep83'
    const priorDate = slot === 'fri' ? '2026-12-25' : '2026-12-23'
    const registry = { active_episode: episode, episodes: { [episode]: entry, [priorEp]: { episode: Number(priorEp.slice(2)), air_date: priorDate, slot_type: slot, status: 'published' } } }
    const s = {
      episode, active_episode: episode, registry_entry: entry,
      at_utc: `${airDate}T08:00:00Z`,
      identity: { 'instance/name': 'jcv-dev', 'project/project-id': 'jcv-dev-joyce-20260605' },
      files: [], gaps: [],
    }
    addJson(s, 'episode-registry.json', registry)
    addJson(s, `${episode}/holdings-source.md`, 'synthetic 9999 holding')
    const news = addRaw(s, `${episode}/editorial-intake-sources/research/news-9999.json`, JSON.stringify({ code: '9999' }))
    const reqs = [{ role: 'research_news', path: `${episode}/editorial-intake-sources/research/news-9999.json`, bytes: news.bytes, sha256: news.sha256 }]
    if (withDataRaw) {
      const rawDoc = addRaw(s, 'data/raw/twse-9998.json', JSON.stringify({ code: '9998' }))
      reqs.push({ role: 'official_raw', path: 'data/raw/twse-9998.json', bytes: rawDoc.bytes, sha256: rawDoc.sha256 })
    }
    if (includeMissing) {
      reqs.push({ role: 'missing_9997', path: `${episode}/editorial-intake-sources/research/missing-9997.json`, bytes: 12, sha256: sha('missing-9997') })
    }
    if (slot === 'fri') {
      addJson(s, `${episode}/editorial-intake.postclose-delta.json`, {
        episode, phase: 'postclose_delta', market_delta: { after_as_of: `${airDate}T15:00:00+08:00` },
        current_source_receipts: [],
      })
      for (const name of ['published-calls.json', 'frozen-calls.json', 'forecast-contracts.json', 'event-forward-register.json']) {
        addJson(s, `${priorEp}/${name}`, { episode: priorEp })
      }
    }
    if (withBrief) {
      addJson(s, `${episode}/cowork/brief.research.json`, { episode, air_date: airDate, slot_type: slot, phase: 'research', required_inputs: reqs })
    }
    return s
  }
  const addRaw = (s, p, text) => {
    const raw = Buffer.from(text)
    const row = { path: p, bytes: raw.length, sha256: sha(raw), base64: raw.toString('base64') }
    s.files.push(row)
    return row
  }

  // 1) Pre-cutoff (2027-01-01): brief IS still uploaded.
  const pre = makeEpSnap({ episode: 'ep86', num: 86, airDate: '2027-01-01', slot: 'fri' })
  run(pre, { dataAsOf: '2027-01-01', inspect(res) {
    assert.equal(res.core_ready, true)
    const m = JSON.parse(fs.readFileSync(res.manifest))
    const sources = m.files.map(r => r.source)
    assert.ok(sources.includes('ep86/cowork/brief.research.json'))
    assert.ok(sources.includes('data/raw/twse-9998.json'))
  } })

  // 2) On cutoff (2027-01-08): brief NOT uploaded, required_inputs (incl. data/raw) ALL uploaded, core_ready === true.
  const on = makeEpSnap({ episode: 'ep88', num: 88, airDate: '2027-01-08', slot: 'fri' })
  run(on, { dataAsOf: '2027-01-08', inspect(res) {
    assert.equal(res.core_ready, true)
    assert.equal(res.bound_input_count, 2)
    const m = JSON.parse(fs.readFileSync(res.manifest))
    const sources = m.files.map(r => r.source)
    assert.ok(!sources.includes('ep88/cowork/brief.research.json'))
    assert.ok(sources.includes('ep88/editorial-intake-sources/research/news-9999.json'))
    assert.ok(sources.includes('data/raw/twse-9998.json'))
    const note = fs.readFileSync(m.files.at(-2).local_path, 'utf8')
    assert.ok(!note.includes('ep88/cowork/brief.research.json →'))
  } })

  // 3) START-HERE supplementPromise wording when briefInPack === true vs false (wed & fri) on/after 2027-01-08.
  const partialFri = makeEpSnap({ episode: 'ep88', num: 88, airDate: '2027-01-08', slot: 'fri', includeMissing: true })
  run(partialFri, { dataAsOf: '2027-01-08', deadlineReached: true, inspect(res) {
    const m = JSON.parse(fs.readFileSync(res.manifest))
    const note = fs.readFileSync(m.files.at(-2).local_path, 'utf8')
    assert.ok(!note.includes('研究重點已經在這一包，照它寫。'))
    assert.ok(note.includes('還缺的原件列在上面「本次缺件」。交件前再看一次 inbox，有 START-HERE-EP88-supplement.md 就一起讀'))
  } })

  const noBriefWed = wedNumbersSnapshot({ date: '2027-01-13', episode: 'ep89', withBrief: false })
  run(noBriefWed, { dataAsOf: '2027-01-13', inspect(res) {
    assert.ok(res.core_gaps.some(g => g.includes('ep89/cowork/brief.research.json: missing producer brief')))
    const m = JSON.parse(fs.readFileSync(res.manifest))
    const note = fs.readFileSync(m.files.at(-2).local_path, 'utf8')
    assert.ok(note.includes('有些原件還沒到。先用這一包寫，不要停下來等'))
    assert.ok(note.includes('過了 17:30 還沒有，就是今天不會來了，照這一包交。'))
    assert.ok(!note.includes('研究重點沒到'))
    assert.ok(!note.includes('研究重點（ep89/cowork/brief.research.json）'))
  } })

  const noBriefFri = friNumbersSnapshot({ date: '2027-01-08', episode: 'ep88', withBrief: false })
  run(noBriefFri, { dataAsOf: '2027-01-08', inspect(res) {
    assert.ok(res.core_gaps.some(g => g.includes('ep88/cowork/brief.research.json: missing producer brief')))
    const m = JSON.parse(fs.readFileSync(res.manifest))
    const note = fs.readFileSync(m.files.at(-2).local_path, 'utf8')
    assert.ok(note.includes('有些原件還沒到。先用這一包寫，不要停下來等'))
    assert.ok(note.includes('過了 17:10 還沒有，就改看 18:40 的 START-HERE-EP88-feed-2.md。'))
    assert.ok(!note.includes('研究重點沒到'))
    assert.ok(!note.includes('研究重點（ep88/cowork/brief.research.json）'))
  } })

  // 4) Supplement headings: 原件補送 / 原件和數字補送 / 數字補送 / 補送.
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'jp122-supp-'))
  try {
    const wNum = wedNumbersSnapshot({ date: '2027-01-13', episode: 'ep89', withBrief: false })
    const w1 = buildSession({ snapshot: wNum, out: path.join(root, 'w1'), dataAsOf: '2027-01-13' })
    const wm1 = JSON.parse(fs.readFileSync(w1.manifest))
    const wBoth = wedNumbersSnapshot({ date: '2027-01-13', episode: 'ep89', withBrief: true })
    const sOrigOnly = buildSession({ snapshot: wBoth, out: path.join(root, 'w-orig'), dataAsOf: '2027-01-13', supplement: true, previousManifest: wm1 })
    const mOrigOnly = JSON.parse(fs.readFileSync(sOrigOnly.manifest))
    assert.ok(!mOrigOnly.files.some(r => r.source === 'ep89/cowork/brief.research.json'))
    assert.match(fs.readFileSync(mOrigOnly.files.at(-2).local_path, 'utf8'), /^# EP89 原料，原件補送$/mu)

    const fEmpty = makeEpSnap({ episode: 'ep88', num: 88, airDate: '2027-01-08', slot: 'fri', withBrief: false, withDataRaw: false })
    const f1 = buildSession({ snapshot: fEmpty, out: path.join(root, 'f1'), dataAsOf: '2027-01-08', deadlineReached: true })
    const fm1 = JSON.parse(fs.readFileSync(f1.manifest))
    const fBoth = friNumbersSnapshot({ date: '2027-01-08', episode: 'ep88', withBrief: true })
    addRaw(fBoth, 'data/raw/twse-9997.json', JSON.stringify({ code: '9997' }))
    const bRef = readBrief(fBoth)
    const rawRow = fBoth.files.find(r => r.path === 'data/raw/twse-9997.json')
    bRef.required_inputs.push({ role: 'official_raw', path: rawRow.path, bytes: rawRow.bytes, sha256: rawRow.sha256 })
    setBrief(fBoth, bRef)
    const sBoth = buildSession({ snapshot: fBoth, out: path.join(root, 'f-both'), dataAsOf: '2027-01-08', supplement: true, previousManifest: fm1 })
    const mBoth = JSON.parse(fs.readFileSync(sBoth.manifest))
    assert.ok(!mBoth.files.some(r => r.source === 'ep88/cowork/brief.research.json'))
    assert.ok(mBoth.files.some(r => r.source === 'data/raw/twse-9997.json'))
    assert.match(fs.readFileSync(mBoth.files.at(-2).local_path, 'utf8'), /^# EP88 原料，原件和數字補送$/mu)

    // 5) start-here-gaps hides brief line (both missing and withheld) when omitBriefUpload is true.
    const g = classifyFirstScreenGaps([
      'ep88/cowork/brief.research.json: missing producer brief',
      'ep88/cowork/brief.research.json: 研究重點核對不過，先不送（SOURCE_REFERENCE_BINDING_MISMATCH）',
      'ep88/other-9999.json: missing',
    ], { episode: 'ep88', slot: 'fri', omitBriefUpload: true, dataAsOf: '2027-01-08' })
    assert.deepEqual(g.expected.map(x => x.key), ['ep88/other-9999.json'])
    // And without omitBriefUpload, start-here-gaps does NOT hardcode 2027-01-08.
    const gKeep = classifyFirstScreenGaps([
      'ep88/cowork/brief.research.json: missing producer brief',
    ], { episode: 'ep88', slot: 'fri', dataAsOf: '2027-01-08' })
    assert.deepEqual(gKeep.expected.map(x => x.key), ['ep88/cowork/brief.research.json'])
    // START-HERE wording on/after 2027-01-08 replaces remaining brief/research-focus copy.
    const origNote = fs.readFileSync(mOrigOnly.files.at(-2).local_path, 'utf8')
    assert.ok(origNote.includes('缺原件不代表研究 READY'), origNote)
    assert.ok(!origNote.includes('缺 brief 不代表研究 READY'), origNote)
    assert.ok(origNote.includes('本頁為補送，僅列新增檔與更新版原件；'), origNote)
    assert.ok(!origNote.includes('被研究重點釘住新 SHA 的改版檔'), origNote)
  } finally { fs.rmSync(root, { recursive: true, force: true }) }
})

test('JP-122 extra: START-HERE daily lines include turnover_ntd in 億 with own source fetched_at and missing fallback', async () => {
  const { formatInstitutionalFlowsSummary } = await import('./prepare-drive-session.mjs')
  const flow = (net, status = 'published') => status === 'published'
    ? { buy_ntd: Math.max(net, 0) + 100000000, sell_ntd: Math.max(-net, 0) + 100000000, net_ntd: net, data_status: 'published' }
    : { buy_ntd: 0, sell_ntd: 0, net_ntd: 0, data_status: 'not_published' }
  const makeRow = (date, market, turnoverNtd, status = 'published', it = 100000000, total = 200000000) => ({
    date, market,
    index_id: market === 'twse' ? 'TAIEX' : 'TPEX_WEIGHTED',
    index_basis: 'price_index', index_close: 20000, index_change_pts: 100,
    ...(turnoverNtd === undefined ? {} : { turnover_ntd: turnoverNtd }),
    institutional_flows: { investment_trust: flow(it, status), three_major_total: flow(total, status) },
  })

  // 1) Same-day 16:02 fetch, flows not_published, turnover present -> single shared timestamp, 當天版.
  const sameDay = formatInstitutionalFlowsSummary({
    schema_version: 'market-pack/v1', episode: 85, session_dates: ['2026-12-30'], as_of: '2026-12-30',
    fetched_at: '2026-12-30 16:02:00',
    rows: [
      makeRow('2026-12-30', 'twse', 469510000000, 'not_published'),
      makeRow('2026-12-30', 'tpex', 153602000000, 'not_published'),
    ],
    source_evidence: [
      { role: 'index_primary', market: 'twse', returned_date: '2026-12-30', fetched_at: '2026-12-30 16:02:00', metric_paths: ['rows[date=2026-12-30,market=twse].index_close'] },
      { role: 'index_cross', market: 'twse', returned_date: '2026-12-30', fetched_at: '2026-12-30 16:02:00', metric_paths: ['rows[date=2026-12-30,market=twse].index_close', 'rows[date=2026-12-30,market=twse].turnover_ntd'] },
      { role: 'index_primary', market: 'tpex', returned_date: '2026-12-30', fetched_at: '2026-12-30 16:02:00', metric_paths: ['rows[date=2026-12-30,market=tpex].index_close', 'rows[date=2026-12-30,market=tpex].turnover_ntd'] },
    ],
  }).join('\n')
  assert.ok(sameDay.includes('2026-12-30：上市投信 還沒公布｜三大法人合計 還沒公布（抓取 2026-12-30 16:02，當天版，證交所晚上會修正）｜成交值 4,695.1 億（抓取 2026-12-30 16:02，當天版，證交所晚上會修正）'), sameDay)
  assert.ok(sameDay.includes('2026-12-30：上櫃投信 還沒公布｜三大法人合計 還沒公布（抓取 2026-12-30 16:02，當天版，證交所晚上會修正）｜成交值 1,536.0 億（抓取 2026-12-30 16:02，當天版，證交所晚上會修正）'), sameDay)

  // 2) Next-day fetch -> 已是修正後 (both flow and turnover carry their own source timestamps).
  const nextDay = formatInstitutionalFlowsSummary({
    schema_version: 'market-pack/v1', episode: 85, session_dates: ['2026-12-30'], as_of: '2026-12-30',
    fetched_at: '2026-12-31 15:35:00',
    rows: [
      makeRow('2026-12-30', 'twse', 475000000000, 'published'),
      makeRow('2026-12-30', 'tpex', 153602000000, 'published'),
    ],
    source_evidence: [
      { role: 'index_cross', market: 'twse', returned_date: '2026-12-30', fetched_at: '2026-12-31 15:35:00', metric_paths: ['rows[date=2026-12-30,market=twse].turnover_ntd'] },
      { role: 'index_primary', market: 'tpex', returned_date: '2026-12-30', fetched_at: '2026-12-31 15:35:00', metric_paths: ['rows[date=2026-12-30,market=tpex].turnover_ntd'] },
    ],
  }).join('\n')
  assert.ok(nextDay.includes('2026-12-30：上市投信 +1.0 億｜三大法人合計 +2.0 億（抓取 2026-12-31 15:35，已是修正後）｜成交值 4,750.0 億（抓取 2026-12-31 15:35，已是修正後）'), nextDay)
  assert.ok(nextDay.includes('2026-12-30：上櫃投信 +1.0 億｜三大法人合計 +2.0 億（抓取 2026-12-31 15:35，已是修正後）｜成交值 1,536.0 億（抓取 2026-12-31 15:35，已是修正後）'), nextDay)

  // 3) Missing / 0 / negative turnover_ntd -> 成交值 沒有 (never 0 億 / 0.0 億), other days stay normal.
  const mixed = formatInstitutionalFlowsSummary({
    schema_version: 'market-pack/v1', episode: 85,
    session_dates: ['2026-12-28', '2026-12-29', '2026-12-30'], as_of: '2026-12-30',
    fetched_at: '2026-12-31 15:35:00',
    rows: [
      makeRow('2026-12-28', 'twse', undefined, 'published'),
      makeRow('2026-12-28', 'tpex', 0, 'published'),
      makeRow('2026-12-29', 'twse', -500000000, 'published'),
      makeRow('2026-12-29', 'tpex', 123450000000, 'published'),
      makeRow('2026-12-30', 'twse', 475020000000, 'published'),
      makeRow('2026-12-30', 'tpex', 153602000000, 'published'),
    ],
    source_evidence: [
      { role: 'index_primary', market: 'tpex', returned_date: '2026-12-29', fetched_at: '2026-12-31 15:35:00', metric_paths: ['rows[date=2026-12-29,market=tpex].turnover_ntd'] },
      { role: 'index_cross', market: 'twse', returned_date: '2026-12-30', fetched_at: '2026-12-31 15:35:00', metric_paths: ['rows[date=2026-12-30,market=twse].turnover_ntd'] },
    ],
  }).join('\n')
  assert.ok(mixed.includes('2026-12-28：上市投信 +1.0 億｜三大法人合計 +2.0 億（抓取 2026-12-31 15:35，已是修正後）｜成交值 沒有'), mixed)
  assert.ok(mixed.includes('2026-12-28：上櫃投信 +1.0 億｜三大法人合計 +2.0 億（抓取 2026-12-31 15:35，已是修正後）｜成交值 沒有'), mixed)
  assert.ok(mixed.includes('2026-12-29：上市投信 +1.0 億｜三大法人合計 +2.0 億（抓取 2026-12-31 15:35，已是修正後）｜成交值 沒有'), mixed)
  assert.ok(mixed.includes('2026-12-29：上櫃投信 +1.0 億｜三大法人合計 +2.0 億（抓取 2026-12-31 15:35，已是修正後）｜成交值 1,234.5 億（抓取 2026-12-31 15:35，已是修正後）'), mixed)
  assert.ok(mixed.includes('2026-12-30：上市投信 +1.0 億｜三大法人合計 +2.0 億（抓取 2026-12-31 15:35，已是修正後）｜成交值 4,750.2 億（抓取 2026-12-31 15:35，已是修正後）'), mixed)
  assert.ok(!mixed.includes('成交值 0'), mixed)

  // 4) Strict metric_paths-only timestamp: without turnover_ntd in metric_paths, print 抓取 不明，抓取時間不明 (never borrow index_primary, flow_primary, or pack.fetched_at).
  const split = formatInstitutionalFlowsSummary({
    schema_version: 'market-pack/v1', episode: 85, session_dates: ['2026-12-30'], as_of: '2026-12-30',
    fetched_at: '2026-12-31 15:35:00',
    rows: [
      makeRow('2026-12-30', 'twse', 469510000000, 'published'),
      makeRow('2026-12-30', 'tpex', 153602000000, 'not_published'),
    ],
    source_evidence: [
      { role: 'flow_primary', market: 'twse', returned_date: '2026-12-30', fetched_at: '2026-12-30 21:45:00' },
      { role: 'index_cross', market: 'twse', returned_date: '2026-12-30', fetched_at: '2026-12-30 16:02:00', metric_paths: ['rows[date=2026-12-30,market=twse].turnover_ntd'] },
      { role: 'index_primary', market: 'tpex', returned_date: '2026-12-30', fetched_at: '2026-12-30 16:02:00' },
    ],
  }).join('\n')
  assert.ok(split.includes('2026-12-30：上市投信 +1.0 億｜三大法人合計 +2.0 億（抓取 2026-12-30 21:45，已是修正後）｜成交值 4,695.1 億（抓取 2026-12-30 16:02，當天版，證交所晚上會修正）'), split)
  assert.ok(split.includes('2026-12-30：上櫃投信 還沒公布｜三大法人合計 還沒公布（抓取 2026-12-31 15:35，已是修正後）｜成交值 1,536.0 億（抓取 不明，抓取時間不明）'), split)

  // 5) No index_cross/index_primary metric_paths: turnover MUST say 抓取 不明，抓取時間不明 (never pack.fetched_at or flow_primary).
  const noIdx = formatInstitutionalFlowsSummary({
    schema_version: 'market-pack/v1', episode: 85, session_dates: ['2026-12-30'], as_of: '2026-12-30',
    fetched_at: '2026-12-30 21:45:00',
    rows: [
      makeRow('2026-12-30', 'twse', 469510000000, 'published'),
      makeRow('2026-12-30', 'tpex', 153602000000, 'published'),
    ],
    source_evidence: [
      { role: 'flow_primary', market: 'twse', returned_date: '2026-12-30', fetched_at: '2026-12-30 21:45:00' },
      { role: 'index_primary', market: 'twse', returned_date: '2026-12-30', fetched_at: '2026-12-30 21:45:00', metric_paths: ['rows[date=2026-12-30,market=twse].index_close'] },
    ],
  }).join('\n')
  assert.ok(noIdx.includes('2026-12-30：上市投信 +1.0 億｜三大法人合計 +2.0 億（抓取 2026-12-30 21:45，已是修正後）｜成交值 4,695.1 億（抓取 不明，抓取時間不明）'), noIdx)
  assert.ok(noIdx.includes('2026-12-30：上櫃投信 +1.0 億｜三大法人合計 +2.0 億（抓取 2026-12-30 21:45，已是修正後）｜成交值 1,536.0 億（抓取 不明，抓取時間不明）'), noIdx)
})

test('JP-136 Wednesday NO_TRADING_WEEK is not a gap and START-HERE states no trading week', () => {
  const makeWedNoTrading = (receipt) => {
    const s = wedNumbersSnapshot({ date: '2027-02-10', dataAsOf: '2027-02-01', episode: 'ep90', withBrief: true })
    s.files = s.files.filter(row => !row.path.includes('weekly-scorecard-'))
    addJson(s, 'ep90/weekly-scorecard-delivery.json', receipt)
    return s
  }
  const validReceipt = {
    episode: 'ep90',
    status: 'NO_TRADING_WEEK',
    window: { nominal_tuesday: '2027-02-09', week_start: '2027-02-01', end: '2027-02-01' },
  }
  run(makeWedNoTrading(validReceipt), { dataAsOf: '2027-02-01', deadlineReached: true, inspect(res) {
    const m = JSON.parse(fs.readFileSync(res.manifest))
    assert.ok(!m.other_gaps.some(g => g.includes('weekly-scorecard-')), JSON.stringify(m.other_gaps))
    assert.ok(!m.card_materials_gaps.some(g => g.includes('weekly-scorecard-')), JSON.stringify(m.card_materials_gaps))
    assert.ok(m.files.some(f => f.source === 'ep90/weekly-scorecard-delivery.json'))
    const note = fs.readFileSync(m.files.at(-2).local_path, 'utf8')
    const firstScreen = note.split('\n## 本集固定單元')[0]
    assert.ok(firstScreen.includes('這一週沒有開盤，沒有對帳單'), firstScreen)
    assert.ok(!firstScreen.includes('對帳單已附'), firstScreen)
    assert.ok(!firstScreen.includes('weekly-scorecard-'), firstScreen)
  } })

  // Negative cases: wrong nominal_tuesday or wrong episode must remain a gap.
  for (const bad of [
    { ...validReceipt, window: { ...validReceipt.window, nominal_tuesday: '2027-02-02' } },
    { ...validReceipt, episode: 'ep89' },
  ]) {
    run(makeWedNoTrading(bad), { dataAsOf: '2027-02-01', deadlineReached: true, inspect(res) {
      const m = JSON.parse(fs.readFileSync(res.manifest))
      assert.ok(m.other_gaps.some(g => g.includes('weekly-scorecard-delivery.json')), JSON.stringify(m.other_gaps))
      const note = fs.readFileSync(m.files.at(-2).local_path, 'utf8')
      const firstScreen = note.split('\n## 本集固定單元')[0]
      assert.ok(!firstScreen.includes('這一週沒有開盤，沒有對帳單'), firstScreen)
    } })
  }
})

test('JP-136 supplement receiving valid NO_TRADING_WEEK clears pack 1 scorecard gaps without dropping other gaps', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jp136-sup-ntw-'))
  try {
    const baseSnap = wedNumbersSnapshot({ date: '2027-02-10', dataAsOf: '2027-02-01', episode: 'ep90', withBrief: true })
    baseSnap.files = baseSnap.files.filter(row => !row.path.includes('weekly-scorecard-') && row.path !== 'ep90/recording-binding.json')
    baseSnap.card_gaps = [
      ...(baseSnap.card_gaps ?? []),
      'ep90/每週對帳單/EP90-每週對帳單-{window_end}.jpg:missing',
      'ep88/每週對帳單/EP88-每週對帳單-2027-02-01.jpg:missing',
    ]
    const p1 = buildSession({ snapshot: baseSnap, out: path.join(dir, 'p1'), dataAsOf: '2027-02-01', deadlineReached: true })
    const p1Manifest = JSON.parse(fs.readFileSync(p1.manifest))
    assert.ok(p1Manifest.card_materials_gaps.some(g => g.includes('weekly-scorecard-delivery.json: missing valid window.end')), JSON.stringify(p1Manifest.card_materials_gaps))
    assert.ok(p1Manifest.card_materials_gaps.some(g => g.includes('ep90/每週對帳單/EP90-每週對帳單-{window_end}.jpg')), JSON.stringify(p1Manifest.card_materials_gaps))
    assert.ok(p1Manifest.card_materials_gaps.some(g => g.includes('ep88/每週對帳單/EP88-每週對帳單-2027-02-01.jpg')), JSON.stringify(p1Manifest.card_materials_gaps))

    // Valid NO_TRADING_WEEK arrives in supplement: clears current-episode scorecard gaps (incl. Chinese template path),
    // keeps prior-episode scorecard gap and unrelated gaps.
    const validSnap = structuredClone(baseSnap)
    addJson(validSnap, 'ep90/weekly-scorecard-delivery.json', {
      episode: 'ep90',
      status: 'NO_TRADING_WEEK',
      window: { nominal_tuesday: '2027-02-09', week_start: '2027-02-01', end: '2027-02-01' },
    })
    const p2Ok = buildSession({ snapshot: validSnap, out: path.join(dir, 'p2-ok'), dataAsOf: '2027-02-01', supplement: true, previousManifest: p1Manifest, deadlineReached: true })
    const p2OkManifest = JSON.parse(fs.readFileSync(p2Ok.manifest))
    assert.ok(!p2OkManifest.card_materials_gaps.some(g => g.includes('ep90/weekly-scorecard-')), JSON.stringify(p2OkManifest.card_materials_gaps))
    assert.ok(!p2OkManifest.card_materials_gaps.some(g => g.includes('ep90/每週對帳單')), JSON.stringify(p2OkManifest.card_materials_gaps))
    assert.ok(!p2OkManifest.other_gaps.some(g => g.includes('weekly-scorecard-')), JSON.stringify(p2OkManifest.other_gaps))
    assert.ok(p2OkManifest.card_materials_gaps.some(g => g.includes('ep88/每週對帳單/EP88-每週對帳單-2027-02-01.jpg')), JSON.stringify(p2OkManifest.card_materials_gaps))
    assert.ok(p2OkManifest.card_materials_gaps.some(g => g.includes('ep90/recording-binding.json')), JSON.stringify(p2OkManifest.card_materials_gaps))
    const noteOk = fs.readFileSync(p2OkManifest.files.at(-2).local_path, 'utf8')
    const firstOk = noteOk.split('\n## 本集固定單元')[0]
    assert.ok(firstOk.includes('這一週沒有開盤，沒有對帳單'), firstOk)
    assert.ok(!firstOk.includes('週二對帳單'), firstOk)
    assert.ok(!firstOk.includes('weekly-scorecard-'), firstOk)
    assert.ok(!firstOk.includes('ep90/每週對帳單'), firstOk)
    assert.ok(firstOk.includes('ep88/每週對帳單/EP88-每週對帳單-2027-02-01.jpg'), firstOk)
    assert.ok(firstOk.includes('holdings-disclosure-ledger.json'), firstOk)

    // Invalid NO_TRADING_WEEK (wrong episode) in supplement: MUST still report scorecard gap and Chinese template gap.
    const badSnap = structuredClone(baseSnap)
    addJson(badSnap, 'ep90/weekly-scorecard-delivery.json', {
      episode: 'ep89',
      status: 'NO_TRADING_WEEK',
      window: { nominal_tuesday: '2027-02-09', week_start: '2027-02-01', end: '2027-02-01' },
    })
    const p2Bad = buildSession({ snapshot: badSnap, out: path.join(dir, 'p2-bad'), dataAsOf: '2027-02-01', supplement: true, previousManifest: p1Manifest, deadlineReached: true })
    const p2BadManifest = JSON.parse(fs.readFileSync(p2Bad.manifest))
    assert.ok(p2BadManifest.card_materials_gaps.some(g => g.includes('weekly-scorecard-delivery.json')), JSON.stringify(p2BadManifest.card_materials_gaps))
    assert.ok(p2BadManifest.other_gaps.some(g => g.includes('weekly-scorecard-delivery.json')), JSON.stringify(p2BadManifest.other_gaps))
    const noteBad = fs.readFileSync(p2BadManifest.files.at(-2).local_path, 'utf8')
    const firstBad = noteBad.split('\n## 本集固定單元')[0]
    assert.ok(firstBad.includes('週二對帳單'), firstBad)
    assert.ok(firstBad.includes('ep90/每週對帳單/EP90-每週對帳單-{window_end}.jpg'), firstBad)
    assert.ok(!firstBad.includes('這一週沒有開盤，沒有對帳單'), firstBad)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('JP-136 classifyFirstScreenGaps directly hides current scorecard gaps only when noTradingScorecard is true', async () => {
  const { classifyFirstScreenGaps, formatFirstScreenGaps } = await import('./lib/drive-session/start-here-gaps.mjs')
  const allGaps = [
    'card-materials: snapshot: ep90/每週對帳單/EP90-每週對帳單-{window_end}.jpg:missing',
    'card-materials: ep90/weekly-scorecard-delivery.json: missing valid window.end',
    'card-materials: snapshot: ep88/每週對帳單/EP88-每週對帳單-2027-02-01.jpg:missing',
    'ep90/sector-board.json: missing/same-period mismatch',
  ]
  const baseCtx = { episode: 'ep90', priorEpisode: 'ep88', slot: 'wed', dataAsOf: '2027-02-01' }

  const on = classifyFirstScreenGaps(allGaps, { ...baseCtx, noTradingScorecard: true })
  const onKeys = on.expected.map(item => item.key)
  assert.ok(!onKeys.includes('ep90/每週對帳單/EP90-每週對帳單-{window_end}.jpg'), JSON.stringify(onKeys))
  assert.ok(!onKeys.includes('ep90/weekly-scorecard-delivery.json'), JSON.stringify(onKeys))
  assert.ok(onKeys.includes('ep88/每週對帳單/EP88-每週對帳單-2027-02-01.jpg'), JSON.stringify(onKeys))
  assert.ok(onKeys.includes('ep90/sector-board.json'), JSON.stringify(onKeys))

  const onText = formatFirstScreenGaps(allGaps, { ...baseCtx, noTradingScorecard: true })
  assert.ok(onText.includes('這一週沒有開盤，沒有對帳單'), onText)
  assert.ok(onText.includes('ep88/每週對帳單/EP88-每週對帳單-2027-02-01.jpg'), onText)
  assert.ok(!onText.includes('ep90/每週對帳單/EP90-每週對帳單-{window_end}.jpg'), onText)
  assert.ok(!onText.includes('週二對帳單'), onText)

  const off = classifyFirstScreenGaps(allGaps, { ...baseCtx, noTradingScorecard: false })
  const offKeys = off.expected.map(item => item.key)
  assert.ok(offKeys.includes('ep90/每週對帳單/EP90-每週對帳單-{window_end}.jpg'), JSON.stringify(offKeys))
  assert.ok(offKeys.includes('ep90/weekly-scorecard-delivery.json'), JSON.stringify(offKeys))
})

test('JP-136 Friday START-HERE feed 1 and feed 2 note both return-rate start dates under 圖卡材料', () => {
  const expectedLine = '同一檔偷偷埋伏會看到兩個報酬率，起算日不同，四週回顧寫到時兩個都要寫明從哪天起算：成績帳從播出後第一個開盤日的**開盤價**算起，週五圖卡從選股那天的**收盤價**算起。'
  assert.doesNotMatch(expectedLine, /\d/u)

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jp136-ret-basis-'))
  try {
    // Friday feed 1
    const f1Snap = snapshot()
    const f1Res = buildSession({ snapshot: f1Snap, out: path.join(dir, 'f1'), dataAsOf: '2026-10-30', deadlineReached: true })
    const f1Manifest = JSON.parse(fs.readFileSync(f1Res.manifest))
    const f1Note = fs.readFileSync(f1Manifest.files.at(-2).local_path, 'utf8')
    const f1CardSection = f1Note.split('\n## 圖卡材料\n')[1] ?? ''
    assert.ok(f1CardSection.includes(expectedLine), f1CardSection)

    // Friday feed 2
    const f2Snap = snapshot()
    const f2Res = buildSession({ snapshot: f2Snap, out: path.join(dir, 'f2'), dataAsOf: '2026-10-30', feedNumber: 2, previousManifest: f1Manifest, deadlineReached: true })
    const f2Manifest = JSON.parse(fs.readFileSync(f2Res.manifest))
    const f2Note = fs.readFileSync(f2Manifest.files.at(-2).local_path, 'utf8')
    const f2CardSection = f2Note.split('\n## 圖卡材料\n')[1] ?? ''
    assert.ok(f2CardSection.includes(expectedLine), f2CardSection)

    // Friday supplement MUST NOT include it
    const supSnap = snapshot()
    addJson(supSnap, 'ep68/holdings-source.md', 'supplement extra')
    const supRes = buildSession({ snapshot: supSnap, out: path.join(dir, 'sup'), dataAsOf: '2026-10-30', supplement: true, previousManifest: f1Manifest, deadlineReached: true })
    assert.ok(supRes.manifest, 'expected supplement manifest')
    const supManifest = JSON.parse(fs.readFileSync(supRes.manifest))
    const supNote = fs.readFileSync(supManifest.files.at(-2).local_path, 'utf8')
    assert.ok(!supNote.includes(expectedLine), supNote)

    // Wednesday MUST NOT include it
    const wedSnap = wedNumbersSnapshot({ date: '2026-12-23', dataAsOf: '2026-12-23', episode: 'ep83', withBrief: true })
    const wedRes = buildSession({ snapshot: wedSnap, out: path.join(dir, 'wed'), dataAsOf: '2026-12-23', deadlineReached: true })
    const wedManifest = JSON.parse(fs.readFileSync(wedRes.manifest))
    const wedNote = fs.readFileSync(wedManifest.files.at(-2).local_path, 'utf8')
    assert.ok(!wedNote.includes(expectedLine), wedNote)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
