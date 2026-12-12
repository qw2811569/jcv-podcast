// JP-39: per-run capacity of the chunk plan, and upper-case / presentation extensions in the packet builder.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { buildSession, sha, routedOutsidePacket, keptOutOfInbox, notTransportedOriginal } from './prepare-drive-session.mjs'
import { chunkPlan } from './read-drive-formal-inputs.mjs'

const MiB = 1024 * 1024
const packet = { episode: 'ep68', air_date: '2026-10-30', slot: 'fri', data_as_of: '2026-10-30' }
function add(s, relative, value) {
  const raw = Buffer.isBuffer(value) ? value : Buffer.from(typeof value === 'string' ? value : JSON.stringify(value))
  const row = { path: relative, bytes: raw.length, sha256: sha(raw), base64: raw.toString('base64') }
  s.files.push(row)
  return row
}
function snapshot(extraInputs) {
  const entry = { episode: 68, air_date: packet.air_date, slot_type: 'fri', status: 'in_production' }
  const s = { episode: 'ep68', active_episode: 'ep68', registry_entry: entry, at_utc: '2026-10-30T08:30:00Z',
    identity: { 'instance/name': 'jcv-dev', 'project/project-id': 'jcv-dev-joyce-20260605' }, files: [] }
  add(s, 'episode-registry.json', { active_episode: 'ep68', episodes: { ep68: entry, ep66: { episode: 66, air_date: '2026-10-23', slot_type: 'fri', status: 'published' } } })
  for (const name of ['event-forward-register.json', 'published-calls.json', 'frozen-calls.json', 'forecast-contracts.json']) add(s, 'ep66/' + name, { episode: 'ep66' })
  for (const name of ['reveal-scan-contract.json', 'reveal-daily.json', 'verdicts.computed.json']) add(s, 'ep68/' + name, { episode: 'ep68' })
  add(s, 'ep68/weekly-scorecard-delivery.json', { episode: 'ep68', window: { end: '2026-10-30' } })
  add(s, 'ep68/weekly-scorecard-2026-10-30-data.csv', 'code\n2330\n')
  add(s, 'ep68/每週台股大小事/calendar.json', { window: { start: '2026-11-02', end: '2026-11-08' }, events: [] })
  const news = add(s, 'ep68/research/research-news.json', { episode: 'ep68', articles: [] })
  const inputs = [news, ...extraInputs(s)].map(({ path: p, bytes, sha256 }, n) => ({ role: 'input_' + n, path: p, bytes, sha256 }))
  add(s, 'ep68/cowork/brief.research.json', { episode: 'ep68', air_date: packet.air_date, slot_type: 'fri', phase: 'research', required_inputs: inputs })
  return s
}
function build(s, inspect) {
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'jp39-session-'))
  try { return inspect(buildSession({ snapshot: s, out: path.join(parent, 'session'), dataAsOf: packet.data_as_of })) }
  finally { fs.rmSync(parent, { recursive: true, force: true }) }
}

test('presentation originals (any case) are one shared rule: routed outside the packet, never an inbox file', () => {
  for (const name of ['a/法說會 Deck.PPTX', 'a/old.ppt', 'a/x.Ppt', 'a/x.pptx']) {
    assert.equal(notTransportedOriginal(name), true, name)
    assert.equal(routedOutsidePacket(name, 'ep68', 'fri'), true, name)
  }
  for (const name of ['a/x.pdf', 'a/x.PDF', 'a/pptx.json']) assert.equal(routedOutsidePacket(name, 'ep68', 'fri'), false, name)
  assert.equal(keptOutOfInbox('ep68/每週對帳單/EP68-cover.Png'), true)
  assert.equal(keptOutOfInbox('ep68/x.HTML'), true)
})

test('a brief with .PDF and .PPTX inputs is ready: PDF ships as application/pdf, the deck is a named gap, not a core gap', () => {
  const s = snapshot(s => [add(s, 'ep68/research/2026Q3 法說會.PDF', Buffer.from('%PDF-1.7 fixture'))].concat(
    // The formal reader never collects presentations, so they are absent from the snapshot.
    [{ path: 'ep68/research/法說會 Deck.PPTX', bytes: 10, sha256: 'a'.repeat(64) }]))
  build(s, result => {
    assert.equal(result.core_ready, true, JSON.stringify(result.core_gaps))
    assert.equal(result.status, 'READY_PARTIAL')
    assert.deepEqual(result.core_gaps, [])
    assert.ok(result.other_gaps.includes('ep68/research/法說會 Deck.PPTX: presentation original not transported (C-P4-01)'))
    const manifest = JSON.parse(fs.readFileSync(result.manifest))
    const pdf = manifest.files.find(row => row.source === 'ep68/research/2026Q3 法說會.PDF')
    assert.equal(pdf.mime_type, 'application/pdf')
    assert.ok(pdf.file_name.endsWith('.PDF'))
    assert.ok(!manifest.files.some(row => /\.pptx?$/iu.test(row.source ?? '')))
  })
})

test('presentation bytes inside a snapshot are never an upload row, in any case', () => {
  const s = snapshot(s => [add(s, 'ep68/research/法說會 Deck.PPTX', Buffer.from('PK deck fixture')), add(s, 'ep68/research/old.ppt', Buffer.from('legacy deck'))])
  add(s, 'ep68/research/loose Deck.Pptx', Buffer.from('PK loose deck'))
  build(s, result => {
    const manifest = JSON.parse(fs.readFileSync(result.manifest))
    assert.deepEqual(manifest.files.filter(row => /\.pptx?$/iu.test(row.source ?? '') || /\.pptx?$/iu.test(row.file_name)), [])
    assert.ok(result.other_gaps.includes('ep68/research/法說會 Deck.PPTX: presentation original not transported (C-P4-01)'))
    assert.ok(result.other_gaps.includes('ep68/research/old.ppt: presentation original not transported (C-P4-01)'))
  })
})

test('chunk plan total: 352 MiB passes, one byte more stops with the actual MiB', () => {
  const rows = n => Array.from({ length: n }, (_, i) => ({ path: `ep80/r${i}.json`, bytes: 32 * MiB, sha256: 'b'.repeat(64) }))
  const chunks = batches => batches.flat().length
  assert.equal(chunks(chunkPlan(rows(11))), 11 * 16)  // exactly at the limit
  assert.equal(chunks(chunkPlan([...rows(10), { path: 'ep80/last.json', bytes: 32 * MiB - 1, sha256: 'b'.repeat(64) }])), 10 * 16 + 16)
  assert.throws(() => chunkPlan([...rows(11), { path: 'ep80/one-more.json', bytes: 1, sha256: 'b'.repeat(64) }]),
    /^Error: SOURCE_PLAN_TOTAL_LIMIT: ep80\/one-more\.json \(352\.0\/352\.0 MiB\)$/u)
})
