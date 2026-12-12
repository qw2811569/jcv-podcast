import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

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
    if (result && (result.action === 'no_channel' || result.action === 'send_failed' || result.action === 'config_invalid')) {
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

const ALERT_BODY_BUDGET = 3000
const MAX_PENDING_ENTRIES = 50
const RETRY_ACTIONS = new Set(['send_failed'])

export function composeRoundAlert({ runLabel, entries, unreadable = 0 }) {
  const safeLabel = sanitizeGapFilename(String(runLabel || 'unknown'), 40)
  const episodes = [...new Set(entries.map((entry) => sanitizeGapFilename(String(entry.episode || ''), 24)).filter(Boolean))]
  const title = `韭菜之聲｜${safeLabel} 本輪跳過異常項目${episodes.length ? `（${episodes.join('、')}）` : ''}`
  // 先放每個步驟的一行總結（同一來源同一單位），保證長明細不會把後面的步驟擠掉。
  const headlines = entries.map((entry, index) => {
    const label = sanitizeGapFilename(String(entry.path_label || 'step'), 60)
    const counted = Number.isFinite(entry.skipped) && Number.isFinite(entry.total)
      ? `跳過 ${entry.skipped} 項、共 ${entry.total} 項`
      : sanitizeGapFilename(String(entry.body), 160)
    return `${index + 1}. ${label}${entry.episode ? `（${sanitizeGapFilename(String(entry.episode), 24)}）` : ''}：${counted}`
  })
  if (unreadable) headlines.push(`另有 ${unreadable} 則摘要無法解讀，請看本輪 log`)
  let body = `本輪 ${safeLabel} 共 ${entries.length} 個步驟有跳過項目：\n${headlines.join('\n')}`
  const details = []
  let omitted = 0
  for (const [index, entry] of entries.entries()) {
    for (const label of Array.isArray(entry.items) ? entry.items : []) {
      const line = `${index + 1}. ${sanitizeGapFilename(String(label), 80)}`
      if (body.length + 6 + [...details, line].join('、').length > ALERT_BODY_BUDGET) { omitted += 1; continue }
      details.push(line)
    }
  }
  if (details.length) body += `\n項目：${details.join('、')}`
  if (omitted) body += `\n…另有 ${omitted} 項明細未列，請看本輪 log`
  return { title, body }
}

/**
 * M8：同一次排程執行只發一則通知。讀本輪 spool 與上次沒送成的 pending，合併成一則送出。
 * 送成功（或 sender 判定已送過）才清 pending；送失敗就把內容留進 pending 給下一次執行。
 * spool 一律刪除。沒有內容就不發。任何錯誤只寫 stderr，不擋排程。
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
  const carried = pendingPath ? readSpoolEntries(pendingPath) : { entries: [], unreadable: 0 }
  removeQuietly(spoolPath)
  const entries = [...carried.entries, ...current.entries].slice(-MAX_PENDING_ENTRIES)
  const unreadable = current.unreadable + carried.unreadable
  if (entries.length === 0 && unreadable === 0) return { ok: true, sent: 0 }
  const { title, body } = composeRoundAlert({ runLabel, entries, unreadable })
  const childEnv = { ...env }
  delete childEnv[ROUND_ALERT_SPOOL_ENV]
  const result = await sendAlert({ podcastDir, title, body, notify, env: childEnv, now })
  const retry = !result.ok || RETRY_ACTIONS.has(result.result?.action)
  if (pendingPath) {
    if (retry) {
      try {
        const temp = `${pendingPath}.${process.pid}.tmp`
        fs.writeFileSync(temp, entries.map((entry) => JSON.stringify(entry)).join('\n') + '\n', { mode: 0o600, flag: 'wx' })
        fs.renameSync(temp, pendingPath)
      } catch (error) {
        console.error(JSON.stringify({ status: 'OPS_ALERT_PENDING_WRITE_ERROR', error: error?.code ?? 'WRITE_ERROR' }))
      }
    } else {
      removeQuietly(pendingPath)
    }
  }
  return { ...result, sent: 1, steps: entries.length, retry_pending: Boolean(retry && pendingPath) }
}
