import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { parseResearchMarketDay, buildResearchMarketHistory, collectResearchMarketHistory, resolveResearchMarketCoverage, hash, canonical } from './build-research-market-history.mjs'

const options = { market: 'twse', kind: 'price', date: '2026-09-04', stockIds: ['8046'] }
const quote = () => ({ date: '20260904', stat: 'OK', tables: [{
  fields: ['證券代號', '證券名稱', '成交股數', '成交金額', '開盤價', '最高價', '最低價', '收盤價', '本益比'],
  data: [['8046', '南電', '1,000', '1,055,000', '1080', '1090', '1040', '1055', '0.00']],
}] })

test('輸出入口拒絕越路徑、壞日期與股票代碼，讀檔之前阻止', () => {
  const opts = { podcastRoot: '/not-accessed', episodeArg: '../outside', asOfDate: '2026-09-04', stockIds: ['8046'] }
  assert.throws(() => buildResearchMarketHistory(opts), /INVALID_RESEARCH_EPISODE/)
  assert.throws(() => buildResearchMarketHistory({ ...opts, episodeArg: 'ep52', asOfDate: '2026-02-30' }), /INVALID_RESEARCH_DATE/)
  assert.throws(() => buildResearchMarketHistory({ ...opts, episodeArg: 'ep52', stockIds: ['../'] }), /INVALID_RESEARCH_STOCKS/)
})

test('行情按欄名，零PE留raw不當估值，成交股數不轉成張', () => {
  const row = parseResearchMarketDay(quote(), options)['8046']
  assert.equal(row.close, 1055)
  assert.equal(row.volume_shares, 1000)
  assert.equal(row.turnover_ntd, 1055000)
  assert.equal(row.pe, null)
  assert.equal(row.pe_raw, '0.00')
  assert.equal(row.pb, null)
})

test('年份／交易日漂移、無欄名均拒絕，不靠位置補值', () => {
  const raw = quote(); raw.date = '20250904'
  assert.throws(() => parseResearchMarketDay(raw, options), /DATE_OR_STATUS/)
  const changed = quote(); changed.tables[0].fields[7] = '錯欄'
  assert.throws(() => parseResearchMarketDay(changed, options), /TABLE_MISSING/)
})

test('TPEx三大法人序列與買賣恆等式，actual金額永遠不估算', () => {
  const raw = { date: '20260904', stat: 'ok', tables: [{
    fields: ['代號', '名稱', ...Array.from({ length: 7 }, () => ['買進股數', '賣出股數', '買賣超股數']).flat(), '三大法人買賣超股數合計'],
    data: [['8086', '宏捷科', 10, 3, 7, 2, 1, 1, 12, 4, 8, 5, 4, 1, 2, 1, 1, 3, 1, 2, 5, 2, 3, 12]],
  }] }
  const opts = { ...options, market: 'tpex', kind: 'flow', stockIds: ['8086'] }
  const row = parseResearchMarketDay(raw, opts)['8086']
  assert.equal(row.foreign_ex_dealer_net_shares, 7)
  assert.equal(row.foreign_dealer_net_shares, 1)
  assert.equal(row.trust_net_shares, 1)
  assert.equal(row.dealer_net_shares, 3)
  assert.equal(row.actual_institutional_net_ntd, null)
  raw.tables[0].data[0][23] = 100
  assert.throws(() => parseResearchMarketDay(raw, opts), /FLOW_TOTAL/)
})

// ---- collectResearchMarketHistory：冷 cache 補件（真重播暴露：clean run 沒有既有 .cache 就全 null）----

const twsePriceDay = (compact) => ({
  date: compact, stat: 'OK',
  tables: [{
    title: '每日收盤行情',
    fields: ['證券代號', '證券名稱', '成交股數', '成交金額', '開盤價', '最高價', '最低價', '收盤價', '本益比'],
    data: [['8046', '南電', '1,000', '1,055,000', '1080', '1090', '1040', '1055', '10.00']],
  }],
})
const tpexPriceDay = (compact) => ({
  date: compact, stat: 'ok',
  tables: [{
    title: '上櫃股票行情',
    fields: ['代號', '名稱', '收盤', '漲跌', '開盤', '最高', '最低', '成交股數', '成交金額(元)'],
    data: [['8086', '宏捷科', '55', '1', '54', '56', '53', '2,000', '110,000']],
  }],
})
const twseFlowDay = (compact) => ({
  date: compact, stat: 'OK',
  fields: ['證券代號', '證券名稱', '外陸資買賣超股數(不含外資自營商)', '外資自營商買賣超股數', '投信買賣超股數', '自營商買賣超股數', '三大法人買賣超股數'],
  data: [['8046', '南電', 100, 0, 50, 0, 150]],
})
const tpexDetailDay = (compact) => ({
  date: compact, stat: 'ok',
  tables: [{
    fields: ['代號', '名稱', ...Array.from({ length: 7 }, () => ['買進股數', '賣出股數', '買賣超股數']).flat(), '三大法人買賣超股數合計'],
    data: [['8086', '宏捷科', 10, 3, 7, 2, 1, 1, 12, 4, 8, 5, 4, 1, 2, 1, 1, 3, 1, 2, 5, 2, 3, 12]],
  }],
})
const FIXTURE_BY_PREFIX = { mi_: twsePriceDay, tpex_q_: tpexPriceDay, t86_: twseFlowDay, tpex_detail_: tpexDetailDay }

function makeRoot() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'research-history-'))
  fs.mkdirSync(path.join(root, 'data'), { recursive: true })
  fs.writeFileSync(path.join(root, 'data/sector-taxonomy.json'), JSON.stringify({ groups: {} }))
  return root
}

test('current universe 外已揭露持倉進行情，不更動財務候選；截點後揭露與已下車不加入', (t) => {
  const root = makeRoot()
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const ledgerPath = path.join(root, 'holdings-disclosure-ledger.json')
  const event = (code, state, effective_date, extra = {}) => ({ code, state, effective_date, episode: 'EP51', source: 'owner', ...extra })
  const ledger = { states: ['持倉', '已下車'], events: [
    event('8086', '持倉', '2026-09-01'),
    event('9999', '已下車', '2026-09-01'),
    event('8888', '持倉', '2026-09-01', { disclosed_at: '2026-09-07', evidence: [{ type: 'host_statement', observed_at: '2026-09-07', quote: '9/1成交，今天才告知' }] }),
  ] }
  fs.writeFileSync(ledgerPath, JSON.stringify(ledger))
  const stockIds = ['8046']
  const before = resolveResearchMarketCoverage({ podcastRoot: root, episodeArg: 'ep52', asOfDate: '2026-09-04', stockIds })
  assert.deepEqual(stockIds, ['8046'])
  assert.deepEqual(before.orderedIds, ['8046', '8086'])
  assert.equal(before.sourceRefs.find((ref) => ref.path === 'holdings-disclosure-ledger.json').sha256, hash(fs.readFileSync(ledgerPath)))
  ledger.events[0].note = '原件更新要改 SHA，不默默吃舊資料'
  fs.writeFileSync(ledgerPath, JSON.stringify(ledger))
  const after = resolveResearchMarketCoverage({ podcastRoot: root, episodeArg: 'ep52', asOfDate: '2026-09-04', stockIds })
  assert.notEqual(before.sourceRefs.at(-1).sha256, after.sourceRefs.at(-1).sha256)
  assert.equal(fs.existsSync(path.join(root, 'ep52')), false)
})

test('行情持倉來源 symlink 拒絕，不透過替身 ledger 擴增', (t) => {
  const root = makeRoot()
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  fs.symlinkSync(path.join(root, 'data/sector-taxonomy.json'), path.join(root, 'holdings-disclosure-ledger.json'))
  assert.throws(() => resolveResearchMarketCoverage({ podcastRoot: root, episodeArg: 'ep52', asOfDate: '2026-09-04', stockIds: ['8046'] }), /RESEARCH_SYMLINK/)
})

function writeFixtureSource(root, cacheKey, json) {
  const cachePath = path.join(root, '.cache/official', `${cacheKey}.json`)
  fs.mkdirSync(path.dirname(cachePath), { recursive: true })
  fs.writeFileSync(cachePath, JSON.stringify(json))
  const sha = hash(JSON.stringify(canonical(json)))
  const rawPath = path.join(root, 'data/raw', `${sha}.json`)
  fs.mkdirSync(path.dirname(rawPath), { recursive: true })
  fs.writeFileSync(rawPath, JSON.stringify(canonical(json)))
  return sha
}

// 模擬真正的 fetchOfficial：cache 命中就重用不重抓，沒有才「打官方站」（其實是產 fixture）。
// overrides 讓個別測試對特定 cacheKey 動手腳（壞日期／模擬連線失敗）。
function makeFixtureTransport(root, overrides = {}) {
  const calls = []
  const transport = async (url, cacheKey, options) => {
    calls.push({ url, cacheKey, options })
    const cachePath = path.join(root, '.cache/official', `${cacheKey}.json`)
    if (!options?.forceRefresh && fs.existsSync(cachePath)) {
      return { json: JSON.parse(fs.readFileSync(cachePath, 'utf8')), fromCache: true }
    }
    if (overrides[cacheKey]) return overrides[cacheKey]({ cachePath })
    const [, prefix, compact] = cacheKey.match(/^(mi_|tpex_q_|t86_|tpex_detail_)(\d{8})$/)
    const json = FIXTURE_BY_PREFIX[prefix](compact)
    writeFixtureSource(root, cacheKey, json)
    return { json, fromCache: false }
  }
  return { transport, calls }
}

test('collectResearchMarketHistory 補全新 root 兩週 4 源，接著零網路投影不再全 null', async () => {
  const root = makeRoot()
  try {
    const { transport } = makeFixtureTransport(root)
    const asOfDate = '2026-09-04'
    const stockIds = ['8046']
    const collected = await collectResearchMarketHistory({ podcastRoot: root, episodeArg: 'ep52', asOfDate, stockIds, transport })
    assert.equal(collected.ok, true)
    assert.equal(collected.gaps.length, 0)
    assert.equal(collected.reused.length, 0) // 全新 root，這輪全是真的補進去
    assert.ok(collected.fetched.length > 0)
    assert.equal(collected.fetched.length % 4, 0) // 每個交易日固定 4 源

    const built = buildResearchMarketHistory({ podcastRoot: root, episodeArg: 'ep52', asOfDate, stockIds })
    assert.equal(built.manifest.gaps.length, 0)
    assert.equal(built.manifest.official_closed_dates.length, 0)
    assert.equal(collected.fetched.length, built.manifest.dates.length * 4)
    const row = built.manifest.candidates.find((c) => c.stock_id === '8046')
    assert.ok(row.series.length > 0)
    assert.ok(row.series.every((day) => day.price?.close === 1055 && day.institutional?.total_net_shares === 150))
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})

test('build 讀 tpex_q_（market-fetch 原生 key），不是舊 keyspace tpexq_', () => {
  const root = makeRoot()
  try {
    const compact = '20260904'
    writeFixtureSource(root, `mi_${compact}`, twsePriceDay(compact))
    writeFixtureSource(root, `tpex_q_${compact}`, tpexPriceDay(compact))
    writeFixtureSource(root, `t86_${compact}`, twseFlowDay(compact))
    writeFixtureSource(root, `tpex_detail_${compact}`, tpexDetailDay(compact))
    // 舊 keyspace 完全不存在也要能讀到——證明讀路徑真的換了，不是兩邊都試。
    assert.equal(fs.existsSync(path.join(root, `.cache/official/tpexq_${compact}.json`)), false)
    const built = buildResearchMarketHistory({ podcastRoot: root, episodeArg: 'ep52', asOfDate: '2026-09-04', stockIds: ['8086'] })
    const row = built.manifest.candidates.find((c) => c.stock_id === '8086')
    const day = row.series.find((d) => d.date === '2026-09-04')
    assert.equal(day.price?.close, 55)
    assert.equal(day.price?.market, 'tpex')
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})

test('官方回應日期跟請求日期對不上，整批停下不靜靜凍成 raw', async () => {
  const root = makeRoot()
  try {
    const asOfDate = '2026-09-04'
    const badCompact = '20260904'
    const { transport } = makeFixtureTransport(root, {
      [`mi_${badCompact}`]: () => ({ json: twsePriceDay('20250904'), fromCache: false }), // 年份漂移
    })
    await assert.rejects(
      collectResearchMarketHistory({ podcastRoot: root, episodeArg: 'ep52', asOfDate, stockIds: ['8046'], transport }),
      /RESEARCH_COLLECT_DATE_MISMATCH/,
    )
    // 壞回應不能已經凍成 content-addressed raw——下次重跑還有機會抓到對的。
    assert.equal(fs.existsSync(path.join(root, `.cache/official/mi_${badCompact}.json`)), false)
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})

test('refresh／cache 命中：已存在的不重抓，forceRefresh 才重抓', async () => {
  const root = makeRoot()
  try {
    const asOfDate = '2026-09-04'
    const stockIds = ['8046']
    const { transport } = makeFixtureTransport(root)
    const first = await collectResearchMarketHistory({ podcastRoot: root, episodeArg: 'ep52', asOfDate, stockIds, transport })
    assert.ok(first.fetched.length > 0)
    assert.equal(first.reused.length, 0)

    const second = await collectResearchMarketHistory({ podcastRoot: root, episodeArg: 'ep52', asOfDate, stockIds, transport })
    assert.equal(second.fetched.length, 0) // 全部重用，沒有多打一次官方站
    assert.equal(second.reused.length, first.fetched.length)

    const refreshed = await collectResearchMarketHistory({ podcastRoot: root, episodeArg: 'ep52', asOfDate, stockIds, transport, forceRefresh: true })
    assert.equal(refreshed.fetched.length, first.fetched.length) // forceRefresh 繞過重用，全部真的再抓一次
    assert.equal(refreshed.reused.length, 0)
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})

test('podcastRoot 跟本機 market-fetch 實體 root 不同又沒給 transport，拒絕外溢寫進正式 root', async () => {
  const root = makeRoot()
  try {
    await assert.rejects(
      collectResearchMarketHistory({ podcastRoot: root, episodeArg: 'ep52', asOfDate: '2026-09-04', stockIds: ['8046'] }),
      /RESEARCH_COLLECT_ROOT_MISMATCH/,
    )
    assert.equal(fs.existsSync(path.join(root, '.cache')), false) // 沒有任何東西被寫進隔離 root，更別提正式 root
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})

test('半邊來源整窗打不到：不得回報 complete，缺口要點名哪個 cacheKey', async () => {
  const root = makeRoot()
  try {
    const asOfDate = '2026-09-04'
    const stockIds = ['8046']
    const { transport } = makeFixtureTransport(root, new Proxy({}, {
      get: (_t, cacheKey) => (typeof cacheKey === 'string' && cacheKey.startsWith('tpex_detail_'))
        ? () => { throw Object.assign(Error(`SIMULATED_TPEX_INSTI_OUTAGE ${cacheKey}`), { retriable: true }) }
        : undefined,
    }))
    const collected = await collectResearchMarketHistory({ podcastRoot: root, episodeArg: 'ep52', asOfDate, stockIds, transport })
    assert.equal(collected.ok, false)
    assert.ok(collected.gaps.length > 0)
    assert.ok(collected.gaps.every((g) => g.prefix === 'tpex_detail_'))
    assert.ok(collected.fetched.every((f) => f.prefix !== 'tpex_detail_')) // 沒有假裝這源成功
    assert.ok(collected.fetched.some((f) => f.prefix === 'mi_')) // 其他三源沒被這一源拖垮
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})

// ---- 休市表判斷：使用假代號 9999（上市）、9998（上櫃），不改既有測試 ----

const fakeTwsePriceDay = (compact, close = '100') => ({
  date: compact, stat: 'OK',
  tables: [{
    title: '每日收盤行情',
    fields: ['證券代號', '證券名稱', '成交股數', '成交金額', '開盤價', '最高價', '最低價', '收盤價', '本益比'],
    data: [['9999', '假股甲', '1,000', '100,000', String(close), String(close), String(close), String(close), '10.00']],
  }],
})
const fakeTpexPriceDay = (compact, close = '50') => ({
  date: compact, stat: 'ok',
  tables: [{
    title: '上櫃股票行情',
    fields: ['代號', '名稱', '收盤', '漲跌', '開盤', '最高', '最低', '成交股數', '成交金額(元)'],
    data: [['9998', '假股乙', String(close), '0', String(close), String(close), String(close), '2,000', '100,000']],
  }],
})
const fakeTwseFlowDay = (compact) => ({
  date: compact, stat: 'OK',
  fields: ['證券代號', '證券名稱', '外陸資買賣超股數(不含外資自營商)', '外資自營商買賣超股數', '投信買賣超股數', '自營商買賣超股數', '三大法人買賣超股數'],
  data: [['9999', '假股甲', 100, 0, 50, 0, 150]],
})
const fakeTpexDetailDay = (compact) => ({
  date: compact, stat: 'ok',
  tables: [{
    fields: ['代號', '名稱', ...Array.from({ length: 7 }, () => ['買進股數', '賣出股數', '買賣超股數']).flat(), '三大法人買賣超股數合計'],
    data: [['9998', '假股乙', 10, 3, 7, 2, 1, 1, 12, 4, 8, 5, 4, 1, 2, 1, 1, 3, 1, 2, 5, 2, 3, 12]],
  }],
})
const twseClosedDay = (compact) => ({ date: compact, stat: '很抱歉，沒有符合條件的資料!' })
const tpexClosedDay = (compact) => ({
  date: compact, stat: 'ok',
  tables: [{
    title: '上櫃股票行情',
    fields: ['代號', '名稱', '收盤', '漲跌', '開盤', '最高', '最低', '成交股數', '成交金額(元)'],
    data: [],
  }],
})

function windowWeekdays(asOfDate) {
  const dates = []
  const end = new Date(`${asOfDate}T00:00:00Z`)
  for (let offset = 13; offset >= 0; offset -= 1) {
    const day = new Date(end); day.setUTCDate(day.getUTCDate() - offset)
    if (![0, 6].includes(day.getUTCDay())) dates.push(day.toISOString().slice(0, 10))
  }
  return dates
}

function populateOpenDay(root, date, { twseClose = '100', tpexClose = '50' } = {}) {
  const compact = date.replaceAll('-', '')
  writeFixtureSource(root, `mi_${compact}`, fakeTwsePriceDay(compact, twseClose))
  writeFixtureSource(root, `tpex_q_${compact}`, fakeTpexPriceDay(compact, tpexClose))
  writeFixtureSource(root, `t86_${compact}`, fakeTwseFlowDay(compact))
  writeFixtureSource(root, `tpex_detail_${compact}`, fakeTpexDetailDay(compact))
}

function assertClosePct(series, date, expected) {
  const row = series.find((d) => d.date === date)
  assert.ok(row, `找不到日期列 ${date}`)
  assert.equal(typeof row.raw_close_change_pct, 'number', `${date} raw_close_change_pct 應為數值`)
  assert.ok(Math.abs(row.raw_close_change_pct - expected) < 1e-9, `${date} 期望 ${expected}，實際 ${row.raw_close_change_pct}`)
}

test('休市日 2026-12-25 沒快取：進 official_closed_dates、不報缺件、12/28 漲跌接回 12/24', (t) => {
  const root = makeRoot()
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const asOfDate = '2026-12-30'
  for (const date of windowWeekdays(asOfDate)) {
    if (date === '2026-12-25') continue
    if (date === '2026-12-24') populateOpenDay(root, date, { twseClose: '100', tpexClose: '50' })
    else if (date === '2026-12-28') populateOpenDay(root, date, { twseClose: '110', tpexClose: '55' })
    else populateOpenDay(root, date)
  }
  const built = buildResearchMarketHistory({ podcastRoot: root, episodeArg: 'ep86', asOfDate, stockIds: ['9999', '9998'] })
  assert.deepEqual(built.manifest.official_closed_dates, ['2026-12-25'])
  assert.equal(built.manifest.dates.includes('2026-12-25'), false)
  assert.deepEqual(built.manifest.gaps, [])
  for (const id of ['9999', '9998']) {
    const candidate = built.manifest.candidates.find((c) => c.stock_id === id)
    assert.equal(candidate.series.some((d) => d.date === '2026-12-25'), false)
    assertClosePct(candidate.series, '2026-12-28', 10)
  }
  assert.ok(built.manifest.policy.some((line) => line.includes('休市表') && line.includes('不是用「當天沒資料」推斷')))
})

test('跨年窗同時有 2026-12-25 與 2027-01-01：兩天皆休市、隔日漲跌各接前一個交易日', (t) => {
  const root = makeRoot()
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const asOfDate = '2027-01-06'
  const closes = {
    '2026-12-24': { twseClose: '100', tpexClose: '50' },
    '2026-12-28': { twseClose: '110', tpexClose: '55' },
    '2026-12-31': { twseClose: '120', tpexClose: '60' },
    '2027-01-04': { twseClose: '126', tpexClose: '63' },
  }
  for (const date of windowWeekdays(asOfDate)) {
    if (date === '2026-12-25' || date === '2027-01-01') continue
    populateOpenDay(root, date, closes[date])
  }
  const built = buildResearchMarketHistory({ podcastRoot: root, episodeArg: 'ep87', asOfDate, stockIds: ['9999', '9998'] })
  assert.deepEqual(built.manifest.official_closed_dates, ['2026-12-25', '2027-01-01'])
  assert.equal(built.manifest.dates.includes('2026-12-25'), false)
  assert.equal(built.manifest.dates.includes('2027-01-01'), false)
  assert.deepEqual(built.manifest.gaps, [])
  for (const id of ['9999', '9998']) {
    const candidate = built.manifest.candidates.find((c) => c.stock_id === id)
    assertClosePct(candidate.series, '2026-12-28', 10)
    assertClosePct(candidate.series, '2027-01-04', 5)
  }
})

test('BACKFILLED_CLOSURES 的 2026-10-26 沒快取也視同休市，10/27 漲跌接回 10/22', (t) => {
  const root = makeRoot()
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const asOfDate = '2026-10-30'
  for (const date of windowWeekdays(asOfDate)) {
    if (date === '2026-10-23' || date === '2026-10-26') continue
    if (date === '2026-10-22') populateOpenDay(root, date, { twseClose: '100', tpexClose: '50' })
    else if (date === '2026-10-27') populateOpenDay(root, date, { twseClose: '105', tpexClose: '52.5' })
    else populateOpenDay(root, date)
  }
  const built = buildResearchMarketHistory({ podcastRoot: root, episodeArg: 'ep69', asOfDate, stockIds: ['9999', '9998'] })
  assert.deepEqual(built.manifest.official_closed_dates, ['2026-10-23', '2026-10-26'])
  assert.equal(built.manifest.dates.includes('2026-10-23'), false)
  assert.equal(built.manifest.dates.includes('2026-10-26'), false)
  assert.deepEqual(built.manifest.gaps, [])
  for (const id of ['9999', '9998']) {
    const candidate = built.manifest.candidates.find((c) => c.stock_id === id)
    assertClosePct(candidate.series, '2026-10-27', 5)
  }
})

test('不在休市表裡且缺快取的平日照舊列缺件，不得猜成休市', (t) => {
  const root = makeRoot()
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const asOfDate = '2026-09-04'
  for (const date of windowWeekdays(asOfDate)) {
    if (date === '2026-09-02') continue
    populateOpenDay(root, date)
  }
  const built = buildResearchMarketHistory({ podcastRoot: root, episodeArg: 'ep52', asOfDate, stockIds: ['9999', '9998'] })
  assert.deepEqual(built.manifest.official_closed_dates, [])
  assert.ok(built.manifest.dates.includes('2026-09-02'))
  assert.ok(built.manifest.gaps.some((g) => g.date === '2026-09-02' && g.reason === 'OFFICIAL_INPUT_NOT_COLLECTED_OR_NON_SESSION'))
  assert.ok(built.manifest.gaps.some((g) => g.date === '2026-09-02' && g.reason === 'PRICE_ROW_MISSING'))
  for (const id of ['9999', '9998']) {
    const candidate = built.manifest.candidates.find((c) => c.stock_id === id)
    const nextDay = candidate.series.find((d) => d.date === '2026-09-03')
    assert.equal(nextDay.raw_close_change_pct, null)
  }
})

test('休市表登記日但快取有開市價格：拋出 RESEARCH_CALENDAR_DIVERGENCE（雙邊與單邊）', (t) => {
  const asOfDate = '2026-12-30'
  const cases = [
    ['雙邊皆有開市價格', (root) => {
      writeFixtureSource(root, 'mi_20261225', fakeTwsePriceDay('20261225', '100'))
      writeFixtureSource(root, 'tpex_q_20261225', fakeTpexPriceDay('20261225', '50'))
    }],
    ['僅上市有開市價格', (root) => {
      writeFixtureSource(root, 'mi_20261225', fakeTwsePriceDay('20261225', '100'))
    }],
    ['僅上櫃有開市價格', (root) => {
      writeFixtureSource(root, 'tpex_q_20261225', fakeTpexPriceDay('20261225', '50'))
    }],
    ['上市休市但上櫃有開市價格', (root) => {
      writeFixtureSource(root, 'mi_20261225', twseClosedDay('20261225'))
      writeFixtureSource(root, 'tpex_q_20261225', fakeTpexPriceDay('20261225', '50'))
    }],
  ]
  for (const [label, seedClosedDay] of cases) {
    const root = makeRoot()
    t.after(() => fs.rmSync(root, { recursive: true, force: true }))
    for (const date of windowWeekdays(asOfDate)) {
      if (date !== '2026-12-25') populateOpenDay(root, date)
    }
    seedClosedDay(root)
    assert.throws(
      () => buildResearchMarketHistory({ podcastRoot: root, episodeArg: 'ep86', asOfDate, stockIds: ['9999', '9998'] }),
      /RESEARCH_CALENDAR_DIVERGENCE 2026-12-25/,
      label,
    )
  }
})

test('休市表登記日且快取為休市回應（雙邊與單邊）：照舊休市、保留 receipts 且無缺件', (t) => {
  const asOfDate = '2026-12-30'
  const cases = [
    ['雙邊休市回應', (root) => [
      writeFixtureSource(root, 'mi_20261225', twseClosedDay('20261225')),
      writeFixtureSource(root, 'tpex_q_20261225', tpexClosedDay('20261225')),
    ]],
    ['僅上市休市回應', (root) => [writeFixtureSource(root, 'mi_20261225', twseClosedDay('20261225'))]],
    ['僅上櫃休市回應', (root) => [writeFixtureSource(root, 'tpex_q_20261225', tpexClosedDay('20261225'))]],
  ]
  for (const [label, seedClosedDay] of cases) {
    const root = makeRoot()
    t.after(() => fs.rmSync(root, { recursive: true, force: true }))
    for (const date of windowWeekdays(asOfDate)) {
      if (date !== '2026-12-25') populateOpenDay(root, date)
    }
    const shas = seedClosedDay(root)
    const built = buildResearchMarketHistory({ podcastRoot: root, episodeArg: 'ep86', asOfDate, stockIds: ['9999', '9998'] })
    assert.deepEqual(built.manifest.official_closed_dates, ['2026-12-25'], label)
    assert.equal(built.manifest.dates.includes('2026-12-25'), false, label)
    assert.deepEqual(built.manifest.gaps, [], label)
    for (const sha of shas) {
      assert.ok(built.manifest.source_receipts.some((r) => r.path === `data/raw/${sha}.json`), `${label} 應保留收據 ${sha}`)
    }
  }
})

test('collectResearchMarketHistory 跳過休市表登記日：不發出請求、不列 gaps、不動既有快取', async (t) => {
  const root = makeRoot()
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const asOfDate = '2027-01-06'
  const stockIds = ['9999', '9998']
  const fakeByPrefix = { mi_: fakeTwsePriceDay, tpex_q_: fakeTpexPriceDay, t86_: fakeTwseFlowDay, tpex_detail_: fakeTpexDetailDay }
  const calls = []
  const transport = async (url, cacheKey, options) => {
    calls.push({ url, cacheKey, options })
    const [, prefix, compact] = cacheKey.match(/^(mi_|tpex_q_|t86_|tpex_detail_)(\d{8})$/)
    const json = fakeByPrefix[prefix](compact)
    writeFixtureSource(root, cacheKey, json)
    return { json, fromCache: false }
  }
  const first = await collectResearchMarketHistory({ podcastRoot: root, episodeArg: 'ep87', asOfDate, stockIds, transport })
  assert.equal(first.ok, true)
  assert.deepEqual(first.gaps, [])
  assert.equal(calls.some((c) => c.cacheKey.endsWith('20261225') || c.cacheKey.endsWith('20270101')), false)
  assert.equal(first.fetched.length, 8 * 4)

  // 既有休市快取即使 forceRefresh 也不得重抓或覆寫
  writeFixtureSource(root, 'mi_20261225', twseClosedDay('20261225'))
  const existingPath = path.join(root, '.cache/official/mi_20261225.json')
  const beforeBytes = fs.readFileSync(existingPath)
  calls.length = 0
  const second = await collectResearchMarketHistory({ podcastRoot: root, episodeArg: 'ep87', asOfDate, stockIds, transport, forceRefresh: true })
  assert.equal(second.ok, true)
  assert.deepEqual(second.gaps, [])
  assert.equal(calls.some((c) => c.cacheKey.endsWith('20261225') || c.cacheKey.endsWith('20270101')), false)
  assert.deepEqual(fs.readFileSync(existingPath), beforeBytes)
})

function writeCacheOnly(root, cacheKey, json) {
  const cachePath = path.join(root, '.cache/official', `${cacheKey}.json`)
  fs.mkdirSync(path.dirname(cachePath), { recursive: true })
  fs.writeFileSync(cachePath, JSON.stringify(json))
  return { cachePath, sha: hash(JSON.stringify(canonical(json))) }
}

test('登記休市日缺 raw：單邊 CLOSED 照休市且不寫 receipt；開市價格仍丟 RESEARCH_CALENDAR_DIVERGENCE', (t) => {
  const asOfDate = '2026-12-30'

  // 1. 單邊 CLOSED 缺 raw
  const closedRoot = makeRoot()
  t.after(() => fs.rmSync(closedRoot, { recursive: true, force: true }))
  for (const date of windowWeekdays(asOfDate)) {
    if (date !== '2026-12-25') populateOpenDay(closedRoot, date)
  }
  const { cachePath, sha } = writeCacheOnly(closedRoot, 'mi_20261225', twseClosedDay('20261225'))
  const beforeBytes = fs.readFileSync(cachePath)
  const rawPath = path.join(closedRoot, 'data/raw', `${sha}.json`)
  assert.equal(fs.existsSync(rawPath), false)
  const built = buildResearchMarketHistory({ podcastRoot: closedRoot, episodeArg: 'ep86', asOfDate, stockIds: ['9999', '9998'] })
  assert.deepEqual(built.manifest.official_closed_dates, ['2026-12-25'])
  assert.equal(built.manifest.dates.includes('2026-12-25'), false)
  assert.deepEqual(built.manifest.gaps, [])
  assert.equal(built.manifest.source_receipts.some((r) => r.path === `data/raw/${sha}.json`), false)
  assert.equal(fs.existsSync(rawPath), false)
  assert.deepEqual(fs.readFileSync(cachePath), beforeBytes)

  // 2. 開市價格缺 raw → 丟 RESEARCH_CALENDAR_DIVERGENCE
  const openRoot = makeRoot()
  t.after(() => fs.rmSync(openRoot, { recursive: true, force: true }))
  for (const date of windowWeekdays(asOfDate)) {
    if (date !== '2026-12-25') populateOpenDay(openRoot, date)
  }
  writeCacheOnly(openRoot, 'mi_20261225', fakeTwsePriceDay('20261225', '100'))
  assert.throws(
    () => buildResearchMarketHistory({ podcastRoot: openRoot, episodeArg: 'ep86', asOfDate, stockIds: ['9999', '9998'] }),
    /RESEARCH_CALENDAR_DIVERGENCE 2026-12-25/,
  )
})

test('登記休市日 raw 存在但為 symlink／壞 JSON／SHA 不符仍丟錯；一般交易日缺 raw 照舊丟 ENOENT', (t) => {
  const asOfDate = '2026-12-30'

  const makeClosedBase = () => {
    const root = makeRoot()
    t.after(() => fs.rmSync(root, { recursive: true, force: true }))
    for (const date of windowWeekdays(asOfDate)) {
      if (date !== '2026-12-25') populateOpenDay(root, date)
    }
    const { sha } = writeCacheOnly(root, 'mi_20261225', twseClosedDay('20261225'))
    return { root, rawPath: path.join(root, 'data/raw', `${sha}.json`) }
  }

  // symlink（即使是 dangling）
  const sym = makeClosedBase()
  fs.symlinkSync(path.join(sym.root, 'missing-target.json'), sym.rawPath)
  assert.throws(
    () => buildResearchMarketHistory({ podcastRoot: sym.root, episodeArg: 'ep86', asOfDate, stockIds: ['9999', '9998'] }),
    /RESEARCH_SYMLINK/,
  )

  // 壞 JSON
  const bad = makeClosedBase()
  fs.writeFileSync(bad.rawPath, '{not-json')
  assert.throws(
    () => buildResearchMarketHistory({ podcastRoot: bad.root, episodeArg: 'ep86', asOfDate, stockIds: ['9999', '9998'] }),
    SyntaxError,
  )

  // SHA 不符
  const drift = makeClosedBase()
  fs.writeFileSync(drift.rawPath, JSON.stringify({ ...twseClosedDay('20261225'), tampered: true }))
  assert.throws(
    () => buildResearchMarketHistory({ podcastRoot: drift.root, episodeArg: 'ep86', asOfDate, stockIds: ['9999', '9998'] }),
    /RESEARCH_RAW_SHA_MISMATCH/,
  )

  // 一般交易日缺 raw 照舊丟 ENOENT
  const normalRoot = makeRoot()
  t.after(() => fs.rmSync(normalRoot, { recursive: true, force: true }))
  const normalAsOf = '2026-09-04'
  for (const date of windowWeekdays(normalAsOf)) {
    if (date !== '2026-09-04') populateOpenDay(normalRoot, date)
  }
  writeCacheOnly(normalRoot, 'mi_20260904', fakeTwsePriceDay('20260904', '100'))
  assert.throws(
    () => buildResearchMarketHistory({ podcastRoot: normalRoot, episodeArg: 'ep52', asOfDate: normalAsOf, stockIds: ['9999', '9998'] }),
    { code: 'ENOENT' },
  )
})

test('登記休市日價格快取為 dangling symlink 仍丟 RESEARCH_SYMLINK，不誤當無快取', (t) => {
  const root = makeRoot()
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const asOfDate = '2026-12-30'
  for (const date of windowWeekdays(asOfDate)) {
    if (date !== '2026-12-25') populateOpenDay(root, date)
  }
  fs.symlinkSync(path.join(root, 'missing-cache.json'), path.join(root, '.cache/official/mi_20261225.json'))
  assert.throws(
    () => buildResearchMarketHistory({ podcastRoot: root, episodeArg: 'ep86', asOfDate, stockIds: ['9999', '9998'] }),
    /RESEARCH_SYMLINK/,
  )
})
