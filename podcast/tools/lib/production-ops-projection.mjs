import crypto from 'node:crypto'

import { opsTime, readOpsFile, readOpsJson, receiptView, validateOpsRoot } from './production-ops-evidence.mjs'
import { recordingProjection } from './notion-recording-delivery.mjs'
import { readTranscriptAuthority } from './transcript-authority.mjs'
import { transcriptCandidateTiers } from './transcript-tiers.mjs'
import { FRIDAY_CARD_ROLES } from './friday-cards-policy.mjs'

const hash = value => crypto.createHash('sha256').update(value).digest('hex')
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const isSha = value => typeof value === 'string' && /^[a-f0-9]{64}$/u.test(value)
const isUuid = value => typeof value === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/iu.test(value)
const unknown = (reason, extra = {}) => ({ state: 'UNKNOWN', reason, ...extra })
const statuses = new Set([
  'SELF_REVIEWED_DRAFT', 'REPAIR_REQUIRED', 'REVIEW_REQUIRED', 'READY', 'RECORDED_PROTECTED',
  'PRESENT_UNVERIFIED', 'CARDS_VERIFIED', 'ALREADY_VERIFIED', 'DELIVERED',
  'WRITING_REVIEW_REQUIRED', 'OWNER_INPUT_REQUIRED', 'CODE_ACTION_REQUIRED', 'INPUT_BLOCKED',
  'WAITING_WRITING_INPUT', 'WAITING_RAW_DATA', 'FALLBACK_DRAFT_WRITTEN', 'FALLBACK_CHECK_FAILED',
  'PENDING', 'CREATING', 'APPENDING', 'BLOCKED', 'FAILED', 'PASS', 'UNKNOWN',
  'PLANNED', 'DRAFT', 'RECORDED', 'PUBLISHED', 'SCHEDULED',
  'planned', 'in_production', 'recorded', 'published',
])
const declaredStatus = value => typeof value === 'string' && statuses.has(value) ? value : 'UNKNOWN'
const legacy = value => !Object.hasOwn(value, 'schema_version') && !Object.hasOwn(value, 'schema')
const validDate = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/u.test(value)
  && opsTime(`${value}T00:00:00Z`) !== null
const lanes = new Set(['preflight', 'delivery', 'deadline', 'mainline', 'cards', 'calendar', 'mainline-startup', 'ops'])
const channels = new Set(['telegram', 'telegram-bot', 'macos-notification-center', 'noop'])
const outcomes = new Set(['sent', 'disabled', 'failed', 'skipped', 'error', 'noop'])
const slotTypes = new Set(['daily', 'weekly', 'weekday', 'weekend', 'regular', 'special', 'friday', 'wednesday', 'sunday', 'wed', 'fri'])
const R062_SHA = 'cee8eb067eb1d23fab922ec51b8e0804358e4f9151548d2ed5b1e450086dd184'

// Internal failures have exact codes; helper messages are never projected.
class TranscriptProjectionError extends Error {
  constructor(code) {
    super(code)
    this.code = code
  }
}

function registryView(root, episode) {
  const read = readOpsJson(root, 'episode-registry.json')
  if (!read.ok) return unknown(read.reason)
  const base = { source: read.source }
  const row = object(read.value.episodes) && Object.hasOwn(read.value.episodes, episode)
    ? read.value.episodes[episode] : null
  if (read.value.schema_version !== 1 || !object(row) || row.episode !== Number(episode.slice(2)) || !validDate(row.air_date)) {
    return unknown('INVALID_REGISTRY', base)
  }
  return unknown('REGISTRY_DECLARATION_NOT_PUBLIC_EVIDENCE', {
    ...base, air_date: row.air_date, declared_status: declaredStatus(row.status),
    slot_type: slotTypes.has(row.slot_type) ? row.slot_type : 'UNKNOWN',
  })
}

// This synchronous view reports declarations, never runs the async scope
// checkers. Routing reads use the same bounded, no-follow evidence adapter.
function cardsView(root, episode, now, maxAgeMs) {
  const registry = readOpsJson(root, 'episode-registry.json')
  if (!registry.ok) return unknown(registry.reason, { freshness: 'UNKNOWN' })
  const row = registry.value.episodes?.[episode]
  const invalid = () => unknown('INVALID_REGISTRY', { freshness: 'UNKNOWN', registry_source: registry.source })
  if (registry.value.schema_version !== 1 || !object(row) || row.episode !== Number(episode.slice(2))
    || !validDate(row.air_date) || !slotTypes.has(row.slot_type)) return invalid()
  const legacyView = () => receiptView(root, `data/card-jobs/${episode}/latest.json`, episode, null, now, maxAgeMs)
  // Preserve the historical declaration reader, including its historical slot
  // aliases. A new-date row must pass the ordinary registry routing fields.
  if (row.air_date < '2026-10-23') return legacyView()
  const weekdays = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']
  const exceptionFields = ['reason', 'original_slot', 'replaces', 'counts_as_episode', 'next_normal_slot']
  const validException = value => value === null || (object(value)
    && Object.keys(value).length === exceptionFields.length && exceptionFields.every(key => Object.hasOwn(value, key))
    && exceptionFields.filter(key => key !== 'counts_as_episode').every(key => typeof value[key] === 'string' && value[key].trim())
    && typeof value.counts_as_episode === 'boolean')
  const fields = ['episode', 'air_date', 'weekday', 'slot_type', 'status', 'previous_published_episode', 'exception']
  if (Object.keys(registry.value).sort().join(',') !== 'active_episode,episodes,schema_version'
    || !object(registry.value.episodes) || !/^ep\d+$/u.test(registry.value.active_episode ?? '')
    || !Object.hasOwn(registry.value.episodes, registry.value.active_episode)
    || !fields.every(key => Object.hasOwn(row, key))
    || Object.keys(row).some(key => ![...fields, 'release_preflight_exception'].includes(key))
    || !['planned', 'in_production', 'published', 'cancelled'].includes(row.status)
    || !/^ep\d+$/u.test(row.previous_published_episode ?? '') || !['fri', 'wed'].includes(row.slot_type)
    || row.weekday !== weekdays[new Date(`${row.air_date}T12:00:00Z`).getUTCDay()]
    || !validException(row.exception) || (row.weekday !== row.slot_type && row.exception === null)) return invalid()
  if (row.slot_type !== 'fri' || row.episode < 60) return legacyView()

  // hasFridayCopy uses the carousel lifecycle directory, which may be legacy,
  // research-owned or a repair generation. Unknown lifecycle markers must not
  // turn an old successful card-jobs receipt into today's result. Full copy /
  // generation validation belongs to the existing dedicated authority reader.
  for (const directory of [`data/card-jobs/${episode}`, `data/research-card-jobs/${episode}`]) {
    for (const marker of ['friday-copy-amendments.jsonl', 'copy-versions', 'current-generation.json', 'generation-protocol.json', 'generation-activation.json']) {
      const read = readOpsFile(root, `${directory}/${marker}`)
      if (read.ok || read.reason !== 'MISSING') return unknown('COPY_LIFECYCLE_NOT_EVALUATED', { freshness: 'UNKNOWN' })
    }
  }
  const owner = readOpsJson(root, `data/research-card-jobs/${episode}/owner.json`)
  if (owner.ok ? Object.keys(owner.value).sort().join(',') !== 'episode,lane,role,schema_version'
    || owner.value.schema_version !== 'research-card-owner/v1' || owner.value.episode !== episode
    || owner.value.role !== 'friday_carousel' || owner.value.lane !== 'research-card' : owner.reason !== 'MISSING') {
    return unknown('COPY_LIFECYCLE_NOT_EVALUATED', { freshness: 'UNKNOWN' })
  }
  const exists = relative => { const read = readOpsFile(root, relative); return read.ok || read.reason !== 'MISSING' }
  if (owner.ok ? exists(`data/card-jobs/${episode}/friday-release.jsonl`)
    : ['latest.json', 'friday-release.jsonl'].some(name => exists(`data/research-card-jobs/${episode}/${name}`))) {
    return unknown('COPY_LIFECYCLE_NOT_EVALUATED', { freshness: 'UNKNOWN' })
  }
  const read = readOpsJson(root, `data/friday-card-jobs/${episode}/latest.json`)
  const base = { state: 'UNKNOWN', freshness: 'UNKNOWN' }
  if (!read.ok) return { ...base, reason: read.reason }
  base.source = read.source
  const value = read.value
  if (value.schema_version !== 'friday-cards-job/v1' || Object.hasOwn(value, 'schema') || value.episode !== episode) {
    return { ...base, reason: 'SCHEMA_OR_EPISODE_MISMATCH' }
  }
  if (value.air_date !== row.air_date) return { ...base, reason: 'FRIDAY_RECEIPT_DATE_MISMATCH' }
  const jobStatuses = new Set(['CARDS_VERIFIED', 'WAITING_CARD_INPUT', 'DEADLINE_MISSED', 'WORKER_BUSY', 'NOT_DUE', 'NOT_APPLICABLE'])
  if (!jobStatuses.has(value.status)) return { ...base, reason: 'UNRECOGNIZED_DECLARED_STATUS' }
  base.declared_status = value.status
  if (!Array.isArray(value.groups) || value.groups.length !== FRIDAY_CARD_ROLES.length
    || !FRIDAY_CARD_ROLES.every(role => value.groups.filter(group => object(group) && group.role === role).length === 1)
    || value.groups.some(group => typeof group.formal !== 'boolean' || typeof group.verified !== 'boolean')) {
    return { ...base, reason: 'INVALID_FRIDAY_GROUPS' }
  }
  const groupStatuses = new Set([...statuses, 'RESEARCH_CARD_SCOPE_VERIFIED', 'WAITING_CARD_INPUT',
    'WAITING_CARD_OWNER', 'CONTENT_PENDING', 'HOOK_REQUIRED', 'INSPECTION_ERROR', 'WORKER_ERROR',
    'WORKER_BUSY', 'PROCESS_WAITING', 'RUNNING', 'NOT_DUE', 'NOT_APPLICABLE', 'CHECKING_INPUT',
    'WAITING_RESEARCH', 'WAITING_EVENT_INPUT', 'WAITING_RAW_DATA', 'RELEASE_BLOCKED',
    'RELEASE_FROZEN_AWAITING_ATTESTATION', 'RELEASE_ATTESTATION_ATTENTION_REQUIRED'])
  if (value.groups.some(group => !groupStatuses.has(group.status))) return { ...base, reason: 'UNRECOGNIZED_GROUP_STATUS' }
  base.groups = FRIDAY_CARD_ROLES.map(role => {
    const group = value.groups.find(group => group.role === role)
    return { role, declared_status: group.status, declared_formal: group.formal, declared_verified: group.verified }
  })
  base.digest_binding = 'DECLARED_ONLY_NOT_RECOMPUTED'
  const produced = value.observed_at
  if (produced == null) return { ...base, produced_at: null, reason: 'PRODUCER_TIME_UNAVAILABLE' }
  const time = opsTime(produced)
  if (time === null) return { ...base, produced_at: null, reason: 'INVALID_PROVIDER_TIME' }
  base.produced_at = produced
  if (time > now.getTime()) return { ...base, reason: 'FUTURE_PROVIDER_TIME' }
  if (now.getTime() - time > maxAgeMs) return { ...base, state: 'STALE', freshness: 'STALE', reason: 'EXPIRED' }
  return { ...base, freshness: 'FRESH', reason: 'FRIDAY_SCOPE_AUTHORITY_NOT_VERIFIED' }
}

function notionView(root, episode, now, maxAgeMs) {
  const read = readOpsJson(root, `${episode}/cowork/staged-notion-sync.json`)
  const base = { not_live: true, freshness: 'UNKNOWN' }
  if (!read.ok) return unknown(read.reason, base)
  base.source = read.source
  const receipt = read.value
  if (!legacy(receipt) || receipt.episode !== episode || receipt.status !== 'DELIVERED') {
    return unknown('INVALID_NOTION_RECEIPT', base)
  }
  base.declared_status = 'DELIVERED'
  let url
  try { url = new URL(receipt.page_url) } catch { return unknown('INVALID_NOTION_URL', base) }
  if (typeof receipt.page_url !== 'string' || /[\u0000-\u0020\u007f\\]/u.test(receipt.page_url)
    || url.protocol !== 'https:' || url.username || url.password || (url.port && url.port !== '443')
    || !['notion.so', 'www.notion.so', 'notion.site', 'www.notion.site', 'app.notion.com'].includes(url.hostname)) {
    return unknown('INVALID_NOTION_URL', base)
  }
  if (!isSha(receipt.projection_sha256) || !isSha(receipt.readback_sha256)) return unknown('INVALID_NOTION_DIGEST', base)
  const time = opsTime(receipt.readback_at)
  if (time === null || time > now.getTime()) return unknown('INVALID_OR_FUTURE_READBACK_TIME', base)
  base.produced_at = receipt.readback_at
  const script = readOpsFile(root, `${episode}/cowork/staged/broadcast-script.md`)
  const title = readOpsFile(root, `${episode}/cowork/staged/title-and-description.md`)
  base.body_sources = { script: script.ok ? script.source : null, title: title.ok ? title.source : null }
  if (!script.ok || !title.ok) return unknown(!script.ok ? script.reason : title.reason, base)
  let projection
  try { projection = recordingProjection(script.raw.toString('utf8'), title.raw.toString('utf8')) } catch {
    return unknown('NOTION_PROJECTION_INVALID', base)
  }
  const stale = reason => ({ ...base, state: 'STALE', reason, freshness: 'STALE' })
  const readbackSha = hash(JSON.stringify(projection.blocks.map(({ type, text }) => ({ type, text }))))
  if (projection.episode !== episode || projection.sha256 !== receipt.projection_sha256
    || readbackSha !== receipt.readback_sha256) return stale('CURRENT_PROJECTION_MISMATCH')
  if (receipt.layout_version !== projection.layout_version
    || !Array.isArray(receipt.paragraphs) || JSON.stringify(receipt.paragraphs) !== JSON.stringify(projection.paragraphs)
    || !isUuid(receipt.page_id) || !Array.isArray(receipt.managed_ids)
    || receipt.managed_ids.length !== projection.blocks.length || !receipt.managed_ids.every(isUuid)
    || new Set(receipt.managed_ids.map(id => id.toLowerCase())).size !== receipt.managed_ids.length) {
    return stale('NOTION_LAYOUT_OR_IDENTITY_MISMATCH')
  }
  base.page_id = receipt.page_id
  base.projection_sha256 = receipt.projection_sha256
  base.readback_sha256 = receipt.readback_sha256
  if (now.getTime() - time > maxAgeMs) return stale('EXPIRED')
  return { ...base, state: 'HISTORICAL_READBACK_BOUND', freshness: 'FRESH', reason: 'LOCAL_RECEIPT_NOT_LIVE_PAGE_VERIFICATION' }
}

function ownerView(root, episode, notion) {
  if (episode !== 'ep62') return { state: 'NOT_APPLICABLE', reason: 'EP62_ONLY' }
  const read = readOpsFile(root, 'decisions/owner-rulings.jsonl')
  if (!read.ok) return unknown(read.reason)
  const base = { source: read.source, authority_metadata_missing: ['status', 'recorded_by', 'evidence'], scope: 'ep62 only' }
  const rows = []
  let ambiguousR062Supersession = false
  // Hash each exact JSONL line, not the whole appendable ledger or reserialized JSON.
  let start = 0
  try {
    for (let end = 0; end <= read.raw.length; end += 1) {
      if (end !== read.raw.length && read.raw[end] !== 10) continue
      let line = read.raw.subarray(start, end)
      start = end + 1
      if (line.at(-1) === 13) line = line.subarray(0, line.length - 1)
      if (!line.toString('utf8').trim()) continue
      const value = JSON.parse(line.toString('utf8'))
      if (!object(value) || typeof value.id !== 'string' || !/^R[0-9]+$/u.test(value.id)
        || !validDate(value.date) || typeof value.topic !== 'string' || !value.topic.trim()) return unknown('INVALID_RULING_LINE', base)
      if (Object.hasOwn(value, 'supersedes') && value.supersedes !== null) {
        const refs = typeof value.supersedes === 'string' ? [value.supersedes] : value.supersedes
        if (!Array.isArray(refs) || !refs.every(ref => typeof ref === 'string')) {
          return unknown('INVALID_RULING_LINE', base)
        }
        // Exact IDs are structured references. Legacy prose is retained, but a
        // mention of R062 cannot establish whether its authority was replaced.
        if (refs.some(ref => !/^R[0-9]+$/u.test(ref) && /R062(?![0-9])/u.test(ref))) {
          ambiguousR062Supersession = true
        }
      }
      rows.push({ value, sha256: hash(line), bytes: line.length })
    }
  } catch { return unknown('INVALID_RULING_LINE', base) }
  const targets = rows.filter(row => row.value.id === 'R062')
  if (targets.length !== 1) return unknown('R062_NOT_UNIQUE', base)
  if (ambiguousR062Supersession) return unknown('AMBIGUOUS_R062_SUPERSESSION', base)
  if (rows.some(({ value }) => value.supersedes === 'R062'
    || (Array.isArray(value.supersedes) && value.supersedes.includes('R062')))) return unknown('SUPERSEDED', base)
  const target = targets[0]
  if (target.sha256 !== R062_SHA || target.value.scope !== 'ep62 only'
    || !object(target.value.artifacts) || !isSha(target.value.artifacts.script_sha256) || !isSha(target.value.artifacts.title_sha256)) {
    return unknown('R062_PIN_OR_SCOPE_MISMATCH', base)
  }
  base.ruling_source = { path: read.source.path, line_id: 'R062', sha256: target.sha256, bytes: target.bytes }
  base.historical_artifacts = { script_sha256: target.value.artifacts.script_sha256, title_sha256: target.value.artifacts.title_sha256 }
  base.authority_metadata_missing = ['status', 'recorded_by', 'evidence'].filter(key => !Object.hasOwn(target.value, key))
  const script = notion.body_sources?.script
  const title = notion.body_sources?.title
  if (!script || !title) return unknown('CURRENT_BODY_IDENTITY_UNAVAILABLE', base)
  if (script.sha256 !== target.value.artifacts.script_sha256 || title.sha256 !== target.value.artifacts.title_sha256) {
    return { ...base, state: 'STALE', reason: 'CURRENT_BODY_ARTIFACT_MISMATCH', label: 'R062本人特例（當版來源不符，非READY）' }
  }
  if (notion.state !== 'HISTORICAL_READBACK_BOUND') {
    return { ...base, state: notion.state === 'STALE' ? 'STALE' : 'UNKNOWN', reason: 'NOTION_HISTORICAL_READBACK_NOT_BOUND' }
  }
  return { ...base, state: 'HISTORICAL_OWNER_EXCEPTION_BOUND', reason: 'HISTORICAL_EP62_ONLY_NOT_DUAL_SIGNED_NOT_READY',
    label: '本人特例已交（歷史讀回；非雙簽、非READY）' }
}

function transcriptView(root, episode) {
  const sources = []
  const initial = readOpsJson(root, `${episode}/transcript-authority.json`)
  const failed = reason => ({ selection: unknown(reason, { freshness: 'UNKNOWN' }), review: unknown(reason) })
  if (!initial.ok) return failed(initial.reason)
  sources.push(initial.source)
  const episodeFile = value => typeof value === 'string' && value.startsWith(`${episode}/`)
    && /^[^/\\\u0000-\u001f\u007f]+$/u.test(value.slice(episode.length + 1))
    && !['.', '..'].includes(value.slice(episode.length + 1))
    && Buffer.byteLength(value.slice(episode.length + 1), 'utf8') <= 255
  const transcriptFile = value => {
    if (!episodeFile(value)) return false
    const basename = value.slice(episode.length + 1)
    return !basename.startsWith('.') && transcriptCandidateTiers([basename], episode).flat().includes(basename)
  }
  const refShape = (ref, withBytes = true) => object(ref) && typeof ref.path === 'string' && isSha(ref.sha256)
    && (!withBytes || (Number.isSafeInteger(ref.bytes) && ref.bytes >= 0))
  const capture = (ref, json = false, withBytes = true) => {
    if (!refShape(ref, withBytes)) throw new TranscriptProjectionError('REFERENCE_SHAPE')
    const read = json ? readOpsJson(root, ref.path) : readOpsFile(root, ref.path)
    if (!read.ok) throw new TranscriptProjectionError('REFERENCE_UNAVAILABLE')
    if (read.source.sha256 !== ref.sha256 || (withBytes && read.source.bytes !== ref.bytes)) throw new TranscriptProjectionError('REFERENCE_DRIFT')
    sources.push(read.source)
    return read
  }
  try {
    const pointer = initial.value
    if (pointer.schema_version !== 'podcast-transcript-authority/v1' || pointer.episode !== episode
      || !Number.isSafeInteger(pointer.generation) || pointer.generation < 1
      || pointer.selection?.path !== `${episode}/transcript-selection.g${pointer.generation}.json`) throw new TranscriptProjectionError('POINTER_SHAPE')
    const selectionRead = capture(pointer.selection, true)
    const selection = selectionRead.value
    if (selection.schema_version !== 'podcast-transcript-selection/v1' || selection.episode !== episode
      || selection.generation !== pointer.generation || !['asr_draft', 'unknown', 'human_reviewed'].includes(selection.review_status)
      || !transcriptFile(selection.selected?.path)) throw new TranscriptProjectionError('SELECTION_SHAPE')
    if (selection.review_status === 'human_reviewed'
      && (!episodeFile(selection.review_evidence?.path)
        || selection.review_evidence.path.slice(episode.length + 1).startsWith('.')
        || !/\.(?:md|txt|json)$/u.test(selection.review_evidence.path))) throw new TranscriptProjectionError('REVIEW_SHAPE')
    if (selection.provenance !== null) {
      if (!object(selection.provenance) || Object.keys(selection.provenance).length !== 1
        || selection.provenance.transcript_receipt?.path !== `${episode}/transcript-receipt.json`) throw new TranscriptProjectionError('PROVENANCE_SHAPE')
    }
    capture(selection.selected)
    if (selection.review_status === 'human_reviewed') capture(selection.review_evidence)
    else if (selection.review_evidence !== null) throw new TranscriptProjectionError('REVIEW_SHAPE')
    if (selection.provenance !== null) {
      capture(selection.provenance.transcript_receipt, true, false)
    }
    const canonical = readTranscriptAuthority(root, episode)
    if (!canonical || canonical.episode !== episode || canonical.generation !== pointer.generation
      || canonical.path !== selection.selected.path || canonical.sha256 !== selection.selected.sha256
      || canonical.bytes !== selection.selected.bytes || canonical.review_status !== selection.review_status
      || canonical.pointer?.path !== initial.source.path || canonical.pointer.sha256 !== initial.source.sha256
      || canonical.pointer.bytes !== initial.source.bytes) throw new TranscriptProjectionError('CRITICAL_FIELDS_DRIFT')
    for (const source of sources) {
      const final = readOpsFile(root, source.path)
      if (!final.ok) throw new TranscriptProjectionError('REFERENCE_UNAVAILABLE')
      if (final.source.sha256 !== source.sha256 || final.source.bytes !== source.bytes) throw new TranscriptProjectionError('REFERENCE_DRIFT')
    }
    return {
      selection: { state: 'BOUND_LOCAL_SELECTION', reason: 'LOCAL_SELECTION_NOT_AUDIO_OR_RECORDING_PROOF', freshness: 'UNKNOWN',
        provider_time: null, episode, generation: canonical.generation, path: canonical.path,
        sha256: canonical.sha256, bytes: canonical.bytes, review_status: canonical.review_status,
        pointer: initial.source, sources, snapshot_guarantee: 'STABLE_REFERENCES_CHECKED_NOT_ATOMIC_NO_ABA_GUARANTEE' },
      review: canonical.review_status === 'human_reviewed'
        ? { state: 'BOUND_LOCAL_REVIEW_EVIDENCE', reason: 'LOCAL_HASH_BOUND_NOT_LIVE_PRINCIPAL', source: sources.find(source => source.path === selection.review_evidence.path) }
        : unknown('NO_BOUND_HUMAN_REVIEW', { review_status: canonical.review_status }),
    }
  } catch (error) {
    const helperCode = typeof error?.message === 'string' ? error.message.split(' ', 1)[0] : ''
    const ownDrift = error instanceof TranscriptProjectionError
      && ['REFERENCE_DRIFT', 'CRITICAL_FIELDS_DRIFT'].includes(error.code)
    if (ownDrift || /^TRANSCRIPT_AUTHORITY_[A-Z0-9_]*DRIFT$/u.test(helperCode)) {
      return { selection: { state: 'STALE', reason: 'TRANSCRIPT_REFERENCE_DRIFT', freshness: 'UNKNOWN' },
        review: { state: 'STALE', reason: 'TRANSCRIPT_REFERENCE_DRIFT' } }
    }
    return failed('TRANSCRIPT_CHAIN_UNVERIFIED')
  }
}

function notificationView(root, episode, now, maxAgeMs) {
  const read = readOpsJson(root, 'data/production-notify/state.json')
  if (!read.ok) return unknown(read.reason, { records: [] })
  const base = { source: read.source, source_version_verified: false, subject_verified: false, signature_recomputed: false }
  if (!legacy(read.value)) return unknown('UNKNOWN_NOTIFICATION_SCHEMA', { ...base, records: [] })
  const records = []
  for (const [key, row] of Object.entries(read.value)) {
    const relevant = key.endsWith(`:${episode}`) || (object(row) && (row.episode === episode
      || (typeof row.key === 'string' && row.key.endsWith(`:${episode}`))))
    if (!relevant) continue
    const lane = key.slice(0, key.lastIndexOf(':'))
    const knownLane = lanes.has(lane)
    const channel = object(row) && channels.has(row.channel) ? row.channel : 'UNKNOWN'
    const declaredOutcome = object(row) && outcomes.has(row.outcome) ? row.outcome : 'UNKNOWN'
    const item = { lane: knownLane ? lane : 'UNKNOWN', channel, declared_outcome: declaredOutcome,
      source_version_verified: false, subject_verified: false, signature_recomputed: false }
    if (!knownLane || key !== `${lane}:${episode}` || !object(row) || !legacy(row)
      || row.key !== key || row.episode !== episode || row.episode_resolved !== true
      || !isSha(row.signature) || !outcomes.has(row.outcome) || !channels.has(row.channel)
      || (Object.hasOwn(row, 'disabled') && typeof row.disabled !== 'boolean')) {
      records.push(unknown('INVALID_NOTIFICATION_RECORD', item))
      continue
    }
    const time = opsTime(row.at)
    if (time === null || time > now.getTime()) {
      records.push(unknown('MISSING_INVALID_OR_FUTURE_PROVIDER_TIME', item))
      continue
    }
    item.produced_at = row.at
    item.declared_signature = row.signature
    if (row.disabled === true || row.outcome === 'disabled' || row.channel === 'noop') {
      records.push(unknown('TRANSPORT_DISABLED_OR_NOOP', item))
    } else if (now.getTime() - time > maxAgeMs) {
      records.push({ ...item, state: 'STALE', freshness: 'STALE', reason: 'EXPIRED' })
    } else if (row.outcome === 'sent') {
      records.push({ ...item, state: 'REPORTED_SENT_UNBOUND', freshness: 'FRESH', reason: 'PRODUCER_SUBJECT_AND_SIGNATURE_NOT_VERIFIED' })
    } else {
      records.push(unknown('NO_REPORTED_SEND', { ...item, freshness: 'FRESH' }))
    }
  }
  return unknown(records.length ? 'SEE_UNBOUND_RECORDS_NOT_DEVICE_RECEIPT' : 'NO_EPISODE_RECORDS', { ...base, records })
}

// An adapter failure is lane-local; no arbitrary error text reaches the projection.
function laneView(read) {
  try { return read() } catch { return unknown('ADAPTER_READ_ERROR') }
}

export function projectOpsStatus({ podcastDir, episode, now = new Date(), maxAgeMs = 3600000, deadline = null } = {}) {
  if (!validateOpsRoot(podcastDir) || typeof episode !== 'string' || !/^ep[1-9][0-9]*$/u.test(episode)
    || !Number.isSafeInteger(Number(episode.slice(2))) || !(now instanceof Date) || !Number.isFinite(now.getTime())
    || !Number.isSafeInteger(maxAgeMs) || maxAgeMs <= 0 || (deadline !== null && opsTime(deadline) === null)) throw Error('OPS_ARGUMENTS')
  const notion = laneView(() => notionView(podcastDir, episode, now, maxAgeMs))
  const transcript = laneView(() => transcriptView(podcastDir, episode))
  return {
    schema_version: 'podcast-ops-projection/v1', episode, observed_at: now.toISOString(), ready: false,
    recording_gate: { state: 'NOT_EVALUATED', reason: '完整錄音gate未執行' },
    deadline: { declared_at: deadline, state: 'UNKNOWN', reason: deadline === null ? 'MISSING' : 'CALLER_DECLARED_NOT_SCHEDULE_VERIFIED' },
    registry: laneView(() => registryView(podcastDir, episode)),
    script: {
      author: laneView(() => receiptView(podcastDir, `data/author-jobs/${episode}/latest.json`, episode, 'podcast-author/v1', now, maxAgeMs)),
      delivery: laneView(() => receiptView(podcastDir, `data/delivery-jobs/${episode}/latest.json`, episode, 'podcast-delivery/v1', now, maxAgeMs)),
    },
    cards: laneView(() => cardsView(podcastDir, episode, now, maxAgeMs)),
    preflight: laneView(() => receiptView(podcastDir, `data/recording-preflight/${episode}/latest.json`, episode, null, now, maxAgeMs)),
    notion,
    owner_exception: laneView(() => ownerView(podcastDir, episode, notion)),
    transcript_selection: transcript.selection ?? unknown('TRANSCRIPT_CHAIN_UNVERIFIED'),
    human_review: transcript.review ?? unknown('TRANSCRIPT_CHAIN_UNVERIFIED'),
    public_rss: unknown('RSS_NOT_CHECKED'),
    notification_transport: laneView(() => notificationView(podcastDir, episode, now, maxAgeMs)),
    mobile_received: unknown('MOBILE_RECEIPT_NOT_CHECKED'),
    principal_ack: unknown('PRINCIPAL_ACK_NOT_CHECKED'),
  }
}
