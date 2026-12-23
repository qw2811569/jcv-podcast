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

const BACKFILLED_CLOSURES = Object.freeze({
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

const CLOSED_AIR_DATES = Object.freeze({
  ...BACKFILLED_CLOSURES,
  '2026-09-25': Object.freeze({ last_complete_session: '2026-09-24', reason: '中秋節' }),
  '2026-09-28': Object.freeze({ last_complete_session: '2026-09-24', reason: '教師節' }),
  '2026-10-09': Object.freeze({ last_complete_session: '2026-10-08', reason: '國慶日補假' }),
  '2026-10-23': Object.freeze({
    last_complete_session: '2026-10-22', reason: '薔琵颱風',
    announcement_url: 'https://www.twse.com.tw/staticFiles/news/news/tsecnews/8a8216d6a0fa351b01a1638507940202.pdf',
    acquired_at: '2026-10-30T20:28:26+08:00',
    reviewed_by: 'Claude',
    review_receipt: '/home/chenkuichen/app/test/.tmp/session-coordination.md:3893',
  }),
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
export const WINDOW_CALENDAR_VERSION = 'market-closure-v2'
const calendarHashes = {
  'market-closure-v2': 'a1fc8c3f968e154a416da886ce56c0879bab068b51cdcf8b31f6cc3d4cfc1baf',
}
const digest = createHash('sha256')
  .update(JSON.stringify([CLOSED_AIR_DATES, Object.keys(BACKFILLED_CLOSURES)])).digest('hex')
if (digest !== calendarHashes[WINDOW_CALENDAR_VERSION]) throw Error('WINDOW_CALENDAR_VERSION_MISMATCH')

export function confirmedDualMarketClosure(airDate) {
  return CLOSED_AIR_DATES[airDate] ?? null
}

export function cardWindowClosure(day) {
  return Object.hasOwn(BACKFILLED_CLOSURES, day) ? null : confirmedDualMarketClosure(day)
}

// 圖卡開獎用的窗尾。有 window_calendar_version 的卡，凍結時已照休市表算好，原樣使用。
// 更早的卡，窗尾可能是後來才登記的休市日，改用最後完整交易日開獎。只換算日期，不改卡。
export function revealWindowEnd(card) {
  const end = card.window?.end
  if (Object.hasOwn(card, 'window_calendar_version')) return end
  return confirmedDualMarketClosure(end)?.last_complete_session ?? end
}

export const CLOSED_AIR_DATE_RECHECK = '2026-09-25 上市與上櫃中秋節休市；行情截至 2026-09-24，不存在 2026-09-25 收盤或當日法人資料。'

export function requiredClosureRecheck(airDate) {
  const closure = confirmedDualMarketClosure(airDate)
  if (!closure) return null
  if (airDate === '2026-09-25') return CLOSED_AIR_DATE_RECHECK
  return `${airDate} 上市與上櫃${closure.reason}休市；行情截至 ${closure.last_complete_session}，不存在 ${airDate} 收盤或當日法人資料。`
}
