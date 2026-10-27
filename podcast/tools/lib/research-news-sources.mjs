import crypto from 'node:crypto'
import fs from './podcast-native-read-fs.mjs'
import { isNativeReadContextError } from './podcast-native-read-context.mjs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const sha = b => crypto.createHash('sha256').update(b).digest('hex')
const DAY = 86400000
const CAPTURE_MAX_BYTES = 2 * 1024 * 1024
const CAPTURE_TIMEOUT_MS = 8000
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

async function captureClone(response) {
  if (!response || typeof response.clone !== 'function') throw Error('CLONE_UNAVAILABLE')
  const clone = response.clone()
  if (!clone.body || typeof clone.body.getReader !== 'function') {
    // arrayBuffer() offers neither an incremental size limit nor a cancellable reader.
    // Materialising it and checking afterwards would leave this clone-only side path
    // unbounded in both memory and time.  The original response remains untouched and
    // authoritative; fail this optional evidence capture closed instead.
    throw Error('CAPTURE_READER_UNAVAILABLE')
  }
  const reader = clone.body.getReader()
  const chunks = []
  let length = 0
  let timer
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(Error('CAPTURE_TIMEOUT')), CAPTURE_TIMEOUT_MS)
  })
  try {
    while (true) {
      const { done, value } = await Promise.race([reader.read(), timeout])
      if (done) return Buffer.concat(chunks, length)
      const chunk = Buffer.from(value)
      length += chunk.length
      if (length > CAPTURE_MAX_BYTES) throw Error('CAPTURE_TOO_LARGE')
      chunks.push(chunk)
    }
  } finally {
    clearTimeout(timer)
    // A tee branch can make cancel wait for the original consumer.  Initiate it, handle
    // rejection, but deliberately do not await it or touch the original response.
    Promise.resolve(reader.cancel()).catch(() => {})
  }
}

function decodeCapturedRows(bytes) {
  let payload
  try { payload = JSON.parse(new TextDecoder('utf-8').decode(bytes)) } catch (error) { if (isNativeReadContextError(error)) throw error; throw Error('CAPTURE_JSON_INVALID') }
  const rows = payload?.data == null ? [] : payload.data
  if (!Array.isArray(rows)) throw Error('CAPTURE_SCHEMA_INVALID')
  return rows
}

function transportRefFromDescriptor(payload) {
  const ref = payload.transport_ref
  if (!ref || ref.version !== 'finmind-governed-response/v1' || ref.origin !== 'P1_queryFinMindDataset_fetchImpl' ||
      !ref.body_ref || ref.body_ref.sha256 !== ref.body_sha256 || ref.body_ref.bytes !== ref.body_bytes) {
    throw Error('SUPPLEMENTAL_TRANSPORT_REF_INVALID')
  }
  return ref
}

export async function collectSupplementalSources({ podcastRoot, workspaceRoot, stockIds = [], asOfDate, windowDays = 14, mode = 'pin-only', requestBudget = 0, sourceRefs = [], clock = () => new Date(), fetchImpl, writeRawEvidence }) {
  if (!validDay(asOfDate) || !['pin-only', 'governed'].includes(mode) || !Number.isInteger(requestBudget) || requestBudget < 0) throw Error('SUPPLEMENTAL_BAD_OPTIONS')
  const now = clock()
  if (!(now instanceof Date) || Number.isNaN(now.getTime())) throw Error('SUPPLEMENTAL_BAD_CLOCK')
  const codes = [...new Set(stockIds.map(x => String(typeof x === 'string' ? x : x?.code ?? '')).filter(Boolean))].sort()
  const startDate = new Date(Date.parse(`${asOfDate}T00:00:00Z`) - (windowDays - 1) * DAY).toISOString().slice(0, 10)
  const pins = new Map(sourceRefs.filter(x => x?.source_type === 'finmind_news_pin').map(x => [String(x.code), x]))
  const supplemental_sources = [], event_candidates = [], quarantine = [], gaps = []
  let upstream_requests = 0, base_fetch_invocations = 0, query = null
  if (mode === 'governed') {
    if (!path.isAbsolute(workspaceRoot ?? '')) throw Error('SUPPLEMENTAL_WORKSPACE_REQUIRED')
    const weekday = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Taipei', weekday: 'short' }).format(now)
    if (['Wed', 'Fri'].includes(weekday)) throw Error('RESEARCH_FINMIND_BLOCKED')
    const registryPath = path.join(podcastRoot, 'episode-registry.json')
    let registry
    try { registry = JSON.parse(fs.readFileSync(registryPath, 'utf8')) } catch (error) { if (isNativeReadContextError(error)) throw error; throw Error('RESEARCH_FINMIND_BAD_REGISTRY') }
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
    const episodes = registry?.episodes
    if (!episodes || typeof episodes !== 'object') throw Error('RESEARCH_FINMIND_BAD_REGISTRY')
    if (Object.values(episodes).some(episode => episode?.air_date === today)) throw Error('RESEARCH_FINMIND_BLOCKED')
    const module = path.join(workspaceRoot, 'api/_lib/finmind-governor.js')
    if (!fs.existsSync(module)) throw Error('SUPPLEMENTAL_GOVERNOR_MISSING')
    ;({ queryFinMindDataset: query } = await import(pathToFileURL(module).href))
    if (typeof query !== 'function') throw Error('SUPPLEMENTAL_GOVERNOR_INTERFACE_MISSING')
  }
  for (const code of codes) {
    const pin = pins.get(code)
    let rows, retrievedAt, rawRef, transportBinding = null
    if (pin) {
      const bytes = readRef(podcastRoot, pin); const payload = JSON.parse(bytes)
      if (payload.dataset !== 'TaiwanStockNews' || String(payload.code) !== code || payload.start_date !== startDate || payload.end_date !== asOfDate || !Array.isArray(payload.rows)) throw Error('SUPPLEMENTAL_PIN_DESCRIPTOR_MISMATCH')
      retrievedAt = payload.retrieved_at
      if (!Number.isFinite(Date.parse(retrievedAt)) || Date.parse(retrievedAt) > now.getTime()) throw Error('SUPPLEMENTAL_BAD_RETRIEVED_AT')
      rows = payload.rows; rawRef = { path: pin.path, sha256: pin.sha256, bytes: pin.bytes }
      transportBinding = pin.transport_binding ?? null
      if (transportBinding && transportBinding !== 'finmind-governed-response/v1') throw Error('SUPPLEMENTAL_TRANSPORT_BINDING_INVALID')
      if (transportBinding === 'finmind-governed-response/v1' || payload.transport_ref) {
        const transport = transportRefFromDescriptor(payload)
        const body = readRef(podcastRoot, transport.body_ref)
        if (sha(body) !== transport.body_sha256 || body.length !== transport.body_bytes ||
            JSON.stringify(decodeCapturedRows(body)) !== JSON.stringify(rows)) throw Error('SUPPLEMENTAL_TRANSPORT_BODY_MISMATCH')
      }
    } else if (mode === 'pin-only') { gaps.push({ source_type: 'finmind_news_media_claim', stock_id: code, reason: 'PIN_MISSING', required: true }); continue }
    else {
      if (upstream_requests >= requestBudget) { gaps.push({ source_type: 'finmind_news_media_claim', stock_id: code, reason: 'REQUEST_BUDGET_EXCEEDED', required: true }); continue }
      upstream_requests++
      let capture
      const baseFetch = fetchImpl ?? globalThis.fetch
      const scopedFetch = (...args) => {
        base_fetch_invocations++
        return Promise.resolve(baseFetch(...args)).then(response => {
          try { capture = Promise.resolve(captureClone(response)).then(bytes => ({ ok: true, bytes }), error => ({ ok: false, error })) }
          catch (error) { if (isNativeReadContextError(error)) throw error; capture = Promise.resolve({ ok: false, error }) }
          return response
        })
      }
      let queriedRows
      try { queriedRows = await query('news', { code, startDate, endDate: asOfDate, fetchImpl: scopedFetch }) } catch (error) {
        if (isNativeReadContextError(error)) throw error
        if (capture) await capture
        gaps.push({ source_type: 'finmind_news_media_claim', stock_id: code, reason: `GOVERNOR_${error?.status ?? error?.message ?? 'ERROR'}`, required: true }); continue
      }
      const captured = capture ? await capture : { ok: false, error: Error('CAPTURE_NOT_STARTED') }
      if (!captured.ok) { gaps.push({ source_type: 'finmind_news_media_claim', stock_id: code, reason: `RAW_CAPTURE_${captured.error?.message ?? 'ERROR'}`, required: true }); continue }
      let capturedRows
      try { capturedRows = decodeCapturedRows(captured.bytes) } catch (error) { if (isNativeReadContextError(error)) throw error; gaps.push({ source_type: 'finmind_news_media_claim', stock_id: code, reason: `RAW_CAPTURE_${error.message}`, required: true }); continue }
      if (JSON.stringify(capturedRows) !== JSON.stringify(queriedRows)) { gaps.push({ source_type: 'finmind_news_media_claim', stock_id: code, reason: 'RAW_CAPTURE_QUERY_MISMATCH', required: true }); continue }
      if (typeof writeRawEvidence !== 'function') { gaps.push({ source_type: 'finmind_news_media_claim', stock_id: code, reason: 'RAW_EVIDENCE_WRITER_MISSING', required: true }); continue }
      retrievedAt = now.toISOString(); rows = queriedRows
      try {
        const bodyRef = await writeRawEvidence({ kind: 'finmind-response-body', bytes: captured.bytes })
        const descriptor = { dataset: 'TaiwanStockNews', code, start_date: startDate, end_date: asOfDate, retrieved_at: retrievedAt, rows,
          transport_ref: { version: 'finmind-governed-response/v1', origin: 'P1_queryFinMindDataset_fetchImpl', body_ref: bodyRef, body_sha256: sha(captured.bytes), body_bytes: captured.bytes.length } }
        const descriptorBytes = Buffer.from(`${JSON.stringify(descriptor)}\n`)
        const descriptorRef = await writeRawEvidence({ kind: 'finmind-descriptor', bytes: descriptorBytes })
        rawRef = descriptorRef
        transportBinding = 'finmind-governed-response/v1'
      } catch (error) { if (isNativeReadContextError(error)) throw error; gaps.push({ source_type: 'finmind_news_media_claim', stock_id: code, reason: `RAW_EVIDENCE_${error?.message ?? 'WRITE_ERROR'}`, required: true }); continue }
    }
    const normalized = rowsToCandidates(rows, { code, startDate, endDate: asOfDate, retrievedAt, rawRef })
    event_candidates.push(...normalized.filter(x => !x.quarantine_reason)); quarantine.push(...normalized.filter(x => x.quarantine_reason))
    supplemental_sources.push({ source_type: 'finmind_news_media_claim', publisher_or_dataset: 'TaiwanStockNews', credential_free_request_descriptor: { dataset: 'TaiwanStockNews', code, start_date: startDate, end_date: asOfDate }, publication_date_raw: null, publication_date_parsed: null, event_date_or_null: null, retrieved_at: retrievedAt, raw_refs_sha256_bytes: [rawRef], ...(transportBinding ? { transport_binding: transportBinding } : {}), coverage: { row_count: rows.length, eligible_count: normalized.filter(x => !x.quarantine_reason).length }, gaps: [], provenance: 'content-addressed_pin', degraded: false })
  }
  return { mode, request_budget: requestBudget, upstream_requests, base_fetch_invocations, query_window: { start_date: startDate, end_date: asOfDate }, supplemental_sources, event_candidates, quarantine, gaps, complete: !gaps.some(x => x.required) }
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
      try { payload = JSON.parse(bytes) } catch (error) { if (isNativeReadContextError(error)) throw error; throw Error('SUPPLEMENTAL_RAW_SCHEMA_ERROR') }
      const descriptor = source.credential_free_request_descriptor
      if (payload.dataset !== 'TaiwanStockNews' || descriptor?.dataset !== 'TaiwanStockNews' ||
          String(payload.code) !== String(descriptor.code) || payload.start_date !== descriptor.start_date ||
          payload.end_date !== descriptor.end_date || !Array.isArray(payload.rows) ||
          payload.retrieved_at !== source.retrieved_at) throw Error('SUPPLEMENTAL_SOURCE_DESCRIPTOR_MISMATCH')
      const transportBinding = source.transport_binding ?? null
      if (transportBinding && transportBinding !== 'finmind-governed-response/v1') throw Error('SUPPLEMENTAL_TRANSPORT_BINDING_INVALID')
      if (transportBinding === 'finmind-governed-response/v1' || payload.transport_ref) {
        const transport = transportRefFromDescriptor(payload)
        const body = readRef(root, transport.body_ref)
        if (sha(body) !== transport.body_sha256 || body.length !== transport.body_bytes ||
            JSON.stringify(decodeCapturedRows(body)) !== JSON.stringify(payload.rows)) throw Error('SUPPLEMENTAL_TRANSPORT_BODY_MISMATCH')
        receipts.set(transport.body_ref.path, transport.body_ref)
      }
      const normalized = rowsToCandidates(payload.rows, { code: String(payload.code), startDate: payload.start_date,
        endDate: payload.end_date, retrievedAt: payload.retrieved_at, rawRef: ref })
      expectedRows.push(...normalized.filter(row => !row.quarantine_reason))
      expectedQuarantine.push(...normalized.filter(row => row.quarantine_reason))
      const expectedSource = { source_type: 'finmind_news_media_claim', publisher_or_dataset: 'TaiwanStockNews',
        credential_free_request_descriptor: descriptor, publication_date_raw: null, publication_date_parsed: null,
        event_date_or_null: null, retrieved_at: payload.retrieved_at, raw_refs_sha256_bytes: [ref],
        ...(transportBinding ? { transport_binding: transportBinding } : {}),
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
