#!/usr/bin/env node
import { sha256, sha256File as hashFile } from './lib/sha256.mjs'
import { fridayArtifactFileForPath } from './lib/friday-copy-amendment.mjs'
// EP<N> 週五開獎的正式報酬 producer。
//
// 輸入 authority 只有 definition-lock.json：
//   - scoring_population.codes 決定 rows exact population
//   - evaluation_window 是觀察窗
//   - price_window 是計價窗契約；起點必須由 pinned 雙市場官方交易日曆導出
//
// 官方同一交易日盤後仍可能修訂，因此本檔每一個 HTTP request 都走
// fetchOfficial(..., { forceRefresh: true })。任何缺表、回傳日期不符、單市場缺日、
// 停牌、未涵蓋資本事件或非嚴格有限數都 BLOCK，不以 0／raw 報酬補洞。

import crypto from 'node:crypto'
import { addCalendarDays as sharedAddCalendarDays } from './lib/calendar-date.mjs'
import { regularBytes } from './lib/friday-release-route.mjs'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  colIndex,
  fetchOfficial,
  num,
  podcastDir as defaultPodcastDir,
  rocToIso,
  twseCorporateActionTable,
  TWSE_NO_DATA_STATUS,
  ymd,
} from './lib/market-fetch.mjs'
import { rule } from './lib/shared-rules.mjs'
const MARKET_CALENDAR_CONTRACT_VERSION = rule('versions.market_calendar_contract')
import {
  describeValue,
  parseOfficialNumber,
  parseTwseDetailNumber,
  strictFinite,
  strictPositive,
  validateCorporateActionNumbers,
} from './lib/strict-number.mjs'
import { emitRoundSkipAlert, sanitizeGapFilename } from './lib/input-tolerance.mjs'

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/
const STOCK_ID = /^[1-9]\d{3}$/
export const isTpexCommonStockId = (code) => STOCK_ID.test(String(code ?? ''))
const TWSE_SECURITY_ID = /^(?=.{2,12}$)(?=.*\d)[0-9A-Z]+$/
const HEX64 = /^[0-9a-f]{64}$/
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const CALENDAR_LOOKBACK_DAYS = 14
const PINNED_FETCH_ATTEMPTS = 3
const PINNED_FETCH_BACKOFF_MS = [500, 1_500]
const BENCHMARK_NAME = '發行量加權股價報酬指數'
const TPEX_PREPOST_DATASET = 'TPEx tpex_exright_prepost'
const TPEX_EXDAILYQ_DATASET = 'TPEx exDailyQ'
const TPEX_ACTION_DATASETS = new Set([TPEX_PREPOST_DATASET, TPEX_EXDAILYQ_DATASET])
const TPEX_EXDAILYQ_REQUIRED_FIELDS = ['除權息日期', '代號', '現金股利', '每仟股無償配股', '現金增資股數', '現金增資認購價', '原股東認購股數', '按持股比例仟股認購']
const TPEX_SPENDI_DATASET = 'TPEx tpex_spendi_history'
const TPEX_SPRCHIS_DATASET = 'TPEx sprcHis'
const TPEX_SPRCHIS_FIELDS = [
  '編號',
  '有價證券類別',
  '有價證券代號',
  '有價證券名稱',
  '暫停交易日期',
  '暫停交易時間',
  '恢復交易日期',
  '恢復交易時間',
]
const LEGACY_SOURCE_POLICY = '上市收盤走 TWSE MI_INDEX、上櫃走 TPEx dailyQuotes。除權息走 TWSE TWT49U/TWT49UDetail 與 TPEx tpex_exright_prepost；另以 TWSE TWTAUU/TWTB8U、TPEx tpex_spendi_history 的 force-refresh 可綁定回應逐列檢查母體窗內事件，不主張官方發布延遲不存在。全程官方源，沒有把 raw 冒充 total return。'
const SOURCE_POLICY = LEGACY_SOURCE_POLICY.replace(TPEX_SPENDI_DATASET, TPEX_SPRCHIS_DATASET)

function expectedSourcePolicy(actionDataset, exclusionDataset) {
  let policy = SOURCE_POLICY
  if (actionDataset === TPEX_EXDAILYQ_DATASET) {
    policy = policy.replace(TPEX_PREPOST_DATASET, TPEX_EXDAILYQ_DATASET)
  }
  if (exclusionDataset === TPEX_SPENDI_DATASET) {
    policy = policy.replace(TPEX_SPRCHIS_DATASET, TPEX_SPENDI_DATASET)
  }
  return policy
}

export class RevealScanError extends Error {
  constructor(message) {
    super(message)
    this.name = 'RevealScanError'
  }
}

function fail(message) {
  throw new RevealScanError(message)
}

function parseIsoDate(value, label) {
  if (typeof value !== 'string' || !ISO_DATE.test(value)) fail(`${label} 必須是 YYYY-MM-DD`)
  const [year, month, day] = value.split('-').map(Number)
  const parsed = new Date(Date.UTC(year, month - 1, day))
  if (
    parsed.getUTCFullYear() !== year
    || parsed.getUTCMonth() !== month - 1
    || parsed.getUTCDate() !== day
  ) fail(`${label} 不是有效日期：${value}`)
  return parsed
}

function addCalendarDays(value, delta) {
  parseIsoDate(value, '日期')
  return sharedAddCalendarDays(value, delta)
}

function previousCalendarYearDate(value) {
  const parsed = parseIsoDate(value, '滾動年度日期')
  const originalMonth = parsed.getUTCMonth()
  parsed.setUTCFullYear(parsed.getUTCFullYear() - 1)
  // 2/29 往前一年沒有同日；用該月最後一天（2/28），不讓 Date 自動滾到 3/1。
  if (parsed.getUTCMonth() !== originalMonth) parsed.setUTCDate(0)
  return parsed.toISOString().slice(0, 10)
}

export function exclusionCoverageWindow(priceWindow) {
  parseIsoDate(priceWindow.start, '排除事件 price start')
  parseIsoDate(priceWindow.end, '排除事件 price end')
  const window = { start: previousCalendarYearDate(priceWindow.end), end: priceWindow.end }
  if (window.start > priceWindow.start) fail('排除事件滾動年度窗未覆蓋 price_window.start')
  return window
}

function dateLabel(value) {
  const parsed = parseIsoDate(value, '日期標籤')
  return `${value}(${WEEKDAYS[parsed.getUTCDay()]})`
}

function weekdayDates(start, end) {
  parseIsoDate(start, '日期窗 start')
  parseIsoDate(end, '日期窗 end')
  if (start > end) fail(`日期窗顛倒：${start} → ${end}`)
  const dates = []
  for (let cursor = start; cursor <= end; cursor = addCalendarDays(cursor, 1)) {
    const weekday = parseIsoDate(cursor, '交易日曆日期').getUTCDay()
    if (weekday !== 0 && weekday !== 6) dates.push(cursor)
  }
  return dates
}

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue)
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, stableValue(value[key])]))
  }
  return value
}

function sha256Value(value) {
  return crypto.createHash('sha256').update(JSON.stringify(stableValue(value))).digest('hex')
}

function sha256File(file) {
  return hashFile(fridayArtifactFileForPath(file))
}

function round(value, digits = 6) {
  const finite = strictFinite(value)
  if (finite === null) fail(`不能四捨五入非有限數：${describeValue(value)}`)
  const factor = 10 ** digits
  return Math.round((finite + Number.EPSILON) * factor) / factor
}

function strictNonNegative(value, label) {
  const finite = strictFinite(value)
  if (finite === null || finite < 0) fail(`${label}=${describeValue(value)} 必須是 >= 0 的有限數`)
  return finite
}

function exactCodeSet(actual, expected, label) {
  const actualStrings = actual.map(String)
  const expectedStrings = expected.map(String)
  if (new Set(actualStrings).size !== actualStrings.length) fail(`${label} 有重複代碼`)
  const a = [...actualStrings].sort()
  const e = [...expectedStrings].sort()
  if (JSON.stringify(a) !== JSON.stringify(e)) {
    const missing = e.filter((code) => !a.includes(code))
    const extra = a.filter((code) => !e.includes(code))
    fail(`${label} 與 definition-lock 不相等（缺 ${missing.join('、') || '無'}；多 ${extra.join('、') || '無'}）`)
  }
}

function validateLock(lock, { requirePrice = true } = {}) {
  if (!lock || typeof lock !== 'object' || Array.isArray(lock)) fail('definition-lock root 必須是 object')
  const codes = lock.scoring_population?.codes?.map(String)
  if (!Array.isArray(codes) || codes.length === 0) {
    fail('definition-lock.scoring_population.codes 必須是非空陣列')
  }
  if (new Set(codes).size !== codes.length || codes.some((code) => !STOCK_ID.test(code))) {
    fail('definition-lock.scoring_population.codes 必須是不重複四碼股票代號')
  }
  const observation = lock.evaluation_window
  if (!observation?.start || !observation?.end) fail('definition-lock.evaluation_window 缺 start/end')
  parseIsoDate(observation.start, 'evaluation_window.start')
  parseIsoDate(observation.end, 'evaluation_window.end')
  if (observation.start > observation.end) fail('definition-lock.evaluation_window 起訖顛倒')

  const price = lock.price_window
  if (!price && !requirePrice) return { codes, observation, price: null }
  if (!price || price.start_rule !== 'previous_trading_session(evaluation_window.start)') {
    fail('definition-lock.price_window.start_rule 必須是 previous_trading_session(evaluation_window.start)')
  }
  parseIsoDate(price.start_expected, 'price_window.start_expected')
  parseIsoDate(price.end, 'price_window.end')
  if (price.end !== observation.end) fail('definition-lock.price_window.end 必須等於 evaluation_window.end')
  return { codes, observation, price }
}

function validateEpisodeBinding(lock, episodeArg) {
  const expected = String(episodeArg ?? '').toUpperCase()
  if (!/^EP\d+$/.test(expected) || lock?.episode !== expected) {
    fail(`definition-lock.episode=${lock?.episode ?? '缺值'} 與 argv ${expected || '缺值'} 不一致`)
  }
}

function twseResponseStatus(json, dataset, { allowNoData = false } = {}) {
  const status = String(json?.stat ?? '').trim()
  if (status === 'OK') return 'OK'
  if (allowNoData && status === TWSE_NO_DATA_STATUS) return 'NO_DATA'
  fail(`${dataset} stat=${status || '缺值'} 不在允許狀態`)
}

function parseTwseCorporateActionDetail(json, expectedCode, label) {
  const status = String(json?.stat ?? '').trim()
  if (status !== 'ok') fail(`${label} stat=${status || '缺值'} 必須是官方成功狀態 ok`)
  const fields = json?.fields
  const data = json?.data
  if (!Array.isArray(fields) || !Array.isArray(data) || data.length !== 1 || !Array.isArray(data[0])) {
    fail(`${label} fields/data 必須是 exact 單列`)
  }
  const codeIndex = colIndex(fields, '股票代號')
  const actualCode = String(data[0][codeIndex] ?? '').trim()
  if (actualCode !== expectedCode) fail(`${label} 股票代號=${actualCode || '缺值'} 與 ${expectedCode} 不一致`)
  return Object.fromEntries(fields.map((field, index) => [field, data[0][index]]))
}

function todayTaipei(now = new Date()) {
  const date = now instanceof Date ? now : new Date(now)
  if (!Number.isFinite(date.getTime())) fail('抓取時間 now 不是有效時間')
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Taipei' }).format(date)
}

export function tpexExDailyQUrl(priceWindow) {
  parseIsoDate(priceWindow.start, 'TPEx exDailyQ startDate')
  parseIsoDate(priceWindow.end, 'TPEx exDailyQ endDate')
  const params = new URLSearchParams({ startDate: priceWindow.start.replaceAll('-', '/'), endDate: priceWindow.end.replaceAll('-', '/'), response: 'json' })
  return `https://www.tpex.org.tw/www/zh-tw/bulletin/exDailyQ?${params}`
}

function parseTpexPrepostDates(json, label = TPEX_PREPOST_DATASET, { codeSet = null, skipped = null, stats = null } = {}) {
  if (!Array.isArray(json) || json.length === 0) fail(`${label} root 必須是非空 array`)
  if (stats) stats.rows += json.length
  const dates = []
  for (const [index, row] of json.entries()) {
    const code = String(row?.SecuritiesCompanyCode ?? '').trim()
    const rawDate = row?.ExRrightsExDividendDate
    const date = rocToIso(rawDate)
    let isValid = false
    if (date) {
      try { parseIsoDate(date, `${label}[${index}] 日期`); isValid = true } catch { isValid = false }
    }
    if (!isValid) {
      if (codeSet && TWSE_SECURITY_ID.test(code) && !codeSet.has(code)) {
        skipped?.push({ source: label, stock_id: code, reason: 'INVALID_TPEX_DATE', raw_date: sanitizeGapFilename(String(rawDate ?? '')) })
        continue
      }
      if (!date) fail(`${label}[${index}] 日期無法解析：${rawDate}`)
      parseIsoDate(date, `${label}[${index}] 日期`)
    }
    dates.push(date)
  }
  if (dates.length === 0) fail(`${label} 沒有任何有效日期列`)
  return { dates, earliest: [...dates].sort().at(0) }
}

export function validateTpexCorporateActionCoverage(json, priceWindow, label = TPEX_PREPOST_DATASET, options = {}) {
  const { dates, earliest } = parseTpexPrepostDates(json, label, options)
  if (earliest > priceWindow.start) {
    fail(`${label} 滾動快照最早只到 ${dateLabel(earliest)}，未覆蓋計價起點 ${dateLabel(priceWindow.start)}`)
  }
  return dates
}

function parseTpexPrepostActions(json, priceWindow, codeSet, label = TPEX_PREPOST_DATASET, tag = 'TPEx') {
  const actions = []
  for (const row of json) {
    const code = String(row?.SecuritiesCompanyCode ?? '').trim()
    if (!codeSet.has(code)) continue
    const date = rocToIso(row?.ExRrightsExDividendDate)
    if (!date) fail(`${label} ${code} 日期無法解析：${row?.ExRrightsExDividendDate}`)
    parseIsoDate(date, `${label} ${code} 日期`)
    if (date <= priceWindow.start || date > priceWindow.end) continue
    const validated = validateCorporateActionNumbers(
      {
        cash_dividend: parseOfficialNumber(row.CashDividend, { table: 'TPEx tpex_exright_prepost', field: 'CashDividend' }),
        stock_dividend_ratio: parseOfficialNumber(row.StockDividendRatio, { table: 'TPEx tpex_exright_prepost', field: 'StockDividendRatio' }),
        subscription_ratio: parseOfficialNumber(row.SubscriptionRatioToNewSharesIssued, { table: 'TPEx tpex_exright_prepost', field: 'SubscriptionRatioToNewSharesIssued' }),
        subscription_price: parseOfficialNumber(row.SubscriptionPricePerShare, { table: 'TPEx tpex_exright_prepost', field: 'SubscriptionPricePerShare' }),
      },
      { table: 'TPEx tpex_exright_prepost', rawValues: { subscription_price: row.SubscriptionPricePerShare } },
    )
    actions.push(normalizeAction({
      code,
      date,
      ...validated,
      source_evidence_id: 'tpex_corporate_actions',
    }, `${tag} action ${code}:${date}`))
  }
  return actions
}

export function parseTpexExDailyQActions(json, priceWindow, codeSet, label = TPEX_EXDAILYQ_DATASET, { skipped = null, stats = null, includeStart = false, rowIssues = null } = {}) {
  if (!json || typeof json !== 'object' || Array.isArray(json)) fail(`${label} root 必須是 object`)
  const status = String(json.stat ?? '').trim()
  if (status !== 'ok') fail(`${label} stat=${status || '缺值'} 必須是 ok`)
  const expectedDate = `${ymd(priceWindow.start)}~${ymd(priceWindow.end)}`
  if (String(json.date ?? '').trim() !== expectedDate) fail(`${label} date=${json.date ?? '缺值'} 與查詢範圍 ${expectedDate} 不一致`)
  if (!Array.isArray(json.tables) || json.tables.length !== 1 || !json.tables[0] || typeof json.tables[0] !== 'object' || Array.isArray(json.tables[0])) {
    fail(`${label} tables 必須是單一表格`)
  }
  const { fields, data, totalCount } = json.tables[0]
  if (!Array.isArray(fields) || !Array.isArray(data)) fail(`${label} fields/data 必須是 array`)
  if (fields.some((f) => typeof f !== 'string' || !f.trim()) || new Set(fields).size !== fields.length) {
    fail(`${label} fields 必須是非空且不重複的字串`)
  }
  for (const field of TPEX_EXDAILYQ_REQUIRED_FIELDS) {
    if (!fields.includes(field)) fail(`${label} 缺必要欄位：${field}`)
  }
  if (!Number.isInteger(totalCount) || totalCount !== data.length) {
    fail(`${label} totalCount=${describeValue(totalCount)} 與資料列數 ${data.length} 不一致`)
  }
  if (data.length === 0) return []
  if (stats) stats.rows += data.length
  const at = Object.fromEntries(fields.map((field, index) => [field, index]))
  const collectTargetIssues = Array.isArray(rowIssues)
  let skippedHere = 0
  const skipRow = (code, error) => {
    skipped.push({ source: label, stock_id: code, reason: 'INVALID_TPEX_EXDAILYQ_ROW', detail: sanitizeGapFilename(error.message) })
    skippedHere += 1
  }
  const recordTargetIssue = (code, date, field, error) => {
    rowIssues.push({
      stock_id: code,
      date: date ?? null,
      field: error?.field || field || 'unknown',
      reason: error?.message ?? String(error),
      source: label,
    })
  }
  const actions = []
  for (const [index, row] of data.entries()) {
    if (!Array.isArray(row) || (!collectTargetIssues && row.length !== fields.length)) fail(`${label}[${index}] 欄數必須 exact 等於 fields`)
    const code = at['代號'] < row.length ? String(row[at['代號']] ?? '').trim() : ''
    if (!TWSE_SECURITY_ID.test(code)) fail(`${label}[${index}] 代號不合法：${code || '空白'}`)
    const isTarget = codeSet ? codeSet.has(code) : isTpexCommonStockId(code)
    const canSkip = Array.isArray(skipped) && !isTarget
    if (row.length !== fields.length) {
      const err = new Error(`${label}[${index}] 欄數 ${row.length} 不等於 fields(${fields.length})`)
      if (canSkip) { skipRow(code, err); continue }
      if (collectTargetIssues && isTarget) {
        let shortDate = null
        try {
          const parsed = at['除權息日期'] < row.length ? rocToIso(row[at['除權息日期']]) : null
          if (parsed) { parseIsoDate(parsed, `${label}[${index}] ${code} 日期`); shortDate = parsed }
        } catch { shortDate = null }
        if (shortDate && (shortDate < priceWindow.start || shortDate > priceWindow.end)) continue
        recordTargetIssue(code, shortDate, '欄數', err)
        continue
      }
      fail(`${label}[${index}] 欄數必須 exact 等於 fields`)
    }
    let date
    try {
      date = rocToIso(row[at['除權息日期']])
      if (!date) fail(`${label}[${index}] ${code} 日期無法解析：${row[at['除權息日期']]}`)
      parseIsoDate(date, `${label}[${index}] ${code} 日期`)
    } catch (error) {
      if (canSkip) { skipRow(code, error); continue }
      if (collectTargetIssues && isTarget) { recordTargetIssue(code, null, '除權息日期', error); continue }
      throw error
    }
    if (date < priceWindow.start || date > priceWindow.end) {
      fail(`${label}[${index}] ${code} 除權息日期 ${dateLabel(date)} 不在計價窗 ${dateLabel(priceWindow.start)}→${dateLabel(priceWindow.end)}`)
    }
    let currentField = 'unknown'
    try {
      const numAt = (name) => {
        currentField = name
        return strictNonNegative(parseOfficialNumber(row[at[name]], { table: label, field: name }), `${label} ${code}:${date} ${name}`)
      }
      const cashDividend = numAt('現金股利')
      const stockDividendRatio = numAt('每仟股無償配股') / 1000
      const subShares = numAt('現金增資股數')
      const subscriptionPrice = numAt('現金增資認購價')
      const origShares = numAt('原股東認購股數')
      const perThousandSub = numAt('按持股比例仟股認購')
      let subscriptionRatio = 0
      if (subShares > 0) {
        if (origShares <= 0) {
          currentField = '原股東認購股數'
          fail(`${label} ${code}:${date} 有現金增資股數 ${subShares} 但原股東認購股數為 0`)
        }
        subscriptionRatio = (perThousandSub / 1000) * subShares / origShares
      }
      if (isTarget && (includeStart ? date >= priceWindow.start : date > priceWindow.start) && date <= priceWindow.end) {
        actions.push(normalizeAction({
          code, date, cash_dividend: cashDividend, stock_dividend_ratio: stockDividendRatio,
          subscription_ratio: subscriptionRatio, subscription_price: subscriptionPrice,
          source_evidence_id: 'tpex_corporate_actions',
        }, `${label} action ${code}:${date}`, { fieldNames: { subscription_price: '現金增資認購價' } }))
      }
    } catch (error) {
      if (canSkip) { skipRow(code, error); continue }
      if (collectTargetIssues && isTarget) { recordTargetIssue(code, date, currentField, error); continue }
      throw error
    }
  }
  if (skippedHere === data.length && (!collectTargetIssues || rowIssues.length === 0)) {
    fail(`${label} 全部 ${data.length} 列都無法解析，不能當成沒有上櫃除權息`)
  }
  return actions
}

function readTwseCorporateActions(json, priceWindow, label = 'TWSE TWT49U') {
  const table = twseCorporateActionTable(json, label)
  if (table.noData && json.strDate === undefined && json.endDate === undefined) return table
  const expectedStart = ymd(priceWindow.start)
  const expectedEnd = ymd(priceWindow.end)
  if (String(json?.strDate ?? '') !== expectedStart || String(json?.endDate ?? '') !== expectedEnd) {
    fail(`${label} response range=${json?.strDate ?? '缺值'}→${json?.endDate ?? '缺值'} 與 ${expectedStart}→${expectedEnd} 不一致`)
  }
  return table
}

function calendarSnapshot(calendar) {
  const payload = { ...calendar }
  delete payload.snapshot_sha256
  return sha256Value(payload)
}

export function sealTradingCalendar(calendar) {
  return { ...calendar, snapshot_sha256: calendarSnapshot(calendar) }
}

export function deriveWindowsFromPinnedCalendar(lock, calendar) {
  const { observation, price } = validateLock(lock)
  if (
    calendar?.contract_version !== MARKET_CALENDAR_CONTRACT_VERSION
    || calendar?.fetch_policy !== 'force_refresh'
    || !Array.isArray(calendar.observations)
    || !calendar.observations.length
  ) fail('pinned official trading calendar 不合法')
  if (calendar.snapshot_sha256 !== calendarSnapshot(calendar)) fail('pinned official trading calendar snapshot_sha256 不符')

  const byDate = new Map()
  for (const [index, row] of calendar.observations.entries()) {
    parseIsoDate(row?.date, `trading_calendar.observations[${index}].date`)
    if (byDate.has(row.date)) fail(`trading calendar 日期重複：${row.date}`)
    if (!['COMPLETE', 'CLOSED'].includes(row.status)) fail(`trading calendar ${row.date} status 不合法`)
    for (const key of ['twse_source_sha256', 'tpex_source_sha256']) {
      if (!HEX64.test(String(row[key] ?? ''))) fail(`trading calendar ${row.date}.${key} 缺 pinned raw SHA`)
    }
    byDate.set(row.date, row)
  }
  for (const date of weekdayDates(observation.start, observation.end)) {
    if (!byDate.has(date)) fail(`pinned official trading calendar 缺觀察窗工作日 ${date}`)
  }

  const previousTradingSession = [...byDate.values()]
    .filter((row) => row.status === 'COMPLETE' && row.date < observation.start)
    .map((row) => row.date)
    .sort()
    .at(-1)
  if (!previousTradingSession) fail(`交易日曆無法導出 ${observation.start} 的 previousTradingSession`)
  if (previousTradingSession !== price.start_expected) {
    fail(`previousTradingSession(${observation.start})=${previousTradingSession}，與 price_window.start_expected=${price.start_expected} 不一致`)
  }

  const observationSessions = [...byDate.values()]
    .filter((row) => row.status === 'COMPLETE' && row.date >= observation.start && row.date <= observation.end)
    .map((row) => row.date)
    .sort()
  if (observationSessions[0] !== observation.start) fail(`evaluation_window.start ${observation.start} 不是完整雙市場交易日`)
  if (observationSessions.at(-1) !== observation.end) fail(`evaluation_window.end ${observation.end} 不是完整雙市場交易日`)

  return {
    priceWindow: {
      start: previousTradingSession,
      end: price.end,
      session_dates: observationSessions,
    },
    observationWindow: {
      start: observation.start,
      end: observation.end,
      session_dates: observationSessions,
    },
  }
}

function parseLegacyWindow(value, label) {
  const parts = String(value ?? '').split('→').map((part) => part.trim())
  if (parts.length !== 2) fail(`${label} 不是 start→end`)
  parseIsoDate(parts[0], `${label}.start`)
  parseIsoDate(parts[1], `${label}.end`)
  return { start: parts[0], end: parts[1] }
}

// reveal-daily 的相容入口。新 producer 一律讀 typed meta/row windows；舊集只有
// rows[*].window 時，只看 definition-lock 母體代號的 rows，絕不取 rows[0]。
export function resolveRevealScanWindows({ lock, scan }) {
  const { codes, observation, price } = validateLock(lock, { requirePrice: false })
  if (!scan || !Array.isArray(scan.rows)) fail('reveal-scan 缺 rows[]')
  const scoreRows = scan.rows.filter((row) => codes.includes(String(row?.id ?? '')))
  exactCodeSet([...new Set(scoreRows.map((row) => String(row.id)))], codes, 'reveal-scan scoring ids')

  const typedPrice = scan.meta?.price_window
  const typedObservation = scan.meta?.observation_window
  if (typedPrice || typedObservation) {
    if (!typedPrice || !typedObservation) fail('reveal-scan 必須同時有 meta.price_window 與 meta.observation_window')
    const priceWindow = {
      start: typedPrice.start,
      end: typedPrice.end,
      session_dates: [...(typedPrice.session_dates ?? [])],
    }
    const observationWindow = {
      start: typedObservation.start,
      end: typedObservation.end,
      session_dates: [...(typedObservation.session_dates ?? [])],
    }
    parseIsoDate(priceWindow.start, 'reveal-scan meta.price_window.start')
    parseIsoDate(priceWindow.end, 'reveal-scan meta.price_window.end')
    if (priceWindow.start >= priceWindow.end) fail('reveal-scan meta.price_window 起訖不合法')
    if (price && (priceWindow.start !== price.start_expected || priceWindow.end !== price.end)) {
      fail('reveal-scan meta.price_window 與 definition-lock 不一致')
    }
    if (!price && priceWindow.end !== observation.end) fail('reveal-scan meta.price_window.end 與 evaluation_window.end 不一致')
    if (observationWindow.start !== observation.start || observationWindow.end !== observation.end) fail('reveal-scan meta.observation_window 與 definition-lock 不一致')
    for (const row of scoreRows) {
      if (JSON.stringify(row.price_window) !== JSON.stringify({ start: priceWindow.start, end: priceWindow.end })) {
        fail(`${row.id} row.price_window 與 meta.price_window 不一致`)
      }
      if (JSON.stringify(row.observation_window) !== JSON.stringify({ start: observationWindow.start, end: observationWindow.end })) {
        fail(`${row.id} row.observation_window 與 meta.observation_window 不一致`)
      }
    }
    return { priceWindow, observationWindow }
  }

  const legacyWindows = [...new Set(scoreRows.map((row) => String(row.window ?? '')))]
  if (legacyWindows.length !== 1) fail('legacy reveal-scan scoring rows 的 window 不一致')
  const legacyPrice = parseLegacyWindow(legacyWindows[0], 'legacy scoring rows window')
  if (price && (legacyPrice.start !== price.start_expected || legacyPrice.end !== price.end)) {
    fail('legacy scoring rows window 與 definition-lock.price_window 不一致')
  }
  if (!price && legacyPrice.end !== observation.end) fail('legacy scoring rows window.end 與 evaluation_window.end 不一致')
  return {
    priceWindow: { ...legacyPrice, session_dates: [] },
    observationWindow: { start: observation.start, end: observation.end, session_dates: [] },
  }
}

export async function fetchPinned(fetcher, url, cacheKey) {
  let response
  let lastError
  for (let attempt = 1; attempt <= PINNED_FETCH_ATTEMPTS; attempt += 1) {
    try {
      response = await fetcher(url, cacheKey, { forceRefresh: true })
      break
    } catch (error) {
      lastError = error
      const message = String(error?.message ?? error)
      const transient = /terminated|ECONNRESET|ETIMEDOUT|fetch failed|timeout|aborted/i.test(message)
      if (!transient || attempt === PINNED_FETCH_ATTEMPTS) throw error
      await new Promise((resolve) => setTimeout(resolve, PINNED_FETCH_BACKOFF_MS[attempt - 1]))
    }
  }
  if (!response) throw lastError
  if (!response.json || !HEX64.test(String(response.raw_sha256 ?? ''))) {
    fail(`${cacheKey} 官方 fetch 缺 json/raw_sha256`)
  }
  return response
}

function findTable(json, titlePart) {
  return (json?.tables ?? []).find((table) => String(table?.title ?? '').includes(titlePart)) ?? null
}

export function parseTwseDay(json, date) {
  const status = twseResponseStatus(json, `TWSE MI_INDEX ${date}`, { allowNoData: true })
  if (status === 'NO_DATA') {
    if (json?.date != null && String(json.date) !== ymd(date)) {
      fail(`TWSE MI_INDEX 休市回傳日期 ${json.date} ≠ ${date}`)
    }
    if (Array.isArray(json?.tables) && json.tables.some((table) => (table?.data?.length ?? 0) > 0)) {
      fail(`TWSE MI_INDEX ${date} stat=NO_DATA 卻有行情列`)
    }
    return { status: 'CLOSED', quotes: {} }
  }
  if (String(json?.date ?? '') !== ymd(date)) fail(`TWSE MI_INDEX 回傳日期 ${json?.date} ≠ ${date}`)
  const table = findTable(json, '每日收盤行情')
  if (!table || !Array.isArray(table.data) || table.data.length === 0) {
    fail(`TWSE MI_INDEX ${date} stat=OK 但每日收盤行情缺表／空表`)
  }
  const codeIndex = colIndex(table.fields ?? [], '證券代號')
  const nameIndex = colIndex(table.fields ?? [], '證券名稱')
  const closeIndex = colIndex(table.fields ?? [], '收盤價')
  const quotes = {}
  for (const row of table.data) {
    const code = String(row[codeIndex] ?? '').trim()
    if (!STOCK_ID.test(code)) continue
    quotes[code] = { name: String(row[nameIndex] ?? '').trim(), close: num(row[closeIndex]) }
  }
  return { status: 'COMPLETE', quotes }
}

export function parseTpexDay(json, date) {
  if (String(json?.date ?? '') !== ymd(date)) fail(`TPEx dailyQuotes 回傳日期 ${json?.date} ≠ ${date}`)
  if (String(json?.stat ?? '').trim() !== 'ok') fail(`TPEx dailyQuotes ${date} stat=${json?.stat ?? '缺值'} 不合法`)
  const table = findTable(json, '上櫃股票行情')
  if (!table || !Array.isArray(table.data)) fail(`TPEx dailyQuotes ${date} stat=ok 但上櫃股票行情缺表／data`)
  if (table.data.length === 0) return { status: 'CLOSED', quotes: {} }
  const codeIndex = colIndex(table.fields ?? [], '代號', '股票代號')
  const nameIndex = colIndex(table.fields ?? [], '名稱', '股票名稱')
  const closeIndex = colIndex(table.fields ?? [], '收盤', '收盤價')
  const quotes = {}
  for (const row of table.data) {
    const code = String(row[codeIndex] ?? '').trim()
    if (!STOCK_ID.test(code)) continue
    quotes[code] = { name: String(row[nameIndex] ?? '').trim(), close: num(row[closeIndex]) }
  }
  return { status: 'COMPLETE', quotes }
}

async function collectMarketDay(date, fetcher) {
  const twseUrl = `https://www.twse.com.tw/rwd/zh/afterTrading/MI_INDEX?date=${ymd(date)}&type=ALLBUT0999&response=json`
  const tpexUrl = `https://www.tpex.org.tw/www/zh-tw/afterTrading/dailyQuotes?date=${encodeURIComponent(date.replaceAll('-', '/'))}&response=json`
  const twse = await fetchPinned(fetcher, twseUrl, `reveal_scan_twse_${ymd(date)}`)
  const tpex = await fetchPinned(fetcher, tpexUrl, `reveal_scan_tpex_${ymd(date)}`)
  const twseParsed = parseTwseDay(twse.json, date)
  const tpexParsed = parseTpexDay(tpex.json, date)
  if (twseParsed.status !== tpexParsed.status) {
    fail(`${dateLabel(date)} 雙市場日曆分歧：TWSE=${twseParsed.status}、TPEx=${tpexParsed.status}`)
  }
  return {
    date,
    status: twseParsed.status,
    twse: {
      url: twseUrl,
      raw_sha256: twse.raw_sha256,
      quotes: twseParsed.quotes,
    },
    tpex: {
      url: tpexUrl,
      raw_sha256: tpex.raw_sha256,
      quotes: tpexParsed.quotes,
    },
  }
}

async function collectPinnedCalendar(lock, fetcher) {
  const { observation } = validateLock(lock)
  const marketDays = {}
  for (const date of weekdayDates(observation.start, observation.end)) {
    marketDays[date] = await collectMarketDay(date, fetcher)
  }
  let previous = null
  for (let offset = 1; offset <= CALENDAR_LOOKBACK_DAYS; offset += 1) {
    const date = addCalendarDays(observation.start, -offset)
    const weekday = parseIsoDate(date, 'previous trading session probe').getUTCDay()
    if (weekday === 0 || weekday === 6) continue
    const day = await collectMarketDay(date, fetcher)
    marketDays[date] = day
    if (day.status === 'COMPLETE') {
      previous = date
      break
    }
  }
  if (!previous) fail(`${CALENDAR_LOOKBACK_DAYS} 天內找不到 evaluation_window.start 的前一個完整雙市場交易日`)
  const observations = Object.values(marketDays).sort((a, b) => a.date.localeCompare(b.date)).map((day) => ({
    date: day.date,
    status: day.status,
    twse_source_sha256: day.twse.raw_sha256,
    tpex_source_sha256: day.tpex.raw_sha256,
  }))
  const calendar = {
    contract_version: MARKET_CALENDAR_CONTRACT_VERSION,
    source_policy: 'TWSE MI_INDEX + TPEx dailyQuotes exact returned-date/nonempty-table intersection',
    fetch_policy: 'force_refresh',
    observations,
  }
  calendar.snapshot_sha256 = calendarSnapshot(calendar)
  deriveWindowsFromPinnedCalendar(lock, calendar)
  return { calendar, marketDays }
}

function parseBenchmark(json, date) {
  twseResponseStatus(json, `TWSE benchmark ${date}`)
  if (String(json?.date ?? '') !== ymd(date)) fail(`TWSE benchmark 回傳日期 ${json?.date} ≠ ${date}`)
  const table = findTable(json, '報酬指數(臺灣證券交易所)')
  if (!table || !Array.isArray(table.data) || table.data.length === 0) fail(`TWSE benchmark ${date} 缺報酬指數表`)
  const nameIndex = colIndex(table.fields ?? [], '報酬指數')
  const closeIndex = colIndex(table.fields ?? [], '收盤指數')
  const row = table.data.find((candidate) => String(candidate[nameIndex] ?? '').trim() === BENCHMARK_NAME)
  if (!row) fail(`TWSE benchmark ${date} 找不到「${BENCHMARK_NAME}」`)
  const value = strictPositive(num(row[closeIndex]))
  if (value === null) fail(`TWSE benchmark ${date} 點位不是正數`)
  return value
}

async function collectBenchmark(priceWindow, fetcher) {
  const fetchOne = async (date) => {
    const url = `https://www.twse.com.tw/rwd/zh/afterTrading/MI_INDEX?date=${ymd(date)}&type=IND&response=json`
    const response = await fetchPinned(fetcher, url, `reveal_scan_benchmark_${ymd(date)}`)
    return { date, url, value: parseBenchmark(response.json, date), raw_sha256: response.raw_sha256 }
  }
  const start = await fetchOne(priceWindow.start)
  const end = await fetchOne(priceWindow.end)
  return {
    name: BENCHMARK_NAME,
    start_date: start.date,
    start_value: start.value,
    end_date: end.date,
    end_value: end.value,
    return_pct: round(((end.value / start.value) - 1) * 100, 6),
    source_urls: [start.url, end.url],
    raw_sha256: [start.raw_sha256, end.raw_sha256],
  }
}

function rocChineseDate(value) {
  const match = String(value ?? '').trim().match(/^(\d{3})年(\d{2})月(\d{2})日$/)
  return match ? `${Number(match[1]) + 1911}-${match[2]}-${match[3]}` : null
}

function officialRocDate(value) {
  return rocChineseDate(value) ?? rocToIso(value)
}

function normalizeAction(action, label, { fieldNames = {} } = {}) {
  const normalized = {
    code: String(action.code ?? ''),
    date: String(action.date ?? ''),
    cash_dividend: strictNonNegative(action.cash_dividend, `${label}.cash_dividend`),
    stock_dividend_ratio: strictNonNegative(action.stock_dividend_ratio, `${label}.stock_dividend_ratio`),
    subscription_ratio: strictNonNegative(action.subscription_ratio, `${label}.subscription_ratio`),
    subscription_price: strictNonNegative(action.subscription_price, `${label}.subscription_price`),
    source_evidence_id: String(action.source_evidence_id ?? ''),
  }
  if (!STOCK_ID.test(normalized.code)) fail(`${label}.code 不合法`)
  parseIsoDate(normalized.date, `${label}.date`)
  if (!normalized.source_evidence_id) fail(`${label}.source_evidence_id 缺值`)
  if (
    normalized.cash_dividend === 0
    && normalized.stock_dividend_ratio === 0
    && normalized.subscription_ratio === 0
  ) throw Object.assign(new Error(`${label} 官方事件四個數值全為 0，拒絕把空事件當已還原`), { field: '整筆全為 0' })
  validateCorporateActionNumbers(normalized, { table: label, fieldNames })
  return normalized
}

export async function collectCorporateActions({ priceWindow, codes, fetcher, skipped = null, stats = null, now = new Date() }) {
  const codeSet = new Set(codes)
  const skippedList = Array.isArray(skipped) ? skipped : []
  const twseUrl = `https://www.twse.com.tw/rwd/zh/exRight/TWT49U?startDate=${ymd(priceWindow.start)}&endDate=${ymd(priceWindow.end)}&response=json`
  const tpexUrl = 'https://www.tpex.org.tw/openapi/v1/tpex_exright_prepost'
  const twse = await fetchPinned(fetcher, twseUrl, `reveal_scan_twse_actions_${ymd(priceWindow.start)}_${ymd(priceWindow.end)}`)
  const tpex = await fetchPinned(fetcher, tpexUrl, 'reveal_scan_tpex_exright_prepost')
  const actions = []
  const sources = [{
    source_id: 'twse_corporate_actions',
    dataset: 'TWSE TWT49U/TWT49UDetail',
    url: twseUrl,
    raw_sha256: twse.raw_sha256,
  }, {
    source_id: 'tpex_corporate_actions',
    dataset: 'TPEx tpex_exright_prepost',
    url: tpexUrl,
    raw_sha256: tpex.raw_sha256,
  }]

  const { data, indexes } = readTwseCorporateActions(twse.json, priceWindow)
  if (data.length) {
    for (const row of data) {
      const code = String(row[indexes.code] ?? '').trim()
      if (!codeSet.has(code)) continue
      const date = rocChineseDate(row[indexes.date])
      if (!date) fail(`TWSE TWT49U ${code} 資料日期無法解析：${row[indexes.date]}`)
      parseIsoDate(date, `TWSE TWT49U ${code} 資料日期`)
      if (date <= priceWindow.start || date > priceWindow.end) continue
      const kind = String(row[indexes.kind] ?? '').trim()
      let cash = kind.includes('息') ? strictNonNegative(num(row[indexes.value]), `TWSE TWT49U ${code}:${date} 權值+息值`) : 0
      let stockRatio = 0
      let subscriptionRatio = 0
      let subscriptionPrice = 0
      let sourceEvidenceId = 'twse_corporate_actions'
      if (kind.includes('權')) {
        const parts = String(row[indexes.detail] ?? '').replace(/[^\w,.-]/g, '').split(',')
        if (parts.length !== 2 || !parts[0] || !parts[1]) fail(`TWSE TWT49U ${code}:${date} 詳細資料 key 不合法`)
        const detailUrl = `https://www.twse.com.tw/rwd/zh/exRight/TWT49UDetail?STK_NO=${parts[0]}&T1=${parts[1]}&response=json`
        const detail = await fetchPinned(fetcher, detailUrl, `reveal_scan_twse_action_detail_${parts[0]}_${parts[1]}`)
        const detailMap = parseTwseCorporateActionDetail(
          detail.json,
          code,
          `TWSE TWT49UDetail ${code}:${date}`,
        )
        cash = parseTwseDetailNumber(detailMap, '(每股配發現金股利)除息')
        stockRatio = parseTwseDetailNumber(detailMap, 'A. 按普通股股東持股比例每千股無償配股') / 1000
        subscriptionRatio = parseTwseDetailNumber(detailMap, '按股東持股比例每千股認購') / 1000
        subscriptionPrice = parseTwseDetailNumber(detailMap, '每股認購金額')
        validateCorporateActionNumbers(
          { cash_dividend: cash, stock_dividend_ratio: stockRatio, subscription_ratio: subscriptionRatio, subscription_price: subscriptionPrice },
          { table: 'TWSE TWT49UDetail', rawValues: { subscription_price: detailMap['每股認購金額'] } },
        )
        sourceEvidenceId = `twse_corporate_action_detail_${code}_${ymd(date)}`
        sources.push({
          source_id: sourceEvidenceId,
          dataset: 'TWSE TWT49UDetail',
          url: detailUrl,
          raw_sha256: detail.raw_sha256,
        })
      }
      actions.push(normalizeAction({
        code,
        date,
        cash_dividend: cash,
        stock_dividend_ratio: stockRatio,
        subscription_ratio: subscriptionRatio,
        subscription_price: subscriptionPrice,
        source_evidence_id: sourceEvidenceId,
      }, `TWSE action ${code}:${date}`))
    }
  }

  const prepostSkipped = []
  const prepostStats = { rows: 0 }
  const { earliest } = parseTpexPrepostDates(tpex.json, TPEX_PREPOST_DATASET, { codeSet, skipped: prepostSkipped, stats: prepostStats })
  if (earliest > priceWindow.start) {
    const fetchDate = todayTaipei(now)
    if (priceWindow.end > fetchDate) {
      fail(`${TPEX_EXDAILYQ_DATASET} 計價終點 ${dateLabel(priceWindow.end)} 晚於抓取當天 ${dateLabel(fetchDate)}，不能當成零筆`)
    }
    const exDailyUrl = tpexExDailyQUrl(priceWindow)
    const exDaily = await fetchPinned(fetcher, exDailyUrl, `reveal_scan_tpex_exdailyq_${ymd(priceWindow.start)}_${ymd(priceWindow.end)}`)
    sources[1] = { source_id: 'tpex_corporate_actions', dataset: TPEX_EXDAILYQ_DATASET, url: exDailyUrl, raw_sha256: exDaily.raw_sha256 }
    const exDailyActions = parseTpexExDailyQActions(exDaily.json, priceWindow, codeSet, TPEX_EXDAILYQ_DATASET, { skipped: skippedList, stats })
    const exDailyKeys = new Set(exDailyActions.map((action) => `${action.code}:${action.date}`))
    for (const row of tpex.json) {
      const code = String(row?.SecuritiesCompanyCode ?? '').trim()
      if (!codeSet.has(code)) continue
      const date = rocToIso(row?.ExRrightsExDividendDate)
      if (date <= priceWindow.start || date > priceWindow.end) continue
      if (!exDailyKeys.has(`${code}:${date}`)) {
        fail(`${TPEX_EXDAILYQ_DATASET} 缺少滾動快照已知的母體除權息事件 ${code}（${dateLabel(date)}），可能尚未公布`)
      }
    }
    actions.push(...exDailyActions)
  } else {
    skippedList.push(...prepostSkipped)
    if (stats) stats.rows += prepostStats.rows
    actions.push(...parseTpexPrepostActions(tpex.json, priceWindow, codeSet))
  }
  actions.sort((left, right) => left.code.localeCompare(right.code) || left.date.localeCompare(right.date))
  return { actions, sources, skipped: skippedList }
}

export function twseEventRows(
  json,
  dataset,
  codes,
  priceWindow,
  { responseWindow = priceWindow, requireBindableBody = false, requireData = false, skipped = null, stats = null } = {},
) {
  const status = twseResponseStatus(json, dataset, { allowNoData: true })
  if (status === 'NO_DATA') {
    if (JSON.stringify(Object.keys(json).sort()) !== JSON.stringify(['stat'])) {
      fail(`${dataset} stat=NO_DATA body 不是官方 exact generic shape`)
    }
    if (requireBindableBody) fail(`${dataset} coverage probe 不得以 generic NO_DATA 充當可綁定回應`)
    if (requireData) fail(`${dataset} coverage probe 必須至少有一列官方事件`)
    return []
  }
  const action = dataset === 'TWSE TWTAUU' ? 'TWTAUU' : dataset === 'TWSE TWTB8U' ? 'TWTB8U' : null
  const titleNeedle = action === 'TWTAUU' ? '減資' : action === 'TWTB8U' ? '變更股票面額' : null
  if (!action || !String(json?.title ?? '').includes(titleNeedle)) {
    fail(`${dataset} response dataset fingerprint 不一致`)
  }
  const expectedStart = ymd(responseWindow.start)
  const expectedEnd = ymd(responseWindow.end)
  if (action === 'TWTAUU') {
    if (String(json?.strDate ?? '') !== expectedStart || String(json?.endDate ?? '') !== expectedEnd) {
      fail(`${dataset} response range 與 coverage window 不一致`)
    }
  } else if (
    json?.params?.action !== action
    || json.params.startDate !== expectedStart
    || json.params.endDate !== expectedEnd
    || json.params.response !== 'json'
  ) fail(`${dataset} response params 與 coverage window 不一致`)
  const data = json?.data
  const fields = json?.fields
  if (!Array.isArray(data) || !Array.isArray(fields)) fail(`${dataset} fields/data 必須是 array`)
  if (
    fields.some((field) => typeof field !== 'string' || !field.trim())
    || new Set(fields).size !== fields.length
  ) fail(`${dataset} fields 必須是非空且不重複的字串`)
  if (requireData && data.length === 0) fail(`${dataset} coverage probe 必須至少有一列官方事件`)
  const dateIndex = colIndex(fields, '恢復買賣日期')
  const codeIndex = colIndex(fields, '股票代號')
  const codeSet = new Set(codes)
  parseIsoDate(responseWindow.start, `${dataset} coverage start`)
  parseIsoDate(responseWindow.end, `${dataset} coverage end`)
  if (responseWindow.start > responseWindow.end) fail(`${dataset} coverage window 起訖顛倒`)
  const validatedRows = []
  let skippedHere = 0
  if (stats) stats.rows += data.length
  for (const [index, row] of data.entries()) {
    if (!Array.isArray(row) || row.length !== fields.length) {
      fail(`${dataset} data[${index}] 欄數必須 exact 等於 fields`)
    }
    const code = String(row[codeIndex] ?? '').trim()
    if (!TWSE_SECURITY_ID.test(code)) fail(`${dataset} data[${index}] 股票代號不合法：${code || '空白'}`)
    const canSkipNonTarget = Array.isArray(skipped) && !codeSet.has(code)
    const rawDate = row[dateIndex]
    const date = officialRocDate(rawDate)
    if (!date) {
      if (canSkipNonTarget) {
        skipped.push({ source: dataset, stock_id: code, reason: 'INVALID_TWSE_EVENT_DATE', raw_date: sanitizeGapFilename(String(rawDate ?? '')) })
        skippedHere += 1
        continue
      }
      fail(`${dataset} data[${index}] ${code} 恢復買賣日期無法解析：${rawDate}`)
    }
    try {
      parseIsoDate(date, `${dataset} ${code} 恢復買賣日期`)
    } catch (error) {
      if (canSkipNonTarget) {
        skipped.push({ source: dataset, stock_id: code, reason: 'INVALID_TWSE_EVENT_DATE', raw_date: sanitizeGapFilename(String(rawDate ?? '')) })
        skippedHere += 1
        continue
      }
      throw error
    }
    if (date < responseWindow.start || date > responseWindow.end) {
      fail(
        `${dataset} data[${index}] ${dateLabel(date)} 不在 coverage `
        + `${dateLabel(responseWindow.start)}→${dateLabel(responseWindow.end)}`,
      )
    }
    validatedRows.push({ row, code, date })
  }
  // 整份來源每一列都壞：不是「零件事件」，照原版停。
  if (data.length > 0 && skippedHere === data.length) fail(`${dataset} 全部 ${data.length} 列日期都無法解析，不能當成沒有事件`)
  return validatedRows
    .filter(({ code, date }) => codeSet.has(code) && date > priceWindow.start && date <= priceWindow.end)
    .map(({ row }) => row)
}

export function tpexSuspensionYears(priceWindow) {
  parseIsoDate(priceWindow.start, 'TPEx 暫停交易 price start')
  parseIsoDate(priceWindow.end, 'TPEx 暫停交易 price end')
  if (priceWindow.start > priceWindow.end) {
    fail(`TPEx 暫停交易日期窗顛倒：${priceWindow.start} → ${priceWindow.end}`)
  }
  const startYear = Number(priceWindow.start.slice(0, 4))
  const endYear = Number(priceWindow.end.slice(0, 4))
  /** @type {string[]} */
  const years = []
  for (let year = startYear; year <= endYear; year += 1) years.push(String(year))
  return years
}

export function tpexSprcHisUrl(year) {
  const yearText = String(year ?? '').trim()
  if (!/^\d{4}$/.test(yearText)) fail(`TPEx sprcHis 年份必須是四位西元年：${yearText || '空白'}`)
  return `https://www.tpex.org.tw/www/zh-tw/bulletin/sprcHis?date=${yearText}&cate=&response=json`
}

function normalizeSprcHisDate(value) {
  if (value == null) return ''
  const text = String(value).trim()
  return text === '-' ? '' : text
}

function evaluateTpexSuspensionRows(rawRows, parseRow, codes, priceWindow, { label, source, dashAsEmpty = false, skipped = null, stats = null }) {
  if (stats) stats.rows += rawRows.length
  const codeSet = new Set(codes)
  let skippedHere = 0
  const rows = rawRows.filter((rawRow, index) => {
    const { code, rawSuspended, rawResumed } = parseRow(rawRow, index)
    // B-P1-21：日期照原版逐格判讀（`未定`／`--` 不先轉成空值）；本集標的的壞日期照舊停。
    // A-P1-02 只核可「非本集列的復牌日異常」；停牌日壞掉、兩格全空，不論哪一檔都照原版停。
    const suspendedText = dashAsEmpty ? normalizeSprcHisDate(rawSuspended) : rawSuspended
    const resumedText = dashAsEmpty ? normalizeSprcHisDate(rawResumed) : rawResumed
    const isTarget = codeSet.has(code)
    const suspended = rocToIso(suspendedText)
    if (suspendedText && !suspended) fail(`${label} ${code} 停牌日無法解析`)
    if (suspended) parseIsoDate(suspended, `${label} ${code} 停牌日`)
    /** @type {string | null} */
    let resumed = null
    try {
      resumed = rocToIso(resumedText)
      if (resumedText && !resumed) fail(`${label} ${code} 復牌日無法解析`)
      if (resumed) parseIsoDate(resumed, `${label} ${code} 復牌日`)
    } catch (error) {
      if (!isTarget && TWSE_SECURITY_ID.test(code) && Array.isArray(skipped)) {
        skipped.push({ source, stock_id: code, reason: 'INVALID_TPEX_RESUMPTION_DATE' })
        skippedHere += 1
        return false
      }
      throw error
    }
    if (!suspended && !resumed) fail(`${label} ${code} 停／復牌日全空`)
    return isTarget && [suspended, resumed].some((date) => (
      date && date > priceWindow.start && date <= priceWindow.end
    ))
  })
  // 整份來源每一列都壞：不是「零件停復牌」，照原版停。
  if (rawRows.length > 0 && skippedHere === rawRows.length) {
    fail(`${label} 全部 ${rawRows.length} 列復牌日都無法解析，不能當成沒有停復牌`)
  }
  return rows
}

export function tpexSuspensionRows(json, codes, priceWindow, { skipped = null, stats = null } = {}) {
  if (!Array.isArray(json) || json.length === 0) fail(`${TPEX_SPENDI_DATASET} root 必須是非空 array`)
  return evaluateTpexSuspensionRows(json, (row, index) => {
    for (const key of ['SecuritiesCompanyCode', 'DateOfSuspendedTrading', 'DateOfResumedTrading']) {
      if (!Object.hasOwn(row ?? {}, key)) fail(`${TPEX_SPENDI_DATASET}[${index}] 缺 dataset fingerprint 欄 ${key}`)
    }
    const code = String(row?.SecuritiesCompanyCode ?? '').trim()
    if (!code) fail(`${TPEX_SPENDI_DATASET}[${index}] SecuritiesCompanyCode 空白`)
    return { code, rawSuspended: row.DateOfSuspendedTrading, rawResumed: row.DateOfResumedTrading }
  }, codes, priceWindow, { label: TPEX_SPENDI_DATASET, source: TPEX_SPENDI_DATASET, dashAsEmpty: false, skipped, stats })
}

export function tpexSprcHisRows(json, expectedYear, codes, priceWindow, { skipped = null, stats = null } = {}) {
  const year = String(expectedYear ?? '').trim()
  if (!/^\d{4}$/.test(year)) fail(`${TPEX_SPRCHIS_DATASET} 查詢年份必須是四位西元年：${year || '空白'}`)
  const label = `${TPEX_SPRCHIS_DATASET} ${year}`
  if (!json || typeof json !== 'object' || Array.isArray(json)) fail(`${label} root 必須是 object`)
  const status = String(json.stat ?? '').trim()
  if (status !== 'ok') fail(`${label} stat=${status || '缺值'} 必須是 ok`)
  if (String(json.date ?? '').trim() !== year) fail(`${label} date=${json.date ?? '缺值'} 與查詢年份 ${year} 不一致`)
  if (!Array.isArray(json.tables) || json.tables.length !== 1 || !json.tables[0] || typeof json.tables[0] !== 'object' || Array.isArray(json.tables[0])) {
    fail(`${label} tables 必須是單一表格`)
  }
  const table = json.tables[0]
  if (String(table.date ?? '').trim() !== year) fail(`${label} tables[0].date=${table.date ?? '缺值'} 與查詢年份 ${year} 不一致`)
  const { fields, data, totalCount } = table
  if (!Array.isArray(fields) || fields.length !== TPEX_SPRCHIS_FIELDS.length || fields.some((field, i) => field !== TPEX_SPRCHIS_FIELDS[i])) {
    fail(`${label} fields 與預期八欄名稱或順序不一致`)
  }
  if (!Array.isArray(data)) fail(`${label} data 必須是 array`)
  if (!Number.isInteger(totalCount) || totalCount !== data.length) {
    fail(`${label} totalCount=${describeValue(totalCount)} 與資料列數 ${data.length} 不一致`)
  }
  if (data.length === 0) return []
  const codeIndex = colIndex(fields, '有價證券代號')
  const suspendedIndex = colIndex(fields, '暫停交易日期')
  const resumedIndex = colIndex(fields, '恢復交易日期')
  return evaluateTpexSuspensionRows(data, (row, index) => {
    if (!Array.isArray(row) || row.length !== TPEX_SPRCHIS_FIELDS.length) fail(`${label}[${index}] 欄數必須 exact 等於 8`)
    const code = String(row[codeIndex] ?? '').trim()
    if (!code) fail(`${label}[${index}] 有價證券代號 空白`)
    return { code, rawSuspended: row[suspendedIndex], rawResumed: row[resumedIndex] }
  }, codes, priceWindow, { label, source: TPEX_SPRCHIS_DATASET, dashAsEmpty: true, skipped, stats })
}

export async function collectExclusionChecks({ priceWindow, codes, fetcher, skipped = null, stats = null }) {
  // 窄窗無事件時 TWSE 只回通用 {stat}，body 本身無法綁定請求範圍。
  // 因此減資／面額變更改抓滾動 12 個月 positive-control window，要求官方
  // 回可綁定日期／action 的 OK body，再在本機只過濾 priceWindow 與目標 codes。
  // 稀疏 endpoint 合法的空 data 仍代表這個已綁定範圍是 0 事件。
  // 不用當年 YTD：年初在第一筆事件前本來就是 0 列，會把合法 Friday 產線鎖死。
  const coverageWindow = exclusionCoverageWindow(priceWindow)
  const startYmd = ymd(coverageWindow.start)
  const endYmd = ymd(priceWindow.end)
  const descriptors = [
    {
      key: 'twseReduction',
      dataset: 'TWSE TWTAUU',
      url: `https://www.twse.com.tw/exchangeReport/TWTAUU?startDate=${startYmd}&endDate=${endYmd}&response=json`,
    },
    {
      key: 'twsePar',
      dataset: 'TWSE TWTB8U',
      url: `https://www.twse.com.tw/exchangeReport/TWTB8U?startDate=${startYmd}&endDate=${endYmd}&response=json`,
    },
  ]
  /** @type {Record<string, any>} */
  const responses = {}
  /** @type {Array<{ dataset: string, url: string, raw_sha256: string }>} */
  const sources = []
  for (const descriptor of descriptors) {
    const response = await fetchPinned(fetcher, descriptor.url, `reveal_scan_${descriptor.key}_${startYmd}_${endYmd}`)
    responses[descriptor.key] = response.json
    sources.push({ dataset: descriptor.dataset, url: descriptor.url, raw_sha256: response.raw_sha256 })
  }
  const skippedList = Array.isArray(skipped) ? skipped : []
  const options = { responseWindow: coverageWindow, requireBindableBody: true, requireData: false, skipped: skippedList, stats }
  const reductionRows = twseEventRows(responses.twseReduction, 'TWSE TWTAUU', codes, priceWindow, options)
  const parRows = twseEventRows(responses.twsePar, 'TWSE TWTB8U', codes, priceWindow, options)
  /** @type {any[]} */
  const suspensionRows = []
  for (const year of tpexSuspensionYears(priceWindow)) {
    const url = tpexSprcHisUrl(year)
    const response = await fetchPinned(fetcher, url, `reveal_scan_tpexSuspension_${year}`)
    sources.push({ dataset: TPEX_SPRCHIS_DATASET, url, raw_sha256: response.raw_sha256 })
    suspensionRows.push(...tpexSprcHisRows(response.json, year, codes, priceWindow, { skipped: skippedList, stats }))
  }
  const result = {
    twse_reduction_resume_rows: reductionRows.length,
    twse_par_value_resume_rows: parRows.length,
    tpex_target_suspension_rows: suspensionRows.length,
    sources,
  }
  if (reductionRows.length || parRows.length || suspensionRows.length) {
    fail(`計價窗有未涵蓋資本／停復牌事件：TWTAUU=${reductionRows.length}、TWTB8U=${parRows.length}、TPEx suspension=${suspensionRows.length}`)
  }
  return result
}

function actionCalculation(startClose, endClose, actions) {
  const start = strictPositive(startClose)
  const end = strictPositive(endClose)
  if (start === null || end === null) fail('報酬起訖收盤必須是正數')
  let shares = 1
  let cashflow = 0
  let stockShares = 0
  let subscriptionShares = 0
  let subscriptionCost = 0
  const normalizedActions = []
  for (const [index, raw] of [...actions].sort((a, b) => a.date.localeCompare(b.date)).entries()) {
    const action = normalizeAction(raw, `corporate_actions[${index}]`)
    const before = shares
    cashflow += before * action.cash_dividend
    const currentSubscriptionCost = before * action.subscription_ratio * action.subscription_price
    cashflow -= currentSubscriptionCost
    const currentStockShares = before * action.stock_dividend_ratio
    const currentSubscriptionShares = before * action.subscription_ratio
    stockShares += currentStockShares
    subscriptionShares += currentSubscriptionShares
    subscriptionCost += currentSubscriptionCost
    shares += currentStockShares + currentSubscriptionShares
    normalizedActions.push(action)
  }
  const cashPerInitialShare = cashflow + subscriptionCost
  const types = []
  if (cashPerInitialShare > 0) types.push('cash_dividend')
  if (stockShares > 0) types.push('stock_dividend')
  if (subscriptionShares > 0) types.push('subscription')
  return {
    returnPct: ((end * shares + cashflow) / start - 1) * 100,
    cashPerInitialShare,
    stockSharesPerInitialShare: stockShares,
    subscriptionSharesPerInitialShare: subscriptionShares,
    subscriptionCostPerInitialShare: subscriptionCost,
    endingSharesPerInitialShare: shares,
    types,
    actions: normalizedActions,
  }
}

function sourceFor(sources, id) {
  const source = sources.find((candidate) => candidate.source_id === id)
  if (!source) fail(`公司行動找不到 source_evidence_id=${id}`)
  return source
}

const SOURCE_ENDPOINTS = {
  'TWSE MI_INDEX': ['www.twse.com.tw', '/rwd/zh/afterTrading/MI_INDEX'],
  'TPEx dailyQuotes': ['www.tpex.org.tw', '/www/zh-tw/afterTrading/dailyQuotes'],
  'TWSE TWT49U/TWT49UDetail': ['www.twse.com.tw', '/rwd/zh/exRight/TWT49U'],
  'TWSE TWT49UDetail': ['www.twse.com.tw', '/rwd/zh/exRight/TWT49UDetail'],
  'TPEx tpex_exright_prepost': ['www.tpex.org.tw', '/openapi/v1/tpex_exright_prepost'],
  'TPEx exDailyQ': ['www.tpex.org.tw', '/www/zh-tw/bulletin/exDailyQ'],
  'TWSE TWTAUU': ['www.twse.com.tw', '/exchangeReport/TWTAUU'],
  'TWSE TWTB8U': ['www.twse.com.tw', '/exchangeReport/TWTB8U'],
  'TPEx tpex_spendi_history': ['www.tpex.org.tw', '/openapi/v1/tpex_spendi_history'],
  'TPEx sprcHis': ['www.tpex.org.tw', '/www/zh-tw/bulletin/sprcHis'],
}

function validateOfficialUrl(value, dataset, role, label) {
  const endpoint = SOURCE_ENDPOINTS[dataset]
  if (!endpoint) fail(`${label} dataset=${dataset} 不在官方 source allowlist`)
  let parsed
  try {
    parsed = new URL(String(value ?? ''))
  } catch {
    fail(`${label} URL 不合法`)
  }
  const [hostname, pathname] = endpoint
  if (
    parsed.protocol !== 'https:'
    || parsed.hostname !== hostname
    || parsed.port
    || parsed.username
    || parsed.password
    || parsed.pathname !== pathname
  ) fail(`${label} 不是 ${dataset} 凍結的官方 endpoint`)
  if (dataset === 'TWSE MI_INDEX') {
    const expectedType = String(role ?? '').startsWith('基準：') ? 'IND' : 'ALLBUT0999'
    if (parsed.searchParams.get('type') !== expectedType || parsed.searchParams.get('response') !== 'json') {
      fail(`${label} TWSE MI_INDEX type/response 不符 role`)
    }
  }
  if (dataset === 'TPEx dailyQuotes' && parsed.searchParams.get('response') !== 'json') {
    fail(`${label} TPEx dailyQuotes response 不符`)
  }
  if (dataset === TPEX_EXDAILYQ_DATASET && parsed.searchParams.get('response') !== 'json') {
    fail(`${label} TPEx exDailyQ response 不符`)
  }
  if (dataset === TPEX_SPRCHIS_DATASET) {
    const keys = [...parsed.searchParams.keys()].sort().join(',')
    if (keys !== 'cate,date,response' || !/^\d{4}$/.test(parsed.searchParams.get('date') ?? '') || parsed.searchParams.get('cate') !== '' || parsed.searchParams.get('response') !== 'json') {
      fail(`${label} TPEx sprcHis query 參數不符`)
    }
  }
  if (dataset.startsWith('TWSE TWT49U') && parsed.searchParams.get('response') !== 'json') {
    fail(`${label} TWSE 除權息 response 不符`)
  }
  return parsed
}

function validateSourceTraceEntry(source, label) {
  if (!source?.dataset || !source?.role) fail(`${label} 缺 dataset/role`)
  const urls = source.urls ?? (source.url ? [source.url] : [])
  const hashes = source.raw_sha256
  const hashList = Array.isArray(hashes) ? hashes : [hashes]
  if (!Array.isArray(urls) || urls.length === 0) fail(`${label} 缺官方 URL`)
  if (urls.length !== hashList.length) fail(`${label} URL/raw SHA cardinality 不一致`)
  for (const [index, url] of urls.entries()) validateOfficialUrl(url, source.dataset, source.role, `${label}.urls[${index}]`)
  if (hashList.length === 0 || hashList.some((hash) => !HEX64.test(String(hash ?? '')))) {
    fail(`${label} 缺 pinned raw SHA`)
  }
}

function readPinnedRaw(podcastDir, hash, label) {
  if (!HEX64.test(String(hash ?? ''))) fail(`${label} raw SHA 不合法`)
  const file = path.join(podcastDir, 'data', 'raw', `${hash}.json`)
  if (!fs.existsSync(file)) fail(`${label} 缺 content-addressed raw：data/raw/${hash}.json`)
  if (sha256File(file) !== hash) fail(`${label} raw 檔內容 SHA 與檔名不一致`)
  try {
    return JSON.parse(fs.readFileSync(fridayArtifactFileForPath(file), 'utf8'))
  } catch {
    fail(`${label} raw 檔不是合法 JSON`)
  }
}

function evidenceRegistry(doc) {
  const registry = new Map()
  for (const row of doc.rows) {
    for (const source of row.source_trace) {
      if (!source.source_id) continue
      const descriptor = {
        source_id: source.source_id,
        dataset: source.dataset,
        url: source.url,
        raw_sha256: source.raw_sha256,
      }
      const existing = registry.get(source.source_id)
      if (existing && JSON.stringify(existing) !== JSON.stringify(descriptor)) {
        fail(`source_id=${source.source_id} 在不同 rows 的 evidence descriptor 不一致`)
      }
      registry.set(source.source_id, descriptor)
    }
  }
  return registry
}

function actionsFromPinnedRaw(doc, codes, priceWindow, podcastDir) {
  const codeSet = new Set(codes)
  const registry = evidenceRegistry(doc)
  const actions = []
  const twseSource = registry.get('twse_corporate_actions')
  const tpexSource = registry.get('tpex_corporate_actions')
  if (doc.rows.some((row) => row.market === '上市') && !twseSource) fail('raw replay 缺 TWSE primary corporate action evidence')
  if (doc.rows.some((row) => row.market === '上櫃') && !tpexSource) fail('raw replay 缺 TPEx primary corporate action evidence')

  if (twseSource) {
    const twseJson = readPinnedRaw(podcastDir, twseSource.raw_sha256, 'TWSE corporate actions')
    const { data: twseData, indexes } = readTwseCorporateActions(twseJson, priceWindow, 'TWSE TWT49U raw replay')
    for (const row of twseData) {
      const code = String(row[indexes.code] ?? '').trim()
      if (!codeSet.has(code)) continue
      const date = rocChineseDate(row[indexes.date])
      if (!date) fail(`TWSE TWT49U raw replay ${code} 日期無法解析`)
      parseIsoDate(date, `TWSE TWT49U raw replay ${code} 日期`)
      if (date <= priceWindow.start || date > priceWindow.end) continue
      const kind = String(row[indexes.kind] ?? '').trim()
      let cash = kind.includes('息') ? strictNonNegative(num(row[indexes.value]), `${code}:${date} raw 權值+息值`) : 0
      let stockRatio = 0
      let subscriptionRatio = 0
      let subscriptionPrice = 0
      let sourceEvidenceId = 'twse_corporate_actions'
      if (kind.includes('權')) {
        const parts = String(row[indexes.detail] ?? '').replace(/[^\w,.-]/g, '').split(',')
        if (parts.length !== 2 || !parts[0] || !parts[1]) fail(`TWSE TWT49U raw replay ${code}:${date} detail key 不合法`)
        sourceEvidenceId = `twse_corporate_action_detail_${code}_${ymd(date)}`
        const detailSource = registry.get(sourceEvidenceId)
        if (!detailSource) fail(`raw replay 缺 ${sourceEvidenceId}`)
        const detailUrl = new URL(detailSource.url)
        if (detailUrl.searchParams.get('STK_NO') !== parts[0] || detailUrl.searchParams.get('T1') !== parts[1]) {
          fail(`${sourceEvidenceId} URL key 與 TWT49U raw 不一致`)
        }
        const detailJson = readPinnedRaw(podcastDir, detailSource.raw_sha256, sourceEvidenceId)
        const detailMap = parseTwseCorporateActionDetail(detailJson, code, sourceEvidenceId)
        cash = parseTwseDetailNumber(detailMap, '(每股配發現金股利)除息')
        stockRatio = parseTwseDetailNumber(detailMap, 'A. 按普通股股東持股比例每千股無償配股') / 1000
        subscriptionRatio = parseTwseDetailNumber(detailMap, '按股東持股比例每千股認購') / 1000
        subscriptionPrice = parseTwseDetailNumber(detailMap, '每股認購金額')
        validateCorporateActionNumbers(
          { cash_dividend: cash, stock_dividend_ratio: stockRatio, subscription_ratio: subscriptionRatio, subscription_price: subscriptionPrice },
          { table: 'TWSE TWT49UDetail', rawValues: { subscription_price: detailMap['每股認購金額'] } },
        )
      }
      actions.push(normalizeAction({
        code,
        date,
        cash_dividend: cash,
        stock_dividend_ratio: stockRatio,
        subscription_ratio: subscriptionRatio,
        subscription_price: subscriptionPrice,
        source_evidence_id: sourceEvidenceId,
      }, `TWSE raw action ${code}:${date}`))
    }
  }

  if (tpexSource) {
    const tpexJson = readPinnedRaw(podcastDir, tpexSource.raw_sha256, 'TPEx corporate actions')
    if (tpexSource.dataset === TPEX_PREPOST_DATASET) {
      validateTpexCorporateActionCoverage(tpexJson, priceWindow, 'TPEx corporate actions raw replay', { codeSet, skipped: [] })
      actions.push(...parseTpexPrepostActions(tpexJson, priceWindow, codeSet, 'TPEx corporate actions raw replay', 'TPEx raw'))
    } else if (tpexSource.dataset === TPEX_EXDAILYQ_DATASET) {
      actions.push(...parseTpexExDailyQActions(tpexJson, priceWindow, codeSet, 'TPEx exDailyQ raw replay', { skipped: [] }))
    } else {
      fail(`TPEx corporate actions raw replay 不支援的 dataset：${tpexSource.dataset}`)
    }
  }
  return actions.sort((left, right) => left.code.localeCompare(right.code) || left.date.localeCompare(right.date))
}

function verifyExclusionRaw(doc, codes, priceWindow, podcastDir) {
  const sources = doc.meta.corporate_action_exclusion_checks.sources
  const reductionSource = sources.find((source) => source.dataset === 'TWSE TWTAUU')
  const parSource = sources.find((source) => source.dataset === 'TWSE TWTB8U')
  const legacyTpexSources = sources.filter((source) => source.dataset === TPEX_SPENDI_DATASET)
  const sprcHisSources = sources.filter((source) => source.dataset === TPEX_SPRCHIS_DATASET)
  if (legacyTpexSources.length > 0 && sprcHisSources.length > 0) {
    fail('corporate_action_exclusion_checks.sources 不能混用 TPEx tpex_spendi_history 與 TPEx sprcHis')
  }
  const coverageWindow = exclusionCoverageWindow(priceWindow)
  const options = { responseWindow: coverageWindow, requireBindableBody: true, requireData: false, skipped: [] }
  const reduction = twseEventRows(
    readPinnedRaw(podcastDir, reductionSource.raw_sha256, 'TWSE TWTAUU'),
    'TWSE TWTAUU', codes, priceWindow, options,
  )
  const par = twseEventRows(
    readPinnedRaw(podcastDir, parSource.raw_sha256, 'TWSE TWTB8U'),
    'TWSE TWTB8U', codes, priceWindow, options,
  )
  let suspensionCount = 0
  if (legacyTpexSources.length === 1) {
    suspensionCount = tpexSuspensionRows(
      readPinnedRaw(podcastDir, legacyTpexSources[0].raw_sha256, TPEX_SPENDI_DATASET),
      codes, priceWindow, { skipped: [] },
    ).length
  } else if (sprcHisSources.length > 0) {
    for (const source of sprcHisSources) {
      const year = new URL(source.url).searchParams.get('date') ?? ''
      suspensionCount += tpexSprcHisRows(
        readPinnedRaw(podcastDir, source.raw_sha256, `${TPEX_SPRCHIS_DATASET} ${year}`),
        year, codes, priceWindow, { skipped: [] },
      ).length
    }
  } else {
    fail('corporate_action_exclusion_checks.sources 缺 TPEx 暫停交易來源')
  }
  const expected = doc.meta.corporate_action_exclusion_checks
  if (
    reduction.length !== expected.twse_reduction_resume_rows
    || par.length !== expected.twse_par_value_resume_rows
    || suspensionCount !== expected.tpex_target_suspension_rows
  ) fail('corporate action exclusion counts 與 pinned raw 不一致')
}

function verifyPinnedRawEvidence(doc, lock, podcastDir, windows) {
  const calendarDays = new Map()
  for (const entry of doc.meta.trading_calendar.observations) {
    const twseRaw = readPinnedRaw(podcastDir, entry.twse_source_sha256, `calendar ${entry.date} TWSE`)
    const tpexRaw = readPinnedRaw(podcastDir, entry.tpex_source_sha256, `calendar ${entry.date} TPEx`)
    const twse = parseTwseDay(twseRaw, entry.date)
    const tpex = parseTpexDay(tpexRaw, entry.date)
    if (twse.status !== tpex.status || twse.status !== entry.status) {
      fail(`calendar ${entry.date} raw status 與 snapshot 不一致`)
    }
    calendarDays.set(entry.date, { twse, tpex })
  }

  const requiredDates = [windows.priceWindow.start, ...windows.priceWindow.session_dates]
  for (const row of doc.rows) {
    for (const date of requiredDates) {
      const day = calendarDays.get(date)
      if (!day) fail(`${row.id} 缺 ${date} raw calendar day`)
      const twseQuote = day.twse.quotes[row.id]
      const tpexQuote = day.tpex.quotes[row.id]
      if (Boolean(twseQuote) === Boolean(tpexQuote)) fail(`${row.id} ${date} raw 行情不是 exact 單一市場`)
      const actualMarket = tpexQuote ? '上櫃' : '上市'
      if (actualMarket !== row.market) fail(`${row.id} market=${row.market} 與 raw 行情市場 ${actualMarket} 不一致`)
      if (date === windows.priceWindow.start && (tpexQuote ?? twseQuote).close !== row.close_start) {
        fail(`${row.id} close_start 與 raw 行情不一致`)
      }
      if (date === windows.priceWindow.end && (tpexQuote ?? twseQuote).close !== row.close_end) {
        fail(`${row.id} close_end 與 raw 行情不一致`)
      }
    }
  }

  const benchmark = doc.meta.benchmark
  const benchmarkStartRaw = readPinnedRaw(podcastDir, benchmark.raw_sha256[0], 'benchmark start')
  const benchmarkEndRaw = readPinnedRaw(podcastDir, benchmark.raw_sha256[1], 'benchmark end')
  if (
    parseBenchmark(benchmarkStartRaw, benchmark.start_date) !== benchmark.start_value
    || parseBenchmark(benchmarkEndRaw, benchmark.end_date) !== benchmark.end_value
  ) fail('benchmark value 與 pinned raw 不一致')

  const rawActions = actionsFromPinnedRaw(doc, lock.scoring_population.codes.map(String), windows.priceWindow, podcastDir)
  const storedActions = doc.rows
    .flatMap((row) => row.corporate_actions ?? [])
    .map((action, index) => normalizeAction(action, `stored raw comparison[${index}]`))
    .sort((left, right) => left.code.localeCompare(right.code) || left.date.localeCompare(right.date))
  if (JSON.stringify(rawActions) !== JSON.stringify(storedActions)) {
    fail('corporate actions 與 pinned official raw 不是 exact equality')
  }
  verifyExclusionRaw(doc, lock.scoring_population.codes.map(String), windows.priceWindow, podcastDir)

  const otherHashes = [
    ...doc.rows.flatMap((row) => row.source_trace.flatMap((source) => (
      Array.isArray(source.raw_sha256) ? source.raw_sha256 : [source.raw_sha256]
    ))),
    ...doc.meta.corporate_action_exclusion_checks.sources.map((source) => source.raw_sha256),
  ]
  for (const hash of new Set(otherHashes)) readPinnedRaw(podcastDir, hash, 'source trace')
  return true
}

export function buildRevealScanContract({
  episodeArg,
  lock,
  sourceCalls,
  calendar,
  marketDays,
  benchmark,
  corporateActions,
  corporateActionSources,
  exclusionChecks,
  mainline = false,
}) {
  const { codes } = validateLock(lock)
  if (!/^ep\d+$/.test(String(episodeArg ?? ''))) fail('episodeArg 必須是 ep<N>')
  validateEpisodeBinding(lock, episodeArg)
  if (!Array.isArray(sourceCalls)) fail('source published calls 必須是 array')
  const scoredCalls = sourceCalls.filter((call) => call.scored !== false)
  exactCodeSet(scoredCalls.map((call) => call.code), codes, 'source scored calls')
  const callByCode = new Map(scoredCalls.map((call) => [String(call.code), call]))
  for (const code of codes) {
    if (!String(callByCode.get(code)?.name ?? '').trim()) fail(`source call ${code} 缺 name`)
  }

  const { priceWindow, observationWindow } = deriveWindowsFromPinnedCalendar(lock, calendar)
  const requiredDates = [priceWindow.start, ...priceWindow.session_dates]
  if (!marketDays || typeof marketDays !== 'object') fail('marketDays 缺值')
  const calendarByDate = new Map(calendar.observations.map((row) => [row.date, row]))
  for (const date of requiredDates) {
    if (marketDays[date]?.status !== 'COMPLETE') fail(`${dateLabel(date)} 不是完整雙市場交易日`)
    const pinned = calendarByDate.get(date)
    if (
      pinned?.twse_source_sha256 !== marketDays[date]?.twse?.raw_sha256
      || pinned?.tpex_source_sha256 !== marketDays[date]?.tpex?.raw_sha256
    ) fail(`${dateLabel(date)} marketDays 與 pinned trading calendar SHA 不一致`)
  }

  for (const key of ['name', 'start_date', 'end_date', 'start_value', 'end_value', 'return_pct']) {
    if (!Object.hasOwn(benchmark ?? {}, key)) fail(`benchmark 缺 ${key}`)
  }
  if (benchmark.name !== BENCHMARK_NAME) fail(`benchmark.name 必須是 ${BENCHMARK_NAME}`)
  if (benchmark.start_date !== priceWindow.start || benchmark.end_date !== priceWindow.end) fail('benchmark 日期與 price_window 不一致')
  const benchmarkStart = strictPositive(benchmark.start_value)
  const benchmarkEnd = strictPositive(benchmark.end_value)
  const benchmarkReturn = strictFinite(benchmark.return_pct)
  if (benchmarkStart === null || benchmarkEnd === null || benchmarkReturn === null) fail('benchmark 數值必須嚴格有限且點位 > 0')
  if (Math.abs(((benchmarkEnd / benchmarkStart - 1) * 100) - benchmarkReturn) > 0.0005) fail('benchmark.return_pct 重算不符')

  if (!Array.isArray(corporateActions) || !Array.isArray(corporateActionSources)) fail('corporate action inputs 不合法')
  const normalizedActions = corporateActions.map((action, index) => normalizeAction(action, `corporateActions[${index}]`))
  const actionKeys = new Set()
  for (const action of normalizedActions) {
    const key = `${action.code}:${action.date}`
    if (actionKeys.has(key)) fail(`corporateActions 有重複 code/date：${key}`)
    actionKeys.add(key)
  }
  const sourceIds = new Set()
  for (const [index, source] of corporateActionSources.entries()) {
    if (!source?.source_id || !source?.dataset || !source?.url || !HEX64.test(String(source?.raw_sha256 ?? ''))) {
      fail(`corporateActionSources[${index}] 缺 source_id/dataset/url/raw_sha256`)
    }
    if (sourceIds.has(source.source_id)) fail(`corporateActionSources source_id 重複：${source.source_id}`)
    sourceIds.add(source.source_id)
  }
  const tpexActionSources = corporateActionSources.filter((source) => TPEX_ACTION_DATASETS.has(source.dataset))
  if (tpexActionSources.length > 1) {
    fail('一份掃描只能有一種上櫃除權息來源，不能混用 tpex_exright_prepost 與 exDailyQ')
  }
  const tpexActionSource = tpexActionSources[0] ?? null
  if (
    exclusionChecks?.twse_reduction_resume_rows !== 0
    || exclusionChecks?.twse_par_value_resume_rows !== 0
    || exclusionChecks?.tpex_target_suspension_rows !== 0
  ) fail('corporate_action_exclusion_checks 必須三項皆 0')

  const rows = codes.map((code) => {
    let marketKey = null
    const quoteRecords = []
    for (const date of requiredDates) {
      const day = marketDays[date]
      const twseQuote = day.twse?.quotes?.[code]
      const tpexQuote = day.tpex?.quotes?.[code]
      if (twseQuote && tpexQuote) fail(`${code} ${dateLabel(date)} 同時出現在 TWSE 與 TPEx`)
      if (!twseQuote && !tpexQuote) fail(`${code} ${dateLabel(date)} 缺官方收盤（停牌或資料缺口）`)
      const currentMarket = tpexQuote ? 'tpex' : 'twse'
      if (marketKey && currentMarket !== marketKey) fail(`${code} 計價窗內市場身分漂移`)
      marketKey = currentMarket
      const quote = tpexQuote ?? twseQuote
      const close = strictPositive(quote.close)
      if (close === null) fail(`${code} ${dateLabel(date)} close=${describeValue(quote.close)} 不是正數`)
      quoteRecords.push({ date, close, name: String(quote.name ?? '').trim() })
    }
    const startClose = quoteRecords.find((quote) => quote.date === priceWindow.start)?.close
    const endClose = quoteRecords.find((quote) => quote.date === priceWindow.end)?.close
    const actions = normalizedActions.filter((action) => action.code === code && action.date > priceWindow.start && action.date <= priceWindow.end)
    for (const action of actions) {
      const source = sourceFor(corporateActionSources, action.source_evidence_id)
      const sourceMatchesMarket = marketKey === 'tpex'
        ? TPEX_ACTION_DATASETS.has(source.dataset) && source.dataset === tpexActionSource?.dataset
        : source.dataset.startsWith('TWSE TWT49U')
      if (!sourceMatchesMarket) {
        fail(`${code} ${action.date} 公司行動來源 ${source.dataset} 與行情市場 ${marketKey} 不一致`)
      }
    }
    const rawReturn = ((endClose / startClose) - 1) * 100
    const calculation = actionCalculation(startClose, endClose, actions)
    const market = marketKey === 'tpex' ? '上櫃' : '上市'
    const quoteSource = marketDays[priceWindow.start][marketKey]
    const endQuoteSource = marketDays[priceWindow.end][marketKey]
    const marketDataset = marketKey === 'tpex' ? 'TPEx dailyQuotes' : 'TWSE MI_INDEX'
    const actionDataset = marketKey === 'tpex'
      ? (tpexActionSource?.dataset ?? TPEX_PREPOST_DATASET)
      : 'TWSE TWT49U/TWT49UDetail'
    const primaryActionSource = marketKey === 'tpex'
      ? tpexActionSource
      : corporateActionSources.find((source) => source.dataset === actionDataset)
    if (!primaryActionSource) fail(`${code} 缺 ${actionDataset} source trace`)
    const sourceTrace = [{
      dataset: marketDataset,
      role: `${market}收盤價（${dateLabel(priceWindow.start)}、${dateLabel(priceWindow.end)}）`,
      urls: [quoteSource.url, endQuoteSource.url],
      raw_sha256: [quoteSource.raw_sha256, endQuoteSource.raw_sha256],
    }, {
      source_id: primaryActionSource.source_id,
      dataset: actionDataset,
      role: `公司行動查證（${dateLabel(observationWindow.start)}→${dateLabel(observationWindow.end)}，目標 ${actions.length} 列）`,
      url: primaryActionSource.url,
      raw_sha256: primaryActionSource.raw_sha256,
      ...(actions.some((action) => action.source_evidence_id === primaryActionSource.source_id)
        ? { event_sources: [primaryActionSource.source_id] }
        : {}),
    }, ...[...new Set(actions.map((action) => action.source_evidence_id))]
      .filter((sourceId) => sourceId !== primaryActionSource.source_id)
      .map((sourceId) => {
        const source = sourceFor(corporateActionSources, sourceId)
        return {
          source_id: source.source_id,
          dataset: source.dataset,
          role: `公司行動逐事件明細（${sourceId}）`,
          url: source.url,
          raw_sha256: source.raw_sha256,
          event_sources: [source.source_id],
        }
      }), {
      dataset: 'TWSE MI_INDEX',
      role: `基準：${BENCHMARK_NAME} ${dateLabel(priceWindow.start)} ${benchmarkStart} → ${dateLabel(priceWindow.end)} ${benchmarkEnd} ＝ ${benchmarkReturn.toFixed(6)}%`,
      urls: benchmark.source_urls,
      raw_sha256: benchmark.raw_sha256,
    }]
    const row = {
      id: code,
      name: String(callByCode.get(code).name).trim(),
      market,
      close_start: startClose,
      close_end: endClose,
      raw_pct: round(rawReturn, 6),
      adj_pct: round(calculation.returnPct, 6),
      published_return_pct: round(calculation.returnPct, 4),
      return_basis: 'total_return_adjusted',
      return_status: 'ok',
      corporate_action_flag: actions.length > 0,
      corporate_action_types: calculation.types,
      adjustment_method: actions.length ? 'official_event_total_return' : 'none_required_no_action_in_window',
      debug_raw_return_pct: round(rawReturn, 6),
      excess_pp_vs_taiex_total_return: round(round(calculation.returnPct, 4) - benchmarkReturn, 4),
      requested_end: priceWindow.end,
      resolved_end: priceWindow.end,
      trading_days_used: priceWindow.session_dates.length,
      price_window: { start: priceWindow.start, end: priceWindow.end },
      observation_window: { start: observationWindow.start, end: observationWindow.end },
      source_trace: sourceTrace,
    }
    if (actions.length) {
      row.corporate_actions = calculation.actions
      row.cash_dividend_per_share = round(calculation.cashPerInitialShare, 8)
      row.stock_dividend_ratio = round(calculation.stockSharesPerInitialShare, 8)
      row.subscription_ratio = round(calculation.subscriptionSharesPerInitialShare, 8)
      row.subscription_cost_per_initial_share = round(calculation.subscriptionCostPerInitialShare, 8)
      row.ending_shares_per_initial_share = round(calculation.endingSharesPerInitialShare, 8)
    }
    return row
  })

  exactCodeSet(rows.map((row) => row.id), codes, 'producer rows')
  const episodeNumber = Number(episodeArg.slice(2))
  const isFridayPublished = mainline
    && !lock.mainline_issuance_ref
    && !lock.scoring_population?.source_published_snapshot
    && !lock.scoring_population?.source_episode
  const exclusionList = Array.isArray(exclusionChecks?.sources) ? exclusionChecks.sources : []
  const hasLegacyExclusion = exclusionList.some((source) => source?.dataset === TPEX_SPENDI_DATASET)
  const hasSprcHisExclusion = exclusionList.some((source) => source?.dataset === TPEX_SPRCHIS_DATASET)
  const tpexExclusionDataset = hasLegacyExclusion && !hasSprcHisExclusion
    ? TPEX_SPENDI_DATASET
    : TPEX_SPRCHIS_DATASET
  const sourcePolicy = expectedSourcePolicy(
    tpexActionSource?.dataset ?? TPEX_PREPOST_DATASET,
    tpexExclusionDataset,
  )
  const doc = {
    meta: {
      candidate_source: lock.mainline_issuance_ref
        ? `${lock.mainline_issuance_ref.path} 研究主線，由 ${episodeArg}/research-mainline/definition-lock.json 釘住`
        : isFridayPublished
          ? '發出去的週五圖卡名單（friday-published.json）'
          : `${lock.scoring_population.source_published_snapshot?.path ?? lock.scoring_population.source_episode} 凍結 scored calls，由 ${episodeArg}/definition-lock.json exact lock`,
      requested_end: priceWindow.end,
      resolved_end: priceWindow.end,
      as_of_label: `計價窗 ${dateLabel(priceWindow.start)} 收 → ${dateLabel(priceWindow.end)} 收；觀察窗 ${dateLabel(observationWindow.start)} → ${dateLabel(observationWindow.end)}`,
      contract_version: 'v3-typed-windows',
      row_composition: `${rows.length} 列＝definition-lock 母體逐檔，無增刪`,
      price_window: priceWindow,
      observation_window: observationWindow,
      trading_calendar: calendar,
      _footer: `計價窗 ${dateLabel(priceWindow.start)}→${dateLabel(priceWindow.end)} 收盤 · 觀察窗 ${dateLabel(observationWindow.start)}→${dateLabel(observationWindow.end)} · 公司行動依 TWSE/TPEx 官方表逐事件還原 · 還原總報酬扣加權報酬指數`,
      _source_policy: sourcePolicy,
      _benchmark_source: `TWSE MI_INDEX（type=IND）表內「${BENCHMARK_NAME}」：${dateLabel(priceWindow.start)} ${benchmarkStart} → ${dateLabel(priceWindow.end)} ${benchmarkEnd} ＝ ${benchmarkReturn.toFixed(6)}%。`,
      _status: isFridayPublished
        ? `EP${episodeNumber} 開獎價格、雙窗與來源口徑由 producer 產生；名單與判定依發出去的週五圖卡（friday-published）核對。`
        : `EP${episodeNumber} 開獎價格、雙窗與來源口徑由 producer 產生；verdict 仍由 verdicts.computed.json 機械產出。`,
      benchmark,
      corporate_action_exclusion_checks: exclusionChecks,
    },
    rows,
  }
  validateRevealScanContract(doc, lock)
  return doc
}

function validateExclusionSources(doc, priceWindow) {
  const exclusionSources = doc.meta?.corporate_action_exclusion_checks?.sources
  if (!Array.isArray(exclusionSources) || exclusionSources.length === 0) {
    fail('corporate_action_exclusion_checks.sources 必須是非空陣列')
  }
  const twseCounts = { 'TWSE TWTAUU': 0, 'TWSE TWTB8U': 0 }
  let legacyTpexCount = 0
  /** @type {string[]} */
  const sprcHisYears = []
  for (const [index, source] of exclusionSources.entries()) {
    if (!HEX64.test(String(source?.raw_sha256 ?? ''))) {
      fail(`corporate_action_exclusion_checks.sources[${index}] 缺官方 URL/raw SHA`)
    }
    const parsed = validateOfficialUrl(
      source.url,
      source.dataset,
      '排除事件',
      `corporate_action_exclusion_checks.sources[${index}]`,
    )
    if (source.dataset === 'TWSE TWTAUU' || source.dataset === 'TWSE TWTB8U') {
      if (
        parsed.searchParams.get('startDate') !== ymd(exclusionCoverageWindow(priceWindow).start)
        || parsed.searchParams.get('endDate') !== ymd(priceWindow.end)
        || parsed.searchParams.get('response') !== 'json'
      ) fail(`corporate_action_exclusion_checks.sources[${index}] 日期／response 與 price_window 不一致`)
      twseCounts[source.dataset] += 1
    } else if (source.dataset === TPEX_SPENDI_DATASET) {
      legacyTpexCount += 1
    } else if (source.dataset === TPEX_SPRCHIS_DATASET) {
      sprcHisYears.push(parsed.searchParams.get('date') ?? '')
    } else {
      fail('corporate_action_exclusion_checks.sources dataset 集合不符')
    }
  }
  if (twseCounts['TWSE TWTAUU'] !== 1 || twseCounts['TWSE TWTB8U'] !== 1) {
    fail('corporate_action_exclusion_checks.sources dataset 集合不符')
  }
  if (legacyTpexCount > 0 && sprcHisYears.length > 0) {
    fail('corporate_action_exclusion_checks.sources 不能混用 TPEx tpex_spendi_history 與 TPEx sprcHis')
  }
  if (legacyTpexCount > 0) {
    if (legacyTpexCount !== 1) fail('corporate_action_exclusion_checks.sources dataset 集合不符')
    return TPEX_SPENDI_DATASET
  }
  const expectedYears = tpexSuspensionYears(priceWindow)
  if (
    new Set(sprcHisYears).size !== sprcHisYears.length
    || JSON.stringify([...sprcHisYears].sort()) !== JSON.stringify(expectedYears)
  ) {
    fail(`corporate_action_exclusion_checks.sources TPEx sprcHis 年份不符（預期 ${expectedYears.join('、')}，實際 ${sprcHisYears.join('、') || '無'}）`)
  }
  return TPEX_SPRCHIS_DATASET
}

export function validateRevealScanContract(doc, lock, { podcastDir = null, mainline = false, preview = null } = {}) {
  const { codes } = validateLock(lock)
  if (doc?.meta?.contract_version !== 'v3-typed-windows') fail('meta.contract_version 必須是 v3-typed-windows')
  const resolved = resolveRevealScanWindows({ lock, scan: doc })
  const derived = deriveWindowsFromPinnedCalendar(lock, doc.meta?.trading_calendar)
  for (const key of ['priceWindow', 'observationWindow']) {
    if (JSON.stringify(resolved[key]) !== JSON.stringify(derived[key])) {
      fail(`meta.${key} 與 pinned official trading calendar 導出結果不一致`)
    }
  }
  const { priceWindow, observationWindow } = derived
  if (doc.rows.length !== codes.length) fail(`reveal-scan rows 必須 exact ${codes.length} 列`)
  exactCodeSet(doc.rows.map((row) => row.id), codes, 'reveal-scan rows')
  const seenTpexActionDatasets = new Set()
  for (const row of doc.rows) {
    if (!String(row.name ?? '').trim()) fail(`${row.id}.name 不得空白`)
    if (!['上市', '上櫃'].includes(row.market)) fail(`${row.id} 缺 market 或 market 不合法`)
    if (typeof row.corporate_action_flag !== 'boolean') fail(`${row.id}.corporate_action_flag 必須是 boolean`)
    for (const key of [
      'close_start', 'close_end', 'raw_pct', 'adj_pct', 'published_return_pct',
      'debug_raw_return_pct', 'excess_pp_vs_taiex_total_return', 'trading_days_used',
    ]) {
      if (strictFinite(row[key]) === null) fail(`${row.id}.${key}=${describeValue(row[key])} 不是嚴格有限數`)
    }
    if (strictPositive(row.close_start) === null || strictPositive(row.close_end) === null) fail(`${row.id} 收盤必須 > 0`)
    if (!Number.isInteger(row.trading_days_used) || row.trading_days_used !== priceWindow.session_dates.length) {
      fail(`${row.id}.trading_days_used 與 pinned session_dates 不一致`)
    }
    if (row.requested_end !== priceWindow.end || row.resolved_end !== priceWindow.end) fail(`${row.id} requested/resolved end 不一致`)
    if (row.return_basis !== 'total_return_adjusted' || row.return_status !== 'ok') fail(`${row.id} return basis/status 不合法`)
    if (!Array.isArray(row.corporate_action_types) || !Array.isArray(row.source_trace) || row.source_trace.length < 3) {
      fail(`${row.id} corporate_action_types/source_trace 不合法`)
    }
    for (const [index, source] of row.source_trace.entries()) {
      validateSourceTraceEntry(source, `${row.id}.source_trace[${index}]`)
    }
    const expectedQuoteDataset = row.market === '上櫃' ? 'TPEx dailyQuotes' : 'TWSE MI_INDEX'
    let expectedActionDataset = 'TWSE TWT49U/TWT49UDetail'
    if (row.market === '上櫃') {
      const tpexDatasetsInRow = [...new Set(
        row.source_trace
          .filter((source) => TPEX_ACTION_DATASETS.has(source.dataset))
          .map((source) => source.dataset),
      )]
      if (tpexDatasetsInRow.length > 1) fail(`${row.id} source_trace 不能混用多種上櫃除權息 dataset`)
      expectedActionDataset = tpexDatasetsInRow[0] ?? TPEX_PREPOST_DATASET
      if (tpexDatasetsInRow.length === 1) seenTpexActionDatasets.add(tpexDatasetsInRow[0])
    }
    const datasets = new Set(row.source_trace.map((source) => source.dataset))
    if (!datasets.has(expectedQuoteDataset) || !datasets.has(expectedActionDataset) || !datasets.has('TWSE MI_INDEX')) {
      fail(`${row.id} source_trace 缺行情／公司行動／benchmark 官方 dataset`)
    }
    const quoteTrace = row.source_trace.find((source) => source.dataset === expectedQuoteDataset && String(source.role).includes('收盤價'))
    const quoteUrls = quoteTrace?.urls ?? []
    if (quoteUrls.length !== 2) fail(`${row.id} 行情 source trace 必須 exact 起訖兩個 URL`)
    const quoteDates = quoteUrls.map((url) => {
      const raw = new URL(url).searchParams.get('date') ?? ''
      return raw.includes('/') ? raw.replaceAll('/', '-') : raw.replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3')
    })
    if (JSON.stringify(quoteDates) !== JSON.stringify([priceWindow.start, priceWindow.end])) {
      fail(`${row.id} 行情 source trace 日期與 price_window 不一致`)
    }
    const calendarByDate = new Map(doc.meta.trading_calendar.observations.map((entry) => [entry.date, entry]))
    const marketHashKey = row.market === '上櫃' ? 'tpex_source_sha256' : 'twse_source_sha256'
    const expectedQuoteHashes = [priceWindow.start, priceWindow.end].map((date) => calendarByDate.get(date)?.[marketHashKey])
    if (JSON.stringify(quoteTrace.raw_sha256) !== JSON.stringify(expectedQuoteHashes)) {
      fail(`${row.id} 行情 source trace SHA 與 pinned calendar 不一致`)
    }
    const benchmarkTrace = row.source_trace.find((source) => source.dataset === 'TWSE MI_INDEX' && String(source.role).startsWith('基準：'))
    if (
      !benchmarkTrace
      || JSON.stringify(benchmarkTrace.urls) !== JSON.stringify(doc.meta?.benchmark?.source_urls)
      || JSON.stringify(benchmarkTrace.raw_sha256) !== JSON.stringify(doc.meta?.benchmark?.raw_sha256)
    ) fail(`${row.id} benchmark source trace 未 exact 綁定 meta.benchmark`)
    const primaryActionTrace = row.source_trace.find((source) => source.dataset === expectedActionDataset && String(source.role).startsWith('公司行動查證'))
    if (!primaryActionTrace) fail(`${row.id} 缺 primary 公司行動 source trace`)
    const primaryActionUrl = new URL(primaryActionTrace.url)
    if (
      row.market === '上市'
      && (
        primaryActionUrl.searchParams.get('startDate') !== ymd(priceWindow.start)
        || primaryActionUrl.searchParams.get('endDate') !== ymd(priceWindow.end)
      )
    ) fail(`${row.id} 公司行動 source trace 日期與 price_window 不一致`)
    if (
      primaryActionTrace.dataset === TPEX_EXDAILYQ_DATASET
      && (
        primaryActionUrl.searchParams.get('startDate') !== priceWindow.start.replaceAll('-', '/')
        || primaryActionUrl.searchParams.get('endDate') !== priceWindow.end.replaceAll('-', '/')
      )
    ) fail(`${row.id} 公司行動 source trace 日期與 price_window 不一致`)
    const traceBySourceId = new Map()
    for (const [index, source] of row.source_trace.entries()) {
      if (!source.source_id) {
        if (Array.isArray(source.event_sources) && source.event_sources.length) {
          fail(`${row.id}.source_trace[${index}] 有 event_sources 卻缺 source_id`)
        }
        continue
      }
      if (traceBySourceId.has(source.source_id)) fail(`${row.id} source_trace source_id 重複：${source.source_id}`)
      traceBySourceId.set(source.source_id, source)
      if (
        source.event_sources != null
        && (
          !Array.isArray(source.event_sources)
          || source.event_sources.length !== 1
          || source.event_sources[0] !== source.source_id
        )
      ) fail(`${row.id} source_trace event_sources 未 exact 綁定自己的 source_id`)
    }
    const rawExpected = ((row.close_end / row.close_start) - 1) * 100
    if (Math.abs(rawExpected - row.raw_pct) > 0.000001 || Math.abs(rawExpected - row.debug_raw_return_pct) > 0.000001) {
      fail(`${row.id} raw return 重算不符`)
    }
    if (row.corporate_action_flag) {
      const cash = strictFinite(row.cash_dividend_per_share)
      const stock = strictFinite(row.stock_dividend_ratio)
      const subscription = strictFinite(row.subscription_ratio)
      const subscriptionCost = strictFinite(row.subscription_cost_per_initial_share)
      const endingShares = strictPositive(row.ending_shares_per_initial_share)
      if ([cash, stock, subscription, subscriptionCost].some((value) => value === null || value < 0) || endingShares === null) {
        fail(`${row.id} corporate action 數字有 null／空白／非有限值`)
      }
      if (row.corporate_action_types.length === 0 || (cash === 0 && stock === 0 && subscription === 0)) {
        fail(`${row.id} corporate_action_flag=true 但事件內容為空`)
      }
      if (!Array.isArray(row.corporate_actions) || row.corporate_actions.length === 0) {
        fail(`${row.id} corporate_action_flag=true 但缺 corporate_actions[]`)
      }
      const storedActionKeys = new Set()
      for (const [index, action] of row.corporate_actions.entries()) {
        if (String(action?.code ?? '') !== String(row.id)) fail(`${row.id}.corporate_actions[${index}].code 不一致`)
        const storedKey = `${action.code}:${action.date}`
        if (storedActionKeys.has(storedKey)) fail(`${row.id}.corporate_actions 有重複 code/date：${storedKey}`)
        storedActionKeys.add(storedKey)
        if (action.date <= priceWindow.start || action.date > priceWindow.end) {
          fail(`${row.id}.corporate_actions[${index}].date 不在 price_window`)
        }
        const evidence = traceBySourceId.get(action.source_evidence_id)
        if (!evidence || !evidence.event_sources?.includes(action.source_evidence_id)) {
          fail(`${row.id} 公司行動 ${action.source_evidence_id} 沒有對應的 evidence source trace`)
        }
        const evidenceMatchesMarket = row.market === '上櫃'
          ? TPEX_ACTION_DATASETS.has(evidence.dataset) && evidence.dataset === expectedActionDataset
          : evidence.dataset === 'TWSE TWT49U/TWT49UDetail' || evidence.dataset === 'TWSE TWT49UDetail'
        if (!evidenceMatchesMarket) fail(`${row.id} 公司行動 evidence dataset 與 market 不一致`)
        const expectedEvidenceId = TPEX_ACTION_DATASETS.has(evidence.dataset)
          ? 'tpex_corporate_actions'
          : evidence.dataset === 'TWSE TWT49U/TWT49UDetail'
            ? 'twse_corporate_actions'
            : evidence.dataset === 'TWSE TWT49UDetail'
              ? `twse_corporate_action_detail_${row.id}_${ymd(action.date)}`
              : null
        if (action.source_evidence_id !== expectedEvidenceId) {
          fail(`${row.id} 公司行動 source_evidence_id 與官方 dataset/date 不一致`)
        }
      }
      const calculation = actionCalculation(row.close_start, row.close_end, row.corporate_actions)
      if (JSON.stringify(row.corporate_action_types) !== JSON.stringify(calculation.types)) {
        fail(`${row.id} corporate_action_types 與逐事件重算不一致`)
      }
      if (
        Math.abs(calculation.cashPerInitialShare - cash) > 0.00000001
        || Math.abs(calculation.stockSharesPerInitialShare - stock) > 0.00000001
        || Math.abs(calculation.subscriptionSharesPerInitialShare - subscription) > 0.00000001
        || Math.abs(calculation.subscriptionCostPerInitialShare - subscriptionCost) > 0.00000001
        || Math.abs(calculation.endingSharesPerInitialShare - endingShares) > 0.00000001
      ) fail(`${row.id} corporate action 摘要與逐事件明細不一致`)
      const formula = calculation.returnPct
      if (Math.abs(formula - row.adj_pct) > 0.000002 || Math.abs(round(formula, 4) - row.published_return_pct) > 0.0001) {
        fail(`${row.id} corporate action adjusted return 重算不符`)
      }
    } else {
      if (row.corporate_action_types.length !== 0) fail(`${row.id} flag=false 卻有 corporate_action_types`)
      for (const key of [
        'corporate_actions', 'cash_dividend_per_share', 'stock_dividend_ratio',
        'subscription_ratio', 'subscription_cost_per_initial_share',
        'ending_shares_per_initial_share',
      ]) {
        if (Object.hasOwn(row, key)) fail(`${row.id} flag=false 卻帶 ${key}`)
      }
      if (Math.abs(row.adj_pct - row.raw_pct) > 0.000001) fail(`${row.id} 無事件但 adj_pct ≠ raw_pct`)
    }
    const expectedAdjustmentMethod = row.corporate_action_flag
      ? 'official_event_total_return'
      : 'none_required_no_action_in_window'
    if (row.adjustment_method !== expectedAdjustmentMethod) fail(`${row.id}.adjustment_method 不符事件狀態`)
    if (Math.abs(round(row.adj_pct, 4) - row.published_return_pct) > 0.0001) fail(`${row.id} published_return_pct 重算不符`)
    const excessExpected = round(row.published_return_pct - doc.meta?.benchmark?.return_pct, 4)
    if (strictFinite(excessExpected) === null || Math.abs(excessExpected - row.excess_pp_vs_taiex_total_return) > 0.0001) {
      fail(`${row.id} excess_pp_vs_taiex_total_return 重算不符`)
    }
  }
  for (const key of [
    'twse_reduction_resume_rows', 'twse_par_value_resume_rows', 'tpex_target_suspension_rows',
  ]) {
    if (doc.meta?.corporate_action_exclusion_checks?.[key] !== 0) {
      fail(`meta.corporate_action_exclusion_checks.${key} 必須是 number 0`)
    }
  }
  const tpexExclusionDataset = validateExclusionSources(doc, priceWindow)
  if (seenTpexActionDatasets.size > 1) {
    fail(`一份掃描裡上櫃除權息來源不能混用：${[...seenTpexActionDatasets].join('、')}`)
  }
  const tpexDatasetUsed = [...seenTpexActionDatasets][0] ?? null
  if (tpexDatasetUsed === TPEX_EXDAILYQ_DATASET) {
    if (doc.meta?._source_policy !== expectedSourcePolicy(TPEX_EXDAILYQ_DATASET, tpexExclusionDataset)) {
      fail('meta._source_policy 與 TPEx exDailyQ 來源口徑不一致')
    }
  } else if (tpexDatasetUsed === TPEX_PREPOST_DATASET) {
    if (doc.meta?._source_policy !== expectedSourcePolicy(TPEX_PREPOST_DATASET, tpexExclusionDataset)) {
      fail('meta._source_policy 與 ep46 frozen policy 不一致')
    }
  } else if (![
    expectedSourcePolicy(TPEX_PREPOST_DATASET, tpexExclusionDataset),
    expectedSourcePolicy(TPEX_EXDAILYQ_DATASET, tpexExclusionDataset),
  ].includes(doc.meta?._source_policy)) {
    fail('meta._source_policy 與 ep46 frozen policy 不一致')
  }
  if (doc.meta?.benchmark?.start_date !== priceWindow.start || doc.meta?.benchmark?.end_date !== priceWindow.end) {
    fail('meta.benchmark 日期與 price_window 不一致')
  }
  if (doc.meta?.benchmark?.name !== BENCHMARK_NAME) fail(`meta.benchmark.name 必須是 ${BENCHMARK_NAME}`)
  if (
    !Array.isArray(doc.meta?.benchmark?.source_urls)
    || doc.meta.benchmark.source_urls.length !== 2
    || doc.meta.benchmark.source_urls.some((url) => !String(url ?? '').startsWith('https://'))
    || !Array.isArray(doc.meta?.benchmark?.raw_sha256)
    || doc.meta.benchmark.raw_sha256.length !== 2
    || doc.meta.benchmark.raw_sha256.some((hash) => !HEX64.test(String(hash ?? '')))
  ) fail('meta.benchmark 缺兩端官方 URL/raw SHA')
  const benchmarkUrlDates = doc.meta.benchmark.source_urls.map((url, index) => {
    const parsed = validateOfficialUrl(url, 'TWSE MI_INDEX', '基準：', `meta.benchmark.source_urls[${index}]`)
    return parsed.searchParams.get('date')
  })
  if (JSON.stringify(benchmarkUrlDates) !== JSON.stringify([ymd(priceWindow.start), ymd(priceWindow.end)])) {
    fail('meta.benchmark source URL 日期與 price_window 不一致')
  }
  for (const key of ['start_value', 'end_value']) {
    if (strictPositive(doc.meta?.benchmark?.[key]) === null) fail(`meta.benchmark.${key} 不是正數`)
  }
  const benchmarkReturn = strictFinite(doc.meta?.benchmark?.return_pct)
  if (benchmarkReturn === null) fail('meta.benchmark.return_pct 不是嚴格有限數')
  const benchmarkExpected = ((doc.meta.benchmark.end_value / doc.meta.benchmark.start_value) - 1) * 100
  if (Math.abs(benchmarkExpected - benchmarkReturn) > 0.0005) fail('meta.benchmark.return_pct 重算不符')
  if (observationWindow.start !== lock.evaluation_window.start || observationWindow.end !== lock.evaluation_window.end) {
    fail('observation window 漂移')
  }
  if (podcastDir) {
    const resolvedPodcastDir = path.resolve(podcastDir)
    verifyPinnedRawEvidence(doc, lock, resolvedPodcastDir, { priceWindow, observationWindow })
    const lockedCalls = (mainline ? readMainlineScanCalls(resolvedPodcastDir, lock, { preview })
      : readLockedSourceCalls({ podcastDir: resolvedPodcastDir, lock }))
      .filter((call) => call.scored !== false)
    exactCodeSet(lockedCalls.map((call) => call.code), codes, 'source snapshot scored calls')
    const lockedByCode = new Map(lockedCalls.map(call => [String(call.code), call]))
    for (const row of doc.rows) {
      const locked = lockedByCode.get(row.id)
      const lockedName = String(locked?.name ?? '').trim()
      if (mainline && row.market !== (locked?.market === 'TWSE' ? '上市' : '上櫃')) fail('mainline issuance market 不符')
      if (!lockedName || row.name !== lockedName) {
        fail(`${row.id}.name=${row.name || '缺值'} 與 locked source snapshot name=${lockedName || '缺值'} 不一致`)
      }
    }
  }
  return true
}

export function readMainlineScanCalls(podcastDir, lock, { preview = null } = {}) {
  const ref = lock.mainline_issuance_ref
  const ep = lock.scoring_population.source_episode.toLowerCase()
  const correctionIssuance = /^data\/strategy-evaluation\/research-mainline-owner-corrections\/\d{6}\/issuance\.json$/u
  if (!/^ep[1-9]\d*$/u.test(ep) || (ref?.path !== ep + '/research-mainline-shadow-issuance.json' && !correctionIssuance.test(ref?.path ?? ''))) {
    fail('mainline lock 缺 canonical issuance ref')
  }
  const bytes = preview?.has(ref.path) ? preview.get(ref.path) : regularBytes(podcastDir, ref.path)
  if (sha256(bytes) !== ref.sha256) fail('mainline issuance SHA 漂移')
  const issuance = JSON.parse(bytes)
  if (issuance.episode !== ep) fail('mainline issuance episode 漂移')
  return issuance.calls.filter(call => call.kind === 'STOCK')
    .map(call => ({ code: String(call.stock_id), name: call.name, market: call.market }))
}

function readLockedSourceCalls({ podcastDir, lock }) {
  const ref = lock.scoring_population?.source_published_snapshot
  if (!ref?.path || !HEX64.test(String(ref.sha256 ?? ''))) fail('definition-lock 缺 source_published_snapshot path/sha256')
  const root = path.resolve(podcastDir)
  const sourcePath = path.resolve(root, ref.path)
  if (!sourcePath.startsWith(`${root}${path.sep}`) || !fs.existsSync(sourcePath)) fail(`source_published_snapshot path 不合法／不存在：${ref.path}`)
  const actual = sha256File(sourcePath)
  if (actual !== ref.sha256) fail(`source_published_snapshot SHA 漂移：lock=${ref.sha256} actual=${actual}`)
  const source = JSON.parse(fs.readFileSync(fridayArtifactFileForPath(sourcePath), 'utf8'))
  if (!Array.isArray(source.calls)) fail('source published snapshot 缺 calls[]')
  return source.calls
}

export async function collectRevealScan({
  episodeArg,
  podcastDir = defaultPodcastDir,
  fetcher = fetchOfficial,
  notify = null,
  now = new Date(),
}) {
  const lockPath = path.join(podcastDir, episodeArg, 'definition-lock.json')
  if (!fs.existsSync(lockPath)) fail(`缺 ${episodeArg}/definition-lock.json`)
  const lock = JSON.parse(fs.readFileSync(fridayArtifactFileForPath(lockPath), 'utf8'))
  validateEpisodeBinding(lock, episodeArg)
  validateLock(lock)
  const sourceCalls = readLockedSourceCalls({ podcastDir, lock })
  return collectLockedScan({ episodeArg, lock, sourceCalls, fetcher, podcastDir, notify, now })
}

// 主線與圖卡共用同一套官方抓取、公司行動與排除驗證。主線不進圖卡告警流程。
export async function collectLockedScan({ episodeArg, lock, sourceCalls, fetcher = fetchOfficial, podcastDir, notify, mainline = false, now = new Date() }) {
  const { codes } = validateLock(lock)
  const { calendar, marketDays } = await collectPinnedCalendar(lock, fetcher)
  const { priceWindow } = deriveWindowsFromPinnedCalendar(lock, calendar)
  const benchmark = await collectBenchmark(priceWindow, fetcher)
  const skipped = []
  const stats = { rows: 0 }
  const { actions, sources } = await collectCorporateActions({ priceWindow, codes, fetcher, skipped, stats, now })
  const exclusionChecks = await collectExclusionChecks({ priceWindow, codes, fetcher, skipped, stats })
  const doc = buildRevealScanContract({
    episodeArg,
    lock,
    sourceCalls,
    calendar,
    marketDays,
    benchmark,
    corporateActions: actions,
    corporateActionSources: sources,
    exclusionChecks,
    mainline,
  })
  if (skipped.length > 0) {
    doc.meta.skipped_non_target_rows = skipped
    if (mainline) return doc
    console.warn(`REVEAL_SCAN_SKIPPED_NON_TARGET episode=${episodeArg} skipped=${skipped.length}`)
    await emitRoundSkipAlert({
      podcastDir,
      pathLabel: 'postclose collect-reveal-scan',
      episode: episodeArg,
      skippedCount: skipped.length,
      // 同一單位：官方全市場原表的列數，跳過幾列、共幾列。
      totalCount: Math.max(stats.rows, skipped.length),
      items: skipped,
      ...(notify ? { notify } : {}),
    })
  }
  return doc
}

export function checkStoredRevealScan({
  episodeArg,
  podcastDir = defaultPodcastDir,
}) {
  const lockPath = path.join(podcastDir, episodeArg, 'definition-lock.json')
  const contractPath = path.join(podcastDir, episodeArg, 'reveal-scan-contract.json')
  if (!fs.existsSync(lockPath)) fail(`缺 ${episodeArg}/definition-lock.json`)
  if (!fs.existsSync(contractPath)) fail(`缺 ${episodeArg}/reveal-scan-contract.json`)
  const lock = JSON.parse(fs.readFileSync(fridayArtifactFileForPath(lockPath), 'utf8'))
  const doc = JSON.parse(fs.readFileSync(fridayArtifactFileForPath(contractPath), 'utf8'))
  validateEpisodeBinding(lock, episodeArg)
  // v2 歷史集沒有 price_window；不得用 EP48 起的 typed-window 契約倒打歷史
  // resume。歷史檔只重驗其既有相容 seam（母體 exact +
  // scoring windows 一致）。v3 適用性綁定集號與 contract，不能由「欄位有沒有」
  // 決定；否則攻擊者刪 price_window 就能把整條 raw replay 降級成 legacy shape check。
  const isV3 = Number(episodeArg.slice(2)) >= 48
    || Boolean(lock.price_window)
    || doc?.meta?.contract_version === 'v3-typed-windows'
  if (isV3) validateRevealScanContract(doc, lock, { podcastDir })
  else resolveRevealScanWindows({ lock, scan: doc })
  return doc
}

function atomicWrite(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const temporary = `${file}.tmp-${process.pid}`
  fs.writeFileSync(temporary, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 })
  fs.renameSync(temporary, file)
}

export async function main(argv = process.argv.slice(2)) {
  const episodeArg = argv.find((value) => /^ep\d+$/.test(value))
  const doWrite = argv.includes('--write')
  const checkOnly = argv.includes('--check')
  if (
    !episodeArg
    || (doWrite && checkOnly)
    || argv.some((value) => value !== episodeArg && value !== '--write' && value !== '--check')
  ) {
    console.error('用法：node tools/collect-reveal-scan.mjs ep48 [--write | --check]')
    return 2
  }
  try {
    if (checkOnly) {
      const doc = checkStoredRevealScan({ episodeArg })
      console.log(`REVEAL-SCAN CHECK PASS ${episodeArg.toUpperCase()} rows=${doc.rows.length}`)
      return 0
    }
    const doc = await collectRevealScan({ episodeArg })
    const price = doc.meta.price_window
    const observation = doc.meta.observation_window
    console.log(`REVEAL-SCAN ${episodeArg.toUpperCase()} rows=${doc.rows.length}`)
    console.log(`PRICE ${dateLabel(price.start)} → ${dateLabel(price.end)} sessions=${price.session_dates.length}`)
    console.log(`OBSERVATION ${dateLabel(observation.start)} → ${dateLabel(observation.end)} sessions=${observation.session_dates.length}`)
    console.log(`MARKETS ${doc.rows.map((row) => `${row.id}:${row.market}`).join(' ')}`)
    if (doWrite) {
      const output = path.join(defaultPodcastDir, episodeArg, 'reveal-scan-contract.json')
      atomicWrite(output, doc)
      console.log(`WROTE ${episodeArg}/reveal-scan-contract.json`)
    }
    return 0
  } catch (error) {
    console.error(`BLOCK: ${error.message}`)
    return 1
  }
}

const thisFile = fileURLToPath(import.meta.url)
if (process.argv[1] && path.resolve(process.argv[1]) === thisFile) {
  process.exitCode = await main()
}
