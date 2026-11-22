// 修訂差異重審的基準：必須是審查者真的退回、且退稿原文自己寫明被退版本的那一輪。
// 輪次紀錄的 record_sha256 只是自算指紋，換掉快照後可以重算；審查者照抄進原文的
// snapshot_sha256 才把退稿綁到那一版（Codex／Pi final4，2026-10-09）。
// delivery 選 diff 與圖卡 gate 重驗共用這一份判定，兩邊不會各說各話。
import crypto from 'node:crypto'

const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
const digest = value => sha(JSON.stringify(value))
const HEX64 = /^[a-f0-9]{64}$/u
const REVIEW_NAMES = ['claude-review', 'claude-initial', 'codex-review', 'claude-final']

export const roundSnapshotSha256 = snapshot => digest(snapshot)
export const reviewScopeSha256 = scope => digest(scope)

// Both fingerprints are copied by the reviewer: the snapshot ties a rejection to the version it
// read, the scope ties an acceptance to the full/diff reading it actually did.
export function reviewEchoInstruction(snapshot, scope) {
  return `機械回執 JSON（ACCEPT／REJECT 皆同）另填 "snapshot_sha256":"${roundSnapshotSha256(snapshot)}" 與 "review_scope_sha256":"${reviewScopeSha256(scope)}"，照抄不改；前者代表你審的是本輪 snapshot/ 這一版，後者代表你依本輪指定的全稿／差異範圍審查。`
}

// read(relative) returns the bytes of an archived original, or null when absent.
export function baselineWitnessIssue({ ep, entry, read }) {
  const { record_sha256: recordSha, ...rest } = entry ?? {}
  const dir = `data/delivery-jobs/${ep}/round-${entry?.round}`
  if (!entry || !Number.isInteger(entry.round) || !Number.isInteger(entry.attempt) || recordSha !== digest(rest) || entry.dir !== dir
    || entry.verdict !== 'REJECT' || !Array.isArray(entry.issues) || !entry.issues.length) return 'diff 審查的基準不是真的被退回那一輪'
  const snapshot = entry.snapshot
  if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot) || !Object.keys(snapshot).length
    || Object.entries(snapshot).some(([file, hash]) => !file.startsWith(`${dir}/snapshot/`) || !HEX64.test(hash ?? ''))) return 'diff 審查的基準快照紀錄不合法'
  const archived = entry.archived_reviews
  if (!archived || typeof archived !== 'object' || Array.isArray(archived) || !Object.keys(archived).length) return 'diff 審查的基準沒有對應的退稿審查原文（不是真的被退回那一輪）'
  // Every archived original must be one this round produced, byte for byte; only then pick the witness.
  const allowed = new Set(REVIEW_NAMES.map(name => `${dir}/reviews/${name}-${entry.attempt}.${name === 'claude-review' ? 'md' : 'json'}`))
  const originals = []
  for (const [relative, hash] of Object.entries(archived)) {
    const raw = allowed.has(relative) ? read(relative) : null
    if (!raw || !HEX64.test(hash ?? '') || sha(raw) !== hash) return `diff 審查的基準審查原文不符：${relative}`
    originals.push([relative, raw])
  }
  const expected = roundSnapshotSha256(snapshot)
  const witness = originals.some(([relative, raw]) => {
    if (!relative.endsWith('.json')) return false
    try {
      const review = JSON.parse(raw)
      return review.verdict === 'REJECT' && JSON.stringify(review.issues) === JSON.stringify(entry.issues) && review.snapshot_sha256 === expected
    } catch { return false }
  })
  return witness ? null : 'diff 審查的基準沒有寫明被退版本的退稿原文（缺版本錨定）'
}
