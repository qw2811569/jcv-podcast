// 受眾簡報送審修訂收據（2026-10-08，EP61 事後無法補證的教訓）。
// 主筆升格的 audience-brief 在錄前互審被要求修正時，delivery 在「第一次採用」當下
// 把被雙方接受的那一版、接受它的 subject／inputs／proposal 與兩份審查原文快照成
// create-once 原件；圖卡 gate 只認這份當下收據，不認事後由任何人補寫的證明。
// 收據只宣稱「互審接受並採用了這些 bytes」，不宣稱 delivery 產生了它們。
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

export const AUDIENCE_BRIEF_REVISION_SCHEMA = 'audience-brief-revision/v1'
const POINTER_SCHEMA = 'audience-brief-revision-pointer/v1'
const HEX64 = /^[a-f0-9]{64}$/u
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
const digest = value => sha(JSON.stringify(value))
const pointerPath = ep => `${ep}/cowork/audience-brief-revision.json`
const revisionDir = ep => `${ep}/cowork/audience-brief-revisions`

function regularBytes(root, relative) {
  const file = path.join(root, relative)
  const stat = fs.lstatSync(file)
  if (!stat.isFile() || stat.isSymbolicLink()) throw Error(`AUDIENCE_REVISION_NOT_REGULAR ${relative}`)
  return fs.readFileSync(file)
}

function createOnce(root, relative, bytes) {
  const file = path.join(root, relative)
  try {
    fs.writeFileSync(file, bytes, { flag: 'wx', mode: 0o444 })
  } catch (error) {
    if (error.code !== 'EEXIST') throw error
    if (!regularBytes(root, relative).equals(bytes)) throw Error(`AUDIENCE_REVISION_CONFLICT ${relative}`)
  }
  return { path: relative, sha256: sha(bytes), bytes: bytes.length }
}

function acceptedReview(review, subject) {
  return review?.verdict === 'ACCEPT' && review.subject_sha256 === subject && Array.isArray(review.issues)
    && review.issues.length === 0 && typeof review.reason === 'string' && review.reason.trim().length >= 30
}

function readPointer(root, ep) {
  const relative = pointerPath(ep)
  if (!fs.existsSync(path.join(root, relative))) return null
  const pointer = JSON.parse(regularBytes(root, relative))
  if (pointer?.schema_version !== POINTER_SCHEMA || pointer.episode !== ep
    || typeof pointer.path !== 'string' || !pointer.path.startsWith(`${revisionDir(ep)}/`) || pointer.path.includes('..')
    || !HEX64.test(pointer.sha256 ?? '')) throw Error('AUDIENCE_REVISION_POINTER_INVALID')
  return pointer
}

// delivery 呼叫點：雙方接受已複驗、adoptDelivery 剛成功、仍持 writer guard。
export function recordAudienceBriefRevision({ root, ep, airDate, accepted, acceptedSha256, inputs, attempt, now }) {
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
  if (digest({ inputs, proposal: accepted.proposal }) !== accepted.subject) throw Error('AUDIENCE_REVISION_SUBJECT_MISMATCH')
  const reviewFiles = accepted.reviews ?? []
  if (reviewFiles.length !== 2) throw Error('AUDIENCE_REVISION_REVIEW_INVALID')
  const reviewBytes = reviewFiles.map(p => regularBytes(root, p))
  if (!reviewBytes.every(bytes => acceptedReview(JSON.parse(bytes), accepted.subject))) throw Error('AUDIENCE_REVISION_REVIEW_INVALID')

  const previous = readPointer(root, ep)
  if (previous) {
    const prior = JSON.parse(regularBytes(root, previous.path))
    if (prior.audience?.sha256 === audienceSha && prior.acceptance?.subject === accepted.subject) return { path: previous.path, sha256: previous.sha256 }
  }
  fs.mkdirSync(path.join(root, revisionDir(ep)), { recursive: true })
  const key = `${audienceSha.slice(0, 16)}-${accepted.subject.slice(0, 16)}`
  const snapshot = (name, bytes) => createOnce(root, `${revisionDir(ep)}/${key}.${name}`, bytes)
  const recordPath = `${revisionDir(ep)}/${key}.revision.json`
  if (!fs.existsSync(path.join(root, recordPath))) {
    const record = {
      schema_version: AUDIENCE_BRIEF_REVISION_SCHEMA, episode: ep, air_date: airDate,
      producer: { lane: 'run-podcast-delivery-job', attempt },
      promotion: { path: promotionPath, sha256: sha(promotionBytes), bytes: promotionBytes.length,
        canonical_sha256: promotion.canonical?.sha256 ?? null, promoted_at: promotion.promoted_at ?? null },
      previous_revision: previous ? { path: previous.path, sha256: previous.sha256 } : null,
      audience: { path: audiencePath, sha256: audienceSha, bytes: audienceBytes.length, snapshot: snapshot('audience-brief.json', audienceBytes) },
      acceptance: {
        subject: accepted.subject, accepted_sha256: acceptedSha256, inputs, proposal: accepted.proposal,
        reviews: reviewFiles.map((p, index) => ({ role: index === 0 ? 'codex-review' : 'claude-final-review', source_path: p,
          ...snapshot(`review-${index}.json`, reviewBytes[index]) })),
      },
      adopted_at: now.toISOString(),
    }
    createOnce(root, recordPath, Buffer.from(`${JSON.stringify(record, null, 2)}\n`))
  }
  const recordSha = sha(regularBytes(root, recordPath))
  const pointer = { schema_version: POINTER_SCHEMA, episode: ep, path: recordPath, sha256: recordSha }
  const temporary = path.join(root, `${pointerPath(ep)}.${process.pid}.tmp`)
  fs.writeFileSync(temporary, `${JSON.stringify(pointer, null, 2)}\n`, { flag: 'wx' })
  fs.renameSync(temporary, path.join(root, pointerPath(ep)))
  return { path: recordPath, sha256: recordSha }
}

// 圖卡 gate：逐檔重算，任一不符就不認；回傳採用時間供錄後保護比對。
export function verifyAudienceBriefRevision(root, ep) {
  const issues = []
  try {
    const pointer = readPointer(root, ep)
    if (!pointer) return { ok: false, issues: ['缺送審修訂收據'] }
    const recordBytes = regularBytes(root, pointer.path)
    if (sha(recordBytes) !== pointer.sha256) throw Error('收據內容與指標 SHA 不符')
    const record = JSON.parse(recordBytes)
    if (record.schema_version !== AUDIENCE_BRIEF_REVISION_SCHEMA || record.episode !== ep) throw Error('收據 schema／集數不符')
    const promotionPath = `${ep}/cowork/audience-brief-promotion.json`
    const promotion = JSON.parse(regularBytes(root, promotionPath))
    if (record.promotion?.path !== promotionPath || record.promotion.sha256 !== sha(regularBytes(root, promotionPath))
      || record.promotion.canonical_sha256 !== promotion.canonical?.sha256) throw Error('升格收據與修訂收據不一致')
    const audienceBytes = regularBytes(root, `${ep}/audience-brief.json`)
    const audienceSha = sha(audienceBytes)
    const snap = record.audience?.snapshot
    if (record.audience?.path !== `${ep}/audience-brief.json` || record.audience.sha256 !== audienceSha
      || record.audience.bytes !== audienceBytes.length || !snap || sha(regularBytes(root, snap.path)) !== audienceSha) throw Error('目前受眾簡報不是收據採用的那一版')
    const acceptance = record.acceptance ?? {}
    if (!HEX64.test(acceptance.subject ?? '') || digest({ inputs: acceptance.inputs, proposal: acceptance.proposal }) !== acceptance.subject) throw Error('採用 subject 無法由收據重算')
    if (acceptance.proposal?.['audience-brief.json']?.after !== audienceSha) throw Error('採用提案未包含這一版受眾簡報')
    const roles = (acceptance.reviews ?? []).map(review => review.role).sort()
    if (JSON.stringify(roles) !== JSON.stringify(['claude-final-review', 'codex-review'])) throw Error('缺 Codex 與 Claude 兩方審查')
    for (const review of acceptance.reviews) {
      const bytes = regularBytes(root, review.path)
      if (sha(bytes) !== review.sha256 || !acceptedReview(JSON.parse(bytes), acceptance.subject)) throw Error(`審查原文快照不符：${review.role}`)
    }
    const adopted = Date.parse(record.adopted_at)
    if (Number.isNaN(adopted) || !(adopted > Date.parse(promotion.promoted_at))) throw Error('採用時間無效或早於升格')
    if (record.previous_revision) {
      const prior = record.previous_revision
      if (!HEX64.test(prior.sha256 ?? '') || sha(regularBytes(root, prior.path)) !== prior.sha256) throw Error('上一份修訂收據不見或被改')
    }
    return { ok: true, adoptedAt: record.adopted_at, files: [pointerPath(ep), pointer.path] }
  } catch (error) {
    issues.push(error.message)
    return { ok: false, issues }
  }
}

// cardSourceSnapshot 綁目前採用的指標與收據；不把整個歷史目錄綁進來。
export function audienceBriefRevisionFiles(root, ep) {
  try {
    const pointer = readPointer(root, ep)
    return pointer ? [pointerPath(ep), pointer.path] : []
  } catch { return [pointerPath(ep)] }
}
