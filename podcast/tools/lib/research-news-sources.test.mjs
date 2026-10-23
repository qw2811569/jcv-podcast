import test from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { collectSupplementalSources, validateSupplementalSources } from './research-news-sources.mjs'

const sha = b => crypto.createHash('sha256').update(b).digest('hex')
function fixture(t, rows = []) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'c03-')); t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const payload = Buffer.from(JSON.stringify({ dataset: 'TaiwanStockNews', code: '2330', start_date: '2026-10-10', end_date: '2026-10-23', retrieved_at: '2026-10-22T08:00:00Z', rows }))
  const digest = sha(payload); const relative = `data/raw/${digest}.json`; fs.mkdirSync(path.join(root, 'data/raw'), { recursive: true }); fs.writeFileSync(path.join(root, relative), payload)
  return { root, ref: { source_type: 'finmind_news_pin', code: '2330', path: relative, sha256: digest, bytes: payload.length } }
}
const options = f => ({ podcastRoot: f.root, stockIds: ['2330', '2330'], asOfDate: '2026-10-23', sourceRefs: [f.ref], clock: () => new Date('2026-10-23T01:00:00Z') })

test('pin-only retains two same-day rows, dates and raw provenance with zero upstream', async t => {
  const f = fixture(t, [{ date: '2026-10-22', title: 'A', link: 'https://example.com/a', source: '媒體' }, { date: '2026-10-22', title: 'B', link: 'https://example.com/b', source: '媒體' }])
  const got = await collectSupplementalSources(options(f))
  assert.equal(got.upstream_requests, 0); assert.equal(got.event_candidates.length, 2); assert.equal(got.complete, true)
  assert.equal(got.event_candidates[0].event_date_or_null, null)
  const manifest = { supplemental_sources: got.supplemental_sources, event_candidates: got.event_candidates, supplemental_quarantine: got.quarantine }
  assert.deepEqual(validateSupplementalSources(f.root, manifest), [got.supplemental_sources[0].raw_refs_sha256_bytes[0]])
  for (const mutate of [
    value => { value.event_candidates[0].title = '原件不存在的保證獲利' },
    value => { value.event_candidates[0].publication_date_raw = '2099-12-31'; value.event_candidates[0].publication_date_parsed = '2099-12-31' },
    value => { value.event_candidates[0].stock_id = '9999' },
    value => { value.supplemental_sources[0].credential_free_request_descriptor.start_date = '2026-01-01' },
    value => { value.supplemental_sources[0].retrieved_at = '2026-10-21T08:00:00Z' },
  ]) {
    const forged = structuredClone(manifest); mutate(forged)
    assert.throws(() => validateSupplementalSources(f.root, forged), /SUPPLEMENTAL_(?:ROW|SOURCE).*DRIFT|DESCRIPTOR_MISMATCH/u)
  }
})

test('missing required pin differs from a legitimate empty pin', async t => {
  const f = fixture(t, [])
  assert.equal((await collectSupplementalSources(options(f))).complete, true)
  const missing = await collectSupplementalSources({ ...options(f), sourceRefs: [] })
  assert.equal(missing.complete, false); assert.equal(missing.gaps[0].reason, 'PIN_MISSING')
})

test('Friday governed mode, bad clock/workspace and budget fail closed without calls', async t => {
  const f = fixture(t); let calls = 0
  await assert.rejects(collectSupplementalSources({ ...options(f), sourceRefs: [], mode: 'governed', workspaceRoot: f.root, requestBudget: 1, fetchImpl: async () => { calls++; throw Error('must not call') } }), /RESEARCH_FINMIND_BLOCKED/u)
  assert.equal(calls, 0)
  await assert.rejects(collectSupplementalSources({ ...options(f), clock: () => new Date('bad') }), /BAD_CLOCK/u)
  await assert.rejects(collectSupplementalSources({ ...options(f), sourceRefs: [], mode: 'governed', workspaceRoot: 'relative' }), /WORKSPACE_REQUIRED/u)
})

test('raw drift, credential URL, mismatched descriptor and missing row ref are rejected', async t => {
  const f = fixture(t, [{ date: '2026-10-22', title: 'A', link: 'https://example.com/a' }])
  const got = await collectSupplementalSources(options(f))
  fs.appendFileSync(path.join(f.root, f.ref.path), 'x')
  await assert.rejects(collectSupplementalSources(options(f)), /RAW_DRIFT/u)
  const f2 = fixture(t, [{ date: '2026-10-22', title: 'A', link: 'https://user:pass@example.com/a' }])
  await assert.rejects(collectSupplementalSources(options(f2)), /CREDENTIAL_LEAK/u)
  assert.throws(() => validateSupplementalSources(f2.root, { event_candidates: got.event_candidates }), /ROW_MISSING_RAW/u)
})

test('governor error remains authoritative and capture does not turn 402/429 into raw success', async t => {
  for (const status of [402, 429]) {
    const f = fixture(t); const workspace = path.join(f.root, `p1-${status}`); fs.mkdirSync(path.join(workspace, 'api/_lib'), { recursive: true })
    fs.writeFileSync(path.join(f.root, 'episode-registry.json'), JSON.stringify({ episodes: {} }))
    fs.writeFileSync(path.join(workspace, 'package.json'), '{"type":"module"}')
    const marker = path.join(f.root, `called-${status}`)
    fs.writeFileSync(path.join(workspace, 'api/_lib/finmind-governor.js'), `import fs from 'node:fs'; export async function queryFinMindDataset(){ fs.writeFileSync(${JSON.stringify(marker)},'called'); const e=new Error('HTTP_${status}'); e.status=${status}; throw e }`)
    const got = await collectSupplementalSources({ ...options(f), sourceRefs: [], mode: 'governed', workspaceRoot: workspace, requestBudget: 1, clock: () => new Date('2026-10-26T01:00:00Z') })
    assert.equal(got.complete, false)
    assert.equal(got.gaps[0].reason, `GOVERNOR_${status}`)
    assert.equal(fs.existsSync(marker), true)
  }
})

test('governed fetch clones the true BOM body once, persists transport chain, and replays offline', async t => {
  const f = fixture(t)
  const workspace = path.join(f.root, 'p1-success')
  fs.mkdirSync(path.join(workspace, 'api/_lib'), { recursive: true })
  fs.writeFileSync(path.join(workspace, 'package.json'), '{"type":"module"}')
  fs.writeFileSync(path.join(workspace, 'api/_lib/finmind-governor.js'), `export async function queryFinMindDataset(_name, options) { const response = await options.fetchImpl('https://fixture.invalid', { headers: { Accept: 'application/json' } }); if (!response.ok) { const e = Error('HTTP_' + response.status); e.status=response.status; throw e } const payload = await response.json(); return payload.data == null ? [] : payload.data }`)
  fs.writeFileSync(path.join(f.root, 'episode-registry.json'), JSON.stringify({ episodes: {} }))
  const rows = [{ date: '2026-10-22', title: 'Unicode 台積電', link: 'https://example.com/a' }]
  const body = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(` {\n  "data": ${JSON.stringify(rows)}\n}`)])
  let fetches = 0
  const writes = []
  const writeRawEvidence = ({ kind, bytes }) => {
    writes.push({ kind, bytes: Buffer.from(bytes) })
    const digest = sha(bytes); const ext = kind === 'finmind-descriptor' ? 'json' : 'txt'; const relative = `data/raw/${digest}.${ext}`
    fs.mkdirSync(path.join(f.root, 'data/raw'), { recursive: true }); fs.writeFileSync(path.join(f.root, relative), bytes)
    return { path: relative, sha256: digest, bytes: bytes.length }
  }
  const governed = await collectSupplementalSources({ ...options(f), sourceRefs: [], mode: 'governed', workspaceRoot: workspace,
    requestBudget: 1, clock: () => new Date('2026-10-26T01:00:00Z'), fetchImpl: async () => { fetches++; return new Response(body) }, writeRawEvidence })
  assert.equal(governed.complete, true); assert.equal(governed.upstream_requests, 1); assert.equal(governed.base_fetch_invocations, 1); assert.equal(fetches, 1)
  assert.deepEqual(writes.map(x => x.kind), ['finmind-response-body', 'finmind-descriptor'])
  assert.deepEqual(writes[0].bytes, body, 'body is captured before JSON decode, not reconstructed from rows')
  const descriptorRef = governed.supplemental_sources[0].raw_refs_sha256_bytes[0]
  assert.equal(governed.supplemental_sources[0].transport_binding, 'finmind-governed-response/v1')
  const replay = await collectSupplementalSources({ ...options(f), sourceRefs: [{ source_type: 'finmind_news_pin', code: '2330', ...descriptorRef }],
    clock: () => new Date('2026-10-26T01:01:00Z'), fetchImpl: async () => { throw Error('offline replay must not fetch') } })
  assert.deepEqual(replay.event_candidates, governed.event_candidates)
  const manifest = { supplemental_sources: governed.supplemental_sources, event_candidates: governed.event_candidates, supplemental_quarantine: governed.quarantine }
  assert.equal(validateSupplementalSources(f.root, manifest).length, 2)
  const descriptor = JSON.parse(fs.readFileSync(path.join(f.root, descriptorRef.path)))
  const downgraded = { ...descriptor }
  delete downgraded.transport_ref
  const downgradedBytes = Buffer.from(`${JSON.stringify(downgraded)}\n`)
  const downgradedRef = { path: `data/raw/${sha(downgradedBytes)}.json`, sha256: sha(downgradedBytes), bytes: downgradedBytes.length }
  fs.writeFileSync(path.join(f.root, downgradedRef.path), downgradedBytes)
  const rebound = structuredClone(manifest)
  rebound.supplemental_sources[0].raw_refs_sha256_bytes = [downgradedRef]
  for (const row of [...rebound.event_candidates, ...rebound.supplemental_quarantine]) row.raw_ref = downgradedRef
  assert.throws(() => validateSupplementalSources(f.root, rebound), /TRANSPORT_REF_INVALID/u)
  await assert.rejects(collectSupplementalSources({ ...options(f), sourceRefs: [{ source_type: 'finmind_news_pin', code: '2330', transport_binding: 'finmind-governed-response/v1', ...downgradedRef }], clock: () => new Date('2026-10-26T01:01:00Z') }), /TRANSPORT_REF_INVALID/u)
  fs.writeFileSync(path.join(f.root, descriptor.transport_ref.body_ref.path), '{"data":[]}')
  assert.throws(() => validateSupplementalSources(f.root, manifest), /RAW_DRIFT|TRANSPORT_BODY_MISMATCH/u)
})

test('registry air date and malformed registry block before governor import', async t => {
  const f = fixture(t); fs.writeFileSync(path.join(f.root, 'episode-registry.json'), JSON.stringify({ episodes: { ep1: { air_date: '2026-10-26' } } }))
  await assert.rejects(collectSupplementalSources({ ...options(f), sourceRefs: [], mode: 'governed', workspaceRoot: f.root, clock: () => new Date('2026-10-26T01:00:00Z') }), /RESEARCH_FINMIND_BLOCKED/u)
  fs.writeFileSync(path.join(f.root, 'episode-registry.json'), '{')
  await assert.rejects(collectSupplementalSources({ ...options(f), sourceRefs: [], mode: 'governed', workspaceRoot: f.root, clock: () => new Date('2026-10-26T01:00:00Z') }), /BAD_REGISTRY/u)
})
