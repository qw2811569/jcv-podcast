import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import crypto from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { productionCost } from './report-podcast-production-cost.mjs'

test('reports known calls without calling missing historical usage zero', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'podcast-cost-'))
  try {
    const write = (lane, state) => {
      const dir = path.join(root, 'data', lane, 'ep58')
      fs.mkdirSync(dir, { recursive: true })
      fs.writeFileSync(path.join(dir, 'latest.json'), JSON.stringify(state))
    }
    write('author-jobs', { status: 'DONE', attempt: 1, model_usage_history: [
      { attempt: 1, phase: 'research', usage: { status: 'RECORDED', duration_ms: 1200, total_cost_usd: 0.3, prompt_tokens_including_cache: 100, output_tokens: 20 } },
    ] })
    write('delivery-jobs', { status: 'REVIEWED', attempts: 2, model_usage_history: [
      { attempt: 1, label: 'codex-review', duration_ms: 1000, usage: { source: 'codex-cli-trailer', total_tokens: 75 } },
      { attempt: 2, label: 'claude-final-review', duration_ms: 2000 },
    ] })
    write('card-jobs', { status: 'DONE', attempts: 1, model_usage_history: [
      { attempt: 1, label: 'claude-card-review', duration_ms: 500, usage_status: 'recorded',
        usage: { source: 'claude-cli-result', total_cost_usd: 0.1, prompt_tokens_including_cache: 60, output_tokens: 10 } },
    ] })
    const result = productionCost(root, 'ep58')
    assert.equal(result.measured_model_calls, 4)
    assert.equal(result.known_cost_usd, 0.4)
    assert.equal(result.total_cost_usd, null)
    assert.equal(result.known_model_duration_ms, 4700)
    assert.deepEqual(Object.fromEntries(['author', 'delivery', 'cards'].map(lane => { const value = result.lanes[lane]; return [lane, [value.started_model_calls, value.known_model_duration_ms, value.missing_usage_calls, value.known_cost_usd]] })), {
      author: [1, 1200, 0, 0.3], delivery: [2, 3000, 1, null], cards: [1, 500, 0, 0.1],
    })
    assert.deepEqual(result.legacy_unmeasured_lanes, [])
    assert.equal(result.missing_usage_calls, 1)
    assert.equal(result.known_tokens.claude_prompt_including_cache, 160)
    assert.equal(result.known_tokens.codex_total, 75)
  } finally { fs.rmSync(root, { recursive: true, force: true }) }
})

const digest = data => crypto.createHash('sha256').update(data).digest('hex')
function fixture(t, episode = 'ep65') {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'podcast-cost-cli-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const write = (relative, value) => {
    const file = path.join(root, relative); fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, typeof value === 'string' || Buffer.isBuffer(value) ? value : JSON.stringify(value))
  }
  // Run the actual CLI, resolving its normal ROOT to this isolated receipt tree.
  for (const file of ['report-podcast-production-cost.mjs', 'lib/production-cost-evidence.mjs']) {
    write(`tools/${file}`, fs.readFileSync(path.join(import.meta.dirname, file)))
  }
  const cli = (...args) => {
    const run = spawnSync(process.execPath, [path.join(root, 'tools/report-podcast-production-cost.mjs'), ...args], { encoding: 'utf8', timeout: 10000 })
    assert.equal(run.error, undefined)
    return { ...run, result: run.stdout.trim() ? JSON.parse(run.stdout) : null }
  }
  return { root, episode, write, cli }
}

function measuredJobs(f) {
  for (const [directory, label] of [['author-jobs', 'research'], ['delivery-jobs', 'claude-review'], ['card-jobs', 'claude-card-review']]) {
    f.write(`data/${directory}/${f.episode}/latest.json`, { episode: f.episode, status: 'DONE', attempts: 1,
      started_at: '2026-10-23T08:00:00Z', finished_at: '2026-10-23T08:00:20Z', model_usage_history: [{ attempt: 1, phase: label, label,
        duration_ms: 2000, usage_status: 'recorded', usage: { status: 'RECORDED', source: 'claude-cli-result', duration_ms: 1000, total_cost_usd: 0.1 } }] })
  }
}

function mainline(f, stages, extra = {}) {
  f.write(`data/mainline-jobs/${f.episode}/state.json`, { contract_version: 'research-mainline-job-state-v0',
    window_key: 'same-window', runs: [{ at: '2026-10-23T08:00:00Z', gate: 'READY' }], stages,
    last_status: 'MODEL_STAGE_FAILED', last_next_action: '保留原件；等待具體缺件', updated_at: '2026-10-23T08:01:00Z', ...extra })
}

function appOriginal(f, revision = 0) {
  const manifest = { schema: 'jcv-ep65-app-intake/1', episode: 'ep65', candidate: 'B', revision,
    subject_sha256: String(revision + 1).repeat(64), submission_sha256: String(revision + 3).repeat(64), package_sha256: 'a'.repeat(64),
    received_at: '2026-10-23T08:02:00Z', status: 'RECEIVED_UNREVIEWED',
    provenance: { status: 'CLAUDE_APP_DECLARED_NOT_INDEPENDENTLY_VERIFIED', exported_at: '2026-10-23T08:01:00Z' } }
  f.write(`data/ep65-flow/app-intake/received/r${revision}/manifest.json`, manifest)
  return manifest
}

test('real CLI projects all available lanes with receipt hashes and separated time bases', t => {
  const f = fixture(t); measuredJobs(f)
  mainline(f, {
    codex_memo: { attempts: [{ started_at: '2026-10-23T08:00:00Z', finished_at: '2026-10-23T08:00:04Z', code: 0 }] },
    claude_memo: { attempts: [{ started_at: '2026-10-23T08:00:02Z', finished_at: '2026-10-23T08:00:06Z', code: 1 }] },
  })
  const original = appOriginal(f)
  f.write('data/ep65-flow/state.json', { schema: 'ep65-flow-state/1', packageSha: 'a'.repeat(64), candidates: {
    B: { relative: `candidates/B/r0-${original.subject_sha256}`, checks: { status: 'NOT_RUN' } },
  } })
  f.write(`data/ep65-flow/candidates/B/r0-${original.subject_sha256}/manifest.json`, original)
  const { status, result } = f.cli(f.episode)
  assert.equal(status, 0)
  assert.equal(result.coverage_version, 2)
  assert.equal(result.measured_model_calls, 5)
  assert.equal(result.known_cost_usd, 0.3)
  assert.equal(result.total_cost_usd, null)
  assert.equal(result.known_provider_model_duration_ms, 1000)
  assert.equal(result.known_parent_model_attempt_duration_ms, 12000)
  assert.equal(result.lanes.research_mainline.known_model_duration_ms, 8000)
  assert.equal(result.lanes.research_mainline.recorded_model_attempts, 2)
  assert.equal(result.lanes.research_mainline.native_billable_model_calls, null)
  assert.equal(result.lanes.research_mainline.timing.model_parent_active_union_ms, 6000)
  assert.equal(result.pipeline_wall_duration_ms, null)
  assert.equal(result.waiting_duration_ms, null)
  assert.equal(result.native_app_model_duration_ms, null)
  assert.equal(result.lanes.app_B.submissions.length, 1)
  assert.equal(result.lanes.app_B.submissions[0].also_observed_in.length, 1)
  assert.equal(result.lanes.app_B.submissions[0].export_to_intake.duration_ms, 60000)
  assert.equal(result.lanes.app_B.started_model_calls, 0)
  assert.equal(result.lanes.app_B.model_call_count_status, 'UNKNOWN')
  assert.equal(result.lanes.app_B.known_cost_usd, null)
  assert.ok(result.unknown_model_call_count_lanes.includes('research_mainline'))
  assert.equal(result.lanes.research_mainline.timing.waiting.next_action, '保留原件；等待具體缺件')
  for (const lane of ['author', 'delivery', 'cards', 'research_mainline']) {
    for (const call of result.lanes[lane].calls) {
      const raw = fs.readFileSync(path.join(f.root, call.evidence.path))
      assert.equal(call.evidence.sha256, digest(raw))
      assert.ok(call.evidence.json_pointer.startsWith('/'))
    }
  }
})

test('real CLI missing B retains unknown usage and exact next evidence without inventing zero', t => {
  const f = fixture(t); measuredJobs(f)
  f.write('episode-registry.json', { episodes: { ep65: { slot_type: 'wed' } } })
  const { status, result } = f.cli(f.episode)
  assert.equal(status, 0)
  assert.equal(result.lanes.research_mainline.status, 'NOT_APPLICABLE')
  assert.equal(result.lanes.app_B.status, 'NO_RECEIPT')
  assert.ok(result.lanes.app_B.sources.some(row => row.path === 'data/ep65-flow/app-intake/received/r0/manifest.json' && row.status === 'MISSING'))
  assert.equal(result.lanes.app_B.gaps[0].code, 'APP_NATIVE_USAGE_UNKNOWN')
  assert.ok(result.lanes.app_B.gaps[0].next_evidence.includes('原生 usage'))
  assert.ok(result.incomplete_usage_lanes.includes('app_B'))
  assert.equal(result.known_cost_usd, 0.3)
  assert.equal(result.total_cost_usd, null)
})

test('real CLI preserves usable lanes when JSON, shape and numbers are partly damaged', t => {
  const f = fixture(t); measuredJobs(f)
  f.write('data/delivery-jobs/ep65/latest.json', '{bad json')
  f.write('data/card-jobs/ep65/latest.json', { status: 'DONE', attempts: 1, model_usage_history: [null,
    { label: 'broken', attempt: 1, duration_ms: -2, usage: { total_cost_usd: -0.8 } },
    { label: 'real', attempt: 1, duration_ms: 3, usage: { source: 'claude-cli-result', total_cost_usd: 0.2 } }] })
  mainline(f, { codex_memo: { attempts: 'broken' }, claude_memo: { attempts: [{ started_at: '2026-10-23T08:00:01Z', finished_at: '2026-10-23T08:00:00Z' }] } })
  f.write('data/ep65-flow/state.json', [])
  const { status, result } = f.cli(f.episode)
  assert.equal(status, 0)
  assert.equal(result.known_cost_usd, 0.3)
  assert.equal(result.lanes.delivery.status, 'PARTIAL_RECEIPT')
  assert.equal(result.lanes.delivery.issues[0].code, 'RECEIPT_INVALID_JSON')
  assert.ok(result.lanes.cards.issues.some(row => row.code === 'USAGE_ENTRY_SHAPE_INVALID'))
  assert.ok(result.lanes.cards.issues.some(row => row.code === 'USAGE_NUMBER_INVALID'))
  assert.ok(result.lanes.research_mainline.issues.some(row => row.code === 'MAINLINE_STAGE_SHAPE_INVALID'))
  assert.ok(result.lanes.research_mainline.issues.some(row => row.code === 'MAINLINE_ATTEMPT_TIME_INVALID'))
  assert.equal(result.lanes.app_B.status, 'PARTIAL_RECEIPT')
  assert.equal(result.total_cost_usd, null)
})

test('partial rerun reads cumulative histories once, retains real repeated invocations and unknown prior work', t => {
  const f = fixture(t)
  mainline(f, { codex_memo: { attempts: [
    { started_at: '2026-10-23T08:00:00Z', finished_at: '2026-10-23T08:00:01Z', code: 1 },
    { started_at: '2026-10-23T08:00:02Z', finished_at: '2026-10-23T08:00:03Z', code: 0 },
  ] }, claude_memo: { attempts: [], done: true, adopted: true } }, { runs: [1, 2, 3, 4].map(n => ({ at: `2026-10-23T08:00:0${n}Z`, gate: 'READY' })) })
  f.write('data/delivery-jobs/ep65/latest.json', { status: 'REVIEWED', attempts: 1, model_usage_history: [
    { label: 'claude-review', attempt: 1, duration_ms: 2, usage: { total_cost_usd: 0.1 } },
    { label: 'claude-review', attempt: 1, duration_ms: 3, usage: { total_cost_usd: 0.2 } },
  ] })
  const files = ['data/mainline-jobs/ep65/state.json', 'data/delivery-jobs/ep65/latest.json']
  const before = files.map(file => digest(fs.readFileSync(path.join(f.root, file))))
  const first = f.cli(f.episode), second = f.cli(f.episode)
  assert.equal(first.status, 0); assert.equal(second.status, 0)
  assert.deepEqual(first.result, second.result)
  assert.equal(first.result.measured_model_calls, 4)
  assert.equal(first.result.lanes.research_mainline.scheduler_observations, 4)
  assert.equal(first.result.lanes.research_mainline.adopted_stages_with_unmeasured_prior_work.length, 1)
  assert.equal(first.result.known_cost_usd, 0.3)
  assert.equal(first.result.total_cost_usd, null)
  assert.deepEqual(files.map(file => digest(fs.readFileSync(path.join(f.root, file)))), before)
})

test('Pi C07: real CLI preserves known costs but rejects middle and tail attempt gaps without deleting real calls', t => {
  const f = fixture(t, 'ep66')
  f.write('episode-registry.json', { episodes: { ep66: { slot_type: 'wed' } } })
  for (const directory of ['author-jobs', 'card-jobs']) f.write(`data/${directory}/ep66/latest.json`, { attempts: 0, model_usage_history: [] })
  const call = (attempt, cost) => ({ attempt, label: 'claude-review', duration_ms: 2,
    usage_status: 'recorded', usage: { source: 'claude-cli-result', total_cost_usd: cost } })
  for (const [history, known, missing] of [
    [[call(1, 0.1), call(3, 0.3)], 0.4, [{ first: 2, last: 2 }]],
    [[call(1, 0.1), call(2, 0.2)], 0.3, [{ first: 3, last: 3 }]],
  ]) {
    f.write('data/delivery-jobs/ep66/latest.json', { attempts: 3, model_usage_history: history })
    const { status, result } = f.cli('ep66')
    assert.equal(status, 0)
    assert.equal(result.known_cost_usd, known)
    assert.equal(result.total_cost_usd, null)
    assert.equal(result.lanes.delivery.usage_complete, false)
    assert.ok(result.lanes.delivery.issues.some(row => row.code === 'ATTEMPT_HISTORY_GAP'))
    assert.deepEqual(result.lanes.delivery.attempt_coverage.missing_attempt_ranges, missing)
  }
  f.write('data/delivery-jobs/ep66/latest.json', { attempts: 3, model_usage_history: [call(1, 0.1), call(1, 0.05), call(2, 0.2), call(3, 0.3)] })
  const complete = f.cli('ep66').result
  assert.equal(complete.total_cost_usd, 0.65)
  assert.equal(complete.lanes.delivery.started_model_calls, 4)
  assert.deepEqual(complete.lanes.delivery.attempt_coverage.missing_attempt_ranges, [])
  // A Code repair can reset the current budget but must keep the cumulative calls.
  f.write('data/delivery-jobs/ep66/latest.json', { attempts: 1, repair_of: { attempts: 2 }, model_usage_history: [call(1, 0.1), call(2, 0.2), call(1, 0.3)] })
  const repaired = f.cli('ep66').result
  assert.equal(repaired.total_cost_usd, 0.6)
  assert.equal(repaired.lanes.delivery.started_model_calls, 3)
})

test('Pi C07: real CLI exempts only verified inherited attempt prefix and still detects a new scoped gap', t => {
  const f = fixture(t, 'ep66')
  f.write('episode-registry.json', { episodes: { ep66: { slot_type: 'wed' } } })
  for (const directory of ['author-jobs', 'delivery-jobs']) f.write(`data/${directory}/ep66/latest.json`, { attempts: 0, model_usage_history: [] })
  const legacy = 'data/card-jobs/ep66/latest.json'
  f.write(legacy, { attempts: 1, model_usage_history: [{ attempt: 1, label: 'claude-card-production', usage_status: 'not_started' }] })
  const ref = { path: legacy, sha256: digest(fs.readFileSync(path.join(f.root, legacy))) }
  const call = attempt => ({ attempt, label: 'codex-card-review', usage_status: 'recorded', duration_ms: 3, usage: { total_cost_usd: attempt / 10 } })
  f.write('data/research-card-jobs/ep66/latest.json', { attempts: 3, inherited_attempts: 1, legacy_accounting_ref: ref,
    model_usage_history: [call(3)] })
  const gap = f.cli('ep66').result
  assert.equal(gap.known_cost_usd, 0.3)
  assert.equal(gap.total_cost_usd, null)
  assert.deepEqual(gap.lanes.research_cards.attempt_coverage.missing_attempt_ranges, [{ first: 2, last: 2 }])
  f.write('data/research-card-jobs/ep66/latest.json', { attempts: 3, inherited_attempts: 1, legacy_accounting_ref: ref,
    model_usage_history: [call(2), call(3)] })
  const complete = f.cli('ep66').result
  assert.equal(complete.total_cost_usd, 0.5)
  assert.equal(complete.lanes.research_cards.legacy_unmeasured, false)
  assert.equal(complete.measured_model_calls, 2)
  assert.equal(complete.not_started_calls, 1)
  assert.deepEqual(complete.lanes.research_cards.attempt_coverage.missing_attempt_ranges, [])
})

test('Pi C07: real CLI groups B by episode subject and preserves conflicting revision submission observations', t => {
  const f = fixture(t)
  const initial = appOriginal(f, 0), revised = { ...appOriginal(f, 1), subject_sha256: initial.subject_sha256 }
  f.write('data/ep65-flow/app-intake/received/r1/manifest.json', revised)
  f.write('data/ep65-flow/state.json', { schema: 'ep65-flow-state/1', packageSha: 'a'.repeat(64), candidates: {
    B: { relative: `candidates/B/r1-${initial.subject_sha256}` },
  } })
  f.write(`data/ep65-flow/candidates/B/r1-${initial.subject_sha256}/manifest.json`, revised)
  const { status, result } = f.cli(f.episode)
  assert.equal(status, 0)
  const app = result.lanes.app_B
  assert.equal(app.submissions.length, 1)
  assert.equal(app.submission_grouping, 'episode_and_subject_sha256')
  assert.equal(app.status, 'PARTIAL_RECEIPT')
  assert.ok(app.issues.some(row => row.code === 'APP_SUBJECT_IDENTITY_CONFLICT'))
  const subject = app.submissions[0]
  assert.equal(subject.episode, 'ep65')
  assert.equal(subject.subject_sha256, initial.subject_sha256)
  assert.deepEqual(subject.observations.map(row => row.revision), [0, 1, 1])
  assert.deepEqual(subject.observations.map(row => row.submission_sha256), [initial.submission_sha256, revised.submission_sha256, revised.submission_sha256])
  for (const observation of subject.observations) {
    assert.equal(observation.evidence.sha256, digest(fs.readFileSync(path.join(f.root, observation.evidence.path))))
    assert.equal(observation.export_to_intake.duration_ms, 60000)
  }
  assert.equal(app.started_model_calls, 0)
  assert.equal(app.known_cost_usd, null)
  assert.equal(result.total_cost_usd, null)
  // Distinct real revision subjects remain two subject groups, with no identity conflict.
  const validRevised = appOriginal(f, 1)
  f.write('data/ep65-flow/state.json', { schema: 'ep65-flow-state/1', packageSha: 'a'.repeat(64), candidates: {} })
  const distinct = f.cli(f.episode).result.lanes.app_B
  assert.equal(distinct.submissions.length, 2)
  assert.equal(distinct.submissions[1].subject_sha256, validRevised.subject_sha256)
  assert.equal(distinct.issues.length, 0)
})

test('Pi C07: real CLI retains a valid four-second mainline attempt when scheduler runs has wrong shape', t => {
  const f = fixture(t, 'ep66')
  mainline(f, { codex_memo: { attempts: [{ started_at: '2026-10-23T08:00:00Z', finished_at: '2026-10-23T08:00:04Z', code: 0 }] } }, { runs: {} })
  const { status, result } = f.cli(f.episode)
  assert.equal(status, 0)
  const lane = result.lanes.research_mainline
  assert.equal(lane.recorded_model_attempts, 1)
  assert.equal(lane.known_parent_model_attempt_duration_ms, 4000)
  assert.equal(lane.timing.model_parent_active_union_ms, 4000)
  assert.equal(lane.scheduler_observations, null)
  assert.equal(lane.status, 'PARTIAL_RECEIPT')
  assert.ok(lane.issues.some(row => row.code === 'MAINLINE_RUN_SHAPE_INVALID' && row.json_pointer === '/runs'))
  assert.equal(lane.calls[0].evidence.json_pointer, '/stages/codex_memo/attempts/0')
  assert.equal(lane.calls[0].evidence.sha256, digest(fs.readFileSync(path.join(f.root, lane.calls[0].evidence.path))))
  assert.equal(lane.calls[0].cost_usd, null)
  assert.equal(lane.native_billable_model_calls, null)
  assert.equal(lane.usage_complete, false)
  assert.equal(result.total_cost_usd, null)
})

test('wrong episode and unsafe receipt references cannot enter known cost; CLI argument errors remain failures', t => {
  const f = fixture(t)
  f.write('data/author-jobs/ep65/latest.json', { episode: 'ep64', status: 'DONE', model_usage_history: [{ usage: { total_cost_usd: 100 } }] })
  f.write('data/ep65-flow/state.json', { schema: 'ep65-flow-state/1', packageSha: 'a'.repeat(64), candidates: { B: { relative: '../../outside' } } })
  const result = f.cli(f.episode).result
  assert.equal(result.known_cost_usd, null)
  assert.equal(result.lanes.author.issues[0].code, 'RECEIPT_EPISODE_MISMATCH')
  assert.ok(result.lanes.app_B.issues.some(row => row.code === 'APP_CANDIDATE_PATH_INVALID'))
  assert.equal(f.cli('../ep65').status, 1)
  assert.equal(f.cli().status, 2)
})

test('receipt-only reporting rejects symlinks and keeps invalid app timing and absent mainline unknown', t => {
  const f = fixture(t); measuredJobs(f)
  fs.unlinkSync(path.join(f.root, 'data/delivery-jobs/ep65/latest.json'))
  fs.symlinkSync(path.join(f.root, 'data/author-jobs/ep65/latest.json'), path.join(f.root, 'data/delivery-jobs/ep65/latest.json'))
  const original = appOriginal(f)
  f.write('data/ep65-flow/app-intake/received/r0/manifest.json', { ...original, received_at: '2026-10-23T07:00:00Z' })
  const { status, result } = f.cli(f.episode)
  assert.equal(status, 0)
  assert.equal(result.known_cost_usd, 0.2)
  assert.equal(result.lanes.delivery.issues[0].code, 'UNSAFE_RECEIPT_PATH')
  assert.equal(result.lanes.app_B.submissions[0].export_to_intake.duration_ms, null)
  assert.ok(result.lanes.app_B.issues.some(row => row.code === 'APP_TRANSPORT_TIME_UNKNOWN'))
  assert.equal(result.lanes.research_mainline.model_call_count_status, 'PARTIAL_OR_UNKNOWN')
  assert.ok(result.unknown_model_call_count_lanes.includes('research_mainline'))
  assert.equal(result.total_cost_usd, null)
})

test('missing episode and malformed episode fail honestly', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'podcast-cost-'))
  try {
    assert.equal(productionCost(root, 'ep58').measured_model_calls, 0)
    assert.equal(productionCost(root, 'ep58').lanes.author.status, 'NO_RECEIPT')
    assert.equal(productionCost(root, 'ep58').lanes.author.started_model_calls, 0)
    assert.equal(productionCost(root, 'ep58').total_cost_usd, null)
    assert.throws(() => productionCost(root, '../ep58'), /EPISODE_INVALID/u)
  } finally { fs.rmSync(root, { recursive: true, force: true }) }
})

test('pre-telemetry attempts stay explicitly unmeasured', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'podcast-cost-'))
  try {
    const dir = path.join(root, 'data', 'delivery-jobs', 'ep57')
    fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(path.join(dir, 'latest.json'), JSON.stringify({ status: 'REPAIR_REQUIRED', attempts: 2 }))
    const result = productionCost(root, 'ep57')
    assert.deepEqual(result.legacy_unmeasured_lanes, ['delivery'])
    assert.equal(result.total_cost_usd, null)
  } finally { fs.rmSync(root, { recursive: true, force: true }) }
})

test('a migrated history containing only attempt two cannot erase attempt one', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'podcast-cost-'))
  try {
    const dir = path.join(root, 'data', 'delivery-jobs', 'ep58')
    fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(path.join(dir, 'latest.json'), JSON.stringify({ status: 'REVIEWED', attempts: 2,
      model_usage_history: [{ attempt: 2, label: 'claude-review', usage_status: 'recorded',
        usage: { source: 'claude-cli-result', total_cost_usd: 0.2 } }] }))
    assert.deepEqual(productionCost(root, 'ep58').legacy_unmeasured_lanes, ['delivery'])
    assert.equal(productionCost(root, 'ep58').total_cost_usd, null)
  } finally { fs.rmSync(root, { recursive: true, force: true }) }
})

test('in-flight children and launch failures are not charged as completed calls', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'podcast-cost-'))
  try {
    const dir = path.join(root, 'data', 'delivery-jobs', 'ep58')
    fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(path.join(dir, 'latest.json'), JSON.stringify({ status: 'REVIEW_PROCESS_WAITING', attempts: 1,
      active_child: { pid: 123 }, model_usage_history: [
        { attempt: 1, label: 'claude-review', usage_status: 'not_started', duration_ms: 5 },
      ] }))
    const result = productionCost(root, 'ep58')
    assert.deepEqual(result.in_flight_unmeasured_lanes, ['delivery'])
    assert.equal(result.not_started_calls, 1)
    assert.equal(result.measured_model_calls, 0)
    assert.equal(result.missing_usage_calls, 0)
    assert.equal(result.total_cost_usd, null)
  } finally { fs.rmSync(root, { recursive: true, force: true }) }
})
