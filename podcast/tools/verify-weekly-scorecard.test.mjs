#!/usr/bin/env node
// verify-weekly-scorecard.mjs 的 `--data-only`：資料檢查全留、只拿掉 HTML／出圖檢查。
//
// fixture 用 `--artifact-dir` 指到 temp dir，`--episode` 仍要指一個真的存在的集目錄
// （`episodeContext` 有 mustExist）。釘住的 universe 版本刻意用假值，讓 live drift 恆為
// 「已變動」——drift 只是資訊，但這樣測試就不受 tracking-universe.md 之後換股影響。

import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import test, { after } from 'node:test'
import { scorecardVerifierFixture } from './testlib/workspace-fixture.mjs'

import { archiveOfficialDocument } from './lib/official-capital-events.mjs'

const consumer = scorecardVerifierFixture(after)
const verifier = consumer.verifier
const podcastDir = consumer.podcast
const EPISODE = 'ep49'
const EPISODE_LABEL = 'EP49'

// 星期標籤全部寫死，不從被測程式的 dateLabel() 反推——expected 從 actual 的來源取，
// 兩邊一起錯的時候測試會照樣全綠。
const WEEK_START = '2026-09-02'
const FULL_END = '2026-09-09'
const PARTIAL_END = '2026-09-07'
const LABEL = {
  '2026-09-02': '2026-09-02（星期三）',
  '2026-09-07': '2026-09-07（星期一）',
  '2026-09-09': '2026-09-09（星期三）',
}

// 官方原件 fixture。**手寫官方那一列**，不從 payload 反推——
// 反推等於讓 verifier 的「獨立地面」跟被驗資料同源，任何漏件／改值都比不出來。
// 9999 那一列是填充：整個市場的除權息表不可能一筆都沒有，parse 出 0 筆本身就該紅。
const FILLER_OFFICIAL_ROW = ['115年08月05日', '9999', '填充', '200.00', '190.00', '10.000000', '息']
const TWSE_OFFICIAL_FIELDS = [
  '資料日期', '股票代號', '股票名稱', '除權息前收盤價', '除權息參考價', '權值+息值', '權/息',
]
const TPEX_OFFICIAL_FIELDS = [
  '除權息日期', '代號', '名稱', '除權息前收盤價', '除權息參考價', '權值', '息值', '權值+息值',
  '權/息', '現金股利', '每仟股無償配股', '現金增資股數',
]

function officialDocuments({ twseRows = [], policies = [], profiles = [] } = {}) {
  const archive = (id, payload) => archiveOfficialDocument({
    id,
    url: `fixture://${id}`,
    body: JSON.stringify(payload),
    fetchedAt: '2026-09-09 18:00:00',
  })
  return [
    archive('twse_twt49u', { fields: TWSE_OFFICIAL_FIELDS, data: [FILLER_OFFICIAL_ROW, ...twseRows] }),
    archive('tpex_exdailyq', { tables: [{ fields: TPEX_OFFICIAL_FIELDS, data: [] }] }),
    archive('twse_t187ap45_L', policies),
    archive('twse_t187ap03_L', profiles.length ? profiles : [
      { '出表日期': '1150908', '公司代號': '2330', '普通股每股面額': '新台幣                 10.0000元' },
    ]),
  ]
}

/** 官方那一列 → 掃描摘要應該長的樣子。producer 該產什麼，這裡就產什麼。 */
function scanEventsFor(twseRows, universeCodes, scannedFrom, end) {
  return twseRows
    .filter((row) => universeCodes.includes(row[1]))
    .map((row) => {
      const [, month, day] = row[0].match(/^(\d{3})年(\d{2})月(\d{2})日$/).slice(0)
      return {
        code: row[1],
        event_date: `${Number(row[0].slice(0, 3)) + 1911}-${month}-${day}`,
        kind: row[6],
        dataset: 'TWSE TWT49U 除權除息計算結果表官方抽核',
      }
    })
    .filter((event) => event.event_date > scannedFrom && event.event_date <= end)
}

function scorecardData({
  end = FULL_END,
  mutate = (payload) => payload,
  twseRows = [],
  policies = [],
  profiles = [],
} = {}) {
  const row = (code, name) => ({
    code,
    name,
    status: 'hold',
    status_label: '續抱',
    discipline_marker: '追蹤',
    start_date: '2026-08-01',
    official_crosscheck: { status: 'match' },
    cumulative: {
      close_start: 100,
      close_end: 110,
      cash_dividend_per_share: 0,
      stock_dividend_ratio: 0,
      published_return_pct: 10,
      debug_raw_return_pct: 10,
      display_return_pct: 10,
      events: [],
    },
    weekly: {
      close_start: 105,
      close_end: 107.1,
      cash_dividend_per_share: 0,
      stock_dividend_ratio: 0,
      published_return_pct: 2,
      debug_raw_return_pct: 2,
      display_return_pct: 2,
      events: [],
    },
  })
  return mutate({
    // schema_version 決定 verify 要驗到哪一層；不宣告版本會被 fail closed，
    // 所以 fixture 不能省略它（省略＝在測一個 producer 不會產出的形狀）。
    schema_version: 2,
    official_source_documents: officialDocuments({ twseRows, policies, profiles }),
    official_capital_event_scan: {
      twse_url: 'fixture://twse_twt49u',
      tpex_url: 'fixture://tpex_exdailyq',
      scanned_from: '2026-08-01',
      scanned_to: end,
      official_row_count: 1 + twseRows.length,
      universe_events: scanEventsFor(twseRows, ['2330', '2454'], '2026-08-01', end),
    },
    episode: EPISODE_LABEL,
    window: {
      week_start: WEEK_START,
      end,
      week_start_label: LABEL[WEEK_START],
      end_label: LABEL[end],
    },
    universe: {
      count: 2,
      version: 'fixture-universe-v0',
      codes: ['2330', '2454'],
    },
    rows: [row('2330', '台積電'), row('2454', '聯發科')],
  })
}

function csvFor(data) {
  const headers = [
    'code', 'name', 'cumulative_published_return_pct', 'weekly_published_return_pct',
    'status', 'status_label', 'discipline_marker', 'week_start',
  ]
  const body = data.rows.map((entry) => [
    entry.code,
    entry.name,
    entry.cumulative.display_return_pct.toFixed(2),
    entry.weekly.display_return_pct.toFixed(2),
    entry.status,
    entry.status_label,
    entry.discipline_marker,
    data.window.week_start,
  ].join(','))
  return `${[headers.join(','), ...body].join('\n')}\n`
}

function htmlFor(data) {
  const rows = data.rows.map((entry) => (
    `<div class="tr" data-code="${entry.code}" data-cum="${entry.cumulative.display_return_pct.toFixed(2)}"`
    + ` data-week="${entry.weekly.display_return_pct.toFixed(2)}"><span class="nm">${entry.name}</span></div>`
  )).join('\n')
  return [
    '<div class="card">',
    `<h1>${EPISODE_LABEL} 每週對帳單 ${data.window.end_label}</h1>`,
    rows,
    '<div class="se">本週沒有結算退出</div>',
    '</div>',
  ].join('\n')
}

function makeArtifacts(t, { end = FULL_END, mutate, csv, html = null, twseRows, policies, profiles } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'verify-weekly-scorecard-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const data = scorecardData({ end, mutate, twseRows, policies, profiles })
  fs.writeFileSync(
    path.join(dir, `weekly-scorecard-${end}-data.json`),
    `${JSON.stringify(data, null, 2)}\n`,
  )
  fs.writeFileSync(
    path.join(dir, `weekly-scorecard-${end}-data.csv`),
    csv ? csv(data) : csvFor(data),
  )
  if (html !== null) {
    fs.writeFileSync(path.join(dir, `${EPISODE_LABEL}-每週對帳單-${end}.html`), html(data))
  }
  return dir
}

function run(dir, extraArgs = [], env = consumer.env) {
  const child = spawnSync(
    process.execPath,
    [verifier, '--episode', EPISODE, '--artifact-dir', dir, ...extraArgs],
    { cwd: podcastDir, encoding: 'utf8', env },
  )
  const jsonStart = child.stdout.indexOf('{')
  return {
    ...child,
    report: jsonStart === -1 ? null : JSON.parse(child.stdout.slice(jsonStart)),
  }
}

test('--data-only：沒有 HTML 也通過，但印的是 DATA_READY 不是 PASS', (t) => {
  const dir = makeArtifacts(t)
  const result = run(dir, ['--data-only'])
  assert.equal(result.status, 0, `${result.stdout}${result.stderr}`)
  assert.equal(result.report.status, 'DATA_READY')
  assert.equal(result.report.mode, 'data-only')
  assert.equal(result.report.render_checks, 'skipped')
  // 沒驗到的東西不准掛名：HTML 一致性欄位必須整個不存在，而不是印 null。
  assert.equal(Object.hasOwn(result.report, 'json_csv_html_return_consistency'), false)
  assert.equal(result.report.json_csv_return_consistency, '2/2')
  assert.equal(Object.hasOwn(result.report, 'complete_date_weekday_labels'), false)
  assert.equal(Object.hasOwn(result.report, 'empty_exit_state'), false)
  assert.doesNotMatch(result.stdout, /"status": "PASS"/u)
  // 資料面的檢查有真的跑：官方抽核與重算結果都在報告裡。
  assert.equal(result.report.official_price_crosscheck, '2/2 match')
  assert.equal(result.report.window_completeness, 'full(derived)')
})

test('同一份 artifact 在預設 full 模式必須 FAIL：HTML 是必要輸入', (t) => {
  const dir = makeArtifacts(t)
  const result = run(dir)
  assert.notEqual(result.status, 0)
  assert.match(result.stderr + result.stdout, /缺驗證輸入/u)
  assert.match(result.stderr + result.stdout, /EP49-每週對帳單-2026-09-09\.html/u)
})

test('full 模式有合法 HTML 時仍 PASS，預設行為沒被 data-only 改掉', (t) => {
  const dir = makeArtifacts(t, { html: htmlFor })
  const result = run(dir)
  assert.equal(result.status, 0, `${result.stdout}${result.stderr}`)
  assert.equal(result.report.status, 'PASS')
  assert.equal(result.report.mode, 'full')
  assert.equal(result.report.render_checks, 'verified')
  assert.equal(result.report.json_csv_html_return_consistency, '2/2')
  assert.equal(result.report.complete_date_weekday_labels, '1 PASS')
})

test('HTML 被竄改：full 抓得到，data-only 明說自己沒看——邊界要可反證', (t) => {
  const tamper = (data) => htmlFor(data).replace('data-cum="10.00"', 'data-cum="20.00"')
  const dir = makeArtifacts(t, { html: tamper })
  const full = run(dir)
  assert.notEqual(full.status, 0)
  assert.match(full.stderr + full.stdout, /HTML data attribute 與 JSON 不一致/u)

  const dataOnly = run(dir, ['--data-only'])
  assert.equal(dataOnly.status, 0, `${dataOnly.stdout}${dataOnly.stderr}`)
  assert.equal(dataOnly.report.status, 'DATA_READY')
  assert.equal(dataOnly.report.render_checks, 'skipped')
})

test('--data-only：JSON 報酬被灌水仍 FAIL（端點重算沒被拿掉）', (t) => {
  const dir = makeArtifacts(t, {
    mutate: (payload) => {
      payload.rows[0].cumulative.published_return_pct = 20
      payload.rows[0].cumulative.debug_raw_return_pct = 20
      payload.rows[0].cumulative.display_return_pct = 20
      return payload
    },
  })
  const result = run(dir, ['--data-only'])
  assert.notEqual(result.status, 0)
  assert.match(result.stderr + result.stdout, /published_return_pct=20 與端點重算/u)
})

test('--data-only：CSV 與 JSON 對不上仍 FAIL', (t) => {
  const dir = makeArtifacts(t, {
    csv: (data) => csvFor(data).replace('2330,台積電,10.00', '2330,台積電,12.00'),
  })
  const result = run(dir, ['--data-only'])
  assert.notEqual(result.status, 0)
  assert.match(result.stderr + result.stdout, /2330 累計報酬 JSON\/CSV 不一致/u)
})

test('--data-only：CSV 少一列仍 FAIL（釘住的 universe.count 還在把關）', (t) => {
  const dir = makeArtifacts(t, {
    csv: (data) => csvFor(data).split('\n').filter((line) => !line.startsWith('2454')).join('\n'),
  })
  const result = run(dir, ['--data-only'])
  assert.notEqual(result.status, 0)
  assert.match(result.stderr + result.stdout, /universe\.count=2 不符/u)
})

test('--data-only：官方抽核不是 match 仍 FAIL（原始官方價檢查沒被跳過）', (t) => {
  const dir = makeArtifacts(t, {
    mutate: (payload) => {
      payload.rows[1].official_crosscheck = { status: 'mismatch' }
      return payload
    },
  })
  const result = run(dir, ['--data-only'])
  assert.notEqual(result.status, 0)
  assert.match(result.stderr + result.stdout, /2454 官方抽核不是 match/u)
})

// 官方那一列（手寫）：2330 2026-09-04 除息，前收 105、參考價 102、息值 3。
const CASH_OFFICIAL_ROW = ['115年09月04日', '2330', '台積電', '105.00', '102.00', '3.000000', '息']

test('--data-only：有現金股利但還原沒生效仍 FAIL（公司行動視窗照驗）', (t) => {
  const dir = makeArtifacts(t, {
    twseRows: [CASH_OFFICIAL_ROW],
    mutate: (payload) => {
      const weekly = payload.rows[0].weekly
      weekly.events = [{
        date: '2026-09-04',
        date_label: '2026-09-04（星期五）',
        type_label: '除息',
        cash_dividend_per_share: 3,
        stock_dividend_ratio: 0,
        official_event_kind: '息',
        official_prior_close: 105,
        official_reference_price: 102,
        official_rights_and_dividend_value: 3,
        amount_source: 'TWSE TWT49U 除權除息計算結果表官方抽核',
      }]
      weekly.cash_dividend_per_share = 3
      return payload
    },
  })
  const result = run(dir, ['--data-only'])
  assert.notEqual(result.status, 0)
  assert.match(result.stderr + result.stdout, /有現金股利，但 published return 與 raw 完全相同/u)
})

test('--data-only：視窗未走滿時明講 partial，不冒充完整就緒', (t) => {
  const dir = makeArtifacts(t, { end: PARTIAL_END })
  const result = run(dir, ['--data-only'])
  assert.equal(result.status, 0, `${result.stdout}${result.stderr}`)
  assert.equal(result.report.status, 'DATA_READY_PARTIAL_WINDOW')
  assert.equal(result.report.window_completeness, 'partial(derived)')
  assert.equal(result.report.window_end, PARTIAL_END)
  assert.match(result.stdout, /本集視窗未走滿/u)
})

test('--data-only 重複給就報錯，不靜靜吃掉', (t) => {
  const dir = makeArtifacts(t)
  const result = run(dir, ['--data-only', '--data-only'])
  assert.equal(result.status, 2)
  assert.match(result.stderr, /參數不可重複：--data-only/u)
})


// ---- schema v2：配股率必須由 verify 自己從官方權值重算 ----------------------
// 下面這組刻意用整數比例（配股率 1.0＝1 股配 1 股），讓 expected 不必跟被測程式共用
// 任何四捨五入路徑；官方權值 50 是照交易所公式 100 − 100/(1+1) 手算出來的。
const STOCK_EVENT = {
  date: '2026-09-04',
  date_label: '2026-09-04（星期五）',
  type: 'stock_dividend',
  type_label: '除權',
  cash_dividend_per_share: 0,
  stock_dividend_ratio: 1,
  official_event_kind: '權',
  official_prior_close: 100,
  official_reference_price: 50,
  official_rights_and_dividend_value: 50,
  amount_source: 'TWSE TWT49U 除權除息計算結果表官方抽核',
}

// 官方那一列（手寫）：2330 2026-09-04 除權，前收 100、參考價 50、權值+息值 50。
// 申報配股 10.0 元/股 ÷ 官方面額 10 元 = 配股率 1.0，重建 100 − 100/(1+1) = 50 ✓。
const STOCK_OFFICIAL_ROW = ['115年09月04日', '2330', '台積電', '100.00', '50.00', '50.000000', '權']
const STOCK_POLICIES = [{
  '公司代號': '2330', '股利年度': '115', '決議（擬議）進度': '股東會確認',
  '股東配發-盈餘分配之現金股利(元/股)': '0.0',
  '股東配發-法定盈餘公積發放之現金(元/股)': '0.0',
  '股東配發-資本公積發放之現金(元/股)': '0.0',
  '股東配發-盈餘轉增資配股(元/股)': '10.0',
  '股東配發-法定盈餘公積轉增資配股(元/股)': '0.0',
  '股東配發-資本公積轉增資配股(元/股)': '0.0',
}]
const stockArtifactOptions = { twseRows: [STOCK_OFFICIAL_ROW], policies: STOCK_POLICIES }

function withStockEvent(extra = () => {}) {
  return (payload) => {
    const target = payload.rows[0]
    for (const window of ['cumulative', 'weekly']) {
      target[window].close_start = 100
      target[window].close_end = 60
      target[window].cash_dividend_per_share = 0
      target[window].stock_dividend_ratio = 1
      target[window].published_return_pct = 20
      target[window].display_return_pct = 20
      target[window].debug_raw_return_pct = -40
      target[window].events = [{ ...STOCK_EVENT }]
    }
    payload.official_capital_event_scan.universe_events = [{
      code: target.code,
      event_date: STOCK_EVENT.date,
      event_date_label: STOCK_EVENT.date_label,
      kind: '權',
      dataset: 'TWSE TWT49U 除權除息計算結果表官方抽核',
    }]
    extra(payload)
    return payload
  }
}

test('schema v2：配股事件形狀正確時通過（gate 的綠側 witness）', (t) => {
  const csv = (data) => csvFor(data)
  const dir = makeArtifacts(t, { ...stockArtifactOptions, mutate: withStockEvent(), csv })
  const result = run(dir, ['--data-only'])
  assert.equal(result.status, 0, `${result.stdout}${result.stderr}`)
  assert.equal(result.report.status, 'DATA_READY')
  // 純除權不得印成「除權 0.00 元」——摘要要講配股，不是講一個 0
  assert.match(result.report.weekly_events[0], /除權 配股 1000\.0000 股\/千股/u)
})

test('schema v2：配股率被改動，verify 自己用官方權值重算就抓得到', (t) => {
  const dir = makeArtifacts(t, {
    ...stockArtifactOptions,
    mutate: withStockEvent((payload) => {
      // 把事件與彙總一起改成自洽的錯值——只比欄位關係的檢查全部看不出來
      for (const window of ['cumulative', 'weekly']) {
        payload.rows[0][window].events[0].stock_dividend_ratio = 1.2
        payload.rows[0][window].stock_dividend_ratio = 1.2
        payload.rows[0][window].published_return_pct = 32
        payload.rows[0][window].display_return_pct = 32
      }
    }),
    csv: (data) => csvFor(data),
  })
  const result = run(dir, ['--data-only'])
  assert.notEqual(result.status, 0)
  assert.match(result.stderr + result.stdout, /重建權值\+息值/u)
})

test('schema v2：官方原件有、兩個窗都漏掉就必紅（連 producer 掃描摘要一起漏也一樣）', (t) => {
  const dir = makeArtifacts(t, {
    ...stockArtifactOptions,
    mutate: withStockEvent((payload) => {
      for (const window of ['cumulative', 'weekly']) {
        payload.rows[0][window].events = []
        payload.rows[0][window].stock_dividend_ratio = 0
        payload.rows[0][window].published_return_pct = -40
        payload.rows[0][window].display_return_pct = -40
      }
      // CA-03a：producer 的掃描摘要跟事件清單一起漏。兩份都是 producer 產的，
      // 互證不出東西；期望集合必須來自封存的官方原件。
      payload.official_capital_event_scan.universe_events = []
    }),
    csv: (data) => csvFor(data),
  })
  const result = run(dir, ['--data-only'])
  assert.notEqual(result.status, 0)
  assert.match(result.stderr + result.stdout, /事件集合與官方原件不一致/u)
  assert.match(result.stderr + result.stdout, /官方有而這裡缺=\[2026-09-04\]/u)
})

test('CA-01 schema v2：只有週窗漏掉事件、累計與掃描摘要都正確，仍必紅', (t) => {
  const dir = makeArtifacts(t, {
    ...stockArtifactOptions,
    mutate: withStockEvent((payload) => {
      const weekly = payload.rows[0].weekly
      weekly.events = []
      weekly.stock_dividend_ratio = 0
      weekly.published_return_pct = -40
      weekly.display_return_pct = -40
    }),
    csv: (data) => csvFor(data),
  })
  const result = run(dir, ['--data-only'])
  assert.notEqual(result.status, 0)
  assert.match(result.stderr + result.stdout, /2330 weekly \(2026-09-02, 2026-09-09\] 事件集合與官方原件不一致/u)
})

test('CA-02 schema v2：同日事件重複兩筆、彙總自洽，仍必紅（股數不得複利兩次）', (t) => {
  const dir = makeArtifacts(t, {
    ...stockArtifactOptions,
    mutate: withStockEvent((payload) => {
      for (const window of ['cumulative', 'weekly']) {
        const section = payload.rows[0][window]
        section.events = [{ ...STOCK_EVENT }, { ...STOCK_EVENT }]
        section.stock_dividend_ratio = 3
        section.published_return_pct = 140
        section.display_return_pct = 140
      }
    }),
    csv: (data) => csvFor(data),
  })
  const result = run(dir, ['--data-only'])
  assert.notEqual(result.status, 0)
  assert.match(result.stderr + result.stdout, /有同一天的重複事件：2026-09-04/u)
})

test('CA-03 schema v2：payload 內部自洽但與官方原件對不上，仍必紅', (t) => {
  const dir = makeArtifacts(t, {
    ...stockArtifactOptions,
    mutate: withStockEvent((payload) => {
      // 配股率 1.5 搭官方權值 60：100 − 100/(1+1.5) = 60，payload 自己重建得出來。
      // 但原件寫的是 50，所以只有「回去看原件」的檢查殺得掉。
      for (const window of ['cumulative', 'weekly']) {
        const section = payload.rows[0][window]
        section.events[0].stock_dividend_ratio = 1.5
        section.events[0].official_rights_and_dividend_value = 60
        section.events[0].official_reference_price = 40
        section.stock_dividend_ratio = 1.5
        section.published_return_pct = 50
        section.display_return_pct = 50
      }
    }),
    csv: (data) => csvFor(data),
  })
  const result = run(dir, ['--data-only'])
  assert.notEqual(result.status, 0)
  assert.match(result.stderr + result.stdout, /但封存官方原件寫的是/u)
})

test('CA-03 schema v2：完全不封存官方原件＝沒有獨立地面，必紅', (t) => {
  const dir = makeArtifacts(t, {
    ...stockArtifactOptions,
    mutate: withStockEvent((payload) => {
      delete payload.official_source_documents
    }),
    csv: (data) => csvFor(data),
  })
  const result = run(dir, ['--data-only'])
  assert.notEqual(result.status, 0)
  assert.match(result.stderr + result.stdout, /缺 official_source_documents/u)
})

test('CA-03 schema v2：封存原件被動過（SHA 對不上）必紅', (t) => {
  const dir = makeArtifacts(t, {
    ...stockArtifactOptions,
    mutate: withStockEvent((payload) => {
      const doc = payload.official_source_documents.find((entry) => entry.id === 'twse_twt49u')
      doc.sha256 = 'f'.repeat(64)
    }),
    csv: (data) => csvFor(data),
  })
  const result = run(dir, ['--data-only'])
  assert.notEqual(result.status, 0)
  assert.match(result.stderr + result.stdout, /還原後 SHA-256/u)
})

test('CA-05 schema v2：封存查詢窗蓋不住最早的累計起日就必紅（沒查到 ≠ 沒有）', (t) => {
  const dir = makeArtifacts(t, {
    ...stockArtifactOptions,
    mutate: withStockEvent((payload) => {
      payload.official_capital_event_scan.scanned_from = '2026-09-03'
    }),
    csv: (data) => csvFor(data),
  })
  const result = run(dir, ['--data-only'])
  assert.notEqual(result.status, 0)
  assert.match(result.stderr + result.stdout, /查詢窗蓋不住的期間/u)
})

test('CA-05 schema v2：事件日期跑到截止日之後就必紅', (t) => {
  const dir = makeArtifacts(t, {
    twseRows: [['115年09月11日', '2330', '台積電', '100.00', '50.00', '50.000000', '權']],
    policies: STOCK_POLICIES,
    mutate: withStockEvent((payload) => {
      for (const window of ['cumulative', 'weekly']) {
        payload.rows[0][window].events[0].date = '2026-09-11'
        payload.rows[0][window].events[0].date_label = '2026-09-11（星期五）'
      }
    }),
    csv: (data) => csvFor(data),
  })
  const result = run(dir, ['--data-only'])
  assert.notEqual(result.status, 0)
  assert.match(result.stderr + result.stdout, /不在視窗 \(2026-09-02, 2026-09-09\] 內/u)
})

test('schema v2：彙總值與事件清單對不上就必紅', (t) => {
  const dir = makeArtifacts(t, {
    ...stockArtifactOptions,
    mutate: withStockEvent((payload) => {
      payload.rows[0].weekly.events[0].stock_dividend_ratio = 0.5
    }),
    csv: (data) => csvFor(data),
  })
  const result = run(dir, ['--data-only'])
  assert.notEqual(result.status, 0)
  assert.match(result.stderr + result.stdout, /依事件逐日重放得到/u)
})

test('schema v2：官方標示「權」卻記成沒有配股就必紅', (t) => {
  const dir = makeArtifacts(t, {
    ...stockArtifactOptions,
    mutate: withStockEvent((payload) => {
      for (const window of ['cumulative', 'weekly']) {
        payload.rows[0][window].events[0].stock_dividend_ratio = 0
        payload.rows[0][window].events[0].cash_dividend_per_share = 50
        payload.rows[0][window].stock_dividend_ratio = 0
        payload.rows[0][window].cash_dividend_per_share = 50
        payload.rows[0][window].published_return_pct = -10
        payload.rows[0][window].display_return_pct = -10
      }
    }),
    csv: (data) => csvFor(data),
  })
  const result = run(dir, ['--data-only'])
  assert.notEqual(result.status, 0)
  assert.match(result.stderr + result.stdout, /官方標示「權」/u)
})

test('未知 schema_version 一律 fail closed，不當成舊版放行', (t) => {
  const dir = makeArtifacts(t, {
    mutate: (payload) => {
      delete payload.schema_version
      return payload
    },
  })
  const result = run(dir, ['--data-only'])
  assert.notEqual(result.status, 0)
  assert.match(result.stderr + result.stdout, /不認得的 schema_version/u)
})

test('schema v1 歷史快照仍可驗，但不要求官方事件欄位', (t) => {
  const dir = makeArtifacts(t, {
    mutate: (payload) => {
      payload.schema_version = 1
      delete payload.official_capital_event_scan
      return payload
    },
  })
  const result = run(dir, ['--data-only'])
  assert.equal(result.status, 0, `${result.stdout}${result.stderr}`)
  assert.equal(result.report.status, 'DATA_READY')
})

test('CA-03d schema 降級旁路：EP52 起自報 v1 不得跳過官方原件那層', (t) => {
  // 只看 payload 的 schema_version＝把「要不要被獨立驗證」交給被驗方決定。
  // 實測同一份 EP53 真資料改成 v1、刪 official_source_documents、清空 weekly 配股
  // 並把 CSV 一起重算成 −70%，舊版 verifier 仍回 DATA_READY。
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'verify-weekly-scorecard-downgrade-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const data = scorecardData({ ...stockArtifactOptions, mutate: withStockEvent() })
  data.episode = 'EP53'
  data.schema_version = 1
  delete data.official_source_documents
  for (const window of ['cumulative', 'weekly']) {
    data.rows[0][window].events = []
    data.rows[0][window].stock_dividend_ratio = 0
    data.rows[0][window].published_return_pct = -40
    data.rows[0][window].display_return_pct = -40
  }
  fs.writeFileSync(path.join(dir, `weekly-scorecard-${FULL_END}-data.json`), `${JSON.stringify(data, null, 2)}\n`)
  fs.writeFileSync(path.join(dir, `weekly-scorecard-${FULL_END}-data.csv`), csvFor(data))
  const child = spawnSync(
    process.execPath,
    [verifier, '--episode', 'ep53', '--artifact-dir', dir, '--data-only'],
    { cwd: podcastDir, encoding: 'utf8', env: consumer.env },
  )
  assert.notEqual(child.status, 0)
  assert.match(child.stderr + child.stdout, /EP53 宣告 schema_version=1，但 EP52 起一律要 schema v2/u)
})

test('CA-03d 下限就是 52：EP52 自報 v1 也擋，不是只擋 EP53', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'verify-weekly-scorecard-ep52-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const data = scorecardData()
  data.episode = 'EP52'
  data.schema_version = 1
  delete data.official_source_documents
  fs.writeFileSync(path.join(dir, `weekly-scorecard-${FULL_END}-data.json`), `${JSON.stringify(data, null, 2)}\n`)
  fs.writeFileSync(path.join(dir, `weekly-scorecard-${FULL_END}-data.csv`), csvFor(data))
  const child = spawnSync(
    process.execPath,
    [verifier, '--episode', 'ep52', '--artifact-dir', dir, '--data-only'],
    { cwd: podcastDir, encoding: 'utf8', env: consumer.env },
  )
  assert.notEqual(child.status, 0)
  assert.match(child.stderr + child.stdout, /EP52 宣告 schema_version=1，但 EP52 起一律要 schema v2/u)
})

test('v1 下限的另一側：EP49 歷史快照仍准用 v1（誤報也會殺掉 gate）', (t) => {
  const dir = makeArtifacts(t, {
    mutate: (payload) => {
      payload.schema_version = 1
      delete payload.official_source_documents
      delete payload.official_capital_event_scan
      return payload
    },
  })
  const result = run(dir, ['--data-only'])
  assert.equal(result.status, 0, `${result.stdout}${result.stderr}`)
  assert.equal(result.report.status, 'DATA_READY')
})

test('真 verifier 沿 canonical env override 讀另一份追蹤池，優先於 local config', t => {
  const dir = makeArtifacts(t)
  const alternate = path.join(consumer.base, 'alternate')
  const universe = path.join(alternate, 'docs/podcast/tracking-universe.md')
  fs.mkdirSync(path.dirname(universe), { recursive: true })
  fs.writeFileSync(universe, 'universe_version: alternate-witness\n| 1 | 2330 | 台積電 |\n')
  const result = run(dir, ['--data-only'], { ...consumer.env, PODCAST_WORKSPACE_ROOT: alternate })
  assert.equal(result.status, 0, `${result.stdout}${result.stderr}`)
  assert.match(result.stdout, /live 為 alternate-witness（1 檔）/u)
  assert.equal(result.report.status, 'DATA_READY')
})

test('真 verifier 拒絕相對 workspace；指定 root 缺追蹤池不回退 local config', t => {
  const dir = makeArtifacts(t)
  const invalid = run(dir, ['--data-only'], { ...consumer.env, PODCAST_WORKSPACE_ROOT: '../wrong' })
  assert.notEqual(invalid.status, 0)
  assert.match(invalid.stderr, /PODCAST_INVALID_WORKSPACE_ROOT/u)
  assert.equal(invalid.report, null)
  const empty = path.join(consumer.base, 'empty-workspace')
  fs.mkdirSync(empty)
  const missing = run(dir, ['--data-only'], { ...consumer.env, PODCAST_WORKSPACE_ROOT: empty })
  assert.notEqual(missing.status, 0)
  assert.match(missing.stderr, /缺驗證輸入.*empty-workspace/u)
  assert.equal(missing.report, null)
})

test('真 verifier 缺 config 與 env 時 fail closed，不猜舊 layout', t => {
  const dir = makeArtifacts(t)
  const config = fs.readFileSync(consumer.config)
  fs.unlinkSync(consumer.config)
  try {
    const result = run(dir, ['--data-only'])
    assert.notEqual(result.status, 0)
    assert.match(result.stderr, /PODCAST_WORKSPACE_ROOT_UNSET/u)
    assert.equal(result.report, null)
  } finally { fs.writeFileSync(consumer.config, config) }
})

test('測試11 HTML 下一次對帳：休市週二使用 nextScorecardEnd 固定預期，並保留舊無 nominal_tuesday 判斷', (t) => {
  const cases = [
    {
      name: '2027-01-26 下一次為 02-01',
      nominal: '2027-01-26',
      start: '2027-01-19',
      end: '2027-01-26',
      startLabel: '2027-01-19（星期二）',
      endLabel: '2027-01-26（星期二）',
      goodCheckpoint: '2027-02-01(Mon)',
      badCheckpoint: '2027-02-02(Tue)',
    },
    {
      name: '2027-02-02 實際期末 02-01 下一次為 02-16',
      nominal: '2027-02-02',
      start: '2027-01-26',
      end: '2027-02-01',
      startLabel: '2027-01-26（星期二）',
      endLabel: '2027-02-01（星期一）',
      goodCheckpoint: '2027-02-16(Tue)',
      badCheckpoint: '2027-02-08(Mon)',
    },
    {
      name: '2027-04-06 實際期末 04-02 下一次為 04-13',
      nominal: '2027-04-06',
      start: '2027-03-30',
      end: '2027-04-02',
      startLabel: '2027-03-30（星期二）',
      endLabel: '2027-04-02（星期五）',
      goodCheckpoint: '2027-04-13(Tue)',
      badCheckpoint: '2027-04-09(Fri)',
    },
    {
      name: '2027-09-28 實際期末 09-27 下一次為 10-05',
      nominal: '2027-09-28',
      start: '2027-09-21',
      end: '2027-09-27',
      startLabel: '2027-09-21（星期二）',
      endLabel: '2027-09-27（星期一）',
      goodCheckpoint: '2027-10-05(Tue)',
      badCheckpoint: '2027-10-04(Mon)',
    },
    {
      name: '舊版缺 nominal_tuesday 正常週 2026-09-09',
      nominal: null,
      start: '2026-09-02',
      end: '2026-09-09',
      startLabel: '2026-09-02（星期三）',
      endLabel: '2026-09-09（星期三）',
      goodCheckpoint: '2026-09-16(Wed)',
      badCheckpoint: '2026-09-15(Tue)',
    },
  ]
  for (const c of cases) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'verify-checkpoint-'))
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
    const data = scorecardData({
      end: c.end,
      mutate: (payload) => {
        payload.episode = 'EP53'
        payload.official_capital_event_scan.scanned_to = c.end
        payload.window = {
          week_start: c.start,
          end: c.end,
          week_start_label: c.startLabel,
          end_label: c.endLabel,
          expected_full_end: c.end,
          completeness: 'full',
          ...(c.nominal ? { nominal_tuesday: c.nominal } : {}),
        }
        return payload
      },
    })
    const makeHtml = (checkpoint) => [
      '<div class="card" data-role="weekly_scorecard">',
      `<h1>EP53 每週對帳單 ${c.endLabel}</h1>`,
      '除權息還原',
      ...data.rows.map((entry) => (
        `<div class="tr" data-code="${entry.code}" data-cum="${entry.cumulative.display_return_pct.toFixed(2)}"`
        + ` data-week="${entry.weekly.display_return_pct.toFixed(2)}"><span class="nm">${entry.name}</span></div>`
      )),
      `<div class="checkpoint">下一次對帳：${checkpoint} 收盤後</div>`,
      '<div class="se">本週沒有結算退出</div>',
      '</div>',
    ].join('\n')
    fs.writeFileSync(path.join(dir, `weekly-scorecard-${c.end}-data.json`), `${JSON.stringify(data, null, 2)}\n`)
    fs.writeFileSync(path.join(dir, `weekly-scorecard-${c.end}-data.csv`), csvFor(data))
    fs.writeFileSync(path.join(dir, `EP53-每週對帳單-${c.end}.html`), makeHtml(c.goodCheckpoint))
    const pass = spawnSync(
      process.execPath,
      [verifier, '--episode', 'ep53', '--end', c.end, '--artifact-dir', dir],
      { cwd: podcastDir, encoding: 'utf8', env: consumer.env },
    )
    assert.equal(pass.status, 0, `${c.name}: ${pass.stdout}${pass.stderr}`)
    fs.writeFileSync(path.join(dir, `EP53-每週對帳單-${c.end}.html`), makeHtml(c.badCheckpoint))
    const fail = spawnSync(
      process.execPath,
      [verifier, '--episode', 'ep53', '--end', c.end, '--artifact-dir', dir],
      { cwd: podcastDir, encoding: 'utf8', env: consumer.env },
    )
    assert.notEqual(fail.status, 0, `${c.name} should reject ${c.badCheckpoint}`)
    assert.match(fail.stderr + fail.stdout, /下一次對帳 checkpoint/)
  }

  // 雙停播（02-03、02-10 皆 cancelled）時，2027-01-26 下一張對帳應為 2027-02-16(Tue)，拒絕 2027-02-01(Mon)。
  const regPath = path.join(podcastDir, 'episode-registry.json')
  const prevReg = fs.existsSync(regPath) ? fs.readFileSync(regPath, 'utf8') : null
  t.after(() => {
    if (prevReg === null) fs.rmSync(regPath, { force: true })
    else fs.writeFileSync(regPath, prevReg)
  })
  fs.writeFileSync(regPath, JSON.stringify({
    schema_version: 1,
    active_episode: 'ep91',
    episodes: {
      ep91: { episode: 91, air_date: '2027-01-27', slot_type: 'wed', status: 'published' },
      ep93: { episode: 93, air_date: '2027-02-03', slot_type: 'wed', status: 'cancelled' },
      ep95: { episode: 95, air_date: '2027-02-10', slot_type: 'wed', status: 'cancelled' },
      ep97: { episode: 97, air_date: '2027-02-17', slot_type: 'wed', status: 'planned' },
    },
  }))
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'verify-checkpoint-cancel-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const end = '2027-01-26'
  const data = scorecardData({
    end,
    mutate: (payload) => {
      payload.episode = 'EP53'
      payload.official_capital_event_scan.scanned_to = end
      payload.window = {
        week_start: '2027-01-19',
        end,
        week_start_label: '2027-01-19（星期二）',
        end_label: '2027-01-26（星期二）',
        expected_full_end: end,
        completeness: 'full',
        nominal_tuesday: end,
      }
      return payload
    },
  })
  const makeHtml = (checkpoint) => [
    '<div class="card" data-role="weekly_scorecard">',
    '<h1>EP53 每週對帳單 2027-01-26（星期二）</h1>',
    '除權息還原',
    ...data.rows.map((entry) => (
      `<div class="tr" data-code="${entry.code}" data-cum="${entry.cumulative.display_return_pct.toFixed(2)}"`
      + ` data-week="${entry.weekly.display_return_pct.toFixed(2)}"><span class="nm">${entry.name}</span></div>`
    )),
    `<div class="checkpoint">下一次對帳：${checkpoint} 收盤後</div>`,
    '<div class="se">本週沒有結算退出</div>',
    '</div>',
  ].join('\n')
  fs.writeFileSync(path.join(dir, `weekly-scorecard-${end}-data.json`), `${JSON.stringify(data, null, 2)}\n`)
  fs.writeFileSync(path.join(dir, `weekly-scorecard-${end}-data.csv`), csvFor(data))
  fs.writeFileSync(path.join(dir, `EP53-每週對帳單-${end}.html`), makeHtml('2027-02-16(Tue)'))
  const cancelPass = spawnSync(
    process.execPath,
    [verifier, '--episode', 'ep53', '--end', end, '--artifact-dir', dir],
    { cwd: podcastDir, encoding: 'utf8', env: consumer.env },
  )
  assert.equal(cancelPass.status, 0, cancelPass.stdout + cancelPass.stderr)
  fs.writeFileSync(path.join(dir, `EP53-每週對帳單-${end}.html`), makeHtml('2027-02-01(Mon)'))
  const cancelFail = spawnSync(
    process.execPath,
    [verifier, '--episode', 'ep53', '--end', end, '--artifact-dir', dir],
    { cwd: podcastDir, encoding: 'utf8', env: consumer.env },
  )
  assert.notEqual(cancelFail.status, 0)
  assert.match(cancelFail.stderr + cancelFail.stdout, /2027-02-16\(Tue\)/)

  // both-absent（登錄只有 01-27 與 02-17，中間 02-03、02-10 缺集）同樣應預期 2027-02-16(Tue)，拒絕 2027-02-01(Mon)。
  fs.writeFileSync(regPath, JSON.stringify({
    schema_version: 1,
    active_episode: 'ep91',
    episodes: {
      ep91: { episode: 91, air_date: '2027-01-27', slot_type: 'wed', status: 'published' },
      ep97: { episode: 97, air_date: '2027-02-17', slot_type: 'wed', status: 'planned' },
    },
  }))
  fs.writeFileSync(path.join(dir, `EP53-每週對帳單-${end}.html`), makeHtml('2027-02-16(Tue)'))
  const absentPass = spawnSync(
    process.execPath,
    [verifier, '--episode', 'ep53', '--end', end, '--artifact-dir', dir],
    { cwd: podcastDir, encoding: 'utf8', env: consumer.env },
  )
  assert.equal(absentPass.status, 0, absentPass.stdout + absentPass.stderr)
  fs.writeFileSync(path.join(dir, `EP53-每週對帳單-${end}.html`), makeHtml('2027-02-01(Mon)'))
  const absentFail = spawnSync(
    process.execPath,
    [verifier, '--episode', 'ep53', '--end', end, '--artifact-dir', dir],
    { cwd: podcastDir, encoding: 'utf8', env: consumer.env },
  )
  assert.notEqual(absentFail.status, 0)
  assert.match(absentFail.stderr + absentFail.stdout, /2027-02-16\(Tue\)/)

  // t11 r1 M1：01-27 有集、02-03 缺集、02-10 cancelled，有無補登 02-17 都應回 2027-02-16(Tue)，拒絕 2027-02-01(Mon)。
  for (const with0217 of [false, true]) {
    const episodes = {
      ep91: { episode: 91, air_date: '2027-01-27', slot_type: 'wed', status: 'published' },
      ep95: { episode: 95, air_date: '2027-02-10', slot_type: 'wed', status: 'cancelled' },
      ...(with0217 ? { ep97: { episode: 97, air_date: '2027-02-17', slot_type: 'wed', status: 'planned' } } : {}),
    }
    fs.writeFileSync(regPath, JSON.stringify({ schema_version: 1, active_episode: 'ep91', episodes }))
    fs.writeFileSync(path.join(dir, `EP53-每週對帳單-${end}.html`), makeHtml('2027-02-16(Tue)'))
    const mixPass = spawnSync(
      process.execPath,
      [verifier, '--episode', 'ep53', '--end', end, '--artifact-dir', dir],
      { cwd: podcastDir, encoding: 'utf8', env: consumer.env },
    )
    assert.equal(mixPass.status, 0, `with0217=${with0217}: ${mixPass.stdout}${mixPass.stderr}`)
    fs.writeFileSync(path.join(dir, `EP53-每週對帳單-${end}.html`), makeHtml('2027-02-01(Mon)'))
    const mixFail = spawnSync(
      process.execPath,
      [verifier, '--episode', 'ep53', '--end', end, '--artifact-dir', dir],
      { cwd: podcastDir, encoding: 'utf8', env: consumer.env },
    )
    assert.notEqual(mixFail.status, 0, `with0217=${with0217} should reject 2027-02-01(Mon)`)
    assert.match(mixFail.stderr + mixFail.stdout, /2027-02-16\(Tue\)/)
  }
})

test('gen-weekly-scorecard 產出的 HTML 下一次對帳日期依 nextScorecardEnd 計算', (t) => {
  const genFiles = [
    'gen-weekly-scorecard.mjs',
    'lib/episode-artifacts.mjs',
    'lib/sha256.mjs',
    'lib/scorecard-window.mjs',
    'lib/calendar-date.mjs',
    'lib/market-closure.mjs',
    'lib/emergency-closures.mjs',
    'lib/emergency-closures.json',
    'lib/scorecard-render.mjs',
    'lib/scorecard-sources.mjs',
    'lib/card-font-paths.mjs',
    'lib/correction-display-decisions.mjs',
  ]
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'gen-scorecard-html-'))
  t.after(() => fs.rmSync(base, { recursive: true, force: true }))
  const pd = path.join(base, 'podcast')
  for (const rel of genFiles) {
    const dest = path.join(pd, 'tools', rel)
    fs.mkdirSync(path.dirname(dest), { recursive: true })
    fs.copyFileSync(path.join(import.meta.dirname, rel), dest)
  }
  const fontPath = path.join(base, 'dummy.ttf')
  fs.writeFileSync(fontPath, '')
  const preloadPath = path.join(base, 'stub-playwright.mjs')
  fs.writeFileSync(preloadPath, [
    "import { registerHooks } from 'node:module'",
    'registerHooks({',
    '  resolve(specifier, context, nextResolve) {',
    "    if (specifier === 'playwright') {",
    `      return { url: 'data:text/javascript,export const chromium = { executablePath() { return process.execPath }, async launch() { throw new Error("TEST_STOP_AFTER_HTML_WRITE") } }', shortCircuit: true }`,
    '    }',
    '    return nextResolve(specifier, context)',
    '  },',
    '})',
  ].join('\n'))

  const cases = [
    {
      name: '2027-02-02 休市週二（實際期末 02-01）',
      episode: 'ep93',
      label: 'EP93',
      nominal: '2027-02-02',
      start: '2027-01-26',
      end: '2027-02-01',
      startLabel: '2027-01-26（星期二）',
      endLabel: '2027-02-01（星期一）',
      expect: '2027-02-16(Tue)',
      forbid: ['2027-02-08(Mon)'],
      registry: {
        schema_version: 1,
        active_episode: 'ep93',
        episodes: {
          ep91: { episode: 91, air_date: '2027-01-27', slot_type: 'wed', status: 'published' },
          ep93: { episode: 93, air_date: '2027-02-03', slot_type: 'wed', status: 'in_production' },
          ep95: { episode: 95, air_date: '2027-02-10', slot_type: 'wed', status: 'planned' },
          ep97: { episode: 97, air_date: '2027-02-17', slot_type: 'wed', status: 'planned' },
        },
      },
    },
    {
      name: '2027-04-06 休市週二（實際期末 04-02）',
      episode: 'ep99',
      label: 'EP99',
      nominal: '2027-04-06',
      start: '2027-03-30',
      end: '2027-04-02',
      startLabel: '2027-03-30（星期二）',
      endLabel: '2027-04-02（星期五）',
      expect: '2027-04-13(Tue)',
      forbid: ['2027-04-09(Fri)'],
      registry: {
        schema_version: 1,
        active_episode: 'ep99',
        episodes: {
          ep99: { episode: 99, air_date: '2027-04-07', slot_type: 'wed', status: 'in_production' },
          ep101: { episode: 101, air_date: '2027-04-14', slot_type: 'wed', status: 'planned' },
        },
      },
    },
    {
      name: '2027-01-26 遇 02-03 缺集＋02-10 cancelled',
      episode: 'ep91',
      label: 'EP91',
      nominal: '2027-01-26',
      start: '2027-01-19',
      end: '2027-01-26',
      startLabel: '2027-01-19（星期二）',
      endLabel: '2027-01-26（星期二）',
      expect: '2027-02-16(Tue)',
      forbid: ['2027-02-02(Tue)', '2027-02-01(Mon)'],
      registry: {
        schema_version: 1,
        active_episode: 'ep91',
        episodes: {
          ep91: { episode: 91, air_date: '2027-01-27', slot_type: 'wed', status: 'in_production' },
          ep95: { episode: 95, air_date: '2027-02-10', slot_type: 'wed', status: 'cancelled' },
          ep97: { episode: 97, air_date: '2027-02-17', slot_type: 'wed', status: 'planned' },
        },
      },
    },
    {
      name: '2026-11-24 平常週（無 nominal_tuesday）',
      episode: 'ep75',
      label: 'EP75',
      nominal: null,
      start: '2026-11-17',
      end: '2026-11-24',
      startLabel: '2026-11-17（星期二）',
      endLabel: '2026-11-24（星期二）',
      expect: '2026-12-01(Tue)',
      forbid: ['2026-12-02(Wed)'],
      registry: {
        schema_version: 1,
        active_episode: 'ep75',
        episodes: {
          ep73: { episode: 73, air_date: '2026-11-18', slot_type: 'wed', status: 'published' },
          ep75: { episode: 75, air_date: '2026-11-25', slot_type: 'wed', status: 'in_production' },
        },
      },
    },
  ]

  for (const c of cases) {
    const epDir = path.join(pd, c.episode)
    const outDir = path.join(base, `out-${c.episode}`)
    fs.mkdirSync(epDir, { recursive: true })
    fs.mkdirSync(outDir, { recursive: true })
    fs.writeFileSync(path.join(pd, 'episode-registry.json'), JSON.stringify(c.registry))
    const payload = {
      schema_version: 2,
      episode: c.label,
      window: {
        week_start: c.start,
        end: c.end,
        week_start_label: c.startLabel,
        end_label: c.endLabel,
        ...(c.nominal ? { nominal_tuesday: c.nominal } : {}),
      },
      universe: { version: 'fixture-html-v1', count: 2, codes: ['9999', '9998'] },
      rows: [
        {
          code: '9999', name: '假股甲', status_label: '主攻', discipline_marker: '追蹤',
          group: { key: 'overlap', title: '真重疊', post_date: '2026-05-23', source_label: 'fixture' },
          cumulative: { display_return_pct: 5 }, weekly: { display_return_pct: 2, events: [] },
        },
        {
          code: '9998', name: '假股乙', status_label: '主攻', discipline_marker: '追蹤',
          group: { key: 'overlap', title: '真重疊', post_date: '2026-05-23', source_label: 'fixture' },
          cumulative: { display_return_pct: -1 }, weekly: { display_return_pct: 0, events: [] },
        },
      ],
      exited_this_week: [],
    }
    fs.writeFileSync(path.join(epDir, `weekly-scorecard-${c.end}-data.json`), JSON.stringify(payload, null, 2))
    const res = spawnSync(
      process.execPath,
      [
        '--import', preloadPath,
        path.join(pd, 'tools/gen-weekly-scorecard.mjs'),
        '--episode', c.episode,
        '--end', c.end,
        '--data-dir', epDir,
        '--out-dir', outDir,
        '--font', fontPath,
      ],
      { cwd: pd, encoding: 'utf8' },
    )
    assert.match(res.stderr, /TEST_STOP_AFTER_HTML_WRITE/u, `${c.name}: ${res.stdout}${res.stderr}`)
    const htmlPath = path.join(outDir, `${c.label}-每週對帳單-${c.end}.html`)
    assert.ok(fs.existsSync(htmlPath), `${c.name}: HTML should be written at ${htmlPath}`)
    const html = fs.readFileSync(htmlPath, 'utf8')
    assert.ok(
      html.includes(`<div class="checkpoint">下一次對帳：${c.expect} 收盤後</div>`),
      `${c.name}: expected checkpoint ${c.expect}`,
    )
    for (const bad of c.forbid) {
      assert.equal(
        html.includes(`下一次對帳：${bad} 收盤後`),
        false,
        `${c.name}: must not render checkpoint ${bad}`,
      )
    }
  }
})
