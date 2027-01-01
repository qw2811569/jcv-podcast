// collect-candidate-financials.test.mjs
//
// 這支測試刻意全部走注入的 fetchImpl，**一次都不打官方站**：live 回應是 rolling 的，
// 拿它當 fixture 等於把「今天剛好長這樣」寫成斷言。fixture 的欄名與版面是
// 2026-09-07(Mon) 實打回來的形狀（TWSE t187ap05_L／t187ap06_L_ci、
// TPEx mopsfin_t187ap05_O／mopsfin_t187ap06_O_ci、MOPS ajax_t164sb04）。
//
// 每一支測試都對應一個踩過的坑，不是覆蓋率填空：
//   · 上市／上櫃欄名不對稱（季報 TWSE 中文、TPEx 英文）→ 上櫃整批消失
//   · 候選缺列 → 必須顯式進 gaps／warnings，不能靜默丟掉
//   · 非數值（空字串、`-`、逗號、括號負數）→ 缺值不得變成 0
//   · 累計 vs 單季 → 跨 basis 一律不算 YoY
//   · 同 checksum cache → 重跑不重抓，且 retrieved_at 不被今天覆寫
//   · 跨期變動 → 換 as-of／換候選，指紋必變、cache 必 miss
//   · 回填標記 → retrieved 晚於 as_of 一定 retro_collected

import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

import {
  CollectorError,
  fetchJson,
  SOURCES,
  collectCandidateFinancials,
  compareSamePeriodBasis,
  foldMopsColumns,
  indexOpenApiRows,
  manifestRelativePath,
  marginPct,
  parseAmount,
  parseArgs,
  parseMopsIncomeStatement,
  parseMopsPeriodLabel,
  parseRocPeriod,
  ppDiff,
  ratioChangePct,
  requestFingerprint,
  rocPeriodToIso,
  unitCrossCheck,
} from './collect-candidate-financials.mjs'

test('財務 JSON 的逾時包含 body；有限重試後只轉同一 TPEx 官方來源', async () => {
  let calls = 0
  const url = SOURCES.monthly_revenue_tpex.url
  const value = await fetchJson(async () => {
    calls++; return { ok: true, text: () => new Promise(() => {}) }
  }, url, { timeoutMs: 10, relay: async target => {
    assert.equal(target, url)
    return { json: [{ code: 'fixture' }], provenance: { bytes: 20, transport: 'test-relay', official_url: target } }
  } })
  assert.equal(calls, 2)
  assert.equal(value.transport.official_url, url)
  assert.equal(value.json[0].code, 'fixture')
})
test('注入 fetchImpl 時不得默默啟動真 SSH relay', async () => {
  await assert.rejects(fetchJson(async () => ({ ok: true, text: () => new Promise(() => {}) }),
    SOURCES.monthly_revenue_tpex.url, { timeoutMs: 10, attempts: 1 }),
  error => /response body timeout/.test(error.message) && !/relay/.test(error.message))
})
test('財務 JSON 備援也失敗會有限結束；非官方域不外送 relay', async () => {
  const hanging = async () => ({ ok: true, text: () => new Promise(() => {}) })
  await assert.rejects(fetchJson(hanging, SOURCES.monthly_revenue_tpex.url, {
    timeoutMs: 10, attempts: 1, relay: async () => { throw Error('SSH permission denied') },
  }), /official relay failed: SSH permission denied/)
  await assert.rejects(fetchJson(hanging, 'https://example.org/data', {
    timeoutMs: 10, attempts: 1, relay: () => assert.fail('不應轉送'),
  }), /response body timeout/)
})

// ── fixtures ────────────────────────────────────────────────────────────────

function monthlyRow({ code, name, period = '11507', revenue, priorYear, cumulative, cumulativePrior }) {
  return {
    出表日期: '1150817',
    資料年月: period,
    公司代號: code,
    公司名稱: name,
    產業別: '電子零組件業',
    '營業收入-當月營收': revenue,
    '營業收入-上月營收': '1378433',
    '營業收入-去年當月營收': priorYear,
    '營業收入-上月比較增減(%)': '8.887192921237377',
    '營業收入-去年同月增減(%)': '37.0483423850517',
    '累計營業收入-當月累計營收': cumulative,
    '累計營業收入-去年累計營收': cumulativePrior,
    '累計營業收入-前期比較增減(%)': '18.628512603431492',
    備註: '-',
  }
}

// TWSE 季報：中文欄名（年度／季別／公司代號）
function quarterlyRowTwse({ code, name, revenue, gross, operating }) {
  return {
    出表日期: '1150907',
    年度: '115',
    季別: '2',
    公司代號: code,
    公司名稱: name,
    營業收入: revenue,
    營業成本: '5765963.00',
    '營業毛利（毛損）': gross,
    '營業毛利（毛損）淨額': gross,
    營業費用: '839915.00',
    '營業利益（損失）': operating,
    '本期淨利（淨損）': '1067920.00',
    '基本每股盈餘（元）': '6.73',
  }
}

// TPEx 季報：英文欄名（Year／Season／SecuritiesCompanyCode／CompanyName／Date）
// 用 TWSE 那組 key 讀這份，882 列會全部變 None——這正是要擋的那個坑。
function quarterlyRowTpex({ code, name, revenue, gross, operating }) {
  return {
    Date: '1150906',
    Year: '115',
    Season: '2',
    SecuritiesCompanyCode: code,
    CompanyName: name,
    營業收入: revenue,
    營業成本: '3773524.00',
    '營業毛利（毛損）': gross,
    '營業毛利（毛損）淨額': gross,
    營業費用: '2318069.00',
    '營業利益（損失）': operating,
    '本期淨利（淨損）': '2751299.00',
    '基本每股盈餘（元）': '28.08',
  }
}

/** 依實打版面組 MOPS 頁：表頭 colspan=2，資料列＝1 個項目 + 每欄 (金額, %)。 */
function mopsHtml({ company = '禾伸堂', unit = '單位：新台幣仟元', headers, rows }) {
  const headerCells = headers.map((label) => `<th class='tblHead' colspan='2'>${label}</th>`).join('')
  const body = rows.map((row) => {
    const cells = row.values.map((value) => `<td class=odd style='text-align:right;'>${value}</td>`).join('')
    return `<tr><td class='odd' style='text-align:left;white-space:nowrap;'>${row.label}</td>${cells}</tr>`
  }).join('')
  return `<html><body><h2><font color='blue'>合併綜合損益表</font></h2>`
    + `<h4><font color='blue'>本資料由${company}公司提供</font></h4>`
    + `<table class='hasBorder'><tr><th class='tblHead' colspan='10'>民國115年第2季</tr>`
    + `<tr><th class='tblHead' style='text-align:right;' colspan='10'>${unit}</tr>`
    + `<tr><th class='tblHead'>會計項目</th>${headerCells}</tr>`
    + `<tr><th class='tblHead'>&nbsp;</th><th>金額</th><th>%</th><th>金額</th><th>%</th><th>金額</th><th>%</th><th>金額</th><th>%</th></tr>`
    + `${body}</table></body></html>`
}

// 3026 禾伸堂 115Q2 的真實數字（2026-09-07 實打 MOPS）。
// 單季 GM 26.18／OM 15.29 vs 累計 GM 25.27／OM 14.38 —— Round 3 抓到的那組對照。
const MOPS_3026 = mopsHtml({
  headers: ['115年第2季', '114年第2季', '115年01月01日至115年06月30日', '114年01月01日至114年06月30日'],
  rows: [
    { label: '營業收入合計', values: ['4,097,287', '100.00', '3,272,093', '100.00', '7,715,738', '100.00', '6,674,085', '100.00'] },
    { label: '營業成本合計', values: ['3,024,551', '73.82', '2,623,915', '80.19', '5,765,963', '74.73', '5,363,185', '80.36'] },
    { label: '營業毛利（毛損）淨額', values: ['1,072,736', '26.18', '648,178', '19.81', '1,949,775', '25.27', '1,310,900', '19.64'] },
    { label: '營業利益（損失）', values: ['626,500', '15.29', '296,598', '9.06', '1,109,860', '14.38', '617,113', '9.25'] },
    { label: '本期淨利（淨損）', values: ['612,511', '14.95', '237,365', '7.25', '1,067,920', '13.84', '493,218', '7.39'] },
  ],
})

const MOPS_6223 = mopsHtml({
  company: '旺矽',
  headers: ['115年第2季', '114年第2季', '115年01月01日至115年06月30日', '114年01月01日至114年06月30日'],
  rows: [
    { label: '營業收入合計', values: ['4,900,000', '100.00', '2,600,000', '100.00', '9,166,454', '100.00', '5,100,000', '100.00'] },
    { label: '營業毛利（毛損）淨額', values: ['2,900,000', '59.18', '1,300,000', '50.00', '5,392,930', '58.83', '2,500,000', '49.02'] },
    { label: '營業利益（損失）', values: ['1,700,000', '34.69', '700,000', '26.92', '3,074,861', '33.55', '1,300,000', '25.49'] },
    { label: '本期淨利（淨損）', values: ['1,500,000', '30.61', '600,000', '23.08', '2,751,299', '30.02', '1,100,000', '21.57'] },
  ],
})

const TWSE_MONTHLY = [
  monthlyRow({ code: '3026', name: '禾伸堂', revenue: '1500937', priorYear: '1095188', cumulative: '9216573', cumulativePrior: '7769273' }),
  monthlyRow({ code: '2327', name: '國巨*', revenue: '16131188', priorYear: '10646791', cumulative: '100000000', cumulativePrior: '80000000' }),
]
const TPEX_MONTHLY = [
  monthlyRow({ code: '6223', name: '旺矽', revenue: '1805362', priorYear: '1084331', cumulative: '10971816', cumulativePrior: '7205815' }),
]
const TWSE_QUARTERLY = [
  quarterlyRowTwse({ code: '3026', name: '禾伸堂', revenue: '7715738.00', gross: '1949775.00', operating: '1109860.00' }),
  quarterlyRowTwse({ code: '2327', name: '國巨*', revenue: '90000000.00', gross: '34488000.00', operating: '23265000.00' }),
]
const TPEX_QUARTERLY = [
  quarterlyRowTpex({ code: '6223', name: '旺矽', revenue: '9166454.00', gross: '5392930.00', operating: '3074861.00' }),
]

function jsonResponse(payload) {
  return { ok: true, status: 200, text: async () => JSON.stringify(payload) }
}
function htmlResponse(html) {
  return { ok: true, status: 200, text: async () => html }
}

/** 記帳式 mock fetch：回傳的 `calls` 讓「有沒有真的抓」變成可斷言的，不是靠猜。 */
function makeFetch(overrides = {}) {
  const calls = []
  const mopsBodies = { '3026': MOPS_3026, '6223': MOPS_6223, ...(overrides.mops ?? {}) }
  const impl = async (url, init = {}) => {
    calls.push({ url, method: init.method ?? 'GET', body: init.body ?? null })
    if (url === SOURCES.monthly_revenue_twse.url) return jsonResponse(overrides.twseMonthly ?? TWSE_MONTHLY)
    if (url === SOURCES.monthly_revenue_tpex.url) return jsonResponse(overrides.tpexMonthly ?? TPEX_MONTHLY)
    if (url === SOURCES.quarterly_income_twse.url) return jsonResponse(overrides.twseQuarterly ?? TWSE_QUARTERLY)
    if (url === SOURCES.quarterly_income_tpex.url) return jsonResponse(overrides.tpexQuarterly ?? TPEX_QUARTERLY)
    if (url === SOURCES.mops_income_statement.url) {
      const coId = new URLSearchParams(init.body).get('co_id')
      const body = mopsBodies[coId]
      if (body === undefined) return { ok: false, status: 404, text: async () => '' }
      return htmlResponse(body)
    }
    throw new Error(`測試 fetch 打到未預期的 URL：${url}`)
  }
  impl.calls = calls
  return impl
}

function tempRoot(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'candidate-financials-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  return root
}

// politeDelayMs: 0 —— 官方站禮貌間隔是給 live 用的，注入 fetch 時不該讓測試等它。
const BASE = { episodeArg: 'ep52', asOfDate: '2026-09-04', fetchedAt: '2026-09-07T09:30:00+08:00', politeDelayMs: 0 }

// ── 純函式 ──────────────────────────────────────────────────────────────────

test('parseAmount：空值不是 0，逗號／括號負數要吃掉', () => {
  assert.equal(parseAmount(''), null)
  assert.equal(parseAmount('-'), null)
  assert.equal(parseAmount(null), null)
  assert.equal(parseAmount(undefined), null)
  assert.equal(parseAmount('N/A'), null)
  assert.equal(parseAmount('  4,097,287  '), 4097287)
  assert.equal(parseAmount('(1,232)'), -1232)
  assert.equal(parseAmount('-1,232'), -1232)
  assert.equal(parseAmount('26.18'), 26.18)
})

test('marginPct／ratioChangePct：分母缺或為 0 回 null，不回 0', () => {
  assert.equal(marginPct(100, 0), null)
  assert.equal(marginPct(100, null), null)
  assert.equal(marginPct(null, 100), null)
  assert.equal(marginPct(1072736, 4097287), 26.181617)
  assert.equal(ratioChangePct(4097287, 3272093), 25.219149)
  assert.equal(ratioChangePct(100, 0), null)
  assert.equal(ppDiff(26.182913, 19.809), 6.373913)
  assert.equal(ppDiff(26.18, null), null)
})

test('rocPeriodToIso：11507 → 2026-07；長度或月份不合法回 null', () => {
  assert.equal(rocPeriodToIso('11507'), '2026-07')
  assert.equal(rocPeriodToIso('11508'), '2026-08')
  assert.equal(rocPeriodToIso('115/8'), '2026-08')
  assert.equal(rocPeriodToIso('9901'), '2010-01')
  assert.equal(rocPeriodToIso('202601'), '2026-01')
  assert.equal(rocPeriodToIso('2026-01'), '2026-01')
  assert.equal(rocPeriodToIso('11513'), null)
  assert.equal(rocPeriodToIso('202600'), null)
  assert.equal(rocPeriodToIso('202613'), null)
  assert.equal(rocPeriodToIso('115'), null)
  assert.equal(rocPeriodToIso(''), null)
})

test('parseMopsPeriodLabel：季別標籤是單季，01/01 起算才是累計', () => {
  assert.deepEqual(parseMopsPeriodLabel('115年第2季'),
    { basis: 'single_quarter', roc_year: '115', season: '2', period_end_month: null, period_end_day: null, label: '115年第2季' })
  assert.equal(parseMopsPeriodLabel('115年01月01日至115年06月30日').basis, 'cumulative_ytd')
  assert.equal(parseMopsPeriodLabel('115年04月01日至115年06月30日').basis, 'single_quarter')
  assert.equal(parseMopsPeriodLabel('金額'), null)
})

test('累計 vs 單季：跨 basis 一律不比，且 25.27/14.38 綁在累計欄不是 Q2 欄', () => {
  const parsed = parseMopsIncomeStatement(MOPS_3026, { stockId: '3026' })
  assert.equal(parsed.ok, true)
  const folded = foldMopsColumns(parsed, { rocYear: '115' })

  assert.equal(folded.single_quarter.current.period_basis, 'single_quarter')
  assert.equal(folded.single_quarter.current.revenue, 4097287)
  assert.equal(folded.single_quarter.current.gross_margin_pct, 26.181617)
  assert.equal(folded.single_quarter.current.operating_margin_pct, 15.290606)

  assert.equal(folded.cumulative_ytd.current.period_basis, 'cumulative_ytd')
  assert.equal(folded.cumulative_ytd.current.revenue, 7715738)
  // Round 3 的反證：25.27 / 14.38 是 H1 累計，不是單季 Q2。
  assert.equal(Number(folded.cumulative_ytd.current.gross_margin_pct.toFixed(2)), 25.27)
  assert.equal(Number(folded.cumulative_ytd.current.operating_margin_pct.toFixed(2)), 14.38)

  // 同 basis 才算 YoY
  assert.equal(folded.single_quarter.comparable, true)
  assert.equal(folded.single_quarter.yoy.period_basis, 'single_quarter')
  assert.equal(folded.single_quarter.yoy.revenue_yoy_pct, 25.219149)
  assert.equal(folded.single_quarter.yoy.gross_margin_pp_diff, 6.372339)

  // 拿單季 current 對累計 prior 比 → 必須拒絕，不得給數字
  const crossed = compareSamePeriodBasis(folded.single_quarter.current, folded.cumulative_ytd.prior_year)
  assert.equal(crossed.comparable, false)
  assert.equal(crossed.yoy, null)
  assert.match(crossed.reason, /^PERIOD_BASIS_MISMATCH:single_quarter!=cumulative_ytd$/u)
})

test('同 period 對比：去年同期單季拿的是 114 年那一欄，不是本期欄', () => {
  const folded = foldMopsColumns(parseMopsIncomeStatement(MOPS_3026, { stockId: '3026' }), { rocYear: '115' })
  assert.equal(folded.single_quarter.prior_year.roc_year, '114')
  assert.equal(folded.single_quarter.prior_year.calendar_year, '2025')
  assert.equal(folded.single_quarter.prior_year.revenue, 3272093)
  assert.equal(folded.cumulative_ytd.prior_year.revenue, 6674085)
  assert.notEqual(folded.single_quarter.prior_year.revenue, folded.cumulative_ytd.prior_year.revenue)
})

test('MOPS 缺表頭（查無資料頁）回 NO_INCOME_STATEMENT_TABLE，不丟例外也不假裝有資料', () => {
  const parsed = parseMopsIncomeStatement('<html><body>查詢無資料</body></html>', { stockId: '9999' })
  assert.equal(parsed.ok, false)
  assert.equal(parsed.reason, 'NO_INCOME_STATEMENT_TABLE')
  assert.deepEqual(parsed.lines, {})
})

test('MOPS 列名全不命中時該 role 是 null，不會退化成別的列', () => {
  const html = mopsHtml({
    headers: ['115年第2季', '114年第2季', '115年01月01日至115年06月30日', '114年01月01日至114年06月30日'],
    rows: [
      { label: '營業收入合計', values: ['100', '100.00', '90', '100.00', '200', '100.00', '180', '100.00'] },
      { label: '這不是毛利', values: ['30', '30.00', '20', '22.22', '60', '30.00', '40', '22.22'] },
    ],
  })
  const parsed = parseMopsIncomeStatement(html, { stockId: '0001' })
  assert.equal(parsed.ok, true)
  assert.equal(parsed.lines.revenue.matched_label, '營業收入合計')
  assert.equal(parsed.lines.gross_profit, null)
  assert.equal(parsed.lines.operating_income, null)
})

test('上市／上櫃季報欄名不對稱：用錯 dataset 的 key 會被欄名檢查擋下', () => {
  const twse = indexOpenApiRows(TWSE_QUARTERLY, 'twse_opendata_t187ap06_L_ci')
  assert.equal(twse.byCode.get('3026')['公司名稱'], '禾伸堂')
  const tpex = indexOpenApiRows(TPEX_QUARTERLY, 'tpex_openapi_mopsfin_t187ap06_O_ci')
  assert.equal(tpex.byCode.get('6223').CompanyName, '旺矽')
  // 把 TPEx 的列拿去用 TWSE 的欄名索引 → 必須丟，而不是回一張空 map
  assert.throws(
    () => indexOpenApiRows(TPEX_QUARTERLY, 'twse_opendata_t187ap06_L_ci'),
    /缺欄名 公司代號/u,
  )
  assert.throws(() => indexOpenApiRows([], 'twse_opendata_t187ap06_L_ci'), /回傳 0 列/u)
})

test('unitCrossCheck：只在剛好差一個月時才算，其餘回 INAPPLICABLE 不冒充通過', () => {
  const monthly = { period_roc: '11507', revenue: 1500937, cumulative_revenue: 9216573 }
  const consistent = unitCrossCheck({ monthly, quarterCumulativeRevenue: 7715738, season: '2' })
  assert.equal(consistent.status, 'CONSISTENT')
  assert.equal(consistent.implied_month_revenue, 1500835)

  // 單位差 1000 倍（誤把元當仟元）→ 必須是 DEVIATION，不能靜默通過
  const wrongUnit = unitCrossCheck({ monthly, quarterCumulativeRevenue: 7715738000, season: '2' })
  assert.equal(wrongUnit.status, 'DEVIATION')

  assert.equal(unitCrossCheck({ monthly, quarterCumulativeRevenue: 7715738, season: '1' }).status, 'INAPPLICABLE')
  assert.equal(unitCrossCheck({ monthly: null, quarterCumulativeRevenue: 1, season: '2' }).status, 'INAPPLICABLE')
  assert.equal(unitCrossCheck({ monthly, quarterCumulativeRevenue: null, season: '2' }).status, 'INAPPLICABLE')
})

test('parseRocPeriod 與 unitCrossCheck：115/7 與 11507 共用解析結果，差異 100% 均須發警告', () => {
  assert.deepEqual(parseRocPeriod('115/7'), { rocYear: 115, adYear: 2026, month: 7 })
  assert.deepEqual(parseRocPeriod('11507'), { rocYear: 115, adYear: 2026, month: 7 })
  assert.deepEqual(parseRocPeriod('2026-07'), { rocYear: 115, adYear: 2026, month: 7 })
  assert.equal(parseRocPeriod('11513'), null)
  assert.equal(parseRocPeriod('202600'), null)
  assert.equal(parseRocPeriod(''), null)

  const slashCheck = unitCrossCheck({
    monthly: { period_roc: '115/7', revenue: 100, cumulative_revenue: 900 },
    quarterCumulativeRevenue: 700,
    season: '2',
  })
  const compactCheck = unitCrossCheck({
    monthly: { period_roc: '11507', revenue: 100, cumulative_revenue: 900 },
    quarterCumulativeRevenue: 700,
    season: '2',
  })
  assert.equal(slashCheck.status, 'DEVIATION')
  assert.equal(slashCheck.implied_month_revenue, 200)
  assert.equal(slashCheck.deviation_pct, 100)
  assert.deepEqual(slashCheck, compactCheck)

  const slashConsistent = unitCrossCheck({
    monthly: { period_roc: '115/7', revenue: 1500937, cumulative_revenue: 9216573 },
    quarterCumulativeRevenue: 7715738,
    season: '2',
  })
  const compactConsistent = unitCrossCheck({
    monthly: { period_roc: '11507', revenue: 1500937, cumulative_revenue: 9216573 },
    quarterCumulativeRevenue: 7715738,
    season: '2',
  })
  assert.deepEqual(slashConsistent, compactConsistent)
  assert.equal(slashConsistent.status, 'CONSISTENT')
})

test('collectCandidateFinancials：period 115/7 與 11507 均發出 UNIT_CROSS_CHECK_DEVIATION 警告', async (t) => {
  const mops9999 = mopsHtml({
    company: '假股甲',
    headers: ['115年第2季', '114年第2季', '115年01月01日至115年06月30日', '114年01月01日至114年06月30日'],
    rows: [
      { label: '營業收入合計', values: ['400', '100.00', '350', '100.00', '700', '100.00', '650', '100.00'] },
      { label: '營業毛利（毛損）淨額', values: ['120', '30.00', '100', '28.57', '200', '28.57', '180', '27.69'] },
      { label: '營業利益（損失）', values: ['60', '15.00', '50', '14.29', '100', '14.29', '90', '13.85'] },
      { label: '本期淨利（淨損）', values: ['50', '12.50', '40', '11.43', '80', '11.43', '70', '10.77'] },
    ],
  })
  for (const period of ['115/7', '11507']) {
    const podcastRoot = tempRoot(t)
    const fetchImpl = makeFetch({
      twseMonthly: [monthlyRow({ code: '9999', name: '假股甲', period, revenue: '100', priorYear: '100', cumulative: '900', cumulativePrior: '900' })],
      twseQuarterly: [quarterlyRowTwse({ code: '9999', name: '假股甲', revenue: '700', gross: '200', operating: '100' })],
      mops: { '9999': mops9999 },
    })
    const { manifest } = await collectCandidateFinancials({
      ...BASE, podcastRoot, stockIds: ['9999'], fetchImpl,
    })
    assert.equal(manifest.candidates[0].unit_cross_check.status, 'DEVIATION', `period=${period}`)
    assert.equal(manifest.candidates[0].unit_cross_check.deviation_pct, 100, `period=${period}`)
    assert.ok(
      manifest.warnings.some((w) => w.code === 'UNIT_CROSS_CHECK_DEVIATION' && w.stock_id === '9999'),
      `period=${period} 必須發出 UNIT_CROSS_CHECK_DEVIATION`,
    )
  }
})

// ── 端到端（注入 fetch，零 live）────────────────────────────────────────────

test('上市與上櫃候選都拿得到資料，market 由命中的資料集決定', async (t) => {
  const podcastRoot = tempRoot(t)
  const fetchImpl = makeFetch()
  const { manifest, manifestPath } = await collectCandidateFinancials({
    ...BASE, podcastRoot, stockIds: ['3026', '6223'], fetchImpl, write: true,
  })

  assert.equal(manifest.version, 'candidate-financials/1')
  assert.equal(manifestPath, path.join(podcastRoot, manifestRelativePath('ep52')))
  assert.equal(fs.existsSync(manifestPath), true)

  const [hesin, wangshi] = manifest.candidates
  assert.equal(hesin.market, 'TWSE')
  assert.equal(hesin.monthly_revenue.revenue, 1500937)
  assert.equal(hesin.quarterly_income_cumulative.period_basis, 'cumulative_ytd')
  assert.equal(hesin.quarterly_income_mops.single_quarter.current.gross_margin_pct, 26.181617)

  // 上櫃這檔正是「欄名不對稱會整批消失」的那一檔——必須有值。
  assert.equal(wangshi.market, 'TPEx')
  assert.equal(wangshi.company_name, '旺矽')
  assert.equal(wangshi.monthly_revenue.revenue, 1805362)
  assert.equal(wangshi.quarterly_income_cumulative.revenue, 9166454)
  assert.equal(wangshi.quarterly_income_mops.single_quarter.current.revenue, 4900000)
  assert.equal(wangshi.unit_cross_check.status, 'CONSISTENT')

  // receipt：4 支開放 API + 每檔一份 MOPS
  assert.equal(manifest.source_receipts.length, 6)
  for (const receipt of manifest.source_receipts) {
    assert.ok(receipt.path.startsWith('data/raw/'), `receipt path 要在 data/raw：${receipt.path}`)
    assert.match(receipt.sha256, /^[0-9a-f]{64}$/u)
    assert.ok(receipt.bytes > 0)
    assert.ok(receipt.source_url.startsWith('https://'))
    assert.equal(receipt.fetched_at, '2026-09-07T09:30:00+08:00')
    assert.ok(receipt.period_basis)
    assert.ok(receipt.unit)
    assert.equal(fs.existsSync(path.join(podcastRoot, receipt.path)), true)
  }
})

test('候選缺列要顯式進 gaps 與 warnings，不靜默丟掉', async (t) => {
  const podcastRoot = tempRoot(t)
  const { manifest } = await collectCandidateFinancials({
    ...BASE, podcastRoot, stockIds: ['3026', '9999'], fetchImpl: makeFetch(),
  })
  assert.equal(manifest.candidates.length, 2, '缺資料的候選仍要保留一筆，不能從陣列裡消失')
  const missing = manifest.candidates.find((candidate) => candidate.stock_id === '9999')
  assert.equal(missing.complete, false)
  assert.equal(missing.market, null)
  assert.equal(missing.monthly_revenue, null)
  assert.equal(missing.quarterly_income_cumulative, null)
  assert.deepEqual(missing.gaps.map((gap) => gap.field).sort(), [
    'monthly_revenue', 'mops_income_statement', 'quarterly_income_cumulative',
  ])
  const codes = manifest.warnings.map((warning) => warning.code)
  assert.ok(codes.includes('CANDIDATE_MISSING_MONTHLY'))
  assert.ok(codes.includes('CANDIDATE_MISSING_QUARTER'))
  assert.equal(manifest.candidates.find((candidate) => candidate.stock_id === '3026').complete, true)
})

test('非數值欄位變成 null 而不是 0，且不會產生假比率', async (t) => {
  const podcastRoot = tempRoot(t)
  const fetchImpl = makeFetch({
    twseQuarterly: [quarterlyRowTwse({ code: '3026', name: '禾伸堂', revenue: '', gross: '-', operating: 'N/A' })],
    mops: { '3026': mopsHtml({
      headers: ['115年第2季', '114年第2季', '115年01月01日至115年06月30日', '114年01月01日至114年06月30日'],
      rows: [{ label: '營業收入合計', values: ['', '', '', '', '', '', '', ''] }],
    }) },
  })
  const { manifest } = await collectCandidateFinancials({
    ...BASE, podcastRoot, stockIds: ['3026'], fetchImpl,
  })
  const candidate = manifest.candidates[0]
  assert.equal(candidate.quarterly_income_cumulative.revenue, null)
  assert.equal(candidate.quarterly_income_cumulative.gross_profit, null)
  assert.equal(candidate.quarterly_income_cumulative.gross_margin_pct, null)
  assert.equal(candidate.quarterly_income_cumulative.operating_margin_pct, null)
  assert.equal(candidate.unit_cross_check.status, 'INAPPLICABLE')
  // 表頭那一欄還在（官方確實有印這個期別），但每一個值都是 null——
  // 「欄位存在但沒有數字」跟「這一期不存在」是兩件事，不能折成同一個 null。
  assert.equal(candidate.quarterly_income_mops.single_quarter.current.revenue, null)
  assert.equal(candidate.quarterly_income_mops.single_quarter.current.gross_margin_pct, null)
  assert.equal(candidate.quarterly_income_mops.single_quarter.yoy, null)
  assert.equal(candidate.complete, false)
  assert.ok(manifest.warnings.some((warning) => warning.code === 'MOPS_ROW_MISSING'))
})

test('回填標記：抓取日晚於 as-of 一定 retro_collected，retrieved_at 不得回填成 as-of', async (t) => {
  const podcastRoot = tempRoot(t)
  const { manifest } = await collectCandidateFinancials({
    ...BASE, podcastRoot, stockIds: ['3026'], fetchImpl: makeFetch(),
  })
  assert.equal(manifest.as_of_date, '2026-09-04')
  assert.equal(manifest.retrieved_at, '2026-09-07T09:30:00+08:00')
  assert.equal(manifest.retro_collected, true)
  assert.ok(manifest.retrieved_at.startsWith('2026-09-07'), 'retrieved_at 不得被 as_of 覆寫')
  const retro = manifest.warnings.find((warning) => warning.code === 'RETRO_BACKFILL')
  assert.ok(retro && retro.message.includes('2026-09-04') && retro.message.includes('2026-09-07'))

  const sameDay = await collectCandidateFinancials({
    podcastRoot: tempRoot(t), episodeArg: 'ep53', asOfDate: '2026-09-07', politeDelayMs: 0,
    fetchedAt: '2026-09-07T18:40:00+08:00', stockIds: ['3026'], fetchImpl: makeFetch(),
  })
  assert.equal(sameDay.manifest.retro_collected, false)
  assert.equal(sameDay.manifest.warnings.some((warning) => warning.code === 'RETRO_BACKFILL'), false)
})

test('同 checksum cache：參數與 raw sha 都沒變才重用，且不再打任何一支來源', async (t) => {
  const podcastRoot = tempRoot(t)
  const first = makeFetch()
  const initial = await collectCandidateFinancials({
    ...BASE, podcastRoot, stockIds: ['3026', '6223'], fetchImpl: first, write: true,
  })
  assert.equal(initial.manifest.cache.hit, false)
  assert.equal(first.calls.length, 6)

  const second = makeFetch()
  const reused = await collectCandidateFinancials({
    ...BASE, podcastRoot, stockIds: ['3026', '6223'], fetchImpl: second,
    fetchedAt: '2026-09-08T10:00:00+08:00', write: true,
  })
  assert.equal(second.calls.length, 0, 'cache 命中就不該再打官方站')
  assert.equal(reused.manifest.cache.hit, true)
  // 重用的是原本的抓取時刻，不是這次的時鐘——否則等於把舊資料標成今天抓的。
  assert.equal(reused.manifest.retrieved_at, '2026-09-07T09:30:00+08:00')
  assert.equal(reused.manifest.cache.checked_at, '2026-09-08T10:00:00+08:00')

  // raw 被**覆寫**（檔還在、內容變了）→ cache 必須失效。
  // 只驗 existsSync 的話這一刀砍不到：檔名型比對看得到新增與刪除，對覆寫全瞎。
  const overwritten = path.join(podcastRoot, initial.manifest.source_receipts[0].path)
  fs.writeFileSync(overwritten, JSON.stringify([{ 公司代號: '0000' }]))
  const tampered = makeFetch()
  const afterTamper = await collectCandidateFinancials({
    ...BASE, podcastRoot, stockIds: ['3026', '6223'], fetchImpl: tampered, write: true,
  })
  assert.equal(afterTamper.manifest.cache.hit, false, 'raw 內容被換掉還算 cache 命中＝拿宣稱的 sha 當事實')
  assert.equal(tampered.calls.length, 4)

  // raw 被刪掉（少一份）→ 同樣必須失效重抓
  fs.rmSync(path.join(podcastRoot, afterTamper.manifest.source_receipts[0].path))
  const third = makeFetch()
  const refetched = await collectCandidateFinancials({
    ...BASE, podcastRoot, stockIds: ['3026', '6223'], fetchImpl: third, write: true,
  })
  assert.equal(refetched.manifest.cache.hit, false)
  assert.equal(third.calls.length, 4)
})

test('跨期變動：換 as-of 或換候選，指紋必變、cache 必 miss', async (t) => {
  const base = { episodeArg: 'ep52', asOfDate: '2026-09-04', stockIds: ['3026', '6223'] }
  const fingerprint = requestFingerprint(base)
  assert.notEqual(fingerprint, requestFingerprint({ ...base, asOfDate: '2026-09-05' }))
  assert.notEqual(fingerprint, requestFingerprint({ ...base, stockIds: ['3026'] }))
  assert.notEqual(fingerprint, requestFingerprint({ ...base, episodeArg: 'ep53' }))
  // 順序不同但集合相同 → 同一個指紋（避免同一批候選被當成兩次不同請求）
  assert.equal(fingerprint, requestFingerprint({ ...base, stockIds: ['6223', '3026'] }))

  const podcastRoot = tempRoot(t)
  await collectCandidateFinancials({ ...BASE, podcastRoot, stockIds: ['3026', '6223'], fetchImpl: makeFetch(), write: true })
  const next = makeFetch()
  const shifted = await collectCandidateFinancials({
    ...BASE, podcastRoot, asOfDate: '2026-09-05', stockIds: ['3026', '6223'], fetchImpl: next, write: true,
  })
  assert.equal(shifted.manifest.cache.hit, false)
  assert.equal(next.calls.length, 4, '換截點需重新拿四份 OpenAPI 判定最新期別')
})

test('開放 API 累計與 MOPS 累計欄對不上要顯式警告，不靜默取其一', async (t) => {
  const podcastRoot = tempRoot(t)
  const fetchImpl = makeFetch({
    twseQuarterly: [quarterlyRowTwse({ code: '3026', name: '禾伸堂', revenue: '7715999.00', gross: '1949775.00', operating: '1109860.00' })],
  })
  const { manifest } = await collectCandidateFinancials({
    ...BASE, podcastRoot, stockIds: ['3026'], fetchImpl,
  })
  const disagreement = manifest.warnings.find((warning) => warning.code === 'CUMULATIVE_SOURCE_DISAGREEMENT')
  assert.ok(disagreement, '兩份官方來源的同一個累計數字不一致時必須留下記號')
  assert.match(disagreement.message, /7715999.*7715738/u)
  assert.equal(manifest.candidates[0].complete, false)
  assert.ok(manifest.candidates[0].gaps.some((gap) => gap.reason === 'CUMULATIVE_SOURCE_DISAGREEMENT'))
})

test('MOPS表題scope：合併／個別／個體；缺失或衝突不可猜，數字與期別原封保留', () => {
  const base=parseMopsIncomeStatement(MOPS_3026,{stockId:'3026'})
  for(const [title,scope] of [['合併綜合損益表','consolidated'],['個別綜合損益表','individual'],['個體損益表','individual'],['綜合損益表',null]]) {
    const parsed=parseMopsIncomeStatement(MOPS_3026.replace('合併綜合損益表',title),{stockId:'3026'})
    assert.equal(parsed.statement_scope,scope)
    assert.deepEqual(parsed.columns,base.columns); assert.deepEqual(parsed.lines,base.lines)
  }
  assert.equal(parseMopsIncomeStatement(`${MOPS_3026}<h2>個別綜合損益表</h2>`,{stockId:'3026'}).statement_scope,null)
  assert.equal(parseMopsIncomeStatement(`${MOPS_3026}<script>個別綜合損益表</script>`,{stockId:'3026'}).statement_scope,'consolidated')
})
test('scope流到candidate與receipt；未知scope明名gap而不刪數字', async(t) => {
  for(const [title,scope] of [['個別綜合損益表','individual'],['綜合損益表',null]]) {
    const {manifest}=await collectCandidateFinancials({...BASE,podcastRoot:tempRoot(t),stockIds:['3026'],fetchImpl:makeFetch({mops:{'3026':MOPS_3026.replace('合併綜合損益表',title)}})})
    const candidate=manifest.candidates[0]
    assert.equal(candidate.quarterly_income_mops.statement_scope,scope)
    assert.equal(manifest.source_receipts.find((r)=>r.stock_id==='3026').statement_scope,scope)
    assert.equal(candidate.quarterly_income_mops.single_quarter.current.revenue,4097287)
    assert.match(manifest.period_basis_policy.statement_scope,/不得直接跨公司排名/)
    if(scope===null) {
      assert.equal(candidate.complete,false)
      assert.ok(candidate.gaps.some((g)=>g.field==='mops_statement_scope'&&g.reason==='SCOPE_UNDECLARED'))
    } else assert.equal(candidate.complete,true)
  }
})

const FAST_MOPS = { sleep: async () => {}, onAttempt: () => {} }
test('一檔暫時傳輸耗盡留明名gap；partial cache保留交付證據，僅明示refresh補抓', async(t) => {
  const podcastRoot=tempRoot(t)
  const base=makeFetch()
  const fetchImpl=async(url,options) => url===SOURCES.mops_income_statement.url && new URLSearchParams(options.body).get('co_id')==='3026'
    ? {ok:false,status:307,headers:new Headers(),text:async()=>''} : base(url,options)
  const {manifest}=await collectCandidateFinancials({...BASE,podcastRoot,stockIds:['3026','6223'],fetchImpl,write:true,mopsFetchOptions:FAST_MOPS})
  const failed=manifest.candidates[0]
  assert.equal(failed.complete,false); assert.equal(failed.quarterly_income_mops,null)
  assert.ok(failed.monthly_revenue); assert.ok(failed.quarterly_income_cumulative)
  const gap=failed.gaps.find((g)=>g.reason==='MOPS_TRANSPORT_EXHAUSTED')
  assert.equal(gap.status,307); assert.equal(gap.attempts,3); assert.equal(gap.location,null)
  assert.equal(gap.source_url,SOURCES.mops_income_statement.url)
  assert.equal(manifest.source_receipts.some((r)=>r.stock_id==='3026'),false)
  assert.ok(manifest.source_receipts.some((r)=>r.stock_id==='6223'))
  assert.deepEqual(manifest.mops_transport_summary.stock_ids,['3026'])
  assert.equal(manifest.mops_transport_summary.transport_success_ratio,0.5)
  const recoveredFetch=makeFetch()
  const reused=await collectCandidateFinancials({...BASE,podcastRoot,stockIds:['3026','6223'],fetchImpl:recoveredFetch,write:true,mopsFetchOptions:FAST_MOPS})
  assert.equal(reused.manifest.cache.hit,true)
  assert.equal(recoveredFetch.calls.length,0)
  assert.equal(reused.manifest.mops_transport_summary.count,1)
  assert.equal(reused.manifest.candidates[0].complete,false)
  const recovered=await collectCandidateFinancials({...BASE,podcastRoot,stockIds:['3026','6223'],fetchImpl:recoveredFetch,write:true,refresh:true,mopsFetchOptions:FAST_MOPS})
  assert.equal(recovered.manifest.cache.hit,false)
  assert.equal(recoveredFetch.calls.length,6)
  assert.equal(recovered.manifest.mops_transport_summary.count,0)
})
test('systemic threshold用全部有季度錨點候選為分母：16檔前三檔失敗仍續；第四檔才熔斷', async(t) => {
  const ids=Array.from({length:16},(_,i)=>String(3100+i))
  const quarterly=ids.map((code)=>({...TWSE_QUARTERLY[0],公司代號:code}))
  const monthly=ids.map((code)=>({...TWSE_MONTHLY[0],公司代號:code}))
  for(const failureCount of [3,4]) {
    const podcastRoot=tempRoot(t)
    const base=makeFetch({twseQuarterly:quarterly,twseMonthly:monthly,mops:Object.fromEntries(ids.map((id)=>[id,MOPS_3026]))})
    const fetchImpl=async(url,options)=>url===SOURCES.mops_income_statement.url && ids.slice(0,failureCount).includes(new URLSearchParams(options.body).get('co_id'))
      ? {ok:false,status:503,headers:new Headers(),text:async()=>''} : base(url,options)
    const options={...BASE,podcastRoot,stockIds:[...ids,'9999'],fetchImpl,write:true,mopsFetchOptions:FAST_MOPS}
    if(failureCount===3) {
      const {manifest}=await collectCandidateFinancials(options)
      assert.equal(manifest.mops_transport_summary.planned,16)
      assert.equal(manifest.mops_transport_summary.threshold,4)
      assert.equal(manifest.mops_transport_summary.transport_success_count,13)
      assert.equal(manifest.candidates.length,17)
    } else {
      await assert.rejects(collectCandidateFinancials(options),error=>{
        assert.match(error.message,/MOPS_SYSTEMIC_UNAVAILABLE exhausted=4 planned=16 threshold=4/)
        return true
      })
      assert.equal(fs.existsSync(path.join(podcastRoot,manifestRelativePath('ep52'))),false)
    }
  }
})
test('明示降級時 MOPS 系統性失效仍交財務缺口，不再請求後續單季且不冒充完整', async(t) => {
  const ids=Array.from({length:16},(_,i)=>String(3100+i))
  const quarterly=ids.map((code)=>({...TWSE_QUARTERLY[0],公司代號:code}))
  const monthly=ids.map((code)=>({...TWSE_MONTHLY[0],公司代號:code}))
  const podcastRoot=tempRoot(t)
  const base=makeFetch({twseQuarterly:quarterly,twseMonthly:monthly,mops:Object.fromEntries(ids.map((id)=>[id,MOPS_3026]))})
  let mopsCalls=0
  const fetchImpl=async(url,options)=>{
    if(url===SOURCES.mops_income_statement.url) {
      mopsCalls++
      return {ok:false,status:307,headers:new Headers(),text:async()=>''}
    }
    return base(url,options)
  }
  const {manifest}=await collectCandidateFinancials({
    ...BASE,podcastRoot,stockIds:ids,fetchImpl,write:true,mopsFetchOptions:FAST_MOPS,allowSystemicGap:true,
  })
  assert.equal(manifest.mops_transport_summary.count,4)
  assert.equal(mopsCalls,12)
  assert.equal(manifest.candidates.length,16)
  assert.equal(manifest.candidates.filter((candidate)=>candidate.complete).length,0)
  assert.equal(manifest.candidates.filter((candidate)=>candidate.gaps.some((gap)=>gap.reason==='MOPS_SYSTEMIC_UNAVAILABLE')).length,12)
  assert.ok(manifest.warnings.some((warning)=>warning.code==='MOPS_SYSTEMIC_UNAVAILABLE'))
})
test('永久400／challenge及共用OpenAPI失敗仍hardfail，不降級candidate gap', async(t) => {
  for(const mode of ['400','challenge','shared']) {
    const base=makeFetch()
    const fetchImpl=async(url,options)=> {
      if(mode==='shared'&&url===SOURCES.monthly_revenue_twse.url) return {ok:false,status:503}
      if(url===SOURCES.mops_income_statement.url) return mode==='challenge'
        ? htmlResponse('<html>Access Denied</html>') : {ok:false,status:400,headers:new Headers()}
      return base(url,options)
    }
    await assert.rejects(collectCandidateFinancials({...BASE,podcastRoot:tempRoot(t),stockIds:['3026'],fetchImpl,mopsFetchOptions:FAST_MOPS}), /HTTP 400|MOPS_ACCESS_CHALLENGE|HTTP 503/)
  }
})

test('MOPS 宣告單位不是仟元時警告，且 unit 標 UNKNOWN 不硬套 TWD_thousand', async (t) => {
  const podcastRoot = tempRoot(t)
  const fetchImpl = makeFetch({
    mops: { '3026': mopsHtml({
      unit: '單位：新台幣元',
      headers: ['115年第2季', '114年第2季', '115年01月01日至115年06月30日', '114年01月01日至114年06月30日'],
      rows: [
        { label: '營業收入合計', values: ['4,097,287', '100.00', '3,272,093', '100.00', '7,715,738', '100.00', '6,674,085', '100.00'] },
        { label: '營業毛利（毛損）淨額', values: ['1,072,736', '26.18', '648,178', '19.81', '1,949,775', '25.27', '1,310,900', '19.64'] },
        { label: '營業利益（損失）', values: ['626,500', '15.29', '296,598', '9.06', '1,109,860', '14.38', '617,113', '9.25'] },
      ],
    }) },
  })
  const { manifest } = await collectCandidateFinancials({ ...BASE, podcastRoot, stockIds: ['3026'], fetchImpl })
  assert.equal(manifest.candidates[0].quarterly_income_mops.unit, 'UNKNOWN')
  assert.ok(manifest.warnings.some((warning) => warning.code === 'MOPS_UNIT_UNEXPECTED'))
})

test('自算比率與官方印的 % 差 > 0.05pp 要警告（分母理解錯的 witness）', async (t) => {
  const podcastRoot = tempRoot(t)
  const fetchImpl = makeFetch({
    mops: { '3026': mopsHtml({
      headers: ['115年第2季', '114年第2季', '115年01月01日至115年06月30日', '114年01月01日至114年06月30日'],
      rows: [
        { label: '營業收入合計', values: ['4,097,287', '100.00', '3,272,093', '100.00', '7,715,738', '100.00', '6,674,085', '100.00'] },
        // 官方印 40.00%，自算是 26.18% → 必須紅
        { label: '營業毛利（毛損）淨額', values: ['1,072,736', '40.00', '648,178', '19.81', '1,949,775', '25.27', '1,310,900', '19.64'] },
        { label: '營業利益（損失）', values: ['626,500', '15.29', '296,598', '9.06', '1,109,860', '14.38', '617,113', '9.25'] },
      ],
    }) },
  })
  const { manifest } = await collectCandidateFinancials({ ...BASE, podcastRoot, stockIds: ['3026'], fetchImpl })
  assert.ok(manifest.warnings.some((warning) => warning.code === 'MARGIN_PCT_DISAGREEMENT'))
})

test('候選清單由呼叫端注入；沒給或不合法就拒絕，不預設任何一集的候選', async (t) => {
  const podcastRoot = tempRoot(t)
  const fetchImpl = makeFetch()
  await assert.rejects(() => collectCandidateFinancials({ ...BASE, podcastRoot, fetchImpl }), /缺 stockIds/u)
  await assert.rejects(() => collectCandidateFinancials({ ...BASE, podcastRoot, stockIds: [], fetchImpl }), /缺 stockIds/u)
  await assert.rejects(
    () => collectCandidateFinancials({ ...BASE, podcastRoot, stockIds: ['3026', '3026'], fetchImpl }),
    /重複/u,
  )
  await assert.rejects(
    () => collectCandidateFinancials({ ...BASE, podcastRoot, stockIds: ['台積電'], fetchImpl }),
    /不合法代號/u,
  )
  await assert.rejects(
    () => collectCandidateFinancials({ ...BASE, podcastRoot, episodeArg: '52', stockIds: ['3026'], fetchImpl }),
    /--episode/u,
  )
  await assert.rejects(
    () => collectCandidateFinancials({ ...BASE, podcastRoot, asOfDate: '9/4', stockIds: ['3026'], fetchImpl }),
    /--as-of/u,
  )
  assert.equal(fetchImpl.calls.length, 0, '參數驗不過就不該先打官方站')
})

test('write=false 不落 manifest；write=true 才寫，且寫出來的內容可再讀回', async (t) => {
  const podcastRoot = tempRoot(t)
  const dry = await collectCandidateFinancials({ ...BASE, podcastRoot, stockIds: ['3026'], fetchImpl: makeFetch() })
  assert.equal(fs.existsSync(dry.manifestPath), false)
  assert.equal(dry.manifest.output, undefined)

  const written = await collectCandidateFinancials({
    ...BASE, podcastRoot, stockIds: ['3026'], fetchImpl: makeFetch(), write: true,
  })
  assert.equal(fs.existsSync(written.manifestPath), true)
  const reread = JSON.parse(fs.readFileSync(written.manifestPath, 'utf8'))
  assert.equal(reread.request_fingerprint, written.manifest.request_fingerprint)
  assert.equal(reread.candidates[0].quarterly_income_mops.single_quarter.current.revenue, 4097287)
})

// ── F2：write=false 真的不能碰磁碟（Round 反例：之前會 freeze 5 份 raw） ──────

test('write=false 不能 mkdir／write／rename／unlink，即使多檔要 freeze raw', async (t) => {
  const podcastRoot = tempRoot(t)
  const spies = { mkdir: 0, write: 0, rename: 0, unlink: 0 }
  const original = {
    mkdirSync: fs.mkdirSync, writeFileSync: fs.writeFileSync, renameSync: fs.renameSync, unlinkSync: fs.unlinkSync,
  }
  fs.mkdirSync = (...args) => { spies.mkdir += 1; return original.mkdirSync(...args) }
  fs.writeFileSync = (...args) => { spies.write += 1; return original.writeFileSync(...args) }
  fs.renameSync = (...args) => { spies.rename += 1; return original.renameSync(...args) }
  fs.unlinkSync = (...args) => { spies.unlink += 1; return original.unlinkSync(...args) }
  t.after(() => {
    fs.mkdirSync = original.mkdirSync
    fs.writeFileSync = original.writeFileSync
    fs.renameSync = original.renameSync
    fs.unlinkSync = original.unlinkSync
  })

  const { manifest } = await collectCandidateFinancials({
    ...BASE, podcastRoot, stockIds: ['3026', '6223'], fetchImpl: makeFetch(), write: false,
  })
  // receipt 的 sha／bytes／path 還是要算出來，只是不落地——dry run 不等於資訊不完整。
  assert.equal(manifest.source_receipts.length, 6)
  for (const receipt of manifest.source_receipts) {
    assert.match(receipt.sha256, /^[0-9a-f]{64}$/u)
    assert.ok(receipt.bytes > 0)
  }
  assert.equal(spies.mkdir, 0, 'write=false 不准 mkdir')
  assert.equal(spies.write, 0, 'write=false 不准寫檔')
  assert.equal(spies.rename, 0, 'write=false 不准 rename')
  assert.equal(spies.unlink, 0, 'write=false 不准 unlink')
  assert.equal(fs.existsSync(path.join(podcastRoot, 'data/raw')), false, 'write=false 連 data/raw 目錄都不該生出來')
})

// ── F3：MOPS 同季／期間邊界要精確比對，逐值驗 Revenue/GrossProfit/OperatingIncome ──

test('MOPS 表頭把去年欄印成別的季別（114Q2→114Q1）：不得當同季 YoY', async (t) => {
  const podcastRoot = tempRoot(t)
  const corrupted = mopsHtml({
    headers: ['115年第2季', '114年第1季', '115年01月01日至115年06月30日', '114年01月01日至114年06月30日'],
    rows: [
      { label: '營業收入合計', values: ['4,097,287', '100.00', '3,272,093', '100.00', '7,715,738', '100.00', '6,674,085', '100.00'] },
      { label: '營業毛利（毛損）淨額', values: ['1,072,736', '26.18', '648,178', '19.81', '1,949,775', '25.27', '1,310,900', '19.64'] },
      { label: '營業利益（損失）', values: ['626,500', '15.29', '296,598', '9.06', '1,109,860', '14.38', '617,113', '9.25'] },
    ],
  })
  const { manifest } = await collectCandidateFinancials({
    ...BASE, podcastRoot, stockIds: ['3026'], fetchImpl: makeFetch({ mops: { '3026': corrupted } }),
  })
  const single = manifest.candidates[0].quarterly_income_mops.single_quarter
  assert.equal(single.comparable, false, '季別對不上不能算 comparable')
  // 選欄階段（foldMopsColumns）已經把季別對不上的欄擋掉，prior_year 直接是
  // null，所以這裡看到的是 MISSING_SIDE；SEASON_MISMATCH 是 compareSamePeriodBasis
  // 自己的第二道防線，下面直接餵季別不同的物件單獨驗證那一支。
  assert.match(single.reason, /MISSING_SIDE/u)
  assert.equal(single.prior_year, null, '季別對不上的欄不該被選成去年同期')
  assert.equal(single.yoy, null)
  assert.equal(manifest.candidates[0].complete, false)
  assert.ok(manifest.candidates[0].gaps.some((gap) => gap.field === 'mops_single_quarter_yoy'))

  // compareSamePeriodBasis 本身也要獨立擋（不是只靠 foldMopsColumns 事先篩掉）。
  const mismatchedSeason = compareSamePeriodBasis(
    { period_basis: 'single_quarter', season: '2', revenue: 1, gross_margin_pct: 1, operating_margin_pct: 1 },
    { period_basis: 'single_quarter', season: '1', revenue: 1, gross_margin_pct: 1, operating_margin_pct: 1 },
  )
  assert.equal(mismatchedSeason.comparable, false)
  assert.match(mismatchedSeason.reason, /SEASON_MISMATCH/u)

  const mismatchedBoundary = compareSamePeriodBasis(
    { period_basis: 'cumulative_ytd', period_end_month: 6, period_end_day: 30, revenue: 1 },
    { period_basis: 'cumulative_ytd', period_end_month: 3, period_end_day: 31, revenue: 1 },
  )
  assert.equal(mismatchedBoundary.comparable, false)
  assert.match(mismatchedBoundary.reason, /PERIOD_BOUNDARY_MISMATCH/u)
})

test('MOPS 去年同季 revenue 是空字串：保留原欄，但同比不得宣稱可比較', async (t) => {
  const podcastRoot = tempRoot(t)
  const html = mopsHtml({
    headers: ['115年第2季', '114年第2季', '115年01月01日至115年06月30日', '114年01月01日至114年06月30日'],
    rows: [
      { label: '營業收入合計', values: ['4,097,287', '100.00', '', '', '7,715,738', '100.00', '6,674,085', '100.00'] },
      { label: '營業毛利（毛損）淨額', values: ['1,072,736', '26.18', '648,178', '19.81', '1,949,775', '25.27', '1,310,900', '19.64'] },
      { label: '營業利益（損失）', values: ['626,500', '15.29', '296,598', '9.06', '1,109,860', '14.38', '617,113', '9.25'] },
    ],
  })
  const { manifest } = await collectCandidateFinancials({
    ...BASE, podcastRoot, stockIds: ['3026'], fetchImpl: makeFetch({ mops: { '3026': html } }),
  })
  const candidate = manifest.candidates[0]
  const block = candidate.quarterly_income_mops.single_quarter
  assert.equal(block.comparable, false)
  assert.equal(block.prior_year.revenue, null)
  assert.equal(block.yoy, null, '缺分母保留原始欄，禁止產生假同比')
  assert.ok(candidate.gaps.some((gap) => gap.field === 'mops_single_quarter_revenue' && gap.reason === 'PRIOR_MISSING'))
  assert.equal(candidate.complete, false, '缺值不能被 comparable=true 蓋過去，complete 要如實反映')
})

test('空 cache receipts 不得零請求重用', async (t) => {
  const podcastRoot = tempRoot(t)
  const first = await collectCandidateFinancials({ ...BASE, podcastRoot, stockIds: ['3026'], fetchImpl: makeFetch(), write: true })
  first.manifest.source_receipts = []
  fs.writeFileSync(first.manifestPath, JSON.stringify(first.manifest))
  const fetchImpl = makeFetch()
  const next = await collectCandidateFinancials({ ...BASE, podcastRoot, stockIds: ['3026'], fetchImpl, write: true })
  assert.equal(next.manifest.cache.hit, false)
  assert.equal(fetchImpl.calls.length, 4)
})

test('日期範圍表頭 Q2 對 Q3 不得用 null season 判同季', () => {
  const html = MOPS_3026.replace('115年第2季</th>', '115年04月01日至115年06月30日</th>')
    .replace('114年第2季</th>', '114年07月01日至114年09月30日</th>')
  const block = foldMopsColumns(parseMopsIncomeStatement(html, { stockId: '3026' }), { rocYear: '115' }).single_quarter
  assert.equal(block.comparable, false)
  assert.equal(block.yoy, null)
})

test('MOPS真頁面前置會計項目說明不可遮掉表內單位', () => {
  const parsed = parseMopsIncomeStatement('<p>註:各會計項目金額之百分比</p>' + MOPS_3026, { stockId: '3026' })
  assert.equal(parsed.unit_declared, '新台幣仟元')
})

test('去年營收零分母／月營收空欄都不得標完整', async (t) => {
  const podcastRoot = tempRoot(t)
  const html = MOPS_3026.replace('3,272,093', '0')
  const monthly = { ...TWSE_MONTHLY[0], '營業收入-當月營收': '', '營業收入-去年當月營收': '' }
  const { manifest } = await collectCandidateFinancials({ ...BASE, podcastRoot, stockIds: ['3026'],
    fetchImpl: makeFetch({ twseMonthly: [monthly], mops: { '3026': html } }) })
  const company = manifest.candidates[0]
  assert.equal(company.complete, false)
  assert.equal(company.quarterly_income_mops.single_quarter.comparable, false)
  assert.ok(company.gaps.some((gap) => gap.field === 'monthly_revenue'))
})

test('MOPS 完全沒印單位宣告：unit=UNKNOWN 要警告且留 gap，不能悄悄放行', async (t) => {
  const podcastRoot = tempRoot(t)
  const html = mopsHtml({
    unit: '',
    headers: ['115年第2季', '114年第2季', '115年01月01日至115年06月30日', '114年01月01日至114年06月30日'],
    rows: [
      { label: '營業收入合計', values: ['4,097,287', '100.00', '3,272,093', '100.00', '7,715,738', '100.00', '6,674,085', '100.00'] },
      { label: '營業毛利（毛損）淨額', values: ['1,072,736', '26.18', '648,178', '19.81', '1,949,775', '25.27', '1,310,900', '19.64'] },
      { label: '營業利益（損失）', values: ['626,500', '15.29', '296,598', '9.06', '1,109,860', '14.38', '617,113', '9.25'] },
    ],
  })
  const { manifest } = await collectCandidateFinancials({
    ...BASE, podcastRoot, stockIds: ['3026'], fetchImpl: makeFetch({ mops: { '3026': html } }),
  })
  const candidate = manifest.candidates[0]
  assert.equal(candidate.quarterly_income_mops.unit, 'UNKNOWN')
  assert.ok(manifest.warnings.some((warning) => warning.code === 'MOPS_UNIT_UNEXPECTED'))
  assert.ok(candidate.gaps.some((gap) => gap.field === 'mops_unit' && gap.reason === 'UNIT_UNKNOWN'))
  assert.equal(candidate.complete, false)
})

// ── F1：selectionContext 綁進 fingerprint、refresh 旗標、provenance 圍籬 ──────

function writeJsonFixture(root, relative, value) {
  const full = path.join(root, relative)
  fs.mkdirSync(path.dirname(full), { recursive: true })
  const bytes = Buffer.from(JSON.stringify(value))
  fs.writeFileSync(full, bytes)
  return { path: relative, sha256: crypto.createHash('sha256').update(bytes).digest('hex'), bytes: bytes.length }
}

test('selectionContext 的來源 SHA 進 fingerprint：postclose delta 換了內容就必須重抓', async (t) => {
  const podcastRoot = tempRoot(t)
  const ref1 = writeJsonFixture(podcastRoot, 'ep52/editorial-intake.postclose-delta.json', { v: 1 })
  const selectionContext = () => ({ coverage: '候選池', membership: { 3026: ['x'] }, source_refs: [ref1] })

  const first = makeFetch()
  const initial = await collectCandidateFinancials({
    ...BASE, podcastRoot, stockIds: ['3026'], fetchImpl: first, write: true, selectionContext: selectionContext(),
  })
  assert.equal(initial.manifest.cache.hit, false)
  assert.equal(first.calls.length, 5, '4 支開放 API + 3026 一份 MOPS')
  assert.deepEqual(initial.manifest.selection_context.source_refs, [ref1])

  // 同一份 selectionContext 重跑 → cache 命中，不再打任何來源。
  const second = makeFetch()
  const reused = await collectCandidateFinancials({
    ...BASE, podcastRoot, stockIds: ['3026'], fetchImpl: second, write: true,
    fetchedAt: '2026-09-07T16:30:00+08:00', selectionContext: selectionContext(),
  })
  assert.equal(second.calls.length, 0)
  assert.equal(reused.manifest.cache.hit, true)

  // postclose delta 內容變了（root 偵測到收盤後事件）→ SHA 變 → 就算 episode／
  // as-of／stockIds 全部沒變，同一天也重抓 OpenAPI，MOPS 另驗原件與最新季別。
  const ref2 = writeJsonFixture(podcastRoot, 'ep52/editorial-intake.postclose-delta.json', { v: 2 })
  const third = makeFetch()
  const afterDelta = await collectCandidateFinancials({
    ...BASE, podcastRoot, stockIds: ['3026'], fetchImpl: third, write: true,
    fetchedAt: '2026-09-07T16:30:00+08:00',
    selectionContext: { coverage: '候選池', membership: { 3026: ['x'] }, source_refs: [ref2] },
  })
  assert.equal(third.calls.length, 4, 'postclose delta 換了 SHA 必須重抓四份 OpenAPI')
  assert.equal(afterDelta.manifest.cache.hit, false)
})

test('refresh=true 強制略過 cache，即使指紋與 raw 都沒變', async (t) => {
  const podcastRoot = tempRoot(t)
  const first = makeFetch()
  await collectCandidateFinancials({ ...BASE, podcastRoot, stockIds: ['3026'], fetchImpl: first, write: true })
  const second = makeFetch()
  const forced = await collectCandidateFinancials({
    ...BASE, podcastRoot, stockIds: ['3026'], fetchImpl: second, write: true, refresh: true,
  })
  assert.equal(second.calls.length, 5, 'refresh=true 必須略過 cache')
  assert.equal(forced.manifest.cache.hit, false)
})

test('selectionContext.source_refs 是空陣列要拒絕，不能讓 cache 永遠驗不出變化', async (t) => {
  const podcastRoot = tempRoot(t)
  await assert.rejects(
    () => collectCandidateFinancials({
      ...BASE, podcastRoot, stockIds: ['3026'], fetchImpl: makeFetch(),
      selectionContext: { coverage: '候選池', membership: {}, source_refs: [] },
    }),
    /source_refs/u,
  )
})

test('selectionContext.source_refs 宣稱的 sha 與實體不符要拒絕，不接受宣稱', async (t) => {
  const podcastRoot = tempRoot(t)
  const relative = 'ep52/editorial-intake.postclose-delta.json'
  writeJsonFixture(podcastRoot, relative, { v: 1 })
  await assert.rejects(
    () => collectCandidateFinancials({
      ...BASE, podcastRoot, stockIds: ['3026'], fetchImpl: makeFetch(),
      selectionContext: { coverage: '候選池', membership: {}, source_refs: [{ path: relative, sha256: 'f'.repeat(64), bytes: 999 }] },
    }),
    /sha／bytes 與實體不符/u,
  )
})

test('selectionContext.source_refs 指向 symlink 要拒絕', async (t) => {
  const podcastRoot = tempRoot(t)
  const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'candidate-financials-outside-'))
  t.after(() => fs.rmSync(outside, { recursive: true, force: true }))
  const secretPath = path.join(outside, 'secret.json')
  const bytes = Buffer.from(JSON.stringify({ v: 1 }))
  fs.writeFileSync(secretPath, bytes)
  const linkRelative = 'ep52/link.json'
  const linkFull = path.join(podcastRoot, linkRelative)
  fs.mkdirSync(path.dirname(linkFull), { recursive: true })
  fs.symlinkSync(secretPath, linkFull)
  await assert.rejects(
    () => collectCandidateFinancials({
      ...BASE, podcastRoot, stockIds: ['3026'], fetchImpl: makeFetch(),
      selectionContext: {
        coverage: '候選池', membership: {},
        source_refs: [{ path: linkRelative, sha256: crypto.createHash('sha256').update(bytes).digest('hex'), bytes: bytes.length }],
      },
    }),
    /sha／bytes 與實體不符/u,
  )
})

test('CLI 不再接受 --fetched-at，避免 live 執行任意回填抓取時刻', () => {
  assert.throws(
    () => parseArgs(['--episode', 'ep52', '--as-of', '2026-09-04', '--stocks', '3026', '--fetched-at', '2020-01-01']),
    CollectorError,
  )
  const parsed = parseArgs(['--episode', 'ep52', '--as-of', '2026-09-04', '--stocks', '3026', '--refresh'])
  assert.equal(parsed.refresh, true)
  assert.equal(parsed.fetchedAt, undefined)
})

// JP-75 全合成，時鐘只在注入的 sleep 前進。四份 OpenAPI 每集重新取期別。
const fakeIds = ['000001', '000002', '000003', '000004', '000005']
function fakeStatement(season = 2) {
  return mopsHtml({
    company: '虛構測試廠',
    headers: [115, 114].map(y => `${y}年第${season}季`).concat(
      [115, 114].map(y => `${y}年01月01日至${y}年0${season * 3}月30日`)),
    rows: ['營業收入合計', '營業毛利（毛損）淨額', '營業利益（損失）'].map((label, i) => ({
      label, values: [1, 1, 2, 2].flatMap(k => [k * [100, 50, 20][i], [100, 50, 20][i]]),
    })),
  }).replace('民國115年第2季', `民國115年第${season}季`)
}

function simulatedBatch(podcastRoot, reply, { season = 2, deadlineMs = 200_000, gross, ...options } = {}) {
  const calls = []
  let now = 0
  const ids = options.stockIds ?? fakeIds
  const stock = code => ({ code, name: '虛構測試廠', revenue: '200', priorYear: '100', cumulative: '400' })
  const datasets = new Map([
    [SOURCES.monthly_revenue_twse.url, ids.map(code => monthlyRow(stock(code)))],
    [SOURCES.monthly_revenue_tpex.url, [monthlyRow(stock('000099'))]],
    [SOURCES.quarterly_income_twse.url, ids.map(code => ({ ...quarterlyRowTwse({ ...stock(code), gross }), 季別: String(season) }))],
    [SOURCES.quarterly_income_tpex.url, [quarterlyRowTpex(stock('000099'))]],
  ])
  const fetchImpl = async (url, init) => {
    if (datasets.has(url)) return jsonResponse(datasets.get(url))
    assert.equal(url, SOURCES.mops_income_statement.url)
    assert.equal(init.redirect, 'manual')
    const id = new URLSearchParams(init.body).get('co_id')
    const value = reply?.(now, id, calls.length) ?? fakeStatement(season)
    const status = typeof value === 'number' ? value : 200
    calls.push([now, id, status])
    return new Response(status === 200 ? value : '', { status })
  }
  const run = () => collectCandidateFinancials({
    ...BASE, podcastRoot, stockIds: fakeIds, write: true, fetchImpl, politeDelayMs: undefined,
    mopsFetchOptions: { ...FAST_MOPS, deadlineMs, now: () => now, sleep: async ms => { now += ms } },
    ...options,
  })
  return { calls, run, elapsed: () => now }
}

for (const status of [307, 429]) {
  test(`JP-75 ${status} 暫時限流後恢復，下一檔仍降速`, async t => {
    const batch = simulatedBatch(tempRoot(t), (ms, id) => id !== fakeIds[0] && ms < 25000 ? status : undefined)
    t.after(() => console.log('timeline ms/id/http', JSON.stringify(batch.calls)))
    const { manifest } = await batch.run()
    assert.ok(manifest.candidates.every(c => c.complete))
    assert.deepEqual(batch.calls.map(c => c[0]), [0, 2000, 12000, 42000, 50000, 58000, 66000])
  })
}

test('JP-75 持續 307 截止前停止，含未及抓的缺件，不寫成成功', async t => {
  const root = tempRoot(t)
  const batch = simulatedBatch(root, () => 307, { deadlineMs: 22000 })
  t.after(() => console.log('deadline 22000', JSON.stringify(batch.calls), 'elapsed', batch.elapsed()))
  await assert.rejects(batch.run(), error => {
    console.log(error.message)
    assert.match(error.message, /MOPS_SYSTEMIC_UNAVAILABLE exhausted=3 planned=5 threshold=3/)
    assert.ok(error.message.endsWith('stock_ids=' + fakeIds.join(',')))
    return true
  })
  assert.equal(batch.calls.length, 2)
  assert.ok(batch.elapsed() < 22000)
  assert.equal(fs.existsSync(path.join(root, manifestRelativePath(BASE.episodeArg))), false)
})

test('JP-75 同季跨集、換季、raw 漂移與舊集種子', async t => {
  const root = tempRoot(t)
  const one = { stockIds: fakeIds.slice(0, 1) }
  const first = simulatedBatch(root, null, one)
  const receipt = (await first.run()).manifest.source_receipts.at(-1)
  const next = simulatedBatch(root, null, { ...one, episodeArg: 'ep53', fetchedAt: '2026-09-10T10:00:00+08:00' })
  const hit = (await next.run()).manifest.source_receipts.at(-1)
  console.log('same quarter POST', first.calls.length, next.calls.length, 'hit', hit.cache_hit, hit.fetched_at, hit.sha256)
  assert.equal(next.calls.length, 0)
  assert.equal(hit.cache_hit, true)
  assert.equal(hit.fetched_at, receipt.fetched_at)
  assert.equal(hit.sha256, receipt.sha256)
  assert.equal(hit.response_sha256, crypto.createHash('sha256').update(fakeStatement()).digest('hex'))
  const changed = simulatedBatch(root, null, { ...one, episodeArg: 'ep54', season: 3 })
  await changed.run()
  console.log('new quarter POST', changed.calls.length)
  assert.equal(changed.calls.length, 1)
  fs.rmSync(path.join(root, 'data/mops-income-cache'), { recursive: true })
  const oldPath = path.join(root, manifestRelativePath('ep52'))
  const legacy = JSON.parse(fs.readFileSync(oldPath))
  delete legacy.source_receipts.at(-1).response_sha256
  delete legacy.source_receipts.at(-1).cache_hit
  fs.writeFileSync(oldPath, JSON.stringify(legacy))
  const seed = simulatedBatch(root, null, { ...one, episodeArg: 'ep55', seedEpisode: 'ep52' })
  assert.equal((await seed.run()).manifest.source_receipts.at(-1).cache_hit, true)
  assert.equal(seed.calls.length, 0)
  fs.appendFileSync(path.join(root, receipt.path), ' ')
  const broken = simulatedBatch(root, null, { ...one, episodeArg: 'ep56' })
  await broken.run()
  assert.equal(broken.calls.length, 1)
})

test('JP-75 失敗、空表、錯欄、錯季不寫共用快取', async t => {
  for (const value of [307, 503, '<table></table>', fakeStatement().replace('營業收入合計', '未知'), fakeStatement(3)]) {
    const root = tempRoot(t)
    const one = { stockIds: fakeIds.slice(0, 1) }
    await simulatedBatch(root, () => value, one).run()
    assert.equal(fs.existsSync(path.join(root, 'data/mops-income-cache')), false)
    const retry = simulatedBatch(root, null, { ...one, episodeArg: 'ep53' })
    await retry.run()
    assert.equal(retry.calls.length, 1)
    assert.ok(fs.existsSync(path.join(root, 'data/mops-income-cache')))
  }
})

test('JP-75 演練連續兩次 307 就停，下輪只抓上輪缺的', async t => {
  const root = tempRoot(t)
  const batch = simulatedBatch(root, (_, id) => id === fakeIds[0] ? undefined : 307, { stopOnRepeated307: true })
  await assert.rejects(batch.run(), /MOPS_SYSTEMIC_UNAVAILABLE/)
  assert.deepEqual(batch.calls.map(row => row[2]), [200, 307, 307])
  const retry = simulatedBatch(root)
  await retry.run()
  assert.deepEqual(retry.calls.map(row => row[1]), fakeIds.slice(1))
})

test('JP-75 演練只剩一檔也要停，不把第二次 307 當成可交付', async t => {
  const root = tempRoot(t)
  const batch = simulatedBatch(root, () => 307, { stockIds: [fakeIds[0]], stopOnRepeated307: true })
  await assert.rejects(batch.run(), /MOPS_REPEATED_307/)
  assert.equal(batch.calls.length, 2)
  assert.equal(fs.existsSync(path.join(root, manifestRelativePath(BASE.episodeArg))), false)
})

test('JP-75 先讀所有命中，熔斷清單不含排在後面的快取檔', async t => {
  const root = tempRoot(t)
  await simulatedBatch(root, null, { stockIds: fakeIds.slice(3) }).run()
  const batch = simulatedBatch(root, () => 307, { episodeArg: 'ep53', deadlineMs: 22000 })
  await assert.rejects(batch.run(), /threshold=3 stock_ids=000001,000002,000003$/)
  const closure = simulatedBatch(root, () => 307, { episodeArg: 'ep53', deadlineMs: 22000, allowSystemicGap: true })
  const { manifest } = await closure.run()
  assert.equal(manifest.candidates.filter(c => c.complete).length, 2)
  assert.equal(manifest.mops_transport_summary.stopped, 'MOPS_DEADLINE')
  assert.equal(manifest.candidates[1].gaps[0].attempts, 0)
  assert.equal(manifest.candidates[1].gaps[0].status, null)
})

test('JP-75 年報與缺同期仍可重用原件，缺單季和 YoY 不補值', async t => {
  for (const [season, html] of [
    [4, mopsHtml({ company: '虛構年報廠', headers: ['115年度', '114年度'],
      rows: ['營業收入合計', '營業毛利（毛損）淨額', '營業利益（損失）'].map((label, i) => ({
        label, values: [[200, 100, 40][i], 0, 10, 0],
      })) }).replace('民國115年第2季', '民國115年度')],
    [2, fakeStatement().replaceAll('114年', '112年')],
  ]) {
    const root = tempRoot(t)
    const options = { stockIds: [fakeIds[0]], season }
    const first = await simulatedBatch(root, () => html, options).run()
    const next = simulatedBatch(root, null, { ...options, episodeArg: 'ep53' })
    const { manifest } = await next.run()
    assert.equal(next.calls.length, 0)
    assert.deepEqual(manifest.candidates, first.manifest.candidates)
    assert.equal(manifest.candidates[0].complete, false)
    if (season === 4) assert.equal(manifest.candidates[0].quarterly_income_mops.single_quarter, null)
  }
})

test('JP-75 既有 manifest 只重抓壞掉的一檔，毛利改報也失效', async t => {
  const root = tempRoot(t)
  const options = { stockIds: fakeIds.slice(0, 2) }
  const { manifest } = await simulatedBatch(root, null, options).run()
  fs.appendFileSync(path.join(root, manifest.source_receipts.at(-1).path), ' ')
  const retry = simulatedBatch(root, null, options)
  await retry.run()
  assert.deepEqual(retry.calls.map(row => row[1]), [fakeIds[1]])
  const amended = simulatedBatch(root, null, { ...options, episodeArg: 'ep53', gross: '101' })
  await amended.run()
  assert.equal(amended.calls.length, 2)
})

test('JP-75 冷啟動 286 檔，純截止未抓的跨輪接續，低於門檻仍補齊', async t => {
  const root = tempRoot(t)
  const stockIds = Array.from({ length: 286 }, (_, i) => String(i + 1).padStart(6, '0'))
  const first = simulatedBatch(root, null, { stockIds, deadlineMs: 508000, resumeOnDeadline: true })
  await assert.rejects(first.run(), /MOPS_DEADLINE_PENDING/)
  assert.equal(fs.existsSync(path.join(root, manifestRelativePath(BASE.episodeArg))), false)
  const retry = simulatedBatch(root, null, { stockIds, deadlineMs: 508000, resumeOnDeadline: true })
  const { manifest } = await retry.run()
  console.log('cold 286 POST per round', first.calls.length, retry.calls.length, 'ms', first.elapsed(), retry.elapsed())
  assert.deepEqual([...first.calls, ...retry.calls].map(row => row[1]), stockIds)
  assert.equal(manifest.mops_transport_summary.threshold, 58)
  assert.ok(manifest.candidates.every(c => c.complete))
})

test('JP-75 JSON 已實際傳輸才可報耗盡，未起跑的截止不算', async () => {
  let now = 0
  const fetch = async () => { now = 1000; throw new TypeError('timeout') }
  const options = { now: () => now, deadlineMs: 999 }
  await assert.rejects(fetchJson(fetch, SOURCES.monthly_revenue_twse.url, options), /JSON transport exhausted: timeout/)
  await assert.rejects(fetchJson(fetch, SOURCES.monthly_revenue_twse.url, options), /CANDIDATE_FINANCIALS_DEADLINE/)
})

for (const [scenario, deadlineMs, expected] of [
  ['一檔傳輸耗盡後截止', 45000, [200, 307, 307, 307]],
  ['退避時間不足', 9000, [200, 307]],
  ['最後一檔退避時間不足', 9000, [200, 307]],
]) {
  test(`JP-75 休市非末輪${scenario}仍須接續`, async t => {
    const root = tempRoot(t)
    const stockIds = scenario.startsWith('最後') ? fakeIds.slice(0, 2) : fakeIds
    const options = { stockIds, allowSystemicGap: true, resumeOnDeadline: true }
    const batch = simulatedBatch(root, (_, id) => id === fakeIds[0] ? undefined : 307, { ...options, deadlineMs })
    await assert.rejects(batch.run(), /MOPS_DEADLINE_PENDING/)
    assert.deepEqual(batch.calls.map(row => row[2]), expected)
    assert.equal(fs.existsSync(path.join(root, manifestRelativePath(BASE.episodeArg))), false)
    const next = simulatedBatch(root, null, options)
    const { manifest } = await next.run()
    assert.deepEqual(next.calls.map(row => row[1]), stockIds.slice(1))
    assert.ok(manifest.candidates.every(c => c.complete))
  })
}

test('JP-75 休市非末輪確實耗盡三檔仍依原門檻交缺口', async t => {
  const batch = simulatedBatch(tempRoot(t), () => 307, { allowSystemicGap: true, resumeOnDeadline: true })
  const { manifest } = await batch.run()
  assert.equal(batch.calls.length, 9)
  assert.equal(manifest.mops_transport_summary.count, 3)
  assert.equal(manifest.candidates.filter(c => c.gaps.some(g => g.reason === 'MOPS_SYSTEMIC_UNAVAILABLE')).length, 2)
})

test('JP-75 JSON 被總預算截斷或無法起跑備援，不得冒充端點耗盡', async () => {
  const url = SOURCES.monthly_revenue_tpex.url
  const short = { deadlineMs: 10, now: () => 0, attempts: 1 }
  await assert.rejects(fetchJson(async () => new Promise(() => {}), url, short), /CANDIDATE_FINANCIALS_DEADLINE/)
  await assert.rejects(fetchJson(async () => { throw new TypeError('test') }, url,
    { ...short, relay: () => assert.fail('沒時間不應啟動備援') }), /CANDIDATE_FINANCIALS_DEADLINE/)
})

test('JP-75 第一季僅單季欄可重用，仍不補累計欄', async t => {
  const root = tempRoot(t)
  const options = { stockIds: fakeIds.slice(0, 1), season: 1 }
  const html = mopsHtml({ company: '虛構首季廠', headers: ['115年第1季', '114年第1季'],
    rows: ['營業收入合計', '營業毛利（毛損）淨額', '營業利益（損失）'].map((label, i) => ({
      label, values: [[200, 100, 40][i], 0, 10, 0],
    })) }).replace('民國115年第2季', '民國115年第1季')
  await simulatedBatch(root, () => html, options).run()
  const next = simulatedBatch(root, null, { ...options, episodeArg: 'ep53' })
  const { manifest } = await next.run()
  assert.equal(next.calls.length, 0)
  assert.equal(manifest.candidates[0].quarterly_income_mops.cumulative_ytd, null)
  assert.equal(manifest.candidates[0].complete, false)
})
