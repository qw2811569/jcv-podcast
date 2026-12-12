import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

export const TAIPEI_OFFSET = '+08:00'
export const ROUND_ALERT_SPOOL_ENV = 'JCV_ROUND_ALERT_SPOOL'

/**
 * Check whether an instant is at or after HH:MM Asia/Taipei on airDate.
 * Invalid dates or timestamps fail closed (false).
 */
export function isAtOrAfterTaipeiCutoff(now, airDate, hour = 17, minute = 30) {
  if (!/^\d{4}-\d{2}-\d{2}$/u.test(String(airDate ?? ''))) return false
  const effectiveNow = now instanceof Date ? now : new Date(now ?? Date.now())
  const nowMs = effectiveNow.getTime()
  if (!Number.isFinite(nowMs)) return false
  const hh = String(hour).padStart(2, '0')
  const mm = String(minute).padStart(2, '0')
  const cutoffMs = Date.parse(`${airDate}T${hh}:${mm}:00${TAIPEI_OFFSET}`)
  if (!Number.isFinite(cutoffMs)) return false
  return nowMs >= cutoffMs
}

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
 * Read and parse UTF-8 JSON without BOM stripping (Batch 2 scope).
 */
export function tryReadJsonFile(filePath) {
  let rawBytes
  try {
    rawBytes = fs.readFileSync(filePath)
  } catch (error) {
    return { ok: false, code: error?.code ?? 'READ_ERROR', error }
  }
  try {
    return { ok: true, value: JSON.parse(rawBytes.toString('utf8')), rawBytes }
  } catch (error) {
    return { ok: false, code: 'JSON_PARSE_ERROR', error, rawBytes }
  }
}

/**
 * Format a consolidated round skip alert. Supports homogeneous categorized counts
 * (`categories: [{ label, skipped, total }]`) without mixing incomparable units,
 * plus optional `normalNotes` appended at the tail without incrementing failure counts.
 */
export function formatRoundSkipAlert({
  pathLabel,
  episode,
  skippedCount,
  totalCount,
  items = [],
  categories = null,
  normalNotes = [],
}) {
  const safePath = sanitizeGapFilename(String(pathLabel || 'unknown'), 60)
  const safeEpisode = sanitizeGapFilename(String(episode || 'unknown'), 24)
  const title = `韭菜之聲｜${safePath} 本輪跳過異常項目（${safeEpisode}）`
  const labels = items
    .slice(0, 10)
    .map((item) => {
      if (typeof item === 'string') return sanitizeGapFilename(item, 80)
      const name = sanitizeGapFilename(String(item?.item ?? item?.stock_id ?? item?.mops_filename ?? item?.path ?? item?.episode ?? 'item'), 60)
      const reason = sanitizeGapFilename(String(item?.reason ?? 'skipped'), 60)
      return `${name}(${reason})`
    })
  const extra = items.length > 10 ? ` …另有 ${items.length - 10} 項` : ''
  const detailText = labels.length ? ` 項目：${labels.join('、')}${extra}` : ''
  const cleanNotes = Array.isArray(normalNotes)
    ? [...new Set(normalNotes.map((n) => sanitizeGapFilename(String(n), 48)).filter(Boolean))]
    : []
  const noteSuffix = cleanNotes.length
    ? `（另記正常缺件：${cleanNotes.slice(0, 5).join('、')}${cleanNotes.length > 5 ? ` 等 ${cleanNotes.length} 項` : ''}）`
    : ''
  if (Array.isArray(categories)) {
    const active = categories
      .filter((c) => c && typeof c.label === 'string' && Number.isFinite(c.skipped) && c.skipped > 0)
      .map((c) => ({
        label: sanitizeGapFilename(c.label, 24),
        skipped: c.skipped,
        total: Math.max(c.skipped, Number.isFinite(c.total) ? c.total : c.skipped),
      }))
    const summary = active.map((c) => `${c.label} ${c.skipped}／${c.total}`).join('、')
    const body = active.length === 1
      ? `本輪 ${safePath}（${safeEpisode}）${active[0].label}跳過 ${active[0].skipped} 項、共 ${active[0].total} 項（${summary}）。${detailText}${noteSuffix}`
      : `本輪 ${safePath}（${safeEpisode}）分類跳過：${summary}。${detailText}${noteSuffix}`
    return { title, body }
  }
  const body = `本輪 ${safePath}（${safeEpisode}）跳過 ${skippedCount} 項、共 ${totalCount} 項。${detailText}${noteSuffix}`
  return { title, body }
}

/**
 * Emit a consolidated ops alert for real failed/corrupt skipped items; alert failure
 * logs to stderr and never blocks callers. When `categories` is supplied, emits 0 alerts
 * if no category has skipped > 0.
 */
export async function emitRoundSkipAlert({
  podcastDir,
  pathLabel,
  episode,
  skippedCount,
  totalCount,
  items = [],
  categories = null,
  normalNotes = [],
  notify = null,
  env = process.env,
  now = new Date(),
}) {
  if (Array.isArray(categories)) {
    const hasFailure = categories.some((c) => Number.isFinite(c?.skipped) && c.skipped > 0)
    if (!hasFailure) return { ok: true, skipped: true }
  } else if (!Number.isFinite(skippedCount) || skippedCount <= 0) {
    return { ok: true, skipped: true }
  }
  const { title, body } = formatRoundSkipAlert({
    pathLabel,
    episode,
    skippedCount,
    totalCount: Math.max(skippedCount ?? 0, Number.isFinite(totalCount) ? totalCount : (skippedCount ?? 0)),
    items,
    categories,
    normalNotes,
  })
  const spool = notify ? null : env?.[ROUND_ALERT_SPOOL_ENV]
  if (spool) {
    // M8：排程入口（post-close-trigger.sh、run-drive-receive-tick.py）設了 spool 時，
    // 這一步只把內容記下，整次執行結束時由 flushRoundAlertSpool 合併成一則送出。
    try {
      fs.appendFileSync(spool, `${JSON.stringify({ path_label: String(pathLabel ?? ''), episode: String(episode ?? ''), title, body })}\n`, { mode: 0o600 })
      return { ok: true, spooled: true, title, body }
    } catch (error) {
      console.error(JSON.stringify({ status: 'OPS_ALERT_SPOOL_ERROR', error: error?.code ?? error?.message ?? 'SPOOL_WRITE_FAILED' }))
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

/**
 * M8：同一次排程執行只發一則通知。讀 spool 內各步驟記下的跳過摘要，合併成一則送出，
 * 送完（或送失敗）都刪掉 spool。spool 不存在或是空的就不發。任何錯誤只寫 stderr，不擋排程。
 */
export async function flushRoundAlertSpool({
  spoolPath,
  runLabel,
  podcastDir,
  notify = null,
  env = process.env,
  now = new Date(),
}) {
  let raw = ''
  try {
    raw = fs.readFileSync(spoolPath, 'utf8')
  } catch (error) {
    if (error?.code === 'ENOENT') return { ok: true, sent: 0 }
    console.error(JSON.stringify({ status: 'OPS_ALERT_SPOOL_READ_ERROR', error: error?.code ?? 'READ_ERROR' }))
    return { ok: false, sent: 0 }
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
  try {
    fs.rmSync(spoolPath, { force: true })
  } catch (error) {
    console.error(JSON.stringify({ status: 'OPS_ALERT_SPOOL_CLEANUP_ERROR', error: error?.code ?? 'RM_ERROR' }))
  }
  if (entries.length === 0 && unreadable === 0) return { ok: true, sent: 0 }
  const safeLabel = sanitizeGapFilename(String(runLabel || 'unknown'), 40)
  const episodes = [...new Set(entries.map((entry) => sanitizeGapFilename(String(entry.episode || ''), 24)).filter(Boolean))]
  const title = `韭菜之聲｜${safeLabel} 本輪跳過異常項目${episodes.length ? `（${episodes.join('、')}）` : ''}`
  const lines = entries.map((entry, index) => `${index + 1}. ${entry.body}`)
  if (unreadable) lines.push(`另有 ${unreadable} 則摘要無法解讀，請看本輪 log`)
  const body = `本輪 ${safeLabel} 共 ${entries.length} 個步驟有跳過項目：\n${lines.join('\n')}`
  const childEnv = { ...env }
  delete childEnv[ROUND_ALERT_SPOOL_ENV]
  const sent = await sendAlert({ podcastDir, title, body, notify, env: childEnv, now })
  return { ...sent, sent: 1, steps: entries.length }
}
