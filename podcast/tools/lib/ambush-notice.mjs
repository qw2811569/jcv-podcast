// Single dispatcher & single per-episode ledger for ambush-picks notifications
// across receive-time (13:37), 18:30/20:10 verify, 21:10 issue, and post-publish slots.
//
// Rules (t11 Round 2 settlement):
// 1. One issue = code + normalized field (without pool/pick index merging). Distinct field count is counted separately.
// 2. One ledger per episode: data/production-notify/ambush-notice/<ep>.json
//    tracking sent_issues, suppressed_issues, unissued_notified, after_publish_notified, tool_error_notified per round.
// 3. Only real delivery (isOpsAlertDelivered from send-ops-alert.mjs) counts as notified.
//    disabled, no_channel, config_invalid, claimed_elsewhere, send_failed do NOT record.
// 4. Send content = current issues minus already recorded (sent or suppressed). If nothing left and no unissued reminder due, stay quiet.
// 5. Issues omitted due to message length truncation MUST NOT be recorded as sent.
// 6. Tool errors (bad JSON, timeout, missing tool, etc.) are tracked separately from format issues and unissued reminders;
//    when published, tool-error alerts also state published/no-replace and unissued ledger notice.
// 7. Empty receipt / round filtering happens upstream in tick/loader; this module tracks per non-empty round.
// 8. After publish, at most ONE format/after-publish alert per round. Later-arriving review issues are suppressed
//    AND recorded in suppressed_issues so 18:30/20:10 stay quiet too. Unissued reminders are NOT suppressed by rule 8
//    and never repeat already-notified/suppressed format issues.
import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { isOpsAlertDelivered, sendOpsAlert } from '../send-ops-alert.mjs'

export const AMBUSH_NOTICE_SCHEMA = 'ambush-notice/v1'
export const AMBUSH_NOTICE_DIR_REL = 'data/production-notify/ambush-notice'
export const ALERT_BODY_MAX_CHARS = 3400
export const UNISSUED_LEDGER_MARKER = '正式帳本尚無本集偷偷埋伏發行紀錄'
export const UNISSUED_AFTER_PUBLISH_LINE = `這集已上架，${UNISSUED_LEDGER_MARKER}，請確認核對與入帳結果。`
export const PUBLISHED_NO_REPLACE_LINE = '這集已上架，不會換掉已播出內容（候選稿未交付）。'
export const REVIEW_MISSING_LINE = '審查稿還沒到，格式還沒查。'
const LEDGER_BROKEN_MARKER = '正式帳本狀態異常'
const SELF_EXPLAINING_CODES = new Set(['COUNT', 'POOL', 'IDENTITY', 'PRICE', 'CATALYST', 'CONSISTENCY', 'FORMAT'])
const FORMAT_ONLY_ALERT_CODES = new Set(['FORMAT', 'COUNT', 'POOL'])

function taipeiMinuteOfDay(now) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Taipei', hour: '2-digit', minute: '2-digit', hour12: false,
  }).formatToParts(now)
  const h = Number(parts.find(p => p.type === 'hour')?.value ?? '0')
  const m = Number(parts.find(p => p.type === 'minute')?.value ?? '0')
  return (h === 24 ? 0 : h) * 60 + m
}

function assertEpisode(episode) {
  if (!/^ep[1-9]\d*$/u.test(episode ?? '')) {
    throw new Error(`INVALID_EPISODE`)
  }
  return episode
}

function assertSafeContained(root, rel) {
  const resolved = path.resolve(root, rel)
  const realRoot = fs.realpathSync(root)
  if (resolved !== realRoot && !resolved.startsWith(`${realRoot}${path.sep}`)) {
    throw new Error('PATH_ESCAPE')
  }
  for (let p = resolved; ; p = path.dirname(p)) {
    const st = fs.lstatSync(p, { throwIfNoEntry: false })
    if (st?.isSymbolicLink()) throw new Error('SYMLINK_PATH')
    if (p === realRoot || p === path.dirname(p)) break
  }
  return resolved
}

function atomicWriteJson(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true, mode: 0o700 })
  const tmp = `${filePath}.${process.pid}.${randomUUID()}.tmp`
  fs.writeFileSync(tmp, `${JSON.stringify(value, null, 2)}\n`, { flag: 'wx', mode: 0o600 })
  fs.renameSync(tmp, filePath)
}

export function normalizeAmbushError(err) {
  const code = String(err?.code ?? 'FORMAT')
  const field = String(err?.field ?? '未知欄位')
  const got = String(err?.got ?? err?.written ?? '—')
  const expected = String(err?.expected ?? err?.official ?? '—')
  return {
    code,
    field,
    got,
    expected,
    written: got,
    official: expected,
    message: err?.message ?? `${code}｜${field}：寫了「${got}」，應該「${expected}」`,
  }
}

export function normalizeAmbushFieldKey(field) {
  let key = String(field ?? '').trim()
  key = key.replace(/^偷偷埋伏\./u, '')
  key = key.replace(/^入選\s+(\d+)\./u, '入選$1.')
  return key
}

/** Rule #1: one issue = error code + normalized field. */
export function ambushIssueKey(err) {
  const code = String(err?.code ?? 'FORMAT')
  return `${code}::${normalizeAmbushFieldKey(err?.field)}`
}

export function countDistinctAmbushFields(issues) {
  return new Set((Array.isArray(issues) ? issues : []).map(e => normalizeAmbushFieldKey(e.field))).size
}

function ambushIssuePriority(err) {
  const got = String(err?.got ?? err?.written ?? '')
  if (/^(?:缺欄|缺段|沒有表格)/u.test(got)) return 3
  if (/^重複/u.test(got)) return 2
  if (got === '空白') return 1
  return 2
}

/**
 * Deduplicate by (code + normalized field) so two different error codes on the same field
 * (e.g. FORMAT and CONSISTENCY on 入選1.名稱) remain two distinct issues.
 * `count` is the distinct field count for the title ("差 N 欄").
 */
export function classifyAmbushErrors(errors) {
  const list = Array.isArray(errors) ? errors.map(normalizeAmbushError) : []
  const zeroSec = list.find(e => e.code === 'FORMAT' && e.field === '## 偷偷埋伏' && /^找到\s*0\s*段/u.test(e.got))
  if (zeroSec) return { kind: 'missing_section', count: 1, issues: [zeroSec] }
  const dupSec = list.find(e => e.code === 'FORMAT' && e.field === '## 偷偷埋伏' && /^找到\s*[2-9]\d*\s*段/u.test(e.got))
  if (dupSec) return { kind: 'duplicate_section', count: 1, issues: [dupSec] }
  /** @type {Map<string, ReturnType<typeof normalizeAmbushError>>} */
  const deduped = new Map()
  for (const item of list) {
    const key = ambushIssueKey(item)
    const prev = deduped.get(key)
    if (!prev || ambushIssuePriority(item) > ambushIssuePriority(prev)) {
      deduped.set(key, item)
    }
  }
  const issues = [...deduped.values()]
  return { kind: issues.length ? 'field_issues' : 'ok', count: countDistinctAmbushFields(issues), issues }
}

export function isPureFormatClassification(classification) {
  if (!classification) return false
  if (classification.kind === 'missing_section' || classification.kind === 'duplicate_section') return true
  return classification.issues.length > 0 && classification.issues.every(item => FORMAT_ONLY_ALERT_CODES.has(item.code))
}

/**
 * Group repeated indexed errors (候選池[N].subField / 入選N.subField) with identical
 * (code, groupKind, subField, got, expected, extraCause) into one line while retaining
 * every underlying issue key represented by that line (for Rule #5 truncation tracking).
 */
export function formatGroupedAmbushIssueEntries(issues) {
  const list = Array.isArray(issues) ? issues.map(normalizeAmbushError) : []
  /** @type {Array<{ code: string, groupKind: string | null, subField: string | null, indices: number[], label: string, got: string, expected: string, extraCause: string, keys: string[] }>} */
  const groups = []
  /** @type {Map<string, number>} */
  const byGroupKey = new Map()
  for (const err of list) {
    const normField = normalizeAmbushFieldKey(err.field)
    const issueKey = ambushIssueKey(err)
    const extraCause = err.message && (!SELF_EXPLAINING_CODES.has(err.code) || err.got === '—')
      ? `｜原因：${err.message}`
      : ''
    let groupKind = null
    let idx = null
    let subField = null
    const poolMatch = /^候選池\[(\d+)\]\.(.+)$/u.exec(normField)
    const pickMatch = poolMatch ? null : /^入選(\d+)\.(.+)$/u.exec(normField)
    if (poolMatch) {
      groupKind = 'pool'
      idx = Number(poolMatch[1])
      subField = poolMatch[2]
    } else if (pickMatch) {
      groupKind = 'pick'
      idx = Number(pickMatch[1])
      subField = pickMatch[2]
    }
    if (groupKind && Number.isInteger(idx) && subField) {
      const gKey = JSON.stringify([err.code, groupKind, subField, err.got, err.expected, extraCause])
      const existingPos = byGroupKey.get(gKey)
      if (existingPos !== undefined) {
        const entry = groups[existingPos]
        if (!entry.indices.includes(idx)) entry.indices.push(idx)
        if (!entry.keys.includes(issueKey)) entry.keys.push(issueKey)
        continue
      }
      byGroupKey.set(gKey, groups.length)
      groups.push({
        code: err.code,
        groupKind,
        subField,
        indices: [idx],
        label: err.field,
        got: err.got,
        expected: err.expected,
        extraCause,
        keys: [issueKey],
      })
    } else {
      groups.push({
        code: err.code,
        groupKind: null,
        subField: null,
        indices: [],
        label: err.field,
        got: err.got,
        expected: err.expected,
        extraCause,
        keys: [issueKey],
      })
    }
  }
  return groups.map((item, i) => {
    let label = item.label
    if (item.groupKind && item.indices.length > 1) {
      const sorted = [...item.indices].sort((a, b) => a - b)
      const prefix = item.groupKind === 'pool'
        ? `候選池第 ${sorted.join('、')} 檔`
        : `入選第 ${sorted.join('、')} 檔`
      label = `${prefix}．${item.subField}`
    }
    return {
      text: `${i + 1}. [${item.code}] ${label}：寫了「${item.got}」，應該「${item.expected}」${item.extraCause}`,
      keys: item.keys,
    }
  })
}

export function formatGroupedAmbushIssues(issues) {
  return formatGroupedAmbushIssueEntries(issues).map(e => e.text)
}

/**
 * Join bounded alert body lines and return exact included/omitted issue keys (Rule #5).
 */
export function joinBoundedAlertBodyEntries(headLines, lineEntries, tailLines, maxChars = ALERT_BODY_MAX_CHARS) {
  const head = headLines.filter(Boolean)
  const tail = tailLines.filter(Boolean)
  const fixedLen = [...head, ...tail].join('\n').length
  /** @type {string[]} */
  const kept = []
  /** @type {string[]} */
  const includedKeys = []
  /** @type {string[]} */
  const omittedKeys = []
  let used = fixedLen
  let truncated = false
  for (let i = 0; i < lineEntries.length; i += 1) {
    const entry = lineEntries[i]
    const remaining = lineEntries.length - i - 1
    const suffixReserve = remaining > 0 ? 16 : 0
    if (truncated || (kept.length > 0 && used + entry.text.length + 1 + suffixReserve > maxChars)) {
      if (!truncated) {
        kept.push(`……另有 ${lineEntries.length - i} 項略`)
        truncated = true
      }
      omittedKeys.push(...entry.keys)
      continue
    }
    kept.push(entry.text)
    includedKeys.push(...entry.keys)
    used += entry.text.length + 1
  }
  return {
    body: [...head, ...kept, ...tail].join('\n'),
    includedKeys: [...new Set(includedKeys)],
    omittedKeys: [...new Set(omittedKeys)],
    truncated,
  }
}

export function formatAmbushFormatAlert({
  episode,
  revision = null,
  classification,
  afterDeadline = false,
  afterPublish = false,
  reviewMissing = false,
  unissuedAfterPublish = false,
  issuedAfterPublish = false,
  ledgerBroken = null,
  manualRerunCommand = null,
  maxChars = ALERT_BODY_MAX_CHARS,
}) {
  const ep = String(episode ?? '').toUpperCase() || '未知集數'
  const roundTag = revision != null ? ` r${revision}` : ''
  const deadlineLine = afterDeadline
    ? '已過 21:00，請補交並人工處理。'
    : '21:00 前補交新的一輪。'
  const kind = classification?.kind ?? 'ok'
  const issues = classification?.issues ?? []
  const count = classification?.count ?? countDistinctAmbushFields(issues)

  if (afterPublish) {
    const revLabel = revision != null ? `r${revision}` : '新一輪'
    const issueTag = reviewMissing
      ? ''
      : kind === 'missing_section'
        ? '（沒交「偷偷埋伏」這一段）'
        : kind === 'duplicate_section'
          ? '（偷偷埋伏段落重複）'
          : kind === 'field_issues'
            ? `（偷偷埋伏差 ${count} 欄）`
            : ''
    const title = `韭菜之聲｜${ep} 已上架後收到新一輪 ${revLabel}${issueTag}`
    const headLines = [
      `已收到 ${ep} ${revLabel} 原稿。`,
      PUBLISHED_NO_REPLACE_LINE,
    ]
    /** @type {Array<{ text: string, keys: string[] }>} */
    let entries = []
    if (reviewMissing) {
      entries = [{ text: REVIEW_MISSING_LINE, keys: [] }]
    } else if (kind === 'missing_section') {
      entries = [{ text: 'candidate-review.md 找不到「## 偷偷埋伏」。', keys: issues.map(ambushIssueKey) }]
    } else if (kind === 'duplicate_section') {
      entries = [{ text: `${issues[0]?.got ?? '找到多段'}「## 偷偷埋伏」，請只留 1 段。`, keys: issues.map(ambushIssueKey) }]
    } else if (kind === 'field_issues') {
      entries = formatGroupedAmbushIssueEntries(issues)
    }
    const tailLines = [
      ...(!reviewMissing && kind !== 'ok' ? [deadlineLine] : []),
      ...(unissuedAfterPublish ? [`${UNISSUED_LEDGER_MARKER}，請確認核對與入帳結果。`] : []),
      ...(ledgerBroken ? [`${LEDGER_BROKEN_MARKER}（${ledgerBroken}），請 t11 檢查。`] : []),
      ...(issuedAfterPublish ? ['正式帳本已入帳並鎖定不改帳，請人工確認是否需要更正。'] : []),
    ]
    const bounded = joinBoundedAlertBodyEntries(headLines, entries, tailLines, maxChars)
    return { title, ...bounded }
  }

  if (kind === 'missing_section') {
    const title = `韭菜之聲｜${ep}${roundTag} 沒交「偷偷埋伏」這一段`
    const tailLines = [
      '本週空手也要交這一段，寫明結果和空手原因。',
      deadlineLine,
      ...(unissuedAfterPublish ? [UNISSUED_AFTER_PUBLISH_LINE] : []),
      ...(ledgerBroken ? [`${LEDGER_BROKEN_MARKER}（${ledgerBroken}），請 t11 檢查。`] : []),
      ...(afterDeadline && manualRerunCommand ? [`${ep}｜人工重跑：${manualRerunCommand}`] : []),
    ]
    const bounded = joinBoundedAlertBodyEntries(
      [],
      [{ text: 'candidate-review.md 找不到「## 偷偷埋伏」。', keys: issues.map(ambushIssueKey) }],
      tailLines,
      maxChars,
    )
    return { title, ...bounded }
  }
  if (kind === 'duplicate_section') {
    const title = `韭菜之聲｜${ep}${roundTag} 偷偷埋伏有交，段落重複`
    const tailLines = [
      deadlineLine,
      ...(unissuedAfterPublish ? [UNISSUED_AFTER_PUBLISH_LINE] : []),
      ...(ledgerBroken ? [`${LEDGER_BROKEN_MARKER}（${ledgerBroken}），請 t11 檢查。`] : []),
      ...(afterDeadline && manualRerunCommand ? [`${ep}｜人工重跑：${manualRerunCommand}`] : []),
    ]
    const bounded = joinBoundedAlertBodyEntries(
      [],
      [{ text: `${issues[0]?.got ?? '找到多段'}「## 偷偷埋伏」，請只留 1 段。`, keys: issues.map(ambushIssueKey) }],
      tailLines,
      maxChars,
    )
    return { title, ...bounded }
  }
  const title = `韭菜之聲｜${ep}${roundTag} 偷偷埋伏有交，差 ${count} 欄`
  const entries = formatGroupedAmbushIssueEntries(issues)
  const tailLines = [
    '目前只查格式，選股內容尚未核對。',
    deadlineLine,
    ...(unissuedAfterPublish ? [UNISSUED_AFTER_PUBLISH_LINE] : []),
    ...(ledgerBroken ? [`${LEDGER_BROKEN_MARKER}（${ledgerBroken}），請 t11 檢查。`] : []),
    ...(afterDeadline && manualRerunCommand ? [`${ep}｜人工重跑：${manualRerunCommand}`] : []),
  ]
  const bounded = joinBoundedAlertBodyEntries([], entries, tailLines, maxChars)
  return { title, ...bounded }
}

export function buildToolErrorAlert({ episode, revision, afterPublish = false, isPublished = false, ledger = null }) {
  const ep = String(episode ?? '').toUpperCase() || '未知集數'
  const lines = ['稿件已收到，格式尚未檢查。請 t11 檢查核對工具。']
  if (afterPublish || isPublished) {
    lines.push(PUBLISHED_NO_REPLACE_LINE)
  }
  if (ledger?.status === 'NOT_ISSUED') {
    lines.push(`${UNISSUED_LEDGER_MARKER}，請確認核對與入帳結果。`)
  } else if (ledger && (ledger.status === 'LEDGER_INVALID' || ledger.status === 'RECOVERY_REQUIRED')) {
    lines.push(`${LEDGER_BROKEN_MARKER}（${ledger.status}），請 t11 檢查。`)
  }
  return {
    title: `韭菜之聲｜${ep} r${revision} 偷偷埋伏格式檢查失敗`,
    body: lines.join('\n'),
    includedKeys: [],
    omittedKeys: [],
    truncated: false,
  }
}

export function buildUnissuedAlert({ episode, revision, classification = null, ledger, maxChars = ALERT_BODY_MAX_CHARS }) {
  const ep = String(episode ?? '').toUpperCase() || '未知集數'
  if (ledger?.status === 'LEDGER_INVALID' || ledger?.status === 'RECOVERY_REQUIRED') {
    return {
      title: `韭菜之聲｜${ep} 正式帳本驗不過（程式端異常）`,
      body: `已收到 r${revision}，但${LEDGER_BROKEN_MARKER}（${ledger.status}），請 t11 檢查。`,
      includedKeys: [],
      omittedKeys: [],
      truncated: false,
    }
  }
  const kind = classification?.kind ?? 'ok'
  const issues = classification?.issues ?? []
  const count = classification?.count ?? countDistinctAmbushFields(issues)
  const headLines = [`已收到 r${revision}。${UNISSUED_LEDGER_MARKER}，請確認核對與入帳結果。`]
  /** @type {Array<{ text: string, keys: string[] }>} */
  let entries = []
  if (kind === 'missing_section') {
    entries = [{ text: '這輪 candidate-review.md 找不到「## 偷偷埋伏」。', keys: issues.map(ambushIssueKey) }]
  } else if (kind === 'duplicate_section') {
    entries = [{ text: `這輪 ${issues[0]?.got ?? '找到多段'}「## 偷偷埋伏」，請只留 1 段。`, keys: issues.map(ambushIssueKey) }]
  } else if (kind === 'field_issues' && issues.length > 0) {
    headLines.push(`這輪格式差 ${count} 欄：`)
    entries = formatGroupedAmbushIssueEntries(issues)
  }
  const bounded = joinBoundedAlertBodyEntries(headLines, entries, [], maxChars)
  return {
    title: `韭菜之聲｜${ep} 已上架，偷偷埋伏尚未入帳`,
    ...bounded,
  }
}

export function ambushNoticeLedgerPath(podcastDir, episode) {
  assertEpisode(episode)
  return assertSafeContained(podcastDir, `${AMBUSH_NOTICE_DIR_REL}/${episode}.json`)
}

function emptyRoundState() {
  return {
    sent_issues: [],
    suppressed_issues: [],
    unissued_notified: false,
    after_publish_notified: false,
    tool_error_notified: false,
    updated_at: null,
  }
}

export function readAmbushNoticeLedger(podcastDir, episode) {
  const safeEp = assertEpisode(episode)
  const filePath = ambushNoticeLedgerPath(podcastDir, safeEp)
  try {
    if (!fs.existsSync(filePath) || fs.lstatSync(filePath).isSymbolicLink()) {
      return { schema: AMBUSH_NOTICE_SCHEMA, episode: safeEp, rounds: {} }
    }
    const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'))
    if (raw?.schema !== AMBUSH_NOTICE_SCHEMA || raw?.episode !== safeEp || !raw?.rounds || typeof raw.rounds !== 'object') {
      return { schema: AMBUSH_NOTICE_SCHEMA, episode: safeEp, rounds: {} }
    }
    return raw
  } catch {
    return { schema: AMBUSH_NOTICE_SCHEMA, episode: safeEp, rounds: {} }
  }
}

function getRoundState(ledger, revision) {
  const rKey = `r${revision}`
  const existing = ledger.rounds?.[rKey]
  if (!existing || typeof existing !== 'object') return emptyRoundState()
  return {
    sent_issues: Array.isArray(existing.sent_issues) ? existing.sent_issues.filter(k => typeof k === 'string') : [],
    suppressed_issues: Array.isArray(existing.suppressed_issues) ? existing.suppressed_issues.filter(k => typeof k === 'string') : [],
    unissued_notified: existing.unissued_notified === true,
    after_publish_notified: existing.after_publish_notified === true,
    tool_error_notified: existing.tool_error_notified === true,
    updated_at: typeof existing.updated_at === 'string' ? existing.updated_at : null,
  }
}

function writeRoundState(podcastDir, episode, revision, nextRound, now) {
  const ledger = readAmbushNoticeLedger(podcastDir, episode)
  const rKey = `r${revision}`
  ledger.rounds[rKey] = {
    sent_issues: [...new Set(nextRound.sent_issues)].sort(),
    suppressed_issues: [...new Set(nextRound.suppressed_issues)].sort(),
    unissued_notified: Boolean(nextRound.unissued_notified),
    after_publish_notified: Boolean(nextRound.after_publish_notified),
    tool_error_notified: Boolean(nextRound.tool_error_notified),
    updated_at: now.toISOString(),
  }
  atomicWriteJson(ambushNoticeLedgerPath(podcastDir, episode), ledger)
}

function classificationFromIssues(originalCls, issues) {
  if (!issues.length) return { kind: 'ok', count: 0, issues: [] }
  if (originalCls?.kind === 'missing_section' && issues.some(e => e.code === 'FORMAT' && e.field === '## 偷偷埋伏' && /^找到\s*0\s*段/u.test(e.got))) {
    return { kind: 'missing_section', count: 1, issues }
  }
  if (originalCls?.kind === 'duplicate_section' && issues.some(e => e.code === 'FORMAT' && e.field === '## 偷偷埋伏' && /^找到\s*[2-9]\d*\s*段/u.test(e.got))) {
    return { kind: 'duplicate_section', count: 1, issues }
  }
  return { kind: 'field_issues', count: countDistinctAmbushFields(issues), issues }
}

function buildVerifyOrIssueAlert({
  episode,
  revision,
  classification,
  afterDeadline,
  unverified = [],
  dataSourceLabel = null,
  manualRerunCommand = null,
  maxChars = ALERT_BODY_MAX_CHARS,
}) {
  const ep = String(episode ?? '').toUpperCase() || '未知集數'
  const roundTag = revision != null ? ` r${revision}` : ''
  const entries = formatGroupedAmbushIssueEntries(classification.issues)
  const tailLines = []
  for (const item of unverified) {
    tailLines.push(`${ep}${roundTag}｜未核對項目｜${item}`)
  }
  if (afterDeadline && manualRerunCommand) {
    tailLines.push(`${ep}｜人工重跑：${manualRerunCommand}`)
  }
  if (dataSourceLabel) {
    tailLines.push(`${ep}${roundTag}｜核對用料：${dataSourceLabel}`)
  }
  const title = classification.kind === 'missing_section'
    ? `韭菜之聲｜${ep}${roundTag} 沒交「偷偷埋伏」這一段`
    : classification.kind === 'duplicate_section'
      ? `韭菜之聲｜${ep}${roundTag} 偷偷埋伏有交，段落重複`
      : classification.kind === 'field_issues'
        ? `韭菜之聲｜${ep}${roundTag} 偷偷埋伏有交，差 ${classification.count} 欄`
        : `韭菜之聲｜${ep} 偷偷埋伏未核對項目提醒`
  const bounded = joinBoundedAlertBodyEntries([], entries, tailLines, maxChars)
  return { title, ...bounded }
}

/**
 * Unified ambush notification dispatcher enforcing Rules 1–8.
 */
export async function emitAmbushNotice({
  podcastDir,
  episode,
  revision,
  slot = 'receive',
  now = new Date(),
  afterPublish = false,
  isPublished = false,
  reviewMissing = false,
  toolError = false,
  classification = null,
  rawErrors = null,
  ledger = null,
  unverified = [],
  dataSourceLabel = null,
  manualRerunCommand = null,
  maxChars = ALERT_BODY_MAX_CHARS,
  env = process.env,
  notify = sendOpsAlert,
  transport = null,
}) {
  assertEpisode(episode)
  if (!Number.isSafeInteger(revision) || revision < 0) throw new Error('INVALID_REVISION')
  const send = async alert => {
    try {
      const res = await notify({ podcastDir, title: alert.title, body: alert.body, env, now, transport, once: true })
      const action = typeof res?.action === 'string' ? res.action : 'send_failed'
      return { action, delivered: isOpsAlertDelivered(res) }
    } catch {
      return { action: 'send_failed', delivered: false }
    }
  }

  const ledgerDoc = readAmbushNoticeLedger(podcastDir, episode)
  const round = getRoundState(ledgerDoc, revision)
  const afterDeadline = taipeiMinuteOfDay(now) >= 21 * 60

  // Rule #6: tool errors are tracked separately from format issues & unissued reminders.
  if (toolError) {
    if (round.tool_error_notified) {
      return { action: 'already_notified', delivered: false, skipped: true, tool_error: true }
    }
    const alert = buildToolErrorAlert({ episode, revision, afterPublish, isPublished, ledger })
    const sent = await send(alert)
    if (sent.delivered) {
      round.tool_error_notified = true
      writeRoundState(podcastDir, episode, revision, round, now)
    }
    return { action: sent.action, delivered: sent.delivered, alert, tool_error: true }
  }

  const cls = classification ?? classifyAmbushErrors(rawErrors ?? [])
  const knownKeys = new Set([...round.sent_issues, ...round.suppressed_issues])
  const isIssueSlot = slot === 'issue'
  const pendingIssues = isIssueSlot
    ? cls.issues
    : cls.issues.filter(err => !knownKeys.has(ambushIssueKey(err)))
  const pendingCls = classificationFromIssues(cls, pendingIssues)
  const needsUnissued = Boolean(ledger && ledger.status !== 'ISSUED' && !round.unissued_notified)
  const unissuedNotIssued = ledger?.status === 'NOT_ISSUED' && !round.unissued_notified
  const ledgerBroken = ledger && (ledger.status === 'LEDGER_INVALID' || ledger.status === 'RECOVERY_REQUIRED') && !round.unissued_notified
    ? ledger.status
    : null

  // Rule #8: after publish, at most ONE format/after-publish alert per round.
  // Late-arriving review issues are recorded in suppressed_issues so 18:30/20:10 stay quiet too.
  // Unissued reminders remain independent and never repeat already-sent/suppressed issues.
  if (round.after_publish_notified && !isIssueSlot) {
    if (pendingIssues.length > 0) {
      round.suppressed_issues.push(...pendingIssues.map(ambushIssueKey))
      writeRoundState(podcastDir, episode, revision, round, now)
    }
    if (!needsUnissued) {
      return {
        action: 'suppressed_after_publish',
        delivered: false,
        suppressed_count: pendingIssues.length,
      }
    }
    const alert = buildUnissuedAlert({
      episode,
      revision,
      classification: { kind: 'ok', count: 0, issues: [] },
      ledger,
      maxChars,
    })
    const sent = await send(alert)
    if (sent.delivered) {
      round.unissued_notified = true
      writeRoundState(podcastDir, episode, revision, round, now)
    }
    return { action: sent.action, delivered: sent.delivered, alert, unissued_only: true }
  }

  // First alert for an after-publish round.
  if (afterPublish && !round.after_publish_notified) {
    const alert = formatAmbushFormatAlert({
      episode,
      revision,
      classification: pendingCls,
      afterDeadline,
      afterPublish: true,
      reviewMissing,
      unissuedAfterPublish: unissuedNotIssued,
      issuedAfterPublish: ledger?.status === 'ISSUED',
      ledgerBroken,
      maxChars,
    })
    const sent = await send(alert)
    if (sent.delivered) {
      round.after_publish_notified = true
      round.sent_issues.push(...alert.includedKeys)
      if (needsUnissued && (alert.body.includes(UNISSUED_LEDGER_MARKER) || alert.body.includes(LEDGER_BROKEN_MARKER))) {
        round.unissued_notified = true
      }
      writeRoundState(podcastDir, episode, revision, round, now)
    }
    return {
      action: sent.action,
      delivered: sent.delivered,
      alert,
      includedKeys: alert.includedKeys,
      omittedKeys: alert.omittedKeys,
    }
  }

  // Rule #4: nothing new to send and no unissued reminder due -> stay quiet.
  const hasUnverified = Array.isArray(unverified) && unverified.length > 0
  if (pendingIssues.length === 0 && !needsUnissued && !hasUnverified) {
    return { action: 'quiet', delivered: false }
  }

  // Only unissued reminder remains (all format issues already notified or suppressed).
  if (pendingIssues.length === 0 && needsUnissued && !hasUnverified) {
    const alert = buildUnissuedAlert({
      episode,
      revision,
      classification: { kind: 'ok', count: 0, issues: [] },
      ledger,
      maxChars,
    })
    const sent = await send(alert)
    if (sent.delivered) {
      round.unissued_notified = true
      writeRoundState(podcastDir, episode, revision, round, now)
    }
    return { action: sent.action, delivered: sent.delivered, alert, unissued_only: true }
  }

  // Format / verify / issue alert with remaining unseen issues (or full issues on 21:10 issue slot).
  const useFormatAlert = slot === 'receive' || (!isIssueSlot && !hasUnverified && isPureFormatClassification(pendingCls))
  const alert = useFormatAlert
    ? formatAmbushFormatAlert({
      episode,
      revision,
      classification: pendingCls,
      afterDeadline,
      afterPublish: false,
      unissuedAfterPublish: unissuedNotIssued,
      ledgerBroken,
      manualRerunCommand: afterDeadline ? manualRerunCommand : null,
      maxChars,
    })
    : buildVerifyOrIssueAlert({
      episode,
      revision,
      classification: pendingCls,
      afterDeadline,
      unverified: Array.isArray(unverified) ? unverified : [],
      dataSourceLabel,
      manualRerunCommand,
      maxChars,
    })
  const sent = await send(alert)
  if (sent.delivered) {
    // Rule #5: ONLY record keys that actually fit in the sent message (never omittedKeys).
    if (!isIssueSlot) {
      round.sent_issues.push(...alert.includedKeys)
    }
    if (needsUnissued && (alert.body.includes(UNISSUED_LEDGER_MARKER) || alert.body.includes(LEDGER_BROKEN_MARKER))) {
      round.unissued_notified = true
    }
    writeRoundState(podcastDir, episode, revision, round, now)
  }
  return {
    action: sent.action,
    delivered: sent.delivered,
    alert,
    includedKeys: alert.includedKeys,
    omittedKeys: alert.omittedKeys,
  }
}
