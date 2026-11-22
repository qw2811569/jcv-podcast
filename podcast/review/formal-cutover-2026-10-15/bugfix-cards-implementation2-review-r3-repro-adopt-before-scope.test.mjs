// R3 reviewer repro (tmp fixture only; offline model signatures; real renderer/producer/gates/delivery adoption; no model spend;
// does not modify reviewed source).
// Question (F1b exit): the research owner is bound and its round 1 is REJECTED (REVIEW_REQUIRED, one paid round left).
// The manuscript is then legally adopted (real runDeliveryJob + inspectDeliveryEvidence ok). Does any lane continue?
// Source under test: podcast/tools/run-podcast-card-job.mjs:866-887 — once owner && !marker && draft.md, the dispatcher only
// runs the research scope in check mode (:874) and returns INPUT_BLOCKED unless it is already verified (:875). The
// research lane's non-check path (:930-:974) is never reached again, and the full lane (:887) requires the verified scope.
// Run (cwd=root): node --test podcast/review/formal-cutover-2026-10-15/bugfix-cards-implementation2-review-r3-repro-adopt-before-scope.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
const W = path.resolve(import.meta.dirname, '../../tools')
const { prepareSyntheticCardSources, drawSyntheticCard, signSyntheticCard } = await import(`${W}/testlib/research-card-model-fixture.mjs`)
const { writeSelectionValidationReport } = await import(`${W}/selection-validation.mjs`)
const { prepareFridayRelease } = await import(`${W}/prepare-friday-release.mjs`)
const { freezeBoundMethods } = await import(`${W}/lib/bound-method-snapshots.mjs`)
const { checkCoworkStaged } = await import(`${W}/check-cowork-staged.mjs`)
const { acquireGuard, releaseGuard } = await import(`${W}/cowork-session-guard.mjs`)
const { promoteAudienceBrief } = await import(`${W}/promote-audience-brief.mjs`)
const { audienceBriefFromValues, CANONICAL_METHOD_DOCS } = await import(`${W}/testlib/audience-brief-fixture.mjs`)
const { currentCanonicalRefs, readCanonicalAudienceVersion } = await import(`${W}/lib/audience-tone-contract.mjs`)
const { productionTick } = await import(`${W}/run-podcast-production-tick.mjs`)
const { runCardJob } = await import(`${W}/run-podcast-card-job.mjs`)
const { researchFridayFixture } = await import(`${W}/testlib/research-card-integration-fixture.mjs`)
const { buildCoworkBrief, writeCoworkBrief } = await import(`${W}/build-cowork-brief.mjs`)
const { adoptSyntheticFullManuscript } = await import(`${W}/testlib/research-card-full-fixture.mjs`)
const sha = x => crypto.createHash('sha256').update(x).digest('hex')

// Setup copied from research-card-integration.test.mjs exerciseNaturalTick (manual flavour: no legacy receipt,
// no concurrent author write), so the only difference from the施工者's native fixture is codex REJECT in round 1.
function scopeFixture(t) {
  const f = researchFridayFixture(t)
  const write = (rel, v) => { fs.mkdirSync(path.dirname(path.join(f.root, rel)), { recursive: true }); fs.writeFileSync(path.join(f.root, rel), typeof v === 'string' ? v : JSON.stringify(v, null, 2) + '\n') }
  for (const [rel, v] of Object.entries(CANONICAL_METHOD_DOCS)) write(rel, v)
  const input = prepareSyntheticCardSources(f.root)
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
  write('data/author-jobs/ep60/fixture-research.log', 'Offline fixture model: research child completed.\n')
  const writingInputs = [['staged_research_pack', 'ep60/cowork/staged/research-pack.md'], ['event_review_verdicts', 'ep60/event-review-verdicts.json'], ['event_forward_register', 'ep60/event-forward-register.json']].map(([role, p]) => { const raw = fs.readFileSync(path.join(f.root, p)); return { role, path: p, sha256: sha(raw), bytes: raw.length } })
  write('ep60/cowork/brief.writing.json', { episode: 'ep60', phase: 'writing', required_inputs: writingInputs })
  write('data/author-jobs/ep60/latest.json', { schema_version: 'podcast-author/v1', episode: 'ep60', phase: 'writing', window: '18:30', status: 'AUTHOR_CHILD_FAILED', source_sha256: { writing_brief: sha(fs.readFileSync(path.join(f.root, 'ep60/cowork/brief.writing.json'))) }, child: { phase: 'writing', group_gone: true, finished_at: '2026-10-02T22:00:00+08:00' }, steps: [{ label: 'author-writing', code: 1, group_gone: true, log: 'data/author-jobs/ep60/fixture-research.log' }] })
  const guard = acquireGuard({ podcastDirArg: f.root, episodeArg: 'ep60', actor: 'claude-code' })
  const audience = audienceBriefFromValues({ episode_label: 'EP60', audience_version: readCanonicalAudienceVersion(f.root, 60), canonical_refs: currentCanonicalRefs(f.root, 60), carousel_scopes: ['下週族群風向', '每週台股大小事', '上週大小事開獎'] }, { episode: 'ep60', checkpoint: '2026-10-08(Thu) 合成驗證點' })
  audience.carousel_scopes = audience.carousel_scopes.map(scope => scope.scope === '下週族群風向' ? scope : { ...scope, audience_binding: 'override', named_subject: '已發生事件與個股結果', current_conflict: '新聞已發生，股價與獲利未同步', stock_or_financial_payoff: '連回營收與獲利', next_public_checkpoint: '2026-10-08(Thu) 收盤對帳' })
  write('ep60/cowork/staged/audience-brief.json', audience)
  assert.equal(promoteAudienceBrief({ podcastDir: f.root, episodeArg: 'ep60', guardToken: guard.token, producers: [{ phase: 'research', attempt: 1, sha256: sha(fs.readFileSync(path.join(f.root, 'ep60/cowork/staged/audience-brief.json'))) }], trigger: 'fixture-research-complete', now: () => new Date('2026-10-02T21:00:00+08:00') }).status, 'PROMOTED')
  releaseGuard({ podcastDirArg: f.root, episodeArg: 'ep60', token: guard.token })
  fs.cpSync(W, path.join(f.root, 'tools'), { recursive: true })
  fs.symlinkSync(path.resolve(W, '../../node_modules'), path.join(f.root, 'node_modules'), 'dir')
  const run = (name, args, env = process.env) => { const r = spawnSync(process.execPath, [path.join(f.root, 'tools', name + '.mjs'), ...args], { cwd: f.root, encoding: 'utf8', env }); return { code: r.status ?? 1, text: r.stdout + r.stderr } }
  const launches = []
  let rejectCodex = true
  const runner = async (file, args, options = {}) => {
    const old = process.env.JCV_CARD_WRITER_LEASE; process.env.JCV_CARD_WRITER_LEASE = options.env.JCV_CARD_WRITER_LEASE
    try {
      const script = path.basename(args[0] ?? ''), briefFile = args.at(-1)
      if (script.startsWith('launch-')) {
        launches.push(path.basename(briefFile))
        const text = fs.readFileSync(briefFile, 'utf8'), job = path.join(f.root, 'data/research-card-jobs/ep60'), attempt = JSON.parse(fs.readFileSync(path.join(job, 'latest.json'))).attempts
        const attest = path.basename(briefFile).includes('release-attestation')
        if (/producer-\d+\.md$/u.test(briefFile)) await drawSyntheticCard(f.root, input, (name, a) => run(name, a, options.env))
        const provider = script.includes('claude') ? 'claude' : 'codex'
        const target = attest ? path.join(f.root, `ep60/reviews/${provider}-release-attest-${attempt}.md`) : path.join(job, `${provider}${path.basename(briefFile).startsWith('claude-final-') ? '-final' : ''}-review-${attempt}.md`)
        signSyntheticCard(f.root, target, text, { attest })
        if (rejectCodex && provider === 'codex') fs.writeFileSync(target, fs.readFileSync(target, 'utf8').replace('CARD_REVIEW_VERDICT: ACCEPT', 'CARD_REVIEW_VERDICT: REJECT'))
        fs.appendFileSync(options.log, 'Offline fixture model call, no live model spend.\n'); return { code: 0, group_gone: true }
      }
      if (script === 'prepare-friday-release.mjs') {
        const result = prepareFridayRelease({ podcastDir: f.root, episodeArg: 'ep60', mode: 'promote', now: new Date('2026-10-03T00:30:00+08:00'), clock: () => new Date('2026-10-03T00:30:00+08:00'), acceptedPath: args[args.indexOf('--accepted') + 1] })
        fs.appendFileSync(options.log, JSON.stringify(result) + '\n'); return { code: result.status === 'PREPARED' ? 0 : 1, error: result.error }
      }
      const r = spawnSync(file, args, { cwd: options.cwd, encoding: 'utf8', env: options.env }); fs.appendFileSync(options.log, (r.stdout ?? '') + (r.stderr ?? '')); return { code: r.status ?? 1, error: r.error?.message, group_gone: true }
    } catch (error) { fs.appendFileSync(options.log, error.stack + '\n'); return { code: 1, error: error.message, group_gone: true } }
    finally { if (old === undefined) delete process.env.JCV_CARD_WRITER_LEASE; else process.env.JCV_CARD_WRITER_LEASE = old }
  }
  const tick = now => productionTick({ cards: () => runCardJob({ podcastDir: f.root, workspaceRoot: f.root, now: new Date(now), diskSpace: () => ({ ok: true }), producerBusy: () => false, runner }), delivery: async () => ({ status: 'AUTHOR_TRANSACTION_BLOCKED' }) })
  const scopeState = () => JSON.parse(fs.readFileSync(path.join(f.root, 'data/research-card-jobs/ep60/latest.json')))
  return { f, tick, launches, scopeState, accept: () => { rejectCodex = false } }
}

test('R3-B control: without adoption, a rejected research round 1 continues to round 2 on the next natural tick', async t => {
  const { tick, launches, scopeState, accept } = scopeFixture(t)
  const first = await tick('2026-10-03T00:30:00+08:00')
  assert.equal(first.cards.research_lane.status, 'REVIEW_REQUIRED', JSON.stringify(first.cards.research_lane))
  assert.equal(scopeState().attempts, 1)
  const before = launches.length
  accept()
  const second = await tick('2026-10-03T00:40:00+08:00')
  t.diagnostic(JSON.stringify({ first: first.cards.research_lane.status, second: second.cards.research_lane?.status, attempts: scopeState().attempts, new_launches: launches.slice(before) }))
  assert.equal(scopeState().attempts, 2)
  assert.ok(launches.length > before)
})

test('R3-B legal adoption while the research scope is between rounds must not dead-end both lanes', async t => {
  const { f, tick, launches, scopeState, accept } = scopeFixture(t)
  const first = await tick('2026-10-03T00:30:00+08:00')
  assert.equal(first.cards.research_lane.status, 'REVIEW_REQUIRED', JSON.stringify(first.cards.research_lane))
  assert.equal(scopeState().attempts, 1)
  // Real delivery adoption (same helper as the施工者's native fixture: real runDeliveryJob/version/signature/evidence).
  await adoptSyntheticFullManuscript(f.root)
  accept()
  const before = launches.length
  const results = []
  for (const now of ['2026-10-03T00:40:00+08:00', '2026-10-03T00:50:00+08:00']) {
    const r = await tick(now)
    results.push({ cards: r.cards.status, error: r.cards.error ?? null, research_lane: r.cards.research_lane?.status ?? null, full_episode_blocker: r.cards.full_episode_blocker ?? null, next_action: r.cards.next_action ?? null })
  }
  const check = await runCardJob({ podcastDir: f.root, workspaceRoot: f.root, check: true, runner: async () => assert.fail('check cannot spend') })
  t.diagnostic(JSON.stringify({ results, check: { status: check.status, research_lane: check.research_lane?.status ?? null }, research_attempts: scopeState().attempts,
    new_launches: launches.slice(before), full_dir_exists: fs.existsSync(path.join(f.root, 'data/card-jobs/ep60/full-episode')) }))
  assert.ok(launches.length > before || scopeState().attempts > 1 || fs.existsSync(path.join(f.root, 'data/card-jobs/ep60/full-episode/latest.json')),
    'after legal adoption, either the unfinished research round 2 or the full lane must be able to continue; otherwise all three roles dead-end')
})
