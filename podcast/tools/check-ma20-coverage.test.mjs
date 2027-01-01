#!/usr/bin/env node
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import test, { after } from 'node:test'

const toolsDir = path.dirname(fileURLToPath(import.meta.url))
const checker = path.join(toolsDir, 'check-ma20-coverage.mjs')
const workDir = await mkdtemp(path.join(os.tmpdir(), 'check-ma20-coverage-'))

after(async () => rm(workDir, { recursive: true, force: true }))

const sha256 = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')

async function writeJson(name, value) {
  const file = path.join(workDir, name)
  await writeFile(file, `${JSON.stringify(value, null, 2)}\n`)
  return file
}

function node(stockId, market, extra = {}) {
  return {
    stock_id: stockId,
    name: stockId === '2330' ? '台積電' : '環球晶',
    market,
    price: {
      ma20: 100,
      end_close: 101,
      ma20_adjust_verified: true,
      ma20_dates: ['2026-07-27(Mon)', '2026-07-28(Tue)'],
      ma20_dividends_in_window: [],
      ...extra,
    },
  }
}

const rocToIso = (value) => {
  const text = String(value ?? '')
  return /^\d{7}$/u.test(text)
    ? `${Number(text.slice(0, 3)) + 1911}-${text.slice(3, 5)}-${text.slice(5, 7)}`
    : null
}

async function fixture({ twseBody, ledger, tpexBody = [], nodes = [node('2330', '上市'), node('6488', '上櫃')] }) {
  const twsePath = await writeJson(`twse-${crypto.randomUUID()}.json`, twseBody)
  const tpexPath = await writeJson(`tpex-${crypto.randomUUID()}.json`, tpexBody)
  const ledgerPath = await writeJson(`ledger-${crypto.randomUUID()}.json`, ledger)
  const tpexDates = tpexBody.map((row) => rocToIso(row?.ExRrightsExDividendDate)).filter(Boolean).sort()
  const scanPath = await writeJson(`scan-${crypto.randomUUID()}.json`, {
    metadata: {
      corporate_action_coverage: {
        requested_from: '2026-07-27',
        requested_to: '2026-07-28',
        tpex_live_from: tpexDates.at(0) ?? null,
        tpex_live_to: tpexDates.at(-1) ?? null,
        tpex_ledger_from: ledger?.covered_from ?? null,
        tpex_ledger_to: ledger?.covered_to ?? null,
      },
    },
    sources: [
      {
        source: 'TWSE historical ex-right/ex-dividend',
        url: 'https://www.twse.com.tw/rwd/zh/exRight/TWT49U?startDate=20260727&endDate=20260728&response=json',
        cache: twsePath,
        sha256: sha256(twsePath),
      },
      {
        source: 'TPEx ex-right/ex-dividend',
        url: 'https://www.tpex.org.tw/openapi/v1/tpex_exright_prepost',
        cache: tpexPath,
        sha256: sha256(tpexPath),
      },
    ],
    rows: nodes,
  })
  return { scanPath, ledgerPath }
}

function run({ scanPath, ledgerPath }) {
  return spawnSync(process.execPath, [
    checker,
    'ep99',
    '--scan', scanPath,
    '--calendar', ledgerPath,
  ], { encoding: 'utf8' })
}

const TWSE_FIELDS = [
  '資料日期',
  '股票代號',
  '除權息前收盤價',
  '除權息參考價',
  '權值+息值',
  '權/息',
]

const EMPTY_TWSE_SUCCESS = {
  stat: '很抱歉，沒有符合條件的資料!',
  strDate: '20260727',
  endDate: '20260728',
  data: [],
}

const EMPTY_LEDGER_SUCCESS = {
  covered_from: '2026-07-27',
  covered_to: '2026-07-28',
  gaps: [],
  windows: [{ from: '2026-07-27', to: '2026-07-28', source: 'fixture-success-window' }],
  events: {},
}

test('官方來源失敗必須從 checker 外部觀察到非零 exit', async () => {
  const files = await fixture({
    twseBody: { ...EMPTY_TWSE_SUCCESS, stat: 'ERROR', data: [] },
    ledger: EMPTY_LEDGER_SUCCESS,
  })
  const result = run(files)
  const output = `${result.stdout}${result.stderr}`
  assert.notEqual(result.status, 0, output)
  assert.match(output, /官方除權息日曆取數失敗|TWSE.*(?:stat|ERROR)/u, output)
})

test('TWT49U 只回無資料訊息時靠查詢窗與 SHA 驗證，仍拒絕有列或錯窗', async () => {
  const empty = { stat: '很抱歉，沒有符合條件的資料!' }
  const check = async twseBody => run(await fixture({ twseBody, ledger: EMPTY_LEDGER_SUCCESS }))
  const result = await check(empty)
  assert.equal(result.status, 0, result.stderr)
  assert.match(result.stdout, /NO_DATA、0 列、SHA 已驗/u)
  assert.equal((await check({ ...empty, data: [[]] })).status, 1)
  assert.equal((await check({ ...EMPTY_TWSE_SUCCESS, endDate: '20260727' })).status, 1)
})

test('官方來源成功且完整覆蓋的空集合可以通過', async () => {
  const files = await fixture({ twseBody: EMPTY_TWSE_SUCCESS, ledger: EMPTY_LEDGER_SUCCESS })
  const result = run(files)
  const output = `${result.stdout}${result.stderr}`
  assert.equal(result.status, 0, output)
  assert.match(output, /TWSE .*（NO_DATA、0 列、SHA 已驗）/u, output)
  assert.match(output, /PASS: 回看窗內所有除權息事件皆已還原/u, output)
})

test('官方 TWSE top-level fields/data 有事件而 scan 漏掉時必須失敗', async () => {
  const files = await fixture({
    twseBody: {
      stat: 'OK',
      strDate: '20260727',
      endDate: '20260728',
      fields: TWSE_FIELDS,
      data: [['115年07月28日', '2330', '100', '95', '5', '息']],
    },
    ledger: EMPTY_LEDGER_SUCCESS,
  })
  const result = run(files)
  const output = `${result.stdout}${result.stderr}`
  assert.notEqual(result.status, 0, output)
  assert.match(output, /2330.*2026-07-28\(Tue\)/su, output)
})

test('--calendar 指向 TPEx nested ledger 時必須真正讀 events，不得把 metadata key 當日曆', async () => {
  const files = await fixture({
    twseBody: EMPTY_TWSE_SUCCESS,
    ledger: {
      ...EMPTY_LEDGER_SUCCESS,
      events: {
        6488: [{
          date: '2026-07-28',
          cash: 5.7,
          stock_ratio: 0,
          sub_ratio: 0,
          sub_price: 0,
          kind: '除息',
          source: 'fixture',
        }],
      },
    },
  })
  const result = run(files)
  const output = `${result.stdout}${result.stderr}`
  assert.notEqual(result.status, 0, output)
  assert.match(output, /漏還原.*6488|6488.*2026-07-28\(Tue\)/su, output)
})

test('--calendar 的錯 schema 不得再把 metadata key 當成成功零事件', async () => {
  const files = await fixture({ twseBody: EMPTY_TWSE_SUCCESS, ledger: {} })
  const result = run(files)
  const output = `${result.stdout}${result.stderr}`
  assert.notEqual(result.status, 0, output)
  assert.match(output, /TPEx ledger schema|官方除權息日曆取數失敗/u, output)
})

test('TPEx ledger 尾端不足但 scan-pinned live raw 接上時，聯集完整才可通過', async () => {
  const files = await fixture({
    twseBody: EMPTY_TWSE_SUCCESS,
    ledger: {
      covered_from: '2026-07-27',
      covered_to: '2026-07-27',
      gaps: [],
      windows: [{ from: '2026-07-27', to: '2026-07-27', source: 'fixture-ledger' }],
      events: {},
    },
    tpexBody: [{
      ExRrightsExDividendDate: '1150728',
      SecuritiesCompanyCode: '9999',
      CashDividend: '0',
      StockDividendRatio: '0',
      SubscriptionRatioToNewSharesIssued: '0',
      SubscriptionPricePerShare: '0',
    }],
  })
  const result = run(files)
  const output = `${result.stdout}${result.stderr}`
  assert.equal(result.status, 0, output)
  assert.match(output, /聯集覆蓋 2026-07-27\(Mon\) ~ 2026-07-28\(Tue\)/u, output)
})

const EXDAILYQ_FIELDS = [
  '除權息日期', '代號', '名稱', '除權息前收盤價', '除權息參考價', '權值', '息值', '權值+息值',
  '權/息', '漲停價', '跌停價', '開始交易基準價', '減除股利參考價', '現金股利', '每仟股無償配股',
  '現金增資股數', '現金增資認購價', '公開承銷股數', '員工認購股數', '原股東認購股數', '按持股比例仟股認購',
]

function exDailyQRow({ date = '115/07/27', code = '9999', cash = '0', stockPerK = '0', subShares = '0', subPrice = '0', origShares = '0', perKSub = '0' } = {}) {
  return [date, code, `假股${code}`, '100', '98', '0', cash, cash, '除息', '110', '90', '98', '98', cash, stockPerK, subShares, subPrice, '0', '0', origShares, perKSub]
}

async function exDailyQFixture({
  exBody,
  nodes,
  tpexCoversWindow = true,
  tpexSource = 'TPEx exDailyQ',
  tpexBody = [{ ExRrightsExDividendDate: '1150729', SecuritiesCompanyCode: '9997', CashDividend: '0', StockDividendRatio: '0', SubscriptionRatioToNewSharesIssued: '0', SubscriptionPricePerShare: '0' }],
  ledger = { covered_from: '2026-06-30', covered_to: '2026-07-20', gaps: [], windows: [{ from: '2026-06-30', to: '2026-07-20', source: 'old-ledger-gap' }], events: {} },
}) {
  const twsePath = await writeJson(`twse-${crypto.randomUUID()}.json`, EMPTY_TWSE_SUCCESS)
  const tpexPath = await writeJson(`tpex-${crypto.randomUUID()}.json`, tpexBody)
  const exPath = await writeJson(`exdailyq-${crypto.randomUUID()}.json`, exBody)
  const ledgerPath = await writeJson(`ledger-${crypto.randomUUID()}.json`, ledger)
  const tpexDates = tpexBody.map((row) => rocToIso(row?.ExRrightsExDividendDate)).filter(Boolean).sort()
  const sources = [
    {
      source: 'TWSE historical ex-right/ex-dividend',
      url: 'https://www.twse.com.tw/rwd/zh/exRight/TWT49U?startDate=20260727&endDate=20260728&response=json',
      cache: twsePath,
      sha256: sha256(twsePath),
    },
    {
      source: 'TPEx ex-right/ex-dividend',
      url: 'https://www.tpex.org.tw/openapi/v1/tpex_exright_prepost',
      cache: tpexPath,
      sha256: sha256(tpexPath),
    },
  ]
  if (exBody !== null) {
    sources.push({
      source: 'TPEx exDailyQ',
      url: 'https://www.tpex.org.tw/www/zh-tw/bulletin/exDailyQ?startDate=2026%2F07%2F27&endDate=2026%2F07%2F28&response=json',
      cache: exPath,
      sha256: sha256(exPath),
    })
  }
  const scanPath = await writeJson(`scan-${crypto.randomUUID()}.json`, {
    metadata: {
      corporate_action_coverage: {
        requested_from: '2026-07-27',
        requested_to: '2026-07-28',
        tpex_live_from: tpexDates.at(0) ?? null,
        tpex_live_to: tpexDates.at(-1) ?? null,
        tpex_ledger_from: ledger?.covered_from ?? null,
        tpex_ledger_to: ledger?.covered_to ?? null,
        effective_from: '2026-07-27',
        tpex_covers_window: tpexCoversWindow,
        tpex_source: tpexSource,
      },
    },
    sources,
    rows: nodes,
  })
  return { scanPath, ledgerPath }
}

test('TPEx exDailyQ 單一來源在帳本缺口下仍通過，並跳過壞非普通股列', async () => {
  const rows = [
    exDailyQRow({ date: '115/07/27', code: '9999', cash: '2.5' }),
    exDailyQRow({ date: '115/07/28', code: '9998', stockPerK: '100', subShares: '1000', subPrice: '50', origShares: '2000', perKSub: '200' }),
    exDailyQRow({ date: 'bad', code: '00999B', cash: '--' }),
  ]
  const files = await exDailyQFixture({
    exBody: { stat: 'ok', date: '20260727~20260728', tables: [{ title: '', totalCount: rows.length, fields: EXDAILYQ_FIELDS, data: rows }] },
    nodes: [
      { ...node('9999', '上櫃', { ma20_dividends_in_window: [{ date: '2026-07-27(Mon)', cash: 2.5, stock_ratio: 0, sub_ratio: 0, sub_price: 0 }] }), name: '假股甲' },
      { ...node('9998', '上櫃', { ma20_dividends_in_window: [{ date: '2026-07-28(Tue)', cash: 0, stock_ratio: 0.1, sub_ratio: 0.1, sub_price: 50 }] }), name: '假股乙' },
    ],
  })
  const result = run(files)
  const output = `${result.stdout}${result.stderr}`
  assert.equal(result.status, 0, output)
  assert.match(output, /exDailyQ 3 列、SHA 已驗/u, output)
  assert.match(output, /PASS:/u, output)
})

test('TPEx exDailyQ 漏還原普通股事件必失敗', async () => {
  const rows = [exDailyQRow({ date: '115/07/28', code: '9998', stockPerK: '100' })]
  const files = await exDailyQFixture({
    exBody: { stat: 'ok', date: '20260727~20260728', tables: [{ title: '', totalCount: rows.length, fields: EXDAILYQ_FIELDS, data: rows }] },
    nodes: [{ ...node('9998', '上櫃', { ma20_dividends_in_window: [] }), name: '假股乙' }],
  })
  const result = run(files)
  const output = `${result.stdout}${result.stderr}`
  assert.notEqual(result.status, 0, output)
  assert.match(output, /漏還原.*9998|9998.*2026-07-28/su, output)
})

test('TPEx exDailyQ 日期錯、totalCount 錯、普通股數字讀不懂、全零事件、缺已知事件、tpex_covers_window=false 皆失敗', async () => {
  const prepostWithKnown = [{ ExRrightsExDividendDate: '1150728', SecuritiesCompanyCode: '9999', CashDividend: '2.5', StockDividendRatio: '0', SubscriptionRatioToNewSharesIssued: '0', SubscriptionPricePerShare: '0' }]
  const badCases = [
    { name: 'wrong date', exBody: { stat: 'ok', date: '20260726~20260728', tables: [{ title: '', totalCount: 0, fields: EXDAILYQ_FIELDS, data: [] }] }, expect: /date=/u },
    { name: 'wrong totalCount', exBody: { stat: 'ok', date: '20260727~20260728', tables: [{ title: '', totalCount: 1, fields: EXDAILYQ_FIELDS, data: [] }] }, expect: /totalCount=/u },
    { name: 'unreadable common stock number', exBody: { stat: 'ok', date: '20260727~20260728', tables: [{ title: '', totalCount: 1, fields: EXDAILYQ_FIELDS, data: [exDailyQRow({ code: '9998', cash: '--' })] }] }, expect: /現金股利/u },
    { name: 'all zero common stock action', exBody: { stat: 'ok', date: '20260727~20260728', tables: [{ title: '', totalCount: 1, fields: EXDAILYQ_FIELDS, data: [exDailyQRow({ code: '9998', cash: '0', stockPerK: '0', subShares: '0', subPrice: '0', origShares: '0', perKSub: '0' })] }] }, expect: /全為 0/u },
    { name: 'missing known prepost event (empty)', exBody: { stat: 'ok', date: '20260727~20260728', tables: [{ title: '', totalCount: 0, fields: EXDAILYQ_FIELDS, data: [] }] }, tpexBody: prepostWithKnown, expect: /缺少滾動快照已知事件 9999/u },
    { name: 'missing known prepost event (other stock)', exBody: { stat: 'ok', date: '20260727~20260728', tables: [{ title: '', totalCount: 1, fields: EXDAILYQ_FIELDS, data: [exDailyQRow({ date: '115/07/28', code: '9998', cash: '1.0' })] }] }, tpexBody: prepostWithKnown, expect: /缺少滾動快照已知事件 9999/u },
    { name: 'tpex_covers_window=false', exBody: { stat: 'ok', date: '20260727~20260728', tables: [{ title: '', totalCount: 0, fields: EXDAILYQ_FIELDS, data: [] }] }, tpexCoversWindow: false, expect: /tpex_covers_window=false/u },
    { name: 'unsupported tpex_source', exBody: { stat: 'ok', date: '20260727~20260728', tables: [{ title: '', totalCount: 0, fields: EXDAILYQ_FIELDS, data: [] }] }, tpexSource: 'TPEx unknown', expect: /不支援的 tpex_source/u },
  ]
  for (const tc of badCases) {
    const files = await exDailyQFixture({ exBody: tc.exBody, tpexBody: tc.tpexBody, nodes: [{ ...node('9998', '上櫃'), name: '假股乙' }], tpexCoversWindow: tc.tpexCoversWindow ?? true, tpexSource: tc.tpexSource ?? 'TPEx exDailyQ' })
    const result = run(files)
    const output = `${result.stdout}${result.stderr}`
    assert.notEqual(result.status, 0, `${tc.name}: ${output}`)
    assert.match(output, tc.expect, `${tc.name}: ${output}`)
  }
})

test('新格式 prepost 不得用帳本補涵蓋；live 本身涵蓋整段才通過', async () => {
  const shortPrepost = [{ ExRrightsExDividendDate: '1150728', SecuritiesCompanyCode: '9997', CashDividend: '0', StockDividendRatio: '0', SubscriptionRatioToNewSharesIssued: '0', SubscriptionPricePerShare: '0' }]
  const fullLedger = { covered_from: '2026-07-27', covered_to: '2026-07-28', gaps: [], windows: [{ from: '2026-07-27', to: '2026-07-28', source: 'fixture-full-ledger' }], events: {} }
  const blocked = run(await exDailyQFixture({
    exBody: null,
    tpexSource: 'TPEx tpex_exright_prepost',
    tpexBody: shortPrepost,
    ledger: fullLedger,
    nodes: [{ ...node('9998', '上櫃'), name: '假股乙' }],
  }))
  assert.notEqual(blocked.status, 0, `${blocked.stdout}${blocked.stderr}`)
  assert.match(`${blocked.stdout}${blocked.stderr}`, /新格式不得以帳本補涵蓋/u)

  const fullPrepost = [
    { ExRrightsExDividendDate: '1150727', SecuritiesCompanyCode: '9997', CashDividend: '0', StockDividendRatio: '0', SubscriptionRatioToNewSharesIssued: '0', SubscriptionPricePerShare: '0' },
    { ExRrightsExDividendDate: '1150728', SecuritiesCompanyCode: '9997', CashDividend: '0', StockDividendRatio: '0', SubscriptionRatioToNewSharesIssued: '0', SubscriptionPricePerShare: '0' },
  ]
  const passed = run(await exDailyQFixture({
    exBody: null,
    tpexSource: 'TPEx tpex_exright_prepost',
    tpexBody: fullPrepost,
    nodes: [{ ...node('9998', '上櫃'), name: '假股乙' }],
  }))
  assert.equal(passed.status, 0, `${passed.stdout}${passed.stderr}`)
  assert.match(passed.stdout, /live raw 2 列、SHA 已驗；覆蓋/u)
  assert.match(passed.stdout, /PASS:/u)

  // Major：新格式當天表只要求最早日 <= 起點，最後交易日沒有事件也應通過
  const earliestOnlyPrepost = [
    { ExRrightsExDividendDate: '1150727', SecuritiesCompanyCode: '9997', CashDividend: '0', StockDividendRatio: '0', SubscriptionRatioToNewSharesIssued: '0', SubscriptionPricePerShare: '0' },
  ]
  const noEndEvent = run(await exDailyQFixture({
    exBody: null,
    tpexSource: 'TPEx tpex_exright_prepost',
    tpexBody: earliestOnlyPrepost,
    nodes: [{ ...node('9998', '上櫃'), name: '假股乙' }],
  }))
  assert.equal(noEndEvent.status, 0, `${noEndEvent.stdout}${noEndEvent.stderr}`)
  assert.match(noEndEvent.stdout, /PASS:/u)
})

test('同表同日普通股出現多列事件（重複或分列）必失敗', async () => {
  const dupExDaily = run(await exDailyQFixture({
    exBody: {
      stat: 'ok',
      date: '20260727~20260728',
      tables: [{
        title: '',
        totalCount: 2,
        fields: EXDAILYQ_FIELDS,
        data: [
          exDailyQRow({ date: '115/07/28', code: '9998', cash: '2.5' }),
          exDailyQRow({ date: '115/07/28', code: '9998', cash: '2.50' }),
        ],
      }],
    },
    nodes: [{ ...node('9998', '上櫃', { ma20_dividends_in_window: [{ date: '2026-07-28(Tue)', cash: 2.5 }] }), name: '假股乙' }],
  }))
  assert.notEqual(dupExDaily.status, 0, `${dupExDaily.stdout}${dupExDaily.stderr}`)
  assert.match(`${dupExDaily.stdout}${dupExDaily.stderr}`, /多列事件/u)

  const dupPrepostInExMode = run(await exDailyQFixture({
    exBody: { stat: 'ok', date: '20260727~20260728', tables: [{ title: '', totalCount: 0, fields: EXDAILYQ_FIELDS, data: [] }] },
    tpexBody: [
      { ExRrightsExDividendDate: '1150728', SecuritiesCompanyCode: '9999', CashDividend: '2.5', StockDividendRatio: '0', SubscriptionRatioToNewSharesIssued: '0', SubscriptionPricePerShare: '0' },
      { ExRrightsExDividendDate: '1150728', SecuritiesCompanyCode: '9999', CashDividend: '0', StockDividendRatio: '0.1', SubscriptionRatioToNewSharesIssued: '0', SubscriptionPricePerShare: '0' },
    ],
    nodes: [{ ...node('9998', '上櫃'), name: '假股乙' }],
  }))
  assert.notEqual(dupPrepostInExMode.status, 0, `${dupPrepostInExMode.stdout}${dupPrepostInExMode.stderr}`)
  assert.match(`${dupPrepostInExMode.stdout}${dupPrepostInExMode.stderr}`, /多列事件/u)

  const dupPrepostMode = run(await exDailyQFixture({
    exBody: null,
    tpexSource: 'TPEx tpex_exright_prepost',
    tpexBody: [
      { ExRrightsExDividendDate: '1150727', SecuritiesCompanyCode: '9999', CashDividend: '2.5', StockDividendRatio: '0', SubscriptionRatioToNewSharesIssued: '0', SubscriptionPricePerShare: '0' },
      { ExRrightsExDividendDate: '1150727', SecuritiesCompanyCode: '9999', CashDividend: '2.50', StockDividendRatio: '0', SubscriptionRatioToNewSharesIssued: '0', SubscriptionPricePerShare: '0' },
    ],
    nodes: [{ ...node('9998', '上櫃'), name: '假股乙' }],
  }))
  assert.notEqual(dupPrepostMode.status, 0, `${dupPrepostMode.stdout}${dupPrepostMode.stderr}`)
  assert.match(`${dupPrepostMode.stdout}${dupPrepostMode.stderr}`, /多列事件/u)
})

test('預設不帶 --calendar 只讀合併好的 live.json；顯式 --calendar 忽略旁邊 live；excluded 標 verified=true 必失敗', async () => {
  // 1) 隔離副本：底表涵蓋不足，live.json 是完整合併表，不帶 --calendar 通過
  const isoRoot = path.join(workDir, `iso-ma20-${crypto.randomUUID()}`)
  const isoTools = path.join(isoRoot, 'tools')
  const isoLib = path.join(isoTools, 'lib')
  const isoData = path.join(isoRoot, 'data')
  fs.mkdirSync(isoTools, { recursive: true })
  fs.mkdirSync(isoData, { recursive: true })
  fs.copyFileSync(path.join(toolsDir, 'check-ma20-coverage.mjs'), path.join(isoTools, 'check-ma20-coverage.mjs'))
  for (const name of fs.readdirSync(toolsDir)) {
    if (name === 'check-ma20-coverage.mjs' || !name.endsWith('.mjs') || name.endsWith('.test.mjs')) continue
    fs.symlinkSync(path.join(toolsDir, name), path.join(isoTools, name))
  }
  fs.symlinkSync(path.join(toolsDir, 'lib'), isoLib)
  const twseBody = { stat: 'OK', strDate: '20260727', endDate: '20260728', fields: TWSE_FIELDS, data: [] }
  const twsePath = path.join(isoRoot, 'twse.json')
  const tpexPath = path.join(isoRoot, 'tpex.json')
  fs.writeFileSync(twsePath, JSON.stringify(twseBody))
  fs.writeFileSync(tpexPath, JSON.stringify([]))
  fs.writeFileSync(path.join(isoData, 'tpex-corporate-actions.json'), JSON.stringify({
    windows: [{ from: '2026-07-20', to: '2026-07-27', source: 'base' }],
    events: {},
    covered_from: '2026-07-20',
    covered_to: '2026-07-27',
    gaps: [],
  }))
  fs.writeFileSync(path.join(isoData, 'tpex-corporate-actions.live.json'), JSON.stringify({
    windows: [
      { from: '2026-07-20', to: '2026-07-27', source: 'base' },
      { from: '2026-07-27', to: '2026-07-28', source: 'exDailyQ', as_of: '2026-07-28', source_sha256: 'a'.repeat(64), row_count: 1 },
    ],
    events: { '9998': [{ date: '2026-07-28', cash: 2.5, stock_ratio: 0, sub_ratio: 0, sub_price: 0, kind: '除息', source: 'exDailyQ', as_of: '2026-07-28' }] },
    excluded: [],
    revisions: [],
    covered_from: '2026-07-20',
    covered_to: '2026-07-28',
    gaps: [],
  }))
  const isoScanPath = path.join(isoRoot, 'scan.json')
  fs.writeFileSync(isoScanPath, JSON.stringify({
    metadata: {
      corporate_action_coverage: {
        requested_from: '2026-07-27',
        requested_to: '2026-07-28',
        tpex_live_from: null,
        tpex_live_to: null,
        tpex_ledger_from: '2026-07-20',
        tpex_ledger_to: '2026-07-28',
      },
    },
    sources: [
      { source: 'TWSE historical ex-right/ex-dividend', url: 'https://www.twse.com.tw/rwd/zh/exRight/TWT49U?startDate=20260727&endDate=20260728&response=json', cache: twsePath, sha256: sha256(twsePath) },
      { source: 'TPEx ex-right/ex-dividend', url: 'https://www.tpex.org.tw/openapi/v1/tpex_exright_prepost', cache: tpexPath, sha256: sha256(tpexPath) },
    ],
    rows: [
      { ...node('9997', '上市'), name: '假股丙' },
      { ...node('9998', '上櫃', { ma20_dividends_in_window: [{ date: '2026-07-28(Tue)', cash: 2.5 }] }), name: '假股甲' },
    ],
  }))
  const mergedOk = spawnSync(process.execPath, [path.join(isoTools, 'check-ma20-coverage.mjs'), 'ep99', '--scan', isoScanPath], { encoding: 'utf8' })
  assert.equal(mergedOk.status, 0, `${mergedOk.stdout}${mergedOk.stderr}`)
  assert.match(mergedOk.stdout, /PASS:/u)

  // 2) 顯式 --calendar 只讀指定底表，忽略旁邊 live（因此 covered_to 停在 07-27 與 metadata 07-28 不符而失敗）
  const explicitRes = spawnSync(process.execPath, [
    path.join(isoTools, 'check-ma20-coverage.mjs'), 'ep99', '--scan', isoScanPath,
    '--calendar', path.join(isoData, 'tpex-corporate-actions.json'),
  ], { encoding: 'utf8' })
  assert.notEqual(explicitRes.status, 0)
  assert.match(`${explicitRes.stdout}${explicitRes.stderr}`, /ledger range/u)

  // 3) excluded 清單內壞股（含 date:null 月份重疊）若 scan 仍標 ma20_adjust_verified=true 必失敗
  const badStockFx = await fixture({
    twseBody,
    ledger: {
      windows: [{ from: '2026-07-27', to: '2026-07-28', source: 'base' }],
      events: {},
      excluded: [
        { stock_id: '9999', date: null, field: '除權息日期', reason: '日期壞掉', from: '2026-07-01', to: '2026-07-31', last: null },
      ],
      covered_from: '2026-07-27',
      covered_to: '2026-07-28',
      gaps: [],
    },
    nodes: [{ ...node('9997', '上市'), name: '假股丙' }, { ...node('9999', '上櫃'), name: '假股甲' }],
  })
  const badStockRes = run(badStockFx)
  assert.notEqual(badStockRes.status, 0)
  assert.match(`${badStockRes.stdout}${badStockRes.stderr}`, /9999.*日期不明.*除權息日期/u)

  // 4) excluded 的壞列（特定日期）已被 tpexLive 蓋過時，同股另一天的有效帳本事件仍須保留且通過檢查
  const overrideFx = await fixture({
    twseBody,
    tpexBody: [{
      SecuritiesCompanyCode: '9998',
      ExRrightsExDividendDate: '1150728',
      CashDividend: '2.5',
      StockDividendRatio: '0',
      SubscriptionRatioToNewSharesIssued: '0',
      SubscriptionPricePerShare: '0',
    }],
    ledger: {
      windows: [{ from: '2026-07-27', to: '2026-07-28', source: 'base' }],
      events: {
        '9998': [{ date: '2026-07-27', cash: 1.0, stock_ratio: 0, sub_ratio: 0, sub_price: 0 }],
      },
      excluded: [
        { stock_id: '9998', date: '2026-07-28', field: '現金股利', reason: 'bad', from: '2026-07-01', to: '2026-07-31', last: null },
      ],
      covered_from: '2026-07-27',
      covered_to: '2026-07-28',
      gaps: [],
    },
    nodes: [
      { ...node('9997', '上市'), name: '假股丙' },
      { ...node('9998', '上櫃', {
        ma20_dividends_in_window: [
          { date: '2026-07-27(Mon)', cash: 1.0 },
          { date: '2026-07-28(Tue)', cash: 2.5 },
        ],
      }), name: '假股甲' },
    ],
  })
  const overrideRes = run(overrideFx)
  assert.equal(overrideRes.status, 0, `${overrideRes.stdout}${overrideRes.stderr}`)

  // 4b) 負例牙齒：同份帳本若 scan 漏掉 07-27 的還原紀錄，新版必須變紅（證明 ignoreKeys 真的保留 07-27）
  const overrideMissFx = await fixture({
    twseBody,
    tpexBody: [{
      SecuritiesCompanyCode: '9998',
      ExRrightsExDividendDate: '1150728',
      CashDividend: '2.5',
      StockDividendRatio: '0',
      SubscriptionRatioToNewSharesIssued: '0',
      SubscriptionPricePerShare: '0',
    }],
    ledger: {
      windows: [{ from: '2026-07-27', to: '2026-07-28', source: 'base' }],
      events: {
        '9998': [{ date: '2026-07-27', cash: 1.0, stock_ratio: 0, sub_ratio: 0, sub_price: 0 }],
      },
      excluded: [
        { stock_id: '9998', date: '2026-07-28', field: '現金股利', reason: 'bad', from: '2026-07-01', to: '2026-07-31', last: null },
      ],
      covered_from: '2026-07-27',
      covered_to: '2026-07-28',
      gaps: [],
    },
    nodes: [
      { ...node('9997', '上市'), name: '假股丙' },
      { ...node('9998', '上櫃', {
        ma20_dividends_in_window: [{ date: '2026-07-28(Tue)', cash: 2.5 }],
      }), name: '假股甲' },
    ],
  })
  const overrideMissRes = run(overrideMissFx)
  assert.notEqual(overrideMissRes.status, 0)
  assert.match(`${overrideMissRes.stdout}${overrideMissRes.stderr}`, /9998.*2026-07-27/u)
})

test('JP-120 已標資料不全的單檔壞除權息（prepost／TWT49U／exDailyQ）可通過；沒標卻缺或留 ma20 必擋', async () => {
  const incompleteNode = (sid, market) => ({
    ...node(sid, market, {
      ma20: null,
      ma20_adjust_verified: null,
      corporate_action_verified: false,
      ma20_dividends_in_window: [],
    }),
    name: sid === '9998' ? '假股乙' : '假股甲',
    gates: { corporate_action_verified: false },
    status: { trigger: false, label: '資料不全' },
  })
  const patchScanMeta = async (scanPath, patch) => {
    const doc = JSON.parse(fs.readFileSync(scanPath, 'utf8'))
    patch(doc)
    await writeFile(scanPath, `${JSON.stringify(doc, null, 2)}\n`)
  }

  // 1) TPEx prepost CashDividend='--'
  const prepostBad = [
    { ExRrightsExDividendDate: '1150727', SecuritiesCompanyCode: '9997', CashDividend: '0', StockDividendRatio: '0', SubscriptionRatioToNewSharesIssued: '0', SubscriptionPricePerShare: '0' },
    { ExRrightsExDividendDate: '1150728', SecuritiesCompanyCode: '9998', CashDividend: '--', StockDividendRatio: '0', SubscriptionRatioToNewSharesIssued: '0', SubscriptionPricePerShare: '0' },
  ]
  const prepostOk = await exDailyQFixture({
    exBody: null,
    tpexSource: 'TPEx tpex_exright_prepost',
    tpexBody: prepostBad,
    nodes: [incompleteNode('9998', '上櫃')],
  })
  await patchScanMeta(prepostOk.scanPath, (doc) => {
    doc.metadata.corporate_action_coverage.unverified_stocks = ['9998']
    doc.metadata.unreadable_cells = [{ file: 'tpex_prepost.json', date: '2026-07-28', stock_id: '9998', field: 'CashDividend', raw_value: '--' }]
  })
  const prepostOkRes = run(prepostOk)
  assert.equal(prepostOkRes.status, 0, `${prepostOkRes.stdout}${prepostOkRes.stderr}`)

  const prepostUnmarked = await exDailyQFixture({
    exBody: null,
    tpexSource: 'TPEx tpex_exright_prepost',
    tpexBody: prepostBad,
    nodes: [incompleteNode('9998', '上櫃')],
  })
  assert.notEqual(run(prepostUnmarked).status, 0)

  const prepostWithMa20 = await exDailyQFixture({
    exBody: null,
    tpexSource: 'TPEx tpex_exright_prepost',
    tpexBody: prepostBad,
    nodes: [{ ...node('9998', '上櫃', { ma20: 100, ma20_adjust_verified: null }), name: '假股乙', gates: { corporate_action_verified: false }, status: { trigger: false, label: '資料不全' } }],
  })
  await patchScanMeta(prepostWithMa20.scanPath, (doc) => {
    doc.metadata.corporate_action_coverage.unverified_stocks = ['9998']
    doc.metadata.unreadable_cells = [{ file: 'tpex_prepost.json', date: '2026-07-28', stock_id: '9998', field: 'CashDividend', raw_value: '--' }]
  })
  assert.notEqual(run(prepostWithMa20).status, 0)

  // 2) TWSE TWT49U 事件有效但明細壞格導致已標資料不全
  const twseFiles = await fixture({
    twseBody: {
      stat: 'OK',
      strDate: '20260727',
      endDate: '20260728',
      fields: TWSE_FIELDS,
      data: [['115年07月28日', '9999', '100', '95', '5', '權息']],
    },
    ledger: EMPTY_LEDGER_SUCCESS,
    nodes: [incompleteNode('9999', '上市')],
  })
  await patchScanMeta(twseFiles.scanPath, (doc) => {
    doc.metadata.corporate_action_coverage.unverified_stocks = ['9999']
    doc.metadata.unreadable_cells = [{ file: 'twse_exright_detail_9999_20260728.json', date: '2026-07-28', stock_id: '9999', field: '(每股配發現金股利)除息', raw_value: '註3' }]
  })
  const twseOkRes = run(twseFiles)
  assert.equal(twseOkRes.status, 0, `${twseOkRes.stdout}${twseOkRes.stderr}`)

  const twseUnmarked = await fixture({
    twseBody: {
      stat: 'OK',
      strDate: '20260727',
      endDate: '20260728',
      fields: TWSE_FIELDS,
      data: [['115年07月28日', '9999', '100', '95', '5', '權息']],
    },
    ledger: EMPTY_LEDGER_SUCCESS,
    nodes: [{ ...node('9999', '上市', { ma20: 100 }), name: '假股甲' }],
  })
  assert.notEqual(run(twseUnmarked).status, 0)

  // 3) TPEx exDailyQ 單檔壞格已標資料不全
  const exOk = await exDailyQFixture({
    exBody: {
      stat: 'ok',
      date: '20260727~20260728',
      tables: [{
        title: '',
        totalCount: 2,
        fields: EXDAILYQ_FIELDS,
        data: [
          exDailyQRow({ date: '115/07/27', code: '9999', cash: '2.5' }),
          exDailyQRow({ date: '115/07/28', code: '9998', cash: '註3' }),
        ],
      }],
    },
    nodes: [
      { ...node('9999', '上櫃', { ma20_dividends_in_window: [{ date: '2026-07-27(Mon)', cash: 2.5, stock_ratio: 0, sub_ratio: 0, sub_price: 0 }] }), name: '假股甲' },
      incompleteNode('9998', '上櫃'),
    ],
  })
  await patchScanMeta(exOk.scanPath, (doc) => {
    doc.metadata.corporate_action_coverage.unverified_stocks = ['9998']
    doc.metadata.unreadable_cells = [{ file: 'tpex_exdailyq_20260727_20260728.json', date: '2026-07-28', stock_id: '9998', field: '現金股利', raw_value: '註3' }]
  })
  const exOkRes = run(exOk)
  assert.equal(exOkRes.status, 0, `${exOkRes.stdout}${exOkRes.stderr}`)
})

test('缺少空白代表 0 白名單 JSON 時 ENOENT 必須原樣拋出，不得被已標資料不全吞掉', async () => {
  const isoRoot = await mkdtemp(path.join(os.tmpdir(), 'check-ma20-no-whitelist-'))
  try {
    const isoTools = path.join(isoRoot, 'tools')
    fs.cpSync(toolsDir, isoTools, {
      recursive: true,
      filter: (src) => !src.includes('__pycache__') && !src.endsWith('.test.mjs'),
    })
    const incomplete = {
      ...node('9998', '上櫃', {
        ma20: null,
        ma20_adjust_verified: null,
        corporate_action_verified: false,
        ma20_dividends_in_window: [],
      }),
      name: '假股乙',
      gates: { corporate_action_verified: false },
      status: { trigger: false, label: '資料不全' },
    }
    const files = await exDailyQFixture({
      exBody: null,
      tpexSource: 'TPEx tpex_exright_prepost',
      tpexBody: [
        { ExRrightsExDividendDate: '1150727', SecuritiesCompanyCode: '9997', CashDividend: '0', StockDividendRatio: '0', SubscriptionRatioToNewSharesIssued: '0', SubscriptionPricePerShare: '0' },
        { ExRrightsExDividendDate: '1150728', SecuritiesCompanyCode: '9998', CashDividend: '0', StockDividendRatio: '', SubscriptionRatioToNewSharesIssued: '0', SubscriptionPricePerShare: '0' },
      ],
      nodes: [incomplete],
    })
    const doc = JSON.parse(fs.readFileSync(files.scanPath, 'utf8'))
    doc.metadata.corporate_action_coverage.unverified_stocks = ['9998']
    doc.metadata.unreadable_cells = [{ file: 'tpex_prepost.json', date: '2026-07-28', stock_id: '9998', field: 'StockDividendRatio', raw_value: '' }]
    await writeFile(files.scanPath, `${JSON.stringify(doc, null, 2)}\n`)
    const res = spawnSync(process.execPath, [
      path.join(isoTools, 'check-ma20-coverage.mjs'),
      'ep99',
      '--scan', files.scanPath,
      '--calendar', files.ledgerPath,
    ], { encoding: 'utf8' })
    const output = `${res.stdout}${res.stderr}`
    assert.notEqual(res.status, 0, output)
    assert.match(output, /ENOENT|official-empty-means-zero-fields\.json/u, output)
  } finally {
    await rm(isoRoot, { recursive: true, force: true })
  }
})

test('TWSE TWT49U 短列與壞 before/reference：已標資料不全可跳過，未標必失敗', async () => {
  const incomplete = {
    ...node('9999', '上市', {
      ma20: null,
      ma20_adjust_verified: null,
      corporate_action_verified: false,
      ma20_dividends_in_window: [],
    }),
    name: '假股甲',
    gates: { corporate_action_verified: false },
    status: { trigger: false, label: '資料不全' },
  }
  const cases = [
    ['short', ['115年07月28日', '9999', '100', '95', '5']],
    ['bad-before', ['115年07月28日', '9999', '--', '95', '5', '息']],
    ['bad-ref', ['115年07月28日', '9999', '100', '--', '5', '息']],
  ]
  for (const [label, row] of cases) {
    const twseBody = { stat: 'OK', strDate: '20260727', endDate: '20260728', fields: TWSE_FIELDS, data: [row] }
    const marked = await fixture({ twseBody, ledger: EMPTY_LEDGER_SUCCESS, nodes: [incomplete] })
    const doc = JSON.parse(fs.readFileSync(marked.scanPath, 'utf8'))
    doc.metadata.corporate_action_coverage.unverified_stocks = ['9999']
    doc.metadata.unreadable_cells = [{ file: 'twse_exright.json', date: '2026-07-28', stock_id: '9999', field: label, raw_value: label === 'short' ? '<missing>' : '--' }]
    await writeFile(marked.scanPath, `${JSON.stringify(doc, null, 2)}\n`)
    const okRes = run(marked)
    assert.equal(okRes.status, 0, `${label} marked:\n${okRes.stdout}${okRes.stderr}`)

    const unmarked = await fixture({ twseBody, ledger: EMPTY_LEDGER_SUCCESS, nodes: [incomplete] })
    const badRes = run(unmarked)
    assert.notEqual(badRes.status, 0, `${label} unmarked should fail`)
  }
})
