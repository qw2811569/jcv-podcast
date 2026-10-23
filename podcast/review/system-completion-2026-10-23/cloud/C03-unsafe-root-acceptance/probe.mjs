// Bounded local synthetic transport against the real collector, supplemental
// consumer, P1 snapshot, raw writer, and native filesystem. No live identity claim.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import { registerHooks } from 'node:module'
import { pathToFileURL } from 'node:url'

const [repo, tmp] = process.argv.slice(2)
const cloud = path.join(repo, 'podcast/review/system-completion-2026-10-23/cloud')
const snapshot = JSON.parse(fs.readFileSync(path.join(cloud, 'C03-governor-readonly-source/manifest.json')))
const { collectResearchNews } = await import(pathToFileURL(path.join(repo, 'podcast/tools/collect-research-news.mjs')))
const { collectSupplementalSources } = await import(pathToFileURL(path.join(repo, 'podcast/tools/lib/research-news-sources.mjs')))
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
const rows = [{ date: '2026-10-25', title: 'LOCAL FIXTURE 台積電', link: 'https://example.invalid/local' }]
const finBody = Buffer.from(JSON.stringify({ status: 200, data: rows }))
const rssBody = Buffer.from('<rss version="2.0"><channel><title>LOCAL</title><item><title>台積電 local</title><link>https://example.invalid/rss</link><pubDate>Sun, 25 Oct 2026 00:00:00 GMT</pubDate></item></channel></rss>')
const sources = [{ url: 'https://feeds.feedburner.com/rsscna/finance', publisher: '中央社', kind: 'original_article' }]
const bodyRelative = `data/raw/${sha(finBody)}.txt`
const results = []
let networkTripwire = 0
globalThis.fetch = () => { networkTripwire++; throw Error('NETWORK_FORBIDDEN') }
globalThis.silentSpy = []
function boundedSymlink(target, link) {
  for (const candidate of [target, link]) {
    const relative = path.relative(tmp, candidate)
    assert.ok(relative && !relative.startsWith('..') && !path.isAbsolute(relative), `symlink path outside owned tmp: ${candidate}`)
  }
  const child = spawnSync('/bin/ln', ['-s', target, link], { stdio: 'ignore' })
  assert.equal(child.status, 0, `bounded ln failed: ${child.error?.message ?? child.signal ?? child.status}`)
  assert.equal(fs.lstatSync(link).isSymbolicLink(), true)
}
const hook = registerHooks({ load(url, context, next) {
  if (url.startsWith(pathToFileURL(tmp).href)) {
    if (url.endsWith('/silentDropLog.js')) return { format: 'module', shortCircuit: true, source: 'export async function recordSilentDrop(x){globalThis.silentSpy.push(x)}' }
    if (url.endsWith('/datetime.js')) return { format: 'module', shortCircuit: true, source: 'export function storageDateDaysAgo(){throw Error("DATETIME_MUST_NOT_RUN")}' }
  }
  return next(url, context)
} })

await new Promise(resolve => {
  const socket = net.connect({ host: '127.0.0.1', port: 9 })
  socket.on('error', error => { assert.equal(error.code, 'EPERM'); resolve() })
})

function entry(file, base) {
  const relative = path.relative(base, file) || '.'
  try {
    const stat = fs.lstatSync(file)
    if (stat.isSymbolicLink()) return { path: relative, type: 'symlink', inode: stat.ino, target: fs.readlinkSync(file) }
    if (stat.isDirectory()) return { path: relative, type: 'directory', inode: stat.ino }
    const bytes = fs.readFileSync(file)
    return { path: relative, type: stat.isFile() ? 'file' : 'other', inode: stat.ino, bytes: bytes.length, sha256: sha(bytes) }
  } catch (error) {
    if (['ENOENT', 'ENOTDIR'].includes(error.code)) return { path: relative, type: 'absent', lookup: error.code }
    throw error
  }
}

function inventory(paths, base) { return paths.map(file => entry(file, base)) }
function makeFixture(label) {
  const root = path.join(tmp, label)
  fs.mkdirSync(path.join(root, 'data/raw'), { recursive: true })
  fs.writeFileSync(path.join(root, 'episode-registry.json'), '{"episodes":{}}')
  const workspace = path.join(root, 'p1')
  for (const file of snapshot.files) {
    const bytes = fs.readFileSync(path.join(repo, file.snapshot_path))
    assert.equal(bytes.length, file.bytes); assert.equal(sha(bytes), file.sha256)
    const destination = path.join(workspace, file.path)
    fs.mkdirSync(path.dirname(destination), { recursive: true })
    fs.writeFileSync(destination, bytes)
  }
  fs.writeFileSync(path.join(workspace, 'package.json'), '{"type":"module"}')
  return { root, workspace }
}

function options(fixture, counts, extra = {}) {
  return {
    podcastRoot: fixture.root,
    episodeArg: 'ep66',
    asOfDate: '2026-10-26',
    fetchedAt: '2026-10-26T01:00:00Z',
    sources,
    stockIds: ['2330'],
    fetchImpl: async url => {
      if (String(url).startsWith('https://api.finmindtrade.com/')) { counts.provider++; return new Response(finBody) }
      counts.rss++; return new Response(rssBody)
    },
    supplemental: { mode: 'governed', workspaceRoot: fixture.workspace, requestBudget: 1 },
    ...extra,
  }
}

async function run(name, setup, invoke, expected) {
  const fixture = makeFixture(name)
  const counts = { rss: 0, provider: 0 }
  const context = await setup(fixture)
  const watched = context.watched
  const before = inventory(watched, fixture.root)
  let value = null; let error = null
  try { value = await invoke(fixture, counts, context) } catch (caught) { error = `${caught?.message ?? caught}` }
  const after = inventory(watched, fixture.root)
  const observed = { error, complete: value?.manifest?.complete ?? value?.complete ?? null, cacheHit: value?.cacheHit ?? null, gaps: value?.manifest?.gaps ?? value?.gaps ?? [] }
  expected({ error, value, counts, before, after, context })
  results.push({ name, status: 'PASS', reached_consumer: true, actual_call_chain: context.callChain, fixture_root: fixture.root, counts, observed, before, after })
}

const noop = async fixture => ({ watched: [fixture.root, path.join(fixture.root, 'data'), path.join(fixture.root, 'data/raw'), path.join(fixture.root, bodyRelative)], callChain: 'collectResearchNews -> RSS safeOutput -> collectSupplementalSources -> original content-addressed writer' })

await run('legal_first_write_and_same_bytes_rerun', noop, async (f, counts) => {
  const first = await collectResearchNews(options(f, counts, { fetchImpl: async url => {
    if (String(url).startsWith('https://api.finmindtrade.com/')) { counts.provider++; return new Response(finBody) }
    counts.rss++; return new Response('not-rss')
  } }))
  assert.equal(first.manifest.complete, false)
  const body = path.join(f.root, bodyRelative)
  const firstState = entry(body, f.root)
  const second = await collectResearchNews(options(f, counts, { fetchImpl: async url => {
    if (String(url).startsWith('https://api.finmindtrade.com/')) { counts.provider++; return new Response(finBody) }
    counts.rss++; return new Response('not-rss')
  } }))
  return { complete: second.manifest.complete, firstState, secondState: entry(body, f.root), sameInode: firstState.inode === entry(body, f.root).inode }
}, ({ value, counts }) => { assert.equal(counts.rss, 4); assert.equal(counts.provider, 2); assert.equal(value.sameInode, true); assert.equal(value.firstState.sha256, sha(finBody)) })

await run('podcast_root_is_symlink', async f => {
  const real = f.root; const alias = `${real}-link`; boundedSymlink(real, alias); f.root = alias
  return { watched: [alias, real, path.join(real, 'data/raw')], callChain: 'collectResearchNews -> assertSafeExistingFile -> assertSafeRoot' }
}, (f, counts) => collectResearchNews(options(f, counts)), ({ error, counts }) => { assert.equal(error, 'UNSAFE_OUTPUT_ROOT'); assert.deepEqual(counts, { rss: 0, provider: 0 }) })

for (const level of ['data', 'data/raw']) await run(`${level.replace('/', '_')}_ancestor_is_symlink`, async f => {
  const victim = path.join(f.root, level); fs.rmSync(victim, { recursive: true })
  const outside = path.join(f.root, `outside-${level.replace('/', '-')}`); fs.mkdirSync(outside)
  boundedSymlink(outside, victim)
  return { watched: [victim, outside, path.join(outside, `${sha(rssBody)}.txt`), path.join(outside, path.basename(bodyRelative))], callChain: 'collectResearchNews -> RSS safeOutput -> safeOutput parent walk' }
}, (f, counts) => collectResearchNews(options(f, counts)), ({ error, counts, after }) => { assert.equal(error, 'UNSAFE_OUTPUT_PARENT'); assert.equal(counts.rss, 1); assert.equal(counts.provider, 0); assert.equal(after.filter(x => x.type === 'file').length, 0) })

await run('raw_ancestor_is_regular_file', async f => {
  const victim = path.join(f.root, 'data/raw'); fs.rmSync(victim, { recursive: true }); fs.writeFileSync(victim, 'REGULAR_ANCESTOR')
  return { watched: [victim, path.join(f.root, `data/raw/${sha(rssBody)}.txt`)], callChain: 'collectResearchNews -> RSS safeOutput -> safeOutput parent walk' }
}, (f, counts) => collectResearchNews(options(f, counts)), ({ error, counts, before, after }) => { assert.equal(error, 'UNSAFE_OUTPUT_PARENT'); assert.deepEqual(counts, { rss: 1, provider: 0 }); assert.deepEqual(after, before) })

for (const dangling of [false, true]) await run(`existing_body_target_${dangling ? 'dangling_' : ''}symlink`, async f => {
  const target = path.join(f.root, bodyRelative); const decoy = path.join(f.root, dangling ? 'missing-decoy' : 'decoy')
  if (!dangling) fs.writeFileSync(decoy, 'DO_NOT_TOUCH')
  boundedSymlink(decoy, target)
  return { watched: [target, decoy], callChain: 'collectResearchNews -> collectSupplementalSources -> original content-addressed writer -> assertSafeExistingFile' }
}, (f, counts) => collectResearchNews(options(f, counts)), ({ value, counts, before, after }) => {
  assert.deepEqual(counts, { rss: 1, provider: 1 }); assert.equal(value.manifest.complete, false)
  assert.match(value.manifest.gaps.map(x => x.reason).join(','), /RAW_EVIDENCE_(UNSAFE_RAW_EVIDENCE|RAW_EVIDENCE_DRIFT)/); assert.deepEqual(after, before)
})

await run('existing_body_target_foreign_bytes', async f => {
  const target = path.join(f.root, bodyRelative); fs.writeFileSync(target, 'FOREIGN_BYTES')
  return { watched: [target], callChain: 'collectResearchNews -> collectSupplementalSources -> original content-addressed writer -> immutable drift check' }
}, (f, counts) => collectResearchNews(options(f, counts)), ({ value, counts, before, after }) => {
  assert.deepEqual(counts, { rss: 1, provider: 1 }); assert.equal(value.manifest.complete, false)
  assert.match(value.manifest.gaps.map(x => x.reason).join(','), /RAW_EVIDENCE_RAW_EVIDENCE_DRIFT/); assert.deepEqual(after, before)
})

async function frozenSetup(f, mutation) {
  const seedCounts = { rss: 0, provider: 0 }
  const seeded = await collectResearchNews(options(f, seedCounts))
  assert.equal(seeded.manifest.complete, true)
  const manifest = path.join(f.root, seeded.manifestPath)
  const manifestBytes = fs.readFileSync(manifest)
  const brief = path.join(f.root, 'ep66/cowork/brief.research.json')
  fs.mkdirSync(path.dirname(brief), { recursive: true })
  fs.writeFileSync(brief, JSON.stringify({ required_inputs: [{ path: seeded.manifestPath, sha256: sha(manifestBytes), bytes: manifestBytes.length }] }))
  const descriptor = seeded.manifest.supplemental_sources[0].raw_refs_sha256_bytes[0]
  const descriptorFile = path.join(f.root, descriptor.path)
  const bodyFile = path.join(f.root, JSON.parse(fs.readFileSync(descriptorFile)).transport_ref.body_ref.path)
  const authority = path.join(f.root, 'episode-registry.json')
  const watched = [manifest, descriptorFile, bodyFile, brief, authority]
  await mutation({ f, watched, bodyFile })
  return { watched, seedCounts, callChain: 'collectResearchNews -> existing manifest -> validateSupplementalSources -> readRef (before cache decision/fetch)' }
}

await run('frozen_body_drift_no_refetch', f => frozenSetup(f, async ({ bodyFile }) => fs.appendFileSync(bodyFile, 'x')), (f, counts) => collectResearchNews(options(f, counts)), ({ error, counts, before, after, context }) => {
  assert.match(error, /RESEARCH_NEWS_SUPPLEMENTAL_CACHE_DRIFT: SUPPLEMENTAL_RAW_DRIFT/); assert.deepEqual(counts, { rss: 0, provider: 0 }); assert.deepEqual(after, before); assert.deepEqual(context.seedCounts, { rss: 1, provider: 1 })
})

await run('frozen_body_target_symlink_no_refetch', f => frozenSetup(f, async ({ watched, bodyFile }) => {
  const saved = `${bodyFile}.saved`; fs.renameSync(bodyFile, saved); boundedSymlink(saved, bodyFile); watched.push(saved)
}), (f, counts) => collectResearchNews(options(f, counts)), ({ error, counts, before, after }) => {
  assert.match(error, /RESEARCH_NEWS_SUPPLEMENTAL_CACHE_DRIFT: SUPPLEMENTAL_SYMLINK_REF/); assert.deepEqual(counts, { rss: 0, provider: 0 }); assert.deepEqual(after, before)
})

await run('frozen_raw_ancestor_symlink_no_refetch', f => frozenSetup(f, async ({ f: fixture, watched }) => {
  const raw = path.join(fixture.root, 'data/raw'); const saved = path.join(fixture.root, 'raw-saved'); fs.renameSync(raw, saved); boundedSymlink(saved, raw); watched.push(raw, saved)
}), (f, counts) => collectResearchNews(options(f, counts)), ({ error, counts, before, after }) => {
  assert.match(error, /RESEARCH_NEWS_SUPPLEMENTAL_CACHE_DRIFT: SUPPLEMENTAL_SYMLINK_REF/); assert.deepEqual(counts, { rss: 0, provider: 0 }); assert.deepEqual(after, before)
})

await run('legacy_descriptor_only_pin_offline', async f => {
  const descriptor = { dataset: 'TaiwanStockNews', code: '2330', start_date: '2026-10-13', end_date: '2026-10-26', retrieved_at: '2026-10-26T01:00:00.000Z', rows }
  const bytes = Buffer.from(`${JSON.stringify(descriptor)}\n`); const relative = `data/raw/${sha(bytes)}.json`; const file = path.join(f.root, relative); fs.writeFileSync(file, bytes)
  return { watched: [file], pin: { source_type: 'finmind_news_pin', code: '2330', path: relative, sha256: sha(bytes), bytes: bytes.length }, callChain: 'collectSupplementalSources pin-only -> readRef -> descriptor-only legacy decode' }
}, (f, counts, context) => collectSupplementalSources({ podcastRoot: f.root, stockIds: ['2330'], asOfDate: '2026-10-26', clock: () => new Date('2026-10-26T01:00:00Z'), mode: 'pin-only', requestBudget: 0, sourceRefs: [context.pin], fetchImpl: () => { counts.provider++; throw Error('OFFLINE_FETCH') } }), ({ value, counts, before, after }) => {
  assert.equal(value.complete, true); assert.equal(value.upstream_requests, 0); assert.equal(value.base_fetch_invocations, 0); assert.deepEqual(counts, { rss: 0, provider: 0 }); assert.deepEqual(after, before)
})

hook.deregister()
assert.equal(networkTripwire, 0)
console.log(JSON.stringify({ schema: 'c03-unsafe-root-matrix-results/v1', node: process.version, platform: `${process.platform}/${process.arch}`, fixture_transport: 'local synthetic Response/feed', filesystem: 'native local filesystem', network: { seccomp_socket_probe: 'EPERM', global_fetch_tripwire: networkTripwire }, cases: results, summary: { cases: results.length, pass: results.filter(x => x.status === 'PASS').length, reject_cases: results.filter(x => x.observed.error || x.observed.complete === false).length } }, null, 2))
