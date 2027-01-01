// 臨時停市共用讀取與驗證入口（與 Python 端共用同一份 emergency-closures.json）。
import fs from 'node:fs'
import { addCalendarDays } from './calendar-date.mjs'
import CLOSURES from './emergency-closures.json' with { type: 'json' }

export const EMERGENCY_CLOSURES_SCHEMA = 'jcv.podcast.emergency-closures.v1'

/**
 * @param {unknown} value
 * @returns {value is Record<string, any>}
 */
function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

/**
 * @param {unknown} value
 * @param {string} label
 * @returns {string}
 */
function assertNonEmptyString(value, label) {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error(`EMERGENCY_CLOSURE_ENTRY_INVALID: ${label} 必須是非空字串`)
  }
  return value
}

/**
 * 讀取並嚴格驗證 lib/emergency-closures.json。
 * market-closure.mjs 與 research-mainline-strategy.mjs 必須共用本入口，避免各自驗漏欄位。
 * 不給 fileUrl 就用隨程式一起載入的那份（匯入時不讀檔）；測試壞檔才給路徑。
 * @param {URL | string} [fileUrl]
 */
export function loadEmergencyClosures(fileUrl) {
  /** @type {unknown} */
  const doc = fileUrl === undefined ? CLOSURES : JSON.parse(fs.readFileSync(fileUrl, 'utf8'))
  if (!isPlainObject(doc) || doc.schema !== EMERGENCY_CLOSURES_SCHEMA || !isPlainObject(doc.closures)) {
    throw new Error('EMERGENCY_CLOSURES_SCHEMA_INVALID')
  }
  /** @type {Record<string, Readonly<{ last_complete_session: string, reason: string, announcement_url: string | null, evidence: string, market_data_only: boolean }>>} */
  const closures = {}
  for (const [date, entry] of Object.entries(doc.closures)) {
    addCalendarDays(date, 0)
    if (!isPlainObject(entry)) {
      throw new Error(`EMERGENCY_CLOSURE_ENTRY_INVALID: ${date} 必須是 object`)
    }
    const lastComplete = assertNonEmptyString(entry.last_complete_session, `${date}.last_complete_session`)
    addCalendarDays(lastComplete, 0)
    if (lastComplete >= date) {
      throw new Error(`EMERGENCY_CLOSURE_ENTRY_INVALID: ${date}.last_complete_session 必須早於 ${date}`)
    }
    const reason = assertNonEmptyString(entry.reason, `${date}.reason`)
    if (typeof entry.market_data_only !== 'boolean') {
      throw new Error(`EMERGENCY_CLOSURE_ENTRY_INVALID: ${date}.market_data_only 必須是 boolean`)
    }
    if (entry.announcement_url !== null && (typeof entry.announcement_url !== 'string' || !entry.announcement_url.trim())) {
      throw new Error(`EMERGENCY_CLOSURE_ENTRY_INVALID: ${date}.announcement_url 必須是 null 或非空字串`)
    }
    const evidence = assertNonEmptyString(entry.evidence, `${date}.evidence`)
    closures[date] = Object.freeze({
      last_complete_session: lastComplete,
      reason,
      announcement_url: entry.announcement_url,
      evidence,
      market_data_only: entry.market_data_only,
    })
  }
  return Object.freeze({
    schema: EMERGENCY_CLOSURES_SCHEMA,
    closures: Object.freeze(closures),
  })
}
