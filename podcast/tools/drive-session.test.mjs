import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { buildSession, validatePacket, sha, INBOX, DRYRUN, PACKET_ID } from './prepare-drive-session.mjs'
const packet = { episode: 'ep68', air_date: '2026-10-30', slot: 'fri', data_as_of: '2026-10-30', phase: 'writing' }
function snapshot() {
  const entry = { air_date: packet.air_date, slot_type: 'fri', status: 'in_production' }
  const registry = { active_episode: 'ep68', episodes: { ep68: entry, ep66: { air_date: '2026-10-23', slot_type: 'fri', status: 'published' } } }
  const originals = {
    'episode-registry.json': registry,
    'ep68/editorial-intake-sources/research/research-news.json': { episode: 'ep68', as_of_date: '2026-10-30', articles: [] },
    'ep68/sector-board.json': { episode: 'ep68', window: { baseline_date: '2026-10-23', as_of: '2026-10-30' } },
    'ep68/weekly-scorecard-delivery.json': { episode: 'ep68', window: { week_start: '2026-10-23', end: '2026-10-30' } },
    'ep68/weekly-scorecard-2026-10-30-data.csv': 'code,day\n2330,2026-10-30(Fri)\n',
  }
  for (const p of ['reveal-scan-contract.json', 'reveal-daily.json', 'verdicts.computed.json']) originals['ep68/' + p] = { episode: 'ep68' }
  for (const p of ['event-forward-register.json', 'published-calls.json', 'frozen-calls.json', 'forecast-contracts.json']) originals['ep66/' + p] = { episode: 'ep66' }
  return { episode: 'ep68', active_episode: 'ep68', registry_entry: entry, at_utc: '2026-10-30T08:30:00Z', identity: { 'instance/name': 'jcv-dev', 'project/project-id': 'jcv-dev-joyce-20260605' }, files: Object.entries(originals).map(([p, value]) => {
    const raw = Buffer.from(typeof value === 'string' ? value : JSON.stringify(value))
    return { path: p, bytes: raw.length, sha256: sha(raw), base64: raw.toString('base64') }
  }) }
}
function run(s, options = {}) {
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'drive-session-'))
  const out = path.join(parent, 'session')
  try { return options.inspect ? options.inspect(buildSession({ snapshot: s, out, dataAsOf: packet.data_as_of, ...options }), out) : buildSession({ snapshot: s, out, dataAsOf: packet.data_as_of, ...options }) }
  finally { fs.rmSync(parent, { recursive: true, force: true }) }
}
test('five-field contract rejects extra, empty, impossible dates and wrong weekdays', () => {
  assert.deepEqual(validatePacket(packet), packet)
  for (const bad of [{ ...packet, nonce: 'x' }, { ...packet, phase: '' }, { ...packet, air_date: '2026-02-30' }, { ...packet, slot: 'wed' }]) assert.throws(() => validatePacket(bad))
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
test('stale period or missing Friday event/calls prevents publishing any packet', () => {
  const s = snapshot(); s.files = s.files.filter(r => !r.path.endsWith('event-forward-register.json'))
  run(s, { inspect(result, out) {
    assert.equal(result.status, 'NOT_READY'); assert.equal(result.manifest, null)
    assert.deepEqual(fs.readdirSync(out), ['readiness.json'])
  } })
  const stale = snapshot(); stale.files = stale.files.filter(r => !r.path.endsWith('sector-board.json'))
  assert.equal(run(stale).status, 'NOT_READY')
})
test('raw tampering, path traversal, wrong active episode and published episode stop', () => {
  const corrupt = snapshot(); corrupt.files[1].sha256 = '0'.repeat(64); assert.throws(() => run(corrupt))
  const escape = snapshot(); escape.files[1].path = '../private'; assert.throws(() => run(escape))
  const other = snapshot(); other.active_episode = 'ep69'; assert.throws(() => run(other))
  const published = snapshot(); published.registry_entry.status = 'published'; assert.throws(() => run(published))
})
test('historical incomplete replay stays in explicit dryrun folder; test inbox is never a target', () => {
  const s = snapshot(); s.files = s.files.filter(r => !r.path.endsWith('sector-board.json'))
  run(s, { dryrun: true, inspect(result) {
    assert.equal(result.status, 'DRYRUN_INCOMPLETE')
    const m = JSON.parse(fs.readFileSync(result.manifest))
    assert.ok(m.files.every(f => f.folder_id === DRYRUN && f.folder_id !== '1VU0wOKFfaPaPNpw1IZ3250recfAehnoV' && !f.file_id))
  } })
})
test('stale weekly data filename and source window prevent a current packet', () => {
  const s = snapshot()
  s.files.find(r => r.path.endsWith('-data.csv')).path = 'ep68/weekly-scorecard-2025-10-30-data.csv'
  assert.equal(run(s).status, 'NOT_READY')
  const stale = snapshot()
  const row = stale.files.find(r => r.path.endsWith('sector-board.json'))
  const value = JSON.parse(Buffer.from(row.base64, 'base64')); value.window.as_of = '2025-10-30'
  const raw = Buffer.from(JSON.stringify(value)); Object.assign(row, { bytes: raw.length, sha256: sha(raw), base64: raw.toString('base64') })
  assert.equal(run(stale).status, 'NOT_READY')
})
test('method plan only proposes same-ID conditional updates in the method folder', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'drive-method-'))
  try {
    for (const name of ['editorial-method.md', 'voice-profile-奎叔.md', 'voice-lexicon-奎叔.md', 'audience-and-tone.md', 'pre-write-transcript-review.md']) fs.writeFileSync(path.join(root, name), 'method original\n')
    run(snapshot(), { methodRoot: root, inspect(result) {
      const manifest = JSON.parse(fs.readFileSync(result.manifest))
      assert.equal(manifest.method_candidates.length, 5)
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
