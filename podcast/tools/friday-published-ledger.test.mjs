import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const TOOLS_DIR = path.dirname(fileURLToPath(import.meta.url))
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const encode = value => `${JSON.stringify(value, null, 2)}\n`
const readJson = file => JSON.parse(fs.readFileSync(file, 'utf8'))

const FAKE_STOCKS = [
  { code: '9999', name: '測試甲', market: 'twse', pos: '偷偷埋伏', quadrant: 1 },
  { code: '9998', name: '測試乙', market: 'twse', pos: '追高別上', quadrant: 2 },
  { code: '9997', name: '測試丙', market: 'tpex', pos: '流出要避', quadrant: 3 },
  { code: '9996', name: '測試丁', market: 'twse', pos: '看戲別當佈局', quadrant: 4 },
]

function makeOfficialList(rowsTwse = FAKE_STOCKS.filter(s => s.market === 'twse'), rowsTpex = FAKE_STOCKS.filter(s => s.market === 'tpex')) {
  const receipt = (url, rows) => {
    const raw = encode({ status: 200, final_url: url, redirect_chain: [], body_base64: Buffer.from(JSON.stringify(rows)).toString('base64') })
    return { fetch_receipt_base64: Buffer.from(raw).toString('base64'), fetch_receipt_sha256: sha(raw) }
  }
  const twseUrl = 'https://openapi.twse.com.tw/v1/opendata/t187ap03_L'
  const tpexUrl = 'https://www.tpex.org.tw/openapi/v1/mopsfin_t187ap03_O'
  return {
    sources: [
      { market: 'twse', url: twseUrl, ...receipt(twseUrl, rowsTwse.map(r => ({ 公司代號: r.code, 公司簡稱: r.name }))) },
      { market: 'tpex', url: tpexUrl, ...receipt(tpexUrl, rowsTpex.map(r => ({ SecuritiesCompanyCode: r.code, CompanyName: r.name }))) },
    ],
  }
}

function makeFetcher({
  startDate = '2026-12-24',
  endDate = '2026-12-31',
  sessionDates = ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31'],
  closedDates = ['2026-12-25'],
  closes = {}, // { code: { start, end, mid? } }
  benchmarkTotal = { start: 10000, end: 10000 },
  benchmarkPrice = { start: 10000, end: 10000 },
  twseDividends = [], // [{ code, date: '115年12月29日', cash: '5.0' }]
  fail = false,
} = {}) {
  const openSet = new Set([startDate, ...sessionDates])
  const closedSet = new Set(closedDates)
  const ymd = d => d.replaceAll('-', '')
  const rocSlash = d => `${Number(d.slice(0, 4)) - 1911}/${d.slice(5, 7)}/${d.slice(8, 10)}`
  const isoFromYmd = s => `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`
  const isoFromTpex = s => decodeURIComponent(s).replaceAll('/', '-')
  const wrap = obj => ({ json: obj, fromCache: false, raw_sha256: sha(JSON.stringify(obj)) })

  return async url => {
    if (fail) throw new Error('NETWORK_UNAVAILABLE')
    const u = new URL(url)
    if (u.pathname === '/rwd/zh/afterTrading/MI_INDEX' && u.searchParams.get('type') === 'ALLBUT0999') {
      const date = isoFromYmd(u.searchParams.get('date'))
      if (closedSet.has(date) || !openSet.has(date)) {
        return wrap({ stat: '很抱歉，沒有符合條件的資料!', date: ymd(date), tables: [] })
      }
      const data = FAKE_STOCKS.filter(s => s.market === 'twse').map(s => {
        const c = closes[s.code] ?? { start: 100, end: 100 }
        const price = date === startDate ? c.start : date === endDate ? c.end : (c.mid ?? c.start)
        return [s.code, s.name, String(price)]
      })
      return wrap({
        stat: 'OK',
        date: ymd(date),
        tables: [
          { title: '每日收盤行情(全部(不含權證、牛熊證))', fields: ['證券代號', '證券名稱', '收盤價'], data },
          {
            title: '價格指數(臺灣證券交易所)',
            fields: ['指數', '收盤指數'],
            data: [['發行量加權股價指數', String(date === endDate ? benchmarkPrice.end : benchmarkPrice.start)]],
          },
        ],
      })
    }
    if (u.pathname === '/www/zh-tw/afterTrading/dailyQuotes') {
      const date = isoFromTpex(u.searchParams.get('date'))
      if (closedSet.has(date) || !openSet.has(date)) {
        return wrap({ stat: 'ok', date: ymd(date), tables: [{ title: '上櫃股票行情', fields: ['代號', '名稱', '收盤'], data: [] }] })
      }
      const data = FAKE_STOCKS.filter(s => s.market === 'tpex').map(s => {
        const c = closes[s.code] ?? { start: 100, end: 100 }
        const price = date === startDate ? c.start : date === endDate ? c.end : (c.mid ?? c.start)
        return [s.code, s.name, String(price)]
      })
      return wrap({ stat: 'ok', date: ymd(date), tables: [{ title: '上櫃股票行情', fields: ['代號', '名稱', '收盤'], data }] })
    }
    if (u.pathname === '/rwd/zh/afterTrading/MI_INDEX' && u.searchParams.get('type') === 'IND') {
      const date = isoFromYmd(u.searchParams.get('date'))
      const totalVal = date === endDate ? benchmarkTotal.end : benchmarkTotal.start
      const priceVal = date === endDate ? benchmarkPrice.end : benchmarkPrice.start
      return wrap({
        stat: 'OK',
        date: ymd(date),
        tables: [
          { title: '報酬指數(臺灣證券交易所)', fields: ['報酬指數', '收盤指數'], data: [['發行量加權股價報酬指數', String(totalVal)]] },
          { title: '價格指數(臺灣證券交易所)', fields: ['指數', '收盤指數'], data: [['發行量加權股價指數', String(priceVal)]] },
        ],
      })
    }
    if (u.pathname === '/rwd/zh/exRight/TWT49U') {
      const strDate = u.searchParams.get('startDate')
      const endDateParam = u.searchParams.get('endDate')
      const rows = twseDividends.map(d => [d.date, d.code, d.name ?? '測試甲', '100', '95', d.cash, '息', '', ''])
      return wrap({
        stat: 'OK',
        strDate,
        endDate: endDateParam,
        fields: ['資料日期', '股票代號', '股票名稱', '除權息前收盤價', '除權息參考價', '權值+息值', '權/息', '詳細資料', '最近一次申報資料'],
        data: rows,
      })
    }
    if (u.pathname === '/openapi/v1/tpex_exright_prepost') {
      return wrap([{
        SecuritiesCompanyCode: '9990',
        ExRrightsExDividendDate: rocSlash(startDate),
        CashDividend: '0',
        StockDividendRatio: '0',
        SubscriptionRatioToNewSharesIssued: '0',
        SubscriptionPricePerShare: '0',
      }])
    }
    if (u.pathname === '/exchangeReport/TWTAUU') {
      return wrap({
        stat: 'OK',
        title: '減資恢復買賣參考價格',
        strDate: u.searchParams.get('startDate'),
        endDate: u.searchParams.get('endDate'),
        fields: ['恢復買賣日期', '股票代號'],
        data: [],
      })
    }
    if (u.pathname === '/exchangeReport/TWTB8U') {
      return wrap({
        stat: 'OK',
        title: '變更股票面額恢復買賣參考價格',
        params: { action: 'TWTB8U', startDate: u.searchParams.get('startDate'), endDate: u.searchParams.get('endDate'), response: 'json' },
        fields: ['恢復買賣日期', '股票代號'],
        data: [],
      })
    }
    if (u.pathname === '/openapi/v1/tpex_spendi_history') {
      return wrap([{ SecuritiesCompanyCode: '9990', DateOfSuspendedTrading: '115/01/02', DateOfResumedTrading: '115/01/03' }])
    }
    throw new Error(`Unexpected URL in mock fetcher: ${url}`)
  }
}

function makeFixture(t, {
  sourceEp = 'ep84',
  revealEp = 'ep86',
  sourceAir = '2026-12-25',
  revealAir = '2027-01-01',
  revealStatus = 'published',
  active = revealEp,
  historyInit = { schema_version: 1, weeks: [{ episode: 60, note: 'untouched' }] },
} = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'friday-pub-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const receivedRoot = path.join(root, 'data/drive-received')
  fs.mkdirSync(path.join(root, 'tools'), { recursive: true })
  fs.mkdirSync(path.join(root, sourceEp), { recursive: true })
  fs.mkdirSync(path.join(root, revealEp), { recursive: true })
  const writeJson = (rel, value) => {
    const dest = path.join(root, rel)
    fs.mkdirSync(path.dirname(dest), { recursive: true })
    fs.writeFileSync(dest, encode(value))
  }
  const registry = {
    schema_version: 1,
    active_episode: active,
    episodes: {
      [sourceEp]: { episode: Number(sourceEp.slice(2)), air_date: sourceAir, weekday: 'fri', slot_type: 'fri', previous_published_episode: `ep${Number(sourceEp.slice(2)) - 1}`, status: 'published', exception: null },
      [revealEp]: { episode: Number(revealEp.slice(2)), air_date: revealAir, weekday: 'fri', slot_type: 'fri', previous_published_episode: sourceEp, status: revealStatus, exception: null },
    },
  }
  writeJson('episode-registry.json', registry)
  writeJson('tools/biaotai-history.json', historyInit)

  const alerts = []
  const sendAlert = async ({ title, body, once }) => {
    const key = sha(`${title}\n${body}`)
    if (once && alerts.some(a => a.key === key)) return { action: 'deduped', key }
    alerts.push({ key, title, body, once: Boolean(once) })
    return { action: 'notified', key }
  }

  const writePublished = (ep, filename, payload) => {
    const dest = path.join(receivedRoot, ep, 'cards/published', filename)
    fs.mkdirSync(path.dirname(dest), { recursive: true })
    fs.writeFileSync(dest, typeof payload === 'string' ? payload : encode(payload))
    return dest
  }

  const sourcePayload = (ep, nextRows, opts = {}) => ({
    schema: 'friday-published/v1',
    episode: ep.toUpperCase(),
    platform: 'instagram',
    publication_id: opts.publication_id ?? `pub-${ep}`,
    published_at: opts.published_at ?? `${sourceAir}T18:00:00+08:00`,
    caption: opts.caption ?? nextRows.map(r => `${r.pos} ${r.name}`).join('；'),
    alt_texts: opts.alt_texts ?? ['封面', '上週開獎', '矩陣', nextRows.map(r => `${r.pos} ${r.name}`).join(' ')],
    last: opts.last ?? [],
    next: nextRows,
  })

  const revealPayload = (ep, lastRows, opts = {}) => ({
    schema: 'friday-published/v1',
    episode: ep.toUpperCase(),
    platform: 'instagram',
    publication_id: opts.publication_id ?? `pub-${ep}`,
    published_at: opts.published_at ?? `${revealAir}T18:00:00+08:00`,
    caption: opts.caption ?? lastRows.map(r => `${r.pos} ${r.name} ${r.verdict}`).join('；'),
    alt_texts: opts.alt_texts ?? ['封面', lastRows.map(r => `${r.pos} ${r.name} ${r.verdict}`).join(' '), '矩陣', '排行'],
    last: lastRows,
    next: opts.next ?? [
      { pos: '偷偷埋伏', code: null, name: '空手' },
      { pos: '追高別上', code: null, name: '空手' },
      { pos: '流出要避', code: null, name: '空手' },
      { pos: '看戲別當佈局', code: null, name: '空手' },
    ],
  })

  const officialList = makeOfficialList()
  const fetchOfficialList = async () => officialList

  return { root, receivedRoot, alerts, sendAlert, writeJson, writePublished, sourcePayload, revealPayload, officialList, fetchOfficialList, registry }
}

const THREE_PLUS_EMPTY_NEXT = [
  { pos: '偷偷埋伏', code: null, name: '空手' },
  { pos: '追高別上', code: '9998', name: '測試乙' },
  { pos: '流出要避', code: '9997', name: '測試丙' },
  { pos: '看戲別當佈局', code: '9996', name: '測試丁' },
]
const THREE_LAST_VALID = [
  { pos: '流出要避', code: '9997', name: '測試丙', verdict: '失準' },
  { pos: '追高別上', code: '9998', name: '測試乙', verdict: '平手' },
  { pos: '看戲別當佈局', code: '9996', name: '測試丁', verdict: '中' },
]
const THREE_CLOSES = {
  '9998': { start: 100, end: 101 }, // +1% vs 0% -> 平手
  '9997': { start: 100, end: 105 }, // +5% vs 0% -> 失準 (underperform)
  '9996': { start: 100, end: 95 },  // -5% vs 0% -> 中 (underperform)
}

test('happy path: 3 stocks + 1 empty slot (r0 draft has 4), dry-run writes nothing, --write records without published-calls.json', async t => {
  const { recordFridayPublished, verifyFridayPublishedLedger } = await import('./lib/friday-published-ledger.mjs')
  const f = makeFixture(t)
  // cards/r0 draft has 4 stocks -> must NOT interfere
  f.writeJson('data/drive-received/ep84/cards/r0/card-data.json', { stocks: ['9999', '9998', '9997', '9996'] })
  f.writePublished('ep84', 'friday-published.json', f.sourcePayload('ep84', THREE_PLUS_EMPTY_NEXT))
  f.writePublished('ep86', 'friday-published.json', f.revealPayload('ep86', THREE_LAST_VALID))
  const fetcher = makeFetcher({ closes: THREE_CLOSES })
  const historyBefore = fs.readFileSync(path.join(f.root, 'tools/biaotai-history.json'), 'utf8')
  const now = new Date('2027-01-03T19:00:00+08:00')

  // Dry run
  const preview = await recordFridayPublished({
    podcastDir: f.root, receivedRoot: f.receivedRoot, episodeArg: 'ep84',
    write: false, now, fetchOfficialList: f.fetchOfficialList, fetcher, sendAlert: f.sendAlert,
  })
  assert.equal(preview.status, 'PREVIEW_PASS')
  assert.equal(fs.existsSync(path.join(f.root, 'ep84/friday-published')), false)
  assert.equal(fs.existsSync(path.join(f.root, 'ep86/scoring-population.json')), false)
  assert.equal(fs.readFileSync(path.join(f.root, 'tools/biaotai-history.json'), 'utf8'), historyBefore)

  // Write
  const written = await recordFridayPublished({
    podcastDir: f.root, receivedRoot: f.receivedRoot, episodeArg: 'ep84',
    write: true, now, fetchOfficialList: f.fetchOfficialList, fetcher, sendAlert: f.sendAlert,
  })
  assert.equal(written.status, 'RECORDED')
  assert.equal(fs.existsSync(path.join(f.root, 'ep84/published-calls.json')), false)
  for (const name of ['source.json', 'reveal.json', 'registry.json', 'official-list.json', 'official-prices.json', 'result.json']) {
    assert.ok(fs.existsSync(path.join(f.root, 'ep84/friday-published', name)), `missing ${name}`)
  }
  const scoring = readJson(path.join(f.root, 'ep86/scoring-population.json'))
  assert.equal(scoring.source, 'friday-published')
  assert.equal(scoring.episode, 'EP86')
  assert.equal(scoring.call_episode, 'EP84')
  assert.equal(scoring.items.length, 3)
  assert.deepEqual(scoring.expected_strip, { 大中: 0, 中: 1, 失準: 1, 平手: 1 })
  assert.equal(scoring.hit_rate_pct, 50)
  // Holiday week 1/1 window check: 2026-12-25 closed -> 2026-12-24; 2027-01-01 closed -> 2026-12-31
  assert.deepEqual(scoring.price_window, { start: '2026-12-24', end: '2026-12-31', source: 'registry complete-session close-to-close' })

  const history = readJson(path.join(f.root, 'tools/biaotai-history.json'))
  assert.deepEqual(history.weeks, [{ episode: 60, note: 'untouched' }])
  assert.equal(history.friday_published_results.length, 1)
  assert.equal(history.friday_published_results[0].episode, 'EP84')

  // Offline verify passes
  assert.equal(verifyFridayPublishedLedger({ podcastDir: f.root, episode: 'ep84' }).status, 'VERIFIED')

  // calls-stats.mjs compatibility
  fs.copyFileSync(path.join(TOOLS_DIR, 'calls-stats.mjs'), path.join(f.root, 'tools/calls-stats.mjs'))
  const stats = spawnSync(process.execPath, [path.join(f.root, 'tools/calls-stats.mjs'), '--md', '--as-of', '2027-01-04'], { encoding: 'utf8' })
  assert.equal(stats.status, 0, stats.stderr)
  assert.match(stats.stdout, /EP86.*2027-01-01.*EP84.*3.*0.*1.*1.*1.*50\.0%/u)
})

test('validation failures write zero files, send 1 alert with reason, and dedupe on rerun', async t => {
  const cases = [
    ['missing-stock', f => f.revealPayload('ep86', THREE_LAST_VALID.slice(0, 2)), /名單|缺/u],
    ['extra-stock', f => f.revealPayload('ep86', [...THREE_LAST_VALID, { pos: '偷偷埋伏', code: '9999', name: '測試甲', verdict: '平手' }]), /名單|多/u],
    ['wrong-pos', f => f.revealPayload('ep86', [
      { ...THREE_LAST_VALID[0], pos: '追高別上' }, THREE_LAST_VALID[1], THREE_LAST_VALID[2],
    ]), /位置|名單/u],
    ['wrong-verdict', f => f.revealPayload('ep86', [
      { ...THREE_LAST_VALID[0], verdict: '中' }, THREE_LAST_VALID[1], THREE_LAST_VALID[2],
    ]), /9997.*測試丙.*中.*失準/u],
    ['alt-missing-stock', f => f.revealPayload('ep86', THREE_LAST_VALID, {
      alt_texts: ['封面', '測試乙 平手 測試丙 失準', '矩陣', '排行'],
    }), /替代文字|測試丁/u],
    ['future-published-at', f => f.revealPayload('ep86', THREE_LAST_VALID, {
      published_at: '2027-02-01T18:00:00+08:00',
    }), /published_at|未來/u],
    ['no-tz-published-at', f => f.revealPayload('ep86', THREE_LAST_VALID, {
      published_at: '2027-01-01T18:00:00',
    }), /published_at|時區/u],
    ['invalid-json', () => '{bad-json', /JSON/u],
    ['missing-field', f => {
      const p = f.revealPayload('ep86', THREE_LAST_VALID)
      delete p.publication_id
      return p
    }, /publication_id/u],
    ['renamed-field', f => {
      const p = f.revealPayload('ep86', THREE_LAST_VALID)
      delete p.alt_texts
      p.image_alts = ['a', 'b']
      return p
    }, /alt_texts/u],
    ['wrong-official-name', f => f.revealPayload('ep86', THREE_LAST_VALID.map(r => r.code === '9998' ? { ...r, name: '錯名字' } : r)), /官方|名單/u],
  ]
  const { recordFridayPublished } = await import('./lib/friday-published-ledger.mjs')
  for (const [name, makeReveal, pattern] of cases) {
    await t.test(name, async st => {
      const f = makeFixture(st)
      f.writePublished('ep84', 'friday-published.json', f.sourcePayload('ep84', THREE_PLUS_EMPTY_NEXT))
      f.writePublished('ep86', 'friday-published.json', makeReveal(f))
      const opts = {
        podcastDir: f.root, receivedRoot: f.receivedRoot, episodeArg: 'ep84',
        write: true, now: new Date('2027-01-03T19:00:00+08:00'),
        fetchOfficialList: f.fetchOfficialList, fetcher: makeFetcher({ closes: THREE_CLOSES }), sendAlert: f.sendAlert,
      }
      const r1 = await recordFridayPublished(opts)
      assert.notEqual(r1.status, 'RECORDED', name)
      assert.equal(fs.existsSync(path.join(f.root, 'ep84/friday-published')), false, name)
      assert.equal(fs.existsSync(path.join(f.root, 'ep86/scoring-population.json')), false, name)
      assert.equal(f.alerts.length, 1, `${name}: expected 1 alert, got ${JSON.stringify(f.alerts)}`)
      assert.match(f.alerts[0].body, pattern, `${name}: ${f.alerts[0].body}`)
      // Rerun dedupes
      await recordFridayPublished(opts)
      assert.equal(f.alerts.length, 1, `${name}: rerun must not resend`)
    })
  }
})

test('ex-dividend week: total-return excess gives 中 while price-index gives 平手', async t => {
  const { recordFridayPublished, evaluateFridayPublishedVerdict } = await import('./lib/friday-published-ledger.mjs')
  const f = makeFixture(t)
  const nextRows = [
    { pos: '偷偷埋伏', code: '9999', name: '測試甲' },
    { pos: '追高別上', code: null, name: '空手' },
    { pos: '流出要避', code: null, name: '空手' },
    { pos: '看戲別當佈局', code: null, name: '空手' },
  ]
  // 9999: price 100 -> 100 (raw 0%), cash dividend 3.0 (total return +3%)
  // Total-return benchmark: 10000 -> 10050 (+0.5%) -> total excess = +2.5% -> 中
  // Price-index benchmark: 10000 -> 10100 (+1.0%) -> price-index excess (raw) = -1.0% -> 平手
  // Even if someone wrongly subtracted price-index from adj_pct: 3.0 - 1.0 = 2.0 -> 平手!
  const fetcher = makeFetcher({
    closes: { '9999': { start: 100, end: 100 } },
    benchmarkTotal: { start: 10000, end: 10050 },
    benchmarkPrice: { start: 10000, end: 10100 },
    twseDividends: [{ code: '9999', date: '115年12月29日', cash: '3.0' }],
  })
  // Explicit proof that using price index would yield 平手, NOT 中
  assert.equal(evaluateFridayPublishedVerdict({ episodeNumber: 84, quadrant: 1, excessPp: 3.0 - 1.0 }), '平手')
  assert.equal(evaluateFridayPublishedVerdict({ episodeNumber: 84, quadrant: 1, excessPp: 3.0 - 0.5 }), '中')

  f.writePublished('ep84', 'friday-published.json', f.sourcePayload('ep84', nextRows))
  f.writePublished('ep86', 'friday-published.json', f.revealPayload('ep86', [
    { pos: '偷偷埋伏', code: '9999', name: '測試甲', verdict: '中' },
  ]))
  const res = await recordFridayPublished({
    podcastDir: f.root, receivedRoot: f.receivedRoot, episodeArg: 'ep84',
    write: true, now: new Date('2027-01-03T19:00:00+08:00'),
    fetchOfficialList: f.fetchOfficialList, fetcher, sendAlert: f.sendAlert,
  })
  assert.equal(res.status, 'RECORDED', JSON.stringify(res))
  const scoring = readJson(path.join(f.root, 'ep86/scoring-population.json'))
  assert.equal(scoring.items[0].verdict, '中')
  assert.equal(scoring.items[0].excess_pp, 2.5)
})

test('exact boundary thresholds for EP84+ and EP82', async () => {
  const { evaluateFridayPublishedVerdict } = await import('./lib/friday-published-ledger.mjs')
  // EP84 outperform (Q1)
  for (const [pp, want] of [
    [-10, '失準'], [-9.9999, '失準'], [-2.0001, '失準'], [-2, '平手'],
    [2, '平手'], [2.0001, '中'], [9.9999, '中'], [10, '大中'],
  ]) assert.equal(evaluateFridayPublishedVerdict({ episodeNumber: 84, quadrant: 1, excessPp: pp }), want, `EP84 Q1 ${pp}`)

  // EP84 underperform (Q2/Q3/Q4)
  for (const q of [2, 3, 4]) {
    for (const [pp, want] of [
      [-10, '大中'], [-9.9999, '中'], [-2.0001, '中'], [-2, '平手'],
      [2, '平手'], [2.0001, '失準'], [9.9999, '失準'], [10, '失準'],
    ]) assert.equal(evaluateFridayPublishedVerdict({ episodeNumber: 84, quadrant: q, excessPp: pp }), want, `EP84 Q${q} ${pp}`)
  }

  // EP82 special ruler: |excess| <= 10 is 平手; > 10 is 中/失準 (no 大中)
  for (const [pp, want] of [
    [-10.0001, '失準'], [-10, '平手'], [10, '平手'], [10.0001, '中'],
  ]) assert.equal(evaluateFridayPublishedVerdict({ episodeNumber: 82, quadrant: 1, excessPp: pp }), want, `EP82 Q1 ${pp}`)
  for (const q of [2, 3, 4]) {
    for (const [pp, want] of [
      [-10.0001, '中'], [-10, '平手'], [10, '平手'], [10.0001, '失準'],
    ]) assert.equal(evaluateFridayPublishedVerdict({ episodeNumber: 82, quadrant: q, excessPp: pp }), want, `EP82 Q${q} ${pp}`)
  }
})

test('EP82 requires total-return and price-index verdicts to agree', async t => {
  const { recordFridayPublished } = await import('./lib/friday-published-ledger.mjs')
  const f = makeFixture(t, { sourceEp: 'ep82', revealEp: 'ep84', sourceAir: '2026-12-18', revealAir: '2026-12-25' })
  const nextRows = [
    { pos: '偷偷埋伏', code: '9999', name: '測試甲' },
    { pos: '追高別上', code: null, name: '空手' },
    { pos: '流出要避', code: null, name: '空手' },
    { pos: '看戲別當佈局', code: null, name: '空手' },
  ]
  f.writePublished('ep82', 'friday-published.json', f.sourcePayload('ep82', nextRows, { published_at: '2026-12-20T18:00:00+08:00' }))
  f.writePublished('ep84', 'friday-published.json', f.revealPayload('ep84', [
    { pos: '偷偷埋伏', code: '9999', name: '測試甲', verdict: '中' },
  ], { published_at: '2026-12-27T18:00:00+08:00' }))

  // Divergent: total excess = 10.5 (中), price-index excess = 9.5 (平手) -> must BLOCK & alert
  const divergent = makeFetcher({
    startDate: '2026-12-18', endDate: '2026-12-24',
    sessionDates: ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24'],
    closedDates: ['2026-12-25'],
    closes: { '9999': { start: 100, end: 111 } },
    benchmarkTotal: { start: 10000, end: 10050 }, // +0.5% -> +10.5pp (中)
    benchmarkPrice: { start: 10000, end: 10150 }, // +1.5% -> +9.5pp (平手)
  })
  const blocked = await recordFridayPublished({
    podcastDir: f.root, receivedRoot: f.receivedRoot, episodeArg: 'ep82',
    write: true, now: new Date('2026-12-27T19:00:00+08:00'),
    fetchOfficialList: f.fetchOfficialList, fetcher: divergent, sendAlert: f.sendAlert,
  })
  assert.notEqual(blocked.status, 'RECORDED')
  assert.equal(f.alerts.length, 1)
  assert.match(f.alerts[0].body, /價指數|不一致/u)

  // Agreeing: both give 中 -> RECORDED
  const agreeing = makeFetcher({
    startDate: '2026-12-18', endDate: '2026-12-24',
    sessionDates: ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24'],
    closedDates: ['2026-12-25'],
    closes: { '9999': { start: 100, end: 112 } },
    benchmarkTotal: { start: 10000, end: 10050 },
    benchmarkPrice: { start: 10000, end: 10080 },
  })
  const ok = await recordFridayPublished({
    podcastDir: f.root, receivedRoot: f.receivedRoot, episodeArg: 'ep82',
    write: true, now: new Date('2026-12-27T19:00:00+08:00'),
    fetchOfficialList: f.fetchOfficialList, fetcher: agreeing, sendAlert: f.sendAlert,
  })
  assert.equal(ok.status, 'RECORDED', JSON.stringify(ok))
})

test('official fetch failure stays quiet for 24h, then alerts once', async t => {
  const { recordFridayPublished } = await import('./lib/friday-published-ledger.mjs')
  const f = makeFixture(t)
  f.writePublished('ep84', 'friday-published.json', f.sourcePayload('ep84', THREE_PLUS_EMPTY_NEXT))
  f.writePublished('ep86', 'friday-published.json', f.revealPayload('ep86', THREE_LAST_VALID))
  const failing = makeFetcher({ fail: true })

  const base = Date.parse('2027-01-03T19:00:00+08:00')
  const runAt = ms => recordFridayPublished({
    podcastDir: f.root, receivedRoot: f.receivedRoot, episodeArg: 'ep84',
    write: true, now: new Date(ms), fetchOfficialList: f.fetchOfficialList, fetcher: failing, sendAlert: f.sendAlert,
  })
  assert.equal((await runAt(base)).status, 'FETCH_PENDING')
  assert.equal(f.alerts.length, 0)
  assert.equal((await runAt(base + 23 * 3600_000 + 59 * 60_000)).status, 'FETCH_PENDING')
  assert.equal(f.alerts.length, 0)
  assert.equal((await runAt(base + 24 * 3600_000)).status, 'FETCH_FAILED')
  assert.equal(f.alerts.length, 1)
  assert.equal((await runAt(base + 25 * 3600_000)).status, 'FETCH_FAILED')
  assert.equal(f.alerts.length, 1)
  assert.equal(fs.existsSync(path.join(f.root, 'ep84/friday-published')), false)
})

test('waiting, non-consecutive Friday, idempotency, post-ledger -2 drift, crash recovery, and concurrency', async t => {
  const { recordFridayPublished } = await import('./lib/friday-published-ledger.mjs')
  // Missing one file -> quiet wait
  const fWait = makeFixture(t)
  fWait.writePublished('ep84', 'friday-published.json', fWait.sourcePayload('ep84', THREE_PLUS_EMPTY_NEXT))
  const w1 = await recordFridayPublished({
    podcastDir: fWait.root, receivedRoot: fWait.receivedRoot, episodeArg: 'ep84',
    write: true, now: new Date('2027-01-03T19:00:00+08:00'),
    fetchOfficialList: fWait.fetchOfficialList, fetcher: makeFetcher({ closes: THREE_CLOSES }), sendAlert: fWait.sendAlert,
  })
  assert.equal(w1.status, 'WAITING')
  assert.equal(fWait.alerts.length, 0)

  // Window not closed yet -> quiet wait
  fWait.writePublished('ep86', 'friday-published.json', fWait.revealPayload('ep86', THREE_LAST_VALID))
  const w2 = await recordFridayPublished({
    podcastDir: fWait.root, receivedRoot: fWait.receivedRoot, episodeArg: 'ep84',
    write: true, now: new Date('2026-12-31T13:29:00+08:00'),
    fetchOfficialList: fWait.fetchOfficialList, fetcher: makeFetcher({ closes: THREE_CLOSES }), sendAlert: fWait.sendAlert,
  })
  assert.equal(w2.status, 'WAITING')
  assert.equal(fWait.alerts.length, 0)

  // Cancelled reveal Friday -> does not record, alerts once
  const fCancel = makeFixture(t, { revealStatus: 'cancelled' })
  fCancel.writePublished('ep84', 'friday-published.json', fCancel.sourcePayload('ep84', THREE_PLUS_EMPTY_NEXT))
  fCancel.writePublished('ep86', 'friday-published.json', fCancel.revealPayload('ep86', THREE_LAST_VALID))
  const c1 = await recordFridayPublished({
    podcastDir: fCancel.root, receivedRoot: fCancel.receivedRoot, episodeArg: 'ep84',
    write: true, now: new Date('2027-01-03T19:00:00+08:00'),
    fetchOfficialList: fCancel.fetchOfficialList, fetcher: makeFetcher({ closes: THREE_CLOSES }), sendAlert: fCancel.sendAlert,
  })
  assert.equal(c1.status, 'NON_CONSECUTIVE_FRIDAY')
  assert.equal(fCancel.alerts.length, 1)

  // Idempotency, post-ledger -2 drift, and crash recovery
  const f = makeFixture(t)
  f.writePublished('ep84', 'friday-published.json', f.sourcePayload('ep84', THREE_PLUS_EMPTY_NEXT))
  f.writePublished('ep86', 'friday-published.json', f.revealPayload('ep86', THREE_LAST_VALID))
  const fetcher = makeFetcher({ closes: THREE_CLOSES })
  const r1 = await recordFridayPublished({
    podcastDir: f.root, receivedRoot: f.receivedRoot, episodeArg: 'ep84',
    write: true, now: new Date('2027-01-03T19:00:00+08:00'),
    fetchOfficialList: f.fetchOfficialList, fetcher, sendAlert: f.sendAlert,
  })
  assert.equal(r1.status, 'RECORDED')
  const historyBytes = fs.readFileSync(path.join(f.root, 'tools/biaotai-history.json'), 'utf8')
  const r2 = await recordFridayPublished({
    podcastDir: f.root, receivedRoot: f.receivedRoot, episodeArg: 'ep84',
    write: true, now: new Date('2027-01-03T19:05:00+08:00'),
    fetchOfficialList: f.fetchOfficialList, fetcher, sendAlert: f.sendAlert,
  })
  assert.equal(r2.status, 'ALREADY_RECORDED')
  assert.equal(fs.readFileSync(path.join(f.root, 'tools/biaotai-history.json'), 'utf8'), historyBytes)

  // Post-ledger -2.json arrives with changed verdict -> ledger untouched, 1 alert
  f.writePublished('ep86', 'friday-published-2.json', f.revealPayload('ep86', [
    { ...THREE_LAST_VALID[0], verdict: '中' }, THREE_LAST_VALID[1], THREE_LAST_VALID[2],
  ], { publication_id: 'pub-ep86-v2' }))
  const rDrift = await recordFridayPublished({
    podcastDir: f.root, receivedRoot: f.receivedRoot, episodeArg: 'ep84',
    write: true, now: new Date('2027-01-03T19:10:00+08:00'),
    fetchOfficialList: f.fetchOfficialList, fetcher, sendAlert: f.sendAlert,
  })
  assert.equal(rDrift.status, 'POST_LEDGER_DRIFT')
  assert.equal(fs.readFileSync(path.join(f.root, 'tools/biaotai-history.json'), 'utf8'), historyBytes)
  assert.equal(f.alerts.length, 1)

  // Simulate half-written transaction -> rerun completes cleanly
  const fCrash = makeFixture(t)
  fCrash.writePublished('ep84', 'friday-published.json', fCrash.sourcePayload('ep84', THREE_PLUS_EMPTY_NEXT))
  fCrash.writePublished('ep86', 'friday-published.json', fCrash.revealPayload('ep86', THREE_LAST_VALID))
  const cRes = await recordFridayPublished({
    podcastDir: fCrash.root, receivedRoot: fCrash.receivedRoot, episodeArg: 'ep84',
    write: true, now: new Date('2027-01-03T19:00:00+08:00'),
    fetchOfficialList: fCrash.fetchOfficialList, fetcher, sendAlert: fCrash.sendAlert,
  })
  assert.equal(cRes.status, 'RECORDED')
  // Remove scoring-population and revert history (keeping .owner-ruled-friday-published/plan.json)
  fs.unlinkSync(path.join(fCrash.root, 'ep86/scoring-population.json'))
  fCrash.writeJson('tools/biaotai-history.json', { schema_version: 1, weeks: [{ episode: 60, note: 'untouched' }] })
  const resumed = await recordFridayPublished({
    podcastDir: fCrash.root, receivedRoot: fCrash.receivedRoot, episodeArg: 'ep84',
    write: true, now: new Date('2027-01-03T19:05:00+08:00'),
    fetchOfficialList: fCrash.fetchOfficialList, fetcher, sendAlert: fCrash.sendAlert,
  })
  assert.equal(resumed.status, 'RECORDED')
  assert.ok(fs.existsSync(path.join(fCrash.root, 'ep86/scoring-population.json')))
  assert.equal(readJson(path.join(fCrash.root, 'tools/biaotai-history.json')).friday_published_results.length, 1)

  // Concurrent run test via Promise.all
  const fConc = makeFixture(t)
  fConc.writePublished('ep84', 'friday-published.json', fConc.sourcePayload('ep84', THREE_PLUS_EMPTY_NEXT))
  fConc.writePublished('ep86', 'friday-published.json', fConc.revealPayload('ep86', THREE_LAST_VALID))
  const optsConc = {
    podcastDir: fConc.root, receivedRoot: fConc.receivedRoot, episodeArg: 'ep84',
    write: true, now: new Date('2027-01-03T19:00:00+08:00'),
    fetchOfficialList: fConc.fetchOfficialList, fetcher, sendAlert: fConc.sendAlert,
  }
  const [ca, cb] = await Promise.all([recordFridayPublished(optsConc), recordFridayPublished(optsConc)])
  assert.ok(['RECORDED', 'ALREADY_RECORDED'].includes(ca.status))
  assert.ok(['RECORDED', 'ALREADY_RECORDED'].includes(cb.status))
  assert.equal(readJson(path.join(fConc.root, 'tools/biaotai-history.json')).friday_published_results.length, 1)
})

test('TPEx CompanyAbbreviation matches, invalid calendar date rejected, and CLI smoke test', async t => {
  const { recordFridayPublished } = await import('./lib/friday-published-ledger.mjs')
  // TPEx stock with CompanyAbbreviation='測試丙' and CompanyName='測試丙股份有限公司'
  const fAbbr = makeFixture(t)
  const twseRows = FAKE_STOCKS.filter(s => s.market === 'twse').map(r => ({ 公司代號: r.code, 公司簡稱: r.name }))
  const tpexRows = [{ SecuritiesCompanyCode: '9997', CompanyAbbreviation: '測試丙', CompanyName: '測試丙股份有限公司' }]
  const receipt = (url, rows) => {
    const raw = encode({ status: 200, final_url: url, redirect_chain: [], body_base64: Buffer.from(JSON.stringify(rows)).toString('base64') })
    return { fetch_receipt_base64: Buffer.from(raw).toString('base64'), fetch_receipt_sha256: sha(raw) }
  }
  const twseUrl = 'https://openapi.twse.com.tw/v1/opendata/t187ap03_L'
  const tpexUrl = 'https://www.tpex.org.tw/openapi/v1/mopsfin_t187ap03_O'
  const officialWithAbbr = {
    sources: [
      { market: 'twse', url: twseUrl, ...receipt(twseUrl, twseRows) },
      { market: 'tpex', url: tpexUrl, ...receipt(tpexUrl, tpexRows) },
    ],
  }
  fAbbr.writePublished('ep84', 'friday-published.json', fAbbr.sourcePayload('ep84', THREE_PLUS_EMPTY_NEXT))
  fAbbr.writePublished('ep86', 'friday-published.json', fAbbr.revealPayload('ep86', THREE_LAST_VALID))
  const abbrRes = await recordFridayPublished({
    podcastDir: fAbbr.root, receivedRoot: fAbbr.receivedRoot, episodeArg: 'ep84',
    write: true, now: new Date('2027-01-03T19:00:00+08:00'),
    fetchOfficialList: async () => officialWithAbbr, fetcher: makeFetcher({ closes: THREE_CLOSES }), sendAlert: fAbbr.sendAlert,
  })
  assert.equal(abbrRes.status, 'RECORDED', JSON.stringify(abbrRes))

  // Invalid calendar date 2027-02-30 rejected
  const fBadDate = makeFixture(t)
  fBadDate.writePublished('ep84', 'friday-published.json', fBadDate.sourcePayload('ep84', THREE_PLUS_EMPTY_NEXT))
  fBadDate.writePublished('ep86', 'friday-published.json', fBadDate.revealPayload('ep86', THREE_LAST_VALID, { published_at: '2027-02-30T18:00:00+08:00' }))
  const badDateRes = await recordFridayPublished({
    podcastDir: fBadDate.root, receivedRoot: fBadDate.receivedRoot, episodeArg: 'ep84',
    write: true, now: new Date('2027-03-05T19:00:00+08:00'),
    fetchOfficialList: fBadDate.fetchOfficialList, fetcher: makeFetcher({ closes: THREE_CLOSES }), sendAlert: fBadDate.sendAlert,
  })
  assert.equal(badDateRes.status, 'INVALID')
  assert.match(fBadDate.alerts[0].body, /published_at/u)

  // Real CLI smoke test: missing file exits 0 quietly without writing
  const cliPath = path.join(TOOLS_DIR, 'record-friday-published.mjs')
  const fCli = makeFixture(t)
  fCli.writePublished('ep84', 'friday-published.json', fCli.sourcePayload('ep84', THREE_PLUS_EMPTY_NEXT))
  const cliWait = spawnSync(process.execPath, [cliPath, 'ep84', '--podcast-dir', fCli.root, '--received-root', fCli.receivedRoot, '--now', '2027-01-03T19:00:00+08:00'], { encoding: 'utf8' })
  assert.equal(cliWait.status, 0, cliWait.stderr)
  assert.equal(JSON.parse(cliWait.stdout).status, 'WAITING')
})

test('R1 regressions: M1 verdict binding, t11 中 boundary, M2 code:null guard, M3 timeoutMs, m2 fetch-clock reset', async t => {
  const { recordFridayPublished } = await import('./lib/friday-published-ledger.mjs')
  const baseNow = new Date('2027-01-03T19:00:00+08:00')

  // M1: swapped verdicts in semicolon and comma clauses must be blocked
  for (const [label, sep] of [['semicolon', '；'], ['comma', '，']]) {
    const f = makeFixture(t)
    f.writePublished('ep84', 'friday-published.json', f.sourcePayload('ep84', THREE_PLUS_EMPTY_NEXT))
    const swappedText = `追高別上 測試乙 平手${sep}流出要避 測試丙 中${sep}看戲別當佈局 測試丁 失準`
    f.writePublished('ep86', 'friday-published.json', f.revealPayload('ep86', THREE_LAST_VALID, {
      caption: swappedText,
      alt_texts: ['封面', swappedText, '矩陣', '排行'],
    }))
    const res = await recordFridayPublished({
      podcastDir: f.root, receivedRoot: f.receivedRoot, episodeArg: 'ep84',
      write: true, now: baseNow, fetchOfficialList: f.fetchOfficialList, fetcher: makeFetcher({ closes: THREE_CLOSES }), sendAlert: f.sendAlert,
    })
    assert.equal(res.status, 'INVALID', label)
    assert.equal(fs.existsSync(path.join(f.root, 'ep84/friday-published')), false, label)
    assert.equal(f.alerts.length, 1, label)
  }

  // M1: casual caption mentioning stock name + market chatter does NOT block when alt_texts match
  const fCap = makeFixture(t)
  fCap.writePublished('ep84', 'friday-published.json', fCap.sourcePayload('ep84', THREE_PLUS_EMPTY_NEXT))
  fCap.writePublished('ep86', 'friday-published.json', fCap.revealPayload('ep86', THREE_LAST_VALID, {
    caption: '盤中聊一下 追高別上 測試乙；流出要避 測試丙 最近失準節奏；看戲別當佈局 測試丁 觀察中',
    alt_texts: ['封面', '追高別上 測試乙 平手；流出要避 測試丙 失準；看戲別當佈局 測試丁 中', '矩陣', '排行'],
  }))
  assert.equal((await recordFridayPublished({
    podcastDir: fCap.root, receivedRoot: fCap.receivedRoot, episodeArg: 'ep84',
    write: true, now: baseNow, fetchOfficialList: fCap.fetchOfficialList, fetcher: makeFetcher({ closes: THREE_CLOSES }), sendAlert: fCap.sendAlert,
  })).status, 'RECORDED')

  // fix-t11-2: three real post wording formats must PASS
  const real1Next = [
    { pos: '偷偷埋伏', code: '9999', name: '測試甲' },
    { pos: '追高別上', code: '9998', name: '測試乙' },
    { pos: '流出要避', code: '9997', name: '測試丙' },
    { pos: '看戲別當佈局', code: '9996', name: '測試丁' },
  ]
  const real1Last = [
    { pos: '偷偷埋伏', code: '9999', name: '測試甲', verdict: '平手' },
    { pos: '追高別上', code: '9998', name: '測試乙', verdict: '平手' },
    { pos: '流出要避', code: '9997', name: '測試丙', verdict: '失準' },
    { pos: '看戲別當佈局', code: '9996', name: '測試丁', verdict: '失準' },
  ]
  const real1Alt = '上週 4 檔開獎，2 平手 2 失準：12/11 到 12/18 大盤漲 4.4%，測試甲漲 14.3%、測試乙漲 7.3% 算平手，測試丙漲 36.3%、測試丁漲 19.9% 算失準'
  const fReal1 = makeFixture(t)
  fReal1.writePublished('ep84', 'friday-published.json', fReal1.sourcePayload('ep84', real1Next))
  fReal1.writePublished('ep86', 'friday-published.json', fReal1.revealPayload('ep86', real1Last, {
    caption: '偷偷埋伏 測試甲 追高別上 測試乙 流出要避 測試丙 看戲別當佈局 測試丁',
    alt_texts: ['封面', real1Alt],
  }))
  assert.equal((await recordFridayPublished({
    podcastDir: fReal1.root, receivedRoot: fReal1.receivedRoot, episodeArg: 'ep84',
    write: true, now: baseNow, fetchOfficialList: fReal1.fetchOfficialList,
    fetcher: makeFetcher({ closes: { '9999': { start: 100, end: 101 }, '9998': { start: 100, end: 101 }, '9997': { start: 100, end: 105 }, '9996': { start: 100, end: 105 } } }),
    sendAlert: fReal1.sendAlert,
  })).status, 'RECORDED')

  const real2Next = [
    { pos: '偷偷埋伏', code: '9999', name: '測試甲' },
    { pos: '追高別上', code: '9998', name: '測試乙' },
    { pos: '流出要避', code: '9997', name: '測試丙' },
    { pos: '看戲別當佈局', code: null, name: '空手' },
  ]
  const real2Last = [
    { pos: '偷偷埋伏', code: '9999', name: '測試甲', verdict: '平手' },
    { pos: '追高別上', code: '9998', name: '測試乙', verdict: '平手' },
    { pos: '流出要避', code: '9997', name: '測試丙', verdict: '平手' },
  ]
  const real2Alt = '上週 3 檔，全部平手：12/18 到 12/24 大盤跌 1.0%，測試甲跌 2.5%、測試乙跌 7.6%、測試丙跌 0.9%'
  const fReal2 = makeFixture(t)
  fReal2.writePublished('ep84', 'friday-published.json', fReal2.sourcePayload('ep84', real2Next))
  fReal2.writePublished('ep86', 'friday-published.json', fReal2.revealPayload('ep86', real2Last, {
    caption: '偷偷埋伏 測試甲 追高別上 測試乙 流出要避 測試丙',
    alt_texts: ['封面', real2Alt],
  }))
  assert.equal((await recordFridayPublished({
    podcastDir: fReal2.root, receivedRoot: fReal2.receivedRoot, episodeArg: 'ep84',
    write: true, now: baseNow, fetchOfficialList: fReal2.fetchOfficialList,
    fetcher: makeFetcher({ closes: { '9999': { start: 100, end: 100 }, '9998': { start: 100, end: 100 }, '9997': { start: 100, end: 100 } } }),
    sendAlert: fReal2.sendAlert,
  })).status, 'RECORDED')

  // fix-t11-2 Rule 4: '1 中 2 平手' with 3 平手 in file -> INVALID
  const fCountBad = makeFixture(t)
  fCountBad.writePublished('ep84', 'friday-published.json', fCountBad.sourcePayload('ep84', real2Next))
  fCountBad.writePublished('ep86', 'friday-published.json', fCountBad.revealPayload('ep86', real2Last, {
    caption: '偷偷埋伏 測試甲 追高別上 測試乙 流出要避 測試丙',
    alt_texts: ['封面', '1 中 2 平手：12/18 到 12/24 大盤跌 1.0%，測試甲跌 2.5%、測試乙跌 7.6%、測試丙跌 0.9%'],
  }))
  assert.equal((await recordFridayPublished({
    podcastDir: fCountBad.root, receivedRoot: fCountBad.receivedRoot, episodeArg: 'ep84',
    write: true, now: baseNow, fetchOfficialList: fCountBad.fetchOfficialList,
    fetcher: makeFetcher({ closes: { '9999': { start: 100, end: 100 }, '9998': { start: 100, end: 100 }, '9997': { start: 100, end: 100 } } }),
    sendAlert: fCountBad.sendAlert,
  })).status, 'INVALID')

  const real3Next = [
    { pos: '偷偷埋伏', code: null, name: '空手' },
    { pos: '追高別上', code: '9999', name: '測試甲' },
    { pos: '流出要避', code: '9998', name: '測試乙' },
    { pos: '看戲別當佈局', code: null, name: '空手' },
  ]
  const real3Last = [
    { pos: '追高別上', code: '9999', name: '測試甲', verdict: '平手' },
    { pos: '流出要避', code: '9998', name: '測試乙', verdict: '平手' },
  ]
  const real3Alt = '測試甲 追高別上 比大盤 −1.4 個百分點 平手 測試乙 流出要避 比大盤 −6.5 個百分點 平手'
  const fReal3 = makeFixture(t)
  fReal3.writePublished('ep84', 'friday-published.json', fReal3.sourcePayload('ep84', real3Next))
  fReal3.writePublished('ep86', 'friday-published.json', fReal3.revealPayload('ep86', real3Last, {
    caption: '追高別上 測試甲 流出要避 測試乙',
    alt_texts: ['封面', real3Alt],
  }))
  assert.equal((await recordFridayPublished({
    podcastDir: fReal3.root, receivedRoot: fReal3.receivedRoot, episodeArg: 'ep84',
    write: true, now: baseNow, fetchOfficialList: fReal3.fetchOfficialList,
    fetcher: makeFetcher({ closes: { '9999': { start: 100, end: 100 }, '9998': { start: 100, end: 100 } } }),
    sendAlert: fReal3.sendAlert,
  })).status, 'RECORDED')

  // fix-t11-2 Rule 3: two alt_texts disagree on the same stock -> INVALID
  const fAltDiff = makeFixture(t)
  fAltDiff.writePublished('ep84', 'friday-published.json', fAltDiff.sourcePayload('ep84', THREE_PLUS_EMPTY_NEXT))
  fAltDiff.writePublished('ep86', 'friday-published.json', fAltDiff.revealPayload('ep86', THREE_LAST_VALID, {
    alt_texts: [
      '追高別上 測試乙 平手；流出要避 測試丙 失準；看戲別當佈局 測試丁 中',
      '流出要避 測試丙 中',
    ],
  }))
  assert.equal((await recordFridayPublished({
    podcastDir: fAltDiff.root, receivedRoot: fAltDiff.receivedRoot, episodeArg: 'ep84',
    write: true, now: baseNow, fetchOfficialList: fAltDiff.fetchOfficialList, fetcher: makeFetcher({ closes: THREE_CLOSES }), sendAlert: fAltDiff.sendAlert,
  })).status, 'INVALID')

  // 4-digit stock code immediately before verdict does NOT trigger count mismatch
  const fCodeBeforeV = makeFixture(t)
  fCodeBeforeV.writePublished('ep84', 'friday-published.json', fCodeBeforeV.sourcePayload('ep84', real3Next))
  fCodeBeforeV.writePublished('ep86', 'friday-published.json', fCodeBeforeV.revealPayload('ep86', real3Last, {
    alt_texts: ['測試甲 9999 追高別上 平手；測試乙 9998 流出要避 平手'],
  }))
  assert.equal((await recordFridayPublished({
    podcastDir: fCodeBeforeV.root, receivedRoot: fCodeBeforeV.receivedRoot, episodeArg: 'ep84',
    write: true, now: baseNow, fetchOfficialList: fCodeBeforeV.fetchOfficialList,
    fetcher: makeFetcher({ closes: { '9999': { start: 100, end: 100 }, '9998': { start: 100, end: 100 } } }),
    sendAlert: fCodeBeforeV.sendAlert,
  })).status, 'RECORDED')

  // M1: '盤中' must NOT satisfy verdict '中'
  const fPan = makeFixture(t)
  fPan.writePublished('ep84', 'friday-published.json', fPan.sourcePayload('ep84', THREE_PLUS_EMPTY_NEXT))
  fPan.writePublished('ep86', 'friday-published.json', fPan.revealPayload('ep86', THREE_LAST_VALID, {
    caption: '追高別上 測試乙 平手；流出要避 測試丙 失準；看戲別當佈局 測試丁 盤中走弱',
    alt_texts: ['封面', '追高別上 測試乙 平手；流出要避 測試丙 失準；看戲別當佈局 測試丁 盤中走弱', '矩陣', '排行'],
  }))
  assert.equal((await recordFridayPublished({
    podcastDir: fPan.root, receivedRoot: fPan.receivedRoot, episodeArg: 'ep84',
    write: true, now: baseNow, fetchOfficialList: fPan.fetchOfficialList, fetcher: makeFetcher({ closes: THREE_CLOSES }), sendAlert: fPan.sendAlert,
  })).status, 'INVALID')

  // t11 #1: company name containing '中' ('中假甲')
  const zhongList = makeOfficialList([{ code: '9999', name: '中假甲', market: 'twse' }], FAKE_STOCKS.filter(s => s.market === 'tpex'))
  const zhongNext = [
    { pos: '偷偷埋伏', code: '9999', name: '中假甲' },
    { pos: '追高別上', code: null, name: '空手' },
    { pos: '流出要避', code: null, name: '空手' },
    { pos: '看戲別當佈局', code: null, name: '空手' },
  ]
  const zhongLast = [{ pos: '偷偷埋伏', code: '9999', name: '中假甲', verdict: '中' }]
  const zhongFetcher = makeFetcher({ closes: { '9999': { start: 100, end: 105 } } }) // +5% -> 中
  for (const [label, altText, wantStatus] of [
    ['wrong-verdict-in-alt', '偷偷埋伏 中假甲漲 1% 算失準', 'INVALID'],
    ['suan-zhong', '偷偷埋伏 中假甲漲 15% 算中', 'RECORDED'],
  ]) {
    const fz = makeFixture(t)
    fz.writePublished('ep84', 'friday-published.json', fz.sourcePayload('ep84', zhongNext))
    fz.writePublished('ep86', 'friday-published.json', fz.revealPayload('ep86', zhongLast, {
      caption: altText, alt_texts: ['封面', altText, '矩陣', '排行'],
    }))
    const res = await recordFridayPublished({
      podcastDir: fz.root, receivedRoot: fz.receivedRoot, episodeArg: 'ep84',
      write: true, now: baseNow, fetchOfficialList: async () => zhongList, fetcher: zhongFetcher, sendAlert: fz.sendAlert,
    })
    assert.equal(res.status, wantStatus, `${label}: ${JSON.stringify(res)}`)
  }

  // M2: code: null with stock name, name: '空手' with non-null code, missing code key -> all INVALID
  for (const [label, badRow, revealLast] of [
    ['null-code-stock', { pos: '流出要避', code: null, name: '測試丙' }, THREE_LAST_VALID.slice(0, 2)],
    ['empty-name-with-code', { pos: '偷偷埋伏', code: '9999', name: '空手' }, THREE_LAST_VALID],
    ['missing-code-key', { pos: '流出要避', stock_id: '9997', name: '測試丙' }, THREE_LAST_VALID],
  ]) {
    const fm = makeFixture(t)
    const nextRows = THREE_PLUS_EMPTY_NEXT.map(r => r.pos === badRow.pos ? badRow : r)
    fm.writePublished('ep84', 'friday-published.json', fm.sourcePayload('ep84', nextRows))
    fm.writePublished('ep86', 'friday-published.json', fm.revealPayload('ep86', revealLast))
    const res = await recordFridayPublished({
      podcastDir: fm.root, receivedRoot: fm.receivedRoot, episodeArg: 'ep84',
      write: true, now: baseNow, fetchOfficialList: fm.fetchOfficialList, fetcher: makeFetcher({ closes: THREE_CLOSES }), sendAlert: fm.sendAlert,
    })
    assert.equal(res.status, 'INVALID', label)
    assert.equal(fs.existsSync(path.join(fm.root, 'ep84/friday-published')), false, label)
    assert.equal(fm.alerts.length, 1, label)
    if (label === 'null-code-stock') assert.match(fm.alerts[0].body, /測試丙/u)
  }

  // M3: timeoutMs records first_failed_at -> FETCH_PENDING then FETCH_FAILED after 24h
  const ft = makeFixture(t)
  ft.writePublished('ep84', 'friday-published.json', ft.sourcePayload('ep84', THREE_PLUS_EMPTY_NEXT))
  ft.writePublished('ep86', 'friday-published.json', ft.revealPayload('ep86', THREE_LAST_VALID))
  const hangingFetcher = () => new Promise(() => {})
  const rT1 = await recordFridayPublished({
    podcastDir: ft.root, receivedRoot: ft.receivedRoot, episodeArg: 'ep84',
    write: true, now: baseNow, timeoutMs: 40, fetchOfficialList: ft.fetchOfficialList, fetcher: hangingFetcher, sendAlert: ft.sendAlert,
  })
  assert.equal(rT1.status, 'FETCH_PENDING')
  assert.equal(ft.alerts.length, 0)
  const rT2 = await recordFridayPublished({
    podcastDir: ft.root, receivedRoot: ft.receivedRoot, episodeArg: 'ep84',
    write: true, now: new Date(baseNow.getTime() + 24 * 3600_000), timeoutMs: 40,
    fetchOfficialList: ft.fetchOfficialList, fetcher: hangingFetcher, sendAlert: ft.sendAlert,
  })
  assert.equal(rT2.status, 'FETCH_FAILED')
  assert.equal(ft.alerts.length, 1)

  // m2: fetch failure -> recovery with MISMATCH resets clock -> later failure is FETCH_PENDING
  const fReset = makeFixture(t)
  fReset.writePublished('ep84', 'friday-published.json', fReset.sourcePayload('ep84', THREE_PLUS_EMPTY_NEXT))
  fReset.writePublished('ep86', 'friday-published.json', fReset.revealPayload('ep86', [
    { ...THREE_LAST_VALID[0], verdict: '中' }, THREE_LAST_VALID[1], THREE_LAST_VALID[2],
  ]))
  const t0 = baseNow.getTime()
  assert.equal((await recordFridayPublished({
    podcastDir: fReset.root, receivedRoot: fReset.receivedRoot, episodeArg: 'ep84',
    write: true, now: new Date(t0), fetchOfficialList: fReset.fetchOfficialList, fetcher: makeFetcher({ fail: true }), sendAlert: fReset.sendAlert,
  })).status, 'FETCH_PENDING')
  assert.equal((await recordFridayPublished({
    podcastDir: fReset.root, receivedRoot: fReset.receivedRoot, episodeArg: 'ep84',
    write: true, now: new Date(t0 + 3600_000), fetchOfficialList: fReset.fetchOfficialList, fetcher: makeFetcher({ closes: THREE_CLOSES }), sendAlert: fReset.sendAlert,
  })).status, 'MISMATCH')
  const alertsAfterMismatch = fReset.alerts.length
  const afterRecoveryFail = await recordFridayPublished({
    podcastDir: fReset.root, receivedRoot: fReset.receivedRoot, episodeArg: 'ep84',
    write: true, now: new Date(t0 + 25 * 3600_000), fetchOfficialList: fReset.fetchOfficialList, fetcher: makeFetcher({ fail: true }), sendAlert: fReset.sendAlert,
  })
  assert.equal(afterRecoveryFail.status, 'FETCH_PENDING')
  assert.equal(fReset.alerts.length, alertsAfterMismatch)
})

test('R2 regressions: B1 byte-preserving history, M3 reveal.next, M4 memory fetcher, M5 pinned raw verify, M6 alert_action', async t => {
  const { recordFridayPublished, verifyFridayPublishedLedger } = await import('./lib/friday-published-ledger.mjs')
  const baseNow = new Date('2027-01-03T19:00:00+08:00')

  // B1: copy REAL biaotai-history.json (contains .0 floats!) and confirm 0 bytes changed in old lists
  const realHistoryPath = path.join(TOOLS_DIR, 'biaotai-history.json')
  const realHistoryBefore = fs.readFileSync(realHistoryPath, 'utf8')
  const fb = makeFixture(t)
  fs.writeFileSync(path.join(fb.root, 'tools/biaotai-history.json'), realHistoryBefore)
  fb.writePublished('ep84', 'friday-published.json', fb.sourcePayload('ep84', THREE_PLUS_EMPTY_NEXT))
  fb.writePublished('ep86', 'friday-published.json', fb.revealPayload('ep86', THREE_LAST_VALID))
  assert.equal((await recordFridayPublished({
    podcastDir: fb.root, receivedRoot: fb.receivedRoot, episodeArg: 'ep84',
    write: true, now: baseNow, fetchOfficialList: fb.fetchOfficialList, fetcher: makeFetcher({ closes: THREE_CLOSES }), sendAlert: fb.sendAlert,
  })).status, 'RECORDED')
  const after1 = fs.readFileSync(path.join(fb.root, 'tools/biaotai-history.json'), 'utf8')
  const prefixBefore = realHistoryBefore.slice(0, realHistoryBefore.lastIndexOf('}')).trimEnd()
  assert.ok(after1.startsWith(prefixBefore), 'B1: every byte of original biaotai-history.json before closing brace must be preserved')
  assert.ok(after1.includes('.0'), 'B1: trailing .0 floats preserved verbatim')

  // Append a 2nd episode and confirm old bytes before friday_published_results remain identical
  const reg2 = readJson(path.join(fb.root, 'episode-registry.json'))
  reg2.episodes.ep88 = { episode: 88, air_date: '2027-01-08', weekday: 'fri', slot_type: 'fri', previous_published_episode: 'ep87', status: 'published', exception: null }
  fb.writeJson('episode-registry.json', reg2)
  fb.writePublished('ep86', 'friday-published-2.json', fb.sourcePayload('ep86', THREE_PLUS_EMPTY_NEXT, { published_at: '2027-01-03T18:00:00+08:00', publication_id: 'pub-86-next' }))
  fb.writePublished('ep88', 'friday-published.json', fb.revealPayload('ep88', THREE_LAST_VALID, { published_at: '2027-01-10T18:00:00+08:00' }))
  assert.equal((await recordFridayPublished({
    podcastDir: fb.root, receivedRoot: fb.receivedRoot, episodeArg: 'ep86',
    write: true, now: new Date('2027-01-10T19:00:00+08:00'),
    fetchOfficialList: fb.fetchOfficialList,
    fetcher: makeFetcher({
      startDate: '2026-12-31', endDate: '2027-01-08',
      sessionDates: ['2027-01-04', '2027-01-05', '2027-01-06', '2027-01-07', '2027-01-08'],
      closedDates: ['2027-01-01'], closes: THREE_CLOSES,
    }),
    sendAlert: fb.sendAlert,
  })).status, 'RECORDED')
  const after2 = fs.readFileSync(path.join(fb.root, 'tools/biaotai-history.json'), 'utf8')
  assert.ok(after2.startsWith(prefixBefore), 'B1: second append still preserves all original bytes')
  assert.equal(JSON.parse(after2).friday_published_results.length, 2)

  // M3: reveal.next with code:null on stock name or missing code key -> INVALID
  for (const [label, badRow] of [
    ['reveal-next-null-stock', { pos: '偷偷埋伏', code: null, name: '測試甲' }],
    ['reveal-next-missing-code', { pos: '偷偷埋伏', stock_id: '9999', name: '測試甲' }],
  ]) {
    const fm3 = makeFixture(t)
    fm3.writePublished('ep84', 'friday-published.json', fm3.sourcePayload('ep84', THREE_PLUS_EMPTY_NEXT))
    fm3.writePublished('ep86', 'friday-published.json', fm3.revealPayload('ep86', THREE_LAST_VALID, {
      next: [
        badRow,
        { pos: '追高別上', code: null, name: '空手' },
        { pos: '流出要避', code: null, name: '空手' },
        { pos: '看戲別當佈局', code: null, name: '空手' },
      ],
    }))
    const res = await recordFridayPublished({
      podcastDir: fm3.root, receivedRoot: fm3.receivedRoot, episodeArg: 'ep84',
      write: true, now: baseNow, fetchOfficialList: fm3.fetchOfficialList, fetcher: makeFetcher({ closes: THREE_CLOSES }), sendAlert: fm3.sendAlert,
    })
    assert.equal(res.status, 'INVALID', label)
    assert.equal(fs.existsSync(path.join(fm3.root, 'ep84/friday-published')), false, label)
    assert.equal(fm3.alerts.length, 1, label)
  }

  // M4: write:false with default in-memory fetcher writes zero cache/raw files to podcastDir or repo
  const fm4 = makeFixture(t)
  fm4.writePublished('ep84', 'friday-published.json', fm4.sourcePayload('ep84', THREE_PLUS_EMPTY_NEXT))
  fm4.writePublished('ep86', 'friday-published.json', fm4.revealPayload('ep86', THREE_LAST_VALID))
  const mockFetcher = makeFetcher({ closes: THREE_CLOSES })
  const repoCacheDir = path.join(TOOLS_DIR, '../.cache/official')
  const repoRawDir = path.join(TOOLS_DIR, '../data/raw')
  const countFiles = dir => fs.existsSync(dir) ? fs.readdirSync(dir).length : 0
  const cacheBefore = countFiles(repoCacheDir), rawBefore = countFiles(repoRawDir)
  const origFetch = globalThis.fetch
  globalThis.fetch = async url => {
    const { json } = await mockFetcher(url)
    return new Response(JSON.stringify(json), { status: 200, headers: { 'content-type': 'application/json' } })
  }
  try {
    const preview = await recordFridayPublished({
      podcastDir: fm4.root, receivedRoot: fm4.receivedRoot, episodeArg: 'ep84',
      write: false, now: baseNow, fetchOfficialList: fm4.fetchOfficialList, sendAlert: fm4.sendAlert,
    })
    assert.equal(preview.status, 'PREVIEW_PASS')
  } finally {
    globalThis.fetch = origFetch
  }
  assert.equal(fs.existsSync(path.join(fm4.root, '.cache')), false)
  assert.equal(fs.existsSync(path.join(fm4.root, 'data/raw')), false)
  assert.equal(countFiles(repoCacheDir), cacheBefore)
  assert.equal(countFiles(repoRawDir), rawBefore)

  // M5: saved raw files exist; deleting or tampering one makes verifyFridayPublishedLedger throw
  const rawDir = path.join(fb.root, 'ep84/friday-published/data/raw')
  const rawFiles = fs.readdirSync(rawDir).filter(f => f.endsWith('.json'))
  assert.ok(rawFiles.length > 0, 'M5: raw official evidence files must be saved')
  const victim = path.join(rawDir, rawFiles[0])
  const victimBackup = fs.readFileSync(victim)
  fs.unlinkSync(victim)
  assert.throws(() => verifyFridayPublishedLedger({ podcastDir: fb.root, episode: 'ep84' }), /raw/u)
  fs.writeFileSync(victim, Buffer.concat([victimBackup, Buffer.from(' ')]))
  assert.throws(() => verifyFridayPublishedLedger({ podcastDir: fb.root, episode: 'ep84' }), /SHA/u)
  fs.writeFileSync(victim, victimBackup)
  assert.equal(verifyFridayPublishedLedger({ podcastDir: fb.root, episode: 'ep84' }).status, 'VERIFIED')

  // M5 EP82: deleting EP82 price-index raw file throws
  const f82 = makeFixture(t, { sourceEp: 'ep82', revealEp: 'ep84', sourceAir: '2026-12-18', revealAir: '2026-12-25' })
  const next82 = [
    { pos: '偷偷埋伏', code: '9999', name: '測試甲' },
    { pos: '追高別上', code: null, name: '空手' },
    { pos: '流出要避', code: null, name: '空手' },
    { pos: '看戲別當佈局', code: null, name: '空手' },
  ]
  f82.writePublished('ep82', 'friday-published.json', f82.sourcePayload('ep82', next82, { published_at: '2026-12-20T18:00:00+08:00' }))
  f82.writePublished('ep84', 'friday-published.json', f82.revealPayload('ep84', [
    { pos: '偷偷埋伏', code: '9999', name: '測試甲', verdict: '中' },
  ], { published_at: '2026-12-27T18:00:00+08:00' }))
  const f82Res = await recordFridayPublished({
    podcastDir: f82.root, receivedRoot: f82.receivedRoot, episodeArg: 'ep82',
    write: true, now: new Date('2026-12-27T19:00:00+08:00'),
    fetchOfficialList: f82.fetchOfficialList,
    fetcher: makeFetcher({
      startDate: '2026-12-18', endDate: '2026-12-24',
      sessionDates: ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24'],
      closedDates: ['2026-12-25'], closes: { '9999': { start: 100, end: 115 } },
      benchmarkTotal: { start: 10000, end: 10050 }, benchmarkPrice: { start: 10000, end: 10050 },
    }),
    sendAlert: f82.sendAlert,
  })
  assert.equal(f82Res.status, 'RECORDED')
  assert.equal(verifyFridayPublishedLedger({ podcastDir: f82.root, episode: 'ep82' }).status, 'VERIFIED')
  const prices82 = readJson(path.join(f82.root, 'ep82/friday-published/official-prices.json'))
  const pbFile = path.join(f82.root, 'ep82/friday-published/data/raw', `${prices82.price_index_benchmark.raw_sha256[0]}.json`)
  fs.unlinkSync(pbFile)
  assert.throws(() => verifyFridayPublishedLedger({ podcastDir: f82.root, episode: 'ep82' }), /raw/u)

  // M6: POST_LEDGER_DRIFT returns alert_action from sendAlert
  fb.writePublished('ep86', 'friday-published-2.json', fb.revealPayload('ep86', [
    { ...THREE_LAST_VALID[0], verdict: '中' }, THREE_LAST_VALID[1], THREE_LAST_VALID[2],
  ], { publication_id: 'pub-ep86-drift' }))
  const driftRes = await recordFridayPublished({
    podcastDir: fb.root, receivedRoot: fb.receivedRoot, episodeArg: 'ep84',
    write: true, now: baseNow, fetchOfficialList: fb.fetchOfficialList, fetcher: makeFetcher({ closes: THREE_CLOSES }),
    sendAlert: async () => ({ action: 'send_failed' }),
  })
  assert.equal(driftRes.status, 'POST_LEDGER_DRIFT')
  assert.equal(driftRes.alert_action, 'send_failed')
})
