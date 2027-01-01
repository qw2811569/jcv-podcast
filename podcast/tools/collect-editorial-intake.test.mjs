import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

import {
  commitPreparedSnapshot,
  main as collectEditorialIntake,
  marketPackCheckReceiptFields,
  marketPackReceiptValidation,
  prepareSnapshotCommit,
  publishPreparedCommit,
  recoverPreparedCommit,
} from './collect-editorial-intake.mjs'
import { checkEditorialIntake } from './check-editorial-intake.mjs'
import { makeBriefPayload, resolveEditorialIntake } from './build-cowork-brief.mjs'
import { loadEpisodeContract } from './lib/episode-contract.mjs'
import { canonicalJson, lateStartRecordingSessionCandidates, parseMopsConferenceHtml, resolveLateStartMarketBaseline, sha256Bytes } from './lib/editorial-intake.mjs'

function conferenceIntake(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mops-month-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const podcastDir = path.join(root, 'podcast')
  const tools = path.join(podcastDir, 'tools')
  fs.mkdirSync(tools, { recursive: true })
  fs.copyFileSync(path.join(import.meta.dirname, 'episode-types.json'), path.join(tools, 'episode-types.json'))
  fs.writeFileSync(path.join(podcastDir, 'episode-registry.json'), JSON.stringify({
    schema_version: 1, active_episode: 'ep86',
    episodes: { ep86: {
      episode: 86, air_date: '2027-01-01', weekday: 'fri', slot_type: 'fri',
      previous_published_episode: 'ep85', status: 'in_production', exception: null,
    } },
  }))
  fs.mkdirSync(path.join(root, 'docs/podcast'), { recursive: true })
  fs.writeFileSync(path.join(root, 'docs/podcast/tracking-universe.md'), '| 代碼 | 名稱 |\n| 9999 | 假股甲 |\n')
  const workspace = process.env.PODCAST_WORKSPACE_ROOT
  process.env.PODCAST_WORKSPACE_ROOT = root
  t.after(() => {
    if (workspace === undefined) delete process.env.PODCAST_WORKSPACE_ROOT
    else process.env.PODCAST_WORKSPACE_ROOT = workspace
  })
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-31T18:30:00+08:00') })
  t.mock.method(globalThis, 'setTimeout', (resolve) => resolve())

  // 隔離行情、族群榜子程序。兩輪收件、法說原頁封存、checker 與研究重點來源綁定走實際程式。
  const script = (name, code) => fs.writeFileSync(path.join(tools, name + '.mjs'), [
    "import fs from 'node:fs'",
    "import { createHash } from 'node:crypto'",
    'const arg = name => process.argv[process.argv.indexOf(name) + 1]',
    code,
  ].join('\n'))
  const draft = (name, data) => `fs.writeFileSync(arg('--out') + '/${name}.draft.json', JSON.stringify(${JSON.stringify(data)}))`
  script('collect-market-pack', draft('recording-market-pack', {
    baseline_date: '2026-12-24', as_of: '2026-12-31', rows: [],
    session_dates: ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31'],
    extensions: { recording_freshness: { price_as_of: '2026-12-31', is_fallback: false } },
  }))
  script('check-market-pack', `fs.writeFileSync(arg('--audit-out'), JSON.stringify({
    schema_version: 'market-pack-check-audit/v1', passed: true, flow_estimate_warnings: [],
    pack: { sha256: createHash('sha256').update(fs.readFileSync(arg('--pack'))).digest('hex') },
  }))`)
  script('collect-sector-board', draft('sector-board', {
    universe: { twse: { scanned_count: 1 }, tpex: { scanned_count: 1 } },
    rows: ['9999', '9998'].map((stock_id, index) => ({
      security: { stock_id, name: '假股甲', market: index ? 'tpex' : 'twse' },
      measures: { eligible: true, published_return_pct: 1 - index, turnover_ntd: 100 },
    })),
  }))
  script('check-sector-board', '')
  const collect = (phase) => collectEditorialIntake([
    '--episode', 'ep86', '--phase', phase, '--week', '2026-12-28', '--baseline', '2026-12-24', '--podcast-dir', podcastDir,
  ])
  return { podcastDir, collect }
}

// 保留空月原頁的標題、紅字、提前閉合的 body/html 和頁尾 script。
const emptyMonth = `<html><head><title>公開資訊觀測站</title></head><body>
<div id="div01" >
<br><h4 align='center'><font color='red'>查無資料</font></h4></body></html>
</div></body><script>document.querySelector('#table01')</script></html>`

test('法說月表跨年：上櫃一月查無資料仍留原頁和收據，兩輪收件、檢查與研究重點都能讀', async (t) => {
  const { podcastDir, collect } = conferenceIntake(t)
  const normal = `<table id="myTable"><tr data-type="body"><td>9999</td><td>假股甲</td>
    <td>115/12/30</td><td>14:00</td><td>線上</td><td>法說</td><td></td><td></td></tr></table>`
  t.mock.method(globalThis, 'fetch', async (url, { body }) => {
    const market = body.get('TYPEK')
    const year = Number(body.get('year')) + 1911
    const month = Number(body.get('month'))
    const html = market === 'otc' && month === 1 ? emptyMonth
      : market === 'sii' && month === 12 ? normal : '<table id="myTable"></table>'
    const events = parseMopsConferenceHtml(html, { market })
    const raw = sha256Bytes(canonicalJson({ market, year, month, html_sha256: sha256Bytes(html), events }))
    const file = path.join(import.meta.dirname, '../data/raw', raw + '.json')
    if (!fs.existsSync(file)) t.after(() => fs.rmSync(file, { force: true }))
    return new Response(html)
  })
  for (const phase of ['preclose', 'postclose']) {
    if (phase === 'postclose') t.mock.timers.setTime(Date.parse('2027-01-01T15:30:00+08:00'))
    const intake = JSON.parse(fs.readFileSync(await collect(phase), 'utf8'))
    const checked = checkEditorialIntake({ podcastDir, episodeArg: 'ep86', phase })
    assert.equal(checked.status, 'PASS', checked.errors.join('\n'))
    if (phase === 'preclose') {
      assert.deepEqual(intake.coverage.mops_markets, ['otc', 'sii'])
      assert.equal(intake.investor_conferences.length, 1)
    }
    const receipts = (intake.source_receipts ?? intake.current_source_receipts).filter((r) => r.id.startsWith('mops_'))
    assert.equal(receipts.length, 4)
    const receipt = receipts.find((r) => r.market === 'otc' && r.year_month === '2027-01')
    const file = path.join(podcastDir, receipt.path)
    const snapshot = JSON.parse(fs.readFileSync(file, 'utf8'))
    assert.deepEqual(snapshot.events, [])
    assert.equal(snapshot.html_sha256, sha256Bytes(emptyMonth))
    assert.equal(snapshot.raw_sha256, sha256Bytes(canonicalJson({
      market: 'otc', year: 2027, month: 1, html_sha256: snapshot.html_sha256, events: [],
    })))
    assert.equal(fs.readFileSync(file.replace(/\.json$/u, '.html'), 'utf8'), emptyMonth)
  }
  const contract = loadEpisodeContract({ podcastDir, episodeArg: 'ep86' })
  const intake = resolveEditorialIntake(podcastDir, contract)
  const sources = [...intake.sourcePairs, ...intake.postclosePairs].map(([role, file]) => {
    const bytes = fs.readFileSync(path.join(podcastDir, file))
    return { role, path: file, sha256: sha256Bytes(bytes), bytes: bytes.length }
  })
  const brief = makeBriefPayload(contract, 'research', sources, {}, [], null, null)
  assert.equal(brief.required_inputs.filter((r) => r.path.endsWith('/mops-conferences-otc-202701.json')).length, 2)
})

test('法說月表缺 myTable 時拒絕流量管制、維護、空白、錯頁及夾帶資料列', async (t) => {
  const { collect } = conferenceIntake(t)
  const badPages = [
    '',
    ...['流量管制', '系統維護', '查無資料，請稍後再試'].map((msg) => emptyMonth.replace('查無資料', msg)),
    emptyMonth.replace('公開資訊觀測站', '其他'),
    emptyMonth.replace('div01', 'div02'),
    emptyMonth.replace('red', 'blue'),
    emptyMonth + '<tr><td></td></tr>',
    emptyMonth + '<p>系統維護</p>',
  ]
  const fetch = t.mock.method(globalThis, 'fetch')
  for (const page of badPages) {
    fetch.mock.mockImplementation(async () => new Response(page))
    await assert.rejects(collect('preclose'), /沒有 myTable/, page)
  }
})

test('postclose／late-start 的分層 as-of receipt 必須讀 pack payload，不得依賴 checker exit code', () => {
  const full = { extensions: { recording_freshness: { price_as_of: '2026-08-27', is_fallback: false } } }
  const layered = { extensions: { recording_freshness: { price_as_of: '2026-08-28', is_fallback: true } } }
  assert.equal(marketPackReceiptValidation(full, { passLabel: 'PASS' }), 'PASS')
  assert.equal(
    marketPackReceiptValidation(layered, { passLabel: 'PASS' }),
    'REVIEW_REQUIRED_LAYERED_AS_OF',
  )
  assert.equal(
    marketPackReceiptValidation(layered, { passLabel: 'PASS_FULL_SESSION' }),
    'REVIEW_REQUIRED_LAYERED_AS_OF',
  )
  assert.equal(
    marketPackReceiptValidation(full, { passLabel: 'PASS_FULL_SESSION', airDate: '2026-08-28' }),
    'REVIEW_REQUIRED_FROZEN_AS_OF',
  )
})

test('JP-104：TWSE 估算口徑警示投影到 receipt 標籤與欄位；沒警示時完全不加欄位', () => {
  const full = { extensions: { recording_freshness: { price_as_of: '2026-08-28', is_fallback: false } } }
  const layered = { extensions: { recording_freshness: { price_as_of: '2026-08-28', is_fallback: true } } }
  const warning = {
    code: 'TWSE_FLOW_ESTIMATE_BASIS_DIVERGENCE', date: '2026-11-23', market: 'twse', actor_leg: 'dealer_proprietary.sell',
    bfi_ntd: 1, t86_vwap_ntd: 2, diff_ntd: 1, tolerance_ntd: 0, adopted_source: 'TWSE BFI82U', adopted_ntd: 1,
    evidence: { price_bracket: {} },
  }
  const warned = { flow_estimate_warnings: [warning] }
  const clean = { flow_estimate_warnings: [] }
  assert.equal(marketPackReceiptValidation(full, { passLabel: 'PASS', checkAudit: clean }), 'PASS')
  assert.equal(marketPackReceiptValidation(full, { passLabel: 'PASS', checkAudit: warned }), 'PASS_WITH_TWSE_FLOW_ESTIMATE_WARNING')
  assert.equal(
    marketPackReceiptValidation(layered, { passLabel: 'PASS', checkAudit: warned }),
    'REVIEW_REQUIRED_LAYERED_AS_OF_WITH_TWSE_FLOW_ESTIMATE_WARNING',
  )
  assert.deepEqual(marketPackCheckReceiptFields(clean, null), {})
  const fields = marketPackCheckReceiptFields(warned, { path: 'ep76/x/audit.json', sha256: 'a'.repeat(64) })
  assert.equal(fields.twse_flow_dual_source_consistent, false)
  assert.equal(fields.flow_estimate_warnings[0].adopted_ntd, 1)
  assert.equal('evidence' in fields.flow_estimate_warnings[0], false)
  assert.deepEqual(fields.check_audit, { path: 'ep76/x/audit.json', sha256: 'a'.repeat(64) })
})

test('late-start session 候選來自同週日曆範圍，明示排除 air date 而非天真減一天', () => {
  assert.deepEqual(
    lateStartRecordingSessionCandidates('2026-08-26', '2026-08-28'),
    ['2026-08-24', '2026-08-25', '2026-08-26', '2026-08-27'],
  )
  assert.deepEqual(
    lateStartRecordingSessionCandidates('2026-08-24', '2026-08-26'),
    ['2026-08-24', '2026-08-25'],
  )
})

test('JP-128 P2a：當週尚未開盤時 late-start 回退到上一個交易週並同步修正 baseline，正常週不變', () => {
  const feb10 = lateStartRecordingSessionCandidates('2027-02-08', '2027-02-10')
  assert.deepEqual(feb10, ['2027-02-01'])
  assert.deepEqual(lateStartRecordingSessionCandidates('2027-02-01', '2027-02-10'), ['2027-02-01'])
  assert.equal(resolveLateStartMarketBaseline(feb10, '2027-02-10', '2027-02-05'), '2027-01-29')

  const apr07 = lateStartRecordingSessionCandidates('2027-04-05', '2027-04-07')
  assert.deepEqual(apr07, ['2027-03-29', '2027-03-30', '2027-03-31', '2027-04-01', '2027-04-02'])
  assert.equal(resolveLateStartMarketBaseline(apr07, '2027-04-07', '2027-04-02'), '2027-03-26')

  const normal = lateStartRecordingSessionCandidates('2026-08-24', '2026-08-26')
  assert.equal(resolveLateStartMarketBaseline(normal, '2026-08-26', '2026-08-21'), '2026-08-21')
})

test('JP-128 P2a 接線：collect-editorial-intake CLI late-start 實際把回退後的 --sessions 與 --baseline 傳給 collect-market-pack', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'jp128-p2a-cli-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const tools = path.join(root, 'tools')
  fs.mkdirSync(path.join(tools, 'lib'), { recursive: true })
  for (const name of ['collect-editorial-intake.mjs', 'sync-tracking-universe.mjs', 'episode-types.json']) {
    fs.copyFileSync(path.join(import.meta.dirname, name), path.join(tools, name))
  }
  for (const name of fs.readdirSync(path.join(import.meta.dirname, 'lib')).filter((f) => (f.endsWith('.mjs') || f.endsWith('.json')) && !f.endsWith('.test.mjs'))) {
    fs.copyFileSync(path.join(import.meta.dirname, 'lib', name), path.join(tools, 'lib', name))
  }
  fs.writeFileSync(path.join(root, 'episode-registry.json'), `${JSON.stringify({
    schema_version: 1,
    active_episode: 'ep97',
    episodes: {
      ep97: { episode: 97, air_date: '2027-02-10', weekday: 'wed', slot_type: 'wed', previous_published_episode: 'ep96', status: 'in_production', exception: null },
    },
  }, null, 2)}\n`)
  const argsFile = path.join(root, 'market-pack-args.json')
  fs.writeFileSync(path.join(tools, 'collect-market-pack.mjs'), `
import fs from 'node:fs'
fs.writeFileSync(${JSON.stringify(argsFile)}, JSON.stringify(process.argv.slice(2)))
process.exit(9)
`)
  // 注入時鐘在 2027-02-10 16:00（符合 late-start 視窗）
  const clockFile = path.join(root, 'clock.mjs')
  fs.writeFileSync(clockFile, `
const RealDate = Date
const fixedMs = RealDate.parse('2027-02-10T16:00:00+08:00')
globalThis.Date = class FakeDate extends RealDate {
  constructor(...args) { super(...(args.length === 0 ? [fixedMs] : args)) }
  static now() { return fixedMs }
}
`)
  const run = spawnSync(process.execPath, [
    `--import=${clockFile}`,
    path.join(tools, 'collect-editorial-intake.mjs'),
    '--episode', 'ep97', '--phase', 'late-start',
    '--week', '2027-02-08', '--baseline', '2027-02-05',
    '--podcast-dir', root,
  ], { encoding: 'utf8' })
  assert.notEqual(run.status, 0)
  const argv = JSON.parse(fs.readFileSync(argsFile, 'utf8'))
  assert.equal(argv[argv.indexOf('--sessions') + 1], '2027-02-01')
  assert.equal(argv[argv.indexOf('--baseline') + 1], '2027-01-29')
})

function fixture(t, phase = 'preclose') {
  const episodeDir = fs.mkdtempSync(path.join(os.tmpdir(), 'editorial-intake-commit-'))
  t.after(() => fs.rmSync(episodeDir, { recursive: true, force: true }))
  const stagingRoot = path.join(episodeDir, '.editorial-intake-staging')
  fs.mkdirSync(stagingRoot)
  const stageDir = fs.mkdtempSync(path.join(stagingRoot, `${phase}-`))
  fs.writeFileSync(path.join(stageDir, 'source.json'), '{"source":true}\n')
  const outputName = {
    'preclose': 'editorial-intake.preclose.json',
    'postclose': 'editorial-intake.postclose-delta.json',
    'late-start': 'editorial-intake.late-start.json',
  }[phase]
  assert.ok(outputName, `unknown phase ${phase}`)
  return {
    episodeDir,
    phase,
    stageDir,
    output: path.join(episodeDir, outputName),
    finalSources: path.join(episodeDir, 'editorial-intake-sources', phase),
    payload: { schema_version: `test/${phase}`, phase },
  }
}

test('prepared commit 正常完成時 canonical JSON 與 source snapshot 一起可見', (t) => {
  const fx = fixture(t)
  commitPreparedSnapshot(fx)

  assert.deepEqual(JSON.parse(fs.readFileSync(fx.output, 'utf8')), fx.payload)
  assert.equal(fs.existsSync(path.join(fx.finalSources, 'source.json')), true)
  assert.equal(fs.existsSync(fx.stageDir), false)
  assert.deepEqual(
    fs.readdirSync(fx.episodeDir).filter((name) => name.includes('.prepared-')),
    [],
  )
})

function ageStage(dir, hours = 25) {
  const old = new Date(Date.now() - hours * 3600_000)
  fs.utimesSync(dir, old, old)
  return dir
}

for (const phase of ['preclose', 'postclose', 'late-start']) {
  test(`JP-138 ${phase} 先接續舊 prepared，再清同階段超過一天的殘留，成品不變`, t => {
    t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-31T18:30:00+08:00') })
    const clean = fixture(t, phase)
    commitPreparedSnapshot(clean)
    const fx = fixture(t, phase)
    const root = path.dirname(fx.stageDir)
    const stale = fs.mkdtempSync(path.join(root, phase + '-'))
    fs.writeFileSync(path.join(stale, 'partial'), 'partial')
    ageStage(stale)
    const fresh = ageStage(fs.mkdtempSync(path.join(root, phase + '-')), 23)
    const other = ageStage(fs.mkdtempSync(path.join(root, phase === 'preclose' ? 'postclose-' : 'preclose-')))
    const near = path.join(root, phase + '-ABC1234')
    fs.mkdirSync(near)
    ageStage(near)
    ageStage(fx.stageDir)
    const prepared = prepareSnapshotCommit(fx)
    const bytes = fs.readFileSync(prepared)
    fs.writeFileSync(prepared, '{')
    assert.throws(() => recoverPreparedCommit(fx), /JSON 無法解析/)
    assert.ok(fs.existsSync(fx.stageDir) && fs.existsSync(stale))
    fs.writeFileSync(prepared, bytes)
    const log = t.mock.method(console, 'log', () => {})
    assert.equal(recoverPreparedCommit(fx), 'recovered')
    assert.equal(fs.existsSync(stale), false)
    assert.deepEqual(fs.readdirSync(root).sort(), [fresh, other, near].map(file => path.basename(file)).sort())
    assert.deepEqual(log.mock.calls.map(call => call.arguments), [['收掉上次中斷留下的 1 個暫存檔']])
    assert.deepEqual(fs.readFileSync(fx.output), fs.readFileSync(clean.output))
    assert.deepEqual(fs.readFileSync(path.join(fx.finalSources, 'source.json')), fs.readFileSync(path.join(clean.finalSources, 'source.json')))
  })
}

test('JP-138 收件沒有 prepared 也清殘留，剛好一天仍保留', async t => {
  const { podcastDir, collect } = conferenceIntake(t)
  const dir = path.join(podcastDir, 'ep86')
  const staging = path.join(dir, '.editorial-intake-staging')
  fs.mkdirSync(staging, { recursive: true })
  const stale = ageStage(fs.mkdtempSync(path.join(staging, 'preclose-')))
  const boundary = ageStage(fs.mkdtempSync(path.join(staging, 'preclose-')), 24)
  const output = path.join(dir, 'editorial-intake.preclose.json')
  fs.writeFileSync(output, '{"unchanged":true}\n')
  fs.mkdirSync(path.join(dir, 'editorial-intake-sources/preclose'), { recursive: true })
  assert.equal(await collect('preclose'), output)
  assert.equal(fs.existsSync(stale), false)
  assert.ok(fs.existsSync(boundary))
  assert.equal(fs.readFileSync(output, 'utf8'), '{"unchanged":true}\n')
})

test('JP-138 收件跳過捷徑和無權刪除的暫存，CLI 結束碼及成品不變', t => {
  const { podcastDir } = conferenceIntake(t)
  const episode = path.join(podcastDir, 'ep86')
  const root = path.join(episode, '.editorial-intake-staging')
  fs.mkdirSync(root, { recursive: true })
  const output = path.join(episode, 'editorial-intake.preclose.json')
  fs.writeFileSync(output, '{"unchanged":true}\n')
  fs.mkdirSync(path.join(episode, 'editorial-intake-sources/preclose'), { recursive: true })
  // 子程序不會繼承 conferenceIntake 的假時鐘，清理時要用同一個截止時間。
  const clock = `--import=data:text/javascript,Date.now=()=>${Date.now()}`
  const run = () => spawnSync(process.execPath, [
    clock,
    path.join(import.meta.dirname, 'collect-editorial-intake.mjs'), '--podcast-dir', podcastDir,
    '--episode', 'ep86', '--phase', 'preclose', '--week', '2026-12-28', '--baseline', '2026-12-24',
  ], { encoding: 'utf8', timeout: 10000 })
  const clean = run()
  assert.equal(clean.status, 0, clean.stderr)
  const bytes = fs.readFileSync(output)
  const link = path.join(root, 'preclose-abc123')
  fs.symlinkSync(output, link)
  const blocked = fs.mkdtempSync(path.join(root, 'preclose-'))
  fs.writeFileSync(path.join(blocked, 'partial'), 'keep')
  ageStage(blocked)
  const stale = ageStage(fs.mkdtempSync(path.join(root, 'preclose-')))
  fs.chmodSync(blocked, 0o500)
  try {
    const retry = run()
    assert.equal(retry.status, clean.status, retry.stderr)
    assert.deepEqual(fs.readFileSync(output), bytes)
    assert.ok(fs.lstatSync(link).isSymbolicLink())
    assert.equal(fs.readFileSync(path.join(blocked, 'partial'), 'utf8'), 'keep')
    assert.equal(fs.existsSync(stale), false)
    assert.match(retry.stdout, /收掉上次中斷留下的 1 個暫存檔/)
    // macOS 上 recursive rm 在子檔刪不掉時，可能回報最外層目錄的 ENOTEMPTY。
    assert.match(retry.stdout, /有 2 個暫存檔沒收：(?=.*symlink)(?=.*(?:EACCES|EPERM|ENOTEMPTY))/)
  } finally {
    fs.chmodSync(blocked, 0o700)
  }
})

test('crash 發生在 prepared JSON 後、move 前時可精確恢復', (t) => {
  const fx = fixture(t)
  prepareSnapshotCommit(fx)

  assert.equal(recoverPreparedCommit(fx), 'recovered')
  assert.deepEqual(JSON.parse(fs.readFileSync(fx.output, 'utf8')), fx.payload)
  assert.equal(fs.existsSync(path.join(fx.finalSources, 'source.json')), true)
})

test('crash 發生在 move 後、canonical rename 前時可精確恢復', (t) => {
  const fx = fixture(t, 'postclose')
  prepareSnapshotCommit(fx)
  fs.mkdirSync(path.dirname(fx.finalSources), { recursive: true })
  fs.renameSync(fx.stageDir, fx.finalSources)

  assert.equal(recoverPreparedCommit(fx), 'recovered')
  assert.deepEqual(JSON.parse(fs.readFileSync(fx.output, 'utf8')), fx.payload)
  assert.equal(fs.existsSync(path.join(fx.finalSources, 'source.json')), true)
})

test('crash 發生在 canonical hard-link 後、prepared 清理前時可精確收尾', (t) => {
  const fx = fixture(t)
  const prepared = prepareSnapshotCommit(fx)
  fs.mkdirSync(path.dirname(fx.finalSources), { recursive: true })
  fs.renameSync(fx.stageDir, fx.finalSources)
  fs.linkSync(prepared, fx.output)

  assert.equal(recoverPreparedCommit(fx), 'recovered')
  assert.deepEqual(JSON.parse(fs.readFileSync(fx.output, 'utf8')), fx.payload)
  assert.equal(fs.existsSync(prepared), false)
})

test('canonical 與 prepared 不是同一筆 transaction 時不得覆寫 winner', (t) => {
  const fx = fixture(t)
  const prepared = prepareSnapshotCommit(fx)
  fs.mkdirSync(path.dirname(fx.finalSources), { recursive: true })
  fs.renameSync(fx.stageDir, fx.finalSources)
  fs.writeFileSync(fx.output, '{"winner":true}\n')

  assert.throws(
    () => recoverPreparedCommit(fx),
    /不是同一筆 transaction/u,
  )
  assert.deepEqual(JSON.parse(fs.readFileSync(fx.output, 'utf8')), { winner: true })
  assert.equal(fs.existsSync(prepared), true)
})

test('no-clobber publish 不得換掉已存在的 canonical bytes', (t) => {
  const fx = fixture(t)
  const prepared = prepareSnapshotCommit(fx)
  fs.writeFileSync(fx.output, '{"winner":true}\n')

  assert.throws(
    () => publishPreparedCommit({ prepared, output: fx.output }),
    /EEXIST/u,
  )
  assert.deepEqual(JSON.parse(fs.readFileSync(fx.output, 'utf8')), { winner: true })
})

test('final sources 孤兒且沒有 prepared JSON 時 fail closed', (t) => {
  const fx = fixture(t)
  fs.mkdirSync(path.dirname(fx.finalSources), { recursive: true })
  fs.renameSync(fx.stageDir, fx.finalSources)

  assert.throws(
    () => recoverPreparedCommit(fx),
    /source snapshot 已存在，但 canonical artifact／prepared commit 缺失/u,
  )
})

test('canonical JSON 孤兒且沒有 final sources 時 fail closed', (t) => {
  const fx = fixture(t)
  fs.writeFileSync(fx.output, `${JSON.stringify(fx.payload)}\n`)

  assert.throws(
    () => recoverPreparedCommit(fx),
    /canonical artifact 已存在，但 source snapshot 缺失/u,
  )
})

test('late-start 沿用同一套 prepared-commit transaction，不另開 move→JSON seam', (t) => {
  const fx = fixture(t, 'late-start')
  commitPreparedSnapshot(fx)

  assert.equal(path.basename(fx.output), 'editorial-intake.late-start.json')
  assert.deepEqual(JSON.parse(fs.readFileSync(fx.output, 'utf8')), fx.payload)
  assert.equal(fs.existsSync(path.join(fx.finalSources, 'source.json')), true)
  assert.equal(fs.existsSync(fx.stageDir), false)
  assert.deepEqual(fs.readdirSync(fx.episodeDir).filter((name) => name.includes('.prepared-')), [])
})

test('late-start 在 move 前 crash 也可精確恢復（與 preclose 同一條 recovery 路徑）', (t) => {
  const fx = fixture(t, 'late-start')
  prepareSnapshotCommit(fx)

  assert.equal(recoverPreparedCommit(fx), 'recovered')
  assert.deepEqual(JSON.parse(fs.readFileSync(fx.output, 'utf8')), fx.payload)
  assert.equal(fs.existsSync(path.join(fx.finalSources, 'source.json')), true)
})

test('late-start 的 canonical 孤兒同樣 fail closed，不得靜默重建', (t) => {
  const fx = fixture(t, 'late-start')
  fs.writeFileSync(fx.output, `${JSON.stringify(fx.payload)}\n`)

  assert.throws(
    () => recoverPreparedCommit(fx),
    /canonical artifact 已存在，但 source snapshot 缺失/u,
  )
})

test('JP-128 R5 重 2：04-07 跨週盤後走真 collector 入口，未變動的上週法說（116/04/02）不誤列 removed_events；真取消的法說照列', async (t) => {
  const confRowHtml = '<table id="myTable"><tr data-type="body"><td>9999</td><td>假股甲</td><td>116/04/02</td><td>14:00</td><td>線上</td><td>營運說明</td><td></td><td></td></tr></table>'
  const emptyMonthHtml = '<html><head><title>公開資訊觀測站</title></head><body><div id="div01"><font color="red">查無資料</font></div></body></html>'

  const runCase = async (st, { includeRowOnPostclose }) => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'jp128-r5-conf-'))
    st.after(() => fs.rmSync(root, { recursive: true, force: true }))
    const podcastDir = path.join(root, 'podcast')
    const tools = path.join(podcastDir, 'tools')
    fs.mkdirSync(tools, { recursive: true })
    fs.copyFileSync(path.join(import.meta.dirname, 'episode-types.json'), path.join(tools, 'episode-types.json'))
    fs.writeFileSync(path.join(podcastDir, 'episode-registry.json'), JSON.stringify({
      schema_version: 1, active_episode: 'ep113',
      episodes: { ep113: {
        episode: 113, air_date: '2027-04-07', weekday: 'wed', slot_type: 'wed',
        previous_published_episode: 'ep112', status: 'in_production', exception: null,
      } },
    }))
    fs.mkdirSync(path.join(root, 'docs/podcast'), { recursive: true })
    fs.writeFileSync(path.join(root, 'docs/podcast/tracking-universe.md'), '| 代碼 | 名稱 |\n| 9999 | 假股甲 |\n')
    const workspace = process.env.PODCAST_WORKSPACE_ROOT
    process.env.PODCAST_WORKSPACE_ROOT = root
    st.after(() => {
      if (workspace === undefined) delete process.env.PODCAST_WORKSPACE_ROOT
      else process.env.PODCAST_WORKSPACE_ROOT = workspace
    })
    st.mock.timers.enable({ apis: ['Date'], now: Date.parse('2027-04-06T16:30:00+08:00') })
    st.mock.method(globalThis, 'setTimeout', (resolve) => resolve())

    const script = (name, body) => fs.writeFileSync(path.join(tools, `${name}.mjs`), [
      "import fs from 'node:fs'",
      "import { createHash } from 'node:crypto'",
      "const arg = (name) => { const i = process.argv.indexOf(name); return i >= 0 ? process.argv[i + 1] : null }",
      body,
    ].join('\n'))
    const draft = (name, data) => `fs.writeFileSync(arg('--out') + '/${name}.draft.json', JSON.stringify(${JSON.stringify(data)}))`
    const marketPackArgsPath = path.join(root, 'market-pack-args.jsonl')
    const sectorBoardData = {
      universe: { twse: { scanned_count: 1 }, tpex: { scanned_count: 1 } },
      rows: [{
        security: { stock_id: '9999', name: '假股甲', market: 'twse' },
        measures: { eligible: true, published_return_pct: 2.5, turnover_ntd: 100 },
      }],
    }
    script('collect-market-pack', `
      fs.appendFileSync(${JSON.stringify(marketPackArgsPath)}, JSON.stringify(process.argv.slice(2)) + '\\n')
      const isPreclose = process.argv.includes('--provisional')
      const pack = isPreclose
        ? { baseline_date: '2027-03-26', as_of: '2027-04-02', rows: [], session_dates: ['2027-03-29', '2027-03-30', '2027-03-31', '2027-04-01', '2027-04-02'], extensions: { recording_freshness: { price_as_of: '2027-04-02', is_fallback: false } } }
        : {
            baseline_date: '2027-04-02', as_of: '2027-04-07',
            rows: ['twse', 'tpex'].map((market) => ({
              date: '2027-04-07', market, index_close: 25000, index_change_pts: 10,
              turnover_ntd: 1000000, breadth: { advancing: 5, declining: 3 },
              institutional_flows: { three_major_total: { net_ntd: 100 } },
            })),
            session_dates: ['2027-04-07'],
            extensions: { recording_freshness: { price_as_of: '2027-04-07', is_fallback: false } },
          }
      fs.writeFileSync(arg('--out') + '/recording-market-pack.draft.json', JSON.stringify(pack))
    `)
    script('check-market-pack', `fs.writeFileSync(arg('--audit-out'), JSON.stringify({
      schema_version: 'market-pack-check-audit/v1', passed: true, flow_estimate_warnings: [],
      pack: { sha256: createHash('sha256').update(fs.readFileSync(arg('--pack'))).digest('hex') },
    }))`)
    script('collect-sector-board', draft('sector-board', sectorBoardData))
    script('check-sector-board', 'process.exit(0)')

    const requested = []
    let phase = 'preclose'
    const monthFixtures = {
      '116-03': { year: 2027, month: 3 },
      '116-04': { year: 2027, month: 4 },
    }
    st.mock.method(globalThis, 'fetch', async (_url, init) => {
      const form = new URLSearchParams(init.body)
      const market = form.get('TYPEK')
      const ymKey = `${form.get('year')}-${form.get('month')}`
      const { year, month } = monthFixtures[ymKey]
      const key = `${phase}:${market}:${ymKey}`
      requested.push(key)
      const wantRow = (phase === 'preclose' || includeRowOnPostclose) && market === 'sii' && ymKey === '116-04'
      const html = wantRow ? confRowHtml : emptyMonthHtml
      const events = parseMopsConferenceHtml(html, { market })
      const raw = sha256Bytes(canonicalJson({ market, year, month, html_sha256: sha256Bytes(html), events }))
      const rawFile = path.join(import.meta.dirname, '../data/raw', `${raw}.json`)
      if (!fs.existsSync(rawFile)) st.after(() => fs.rmSync(rawFile, { force: true }))
      return new Response(html, { status: 200 })
    })

    await collectEditorialIntake(['--episode', 'ep113', '--phase', 'preclose', '--week', '2027-03-29', '--baseline', '2027-03-26', '--podcast-dir', podcastDir])
    phase = 'postclose'
    st.mock.timers.setTime(Date.parse('2027-04-07T16:00:00+08:00'))
    const output = await collectEditorialIntake(['--episode', 'ep113', '--phase', 'postclose', '--week', '2027-04-05', '--baseline', '2027-04-02', '--podcast-dir', podcastDir])
    const delta = JSON.parse(fs.readFileSync(output, 'utf8'))
    const marketCalls = fs.readFileSync(marketPackArgsPath, 'utf8').trim().split('\n').map((line) => JSON.parse(line))
    const checked = checkEditorialIntake({ podcastDir, episodeArg: 'ep113', phase: 'postclose' })
    return { delta, requested, marketCalls, checked }
  }

  await t.test('法說未變動 → removed_events 為空且法說觀察窗涵蓋 03、04 月，行情週窗維持 04-05', async (st) => {
    const { delta, requested, marketCalls, checked } = await runCase(st, { includeRowOnPostclose: true })
    assert.deepEqual(checked.errors, [])
    assert.ok(marketCalls[1].includes('2027-04-05'), JSON.stringify(marketCalls[1]))
    assert.ok(marketCalls[1].includes('2027-04-02'), JSON.stringify(marketCalls[1]))
    assert.ok(requested.includes('postclose:sii:116-03'), JSON.stringify(requested))
    assert.ok(requested.includes('postclose:sii:116-04'), JSON.stringify(requested))
    assert.deepEqual(delta.conference_delta.removed_events, [])
    assert.deepEqual(delta.conference_delta.added_events, [])
  })

  await t.test('法說真的取消 → removed_events 照列', async (st) => {
    const { delta, checked } = await runCase(st, { includeRowOnPostclose: false })
    assert.deepEqual(checked.errors, [])
    assert.equal(delta.conference_delta.removed_events.length, 1)
    assert.equal(delta.conference_delta.removed_events[0].stock_id, '9999')
    assert.equal(delta.conference_delta.removed_events[0].start_date, '2027-04-02')
  })
})
