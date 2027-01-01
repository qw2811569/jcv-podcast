import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { TELEGRAM_MAX_TEXT_LENGTH } from './telegram-transport.mjs'

export const ROUND_ALERT_SPOOL_ENV = 'JCV_ROUND_ALERT_SPOOL'

/**
 * Sanitize filenames, raw tokens, or labels before storing in gaps or alerts.
 */
export function sanitizeGapFilename(raw, maxCodePoints = 120) {
  if (typeof raw !== 'string') return raw === null ? '<non-string:null>' : `<non-string:${typeof raw}>`
  if (raw === '') return '<empty>'
  const escaped = raw
    .replaceAll('/', '%2F')
    .replaceAll('\\', '%5C')
    .replaceAll('..', '%2E%2E')
    .replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029\u202a-\u202e\u2066-\u2069]/gu, (ch) =>
      `<U+${ch.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}>`)
  const codePoints = [...escaped]
  return codePoints.length > maxCodePoints ? `${codePoints.slice(0, maxCodePoints).join('')}…` : escaped
}

/**
 * Format one step's skip summary: "跳過 X 項、共 Y 項" plus up to 10 item labels.
 */
export function formatRoundSkipAlert({ pathLabel, episode, skippedCount, totalCount, items = [] }) {
  const safePath = sanitizeGapFilename(String(pathLabel || 'unknown'), 60)
  const safeEpisode = sanitizeGapFilename(String(episode || 'unknown'), 24)
  const title = `韭菜之聲｜${safePath} 本輪跳過異常項目（${safeEpisode}）`
  const labels = items
    .slice(0, 10)
    .map((item) => {
      if (typeof item === 'string') return sanitizeGapFilename(item, 80)
      const name = sanitizeGapFilename(String(item?.item ?? item?.stock_id ?? item?.path ?? item?.episode ?? 'item'), 60)
      const reason = sanitizeGapFilename(String(item?.reason ?? 'skipped'), 60)
      return `${name}(${reason})`
    })
  const extra = items.length > 10 ? ` …另有 ${items.length - 10} 項` : ''
  const detailText = labels.length ? ` 項目：${labels.join('、')}${extra}` : ''
  const body = `本輪 ${safePath}（${safeEpisode}）跳過 ${skippedCount} 項、共 ${totalCount} 項。${detailText}`
  return { title, body }
}

/**
 * Emit one step's skip summary for real failed/corrupt skipped items. Inside a scheduled run
 * (spool env set) it is only spooled; otherwise it is sent. Alert failure logs to stderr and
 * never blocks callers.
 */
export async function emitRoundSkipAlert({
  podcastDir,
  pathLabel,
  episode,
  skippedCount,
  totalCount,
  items = [],
  notify = null,
  env = process.env,
  now = new Date(),
}) {
  if (!Number.isFinite(skippedCount) || skippedCount <= 0) return { ok: true, skipped: true }
  const { title, body } = formatRoundSkipAlert({
    pathLabel,
    episode,
    skippedCount,
    totalCount: Math.max(skippedCount, Number.isFinite(totalCount) ? totalCount : skippedCount),
    items,
  })
  const spool = notify ? null : env?.[ROUND_ALERT_SPOOL_ENV]
  if (spool) {
    // M8：排程入口（post-close-trigger.sh、run-drive-receive-tick.py）設了 spool 時，
    // 這一步只把摘要記下，整次執行結束時由 flushRoundAlertSpool 合併成一則送出。
    try {
      appendSpoolEntry(spool, {
        path_label: sanitizeGapFilename(String(pathLabel ?? ''), 60),
        episode: sanitizeGapFilename(String(episode ?? ''), 24),
        skipped: skippedCount,
        total: Math.max(skippedCount, Number.isFinite(totalCount) ? totalCount : skippedCount),
        items: spoolItemLabels(items),
        title,
        body,
      })
      return { ok: true, spooled: true, title, body }
    } catch (error) {
      console.error(JSON.stringify({ status: 'OPS_ALERT_SPOOL_ERROR', error: error?.code ?? 'SPOOL_WRITE_FAILED' }))
      return { ok: false, error: 'OPS_ALERT_SPOOL_ERROR', title, body }
    }
  }
  return sendAlert({ podcastDir, title, body, notify, env, now })
}

async function sendAlert({ podcastDir, title, body, notify, env, now }) {
  try {
    const alertUrl = pathToFileURL(path.resolve(import.meta.dirname, '..', 'send-ops-alert.mjs')).href
    const sender = notify ?? (await import(alertUrl)).sendOpsAlert
    const result = await sender({ podcastDir, title, body, env, now })
    if (result && ['no_channel', 'send_failed', 'config_invalid', 'claimed_elsewhere'].includes(result.action)) {
      console.error(JSON.stringify({ status: 'OPS_ALERT_UNSENT', notification: result }))
    }
    return { ok: true, result, title, body }
  } catch (error) {
    const msg = error?.message ?? 'OPS_ALERT_FAILED'
    console.error(JSON.stringify({ status: 'OPS_ALERT_ERROR', error: msg }))
    return { ok: false, error: msg, title, body }
  }
}

function spoolItemLabels(items) {
  return (Array.isArray(items) ? items : []).slice(0, 10).map((item) => {
    if (typeof item === 'string') return sanitizeGapFilename(item, 80)
    const name = sanitizeGapFilename(String(item?.item ?? item?.stock_id ?? item?.path ?? item?.episode ?? 'item'), 60)
    const reason = sanitizeGapFilename(String(item?.reason ?? 'skipped'), 60)
    return `${name}(${reason})`
  })
}

// 只寫一般檔案：O_NOFOLLOW 擋 symlink，O_NONBLOCK 讓 FIFO 立刻失敗而不是卡住排程。
const SPOOL_FLAGS = fs.constants.O_WRONLY | fs.constants.O_APPEND | fs.constants.O_CREAT
  | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK

export function appendSpoolEntry(spoolPath, entry) {
  const fd = fs.openSync(spoolPath, SPOOL_FLAGS, 0o600)
  try {
    if (!fs.fstatSync(fd).isFile()) throw Object.assign(new Error('SPOOL_NOT_REGULAR_FILE'), { code: 'SPOOL_NOT_REGULAR_FILE' })
    fs.writeSync(fd, `${JSON.stringify(entry)}\n`)
  } finally {
    fs.closeSync(fd)
  }
}

function readSpoolEntries(file) {
  let fd
  try {
    fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK)
  } catch (error) {
    if (error?.code === 'ENOENT') return { entries: [], unreadable: 0 }
    console.error(JSON.stringify({ status: 'OPS_ALERT_SPOOL_READ_ERROR', error: error?.code ?? 'READ_ERROR' }))
    return { entries: [], unreadable: 1 }
  }
  let raw = ''
  try {
    if (!fs.fstatSync(fd).isFile()) {
      console.error(JSON.stringify({ status: 'OPS_ALERT_SPOOL_READ_ERROR', error: 'SPOOL_NOT_REGULAR_FILE' }))
      return { entries: [], unreadable: 1 }
    }
    raw = fs.readFileSync(fd, 'utf8')
  } finally {
    fs.closeSync(fd)
  }
  const entries = []
  let unreadable = 0
  for (const line of raw.split('\n')) {
    if (!line.trim()) continue
    try {
      const entry = JSON.parse(line)
      if (typeof entry?.body === 'string' && entry.body) entries.push(entry)
      else unreadable += 1
    } catch {
      unreadable += 1
    }
  }
  return { entries, unreadable }
}

function removeQuietly(file) {
  try {
    const stat = fs.lstatSync(file, { throwIfNoEntry: false })
    if (stat && (stat.isFile() || stat.isSymbolicLink())) fs.rmSync(file, { force: true })
  } catch (error) {
    console.error(JSON.stringify({ status: 'OPS_ALERT_SPOOL_CLEANUP_ERROR', error: error?.code ?? 'RM_ERROR' }))
  }
}

// 盤後合併通知沿用 300 字餘量，標題、換行與內文一起計算。
const ALERT_TEXT_BUDGET = TELEGRAM_MAX_TEXT_LENGTH - 300
const MAX_PENDING_ENTRIES = 50
// 只有這幾種結果代表不必再送：已送出、一小時內送過同一則、或維運明確停用通知。
// claimed_elsewhere、no_channel、config_invalid、send_failed 都還沒送到人手上，要留著。
const SETTLED_ACTIONS = new Set(['notified', 'deduped', 'disabled'])

const sumSkipped = (entries) => entries.reduce((sum, entry) => sum + (Number.isFinite(entry.skipped) ? entry.skipped : 0), 0)

function headline(entry, prefix) {
  const label = sanitizeGapFilename(String(entry.path_label || 'step'), 60)
  const counted = Number.isFinite(entry.skipped) && Number.isFinite(entry.total)
    ? `跳過 ${entry.skipped} 項、共 ${entry.total} 項`
    : sanitizeGapFilename(String(entry.body), 160)
  return `${prefix}${label}${entry.episode ? `（${sanitizeGapFilename(String(entry.episode), 24)}）` : ''}：${counted}`
}

/**
 * entries 是本輪各步驟，carried 是先前沒送成的舊摘要。依序放：本輪每一步的總結行、舊摘要、明細；
 * 放不下的合計成一行，所以本輪的跳過數不會被截掉。
 */
export function composeRoundAlert({ runLabel, entries, carried = [], unreadable = 0 }) {
  const safeLabel = sanitizeGapFilename(String(runLabel || 'unknown'), 40)
  const episodes = [...new Set(entries.map((entry) => sanitizeGapFilename(String(entry.episode || ''), 24)).filter(Boolean))]
  const shown = episodes.length > 5 ? [...episodes.slice(0, 5), `等 ${episodes.length} 集／輪`] : episodes
  const title = `韭菜之聲｜${safeLabel} 本輪跳過異常項目${shown.length ? `（${shown.join('、')}）` : ''}`
  const budget = ALERT_TEXT_BUDGET - title.length - 1
  const lines = [entries.length ? `本輪 ${safeLabel} 共 ${entries.length} 個步驟有跳過項目：` : `本輪 ${safeLabel} 沒有新的跳過項目。`]
  const length = () => lines.join('\n').length
  // 每段都先留出「合計」那幾行的位置（reserve），放不下的步驟才併成合計。
  const addAll = (rows, prefix, reserve, rest) => {
    let index = 0
    for (; index < rows.length; index += 1) {
      const line = headline(rows[index], prefix(index))
      if (length() + 1 + line.length + reserve > budget) break
      lines.push(line)
    }
    if (index < rows.length) lines.push(rest(rows.slice(index)))
  }
  addAll(entries, (index) => `${index + 1}. `, 400, (left) => `…其餘 ${left.length} 個步驟合計跳過 ${sumSkipped(left)} 項`)
  if (unreadable) lines.push(`另有 ${unreadable} 則摘要無法解讀，請看本輪 log`)
  if (carried.length) {
    lines.push(`另有先前未送出的舊摘要 ${carried.length} 則（合計跳過 ${sumSkipped(carried)} 項）：`)
    addAll(carried, () => '・', 200, (left) => `…其餘 ${left.length} 則舊摘要未列`)
  }
  const details = []
  let omitted = 0
  for (const [index, entry] of entries.entries()) {
    for (const label of Array.isArray(entry.items) ? entry.items : []) {
      const line = `${index + 1}. ${sanitizeGapFilename(String(label), 80)}`
      if (length() + 60 + [...details, line].join('、').length > budget) { omitted += 1; continue }
      details.push(line)
    }
  }
  if (details.length) lines.push(`項目：${details.join('、')}`)
  if (omitted) lines.push(`…另有 ${omitted} 項明細未列，請看本輪 log`)
  return { title, body: lines.join('\n') }
}

function writePending(pendingPath, entries) {
  const temp = `${pendingPath}.${process.pid}.tmp`
  try {
    fs.writeFileSync(temp, entries.map((entry) => JSON.stringify(entry)).join('\n') + '\n', { mode: 0o600, flag: 'wx' })
    fs.renameSync(temp, pendingPath)
    return true
  } catch (error) {
    console.error(JSON.stringify({ status: 'OPS_ALERT_PENDING_WRITE_ERROR', error: error?.code ?? 'WRITE_ERROR' }))
    return false
  }
}

/**
 * M8：同一次排程執行只發一則通知。讀本輪 spool 與上次沒送成的 pending，合併成一則送出。
 * 先把內容存進 pending，再交給 sender：送到一半被中斷也不會遺失。只有 SETTLED_ACTIONS 才清 pending；
 * 其他結果都留給下一次執行。沒有內容就不發。任何錯誤只寫 stderr，不擋排程。
 */
export async function flushRoundAlertSpool({
  spoolPath,
  pendingPath = null,
  runLabel,
  podcastDir,
  notify = null,
  env = process.env,
  now = new Date(),
}) {
  const current = readSpoolEntries(spoolPath)
  const prior = pendingPath ? readSpoolEntries(pendingPath) : { entries: [], unreadable: 0 }
  // 中斷過的那一輪，同一行可能 spool、pending 各有一份；內容完全相同的只留一份。
  const seen = new Set()
  const unique = (rows) => rows.filter((entry) => {
    const key = JSON.stringify(entry)
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
  const entries = unique(current.entries).slice(-MAX_PENDING_ENTRIES)
  const room = MAX_PENDING_ENTRIES - entries.length
  const carried = room > 0 ? unique(prior.entries).slice(-room) : []
  const unreadable = current.unreadable + prior.unreadable
  if (entries.length === 0 && carried.length === 0 && unreadable === 0) {
    removeQuietly(spoolPath)
    return { ok: true, sent: 0 }
  }
  const kept = [...carried, ...entries]
  if (unreadable) kept.push({ path_label: `${runLabel} 無法解讀的摘要`, episode: '', items: [], body: `${unreadable} 則摘要無法解讀` })
  const saved = pendingPath ? writePending(pendingPath, kept) : false
  if (saved) removeQuietly(spoolPath)
  const { title, body } = composeRoundAlert({ runLabel, entries, carried, unreadable })
  const childEnv = { ...env }
  delete childEnv[ROUND_ALERT_SPOOL_ENV]
  const result = await sendAlert({ podcastDir, title, body, notify, env: childEnv, now })
  const settled = result.ok && SETTLED_ACTIONS.has(result.result?.action)
  if (settled) {
    removeQuietly(spoolPath)
    if (pendingPath) removeQuietly(pendingPath)
  }
  return { ...result, sent: settled ? 1 : 0, steps: kept.length, retry_pending: !settled }
}
