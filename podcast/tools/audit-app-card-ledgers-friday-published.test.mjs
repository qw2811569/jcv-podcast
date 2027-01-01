import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { auditAppCardLedgers, inspectAppCardLedger, verifierSourceFingerprint } from './audit-app-card-ledgers.mjs'
import { recordFridayPublished, verifyFridayPublishedLedger } from './lib/friday-published-ledger.mjs'

const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const encode = value => `${JSON.stringify(value, null, 2)}\n`

function setupAuditFixture(t) {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'fp-audit-'))
  t.after(() => fs.rmSync(repo, { recursive: true, force: true }))
  const root = path.join(repo, 'podcast')
  const receivedRoot = path.join(root, 'data/drive-received')
  fs.mkdirSync(path.join(root, 'tools'), { recursive: true })
  fs.writeFileSync(path.join(repo, '.podcast-local.json'), encode({ recordingNotionWriter: 'claude-app' }))
  const writeJson = (rel, value) => {
    const dest = path.join(root, rel)
    fs.mkdirSync(path.dirname(dest), { recursive: true })
    fs.writeFileSync(dest, encode(value))
  }
  const registry = {
    schema_version: 1,
    active_episode: 'ep84',
    episodes: {
      ep80: { episode: 80, air_date: '2026-12-11', weekday: 'fri', slot_type: 'fri', previous_published_episode: 'ep79', status: 'published', exception: null },
      ep82: { episode: 82, air_date: '2026-12-18', weekday: 'fri', slot_type: 'fri', previous_published_episode: 'ep81', status: 'published', exception: null },
      ep84: { episode: 84, air_date: '2026-12-25', weekday: 'fri', slot_type: 'fri', previous_published_episode: 'ep83', status: 'cancelled', exception: null },
    },
  }
  writeJson('episode-registry.json', registry)
  writeJson('tools/episode-types.json', JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'episode-types.json'), 'utf8')))
  writeJson('tools/biaotai-history.json', { schema_version: 1, weeks: [] })
  return { repo, root, receivedRoot, writeJson, registry }
}

async function seedRecordedEp82(f) {
  const registry = JSON.parse(fs.readFileSync(path.join(f.root, 'episode-registry.json'), 'utf8'))
  registry.episodes.ep84.status = 'published'
  f.writeJson('episode-registry.json', registry)
  const receipt = (url, rows) => {
    const raw = encode({ status: 200, final_url: url, redirect_chain: [], body_base64: Buffer.from(JSON.stringify(rows)).toString('base64') })
    return { fetch_receipt_base64: Buffer.from(raw).toString('base64'), fetch_receipt_sha256: sha(raw) }
  }
  const twseUrl = 'https://openapi.twse.com.tw/v1/opendata/t187ap03_L'
  const tpexUrl = 'https://www.tpex.org.tw/openapi/v1/mopsfin_t187ap03_O'
  const officialList = {
    sources: [
      { market: 'twse', url: twseUrl, ...receipt(twseUrl, [{ 公司代號: '9999', 公司簡稱: '測試甲' }]) },
      { market: 'tpex', url: tpexUrl, ...receipt(tpexUrl, [{ SecuritiesCompanyCode: '9997', CompanyName: '測試丙' }]) },
    ],
  }
  const nextRows = [
    { pos: '偷偷埋伏', code: '9999', name: '測試甲' },
    { pos: '追高別上', code: null, name: '空手' },
    { pos: '流出要避', code: null, name: '空手' },
    { pos: '看戲別當佈局', code: null, name: '空手' },
  ]
  const lastRows = [{ pos: '偷偷埋伏', code: '9999', name: '測試甲', verdict: '中' }]
  const writePub = (ep, doc) => {
    const dest = path.join(f.receivedRoot, ep, 'cards/published/friday-published.json')
    fs.mkdirSync(path.dirname(dest), { recursive: true })
    fs.writeFileSync(dest, encode(doc))
  }
  writePub('ep82', {
    schema: 'friday-published/v1', episode: 'EP82', platform: 'instagram', publication_id: 'pub-82',
    published_at: '2026-12-20T18:00:00+08:00', caption: '偷偷埋伏 測試甲', alt_texts: ['封面', '偷偷埋伏 測試甲 追高別上 空手 流出要避 空手 看戲別當佈局 空手'],
    last: [], next: nextRows,
  })
  writePub('ep84', {
    schema: 'friday-published/v1', episode: 'EP84', platform: 'instagram', publication_id: 'pub-84',
    published_at: '2026-12-27T18:00:00+08:00', caption: '偷偷埋伏 測試甲 中', alt_texts: ['封面', '測試甲 中'],
    last: lastRows,
    next: [
      { pos: '偷偷埋伏', code: null, name: '空手' }, { pos: '追高別上', code: null, name: '空手' },
      { pos: '流出要避', code: null, name: '空手' }, { pos: '看戲別當佈局', code: null, name: '空手' },
    ],
  })
  const openSet = new Set(['2026-12-18', '2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24'])
  const canonicalJson = v => Array.isArray(v) ? v.map(canonicalJson) : (v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, canonicalJson(v[k])])) : v)
  const wrap = obj => {
    const canonical = JSON.stringify(canonicalJson(obj))
    const hash = sha(canonical)
    const dest = path.join(f.root, 'data/raw', `${hash}.json`)
    if (!fs.existsSync(dest)) { fs.mkdirSync(path.dirname(dest), { recursive: true }); fs.writeFileSync(dest, canonical) }
    return { json: obj, fromCache: false, raw_sha256: hash }
  }
  const fetcher = async url => {
    const u = new URL(url)
    if (u.pathname === '/rwd/zh/afterTrading/MI_INDEX' && u.searchParams.get('type') === 'ALLBUT0999') {
      const y = u.searchParams.get('date')
      const iso = `${y.slice(0, 4)}-${y.slice(4, 6)}-${y.slice(6, 8)}`
      if (!openSet.has(iso)) return wrap({ stat: '很抱歉，沒有符合條件的資料!', date: y, tables: [] })
      return wrap({
        stat: 'OK', date: y, tables: [
          { title: '每日收盤行情', fields: ['證券代號', '證券名稱', '收盤價'], data: [['9999', '測試甲', iso === '2026-12-24' ? '115' : '100']] },
          { title: '價格指數(臺灣證券交易所)', fields: ['指數', '收盤指數'], data: [['發行量加權股價指數', iso === '2026-12-24' ? '10050' : '10000']] },
        ],
      })
    }
    if (u.pathname === '/www/zh-tw/afterTrading/dailyQuotes') {
      const iso = decodeURIComponent(u.searchParams.get('date')).replaceAll('/', '-')
      const y = iso.replaceAll('-', '')
      if (!openSet.has(iso)) return wrap({ stat: 'ok', date: y, tables: [{ title: '上櫃股票行情', fields: ['代號', '名稱', '收盤'], data: [] }] })
      return wrap({ stat: 'ok', date: y, tables: [{ title: '上櫃股票行情', fields: ['代號', '名稱', '收盤'], data: [['9997', '測試丙', '50']] }] })
    }
    if (u.pathname === '/rwd/zh/afterTrading/MI_INDEX' && u.searchParams.get('type') === 'IND') {
      const y = u.searchParams.get('date')
      const end = y === '20261224'
      return wrap({
        stat: 'OK', date: y, tables: [
          { title: '報酬指數(臺灣證券交易所)', fields: ['報酬指數', '收盤指數'], data: [['發行量加權股價報酬指數', end ? '10050' : '10000']] },
          { title: '價格指數(臺灣證券交易所)', fields: ['指數', '收盤指數'], data: [['發行量加權股價指數', end ? '10050' : '10000']] },
        ],
      })
    }
    if (u.pathname === '/rwd/zh/exRight/TWT49U') {
      return wrap({ stat: 'OK', strDate: u.searchParams.get('startDate'), endDate: u.searchParams.get('endDate'), fields: ['資料日期', '股票代號', '股票名稱', '除權息前收盤價', '除權息參考價', '權值+息值', '權/息', '詳細資料', '最近一次申報資料'], data: [] })
    }
    if (u.pathname === '/openapi/v1/tpex_exright_prepost') {
      return wrap([{ SecuritiesCompanyCode: '9990', ExRrightsExDividendDate: '115/12/18', CashDividend: '0', StockDividendRatio: '0', SubscriptionRatioToNewSharesIssued: '0', SubscriptionPricePerShare: '0' }])
    }
    if (u.pathname === '/exchangeReport/TWTAUU') {
      return wrap({ stat: 'OK', title: '減資恢復買賣參考價格', strDate: u.searchParams.get('startDate'), endDate: u.searchParams.get('endDate'), fields: ['恢復買賣日期', '股票代號'], data: [] })
    }
    if (u.pathname === '/exchangeReport/TWTB8U') {
      return wrap({ stat: 'OK', title: '變更股票面額恢復買賣參考價格', params: { action: 'TWTB8U', startDate: u.searchParams.get('startDate'), endDate: u.searchParams.get('endDate'), response: 'json' }, fields: ['恢復買賣日期', '股票代號'], data: [] })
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
    throw new Error(`Unexpected URL: ${url}`)
  }
  const res = await recordFridayPublished({
    podcastDir: f.root, receivedRoot: f.receivedRoot, episodeArg: 'ep82',
    write: true, now: new Date('2026-12-27T19:00:00+08:00'),
    fetchOfficialList: async () => officialList, fetcher, sendAlert: async () => ({ action: 'notified' }),
  })
  assert.equal(res.status, 'RECORDED', JSON.stringify(res))
}

test('Part 3: audit verifies friday-published with cache and detects tampered official prices', async t => {
  const f = setupAuditFixture(t)
  await seedRecordedEp82(f)
  let checks = 0
  const verifyFridayPublished = args => { checks++; return verifyFridayPublishedLedger(args) }
  const first = await inspectAppCardLedger({ podcastDir: f.root, episode: 'ep82', verifyFridayPublished, sourceFingerprint: verifierSourceFingerprint })
  assert.equal(first.ledger.status, 'VERIFIED')
  assert.equal(first.ledger.source, 'friday-published')
  assert.equal(first.ledger.verification, 'CHECKED_NOW')
  assert.equal(checks, 1)

  const second = await inspectAppCardLedger({ podcastDir: f.root, episode: 'ep82', verifyFridayPublished, sourceFingerprint: verifierSourceFingerprint })
  assert.equal(second.ledger.status, 'VERIFIED')
  assert.equal(second.ledger.verification, 'CACHED_SETTLED_UNCHANGED')
  assert.equal(checks, 1)

  // Tamper official-prices.json -> cache misses and verifier throws
  fs.appendFileSync(path.join(f.root, 'ep82/friday-published/official-prices.json'), '\n')
  await assert.rejects(() => inspectAppCardLedger({ podcastDir: f.root, episode: 'ep82', verifyFridayPublished, sourceFingerprint: verifierSourceFingerprint }), /SHA/u)
  assert.equal(checks, 2)

  // Restore official-prices.json -> cache matches again; then delete a raw file in podcastDir/data/raw -> cache MUST miss and throw
  const pricesFile = path.join(f.root, 'ep82/friday-published/official-prices.json')
  fs.writeFileSync(pricesFile, fs.readFileSync(pricesFile, 'utf8').slice(0, -1))
  const recached = await inspectAppCardLedger({ podcastDir: f.root, episode: 'ep82', verifyFridayPublished, sourceFingerprint: verifierSourceFingerprint })
  assert.equal(recached.ledger.verification, 'CACHED_SETTLED_UNCHANGED')
  assert.equal(checks, 2)
  const rawDir = path.join(f.root, 'data/raw')
  const rawName = fs.readdirSync(rawDir).find(n => n.endsWith('.json'))
  fs.unlinkSync(path.join(rawDir, rawName))
  await assert.rejects(() => inspectAppCardLedger({ podcastDir: f.root, episode: 'ep82', verifyFridayPublished, sourceFingerprint: verifierSourceFingerprint }), /raw/u)
  assert.equal(checks, 3)
})

test('Part 3: audit includes recent two aired Fridays as MISSING without sending new Telegrams', async t => {
  const f = setupAuditFixture(t)
  const notified = []
  const result = await auditAppCardLedgers({
    podcastDir: f.root,
    now: new Date('2026-12-27T12:00:00+08:00'),
    notify: async args => notified.push(args),
  })
  assert.deepEqual(result.results.map(r => r.episode), ['ep80', 'ep82'])
  for (const row of result.results) {
    assert.equal(row.ledger.status, 'MISSING')
    assert.match(row.error, /沒有路線檔，也還沒入帳/u)
    assert.match(row.next_action, /friday-published\.json/u)
  }
  assert.equal(notified.length, 0, 'newly listed recent Fridays must not trigger new Telegrams')
})

test('M7: Friday morning in_production episode is NOT counted before airing', async t => {
  const f = setupAuditFixture(t)
  const reg = JSON.parse(fs.readFileSync(path.join(f.root, 'episode-registry.json'), 'utf8'))
  reg.episodes.ep84.status = 'in_production'
  f.writeJson('episode-registry.json', reg)
  const morning = await auditAppCardLedgers({
    podcastDir: f.root,
    now: new Date('2026-12-25T08:00:00+08:00'),
    notify: async () => { throw new Error('must not notify newly listed Fridays') },
  })
  assert.deepEqual(morning.results.map(r => r.episode), ['ep80', 'ep82'])

  reg.episodes.ep84.status = 'published'
  f.writeJson('episode-registry.json', reg)
  const aired = await auditAppCardLedgers({
    podcastDir: f.root,
    now: new Date('2026-12-25T20:00:00+08:00'),
    notify: async () => { throw new Error('must not notify newly listed Fridays') },
  })
  assert.deepEqual(aired.results.map(r => r.episode), ['ep82', 'ep84'])
})

test('M6: corrupt friday-release-route.json in original window still triggers RELEASE_BLOCKED notification', async t => {
  const f = setupAuditFixture(t)
  // ep84 is active_episode (originalWindow); give it a corrupt route file
  const registry = JSON.parse(fs.readFileSync(path.join(f.root, 'episode-registry.json'), 'utf8'))
  registry.episodes.ep84.status = 'published'
  f.writeJson('episode-registry.json', registry)
  f.writeJson('ep84/friday-release-route.json', { schema: 'broken' })
  const notified = []
  const result = await auditAppCardLedgers({
    podcastDir: f.root,
    now: new Date('2026-12-27T12:00:00+08:00'),
    notify: async args => notified.push(args),
  })
  const ep84 = result.results.find(r => r.episode === 'ep84')
  const ep82 = result.results.find(r => r.episode === 'ep82')
  assert.equal(ep84.status, 'RELEASE_BLOCKED')
  assert.match(ep84.error, /FRIDAY_ROUTE_BINDING_INVALID/u)
  assert.equal(ep82.ledger.status, 'MISSING')
  assert.deepEqual(notified.map(n => n.episodeHint), ['ep84'])
})
