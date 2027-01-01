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

function canonicalJson(v) {
  if (Array.isArray(v)) return v.map(canonicalJson)
  if (v && typeof v === 'object') return Object.fromEntries(Object.keys(v).sort().map(k => [k, canonicalJson(v[k])]))
  return v
}

const TPEX_EXDAILYQ_FIELDS = [
  '除權息日期', '代號', '名稱', '除權息前收盤價', '除權息參考價', '權值', '息值', '權值+息值',
  '權/息', '漲停價', '跌停價', '開始交易基準價', '減除股利參考價', '現金股利', '每仟股無償配股',
  '現金增資股數', '現金增資認購價', '公開承銷股數', '員工認購股數', '原股東認購股數', '按持股比例仟股認購',
]

function makeFetcher({
  startDate = '2026-12-24',
  endDate = '2026-12-31',
  sessionDates = ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31'],
  closedDates = ['2026-12-25'],
  closes = {}, // { code: { start, end, mid? } }
  benchmarkTotal = { start: 10000, end: 10000 },
  benchmarkPrice = { start: 10000, end: 10000 },
  twseDividends = [], // [{ code, date: '115年12月29日', cash: '5.0' }]
  tpexPrepostEarliest = startDate,
  tpexExDailyQRows = null,
  fail = false,
  podcastDir = null,
} = {}) {
  const openSet = new Set([startDate, ...sessionDates])
  const closedSet = new Set(closedDates)
  const ymd = d => d.replaceAll('-', '')
  const rocSlash = d => `${Number(d.slice(0, 4)) - 1911}/${d.slice(5, 7)}/${d.slice(8, 10)}`
  const isoFromYmd = s => `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`
  const isoFromTpex = s => decodeURIComponent(s).replaceAll('/', '-')
  const wrap = obj => {
    const canonical = JSON.stringify(canonicalJson(obj))
    const hash = sha(canonical)
    if (podcastDir) {
      const dest = path.join(podcastDir, 'data/raw', `${hash}.json`)
      if (!fs.existsSync(dest)) { fs.mkdirSync(path.dirname(dest), { recursive: true }); fs.writeFileSync(dest, canonical) }
    }
    return { json: obj, fromCache: false, raw_sha256: hash }
  }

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
        ExRrightsExDividendDate: rocSlash(tpexPrepostEarliest),
        CashDividend: '0',
        StockDividendRatio: '0',
        SubscriptionRatioToNewSharesIssued: '0',
        SubscriptionPricePerShare: '0',
      }])
    }
    if (u.pathname === '/www/zh-tw/bulletin/exDailyQ') {
      const rows = tpexExDailyQRows ?? []
      return wrap({
        stat: 'ok',
        date: `${ymd(startDate)}~${ymd(endDate)}`,
        tables: [{ title: '', totalCount: rows.length, fields: TPEX_EXDAILYQ_FIELDS, data: rows }],
      })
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
    if (u.pathname === '/www/zh-tw/bulletin/sprcHis') {
      const year = u.searchParams.get('date')
      const data = year === '2026' ? [[1, '上櫃股票', '9990', '假股9990', '115/01/02', '8:00', '-', '-']] : []
      return wrap({
        date: year,
        stat: 'ok',
        tables: [{
          date: year,
          totalCount: data.length,
          fields: ['編號', '有價證券類別', '有價證券代號', '有價證券名稱', '暫停交易日期', '暫停交易時間', '恢復交易日期', '恢復交易時間'],
          data,
        }],
      })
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
  const fetcher = makeFetcher({ closes: THREE_CLOSES, podcastDir: f.root })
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
  fs.mkdirSync(path.join(f.root, 'tools/lib'), { recursive: true })
  for (const file of ['calls-stats.mjs', 'lib/hit-rate.mjs']) {
    fs.copyFileSync(path.join(TOOLS_DIR, file), path.join(f.root, 'tools', file))
  }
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

test('EP82 uses <=10pp ruler (no 大中) and records without dual price-index check', async t => {
  const { recordFridayPublished, verifyFridayPublishedLedger } = await import('./lib/friday-published-ledger.mjs')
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
  const ok = await recordFridayPublished({
    podcastDir: f.root, receivedRoot: f.receivedRoot, episodeArg: 'ep82',
    write: true, now: new Date('2026-12-27T19:00:00+08:00'),
    fetchOfficialList: f.fetchOfficialList,
    fetcher: makeFetcher({
      startDate: '2026-12-18', endDate: '2026-12-24',
      sessionDates: ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24'],
      closedDates: ['2026-12-25'], closes: { '9999': { start: 100, end: 112 } },
      benchmarkTotal: { start: 10000, end: 10050 }, podcastDir: f.root,
    }),
    sendAlert: f.sendAlert,
  })
  assert.equal(ok.status, 'RECORDED', JSON.stringify(ok))
  assert.equal(verifyFridayPublishedLedger({ podcastDir: f.root, episode: 'ep82' }).status, 'VERIFIED')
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
  const fetcher = makeFetcher({ closes: THREE_CLOSES, podcastDir: f.root })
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

  // Pre-fetch 24h clock: first_failed_at is written BEFORE fetch runs, alerts once at 24h, clears on recovery
  const ft = makeFixture(t)
  ft.writePublished('ep84', 'friday-published.json', ft.sourcePayload('ep84', THREE_PLUS_EMPTY_NEXT))
  ft.writePublished('ep86', 'friday-published.json', ft.revealPayload('ep86', THREE_LAST_VALID))
  const t0 = baseNow.getTime()
  const rT1 = await recordFridayPublished({
    podcastDir: ft.root, receivedRoot: ft.receivedRoot, episodeArg: 'ep84',
    write: true, now: new Date(t0), fetchOfficialList: ft.fetchOfficialList, fetcher: makeFetcher({ fail: true }), sendAlert: ft.sendAlert,
  })
  assert.equal(rT1.status, 'FETCH_PENDING')
  assert.equal(ft.alerts.length, 0)
  assert.ok(fs.existsSync(path.join(ft.root, 'data/production-notify/friday-published-fetch/ep84.json')))
  const rT2 = await recordFridayPublished({
    podcastDir: ft.root, receivedRoot: ft.receivedRoot, episodeArg: 'ep84',
    write: true, now: new Date(t0 + 24 * 3600_000), fetchOfficialList: ft.fetchOfficialList, fetcher: makeFetcher({ fail: true }), sendAlert: ft.sendAlert,
  })
  assert.equal(rT2.status, 'FETCH_FAILED')
  assert.equal(ft.alerts.length, 1)
  // Hour 25 dedupes because title & body are fixed and once: true
  await recordFridayPublished({
    podcastDir: ft.root, receivedRoot: ft.receivedRoot, episodeArg: 'ep84',
    write: true, now: new Date(t0 + 25 * 3600_000), fetchOfficialList: ft.fetchOfficialList, fetcher: makeFetcher({ fail: true }), sendAlert: ft.sendAlert,
  })
  assert.equal(ft.alerts.length, 1)

  // m2: fetch failure -> recovery with MISMATCH clears clock -> later failure is FETCH_PENDING
  const fReset = makeFixture(t)
  fReset.writePublished('ep84', 'friday-published.json', fReset.sourcePayload('ep84', THREE_PLUS_EMPTY_NEXT))
  fReset.writePublished('ep86', 'friday-published.json', fReset.revealPayload('ep86', [
    { ...THREE_LAST_VALID[0], verdict: '中' }, THREE_LAST_VALID[1], THREE_LAST_VALID[2],
  ]))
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

test('fix-t11-3 regressions: B1 fullwidth digits, history format guard, data/raw offline verify, M3 reveal.next, --pending single alert & drift retry', async t => {
  const { recordFridayPublished, runPendingFridayPublished, verifyFridayPublishedLedger } = await import('./lib/friday-published-ledger.mjs')
  const baseNow = new Date('2027-01-03T19:00:00+08:00')

  // B1: fullwidth digits '１ 中 ２ 平手' with 3 平手 -> INVALID
  const fFw = makeFixture(t)
  fFw.writePublished('ep84', 'friday-published.json', fFw.sourcePayload('ep84', THREE_PLUS_EMPTY_NEXT))
  fFw.writePublished('ep86', 'friday-published.json', fFw.revealPayload('ep86', [
    { pos: '追高別上', code: '9998', name: '測試乙', verdict: '平手' },
    { pos: '流出要避', code: '9997', name: '測試丙', verdict: '平手' },
    { pos: '看戲別當佈局', code: '9996', name: '測試丁', verdict: '平手' },
  ], {
    caption: '追高別上 測試乙 流出要避 測試丙 看戲別當佈局 測試丁',
    alt_texts: ['上週 3 檔，１ 中 ２ 平手：測試乙漲 1%、測試丙漲 1%、測試丁漲 1%'],
  }))
  assert.equal((await recordFridayPublished({
    podcastDir: fFw.root, receivedRoot: fFw.receivedRoot, episodeArg: 'ep84',
    write: true, now: baseNow, fetchOfficialList: fFw.fetchOfficialList,
    fetcher: makeFetcher({ closes: { '9998': { start: 100, end: 101 }, '9997': { start: 100, end: 101 }, '9996': { start: 100, end: 101 } }, podcastDir: fFw.root }),
    sendAlert: fFw.sendAlert,
  })).status, 'INVALID')

  // History format drift guard: refuses to rewrite non-canonical biaotai-history.json
  const fDriftHist = makeFixture(t)
  fs.writeFileSync(path.join(fDriftHist.root, 'tools/biaotai-history.json'), '{\n  "schema_version": 1,\n  "weeks": [{"min": 500.0}]\n}\n')
  fDriftHist.writePublished('ep84', 'friday-published.json', fDriftHist.sourcePayload('ep84', THREE_PLUS_EMPTY_NEXT))
  fDriftHist.writePublished('ep86', 'friday-published.json', fDriftHist.revealPayload('ep86', THREE_LAST_VALID))
  const histGuardRes = await recordFridayPublished({
    podcastDir: fDriftHist.root, receivedRoot: fDriftHist.receivedRoot, episodeArg: 'ep84',
    write: true, now: baseNow, fetchOfficialList: fDriftHist.fetchOfficialList,
    fetcher: makeFetcher({ closes: THREE_CLOSES, podcastDir: fDriftHist.root }), sendAlert: fDriftHist.sendAlert,
  })
  assert.equal(histGuardRes.status, 'HISTORY_FORMAT_DRIFT')
  assert.equal(fDriftHist.alerts.length, 1)
  assert.ok(fs.readFileSync(path.join(fDriftHist.root, 'tools/biaotai-history.json'), 'utf8').includes('500.0'))

  // M3: reveal.next with code:null on stock name or missing code key -> INVALID
  for (const [label, badRow] of [
    ['reveal-next-null-stock', { pos: '偷偷埋伏', code: null, name: '測試甲' }],
    ['reveal-next-missing-code', { pos: '偷偷埋伏', stock_id: '9999', name: '測試甲' }],
  ]) {
    const fm3 = makeFixture(t)
    fm3.writePublished('ep84', 'friday-published.json', fm3.sourcePayload('ep84', THREE_PLUS_EMPTY_NEXT))
    fm3.writePublished('ep86', 'friday-published.json', fm3.revealPayload('ep86', THREE_LAST_VALID, {
      next: [badRow, { pos: '追高別上', code: null, name: '空手' }, { pos: '流出要避', code: null, name: '空手' }, { pos: '看戲別當佈局', code: null, name: '空手' }],
    }))
    const res = await recordFridayPublished({
      podcastDir: fm3.root, receivedRoot: fm3.receivedRoot, episodeArg: 'ep84',
      write: true, now: baseNow, fetchOfficialList: fm3.fetchOfficialList, fetcher: makeFetcher({ closes: THREE_CLOSES }), sendAlert: fm3.sendAlert,
    })
    assert.equal(res.status, 'INVALID', label)
    assert.equal(fm3.alerts.length, 1, label)
  }

  // data/raw offline verification: deleting or tampering a pinned raw file makes verifyFridayPublishedLedger throw
  const fRaw = makeFixture(t)
  fRaw.writePublished('ep84', 'friday-published.json', fRaw.sourcePayload('ep84', THREE_PLUS_EMPTY_NEXT))
  fRaw.writePublished('ep86', 'friday-published.json', fRaw.revealPayload('ep86', THREE_LAST_VALID))
  assert.equal((await recordFridayPublished({
    podcastDir: fRaw.root, receivedRoot: fRaw.receivedRoot, episodeArg: 'ep84',
    write: true, now: baseNow, fetchOfficialList: fRaw.fetchOfficialList,
    fetcher: makeFetcher({ closes: THREE_CLOSES, podcastDir: fRaw.root }), sendAlert: fRaw.sendAlert,
  })).status, 'RECORDED')
  const rawDir = path.join(fRaw.root, 'data/raw')
  const victim = path.join(rawDir, fs.readdirSync(rawDir).find(n => n.endsWith('.json')))
  const backup = fs.readFileSync(victim)
  fs.unlinkSync(victim)
  assert.throws(() => verifyFridayPublishedLedger({ podcastDir: fRaw.root, episode: 'ep84' }), /raw/u)
  fs.writeFileSync(victim, Buffer.concat([backup, Buffer.from(' ')]))
  assert.throws(() => verifyFridayPublishedLedger({ podcastDir: fRaw.root, episode: 'ep84' }), /SHA/u)
  fs.writeFileSync(victim, backup)
  assert.equal(verifyFridayPublishedLedger({ podcastDir: fRaw.root, episode: 'ep84' }).status, 'VERIFIED')

  // --pending: malformed reveal file sends EXACTLY ONE alert and skips pair; retries when send_failed/no_channel
  const fPendBad = makeFixture(t)
  fPendBad.writePublished('ep84', 'friday-published.json', fPendBad.sourcePayload('ep84', THREE_PLUS_EMPTY_NEXT))
  const badRev = fPendBad.revealPayload('ep86', THREE_LAST_VALID)
  delete badRev.publication_id
  fPendBad.writePublished('ep86', 'friday-published.json', badRev)
  const resNoChan = await runPendingFridayPublished({
    podcastDir: fPendBad.root, receivedRoot: fPendBad.receivedRoot, write: true, now: baseNow,
    fetchOfficialList: fPendBad.fetchOfficialList, fetcher: makeFetcher({ closes: THREE_CLOSES }),
    sendAlert: async () => ({ action: 'no_channel' }),
  })
  assert.equal(resNoChan.runs.length, 1)
  assert.equal(resNoChan.runs[0].status, 'FORMAT_INVALID')
  assert.match(resNoChan.runs[0].reason, /EP86 friday-published\.json：.*publication_id/u)

  // Retry once channel is enabled -> exactly 1 alert; next run dedupes
  await runPendingFridayPublished({
    podcastDir: fPendBad.root, receivedRoot: fPendBad.receivedRoot, write: true, now: baseNow,
    fetchOfficialList: fPendBad.fetchOfficialList, fetcher: makeFetcher({ closes: THREE_CLOSES }), sendAlert: fPendBad.sendAlert,
  })
  assert.equal(fPendBad.alerts.length, 1)
  await runPendingFridayPublished({
    podcastDir: fPendBad.root, receivedRoot: fPendBad.receivedRoot, write: true, now: baseNow,
    fetchOfficialList: fPendBad.fetchOfficialList, fetcher: makeFetcher({ closes: THREE_CLOSES }), sendAlert: fPendBad.sendAlert,
  })
  assert.equal(fPendBad.alerts.length, 1)

  // --pending: records valid pair and retries post-ledger drift alert when send_failed
  const fPendOk = makeFixture(t)
  fPendOk.writePublished('ep84', 'friday-published.json', fPendOk.sourcePayload('ep84', THREE_PLUS_EMPTY_NEXT))
  fPendOk.writePublished('ep86', 'friday-published.json', fPendOk.revealPayload('ep86', THREE_LAST_VALID))
  const recRun = await runPendingFridayPublished({
    podcastDir: fPendOk.root, receivedRoot: fPendOk.receivedRoot, write: true, now: baseNow,
    fetchOfficialList: fPendOk.fetchOfficialList, fetcher: makeFetcher({ closes: THREE_CLOSES, podcastDir: fPendOk.root }), sendAlert: fPendOk.sendAlert,
  })
  assert.equal(recRun.runs[0].status, 'RECORDED')
  fPendOk.writePublished('ep86', 'friday-published-2.json', fPendOk.revealPayload('ep86', [
    { ...THREE_LAST_VALID[0], verdict: '中' }, THREE_LAST_VALID[1], THREE_LAST_VALID[2],
  ], { publication_id: 'pub-86-drift' }))
  const driftFail = await runPendingFridayPublished({
    podcastDir: fPendOk.root, receivedRoot: fPendOk.receivedRoot, write: true, now: baseNow,
    fetchOfficialList: fPendOk.fetchOfficialList, fetcher: makeFetcher({ closes: THREE_CLOSES }),
    sendAlert: async () => ({ action: 'send_failed' }),
  })
  assert.equal(driftFail.runs[0].status, 'POST_LEDGER_DRIFT')
  assert.equal(driftFail.runs[0].alert_action, 'send_failed')
  await runPendingFridayPublished({
    podcastDir: fPendOk.root, receivedRoot: fPendOk.receivedRoot, write: true, now: baseNow,
    fetchOfficialList: fPendOk.fetchOfficialList, fetcher: makeFetcher({ closes: THREE_CLOSES }), sendAlert: fPendOk.sendAlert,
  })
  assert.equal(fPendOk.alerts.length, 1)
})

test('fix-t11-4 regressions: M1 interrupted tx with -2.json, M1 pending error isolation, M2 early canonical guard, m2/m3 wording', async t => {
  const { recordFridayPublished, runPendingFridayPublished } = await import('./lib/friday-published-ledger.mjs')
  const baseNow = new Date('2027-01-03T19:00:00+08:00')

  // M1a: interrupted transaction (plan.json present, history row missing) + new -2.json arrives
  // -> finishes using original sealed transaction (1 row), next run reports POST_LEDGER_DRIFT with m3 wording
  const fTx = makeFixture(t)
  fTx.writePublished('ep84', 'friday-published.json', fTx.sourcePayload('ep84', THREE_PLUS_EMPTY_NEXT))
  fTx.writePublished('ep86', 'friday-published.json', fTx.revealPayload('ep86', THREE_LAST_VALID))
  const fetcher = makeFetcher({ closes: THREE_CLOSES, podcastDir: fTx.root })
  const firstRun = await recordFridayPublished({
    podcastDir: fTx.root, receivedRoot: fTx.receivedRoot, episodeArg: 'ep84',
    write: true, now: baseNow, fetchOfficialList: fTx.fetchOfficialList, fetcher, sendAlert: fTx.sendAlert,
  })
  assert.equal(firstRun.status, 'RECORDED')
  const origHistory = readJson(path.join(fTx.root, 'tools/biaotai-history.json')).friday_published_results
  // Simulate crash before history write and scoring-population write
  fs.unlinkSync(path.join(fTx.root, 'ep86/scoring-population.json'))
  fTx.writeJson('tools/biaotai-history.json', { schema_version: 1, weeks: [{ episode: 60, note: 'untouched' }] })
  // Drop a new -2.json with altered verdict before recovery runs
  fTx.writePublished('ep86', 'friday-published-2.json', fTx.revealPayload('ep86', [
    { ...THREE_LAST_VALID[0], verdict: '中' }, THREE_LAST_VALID[1], THREE_LAST_VALID[2],
  ], { publication_id: 'pub-ep86-v2' }))
  const recovered = await recordFridayPublished({
    podcastDir: fTx.root, receivedRoot: fTx.receivedRoot, episodeArg: 'ep84',
    write: true, now: new Date('2027-01-03T19:05:00+08:00'),
    fetchOfficialList: fTx.fetchOfficialList, fetcher, sendAlert: fTx.sendAlert,
  })
  assert.equal(recovered.status, 'RECORDED')
  assert.equal(recovered.resumed, true)
  assert.deepEqual(readJson(path.join(fTx.root, 'tools/biaotai-history.json')).friday_published_results, origHistory)
  assert.equal(fTx.alerts.length, 0)
  // Next run sees -2.json against the sealed original and alerts POST_LEDGER_DRIFT with m3 wording
  const drift = await recordFridayPublished({
    podcastDir: fTx.root, receivedRoot: fTx.receivedRoot, episodeArg: 'ep84',
    write: true, now: new Date('2027-01-03T19:10:00+08:00'),
    fetchOfficialList: fTx.fetchOfficialList, fetcher, sendAlert: fTx.sendAlert,
  })
  assert.equal(drift.status, 'POST_LEDGER_DRIFT')
  assert.equal(fTx.alerts.length, 1)
  assert.match(fTx.alerts[0].body, /名單、判定或貼文寫法與原帳不同/u)

  // M1b: runPendingFridayPublished isolates throwing episode and still records the next episode
  const fIso = makeFixture(t, { sourceEp: 'ep84', revealEp: 'ep86', sourceAir: '2026-12-25', revealAir: '2027-01-01', active: 'ep90' })
  const reg = readJson(path.join(fIso.root, 'episode-registry.json'))
  reg.episodes.ep88 = { episode: 88, air_date: '2027-01-08', weekday: 'fri', slot_type: 'fri', previous_published_episode: 'ep86', status: 'published', exception: null }
  fIso.writeJson('episode-registry.json', reg)
  fIso.writePublished('ep84', 'friday-published.json', fIso.sourcePayload('ep84', THREE_PLUS_EMPTY_NEXT))
  fIso.writePublished('ep86', 'friday-published.json', fIso.revealPayload('ep86', THREE_LAST_VALID, {
    next: THREE_PLUS_EMPTY_NEXT,
    caption: `${THREE_LAST_VALID.map(r => `${r.pos} ${r.name} ${r.verdict}`).join('；')}；${THREE_PLUS_EMPTY_NEXT.map(r => `${r.pos} ${r.name}`).join('；')}`,
    alt_texts: ['封面', THREE_LAST_VALID.map(r => `${r.pos} ${r.name} ${r.verdict}`).join(' '), THREE_PLUS_EMPTY_NEXT.map(r => `${r.pos} ${r.name}`).join(' '), '排行'],
  }))
  fIso.writePublished('ep88', 'friday-published.json', fIso.revealPayload('ep88', THREE_LAST_VALID, {
    published_at: '2027-01-08T18:00:00+08:00',
  }))
  // Corrupt ep84's sealed plan.json so recordFridayPublished('ep84') throws
  const badPlan = path.join(fIso.root, 'ep84/.owner-ruled-friday-published/plan.json')
  fs.mkdirSync(path.dirname(badPlan), { recursive: true })
  fs.writeFileSync(badPlan, '{broken')
  const isoFetcher = makeFetcher({
    startDate: '2026-12-31',
    endDate: '2027-01-08',
    sessionDates: ['2027-01-04', '2027-01-05', '2027-01-06', '2027-01-07', '2027-01-08'],
    closedDates: ['2027-01-01'],
    closes: THREE_CLOSES,
    podcastDir: fIso.root,
  })
  const isoRes = await runPendingFridayPublished({
    podcastDir: fIso.root, receivedRoot: fIso.receivedRoot, write: true,
    now: new Date('2027-01-10T19:00:00+08:00'),
    fetchOfficialList: fIso.fetchOfficialList, fetcher: isoFetcher, sendAlert: fIso.sendAlert,
  })
  const ep84Run = isoRes.runs.find(r => r.episode === 'EP84')
  const ep86Run = isoRes.runs.find(r => r.episode === 'EP86')
  assert.equal(ep84Run?.status, 'ERROR')
  assert.equal(ep86Run?.status, 'RECORDED')
  assert.ok(fIso.alerts.some(a => a.body === 'EP84：入帳程式出錯，帳本未動或只寫到一半，請看 log'))

  // M2: non-canonical biaotai-history.json + interrupted transaction -> history untouched, 1 alert
  const fM2 = makeFixture(t)
  fM2.writePublished('ep84', 'friday-published.json', fM2.sourcePayload('ep84', THREE_PLUS_EMPTY_NEXT))
  fM2.writePublished('ep86', 'friday-published.json', fM2.revealPayload('ep86', THREE_LAST_VALID))
  const m2Fetcher = makeFetcher({ closes: THREE_CLOSES, podcastDir: fM2.root })
  assert.equal((await recordFridayPublished({
    podcastDir: fM2.root, receivedRoot: fM2.receivedRoot, episodeArg: 'ep84',
    write: true, now: baseNow, fetchOfficialList: fM2.fetchOfficialList, fetcher: m2Fetcher, sendAlert: fM2.sendAlert,
  })).status, 'RECORDED')
  // Revert history to non-canonical bytes while keeping interrupted plan.json
  const nonCanonical = '{\n  "schema_version": 1,\n  "weeks": [{"min": 500.0}]\n}\n'
  fs.writeFileSync(path.join(fM2.root, 'tools/biaotai-history.json'), nonCanonical)
  const m2Res = await recordFridayPublished({
    podcastDir: fM2.root, receivedRoot: fM2.receivedRoot, episodeArg: 'ep84',
    write: true, now: new Date('2027-01-03T19:05:00+08:00'),
    fetchOfficialList: fM2.fetchOfficialList, fetcher: m2Fetcher, sendAlert: fM2.sendAlert,
  })
  assert.equal(m2Res.status, 'HISTORY_FORMAT_DRIFT')
  assert.equal(fs.readFileSync(path.join(fM2.root, 'tools/biaotai-history.json'), 'utf8'), nonCanonical)
  assert.equal(fM2.alerts.length, 1)

  // m2: field-specific validation error names exact field (last[1].verdict 無效)
  const fm2 = makeFixture(t)
  fm2.writePublished('ep84', 'friday-published.json', fm2.sourcePayload('ep84', THREE_PLUS_EMPTY_NEXT))
  fm2.writePublished('ep86', 'friday-published.json', fm2.revealPayload('ep86', [
    THREE_LAST_VALID[0],
    { ...THREE_LAST_VALID[1], verdict: '大猜' },
    THREE_LAST_VALID[2],
  ]))
  const fieldRes = await recordFridayPublished({
    podcastDir: fm2.root, receivedRoot: fm2.receivedRoot, episodeArg: 'ep84',
    write: true, now: baseNow, fetchOfficialList: fm2.fetchOfficialList, fetcher: m2Fetcher, sendAlert: fm2.sendAlert,
  })
  assert.equal(fieldRes.status, 'INVALID')
  assert.match(fm2.alerts[0].body, /last\[1\]\.verdict 無效/u)
})

test('fix-t11-5 regressions: pending tx recovery despite malformed reveal -2.json, and error+alert throw isolation', async t => {
  const { recordFridayPublished, runPendingFridayPublished } = await import('./lib/friday-published-ledger.mjs')
  const baseNow = new Date('2027-01-03T19:00:00+08:00')

  // 1. Sealed tx interrupted + malformed reveal -2.json -> still recovers original tx and alerts format error once
  const fTxBad = makeFixture(t)
  fTxBad.writePublished('ep84', 'friday-published.json', fTxBad.sourcePayload('ep84', THREE_PLUS_EMPTY_NEXT))
  fTxBad.writePublished('ep86', 'friday-published.json', fTxBad.revealPayload('ep86', THREE_LAST_VALID))
  const fetcher = makeFetcher({ closes: THREE_CLOSES, podcastDir: fTxBad.root })
  assert.equal((await recordFridayPublished({
    podcastDir: fTxBad.root, receivedRoot: fTxBad.receivedRoot, episodeArg: 'ep84',
    write: true, now: baseNow, fetchOfficialList: fTxBad.fetchOfficialList, fetcher, sendAlert: fTxBad.sendAlert,
  })).status, 'RECORDED')
  const origHistory = readJson(path.join(fTxBad.root, 'tools/biaotai-history.json')).friday_published_results
  // Simulate crash before history and scoring-population writes
  fs.unlinkSync(path.join(fTxBad.root, 'ep86/scoring-population.json'))
  fTxBad.writeJson('tools/biaotai-history.json', { schema_version: 1, weeks: [{ episode: 60, note: 'untouched' }] })
  // Drop malformed -2.json on reveal episode
  fTxBad.writePublished('ep86', 'friday-published-2.json', fTxBad.revealPayload('ep86', [
    { ...THREE_LAST_VALID[0], verdict: '命中' }, THREE_LAST_VALID[1], THREE_LAST_VALID[2],
  ], { publication_id: 'pub-ep86-bad-v2' }))
  const recRes = await runPendingFridayPublished({
    podcastDir: fTxBad.root, receivedRoot: fTxBad.receivedRoot, write: true,
    now: new Date('2027-01-03T19:05:00+08:00'),
    fetchOfficialList: fTxBad.fetchOfficialList, fetcher, sendAlert: fTxBad.sendAlert,
  })
  assert.equal(recRes.runs.find(r => r.episode === 'EP86')?.status, 'FORMAT_INVALID')
  const ep84Rec = recRes.runs.find(r => r.episode === 'EP84')
  assert.equal(ep84Rec?.status, 'RECORDED')
  assert.equal(ep84Rec?.resumed, true)
  assert.deepEqual(readJson(path.join(fTxBad.root, 'tools/biaotai-history.json')).friday_published_results, origHistory)
  assert.equal(fTxBad.alerts.length, 1)
  assert.equal(fTxBad.alerts[0].title, '週五圖卡回交格式錯誤')

  // 2. First episode throws AND sendAlert ALSO throws -> second episode still records, runs records ERROR
  const fAlertThrow = makeFixture(t, { sourceEp: 'ep84', revealEp: 'ep86', sourceAir: '2026-12-25', revealAir: '2027-01-01', active: 'ep88' })
  const reg = readJson(path.join(fAlertThrow.root, 'episode-registry.json'))
  reg.episodes.ep88 = { episode: 88, air_date: '2027-01-08', weekday: 'fri', slot_type: 'fri', previous_published_episode: 'ep86', status: 'published', exception: null }
  fAlertThrow.writeJson('episode-registry.json', reg)
  fAlertThrow.writePublished('ep84', 'friday-published.json', fAlertThrow.sourcePayload('ep84', THREE_PLUS_EMPTY_NEXT))
  fAlertThrow.writePublished('ep86', 'friday-published.json', fAlertThrow.revealPayload('ep86', THREE_LAST_VALID, {
    next: THREE_PLUS_EMPTY_NEXT,
    caption: `${THREE_LAST_VALID.map(r => `${r.pos} ${r.name} ${r.verdict}`).join('；')}；${THREE_PLUS_EMPTY_NEXT.map(r => `${r.pos} ${r.name}`).join('；')}`,
    alt_texts: ['封面', THREE_LAST_VALID.map(r => `${r.pos} ${r.name} ${r.verdict}`).join(' '), THREE_PLUS_EMPTY_NEXT.map(r => `${r.pos} ${r.name}`).join(' '), '排行'],
  }))
  fAlertThrow.writePublished('ep88', 'friday-published.json', fAlertThrow.revealPayload('ep88', THREE_LAST_VALID, {
    published_at: '2027-01-08T18:00:00+08:00',
  }))
  const badPlan = path.join(fAlertThrow.root, 'ep84/.owner-ruled-friday-published/plan.json')
  fs.mkdirSync(path.dirname(badPlan), { recursive: true })
  fs.writeFileSync(badPlan, '{broken')
  const isoFetcher = makeFetcher({
    startDate: '2026-12-31',
    endDate: '2027-01-08',
    sessionDates: ['2027-01-04', '2027-01-05', '2027-01-06', '2027-01-07', '2027-01-08'],
    closedDates: ['2027-01-01'],
    closes: THREE_CLOSES,
    podcastDir: fAlertThrow.root,
  })
  const isoRes = await runPendingFridayPublished({
    podcastDir: fAlertThrow.root, receivedRoot: fAlertThrow.receivedRoot, write: true,
    now: new Date('2027-01-10T19:00:00+08:00'),
    fetchOfficialList: fAlertThrow.fetchOfficialList, fetcher: isoFetcher,
    sendAlert: async () => { throw new Error('OPS_ALERT_LOCK_FAILED') },
  })
  assert.equal(isoRes.runs.find(r => r.episode === 'EP84')?.status, 'ERROR')
  assert.equal(isoRes.runs.find(r => r.episode === 'EP86')?.status, 'RECORDED')
  const savedHist = readJson(path.join(fAlertThrow.root, 'tools/biaotai-history.json')).friday_published_results
  assert.equal(savedHist.length, 1)
  assert.equal(savedHist[0].episode, 'EP86')
})

test('fix-t11-6 regressions: source alt_texts position binding catches swapped positions, accepts real cover format, ignores caption order', async t => {
  const { recordFridayPublished } = await import('./lib/friday-published-ledger.mjs')
  const baseNow = new Date('2027-01-03T19:00:00+08:00')
  const flatCloses = {
    '9998': { start: 100, end: 100 },
    '9997': { start: 100, end: 100 },
    '9996': { start: 100, end: 100 },
  }
  const flatLast = [
    { pos: '追高別上', code: '9998', name: '測試乙', verdict: '平手' },
    { pos: '流出要避', code: '9997', name: '測試丙', verdict: '平手' },
    { pos: '看戲別當佈局', code: '9996', name: '測試丁', verdict: '平手' },
  ]
  const coverAlt = '封面：本週名單 偷偷埋伏空手、追高別上測試乙、流出要避測試丙、看戲別當佈局測試丁'

  // 1. Two stocks swapped in source.next & reveal.last (both 平手) -> must reject
  const fSwap = makeFixture(t)
  const swappedNext = [
    { pos: '偷偷埋伏', code: null, name: '空手' },
    { pos: '流出要避', code: '9998', name: '測試乙' },
    { pos: '追高別上', code: '9997', name: '測試丙' },
    { pos: '看戲別當佈局', code: '9996', name: '測試丁' },
  ]
  const swappedLast = [
    { pos: '流出要避', code: '9998', name: '測試乙', verdict: '平手' },
    { pos: '追高別上', code: '9997', name: '測試丙', verdict: '平手' },
    { pos: '看戲別當佈局', code: '9996', name: '測試丁', verdict: '平手' },
  ]
  fSwap.writePublished('ep84', 'friday-published.json', fSwap.sourcePayload('ep84', swappedNext, { alt_texts: [coverAlt] }))
  fSwap.writePublished('ep86', 'friday-published.json', fSwap.revealPayload('ep86', swappedLast))
  const swapRes = await recordFridayPublished({
    podcastDir: fSwap.root, receivedRoot: fSwap.receivedRoot, episodeArg: 'ep84',
    write: true, now: baseNow, fetchOfficialList: fSwap.fetchOfficialList, fetcher: makeFetcher({ closes: flatCloses }), sendAlert: fSwap.sendAlert,
  })
  assert.equal(swapRes.status, 'INVALID')
  assert.equal(fs.existsSync(path.join(fSwap.root, 'ep84/friday-published')), false)
  assert.equal(fSwap.alerts.length, 1)
  assert.match(fSwap.alerts[0].body, /測試乙.*追高別上.*流出要避/u)

  // 2. Real cover format passes
  const fOk = makeFixture(t)
  fOk.writePublished('ep84', 'friday-published.json', fOk.sourcePayload('ep84', THREE_PLUS_EMPTY_NEXT, { alt_texts: [coverAlt] }))
  fOk.writePublished('ep86', 'friday-published.json', fOk.revealPayload('ep86', flatLast))
  const okRes = await recordFridayPublished({
    podcastDir: fOk.root, receivedRoot: fOk.receivedRoot, episodeArg: 'ep84',
    write: true, now: baseNow, fetchOfficialList: fOk.fetchOfficialList, fetcher: makeFetcher({ closes: flatCloses, podcastDir: fOk.root }), sendAlert: fOk.sendAlert,
  })
  assert.equal(okRes.status, 'RECORDED', JSON.stringify(okRes))

  // 3. Caption mentions 偷偷埋伏 before other stocks -> must NOT block
  const fCap = makeFixture(t)
  fCap.writePublished('ep84', 'friday-published.json', fCap.sourcePayload('ep84', THREE_PLUS_EMPTY_NEXT, {
    caption: '偷偷埋伏這週先空手，來看看測試乙、測試丙、測試丁，追高別上 流出要避 看戲別當佈局',
    alt_texts: [coverAlt],
  }))
  fCap.writePublished('ep86', 'friday-published.json', fCap.revealPayload('ep86', flatLast))
  const capRes = await recordFridayPublished({
    podcastDir: fCap.root, receivedRoot: fCap.receivedRoot, episodeArg: 'ep84',
    write: true, now: baseNow, fetchOfficialList: fCap.fetchOfficialList, fetcher: makeFetcher({ closes: flatCloses, podcastDir: fCap.root }), sendAlert: fCap.sendAlert,
  })
  assert.equal(capRes.status, 'RECORDED', JSON.stringify(capRes))

  // 4. No alt text contains all 4 position names -> must reject
  const fMissingPos = makeFixture(t)
  fMissingPos.writePublished('ep84', 'friday-published.json', fMissingPos.sourcePayload('ep84', THREE_PLUS_EMPTY_NEXT, {
    alt_texts: ['封面', '追高別上 測試乙 流出要避 測試丙 看戲別當佈局 測試丁'],
  }))
  fMissingPos.writePublished('ep86', 'friday-published.json', fMissingPos.revealPayload('ep86', flatLast))
  const missingPosRes = await recordFridayPublished({
    podcastDir: fMissingPos.root, receivedRoot: fMissingPos.receivedRoot, episodeArg: 'ep84',
    write: true, now: baseNow, fetchOfficialList: fMissingPos.fetchOfficialList, fetcher: makeFetcher({ closes: flatCloses }), sendAlert: fMissingPos.sendAlert,
  })
  assert.equal(missingPosRes.status, 'INVALID')
  assert.match(fMissingPos.alerts[0].body, /名單篇替代文字看不出哪一檔在哪一格/u)
})

test('EP86 週五圖卡全程：起點 10 天前改走 TPEx exDailyQ，只看、寫入、離線重驗、重跑已入帳皆通過', async t => {
  const { recordFridayPublished, verifyFridayPublishedLedger } = await import('./lib/friday-published-ledger.mjs')
  const f = makeFixture(t, { sourceEp: 'ep86', revealEp: 'ep88', sourceAir: '2027-01-01', revealAir: '2027-01-08', active: 'ep88' })
  const nextRows = [
    { pos: '偷偷埋伏', code: null, name: '空手' },
    { pos: '追高別上', code: null, name: '空手' },
    { pos: '流出要避', code: '9997', name: '測試丙' },
    { pos: '看戲別當佈局', code: null, name: '空手' },
  ]
  // 9997 流出要避（Q3 underperform）：收盤 100→100（raw 0%），exDailyQ 現金股利 3.0 → total return +3% vs 大盤 0% → 失準
  const tpexRow = [
    '116/01/05', '9997', '測試丙', '100', '97', '0', '3.0', '3.0', '除息', '110', '90', '97', '97',
    '3.0', '0', '0', '0', '0', '0', '0', '0',
  ]
  f.writePublished('ep86', 'friday-published.json', f.sourcePayload('ep86', nextRows, { published_at: '2027-01-03T18:00:00+08:00' }))
  f.writePublished('ep88', 'friday-published.json', f.revealPayload('ep88', [
    { pos: '流出要避', code: '9997', name: '測試丙', verdict: '失準' },
  ], { published_at: '2027-01-10T18:00:00+08:00' }))
  const fetcher = makeFetcher({
    startDate: '2026-12-31',
    endDate: '2027-01-08',
    sessionDates: ['2027-01-04', '2027-01-05', '2027-01-06', '2027-01-07', '2027-01-08'],
    closedDates: ['2027-01-01'],
    closes: { '9997': { start: 100, end: 100 } },
    benchmarkTotal: { start: 10000, end: 10000 },
    tpexPrepostEarliest: '2027-01-02',
    tpexExDailyQRows: [tpexRow],
    podcastDir: f.root,
  })
  const now = new Date('2027-01-10T18:00:00+08:00')
  const opts = { podcastDir: f.root, receivedRoot: f.receivedRoot, episodeArg: 'ep86', now, fetchOfficialList: f.fetchOfficialList, fetcher, sendAlert: f.sendAlert }

  assert.equal((await recordFridayPublished({ ...opts, write: false })).status, 'PREVIEW_PASS')
  assert.equal(fs.existsSync(path.join(f.root, 'ep86/friday-published')), false)

  const written = await recordFridayPublished({ ...opts, write: true })
  assert.equal(written.status, 'RECORDED', JSON.stringify(written))
  const prices = readJson(path.join(f.root, 'ep86/friday-published/official-prices.json'))
  const actionTrace = prices.reveal_scan.rows[0].source_trace.find(s => s.source_id === 'tpex_corporate_actions')
  assert.equal(actionTrace.dataset, 'TPEx exDailyQ')
  assert.match(prices.reveal_scan.meta.candidate_source, /發出去的週五圖卡名單/u)
  assert.doesNotMatch(prices.reveal_scan.meta.candidate_source, /undefined|definition-lock\.json/u)
  assert.doesNotMatch(prices.reveal_scan.meta._status, /verdicts\.computed\.json/u)

  assert.equal(verifyFridayPublishedLedger({ podcastDir: f.root, episode: 'ep86' }).status, 'VERIFIED')
  assert.equal((await recordFridayPublished({ ...opts, write: true })).status, 'ALREADY_RECORDED')
})

test('JP-123: 週五圖卡「沒中」對照為「失準」，原檔與錯誤訊息保留「沒中」，其他未知詞仍擋', async t => {
  const { recordFridayPublished, verifyFridayPublishedLedger } = await import('./lib/friday-published-ledger.mjs')
  const now = new Date('2027-01-03T19:00:00+08:00')
  const twoMissNext = [
    { pos: '偷偷埋伏', code: null, name: '空手' },
    { pos: '追高別上', code: null, name: '空手' },
    { pos: '流出要避', code: '9997', name: '測試丙' },
    { pos: '看戲別當佈局', code: '9996', name: '測試丁' },
  ]
  const twoMissCloses = {
    '9997': { start: 100, end: 105 }, // Q3 +5% -> 失準
    '9996': { start: 100, end: 105 }, // Q4 +5% -> 失準
  }

  await t.test('全部寫「沒中」：預演過、入帳寫「失準」、原檔不動、重跑與同義 -2.json 回已入帳、離線重算過', async st => {
    const f = makeFixture(st)
    f.writePublished('ep84', 'friday-published.json', f.sourcePayload('ep84', twoMissNext))
    const revealDoc = f.revealPayload('ep86', [
      { pos: '流出要避', code: '9997', name: '測試丙', verdict: '沒中' },
      { pos: '看戲別當佈局', code: '9996', name: '測試丁', verdict: '沒中' },
    ])
    const revealPath = f.writePublished('ep86', 'friday-published.json', revealDoc)
    const rawRevealBefore = fs.readFileSync(revealPath)
    const fetcher = makeFetcher({ closes: twoMissCloses, podcastDir: f.root })
    const opts = { podcastDir: f.root, receivedRoot: f.receivedRoot, episodeArg: 'ep84', now, fetchOfficialList: f.fetchOfficialList, fetcher, sendAlert: f.sendAlert }

    const preview = await recordFridayPublished({ ...opts, write: false })
    assert.equal(preview.status, 'PREVIEW_PASS', JSON.stringify(preview))
    assert.deepEqual(preview.scoring_population.items.map(i => i.verdict), ['失準', '失準'])
    assert.deepEqual(preview.scoring_population.expected_strip, { 大中: 0, 中: 0, 失準: 2, 平手: 0 })
    assert.equal(fs.existsSync(path.join(f.root, 'ep84/friday-published')), false)
    assert.equal(fs.existsSync(path.join(f.root, 'ep86/scoring-population.json')), false)

    const written = await recordFridayPublished({ ...opts, write: true })
    assert.equal(written.status, 'RECORDED', JSON.stringify(written))
    const savedResult = readJson(path.join(f.root, 'ep84/friday-published/result.json'))
    const scoring = readJson(path.join(f.root, 'ep86/scoring-population.json'))
    assert.deepEqual(savedResult.items.map(i => i.verdict), ['失準', '失準'])
    assert.deepEqual(scoring.items.map(i => i.verdict), ['失準', '失準'])
    assert.deepEqual(scoring.expected_strip, { 大中: 0, 中: 0, 失準: 2, 平手: 0 })
    assert.deepEqual(fs.readFileSync(path.join(f.root, 'ep84/friday-published/reveal.json')), rawRevealBefore)
    assert.ok(fs.readFileSync(path.join(f.root, 'ep84/friday-published/reveal.json'), 'utf8').includes('沒中'))

    assert.equal((await recordFridayPublished({ ...opts, write: true })).status, 'ALREADY_RECORDED')
    assert.equal(verifyFridayPublishedLedger({ podcastDir: f.root, episode: 'ep84' }).status, 'VERIFIED')

    // Post-ledger -2.json using canonical '失準' for the exact same stocks/verdicts is equivalent
    f.writePublished('ep86', 'friday-published-2.json', f.revealPayload('ep86', [
      { pos: '流出要避', code: '9997', name: '測試丙', verdict: '失準' },
      { pos: '看戲別當佈局', code: '9996', name: '測試丁', verdict: '失準' },
    ], { publication_id: 'pub-ep86-canonical' }))
    assert.equal((await recordFridayPublished({ ...opts, write: true })).status, 'ALREADY_RECORDED')
    assert.equal(f.alerts.length, 0)
  })

  await t.test('混用寫法：檔案「失準」+替代文字「沒中」，與反過來，都過且入帳為「失準」', async st => {
    const cases = [
      ['file-失準-alt-沒中', '失準', '沒中'],
      ['file-沒中-alt-失準', '沒中', '失準'],
    ]
    for (const [label, fileVerdict, altVerdict] of cases) {
      await st.test(label, async sst => {
        const f = makeFixture(sst)
        f.writePublished('ep84', 'friday-published.json', f.sourcePayload('ep84', twoMissNext))
        f.writePublished('ep86', 'friday-published.json', f.revealPayload('ep86', [
          { pos: '流出要避', code: '9997', name: '測試丙', verdict: fileVerdict },
          { pos: '看戲別當佈局', code: '9996', name: '測試丁', verdict: fileVerdict },
        ], {
          caption: `流出要避 測試丙 ${altVerdict}；看戲別當佈局 測試丁 ${altVerdict}`,
          alt_texts: ['封面', `流出要避 測試丙 ${altVerdict}；看戲別當佈局 測試丁 ${altVerdict}`, '矩陣', '排行'],
        }))
        const written = await recordFridayPublished({
          podcastDir: f.root, receivedRoot: f.receivedRoot, episodeArg: 'ep84',
          write: true, now, fetchOfficialList: f.fetchOfficialList,
          fetcher: makeFetcher({ closes: twoMissCloses, podcastDir: f.root }), sendAlert: f.sendAlert,
        })
        assert.equal(written.status, 'RECORDED', `${label}: ${JSON.stringify(written)}`)
        assert.deepEqual(readJson(path.join(f.root, 'ep84/friday-published/result.json')).items.map(i => i.verdict), ['失準', '失準'])
        assert.equal(verifyFridayPublishedLedger({ podcastDir: f.root, episode: 'ep84' }).status, 'VERIFIED')
      })
    }
  })

  await t.test('程式算「中」、貼文寫「沒中」：擋下並印貼文原文「沒中」', async st => {
    const f = makeFixture(st)
    const oneNext = [
      { pos: '偷偷埋伏', code: null, name: '空手' },
      { pos: '追高別上', code: null, name: '空手' },
      { pos: '流出要避', code: null, name: '空手' },
      { pos: '看戲別當佈局', code: '9996', name: '測試丁' },
    ]
    f.writePublished('ep84', 'friday-published.json', f.sourcePayload('ep84', oneNext))
    f.writePublished('ep86', 'friday-published.json', f.revealPayload('ep86', [
      { pos: '看戲別當佈局', code: '9996', name: '測試丁', verdict: '沒中' },
    ]))
    const res = await recordFridayPublished({
      podcastDir: f.root, receivedRoot: f.receivedRoot, episodeArg: 'ep84',
      write: true, now, fetchOfficialList: f.fetchOfficialList,
      fetcher: makeFetcher({ closes: { '9996': { start: 100, end: 95 } }, podcastDir: f.root }), sendAlert: f.sendAlert,
    })
    assert.equal(res.status, 'MISMATCH', JSON.stringify(res))
    assert.equal(fs.existsSync(path.join(f.root, 'ep84/friday-published')), false)
    assert.equal(f.alerts.length, 1)
    assert.match(f.alerts[0].body, /9996 測試丁：貼文寫「沒中」、程式算「中」/u)
  })

  await t.test('替代文字統計「1 中、2 沒中、1 平手」：數目對就過，寫「2 中」或「3 沒中」都擋', async st => {
    const fourNext = [
      { pos: '偷偷埋伏', code: '9999', name: '測試甲' },
      { pos: '追高別上', code: '9998', name: '測試乙' },
      { pos: '流出要避', code: '9997', name: '測試丙' },
      { pos: '看戲別當佈局', code: '9996', name: '測試丁' },
    ]
    const fourLast = [
      { pos: '偷偷埋伏', code: '9999', name: '測試甲', verdict: '中' },
      { pos: '追高別上', code: '9998', name: '測試乙', verdict: '平手' },
      { pos: '流出要避', code: '9997', name: '測試丙', verdict: '沒中' },
      { pos: '看戲別當佈局', code: '9996', name: '測試丁', verdict: '沒中' },
    ]
    const fourCloses = {
      '9999': { start: 100, end: 105 }, // Q1 +5% -> 中
      '9998': { start: 100, end: 101 }, // Q2 +1% -> 平手
      '9997': { start: 100, end: 105 }, // Q3 +5% -> 失準
      '9996': { start: 100, end: 105 }, // Q4 +5% -> 失準
    }
    const body = '測試甲漲 5% 算中、測試乙漲 1% 算平手、測試丙漲 5% 算沒中、測試丁漲 5% 算沒中'

    const fOk = makeFixture(st)
    fOk.writePublished('ep84', 'friday-published.json', fOk.sourcePayload('ep84', fourNext))
    fOk.writePublished('ep86', 'friday-published.json', fOk.revealPayload('ep86', fourLast, {
      alt_texts: ['封面', `上週 4 檔開獎，1 中、2 沒中、1 平手：${body}`],
    }))
    const ok = await recordFridayPublished({
      podcastDir: fOk.root, receivedRoot: fOk.receivedRoot, episodeArg: 'ep84',
      write: true, now, fetchOfficialList: fOk.fetchOfficialList,
      fetcher: makeFetcher({ closes: fourCloses, podcastDir: fOk.root }), sendAlert: fOk.sendAlert,
    })
    assert.equal(ok.status, 'RECORDED', JSON.stringify(ok))
    assert.deepEqual(readJson(path.join(fOk.root, 'ep86/scoring-population.json')).expected_strip, { 大中: 0, 中: 1, 失準: 2, 平手: 1 })

    const fBadHit = makeFixture(st)
    fBadHit.writePublished('ep84', 'friday-published.json', fBadHit.sourcePayload('ep84', fourNext))
    fBadHit.writePublished('ep86', 'friday-published.json', fBadHit.revealPayload('ep86', fourLast, {
      alt_texts: ['封面', `上週 4 檔開獎，2 中、2 沒中、1 平手：${body}`],
    }))
    const badHit = await recordFridayPublished({
      podcastDir: fBadHit.root, receivedRoot: fBadHit.receivedRoot, episodeArg: 'ep84',
      write: true, now, fetchOfficialList: fBadHit.fetchOfficialList,
      fetcher: makeFetcher({ closes: fourCloses, podcastDir: fBadHit.root }), sendAlert: fBadHit.sendAlert,
    })
    assert.equal(badHit.status, 'INVALID', JSON.stringify(badHit))
    assert.match(fBadHit.alerts[0].body, /2 中.*（1）/u)

    const fBadMiss = makeFixture(st)
    fBadMiss.writePublished('ep84', 'friday-published.json', fBadMiss.sourcePayload('ep84', fourNext))
    fBadMiss.writePublished('ep86', 'friday-published.json', fBadMiss.revealPayload('ep86', fourLast, {
      alt_texts: ['封面', `上週 4 檔開獎，1 中、3 沒中、1 平手：${body}`],
    }))
    const badMiss = await recordFridayPublished({
      podcastDir: fBadMiss.root, receivedRoot: fBadMiss.receivedRoot, episodeArg: 'ep84',
      write: true, now, fetchOfficialList: fBadMiss.fetchOfficialList,
      fetcher: makeFetcher({ closes: fourCloses, podcastDir: fBadMiss.root }), sendAlert: fBadMiss.sendAlert,
    })
    assert.equal(badMiss.status, 'INVALID', JSON.stringify(badMiss))
    assert.match(fBadMiss.alerts[0].body, /3 沒中.*（2）/u)
  })

  await t.test('其他沒見過的字（「沒有中」「輸」）照樣擋', async st => {
    const oneNext = [
      { pos: '偷偷埋伏', code: null, name: '空手' },
      { pos: '追高別上', code: null, name: '空手' },
      { pos: '流出要避', code: '9997', name: '測試丙' },
      { pos: '看戲別當佈局', code: null, name: '空手' },
    ]
    for (const badWord of ['沒有中', '輸']) {
      await st.test(`last[].verdict=${badWord}`, async sst => {
        const f = makeFixture(sst)
        f.writePublished('ep84', 'friday-published.json', f.sourcePayload('ep84', oneNext))
        f.writePublished('ep86', 'friday-published.json', f.revealPayload('ep86', [
          { pos: '流出要避', code: '9997', name: '測試丙', verdict: badWord },
        ]))
        const res = await recordFridayPublished({
          podcastDir: f.root, receivedRoot: f.receivedRoot, episodeArg: 'ep84',
          write: true, now, fetchOfficialList: f.fetchOfficialList,
          fetcher: makeFetcher({ closes: twoMissCloses }), sendAlert: f.sendAlert,
        })
        assert.equal(res.status, 'INVALID', JSON.stringify(res))
        assert.match(f.alerts[0].body, new RegExp(`last\\[0\\]\\.verdict 無效.*${badWord}`, 'u'))
      })
      await st.test(`alt_texts=${badWord}`, async sst => {
        const f = makeFixture(sst)
        f.writePublished('ep84', 'friday-published.json', f.sourcePayload('ep84', oneNext))
        f.writePublished('ep86', 'friday-published.json', f.revealPayload('ep86', [
          { pos: '流出要避', code: '9997', name: '測試丙', verdict: '失準' },
        ], {
          caption: `流出要避 測試丙 ${badWord}`,
          alt_texts: ['封面', `流出要避 測試丙 ${badWord}`, '矩陣', '排行'],
        }))
        const res = await recordFridayPublished({
          podcastDir: f.root, receivedRoot: f.receivedRoot, episodeArg: 'ep84',
          write: true, now, fetchOfficialList: f.fetchOfficialList,
          fetcher: makeFetcher({ closes: twoMissCloses }), sendAlert: f.sendAlert,
        })
        assert.equal(res.status, 'INVALID', JSON.stringify(res))
        assert.match(f.alerts[0].body, new RegExp(`測試丙.*${badWord}`, 'u'))
      })
    }
  })

  await t.test('R1 修正：股名後與統計處的未知判定字必擋，句中字與共管寫法不誤擋，反向 -2.json 視為未變', async st => {
    const twoMissLastCanonical = [
      { pos: '流出要避', code: '9997', name: '測試丙', verdict: '失準' },
      { pos: '看戲別當佈局', code: '9996', name: '測試丁', verdict: '失準' },
    ]
    const twoMissLastAlias = [
      { pos: '流出要避', code: '9997', name: '測試丙', verdict: '沒中' },
      { pos: '看戲別當佈局', code: '9996', name: '測試丁', verdict: '沒中' },
    ]

    for (const [label, altText, badWord] of [
      ['stock-space-輸', '測試丙 輸、測試丁 沒中', '輸'],
      ['stock-colon-沒有中', '測試丙：沒有中、測試丁：沒中', '沒有中'],
      ['stock-paren-不中', '測試丙（不中）、測試丁（沒中）', '不中'],
      ['stock-comma-未中', '測試丙，未中、測試丁，沒中', '未中'],
    ]) {
      await st.test(label, async sst => {
        const f = makeFixture(sst)
        f.writePublished('ep84', 'friday-published.json', f.sourcePayload('ep84', twoMissNext))
        f.writePublished('ep86', 'friday-published.json', f.revealPayload('ep86', twoMissLastCanonical, {
          alt_texts: ['封面', altText, '矩陣', '排行'],
        }))
        const res = await recordFridayPublished({
          podcastDir: f.root, receivedRoot: f.receivedRoot, episodeArg: 'ep84',
          write: true, now, fetchOfficialList: f.fetchOfficialList,
          fetcher: makeFetcher({ closes: twoMissCloses }), sendAlert: f.sendAlert,
        })
        assert.equal(res.status, 'INVALID', `${label}: ${JSON.stringify(res)}`)
        assert.equal(fs.existsSync(path.join(f.root, 'ep84/friday-published')), false)
        assert.equal(f.alerts.length, 1)
        assert.match(f.alerts[0].body, new RegExp(`測試丙.*${badWord}`, 'u'))
      })
    }

    for (const [label, altText, badWord] of [
      ['count-沒有中', '3 沒有中：測試丙 沒中、測試丁 沒中', '沒有中'],
      ['count-檔-不中', '2 檔不中：測試丙 沒中、測試丁 沒中', '不中'],
    ]) {
      await st.test(label, async sst => {
        const f = makeFixture(sst)
        f.writePublished('ep84', 'friday-published.json', f.sourcePayload('ep84', twoMissNext))
        f.writePublished('ep86', 'friday-published.json', f.revealPayload('ep86', twoMissLastCanonical, {
          alt_texts: ['封面', altText, '矩陣', '排行'],
        }))
        const res = await recordFridayPublished({
          podcastDir: f.root, receivedRoot: f.receivedRoot, episodeArg: 'ep84',
          write: true, now, fetchOfficialList: f.fetchOfficialList,
          fetcher: makeFetcher({ closes: twoMissCloses }), sendAlert: f.sendAlert,
        })
        assert.equal(res.status, 'INVALID', `${label}: ${JSON.stringify(res)}`)
        assert.equal(fs.existsSync(path.join(f.root, 'ep84/friday-published')), false)
        assert.equal(f.alerts.length, 1)
        assert.match(f.alerts[0].body, new RegExp(badWord, 'u'))
      })
    }

    for (const [label, altText] of [
      ['shared-verdict', '測試丙、測試丁 都沒中'],
      ['mid-sentence-words-count', '上週 2 檔表現不錯，運輸股錯過高點，2 沒中：測試丙 沒中、測試丁 沒中'],
      ['mid-sentence-words-after-stock', '測試丙漲 5% 表現不錯 沒中；測試丁 運輸股 錯過高點 沒中'],
    ]) {
      await st.test(label, async sst => {
        const f = makeFixture(sst)
        f.writePublished('ep84', 'friday-published.json', f.sourcePayload('ep84', twoMissNext))
        f.writePublished('ep86', 'friday-published.json', f.revealPayload('ep86', twoMissLastAlias, {
          alt_texts: ['封面', altText, '矩陣', '排行'],
        }))
        const res = await recordFridayPublished({
          podcastDir: f.root, receivedRoot: f.receivedRoot, episodeArg: 'ep84',
          write: true, now, fetchOfficialList: f.fetchOfficialList,
          fetcher: makeFetcher({ closes: twoMissCloses, podcastDir: f.root }), sendAlert: f.sendAlert,
        })
        assert.equal(res.status, 'RECORDED', `${label}: ${JSON.stringify(res)}`)
      })
    }

    await st.test('反向 -2.json：原帳寫「失準」、新版改成「沒中」仍回已入帳', async sst => {
      const f = makeFixture(sst)
      f.writePublished('ep84', 'friday-published.json', f.sourcePayload('ep84', twoMissNext))
      f.writePublished('ep86', 'friday-published.json', f.revealPayload('ep86', twoMissLastCanonical))
      const fetcher = makeFetcher({ closes: twoMissCloses, podcastDir: f.root })
      const opts = { podcastDir: f.root, receivedRoot: f.receivedRoot, episodeArg: 'ep84', now, fetchOfficialList: f.fetchOfficialList, fetcher, sendAlert: f.sendAlert }
      assert.equal((await recordFridayPublished({ ...opts, write: true })).status, 'RECORDED')
      f.writePublished('ep86', 'friday-published-2.json', f.revealPayload('ep86', twoMissLastAlias, {
        publication_id: 'pub-ep86-alias',
      }))
      assert.equal((await recordFridayPublished({ ...opts, write: true })).status, 'ALREADY_RECORDED')
      assert.equal(f.alerts.length, 0)
    })
  })

  await t.test('R2 修正：統一統計規則含檔字、支援了、跨換行抓未知判定、drift 保留原錯、漢字邊界正例', async st => {
    const twoMissLastCanonical = [
      { pos: '流出要避', code: '9997', name: '測試丙', verdict: '失準' },
      { pos: '看戲別當佈局', code: '9996', name: '測試丁', verdict: '失準' },
    ]
    const twoMissLastAlias = [
      { pos: '流出要避', code: '9997', name: '測試丙', verdict: '沒中' },
      { pos: '看戲別當佈局', code: '9996', name: '測試丁', verdict: '沒中' },
    ]

    for (const [label, altText, pattern] of [
      ['count-檔沒中-mismatch', '3 檔沒中：測試丙 沒中、測試丁 沒中', /3 沒中.*（2）/u],
      ['stock-贏了', '測試丙贏了，測試丁沒中', /測試丙.*贏/u],
      ['count-檔贏了', '上週有 3 檔贏了。測試丙 沒中、測試丁 沒中', /贏/u],
      ['stock-newline-輸', '上週 ２ 失準：測試丙\n輸、測試丁 沒中', /測試丙.*輸/u],
    ]) {
      await st.test(label, async sst => {
        const f = makeFixture(sst)
        f.writePublished('ep84', 'friday-published.json', f.sourcePayload('ep84', twoMissNext))
        f.writePublished('ep86', 'friday-published.json', f.revealPayload('ep86', twoMissLastCanonical, {
          alt_texts: ['封面', altText, '矩陣', '排行'],
        }))
        const res = await recordFridayPublished({
          podcastDir: f.root, receivedRoot: f.receivedRoot, episodeArg: 'ep84',
          write: true, now, fetchOfficialList: f.fetchOfficialList,
          fetcher: makeFetcher({ closes: twoMissCloses }), sendAlert: f.sendAlert,
        })
        assert.equal(res.status, 'INVALID', `${label}: ${JSON.stringify(res)}`)
        assert.equal(fs.existsSync(path.join(f.root, 'ep84/friday-published')), false)
        assert.equal(f.alerts.length, 1)
        assert.match(f.alerts[0].body, pattern)
      })
    }

    for (const [label, lastRows, altText] of [
      ['count-檔沒中-match', twoMissLastAlias, '2 檔沒中：測試丙 沒中、測試丁 沒中'],
      ['han-boundary-錯過-after-stock', twoMissLastCanonical, '測試丙錯過高點，失準；測試丁 沒中'],
      ['han-boundary-錯過-after-count', twoMissLastAlias, '上週 2 檔錯過高點，2 沒中：測試丙 沒中、測試丁 沒中'],
      ['han-boundary-輸出-贏面', twoMissLastCanonical, '測試丙輸出大增，失準；測試丁贏面大，失準'],
    ]) {
      await st.test(label, async sst => {
        const f = makeFixture(sst)
        f.writePublished('ep84', 'friday-published.json', f.sourcePayload('ep84', twoMissNext))
        f.writePublished('ep86', 'friday-published.json', f.revealPayload('ep86', lastRows, {
          alt_texts: ['封面', altText, '矩陣', '排行'],
        }))
        const res = await recordFridayPublished({
          podcastDir: f.root, receivedRoot: f.receivedRoot, episodeArg: 'ep84',
          write: true, now, fetchOfficialList: f.fetchOfficialList,
          fetcher: makeFetcher({ closes: twoMissCloses, podcastDir: f.root }), sendAlert: f.sendAlert,
        })
        assert.equal(res.status, 'RECORDED', `${label}: ${JSON.stringify(res)}`)
      })
    }

    await st.test('POST_LEDGER_DRIFT 通知保留新版替代文字原始錯誤（股名與原字）', async sst => {
      const f = makeFixture(sst)
      f.writePublished('ep84', 'friday-published.json', f.sourcePayload('ep84', twoMissNext))
      f.writePublished('ep86', 'friday-published.json', f.revealPayload('ep86', twoMissLastCanonical))
      const fetcher = makeFetcher({ closes: twoMissCloses, podcastDir: f.root })
      const opts = { podcastDir: f.root, receivedRoot: f.receivedRoot, episodeArg: 'ep84', now, fetchOfficialList: f.fetchOfficialList, fetcher, sendAlert: f.sendAlert }
      assert.equal((await recordFridayPublished({ ...opts, write: true })).status, 'RECORDED')
      f.writePublished('ep86', 'friday-published-2.json', f.revealPayload('ep86', twoMissLastCanonical, {
        publication_id: 'pub-ep86-bad-alt',
        alt_texts: ['封面', '測試丙 輸、測試丁 沒中', '矩陣', '排行'],
      }))
      const drift = await recordFridayPublished({ ...opts, write: true })
      assert.equal(drift.status, 'POST_LEDGER_DRIFT', JSON.stringify(drift))
      assert.equal(f.alerts.length, 1)
      assert.match(f.alerts[0].body, /名單、判定或貼文寫法與原帳不同/u)
      assert.match(f.alerts[0].body, /測試丙.*輸/u)
    })
  })

  await t.test('R3 修正：緊接股名的判定優先（跨行與右括號），冒號標題不算緊接', async st => {
    const twoHitLast = [
      { pos: '流出要避', code: '9997', name: '測試丙', verdict: '中' },
      { pos: '看戲別當佈局', code: '9996', name: '測試丁', verdict: '中' },
    ]
    const twoHitCloses = {
      '9997': { start: 100, end: 95 }, // Q3 -5% -> 中
      '9996': { start: 100, end: 95 }, // Q4 -5% -> 中
    }
    const twoMissLastAlias = [
      { pos: '流出要避', code: '9997', name: '測試丙', verdict: '沒中' },
      { pos: '看戲別當佈局', code: '9996', name: '測試丁', verdict: '沒中' },
    ]
    const splitLast = [
      { pos: '流出要避', code: '9997', name: '測試丙', verdict: '中' },
      { pos: '看戲別當佈局', code: '9996', name: '測試丁', verdict: '失準' },
    ]
    const splitCloses = {
      '9997': { start: 100, end: 95 },  // Q3 -5% -> 中
      '9996': { start: 100, end: 105 }, // Q4 +5% -> 失準
    }
    const reverseSplitLast = [
      { pos: '流出要避', code: '9997', name: '測試丙', verdict: '失準' },
      { pos: '看戲別當佈局', code: '9996', name: '測試丁', verdict: '中' },
    ]
    const reverseSplitCloses = {
      '9997': { start: 100, end: 105 }, // Q3 +5% -> 失準
      '9996': { start: 100, end: 95 },  // Q4 -5% -> 中
    }

    for (const [label, lastRows, closes, altText, pattern] of [
      ['cross-line-known-verdict', twoHitLast, twoHitCloses, '上週 ２ 中：測試丙\n沒中、測試丁 中', /測試丙.*沒中.*中/u],
      ['right-paren-unknown-verdict', twoMissLastAlias, twoMissCloses, '（測試丙）輸、測試丁 沒中', /測試丙.*輸/u],
    ]) {
      await st.test(label, async sst => {
        const f = makeFixture(sst)
        f.writePublished('ep84', 'friday-published.json', f.sourcePayload('ep84', twoMissNext))
        f.writePublished('ep86', 'friday-published.json', f.revealPayload('ep86', lastRows, {
          alt_texts: ['封面', altText, '矩陣', '排行'],
        }))
        const res = await recordFridayPublished({
          podcastDir: f.root, receivedRoot: f.receivedRoot, episodeArg: 'ep84',
          write: true, now, fetchOfficialList: f.fetchOfficialList,
          fetcher: makeFetcher({ closes }), sendAlert: f.sendAlert,
        })
        assert.equal(res.status, 'INVALID', `${label}: ${JSON.stringify(res)}`)
        assert.equal(fs.existsSync(path.join(f.root, 'ep84/friday-published')), false)
        assert.equal(f.alerts.length, 1)
        assert.match(f.alerts[0].body, pattern)
      })
    }

    for (const [label, lastRows, closes, altText] of [
      ['right-paren-valid-verdict', twoMissLastAlias, twoMissCloses, '（測試丙）沒中、測試丁 沒中'],
      ['colon-heading-not-direct', splitLast, splitCloses, '中：測試丙\n失準：測試丁'],
      ['direct-overrides-clause-borrow', reverseSplitLast, reverseSplitCloses, '上週 1 中：測試丙\n失準、測試丁 中'],
    ]) {
      await st.test(label, async sst => {
        const f = makeFixture(sst)
        f.writePublished('ep84', 'friday-published.json', f.sourcePayload('ep84', twoMissNext))
        f.writePublished('ep86', 'friday-published.json', f.revealPayload('ep86', lastRows, {
          alt_texts: ['封面', altText, '矩陣', '排行'],
        }))
        const res = await recordFridayPublished({
          podcastDir: f.root, receivedRoot: f.receivedRoot, episodeArg: 'ep84',
          write: true, now, fetchOfficialList: f.fetchOfficialList,
          fetcher: makeFetcher({ closes, podcastDir: f.root }), sendAlert: f.sendAlert,
        })
        assert.equal(res.status, 'RECORDED', `${label}: ${JSON.stringify(res)}`)
        assert.equal(verifyFridayPublishedLedger({ podcastDir: f.root, episode: 'ep84' }).status, 'VERIFIED')
      })
    }
  })
})
