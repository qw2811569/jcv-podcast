// R2 reviewer repro (tmp fixture only; offline runner; no model spend; does not modify reviewed source).
// Question: the owner contract advertises sealResearchCardCompletion() as an optional author hook
// ("author owner 可在研究 child code=0 ... 後呼叫"). Once such a receipt exists, can a *normal, still running
// and later successful* 18:30 author pass get the research owner bound (R1 F1 hijack reopened)?
// Contract under test (brief F1): independent lane must not take over a normal author success flow.
// Run: node --test <this file>
import test from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
const W = process.env.R2_TOOLS ?? new URL('./', import.meta.url).pathname
const { researchFridayFixture } = await import(`${W}/testlib/research-card-integration-fixture.mjs`)
const { prepareSyntheticCardSources } = await import(`${W}/testlib/research-card-model-fixture.mjs`)
const { writeSelectionValidationReport } = await import(`${W}/selection-validation.mjs`)
const { freezeBoundMethods } = await import(`${W}/lib/bound-method-snapshots.mjs`)
const { checkCoworkStaged } = await import(`${W}/check-cowork-staged.mjs`)
const { acquireGuard, releaseGuard } = await import(`${W}/cowork-session-guard.mjs`)
const { promoteAudienceBrief } = await import(`${W}/promote-audience-brief.mjs`)
const { audienceBriefFromValues, CANONICAL_METHOD_DOCS } = await import(`${W}/testlib/audience-brief-fixture.mjs`)
const { currentCanonicalRefs, readCanonicalAudienceVersion } = await import(`${W}/lib/audience-tone-contract.mjs`)
const { runCardJob } = await import(process.env.R3_CARD_RUNNER ?? `${W}/run-podcast-card-job.mjs`)
const { buildCoworkBrief, writeCoworkBrief } = await import(`${W}/build-cowork-brief.mjs`)
const { bindResearchCardOwner } = await import(`${W}/lib/research-card-lane.mjs`)
const { sealResearchCardCompletion } = await import(`${W}/lib/research-card-completion.mjs`)
const sha = x => crypto.createHash('sha256').update(x).digest('hex')

// Same research setup as research-card-dispatch.test.mjs researchReady(), stopping after research success.
function researchSucceeded(t) {
  const f = researchFridayFixture(t)
  const write = (rel, v) => { fs.mkdirSync(path.dirname(path.join(f.root, rel)), { recursive: true }); fs.writeFileSync(path.join(f.root, rel), typeof v === 'string' ? v : JSON.stringify(v, null, 2) + '\n') }
  for (const [rel, v] of Object.entries(CANONICAL_METHOD_DOCS)) write(rel, v)
  prepareSyntheticCardSources(f.root)
  writeSelectionValidationReport({ podcastDir: f.root, episodeArg: 'ep60', now: new Date('2026-10-02T21:00:00+08:00') })
  const brief = buildCoworkBrief({ podcastDir: f.root, episodeArg: 'ep60', phase: 'research', dailyAnalysis: f.daily })
  writeCoworkBrief({ podcastDir: f.root, episodeArg: 'ep60', phase: 'research', brief })
  const bound = sha(fs.readFileSync(path.join(f.root, 'ep60/cowork/brief.research.json')))
  freezeBoundMethods({ podcastDir: f.root, episode: 'ep60', briefSha256: bound })
  write('ep60/cowork/source-freeze.json', { schema_version: 'podcast-source-freeze/v1', episode: 'ep60', brief_research_sha256: bound })
  write('ep60/cowork/staged/research-pack.md', brief.output_contract.required_sections.map(h => `## ${h}\n\n合成離線研究；證據、反證、驗證點。`).join('\n\n'))
  for (const name of ['event-review-verdicts.json', 'event-forward-register.json']) write(`ep60/cowork/staged/${name}`, fs.readFileSync(path.join(f.root, 'ep60', name), 'utf8'))
  assert.equal(checkCoworkStaged({ podcastDir: f.root, episodeArg: 'ep60', phase: 'research' }).ok, true)
  write('ep60/cowork/author-transaction.json', { schema_version: 'podcast-author/v1', episode: 'ep60', window: '18:30', attempt: 1 })
  write('data/author-jobs/ep60/research.log', 'Offline fixture model: research child completed.\n')
  write('data/author-jobs/ep60/writing.log', 'Offline fixture model: writing child completed.\n')
  const guard = acquireGuard({ podcastDirArg: f.root, episodeArg: 'ep60', actor: 'claude-code' })
  const audience = audienceBriefFromValues({ episode_label: 'EP60', audience_version: readCanonicalAudienceVersion(f.root, 60), canonical_refs: currentCanonicalRefs(f.root, 60), carousel_scopes: ['下週族群風向', '每週台股大小事', '上週大小事開獎'] }, { episode: 'ep60', checkpoint: '2026-10-08(Thu) 台股收盤驗證點' })
  audience.carousel_scopes = audience.carousel_scopes.map(scope => scope.scope === '下週族群風向' ? scope : { ...scope, audience_binding: 'override', named_subject: '已發生事件與個股結果', current_conflict: '新聞已發生，股價與獲利未同步', stock_or_financial_payoff: '連回營收與獲利', next_public_checkpoint: '2026-10-08(Thu) 台股收盤對帳' })
  write('ep60/cowork/staged/audience-brief.json', audience)
  assert.equal(promoteAudienceBrief({ podcastDir: f.root, episodeArg: 'ep60', guardToken: guard.token, producers: [{ phase: 'research', attempt: 1, sha256: sha(fs.readFileSync(path.join(f.root, 'ep60/cowork/staged/audience-brief.json'))) }], trigger: 'fixture-research-complete', now: () => new Date('2026-10-02T21:00:00+08:00') }).status, 'PROMOTED')
  // Author research child succeeded at 18:30; author state as written by run-podcast-author-job at that point.
  write('data/author-jobs/ep60/latest.json', { schema_version: 'podcast-author/v1', episode: 'ep60', phase: 'research', window: '18:30', status: 'AUTHORING',
    child: { phase: 'research', group_gone: true, finished_at: '2026-10-02T19:00:00+08:00', code: 0 },
    steps: [{ label: 'author-research', code: 0, group_gone: true, log: 'data/author-jobs/ep60/research.log' }] })
  fs.cpSync(W, path.join(f.root, 'tools'), { recursive: true })
  fs.symlinkSync(path.resolve(W, '../../node_modules'), path.join(f.root, 'node_modules'), 'dir')
  return { ...f, write, guard }
}
const offlineRunner = (seen) => async (file, args, options = {}) => {
  if (path.basename(args[0] ?? '').startsWith('launch-')) { seen.push(path.basename(args.at(-1))); fs.appendFileSync(options.log, 'Offline repro: model not launched, no spend.\n'); return { code: 1, group_gone: true, error: 'offline repro: no model' } }
  const r = spawnSync(file, args, { cwd: options.cwd, encoding: 'utf8', env: options.env }); fs.appendFileSync(options.log, (r.stdout ?? '') + (r.stderr ?? '')); return { code: r.status ?? 1, group_gone: true }
}

test('R2-NEW optional author-research seal must not let the research lane bind during a normal, later successful 18:30 author run', async t => {
  const f = researchSucceeded(t)
  // The advertised optional hook, called by the author while it still holds its guard after the research child.
  await sealResearchCardCompletion({ podcastDir: f.root, episode: 'ep60', guardToken: f.guard.token })
  // Author continues: writing child already exited 0; author is still post-processing (status AUTHORING,
  // guard + transaction marker held) — a normal success path, not a failure.
  const writing = { episode: 'ep60', phase: 'writing', required_inputs: [] }
  f.write('ep60/cowork/brief.writing.json', writing)
  f.write('data/author-jobs/ep60/latest.json', { schema_version: 'podcast-author/v1', episode: 'ep60', phase: 'writing', window: '18:30', status: 'AUTHORING',
    source_sha256: { writing_brief: sha(fs.readFileSync(path.join(f.root, 'ep60/cowork/brief.writing.json'))) },
    child: { phase: 'writing', group_gone: true, finished_at: '2026-10-02T20:10:00+08:00', code: 0 },
    steps: [{ label: 'author-research', code: 0, group_gone: true, log: 'data/author-jobs/ep60/research.log' }, { label: 'author-writing', code: 0, group_gone: true, log: 'data/author-jobs/ep60/writing.log' }] })
  const seen = []
  const tick = await runCardJob({ podcastDir: f.root, workspaceRoot: f.root, now: new Date('2026-10-02T20:12:00+08:00'), diskSpace: () => ({ ok: true }), producerBusy: () => false, runner: offlineRunner(seen) })
  const boundDuringSuccess = fs.existsSync(path.join(f.root, 'data/research-card-jobs/ep60/owner.json'))
  // Author then finishes successfully: closes marker, releases guard; delivery adopts the draft.
  releaseGuard({ podcastDirArg: f.root, episodeArg: 'ep60', token: f.guard.token })
  fs.unlinkSync(path.join(f.root, 'ep60/cowork/author-transaction.json'))
  const done = JSON.parse(fs.readFileSync(path.join(f.root, 'data/author-jobs/ep60/latest.json'))); done.status = 'SELF_REVIEWED_DRAFT'
  f.write('data/author-jobs/ep60/latest.json', done)
  f.write('ep60/draft.md', '# EP60 adopted draft (fixture)\n')
  const after = await runCardJob({ podcastDir: f.root, workspaceRoot: f.root, check: true, runner: async () => assert.fail('check cannot spend') })
  t.diagnostic(JSON.stringify({ tick_status: tick.status, tick_lane: tick.research_lane?.status, tick_error: tick.research_lane?.error, launches: seen, boundDuringSuccess,
    after_status: after.status, after_lane: after.research_lane?.status ?? null, after_blocker: after.full_episode_blocker ?? null }))
  assert.deepEqual({ research_owner_bound_during_normal_success: boundDuringSuccess, full_lane_reachable_after_success: !after.research_lane },
    { research_owner_bound_during_normal_success: false, full_lane_reachable_after_success: true })
})

test('R2-NEW control: same running/successful author state without the optional seal does not bind', async t => {
  const f = researchSucceeded(t)
  f.write('ep60/cowork/brief.writing.json', { episode: 'ep60', phase: 'writing', required_inputs: [] })
  f.write('data/author-jobs/ep60/latest.json', { schema_version: 'podcast-author/v1', episode: 'ep60', phase: 'writing', window: '18:30', status: 'AUTHORING',
    source_sha256: { writing_brief: sha(fs.readFileSync(path.join(f.root, 'ep60/cowork/brief.writing.json'))) },
    child: { phase: 'writing', group_gone: true, finished_at: '2026-10-02T20:10:00+08:00', code: 0 },
    steps: [{ label: 'author-research', code: 0, group_gone: true, log: 'data/author-jobs/ep60/research.log' }, { label: 'author-writing', code: 0, group_gone: true, log: 'data/author-jobs/ep60/writing.log' }] })
  const seen = []
  const tick = await runCardJob({ podcastDir: f.root, workspaceRoot: f.root, now: new Date('2026-10-02T20:12:00+08:00'), diskSpace: () => ({ ok: true }), producerBusy: () => false, runner: offlineRunner(seen) })
  releaseGuard({ podcastDirArg: f.root, episodeArg: 'ep60', token: f.guard.token })
  t.diagnostic(JSON.stringify({ tick_status: tick.status, tick_lane: tick.research_lane?.status, tick_error: tick.research_lane?.error, launches: seen }))
  assert.equal(fs.existsSync(path.join(f.root, 'data/research-card-jobs/ep60/owner.json')), false)
  assert.deepEqual(seen, [])
})

 test('R3 L1 guard lease write failure releases only the acquired session guard',async t=>{
 const f=researchSucceeded(t)
 await sealResearchCardCompletion({podcastDir:f.root,episode:'ep60',guardToken:f.guard.token})
 f.write('data/author-jobs/ep60/latest.json',{schema_version:'podcast-author/v1',episode:'ep60',status:'AUTHOR_CHILD_FAILED',window:'18:30',phase:'writing',child:{phase:'writing',group_gone:true,finished_at:'2026-10-02T22:00:00+08:00'}})
 releaseGuard({podcastDirArg:f.root,episodeArg:'ep60',token:f.guard.token})
 const original=fs.writeFileSync
 fs.writeFileSync=(file,...args)=>{if(String(file)===path.join(f.root,'data/research-card-jobs/ep60/guard-lease.json'))throw Object.assign(Error('fixture ENOSPC'),{code:'ENOSPC'});return original(file,...args)}
 try {const result=await runCardJob({podcastDir:f.root,episodeArg:'ep60',now:new Date('2026-10-03T00:30:00+08:00')});assert.equal(result.research_lane.status,'INPUT_BLOCKED')}finally{fs.writeFileSync=original}
 const guard=acquireGuard({podcastDirArg:f.root,episodeArg:'ep60',actor:'code'})
 releaseGuard({podcastDirArg:f.root,episodeArg:'ep60',token:guard.token})
 })

for (const scenario of ['dead-owner', 'live-same-process-owner', 'wrong-token']) {
  test(`guard lease recovery: ${scenario}`, async t => {
    const f = researchSucceeded(t)
    await sealResearchCardCompletion({ podcastDir: f.root, episode: 'ep60', guardToken: f.guard.token })
    f.write('data/author-jobs/ep60/latest.json', { schema_version: 'podcast-author/v1', episode: 'ep60', status: 'AUTHOR_CHILD_FAILED', window: '18:30', phase: 'writing', child: { phase: 'writing', group_gone: true, finished_at: '2026-10-02T22:00:00+08:00' } })
    releaseGuard({ podcastDirArg: f.root, episodeArg: 'ep60', token: f.guard.token })
    const held = acquireGuard({ podcastDirArg: f.root, episodeArg: 'ep60', actor: 'code' })
    bindResearchCardOwner(f.root, 'ep60')
    const leaseFile = path.join(f.root, 'data/research-card-jobs/ep60/guard-lease.json')
    const pid = scenario === 'live-same-process-owner' ? process.pid : spawnSync(process.execPath, ['-e', '0']).pid
    const token = scenario === 'wrong-token' ? crypto.randomUUID() : held.token
    fs.writeFileSync(leaseFile, JSON.stringify({ pid, token }) + '\n', { flag: 'wx', mode: 0o600 })
    const before = fs.readFileSync(leaseFile)
    const seen = []
    const tick = await runCardJob({ podcastDir: f.root, workspaceRoot: f.root, episodeArg: 'ep60', now: new Date('2026-10-03T00:30:00+08:00'), diskSpace: () => ({ ok: true }), producerBusy: () => false, runner: offlineRunner(seen) })
    if (scenario === 'dead-owner') {
      assert.equal(fs.existsSync(leaseFile), false)
      assert.ok(fs.existsSync(path.join(f.root, 'ep60/cowork/.session-lock-released', held.token, 'owner')), 'dead owner guard must be archived by the real releaseGuard')
      assert.doesNotMatch(String(tick.research_lane?.error ?? ''), /before initialization/u)
    } else {
      assert.equal(fs.existsSync(leaseFile), true, 'a live owner or unmatched token must retain the lease')
      assert.deepEqual(fs.readFileSync(leaseFile), before)
      assert.deepEqual(seen, [])
      // Releasing with the original token proves another owner was not replaced.
      releaseGuard({ podcastDirArg: f.root, episodeArg: 'ep60', token: held.token })
    }
  })
}

for (const scenario of ['null', 'missing', 'string', 'float', 'out-of-range', 'zero', 'negative', 'EPERM', 'EIO', 'writer-owner-missing', 'writer-null-owner', 'writer-null', 'writer-missing', 'writer-string', 'writer-float', 'writer-out-of-range', 'writer-EPERM', 'writer-EIO']) {
  test(`persistent admission unknown PID holds guard: ${scenario}`, async t => {
    const f = researchSucceeded(t)
    await sealResearchCardCompletion({ podcastDir: f.root, episode: 'ep60', guardToken: f.guard.token })
    f.write('data/author-jobs/ep60/latest.json', { schema_version: 'podcast-author/v1', episode: 'ep60', status: 'AUTHOR_CHILD_FAILED', window: '18:30', phase: 'writing', child: { phase: 'writing', group_gone: true, finished_at: '2026-10-02T22:00:00+08:00' } })
    releaseGuard({ podcastDirArg: f.root, episodeArg: 'ep60', token: f.guard.token })
    const held = acquireGuard({ podcastDirArg: f.root, episodeArg: 'ep60', actor: 'code' })
    bindResearchCardOwner(f.root, 'ep60')
    const deadPid = spawnSync(process.execPath, ['-e', '0']).pid
    const kind = scenario.replace('writer-', '')
    const writer = scenario.startsWith('writer-')
    const writerPid = spawnSync(process.execPath, ['-e', '0']).pid
    const targetPid = writer ? writerPid : deadPid
    const values = { null: null, string: 'abc', float: 1.5, 'out-of-range': 2 ** 31, zero: 0, negative: -1, EPERM: targetPid, EIO: targetPid }
    const metadata = kind === 'missing' ? {} : { pid: values[kind] }
    const leaseFile = path.join(f.root, 'data/research-card-jobs/ep60/guard-lease.json')
    const writerFile = path.join(f.root, 'data/card-jobs/ep60/.worker-lock/owner.json')
    f.write('data/research-card-jobs/ep60/guard-lease.json', { ...(writer ? { pid: deadPid } : metadata), token: held.token })
    if (scenario === 'writer-owner-missing') fs.mkdirSync(path.dirname(writerFile), { recursive: true })
    else if (writer) f.write('data/card-jobs/ep60/.worker-lock/owner.json', kind === 'null-owner' ? null : { ...metadata, started_at: '2026-10-02T22:00:00+08:00', lease: 'a'.repeat(64) })
    const before = fs.readFileSync(leaseFile)
    const writerBefore = writer && fs.existsSync(writerFile) ? fs.readFileSync(writerFile) : null
    const seen = []
    const kill = process.kill
    if (['EPERM', 'EIO'].includes(kind)) process.kill = (pid, signal) => {
      if (pid === targetPid) throw Object.assign(Error(`fixture ${kind}`), { code: kind })
      return kill(pid, signal)
    }
    try {
      for (let i = 0; i < 2; i++) {
        const tick = await runCardJob({ podcastDir: f.root, workspaceRoot: f.root, episodeArg: 'ep60', now: new Date('2026-10-03T00:30:00+08:00'), diskSpace: () => ({ ok: true }), producerBusy: () => false, runner: offlineRunner(seen) })
        assert.ok(fs.existsSync(leaseFile), 'unknown owner must retain guard lease')
        assert.deepEqual(fs.readFileSync(leaseFile), before, 'unknown owner must retain exact lease bytes')
        assert.equal(tick.research_lane?.status, 'PROCESS_WAITING', JSON.stringify(tick))
        if (writerBefore) assert.deepEqual(fs.readFileSync(writerFile), writerBefore)
        else if (writer) assert.equal(fs.existsSync(writerFile), false)
        assert.deepEqual(seen, [], 'unknown owner must never launch a model')
      }
    } finally { process.kill = kill }
    // Original capability still owns the session; tests never remove a session lock.
    releaseGuard({ podcastDirArg: f.root, episodeArg: 'ep60', token: held.token })
  })
}
