#!/usr/bin/env node

// Bounded raw news producer for podcast research. Fetches a fixed, allowlisted set of
// Taiwan financial RSS feeds, preserves raw bytes content-addressed (like
// collect-research-documents.mjs), and normalizes items into dated source material.
// This does NOT form opinions, does NOT fetch full article pages, and does NOT call any
// AI/GCS/credentialed service — the local author reads the manifest and does the actual research.

import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { collectSupplementalSources, validateSupplementalSources } from './lib/research-news-sources.mjs'

const TTL_MS = 60 * 60 * 1000 // bounded same-day reuse window; never serves a >60min-stale fetch as "current"
const MAX_ATTEMPTS_PER_FEED = 2
const FETCH_TIMEOUT_MS = 8000
const MAX_BODY_BYTES = 2 * 1024 * 1024
const MAX_ARTICLE_AGE_DAYS = 14

export const DEFAULT_SOURCES = [
  // CNA 官方服務頁：https://www.cna.com.tw/about/rss.aspx；僅內部研究線索，不轉載全文。
  { url: 'https://feeds.feedburner.com/rsscna/finance', publisher: '中央社', kind: 'original_article' },
  { url: 'https://money.udn.com/rssfeed/news/1001/5591', publisher: '經濟日報', kind: 'original_article' },
]

const ALLOWED_HOSTS = new Set([...DEFAULT_SOURCES.map((s) => new URL(s.url).hostname), 'news.google.com'])
const AGGREGATOR_LINK_HOSTS = new Set(['news.google.com'])

// Whitelisting a host is a source-policy decision (we trust the publisher to run a real
// newsroom), not a claim that any given headline/description is verified fact.
const USE_POLICY_UNVERIFIED = 'whitelisted_source_media_claim_unverified'
const MANIFEST_VERSION = 'research-news/v1'
const URL_NORMALIZATION_POLICY = 'remove_fragment_and_explicit_tracking_params/v1'
const EVENT_HINT_POLICY = 'heuristic_exact_normalized_title_same_publication_day/v1'
const TRACKING_QUERY_KEYS = new Set(['fbclid', 'gclid'])

// This is deliberately not a general URL "cleaner". Functional query parameters,
// their values/order, and path casing remain part of article identity. No redirect is
// followed and no additional request is made.
function canonicalArticleUrl(rawLink) {
  const parsed = new URL(rawLink)
  parsed.hash = ''
  for (const key of [...parsed.searchParams.keys()]) {
    const lower = key.toLowerCase()
    if (lower.startsWith('utm_') || TRACKING_QUERY_KEYS.has(lower)) parsed.searchParams.delete(key)
  }
  return parsed.toString()
}

function stableId(prefix, value) {
  return `${prefix}_${crypto.createHash('sha256').update(value).digest('hex').slice(0, 16)}`
}

function normalizedEventTitle(title) {
  return String(title || '').normalize('NFKC').toLocaleLowerCase('zh-TW').replace(/[\p{P}\p{S}\s]+/gu, '')
}

function organizeArticles(rawArticles) {
  const byCanonical = new Map()
  for (const article of rawArticles) {
    const canonicalUrl = canonicalArticleUrl(article.link)
    const variant = { ...article, canonical_url: canonicalUrl }
    const group = byCanonical.get(canonicalUrl) || []
    group.push(variant)
    byCanonical.set(canonicalUrl, group)
  }

  const articles = [...byCanonical.entries()].map(([canonicalUrl, variants]) => ({
    ...variants[0],
    article_id: stableId('article', canonicalUrl),
    canonical_url: canonicalUrl,
    variants,
  }))

  const possibleEvents = new Map()
  for (const article of articles) {
    const titleKey = normalizedEventTitle(article.title)
    // publication_date_label is already rendered in the editorial Asia/Taipei day;
    // using the ISO UTC prefix would split same-evening local reports at midnight UTC.
    const publicationDay = article.publication_date_label?.slice(0, 10)
    if (!titleKey || !publicationDay) continue
    const key = `${publicationDay}\n${titleKey}`
    const group = possibleEvents.get(key) || []
    group.push(article)
    possibleEvents.set(key, group)
  }
  const eventHints = [...possibleEvents.entries()]
    .filter(([, group]) => group.length > 1)
    .map(([key, group]) => ({
      event_hint_id: stableId('event_hint', key),
      classification: 'possible_same_event',
      method: 'heuristic_exact_normalized_title_same_publication_day',
      article_ids: group.map((article) => article.article_id),
      canonical_urls: group.map((article) => article.canonical_url),
      sources: [...new Set(group.flatMap((article) => article.variants.map((variant) => variant.source)))],
      evidence_independence: 'unknown_unverified',
      requires_original_review: true,
      caution: 'Heuristic hint only; RSS title/description are not full text and reposts are not independent evidence.',
    }))
  return { articles, eventHints }
}

function taipeiDayKey(date) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date)
}

function dateLabel(date) {
  const day = taipeiDayKey(date)
  const weekday = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Taipei', weekday: 'short' }).format(date)
  return `${day}(${weekday})`
}

function dayKeyToUtcMidnight(dayKey) {
  return Date.parse(`${dayKey}T00:00:00Z`)
}

// Regex only checks shape (YYYY-MM-DD); this checks the date actually exists on the
// calendar (rejects 2026-02-30) by round-tripping through Date.UTC and comparing back.
function isValidCalendarDayKey(dayKey) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/u.exec(dayKey)
  if (!match) return false
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const probe = new Date(Date.UTC(year, month - 1, day))
  return probe.getUTCFullYear() === year && probe.getUTCMonth() === month - 1 && probe.getUTCDate() === day
}

function decodeXmlText(value) {
  return String(value ?? '')
    .replace(/<!\[CDATA\[|\]\]>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function pickTag(block, tag) {
  const match = block.match(new RegExp(`<${tag}(?:[^>]*)>([\\s\\S]*?)<\\/${tag}>`, 'iu'))
  return match ? decodeXmlText(match[1]) : ''
}

function looksLikeRssFeed(text) {
  const raw = String(text || '')
  const head = raw.slice(0, 4000).toLowerCase()
  if (!head.trim()) return false
  if (!/<rss[\s>]/.test(head) || !/<channel[\s>]/.test(head)) return false
  // Opening tags alone pass a body truncated mid-stream (dropped connection, size cutoff
  // upstream of us). Require the closing tags too so a cut-off feed fails closed as
  // NON_RSS_RESPONSE instead of quietly reporting complete:true with missing items.
  const tail = raw.slice(-2000).toLowerCase()
  return /<\/channel>/.test(tail) && /<\/rss>/.test(tail) &&
    [...raw.matchAll(/<item\b[^>]*>/giu)].length === [...raw.matchAll(/<\/item>/giu)].length
}

export function parseRssItems(xmlText) {
  if (!looksLikeRssFeed(xmlText)) throw new Error('NON_RSS_RESPONSE')
  const blocks = Array.from(String(xmlText || '').matchAll(/<item\b[\s\S]*?<\/item>/giu)).map((m) => m[0])
  return blocks.map((block) => ({
    title: pickTag(block, 'title'),
    link: pickTag(block, 'link'),
    pubDate: pickTag(block, 'pubDate'),
    description: pickTag(block, 'description') || null,
    source: pickTag(block, 'source') || null,
  }))
}

function assertAllowedSourceUrl(rawUrl) {
  const parsed = new URL(rawUrl)
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password) {
    throw new Error(`SOURCE_REQUIRES_PUBLIC_HTTPS: ${rawUrl}`)
  }
  if (!ALLOWED_HOSTS.has(parsed.hostname)) {
    throw new Error(`SOURCE_NOT_ALLOWLISTED: ${parsed.hostname}`)
  }
  return parsed
}

// Article links are not host-allowlisted (any publisher can appear in a feed item), but
// they must still be a real public http(s) URL — rejects javascript:/data:/file: schemes
// and embedded credentials before the link is ever surfaced as original_article.
function isPublicHttpLink(rawLink) {
  try {
    const parsed = new URL(rawLink)
    return (parsed.protocol === 'http:' || parsed.protocol === 'https:') && !parsed.username && !parsed.password
  } catch {
    return false
  }
}

function linkKindFor(link, sourceConfig) {
  try {
    const hostname = new URL(link).hostname
    if (AGGREGATOR_LINK_HOSTS.has(hostname)) return 'aggregator'
  } catch {
    // unparsable link falls through to source-level default below
  }
  return sourceConfig.kind === 'aggregator' ? 'aggregator' : 'original_article'
}

async function readBoundedBody(response, maxBytes) {
  if (response.body && typeof response.body[Symbol.asyncIterator] === 'function') {
    const chunks = []
    let length = 0
    for await (const chunk of response.body) {
      length += chunk.length
      if (length > maxBytes) throw new Error('RESPONSE_TOO_LARGE')
      chunks.push(Buffer.from(chunk))
    }
    return Buffer.concat(chunks)
  }
  const buffer = Buffer.from(await response.arrayBuffer())
  if (buffer.length > maxBytes) throw new Error('RESPONSE_TOO_LARGE')
  return buffer
}

async function fetchFeedWithRetry(url, fetchImpl) {
  let lastError
  for (let attempt = 1; attempt <= MAX_ATTEMPTS_PER_FEED; attempt++) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS)
    try {
      // redirect: 'manual' is deliberate — these are stable canonical feed URLs; any 3xx is
      // treated as a failure (retried, then gapped) rather than silently followed anywhere.
      const response = await fetchImpl(url, {
        signal: controller.signal,
        redirect: 'manual',
        headers: { 'User-Agent': 'podcast-research-news/1.0', Accept: 'application/rss+xml, application/xml, text/xml' },
      })
      if (!response || !response.ok) throw new Error(`HTTP_${response?.status ?? 'ERROR'}`)
      const bytes = await readBoundedBody(response, MAX_BODY_BYTES)
      const text = bytes.toString('utf8')
      if (!looksLikeRssFeed(text)) throw new Error('NON_RSS_RESPONSE')
      return { bytes, text, attempts: attempt }
    } catch (error) {
      lastError = controller.signal.aborted ? new Error(`FEED_TIMEOUT_${FETCH_TIMEOUT_MS}ms`) : error
    } finally {
      clearTimeout(timer)
    }
  }
  throw lastError
}

function validateRelativePath(relative) {
  const parts = relative.split('/')
  if (path.isAbsolute(relative) || parts.some((p) => !p || p === '.' || p === '..') || relative.includes('\\')) {
    throw new Error('INVALID_OUTPUT_PATH')
  }
  return parts
}

// podcastRoot itself was never checked before (only segments joined under it) — a symlinked
// root would sail through untouched. Shared by every write/read path below.
function assertSafeRoot(root) {
  const resolvedRoot = path.resolve(root)
  if (fs.existsSync(resolvedRoot) && fs.lstatSync(resolvedRoot).isSymbolicLink()) {
    throw new Error('UNSAFE_OUTPUT_ROOT')
  }
  return resolvedRoot
}

function safeOutput(root, relative, bytes) {
  const parts = validateRelativePath(relative)
  const resolvedRoot = assertSafeRoot(root)
  let current = resolvedRoot
  for (const part of parts.slice(0, -1)) {
    current = path.join(current, part)
    if (!fs.existsSync(current)) fs.mkdirSync(current)
    if (!fs.lstatSync(current).isDirectory() || fs.lstatSync(current).isSymbolicLink()) throw new Error('UNSAFE_OUTPUT_PARENT')
  }
  const file = path.join(resolvedRoot, relative)
  if (fs.existsSync(file)) {
    if (!fs.lstatSync(file).isFile() || fs.lstatSync(file).isSymbolicLink()) throw new Error('UNSAFE_OUTPUT_FILE')
    if (fs.readFileSync(file).equals(bytes)) return
  }
  const temp = `${file}.tmp-${process.pid}-${crypto.randomBytes(4).toString('hex')}`
  try {
    fs.writeFileSync(temp, bytes, { flag: 'wx', mode: 0o600 })
    fs.renameSync(temp, file)
  } finally {
    if (fs.existsSync(temp)) fs.unlinkSync(temp)
  }
}

// Evidence objects are immutable: an existing address is either the same bytes (NOOP)
// or corruption.  Unlike the stable manifest path, evidence is never repaired in place.
function writeContentAddressedEvidence(root, { kind, bytes }) {
  if (!['finmind-response-body', 'finmind-descriptor'].includes(kind) || !Buffer.isBuffer(bytes)) throw new Error('RAW_EVIDENCE_BAD_INPUT')
  const digest = crypto.createHash('sha256').update(bytes).digest('hex')
  const relative = `data/raw/${digest}.${kind === 'finmind-descriptor' ? 'json' : 'txt'}`
  const existing = assertSafeExistingFile(root, relative, 'UNSAFE_RAW_EVIDENCE')
  if (existing) {
    if (!fs.readFileSync(existing).equals(bytes)) throw new Error('RAW_EVIDENCE_DRIFT')
  } else {
    const file = path.join(assertSafeRoot(root), relative)
    const temp = `${file}.tmp-${process.pid}-${crypto.randomBytes(4).toString('hex')}`
    try {
      fs.writeFileSync(temp, bytes, { flag: 'wx', mode: 0o600 })
      try { fs.linkSync(temp, file) } catch (error) {
        if (error?.code !== 'EEXIST') throw error
        const raced = assertSafeExistingFile(root, relative, 'UNSAFE_RAW_EVIDENCE')
        if (!raced || !fs.readFileSync(raced).equals(bytes)) throw new Error('RAW_EVIDENCE_DRIFT')
      }
    } finally {
      if (fs.existsSync(temp)) fs.unlinkSync(temp)
    }
  }
  const readback = fs.readFileSync(assertSafeExistingFile(root, relative, 'UNSAFE_RAW_EVIDENCE'))
  if (!readback.equals(bytes)) throw new Error('RAW_EVIDENCE_READBACK_FAILED')
  return { path: relative, sha256: digest, bytes: bytes.length }
}

// Read-side counterpart to safeOutput: walks the SAME root→parent→leaf chain before trusting
// an existing file for cache/receipt validation. Previously only the leaf was checked, so a
// parent (or root) swapped to a symlink after the original safe write could still validate as
// "intact" through the leaf's own bytes/symlink check. Returns the real path, or null if the
// chain simply doesn't exist yet (first run — not tampering). Throws errorCode if any existing
// segment along the way is unsafe.
function assertSafeExistingFile(root, relative, errorCode) {
  const parts = validateRelativePath(relative)
  const resolvedRoot = assertSafeRoot(root)
  let current = resolvedRoot
  for (const part of parts.slice(0, -1)) {
    current = path.join(current, part)
    if (!fs.existsSync(current)) return null
    const st = fs.lstatSync(current)
    if (st.isSymbolicLink() || !st.isDirectory()) throw new Error(errorCode)
  }
  const file = path.join(resolvedRoot, relative)
  if (!fs.existsSync(file)) return null
  const st = fs.lstatSync(file)
  if (st.isSymbolicLink() || !st.isFile()) throw new Error(errorCode)
  return file
}

function normalizeStockIds(stockIds) {
  return (Array.isArray(stockIds) ? stockIds : [])
    .map((s) => (typeof s === 'string' ? { code: s, name: '' } : { code: String(s?.code || ''), name: String(s?.name || '') }))
    .filter((s) => s.code)
}

function relatedStockIdsFor(text, normalizedStockIds) {
  const haystack = text.toLowerCase()
  return normalizedStockIds
    .filter((s) => haystack.includes(s.code.toLowerCase()) || (s.name && haystack.includes(s.name.toLowerCase())))
    .map((s) => s.code)
}

function receiptIntact(podcastRoot, receipt) {
  if (!/^data\/raw\/[a-f0-9]{64}\.txt$/u.test(receipt?.path || '')) return false
  let full
  try {
    full = assertSafeExistingFile(podcastRoot, receipt.path, 'UNSAFE_RAW_RECEIPT')
  } catch {
    return false // parent/root swapped to a symlink since the safe write — never intact
  }
  if (!full) return false
  const bytes = fs.readFileSync(full)
  return bytes.length === receipt.bytes && crypto.createHash('sha256').update(bytes).digest('hex') === receipt.sha256
}

// Once a research brief has pinned this manifest, a late collector must not
// replace it with another snapshot.  The raw RSS bytes are content-addressed,
// but the manifest path is intentionally stable for the brief contract; without
// this check an older concurrent fetch can land after writing prepare and make
// the already-bound brief fail (or, worse, silently lose an article).
function consumedNewsManifestPins(podcastRoot, episodeArg, manifestPath) {
  const pins = []
  for (const phase of ['research', 'writing']) {
    const briefRelative = `${episodeArg}/cowork/brief.${phase}.json`
    let briefFile
    try {
      briefFile = assertSafeExistingFile(podcastRoot, briefRelative, 'UNSAFE_NEWS_BRIEF')
    } catch {
      throw new Error('UNSAFE_NEWS_BRIEF')
    }
    if (!briefFile) continue
    let brief
    try { brief = JSON.parse(fs.readFileSync(briefFile, 'utf8')) } catch { continue }
    for (const item of (Array.isArray(brief.required_inputs) ? brief.required_inputs : [])) {
      if (item?.path === manifestPath && /^[a-f0-9]{64}$/u.test(item.sha256) && Number.isInteger(item.bytes)) {
        pins.push({ phase, sha256: item.sha256, bytes: item.bytes })
      }
    }
  }
  const unique = new Map(pins.map((pin) => [`${pin.sha256}:${pin.bytes}`, pin]))
  if (unique.size > 1) throw new Error('RESEARCH_NEWS_BRIEF_PIN_CONFLICT')
  return [...unique.values()]
}

export async function collectResearchNews({
  podcastRoot,
  episodeArg,
  asOfDate,
  selectionContext = null,
  stockIds = [],
  fetchedAt,
  fetchImpl = fetch,
  sources = DEFAULT_SOURCES,
  supplemental = null,
}) {
  if (!/^ep[1-9][0-9]*$/u.test(episodeArg) || !isValidCalendarDayKey(asOfDate)) throw new Error('INVALID_EPISODE_DATE')
  if (!Array.isArray(sources) || !sources.length) throw new Error('NO_NEWS_SOURCES')
  // Caller may legitimately omit fetchedAt (real cron use) — that means "use real now", not
  // an error. An explicitly-passed unparseable value is still rejected, not silently coerced.
  const now = fetchedAt === undefined ? new Date() : new Date(fetchedAt)
  if (Number.isNaN(now.getTime())) throw new Error('INVALID_FETCHED_AT')
  for (const source of sources) assertAllowedSourceUrl(source.url) // fail closed before any network call

  const normalizedStockIds = normalizeStockIds(stockIds)
  const manifestPath = `${episodeArg}/editorial-intake-sources/research/research-news.json`
  const fingerprint = crypto
    .createHash('sha256')
    .update(
      JSON.stringify({
        episodeArg,
        asOfDate,
        window_coverage_policy: 3,
        manifest_version: MANIFEST_VERSION,
        url_normalization_policy: URL_NORMALIZATION_POLICY,
        event_hint_policy: EVENT_HINT_POLICY,
        selectionContext,
        stockIds: normalizedStockIds,
        // publisher/kind matter, not just url: relabeling a source (e.g. flipping
        // original_article↔aggregator) must invalidate the cache, not silently reuse it.
        sources: sources.map((s) => ({ url: s.url, publisher: s.publisher || null, kind: s.kind || null })),
        supplemental,
      })
    )
    .digest('hex')

  const existingPath = assertSafeExistingFile(podcastRoot, manifestPath, 'UNSAFE_NEWS_MANIFEST')
  let prior = null
  if (existingPath) {
    try {
      prior = JSON.parse(fs.readFileSync(existingPath, 'utf8'))
    } catch {
      prior = null // corrupt manifest is treated as absent, never trusted as-is
    }
  }
  if (prior) {
    // Supplemental evidence is immutable rather than a refreshable cache layer.  If its
    // descriptor/body chain has drifted, never turn that into an RSS/FinMind retry (and,
    // critically, never overwrite evidence already consumed by a brief).
    if (Array.isArray(prior.supplemental_sources) && prior.supplemental_sources.length > 0) {
      try { validateSupplementalSources(podcastRoot, prior) } catch (error) {
        throw new Error(`RESEARCH_NEWS_SUPPLEMENTAL_CACHE_DRIFT: ${error?.message ?? 'INVALID'}`)
      }
    }
    const priorFetchedMs = Date.parse(prior.retrieved_at)
    const priorDateValid = Number.isFinite(priorFetchedMs)
    // A corrupted retrieved_at must not reach Intl.DateTimeFormat as an Invalid Date — that
    // throws RangeError. Treat it as simply not-fresh instead of crashing the whole call.
    const sameDay = priorDateValid && taipeiDayKey(now) === taipeiDayKey(new Date(priorFetchedMs))
    const elapsedMs = priorDateValid ? now.getTime() - priorFetchedMs : NaN
    const fresh = priorDateValid && Number.isFinite(elapsedMs) && elapsedMs >= 0 && elapsedMs <= TTL_MS && sameDay
    const intact =
      fresh &&
      // A partial manifest (some feed failed) must not be locked in for a full TTL window —
      // the next call should get a bounded retry at the failed source(s), not a frozen stale
      // partial. Only a fully-complete prior fetch is eligible for cache reuse.
      prior.complete === true &&
      prior.version === MANIFEST_VERSION &&
      prior.request_fingerprint === fingerprint &&
      Array.isArray(prior.source_receipts) &&
      prior.source_receipts.length > 0 &&
      prior.source_receipts.every((receipt) => receiptIntact(podcastRoot, receipt))
    if (intact) return { manifest: prior, manifestPath, cacheHit: true }
  }

  const coverage = []
  const gaps = []
  const articles = []
  const quarantine = []
  const receipts = []
  const asOfMidnightUtc = dayKeyToUtcMidnight(asOfDate)

  for (const source of sources) {
    const publisher = source.publisher || 'unknown'
    let fetchResult
    let attempts = 0
    try {
      fetchResult = await fetchFeedWithRetry(source.url, fetchImpl)
      attempts = fetchResult.attempts
    } catch (error) {
      attempts = MAX_ATTEMPTS_PER_FEED
      gaps.push({ source_url: source.url, publisher, reason: error.message })
      coverage.push({ source_url: source.url, publisher, status: 'failed', attempts, raw_item_count: 0, kept_count: 0, reason: error.message })
      continue
    }

    const sha256 = crypto.createHash('sha256').update(fetchResult.bytes).digest('hex')
    const relative = `data/raw/${sha256}.txt`
    safeOutput(podcastRoot, relative, fetchResult.bytes)
    const rawRef = { path: relative, sha256, bytes: fetchResult.bytes.length }
    receipts.push({ ...rawRef, source_url: source.url, fetched_at: now.toISOString() })

    const rawItems = parseRssItems(fetchResult.text)
    let keptCount = 0
    let excludedFuture = 0
    let excludedPostretrieval = 0
    let excludedStale = 0
    let excludedUnsafeLink = 0
    let quarantinedUnknown = 0

    for (const item of rawItems) {
      if (!item.title || !item.link) continue
      // javascript:/data:/credentialed links must never surface as a real article link —
      // reject before it can be labeled original_article, not just when parsing fails.
      if (!isPublicHttpLink(item.link)) {
        excludedUnsafeLink++
        continue
      }
      const rawPubDate = item.pubDate || null
      const parsedDate = rawPubDate ? new Date(rawPubDate) : null
      const dateValid = parsedDate && !Number.isNaN(parsedDate.getTime())
      const text = `${item.title} ${item.description || ''}`
      const relatedStockIds = relatedStockIdsFor(text, normalizedStockIds)
      const base = {
        source: item.source || publisher,
        publisher,
        title: item.title,
        description: item.description,
        publication_date_raw: rawPubDate,
        publication_date_iso: dateValid ? parsedDate.toISOString() : null,
        publication_date_label: dateValid ? dateLabel(parsedDate) : null,
        link: item.link,
        link_kind: linkKindFor(item.link, source),
        related_stock_ids: relatedStockIds,
        full_text_available: false,
        use_policy: USE_POLICY_UNVERIFIED,
        raw_ref: rawRef,
      }
      if (!dateValid) {
        quarantinedUnknown++
        quarantine.push({ ...base, quarantine_reason: 'unparseable_pubDate' })
        continue
      }
      if (parsedDate.getTime() > now.getTime()) {
        excludedPostretrieval++
        continue
      }
      const itemDayUtc = dayKeyToUtcMidnight(taipeiDayKey(parsedDate))
      if (itemDayUtc > asOfMidnightUtc) {
        excludedFuture++
        continue
      }
      const ageDays = (asOfMidnightUtc - itemDayUtc) / 86400000
      if (ageDays > MAX_ARTICLE_AGE_DAYS) {
        excludedStale++
        continue
      }
      keptCount++
      articles.push(base)
    }

    if (rawItems.length > 0 && keptCount === 0) {
      gaps.push({ source_url: source.url, publisher, reason: 'NO_ELIGIBLE_ARTICLES_IN_WINDOW' })
    }
    coverage.push({
      source_url: source.url,
      publisher,
      status: rawItems.length === 0 ? 'no-results' : 'ok',
      attempts,
      raw_item_count: rawItems.length,
      kept_count: keptCount,
      excluded_future_count: excludedFuture,
      excluded_postretrieval_count: excludedPostretrieval,
      excluded_stale_count: excludedStale,
      excluded_unsafe_link_count: excludedUnsafeLink,
      quarantined_unknown_date_count: quarantinedUnknown,
      // Feed fetch succeeded (status stays 'ok'/'no-results') but every single item was
      // unusable due to bad dates — a data-quality gap, distinct from a legitimate "the
      // source really posted nothing new". Downstream must not treat these the same.
      all_quarantined: rawItems.length > 0 && quarantinedUnknown === rawItems.length,
    })
  }

  const organized = organizeArticles(articles)
  const supplementalResult = supplemental ? await collectSupplementalSources({
    podcastRoot, asOfDate, stockIds, clock: () => now, fetchImpl,
    writeRawEvidence: evidence => writeContentAddressedEvidence(podcastRoot, evidence),
    ...supplemental,
  }) : null

  const manifest = {
    version: MANIFEST_VERSION,
    url_normalization_policy: URL_NORMALIZATION_POLICY,
    event_hint_policy: EVENT_HINT_POLICY,
    episode: episodeArg,
    as_of_date: asOfDate,
    as_of_date_label: dateLabel(new Date(`${asOfDate}T12:00:00+08:00`)),
    retrieved_at: now.toISOString(),
    retrieved_at_label: dateLabel(now),
    retro_collected: taipeiDayKey(now) > asOfDate,
    request_fingerprint: fingerprint,
    selection_context: selectionContext,
    stock_ids: normalizedStockIds,
    coverage,
    articles: organized.articles,
    event_hints: organized.eventHints,
    supplemental_sources: supplementalResult?.supplemental_sources ?? [],
    event_candidates: supplementalResult?.event_candidates ?? [],
    supplemental_quarantine: supplementalResult?.quarantine ?? [],
    quarantine,
    source_receipts: receipts,
    gaps: [...gaps, ...(supplementalResult?.gaps ?? [])],
    // complete tracks feed-fetch completion only (did every source respond and parse).
    // usable_article_count / has_data_quality_gap are the separate signal for "did we end
    // up with anything Cowork can actually use" — a fully-quarantined feed is complete:true
    // but must not be mistaken for a legitimate zero-news day.
    complete: coverage.every((c) => c.status !== 'failed') && (supplementalResult?.complete ?? true),
    supplemental_request_receipt: supplementalResult ? { mode: supplementalResult.mode, request_budget: supplementalResult.request_budget, upstream_requests: supplementalResult.upstream_requests, base_fetch_invocations: supplementalResult.base_fetch_invocations, query_window: supplementalResult.query_window } : null,
    usable_article_count: organized.articles.length,
    has_data_quality_gap: coverage.some((c) => c.all_quarantined === true),
  }
  const manifestBytes = Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`)
  const pins = consumedNewsManifestPins(podcastRoot, episodeArg, manifestPath)
  if (pins.length) {
    const pinned = pins[0]
    const currentPath = assertSafeExistingFile(podcastRoot, manifestPath, 'UNSAFE_NEWS_MANIFEST')
    const current = currentPath ? fs.readFileSync(currentPath) : null
    const candidateSha = crypto.createHash('sha256').update(manifestBytes).digest('hex')
    const candidateMatches = candidateSha === pinned.sha256 && manifestBytes.length === pinned.bytes
    const currentMatches = current && current.length === pinned.bytes &&
      crypto.createHash('sha256').update(current).digest('hex') === pinned.sha256
    if (!candidateMatches || !currentMatches) {
      throw new Error(
        `RESEARCH_NEWS_CONSUMED brief 已綁定 ${pinned.sha256}/${pinned.bytes}，拒絕覆寫 ${manifestPath}`
      )
    }
  }
  safeOutput(podcastRoot, manifestPath, manifestBytes)
  return { manifest, manifestPath, cacheHit: false }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  console.error('由 prepare-cowork-materials 呼叫 collectResearchNews；不接受未列入 allowlist 的來源。')
  process.exitCode = 2
}
