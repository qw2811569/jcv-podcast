// 受眾簡報送審修訂收據（2026-10-08，EP61 事後無法補證的教訓；R2 審查後重寫）。
// 主筆升格的 audience-brief 在錄前互審被要求修正時，delivery 在採用該次雙方接受時，
// 從已持久化的 state.accepted 把被接受的受眾簡報、accepted 原件、兩份審查原文、
// 稿件快照與口吻帳本複製成 create-once 快照，最後才寫 record 與 pointer。
// 圖卡 gate 以 delivery 同一份簽名契約離線重驗；不認任何人事後另寫的證明。
// 收據只宣稱「互審接受並採用了這些 bytes」，不宣稱 delivery 產生了它們。
// 0o444 與 create-once 是程式寫入契約，不是檔案系統不可偽造或作者身分證明。
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { signedDeliveryReview } from './delivery-review-signature.mjs'

export const AUDIENCE_BRIEF_REVISION_SCHEMA = 'audience-brief-revision/v1'
const POINTER_SCHEMA = 'audience-brief-revision-pointer/v1'
const HEX64 = /^[a-f0-9]{64}$/u
const REVIEW_ROLES = ['codex-review', 'claude-final-review']
const STEP_LABELS = ['claude-review', 'codex-review', 'claude-final-review']
const MAX_LINEAGE = 32
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
const digest = value => sha(JSON.stringify(value))
const pointerPath = ep => `${ep}/cowork/audience-brief-revision.json`
const revisionDir = ep => `${ep}/cowork/audience-brief-revisions`

// Root-contained relative path; every component must exist as a non-symlink.
function safePath(root, relative, prefix = '') {
  if (typeof relative !== 'string' || !relative || path.isAbsolute(relative)
    || relative.split('/').some(part => !part || part === '.' || part === '..')
    || (prefix && !relative.startsWith(`${prefix}/`))) throw Error(`AUDIENCE_REVISION_PATH_INVALID ${relative}`)
  let cursor = root
  for (const part of relative.split('/')) {
    cursor = path.join(cursor, part)
    if (fs.lstatSync(cursor).isSymbolicLink()) throw Error(`AUDIENCE_REVISION_SYMLINK ${relative}`)
  }
  return cursor
}
function regularBytes(root, relative, prefix) {
  const file = safePath(root, relative, prefix)
  if (!fs.lstatSync(file).isFile()) throw Error(`AUDIENCE_REVISION_NOT_REGULAR ${relative}`)
  return fs.readFileSync(file)
}

// Atomic create-once: a crash leaves either no file or the complete bytes.
function createOnce(root, relative, bytes) {
  const file = path.join(root, relative)
  if (fs.existsSync(file)) {
    if (!regularBytes(root, relative).equals(bytes)) throw Error(`AUDIENCE_REVISION_CONFLICT ${relative}`)
  } else {
    const temporary = `${file}.${process.pid}.${crypto.randomUUID()}.tmp`
    fs.writeFileSync(temporary, bytes, { flag: 'wx', mode: 0o444 })
    try { fs.linkSync(temporary, file) } catch (error) {
      if (error.code !== 'EEXIST' || !regularBytes(root, relative).equals(bytes)) throw error
    } finally { fs.rmSync(temporary, { force: true }) }
  }
  return { path: relative, sha256: sha(bytes), bytes: bytes.length }
}

function readPointer(root, ep) {
  const relative = pointerPath(ep)
  if (!fs.existsSync(path.join(root, relative))) return null
  const pointer = JSON.parse(regularBytes(root, relative))
  if (pointer?.schema_version !== POINTER_SCHEMA || pointer.episode !== ep || !HEX64.test(pointer.sha256 ?? '')) {
    throw Error('AUDIENCE_REVISION_POINTER_INVALID')
  }
  safePath(root, pointer.path, revisionDir(ep))
  return pointer
}

function reviewFinishedAt(accepted) {
  const steps = accepted.model_steps
  if (!Array.isArray(steps) || JSON.stringify(steps.map(step => step.label)) !== JSON.stringify(STEP_LABELS)) return NaN
  let previous = -Infinity
  for (const step of steps) {
    const start = Date.parse(step.started_at), end = Date.parse(step.finished_at)
    if (step.code !== 0 || Number.isNaN(start) || Number.isNaN(end) || start < previous || end < start) return NaN
    previous = end
  }
  return previous
}

// Offline replay of the delivery acceptance from snapshots only (never current staged files).
function checkAcceptance(root, ep, record, dir) {
  const acceptance = record.acceptance ?? {}
  const acceptedBytes = regularBytes(root, acceptance.accepted_snapshot?.path, dir)
  if (sha(acceptedBytes) !== acceptance.accepted_snapshot.sha256) throw Error('accepted 快照不符')
  const accepted = JSON.parse(acceptedBytes)
  if (digest(accepted) !== acceptance.accepted_sha256 || accepted.subject !== acceptance.subject
    || !HEX64.test(acceptance.subject ?? '')) throw Error('accepted 原件與 digest／subject 不符')
  if (digest({ inputs: acceptance.inputs, proposal: accepted.proposal }) !== acceptance.subject) throw Error('採用 subject 無法由收據重算')
  if (!Array.isArray(accepted.reviews) || accepted.reviews.length !== 2 || new Set(accepted.reviews).size !== 2) throw Error('缺兩份不同審查原文')
  let scriptFile = null, candidateReceipt = null
  if (Number(ep.slice(2)) >= 59) {
    const script = acceptance.script_snapshot, voice = acceptance.voice_candidates_snapshot
    const scriptSource = Object.keys(accepted.snapshot ?? {}).find(file => file.endsWith('/snapshot/broadcast-script.md'))
    if (!script || !voice || !scriptSource || script.source_path !== scriptSource || accepted.snapshot[scriptSource] !== script.sha256
      || voice.source_path !== accepted.voice_candidates?.path || voice.sha256 !== accepted.voice_candidates?.sha256) throw Error('稿件快照或口吻帳本與 accepted 不符')
    scriptFile = safePath(root, script.path, dir)
    if (sha(fs.readFileSync(scriptFile)) !== script.sha256) throw Error('稿件快照不符')
    candidateReceipt = { file: safePath(root, voice.path, dir), sha256: voice.sha256 }
  }
  const reviews = acceptance.reviews ?? []
  if (reviews.length !== 2) throw Error('缺 Codex 與 Claude 兩方審查')
  reviews.forEach((review, index) => {
    if (review.role !== REVIEW_ROLES[index] || review.source_path !== accepted.reviews[index]) throw Error(`審查角色／來源不符：${review.role}`)
    const file = safePath(root, review.path, dir)
    if (sha(fs.readFileSync(file)) !== review.sha256) throw Error(`審查原文快照不符：${review.role}`)
    if (!signedDeliveryReview(file, acceptance.subject, ep, scriptFile, candidateReceipt)) throw Error(`審查原文未通過 delivery 簽名契約：${review.role}`)
  })
  const finished = reviewFinishedAt(accepted)
  if (Number.isNaN(finished) || finished !== Date.parse(acceptance.review_finished_at)) throw Error('三階段審查執行紀錄不符')
  return accepted
}

// delivery 呼叫點：雙方接受已複驗、仍持 writer guard、採用該次 accepted 的當輪。
export function recordAudienceBriefRevision({ root, ep, airDate, accepted, acceptedSha256, inputs, attempt, clock = () => new Date() }) {
  const promotionPath = `${ep}/cowork/audience-brief-promotion.json`
  const audiencePath = `${ep}/audience-brief.json`
  const item = accepted?.proposal?.['audience-brief.json']
  if (!item || !fs.existsSync(path.join(root, promotionPath))) return null
  const promotionBytes = regularBytes(root, promotionPath)
  const promotion = JSON.parse(promotionBytes)
  const audienceBytes = regularBytes(root, audiencePath)
  const audienceSha = sha(audienceBytes)
  if (audienceSha !== item.after) throw Error('AUDIENCE_REVISION_ADOPTED_MISMATCH')
  if (promotion.canonical?.sha256 === audienceSha) return null
  if (digest(accepted) !== acceptedSha256 || digest({ inputs, proposal: accepted.proposal }) !== accepted.subject) throw Error('AUDIENCE_REVISION_SUBJECT_MISMATCH')
  const reviewFiles = accepted.reviews ?? []
  if (reviewFiles.length !== 2 || new Set(reviewFiles).size !== 2) throw Error('AUDIENCE_REVISION_REVIEW_INVALID')
  const finished = reviewFinishedAt(accepted)
  if (Number.isNaN(finished)) throw Error('AUDIENCE_REVISION_REVIEW_INVALID')

  const dir = `${revisionDir(ep)}/${audienceSha}-${accepted.subject}`
  const recordPath = `${dir}/record.json`
  const previous = readPointer(root, ep)
  if (previous && previous.path === recordPath) {
    if (sha(regularBytes(root, recordPath, dir)) !== previous.sha256) throw Error('AUDIENCE_REVISION_CONFLICT pointer')
    return { path: previous.path, sha256: previous.sha256 }
  }
  fs.mkdirSync(path.join(root, dir), { recursive: true })
  safePath(root, dir)
  const snapshot = (name, bytes, extra = {}) => ({ ...extra, ...createOnce(root, `${dir}/${name}`, bytes) })
  const scriptSource = Object.keys(accepted.snapshot ?? {}).find(file => file.endsWith('/snapshot/broadcast-script.md'))
  const voiceSource = accepted.voice_candidates?.path
  const reviews = reviewFiles.map((source, index) => snapshot(`review-${index}.json`, regularBytes(root, source), { role: REVIEW_ROLES[index], source_path: source }))
  const correctionPath = `${ep}/cowork/audience-brief-correction.json`
  if (!fs.existsSync(path.join(root, recordPath))) {
    const recordedAt = clock()
    if (!(finished <= recordedAt.getTime())) throw Error('AUDIENCE_REVISION_TIME_ORDER')
    const record = {
      schema_version: AUDIENCE_BRIEF_REVISION_SCHEMA, episode: ep, air_date: airDate,
      producer: { lane: 'run-podcast-delivery-job', attempt },
      promotion: { path: promotionPath, sha256: sha(promotionBytes), bytes: promotionBytes.length,
        canonical_sha256: promotion.canonical?.sha256 ?? null, promoted_at: promotion.promoted_at ?? null },
      correction: fs.existsSync(path.join(root, correctionPath)) ? { path: correctionPath, sha256: sha(regularBytes(root, correctionPath)) } : null,
      previous_revision: previous ? { path: previous.path, sha256: previous.sha256 } : null,
      audience: { path: audiencePath, sha256: audienceSha, bytes: audienceBytes.length, snapshot: snapshot('audience-brief.json', audienceBytes) },
      acceptance: {
        subject: accepted.subject, accepted_sha256: acceptedSha256, inputs,
        accepted_snapshot: snapshot('accepted.json', Buffer.from(JSON.stringify(accepted))),
        reviews,
        script_snapshot: scriptSource ? snapshot('broadcast-script.md', regularBytes(root, scriptSource), { source_path: scriptSource }) : null,
        voice_candidates_snapshot: voiceSource ? snapshot('voice-candidates.json', regularBytes(root, voiceSource), { source_path: voiceSource }) : null,
        review_finished_at: new Date(finished).toISOString(),
      },
      recorded_at: recordedAt.toISOString(),
    }
    createOnce(root, recordPath, Buffer.from(`${JSON.stringify(record, null, 2)}\n`))
  }
  const recordSha = sha(regularBytes(root, recordPath, dir))
  const result = verifyRecordChain(root, ep, recordPath, recordSha)
  if (!result.ok) throw Error(`AUDIENCE_REVISION_SELF_CHECK ${result.issues.join('；')}`)
  const temporary = path.join(root, `${pointerPath(ep)}.${process.pid}.tmp`)
  fs.writeFileSync(temporary, `${JSON.stringify({ schema_version: POINTER_SCHEMA, episode: ep, path: recordPath, sha256: recordSha }, null, 2)}\n`, { flag: 'wx' })
  fs.renameSync(temporary, path.join(root, pointerPath(ep)))
  return { path: recordPath, sha256: recordSha }
}

function verifyRecordChain(root, ep, recordPath, recordSha, { airDate, current = true } = {}) {
  const files = []
  const visited = new Set()
  let promotionSha = null
  let later = null
  let ref = { path: recordPath, sha256: recordSha }
  let first = null
  try {
    for (let depth = 0; ref; depth++) {
      if (depth >= MAX_LINEAGE || visited.has(ref.path)) throw Error('修訂來源鏈過長或循環')
      visited.add(ref.path)
      const recordBytes = regularBytes(root, ref.path, revisionDir(ep))
      if (!HEX64.test(ref.sha256 ?? '') || sha(recordBytes) !== ref.sha256) throw Error('修訂收據與參照 SHA 不符')
      const dir = path.posix.dirname(ref.path)
      const record = JSON.parse(recordBytes)
      if (record.schema_version !== AUDIENCE_BRIEF_REVISION_SCHEMA || record.episode !== ep
        || record.producer?.lane !== 'run-podcast-delivery-job' || !Number.isInteger(record.producer?.attempt)
        || (airDate && record.air_date !== airDate)) throw Error('收據 schema／集數／產生者不符')
      if (dir !== `${revisionDir(ep)}/${record.audience?.sha256}-${record.acceptance?.subject}`) throw Error('收據目錄與內容身分不符')
      if (promotionSha !== null && record.promotion?.sha256 !== promotionSha) throw Error('來源鏈的升格原件不一致')
      promotionSha = record.promotion?.sha256
      const recordedAt = Date.parse(record.recorded_at)
      if (Number.isNaN(recordedAt) || (later !== null && !(recordedAt < later))) throw Error('來源鏈時間順序不符')
      later = recordedAt
      const snap = record.audience?.snapshot
      if (sha(regularBytes(root, snap?.path, dir)) !== record.audience.sha256 || snap.sha256 !== record.audience.sha256) throw Error('受眾簡報快照不符')
      checkAcceptance(root, ep, record, dir)
      if (record.acceptance.accepted_snapshot && JSON.parse(regularBytes(root, record.acceptance.accepted_snapshot.path, dir)).proposal?.['audience-brief.json']?.after !== record.audience.sha256) throw Error('採用提案未包含這一版受眾簡報')
      if (!(Date.parse(record.acceptance.review_finished_at) <= recordedAt)) throw Error('審查完成晚於記錄')
      if (record.correction && sha(regularBytes(root, record.correction.path)) !== record.correction.sha256) throw Error('單位更正收據與來源鏈不符')
      files.push(ref.path, snap.path, record.acceptance.accepted_snapshot.path, ...record.acceptance.reviews.map(review => review.path),
        ...[record.acceptance.script_snapshot?.path, record.acceptance.voice_candidates_snapshot?.path, record.correction?.path].filter(Boolean))
      first ??= record
      ref = record.previous_revision
    }
    if (current) {
      const promotionPath = `${ep}/cowork/audience-brief-promotion.json`
      const promotionBytes = regularBytes(root, promotionPath)
      const promotion = JSON.parse(promotionBytes)
      if (first.promotion?.path !== promotionPath || first.promotion.sha256 !== sha(promotionBytes) || first.promotion.bytes !== promotionBytes.length
        || first.promotion.canonical_sha256 !== promotion.canonical?.sha256 || first.promotion.promoted_at !== promotion.promoted_at) throw Error('升格收據與修訂收據不一致')
      if (!(Date.parse(first.acceptance.review_finished_at) > Date.parse(promotion.promoted_at))) throw Error('審查早於升格')
      const audienceBytes = regularBytes(root, `${ep}/audience-brief.json`)
      if (first.audience.path !== `${ep}/audience-brief.json` || first.audience.sha256 !== sha(audienceBytes)
        || first.audience.bytes !== audienceBytes.length) throw Error('目前受眾簡報不是收據採用的那一版')
    }
    return { ok: true, recordedAt: first.recorded_at, files }
  } catch (error) {
    return { ok: false, issues: [error.message] }
  }
}

// 圖卡 gate：逐檔重算，任一不符就不認；回傳記錄時間供錄後保護比對。
export function verifyAudienceBriefRevision(root, ep, { airDate } = {}) {
  try {
    const pointer = readPointer(root, ep)
    if (!pointer) return { ok: false, issues: ['缺送審修訂收據'] }
    const result = verifyRecordChain(root, ep, pointer.path, pointer.sha256, { airDate })
    return result.ok ? { ...result, files: [pointerPath(ep), ...result.files] } : result
  } catch (error) {
    return { ok: false, issues: [error.message] }
  }
}

// cardSourceSnapshot 綁目前採用收據的完整證據閉包（含來源鏈）；不綁整個歷史目錄。
export function audienceBriefRevisionFiles(root, ep) {
  if (!fs.existsSync(path.join(root, pointerPath(ep)))) return []
  const result = verifyAudienceBriefRevision(root, ep)
  return result.ok ? result.files : [pointerPath(ep)]
}
