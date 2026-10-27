// Scheduling only. Semantic source validation and release authority belong to
// the existing card worker and its deterministic producer/checkers.
import { FRIDAY_PROCESS_TERMINAL_STATUSES } from './research-mainline-statuses.mjs'
export const FRIDAY_CARD_ROLES = Object.freeze(['friday_carousel', 'weekly_taiwan_watch', 'weekly_event_review'])
export const FRIDAY_RETRY_MS = 10 * 60_000
export const FRIDAY_REVIEW_POLICY = Object.freeze({
  schema_version: 'friday-card-review/v1', content_reviewers: Object.freeze(['claude', 'codex']),
  routine_content_rounds: 1, repair_requires_bound_finding: true,
  canonical_producer: 'prepare-friday-release', post_promotion_exact_attestation: false,
})
const done = new Set(['CARDS_VERIFIED', 'ALREADY_VERIFIED', 'RESEARCH_CARD_SCOPE_VERIFIED'])
const labels = { friday_carousel: '下週族群表態', weekly_taiwan_watch: '每週台股大小事', weekly_event_review: '大小事後來呢' }
const dateParts = date => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date)
export function fridayTimeLabel(date) {
  if (!(date instanceof Date) || !Number.isFinite(date.getTime())) throw Error('FRIDAY_TIME_INVALID')
  const weekday = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Taipei', weekday: 'short' }).format(date)
  const clock = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Taipei', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).format(date)
  return `${dateParts(date)}(${weekday}) ${clock} +0800`
}
export function fridayIso(date) {
  fridayTimeLabel(date)
  const clock = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Taipei', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).format(date)
  return `${dateParts(date)}T${clock}+08:00`
}
export function fridayCardsWindow({ airDate, now = new Date() }) {
  fridayTimeLabel(now)
  if (!/^\d{4}-\d{2}-\d{2}$/u.test(airDate ?? '')) throw Error('FRIDAY_DATE_INVALID')
  const day = new Date(`${airDate}T12:00:00+08:00`)
  if (!Number.isFinite(day.getTime()) || dateParts(day) !== airDate
    || new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Taipei', weekday: 'short' }).format(day) !== 'Fri') throw Error('FRIDAY_DATE_INVALID')
  const deadline = `${airDate}T22:00:00+08:00`, end = new Date(deadline)
  const status = airDate < '2026-10-23' ? 'NOT_APPLICABLE'
    : now < new Date(`${airDate}T15:30:00+08:00`) ? 'NOT_DUE' : now >= end ? 'DEADLINE_MISSED' : 'OPEN'
  return { status, canProduce: status === 'OPEN', deadline, deadline_label: fridayTimeLabel(end) }
}
export function fridayCardReviewInstructions(role) {
  if (!FRIDAY_CARD_ROLES.includes(role)) throw Error('FRIDAY_ROLE_INVALID')
  return `${labels[role]}：先產製並封存同版最終候選，Claude 與 Codex 各一輪獨立只讀審核；逐數字核對原件、公司、日期及觀點，每張 1080／240 都要實看。第三輪僅能修復前輪綁定當版 subject/source/nonce 的具名真缺陷，不得例行重審。canonical 由受控 deterministic producer 依原雙簽與機械等價證據升格，再通過原固定 gates，不例行追加升格後人工複審；ACCEPT 不取代來源驗證。既有付費 legacy 保持原協定與原額度，不能借新 namespace 重置。`
}
export function scopeView(role, value) {
  if (!FRIDAY_CARD_ROLES.includes(role)) throw Error('FRIDAY_ROLE_INVALID')
  const valid = value?.friday_scope_api === 'friday-card-scope/v1' && value.role === role
  const verified = valid && done.has(value.status) && value.formal === true && value.verified === true
  const missing = Array.isArray(value?.missing) ? value.missing.filter(x => typeof x === 'string') : []
  const child = valid && !verified ? value.active_child : null
  const pending = valid && !verified && !child ? value.pending_model_launch : null
  const task = child ?? pending
  const taskLabel = typeof task?.label === 'string' ? task.label : null
  const provider = taskLabel?.startsWith('claude-') ? 'Claude' : taskLabel?.startsWith('codex-') ? 'Codex' : null
  const taskOwner = pending ? `Code（核對${provider ? ` ${provider} ` : ''}啟動結果）`
    : task ? `${provider ?? 'Code'}；Code（圖卡看守）` : null

  return { role, label: labels[role], status: valid ? String(value.status ?? 'REVIEW_REQUIRED') : 'HOOK_REQUIRED',
    formal: verified, verified, missing: verified ? [] : missing.length ? missing : [valid ? '當版來源／視覺／雙審／升格驗收未全部完成' : '缺既有 worker 固定 scope API，不能由檔案存在或 ACCEPT 判定完成'],
    ...(verified && role === 'friday_carousel' && FRIDAY_PROCESS_TERMINAL_STATUSES.includes(value.process_settlement)
      ? { process_settlement: value.process_settlement } : {}),
    step: taskLabel ?? (typeof value?.step === 'string' ? value.step : valid ? 'card-worker' : 'scope-hook'),
    owner: taskOwner ?? (typeof value?.owner === 'string' && value.owner !== 'card-owner' ? value.owner : valid ? 'Code（圖卡主責）' : 'Code（工程主責）'),
    ...(value?.reason ? { reason: value.reason } : {}) }
}
