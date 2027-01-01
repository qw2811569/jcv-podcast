#!/usr/bin/env node
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import test from 'node:test'

import {
  adjustedTotalReturnPct,
  fetchOfficial,
  freezeRaw,
  podcastDir,
  sha256,
  isHistoricalCacheKey,
  isOfficialNoDataResponse,
  isTpexNotPublishedResponse,
  isTwseNotPublishedResponse,
  isWeekendCacheKey,
} from './market-fetch.mjs'

function sectorFixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sector-actions-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const write = (file, body) => fs.writeFileSync(path.join(root, file), JSON.stringify(body))
  const cache = (key, body) => write(`.cache/official/${key}.json`, body)
  for (const dir of ['tools/lib', 'data', '.cache/official']) fs.mkdirSync(path.join(root, dir), { recursive: true })
  for (const file of ['collect-sector-board', 'check-sector-board', 'lib/market-fetch', 'lib/tpex-corporate-actions', 'lib/calendar-date', 'lib/sha256', 'lib/shared-rules', 'lib/strict-number', 'lib/official-vm-transport',
    'lib/postclose-step-result', 'lib/ordinary-share', 'lib/market-pack-quote-raw', 'lib/slot-params', 'lib/sector-card-window']) {
    const name = `tools/${file}.mjs`
    fs.copyFileSync(path.join(podcastDir, name), path.join(root, name))
  }
  fs.copyFileSync(path.join(podcastDir, 'tools/lib/shared-rules.json'), path.join(root, 'tools/lib/shared-rules.json'))
  fs.copyFileSync(path.join(podcastDir, 'data/official-empty-means-zero-fields.json'), path.join(root, 'data/official-empty-means-zero-fields.json'))
  write('data/ordinary-share-rule.json', {
    conditions: { code_pattern: '^[0-9]{4}$', must_exist_in_official_master: true, excluded_industry_codes: [] },
    canary_set: { must_include: [{ code: '9999' }], must_exclude: [] },
  })
  write('data/sector-taxonomy.json', { version: 'fixture', groups: {}, catch_all_group_ids: ['其他'] })
  const baseline = '2026-08-14', end = '2026-08-21'
  write('market-pack.json', {
    episode: 85, baseline_date: baseline, as_of: end, session_dates: [end], source_evidence: [],
    rows: ['twse', 'tpex'].map(market => ({ market, date: end, breadth: { universe_count: 1 } })),
  })
  for (const date of ['20260814', '20260821']) {
    cache(`mi_${date}`, { stat: 'OK', tables: [{ fields: ['證券代號', '證券名稱', '收盤價', '成交金額'], data: [['9999', '假股甲', 100, 1]] }] })
    cache(`tpex_q_${date}`, { tables: [{ fields: ['代號', '名稱', '收盤', '成交金額'], data: [['9998', '假股甲', 100, 1]] }] })
  }
  cache('twse_master', [{ 公司代號: '9999', 出表日期: '1150821' }])
  cache('tpex_master', [{ SecuritiesCompanyCode: '9998', Date: '1150821' }])
  cache('twse_newlisting', { fields: ['公司代號', '公司簡稱', '股票上市買賣日期'], data: [] })
  cache('tpex_exright_prepost', [{
    SecuritiesCompanyCode: '9998',
    ExRrightsExDividendDate: '1150819',
    CashDividend: '2',
    StockDividendRatio: '0',
    SubscriptionRatioToNewSharesIssued: '0',
    SubscriptionPricePerShare: '0',
  }])
  const run = (...args) => spawnSync(process.execPath, args, {
    cwd: root, env: { ...process.env, PODCAST_OFFICIAL_OFFLINE: '1' }, encoding: 'utf8',
  })
  const collect = body => {
    cache('twse_exright_20260814_20260821', body)
    return run('tools/collect-sector-board.mjs', '--episode', 'ep85', '--baseline', baseline, '--end', end, '--out', root)
  }
  return { root, collect, run, cache }
}

const noActions = { stat: '很抱歉，沒有符合條件的資料!' }

test('TWT49U 只有無資料訊息：族群榜保留查詢證據、上櫃事件並通過 checker', t => {
  const { root, collect, run } = sectorFixture(t)
  const result = collect(noActions)
  assert.equal(result.status, 0, result.stderr)
  const draft = 'sector-board.draft.json'
  const scan = JSON.parse(fs.readFileSync(path.join(root, draft)))
  const source = scan.source_evidence.find(item => item.source_id === 'twse_corporate_actions')
  assert.equal(source.endpoint, 'TWSE TWT49U')
  assert.equal(source.returned_date, '2026-08-21')
  assert.equal(source.date_semantics, 'query_end_date')
  assert.equal(source.raw_sha256, sha256(JSON.stringify(noActions)))
  assert.equal(source.row_count, 0)
  assert.deepEqual(scan.rows.find(row => row.security.market === 'twse').measures.corporate_actions, [])
  assert.equal(scan.rows.find(row => row.security.market === 'tpex').measures.published_return_pct, 2)
  const check = run('tools/check-sector-board.mjs', '--scan', draft, '--market-pack', 'market-pack.json')
  assert.equal(check.status, 0, check.stderr)
})

test('TWT49U 缺欄、其他狀態、無資料卻有列都不能產榜', t => {
  const { collect } = sectorFixture(t)
  const fields = ['資料日期', '股票代號', '權值+息值', '權/息', '詳細資料']
  for (const [body, reason] of [
    [{ stat: 'OK', data: [] }, /欄名找不到/],
    [{ stat: '系統忙碌', fields, data: [] }, /系統忙碌/],
    [{ stat: '日期超過今天', fields, data: [] }, /日期超過今天/],
    [{ stat: noActions.stat + ' ', fields, data: [] }, /stat=/],
    [{ ...noActions, strDate: '20260814', endDate: '20260820' }, /日期與查詢範圍不一致/],
    [{ ...noActions, data: null }, /NO_DATA/],
    [{ ...noActions, fields, data: [['115年08月19日', '9999', 2, '息', '']] }, /NO_DATA/],
  ]) {
    const result = collect(body)
    assert.equal(result.status, 1, result.stderr)
    assert.match(result.stderr, reason)
  }
})

test('TPEx tpex_exright_prepost 缺任一數值欄時，collect-sector-board 必須 exit 1、標出表名與欄名且不產榜', t => {
  for (const missingField of [
    'CashDividend',
    'StockDividendRatio',
    'SubscriptionRatioToNewSharesIssued',
    'SubscriptionPricePerShare',
  ]) {
    const { root, collect, cache } = sectorFixture(t)
    const row = {
      SecuritiesCompanyCode: '9998',
      ExRrightsExDividendDate: '1150819',
      CashDividend: '2',
      StockDividendRatio: '0',
      SubscriptionRatioToNewSharesIssued: '0',
      SubscriptionPricePerShare: '0',
    }
    delete row[missingField]
    cache('tpex_exright_prepost', [row])
    const result = collect(noActions)
    assert.equal(result.status, 1, `${missingField} 缺欄應失敗：${result.stderr}`)
    assert.match(result.stderr, /TPEx tpex_exright_prepost/)
    assert.match(result.stderr, new RegExp(missingField))
    assert.equal(fs.existsSync(path.join(root, 'sector-board.draft.json')), false)
  }
})

test('純現金股利退化為 (P1 + cash) / P0 - 1', () => {
  const actual = adjustedTotalReturnPct(100, 98, [{
    date: '2026-07-27',
    cash_dividend: 5,
  }])
  assert.ok(Math.abs(actual - 3) < 1e-12)
})

test('現金加配股以期末持股與現金流計總報酬', () => {
  const actual = adjustedTotalReturnPct(100, 92, [{
    date: '2026-07-27',
    cash_dividend: 2,
    stock_dividend_ratio: 0.1,
  }])
  assert.ok(Math.abs(actual - 3.2) < 1e-12)
})

test('多事件按日期序，第二次股利依第一次配股後持股數計', () => {
  const actual = adjustedTotalReturnPct(100, 90, [{
    date: '2026-07-29',
    cash_dividend: 5,
  }, {
    date: '2026-07-27',
    stock_dividend_ratio: 0.1,
  }])
  // 7/27 後持有 1.1 股，7/29 現金流為 1.1 * 5；期末市值為 1.1 * 90。
  assert.ok(Math.abs(actual - 4.5) < 1e-12)
})

test('現增認購款列負現金流、認購股列期末持股', () => {
  const actual = adjustedTotalReturnPct(100, 95, [{
    date: '2026-07-28',
    subscription_ratio: 0.2,
    subscription_price: 50,
  }])
  assert.ok(Math.abs(actual - 4) < 1e-12)
})

test('content-addressed raw 原子寫入，已存在的半截檔不得靠檔名被信任', (t) => {
  const payload = { fixture: 'freezeRaw-repair', process: process.pid }
  const hash = freezeRaw(payload)
  const rawPath = path.join(podcastDir, 'data/raw', `${hash}.json`)
  t.after(() => fs.rmSync(rawPath, { force: true }))

  fs.writeFileSync(rawPath, '{"partial":')
  assert.equal(freezeRaw(payload), hash)
  assert.deepEqual(JSON.parse(fs.readFileSync(rawPath, 'utf8')), payload)
})

test('forceRefresh 不把同日期舊 cache 當成最新官方 payload', async (t) => {
  const cacheKey = 'fixture_force_refresh_20991231'
  const cachePath = path.join(podcastDir, '.cache/official', `${cacheKey}.json`)
  const originalFetch = globalThis.fetch
  const createdRaw = []
  let revision = 1
  globalThis.fetch = async () => ({
    ok: true,
    headers: { get: () => 'application/json' },
    // fetchOfficial 走 text() 再自己 parse（半截 body 與非 JSON 回應要分得開），
    // stub 必須跟著給 text，否則測試會撞 `res.text is not a function`。
    text: async () => JSON.stringify({ date: '20991231', fixture_revision: revision }),
  })
  t.after(() => {
    globalThis.fetch = originalFetch
    if (fs.existsSync(cachePath)) fs.rmSync(cachePath)
    for (const rawPath of createdRaw) if (fs.existsSync(rawPath)) fs.rmSync(rawPath)
  })

  const first = await fetchOfficial('https://fixture.invalid/official', cacheKey, { forceRefresh: true })
  createdRaw.push(path.join(podcastDir, 'data/raw', `${first.raw_sha256}.json`))
  revision = 2
  const cached = await fetchOfficial('https://fixture.invalid/official', cacheKey)
  assert.equal(cached.json.fixture_revision, 1)
  assert.equal(cached.fromCache, true)

  const refreshed = await fetchOfficial('https://fixture.invalid/official', cacheKey, { forceRefresh: true })
  createdRaw.push(path.join(podcastDir, 'data/raw', `${refreshed.raw_sha256}.json`))
  assert.equal(refreshed.json.fixture_revision, 2)
  assert.equal(refreshed.fromCache, false)
  assert.notEqual(refreshed.raw_sha256, first.raw_sha256)
})

test('連線層失敗會重試，永久性錯誤不重試', async (t) => {
  const originalFetch = globalThis.fetch
  t.after(() => { globalThis.fetch = originalFetch })

  // 連線被重置：retriable，應該重試到成功
  let connCalls = 0
  globalThis.fetch = async () => {
    connCalls += 1
    if (connCalls < 3) throw new TypeError('fetch failed')
    return {
      ok: true,
      headers: { get: () => 'application/json' },
      text: async () => JSON.stringify({ ok: true }),
    }
  }
  const cacheKey = `fixture_retry_${process.pid}`
  const cachePath = path.join(podcastDir, '.cache/official', `${cacheKey}.json`)
  const recovered = await fetchOfficial('https://fixture.invalid/x', cacheKey, { forceRefresh: true })
  assert.equal(connCalls, 3)
  assert.equal(recovered.json.ok, true)
  fs.rmSync(cachePath, { force: true })
  fs.rmSync(path.join(podcastDir, 'data/raw', `${recovered.raw_sha256}.json`), { force: true })

  // HTTP 200 後讀 body 到一半 terminated 仍是連線層短暫錯誤，
  // 不得因為發生在 res.text() 就失去 retriable 標記。
  let bodyCalls = 0
  globalThis.fetch = async () => ({
    ok: true,
    headers: { get: () => 'application/json' },
    text: async () => {
      bodyCalls += 1
      if (bodyCalls < 3) throw new TypeError('terminated')
      return JSON.stringify({ recovered: true })
    },
  })
  const bodyKey = `fixture_body_retry_${process.pid}`
  const bodyCachePath = path.join(podcastDir, '.cache/official', `${bodyKey}.json`)
  const bodyRecovered = await fetchOfficial('https://fixture.invalid/body', bodyKey, { forceRefresh: true })
  assert.equal(bodyCalls, 3)
  assert.equal(bodyRecovered.json.recovered, true)
  fs.rmSync(bodyCachePath, { force: true })
  fs.rmSync(path.join(podcastDir, 'data/raw', `${bodyRecovered.raw_sha256}.json`), { force: true })

  // 4xx：永久性，只能打一次
  let clientCalls = 0
  globalThis.fetch = async () => {
    clientCalls += 1
    return { ok: false, status: 404, headers: { get: () => 'text/html' } }
  }
  await assert.rejects(
    () => fetchOfficial('https://fixture.invalid/y', `fixture_404_${process.pid}`, { forceRefresh: true }),
    /HTTP 404/,
  )
  assert.equal(clientCalls, 1, '4xx 不得重試')

  // stub 缺方法（程式錯誤）：opt-in 之下不得重試
  let brokenCalls = 0
  globalThis.fetch = async () => {
    brokenCalls += 1
    return { ok: true, headers: { get: () => 'application/json' } } // 故意沒有 text
  }
  await assert.rejects(
    () => fetchOfficial('https://fixture.invalid/z', `fixture_broken_${process.pid}`, { forceRefresh: true }),
  )
  assert.equal(brokenCalls, 1, '程式錯誤不得換來三次真實網路重抓')
})

test('半截 body 的錯誤訊息要說得出 byte 數與 content-type', async (t) => {
  const originalFetch = globalThis.fetch
  t.after(() => { globalThis.fetch = originalFetch })
  globalThis.fetch = async () => ({
    ok: true,
    headers: { get: () => 'text/html' },
    text: async () => '<html>擋你的頁面',
  })
  await assert.rejects(
    () => fetchOfficial('https://fixture.invalid/w', `fixture_trunc_${process.pid}`, { forceRefresh: true }),
    (error) => {
      assert.match(error.message, /不是完整 JSON/)
      assert.match(error.message, /content-type text\/html/)
      // 中文要用 byte 數，不是 UTF-16 code unit
      assert.match(error.message, /\d+ bytes/)
      return true
    },
  )
})

test('cacheKey 的「今天」用 Asia/Taipei 判，不是 UTC', () => {
  // 台北 2026-08-19 01:00 ＝ UTC 2026-08-18 17:00。
  // 用 UTC 判的話，20260819 這個 key 會被誤判成「過去的交易日」而直接吃舊 cache。
  const taipeiEarlyMorning = new Date('2026-08-18T17:00:00Z')
  assert.equal(
    isHistoricalCacheKey('t86_20260819', taipeiEarlyMorning),
    false,
    '台北凌晨時，當天的 key 不得被判成 historical',
  )
  assert.equal(
    isHistoricalCacheKey('t86_20260818', taipeiEarlyMorning),
    true,
    '真正的昨天仍要判成 historical',
  )

  // 同一時刻若誤用 UTC，UTC 日期是 20260818 —— 這行就是上面第一個斷言會紅的原因
  const utcCompact = taipeiEarlyMorning.toISOString().slice(0, 10).replace(/-/g, '')
  assert.equal(utcCompact, '20260818', 'fixture 前提：該時刻的 UTC 日期確實落在前一天')

  // 非日期型 key 不套這條規則
  assert.equal(isHistoricalCacheKey('tpex_master', taipeiEarlyMorning), false)
})

test('官方查無資料（盤後提早抓）不寫 cache，下一輪重抓拿到正式資料', async (t) => {
  const cacheKey = 'fixture_no_data_20991231'
  const cachePath = path.join(podcastDir, '.cache/official', `${cacheKey}.json`)
  const originalFetch = globalThis.fetch
  const createdRaw = []
  let published = false
  let calls = 0
  globalThis.fetch = async () => {
    calls += 1
    const body = published
      ? { stat: 'OK', date: '20991231', data: [['2330', '台積電', '1000']] }
      : { stat: '很抱歉，沒有符合條件的資料!', total: 0 }
    return { ok: true, headers: { get: () => 'application/json' }, text: async () => JSON.stringify(body) }
  }
  t.after(() => {
    globalThis.fetch = originalFetch
    if (fs.existsSync(cachePath)) fs.rmSync(cachePath)
    for (const rawPath of createdRaw) if (fs.existsSync(rawPath)) fs.rmSync(rawPath)
  })

  // JP-83 minor 9：查無資料 log 須印出 stat 原文以便除錯
  const logs = []
  const origError = console.error
  console.error = (...args) => logs.push(args.join(' '))
  let early
  try {
    early = await fetchOfficial('https://fixture.invalid/t86', cacheKey)
  } finally {
    console.error = origError
  }
  createdRaw.push(path.join(podcastDir, 'data/raw', `${early.raw_sha256}.json`))
  assert.equal(early.json.total, 0)
  assert.equal(fs.existsSync(cachePath), false, '空回應不得寫進 cache')
  assert.ok(
    logs.some((line) => line.includes('官方回查無資料') && line.includes('stat="很抱歉，沒有符合條件的資料!"')),
    logs.join('\n'),
  )

  published = true
  const later = await fetchOfficial('https://fixture.invalid/t86', cacheKey)
  createdRaw.push(path.join(podcastDir, 'data/raw', `${later.raw_sha256}.json`))
  assert.equal(calls, 2, '第二輪必須真的重抓')
  assert.equal(later.fromCache, false)
  assert.equal(later.json.data.length, 1)
  assert.equal(fs.existsSync(cachePath), true, '正式資料照常寫 cache')
})

test('空 cache：當天與平日歷史 key 都重抓；週末 key 照用；離線模式照用且不打網路', async (t) => {
  // 固定「現在」是 2026-10-02（五）：用真實日期的話，週末跑測試時「今天」同時是週末 key，會改套週末規則（Codex R8 K 類）。
  const now = new Date('2026-10-02T10:00:00+08:00')
  const today = '20261002'
  const keys = {
    today: `fixture_poisoned_${today}`,
    weekday: 'fixture_poisoned_20000103', // 2000-01-03 星期一
    weekend: 'fixture_holiday_20000101', // 2000-01-01 星期六
  }
  const files = Object.fromEntries(Object.entries({ ...keys, absent: 'fixture_absent_20000104' })
    .map(([k, key]) => [k, path.join(podcastDir, '.cache/official', `${key}.json`)]))
  // 先清殘檔：上一輪若中途失敗（或 mutation 拿掉離線保護）會留下 absent key 的 cache，讓「離線必拒絕」誤過。
  if (fs.existsSync(files.absent)) fs.rmSync(files.absent)
  fs.mkdirSync(path.dirname(files.today), { recursive: true })
  const empty = JSON.stringify({ stat: '很抱歉，沒有符合條件的資料!', total: 0 })
  for (const [k, file] of Object.entries(files)) if (k !== 'absent') fs.writeFileSync(file, empty)
  const originalFetch = globalThis.fetch
  const originalOffline = process.env.PODCAST_OFFICIAL_OFFLINE
  const createdRaw = []
  let calls = 0
  globalThis.fetch = async () => {
    calls += 1
    return {
      ok: true,
      headers: { get: () => 'application/json' },
      text: async () => JSON.stringify({ stat: 'OK', data: [['2330', '台積電', '1000']] }),
    }
  }
  t.after(() => {
    globalThis.fetch = originalFetch
    if (originalOffline === undefined) delete process.env.PODCAST_OFFICIAL_OFFLINE
    else process.env.PODCAST_OFFICIAL_OFFLINE = originalOffline
    for (const file of Object.values(files)) if (fs.existsSync(file)) fs.rmSync(file)
    for (const rawPath of createdRaw) if (fs.existsSync(rawPath)) fs.rmSync(rawPath)
  })
  const get = async (key) => {
    const result = await fetchOfficial('https://fixture.invalid/t86', key, { now })
    createdRaw.push(path.join(podcastDir, 'data/raw', `${result.raw_sha256}.json`))
    return result
  }
  const fresh = await get(keys.today)
  assert.equal(calls, 1, '當天空 cache 必須重抓')
  assert.equal(fresh.json.data.length, 1)

  const weekday = await get(keys.weekday)
  assert.equal(calls, 2, '平日歷史空 cache 也要重抓，不能永久信任')
  assert.equal(weekday.fromCache, false)

  const weekend = await get(keys.weekend)
  assert.equal(calls, 2, '週末空 cache 照用，不重抓')
  assert.equal(weekend.fromCache, true)

  fs.writeFileSync(files.weekday, empty)
  process.env.PODCAST_OFFICIAL_OFFLINE = '1'
  const offline = await get(keys.weekday)
  assert.equal(calls, 2, '離線模式不打網路')
  assert.equal(offline.fromCache, true)
  await assert.rejects(() => fetchOfficial('https://fixture.invalid/t86', 'fixture_absent_20000104'), /離線模式/u)
  assert.equal(calls, 2)
})

test('查無資料判定：TWSE stat、total 0、空資料表；有資料的回應不誤判', () => {
  assert.equal(isOfficialNoDataResponse({ stat: '很抱歉，沒有符合條件的資料!', total: 0 }), true)
  assert.equal(isOfficialNoDataResponse({ stat: 'OK', data: [] }), true)
  assert.equal(isOfficialNoDataResponse({ stat: 'ok', tables: [{ data: [] }, { data: [] }] }), true)
  assert.equal(isOfficialNoDataResponse([]), true)
  assert.equal(isOfficialNoDataResponse({ stat: 'OK', data: [['2330']] }), false)
  assert.equal(isOfficialNoDataResponse({ stat: 'ok', tables: [{ data: [] }, { data: [['x']] }] }), false)
  assert.equal(isOfficialNoDataResponse([{ Code: '2330' }]), false)
  assert.equal(isOfficialNoDataResponse({ date: '20991231', fixture_revision: 1 }), false)
})

test('週末判斷用 cacheKey 裡的日期', () => {
  assert.equal(isWeekendCacheKey('t86_20261003'), true) // 星期六
  assert.equal(isWeekendCacheKey('t86_20261004'), true) // 星期日
  assert.equal(isWeekendCacheKey('t86_20261002'), false) // 星期五
  assert.equal(isWeekendCacheKey('tpex_master'), false)
})

test('JP-72 postclose 只把逾時與 5xx 交給外層重試，不放大為九次請求', async t => {
  const old = process.env.JCV_POSTCLOSE_ATTEMPT
  t.after(() => {
    if (old === undefined) delete process.env.JCV_POSTCLOSE_ATTEMPT
    else process.env.JCV_POSTCLOSE_ATTEMPT = old
  })
  process.env.JCV_POSTCLOSE_ATTEMPT = '1'
  const report = t.mock.method(console, 'error', () => {})
  const request = t.mock.method(globalThis, 'fetch')
  for (const [response, code] of [[503, 'HTTP_5XX'], [null, 'TIMEOUT'], [400, null]]) {
    request.mock.mockImplementation(async () => {
      if (!response) throw new DOMException('fixture', 'TimeoutError')
      return { ok: false, status: response }
    })
    await assert.rejects(fetchOfficial('https://fixture.invalid/data', 'fixture_jp72', { forceRefresh: true }))
    assert.equal(request.mock.callCount(), 1)
    const markers = report.mock.calls.map(call => call.arguments[0]).filter(line => line.startsWith('POSTCLOSE_FAILURE '))
    assert.deepEqual(markers, code ? ['POSTCLOSE_FAILURE ' + code] : [])
    request.mock.resetCalls()
    report.mock.resetCalls()
  }
})

test('JP-83 isTpexNotPublishedResponse：認得官方真實尚未公布格式，並擋下系統錯誤、未來訊息、錯日、畸形表', () => {
  // 2026-12-23 19:4x 實際抓到的公開回應（以 2026-12-24 驗證）
  assert.equal(
    isTpexNotPublishedResponse({ date: '20261224', stat: '查無資料，請重新輸入日期查詢。' }, '2026-12-24'),
    true,
  )
  assert.equal(isTpexNotPublishedResponse({ date: null, stat: '查無資料' }, '2026-12-24'), true)
  assert.equal(isTpexNotPublishedResponse({ stat: '查無資料' }, '2026-12-24'), true)
  assert.equal(
    isTpexNotPublishedResponse({
      date: '20261224',
      tables: [{
        title: '上櫃股票行情',
        subtitle: '上櫃家數: 0家',
        date: '115/12/24',
        listedCompanies: '0',
        totalTradingAmount: '0',
        data: [],
      }],
    }, '2026-12-24'),
    true,
  )
  assert.equal(
    isTpexNotPublishedResponse({
      date: '20261224',
      stat: 'ok',
      tables: [{ title: '上櫃股票行情', date: '115/12/24', data: [] }],
    }, '2026-12-24'),
    true,
  )
  assert.equal(
    isTpexNotPublishedResponse({
      tables: [{
        title: '',
        subtitle: '',
        date: '115/12/24',
        fields: ['單位名稱', '買進金額(元)', '賣出金額(元)', '買賣超(元)'],
        data: [],
      }],
    }, '2026-12-24'),
    true,
  )
  assert.equal(isTpexNotPublishedResponse({ total: 0, date: '20261224' }, '2026-12-24'), true)
  assert.equal(isTpexNotPublishedResponse({ tables: [{ data: [] }] }, '2026-12-24'), true)

  // 反例：一律回 false
  assert.equal(isTpexNotPublishedResponse({ date: '20261224', stat: '系統錯誤，請稍後再試' }, '2026-12-24'), false)
  assert.equal(isTpexNotPublishedResponse({ date: '20261224', stat: '系統錯誤', tables: [{ data: [] }] }, '2026-12-24'), false)
  assert.equal(isTpexNotPublishedResponse({ date: '20261224', stat: '查詢日期大於今日，請重新查詢!' }, '2026-12-24'), false)
  assert.equal(isTpexNotPublishedResponse({ date: '20261223', stat: '查無資料，請重新輸入日期查詢。' }, '2026-12-24'), false)
  assert.equal(isTpexNotPublishedResponse({ tables: [{ date: '115/12/23', data: [] }] }, '2026-12-24'), false)
  assert.equal(isTpexNotPublishedResponse({}, '2026-12-24'), false)
  assert.equal(isTpexNotPublishedResponse({ tables: [{}] }, '2026-12-24'), false)
  assert.equal(isTpexNotPublishedResponse({ tables: [] }, '2026-12-24'), false)
  assert.equal(isTpexNotPublishedResponse({ tables: 'bad' }, '2026-12-24'), false)
  assert.equal(
    isTpexNotPublishedResponse({ date: '20261224', stat: '查無資料，請重新輸入日期查詢。', tables: [{}] }, '2026-12-24'),
    false,
  )
  assert.equal(
    isTpexNotPublishedResponse({ date: '20261224', stat: '查無資料，請重新輸入日期查詢。', tables: [{ data: [['1234']] }] }, '2026-12-24'),
    false,
  )
})

test('JP-83 isTwseNotPublishedResponse：容許標點差異，並排除未來日期與錯誤訊息', () => {
  for (const stat of [
    '很抱歉，沒有符合條件的資料!',
    '很抱歉，沒有符合條件的資料！',
    '很抱歉，沒有符合條件的資料。',
    '很抱歉，沒有符合條件的資料',
    '很抱歉, 沒有符合條件的資料!',
  ]) {
    assert.equal(isTwseNotPublishedResponse({ stat }, '2026-12-24'), true, stat)
    assert.equal(isTwseNotPublishedResponse({ stat, date: '20261224', tables: [] }, '2026-12-24'), true, stat)
  }
  assert.equal(isTwseNotPublishedResponse({ stat: '查詢日期大於今日，請重新查詢!' }, '2026-12-24'), false)
  assert.equal(isTwseNotPublishedResponse({ stat: '查詢日期大於可查詢最大日期，請重新查詢!', tables: [] }, '2026-12-24'), false)
  assert.equal(isTwseNotPublishedResponse({ stat: '很抱歉，沒有符合條件的資料!', date: '20261223' }, '2026-12-24'), false)
  assert.equal(isTwseNotPublishedResponse({ stat: '系統忙碌中' }, '2026-12-24'), false)
  assert.equal(isTwseNotPublishedResponse({ stat: '很抱歉，沒有符合條件的資料!', data: [['1234']] }, '2026-12-24'), false)
  assert.equal(isTwseNotPublishedResponse({ stat: '很抱歉，沒有符合條件的資料!', tables: [{}] }, '2026-12-24'), false)
})

test('JP-83 sameMonth 與兩張表空物件：月表同月日期（西元/民國）與法人明細空物件略過', () => {
  const monthlyEmpty = {
    date: '20261201',
    stat: 'ok',
    tables: [{ title: '日成交量值指數', fields: ['日期', '櫃買指數'], data: [] }],
  }
  assert.equal(isTpexNotPublishedResponse(monthlyEmpty, '2026-12-24', { sameMonth: true }), true)
  assert.equal(isTpexNotPublishedResponse(monthlyEmpty, '2026-12-24'), false)
  assert.equal(
    isTpexNotPublishedResponse({
      date: '2026-12-01',
      stat: 'ok',
      tables: [{ title: '日成交量值指數', fields: ['日期', '櫃買指數'], data: [] }],
    }, '2026-12-24', { sameMonth: true }),
    true,
  )
  assert.equal(
    isTpexNotPublishedResponse({
      tables: [{ title: '日成交量值指數', date: '115/12/01', data: [] }],
    }, '2026-12-24', { sameMonth: true }),
    true,
  )
  // sameMonth 反例
  assert.equal(
    isTpexNotPublishedResponse({
      date: '20261101',
      stat: 'ok',
      tables: [{ title: '日成交量值指數', fields: ['日期', '櫃買指數'], data: [] }],
    }, '2026-12-24', { sameMonth: true }),
    false,
  )
  assert.equal(
    isTpexNotPublishedResponse({
      date: '2026-11-01',
      stat: 'ok',
      tables: [{ title: '日成交量值指數', fields: ['日期', '櫃買指數'], data: [] }],
    }, '2026-12-24', { sameMonth: true }),
    false,
  )
  assert.equal(
    isTpexNotPublishedResponse({
      tables: [{ title: '日成交量值指數', date: '115/11/01', data: [] }],
    }, '2026-12-24', { sameMonth: true }),
    false,
  )
  assert.equal(
    isTpexNotPublishedResponse({
      date: '20261299',
      stat: 'ok',
      tables: [{ title: '日成交量值指數', fields: ['日期', '櫃買指數'], data: [] }],
    }, '2026-12-24', { sameMonth: true }),
    false,
  )

  // 兩張表真實 insti/dailyTrade 格式（第二張是 {}）
  assert.equal(
    isTpexNotPublishedResponse({
      date: '20261224',
      stat: 'ok',
      tables: [{ title: '三大法人買賣明細', fields: ['代號', '名稱'], data: [] }, {}],
    }, '2026-12-24'),
    true,
  )
  // 兩張表反例
  assert.equal(
    isTpexNotPublishedResponse({ date: '20261224', stat: 'ok', tables: [{}, {}] }, '2026-12-24'),
    false,
  )
  assert.equal(
    isTpexNotPublishedResponse({
      date: '20261224',
      stat: 'ok',
      tables: [{ title: '三大法人買賣明細', fields: ['代號', '名稱'] }, {}],
    }, '2026-12-24'),
    false,
  )
  assert.equal(
    isTpexNotPublishedResponse({
      date: '20261224',
      stat: 'ok',
      tables: [{ title: '三大法人買賣明細', fields: ['代號', '名稱'] }],
    }, '2026-12-24'),
    false,
  )
  assert.equal(
    isTpexNotPublishedResponse({ date: '20261224', stat: 'ok', tables: [[], { data: [] }] }, '2026-12-24'),
    false,
  )
})

test('TPEx 單一合併表 live.json：回傳好股事件與 frozen raw、excluded 壞股在族群榜標資料不全不拖垮好股', t => {
  const { root, collect, run, cache } = sectorFixture(t)
  const write = (rel, body) => fs.writeFileSync(path.join(root, rel), JSON.stringify(body, null, 2))
  // 三檔上櫃：live.json 已是合併好的整張表（9998 與 9997 正常、9996 在 excluded）
  write('market-pack.json', {
    episode: 85, baseline_date: '2026-08-14', as_of: '2026-08-21', session_dates: ['2026-08-21'], source_evidence: [],
    rows: [
      { market: 'twse', date: '2026-08-21', breadth: { universe_count: 1 } },
      { market: 'tpex', date: '2026-08-21', breadth: { universe_count: 3 } },
    ],
  })
  for (const date of ['20260814', '20260821']) {
    cache(`tpex_q_${date}`, {
      tables: [{
        fields: ['代號', '名稱', '收盤', '成交金額'],
        data: [
          ['9998', '假股甲', 100, 1],
          ['9997', '假股乙', 100, 1],
          ['9996', '假股丙', 100, 1],
        ],
      }],
    })
  }
  cache('tpex_master', [
    { SecuritiesCompanyCode: '9998', Date: '1150821' },
    { SecuritiesCompanyCode: '9997', Date: '1150821' },
    { SecuritiesCompanyCode: '9996', Date: '1150821' },
  ])
  write('data/tpex-corporate-actions.json', {
    windows: [{ from: '2026-08-01', to: '2026-08-14', source: 'base' }],
    events: {},
    covered_from: '2026-08-01',
    covered_to: '2026-08-14',
    gaps: [],
  })
  write('data/tpex-corporate-actions.live.json', {
    windows: [
      { from: '2026-08-01', to: '2026-08-14', source: 'base' },
      { from: '2026-08-15', to: '2026-08-21', source: 'exDailyQ', as_of: '2026-08-21', source_sha256: 'a'.repeat(64), row_count: 2 },
    ],
    events: {
      '9998': [{ date: '2026-08-19', cash: 2, stock_ratio: 0, sub_ratio: 0, sub_price: 0, kind: '除息', source: 'base' }],
      '9997': [{ date: '2026-08-18', cash: 5, stock_ratio: 0, sub_ratio: 0, sub_price: 0, kind: '除息', source: 'exDailyQ', as_of: '2026-08-21' }],
    },
    excluded: [
      { stock_id: '9996', date: '2026-08-20', field: '現金增資認購價', reason: '認購率 > 0 但認購價無效：0', from: '2026-08-01', to: '2026-08-31', last: null },
    ],
    revisions: [],
    covered_from: '2026-08-01',
    covered_to: '2026-08-21',
    gaps: [],
  })
  const result = collect(noActions)
  assert.equal(result.status, 0, result.stderr)
  const draft = 'sector-board.draft.json'
  const scan = JSON.parse(fs.readFileSync(path.join(root, draft), 'utf8'))
  const ledgerEvidence = scan.source_evidence.find(item => item.source_id === 'tpex_corporate_actions_ledger')
  assert.ok(ledgerEvidence && fs.existsSync(path.join(root, 'data/raw', `${ledgerEvidence.raw_sha256}.json`)))
  const row9998 = scan.rows.find(r => r.security.stock_id === '9998')
  const row9997 = scan.rows.find(r => r.security.stock_id === '9997')
  const row9996 = scan.rows.find(r => r.security.stock_id === '9996')
  assert.equal(row9998.measures.published_return_pct, 2)
  assert.equal(row9997.measures.published_return_pct, 5)
  assert.equal(row9996.measures.return_status, 'corporate_action_incomplete')
  assert.equal(row9996.measures.published_return_pct, null)
  assert.equal(row9996.measures.eligible, false)
  assert.ok(scan.universe.tpex.excluded.some(e => e.code === '9996' && e.reason === 'corporate_action_incomplete'))
  const check = run('tools/check-sector-board.mjs', '--scan', draft, '--market-pack', 'market-pack.json')
  assert.equal(check.status, 0, check.stderr)
})
