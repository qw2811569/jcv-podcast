import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { collectResearchNews, DEFAULT_SOURCES } from '../../../tools/collect-research-news.mjs'

const out = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(out, '../../../..')
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
const receiptPath = path.join(out, 'live-receipt.json')
assert(!fs.existsSync(receiptPath), 'single bounded invocation; retain prior receipt')
const scratch = path.join(out, 'podcast-scratch')
fs.mkdirSync(scratch, { mode: 0o700 })
const sourcePaths = ['podcast/tools/collect-research-news.mjs', 'podcast/tools/lib/research-news-sources.mjs']
const pins = sourcePaths.map(name => ({ path: name, sha256: sha(fs.readFileSync(path.join(root, name))) }))
const calls = []
const start = new Date()
const asOfDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit' }).format(start)
const allowed = new Set(DEFAULT_SOURCES.map(row => row.url))
const fetchImpl = async (url, options) => {
  assert(allowed.has(String(url)), 'unexpected upstream')
  assert(calls.length < DEFAULT_SOURCES.length * 2, 'bounded original retry cap')
  const attempt = { number: calls.length + 1, url: String(url), at: new Date().toISOString(), redirect_policy: options?.redirect ?? null }
  calls.push(attempt)
  try {
    const response = await fetch(url, options)
    Object.assign(attempt, { status: response.status, final_url: response.url, redirected: response.redirected, http_date: response.headers.get('date'), content_type: response.headers.get('content-type') })
    const raw = Buffer.from(await response.clone().arrayBuffer())
    assert(raw.length <= 2 * 1024 * 1024, 'collector body bound')
    const rawName = 'fetch-' + String(attempt.number).padStart(2, '0') + '.body'
    fs.writeFileSync(path.join(out, rawName), raw, { flag: 'wx' })
    Object.assign(attempt, { raw_path: rawName, raw_bytes: raw.length, raw_sha256: sha(raw) })
    return response
  } catch (error) {
    attempt.error = String(error)
    throw error
  }
}
let result = null, cache = null, failure = null, rawReadbacks = []
try {
  result = await collectResearchNews({ podcastRoot: scratch, episodeArg: 'ep1', asOfDate, fetchedAt: start.toISOString(), fetchImpl })
  const bytes = fs.readFileSync(path.join(scratch, result.manifestPath))
  assert.deepEqual(JSON.parse(bytes), result.manifest)
  for (const ref of result.manifest.source_receipts) {
    const saved = fs.readFileSync(path.join(scratch, ref.path))
    const attempt = calls.find(row => row.url === ref.source_url && row.raw_sha256 === ref.sha256)
    assert(attempt, 'saved raw must come from native response')
    assert.equal(saved.length, ref.bytes)
    assert.equal(sha(saved), ref.sha256)
    assert(saved.equals(fs.readFileSync(path.join(out, attempt.raw_path))))
    rawReadbacks.push({ source_url: ref.source_url, path: ref.path, bytes: saved.length, sha256: sha(saved), native_bytes_exact: true })
  }
  if (result.manifest.complete) {
    const callsBeforeCache = calls.length
    cache = await collectResearchNews({ podcastRoot: scratch, episodeArg: 'ep1', asOfDate, fetchedAt: start.toISOString(), fetchImpl })
    assert.equal(cache.cacheHit, true)
    assert.equal(calls.length, callsBeforeCache)
    assert.deepEqual(cache.manifest, result.manifest)
  }
  assert.equal(result.manifest.complete, true, 'all configured feeds must fetch and parse')
  assert.equal(result.manifest.coverage.length, DEFAULT_SOURCES.length)
  assert.equal(rawReadbacks.length, DEFAULT_SOURCES.length)
} catch (error) {
  failure = { message: error.message, stack: error.stack }
}
for (const pin of pins) assert.equal(sha(fs.readFileSync(path.join(root, pin.path))), pin.sha256)
const receipt = {
  schema: 'c03-default-feeds-native-readback/v1',
  at: new Date().toISOString(), started_at: start.toISOString(), node: process.version,
  scope: 'real existing default RSS inputs; scratch podcast root only; RSS titles/descriptions, not article full text',
  source_pins: pins, source_pins_unchanged: true, configured_sources: DEFAULT_SOURCES,
  actual_fetch_invocations: calls.length, calls,
  manifest: result ? { path: path.relative(out, path.join(scratch, result.manifestPath)), complete: result.manifest.complete, coverage: result.manifest.coverage, gaps: result.manifest.gaps, articles: result.manifest.articles.length, usable_article_count: result.manifest.usable_article_count, has_data_quality_gap: result.manifest.has_data_quality_gap } : null,
  raw_readbacks: rawReadbacks, cache_reuse_without_upstream: cache?.cacheHit === true,
  result: failure ? 'REJECT_CONFIGURED_FEED_LIVE_COVERAGE' : 'PASS_CONFIGURED_RSS_RAW_AND_CACHE_READBACK',
  failure, FinMind_requests: 0, supplemental_requests: 0, model_calls: 0,
  canonical_episode_written: false, native_deployment: false, formal: false
}
fs.writeFileSync(receiptPath, JSON.stringify(receipt, null, 2) + '\n', { flag: 'wx' })
console.log(JSON.stringify(receipt, null, 2))
process.exitCode = failure ? 1 : 0
