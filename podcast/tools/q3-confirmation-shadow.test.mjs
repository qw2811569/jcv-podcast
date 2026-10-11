import { outcome } from './testlib/q3-reveal-fixture.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { selectArms, scoreQ3, issueShadow, settleShadow, reportShadow, validateObservationWindow, POLICY_PATH, INDEX_PATH, LEDGER_PATH } from './q3-confirmation-shadow.mjs'
import { buildRevealScanContract, sealTradingCalendar } from './collect-reveal-scan.mjs'

const ROOT = path.resolve(import.meta.dirname, '..')
const registration=readRegistration()
function readRegistration() { const file=path.join(ROOT,'data/card-jobs/ep62/friday-reselections.jsonl'); return fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8').split('\n')[0]):null }
const originalFile=rel=>path.join(ROOT,registration?.original_files?.[rel]??rel)
const hash = value => crypto.createHash('sha256').update(value).digest('hex')
const read = (root, rel) => JSON.parse(fs.readFileSync(path.join(root, rel)))
const write = (root, rel, value) => { fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true }); fs.writeFileSync(path.join(root, rel), JSON.stringify(value, null, 2) + '\n') }
function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'q3-shadow-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  for (const rel of [POLICY_PATH, 'episode-registry.json', 'ep62/research-mainline-trading-calendar-2026-10-09.json', 'ep62/biaotai-scan.json', 'ep60/biaotai-scan.json', 'ep62/selection-finalization.json', 'ep62/selection-preflight.json', 'ep62/selection-first-pass.json', 'ep62/forecast-contracts.json', 'ep62/published-calls.json']) {
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true }); fs.copyFileSync(originalFile(rel), path.join(root, rel))
  }
  return root
}
// Synthetic contracts exercise producer/validator arithmetic; production additionally replays pinned raw.
const rawVerifier = () => {}
const before = new Date('2026-10-11T12:00:00+08:00')
const after = new Date('2026-10-16T18:00:00+08:00')
const issue = root => issueShadow({ podcastDir: root, episodeArg: 'ep62', now: before })
const codes = rows => rows.map(x => x.code)
function candidate(code, rank, ret, excess, prior) { return { code, name: code, original_rank: rank, adjusted_return_pct: ret, excess_pct_points: excess, prior_excess_pct_points: prior } }

test('A/B/C keep qualifying live seats, refill in original rank, exclude already filtered pool; missing values fail', () => {
  const pool = [candidate('1001', 1, 3, 1, -1), candidate('1002', 2, 0, 0, 0), candidate('1003', 3, -1, -1, -1), candidate('1004', 4, -1, -1, 1)]
  const arms = selectArms(pool, [pool[0], pool[1]])
  assert.deepEqual(codes(arms.live), ['1001', '1002'])
  assert.deepEqual(codes(arms.A), ['1002', '1003'])
  assert.deepEqual(codes(arms.B), ['1002', '1004'])
  assert.deepEqual(codes(arms.C), ['1002', '1004'])
  assert.equal(arms.A[1].selection_reason, 'refill')
  const fallback = selectArms([candidate('1001', 1, null, null, null), candidate('1002', 2, 2, 2, -1)], [pool[0], pool[1]])
  for (const arm of ['A', 'B', 'C']) { assert.deepEqual(codes(fallback[arm]), ['1001', '1002']); assert.ok(fallback[arm].every(x => x.condition_failed)) }
  assert.throws(() => selectArms([pool[0]], [pool[0], pool[1]]), /two|兩席/)
})

test('only one qualifying candidate: fill highest ranked failed candidate, never duplicate', () => {
  const pool = [candidate('1001', 1, 1, 1, -1), candidate('1002', 2, 1, 1, -1), candidate('1003', 3, -1, -1, 1)]
  const arms = selectArms(pool, pool.slice(0, 2))
  for (const arm of ['A', 'B', 'C']) { assert.deepEqual(codes(arms[arm]), ['1003', '1001']); assert.equal(arms[arm][1].condition_failed, true) }
})

test('formal Q3 total-return excess, exact ±2pp ties, large-hit utility +1', () => {
  const profile = read(ROOT, 'ep62/forecast-contracts.json').profile_snapshots['quadrants-v2.q3-flow-out@1']
  for (const [excess, verdict, utility] of [[-10, '大中', 1], [-2.0001, '中', 1], [-2, '平手', 0], [0, '平手', 0], [2, '平手', 0], [2.0001, '失準', -1]]) {
    const result = scoreQ3({ return_status: 'ok', return_basis: 'total_return_adjusted', adj_pct: excess + 1, excess_pp_vs_taiex_total_return: excess }, profile, 10)
    assert.equal(result.verdict, verdict); assert.equal(result.utility, utility)
    assert.equal(result.miss_magnitude_pp, verdict === '失準' ? excess : null)
  }
  assert.throws(() => scoreQ3({ return_status: 'ok', adj_pct: 0, excess_pp_vs_taiex_total_return: '3' }, profile, 10), /return|報酬/)
})

test('score agrees with actual live Q3 mechanical verdicts, without changing the original cohort', () => {
  const scan = read(ROOT, 'ep62/reveal-scan-contract.json'), results = read(ROOT, 'ep62/verdicts.computed.json').results
  const profile = read(ROOT, 'ep60/forecast-contracts.json').profile_snapshots['quadrants-v2.q3-flow-out@1']
  const q3 = results.filter(row => row.quadrant === 3)
  assert.equal(q3.length, 2)
  for (const result of q3) {
    const computed = scoreQ3(scan.rows.find(row => row.id === result.code), profile, 10)
    assert.equal(computed.verdict, result.baseline_verdict ?? result.verdict)
    assert.equal(computed.excess_pp, result.excess_pp)
  }
})

test('EP62 prospective registration: all three shadow arms Hua Xing + GlobalWafers; Friday holiday baseline stays Thursday', t => {
  const root = fixture(t), result = issue(root)
  assert.equal(result.status, 'ISSUED'); assert.equal(result.issuance.window.start, '2026-10-12(Mon)')
  assert.equal(result.issuance.price_baseline, '2026-10-08(Thu)')
  assert.deepEqual(codes(result.issuance.arms.live), ['4979', '2449'])
  for (const arm of ['A', 'B', 'C']) assert.deepEqual(codes(result.issuance.arms[arm]), ['4979', '6488'])
  const bytes = fs.readFileSync(path.join(root, 'ep62/q3-confirmation-shadow-issuance.json'))
  assert.equal(issueShadow({ podcastDir: root, episodeArg: 'ep62', now: after }).status, 'VERIFIED')
  assert.deepEqual(fs.readFileSync(path.join(root, 'ep62/q3-confirmation-shadow-issuance.json')), bytes)
  assert.equal(fs.readFileSync(path.join(root, INDEX_PATH), 'utf8').trim().split('\n').length, 1)
})

test('deadline is actual clock: first issue at Monday 09:00 blocked; invalid clock/date/episode fail', t => {
  for (const now of [new Date('2026-10-12T09:00:00+08:00'), after, new Date(NaN)]) {
    const root = fixture(t)
    assert.throws(() => issueShadow({ podcastDir: root, episodeArg: 'ep62', now }), /MISSED_ISSUANCE|clock/)
    assert.equal(fs.existsSync(path.join(root, INDEX_PATH)), false)
  }
  assert.throws(() => issueShadow({ podcastDir: ROOT, episodeArg: '../ep62', now: before }), /episode/)
})

test('scan/policy/finalization/previous-week drift fail before writes; no live release changes', t => {
  for (const mutate of [
    root => fs.appendFileSync(path.join(root, 'ep62/biaotai-scan.json'), '\n'),
    root => { const p = read(root, POLICY_PATH); p.promotion.minimum_complete_weeks = 1; write(root, POLICY_PATH, p) },
    root => { const s = read(root, 'ep60/biaotai-scan.json'); s.metadata.week_end = '2026-09-25(Fri)'; write(root, 'ep60/biaotai-scan.json', s) },
    root => { const c = read(root, 'ep62/forecast-contracts.json'); c.contracts[1].overrides = { invalidation: {} }; write(root, 'ep62/forecast-contracts.json', c) },
    root => { const c = read(root, 'ep62/forecast-contracts.json'); c.profile_snapshots['quadrants-v2.q3-flow-out@1'].tie_policy = 'none'; write(root, 'ep62/forecast-contracts.json', c) },
  ]) {
    const root = fixture(t); mutate(root); assert.throws(() => issue(root)); assert.equal(fs.existsSync(path.join(root, INDEX_PATH)), false)
  }
  const root = fixture(t); issue(root); fs.appendFileSync(path.join(root, 'ep60/biaotai-scan.json'), '\n')
  assert.throws(() => issue(root), /SHA|drift/)
})

test('publication-only metadata can advance, roster changes cannot; orphan index recovers original issuance', t => {
  const root = fixture(t); issue(root)
  const live = read(root, 'ep62/published-calls.json'); live.published_at = after.toISOString(); live.published_urls = ['https://example.test/public']; write(root, 'ep62/published-calls.json', live)
  assert.equal(issue(root).status, 'VERIFIED')
  const contract = read(root, 'ep62/forecast-contracts.json'); contract.issued_at = after.toISOString(); write(root, 'ep62/forecast-contracts.json', contract)
  assert.equal(issue(root).status, 'VERIFIED')
  fs.unlinkSync(path.join(root, INDEX_PATH)); assert.equal(issue(root).status, 'VERIFIED')
  live.calls.find(x => x.quadrant === 3).code = '9999'; write(root, 'ep62/published-calls.json', live)
  assert.throws(() => issue(root), /live|名單|roster/)
})

test('live observation window uses first/last official trading session, including Monday closure', () => {
  const calendar = fs.readFileSync(path.join(ROOT, 'ep62/research-mainline-trading-calendar-2026-10-09.json'))
  validateObservationWindow('2026-10-23', { start: '2026-10-27', end: '2026-10-30' }, calendar)
  assert.throws(() => validateObservationWindow('2026-10-23', { start: '2026-10-26', end: '2026-10-30' }, calendar), /window/)
  assert.throws(() => validateObservationWindow('2026-10-09', { start: '2026-10-13', end: '2026-10-16' }, calendar), /window/)
})

test('report exposes missed Friday, issuance without index, and settlement without ledger; no selective hidden denominator', async t => {
  const root = fixture(t)
  let report = reportShadow({ podcastDir: root, now: after, rawVerifier })
  assert.equal(report.calendar_weeks.find(row => row.episode === 'ep62').status, 'MISSED_ISSUANCE')
  const issuance = issue(root).issuance
  fs.unlinkSync(path.join(root, INDEX_PATH))
  report = reportShadow({ podcastDir: root, now: after, rawVerifier })
  assert.equal(report.calendar_weeks.find(row => row.episode === 'ep62').status, 'ORPHAN_ISSUANCE')
  issue(root)
  await settleShadow({ podcastDir: root, episodeArg: 'ep62', now: after, rawVerifier, collector: async () => outcome(issuance) })
  fs.unlinkSync(path.join(root, LEDGER_PATH))
  report = reportShadow({ podcastDir: root, now: after, rawVerifier })
  assert.equal(report.calendar_weeks.find(row => row.episode === 'ep62').status, 'ORPHAN_SETTLEMENT')
  assert.equal(report.complete_weeks, 0)
})


test('NOT_DUE makes zero requests/writes; complete paired settlement is append-only and report has no auto-promotion', async t => {
  const root = fixture(t), issuance = issue(root).issuance; let requests = 0
  const collector = async () => { requests++; return outcome(issuance) }
  assert.equal((await settleShadow({ podcastDir: root, episodeArg: 'ep62', now: before, collector, rawVerifier })).status, 'NOT_DUE')
  assert.equal(requests, 0); assert.equal(fs.existsSync(path.join(root, LEDGER_PATH)), false)
  const result = await settleShadow({ podcastDir: root, episodeArg: 'ep62', now: after, collector, rawVerifier })
  assert.equal(result.status, 'SETTLED'); assert.equal(requests, 1)
  assert.equal(result.settlement.arms.live.utility, -1)
  assert.equal(result.settlement.arms.live.max_miss_magnitude_pp, 5)
  assert.equal(result.settlement.arms.A.utility, 1)
  const ledger = fs.readFileSync(path.join(root, LEDGER_PATH))
  assert.equal((await settleShadow({ podcastDir: root, episodeArg: 'ep62', now: after, collector, rawVerifier })).status, 'VERIFIED')
  assert.equal(requests, 1); assert.deepEqual(fs.readFileSync(path.join(root, LEDGER_PATH)), ledger)
  const report = reportShadow({ podcastDir: root, rawVerifier })
  assert.equal(report.complete_weeks, 1); assert.equal(report.arms.A.paired_utility_delta, 2)
  assert.equal(report.arms.A.hit_rate_excluding_ties, 1); assert.equal(report.promotion.automatic, false)
  assert.equal(report.promotion.review_ready.A, false)
})

test('incomplete/wrong-year/nonfinite outcomes and failed collector return errors without ledger append', async t => {
  for (const mutate of [doc => doc.rows.pop(), doc => { doc.meta.price_window.end = '2025-10-16' }, doc => { doc.rows[0].adj_pct = null }]) {
    const root = fixture(t), issuance = issue(root).issuance
    await assert.rejects(settleShadow({ podcastDir: root, episodeArg: 'ep62', now: after, rawVerifier, collector: async () => { const doc = outcome(issuance); mutate(doc); return doc } }))
    assert.equal(fs.existsSync(path.join(root, LEDGER_PATH)), false)
  }
  const root = fixture(t); issue(root)
  await assert.rejects(settleShadow({ podcastDir: root, episodeArg: 'ep62', now: after, rawVerifier, collector: async () => { throw Error('DATA_NOT_READY') } }), /DATA_NOT_READY/)
  assert.equal(fs.existsSync(path.join(root, LEDGER_PATH)), false)
})

test('production verifier requires actual pinned raw, not just internally consistent contract/hash strings', async t => {
  const root = fixture(t), issuance = issue(root).issuance
  await assert.rejects(settleShadow({ podcastDir: root, episodeArg: 'ep62', now: after, collector: async () => outcome(issuance) }), /content-addressed raw/)
  assert.equal(fs.existsSync(path.join(root, LEDGER_PATH)), false)
})

test('settlement orphan recovers, outcome and ledger tampering cannot be hidden by report', async t => {
  const root = fixture(t), issuance = issue(root).issuance
  await settleShadow({ podcastDir: root, episodeArg: 'ep62', now: after, rawVerifier, collector: async () => outcome(issuance) })
  fs.unlinkSync(path.join(root, LEDGER_PATH))
  assert.equal((await settleShadow({ podcastDir: root, episodeArg: 'ep62', now: after, rawVerifier })).status, 'VERIFIED')
  const manifestRel = 'ep62/q3-confirmation-shadow-raw-manifest.json'
  const manifest = fs.readFileSync(path.join(root, manifestRel))
  assert.ok(read(root, manifestRel).files.length > 0)
  fs.appendFileSync(path.join(root, manifestRel), '\n')
  assert.throws(() => reportShadow({ podcastDir: root, rawVerifier }), /raw manifest SHA drift/)
  fs.writeFileSync(path.join(root, manifestRel), manifest)
  const log = fs.readFileSync(path.join(root, LEDGER_PATH), 'utf8')
  const record = JSON.parse(log.trim()); record.ref.sha256 = '0'.repeat(64)
  fs.appendFileSync(path.join(root, LEDGER_PATH), JSON.stringify(record) + '\n')
  assert.throws(() => reportShadow({ podcastDir: root, rawVerifier }), /conflicting duplicate/)
  fs.writeFileSync(path.join(root, LEDGER_PATH), log)
  fs.appendFileSync(path.join(root, 'ep62/q3-confirmation-shadow-outcome.json'), '\n')
  assert.throws(() => reportShadow({ podcastDir: root, rawVerifier }), /outcome SHA drift/)
})

test('empty report is pending, symlink output rejected, CLI fails clearly', t => {
  const root = fixture(t)
  assert.equal(reportShadow({ podcastDir: root, rawVerifier }).complete_weeks, 0)
  fs.symlinkSync(os.tmpdir(), path.join(root, 'ep62/q3-confirmation-shadow-issuance.json'))
  assert.throws(() => issue(root), /symlink/)
  const result = spawnSync(process.execPath, [path.join(ROOT, 'tools/q3-confirmation-shadow.mjs'), 'issue', '--episode', 'ep1'], { encoding: 'utf8' })
  assert.notEqual(result.status, 0); assert.match(result.stderr, /SHADOW_FAILED.*live release/s)
})
