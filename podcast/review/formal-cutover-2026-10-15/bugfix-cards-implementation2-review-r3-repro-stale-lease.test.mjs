// R3 reviewer repro (tmp fixture only; offline runner; no model spend; does not modify reviewed source).
// Question: a card process that crashed (SIGKILL/OOM/reboot) after writing guard-lease.json but before its
// finally{} leaves a stale lease. The R2 code recovered it (release stale guard + unlink). Does the R3 pin?
// Source under test: podcast/tools/run-podcast-card-job.mjs:931-948 (stale-lease branch reads `leaseWritten`
// before its `let` declaration at :948 in the same block).
// Run (cwd=root): node --test podcast/review/formal-cutover-2026-10-15/bugfix-cards-implementation2-review-r3-repro-stale-lease.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
const W = path.resolve(import.meta.dirname, '../../tools')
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
const { sealResearchCardCompletion } = await import(`${W}/lib/research-card-completion.mjs`)
const { bindResearchCardOwner } = await import(`${W}/lib/research-card-lane.mjs`)
const sha = x => crypto.createHash('sha256').update(x).digest('hex')

// Same setup as research-card-admission-r3.test.mjs researchSucceeded().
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
  const guard = acquireGuard({ podcastDirArg: f.root, episodeArg: 'ep60', actor: 'claude-code' })
  const audience = audienceBriefFromValues({ episode_label: 'EP60', audience_version: readCanonicalAudienceVersion(f.root, 60), canonical_refs: currentCanonicalRefs(f.root, 60), carousel_scopes: ['下週族群風向', '每週台股大小事', '上週大小事開獎'] }, { episode: 'ep60', checkpoint: '2026-10-08(Thu) 合成驗證點' })
  audience.carousel_scopes = audience.carousel_scopes.map(scope => scope.scope === '下週族群風向' ? scope : { ...scope, audience_binding: 'override', named_subject: '已發生事件與個股結果', current_conflict: '新聞已發生，股價與獲利未同步', stock_or_financial_payoff: '連回營收與獲利', next_public_checkpoint: '2026-10-08(Thu) 收盤對帳' })
  write('ep60/cowork/staged/audience-brief.json', audience)
  assert.equal(promoteAudienceBrief({ podcastDir: f.root, episodeArg: 'ep60', guardToken: guard.token, producers: [{ phase: 'research', attempt: 1, sha256: sha(fs.readFileSync(path.join(f.root, 'ep60/cowork/staged/audience-brief.json'))) }], trigger: 'fixture-research-complete', now: () => new Date('2026-10-02T21:00:00+08:00') }).status, 'PROMOTED')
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

test('R3-A crash between guard-lease wx and finally leaves a lease the next tick must recover', async t => {
  const f = researchSucceeded(t)
  await sealResearchCardCompletion({ podcastDir: f.root, episode: 'ep60', guardToken: f.guard.token })
  // 18:30 author final failure, same shape as the L1 test.
  f.write('data/author-jobs/ep60/latest.json', { schema_version: 'podcast-author/v1', episode: 'ep60', status: 'AUTHOR_CHILD_FAILED', window: '18:30', phase: 'writing', child: { phase: 'writing', group_gone: true, finished_at: '2026-10-02T22:00:00+08:00' } })
  releaseGuard({ podcastDirArg: f.root, episodeArg: 'ep60', token: f.guard.token })
  // Simulate the crashed card process exactly at :959-:965: guard acquired, owner bound, lease written, then killed.
  const crashed = acquireGuard({ podcastDirArg: f.root, episodeArg: 'ep60', actor: 'code' })
  bindResearchCardOwner(f.root, 'ep60')
  const deadPid = spawnSync(process.execPath, ['-e', '0']).pid
  const leaseFile = path.join(f.root, 'data/research-card-jobs/ep60/guard-lease.json')
  fs.writeFileSync(leaseFile, JSON.stringify({ pid: deadPid, token: crashed.token }) + '\n', { flag: 'wx', mode: 0o600 })
  const seen = []
  const tick = () => runCardJob({ podcastDir: f.root, workspaceRoot: f.root, episodeArg: 'ep60', now: new Date('2026-10-03T00:30:00+08:00'), diskSpace: () => ({ ok: true }), producerBusy: () => false, runner: offlineRunner(seen) })
  const first = await tick()
  const leaseAfterFirst = fs.existsSync(leaseFile)
  const second = await tick()
  const leaseAfterSecond = fs.existsSync(leaseFile)
  t.diagnostic(JSON.stringify({ first: { status: first.status, lane: first.research_lane?.status, error: first.research_lane?.error }, leaseAfterFirst,
    second: { status: second.status, lane: second.research_lane?.status, error: second.research_lane?.error }, leaseAfterSecond, launches: seen }))
  assert.doesNotMatch(String(first.research_lane?.error ?? ''), /before initialization/u, 'stale-lease recovery must not throw a TDZ ReferenceError')
  assert.equal(leaseAfterSecond, false, 'stale lease must be removed so the research lane can continue')
})
