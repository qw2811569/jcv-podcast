#!/usr/bin/env node
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

import {
  buildRevealScanContract,
  checkStoredRevealScan,
  collectCorporateActions,
  collectExclusionChecks,
  collectLockedScan,
  deriveWindowsFromPinnedCalendar,
  exclusionCoverageWindow,
  fetchPinned,
  parseTpexDay,
  parseTpexExDailyQActions,
  parseTwseDay,
  resolveRevealScanWindows,
  sealTradingCalendar,
  tpexSprcHisRows,
  tpexSprcHisUrl,
  tpexSuspensionRows,
  tpexSuspensionYears,
  twseEventRows,
  validateRevealScanContract,
  validateTpexCorporateActionCoverage,
} from './collect-reveal-scan.mjs'
import { validateRevealDailyContract } from './lib/reveal-daily-contract.mjs'

const CODES = ['2347', '6409', '3017', '3443', '8299', '2458', '3583', '6515']
const OBSERVATION_DATES = [
  '2026-08-17',
  '2026-08-18',
  '2026-08-19',
  '2026-08-20',
  '2026-08-21',
]
const PRICE_DATES = ['2026-08-14', ...OBSERVATION_DATES]
const SHA = {
  twse: 'a'.repeat(64),
  tpex: 'b'.repeat(64),
  benchmarkStart: 'c'.repeat(64),
  benchmarkEnd: 'd'.repeat(64),
  twseActions: 'e'.repeat(64),
  tpexActions: 'f'.repeat(64),
  exclusion: '1'.repeat(64),
}

function makeLock() {
  return {
    episode: 'EP48',
    scoring_population: {
      codes: [...CODES],
      source_episode: 'EP46',
      source_published_snapshot: {
        path: 'ep46/published-calls.json',
        sha256: '2'.repeat(64),
      },
    },
    evaluation_window: { start: '2026-08-17', end: '2026-08-21' },
    price_window: {
      start_rule: 'previous_trading_session(evaluation_window.start)',
      start_expected: '2026-08-14',
      end: '2026-08-21',
    },
  }
}

function makeCalendar() {
  return sealTradingCalendar({
    contract_version: 'dual-market-session-calendar-v1',
    source_policy: 'fixture official dual market intersection',
    fetch_policy: 'force_refresh',
    observations: PRICE_DATES.map((date) => ({
      date,
      status: 'COMPLETE',
      twse_source_sha256: SHA.twse,
      tpex_source_sha256: SHA.tpex,
    })),
  })
}

function makeMarketDays() {
  return Object.fromEntries(PRICE_DATES.map((date, dayIndex) => {
    const isEnd = date === '2026-08-21'
    const twseQuotes = {}
    const tpexQuotes = {}
    for (const [index, code] of CODES.entries()) {
      const quote = {
        name: `股票${code}`,
        close: 100 + index + (isEnd ? 10 : dayIndex),
      }
      if (code === '8299') tpexQuotes[code] = quote
      else twseQuotes[code] = quote
    }
    return [date, {
      date,
      status: 'COMPLETE',
      twse: {
        url: `https://www.twse.com.tw/rwd/zh/afterTrading/MI_INDEX?date=${date.replaceAll('-', '')}&type=ALLBUT0999&response=json`,
        raw_sha256: SHA.twse,
        quotes: twseQuotes,
      },
      tpex: {
        url: `https://www.tpex.org.tw/www/zh-tw/afterTrading/dailyQuotes?date=${encodeURIComponent(date.replaceAll('-', '/'))}&response=json`,
        raw_sha256: SHA.tpex,
        quotes: tpexQuotes,
      },
    }]
  }))
}

function makeInputs() {
  return {
    episodeArg: 'ep48',
    lock: makeLock(),
    sourceCalls: CODES.map((code) => ({ code, name: `股票${code}`, scored: true })),
    calendar: makeCalendar(),
    marketDays: makeMarketDays(),
    benchmark: {
      name: '發行量加權股價報酬指數',
      start_date: '2026-08-14',
      start_value: 1000,
      end_date: '2026-08-21',
      end_value: 1010,
      return_pct: 1,
      source_urls: [
        'https://www.twse.com.tw/rwd/zh/afterTrading/MI_INDEX?date=20260814&type=IND&response=json',
        'https://www.twse.com.tw/rwd/zh/afterTrading/MI_INDEX?date=20260821&type=IND&response=json',
      ],
      raw_sha256: [SHA.benchmarkStart, SHA.benchmarkEnd],
    },
    corporateActions: [],
    corporateActionSources: [{
      source_id: 'twse_corporate_actions',
      dataset: 'TWSE TWT49U/TWT49UDetail',
      url: 'https://www.twse.com.tw/rwd/zh/exRight/TWT49U?startDate=20260814&endDate=20260821&response=json',
      raw_sha256: SHA.twseActions,
    }, {
      source_id: 'tpex_corporate_actions',
      dataset: 'TPEx tpex_exright_prepost',
      url: 'https://www.tpex.org.tw/openapi/v1/tpex_exright_prepost',
      raw_sha256: SHA.tpexActions,
    }],
    exclusionChecks: {
      twse_reduction_resume_rows: 0,
      twse_par_value_resume_rows: 0,
      tpex_target_suspension_rows: 0,
      sources: [{
        dataset: 'TWSE TWTAUU',
        url: 'https://www.twse.com.tw/exchangeReport/TWTAUU?startDate=20250821&endDate=20260821&response=json',
        raw_sha256: SHA.exclusion,
      }, {
        dataset: 'TWSE TWTB8U',
        url: 'https://www.twse.com.tw/exchangeReport/TWTB8U?startDate=20250821&endDate=20260821&response=json',
        raw_sha256: SHA.exclusion,
      }, {
        dataset: 'TPEx tpex_spendi_history',
        url: 'https://www.tpex.org.tw/openapi/v1/tpex_spendi_history',
        raw_sha256: SHA.exclusion,
      }],
    },
  }
}

function buildValid() {
  const inputs = makeInputs()
  return { inputs, doc: buildRevealScanContract(inputs) }
}

test('baseline：官方日曆導出 2026-08-14(Fri)，雙窗分欄且八列 exact', () => {
  const { inputs, doc } = buildValid()
  assert.equal(validateRevealScanContract(doc, inputs.lock), true)
  assert.deepEqual(doc.meta.price_window, {
    start: '2026-08-14',
    end: '2026-08-21',
    session_dates: OBSERVATION_DATES,
  })
  assert.deepEqual(doc.meta.observation_window, {
    start: '2026-08-17',
    end: '2026-08-21',
    session_dates: OBSERVATION_DATES,
  })
  assert.deepEqual(doc.rows.map((row) => row.id), CODES)
  assert.ok(doc.rows.every((row) => (
    row.price_window.start === '2026-08-14'
    && row.price_window.end === '2026-08-21'
    && row.observation_window.start === '2026-08-17'
    && row.observation_window.end === '2026-08-21'
    && !Object.hasOwn(row, 'window')
  )))
  assert.equal(doc.rows.find((row) => row.id === '8299').market, '上櫃')
})

test('v3 母體數量由 frozen source 決定，不把八檔寫死', () => {
  const inputs = makeInputs()
  inputs.lock.scoring_population.codes = inputs.lock.scoring_population.codes.slice(0, 7)
  inputs.sourceCalls = inputs.sourceCalls.slice(0, 7)
  const doc = buildRevealScanContract(inputs)
  assert.equal(validateRevealScanContract(doc, inputs.lock), true)
  assert.deepEqual(doc.rows.map((row) => row.id), inputs.lock.scoring_population.codes)
})

test('stored checker：既有 contract 必須重走 validator，不能靠檔案存在冒充 canonical', (t) => {
  const podcastDir = fs.mkdtempSync(path.join(os.tmpdir(), 'reveal-scan-check-'))
  t.after(() => fs.rmSync(podcastDir, { recursive: true, force: true }))
  const episodeDir = path.join(podcastDir, 'ep48')
  fs.mkdirSync(episodeDir)
  const { inputs, doc } = buildValid()
  fs.writeFileSync(path.join(episodeDir, 'definition-lock.json'), JSON.stringify(inputs.lock))
  fs.writeFileSync(path.join(episodeDir, 'reveal-scan-contract.json'), JSON.stringify(doc))
  assert.throws(
    () => checkStoredRevealScan({ episodeArg: 'ep48', podcastDir }),
    /缺 content-addressed raw/,
    'stored checker 缺 raw 必須 fail-closed，不能把結構自洽當官方證據',
  )

  const downgradedLock = structuredClone(inputs.lock)
  delete downgradedLock.price_window
  fs.writeFileSync(path.join(episodeDir, 'definition-lock.json'), JSON.stringify(downgradedLock))
  assert.throws(
    () => checkStoredRevealScan({ episodeArg: 'ep48', podcastDir }),
    /price_window/,
    'v3 適用性不得靠刪 lock.price_window 降級成 legacy',
  )
  fs.writeFileSync(path.join(episodeDir, 'definition-lock.json'), JSON.stringify(inputs.lock))

  doc.rows[0].market = null
  fs.writeFileSync(path.join(episodeDir, 'reveal-scan-contract.json'), JSON.stringify(doc))
  assert.throws(
    () => checkStoredRevealScan({ episodeArg: 'ep48', podcastDir }),
    /缺 market 或 market 不合法/,
  )
})

test('previousTradingSession 必須與 definition-lock.price_window.start_expected 相等', () => {
  const lock = makeLock()
  lock.price_window.start_expected = '2026-08-13'
  assert.throws(
    () => deriveWindowsFromPinnedCalendar(lock, makeCalendar()),
    /previousTradingSession.*2026-08-14.*start_expected=2026-08-13/,
  )
})

test('exclusion positive-control 用滾動 12 個月，跨年週與閏日都不丟 price window 前段', () => {
  assert.deepEqual(
    exclusionCoverageWindow({ start: '2025-12-26', end: '2026-01-02' }),
    { start: '2025-01-02', end: '2026-01-02' },
  )
  assert.deepEqual(
    exclusionCoverageWindow({ start: '2024-02-23', end: '2024-02-29' }),
    { start: '2023-02-28', end: '2024-02-29' },
  )
  assert.throws(
    () => exclusionCoverageWindow({ start: '2024-01-01', end: '2026-01-02' }),
    /未覆蓋 price_window\.start/,
    'price window 超過一年時不能默默丟掉前段',
  )
})

test('previousTradingSession 有多個完整候選時必須取 observation start 前最後一個', () => {
  const calendar = makeCalendar()
  calendar.observations.unshift({
    date: '2026-08-13',
    status: 'COMPLETE',
    twse_source_sha256: SHA.twse,
    tpex_source_sha256: SHA.tpex,
  })
  const resealed = sealTradingCalendar({ ...calendar, snapshot_sha256: undefined })
  assert.equal(deriveWindowsFromPinnedCalendar(makeLock(), resealed).priceWindow.start, '2026-08-14')
})

test('episode identity：ep48 argv 不得配別集 definition-lock', () => {
  const inputs = makeInputs()
  inputs.lock.episode = 'EP46'
  assert.throws(() => buildRevealScanContract(inputs), /definition-lock\.episode=EP46.*argv EP48/)
})

test('mutation：連 calendar snapshot 一起重簽也不能把 previous session 偷換成 2026-08-13(Thu)', () => {
  const { inputs, doc } = buildValid()
  const observations = doc.meta.trading_calendar.observations.map((row) => (
    row.date === '2026-08-14' ? { ...row, status: 'CLOSED' } : row
  ))
  observations.unshift({
    date: '2026-08-13',
    status: 'COMPLETE',
    twse_source_sha256: SHA.twse,
    tpex_source_sha256: SHA.tpex,
  })
  doc.meta.trading_calendar = sealTradingCalendar({
    ...doc.meta.trading_calendar,
    observations,
  })
  assert.throws(
    () => validateRevealScanContract(doc, inputs.lock),
    /previousTradingSession.*2026-08-13.*start_expected=2026-08-14/,
  )
})

test('register 物種排第一列不改 scoring 母體基準日；但正式 contract 仍拒絕多列', () => {
  const lock = makeLock()
  const scan = {
    rows: [{ id: '9999', window: '2026-08-17→2026-08-21' }, ...CODES.map((id) => ({
      id,
      window: '2026-08-14→2026-08-21',
    }))],
  }
  assert.equal(resolveRevealScanWindows({ lock, scan }).priceWindow.start, '2026-08-14')

  const { doc } = buildValid()
  doc.rows.unshift({ ...doc.rows[0], id: '9999' })
  assert.throws(() => validateRevealScanContract(doc, lock), /scoring rows.*多 9999|rows 必須 exact/)
})

test('legacy ep40/42/44/46：7/8/11 檔與 ep40 重複物種都不破壞相容 resolver', () => {
  const podcastDir = path.resolve(import.meta.dirname, '..')
  const expected = {
    ep40: '2026-07-17',
    ep42: '2026-07-24',
    ep44: '2026-07-31',
    ep46: '2026-08-07',
  }
  for (const [episode, baseDay] of Object.entries(expected)) {
    const lock = JSON.parse(fs.readFileSync(path.join(podcastDir, episode, 'definition-lock.json')))
    const scan = JSON.parse(fs.readFileSync(path.join(podcastDir, episode, 'reveal-scan-contract.json')))
    assert.equal(
      resolveRevealScanWindows({ lock, scan }).priceWindow.start,
      baseDay,
      `${episode} legacy base day`,
    )
    assert.equal(
      checkStoredRevealScan({ episodeArg: episode, podcastDir }).rows.length,
      scan.rows.length,
      `${episode} legacy stored checker`,
    )
  }
})

test('mutation：八列 price window 全改成 2026-08-17 起算必紅', () => {
  const { inputs, doc } = buildValid()
  for (const row of doc.rows) row.price_window.start = '2026-08-17'
  assert.throws(() => validateRevealScanContract(doc, inputs.lock), /row\.price_window/)
})

test('mutation：缺 market 必紅；八列少一或多一也必紅', () => {
  const missingMarket = buildValid()
  delete missingMarket.doc.rows[0].market
  assert.throws(
    () => validateRevealScanContract(missingMarket.doc, missingMarket.inputs.lock),
    /缺 market/,
  )

  const missingRow = buildValid()
  missingRow.doc.rows.pop()
  assert.throws(
    () => validateRevealScanContract(missingRow.doc, missingRow.inputs.lock),
    /scoring ids.*缺 6515|rows 必須 exact/,
  )

  const extraRow = buildValid()
  extraRow.doc.rows.push({ ...extraRow.doc.rows[0], id: '9999' })
  assert.throws(
    () => validateRevealScanContract(extraRow.doc, extraRow.inputs.lock),
    /scoring ids.*多 9999|rows 必須 exact/,
  )
})

test('mutation：窗內除息必走逐事件還原；把 adjusted 報酬退回 raw 必紅', () => {
  const inputs = makeInputs()
  inputs.corporateActions = [{
    code: '2347',
    date: '2026-08-19',
    cash_dividend: 2,
    stock_dividend_ratio: 0,
    subscription_ratio: 0,
    subscription_price: 0,
    source_evidence_id: 'twse_corporate_actions',
  }]
  const doc = buildRevealScanContract(inputs)
  const row = doc.rows.find((candidate) => candidate.id === '2347')
  assert.equal(row.corporate_action_flag, true)
  assert.ok(row.adj_pct > row.raw_pct)
  row.adj_pct = row.raw_pct
  row.published_return_pct = Math.round(row.raw_pct * 10_000) / 10_000
  assert.throws(() => validateRevealScanContract(doc, inputs.lock), /adjusted return 重算不符/)
})

test('多公司行動依日序複利：配股＋現增後的現金股利要乘新股數', () => {
  const inputs = makeInputs()
  inputs.corporateActions = [{
    code: '2347',
    date: '2026-08-18',
    cash_dividend: 0,
    stock_dividend_ratio: 0.1,
    subscription_ratio: 0.2,
    subscription_price: 85,
    source_evidence_id: 'twse_corporate_actions',
  }, {
    code: '2347',
    date: '2026-08-19',
    cash_dividend: 2,
    stock_dividend_ratio: 0,
    subscription_ratio: 0,
    subscription_price: 0,
    source_evidence_id: 'twse_corporate_actions',
  }]
  const row = buildRevealScanContract(inputs).rows.find((candidate) => candidate.id === '2347')
  assert.equal(row.ending_shares_per_initial_share, 1.3)
  assert.equal(row.cash_dividend_per_share, 2.6)
  assert.equal(row.subscription_cost_per_initial_share, 17)
  assert.equal(row.adj_pct, 28.6)
  assert.equal(row.published_return_pct, 28.6)
  assert.deepEqual(row.corporate_action_types, ['cash_dividend', 'stock_dividend', 'subscription'])
})

test('mutation：8299 公司行動若誤接 TWSE source 必紅；同 code/date 重複事件必紅', () => {
  const wrongMarket = makeInputs()
  wrongMarket.corporateActions = [{
    code: '8299',
    date: '2026-08-19',
    cash_dividend: 2,
    stock_dividend_ratio: 0,
    subscription_ratio: 0,
    subscription_price: 0,
    source_evidence_id: 'twse_corporate_actions',
  }]
  assert.throws(() => buildRevealScanContract(wrongMarket), /來源.*與行情市場 tpex 不一致/)

  const duplicate = makeInputs()
  const action = {
    code: '2347',
    date: '2026-08-19',
    cash_dividend: 2,
    stock_dividend_ratio: 0,
    subscription_ratio: 0,
    subscription_price: 0,
    source_evidence_id: 'twse_corporate_actions',
  }
  duplicate.corporateActions = [action, { ...action }]
  assert.throws(() => buildRevealScanContract(duplicate), /重複 code\/date/)
})

test('mutation：停牌／缺價與 exclusion event 都 fail closed', () => {
  const missingQuote = makeInputs()
  delete missingQuote.marketDays['2026-08-19'].twse.quotes['2347']
  assert.throws(() => buildRevealScanContract(missingQuote), /缺官方收盤（停牌或資料缺口）/)

  const exclusion = makeInputs()
  exclusion.exclusionChecks.tpex_target_suspension_rows = 1
  assert.throws(() => buildRevealScanContract(exclusion), /exclusion_checks 必須三項皆 0/)
})

test('mutation：source trace、benchmark 與 exclusion 的 pinned SHA/dataset 漂移必紅', () => {
  const trace = buildValid()
  trace.doc.rows[0].source_trace[0].raw_sha256 = null
  assert.throws(() => validateRevealScanContract(trace.doc, trace.inputs.lock), /缺 pinned raw SHA|cardinality 不一致/)

  const benchmark = buildValid()
  benchmark.doc.meta.benchmark.raw_sha256[0] = null
  assert.throws(
    () => validateRevealScanContract(benchmark.doc, benchmark.inputs.lock),
    /缺 pinned raw SHA|benchmark 缺兩端官方 URL\/raw SHA/,
  )

  const exclusion = buildValid()
  exclusion.doc.meta.corporate_action_exclusion_checks.sources[0].dataset = 'TWSE fake'
  assert.throws(() => validateRevealScanContract(exclusion.doc, exclusion.inputs.lock), /dataset 集合不符|不在官方 source allowlist/)
})

test('mutation：stored validator 不接受假官方、假 evidence、錯 types/version/name/date', () => {
  const evil = buildValid()
  evil.doc.rows[0].source_trace[0].urls[0] = 'https://evil.invalid/fake'
  assert.throws(() => validateRevealScanContract(evil.doc, evil.inputs.lock), /官方 endpoint/)

  const fakeEvidence = makeInputs()
  fakeEvidence.corporateActions = [{
    code: '2347', date: '2026-08-19', cash_dividend: 2,
    stock_dividend_ratio: 0, subscription_ratio: 0, subscription_price: 0,
    source_evidence_id: 'fake',
  }]
  fakeEvidence.corporateActionSources.push({
    source_id: 'fake',
    dataset: 'TWSE TWT49U/TWT49UDetail',
    url: fakeEvidence.corporateActionSources[0].url,
    raw_sha256: '7'.repeat(64),
  })
  assert.throws(() => buildRevealScanContract(fakeEvidence), /source_id.*重複|source_evidence_id.*不一致/)

  const wrongTypes = makeInputs()
  wrongTypes.corporateActions = [{
    code: '2347', date: '2026-08-19', cash_dividend: 2,
    stock_dividend_ratio: 0, subscription_ratio: 0, subscription_price: 0,
    source_evidence_id: 'twse_corporate_actions',
  }]
  const wrongTypesDoc = buildRevealScanContract(wrongTypes)
  const actionRow = wrongTypesDoc.rows.find((row) => row.id === '2347')
  actionRow.corporate_action_types = ['stock_dividend']
  assert.throws(() => validateRevealScanContract(wrongTypesDoc, wrongTypes.lock), /corporate_action_types.*不一致/)

  const duplicateStored = buildRevealScanContract(wrongTypes)
  const duplicateRow = duplicateStored.rows.find((row) => row.id === '2347')
  duplicateRow.corporate_actions.push({ ...duplicateRow.corporate_actions[0] })
  assert.throws(() => validateRevealScanContract(duplicateStored, wrongTypes.lock), /重複 code\/date/)

  const version = buildValid()
  version.doc.meta.contract_version = 'bogus'
  assert.throws(() => validateRevealScanContract(version.doc, version.inputs.lock), /contract_version/)

  const blankName = buildValid()
  blankName.doc.rows[0].name = ''
  assert.throws(() => validateRevealScanContract(blankName.doc, blankName.inputs.lock), /name 不得空白/)

  const wrongDate = buildValid()
  wrongDate.doc.rows[0].source_trace[0].urls[0] = wrongDate.doc.rows[0].source_trace[0].urls[0]
    .replace('date=20260814', 'date=20260813')
  assert.throws(() => validateRevealScanContract(wrongDate.doc, wrongDate.inputs.lock), /日期與 price_window 不一致/)

  const evilBenchmark = buildValid()
  evilBenchmark.doc.meta.benchmark.source_urls[0] = 'https://evil.invalid/fake'
  assert.throws(() => validateRevealScanContract(evilBenchmark.doc, evilBenchmark.inputs.lock), /benchmark source trace|官方 endpoint/)
})

test('official status：未知錯誤不得冒充休市／0 事件；只接受已驗 no-data 形狀', async () => {
  assert.throws(
    () => parseTwseDay({ stat: 'ERROR', tables: [] }, '2026-08-17'),
    /不在允許狀態/,
  )
  assert.deepEqual(
    parseTwseDay({ stat: '很抱歉，沒有符合條件的資料!', tables: [] }, '2026-02-17'),
    { status: 'CLOSED', quotes: {} },
  )
  assert.throws(
    () => parseTpexDay({ date: '20260817', stat: 'error', tables: [] }, '2026-08-17'),
    /stat=error 不合法/,
  )
  assert.deepEqual(
    parseTpexDay({
      date: '20260217', stat: 'ok',
      tables: [{ title: '上櫃股票行情', fields: [], data: [] }],
    }, '2026-02-17'),
    { status: 'CLOSED', quotes: {} },
  )
  assert.throws(
    () => twseEventRows({ stat: 'ERROR' }, 'TWSE TWTAUU', CODES, { start: '2026-08-14', end: '2026-08-21' }),
    /不在允許狀態/,
  )
  assert.throws(
    () => twseEventRows({
      stat: 'OK',
      title: '變更股票面額恢復買賣參考價格',
      params: { action: 'TWTB8U', startDate: '20260814', endDate: '20260821', response: 'json' },
      fields: ['恢復買賣日期', '股票代號'],
      data: [],
    }, 'TWSE TWTAUU', CODES, { start: '2026-08-14', end: '2026-08-21' }),
    /dataset fingerprint/,
    'TWTAUU/TWTB8U 真官方 raw 也不得互換',
  )
  assert.deepEqual(
    twseEventRows({
      stat: 'OK',
      title: '114年08月21日 至 115年08月21日 股票減資恢復買賣參考價格',
      strDate: '20250821',
      endDate: '20260821',
      fields: ['恢復買賣日期', '股票代號'],
      data: [['115年01月12日', '1414']],
    }, 'TWSE TWTAUU', CODES, { start: '2026-08-14', end: '2026-08-21' }, {
      responseWindow: { start: '2025-08-21', end: '2026-08-21' },
      requireBindableBody: true,
    }),
    [],
    'TWTAUU 真官方 strDate/endDate shape 要能通過 positive-control 驗證',
  )
  assert.throws(
    () => twseEventRows({ stat: '很抱歉，沒有符合條件的資料!' }, 'TWSE TWTB8U', CODES, {
      start: '2026-08-14', end: '2026-08-21',
    }, {
      responseWindow: { start: '2025-08-21', end: '2026-08-21' },
      requireBindableBody: true,
    }),
    /coverage probe 不得以 generic NO_DATA/,
    'TWTB8U 不得被跨請求共用的 generic body 頂掉',
  )
  const coverageOptions = {
    responseWindow: { start: '2025-08-21', end: '2026-08-21' },
    requireBindableBody: true,
    requireData: false,
  }
  const twseCoverageFixtures = [{
    dataset: 'TWSE TWTAUU',
    response: {
      stat: 'OK', title: '股票減資恢復買賣參考價格', strDate: '20250821', endDate: '20260821',
      fields: ['恢復買賣日期', '股票代號'],
    },
  }, {
    dataset: 'TWSE TWTB8U',
    response: {
      stat: 'OK', title: '變更股票面額恢復買賣參考價格',
      params: { action: 'TWTB8U', startDate: '20250821', endDate: '20260821', response: 'json' },
      fields: ['恢復買賣日期', '股票代號'],
    },
  }]
  const malformedCoverageRows = [
    { row: [], error: /欄數必須 exact/ },
    { row: ['115年01月12日', '1414', '多餘欄'], error: /欄數必須 exact/ },
    { row: [null, null], error: /股票代號不合法/ },
    { row: ['garbage', '9999'], error: /恢復買賣日期無法解析/ },
    { row: ['114年08月20日', '1414'], error: /不在 coverage/ },
  ]
  for (const { dataset, response } of twseCoverageFixtures) {
    for (const { row, error } of malformedCoverageRows) {
      assert.throws(
        () => twseEventRows({ ...response, data: [row] }, dataset, CODES, {
          start: '2026-08-14', end: '2026-08-21',
        }, coverageOptions),
        error,
        `${dataset} 必須先逐列驗完整 positive-control schema，再過濾非目標 code`,
      )
    }
  }
  assert.deepEqual(
    twseEventRows({
      stat: 'OK', title: '變更股票面額恢復買賣參考價格',
      params: { action: 'TWTB8U', startDate: '20230712', endDate: '20240712', response: 'json' },
      fields: ['恢復買賣日期', '股票代號'], data: [],
    }, 'TWSE TWTB8U', CODES, { start: '2024-07-11', end: '2024-07-12' }, {
      responseWindow: { start: '2023-07-12', end: '2024-07-12' },
      requireBindableBody: true,
      requireData: false,
    }),
    [],
    '官方可綁定的 TWTB8U 空表就是 0 事件，不得因稀疏資料鎖死 producer',
  )
  assert.throws(
    () => tpexSuspensionRows([{
      ExRrightsExDividendDate: '1150812',
      SecuritiesCompanyCode: '6023',
    }], CODES, { start: '2026-08-14', end: '2026-08-21' }),
    /dataset fingerprint 欄 DateOfSuspendedTrading/,
    '除權息 array 不得冒充停復牌 dataset',
  )
  await assert.rejects(
    () => collectCorporateActions({
      priceWindow: { start: '2026-08-14', end: '2026-08-21' },
      codes: CODES,
      fetcher: async (url) => ({
        json: url.includes('TWT49U') ? { stat: 'ERROR' } : [],
        raw_sha256: '6'.repeat(64),
      }),
    }),
    /TWSE TWT49U stat=ERROR 不在允許狀態/,
  )
})

test('TWT49U 無資料可省略回傳日期和 data，有列或日期矛盾仍拒絕', async () => {
  const collect = body => collectCorporateActions({
    priceWindow: { start: '2026-08-14', end: '2026-08-21' },
    codes: ['9999'],
    fetcher: async url => ({
      json: url.includes('TWT49U') ? body : [{ ExRrightsExDividendDate: '1150812', SecuritiesCompanyCode: '9998', CashDividend: '0', StockDividendRatio: '0', SubscriptionRatioToNewSharesIssued: '0', SubscriptionPricePerShare: '0' }],
      raw_sha256: '6'.repeat(64),
    }),
  })
  const empty = { stat: '很抱歉，沒有符合條件的資料!' }
  assert.deepEqual((await collect(empty)).actions, [])
  await assert.rejects(collect({ ...empty, data: [[]] }), /NO_DATA/)
  await assert.rejects(collect({ ...empty, strDate: '20260815', endDate: '20260821' }), /response range/)
  await assert.rejects(collect({ stat: 'OK', strDate: '20260814', endDate: '20260821', data: [] }), /欄名找不到/)
})

function replayEmptyTwseActions(t, response) {
  const podcastDir = fs.mkdtempSync(path.join(os.tmpdir(), 'reveal-actions-'))
  t.after(() => fs.rmSync(podcastDir, { recursive: true, force: true }))
  function pin(body, file) {
    const bytes = JSON.stringify(body)
    const hash = crypto.createHash('sha256').update(bytes).digest('hex')
    const dest = path.join(podcastDir, file ?? `data/raw/${hash}.json`)
    fs.mkdirSync(path.dirname(dest), { recursive: true })
    fs.writeFileSync(dest, bytes)
    return hash
  }
  const inputs = makeInputs()
  inputs.lock.scoring_population.codes = ['9999']
  inputs.sourceCalls = [{ code: '9999', name: '假股甲', scored: true }]
  const ref = inputs.lock.scoring_population.source_published_snapshot
  ref.sha256 = pin({ calls: inputs.sourceCalls }, ref.path)
  for (const entry of inputs.calendar.observations) {
    const day = inputs.marketDays[entry.date]
    const date = entry.date.replaceAll('-', '')
    day.twse.quotes = { '9999': { name: '假股甲', close: 100 } }
    day.tpex.quotes = {}
    entry.twse_source_sha256 = day.twse.raw_sha256 = pin({ stat: 'OK', date, tables: [
      { title: '每日收盤行情', fields: ['證券代號', '證券名稱', '收盤價'], data: [['9999', '假股甲', 100]] },
    ] })
    entry.tpex_source_sha256 = day.tpex.raw_sha256 = pin({ stat: 'ok', date, tables: [
      { title: '上櫃股票行情', fields: ['代號', '名稱', '收盤'], data: [['9998', '假股甲', 100]] },
    ] })
  }
  inputs.calendar = sealTradingCalendar(inputs.calendar)
  const benchmark = inputs.benchmark
  benchmark.raw_sha256 = ['start', 'end'].map(key => pin({
    stat: 'OK', date: benchmark[`${key}_date`].replaceAll('-', ''), tables: [{
      title: '報酬指數(臺灣證券交易所)', fields: ['報酬指數', '收盤指數'], data: [[benchmark.name, benchmark[`${key}_value`]]],
    }],
  }))
  inputs.corporateActionSources[0].raw_sha256 = pin(response)
  const [reduction, par, suspension] = inputs.exclusionChecks.sources
  const base = { stat: 'OK', fields: ['恢復買賣日期', '股票代號'], data: [] }
  reduction.raw_sha256 = pin({ ...base, title: '減資', strDate: '20250821', endDate: '20260821' })
  par.raw_sha256 = pin({ ...base, title: '變更股票面額', params: {
    action: 'TWTB8U', startDate: '20250821', endDate: '20260821', response: 'json',
  } })
  suspension.raw_sha256 = pin([{ SecuritiesCompanyCode: '9998', DateOfSuspendedTrading: '1150102', DateOfResumedTrading: '1150103' }])
  pin(inputs.lock, 'ep48/definition-lock.json')
  pin(buildRevealScanContract(inputs), 'ep48/reveal-scan-contract.json')
  const scan = checkStoredRevealScan({ episodeArg: 'ep48', podcastDir })
  assert.equal(scan.rows[0].corporate_action_flag, false)
}

test('TWT49U 只回無資料訊息，已存的開獎結果可從原始檔重播', t => {
  replayEmptyTwseActions(t, { stat: '很抱歉，沒有符合條件的資料!' })
})

test('TWT49U 舊檔保留查詢日期和空 data，開獎結果仍可重播', t => {
  replayEmptyTwseActions(t, {
    stat: '很抱歉，沒有符合條件的資料!', strDate: '20260814', endDate: '20260821', data: [],
  })
})

test('TWT49UDetail 只接受真實小寫 ok／exact code；TPEx 滾動快照必須覆蓋起點', async () => {
  const parent = {
    stat: 'OK',
    strDate: '20260814',
    endDate: '20260821',
    fields: ['資料日期', '股票代號', '權值+息值', '權/息', '詳細資料'],
    data: [['115年08月19日', '2347', '0', '權', '2347,20260819']],
  }
  const detail = {
    stat: 'ok',
    fields: [
      '股票代號', '(每股配發現金股利)除息',
      'A. 按普通股股東持股比例每千股無償配股', '按股東持股比例每千股認購', '每股認購金額',
    ],
    data: [['2347  ', '1 元／股', '100 股', '0 股', '0 元／股']],
  }
  const tpexCoverage = [{
    ExRrightsExDividendDate: '1150812',
    SecuritiesCompanyCode: '6023',
    CashDividend: '0',
    StockDividendRatio: '0',
    SubscriptionRatioToNewSharesIssued: '0',
    SubscriptionPricePerShare: '0',
  }]
  const responseFor = (detailJson) => async (url) => ({
    json: url.includes('TWT49UDetail')
      ? detailJson
      : url.includes('TWT49U?')
        ? parent
        : tpexCoverage,
    raw_sha256: '6'.repeat(64),
  })
  const result = await collectCorporateActions({
    priceWindow: { start: '2026-08-14', end: '2026-08-21' },
    codes: CODES,
    fetcher: responseFor(detail),
  })
  assert.equal(result.actions[0].code, '2347')
  assert.equal(result.actions[0].stock_dividend_ratio, 0.1)

  await assert.rejects(
    () => collectCorporateActions({
      priceWindow: { start: '2026-08-14', end: '2026-08-21' },
      codes: CODES,
      fetcher: responseFor({ ...detail, stat: 'ERROR' }),
    }),
    /TWT49UDetail.*stat=ERROR.*ok/,
  )
  const shortWindowResponse = async (url) => ({
    json: url.includes('TWT49U?')
      ? { ...parent, endDate: '20260818' }
      : url.includes('TWT49UDetail')
        ? detail
        : tpexCoverage,
    raw_sha256: '6'.repeat(64),
  })
  await assert.rejects(
    () => collectCorporateActions({
      priceWindow: { start: '2026-08-14', end: '2026-08-21' },
      codes: CODES,
      fetcher: shortWindowResponse,
    }),
    /response range=20260814→20260818.*20260814→20260821 不一致/,
  )
  assert.throws(
    () => validateTpexCorporateActionCoverage(
      [{ ExRrightsExDividendDate: '1150815', SecuritiesCompanyCode: '6023' }],
      { start: '2026-08-14', end: '2026-08-21' },
    ),
    /滾動快照最早只到 2026-08-15\(Sat\).*未覆蓋.*2026-08-14\(Fri\)/,
  )
  for (const badTpex of [[], {}, [{ ExRrightsExDividendDate: 'bad', SecuritiesCompanyCode: '2347' }]]) {
    let calledExDailyQ = false
    await assert.rejects(
      () => collectCorporateActions({
        priceWindow: { start: '2026-08-14', end: '2026-08-21' },
        codes: CODES,
        now: new Date('2026-08-22T18:00:00+08:00'),
        fetcher: async (url) => {
          if (url.includes('exDailyQ')) calledExDailyQ = true
          return {
            json: url.includes('TWT49U')
              ? { stat: '很抱歉，沒有符合條件的資料!', strDate: '20260814', endDate: '20260821', data: [] }
              : badTpex,
            raw_sha256: '6'.repeat(64),
          }
        },
      }),
    )
    assert.equal(calledExDailyQ, false, 'prepost 非覆蓋範圍失敗不得改抓 exDailyQ')
  }
})

test('reveal-daily v3：codes、pinned sessions、source SHA、open/close 都須 exact', () => {
  const { inputs, doc: scan } = buildValid()
  const daily = {
    episode: 'ep48',
    base_day: '2026-08-14',
    price_window: { start: '2026-08-14', end: '2026-08-21' },
    observation_window: { start: '2026-08-17', end: '2026-08-21' },
    official_trading_days: 5,
    official_source_sha256: Object.fromEntries(PRICE_DATES.map((date) => [date, {
      twse: SHA.twse,
      tpex: SHA.tpex,
    }])),
    series: Object.fromEntries(CODES.map((code) => [code, PRICE_DATES.map((date) => ({
      date, open: 100, close: 101,
    }))])),
  }
  assert.equal(validateRevealDailyContract({ lock: inputs.lock, scan, daily, episodeArg: 'ep48' }), true)

  const wrongEpisode = structuredClone(daily)
  wrongEpisode.episode = 'ep49'
  assert.throws(
    () => validateRevealDailyContract({ lock: inputs.lock, scan, daily: wrongEpisode, episodeArg: 'ep49' }),
    /definition-lock\.episode=EP48.*ep49 不一致/,
  )

  const downgradedLock = structuredClone(inputs.lock)
  delete downgradedLock.price_window
  assert.throws(
    () => validateRevealDailyContract({ lock: downgradedLock, scan, daily, episodeArg: 'ep48' }),
    /price_window/,
    'daily checker 不得因 lock.price_window 被刪而降級',
  )

  const missingDay = structuredClone(daily)
  missingDay.series['8299'].splice(2, 1)
  assert.throws(
    () => validateRevealDailyContract({ lock: inputs.lock, scan, daily: missingDay, episodeArg: 'ep48' }),
    /dates 與 pinned sessions 不一致/,
  )
  const wrongSha = structuredClone(daily)
  wrongSha.official_source_sha256['2026-08-21'].tpex = '9'.repeat(64)
  assert.throws(
    () => validateRevealDailyContract({ lock: inputs.lock, scan, daily: wrongSha, episodeArg: 'ep48' }),
    /source SHA.*不一致/,
  )
  const nullOpen = structuredClone(daily)
  nullOpen.series['2347'][0].open = null
  assert.throws(
    () => validateRevealDailyContract({ lock: inputs.lock, scan, daily: nullOpen, episodeArg: 'ep48' }),
    /null 不得 coercion/,
  )
})

test('mutation：Number(null) coercion 域逐一必紅', async (t) => {
  await t.test('官方 quote.close=null', () => {
    const inputs = makeInputs()
    inputs.marketDays['2026-08-14'].twse.quotes['2347'].close = null
    assert.throws(() => buildRevealScanContract(inputs), /close=.*null.*不是正數/)
  })

  const rowNumericKeys = [
    'close_start', 'close_end', 'raw_pct', 'adj_pct', 'published_return_pct',
    'debug_raw_return_pct', 'excess_pp_vs_taiex_total_return', 'trading_days_used',
  ]
  for (const key of rowNumericKeys) {
    await t.test(`row.${key}=null`, () => {
      const { inputs, doc } = buildValid()
      doc.rows[0][key] = null
      assert.throws(() => validateRevealScanContract(doc, inputs.lock))
    })
  }

  for (const key of ['start_value', 'end_value', 'return_pct']) {
    await t.test(`benchmark.${key}=null`, () => {
      const { inputs, doc } = buildValid()
      doc.meta.benchmark[key] = null
      assert.throws(() => validateRevealScanContract(doc, inputs.lock))
    })
  }

  for (const key of [
    'twse_reduction_resume_rows', 'twse_par_value_resume_rows', 'tpex_target_suspension_rows',
  ]) {
    await t.test(`exclusion.${key}=null`, () => {
      const { inputs, doc } = buildValid()
      doc.meta.corporate_action_exclusion_checks[key] = null
      assert.throws(() => validateRevealScanContract(doc, inputs.lock))
    })
  }

  for (const key of [
    'cash_dividend', 'stock_dividend_ratio', 'subscription_ratio', 'subscription_price',
  ]) {
    await t.test(`corporate action ${key}=null`, () => {
      const inputs = makeInputs()
      const action = {
        code: '2347',
        date: '2026-08-19',
        cash_dividend: 2,
        stock_dividend_ratio: 0,
        subscription_ratio: 0,
        subscription_price: 0,
        source_evidence_id: 'twse_corporate_actions',
      }
      action[key] = null
      inputs.corporateActions = [action]
      assert.throws(() => buildRevealScanContract(inputs), /必須是 >= 0 的有限數/)
    })
  }

  for (const key of [
    'cash_dividend_per_share', 'stock_dividend_ratio', 'subscription_ratio',
    'subscription_cost_per_initial_share', 'ending_shares_per_initial_share',
  ]) {
    await t.test(`corporate action summary ${key}=null`, () => {
      const inputs = makeInputs()
      inputs.corporateActions = [{
        code: '2347',
        date: '2026-08-19',
        cash_dividend: 2,
        stock_dividend_ratio: 0,
        subscription_ratio: 0,
        subscription_price: 0,
        source_evidence_id: 'twse_corporate_actions',
      }]
      const doc = buildRevealScanContract(inputs)
      doc.rows.find((row) => row.id === '2347')[key] = null
      assert.throws(() => validateRevealScanContract(doc, inputs.lock))
    })
  }
})

test('所有官方 fetch 都顯式 forceRefresh=true 且要求 raw SHA', async () => {
  const implementation = fs.readFileSync(new URL('./collect-reveal-scan.mjs', import.meta.url), 'utf8')
  assert.equal(
    [...implementation.matchAll(/\bfetcher\s*\(/g)].length,
    1,
    '官方 fetcher 只能在 fetchPinned 內呼叫，不得新增 bypass callsite',
  )
  const seen = []
  const fetcher = async (url, key, options) => {
    seen.push({ url, key, options })
    return { json: { ok: true }, raw_sha256: '9'.repeat(64) }
  }
  await fetchPinned(fetcher, 'https://example.invalid/official', 'fixture')
  assert.deepEqual(seen[0].options, { forceRefresh: true })

  await assert.rejects(
    () => fetchPinned(async () => ({ json: {}, raw_sha256: null }), 'https://example.invalid/bad', 'bad'),
    /缺 json\/raw_sha256/,
  )

  let attempts = 0
  const retried = await fetchPinned(async (url, key, options) => {
    attempts += 1
    assert.deepEqual(options, { forceRefresh: true })
    if (attempts < 3) throw new Error('terminated')
    return { json: { ok: true }, raw_sha256: '8'.repeat(64) }
  }, 'https://example.invalid/transient', 'transient')
  assert.deepEqual(retried.json, { ok: true })
  assert.equal(attempts, 3)

  let permanentAttempts = 0
  await assert.rejects(
    () => fetchPinned(async () => {
      permanentAttempts += 1
      throw new Error('schema contract broken')
    }, 'https://example.invalid/permanent', 'permanent'),
    /schema contract broken/,
  )
  assert.equal(permanentAttempts, 1, '非 transient 錯誤不得重試')
})

test('stored v3 checker 要將 row.name exact 綁定 locked source snapshot', (t) => {
  const podcastDir = path.resolve(import.meta.dirname, '..')
  const lock = JSON.parse(fs.readFileSync(path.join(podcastDir, 'ep48', 'definition-lock.json')))
  const scan = JSON.parse(fs.readFileSync(path.join(podcastDir, 'ep48', 'reveal-scan-contract.json')))
  const missingRaw = (scan.meta?.trading_calendar?.observations ?? [])
    .flatMap((obs) => [obs.twse_source_sha256, obs.tpex_source_sha256])
    .filter(Boolean)
    .find((sha) => !fs.existsSync(path.join(podcastDir, 'data', 'raw', `${sha}.json`)))
  if (missingRaw) {
    return t.skip(`EP48 官方原始檔不在公開庫（缺 data/raw/${missingRaw}.json）`)
  }
  scan.rows[0].name = '完全錯的公司名'
  assert.throws(
    () => validateRevealScanContract(scan, lock, { podcastDir }),
    /locked source snapshot name/,
  )

  const daily = JSON.parse(fs.readFileSync(path.join(podcastDir, 'ep48', 'reveal-daily.json')))
  assert.throws(
    () => validateRevealDailyContract({ lock, scan, daily, episodeArg: 'ep48', podcastDir }),
    /locked source snapshot name/,
    'standalone daily checker 也必須重驗 upstream scan evidence',
  )
})

const TPEX_EXDAILYQ_FIELDS = [
  '除權息日期', '代號', '名稱', '除權息前收盤價', '除權息參考價', '權值', '息值', '權值+息值',
  '權/息', '漲停價', '跌停價', '開始交易基準價', '減除股利參考價', '現金股利', '每仟股無償配股',
  '現金增資股數', '現金增資認購價', '公開承銷股數', '員工認購股數', '原股東認購股數', '按持股比例仟股認購',
]
const TPEX_TEST_CODES = ['9999', '9998', '9997']
const TPEX_PREPOST_THREE = [
  { SecuritiesCompanyCode: '9990', ExRrightsExDividendDate: '1150814', CashDividend: '0', StockDividendRatio: '0', SubscriptionRatioToNewSharesIssued: '0', SubscriptionPricePerShare: '0' },
  { SecuritiesCompanyCode: '9999', ExRrightsExDividendDate: '1150818', CashDividend: '2.5', StockDividendRatio: '0', SubscriptionRatioToNewSharesIssued: '0', SubscriptionPricePerShare: '0' },
  { SecuritiesCompanyCode: '9998', ExRrightsExDividendDate: '1150819', CashDividend: '0', StockDividendRatio: '0.1', SubscriptionRatioToNewSharesIssued: '0', SubscriptionPricePerShare: '0' },
  { SecuritiesCompanyCode: '9997', ExRrightsExDividendDate: '1150820', CashDividend: '0', StockDividendRatio: '0', SubscriptionRatioToNewSharesIssued: '0.1592744095', SubscriptionPricePerShare: '71' },
]

function makeTpexExDailyQRow({ date = '115/08/18', code = '9999', cash = '0', stockPerK = '0', subShares = '0', subPrice = '0', origShares = '0', perKSub = '0' } = {}) {
  return [date, code, `假股${code}`, '100', '97.5', '0', cash, cash, '除息', '110', '90', '97.5', '97.5', cash, stockPerK, subShares, subPrice, '0', '0', origShares, perKSub]
}

function makeTpexExDailyQBody(rows, { stat = 'ok', date = '20260814~20260821', fields = TPEX_EXDAILYQ_FIELDS, totalCount = rows.length } = {}) {
  return { stat, date, tables: [{ title: '', totalCount, fields, data: rows }] }
}

const TPEX_EXDAILYQ_THREE_ROWS = [
  makeTpexExDailyQRow({ date: '115/08/18', code: '9999', cash: '2.5' }),
  makeTpexExDailyQRow({ date: '115/08/19', code: '9998', stockPerK: '100' }),
  makeTpexExDailyQRow({ date: '115/08/20', code: '9997', subShares: '20000000', subPrice: '71.00', origShares: '16000000', perKSub: '127.41952760' }),
]

function canonicalJsonForPin(value) {
  if (Array.isArray(value)) return value.map(canonicalJsonForPin)
  if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).sort().map((k) => [k, canonicalJsonForPin(value[k])]))
  return value
}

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

function makeTpexSprcHisBody(year, rows, {
  stat = 'ok',
  outerDate = year,
  tableDate = year,
  fields = TPEX_SPRCHIS_FIELDS,
  totalCount = rows.length,
} = {}) {
  return {
    date: outerDate,
    stat,
    tables: [{
      date: tableDate,
      totalCount,
      fields,
      data: rows,
    }],
  }
}

function makeTpexThreeStockFetcher({ podcastDir = null, prepostEarliest = '1150814', exDailyQBody = null, onRequest = null } = {}) {
  const wrap = (obj) => {
    const bytes = JSON.stringify(canonicalJsonForPin(obj))
    const hash = crypto.createHash('sha256').update(bytes).digest('hex')
    if (podcastDir) {
      const dest = path.join(podcastDir, 'data', 'raw', `${hash}.json`)
      if (!fs.existsSync(dest)) { fs.mkdirSync(path.dirname(dest), { recursive: true }); fs.writeFileSync(dest, bytes) }
    }
    return { json: obj, raw_sha256: hash }
  }
  return async (url, cacheKey) => {
    onRequest?.(url, cacheKey)
    const u = new URL(url)
    if (u.pathname === '/rwd/zh/afterTrading/MI_INDEX' && u.searchParams.get('type') === 'ALLBUT0999') {
      return wrap({ stat: 'OK', date: u.searchParams.get('date'), tables: [{ title: '每日收盤行情', fields: ['證券代號', '證券名稱', '收盤價'], data: [['9991', '上市填充', '100']] }] })
    }
    if (u.pathname === '/www/zh-tw/afterTrading/dailyQuotes') {
      const date = decodeURIComponent(u.searchParams.get('date')).replaceAll('/', '-')
      const data = TPEX_TEST_CODES.map((code, i) => [code, `假股${code}`, String(date === '2026-08-21' ? 110 + i : 100 + i)])
      return wrap({ stat: 'ok', date: date.replaceAll('-', ''), tables: [{ title: '上櫃股票行情', fields: ['代號', '名稱', '收盤'], data }] })
    }
    if (u.pathname === '/rwd/zh/afterTrading/MI_INDEX' && u.searchParams.get('type') === 'IND') {
      const end = u.searchParams.get('date') === '20260821'
      return wrap({ stat: 'OK', date: u.searchParams.get('date'), tables: [{ title: '報酬指數(臺灣證券交易所)', fields: ['報酬指數', '收盤指數'], data: [['發行量加權股價報酬指數', end ? '1010' : '1000']] }] })
    }
    if (u.pathname === '/rwd/zh/exRight/TWT49U') return wrap({ stat: '很抱歉，沒有符合條件的資料!', strDate: u.searchParams.get('startDate'), endDate: u.searchParams.get('endDate'), data: [] })
    if (u.pathname === '/openapi/v1/tpex_exright_prepost') {
      return wrap(prepostEarliest === '1150814' ? TPEX_PREPOST_THREE : [{ ...TPEX_PREPOST_THREE[0], ExRrightsExDividendDate: prepostEarliest }])
    }
    if (u.pathname === '/www/zh-tw/bulletin/exDailyQ') {
      if (!exDailyQBody) throw new Error('不應呼叫 exDailyQ')
      return wrap(exDailyQBody)
    }
    if (u.pathname === '/exchangeReport/TWTAUU') return wrap({ stat: 'OK', title: '減資恢復買賣參考價格', strDate: u.searchParams.get('startDate'), endDate: u.searchParams.get('endDate'), fields: ['恢復買賣日期', '股票代號'], data: [] })
    if (u.pathname === '/exchangeReport/TWTB8U') return wrap({ stat: 'OK', title: '變更股票面額恢復買賣參考價格', params: { action: 'TWTB8U', startDate: u.searchParams.get('startDate'), endDate: u.searchParams.get('endDate'), response: 'json' }, fields: ['恢復買賣日期', '股票代號'], data: [] })
    if (u.pathname === '/www/zh-tw/bulletin/sprcHis') {
      const year = u.searchParams.get('date')
      const rows = year === '2026' ? [[1, '上櫃股票', '9990', '假股9990', '115/01/02', '8:00', '-', '-']] : []
      return wrap(makeTpexSprcHisBody(year, rows))
    }
    if (u.pathname === '/openapi/v1/tpex_spendi_history') {
      throw new Error('不應再問舊來源 tpex_spendi_history')
    }
    throw new Error(`Unexpected URL: ${url}`)
  }
}

test('TPEx 表夠長時不打 exDailyQ，且整個輸出物件與改前完全一致', async (t) => {
  const podcastDir = fs.mkdtempSync(path.join(os.tmpdir(), 'reveal-tpex-prepost-'))
  t.after(() => fs.rmSync(podcastDir, { recursive: true, force: true }))
  const calls = []
  const lock = makeLock()
  lock.scoring_population.codes = [...TPEX_TEST_CODES]
  const sourceCalls = TPEX_TEST_CODES.map((code) => ({ code, name: `假股${code}`, scored: true }))
  const snapBytes = JSON.stringify({ calls: sourceCalls })
  lock.scoring_population.source_published_snapshot.sha256 = crypto.createHash('sha256').update(snapBytes).digest('hex')
  fs.mkdirSync(path.join(podcastDir, 'ep46'), { recursive: true })
  fs.writeFileSync(path.join(podcastDir, 'ep46/published-calls.json'), snapBytes)

  const prepostDoc = await collectLockedScan({
    episodeArg: 'ep48',
    lock,
    sourceCalls,
    podcastDir,
    now: new Date('2026-08-22T18:00:00+08:00'),
    fetcher: makeTpexThreeStockFetcher({
      podcastDir,
      prepostEarliest: '1150814',
      onRequest: (url, key) => calls.push({ url, key }),
    }),
  })
  assert.equal(calls.some((c) => c.url.includes('exDailyQ')), false, '表夠長時不得打 exDailyQ')
  assert.equal(prepostDoc.meta._source_policy, '上市收盤走 TWSE MI_INDEX、上櫃走 TPEx dailyQuotes。除權息走 TWSE TWT49U/TWT49UDetail 與 TPEx tpex_exright_prepost；另以 TWSE TWTAUU/TWTB8U、TPEx sprcHis 的 force-refresh 可綁定回應逐列檢查母體窗內事件，不主張官方發布延遲不存在。全程官方源，沒有把 raw 冒充 total return。')
  assert.equal(prepostDoc.meta.candidate_source, 'ep46/published-calls.json 凍結 scored calls，由 ep48/definition-lock.json exact lock')
  assert.equal(prepostDoc.meta._status, 'EP48 開獎價格、雙窗與來源口徑由 producer 產生；verdict 仍由 verdicts.computed.json 機械產出。')
  for (const row of prepostDoc.rows) {
    const actionTrace = row.source_trace.find((s) => s.source_id === 'tpex_corporate_actions')
    assert.equal(actionTrace.dataset, 'TPEx tpex_exright_prepost')
    assert.equal(actionTrace.url, 'https://www.tpex.org.tw/openapi/v1/tpex_exright_prepost')
  }
  const exDailyDir = fs.mkdtempSync(path.join(os.tmpdir(), 'reveal-tpex-exdailyq-'))
  t.after(() => fs.rmSync(exDailyDir, { recursive: true, force: true }))
  fs.mkdirSync(path.join(exDailyDir, 'ep46'), { recursive: true })
  fs.writeFileSync(path.join(exDailyDir, 'ep46/published-calls.json'), snapBytes)
  const exCalls = []
  const exDailyBody = makeTpexExDailyQBody(TPEX_EXDAILYQ_THREE_ROWS)
  const exDailyDoc = await collectLockedScan({
    episodeArg: 'ep48',
    lock,
    sourceCalls,
    podcastDir: exDailyDir,
    now: new Date('2026-08-22T18:00:00+08:00'),
    fetcher: makeTpexThreeStockFetcher({
      podcastDir: exDailyDir,
      prepostEarliest: '1150815',
      exDailyQBody: exDailyBody,
      onRequest: (url, key) => exCalls.push({ url, key }),
    }),
  })
  const exCall = exCalls.find((c) => c.url.includes('exDailyQ'))
  assert.ok(exCall, '表不夠長時必須改抓 exDailyQ')
  assert.equal(exCall.url, 'https://www.tpex.org.tw/www/zh-tw/bulletin/exDailyQ?startDate=2026%2F08%2F14&endDate=2026%2F08%2F21&response=json')
  assert.equal(exCall.key, 'reveal_scan_tpex_exdailyq_20260814_20260821')
  assert.match(exDailyDoc.meta._source_policy, /TPEx exDailyQ/)
  assert.doesNotMatch(exDailyDoc.meta._source_policy, /tpex_exright_prepost/)
  for (const code of TPEX_TEST_CODES) {
    const a = prepostDoc.rows.find((r) => r.id === code)
    const b = exDailyDoc.rows.find((r) => r.id === code)
    assert.deepEqual(
      { adj_pct: b.adj_pct, published_return_pct: b.published_return_pct, cash: b.cash_dividend_per_share, stock: b.stock_dividend_ratio, sub: b.subscription_ratio, subCost: b.subscription_cost_per_initial_share, endShares: b.ending_shares_per_initial_share },
      { adj_pct: a.adj_pct, published_return_pct: a.published_return_pct, cash: a.cash_dividend_per_share, stock: a.stock_dividend_ratio, sub: a.subscription_ratio, subCost: a.subscription_cost_per_initial_share, endShares: a.ending_shares_per_initial_share },
      `${code} 兩條來源算出來的還原報酬與事件數字必須相同`,
    )
    const actionTrace = b.source_trace.find((s) => s.source_id === 'tpex_corporate_actions')
    assert.equal(actionTrace.dataset, 'TPEx exDailyQ')
    assert.equal(actionTrace.url, exCall.url)
  }
  fs.mkdirSync(path.join(exDailyDir, 'ep48'), { recursive: true })
  fs.writeFileSync(path.join(exDailyDir, 'ep48/definition-lock.json'), JSON.stringify(lock))
  fs.writeFileSync(path.join(exDailyDir, 'ep48/reveal-scan-contract.json'), JSON.stringify(exDailyDoc))
  assert.equal(checkStoredRevealScan({ episodeArg: 'ep48', podcastDir: exDailyDir }).rows.length, 3)

  const expectedQuoteUrls = [
    'https://www.tpex.org.tw/www/zh-tw/afterTrading/dailyQuotes?date=2026%2F08%2F14&response=json',
    'https://www.tpex.org.tw/www/zh-tw/afterTrading/dailyQuotes?date=2026%2F08%2F21&response=json',
  ]
  const expectedQuoteHashes = [
    '978296662242e6a34180cf93d5a28384193578ecb3ab325fb6602001ecf47d18',
    '14a0dc45952d9f414e66b386de09031bbd5d814d3e72d5221d1bbceaf3d7584d',
  ]
  const expectedBenchmarkUrls = [
    'https://www.twse.com.tw/rwd/zh/afterTrading/MI_INDEX?date=20260814&type=IND&response=json',
    'https://www.twse.com.tw/rwd/zh/afterTrading/MI_INDEX?date=20260821&type=IND&response=json',
  ]
  const expectedBenchmarkHashes = [
    '35e73cd64ef915b4e0935d647f5d0c464ca3dee063f9715eac92f0c179a053e7',
    'bf09d293f7ca88804cbed863fcc4136d0fa2059c67760ee33121a2373772d8c3',
  ]
  const expectedPrepostHash = '2ba3e8827552236c46d475cd2471e9c89d5854af72d56159543cc79358e88f96'
  const expectedTrace = [
    {
      dataset: 'TPEx dailyQuotes',
      role: '上櫃收盤價（2026-08-14(Fri)、2026-08-21(Fri)）',
      urls: expectedQuoteUrls,
      raw_sha256: expectedQuoteHashes,
    },
    {
      source_id: 'tpex_corporate_actions',
      dataset: 'TPEx tpex_exright_prepost',
      role: '公司行動查證（2026-08-17(Mon)→2026-08-21(Fri)，目標 1 列）',
      url: 'https://www.tpex.org.tw/openapi/v1/tpex_exright_prepost',
      raw_sha256: expectedPrepostHash,
      event_sources: ['tpex_corporate_actions'],
    },
    {
      dataset: 'TWSE MI_INDEX',
      role: '基準：發行量加權股價報酬指數 2026-08-14(Fri) 1000 → 2026-08-21(Fri) 1010 ＝ 1.000000%',
      urls: expectedBenchmarkUrls,
      raw_sha256: expectedBenchmarkHashes,
    },
  ]
  const expectedPrepostDoc = {
    meta: {
      candidate_source: 'ep46/published-calls.json 凍結 scored calls，由 ep48/definition-lock.json exact lock',
      requested_end: '2026-08-21',
      resolved_end: '2026-08-21',
      as_of_label: '計價窗 2026-08-14(Fri) 收 → 2026-08-21(Fri) 收；觀察窗 2026-08-17(Mon) → 2026-08-21(Fri)',
      contract_version: 'v3-typed-windows',
      row_composition: '3 列＝definition-lock 母體逐檔，無增刪',
      price_window: { start: '2026-08-14', end: '2026-08-21', session_dates: OBSERVATION_DATES },
      observation_window: { start: '2026-08-17', end: '2026-08-21', session_dates: OBSERVATION_DATES },
      trading_calendar: {
        contract_version: 'dual-market-session-calendar-v1',
        source_policy: 'TWSE MI_INDEX + TPEx dailyQuotes exact returned-date/nonempty-table intersection',
        fetch_policy: 'force_refresh',
        observations: [
          { date: '2026-08-14', status: 'COMPLETE', twse_source_sha256: 'f5553a7dcff1afd93f5a5a1a73c965018b718644f1acdd27adab76a6748ba442', tpex_source_sha256: '978296662242e6a34180cf93d5a28384193578ecb3ab325fb6602001ecf47d18' },
          { date: '2026-08-17', status: 'COMPLETE', twse_source_sha256: '27c840c458174841c50d01859c7236b4e939df8b57d26b67ec48ec402ba9353a', tpex_source_sha256: '945fdcb1f953f2b6fdaf04317e055ce227f2c351432c23e4a0aa9189f2d6a83f' },
          { date: '2026-08-18', status: 'COMPLETE', twse_source_sha256: 'cb66e7db4f96bc7dec4a8a7e59ba6b03bfe027d71c07bbc97b4ec80cbe20a360', tpex_source_sha256: 'b428f667bb0c4cb6fe150bba2a887c94cdf3b197f4d7c47f9cfd131834aba2fa' },
          { date: '2026-08-19', status: 'COMPLETE', twse_source_sha256: 'f71b8e5b031ea13ccc4eef424c8de65323a5bb0e89190414f5aa5a863afd3139', tpex_source_sha256: 'e428b553af6007508b0aa12b1dd9b2a3cd075794032177c97d60b6e611251b36' },
          { date: '2026-08-20', status: 'COMPLETE', twse_source_sha256: '92bfbd850c3968a571f3b045592e769621cb4524cc45374eda0f4edf84871fdd', tpex_source_sha256: '60e101e18acd99574d9e7213099bb76c343b3fb4aed5adbffdcd98183895a18c' },
          { date: '2026-08-21', status: 'COMPLETE', twse_source_sha256: 'ea9ec13f2a30bb465413a2b25c4b9ac9719938dc1cc9c2e1ccb05e8ab812616a', tpex_source_sha256: '14a0dc45952d9f414e66b386de09031bbd5d814d3e72d5221d1bbceaf3d7584d' },
        ],
        snapshot_sha256: '9f47dc6f01d872ce969fd976736546e411334ca2b0c415b59b559dfa756e6bcc',
      },
      _footer: '計價窗 2026-08-14(Fri)→2026-08-21(Fri) 收盤 · 觀察窗 2026-08-17(Mon)→2026-08-21(Fri) · 公司行動依 TWSE/TPEx 官方表逐事件還原 · 還原總報酬扣加權報酬指數',
      _source_policy: '上市收盤走 TWSE MI_INDEX、上櫃走 TPEx dailyQuotes。除權息走 TWSE TWT49U/TWT49UDetail 與 TPEx tpex_exright_prepost；另以 TWSE TWTAUU/TWTB8U、TPEx sprcHis 的 force-refresh 可綁定回應逐列檢查母體窗內事件，不主張官方發布延遲不存在。全程官方源，沒有把 raw 冒充 total return。',
      _benchmark_source: 'TWSE MI_INDEX（type=IND）表內「發行量加權股價報酬指數」：2026-08-14(Fri) 1000 → 2026-08-21(Fri) 1010 ＝ 1.000000%。',
      _status: 'EP48 開獎價格、雙窗與來源口徑由 producer 產生；verdict 仍由 verdicts.computed.json 機械產出。',
      benchmark: {
        name: '發行量加權股價報酬指數',
        start_date: '2026-08-14',
        start_value: 1000,
        end_date: '2026-08-21',
        end_value: 1010,
        return_pct: 1,
        source_urls: expectedBenchmarkUrls,
        raw_sha256: expectedBenchmarkHashes,
      },
      corporate_action_exclusion_checks: {
        twse_reduction_resume_rows: 0,
        twse_par_value_resume_rows: 0,
        tpex_target_suspension_rows: 0,
        sources: [
          { dataset: 'TWSE TWTAUU', url: 'https://www.twse.com.tw/exchangeReport/TWTAUU?startDate=20250821&endDate=20260821&response=json', raw_sha256: '70291b2c2209e7a43164cc2edc47c5d5a661e901a3ca325c1e8bd3c5874c9cc1' },
          { dataset: 'TWSE TWTB8U', url: 'https://www.twse.com.tw/exchangeReport/TWTB8U?startDate=20250821&endDate=20260821&response=json', raw_sha256: '22f9b5ea8e99a94b12530acc8162ad85d901a8be8be26d2ed2a43ae61b4ad9eb' },
          { dataset: 'TPEx sprcHis', url: 'https://www.tpex.org.tw/www/zh-tw/bulletin/sprcHis?date=2026&cate=&response=json', raw_sha256: 'bfa5c782ec80c693bafe0d6e4046b6980c22b09b2134e52899cd5e711bed53ef' },
        ],
      },
    },
    rows: [
      {
        id: '9999', name: '假股9999', market: '上櫃', close_start: 100, close_end: 110,
        raw_pct: 10, adj_pct: 12.5, published_return_pct: 12.5, return_basis: 'total_return_adjusted', return_status: 'ok',
        corporate_action_flag: true, corporate_action_types: ['cash_dividend'], adjustment_method: 'official_event_total_return',
        debug_raw_return_pct: 10, excess_pp_vs_taiex_total_return: 11.5, requested_end: '2026-08-21', resolved_end: '2026-08-21', trading_days_used: 5,
        price_window: { start: '2026-08-14', end: '2026-08-21' }, observation_window: { start: '2026-08-17', end: '2026-08-21' },
        source_trace: expectedTrace,
        corporate_actions: [{ code: '9999', date: '2026-08-18', cash_dividend: 2.5, stock_dividend_ratio: 0, subscription_ratio: 0, subscription_price: 0, source_evidence_id: 'tpex_corporate_actions' }],
        cash_dividend_per_share: 2.5, stock_dividend_ratio: 0, subscription_ratio: 0, subscription_cost_per_initial_share: 0, ending_shares_per_initial_share: 1,
      },
      {
        id: '9998', name: '假股9998', market: '上櫃', close_start: 101, close_end: 111,
        raw_pct: 9.90099, adj_pct: 20.891089, published_return_pct: 20.8911, return_basis: 'total_return_adjusted', return_status: 'ok',
        corporate_action_flag: true, corporate_action_types: ['stock_dividend'], adjustment_method: 'official_event_total_return',
        debug_raw_return_pct: 9.90099, excess_pp_vs_taiex_total_return: 19.8911, requested_end: '2026-08-21', resolved_end: '2026-08-21', trading_days_used: 5,
        price_window: { start: '2026-08-14', end: '2026-08-21' }, observation_window: { start: '2026-08-17', end: '2026-08-21' },
        source_trace: expectedTrace,
        corporate_actions: [{ code: '9998', date: '2026-08-19', cash_dividend: 0, stock_dividend_ratio: 0.1, subscription_ratio: 0, subscription_price: 0, source_evidence_id: 'tpex_corporate_actions' }],
        cash_dividend_per_share: 0, stock_dividend_ratio: 0.1, subscription_ratio: 0, subscription_cost_per_initial_share: 0, ending_shares_per_initial_share: 1.1,
      },
      {
        id: '9997', name: '假股9997', market: '上櫃', close_start: 102, close_end: 112,
        raw_pct: 9.803922, adj_pct: 16.206128, published_return_pct: 16.2061, return_basis: 'total_return_adjusted', return_status: 'ok',
        corporate_action_flag: true, corporate_action_types: ['subscription'], adjustment_method: 'official_event_total_return',
        debug_raw_return_pct: 9.803922, excess_pp_vs_taiex_total_return: 15.2061, requested_end: '2026-08-21', resolved_end: '2026-08-21', trading_days_used: 5,
        price_window: { start: '2026-08-14', end: '2026-08-21' }, observation_window: { start: '2026-08-17', end: '2026-08-21' },
        source_trace: expectedTrace,
        corporate_actions: [{ code: '9997', date: '2026-08-20', cash_dividend: 0, stock_dividend_ratio: 0, subscription_ratio: 0.1592744095, subscription_price: 71, source_evidence_id: 'tpex_corporate_actions' }],
        cash_dividend_per_share: 0, stock_dividend_ratio: 0, subscription_ratio: 0.15927441, subscription_cost_per_initial_share: 11.30848307, ending_shares_per_initial_share: 1.15927441,
      },
    ],
  }
  assert.deepEqual(prepostDoc, expectedPrepostDoc)
})

test('TPEx exDailyQ 契約檢查、零筆放行、非母體跳過、防混用與週五圖卡來源文字', async () => {
  const window = { start: '2026-08-14', end: '2026-08-21' }
  const run = (exBody, { now = new Date('2026-08-22T18:00:00+08:00'), codes = TPEX_TEST_CODES, skipped = [] } = {}) => collectCorporateActions({
    priceWindow: window,
    codes,
    now,
    skipped,
    fetcher: makeTpexThreeStockFetcher({ prepostEarliest: '1150815', exDailyQBody: exBody }),
  })
  await assert.rejects(() => run(makeTpexExDailyQBody([], { stat: 'error' })), /stat=error/)
  await assert.rejects(() => run(makeTpexExDailyQBody([], { date: '20260815~20260821' })), /date=20260815~20260821/)
  await assert.rejects(() => run(makeTpexExDailyQBody([makeTpexExDailyQRow()], { totalCount: 2 })), /totalCount=2/)
  await assert.rejects(() => run(makeTpexExDailyQBody([], { fields: TPEX_EXDAILYQ_FIELDS.filter((f) => f !== '原股東認購股數') })), /缺必要欄位：原股東認購股數/)
  let endAfterTodayCalled = false
  await assert.rejects(
    () => collectCorporateActions({
      priceWindow: window,
      codes: TPEX_TEST_CODES,
      now: new Date('2026-08-20T18:00:00+08:00'),
      fetcher: makeTpexThreeStockFetcher({ prepostEarliest: '1150815', exDailyQBody: makeTpexExDailyQBody([]), onRequest: (u) => { if (u.includes('exDailyQ')) endAfterTodayCalled = true } }),
    }),
    /晚於抓取當天/,
  )
  assert.equal(endAfterTodayCalled, false)
  await assert.rejects(() => run(makeTpexExDailyQBody([makeTpexExDailyQRow({ code: '9997', subShares: '1000', subPrice: '50', origShares: '0', perKSub: '10' })])), /原股東認購股數為 0/)

  const zero = await run(makeTpexExDailyQBody([]))
  assert.deepEqual(zero.actions, [])
  assert.equal(zero.sources[1].dataset, 'TPEx exDailyQ')

  const skipped = []
  const withBadNonTarget = await run(makeTpexExDailyQBody([
    makeTpexExDailyQRow({ code: '9999', cash: '2.5' }),
    makeTpexExDailyQRow({ code: '9990', date: 'bad' }),
  ]), { skipped })
  assert.equal(withBadNonTarget.actions.length, 1)
  assert.equal(skipped.length, 1)
  assert.equal(skipped[0].stock_id, '9990')
  await assert.rejects(() => run(makeTpexExDailyQBody([makeTpexExDailyQRow({ code: '9990', date: 'bad' })])), /全部 1 列/)
  await assert.rejects(() => run(makeTpexExDailyQBody([makeTpexExDailyQRow({ code: '9999', cash: 'bad' })])), /現金股利/)
  await assert.rejects(() => run(makeTpexExDailyQBody([makeTpexExDailyQRow({ code: '9990', date: '115/08/13' })])), /不在計價窗/)

  // 防混用：builder 與 validator 都拒收同一份掃描混用兩種上櫃除權息來源
  const mixedInputs = makeInputs()
  mixedInputs.corporateActionSources.push({
    source_id: 'tpex_corporate_actions_alt',
    dataset: 'TPEx exDailyQ',
    url: 'https://www.tpex.org.tw/www/zh-tw/bulletin/exDailyQ?startDate=2026%2F08%2F14&endDate=2026%2F08%2F21&response=json',
    raw_sha256: '7'.repeat(64),
  })
  assert.throws(() => buildRevealScanContract(mixedInputs), /不能混用/)

  const twoTpexInputs = makeInputs()
  twoTpexInputs.lock.scoring_population.codes = ['9999', '9998']
  twoTpexInputs.sourceCalls = [{ code: '9999', name: '假股甲', scored: true }, { code: '9998', name: '假股乙', scored: true }]
  twoTpexInputs.marketDays = Object.fromEntries(PRICE_DATES.map((date) => [date, {
    date, status: 'COMPLETE',
    twse: { url: `https://www.twse.com.tw/rwd/zh/afterTrading/MI_INDEX?date=${date.replaceAll('-', '')}&type=ALLBUT0999&response=json`, raw_sha256: SHA.twse, quotes: {} },
    tpex: { url: `https://www.tpex.org.tw/www/zh-tw/afterTrading/dailyQuotes?date=${encodeURIComponent(date.replaceAll('-', '/'))}&response=json`, raw_sha256: SHA.tpex, quotes: { '9999': { name: '假股甲', close: 100 }, '9998': { name: '假股乙', close: 100 } } },
  }]))
  twoTpexInputs.corporateActionSources[1] = {
    source_id: 'tpex_corporate_actions',
    dataset: 'TPEx exDailyQ',
    url: 'https://www.tpex.org.tw/www/zh-tw/bulletin/exDailyQ?startDate=2026%2F08%2F14&endDate=2026%2F08%2F21&response=json',
    raw_sha256: SHA.tpexActions,
  }
  const exDoc = buildRevealScanContract(twoTpexInputs)
  assert.equal(validateRevealScanContract(exDoc, twoTpexInputs.lock), true)
  const mixedRows = structuredClone(exDoc)
  mixedRows.rows[1].source_trace.find((s) => s.source_id === 'tpex_corporate_actions').dataset = 'TPEx tpex_exright_prepost'
  mixedRows.rows[1].source_trace.find((s) => s.source_id === 'tpex_corporate_actions').url = 'https://www.tpex.org.tw/openapi/v1/tpex_exright_prepost'
  assert.throws(() => validateRevealScanContract(mixedRows, twoTpexInputs.lock), /不能混用/)
  const badUrlDate = structuredClone(exDoc)
  for (const row of badUrlDate.rows) {
    row.source_trace.find((s) => s.source_id === 'tpex_corporate_actions').url = 'https://www.tpex.org.tw/www/zh-tw/bulletin/exDailyQ?startDate=2026%2F08%2F15&endDate=2026%2F08%2F21&response=json'
  }
  assert.throws(() => validateRevealScanContract(badUrlDate, twoTpexInputs.lock), /日期與 price_window 不一致/)
  const badPolicy = structuredClone(exDoc)
  badPolicy.meta._source_policy = badPolicy.meta._source_policy.replace('TPEx exDailyQ', 'TPEx tpex_exright_prepost')
  assert.throws(() => validateRevealScanContract(badPolicy, twoTpexInputs.lock), /_source_policy/)
  const oldTpexInputs = makeInputs()
  oldTpexInputs.lock.scoring_population.codes = ['9999']
  oldTpexInputs.sourceCalls = [{ code: '9999', name: '假股甲', scored: true }]
  oldTpexInputs.marketDays = Object.fromEntries(PRICE_DATES.map((date) => [date, {
    date, status: 'COMPLETE',
    twse: { url: `https://www.twse.com.tw/rwd/zh/afterTrading/MI_INDEX?date=${date.replaceAll('-', '')}&type=ALLBUT0999&response=json`, raw_sha256: SHA.twse, quotes: {} },
    tpex: { url: `https://www.tpex.org.tw/www/zh-tw/afterTrading/dailyQuotes?date=${encodeURIComponent(date.replaceAll('-', '/'))}&response=json`, raw_sha256: SHA.tpex, quotes: { '9999': { name: '假股甲', close: 100 } } },
  }]))
  const oldPolicyDoc = buildRevealScanContract(oldTpexInputs)
  oldPolicyDoc.meta._source_policy = oldPolicyDoc.meta._source_policy.replace('TPEx tpex_exright_prepost', 'TPEx exDailyQ')
  assert.throws(() => validateRevealScanContract(oldPolicyDoc, oldTpexInputs.lock), /meta\._source_policy 與 ep46 frozen policy 不一致/)

  // 週五圖卡來源文字：不含 undefined、definition-lock.json、verdicts.computed.json；其他路維持原字
  const fridayLock = {
    episode: 'EP48',
    scoring_population: { codes: ['9999'] },
    evaluation_window: { start: '2026-08-17', end: '2026-08-21' },
    price_window: { start_rule: 'previous_trading_session(evaluation_window.start)', start_expected: '2026-08-14', end: '2026-08-21' },
  }
  const fridayDoc = await collectLockedScan({
    episodeArg: 'ep48',
    lock: fridayLock,
    sourceCalls: [{ code: '9999', name: '假股9999', market: 'TPEx' }],
    mainline: true,
    now: new Date('2026-08-22T18:00:00+08:00'),
    fetcher: makeTpexThreeStockFetcher({ prepostEarliest: '1150815', exDailyQBody: makeTpexExDailyQBody([]) }),
  })
  assert.match(fridayDoc.meta.candidate_source, /發出去的週五圖卡名單/)
  assert.doesNotMatch(fridayDoc.meta.candidate_source, /undefined|definition-lock\.json/)
  assert.doesNotMatch(fridayDoc.meta._status, /verdicts\.computed\.json/)
  assert.match(fridayDoc.meta._status, /週五圖卡/)

  const mainlineInputs = makeInputs()
  mainlineInputs.mainline = true
  mainlineInputs.lock.mainline_issuance_ref = { path: 'ep46/research-mainline-shadow-issuance.json', sha256: '3'.repeat(64) }
  const mainlineDoc = buildRevealScanContract(mainlineInputs)
  assert.equal(mainlineDoc.meta.candidate_source, 'ep46/research-mainline-shadow-issuance.json 研究主線，由 ep48/research-mainline/definition-lock.json 釘住')
  assert.equal(mainlineDoc.meta._status, 'EP48 開獎價格、雙窗與來源口徑由 producer 產生；verdict 仍由 verdicts.computed.json 機械產出。')
})

test('TPEx exDailyQ 核對滾動快照已知母體事件（M1）：當天零筆與只有別檔皆停，補齊後通過', async () => {
  const window = { start: '2026-08-14', end: '2026-08-21' }
  const prepost = [
    { SecuritiesCompanyCode: '9990', ExRrightsExDividendDate: '1150815', CashDividend: '0', StockDividendRatio: '0', SubscriptionRatioToNewSharesIssued: '0', SubscriptionPricePerShare: '0' },
    { SecuritiesCompanyCode: '9999', ExRrightsExDividendDate: '1150821', CashDividend: '2.5', StockDividendRatio: '0', SubscriptionRatioToNewSharesIssued: '0', SubscriptionPricePerShare: '0' },
  ]
  const run = (exRows) => collectCorporateActions({
    priceWindow: window,
    codes: ['9999'],
    now: new Date('2026-08-21T14:45:00+08:00'),
    fetcher: async (url) => ({
      json: url.includes('TWT49U')
        ? { stat: '很抱歉，沒有符合條件的資料!', strDate: '20260814', endDate: '20260821', data: [] }
        : url.includes('tpex_exright_prepost')
          ? prepost
          : makeTpexExDailyQBody(exRows),
      raw_sha256: '6'.repeat(64),
    }),
  })
  await assert.rejects(() => run([]), /9999.*2026-08-21.*可能尚未公布/)
  await assert.rejects(
    () => run([makeTpexExDailyQRow({ date: '115/08/21', code: '9990', cash: '1.0' })]),
    /9999.*2026-08-21.*可能尚未公布/,
  )
  const ok = await run([makeTpexExDailyQRow({ date: '115/08/21', code: '9999', cash: '2.5' })])
  assert.equal(ok.actions.length, 1)
  assert.equal(ok.actions[0].code, '9999')
  assert.equal(ok.actions[0].date, '2026-08-21')
  assert.equal(ok.actions[0].cash_dividend, 2.5)
})

function makeSprcHisExclusionFetcher({ podcastDir = null, byYear = {}, onRequest = null } = {}) {
  const wrap = (obj) => {
    const bytes = JSON.stringify(canonicalJsonForPin(obj))
    const hash = crypto.createHash('sha256').update(bytes).digest('hex')
    if (podcastDir) {
      const dest = path.join(podcastDir, 'data', 'raw', `${hash}.json`)
      if (!fs.existsSync(dest)) { fs.mkdirSync(path.dirname(dest), { recursive: true }); fs.writeFileSync(dest, bytes) }
    }
    return { json: obj, raw_sha256: hash }
  }
  return async (url, cacheKey) => {
    onRequest?.(url, cacheKey)
    const u = new URL(url)
    if (u.pathname === '/openapi/v1/tpex_spendi_history') {
      throw new Error('不應呼叫舊來源 tpex_spendi_history（即使舊來源會回空白佔位列）')
    }
    if (u.pathname === '/exchangeReport/TWTAUU') {
      return wrap({ stat: 'OK', title: '減資恢復買賣參考價格', strDate: u.searchParams.get('startDate'), endDate: u.searchParams.get('endDate'), fields: ['恢復買賣日期', '股票代號'], data: [] })
    }
    if (u.pathname === '/exchangeReport/TWTB8U') {
      return wrap({ stat: 'OK', title: '變更股票面額恢復買賣參考價格', params: { action: 'TWTB8U', startDate: u.searchParams.get('startDate'), endDate: u.searchParams.get('endDate'), response: 'json' }, fields: ['恢復買賣日期', '股票代號'], data: [] })
    }
    if (u.pathname === '/www/zh-tw/bulletin/sprcHis') {
      const year = u.searchParams.get('date')
      return wrap(byYear[year] ?? makeTpexSprcHisBody(year, []))
    }
    throw new Error(`Unexpected URL: ${url}`)
  }
}

test('TPEx sprcHis：2026 窗內只問一次 2026 且不碰舊來源 tpex_spendi_history', async () => {
  assert.deepEqual(tpexSuspensionYears({ start: '2026-08-14', end: '2026-08-21' }), ['2026'])
  assert.equal(
    tpexSprcHisUrl('2026'),
    'https://www.tpex.org.tw/www/zh-tw/bulletin/sprcHis?date=2026&cate=&response=json',
  )
  const requested = []
  const result = await collectExclusionChecks({
    priceWindow: { start: '2026-08-14', end: '2026-08-21' },
    codes: ['9999'],
    fetcher: makeSprcHisExclusionFetcher({
      byYear: {
        '2026': makeTpexSprcHisBody('2026', [
          [1, '上櫃股票', '9990', '假股乙', '115/06/18', '8:00', '-', '-'],
        ]),
      },
      onRequest: (url) => requested.push(url),
    }),
  })
  const sprcUrls = requested.filter((url) => url.includes('sprcHis'))
  assert.deepEqual(sprcUrls, [
    'https://www.tpex.org.tw/www/zh-tw/bulletin/sprcHis?date=2026&cate=&response=json',
  ])
  assert.equal(requested.some((url) => url.includes('tpex_spendi_history')), false)
  assert.equal(result.tpex_target_suspension_rows, 0)
  const tpexSources = result.sources.filter((s) => s.dataset === 'TPEx sprcHis')
  assert.equal(tpexSources.length, 1)
  assert.equal(tpexSources[0].url, sprcUrls[0])
})

test('TPEx sprcHis：跨年窗 2026-12-31→2027-01-08 問兩次，擋 2026 恢復日，2027 空表放行並可離線重驗', async (t) => {
  const crossWindow = { start: '2026-12-31', end: '2027-01-08' }
  assert.deepEqual(tpexSuspensionYears(crossWindow), ['2026', '2027'])

  // 2026 那份裡目標股 9999 恢復日在 12/31 之後 → 必須擋下
  const blockedUrls = []
  await assert.rejects(
    () => collectExclusionChecks({
      priceWindow: crossWindow,
      codes: ['9999'],
      fetcher: makeSprcHisExclusionFetcher({
        byYear: {
          '2026': makeTpexSprcHisBody('2026', [
            [1, '上櫃股票', '9999', '假股甲', '-', '-', '116/01/05', '8:00'],
          ]),
          '2027': makeTpexSprcHisBody('2027', []),
        },
        onRequest: (url) => blockedUrls.push(url),
      }),
    }),
    /TPEx suspension=1/,
  )
  assert.deepEqual(blockedUrls.filter((url) => url.includes('sprcHis')), [
    'https://www.tpex.org.tw/www/zh-tw/bulletin/sprcHis?date=2026&cate=&response=json',
    'https://www.tpex.org.tw/www/zh-tw/bulletin/sprcHis?date=2027&cate=&response=json',
  ])

  // 2026 只有非目標股、2027 空表 → 正常過，且離線重驗（checkStoredRevealScan）通過
  const podcastDir = fs.mkdtempSync(path.join(os.tmpdir(), 'reveal-sprchis-cross-'))
  t.after(() => fs.rmSync(podcastDir, { recursive: true, force: true }))
  const pin = (body, file) => {
    const bytes = JSON.stringify(canonicalJsonForPin(body))
    const hash = crypto.createHash('sha256').update(bytes).digest('hex')
    const dest = path.join(podcastDir, file ?? `data/raw/${hash}.json`)
    fs.mkdirSync(path.dirname(dest), { recursive: true })
    fs.writeFileSync(dest, bytes)
    return hash
  }
  const obsDates = ['2027-01-04', '2027-01-05', '2027-01-06', '2027-01-07', '2027-01-08']
  const allDates = ['2026-12-31', ...obsDates]
  const lock = {
    episode: 'EP86',
    scoring_population: {
      codes: ['9999'],
      source_episode: 'EP84',
      source_published_snapshot: {
        path: 'ep84/published-calls.json',
        sha256: '',
      },
    },
    evaluation_window: { start: '2027-01-04', end: '2027-01-08' },
    price_window: {
      start_rule: 'previous_trading_session(evaluation_window.start)',
      start_expected: '2026-12-31',
      end: '2027-01-08',
    },
  }
  const sourceCalls = [{ code: '9999', name: '假股甲', scored: true }]
  lock.scoring_population.source_published_snapshot.sha256 = pin({ calls: sourceCalls }, 'ep84/published-calls.json')

  const requested = []
  const fetcher = async (url, cacheKey) => {
    requested.push(url)
    const u = new URL(url)
    if (u.pathname === '/openapi/v1/tpex_spendi_history') {
      throw new Error('不應呼叫舊來源 tpex_spendi_history')
    }
    if (u.pathname === '/rwd/zh/afterTrading/MI_INDEX' && u.searchParams.get('type') === 'ALLBUT0999') {
      const d = u.searchParams.get('date')
      const body = d === '20270101'
        ? { stat: '很抱歉，沒有符合條件的資料!', date: d, tables: [] }
        : { stat: 'OK', date: d, tables: [{ title: '每日收盤行情', fields: ['證券代號', '證券名稱', '收盤價'], data: [['9998', '假股乙', '100']] }] }
      return { json: body, raw_sha256: pin(body) }
    }
    if (u.pathname === '/www/zh-tw/afterTrading/dailyQuotes') {
      const iso = decodeURIComponent(u.searchParams.get('date')).replaceAll('/', '-')
      const d = iso.replaceAll('-', '')
      const body = { stat: 'ok', date: d, tables: [{ title: '上櫃股票行情', fields: ['代號', '名稱', '收盤'], data: iso === '2027-01-01' ? [] : [['9999', '假股甲', iso === '2027-01-08' ? '105' : '100']] }] }
      return { json: body, raw_sha256: pin(body) }
    }
    if (u.pathname === '/rwd/zh/afterTrading/MI_INDEX' && u.searchParams.get('type') === 'IND') {
      const d = u.searchParams.get('date')
      const body = { stat: 'OK', date: d, tables: [{ title: '報酬指數(臺灣證券交易所)', fields: ['報酬指數', '收盤指數'], data: [['發行量加權股價報酬指數', d === '20270108' ? '1010' : '1000']] }] }
      return { json: body, raw_sha256: pin(body) }
    }
    if (u.pathname === '/rwd/zh/exRight/TWT49U') {
      const body = { stat: '很抱歉，沒有符合條件的資料!', strDate: u.searchParams.get('startDate'), endDate: u.searchParams.get('endDate'), data: [] }
      return { json: body, raw_sha256: pin(body) }
    }
    if (u.pathname === '/openapi/v1/tpex_exright_prepost') {
      const body = [{ SecuritiesCompanyCode: '9990', ExRrightsExDividendDate: '1151230', CashDividend: '0', StockDividendRatio: '0', SubscriptionRatioToNewSharesIssued: '0', SubscriptionPricePerShare: '0' }]
      return { json: body, raw_sha256: pin(body) }
    }
    return makeSprcHisExclusionFetcher({
      podcastDir,
      byYear: {
        '2026': makeTpexSprcHisBody('2026', [
          [1, '上櫃股票', '9990', '假股乙', '115/12/31', '8:00', '-', '-'],
        ]),
        '2027': makeTpexSprcHisBody('2027', []),
      },
    })(url, cacheKey)
  }

  const doc = await collectLockedScan({
    episodeArg: 'ep86',
    lock,
    sourceCalls,
    podcastDir,
    now: new Date('2027-01-09T10:00:00+08:00'),
    fetcher,
  })
  assert.deepEqual(requested.filter((url) => url.includes('sprcHis')), [
    'https://www.tpex.org.tw/www/zh-tw/bulletin/sprcHis?date=2026&cate=&response=json',
    'https://www.tpex.org.tw/www/zh-tw/bulletin/sprcHis?date=2027&cate=&response=json',
  ])
  assert.equal(requested.some((url) => url.includes('tpex_spendi_history')), false)
  assert.match(doc.meta._source_policy, /TPEx sprcHis/)
  assert.doesNotMatch(doc.meta._source_policy, /tpex_spendi_history/)
  assert.deepEqual(
    doc.meta.corporate_action_exclusion_checks.sources
      .filter((s) => s.dataset === 'TPEx sprcHis')
      .map((s) => s.url),
    [
      'https://www.tpex.org.tw/www/zh-tw/bulletin/sprcHis?date=2026&cate=&response=json',
      'https://www.tpex.org.tw/www/zh-tw/bulletin/sprcHis?date=2027&cate=&response=json',
    ],
  )
  assert.deepEqual(doc.meta.price_window.session_dates, obsDates)
  assert.equal(allDates.length, 6)

  fs.mkdirSync(path.join(podcastDir, 'ep86'), { recursive: true })
  fs.writeFileSync(path.join(podcastDir, 'ep86/definition-lock.json'), JSON.stringify(lock))
  fs.writeFileSync(path.join(podcastDir, 'ep86/reveal-scan-contract.json'), JSON.stringify(doc))
  const checked = checkStoredRevealScan({ episodeArg: 'ep86', podcastDir })
  assert.equal(checked.rows.length, 1)

  // 少一年（缺 2027 或缺 2026）都要擋
  const missing2027 = structuredClone(doc)
  missing2027.meta.corporate_action_exclusion_checks.sources =
    missing2027.meta.corporate_action_exclusion_checks.sources.filter((s) => !s.url.includes('date=2027'))
  assert.throws(() => validateRevealScanContract(missing2027, lock), /年份/)

  const missing2026 = structuredClone(doc)
  missing2026.meta.corporate_action_exclusion_checks.sources =
    missing2026.meta.corporate_action_exclusion_checks.sources.filter((s) => !s.url.includes('date=2026'))
  assert.throws(() => validateRevealScanContract(missing2026, lock), /年份/)

  // 新舊混用要擋
  const mixed = structuredClone(doc)
  mixed.meta.corporate_action_exclusion_checks.sources.push({
    dataset: 'TPEx tpex_spendi_history',
    url: 'https://www.tpex.org.tw/openapi/v1/tpex_spendi_history',
    raw_sha256: '1'.repeat(64),
  })
  assert.throws(() => validateRevealScanContract(mixed, lock), /不能混用/)

  // 新 sources 配舊 _source_policy 要擋
  const wrongPolicy = structuredClone(doc)
  wrongPolicy.meta._source_policy = wrongPolicy.meta._source_policy.replace('TPEx sprcHis', 'TPEx tpex_spendi_history')
  assert.throws(() => validateRevealScanContract(wrongPolicy, lock), /_source_policy/)
})

test('TPEx sprcHis：2027 回錯年份、stat 非 ok、欄位缺漏/改序、totalCount 不合都停且訊息含 2027', () => {
  const window = { start: '2026-12-31', end: '2027-01-08' }
  const cases = [
    { name: '外層 date 錯', body: makeTpexSprcHisBody('2027', [], { outerDate: '2026' }), pattern: /2027.*date=2026/ },
    { name: '表內 date 錯', body: makeTpexSprcHisBody('2027', [], { tableDate: '2026' }), pattern: /2027.*date=2026/ },
    { name: 'stat 非 ok', body: makeTpexSprcHisBody('2027', [], { stat: 'error' }), pattern: /2027.*stat=error/ },
    { name: '少一欄', body: makeTpexSprcHisBody('2027', [], { fields: TPEX_SPRCHIS_FIELDS.slice(0, 7) }), pattern: /2027.*fields/ },
    { name: '欄位換序', body: makeTpexSprcHisBody('2027', [], { fields: [TPEX_SPRCHIS_FIELDS[1], TPEX_SPRCHIS_FIELDS[0], ...TPEX_SPRCHIS_FIELDS.slice(2)] }), pattern: /2027.*fields/ },
    { name: 'totalCount 不合', body: makeTpexSprcHisBody('2027', [], { totalCount: 1 }), pattern: /2027.*totalCount=1/ },
  ]
  for (const { name, body, pattern } of cases) {
    assert.throws(() => tpexSprcHisRows(body, '2027', ['9999'], window), pattern, name)
  }
  assert.deepEqual(tpexSprcHisRows(makeTpexSprcHisBody('2027', []), '2027', ['9999'], window), [])
})

test('TPEx sprcHis：共用逐列判讀（- 視同空白、雙空照停、本集壞日照停、非本集壞恢復日跳過）', () => {
  const window = { start: '2026-06-15', end: '2026-06-22' }
  // 暫停與恢復分兩列、另一格為 '-'
  assert.deepEqual(
    tpexSprcHisRows(makeTpexSprcHisBody('2026', [
      [1, '上櫃股票', '9999', '假股甲', '115/06/18', '8:00', '-', '-'],
      [2, '上櫃股票', '9999', '假股甲', '-', '-', '115/06/19', '8:00'],
    ]), '2026', ['9999'], window).length,
    2,
  )
  // 兩格皆 '-' → 停
  assert.throws(
    () => tpexSprcHisRows(makeTpexSprcHisBody('2026', [
      [1, '上櫃股票', '9999', '假股甲', '-', '-', '-', '-'],
    ]), '2026', ['9999'], window),
    /停／復牌日全空/,
  )
  // 本集標的壞日期（'未定' / '--'）照停
  for (const bad of ['未定', '--']) {
    assert.throws(
      () => tpexSprcHisRows(makeTpexSprcHisBody('2026', [
        [1, '上櫃股票', '9999', '假股甲', '115/01/02', '8:00', bad, '8:00'],
      ]), '2026', ['9999'], window, { skipped: [] }),
      /復牌日無法解析/,
    )
  }
  // 非本集恢復日壞掉 → 跳過並記 source='TPEx sprcHis'
  const skipped = []
  assert.deepEqual(
    tpexSprcHisRows(makeTpexSprcHisBody('2026', [
      [1, '上櫃股票', '9999', '假股甲', '115/01/02', '8:00', '-', '-'],
      [2, '上櫃股票', '9990', '假股乙', '115/01/02', '8:00', '未定', '8:00'],
    ]), '2026', ['9999'], window, { skipped }),
    [],
  )
  assert.deepEqual(skipped, [{ source: 'TPEx sprcHis', stock_id: '9990', reason: 'INVALID_TPEX_RESUMPTION_DATE' }])
  // 整表全壞仍停
  assert.throws(
    () => tpexSprcHisRows(makeTpexSprcHisBody('2026', [
      [1, '上櫃股票', '9990', '假股乙', '115/01/02', '8:00', '未定', '8:00'],
    ]), '2026', ['9999'], window, { skipped: [] }),
    /全部 1 列復牌日都無法解析/,
  )
  // 非本集停牌日壞掉照停
  assert.throws(
    () => tpexSprcHisRows(makeTpexSprcHisBody('2026', [
      [1, '上櫃股票', '9999', '假股甲', '115/01/02', '8:00', '-', '-'],
      [2, '上櫃股票', '9990', '假股乙', '--', '8:00', '115/06/18', '8:00'],
    ]), '2026', ['9999'], window, { skipped: [] }),
    /停牌日無法解析/,
  )
})

test('TPEx 舊檔相容：一筆 tpex_spendi_history 配舊 _source_policy 離線重驗照過，新舊 policy 錯配擋下', (t) => {
  const { inputs, doc } = buildValid()
  assert.equal(validateRevealScanContract(doc, inputs.lock), true)
  const wrongPolicy = structuredClone(doc)
  wrongPolicy.meta._source_policy = wrongPolicy.meta._source_policy.replace('TPEx tpex_spendi_history', 'TPEx sprcHis')
  assert.throws(() => validateRevealScanContract(wrongPolicy, inputs.lock), /_source_policy/)

  // 完整離線 checkStoredRevealScan 重播（沿用 replayEmptyTwseActions 的舊 tpex_spendi_history 檔）
  replayEmptyTwseActions(t, { stat: '很抱歉，沒有符合條件的資料!' })
})

test('parseTpexExDailyQActions：預設遇目標股壞列整段停；rowIssues 模式只排除壞股、保留正常股，且回應級錯誤仍停', () => {
  const fields = ['除權息日期', '代號', '現金股利', '每仟股無償配股', '現金增資股數', '現金增資認購價', '原股東認購股數', '按持股比例仟股認購']
  const body = {
    stat: 'ok',
    date: '20260801~20260831',
    tables: [{
      fields,
      totalCount: 2,
      data: [
        ['115/08/05', '9999', '0', '0', '1000', '0', '2000', '200'],
        ['115/08/06', '9998', '2.5', '0', '0', '0', '0', '0'],
      ],
    }],
  }
  const win = { start: '2026-08-01', end: '2026-08-31' }
  // 預設行為不變：目標股缺認購價直接丟錯
  assert.throws(
    () => parseTpexExDailyQActions(body, win, null, 'TPEx exDailyQ', { skipped: [], stats: { rows: 0 }, includeStart: true }),
    /subscription_price/u,
  )
  // 明確開啟 rowIssues：只排除 9999 並寫明欄位，9998 正常回傳
  const rowIssues = []
  const stats = { rows: 0 }
  const actions = parseTpexExDailyQActions(body, win, null, 'TPEx exDailyQ', {
    skipped: [],
    stats,
    includeStart: true,
    rowIssues,
  })
  assert.equal(stats.rows, 2)
  assert.equal(actions.length, 1)
  assert.equal(actions[0].code, '9998')
  assert.equal(actions[0].cash_dividend, 2.5)
  assert.equal(rowIssues.length, 1)
  assert.equal(rowIssues[0].stock_id, '9999')
  assert.equal(rowIssues[0].date, '2026-08-05')
  assert.equal(rowIssues[0].field, '現金增資認購價')
  assert.equal(rowIssues[0].source, 'TPEx exDailyQ')
  // 壞格式數字也會帶欄名進入 rowIssues
  const badNumBody = {
    ...body,
    tables: [{
      fields,
      totalCount: 2,
      data: [
        ['115/08/07', '9997', '--', '0', '0', '0', '0', '0'],
        ['115/08/06', '9998', '2.5', '0', '0', '0', '0', '0'],
      ],
    }],
  }
  const badNumIssues = []
  const badNumActions = parseTpexExDailyQActions(badNumBody, win, null, 'TPEx exDailyQ', {
    skipped: [], stats: { rows: 0 }, includeStart: true, rowIssues: badNumIssues,
  })
  assert.equal(badNumActions.length, 1)
  assert.equal(badNumIssues.length, 1)
  assert.equal(badNumIssues[0].stock_id, '9997')
  assert.equal(badNumIssues[0].field, '現金股利')
  // 回應級錯誤即使開啟 rowIssues 仍須拋錯
  assert.throws(
    () => parseTpexExDailyQActions({ ...body, stat: 'error' }, win, null, 'TPEx exDailyQ', { rowIssues: [] }),
    /stat=error/u,
  )
  assert.throws(
    () => parseTpexExDailyQActions({ ...body, tables: [{ ...body.tables[0], totalCount: 9 }] }, win, null, 'TPEx exDailyQ', { rowIssues: [] }),
    /totalCount/u,
  )
  // 全部目標列都壞掉仍須保留 rowIssues 並回傳空陣列（不拋錯，交上層記錄）
  const allBadBody = {
    ...body,
    tables: [{ fields, totalCount: 1, data: [['115/08/05', '9999', '0', '0', '1000', '0', '2000', '200']] }],
  }
  const allBadIssues = []
  assert.deepEqual(
    parseTpexExDailyQActions(allBadBody, win, null, 'TPEx exDailyQ', { includeStart: true, rowIssues: allBadIssues }),
    [],
  )
  assert.equal(allBadIssues.length, 1)

  // 缺後面幾欄的列：認得出四碼代號進 rowIssues、不拖垮同月正常列；認不出代號仍整段失敗
  const shortRowIssues = []
  const shortRowActions = parseTpexExDailyQActions({
    ...body,
    tables: [{
      fields,
      totalCount: 2,
      data: [
        ['115/08/05', '9997', '1.5'],
        ['115/08/06', '9998', '2.5', '0', '0', '0', '0', '0'],
      ],
    }],
  }, win, null, 'TPEx exDailyQ', { includeStart: true, rowIssues: shortRowIssues })
  assert.equal(shortRowActions.length, 1)
  assert.equal(shortRowActions[0].code, '9998')
  assert.equal(shortRowIssues.length, 1)
  assert.equal(shortRowIssues[0].stock_id, '9997')
  assert.equal(shortRowIssues[0].date, '2026-08-05')
  assert.equal(shortRowIssues[0].field, '欄數')
  assert.throws(
    () => parseTpexExDailyQActions({
      ...body,
      tables: [{ fields, totalCount: 1, data: [['115/08/05', 'BAD', '1.5']] }],
    }, win, null, 'TPEx exDailyQ', { includeStart: true, rowIssues: [] }),
    /代號不合法/u,
  )
  // 沒開 rowIssues 時，即使是非目標股的短列也照舊整段停（與正式版行為一致）
  assert.throws(
    () => parseTpexExDailyQActions({
      ...body,
      tables: [{ fields, totalCount: 1, data: [['115/08/05', '00999B', '1.5']] }],
    }, win, null, 'TPEx exDailyQ', { skipped: [], includeStart: true }),
    /欄數必須 exact 等於 fields/u,
  )
  // R4 小 1：短列若日期讀得出來且不在查詢月範圍內，直接丟掉、不排除該股
  const outOfRangeShortIssues = []
  parseTpexExDailyQActions({
    ...body,
    date: '20270101~20270131',
    tables: [{ fields, totalCount: 1, data: [['115/12/31', '9999', '1.5']] }],
  }, { start: '2027-01-01', end: '2027-01-31' }, null, 'TPEx exDailyQ', { includeStart: true, rowIssues: outOfRangeShortIssues })
  assert.deepEqual(outOfRangeShortIssues, [])
  // R4 小 2：整筆數值全為 0 時，欄位寫「整筆全為 0」
  const allZeroIssues = []
  parseTpexExDailyQActions({
    ...body,
    tables: [{ fields, totalCount: 1, data: [['115/08/05', '9999', '0', '0', '0', '0', '0', '0']] }],
  }, win, null, 'TPEx exDailyQ', { includeStart: true, rowIssues: allZeroIssues })
  assert.equal(allZeroIssues.length, 1)
  assert.equal(allZeroIssues[0].field, '整筆全為 0')
  // R5 B1：官方壞逗號 "1,2" 預設拋錯、rowIssues 模式排除；合法千分位 "1,234.5" 正常讀入
  const badCommaBody = {
    ...body,
    tables: [{
      fields,
      totalCount: 2,
      data: [
        ['115/08/05', '9999', '1,2', '0', '0', '0', '0', '0'],
        ['115/08/06', '9998', '1,234.5', '0', '0', '0', '0', '0'],
      ],
    }],
  }
  assert.throws(() => parseTpexExDailyQActions(badCommaBody, win, null, 'TPEx exDailyQ', { includeStart: true }), /數值無法解析/u)
  const commaIssues = []
  const commaActions = parseTpexExDailyQActions(badCommaBody, win, null, 'TPEx exDailyQ', { includeStart: true, rowIssues: commaIssues })
  assert.equal(commaActions.length, 1)
  assert.equal(commaActions[0].code, '9998')
  assert.equal(commaActions[0].cash_dividend, 1234.5)
  assert.equal(commaIssues.length, 1)
  assert.equal(commaIssues[0].stock_id, '9999')
  assert.equal(commaIssues[0].field, '現金股利')
})
