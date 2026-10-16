// 純本地資料契約：不讀檔、不連網、不取鎖、不修改 canonical 或 Notion。
import { createHash } from 'node:crypto'

export const APP_CANDIDATE_SCHEMA = 'podcast-app-candidate/1'
export const APP_CANDIDATE_FILES = Object.freeze(['broadcast-script.md', 'title-and-description.md'])
export const APP_CANDIDATE_GATES = Object.freeze([
  'sources', 'source_ledger', 'fixed_units', 'style', 'word_count', 'event_windows',
  'valuations', 'facts_and_numbers', 'author_policy', 'recording_ready',
])
export const NOTION_PROJECTION_VERSION = 'podcast-notion-candidate-text/1'
const HEX = /^[a-f0-9]{64}$/u
const IDENTITY_KEYS = ['episode', 'slot', 'package_id', 'package_revision', 'manifest_sha256', 'package_consumable', 'dry_run', 'skill', 'sources']
const nonempty = value => typeof value === 'string' && value.trim().length > 0
const canonical = value => JSON.stringify(sortObject(value))
function sortObject(value) {
  if (Array.isArray(value)) return value.map(sortObject)
  if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).sort().map(key => [key, sortObject(value[key])]))
  return value
}
export const appCandidateSha256 = bytes => createHash('sha256').update(bytes).digest('hex')
const digest = value => appCandidateSha256(canonical(value))
const same = (left, right) => canonical(left) === canonical(right)
function requireValue(condition, code) {
  if (!condition) throw new Error(code)
}
function instant(value) {
  return nonempty(value) && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/u.test(value) && Number.isFinite(Date.parse(value))
}
function identityValue(identity) {
  requireValue(identity && /^ep[1-9]\d*$/u.test(identity.episode), 'INVALID_EPISODE')
  requireValue(['wed', 'fri'].includes(identity.slot), 'INVALID_SLOT')
  requireValue(nonempty(identity.package_id) && nonempty(identity.package_revision), 'INVALID_PACKAGE')
  requireValue(typeof identity.package_consumable === 'boolean' && typeof identity.dry_run === 'boolean', 'INVALID_PACKAGE_READINESS')
  requireValue(HEX.test(identity.manifest_sha256), 'INVALID_MANIFEST_SHA')
  requireValue(nonempty(identity.skill?.id) && nonempty(identity.skill?.version) && HEX.test(identity.skill?.sha256), 'INVALID_SKILL')
  requireValue(Array.isArray(identity.sources) && identity.sources.length > 0, 'MISSING_SOURCES')
  const names = new Set()
  for (const source of identity.sources) {
    requireValue(nonempty(source.rel) && !source.rel.startsWith('/') && !source.rel.includes('\\') && !source.rel.includes('\0') && !source.rel.split('/').some(part => ['', '.', '..'].includes(part)), 'INVALID_SOURCE_PATH')
    requireValue(!names.has(source.rel), 'DUPLICATE_SOURCE')
    requireValue(HEX.test(source.sha256) && Number.isSafeInteger(source.bytes) && source.bytes > 0, 'INVALID_SOURCE_RECEIPT')
    names.add(source.rel)
  }
  return structuredClone(Object.fromEntries(IDENTITY_KEYS.map(key => [key, identity[key]])))
}

// exporter manifest 的原始 canonical bytes 才是 package_id，不能 hash 後來重排的 JSON。
export function appPackageCandidateIdentity({ manifest, manifest_bytes, package_id }) {
  requireValue(typeof manifest_bytes === 'string' || Buffer.isBuffer(manifest_bytes), 'MISSING_MANIFEST_BYTES')
  requireValue(manifest?.schema === 'jcv-app-package/1' && same(JSON.parse(manifest_bytes.toString()), manifest), 'INVALID_PACKAGE_MANIFEST')
  requireValue(HEX.test(package_id) && appCandidateSha256(manifest_bytes) === package_id, 'PACKAGE_ID_BYTES_MISMATCH')
  requireValue(Number.isSafeInteger(manifest.generation) && manifest.generation > 0 && Array.isArray(manifest.files), 'INVALID_PACKAGE_GENERATION')
  return identityValue({
    episode: manifest.episode, slot: manifest.slot, package_id,
    package_revision: String(manifest.generation), manifest_sha256: package_id,
    package_consumable: manifest.consumable === true, dry_run: manifest.dry_run !== false,
    skill: manifest.skill,
    sources: manifest.files.map(file => ({ rel: file.path, sha256: file.sha256, bytes: file.bytes })),
  })
}
function fileReceipts(files) {
  requireValue(files && same(Object.keys(files).sort(), [...APP_CANDIDATE_FILES].sort()), 'FILES_NOT_EXACT_ALLOWLIST')
  return APP_CANDIDATE_FILES.map(rel => {
    const bytes = files[rel]
    requireValue(typeof bytes === 'string' || Buffer.isBuffer(bytes) || bytes instanceof Uint8Array, 'INVALID_FILE_BYTES')
    const size = Buffer.byteLength(bytes)
    requireValue(size > 0 && size <= 2 * 1024 * 1024, 'FILE_SIZE_OUT_OF_RANGE')
    const text = Buffer.from(bytes).toString('utf8')
    requireValue(text.trim().length > 0 && Buffer.from(text).equals(Buffer.from(bytes)) && !text.includes('\0'), 'INVALID_UTF8_OR_EMPTY_TEXT')
    return { rel, bytes: size, sha256: appCandidateSha256(bytes) }
  })
}
function actorValue(actor) {
  requireValue(nonempty(actor?.id) && nonempty(actor?.provider) && nonempty(actor?.session_id), 'INVALID_ACTOR')
  return { id: actor.id, provider: actor.provider, session_id: actor.session_id }
}

// raw_json 是原始 API response bytes 的 UTF-8 字串，呼叫端須另存原件；不是重組 JSON。
export function validateNotionSnapshot(snapshot, expectedPageId) {
  try {
    requireValue(nonempty(expectedPageId) && snapshot?.page_id === expectedPageId, 'NOTION_WRONG_PAGE')
    requireValue(instant(snapshot.read_started_at) && instant(snapshot.read_completed_at) && Date.parse(snapshot.read_started_at) <= Date.parse(snapshot.read_completed_at), 'NOTION_INVALID_READ_TIME')
    const before = JSON.parse(snapshot.page_before_raw_json)
    const after = JSON.parse(snapshot.page_after_raw_json)
    requireValue(before.object === 'page' && before.id === expectedPageId && after.id === expectedPageId, 'NOTION_WRONG_PAGE')
    requireValue(!before.archived && !before.in_trash && instant(before.last_edited_time), 'NOTION_PAGE_UNAVAILABLE')
    requireValue(same(before, after), 'NOTION_EDIT_DURING_READ')
    requireValue(Array.isArray(snapshot.children) && snapshot.children.length > 0, 'NOTION_MISSING_PAGINATION')
    const visitedReads = new Set()
    const blockIds = new Set()
    const ordered = []
    function walk(parentId, depth) {
      requireValue(depth <= 64, 'NOTION_NESTING_LIMIT')
      let cursor = null
      const cursors = new Set()
      do {
        requireValue(!cursors.has(cursor), 'NOTION_CURSOR_CYCLE')
        cursors.add(cursor)
        const matching = snapshot.children.map((read, index) => ({ read, index })).filter(({ read }) => read.parent_id === parentId && read.start_cursor === cursor)
        requireValue(matching.length === 1, 'NOTION_MISSING_OR_DUPLICATE_PAGE')
        const { read, index } = matching[0]
        visitedReads.add(index)
        const response = JSON.parse(read.raw_json)
        requireValue(response.object === 'list' && Array.isArray(response.results) && typeof response.has_more === 'boolean', 'NOTION_INVALID_LIST')
        requireValue(response.has_more ? nonempty(response.next_cursor) : response.next_cursor === null, 'NOTION_TRUNCATED_PAGINATION')
        for (const block of response.results) {
          requireValue(block.object === 'block' && nonempty(block.id) && !blockIds.has(block.id), 'NOTION_DUPLICATE_OR_INVALID_BLOCK')
          requireValue(!block.archived && !block.in_trash && typeof block.has_children === 'boolean' && nonempty(block.type) && block[block.type], 'NOTION_BLOCK_UNAVAILABLE')
          requireValue(block.parent?.[block.parent?.type] === parentId && ['page_id', 'block_id'].includes(block.parent.type), 'NOTION_BLOCK_PARENT_MISMATCH')
          // synced block／子頁不是此候選頁的完整原件；不得用空文字冒充已展開。
          requireValue(!['synced_block', 'child_page', 'child_database', 'unsupported'].includes(block.type), 'NOTION_UNSUPPORTED_BLOCK')
          blockIds.add(block.id)
          ordered.push({ parent_id: parentId, block })
          if (block.has_children) walk(block.id, depth + 1)
        }
        cursor = response.has_more ? response.next_cursor : null
      } while (cursor !== null)
    }
    walk(expectedPageId, 0)
    requireValue(visitedReads.size === snapshot.children.length, 'NOTION_ORPHAN_CHILD_READ')
    return {
      ok: true, page_id: expectedPageId, page_last_edited_time: before.last_edited_time,
      content_sha256: digest({ page: before, ordered }), block_ids: ordered.map(row => row.block.id),
      raw_sha256: digest({ before: snapshot.page_before_raw_json, after: snapshot.page_after_raw_json, children: snapshot.children }),
      read_started_at: snapshot.read_started_at, read_completed_at: snapshot.read_completed_at,
      ordered,
    }
  } catch (error) { return { ok: false, errors: [error.message] } }
}

export function validateNotionDoubleRead(reads, expectedPageId) {
  if (!Array.isArray(reads) || reads.length !== 2) return { ok: false, errors: ['NOTION_TWO_COMPLETE_READS_REQUIRED'] }
  const results = reads.map(read => validateNotionSnapshot(read, expectedPageId))
  if (results.some(result => !result.ok)) return { ok: false, errors: results.flatMap(result => result.errors ?? []) }
  if (Date.parse(results[0].read_completed_at) > Date.parse(results[1].read_started_at)) return { ok: false, errors: ['NOTION_READS_OVERLAP'] }
  if (results[0].content_sha256 !== results[1].content_sha256) return { ok: false, errors: ['NOTION_EDIT_CONFLICT'] }
  return { ok: true, content_sha256: results[0].content_sha256, reads: results }
}

// 文字投影獨立 hash；完整 block JSON/ID/order 的 hash 不能冒充稿件 Markdown hash。
// 僅支援明確文字 block，兩個 heading_1 必須正好是 allowlisted 檔名。
export function projectNotionCandidate(snapshot, expectedPageId) {
  const read = validateNotionSnapshot(snapshot, expectedPageId)
  requireValue(read.ok, read.errors?.join(',') ?? 'NOTION_INVALID_SNAPSHOT')
  const files = {}
  let section = null
  const seen = new Set()
  for (const { block, parent_id } of read.ordered) {
    const type = block.type
    requireValue(['heading_1', 'heading_2', 'heading_3', 'paragraph', 'bulleted_list_item', 'numbered_list_item', 'quote'].includes(type), 'NOTION_PROJECTION_UNSUPPORTED_TYPE')
    requireValue(Array.isArray(block[type].rich_text), 'NOTION_PROJECTION_MISSING_TEXT')
    const text = block[type].rich_text.map(part => {
      requireValue(part.type === 'text' && typeof part.text?.content === 'string', 'NOTION_PROJECTION_UNSUPPORTED_RICH_TEXT')
      requireValue(part.plain_text === undefined || part.plain_text === part.text.content, 'NOTION_PROJECTION_TEXT_MISMATCH')
      requireValue(!Object.values(part.annotations ?? {}).some(value => value === true) && !part.text.link, 'NOTION_PROJECTION_UNSUPPORTED_FORMATTING')
      return part.text.content
    }).join('')
    if (type === 'heading_1') {
      requireValue(parent_id === expectedPageId, 'NOTION_PROJECTION_NESTED_SECTION')
      requireValue(APP_CANDIDATE_FILES.includes(text) && !seen.has(text), 'NOTION_PROJECTION_INVALID_SECTION')
      seen.add(text)
      section = text
      files[section] = ''
    } else {
      requireValue(section !== null, 'NOTION_PROJECTION_TEXT_BEFORE_SECTION')
      const prefix = { heading_2: '## ', heading_3: '### ', bulleted_list_item: '- ', numbered_list_item: '1. ', quote: '> ' }[type] ?? ''
      files[section] += `${prefix}${text}\n\n`
    }
  }
  const receipts = fileReceipts(files)
  return { files, projection_version: NOTION_PROJECTION_VERSION, files_sha256: digest(receipts), notion_content_sha256: read.content_sha256 }
}

export function freezeAppCandidate({ identity, files, author, last_editor, notion_reads, notion_page_id }) {
  const normalized = identityValue(identity)
  const payload = {
    schema_version: APP_CANDIDATE_SCHEMA, identity: normalized, files: fileReceipts(files),
    source_sha256: digest(normalized.sources), author: actorValue(author), last_editor: actorValue(last_editor),
    notion: null,
  }
  if (notion_reads !== undefined) {
    const read = validateNotionDoubleRead(notion_reads, notion_page_id)
    requireValue(read.ok, read.errors?.join(',') ?? 'NOTION_INVALID_READ')
    const projected = projectNotionCandidate(notion_reads[1], notion_page_id)
    requireValue(same(fileReceipts(projected.files), payload.files), 'NOTION_PROJECTION_FILES_MISMATCH')
    payload.notion = {
      page_id: notion_page_id, content_sha256: read.content_sha256,
      projection_version: projected.projection_version,
      raw_sha256: read.reads.map(item => item.raw_sha256),
    }
  }
  const subject = digest(payload)
  return { ...payload, subject_sha256: subject, candidate_revision: subject }
}

function checkEvidence(receipt, role, candidate, errors) {
  const prefix = `EVIDENCE_${role.toUpperCase()}`
  if (!receipt || !nonempty(receipt.raw_text) || receipt.raw_sha256 !== appCandidateSha256(receipt.raw_text)) { errors.push(`${prefix}_RAW_MISSING_OR_CHANGED`); return }
  if (receipt.subject_sha256 !== candidate.subject_sha256 || receipt.source_sha256 !== candidate.source_sha256 || receipt.candidate_revision !== candidate.candidate_revision) errors.push(`${prefix}_STALE`)
  if (receipt.verdict !== 'ACCEPT' || receipt.exit_code !== 0 || !instant(receipt.completed_at) || !nonempty(receipt.receipt_id)) errors.push(`${prefix}_NOT_ACCEPTED`)
  try { actorValue(receipt.actor) } catch { errors.push(`${prefix}_ACTOR_MISSING`) }
  // 摘要欄不能代簽：原文必須回顯當版簽認；保留完整 raw_text 供人讀反證。
  for (const [key, value] of Object.entries({ SUBJECT_SHA256: candidate.subject_sha256, SOURCE_SHA256: candidate.source_sha256, ROLE: role, VERDICT: 'ACCEPT', ACTOR_ID: receipt.actor?.id, PROVIDER: receipt.actor?.provider, SESSION_ID: receipt.actor?.session_id })) {
    if (!receipt.raw_text.split(/\r?\n/u).includes(`APP_CANDIDATE_${key}: ${value}`)) errors.push(`${prefix}_RAW_BINDING_MISSING`)
  }
}

// 所有 runtime/evidence 都須由既有受控 runner 提供；這個純函式不證明 actor、鎖或遠端現況。
// 即使 fixture 全通過，也僅產 plan，絕不產生 promotion 收據或改稿。
function checkedPromotionPlan({ candidate, expected, currentFiles, sourceFiles, evidence = {}, runtime = {}, currentNotionReads }) {
  const errors = []
  if (!candidate || candidate.schema_version !== APP_CANDIDATE_SCHEMA) return { ok: false, status: 'BLOCKED', errors: ['INVALID_CANDIDATE'], operations: [] }
  const { subject_sha256, candidate_revision, ...payload } = candidate
  if (digest(payload) !== subject_sha256 || candidate_revision !== subject_sha256) errors.push('CANDIDATE_CHANGED')
  if (expected?.package_consumable !== true || candidate.identity?.package_consumable !== true || candidate.identity?.dry_run !== false) errors.push('PACKAGE_NOT_CONSUMABLE')
  try {
    if (!same(candidate.identity, identityValue(expected?.identity))) errors.push('IDENTITY_MISMATCH')
    if (!same(candidate.files, fileReceipts(currentFiles))) errors.push('CANDIDATE_FILES_CHANGED')
    if (candidate.source_sha256 !== digest(candidate.identity.sources)) errors.push('SOURCE_BINDING_CHANGED')
    for (const source of candidate.identity.sources) {
      const bytes = sourceFiles?.[source.rel]
      if (bytes === undefined || Buffer.byteLength(bytes) !== source.bytes || appCandidateSha256(bytes) !== source.sha256) errors.push(`SOURCE_MISSING_OR_CHANGED:${source.rel}`)
    }
  } catch (error) { errors.push(error.message) }
  if (candidate.notion) {
    if (expected?.notion_page_id !== candidate.notion.page_id) errors.push('NOTION_WRONG_APPROVED_PAGE')
    const current = validateNotionDoubleRead(currentNotionReads, candidate.notion.page_id)
    if (!current.ok) errors.push(...current.errors)
    else if (current.content_sha256 !== candidate.notion.content_sha256) errors.push('NOTION_CHANGED_SINCE_FREEZE')
  } else if (currentNotionReads !== undefined) errors.push('NOTION_PROVENANCE_MISSING')
  for (const role of ['self_review', 'independent_review', 'second_read', ...APP_CANDIDATE_GATES]) checkEvidence(evidence[role], role, candidate, errors)
  const self = evidence.self_review?.actor
  const independent = evidence.independent_review?.actor
  const second = evidence.second_read?.actor
  if (!same(self, candidate.last_editor)) errors.push('SELF_REVIEW_NOT_LAST_EDITOR')
  if (independent?.provider === candidate.last_editor?.provider || independent?.provider === candidate.author?.provider || independent?.session_id === candidate.last_editor?.session_id) errors.push('REVIEW_NOT_CROSS_MODEL')
  if (second?.session_id === candidate.last_editor?.session_id || second?.session_id === independent?.session_id) errors.push('SECOND_READ_NOT_SEPARATE_SESSION')
  const approval = evidence.owner_approval
  if (!approval || approval.decision !== 'APPROVE' || approval.subject_sha256 !== subject_sha256 || approval.candidate_revision !== candidate_revision || !nonempty(expected?.owner_id) || approval.owner_id !== expected.owner_id || !nonempty(approval.raw_text) || approval.raw_sha256 !== appCandidateSha256(approval.raw_text) || !instant(approval.approved_at)) errors.push('OWNER_APPROVAL_MISSING_OR_STALE')
  if (runtime.registry?.episode !== candidate.identity.episode || runtime.registry?.slot !== candidate.identity.slot || !HEX.test(expected?.registry_sha256) || runtime.registry?.sha256 !== expected.registry_sha256) errors.push('REGISTRY_CHANGED_OR_UNKNOWN')
  if (!Object.hasOwn(runtime, 'recording_binding')) errors.push('RECORDING_BINDING_UNKNOWN')
  else if (runtime.recording_binding !== null) errors.push('RECORDING_BINDING_PRESENT')
  if (!HEX.test(expected?.canonical_base_sha256) || runtime.canonical_sha256 !== expected.canonical_base_sha256) errors.push('CANONICAL_DRIFT_OR_UNKNOWN')
  const lock = runtime.production_lock
  if (lock?.held !== true || lock?.kind !== 'production-tick' || lock?.episode !== candidate.identity.episode || lock?.writer_count !== 1 || !nonempty(lock?.holder) || !HEX.test(lock?.receipt_sha256)) errors.push('SINGLE_WRITER_LOCK_NOT_PROVEN')
  const consumer = runtime.consumer
  if (consumer?.schema_version !== APP_CANDIDATE_SCHEMA || consumer?.app_provenance_supported !== true || consumer?.author_policy_supported !== true || !HEX.test(consumer?.implementation_sha256)) errors.push('CONSUMER_UNSUPPORTED')
  return {
    ok: errors.length === 0, status: errors.length ? 'BLOCKED' : 'PLAN_READY_NOT_APPLIED',
    errors: [...new Set(errors)], operations: [],
    plan: errors.length ? null : {
      action: 'request-existing-controlled-consumer', subject_sha256, candidate_revision,
      episode: candidate.identity.episode, canonical_base_sha256: expected.canonical_base_sha256,
      required_rechecks: ['registry', 'recording_binding', 'canonical_base', 'notion_double_read', 'production_lock'],
      post_apply_requirements: ['recording-ready-current-research-rundown-draft', 'existing-notion-sync-and-complete-readback'],
    },
    limitation: '本地契約驗證與採用計畫；未執行 promotion、錄音驗收或 Notion 同步。',
  }
}

// Treat malformed intake as a blocked candidate, never an unhandled runner crash.
export function planAppCandidatePromotion(input) {
  const blocked = () => ({ ok: false, status: 'BLOCKED', errors: ['INVALID_PROMOTION_INPUT'], operations: [], plan: null })
  const object = value => value !== null && typeof value === 'object' && !Array.isArray(value)
  if (!object(input) || !object(input.candidate) || !object(input.candidate.identity)
    || (Object.hasOwn(input, 'evidence') && !object(input.evidence))
    || (Object.hasOwn(input, 'runtime') && !object(input.runtime))) return blocked()
  try { return checkedPromotionPlan(input) } catch { return blocked() }
}
