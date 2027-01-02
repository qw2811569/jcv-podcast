// 錄音日與交易日分開。JP-59 以 TWSE 年表登記兩市場作業休市日，TPEx 獨立查驗狀態另列。
// 不用「當日 API 沒資料」推斷休市，避免把資料源故障當成零交易。
// TWSE: https://www.twse.com.tw/holidaySchedule/holidaySchedule?response=html
// TPEx: https://www.tpex.org.tw/storage/eb_data/11509/11503027221.html
// 2026-10-09 TPEx: https://www.tpex.org.tw/storage/eb_data/11411/114007545811-1.pdf
// 2026-10-23 TWSE（公告含櫃買市場全日休市）: https://www.twse.com.tw/staticFiles/news/news/tsecnews/8a8216d6a0fa351b01a1638507940202.pdf
// 兩年年度列（含僅結算交割日）均依 https://openapi.twse.com.tw/v1/holidaySchedule/holidaySchedule。
// 2026（含 12/25）：lib/twse-holiday-schedule/holidaySchedule-2026.json
// SHA256 7644c1a8af784c09f54670fd7413f536b13eb76c54d658058e8873d1aee32117
// 取得 2026-11-12T08:10:04+08:00，收據見 lib/twse-holiday-calendar.mjs
// ARCHIVED_TWSE_HOLIDAY_SCHEDULES[2026].receipt、acquired_at。
// 2027（含 1/1）：fixtures/twse-holiday-schedule/openapi-2027.json
// SHA256 df6e0f8fac14030c1cd2d7fd49ee915f9365d49b9d833c588d121567d49c0281
// lib/twse-holiday-calendar.test.mjs:16 註記 2026-11-25 12:14 CST，無獨立抓取 log／收據，取得時間不明。
// 另見 podcast/app-tools/twse-fetch/README-v1.0.2.md:7 的 2026-12-14 逐欄核對紀錄。
// 新增日期的 TPEx 年表原件、取得時間收據：查不到。不得當成兩份獨立證據。
// JP-59 補登的歷史年表列，只用於行情查詢，不回溯更動舊圖卡與 scan 的交易日。
import { createHash } from 'node:crypto'
import { addCalendarDays } from './calendar-date.mjs'
import { loadEmergencyClosures as readEmergencyClosures } from './emergency-closures.mjs'

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/u

const ANNUAL_BACKFILLED_CLOSURES = Object.freeze({
  '2026-01-01': Object.freeze({ last_complete_session: '2025-12-31', reason: '中華民國開國紀念日' }),
  '2026-02-12': Object.freeze({ last_complete_session: '2026-02-11', reason: '市場無交易，僅辦理結算交割作業' }),
  '2026-02-13': Object.freeze({ last_complete_session: '2026-02-11', reason: '市場無交易，僅辦理結算交割作業' }),
  '2026-02-16': Object.freeze({ last_complete_session: '2026-02-11', reason: '農曆除夕及春節' }),
  '2026-02-17': Object.freeze({ last_complete_session: '2026-02-11', reason: '農曆除夕及春節' }),
  '2026-02-18': Object.freeze({ last_complete_session: '2026-02-11', reason: '農曆除夕及春節' }),
  '2026-02-19': Object.freeze({ last_complete_session: '2026-02-11', reason: '農曆除夕及春節' }),
  '2026-02-20': Object.freeze({ last_complete_session: '2026-02-11', reason: '農曆除夕及春節' }),
  '2026-02-27': Object.freeze({ last_complete_session: '2026-02-26', reason: '和平紀念日' }),
  '2026-04-03': Object.freeze({ last_complete_session: '2026-04-02', reason: '兒童節及民族掃墓節' }),
  '2026-04-06': Object.freeze({ last_complete_session: '2026-04-02', reason: '兒童節及民族掃墓節' }),
  '2026-05-01': Object.freeze({ last_complete_session: '2026-04-30', reason: '勞動節' }),
  '2026-06-19': Object.freeze({ last_complete_session: '2026-06-18', reason: '端午節' }),
  '2026-10-26': Object.freeze({ last_complete_session: '2026-10-22', reason: '臺灣光復暨金門古寧頭大捷紀念日' }),
})

const ANNUAL_CLOSED_AIR_DATES = Object.freeze({
  ...ANNUAL_BACKFILLED_CLOSURES,
  '2026-09-25': Object.freeze({ last_complete_session: '2026-09-24', reason: '中秋節' }),
  '2026-09-28': Object.freeze({ last_complete_session: '2026-09-24', reason: '教師節' }),
  '2026-10-09': Object.freeze({ last_complete_session: '2026-10-08', reason: '國慶日補假' }),
  '2026-12-25': Object.freeze({ last_complete_session: '2026-12-24', reason: '行憲紀念日' }),
  '2027-01-01': Object.freeze({ last_complete_session: '2026-12-31', reason: '中華民國開國紀念日' }),
  '2027-02-02': Object.freeze({ last_complete_session: '2027-02-01', reason: '市場無交易，僅辦理結算交割作業' }),
  '2027-02-03': Object.freeze({ last_complete_session: '2027-02-01', reason: '市場無交易，僅辦理結算交割作業' }),
  '2027-02-04': Object.freeze({ last_complete_session: '2027-02-01', reason: '農曆除夕及春節' }),
  '2027-02-05': Object.freeze({ last_complete_session: '2027-02-01', reason: '農曆除夕及春節' }),
  '2027-02-08': Object.freeze({ last_complete_session: '2027-02-01', reason: '農曆除夕及春節' }),
  '2027-02-09': Object.freeze({ last_complete_session: '2027-02-01', reason: '農曆除夕及春節' }),
  '2027-02-10': Object.freeze({ last_complete_session: '2027-02-01', reason: '農曆除夕及春節' }),
  '2027-03-01': Object.freeze({ last_complete_session: '2027-02-26', reason: '和平紀念日' }),
  '2027-04-05': Object.freeze({ last_complete_session: '2027-04-02', reason: '兒童節及民族掃墓節' }),
  '2027-04-06': Object.freeze({ last_complete_session: '2027-04-02', reason: '兒童節及民族掃墓節' }),
  '2027-04-30': Object.freeze({ last_complete_session: '2027-04-29', reason: '勞動節' }),
  '2027-06-09': Object.freeze({ last_complete_session: '2027-06-08', reason: '端午節' }),
  '2027-09-15': Object.freeze({ last_complete_session: '2027-09-14', reason: '中秋節' }),
  '2027-09-28': Object.freeze({ last_complete_session: '2027-09-27', reason: '教師節' }),
  '2027-10-11': Object.freeze({ last_complete_session: '2027-10-08', reason: '國慶日' }),
  '2027-10-25': Object.freeze({ last_complete_session: '2027-10-22', reason: '臺灣光復暨金門古寧頭大捷紀念日' }),
  '2027-12-24': Object.freeze({ last_complete_session: '2027-12-23', reason: '行憲紀念日' }),
  '2027-12-31': Object.freeze({ last_complete_session: '2027-12-30', reason: '元旦補假' }),
})

// 已發行快照引用版本名。新增版本時保留舊版本與對應表，禁止就地改表。
export const WINDOW_CALENDAR_VERSION = 'market-closure-v3'
const calendarHashes = {
  'market-closure-v2': 'a1fc8c3f968e154a416da886ce56c0879bab068b51cdcf8b31f6cc3d4cfc1baf',
  'market-closure-v3': '3450e0eeb7b0d65c2df0b98b80d57c138279afa89f57b50ce1e607a3f9905b44',
}
const digest = createHash('sha256')
  .update(JSON.stringify([ANNUAL_CLOSED_AIR_DATES, Object.keys(ANNUAL_BACKFILLED_CLOSURES)])).digest('hex')
if (digest !== calendarHashes[WINDOW_CALENDAR_VERSION]) throw Error('WINDOW_CALENDAR_VERSION_MISMATCH')

// 10/23 既有對外審閱欄位保留與 d8fb32d3 一致；emergency-closures.json 原件維持不改。
const LEGACY_EMERGENCY_AUDIT_FIELDS = Object.freeze({
  '2026-10-23': Object.freeze({
    acquired_at: '2026-10-30T20:28:26+08:00',
    reviewed_by: 'Claude',
    review_receipt: '/home/chenkuichen/app/test/.tmp/session-coordination.md:3893',
  }),
})

function loadEmergencyClosures() {
  const { closures } = readEmergencyClosures()
  /** @type {Record<string, any>} */
  const all = {}
  /** @type {Record<string, any>} */
  const backfilled = {}
  for (const [date, entry] of Object.entries(closures)) {
    const legacy = Object.hasOwn(LEGACY_EMERGENCY_AUDIT_FIELDS, date) ? LEGACY_EMERGENCY_AUDIT_FIELDS[date] : null
    const record = Object.freeze(legacy
      ? {
          last_complete_session: entry.last_complete_session,
          reason: entry.reason,
          ...(entry.announcement_url !== undefined ? { announcement_url: entry.announcement_url } : {}),
          ...legacy,
        }
      : {
          last_complete_session: entry.last_complete_session,
          reason: entry.reason,
          ...(entry.announcement_url !== undefined ? { announcement_url: entry.announcement_url } : {}),
          evidence: entry.evidence,
        })
    all[date] = record
    if (entry.market_data_only === true) backfilled[date] = record
  }
  return { all: Object.freeze(all), backfilled: Object.freeze(backfilled) }
}

const EMERGENCY_CLOSURES = loadEmergencyClosures()

// market-closure-v2 固定為當時已知表（年度表＋10/23 當時內容），完全不讀現行 emergency-closures.json。
const V2_HISTORICAL_1023 = Object.freeze({
  last_complete_session: '2026-10-22',
  reason: '薔琵颱風',
  announcement_url: 'https://www.twse.com.tw/staticFiles/news/news/tsecnews/8a8216d6a0fa351b01a1638507940202.pdf',
  acquired_at: '2026-10-30T20:28:26+08:00',
  reviewed_by: 'Claude',
  review_receipt: '/home/chenkuichen/app/test/.tmp/session-coordination.md:3893',
})

const V2_CLOSED_AIR_DATES = Object.freeze({
  ...ANNUAL_BACKFILLED_CLOSURES,
  '2026-09-25': ANNUAL_CLOSED_AIR_DATES['2026-09-25'],
  '2026-09-28': ANNUAL_CLOSED_AIR_DATES['2026-09-28'],
  '2026-10-09': ANNUAL_CLOSED_AIR_DATES['2026-10-09'],
  '2026-10-23': V2_HISTORICAL_1023,
  ...Object.fromEntries(Object.entries(ANNUAL_CLOSED_AIR_DATES).filter(([day]) => day > '2026-10-23' && !Object.hasOwn(ANNUAL_BACKFILLED_CLOSURES, day))),
})
const v2Digest = createHash('sha256')
  .update(JSON.stringify([V2_CLOSED_AIR_DATES, Object.keys(ANNUAL_BACKFILLED_CLOSURES)])).digest('hex')
if (v2Digest !== calendarHashes['market-closure-v2']) throw Error('WINDOW_CALENDAR_VERSION_MISMATCH')

const BACKFILLED_CLOSURES = Object.freeze({
  ...ANNUAL_BACKFILLED_CLOSURES,
  ...EMERGENCY_CLOSURES.backfilled,
})

const CLOSED_AIR_DATES = Object.freeze({
  ...ANNUAL_CLOSED_AIR_DATES,
  ...EMERGENCY_CLOSURES.all,
})

const MAX_COVERED_YEAR = Math.max(...Object.keys(ANNUAL_CLOSED_AIR_DATES).map((day) => Number(day.slice(0, 4))))

function checkCoveredYear(day) {
  if (typeof day === 'string' && ISO_DATE_RE.test(day)) {
    const year = Number(day.slice(0, 4))
    if (year > MAX_COVERED_YEAR) {
      throw new Error(`MARKET_CLOSURE_YEAR_UNCOVERED: 雙市場休市表只涵蓋到 ${MAX_COVERED_YEAR} 年，缺少 ${year} 年（查詢 ${day}）；請先依官方公告補齊休市表`)
    }
  }
}

function rawClosureLookup(day) {
  checkCoveredYear(day)
  return CLOSED_AIR_DATES[day] ?? null
}

// 休市回推以這裡為準，含當天。要前一交易日的流程從前一天開始找。
/**
 * Resolve the last trading session on or before `iso`, walking back across
 * weekends and any consecutive closures reported by `closureFor`.
 * @param {string} iso
 * @param {(day: string) => ({ last_complete_session?: string } | null | undefined)} [closureFor]
 */
export function lastTradingSessionOnOrBefore(iso, closureFor = rawClosureLookup) {
  let cursor = iso
  const seen = new Set()
  while (true) {
    if (seen.has(cursor)) throw new Error(`MARKET_CLOSURE_CYCLE: ${cursor}`)
    seen.add(cursor)
    const closure = closureFor(cursor)
    if (closure) {
      cursor = closure.last_complete_session && closure.last_complete_session < cursor
        ? closure.last_complete_session
        : addCalendarDays(cursor, -1)
      continue
    }
    const dow = new Date(`${cursor}T00:00:00Z`).getUTCDay()
    if (dow !== 0 && dow !== 6) return cursor
    cursor = addCalendarDays(cursor, -1)
  }
}

function withResolvedLastSession(day, record, closureFor) {
  if (!record) return null
  const resolved = lastTradingSessionOnOrBefore(record.last_complete_session, closureFor)
  if (resolved === record.last_complete_session) return record
  return Object.freeze({ ...record, last_complete_session: resolved })
}

export function confirmedDualMarketClosure(airDate) {
  const record = rawClosureLookup(airDate)
  return withResolvedLastSession(airDate, record, rawClosureLookup)
}

export function cardWindowClosure(day) {
  return Object.hasOwn(BACKFILLED_CLOSURES, day) ? null : confirmedDualMarketClosure(day)
}

export function closureForWindowCalendarVersion(version) {
  if (version === WINDOW_CALENDAR_VERSION) return confirmedDualMarketClosure
  if (version === 'market-closure-v2') {
    const v2Lookup = (day) => {
      checkCoveredYear(day)
      return V2_CLOSED_AIR_DATES[day] ?? null
    }
    return (day) => withResolvedLastSession(day, v2Lookup(day), v2Lookup)
  }
  return null
}

export const CLOSED_AIR_DATE_RECHECK = '2026-09-25 上市與上櫃中秋節休市；行情截至 2026-09-24，不存在 2026-09-25 收盤或當日法人資料。'

export function requiredClosureRecheck(airDate) {
  const closure = confirmedDualMarketClosure(airDate)
  if (!closure) return null
  if (airDate === '2026-09-25') return CLOSED_AIR_DATE_RECHECK
  return `${airDate} 上市與上櫃${closure.reason}休市；行情截至 ${closure.last_complete_session}，不存在 ${airDate} 收盤或當日法人資料。`
}
