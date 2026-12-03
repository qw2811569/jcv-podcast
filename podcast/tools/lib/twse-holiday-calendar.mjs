// 指定年度的 TWSE 官方休市表原件。OpenAPI 每年 11 月換成隔年，同年剩下的日期要另找同年度原件：
// 先問官網年度端點，官網給不出那一年才用下面封存、SHA 釘住的同年度原件；都沒有就擋，不從別年外推。
import fs from 'node:fs'
import { createHash } from 'node:crypto'
import { parseResearchMainlineTradingCalendar, RESEARCH_MAINLINE_V3_CALENDAR_CONTRACT,
  TWSE_HOLIDAY_SCHEDULE_YEARS_SCHEMA, twseHolidayScheduleYearUrl } from './research-mainline-strategy.mjs'

const OPENAPI = RESEARCH_MAINLINE_V3_CALENDAR_CONTRACT.source
const MAX_BYTES = 256_000
const sha = bytes => createHash('sha256').update(bytes).digest('hex')

// 只收「換年前最後一版」：年度中途封存的表日後可能被官方修改，不能拿來當備援。
export const ARCHIVED_TWSE_HOLIDAY_SCHEDULES = Object.freeze({
  2026: Object.freeze({
    file: new URL('./twse-holiday-schedule/holidaySchedule-2026.json', import.meta.url),
    source: OPENAPI,
    sha256: '7644c1a8af784c09f54670fd7413f536b13eb76c54d658058e8873d1aee32117',
    bytes: 3774,
    acquired_at: '2026-11-12T08:10:04+08:00',
    acquired_by: '開發機 jcv-podcast-blocked-data-mirror.timer',
    receipt: '/home/chenkuichen/.local/state/jcv-podcast/blocked-data-mirror/inputs/holidaySchedule-2026-11-12.json',
    superseded_at: '2026-11-13T08:10:01+08:00',
    cross_check: '2026-11-25 官網年度端點 date=20260101 的 27 列與本原件逐列相同',
  }),
})

function assertSize(bytes) {
  if (!bytes.length || bytes.length > MAX_BYTES) throw Error(`TWSE calendar bytes out of bounds: ${bytes.length}`)
  return bytes
}

export function readArchivedHolidaySchedule(year, archive = ARCHIVED_TWSE_HOLIDAY_SCHEDULES) {
  const entry = archive[year]
  if (!entry) return null
  const bytes = fs.readFileSync(entry.file)
  if (bytes.length !== entry.bytes || sha(bytes) !== entry.sha256) throw Error(`封存的 ${year} 年 TWSE 休市表 SHA 不符`)
  const calendar = parseResearchMainlineTradingCalendar(bytes)
  if (calendar.year !== year) throw Error(`封存的 ${year} 年 TWSE 休市表其實是 ${calendar.year} 年`)
  return { year, source: entry.source, source_state: 'archived_original', bytes }
}

async function holidayScheduleForYear(year, { fetchOriginal, archive }) {
  const source = twseHolidayScheduleYearUrl(year)
  let bytes = null
  let reason
  try { bytes = assertSize(await fetchOriginal(source)) }
  catch (error) { reason = `官網年度端點取不到：${error.message}` }
  if (bytes) {
    // 讀得到卻看不懂要擋：那可能是官方改版，不能拿舊原件蓋過去。
    let actual = null
    try { actual = parseResearchMainlineTradingCalendar(bytes).year }
    catch (error) { if (error.code !== 'CALENDAR_YEAR_NOT_PUBLISHED') throw error }
    if (actual === year) return { year, source, source_state: 'official_year_fetch', bytes }
    reason = actual === null ? `官網年度端點 ${year} 年尚無資料` : `官網年度端點回的是 ${actual} 年`
  }
  const archived = readArchivedHolidaySchedule(year, archive)
  if (!archived) throw Error(`缺 ${year} 年官方休市表：${reason}；也沒有封存的同年度原件，不得外推`)
  return archived
}

// 單一年度原樣存；跨年才用一個檔包住兩份原文，由 parser 各自驗 SHA 與年度後合併。
export function combineHolidaySchedules(originals) {
  if (originals.length === 1) return originals[0].bytes
  return Buffer.from(`${JSON.stringify({ schema: TWSE_HOLIDAY_SCHEDULE_YEARS_SCHEMA,
    originals: originals.map(({ year, source, bytes }) => ({ year, source, sha256: sha(bytes), raw: bytes.toString('utf8') })) }, null, 1)}\n`)
}

// OpenAPI 取不到就整輪停，跟原本一樣：沒有它就無從證明官方已經換年，不啟用備援。
export async function collectHolidaySchedules({ years, fetchOriginal, archive = ARCHIVED_TWSE_HOLIDAY_SCHEDULES }) {
  const bytes = assertSize(await fetchOriginal(OPENAPI))
  const current = { year: parseResearchMainlineTradingCalendar(bytes).year, source: OPENAPI, source_state: 'official_fetch', bytes }
  const originals = []
  for (const year of years) {
    originals.push(year === current.year ? current : await holidayScheduleForYear(year, { fetchOriginal, archive }))
  }
  return { bytes: combineHolidaySchedules(originals),
    sources: originals.map(({ year, source, source_state, bytes: raw }) => ({ year, source, source_state, sha256: sha(raw) })) }
}
