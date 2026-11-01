import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { isDeepStrictEqual } from 'node:util'
import { parseResearchMainlineTradingCalendar, isResearchMainlineTradingDay } from './research-mainline-strategy.mjs'

// One JS authority for accepted IG post URLs. Reject raw delimiters before parsing.
export const IG_POST_URL = /^https:\/\/www\.instagram\.com\/(?:jiucaivoice\/)?p\/([A-Za-z0-9_-]+)\/$/u
export const publicationDigest = value => createHash('sha256').update(`${JSON.stringify(value, null, 2)}\n`).digest('hex')
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
function requireThat(ok, message) { if (!ok) throw new Error(message) }
export function igShortcode(url) {
  requireThat(typeof url === 'string' && !/[?#;]/u.test(url), 'IG URL 不得含 params/query/fragment')
  const match = IG_POST_URL.exec(url)
  requireThat(match, '須為 @jiucaivoice Instagram /p/<shortcode>/ URL')
  return match[1]
}
export function verifyContentReceipt(podcastDir, snapshot, url, file) {
  const shortcode = igShortcode(url)
  requireThat(typeof file === 'string' && file && !file.startsWith('--'), '必須帶 --content-receipt <path>')
  const receiptFile = path.resolve(file)
  const bytes = fs.readFileSync(receiptFile)
  const receipt = JSON.parse(bytes)
  requireThat(receipt.shortcode === shortcode && receipt.canonical_url === `https://www.instagram.com/jiucaivoice/p/${shortcode}/`
    && igShortcode(receipt.canonical_url) === shortcode && receipt.owner?.username === 'jiucaivoice', '收據 og:url／JSON owner／shortcode 不符 @jiucaivoice')
  requireThat(receipt.episode_label === snapshot.episode && /^(?:codex|claude):.+$/u.test(receipt.visual_read_by ?? ''), '收據 EP 標籤或讀圖方式不符')
  requireThat(typeof receipt.method === 'string' && receipt.method.trim(), '收據缺 method')
  const canonicalCalls = calls => calls.map(({ code, name, quadrant }) => ({ code, name, quadrant })).sort((a, b) => a.code.localeCompare(b.code))
  requireThat(Array.isArray(receipt.calls) && isDeepStrictEqual(canonicalCalls(receipt.calls), canonicalCalls(snapshot.calls)), '收據名單 code/name/quadrant 與凍結 published-calls 不完全相等')
  function checkFile(ref) {
    requireThat(ref && typeof ref.path === 'string' && ref.path && Number.isInteger(ref.bytes) && ref.bytes > 0 && /^[a-f0-9]{64}$/u.test(ref.sha256 ?? ''), '收據圖檔／頁面 ref 非法')
    const absolute = path.resolve(path.dirname(receiptFile), ref.path)
    requireThat(!fs.lstatSync(absolute).isSymbolicLink() && fs.statSync(absolute).isFile(), '收據圖檔／頁面須為一般檔案')
    const data = fs.readFileSync(absolute)
    requireThat(data.length === ref.bytes && sha(data) === ref.sha256, '收據圖檔／頁面 bytes 或 SHA 不符')
    return absolute
  }
  requireThat(Array.isArray(receipt.slides) && receipt.slides.length > 0 && new Set(receipt.slides.map(s => s.path)).size === receipt.slides.length, '收據缺唯一投影片圖檔')
  receipt.slides.forEach(checkFile)
  const page = checkFile(receipt.public_page)
  // Reuse the Python og:url + embedded JSON owner/taken_at parser over archived public bytes.
  const result = spawnSync('python3', [path.join(podcastDir, 'tools/public-release-context.py'), '--verify-ig-url', url,
    '--frozen-at', snapshot.recorded_at, '--html-file', page], { encoding: 'utf8', timeout: 15_000, maxBuffer: 1024 * 1024 })
  requireThat(!result.error && result.status === 0, `收據公開頁核對失敗：${result.stderr || result.error?.message}`)
  const verified = JSON.parse(result.stdout)
  requireThat(verified.slide_count === receipt.slides.length, '收據投影片數與公開頁不同或公開頁缺數量')
  requireThat(typeof receipt.posted_at === 'string' && /(?:Z|[+-]\d{2}:\d{2})$/u.test(receipt.posted_at)
    && Date.parse(receipt.posted_at) === Date.parse(verified.published_at) && Date.parse(receipt.posted_at) <= Date.now(), '收據貼文時間與公開頁不符或在未來')
  requireThat(receipt.trading_calendar?.source === 'https://openapi.twse.com.tw/v1/holidaySchedule/holidaySchedule', '收據缺官方交易日曆 source')
  const calendar = parseResearchMainlineTradingCalendar(fs.readFileSync(checkFile(receipt.trading_calendar)))
  let first = snapshot.window.start
  while (!isResearchMainlineTradingDay(calendar, first)) {
    const day = new Date(`${first}T00:00:00Z`)
    day.setUTCDate(day.getUTCDate() + 1)
    first = day.toISOString().slice(0, 10)
    requireThat(first <= snapshot.window.end, '觀察窗無交易日')
  }
  return { receipt_sha256: sha(bytes), method: receipt.method, posted_at: verified.published_at,
    first_observation_session: first, calendar_sha256: calendar.sha256 }
}
