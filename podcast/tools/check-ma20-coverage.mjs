#!/usr/bin/env node
// check-ma20-coverage.mjs — MA20 除權息還原的 runtime 對帳（negative fixture #3）
//
// 為什麼要這支：`audit-price-indicators.mjs` 是用 regex 在 scan_biaotai.py 的**原始碼**裡
// grep `ma20_dividends|ma20_basis` 有沒有出現。原始碼裡當然有（2026-07-25 修的時候加的），
// 所以它對任何輸入都回 PASS。Qwen R26 D-3 的判定：「Gate 的定義是給錯輸入會 FAIL。
// 這支對任何含 ma20_dividends 字串的原始碼都回 PASS，不管邏輯對不對。它是 advisory 不是 gate。」
//
// 這支驗的是**輸出**不是原始碼：拿 scan 產出的 ma20_dates 窗，對照官方除權息日曆，
// 逐檔比「窗內該有的事件」vs「實際還原的事件」。
//
// 兩種 FAIL：
//   (A) 漏還原：窗內有除權息事件，但 ma20_dividends_in_window 沒收，且 verified 還宣稱 true
//   (B) 覆蓋不足卻宣稱已驗：公司行動來源的日期範圍沒蓋滿整個回看窗，verified 仍是 true
//       — `all([])` 是 vacuous truth，空陣列不等於「查過了沒有事件」
//
// 用法：
//   node tools/check-ma20-coverage.mjs ep40
//   node tools/check-ma20-coverage.mjs ep40 --calendar <path>   # 指定 TPEx 累積 ledger，不打 API
import { sha256File } from './lib/sha256.mjs'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { StrictNumberParseError, parseOfficialNumber, validateCorporateActionNumbers } from './lib/strict-number.mjs'
import { TWSE_NO_DATA_STATUS } from './lib/market-fetch.mjs'
import { parseTpexExDailyQActions, tpexExDailyQUrl } from './collect-reveal-scan.mjs'
import { readTpexLedger, selectTpexEvents } from './lib/tpex-corporate-actions.mjs'

const podcastDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const epArg = process.argv[2]
const calIdx = process.argv.indexOf('--calendar')
if (!epArg) {
  console.error('用法：node tools/check-ma20-coverage.mjs ep40 [--calendar <TPEx ledger path>] [--scan <path>]')
  process.exit(2)
}
// --scan 指向別的掃描輸出（驗修復用：對照修前／修後同一週的產出）
const scanIdx = process.argv.indexOf('--scan')
// 歷史集數若有更正產出就驗更正版，原始產出保留不動當歷史紀錄（見 <ep>/biaotai-scan.correction-note.md）
const corrected = path.join(podcastDir, epArg, 'biaotai-scan.corrected.json')
const scanPath = scanIdx !== -1
  ? process.argv[scanIdx + 1]
  : (fs.existsSync(corrected) ? corrected : path.join(podcastDir, epArg, 'biaotai-scan.json'))
if (scanIdx === -1 && fs.existsSync(corrected)) {
  console.log(`ℹ 使用更正產出 ${path.basename(corrected)}（原始產出保留為歷史紀錄）`)
}
if (!fs.existsSync(scanPath)) { console.error(`找不到 ${epArg}/biaotai-scan.json`); process.exit(2) }

const scan = JSON.parse(fs.readFileSync(scanPath, 'utf8'))
const nodes = new Map()
;(function walk(o) {
  if (Array.isArray(o)) return o.forEach(walk)
  if (o && typeof o === 'object') {
    if (o.price && typeof o.price === 'object' && 'ma20_adjust_verified' in o.price) {
      const sid = o.stock_id ?? o.code
      if (sid && !nodes.has(sid)) nodes.set(sid, o)
    }
    Object.values(o).forEach(walk)
  }
})(scan)
if (!nodes.size) { console.error('掃描結果裡找不到任何帶 ma20_adjust_verified 的節點'); process.exit(2) }

const allDates = [...new Set([...nodes.values()].flatMap((o) => (o.price.ma20_dates ?? []).map((d) => d.slice(0, 10))))].sort()
const winStart = allDates[0]
const winEnd = allDates[allDates.length - 1]

if (!winStart || !winEnd) {
  console.error('掃描結果的 ma20_dates 全部為空，無法建立官方日曆覆蓋窗')
  process.exit(2)
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/u
const isIsoDate = (value) => {
  if (!ISO_DATE.test(String(value ?? ''))) return false
  const [year, month, day] = String(value).split('-').map(Number)
  const parsed = new Date(Date.UTC(year, month - 1, day))
  return parsed.getUTCFullYear() === year && parsed.getUTCMonth() === month - 1 && parsed.getUTCDate() === day
}
const weekdayDate = (iso) => {
  if (!isIsoDate(iso)) return String(iso)
  const day = new Date(`${iso}T00:00:00Z`).getUTCDay()
  return `${iso}(${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][day]})`
}
const compactDate = (iso) => iso.replaceAll('-', '')
const compactToIso = (value) => {
  const text = String(value ?? '')
  if (!/^\d{8}$/u.test(text)) return null
  const iso = `${text.slice(0, 4)}-${text.slice(4, 6)}-${text.slice(6, 8)}`
  return isIsoDate(iso) ? iso : null
}
const rocChineseToIso = (value) => {
  const match = String(value ?? '').trim().match(/^(\d{3})年(\d{2})月(\d{2})日$/u)
  if (!match) return null
  const iso = `${Number(match[1]) + 1911}-${match[2]}-${match[3]}`
  return isIsoDate(iso) ? iso : null
}
const rocCompactToIso = (value) => {
  const text = String(value ?? '').trim()
  if (!/^\d{7}$/u.test(text)) return null
  const iso = `${Number(text.slice(0, 3)) + 1911}-${text.slice(3, 5)}-${text.slice(5, 7)}`
  return isIsoDate(iso) ? iso : null
}
const dayAfter = (iso) => {
  const parsed = new Date(`${iso}T00:00:00Z`)
  parsed.setUTCDate(parsed.getUTCDate() + 1)
  return parsed.toISOString().slice(0, 10)
}
const mergeCoverage = (windows) => {
  const sorted = windows.map((window) => ({ ...window })).sort((a, b) => a.from.localeCompare(b.from))
  const merged = []
  for (const window of sorted) {
    const current = merged.at(-1)
    if (!current || window.from > dayAfter(current.to)) {
      merged.push(window)
    } else if (window.to > current.to) {
      current.to = window.to
    }
  }
  return merged
}
const readJson = (file, label) => {
  if (!file || !fs.existsSync(file)) throw new Error(`${label}檔不存在：${file ?? '(missing path)'}`)
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch (error) {
    throw new Error(`${label}不是合法 JSON：${error.message}`)
  }
}
const addCalendarEvent = (calendar, stockId, event) => {
  const list = (calendar[stockId] ??= [])
  const current = list.find(([date]) => date === event.date)
  const next = [
    event.date,
    event.cash,
    event.ratio,
    event.stockRatio ?? null,
    event.subRatio ?? null,
    event.subPrice ?? null,
  ]
  if (!current) {
    list.push(next)
    return
  }
  const same = current.every((value, index) => value === next[index])
  if (!same) throw new Error(`${stockId} ${weekdayDate(event.date)} 兩份官方事件內容衝突`)
}

const coverage = scan.metadata?.corporate_action_coverage
const declaredUnverifiedStocks = new Set(Array.isArray(coverage?.unverified_stocks) ? coverage.unverified_stocks.map(String) : [])
const declaredUnreadableStocks = new Set(Array.isArray(scan.metadata?.unreadable_cells) ? scan.metadata.unreadable_cells.filter((c) => !c?.superseded_by).map((c) => String(c?.stock_id ?? '')) : [])
const skippedIncompleteStocks = new Set()
function isDeclaredActionIncomplete(stockId) {
  const sid = String(stockId)
  if (!declaredUnverifiedStocks.has(sid) || !declaredUnreadableStocks.has(sid)) return false
  const node = nodes.get(sid)
  if (!node) return true
  if (node.price?.ma20 != null || node.price?.ma20_adjust_verified === true) return false
  if (node.gates?.corporate_action_verified === true || node.status?.trigger === true) return false
  if (node.status?.label != null && node.status.label !== '資料不全') return false
  return true
}
function loadTwseCalendar(calendar) {
  const sources = Array.isArray(scan.sources) ? scan.sources : []
  const expectedStart = compactDate(winStart)
  const expectedEnd = compactDate(winEnd)
  const candidates = sources.filter((entry) => {
    if (entry?.source !== 'TWSE historical ex-right/ex-dividend') return false
    try {
      const url = new URL(entry.url)
      return url.searchParams.get('startDate') === expectedStart && url.searchParams.get('endDate') === expectedEnd
    } catch {
      return false
    }
  })
  if (candidates.length !== 1) {
    throw new Error(`TWSE 官方 source manifest 必須精確 1 筆，窗=${weekdayDate(winStart)}~${weekdayDate(winEnd)}，實際 ${candidates.length} 筆`)
  }
  const source = candidates[0]
  const cachePath = path.isAbsolute(source.cache) ? source.cache : path.resolve(podcastDir, source.cache)
  if (!fs.existsSync(cachePath)) throw new Error(`TWSE 官方 raw 不存在：${cachePath}`)
  if (!/^[a-f0-9]{64}$/iu.test(String(source.sha256 ?? ''))) throw new Error('TWSE source manifest 缺合法 sha256')
  const actualSha = sha256File(cachePath)
  if (actualSha !== source.sha256) throw new Error(`TWSE 官方 raw sha256 漂移：${path.basename(cachePath)}`)
  const body = readJson(cachePath, 'TWSE 官方 raw')
  const status = body?.stat
  const noData = status === TWSE_NO_DATA_STATUS
  if (status !== 'OK' && !noData) throw new Error(`TWSE 官方 raw stat=${status || 'missing'}`)
  const responseStart = compactToIso(body.strDate)
  const responseEnd = compactToIso(body.endDate)
  const missingRange = body.strDate === undefined && body.endDate === undefined
  if (!(noData && missingRange) && (responseStart !== winStart || responseEnd !== winEnd)) {
    throw new Error(`TWSE 官方 raw range echo 不符：${responseStart ? weekdayDate(responseStart) : body.strDate ?? 'missing'}~${responseEnd ? weekdayDate(responseEnd) : body.endDate ?? 'missing'}`)
  }
  if (noData) {
    if (body.data !== undefined && (!Array.isArray(body.data) || body.data.length !== 0)) {
      throw new Error('TWSE 官方 raw stat=NO_DATA 卻有 data 或格式不合法')
    }
    return { cachePath, rowCount: 0, status: 'NO_DATA' }
  }
  if (!Array.isArray(body.fields) || !Array.isArray(body.data)) {
    throw new Error('TWSE TWT49U 必須從 top-level fields/data 讀取，且兩者都必須是 array')
  }
  const required = ['資料日期', '股票代號', '除權息前收盤價', '除權息參考價', '權值+息值']
  const indexes = Object.fromEntries(required.map((field) => [field, body.fields.indexOf(field)]))
  const missing = required.filter((field) => indexes[field] < 0)
  if (missing.length) throw new Error(`TWSE TWT49U 缺欄位：${missing.join('、')}`)
  for (const [rowIndex, row] of body.data.entries()) {
    if (!Array.isArray(row)) throw new Error(`TWSE TWT49U data[${rowIndex}] 不是 array`)
    const rawDate = indexes['資料日期'] < row.length ? row[indexes['資料日期']] : undefined
    const rawStockId = indexes['股票代號'] < row.length ? row[indexes['股票代號']] : undefined
    const date = rocChineseToIso(rawDate)
    const stockId = String(rawStockId ?? '').trim()
    if (row.length !== body.fields.length) {
      if (/^\d{4}$/u.test(stockId) && isDeclaredActionIncomplete(stockId)) {
        if (date !== null && (date < winStart || date > winEnd)) {
          throw new Error(`TWSE TWT49U data[${rowIndex}] 日期超窗`)
        }
        skippedIncompleteStocks.add(stockId)
        continue
      }
      throw new Error(`TWSE TWT49U data[${rowIndex}] 欄數 ${row.length} 與 fields(${body.fields.length}) 不符`)
    }
    if (!date || date < winStart || date > winEnd) throw new Error(`TWSE TWT49U data[${rowIndex}] 日期不合法或超窗`)
    if (!/^\d{4}$/u.test(stockId)) continue
    let cash
    try {
      const before = parseOfficialNumber(row[indexes['除權息前收盤價']], { table: 'TWSE TWT49U', field: '除權息前收盤價' })
      const reference = parseOfficialNumber(row[indexes['除權息參考價']], { table: 'TWSE TWT49U', field: '除權息參考價' })
      if (!(before > 0) || !(reference > 0)) {
        throw new StrictNumberParseError(`TWSE ${stockId} ${weekdayDate(date)} before/reference 缺值或非正數`)
      }
      cash = parseOfficialNumber(row[indexes['權值+息值']], { table: 'TWSE TWT49U', field: '權值+息值' })
      addCalendarEvent(calendar, stockId, {
        date,
        cash,
        ratio: reference / before,
      })
    } catch (error) {
      if (error instanceof StrictNumberParseError && isDeclaredActionIncomplete(stockId)) { skippedIncompleteStocks.add(stockId); continue }
      throw error
    }
  }
  return { cachePath, rowCount: body.data.length, status: 'OK' }
}

function loadTpexLiveCalendar(calendar, { keysOnly = false } = {}) {
  const sources = Array.isArray(scan.sources) ? scan.sources : []
  const candidates = sources.filter((entry) => {
    if (entry?.source !== 'TPEx ex-right/ex-dividend') return false
    try {
      return new URL(entry.url).href === 'https://www.tpex.org.tw/openapi/v1/tpex_exright_prepost'
    } catch {
      return false
    }
  })
  if (candidates.length !== 1) {
    throw new Error(`TPEx live source manifest 必須精確 1 筆，實際 ${candidates.length} 筆`)
  }
  const source = candidates[0]
  const cachePath = path.isAbsolute(source.cache) ? source.cache : path.resolve(podcastDir, source.cache)
  if (!fs.existsSync(cachePath)) throw new Error(`TPEx live raw 不存在：${cachePath}`)
  if (!/^[a-f0-9]{64}$/iu.test(String(source.sha256 ?? ''))) throw new Error('TPEx live source manifest 缺合法 sha256')
  const actualSha = sha256File(cachePath)
  if (actualSha !== source.sha256) throw new Error(`TPEx live raw sha256 漂移：${path.basename(cachePath)}`)
  const rows = readJson(cachePath, 'TPEx live raw')
  if (!Array.isArray(rows)) throw new Error('TPEx tpex_exright_prepost root 必須是 array')

  const sourceDates = []
  const seenCommon = new Set()
  let rowCount = 0
  for (const [index, row] of rows.entries()) {
    const date = rocCompactToIso(row?.ExRrightsExDividendDate)
    if (!date) throw new Error(`TPEx live raw[${index}] 日期不合法`)
    sourceDates.push(date)
    const stockId = String(row?.SecuritiesCompanyCode ?? '').trim()
    if (!/^\d{4}$/u.test(stockId) || date < winStart || date > winEnd) continue
    if (/^[1-9]\d{3}$/u.test(stockId)) {
      const key = `${stockId}:${date}`
      if (seenCommon.has(key)) throw new Error(`TPEx tpex_exright_prepost 普通股 ${stockId} 在 ${weekdayDate(date)} 出現多列事件，視為不可信`)
      seenCommon.add(key)
    }
    if (keysOnly) {
      addCalendarEvent(calendar, stockId, { date, cash: null, ratio: null, stockRatio: null, subRatio: null, subPrice: null })
      rowCount += 1
      continue
    }
    try {
      const cash = parseOfficialNumber(row.CashDividend, { table: 'TPEx tpex_exright_prepost', field: 'CashDividend' })
      const stockRatio = parseOfficialNumber(row.StockDividendRatio, { table: 'TPEx tpex_exright_prepost', field: 'StockDividendRatio' })
      const subRatio = parseOfficialNumber(row.SubscriptionRatioToNewSharesIssued, { table: 'TPEx tpex_exright_prepost', field: 'SubscriptionRatioToNewSharesIssued' })
      const subPrice = parseOfficialNumber(row.SubscriptionPricePerShare, { table: 'TPEx tpex_exright_prepost', field: 'SubscriptionPricePerShare' })
      validateCorporateActionNumbers(
        { cash_dividend: cash, stock_dividend_ratio: stockRatio, subscription_ratio: subRatio, subscription_price: subPrice },
        { table: 'TPEx tpex_exright_prepost', rawValues: { subscription_price: row.SubscriptionPricePerShare } },
      )
      addCalendarEvent(calendar, stockId, { date, cash, ratio: null, stockRatio, subRatio, subPrice })
      rowCount += 1
    } catch (error) {
      if (error instanceof StrictNumberParseError && isDeclaredActionIncomplete(stockId)) { skippedIncompleteStocks.add(stockId); continue }
      throw error
    }
  }
  const liveFrom = sourceDates.length ? [...sourceDates].sort().at(0) : null
  const liveTo = sourceDates.length ? [...sourceDates].sort().at(-1) : null
  if ((coverage?.tpex_live_from ?? null) !== liveFrom || (coverage?.tpex_live_to ?? null) !== liveTo) {
    throw new Error(`TPEx live range 與 scan metadata 不符：raw=${liveFrom ? weekdayDate(liveFrom) : 'empty'}~${liveTo ? weekdayDate(liveTo) : 'empty'}、metadata=${coverage?.tpex_live_from ? weekdayDate(coverage.tpex_live_from) : 'empty'}~${coverage?.tpex_live_to ? weekdayDate(coverage.tpex_live_to) : 'empty'}`)
  }
  return {
    cachePath,
    rowCount,
    sourceRows: rows.length,
    window: liveFrom && liveTo ? { from: liveFrom, to: liveTo, source: 'scan-pinned TPEx live raw' } : null,
  }
}

function loadTpexExDailyQCalendar(calendar) {
  const sources = Array.isArray(scan.sources) ? scan.sources : []
  const expectedUrl = tpexExDailyQUrl({ start: winStart, end: winEnd })
  const candidates = sources.filter((entry) => entry?.source === 'TPEx exDailyQ' && entry?.url === expectedUrl)
  if (candidates.length !== 1) throw new Error(`TPEx exDailyQ source manifest 必須精確 1 筆，實際 ${candidates.length} 筆`)
  const source = candidates[0]
  const cachePath = path.isAbsolute(source.cache) ? source.cache : path.resolve(podcastDir, source.cache)
  if (!fs.existsSync(cachePath)) throw new Error(`TPEx exDailyQ raw 不存在：${cachePath}`)
  if (!/^[a-f0-9]{64}$/iu.test(String(source.sha256 ?? ''))) throw new Error('TPEx exDailyQ source manifest 缺合法 sha256')
  if (sha256File(cachePath) !== source.sha256) throw new Error(`TPEx exDailyQ raw sha256 漂移：${path.basename(cachePath)}`)
  const body = readJson(cachePath, 'TPEx exDailyQ raw')
  const stats = { rows: 0 }
  let parseBody = body
  const tbl = Array.isArray(body?.tables) && body.tables.length === 1 ? body.tables[0] : null
  const fields = tbl?.fields
  const data = tbl?.data
  if (
    tbl && Array.isArray(fields) && Array.isArray(data) &&
    fields.includes('代號') && tbl.totalCount === data.length &&
    String(body?.stat ?? '').trim() === 'ok' &&
    String(body?.date ?? '').trim() === `${compactDate(winStart)}~${compactDate(winEnd)}`
  ) {
    const codeIdx = fields.indexOf('代號')
    const keptRows = []
    for (const row of data) {
      const code = Array.isArray(row) && row[codeIdx] != null ? String(row[codeIdx]).trim() : ''
      if (code && isDeclaredActionIncomplete(code)) {
        try {
          parseTpexExDailyQActions(
            { ...body, tables: [{ ...tbl, totalCount: 1, data: [row] }] },
            { start: winStart, end: winEnd }, null, 'TPEx exDailyQ', { skipped: [], stats: { rows: 0 }, includeStart: true },
          )
          keptRows.push(row)
        } catch {
          skippedIncompleteStocks.add(code)
          stats.rows += 1
        }
      } else {
        keptRows.push(row)
      }
    }
    if (keptRows.length !== data.length) {
      parseBody = { ...body, tables: [{ ...tbl, totalCount: keptRows.length, data: keptRows }] }
    }
  }
  const actions = parseTpexExDailyQActions(parseBody, { start: winStart, end: winEnd }, null, 'TPEx exDailyQ', { skipped: [], stats, includeStart: true })
  const exDailyKeys = new Set()
  for (const a of actions) {
    const key = `${a.code}:${a.date}`
    if (exDailyKeys.has(key)) throw new Error(`TPEx exDailyQ 普通股 ${a.code} 在 ${weekdayDate(a.date)} 出現多列事件，視為不可信`)
    exDailyKeys.add(key)
  }
  const prepostCalendar = {}
  loadTpexLiveCalendar(prepostCalendar, { keysOnly: true })
  for (const [code, events] of Object.entries(prepostCalendar)) {
    if (!/^[1-9]\d{3}$/u.test(code) || skippedIncompleteStocks.has(code)) continue
    const missing = events.find(([date]) => !exDailyKeys.has(`${code}:${date}`))
    if (missing) throw new Error(`TPEx exDailyQ 缺少滾動快照已知事件 ${code}（${weekdayDate(missing[0])}），可能尚未公布`)
  }
  for (const a of actions) {
    addCalendarEvent(calendar, a.code, { date: a.date, cash: a.cash_dividend, ratio: null, stockRatio: a.stock_dividend_ratio, subRatio: a.subscription_ratio, subPrice: a.subscription_price })
  }
  return { cachePath, rowCount: actions.length, sourceRows: stats.rows, window: { from: winStart, to: winEnd, source: 'scan-pinned TPEx exDailyQ raw' } }
}

function loadTpexLedger(calendar, ledgerPath, { includeLive = false, ignoreKeys = null } = {}) {
  const { ledger, sourcePath } = readTpexLedger({ podcastDir, basePath: ledgerPath, includeLive })
  if (!sourcePath) throw new Error(`TPEx 公司行動 ledger檔不存在：${ledgerPath}`)
  if (!Array.isArray(ledger.windows)) throw new Error('TPEx ledger windows 必須是 array')
  const windows = ledger.windows.map((window, index) => {
    if (!isIsoDate(window?.from) || !isIsoDate(window?.to) || window.from > window.to || !String(window?.source ?? '').trim()) {
      throw new Error(`TPEx ledger windows[${index}] 缺合法 from/to/source`)
    }
    return { from: window.from, to: window.to, source: window.source }
  })
  const merged = mergeCoverage(windows)
  const latest = merged.at(-1) ?? null
  if (latest) {
    if (ledger.covered_from !== latest.from || ledger.covered_to !== latest.to) {
      throw new Error(`TPEx ledger coverage 與 windows 聯集不符：ledger=${ledger.covered_from ? weekdayDate(ledger.covered_from) : 'missing'}~${ledger.covered_to ? weekdayDate(ledger.covered_to) : 'missing'}、computed=${weekdayDate(latest.from)}~${weekdayDate(latest.to)}`)
    }
  } else if (ledger.covered_from != null || ledger.covered_to != null) {
    throw new Error('TPEx ledger windows 為空時 covered_from/covered_to 必須也是 null')
  }
  if (!Array.isArray(ledger.gaps)) throw new Error('TPEx ledger gaps 必須是 array')
  for (const [index, gap] of ledger.gaps.entries()) {
    if (!isIsoDate(gap?.from) || !isIsoDate(gap?.to)) throw new Error(`TPEx ledger gaps[${index}] 日期不合法`)
  }
  const selected = selectTpexEvents(ledger, { start: winStart, end: winEnd, includeStart: true, ignoreKeys })
  let rowCount = 0
  for (const [stockId, events] of selected.events.entries()) {
    if (!/^\d{4}$/u.test(stockId)) continue
    for (const [index, event] of events.entries()) {
      const date = event?.date
      if (!isIsoDate(date)) throw new Error(`TPEx ledger ${stockId}[${index}] 日期不合法`)
      try {
        const validated = validateCorporateActionNumbers(
          {
            cash_dividend: event.cash,
            stock_dividend_ratio: event.stock_ratio,
            subscription_ratio: event.sub_ratio,
            subscription_price: event.sub_price,
          },
          {
            table: 'TPEx ledger',
            fieldNames: {
              cash_dividend: 'cash',
              stock_dividend_ratio: 'stock_ratio',
              subscription_ratio: 'sub_ratio',
              subscription_price: 'sub_price',
            },
            rawValues: {
              cash_dividend: event.cash,
              stock_dividend_ratio: event.stock_ratio,
              subscription_ratio: event.sub_ratio,
              subscription_price: event.sub_price,
            },
          },
        )
        if (!windows.some((window) => date >= window.from && date <= window.to)) {
          throw new Error(`TPEx ledger ${stockId} ${weekdayDate(date)} 不在任何 declared window`)
        }
        addCalendarEvent(calendar, stockId, {
          date,
          cash: validated.cash_dividend,
          ratio: null,
          stockRatio: validated.stock_dividend_ratio,
          subRatio: validated.subscription_ratio,
          subPrice: validated.subscription_price,
        })
        rowCount += 1
      } catch (error) {
        if (error instanceof StrictNumberParseError && isDeclaredActionIncomplete(stockId)) {
          skippedIncompleteStocks.add(stockId)
          continue
        }
        throw new Error(`TPEx ledger ${stockId} ${weekdayDate(date)} ${error.message}`)
      }
    }
  }
  return { ledgerPath: sourcePath, rowCount, coveredFrom: ledger.covered_from, coveredTo: ledger.covered_to, windows, excluded: selected.excluded }
}

let calendar
let calendarSources
try {
  if (coverage?.requested_from !== winStart || coverage?.requested_to !== winEnd) {
    throw new Error(`scan corporate_action_coverage 與 ma20_dates 不符：${coverage?.requested_from ? weekdayDate(coverage.requested_from) : 'missing'}~${coverage?.requested_to ? weekdayDate(coverage.requested_to) : 'missing'} vs ${weekdayDate(winStart)}~${weekdayDate(winEnd)}`)
  }
  if (coverage?.tpex_covers_window === false) {
    throw new Error('scan corporate_action_coverage.tpex_covers_window=false，上櫃來源未涵蓋整個回看窗')
  }
  calendar = {}
  const twse = loadTwseCalendar(calendar)
  if (coverage?.tpex_source === 'TPEx exDailyQ') {
    const tpexExDailyQ = loadTpexExDailyQCalendar(calendar)
    for (const events of Object.values(calendar)) events.sort((a, b) => a[0].localeCompare(b[0]))
    calendarSources = { twse, tpexExDailyQ, tpexCoverage: tpexExDailyQ.window }
  } else if (coverage?.tpex_source === 'TPEx tpex_exright_prepost') {
    const tpexLive = loadTpexLiveCalendar(calendar)
    if (!tpexLive.window || tpexLive.window.from > winStart) {
      const actual = tpexLive.window ? `${weekdayDate(tpexLive.window.from)}~${weekdayDate(tpexLive.window.to)}` : 'empty'
      throw new Error(`TPEx live raw 最早日未涵蓋 ${weekdayDate(winStart)}（新格式不得以帳本補涵蓋）：${actual}`)
    }
    for (const events of Object.values(calendar)) events.sort((a, b) => a[0].localeCompare(b[0]))
    calendarSources = { twse, tpexLive, tpexCoverage: tpexLive.window }
  } else if (coverage?.tpex_source != null) {
    throw new Error(`不支援的 tpex_source：${coverage.tpex_source}`)
  } else {
    const tpexLive = loadTpexLiveCalendar(calendar)
    const liveKeys = new Set(Object.entries(calendar).flatMap(([sid, evs]) => evs.map(([d]) => `${sid}:${d}`)))
    const ledgerArg = calIdx === -1 ? path.join(podcastDir, 'data', 'tpex-corporate-actions.json') : process.argv[calIdx + 1]
    if (!ledgerArg || ledgerArg.startsWith('--')) throw new Error('--calendar 後缺 TPEx ledger 路徑')
    const ledgerPath = path.isAbsolute(ledgerArg) ? ledgerArg : path.resolve(podcastDir, ledgerArg)
    const tpex = loadTpexLedger(calendar, ledgerPath, { includeLive: calIdx === -1, ignoreKeys: liveKeys })
    if ((coverage?.tpex_ledger_from ?? null) !== (tpex.coveredFrom ?? null) || (coverage?.tpex_ledger_to ?? null) !== (tpex.coveredTo ?? null)) {
      throw new Error(`TPEx ledger range 與 scan metadata 不符：ledger=${tpex.coveredFrom ? weekdayDate(tpex.coveredFrom) : 'empty'}~${tpex.coveredTo ? weekdayDate(tpex.coveredTo) : 'empty'}、metadata=${coverage?.tpex_ledger_from ? weekdayDate(coverage.tpex_ledger_from) : 'empty'}~${coverage?.tpex_ledger_to ? weekdayDate(coverage.tpex_ledger_to) : 'empty'}`)
    }
    const tpexCoverage = mergeCoverage([
      ...tpex.windows,
      ...(tpexLive.window ? [tpexLive.window] : []),
    ])
    const covering = tpexCoverage.find((window) => window.from <= winStart && window.to >= winEnd)
    if (!covering) {
      const actual = tpexCoverage.length
        ? tpexCoverage.map((window) => `${weekdayDate(window.from)}~${weekdayDate(window.to)}`).join('、')
        : 'empty'
      throw new Error(`TPEx ledger＋live raw 聯集未蓋滿 ${weekdayDate(winStart)}~${weekdayDate(winEnd)}：${actual}`)
    }
    for (const issue of tpex.excluded) {
      if (nodes.get(issue.stock_id)?.price?.ma20_adjust_verified === true) {
        throw new Error(`TPEx ledger ${issue.stock_id} ${issue.date ? weekdayDate(issue.date) : '日期不明'} 欄位 ${issue.field} 資料不全卻宣稱 ma20_adjust_verified=true`)
      }
    }
    for (const events of Object.values(calendar)) events.sort((a, b) => a[0].localeCompare(b[0]))
    calendarSources = { twse, tpex, tpexLive, tpexCoverage: covering }
  }
} catch (error) {
  console.error(
    `官方除權息日曆取數失敗，不得當作「那幾天沒有除權息」繼續：\n` +
    `  ${error.message}\n` +
    '  修好 scan-pinned TWSE／TPEx raw 或 TPEx ledger coverage 後再跑。',
  )
  process.exit(1)
}

let missCount = 0
let flipCount = 0
let noMa20Count = 0
let incompleteActionCount = 0
const misses = []
for (const [sid, o] of nodes) {
  if (isDeclaredActionIncomplete(sid)) { incompleteActionCount += 1; continue }
  const p = o.price
  const dts = (p.ma20_dates ?? []).map((d) => d.slice(0, 10))
  if (!dts.length) continue
  const lo = dts[0], hi = dts[dts.length - 1]
  const due = (calendar[sid] ?? []).filter(([d]) => d >= lo && d <= hi)
  const got = new Set((p.ma20_dividends_in_window ?? []).map((x) => String(x.date).slice(0, 10)))
  const lost = due.filter(([d]) => !got.has(d))
  if (!lost.length) continue
  // 連 MA20 都算不出來（收盤不足 20 日，例如新上櫃）就沒有「月線被高估」可言，
  // 這種檔本來就不進破月線判定。2026-07-31：欣新網 2949 卡在這裡，
  // gate 自己算出「月線高估 0.00 元」卻仍計為漏還原，那是把不存在的指標當成有偏誤。
  if (p.ma20 == null) { noMa20Count += 1; continue }
  // TWSE raw 有官方 before/reference 價比，可估月線位移；TPEx ledger 沒有這兩欄，
  // 仍可抓出漏事件，但不得把未知位移偽裝成 0.00 元。
  const ratioComplete = due.every(([, , ratio]) => Number.isFinite(ratio) && ratio > 0)
  const factorAfter = (day) => due.reduce((factor, [date, , ratio]) => (date > day ? factor * ratio : factor), 1)
  const estMa20 = ratioComplete ? dts.reduce((sum, date) => sum + p.ma20 * factorAfter(date), 0) / dts.length : null
  const shift = estMa20 == null ? null : p.ma20 - estMa20
  const flips = shift != null && p.end_close != null && (p.end_close < p.ma20) !== (p.end_close < p.ma20 - shift)
  missCount += 1
  if (flips) flipCount += 1
  misses.push({ sid, name: o.name ?? '', market: o.market ?? '', lost, shift, flips, verified: p.ma20_adjust_verified })
}

console.log(`=== MA20 除權息還原 runtime 對帳（${epArg.toUpperCase()}）===\n`)
console.log(`回看窗：${weekdayDate(winStart)} ~ ${weekdayDate(winEnd)}（${allDates.length} 交易日）`)
console.log(`掃描節點：${nodes.size} 檔｜日曆事件：${Object.keys(calendar).length} 檔`)
console.log(`官方來源：TWSE ${path.basename(calendarSources.twse.cachePath)}（${calendarSources.twse.status}、${calendarSources.twse.rowCount} 列、SHA 已驗）`)
if (calendarSources.tpexExDailyQ) {
  console.log(`          TPEx ${path.basename(calendarSources.tpexExDailyQ.cachePath)}（exDailyQ ${calendarSources.tpexExDailyQ.sourceRows} 列、SHA 已驗；覆蓋 ${weekdayDate(calendarSources.tpexCoverage.from)} ~ ${weekdayDate(calendarSources.tpexCoverage.to)}）`)
} else if (calendarSources.tpex) {
  console.log(`          TPEx ${path.basename(calendarSources.tpexLive.cachePath)}＋${path.basename(calendarSources.tpex.ledgerPath)}（live raw ${calendarSources.tpexLive.sourceRows} 列、SHA 已驗；聯集覆蓋 ${weekdayDate(calendarSources.tpexCoverage.from)} ~ ${weekdayDate(calendarSources.tpexCoverage.to)}）`)
} else {
  console.log(`          TPEx ${path.basename(calendarSources.tpexLive.cachePath)}（live raw ${calendarSources.tpexLive.sourceRows} 列、SHA 已驗；覆蓋 ${weekdayDate(calendarSources.tpexCoverage.from)} ~ ${weekdayDate(calendarSources.tpexCoverage.to)}）`)
}
if (noMa20Count) console.log(`跳過 ${noMa20Count} 檔：有除息事件但算不出 MA20（收盤不足 20 日），無月線可偏誤`)
if (incompleteActionCount) console.log(`跳過 ${incompleteActionCount} 檔：已標記除權息資料不全（ma20=null、corporate_action_verified=false）`)
console.log('')

let fail = 0

// FAIL (A)：窗內有事件卻沒還原
if (missCount) {
  console.error(`❌ 漏還原 ${missCount} 檔（其中 ${flipCount} 檔會讓「破月線 ↔ 站上月線」判定翻轉）`)
  const liars = misses.filter((m) => m.verified === true).length
  console.error(`   其中 ${liars} 檔的 ma20_adjust_verified 仍宣稱 true — 假的誠實訊號比沒有訊號更危險`)
  for (const m of misses.sort((a, b) => (b.shift ?? -Infinity) - (a.shift ?? -Infinity)).slice(0, 10)) {
    const ev = m.lost.map(([date, cash]) => `${weekdayDate(date)} 權息值${cash}`).join('、')
    const impact = m.shift == null ? '月線影響未估（官方 ledger 無 before/reference 價比）' : `月線高估 ${m.shift.toFixed(2)} 元`
    console.error(`   ${m.sid} ${m.name}（${m.market}）漏 ${ev}｜${impact}${m.flips ? '  ⚠判定翻轉' : ''}`)
  }
  if (misses.length > 10) console.error(`   …另 ${misses.length - 10} 檔`)
  fail += 1
  console.log('')
}

if (fail) {
  console.error('FAIL: MA20 除權息還原未覆蓋整個回看窗')
  console.error('通則：任何回看窗 > 觀察窗的價格衍生指標，公司行動的取數範圍必須覆蓋整個回看窗，')
  console.error('      且來源覆蓋不足時必須輸出 unknown 而不是 verified=true。')
  process.exit(1)
}
console.log('PASS: 回看窗內所有除權息事件皆已還原，且來源覆蓋完整')
