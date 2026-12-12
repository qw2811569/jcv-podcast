import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

import { collectResearchDocuments, classifyNonPdfMagic } from './collect-research-documents.mjs'
import { collectCandidateFinancials, indexOpenApiRows, SOURCES } from './collect-candidate-financials.mjs'
import { buildResearchMarketHistory, canonical, hash, parseResearchMarketDay } from './build-research-market-history.mjs'
import { prepareCoworkMaterials, resolveMaterialCandidates, resolveMaterialDocuments } from './prepare-cowork-materials.mjs'
import { executeCoworkHandoffPlan } from './run-cowork-handoff.mjs'
import { compileSharedResearch, todayTaipei } from './lib/shared-research.mjs'
import { authorContext } from './lib/podcast-author-context.mjs'

function makeTempRoot(t, prefix = 'jp37-p2-') {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), prefix))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  return root
}

function writeJson(root, relative, value) {
  const full = path.join(root, relative)
  fs.mkdirSync(path.dirname(full), { recursive: true })
  const raw = typeof value === 'string' ? value : JSON.stringify(value)
  fs.writeFileSync(full, raw)
  return { path: relative, sha256: crypto.createHash('sha256').update(raw).digest('hex'), bytes: Buffer.byteLength(raw) }
}

const VALID_MOPS_HTML = `
<html><body>
  <div>合併綜合損益表</div>
  <div>單位：新台幣仟元</div>
  <table>
    <tr><td>會計項目</td><td>115年第2季</td><td>114年第2季</td><td>115年01月01日至115年06月30日</td><td>114年01月01日至114年06月30日</td></tr>
    <tr><td>營業收入合計</td><td>1000</td><td>800</td><td>2000</td><td>1600</td></tr>
    <tr><td>營業毛利（毛損）淨額</td><td>300</td><td>200</td><td>600</td><td>400</td></tr>
    <tr><td>營業利益（損失）</td><td>150</td><td>100</td><td>300</td><td>200</td></tr>
  </table>
</body></html>
`

function makeTwseMonthlyRow(code, name = 'Fixture') {
  return {
    出表日期: '1150910',
    資料年月: '11508',
    公司代號: code,
    公司名稱: name,
    '營業收入-當月營收': '1000',
    '營業收入-上月營收': '950',
    '營業收入-去年當月營收': '900',
    '營業收入-去年同月增減(%)': '11.11',
    '累計營業收入-當月累計營收': '2000',
    '累計營業收入-去年累計營收': '1600',
    '累計營業收入-前期比較增減(%)': '25.00',
    備註: '',
  }
}

function makeTwseQuarterlyRow(code, name = 'Fixture') {
  return {
    出表日期: '1150901',
    年度: '115',
    季別: '2',
    公司代號: code,
    公司名稱: name,
    營業收入: '2000',
    營業成本: '1400',
    '營業毛利（毛損）淨額': '600',
    '營業利益（損失）': '300',
    '本期淨利（淨損）': '250',
    '基本每股盈餘（元）': '1.5',
  }
}

function makeOpenApiFetch({ mopsOverrides = {}, failDatasets = [] } = {}) {
  const twseMonthly = [makeTwseMonthlyRow('3026', '禾伸堂'), makeTwseMonthlyRow('6223', '旺矽')]
  const twseQuarterly = [makeTwseQuarterlyRow('3026', '禾伸堂'), makeTwseQuarterlyRow('6223', '旺矽')]
  const tpexMonthly = [{ ...makeTwseMonthlyRow('9999', '上櫃') }]
  const tpexQuarterly = [{ Date: '1150901', Year: '115', Season: '2', SecuritiesCompanyCode: '9999', CompanyName: '上櫃', OperatingIncome: '1000' }]
  const failSet = new Set(failDatasets)
  return async (url, options = {}) => {
    if (failSet.has(url)) return { ok: false, status: 503 }
    if (url === SOURCES.monthly_revenue_twse.url) return { ok: true, status: 200, text: async () => JSON.stringify(twseMonthly) }
    if (url === SOURCES.monthly_revenue_tpex.url) return { ok: true, status: 200, text: async () => JSON.stringify(tpexMonthly) }
    if (url === SOURCES.quarterly_income_twse.url) return { ok: true, status: 200, text: async () => JSON.stringify(twseQuarterly) }
    if (url === SOURCES.quarterly_income_tpex.url) return { ok: true, status: 200, text: async () => JSON.stringify(tpexQuarterly) }
    if (url === SOURCES.mops_income_statement.url) {
      const stockId = new URLSearchParams(options.body).get('co_id')
      if (Object.hasOwn(mopsOverrides, stockId)) return mopsOverrides[stockId]
      return { ok: true, status: 200, headers: new Headers(), text: async () => VALID_MOPS_HTML }
    }
    throw new Error(`unexpected URL: ${url}`)
  }
}

test('A-P2-02 & A-P2-03: 大小寫副檔名保留、壞 event 跳過、字串 zh 與空白陣列回退 en', (t) => {
  const root = makeTempRoot(t)
  writeJson(root, 'episode-registry.json', { episodes: { ep52: { air_date: '2026-09-04', slot_type: 'fri' } } })
  const raw = writeJson(root, 'ep52/editorial-intake-sources/preclose/mops.json', {
    events: [
      null,
      'bad-event',
      { stock_id: '5284', name: 'A', presentation_files_zh: '528420260903M001.pdf' },
      { stock_id: '2330', name: 'B', presentation_files_zh: ['   '], presentation_files_en: ['233020260903M001.PPT'] },
      { stock_id: '3026', name: 'C', presentation_files_zh: ['302620260903m001.pdf', '302620260903M002.PDF'] },
    ],
  })
  writeJson(root, 'ep52/editorial-intake.preclose.json', {
    source_receipts: [{ id: 'mops_conferences_1', ...raw }],
    candidate_union: [{ stock_id: '5284' }, { stock_id: '2330' }, { stock_id: '3026' }],
    tracking_universe: [],
  })
  const selection = resolveMaterialCandidates({ podcastRoot: root, episodeArg: 'ep52' })
  const { sources, gaps } = resolveMaterialDocuments({ podcastRoot: root, selection })
  assert.deepEqual(
    sources.map((s) => s.mops_filename),
    ['233020260903M001.PPT', '302620260903M002.PDF', '528420260903M001.pdf'],
  )
  assert.ok(gaps.some((g) => g.reason === 'INVALID_MOPS_EVENT'))
  assert.ok(gaps.some((g) => g.stock_id === '3026' && g.mops_filename === '302620260903m001.pdf' && /invalid_format/u.test(g.reason)))
})

test('A-P2-04 & N1: 真本機 HTTP server 測 corrupt cache、HTML 限流退避恢復/耗盡 cooldown、ZIP magic 與預算上限', async (t) => {
  const counts = new Map()
  const secretCanary = 'SECRET_HTML_RATE_LIMIT_BODY_CANARY'
  const server = http.createServer((req, res) => {
    const chunks = []
    req.on('data', (c) => chunks.push(c))
    req.on('end', () => {
      const params = new URLSearchParams(Buffer.concat(chunks).toString('utf8'))
      const fileName = params.get('fileName') || ''
      const n = (counts.get(fileName) ?? 0) + 1
      counts.set(fileName, n)
      if (fileName === '302620260903M001.pdf') {
        if (n <= 2) {
          res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
          res.end(`<html><body>rate limited ${secretCanary}</body></html>`)
          return
        }
        res.writeHead(200, { 'content-type': 'application/pdf' })
        res.end('%PDF-1.4\n%recovered')
        return
      }
      if (fileName === '622320260903M001.pdf' || fileName === '804620260903M001.pdf') {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
        res.end(`<!doctype html><html><body>${secretCanary}</body></html>`)
        return
      }
      if (fileName === '808620260903M001.pdf') {
        res.writeHead(200, { 'content-type': 'application/zip' })
        res.end(Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]))
        return
      }
      res.writeHead(200, { 'content-type': 'application/pdf' })
      res.end('%PDF-1.4\n%good-doc')
    })
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  t.after(() => server.close())
  const { port } = server.address()
  const loopbackFetch = async (_url, init) => fetch(`http://127.0.0.1:${port}/server-java/FileDownLoad`, init)
  const mopsUrl = 'https://mopsov.twse.com.tw/server-java/FileDownLoad'

  // 1) A-P2-04 + N1 HTML retry->recover + cooldown + ZIP non-retryable + good PDF + consolidated notify
  const root = makeTempRoot(t)
  writeJson(root, 'ep52/editorial-intake-sources/research/research-documents.json', '{corrupt-cache-json')
  const sleeps = []
  const alerts = []
  const { manifest } = await collectResearchDocuments({
    podcastRoot: root,
    episodeArg: 'ep52',
    asOfDate: '2026-09-04',
    sources: [
      { stock_id: '2330', title: 'Good', mops_filename: '233020260903M001.pdf', url: mopsUrl },
      { stock_id: '3026', title: 'Recover', mops_filename: '302620260903M001.pdf', url: mopsUrl },
      { stock_id: '6223', title: 'HtmlFail1', mops_filename: '622320260903M001.pdf', url: mopsUrl },
      { stock_id: '8046', title: 'HtmlFail2', mops_filename: '804620260903M001.pdf', url: mopsUrl },
      { stock_id: '8086', title: 'ZipInvalid', mops_filename: '808620260903M001.pdf', url: mopsUrl },
    ],
    fetchImpl: loopbackFetch,
    maxHtmlRetries: 2,
    retryDelaysMs: [2, 4],
    consecutiveHtmlThreshold: 2,
    cooldownMs: 25,
    sleep: async (ms) => { sleeps.push(ms) },
    notify: async (payload) => { alerts.push(payload); return { ok: true } },
  })
  assert.equal(manifest.complete, false)
  assert.equal(manifest.documents.length, 2)
  assert.equal(manifest.gaps.length, 3)
  assert.equal(JSON.stringify(manifest).includes(secretCanary), false)
  assert.ok(sleeps.includes(25), `預期觸發 cooldownMs=25, got=${JSON.stringify(sleeps)}`)

  const htmlGap = manifest.gaps.find((g) => g.stock_id === '6223')
  assert.match(htmlGap.reason, /PDF_HTML_RESPONSE/u)
  assert.match(htmlGap.content_type, /text%2Fhtml/u)
  assert.equal(htmlGap.magic_kind, 'html')
  assert.equal(htmlGap.retry_attempts, 3)
  assert.ok(htmlGap.content_length > 0)

  const zipGap = manifest.gaps.find((g) => g.stock_id === '8086')
  assert.match(zipGap.reason, /PDF_MAGIC_INVALID/u)
  assert.equal(zipGap.magic_kind, 'zip')
  assert.equal(zipGap.retry_attempts, 1)

  assert.equal(alerts.length, 1)
  assert.match(alerts[0].body, /跳過 3 項、共 5 項/u)
  assert.equal(classifyNonPdfMagic(Buffer.from('{"error":"busy"}'), 'application/json'), 'json')

  // 2) N1 budget exhaustion stops cleanly and marks budget_exhausted
  const root2 = makeTempRoot(t)
  let fakeNow = 1000
  const budgetRes = await collectResearchDocuments({
    podcastRoot: root2,
    episodeArg: 'ep52',
    asOfDate: '2026-09-04',
    sources: [
      { stock_id: '6223', title: 'HtmlBudget', mops_filename: '622320260903M001.pdf', url: mopsUrl },
    ],
    fetchImpl: loopbackFetch,
    maxHtmlRetries: 5,
    retryDelaysMs: [500],
    maxRetryBudgetMs: 100,
    nowFn: () => fakeNow,
    sleep: async (ms) => { fakeNow += ms },
  })
  assert.equal(budgetRes.manifest.gaps.length, 1)
  assert.equal(budgetRes.manifest.gaps[0].budget_exhausted, true)
  assert.match(budgetRes.manifest.gaps[0].reason, /PDF_HTML_RESPONSE/u)
})

test('A-P2-06, A-P2-07, A-P2-08, C-P2-01, C-P2-02: 財報單檔降級、OpenAPI容錯與 17:30 截點', async (t) => {
  // A-P2-08 non-object OpenAPI rows
  const indexed = indexOpenApiRows([null, 'str', ['arr'], makeTwseMonthlyRow('3026', '禾伸堂')], 'twse_opendata_t187ap05_L')
  assert.equal(indexed.skippedRows, 3)
  assert.equal(indexed.byCode.has('3026'), true)

  // A-P2-06 empty HTML + A-P2-07 400 on 3026 while 6223 succeeds
  const root = makeTempRoot(t)
  const res = await collectCandidateFinancials({
    episodeArg: 'ep52',
    asOfDate: '2026-09-04',
    fetchedAt: '2026-09-04T16:00:00+08:00',
    now: '2026-09-04T16:00:00+08:00',
    politeDelayMs: 0,
    podcastRoot: root,
    stockIds: ['3026', '6223'],
    fetchImpl: makeOpenApiFetch({
      mopsOverrides: {
        '3026': { ok: false, status: 400, headers: new Headers() },
        '6223': { ok: true, status: 200, headers: new Headers(), text: async () => '   \n  ' },
      },
    }),
  })
  const c3026 = res.manifest.candidates.find((c) => c.stock_id === '3026')
  const c6223 = res.manifest.candidates.find((c) => c.stock_id === '6223')
  assert.equal(c3026.complete, false)
  assert.ok(c3026.gaps.some((g) => g.reason === 'MOPS_HTTP_4XX'))
  assert.equal(c6223.complete, false)
  assert.ok(c6223.gaps.some((g) => g.reason === 'EMPTY_HTML_RESPONSE'))

  // B-P2-06: 單一端點缺欄名、0 列一律停；只有單一端點連線失敗才續跑並留缺口
  await assert.rejects(
    collectCandidateFinancials({
      episodeArg: 'ep52',
      asOfDate: '2026-09-04',
      fetchedAt: '2026-09-04T16:00:00+08:00',
      now: '2026-09-04T16:00:00+08:00',
      politeDelayMs: 0,
      podcastRoot: makeTempRoot(t),
      stockIds: ['3026'],
      fetchImpl: async (url, opts) => {
        if (url === SOURCES.quarterly_income_tpex.url) {
          return { ok: true, status: 200, text: async () => JSON.stringify([{ WrongCol: '9999' }]) }
        }
        return makeOpenApiFetch()(url, opts)
      },
    }),
    /缺欄名/u,
  )
  await assert.rejects(
    collectCandidateFinancials({
      episodeArg: 'ep52',
      asOfDate: '2026-09-04',
      fetchedAt: '2026-09-04T16:00:00+08:00',
      now: '2026-09-04T16:00:00+08:00',
      politeDelayMs: 0,
      podcastRoot: makeTempRoot(t),
      stockIds: ['3026'],
      fetchImpl: async (url, opts) => {
        if (url === SOURCES.monthly_revenue_tpex.url) {
          return { ok: true, status: 200, text: async () => '[]' }
        }
        return makeOpenApiFetch()(url, opts)
      },
    }),
    /回傳 0 列/u,
  )
  const netFailOpenApi = await collectCandidateFinancials({
    episodeArg: 'ep52',
    asOfDate: '2026-09-04',
    fetchedAt: '2026-09-04T16:00:00+08:00',
    now: '2026-09-04T16:00:00+08:00',
    politeDelayMs: 0,
    podcastRoot: makeTempRoot(t),
    stockIds: ['9999'],
    fetchImpl: async (url, opts) => {
      if (url === SOURCES.monthly_revenue_tpex.url) throw new Error('ECONNRESET')
      return makeOpenApiFetch()(url, opts)
    },
  })
  assert.equal(netFailOpenApi.manifest.dataset_gaps.length, 1)
  assert.equal(netFailOpenApi.manifest.dataset_gaps[0].dataset, SOURCES.monthly_revenue_tpex.dataset)
  assert.ok(netFailOpenApi.manifest.candidates[0].gaps.some((g) => g.reason === 'OPENAPI_DATASET_UNAVAILABLE'))

  // C-P2-01: 3 of 4 OpenAPI datasets fail -> degrades with dataset_gaps; 4 of 4 fails
  const partialOpenApi = await collectCandidateFinancials({
    episodeArg: 'ep52',
    asOfDate: '2026-09-04',
    fetchedAt: '2026-09-04T16:00:00+08:00',
    now: '2026-09-04T16:00:00+08:00',
    politeDelayMs: 0,
    podcastRoot: makeTempRoot(t),
    stockIds: ['3026'],
    fetchImpl: makeOpenApiFetch({
      failDatasets: [
        SOURCES.monthly_revenue_tpex.url,
        SOURCES.quarterly_income_twse.url,
        SOURCES.quarterly_income_tpex.url,
      ],
    }),
  })
  assert.equal(partialOpenApi.manifest.dataset_gaps.length, 3)

  await assert.rejects(
    collectCandidateFinancials({
      episodeArg: 'ep52',
      asOfDate: '2026-09-04',
      fetchedAt: '2026-09-04T16:00:00+08:00',
      now: '2026-09-04T16:00:00+08:00',
      politeDelayMs: 0,
      podcastRoot: makeTempRoot(t),
      stockIds: ['3026'],
      fetchImpl: makeOpenApiFetch({
        failDatasets: [
          SOURCES.monthly_revenue_twse.url,
          SOURCES.monthly_revenue_tpex.url,
          SOURCES.quarterly_income_twse.url,
          SOURCES.quarterly_income_tpex.url,
        ],
      }),
    }),
    /HTTP 503/u,
  )

  // C-P2-02: systemic MOPS pre-17:30 throws; at 17:30 degrades cleanly
  const ids16 = Array.from({ length: 16 }, (_, i) => String(3100 + i))
  const systemicFetch = async (url, opts = {}) => {
    if (url === SOURCES.monthly_revenue_twse.url) {
      return { ok: true, status: 200, text: async () => JSON.stringify(ids16.map((id) => makeTwseMonthlyRow(id, id))) }
    }
    if (url === SOURCES.quarterly_income_twse.url) {
      return { ok: true, status: 200, text: async () => JSON.stringify(ids16.map((id) => makeTwseQuarterlyRow(id, id))) }
    }
    if (url === SOURCES.mops_income_statement.url) {
      const stockId = new URLSearchParams(opts.body).get('co_id')
      if (ids16.slice(0, 4).includes(stockId)) return { ok: false, status: 503, headers: new Headers(), text: async () => '' }
      return { ok: true, status: 200, headers: new Headers(), text: async () => VALID_MOPS_HTML }
    }
    return makeOpenApiFetch()(url, opts)
  }
  const mopsFast = { attempts: 1, retryDelayMs: 0, timeoutMs: 2000 }
  await assert.rejects(
    collectCandidateFinancials({
      episodeArg: 'ep52',
      asOfDate: '2026-09-04',
      fetchedAt: '2026-09-04T17:29:00+08:00',
      now: '2026-09-04T17:29:00+08:00',
      politeDelayMs: 0,
      podcastRoot: makeTempRoot(t),
      stockIds: ids16,
      fetchImpl: systemicFetch,
      mopsFetchOptions: mopsFast,
    }),
    /MOPS_SYSTEMIC_UNAVAILABLE/u,
  )
  const postCutoff = await collectCandidateFinancials({
    episodeArg: 'ep52',
    asOfDate: '2026-09-04',
    fetchedAt: '2026-09-04T17:30:00+08:00',
    now: '2026-09-04T17:30:00+08:00',
    politeDelayMs: 0,
    podcastRoot: makeTempRoot(t),
    stockIds: ids16,
    fetchImpl: systemicFetch,
    mopsFetchOptions: mopsFast,
  })
  assert.ok(postCutoff.manifest.warnings.some((w) => w.code === 'MOPS_SYSTEMIC_UNAVAILABLE_AFTER_CUTOFF'))
})

test('A-P2-10 & C-P2-06: market-history 跳過壞列與 TWSE/TPEx FLOW_TOTAL <=5 降級、>5 停', () => {
  const twseFields = [
    '證券代號', '證券名稱', '外陸資買進股數(不含外資自營商)', '外陸資賣出股數(不含外資自營商)', '外陸資買賣超股數(不含外資自營商)',
    '外資自營商買進股數', '外資自營商賣出股數', '外資自營商買賣超股數',
    '投信買進股數', '投信賣出股數', '投信買賣超股數',
    '自營商買賣超股數', '三大法人買賣超股數',
  ]
  const twseFlowRow = (code, totalMismatch = false) => [
    code, 'Name', '10', '0', '10', '2', '0', '2', '3', '0', '3', '1', totalMismatch ? '999' : '16',
  ]
  const twseRaw = (codes, mismatchCount) => ({
    date: '20260904',
    stat: 'OK',
    fields: twseFields,
    data: [null, ...codes.map((c, idx) => twseFlowRow(c, idx < mismatchCount))],
  })

  // 1) Without gaps -> throws on 1st mismatch (original contract preserved)
  assert.throws(
    () => parseResearchMarketDay(twseRaw(['3001'], 1), { market: 'twse', kind: 'flow', date: '2026-09-04', stockIds: ['3001'] }),
    /FLOW_TOTAL 3001/u,
  )

  // 2) With gaps -> 5 mismatches skip/gap cleanly; 6th throws FLOW_TOTAL_SYSTEMIC_MISMATCH
  const gaps5 = []
  const ids6 = ['3001', '3002', '3003', '3004', '3005', '3006']
  const parsed5 = parseResearchMarketDay(twseRaw(ids6, 5), { market: 'twse', kind: 'flow', date: '2026-09-04', stockIds: ids6, gaps: gaps5 })
  assert.equal(gaps5.length, 5)
  assert.equal(parsed5['3006'].total_net_shares, 16)
  assert.equal(parsed5['3001'], undefined)

  assert.throws(
    () => parseResearchMarketDay(twseRaw(ids6, 6), { market: 'twse', kind: 'flow', date: '2026-09-04', stockIds: ids6, gaps: [] }),
    /FLOW_TOTAL_SYSTEMIC_MISMATCH TWSE 2026-09-04 count=6/u,
  )

  // 3) B-P2-07: TPEx 加總不符直接丟錯（即使傳入 gaps 也必須停）
  const tpexRow = (code, totalMismatch = false) => [
    code, 'Name', 10, 3, 7, 2, 1, 1, 12, 4, 8, 5, 4, 1, 2, 1, 1, 3, 1, 2, 5, 2, 3, totalMismatch ? 999 : 12,
  ]
  const tpexRaw = {
    date: '20260904',
    stat: 'ok',
    tables: [{
      fields: ['代號', '名稱', ...Array.from({ length: 7 }, () => ['買進股數', '賣出股數', '買賣超股數']).flat(), '三大法人買賣超股數合計'],
      data: [null, tpexRow('8086', true), tpexRow('6223', false)],
    }],
  }
  assert.throws(
    () => parseResearchMarketDay(tpexRaw, { market: 'tpex', kind: 'flow', date: '2026-09-04', stockIds: ['8086', '6223'], gaps: [] }),
    /TPEX_FLOW_TOTAL 8086/u,
  )
})

test('A-P2-14, A-P2-15, A-P2-16: shared-research 逐行 JSONL、舊選股驗證報告與空/重複項目容錯', (t) => {
  const workspace = makeTempRoot(t, 'jp37-sr-')
  const root = path.join(workspace, 'docs/self-media/podcast')
  fs.mkdirSync(path.join(root, '..'), { recursive: true })
  fs.writeFileSync(path.join(root, '..', '.podcast-local.json'), JSON.stringify({ workspaceRoot: workspace }))
  const asOf = todayTaipei()
  writeJson(root, '產業地圖/data/overview.json', { chain_files: ['test.json', null] })
  writeJson(root, '產業地圖/data/chains/test.json', {
    id: 'abf', as_of: asOf, title: '載板', sources: [{ id: 'official', organization: 'fixture', url: 'https://example.invalid' }],
    current_claims: [null, { id: 'capacity', text: '產能研究', source_ids: ['official'], kind: 'fact', status: 'reviewed' }],
    competition: { members: [null, { ticker: '8046', name: '南電', role: '載板', competitive_edge: '技術', receipt_subject: '公告', next_receipt: '交付', invalidation: '失效', source_ids: ['official'] }] },
  })
  writeJson(root, '產業地圖/data/valuation.json', {
    companies: [
      null,
      { ticker: '2330', name: '台積電', research: { as_of: asOf, role: '代工', fact: '先進製程', strength: '領先', limit: '資本支出', invalidation: '下修', next_receipt: '法說', sources: [{ label: 'MOPS', url: 'https://example.invalid' }] } },
    ],
  })
  // Mix 1 valid JSONL line + 1 corrupt line
  writeJson(root, 'review/error-ledger.jsonl', [
    JSON.stringify({ call_id: 'L1', primary_type: 'P1', reveal_date: asOf, objective_evidence: 'ok' }),
    '{bad-json-line',
  ].join('\n'))
  // 1 corrupt historical report + 1 valid newer report
  writeJson(root, 'ep50/selection-validation-report.json', '{corrupt-report')
  writeJson(root, 'ep52/selection-validation-report.json', {
    schema_version: 'selection-validation-report/v1',
    market_outcomes_through: asOf,
    source_refs: [],
    calls: [null, { call_id: 'C1', source_episode: 52, code: '8046', name: '南電', comparable: false, issuance_profile: 'weekly-first-move', final_verdict: 'excluded', exclusion_reason: '缺時間' }],
    weeks: [{ source_episode: 52, outcome_start: asOf, outcome_end: asOf }],
    method: { horizon: 'weekly' },
    limitations: [],
    decision: { status: 'observe' },
  })

  const packet = compileSharedResearch({ podcastDir: root, asOf })
  assert.ok(packet.records.some((r) => r.id === 'lesson:L1'))
  assert.ok(packet.records.some((r) => r.id === 'company:extension:2330'))
  assert.ok(packet.records.some((r) => r.id === 'outcome:C1'))
  assert.ok(packet.gaps.some((g) => g.includes('跳過損毀 JSONL 第 2 行')))
  assert.ok(packet.gaps.some((g) => g.includes('跳過損毀報告：ep50/selection-validation-report.json')))
})

test('A-P2-18 & A-P2-19: authorContext 容忍 documents 與 sector-board rows 內的 null 項目', (t) => {
  const root = makeTempRoot(t, 'jp37-ac-')
  const docPdf = writeJson(root, 'data/raw/good.pdf', '%PDF-1.4\n%%EOF')
  const docsManifest = writeJson(root, 'ep52/editorial-intake-sources/research/research-documents.json', {
    version: 'research-documents/v1',
    episode: 'ep52',
    as_of_date: '2026-09-04',
    retrieved_at: '2026-09-04T18:00:00+08:00',
    complete: true,
    gaps: [],
    source_receipts: [docPdf],
    documents: [
      null,
      { stock_id: '2330', title: 'Good', mops_filename: '233020260903M001.pdf', pdf_path: docPdf.path, source_url: 'https://mopsov.twse.com.tw/good.pdf' },
    ],
  })
  const sectorBoard = writeJson(root, 'ep52/editorial-intake-sources/postclose/sector-board.json', {
    as_of_date: '2026-09-04',
    universe: {
      twse: { endpoint_count: 1, scanned_count: 1, return_eligible_count: 1, liquidity_eligible_count: 1 },
      tpex: { endpoint_count: 0, scanned_count: 0, return_eligible_count: 0, liquidity_eligible_count: 0 },
    },
    board: { strong_row_ids: ['2330'], weak_row_ids: [] },
    rows: [
      null,
      'bad',
      {
        security: { stock_id: '2330', name: '台積電', market: 'twse', security_type: 'ordinary', official_industry_name: '半導體業' },
        memberships: { leader_topic_label: '晶圓代工' },
        measures: { return_status: 'ok', published_return_pct: 2.0, return_basis: '5d', corporate_actions: [], turnover_ntd: 1000, eligible: true },
      },
    ],
  })
  writeJson(root, 'ep52/cowork/brief.research.json', {
    episode: 'ep52',
    phase: 'research',
    required_inputs: [
      { role: 'research_documents', consumable: true, ...docsManifest },
      { role: 'good_pdf', consumable: true, ...docPdf },
      { role: 'sector_board', consumable: true, ...sectorBoard },
    ],
  })
  const ctx = authorContext(root, 'ep52', 'research')
  assert.equal(ctx.document_index.documents.length, 1)
  assert.ok(ctx.document_index.gaps.some((g) => g.reason === 'NON_OBJECT_DOCUMENT_ENTRY'))
  assert.equal(ctx.sector_board_index.board.strong.length, 1)
})

test('A-P2-20, C-P2-05 & single round skip alert: prepareCoworkMaterials 跳過壞代號、單一匯總告警且通知失敗不擋流程', async (t) => {
  const root = makeTempRoot(t)
  writeJson(root, 'episode-registry.json', { episodes: { ep52: { air_date: '2026-09-04', slot_type: 'fri' } } })
  writeJson(root, 'ep52/editorial-intake-sources/research/material-coverage.json', {
    episode: 'ep52',
    additional_companies: [{ stock_id: 'BAD_TICKER', group: 'peer' }, { stock_id: '2330', group: 'peer' }],
  })
  const mopsRaw = writeJson(root, 'ep52/editorial-intake-sources/preclose/mops.json', {
    events: [{ stock_id: '2330', name: 'TSMC', presentation_files_zh: ['233020260903M001.pdf', '233020260903M002.exe'] }],
  })
  writeJson(root, 'ep52/editorial-intake.preclose.json', {
    source_receipts: [{ id: 'mops_conferences_1', ...mopsRaw }],
    candidate_union: [],
    tracking_universe: [],
  })

  const notified = []
  const result = await prepareCoworkMaterials({
    podcastRoot: root,
    episodeArg: 'ep52',
    collect: async () => ({ manifestPath: 'fixture' }),
    collectDocuments: (opts) => collectResearchDocuments({
      ...opts,
      fetchImpl: async () => new Response(Buffer.from('%PDF-1.4\n%%EOF'), { status: 200 }),
    }),
    notify: async (msg) => {
      notified.push(msg)
      throw new Error('TELEGRAM_NETWORK_DOWN')
    },
    warn: () => {},
  })
  assert.equal(notified.length, 1)
  assert.match(notified[0].body, /候選代號 1／2/u)
  assert.match(notified[0].body, /法說文件 1／2/u)
  assert.doesNotMatch(notified[0].body, /跳過 2 項、共 4 項/u)
  assert.equal(result.selection.stockIds.includes('2330'), true)

  // RULING-2: normal-missing-only (NOT_IN_EITHER_MARKET_DATASET + NO_QUARTER_ANCHOR) triggers 0 alerts
  const normalRoot = makeTempRoot(t, 'jp37-norm-only-')
  writeJson(normalRoot, 'episode-registry.json', { episodes: { ep52: { air_date: '2026-09-04', slot_type: 'fri' } } })
  writeJson(normalRoot, 'ep52/editorial-intake-sources/research/material-coverage.json', {
    episode: 'ep52',
    additional_companies: [{ stock_id: '2330', group: 'peer' }],
  })
  writeJson(normalRoot, 'ep52/editorial-intake.preclose.json', {
    source_receipts: [], candidate_union: [], tracking_universe: [],
  })
  const normalNotified = []
  await prepareCoworkMaterials({
    podcastRoot: normalRoot,
    episodeArg: 'ep52',
    collect: async () => ({
      manifestPath: 'fixture',
      manifest: {
        dataset_gaps: [],
        candidates: [
          { stock_id: '2330', gaps: [{ field: 'quarterly_income_cumulative', reason: 'NOT_IN_EITHER_MARKET_DATASET' }, { field: 'mops_income_statement', reason: 'NO_QUARTER_ANCHOR' }] },
        ],
      },
    }),
    collectDocuments: async () => ({ manifest: { documents: [], gaps: [] }, manifestPath: 'fixture' }),
    notify: async (msg) => { normalNotified.push(msg) },
    warn: () => {},
  })
  assert.equal(normalNotified.length, 0, 'normal missing items alone must trigger 0 alerts')

  // Empty valid candidates still fails closed (B gate)
  const rootEmpty = makeTempRoot(t)
  writeJson(rootEmpty, 'episode-registry.json', { episodes: { ep52: { air_date: '2026-09-04', slot_type: 'fri' } } })
  writeJson(rootEmpty, 'ep52/editorial-intake-sources/research/material-coverage.json', {
    episode: 'ep52',
    additional_companies: [{ stock_id: 'NOT_A_TICKER', group: 'peer' }],
  })
  writeJson(rootEmpty, 'ep52/editorial-intake.preclose.json', {
    source_receipts: [], candidate_union: [], tracking_universe: [],
  })
  assert.throws(() => resolveMaterialCandidates({ podcastRoot: rootEmpty, episodeArg: 'ep52' }), /沒有可產製的候選/u)
})

test('M3: buildResearchMarketHistory 只容忍單日損毀 JSON，日期漂移／TPEx 數值誠實錯誤一律重丟', (t) => {
  const setupMarketRoot = (mutate) => {
    const root = makeTempRoot(t, 'jp37-mkt-')
    writeJson(root, 'data/sector-taxonomy.json', { groups: { g1: ['2330'] } })
    const asOfDate = '2026-09-04'
    const compact = '20260904'
    const payloads = {
      mi_: {
        date: compact, stat: 'OK',
        tables: [{ title: '每日收盤行情', fields: ['證券代號', '證券名稱', '開盤價', '最高價', '最低價', '收盤價', '成交股數', '成交金額', '本益比'], data: [['2330', '台積電', '900', '910', '895', '905', '1000', '905000', '20']] }],
      },
      tpex_q_: { date: compact, stat: 'ok', tables: [{ title: '上櫃股票行情', fields: ['代號', '名稱', '開盤', '最高', '最低', '收盤', '成交股數', '成交金額(元)'], data: [['8086', '宏捷科', '100', '101', '99', '100', '500', '50000']] }] },
      t86_: {
        date: compact, stat: 'OK',
        fields: ['證券代號', '證券名稱', '外陸資買賣超股數(不含外資自營商)', '外資自營商買賣超股數', '投信買賣超股數', '自營商買賣超股數', '三大法人買賣超股數'],
        data: [['2330', '台積電', '10', '0', '5', '1', '16']],
      },
      tpex_detail_: {
        date: compact, stat: 'ok',
        tables: [{ fields: ['代號', '名稱', ...Array.from({ length: 7 }, () => ['買進股數', '賣出股數', '買賣超股數']).flat(), '三大法人買賣超股數合計'], data: [['8086', '宏捷科', 10, 3, 7, 2, 1, 1, 12, 4, 8, 5, 4, 1, 2, 1, 1, 3, 1, 2, 5, 2, 3, 12]] }],
      },
    }
    if (mutate) mutate(payloads, root)
    for (const [prefix, obj] of Object.entries(payloads)) {
      if (obj === null) continue
      const canon = canonical(obj)
      const sha = hash(JSON.stringify(canon))
      writeJson(root, `.cache/official/${prefix}${compact}.json`, canon)
      writeJson(root, `data/raw/${sha}.json`, canon)
    }
    return { root, asOfDate }
  }

  // Positive: corrupt JSON in single-day cache becomes OFFICIAL_JSON_CORRUPT gap
  const corruptCase = setupMarketRoot((_payloads, root) => {
    writeJson(root, '.cache/official/mi_20260903.json', '{broken-json')
  })
  const okWithGap = buildResearchMarketHistory({
    podcastRoot: corruptCase.root, episodeArg: 'ep52', asOfDate: corruptCase.asOfDate, stockIds: ['2330'],
  })
  assert.ok(okWithGap.manifest.gaps.some((g) => g.date === '2026-09-03' && g.reason === 'OFFICIAL_JSON_CORRUPT'))

  // Negative 1: wrong date inside raw payload MUST throw (parseTwseDay date mismatch / calendar divergence never swallowed)
  const wrongDateCase = setupMarketRoot((payloads) => {
    payloads.mi_.date = '20260903'
  })
  assert.throws(
    () => buildResearchMarketHistory({ podcastRoot: wrongDateCase.root, episodeArg: 'ep52', asOfDate: wrongDateCase.asOfDate, stockIds: ['2330'] }),
    /日期.*≠/u,
  )

  // Negative 2: TPEx flow non-numeric cell (TPEX_FLOW_NUMBER) MUST throw
  const badNumCase = setupMarketRoot((payloads) => {
    payloads.tpex_detail_.tables[0].data[0][2] = 'N/A'
  })
  assert.throws(
    () => buildResearchMarketHistory({ podcastRoot: badNumCase.root, episodeArg: 'ep52', asOfDate: badNumCase.asOfDate, stockIds: ['2330', '8086'] }),
    /TPEX_FLOW_NUMBER/u,
  )
  // Negative 3: TPEx flow total mismatch (TPEX_FLOW_TOTAL) MUST throw inside buildResearchMarketHistory
  const badTpexTotalCase = setupMarketRoot((payloads) => {
    payloads.tpex_detail_.tables[0].data[0][23] = 999
  })
  assert.throws(
    () => buildResearchMarketHistory({ podcastRoot: badTpexTotalCase.root, episodeArg: 'ep52', asOfDate: badTpexTotalCase.asOfDate, stockIds: ['2330', '8086'] }),
    /TPEX_FLOW_TOTAL 8086/u,
  )
})

test('M4: MOPS HTTP 4xx 計入系統性熔斷門檻，且含 MOPS_HTTP_4XX 的 manifest 不當 cache hit', async (t) => {
  const twseMonthly = [makeTwseMonthlyRow('3101', 'A'), makeTwseMonthlyRow('3102', 'B'), makeTwseMonthlyRow('3103', 'C')]
  const twseQuarterly = [makeTwseQuarterlyRow('3101', 'A'), makeTwseQuarterlyRow('3102', 'B'), makeTwseQuarterlyRow('3103', 'C')]
  const tpexMonthly = [makeTwseMonthlyRow('9999', '上櫃')]
  const tpexQuarterly = [{ Date: '1150901', Year: '115', Season: '2', SecuritiesCompanyCode: '9999', CompanyName: '上櫃', OperatingIncome: '1000' }]
  const makeBatchFetch = (overrides = {}) => async (url, options = {}) => {
    if (url === SOURCES.monthly_revenue_twse.url) return { ok: true, status: 200, text: async () => JSON.stringify(twseMonthly) }
    if (url === SOURCES.monthly_revenue_tpex.url) return { ok: true, status: 200, text: async () => JSON.stringify(tpexMonthly) }
    if (url === SOURCES.quarterly_income_twse.url) return { ok: true, status: 200, text: async () => JSON.stringify(twseQuarterly) }
    if (url === SOURCES.quarterly_income_tpex.url) return { ok: true, status: 200, text: async () => JSON.stringify(tpexQuarterly) }
    if (url === SOURCES.mops_income_statement.url) {
      const stockId = new URLSearchParams(options.body).get('co_id')
      if (Object.hasOwn(overrides, stockId)) return overrides[stockId]
      return { ok: true, status: 200, headers: new Headers(), text: async () => VALID_MOPS_HTML }
    }
    throw new Error(`unexpected URL: ${url}`)
  }

  // Batch 403 >= threshold(3) throws MOPS_SYSTEMIC_UNAVAILABLE before 17:30
  const rootFail = makeTempRoot(t, 'jp37-403-fail-')
  await assert.rejects(
    () => collectCandidateFinancials({
      episodeArg: 'ep52', asOfDate: '2026-09-04', fetchedAt: '2026-09-04T16:00:00+08:00',
      now: '2026-09-04T16:00:00+08:00', politeDelayMs: 0, podcastRoot: rootFail,
      stockIds: ['3101', '3102', '3103'],
      fetchImpl: makeBatchFetch({
        '3101': { ok: false, status: 403, headers: new Headers() },
        '3102': { ok: false, status: 403, headers: new Headers() },
        '3103': { ok: false, status: 403, headers: new Headers() },
      }),
    }),
    /MOPS_SYSTEMIC_UNAVAILABLE/u,
  )

  // Single 403 writes MOPS_HTTP_4XX gap with write:true, and rerun with same fingerprint does NOT reuse cache
  const rootCache = makeTempRoot(t, 'jp37-403-cache-')
  const firstRun = await collectCandidateFinancials({
    episodeArg: 'ep52', asOfDate: '2026-09-04', fetchedAt: '2026-09-04T16:00:00+08:00',
    now: '2026-09-04T16:00:00+08:00', politeDelayMs: 0, podcastRoot: rootCache,
    stockIds: ['3101', '3102', '3103'], write: true,
    fetchImpl: makeBatchFetch({ '3101': { ok: false, status: 403, headers: new Headers() } }),
  })
  assert.equal(firstRun.manifest.mops_transport_summary.count, 1)
  assert.ok(firstRun.manifest.candidates.find((c) => c.stock_id === '3101').gaps.some((g) => g.reason === 'MOPS_HTTP_4XX'))

  const rerun = await collectCandidateFinancials({
    episodeArg: 'ep52', asOfDate: '2026-09-04', fetchedAt: '2026-09-04T16:05:00+08:00',
    now: '2026-09-04T16:05:00+08:00', politeDelayMs: 0, podcastRoot: rootCache,
    stockIds: ['3101', '3102', '3103'], write: true,
    fetchImpl: makeBatchFetch({}),
  })
  assert.equal(rerun.manifest.cache.hit, false)
  assert.equal(rerun.manifest.mops_transport_summary.count, 0)
  assert.equal(rerun.manifest.mops_transport_summary.transport_success_count, 3)
  assert.equal(rerun.manifest.candidates.find((c) => c.stock_id === '3101').gaps.some((g) => g.reason === 'MOPS_HTTP_4XX'), false)
})

test('M5, M6 & RULING-2: executeCoworkHandoffPlan 正常缺件 0 則、混合只發 1 則分類告警且不計算正常缺件', (t) => {
  const root = makeTempRoot(t, 'jp37-handoff-')
  fs.mkdirSync(path.join(root, 'ep52/cowork'), { recursive: true })
  const plan = {
    episode: 'ep52',
    steps: [
      { tool: 'prepare-cowork-materials.mjs', args: ['--episode', 'ep52', '--write'] },
      { tool: 'build-cowork-brief.mjs', args: ['--episode', 'ep52', '--phase', 'research', '--write'] },
    ],
  }

  // Case 1 (RULING-2): ONLY normal missing items across prepare & brief -> 0 alerts
  const normalAlerts = []
  executeCoworkHandoffPlan({
    podcastDir: root,
    plan,
    runner: (_cmd, args, opts) => {
      const skipFile = opts?.env?.JCV_COWORK_ROUND_SKIP_FILE
      const tool = path.basename(args[0])
      if (tool === 'prepare-cowork-materials.mjs') {
        fs.appendFileSync(skipFile, JSON.stringify({
          step: 'prepare-cowork-materials',
          episode: 'ep52',
          categories: [],
          items: [],
          normalNotes: ['2330:NOT_IN_EITHER_MARKET_DATASET', '2026-09-04:twse_price:待收盤'],
        }) + '\n')
      } else if (tool === 'build-cowork-brief.mjs') {
        fs.appendFileSync(skipFile, JSON.stringify({
          step: 'build-cowork-brief',
          episode: 'ep52',
          categories: [],
          items: [],
          normalNotes: ['PREVIOUS_WINDOW_ABSENT', 'HOLDINGS_SOURCE_ABSENT'],
        }) + '\n')
      }
      return { status: 0, stdout: '', stderr: '' }
    },
    alertRunner: (payload) => normalAlerts.push(payload),
  })
  assert.equal(normalAlerts.length, 0, 'normal missing items only must trigger 0 alerts in handoff')

  // Case 2 (RULING-2 Mixed): real failures + normal missing -> 1 categorized alert excluding normal missing from counts
  const alerts = []
  executeCoworkHandoffPlan({
    podcastDir: root,
    plan,
    runner: (_cmd, args, opts) => {
      const skipFile = opts?.env?.JCV_COWORK_ROUND_SKIP_FILE
      assert.ok(skipFile, 'JCV_COWORK_ROUND_SKIP_FILE must be provided to research producers')
      const tool = path.basename(args[0])
      if (tool === 'prepare-cowork-materials.mjs') {
        fs.appendFileSync(skipFile, JSON.stringify({
          step: 'prepare-cowork-materials',
          episode: 'ep52',
          categories: [{ label: '法說文件', skipped: 1, total: 5 }, { label: '行情來源', skipped: 1, total: 12 }],
          items: [
            { item: '842120261208M001.PPTX', reason: 'UNSUPPORTED_DOCUMENT_FORMAT' },
            { item: '2026-09-04:twse_price', reason: 'OFFICIAL_JSON_CORRUPT' },
          ],
          normalNotes: ['2330:NO_QUARTER_ANCHOR'],
        }) + '\n')
      } else if (tool === 'build-cowork-brief.mjs') {
        fs.appendFileSync(skipFile, JSON.stringify({
          step: 'build-cowork-brief',
          episode: 'ep52',
          categories: [{ label: '研究原料', skipped: 1, total: 6 }, { label: '選用檔', skipped: 1, total: 1 }],
          items: [
            { item: 'RESEARCH_DOCUMENTS_GAP_ONLY', code: 'RESEARCH_DOCUMENTS_GAP_ONLY', overlapWithPrepare: true, isNormalMissing: false, categoryLabel: '研究原料', reason: '缺件：本輪研究文件沒有可引用的法說文件' },
            { item: 'DAILY_ANALYSIS_INVALID', code: 'DAILY_ANALYSIS_INVALID', overlapWithPrepare: false, isNormalMissing: false, categoryLabel: '選用檔', reason: '缺件：選用檔 daily_analysis 格式無效已跳過' },
          ],
          normalNotes: ['HOLDINGS_SOURCE_ABSENT'],
        }) + '\n')
      }
      return { status: 0, stdout: '', stderr: '' }
    },
    alertRunner: (payload) => alerts.push(payload),
  })
  assert.equal(alerts.length, 1, 'executeCoworkHandoffPlan must emit exactly 1 consolidated alert per round')
  assert.match(alerts[0].body, /法說文件 1／5/u)
  assert.match(alerts[0].body, /行情來源 1／12/u)
  assert.match(alerts[0].body, /選用檔 1／1/u)
  assert.match(alerts[0].body, /另記正常缺件：.*HOLDINGS_SOURCE_ABSENT/u)
  assert.doesNotMatch(alerts[0].body, /法說文件 2／/u)

  // Case 3: Later step exits 1 -> throws original failure AND still flushes real skip alert in finally
  const failAlerts = []
  assert.throws(
    () => executeCoworkHandoffPlan({
      podcastDir: root,
      plan,
      runner: (_cmd, args, opts) => {
        const skipFile = opts?.env?.JCV_COWORK_ROUND_SKIP_FILE
        const tool = path.basename(args[0])
        if (tool === 'prepare-cowork-materials.mjs') {
          fs.appendFileSync(skipFile, JSON.stringify({
            step: 'prepare-cowork-materials',
            episode: 'ep52',
            categories: [{ label: '法說文件', skipped: 1, total: 5 }],
            items: [{ item: '842120261208M001.PPTX', reason: 'UNSUPPORTED_DOCUMENT_FORMAT' }],
            normalNotes: [],
          }) + '\n')
          return { status: 0, stdout: '', stderr: '' }
        }
        return { status: 1, stdout: '', stderr: 'brief failed before 17:30' }
      },
      alertRunner: (payload) => failAlerts.push(payload),
    }),
    /build-cowork-brief\.mjs 失敗（exit 1）/u,
  )
  assert.equal(failAlerts.length, 1, 'later-step failure must still flush consolidated skip alert')
  assert.match(failAlerts[0].body, /法說文件 1／5/u)
})

test('RULING-3 M3 & M4: prepareCoworkMaterials 行情抓取錯誤通知、未收盤／FLOW_ROW_MISSING 0 則與跨市不互相遮蔽', async (t) => {
  const twsePricePayload = (compact, stockIds = ['2330']) => ({
    date: compact,
    stat: 'OK',
    tables: [{
      title: '每日收盤行情',
      fields: ['證券代號', '證券名稱', '開盤價', '最高價', '最低價', '收盤價', '成交股數', '成交金額', '本益比'],
      data: stockIds.map((id) => [id, `TWSE_${id}`, '900', '910', '895', '905', '1000', '905000', '20']),
    }],
  })
  const tpexPricePayload = (compact, stockIds = ['8086']) => ({
    date: compact,
    stat: 'ok',
    tables: [{
      title: '上櫃股票行情',
      fields: ['代號', '名稱', '開盤', '最高', '最低', '收盤', '成交股數', '成交金額(元)'],
      data: stockIds.map((id) => [id, `TPEX_${id}`, '100', '101', '99', '100', '500', '50000']),
    }],
  })
  const twseFlowPayload = (compact, rows) => ({
    date: compact,
    stat: 'OK',
    fields: ['證券代號', '證券名稱', '外陸資買賣超股數(不含外資自營商)', '外資自營商買賣超股數', '投信買賣超股數', '自營商買賣超股數', '三大法人買賣超股數'],
    data: rows,
  })
  const tpexDetailPayload = (compact, stockIds = ['8086']) => ({
    date: compact,
    stat: 'ok',
    tables: [{
      fields: ['代號', '名稱', ...Array.from({ length: 7 }, () => ['買進股數', '賣出股數', '買賣超股數']).flat(), '三大法人買賣超股數合計'],
      data: stockIds.map((id) => [id, `TPEX_${id}`, 10, 3, 7, 2, 1, 1, 12, 4, 8, 5, 4, 1, 2, 1, 1, 3, 1, 2, 5, 2, 3, 12]),
    }],
  })

  const writeMarketCache = (root, cacheKey, json) => {
    const canon = canonical(json)
    const sha = hash(JSON.stringify(canon))
    writeJson(root, `.cache/official/${cacheKey}.json`, canon)
    writeJson(root, `data/raw/${sha}.json`, canon)
  }

  const setupPreparedRoot = (suffix, stockIds = ['2330']) => {
    const root = makeTempRoot(t, `jp37-m34-${suffix}-`)
    writeJson(root, 'episode-registry.json', { episodes: { ep52: { air_date: '2026-09-04', slot_type: 'fri' } } })
    writeJson(root, 'data/sector-taxonomy.json', { groups: { g1: stockIds } })
    writeJson(root, 'ep52/editorial-intake-sources/research/material-coverage.json', {
      episode: 'ep52',
      additional_companies: stockIds.map((stock_id) => ({ stock_id, group: 'peer' })),
    })
    writeJson(root, 'ep52/editorial-intake.preclose.json', {
      source_receipts: [], candidate_union: [], tracking_universe: [],
    })
    return root
  }

  const buildTransport = (root, { overrides = {}, twseFlowRows, twsePriceIds = ['2330'], tpexIds = ['8086'] } = {}) => async (_url, cacheKey) => {
    if (overrides[cacheKey]) return overrides[cacheKey](cacheKey)
    const [, prefix, compact] = cacheKey.match(/^(mi_|tpex_q_|t86_|tpex_detail_)(\d{8})$/)
    let json
    if (prefix === 'mi_') json = twsePricePayload(compact, twsePriceIds)
    else if (prefix === 'tpex_q_') json = tpexPricePayload(compact, tpexIds)
    else if (prefix === 't86_') json = twseFlowRows ? twseFlowRows(compact) : twseFlowPayload(compact, twsePriceIds.map((id) => [id, `TWSE_${id}`, '10', '0', '5', '1', '16']))
    else json = tpexDetailPayload(compact, tpexIds)
    writeMarketCache(root, cacheKey, json)
    return { json, fromCache: false }
  }

  // 1) HTTP 5xx emits 1 alert containing the true error reason
  {
    const root = setupPreparedRoot('http503')
    const alerts = []
    await prepareCoworkMaterials({
      podcastRoot: root,
      episodeArg: 'ep52',
      collect: async () => ({ manifestPath: 'fixture', manifest: { dataset_gaps: [], candidates: [] } }),
      marketTransport: buildTransport(root, {
        overrides: {
          mi_20260904: () => { throw Object.assign(Error('HTTP 503 Service Unavailable'), { retriable: true }) },
        },
      }),
      notify: async (m) => { alerts.push(m); return { ok: true } },
      warn: () => {},
    })
    assert.equal(alerts.length, 1)
    assert.match(alerts[0].body, /行情來源/u)
    assert.match(alerts[0].body, /2026-09-04:twse_price/u)
    assert.match(alerts[0].body, /HTTP 503/u)
  }

  // 2) Unclosed day (no fetch errors, official cache absent) emits 0 alerts
  {
    const root = setupPreparedRoot('unclosed')
    const alerts = []
    await prepareCoworkMaterials({
      podcastRoot: root,
      episodeArg: 'ep52',
      collect: async () => ({ manifestPath: 'fixture', manifest: { dataset_gaps: [], candidates: [] } }),
      marketTransport: buildTransport(root, {
        overrides: {
          mi_20260904: () => ({ json: { stat: '很抱歉，沒有符合條件的資料!' }, fromCache: false }),
          tpex_q_20260904: () => ({ json: { date: '20260904', stat: 'ok', tables: [{ title: '上櫃股票行情', fields: ['代號', '名稱', '收盤'], data: [] }] }, fromCache: false }),
          t86_20260904: () => ({ json: { stat: '很抱歉，沒有符合條件的資料!' }, fromCache: false }),
          tpex_detail_20260904: () => ({ json: { date: '20260904', stat: 'ok', tables: [{ fields: ['代號', '名稱', '三大法人買賣超股數合計'], data: [] }] }, fromCache: false }),
        },
      }),
      notify: async (m) => { alerts.push(m); return { ok: true } },
      warn: () => {},
    })
    assert.equal(alerts.length, 0)
  }

  // 3) One market missing (TPEx absent on 2026-09-04) must NOT mask TWSE FLOW_TOTAL_MISMATCH
  {
    const root = setupPreparedRoot('cross-market-mask', ['2330'])
    const alerts = []
    await prepareCoworkMaterials({
      podcastRoot: root,
      episodeArg: 'ep52',
      collect: async () => ({ manifestPath: 'fixture', manifest: { dataset_gaps: [], candidates: [] } }),
      marketTransport: buildTransport(root, {
        twseFlowRows: (compact) => twseFlowPayload(compact, [
          ['2330', 'TWSE_2330', '10', '0', '5', '1', compact === '20260904' ? '999' : '16'],
        ]),
        overrides: {
          tpex_q_20260904: () => ({ json: { date: '20260904', stat: 'ok', tables: [{ title: '上櫃股票行情', fields: ['代號', '名稱', '收盤'], data: [] }] }, fromCache: false }),
          tpex_detail_20260904: () => ({ json: { date: '20260904', stat: 'ok', tables: [{ fields: ['代號', '名稱', '三大法人買賣超股數合計'], data: [] }] }, fromCache: false }),
        },
      }),
      notify: async (m) => { alerts.push(m); return { ok: true } },
      warn: () => {},
    })
    assert.equal(alerts.length, 1)
    assert.match(alerts[0].body, /行情個股/u)
    assert.match(alerts[0].body, /2330\(FLOW_TOTAL_MISMATCH\)/u)
  }

  // 4) Cold stock FLOW_ROW_MISSING only (flow file parsed successfully) -> 0 alerts
  {
    const root = setupPreparedRoot('cold-flow-missing', ['2330', '2454'])
    const alerts = []
    await prepareCoworkMaterials({
      podcastRoot: root,
      episodeArg: 'ep52',
      collect: async () => ({ manifestPath: 'fixture', manifest: { dataset_gaps: [], candidates: [] } }),
      marketTransport: buildTransport(root, {
        twsePriceIds: ['2330', '2454'],
        twseFlowRows: (compact) => twseFlowPayload(
          compact,
          compact === '20260904'
            ? [['2454', 'TWSE_2454', '10', '0', '5', '1', '16']]
            : [['2330', 'TWSE_2330', '10', '0', '5', '1', '16'], ['2454', 'TWSE_2454', '10', '0', '5', '1', '16']],
        ),
      }),
      notify: async (m) => { alerts.push(m); return { ok: true } },
      warn: () => {},
    })
    assert.equal(alerts.length, 0)
  }

  // 5) Corrupt flow file -> reported once at file layer, NOT repeated per stock for FLOW_ROW_MISSING
  {
    const root = setupPreparedRoot('corrupt-flow-once', ['2330', '2454'])
    const alerts = []
    await prepareCoworkMaterials({
      podcastRoot: root,
      episodeArg: 'ep52',
      collect: async () => ({ manifestPath: 'fixture', manifest: { dataset_gaps: [], candidates: [] } }),
      marketTransport: buildTransport(root, {
        twsePriceIds: ['2330', '2454'],
        overrides: {
          t86_20260904: (cacheKey) => {
            writeJson(root, `.cache/official/${cacheKey}.json`, '{corrupt-flow-json')
            return { json: null, fromCache: false }
          },
        },
      }),
      notify: async (m) => { alerts.push(m); return { ok: true } },
      warn: () => {},
    })
    assert.equal(alerts.length, 1)
    assert.match(alerts[0].body, /2026-09-04:twse_flow\(OFFICIAL_JSON_CORRUPT\)/u)
    assert.doesNotMatch(alerts[0].body, /FLOW_ROW_MISSING/u)
    assert.doesNotMatch(alerts[0].body, /行情個股/u)
  }

  // 6) PRICE_ROW_MISSING (price files parsed successfully, stock missing) still alerts as real failure
  {
    const root = setupPreparedRoot('price-row-missing', ['2330', '2454'])
    const alerts = []
    await prepareCoworkMaterials({
      podcastRoot: root,
      episodeArg: 'ep52',
      collect: async () => ({ manifestPath: 'fixture', manifest: { dataset_gaps: [], candidates: [] } }),
      marketTransport: buildTransport(root, {
        twsePriceIds: ['2454'],
      }),
      notify: async (m) => { alerts.push(m); return { ok: true } },
      warn: () => {},
    })
    assert.equal(alerts.length, 1)
    assert.match(alerts[0].body, /行情個股/u)
    assert.match(alerts[0].body, /2330\(PRICE_ROW_MISSING\)/u)
  }
})
