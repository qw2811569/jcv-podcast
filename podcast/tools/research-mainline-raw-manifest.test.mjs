import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { collectLockedScan } from './collect-reveal-scan.mjs'
import { mainlineDailyFromScan } from './lib/reveal-daily-contract.mjs'
import { RAW_MANIFEST_PATH, checkResearchMainlineRawManifest, deriveResearchMainlineRawManifest } from './lib/research-mainline-raw-manifest.mjs'
import { main as strategyMain } from './check-research-mainline-strategy.mjs'
import { main as rawMain } from './check-research-mainline-raw-manifest.mjs'

const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
const jsonBytes = value => `${JSON.stringify(value, null, 2)}\n`

function writeJson(root, rel, value) {
  const bytes = jsonBytes(value)
  const target = path.join(root, rel)
  fs.mkdirSync(path.dirname(target), { recursive: true })
  fs.writeFileSync(target, bytes)
  return { path: rel, sha256: sha(bytes), bytes: Buffer.byteLength(bytes) }
}
const refOnly = ({ path: rel, sha256 }) => ({ path: rel, sha256 })
const sortedByPath = rows => [...rows].sort((a, b) => a.path.localeCompare(b.path, 'en'))

const EXPECTED_SETTLEMENT_PATHS = Object.freeze([
  'ep90/research-mainline-shadow-settlement.json',
  'ep92/research-mainline-shadow-settlement.json',
])
const EXPECTED_ARTIFACT_PATHS = Object.freeze([
  'ep90/published-calls.json',
  'ep90/research-mainline-shadow-settlement.json',
  'ep92/definition-lock.json',
  'ep92/published-calls.json',
  'ep92/research-mainline-shadow-settlement.json',
  'ep92/reveal-daily.json',
  'ep92/reveal-scan-contract.json',
  'ep94/definition-lock.json',
  'ep94/reveal-daily.json',
  'ep94/reveal-scan-contract.json',
])
const EXPECTED_RAW_COUNT = 34

const DAILY_PRICES = Object.freeze({
  '20260828': { twse: [98, 100], tpex: [49, 50] },
  '20260831': { twse: [102, 104], tpex: [51, 52] },
  '20260901': { twse: [104, 105], tpex: [52, 53] },
  '20260902': { twse: [104, 105], tpex: [52, 53] },
  '20260903': { twse: [104, 105], tpex: [52, 53] },
  '20260904': { twse: [106, 112], tpex: [54, 56] },
  '20260907': { twse: [108, 110], tpex: [57, 58] },
  '20260908': { twse: [110, 112], tpex: [58, 59] },
  '20260909': { twse: [110, 112], tpex: [58, 59] },
  '20260910': { twse: [110, 112], tpex: [58, 59] },
  '20260911': { twse: [114, 118], tpex: [59, 60] },
})

async function fixture(t) {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'mainline-raw-')))
  t.after(() => fs.rmSync(base, { recursive: true, force: true }))
  const root = path.join(base, 'podcast')
  const outside = path.join(base, 'outside')
  const rawDir = path.join(root, 'data/raw')
  fs.mkdirSync(rawDir, { recursive: true })
  fs.mkdirSync(outside, { recursive: true })

  const fetchedRaw = new Map()

  // Offline synthetic fetcher that persists content-addressed raw payloads inside the temp root.
  const fetcher = async rawUrl => {
    const u = new URL(rawUrl)
    const date = u.searchParams.get('date')?.replaceAll('/', '')
    let body
    if (u.pathname.endsWith('/MI_INDEX')) {
      if (u.searchParams.get('type') === 'IND') {
        body = {
          stat: 'OK',
          date,
          tables: [{
            title: '報酬指數(臺灣證券交易所)',
            fields: ['報酬指數', '收盤指數'],
            data: [['發行量加權股價報酬指數', date === '20260911' ? 1020 : date === '20260904' ? 1010 : 1000]],
          }],
        }
      } else {
        const [open, close] = DAILY_PRICES[date]?.twse ?? [99, 100]
        body = {
          stat: 'OK',
          date,
          tables: [{
            title: '每日收盤行情',
            fields: ['證券代號', '證券名稱', '開盤價', '收盤價'],
            data: [['1001', '測試上市', open, close], ['9998', '合成上市', 100, 100]],
          }],
        }
      }
    } else if (u.pathname.endsWith('/dailyQuotes')) {
      const [open, close] = DAILY_PRICES[date]?.tpex ?? [49, 50]
      body = {
        stat: 'ok',
        date,
        tables: [{
          title: '上櫃股票行情',
          fields: ['代號', '名稱', '開盤', '收盤'],
          data: [['1002', '測試上櫃', open, close], ['9999', '合成上櫃', 50, 50]],
        }],
      }
    } else if (u.pathname.endsWith('/TWT49U')) {
      body = {
        stat: '很抱歉，沒有符合條件的資料!',
        strDate: u.searchParams.get('startDate'),
        endDate: u.searchParams.get('endDate'),
        data: [],
      }
    } else if (u.pathname.endsWith('/tpex_exright_prepost')) {
      body = [{ ExRrightsExDividendDate: '1150101', SecuritiesCompanyCode: '9999', CashDividend: '0', StockDividendRatio: '0', SubscriptionRatioToNewSharesIssued: '0', SubscriptionPricePerShare: '0' }]
    } else if (u.pathname.endsWith('/sprcHis')) {
      const year = u.searchParams.get('date')
      const data = year === '2026' ? [[1, '上櫃股票', '9999', '合成上櫃', '115/01/01', '8:00', '-', '-']] : []
      body = { date: year, stat: 'ok', tables: [{ date: year, totalCount: data.length, fields: ['編號', '有價證券類別', '有價證券代號', '有價證券名稱', '暫停交易日期', '暫停交易時間', '恢復交易日期', '恢復交易時間'], data }] }
    } else if (/\/(TWTAUU|TWTB8U)$/u.test(u.pathname)) {
      const action = u.pathname.split('/').at(-1)
      body = {
        stat: 'OK',
        title: action === 'TWTAUU' ? '減資' : '變更股票面額',
        strDate: u.searchParams.get('startDate'),
        endDate: u.searchParams.get('endDate'),
        params: { action, ...Object.fromEntries(u.searchParams) },
        fields: ['恢復買賣日期', '股票代號'],
        data: [],
      }
    } else {
      throw new Error(`unexpected synthetic fixture request ${rawUrl}`)
    }
    const raw = JSON.stringify(body)
    const digest = sha(raw)
    const rel = `data/raw/${digest}.json`
    fs.writeFileSync(path.join(rawDir, `${digest}.json`), raw)
    fetchedRaw.set(rel, { path: rel, sha256: digest, bytes: Buffer.byteLength(raw) })
    return { json: body, raw_sha256: digest }
  }

  // Synthetic published calls using non-real placeholder codes/names.
  const makeWeek = async ({ srcEp, revEp, evalStart, evalEnd, prevSession, entryPrices, exitPrices }) => {
    const calls = [
      { call_id: `${srcEp.toUpperCase()}-1001`, code: '1001', name: '測試上市', market: 'twse', scored: true },
      { call_id: `${srcEp.toUpperCase()}-1002`, code: '1002', name: '測試上櫃', market: 'tpex', scored: true },
    ]
    const publishedReceipt = writeJson(root, `${srcEp}/published-calls.json`, {
      episode: srcEp.toUpperCase(),
      window: { start: evalStart, end: evalEnd },
      calls,
    })
    const lock = {
      episode: revEp.toUpperCase(),
      evaluation_window: { start: evalStart, end: evalEnd },
      price_window: {
        start_rule: 'previous_trading_session(evaluation_window.start)',
        start_expected: prevSession,
        end: evalEnd,
      },
      scoring_population: {
        source_episode: srcEp.toUpperCase(),
        codes: ['1001', '1002'],
        source_published_snapshot: refOnly(publishedReceipt),
      },
    }
    const lockReceipt = writeJson(root, `${revEp}/definition-lock.json`, lock)
    const scan = await collectLockedScan({
      episodeArg: revEp,
      lock,
      sourceCalls: calls,
      fetcher,
      podcastDir: root,
      mainline: false,
    })
    const scanReceipt = writeJson(root, `${revEp}/reveal-scan-contract.json`, scan)
    const daily = mainlineDailyFromScan({ podcastDir: root, episodeArg: revEp, scan })
    const dailyReceipt = writeJson(root, `${revEp}/reveal-daily.json`, daily)
    return {
      dailyRef: refOnly(dailyReceipt),
      artifacts: [publishedReceipt, lockReceipt, scanReceipt, dailyReceipt],
      results: [
        {
          stock_id: '1001',
          entry_price: entryPrices[0],
          entry_price_source: { date: evalStart, field: 'open' },
          exit_price: exitPrices[0],
          exit_price_source: { date: evalEnd, field: 'close' },
        },
        {
          stock_id: '1002',
          entry_price: entryPrices[1],
          entry_price_source: { date: evalStart, field: 'open' },
          exit_price: exitPrices[1],
          exit_price_source: { date: evalEnd, field: 'close' },
        },
      ],
    }
  }

  const week1 = await makeWeek({
    srcEp: 'ep90', revEp: 'ep92', evalStart: '2026-08-31', evalEnd: '2026-09-04',
    prevSession: '2026-08-28', entryPrices: [102, 51], exitPrices: [112, 56],
  })
  const week2 = await makeWeek({
    srcEp: 'ep92', revEp: 'ep94', evalStart: '2026-09-07', evalEnd: '2026-09-11',
    prevSession: '2026-09-04', entryPrices: [108, 57], exitPrices: [118, 60],
  })

  // Direct data/raw/<sha256>.json entry in source_refs (covers deriveResearchMainlineRawManifest direct-raw branch).
  const directRawBytes = JSON.stringify({ synthetic: true, kind: 'direct-raw-fixture' })
  const directRawSha = sha(directRawBytes)
  const directRawPath = `data/raw/${directRawSha}.json`
  fs.writeFileSync(path.join(rawDir, `${directRawSha}.json`), directRawBytes)
  fetchedRaw.set(directRawPath, { path: directRawPath, sha256: directRawSha, bytes: Buffer.byteLength(directRawBytes) })

  const firstSettlementReceipt = writeJson(root, 'ep90/research-mainline-shadow-settlement.json', {
    status: 'CLOSED_POSITIONS',
    price_evidence_ref: week1.dailyRef,
    source_refs: [{ role: 'MARKET', ...week1.dailyRef }],
    results: week1.results,
  })
  const firstSettlementRef = refOnly(firstSettlementReceipt)
  const secondSettlementReceipt = writeJson(root, 'ep92/research-mainline-shadow-settlement.json', {
    status: 'CLOSED_POSITIONS',
    price_evidence_ref: week2.dailyRef,
    source_refs: [
      { role: 'MARKET', ...week2.dailyRef },
      { role: 'DIRECT_RAW', path: directRawPath, sha256: directRawSha },
    ],
    results: week2.results,
  })
  const secondSettlementRef = refOnly(secondSettlementReceipt)

  writeJson(root, 'data/strategy-evaluation/research-mainline-shadow-index.json', {
    contract_version: 'research-mainline-shadow-index-v1',
    strategy_id: 'research-mainline-shadow-v1',
    entries: [
      { episode: 'ep90', cohort_kind: 'WEEKLY', sequence: 1, selection_date: '2026-08-28', issuance_ref: null, settlement_ref: firstSettlementRef },
      { episode: 'ep92', cohort_kind: 'WEEKLY', sequence: 2, selection_date: '2026-09-04', issuance_ref: null, settlement_ref: secondSettlementRef },
    ],
  })

  // Independently constructed expected manifest (never derived via deriveResearchMainlineRawManifest).
  const manifest = {
    contract_version: 'research-mainline-raw-manifest-v1',
    index_path: 'data/strategy-evaluation/research-mainline-shadow-index.json',
    settlement_refs: [firstSettlementRef, secondSettlementRef],
    artifacts: sortedByPath([...week1.artifacts, ...week2.artifacts, firstSettlementReceipt, secondSettlementReceipt]),
    raw: sortedByPath(fetchedRaw.values()),
  }
  writeJson(root, RAW_MANIFEST_PATH, manifest)
  return { root, outside, manifest, file: path.join(root, RAW_MANIFEST_PATH) }
}

test('tracked raw manifest derives exact closure and replays official prices without cache/network', async t => {
  const { root, manifest } = await fixture(t)
  assert.deepEqual(manifest.settlement_refs.map(r => r.path), EXPECTED_SETTLEMENT_PATHS)
  assert.deepEqual(manifest.artifacts.map(a => a.path), EXPECTED_ARTIFACT_PATHS)
  assert.equal(manifest.raw.length, EXPECTED_RAW_COUNT)
  assert.deepEqual(deriveResearchMainlineRawManifest(root), manifest)
  assert.equal(rawMain(['--replay'], root), 0)
})

test('manifest absent, omitted row, extra row, bytes mismatch and corrupt JSON all fail closed', async t => {
  const { root, manifest, file } = await fixture(t)
  fs.unlinkSync(file)
  assert.throws(() => checkResearchMainlineRawManifest(root))
  for (const changed of [
    { ...manifest, raw: manifest.raw.slice(1) },
    { ...manifest, raw: [...manifest.raw, manifest.raw[0]] },
    { ...manifest, raw: [{ ...manifest.raw[0], bytes: 1 }, ...manifest.raw.slice(1)] },
  ]) {
    fs.writeFileSync(file, JSON.stringify(changed))
    assert.throws(() => checkResearchMainlineRawManifest(root), /閉包不一致/u)
  }
  fs.writeFileSync(file, '{bad json')
  assert.throws(() => checkResearchMainlineRawManifest(root), /不是 JSON/u)
  fs.writeFileSync(file, JSON.stringify(manifest))
  const indexFile = path.join(root, manifest.index_path)
  const index = JSON.parse(fs.readFileSync(indexFile))
  index.entries[0].settlement_ref = null
  fs.writeFileSync(indexFile, JSON.stringify(index))
  assert.throws(() => checkResearchMainlineRawManifest(root), /閉包不一致/u)
})

test('missing/tampered/symlink official raw and changed artifact cannot pass', async t => {
  const { root, outside, manifest } = await fixture(t)
  const rel = manifest.raw[0].path
  const file = path.join(root, rel)
  const bytes = fs.readFileSync(file)
  fs.unlinkSync(file)
  assert.throws(() => checkResearchMainlineRawManifest(root))
  fs.writeFileSync(file, Buffer.concat([bytes, Buffer.from('\n')]))
  assert.throws(() => checkResearchMainlineRawManifest(root), /SHA 漂移/u)
  fs.unlinkSync(file)
  const escapeFile = path.join(outside, 'escape.json')
  fs.writeFileSync(escapeFile, bytes)
  fs.symlinkSync(escapeFile, file)
  assert.throws(() => checkResearchMainlineRawManifest(root), /非 root/u)
  fs.unlinkSync(file)
  fs.writeFileSync(file, bytes)
  const artifact = path.join(root, manifest.settlement_refs[0].path)
  fs.appendFileSync(artifact, '\n')
  assert.throws(() => checkResearchMainlineRawManifest(root), /SHA 漂移/u)
})

test('--all entry enforces manifest before registry/state: absent manifest is a real CLI failure', async t => {
  const { root, file } = await fixture(t)
  fs.unlinkSync(file)
  let error = ''
  const rc = strategyMain(['--all'], { podcastDir: root, stdout: { write() {} }, stderr: { write(text) { error += text } } })
  assert.equal(rc, 1)
  assert.match(error, /research-mainline-raw-manifest\.json/u)
})
