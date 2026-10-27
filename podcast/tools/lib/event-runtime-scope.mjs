import crypto from 'node:crypto'
import fs from './podcast-native-read-fs.mjs'
import { isNativeReadContextError } from './podcast-native-read-context.mjs'
import path from 'node:path'
import { resolvePriorFriday } from './previous-friday.mjs'

export const EVENT_RUNTIME_SCOPE_SCHEMA = 'podcast-event-runtime-scope/v1'
export const EVENT_RUNTIME_SCOPE_ROLE = 'event_runtime_scope'
export const eventRuntimeScopePath = episode => `${episode}/cowork/event-runtime-scope.json`
const DATE = /^\d{4}-\d{2}-\d{2}$/u
const HASH = /^[a-f0-9]{64}$/u
const REGISTER_SCHEMA = 'friday-event-forward/v1'
const REVIEW_SCHEMA = 'friday-event-review/v3'
const COMPOUND_PUBLIC_SUFFIXES = new Set([
  'co.jp', 'co.uk', 'com.au', 'com.cn', 'com.tw', 'edu.tw', 'gov.cn', 'gov.tw',
  'net.tw', 'org.tw',
])
const DISCLAIMER = '本投影只涵蓋已綁定的事件與來源；RSS complete 只代表已配置 feed 的抓取／解析完成，不能發現所有未知事件，也不代表 AI 已採用、已讀 PDF 正文或活動確已發生。'

function registrableDomain(hostname) {
  const host = hostname.toLowerCase().replace(/\.$/u, '')
  if (!host.includes('.') || /^\d{1,3}(?:\.\d{1,3}){3}$/u.test(host) || host.includes(':')) return host
  const labels = host.split('.')
  const suffix = labels.slice(-2).join('.')
  return COMPOUND_PUBLIC_SUFFIXES.has(suffix) && labels.length >= 3
    ? labels.slice(-3).join('.')
    : suffix
}

function safeRelative(relative) {
  if (typeof relative !== 'string' || path.isAbsolute(relative) || relative.includes('\\') ||
      relative.split('/').some(part => !part || part === '.' || part === '..')) throw Error(`EVENT_SCOPE_UNSAFE_PATH ${String(relative)}`)
  return relative
}

function readBytes(root, relative, role) {
  safeRelative(relative)
  let current = path.resolve(root)
  assertRealDirectoryChain(current, 'SOURCE')
  for (const part of relative.split('/')) {
    current = path.join(current, part)
    let stat
    try { stat = fs.lstatSync(current) } catch (error) { if (isNativeReadContextError(error)) throw error; throw Error(`EVENT_SCOPE_SOURCE_MISSING ${relative}`) }
    if (stat.isSymbolicLink()) throw Error(`EVENT_SCOPE_SOURCE_SYMLINK ${relative}`)
  }
  if (!fs.statSync(current).isFile()) throw Error(`EVENT_SCOPE_SOURCE_NOT_REGULAR ${relative}`)
  const bytes = fs.readFileSync(current)
  return { bytes, receipt: { path: relative, role, sha256: crypto.createHash('sha256').update(bytes).digest('hex'), bytes: bytes.length } }
}

function assertRealDirectoryChain(directory, label) {
  const resolved = path.resolve(directory)
  const parsed = path.parse(resolved)
  let current = parsed.root
  for (const part of resolved.slice(parsed.root.length).split(path.sep).filter(Boolean)) {
    current = path.join(current, part)
    if (!fs.existsSync(current)) break
    const stat = fs.lstatSync(current)
    if (stat.isSymbolicLink()) throw Error(`EVENT_SCOPE_${label}_SYMLINK ${current}`)
    if (!stat.isDirectory()) throw Error(`EVENT_SCOPE_${label}_NOT_DIRECTORY ${current}`)
  }
}

function readRegular(root, relative, role) {
  const result = readBytes(root, relative, role)
  let value
  try { value = JSON.parse(result.bytes) } catch (error) { if (isNativeReadContextError(error)) throw error; throw Error(`EVENT_SCOPE_SOURCE_INVALID_JSON ${relative}`) }
  return { value, receipt: result.receipt }
}

function receiptCheck(actual, expected) {
  if (!expected || actual.receipt.path !== expected.path || actual.receipt.sha256 !== expected.sha256 || actual.receipt.bytes !== expected.bytes || actual.receipt.role !== expected.role) {
    throw Error(`EVENT_SCOPE_SOURCE_DRIFT ${String(expected?.path ?? actual.receipt.path)}`)
  }
}

function exactKeys(value, keys, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || JSON.stringify(Object.keys(value).sort()) !== JSON.stringify([...keys].sort())) {
    throw Error(`EVENT_SCOPE_${label}_SHAPE`)
  }
}

function validateRegister(doc, identity) {
  if (doc.schema_version !== REGISTER_SCHEMA || doc.episode !== identity.episode || doc.air_date !== identity.air_date || !Array.isArray(doc.events)) {
    throw Error(`EVENT_SCOPE_REGISTER_IDENTITY ${identity.path}`)
  }
  const identities = new Set()
  for (const event of doc.events) {
    exactKeys(event, ['broadcast', 'checkpoint', 'date', 'event_id', 'linked_call_id', 'source', 'stance'], 'REGISTER_EVENT')
    if (!/^[a-z0-9][a-z0-9-]*$/u.test(event.event_id ?? '') || !Array.isArray(event.source) || !event.source.length || typeof event.stance !== 'string' || !event.stance.trim()) throw Error('EVENT_SCOPE_REGISTER_EVENT_INVALID')
    const key = `${identity.path}\0${event.event_id}`
    if (identities.has(key)) throw Error('EVENT_SCOPE_DUPLICATE_EVENT_IDENTITY')
    identities.add(key)
  }
}

function validateReview(doc, episode, airDate, register) {
  const registerReceipt = register.receipt
  if (doc.schema_version !== REVIEW_SCHEMA || doc.episode !== episode || doc.air_date !== airDate || !Array.isArray(doc.events) ||
      doc.status !== 'recording_ready' || doc.source_register?.path !== registerReceipt.path || doc.source_register?.sha256 !== registerReceipt.sha256) throw Error('EVENT_SCOPE_REVIEW_IDENTITY')
  const sourceEvents = new Map(register.value.events.map(row => [row.event_id, row]))
  const ids = new Set()
  const keys = ['broadcast', 'checkpoint', 'date', 'event_id', 'linked_call_id', 'observed_result', 'outcome', 'prior_view', 'source', 'source_event_id', 'stance', 'taiwan_market_implication', 'updated_view']
  for (const row of doc.events) {
    exactKeys(row, keys, 'REVIEW_EVENT')
    const sourceEvent = sourceEvents.get(row.source_event_id)
    if (typeof row.source_event_id !== 'string' || row.event_id !== row.source_event_id || ids.has(row.source_event_id) || !sourceEvent ||
        !['兌現', '未兌現', '延後', '不成案'].includes(row.outcome) || !['維持', '修正', '撤回', '待公布'].includes(row.stance) ||
        typeof row.broadcast !== 'boolean' || !DATE.test(row.date ?? '') || !DATE.test(row.checkpoint ?? '') || !Array.isArray(row.source) || !row.source.length ||
        !['prior_view', 'observed_result', 'taiwan_market_implication', 'updated_view'].every(key => typeof row[key] === 'string' && row[key].trim())) throw Error('EVENT_SCOPE_REVIEW_EVENT_INVALID')
    if (row.prior_view !== sourceEvent.stance || row.date !== sourceEvent.date || row.linked_call_id !== sourceEvent.linked_call_id) throw Error('EVENT_SCOPE_REVIEW_PRIOR_IDENTITY')
    const urls = new Set()
    const domains = new Set()
    const evidenceFloor = sourceEvent.date <= airDate ? sourceEvent.date : null
    const validIdentity = source => {
      if (!source || typeof source !== 'object' || Array.isArray(source) ||
          !['official', 'secondary', 'news'].includes(source.kind) ||
          typeof source.title !== 'string' || source.title.trim().length < 2 ||
          !DATE.test(source.as_of ?? '') || source.as_of > airDate ||
          (evidenceFloor !== null && source.as_of < evidenceFloor) || typeof source.url !== 'string') return false
      try {
        const parsed = new URL(source.url)
        if (!['http:', 'https:'].includes(parsed.protocol) || !parsed.hostname || urls.has(parsed.href)) return false
        const domain = registrableDomain(parsed.hostname)
        if (!domain || domains.has(domain)) return false
        urls.add(parsed.href); domains.add(domain)
        return true
      } catch (error) { if (isNativeReadContextError(error)) throw error; return false }
    }
    if (row.source.length < 2 || !row.source.every(validIdentity) ||
        !row.source.some(source => source.kind === 'official') ||
        !row.source.some(source => ['secondary', 'news'].includes(source.kind))) throw Error('EVENT_SCOPE_REVIEW_SOURCE_INVALID')
    ids.add(row.source_event_id)
  }
}

function normalizeBoundRef(ref, episodeArg) {
  if (!ref || !['event_register', 'event_review'].includes(ref.role)) throw Error('EVENT_SCOPE_KNOWN_REF_ROLE')
  safeRelative(ref.path)
  if (!/^ep[1-9][0-9]*\/event-(?:forward-register|review-verdicts)\.json$/u.test(ref.path)) throw Error('EVENT_SCOPE_KNOWN_REF_UNBOUND')
  if (ref.role === 'event_review' && ref.path !== `${episodeArg}/event-review-verdicts.json`) throw Error('EVENT_SCOPE_REVIEW_CROSS_EPISODE')
  return { path: ref.path, role: ref.role }
}

function sourceScope({ news, documents, intakes, mopsSources, documentSources, marketAsOf }) {
  const coverage = Array.isArray(news?.coverage) ? news.coverage.map(row => ({
    source_url: row.source_url ?? null, publisher: row.publisher ?? null, status: row.status ?? 'unknown',
    raw_item_count: Number.isInteger(row.raw_item_count) ? row.raw_item_count : null,
    kept_count: Number.isInteger(row.kept_count) ? row.kept_count : null,
    all_quarantined: typeof row.all_quarantined === 'boolean' ? row.all_quarantined : null,
  })) : []
  const mops = mopsSources.map(item => ({ id: item.id, ...item.receipt }))
  const docs = Array.isArray(documents?.documents) ? documents.documents.map(row => ({
    stock_id: row.stock_id ?? null, pdf_path: row.pdf_path ?? null,
    receipt: documentSources.find(item => item.receipt.path === row.pdf_path)?.receipt ?? null,
    extraction_status: row.extraction_status ?? 'unknown',
    publication_time_verified: row.publication_time_verified === true ? true : row.publication_time_verified === false ? false : null,
  })) : []
  const gaps = []
  if (!news) gaps.push('rss_manifest_not_bound')
  if (!news?.supplemental_request_receipt) gaps.push('supplemental_supported_but_not_configured')
  if (!coverage.length) gaps.push('configured_rss_coverage_unknown')
  if (!mops.length) gaps.push('mops_roster_not_bound')
  if (!documents) gaps.push('official_documents_manifest_not_bound')
  else if (!docs.length) gaps.push('official_documents_none_bound')
  if (marketAsOf === null) gaps.push('market_as_of_unknown')
  for (const gap of news?.gaps ?? []) gaps.push(`rss:${typeof gap === 'string' ? gap : JSON.stringify(gap)}`)
  for (const gap of documents?.gaps ?? []) gaps.push(`documents:${typeof gap === 'string' ? gap : JSON.stringify(gap)}`)
  for (const intake of intakes) {
    for (const item of intake.value?.required_rechecks ?? []) gaps.push(`manual_required_recheck:${typeof item === 'string' ? item : JSON.stringify(item)}`)
    for (const item of intake.value?.gap_labels ?? []) gaps.push(`manual_gap:${typeof item === 'string' ? item : JSON.stringify(item)}`)
  }
  return {
    rss: {
      configured: Boolean(news), complete: typeof news?.complete === 'boolean' ? news.complete : null,
      usable_article_count: Number.isInteger(news?.usable_article_count) ? news.usable_article_count : null,
      has_data_quality_gap: typeof news?.has_data_quality_gap === 'boolean' ? news.has_data_quality_gap : null,
      coverage,
    },
    unknown_event_coverage: false,
    supplemental_request_receipt: news?.supplemental_request_receipt ?? null,
    mops_rosters: mops,
    official_documents: docs,
    document_coverage: documents?.selection_context?.coverage ?? null,
    gaps: [...new Set(gaps)],
  }
}

function loadInputs({ podcastRoot, episodeArg, knownEventRefs, newsPath, documentsPath, intakePaths }) {
  const root = path.resolve(podcastRoot)
  const registry = readRegular(root, 'episode-registry.json', 'episode_registry')
  const current = registry.value.episodes?.[episodeArg]
  if (!current || !Number.isInteger(current.episode) || !DATE.test(current.air_date ?? '')) throw Error('EVENT_SCOPE_EPISODE_CONTRACT_INVALID')
  const resolvedParent = resolvePriorFriday(registry.value.episodes, { airDate: current.air_date, episode: current.episode })
  if (resolvedParent.ambiguous) throw Error(`EVENT_SCOPE_PARENT_AMBIGUOUS ${resolvedParent.ambiguous.join(',')}`)
  const parentPath = resolvedParent.prior ? `${resolvedParent.prior.episodeArg}/event-forward-register.json` : null
  let refs = knownEventRefs?.map(ref => normalizeBoundRef(ref, episodeArg))
  if (!refs || (parentPath && !refs.some(ref => ref.role === 'event_register'))) {
    refs = refs ?? []
    refs = parentPath ? [{ role: 'event_register', path: parentPath }] : []
    const reviewPath = `${episodeArg}/event-review-verdicts.json`
    if (fs.existsSync(path.join(root, reviewPath))) refs.push({ role: 'event_review', path: reviewPath })
  }
  if (refs.some(ref => ref.role === 'event_register' && ref.path !== parentPath)) throw Error('EVENT_SCOPE_REGISTER_NOT_BOUND_PARENT')
  const duplicateRefs = new Set()
  for (const ref of refs) {
    const key = `${ref.role}\0${ref.path}`
    if (duplicateRefs.has(key) || (ref.role === 'event_review' && refs.filter(item => item.role === ref.role).length > 1)) throw Error('EVENT_SCOPE_DUPLICATE_SOURCE_REF')
    duplicateRefs.add(key)
  }
  const missingParent = Boolean(parentPath && !fs.existsSync(path.join(root, parentPath)))
  const registers = refs.filter(ref => ref.role === 'event_register' && !(missingParent && ref.path === parentPath)).map(ref => readRegular(root, ref.path, ref.role))
  const reviews = refs.filter(ref => ref.role === 'event_review').map(ref => readRegular(root, ref.path, ref.role))
  for (const item of registers) {
    const sourceEpisode = item.receipt.path.split('/')[0]
    const entry = registry.value.episodes?.[sourceEpisode]
    if (!entry || entry.slot_type !== 'fri') throw Error('EVENT_SCOPE_REGISTER_CROSS_EPISODE')
    validateRegister(item.value, { episode: sourceEpisode, air_date: entry.air_date, path: item.receipt.path })
  }
  for (const item of reviews) {
    if (registers.length !== 1) throw Error('EVENT_SCOPE_REVIEW_REGISTER_AMBIGUOUS')
    validateReview(item.value, episodeArg, current.air_date, registers[0])
    const known = new Set(registers[0].value.events.map(row => row.event_id))
    if (item.value.events.some(row => !known.has(row.source_event_id))) throw Error('EVENT_SCOPE_REVIEW_UNKNOWN_EVENT')
  }
  const news = newsPath ? readRegular(root, newsPath, 'research_news') : null
  const documents = documentsPath ? readRegular(root, documentsPath, 'research_documents') : null
  if ([newsPath, documentsPath, ...intakePaths].filter(Boolean).some(relative => !relative.startsWith(`${episodeArg}/`))) throw Error('EVENT_SCOPE_SOURCE_CROSS_EPISODE')
  const intakes = (intakePaths ?? []).map(p => readRegular(root, p, 'editorial_intake'))
  if (news && (news.value.version !== 'research-news/v1' || news.value.episode !== episodeArg)) throw Error('EVENT_SCOPE_NEWS_IDENTITY')
  if (documents && (documents.value.version !== 'research-documents/v1' || documents.value.episode !== episodeArg)) throw Error('EVENT_SCOPE_DOCUMENTS_IDENTITY')
  for (const intake of intakes) if (intake.value.episode && intake.value.episode.toLowerCase() !== episodeArg) throw Error('EVENT_SCOPE_INTAKE_IDENTITY')
  const nestedIdentities = new Set()
  const verifyNested = (row, role) => {
    if (!row || !HASH.test(row.sha256 ?? '')) throw Error(`EVENT_SCOPE_${role.toUpperCase()}_RECEIPT_INVALID`)
    safeRelative(row.path)
    if (!(row.path.startsWith(`${episodeArg}/`) || row.path.startsWith('data/raw/'))) throw Error(`EVENT_SCOPE_${role.toUpperCase()}_CROSS_EPISODE`)
    if (role === 'official_document' && !/^data\/raw\/[a-f0-9]{64}\.pdf$/u.test(row.path)) throw Error('EVENT_SCOPE_OFFICIAL_DOCUMENT_PATH')
    if (role === 'rss_raw' && !/^data\/raw\/[a-f0-9]{64}\.(?:json|html|txt)$/u.test(row.path)) throw Error('EVENT_SCOPE_RSS_RAW_PATH')
    const identity = `${role}\0${row.path}`
    if (nestedIdentities.has(identity)) throw Error('EVENT_SCOPE_DUPLICATE_NESTED_SOURCE')
    nestedIdentities.add(identity)
    const item = readBytes(root, row.path, role)
    if (item.receipt.sha256 !== row.sha256 || (row.bytes !== undefined && item.receipt.bytes !== row.bytes)) throw Error(`EVENT_SCOPE_SOURCE_DRIFT ${row.path}`)
    return item
  }
  const mopsSources = intakes.flatMap(intake => (intake.value.current_source_receipts ?? intake.value.source_receipts ?? [])
    .filter(row => /^mops_conferences_/u.test(row.id ?? '')).map(row => ({ ...verifyNested(row, 'mops_roster'), id: row.id })))
  const newsSources = (news?.value.source_receipts ?? []).map(row => verifyNested(row, 'rss_raw'))
  const documentSources = (documents?.value.source_receipts ?? []).map(row => verifyNested(row, 'official_document'))
  return { registry, current, registers, reviews, news, documents, intakes, mopsSources, newsSources, documentSources, parentPath, missingParent }
}

export function projectEventRuntimeScope({ podcastRoot, episodeArg, researchCutoff, marketAsOf = null, knownEventRefs, newsPath = null, documentsPath = null, intakePaths = [] }) {
  if (!/^ep[1-9][0-9]*$/u.test(episodeArg ?? '') || !DATE.test(researchCutoff ?? '') || (marketAsOf !== null && !DATE.test(marketAsOf))) throw Error('EVENT_SCOPE_ARGUMENT_INVALID')
  const loaded = loadInputs({ podcastRoot, episodeArg, knownEventRefs, newsPath, documentsPath, intakePaths })
  const matches = new Map(loaded.reviews.flatMap(review => review.value.events.map(row => [row.source_event_id, { row, receipt: review.receipt }])))
  const events = loaded.registers.flatMap(register => register.value.events.map(row => {
    const match = matches.get(row.event_id) ?? null
    const pending = match && (match.row.outcome === '延後' || match.row.stance === '待公布')
    const temporal = match && !pending ? 'resolved' : !DATE.test(row.date ?? '') ? 'unknown' : row.date > researchCutoff ? 'future' : row.date === researchCutoff ? 'due' : 'overdue_unresolved'
    return {
      event_id: row.event_id,
      source_register: { episode: register.value.episode, air_date: register.value.air_date, path: register.receipt.path, sha256: register.receipt.sha256 },
      date: row.date ?? null, checkpoint: row.checkpoint ?? null, stance: row.stance, source: row.source,
      temporal_state: temporal,
      unresolved_reason: pending ? 'matched_review_pending_or_deferred' : match ? null : temporal === 'future' ? 'scheduled_after_research_cutoff' : temporal === 'due' ? 'scheduled_on_research_cutoff_without_time_precision' : temporal === 'overdue_unresolved' ? 'scheduled_date_passed_without_legal_matched_review' : 'event_date_unknown',
      matched_review: match ? { path: match.receipt.path, sha256: match.receipt.sha256, source_event_id: match.row.source_event_id, outcome: match.row.outcome ?? null, stance: match.row.stance ?? null } : null,
    }
  }))
  const identities = new Set()
  for (const event of events) {
    const key = `${event.source_register.path}\0${event.event_id}`
    if (identities.has(key)) throw Error('EVENT_SCOPE_DUPLICATE_EVENT_IDENTITY')
    identities.add(key)
  }
  const sourceReceipts = [loaded.registry, ...loaded.registers, ...loaded.reviews, ...(loaded.news ? [loaded.news] : []), ...(loaded.documents ? [loaded.documents] : []), ...loaded.intakes,
    ...loaded.mopsSources, ...loaded.newsSources, ...loaded.documentSources].map(x => x.receipt)
  return {
    schema_version: EVENT_RUNTIME_SCOPE_SCHEMA, episode: episodeArg, air_date: loaded.current.air_date,
    research_cutoff: researchCutoff, market_as_of: marketAsOf,
    source_receipts: sourceReceipts, events,
    source_scope: { ...sourceScope({ news: loaded.news?.value, documents: loaded.documents?.value, intakes: loaded.intakes, mopsSources: loaded.mopsSources, documentSources: loaded.documentSources, marketAsOf }),
      event_source: loaded.missingParent ? { status: 'missing_parent_register', path: loaded.parentPath, responsibility: 'prior_friday_producer_unknown' }
        : loaded.registers.length && loaded.registers.every(item => item.value.events.length === 0) ? { status: 'empty_register', path: loaded.parentPath, responsibility: 'no_events_declared_obligations_unknown' }
          : { status: loaded.registers.length ? 'bound' : 'no_parent', path: loaded.parentPath, responsibility: null } },
    coverage_disclaimer: DISCLAIMER,
  }
}

function stableBytes(value) { return Buffer.from(`${JSON.stringify(value, null, 2)}\n`) }

export function writeEventRuntimeScope(options) {
  const projection = projectEventRuntimeScope(options)
  const relative = eventRuntimeScopePath(options.episodeArg)
  const target = path.join(path.resolve(options.podcastRoot), relative)
  assertRealDirectoryChain(path.resolve(options.podcastRoot), 'TARGET')
  assertRealDirectoryChain(path.dirname(target), 'TARGET')
  fs.mkdirSync(path.dirname(target), { recursive: true })
  const bytes = stableBytes(projection)
  if (fs.existsSync(target)) {
    const stat = fs.lstatSync(target)
    if (stat.isSymbolicLink() || !stat.isFile()) throw Error(`EVENT_SCOPE_TARGET_UNSAFE ${relative}`)
    const existing = fs.readFileSync(target)
    if (existing.equals(bytes)) return { path: relative, role: EVENT_RUNTIME_SCOPE_ROLE, sha256: crypto.createHash('sha256').update(existing).digest('hex'), bytes: existing.length, written: false }
    throw Error(`EVENT_SCOPE_TARGET_DRIFT ${relative}`)
  }
  fs.writeFileSync(target, bytes, { flag: 'wx' })
  return { path: relative, role: EVENT_RUNTIME_SCOPE_ROLE, sha256: crypto.createHash('sha256').update(bytes).digest('hex'), bytes: bytes.length, written: true }
}

export function readEventRuntimeScope({ podcastRoot, episodeArg, receipt }) {
  const target = readRegular(path.resolve(podcastRoot), eventRuntimeScopePath(episodeArg), EVENT_RUNTIME_SCOPE_ROLE)
  if (receipt) receiptCheck(target, receipt)
  const frozen = target.value
  if (frozen.schema_version !== EVENT_RUNTIME_SCOPE_SCHEMA || frozen.episode !== episodeArg || !Array.isArray(frozen.source_receipts)) throw Error('EVENT_SCOPE_TARGET_SCHEMA')
  for (const expected of frozen.source_receipts) {
    if (!HASH.test(expected.sha256 ?? '') || !Number.isInteger(expected.bytes) || expected.bytes < 0) throw Error('EVENT_SCOPE_RECEIPT_INVALID')
    receiptCheck(expected.role === 'mops_roster' || expected.role === 'rss_raw' || expected.role === 'official_document'
      ? readBytes(podcastRoot, expected.path, expected.role) : readRegular(podcastRoot, expected.path, expected.role), expected)
  }
  const byRole = role => frozen.source_receipts.filter(ref => ref.role === role).map(ref => ref.path)
  const canonical = {
    news: `${episodeArg}/editorial-intake-sources/research/research-news.json`,
    documents: `${episodeArg}/editorial-intake-sources/research/research-documents.json`,
    intakes: ['preclose', 'late-start', 'postclose-delta'].map(phase => `${episodeArg}/editorial-intake.${phase}.json`).filter(relative => fs.existsSync(path.join(podcastRoot, relative))),
  }
  const recomputed = projectEventRuntimeScope({
    podcastRoot, episodeArg, researchCutoff: frozen.research_cutoff, marketAsOf: frozen.market_as_of,
    knownEventRefs: [...byRole('event_register').map(path => ({ path, role: 'event_register' })), ...byRole('event_review').map(path => ({ path, role: 'event_review' }))],
    // News and intake are normal first-bind producer inputs and are mandatory
    // whenever their canonical files existed at binding. Documents are
    // optional/later work, so a document manifest arriving after the frozen
    // research brief must not be selected retroactively.
    newsPath: fs.existsSync(path.join(podcastRoot, canonical.news)) ? canonical.news : byRole('research_news')[0] ?? null,
    documentsPath: byRole('research_documents')[0] ?? null,
    intakePaths: canonical.intakes.length ? canonical.intakes : byRole('editorial_intake'),
  })
  if (!stableBytes(recomputed).equals(stableBytes(frozen))) throw Error('EVENT_SCOPE_SEMANTIC_DRIFT')
  return { projection: frozen, receipt: target.receipt }
}
