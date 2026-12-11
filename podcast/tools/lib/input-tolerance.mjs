import fs from 'node:fs'
import { sendOpsAlert } from '../send-ops-alert.mjs'

export const TAIPEI_OFFSET = '+08:00'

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
 * Format a consolidated round skip alert with explicit "跳過幾項、共幾項" counts.
 */
export function formatRoundSkipAlert({ pathLabel, episode, skippedCount, totalCount, items = [] }) {
  const safePath = sanitizeGapFilename(String(pathLabel || 'unknown'), 60)
  const safeEpisode = sanitizeGapFilename(String(episode || 'unknown'), 24)
  const title = `韭菜之聲｜${safePath} 本輪跳過部分項目（${safeEpisode}）`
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
  const body = `本輪 ${safePath}（${safeEpisode}）跳過 ${skippedCount} 項、共 ${totalCount} 項。${detailText}`
  return { title, body }
}

/**
 * Emit a consolidated ops alert for skipped items; alert failure never blocks callers.
 */
export async function emitRoundSkipAlert({
  podcastDir,
  pathLabel,
  episode,
  skippedCount,
  totalCount,
  items = [],
  notify = sendOpsAlert,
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
  try {
    const result = await notify({ podcastDir, title, body, env, now })
    return { ok: true, result, title, body }
  } catch (error) {
    return { ok: false, error: error?.message ?? 'OPS_ALERT_FAILED', title, body }
  }
}
