import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const sha = b => crypto.createHash('sha256').update(b).digest('hex')
const DAY = 86400000
function validDay(v) { return /^\d{4}-\d{2}-\d{2}$/u.test(v ?? '') && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v }
function readRef(root, ref) {
  if (!ref || typeof ref.path !== 'string' || path.isAbsolute(ref.path) || ref.path.split(/[\\/]/u).some(x => !x || x === '..')) throw Error('SUPPLEMENTAL_UNSAFE_REF')
  let file = path.resolve(root)
  for (const part of ref.path.split('/')) { file = path.join(file, part); if (fs.lstatSync(file).isSymbolicLink()) throw Error('SUPPLEMENTAL_SYMLINK_REF') }
  const bytes = fs.readFileSync(file)
  if (bytes.length !== ref.bytes || sha(bytes) !== ref.sha256) throw Error('SUPPLEMENTAL_RAW_DRIFT')
  return bytes
}
function safeUrl(value) {
  const u = new URL(value)
  if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password || [...u.searchParams.keys()].some(k => /token|key|auth|secret|credential/iu.test(k))) throw Error('SUPPLEMENTAL_CREDENTIAL_LEAK')
  return u.toString()
}
function rowsToCandidates(rows, { code, startDate, endDate, retrievedAt, rawRef }) {
  if (!Array.isArray(rows)) throw Error('SUPPLEMENTAL_SCHEMA_ERROR')
  return rows.map((row, index) => {
    if (!row || typeof row.title !== 'string' || !row.title.trim() || typeof row.link !== 'string') throw Error('SUPPLEMENTAL_SCHEMA_ERROR')
    const rawDate = row.date ?? row.publication_date
    const parsed = typeof rawDate === 'string' && /^\d{4}-\d{2}-\d{2}/u.test(rawDate) ? rawDate.slice(0, 10) : null
    const reason = !parsed ? 'unknown_publication_date' : parsed < startDate ? 'outside_window' : parsed > endDate ? 'future_or_outside_window' : Date.parse(`${parsed}T00:00:00Z`) > Date.parse(retrievedAt) ? 'post_retrieval' : null
    const candidate = {
      event_candidate_id: `finmind_${code}_${sha(Buffer.from(`${index}\n${row.title}\n${row.link}`)).slice(0, 16)}`,
      source_type: 'finmind_news_media_claim', publisher_or_dataset: row.source || 'TaiwanStockNews', stock_id: code,
      title: row.title, description: row.description ?? null, canonical_url: safeUrl(row.link), url_variants: [row.link],
      publication_date_raw: rawDate ?? null, publication_date_parsed: parsed, event_date_or_null: null,
      retrieved_at: retrievedAt, raw_ref: rawRef, provenance: 'FinMind TaiwanStockNews media claim; not company-official confirmation',
      degraded: false, evidence_independence: 'unknown_unverified', claim_status: 'unverified',
    }
    return reason ? { ...candidate, quarantine_reason: reason } : candidate
  })
}

export async function collectSupplementalSources({ podcastRoot, workspaceRoot, stockIds = [], asOfDate, windowDays = 14, mode = 'pin-only', requestBudget = 0, sourceRefs = [], clock = () => new Date(), fetchImpl }) {
  if (!validDay(asOfDate) || !['pin-only', 'governed'].includes(mode) || !Number.isInteger(requestBudget) || requestBudget < 0) throw Error('SUPPLEMENTAL_BAD_OPTIONS')
  const now = clock()
  if (!(now instanceof Date) || Number.isNaN(now.getTime())) throw Error('SUPPLEMENTAL_BAD_CLOCK')
  const codes = [...new Set(stockIds.map(x => String(typeof x === 'string' ? x : x?.code ?? '')).filter(Boolean))].sort()
  const startDate = new Date(Date.parse(`${asOfDate}T00:00:00Z`) - (windowDays - 1) * DAY).toISOString().slice(0, 10)
  const pins = new Map(sourceRefs.filter(x => x?.source_type === 'finmind_news_pin').map(x => [String(x.code), x]))
  const supplemental_sources = [], event_candidates = [], quarantine = [], gaps = []
  let upstream_requests = 0, query = null
  if (mode === 'governed') {
    if (!path.isAbsolute(workspaceRoot ?? '')) throw Error('SUPPLEMENTAL_WORKSPACE_REQUIRED')
    const weekday = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Taipei', weekday: 'short' }).format(now)
    if (['Wed', 'Fri'].includes(weekday)) throw Error('RESEARCH_FINMIND_BLOCKED')
    const registryPath = path.join(podcastRoot, 'episode-registry.json')
    let registry
    try { registry = JSON.parse(fs.readFileSync(registryPath, 'utf8')) } catch { throw Error('RESEARCH_FINMIND_BAD_REGISTRY') }
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
    const episodes = registry?.episodes
    if (!episodes || typeof episodes !== 'object') throw Error('RESEARCH_FINMIND_BAD_REGISTRY')
    if (Object.values(episodes).some(episode => episode?.air_date === today)) throw Error('RESEARCH_FINMIND_BLOCKED')
    const module = path.join(workspaceRoot, 'api/_lib/finmind-governor.js')
    if (!fs.existsSync(module)) throw Error('SUPPLEMENTAL_GOVERNOR_MISSING')
    ;({ queryFinMindDataset: query } = await import(pathToFileURL(module).href))
    if (typeof query !== 'function') throw Error('SUPPLEMENTAL_GOVERNOR_INTERFACE_MISSING')
    // The audited governor returns decoded rows, not the exact response bytes.  A
    // content-addressed receipt therefore cannot be produced.  Refuse before a
    // quota-bearing call rather than spending quota on a result we must discard.
    throw Error('SUPPLEMENTAL_RAW_TRANSPORT_UNAVAILABLE')
  }
  for (const code of codes) {
    const pin = pins.get(code)
    let rows, retrievedAt, rawRef
    if (pin) {
      const bytes = readRef(podcastRoot, pin); const payload = JSON.parse(bytes)
      if (payload.dataset !== 'TaiwanStockNews' || String(payload.code) !== code || payload.start_date !== startDate || payload.end_date !== asOfDate || !Array.isArray(payload.rows)) throw Error('SUPPLEMENTAL_PIN_DESCRIPTOR_MISMATCH')
      retrievedAt = payload.retrieved_at
      if (!Number.isFinite(Date.parse(retrievedAt)) || Date.parse(retrievedAt) > now.getTime()) throw Error('SUPPLEMENTAL_BAD_RETRIEVED_AT')
      rows = payload.rows; rawRef = { path: pin.path, sha256: pin.sha256, bytes: pin.bytes }
    } else if (mode === 'pin-only') { gaps.push({ source_type: 'finmind_news_media_claim', stock_id: code, reason: 'PIN_MISSING', required: true }); continue }
    else {
      if (upstream_requests >= requestBudget) { gaps.push({ source_type: 'finmind_news_media_claim', stock_id: code, reason: 'REQUEST_BUDGET_EXCEEDED', required: true }); continue }
      upstream_requests++
      try { await query('news', { code, startDate, endDate: asOfDate, fetchImpl }) } catch (error) { gaps.push({ source_type: 'finmind_news_media_claim', stock_id: code, reason: `GOVERNOR_${error?.status ?? error?.message ?? 'ERROR'}`, required: true }); continue }
      gaps.push({ source_type: 'finmind_news_media_claim', stock_id: code, reason: 'RAW_RESPONSE_BYTES_UNAVAILABLE', required: true }); continue
    }
    const normalized = rowsToCandidates(rows, { code, startDate, endDate: asOfDate, retrievedAt, rawRef })
    event_candidates.push(...normalized.filter(x => !x.quarantine_reason)); quarantine.push(...normalized.filter(x => x.quarantine_reason))
    supplemental_sources.push({ source_type: 'finmind_news_media_claim', publisher_or_dataset: 'TaiwanStockNews', credential_free_request_descriptor: { dataset: 'TaiwanStockNews', code, start_date: startDate, end_date: asOfDate }, publication_date_raw: null, publication_date_parsed: null, event_date_or_null: null, retrieved_at: retrievedAt, raw_refs_sha256_bytes: [rawRef], coverage: { row_count: rows.length, eligible_count: normalized.filter(x => !x.quarantine_reason).length }, gaps: [], provenance: 'content-addressed_pin', degraded: false })
  }
  return { mode, request_budget: requestBudget, upstream_requests, query_window: { start_date: startDate, end_date: asOfDate }, supplemental_sources, event_candidates, quarantine, gaps, complete: !gaps.some(x => x.required) }
}

export function validateSupplementalSources(root, manifest) {
  const receipts = new Map()
  const expectedRows = []
  const expectedQuarantine = []
  for (const source of manifest.supplemental_sources ?? []) {
    if (source.source_type !== 'finmind_news_media_claim' || source.publisher_or_dataset !== 'TaiwanStockNews' || !Array.isArray(source.raw_refs_sha256_bytes)) throw Error('SUPPLEMENTAL_SOURCE_INVALID')
    for (const ref of source.raw_refs_sha256_bytes) {
      const bytes = readRef(root, ref)
      let payload
      try { payload = JSON.parse(bytes) } catch { throw Error('SUPPLEMENTAL_RAW_SCHEMA_ERROR') }
      const descriptor = source.credential_free_request_descriptor
      if (payload.dataset !== 'TaiwanStockNews' || descriptor?.dataset !== 'TaiwanStockNews' ||
          String(payload.code) !== String(descriptor.code) || payload.start_date !== descriptor.start_date ||
          payload.end_date !== descriptor.end_date || !Array.isArray(payload.rows) ||
          payload.retrieved_at !== source.retrieved_at) throw Error('SUPPLEMENTAL_SOURCE_DESCRIPTOR_MISMATCH')
      const normalized = rowsToCandidates(payload.rows, { code: String(payload.code), startDate: payload.start_date,
        endDate: payload.end_date, retrievedAt: payload.retrieved_at, rawRef: ref })
      expectedRows.push(...normalized.filter(row => !row.quarantine_reason))
      expectedQuarantine.push(...normalized.filter(row => row.quarantine_reason))
      const expectedSource = { source_type: 'finmind_news_media_claim', publisher_or_dataset: 'TaiwanStockNews',
        credential_free_request_descriptor: descriptor, publication_date_raw: null, publication_date_parsed: null,
        event_date_or_null: null, retrieved_at: payload.retrieved_at, raw_refs_sha256_bytes: [ref],
        coverage: { row_count: payload.rows.length, eligible_count: normalized.filter(row => !row.quarantine_reason).length },
        gaps: [], provenance: 'content-addressed_pin', degraded: false }
      if (JSON.stringify(source) !== JSON.stringify(expectedSource)) throw Error('SUPPLEMENTAL_SOURCE_SEMANTIC_DRIFT')
      receipts.set(ref.path, ref)
    }
  }
  for (const row of [...(manifest.event_candidates ?? []), ...(manifest.supplemental_quarantine ?? [])]) {
    const ref = receipts.get(row.raw_ref?.path)
    if (!ref || ref.sha256 !== row.raw_ref.sha256 || ref.bytes !== row.raw_ref.bytes) throw Error('SUPPLEMENTAL_ROW_MISSING_RAW')
    safeUrl(row.canonical_url)
  }
  if (JSON.stringify(manifest.event_candidates ?? []) !== JSON.stringify(expectedRows) ||
      JSON.stringify(manifest.supplemental_quarantine ?? []) !== JSON.stringify(expectedQuarantine)) {
    throw Error('SUPPLEMENTAL_ROW_SEMANTIC_DRIFT')
  }
  return [...receipts.values()]
}
