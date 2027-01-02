import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

import {
  actionsFromPinnedRaw,
  buildRevealScanContract,
  collectBenchmark,
  collectCorporateActions,
  parseTpexExDailyQActions,
  sealTradingCalendar,
} from './collect-reveal-scan.mjs'
import { rocPeriodToIso } from './collect-candidate-financials.mjs'
import { calculateReturn } from './collect-weekly-scorecard.mjs'
import { summarizeVerdictStrips } from './compute-verdicts.mjs'
import { hitRateExcludingTies, hitShareExcludingTies } from './lib/hit-rate.mjs'
import {
  adjustedTotalReturnPct,
  computeAdjustedTotalReturn,
  indexChangePct,
  loadOfficialCorporateActions,
} from './lib/market-fetch.mjs'
import { parseTpexExRights } from './lib/official-capital-events.mjs'
import { sha256 } from './lib/sha256.mjs'
import { rule } from './lib/shared-rules.mjs'
import {
  EXPERIMENT_ID,
  UNION_RETURN_SOURCE_VERSION,
  adjustedReturn,
  deriveUnionReturnSource,
  parseCorporateActionRequests,
  stableJson,
  summarizeArm,
} from './lib/strategy-evaluation.mjs'
import { collectCanonicalMarketRequests } from './lib/strategy-evaluation-loop.mjs'
import { computeQ1Kpi } from './lib/strategy-governance.mjs'
import { parseTwseDetailCorporateAction, TWSE_DETAIL_FIELDS } from './lib/strict-number.mjs'
import { summarizeShadowArms } from './q3-confirmation-shadow.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const SCANNER_PY = path.join(HERE, 'scan_biaotai.py')
const AMBUSH_PY = path.join(HERE, 'build-ambush-data.py')
const FIXED_NOW = new Date('2026-08-22T09:00:00+08:00')

const EXDAILYQ_FIELDS = [
  '除權息日期', '代號', '名稱', '除權息前收盤價', '除權息參考價', '權值', '息值', '權值+息值',
  '權/息', '漲停價', '跌停價', '開始交易基準價', '減除股利參考價', '現金股利', '每仟股無償配股',
  '現金增資股數', '現金增資認購價', '公開承銷股數', '員工認購股數', '原股東認購股數', '按持股比例仟股認購',
]

const TWT49U_BODY = {
  stat: 'OK',
  strDate: '20260814',
  endDate: '20260821',
  fields: ['資料日期', '股票代號', '除權息前收盤價', '除權息參考價', '權值+息值', '權/息', '詳細資料'],
  data: [['115年08月18日', '9999', '100.00', '90.00', '10.00', '權息', '9999,1150818']],
}

const TWT49U_DETAIL_BODY = {
  stat: 'ok',
  fields: ['股票代號', ...Object.values(TWSE_DETAIL_FIELDS)],
  data: [['9999', '1 元／股', '100 股', '50 股', '40 元／股']],
}

const TPEX_PREPOST = [
  { SecuritiesCompanyCode: '9998', ExRrightsExDividendDate: '1150814', CashDividend: '1', StockDividendRatio: '0', SubscriptionRatioToNewSharesIssued: '0', SubscriptionPricePerShare: '0' },
  { SecuritiesCompanyCode: '9998', ExRrightsExDividendDate: '1150821', CashDividend: '1', StockDividendRatio: '0', SubscriptionRatioToNewSharesIssued: '0', SubscriptionPricePerShare: '0' },
]

function runPythonJson(script, payload) {
  const res = spawnSync('python3', ['-B', '-c', script], {
    input: JSON.stringify(payload),
    encoding: 'utf8',
    env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' },
  })
  assert.equal(res.status, 0, `${res.stdout}\n${res.stderr}`)
  return JSON.parse(res.stdout)
}

function assertClose(actual, expected, msg, tol = 1e-9) {
  assert.ok(Math.abs(actual - expected) <= tol, `${msg}: actual=${actual} expected=${expected}`)
}

function makeTempDir(t, label) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `jp134-${label}-`))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  return dir
}

function writeRawJson(podcastRoot, obj) {
  const txt = stableJson(obj)
  const hash = sha256(txt)
  const dir = path.join(podcastRoot, 'data', 'raw')
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(path.join(dir, `${hash}.json`), txt)
  return { json: obj, raw_sha256: hash }
}

function make82Verdicts() {
  return Array.from({ length: 82 }, (_, idx) => {
    // 每個代號只能計分一次，用檢查器接受的英文字尾區分同一組假代號。
    const code = `${9999 - idx % 11}${'ABCDEFGH'[Math.floor(idx / 11)]}`
    const name = `假股${String(idx + 1).padStart(2, '0')}`
    const verdict = idx < 23 ? '中' : idx < 80 ? '失準' : '平手'
    return { code, name, verdict }
  })
}

// ── R01：含權息報酬四個使用端＋2000 組與舊公式 Object.is（含 Number.EPSILON） ──

function revealContract(start, end, event, benchmark = -1.4788) {
  const shaA = 'a'.repeat(64)
  const shaB = 'b'.repeat(64)
  const observations = ['2026-08-14', '2026-08-17', '2026-08-18', '2026-08-19', '2026-08-20', '2026-08-21'].map((date) => ({
    date, status: 'COMPLETE', twse_source_sha256: shaA, tpex_source_sha256: shaB,
  }))
  const calendar = sealTradingCalendar({
    contract_version: rule('versions.market_calendar_contract'),
    source_policy: 'fixture',
    fetch_policy: 'force_refresh',
    observations,
  })
  const marketDays = Object.fromEntries(observations.map((o) => [o.date, {
    status: 'COMPLETE',
    twse: { raw_sha256: shaA, url: `https://www.twse.com.tw/rwd/zh/afterTrading/MI_INDEX?date=${o.date.replaceAll('-', '')}&type=ALLBUT0999&response=json`, quotes: { '9999': { close: o.date === '2026-08-14' ? start : end } } },
    tpex: { raw_sha256: shaB, url: `https://www.tpex.org.tw/www/zh-tw/afterTrading/dailyQuotes?date=${o.date.replaceAll('-', '/')}&response=json`, quotes: {} },
  }]))
  return buildRevealScanContract({
    episodeArg: 'ep86',
    lock: {
      episode: 'EP86',
      scoring_population: { codes: ['9999'] },
      evaluation_window: { start: '2026-08-17', end: '2026-08-21' },
      price_window: { start_rule: 'previous_trading_session(evaluation_window.start)', start_expected: '2026-08-14', end: '2026-08-21' },
    },
    sourceCalls: [{ code: '9999', name: '假股甲', scored: true }],
    calendar,
    marketDays,
    benchmark: {
      name: '發行量加權股價報酬指數', start_date: '2026-08-14', end_date: '2026-08-21',
      start_value: 20000, end_value: 20000 + 200 * benchmark, return_pct: benchmark,
      source_urls: ['https://www.twse.com.tw/rwd/zh/afterTrading/MI_INDEX?date=20260814&type=IND&response=json', 'https://www.twse.com.tw/rwd/zh/afterTrading/MI_INDEX?date=20260821&type=IND&response=json'],
      raw_sha256: [shaA, shaA],
    },
    corporateActions: event ? [{ code: '9999', source_evidence_id: 'twse_corporate_actions', ...event }] : [],
    corporateActionSources: [{ source_id: 'twse_corporate_actions', dataset: 'TWSE TWT49U/TWT49UDetail', url: 'https://www.twse.com.tw/rwd/zh/exRight/TWT49U?startDate=20260814&endDate=20260821&response=json', raw_sha256: shaA }],
    exclusionChecks: {
      twse_reduction_resume_rows: 0, twse_par_value_resume_rows: 0, tpex_target_suspension_rows: 0,
      sources: [
        { dataset: 'TWSE TWTAUU', url: 'https://www.twse.com.tw/exchangeReport/TWTAUU?startDate=20250821&endDate=20260821&response=json', raw_sha256: shaA },
        { dataset: 'TWSE TWTB8U', url: 'https://www.twse.com.tw/exchangeReport/TWTB8U?startDate=20250821&endDate=20260821&response=json', raw_sha256: shaA },
        { dataset: 'TPEx sprcHis', url: 'https://www.tpex.org.tw/www/zh-tw/bulletin/sprcHis?cate=&date=2026&response=json', raw_sha256: shaA },
      ],
    },
  })
}

const rights = {
  date: '2026-08-18', cash_dividend: 1, stock_dividend_ratio: 0.005,
  subscription_ratio: 0.13, subscription_price: 15,
}
const dividend = {
  date: '2026-08-18', cash_dividend: 1.5, stock_dividend_ratio: 0.015,
  subscription_ratio: 0, subscription_price: 0,
}
for (const [start, close, event, benchmark, published, excess, verdict] of /** @type {const} */ ([
  [12.80, 12.70, null, -2.7813, -0.7813, 2, '平手'],
  [32, 30.45, null, -2.8437, -4.8438, -2.0001, '中'],
  [20, 17.05, dividend, -1.4788, -5.9713, -4.4925, '中'],
  [20, 18.55, rights, -1.4788, 0.5213, 2.0001, '失準'],
  [20, 18.05, rights, -1.4788, -2.3162, -0.8374, '平手'],
  [19.90, 19.50, null, 0, -2.0101, -2.0101, '中'],
])) {
  test(`R01 收盤 ${close} 公布與重算一致，第二象限為${verdict}`, async () => {
    const { evaluateFridayPublishedVerdict } = await import('./lib/friday-published-ledger.mjs')
    const [row] = revealContract(start, close, event, benchmark).rows
    assert.equal(row.published_return_pct, published)
    assert.equal(row.excess_pp_vs_taiex_total_return, excess)
    assert.equal(evaluateFridayPublishedVerdict({
      episodeNumber: 86, quadrant: 2, excessPp: row.excess_pp_vs_taiex_total_return,
    }), verdict)
  })
}

test('R01 全使用端：100→105 配股 1%＋10% 為 16.655（顯示 16.66），現增 9.25，2000 組隨機 Object.is 一致', () => {
  const edgeSc = [
    { date: '2026-08-17', cash_dividend_per_share: 0, stock_dividend_ratio: 0.01, type: 'stock_dividend' },
    { date: '2026-08-19', cash_dividend_per_share: 0, stock_dividend_ratio: 0.10, type: 'stock_dividend' },
  ]
  const edgeEvents = edgeSc.map((e) => ({
    date: e.date,
    cash_dividend: 0,
    stock_dividend_ratio: e.stock_dividend_ratio,
    subscription_ratio: 0,
    subscription_price: 0,
  }))
  const subEvents = [{ date: '2026-08-18', cash_dividend: 2, stock_dividend_ratio: 0.1, subscription_ratio: 0.05, subscription_price: 40 }]

  // 1) lib/market-fetch.mjs
  assertClose(adjustedTotalReturnPct(100, 105, edgeEvents), 16.655, 'market-fetch edge')
  assertClose(adjustedTotalReturnPct(100, 95, subEvents), 9.25, 'market-fetch subscription')
  // 2) collect-weekly-scorecard.mjs
  assert.equal(calculateReturn(100, 105, edgeSc).display_return_pct, 16.66)
  // 3) lib/strategy-evaluation.mjs
  assert.equal(adjustedReturn(100, 105, edgeEvents), 16.655)
  assert.equal(adjustedReturn(100, 95, subEvents), 9.25)
  // 4) collect-reveal-scan.mjs（使用共用 sealTradingCalendar 與 shared-rules）
  const contract = revealContract(100, 95, subEvents[0])
  assert.equal(contract.rows[0].published_return_pct, 9.25)

  // Deterministic LCG PRNG: 2000 組與舊公式（含 Number.EPSILON）Object.is 相等
  let seed = 0x1340beef
  const rand = () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return seed / 0x100000000
  }
  const legacyMarketFetch = (p0, p1, events) => {
    let shares = 1
    let cashflow = 0
    for (const ev of [...events].sort((a, b) => a.date.localeCompare(b.date))) {
      const held = shares
      cashflow += held * ev.cash_dividend
      cashflow -= held * ev.subscription_ratio * ev.subscription_price
      shares = held * (1 + ev.stock_dividend_ratio + ev.subscription_ratio)
    }
    return ((p1 * shares + cashflow) / p0 - 1) * 100
  }
  const legacyScorecard = (p0, p1, events) => {
    let shares = 1
    let cash = 0
    for (const ev of [...events].sort((a, b) => a.date.localeCompare(b.date))) {
      cash += shares * ev.cash_dividend_per_share
      shares *= 1 + ev.stock_dividend_ratio
    }
    const value = ((p1 * shares + cash) / p0 - 1) * 100
    return Math.round((value + Number.EPSILON) * 1e6) / 1e6
  }
  for (let i = 0; i < 2000; i += 1) {
    const p0 = 10 + Math.floor(rand() * 50000) / 100
    const p1 = 10 + Math.floor(rand() * 50000) / 100
    const count = 1 + Math.floor(rand() * 4)
    /** @type {any[]} */
    const events = []
    /** @type {any[]} */
    const scEvents = []
    for (let j = 0; j < count; j += 1) {
      const day = String(10 + j).padStart(2, '0')
      const cash = Math.floor(rand() * 1000) / 100
      const stock = Math.floor(rand() * 250) / 1000
      const subRatio = rand() < 0.4 ? Math.floor(rand() * 200) / 1000 : 0
      const subPrice = subRatio > 0 ? 5 + Math.floor(rand() * 20000) / 100 : 0
      events.push({ date: `2026-08-${day}`, cash_dividend: cash, stock_dividend_ratio: stock, subscription_ratio: subRatio, subscription_price: subPrice })
      scEvents.push({ date: `2026-08-${day}`, cash_dividend_per_share: cash, stock_dividend_ratio: stock, type: 'stock_dividend' })
    }
    assert.equal(Object.is(computeAdjustedTotalReturn(p0, p1, events).returnPct, legacyMarketFetch(p0, p1, events)), true, `market-fetch i=${i}`)
    assert.equal(Object.is(calculateReturn(p0, p1, scEvents).published_return_pct, legacyScorecard(p0, p1, scEvents)), true, `scorecard i=${i}`)
  }
})

// ── R02：命中率正本與所有不需要 parse5 的使用端 ──

test('R02 正本與使用端：23 中 57 失準 2 平手 → 28.8%（舊先除後乘為 28.7%），比例 1/3 逐位元一致', (t) => {
  // 1) lib/hit-rate.mjs（含 1..79 全枚舉）
  assert.equal(hitRateExcludingTies({ hit: 23, miss: 57 }), 28.75)
  assert.equal(hitRateExcludingTies({ hit: 23, miss: 57 })?.toFixed(1), '28.8')
  assert.equal(Object.is(hitShareExcludingTies({ hit: 1, miss: 2 }), 1 / 3), true)
  assert.equal(hitShareExcludingTies({ hit: 0, miss: 0 }), null)
  for (let total = 1; total <= 79; total += 1) {
    for (let hit = 0; hit <= total; hit += 1) {
      const actual = Number(hitRateExcludingTies({ hit, miss: total - hit })?.toFixed(1))
      assert.equal(actual, Number(((hit / total) * 100).toFixed(1)), `hit=${hit} total=${total}`)
    }
  }

  const rows82 = make82Verdicts()

  // 2) compute-verdicts.mjs（同時驗有效尺 hit_rate_pct 與原尺 baseline_hit_rate_pct）
  const cvBoth = summarizeVerdictStrips(rows82.map((r) => ({ verdict: r.verdict, baseline_verdict: r.verdict })))
  assert.equal(cvBoth.hit_rate_pct, 28.8)
  assert.equal(cvBoth.baseline_hit_rate_pct, 28.8)
  const cvShifted = summarizeVerdictStrips(rows82.map((r, i) => ({
    verdict: i === 23 ? '中' : r.verdict,
    baseline_verdict: r.verdict,
  })))
  assert.equal(cvShifted.baseline_hit_rate_pct, 28.8)
  assert.equal(cvShifted.hit_rate_pct, 30)

  // 3) calls-stats.mjs（2 檔最小隔離目錄，注入 --as-of）
  const csRoot = makeTempDir(t, 'calls-stats')
  fs.mkdirSync(path.join(csRoot, 'podcast/tools/lib'), { recursive: true })
  fs.mkdirSync(path.join(csRoot, 'podcast/ep99'), { recursive: true })
  fs.copyFileSync(path.join(HERE, 'calls-stats.mjs'), path.join(csRoot, 'podcast/tools/calls-stats.mjs'))
  fs.copyFileSync(path.join(HERE, 'lib/hit-rate.mjs'), path.join(csRoot, 'podcast/tools/lib/hit-rate.mjs'))
  fs.writeFileSync(path.join(csRoot, 'podcast/ep99/scoring-population.json'), JSON.stringify({
    episode: 'EP99', call_episode: 'EP97', reveal_date: '2026-08-21',
    items: rows82.map((r) => ({ stock: `${r.name} ${r.code}`, verdict: r.verdict, excess_pp: 0, case_status: 'closed' })),
  }))
  const cs = spawnSync(process.execPath, [path.join(csRoot, 'podcast/tools/calls-stats.mjs'), '--md', '--as-of', '2026-08-21'], { encoding: 'utf8' })
  assert.equal(cs.status, 0, cs.stderr)
  assert.match(cs.stdout, /\| \*\*累計\*\* \| \*\*82\*\* \| 0 \| 23 \| 57 \| 2 \| \*\*28\.8%\*\* \|/)

  // 4) lib/strategy-governance.mjs
  const kpi = computeQ1Kpi({
    publishedCalls: { calls: rows82.map((r, i) => ({ call_id: `c${i}`, code: r.code, name: r.name, quadrant: 1, scored: true })) },
    verdicts: { results: rows82.map((r, i) => ({ call_id: `c${i}`, code: r.code, name: r.name, quadrant: 1, baseline_verdict: r.verdict, excess_pp: 0 })) },
  })
  assert.equal(kpi.legacy_ex_tie_hit_rate_pct, 28.75)

  // 5) lib/strategy-evaluation.mjs summarizeArm
  const arm = summarizeArm([
    { baseline_verdict: '大中', excess_pp: 5 },
    { baseline_verdict: '失準', excess_pp: -4 },
    { baseline_verdict: '失準', excess_pp: -3 },
    { baseline_verdict: '平手', excess_pp: 0.2 },
  ])
  assert.equal(Object.is(arm.hit_share, 1 / 3), true)
  assert.equal(summarizeArm([{ baseline_verdict: '平手', excess_pp: 0 }]).hit_share, null)

  // 6) q3-confirmation-shadow.mjs summarizeShadowArms
  const shadowResults = [
    { verdict: '中', utility: 1, miss_magnitude_pp: 0, condition_failed: false },
    { verdict: '失準', utility: -1, miss_magnitude_pp: 3, condition_failed: false },
    { verdict: '失準', utility: -1, miss_magnitude_pp: 4, condition_failed: false },
    { verdict: '平手', utility: 0, miss_magnitude_pp: 0, condition_failed: false },
  ]
  const mkArm = (results) => ({ results, utility: results.reduce((s, r) => s + r.utility, 0) })
  const shadowArms = summarizeShadowArms([{ arms: { live: mkArm(shadowResults), A: mkArm(shadowResults), B: mkArm(shadowResults), C: mkArm(shadowResults) } }])
  assert.equal(Object.is(shadowArms.live.hit_rate_excluding_ties, 1 / 3), true)
  const tieResults = [{ verdict: '平手', utility: 0, miss_magnitude_pp: 0, condition_failed: false }]
  const tieArms = summarizeShadowArms([{ arms: { live: mkArm(tieResults), A: mkArm(tieResults), B: mkArm(tieResults), C: mkArm(tieResults) } }])
  assert.equal(tieArms.live.hit_rate_excluding_ties, null)
})

// ── R02／R10（依賴 parse5，不准跳過；缺套件直接失敗） ──

test('R02／R10（parse5）：friday-published-ledger 28.8%，owner-ruled-card 28.8% 且基準 3→4 保留完整精度', async () => {
  const { buildFridayPublishedScoring } = await import('./lib/friday-published-ledger.mjs')
  const { ownerRecordedResult } = await import('./lib/owner-ruled-card.mjs')
  const rows82 = make82Verdicts()

  const scoring = buildFridayPublishedScoring({
    episode: 'EP88',
    callEpisode: 'EP86',
    revealDate: '2026-08-21',
    items: rows82.map((r) => ({ verdict: r.verdict })),
    priceWindow: { start: '2026-08-14', end: '2026-08-21' },
    benchmarkReturnPct: 1,
  })
  assert.equal(scoring.hit_rate_pct, 28.8)

  const snapshot = {
    verdict_source: 'recorded',
    episode: 'EP86',
    reveal_episode: 'EP88',
    issued_at: '2026-08-14',
    card_source: 'ep86/card.html',
    recording_close_window: { start: '2026-08-14', end: '2026-08-21' },
    calls: rows82.map((r, i) => ({ code: r.code, name: r.name, call_id: `c${i}`, quadrant: 1, market: 'twse' })),
  }
  const quoteFor = (ymd, indexValue) => ({
    market: 'twse',
    url: `https://www.twse.com.tw/rwd/zh/afterTrading/MI_INDEX?date=${ymd}&type=ALLBUT0999&response=json`,
    payload: {
      stat: 'OK',
      date: ymd,
      tables: [
        { fields: ['證券代號', '收盤價'], data: rows82.map((r) => [r.code, '100']) },
        { fields: ['指數', '收盤指數'], data: [['發行量加權股價指數', String(indexValue)]] },
      ],
    },
  })
  const recorded = {
    recording: { sha256: 'a'.repeat(64) },
    reveal_card: { sha256: 'b'.repeat(64) },
    section: 'S1',
    items: rows82.map((r) => ({ code: r.code, verdict: r.verdict })),
  }
  const result = ownerRecordedResult(snapshot, { quotes: [quoteFor('20260814', 3), quoteFor('20260821', 4)] }, recorded, 'confirmed')
  assert.equal(result.hit_rate_pct, 28.8)
  assert.equal(Number(result.benchmark_return_pct.toFixed(6)), 33.333333)
  assert.notEqual(result.benchmark_return_pct, 33.333333)
  assertClose(result.benchmark_return_pct, ((4 / 3) - 1) * 100, 'owner-ruled-card full precision')
})

// ── R03：Python 精確張數（上市／上櫃法人＋日均成交張數） ──

test('R03 Python：parse_twse_flows／parse_tpex_flows／_compute_avg_daily_volume_lots 保留小數張數', () => {
  const py = runPythonJson([
    'import importlib.util, json',
    `spec = importlib.util.spec_from_file_location("scan_biaotai", ${JSON.stringify(SCANNER_PY)})`,
    'mod = importlib.util.module_from_spec(spec)',
    'spec.loader.exec_module(mod)',
    'twse = mod.parse_twse_flows({"fields": ["代號","名稱","f2","f3","外陸資買賣超股數(不含外資自營商)","f5","f6","f7","f8","f9","投信買賣超股數"], "data": [["9999","假股甲","0","0","1400","0","0","0","0","0","500"]]})',
    'tpex = mod.parse_tpex_flows({"tables": [{"title": "三大法人買賣明細資訊", "fields": ["代號","名稱","f2","f3","外資及陸資(不含外資自營商)-買賣超股數","f5","f6","f7","f8","f9","f10","f11","f12","投信-買賣超股數"], "data": [["9998","假股乙","0","0","2400","0","0","0","0","0","0","0","0","500"]]}]})',
    'avg = mod._compute_avg_daily_volume_lots([("2026-08-20", {"shares": 1400}), ("2026-08-21", {"shares": 2400})], 2)',
    'print(json.dumps({"twse_f": twse["9999"]["foreign_lots"], "twse_t": twse["9999"]["trust_lots"], "tpex_f": tpex["9998"]["foreign_lots"], "tpex_t": tpex["9998"]["trust_lots"], "avg": avg}))',
  ].join('\n'), {})
  assert.equal(py.twse_f, 1.4)
  assert.equal(py.twse_t, 0.5)
  assert.equal(py.tpex_f, 2.4)
  assert.equal(py.tpex_t, 0.5)
  assert.equal(py.avg, 1.9)
})

// ── R06：跨語言年月對照 ──

test('R06 民國／西元年月轉西元：JS rocPeriodToIso 與 Python build-ambush-data.py parse_roc_ym 一致', () => {
  const validInputs = ['11508', '115/8', '9901', '202601', '2026-01', ' 115 07 ']
  const pyResults = runPythonJson([
    'import importlib.util, json, sys',
    `spec = importlib.util.spec_from_file_location("ambush", ${JSON.stringify(AMBUSH_PY)})`,
    'mod = importlib.util.module_from_spec(spec)',
    'spec.loader.exec_module(mod)',
    'out = []',
    'for raw in json.load(sys.stdin):',
    '    res = mod.parse_roc_ym(raw)',
    '    out.append(f"{res[0]:04d}-{res[1]:02d}" if res is not None else None)',
    'print(json.dumps(out))',
  ].join('\n'), validInputs)
  for (let i = 0; i < validInputs.length; i += 1) {
    assert.equal(rocPeriodToIso(validInputs[i]), pyResults[i], `input=${JSON.stringify(validInputs[i])}`)
  }
  for (const invalid of ['11513', '202600', '202613', '115', '']) {
    assert.equal(rocPeriodToIso(invalid), null, `invalid=${JSON.stringify(invalid)}`)
  }
})

// ── R07／R08／R09：所有 JS 使用端＋Python 對照（注入假時鐘 FIXED_NOW） ──

test('R07／R08／R09：配股／現增換算全部 7 個 JS 路徑與 Python 一致', async (t) => {
  // 1) TWSE TWT49UDetail JS vs Python
  const detailCases = [
    { name: '有效明細', ok: true, map: { [TWSE_DETAIL_FIELDS.cash]: '2.50 元／股', [TWSE_DETAIL_FIELDS.stockPerThousand]: '100 股', [TWSE_DETAIL_FIELDS.subscriptionPerThousand]: '50 股', [TWSE_DETAIL_FIELDS.subscriptionPrice]: '40 元／股' } },
    { name: '缺配股欄', ok: false, map: { [TWSE_DETAIL_FIELDS.cash]: '1.00 元／股', [TWSE_DETAIL_FIELDS.subscriptionPerThousand]: '0 股', [TWSE_DETAIL_FIELDS.subscriptionPrice]: '0 元／股' } },
    { name: '負配股', ok: false, map: { [TWSE_DETAIL_FIELDS.cash]: '1.00 元／股', [TWSE_DETAIL_FIELDS.stockPerThousand]: '-10 股', [TWSE_DETAIL_FIELDS.subscriptionPerThousand]: '0 股', [TWSE_DETAIL_FIELDS.subscriptionPrice]: '0 元／股' } },
    { name: '認購價為 0', ok: false, map: { [TWSE_DETAIL_FIELDS.cash]: '0 元／股', [TWSE_DETAIL_FIELDS.stockPerThousand]: '0 股', [TWSE_DETAIL_FIELDS.subscriptionPerThousand]: '50 股', [TWSE_DETAIL_FIELDS.subscriptionPrice]: '0 元／股' } },
  ]
  const pyDetail = runPythonJson([
    'import importlib.util, json, sys',
    `spec = importlib.util.spec_from_file_location("scan_biaotai", ${JSON.stringify(SCANNER_PY)})`,
    'mod = importlib.util.module_from_spec(spec)',
    'spec.loader.exec_module(mod)',
    'out = []',
    'for m in json.load(sys.stdin):',
    '    parsed, errs = mod._parse_twse_detail_map(m, table="TWSE TWT49UDetail")',
    '    out.append({"ok": False} if errs else {"ok": True, "values": dict(zip(["cash_dividend","stock_dividend_ratio","subscription_ratio","subscription_price"], parsed))})',
    'print(json.dumps(out))',
  ].join('\n'), detailCases.map((c) => c.map))
  for (let i = 0; i < detailCases.length; i += 1) {
    const tc = detailCases[i]
    let jsOk = true
    /** @type {any} */
    let jsVal = null
    try { jsVal = parseTwseDetailCorporateAction(tc.map) } catch { jsOk = false }
    assert.equal(jsOk, tc.ok, `${tc.name} JS ok`)
    assert.equal(pyDetail[i].ok, tc.ok, `${tc.name} Python ok`)
    if (tc.ok) assert.deepEqual(jsVal, pyDetail[i].values, tc.name)
  }

  // 2) R09 TPEx exDailyQ JS vs Python ＋ official-capital-events
  const makeExBody = (overrides = {}) => ({
    stat: 'ok',
    date: '20260801~20260831',
    tables: [{
      title: '', totalCount: 1, fields: EXDAILYQ_FIELDS,
      data: [[
        '115/08/18', '9998', '假股乙', '100', '90', '5', '1.5', '6.5', '權息', '105', '85', '90', '90',
        overrides.cash ?? '1.5', overrides.perKStock ?? '100', overrides.subShares ?? '20000000',
        overrides.subPrice ?? '65', '2000000', '2000000', overrides.origShares ?? '16000000', overrides.perKSub ?? '120',
      ]],
    }],
  })
  const exCases = [
    { name: '現金＋配股＋現增', ok: true, body: makeExBody() },
    { name: '純配股', ok: true, body: makeExBody({ cash: '0', perKStock: '150', subShares: '0', subPrice: '0', origShares: '0', perKSub: '0' }) },
    { name: '原股東認購股數 0', ok: false, body: makeExBody({ origShares: '0' }) },
    { name: '認購價 0', ok: false, body: makeExBody({ subPrice: '0' }) },
  ]
  const pyEx = runPythonJson([
    'import datetime, importlib.util, json, sys',
    `spec = importlib.util.spec_from_file_location("scan_biaotai", ${JSON.stringify(SCANNER_PY)})`,
    'mod = importlib.util.module_from_spec(spec)',
    'spec.loader.exec_module(mod)',
    'out = []',
    'for item in json.load(sys.stdin):',
    '    try:',
    '        ev, _ = mod.parse_tpex_exdailyq_actions(item, datetime.date(2026, 8, 1), datetime.date(2026, 8, 31))',
    '        out.append({"ok": True, "events": ev})',
    '    except Exception:',
    '        out.append({"ok": False})',
    'print(json.dumps(out))',
  ].join('\n'), exCases.map((c) => c.body))
  for (let i = 0; i < exCases.length; i += 1) {
    const tc = exCases[i]
    let jsOk = true
    /** @type {any[]} */
    let jsEvents = []
    try { jsEvents = parseTpexExDailyQActions(tc.body, { start: '2026-08-01', end: '2026-08-31' }, new Set(['9998'])) } catch { jsOk = false }
    assert.equal(jsOk, tc.ok, `${tc.name} JS ok`)
    assert.equal(pyEx[i].ok, tc.ok, `${tc.name} Python ok`)
    if (tc.ok) {
      const je = jsEvents[0]
      const pe = pyEx[i].events['9998'][0]
      assertClose(je.cash_dividend, pe.cash_dividend, `${tc.name} cash`)
      assertClose(je.stock_dividend_ratio, pe.stock_dividend_ratio, `${tc.name} stock`)
      assertClose(je.subscription_ratio, pe.subscription_ratio, `${tc.name} sub_ratio`)
      assertClose(je.subscription_price, pe.subscription_price, `${tc.name} sub_price`)
    }
  }
  assert.equal(parseTpexExRights(exCases[0].body)[0].stock_ratio_official, 0.1)

  // 3–6) 上市即時收集、原件重播、策略評估、族群榜（全注入 fetcher 與 FIXED_NOW）
  const tempPodcast = makeTempDir(t, 'r07-r08')
  const twtRaw = writeRawJson(tempPodcast, TWT49U_BODY)
  const detRaw = writeRawJson(tempPodcast, TWT49U_DETAIL_BODY)
  const preRaw = writeRawJson(tempPodcast, TPEX_PREPOST)
  const fetcher = async (url) => {
    if (url.includes('TWT49UDetail')) return detRaw
    if (url.includes('TWT49U')) return twtRaw
    if (url.includes('tpex_exright_prepost')) return preRaw
    throw new Error(`unexpected url: ${url}`)
  }
  const live = await collectCorporateActions({ priceWindow: { start: '2026-08-14', end: '2026-08-21' }, codes: ['9999'], fetcher, now: FIXED_NOW })
  assert.equal(live.actions[0].stock_dividend_ratio, 0.1)
  assert.equal(live.actions[0].subscription_ratio, 0.05)

  const replay = actionsFromPinnedRaw({
    rows: [{
      market: '上市',
      source_trace: [
        { source_id: 'twse_corporate_actions', dataset: 'TWSE TWT49U/TWT49UDetail', url: 'https://www.twse.com.tw/rwd/zh/exRight/TWT49U?startDate=20260814&endDate=20260821&response=json', raw_sha256: twtRaw.raw_sha256 },
        { source_id: 'twse_corporate_action_detail_9999_20260818', dataset: 'TWSE TWT49UDetail', url: 'https://www.twse.com.tw/rwd/zh/exRight/TWT49UDetail?STK_NO=9999&T1=1150818&response=json', raw_sha256: detRaw.raw_sha256 },
      ],
    }],
  }, ['9999'], { start: '2026-08-14', end: '2026-08-21' }, tempPodcast)
  assert.equal(replay[0].stock_dividend_ratio, 0.1)
  assert.equal(replay[0].subscription_ratio, 0.05)

  const seEv = parseCorporateActionRequests([
    { request: { dataset: 'TWSE_TWT49U_DETAIL', stock_id: '9999', event_date: '2026-08-18' }, pinned: { value: TWT49U_DETAIL_BODY }, request_sha256: 'c'.repeat(64) },
    { request: { dataset: 'TWSE_TWT49U', date: '2026-08-21' }, pinned: { value: TWT49U_BODY }, request_sha256: 'd'.repeat(64) },
  ], '2026-08-14', '2026-08-21', { targetCodes: ['9999'] })[0]
  assert.equal(seEv.stock_dividend_ratio, 0.1)
  assert.equal(seEv.subscription_ratio, 0.05)

  const sector = await loadOfficialCorporateActions('2026-08-14', '2026-08-21', { now: FIXED_NOW, fetcher, podcastDir: tempPodcast })
  const sectorEv = sector.events.twse.get('9999')[0]
  assert.equal(sectorEv.stock_dividend_ratio, 0.1)
  assert.equal(sectorEv.subscription_ratio, 0.05)
})

// ── R10：大盤漲跌幅（使用現有 collectCanonicalMarketRequests／stableJson／sha256） ──

test('R10 大盤漲跌幅：3→4 保留完整精度，scan_biaotai／collectBenchmark／strategy-evaluation 一致', async (t) => {
  const cases = [
    { name: '3→4', ok: true, start: 3, end: 4 },
    { name: '1000→970', ok: true, start: 1000, end: 970 },
    { name: '起點 0', ok: false, start: 0, end: 100 },
    { name: '終點負數', ok: false, start: 100, end: -5 },
    { name: 'null', ok: false, start: null, end: 100 },
  ]
  const py = runPythonJson([
    'import datetime, importlib.util, json, sys',
    `spec = importlib.util.spec_from_file_location("scan_biaotai", ${JSON.stringify(SCANNER_PY)})`,
    'mod = importlib.util.module_from_spec(spec)',
    'spec.loader.exec_module(mod)',
    'items = []',
    'for c in json.load(sys.stdin):',
    '    try: items.append({"ok": True, "value": mod.index_change_pct(c["start"], c["end"])})',
    '    except Exception: items.append({"ok": False})',
    'class FakeFetcher:',
    '    def json(self, source, url, cache_name):',
    '        if source == "TWSE FMTQIK":',
    '            return {"date": "20260821", "data": [["115/08/14","1","1","1","3","0"],["115/08/21","1","1","1","4","0"]]}',
    '        return {"date": "20260821", "tables": [{"title": "日成交量值指數", "data": [["115/08/14","1","1","1","3","0"],["115/08/21","1","1","1","4","0"]]}]}',
    'b = mod.fetch_benchmarks(FakeFetcher(), datetime.date(2026, 8, 14), datetime.date(2026, 8, 21))',
    'print(json.dumps({"cases": items, "twse": b["上市"]["return_pct"], "tpex": b["上櫃"]["return_pct"]}))',
  ].join('\n'), cases.map((c) => ({ start: c.start, end: c.end })))

  for (let i = 0; i < cases.length; i += 1) {
    const tc = cases[i]
    let jsOk = true
    /** @type {number | null} */
    let jsVal = null
    try { jsVal = indexChangePct(tc.start, tc.end) } catch { jsOk = false }
    assert.equal(jsOk, tc.ok, `${tc.name} JS ok`)
    assert.equal(py.cases[i].ok, tc.ok, `${tc.name} Python ok`)
    if (tc.ok) assertClose(jsVal, py.cases[i].value, tc.name)
  }
  const exactThird = ((4 / 3) - 1) * 100
  assertClose(indexChangePct(3, 4), exactThird, 'indexChangePct 3→4')
  assert.notEqual(indexChangePct(3, 4), 33.333333)
  assertClose(py.twse, exactThird, 'scan_biaotai twse benchmark 3→4')
  assertClose(py.tpex, exactThird, 'scan_biaotai tpex benchmark 3→4')

  const makeInd = (ymd, val) => ({
    json: { stat: 'OK', date: ymd, tables: [{ title: '報酬指數(臺灣證券交易所)', fields: ['報酬指數', '收盤指數'], data: [['發行量加權股價報酬指數', String(val)]] }] },
    raw_sha256: 'a'.repeat(64),
  })
  const bench = await collectBenchmark(
    { start: '2026-08-14', end: '2026-08-21' },
    async (url) => url.includes('20260814') ? makeInd('20260814', 3) : makeInd('20260821', 4),
  )
  assert.equal(bench.return_pct, 33.333333)

  const tempPodcast = makeTempDir(t, 'r10')
  const evalRoot = path.join(tempPodcast, 'data', 'strategy-evaluation')
  const sourcesDir = path.join(evalRoot, 'sources')
  const collectorsDir = path.join(evalRoot, 'collectors')
  fs.mkdirSync(sourcesDir, { recursive: true })
  fs.mkdirSync(collectorsDir, { recursive: true })
  const collectorBytes = '// fixture collector\n'
  const collectorSha = sha256(collectorBytes)
  fs.writeFileSync(path.join(collectorsDir, `${collectorSha}.mjs`), collectorBytes)
  const sourcePath = path.join(sourcesDir, 'fixture.json')
  const adapted = {
    experimentId: EXPERIMENT_ID,
    selectionWeekEnd: '2026-08-14',
    benchmark: '發行量加權股價報酬指數',
    evaluationWindow: { start: '2026-08-17', end: '2026-08-21' },
    rosters: {
      a2_live: { actual_selected_stock_ids: ['9999'] },
      a1_shadow: { actual_selected_stock_ids: ['9999'] },
    },
  }
  const collected = await collectCanonicalMarketRequests({
    podcastDir: tempPodcast,
    sourcePath,
    adapted,
    fetcher: async (url) => {
      if (url.includes('MI_INDEX')) {
        const ymd = url.match(/date=(\d{8})/)[1]
        const isStart = ymd === '20260814'
        return writeRawJson(tempPodcast, {
          stat: 'OK', date: ymd,
          tables: [
            { title: '每日收盤行情(全部(不含權證、牛熊證、可展延牛熊證))', fields: ['證券代號', '收盤價'], data: [['9999', isStart ? '100' : '102']] },
            { title: '報酬指數(臺灣證券交易所)', fields: ['報酬指數', '收盤指數'], data: [['發行量加權股價報酬指數', isStart ? '3' : '4']] },
          ],
        })
      }
      if (url.includes('dailyQuotes')) {
        const m = url.match(/date=(\d{4})%2F(\d{2})%2F(\d{2})/)
        return writeRawJson(tempPodcast, { stat: 'ok', date: `${m[1]}${m[2]}${m[3]}`, tables: [{ title: '上櫃股票行情', fields: ['代號', '收盤'], data: [] }] })
      }
      if (url.includes('TWT49U')) return writeRawJson(tempPodcast, { fields: ['資料日期', '股票代號', '權值+息值', '權/息'], data: [] })
      if (url.includes('tpex_exright_prepost')) return writeRawJson(tempPodcast, TPEX_PREPOST)
      throw new Error(`unexpected url: ${url}`)
    },
  })
  assert.deepEqual(collected.failed_requests, [])
  const seDerived = deriveUnionReturnSource({
    contract_version: UNION_RETURN_SOURCE_VERSION,
    experiment_id: EXPERIMENT_ID,
    selection_week_end: adapted.selectionWeekEnd,
    benchmark: adapted.benchmark,
    evaluation_window: adapted.evaluationWindow,
    status: 'COMPLETE',
    collector: { path: `../collectors/${collectorSha}.mjs`, sha256: collectorSha },
    requests: collected.requests,
    failed_requests: [],
    trading_day_coverage: {},
    corporate_actions: [],
    failure_receipt: null,
    results: [],
  }, adapted, sourcePath, { validateDeclared: false })
  assert.equal(seDerived.results[0].benchmark_total_return_pct, 33.333333)
  assert.equal(seDerived.results[0].stock_total_return_pct, 2)
})

// 只在測試載入的副本開放內部判定，不改正式模組的介面或運算。
async function loadForParity(relative, names) {
  const { registerHooks } = await import('node:module')
  const url = new URL(relative + '?parity', import.meta.url).href
  const hook = registerHooks({
    load(specifier, context, next) {
      const result = next(specifier, context)
      if (specifier !== url) return result
      return { ...result, source: `${result.source}\nexport { ${names.join(', ')} }\n` }
    },
  })
  try { return await import(url) } finally { hook.deregister() }
}

const holidays = [
  { Date: '1150101', Weekday: '四', Name: '元旦', Description: '休市' },
  { Date: '1150217', Weekday: '二', Name: '春節', Description: '放假' },
  { Date: '1150829', Weekday: '六', Name: '開始交易', Description: '測試週六例外開市' },
]
const newYear = [{ Date: '1160101', Weekday: '五', Name: '元旦', Description: '休市' }]

test('交易日：埋伏、研究與週三回顧對照颱風、春節、跨年和週末，只有研究採週六例外', async () => {
  const { tradingDay, expectedWindow } = await loadForParity('./lib/wednesday-market-projection.mjs', ['tradingDay', 'expectedWindow'])
  const { parseResearchMainlineTradingCalendar, isResearchMainlineTradingDay } = await import('./lib/research-mainline-strategy.mjs')
  const { lastTradingSessionOnOrBefore } = await import('./lib/market-closure.mjs')
  const cases = [
    { date: '2026-10-23', open: false }, { date: '2026-10-22', open: true },
    { date: '2026-02-17', open: false }, { date: '2026-12-31', open: true },
    { date: '2027-01-01', open: false }, { date: '2027-01-04', open: true },
    { date: '2026-08-22', open: false }, { date: '2026-08-23', open: false },
    { date: '2026-08-29', open: false, research: true },
  ]
  const schedules = { 2026: holidays, 2027: newYear }
  const py = runPythonJson(`
import json, sys, runpy
from datetime import date
ambush = runpy.run_path(${JSON.stringify(AMBUSH_PY)})
data = json.load(sys.stdin)
closed = {year: ambush['parse_twse_holidays'](json.dumps(rows).encode())[1]
          for year, rows in data['schedules'].items()}
print(json.dumps([ambush['is_trading_day'](date.fromisoformat(day), closed[day[:4]]) for day in data['days']]))
`, { schedules, days: cases.map(c => c.date) })
  for (const [i, c] of cases.entries()) {
    const calendar = parseResearchMainlineTradingCalendar(JSON.stringify(schedules[Number(c.date.slice(0, 4))]))
    assert.equal(py[i], c.open, '埋伏 ' + c.date)
    assert.equal(tradingDay(c.date), c.open, '週三 ' + c.date)
    assert.equal(isResearchMainlineTradingDay(calendar, c.date), c.research ?? c.open, '研究 ' + c.date)
  }
  assert.equal(lastTradingSessionOnOrBefore('2027-01-04'), '2027-01-04')
  assert.equal(expectedWindow('2027-01-04').baseline_date, '2026-12-31')
})

test('月線絕對乖離與第三象限：先看雙弱，再比距離，同分保留原順序', async () => {
  const { ma20DistancePct, rankPublicSeats } = await import('./lib/biaotai-seat-policy.mjs')
  const seat = (stock_id, end_close, ma20, adjusted_return_pct, excess_pct_points) => ({
    stock_id, price: { end_close, ma20 }, metrics: { adjusted_return_pct, excess_pct_points },
  })
  const rows = [
    seat('9990', 80, 80, 1, -1), seat('9991', 75, 80, -1, 1),
    seat('9992', 60, 80, -1, -1), seat('9999', 90, 80, 0, 0),
    seat('9993', 70, 80, -1, 0), seat('9994', 80, 80, 0, -1),
    seat('9995', null, 80, -1, -1), seat('9996', 80, 0, -1, -1),
  ]
  const py = runPythonJson(`
import json, math, runpy, sys
scan = runpy.run_path(${JSON.stringify(SCANNER_PY)})
rows = json.load(sys.stdin)
distances = [scan['ma20_distance_pct'](row) for row in rows]
print(json.dumps({'distances': [None if math.isinf(d) else d for d in distances],
                  'order': [r['stock_id'] for r in scan['rank_public_seats'](rows, 3)]}))
`, rows)
  const expected = [0, 6.25, 25, 12.5, 12.5, 0, Infinity, Infinity]
  const order = ['9994', '9999', '9993', '9992', '9995', '9996', '9990', '9991']
  assert.deepEqual(rows.map(ma20DistancePct), expected)
  assert.deepEqual(py.distances, expected.map(d => Number.isFinite(d) ? d : null))
  assert.deepEqual(rankPublicSeats(rows, 3).map(row => row.stock_id), order)
  assert.deepEqual(py.order, order)
})

test('埋伏漲跌分組：正負 3% 和零都安靜，缺值不分組，V4 先取六位', async () => {
  const strategy = await loadForParity('./lib/research-mainline-strategy.mjs', ['validateStockCall', 'validateV4StockCall', 'NOMINATION_BASIS'])
  const cases = [
    { close: 103, pct: 3, bucket: '安靜', lane: 'QUIET' },
    { close: 97, pct: -3, bucket: '安靜', lane: 'QUIET' },
    { close: 100, pct: 0, bucket: '安靜', lane: 'QUIET' },
    { close: 96, pct: -4, bucket: '反轉', lane: 'REVERSAL' },
    { close: 104, pct: 4, bucket: '動能', lane: 'MOMENTUM' },
    { close: 103.0000004, pct: 3.0000004, bucket: '動能', lane: 'MOMENTUM', v4: 'QUIET' },
    { close: 96.9999996, pct: -3.0000004, bucket: '反轉', lane: 'REVERSAL', v4: 'QUIET' },
    { close: null, pct: null, bucket: '沒有', lane: null },
  ]
  const buckets = runPythonJson(`
import json, runpy, sys
from decimal import Decimal
bucket = runpy.run_path(${JSON.stringify(AMBUSH_PY)})['weekly_price_change_and_bucket']
print(json.dumps([bucket(Decimal(100), None if c is None else Decimal(str(c)))[1] for c in json.load(sys.stdin)]))
`, cases.map(c => c.close))
  const stock = { stock_id: '9999', name: '假股甲', market: 'TWSE' }
  const options = {
    entryDate: '2026-08-24', exitDate: '2026-08-28', selectionDate: '2026-08-21',
    calendar: strategy.parseResearchMainlineTradingCalendar(JSON.stringify(holidays)),
    poolById: new Map([[stock.stock_id, { ...stock, deep_dived: true }]]),
  }
  for (const [i, c] of cases.entries()) {
    assert.equal(buckets[i], c.bucket, String(c.close))
    const common = {
      ...stock, kind: 'STOCK', editorial_label: 'AMBUSH', prior_week_return_pct: c.pct,
      next_week_catalyst: '2026-08-24(Mon) 公告', invalidation: '訂單取消',
    }
    const legacy = price_lane => strategy.validateStockCall({
      ...common, price_lane, supply_chain_role: '供應商', expectation_gap: '接單增加',
      nomination_provenance: { source: 'RESEARCH_MAINLINE', basis: strategy.NOMINATION_BASIS,
        chips_nomination_authority: false, legacy_strategy_nomination_authority: false },
      fundamental_comparison: { period: '2026-Q2', prior_period: '2025-Q2', revenue_yoy_pct: 1,
        gross_margin_change_pp: 2, operating_income_yoy_pct: 3, operating_margin_change_pp: 4, evidence: '季報' },
      peer_comparison: [{ stock_id: '9998', name: '假股乙', why_candidate_is_better: '毛利較高' }],
      cash_comparison: '比較現金', chip_risk: { role: 'risk_only', nomination_authority: false, verdict: 'PASS', evidence: '籌碼' },
      checkpoint: '查公告',
    }, '舊版', options)
    const current = price_lane => strategy.validateV4StockCall({
      ...common, price_lane, prior_close_date: '2026-08-14', prior_close: 100,
      current_close_date: '2026-08-21', current_close: c.close, selection_reason: '接單增加',
      current_period_metrics: '當期', prior_period_metrics: '去年', peer_comparison: '毛利較高',
      catalyst_date: options.entryDate, catalyst_source_url: 'https://example.invalid/event',
    }, 'V4', options)
    if (c.close === null) {
      assert.throws(() => legacy('QUIET'), /prior_week_return_pct 必須是有限數字/)
      assert.throws(() => current('QUIET'), /current_close 必須是有限數字/)
      continue
    }
    if (c.lane === 'MOMENTUM') assert.throws(() => legacy(c.lane), /已是 MOMENTUM/)
    else assert.equal(legacy(c.lane).price_lane, c.lane)
    const lane = c.v4 ?? c.lane
    if (lane === 'MOMENTUM') assert.throws(() => current(lane), /超過 3%/)
    else assert.equal(current(lane).price_lane, lane)
  }
})

test('法人週合計與股數轉張：埋伏合併外資自營取整張，掃描排除，飆前研究分列', () => {
  const result = runPythonJson(`
import ast, json, runpy, sys
from datetime import date
from pathlib import Path
tools = Path(${JSON.stringify(HERE)})
sys.path.insert(0, str(tools))
ambush = runpy.run_path(str(tools / 'build-ambush-data.py'))
scan = runpy.run_path(str(tools / 'scan_biaotai.py'))
chips = runpy.run_path(str(tools / 'analyze-pre-spike-chips.py'))

# 兩個週合計都寫在大流程裡。直接執行原始敘述，避開抓資料和寫檔。
def run_block(module, start, stop, **inputs):
    path = Path(module['__file__'])
    tree = ast.parse(path.read_text(encoding='utf-8'))
    def assigns(node, name):
        return isinstance(node, ast.Assign) and any(isinstance(t, ast.Name) and t.id == name for t in node.targets)
    for node in ast.walk(tree):
        body = getattr(node, 'body', None)
        if not isinstance(body, list) or not any(assigns(stmt, start) for stmt in body):
            continue
        begin = next(i for i, stmt in enumerate(body) if assigns(stmt, start))
        end = next(i for i, stmt in enumerate(body) if i > begin and assigns(stmt, stop))
        scope = {**module, **inputs}
        exec(compile(ast.Module(body=body[begin:end], type_ignores=[]), str(path), 'exec'), scope)
        return scope
    raise AssertionError(start)

code = '9999'
days = [date(2026, 8, day) for day in range(17, 22)]
fields = ['代號', '名稱', 'f2', 'f3', '外陸資買賣超股數(不含外資自營商)', '外資自營商買賣超股數',
          '自營商買賣超股數', '三大法人買賣超股數', 'f8', 'f9', '投信買賣超股數']
twse, flows, records = {}, {}, []
for day, (foreign, own, trust, dealer) in zip(days, json.load(sys.stdin), strict=True):
    row = [code, '假股甲', 0, 0, foreign, own, dealer, foreign + own + trust + dealer, 0, 0, trust]
    raw = {'date': day.strftime('%Y%m%d'), 'fields': fields, 'data': [list(map(str, row))]}
    twse[day] = ambush['_parse_twse_t86'](json.dumps(raw).encode(), day.isoformat())
    flows[day] = {'上市': scan['parse_twse_flows'](raw)}
    for actor, net in [('Foreign_Investor', foreign), ('Foreign_Dealer_Self', own),
                       ('Investment_Trust', trust), ('Dealer_self', dealer), ('Dealer_Hedging', 0)]:
        records.append({'date': day.isoformat(), 'name': actor, 'buy': max(net, 0), 'sell': max(-net, 0)})

a = run_block(ambush, 'fl_complete', 'ind', mk='上市', twse_flow_complete=True, twse_ok_days=set(days),
              twse_fl=twse, c=code, week_days=days)
s = run_block(scan, 'daily_flows', 'price_window_verified', trading_days=days, market='上市', stock_id=code,
              flow_by_day=flows, price_history={day: {'上市': {}} for day in days})
api = {(dataset, code): {'payload': {'data': []}} for dataset in
       ['TaiwanStockMarginPurchaseShortSale', 'TaiwanStockShareholding', 'TaiwanStockHoldingSharesPer', 'TaiwanStockPriceAdj']}
api[('TaiwanStockInstitutionalInvestorsBuySell', code)] = {'payload': {'data': records}}
c = chips['derive_finmind'](api, {'stock_id': code, 'feature_window': {'start': days[0].isoformat(), 'end': days[-1].isoformat()},
                                 'source_dates': {'trading_days': [d.isoformat() for d in days]}})['institutional']
print(json.dumps({'ambush': a['fl_cols'][:4], 'scan': [s['foreign_lots'], s['trust_lots'], s['total_buy_lots']],
                  'chips': [c['foreign_investor_lots'], c['foreign_dealer_self_lots'], c['investment_trust_lots'], c['dealer_lots']]}))
`, [
    // 每日依序為外資、外資自營、投信、自營商。整週各為 500、1200、-500、300 股。
    [100, 200, -100, 100], [200, 400, -150, 100], [-100, 200, 50, 0],
    [100, 200, -100, -100], [200, 200, -200, 200],
  ])
  assert.deepEqual(result.ambush, [2, -1, 0, 2])
  assert.deepEqual(result.scan, [0.5, -0.5, 0])
  // 飆漲前籌碼研究按 FinMind 身分分列、留到一股，才能核對掃描的小數張；埋伏週表把外資自營併入外資、取整張。
  // 原因寫在這裡：那支研究程式的檢查碼被 2026-08-30 的研究結果綁住，不能加註解。
  assert.deepEqual(result.chips, [0.5, 1.2, -0.5, 0.3])
})

test('逐字稿閱讀版和 Notion 同步都接受 1999 個字元，第 2000 個字擋下', async () => {
  const { buildReadingProjection } = await import('./build-transcript-reading-projection.mjs')
  const { buildTranscriptBlocks } = await loadForParity('./sync-transcript-to-notion.mjs', ['buildTranscriptBlocks'])
  const line = '[00:00] ' + '字'.repeat(1990) + '🎙'
  const project = text => buildReadingProjection({ episode: 'ep99', source: '# EP99 逐字稿\n\n' + text + '\n' })
  const canonical = project(line)
  assert.equal(buildTranscriptBlocks(canonical).blocks.length, 2)
  assert.equal(buildTranscriptBlocks(canonical + '[00:01] 下一句\n').blocks.length, 3)
  assert.throws(() => project(line + '字'), /單行超過/)
  assert.throws(() => buildTranscriptBlocks(canonical.replace(line, line + '字')), /單行超過/)
})
