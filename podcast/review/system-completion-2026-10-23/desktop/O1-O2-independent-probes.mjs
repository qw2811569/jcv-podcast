import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const tree = '/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-20261023'
const main = '/home/chenkuichen/app/jcv-podcast'
const out = path.join(tree, 'podcast/review/system-completion-2026-10-23/desktop/O1-O2-independent-review.json')
process.env.PODCAST_WORKSPACE_ROOT = tree
// All RSS requests must go through the explicit in-memory feed below.
globalThis.fetch = async () => { throw Error('NETWORK_FORBIDDEN_IN_INDEPENDENT_REVIEW') }
const { runDeadline } = await import(pathToFileURL(path.join(tree, 'podcast/tools/podcast-recording-deadline.mjs')))
const { collectResearchNews } = await import(pathToFileURL(path.join(tree, 'podcast/tools/collect-research-news.mjs')))
const { buildCoworkBrief } = await import(pathToFileURL(path.join(tree, 'podcast/tools/build-cowork-brief.mjs')))
const { researchFridayFixture } = await import(pathToFileURL(path.join(tree, 'podcast/tools/testlib/research-card-integration-fixture.mjs')))
// The deadline captures its launcher root on import. The independent Friday fixture
// must resolve its own /tmp workspace, including child tracking-snapshot consumers.
delete process.env.PODCAST_WORKSPACE_ROOT
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
const proof = file => { const b = fs.readFileSync(file); return { path: file, bytes: b.length, sha256: sha(b) } }
const write = (file, value) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, typeof value === 'string' ? value : JSON.stringify(value, null, 2)) }
const manifestPath = path.join(main, 'podcast/review/system-completion-2026-10-23/cloud/integration-source-manifest.json')
const manifest = JSON.parse(fs.readFileSync(manifestPath))
const tasks = manifest.tasks.filter(t => ['O1-deadline', 'O2-news'].includes(t.name))
const sourceBefore = tasks.flatMap(t => t.files.map(f => {
  const actual = proof(f.absolute_path)
  assert.equal(actual.sha256, f.sha256, `sealed source mismatch: ${f.path}`)
  assert.equal(actual.bytes, f.bytes)
  return actual
}))
const costFiles = ['podcast/tools/report-podcast-production-cost.mjs', 'podcast/tools/lib/production-cost-evidence.mjs', 'podcast/tools/report-podcast-production-cost.test.mjs']
const costBefore = costFiles.map(f => proof(path.join(tree, f)))
const protectedEvidencePaths = [
  'O1-controller-red-with-workspace.stdout', 'O1-controller-red-with-workspace.json',
  'O2-controller-red.stdout', 'O2-controller-red.stderr',
  'O1-controller-final.stdout', 'O2-controller-final.stdout', 'controller-final-receipts.json',
  'O1-deadline-source-review.md', 'O2-news-source-review.md',
].map(f => path.join(main, 'podcast/review/system-completion-2026-10-23/cloud', f))
const protectedBefore = protectedEvidencePaths.map(proof)
const priorHarnessReceipt = `${out}.harness-attempt2.json`
if (fs.existsSync(out) && !fs.existsSync(priorHarnessReceipt)) fs.copyFileSync(out, priorHarnessReceipt)
const cleanups = []
const tempRoots = []
function deadlineRoot() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'o1-independent-'))
  tempRoots.push(root); cleanups.push(() => fs.rmSync(root, { recursive: true, force: true }))
  write(path.join(root, 'episode-registry.json'), { schema_version: 1, active_episode: 'ep66', episodes: {
    ep66: { episode: 66, air_date: '2026-10-23', slot_type: 'fri', weekday: 'fri', status: 'published' },
  } })
  return root
}
const now = new Date('2026-10-23T10:15:00Z')
const results = []
async function probe(id, run) {
  try { results.push({ id, outcome: 'PASS', ...await run() }) }
  catch (error) { results.push({ id, outcome: 'FAIL', error: String(error.stack ?? error) }) }
}
await probe('O1-N1-MARKER_WITHOUT_AUDIO_OR_PREARM', async () => {
  const subcases = []
  for (const kind of ['malformed-owner-marker', 'dangling-owner-marker']) {
    const root = deadlineRoot()
    const marker = path.join(root, 'ep66/cowork/recording-completed.json')
    fs.mkdirSync(path.dirname(marker), { recursive: true })
    if (kind === 'dangling-owner-marker') fs.symlinkSync('missing-owner-receipt', marker)
    else fs.writeFileSync(marker, '{malformed owner declaration')
    const prior = path.join(root, 'ep66/fallback/receipt.json')
    write(prior, { status: 'FALLBACK_FAILED', attempts: 1, reason: 'existing fixture receipt' })
    const receiptBefore = proof(prior)
    const markerBefore = kind.startsWith('dangling') ? fs.readlinkSync(marker) : fs.readFileSync(marker, 'utf8')
    const called = []
    const trap = name => () => { called.push(name); throw Error(`unexpected ${name}`) }
    const result = await runDeadline({ podcastDir: root, now, deps: {
      recordingReady: trap('recordingReady'), acquire: trap('acquire'), biaotai: trap('biaotai'),
      checkInputs: trap('checkInputs'), runModel: trap('runModel'), release: trap('release'),
    } })
    assert.equal(result.status, 'RECORDED_PROTECTED')
    assert.equal(result.model_calls, 0)
    assert.equal(result.read_only, true)
    assert.deepEqual(called, [])
    assert.equal(fs.existsSync(path.join(root, 'ep66/recording-binding.json')), false)
    assert.equal(fs.existsSync(path.join(root, 'data/ep65-flow/prearm.json')), false)
    assert.deepEqual(proof(prior), receiptBefore)
    assert.equal(kind.startsWith('dangling') ? fs.readlinkSync(marker) : fs.readFileSync(marker, 'utf8'), markerBefore)
    subcases.push({ kind, fixture_episode: 'ep66', registry_status: 'published', result, called_dependencies: called,
      audio_binding_present: false, prearm_present: false, prior_receipt_unchanged: true, owner_marker_unchanged: true })
  }
  return { subcases, limit: 'Generic recording-stop only; no EP66 comparison flow is claimed.' }
})
await probe('O1-N2-ORDINARY_LANE_AND_TWO_ATTEMPT_CAP', async () => {
  const root = deadlineRoot()
  const normal = await runDeadline({ podcastDir: root, now, deps: {
    recordingReady: () => true, runModel: () => { throw Error('normal lane must not launch') },
  } })
  assert.equal(normal.status, 'NORMAL_LANE_READY')
  assert.equal(fs.existsSync(path.join(root, 'ep66/fallback')), false)
  const calls = { model_spy: 0, acquire: 0, release: 0, preview: 0, inputs: 0 }
  const deps = {
    recordingReady: () => false,
    acquire: () => { calls.acquire++; return { token: 'tmp-independent-review' } },
    release: () => { calls.release++ },
    biaotai: () => { calls.preview++; return { status: 'FIXTURE_PREVIEW' } },
    checkInputs: () => { calls.inputs++; return { status: 'INPUTS_READY', ok: true, issues: [] } },
    runModel: async () => { calls.model_spy++; return { code: 1, group_gone: true } },
  }
  const ticks = []
  for (let i = 0; i < 3; i++) {
    const result = await runDeadline({ podcastDir: root, now, deps })
    const receipt = JSON.parse(fs.readFileSync(path.join(root, 'ep66/fallback/receipt.json')))
    ticks.push({ result, receipt })
  }
  assert.deepEqual(ticks.map(t => t.result.status), ['FALLBACK_FAILED', 'FALLBACK_FAILED', 'FALLBACK_ATTEMPTS_EXHAUSTED'])
  assert.deepEqual(ticks.map(t => t.receipt.attempts), [1, 2, 2])
  assert.equal(calls.model_spy, 2)
  assert.equal(calls.acquire, 2)
  assert.equal(calls.release, 2)
  return { normal_result: normal, fallback_ticks: ticks, calls, external_model_calls: 0,
    dependency_note: 'Real runDeadline and receipt writer; only readiness/guard/preview/input/model dependencies are local spies. Failure returns deliberately avoid any model or full checker invocation.' }
})
function feed(items) {
  const xml = s => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  return `<?xml version="1.0"?><rss version="2.0"><channel><title>independent fixture</title>${items.map(i => `<item><title>${xml(i.title)}</title><link>${xml(i.link)}</link><pubDate>${xml(i.pubDate)}</pubDate><description>${xml(i.description)}</description><source>${xml(i.source)}</source></item>`).join('')}</channel></rss>`
}
function newsFixture() {
  const fixture = researchFridayFixture({ after: fn => cleanups.push(fn) })
  tempRoots.push(fixture.root)
  return fixture
}
async function collectAndConsume(fixture, byHost, fetchedAt) {
  const requests = []
  const collector = await collectResearchNews({ podcastRoot: fixture.root, episodeArg: fixture.episodeArg,
    asOfDate: '2026-10-02', fetchedAt,
    fetchImpl: async url => { requests.push(String(url)); const host = new URL(url).hostname; assert.ok(byHost[host], `unexpected host: ${host}`); return new Response(byHost[host]) },
  })
  assert.equal(requests.length, 2)
  const options = { podcastDir: fixture.root, episodeArg: fixture.episodeArg, phase: 'research', dailyAnalysis: fixture.daily }
  const brief = buildCoworkBrief(options)
  const manifestFile = path.join(fixture.root, collector.manifestPath)
  const bound = brief.required_inputs.find(ref => ref.role === 'research_news')
  assert.equal(bound.path, collector.manifestPath)
  assert.equal(bound.sha256, proof(manifestFile).sha256)
  for (const raw of collector.manifest.source_receipts) {
    const actual = proof(path.join(fixture.root, raw.path))
    assert.equal(actual.sha256, raw.sha256); assert.equal(actual.bytes, raw.bytes)
    assert.ok(brief.required_inputs.some(ref => ref.path === raw.path && ref.sha256 === raw.sha256 && ref.bytes === raw.bytes))
    assert.equal(fs.readFileSync(actual.path, 'utf8'), byHost[new URL(raw.source_url).hostname])
  }
  return { collector, brief, options, requests, manifestFile, bound }
}
await probe('O2-N1-TRACKING_VARIANTS_AND_DISTINCT_COMPANY_EVENTS', async () => {
  const fixture = newsFixture()
  const originalA = { title: '甲公司取得新訂單', link: 'https://example.com/News?id=100&utm_source=rss#lead',
    pubDate: 'Fri, 02 Oct 2026 05:00:00 +0800', description: '原文甲：訂單增加 & 仍待確認', source: '甲媒體' }
  const duplicate = { title: '甲公司下修同筆訂單', link: 'https://example.com/News?id=100&fbclid=x#later',
    pubDate: 'Fri, 02 Oct 2026 06:00:00 +0800', description: '原文乙：訂單減少', source: '乙媒體' }
  const otherEvent = { title: '甲公司技術發表', link: 'https://example.com/news?id=200&gclid=x',
    pubDate: 'Fri, 02 Oct 2026 07:00:00 +0800', description: '另一事件原文：尚未宣布營收', source: '甲媒體' }
  const data = await collectAndConsume(fixture, { 'feeds.feedburner.com': feed([originalA, otherEvent]), 'money.udn.com': feed([duplicate]) }, '2026-10-02T10:00:00.000Z')
  const m = data.collector.manifest
  assert.equal(m.version, 'research-news/v1')
  assert.equal(m.articles.length, 2)
  assert.deepEqual(m.articles.map(a => a.canonical_url), ['https://example.com/News?id=100', 'https://example.com/news?id=200'])
  assert.equal(m.event_hints.length, 0)
  const variants = m.articles[0].variants
  assert.equal(variants.length, 2)
  for (const [v, original] of [[variants[0], originalA], [variants[1], duplicate], [m.articles[1].variants[0], otherEvent]]) {
    assert.equal(v.title, original.title); assert.equal(v.link, original.link)
    assert.equal(v.description, original.description); assert.equal(v.source, original.source)
    assert.equal(v.publication_date_raw, original.pubDate)
    assert.equal(Date.parse(v.publication_date_iso), Date.parse(original.pubDate))
    assert.equal(v.full_text_available, false)
    assert.equal(v.use_policy, 'whitelisted_source_media_claim_unverified')
  }
  return { fixture_episode: fixture.episodeArg, producer_version: m.version, requests: data.requests,
    article_count: m.articles.length, retained_variants: m.articles.map(a => ({ canonical_url: a.canonical_url, variants: a.variants })),
    event_hints: m.event_hints, real_brief_bound_manifest: data.bound, raw_receipts: m.source_receipts,
    raw_bytes_equal_original_feed: true, distinct_events_retained: true }
})
await probe('O2-N2-HEURISTIC_NOT_INDEPENDENT_PROOF_AND_V1_RAW_BINDING', async () => {
  const fixture = newsFixture()
  const title = '甲公司宣布新廠量產'
  const originals = [
    { title, link: 'https://a.example/100?utm_campaign=feed', pubDate: 'Fri, 02 Oct 2026 00:10:00 +0800', description: '預計本季量產；轉引公司說法', source: '轉載甲' },
    { title, link: 'https://b.example/200', pubDate: 'Fri, 02 Oct 2026 23:30:00 +0800', description: '公司未提供確切日期；轉引同一說法', source: '轉載乙' },
  ]
  const data = await collectAndConsume(fixture, { 'feeds.feedburner.com': feed([originals[0]]), 'money.udn.com': feed([originals[1]]) }, '2026-10-02T16:00:00.000Z')
  const m = data.collector.manifest
  assert.equal(m.articles.length, 2); assert.equal(m.event_hints.length, 1)
  const hint = m.event_hints[0]
  assert.equal(hint.evidence_independence, 'unknown_unverified')
  assert.equal(hint.requires_original_review, true)
  assert.equal(hint.classification, 'possible_same_event')
  assert.match(hint.caution, /not independent evidence/)
  assert.deepEqual(m.articles.map(a => a.publication_date_raw), originals.map(a => a.pubDate))
  assert.equal(m.articles[0].publication_date_iso.slice(0, 10), '2026-10-01')
  assert.equal(m.articles[1].publication_date_iso.slice(0, 10), '2026-10-02')
  const rawFile = path.join(fixture.root, m.source_receipts[0].path)
  const rawBefore = fs.readFileSync(rawFile)
  fs.appendFileSync(rawFile, '\nforeign raw drift')
  let rawError
  try { buildCoworkBrief(data.options) } catch (error) { rawError = error.message }
  assert.match(rawError ?? '', /research_news raw SHA／bytes 漂移/)
  fs.writeFileSync(rawFile, rawBefore)
  const envelopeBefore = fs.readFileSync(data.manifestFile)
  fs.writeFileSync(data.manifestFile, JSON.stringify({ ...m, version: 'research-news/v2' }))
  let versionError
  try { buildCoworkBrief(data.options) } catch (error) { versionError = error.message }
  assert.match(versionError ?? '', /research_news 必須是本集當期/)
  fs.writeFileSync(data.manifestFile, envelopeBefore)
  const restored = buildCoworkBrief(data.options)
  assert.ok(restored.required_inputs.some(ref => ref.path === data.bound.path && ref.sha256 === data.bound.sha256))
  return { fixture_episode: fixture.episodeArg, article_count: m.articles.length, hint,
    preserved_local_publication_day: '2026-10-02', original_publication_dates: m.articles.map(a => a.publication_date_raw),
    descriptions: m.articles.map(a => a.description), real_brief_bound_manifest: data.bound, raw_receipts: m.source_receipts,
    raw_tamper_error: rawError, version_drift_error: versionError, restored_brief_valid: true,
    limitation: 'Existing v1 consumer validates representative articles and all raw receipts. It does not semantically verify additive variants/event_hints or certify source independence.' }
})
const sourceAfter = sourceBefore.map(p => proof(p.path))
const costAfter = costBefore.map(p => proof(p.path))
const protectedAfter = protectedBefore.map(p => proof(p.path))
assert.deepEqual(sourceAfter, sourceBefore)
assert.deepEqual(costAfter, costBefore)
assert.deepEqual(protectedAfter, protectedBefore)
const verdict = lane => results.filter(r => r.id.startsWith(lane)).every(r => r.outcome === 'PASS') ? 'ACCEPT_NARROW' : 'REJECT'
const receipt = {
  schema: 'o1-o2-independent-review/v1', at: new Date().toISOString(), reviewer: '/root/desktop_contract',
  execution: { argv: ['node', '/tmp/o1-o2-independent-review-20261023.mjs'], cwd: tree, node: process.version,
    real_consumers: ['runDeadline', 'buildCoworkBrief'], real_producer: 'collectResearchNews', network_calls: 0,
    external_model_calls: 0, full_ci_run: false, formal: false, native_desktop: false, phone: false,
    temporary_fixture_roots: tempRoots, probe_script: proof('/tmp/o1-o2-independent-review-20261023.mjs') },
  harness_startup_notes: [
    { attempt: 1, exit: 1, before_any_probe: true, error: 'ENOENT: O2-controller-red.json does not exist; corrected evidence path to actual sealed O2-controller-red.stderr. No product behavior was tested.' },
    { attempt: 2, exit: 1, evidence: proof(priorHarnessReceipt), O1_probes_passed: true, O2_consumer_reached: false, error: 'Harness PODCAST_WORKSPACE_ROOT overrode the fixture local workspace before O2 collection; removed the import-only override for fixture execution. The earlier computed O2 REJECT was a harness precondition failure and is superseded by the bounded actual-consumer results below.' },
  ],
  verdicts: { O1: verdict('O1'), O2: verdict('O2') }, source_manifest: proof(manifestPath),
  reviewed_source_before: sourceBefore, reviewed_source_after: sourceAfter,
  C07_before: costBefore, C07_after: costAfter, C07_unchanged: true,
  original_RED_and_sealed_evidence_before: protectedBefore, original_RED_and_sealed_evidence_after: protectedAfter,
  original_RED_unchanged: true,
  graph: { project: 'jcv-podcast-temp-review', generation: '2026-10-07T03:37:38Z', paths_status: 'excluded', scope: 'podcast/tools', source_fallback: true },
  probes: results,
  explicit_limits: ['EP65-only comparison inspector remains unchanged; no EP66 A/B comparison acceptance.', 'No native desktop, phone, formal, release, editorial quality or model-usage acceptance.', 'Two bounded adversarial probe groups per lane, not a replacement for the sealed 38/35 owned-suite receipts.'],
}
fs.mkdirSync(path.dirname(out), { recursive: true })
fs.writeFileSync(out, `${JSON.stringify(receipt, null, 2)}\n`)
for (const fn of cleanups.reverse()) fn()
console.log(JSON.stringify({ output: out, verdicts: receipt.verdicts, probes: results.map(r => ({ id: r.id, outcome: r.outcome, error: r.error ?? null })), sources_unchanged: true, C07_unchanged: true, original_RED_unchanged: true }, null, 2))
if (results.some(r => r.outcome !== 'PASS')) process.exitCode = 1
