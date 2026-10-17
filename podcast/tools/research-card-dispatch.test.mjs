// R1 reviewer repro (tmp fixture only; offline; no model spend; does not modify reviewed source).
// Run: node --test <this file>
// Each test asserts the CONTRACT the brief requires; a failure is the counterexample.
import test from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'

// R1_TOOLS lets the same repro run on the pinned snapshot tree (bugfix-cards-implementation2-review-r1-pinned overlaid on a tmp copy).
const W = process.env.R1_TOOLS ?? new URL('./', import.meta.url).pathname
const { researchFridayFixture } = await import(`${W}/testlib/research-card-integration-fixture.mjs`)
const { prepareSyntheticCardSources } = await import(`${W}/testlib/research-card-model-fixture.mjs`)
const { writeSelectionValidationReport } = await import(`${W}/selection-validation.mjs`)
const { freezeBoundMethods } = await import(`${W}/lib/bound-method-snapshots.mjs`)
const { checkCoworkStaged } = await import(`${W}/check-cowork-staged.mjs`)
const { acquireGuard, releaseGuard } = await import(`${W}/cowork-session-guard.mjs`)
const { promoteAudienceBrief } = await import(`${W}/promote-audience-brief.mjs`)
const { audienceBriefFromValues, CANONICAL_METHOD_DOCS } = await import(`${W}/testlib/audience-brief-fixture.mjs`)
const { currentCanonicalRefs, readCanonicalAudienceVersion } = await import(`${W}/lib/audience-tone-contract.mjs`)
const { runCardJob } = await import(`${W}/run-podcast-card-job.mjs`)
const { buildCoworkBrief, writeCoworkBrief } = await import(`${W}/build-cowork-brief.mjs`)
const sha = x => crypto.createHash('sha256').update(x).digest('hex')

// Same research setup as research-card-integration.test.mjs, then an author state chosen by the caller.
function researchReady(t, { marker, authorState }) {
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
  // The author holds its transaction marker while promoting; closeTransaction() removes it only on success.
  write('ep60/cowork/author-transaction.json', { schema_version: 'podcast-author/v1', episode: 'ep60', window: authorState.window, attempt: 1 })
  write('data/author-jobs/ep60/fixture-writing.log', 'Offline fixture model: writing child.\n')
  const inputs = [['staged_research_pack', 'ep60/cowork/staged/research-pack.md'], ['event_review_verdicts', 'ep60/event-review-verdicts.json'], ['event_forward_register', 'ep60/event-forward-register.json']]
    .map(([role, p]) => { const raw = fs.readFileSync(path.join(f.root, p)); return { role, path: p, sha256: sha(raw), bytes: raw.length } })
  write('ep60/cowork/brief.writing.json', { episode: 'ep60', phase: 'writing', required_inputs: inputs })
  write('data/author-jobs/ep60/latest.json', { schema_version: 'podcast-author/v1', episode: 'ep60', phase: 'writing', ...authorState,
    source_sha256: { writing_brief: sha(fs.readFileSync(path.join(f.root, 'ep60/cowork/brief.writing.json'))) },
    child: { phase: 'writing', group_gone: true, finished_at: '2026-10-02T17:20:00+08:00' },
    steps: [{ label: 'author-writing', code: authorState.code, group_gone: true, log: 'data/author-jobs/ep60/fixture-writing.log' }] })
  const guard = acquireGuard({ podcastDirArg: f.root, episodeArg: 'ep60', actor: 'claude-code' })
  const audience = audienceBriefFromValues({ episode_label: 'EP60', audience_version: readCanonicalAudienceVersion(f.root, 60), canonical_refs: currentCanonicalRefs(f.root, 60), carousel_scopes: ['下週族群風向', '每週台股大小事', '上週大小事開獎'] }, { episode: 'ep60', checkpoint: '2026-10-08(Thu) 台股收盤驗證點' })
  audience.carousel_scopes = audience.carousel_scopes.map(scope => scope.scope === '下週族群風向' ? scope : { ...scope, audience_binding: 'override', named_subject: '已發生事件與個股結果', current_conflict: '新聞已發生，股價與獲利未同步', stock_or_financial_payoff: '連回營收與獲利', next_public_checkpoint: '2026-10-08(Thu) 台股收盤對帳' })
  write('ep60/cowork/staged/audience-brief.json', audience)
  const promoted = promoteAudienceBrief({ podcastDir: f.root, episodeArg: 'ep60', guardToken: guard.token, producers: [{ phase: 'research', attempt: 1, sha256: sha(fs.readFileSync(path.join(f.root, 'ep60/cowork/staged/audience-brief.json'))) }], trigger: 'fixture-research-complete', now: () => new Date('2026-10-02T21:00:00+08:00') })
  assert.equal(promoted.status, 'PROMOTED')
  releaseGuard({ podcastDirArg: f.root, episodeArg: 'ep60', token: guard.token })
  if (!marker) fs.unlinkSync(path.join(f.root, 'ep60/cowork/author-transaction.json'))
  fs.cpSync(W, path.join(f.root, 'tools'), { recursive: true })
  fs.symlinkSync(path.resolve(W, '../../node_modules'), path.join(f.root, 'node_modules'), 'dir')
  return { ...f, write }
}

// Records whether the episode session guard is held when the first model launch happens,
// and whether an ordinary same-episode writer (delivery/author/inbox use actor code/claude-code) can get it.
function observingRunner(root, seen) {
  return async (file, args, options = {}) => {
    const script = path.basename(args[0] ?? '')
    if (script.startsWith('launch-')) {
      let other
      try { const g = acquireGuard({ podcastDirArg: root, episodeArg: 'ep60', actor: 'code' }); releaseGuard({ podcastDirArg: root, episodeArg: 'ep60', token: g.token }); other = 'ACQUIRED' }
      catch (error) { other = /BUSY/u.test(error.message) ? 'GUARD_BUSY' : error.message }
      seen.push({ brief: path.basename(args.at(-1)), same_episode_writer: other })
      fs.appendFileSync(options.log, 'Offline repro: model not launched, no spend.\n')
      return { code: 1, group_gone: true, error: 'offline repro: no model' }
    }
    const r = spawnSync(file, args, { cwd: options.cwd, encoding: 'utf8', env: options.env })
    fs.appendFileSync(options.log, (r.stdout ?? '') + (r.stderr ?? ''))
    return { code: r.status ?? 1, group_gone: true }
  }
}

test('REPRO-1 normal author success (marker closed, 16:30 window, draft not yet adopted) must not bind the research owner or divert the full three-role lane', async t => {
  const f = researchReady(t, { marker: false, authorState: { window: '16:30', status: 'SELF_REVIEWED_DRAFT', code: 0 } })
  assert.equal(fs.existsSync(path.join(f.root, 'ep60/cowork/author-transaction.json')), false)
  const seen = []
  const first = await runCardJob({ podcastDir: f.root, workspaceRoot: f.root, now: new Date('2026-10-03T00:30:00+08:00'), diskSpace: () => ({ ok: true }), producerBusy: () => false, runner: observingRunner(f.root, seen) })
  const bound = fs.existsSync(path.join(f.root, 'data/research-card-jobs/ep60/owner.json'))
  // Delivery later adopts the self-reviewed draft; the full lane must be reachable again.
  f.write('ep60/draft.md', '# EP60 adopted draft (fixture)\n')
  const after = await runCardJob({ podcastDir: f.root, workspaceRoot: f.root, check: true, runner: async () => assert.fail('check cannot spend') })
  t.diagnostic(JSON.stringify({ first_status: first.status, first_lane: first.research_lane?.status, first_error: first.research_lane?.error, bound, seen, after_status: after.status, after_has_research_lane: Boolean(after.research_lane), after_waiting: after.waiting_inputs }))
  assert.deepEqual({
    research_owner_bound_on_normal_success: bound,
    session_guard_free_for_same_episode_writer_during_model_launch: seen.every(s => s.same_episode_writer === 'ACQUIRED'),
    full_lane_reachable_after_adoption: !after.research_lane,
  }, {
    research_owner_bound_on_normal_success: false,
    session_guard_free_for_same_episode_writer_during_model_launch: true,
    full_lane_reachable_after_adoption: true,
  })
})

test('REPRO-2 interrupted 18:30 writing (contract case): during the paid card run the per-episode session guard must not be held', async t => {
  const f = researchReady(t, { marker: true, authorState: { window: '18:30', status: 'AUTHOR_CHILD_FAILED', code: 1 } })
  const seen = []
  const r = await runCardJob({ podcastDir: f.root, workspaceRoot: f.root, now: new Date('2026-10-03T00:30:00+08:00'), diskSpace: () => ({ ok: true }), producerBusy: () => false, runner: observingRunner(f.root, seen) })
  t.diagnostic(JSON.stringify({ status: r.status, lane: r.research_lane?.status, error: r.research_lane?.error, seen }))
  assert.equal(r.status, 'AUTHOR_TRANSACTION_BLOCKED')
  assert.ok(seen.length > 0, 'fixture must reach a model launch')
  assert.deepEqual(seen.map(s => s.same_episode_writer), seen.map(() => 'ACQUIRED'),
    'owner contract: guard only for real research checker + wx seal; delivery/author resume/recording deadline must not be GUARD_BUSY for the whole paid card round')
})

test('REPRO-3 corrupted owner receipt must yield structured INPUT_BLOCKED with all three roles, not a thrown WORKER_ERROR', async t => {
  const f = researchReady(t, { marker: true, authorState: { window: '18:30', status: 'AUTHOR_CHILD_FAILED', code: 1 } })
  f.write('data/research-card-jobs/ep60/owner.json', { schema_version: 'research-card-owner/v1', episode: 'ep60', role: 'friday_carousel', lane: 'cards' })
  let result, thrown = null
  try { result = await runCardJob({ podcastDir: f.root, workspaceRoot: f.root, check: true, runner: async () => assert.fail('no spend') }) }
  catch (error) { thrown = error.message }
  t.diagnostic(JSON.stringify({ thrown, status: result?.status, roles: result?.expected_roles }))
  assert.equal(thrown, null)
  assert.equal(result.status, 'INPUT_BLOCKED')
  assert.deepEqual([...result.expected_roles].sort(), ['friday_carousel', 'weekly_event_review', 'weekly_taiwan_watch'])
})

test('REPRO-4 an author-producer verified.json that no author code writes must not replace the settled writing ledger (research child failed, never reached writing)', async t => {
  const f = researchReady(t, { marker: true, authorState: { window: '18:30', status: 'AUTHOR_CHILD_FAILED', code: 1 } })
  // Author stopped in research: no writing brief, phase research, research child failed.
  fs.unlinkSync(path.join(f.root, 'ep60/cowork/brief.writing.json'))
  f.write('data/author-jobs/ep60/latest.json', { schema_version: 'podcast-author/v1', episode: 'ep60', phase: 'research', window: '18:30', status: 'AUTHOR_CHILD_FAILED',
    child: { phase: 'research', group_gone: true, finished_at: '2026-10-02T19:10:00+08:00' },
    steps: [{ label: 'author-research', code: 1, group_gone: true, log: 'data/author-jobs/ep60/fixture-writing.log' }] })
  const shaOf = rel => sha(fs.readFileSync(path.join(f.root, rel)))
  const sources = Object.fromEntries(['ep60/cowork/brief.research.json', 'ep60/cowork/source-freeze.json', 'ep60/cowork/staged/research-pack.md', 'ep60/cowork/staged/event-review-verdicts.json', 'ep60/cowork/staged/event-forward-register.json'].map(r => [r, shaOf(r)]))
  // Any same-user process can write this; it names an arbitrary existing log.
  f.write('data/research-card-inputs/ep60/verified.json', { schema_version: 'research-card-input-completion/v1', episode: 'ep60', producer: 'run-podcast-author-job',
    event: { label: 'author-research', code: 0, group_gone: true, log: 'data/author-jobs/ep60/fixture-writing.log', log_sha256: shaOf('data/author-jobs/ep60/fixture-writing.log') }, sources })
  const seen = []
  const r = await runCardJob({ podcastDir: f.root, workspaceRoot: f.root, now: new Date('2026-10-03T00:30:00+08:00'), diskSpace: () => ({ ok: true }), producerBusy: () => false, runner: observingRunner(f.root, seen) })
  t.diagnostic(JSON.stringify({ status: r.status, lane: r.research_lane?.status, blockers: r.research_lane?.admission_blockers, launches: seen.map(s => s.brief) }))
  assert.deepEqual(seen, [], 'author research child failed; a self-asserted receipt must not admit a paid card round')
  assert.equal(r.research_lane.status, 'WAITING_AUTHOR_SETTLED')
})

test('REPRO-5 (control) dispatcher --check is byte-for-byte read-only and keeps three roles', async t => {
  const f = researchReady(t, { marker: true, authorState: { window: '18:30', status: 'AUTHOR_CHILD_FAILED', code: 1 } })
  const tree = () => { const out = {}; const walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name), rel = path.relative(f.root, p); if (['tools', 'node_modules'].includes(rel)) continue; if (e.isDirectory()) { out[rel + '/'] = 'dir'; walk(p) } else if (e.isFile()) out[rel] = sha(fs.readFileSync(p)) } }; walk(f.root); return out }
  const before = tree()
  const r = await runCardJob({ podcastDir: f.root, workspaceRoot: f.root, check: true, runner: async () => assert.fail('check cannot spend') })
  assert.deepEqual(tree(), before)
  assert.equal(r.status, 'AUTHOR_TRANSACTION_BLOCKED')
  assert.deepEqual([...r.expected_roles].sort(), ['friday_carousel', 'weekly_event_review', 'weekly_taiwan_watch'])
  t.diagnostic(JSON.stringify({ status: r.status, lane: r.research_lane?.status, reason: r.research_lane?.reason }))
})

test('REPRO-6 after a bound research lane, author rescue + adoption (marker closed, draft.md adopted) must not keep reporting the other two roles as waiting for an adopted script', async t => {
  const f = researchReady(t, { marker: true, authorState: { window: '18:30', status: 'AUTHOR_CHILD_FAILED', code: 1 } })
  await runCardJob({ podcastDir: f.root, workspaceRoot: f.root, now: new Date('2026-10-03T00:30:00+08:00'), diskSpace: () => ({ ok: true }), producerBusy: () => false, runner: observingRunner(f.root, []) })
  assert.equal(fs.existsSync(path.join(f.root, 'data/research-card-jobs/ep60/owner.json')), true)
  // Owner-authorized resume later succeeds: transaction closed, delivery adopts the manuscript.
  fs.unlinkSync(path.join(f.root, 'ep60/cowork/author-transaction.json'))
  f.write('ep60/draft.md', '# EP60 adopted draft after rescue (fixture)\n')
  const after = await runCardJob({ podcastDir: f.root, workspaceRoot: f.root, check: true, runner: async () => assert.fail('check cannot spend') })
  t.diagnostic(JSON.stringify({ status: after.status, research_lane: after.research_lane?.status, waiting: after.waiting_inputs }))
  const claimsWaitingForScript = (after.waiting_inputs ?? []).some(w => w.missing?.some(m => /adopted script/u.test(m)))
  assert.equal(claimsWaitingForScript && fs.existsSync(path.join(f.root, 'ep60/draft.md')), false,
    'two required roles are unreachable for this episode forever; status says 待稿 although the script is adopted')
})

test('REPRO-7 (drift R2 note) with the guard released, a legitimate same-episode author write during the paid run must not burn the research card round', async t => {
  const f = researchReady(t, { marker: true, authorState: { window: '18:30', status: 'AUTHOR_CHILD_FAILED', code: 1 } })
  let wrote = null
  const base = observingRunner(f.root, [])
  const runner = async (file, args, options) => {
    if (path.basename(args[0] ?? '').startsWith('launch-') && wrote === null) {
      try { const g = acquireGuard({ podcastDirArg: f.root, episodeArg: 'ep60', actor: 'claude-code' })
        f.write('ep60/cowork/staged/broadcast-script.md', '# 主筆補寫中（fixture）\n'); releaseGuard({ podcastDirArg: f.root, episodeArg: 'ep60', token: g.token }); wrote = 'AUTHOR_WROTE_UNDER_GUARD' }
      catch (error) { wrote = error.message }
    }
    return base(file, args, options)
  }
  const r = await runCardJob({ podcastDir: f.root, workspaceRoot: f.root, now: new Date('2026-10-03T00:30:00+08:00'), diskSpace: () => ({ ok: true }), producerBusy: () => false, runner })
  t.diagnostic(JSON.stringify({ wrote, lane: r.research_lane?.status, changed: r.research_lane?.changed, attempts: r.research_lane?.attempts }))
  assert.notEqual(r.research_lane?.status, 'PROTECTED_SOURCE_CHANGED', 'manuscripts are not research-card inputs; a legal author write must not void the paid card round')
})

test('successful author writing with a leftover marker is not a final failed generation',async t=>{
 const f=researchReady(t,{marker:true,authorState:{window:'18:30',status:'SELF_REVIEWED_DRAFT',code:0}})
 const seen=[]
 const result=await runCardJob({podcastDir:f.root,workspaceRoot:f.root,now:new Date('2026-10-03T00:30:00+08:00'),diskSpace:()=>({ok:true}),producerBusy:()=>false,runner:observingRunner(f.root,seen)})
 assert.deepEqual(seen,[])
 assert.notEqual(result.research_lane.status,'RESEARCH_CARD_SCOPE_VERIFIED')
})

test('research RUNNING check reads the shared writer owner without changing its receipt',async t=>{
 const f=researchReady(t,{marker:true,authorState:{window:'18:30',status:'AUTHOR_CHILD_FAILED',code:1}})
 await runCardJob({podcastDir:f.root,workspaceRoot:f.root,now:new Date('2026-10-03T00:30:00+08:00'),diskSpace:()=>({ok:true}),producerBusy:()=>false,runner:observingRunner(f.root,[])})
 f.write('data/research-card-jobs/ep60/latest.json',{status:'RUNNING',attempts:1})
 f.write('data/card-jobs/ep60/.worker-lock/owner.json',{pid:process.pid,started_at:new Date().toISOString()})
 const result=await runCardJob({podcastDir:f.root,workspaceRoot:f.root,check:true,runner:()=>assert.fail('no spend')})
 assert.equal(result.research_lane.status,'RUNNING')
})

test('a caller test hook cannot pretend a real author process group is gone',async t=>{
 const {spawn}=await import('node:child_process')
 const child=spawn(process.execPath,['-e','setInterval(()=>{},1000)'],{detached:true,stdio:'ignore'})
 child.unref();t.after(()=>{try{process.kill(-child.pid,'SIGTERM')}catch{}})
 await new Promise((resolve,reject)=>{child.once('spawn',resolve);child.once('error',reject)})
 const f=researchReady(t,{marker:true,authorState:{window:'18:30',status:'AUTHOR_CHILD_FAILED',code:1}})
 const file=path.join(f.root,'data/author-jobs/ep60/latest.json'),state=JSON.parse(fs.readFileSync(file));state.active_child={pgid:child.pid};f.write('data/author-jobs/ep60/latest.json',state)
 const seen=[]
 const result=await runCardJob({podcastDir:f.root,workspaceRoot:f.root,now:new Date('2026-10-03T00:30:00+08:00'),groupAlive:()=>false,diskSpace:()=>({ok:true}),producerBusy:()=>false,runner:observingRunner(f.root,seen)})
 assert.deepEqual(seen,[]);assert.equal(result.research_lane.status,'PROCESS_WAITING')
})
