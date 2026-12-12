import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

import {
  tpexSuspensionRows,
  twseEventRows,
  validateTpexCorporateActionCoverage,
} from './collect-reveal-scan.mjs'
import {
  parseTpexExRights,
  parseTwseExRights,
} from './lib/official-capital-events.mjs'
import { parseTpexExDailyQ } from './lib/weekly-scorecard-dividend.mjs'
import { findTwseDetailRequests } from './lib/strategy-evaluation-loop.mjs'
import { parseCorporateActionRequests } from './lib/strategy-evaluation.mjs'
import { loadOfficialCompanyMaster } from './lib/market-fetch.mjs'
import { prepareRevealInputs } from './prepare-reveal-inputs.mjs'
import { fetchMopsMonth, isConfirmedMopsEmptyHtml } from './collect-editorial-intake.mjs'
import { emitRoundSkipAlert } from './lib/input-tolerance.mjs'

const TARGET_CODES = ['2330', '2454']
const WINDOW = { start: '2026-08-14', end: '2026-08-21' }

test('A-P1-01：TPEx 除權息快照中非本集壞日期列跳過；本集或代號無法辨識照舊停', () => {
  const skipped = []
  const dates = validateTpexCorporateActionCoverage(
    [
      { SecuritiesCompanyCode: '2330', ExRrightsExDividendDate: '1150812' },
      { SecuritiesCompanyCode: '9999', ExRrightsExDividendDate: '未定' },
    ],
    WINDOW,
    'TPEx tpex_exright_prepost',
    { codeSet: new Set(TARGET_CODES), skipped },
  )
  assert.deepEqual(dates, ['2026-08-12'])
  assert.equal(skipped.length, 1)
  assert.equal(skipped[0].stock_id, '9999')
  assert.equal(skipped[0].reason, 'INVALID_TPEX_DATE')

  // B 類 negative：本集標的壞日期照舊停
  assert.throws(
    () => validateTpexCorporateActionCoverage(
      [{ SecuritiesCompanyCode: '2330', ExRrightsExDividendDate: '未定' }],
      WINDOW,
      'TPEx tpex_exright_prepost',
      { codeSet: new Set(TARGET_CODES), skipped: [] },
    ),
    /日期無法解析/,
  )
  // B 類 negative：代號讀不出來照舊停
  assert.throws(
    () => validateTpexCorporateActionCoverage(
      [
        { SecuritiesCompanyCode: '2330', ExRrightsExDividendDate: '1150812' },
        { SecuritiesCompanyCode: '', ExRrightsExDividendDate: 'bad' },
      ],
      WINDOW,
      'TPEx tpex_exright_prepost',
      { codeSet: new Set(TARGET_CODES), skipped: [] },
    ),
    /日期無法解析/,
  )
})

test('A-P1-02：tpexSuspensionRows 正規化未定／-- 為 null；非本集全空或壞日跳過，本集／無代號照舊停', () => {
  const skipped = []
  const rows = tpexSuspensionRows(
    [
      // 本集未定復牌但有停牌日 -> 正規化 null 後視為有效且不在窗內
      { SecuritiesCompanyCode: '2330', DateOfSuspendedTrading: '1140102', DateOfResumedTrading: '未定' },
      // 非本集雙空與壞日期 -> 跳過
      { SecuritiesCompanyCode: '9999', DateOfSuspendedTrading: '--', DateOfResumedTrading: 'N/A' },
      { SecuritiesCompanyCode: '9998', DateOfSuspendedTrading: 'garbage', DateOfResumedTrading: '---' },
    ],
    TARGET_CODES,
    WINDOW,
    { skipped },
  )
  assert.deepEqual(rows, [])
  assert.equal(skipped.length, 2)
  assert.deepEqual(skipped.map((x) => x.stock_id), ['9999', '9998'])

  // B 類 negative：本集壞日或雙空仍停
  assert.throws(
    () => tpexSuspensionRows(
      [{ SecuritiesCompanyCode: '2330', DateOfSuspendedTrading: '', DateOfResumedTrading: '未定' }],
      TARGET_CODES,
      WINDOW,
      { skipped: [] },
    ),
    /停／復牌日全空/,
  )
  // B 類 negative：代號空白照舊停（Minor 1：非目標不因格式過嚴擋下）
  assert.throws(
    () => tpexSuspensionRows(
      [{ SecuritiesCompanyCode: '   ', DateOfSuspendedTrading: '1150818', DateOfResumedTrading: '' }],
      TARGET_CODES,
      WINDOW,
      { skipped: [] },
    ),
    /SecuritiesCompanyCode 空白/,
  )
})

test('A-P1-03：twseEventRows 傳入 skipped 時跳過非本集壞日期列；本集與無代號仍停', () => {
  const skipped = []
  const response = {
    stat: 'OK',
    title: '股票減資恢復買賣參考價格',
    strDate: '20250821',
    endDate: '20260821',
    fields: ['恢復買賣日期', '股票代號'],
    data: [
      ['115年08月19日', '2330'],
      ['待定', '9999'],
    ],
  }
  const rows = twseEventRows(response, 'TWSE TWTAUU', TARGET_CODES, WINDOW, {
    responseWindow: { start: '2025-08-21', end: '2026-08-21' },
    requireBindableBody: true,
    skipped,
  })
  assert.equal(rows.length, 1)
  assert.equal(rows[0][1], '2330')
  assert.equal(skipped.length, 1)
  assert.equal(skipped[0].stock_id, '9999')

  // B 類 negative：本集壞日照舊停；非本集日期合法但超窗照舊停；未傳 skipped 也保留原嚴格行為
  assert.throws(
    () => twseEventRows({ ...response, data: [['114年08月20日', '9999']] }, 'TWSE TWTAUU', TARGET_CODES, WINDOW, {
      responseWindow: { start: '2025-08-21', end: '2026-08-21' },
      requireBindableBody: true,
      skipped: [],
    }),
    /不在 coverage/,
  )
  assert.throws(
    () => twseEventRows({ ...response, data: [['待定', '2330']] }, 'TWSE TWTAUU', TARGET_CODES, WINDOW, {
      responseWindow: { start: '2025-08-21', end: '2026-08-21' },
      requireBindableBody: true,
      skipped: [],
    }),
    /恢復買賣日期無法解析/,
  )
  assert.throws(
    () => twseEventRows({ ...response, data: [['115年08月19日', 'bad!']] }, 'TWSE TWTAUU', TARGET_CODES, WINDOW, {
      responseWindow: { start: '2025-08-21', end: '2026-08-21' },
      requireBindableBody: true,
      skipped: [],
    }),
    /股票代號不合法/,
  )
})

test('A-P1-04：official-capital-events 與 weekly-scorecard-dividend 跳過非追蹤股壞列，追蹤股壞列仍停', () => {
  const skipped = []
  const twseBody = {
    fields: ['資料日期', '股票代號', '股票名稱', '除權息前收盤價', '除權息參考價', '權值+息值', '權/息'],
    data: [
      ['115年08月18日', '2330', '台積電', '100', '98', '2', '息'],
      ['bad-date', '9999', '無關股', '', '', '', '息'],
      ['115年08月18日', '9998', '無關股2', 'N/A', '50', '1', '息'],
    ],
  }
  const twseEvents = parseTwseExRights(twseBody, { sourceUrl: 'twse://TWT49U', targetCodes: TARGET_CODES, skipped })
  assert.equal(twseEvents.length, 1)
  assert.equal(twseEvents[0].code, '2330')
  assert.equal(skipped.length, 2)

  const tpexBody = {
    tables: [{
      fields: ['除權息日期', '代號', '名稱', '權/息', '除權息前收盤價', '除權息參考價', '權值+息值', '現金股利', '每仟股無償配股', '現金增資股數'],
      data: [
        ['115/08/18', '2454', '目標上櫃', '息', '80', '78', '2', '2', '0', '0'],
        ['115/08/18', '8888', '壞數字股', '息', 'bad', '10', '1', '1', '0', '0'],
      ],
    }],
  }
  const tpexEvents = parseTpexExRights(tpexBody, { sourceUrl: 'tpex://exDailyQ', targetCodes: TARGET_CODES, skipped })
  assert.equal(tpexEvents.length, 1)
  assert.equal(tpexEvents[0].code, '2454')
  assert.equal(skipped.length, 3)

  const divSkipped = []
  const divRows = parseTpexExDailyQ({
    tables: [{
      fields: ['除權息日期', '代號', '權/息', '現金股利'],
      data: [
        ['115/08/18', '2454', '息', '2.5'],
        ['bad', '7777', '息', '1.0'],
      ],
    }],
  }, { targetCodes: TARGET_CODES, skipped: divSkipped })
  assert.equal(divRows.length, 1)
  assert.equal(divSkipped.length, 1)

  // B 類 negative：目標追蹤股壞資料照舊丟錯
  assert.throws(
    () => parseTwseExRights({ ...twseBody, data: [['bad', '2330', '台積電', '100', '98', '2', '息']] }, { targetCodes: TARGET_CODES }),
    /資料日期無法解析/,
  )
  assert.throws(
    () => parseTpexExDailyQ({ tables: [{ fields: ['除權息日期', '代號', '權/息', '現金股利'], data: [['115/08/18', '2454', '息', 'bad']] }] }, { targetCodes: TARGET_CODES }),
    /現金股利無法解析/,
  )
})

test('A-P1-05：strategy-evaluation 僅保留／驗證 union 名單除權細節，非名單壞 detail 跳過；名單內或無代號仍停', () => {
  const skippedDetails = []
  const payload = {
    fields: ['資料日期', '股票代號', '權/息', '詳細資料'],
    data: [
      ['115年08月18日', '2330', '權', '2330,20260818'],
      ['115年08月18日', '9999', '權', 'broken_key'],
      ['115年08月18日', '9998', '權', '9998,20260818'],
    ],
  }
  const requests = findTwseDetailRequests(payload, '2026-08-14', '2026-08-21', {
    targetCodes: TARGET_CODES,
    skipped: skippedDetails,
  })
  assert.deepEqual(requests.map((r) => r.stockId), ['2330'])
  assert.equal(skippedDetails.length, 1)
  assert.equal(skippedDetails[0].stock_id, '9999')

  // parseCorporateActionRequests 跳過非 union 的壞 TWT49U_DETAIL／缺 detail
  const skippedParse = []
  const events = parseCorporateActionRequests([
    {
      request: { dataset: 'TWSE_TWT49U_DETAIL', stock_id: '2330', event_date: '2026-08-18' },
      request_sha256: 'a'.repeat(64),
      pinned: {
        value: {
          fields: ['(每股配發現金股利)除息', 'A. 按普通股股東持股比例每千股無償配股', '按股東持股比例每千股認購', '每股認購金額'],
          data: [['1', '100', '0', '0']],
        },
      },
    },
    {
      request: { dataset: 'TWSE_TWT49U_DETAIL', stock_id: '9999', event_date: '2026-08-18' },
      request_sha256: 'b'.repeat(64),
      pinned: { value: { fields: [], data: [] } },
    },
    {
      request: { dataset: 'TWSE_TWT49U' },
      request_sha256: 'c'.repeat(64),
      pinned: {
        value: {
          fields: ['資料日期', '股票代號', '權值+息值', '權/息'],
          data: [
            ['115年08月18日', '2330', '0', '權'],
            ['115年08月18日', '9999', '0', '權'],
          ],
        },
      },
    },
  ], '2026-08-14', '2026-08-21', { targetCodes: TARGET_CODES, skipped: skippedParse })
  assert.equal(events.length, 1)
  assert.equal(events[0].stock_id, '2330')
  assert.equal(skippedParse.length, 2)

  // B 類 negative：union 內壞 key／缺 detail 仍停
  assert.throws(
    () => findTwseDetailRequests({ ...payload, data: [['115年08月18日', '2330', '權', 'broken']] }, '2026-08-14', '2026-08-21', { targetCodes: TARGET_CODES }),
    /detail key 不合法/,
  )
  assert.throws(
    () => findTwseDetailRequests({ ...payload, data: [['115年08月18日', 'invalid!', '權', 'x,y']] }, '2026-08-14', '2026-08-21', { targetCodes: TARGET_CODES }),
    /股票代號無法辨識/,
  )
})

test('A-P1-08：twse_newlisting 失敗時，只有無缺漏四碼普通股才降級；只要有缺漏仍停', async () => {
  const baseFetcher = (newListingImpl) => async (url, key) => {
    if (key === 'twse_master') {
      return { json: [{ '出表日期': '1150821', '公司代號': '2330', '產業別': '24', '公司簡稱': '台積電' }], raw_sha256: '1'.repeat(64) }
    }
    if (key === 'tpex_master') {
      return { json: [{ Date: '1150821', SecuritiesCompanyCode: '6488', SecuritiesIndustryCode: '24', CompanyAbbreviation: '環球晶' }], raw_sha256: '2'.repeat(64) }
    }
    return newListingImpl(url, key)
  }

  // 全在主表內 (+ 0050 非普通股忽略) -> 降級通過
  const ok = await loadOfficialCompanyMaster('2026-08-21', {
    twseCandidateCodes: ['2330', '0050'],
    fetcher: baseFetcher(async () => { throw new Error('HTTP 503 newlisting unavailable') }),
  })
  assert.equal(ok.fallback_status, 'degraded')
  assert.equal(ok.sources.some((s) => s.source_id === 'twse_recent_listings'), false)
  assert.ok(ok.master.has('2330'))

  // B 類 negative：行情有四碼普通股 7799 不在主表 -> 必須照舊停
  await assert.rejects(
    () => loadOfficialCompanyMaster('2026-08-21', {
      twseCandidateCodes: ['2330', '7799'],
      fetcher: baseFetcher(async () => { throw new Error('HTTP 503 newlisting unavailable') }),
    }),
    /有四碼普通股未在主表.*7799/,
  )
})

test('C-P1-01：prepareRevealInputs 保護最近 2 個週五嚴格 fail-closed；更早歷史壞檔跳過並告警', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'jp37-cp101-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))

  const sha = (buf) => import('node:crypto').then(({ createHash }) => createHash('sha256').update(buf).digest('hex'))
  const { createHash } = await import('node:crypto')
  const h = (text) => createHash('sha256').update(text).digest('hex')

  const writeFile = (rel, content) => {
    const full = path.join(root, rel)
    fs.mkdirSync(path.dirname(full), { recursive: true })
    fs.writeFileSync(full, content)
    return h(content)
  }
  writeFile(
    'tools/episode-types.json',
    fs.readFileSync(path.join(import.meta.dirname, 'episode-types.json'), 'utf8'),
  )

  // ep40 (oldest historical), ep48 (2nd newest), ep50 (newest), current = ep52 (2026-08-21)
  const cardHtml = '<html><body>card</body></html>'
  const cardSha = writeFile('ep50/card.html', cardHtml)
  writeFile('ep40/published-calls.json', '{corrupt json!!')
  writeFile('ep48/published-calls.json', JSON.stringify({ episode: 'EP48', window: { start: '2026-08-01', end: '2026-08-07' }, calls: [] }))
  const ep50Calls = JSON.stringify({
    episode: 'EP50',
    forecast_role_policy: 'quadrants-v2',
    window: { start: '2026-08-17', end: '2026-08-21' },
    card_source: 'ep50/card.html',
    card_sha256: cardSha,
    source: 'owner-ruled-card',
    calls: [{ code: '2330', call_id: 'EP50-2330', scored: true }],
  })
  writeFile('ep50/published-calls.json', ep50Calls)
  writeFile('ep50/forecast-contracts.json', JSON.stringify({
    episode: 'EP50',
    parent_population: 'published-calls.json',
    window: { start: '2026-08-17', end: '2026-08-21' },
    evaluation_order: ['data_pending', 'invalidation', 'threshold', 'large_hit_upgrade'],
    benchmark: 'TAIEX',
    profile_snapshots: { default: { id: 'default' } },
    contracts: [{ call_id: 'EP50-2330', contract_profile: 'default' }],
  }))
  const registry = {
    schema_version: 1,
    active_episode: 'ep52',
    episodes: {
      ep40: { episode: 40, air_date: '2026-06-12', weekday: 'fri', slot_type: 'fri', previous_published_episode: 'ep39', status: 'published', exception: null },
      ep48: { episode: 48, air_date: '2026-08-07', weekday: 'fri', slot_type: 'fri', previous_published_episode: 'ep40', status: 'published', exception: null },
      ep50: { episode: 50, air_date: '2026-08-14', weekday: 'fri', slot_type: 'fri', previous_published_episode: 'ep48', status: 'published', exception: null },
      ep52: { episode: 52, air_date: '2026-08-21', weekday: 'fri', slot_type: 'fri', previous_published_episode: 'ep50', status: 'in_production', exception: null },
    },
  }
  writeFile('episode-registry.json', JSON.stringify(registry))

  const alerts = []
  const result = prepareRevealInputs({
    podcastDir: root,
    episodeArg: 'ep52',
    sourceArg: 'previous-window',
    priceStart: '2026-08-14',
    notify: async (payload) => { alerts.push(payload); return { action: 'notified' } },
  })
  await new Promise((r) => setTimeout(r, 10))
  assert.equal(result.lock.scoring_population.source_episode, 'EP50')
  assert.equal(result.skipped_historical_fridays.length, 1)
  assert.equal(result.skipped_historical_fridays[0].episode, 'ep40')
  assert.equal(alerts.length, 1)
  assert.match(alerts[0].body, /跳過 1 項、共 3 項/)

  // B 類 negative：最近 2 個週五之一（ep48）損毀仍必須停止
  writeFile('ep48/published-calls.json', '{corrupt newest-2!!')
  assert.throws(
    () => prepareRevealInputs({
      podcastDir: root,
      episodeArg: 'ep52',
      sourceArg: 'previous-window',
      priceStart: '2026-08-14',
    }),
    /JSON/i,
  )
})

test('C-P1-04：fetchMopsMonth 僅訊息區塊內明確命中官方查無符合條件資料原文回空並標 empty_confirmed；其他字樣／整頁掃描／WAF 仍停', async () => {
  assert.equal(isConfirmedMopsEmptyHtml('<center><h3>查無符合條件資料！</h3></center>'), true)
  assert.equal(isConfirmedMopsEmptyHtml('<center><h4><font color="red">查無符合條件資料！</font></h4></center>'), true)
  assert.equal(isConfirmedMopsEmptyHtml('<html><body><h4>查無資料</h4></body></html>'), false)
  assert.equal(isConfirmedMopsEmptyHtml('<html><body><h4>資料庫中查無需求資料</h4></body></html>'), false)
  assert.equal(isConfirmedMopsEmptyHtml('<html><body><div>查無符合條件資料</div></body></html>'), false)
  assert.equal(isConfirmedMopsEmptyHtml('<html><body><h4>公告：若查無符合條件資料請稍後再試</h4></body></html>'), false)
  assert.equal(isConfirmedMopsEmptyHtml('<center><p>其他說明</p><h3>查無符合條件資料！</h3></center>'), false)
  assert.equal(isConfirmedMopsEmptyHtml('<script>/* 查無符合條件資料 */</script><p>請稍後再試</p>'), false)
  assert.equal(isConfirmedMopsEmptyHtml('<html><body><h4>查無符合條件資料</h4><p>存取過於頻繁</p></body></html>'), false)

  const ok = await fetchMopsMonth({
    market: 'otc',
    year: 2026,
    month: 9,
    fetchImpl: async () => new Response('<html><body><h4>查無符合條件資料</h4></body></html>', { status: 200 }),
    sleep: async () => {},
  })
  assert.equal(ok.empty_confirmed, true)
  assert.deepEqual(ok.events, [])

  // B 類 negative：無 myTable 且非官方查無符合條件資料句式（如 WAF / 空白頁 / 僅含「查無資料」）照舊拋錯
  await assert.rejects(
    () => fetchMopsMonth({
      market: 'sii',
      year: 2026,
      month: 9,
      fetchImpl: async () => new Response('<html><body><h4>查無資料</h4></body></html>', { status: 200 }),
      sleep: async () => {},
    }),
    /沒有 myTable/,
  )
  await assert.rejects(
    () => fetchMopsMonth({
      market: 'sii',
      year: 2026,
      month: 9,
      fetchImpl: async () => new Response('<html><body>Access Denied</body></html>', { status: 200 }),
      sleep: async () => {},
    }),
    /沒有 myTable/,
  )
})

test('emitRoundSkipAlert 失敗絕不阻斷主流程且內含計數', async () => {
  const res = await emitRoundSkipAlert({
    podcastDir: os.tmpdir(),
    pathLabel: 'postclose',
    episode: 'ep80',
    skippedCount: 2,
    totalCount: 5,
    items: [{ stock_id: '9999', reason: 'BAD_DATE' }],
    notify: async () => { throw new Error('network down') },
  })
  assert.equal(res.ok, false)
  assert.match(res.body, /跳過 2 項、共 5 項/)
})
