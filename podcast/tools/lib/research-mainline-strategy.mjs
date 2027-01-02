import { sha256 as researchMainlineSha256Bytes } from './sha256.mjs'
import fs from 'node:fs'
import { isDeepStrictEqual } from 'node:util'
import { addCalendarDays as sharedAddCalendarDays } from './calendar-date.mjs'
import { loadEmergencyClosures as readEmergencyClosures } from './emergency-closures.mjs'

export const RESEARCH_MAINLINE_STRATEGY_ID = 'research-mainline-shadow-v1'
export const RESEARCH_MAINLINE_POLICY_CONTRACT = 'research-mainline-shadow-policy-v1'
// v2 只改進場時點：選股週後第一個 TWSE 交易日開盤。進場日必須由 issuance 自己釘住的官方
// 休市表 bytes 推導，不能自填；v1 契約與已凍結 cohort 不變。
export const RESEARCH_MAINLINE_POLICY_CONTRACT_V2 = 'research-mainline-shadow-policy-v2'
export const RESEARCH_MAINLINE_POLICY_CONTRACT_V3 = 'research-mainline-shadow-policy-v3'
export const RESEARCH_MAINLINE_POLICY_CONTRACT_V4 = 'research-mainline-shadow-policy-v4'
export const RESEARCH_MAINLINE_ISSUANCE_CONTRACT = 'research-mainline-shadow-issuance-v1'
export const RESEARCH_MAINLINE_ISSUANCE_CONTRACT_V2 = 'research-mainline-shadow-issuance-v2'
export const RESEARCH_MAINLINE_ISSUANCE_CONTRACT_V3 = 'research-mainline-shadow-issuance-v3'
export const RESEARCH_MAINLINE_ISSUANCE_CONTRACT_V4 = 'research-mainline-shadow-issuance-v4'
export const RESEARCH_MAINLINE_AMENDMENT_AUTHORITY_CONTRACT = 'research-mainline-policy-amendment-authority-v1'
export const RESEARCH_MAINLINE_UNIVERSE_CONTRACT = 'research-mainline-candidate-universe-v1'
export const RESEARCH_MAINLINE_INDEX_CONTRACT = 'research-mainline-shadow-index-v1'
export const RESEARCH_MAINLINE_SETTLEMENT_CONTRACT = 'research-mainline-shadow-settlement-v1'
export const RESEARCH_MAINLINE_REVIEW_CONTRACT = 'research-mainline-shadow-review-v1'
export const RESEARCH_MAINLINE_SIGNOFF_CONTRACT = 'research-mainline-shadow-review-signoff-v1'
export const CANONICAL_RESEARCH_MAINLINE_POLICY = 'data/strategy-evaluation/research-mainline-shadow-policy-v1.json'
export const CANONICAL_RESEARCH_MAINLINE_INDEX = 'data/strategy-evaluation/research-mainline-shadow-index.json'
export const RESEARCH_MAINLINE_ISSUANCE_BASENAME = 'research-mainline-shadow-issuance.json'
export const RESEARCH_MAINLINE_POLICY_PATH_PATTERN = /^data\/strategy-evaluation\/research-mainline-shadow-policy-v[1-9]\d*\.json$/u
export const RESEARCH_MAINLINE_AMENDMENT_AUTHORITY_PATH_PATTERN = /^data\/strategy-evaluation\/research-mainline-shadow-v[1-9]\d*-amendment-authority-\d{4}-\d{2}-\d{2}\.json$/u
export const RESEARCH_MAINLINE_V2_CALENDAR_CONTRACT = Object.freeze({
  market: 'TWSE',
  evidence_role: 'CALENDAR',
  source: 'https://openapi.twse.com.tw/v1/holidaySchedule/holidaySchedule',
  entry_rule: 'FIRST_TWSE_TRADING_DAY_OF_WEEK_AFTER_SELECTION',
  exit_rule: 'SAME_WEEK_FRIDAY_CLOSE',
  closed_friday: 'BLOCK',
  no_entry_before_friday: 'BLOCK',
})
export const RESEARCH_MAINLINE_V3_CALENDAR_CONTRACT = Object.freeze({
  market: 'TWSE',
  evidence_role: 'CALENDAR',
  source: 'https://openapi.twse.com.tw/v1/holidaySchedule/holidaySchedule',
  entry_rule: 'FIRST_TWSE_TRADING_DAY_OF_WEEK_AFTER_SELECTION',
  exit_rule: 'LAST_TWSE_TRADING_DAY_OF_WEEK_CLOSE',
  closed_friday: 'USE_LAST_TRADING_DAY_CLOSE',
  no_entry_before_friday: 'ALLOW_FRIDAY_OPEN_TO_CLOSE',
})
export const RESEARCH_MAINLINE_V4_PICKER_CHANNELS = Object.freeze(['寫稿對話', '排程任務'])
export const RESEARCH_MAINLINE_V4_DECISION_CONTRACT = Object.freeze({
  selector: 'WRITER_CLAUDE_APP',
  owner_approval_required: true,
  program_verification_only: true,
  program_model_calls_allowed: false,
  dual_model_memos_required: false,
  mutual_review_required: false,
  allowed_picker_channels: RESEARCH_MAINLINE_V4_PICKER_CHANNELS,
})
export const RESEARCH_MAINLINE_MISSING_FIELDS_MARKER = '沒有'
export const RESEARCH_MAINLINE_MISSING_FIELDS_ALLOWED_EPISODE = 'ep86'
export const RESEARCH_MAINLINE_MISSING_FIELDS_EARLIEST_RECORDED_AT = '2027-01-08T14:00:00+08:00'
export const RESEARCH_MAINLINE_BACKFILL_KIND_POST_HOC = '事後補登'
export const RESEARCH_MAINLINE_ALLOWABLE_MISSING_FIELDS = Object.freeze([
  'discovery_source', 'deep_dived', 'catalyst_date', 'catalyst_source_url',
  'current_period_metrics', 'prior_period_metrics', 'peer_comparison',
])
/** @type {Set<string>} */
const ALLOWABLE_MISSING_FIELD_SET = new Set(RESEARCH_MAINLINE_ALLOWABLE_MISSING_FIELDS)

/** @param {unknown} value @param {string} [label] @returns {string[]} */
export function normalizeMissingFieldsAllowed(value, label = 'missing_fields_allowed') {
  if (!Array.isArray(value) || value.length === 0) return fail(`${label} 必須是非空字串陣列`)
  /** @type {string[]} */
  const out = []
  /** @type {Set<string>} */
  const seen = new Set()
  for (const [index, item] of value.entries()) {
    if (typeof item !== 'string' || !item || item !== item.trim()) return fail(`${label}[${index}] 必須是合法欄位名稱：${String(item)}`)
    if (!ALLOWABLE_MISSING_FIELD_SET.has(item)) fail(`${label}[${index}] 不允許寫「沒有」：${item}（只准 ${RESEARCH_MAINLINE_ALLOWABLE_MISSING_FIELDS.join('、')}）`)
    if (seen.has(item)) fail(`${label} 重複欄位：${item}`)
    seen.add(item); out.push(item)
  }
  return out
}

/** @param {any} row @param {string} [label] @returns {string[] | null} */
export function validateMissingFieldsCorrectionRowEligibility(row, label = 'owner_corrections') {
  if (!Object.hasOwn(row ?? {}, 'missing_fields_allowed')) return null
  if (row.episode !== RESEARCH_MAINLINE_MISSING_FIELDS_ALLOWED_EPISODE) fail(`${label} missing_fields_allowed 只限 ${RESEARCH_MAINLINE_MISSING_FIELDS_ALLOWED_EPISODE} 事後補登，不得用於 ${row.episode}`)
  if (row.status !== 'CLOSED_POSITIONS') fail(`${label} missing_fields_allowed 只支援 CLOSED_POSITIONS`)
  if (row.backfill_kind !== RESEARCH_MAINLINE_BACKFILL_KIND_POST_HOC) fail(`${label}.backfill_kind 必須是「${RESEARCH_MAINLINE_BACKFILL_KIND_POST_HOC}」`)
  const allowed = normalizeMissingFieldsAllowed(row.missing_fields_allowed, `${label}.missing_fields_allowed`)
  if (!(Date.parse(row.recorded_at) >= Date.parse(RESEARCH_MAINLINE_MISSING_FIELDS_EARLIEST_RECORDED_AT))) fail(`${label} EP86 事後補登最早寫入時間為 2027-01-08 14:00 Asia/Taipei`)
  return allowed
}

/** @param {string[] | Set<string> | null | undefined} missingFieldsAllowed @param {{ episode: string, allowCrossPolicyCorrection: boolean, isCash?: boolean }} context @returns {Set<string> | null} */
function resolveAuthorizedMissingFieldSet(missingFieldsAllowed, { episode, allowCrossPolicyCorrection, isCash = false }) {
  if (missingFieldsAllowed === null || missingFieldsAllowed === undefined) return null
  if (!allowCrossPolicyCorrection) fail('missing_fields_allowed 僅允許走事後更正補登路徑，平常發行不放寬')
  if (episode !== RESEARCH_MAINLINE_MISSING_FIELDS_ALLOWED_EPISODE) fail(`missing_fields_allowed 只限 ${RESEARCH_MAINLINE_MISSING_FIELDS_ALLOWED_EPISODE} 事後補登，不得用於 ${episode}`)
  if (isCash) fail('missing_fields_allowed 只支援 CLOSED_POSITIONS，不支援 CASH')
  return new Set(normalizeMissingFieldsAllowed(missingFieldsAllowed instanceof Set ? [...missingFieldsAllowed] : missingFieldsAllowed, 'missing_fields_allowed'))
}
// OpenAPI 一次只給一個年度，每年 11 月就換成隔年。官網「歷年開休市日期」是同一份表，
// 網址帶年度（https://www.twse.com.tw/zh/trading/holiday.html 的年度選單就是送這個參數）。
export function twseHolidayScheduleYearUrl(year) {
  if (!Number.isInteger(year) || year < 1912 || year > 9999) fail(`TWSE 休市表年度不合法：${year}`)
  return `https://www.twse.com.tw/rwd/zh/holidaySchedule/holidaySchedule?response=json&date=${year}0101`
}
export const TWSE_HOLIDAY_SCHEDULE_YEARS_SCHEMA = 'twse-holiday-schedule-years/v1'

export const CLOSED_SETTLEMENT_STATUSES = Object.freeze([
  'CLOSED_POSITIONS',
  'CLOSED_CASH',
])
export const SETTLEMENT_STATUSES = Object.freeze([
  ...CLOSED_SETTLEMENT_STATUSES,
  'MISSED_ISSUANCE',
  'VOID_CALENDAR',
  'VOID_SOURCE',
])

const POLICY_KEYS = Object.freeze([
  'contract_version',
  'strategy_id',
  'policy_version',
  'effective_from',
  'cadence',
  'selection_contract',
  'verdict_contract',
  'revision',
])
const POLICY_REF_KEYS = Object.freeze(['path', 'version', 'sha256'])
const ARTIFACT_REF_KEYS = Object.freeze(['path', 'sha256'])
const EFFECTIVE_FROM_KEYS = Object.freeze(['episode', 'selection_date'])
const SOURCE_REF_KEYS = Object.freeze(['role', 'path', 'sha256'])
const SOURCE_ROLES = new Set([
  'MAINLINE',
  'UNIVERSE',
  'CATALYST',
  'PEER',
  'MARKET',
  'CHIP',
  'CODEX_MEMO',
  'CLAUDE_MEMO',
  'MUTUAL_REVIEW',
  'CALENDAR',
  'CANDIDATE_REVIEW',
  'BROADCAST_SCRIPT',
  'DELIVERY_RECEIPT',
  'PUBLISHED_PICKS',
  'VERIFIER_TOOL',
  'AMBUSH_DATA',
])
const REVIEW_SOURCE_ROLES = new Set(['CODEX_MEMO', 'CLAUDE_MEMO', 'MUTUAL_REVIEW'])
const REVIEW_SOURCE_PATH_PATTERNS = Object.freeze({
  CODEX_MEMO: /(?:^|\/)research-mainline-codex(?:-r[1-9]\d*)?-\d{4}-\d{2}-\d{2}\.md$/u,
  CLAUDE_MEMO: /(?:^|\/)research-mainline-claude(?:-r[1-9]\d*)?-\d{4}-\d{2}-\d{2}\.md$/u,
  MUTUAL_REVIEW: /(?:^|\/)research-mainline-mutual-review(?:-r[1-9]\d*)?-\d{4}-\d{2}-\d{2}\.md$/u,
})
const FORBIDDEN_AUTHORITY_TOKEN = /(^|[^a-z0-9])(?:q1|q4|a2|a3)(?=$|[^a-z0-9])/iu
const STRUCTURED_AUTHORITY_KEYS = new Set([
  'strategy_id',
  'policy_version',
  'version',
  'path',
  'source',
  'role',
])
const NOMINATION_BASIS = Object.freeze([
  'supply_chain_role',
  'expectation_gap',
  'fundamental_comparison',
  'next_week_catalyst',
  'peer_comparison',
])
const UNIVERSE_ORIGINS = new Set([
  'MOPS_WINDOW',
  'SUPPLY_CHAIN_PEER',
  'SECTOR_EVENT',
  'COMPANY_IR',
])
const REVIEW_EVIDENCE_PATH_PATTERNS = Object.freeze({
  codex_memo: /(?:^|\/)research-mainline-codex-\d{4}-\d{4}-\d{4}-\d{2}-\d{2}\.md$/u,
  claude_memo: /(?:^|\/)research-mainline-claude-\d{4}-\d{4}-\d{4}-\d{2}-\d{2}\.md$/u,
  mutual_review: /(?:^|\/)research-mainline-mutual-\d{4}-\d{4}-\d{4}-\d{2}-\d{2}\.md$/u,
  signoff: /(?:^|\/)research-mainline-signoff-\d{4}-\d{4}-\d{4}-\d{2}-\d{2}\.json$/u,
})

export class ResearchMainlineStrategyError extends Error {
  constructor(message, code = null) {
    super(message)
    this.name = 'ResearchMainlineStrategyError'
    this.code = code
  }
}

/**
 * @param {string} message
 * @param {string | null} [code]
 * @returns {never}
 */
function fail(message, code = null) {
  throw new ResearchMainlineStrategyError(message, code)
}

function isObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function exactKeys(value, expected, label) {
  if (!isObject(value)) fail(`${label} 必須是 object`)
  const actual = Object.keys(value).sort()
  const wanted = [...expected].sort()
  if (new Set(wanted).size !== wanted.length) {
    fail(`${label} validator schema 本身含重複 expected key`)
  }
  if (!isDeepStrictEqual(actual, wanted)) {
    const extras = actual.filter((key) => !wanted.includes(key))
    const missing = wanted.filter((key) => !actual.includes(key))
    fail(`${label} 必須 closed schema：extras=${extras.join(',') || 'none'} missing=${missing.join(',') || 'none'}`)
  }
}

/**
 * @param {unknown} value
 * @param {string} label
 * @returns {string}
 */
function nonEmptyString(value, label) {
  if (typeof value !== 'string' || !value.trim()) fail(`${label} 必須是非空字串`)
  return value
}

function finiteNumber(value, label) {
  if (typeof value !== 'number' || !Number.isFinite(value)) fail(`${label} 必須是有限數字`)
  return value
}

function nonNegativeInteger(value, label) {
  if (!Number.isInteger(value) || value < 0) fail(`${label} 必須是非負整數`)
  return value
}

function positiveInteger(value, label) {
  if (!Number.isInteger(value) || value < 1) fail(`${label} 必須是正整數`)
  return value
}

export function normalizeResearchMainlineEpisode(value, label = 'episode') {
  const episode = nonEmptyString(value, label).toLowerCase()
  if (!/^ep[1-9]\d*$/u.test(episode)) fail(`${label} 必須是 ep<N>：${value}`)
  return episode
}

function episodeNumber(value, label = 'episode') {
  return Number(normalizeResearchMainlineEpisode(value, label).slice(2))
}

export function validateResearchMainlineDate(value, label = 'date') {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/u.test(value)) {
    fail(`${label} 必須是 YYYY-MM-DD`)
  }
  const parsed = new Date(`${value}T00:00:00Z`)
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    fail(`${label} 不是有效日期：${value}`)
  }
  return value
}

function isoTimestamp(value, label) {
  if (
    typeof value !== 'string'
    || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?(?:Z|[+-]\d{2}:\d{2})$/u.test(value)
    || Number.isNaN(Date.parse(value))
  ) fail(`${label} 必須是含時區的 ISO-8601 timestamp`)
  return value
}

function dateInTaipei(value, label) {
  isoTimestamp(value, label)
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Taipei',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(value))
  const byType = Object.fromEntries(parts.map((part) => [part.type, part.value]))
  return `${byType.year}-${byType.month}-${byType.day}`
}

export function researchMainlineWeekday(value) {
  const date = validateResearchMainlineDate(value)
  return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][
    new Date(`${date}T00:00:00Z`).getUTCDay()
  ]
}

function nextMondayAfter(value) {
  const date = new Date(`${validateResearchMainlineDate(value)}T00:00:00Z`)
  do date.setUTCDate(date.getUTCDate() + 1)
  while (date.getUTCDay() !== 1)
  return date.toISOString().slice(0, 10)
}

function addCalendarDays(value, days) {
  return sharedAddCalendarDays(validateResearchMainlineDate(value), days)
}

export function researchMainlineWeekMonday(value) {
  const day = new Date(`${validateResearchMainlineDate(value)}T00:00:00Z`).getUTCDay()
  return addCalendarDays(value, -((day + 6) % 7))
}

export function researchMainlineWeekFriday(value) {
  return addCalendarDays(researchMainlineWeekMonday(value), 4)
}

// 選股日當天加次週 Mon–Fri 會用到的年度；跨年時是兩個，兩年的官方原件都要有。
export function researchMainlineCalendarYears(selectionDate) {
  const monday = nextMondayAfter(selectionDate)
  return [...new Set([selectionDate, monday, addCalendarDays(monday, 4)].map((date) => Number(date.slice(0, 4))))]
}

// 只有本 parser 產生的日曆能當交易日證據；手捏 { isTradingDay: () => true } 不算。值是官方列示的「日期→名稱」。
const TRADING_CALENDARS = new WeakMap()
const EMERGENCY_DATES = new WeakMap()
const ROC_WEEKDAY = '日一二三四五六'

// 兩種官方原件逐列內容相同、欄位長相不同，先化成同一種列再判斷交易或休市；source 由格式決定，不由呼叫端宣告。
function holidayScheduleRows(value) {
  if (Array.isArray(value) && value.length) {
    const rows = value.map((row, index) => {
      const label = `trading_calendar[${index}]`
      exactKeys(row, ['Name', 'Date', 'Weekday', 'Description'], label)
      const match = String(row.Date).match(/^(\d{3})(\d{2})(\d{2})$/u)
      if (!match) fail(`${label}.Date 必須是民國 YYYMMDD`)
      const date = validateResearchMainlineDate(`${Number(match[1]) + 1911}-${match[2]}-${match[3]}`, `${label}.Date`)
      if (ROC_WEEKDAY[new Date(`${date}T00:00:00Z`).getUTCDay()] !== row.Weekday) {
        fail(`${label} ${date} 的 Weekday=${row.Weekday} 與日期不符`)
      }
      return { label, date, name: row.Name, description: row.Description }
    })
    return { source: RESEARCH_MAINLINE_V3_CALENDAR_CONTRACT.source, rows }
  }
  // TWSE 沒有表可給時回 HTTP 200 的 {"stat":"…"}；這是「官方沒給」，不是「給了看不懂」。
  if (isObject(value) && typeof value.stat === 'string' && value.stat !== 'ok') {
    fail(`官網年度休市表沒有資料：${value.stat}`, 'CALENDAR_YEAR_NOT_PUBLISHED')
  }
  if (!isObject(value) || !Object.hasOwn(value, 'queryYear')) {
    fail('trading calendar 必須是非空 TWSE holidaySchedule array 或官網年度休市表')
  }
  const year = value.queryYear
  if (value.stat !== 'ok' || !Number.isInteger(year) || value.date !== `${year}0101`
    || !String(value.title).startsWith(`${year - 1911} 年`)
    || !isDeepStrictEqual(value.fields, ['日期', '名稱', '說明'])
    || !Array.isArray(value.data) || value.total !== value.data.length) {
    fail('官網年度休市表的 stat／queryYear／date／title／fields／total 不一致')
  }
  if (!value.data.length) fail(`官網年度休市表 ${year} 年尚無資料`, 'CALENDAR_YEAR_NOT_PUBLISHED')
  const rows = value.data.map((row, index) => {
    const label = `trading_calendar[${index}]`
    if (!Array.isArray(row) || row.length !== 3) fail(`${label} 必須是 [日期, 名稱, 說明]`)
    const date = validateResearchMainlineDate(row[0], `${label}.日期`)
    if (Number(date.slice(0, 4)) !== year) fail(`${label} ${date} 不在 queryYear ${year}`)
    return { label, date, name: row[1], description: row[2] }
  })
  return { source: twseHolidayScheduleYearUrl(year), rows }
}

// 窗口跨年：兩個年度的官方原件原文都在檔內，各自驗 SHA 與年度才合併；合併不改任何一列。
function holidayScheduleOriginals(value) {
  exactKeys(value, ['schema', 'originals'], 'trading_calendar_years')
  if (!Array.isArray(value.originals) || value.originals.length !== 2) fail('跨年 trading calendar 必須恰好有兩個年度的官方原件')
  return value.originals.map((item, index) => {
    const label = `trading_calendar_years.originals[${index}]`
    exactKeys(item, ['year', 'source', 'sha256', 'raw'], label)
    if (!Number.isInteger(item.year) || (index && item.year !== value.originals[0].year + 1)) fail(`${label}.year 必須是相鄰年度、由前到後`)
    const raw = Buffer.from(nonEmptyString(item.raw, `${label}.raw`), 'utf8')
    if (researchMainlineSha256Bytes(raw) !== item.sha256) fail(`${label} ${item.year} 年官方原件 SHA 不符`)
    const original = parseResearchMainlineTradingCalendar(raw)
    if (original.year !== item.year) fail(`${label} 宣告 ${item.year} 年，原件是 ${original.years.join('、')} 年`)
    if (original.sources[0] !== item.source) fail(`${label}.source 與原件格式對應的官方來源 ${original.sources[0]} 不符`)
    return original
  })
}

function loadEmergencyClosures() {
  return Object.entries(readEmergencyClosures().closures)
}

export function parseResearchMainlineTradingCalendar(raw) {
  const bytes = typeof raw === 'string' ? Buffer.from(raw, 'utf8') : raw
  if (!(bytes instanceof Uint8Array)) fail('trading calendar 必須是原始 bytes')
  let value
  try {
    value = JSON.parse(Buffer.from(bytes).toString('utf8'))
  } catch (error) {
    fail(`trading calendar 不是合法 JSON：${error.message}`)
  }
  const closed = new Set()
  const emergency = []
  const trading = new Set()
  const years = new Set()
  const names = new Map()
  const sources = []
  if (isObject(value) && value.schema === TWSE_HOLIDAY_SCHEDULE_YEARS_SCHEMA) {
    for (const original of holidayScheduleOriginals(value)) {
      years.add(original.year)
      sources.push(original.sources[0])
      emergency.push(...EMERGENCY_DATES.get(original))
      for (const date of original.closed_dates) closed.add(date)
      for (const date of original.trading_exception_dates) trading.add(date)
      for (const [date, name] of TRADING_CALENDARS.get(original)) names.set(date, name)
    }
  } else {
    const { source, rows } = holidayScheduleRows(value)
    sources.push(source)
    for (const row of rows) {
      const name = nonEmptyString(row.name, `${row.label}.Name`)
      if (typeof row.description !== 'string') fail(`${row.label}.Description 必須是字串`)
      let target
      if (/(?:開始|最後)交易/u.test(name)) target = trading
      else if (/放假|休市|無交易|補假/u.test(`${name} ${row.description}`)) target = closed
      else fail(`${row.label} ${row.date}「${name}」無法判定交易或休市；不得猜`)
      if ((target === trading ? closed : trading).has(row.date)) fail(`trading calendar ${row.date} 同時被標成交易與休市`)
      if (target.has(row.date)) fail(`trading calendar ${row.date} 重複列示；須核官方公告版本`)
      target.add(row.date)
      years.add(Number(row.date.slice(0, 4)))
      names.set(row.date, name)
    }
    if (years.size !== 1) fail('trading calendar 必須是單一年度的 TWSE 休市表')
  }
  for (const [date, entry] of loadEmergencyClosures()) {
    validateResearchMainlineDate(date, 'emergency_closures.date')
    const reason = nonEmptyString(entry?.reason, `emergency_closures[${date}].reason`)
    if (!years.has(Number(date.slice(0, 4)))) continue
    if (trading.has(date)) fail(`trading calendar ${date} 同時被標成交易與臨時停市`)
    if (!closed.has(date)) emergency.push(date)
    closed.add(date)
    if (!names.has(date)) names.set(date, reason)
  }
  const calendar = Object.freeze({
    market: 'TWSE',
    sha256: researchMainlineSha256Bytes(bytes),
    year: years.size === 1 ? [...years][0] : null,
    years: Object.freeze([...years]),
    sources: Object.freeze(sources),
    closed_dates: Object.freeze([...closed].sort()),
    trading_exception_dates: Object.freeze([...trading].sort()),
  })
  TRADING_CALENDARS.set(calendar, names)
  EMERGENCY_DATES.set(calendar, emergency)
  return calendar
}

// 已發行名單可沿用發行當天的日曆，年度表原有的休市日仍須保留。
function calendarAsIssued(calendar, issuedAt) {
  const issued = dateInTaipei(issuedAt, 'issuance.issued_at')
  const emergency = EMERGENCY_DATES.get(calendar)
  const later = new Set(emergency.filter(date => date > issued))
  if (!later.size) return calendar
  const view = Object.freeze({
    ...calendar,
    closed_dates: Object.freeze(calendar.closed_dates.filter(date => !later.has(date))),
  })
  TRADING_CALENDARS.set(view, TRADING_CALENDARS.get(calendar))
  EMERGENCY_DATES.set(view, emergency.filter(date => !later.has(date)))
  return view
}

function expectedExecution(issuance, options) {
  const current = resolveResearchMainlineExecutionWindow(options)
  const { entry_date, exit_date, skipped_closed_dates } = issuance.execution
  if (entry_date === current.entry_date && exit_date === current.exit_date
    && isDeepStrictEqual(skipped_closed_dates, current.skipped_closed_dates)) return current
  const calendar = calendarAsIssued(options.calendar, issuance.issued_at)
  return calendar === options.calendar ? current : resolveResearchMainlineExecutionWindow({ ...options, calendar })
}

function assertTradingCalendar(calendar, label) {
  if (!calendar || !TRADING_CALENDARS.has(calendar)) {
    fail(`${label} 必須是 parseResearchMainlineTradingCalendar 由原始 bytes 產生的日曆`)
  }
  return calendar
}

// 官方表在那一天的名稱；沒有列示就是 null。
export function researchMainlineCalendarName(calendar, date) {
  return TRADING_CALENDARS.get(assertTradingCalendar(calendar, 'calendar')).get(date) ?? null
}

// 研究策略以發行時的官方日曆為準，週末例外開市也算。埋伏週表和週三回顧只取平日。
export function isResearchMainlineTradingDay(calendar, value) {
  assertTradingCalendar(calendar, 'calendar')
  const date = validateResearchMainlineDate(value)
  if (!calendar.years.includes(Number(date.slice(0, 4)))) {
    fail(`trading calendar 只涵蓋 ${calendar.years.join('、')}，不得外推 ${date}`, 'CALENDAR_YEAR_NOT_COVERED')
  }
  if (calendar.closed_dates.includes(date)) return false
  const day = new Date(`${date}T00:00:00Z`).getUTCDay()
  if (day === 0 || day === 6) return calendar.trading_exception_dates.includes(date)
  return true
}

// Single canonical next-week trading-day resolution shared by execution window and receive format check.
/** @param {{ selectionDate: string, calendar: any, calendarForYear?: ((year: number) => any) | null }} opts */
export function resolveResearchMainlineNextWeekTradingDays({ selectionDate, calendar, calendarForYear = null }) {
  assertTradingCalendar(calendar, 'FIRST_TRADING_DAY_OPEN calendar')
  const monday = nextMondayAfter(selectionDate)
  const tradingDates = []
  const skipped = []
  for (let offset = 0; offset < 5; offset += 1) {
    const date = addCalendarDays(monday, offset)
    const year = Number(date.slice(0, 4))
    const cal = calendar.years.includes(year) || !calendarForYear
      ? calendar
      : assertTradingCalendar(calendarForYear(year), 'FIRST_TRADING_DAY_OPEN calendar')
    if (isResearchMainlineTradingDay(cal, date)) tradingDates.push(date)
    else skipped.push(date)
  }
  return { monday, friday: addCalendarDays(monday, 4), tradingDates, skipped }
}

// v1/v2 的 Friday 出場不回寫；v3 用同週最後一個 TWSE 交易日收盤。
export function resolveResearchMainlineExecutionWindow({ selectionDate, entryTiming, exitRule = 'SAME_WEEK_FRIDAY_CLOSE', calendar = null }) {
  const monday = nextMondayAfter(selectionDate)
  const friday = addCalendarDays(monday, 4)
  if (entryTiming === 'MONDAY_OPEN') {
    return { entry_date: monday, exit_date: friday, skipped_closed_dates: [] }
  }
  if (entryTiming !== 'FIRST_TRADING_DAY_OPEN') fail(`未知 entry_timing：${entryTiming}`)
  assertTradingCalendar(calendar, 'FIRST_TRADING_DAY_OPEN calendar')
  if (exitRule === 'LAST_TWSE_TRADING_DAY_OF_WEEK_CLOSE') {
    const { tradingDates, skipped } = resolveResearchMainlineNextWeekTradingDays({ selectionDate, calendar })
    if (!tradingDates.length) fail(`${monday}(Mon)–${friday}(Fri) 全部休市：沒有可執行的開盤與收盤，不得選造價格`, 'CALENDAR_RULING_REQUIRED')
    return { entry_date: tradingDates[0], exit_date: tradingDates.at(-1), skipped_closed_dates: skipped }
  }
  if (exitRule !== 'SAME_WEEK_FRIDAY_CLOSE') fail(`未知 exit_rule：${exitRule}`)
  const skipped = []
  for (let offset = 0; offset < 4; offset += 1) {
    const date = addCalendarDays(monday, offset)
    if (!isResearchMainlineTradingDay(calendar, date)) {
      skipped.push(date)
      continue
    }
    if (!isResearchMainlineTradingDay(calendar, friday)) {
      fail(`${friday}(Fri) TWSE 休市：v2 沒有週五休市的結算規則，必須 BLOCK 交裁決（VOID_CALENDAR 或新 policy），不得自行改成週四收盤`, 'CALENDAR_RULING_REQUIRED')
    }
    return { entry_date: date, exit_date: friday, skipped_closed_dates: skipped }
  }
  fail(`${monday}(Mon)–${addCalendarDays(monday, 3)}(Thu) 全部休市：v2 沒有週五才開市的規則，必須 BLOCK 交裁決`, 'CALENDAR_RULING_REQUIRED')
}

function sha256(value, label) {
  if (typeof value !== 'string' || !/^[a-f0-9]{64}$/u.test(value)) {
    fail(`${label} 必須是小寫 64 位 sha256`)
  }
  return value
}

export { researchMainlineSha256Bytes }

function repoRelativePath(value, label) {
  const rel = nonEmptyString(value, label)
  if (rel.startsWith('/') || rel.includes('\\') || rel.split('/').includes('..')) {
    fail(`${label} 必須是無 traversal 的 podcast-relative POSIX path：${rel}`)
  }
  return rel
}

function validateArtifactRef(value, label) {
  exactKeys(value, ARTIFACT_REF_KEYS, label)
  repoRelativePath(value.path, `${label}.path`)
  sha256(value.sha256, `${label}.sha256`)
  return value
}

function validatePolicyRef(value, label) {
  exactKeys(value, POLICY_REF_KEYS, label)
  repoRelativePath(value.path, `${label}.path`)
  nonEmptyString(value.version, `${label}.version`)
  sha256(value.sha256, `${label}.sha256`)
  return value
}

function validateEffectiveFrom(value, label) {
  exactKeys(value, EFFECTIVE_FROM_KEYS, label)
  normalizeResearchMainlineEpisode(value.episode, `${label}.episode`)
  validateResearchMainlineDate(value.selection_date, `${label}.selection_date`)
  return value
}

function validateSourceRefs(value, label, { requiredRoles = [] } = {}) {
  if (!Array.isArray(value)) fail(`${label} 必須是 array`)
  const seen = new Set()
  const roles = new Set()
  const reviewPaths = new Map()
  const reviewHashes = new Map()
  for (const [index, ref] of value.entries()) {
    const itemLabel = `${label}[${index}]`
    exactKeys(ref, SOURCE_REF_KEYS, itemLabel)
    if (!SOURCE_ROLES.has(ref.role)) fail(`${itemLabel}.role 不合法：${ref.role ?? '(missing)'}`)
    repoRelativePath(ref.path, `${itemLabel}.path`)
    sha256(ref.sha256, `${itemLabel}.sha256`)
    const identity = `${ref.role}\u0000${ref.path}\u0000${ref.sha256}`
    if (seen.has(identity)) fail(`${label} 不得重複同一 source ref`)
    seen.add(identity)
    roles.add(ref.role)
    if (REVIEW_SOURCE_ROLES.has(ref.role)) {
      if (!REVIEW_SOURCE_PATH_PATTERNS[ref.role].test(ref.path)) {
        fail(`${itemLabel}.path 不符合 ${ref.role} canonical dated filename（可含 -rN）`)
      }
      if (reviewPaths.has(ref.path)) {
        fail(`${label} 的 ${ref.role} 不得與 ${reviewPaths.get(ref.path)} 共用同一檔案`)
      }
      if (reviewHashes.has(ref.sha256)) {
        fail(`${label} 的 ${ref.role} 不得與 ${reviewHashes.get(ref.sha256)} 共用同一 SHA`)
      }
      reviewPaths.set(ref.path, ref.role)
      reviewHashes.set(ref.sha256, ref.role)
    }
  }
  for (const role of requiredRoles) {
    if (!roles.has(role)) fail(`${label} 缺 ${role} 證據角色`)
  }
  return value
}

export function assertNoResearchMainlineAuthorityLeak(value, label = 'artifact') {
  const visit = (node, path) => {
    if (Array.isArray(node)) {
      node.forEach((item, index) => visit(item, `${path}[${index}]`))
      return
    }
    if (isObject(node)) {
      for (const [key, item] of Object.entries(node)) {
        if (FORBIDDEN_AUTHORITY_TOKEN.test(key)) fail(`${path}.${key} 禁止引用 q1/Q4/A3/A2 authority`)
        if (
          typeof item === 'string'
          && (STRUCTURED_AUTHORITY_KEYS.has(key) || /(?:authority|strategy|policy|provenance)/iu.test(key))
          && FORBIDDEN_AUTHORITY_TOKEN.test(item)
        ) fail(`${path}.${key} 禁止引用 q1/Q4/A3/A2 authority：${item}`)
        visit(item, `${path}.${key}`)
      }
    }
  }
  visit(value, label)
  return true
}

const V1_POLICY_TERMS = Object.freeze({
  execution_timing: 'MONDAY_OPEN',
  metric: 'monday_open_to_friday_close_return_pct',
})
const V2_POLICY_TERMS = Object.freeze({
  execution_timing: 'FIRST_TRADING_DAY_OPEN',
  metric: 'first_trading_day_open_to_friday_close_return_pct',
})
const V3_POLICY_TERMS = Object.freeze({
  execution_timing: 'FIRST_TRADING_DAY_OPEN',
  metric: 'first_trading_day_open_to_last_trading_day_close_return_pct',
})

function validatePolicyCore(policy, terms) {
  if (policy.strategy_id !== RESEARCH_MAINLINE_STRATEGY_ID) {
    fail(`policy.strategy_id 必須是 ${RESEARCH_MAINLINE_STRATEGY_ID}`)
  }
  nonEmptyString(policy.policy_version, 'policy.policy_version')
  validateEffectiveFrom(policy.effective_from, 'policy.effective_from')
  if (episodeNumber(policy.effective_from.episode) < 52) {
    fail('policy.effective_from.episode 不得早於 ep52；ep50 只能是 PILOT')
  }
  if (researchMainlineWeekday(policy.effective_from.selection_date) !== 'Fri') {
    fail('policy.effective_from.selection_date 必須是 Friday')
  }

  exactKeys(policy.cadence, [
    'slot_type',
    'max_stock_calls',
    'cash_allowed',
    'execution_timing',
    'friday_close_entry_allowed',
    'review_every_weekly_sequences',
  ], 'policy.cadence')
  if (policy.cadence.slot_type !== 'fri') fail('policy.cadence.slot_type 必須是 fri')
  if (policy.cadence.max_stock_calls !== 2) fail('policy.cadence.max_stock_calls 必須是 2')
  if (policy.cadence.cash_allowed !== true) fail('policy.cadence.cash_allowed 必須是 true')
  if (policy.cadence.execution_timing !== terms.execution_timing) {
    fail(`policy.cadence.execution_timing 必須是 ${terms.execution_timing}`)
  }
  if (policy.cadence.friday_close_entry_allowed !== false) {
    fail('policy.cadence.friday_close_entry_allowed 必須是 false')
  }
  if (policy.cadence.review_every_weekly_sequences !== 4) {
    fail('policy.cadence.review_every_weekly_sequences 必須是 4')
  }

  exactKeys(policy.selection_contract, [
    'lane',
    'nomination_basis',
    'chips_role',
    'chips_nomination_authority',
    'legacy_strategy_nomination_authority',
    'ambush_momentum_ceiling_pct',
    'momentum_may_be_labeled_ambush',
  ], 'policy.selection_contract')
  if (policy.selection_contract.lane !== 'research_first') {
    fail('policy.selection_contract.lane 必須是 research_first')
  }
  if (!isDeepStrictEqual(policy.selection_contract.nomination_basis, NOMINATION_BASIS)) {
    fail(`policy.selection_contract.nomination_basis 必須依序是 ${NOMINATION_BASIS.join('/')}`)
  }
  if (policy.selection_contract.chips_role !== 'risk_only') {
    fail('policy.selection_contract.chips_role 必須是 risk_only')
  }
  if (policy.selection_contract.chips_nomination_authority !== false) {
    fail('policy.selection_contract.chips_nomination_authority 必須是 false')
  }
  if (policy.selection_contract.legacy_strategy_nomination_authority !== false) {
    fail('policy.selection_contract.legacy_strategy_nomination_authority 必須是 false')
  }
  if (policy.selection_contract.ambush_momentum_ceiling_pct !== 3) {
    fail('policy.selection_contract.ambush_momentum_ceiling_pct 必須是 3')
  }
  if (policy.selection_contract.momentum_may_be_labeled_ambush !== false) {
    fail('policy.selection_contract.momentum_may_be_labeled_ambush 必須是 false')
  }

  exactKeys(policy.verdict_contract, [
    'metric',
    'large_hit_min_inclusive',
    'hit_min_exclusive',
    'hit_max_exclusive',
    'tie_min_inclusive',
    'tie_max_inclusive',
    'miss_max_exclusive',
  ], 'policy.verdict_contract')
  const expectedVerdict = {
    metric: terms.metric,
    large_hit_min_inclusive: 20,
    hit_min_exclusive: 10,
    hit_max_exclusive: 20,
    tie_min_inclusive: 5,
    tie_max_inclusive: 10,
    miss_max_exclusive: 5,
  }
  if (!isDeepStrictEqual(policy.verdict_contract, expectedVerdict)) {
    fail('policy.verdict_contract 邊界必須固定：<5失準、5..10平手、>10..<20中、>=20大中')
  }
}

function validateReviewedRange(range) {
  exactKeys(range, ['start_sequence', 'end_sequence'], 'policy.revision.reviewed_range')
  positiveInteger(range.start_sequence, 'policy.revision.reviewed_range.start_sequence')
  positiveInteger(range.end_sequence, 'policy.revision.reviewed_range.end_sequence')
  if (range.end_sequence - range.start_sequence !== 3) {
    fail('policy.revision.reviewed_range 必須剛好涵蓋 4 個 sequence')
  }
}

function validatePolicyV2(policy, version = 2) {
  exactKeys(policy, [...POLICY_KEYS, 'calendar_contract'], 'policy')
  validatePolicyCore(policy, version === 3 ? V3_POLICY_TERMS : V2_POLICY_TERMS)
  const calendarContract = version === 3 ? RESEARCH_MAINLINE_V3_CALENDAR_CONTRACT : RESEARCH_MAINLINE_V2_CALENDAR_CONTRACT
  if (!isDeepStrictEqual(policy.calendar_contract, calendarContract)) {
    fail(`policy.calendar_contract 必須 exact 等於 v${version} TWSE 交易日曆契約`)
  }
  exactKeys(policy.revision, [
    'kind',
    'parent_policy_ref',
    'reviewed_range',
    'authority_ref',
    'retroactive',
  ], 'policy.revision')
  if (policy.revision.retroactive !== false) fail('policy.revision.retroactive 必須是 false')
  validatePolicyRef(policy.revision.parent_policy_ref, 'policy.revision.parent_policy_ref')
  if (policy.revision.parent_policy_ref.version === policy.policy_version) {
    fail('v2 policy_version 不得與 parent 相同')
  }
  if (policy.revision.kind === 'AMENDMENT') {
    if (policy.revision.reviewed_range !== null) {
      fail('AMENDMENT 不是四週 review，policy.revision.reviewed_range 必須是 null')
    }
    validateArtifactRef(policy.revision.authority_ref, 'policy.revision.authority_ref')
    if (!RESEARCH_MAINLINE_AMENDMENT_AUTHORITY_PATH_PATTERN.test(policy.revision.authority_ref.path)) {
      fail('policy.revision.authority_ref.path 不是 canonical amendment authority 路徑')
    }
  } else if (policy.revision.kind === 'REVISION') {
    validateReviewedRange(policy.revision.reviewed_range)
    if (policy.revision.authority_ref !== null) fail('REVISION 的 authority 是四週 review；authority_ref 必須是 null')
  } else {
    fail('v2 policy.revision.kind 必須是 AMENDMENT 或 REVISION')
  }
  assertNoResearchMainlineAuthorityLeak(policy, 'policy')
  return policy
}

function validatePolicyV4(policy) {
  exactKeys(policy, [...POLICY_KEYS, 'calendar_contract', 'decision_contract'], 'policy')
  validatePolicyCore(policy, V3_POLICY_TERMS)
  if (!isDeepStrictEqual(policy.calendar_contract, RESEARCH_MAINLINE_V3_CALENDAR_CONTRACT)) {
    fail('policy.calendar_contract 必須 exact 等於 v3/v4 TWSE 交易日曆契約')
  }
  if (!isDeepStrictEqual(policy.decision_contract, RESEARCH_MAINLINE_V4_DECISION_CONTRACT)) {
    fail('policy.decision_contract 必須 exact 等於 v4 寫稿端選股決策契約')
  }
  exactKeys(policy.revision, [
    'kind',
    'parent_policy_ref',
    'reviewed_range',
    'authority_ref',
    'retroactive',
  ], 'policy.revision')
  if (policy.revision.retroactive !== false) fail('policy.revision.retroactive 必須是 false')
  validatePolicyRef(policy.revision.parent_policy_ref, 'policy.revision.parent_policy_ref')
  if (policy.revision.parent_policy_ref.version === policy.policy_version) {
    fail('v4 policy_version 不得與 parent 相同')
  }
  if (policy.revision.kind === 'AMENDMENT') {
    if (policy.revision.reviewed_range !== null) {
      fail('AMENDMENT 不是四週 review，policy.revision.reviewed_range 必須是 null')
    }
    validateArtifactRef(policy.revision.authority_ref, 'policy.revision.authority_ref')
    if (!RESEARCH_MAINLINE_AMENDMENT_AUTHORITY_PATH_PATTERN.test(policy.revision.authority_ref.path)) {
      fail('policy.revision.authority_ref.path 不是 canonical amendment authority 路徑')
    }
  } else if (policy.revision.kind === 'REVISION') {
    validateReviewedRange(policy.revision.reviewed_range)
    if (policy.revision.authority_ref !== null) fail('REVISION 的 authority 是四週 review；authority_ref 必須是 null')
  } else {
    fail('v4 policy.revision.kind 必須是 AMENDMENT 或 REVISION')
  }
  assertNoResearchMainlineAuthorityLeak(policy, 'policy')
  return policy
}

export function validateResearchMainlinePolicy(policy) {
  if (isObject(policy) && policy.contract_version === RESEARCH_MAINLINE_POLICY_CONTRACT_V4) {
    return validatePolicyV4(policy)
  }
  if (isObject(policy) && policy.contract_version === RESEARCH_MAINLINE_POLICY_CONTRACT_V3) {
    return validatePolicyV2(policy, 3)
  }
  if (isObject(policy) && policy.contract_version === RESEARCH_MAINLINE_POLICY_CONTRACT_V2) {
    return validatePolicyV2(policy)
  }
  exactKeys(policy, POLICY_KEYS, 'policy')
  if (policy.contract_version !== RESEARCH_MAINLINE_POLICY_CONTRACT) {
    fail(`policy.contract_version 必須是 ${RESEARCH_MAINLINE_POLICY_CONTRACT}`)
  }
  validatePolicyCore(policy, V1_POLICY_TERMS)

  exactKeys(policy.revision, [
    'kind',
    'parent_policy_ref',
    'reviewed_range',
    'retroactive',
  ], 'policy.revision')
  if (!['BASE', 'REVISION'].includes(policy.revision.kind)) {
    fail('policy.revision.kind 必須是 BASE 或 REVISION')
  }
  if (policy.revision.retroactive !== false) fail('policy.revision.retroactive 必須是 false')
  if (policy.revision.kind === 'BASE') {
    if (policy.revision.parent_policy_ref !== null || policy.revision.reviewed_range !== null) {
      fail('BASE policy 不得宣稱 parent_policy_ref 或 reviewed_range')
    }
  } else {
    validatePolicyRef(policy.revision.parent_policy_ref, 'policy.revision.parent_policy_ref')
    validateReviewedRange(policy.revision.reviewed_range)
    if (policy.revision.parent_policy_ref.version === policy.policy_version) {
      fail('REVISION policy_version 不得與 parent 相同')
    }
  }
  assertNoResearchMainlineAuthorityLeak(policy, 'policy')
  return policy
}

// AMENDMENT 只能改進場時點；把「兩份 policy 實際差在哪」算出來，必須 exact 等於授權宣告的欄位。
// 這樣臨時裁決不能順手改選股、檔數或開獎門檻。
const AMENDMENT_IDENTITY_FIELDS = new Set(['contract_version', 'policy_version', 'effective_from', 'revision'])

function policyFieldDiff(parent, child) {
  const diffs = []
  const keys = new Set([...Object.keys(parent), ...Object.keys(child)])
  for (const key of [...keys].sort()) {
    if (AMENDMENT_IDENTITY_FIELDS.has(key)) continue
    const left = parent[key]
    const right = child[key]
    if (isObject(left) && isObject(right)) {
      for (const inner of [...new Set([...Object.keys(left), ...Object.keys(right)])].sort()) {
        if (!isDeepStrictEqual(left[inner], right[inner])) diffs.push(`${key}.${inner}`)
      }
    } else if (!isDeepStrictEqual(left, right)) diffs.push(key)
  }
  return diffs
}

function validateOwnerRuling(ruling, label) {
  exactKeys(ruling, [
    'date',
    'source_type',
    'owner_words_verbatim',
    'summary',
    'relay_evidence',
  ], label)
  validateResearchMainlineDate(ruling.date, `${label}.date`)
  if (![
    ['OWNER_OPTION_RULING_RELAYED', false],
    ['OWNER_DIRECT_VERBATIM', true],
  ].some(([sourceType, verbatim]) => ruling.source_type === sourceType && ruling.owner_words_verbatim === verbatim)) {
    if (ruling.source_type === 'OWNER_OPTION_RULING_RELAYED' && ruling.owner_words_verbatim === true) {
      fail('選項裁決不是本人逐字原話；owner_words_verbatim 必須是 false')
    }
    fail(`${label}.source_type 與 owner_words_verbatim 歸屬不一致`)
  }
  nonEmptyString(ruling.summary, `${label}.summary`)
  nonEmptyString(ruling.relay_evidence, `${label}.relay_evidence`)
}

export function validateResearchMainlineAmendmentAuthority(authority, { policy = null, parent = null } = {}) {
  exactKeys(authority, [
    'contract_version',
    'strategy_id',
    'policy_version',
    'parent_policy_version',
    'effective_from',
    'amended_fields',
    'ruling',
    'retroactive',
    'recorded_by',
    'recorded_at',
  ], 'amendment_authority')
  if (authority.contract_version !== RESEARCH_MAINLINE_AMENDMENT_AUTHORITY_CONTRACT) {
    fail(`amendment_authority.contract_version 必須是 ${RESEARCH_MAINLINE_AMENDMENT_AUTHORITY_CONTRACT}`)
  }
  if (authority.strategy_id !== RESEARCH_MAINLINE_STRATEGY_ID) {
    fail(`amendment_authority.strategy_id 必須是 ${RESEARCH_MAINLINE_STRATEGY_ID}`)
  }
  nonEmptyString(authority.policy_version, 'amendment_authority.policy_version')
  nonEmptyString(authority.parent_policy_version, 'amendment_authority.parent_policy_version')
  validateEffectiveFrom(authority.effective_from, 'amendment_authority.effective_from')
  if (!Array.isArray(authority.amended_fields) || !authority.amended_fields.length) {
    fail('amendment_authority.amended_fields 不得為空')
  }
  authority.amended_fields.forEach((field, index) => nonEmptyString(field, `amendment_authority.amended_fields[${index}]`))
  if (!isDeepStrictEqual(authority.amended_fields, [...new Set(authority.amended_fields)].sort())) {
    fail('amendment_authority.amended_fields 必須排序且不重複')
  }
  validateOwnerRuling(authority.ruling, 'amendment_authority.ruling')
  if (authority.retroactive !== false) fail('amendment_authority.retroactive 必須是 false')
  nonEmptyString(authority.recorded_by, 'amendment_authority.recorded_by')
  if (dateInTaipei(authority.recorded_at, 'amendment_authority.recorded_at') < authority.ruling.date) {
    fail('amendment_authority.recorded_at 不得早於裁決日')
  }
  if (authority.effective_from.selection_date < authority.ruling.date) {
    fail('amendment 只能向後生效：effective_from 不得早於裁決日')
  }
  if (policy !== null) {
    if (
      policy.policy_version !== authority.policy_version
      || policy.revision?.parent_policy_ref?.version !== authority.parent_policy_version
      || !isDeepStrictEqual(policy.effective_from, authority.effective_from)
    ) fail('amendment_authority 與 policy version／parent／effective_from 不一致')
  }
  if (policy !== null && parent !== null) {
    const actual = policyFieldDiff(parent, policy)
    if (!isDeepStrictEqual(actual, authority.amended_fields)) {
      fail(`amendment 實際改動欄位 ${actual.join(',') || 'none'} 不等於授權欄位 ${authority.amended_fields.join(',')}`)
    }
  }
  assertNoResearchMainlineAuthorityLeak(authority, 'amendment_authority')
  return authority
}

function validatePeerComparison(value, label, stockId) {
  if (!Array.isArray(value) || value.length < 1) fail(`${label} 至少要有 1 家同層／上下游比較`)
  const seen = new Set()
  for (const [index, peer] of value.entries()) {
    const peerLabel = `${label}[${index}]`
    exactKeys(peer, ['stock_id', 'name', 'why_candidate_is_better'], peerLabel)
    if (!/^\d{4,6}[A-Z]?$/u.test(String(peer.stock_id ?? ''))) fail(`${peerLabel}.stock_id 不合法`)
    if (String(peer.stock_id) === stockId) fail(`${peerLabel}.stock_id 不得等於候選股本身`)
    if (seen.has(String(peer.stock_id))) fail(`${label} 不得重複比較同一股票`)
    seen.add(String(peer.stock_id))
    nonEmptyString(peer.name, `${peerLabel}.name`)
    nonEmptyString(peer.why_candidate_is_better, `${peerLabel}.why_candidate_is_better`)
  }
}

function validateNominationProvenance(value, label) {
  exactKeys(value, [
    'source',
    'basis',
    'chips_nomination_authority',
    'legacy_strategy_nomination_authority',
  ], label)
  if (value.source !== 'RESEARCH_MAINLINE') fail(`${label}.source 必須是 RESEARCH_MAINLINE`)
  if (!isDeepStrictEqual(value.basis, NOMINATION_BASIS)) {
    fail(`${label}.basis 必須依序是 ${NOMINATION_BASIS.join('/')}`)
  }
  if (value.chips_nomination_authority !== false) {
    fail(`${label}.chips_nomination_authority 必須是 false`)
  }
  if (value.legacy_strategy_nomination_authority !== false) {
    fail(`${label}.legacy_strategy_nomination_authority 必須是 false`)
  }
}

function validateNextWeekCatalyst(value, label, entryDate, exitDate) {
  const text = nonEmptyString(value, label)
  const matches = [...text.matchAll(/(\d{4}-\d{2}-\d{2})\((Sun|Mon|Tue|Wed|Thu|Fri|Sat)\)/gu)]
  if (!matches.length) fail(`${label} 必須至少包含一個 YYYY-MM-DD(Day) 完整日期`)
  for (const match of matches) {
    const [, date, statedWeekday] = match
    const actualWeekday = researchMainlineWeekday(date)
    if (statedWeekday !== actualWeekday) {
      fail(`${label} 的 ${date} 星期標記錯誤：${statedWeekday} 應為 ${actualWeekday}`)
    }
    if (date < entryDate || date > exitDate) {
      fail(`${label} 日期必須落在 ${entryDate}(${researchMainlineWeekday(entryDate)}) 到 ${exitDate}(${researchMainlineWeekday(exitDate)})：${date}(${statedWeekday})`)
    }
  }
}

export function validateResearchMainlineCandidateUniverse(universe, { issuance = null } = {}) {
  exactKeys(universe, [
    'contract_version',
    'strategy_id',
    'episode',
    'selection_date',
    'evidence_as_of',
    'discovery_window',
    'coverage',
    'candidates',
    'deep_dive_stock_ids',
  ], 'candidate_universe')
  if (universe.contract_version !== RESEARCH_MAINLINE_UNIVERSE_CONTRACT) {
    fail(`candidate_universe.contract_version 必須是 ${RESEARCH_MAINLINE_UNIVERSE_CONTRACT}`)
  }
  if (universe.strategy_id !== RESEARCH_MAINLINE_STRATEGY_ID) {
    fail(`candidate_universe.strategy_id 必須是 ${RESEARCH_MAINLINE_STRATEGY_ID}`)
  }
  const episode = normalizeResearchMainlineEpisode(universe.episode, 'candidate_universe.episode')
  validateResearchMainlineDate(universe.selection_date, 'candidate_universe.selection_date')
  validateResearchMainlineDate(universe.evidence_as_of, 'candidate_universe.evidence_as_of')
  if (universe.evidence_as_of > universe.selection_date) {
    fail('candidate_universe.evidence_as_of 不得晚於 selection_date')
  }

  exactKeys(universe.discovery_window, ['start_date', 'end_date'], 'candidate_universe.discovery_window')
  validateResearchMainlineDate(universe.discovery_window.start_date, 'candidate_universe.discovery_window.start_date')
  validateResearchMainlineDate(universe.discovery_window.end_date, 'candidate_universe.discovery_window.end_date')
  const expectedMonday = nextMondayAfter(universe.selection_date)
  const expectedFriday = addCalendarDays(expectedMonday, 4)
  if (
    universe.discovery_window.start_date !== expectedMonday
    || universe.discovery_window.end_date !== expectedFriday
  ) {
    fail(`candidate_universe.discovery_window 必須是 ${expectedMonday}(Mon) 到 ${expectedFriday}(Fri)`)
  }

  exactKeys(universe.coverage, [
    'channels',
    'markets',
    'full_market_exhaustiveness_claimed',
    'statement',
  ], 'candidate_universe.coverage')
  if (!Array.isArray(universe.coverage.channels) || universe.coverage.channels.length < 2) {
    fail('candidate_universe.coverage.channels 至少要有 MOPS_WINDOW 與 SUPPLY_CHAIN_PEERS')
  }
  const channels = new Set(universe.coverage.channels.map((value, index) => (
    nonEmptyString(value, `candidate_universe.coverage.channels[${index}]`)
  )))
  if (!channels.has('MOPS_WINDOW') || !channels.has('SUPPLY_CHAIN_PEERS')) {
    fail('candidate_universe.coverage.channels 必須包含 MOPS_WINDOW 與 SUPPLY_CHAIN_PEERS')
  }
  if (!isDeepStrictEqual(universe.coverage.markets, ['TWSE', 'TPEx'])) {
    fail('candidate_universe.coverage.markets 必須依序是 TWSE、TPEx')
  }
  if (universe.coverage.full_market_exhaustiveness_claimed !== false) {
    fail('candidate_universe 不得虛稱已窮盡全市場')
  }
  nonEmptyString(universe.coverage.statement, 'candidate_universe.coverage.statement')

  if (!Array.isArray(universe.candidates) || universe.candidates.length < 2) {
    fail('candidate_universe.candidates 至少要有 2 檔，避免單一股票倒推理由')
  }
  const candidatesById = new Map()
  for (const [index, candidate] of universe.candidates.entries()) {
    const label = `candidate_universe.candidates[${index}]`
    exactKeys(candidate, [
      'stock_id',
      'name',
      'market',
      'origins',
      'event_dates',
      'supply_chain_role',
      'disposition',
      'reason',
    ], label)
    const stockId = String(candidate.stock_id ?? '')
    if (!/^\d{4,6}[A-Z]?$/u.test(stockId)) fail(`${label}.stock_id 不合法`)
    if (candidatesById.has(stockId)) fail(`candidate_universe.candidates 重複 stock_id：${stockId}`)
    nonEmptyString(candidate.name, `${label}.name`)
    if (!['TWSE', 'TPEx'].includes(candidate.market)) fail(`${label}.market 必須是 TWSE 或 TPEx`)
    if (!Array.isArray(candidate.origins) || !candidate.origins.length) fail(`${label}.origins 不得為空`)
    for (const [originIndex, origin] of candidate.origins.entries()) {
      if (!UNIVERSE_ORIGINS.has(origin)) fail(`${label}.origins[${originIndex}] 不合法：${origin}`)
    }
    if (!Array.isArray(candidate.event_dates)) fail(`${label}.event_dates 必須是 array`)
    for (const [dateIndex, dated] of candidate.event_dates.entries()) {
      const match = String(dated).match(/^(\d{4}-\d{2}-\d{2})\((Sun|Mon|Tue|Wed|Thu|Fri|Sat)\)$/u)
      if (!match) fail(`${label}.event_dates[${dateIndex}] 必須是 YYYY-MM-DD(Day)`)
      const [, date, statedWeekday] = match
      if (researchMainlineWeekday(date) !== statedWeekday) fail(`${label}.event_dates[${dateIndex}] 星期標記錯誤`)
      if (date < expectedMonday || date > expectedFriday) {
        fail(`${label}.event_dates[${dateIndex}] 必須落在 discovery window`)
      }
    }
    nonEmptyString(candidate.supply_chain_role, `${label}.supply_chain_role`)
    if (!['DEEP_DIVE', 'PEER_COMPARISON', 'SCREENED_OUT'].includes(candidate.disposition)) {
      fail(`${label}.disposition 必須是 DEEP_DIVE／PEER_COMPARISON／SCREENED_OUT`)
    }
    nonEmptyString(candidate.reason, `${label}.reason`)
    candidatesById.set(stockId, candidate)
  }
  if (!Array.isArray(universe.deep_dive_stock_ids) || !universe.deep_dive_stock_ids.length) {
    fail('candidate_universe.deep_dive_stock_ids 至少要有 1 檔')
  }
  const deepDiveIds = new Set()
  for (const [index, stockIdValue] of universe.deep_dive_stock_ids.entries()) {
    const stockId = String(stockIdValue)
    if (deepDiveIds.has(stockId)) fail('candidate_universe.deep_dive_stock_ids 不得重複')
    const candidate = candidatesById.get(stockId)
    if (!candidate || candidate.disposition !== 'DEEP_DIVE') {
      fail(`candidate_universe.deep_dive_stock_ids[${index}] 必須對應 DEEP_DIVE candidate`)
    }
    deepDiveIds.add(stockId)
  }
  if (issuance !== null) {
    if (
      episode !== issuance.episode
      || universe.selection_date !== issuance.selection_date
      || universe.evidence_as_of > issuance.evidence_as_of
      || universe.discovery_window.start_date !== researchMainlineWeekMonday(issuance.execution.entry_date)
    ) fail('candidate_universe identity/window 必須與 issuance 一致')
    for (const call of issuance.calls.filter((item) => item?.kind === 'STOCK')) {
      if (!deepDiveIds.has(String(call.stock_id))) {
        fail(`issuance STOCK ${call.stock_id} 必須存在於 candidate_universe.deep_dive_stock_ids`)
      }
    }
  }
  assertNoResearchMainlineAuthorityLeak(universe, 'candidate_universe')
  return universe
}

function validateStockCall(call, label, { entryDate, exitDate }) {
  exactKeys(call, [
    'kind',
    'stock_id',
    'name',
    'market',
    'editorial_label',
    'prior_week_return_pct',
    'price_lane',
    'supply_chain_role',
    'expectation_gap',
    'nomination_provenance',
    'fundamental_comparison',
    'next_week_catalyst',
    'peer_comparison',
    'cash_comparison',
    'chip_risk',
    'checkpoint',
    'invalidation',
  ], label)
  if (call.kind !== 'STOCK') fail(`${label}.kind 必須是 STOCK`)
  if (!/^\d{4,6}[A-Z]?$/u.test(String(call.stock_id ?? ''))) fail(`${label}.stock_id 不合法`)
  nonEmptyString(call.name, `${label}.name`)
  if (!['TWSE', 'TPEx'].includes(call.market)) fail(`${label}.market 必須是 TWSE 或 TPEx`)
  if (call.editorial_label !== 'AMBUSH') {
    fail(`${label}.editorial_label 必須是 AMBUSH；動能股只能留在研究比較，不得進埋伏股 issuance`)
  }
  const priorWeekReturnPct = finiteNumber(call.prior_week_return_pct, `${label}.prior_week_return_pct`)
  if (!['QUIET', 'REVERSAL', 'MOMENTUM'].includes(call.price_lane)) {
    fail(`${label}.price_lane 必須是 QUIET／REVERSAL／MOMENTUM`)
  }
  // 埋伏選股料由 build-ambush-data.py 分組。舊版發行只驗填報的漲跌幅，沒有 V4 的收盤價可重算。
  const expectedPriceLane = priorWeekReturnPct < -3
    ? 'REVERSAL'
    : priorWeekReturnPct > 3
      ? 'MOMENTUM'
      : 'QUIET'
  if (call.price_lane !== expectedPriceLane) {
    fail(`${label}.price_lane 與前週報酬不符：${priorWeekReturnPct}% 必須是 ${expectedPriceLane}`)
  }
  if (expectedPriceLane === 'MOMENTUM') {
    fail(`${label} 前週漲幅 >3% 已是 MOMENTUM，不得進埋伏股 issuance`)
  }
  nonEmptyString(call.supply_chain_role, `${label}.supply_chain_role`)
  nonEmptyString(call.expectation_gap, `${label}.expectation_gap`)
  validateNominationProvenance(call.nomination_provenance, `${label}.nomination_provenance`)
  exactKeys(call.fundamental_comparison, [
    'period',
    'prior_period',
    'revenue_yoy_pct',
    'gross_margin_change_pp',
    'operating_income_yoy_pct',
    'operating_margin_change_pp',
    'evidence',
  ], `${label}.fundamental_comparison`)
  const parsedPeriods = {}
  for (const field of ['period', 'prior_period']) {
    const value = nonEmptyString(call.fundamental_comparison[field], `${label}.fundamental_comparison.${field}`)
    const match = value.match(/^(\d{4})-(Q[1-4]|H[12]|FY)$/u)
    if (!match) {
      fail(`${label}.fundamental_comparison.${field} 必須是 YYYY-Qn／YYYY-Hn／YYYY-FY`)
    }
    parsedPeriods[field] = { year: Number(match[1]), span: match[2] }
  }
  if (
    parsedPeriods.period.span !== parsedPeriods.prior_period.span
    || parsedPeriods.period.year !== parsedPeriods.prior_period.year + 1
  ) {
    fail(`${label}.fundamental_comparison 必須是同期間且相差一年`)
  }
  for (const field of [
    'revenue_yoy_pct',
    'gross_margin_change_pp',
    'operating_income_yoy_pct',
    'operating_margin_change_pp',
  ]) {
    finiteNumber(call.fundamental_comparison[field], `${label}.fundamental_comparison.${field}`)
  }
  nonEmptyString(call.fundamental_comparison.evidence, `${label}.fundamental_comparison.evidence`)
  validateNextWeekCatalyst(call.next_week_catalyst, `${label}.next_week_catalyst`, entryDate, exitDate)
  validatePeerComparison(call.peer_comparison, `${label}.peer_comparison`, String(call.stock_id))
  nonEmptyString(call.cash_comparison, `${label}.cash_comparison`)
  exactKeys(call.chip_risk, ['role', 'nomination_authority', 'verdict', 'evidence'], `${label}.chip_risk`)
  if (call.chip_risk.role !== 'risk_only') fail(`${label}.chip_risk.role 必須是 risk_only`)
  if (call.chip_risk.nomination_authority !== false) {
    fail(`${label}.chip_risk.nomination_authority 必須是 false`)
  }
  if (!['PASS', 'WATCH', 'VETO'].includes(call.chip_risk.verdict)) {
    fail(`${label}.chip_risk.verdict 必須是 PASS／WATCH／VETO`)
  }
  if (call.chip_risk.verdict === 'VETO') fail(`${label} 已被 chip risk VETO，不得凍結為選股`)
  nonEmptyString(call.chip_risk.evidence, `${label}.chip_risk.evidence`)
  nonEmptyString(call.checkpoint, `${label}.checkpoint`)
  nonEmptyString(call.invalidation, `${label}.invalidation`)
  return call
}

function validateCashCall(call, label) {
  exactKeys(call, ['kind', 'reason', 'reentry_checkpoint'], label)
  if (call.kind !== 'CASH') fail(`${label}.kind 必須是 CASH`)
  nonEmptyString(call.reason, `${label}.reason`)
  nonEmptyString(call.reentry_checkpoint, `${label}.reentry_checkpoint`)
  return call
}

/** @param {unknown} value @param {string} label @param {{ missingFieldName?: string | null, allowedMissing?: Set<string> | null }} [options] @returns {string} */
function validateV4NarrativeText(value, label, { missingFieldName = null, allowedMissing = null } = {}) {
  if (allowedMissing !== null && value === RESEARCH_MAINLINE_MISSING_FIELDS_MARKER) {
    return (missingFieldName && allowedMissing.has(missingFieldName)) ? value : fail(`${label} 未獲准寫「沒有」`)
  }
  const text = nonEmptyString(value, label).trim()
  if (text === '無') fail(`${label} 不得寫「無」`)
  if (text === '缺件' || /^缺件[\s：:]*$/u.test(text)) fail(`${label} 寫「缺件」必須帶原因`)
  if (allowedMissing !== null && (text === RESEARCH_MAINLINE_MISSING_FIELDS_MARKER || text === '不詳')) fail(`${label} 不得寫「${text}」`)
  return /** @type {string} */ (value)
}

/** @param {unknown} value @param {string} label @returns {string} */
function validateOwnerApprovedAtStrict(value, label) {
  const text = nonEmptyString(value, label).trim()
  const hm = /^(\d{4}-\d{2}-\d{2}) (\d{2}):(\d{2})$/u.exec(text)
  if (hm) {
    validateResearchMainlineDate(hm[1], label)
    if (Number(hm[2]) > 23 || Number(hm[3]) > 59) fail(`${label} 時間不合法：${text}`)
    return /** @type {string} */ (value)
  }
  const iso = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{3})?(Z|([+-])(\d{2}):(\d{2}))$/u.exec(text)
  if (!iso) return fail(`${label} 必須是含時區的 ISO-8601 timestamp 或 YYYY-MM-DD HH:MM：${text}`)
  validateResearchMainlineDate(iso[1], label)
  if (Number(iso[2]) > 23 || Number(iso[3]) > 59 || Number(iso[4]) > 59) fail(`${label} 時間不合法：${text}`)
  if (iso[5] !== 'Z' && (Number(iso[7]) > 23 || Number(iso[8]) > 59)) fail(`${label} 時區偏移不合法：${text}`)
  return isoTimestamp(text, label)
}

function validateV4Url(value, label) {
  const text = nonEmptyString(value, label).trim()
  let parsed
  try { parsed = new URL(text) } catch { fail(`${label} 必須是合法網址（http:// 或 https://）：${text}`) }
  if (!['http:', 'https:'].includes(parsed.protocol) || !parsed.hostname) {
    fail(`${label} 必須是 http:// 或 https:// 網址：${text}`)
  }
  return value
}

/**
 * @param {unknown} pool
 * @param {string} label
 * @param {{ allowedMissing?: Set<string> | null }} [options]
 * @returns {Map<string, any>}
 */
function validateV4CandidatePool(pool, label, { allowedMissing = null } = {}) {
  if (!Array.isArray(pool) || pool.length < 2) {
    if (allowedMissing !== null) {
      const count = Array.isArray(pool) ? pool.length : 0
      return fail(`${label} 至少要有 2 檔（目前 ${count} 檔，缺 ${2 - count} 檔）`)
    }
    return fail(`${label} 至少要有 2 檔`)
  }
  /** @type {Map<string, any>} */
  const byId = new Map()
  let hasMops = false
  let hasPeer = false
  let hasAllowedMissingDiscovery = false
  for (const [index, row] of pool.entries()) {
    const itemLabel = `${label}[${index}]`
    exactKeys(row, [
      'stock_id',
      'name',
      'market',
      'discovery_source',
      'deep_dived',
      'prior_week_return_pct',
      'decision_reason',
    ], itemLabel)
    const stockId = String(row.stock_id ?? '')
    if (!/^\d{4,6}[A-Z]?$/u.test(stockId)) fail(`${itemLabel}.stock_id 不合法：${stockId}`)
    if (byId.has(stockId)) fail(`${label} 重複 stock_id：${stockId}`)
    ;(allowedMissing !== null ? validateV4NarrativeText : nonEmptyString)(row.name, `${itemLabel}.name`, { allowedMissing })
    if (!['TWSE', 'TPEx'].includes(row.market)) fail(`${itemLabel}.market 必須是 TWSE 或 TPEx`)
    if (allowedMissing !== null && row.discovery_source === RESEARCH_MAINLINE_MISSING_FIELDS_MARKER) {
      if (!allowedMissing.has('discovery_source')) fail(`${itemLabel}.discovery_source 未獲准寫「沒有」`)
      hasAllowedMissingDiscovery = true
    } else {
      const src = allowedMissing !== null
        ? validateV4NarrativeText(row.discovery_source, `${itemLabel}.discovery_source`, { missingFieldName: 'discovery_source', allowedMissing })
        : nonEmptyString(row.discovery_source, `${itemLabel}.discovery_source`)
      if (src.includes('下週有法說或公告')) hasMops = true
      if (src.includes('同一條供應鏈')) hasPeer = true
    }
    if (allowedMissing !== null && row.deep_dived === RESEARCH_MAINLINE_MISSING_FIELDS_MARKER) {
      if (!allowedMissing.has('deep_dived')) fail(`${itemLabel}.deep_dived 未獲准寫「沒有」`)
    } else if (typeof row.deep_dived !== 'boolean') {
      fail(`${itemLabel}.deep_dived 必須是 boolean`)
    }
    if (row.prior_week_return_pct !== null) {
      finiteNumber(row.prior_week_return_pct, `${itemLabel}.prior_week_return_pct`)
    }
    validateV4NarrativeText(row.decision_reason, `${itemLabel}.decision_reason`, { allowedMissing })
    byId.set(stockId, row)
  }
  if ((!hasMops || !hasPeer) && !hasAllowedMissingDiscovery) {
    fail(`${label} 必須同時出現「下週有法說或公告」與「同一條供應鏈」兩種來源`)
  }
  return byId
}

/**
 * @param {any} call
 * @param {string} label
 * @param {{ entryDate: string, exitDate: string, selectionDate: string, calendar: any, poolById: Map<string, any>, allowedMissing?: Set<string> | null }} options
 */
function validateV4StockCall(call, label, { entryDate, exitDate, selectionDate, calendar, poolById, allowedMissing = null }) {
  exactKeys(call, [
    'kind',
    'stock_id',
    'name',
    'market',
    'editorial_label',
    'prior_close_date',
    'prior_close',
    'current_close_date',
    'current_close',
    'prior_week_return_pct',
    'price_lane',
    'selection_reason',
    'current_period_metrics',
    'prior_period_metrics',
    'next_week_catalyst',
    'catalyst_date',
    'catalyst_source_url',
    'peer_comparison',
    'invalidation',
  ], label)
  if (call.kind !== 'STOCK') fail(`${label}.kind 必須是 STOCK`)
  const stockId = String(call.stock_id ?? '')
  if (!/^\d{4,6}[A-Z]?$/u.test(stockId)) fail(`${label}.stock_id 不合法：${stockId}`)
  ;(allowedMissing !== null ? validateV4NarrativeText : nonEmptyString)(call.name, `${label}.name`, { allowedMissing })
  if (!['TWSE', 'TPEx'].includes(call.market)) fail(`${label}.market 必須是 TWSE 或 TPEx`)
  if (call.editorial_label !== 'AMBUSH') fail(`${label}.editorial_label 必須是 AMBUSH`)
  const poolRow = poolById.get(stockId)
  if (!poolRow) fail(`${label} ${stockId} 不在候選池`)
  if (allowedMissing !== null && poolRow.deep_dived === RESEARCH_MAINLINE_MISSING_FIELDS_MARKER) {
    if (!allowedMissing.has('deep_dived')) fail(`${label} ${stockId} 在候選池的 deep_dived 未獲准寫「沒有」`)
  } else if (poolRow.deep_dived !== true) {
    fail(`${label} ${stockId} 在候選池的「完整研究過」必須是「是」`)
  }
  if (poolRow.name !== call.name || poolRow.market !== call.market) {
    fail(`${label} ${stockId} 名稱或市場與候選池不一致`)
  }
  validateResearchMainlineDate(call.prior_close_date, `${label}.prior_close_date`)
  validateResearchMainlineDate(call.current_close_date, `${label}.current_close_date`)
  if (!(call.prior_close_date < call.current_close_date && call.current_close_date <= selectionDate)) {
    fail(`${label} 收盤日期必須滿足 prior_close_date < current_close_date <= selection_date`)
  }
  const priorClose = finiteNumber(call.prior_close, `${label}.prior_close`)
  const currentClose = finiteNumber(call.current_close, `${label}.current_close`)
  if (priorClose <= 0 || currentClose <= 0) fail(`${label} 收盤價必須 > 0`)
  const statedPct = finiteNumber(call.prior_week_return_pct, `${label}.prior_week_return_pct`)
  // 埋伏選股料用未取位漲跌。V4 發行依合約從兩次收盤重算，取六位後才驗分組。
  const recomputedPct = Number((((currentClose / priorClose) - 1) * 100).toFixed(6))
  if (Math.abs(statedPct - recomputedPct) > 0.02 + 1e-9) {
    fail(`${label}.prior_week_return_pct=${statedPct}% 與收盤重算 ${recomputedPct}% 差距超過 0.02 個百分點`)
  }
  if (recomputedPct > 3) {
    fail(`${label} 這週漲幅 ${recomputedPct}% 超過 3%，不得收進偷偷埋伏`)
  }
  const expectedLane = recomputedPct < -3 ? 'REVERSAL' : 'QUIET'
  if (call.price_lane !== expectedLane) {
    fail(`${label}.price_lane=${call.price_lane} 與重算 ${recomputedPct}% 不符，應為 ${expectedLane}`)
  }
  for (const field of ['selection_reason', 'current_period_metrics', 'prior_period_metrics', 'next_week_catalyst', 'peer_comparison', 'invalidation']) {
    validateV4NarrativeText(call[field], `${label}.${field}`, { missingFieldName: ALLOWABLE_MISSING_FIELD_SET.has(field) ? field : null, allowedMissing })
  }
  if (allowedMissing !== null && call.catalyst_date === RESEARCH_MAINLINE_MISSING_FIELDS_MARKER) {
    if (!allowedMissing.has('catalyst_date')) fail(`${label}.catalyst_date 未獲准寫「沒有」`)
  } else {
    validateResearchMainlineDate(call.catalyst_date, `${label}.catalyst_date`)
    if (call.catalyst_date < entryDate || call.catalyst_date > exitDate) {
      fail(`${label}.catalyst_date=${call.catalyst_date} 必須落在下一週交易區間 ${entryDate}..${exitDate}`)
    }
    if (!isResearchMainlineTradingDay(calendar, call.catalyst_date)) {
      fail(`${label}.catalyst_date=${call.catalyst_date} 是休市日，必須是下一週交易日`)
    }
  }
  if (allowedMissing !== null && call.catalyst_source_url === RESEARCH_MAINLINE_MISSING_FIELDS_MARKER) {
    if (!allowedMissing.has('catalyst_source_url')) fail(`${label}.catalyst_source_url 未獲准寫「沒有」`)
  } else {
    validateV4Url(call.catalyst_source_url, `${label}.catalyst_source_url`)
  }
  return call
}

/**
 * @param {any} issuance
 * @param {{ policy?: any, calendar?: any, allowCrossPolicyCorrection?: boolean, missingFieldsAllowed?: string[] | Set<string> | null }} [options]
 */
function validateIssuanceV4(issuance, { policy = null, calendar = null, allowCrossPolicyCorrection = false, missingFieldsAllowed = null } = {}) {
  exactKeys(issuance, [
    'contract_version',
    'strategy_id',
    'episode',
    'cohort_kind',
    'sequence',
    'status',
    'selection_date',
    'issued_at',
    'evidence_as_of',
    'policy_ref',
    'selection_provenance',
    'candidate_pool',
    'execution',
    'calls',
    'source_refs',
    ...(Object.hasOwn(issuance, 'unverified_notes') ? ['unverified_notes'] : []),
  ], 'issuance')
  if (issuance.strategy_id !== RESEARCH_MAINLINE_STRATEGY_ID) {
    fail(`issuance.strategy_id 必須是 ${RESEARCH_MAINLINE_STRATEGY_ID}`)
  }
  const episode = normalizeResearchMainlineEpisode(issuance.episode, 'issuance.episode')
  if (issuance.cohort_kind !== 'WEEKLY') fail('v4 issuance.cohort_kind 必須是 WEEKLY')
  positiveInteger(issuance.sequence, 'issuance.sequence')
  if (issuance.status !== 'FROZEN') fail('issuance.status 必須是 FROZEN')
  validateResearchMainlineDate(issuance.selection_date, 'issuance.selection_date')
  if (researchMainlineWeekday(issuance.selection_date) !== 'Fri') {
    fail('WEEKLY issuance.selection_date 必須是 Friday')
  }
  isoTimestamp(issuance.issued_at, 'issuance.issued_at')
  validateResearchMainlineDate(issuance.evidence_as_of, 'issuance.evidence_as_of')
  if (issuance.evidence_as_of > issuance.selection_date) {
    fail('issuance.evidence_as_of 不得晚於 selection_date')
  }
  validatePolicyRef(issuance.policy_ref, 'issuance.policy_ref')

  exactKeys(issuance.selection_provenance, [
    'picker_channel',
    'picker_model',
    'owner_approved_at',
    'revision',
    'received_at',
    'issued_at_inferred',
    'verifier_tool_sha256',
  ], 'issuance.selection_provenance')
  if (!RESEARCH_MAINLINE_V4_PICKER_CHANNELS.includes(issuance.selection_provenance.picker_channel)) {
    fail(`issuance.selection_provenance.picker_channel 必須是 ${RESEARCH_MAINLINE_V4_PICKER_CHANNELS.join(' 或 ')}`)
  }
  const isCashIssuance = Array.isArray(issuance.calls) && issuance.calls.some((call) => call?.kind === 'CASH')
  const allowedMissing = resolveAuthorizedMissingFieldSet(missingFieldsAllowed, {
    episode,
    allowCrossPolicyCorrection,
    isCash: isCashIssuance,
  })
  ;(allowedMissing !== null ? validateV4NarrativeText : nonEmptyString)(issuance.selection_provenance.picker_model, 'issuance.selection_provenance.picker_model', { allowedMissing })
  const approvedAt = nonEmptyString(issuance.selection_provenance.owner_approved_at, 'issuance.selection_provenance.owner_approved_at').trim()
  // Major 4: Normal Friday issuance rejects '還沒'; old correction backfills may
  // preserve '還沒' because consent is anchored in owner_corrections[].ruling.
  // The EP86 missing-fields backfill path strictly requires a real approval timestamp.
  if (allowedMissing !== null) {
    validateOwnerApprovedAtStrict(issuance.selection_provenance.owner_approved_at, 'issuance.selection_provenance.owner_approved_at')
  } else if (approvedAt === '還沒' && !allowCrossPolicyCorrection) {
    fail('本人說好為「還沒」，不得發行')
  }
  nonNegativeInteger(issuance.selection_provenance.revision, 'issuance.selection_provenance.revision')
  isoTimestamp(issuance.selection_provenance.received_at, 'issuance.selection_provenance.received_at')
  if (typeof issuance.selection_provenance.issued_at_inferred !== 'boolean') {
    fail('issuance.selection_provenance.issued_at_inferred 必須是 boolean')
  }
  if (!allowCrossPolicyCorrection) {
    sha256(issuance.selection_provenance.verifier_tool_sha256, 'issuance.selection_provenance.verifier_tool_sha256')
  } else if (issuance.selection_provenance.verifier_tool_sha256 !== null) {
    sha256(issuance.selection_provenance.verifier_tool_sha256, 'issuance.selection_provenance.verifier_tool_sha256')
  }

  exactKeys(issuance.execution, [
    'entry_date',
    'entry_timing',
    'exit_date',
    'skipped_closed_dates',
    'friday_close_entry_allowed',
  ], 'issuance.execution')
  if (issuance.execution.entry_timing !== 'FIRST_TRADING_DAY_OPEN') {
    fail('v4 issuance.execution.entry_timing 必須是 FIRST_TRADING_DAY_OPEN')
  }
  if (issuance.execution.friday_close_entry_allowed !== false) {
    fail('v4 issuance.execution.friday_close_entry_allowed 必須是 false')
  }
  if (calendar === null) {
    fail('v4 issuance 必須附已驗 TWSE 交易日曆（CALENDAR source_ref 的原始 bytes）')
  }
  assertTradingCalendar(calendar, 'v4 issuance calendar')
  const expected = expectedExecution(issuance, {
    selectionDate: issuance.selection_date,
    entryTiming: 'FIRST_TRADING_DAY_OPEN',
    exitRule: 'LAST_TWSE_TRADING_DAY_OF_WEEK_CLOSE',
    calendar,
  })
  if (issuance.execution.entry_date !== expected.entry_date) {
    fail(`issuance.execution.entry_date 必須是選股週後第一個 TWSE 交易日：${expected.entry_date}(${researchMainlineWeekday(expected.entry_date)})`)
  }
  if (issuance.execution.exit_date !== expected.exit_date) {
    fail(`issuance.execution.exit_date 必須是已驗日曆推導的出場日：${expected.exit_date}`)
  }
  if (!isDeepStrictEqual(issuance.execution.skipped_closed_dates, expected.skipped_closed_dates)) {
    fail(`issuance.execution.skipped_closed_dates 必須 exact 等於日曆推導的休市日：${expected.skipped_closed_dates.join(',') || 'none'}`)
  }

  if (!allowCrossPolicyCorrection) {
    if (issuance.selection_provenance.issued_at_inferred !== false) {
      fail('一般 v4 發行不得使用推定發行時間（issued_at_inferred 必須是 false）')
    }
    if (dateInTaipei(issuance.issued_at, 'issuance.issued_at') !== issuance.selection_date) {
      fail('issuance.issued_at 換算 Asia/Taipei 後必須與 selection_date 同日；不得在週一開盤後補凍結')
    }
    if (issuance.issued_at.slice(0, 10) > issuance.execution.entry_date) {
      fail('issuance.issued_at 不得晚於 entry_date')
    }
  } else {
    if (issuance.selection_provenance.issued_at_inferred !== true) {
      fail('改判補登的 v4 發行必須標明 issued_at_inferred=true')
    }
    const issuedMs = Date.parse(issuance.issued_at)
    const receivedMs = Date.parse(issuance.selection_provenance.received_at)
    if (issuedMs !== receivedMs) {
      fail('改判補登的 issuance.issued_at 必須等於收據收到時間 selection_provenance.received_at')
    }
    const entryOpenMs = Date.parse(`${issuance.execution.entry_date}T09:00:00+08:00`)
    if (issuedMs >= entryOpenMs) {
      fail(`收到時間 ${issuance.issued_at} 必須早於進場日開盤 ${issuance.execution.entry_date}T09:00:00+08:00`)
    }
    const weekStartMs = Date.parse(`${researchMainlineWeekMonday(issuance.selection_date)}T00:00:00+08:00`)
    if (issuedMs < weekStartMs) {
      fail(`收到時間 ${issuance.issued_at} 不得早於選股週週一 ${researchMainlineWeekMonday(issuance.selection_date)}`)
    }
  }

  const poolById = validateV4CandidatePool(issuance.candidate_pool, 'issuance.candidate_pool', { allowedMissing })

  if (!Array.isArray(issuance.calls) || issuance.calls.length < 1) {
    fail('issuance.calls 至少要有一筆 STOCK 或一筆 CASH')
  }
  const stockCalls = issuance.calls.filter((call) => call?.kind === 'STOCK')
  const cashCalls = issuance.calls.filter((call) => call?.kind === 'CASH')
  if (stockCalls.length > 2) fail('每週最多只能凍結 2 檔 STOCK')
  if (cashCalls.length) {
    if (cashCalls.length !== 1 || stockCalls.length || issuance.calls.length !== 1) {
      fail('CASH 必須單獨一筆，不得與 STOCK 混用')
    }
    exactKeys(cashCalls[0], ['kind', 'reason'], 'issuance.calls[0]')
    validateV4NarrativeText(cashCalls[0].reason, 'issuance.calls[0].reason')
  } else {
    const seen = new Set()
    for (const [index, call] of issuance.calls.entries()) {
      validateV4StockCall(call, `issuance.calls[${index}]`, {
        entryDate: issuance.execution.entry_date,
        exitDate: issuance.execution.exit_date,
        selectionDate: issuance.selection_date,
        calendar,
        poolById,
        allowedMissing,
      })
      if (seen.has(String(call.stock_id))) fail(`issuance.calls 重複 stock_id：${call.stock_id}`)
      seen.add(String(call.stock_id))
    }
  }

  validateSourceRefs(issuance.source_refs, 'issuance.source_refs', {
    requiredRoles: [
      'CANDIDATE_REVIEW',
      'BROADCAST_SCRIPT',
      'DELIVERY_RECEIPT',
      'CALENDAR',
      ...(!allowCrossPolicyCorrection ? ['VERIFIER_TOOL', 'AMBUSH_DATA'] : []),
    ],
  })
  const calendarRefs = issuance.source_refs.filter((ref) => ref.role === 'CALENDAR')
  if (calendarRefs.length !== 1) fail('v4 issuance.source_refs 必須精確有 1 筆 CALENDAR')
  const expectedCalendarPath = `${episode}/research-mainline-trading-calendar-${issuance.selection_date}.json`
  if (calendarRefs[0].path !== expectedCalendarPath) fail(`v4 issuance CALENDAR path 必須是 ${expectedCalendarPath}`)
  if (calendarRefs[0].sha256 !== calendar.sha256) fail('v4 issuance CALENDAR sha256 與推導用日曆 bytes 不一致')
  const toolRefs = issuance.source_refs.filter((ref) => ref.role === 'VERIFIER_TOOL')
  if (!allowCrossPolicyCorrection) {
    if (toolRefs.length !== 1) fail('v4 issuance.source_refs 必須精確有 1 筆 VERIFIER_TOOL')
    if (toolRefs[0].sha256 !== issuance.selection_provenance.verifier_tool_sha256) {
      fail('v4 issuance VERIFIER_TOOL sha256 與 selection_provenance.verifier_tool_sha256 不一致')
    }
    const expectedToolPrefix = `${episode}/research-mainline-verifier-tool-`
    if (toolRefs[0].path.startsWith('app-tools/') || toolRefs[0].path.startsWith(`${episode}/research-mainline/`)) {
      fail(`v4 VERIFIER_TOOL 必須釘該集複本，不得直接釘 app-tools/ 或放進 ${episode}/research-mainline/：${toolRefs[0].path}`)
    }
    if (!toolRefs[0].path.startsWith(expectedToolPrefix)) {
      fail(`v4 VERIFIER_TOOL path 必須以 ${expectedToolPrefix} 開頭：${toolRefs[0].path}`)
    }
  } else if (toolRefs.length > 0) {
    if (toolRefs[0].sha256 !== issuance.selection_provenance.verifier_tool_sha256) {
      fail('v4 issuance VERIFIER_TOOL sha256 與 selection_provenance.verifier_tool_sha256 不一致')
    }
    if (toolRefs[0].path.startsWith('app-tools/')) {
      fail(`改判補登的 VERIFIER_TOOL 必須釘改判複本，不得直接釘 app-tools/：${toolRefs[0].path}`)
    }
  }
  for (const ref of issuance.source_refs.filter((item) => item.role === 'AMBUSH_DATA')) {
    if (ref.path.startsWith(`${episode}/research-mainline/`)) {
      fail(`選股料不得放進 ${episode}/research-mainline/：${ref.path}`)
    }
    if (!ref.path.startsWith('data/ambush-data/')) {
      fail(`v4 AMBUSH_DATA source_ref path 必須在 data/ambush-data/ 下：${ref.path}`)
    }
  }
  for (const ref of issuance.source_refs.filter((item) => item.role === 'MARKET')) {
    if (ref.path.startsWith(`${episode}/research-mainline/`)) {
      fail(`官方收盤原檔不得放進 ${episode}/research-mainline/：${ref.path}`)
    }
    if (!new RegExp(`^${episode}/research-mainline-market-`).test(ref.path)) {
      fail(`v4 MARKET source_ref path 必須以 ${episode}/research-mainline-market- 開頭：${ref.path}`)
    }
  }

  if (policy !== null) {
    validateResearchMainlinePolicy(policy)
    if (issuance.policy_ref.version !== policy.policy_version) {
      fail('issuance.policy_ref.version 與 policy.policy_version 不一致')
    }
    if (issuance.execution.entry_timing !== policy.cadence.execution_timing) {
      fail(`issuance.execution.entry_timing=${issuance.execution.entry_timing} 與 policy ${policy.policy_version} 的 ${policy.cadence.execution_timing} 不一致`)
    }
    if (!allowCrossPolicyCorrection) {
      if (policy.contract_version !== RESEARCH_MAINLINE_POLICY_CONTRACT_V4) {
        fail(`一般發行不准將 v4 發行檔配給 ${policy.contract_version}；只允許配 ${RESEARCH_MAINLINE_POLICY_CONTRACT_V4}`)
      }
    } else if (![RESEARCH_MAINLINE_POLICY_CONTRACT_V3, RESEARCH_MAINLINE_POLICY_CONTRACT_V4].includes(policy.contract_version)) {
      fail(`改判補登的 v4 發行檔只允許配 v3 或 v4 policy，實際為 ${policy.contract_version}`)
    }
    if (
      episodeNumber(issuance.episode) < episodeNumber(policy.effective_from.episode)
      || issuance.selection_date < policy.effective_from.selection_date
    ) fail('policy revision 不得套用到 effective_from 之前的 WEEKLY issuance')
  }
  if (Object.hasOwn(issuance, 'unverified_notes')) {
    if (!Array.isArray(issuance.unverified_notes) || issuance.unverified_notes.length === 0) {
      fail('v4 issuance.unverified_notes 若出現必須是非空字串陣列')
    }
    for (const [idx, note] of issuance.unverified_notes.entries()) {
      nonEmptyString(note, `issuance.unverified_notes[${idx}]`)
    }
  }
  assertNoResearchMainlineAuthorityLeak(issuance, 'issuance')
  return issuance
}

/**
 * @param {any} issuance
 * @param {{ policy?: any, calendar?: any, allowCrossPolicyCorrection?: boolean, missingFieldsAllowed?: string[] | Set<string> | null }} [options]
 */
export function validateResearchMainlineIssuance(issuance, { policy = null, calendar = null, allowCrossPolicyCorrection = false, missingFieldsAllowed = null } = {}) {
  if (isObject(issuance) && issuance.contract_version === RESEARCH_MAINLINE_ISSUANCE_CONTRACT_V4) {
    return validateIssuanceV4(issuance, { policy, calendar, allowCrossPolicyCorrection, missingFieldsAllowed })
  }
  if (missingFieldsAllowed !== null && missingFieldsAllowed !== undefined) {
    fail('missing_fields_allowed 只適用於 v4 發行檔')
  }
  exactKeys(issuance, [
    'contract_version',
    'strategy_id',
    'episode',
    'cohort_kind',
    'sequence',
    'status',
    'selection_date',
    'issued_at',
    'evidence_as_of',
    'policy_ref',
    'execution',
    'calls',
    'source_refs',
  ], 'issuance')
  if (![RESEARCH_MAINLINE_ISSUANCE_CONTRACT, RESEARCH_MAINLINE_ISSUANCE_CONTRACT_V2, RESEARCH_MAINLINE_ISSUANCE_CONTRACT_V3].includes(issuance.contract_version)) {
    fail('issuance.contract_version 必須是已知的 v1/v2/v3')
  }
  const firstTradingDay = issuance.contract_version !== RESEARCH_MAINLINE_ISSUANCE_CONTRACT
  const lastTradingDayExit = issuance.contract_version === RESEARCH_MAINLINE_ISSUANCE_CONTRACT_V3
  if (issuance.strategy_id !== RESEARCH_MAINLINE_STRATEGY_ID) {
    fail(`issuance.strategy_id 必須是 ${RESEARCH_MAINLINE_STRATEGY_ID}`)
  }
  const episode = normalizeResearchMainlineEpisode(issuance.episode, 'issuance.episode')
  if (!['PILOT', 'WEEKLY'].includes(issuance.cohort_kind)) {
    fail('issuance.cohort_kind 必須是 PILOT 或 WEEKLY')
  }
  if (issuance.cohort_kind === 'PILOT') {
    if (episode !== 'ep50' || issuance.sequence !== 0) fail('PILOT 只能是 ep50 sequence=0')
  } else {
    positiveInteger(issuance.sequence, 'issuance.sequence')
  }
  if (issuance.status !== 'FROZEN') fail('issuance.status 必須是 FROZEN')
  validateResearchMainlineDate(issuance.selection_date, 'issuance.selection_date')
  if (issuance.cohort_kind === 'PILOT' && issuance.selection_date !== '2026-08-30') {
    fail('EP50 PILOT selection_date 必須是 2026-08-30(Sun)')
  }
  if (issuance.cohort_kind === 'WEEKLY' && researchMainlineWeekday(issuance.selection_date) !== 'Fri') {
    fail('WEEKLY issuance.selection_date 必須是 Friday')
  }
  isoTimestamp(issuance.issued_at, 'issuance.issued_at')
  if (dateInTaipei(issuance.issued_at, 'issuance.issued_at') !== issuance.selection_date) {
    fail('issuance.issued_at 換算 Asia/Taipei 後必須與 selection_date 同日；不得在週一開盤後補凍結')
  }
  validateResearchMainlineDate(issuance.evidence_as_of, 'issuance.evidence_as_of')
  if (issuance.evidence_as_of > issuance.selection_date) {
    fail('issuance.evidence_as_of 不得晚於 selection_date')
  }
  validatePolicyRef(issuance.policy_ref, 'issuance.policy_ref')

  if (firstTradingDay) {
    exactKeys(issuance.execution, [
      'entry_date',
      'entry_timing',
      'exit_date',
      'skipped_closed_dates',
      'friday_close_entry_allowed',
    ], 'issuance.execution')
    if (issuance.cohort_kind !== 'WEEKLY') fail('v2 issuance 只適用 WEEKLY；EP50 PILOT 維持 v1')
    if (issuance.execution.entry_timing !== 'FIRST_TRADING_DAY_OPEN') {
      fail('v2 issuance.execution.entry_timing 必須是 FIRST_TRADING_DAY_OPEN')
    }
    if (issuance.execution.friday_close_entry_allowed !== false) {
      fail('issuance.execution.friday_close_entry_allowed 必須是 false')
    }
    if (calendar === null) {
      fail('v2 issuance 必須附已驗 TWSE 交易日曆（CALENDAR source_ref 的原始 bytes）；不能只驗 schema')
    }
    assertTradingCalendar(calendar, 'v2 issuance calendar')
    const expected = expectedExecution(issuance, {
      selectionDate: issuance.selection_date,
      entryTiming: 'FIRST_TRADING_DAY_OPEN',
      exitRule: lastTradingDayExit ? 'LAST_TWSE_TRADING_DAY_OF_WEEK_CLOSE' : 'SAME_WEEK_FRIDAY_CLOSE',
      calendar,
    })
    if (issuance.execution.entry_date !== expected.entry_date) {
      fail(`issuance.execution.entry_date 必須是選股週後第一個 TWSE 交易日：${expected.entry_date}(${researchMainlineWeekday(expected.entry_date)})`)
    }
    if (issuance.execution.exit_date !== expected.exit_date) {
      fail(`issuance.execution.exit_date 必須是已驗日曆推導的出場日：${expected.exit_date}`)
    }
    if (!isDeepStrictEqual(issuance.execution.skipped_closed_dates, expected.skipped_closed_dates)) {
      fail(`issuance.execution.skipped_closed_dates 必須 exact 等於日曆推導的休市日：${expected.skipped_closed_dates.join(',') || 'none'}`)
    }
  } else {
    exactKeys(issuance.execution, [
      'entry_date',
      'entry_timing',
      'friday_close_entry_allowed',
    ], 'issuance.execution')
    validateResearchMainlineDate(issuance.execution.entry_date, 'issuance.execution.entry_date')
    if (researchMainlineWeekday(issuance.execution.entry_date) !== 'Mon') {
      fail('issuance.execution.entry_date 必須是 Monday')
    }
    const expectedMonday = nextMondayAfter(issuance.selection_date)
    if (issuance.execution.entry_date !== expectedMonday) {
      fail(`issuance.execution.entry_date 必須是 selection_date 後第一個 Monday：${expectedMonday}`)
    }
    if (issuance.cohort_kind === 'PILOT' && issuance.execution.entry_date !== '2026-08-31') {
      fail('EP50 PILOT entry_date 必須是 2026-08-31(Mon)')
    }
    if (issuance.execution.entry_timing !== 'MONDAY_OPEN') {
      fail('issuance.execution.entry_timing 必須是 MONDAY_OPEN')
    }
    if (issuance.execution.friday_close_entry_allowed !== false) {
      fail('issuance.execution.friday_close_entry_allowed 必須是 false')
    }
  }
  if (issuance.issued_at.slice(0, 10) > issuance.execution.entry_date) {
    fail(firstTradingDay ? 'issuance.issued_at 不得晚於 entry_date' : 'issuance.issued_at 不得晚於 Monday entry_date')
  }

  if (!Array.isArray(issuance.calls) || issuance.calls.length < 1) {
    fail('issuance.calls 至少要有一筆 STOCK 或一筆 CASH')
  }
  const stockCalls = issuance.calls.filter((call) => call?.kind === 'STOCK')
  const cashCalls = issuance.calls.filter((call) => call?.kind === 'CASH')
  if (stockCalls.length > 2) fail('每週最多只能凍結 2 檔 STOCK')
  if (cashCalls.length) {
    if (cashCalls.length !== 1 || stockCalls.length || issuance.calls.length !== 1) {
      fail('CASH 必須單獨一筆，不得與 STOCK 混用')
    }
    validateCashCall(cashCalls[0], 'issuance.calls[0]')
  } else {
    const seen = new Set()
    for (const [index, call] of issuance.calls.entries()) {
      validateStockCall(call, `issuance.calls[${index}]`, {
        entryDate: issuance.execution.entry_date,
        exitDate: firstTradingDay ? issuance.execution.exit_date : researchMainlineWeekFriday(issuance.execution.entry_date),
      })
      if (seen.has(String(call.stock_id))) fail(`issuance.calls 重複 stock_id：${call.stock_id}`)
      seen.add(String(call.stock_id))
    }
  }
  validateSourceRefs(issuance.source_refs, 'issuance.source_refs', {
    requiredRoles: [
      ...(stockCalls.length
        ? ['MAINLINE', 'UNIVERSE', 'CATALYST', 'PEER', 'MARKET', 'CODEX_MEMO', 'CLAUDE_MEMO', 'MUTUAL_REVIEW']
        : ['MAINLINE', 'UNIVERSE', 'CODEX_MEMO', 'CLAUDE_MEMO', 'MUTUAL_REVIEW']),
      ...(firstTradingDay ? ['CALENDAR'] : []),
    ],
  })
  const calendarRefs = issuance.source_refs.filter((ref) => ref.role === 'CALENDAR')
  if (!firstTradingDay && calendarRefs.length) fail('v1 issuance 不得宣告 CALENDAR；週一進場不靠日曆推導')
  if (firstTradingDay) {
    if (calendarRefs.length !== 1) fail('v2 issuance.source_refs 必須精確有 1 筆 CALENDAR')
    const expectedCalendarPath = `${episode}/research-mainline-trading-calendar-${issuance.selection_date}.json`
    if (calendarRefs[0].path !== expectedCalendarPath) fail(`v2 issuance CALENDAR path 必須是 ${expectedCalendarPath}`)
    if (calendarRefs[0].sha256 !== calendar.sha256) fail('v2 issuance CALENDAR sha256 與推導用日曆 bytes 不一致')
  }
  if (issuance.source_refs.filter((ref) => ref.role === 'UNIVERSE').length !== 1) {
    fail('issuance.source_refs 必須精確有 1 筆 UNIVERSE')
  }
  const universeRef = issuance.source_refs.find((ref) => ref.role === 'UNIVERSE')
  const expectedUniversePath = `${episode}/research-mainline-candidate-universe-${issuance.selection_date}.json`
  if (universeRef.path !== expectedUniversePath) {
    fail(`issuance UNIVERSE path 必須是 ${expectedUniversePath}`)
  }

  if (policy !== null) {
    validateResearchMainlinePolicy(policy)
    if (issuance.policy_ref.version !== policy.policy_version) {
      fail('issuance.policy_ref.version 與 policy.policy_version 不一致')
    }
    if (issuance.execution.entry_timing !== policy.cadence.execution_timing) {
      fail(`issuance.execution.entry_timing=${issuance.execution.entry_timing} 與 policy ${policy.policy_version} 的 ${policy.cadence.execution_timing} 不一致`)
    }
    const expectedContract = policy.contract_version === RESEARCH_MAINLINE_POLICY_CONTRACT_V3
      ? RESEARCH_MAINLINE_ISSUANCE_CONTRACT_V3
      : policy.contract_version === RESEARCH_MAINLINE_POLICY_CONTRACT_V2
        ? RESEARCH_MAINLINE_ISSUANCE_CONTRACT_V2
        : RESEARCH_MAINLINE_ISSUANCE_CONTRACT
    if (issuance.contract_version !== expectedContract) fail('issuance.contract_version 與當版 policy 不一致')
    if (issuance.cohort_kind === 'WEEKLY') {
      if (
        episodeNumber(issuance.episode) < episodeNumber(policy.effective_from.episode)
        || issuance.selection_date < policy.effective_from.selection_date
      ) fail('policy revision 不得套用到 effective_from 之前的 WEEKLY issuance')
    }
  }
  assertNoResearchMainlineAuthorityLeak(issuance, 'issuance')
  return issuance
}

export function deriveResearchMainlineVerdict(returnPct) {
  const value = finiteNumber(returnPct, 'return_pct')
  if (value >= 20) return '大中'
  if (value > 10) return '中'
  if (value >= 5) return '平手'
  return '失準'
}

function validateSettlementWindow(value, label, { policyVersionKnown = false, lastTradingDayExit = false } = {}) {
  exactKeys(value, ['entry_date', 'exit_date', 'entry_price_basis', 'exit_price_basis'], label)
  validateResearchMainlineDate(value.entry_date, `${label}.entry_date`)
  validateResearchMainlineDate(value.exit_date, `${label}.exit_date`)
  // 精確進出日由 issuance 及其官方日曆驗證；v3 允許只有 Friday 開市時同日開收盤。
  if (!['Mon', 'Tue', 'Wed', 'Thu', 'Fri'].includes(researchMainlineWeekday(value.entry_date))) {
    fail(`${label}.entry_date 必須是週內交易日`)
  }
  if (!['Mon', 'Tue', 'Wed', 'Thu', 'Fri'].includes(researchMainlineWeekday(value.exit_date))) {
    fail(lastTradingDayExit ? `${label}.exit_date 必須是週內交易日` : `${label}.exit_date 必須是 Friday 或已驗日曆的最後交易日`)
  }
  if (policyVersionKnown && !lastTradingDayExit && researchMainlineWeekday(value.exit_date) !== 'Fri') {
    fail(`${label}.exit_date 必須是 Friday`)
  }
  if (value.entry_date > value.exit_date) fail(`${label}.entry_date 不得晚於 exit_date`)
  if (policyVersionKnown && !lastTradingDayExit && value.entry_date === value.exit_date) {
    fail(`${label}.entry_date 必須早於 exit_date`)
  }
  const expectedFriday = researchMainlineWeekFriday(value.entry_date)
  if (value.exit_date > expectedFriday) {
    fail(`${label}.exit_date 不得晚於 entry 同週 Friday：${expectedFriday}`)
  }
  if (value.entry_price_basis !== 'OPEN') fail(`${label}.entry_price_basis 必須是 OPEN`)
  if (value.exit_price_basis !== 'CLOSE') fail(`${label}.exit_price_basis 必須是 CLOSE`)
}

export function assertNoIssuanceTerminalTiming({ episode, airDate, selectionDate, settlement }) {
  if (!settlement || settlement.issuance_ref !== null) return
  const sourceDate = Number(episode.slice(2)) >= 58 ? selectionDate : airDate
  const cutoff = Date.parse(`${sourceDate}T23:59:59.999+08:00`)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(sourceDate ?? '') || !Number.isFinite(cutoff)) {
    fail(`${episode} 缺合法 index selection_date，不能驗證研究主線漏發截止`)
  }
  if (Number(episode.slice(2)) >= 58
    && (airDate !== sourceDate || new Date(`${sourceDate}T00:00:00Z`).getUTCDay() !== 5)) {
    fail(`${episode} registry air_date 與 index selection_date／星期五不一致；不能移動漏發截止`)
  }
  if (settlement.status === 'MISSED_ISSUANCE') {
    const settledAt = Date.parse(settlement.settled_at)
    if (Date.now() <= cutoff || !Number.isFinite(settledAt) || settledAt <= cutoff || settledAt > Date.now()) {
      fail(`${episode} MISSED_ISSUANCE 必須在當集 23:59:59.999 台北截止後真實登記；不能倒填或提前解鎖卡片`)
    }
  } else if (Number(episode.slice(2)) >= 58 && ['VOID_CALENDAR', 'VOID_SOURCE'].includes(settlement.status)) {
    fail(`${episode} 無 issuance 的 ${settlement.status} 尚無具來源證據的 writer，不得作為發行替代`)
  }
}

/**
 * @param {any} settlement
 * @param {{ issuance?: any, priceEvidence?: any, calendar?: any, allowCrossPolicyCorrection?: boolean, missingFieldsAllowed?: string[] | Set<string> | null }} [options]
 */
export function validateResearchMainlineSettlement(settlement, {
  issuance = null,
  priceEvidence = null,
  calendar = null,
  allowCrossPolicyCorrection = false,
  missingFieldsAllowed = null,
} = {}) {
  exactKeys(settlement, [
    'contract_version',
    'strategy_id',
    'episode',
    'cohort_kind',
    'sequence',
    'settled_at',
    'issuance_ref',
    'price_evidence_ref',
    'status',
    'window',
    'results',
    'reason',
    'source_refs',
  ], 'settlement')
  if (settlement.contract_version !== RESEARCH_MAINLINE_SETTLEMENT_CONTRACT) {
    fail(`settlement.contract_version 必須是 ${RESEARCH_MAINLINE_SETTLEMENT_CONTRACT}`)
  }
  if (settlement.strategy_id !== RESEARCH_MAINLINE_STRATEGY_ID) {
    fail(`settlement.strategy_id 必須是 ${RESEARCH_MAINLINE_STRATEGY_ID}`)
  }
  normalizeResearchMainlineEpisode(settlement.episode, 'settlement.episode')
  if (!['PILOT', 'WEEKLY'].includes(settlement.cohort_kind)) fail('settlement.cohort_kind 不合法')
  if (settlement.cohort_kind === 'PILOT') {
    if (settlement.episode !== 'ep50' || settlement.sequence !== 0) fail('PILOT settlement 只能是 ep50 sequence=0')
  } else positiveInteger(settlement.sequence, 'settlement.sequence')
  isoTimestamp(settlement.settled_at, 'settlement.settled_at')
  if (!SETTLEMENT_STATUSES.includes(settlement.status)) {
    fail(`settlement.status 不合法：${settlement.status ?? '(missing)'}`)
  }
  if (!Array.isArray(settlement.results)) fail('settlement.results 必須是 array')

  const noIssuanceProcessStatus = settlement.issuance_ref === null
    && ['MISSED_ISSUANCE', 'VOID_CALENDAR', 'VOID_SOURCE'].includes(settlement.status)
  if (settlement.status === 'MISSED_ISSUANCE' && settlement.issuance_ref !== null) {
    fail('MISSED_ISSUANCE.issuance_ref 必須是 null')
  }
  if (noIssuanceProcessStatus) {
    if (settlement.price_evidence_ref !== null) fail(`${settlement.status}.price_evidence_ref 必須是 null`)
    if (settlement.window !== null) fail(`${settlement.status}.window 必須是 null`)
    if (settlement.results.length) fail(`${settlement.status}.results 必須為空`)
    nonEmptyString(settlement.reason, 'settlement.reason')
    if (issuance !== null) fail(`${settlement.status} 無 issuance 版本不得綁定 issuance；它與 CASH 完全不同`)
  } else {
    if (settlement.issuance_ref === null) fail(`${settlement.status}.issuance_ref 不得是 null`)
    validateArtifactRef(settlement.issuance_ref, 'settlement.issuance_ref')
    validateSettlementWindow(settlement.window, 'settlement.window', {
      policyVersionKnown: issuance !== null,
      lastTradingDayExit: [RESEARCH_MAINLINE_ISSUANCE_CONTRACT_V3, RESEARCH_MAINLINE_ISSUANCE_CONTRACT_V4].includes(issuance?.contract_version),
    })
    if (issuance === null) {
      // Pure schema validation is allowed; CLI/bundle validation always supplies the issuance.
    } else {
      validateResearchMainlineIssuance(issuance, { calendar, allowCrossPolicyCorrection, missingFieldsAllowed })
      if (
        settlement.episode !== issuance.episode
        || settlement.cohort_kind !== issuance.cohort_kind
        || settlement.sequence !== issuance.sequence
      ) fail('settlement episode/cohort_kind/sequence 與 issuance 不一致')
      if (settlement.window.entry_date !== issuance.execution.entry_date) {
        fail('settlement.window.entry_date 與 issuance.execution.entry_date 不一致')
      }
      const expectedExit = issuance.contract_version === RESEARCH_MAINLINE_ISSUANCE_CONTRACT
        ? researchMainlineWeekFriday(issuance.execution.entry_date)
        : issuance.execution.exit_date
      if (settlement.window.exit_date !== expectedExit) fail('settlement.window.exit_date 與 issuance 的政策出場日不一致')
    }
  }

  if (settlement.status === 'CLOSED_POSITIONS') {
    const entryLabel = researchMainlineWeekday(settlement.window.entry_date) === 'Mon' ? 'Monday' : 'first-trading-day'
    if (settlement.price_evidence_ref === null) fail('CLOSED_POSITIONS.price_evidence_ref 不得是 null')
    validateArtifactRef(settlement.price_evidence_ref, 'settlement.price_evidence_ref')
    if (settlement.reason !== null) fail('CLOSED_POSITIONS.reason 必須是 null')
    if (!settlement.results.length) fail('CLOSED_POSITIONS.results 不得為空')
    const seen = new Set()
    for (const [index, result] of settlement.results.entries()) {
      const label = `settlement.results[${index}]`
      exactKeys(result, [
        'stock_id',
        'entry_price',
        'entry_price_source',
        'exit_price',
        'exit_price_source',
        'adjustment',
        'return_pct',
        'verdict',
      ], label)
      if (!/^\d{4,6}[A-Z]?$/u.test(String(result.stock_id ?? ''))) fail(`${label}.stock_id 不合法`)
      if (seen.has(String(result.stock_id))) fail(`settlement.results 重複 stock_id：${result.stock_id}`)
      seen.add(String(result.stock_id))
      if (finiteNumber(result.entry_price, `${label}.entry_price`) <= 0) fail(`${label}.entry_price 必須 > 0`)
      if (finiteNumber(result.exit_price, `${label}.exit_price`) <= 0) fail(`${label}.exit_price 必須 > 0`)
      exactKeys(result.entry_price_source, ['date', 'field'], `${label}.entry_price_source`)
      exactKeys(result.exit_price_source, ['date', 'field'], `${label}.exit_price_source`)
      if (
        result.entry_price_source.date !== settlement.window.entry_date
        || result.entry_price_source.field !== 'open'
      ) fail(`${label}.entry_price_source 必須 exact 綁定 window ${entryLabel} open`)
      if (
        result.exit_price_source.date !== settlement.window.exit_date
        || result.exit_price_source.field !== 'close'
      ) fail(`${label}.exit_price_source 必須 exact 綁定 window Friday close`)
      if (priceEvidence !== null) {
        if (
          typeof priceEvidence.resolve !== 'function'
          || !isDeepStrictEqual(priceEvidence.artifact_ref, settlement.price_evidence_ref)
        ) fail('priceEvidence 必須是 settlement.price_evidence_ref 已驗 bytes 的 resolver')
        const officialEntry = finiteNumber(
          priceEvidence.resolve({
            stock_id: String(result.stock_id),
            date: result.entry_price_source.date,
            field: result.entry_price_source.field,
          }),
          `${label}.entry_price_source official value`,
        )
        const officialExit = finiteNumber(
          priceEvidence.resolve({
            stock_id: String(result.stock_id),
            date: result.exit_price_source.date,
            field: result.exit_price_source.field,
          }),
          `${label}.exit_price_source official value`,
        )
        if (Math.abs(officialEntry - result.entry_price) > 1e-6) {
          fail(`${label}.entry_price 與已驗官方 ${entryLabel} open 不一致`)
        }
        if (Math.abs(officialExit - result.exit_price) > 1e-6) {
          fail(`${label}.exit_price 與已驗官方 Friday close 不一致`)
        }
      }
      exactKeys(result.adjustment, [
        'cash_distribution_per_entry_share',
        'exit_share_factor',
        'evidence',
      ], `${label}.adjustment`)
      const cashDistribution = finiteNumber(
        result.adjustment.cash_distribution_per_entry_share,
        `${label}.adjustment.cash_distribution_per_entry_share`,
      )
      if (cashDistribution < 0) fail(`${label}.adjustment.cash_distribution_per_entry_share 必須 >= 0`)
      const exitShareFactor = finiteNumber(
        result.adjustment.exit_share_factor,
        `${label}.adjustment.exit_share_factor`,
      )
      if (exitShareFactor <= 0) fail(`${label}.adjustment.exit_share_factor 必須 > 0`)
      nonEmptyString(result.adjustment.evidence, `${label}.adjustment.evidence`)
      const rawComputedReturn = (
        ((result.exit_price * exitShareFactor + cashDistribution) / result.entry_price) - 1
      ) * 100
      const computedReturn = Number(rawComputedReturn.toFixed(10))
      const statedReturn = finiteNumber(result.return_pct, `${label}.return_pct`)
      if (Math.abs(statedReturn - computedReturn) > 1e-6) {
        fail(`${label}.return_pct 必須由價格與 adjustment 重算：expected=${computedReturn} actual=${statedReturn}`)
      }
      const expected = deriveResearchMainlineVerdict(computedReturn)
      if (result.verdict !== expected) fail(`${label}.verdict 邊界錯誤：${result.return_pct} 應為 ${expected}`)
    }
    if (issuance !== null) {
      const expectedIds = issuance.calls.filter((call) => call.kind === 'STOCK').map((call) => String(call.stock_id)).sort()
      const actualIds = settlement.results.map((result) => String(result.stock_id)).sort()
      if (!isDeepStrictEqual(actualIds, expectedIds)) fail('CLOSED_POSITIONS.results 必須精確覆蓋 issuance STOCK roster')
    }
  } else {
    if (settlement.price_evidence_ref !== null) fail(`${settlement.status}.price_evidence_ref 必須是 null`)
    if (settlement.results.length) fail(`${settlement.status}.results 必須為空`)
    nonEmptyString(settlement.reason, 'settlement.reason')
  }
  if (settlement.status === 'CLOSED_CASH' && issuance !== null) {
    if (issuance.calls.length !== 1 || issuance.calls[0].kind !== 'CASH') {
      fail('CLOSED_CASH 只能結算一筆 CASH issuance，不得當成 MISSED 或失準')
    }
  }
  if (settlement.status === 'CLOSED_POSITIONS' && issuance !== null) {
    if (issuance.calls.some((call) => call.kind !== 'STOCK')) fail('CLOSED_POSITIONS 只能結算 STOCK issuance')
  }
  if (['VOID_CALENDAR', 'VOID_SOURCE'].includes(settlement.status) && issuance === null) {
    // Reference existence is enforced by the CLI; schema validation remains context-free.
  }
  validateSourceRefs(settlement.source_refs, 'settlement.source_refs', {
    requiredRoles: settlement.status === 'CLOSED_POSITIONS' ? ['MARKET'] : [],
  })
  if (settlement.status === 'CLOSED_POSITIONS') {
    const marketRefs = settlement.source_refs.filter((ref) => ref.role === 'MARKET')
    if (marketRefs.length !== 1 || !isDeepStrictEqual(
      { path: marketRefs[0].path, sha256: marketRefs[0].sha256 },
      settlement.price_evidence_ref,
    )) fail('CLOSED_POSITIONS MARKET source_ref 必須 exact 等於 price_evidence_ref')
  }
  assertNoResearchMainlineAuthorityLeak(settlement, 'settlement')
  return settlement
}

function validateIndexEntry(entry, index) {
  const label = `index.entries[${index}]`
  exactKeys(entry, [
    'episode',
    'cohort_kind',
    'sequence',
    'selection_date',
    'issuance_ref',
    'settlement_ref',
  ], label)
  const episode = normalizeResearchMainlineEpisode(entry.episode, `${label}.episode`)
  if (!['PILOT', 'WEEKLY'].includes(entry.cohort_kind)) fail(`${label}.cohort_kind 不合法`)
  if (entry.cohort_kind === 'PILOT') {
    if (episode !== 'ep50' || entry.sequence !== 0) fail(`${label} PILOT 只能是 ep50 sequence=0`)
  } else {
    positiveInteger(entry.sequence, `${label}.sequence`)
    if (researchMainlineWeekday(entry.selection_date) !== 'Fri') fail(`${label}.selection_date 必須是 Friday`)
  }
  validateResearchMainlineDate(entry.selection_date, `${label}.selection_date`)
  if (entry.issuance_ref !== null) {
    validateArtifactRef(entry.issuance_ref, `${label}.issuance_ref`)
    if (!entry.issuance_ref.path.startsWith(`${episode}/`)) {
      fail(`${label}.issuance_ref.path 必須位於 ${episode}/`)
    }
  }
  if (entry.settlement_ref !== null) validateArtifactRef(entry.settlement_ref, `${label}.settlement_ref`)
  if (entry.issuance_ref === null && entry.settlement_ref === null) {
    fail(`${label} issuance_ref 與 settlement_ref 不得同時為 null`)
  }
  return entry
}

export const CORRECTION_DIR = 'data/strategy-evaluation/research-mainline-owner-corrections'

export function correctionPaths(position) {
  const dir = `${CORRECTION_DIR}/${String(position + 1).padStart(6, '0')}`
  return {
    dir,
    receipt: dir + '/receipt.json',
    issuance: dir + '/issuance.json',
    settlement: dir + '/settlement.json',
    lock: dir + '/definition-lock.json',
    scan: dir + '/reveal-scan-contract.json',
    daily: dir + '/reveal-daily.json',
    publishedPicks: dir + '/published-picks.md',
  }
}

// Project refs without mutating the ledger that writers will append to.
export function effectiveMainlineEntries(index, asOf = Infinity) {
  const latest = new Map()
  for (const row of index.owner_corrections ?? []) {
    if (Date.parse(row.recorded_at) <= asOf) latest.set(row.episode, row)
  }
  return index.entries.map(entry => {
    const row = latest.get(entry.episode)
    return row ? { ...entry, issuance_ref: row.issuance_ref, settlement_ref: row.settlement_ref } : entry
  })
}

function validateCorrections(index, previous) {
  const rows = Object.hasOwn(index, 'owner_corrections') ? index.owner_corrections : []
  if (!Array.isArray(rows)) fail('index.owner_corrections 必須是 array')
  const prior = previous?.owner_corrections ?? []
  if (!isDeepStrictEqual(rows.slice(0, prior.length), prior)) fail('owner_corrections 只能追加，不得刪改')
  const current = new Map(index.entries.map(entry => [entry.episode, entry]))
  let last = -Infinity
  for (const [i, row] of rows.entries()) {
    const label = `owner_corrections[${i}]`
    const hasPublishedPicks = Object.hasOwn(row, 'published_picks_ref')
    const hasReceivedReview = Object.hasOwn(row, 'received_review_ref')
    const hasPublishedCodeCheck = Object.hasOwn(row, 'published_picks_code_check')
    const missingBackfillKeys = [
      'missing_fields_allowed',
      'backfill_kind',
      'received_original_ref',
      'broadcast_card_ref',
      'published_audio_metadata_ref',
    ]
    const hasAnyMissingBackfill = missingBackfillKeys.some((key) => Object.hasOwn(row, key))
    exactKeys(row, [
      'episode', 'sequence', 'replaces_settlement_ref', 'issuance_ref', 'settlement_ref',
      'status', 'ruling', 'recorded_at', 'issuance_produced_at', 'issued_at_simulated',
      ...(hasPublishedPicks ? ['published_picks_ref'] : []),
      ...(hasReceivedReview ? ['received_review_ref'] : []),
      ...(hasPublishedCodeCheck ? ['published_picks_code_check'] : []),
      ...(hasAnyMissingBackfill ? missingBackfillKeys : []),
    ], label)
    if (hasAnyMissingBackfill) {
      validateMissingFieldsCorrectionRowEligibility(row, label)
      /** @type {Set<string>} */
      const evidencePathSet = new Set()
      for (const evLabel of ['received_original_ref', 'broadcast_card_ref', 'published_audio_metadata_ref']) {
        validateArtifactRef(row[evLabel], `${label}.${evLabel}`)
        const normalized = row[evLabel].path.split('/').filter((part) => part && part !== '.').join('/')
        if (normalized !== row[evLabel].path) fail(`${label}.${evLabel}.path 必須是正規化相對路徑：${row[evLabel].path}`)
        evidencePathSet.add(normalized)
      }
      if (evidencePathSet.size !== 3) fail(`${label} 三份證據路徑必須互不相同`)
    }
    if (hasPublishedPicks !== hasReceivedReview) {
      fail(`${label} published_picks_ref 與 received_review_ref 必須同時出現`)
    }
    if (hasPublishedCodeCheck) {
      if (!hasPublishedPicks) {
        fail(`${label} published_picks_code_check 只能與 published_picks_ref 同時出現`)
      }
      if (!['MATCHED', 'UNVERIFIED_FREEFORM'].includes(row.published_picks_code_check)) {
        fail(`${label}.published_picks_code_check 必須是 MATCHED 或 UNVERIFIED_FREEFORM`)
      }
    }
    const entry = current.get(row.episode)
    if (!entry?.settlement_ref || entry.sequence !== row.sequence || entry.cohort_kind !== 'WEEKLY') {
      fail(`${label} 找不到已結算 WEEKLY entry`)
    }
    if (!CLOSED_SETTLEMENT_STATUSES.includes(row.status)) {
      fail(`${label}.status 只支援 ${CLOSED_SETTLEMENT_STATUSES.join(' 或 ')}`)
    }
    if (!isDeepStrictEqual(row.replaces_settlement_ref, entry.settlement_ref)) fail(`${label}.replaces_settlement_ref 與現行結算不符`)
    const paths = correctionPaths(i)
    for (const kind of ['issuance', 'settlement']) {
      const ref = row[kind + '_ref']
      validateArtifactRef(ref, label + '.' + kind + '_ref')
      if (ref.path !== paths[kind] || ref.path === entry.settlement_ref.path) fail(`${label} 必須使用新的 ${kind} 檔`)
    }
    if (hasPublishedPicks) {
      validateArtifactRef(row.published_picks_ref, `${label}.published_picks_ref`)
      validateArtifactRef(row.received_review_ref, `${label}.received_review_ref`)
      if (row.published_picks_ref.path !== paths.publishedPicks) {
        fail(`${label}.published_picks_ref.path 必須是 ${paths.publishedPicks}`)
      }
    }
    validateOwnerRuling(row.ruling, label + '.ruling')
    const date = dateInTaipei(row.recorded_at, label + '.recorded_at')
    validateResearchMainlineDate(row.recorded_at.slice(0, 10), label + '.recorded_at')
    const recorded = Date.parse(row.recorded_at)
    const produced = Date.parse(isoTimestamp(row.issuance_produced_at, label + '.issuance_produced_at'))
    validateResearchMainlineDate(row.issuance_produced_at.slice(0, 10), label + '.issuance_produced_at')
    if (typeof row.issued_at_simulated !== 'boolean') fail(`${label}.issued_at_simulated 必須是 boolean`)
    const producedMinDate = researchMainlineWeekMonday(entry.selection_date)
    if (recorded <= last || recorded > Date.now() || produced > recorded || date < row.ruling.date
      || (entry.correction && (row.ruling.date < entry.correction.ruling.date
        || produced < Date.parse(entry.correction.issuance_produced_at)))
      || row.ruling.date < entry.selection_date || dateInTaipei(row.issuance_produced_at, label) < producedMinDate) {
      fail(`${label} 更正時間倒退、早於裁決或超前`)
    }
    last = recorded
    current.set(row.episode, { ...entry, settlement_ref: row.settlement_ref, correction: row })
  }
}

export function validateResearchMainlineIndex(index, { previous = null } = {}) {
  exactKeys(index, [
    'contract_version',
    'strategy_id',
    'active_policy_ref',
    'entries',
    'reviews',
    ...(Object.hasOwn(index ?? {}, 'owner_corrections') ? ['owner_corrections'] : []),
  ], 'index')
  if (index.contract_version !== RESEARCH_MAINLINE_INDEX_CONTRACT) {
    fail(`index.contract_version 必須是 ${RESEARCH_MAINLINE_INDEX_CONTRACT}`)
  }
  if (index.strategy_id !== RESEARCH_MAINLINE_STRATEGY_ID) {
    fail(`index.strategy_id 必須是 ${RESEARCH_MAINLINE_STRATEGY_ID}`)
  }
  validatePolicyRef(index.active_policy_ref, 'index.active_policy_ref')
  if (!Array.isArray(index.entries)) fail('index.entries 必須是 array')
  if (!Array.isArray(index.reviews)) fail('index.reviews 必須是 array')
  const episodes = new Set()
  const weeklySequences = []
  let pilotCount = 0
  for (const [position, entry] of index.entries.entries()) {
    validateIndexEntry(entry, position)
    if (episodes.has(entry.episode)) fail(`index.entries 重複 episode：${entry.episode}`)
    episodes.add(entry.episode)
    if (entry.cohort_kind === 'PILOT') pilotCount += 1
    else weeklySequences.push(entry.sequence)
  }
  if (pilotCount > 1) fail('index.entries 最多只能有一筆 ep50 PILOT')
  const sortedSequences = [...weeklySequences].sort((a, b) => a - b)
  if (!isDeepStrictEqual(weeklySequences, sortedSequences)) fail('WEEKLY entries 必須依 sequence 遞增排列')
  for (let i = 0; i < sortedSequences.length; i += 1) {
    if (sortedSequences[i] !== i + 1) fail('WEEKLY sequence 必須從 1 開始且不得跳號')
  }
  const reviewRanges = new Set()
  for (const [position, review] of index.reviews.entries()) {
    const label = `index.reviews[${position}]`
    exactKeys(review, ['start_sequence', 'end_sequence', 'review_ref'], label)
    positiveInteger(review.start_sequence, `${label}.start_sequence`)
    positiveInteger(review.end_sequence, `${label}.end_sequence`)
    if (review.end_sequence - review.start_sequence !== 3) fail(`${label} 必須剛好涵蓋 4 個 sequence`)
    validateArtifactRef(review.review_ref, `${label}.review_ref`)
    const range = `${review.start_sequence}-${review.end_sequence}`
    if (reviewRanges.has(range)) fail(`index.reviews 重複 range：${range}`)
    reviewRanges.add(range)
  }
  validateCorrections(index, previous)
  assertNoResearchMainlineAuthorityLeak(index, 'index')
  return index
}

export function validateResearchMainlineSignoff(signoff, { review = null } = {}) {
  exactKeys(signoff, [
    'contract_version',
    'strategy_id',
    'range',
    'reviewers',
  ], 'signoff')
  if (signoff.contract_version !== RESEARCH_MAINLINE_SIGNOFF_CONTRACT) {
    fail(`signoff.contract_version 必須是 ${RESEARCH_MAINLINE_SIGNOFF_CONTRACT}`)
  }
  if (signoff.strategy_id !== RESEARCH_MAINLINE_STRATEGY_ID) {
    fail(`signoff.strategy_id 必須是 ${RESEARCH_MAINLINE_STRATEGY_ID}`)
  }
  exactKeys(signoff.range, ['start_sequence', 'end_sequence'], 'signoff.range')
  positiveInteger(signoff.range.start_sequence, 'signoff.range.start_sequence')
  positiveInteger(signoff.range.end_sequence, 'signoff.range.end_sequence')
  if (signoff.range.end_sequence - signoff.range.start_sequence !== 3) {
    fail('signoff.range 必須剛好涵蓋 4 個 sequence')
  }
  exactKeys(signoff.reviewers, ['codex', 'claude'], 'signoff.reviewers')
  for (const reviewerName of ['codex', 'claude']) {
    const reviewer = signoff.reviewers[reviewerName]
    const label = `signoff.reviewers.${reviewerName}`
    exactKeys(reviewer, [
      'correctness',
      'regression_safety',
      'coverage',
      'decision',
      'statement',
    ], label)
    for (const dimension of ['correctness', 'regression_safety', 'coverage']) {
      if (reviewer[dimension] !== 10) fail(`${label} 三維分數都必須精確為 10`)
    }
    if (reviewer.decision !== 'LGTM') fail(`${label}.decision 必須是 LGTM`)
    nonEmptyString(reviewer.statement, `${label}.statement`)
  }
  if (review !== null && !isDeepStrictEqual(signoff.range, {
    start_sequence: review.range.start_sequence,
    end_sequence: review.range.end_sequence,
  })) fail('signoff.range 必須與 review.range 一致')
  assertNoResearchMainlineAuthorityLeak(signoff, 'signoff')
  return signoff
}

export function mainlineReviewMetrics(entries, settlementsByPath) {
  const statuses = []
  const verdictCounts = { '大中': 0, '中': 0, '平手': 0, '失準': 0 }
  let stockCalls = 0
  for (const entry of entries) {
    const settlement = settlementsByPath.get(entry.settlement_ref.path)
    statuses.push(settlement.status)
    for (const result of settlement.results) {
      stockCalls += 1
      verdictCounts[result.verdict] += 1
    }
  }
  return {
    cohorts_closed_positions: statuses.filter((status) => status === 'CLOSED_POSITIONS').length,
    cohorts_closed_cash: statuses.filter((status) => status === 'CLOSED_CASH').length,
    cohorts_missed_issuance: statuses.filter((status) => status === 'MISSED_ISSUANCE').length,
    cohorts_void_calendar: statuses.filter((status) => status === 'VOID_CALENDAR').length,
    cohorts_void_source: statuses.filter((status) => status === 'VOID_SOURCE').length,
    stock_calls: stockCalls,
    large_hits: verdictCounts['大中'],
    hits: verdictCounts['中'],
    ties: verdictCounts['平手'],
    misses: verdictCounts['失準'],
    win_rate_pct: stockCalls === 0
      ? null
      : Number((((verdictCounts['大中'] + verdictCounts['中']) / stockCalls) * 100).toFixed(1)),
    win_rate_basis: 'all_stock_calls_in_denominator_including_ties',
  }
}

/**
 * @param {any} review
 * @param {{
 *   entries?: any[],
 *   settlementsByPath?: Map<string, any>,
 *   priceEvidenceBySettlementPath?: Map<string, any> | null,
 *   issuancesByPath?: Map<string, any>,
 *   policiesByPath?: Map<string, any>,
 *   calendarsByIssuancePath?: Map<string, any>,
 *   correctionOptionsByIssuancePath?: Map<string, { allowCrossPolicyCorrection: boolean, missingFieldsAllowed: string[] | null }>,
 * }} [options]
 */
export function validateResearchMainlineReview(review, {
  entries = [],
  settlementsByPath = new Map(),
  priceEvidenceBySettlementPath = null,
  issuancesByPath = new Map(),
  policiesByPath = new Map(),
  calendarsByIssuancePath = new Map(),
  correctionOptionsByIssuancePath = new Map(),
} = {}) {
  exactKeys(review, [
    'contract_version',
    'strategy_id',
    'reviewed_at',
    'range',
    'policy_ref',
    'settlement_refs',
    'review_evidence_refs',
    'metrics',
    'decision',
  ], 'review')
  if (review.contract_version !== RESEARCH_MAINLINE_REVIEW_CONTRACT) {
    fail(`review.contract_version 必須是 ${RESEARCH_MAINLINE_REVIEW_CONTRACT}`)
  }
  if (review.strategy_id !== RESEARCH_MAINLINE_STRATEGY_ID) {
    fail(`review.strategy_id 必須是 ${RESEARCH_MAINLINE_STRATEGY_ID}`)
  }
  isoTimestamp(review.reviewed_at, 'review.reviewed_at')
  exactKeys(review.range, ['start_sequence', 'end_sequence', 'settled_weekly_count'], 'review.range')
  positiveInteger(review.range.start_sequence, 'review.range.start_sequence')
  positiveInteger(review.range.end_sequence, 'review.range.end_sequence')
  if (
    review.range.end_sequence - review.range.start_sequence !== 3
    || review.range.settled_weekly_count !== 4
  ) fail('review.range 必須是 4 個連續且 terminal-settled 的 WEEKLY sequence')
  if (!Array.isArray(review.settlement_refs) || review.settlement_refs.length !== 4) {
    fail('review.settlement_refs 必須精確列出 4 筆 settlement')
  }
  review.settlement_refs.forEach((ref, index) => validateArtifactRef(ref, `review.settlement_refs[${index}]`))
  validatePolicyRef(review.policy_ref, 'review.policy_ref')
  exactKeys(review.review_evidence_refs, [
    'codex_memo',
    'claude_memo',
    'mutual_review',
    'signoff',
  ], 'review.review_evidence_refs')
  const evidencePaths = new Map()
  const evidenceHashes = new Map()
  for (const key of ['codex_memo', 'claude_memo', 'mutual_review', 'signoff']) {
    const ref = review.review_evidence_refs[key]
    validateArtifactRef(ref, `review.review_evidence_refs.${key}`)
    if (!REVIEW_EVIDENCE_PATH_PATTERNS[key].test(ref.path)) {
      fail(`review.review_evidence_refs.${key}.path 不是 role-specific canonical path`)
    }
    if (evidencePaths.has(ref.path)) {
      fail(`review.review_evidence_refs.${key} 不得與 ${evidencePaths.get(ref.path)} 共用同一路徑`)
    }
    if (evidenceHashes.has(ref.sha256)) {
      fail(`review.review_evidence_refs.${key} 不得與 ${evidenceHashes.get(ref.sha256)} 共用同一 SHA`)
    }
    evidencePaths.set(ref.path, key)
    evidenceHashes.set(ref.sha256, key)
  }

  exactKeys(review.metrics, [
    'cohorts_closed_positions',
    'cohorts_closed_cash',
    'cohorts_missed_issuance',
    'cohorts_void_calendar',
    'cohorts_void_source',
    'stock_calls',
    'large_hits',
    'hits',
    'ties',
    'misses',
    'win_rate_pct',
    'win_rate_basis',
    'summary',
  ], 'review.metrics')
  for (const field of [
    'cohorts_closed_positions',
    'cohorts_closed_cash',
    'cohorts_missed_issuance',
    'cohorts_void_calendar',
    'cohorts_void_source',
    'stock_calls',
    'large_hits',
    'hits',
    'ties',
    'misses',
  ]) nonNegativeInteger(review.metrics[field], `review.metrics.${field}`)
  if (
    review.metrics.cohorts_closed_positions
    + review.metrics.cohorts_closed_cash
    + review.metrics.cohorts_missed_issuance
    + review.metrics.cohorts_void_calendar
    + review.metrics.cohorts_void_source
    !== 4
  ) {
    fail('review.metrics 五種 terminal status 必須分開列，合計為 4 cohort')
  }
  if (
    review.metrics.large_hits
    + review.metrics.hits
    + review.metrics.ties
    + review.metrics.misses
    !== review.metrics.stock_calls
  ) fail('review.metrics 四種 verdict 合計必須等於 stock_calls')
  const expectedWinRate = review.metrics.stock_calls === 0
    ? null
    : Number((((review.metrics.large_hits + review.metrics.hits) / review.metrics.stock_calls) * 100).toFixed(1))
  if (review.metrics.win_rate_pct !== expectedWinRate) {
    fail(`review.metrics.win_rate_pct 必須是 (large_hits + hits) / all stock_calls：${expectedWinRate}`)
  }
  if (review.metrics.win_rate_basis !== 'all_stock_calls_in_denominator_including_ties') {
    fail('review.metrics.win_rate_basis 必須明載 ties 留在所有股票 call 分母')
  }
  nonEmptyString(review.metrics.summary, 'review.metrics.summary')

  exactKeys(review.decision, [
    'action',
    'rationale',
    'next_policy_ref',
    'effective_from',
    'retroactive',
  ], 'review.decision')
  if (!['KEEP', 'REVISE'].includes(review.decision.action)) fail('review.decision.action 必須是 KEEP 或 REVISE')
  nonEmptyString(review.decision.rationale, 'review.decision.rationale')
  if (review.decision.retroactive !== false) fail('review.decision.retroactive 必須是 false')
  if (review.decision.action === 'KEEP') {
    if (review.decision.next_policy_ref !== null || review.decision.effective_from !== null) {
      fail('KEEP decision 不得附 next_policy_ref/effective_from')
    }
  } else {
    validatePolicyRef(review.decision.next_policy_ref, 'review.decision.next_policy_ref')
    validateEffectiveFrom(review.decision.effective_from, 'review.decision.effective_from')
  }

  if (entries.length) {
    const reviewedEntries = entries.filter((entry) => (
      entry.cohort_kind === 'WEEKLY'
      && entry.sequence >= review.range.start_sequence
      && entry.sequence <= review.range.end_sequence
    ))
    if (reviewedEntries.length !== 4) fail('review.range 在 index 找不到精確 4 筆 WEEKLY entry')
    const expectedRefs = reviewedEntries.map((entry) => entry.settlement_ref)
    if (expectedRefs.some((ref) => ref === null)) fail('review.range 內每筆 WEEKLY entry 都必須已 settlement')
    if (!isDeepStrictEqual(review.settlement_refs, expectedRefs)) {
      fail('review.settlement_refs 必須依 sequence 精確對應 index settlement_ref')
    }
    const issuedPolicyRefs = []
    let latestSettlementAt = null
    for (const entry of reviewedEntries) {
      const settlement = settlementsByPath.get(entry.settlement_ref.path)
      if (!settlement) fail(`review 缺 settlement artifact：${entry.settlement_ref.path}`)
      const issuance = entry.issuance_ref ? issuancesByPath.get(entry.issuance_ref.path) ?? null : null
      const priceEvidence = priceEvidenceBySettlementPath === null
        ? null
        : priceEvidenceBySettlementPath.get(entry.settlement_ref.path) ?? null
      if (priceEvidenceBySettlementPath !== null
          && settlement.status === 'CLOSED_POSITIONS'
          && priceEvidence === null) {
        fail(`review 缺已驗官方價格 resolver：${entry.settlement_ref.path}`)
      }
      const correctionOpts = entry.issuance_ref
        ? correctionOptionsByIssuancePath.get(entry.issuance_ref.path) ?? null
        : null
      validateResearchMainlineSettlement(settlement, {
        issuance,
        priceEvidence,
        calendar: entry.issuance_ref ? calendarsByIssuancePath.get(entry.issuance_ref.path) ?? null : null,
        ...(correctionOpts ? {
          allowCrossPolicyCorrection: correctionOpts.allowCrossPolicyCorrection,
          missingFieldsAllowed: correctionOpts.missingFieldsAllowed,
        } : {}),
      })
      if (issuance !== null) issuedPolicyRefs.push(issuance.policy_ref)
      if (latestSettlementAt === null || Date.parse(settlement.settled_at) > Date.parse(latestSettlementAt)) {
        latestSettlementAt = settlement.settled_at
      }
    }
    const expectedMetrics = mainlineReviewMetrics(reviewedEntries, settlementsByPath)
    for (const [key, expected] of Object.entries(expectedMetrics)) {
      if (review.metrics[key] !== expected) fail(`review.metrics.${key} 應為 ${expected}`)
    }
    // 同一區塊可能跨過只改進場時點的 AMENDMENT；它必須沿 AMENDMENT 鏈回到被檢討的同一 base bytes。
    const reachesReviewedPolicy = (ref) => {
      const seen = new Set()
      let current = ref
      while (current) {
        if (isDeepStrictEqual(current, review.policy_ref)) return true
        if (seen.has(current.path)) return false
        seen.add(current.path)
        const policy = policiesByPath.get(current.path)
        if (policy?.revision?.kind !== 'AMENDMENT' || policy.policy_version !== current.version) return false
        current = policy.revision.parent_policy_ref
      }
      return false
    }
    if (issuedPolicyRefs.some((ref) => !reachesReviewedPolicy(ref))) {
      fail('review.policy_ref 必須精確綁住 reviewed cohort 使用的同一 policy bytes/version（僅允許經 AMENDMENT 鏈回到同一 base）')
    }
    if (latestSettlementAt !== null && Date.parse(review.reviewed_at) <= Date.parse(latestSettlementAt)) {
      fail('review.reviewed_at 必須晚於 reviewed range 最後一筆 settlement')
    }
    if (review.decision.action === 'REVISE') {
      const lastEntry = reviewedEntries.at(-1)
      const lastIssuedEntry = [...reviewedEntries].reverse().find((entry) => entry.issuance_ref !== null)
      const lastIssuance = lastIssuedEntry
        ? issuancesByPath.get(lastIssuedEntry.issuance_ref.path)
        : null
      if (!lastIssuance) fail('REVISE review 缺最後一筆 issuance，無法證明 prospective-only')
      if (
        episodeNumber(review.decision.effective_from.episode) <= episodeNumber(lastEntry.episode)
        || review.decision.effective_from.selection_date <= lastEntry.selection_date
      ) fail('policy revision 只能從 review 結束後的未來 episode/date 生效')
      const nextPolicy = policiesByPath.get(review.decision.next_policy_ref.path)
      if (nextPolicy) {
        validateResearchMainlinePolicy(nextPolicy)
        if (!isDeepStrictEqual(nextPolicy.effective_from, review.decision.effective_from)) {
          fail('next policy effective_from 與 review decision 不一致')
        }
        if (!isDeepStrictEqual(nextPolicy.revision.reviewed_range, {
          start_sequence: review.range.start_sequence,
          end_sequence: review.range.end_sequence,
        })) fail('next policy revision.reviewed_range 與 review.range 不一致')
        if (
          nextPolicy.revision.kind !== 'REVISION'
          || nextPolicy.revision.parent_policy_ref.version !== lastIssuance.policy_ref.version
        ) fail('next policy 必須以前一 policy 為 parent，禁止回寫舊 cohort')
      }
    }
  }
  assertNoResearchMainlineAuthorityLeak(review, 'review')
  return review
}

// The validated index has continuous WEEKLY sequences. Only count full
// blocks before the target, including on a rerun after it was registered.
export function fourWeekReviewDebt(index, sequence) {
  const weekly = index.entries.filter(entry => entry.cohort_kind === 'WEEKLY')
  const warnings = []
  const unsettledEpisodes = new Set()
  for (let end = 4; end < (sequence ?? weekly.length + 1); end += 4) {
    const start = end - 3
    const block = weekly.slice(start - 1, end)
    const unsettled = block.filter(entry => !entry.settlement_ref)
    for (const entry of unsettled) unsettledEpisodes.add(entry.episode)
    if (!unsettled.length && index.reviews.some(row => row.start_sequence === start && row.end_sequence === end)) continue
    warnings.push({ code: 'FOUR_WEEK_REVIEW_OVERDUE', range: `${start}–${end}`,
      reason: unsettled.length ? 'UNSETTLED' : 'UNSIGNED' })
  }
  return { warnings, unsettledEpisodes }
}

/**
 * @param {{
 *   index: any,
 *   issuancesByPath?: Map<string, any>,
 *   settlementsByPath?: Map<string, any>,
 *   reviewsByPath?: Map<string, any>,
 *   policiesByPath?: Map<string, any>,
 *   calendarsByIssuancePath?: Map<string, any>,
 *   correctionOptionsByIssuancePath?: Map<string, { allowCrossPolicyCorrection: boolean, missingFieldsAllowed: string[] | null }>,
 * }} options
 */
export function enforceResearchMainlineFourWeekReview({
  index,
  issuancesByPath = new Map(),
  settlementsByPath = new Map(),
  reviewsByPath = new Map(),
  policiesByPath = new Map(),
  calendarsByIssuancePath = new Map(),
  correctionOptionsByIssuancePath = new Map(),
}) {
  validateResearchMainlineIndex(index)
  const weekly = effectiveMainlineEntries(index).filter((entry) => entry.cohort_kind === 'WEEKLY')
  const reviewRows = new Map(index.reviews.map((row) => [`${row.start_sequence}-${row.end_sequence}`, row]))
  const completedGroups = []
  for (let start = 1; start <= weekly.length; start += 4) {
    const end = start + 3
    const group = weekly.filter((entry) => entry.sequence >= start && entry.sequence <= end)
    if (group.length < 4) continue
    const nextEntry = weekly.find((entry) => entry.sequence > end)
    if (!nextEntry) continue
    // Missing work can be completed later. Every registered artifact still
    // needs to exist and pass validation, including a late review.
    for (const entry of group) {
      if (!entry.settlement_ref) continue
      const settlement = settlementsByPath.get(entry.settlement_ref.path)
      if (!settlement || !SETTLEMENT_STATUSES.includes(settlement.status)) {
        fail(`WEEKLY sequence ${start}-${end} 缺已登記的 terminal settlement 或狀態不合法`)
      }
    }
    if (nextEntry.issuance_ref !== null) {
      if (!issuancesByPath.has(nextEntry.issuance_ref.path)) fail(`第 ${nextEntry.sequence} 次 freeze 缺 issuance artifact`)
    } else if (!settlementsByPath.has(nextEntry.settlement_ref.path)) {
      fail(`第 ${nextEntry.sequence} 次 process terminal 缺 settlement artifact`)
    }
    const registryRow = reviewRows.get(`${start}-${end}`)
    if (!registryRow) continue
    const review = reviewsByPath.get(registryRow.review_ref.path)
    if (!review) fail(`index review_ref 找不到 artifact：${registryRow.review_ref.path}`)
    validateResearchMainlineReview(review, {
      entries: effectiveMainlineEntries(index, Date.parse(review.reviewed_at)),
      settlementsByPath,
      issuancesByPath,
      policiesByPath,
      calendarsByIssuancePath,
      correctionOptionsByIssuancePath,
    })
    if (review.range.start_sequence !== start || review.range.end_sequence !== end) {
      fail(`review artifact range 與 index ${start}-${end} 不一致`)
    }
    completedGroups.push(group)
  }
  return { completed_groups: completedGroups.map((group) => [group[0].sequence, group.at(-1).sequence]) }
}
