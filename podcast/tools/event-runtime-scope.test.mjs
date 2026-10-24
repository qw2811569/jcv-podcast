import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { eventRuntimeScopePath, projectEventRuntimeScope, readEventRuntimeScope, writeEventRuntimeScope } from './lib/event-runtime-scope.mjs'

const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
const reviewSources = date => [
  { kind: 'official', url: 'https://official.example.test/result', title: '官方結果', as_of: date },
  { kind: 'news', url: 'https://news.independent.test/result', title: '第二來源', as_of: date },
]

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'event-runtime-scope-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const write = (relative, value) => {
    const target = path.join(root, relative); fs.mkdirSync(path.dirname(target), { recursive: true })
    const bytes = Buffer.from(typeof value === 'string' ? value : JSON.stringify(value)); fs.writeFileSync(target, bytes)
    return { path: relative, sha256: sha(bytes), bytes: bytes.length }
  }
  write('episode-registry.json', { episodes: {
    ep60: { episode: 60, air_date: '2026-10-02', slot_type: 'fri', status: 'published' },
    ep61: { episode: 61, air_date: '2026-10-07', slot_type: 'wed', status: 'in_production' },
    ep62: { episode: 62, air_date: '2026-10-09', slot_type: 'fri', status: 'in_production' },
  } })
  const event = (id, date, stance = `原句 ${id}`) => ({ broadcast: true, checkpoint: date, date, event_id: id, linked_call_id: null, source: [{ kind: 'official', url: `https://example.test/${id}`, title: id, as_of: '2026-10-02' }], stance })
  const register = { schema_version: 'friday-event-forward/v1', episode: 'ep60', air_date: '2026-10-02', status: 'recording_ready', events: [event('past-event', '2026-10-06'), event('due-event', '2026-10-07'), event('future-event', '2026-10-08')] }
  const registerReceipt = write('ep60/event-forward-register.json', register)
  return { root, write, register, registerReceipt, event }
}

test('expired known event remains unresolved until reviewed', t => {
  const f = fixture(t)
  const result = projectEventRuntimeScope({ podcastRoot: f.root, episodeArg: 'ep61', researchCutoff: '2026-10-07', marketAsOf: '2026-10-06' })
  assert.equal(result.events[0].temporal_state, 'overdue_unresolved')
  assert.equal(result.events[0].stance, '原句 past-event')
  assert.equal(result.events[0].unresolved_reason, 'scheduled_date_passed_without_legal_matched_review')
  assert.equal(result.events[1].temporal_state, 'due')
  assert.equal(result.events[2].temporal_state, 'future')
  assert.equal(result.research_cutoff, '2026-10-07')
  assert.equal(result.market_as_of, '2026-10-06')
})

test('future event preserves original stance and source receipts', t => {
  const f = fixture(t)
  const result = projectEventRuntimeScope({ podcastRoot: f.root, episodeArg: 'ep61', researchCutoff: '2026-10-07' })
  const future = result.events.at(-1)
  assert.equal(future.stance, '原句 future-event')
  assert.deepEqual(future.source, f.register.events.at(-1).source)
  assert.match(future.source_register.sha256, /^[a-f0-9]{64}$/u)
})

test('matched review resolves event without inventing editorial adoption', t => {
  const f = fixture(t)
  f.write('episode-registry.json', { episodes: {
    ep60: { episode: 60, air_date: '2026-10-02', slot_type: 'fri', status: 'published' },
    ep62: { episode: 62, air_date: '2026-10-09', slot_type: 'fri', status: 'in_production' },
  } })
  const reviewed = { broadcast: true, checkpoint: '2026-10-10', date: '2026-10-06', event_id: 'past-event', linked_call_id: null,
    observed_result: '結果已由官方來源確認', outcome: '兌現', prior_view: '原句 past-event',
    source: reviewSources('2026-10-06'), source_event_id: 'past-event', stance: '維持',
    taiwan_market_implication: '台股影響仍依原判斷追蹤', updated_view: '依實際結果更新後續判斷' }
  f.write('ep62/event-review-verdicts.json', { schema_version: 'friday-event-review/v3', episode: 'ep62', air_date: '2026-10-09', status: 'recording_ready', source_register: { path: f.registerReceipt.path, sha256: f.registerReceipt.sha256 }, events: [reviewed] })
  const result = projectEventRuntimeScope({ podcastRoot: f.root, episodeArg: 'ep62', researchCutoff: '2026-10-09' })
  assert.equal(result.events[0].temporal_state, 'resolved')
  assert.equal(result.events[0].matched_review.outcome, '兌現')
  assert.equal(Object.hasOwn(result.events[0], 'editorial_adoption'), false)
})

test('review current evidence enforces the source event floor while preserving future pending semantics', t => {
  const cases = [
    { name: 'before floor', eventDate: '2026-10-06', asOf: '2026-10-05', outcome: '兌現', stance: '維持', checkpoint: '2026-10-10', accepted: false },
    { name: 'equal floor', eventDate: '2026-10-06', asOf: '2026-10-06', outcome: '兌現', stance: '維持', checkpoint: '2026-10-10', accepted: true },
    { name: 'after floor', eventDate: '2026-10-06', asOf: '2026-10-08', outcome: '兌現', stance: '維持', checkpoint: '2026-10-10', accepted: true },
    { name: 'after air date', eventDate: '2026-10-06', asOf: '2026-10-10', outcome: '兌現', stance: '維持', checkpoint: '2026-10-10', accepted: false },
    { name: 'future pending has no result floor', eventDate: '2026-10-10', asOf: '2026-10-02', outcome: '延後', stance: '待公布', checkpoint: '2026-10-10', accepted: true },
    { name: 'past deferred still observes floor', eventDate: '2026-10-06', asOf: '2026-10-05', outcome: '延後', stance: '待公布', checkpoint: '2026-10-10', accepted: false },
  ]
  for (const item of cases) {
    const f = fixture(t)
    f.write('episode-registry.json', { episodes: { ep60: { episode: 60, air_date: '2026-10-02', slot_type: 'fri' }, ep62: { episode: 62, air_date: '2026-10-09', slot_type: 'fri' } } })
    f.register.events[0].date = item.eventDate
    f.register.events[0].checkpoint = item.eventDate
    const registerReceipt = f.write('ep60/event-forward-register.json', f.register)
    const reviewed = { broadcast: true, checkpoint: item.checkpoint, date: item.eventDate, event_id: 'past-event', linked_call_id: null,
      observed_result: '結果已由當期來源確認', outcome: item.outcome, prior_view: '原句 past-event', source: reviewSources(item.asOf),
      source_event_id: 'past-event', stance: item.stance, taiwan_market_implication: '對台股的影響保持追蹤', updated_view: '依公告進度更新後續判斷' }
    f.write('ep62/event-review-verdicts.json', { schema_version: 'friday-event-review/v3', episode: 'ep62', air_date: '2026-10-09', status: 'recording_ready', source_register: { path: registerReceipt.path, sha256: registerReceipt.sha256 }, events: [reviewed] })
    const invoke = () => projectEventRuntimeScope({ podcastRoot: f.root, episodeArg: 'ep62', researchCutoff: '2026-10-09' })
    if (item.accepted) assert.doesNotThrow(invoke, item.name)
    else assert.throws(invoke, /REVIEW_SOURCE_INVALID/u, item.name)
  }
})

test('review evidence domain identity matches the Friday registrable-domain rules', t => {
  const acceptedPairs = [
    ['https://mops.twse.com.tw/official-event', 'https://www.cna.com.tw/news/confirmed-event'],
    ['https://MOPS.TWSE.COM.TW./official-event', 'https://WWW.CNA.COM.TW./news/confirmed-event'],
    ['https://127.0.0.1/official-event', 'https://127.0.0.2/news/confirmed-event'],
    ['https://[2001:db8::1]/official-event', 'https://[2001:db8::2]/news/confirmed-event'],
    ['https://localhost/official-event', 'https://intranet/news/confirmed-event'],
  ]
  const rejectedPairs = [
    ['https://mops.twse.com.tw/official-event', 'https://news.twse.com.tw/confirmed-event'],
    ['https://example.co.uk/official-event', 'https://news.example.co.uk/confirmed-event'],
    ['https://example.test/same', 'https://example.test/same'],
  ]
  for (const [first, second] of [...acceptedPairs, ...rejectedPairs]) {
    const f = fixture(t)
    f.write('episode-registry.json', { episodes: { ep60: { episode: 60, air_date: '2026-10-02', slot_type: 'fri' }, ep62: { episode: 62, air_date: '2026-10-09', slot_type: 'fri' } } })
    const reviewed = { broadcast: true, checkpoint: '2026-10-10', date: '2026-10-06', event_id: 'past-event', linked_call_id: null,
      observed_result: '結果已由兩個來源確認', outcome: '兌現', prior_view: '原句 past-event',
      source: [{ kind: 'official', url: first, title: '官方結果', as_of: '2026-10-06' }, { kind: 'news', url: second, title: '第二來源', as_of: '2026-10-06' }],
      source_event_id: 'past-event', stance: '維持', taiwan_market_implication: '對台股的影響保持追蹤', updated_view: '依實際結果更新後續判斷' }
    f.write('ep62/event-review-verdicts.json', { schema_version: 'friday-event-review/v3', episode: 'ep62', air_date: '2026-10-09', status: 'recording_ready', source_register: { path: f.registerReceipt.path, sha256: f.registerReceipt.sha256 }, events: [reviewed] })
    const invoke = () => projectEventRuntimeScope({ podcastRoot: f.root, episodeArg: 'ep62', researchCutoff: '2026-10-09' })
    if (acceptedPairs.some(pair => pair[0] === first && pair[1] === second)) assert.doesNotThrow(invoke, `${first} / ${second}`)
    else assert.throws(invoke, /REVIEW_SOURCE_INVALID/u, `${first} / ${second}`)
  }
})

test('invalid review cannot resolve and pending review remains unresolved', t => {
  const f = fixture(t)
  f.write('episode-registry.json', { episodes: { ep60: { episode: 60, air_date: '2026-10-02', slot_type: 'fri' }, ep62: { episode: 62, air_date: '2026-10-09', slot_type: 'fri' } } })
  const base = { broadcast: false, checkpoint: '2026-10-10', date: '2026-10-06', event_id: 'past-event', linked_call_id: null,
    observed_result: '仍待官方公告最終結果', outcome: '延後', prior_view: '原句 past-event', source: reviewSources('2026-10-09'),
    source_event_id: 'past-event', stance: '待公布', taiwan_market_implication: '尚無結果所以維持追蹤', updated_view: '等待公告後再更新判斷' }
  f.write('ep62/event-review-verdicts.json', { schema_version: 'friday-event-review/v3', episode: 'ep62', air_date: '2026-10-09', status: 'recording_ready', source_register: { path: f.registerReceipt.path, sha256: f.registerReceipt.sha256 }, events: [base] })
  const projected = projectEventRuntimeScope({ podcastRoot: f.root, episodeArg: 'ep62', researchCutoff: '2026-10-09' })
  assert.notEqual(projected.events[0].temporal_state, 'resolved')
  assert.equal(projected.events[0].unresolved_reason, 'matched_review_pending_or_deferred')
  delete base.updated_view
  f.write('ep62/event-review-verdicts.json', { schema_version: 'friday-event-review/v3', episode: 'ep62', air_date: '2026-10-09', status: 'recording_ready', source_register: { path: f.registerReceipt.path, sha256: f.registerReceipt.sha256 }, events: [base] })
  assert.throws(() => projectEventRuntimeScope({ podcastRoot: f.root, episodeArg: 'ep62', researchCutoff: '2026-10-09' }), /REVIEW_EVENT_SHAPE/u)
})

test('review source kind labels without URL and title cannot resolve an event', t => {
  const f = fixture(t)
  f.write('episode-registry.json', { episodes: { ep60: { episode: 60, air_date: '2026-10-02', slot_type: 'fri' }, ep62: { episode: 62, air_date: '2026-10-09', slot_type: 'fri' } } })
  const reviewed = { broadcast: true, checkpoint: '2026-10-10', date: '2026-10-06', event_id: 'past-event', linked_call_id: null,
    observed_result: '結果', outcome: '兌現', prior_view: '原句 past-event', source: [{ kind: 'official', as_of: '2026-10-06' }, { kind: 'news', as_of: '2026-10-06' }],
    source_event_id: 'past-event', stance: '維持', taiwan_market_implication: '影響', updated_view: '更新' }
  f.write('ep62/event-review-verdicts.json', { schema_version: 'friday-event-review/v3', episode: 'ep62', air_date: '2026-10-09', status: 'recording_ready', source_register: { path: f.registerReceipt.path, sha256: f.registerReceipt.sha256 }, events: [reviewed] })
  assert.throws(() => projectEventRuntimeScope({ podcastRoot: f.root, episodeArg: 'ep62', researchCutoff: '2026-10-09' }), /REVIEW_SOURCE_INVALID/u)
})

test('canonical uppercase intake accepts path/SHA receipt and verifies actual bytes', t => {
  const f = fixture(t); const raw = f.write('ep61/raw/mops.json', { events: [] })
  f.write('ep61/editorial-intake.preclose.json', { episode: 'EP61', source_receipts: [{ id: 'mops_conferences_sii', path: raw.path, sha256: raw.sha256 }] })
  const result = projectEventRuntimeScope({ podcastRoot: f.root, episodeArg: 'ep61', researchCutoff: '2026-10-07', intakePaths: ['ep61/editorial-intake.preclose.json'] })
  assert.equal(result.source_scope.mops_rosters[0].bytes, raw.bytes)
})

test('missing and empty parent registers leave named durable event gaps', t => {
  const f = fixture(t); fs.rmSync(path.join(f.root, f.registerReceipt.path))
  const missing = projectEventRuntimeScope({ podcastRoot: f.root, episodeArg: 'ep61', researchCutoff: '2026-10-07' })
  assert.equal(missing.source_scope.event_source.status, 'missing_parent_register')
  f.register.events = []; f.write(f.registerReceipt.path, f.register)
  const empty = projectEventRuntimeScope({ podcastRoot: f.root, episodeArg: 'ep61', researchCutoff: '2026-10-07' })
  assert.equal(empty.source_scope.event_source.status, 'empty_register')
})

test('writer and reader reject symlink roots or ancestors', t => {
  const f = fixture(t); const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'event-runtime-outside-')); t.after(() => fs.rmSync(outside, { recursive: true, force: true }))
  fs.mkdirSync(path.join(f.root, 'ep61')); fs.symlinkSync(outside, path.join(f.root, 'ep61/cowork'))
  assert.throws(() => writeEventRuntimeScope({ podcastRoot: f.root, episodeArg: 'ep61', researchCutoff: '2026-10-07' }), /TARGET_SYMLINK/u)
  const link = `${f.root}-link`; fs.symlinkSync(f.root, link); t.after(() => fs.rmSync(link, { force: true }))
  assert.throws(() => readEventRuntimeScope({ podcastRoot: link, episodeArg: 'ep61' }), /SOURCE_SYMLINK/u)
})

test('unknown date remains named unknown rather than today', t => {
  const f = fixture(t); f.register.events[0].date = null; f.write('ep60/event-forward-register.json', f.register)
  const result = projectEventRuntimeScope({ podcastRoot: f.root, episodeArg: 'ep61', researchCutoff: '2026-10-07' })
  assert.equal(result.events[0].temporal_state, 'unknown')
  assert.equal(result.events[0].unresolved_reason, 'event_date_unknown')
})

test('feed complete does not claim unknown-event coverage', t => {
  const f = fixture(t)
  f.write('ep61/news.json', { version: 'research-news/v1', episode: 'ep61', complete: true, coverage: [{ source_url: 'https://feed.test', status: 'ok', raw_item_count: 2, kept_count: 1 }], gaps: [], supplemental_request_receipt: null })
  const result = projectEventRuntimeScope({ podcastRoot: f.root, episodeArg: 'ep61', researchCutoff: '2026-10-07', newsPath: 'ep61/news.json' })
  assert.equal(result.source_scope.rss.complete, true)
  assert.equal(result.source_scope.unknown_event_coverage, false)
  assert.ok(result.source_scope.gaps.includes('supplemental_supported_but_not_configured'))
})

test('RSS quality fields survive projection and duplicate raw identity is rejected', t => {
  const f = fixture(t)
  const raw = f.write(`data/raw/${'a'.repeat(64)}.txt`, 'article')
  const newsPath = 'ep61/editorial-intake-sources/research/research-news.json'
  f.write(newsPath, { version: 'research-news/v1', episode: 'ep61', complete: true, usable_article_count: 0, has_data_quality_gap: true, coverage: [], source_receipts: [raw] })
  const projected = projectEventRuntimeScope({ podcastRoot: f.root, episodeArg: 'ep61', researchCutoff: '2026-10-07', newsPath })
  assert.equal(projected.source_scope.rss.usable_article_count, 0)
  assert.equal(projected.source_scope.rss.has_data_quality_gap, true)
  f.write(newsPath, { version: 'research-news/v1', episode: 'ep61', complete: true, coverage: [], source_receipts: [raw, raw] })
  assert.throws(() => projectEventRuntimeScope({ podcastRoot: f.root, episodeArg: 'ep61', researchCutoff: '2026-10-07', newsPath }), /DUPLICATE_NESTED_SOURCE/u)
})

test('MOPS and PDF scope names readable receipts without claiming PDF was read', t => {
  const f = fixture(t)
  const mops = f.write('ep61/raw/mops.json', { events: [] })
  const pdfBytes = '%PDF fixture'
  const pdf = f.write(`data/raw/${sha(pdfBytes)}.pdf`, pdfBytes)
  f.write('ep61/editorial-intake.preclose.json', { episode: 'ep61', source_receipts: [{ id: 'mops_conferences_sii', ...mops }] })
  f.write('ep61/docs.json', { version: 'research-documents/v1', episode: 'ep61', documents: [{ stock_id: '2330', pdf_path: pdf.path, extraction_status: 'NOT_RUN_COWORK_READS_ORIGINAL', publication_time_verified: false }], source_receipts: [pdf], gaps: [] })
  const result = projectEventRuntimeScope({ podcastRoot: f.root, episodeArg: 'ep61', researchCutoff: '2026-10-07', documentsPath: 'ep61/docs.json', intakePaths: ['ep61/editorial-intake.preclose.json'] })
  assert.equal(result.source_scope.mops_rosters[0].path, mops.path)
  assert.equal(result.source_scope.official_documents[0].extraction_status, 'NOT_RUN_COWORK_READS_ORIGINAL')
  assert.equal(result.source_scope.official_documents[0].receipt.sha256, pdf.sha256)
  assert.match(result.coverage_disclaimer, /不代表 AI 已採用、已讀 PDF 正文/u)
})

test('official documents require a content-addressed PDF raw identity', t => {
  const f = fixture(t)
  const staged = f.write('data/raw/staged-script.md', '# not governed raw')
  f.write('ep61/docs.json', { version: 'research-documents/v1', episode: 'ep61', documents: [{ stock_id: '2330', pdf_path: staged.path }], source_receipts: [staged], gaps: [] })
  assert.throws(() => projectEventRuntimeScope({ podcastRoot: f.root, episodeArg: 'ep61', researchCutoff: '2026-10-07', documentsPath: 'ep61/docs.json' }), /OFFICIAL_DOCUMENT_PATH/u)
})

test('durable writer is byte-idempotent and strict reader replays semantics', t => {
  const f = fixture(t)
  const options = { podcastRoot: f.root, episodeArg: 'ep61', researchCutoff: '2026-10-07' }
  const first = writeEventRuntimeScope(options)
  const target = path.join(f.root, first.path); const before = fs.statSync(target)
  const second = writeEventRuntimeScope(options); const after = fs.statSync(target)
  assert.equal(second.written, false); assert.equal(after.ino, before.ino); assert.equal(after.mtimeMs, before.mtimeMs)
  assert.equal(readEventRuntimeScope({ podcastRoot: f.root, episodeArg: 'ep61', receipt: first }).projection.events.length, 3)
})

test('strict reader rejects deleted event even when attacker rehashes target receipt', t => {
  const f = fixture(t); const receipt = writeEventRuntimeScope({ podcastRoot: f.root, episodeArg: 'ep61', researchCutoff: '2026-10-07' })
  const target = path.join(f.root, receipt.path); const forged = JSON.parse(fs.readFileSync(target)); forged.events.pop()
  const bytes = Buffer.from(`${JSON.stringify(forged, null, 2)}\n`); fs.writeFileSync(target, bytes)
  assert.throws(() => readEventRuntimeScope({ podcastRoot: f.root, episodeArg: 'ep61', receipt: { ...receipt, sha256: sha(bytes), bytes: bytes.length } }), /EVENT_SCOPE_SEMANTIC_DRIFT/u)
})

test('strict reader derives canonical population independently of target self-description', t => {
  const f = fixture(t)
  f.write('ep61/editorial-intake-sources/research/research-news.json', { version: 'research-news/v1', episode: 'ep61', complete: true, coverage: [], gaps: ['fixture'], source_receipts: [] })
  const receipt = writeEventRuntimeScope({ podcastRoot: f.root, episodeArg: 'ep61', researchCutoff: '2026-10-07',
    newsPath: 'ep61/editorial-intake-sources/research/research-news.json' })
  const target = path.join(f.root, receipt.path); const forged = JSON.parse(fs.readFileSync(target))
  forged.source_receipts = forged.source_receipts.filter(ref => !['event_register', 'research_news'].includes(ref.role)); forged.events = []
  const bytes = Buffer.from(`${JSON.stringify(forged, null, 2)}\n`); fs.writeFileSync(target, bytes)
  assert.throws(() => readEventRuntimeScope({ podcastRoot: f.root, episodeArg: 'ep61', receipt: { ...receipt, sha256: sha(bytes), bytes: bytes.length } }), /SEMANTIC_DRIFT/u)
})

test('strict reader rejects changed source SHA and source symlink', t => {
  const f = fixture(t); writeEventRuntimeScope({ podcastRoot: f.root, episodeArg: 'ep61', researchCutoff: '2026-10-07' })
  fs.appendFileSync(path.join(f.root, f.registerReceipt.path), ' ')
  assert.throws(() => readEventRuntimeScope({ podcastRoot: f.root, episodeArg: 'ep61' }), /EVENT_SCOPE_SOURCE_DRIFT/u)
  fs.rmSync(path.join(f.root, f.registerReceipt.path)); fs.symlinkSync(path.join(f.root, 'episode-registry.json'), path.join(f.root, f.registerReceipt.path))
  assert.throws(() => projectEventRuntimeScope({ podcastRoot: f.root, episodeArg: 'ep61', researchCutoff: '2026-10-07' }), /EVENT_SCOPE_SOURCE_SYMLINK/u)
})

test('duplicate identity, cross-episode review, unsafe path and parent ambiguity reject', t => {
  const f = fixture(t); f.register.events.push({ ...f.register.events[0] }); f.write('ep60/event-forward-register.json', f.register)
  assert.throws(() => projectEventRuntimeScope({ podcastRoot: f.root, episodeArg: 'ep61', researchCutoff: '2026-10-07' }), /DUPLICATE/u)
  assert.throws(() => projectEventRuntimeScope({ podcastRoot: f.root, episodeArg: 'ep61', researchCutoff: '2026-10-07', knownEventRefs: [{ role: 'event_register', path: '../x' }] }), /UNSAFE_PATH/u)
  f.write('episode-registry.json', { episodes: { ep58: { episode: 58, air_date: '2026-10-02', slot_type: 'fri' }, ep60: { episode: 60, air_date: '2026-10-02', slot_type: 'fri' }, ep61: { episode: 61, air_date: '2026-10-07', slot_type: 'wed' } } })
  assert.throws(() => projectEventRuntimeScope({ podcastRoot: f.root, episodeArg: 'ep61', researchCutoff: '2026-10-07' }), /PARENT_AMBIGUOUS/u)
})

test('does not call unknown global event search or treat curriculum as importance', t => {
  const f = fixture(t); f.write('data/industry-map-curriculum.json', { events: [{ event_id: 'must-not-appear' }] })
  const result = projectEventRuntimeScope({ podcastRoot: f.root, episodeArg: 'ep61', researchCutoff: '2026-10-07' })
  assert.equal(result.events.some(row => row.event_id === 'must-not-appear'), false)
  assert.equal(result.source_receipts.some(row => row.path.includes('curriculum')), false)
})

test('unknown existing target is preserved rather than repaired', t => {
  const f = fixture(t); const relative = eventRuntimeScopePath('ep61'); f.write(relative, { unknown: true })
  assert.throws(() => writeEventRuntimeScope({ podcastRoot: f.root, episodeArg: 'ep61', researchCutoff: '2026-10-07' }), /EVENT_SCOPE_TARGET_DRIFT/u)
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(f.root, relative))), { unknown: true })
})
