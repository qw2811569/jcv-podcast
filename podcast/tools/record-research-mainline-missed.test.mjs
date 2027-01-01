import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { importWithWorkspace } from './testlib/workspace-fixture.mjs'
import { recordMissedIssuance } from './record-research-mainline-missed.mjs'
import { declareFridayReleaseRoute, readFridayReleaseRoute } from './lib/friday-release-route.mjs'
import { inspectResearchMainlinePreflight } from './lib/research-mainline-preflight.mjs'
import { reconcileResearchMainlineDeadline } from './lib/research-mainline-deadline.mjs'
import { prepareResearchMainlineCalendar } from './prepare-research-mainline-calendar.mjs'
import { recordMainlineCorrection, recordMainlineCorrectionAsync } from './record-research-mainline-correction.mjs'
import { main as checkStrategy, checkResearchMainlineStrategyState } from './check-research-mainline-strategy.mjs'
import { runWeekly } from './run-research-mainline-weekly.mjs'
import { deriveResearchMainlineRawManifest } from './lib/research-mainline-raw-manifest.mjs'
import { independentSourceForReveal, prepareMainlineEvidence, settleResearchMainline } from './settle-research-mainline.mjs'
import { inspectResearchMainlineJob, jobPaths, runResearchMainlineJob } from './lib/research-mainline-job.mjs'
import { recordResearchMainlineReview } from './record-research-mainline-review.mjs'
import { RESEARCH_MAINLINE_REVIEW_CONTRACT, RESEARCH_MAINLINE_SIGNOFF_CONTRACT, validateResearchMainlineSettlement } from './lib/research-mainline-strategy.mjs'
const policyRel = 'data/strategy-evaluation/research-mainline-shadow-policy-v1.json'
const indexRel = 'data/strategy-evaluation/research-mainline-shadow-index.json'
// 正式 index 在 2026-10-03 已結算出 EP60（seq 5）。這兩條要測的是「EP60 截止當下還沒有紀錄」，
// 所以複製正式 index 後截掉 EP60 的 entry，不能隨正式資料長大而變紅（Codex R8 G 類）。
// Index as it stood before EP60 was registered. Later weeks (EP62 onward) must go too,
// or removing only EP60 leaves a sequence gap the validator rightly rejects.
function withoutEp60(index) {
  return { ...index, entries: index.entries.filter(entry => Number(String(entry.episode).slice(2)) < 60) }
}
function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'missed-issuance-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  fs.mkdirSync(path.join(root, 'data/strategy-evaluation'), { recursive: true })
  fs.mkdirSync(path.join(root, 'ep52'))
  const policyRaw = fs.readFileSync(path.resolve(import.meta.dirname, '..', policyRel))
  const policy = JSON.parse(policyRaw)
  fs.writeFileSync(path.join(root, policyRel), policyRaw)
  const index = { contract_version: 'research-mainline-shadow-index-v1', strategy_id: policy.strategy_id,
    active_policy_ref: { path: policyRel, sha256: createHash('sha256').update(policyRaw).digest('hex'), version: policy.policy_version }, entries: [], reviews: [] }
  fs.writeFileSync(path.join(root, indexRel), JSON.stringify(index))
  fs.writeFileSync(path.join(root, 'episode-registry.json'), JSON.stringify({ episodes: { ep52: { slot_type: 'fri', air_date: '2026-09-04' } } }))
  return { root, options: { podcastDir: root, episode: 'ep52', reason: 'Fixture: deadline passed without issuance', now: new Date('2026-09-05T00:00:00+08:00') } }
}
test('preview is read-only; write appends a real MISSED record, never CASH or fake calls', t => {
  const f = fixture(t)
  const before = fs.readFileSync(path.join(f.root, indexRel))
  const preview = recordMissedIssuance(f.options)
  assert.equal(preview.status, 'MISSED_ISSUANCE')
  assert.deepEqual(preview.settlement.results, [])
  assert.equal(preview.settlement.issuance_ref, null)
  assert.ok(fs.readFileSync(path.join(f.root, indexRel)).equals(before))
  assert.equal(fs.existsSync(path.join(f.root, preview.settlement_ref.path)), false)
  const result = recordMissedIssuance({ ...f.options, write: true })
  assert.equal(result.settlement.settled_at, '2026-09-04T16:00:00.000Z')
  const index = JSON.parse(fs.readFileSync(path.join(f.root, indexRel)))
  assert.equal(index.entries.length, 1)
  assert.equal(index.entries[0].issuance_ref, null)
  assert.deepEqual(index.entries[0].settlement_ref, result.settlement_ref)
  assert.doesNotThrow(() => validateResearchMainlineSettlement(result.settlement))
  assert.throws(() => recordMissedIssuance({ ...f.options, write: true }), /already has authority/)
})
test('cutoff, missing reason, non-Friday, skipped sequence and policy drift are rejected', t => {
  const f = fixture(t)
  assert.throws(() => recordMissedIssuance({ ...f.options, now: '2026-09-04T23:59:59+08:00' }), /deadline not passed/)
  assert.throws(() => recordMissedIssuance({ ...f.options, reason: ' ' }), /reason required/)
  const registry = path.join(f.root, 'episode-registry.json')
  fs.writeFileSync(registry, JSON.stringify({ episodes: { ep52: { slot_type: 'wed', air_date: '2026-09-04' } } }))
  assert.throws(() => recordMissedIssuance(f.options), /Friday required/)
  fs.writeFileSync(registry, JSON.stringify({ episodes: { ep52: { slot_type: 'fri', air_date: '2026-09-11' } } }))
  assert.throws(() => recordMissedIssuance({ ...f.options, now: '2026-09-12T00:00:00+08:00' }), /non-consecutive/)
  fs.writeFileSync(registry, JSON.stringify({ episodes: { ep52: { slot_type: 'fri', air_date: '2026-09-04' } } }))
  fs.appendFileSync(path.join(f.root, policyRel), '\n')
  assert.throws(() => recordMissedIssuance(f.options), /policy mismatch/)
})
test('existing issuance, orphan settlement, symlink, or live lock cannot be overwritten', t => {
  const f = fixture(t)
  const issuance = path.join(f.root, 'ep52/research-mainline-shadow-issuance.json')
  fs.writeFileSync(issuance, '{}')
  assert.throws(() => recordMissedIssuance(f.options), /already has authority/)
  fs.unlinkSync(issuance)
  fs.symlinkSync(path.join(f.root, policyRel), issuance)
  assert.throws(() => recordMissedIssuance(f.options), /symlink rejected/)
  fs.unlinkSync(issuance)
  fs.mkdirSync(path.join(f.root, 'data/strategy-evaluation/.process-settlement-lock'))
  assert.throws(() => recordMissedIssuance({ ...f.options, write: true }), /EEXIST/)
  assert.equal(fs.existsSync(path.join(f.root, 'ep52/research-mainline-shadow-settlement.json')), false)
})
test('concurrent index edit is preserved and an interrupted settlement is never silently overwritten', t => {
  const f = fixture(t)
  const indexPath = path.join(f.root, indexRel)
  const before = fs.readFileSync(indexPath, 'utf8')
  const originalWrite = fs.writeFileSync
  t.mock.method(fs, 'writeFileSync', (file, ...args) => {
    const result = originalWrite(file, ...args)
    if (String(file).endsWith('/ep52/research-mainline-shadow-settlement.json')) fs.appendFileSync(indexPath, '\n')
    return result
  })
  assert.throws(() => recordMissedIssuance({ ...f.options, write: true }), /stale index/)
  assert.equal(fs.readFileSync(indexPath, 'utf8'), `${before}\n`)
  assert.equal(fs.existsSync(path.join(f.root, 'data/strategy-evaluation/.process-settlement-lock')), false)
  assert.throws(() => recordMissedIssuance(f.options), /already has authority/)
})

test('v2 休市週不能被過期漏發工具自動寫成 MISSED', t => {
  const f = fixture(t)
  const realRoot = path.resolve(import.meta.dirname, '..')
  const index = withoutEp60(JSON.parse(fs.readFileSync(path.join(realRoot, indexRel))))
  const v2Path = 'data/strategy-evaluation/research-mainline-shadow-policy-v2.json'
  index.active_policy_ref = { path: v2Path, version: 'research-mainline-shadow-v2',
    sha256: createHash('sha256').update(fs.readFileSync(path.join(realRoot, v2Path))).digest('hex') }
  const realIndex = Buffer.from(JSON.stringify(index))
  const active = index.active_policy_ref
  const activePolicy = JSON.parse(fs.readFileSync(path.join(realRoot, active.path)))
  for (const rel of [active.path, activePolicy.revision.authority_ref.path]) {
    fs.copyFileSync(path.join(realRoot, rel), path.join(f.root, rel))
  }
  fs.writeFileSync(path.join(f.root, indexRel), realIndex)
  fs.mkdirSync(path.join(f.root, 'ep60'))
  fs.writeFileSync(path.join(f.root, 'episode-registry.json'), JSON.stringify({ episodes: {
    ep60: { slot_type: 'fri', air_date: '2026-10-02' },
  } }))
  const options = { ...f.options, episode: 'ep60', now: new Date('2026-10-03T00:01:00+08:00') }
  assert.throws(() => recordMissedIssuance(options), /v2 official calendar required/u)
  const calendarRel = 'ep60/research-mainline-trading-calendar-2026-10-02.json'
  fs.copyFileSync(path.join(realRoot, 'ep58/下週族群風向/twse-holiday-schedule.json'), path.join(f.root, calendarRel))
  assert.throws(() => recordMissedIssuance(options), /交裁決/u)
  assert.equal(fs.existsSync(path.join(f.root, 'ep60/research-mainline-shadow-settlement.json')), false)
  assert.ok(fs.readFileSync(path.join(f.root, indexRel)).equals(realIndex))
})

test('v3 週五休市但週四開市時仍有選股週；逾期未發可記 MISSED，不能誤判規則缺口', t => {
  const f = fixture(t)
  const realRoot = path.resolve(import.meta.dirname, '..')
  // 這裡只測日曆規則，暫存根沒有前四週原件，故不帶已登記的回顧。
  const realIndex = Buffer.from(JSON.stringify({ ...withoutEp60(JSON.parse(fs.readFileSync(path.join(realRoot, indexRel)))), reviews: [] }))
  const active = JSON.parse(realIndex).active_policy_ref
  for (const rel of [
    'data/strategy-evaluation/research-mainline-shadow-policy-v2.json',
    'data/strategy-evaluation/research-mainline-shadow-v2-amendment-authority-2026-09-25.json',
    active.path,
    'data/strategy-evaluation/research-mainline-shadow-v3-amendment-authority-2026-09-26.json',
  ]) fs.copyFileSync(path.join(realRoot, rel), path.join(f.root, rel))
  fs.writeFileSync(path.join(f.root, indexRel), realIndex)
  fs.mkdirSync(path.join(f.root, 'ep60'))
  fs.writeFileSync(path.join(f.root, 'episode-registry.json'), JSON.stringify({ episodes: {
    ep60: { slot_type: 'fri', air_date: '2026-10-02' },
  } }))
  fs.copyFileSync(path.join(realRoot, 'ep58/下週族群風向/twse-holiday-schedule.json'),
    path.join(f.root, 'ep60/research-mainline-trading-calendar-2026-10-02.json'))
  const preview = recordMissedIssuance({ ...f.options, episode: 'ep60', now: new Date('2026-10-03T00:01:00+08:00') })
  assert.equal(preview.status, 'MISSED_ISSUANCE')
  assert.equal(fs.existsSync(path.join(f.root, 'ep60/research-mainline-shadow-settlement.json')), false)
})

function consecutiveMisses(t, count, first = 52) {
  const { root, options } = fixture(t)
  const episodes = {}
  for (let i = 0; i <= count; i++) {
    const episode = 'ep' + (first + 2 * i)
    const day = new Date(Date.UTC(2026, 8, 4 + 7 * i))
    episodes[episode] = { slot_type: 'fri', air_date: day.toISOString().slice(0, 10) }
    fs.mkdirSync(path.join(root, episode), { recursive: true })
  }
  fs.writeFileSync(path.join(root, 'episode-registry.json'), JSON.stringify({ episodes }))
  for (const [i, episode] of Object.keys(episodes).entries()) {
    const now = new Date(Date.UTC(2026, 8, 5 + 7 * i))
    const job = inspectResearchMainlineJob({ podcastDir: root, episode, now })
    assert.equal(job.sequence, i + 1)
    assert.ok(!job.blockers.some(item => item.code === 'SEQUENCE_BLOCKED'))
    if (i < count) {
      const result = recordMissedIssuance({ ...options, episode, now, write: true })
      assert.equal(result.status, 'MISSED_ISSUANCE')
    }
  }
  return root
}

test('six consecutive MISSED weeks advance the next Friday without SEQUENCE_BLOCKED', t => {
  consecutiveMisses(t, 6)
})

const digest = raw => createHash('sha256').update(raw).digest('hex')
function reviewInputs(t, omit, root = consecutiveMisses(t, 4), end = 4) {
  const before = fs.readFileSync(path.join(root, indexRel))
  const index = JSON.parse(before)
  const dir = 'data/strategy-evaluation'
  const date = new Date(Date.UTC(2026, 8, 27 + 7 * (end - 4))).toISOString().slice(0, 10)
  const suffix = [end - 3, end].map(n => String(n).padStart(4, '0')).join('-') + '-' + date
  const evidence = (role, body, ext = 'md') => {
    const rel = `${dir}/reviews/research-mainline-${role}-${suffix}.${ext}`
    fs.writeFileSync(path.join(root, rel), body)
    return { path: rel, sha256: digest(body) }
  }
  fs.mkdirSync(path.join(root, dir, 'reviews'), { recursive: true })
  const range = { start_sequence: end - 3, end_sequence: end }
  const signature = { correctness: 10, coverage: 10, regression_safety: 10, decision: 'LGTM', statement: 'fixture' }
  const reviewers = { codex: signature, claude: signature }
  if (omit) delete reviewers[omit]
  const signoff = { contract_version: RESEARCH_MAINLINE_SIGNOFF_CONTRACT, strategy_id: index.strategy_id,
    range, reviewers }
  const review = {
    contract_version: RESEARCH_MAINLINE_REVIEW_CONTRACT, strategy_id: index.strategy_id,
    reviewed_at: date + 'T00:00:00+08:00', range: { ...range, settled_weekly_count: 4 },
    policy_ref: index.active_policy_ref, settlement_refs: index.entries.slice(end - 4, end).map(row => row.settlement_ref),
    review_evidence_refs: {
      codex_memo: evidence('codex', 'codex fixture'), claude_memo: evidence('claude', 'claude fixture'),
      mutual_review: evidence('mutual', 'mutual fixture'), signoff: evidence('signoff', JSON.stringify(signoff), 'json'),
    },
    metrics: { cohorts_closed_positions: 0, cohorts_closed_cash: 0, cohorts_missed_issuance: 4,
      cohorts_void_calendar: 0, cohorts_void_source: 0, stock_calls: 0, large_hits: 0, hits: 0,
      ties: 0, misses: 0, win_rate_pct: null, win_rate_basis: 'all_stock_calls_in_denominator_including_ties',
      summary: 'fixture' },
    decision: { action: 'KEEP', rationale: 'fixture', next_policy_ref: null, effective_from: null, retroactive: false },
  }
  const reviewPath = `${dir}/research-mainline-review-${suffix}.json`
  fs.writeFileSync(path.join(root, reviewPath), JSON.stringify(review))
  return { root, before, review, options: { podcastDir: root, reviewPath, indexSha256: digest(before), write: true } }
}

test('review requires both signatures and both memo SHA pins', t => {
  for (const role of ['codex', 'claude']) {
    const missing = reviewInputs(t, role)
    assert.throws(() => recordResearchMainlineReview(missing.options), /signoff.reviewers/)
    const { root, before, review, options } = reviewInputs(t)
    fs.appendFileSync(path.join(root, review.review_evidence_refs[role + '_memo'].path), 'drift')
    assert.throws(() => recordResearchMainlineReview(options), /sha256/)
    assert.deepEqual(fs.readFileSync(path.join(root, indexRel)), before)
  }
})

test('review appends once after preview and rejects an old SHA', t => {
  const { root, before, options } = reviewInputs(t)
  const file = path.join(root, indexRel)
  const row = recordResearchMainlineReview({ ...options, write: false })
  assert.deepEqual(fs.readFileSync(file), before)
  assert.deepEqual(recordResearchMainlineReview(options), row)
  const after = fs.readFileSync(file)
  assert.deepEqual(JSON.parse(after), { ...JSON.parse(before), reviews: [row] })
  assert.throws(() => recordResearchMainlineReview(options), /stale index/)
  assert.throws(() => recordResearchMainlineReview({ ...options, indexSha256: digest(after) }), /only the next/)
  assert.deepEqual(fs.readFileSync(file), after)
})

test('review preserves a concurrent index edit immediately before replacement', t => {
  const { root, before, options } = reviewInputs(t)
  const originalWrite = fs.writeFileSync
  const file = path.join(root, indexRel)
  t.mock.method(fs, 'writeFileSync', (target, ...args) => {
    originalWrite(target, ...args)
    if (target.endsWith('.tmp')) fs.appendFileSync(file, '\n')
  })
  assert.throws(() => recordResearchMainlineReview(options), /stale index/)
  assert.equal(fs.readFileSync(file, 'utf8'), before + '\n')
})

test('simulation markers in either signature or the summary are preview-only', t => {
  for (const role of ['codex', 'claude', 'summary']) {
    const { root, before, review, options } = reviewInputs(t)
    if (role === 'summary') review.metrics.summary = 'fixture SIMULATION only'
    else {
      const ref = review.review_evidence_refs.signoff
      const file = path.join(root, ref.path)
      const signoff = JSON.parse(fs.readFileSync(file))
      signoff.reviewers[role].statement = 'simulation only'
      const bytes = JSON.stringify(signoff)
      fs.writeFileSync(file, bytes)
      ref.sha256 = digest(bytes)
    }
    fs.writeFileSync(path.join(root, options.reviewPath), JSON.stringify(review))
    assert.equal(recordResearchMainlineReview({ ...options, write: false }).end_sequence, 4)
    assert.throws(() => recordResearchMainlineReview(options), /SIMULATION/)
    assert.deepEqual(fs.readFileSync(path.join(root, indexRel)), before)
    assert.equal(fs.existsSync(path.join(root, 'data/strategy-evaluation/.process-settlement-lock')), false)
  }
})

test('review refuses an existing process lock without replacing the index or stealing the lock', t => {
  const { root, before, options } = reviewInputs(t)
  const lock = path.join(root, 'data/strategy-evaluation/.process-settlement-lock')
  fs.mkdirSync(lock)
  assert.throws(() => recordResearchMainlineReview(options), error =>
    error.message.includes(`EEXIST: ${lock}`) && error.message.includes('人工確認'))
  assert.ok(fs.statSync(lock).isDirectory())
  assert.deepEqual(fs.readFileSync(path.join(root, indexRel)), before)
})

test('failed review releases its lock and preserves the index', t => {
  const { root, before, options } = reviewInputs(t)
  t.mock.method(fs, 'renameSync', () => { throw Error('index rename failed') })
  assert.throws(() => recordResearchMainlineReview(options), /index rename failed/)
  assert.equal(fs.existsSync(path.join(root, 'data/strategy-evaluation/.process-settlement-lock')), false)
  assert.deepEqual(fs.readFileSync(path.join(root, indexRel)), before)
})

test('failure to remove the lock does not hide an earlier write error', t => {
  const { root, before, options } = reviewInputs(t)
  t.mock.method(fs, 'renameSync', () => { throw Error('index rename failed') })
  const release = t.mock.method(fs, 'rmdirSync', () => { throw Error('lock removal failed') })
  try { assert.throws(() => recordResearchMainlineReview(options), /index rename failed/) }
  finally { release.mock.restore() }
  assert.deepEqual(fs.readFileSync(path.join(root, indexRel)), before)
})

test('review rejects wrong paths, ranges and future timestamps without index mutation', t => {
  const { root, before, review, options } = reviewInputs(t)
  const check = (changes, pattern) => {
    assert.throws(() => recordResearchMainlineReview({ ...options, ...changes }), pattern)
    assert.deepEqual(fs.readFileSync(path.join(root, indexRel)), before)
  }
  check({ reviewPath: '../review.json' }, /podcast-relative/)
  const update = (edit, pattern) => {
    const changed = structuredClone(review)
    edit(changed)
    fs.writeFileSync(path.join(root, options.reviewPath), JSON.stringify(changed))
    check({}, pattern)
  }
  update(r => { r.reviewed_at = '2099-01-01T00:00:00+08:00' }, /future review/)
  update(r => { r.range.end_sequence = 8 }, /4 個連續|four-week/)
  update(r => { Object.assign(r.range, { start_sequence: 5, end_sequence: 8 }) }, /only the next/)
  update(r => {
    const memo = r.review_evidence_refs.codex_memo
    memo.path = memo.path.replace('0001-0004', '0005-0008')
  }, /evidence range mismatch/)
})

// 用合成的前 16 週與四份回顧跑真 writer、checker 及結算。只有模型輸出與外部日曆請求用替身。
async function appWeek(t, first = 52) {
  t.mock.method(Date, 'now', () => Date.parse('2026-12-25T09:00Z'))
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'app-week-'))
  t.after(() => fs.rmSync(repo, { recursive: true, force: true }))
  const podcastDir = path.join(repo, 'podcast')
  fs.renameSync(consecutiveMisses(t, 16, first), podcastDir)
  const file = rel => path.join(podcastDir, rel)
  const read = rel => JSON.parse(fs.readFileSync(file(rel)))
  const put = (rel, value) => fs.writeFileSync(file(rel), JSON.stringify(value))
  const real = path.resolve(import.meta.dirname, '..')
  const index = read(indexRel)
  index.active_policy_ref = JSON.parse(fs.readFileSync(path.join(real, indexRel))).active_policy_ref
  for (const name of fs.readdirSync(path.join(real, 'data/strategy-evaluation'))) {
    if (/^research-mainline-shadow-(policy-v[23]|v[23]-amendment-authority-.*)\.json$/u.test(name)) {
      const rel = 'data/strategy-evaluation/' + name
      fs.copyFileSync(path.join(real, rel), file(rel))
    }
  }
  for (const end of [4, 8, 12, 16]) {
    put(indexRel, { ...index, entries: index.entries.slice(0, end), reviews: read(indexRel).reviews })
    const { options } = reviewInputs(t, null, podcastDir, end)
    recordResearchMainlineReview(options)
  }
  const registry = read('episode-registry.json')
  const episode = 'ep' + (first + 32)
  registry.active_episode = episode
  registry.episodes[episode].episode = first + 32
  registry.episodes['ep' + (first + 34)] = { episode: first + 34, air_date: '2027-01-01', slot_type: 'fri' }
  put('episode-registry.json', registry)
  put('../.podcast-local.json', { recordingNotionWriter: 'claude-app' })
  const result = await prepareResearchMainlineCalendar({ podcastDir, write: true, now: new Date('2026-12-24T11:00Z'),
    request: async url => url.includes('openapi.') ? new Response(fs.readFileSync(
      path.join(import.meta.dirname, 'fixtures/twse-holiday-schedule/openapi-2027.json')),
      { headers: { 'content-type': 'application/json' } }) : new Response(null, { status: 503 }) })
  assert.equal(result.status, 'WRITTEN', result.error)
  return { podcastDir, read, file, put, episode, now: new Date('2026-12-25T09:00Z') }
}

function simulatedDecision({ file, put, episode, day = '2026-12-25' }, stock = false) {
  const offset = days => new Date(Date.parse(day) + days * 86400000).toISOString().slice(0, 10)
  const paths = jobPaths(episode, day)
  const identity = { episode, selection_date: day, evidence_as_of: day, strategy_id: 'research-mainline-shadow-v1' }
  const candidates = ['TWSE', 'TPEx'].map((market, i) => ({
    stock_id: stock ? String(i + 1).repeat(4) : '000' + i, market, name: 'fixture', origins: ['MOPS_WINDOW'], event_dates: [],
    supply_chain_role: 'fixture', disposition: 'DEEP_DIVE', reason: 'fixture',
  }))
  put(paths.universe, { ...identity, contract_version: 'research-mainline-candidate-universe-v1',
    discovery_window: { start_date: offset(3), end_date: offset(7) },
    coverage: { channels: ['MOPS_WINDOW', 'SUPPLY_CHAIN_PEERS'], markets: ['TWSE', 'TPEx'],
      full_market_exhaustiveness_claimed: false, statement: 'fixture' },
    candidates, deep_dive_stock_ids: candidates.map(row => row.stock_id) })
  const thesis = `${episode}/research-mainline-thesis-${day}.md`
  put(thesis, 'SIMULATION')
  const pin = (role, rel) => ({ role, path: rel, sha256: digest(fs.readFileSync(file(rel))) })
  const refs = [pin('MAINLINE', thesis), pin('UNIVERSE', paths.universe)]
  if (stock) for (const role of ['CATALYST', 'PEER', 'MARKET']) {
    const rel = episode + '/research-mainline-' + role + '.json'
    put(rel, { role, simulation: 'SIMULATION' })
    refs.push(pin(role, rel))
  }
  put(paths.proposal, { ...identity, contract_version: 'research-mainline-decision-proposal-v0',
    calls: stock ? [simulationCall(candidates)] : [{ kind: 'CASH', reason: 'SIMULATION', reentry_checkpoint: 'fixture' }],
    source_refs: refs })
  return async ({ stage }) => {
    if (stage.endsWith('_memo')) put(paths[stage], 'SIMULATION ' + stage)
    else {
      const role = stage.split('_')[0]
      fs.appendFileSync(file(paths.mutual), `SIMULATION\nMAINLINE_DECISION_SHA256[${role}]: ${digest(fs.readFileSync(file(paths.proposal)))}\n`)
    }
    return { code: 0 }
  }
}

for (const routeFirst of [true, false]) {
  test(`JP-59 EP84 app 週先${routeFirst ? '宣告' : '發行'}，週四收盤結算，圖卡帳不動`, async t => {
    const f = await appWeek(t)
    if (routeFirst) declareFridayReleaseRoute(f)
    assert.equal(inspectResearchMainlinePreflight(f).status, 'ISSUANCE_REQUIRED')
    assert.deepEqual(inspectResearchMainlineJob(f).warnings, [])
    const job = await runResearchMainlineJob({ ...f, workspaceRoot: f.podcastDir, modelRunner: simulatedDecision(f) })
    assert.equal(job.status, 'ISSUED', job.next_action)
    assert.deepEqual(job.warnings, [])
    if (!routeFirst) declareFridayReleaseRoute(f)
    assert.equal(readFridayReleaseRoute(f).route, 'app-owner-ruled')
    assert.equal(inspectResearchMainlinePreflight(f).status, 'ISSUED_VERIFIED')
    const now = new Date('2026-12-31T06:00Z')
    fs.mkdirSync(f.file('ep86'))
    const options = { podcastDir: f.podcastDir, revealEpisode: 'ep86', now }
    assert.throws(() => settleResearchMainline(options), /research-mainline\/definition-lock/)
    await prepareMainlineEvidence({ ...options, fetcher: () => assert.fail('CASH 不得抓行情') })
    assert.deepEqual(fs.readdirSync(f.file('ep86/research-mainline')), ['definition-lock.json'])
    f.put('ep86/definition-lock.json', { episode: 'EP86', scoring_population: { source_episode: 'EP84' } })
    // 即使圖卡原件損壞，主線仍須驗到結算，且不能改寫圖卡。
    const card = 'ep84/published-calls.json'
    if (routeFirst) fs.writeFileSync(f.file(card), '{')
    const steps = []
    let output = ''
    const stream = { write: line => { output += line } }
    const check = args => checkStrategy(args, { podcastDir: f.podcastDir, stdout: stream, stderr: stream })
    // 首輪錄音在週排程之前已備料，已結算的 CASH 週不可重算。
    if (routeFirst) {
      assert.equal(settleResearchMainline({ ...options, write: true }).settlement.status, 'CLOSED_CASH')
      assert.equal(check(['--weekly-reveal', 'ep86']), 0)
    }
    const result = runWeekly({ podcastDir: f.podcastDir, now, updateLedger: () => {}, run(podcastDir, script, ...args) {
      steps.push(script)
      if (script === 'settle-research-mainline.mjs' && !args.includes('--prepare')) settleResearchMainline({ podcastDir, revealEpisode: args[0], now, write: true })
      if (script === 'check-research-mainline-strategy.mjs' && check(args)) throw Error(output)
    } })
    assert.equal(result.status, 'COMMAND_COMPLETED', output)
    assert.match(output, /source=ep84 settlement=CLOSED_CASH/)
    if (routeFirst) assert.ok(!steps.includes('settle-research-mainline.mjs'))
    else assert.deepEqual(steps.slice(0, 2), ['settle-research-mainline.mjs', 'check-research-mainline-strategy.mjs'])
    assert.ok(steps.includes('run-research-mainline-writer-picks.mjs'))
    assert.equal(check(['--reveal', 'ep86']), 1, '錄音入口仍驗圖卡')
    const settlement = f.read('ep84/research-mainline-shadow-settlement.json')
    assert.equal(settlement.status, 'CLOSED_CASH')
    assert.equal(settlement.window.exit_date, '2026-12-31')
    assert.equal(inspectResearchMainlinePreflight(f).status, 'ISSUED_VERIFIED')
    assert.equal(await prepareMainlineEvidence(options), 'EXISTING')
    const lock = f.file('ep86/research-mainline/definition-lock.json')
    fs.renameSync(lock, lock + '.hold')
    await assert.rejects(prepareMainlineEvidence(options), /缺主線鎖/)
    assert.equal(check(['--weekly-reveal', 'ep86']), 1)
    fs.renameSync(lock + '.hold', lock)
    if (routeFirst) assert.equal(fs.readFileSync(f.file(card), 'utf8'), '{')
    assert.deepEqual(fs.readdirSync(f.file('ep84')).filter(name => !name.startsWith('research-mainline-')).sort(),
      routeFirst ? ['friday-release-route.json', 'published-calls.json'] : ['friday-release-route.json'])
    fs.appendFileSync(f.file('ep84/research-mainline-shadow-settlement.json'), ' ')
    assert.equal(check(['--weekly-reveal', 'ep86']), 1, '主線結算 SHA 漂移必須拒絕')
    assert.deepEqual(fs.readdirSync(f.file('ep86')).sort(), ['definition-lock.json', 'research-mainline'])
  })
}

test('JP-59 EP84 app 週過期，截止檢查只登記一次 MISSED', async t => {
  const f = await appWeek(t)
  const route = declareFridayReleaseRoute(f)
  f.now = new Date('2026-12-25T16:01Z')
  Date.now.mock.mockImplementation(() => f.now.getTime())
  const result = await reconcileResearchMainlineDeadline(f)
  assert.equal(result.settlement_status, 'MISSED_ISSUANCE', result.error)
  assert.equal(result.auto_recorded, true)
  assert.equal((await reconcileResearchMainlineDeadline(f)).status, 'TERMINAL_VERIFIED')
  assert.deepEqual(readFridayReleaseRoute(f), route)
  assert.equal(f.read(indexRel).entries.length, 17)
})

test('JP-59 切換 active 後仍點名漏掉的 app 週，不能跳過 EP84', async t => {
  const f = await appWeek(t)
  declareFridayReleaseRoute(f)
  const registry = f.read('episode-registry.json')
  registry.active_episode = 'ep85'
  registry.episodes.ep85 = { episode: 85, air_date: '2026-12-30', slot_type: 'wed' }
  f.put('episode-registry.json', registry)
  const result = inspectResearchMainlinePreflight({ podcastDir: f.podcastDir, now: new Date('2026-12-29T11:00Z') })
  assert.equal(result.status, 'INPUT_BLOCKED')
  assert.equal(result.episode, 'ep84')
  assert.match(result.error, /逾期/)
})

function simulationCall([candidate, peer]) {
  return {
    kind: 'STOCK', stock_id: candidate.stock_id, market: candidate.market, name: candidate.name,
    editorial_label: 'AMBUSH', prior_week_return_pct: 1, price_lane: 'QUIET',
    supply_chain_role: 'SIMULATION', expectation_gap: 'SIMULATION',
    nomination_provenance: { source: 'RESEARCH_MAINLINE', basis: ['supply_chain_role',
      'expectation_gap', 'fundamental_comparison', 'next_week_catalyst', 'peer_comparison'],
    chips_nomination_authority: false, legacy_strategy_nomination_authority: false },
    fundamental_comparison: { period: '2026-H1', prior_period: '2025-H1', revenue_yoy_pct: 1,
      gross_margin_change_pp: 1, operating_income_yoy_pct: 1, operating_margin_change_pp: 1, evidence: 'SIMULATION' },
    next_week_catalyst: '2026-12-30(Wed) SIMULATION',
    peer_comparison: [{ stock_id: peer.stock_id, name: peer.name, why_candidate_is_better: 'SIMULATION' }],
    cash_comparison: 'SIMULATION', chip_risk: { role: 'risk_only', nomination_authority: false,
      verdict: 'WATCH', evidence: 'SIMULATION' }, checkpoint: 'SIMULATION', invalidation: 'SIMULATION',
  }
}

// Offline only. Exercise the ordinary producer, including holiday probes and raw replay.
function simulationFetcher({ file }) {
  const other = '2'.repeat(4)
  fs.mkdirSync(file('data/raw'), { recursive: true })
  return async (url, key, options) => {
    assert.equal(options.forceRefresh, true)
    const date = new URL(url).searchParams.get('date')?.replaceAll('/', '')
    const closed = date === '20261225'
    const base = { stat: 'OK', strDate: '20251231', endDate: '20261231', fields: ['恢復買賣日期', '股票代號'], data: [] }
    let json
    if (key.includes('benchmark')) json = { date, stat: 'OK', tables: [{ title: '報酬指數(臺灣證券交易所)',
      fields: ['報酬指數', '收盤指數'], data: [['發行量加權股價報酬指數', '100']] }] }
    else if (key.includes('twse_actions')) json = { ...base, strDate: '20261224',
      fields: ['資料日期', '股票代號', '權值+息值', '權/息', '詳細資料'] }
    else if (key.includes('exright')) json = [{ SecuritiesCompanyCode: other, ExRrightsExDividendDate: '1150102', CashDividend: '0', StockDividendRatio: '0', SubscriptionRatioToNewSharesIssued: '0', SubscriptionPricePerShare: '0' }]
    else if (key.includes('twseReduction')) json = { ...base, title: '上市公司減資恢復買賣參考價格' }
    else if (key.includes('twsePar')) json = { ...base, title: '上市公司變更股票面額恢復買賣參考價格',
      params: { action: 'TWTB8U', startDate: base.strDate, endDate: base.endDate, response: 'json' } }
    else if (key.includes('tpexSuspension')) {
      const data = date === '2026' ? [[1, '上櫃股票', other, 'fixture', '115/01/01', '8:00', '-', '-']] : []
      json = { date, stat: 'ok', tables: [{ date, totalCount: data.length, fields: ['編號', '有價證券類別', '有價證券代號', '有價證券名稱', '暫停交易日期', '暫停交易時間', '恢復交易日期', '恢復交易時間'], data }] }
    }
    else if (key.includes('twse_')) json = closed ? { date, stat: '很抱歉，沒有符合條件的資料!' }
      : { date, stat: 'OK', tables: [{ title: '每日收盤行情', fields: ['證券代號', '證券名稱', '開盤價', '收盤價'],
        data: [['1'.repeat(4), 'fixture', date === '20261228' ? '100' : '90', date === '20261231' ? '105' : '95']] }] }
    else if (key.includes('tpex_')) json = { date, stat: 'ok', tables: [{ title: '上櫃股票行情',
      fields: ['代號', '名稱', '開盤', '收盤'], data: closed ? [] : [[other, 'fixture', '50', '55']] }] }
    else assert.fail(key)
    const raw = JSON.stringify(json)
    const raw_sha256 = digest(raw)
    const target = file('data/raw/' + raw_sha256 + '.json')
    if (!fs.existsSync(target)) fs.writeFileSync(target, raw, { flag: 'wx' })
    return { json, raw_sha256 }
  }
}

test('JP-60 EP84 名單外股票獨立結算、缺件阻擋、原件與舊帳重驗', async t => {
  const f = await appWeek(t)
  const job = await runResearchMainlineJob({ ...f, workspaceRoot: f.podcastDir, modelRunner: simulatedDecision(f, true) })
  assert.equal(job.status, 'ISSUED', job.next_action)
  const options = { podcastDir: f.podcastDir, revealEpisode: 'ep86', now: new Date('2026-12-31T06:00Z'),
    fetcher: simulationFetcher(f), write: true }
  const before = f.read(indexRel)
  const dir = 'ep86/research-mainline/'
  const card = 'ep86/definition-lock.json'
  fs.mkdirSync(f.file('ep86'))
  f.put(card, { episode: 'EP86', scoring_population: { source_episode: 'EP84', codes: ['2'.repeat(4)] } })
  const cardBytes = fs.readFileSync(f.file(card))
  await assert.rejects(prepareMainlineEvidence({ ...options, now: '2026-12-31T05:59Z' }), /14:00/)
  assert.throws(() => settleResearchMainline(options), /research-mainline\/definition-lock/)
  const commands = []
  const blocked = runWeekly({ ...options, updateLedger: () => {}, run: (_, ...command) => commands.push(command) })
  assert.deepEqual(commands, [['settle-research-mainline.mjs', 'ep86', '--prepare', '--write']])
  assert.equal(blocked.status, 'BLOCKED')
  assert.match(blocked.reason, /definition-lock.json/)
  // 錄音先開始，抓價期間週排程先完成發布。兩條路徑均須回讀同一組原件。
  let release
  const wait = new Promise(resolve => { release = resolve })
  const recording = prepareMainlineEvidence({ ...options, fetcher: async (...args) => {
    await wait
    return options.fetcher(...args)
  } })
  assert.equal(await prepareMainlineEvidence(options), 'CREATED')
  release()
  assert.equal(await recording, 'EXISTING')
  const lock = f.read(dir + 'definition-lock.json')
  assert.equal(lock.price_window.start_expected, '2026-12-24')
  assert.deepEqual(lock.mainline_issuance_ref, before.entries.at(-1).issuance_ref)
  for (const name of ['definition-lock.json', 'reveal-scan-contract.json', 'reveal-daily.json']) {
    const file = f.file(dir + name)
    fs.renameSync(file, file + '.hold')
    await assert.rejects(prepareMainlineEvidence(options), error => error.message.includes(dir + name))
    assert.throws(() => settleResearchMainline(options), error => error.message.includes(dir + name))
    const blocked = runWeekly({ ...options, updateLedger: () => {}, run: () => assert.fail('缺件不得繼續') })
    assert.ok(blocked.reason.endsWith(name))
    fs.renameSync(file + '.hold', file)
  }
  f.put(dir + 'definition-lock.json', { ...lock, mainline_issuance_ref: null })
  assert.throws(() => settleResearchMainline(options), /definition-lock/)
  fs.writeFileSync(f.file(dir + 'definition-lock.json'), JSON.stringify(lock, null, 2) + '\n')
  assert.deepEqual(f.read(indexRel), before)
  const result = settleResearchMainline(options)
  assert.equal(result.settlement.status, 'CLOSED_POSITIONS')
  assert.equal(result.settlement.price_evidence_ref.path, dir + 'reveal-daily.json')
  assert.equal(result.settlement.window.entry_date, '2026-12-28')
  assert.equal(result.settlement.window.exit_date, '2026-12-31')
  assert.equal(result.settlement.results[0].entry_price, 100)
  assert.equal(result.settlement.results[0].exit_price, 105)
  assert.deepEqual(fs.readFileSync(f.file(card)), cardBytes)
  assert.deepEqual(f.read(indexRel).entries.slice(0, -1), before.entries.slice(0, -1))
  assert.equal(settleResearchMainline(options).skip_reason, 'ALREADY_SETTLED')
  const later = []
  assert.equal(runWeekly({ ...options, updateLedger: () => {}, run: (_, script) => later.push(script) }).status, 'COMMAND_COMPLETED')
  assert.ok(!later.includes('settle-research-mainline.mjs'))
  assert.equal(checkStrategy(['--weekly-reveal', 'ep86'], options), 0)
  assert.ok(deriveResearchMainlineRawManifest(f.podcastDir).raw.length > 0)
  const daily = f.read(dir + 'reveal-daily.json')
  const hash = daily.official_source_sha256['2026-12-28'].twse
  fs.appendFileSync(f.file('data/raw/' + hash + '.json'), ' ')
  assert.throws(() => settleResearchMainline(options), /SHA/)
})

test('JP-60 主線發行與開獎都須唯一週五', () => {
  const ep84 = { episode: 84, slot_type: 'fri', air_date: '2026-12-25' }
  const ep86 = { episode: 86, slot_type: 'fri', air_date: '2027-01-01' }
  assert.equal(independentSourceForReveal({ ep84, ep86 }, 'ep86'), 'ep84')
  assert.throws(() => independentSourceForReveal({ ep86 }, 'ep86'), /唯一週五/)
  for (const row of [ep84, ep86]) {
    const ep85 = { ...row, episode: 85 }
    for (const episodes of [{ ep85, ep84, ep86 }, { ep84, ep86, ep85 }]) {
      assert.throws(() => independentSourceForReveal(episodes, 'ep86'), /唯一週五/)
    }
  }
})

test('JP-60 錄音遇已登記漏發週不建鎖，未登記或結算遭改仍擋', async t => {
  const f = await appWeek(t)
  declareFridayReleaseRoute(f)
  const options = { podcastDir: f.podcastDir, revealEpisode: 'ep86', now: new Date('2027-01-01T08:00Z'), write: true }
  await assert.rejects(prepareMainlineEvidence(options), /frozen issuance/)
  assert.throws(() => settleResearchMainline(options), /frozen issuance/)
  f.now = new Date('2026-12-25T16:01Z')
  Date.now.mock.mockImplementation(() => f.now.getTime())
  assert.equal((await reconcileResearchMainlineDeadline(f)).settlement_status, 'MISSED_ISSUANCE')
  const before = f.read(indexRel)
  const ref = before.entries.at(-1).settlement_ref
  const original = fs.readFileSync(f.file(ref.path))
  assert.equal(await prepareMainlineEvidence(options), 'ALREADY_SETTLED')
  assert.equal(settleResearchMainline(options).skip_reason, 'ALREADY_SETTLED')
  assert.equal(checkStrategy(['ep84'], options), 0)
  assert.equal(checkStrategy(['--weekly-reveal', 'ep86'], options), 0)
  assert.equal(fs.existsSync(f.file('ep86/research-mainline')), false)
  assert.deepEqual(f.read(indexRel), before)
  assert.deepEqual(fs.readFileSync(f.file(ref.path)), original)
  fs.appendFileSync(f.file(ref.path), ' ')
  await assert.rejects(prepareMainlineEvidence(options), /SHA/)
  assert.throws(() => settleResearchMainline(options), /SHA/)
  for (const change of [{ status: 'VOID_SOURCE' }, { settled_at: '2026-12-25T12:00:00+08:00' }]) {
    f.put(ref.path, { ...JSON.parse(original), ...change })
    ref.sha256 = digest(fs.readFileSync(f.file(ref.path)))
    f.put(indexRel, before)
    await assert.rejects(prepareMainlineEvidence(options), /不得作為發行替代|截止後/)
    assert.throws(() => settleResearchMainline(options), /不得作為發行替代|截止後/)
  }
  f.put(ref.path, { ...JSON.parse(original), episode: 'ep82' })
  ref.sha256 = digest(fs.readFileSync(f.file(ref.path)))
  f.put(indexRel, before)
  await assert.rejects(prepareMainlineEvidence(options), /不一致/)
  assert.throws(() => settleResearchMainline(options), /不一致/)
})

test('JP-68 原帳本與空的更正清單都能驗證，讀取不遷移', async t => {
  const { validateResearchMainlineIndex } = await import('./lib/research-mainline-strategy.mjs')
  const { root } = fixture(t)
  const index = JSON.parse(fs.readFileSync(path.join(root, indexRel)))
  assert.equal(Object.hasOwn(validateResearchMainlineIndex(index), 'owner_corrections'), false)
  assert.deepEqual(validateResearchMainlineIndex({ ...index, owner_corrections: [] }).owner_corrections, [])
})

async function correctionFixture(t) {
  const f = await appWeek(t, 900)
  const { read, file, put, podcastDir } = f
  const index = read(indexRel)
  const { episode, sequence, selection_date: day } = index.entries.at(-1)
  const paths = jobPaths(episode, day)
  const identity = { episode, selection_date: day, evidence_as_of: day, strategy_id: index.strategy_id }
  const candidates = ['TWSE', 'TPEx'].map((market, i) => ({
    stock_id: '000' + i, market, name: 'fixture', origins: ['MOPS_WINDOW'], event_dates: [],
    supply_chain_role: 'fixture', disposition: 'DEEP_DIVE', reason: 'fixture',
  }))
  put(paths.universe, { ...identity, contract_version: 'research-mainline-candidate-universe-v1',
    discovery_window: { start_date: '2026-12-21', end_date: '2026-12-25' },
    coverage: { channels: ['MOPS_WINDOW', 'SUPPLY_CHAIN_PEERS'], markets: ['TWSE', 'TPEx'],
      full_market_exhaustiveness_claimed: false, statement: 'fixture' },
    candidates, deep_dive_stock_ids: candidates.map(row => row.stock_id) })
  fs.copyFileSync(path.join(import.meta.dirname, 'fixtures/twse-holiday-schedule/year-2026.json'), file(paths.calendar))
  const source_refs = Object.entries({ MAINLINE: episode + '/fixture.md', UNIVERSE: paths.universe,
    CALENDAR: paths.calendar, CODEX_MEMO: paths.codex_memo, CLAUDE_MEMO: paths.claude_memo,
    MUTUAL_REVIEW: paths.mutual }).map(([role, rel]) => {
    if (rel.endsWith('.md')) put(rel, 'fixture ' + role)
    return { role, path: rel, sha256: digest(fs.readFileSync(file(rel))) }
  })
  put('input.json', { ...identity, contract_version: 'research-mainline-shadow-issuance-v3',
    sequence, cohort_kind: 'WEEKLY', status: 'FROZEN', issued_at: day + 'T19:00:00+08:00',
    policy_ref: index.active_policy_ref, source_refs,
    execution: { entry_date: '2026-12-21', entry_timing: 'FIRST_TRADING_DAY_OPEN',
      exit_date: '2026-12-24', skipped_closed_dates: ['2026-12-25'], friday_close_entry_allowed: false },
    calls: [{ kind: 'CASH', reason: 'fixture', reentry_checkpoint: 'fixture' }] })
  put('ruling.json', { issuance_produced_at: '2026-12-20T01:00:00Z', issued_at_simulated: true,
    ruling: { date: '2026-12-21', source_type: 'OWNER_OPTION_RULING_RELAYED',
      owner_words_verbatim: false, summary: 'fixture', relay_evidence: 'fixture relay' } })
  const args = ['--episode', episode, '--status', 'CLOSED_CASH', '--issuance', file('input.json'),
    '--ruling-file', file('ruling.json')]
  const run = (...flags) => recordMainlineCorrection([...args, ...flags], podcastDir)
  return { ...f, index, source: episode, run }
}

test('JP-68 第 16 週改判保留已簽四週與舊結算，第 17 週 inspect 和 --check 放行', async t => {
  const { podcastDir, file, read, put, index, source, episode, run, now } = await correctionFixture(t)
  const pinned = () => [index.entries.at(-1).settlement_ref, index.reviews.at(-1).review_ref]
    .map(ref => digest(fs.readFileSync(file(ref.path))))
  const before = pinned()
  const raw = fs.readFileSync(file(indexRel))
  assert.throws(() => run(), /dry-run/)
  assert.throws(() => run('--write', '--dry-run'), /dry-run/)
  const preview = run('--dry-run')
  t.diagnostic('CLI --dry-run ' + JSON.stringify(preview))
  assert.deepEqual(fs.readFileSync(file(indexRel)), raw)
  assert.ok(!fs.existsSync(file(preview.issuance_ref.path)))
  const lock = file('data/strategy-evaluation/.process-settlement-lock')
  fs.mkdirSync(lock)
  assert.throws(() => run('--write'), /EEXIST/)
  assert.ok(!fs.existsSync(file(preview.issuance_ref.path)))
  fs.rmdirSync(lock)
  const row = run('--write')
  assert.deepEqual(row, preview)
  assert.deepEqual(read(indexRel), { ...index, owner_corrections: [row] })
  assert.deepEqual(pinned(), before)
  t.diagnostic('原結算與已簽回顧 SHA before=' + before.join(' ') + ' after=' + pinned().join(' '))
  const result = checkResearchMainlineStrategyState(podcastDir, source)
  assert.equal(result.target_terminal_status, 'CLOSED_CASH')
  let output = ''
  const stream = { write: text => { output += text } }
  assert.equal(checkStrategy([source], { podcastDir, stdout: stream, stderr: stream }), 0)
  assert.match(output, /owner_correction=CLOSED_CASH[\s\S]*簽署時=.*更正後=/)
  const [{ signed, corrected }] = result.review_comparisons
  assert.deepEqual(corrected, { ...signed, cohorts_closed_cash: 1, cohorts_missed_issuance: 3 })
  assert.equal(signed.cohorts_missed_issuance, 4)
  t.diagnostic(JSON.stringify(result.review_comparisons))
  put(episode + '/definition-lock.json', { episode: episode.toUpperCase(), scoring_population: { source_episode: source } })
  const settled = settleResearchMainline({ podcastDir, revealEpisode: episode, write: true })
  assert.equal(settled.written, false)
  assert.deepEqual(settled.settlement_ref, row.settlement_ref)
  assert.equal(settled.settlement.status, 'CLOSED_CASH')
  const steps = []
  assert.equal(runWeekly({ podcastDir, now, updateLedger: () => {}, run: (_, step) => steps.push(step) }).status, 'COMMAND_COMPLETED')
  assert.ok(!steps.includes('settle-research-mainline.mjs'))
  const inspect = inspectResearchMainlineJob({ podcastDir, episode, now })
  assert.equal(inspect.sequence, 17)
  assert.equal(inspect.status, 'READY', JSON.stringify(inspect.blockers))
  assert.deepEqual(inspect.blockers, [])
  t.diagnostic('inspect ' + JSON.stringify({ sequence: inspect.sequence, status: inspect.status, blockers: inspect.blockers }))
  const oldRoot = process.env.PODCAST_WORKSPACE_ROOT
  process.env.PODCAST_WORKSPACE_ROOT = podcastDir
  try {
    const { main } = await import('./run-research-mainline-job.mjs')
    const check = await main(['--check', '--episode', episode, '--now', now.toISOString()], { podcastDir })
    assert.equal(check.code, 0)
    assert.equal(check.result.status, 'READY')
    assert.equal(check.result.sequence, 17)
    assert.deepEqual(check.result.blockers, [])
    t.diagnostic('--check ' + JSON.stringify({ code: check.code, sequence: check.result.sequence,
      status: check.result.status, blockers: check.result.blockers }))
  } finally {
    if (oldRoot === undefined) delete process.env.PODCAST_WORKSPACE_ROOT
    else process.env.PODCAST_WORKSPACE_ROOT = oldRoot
  }
})

test('JP-68 逐筆接續現行結算，拒絕時間倒退、錯誤歸屬、竄改或移除清單', async t => {
  const { validateResearchMainlineIndex } = await import('./lib/research-mainline-strategy.mjs')
  const { podcastDir, source, episode, file, read, put, run, index } = await correctionFixture(t)
  const authority = read('ruling.json')
  put('ruling.json', { ...authority, issued_at_simulated: false })
  assert.throws(() => run('--write'), /issued_at_simulated/)
  put('ruling.json', { ...authority, ruling: { ...authority.ruling, owner_words_verbatim: true } })
  assert.throws(() => run('--write'), /owner_words_verbatim/)
  put('ruling.json', authority)
  const issuance = read('input.json')
  put('input.json', { ...issuance, calls: [{ kind: 'STOCK' }] })
  assert.throws(() => run('--write'), /CASH/)
  put('input.json', issuance)
  assert.deepEqual(read(indexRel), index)
  const first = run('--write')
  assert.throws(() => run('--write'), /時間倒退/)
  Date.now.mock.mockImplementation(() => Date.parse('2026-12-26T01:00Z'))
  put('ruling.json', { ...authority, ruling: { ...authority.ruling, date: '2026-12-26',
    source_type: 'OWNER_DIRECT_VERBATIM', owner_words_verbatim: true } })
  const second = run('--write')
  const both = read(indexRel)
  assert.deepEqual(both.owner_corrections, [first, second])
  assert.deepEqual(second.replaces_settlement_ref, first.settlement_ref)
  assert.notEqual(second.issuance_ref.path, first.issuance_ref.path)
  put(episode + '/definition-lock.json', { episode: episode.toUpperCase(), scoring_population: { source_episode: source } })
  assert.deepEqual(settleResearchMainline({ podcastDir, revealEpisode: episode }).settlement_ref, second.settlement_ref)
  const verify = () => checkResearchMainlineStrategyState(podcastDir, source)
  assert.equal(verify().review_comparisons[0].corrected.cohorts_closed_cash, 1)
  for (const field of ['path', 'sha256']) {
    const invalid = structuredClone(both)
    invalid.owner_corrections[1].replaces_settlement_ref[field] = first.replaces_settlement_ref[field]
    assert.throws(() => validateResearchMainlineIndex(invalid), /replaces_settlement_ref/)
  }
  const earlier = structuredClone(both)
  earlier.owner_corrections[1].issuance_produced_at = '2026-12-19T23:00:00Z'
  assert.throws(() => validateResearchMainlineIndex(earlier), /時間倒退/)
  const edited = structuredClone(both)
  edited.owner_corrections[0].ruling.summary = 'modified'
  for (const invalid of [index, { ...index, owner_corrections: [first] }, edited]) {
    assert.throws(() => validateResearchMainlineIndex(invalid, { previous: both }), /只能追加/)
    put(indexRel, invalid)
    assert.throws(verify, /收據/)
    assert.throws(() => run('--write'), /收據|時間倒退/)
    assert.equal(runWeekly({ podcastDir, updateLedger: () => {}, run: () => assert.fail('不可啟動排程') }).status, 'BLOCKED')
  }
  put(indexRel, both)
  fs.appendFileSync(file(first.issuance_ref.path), ' ')
  assert.throws(verify, /SHA/)
})

test('JP-68 更正後新簽的回顧必須釘住有效結算，再改判也保留該次簽署', async t => {
  const { podcastDir, read, put, index, run, source, episode, now } = await correctionFixture(t)
  index.reviews.pop()
  put(indexRel, index)
  const first = run('--write')
  const nextWeek = () => inspectResearchMainlineJob({ podcastDir, episode, now })
  const pending = nextWeek()
  assert.equal(pending.status, 'READY')
  assert.deepEqual(pending.warnings, [{ code: 'FOUR_WEEK_REVIEW_OVERDUE', range: '13–16', reason: 'UNSIGNED' }])
  Date.now.mock.mockImplementation(() => Date.parse('2026-12-27T03:00Z'))
  const { options, review } = reviewInputs(t, null, podcastDir, 16)
  assert.throws(() => recordResearchMainlineReview(options), /現行更正/)
  review.reviewed_at = '2026-12-26T01:00:00Z'
  review.settlement_refs[3] = first.settlement_ref
  review.metrics.cohorts_missed_issuance = 3
  review.metrics.cohorts_closed_cash = 1
  put(options.reviewPath, review)
  const registered = recordResearchMainlineReview(options)
  assert.equal(registered.review_comparisons[0].signed.cohorts_closed_cash, 1)
  assert.deepEqual(nextWeek().warnings, [])
  run('--write')
  assert.deepEqual(read(indexRel).reviews.at(-1).review_ref, registered.review_ref)
  assert.equal(checkResearchMainlineStrategyState(podcastDir, source).target_terminal_status, 'CLOSED_CASH')
})

test('JP-68 有股票及平手時，漏發改空手不改四週勝率和分母', async t => {
  const { mainlineReviewMetrics } = await import('./lib/research-mainline-strategy.mjs')
  const entries = [13, 14, 15, 16].map(sequence => ({ settlement_ref: { path: 'fixture-' + sequence } }))
  const settlements = new Map(entries.map(({ settlement_ref }, i) => [settlement_ref.path, i < 3
    ? { status: 'CLOSED_POSITIONS', results: [{ verdict: ['中', '平手', '失準'][i] }] }
    : { status: 'MISSED_ISSUANCE', results: [] }]))
  const signed = mainlineReviewMetrics(entries, settlements)
  settlements.set('fixture-16', { status: 'CLOSED_CASH', results: [] })
  const corrected = mainlineReviewMetrics(entries, settlements)
  assert.equal(signed.stock_calls, 3)
  assert.equal(signed.win_rate_pct, 33.3)
  assert.deepEqual(corrected, { ...signed, cohorts_missed_issuance: 0, cohorts_closed_cash: 1 })
  t.diagnostic('非零分母 ' + JSON.stringify({ signed, corrected }))
})

test('JP-68 寫入失敗與 stale index 不發布；兩次改名間中斷可核對並續作', async t => {
  const { run, file, read, put, podcastDir, source, episode, now } = await correctionFixture(t)
  const before = fs.readFileSync(file(indexRel))
  fs.chmodSync(file(indexRel), 0o640)
  const write = fs.writeFileSync
  const intercept = t.mock.method(fs, 'writeFileSync', (target, ...args) => {
    if (target.endsWith('/receipt.json')) throw Error('fixture disk full')
    return write(target, ...args)
  })
  assert.throws(() => run('--write'), /disk full/)
  assert.deepEqual(fs.readFileSync(file(indexRel)), before)
  const changed = Buffer.concat([before, Buffer.from('\n')])
  intercept.mock.mockImplementation((target, ...args) => {
    if (target.endsWith('/pending-index.json')) write(file(indexRel), changed)
    return write(target, ...args)
  })
  assert.throws(() => run('--write'), /stale index/)
  assert.deepEqual(fs.readFileSync(file(indexRel)), changed)
  intercept.mock.restore()
  const rename = fs.renameSync
  const stop = t.mock.method(fs, 'renameSync', (from, to) => {
    if (to === file(indexRel)) throw Error('fixture interruption')
    return rename(from, to)
  })
  assert.throws(() => run('--write'), /interruption.*--resume/)
  stop.mock.restore()
  assert.deepEqual(fs.readFileSync(file(indexRel)), changed)
  assert.equal(checkResearchMainlineStrategyState(podcastDir, source).target_terminal_status, 'MISSED_ISSUANCE')
  assert.equal(inspectResearchMainlineJob({ podcastDir, episode, now }).status, 'READY')
  const original = read('ruling.json')
  put('ruling.json', { ...original, ruling: { ...original.ruling, summary: 'drift' } })
  assert.throws(() => run('--write', '--resume'), /pending index/)
  put('ruling.json', original)
  Date.now.mock.mockImplementation(() => Date.parse('2026-12-26T03:00Z'))
  const row = run('--write', '--resume')
  assert.equal(row.recorded_at, now.toISOString())
  assert.equal(fs.statSync(file(indexRel)).mode & 0o777, 0o640)
  assert.equal(read(indexRel).owner_corrections.length, 1)
  const dir = path.dirname(path.dirname(file(row.settlement_ref.path)))
  write(path.join(dir, '.DS_Store'), '')
  assert.equal(checkResearchMainlineStrategyState(podcastDir, source).target_terminal_status, 'CLOSED_CASH')
  assert.equal(inspectResearchMainlineJob({ podcastDir, episode: source, now }).status, 'ALREADY_TERMINAL')
  write(path.join(dir, 'unexpected'), '')
  assert.throws(() => checkResearchMainlineStrategyState(podcastDir, source), /unexpected/)
})

async function overdueWeeks(t, issuedAt = 0, total = 8) {
  const { root, options } = fixture(t)
  const file = rel => path.join(root, rel)
  const put = (rel, value) => fs.writeFileSync(file(rel), JSON.stringify(value))
  const episodes = {}
  for (let i = 0; i <= total; i++) {
    const episode = 'ep' + (901 + i)
    const day = new Date(Date.UTC(2026, 8, 4 + 7 * i)).toISOString().slice(0, 10)
    episodes[episode] = { episode: 901 + i, slot_type: 'fri', air_date: day }
    fs.mkdirSync(file(episode))
    put('episode-registry.json', { active_episode: episode, episodes })
    if (i === issuedAt) {
      const first = await runResearchMainlineJob({ podcastDir: root, workspaceRoot: root, episode,
        now: new Date(day + 'T09:00Z'), modelRunner: simulatedDecision({ file, put, episode, day }) })
      assert.equal(first.status, 'ISSUED', first.next_action)
    } else if (i < total) {
      recordMissedIssuance({ ...options, episode, now: new Date(day + 'T17:00Z'), write: true })
    }
  }
  const episode = 'ep' + (901 + total)
  const day = episodes[episode].air_date
  const args = { podcastDir: root, workspaceRoot: root, now: new Date(day + 'T08:30Z'),
    modelRunner: simulatedDecision({ file, put, episode, day }) }
  return { root, file, put, episode, day, args }
}

// 漏發 CLI 與 lane 對同一本帳必須得到同一個四週判斷。JP-69 起欠帳只警示，不擋。
function missedOnBothPaths(root, episode, now) {
  const file = path.join(root, 'episode-registry.json')
  const registry = JSON.parse(fs.readFileSync(file))
  fs.writeFileSync(file, JSON.stringify({ ...registry, active_episode: episode }))
  const record = write => recordMissedIssuance({ podcastDir: root, episode, reason: 'fixture', now, write })
  return { record, lane: () => inspectResearchMainlinePreflight({ podcastDir: root, now }) }
}

test('JP-58 前段未結算或未簽回顧時，CLI 預覽與寫入都列出 lane 的同一組警示', async t => {
  const { root, episode } = await overdueWeeks(t)
  const { record, lane } = missedOnBothPaths(root, episode, new Date('2026-10-31T00:05:00+08:00'))
  const due = lane()
  assert.equal(due.status, 'MISSED_RECORDING_REQUIRED')
  assert.deepEqual(due.warnings.map(row => [row.range, row.reason]), [['1–4', 'UNSETTLED'], ['5–8', 'UNSIGNED']])
  const before = fs.readFileSync(path.join(root, indexRel))
  assert.deepEqual(record(false).warnings, due.warnings)
  assert.deepEqual(fs.readFileSync(path.join(root, indexRel)), before)
  const result = record(true)
  assert.deepEqual(result.warnings, due.warnings)
  assert.equal(result.settlement.reason, 'fixture')
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root, result.settlement_ref.path))), result.settlement)
  assert.equal(lane().status, 'TERMINAL_VERIFIED')
})

test('JP-58 前段回顧登錄後可補下一週；已登記的回顧原件漂移時，CLI 與 lane 同擋', t => {
  const { root, options, review } = reviewInputs(t)
  recordResearchMainlineReview(options)
  const { record, lane } = missedOnBothPaths(root, 'ep60', new Date('2026-10-03T00:05:00+08:00'))
  const memo = path.join(root, review.review_evidence_refs.codex_memo.path)
  const signed = fs.readFileSync(memo)
  const before = fs.readFileSync(path.join(root, indexRel))
  fs.appendFileSync(memo, 'drift')
  const blocked = lane()
  assert.equal(blocked.status, 'INPUT_BLOCKED')
  assert.match(blocked.error, /^前四週 review 雖登記但未通過完整 checker：.*sha256/u)
  for (const write of [false, true]) assert.throws(() => record(write), { message: blocked.error })
  assert.deepEqual(fs.readFileSync(path.join(root, indexRel)), before)
  assert.equal(fs.existsSync(path.join(root, 'ep60/research-mainline-shadow-settlement.json')), false)
  fs.writeFileSync(memo, signed)
  assert.equal(lane().status, 'MISSED_RECORDING_REQUIRED')
  assert.deepEqual(record(true).warnings, [])
  assert.equal(lane().status, 'TERMINAL_VERIFIED')
})

test('JP-69 已滿四週的獨立行情準備失敗或缺鎖，仍執行發行與預檢', async t => {
  const { file, args } = await overdueWeeks(t, 16, 20)
  for (const step of ['mainline-evidence', 'mainline-definition-lock.json']) {
    if (step === 'mainline-definition-lock.json') fs.mkdirSync(file('ep918/research-mainline'))
    const commands = []
    const weekly = runWeekly({ ...args, updateLedger: () => {}, run(root, script, ...argv) {
      if (script === 'settle-research-mainline.mjs') {
        assert.deepEqual(argv, ['ep918', '--prepare', '--write'])
        throw Object.assign(Error('fixture'), { exitCode: 1 })
      }
      commands.push(script)
    } })
    assert.equal(weekly.status, 'BLOCKED')
    assert.equal(weekly.deferred[0].step, step)
    assert.equal(weekly.issuance_steps_completed, true)
    assert.deepEqual(commands, ['prepare-research-mainline-calendar.mjs', 'run-research-mainline-writer-picks.mjs',
      'run-research-mainline-preflight.mjs'])
  }
})

for (const variant of ['盤後補結算', '寫入前補結算', '補結算後回滾', '變更既有紀錄', '結算原件漂移', '只有空白變更']) {
  test('JP-69 競寫 ' + variant, async t => {
    const { root, file, put, episode, day, args } = await overdueWeeks(t)
    put('ep902/definition-lock.json', { episode: 'EP902', scoring_population: { source_episode: 'EP901' } })
    const settle = { podcastDir: root, revealEpisode: 'ep902', write: true, now: args.now }
    let latest
    const close = () => {
      const record = settleResearchMainline(settle)
      assert.equal(record.written, true)
      latest = fs.readFileSync(file(indexRel))
      if (variant === '變更既有紀錄') {
        const index = JSON.parse(latest)
        index.entries[1].settlement_ref.sha256 = '0'.repeat(64)
        fs.writeFileSync(file(indexRel), JSON.stringify(index, null, 2) + '\n')
      }
      if (variant === '結算原件漂移') fs.appendFileSync(file(record.settlement_ref.path), ' ')
    }
    if (variant === '寫入前補結算') {
      const mkdir = fs.mkdirSync
      t.mock.method(fs, 'mkdirSync', (target, ...rest) => {
        if (String(target).endsWith('/.process-settlement-lock') && !latest) {
          latest = true
          close()
        }
        return mkdir(target, ...rest)
      })
    }
    const job = await runResearchMainlineJob({ ...args, episode,
      ...(variant === '補結算後回滾' ? { checker: () => { throw Error('fixture rollback') } } : {}),
      modelRunner: async input => {
        const out = await args.modelRunner(input)
        if (input.stage === 'codex_memo' && variant !== '寫入前補結算') {
          if (variant === '只有空白變更') fs.appendFileSync(file(indexRel), ' ')
          else close()
        }
        return out
      } })
    t.diagnostic(JSON.stringify({ variant, status: job.status, calls: job.model_calls, warnings: job.warnings }))
    const paths = jobPaths(episode, day)
    if (['變更既有紀錄', '結算原件漂移', '只有空白變更'].includes(variant)) {
      assert.equal(job.status, 'PROTECTED_SOURCE_CHANGED')
      assert.equal(fs.existsSync(file(paths.issuance)), false)
      return
    }
    if (variant === '補結算後回滾') {
      assert.equal(job.status, 'CHECKER_REJECTED_ROLLED_BACK')
      assert.deepEqual(fs.readFileSync(file(indexRel)), latest)
      assert.equal(fs.existsSync(file(paths.issuance)), false)
      return
    }
    assert.equal(job.status, 'ISSUED', job.next_action)
    assert.equal(job.model_calls, 4)
    assert.equal(job.warnings[0].reason, 'UNSIGNED')
    assert.deepEqual(JSON.parse(fs.readFileSync(file(paths.state))).issuance_warnings, job.warnings)
    assert.equal(JSON.parse(fs.readFileSync(file(paths.journal))).index_before_sha256, digest(latest))
    assert.deepEqual(JSON.parse(fs.readFileSync(file(indexRel))).entries.slice(0, -1), JSON.parse(latest).entries)
    assert.equal(settleResearchMainline(settle).skip_reason, 'ALREADY_SETTLED')
    assert.equal(inspectResearchMainlinePreflight(args).status, 'ISSUED_VERIFIED')
  })
}

test('JP-69 未結算與未簽並存，兩段都列出，排程仍可發行且重跑不重買', async t => {
  const { root, file, put, episode, day, args } = await overdueWeeks(t)
  const { main } = await importWithWorkspace(new URL('./run-research-mainline-job.mjs', import.meta.url), root)
  const gate = inspectResearchMainlineJob(args)
  const checks = await Promise.all(['--check', '--dry-run'].map(flag => main([flag], args)))
  const before = inspectResearchMainlinePreflight(args)
  const commands = []
  let scheduled
  const weekly = runWeekly({ ...args, updateLedger: () => {}, run(root, step, ...argv) {
    commands.push(step)
    if (step === 'run-research-mainline-writer-picks.mjs') scheduled = main(argv, args)
  } })
  t.diagnostic(JSON.stringify({ weekly, commands }))
  assert.equal(weekly.reason, 'MISSING_DEFINITION_LOCK')
  assert.equal(fs.existsSync(file('ep902/definition-lock.json')), false)
  assert.deepEqual(commands, ['prepare-research-mainline-calendar.mjs', 'run-research-mainline-writer-picks.mjs',
    'run-research-mainline-preflight.mjs'])
  const { result, code } = await scheduled
  t.diagnostic(JSON.stringify({ inspect: gate.status, sequence: gate.sequence, model_calls: gate.model_calls,
    blockers: gate.blockers, warnings: gate.warnings, scheduled: result.status, writer_calls: result.model_calls }))
  const warnings = [
    { code: 'FOUR_WEEK_REVIEW_OVERDUE', range: '1–4', reason: 'UNSETTLED' },
    { code: 'FOUR_WEEK_REVIEW_OVERDUE', range: '5–8', reason: 'UNSIGNED' },
  ]
  assert.equal(gate.status, 'READY', gate.next_action)
  assert.deepEqual(gate.blockers, [])
  assert.deepEqual(gate.warnings, warnings)
  for (const check of checks) {
    assert.equal(check.code, 0)
    assert.equal(check.result.status, 'READY')
    assert.deepEqual(check.result.warnings, warnings)
  }
  assert.equal(before.status, 'ISSUANCE_REQUIRED')
  assert.deepEqual(before.warnings, warnings)
  assert.equal(result.status, 'ISSUED', result.next_action)
  assert.equal(code, 0)
  assert.equal(result.model_calls, 4)
  assert.deepEqual(result.warnings, warnings)
  const state = file(jobPaths(episode, day).state)
  assert.deepEqual(JSON.parse(fs.readFileSync(state)).issuance_warnings, warnings)
  const after = inspectResearchMainlinePreflight(args)
  assert.equal(after.status, 'ISSUED_VERIFIED', after.error)
  assert.deepEqual(after.warnings, warnings)
  const again = await main(['--scheduled'], args)
  assert.equal(again.result.status, 'ALREADY_ISSUED')
  assert.equal(again.result.model_calls, 0)
  assert.deepEqual(again.result.warnings, warnings)
  put('ep902/definition-lock.json', { episode: 'EP902', scoring_population: { source_episode: 'EP901' } })
  const attempted = []
  const failed = runWeekly({ ...args, updateLedger: () => {}, run(root, step) {
    attempted.push(step)
    if (step === 'settle-research-mainline.mjs') throw Object.assign(Error('test'), { exitCode: 1 })
    if (step === 'prepare-research-mainline-calendar.mjs') throw Object.assign(Error('calendar'), { exitCode: 2 })
  } })
  assert.equal(failed.deferred[0].exit_code, 1)
  assert.equal(failed.exit_code, 2)
  assert.deepEqual(attempted, ['settle-research-mainline.mjs', 'prepare-research-mainline-calendar.mjs'])
  put('ep902/definition-lock.json', { episode: 'EP902', scoring_population: { source_episode: 'EP903' } })
  const mismatch = runWeekly({ ...args, updateLedger: () => {}, run: () => assert.fail('錯鎖不得繼續') })
  assert.equal(mismatch.step, 'definition-lock')
  assert.equal(mismatch.deferred, undefined)
  fs.appendFileSync(file('ep901/research-mainline-shadow-issuance.json'), ' ')
  const corrupt = runWeekly({ ...args, updateLedger: () => {}, run: () => assert.fail('壞帳本不得啟動選股') })
  assert.equal(corrupt.step, 'scan')
  assert.equal(corrupt.status, 'BLOCKED')
})

test('JP-69 選股持鎖時補簽只能預覽，工作結束後才可寫入', async t => {
  const { root, before, options } = reviewInputs(t)
  const file = rel => path.join(root, rel)
  const put = (rel, value) => fs.writeFileSync(file(rel), JSON.stringify(value))
  const episode = 'ep905'
  const day = '2026-10-02'
  const registry = JSON.parse(fs.readFileSync(file('episode-registry.json')))
  registry.episodes[episode] = { slot_type: 'fri', air_date: day }
  put('episode-registry.json', { ...registry, active_episode: episode })
  fs.mkdirSync(file(episode))
  const runner = simulatedDecision({ file, put, episode, day })
  let conflict
  const result = await runResearchMainlineJob({ podcastDir: root, workspaceRoot: root, episode,
    now: new Date(day + 'T09:00Z'), modelRunner: async args => {
      if (args.stage === 'codex_memo') {
        recordResearchMainlineReview({ ...options, write: false })
        try { recordResearchMainlineReview(options) } catch (error) { conflict = error }
        assert.deepEqual(fs.readFileSync(file(indexRel)), before)
      }
      return runner(args)
    } })
  assert.match(conflict?.message ?? '', /MAINLINE_WRITER_ACTIVE.*ep905\/\.lock.*owner\.json.*PID/u)
  assert.equal(result.status, 'ISSUED', result.next_action)
  assert.throws(() => recordResearchMainlineReview(options), /stale index SHA/)
  const late = reviewInputs(t, null, root)
  late.review.reviewed_at = '2026-10-03T09:00:00+08:00'
  put(late.options.reviewPath, late.review)
  recordResearchMainlineReview(late.options)
  assert.deepEqual(inspectResearchMainlineJob({ podcastDir: root, episode }).warnings, [])
  const state = JSON.parse(fs.readFileSync(file(jobPaths(episode, day).state)))
  assert.deepEqual(state.issuance_warnings, [{ code: 'FOUR_WEEK_REVIEW_OVERDUE', range: '1–4', reason: 'UNSIGNED' }])
})

test('JP-131 runWeekly：先更新上櫃除權息表（休市週五也跑），失敗通知不擋名單帳，通知失敗仍照跑', async t => {
  const { args, file, put } = await overdueWeeks(t)
  // 1) 成功時最先呼叫 updateLedger，且早於名單步驟（含 2026-12-25 休市週五）
  const order = []
  const ok = runWeekly({
    ...args,
    now: new Date('2026-12-25T18:30:00+08:00'),
    updateLedger() { order.push('updateLedger') },
    run(_root, script) { order.push(script) },
    notify() { order.push('notify') },
  })
  assert.equal(order[0], 'updateLedger')
  assert.ok(order.includes('prepare-research-mainline-calendar.mjs'))
  assert.ok(order.includes('run-research-mainline-writer-picks.mjs'))
  assert.equal(ok.deferred?.[0]?.step, 'definition-lock')

  // 2) updateLedger 拋錯 → 通知一次，名單流程照跑（不變 BLOCKED、不進 settlement_failures）
  const failOrder = []
  const alerts = []
  const failRes = runWeekly({
    ...args,
    updateLedger() { failOrder.push('updateLedger'); throw Object.assign(Error('network timeout'), { timedOut: true, exitCode: 124 }) },
    run(_root, script) { failOrder.push(script) },
    notify(_root, title, body) { alerts.push({ title, body }) },
  })
  assert.equal(failOrder[0], 'updateLedger')
  assert.ok(failOrder.includes('prepare-research-mainline-calendar.mjs'))
  assert.ok(failOrder.includes('run-research-mainline-writer-picks.mjs'))
  assert.ok(failOrder.includes('run-research-mainline-preflight.mjs'))
  assert.equal(alerts.length, 1)
  assert.match(alerts[0].title, /上櫃除權息表更新失敗/u)
  assert.equal(failRes.settlement_failures, undefined)

  // 3) updateLedger 與 notify 都拋錯 → 名單流程照跑
  const bothOrder = []
  runWeekly({
    ...args,
    updateLedger() { bothOrder.push('updateLedger'); throw Error('boom') },
    run(_root, script) { bothOrder.push(script) },
    notify() { throw Error('notify down') },
  })
  assert.ok(bothOrder.includes('run-research-mainline-writer-picks.mjs'))

  // 4) 正式名單帳損壞 → 仍維持原本 BLOCKED
  fs.writeFileSync(file(indexRel), '{broken')
  const blocked = runWeekly({
    ...args,
    updateLedger() { /* still runs first */ },
    run() { assert.fail('壞帳本不得啟動排程') },
    notify() {},
  })
  assert.equal(blocked.status, 'BLOCKED')
  assert.equal(blocked.step, 'ledger')
  void put
})

// ---------------------------------------------------------------------------
// JP-130: Four-week review (post-correction, fifth-week revalidation, prior
// signed review comparison) and --all check with EP86 missing-field backfill.
// ---------------------------------------------------------------------------
function jp130SimulationFetcher(root, closedDates = new Set(['20261225', '20270101'])) {
  fs.mkdirSync(path.join(root, 'data/raw'), { recursive: true })
  return async (url, key, options) => {
    assert.equal(options.forceRefresh, true)
    const params = new URL(url).searchParams
    const date = params.get('date')?.replaceAll('/', '')
    const closed = date ? closedDates.has(date) : false
    const strDate = params.get('strDate') ?? params.get('startDate') ?? '20251231'
    const endDate = params.get('endDate') ?? '20270108'
    const base = { stat: 'OK', strDate, endDate, fields: ['恢復買賣日期', '股票代號'], data: [] }
    let json
    if (key.includes('benchmark')) {
      json = { date, stat: 'OK', tables: [{ title: '報酬指數(臺灣證券交易所)', fields: ['報酬指數', '收盤指數'], data: [['發行量加權股價報酬指數', '100']] }] }
    } else if (key.includes('twse_actions')) {
      json = { ...base, strDate, endDate, fields: ['資料日期', '股票代號', '權值+息值', '權/息', '詳細資料'] }
    } else if (key.includes('exright')) {
      json = [{ SecuritiesCompanyCode: '9999', ExRrightsExDividendDate: '1150102', CashDividend: '0', StockDividendRatio: '0', SubscriptionRatioToNewSharesIssued: '0', SubscriptionPricePerShare: '0' }]
    } else if (key.includes('twseReduction')) {
      json = { ...base, title: '上市公司減資恢復買賣參考價格' }
    } else if (key.includes('twsePar')) {
      json = { ...base, title: '上市公司變更股票面額恢復買賣參考價格', params: { action: 'TWTB8U', startDate: base.strDate, endDate: base.endDate, response: 'json' } }
    } else if (key.includes('tpexSuspension')) {
      const data = date === '2026' ? [[1, '上櫃股票', '9999', '假股甲', '115/01/01', '8:00', '-', '-']] : []
      json = { date, stat: 'ok', tables: [{ date, totalCount: data.length, fields: ['編號', '有價證券類別', '有價證券代號', '有價證券名稱', '暫停交易日期', '暫停交易時間', '恢復交易日期', '恢復交易時間'], data }] }
    } else if (key.includes('twse_')) {
      const isExit = date === '20270108'
      json = closed
        ? { date, stat: '很抱歉，沒有符合條件的資料!' }
        : { date, stat: 'OK', tables: [{ title: '每日收盤行情', fields: ['證券代號', '證券名稱', '開盤價', '收盤價'], data: [['9998', '假股甲', '100', isExit ? '106' : '99']] }] }
    } else if (key.includes('tpex_')) {
      const isExit = date === '20270108'
      json = { date, stat: 'ok', tables: [{ title: '上櫃股票行情', fields: ['代號', '名稱', '開盤', '收盤'], data: closed ? [] : [['9997', '假股乙', '200', isExit ? '224' : '193']] }] }
    } else {
      assert.fail(`unexpected jp130 fetcher key: ${key}`)
    }
    const raw = JSON.stringify(json)
    const raw_sha256 = digest(raw)
    const target = path.join(root, 'data/raw', `${raw_sha256}.json`)
    if (!fs.existsSync(target)) fs.writeFileSync(target, raw, { flag: 'wx' })
    return { json, raw_sha256 }
  }
}

function jp130ReviewFixture(t, { withFifthWeek = false } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'jp130-review-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const srcPodcast = path.resolve(import.meta.dirname, '..')
  const write = (rel, body) => {
    const abs = path.join(root, rel)
    fs.mkdirSync(path.dirname(abs), { recursive: true })
    const raw = Buffer.isBuffer(body) ? body : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body, null, 2) + '\n')
    fs.writeFileSync(abs, raw)
    return { path: rel, sha256: digest(raw), bytes: raw.length }
  }
  const policyFiles = [
    'data/strategy-evaluation/research-mainline-shadow-policy-v1.json',
    'data/strategy-evaluation/research-mainline-shadow-policy-v2.json',
    'data/strategy-evaluation/research-mainline-shadow-policy-v3.json',
    'data/strategy-evaluation/research-mainline-shadow-policy-v4.json',
    'data/strategy-evaluation/research-mainline-shadow-v2-amendment-authority-2026-09-25.json',
    'data/strategy-evaluation/research-mainline-shadow-v3-amendment-authority-2026-09-26.json',
    'data/strategy-evaluation/research-mainline-shadow-v4-amendment-authority-2026-12-24.json',
  ]
  for (const rel of policyFiles) write(rel, fs.readFileSync(path.join(srcPodcast, rel)))
  const v4Rel = 'data/strategy-evaluation/research-mainline-shadow-policy-v4.json'
  const v4Raw = fs.readFileSync(path.join(root, v4Rel))
  const v4Policy = JSON.parse(v4Raw.toString('utf8'))
  const policyRef = { path: v4Rel, version: v4Policy.policy_version, sha256: digest(v4Raw) }

  // 4 weekly missed cohorts ending with ep86 (2027-01-01) so 1-4 is a complete review block.
  const weeks = [
    ['ep83', '2026-12-11', 1],
    ['ep84', '2026-12-18', 2],
    ['ep85', '2026-12-25', 3],
    ['ep86', '2027-01-01', 4],
    ...(withFifthWeek ? [['ep87', '2027-01-08', 5]] : []),
  ]
  const episodes = {
    ep87: { episode: 87, air_date: '2027-01-08', weekday: 'fri', slot_type: 'fri', status: 'planned', exception: null },
  }
  const entries = []
  for (const [ep, airDate, seq] of weeks) {
    episodes[ep] = { episode: Number(ep.slice(2)), air_date: airDate, weekday: 'fri', slot_type: 'fri', status: 'published', exception: null }
    const settledAt = new Date(Date.parse(`${airDate}T23:59:59+08:00`) + 3600_000).toISOString()
    const ref = write(`${ep}/research-mainline-shadow-settlement.json`, {
      contract_version: 'research-mainline-shadow-settlement-v1',
      strategy_id: v4Policy.strategy_id,
      episode: ep, cohort_kind: 'WEEKLY', sequence: seq, settled_at: settledAt,
      issuance_ref: null, price_evidence_ref: null, status: 'MISSED_ISSUANCE',
      window: null, results: [], reason: 'fixture missed', source_refs: [],
    })
    entries.push({
      episode: ep, cohort_kind: 'WEEKLY', sequence: seq, selection_date: airDate,
      issuance_ref: null, settlement_ref: { path: ref.path, sha256: ref.sha256 },
    })
  }
  write('episode-registry.json', { schema_version: 1, active_episode: withFifthWeek ? 'ep87' : 'ep86', episodes })
  write(indexRel, {
    contract_version: 'research-mainline-shadow-index-v1',
    strategy_id: v4Policy.strategy_id,
    active_policy_ref: policyRef,
    entries,
    reviews: [],
  })

  const cal2027 = write('ep86/research-mainline-trading-calendar-2027-01-01.json', {
    stat: 'ok', queryYear: 2027, date: '20270101', title: '116 年市場開休市日期',
    fields: ['日期', '名稱', '說明'], data: [['2027-01-01', '中華民國開國紀念日', '放假一日']], total: 1,
  })
  const revRef = write('data/drive-received/ep86/r2/candidate-review.md', [
    '# ep86 r2 假收稿',
    '推測日期：2027-01-06',
    '候選：9998 假股甲 假候選理由；9997 假股乙（同一條供應鏈）假未入選理由',
    '入選理由：假入選理由',
    '本期：2026Q3 假數字；去年同期：2025Q3 假數字',
    '下週催化：下週假法說會',
    '同業比較：優於 9997 假股乙',
    '失效條件：跌破季線',
  ].join('\n') + '\n')
  const scrRef = write('data/drive-received/ep86/r2/broadcast-script.md', '假逐字稿 ep86 r2\n')
  const recRef = write('data/drive-received/ep86/r2/receipt.json', {
    episode: 'ep86', revision: 2, complete: true, at: '2027-01-01T13:37:00+08:00',
    files: [
      { name: 'candidate-review.md', sha256: revRef.sha256, bytes: revRef.bytes },
      { name: 'broadcast-script.md', sha256: scrRef.sha256, bytes: scrRef.bytes },
    ],
  })
  const cardRef = write('data/evidence/ep86/broadcast-card.png', Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x11]))
  const audioRef = write('data/evidence/ep86/published-audio.json', { episode: 'ep86', published_at: '2027-01-01T20:00:00+08:00', duration_sec: 1000 })
  const missingFour = ['discovery_source', 'deep_dived', 'catalyst_date', 'catalyst_source_url']
  const issRef = write('ep86-missing-issuance.json', {
    contract_version: 'research-mainline-shadow-issuance-v4',
    strategy_id: v4Policy.strategy_id,
    episode: 'ep86', cohort_kind: 'WEEKLY', sequence: 4, status: 'FROZEN',
    selection_date: '2027-01-01', issued_at: '2027-01-01T13:37:00+08:00', evidence_as_of: '2027-01-01',
    policy_ref: policyRef,
    selection_provenance: {
      picker_channel: '寫稿對話', picker_model: 'claude-test-model', owner_approved_at: '2027-01-01 14:22',
      revision: 2, received_at: '2027-01-01T13:37:00+08:00', issued_at_inferred: true, verifier_tool_sha256: null,
    },
    candidate_pool: [
      { stock_id: '9998', name: '假股甲', market: 'TWSE', discovery_source: '沒有', deep_dived: '沒有', prior_week_return_pct: -1, decision_reason: '假候選理由' },
      { stock_id: '9997', name: '假股乙', market: 'TPEx', discovery_source: '同一條供應鏈', deep_dived: true, prior_week_return_pct: -3.5, decision_reason: '假未入選理由' },
    ],
    execution: {
      entry_date: '2027-01-04', entry_timing: 'FIRST_TRADING_DAY_OPEN', exit_date: '2027-01-08',
      skipped_closed_dates: [], friday_close_entry_allowed: false,
    },
    calls: [{
      kind: 'STOCK', stock_id: '9998', name: '假股甲', market: 'TWSE', editorial_label: 'AMBUSH',
      prior_close_date: '2026-12-24', prior_close: 100, current_close_date: '2026-12-31', current_close: 99,
      prior_week_return_pct: -1, price_lane: 'QUIET', selection_reason: '假入選理由',
      current_period_metrics: '2026Q3 假數字', prior_period_metrics: '2025Q3 假數字',
      next_week_catalyst: '下週假法說會', catalyst_date: '沒有', catalyst_source_url: '沒有',
      peer_comparison: '優於 9997 假股乙', invalidation: '跌破季線',
    }],
    source_refs: [
      { role: 'CANDIDATE_REVIEW', path: revRef.path, sha256: revRef.sha256 },
      { role: 'BROADCAST_SCRIPT', path: scrRef.path, sha256: scrRef.sha256 },
      { role: 'DELIVERY_RECEIPT', path: recRef.path, sha256: recRef.sha256 },
      { role: 'CALENDAR', path: cal2027.path, sha256: cal2027.sha256 },
    ],
  })
  const pinRef = write('data/research-mainline-backfill-pin.json', { episode: 'ep86', issuance_sha256: issRef.sha256 })
  const makeRuling = (rel = 'ep86-ruling.json', date = '2027-01-02', relay = 'jp130-review-relay') => write(rel, {
    ruling: { date, source_type: 'OWNER_OPTION_RULING_RELAYED', owner_words_verbatim: false, summary: '假測試裁決', relay_evidence: relay },
    issuance_produced_at: '2027-01-01T13:37:00+08:00',
    issued_at_simulated: true,
    missing_fields_allowed: missingFour,
    received_original_path: revRef.path,
    broadcast_card_path: cardRef.path,
    published_audio_metadata_path: audioRef.path,
  })
  const rulingRef = makeRuling()

  const buildReview = (reviewedAt, settlementRefs, metrics) => {
    const dir = 'data/strategy-evaluation'
    const date = reviewedAt.slice(0, 10)
    const suffix = `0001-0004-${date}`
    const ev = (role, body, ext = 'md') => {
      const ref = write(`${dir}/reviews/research-mainline-${role}-${suffix}.${ext}`, body)
      return { path: ref.path, sha256: ref.sha256 }
    }
    const range = { start_sequence: 1, end_sequence: 4 }
    const sig = { correctness: 10, coverage: 10, regression_safety: 10, decision: 'LGTM', statement: 'fixture' }
    const signoff = { contract_version: RESEARCH_MAINLINE_SIGNOFF_CONTRACT, strategy_id: v4Policy.strategy_id, range, reviewers: { codex: sig, claude: sig } }
    const review = {
      contract_version: RESEARCH_MAINLINE_REVIEW_CONTRACT,
      strategy_id: v4Policy.strategy_id,
      reviewed_at: reviewedAt,
      range: { ...range, settled_weekly_count: 4 },
      policy_ref: policyRef,
      settlement_refs: settlementRefs,
      review_evidence_refs: {
        codex_memo: ev('codex', 'codex jp130'),
        claude_memo: ev('claude', 'claude jp130'),
        mutual_review: ev('mutual', 'mutual jp130'),
        signoff: ev('signoff', signoff, 'json'),
      },
      metrics,
      decision: { action: 'KEEP', rationale: 'fixture', next_policy_ref: null, effective_from: null, retroactive: false },
    }
    const reviewRef = write(`${dir}/research-mainline-review-${suffix}.json`, review)
    const indexBytes = fs.readFileSync(path.join(root, indexRel))
    return { podcastDir: root, reviewPath: reviewRef.path, indexSha256: digest(indexBytes), write: true }
  }

  return { root, write, issRef, pinRef, rulingRef, makeRuling, buildReview }
}

test('JP-130 更正後新簽四週回顧、第五週重驗與 --all 總檢查皆通過', async t => {
  const realDateNow = Date.now
  Date.now = () => Date.parse('2027-01-09T02:00:00+08:00')
  t.after(() => { Date.now = realDateNow })
  const fx = jp130ReviewFixture(t, { withFifthWeek: true })
  const corrected = await recordMainlineCorrectionAsync(
    ['--episode', 'ep86', '--status', 'CLOSED_POSITIONS', '--issuance', path.join(fx.root, fx.issRef.path), '--ruling-file', path.join(fx.root, fx.rulingRef.path), '--write'],
    fx.root,
    { now: new Date('2027-01-08T14:30:00+08:00'), fetcher: jp130SimulationFetcher(fx.root) },
  )
  assert.equal(corrected.status, 'CLOSED_POSITIONS')
  const index = JSON.parse(fs.readFileSync(path.join(fx.root, indexRel), 'utf8'))
  const refs = [index.entries[0].settlement_ref, index.entries[1].settlement_ref, index.entries[2].settlement_ref, corrected.settlement_ref]
  const opts = fx.buildReview('2027-01-08T15:00:00+08:00', refs, {
    cohorts_closed_positions: 1, cohorts_closed_cash: 0, cohorts_missed_issuance: 3,
    cohorts_void_calendar: 0, cohorts_void_source: 0, stock_calls: 1,
    large_hits: 0, hits: 0, ties: 1, misses: 0, win_rate_pct: 0,
    win_rate_basis: 'all_stock_calls_in_denominator_including_ties', summary: 'jp130 post-correction review',
  })
  const registered = recordResearchMainlineReview(opts)
  assert.equal(registered.review_comparisons[0].signed.ties, 1)
  assert.equal(checkResearchMainlineStrategyState(fx.root, 'ep86').target_terminal_status, 'CLOSED_POSITIONS')

  // 29: build matching raw-manifest and run --all
  fx.write('data/strategy-evaluation/research-mainline-raw-manifest.json', deriveResearchMainlineRawManifest(fx.root))
  let out = ''
  const stream = { write: text => { out += text } }
  assert.equal(checkStrategy(['--all'], { podcastDir: fx.root, stdout: stream, stderr: stream }), 0, out)
  assert.match(out, /PASS research-mainline strategy mode=all/)

  // R6/R7: tampering (valid 64-hex diff), wrong episode, or removing pin file after write fails --all check
  const pinAbs = path.join(fx.root, fx.pinRef.path)
  const pinOrig = fs.readFileSync(pinAbs)
  const pinObj = JSON.parse(pinOrig.toString('utf8'))
  const flippedSha = `${pinObj.issuance_sha256[0] === '0' ? '1' : '0'}${pinObj.issuance_sha256.slice(1)}`
  assert.equal(flippedSha.length, 64)
  for (const [label, mutate] of [
    ['tampered-64hex', () => fs.writeFileSync(pinAbs, JSON.stringify({ ...pinObj, issuance_sha256: flippedSha }) + '\n')],
    ['wrong-episode', () => fs.writeFileSync(pinAbs, JSON.stringify({ ...pinObj, episode: 'ep87' }) + '\n')],
    ['deleted', () => fs.rmSync(pinAbs)],
  ]) {
    mutate()
    let errOut = ''
    const errStream = { write: text => { errOut += text } }
    assert.notEqual(checkStrategy(['--all'], { podcastDir: fx.root, stdout: errStream, stderr: errStream }), 0, `pin ${label} must fail --all`)
    assert.match(errOut, /這不是核過的那一份 EP86 發行檔/, `pin ${label} message mismatch`)
    fs.writeFileSync(pinAbs, pinOrig)
  }
  out = ''
  assert.equal(checkStrategy(['--all'], { podcastDir: fx.root, stdout: stream, stderr: stream }), 0, out)
})

test('JP-130 先簽回顧再補登 EP86 與二次更正：保留原簽署成績並算出更正後成績', async t => {
  const realDateNow = Date.now
  Date.now = () => Date.parse('2027-01-08T16:00:00+08:00')
  t.after(() => { Date.now = realDateNow })
  const fx = jp130ReviewFixture(t, { withFifthWeek: false })
  const index = JSON.parse(fs.readFileSync(path.join(fx.root, indexRel), 'utf8'))
  const origRefs = index.entries.map(e => e.settlement_ref)
  const opts = fx.buildReview('2027-01-08T14:10:00+08:00', origRefs, {
    cohorts_closed_positions: 0, cohorts_closed_cash: 0, cohorts_missed_issuance: 4,
    cohorts_void_calendar: 0, cohorts_void_source: 0, stock_calls: 0,
    large_hits: 0, hits: 0, ties: 0, misses: 0, win_rate_pct: null,
    win_rate_basis: 'all_stock_calls_in_denominator_including_ties', summary: 'jp130 pre-correction review',
  })
  recordResearchMainlineReview(opts)
  const fetcher = jp130SimulationFetcher(fx.root)
  const first = await recordMainlineCorrectionAsync(
    ['--episode', 'ep86', '--status', 'CLOSED_POSITIONS', '--issuance', path.join(fx.root, fx.issRef.path), '--ruling-file', path.join(fx.root, fx.rulingRef.path), '--write'],
    fx.root,
    { now: new Date('2027-01-08T14:30:00+08:00'), fetcher },
  )
  assert.equal(first.backfill_kind, '事後補登')
  const ruling2 = fx.makeRuling('ep86-ruling-2.json', '2027-01-08', 'jp130-review-relay-2')
  const second = await recordMainlineCorrectionAsync(
    ['--episode', 'ep86', '--status', 'CLOSED_POSITIONS', '--issuance', path.join(fx.root, fx.issRef.path), '--ruling-file', path.join(fx.root, ruling2.path), '--supersede', '1', '--write'],
    fx.root,
    { now: new Date('2027-01-08T15:00:00+08:00'), fetcher },
  )
  assert.equal(second.backfill_kind, '事後補登')
  const checked = checkResearchMainlineStrategyState(fx.root, 'ep86')
  assert.equal(checked.review_comparisons[0].signed.cohorts_missed_issuance, 4)
  assert.equal(checked.review_comparisons[0].corrected.cohorts_missed_issuance, 3)
  assert.equal(checked.review_comparisons[0].corrected.cohorts_closed_positions, 1)
  assert.equal(checked.review_comparisons[0].corrected.ties, 1)
})
