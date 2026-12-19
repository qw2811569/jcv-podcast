import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { recordMissedIssuance } from './record-research-mainline-missed.mjs'
import { inspectResearchMainlineJob } from './lib/research-mainline-job.mjs'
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
  const realIndex = Buffer.from(JSON.stringify(withoutEp60(JSON.parse(fs.readFileSync(path.join(realRoot, indexRel))))))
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

function consecutiveMisses(t, count) {
  const { root, options } = fixture(t)
  const episodes = {}
  for (let i = 0; i <= count; i++) {
    const episode = 'ep' + (52 + 2 * i)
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
function reviewInputs(t, omit) {
  const root = consecutiveMisses(t, 4)
  const before = fs.readFileSync(path.join(root, indexRel))
  const index = JSON.parse(before)
  const dir = 'data/strategy-evaluation'
  const suffix = '0001-0004-2026-09-27'
  const evidence = (role, body, ext = 'md') => {
    const rel = `${dir}/reviews/research-mainline-${role}-${suffix}.${ext}`
    fs.writeFileSync(path.join(root, rel), body)
    return { path: rel, sha256: digest(body) }
  }
  fs.mkdirSync(path.join(root, dir, 'reviews'))
  const range = { start_sequence: 1, end_sequence: 4 }
  const signature = { correctness: 10, coverage: 10, regression_safety: 10, decision: 'LGTM', statement: 'fixture' }
  const reviewers = { codex: signature, claude: signature }
  if (omit) delete reviewers[omit]
  const signoff = { contract_version: RESEARCH_MAINLINE_SIGNOFF_CONTRACT, strategy_id: index.strategy_id,
    range, reviewers }
  const review = {
    contract_version: RESEARCH_MAINLINE_REVIEW_CONTRACT, strategy_id: index.strategy_id,
    reviewed_at: '2026-09-27T00:00:00+08:00', range: { ...range, settled_weekly_count: 4 },
    policy_ref: index.active_policy_ref, settlement_refs: index.entries.map(row => row.settlement_ref),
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
