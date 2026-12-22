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
  'ep92/research-mainline-shadow-settlement.json',
  'ep92/reveal-daily.json',
  'ep92/reveal-scan-contract.json',
])
const EXPECTED_RAW_COUNT = 19

const DAILY_PRICES = Object.freeze({
  '20260828': { twse: [98, 100], tpex: [49, 50] },
  '20260831': { twse: [102, 104], tpex: [51, 52] },
  '20260901': { twse: [104, 105], tpex: [52, 53] },
  '20260902': { twse: [104, 105], tpex: [52, 53] },
  '20260903': { twse: [104, 105], tpex: [52, 53] },
  '20260904': { twse: [106, 112], tpex: [54, 56] },
})

async function fixture(t) {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'mainline-raw-')))
  t.after(() => fs.rmSync(base, { recursive: true, force: true }))
  const root = path.join(base, 'podcast')
  const outside = path.join(base, 'outside')
  const rawDir = path.join(root, 'data/raw')
  fs.mkdirSync(rawDir, { recursive: true })
  fs.mkdirSync(outside, { recursive: true })

  // Synthetic published calls using non-real placeholder codes/names.
  const publishedCalls = {
    episode: 'EP90',
    window: { start: '2026-08-31', end: '2026-09-04' },
    calls: [
      { call_id: 'EP90-1001', code: '1001', name: '測試上市', market: 'twse', scored: true },
      { call_id: 'EP90-1002', code: '1002', name: '測試上櫃', market: 'tpex', scored: true },
    ],
  }
  const publishedReceipt = writeJson(root, 'ep90/published-calls.json', publishedCalls)
  const publishedRef = refOnly(publishedReceipt)

  const lock = {
    episode: 'EP92',
    evaluation_window: { start: '2026-08-31', end: '2026-09-04' },
    price_window: {
      start_rule: 'previous_trading_session(evaluation_window.start)',
      start_expected: '2026-08-28',
      end: '2026-09-04',
    },
    scoring_population: {
      source_episode: 'EP90',
      codes: ['1001', '1002'],
      source_published_snapshot: publishedRef,
    },
  }
  const lockReceipt = writeJson(root, 'ep92/definition-lock.json', lock)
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
            data: [['發行量加權股價報酬指數', date === '20260904' ? 1010 : 1000]],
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
      body = { stat: '很抱歉，沒有符合條件的資料!', strDate: '20260828', endDate: '20260904', data: [] }
    } else if (u.pathname.endsWith('/tpex_exright_prepost')) {
      body = [{ ExRrightsExDividendDate: '1150101', SecuritiesCompanyCode: '9999' }]
    } else if (u.pathname.endsWith('/tpex_spendi_history')) {
      body = [{ SecuritiesCompanyCode: '9999', DateOfSuspendedTrading: '1150101', DateOfResumedTrading: '1150102' }]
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

  const scan = await collectLockedScan({
    episodeArg: 'ep92',
    lock,
    sourceCalls: publishedCalls.calls,
    fetcher,
    podcastDir: root,
    mainline: false,
  })
  const scanReceipt = writeJson(root, 'ep92/reveal-scan-contract.json', scan)

  const daily = mainlineDailyFromScan({ podcastDir: root, episodeArg: 'ep92', scan })
  const dailyReceipt = writeJson(root, 'ep92/reveal-daily.json', daily)
  const dailyRef = refOnly(dailyReceipt)

  const closedReceipt = writeJson(root, 'ep90/research-mainline-shadow-settlement.json', {
    status: 'CLOSED_POSITIONS',
    price_evidence_ref: dailyRef,
    source_refs: [{ role: 'MARKET', ...dailyRef }],
    results: [
      {
        stock_id: '1001',
        entry_price: 102,
        entry_price_source: { date: '2026-08-31', field: 'open' },
        exit_price: 112,
        exit_price_source: { date: '2026-09-04', field: 'close' },
      },
      {
        stock_id: '1002',
        entry_price: 51,
        entry_price_source: { date: '2026-08-31', field: 'open' },
        exit_price: 56,
        exit_price_source: { date: '2026-09-04', field: 'close' },
      },
    ],
  })
  const closedRef = refOnly(closedReceipt)
  const cashReceipt = writeJson(root, 'ep92/research-mainline-shadow-settlement.json', {
    status: 'CLOSED_CASH',
    price_evidence_ref: null,
    results: [],
    source_refs: [],
  })
  const cashRef = refOnly(cashReceipt)

  writeJson(root, 'data/strategy-evaluation/research-mainline-shadow-index.json', {
    contract_version: 'research-mainline-shadow-index-v1',
    strategy_id: 'research-mainline-shadow-v1',
    entries: [
      { episode: 'ep90', cohort_kind: 'WEEKLY', sequence: 1, selection_date: '2026-08-28', issuance_ref: null, settlement_ref: closedRef },
      { episode: 'ep92', cohort_kind: 'WEEKLY', sequence: 2, selection_date: '2026-09-04', issuance_ref: null, settlement_ref: cashRef },
    ],
  })

  // Independently constructed expected manifest (never derived via deriveResearchMainlineRawManifest).
  const manifest = {
    contract_version: 'research-mainline-raw-manifest-v1',
    index_path: 'data/strategy-evaluation/research-mainline-shadow-index.json',
    settlement_refs: [closedRef, cashRef],
    artifacts: sortedByPath([publishedReceipt, closedReceipt, lockReceipt, cashReceipt, dailyReceipt, scanReceipt]),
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
