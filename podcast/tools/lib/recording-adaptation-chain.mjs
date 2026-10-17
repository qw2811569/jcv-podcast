import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

export const RECORDING_ADAPTATION_CLAIM_MODE = 'semantic_adaptation_not_verbatim'
export const RECORDING_ADAPTATION_CHAIN_SCHEMA = 'recording-card-adaptation-chain/v1'

export const RECORDING_ADAPTATION_CHAIN_ROOT_ANCHOR_KEYS = Object.freeze([
  'scope',
  'root_receipt_sha256',
])

export const RECORDING_ADAPTATION_CHAIN_HEAD_ANCHOR_KEYS = Object.freeze([
  'scope',
  'head_receipt_sha256',
])

export const RECORDING_ADAPTATION_ROOT_KEYS = Object.freeze([
  'scope',
  'accepted_at',
  'claim_mode',
  'reason',
  'old_targets',
  'current_targets',
  'review_evidence',
  'transcript',
  'canonical_card_format',
  'reviewers',
])

export const RECORDING_ADAPTATION_REVISION_KEYS = Object.freeze([
  ...RECORDING_ADAPTATION_ROOT_KEYS,
  'revision',
  'supersedes_receipt_sha256',
])

export const RECORDING_CARD_EXT = /\.(?:png|jpe?g|webp|html?)$/i

export function recordingCardKind(rel) {
  return /\.html?$/i.test(String(rel)) ? 'card_html' : 'card_image'
}

export function recordingReviewerIdentity(value) {
  if (typeof value !== 'string') return ''
  return value
    .normalize('NFKC')
    .replace(/\p{Default_Ignorable_Code_Point}/gu, '')
    .replace(/\s+/gu, ' ')
    .trim()
    .toLocaleLowerCase('en-US')
}

function stableJson(value) {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`
  if (value && typeof value === 'object') {
    const pairs = Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableJson(value[key])}`)
    return `{${pairs.join(',')}}`
  }
  return JSON.stringify(value)
}

export function recordingAdaptationReceiptSha256(entry) {
  return crypto.createHash('sha256').update(stableJson(entry)).digest('hex')
}

export function recordingTargetSetSha256(targets) {
  const normalized = [...targets]
    .map(({ kind, rel, sha256, bytes }) => ({ kind, rel, sha256, bytes }))
    .sort((left, right) => {
      const leftKey = `${left.kind}\u0000${left.rel}`
      const rightKey = `${right.kind}\u0000${right.rel}`
      return leftKey < rightKey ? -1 : leftKey > rightKey ? 1 : 0
    })
  return crypto.createHash('sha256').update(stableJson(normalized)).digest('hex')
}

export function recordingAdaptationReviewSubjectSha256({
  scope,
  revision,
  currentTargets,
  canonicalCardFormat,
  transcript,
  cardJob,
}) {
  return crypto.createHash('sha256').update(stableJson({
    schema_version: cardJob ? 'recording-card-adaptation-review-subject/v2' : 'recording-card-adaptation-review-subject/v1',
    ...(cardJob ? { card_job: cardJob } : {}),
    scope,
    revision,
    current_targets: [...currentTargets]
      .map(({ kind, rel, sha256, bytes }) => ({ kind, rel, sha256, bytes }))
      .sort((left, right) => {
        const leftKey = `${left.kind}\u0000${left.rel}`
        const rightKey = `${right.kind}\u0000${right.rel}`
        return leftKey < rightKey ? -1 : leftKey > rightKey ? 1 : 0
      }),
    canonical_card_format: {
      rel: canonicalCardFormat?.rel,
      sha256: canonicalCardFormat?.sha256,
      bytes: canonicalCardFormat?.bytes,
    },
    transcript: {
      rel: transcript?.rel,
      sha256: transcript?.sha256,
      bytes: transcript?.bytes,
      anchors: transcript?.anchors,
    },
  })).digest('hex')
}

const LEGACY_REVIEW_HEADING_ROLE = /^(?:[（(]|初審|獨立|採納|依|複核|交叉|終審|封存|r\d+\b|release\b|review\b|recheck\b|targeted\b|blocker\b|final\b)/iu

export function recordingReviewEvidenceHasExactReviewer(evidence, reviewer) {
  const identity = recordingReviewerIdentity(reviewer)
  if (typeof evidence !== 'string' || !identity) return false
  for (const rawLine of evidence.split(/\r?\n/u)) {
    const marker = rawLine.match(/^\s*REVIEWER\s*:\s*(.*?)\s*$/iu)
    if (marker && recordingReviewerIdentity(marker[1]) === identity) return true

    // 2026-08-24 以前的已封存 receipt 沒有 REVIEWER marker，只能從明確的
    // Markdown reviewer heading 相容讀取。角色字首採 allowlist，避免把
    // 「Codex Pro review」同時算成 Codex 與 Codex Pro。
    const heading = rawLine.match(/^\s*#{1,6}\s+(.+?)\s*$/u)
    if (!heading) continue
    const headingIdentity = recordingReviewerIdentity(heading[1])
    if (headingIdentity === identity) return true
    if (!headingIdentity.startsWith(`${identity} `)) continue
    const remainder = headingIdentity.slice(identity.length).trimStart()
    if (LEGACY_REVIEW_HEADING_ROLE.test(remainder)) return true
  }
  return false
}

function markerValues(evidence, marker) {
  const pattern = new RegExp(`^\\s*${marker}\\s*:\\s*(.*?)\\s*$`, 'iu')
  return evidence.split(/\r?\n/u).flatMap((line) => {
    const match = line.match(pattern)
    return match ? [match[1]] : []
  })
}

export function recordingReviewEvidenceErrors({
  evidence,
  reviewers,
  scope,
  revision,
  currentTargets,
  canonicalCardFormat,
  transcript,
  cardJob,
  allowLegacyRoot = false,
}) {
  const errors = []
  const subjectMarkers = [
    ...markerValues(evidence, 'ADAPTATION_SCOPE'),
    ...markerValues(evidence, 'ADAPTATION_REVISION'),
    ...markerValues(evidence, 'CURRENT_TARGETS_SHA256'),
    ...markerValues(evidence, 'CANONICAL_CARD_FORMAT_SHA256'),
    ...markerValues(evidence, 'TRANSCRIPT_SHA256'),
    ...markerValues(evidence, 'REVIEW_SUBJECT_SHA256'),
  ]
  if (allowLegacyRoot && !cardJob && subjectMarkers.length === 0) {
    for (const reviewer of reviewers) {
      if (!recordingReviewEvidenceHasExactReviewer(evidence, reviewer)) {
        errors.push(`review evidence 未包含 exact reviewer identity：${reviewer}`)
      }
    }
    return errors
  }

  const expectedMarkers = new Map([
    ['ADAPTATION_SCOPE', String(scope)],
    ['ADAPTATION_REVISION', String(revision)],
    ['CURRENT_TARGETS_SHA256', recordingTargetSetSha256(currentTargets)],
    ['CANONICAL_CARD_FORMAT_SHA256', String(canonicalCardFormat?.sha256 ?? '')],
    ['TRANSCRIPT_SHA256', String(transcript?.sha256 ?? '')],
    ['REVIEW_SUBJECT_SHA256', recordingAdaptationReviewSubjectSha256({
      scope,
      revision,
      currentTargets,
      canonicalCardFormat,
      transcript,
      cardJob,
    })],
    ...(cardJob ? [['CARD_JOB_SHA256', cardJob.sha256]] : []),
    ['DECISION', 'PASS'],
  ])
  for (const [marker, expected] of expectedMarkers) {
    const values = markerValues(evidence, marker)
    if (values.length !== 1 || values[0] !== expected) {
      errors.push(`review evidence 必須精確含一行 ${marker}: ${expected}`)
    }
  }
  const expectedReviewers = reviewers.map(recordingReviewerIdentity).sort()
  const actualReviewers = markerValues(evidence, 'REVIEWER').map(recordingReviewerIdentity).sort()
  if (actualReviewers.length !== expectedReviewers.length
    || actualReviewers.some((identity, index) => identity !== expectedReviewers[index])) {
    errors.push('review evidence 的 REVIEWER markers 必須一人一行，且精確等於 receipt reviewers')
  }
  return errors
}


// New scopes have no recording-era card inventory. Require the native job's
// exact scoped output set and both immutable reviewer originals instead.
export function recordingAddedCardJobReceipt({ podcastDir, episode, scope, currentTargets, jobRel, receipt }) {
  const checkKeys = (value, keys) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)
      || Object.keys(value).sort().join('\0') !== [...keys].sort().join('\0')) {
      throw new Error('card job receipt 欄位不合法')
    }
  }
  const read = (rel, expected) => {
    const prefix = `data/card-jobs/${episode}/`
    if (typeof rel !== 'string' || !rel.startsWith(prefix) || rel.includes('\\')
      || path.posix.normalize(rel) !== rel || path.isAbsolute(rel)) {
      throw new Error('card job path escape：必須在本集 data/card-jobs 內')
    }
    let abs = podcastDir
    for (const part of rel.split('/')) {
      abs = path.join(abs, part)
      if (fs.lstatSync(abs).isSymbolicLink()) throw new Error('card job/review 不得經 symlink')
    }
    const stat = fs.statSync(abs)
    if (!stat.isFile() || stat.nlink !== 1) throw new Error('card job/review 必須是非 hardlink regular file')
    const content = fs.readFileSync(abs)
    const actual = { rel, sha256: crypto.createHash('sha256').update(content).digest('hex'), bytes: stat.size }
    if (expected) {
      checkKeys(expected, ['rel', 'sha256', 'bytes'])
      if (actual.sha256 !== expected.sha256 || actual.bytes !== expected.bytes) throw new Error(`card job/review 漂移：${rel}`)
    }
    return { actual, text: content.toString('utf8') }
  }
  if (receipt) checkKeys(receipt, ['rel', 'sha256', 'bytes', 'reviews'])
  const { actual, text } = read(receipt?.rel ?? jobRel, receipt ? { rel: receipt.rel, sha256: receipt.sha256, bytes: receipt.bytes } : null)
  if (path.posix.dirname(actual.rel) !== `data/card-jobs/${episode}`) throw new Error('card job 必須直接在本集 data/card-jobs 內')
  const job = JSON.parse(text)
  if (job.schema_version !== 'friday-draft-acceptance-v1' || job.episode !== episode
    || ![job.subject, job.source_digest, job.draft_projection_digest].every(x => /^[a-f0-9]{64}$/.test(x))
    || !job.output_sha256 || typeof job.output_sha256 !== 'object' || Array.isArray(job.output_sha256)) {
    throw new Error('card job 必須是本集 native friday-draft-acceptance-v1')
  }
  // Same identity contract as prepare-friday-release.verifyDraftAcceptance;
  // source bytes are historical here, but their signed inventory cannot change.
  for (const [field, digest] of [['output_sha256', 'subject'], ['source_sha256', 'source_digest'], ['draft_projection', 'draft_projection_digest']]) {
    const map = job[field]
    if (!map || typeof map !== 'object' || Array.isArray(map)
      || crypto.createHash('sha256').update(JSON.stringify(map)).digest('hex') !== job[digest]) {
      throw new Error(`card job ${digest} 不是其 ${field} 清單的 digest`)
    }
  }
  const output = Object.entries(job.output_sha256).filter(([rel]) => rel.startsWith(`${scope}/`) && RECORDING_CARD_EXT.test(rel))
  if (!currentTargets.length || output.length !== currentTargets.length
    || currentTargets.some(target => job.output_sha256[target.rel] !== target.sha256)
    || output.some(([rel]) => !currentTargets.some(target => target.rel === rel))) {
    throw new Error('card job output 必須逐張精確涵蓋 current scope，不得缺卡/未知卡/壞 SHA')
  }
  if (!Array.isArray(job.reviews) || job.reviews.length !== 2 || new Set(job.reviews).size !== 2
    || (receipt && (!Array.isArray(receipt.reviews) || receipt.reviews.length !== 2))) {
    throw new Error('card job 必須含 Claude/Codex 兩份 ACCEPT 原件')
  }
  const directories = job.reviews.map(rel => typeof rel === 'string' ? path.posix.dirname(rel) : '')
  const repairDirectory = episode === 'ep64' && /^data\/card-jobs\/ep64\/reviewed-repair-[a-f0-9]{64}$/u.test(directories[0])
  if (new Set(directories).size !== 1 || (directories[0] !== `data/card-jobs/${episode}` && !repairDirectory)) {
    throw new Error('card job reviewer originals 必須來自同一受控 namespace')
  }
  const names = job.reviews.map(rel => path.posix.basename(rel))
  const normalized = repairDirectory ? names.map(name => name.replace(/^(manual-(?:claude|codex)-attested-[a-f0-9]{16})-[a-f0-9]{32}\.md$/u, '$1.md')) : names
  if (normalized.filter(name => /^(?:codex-review-\d+|manual-codex-attested-[a-f0-9]{16})\.md$/u.test(name)).length !== 1
    || normalized.filter(name => /^(?:claude-(?:final-)?review-\d+|manual-claude-attested-[a-f0-9]{16})\.md$/u.test(name)).length !== 1) {
    throw new Error('card job 須一份 native Codex、一份 native Claude attested 原件')
  }
  const manual = names.some(name => name.startsWith('manual-'))
  if (manual) {
    const ids = normalized.map(name => /^manual-(?:codex|claude)-attested-([a-f0-9]{16})\.md$/u.exec(name)?.[1])
    if (!ids.every(Boolean) || new Set(ids).size !== 1) throw new Error('card job manual attested 必須同版配對 ID')
  }
  const reviews = job.reviews.map((rel, i) => {
    const identity = path.posix.basename(rel).includes('claude') ? 'Claude' : 'Codex'
    if (receipt && receipt.reviews[i]?.rel !== rel) throw new Error('card job reviewer path 與封存收據不同')
    const review = read(rel, receipt?.reviews[i])
    for (const [marker, value] of [
      ['CARD_REVIEW_VERDICT', 'ACCEPT'], ['CARD_SUBJECT_SHA256', job.subject],
      ['CARD_SOURCE_SHA256', job.source_digest], ['CARD_DRAFT_PROJECTION_SHA256', job.draft_projection_digest],
    ]) {
      const values = markerValues(review.text, marker)
      if (values.length !== 1 || values[0] !== value) throw new Error(`card job ${identity} 缺同版 ${marker}: ${value}`)
    }
    if (manual) {
      const reviewer = markerValues(review.text, 'REVIEWER'), nonces = markerValues(review.text, 'CARD_REVIEW_RUN_NONCE')
      const suffix = repairDirectory ? /^manual-(?:claude|codex)-attested-[a-f0-9]{16}-([a-f0-9]{32})\.md$/u.exec(names[i])?.[1] : null
      if (reviewer.length !== 1 || reviewer[0] !== identity || nonces.length !== 1
        || !/^[a-f0-9]{32}$/u.test(nonces[0]) || (suffix && suffix !== nonces[0])) {
        throw new Error('card job manual attested 缺獨立 reviewer 身份或本輪 nonce')
      }
    }
    return review.actual
  })
  return { ...actual, reviews }
}
