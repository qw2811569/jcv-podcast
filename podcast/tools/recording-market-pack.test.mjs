import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'

// 本檔用 cache 預置模擬「T86 尚未發布」；離線模式讓 collector 不打官方站，也照用預置的查無資料檔。
process.env.PODCAST_OFFICIAL_OFFLINE = '1'
import test from 'node:test'

import {
  buildRecordingFreshness,
  t86PublicationState,
  unpublishedInstitutionalFlows,
  writeMarketPackDraft,
} from './lib/recording-market-pack.mjs'

const CHECKER = path.join(import.meta.dirname, 'check-market-pack.mjs')
const COLLECTOR = path.join(import.meta.dirname, 'collect-market-pack.mjs')
const PROMOTER = path.join(import.meta.dirname, 'promote-draft.mjs')
const RAW_DIR = path.resolve(import.meta.dirname, '../.tmp-fixtures/raw')
const ACTORS = [
  'dealer_proprietary',
  'dealer_hedge',
  'investment_trust',
  'foreign_ex_dealer',
  'foreign_dealer',
  'three_major_total',
]

function cleanupDir(t, root) {
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
}

function publishedFlows(offset = 0) {
  const values = {
    foreign_ex_dealer: [1000 + offset, 600 + offset],
    investment_trust: [400 + offset, 200 + offset],
    dealer_proprietary: [300 + offset, 100 + offset],
    dealer_hedge: [200 + offset, 150 + offset],
    foreign_dealer: [50 + offset, 50 + offset],
  }
  const flows = Object.fromEntries(Object.entries(values).map(([actor, [buy, sell]]) => [actor, {
    buy_ntd: buy,
    sell_ntd: sell,
    net_ntd: buy - sell,
    data_status: 'published',
  }]))
  const members = ['foreign_ex_dealer', 'investment_trust', 'dealer_proprietary', 'dealer_hedge']
  flows.three_major_total = {
    buy_ntd: members.reduce((sum, actor) => sum + flows[actor].buy_ntd, 0),
    sell_ntd: members.reduce((sum, actor) => sum + flows[actor].sell_ntd, 0),
    net_ntd: members.reduce((sum, actor) => sum + flows[actor].net_ntd, 0),
    data_status: 'published',
  }
  return flows
}

function row(date, market, flows, offset = 0) {
  return {
    date,
    market,
    index_id: market === 'twse' ? 'TAIEX' : 'TPEX_WEIGHTED',
    index_basis: 'price_index',
    index_close: (market === 'twse' ? 25000 : 250) + offset,
    index_change_pts: 10 + offset,
    turnover_ntd: 1_000_000 + offset,
    turnover_scope: market === 'twse' ? 'all_twse_securities' : 'tpex_listed_stocks',
    breadth: {
      scope: 'ordinary_share',
      universe_count: 10,
      advancing: 5,
      declining: 3,
      unchanged: 2,
      no_comparison: 0,
      not_traded: 0,
      limit_up: 1,
      limit_down: 1,
      unmatched_master_codes: [],
      limit_scope: market === 'twse' ? 'same_as_breadth' : 'tpex_highlight_includes_conversion_certificates',
      master_reconciliation_method: market === 'twse' ? 'not_available' : 'recomputed_from_quotes',
    },
    institutional_flows: flows,
  }
}

function writeRaw(t, value) {
  fs.mkdirSync(RAW_DIR, { recursive: true })
  const bytes = Buffer.from(JSON.stringify(value))
  const sha = crypto.createHash('sha256').update(bytes).digest('hex')
  const file = path.join(RAW_DIR, `${sha}.json`)
  const existed = fs.existsSync(file)
  if (!existed) fs.writeFileSync(file, bytes)
  t.after(() => { if (!existed) fs.rmSync(file, { force: true }) })
  return sha
}

function primaryFlowRaw(date, market, flows) {
  const names = market === 'twse' ? {
    dealer_proprietary: '自營商(自行買賣)',
    dealer_hedge: '自營商(避險)',
    investment_trust: '投信',
    foreign_ex_dealer: '外資及陸資(不含外資自營商)',
    foreign_dealer: '外資自營商',
    three_major_total: '合計',
  } : {
    dealer_proprietary: '自營商(自行買賣)',
    dealer_hedge: '自營商(避險)',
    investment_trust: '投信',
    foreign_ex_dealer: '外資及陸資(不含自營商)',
    foreign_dealer: '外資自營商',
    three_major_total: '三大法人合計',
  }
  const fields = ['單位名稱', '買進金額', '賣出金額', market === 'twse' ? '買賣差額' : '買賣超(元)']
  const data = ACTORS.map((actor) => [
    names[actor],
    flows[actor].buy_ntd,
    flows[actor].sell_ntd,
    flows[actor].net_ntd,
  ])
  return market === 'twse'
    ? { date: date.replaceAll('-', ''), fields, data }
    : { date: date.replaceAll('-', ''), tables: [{ title: '三大法人買賣金額彙總表', fields, data }] }
}

function evidence(t, { date, market, role, endpoint, raw }) {
  return {
    source_id: `${date}-${market}-${role}`,
    role,
    market,
    metric_paths: [`rows[date=${date},market=${market}]`],
    endpoint,
    returned_date: date,
    raw_sha256: writeRaw(t, raw),
    fetched_at: '2026-08-21 16:00:00',
  }
}

function makeRecordingPack(t) {
  const institutionalDate = '2026-08-20'
  const priceDate = '2026-08-21'
  const rows = []
  const sourceEvidence = []
  for (const [marketIndex, market] of ['twse', 'tpex'].entries()) {
    const flows = publishedFlows(marketIndex * 10)
    const publishedRow = row(institutionalDate, market, flows, marketIndex)
    rows.push(publishedRow)
    sourceEvidence.push(
      evidence(t, {
        date: institutionalDate,
        market,
        role: 'index_primary',
        endpoint: `${market} index primary`,
        raw: market === 'twse'
          ? { date: institutionalDate, market, role: 'index_primary', tables: [{ title: '價格指數(臺灣證券交易所)', fields: ['指數', '收盤指數', '漲跌(+/-)', '漲跌點數'], data: [['發行量加權股價指數', String(publishedRow.index_close), '+', String(publishedRow.index_change_pts)]] }] }
          : { date: institutionalDate, market, role: 'index_primary', tables: [{ fields: ['收市指數', '指數漲跌'], data: [[String(publishedRow.index_close), String(publishedRow.index_change_pts)]] }] },
      }),
      evidence(t, {
        date: institutionalDate,
        market,
        role: 'index_cross',
        endpoint: `${market} index cross`,
        raw: { date: institutionalDate, market, role: 'index_cross', index_close: publishedRow.index_close },
      }),
      evidence(t, {
        date: institutionalDate,
        market,
        role: 'flow_primary',
        endpoint: market === 'twse' ? 'TWSE BFI82U' : 'TPEx insti/summary',
        raw: primaryFlowRaw(institutionalDate, market, flows),
      }),
      evidence(t, {
        date: institutionalDate,
        market,
        role: 'flow_cross',
        endpoint: `${market} derived flow cross`,
        raw: {
          date: institutionalDate,
          market,
          method: market === 'tpex' ? 'detail_shares_x_daily_security_vwap' : 'fixture_vwap',
          coverage: { matched_rows: 1, unmatched_rows: 0 },
          vwap_legs: { 'foreign_ex_dealer.buy': flows.foreign_ex_dealer.buy_ntd },
          input_raw_sha256: {},
        },
      }),
    )

    const priceRow = row(priceDate, market, unpublishedInstitutionalFlows(), marketIndex + 2)
    rows.push(priceRow)
    sourceEvidence.push(
      evidence(t, {
        date: priceDate,
        market,
        role: 'index_primary',
        endpoint: `${market} index primary`,
        raw: market === 'twse'
          ? { date: priceDate, market, role: 'index_primary', tables: [{ title: '價格指數(臺灣證券交易所)', fields: ['指數', '收盤指數', '漲跌(+/-)', '漲跌點數'], data: [['發行量加權股價指數', String(priceRow.index_close), '+', String(priceRow.index_change_pts)]] }] }
          : { date: priceDate, market, role: 'index_primary', tables: [{ fields: ['收市指數', '指數漲跌'], data: [[String(priceRow.index_close), String(priceRow.index_change_pts)]] }] },
      }),
      evidence(t, {
        date: priceDate,
        market,
        role: 'index_cross',
        endpoint: `${market} index cross`,
        raw: { date: priceDate, market, role: 'index_cross', index_close: priceRow.index_close },
      }),
    )
  }
  rows.sort((a, b) => a.date.localeCompare(b.date) || a.market.localeCompare(b.market))
  return {
    schema_version: 'market-pack/v1',
    episode: 99,
    baseline_date: '2026-08-19',
    session_dates: [institutionalDate, priceDate],
    as_of: priceDate,
    fetched_at: '2026-08-21 16:00:00',
    rows,
    source_evidence: sourceEvidence,
    validation: {
      overall: 'PENDING_CHECKER',
      date_coverage: '2 個交易日',
      index_crosscheck: 'pending-checker',
      breadth_reconciliation: 'pending-checker',
      flow_identities: 'pending-checker',
      flow_crosscheck: 'pending-checker',
      errors: [],
    },
    extensions: {
      recording_freshness: {
        price_as_of: priceDate,
        institutional_as_of: institutionalDate,
        is_fallback: true,
        fallback_reason: '2026-08-21 TWSE T86 尚未發布',
      },
    },
  }
}

function runChecker(pack, args = ['--profile', 'recording']) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'recording-pack-check-'))
  const file = path.join(root, 'pack.json')
  fs.writeFileSync(file, `${JSON.stringify(pack, null, 2)}\n`)
  const child = spawnSync(process.execPath, [CHECKER, '--pack', file, ...args], {
    cwd: path.resolve(import.meta.dirname, '..'),
    encoding: 'utf8',
  })
  fs.rmSync(root, { recursive: true, force: true })
  return child
}

function installCollectorFixture(root) {
  const podcastDir = path.join(root, 'podcast')
  const toolsDir = path.join(podcastDir, 'tools')
  const libDir = path.join(toolsDir, 'lib')
  const dataDir = path.join(podcastDir, 'data')
  const cacheDir = path.join(podcastDir, '.cache/official')
  fs.mkdirSync(libDir, { recursive: true })
  fs.mkdirSync(dataDir, { recursive: true })
  fs.mkdirSync(cacheDir, { recursive: true })
  fs.copyFileSync(COLLECTOR, path.join(toolsDir, 'collect-market-pack.mjs'))
  // 影子樹整包複製 lib（不含測試）：寫死清單每加一個 import 就漂一次
  // （official-vm-transport、market-closure 先後漏掉，CLI 一啟動就 ERR_MODULE_NOT_FOUND）。
  for (const name of fs.readdirSync(path.join(import.meta.dirname, 'lib')).filter((file) => (file.endsWith('.mjs') || file.endsWith('.json')) && !file.endsWith('.test.mjs'))) {
    fs.copyFileSync(path.join(import.meta.dirname, 'lib', name), path.join(libDir, name))
  }
  fs.copyFileSync(
    path.resolve(import.meta.dirname, '../data/ordinary-share-rule.json'),
    path.join(dataDir, 'ordinary-share-rule.json'),
  )
  fs.copyFileSync(
    path.resolve(import.meta.dirname, '../data/official-empty-means-zero-fields.json'),
    path.join(dataDir, 'official-empty-means-zero-fields.json'),
  )

  const cache = (name, value) => fs.writeFileSync(path.join(cacheDir, `${name}.json`), JSON.stringify(value))
  cache('tpex_master', [{ SecuritiesCompanyCode: '1234', SecuritiesIndustryCode: '01' }])

  const t86Fields = [
    '證券代號',
    '外陸資買進股數(不含外資自營商)', '外陸資賣出股數(不含外資自營商)',
    '外資自營商買進股數', '外資自營商賣出股數',
    '投信買進股數', '投信賣出股數',
    '自營商買進股數(自行買賣)', '自營商賣出股數(自行買賣)',
    '自營商買進股數(避險)', '自營商賣出股數(避險)',
  ]
  const tpexDetailFields = [
    '代號', '名稱',
    '買進股數', '賣出股數', '買賣超股數',
    '買進股數', '賣出股數', '買賣超股數',
    '買進股數', '賣出股數', '買賣超股數',
    '買進股數', '賣出股數', '買賣超股數',
    '買進股數', '賣出股數', '買賣超股數',
    '買進股數', '賣出股數', '買賣超股數',
    '買進股數', '賣出股數', '買賣超股數',
    '三大法人買賣超股數合計',
  ]
  const bfi = {
    stat: 'OK',
    fields: ['單位名稱', '買進金額', '賣出金額', '買賣差額'],
    data: [
      ['自營商(自行買賣)', 300, 100],
      ['自營商(避險)', 200, 150],
      ['投信', 400, 200],
      ['外資及陸資(不含外資自營商)', 1000, 600],
      ['外資自營商', 50, 50],
    ],
  }
  const tpexInstitutional = {
    tables: [{
      fields: ['單位名稱', '買進金額', '賣出金額', '買賣超(元)'],
      data: [
        ['自營商(自行買賣)', 300, 100],
        ['自營商(避險)', 200, 150],
        ['投信', 400, 200],
        ['外資及陸資(不含自營商)', 1000, 600],
        ['外資自營商', 50, 50],
      ],
    }],
  }
  for (const iso of ['2026-08-14', '2026-08-17']) {
    const compact = iso.replaceAll('-', '')
    const [, month, day] = iso.split('-')
    const roc = `115/${month}/${day}`
    const close = iso.endsWith('14') ? 25000 : 25100
    cache(`mi_${compact}`, {
      stat: 'OK',
      tables: [
        {
          title: '價格指數(臺灣證券交易所)',
          fields: ['指數', '收盤指數', '漲跌(+/-)', '漲跌點數'],
          data: [['發行量加權股價指數', close, 'red', 10]],
        },
        {
          title: '漲跌證券數合計',
          fields: ['漲跌證券數', '股票'],
          data: [['上漲(漲停)', '5(1)'], ['下跌(跌停)', '3(1)'], ['持平', '2'], ['未成交', '0'], ['無比價', '0']],
        },
        {
          title: '每日收盤行情',
          fields: ['證券代號', '成交股數', '成交金額'],
          data: [['1234', 100, 10000]],
        },
      ],
    })
    cache(`fmtqik_${compact}`, {
      fields: ['日期', '成交金額', '發行量加權股價指數'],
      data: [[roc, 1_000_000, close]],
    })
    cache(`bfi_${compact}`, bfi)
    cache(`t86_${compact}`, iso.endsWith('17')
      ? { stat: 'OK', fields: [], data: [] }
      : { stat: 'OK', fields: t86Fields, data: [['1234', 10, 4, 1, 1, 3, 1, 2, 1, 1, 1]] })
    cache(`tpex_hl_${compact}`, {
      tables: [{
        fields: ['上櫃家數', '上漲家數', '下跌家數', '平盤家數', '未成交(含暫停交易)家數', '收市指數', '指數漲跌', '本日總成交值(佰萬元)', '漲停家數', '跌停家數'],
        data: [[1, 1, 0, 0, 0, 250, 1, 10, 0, 0]],
      }],
    })
    cache(`tpex_q_${compact}`, {
      tables: [{
        fields: ['代號', '收盤', '漲跌', '成交股數', '成交金額'],
        data: [['1234', 100, 1, 100, 10000]],
      }],
    })
    cache(`tpex_index_${compact}`, {
      tables: [{ title: '日成交量值指數', fields: ['日期', '櫃買指數'], data: [[roc, 250]] }],
    })
    cache(`tpex_insti_${compact}`, tpexInstitutional)
    cache(`tpex_detail_${compact}`, {
      tables: [{
        title: '三大法人買賣明細',
        fields: tpexDetailFields,
        data: [['1234', '測試', 10, 4, 6, 1, 1, 0, 11, 5, 6, 3, 1, 2, 2, 1, 1, 1, 1, 0, 3, 2, 1, 9]],
      }],
    })
  }
  return { podcastDir, collector: path.join(toolsDir, 'collect-market-pack.mjs') }
}

test('T86 未發布時 recording 保留價格 draft；標準模式仍 fail-closed', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'recording-pack-draft-'))
  cleanupDir(t, root)
  const missing = { stat: 'OK', fields: [], data: [] }
  const state = t86PublicationState(missing, { recording: true })
  assert.equal(state.published, false)
  assert.match(state.fallback_reason, /價格層保留/)
  assert.throws(() => t86PublicationState(missing), /T86 個股法人尚未發布/)

  const sessions = ['2026-08-20', '2026-08-21']
  const pack = {
    as_of: sessions.at(-1),
    rows: [row(sessions.at(-1), 'twse', unpublishedInstitutionalFlows())],
    extensions: { recording_freshness: buildRecordingFreshness(sessions, [{ date: sessions.at(-1), reason: state.fallback_reason }]) },
  }
  const draft = writeMarketPackDraft({ outDir: root, pack, recording: true })
  assert.equal(path.basename(draft), 'recording-market-pack.draft.json')
  const written = JSON.parse(fs.readFileSync(draft, 'utf8'))
  assert.equal(written.as_of, '2026-08-21')
  assert.equal(written.extensions.recording_freshness.institutional_as_of, '2026-08-20')
  assert.ok(ACTORS.every((actor) => written.rows[0].institutional_flows[actor].data_status === 'not_published'))
})

test('collect-market-pack CLI：最新 T86 缺時 recording 仍落 price-ready draft，未加 flag 則不產出', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'recording-pack-collector-'))
  cleanupDir(t, root)
  const fixture = installCollectorFixture(root)
  const recordingOut = path.join(root, 'recording-out')
  const common = [
    fixture.collector,
    '--episode', 'ep99',
    '--sessions', '2026-08-14,2026-08-17',
  ]
  const recording = spawnSync(process.execPath, [...common, '--out', recordingOut, '--recording'], {
    cwd: fixture.podcastDir,
    encoding: 'utf8',
  })
  assert.equal(recording.status, 0, recording.stderr || recording.stdout)
  const draftFile = path.join(recordingOut, 'recording-market-pack.draft.json')
  assert.equal(fs.existsSync(draftFile), true)
  const pack = JSON.parse(fs.readFileSync(draftFile, 'utf8'))
  assert.equal(pack.as_of, '2026-08-17')
  assert.deepEqual(pack.extensions.recording_freshness, {
    price_as_of: '2026-08-17',
    institutional_as_of: '2026-08-14',
    is_fallback: true,
    fallback_reason: pack.extensions.recording_freshness.fallback_reason,
  })
  assert.match(pack.extensions.recording_freshness.fallback_reason, /T86 個股法人尚未發布/u)
  assert.ok(pack.rows.filter((item) => item.date === '2026-08-17').every((item) =>
    ACTORS.every((actor) => item.institutional_flows[actor].data_status === 'not_published')))
  assert.ok(pack.rows.filter((item) => item.date === '2026-08-14').every((item) =>
    ACTORS.every((actor) => item.institutional_flows[actor].data_status === 'published')))

  const standardOut = path.join(root, 'standard-out')
  const standard = spawnSync(process.execPath, [...common, '--out', standardOut], {
    cwd: fixture.podcastDir,
    encoding: 'utf8',
  })
  assert.notEqual(standard.status, 0, standard.stderr || standard.stdout)
  assert.match(`${standard.stdout}${standard.stderr}`, /T86 個股法人尚未發布/u)
  assert.equal(fs.existsSync(path.join(standardOut, 'market-pack.draft.json')), false)
})

test('late-start 錄音優先指定 fallback date：即使 T86 已有 cache 也不吃當日法人，標準 recording 仍可讀完整日', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'recording-pack-priority-'))
  cleanupDir(t, root)
  const fixture = installCollectorFixture(root)
  const cacheDir = path.join(fixture.podcastDir, '.cache', 'official')
  // 把最新日改成「已發布」：若 collector 有讀 T86，就會變成非 fallback，
  // 因此這是 no-request 的程式外 witness，不是只 grep source。
  fs.copyFileSync(
    path.join(cacheDir, 't86_20260814.json'),
    path.join(cacheDir, 't86_20260817.json'),
  )

  const common = [
    fixture.collector,
    '--episode', 'ep99',
    '--sessions', '2026-08-14,2026-08-17',
    '--recording',
  ]
  const priorityOut = path.join(root, 'priority-out')
  const priority = spawnSync(process.execPath, [
    ...common,
    '--recording-institutional-fallback-date', '2026-08-17',
    '--out', priorityOut,
  ], { cwd: fixture.podcastDir, encoding: 'utf8' })
  assert.equal(priority.status, 0, priority.stderr || priority.stdout)
  const priorityPack = JSON.parse(fs.readFileSync(
    path.join(priorityOut, 'recording-market-pack.draft.json'),
    'utf8',
  ))
  assert.deepEqual(priorityPack.extensions.recording_freshness, {
    price_as_of: '2026-08-17',
    institutional_as_of: '2026-08-14',
    is_fallback: true,
    fallback_reason: priorityPack.extensions.recording_freshness.fallback_reason,
  })
  assert.match(priorityPack.extensions.recording_freshness.fallback_reason, /未請求當日 TWSE T86／BFI82U 與 TPEx 法人端點/u)
  assert.equal(priorityPack.source_evidence.some((item) => (
    item.returned_date === '2026-08-17' && ['flow_primary', 'flow_cross'].includes(item.role)
  )), false)

  const standardOut = path.join(root, 'standard-recording-out')
  const standard = spawnSync(process.execPath, [...common, '--out', standardOut], {
    cwd: fixture.podcastDir,
    encoding: 'utf8',
  })
  assert.equal(standard.status, 0, standard.stderr || standard.stdout)
  const standardPack = JSON.parse(fs.readFileSync(
    path.join(standardOut, 'recording-market-pack.draft.json'),
    'utf8',
  ))
  assert.equal(standardPack.extensions.recording_freshness.is_fallback, false)
  assert.equal(standardPack.extensions.recording_freshness.institutional_as_of, '2026-08-17')
  assert.equal(standardPack.source_evidence.some((item) => (
    item.returned_date === '2026-08-17' && item.role === 'flow_primary'
  )), true)
})

test('full release pack 不得傳 recording institutional fallback date', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'recording-pack-full-reject-'))
  cleanupDir(t, root)
  const fixture = installCollectorFixture(root)
  const child = spawnSync(process.execPath, [
    fixture.collector,
    '--episode', 'ep99',
    '--sessions', '2026-08-14,2026-08-17',
    '--recording-institutional-fallback-date', '2026-08-17',
    '--out', path.join(root, 'out'),
  ], { cwd: fixture.podcastDir, encoding: 'utf8' })
  assert.equal(child.status, 2, child.stderr || child.stdout)
  assert.match(`${child.stdout}${child.stderr}`, /full release pack 不得放寬法人資料/u)
})

test('recording checker 對價格新鮮、法人落後一天回 PASS 並印 REVIEW_REQUIRED', (t) => {
  const pack = makeRecordingPack(t)
  const child = runChecker(pack)
  assert.equal(child.status, 0, child.stderr || child.stdout)
  assert.match(child.stdout, /PASS/u)
  assert.match(child.stdout, /REVIEW_REQUIRED recording_freshness price_as_of=2026-08-21 institutional_as_of=2026-08-20/u)
})

test('偽造 institutional_as_of 等於 price_as_of 必須變紅', (t) => {
  const pack = makeRecordingPack(t)
  pack.extensions.recording_freshness.institutional_as_of = pack.extensions.recording_freshness.price_as_of
  const child = runChecker(pack)
  assert.notEqual(child.status, 0, child.stderr || child.stdout)
  assert.match(`${child.stdout}${child.stderr}`, /不得把 price_as_of 偽裝成法人已發布/u)
})

test('recording checker 不接受尚無真實收盤 row 的 Friday as_of', (t) => {
  const pack = makeRecordingPack(t)
  pack.extensions.recording_freshness.price_as_of = '2026-08-28'
  const child = runChecker(pack)
  assert.notEqual(child.status, 0, child.stderr || child.stdout)
  assert.match(`${child.stdout}${child.stderr}`, /不得把尚無收盤 row 的星期五寫成 as_of/u)
})

test('fallback pack 不加 recording profile 時維持 all-or-nothing', (t) => {
  const pack = makeRecordingPack(t)
  const child = runChecker(pack, [])
  assert.notEqual(child.status, 0, child.stderr || child.stdout)
  assert.match(`${child.stdout}${child.stderr}`, /非 recording profile 維持 all-or-nothing/u)
})

test('promote recording-market-pack 使用 process.execPath，PATH 沒有 node 仍可 atomic rename', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'recording-pack-promote-'))
  cleanupDir(t, root)
  const toolsDir = path.join(root, 'tools')
  const episodeDir = path.join(root, 'ep99')
  fs.mkdirSync(toolsDir, { recursive: true })
  fs.mkdirSync(episodeDir, { recursive: true })
  fs.copyFileSync(PROMOTER, path.join(toolsDir, 'promote-draft.mjs'))
  fs.writeFileSync(path.join(toolsDir, 'check-market-pack.mjs'), `
if (!process.argv.includes('--profile') || !process.argv.includes('recording')) process.exit(9)
console.log('PASS stub')
console.log('REVIEW_REQUIRED stub')
`)
  fs.writeFileSync(path.join(episodeDir, 'recording-market-pack.draft.json'), '{}\n')

  const child = spawnSync(process.execPath, [
    path.join(toolsDir, 'promote-draft.mjs'),
    'ep99',
    'recording-market-pack',
  ], {
    cwd: root,
    encoding: 'utf8',
    env: { ...process.env, PATH: '/definitely-no-node-here' },
  })
  assert.equal(child.status, 0, child.stderr || child.stdout)
  assert.match(child.stdout, /REVIEW_REQUIRED stub/u)
  assert.equal(fs.existsSync(path.join(episodeDir, 'recording-market-pack.draft.json')), false)
  assert.equal(fs.existsSync(path.join(episodeDir, 'recording-market-pack.json')), true)
})

for (const [label, packs, expected] of [
  ['只有 recording-market-pack.json（JP-30 當日 T86 fallback）', ['recording-market-pack.json'], 'recording-market-pack.json'],
  ['兩份都在時完整 market-pack.json 優先', ['market-pack.json', 'recording-market-pack.json'], 'market-pack.json'],
  ['兩份都不在時不接錨（維持原行為）', [], null],
]) {
  test(`promote sector-board 族群榜錨：${label}`, (t) => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'board-promote-anchor-'))
    cleanupDir(t, root)
    const toolsDir = path.join(root, 'tools')
    const episodeDir = path.join(root, 'ep99')
    fs.mkdirSync(toolsDir, { recursive: true })
    fs.mkdirSync(episodeDir, { recursive: true })
    fs.copyFileSync(PROMOTER, path.join(toolsDir, 'promote-draft.mjs'))
    fs.writeFileSync(path.join(toolsDir, 'check-sector-board.mjs'), `
import fs from 'node:fs'
fs.writeFileSync(${JSON.stringify(path.join(root, 'checker-args.json'))}, JSON.stringify(process.argv.slice(2)))
console.log('PASS stub')
`)
    for (const name of packs) fs.writeFileSync(path.join(episodeDir, name), '{}\n')
    fs.writeFileSync(path.join(episodeDir, 'sector-board.draft.json'), '{}\n')
    const child = spawnSync(process.execPath, [path.join(toolsDir, 'promote-draft.mjs'), 'ep99', 'sector-board'], { cwd: root, encoding: 'utf8' })
    assert.equal(child.status, 0, child.stderr || child.stdout)
    const args = JSON.parse(fs.readFileSync(path.join(root, 'checker-args.json'), 'utf8'))
    const anchorIndex = args.indexOf('--market-pack')
    assert.equal(anchorIndex === -1 ? null : path.basename(args[anchorIndex + 1]), expected)
    assert.equal(fs.existsSync(path.join(episodeDir, 'sector-board.json')), true)
  })
}

test('JP-83 1：TPEx highlight 官方「查無資料，請重新輸入日期查詢。」須輸出 TPEX_NOT_PUBLISHED', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'jp83-hl-nodata-'))
  cleanupDir(t, root)
  const fixture = installCollectorFixture(root)
  const cacheDir = path.join(fixture.podcastDir, '.cache/official')
  // 讓 2026-08-17 的 T86 已發布，才測得到 collectTpex 對 highlight 原文的判定。
  fs.writeFileSync(path.join(cacheDir, 't86_20260817.json'), fs.readFileSync(path.join(cacheDir, 't86_20260814.json')))
  // 使用固定歷史交易日搭配 JCV_POSTCLOSE_DATE，避免 CI 在台北 15:00 前觸發盤中擋件。
  fs.writeFileSync(
    path.join(cacheDir, 'tpex_hl_20260817.json'),
    JSON.stringify({ date: '20260817', stat: '查無資料，請重新輸入日期查詢。' }),
  )
  const { child, outDir } = runOfflineMarketPack(fixture, root)
  assert.equal(child.status, 1, child.stdout + child.stderr)
  assert.match(child.stderr, /^MARKET_PACK_FAILURE TPEX_NOT_PUBLISHED 2026-08-17$/m, child.stderr)
  assert.equal(fs.existsSync(path.join(outDir, 'market-pack.draft.json')), false)
})

function runOfflineMarketPack(fixture, root, { postcloseDate = '2026-08-17', extraEnv = {} } = {}) {
  const outDir = path.join(root, 'out')
  const env = { ...process.env, PODCAST_OFFICIAL_OFFLINE: '1', ...extraEnv }
  if (postcloseDate === null) delete env.JCV_POSTCLOSE_DATE
  else env.JCV_POSTCLOSE_DATE = postcloseDate
  const child = spawnSync(process.execPath, [
    fixture.collector,
    '--episode', 'ep99',
    '--sessions', '2026-08-14,2026-08-17',
    '--out', outDir,
  ], { cwd: fixture.podcastDir, encoding: 'utf8', env })
  return { child, outDir }
}

for (const [label, payload, targetFile, postcloseDate] of [
  ['別的錯誤 stat', { date: '20260817', stat: '系統錯誤，請稍後再試' }, 'tpex_hl_20260817.json', '2026-08-17'],
  ['未來日期 stat', { date: '20260817', stat: '查詢日期大於今日，請重新查詢!' }, 'tpex_hl_20260817.json', '2026-08-17'],
  ['查無資料但日期是別天', { date: '20260816', stat: '查無資料，請重新輸入日期查詢。' }, 'tpex_hl_20260817.json', '2026-08-17'],
  ['欄位消失（空物件）', {}, 'tpex_hl_20260817.json', '2026-08-17'],
  ['tables 格式不對（缺 data 陣列）', { tables: [{}] }, 'tpex_hl_20260817.json', '2026-08-17'],
  ['空 tables 陣列無查無資料 stat', { tables: [] }, 'tpex_hl_20260817.json', '2026-08-17'],
  ['系統錯誤 stat 搭空表', { date: '20260817', stat: '系統錯誤', tables: [{ data: [] }] }, 'tpex_hl_20260817.json', '2026-08-17'],
  ['歷史日期缺資料（有 JCV_POSTCLOSE_DATE）', { date: '20260814', stat: '查無資料，請重新輸入日期查詢。' }, 'tpex_hl_20260814.json', '2026-08-17'],
  ['歷史日期缺資料（無 JCV_POSTCLOSE_DATE）', { date: '20260814', stat: '查無資料，請重新輸入日期查詢。' }, 'tpex_hl_20260814.json', null],
]) {
  test(`JP-83 3 反例：${label} 須維持 UNPAIRED`, (t) => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'jp83-neg-'))
    cleanupDir(t, root)
    const fixture = installCollectorFixture(root)
    const cacheDir = path.join(fixture.podcastDir, '.cache/official')
    fs.writeFileSync(path.join(cacheDir, 't86_20260817.json'), fs.readFileSync(path.join(cacheDir, 't86_20260814.json')))
    fs.writeFileSync(path.join(cacheDir, targetFile), JSON.stringify(payload))
    const { child, outDir } = runOfflineMarketPack(fixture, root, { postcloseDate })
    assert.equal(child.status, 1, child.stdout + child.stderr)
    assert.match(child.stderr, /^MARKET_PACK_FAILURE UNPAIRED$/m, child.stderr)
    assert.doesNotMatch(child.stderr, /TPEX_NOT_PUBLISHED/, child.stderr)
    if (typeof payload.stat === 'string') {
      assert.match(child.stderr, new RegExp(payload.stat), child.stderr)
    }
    assert.equal(fs.existsSync(path.join(outDir, 'market-pack.draft.json')), false)
  })
}

test('JP-83 4：highlight 已有資料、dailyQuotes 當日明確空表 → TPEX_NOT_PUBLISHED；歷史日期與錯日擋下', (t) => {
  const emptyDailyQuotes = (compact, roc) => ({
    date: compact,
    tables: [{
      title: '上櫃股票行情',
      subtitle: '上櫃家數: 0家',
      date: roc,
      listedCompanies: '0',
      totalTradingAmount: '0',
      data: [],
    }],
  })
  {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'jp83-dq-today-'))
    cleanupDir(t, root)
    const fixture = installCollectorFixture(root)
    const cacheDir = path.join(fixture.podcastDir, '.cache/official')
    fs.writeFileSync(path.join(cacheDir, 't86_20260817.json'), fs.readFileSync(path.join(cacheDir, 't86_20260814.json')))
    fs.writeFileSync(
      path.join(cacheDir, 'tpex_q_20260817.json'),
      JSON.stringify(emptyDailyQuotes('20260817', '115/08/17')),
    )
    const { child } = runOfflineMarketPack(fixture, root)
    assert.equal(child.status, 1, child.stdout + child.stderr)
    assert.match(child.stderr, /^MARKET_PACK_FAILURE TPEX_NOT_PUBLISHED 2026-08-17$/m, child.stderr)
  }
  {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'jp83-dq-hist-'))
    cleanupDir(t, root)
    const fixture = installCollectorFixture(root)
    const cacheDir = path.join(fixture.podcastDir, '.cache/official')
    fs.writeFileSync(path.join(cacheDir, 't86_20260817.json'), fs.readFileSync(path.join(cacheDir, 't86_20260814.json')))
    fs.writeFileSync(
      path.join(cacheDir, 'tpex_q_20260814.json'),
      JSON.stringify(emptyDailyQuotes('20260814', '115/08/14')),
    )
    const { child } = runOfflineMarketPack(fixture, root)
    assert.equal(child.status, 1, child.stdout + child.stderr)
    assert.doesNotMatch(child.stderr, /TPEX_NOT_PUBLISHED/, child.stderr)
    assert.match(child.stderr, /缺 dailyQuotes/, child.stderr)
  }
  {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'jp83-dq-wrongdate-'))
    cleanupDir(t, root)
    const fixture = installCollectorFixture(root)
    const cacheDir = path.join(fixture.podcastDir, '.cache/official')
    fs.writeFileSync(path.join(cacheDir, 't86_20260817.json'), fs.readFileSync(path.join(cacheDir, 't86_20260814.json')))
    fs.writeFileSync(
      path.join(cacheDir, 'tpex_q_20260817.json'),
      JSON.stringify(emptyDailyQuotes('20260817', '115/08/16')),
    )
    const { child } = runOfflineMarketPack(fixture, root)
    assert.equal(child.status, 1, child.stdout + child.stderr)
    assert.doesNotMatch(child.stderr, /TPEX_NOT_PUBLISHED/, child.stderr)
    assert.match(child.stderr, /缺 dailyQuotes/, child.stderr)
  }
})

test('JP-83 同類端點：tradingIndex 缺當日列、insti/summary 空表、insti/dailyTrade 空表、TWSE MI_INDEX 標點與未來訊息', (t) => {
  // 1) tradingIndex 月表只有更早日期 → 當日重試；歷史日期照丟錯
  {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'jp83-ti-today-'))
    cleanupDir(t, root)
    const fixture = installCollectorFixture(root)
    const cacheDir = path.join(fixture.podcastDir, '.cache/official')
    fs.writeFileSync(path.join(cacheDir, 't86_20260817.json'), fs.readFileSync(path.join(cacheDir, 't86_20260814.json')))
    fs.writeFileSync(
      path.join(cacheDir, 'tpex_index_20260817.json'),
      JSON.stringify({ tables: [{ title: '日成交量值指數', fields: ['日期', '櫃買指數'], data: [['115/08/14', 250]] }] }),
    )
    const { child } = runOfflineMarketPack(fixture, root)
    assert.equal(child.status, 1, child.stdout + child.stderr)
    assert.match(child.stderr, /^MARKET_PACK_FAILURE TPEX_NOT_PUBLISHED 2026-08-17$/m, child.stderr)
  }
  {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'jp83-ti-hist-'))
    cleanupDir(t, root)
    const fixture = installCollectorFixture(root)
    fs.writeFileSync(
      path.join(fixture.podcastDir, '.cache/official/tpex_index_20260814.json'),
      JSON.stringify({ tables: [{ title: '日成交量值指數', fields: ['日期', '櫃買指數'], data: [['115/08/13', 249]] }] }),
    )
    const { child } = runOfflineMarketPack(fixture, root)
    assert.equal(child.status, 1, child.stdout + child.stderr)
    assert.doesNotMatch(child.stderr, /TPEX_NOT_PUBLISHED/, child.stderr)
    assert.match(child.stderr, /tradingIndex 月表找不到目標交易日/, child.stderr)
  }
  // 2) insti/summary 當日空表 → 重試；錯日不重試（錯日空表由 collector 直接擋下，不標成 TPEX_NOT_PUBLISHED）
  const emptyInstiSummary = (roc) => ({
    tables: [{ title: '', subtitle: '', date: roc, fields: ['單位名稱', '買進金額(元)', '賣出金額(元)', '買賣超(元)'], data: [] }],
  })
  {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'jp83-ins-today-'))
    cleanupDir(t, root)
    const fixture = installCollectorFixture(root)
    const cacheDir = path.join(fixture.podcastDir, '.cache/official')
    fs.writeFileSync(path.join(cacheDir, 't86_20260817.json'), fs.readFileSync(path.join(cacheDir, 't86_20260814.json')))
    fs.writeFileSync(path.join(cacheDir, 'tpex_insti_20260817.json'), JSON.stringify(emptyInstiSummary('115/08/17')))
    const { child } = runOfflineMarketPack(fixture, root)
    assert.equal(child.status, 1, child.stdout + child.stderr)
    assert.match(child.stderr, /^MARKET_PACK_FAILURE TPEX_NOT_PUBLISHED 2026-08-17$/m, child.stderr)
  }
  {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'jp83-ins-wrongdate-'))
    cleanupDir(t, root)
    const fixture = installCollectorFixture(root)
    const cacheDir = path.join(fixture.podcastDir, '.cache/official')
    fs.writeFileSync(path.join(cacheDir, 't86_20260817.json'), fs.readFileSync(path.join(cacheDir, 't86_20260814.json')))
    fs.writeFileSync(path.join(cacheDir, 'tpex_insti_20260817.json'), JSON.stringify(emptyInstiSummary('115/08/16')))
    const { child, outDir } = runOfflineMarketPack(fixture, root)
    assert.equal(child.status, 1, child.stdout + child.stderr)
    assert.doesNotMatch(child.stderr, /TPEX_NOT_PUBLISHED/, child.stderr)
    assert.doesNotMatch(child.stderr, /尚未發布/, child.stderr)
    assert.match(child.stderr, /抓取失敗/, child.stderr)
    assert.equal(fs.existsSync(path.join(outDir, 'market-pack.draft.json')), false)
  }
  // 3) insti/dailyTrade 當日兩張表空表（第二張是 {}）→ 重試；錯日、全空物件、缺 data 陣列擋下不重試
  {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'jp83-detail-today-'))
    cleanupDir(t, root)
    const fixture = installCollectorFixture(root)
    const cacheDir = path.join(fixture.podcastDir, '.cache/official')
    fs.writeFileSync(path.join(cacheDir, 't86_20260817.json'), fs.readFileSync(path.join(cacheDir, 't86_20260814.json')))
    fs.writeFileSync(
      path.join(cacheDir, 'tpex_detail_20260817.json'),
      JSON.stringify({
        date: '20260817',
        stat: 'ok',
        tables: [{ title: '三大法人買賣明細', date: '115/08/17', fields: ['代號', '名稱'], data: [] }, {}],
      }),
    )
    const { child } = runOfflineMarketPack(fixture, root)
    assert.equal(child.status, 1, child.stdout + child.stderr)
    assert.match(child.stderr, /^MARKET_PACK_FAILURE TPEX_NOT_PUBLISHED 2026-08-17$/m, child.stderr)
  }
  for (const [label, payload] of [
    ['錯日', { date: '20260817', tables: [{ title: '三大法人買賣明細', date: '115/08/16', data: [] }] }],
    ['全空物件', { date: '20260817', stat: 'ok', tables: [{}, {}] }],
    ['缺 data 陣列', { date: '20260817', stat: 'ok', tables: [{ title: '三大法人買賣明細', fields: ['代號', '名稱'] }] }],
  ]) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'jp83-detail-neg-'))
    cleanupDir(t, root)
    const fixture = installCollectorFixture(root)
    const cacheDir = path.join(fixture.podcastDir, '.cache/official')
    fs.writeFileSync(path.join(cacheDir, 't86_20260817.json'), fs.readFileSync(path.join(cacheDir, 't86_20260814.json')))
    fs.writeFileSync(path.join(cacheDir, 'tpex_detail_20260817.json'), JSON.stringify(payload))
    const { child } = runOfflineMarketPack(fixture, root)
    assert.equal(child.status, 1, `${label}: ${child.stdout}${child.stderr}`)
    assert.doesNotMatch(child.stderr, /TPEX_NOT_PUBLISHED/, `${label}: ${child.stderr}`)
    assert.match(child.stderr, /24 欄/, `${label}: ${child.stderr}`)
  }
  // 4) TWSE MI_INDEX 全形驚嘆號 → TWSE_NOT_PUBLISHED；未來日期訊息不重試
  {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'jp83-twse-punct-'))
    cleanupDir(t, root)
    const fixture = installCollectorFixture(root)
    fs.writeFileSync(
      path.join(fixture.podcastDir, '.cache/official/mi_20260817.json'),
      JSON.stringify({ stat: '很抱歉，沒有符合條件的資料！' }),
    )
    const { child } = runOfflineMarketPack(fixture, root)
    assert.equal(child.status, 1, child.stdout + child.stderr)
    assert.match(child.stderr, /^MARKET_PACK_FAILURE TWSE_NOT_PUBLISHED 2026-08-17$/m, child.stderr)
  }
  {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'jp83-twse-future-'))
    cleanupDir(t, root)
    const fixture = installCollectorFixture(root)
    fs.writeFileSync(
      path.join(fixture.podcastDir, '.cache/official/mi_20260817.json'),
      JSON.stringify({ stat: '查詢日期大於今日，請重新查詢!' }),
    )
    const { child, outDir } = runOfflineMarketPack(fixture, root)
    // 2026-08-17 === postcloseDate（非未來日期）且訊息不在 TWSE_NOT_PUBLISHED 內：必須擋下，不得當非交易日略過。
    assert.equal(child.status, 1, child.stdout + child.stderr)
    assert.doesNotMatch(child.stderr, /TWSE_NOT_PUBLISHED/, child.stderr)
    assert.match(child.stderr, /2026-08-17 TWSE MI_INDEX 沒有資料，休市表也沒登記/, child.stderr)
    assert.match(child.stderr, /如果是臨時停市，請先登記休市表/, child.stderr)
    assert.equal(fs.existsSync(path.join(outDir, 'market-pack.draft.json')), false)
  }
})

function runSectorBoardOffline(t, { miEnd, dqEnd }) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'jp83-sector-'))
  cleanupDir(t, root)
  const fixture = installCollectorFixture(root)
  const toolsDir = path.join(fixture.podcastDir, 'tools')
  const epDir = path.join(fixture.podcastDir, 'ep99')
  const cacheDir = path.join(fixture.podcastDir, '.cache/official')
  fs.copyFileSync(path.join(import.meta.dirname, 'collect-sector-board.mjs'), path.join(toolsDir, 'collect-sector-board.mjs'))
  fs.mkdirSync(epDir, { recursive: true })
  fs.writeFileSync(path.join(epDir, 'market-pack.json'), JSON.stringify({
    episode: 99,
    baseline_date: '2026-08-14',
    session_dates: ['2026-08-17'],
    as_of: '2026-08-17',
    source_evidence: [],
  }))
  fs.writeFileSync(
    path.join(cacheDir, 'mi_20260814.json'),
    JSON.stringify({
      stat: 'OK',
      tables: [{ title: '每日收盤行情', fields: ['證券代號', '證券名稱', '收盤價', '成交金額'], data: [['1234', '測試', 100, 10000]] }],
    }),
  )
  fs.writeFileSync(
    path.join(cacheDir, 'mi_20260817.json'),
    JSON.stringify(miEnd ?? {
      stat: 'OK',
      tables: [{ title: '每日收盤行情', fields: ['證券代號', '證券名稱', '收盤價', '成交金額'], data: [['1234', '測試', 101, 10000]] }],
    }),
  )
  fs.writeFileSync(
    path.join(cacheDir, 'tpex_q_20260814.json'),
    JSON.stringify({
      tables: [{ fields: ['代號', '名稱', '收盤', '成交金額(元)'], data: [['1234', '測試', 100, 10000]] }],
    }),
  )
  fs.writeFileSync(
    path.join(cacheDir, 'tpex_q_20260817.json'),
    JSON.stringify(dqEnd ?? {
      tables: [{ fields: ['代號', '名稱', '收盤', '成交金額(元)'], data: [['1234', '測試', 101, 10000]] }],
    }),
  )
  return spawnSync(process.execPath, [
    path.join(toolsDir, 'collect-sector-board.mjs'),
    '--episode', 'ep99',
    '--baseline', '2026-08-14',
    '--end', '2026-08-17',
    '--out', epDir,
  ], {
    cwd: fixture.podcastDir,
    encoding: 'utf8',
    env: { ...process.env, PODCAST_OFFICIAL_OFFLINE: '1', JCV_POSTCLOSE_DATE: '2026-08-17' },
  })
}

for (const [label, overrides, shouldRetry] of [
  ['TPEx dailyQuotes 查無資料訊息', { dqEnd: { date: '20260817', stat: '查無資料，請重新輸入日期查詢。' } }, true],
  ['TPEx dailyQuotes 當日空表', { dqEnd: { date: '20260817', tables: [{ title: '上櫃股票行情', date: '115/08/17', data: [] }] } }, true],
  ['TWSE MI_INDEX 全形驚嘆號', { miEnd: { stat: '很抱歉，沒有符合條件的資料！' } }, true],
  ['TWSE 未來日期訊息', { miEnd: { stat: '查詢日期大於今日，請重新查詢!' } }, false],
  ['TPEx 空 tables 陣列無查無資料 stat', { dqEnd: { tables: [] } }, false],
  ['TPEx 查無資料但日期不符', { dqEnd: { date: '20260816', stat: '查無資料，請重新輸入日期查詢。' } }, false],
  ['TPEx 系統錯誤搭空表', { dqEnd: { date: '20260817', stat: '系統錯誤', tables: [{ data: [] }] } }, false],
]) {
  test(`JP-83 sector-board：${label} → ${shouldRetry ? 'QUOTES_NOT_PUBLISHED' : '擋下不重試'}`, (t) => {
    const child = runSectorBoardOffline(t, overrides)
    assert.equal(child.status, 1, child.stdout + child.stderr)
    if (shouldRetry) {
      assert.match(child.stderr, /^SECTOR_BOARD_FAILURE QUOTES_NOT_PUBLISHED 2026-08-17$/m, child.stderr)
    } else {
      assert.doesNotMatch(child.stderr, /QUOTES_NOT_PUBLISHED/, child.stderr)
      assert.match(child.stderr, /2026-08-17 (?:twse|tpex) 沒有行情資料/, child.stderr)
    }
  })
}

test('JP-83 minor 1：TPEx tradingIndex 真實月初空月表（date 為當月 1 日、stat ok）須重試；上月／錯 stat／他月列照舊拋錯', (t) => {
  for (const [label, payload] of [
    ['有 fields', { date: '20260801', stat: 'ok', tables: [{ title: '日成交量值指數', fields: ['日期', '櫃買指數'], data: [] }] }],
    ['無 fields', { date: '20260801', stat: 'ok', tables: [{ title: '日成交量值指數', data: [] }] }],
  ]) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'jp83-ti-empty-'))
    cleanupDir(t, root)
    const fixture = installCollectorFixture(root)
    const cacheDir = path.join(fixture.podcastDir, '.cache/official')
    fs.writeFileSync(path.join(cacheDir, 't86_20260817.json'), fs.readFileSync(path.join(cacheDir, 't86_20260814.json')))
    fs.writeFileSync(path.join(cacheDir, 'tpex_index_20260817.json'), JSON.stringify(payload))
    const { child } = runOfflineMarketPack(fixture, root)
    assert.equal(child.status, 1, `${label}: ${child.stdout}${child.stderr}`)
    assert.match(child.stderr, /^MARKET_PACK_FAILURE TPEX_NOT_PUBLISHED 2026-08-17$/m, `${label}: ${child.stderr}`)
    assert.match(child.stderr, /tradingIndex 月表尚無當日列/, `${label}: ${child.stderr}`)
  }
  for (const [label, payload] of [
    ['上月 date', { date: '20260701', stat: 'ok', tables: [{ title: '日成交量值指數', fields: ['日期', '櫃買指數'], data: [] }] }],
    ['錯誤 stat 搭空表', { date: '20260801', stat: '系統錯誤', tables: [{ title: '日成交量值指數', fields: ['日期', '櫃買指數'], data: [] }] }],
    ['錯誤 stat 搭前日列', { date: '20260801', stat: '系統錯誤', tables: [{ title: '日成交量值指數', fields: ['日期', '櫃買指數'], data: [['115/08/14', 250]] }] }],
    ['只有上月列', { date: '20260801', stat: 'ok', tables: [{ title: '日成交量值指數', fields: ['日期', '櫃買指數'], data: [['115/07/31', 249]] }] }],
  ]) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'jp83-ti-neg-'))
    cleanupDir(t, root)
    const fixture = installCollectorFixture(root)
    const cacheDir = path.join(fixture.podcastDir, '.cache/official')
    fs.writeFileSync(path.join(cacheDir, 't86_20260817.json'), fs.readFileSync(path.join(cacheDir, 't86_20260814.json')))
    fs.writeFileSync(path.join(cacheDir, 'tpex_index_20260817.json'), JSON.stringify(payload))
    const { child } = runOfflineMarketPack(fixture, root)
    assert.equal(child.status, 1, `${label}: ${child.stdout}${child.stderr}`)
    assert.doesNotMatch(child.stderr, /TPEX_NOT_PUBLISHED/, `${label}: ${child.stderr}`)
    assert.match(child.stderr, /tradingIndex 月表找不到目標交易日/, `${label}: ${child.stderr}`)
  }
})

test('JP-83 minor 4：TWSE FMTQIK 月表缺當日列在當日重試並記 log；歷史／錯 stat／他月仍拋錯', (t) => {
  // 正例 1：當日 FMTQIK 月表格式正常、既有列皆為同月更早日期 → TWSE_NOT_PUBLISHED
  {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'jp83-fmt-today-'))
    cleanupDir(t, root)
    const fixture = installCollectorFixture(root)
    fs.writeFileSync(
      path.join(fixture.podcastDir, '.cache/official/fmtqik_20260817.json'),
      JSON.stringify({ fields: ['日期', '成交金額', '發行量加權股價指數'], data: [['115/08/14', 1_000_000, 25000]] }),
    )
    const { child } = runOfflineMarketPack(fixture, root)
    assert.equal(child.status, 1, child.stdout + child.stderr)
    assert.match(child.stderr, /^MARKET_PACK_FAILURE TWSE_NOT_PUBLISHED 2026-08-17$/m, child.stderr)
    assert.match(child.stderr, /FMTQIK 月表尚無當日列/, child.stderr)
  }
  // 正例 2：月初 FMTQIK 回查無資料（無 fields/data）→ TWSE_NOT_PUBLISHED
  {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'jp83-fmt-empty-'))
    cleanupDir(t, root)
    const fixture = installCollectorFixture(root)
    fs.writeFileSync(
      path.join(fixture.podcastDir, '.cache/official/fmtqik_20260817.json'),
      JSON.stringify({ stat: '很抱歉，沒有符合條件的資料!' }),
    )
    const { child } = runOfflineMarketPack(fixture, root)
    assert.equal(child.status, 1, child.stdout + child.stderr)
    assert.match(child.stderr, /^MARKET_PACK_FAILURE TWSE_NOT_PUBLISHED 2026-08-17$/m, child.stderr)
    assert.match(child.stderr, /FMTQIK 月表尚無當日列/, child.stderr)
  }
  // 反例：歷史缺列、非 OK stat、只有上月列 → 一律拋錯不重試
  for (const [label, targetFile, payload] of [
    ['歷史缺列', 'fmtqik_20260814.json', { fields: ['日期', '成交金額', '發行量加權股價指數'], data: [['115/08/13', 1_000_000, 24900]] }],
    ['非 OK stat', 'fmtqik_20260817.json', { stat: '系統錯誤', fields: ['日期', '成交金額', '發行量加權股價指數'], data: [['115/08/14', 1_000_000, 25000]] }],
    ['他月資料列', 'fmtqik_20260817.json', { fields: ['日期', '成交金額', '發行量加權股價指數'], data: [['115/07/31', 1_000_000, 24900]] }],
  ]) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'jp83-fmt-neg-'))
    cleanupDir(t, root)
    const fixture = installCollectorFixture(root)
    fs.writeFileSync(path.join(fixture.podcastDir, '.cache/official', targetFile), JSON.stringify(payload))
    const { child } = runOfflineMarketPack(fixture, root)
    assert.equal(child.status, 1, `${label}: ${child.stdout}${child.stderr}`)
    assert.doesNotMatch(child.stderr, /TWSE_NOT_PUBLISHED/, `${label}: ${child.stderr}`)
    assert.match(child.stderr, /FMTQIK 月表找不到目標交易日/, `${label}: ${child.stderr}`)
  }
})

// ── JP-93：盤後三處「失敗卻像成功」測試（第 1、2 處）────────────────────────
const JP93_T86_FIELDS = [
  '證券代號',
  '外陸資買進股數(不含外資自營商)', '外陸資賣出股數(不含外資自營商)',
  '外資自營商買進股數', '外資自營商賣出股數',
  '投信買進股數', '投信賣出股數',
  '自營商買進股數(自行買賣)', '自營商賣出股數(自行買賣)',
  '自營商買進股數(避險)', '自營商賣出股數(避險)',
]
const JP93_TPEX_DETAIL_FIELDS = [
  '代號', '名稱',
  ...Array.from({ length: 7 }, () => ['買進股數', '賣出股數', '買賣超股數']).flat(),
  '三大法人買賣超股數合計',
]
const JP93_FULL_BFI_DATA = [
  ['自營商(自行買賣)', 300, 100],
  ['自營商(避險)', 200, 150],
  ['投信', 400, 200],
  ['外資及陸資(不含外資自營商)', 1000, 600],
  ['外資自營商', 50, 50],
]
const JP93_FULL_TPEX_INSTI_DATA = [
  ['自營商(自行買賣)', 300, 100],
  ['自營商(避險)', 200, 150],
  ['投信', 400, 200],
  ['外資及陸資(不含自營商)', 1000, 600],
  ['外資自營商', 50, 50],
]

function seedCollectorDay(cacheDir, iso, { close = 25000, t86Published = true, bfiData = JP93_FULL_BFI_DATA, tpexInstiData = JP93_FULL_TPEX_INSTI_DATA } = {}) {
  const SYNTHETIC_CODE = '9999'
  const masterPath = path.join(cacheDir, 'tpex_master.json')
  const master = fs.existsSync(masterPath) ? JSON.parse(fs.readFileSync(masterPath, 'utf8')) : []
  if (!master.some((item) => item.SecuritiesCompanyCode === SYNTHETIC_CODE)) {
    master.push({ SecuritiesCompanyCode: SYNTHETIC_CODE, SecuritiesIndustryCode: '01' })
    fs.writeFileSync(masterPath, JSON.stringify(master))
  }
  const compact = iso.replaceAll('-', '')
  const [year, month, day] = iso.split('-')
  const roc = `${Number(year) - 1911}/${month}/${day}`
  const write = (name, value) => fs.writeFileSync(path.join(cacheDir, `${name}.json`), JSON.stringify(value))
  write(`mi_${compact}`, {
    stat: 'OK',
    tables: [
      {
        title: '價格指數(臺灣證券交易所)',
        fields: ['指數', '收盤指數', '漲跌(+/-)', '漲跌點數'],
        data: [['發行量加權股價指數', close, 'red', 10]],
      },
      {
        title: '漲跌證券數合計',
        fields: ['漲跌證券數', '股票'],
        data: [['上漲(漲停)', '5(1)'], ['下跌(跌停)', '3(1)'], ['持平', '2'], ['未成交', '0'], ['無比價', '0']],
      },
      {
        title: '每日收盤行情',
        fields: ['證券代號', '成交股數', '成交金額'],
        data: [[SYNTHETIC_CODE, 100, 10000]],
      },
    ],
  })
  write(`fmtqik_${compact}`, {
    fields: ['日期', '成交金額', '發行量加權股價指數'],
    data: [[roc, 1_000_000, close]],
  })
  write(`bfi_${compact}`, { stat: 'OK', date: compact, fields: ['單位名稱', '買進金額', '賣出金額', '買賣差額'], data: bfiData })
  write(`t86_${compact}`, t86Published
    ? { stat: 'OK', fields: JP93_T86_FIELDS, data: [[SYNTHETIC_CODE, 10, 4, 1, 1, 3, 1, 2, 1, 1, 1]] }
    : { stat: '很抱歉，沒有符合條件的資料!', fields: [], data: [] })
  write(`tpex_hl_${compact}`, {
    tables: [{
      fields: ['上櫃家數', '上漲家數', '下跌家數', '平盤家數', '未成交(含暫停交易)家數', '收市指數', '指數漲跌', '本日總成交值(佰萬元)', '漲停家數', '跌停家數'],
      data: [[1, 1, 0, 0, 0, 250, 1, 10, 0, 0]],
    }],
  })
  write(`tpex_q_${compact}`, {
    tables: [{
      fields: ['代號', '收盤', '漲跌', '成交股數', '成交金額'],
      data: [[SYNTHETIC_CODE, 100, 1, 100, 10000]],
    }],
  })
  write(`tpex_index_${compact}`, {
    tables: [{ title: '日成交量值指數', fields: ['日期', '櫃買指數'], data: [[roc, 250]] }],
  })
  write(`tpex_insti_${compact}`, { date: compact, tables: [{ fields: ['單位名稱', '買進金額', '賣出金額', '買賣超(元)'], data: tpexInstiData }] })
  write(`tpex_detail_${compact}`, {
    tables: [{
      title: '三大法人買賣明細',
      fields: JP93_TPEX_DETAIL_FIELDS,
      data: [[SYNTHETIC_CODE, '測試', 10, 4, 6, 1, 1, 0, 11, 5, 6, 3, 1, 2, 2, 1, 1, 1, 1, 0, 3, 2, 1, 9]],
    }],
  })
}

function writeDatePreload(root, fixedIso, { stubFetchNotPublishedUrlPart = null } = {}) {
  const preload = path.join(root, 'freeze-date-preload.mjs')
  const fetchBlock = stubFetchNotPublishedUrlPart ? `
globalThis.fetch = async (url) => {
  const s = String(url)
  if (s.includes(${JSON.stringify(stubFetchNotPublishedUrlPart)})) {
    return new Response(JSON.stringify({ stat: '很抱歉，沒有符合條件的資料!' }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    })
  }
  throw new Error('Unexpected fetch in offline test: ' + s)
}
` : ''
  fs.writeFileSync(preload, `
const RealDate = globalThis.Date
const FIXED_MS = RealDate.parse(${JSON.stringify(fixedIso)})
class FrozenDate extends RealDate {
  constructor(...args) {
    if (args.length === 0) super(FIXED_MS)
    else super(...args)
  }
  static now() { return FIXED_MS }
}
globalThis.Date = FrozenDate
${fetchBlock}
`)
  return preload
}

function runCollectorWithArgs(fixture, root, { args, postcloseDate = '2026-08-17', offline = true, preload = null, extraEnv = {} }) {
  const outDir = path.join(root, 'out')
  const env = { ...process.env, PODCAST_OFFICIAL_OFFLINE: offline ? '1' : '0', PODCAST_OFFICIAL_RELAY_SSH: '0', ...extraEnv }
  if (postcloseDate === null) delete env.JCV_POSTCLOSE_DATE
  else env.JCV_POSTCLOSE_DATE = postcloseDate
  const nodeArgs = [
    ...(preload ? ['--import', preload] : []),
    fixture.collector,
    '--episode', 'ep99',
    ...args,
    '--out', outDir,
  ]
  const child = spawnSync(process.execPath, nodeArgs, { cwd: fixture.podcastDir, encoding: 'utf8', env })
  return { child, outDir }
}

test('JP-93 1a：週五收整週，週三 TWSE MI_INDEX 回忙線 → exit 1、無產出檔、含日期與臨時停市提示', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'jp93-1a-busy-wed-'))
  cleanupDir(t, root)
  const fixture = installCollectorFixture(root)
  const cacheDir = path.join(fixture.podcastDir, '.cache/official')
  for (const [i, iso] of ['2026-08-10', '2026-08-11', '2026-08-12', '2026-08-13', '2026-08-14'].entries()) {
    seedCollectorDay(cacheDir, iso, { close: 25000 + i * 10 })
  }
  fs.writeFileSync(path.join(cacheDir, 'mi_20260812.json'), JSON.stringify({ stat: '請稍候再試' }))
  const { child, outDir } = runCollectorWithArgs(fixture, root, {
    args: ['--week', '2026-08-10'],
    postcloseDate: '2026-08-14',
  })
  assert.equal(child.status, 1, child.stdout + child.stderr)
  assert.equal(fs.existsSync(path.join(outDir, 'market-pack.draft.json')), false)
  assert.match(child.stderr, /2026-08-12 TWSE MI_INDEX 沒有資料，休市表也沒登記/, child.stderr)
  assert.match(child.stderr, /如果是臨時停市，請先登記休市表/, child.stderr)
  assert.doesNotMatch(child.stderr, /MARKET_PACK_FAILURE/, child.stderr)
})

test('JP-93 1b：週二收半週，週三到週五還沒到 → 照舊 exit 0 且僅含週一週二', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'jp93-1b-tue-'))
  cleanupDir(t, root)
  const fixture = installCollectorFixture(root)
  const cacheDir = path.join(fixture.podcastDir, '.cache/official')
  seedCollectorDay(cacheDir, '2026-08-10', { close: 25000 })
  seedCollectorDay(cacheDir, '2026-08-11', { close: 25010 })
  fs.writeFileSync(path.join(cacheDir, 'mi_20260812.json'), JSON.stringify({ stat: '查詢日期大於今日，請重新查詢!' }))
  fs.writeFileSync(path.join(cacheDir, 'mi_20260813.json'), JSON.stringify({ stat: '很抱歉，沒有符合條件的資料!' }))
  fs.writeFileSync(path.join(cacheDir, 'mi_20260814.json'), JSON.stringify({ stat: '請稍候再試' }))
  const { child, outDir } = runCollectorWithArgs(fixture, root, {
    args: ['--week', '2026-08-10'],
    postcloseDate: '2026-08-11',
  })
  assert.equal(child.status, 0, child.stdout + child.stderr)
  const draft = JSON.parse(fs.readFileSync(path.join(outDir, 'market-pack.draft.json'), 'utf8'))
  assert.deepEqual(draft.session_dates, ['2026-08-10', '2026-08-11'])
})

test('JP-93 1c：盤後那天官方明確說還沒公布 → 照舊 TWSE_NOT_PUBLISHED', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'jp93-1c-notpub-'))
  cleanupDir(t, root)
  const fixture = installCollectorFixture(root)
  fs.writeFileSync(
    path.join(fixture.podcastDir, '.cache/official/mi_20260817.json'),
    JSON.stringify({ stat: '很抱歉，沒有符合條件的資料!' }),
  )
  const { child, outDir } = runCollectorWithArgs(fixture, root, {
    args: ['--sessions', '2026-08-14,2026-08-17'],
    postcloseDate: '2026-08-17',
  })
  assert.equal(child.status, 1, child.stdout + child.stderr)
  assert.match(child.stderr, /^MARKET_PACK_FAILURE TWSE_NOT_PUBLISHED 2026-08-17$/m, child.stderr)
  assert.equal(fs.existsSync(path.join(outDir, 'market-pack.draft.json')), false)
})

test('JP-93 1d：沒設 JCV_POSTCLOSE_DATE、手動跑當天、官方說還沒公布 → exit 1 訊息「尚未發布」', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'jp93-1d-manual-'))
  cleanupDir(t, root)
  const fixture = installCollectorFixture(root)
  const cacheDir = path.join(fixture.podcastDir, '.cache/official')
  seedCollectorDay(cacheDir, '2026-08-03', { close: 24900 })
  const preload = writeDatePreload(root, '2026-08-17T16:00:00+08:00', {
    stubFetchNotPublishedUrlPart: 'MI_INDEX?date=20260817',
  })
  const { child, outDir } = runCollectorWithArgs(fixture, root, {
    args: ['--sessions', '2026-08-03,2026-08-17'],
    postcloseDate: null,
    offline: false,
    preload,
  })
  assert.equal(child.status, 1, child.stdout + child.stderr)
  assert.match(child.stderr, /2026-08-17 TWSE MI_INDEX 尚未發布/, child.stderr)
  assert.equal(fs.existsSync(path.join(outDir, 'market-pack.draft.json')), false)
})

test('JP-93 1e：盤後那天回忙線（非還沒公布）→ exit 1、無產出檔、不印 MARKET_PACK_FAILURE', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'jp93-1e-busy-today-'))
  cleanupDir(t, root)
  const fixture = installCollectorFixture(root)
  fs.writeFileSync(
    path.join(fixture.podcastDir, '.cache/official/mi_20260817.json'),
    JSON.stringify({ stat: '請稍候再試' }),
  )
  const { child, outDir } = runCollectorWithArgs(fixture, root, {
    args: ['--sessions', '2026-08-14,2026-08-17'],
    postcloseDate: '2026-08-17',
  })
  assert.equal(child.status, 1, child.stdout + child.stderr)
  assert.equal(fs.existsSync(path.join(outDir, 'market-pack.draft.json')), false)
  assert.match(child.stderr, /2026-08-17 TWSE MI_INDEX 沒有資料，休市表也沒登記/, child.stderr)
  assert.match(child.stderr, /如果是臨時停市，請先登記休市表/, child.stderr)
  assert.doesNotMatch(child.stderr, /MARKET_PACK_FAILURE/, child.stderr)
})

test('JP-93 1f：休市表登記過的日子（2026-12-25 那週）→ 照舊 exit 0 不報錯', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'jp93-1f-holiday-'))
  cleanupDir(t, root)
  const fixture = installCollectorFixture(root)
  const cacheDir = path.join(fixture.podcastDir, '.cache/official')
  for (const [i, iso] of ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24'].entries()) {
    seedCollectorDay(cacheDir, iso, { close: 26000 + i * 10 })
  }
  const frozenIso = '2027-01-15T16:00:00+08:00'
  const frozenDate = new Date(frozenIso)
  fs.utimesSync(path.join(cacheDir, 'tpex_master.json'), frozenDate, frozenDate)
  const preload = writeDatePreload(root, frozenIso)
  const { child, outDir } = runCollectorWithArgs(fixture, root, {
    args: ['--week', '2026-12-21'],
    postcloseDate: '2026-12-25',
    preload,
  })
  assert.equal(child.status, 0, child.stdout + child.stderr)
  const draft = JSON.parse(fs.readFileSync(path.join(outDir, 'market-pack.draft.json'), 'utf8'))
  assert.deepEqual(draft.session_dates, ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24'])
})

test('JP-93 1g：MI_INDEX 回合法 JSON null → 未來日安靜略過，當日停下並提示登記休市表', (t) => {
  // 未來日回 null
  {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'jp93-1g-null-future-'))
    cleanupDir(t, root)
    const fixture = installCollectorFixture(root)
    const cacheDir = path.join(fixture.podcastDir, '.cache/official')
    seedCollectorDay(cacheDir, '2026-08-10', { close: 25000 })
    seedCollectorDay(cacheDir, '2026-08-11', { close: 25010 })
    fs.writeFileSync(path.join(cacheDir, 'mi_20260812.json'), 'null')
    fs.writeFileSync(path.join(cacheDir, 'mi_20260813.json'), 'null')
    fs.writeFileSync(path.join(cacheDir, 'mi_20260814.json'), 'null')
    const { child, outDir } = runCollectorWithArgs(fixture, root, {
      args: ['--week', '2026-08-10'],
      postcloseDate: '2026-08-11',
    })
    assert.equal(child.status, 0, child.stdout + child.stderr)
    const draft = JSON.parse(fs.readFileSync(path.join(outDir, 'market-pack.draft.json'), 'utf8'))
    assert.deepEqual(draft.session_dates, ['2026-08-10', '2026-08-11'])
  }
  // 盤後當日回 null
  {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'jp93-1g-null-today-'))
    cleanupDir(t, root)
    const fixture = installCollectorFixture(root)
    fs.writeFileSync(path.join(fixture.podcastDir, '.cache/official/mi_20260817.json'), 'null')
    const { child, outDir } = runCollectorWithArgs(fixture, root, {
      args: ['--sessions', '2026-08-14,2026-08-17'],
      postcloseDate: '2026-08-17',
    })
    assert.equal(child.status, 1, child.stdout + child.stderr)
    assert.equal(fs.existsSync(path.join(outDir, 'market-pack.draft.json')), false)
    assert.match(child.stderr, /2026-08-17 TWSE MI_INDEX 沒有資料，休市表也沒登記/, child.stderr)
    assert.match(child.stderr, /如果是臨時停市，請先登記休市表/, child.stderr)
    assert.doesNotMatch(child.stderr, /MARKET_PACK_FAILURE/, child.stderr)
  }
})

for (const [label, bfiPayload] of [
  ['忙線請稍候再試', { stat: '請稍候再試', data: [] }],
  ['stat 含查無資料（不得被 selfExplained 吃掉抓取失敗）', { stat: '查無資料', data: [] }],
  ['stat 含尚未發布（不得污染錯誤訊息）', { stat: '尚未發布', data: [] }],
]) {
  test(`JP-93 2a：TWSE T86 有資料、BFI82U 總表失敗（${label}）→ exit 1、訊息「抓取失敗」且無「尚未發布」`, (t) => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'jp93-2a-bfi-'))
    cleanupDir(t, root)
    const fixture = installCollectorFixture(root)
    const cacheDir = path.join(fixture.podcastDir, '.cache/official')
    fs.writeFileSync(path.join(cacheDir, 't86_20260817.json'), fs.readFileSync(path.join(cacheDir, 't86_20260814.json')))
    fs.writeFileSync(path.join(cacheDir, 'bfi_20260817.json'), JSON.stringify(bfiPayload))
    const { child, outDir } = runCollectorWithArgs(fixture, root, {
      args: ['--sessions', '2026-08-14,2026-08-17'],
      postcloseDate: '2026-08-17',
    })
    assert.equal(child.status, 1, child.stdout + child.stderr)
    assert.equal(fs.existsSync(path.join(outDir, 'market-pack.draft.json')), false)
    assert.match(child.stderr, /抓取失敗/, child.stderr)
    assert.doesNotMatch(child.stderr, /尚未發布/, child.stderr)
    assert.doesNotMatch(child.stderr, /MARKET_PACK_FAILURE/, child.stderr)
  })
}

for (const [label, tpexInstiPayload] of [
  ['忙線請稍候再試', { stat: '請稍候再試', tables: [{ data: [] }] }],
  ['stat 含尚未發布（不得污染錯誤訊息）', { stat: '尚未發布', tables: [{ data: [] }] }],
]) {
  test(`JP-93 2b：TPEx includeInstitutional 為真、insti/summary 失敗（${label}）→ exit 1、訊息「抓取失敗」且無「尚未發布」`, (t) => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'jp93-2b-tpex-'))
    cleanupDir(t, root)
    const fixture = installCollectorFixture(root)
    const cacheDir = path.join(fixture.podcastDir, '.cache/official')
    fs.writeFileSync(path.join(cacheDir, 't86_20260817.json'), fs.readFileSync(path.join(cacheDir, 't86_20260814.json')))
    fs.writeFileSync(path.join(cacheDir, 'tpex_insti_20260817.json'), JSON.stringify(tpexInstiPayload))
    const { child, outDir } = runCollectorWithArgs(fixture, root, {
      args: ['--sessions', '2026-08-14,2026-08-17'],
      postcloseDate: '2026-08-17',
    })
    assert.equal(child.status, 1, child.stdout + child.stderr)
    assert.equal(fs.existsSync(path.join(outDir, 'market-pack.draft.json')), false)
    assert.match(child.stderr, /抓取失敗/, child.stderr)
    assert.doesNotMatch(child.stderr, /尚未發布/, child.stderr)
    assert.doesNotMatch(child.stderr, /TPEX_NOT_PUBLISHED/, child.stderr)
  })
}

test('JP-93 2c：TWSE 與 TPEx 總表只缺一個身分 → 照舊過，只有該身分標 not_published', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'jp93-2c-partial-'))
  cleanupDir(t, root)
  const fixture = installCollectorFixture(root)
  const cacheDir = path.join(fixture.podcastDir, '.cache/official')
  fs.writeFileSync(path.join(cacheDir, 't86_20260817.json'), fs.readFileSync(path.join(cacheDir, 't86_20260814.json')))
  fs.writeFileSync(
    path.join(cacheDir, 'bfi_20260817.json'),
    JSON.stringify({ stat: 'OK', fields: ['單位名稱', '買進金額', '賣出金額', '買賣差額'], data: JP93_FULL_BFI_DATA.filter(([name]) => name !== '外資自營商') }),
  )
  fs.writeFileSync(
    path.join(cacheDir, 'tpex_insti_20260817.json'),
    JSON.stringify({ tables: [{ fields: ['單位名稱', '買進金額', '賣出金額', '買賣超(元)'], data: JP93_FULL_TPEX_INSTI_DATA.filter(([name]) => name !== '外資自營商') }] }),
  )
  const { child, outDir } = runCollectorWithArgs(fixture, root, {
    args: ['--sessions', '2026-08-14,2026-08-17'],
    postcloseDate: '2026-08-17',
  })
  assert.equal(child.status, 0, child.stdout + child.stderr)
  const draft = JSON.parse(fs.readFileSync(path.join(outDir, 'market-pack.draft.json'), 'utf8'))
  for (const market of ['twse', 'tpex']) {
    const r = draft.rows.find((item) => item.date === '2026-08-17' && item.market === market)
    assert.equal(r.institutional_flows.foreign_dealer.data_status, 'not_published', market)
    for (const actor of ['dealer_proprietary', 'dealer_hedge', 'investment_trust', 'foreign_ex_dealer']) {
      assert.equal(r.institutional_flows[actor].data_status, 'published', `${market} ${actor}`)
    }
  }
})

test('JP-93 2d：週三 T86 晚到（即使 BFI82U 忙線）→ --recording 照舊產出 recording-market-pack.draft.json', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'jp93-2d-t86-late-'))
  cleanupDir(t, root)
  const fixture = installCollectorFixture(root)
  const cacheDir = path.join(fixture.podcastDir, '.cache/official')
  fs.writeFileSync(path.join(cacheDir, 'bfi_20260817.json'), JSON.stringify({ stat: '請稍候再試', data: [] }))
  const { child, outDir } = runCollectorWithArgs(fixture, root, {
    args: ['--sessions', '2026-08-14,2026-08-17', '--recording'],
    postcloseDate: '2026-08-17',
  })
  assert.equal(child.status, 0, child.stdout + child.stderr)
  const draftFile = path.join(outDir, 'recording-market-pack.draft.json')
  assert.equal(fs.existsSync(draftFile), true)
  const pack = JSON.parse(fs.readFileSync(draftFile, 'utf8'))
  assert.equal(pack.extensions.recording_freshness.is_fallback, true)
  assert.equal(pack.extensions.recording_freshness.price_as_of, '2026-08-17')
  assert.equal(pack.extensions.recording_freshness.institutional_as_of, '2026-08-14')
})

function writeNonCacheFetchPreload(root, fixedIso, cacheDir, routes) {
  const preload = path.join(root, 'non-cache-fetch-preload.mjs')
  fs.writeFileSync(preload, `
import fs from 'node:fs'
import path from 'node:path'
const RealDate = globalThis.Date
const FIXED_MS = RealDate.parse(${JSON.stringify(fixedIso)})
class FrozenDate extends RealDate {
  constructor(...args) {
    if (args.length === 0) super(FIXED_MS)
    else super(...args)
  }
  static now() { return FIXED_MS }
}
globalThis.Date = FrozenDate
const cacheDir = ${JSON.stringify(cacheDir)}
const routes = ${JSON.stringify(routes)}
globalThis.fetch = async (url) => {
  const s = String(url)
  for (const [needle, fileOrJson] of routes) {
    if (s.includes(needle)) {
      const body = typeof fileOrJson === 'string'
        ? fs.readFileSync(path.join(cacheDir, fileOrJson), 'utf8')
        : JSON.stringify(fileOrJson)
      return new Response(body, {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    }
  }
  throw new Error('Unexpected fetch in non-cache mock test: ' + s)
}
`)
  return preload
}

for (const [label, kind, payload] of [
  ['TWSE BFI82U', 'bfi', { stat: '尚未發布', data: [] }],
  ['TPEx insti/summary', 'tpex_insti', { stat: '尚未發布', tables: [{ data: [] }] }],
]) {
  test(`JP-93 2e（非 cache fetch）：${label} 回 stat="尚未發布" → exit 1、stderr 有「抓取失敗」且完全不含「尚未發布／尚未公布」`, (t) => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), `jp93-2e-${kind}-`))
    cleanupDir(t, root)
    const fixture = installCollectorFixture(root)
    const cacheDir = path.join(fixture.podcastDir, '.cache/official')
    seedCollectorDay(cacheDir, '2026-08-03', { close: 24900 })
    seedCollectorDay(cacheDir, '2026-08-17', { close: 25100, t86Published: true })
    const routes = [
      ['mopsfin_t187ap03_O', 'tpex_master.json'],
      ['MI_INDEX?date=20260817', 'mi_20260817.json'],
      ['FMTQIK?response=json&date=20260817', 'fmtqik_20260817.json'],
      ['BFI82U?dayDate=20260817', kind === 'bfi' ? payload : 'bfi_20260817.json'],
      ['T86?date=20260817', 't86_20260817.json'],
      ['highlight?date=115/08/17', 'tpex_hl_20260817.json'],
      ['dailyQuotes?date=115/08/17', 'tpex_q_20260817.json'],
      ['tradingIndex?date=115%2F08%2F17', 'tpex_index_20260817.json'],
      ['insti/summary?type=Daily&date=115/08/17', kind === 'tpex_insti' ? payload : 'tpex_insti_20260817.json'],
      ['insti/dailyTrade?date=115%2F08%2F17', 'tpex_detail_20260817.json'],
    ]
    const preload = writeNonCacheFetchPreload(root, '2026-08-17T16:00:00+08:00', cacheDir, routes)
    const { child, outDir } = runCollectorWithArgs(fixture, root, {
      args: ['--sessions', '2026-08-03,2026-08-17'],
      postcloseDate: '2026-08-17',
      offline: false,
      preload,
    })
    assert.equal(child.status, 1, child.stdout + child.stderr)
    assert.equal(fs.existsSync(path.join(outDir, 'market-pack.draft.json')), false)
    assert.match(child.stderr, kind === 'bfi' ? /TWSE BFI82U 三大法人總表抓取失敗/ : /TPEx 三大法人總表抓取失敗/, child.stderr)
    assert.doesNotMatch(child.stderr, /Unexpected fetch/, child.stderr)
    assert.doesNotMatch(child.stderr, /尚未發布|尚未公布/, child.stderr)
    assert.doesNotMatch(child.stderr, /MARKET_PACK_FAILURE/, child.stderr)
  })
}
