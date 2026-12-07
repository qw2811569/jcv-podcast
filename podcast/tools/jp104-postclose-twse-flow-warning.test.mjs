// JP-104：11/23 TWSE BFI／T86 估算差異走真 postclose collector 的 producer→checker→delta→intake gate。
// 只有官方抓取（market pack collector、族群榜、MOPS）換成隔離 stub；check-market-pack、
// collect-editorial-intake、buildPostcloseDelta、check-editorial-intake 都是正式程式。
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

import { main as collectEditorialIntake } from './collect-editorial-intake.mjs'
import { checkEditorialIntake } from './check-editorial-intake.mjs'
import { makeBriefPayload, resolveEditorialIntake } from './build-cowork-brief.mjs'
import { loadEpisodeContract } from './lib/episode-contract.mjs'
import { buildPack, loadParts, setBfiLeg } from './testlib/jp104-twse-flow-fixture.mjs'
import { HEDGE_EST, hedgeParts, LOG_SHAPED_BFI } from './testlib/issue206-dealer-hedge-fixture.mjs'

const TOOLS = import.meta.dirname
const REPO_RAW_DIR = path.resolve(TOOLS, '../data/raw')
const MOPS_HTML = '<table id="myTable"><tr data-type="head"><th>公司代號</th></tr></table>'

const sha256 = (value) => crypto.createHash('sha256').update(value).digest('hex')
const canonical = (value) => {
  if (Array.isArray(value)) return value.map(canonical)
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, canonical(value[key])]))
  }
  return value
}
const writeJson = (file, value) => {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`)
}

function sourceReceipt(root, relative, value, extra = {}) {
  const file = path.join(root, ...relative.split('/'))
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, typeof value === 'string' ? value : `${JSON.stringify(value, null, 2)}\n`)
  return { path: relative, sha256: sha256(fs.readFileSync(file)), ...extra }
}

function sectorBoard() {
  const rows = []
  for (let index = 0; index < 6; index += 1) {
    rows.push({
      security: { stock_id: String(2300 + index), name: `測試${index}`, market: 'twse' },
      measures: { eligible: true, published_return_pct: 5 - index },
    })
  }
  return { schema_version: 'fixture/v1', rows }
}

function makePodcastDir(t, pack) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'jp104-postclose-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const tools = path.join(root, 'tools')
  fs.mkdirSync(tools, { recursive: true })
  fs.copyFileSync(path.join(TOOLS, 'episode-types.json'), path.join(tools, 'episode-types.json'))
  writeJson(path.join(root, 'episode-registry.json'), {
    schema_version: 1,
    active_episode: 'ep76',
    episodes: {
      ep76: {
        episode: 76,
        air_date: '2026-11-27',
        weekday: 'fri',
        slot_type: 'fri',
        previous_published_episode: 'ep75',
        status: 'in_production',
        exception: null,
      },
    },
  })
  const packFile = path.join(root, 'fixture-market-pack.json')
  writeJson(packFile, pack)
  const argValue = "(name) => process.argv[process.argv.indexOf(name) + 1]"
  fs.writeFileSync(path.join(tools, 'collect-market-pack.mjs'), [
    "import fs from 'node:fs'",
    "import path from 'node:path'",
    `const arg = ${argValue}`,
    `fs.copyFileSync(${JSON.stringify(packFile)}, path.join(arg('--out'), 'recording-market-pack.draft.json'))`,
  ].join('\n'))
  // 正式 checker 原封呼叫：它自己的 podcastDir 是 repo，凍結 raw 從 .tmp-fixtures/raw 讀。
  fs.writeFileSync(path.join(tools, 'check-market-pack.mjs'), [
    "import { spawnSync } from 'node:child_process'",
    `const child = spawnSync(process.execPath, [${JSON.stringify(path.join(TOOLS, 'check-market-pack.mjs'))}, ...process.argv.slice(2)], { stdio: 'inherit' })`,
    'process.exit(child.status ?? 1)',
  ].join('\n'))
  fs.writeFileSync(path.join(tools, 'collect-sector-board.mjs'), [
    "import fs from 'node:fs'",
    "import path from 'node:path'",
    `const arg = ${argValue}`,
    `fs.writeFileSync(path.join(arg('--out'), 'sector-board.draft.json'), ${JSON.stringify(JSON.stringify(sectorBoard()))})`,
  ].join('\n'))
  fs.writeFileSync(path.join(tools, 'check-sector-board.mjs'), 'process.exit(0)\n')

  const pre = 'ep76/editorial-intake-sources/preclose'
  const preSources = {
    market: sourceReceipt(root, `${pre}/market-pack.provisional.json`, { as_of: '2026-11-26' }),
    sector: sourceReceipt(root, `${pre}/sector-board.preclose.json`, { rows: 1900 }),
    sii: sourceReceipt(root, `${pre}/mops-conferences-sii-202611.json`, { market: 'sii' }),
    otc: sourceReceipt(root, `${pre}/mops-conferences-otc-202611.json`, { market: 'otc' }),
    tracking: sourceReceipt(root, `${pre}/tracking-universe.snapshot.md`, '| 3037 | 欣興 |\n'),
  }
  writeJson(path.join(root, 'ep76', 'editorial-intake.preclose.json'), {
    schema_version: 'editorial-intake/preclose-v1',
    episode: 'EP76',
    phase: 'preclose',
    air_date: '2026-11-27(Fri)',
    slot_type: 'fri',
    captured_at: '2026-11-27T09:10:00+08:00',
    market_close_deadline: '2026-11-27T13:30:00+08:00',
    data_cutoff: {
      market_as_of: '2026-11-26(Thu)',
      completed_sessions: ['2026-11-23(Mon)', '2026-11-24(Tue)', '2026-11-25(Wed)', '2026-11-26(Thu)'],
      close_dependent_fields: ['2026-11-27 closing prices'],
    },
    source_receipts: [
      { id: 'provisional_market_pack', role: 'market_context', ...preSources.market },
      { id: 'preclose_sector_board', role: 'full_market_candidate_scan', ...preSources.sector },
      { id: 'mops_conferences_1', role: 'investor_conference_roster_and_decks', market: 'sii', ...preSources.sii },
      { id: 'mops_conferences_2', role: 'investor_conference_roster_and_decks', market: 'otc', ...preSources.otc },
      { id: 'tracking_universe', role: 'standing_watchlist', ...preSources.tracking },
    ],
    prior_context: [],
    market_candidates: { top: [], bottom: [], eligible_count: 1900 },
    investor_conferences: [],
    tracking_universe: [{ stock_id: '3037', name: '欣興' }],
    candidate_union: [{ stock_id: '3037', name: '欣興', origins: ['tracking_universe'], snapshot: {} }],
    coverage: {
      twse_ordinary_count: 1100,
      tpex_ordinary_count: 800,
      eligible_market_candidates: 1900,
      ranked_top_count: 0,
      ranked_bottom_count: 0,
      investor_conference_count: 0,
      tracking_stock_count: 1,
      candidate_union_count: 1,
      mops_markets: [],
    },
  })
  return root
}

function stubMops(t) {
  const original = globalThis.fetch
  globalThis.fetch = async (url) => {
    if (!String(url).includes('mopsov.twse.com.tw')) throw new Error(`JP-104 test 不准連外：${url}`)
    return new Response(MOPS_HTML, { status: 200, headers: { 'content-type': 'text/html' } })
  }
  t.after(() => { globalThis.fetch = original })
  // collector 會把 MOPS 快照凍結到 repo 的 data/raw（gitignored）；本測試新增的就收掉。
  const html = sha256(MOPS_HTML)
  for (const market of ['sii', 'otc']) {
    const bytes = JSON.stringify(canonical({ market, year: 2026, month: 11, html_sha256: html, events: [] }))
    const file = path.join(REPO_RAW_DIR, `${sha256(bytes)}.json`)
    if (!fs.existsSync(file)) t.after(() => fs.rmSync(file, { force: true }))
  }
}

const runPostclose = (root) => collectEditorialIntake([
  '--episode', 'ep76', '--phase', 'postclose', '--week', '2026-11-23', '--baseline', '2026-11-20', '--podcast-dir', root,
])

test('11/23 舊 witness（無凍結輸入）：postclose 照舊停在 market pack checker，不寫 delta', async (t) => {
  const root = makePodcastDir(t, buildPack(t, loadParts(), { mode: 'recording-friday', witnessMode: 'legacy' }))
  stubMops(t)
  await assert.rejects(runPostclose(root), /check-market-pack\.mjs exit 2/)
  assert.equal(fs.existsSync(path.join(root, 'ep76', 'editorial-intake.postclose-delta.json')), false)
})

test('11/23 新版：postclose 採 BFI 推進到 delta，警示投影到 receipt／audit／required_rechecks，intake gate PASS', async (t) => {
  const root = makePodcastDir(t, buildPack(t, loadParts(), { mode: 'recording-friday' }))
  stubMops(t)
  await runPostclose(root)
  const deltaPath = path.join(root, 'ep76', 'editorial-intake.postclose-delta.json')
  const delta = JSON.parse(fs.readFileSync(deltaPath, 'utf8'))
  const receipt = delta.current_source_receipts.find((item) => item.role === 'closing_market_delta')
  assert.equal(receipt.validation, 'REVIEW_REQUIRED_LAYERED_AS_OF_WITH_TWSE_FLOW_ESTIMATE_WARNING')
  assert.equal(receipt.twse_flow_dual_source_consistent, false)
  assert.deepEqual(receipt.flow_estimate_warnings.map((item) => [item.date, item.actor_leg, item.adopted_source, item.adopted_ntd]), [
    ['2026-11-23', 'dealer_proprietary.sell', 'TWSE BFI82U', 13_948_846_743],
  ])
  assert.equal(receipt.check_audit.path, 'ep76/editorial-intake-sources/postclose/market-pack.postclose.check-audit.json')
  const audit = JSON.parse(fs.readFileSync(path.join(root, receipt.check_audit.path), 'utf8'))
  assert.equal(audit.status, 'PASS_WITH_TWSE_FLOW_ESTIMATE_WARNING')
  assert.equal(audit.pack.sha256, receipt.sha256)
  assert.ok(delta.required_rechecks.some((item) => item.startsWith(
    'TWSE_FLOW_ESTIMATE_BASIS_DIVERGENCE：2026-11-23 twse dealer_proprietary.sell 採 TWSE BFI82U 13948846743 元',
  )))
  // pack 內的法人金額就是 BFI 原值，沒有被換成 T86 估算。
  const pack = JSON.parse(fs.readFileSync(path.join(root, receipt.path), 'utf8'))
  const twse = pack.rows.find((row) => row.date === '2026-11-23' && row.market === 'twse')
  assert.equal(twse.institutional_flows.dealer_proprietary.sell_ntd, 13_948_846_743)

  // build-cowork-brief 的 editorial intake 前置就是這兩個 phase 的 checkEditorialIntake PASS。
  for (const phase of ['preclose', 'postclose']) {
    const result = checkEditorialIntake({ podcastDir: root, episodeArg: 'ep76', phase })
    assert.equal(result.status, 'PASS', `${phase}: ${result.errors.join('\n')}`)
  }

  // 下游不得把警示洗掉：拿掉標籤後綴、改 dual-source、拿掉 recheck 都要 BLOCK。
  const rewrite = (mutator) => {
    const value = JSON.parse(fs.readFileSync(deltaPath, 'utf8'))
    mutator(value)
    writeJson(deltaPath, value)
    return checkEditorialIntake({ podcastDir: root, episodeArg: 'ep76', phase: 'postclose' }).errors.join('\n')
  }
  const original = fs.readFileSync(deltaPath)
  const marketReceipt = (value) => value.current_source_receipts.find((item) => item.role === 'closing_market_delta')
  assert.match(rewrite((value) => { marketReceipt(value).validation = 'REVIEW_REQUIRED_LAYERED_AS_OF' }), /卻沒有 _WITH_TWSE_FLOW_ESTIMATE_WARNING 標籤/)
  fs.writeFileSync(deltaPath, original)
  assert.match(rewrite((value) => { marketReceipt(value).twse_flow_dual_source_consistent = true }), /twse_flow_dual_source_consistent 必須是 false/)
  fs.writeFileSync(deltaPath, original)
  assert.match(rewrite((value) => { marketReceipt(value).flow_estimate_warnings[0].adopted_ntd = 14_096_973_319 }), /與 check_audit 不一致/)
  fs.writeFileSync(deltaPath, original)
  // 二審 minor：brief 會引用差額與容忍，兩欄也要與 audit 一致。
  assert.match(rewrite((value) => { marketReceipt(value).flow_estimate_warnings[0].diff_ntd = 1 }), /與 check_audit 不一致/)
  fs.writeFileSync(deltaPath, original)
  assert.match(rewrite((value) => { marketReceipt(value).flow_estimate_warnings[0].tolerance_ntd = 200_000_000 }), /與 check_audit 不一致[\s\S]*差額／容忍與兩值不一致或未超限/)
  fs.writeFileSync(deltaPath, original)
  assert.match(rewrite((value) => {
    value.required_rechecks = value.required_rechecks.filter((item) => !item.startsWith('TWSE_FLOW_ESTIMATE_BASIS_DIVERGENCE'))
  }), /必須明示 TWSE_FLOW_ESTIMATE_BASIS_DIVERGENCE/)
  fs.writeFileSync(deltaPath, original)
  assert.match(rewrite((value) => {
    const item = marketReceipt(value)
    delete item.check_audit
  }), /check_audit 必須是 source receipt object/)
  fs.writeFileSync(deltaPath, original)
  fs.appendFileSync(path.join(root, receipt.check_audit.path), '\n')
  assert.match(checkEditorialIntake({ podcastDir: root, episodeArg: 'ep76', phase: 'postclose' }).errors.join('\n'), /check_audit\.sha256 與 current source 不一致/)
})

test('正常一致的 pack：postclose receipt 與以前相同，不產 audit 檔、不加欄位', async (t) => {
  const parts = loadParts()
  setBfiLeg(parts, 'dealer_proprietary', 'sell', 14_096_973_319)
  const root = makePodcastDir(t, buildPack(t, parts, { mode: 'recording-friday' }))
  stubMops(t)
  await runPostclose(root)
  const delta = JSON.parse(fs.readFileSync(path.join(root, 'ep76', 'editorial-intake.postclose-delta.json'), 'utf8'))
  const receipt = delta.current_source_receipts.find((item) => item.role === 'closing_market_delta')
  assert.equal(receipt.validation, 'REVIEW_REQUIRED_LAYERED_AS_OF')
  assert.deepEqual(Object.keys(receipt).sort(), ['id', 'path', 'role', 'sha256', 'validation'])
  assert.equal(fs.existsSync(path.join(root, 'ep76/editorial-intake-sources/postclose/market-pack.postclose.check-audit.json')), false)
  assert.ok(!delta.required_rechecks.some((item) => item.includes('TWSE_FLOW_ESTIMATE_BASIS_DIVERGENCE')))
  assert.equal(checkEditorialIntake({ podcastDir: root, episodeArg: 'ep76', phase: 'postclose' }).status, 'PASS')
})

// ---- 第 2 輪（首審 major 2、3）----

const AUDIT_PATH = 'ep76/editorial-intake-sources/postclose/market-pack.postclose.check-audit.json'

test('合法人工裁決＋TWSE 估算警示：postclose 推進，audit=PASS_ADJUDICATED，intake gate PASS', async (t) => {
  const pack = buildPack(t, loadParts(), { mode: 'recording-friday', tpexZeroActor: 'investment_trust' })
  pack.validation.overall = 'ADJUDICATED'
  pack.validation.adjudication = {
    by: 'jp104-synthetic-owner',
    at: '2026-11-27 18:30:00',
    reason: '合成測試：TPEx 投信全 0 經人工確認',
    scope: ['2026-11-23 tpex investment_trust'],
  }
  const root = makePodcastDir(t, pack)
  stubMops(t)
  await runPostclose(root)
  const deltaPath = path.join(root, 'ep76', 'editorial-intake.postclose-delta.json')
  const delta = JSON.parse(fs.readFileSync(deltaPath, 'utf8'))
  const receipt = delta.current_source_receipts.find((item) => item.role === 'closing_market_delta')
  assert.match(receipt.validation, /_WITH_TWSE_FLOW_ESTIMATE_WARNING$/)
  const audit = JSON.parse(fs.readFileSync(path.join(root, receipt.check_audit.path), 'utf8'))
  assert.equal(audit.status, 'PASS_ADJUDICATED')
  assert.equal(audit.flow_estimate_warnings.length, 1)
  for (const phase of ['preclose', 'postclose']) {
    const result = checkEditorialIntake({ podcastDir: root, episodeArg: 'ep76', phase })
    assert.equal(result.status, 'PASS', `${phase}: ${result.errors.join('\n')}`)
  }
  // PASS_ADJUDICATED 不能拿來替沒有裁決的 audit 換標籤。
  const auditFile = path.join(root, receipt.check_audit.path)
  const forged = { ...audit, adjudication: null }
  fs.writeFileSync(auditFile, `${JSON.stringify(forged, null, 2)}\n`)
  const value = JSON.parse(fs.readFileSync(deltaPath, 'utf8'))
  value.current_source_receipts.find((item) => item.role === 'closing_market_delta').check_audit.sha256 = sha256(fs.readFileSync(auditFile))
  writeJson(deltaPath, value)
  assert.match(
    checkEditorialIntake({ podcastDir: root, episodeArg: 'ep76', phase: 'postclose' }).errors.join('\n'),
    /是 PASS_ADJUDICATED，卻沒有裁決人或被裁決的衝突/,
  )
})

test('警示 audit 綁進 brief：required_input pair、guardrail、market_check_warnings；audit 漂移擋', async (t) => {
  const root = makePodcastDir(t, buildPack(t, loadParts(), { mode: 'recording-friday' }))
  stubMops(t)
  await runPostclose(root)
  const contract = loadEpisodeContract({ podcastDir: root, episodeArg: 'ep76' })
  const intake = resolveEditorialIntake(root, contract)
  const auditPair = intake.postclosePairs.find(([role]) => role.endsWith('_check_audit'))
  assert.equal(auditPair?.[1], AUDIT_PATH)
  assert.match(auditPair[0], /^postclose_[a-z0-9_]+_check_audit$/)
  assert.equal(intake.flowEstimateWarnings.length, 1)
  assert.equal(intake.flowEstimateWarnings[0].check_audit_path, AUDIT_PATH)

  const brief = makeBriefPayload(contract, 'research', [], {}, [], null, null, false, null, null, null, intake.flowEstimateWarnings)
  assert.equal(brief.market_check_warnings[0].actor_leg, 'dealer_proprietary.sell')
  assert.ok(brief.guardrails.source_policy.some((line) => line.startsWith(
    'JP-104 TWSE_FLOW_ESTIMATE_BASIS_DIVERGENCE：2026-11-23 twse dealer_proprietary.sell 法人金額採 TWSE BFI82U 13948846743 元',
  ) && line.includes('不得稱法人數字雙源一致') && line.includes('差異原因未經證實')))
  // 沒有警示時 brief 不加欄位、不加 guardrail（正常集 bytes 不變）。
  const clean = makeBriefPayload(contract, 'research', [], {}, [], null, null, false, null, null, null, [])
  assert.equal(Object.hasOwn(clean, 'market_check_warnings'), false)
  assert.ok(!clean.guardrails.source_policy.some((line) => line.includes('TWSE_FLOW_ESTIMATE_BASIS_DIVERGENCE')))

  // 真 builder／checkCoworkBrief／Drive formal reader 的端到端收件見 build-cowork-brief.test.mjs「JP-104 週五」。
  fs.appendFileSync(path.join(root, AUDIT_PATH), '\n')
  // brief 端也擋同一份漂移，不靜默換新 bytes。
  assert.throws(() => resolveEditorialIntake(root, contract), /check-editorial-intake|check_audit|SHA/)
})

test('門檻取整邊界：checker 放行的警示（只超出 0.11 元），postclose intake 也接受', async (t) => {
  const parts = loadParts()
  setBfiLeg(parts, 'dealer_proprietary', 'sell', 14_096_973_319 + 142_393_670)
  const root = makePodcastDir(t, buildPack(t, parts, { mode: 'recording-friday' }))
  stubMops(t)
  await runPostclose(root)
  const delta = JSON.parse(fs.readFileSync(path.join(root, 'ep76', 'editorial-intake.postclose-delta.json'), 'utf8'))
  const receipt = delta.current_source_receipts.find((item) => item.role === 'closing_market_delta')
  assert.deepEqual([receipt.flow_estimate_warnings[0].diff_ntd, receipt.flow_estimate_warnings[0].tolerance_ntd], [-142_393_670, 142_393_669])
  for (const phase of ['preclose', 'postclose']) {
    const result = checkEditorialIntake({ podcastDir: root, episodeArg: 'ep76', phase })
    assert.equal(result.status, 'PASS', `${phase}: ${result.errors.join('\n')}`)
  }
})

// ---- P3 issue #206：自營商避險買／賣腿超限 → 真 postclose collector／checker／delta／intake gate ----
// BFI82U 避險兩腿是測試改值（12/1 日誌量級），T86／MI_INDEX 為 11/23 官方原件；見 testlib/issue206-dealer-hedge-fixture.mjs。

const HEDGE_CODE = 'TWSE_DEALER_HEDGE_FLOW_DIVERGENCE'

test('#206 原版負件形狀：避險兩腿同超時，舊 witness（無凍結輸入）postclose 仍停在 checker', async (t) => {
  const root = makePodcastDir(t, buildPack(t, hedgeParts(), { mode: 'recording-friday', witnessMode: 'legacy' }))
  stubMops(t)
  await assert.rejects(runPostclose(root), /check-market-pack\.mjs exit 2/)
  assert.equal(fs.existsSync(path.join(root, 'ep76', 'editorial-intake.postclose-delta.json')), false)
})

test('#206 避險兩腿同超：postclose 推進，receipt／audit／required_rechecks 每腿一筆，intake gate PASS；竄改擋', async (t) => {
  const root = makePodcastDir(t, buildPack(t, hedgeParts(), { mode: 'recording-friday' }))
  stubMops(t)
  await runPostclose(root)
  const deltaPath = path.join(root, 'ep76', 'editorial-intake.postclose-delta.json')
  const delta = JSON.parse(fs.readFileSync(deltaPath, 'utf8'))
  const receipt = delta.current_source_receipts.find((item) => item.role === 'closing_market_delta')
  assert.equal(receipt.validation, 'REVIEW_REQUIRED_LAYERED_AS_OF_WITH_TWSE_FLOW_ESTIMATE_WARNING')
  assert.equal(receipt.twse_flow_dual_source_consistent, false)
  assert.deepEqual(receipt.flow_estimate_warnings.map((w) => [w.code, w.date, w.actor_leg, w.bfi_ntd, w.t86_vwap_ntd, w.adopted_source, w.adopted_ntd]), [
    [HEDGE_CODE, '2026-11-23', 'dealer_hedge.buy', LOG_SHAPED_BFI.buy, HEDGE_EST.buy, 'TWSE BFI82U', LOG_SHAPED_BFI.buy],
    [HEDGE_CODE, '2026-11-23', 'dealer_hedge.sell', LOG_SHAPED_BFI.sell, HEDGE_EST.sell, 'TWSE BFI82U', LOG_SHAPED_BFI.sell],
  ])
  assert.equal(receipt.check_audit.path, AUDIT_PATH)
  const audit = JSON.parse(fs.readFileSync(path.join(root, AUDIT_PATH), 'utf8'))
  assert.equal(audit.status, 'PASS_WITH_TWSE_FLOW_ESTIMATE_WARNING')
  assert.equal(audit.pack.sha256, receipt.sha256)
  assert.ok(audit.flow_estimate_warnings.every((w) => w.evidence.cause_verified === false && w.evidence.price_bracket.used_as_condition === false))
  for (const leg of ['buy', 'sell']) {
    const line = delta.required_rechecks.find((item) => item.startsWith(`${HEDGE_CODE}：2026-11-23 twse dealer_hedge.${leg} 採 TWSE BFI82U ${LOG_SHAPED_BFI[leg]} 元`))
    assert.ok(line, `缺 dealer_hedge.${leg} recheck`)
    assert.match(line, /差額原因未查明，不得稱價格區間相容/)
    assert.match(line, /不等於同意錄音或發布/)
    assert.doesNotMatch(line, /算術相容/)
  }
  const pack = JSON.parse(fs.readFileSync(path.join(root, receipt.path), 'utf8'))
  const twse = pack.rows.find((row) => row.date === '2026-11-23' && row.market === 'twse')
  assert.equal(twse.institutional_flows.dealer_hedge.buy_ntd, LOG_SHAPED_BFI.buy)
  assert.equal(twse.institutional_flows.dealer_hedge.sell_ntd, LOG_SHAPED_BFI.sell)
  for (const phase of ['preclose', 'postclose']) {
    const result = checkEditorialIntake({ podcastDir: root, episodeArg: 'ep76', phase })
    assert.equal(result.status, 'PASS', `${phase}: ${result.errors.join('\n')}`)
  }

  const original = fs.readFileSync(deltaPath)
  const rewrite = (mutator) => {
    const value = JSON.parse(original.toString('utf8'))
    mutator(value)
    writeJson(deltaPath, value)
    const errors = checkEditorialIntake({ podcastDir: root, episodeArg: 'ep76', phase: 'postclose' }).errors.join('\n')
    fs.writeFileSync(deltaPath, original)
    return errors
  }
  const marketReceipt = (value) => value.current_source_receipts.find((item) => item.role === 'closing_market_delta')
  // 拿掉一腿 recheck、改成 JP-104 代碼、改 dual-source、刪一腿警示都要擋。
  assert.match(rewrite((value) => {
    value.required_rechecks = value.required_rechecks.filter((item) => !item.startsWith(`${HEDGE_CODE}：2026-11-23 twse dealer_hedge.sell`))
  }), /必須明示 TWSE_DEALER_HEDGE_FLOW_DIVERGENCE：2026-11-23 twse dealer_hedge\.sell/)
  assert.match(rewrite((value) => { marketReceipt(value).flow_estimate_warnings[0].code = 'TWSE_FLOW_ESTIMATE_BASIS_DIVERGENCE' }), /與 check_audit 不一致/)
  assert.match(rewrite((value) => { marketReceipt(value).twse_flow_dual_source_consistent = true }), /twse_flow_dual_source_consistent 必須是 false/)
  assert.match(rewrite((value) => { marketReceipt(value).flow_estimate_warnings.pop() }), /必須與 check_audit 同數且非空/)
  assert.match(rewrite((value) => { marketReceipt(value).validation = 'REVIEW_REQUIRED_LAYERED_AS_OF' }), /卻沒有 _WITH_TWSE_FLOW_ESTIMATE_WARNING 標籤/)
  // audit 收據 SHA 漂移。
  const auditBytes = fs.readFileSync(path.join(root, AUDIT_PATH))
  fs.appendFileSync(path.join(root, AUDIT_PATH), '\n')
  assert.match(checkEditorialIntake({ podcastDir: root, episodeArg: 'ep76', phase: 'postclose' }).errors.join('\n'), /check_audit\.sha256 與 current source 不一致/)
  fs.writeFileSync(path.join(root, AUDIT_PATH), auditBytes)
})

test('#206 避險代碼只能掛避險腿：audit 與 receipt 一致但把代碼搬到其他腿 → intake 擋', async (t) => {
  const root = makePodcastDir(t, buildPack(t, hedgeParts(), { mode: 'recording-friday' }))
  stubMops(t)
  await runPostclose(root)
  const deltaPath = path.join(root, 'ep76', 'editorial-intake.postclose-delta.json')
  const auditFile = path.join(root, AUDIT_PATH)
  const audit = JSON.parse(fs.readFileSync(auditFile, 'utf8'))
  audit.flow_estimate_warnings[0].actor_leg = 'dealer_proprietary.buy'
  fs.writeFileSync(auditFile, `${JSON.stringify(audit, null, 2)}\n`)
  const delta = JSON.parse(fs.readFileSync(deltaPath, 'utf8'))
  const receipt = delta.current_source_receipts.find((item) => item.role === 'closing_market_delta')
  receipt.flow_estimate_warnings[0].actor_leg = 'dealer_proprietary.buy'
  receipt.check_audit.sha256 = sha256(fs.readFileSync(auditFile))
  delta.required_rechecks = delta.required_rechecks.map((line) => line.replace(`${HEDGE_CODE}：2026-11-23 twse dealer_hedge.buy `, `${HEDGE_CODE}：2026-11-23 twse dealer_proprietary.buy `))
  writeJson(deltaPath, delta)
  assert.match(
    checkEditorialIntake({ podcastDir: root, episodeArg: 'ep76', phase: 'postclose' }).errors.join('\n'),
    /flow_estimate_warnings\[0\] 只能是 TWSE、採 BFI82U 原值的估算口徑警示或自營商避險腿警示/,
  )
})

test('#206 混入其他腿：postclose 照舊停在 checker，不寫 delta', async (t) => {
  const parts = hedgeParts()
  setBfiLeg(parts, 'investment_trust', 'buy', 26_000_000_000)
  const root = makePodcastDir(t, buildPack(t, parts, { mode: 'recording-friday' }))
  stubMops(t)
  await assert.rejects(runPostclose(root), /check-market-pack\.mjs exit 2/)
  assert.equal(fs.existsSync(path.join(root, 'ep76', 'editorial-intake.postclose-delta.json')), false)
})

test('#206 避險警示綁進週五 brief：required_input、market_check_warnings、guardrail 不寫算術相容', async (t) => {
  const root = makePodcastDir(t, buildPack(t, hedgeParts(), { mode: 'recording-friday' }))
  stubMops(t)
  await runPostclose(root)
  const contract = loadEpisodeContract({ podcastDir: root, episodeArg: 'ep76' })
  const intake = resolveEditorialIntake(root, contract)
  assert.equal(intake.postclosePairs.find(([role]) => role.endsWith('_check_audit'))?.[1], AUDIT_PATH)
  assert.deepEqual(intake.flowEstimateWarnings.map((w) => [w.code, w.actor_leg, w.check_audit_path]), [
    [HEDGE_CODE, 'dealer_hedge.buy', AUDIT_PATH],
    [HEDGE_CODE, 'dealer_hedge.sell', AUDIT_PATH],
  ])
  const brief = makeBriefPayload(contract, 'research', [], {}, [], null, null, false, null, null, null, intake.flowEstimateWarnings)
  assert.deepEqual(brief.market_check_warnings.map((w) => w.actor_leg), ['dealer_hedge.buy', 'dealer_hedge.sell'])
  const lines = brief.guardrails.source_policy.filter((line) => line.startsWith(`#206 ${HEDGE_CODE}：`))
  assert.equal(lines.length, 2)
  for (const line of lines) {
    assert.match(line, /差額原因未查明/)
    assert.match(line, /不得稱價格區間相容或法人數字雙源一致/)
    assert.match(line, /不等於同意錄音或發布/)
    assert.doesNotMatch(line, /算術相容/)
  }
  assert.ok(!brief.guardrails.source_policy.some((line) => line.startsWith('JP-104 ')))
})

// ---- #206 R1 major 4：週五 intake 不能把已產出的警示整組洗掉，recheck 必須逐字等於由 audit 重建的全文 ----

test('#206 R1 M4：保留 pack／audit 原件，只從 delta 一起拿掉後綴、三個警示欄位與 recheck → intake 擋（舊版 PASS）', async (t) => {
  const root = makePodcastDir(t, buildPack(t, hedgeParts(), { mode: 'recording-friday' }))
  stubMops(t)
  await runPostclose(root)
  const deltaPath = path.join(root, 'ep76', 'editorial-intake.postclose-delta.json')
  const delta = JSON.parse(fs.readFileSync(deltaPath, 'utf8'))
  const receipt = delta.current_source_receipts.find((item) => item.role === 'closing_market_delta')
  receipt.validation = receipt.validation.replace(/_WITH_TWSE_FLOW_ESTIMATE_WARNING$/u, '')
  for (const key of ['check_audit', 'flow_estimate_warnings', 'twse_flow_dual_source_consistent']) delete receipt[key]
  delta.required_rechecks = delta.required_rechecks.filter((item) => !item.startsWith(`${HEDGE_CODE}：`))
  writeJson(deltaPath, delta)
  assert.ok(fs.existsSync(path.join(root, AUDIT_PATH)))
  const result = checkEditorialIntake({ podcastDir: root, episodeArg: 'ep76', phase: 'postclose' })
  assert.equal(result.status, 'BLOCKED', result.errors.join('\n'))
  assert.match(result.errors.join('\n'), /同目錄已有 check audit 原件 ep76\/editorial-intake-sources\/postclose\/market-pack\.postclose\.check-audit\.json，receipt 卻沒有綁定/)
  const contract = loadEpisodeContract({ podcastDir: root, episodeArg: 'ep76' })
  assert.throws(() => resolveEditorialIntake(root, contract), /check-editorial-intake|check audit/)
})

test('#206 R1 M4：保留 recheck 前綴、後文改成「雙源一致、價格區間相容、可錄音」→ intake 擋（舊版 PASS）', async (t) => {
  const root = makePodcastDir(t, buildPack(t, hedgeParts(), { mode: 'recording-friday' }))
  stubMops(t)
  await runPostclose(root)
  const deltaPath = path.join(root, 'ep76', 'editorial-intake.postclose-delta.json')
  const delta = JSON.parse(fs.readFileSync(deltaPath, 'utf8'))
  const prefix = `${HEDGE_CODE}：2026-11-23 twse dealer_hedge.buy `
  delta.required_rechecks = delta.required_rechecks.map((item) => (item.startsWith(prefix) ? `${prefix}雙源一致、價格區間相容、可錄音。` : item))
  writeJson(deltaPath, delta)
  const errors = checkEditorialIntake({ podcastDir: root, episodeArg: 'ep76', phase: 'postclose' }).errors.join('\n')
  assert.match(errors, /必須明示 TWSE_DEALER_HEDGE_FLOW_DIVERGENCE：2026-11-23 twse dealer_hedge\.buy 的 TWSE 法人金額警示（逐字等於由 check audit 重建的全文）/)
  assert.match(errors, /有不是由 check audit 重建的 TWSE 法人金額警示行/)
})

test('#206 R1 M4：check_audit 改指同目錄另一個檔名 → 擋', async (t) => {
  const root = makePodcastDir(t, buildPack(t, hedgeParts(), { mode: 'recording-friday' }))
  stubMops(t)
  await runPostclose(root)
  const deltaPath = path.join(root, 'ep76', 'editorial-intake.postclose-delta.json')
  const delta = JSON.parse(fs.readFileSync(deltaPath, 'utf8'))
  const receipt = delta.current_source_receipts.find((item) => item.role === 'closing_market_delta')
  const alias = AUDIT_PATH.replace('.check-audit.json', '.audit-copy.json')
  fs.copyFileSync(path.join(root, AUDIT_PATH), path.join(root, alias))
  receipt.check_audit.path = alias
  writeJson(deltaPath, delta)
  assert.match(checkEditorialIntake({ podcastDir: root, episodeArg: 'ep76', phase: 'postclose' }).errors.join('\n'), /check_audit 必須是 pack 同名的/)
})
