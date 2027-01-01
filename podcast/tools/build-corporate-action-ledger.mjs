#!/usr/bin/env node
// build-corporate-action-ledger.mjs — 累積式公司行動帳本（解 TPEx 滾動視窗問題）
//
// 問題：`tpex_exright_prepost` 是「即將／剛除權息」的滾動視窗，只回溯約 4-6 週。
// MA20 回看 20 個交易日（約 4 週），加上取數當天的位置，單次抓取常常蓋不滿。
// 2026-07-26 實測：當天抓到的最早事件是 2026-07-15，但回看窗從 2026-06-26 起 —— 差 13 個交易日。
//
// 解法不是換來源（官方沒有等價的歷史 openapi），是**累積**：每次抓取都併進帳本，
// 覆蓋範圍隨時間長大。只要每週跑一次，滾動視窗彼此重疊，就永遠有 ≥4 週連續歷史。
//
// 覆蓋範圍的誠實計算：
//   - 官方 `tpex_exright_prepost` 檔本身沒有抓取日，因此 `--seed` 每個檔都必須顯式帶
//     `檔案@YYYY-MM-DD`，禁止用單一日期套全部檔。
//   - 每個新 window 的 `to` 不得超過該檔自己的抓取日，晚於抓取日的未來已公告事件先隔離，
//     避免把「尚未公告」的日期錯算進已覆蓋範圍。
//   - 每個新 window 同時記錄 `as_of`、`source_sha256`、`row_count` 作為資料證明；
//     缺少這三欄的舊 window 不刪不改，並在 `--status` 標示「只有起訖日，沒有資料證明」。
//   - `covered_from`/`covered_to` 仍沿用既有 windows 聯集算法，缺口以 `gaps` 回報。
//
// 用法：
//   node tools/build-corporate-action-ledger.mjs --seed <cache.json@YYYY-MM-DD> [<cache.json@YYYY-MM-DD> ...] [--ledger <path>]
//   node tools/build-corporate-action-ledger.mjs --update [--now <ISO>] [--podcast-dir <dir>] [--ledger <path>] [--live <path>]
//   node tools/build-corporate-action-ledger.mjs --status [--ledger <path>]
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { fetchPinned, isTpexCommonStockId, parseTpexExDailyQActions, tpexExDailyQUrl } from './collect-reveal-scan.mjs'
import { addCalendarDays } from './lib/calendar-date.mjs'
import { fetchOfficial } from './lib/market-fetch.mjs'
import { atomicWriteJson, taipeiParts } from './lib/post-close/runtime.mjs'
import { sha256, sha256File } from './lib/sha256.mjs'
import { parseOfficialNumber, validateCorporateActionNumbers } from './lib/strict-number.mjs'
import { readTpexLedger, tpexLedgerPaths } from './lib/tpex-corporate-actions.mjs'
import { sendOpsAlert } from './send-ops-alert.mjs'

const podcastDir = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..')
const LEDGER = path.join(podcastDir, 'data/tpex-corporate-actions.json')
const args = process.argv.slice(2)

const TPEX_FIELDS = [
  ['cash_dividend', 'CashDividend'],
  ['stock_dividend_ratio', 'StockDividendRatio'],
  ['subscription_ratio', 'SubscriptionRatioToNewSharesIssued'],
  ['subscription_price', 'SubscriptionPricePerShare'],
]
const TPEX_FIELD_NAMES = Object.freeze(Object.fromEntries(TPEX_FIELDS))

const isValidIsoDate = (s) => {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false
  const [y, m, d] = s.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d))
  return dt.getUTCFullYear() === y && dt.getUTCMonth() + 1 === m && dt.getUTCDate() === d
}

const todayTaipei = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Taipei' }).format(new Date())

const rocToIso = (s) => {
  const t = String(s ?? '').trim()
  if (!/^\d{7}$/.test(t)) return null
  const y = Number(t.slice(0, 3)) + 1911
  return `${y}-${t.slice(3, 5)}-${t.slice(5, 7)}`
}

const load = (ledgerPath = LEDGER) =>
  fs.existsSync(ledgerPath)
    ? JSON.parse(fs.readFileSync(ledgerPath, 'utf8'))
    : {
        _purpose: 'TPEx 上櫃除權息累積帳本。單次 openapi 抓取只有滾動視窗，這裡累積成連續歷史。',
        _coverage_semantics:
          'windows 記錄每次抓取自身的事件日期範圍。covered_from/covered_to 是這些窗聯集後的最大連續區間；gaps 是斷掉的地方。下游用 covered_from 判斷回看窗有沒有被完整覆蓋，不可用 events 的最小日期（那只是剛好有股票在那天除息）。',
        windows: [],
        events: {},
      }

const save = (l, ledgerPath = LEDGER) => fs.writeFileSync(ledgerPath, `${JSON.stringify(l, null, 2)}\n`)

const hasWindowProof = (w) =>
  Boolean(w && typeof w.as_of === 'string' && w.as_of.trim() && typeof w.source_sha256 === 'string' && w.source_sha256.trim() && Number.isInteger(w.row_count) && w.row_count >= 0)

const validateExistingLedgerEvent = (event) =>
  validateCorporateActionNumbers(
    {
      cash_dividend: event?.cash,
      stock_dividend_ratio: event?.stock_ratio,
      subscription_ratio: event?.sub_ratio,
      subscription_price: event?.sub_price,
    },
    { table: 'tpex-corporate-actions.json' },
  )

const isNonZeroEvent = (ev) => ev.cash_dividend > 0 || ev.stock_dividend_ratio > 0 || ev.subscription_ratio > 0

const parsePendingRowDetails = (row, error) => {
  const readable = {}
  const unreadableFields = []
  for (const [internalKey, tpexKey] of TPEX_FIELDS) {
    try {
      const value = parseOfficialNumber(row[tpexKey], { table: 'TPEx tpex_exright_prepost', field: tpexKey })
      if (value < 0) unreadableFields.push(internalKey)
      else readable[internalKey] = value
    } catch {
      unreadableFields.push(internalKey)
    }
  }
  if (error?.internalField && !unreadableFields.includes(error.internalField)) {
    unreadableFields.push(error.internalField)
    delete readable[error.internalField]
  }
  const tpexField = error?.field && Object.values(TPEX_FIELD_NAMES).includes(error.field)
    ? error.field
    : (error?.internalField ? TPEX_FIELD_NAMES[error.internalField] : (error?.field ?? 'unknown'))
  const rawValue = error && Object.hasOwn(error, 'rawValue') ? error.rawValue : row[tpexField]
  return {
    field: tpexField,
    raw_value: rawValue,
    readable,
    unreadable_fields: unreadableFields,
  }
}

const isPendingResolvedBy = (pending, candidate) => {
  if (!candidate || !isNonZeroEvent(candidate)) return false
  if (candidate.subscription_ratio > 0 && !(candidate.subscription_price > 0)) return false
  for (const [key, val] of Object.entries(pending.readable ?? {})) {
    if (typeof candidate[key] !== 'number' || !Number.isFinite(candidate[key])) return false
    if (Math.abs(candidate[key] - val) > 1e-9) return false
  }
  for (const key of pending.unreadable_fields ?? []) {
    if (typeof candidate[key] !== 'number' || !Number.isFinite(candidate[key]) || candidate[key] < 0) return false
  }
  return true
}

// 把每次抓取的事件日期範圍當一個窗；聯集後算最大連續區間與缺口
const computeCoverage = (windows) => {
  if (!windows.length) return { covered_from: null, covered_to: null, gaps: [] }
  const sorted = [...windows].sort((a, b) => a.from.localeCompare(b.from))
  const merged = [{ ...sorted[0] }]
  const gaps = []
  const dayAfter = (d) => {
    const x = new Date(`${d}T00:00:00Z`)
    x.setUTCDate(x.getUTCDate() + 1)
    return x.toISOString().slice(0, 10)
  }
  for (const w of sorted.slice(1)) {
    const last = merged[merged.length - 1]
    // 相鄰或重疊就合併；中間空一天以上就是缺口
    if (w.from <= dayAfter(last.to)) {
      if (w.to > last.to) last.to = w.to
    } else {
      gaps.push({ from: dayAfter(last.to), to: w.from })
      merged.push({ ...w })
    }
  }
  // 最大連續區間取「含最新資料」那一段：下游關心的是近期回看窗
  const latest = merged[merged.length - 1]
  return { covered_from: latest.from, covered_to: latest.to, gaps, segments: merged.length }
}

const sameEventNumbers = (a, b) =>
  Math.abs(a.cash - b.cash) <= 1e-9
  && Math.abs(a.stock_ratio - b.stock_ratio) <= 1e-9
  && Math.abs(a.sub_ratio - b.sub_ratio) <= 1e-9
  && Math.abs(a.sub_price - b.sub_price) <= 1e-9

export const ingest = (
  ledger,
  rows,
  sourceLabel,
  {
    asOf = null,
    sourceSha256 = null,
    unresolved = null,
    existingValidByKey = null,
    invalidExistingByKey = null,
    conflicts = null,
    revisions = null,
    fileLabel = sourceLabel,
  } = {},
) => {
  const days = []
  let added = 0
  let skippedFuture = 0
  const cutoff = isValidIsoDate(asOf) ? asOf : null
  for (const row of rows) {
    const iso = rocToIso(row.ExRrightsExDividendDate)
    if (!iso) continue
    const sid = String(row.SecuritiesCompanyCode ?? '').trim()
    if (!/^[1-9]\d{3}$/.test(sid)) continue
    if (cutoff && iso > cutoff) {
      skippedFuture += 1
      continue
    }
    let cash
    let ratio
    let subRatio
    let subPrice
    try {
      cash = parseOfficialNumber(row.CashDividend, { table: 'TPEx tpex_exright_prepost', field: 'CashDividend' })
      ratio = parseOfficialNumber(row.StockDividendRatio, { table: 'TPEx tpex_exright_prepost', field: 'StockDividendRatio' })
      // 現金增資也會壓低參考價。原本只收現金股利與配股率，把純現增的列整個丟掉，
      // 實測漏掉進泰電子 3465（認購率 0.198／認購價 30）與典範 3372（0.342／16.8）。
      subRatio = parseOfficialNumber(row.SubscriptionRatioToNewSharesIssued, { table: 'TPEx tpex_exright_prepost', field: 'SubscriptionRatioToNewSharesIssued' })
      subPrice = parseOfficialNumber(row.SubscriptionPricePerShare, { table: 'TPEx tpex_exright_prepost', field: 'SubscriptionPricePerShare' })
      validateCorporateActionNumbers(
        { cash_dividend: cash, stock_dividend_ratio: ratio, subscription_ratio: subRatio, subscription_price: subPrice },
        {
          table: 'TPEx tpex_exright_prepost',
          rawValues: {
            cash_dividend: row.CashDividend,
            stock_dividend_ratio: row.StockDividendRatio,
            subscription_ratio: row.SubscriptionRatioToNewSharesIssued,
            subscription_price: row.SubscriptionPricePerShare,
          },
          fieldNames: TPEX_FIELD_NAMES,
        },
      )
    } catch (error) {
      if (Array.isArray(unresolved)) {
        unresolved.push({
          file: fileLabel,
          stock_id: sid,
          date: iso,
          ...parsePendingRowDetails(row, error),
          reason: error.message,
        })
        continue
      }
      throw error
    }
    days.push(iso)
    const candidate = {
      cash_dividend: cash,
      stock_dividend_ratio: ratio,
      subscription_ratio: subRatio,
      subscription_price: subPrice,
    }
    if (!isNonZeroEvent(candidate)) continue
    const key = `${sid}:${iso}`
    const incoming = { cash, stock_ratio: ratio, sub_ratio: subRatio, sub_price: subPrice }
    if (invalidExistingByKey instanceof Map && invalidExistingByKey.has(key)) {
      if (Array.isArray(conflicts)) {
        conflicts.push({
          stock_id: sid,
          date: iso,
          existing: invalidExistingByKey.get(key),
          incoming,
          file: fileLabel,
        })
      }
      continue
    }
    if (existingValidByKey instanceof Map && existingValidByKey.has(key)) {
      const existing = existingValidByKey.get(key)
      if (!sameEventNumbers(existing, incoming) && Array.isArray(revisions)) {
        revisions.push({
          stock_id: sid,
          date: iso,
          existing,
          incoming,
          file: fileLabel,
        })
      }
      continue
    }
    const list = (ledger.events[sid] ??= [])
    if (list.some((e) => e.date === iso)) continue
    list.push({ date: iso, cash, stock_ratio: ratio, sub_ratio: subRatio, sub_price: subPrice, kind: row.ExRrightsExDividend ?? '', source: sourceLabel })
    added += 1
  }
  if (!days.length) return { added, window: null, skippedFuture }
  const from = days.reduce((a, b) => (a < b ? a : b))
  const maxDay = days.reduce((a, b) => (a > b ? a : b))
  const to = cutoff && maxDay > cutoff ? cutoff : maxDay
  const window = {
    from,
    to,
    source: sourceLabel,
    ...(cutoff ? { as_of: cutoff } : {}),
    ...(sourceSha256 ? { source_sha256: sourceSha256 } : {}),
    row_count: rows.length,
  }
  if (!ledger.windows.some((w) =>
    w.from === window.from
    && w.to === window.to
    && (w.as_of ?? null) === (window.as_of ?? null)
    && (w.source_sha256 ?? null) === (window.source_sha256 ?? null))) {
    ledger.windows.push(window)
  }
  return { added, window, skippedFuture }
}

const parseSeedSpec = (spec, today) => {
  const at = spec.lastIndexOf('@')
  if (at <= 0 || at === spec.length - 1) {
    return { error: `每個 --seed 檔必須帶抓取日「檔案@YYYY-MM-DD」：${spec}` }
  }
  const filePath = spec.slice(0, at)
  const asOf = spec.slice(at + 1)
  if (!isValidIsoDate(asOf)) {
    return { error: `--seed 抓取日不合法（須為有效 YYYY-MM-DD）：${spec}` }
  }
  if (asOf > today) {
    return { error: `--seed 抓取日不可晚於今天（${today}）：${spec}` }
  }
  if (!fs.existsSync(filePath)) {
    return { error: `--seed 檔案不存在：${filePath}` }
  }
  return { filePath, asOf }
}

const SETTLE_DAYS = 35
const REV_TOL = 1e-8
const REV_FIELDS = ['cash', 'stock_ratio', 'sub_ratio', 'sub_price']
const monthRange = (ym) => {
  const [y, m] = ym.split('-').map(Number)
  const next = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`
  return { from: `${ym}-01`, to: addCalendarDays(next, -1) }
}
const fileHash = (p) => fs.existsSync(p) ? sha256File(p) : null
const listMonths = (fromYm, toYm) => {
  let [y, m] = fromYm.split('-').map(Number)
  const [ey, em] = toYm.split('-').map(Number)
  const out = []
  while (y < ey || (y === ey && m <= em)) {
    out.push(`${y}-${String(m).padStart(2, '0')}`)
    if (++m > 12) { m = 1; y += 1 }
  }
  return out
}
const numsOf = (e) => ({ cash: Number(e.cash), stock_ratio: Number(e.stock_ratio), sub_ratio: Number(e.sub_ratio), sub_price: Number(e.sub_price) })
const diffFields = (a, b) => REV_FIELDS.filter((f) => Math.abs(Number(a[f]) - Number(b[f])) > REV_TOL)
const taipeiSec = (iso) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).format(new Date(iso))
const deriveKind = (a) => (a.cash_dividend > 0 ? ((a.stock_dividend_ratio > 0 || a.subscription_ratio > 0) ? '除權息' : '除息') : (a.stock_dividend_ratio > 0 ? '除權' : (a.subscription_ratio > 0 ? '現金增資' : '')))
const clipWindowOutside = (w, ms, me) => {
  if (!w || !isValidIsoDate(w.from) || !isValidIsoDate(w.to) || w.to < ms || w.from > me) return [w]
  const out = []
  if (w.from < ms) out.push({ ...w, to: addCalendarDays(ms, -1) })
  if (w.to > me) out.push({ ...w, from: addCalendarDays(me, 1) })
  return out
}

/** @param {{ podcastDir?: string, basePath?: string, livePath?: string, now?: Date, env?: NodeJS.ProcessEnv, fetcher?: typeof fetchOfficial, alert?: typeof sendOpsAlert }} [opts] */
export async function updateTpexLedger({
  podcastDir: targetDir = podcastDir, basePath: customBase, livePath: customLive,
  now = new Date(), env = process.env, fetcher = fetchOfficial, alert = sendOpsAlert,
} = {}) {
  const nowDate = now instanceof Date ? now : new Date(now)
  if (!Number.isFinite(nowDate.getTime())) throw new Error(`不合法的 now 時間：${String(now)}`)
  const today = taipeiParts(nowDate).isoDate
  const nowIso = nowDate.toISOString()
  const defaults = tpexLedgerPaths(targetDir)
  const basePath = customBase ?? defaults.basePath
  const livePath = customLive ?? defaults.livePath
  let expectedLiveHash = fileHash(livePath)
  const saveLive = () => { if (fileHash(livePath) !== expectedLiveHash) throw new Error('別的程式剛寫過，這次不寫'); atomicWriteJson(livePath, ledger); expectedLiveHash = fileHash(livePath) }
  const ledger = structuredClone(readTpexLedger({ basePath, livePath, includeLive: true }).ledger ?? { windows: [], events: {} })
  ledger.windows ??= []; ledger.events ??= {}; ledger.excluded ??= []; ledger.revisions ??= []
  const startDates = [ledger.covered_from, ...ledger.windows.map((w) => w?.from)].filter(isValidIsoDate).sort()
  const failedChunks = []
  let monthsQueried = 0, monthsReplaced = 0
  const inMonth = (d, ms, me) => isValidIsoDate(d) && d >= ms && d <= me
  const exclInMonth = (e, ms, me) => (e?.from === ms && e?.to === me) || (e?.date && inMonth(e.date, ms, me))

  for (const ym of listMonths((startDates[0] ?? today).slice(0, 7), today.slice(0, 7))) {
    const { from: ms, to: me } = monthRange(ym)
    const queryEnd = me < today ? me : today
    const settledAsOf = addCalendarDays(me, SETTLE_DAYS)
    if (ledger.windows.some((w) => w?.source === 'exDailyQ' && w.from === ms && w.to === me && hasWindowProof(w) && w.as_of >= settledAsOf)) continue
    monthsQueried += 1
    try {
      const fetched = await fetchPinned(fetcher, tpexExDailyQUrl({ start: ms, end: queryEnd }), `tpex_exdailyq_${ms.replaceAll('-', '')}_${queryEnd.replaceAll('-', '')}`)
      const stats = { rows: 0 }, rowIssues = []
      const actions = parseTpexExDailyQActions(fetched.json, { start: ms, end: queryEnd }, null, 'TPEx exDailyQ', { skipped: [], stats, includeStart: true, rowIssues })
      const prevValid = new Map(), prevKeys = new Set()
      for (const [sid, list] of Object.entries(ledger.events)) {
        if (!isTpexCommonStockId(sid)) continue
        for (const ev of list) if (inMonth(ev?.date, ms, me)) { prevValid.set(`${sid}:${ev.date}`, { date: ev.date, ...numsOf(ev) }); prevKeys.add(`${sid}:${ev.date}`) }
      }
      for (const ex of ledger.excluded) {
        if (!isTpexCommonStockId(ex?.stock_id) || !exclInMonth(ex, ms, me)) continue
        if (inMonth(ex.date, ms, me)) prevKeys.add(`${ex.stock_id}:${ex.date}`)
        if (!ex.last) continue
        for (const item of Array.isArray(ex.last) ? ex.last : [ex.last]) if (item && inMonth(item.date, ms, me)) { prevValid.set(`${ex.stock_id}:${item.date}`, { date: item.date, ...numsOf(item) }); prevKeys.add(`${ex.stock_id}:${item.date}`) }
      }
      const monthEvents = new Map(), conflictKeys = new Set()
      for (const a of actions) {
        const key = `${a.code}:${a.date}`
        if (conflictKeys.has(key)) continue
        const ev = { date: a.date, cash: a.cash_dividend, stock_ratio: a.stock_dividend_ratio, sub_ratio: a.subscription_ratio, sub_price: a.subscription_price, kind: deriveKind(a), source: 'exDailyQ' }
        const prev = monthEvents.get(key)
        if (prev && diffFields(prev, ev).length > 0) {
          monthEvents.delete(key); conflictKeys.add(key)
          rowIssues.push({ stock_id: a.code, date: a.date, field: 'duplicate', reason: '同股同日官方數值衝突', source: 'TPEx exDailyQ' })
        } else if (!prev) monthEvents.set(key, ev)
      }
      const exclDated = new Set(), exclNullStocks = new Set()
      const monthExcluded = rowIssues.map((issue) => {
        const date = isValidIsoDate(issue.date) ? issue.date : null
        let last = null
        if (date) {
          exclDated.add(`${issue.stock_id}:${date}`); monthEvents.delete(`${issue.stock_id}:${date}`)
          last = prevValid.get(`${issue.stock_id}:${date}`) ?? null
        } else {
          exclNullStocks.add(issue.stock_id)
          const matches = [...prevValid.entries()].filter(([k]) => k.startsWith(`${issue.stock_id}:`)).map(([, v]) => v)
          last = matches.length ? matches : null
        }
        return { stock_id: issue.stock_id, date, field: issue.field, reason: issue.reason, from: ms, to: me, last }
      })
      const missingCount = [...prevKeys].filter((k) => !monthEvents.has(k) && !exclDated.has(k)).length
      if (missingCount >= 3) throw new Error(`官方這次少了 ${missingCount} 筆，先不換`)
      for (const [key, prev] of prevValid.entries()) {
        const sid = key.slice(0, key.indexOf(':'))
        if (exclDated.has(key) || exclNullStocks.has(sid)) continue
        const next = monthEvents.get(key)
        if (!next || diffFields(prev, next).length > 0) ledger.revisions.push({ stock_id: sid, date: prev.date, before: numsOf(prev), after: next ? numsOf(next) : null, revised_at: nowIso, notified: false })
      }
      for (const [sid, list] of Object.entries(ledger.events)) {
        if (!isTpexCommonStockId(sid)) continue
        const kept = list.filter((ev) => !inMonth(ev?.date, ms, me))
        if (kept.length) ledger.events[sid] = kept; else delete ledger.events[sid]
      }
      for (const [key, ev] of monthEvents.entries()) {
        const sid = key.slice(0, key.indexOf(':')), list = (ledger.events[sid] ??= [])
        list.push(ev); list.sort((a, b) => a.date.localeCompare(b.date))
      }
      ledger.excluded = [...ledger.excluded.filter((ex) => !(isTpexCommonStockId(ex?.stock_id) && exclInMonth(ex, ms, me))), ...monthExcluded]
      ledger.windows = [...ledger.windows.flatMap((w) => clipWindowOutside(w, ms, me)), { from: ms, to: queryEnd, source: 'exDailyQ', as_of: today, source_sha256: fetched.raw_sha256, row_count: stats.rows }]
      monthsReplaced += 1
    } catch (error) {
      failedChunks.push({ from: ms, to: queryEnd, error: error instanceof Error ? error.message : String(error) })
    }
  }

  Object.assign(ledger, computeCoverage(ledger.windows))
  let alertSaveError = null
  let notifyPending = false
  if (monthsReplaced > 0) saveLive()
  const batches = new Map()
  for (const r of ledger.revisions) if (r && r.notified === false) { const k = r.revised_at ?? ''; if (!batches.has(k)) batches.set(k, []); batches.get(k).push(r) }
  for (const [revisedAt, batch] of batches.entries()) {
    const lines = batch.slice(0, 20).map((r) => `${r.stock_id} ${r.date}：${r.after === null ? '官方移除' : diffFields(r.before, r.after).map((f) => `${f} ${r.before[f]}→${r.after[f]}`).join('、')}`)
    if (revisedAt) lines.unshift(`發現時間：${taipeiSec(revisedAt)}`)
    if (batch.length > 20) lines.push(`還有 ${batch.length - 20} 筆，看 live 檔的 revisions`)
    let sentOk = false
    try {
      const res = await alert({ podcastDir: targetDir, title: `韭菜之聲｜上櫃除權息官方修訂（${batch.length} 筆）`, body: lines.join('\n'), env, now: nowDate, once: true })
      sentOk = res?.action === 'notified' || res?.action === 'deduped'
    } catch { /* next run retries */ }
    if (sentOk) {
      for (const r of batch) r.notified = true
      try { saveLive() } catch (error) { for (const r of batch) r.notified = false; alertSaveError = error instanceof Error ? error.message : String(error); console.error(`TPEx ledger notified 狀態寫回失敗：${alertSaveError}`) }
    } else notifyPending = true
  }
  if (notifyPending) console.error('修訂通知沒送出，下次再送')
  return { ok: failedChunks.length === 0 && !alertSaveError, monthsQueried, monthsReplaced, failedChunks,
    ...(alertSaveError ? { alertSaveError } : {}),
    ...(notifyPending ? { notify_pending: true } : {}),
    revisionsPending: ledger.revisions.filter((r) => r && r.notified === false).length,
    covered_from: ledger.covered_from, covered_to: ledger.covered_to, gaps: ledger.gaps, livePath }
}

async function main() {
  const flagVal = (flag) => {
    const i = args.indexOf(flag)
    if (i === -1) return null
    const v = args[i + 1]
    if (!v || v.startsWith('--')) { console.error(`${flag} 後缺參數值`); process.exit(2) }
    return v
  }
  if (args.filter((a) => a === '--seed').length > 1) {
    console.error('--seed 不可重複出現；同一個 --seed 後面可以接多個檔（例如：--seed a.json@YYYY-MM-DD b.json@YYYY-MM-DD）')
    process.exit(2)
  }
  if (args.filter((a) => a === '--ledger').length > 1) {
    console.error('--ledger 不可重複出現（每次只能指定一個帳本路徑）')
    process.exit(2)
  }
  const targetDir = flagVal('--podcast-dir') ? path.resolve(flagVal('--podcast-dir')) : podcastDir
  const explicitLedger = flagVal('--ledger')
  const ledgerPath = explicitLedger ? path.resolve(explicitLedger) : tpexLedgerPaths(targetDir).basePath
  const livePath = flagVal('--live') ? path.resolve(flagVal('--live')) : tpexLedgerPaths(targetDir).livePath

  if (args.includes('--update')) {
    const nowArg = flagVal('--now')
    const result = await updateTpexLedger({ podcastDir: targetDir, basePath: ledgerPath, livePath, now: nowArg ? new Date(nowArg) : new Date() })
    console.log(JSON.stringify(result))
    process.exit(result.ok ? 0 : 1)
  }

  if (args.includes('--status')) {
    const l = explicitLedger ? load(ledgerPath) : (readTpexLedger({ basePath: ledgerPath, livePath }).ledger ?? load(ledgerPath))
    const cov = computeCoverage(l.windows)
    console.log('=== TPEx 公司行動累積帳本 ===\n')
    console.log(`抓取窗 ${l.windows.length} 個｜個股 ${Object.keys(l.events).length} 檔｜事件 ${Object.values(l.events).flat().length} 筆`)
    console.log(`連續覆蓋：${cov.covered_from} ~ ${cov.covered_to}（${cov.segments} 段）`)
    if (cov.gaps.length) {
      console.log('⚠ 缺口（這些期間沒有任何抓取覆蓋，回看窗跨到就必須輸出 unknown）：')
      for (const g of cov.gaps) console.log(`   ${g.from} ~ ${g.to}`)
    } else console.log('無缺口')

    const unprovenWindows = (l.windows ?? []).filter((w) => !hasWindowProof(w))
    if (unprovenWindows.length) {
      console.log(`\n⚠ 無資料證明的舊 window 共 ${unprovenWindows.length} 個（只有起訖日，沒有資料證明）：`)
      for (const w of unprovenWindows) {
        console.log(`   ${w.from} ~ ${w.to}（source: ${w.source ?? '—'}）`)
      }
    }

    const invalidEvents = []
    for (const [sid, list] of Object.entries(l.events ?? {})) {
      for (const e of list ?? []) {
        try {
          validateExistingLedgerEvent(e)
        } catch (error) {
          invalidEvents.push({ sid, date: e?.date ?? '—', event: e, reason: error.message })
        }
      }
    }
    console.log(`\n帳本既有數值不合法事件：${invalidEvents.length} 筆`)
    for (const item of invalidEvents) {
      console.log(`   ${item.sid} ${item.date}｜現值=${JSON.stringify({ cash: item.event?.cash, stock_ratio: item.event?.stock_ratio, sub_ratio: item.event?.sub_ratio, sub_price: item.event?.sub_price })}｜${item.reason}`)
    }
    process.exit(0)
  }

  if (args.includes('--as-of')) {
    console.error('--as-of 已移除；請改為每個 --seed 檔各自標註抓取日：檔案@YYYY-MM-DD')
    process.exit(2)
  }

  const seedIdx = args.indexOf('--seed')
  if (seedIdx === -1) {
    console.error('用法：node tools/build-corporate-action-ledger.mjs --seed <cache.json@YYYY-MM-DD> [...] [--ledger <path>]｜--status [--ledger <path>]')
    process.exit(2)
  }
  const rawSpecs = []
  for (let i = seedIdx + 1; i < args.length; i += 1) {
    if (args[i] === '--ledger') { i += 1; continue }
    if (args[i].startsWith('--')) break
    rawSpecs.push(args[i])
  }
  if (!rawSpecs.length) {
    console.error('--seed 後至少要提供一個 <cache.json@YYYY-MM-DD>')
    process.exit(2)
  }
  const today = todayTaipei()
  const seedEntries = []
  for (const spec of rawSpecs) {
    const parsed = parseSeedSpec(spec, today)
    if (parsed.error) {
      console.error(parsed.error)
      process.exit(2)
    }
    seedEntries.push(parsed)
  }

  // 依抓取日由新到舊排序：同一股同日以最新抓到的那筆為準，結果與指令列順序無關
  seedEntries.sort((a, b) => b.asOf.localeCompare(a.asOf))

  const ledger = load(ledgerPath)
  const existingValidByKey = new Map()
  const invalidExistingByKey = new Map()
  for (const [sid, list] of Object.entries(ledger.events ?? {})) {
    for (const e of list ?? []) {
      if (!e?.date) continue
      const key = `${sid}:${e.date}`
      const rawSnapshot = {
        cash: e.cash,
        stock_ratio: e.stock_ratio,
        sub_ratio: e.sub_ratio,
        sub_price: e.sub_price,
      }
      try {
        validateExistingLedgerEvent(e)
        existingValidByKey.set(key, rawSnapshot)
      } catch {
        invalidExistingByKey.set(key, rawSnapshot)
      }
    }
  }

  const pendingUnresolved = []
  const conflicts = []
  const revisions = []
  let total = 0
  for (const { filePath, asOf } of seedEntries) {
    const rawBytes = fs.readFileSync(filePath)
    const sourceSha256 = sha256(rawBytes)
    const rows = JSON.parse(rawBytes.toString('utf8'))
    const beforePending = pendingUnresolved.length
    const { added, window, skippedFuture } = ingest(ledger, rows, path.basename(path.dirname(filePath)), {
      asOf,
      sourceSha256,
      unresolved: pendingUnresolved,
      existingValidByKey,
      invalidExistingByKey,
      conflicts,
      revisions,
      fileLabel: filePath,
    })
    total += added
    const pendingDelta = pendingUnresolved.length - beforePending
    const futureNote = skippedFuture > 0 ? `｜隔離未生效 ${skippedFuture} 列` : ''
    const pendingNote = pendingDelta > 0 ? `｜待補 ${pendingDelta} 列` : ''
    console.log(`${filePath}@${asOf}：${rows.length} 列 → 新增 ${added} 筆｜窗 ${window ? `${window.from}~${window.to}` : '—'}${futureNote}${pendingNote}`)
  }

  // 待補列只能由「真的留在帳本裡」的那筆事件判斷是否補上，被略過的舊事件不算
  const stillUnresolved = pendingUnresolved.filter((item) => {
    const retained = (ledger.events[item.stock_id] ?? []).find((e) => e.date === item.date)
    if (!retained) return true
    try {
      const validated = validateExistingLedgerEvent(retained)
      return !isPendingResolvedBy(item, validated)
    } catch {
      return true
    }
  })

  const hasFailures = conflicts.length > 0 || stillUnresolved.length > 0
  if (revisions.length > 0) {
    const logRev = hasFailures ? console.error : console.log
    logRev(`\n⚠ 官方後來更正，帳本沒有改（共 ${revisions.length} 筆）：`)
    for (const r of revisions) {
      logRev(`   代號：${r.stock_id}｜日期：${r.date}｜帳本現值：${JSON.stringify(r.existing)}｜這次的值：${JSON.stringify(r.incoming)}｜來自檔案：${r.file}`)
    }
  }
  if (hasFailures) {
    if (conflicts.length > 0) {
      console.error(`\n❌ 帳本既有事件數值不合法且與本次完整資料衝突（共 ${conflicts.length} 筆，不覆寫、帳本未寫入）：`)
      for (const c of conflicts) {
        console.error(`   代號：${c.stock_id}｜日期：${c.date}｜帳本現值：${JSON.stringify(c.existing)}｜這次的值：${JSON.stringify(c.incoming)}｜來自檔案：${c.file}`)
      }
    }
    if (stillUnresolved.length > 0) {
      console.error(`\n❌ 仍有 ${stillUnresolved.length} 列數值無法解析且未被完整合法事件補齊，帳本未寫入：`)
      for (const item of stillUnresolved) {
        console.error(`   檔案：${item.file}｜代號：${item.stock_id}｜日期：${item.date}｜欄位：${item.field}｜原字：${JSON.stringify(item.raw_value)}｜${item.reason}`)
      }
    }
    process.exit(1)
  }

  const cov = computeCoverage(ledger.windows)
  Object.assign(ledger, { covered_from: cov.covered_from, covered_to: cov.covered_to, gaps: cov.gaps })
  save(ledger, ledgerPath)
  const resolvedNote = pendingUnresolved.length > 0 ? `（其中 ${pendingUnresolved.length} 筆待補列已由完整合法事件補齊）` : ''
  console.log(`\n帳本：${Object.keys(ledger.events).length} 檔 / ${Object.values(ledger.events).flat().length} 筆，新增 ${total}${resolvedNote}`)
  console.log(`連續覆蓋 ${cov.covered_from} ~ ${cov.covered_to}${cov.gaps.length ? `（${cov.gaps.length} 個缺口）` : '，無缺口'}`)
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  await main()
}
