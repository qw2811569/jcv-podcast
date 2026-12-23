import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import test from 'node:test'
import { assertUniquePublicationShortcode } from './lib/instagram-publication.mjs'
import { RESEARCH_MAINLINE_V3_CALENDAR_CONTRACT, twseHolidayScheduleYearUrl } from './lib/research-mainline-strategy.mjs'
import { combineHolidaySchedules } from './lib/twse-holiday-calendar.mjs'

const tools = import.meta.dirname
const OPENAPI_CALENDAR = RESEARCH_MAINLINE_V3_CALENDAR_CONTRACT.source
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'))
function fixture(t, episode = 'ep66') {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'owner-card-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  fs.mkdirSync(path.join(root, 'tools'))
  fs.cpSync(path.join(tools, 'lib'), path.join(root, 'tools/lib'), { recursive: true })
  for (const file of ['mark-published.mjs', 'verify-publication.mjs', 'public-release-context.py', 'freeze-published-calls.mjs', 'verify-published-calls.mjs', 'preflight-new-call.mjs', 'check-scoring-population.mjs', 'check-forecast-contracts.mjs', 'compute-verdicts.mjs', 'collect-reveal-scan.mjs', 'prepare-reveal-inputs.mjs', 'init-reveal-adjudication.mjs', 'episode-types.json']) fs.copyFileSync(path.join(tools, file), path.join(root, 'tools', file))
  fs.symlinkSync(path.resolve(tools, '../../node_modules'), path.join(root, 'node_modules'))
  fs.mkdirSync(path.join(root, episode))
  const json = (name, value) => fs.writeFileSync(path.join(root, name), JSON.stringify(value))
  json('episode-registry.json', { episodes: {
    ep66: { episode: 66, slot_type: 'fri', air_date: '2026-10-23' },
    ep68: { episode: 68, slot_type: 'fri', air_date: '2026-10-30' },
  } })
  const calls = [{ code: '6902', name: 'GOGOLOOK', order: 1, quadrant: 2 }]
  json('roster.json', { episode: episode.toUpperCase(), calls })
  json('official.json', { sources: [
    { market: 'twse', url: 'https://openapi.twse.com.tw/v1/opendata/t187ap03_L', rows: [{ 公司代號: '6902', 公司簡稱: '走著瞧' }] },
    { market: 'tpex', url: 'https://www.tpex.org.tw/openapi/v1/mopsfin_t187ap03_O', rows: [{ SecuritiesCompanyCode: '4979', CompanyName: '華星光' }] },
  ] })
  const official = read(path.join(root, 'official.json'))
  official.sources = official.sources.map(({ rows, ...source }) => {
    const raw = JSON.stringify({ status: 200, final_url: source.url, body_base64: Buffer.from(JSON.stringify(rows)).toString('base64') })
    return { ...source, fetch_receipt_base64: Buffer.from(raw).toString('base64'), fetch_receipt_sha256: sha(raw) }
  })
  json('official.json', official)
  fs.writeFileSync(path.join(root, 'card.html'), '<!doctype html><section data-role="quadrants"><article data-quadrant="2"><div class="q-stock" data-stock-code="6902">GOGOLOOK <span>69</span><span>02</span></div></article></section>')
  const args = ['--source', 'owner-ruled-card', '--owner-ruling', 'R075', '--card', path.join(root, 'card.html'), '--card-sha256', sha(fs.readFileSync(path.join(root, 'card.html'))), '--roster', path.join(root, 'roster.json'), '--official-list', path.join(root, 'official.json')]
  if (episode === 'ep66') {
    json('cutoff.json', { ruling_id: 'R075', episode: 'EP66', reveal_episode: 'EP68', cutoff_offset_days: -1, source: 'EP68 r3 S12' })
    args.push('--recording-window-ruling', path.join(root, 'cutoff.json'))
  }
  fs.writeFileSync(path.join(root, 'recording.md'), 'S12 GOGOLOOK 這一檔判中')
  fs.writeFileSync(path.join(root, 'recorded-card.html'), '<section data-role="reveal"><table><tr><td>GOGOLOOK 6902</td><td class="verdict">中</td></tr></table></section>')
  json('recorded.json', { episode: episode.toUpperCase(), reveal_episode: `EP${Number(episode.slice(2)) + 2}`, section: 'S12', items: [{ code: '6902', verdict: '中' }], recording: { file: path.join(root, 'recording.md'), sha256: sha(fs.readFileSync(path.join(root, 'recording.md'))) }, reveal_card: { file: path.join(root, 'recorded-card.html'), sha256: sha(fs.readFileSync(path.join(root, 'recorded-card.html'))) } })
  args.push('--verdict-source', 'recorded', '--recorded-verdicts', path.join(root, 'recorded.json'))
  fs.writeFileSync(path.join(root, 'CARD.md'), 'reveal_card_grade: confirmed\n')
  // Time is an external boundary: keep pre-open fixtures valid after 2026-11-02.
  fs.writeFileSync(path.join(root, 'test-clock.mjs'), `const ActualDate = Date; globalThis.Date = class extends ActualDate { constructor(...args) { super(...(args.length ? args : ['2026-10-31T11:00:00Z'])) } static now() { return new ActualDate('2026-10-31T11:00:00Z').valueOf() } }`)
  const run = (tool, extra = args) => spawnSync(process.execPath, ['--import', path.join(root, 'test-clock.mjs'), path.join(root, 'tools', `${tool}-published-calls.mjs`), episode, ...extra], { encoding: 'utf8' })
  return { root, json, calls, args, run, snapshot: path.join(root, episode, 'published-calls.json') }
}

function pricePacket() {
  return { quotes: ['20261022', '20261029'].map((date, index) => ({
    market: 'twse', url: `https://www.twse.com.tw/rwd/zh/afterTrading/MI_INDEX?date=${date}&type=ALLBUT0999&response=json`,
    payload: { date, stat: 'OK', tables: [
      { fields: ['指數', '收盤指數'], data: [['發行量加權股價指數', index ? '1,010' : '1,000']] },
      { fields: ['證券代號', '證券名稱', '收盤價'], data: [['6902', '走著瞧', index ? '96' : '100']] },
    ] },
  })) }
}

test('本人裁示模式從原卡、名單與官方清單凍結，免舊出卡契約，verify 可獨立讀回', t => {
  const f = fixture(t)
  const result = f.run('freeze')
  assert.equal(result.status, 0, result.stderr || result.stdout)
  const snapshot = read(f.snapshot)
  assert.equal(snapshot.source, 'owner-ruled-card')
  assert.equal(snapshot.owner_ruling_id, 'R075')
  assert.deepEqual(snapshot.calls.map(c => c.code), ['6902'])
  assert.deepEqual(snapshot.window, { start: '2026-10-27', end: '2026-10-30', source: 'episode-registry/market-closure' })
  assert.deepEqual(snapshot.recording_close_window, { start: '2026-10-22', end: '2026-10-29', source: 'R075 recording cutoff / registry' })
  assert.equal(snapshot.reveal_episode, 'EP68')
  assert.equal(snapshot.published_at, null, '不得補造平台發布時間')
  assert.deepEqual(snapshot.waived_gates, ['card-qa.config', 'card_observation_week_marker', 'card_finalization_gap_marker', 'scan_week_window_validator'].map(gate => ({ gate, waived_by: 'R075' })))
  const verified = f.run('verify', ['--source', 'owner-ruled-card'])
  assert.equal(verified.status, 0, verified.stderr || verified.stdout)
  assert.match(verified.stdout, /PASS.*owner-ruled-card/u)
})

test('JP-59 EP66 封存窗仍從 10/26 起算，改成補登後的 10/27 會被拒絕', t => {
  const f = fixture(t)
  const result = f.run('freeze')
  assert.equal(result.status, 0, result.stderr)
  legacyWindowFixture(f, { start: '2026-10-26' })
  assert.equal(f.run('verify', ['--source', 'owner-ruled-card']).status, 0)
  const snapshot = read(f.snapshot)
  assert.equal(snapshot.window.start, '2026-10-26')
  snapshot.window.start = '2026-10-27'
  fs.writeFileSync(f.snapshot, JSON.stringify(snapshot))
  const checked = f.run('verify', ['--source', 'owner-ruled-card'])
  assert.notEqual(checked.status, 0)
  assert.match(checked.stderr, /window/)
})

test('verify 拒絕 snapshot 把 card_source 換成未封存的同名檔', t => {
  const f = fixture(t)
  assert.equal(f.run('freeze').status, 0)
  const snapshot = read(f.snapshot)
  snapshot.card_source = 'elsewhere/card.html'
  fs.writeFileSync(f.snapshot, JSON.stringify(snapshot))
  const verified = f.run('verify', ['--source', 'owner-ruled-card'])
  assert.notEqual(verified.status, 0)
  assert.match(verified.stderr, /card_source/u)
})

test('PNG 必須為真 PNG 且 manifest 與獨立 attestation 綁同集、同 SHA、同名單', t => {
  const f = fixture(t)
  const png = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000b49444154789c636000020000050001a5f645400000000049454e44ae426082', 'hex')
  fs.writeFileSync(path.join(f.root, 'card.png'), png)
  f.json('manifest.json', { episode: 'EP66', card_sha256: sha(png), calls: f.calls })
  const args = [...f.args]
  args[args.indexOf('--card') + 1] = path.join(f.root, 'card.png')
  args[args.indexOf('--card-sha256') + 1] = sha(png)
  args.push('--manifest', path.join(f.root, 'manifest.json'))
  f.json('attestation.json', { episode: 'EP66', card_sha256: sha(png), reviewer: 'synthetic-test-reviewer', reviewed_at: '2026-10-30T01:00:00Z', statement: 'I inspected the PNG and transcribed every forecast-role stock code and name', forecast_role_html: fs.readFileSync(path.join(f.root, 'card.html'), 'utf8') })
  args.push('--reviewer-attestation', path.join(f.root, 'attestation.json'))
  assert.equal(f.run('freeze', args).status, 0)
  assert.equal(f.run('verify', ['--source', 'owner-ruled-card']).status, 0)
  const invalid = fixture(t)
  fs.writeFileSync(path.join(invalid.root, 'card.png'), 'not a png')
  const bytes = fs.readFileSync(path.join(invalid.root, 'card.png'))
  invalid.json('manifest.json', { episode: 'EP66', card_sha256: sha(bytes), calls: invalid.calls })
  const bad = [...invalid.args]
  bad[bad.indexOf('--card') + 1] = path.join(invalid.root, 'card.png')
  bad[bad.indexOf('--card-sha256') + 1] = sha(bytes)
  bad.push('--manifest', path.join(invalid.root, 'manifest.json'))
  assert.notEqual(invalid.run('freeze', bad).status, 0)
  assert.equal(fs.existsSync(invalid.snapshot), false)
})

test('觀察窗遇已確認星期一休市，從下一個交易日開始', t => {
  const f = fixture(t, 'ep58')
  f.json('episode-registry.json', { episodes: { ep58: { episode: 58, slot_type: 'fri', air_date: '2026-09-25' } } })
  const result = f.run('freeze')
  assert.equal(result.status, 0, result.stderr)
  assert.deepEqual(read(f.snapshot).window, { start: '2026-09-29', end: '2026-10-02', source: 'episode-registry/market-closure' })
})

test('EP66 的 r3 截止特例不外推：EP68 仍用本週五至下週五完整收盤窗', t => {
  const f = fixture(t, 'ep68')
  const result = f.run('freeze')
  assert.equal(result.status, 0, result.stderr)
  assert.deepEqual(read(f.snapshot).recording_close_window, { start: '2026-10-30', end: '2026-11-06', source: 'registry complete-session close-to-close' })
  assert.equal(read(f.snapshot).reveal_episode, 'EP70')
})

test('R075 官方收盤價按錄音窗開獎並入 calls-stats，history 保留舊週且不偽造 scanner week', t => {
  const f = fixture(t)
  f.json('tools/biaotai-history.json', { schema_version: 1, weeks: [{ episode: 60, evidence: 'untouched' }] })
  fs.mkdirSync(path.join(f.root, 'ep68'))
  f.json('prices.json', pricePacket())
  assert.equal(f.run('freeze').status, 0)
  const published = fs.readFileSync(f.snapshot)
  const settled = f.run('freeze', ['--source', 'owner-ruled-card', '--settle', '--official-prices', path.join(f.root, 'prices.json'), '--card-grade-declaration', path.join(f.root, 'CARD.md')])
  assert.equal(settled.status, 0, settled.stderr)
  assert.deepEqual(fs.readFileSync(f.snapshot), published)
  const scoring = read(path.join(f.root, 'ep68/scoring-population.json'))
  assert.equal(scoring.call_episode, 'EP66')
  assert.equal(scoring.items[0].verdict, '中')
  assert.equal(scoring.items[0].price_start, 100)
  assert.equal(scoring.items[0].price_end, 96)
  assert.equal(scoring.return_basis, 'owner-recorded-close-to-close')
  const history = read(path.join(f.root, 'tools/biaotai-history.json'))
  assert.deepEqual(history.weeks, [{ episode: 60, evidence: 'untouched' }])
  assert.equal(history.owner_ruled_cards[0].episode, 'EP66')
  assert.equal(history.owner_ruled_results[0].reveal_episode, 'EP68')
  fs.copyFileSync(path.join(tools, 'calls-stats.mjs'), path.join(f.root, 'tools/calls-stats.mjs'))
  const stats = spawnSync(process.execPath, [path.join(f.root, 'tools/calls-stats.mjs'), '--md', '--as-of', '2026-10-31'], { encoding: 'utf8' })
  assert.equal(stats.status, 0, stats.stderr)
  assert.match(stats.stdout, /EP68.*EP66/u)
  assert.equal(f.run('verify', ['--source', 'owner-ruled-card']).status, 0)
})

test('G15: settled audit reuses exact original pins, inventories every time and rejects changed official originals', async t => {
  const { inspectAppCardLedger, verifierSourceFingerprint } = await import('./audit-app-card-ledgers.mjs')
  const { verifyOwnerRuledCard } = await import('./lib/owner-ruled-card.mjs')
  const f = fixture(t), registry = read(path.join(f.root, 'episode-registry.json'))
  registry.schema_version = 1; registry.active_episode = 'ep68'
  for (const [ep, row] of Object.entries(registry.episodes)) Object.assign(row, {
    weekday: 'fri', previous_published_episode: ep === 'ep66' ? 'ep64' : 'ep66', status: 'in_production', exception: null })
  f.json('episode-registry.json', registry)
  fs.mkdirSync(path.join(f.root, 'ep68')); f.json('prices.json', pricePacket())
  assert.equal(f.run('freeze').status, 0)
  assert.equal(f.run('freeze', ['--source', 'owner-ruled-card', '--settle', '--official-prices', path.join(f.root, 'prices.json'), '--card-grade-declaration', path.join(f.root, 'CARD.md')]).status, 0)
  let checks = 0
  const verify = (...args) => { checks++; return verifyOwnerRuledCard(...args) }
  const args = { podcastDir: f.root, episode: 'ep66', verify,
    sourceFingerprint: () => verifierSourceFingerprint(path.join(f.root, 'tools')) }
  const first = await inspectAppCardLedger(args), next = await inspectAppCardLedger(args)
  assert.equal(checks, 1); assert.equal(first.ledger.verification, 'CHECKED_NOW')
  assert.equal(next.ledger.verification, 'CACHED_SETTLED_UNCHANGED')
  assert.equal(next.sets.length, 3); assert.equal(next.scope.includes('not card QA'), true)
  // Change only isolated verifier dependencies, never the checkout's source.
  // Includes direct imports, a transitive dependency and subprocess gate roots.
  for (const file of ['lib/instagram-publication.mjs', 'collect-reveal-scan.mjs',
    'lib/quadrant-contract-profiles.mjs', 'lib/evaluation-plan.mjs',
    'lib/forecast-role-stock-codes.mjs', 'lib/market-closure.mjs',
    'lib/research-mainline-strategy.mjs', 'check-scoring-population.mjs', 'check-forecast-contracts.mjs']) {
    fs.appendFileSync(path.join(f.root, 'tools', file), '\n// isolated verifier revision\n')
    assert.equal((await inspectAppCardLedger(args)).ledger.verification, 'CHECKED_NOW', file)
    assert.equal((await inspectAppCardLedger(args)).ledger.verification, 'CACHED_SETTLED_UNCHANGED', file)
  }
  const dependency = path.join(f.root, 'tools/lib/market-closure.mjs')
  const dependencyBytes = fs.readFileSync(dependency)
  fs.unlinkSync(dependency)
  await assert.rejects(() => inspectAppCardLedger(args), /ENOENT/u)
  fs.writeFileSync(dependency, dependencyBytes)
  const checksBeforeDrift = checks
  fs.appendFileSync(path.join(f.root, 'ep66/owner-ruled-card/official-prices.json'), '\n')
  await assert.rejects(() => inspectAppCardLedger(args), /SHA|sha|原件/u)
  assert.equal(checks, checksBeforeDrift + 1)
})

test('verify 拒絕原件 symlink，即使 SHA 相同也不得讀到封存目錄外', t => {
  const f = fixture(t)
  assert.equal(f.run('freeze').status, 0)
  const snapshot = read(f.snapshot)
  const card = path.join(f.root, snapshot.card_source)
  fs.unlinkSync(card)
  fs.symlinkSync(path.join(f.root, 'card.html'), card)
  const result = f.run('verify', ['--source', 'owner-ruled-card'])
  assert.notEqual(result.status, 0)
  assert.match(result.stderr, /symlink/u)
})

test('history 非法時入帳在寫原件前停止；verify 也拒絕 history 與 canonical pin 漂移', t => {
  const f = fixture(t)
  f.json('tools/biaotai-history.json', { weeks: 'invalid' })
  const blocked = f.run('freeze')
  assert.notEqual(blocked.status, 0)
  assert.equal(fs.existsSync(f.snapshot), false)
  assert.equal(fs.existsSync(path.join(f.root, 'ep66/owner-ruled-card')), false)
  const valid = fixture(t)
  assert.equal(valid.run('freeze').status, 0)
  const history = read(path.join(valid.root, 'tools/biaotai-history.json'))
  history.owner_ruled_cards[0].snapshot_sha256 = '0'.repeat(64)
  valid.json('tools/biaotai-history.json', history)
  assert.notEqual(valid.run('verify', ['--source', 'owner-ruled-card']).status, 0)
})

test('必要輸入、官方代號、排序、原卡文字與 append-only 都在寫入前把關', async t => {
  const cases = [
    ['缺裁示', f => { f.args.splice(f.args.indexOf('--owner-ruling'), 2) }],
    ['錯 SHA', f => { f.args[f.args.indexOf('--card-sha256') + 1] = '0'.repeat(64) }],
    ['官方不存在', f => { f.json('roster.json', { episode: 'EP66', calls: [{ code: '9999', name: 'Fake', order: 1 }] }) }],
    ['空名單', f => { f.json('roster.json', { episode: 'EP66', calls: [] }) }],
    ['重複名單', f => { f.json('roster.json', { episode: 'EP66', calls: [...f.calls, { ...f.calls[0], order: 2 }] }) }],
    ['錯排序', f => { f.json('roster.json', { episode: 'EP66', calls: [{ ...f.calls[0], order: 2 }] }) }],
    ['卡上沒出現', f => { f.json('roster.json', { episode: 'EP66', calls: [{ code: '4979', name: '華星光', order: 1 }] }) }],
    ['非官方清單', f => { f.json('official.json', { sources: [{ market: 'twse', url: 'https://example.com/list', rows: [] }] }) }],
    ['force', f => { f.args.push('--force') }],
  ]
  for (const [name, mutate] of cases) await t.test(name, st => {
    const f = fixture(st); mutate(f)
    assert.notEqual(f.run('freeze').status, 0)
    assert.equal(fs.existsSync(f.snapshot), false)
  })
  await t.test('已入帳不重寫', st => {
    const f = fixture(st)
    assert.equal(f.run('freeze').status, 0)
    const before = fs.readFileSync(f.snapshot)
    assert.equal(f.run('freeze').status, 0)
    assert.deepEqual(fs.readFileSync(f.snapshot), before)
    f.json('roster.json', { episode: 'EP66', calls: [{ ...f.calls[0], name: 'foreign' }] })
    assert.notEqual(f.run('freeze').status, 0)
  })
})

test('官方價格年份、來源、缺檔與非法數值不符，拒絕整批開獎且不改名單', async t => {
  const cases = [
    ['去年', p => { p.quotes[0].payload.date = '20251022' }],
    ['非官方', p => { p.quotes[0].url = p.quotes[0].url.replace('www.twse.com.tw', 'example.com') }],
    ['缺價格', p => { p.quotes[0].payload.tables.pop() }],
    ['零價格', p => { p.quotes[0].payload.tables[1].data[0][2] = 0 }],
    ['非有限', p => { p.quotes[0].payload.tables[1].data[0][2] = 'Infinity' }],
    ['錯 URL 日期', p => { p.quotes[0].url = p.quotes[0].url.replace('20261022', '20251022') }],
  ]
  for (const [name, mutate] of cases) await t.test(name, st => {
    const f = fixture(st)
    fs.mkdirSync(path.join(f.root, 'ep68'))
    assert.equal(f.run('freeze').status, 0)
    const before = fs.readFileSync(f.snapshot)
    const packet = pricePacket(); mutate(packet); f.json('prices.json', packet)
    const settled = f.run('freeze', ['--source', 'owner-ruled-card', '--settle', '--official-prices', path.join(f.root, 'prices.json'), '--card-grade-declaration', path.join(f.root, 'CARD.md')])
    assert.notEqual(settled.status, 0)
    assert.equal(fs.existsSync(path.join(f.root, 'ep68/scoring-population.json')), false)
    assert.deepEqual(fs.readFileSync(f.snapshot), before)
  })
})

 test('verifier 路由必須明示來源，snapshot 可編輯 source 不能選路', t => {
  const f = fixture(t)
  assert.equal(f.run('freeze').status, 0)
  const r = f.run('verify', [])
  assert.notEqual(r.status, 0, r.stdout)
  assert.doesNotMatch(r.stdout, /PASS.*owner-ruled-card/u)
})

test('HTML 缺卡面代號時 manifest 不能代證', t => {
  const f = fixture(t)
  fs.writeFileSync(path.join(f.root, 'card.html'), '<section data-role="quadrants">no stock</section>')
  const hash = sha(fs.readFileSync(path.join(f.root, 'card.html')))
  f.args[f.args.indexOf('--card-sha256') + 1] = hash
  f.json('manifest.json', { episode: 'EP66', card_sha256: hash, calls: f.calls })
  const r = f.run('freeze', [...f.args, '--manifest', path.join(f.root, 'manifest.json')])
  assert.notEqual(r.status, 0)
  assert.match(r.stderr, /卡面|q-stock/u)
})

test('PNG 缺獨立 reviewer attestation 時 manifest 和 SHA 不足以入帳', t => {
  const f = fixture(t)
  const png = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000b49444154789c636000020000050001a5f645400000000049454e44ae426082', 'hex')
  fs.writeFileSync(path.join(f.root, 'card.png'), png)
  f.json('manifest.json', { episode: 'EP66', card_sha256: sha(png), calls: f.calls })
  const args = [...f.args]
  args[args.indexOf('--card') + 1] = path.join(f.root, 'card.png')
  args[args.indexOf('--card-sha256') + 1] = sha(png)
  args.push('--manifest', path.join(f.root, 'manifest.json'))
  const r = f.run('freeze', args)
  assert.notEqual(r.status, 0)
  assert.match(r.stderr, /attestation/u)
})

test('官方清單拒絕只有 URL 和 rows 的本機自填檔', t => {
  const f = fixture(t)
  const list = read(path.join(f.root, 'official.json'))
  list.sources.forEach(source => { delete source.fetch_receipt_base64; delete source.fetch_receipt_sha256; source.rows = [{ 公司代號: '6902' }] })
  f.json('official.json', list)
  const r = f.run('freeze')
  assert.notEqual(r.status, 0)
  assert.match(r.stderr, /fetch 收據/u)
})

test('forecast role 額外可見代號和 q-stock 象限／順序／q-peer 漂移均拒絕', async t => {
  for (const [name, mutate] of [
    ['inline ticker', h => h.replace('</article>', '<p>另看 <span>49</span><span>79</span></p></article>')],
    ['quadrant', h => h.replace('data-quadrant="2"', 'data-quadrant="3"')],
    ['q-peer', h => h.replace('</article>', '<div class="q-peer" data-stock-code="6902">GOGOLOOK 6902</div></article>')],
  ]) await t.test(name, st => {
    const f = fixture(st)
    const card = mutate(fs.readFileSync(path.join(f.root, 'card.html'), 'utf8'))
    fs.writeFileSync(path.join(f.root, 'card.html'), card)
    f.args[f.args.indexOf('--card-sha256') + 1] = sha(card)
    const r = f.run('freeze')
    assert.notEqual(r.status, 0, r.stdout)
    assert.match(r.stderr, /forecast role|q-stock|q-peer/u)
  })
})

test('錄音截止特例由明確 ruling 輸入而非集號決定，registry／closure 驗證', t => {
  const f = fixture(t, 'ep68')
  f.json('cutoff.json', { ruling_id: 'R075', episode: 'EP68', reveal_episode: 'EP70', cutoff_offset_days: -1, source: 'recording cutoff' })
  const r = f.run('freeze', [...f.args, '--recording-window-ruling', path.join(f.root, 'cutoff.json')])
  assert.equal(r.status, 0, r.stderr)
  assert.equal(read(f.snapshot).recording_close_window.end, '2026-11-05')
})

test('EP66 判定逐字沿錄音卡②而非用 quadrant 重算，保留原件 SHA', t => {
  const f = fixture(t)
  const recorded = read(path.join(f.root, 'recorded.json'))
  recorded.items[0].verdict = '平手'
  fs.writeFileSync(path.join(f.root, 'recorded-card.html'), '<section data-role="reveal"><table><tr><td>GOGOLOOK 6902</td><td class="verdict">平手</td></tr></table></section>')
  recorded.reveal_card.sha256 = sha(fs.readFileSync(recorded.reveal_card.file))
  f.json('recorded.json', recorded)
  fs.mkdirSync(path.join(f.root, 'ep68'))
  f.json('prices.json', pricePacket())
  assert.equal(f.run('freeze').status, 0)
  const r = f.run('freeze', ['--source', 'owner-ruled-card', '--settle', '--official-prices', path.join(f.root, 'prices.json'), '--card-grade-declaration', path.join(f.root, 'CARD.md')])
  assert.equal(r.status, 0, r.stderr)
  const pop = read(path.join(f.root, 'ep68/scoring-population.json'))
  assert.equal(pop.items[0].verdict, '平手')
  assert.equal(pop.items[0].verdict_source, 'recorded')
  assert.equal(pop.recorded_evidence.recording_sha256, recorded.recording.sha256)
  assert.equal(pop.recorded_evidence.reveal_card_sha256, recorded.reveal_card.sha256)
})

test('錄音開獎輸出通過既有 check-scoring-population card-first 母體門', t => {
  const f = fixture(t)
  fs.mkdirSync(path.join(f.root, 'ep68'))
  f.json('prices.json', pricePacket())
  assert.equal(f.run('freeze').status, 0)
  const settled = f.run('freeze', ['--source', 'owner-ruled-card', '--settle', '--official-prices', path.join(f.root, 'prices.json'), '--card-grade-declaration', path.join(f.root, 'CARD.md')])
  assert.equal(settled.status, 0, settled.stderr)
  const r = spawnSync(process.execPath, [path.join(f.root, 'tools/check-scoring-population.mjs'), path.join(f.root, 'ep68/scoring-population.json')], { encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr)
  assert.match(r.stdout, /PASS: 1 items/u)
})

test('freeze 中斷後同命令可續跑，重跑不重寫 canonical 或 history', t => {
  const f = fixture(t)
  // A directory at the canonical destination models a blocked final rename.
  fs.mkdirSync(f.snapshot)
  const first = f.run('freeze')
  assert.notEqual(first.status, 0)
  fs.rmdirSync(f.snapshot)
  const resumed = f.run('freeze')
  assert.equal(resumed.status, 0, resumed.stderr)
  const before = fs.readFileSync(f.snapshot)
  const history = fs.readFileSync(path.join(f.root, 'tools/biaotai-history.json'))
  const again = f.run('freeze')
  assert.equal(again.status, 0, again.stderr)
  assert.deepEqual(fs.readFileSync(f.snapshot), before)
  assert.deepEqual(fs.readFileSync(path.join(f.root, 'tools/biaotai-history.json')), history)
})

test('settle 寫到一半重跑可恢復，不能留下永久拒絕重試的半帳', t => {
  const f = fixture(t)
  fs.mkdirSync(path.join(f.root, 'ep68'))
  f.json('prices.json', pricePacket())
  assert.equal(f.run('freeze').status, 0)
  const target = path.join(f.root, 'ep68/scoring-population.json')
  fs.mkdirSync(target)
  const args = ['--source', 'owner-ruled-card', '--settle', '--official-prices', path.join(f.root, 'prices.json'), '--card-grade-declaration', path.join(f.root, 'CARD.md')]
  assert.notEqual(f.run('freeze', args).status, 0)
  fs.rmdirSync(target)
  const resumed = f.run('freeze', args)
  assert.equal(resumed.status, 0, resumed.stderr)
  assert.equal(f.run('verify', ['--source', 'owner-ruled-card']).status, 0)
  assert.equal(f.run('freeze', args).status, 0)
})

function prospective(f) {
  const args = [...f.args]
  args[args.indexOf('--verdict-source') + 1] = 'contract'
  args.splice(args.indexOf('--recorded-verdicts'), 2)
  f.json('scan-roster.json', { episode: 'EP68', expressed_ranking: [{ stock_id: '6902', name: 'GOGOLOOK' }], flow_out_ranking: [], divergence_ranking: [] })
  f.json('profiles.json', { profile_snapshots: { 'quadrants-v2.q2-no-chase@2': { direction: 'two_stage_no_chase', stage_b_threshold: { metric: 'excess_return_vs_taiex_total_return_pp', hit: 'excess <= 0', miss: 'excess > 0', partial: '無平手帶' } } }, large_hit_rule: 'hit 且 |excess| >= 10pp → 大中' })
  args.push('--scan-roster', path.join(f.root, 'scan-roster.json'))
  return args
}

function ep82Contract(t) {
  const f = fixture(t, 'ep82')
  const args = prospective(f)
  f.json('scan-roster.json', { ...read(path.join(f.root, 'scan-roster.json')), episode: 'EP82' })
  f.json('episode-registry.json', { episodes: {
    ep82: { episode: 82, slot_type: 'fri', air_date: '2026-12-18' },
    ep84: { episode: 84, slot_type: 'fri', air_date: '2026-12-25' },
  } })
  fs.writeFileSync(path.join(f.root, 'test-clock.mjs'), fs.readFileSync(path.join(f.root, 'test-clock.mjs'), 'utf8')
    .replaceAll('2026-10-31T11:00:00Z', '2026-12-18T11:00:00Z'))
  const result = f.run('freeze', args)
  assert.equal(result.status, 0, result.stderr)
  return f
}

// 重建舊版凍結資料的測試副本。原件、兩份契約副本、快照與 history 都須互相對得上。
function legacyWindowFixture(f, window) {
  const snapshot = read(f.snapshot)
  delete snapshot.window_calendar_version
  Object.assign(snapshot.window, window)
  if (window.end) snapshot.recording_close_window.end = window.end
  const encode = value => JSON.stringify(value, null, 2) + '\n'
  for (const ref of snapshot.source_refs) {
    if (!['forecast-contracts.json', 'frozen-calls.json'].includes(path.basename(ref.path))) continue
    const file = path.join(f.root, ref.path)
    const bytes = encode({ ...read(file), window: { ...read(file).window, ...window } })
    fs.writeFileSync(file, bytes)
    fs.writeFileSync(path.join(path.dirname(f.snapshot), path.basename(file)), bytes)
    ref.sha256 = sha(bytes)
  }
  fs.writeFileSync(f.snapshot, encode(snapshot))
  const history = read(path.join(f.root, 'tools/biaotai-history.json'))
  history.owner_ruled_cards[0].snapshot_sha256 = sha(encode(snapshot))
  f.json('tools/biaotai-history.json', history)
}

test('JP-59 EP82 舊凍結照 12/25 驗證，不能改動快照', t => {
  const f = ep82Contract(t)
  legacyWindowFixture(f, { end: '2026-12-25' })
  const before = fs.readFileSync(f.snapshot)
  const verified = f.run('verify', ['--source', 'owner-ruled-card'])
  assert.equal(verified.status, 0, verified.stderr)
  assert.deepEqual(fs.readFileSync(f.snapshot), before)
})

test('JP-59 EP82 新凍結明記日曆版本並依休市表截止 12/24', t => {
  const f = ep82Contract(t)
  const snapshot = read(f.snapshot)
  assert.equal(snapshot.window.end, '2026-12-24')
  assert.equal(snapshot.recording_close_window.end, '2026-12-24')
  assert.equal(snapshot.window_calendar_version, 'market-closure-v2')
  const verified = f.run('verify', ['--source', 'owner-ruled-card'])
  assert.equal(verified.status, 0, verified.stderr)
  snapshot.window.end = '2026-12-25'
  fs.writeFileSync(f.snapshot, JSON.stringify(snapshot))
  assert.notEqual(f.run('verify', ['--source', 'owner-ruled-card']).status, 0)
})

test('JP-59 同集 R075 與主線發行各自驗證，舊週仍檢查 hybrid', t => {
  for (const [episode, air_date] of [['ep68', '2026-10-30'], ['ep84', '2026-12-25']]) {
    const f = fixture(t, episode)
    const args = prospective(f)
    const roster = read(path.join(f.root, 'scan-roster.json'))
    f.json('scan-roster.json', { ...roster, episode: episode.toUpperCase() })
    f.json('episode-registry.json', { episodes: { [episode]: { episode: Number(episode.slice(2)), slot_type: 'fri', air_date } } })
    f.json(episode + '/research-mainline-shadow-issuance.json', { simulation: true })
    const frozen = f.run('freeze', args)
    assert.equal(frozen.status, 0, frozen.stderr)
    const check = () => spawnSync(process.execPath, [path.join(f.root, 'tools/check-forecast-contracts.mjs'), episode], { encoding: 'utf8' })
    const result = check()
    if (episode === 'ep68') {
      assert.notEqual(result.status, 0)
      assert.match(result.stderr, /hybrid_selection_authority/)
    } else {
      assert.equal(result.status, 0, result.stderr)
      assert.deepEqual(read(path.join(f.root, episode, 'forecast-contracts.json')).window, { start: '2026-12-28', end: '2026-12-31' })
      fs.writeFileSync(f.snapshot, JSON.stringify({ ...read(f.snapshot), source: 'legacy' }))
      assert.match(check().stderr, /hybrid_selection_authority/)
    }
  }
})

test('EP68 開盤前依 scan-roster 與既有 profile 凍結 typed contracts，checker exact 通過', t => {
  const f = fixture(t, 'ep68')
  const args = prospective(f)
  const r = f.run('freeze', args)
  assert.equal(r.status, 0, r.stderr)
  assert.ok(fs.existsSync(path.join(f.root, 'ep68/forecast-contracts.json')), 'freeze 必須交 typed contracts')
  const pack = read(path.join(f.root, 'ep68/forecast-contracts.json'))
  assert.deepEqual(pack.window, { start: '2026-11-02', end: '2026-11-06' })
  assert.deepEqual(pack.contracts, [{ call_id: 'EP68-6902', contract_profile: 'quadrants-v2.q2-no-chase@2' }])
  assert.ok(Date.parse(pack.frozen_at) < Date.parse('2026-11-02T09:00:00+08:00'))
  const checked = spawnSync(process.execPath, [path.join(f.root, 'tools/check-forecast-contracts.mjs'), 'ep68'], { encoding: 'utf8' })
  assert.equal(checked.status, 0, checked.stderr)
  assert.equal(f.run('verify', ['--source', 'owner-ruled-card']).status, 0)
  pack.profile_snapshots['quadrants-v2.q2-no-chase@2'].stage_b_threshold.hit = 'excess <= 999'
  f.json('ep68/forecast-contracts.json', pack)
  const tampered = f.run('verify', ['--source', 'owner-ruled-card'])
  assert.notEqual(tampered.status, 0)
  assert.match(tampered.stderr, /契約|contract/u)
})

test('EP68 契約不接受逾開盤凍結或 scan-roster 母體漂移', async t => {
  for (const late of [true, false]) await t.test(late ? 'late' : 'roster drift', st => {
    const f = fixture(st, 'ep68')
    const args = prospective(f)
    if (late) f.json('episode-registry.json', { episodes: { ep68: { episode: 68, slot_type: 'fri', air_date: '2026-10-23' } } })
    else f.json('scan-roster.json', { episode: 'EP68', expressed_ranking: [], flow_out_ranking: [], divergence_ranking: [] })
    const r = f.run('freeze', args)
    assert.notEqual(r.status, 0)
    assert.match(r.stderr, late ? /開盤前/u : /scan-roster/u)
    assert.equal(fs.existsSync(f.snapshot), false)
  })
})

test('settle 必須先過真 scoring gate，不可寫出既有 consumer 無法驗證的卡證據', t => {
  const f = fixture(t)
  const card = fs.readFileSync(path.join(f.root, 'card.html'), 'utf8').replace('data-role="quadrants"', "data-role='quadrants'")
  fs.writeFileSync(path.join(f.root, 'card.html'), card)
  f.args[f.args.indexOf('--card-sha256') + 1] = sha(card)
  fs.mkdirSync(path.join(f.root, 'ep68'))
  f.json('prices.json', pricePacket())
  assert.equal(f.run('freeze').status, 0)
  const r = f.run('freeze', ['--source', 'owner-ruled-card', '--settle', '--official-prices', path.join(f.root, 'prices.json'), '--card-grade-declaration', path.join(f.root, 'CARD.md')])
  assert.notEqual(r.status, 0)
  assert.match(r.stderr, /scoring.*gate/u)
  assert.equal(fs.existsSync(path.join(f.root, 'ep68/scoring-population.json')), false)
})

// A live canonical registry/closure change must invalidate the old derived window.
test('verify 回頭核 canonical registry，拒絕來源集／下集日期漂移', async t => {
  for (const source of [true, false]) await t.test(source ? 'issuance' : 'reveal', st => {
    const f = fixture(st)
    assert.equal(f.run('freeze').status, 0)
    const registry = read(path.join(f.root, 'episode-registry.json'))
    registry.episodes[source ? 'ep66' : 'ep68'].air_date = source ? '2026-10-16' : '2026-11-06'
    f.json('episode-registry.json', registry)
    const r = f.run('verify', ['--source', 'owner-ruled-card'])
    assert.notEqual(r.status, 0, r.stdout)
    assert.match(r.stderr, /canonical|registry/u)
  })
})

test('verify 用現行 market-closure 重驗封存窗', t => {
  const f = fixture(t)
  assert.equal(f.run('freeze').status, 0)
  const file = path.join(f.root, 'tools/lib/market-closure.mjs')
  fs.appendFileSync(file, '\nCLOSED_AIR_DATES["2026-10-30"] = { last_complete_session: "2026-10-29" }\n')
  // Replace the immutable declaration as a synthetic new revision of canonical closure.
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('const CLOSED_AIR_DATES = Object.freeze({', 'const CLOSED_AIR_DATES = ({'))
  const r = f.run('verify', ['--source', 'owner-ruled-card'])
  assert.notEqual(r.status, 0)
  assert.match(r.stderr, /registry|closure/u)
})

test('卡②只按代號欄 exact 找列，不把其他列價格或張數當代號', t => {
  const f = fixture(t)
  const file = path.join(f.root, 'recorded-card.html')
  fs.writeFileSync(file, '<section data-role="reveal"><table><tr><td>GOGOLOOK 6902</td><td>100</td><td class="verdict">中</td></tr><tr><td>他股 4979</td><td>6902</td><td class="verdict">失準</td></tr></table></section>')
  const packet = read(path.join(f.root, 'recorded.json')); packet.reveal_card.sha256 = sha(fs.readFileSync(file)); f.json('recorded.json', packet)
  const r = f.run('freeze')
  assert.equal(r.status, 0, r.stderr)
})

test('卡②拒絕代號只出現在價格欄或其他代號的 substring', async t => {
  for (const cell of ['16902', '4979']) await t.test(cell, st => {
    const f = fixture(st)
    const file = path.join(f.root, 'recorded-card.html')
    fs.writeFileSync(file, `<section data-role="reveal"><table><tr><td>GOGOLOOK ${cell}</td><td>6902</td><td class="verdict">中</td></tr></table></section>`)
    const packet = read(path.join(f.root, 'recorded.json')); packet.reveal_card.sha256 = sha(fs.readFileSync(file)); f.json('recorded.json', packet)
    const r = f.run('freeze'); assert.notEqual(r.status, 0); assert.match(r.stderr, /卡②/u)
  })
})

test('契約 profile 只讀 repo 來源並綁 SHA，不接受 operator 自帶覆寫', t => {
  const f = fixture(t, 'ep68')
  const args = prospective(f)
  args.push('--contract-profiles', path.join(f.root, 'profiles.json'))
  const r = f.run('freeze', args)
  assert.notEqual(r.status, 0, 'operator profile override must fail')
  assert.match(r.stderr, /repo|contract-profiles/u)
  args.splice(args.indexOf('--contract-profiles'), 2)
  const frozen = f.run('freeze', args)
  assert.equal(frozen.status, 0, frozen.stderr)
  const pack = read(path.join(f.root, 'ep68/forecast-contracts.json'))
  assert.match(pack.profile_source.path, /^tools\/lib\//u)
  assert.equal(pack.profile_source.sha256, sha(fs.readFileSync(path.join(f.root, pack.profile_source.path))))
  assert.equal(pack.profile_snapshots['quadrants-v2.q2-no-chase@2'].stage_b_threshold.hit, 'excess <= 0')
})

test('開盤後匯入事前凍結契約保留 exact bytes，不能重新產生或換 SHA', t => {
  const original = fixture(t, 'ep68')
  assert.equal(original.run('freeze', prospective(original)).status, 0)
  const file = path.join(original.root, 'ep68/forecast-contracts.json')
  const bytes = fs.readFileSync(file)
  const imported = fixture(t, 'ep68')
  fs.writeFileSync(path.join(imported.root, 'test-clock.mjs'), `const D=Date;globalThis.Date=class extends D{constructor(...a){super(...(a.length?a:['2026-11-03T10:00:00Z']))}static now(){return new D('2026-11-03T10:00:00Z').valueOf()}}`)
  const args = [...prospective(imported), '--frozen-contracts', file, '--frozen-contracts-sha256', sha(bytes)]
  const r = imported.run('freeze', args)
  assert.equal(r.status, 0, r.stderr)
  assert.deepEqual(fs.readFileSync(path.join(imported.root, 'ep68/forecast-contracts.json')), bytes)
  assert.equal(imported.run('verify', ['--source', 'owner-ruled-card']).status, 0)
  const wrong = fixture(t, 'ep68')
  const rejected = wrong.run('freeze', [...prospective(wrong), '--frozen-contracts', file, '--frozen-contracts-sha256', '0'.repeat(64)])
  assert.notEqual(rejected.status, 0)
  assert.match(rejected.stderr, /SHA/u)
})

// Synthetic transport for the real official-data producer; no network or future market claims.
async function prepareContractReveal(f, { ep = 'ep68', reveal = 'ep70', source = ep, air = '2026-10-30', revealAir = '2026-11-06', last = revealAir } = {}) {
  const { collectRevealScan } = await import('./collect-reveal-scan.mjs')
  const snapshot = read(f.snapshot), number = Number(ep.slice(2))
  const [start, end] = [air, last].map(day => day.replaceAll('-', ''))
  fs.mkdirSync(path.join(f.root, reveal))
  f.json('episode-registry.json', { schema_version: 1, active_episode: reveal, episodes: {
    [ep]: { episode: number, slot_type: 'fri', weekday: 'fri', air_date: air, previous_published_episode: `ep${number - 1}`, status: 'published', exception: null },
    [reveal]: { episode: number + 2, slot_type: 'fri', weekday: 'fri', air_date: revealAir, previous_published_episode: ep, status: 'in_production', exception: null },
  } })
  for (const [tool, argv] of [
    ['prepare-reveal-inputs.mjs', ['--episode', reveal, '--source', source, '--price-start', air, '--write']],
    ['init-reveal-adjudication.mjs', [reveal]],
  ]) {
    const prepared = spawnSync(process.execPath, [path.join(f.root, 'tools', tool), ...argv], { encoding: 'utf8' })
    assert.equal(prepared.status, 0, `${tool}: ${prepared.stderr}`)
  }
  const rawDir = path.join(f.root, 'data/raw'); fs.mkdirSync(rawDir, { recursive: true })
  const fetcher = async rawUrl => {
    const u = new URL(rawUrl), date = u.searchParams.get('date')?.replaceAll('/', '')
    let body
    if (u.pathname.endsWith('/MI_INDEX')) body = { stat: 'OK', date, tables: u.searchParams.get('type') === 'IND' ? [{ title: '報酬指數(臺灣證券交易所)', fields: ['報酬指數', '收盤指數'], data: [['發行量加權股價報酬指數', date === end ? 1010 : 1000]] }] : [{ title: '每日收盤行情', fields: ['證券代號', '證券名稱', '收盤價'], data: snapshot.calls.filter(c => c.market === 'twse').map(c => [c.code, c.name, date === end ? (c.code === '6805' ? 106 : c.code === '2355' ? 111 : 96) : 100]).concat([['9998', 'fixture上市', 100]]) }] }
    else if (u.pathname.endsWith('/dailyQuotes')) body = { stat: 'ok', date, tables: [{ title: '上櫃股票行情', fields: ['代號', '名稱', '收盤'], data: snapshot.calls.filter(c => c.market === 'tpex').map(c => [c.code, c.name, date === end ? 96 : 100]).concat([['9999', 'fixture上櫃', 100]]) }] }
    else if (u.pathname.endsWith('/TWT49U')) body = { stat: '很抱歉，沒有符合條件的資料!', strDate: start, endDate: end, data: [] }
    else if (u.pathname.endsWith('/tpex_exright_prepost')) body = [{ ExRrightsExDividendDate: '1150101', SecuritiesCompanyCode: '9999' }]
    else if (u.pathname.endsWith('/tpex_spendi_history')) body = [{ SecuritiesCompanyCode: '9999', DateOfSuspendedTrading: '1150101', DateOfResumedTrading: '1150102' }]
    else if (/\/(TWTAUU|TWTB8U)$/u.test(u.pathname)) body = { stat: 'OK', title: u.pathname.endsWith('TWTAUU') ? '減資' : '變更股票面額', strDate: u.searchParams.get('startDate'), endDate: u.searchParams.get('endDate'), params: { action: u.pathname.split('/').at(-1), ...Object.fromEntries(u.searchParams) }, fields: ['恢復買賣日期', '股票代號'], data: [] }
    else throw new Error(`unexpected fixture request ${rawUrl}`)
    const raw = JSON.stringify(body), hash = sha(raw)
    fs.writeFileSync(path.join(rawDir, `${hash}.json`), raw)
    return { json: body, raw_sha256: hash }
  }
  f.json(`${reveal}/reveal-scan-contract.json`, await collectRevealScan({ episodeArg: reveal, podcastDir: f.root, fetcher }))
  fs.writeFileSync(path.join(f.root, 'test-clock.mjs'), `const D=Date;globalThis.Date=class extends D{constructor(...a){super(...(a.length?a:['${revealAir}T10:00:00Z']))}static now(){return new D('${revealAir}T10:00:00Z').valueOf()}}`)
}

// 假集數、假代號：12-18 發的卡，下一個週五 12-25 休市。
const holidayReveal = { ep: 'ep902', reveal: 'ep904', source: 'previous-window', air: '2026-12-18', revealAir: '2026-12-25', last: '2026-12-24' }
function holidayCard(t) {
  const f = fixture(t, 'ep902')
  f.json('roster.json', { episode: 'EP902', calls: [{ code: '9990', name: '假股甲', order: 1, quadrant: 2 }] })
  const official = read(path.join(f.root, 'official.json')), twse = official.sources.find(row => row.market === 'twse')
  const rows = Buffer.from(JSON.stringify([{ 公司代號: '9990', 公司簡稱: '假股甲' }])).toString('base64')
  const receipt = JSON.stringify({ status: 200, final_url: twse.url, body_base64: rows })
  Object.assign(twse, { fetch_receipt_base64: Buffer.from(receipt).toString('base64'), fetch_receipt_sha256: sha(receipt) })
  f.json('official.json', official)
  const html = '<section data-role="quadrants"><article data-quadrant="2"><div class="q-stock" data-stock-code="9990">假股甲 9990</div></article></section>'
  fs.writeFileSync(path.join(f.root, 'card.html'), html)
  const args = prospective(f)
  args[args.indexOf('--card-sha256') + 1] = sha(html)
  f.json('scan-roster.json', { episode: 'EP902', expressed_ranking: [{ stock_id: '9990', name: '假股甲' }], flow_out_ranking: [], divergence_ranking: [] })
  f.json('episode-registry.json', { episodes: {
    ep902: { episode: 902, slot_type: 'fri', air_date: '2026-12-18' },
    ep904: { episode: 904, slot_type: 'fri', air_date: '2026-12-25' },
  } })
  const clock = path.join(f.root, 'test-clock.mjs')
  fs.writeFileSync(clock, fs.readFileSync(clock, 'utf8').replaceAll('2026-10-31T11:00:00Z', '2026-12-18T11:00:00Z'))
  const frozen = f.run('freeze', args)
  assert.equal(frozen.status, 0, frozen.stderr)
  return f
}

test('休市日登記前凍的圖卡用最後完整交易日開獎：錄音關卡、結算、重驗都過，快照不動', async t => {
  const { checkResearchMainlineRevealState } = await import('./check-research-mainline-strategy.mjs')
  for (const window of [{ end: '2026-12-25' }, null]) {
    const f = holidayCard(t)
    if (window) legacyWindowFixture(f, window)
    const before = fs.readFileSync(f.snapshot)
    assert.equal(read(f.snapshot).window.end, window ? '2026-12-25' : '2026-12-24')
    await prepareContractReveal(f, holidayReveal)
    assert.equal(checkResearchMainlineRevealState(f.root, 'ep904').settlement_status, 'NOT_APPLICABLE_OWNER_TYPED')
    const settled = f.run('freeze', ['--source', 'owner-ruled-card', '--settle'])
    assert.equal(settled.status, 0, settled.stderr)
    const [item] = read(path.join(f.root, 'ep904/scoring-population.json')).items
    assert.deepEqual([item.verdict, item.excess_pp], ['中', -5])
    const verified = f.run('verify', ['--source', 'owner-ruled-card'])
    assert.equal(verified.status, 0, verified.stderr)
    assert.deepEqual(fs.readFileSync(f.snapshot), before)
  }
})

test('休市日登記前凍的圖卡：鎖的窗尾寫回休市日，或兩份卡檔窗尾不同，照樣擋', async t => {
  const { checkResearchMainlineRevealState } = await import('./check-research-mainline-strategy.mjs')
  const f = holidayCard(t)
  legacyWindowFixture(f, { end: '2026-12-25' })
  await prepareContractReveal(f, holidayReveal)
  const file = name => path.join(f.root, name)
  const lock = read(file('ep904/definition-lock.json'))
  f.json('ep904/definition-lock.json', { ...lock, evaluation_window: { ...lock.evaluation_window, end: '2026-12-25' } })
  assert.throws(() => checkResearchMainlineRevealState(f.root, 'ep904'), /reveal window 與source snapshot 不一致/)
  const settled = f.run('freeze', ['--source', 'owner-ruled-card', '--settle'])
  assert.notEqual(settled.status, 0); assert.match(settled.stderr, /來源／窗口不符/)
  const contracts = read(file('ep902/forecast-contracts.json'))
  f.json('ep902/forecast-contracts.json', { ...contracts, window: { ...contracts.window, end: '2026-12-24' } })
  lock.scoring_population.source_contract_snapshot.sha256 = sha(fs.readFileSync(file('ep902/forecast-contracts.json')))
  f.json('ep904/definition-lock.json', lock)
  assert.throws(() => checkResearchMainlineRevealState(f.root, 'ep904'), /reveal window 與source snapshot 不一致/)
})

test('EP70 從凍結契約與真 producer 的同組測試價格走 compute-verdicts，可逐 byte 重現', async t => {
  const f = fixture(t, 'ep68')
  assert.equal(f.run('freeze', prospective(f)).status, 0)
  await prepareContractReveal(f)
  const args = ['--source', 'owner-ruled-card', '--settle']
  const r = f.run('freeze', args)
  assert.equal(r.status, 0, r.stderr)
  const scoring = read(path.join(f.root, 'ep70/scoring-population.json'))
  assert.equal(scoring.items[0].verdict, '中')
  assert.equal(scoring.items[0].contract_profile, 'quadrants-v2.q2-no-chase@2')
  assert.equal(scoring.items[0].excess_pp, -5)
  assert.equal(scoring.verdict_provenance.source_contracts, 'ep68/forecast-contracts.json')
  assert.equal(read(path.join(f.root, 'ep70/verdicts.computed.json')).results[0].verdict, '中')
  assert.equal(f.run('verify', ['--source', 'owner-ruled-card']).status, 0)
  const before = fs.readFileSync(path.join(f.root, 'ep70/scoring-population.json'))
  assert.equal(f.run('freeze', args).status, 0)
  assert.deepEqual(fs.readFileSync(path.join(f.root, 'ep70/scoring-population.json')), before)
  const compute = spawnSync(process.execPath, [path.join(f.root, 'tools/compute-verdicts.mjs'), 'ep70', '--write'], { encoding: 'utf8' })
  assert.equal(compute.status, 0, compute.stderr)
  assert.deepEqual(fs.readFileSync(path.join(f.root, 'ep70/scoring-population.json')), before)
})

test('JP-76 contract 模式結算帶 --card-grade-declaration 報錯停下，不寫任何檔', t => {
  const f = fixture(t, 'ep68')
  assert.equal(f.run('freeze', prospective(f)).status, 0)
  const card = path.join(f.root, 'CARD.md')
  for (const extra of [['--card-grade-declaration', card], [`--card-grade-declaration=${card}`]]) {
    const r = f.run('freeze', ['--source', 'owner-ruled-card', '--settle', ...extra])
    assert.equal(r.status, 2, r.stdout || r.stderr)
    assert.match(r.stderr, /contract.*--card-grade-declaration/u)
    for (const target of ['ep70/scoring-population.json', 'ep70/verdicts.computed.json', 'ep68/owner-ruled-result.json', 'ep68/owner-ruled-card/card-grade-declaration.md']) {
      assert.equal(fs.existsSync(path.join(f.root, target)), false, target)
    }
  }
})

test('EP70 拒絕解鎖來源契約、事後改尺及缺官方 raw，不改凍結 bytes', async t => {
  const f = fixture(t, 'ep68')
  assert.equal(f.run('freeze', prospective(f)).status, 0)
  await prepareContractReveal(f)
  const bytes = fs.readFileSync(path.join(f.root, 'ep68/forecast-contracts.json'))
  const lock = read(path.join(f.root, 'ep70/definition-lock.json'))
  lock.scoring_population.source_contract_snapshot.sha256 = '0'.repeat(64)
  f.json('ep70/definition-lock.json', lock)
  let r = f.run('freeze', ['--source', 'owner-ruled-card', '--settle'])
  assert.notEqual(r.status, 0); assert.match(r.stderr, /contract|契約|pin/u)
  lock.scoring_population.source_contract_snapshot.sha256 = sha(bytes); f.json('ep70/definition-lock.json', lock)
  const adjudication = read(path.join(f.root, 'ep70/reveal-adjudication.json'))
  adjudication.post_result_adjudication = { source_episode: 'EP68' }; f.json('ep70/reveal-adjudication.json', adjudication)
  r = f.run('freeze', ['--source', 'owner-ruled-card', '--settle'])
  assert.notEqual(r.status, 0); assert.match(r.stderr, /事後|adjudication/u)
  adjudication.post_result_adjudication = null; f.json('ep70/reveal-adjudication.json', adjudication)
  fs.rmSync(path.join(f.root, 'data/raw'), { recursive: true })
  r = f.run('freeze', ['--source', 'owner-ruled-card', '--settle'])
  assert.notEqual(r.status, 0); assert.match(r.stderr, /raw/u)
  assert.equal(fs.existsSync(path.join(f.root, 'ep70/scoring-population.json')), false)
  assert.deepEqual(fs.readFileSync(path.join(f.root, 'ep68/forecast-contracts.json')), bytes)
})


test('EP68 三檔同樣契約與價格：Q3 中、Q4 平手／失準，兩次 compute 輸出 exact', async t => {
  const f = fixture(t, 'ep68')
  const calls = [{ code: '4979', name: '華星光', order: 1, quadrant: 3 }, { code: '6805', name: '富世達', order: 2, quadrant: 4 }, { code: '2355', name: '敬鵬', order: 3, quadrant: 4 }]
  f.json('roster.json', { episode: 'EP68', calls })
  const official = read(path.join(f.root, 'official.json'))
  for (const source of official.sources) {
    const rows = source.market === 'twse' ? calls.slice(1).map(c => ({ 公司代號: c.code, 公司簡稱: c.name })) : [{ SecuritiesCompanyCode: '4979', CompanyName: '華星光' }]
    const bytes = JSON.stringify({ status: 200, final_url: source.url, body_base64: Buffer.from(JSON.stringify(rows)).toString('base64') })
    source.fetch_receipt_base64 = Buffer.from(bytes).toString('base64'); source.fetch_receipt_sha256 = sha(bytes)
  }
  f.json('official.json', official)
  const html = '<section data-role="quadrants">' + calls.map(c => `<article data-quadrant="${c.quadrant}"><div class="q-stock" data-stock-code="${c.code}">${c.name} ${c.code}</div></article>`).join('') + '</section>'
  fs.writeFileSync(path.join(f.root, 'card.html'), html)
  const args = prospective(f); args[args.indexOf('--card-sha256') + 1] = sha(html)
  f.json('scan-roster.json', { episode: 'EP68', expressed_ranking: [], flow_out_ranking: [{ stock_id: '4979', name: '華星光' }], divergence_ranking: [{ stock_id: '6805', name: '富世達' }, { stock_id: '2355', name: '敬鵬' }] })
  assert.equal(f.run('freeze', args).status, 0)
  await prepareContractReveal(f)
  const r = f.run('freeze', ['--source', 'owner-ruled-card', '--settle'])
  assert.equal(r.status, 0, r.stderr)
  const file = path.join(f.root, 'ep70/scoring-population.json')
  const before = fs.readFileSync(file)
  assert.deepEqual(JSON.parse(before).items.map(i => i.verdict), ['中', '平手', '失準'])
  const result = spawnSync(process.execPath, [path.join(f.root, 'tools/compute-verdicts.mjs'), 'ep70', '--write'], { encoding: 'utf8' })
  assert.equal(result.status, 0, result.stderr)
  assert.deepEqual(fs.readFileSync(file), before)
})

test('PNG contract 開獎保留 SHA 綁定的 attestation HTML 作 scoring 卡證據', async t => {
  const f = fixture(t, 'ep68')
  const args = prospective(f)
  const png = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000b49444154789c636000020000050001a5f645400000000049454e44ae426082', 'hex')
  fs.writeFileSync(path.join(f.root, 'card.png'), png)
  f.json('manifest.json', { episode: 'EP68', card_sha256: sha(png), calls: f.calls })
  f.json('attestation.json', { episode: 'EP68', card_sha256: sha(png), reviewer: 'synthetic-test-reviewer', reviewed_at: '2026-10-30T01:00:00Z', statement: 'I inspected the PNG and transcribed every forecast-role stock code and name', forecast_role_html: fs.readFileSync(path.join(f.root, 'card.html'), 'utf8') })
  args[args.indexOf('--card') + 1] = path.join(f.root, 'card.png')
  args[args.indexOf('--card-sha256') + 1] = sha(png)
  args.push('--manifest', path.join(f.root, 'manifest.json'), '--reviewer-attestation', path.join(f.root, 'attestation.json'))
  const frozen = f.run('freeze', args); assert.equal(frozen.status, 0, frozen.stderr)
  await prepareContractReveal(f)
  const r = f.run('freeze', ['--source', 'owner-ruled-card', '--settle'])
  assert.equal(r.status, 0, r.stderr)
  assert.equal(read(path.join(f.root, 'ep70/scoring-population.json')).items[0].card_evidence, 'ep68/owner-ruled-card/card-evidence.html')
  assert.equal(f.run('verify', ['--source', 'owner-ruled-card']).status, 0)
})

function publicationFixture(t) {
  const f = fixture(t)
  assert.equal(f.run('freeze').status, 0)
  fs.writeFileSync(path.join(f.root, 'tools/ep-deliverables.check-all.mjs'), "throw new Error('owner route must not run legacy aggregate')")
  const url = 'https://www.instagram.com/p/OwnerFixture/'
  const run = (tool, args = [], env = {}) => spawnSync(process.execPath,
    [path.join(f.root, 'tools', `${tool}.mjs`), 'ep66', ...args],
    { encoding: 'utf8', env: { ...process.env, PATH: `${f.root}/bin:${process.env.PATH}`, ...env } })
  fs.mkdirSync(path.join(f.root, 'bin'))
  fs.writeFileSync(path.join(f.root, 'slide.jpg'), Buffer.concat([Buffer.from('ffd8', 'hex'), Buffer.from('synthetic image fixture')]))
  const page = `<meta property="og:url" content="https://www.instagram.com/jiucaivoice/p/OwnerFixture/" /><script type="application/json">${JSON.stringify({ code: 'OwnerFixture', carousel_media_count: 1, carousel_media: [{ image_versions2: { candidates: [{ url: 'https://fixture.cdninstagram.com/slide.jpg' }] } }], taken_at: Date.parse('2026-10-26T14:17:25Z') / 1000, user: { username: 'jiucaivoice' } })}</script>`
  fs.writeFileSync(path.join(f.root, 'page.html'), page)
  const ref = name => { const bytes = fs.readFileSync(path.join(f.root, name)); return { path: name, bytes: bytes.length, sha256: sha(bytes) } }
  fs.copyFileSync(path.join(tools, 'fixtures/research-mainline/twse-holiday-schedule-2026.json'), path.join(f.root, 'calendar.json'))
  const receipt = { schema_version: 'owner-ig-content-receipt/v2', shortcode: 'OwnerFixture', canonical_url: url.replace('/p/', '/jiucaivoice/p/'),
    owner: { username: 'jiucaivoice' }, posted_at: '2026-10-26T14:17:25Z', episode_label: 'EP66',
    calls: f.calls, visual_read_by: 'codex:synthetic-test', method: 'synthetic visual fixture',
    slides: [ref('slide.jpg')], public_page: ref('page.html'), trading_calendar: { ...ref('calendar.json'), source: 'https://openapi.twse.com.tw/v1/holidaySchedule/holidaySchedule' } }
  const visual = family => ({ schema: 'ig-independent-visual-read/v1', shortcode: 'OwnerFixture', episode: 'ep66',
    episode_label: 'EP66', visual_read_by: `${family}:synthetic-test`, roster: f.calls, slides: [{ index: 1, ...ref('slide.jpg') }] })
  f.json('codex.json', visual('codex'))
  f.json('claude.json', visual('claude'))
  receipt.independent_reads = [ref('codex.json'), ref('claude.json')]
  // Mock only the external executable in this temporary fixture. Production has no offline switch.
  fs.writeFileSync(path.join(f.root, 'bin/moli'), `#!/usr/bin/env python3
import json,sys,base64
from pathlib import Path
root=Path(__file__).resolve().parents[1]
u=sys.argv[-1]
if (root/'live-fail').exists(): print('HTTP 429',file=sys.stderr);sys.exit(1)
if 'cdninstagram.com' in u:
 body=(root/'slide.jpg').read_bytes()
 if (root/'live-drift').exists():body+=b'drift'
 print(json.dumps({'status':200,'final_url':u,'html':None,'body_base64':base64.b64encode(body).decode()}))
else: print(json.dumps({'status':200,'final_url':u,'html':(root/'page.html').read_text()}))
`, { mode: 0o755 })
  f.json('receipt.json', receipt)
  const receiptArgs = ['--content-receipt', path.join(f.root, 'receipt.json')]
  const calendarFile = (name, bytes) => { fs.writeFileSync(path.join(f.root, name), bytes); return ref(name) }
  const officialYearCalendar = () => calendarFile('calendar-year.json', fs.readFileSync(path.join(tools, 'fixtures/twse-holiday-schedule/year-2026.json')))
  const crossYearCalendar = () => calendarFile('calendar-years.json', combineHolidaySchedules([
    { year: 2026, source: twseHolidayScheduleYearUrl(2026), bytes: fs.readFileSync(path.join(tools, 'fixtures/twse-holiday-schedule/year-2026.json')) },
    { year: 2027, source: OPENAPI_CALENDAR, bytes: fs.readFileSync(path.join(tools, 'fixtures/twse-holiday-schedule/openapi-2027.json')) }]))
  return { ...f, url, receipt, ref, receiptArgs, officialYearCalendar, crossYearCalendar, publish: (args = ['--url', url, ...receiptArgs]) => run('mark-published', args), runPublication: run }
}

test('owner publication 核對內容才直接蓋 url_verified；舊貼文可晚補，correction 鎖鏈保留版本', t => {
  const f = publicationFixture(t)
  const original = read(f.snapshot)
  const stamped = f.publish()
  assert.equal(stamped.status, 0, stamped.stderr)
  const first = read(f.snapshot)
  assert.equal(first.published_versions[0].proof.type, 'url_verified')
  assert.notEqual(first.published_versions[0].proof.receipt_sha256, sha(fs.readFileSync(path.join(f.root, 'receipt.json'))), 'proof 綁工具產生的 live＋雙讀收據')
  assert.equal(first.published_versions[0].posted_at, '2026-10-26T14:17:25+00:00')
  assert.equal(first.published_versions[0].timing_ruling, 'R075')
  assert.equal(first.published_versions[0].posted_before_first_session, true)
  assert.equal(first.published_versions[0].first_observation_session, '2026-10-27')
  assert.deepEqual(first.calls, original.calls)
  assert.equal(f.run('verify', ['--source', 'owner-ruled-card']).status, 0)
  const before = fs.readFileSync(f.snapshot)
  assert.equal(f.publish().status, 1)
  assert.deepEqual(fs.readFileSync(f.snapshot), before)
  assert.equal(f.publish(['--url', f.url, ...f.receiptArgs, '--correction', '補同卡公開連結']).status, 0)
  assert.deepEqual(read(f.snapshot).published_versions[0], first.published_versions[0])
  assert.equal(f.run('verify', ['--source', 'owner-ruled-card']).status, 0)
  const history = read(path.join(f.root, 'tools/biaotai-history.json')).owner_ruled_publications
  assert.deepEqual(history.map(r => r.version), [1, 2])
  const saved = fs.readFileSync(f.snapshot)
  const checked = f.runPublication('verify-publication')
  assert.equal(checked.status, 0, checked.stderr)
  assert.deepEqual(fs.readFileSync(f.snapshot), saved, 'readback 不改已封 proof/history')
})

test('owner publication 收官網年度日曆與兩年合一檔，來源須如實填', async t => {
  for (const [name, calendar] of [
    ['官網年度版', f => ({ ...f.officialYearCalendar(), source: twseHolidayScheduleYearUrl(2026) })],
    ['兩年合一檔', f => ({ ...f.crossYearCalendar(), source: [twseHolidayScheduleYearUrl(2026), OPENAPI_CALENDAR] })],
  ]) await t.test(name, st => {
    const f = publicationFixture(st)
    f.receipt.trading_calendar = calendar(f)
    f.json('receipt.json', f.receipt)
    const stamped = f.publish()
    assert.equal(stamped.status, 0, stamped.stderr)
    assert.equal(read(f.snapshot).published_versions[0].first_observation_session, '2026-10-27')
  })
})

test('owner publication 輸入或原件不符各自 BLOCK，stderr 明指 owner 路線且不寫入', async t => {
  const cases = [
    ['缺 URL', f => [...f.receiptArgs]],
    ['空 URL', f => ['--url', ...f.receiptArgs]],
    ['缺收據', f => ['--url', f.url]],
    ['他帳號', f => ['--url', 'https://www.instagram.com/someone/p/OwnerFixture/', ...f.receiptArgs]],
    ['非 IG', f => ['--url', 'https://example.com/p/OwnerFixture/', ...f.receiptArgs]],
    ...['?', '#', ';', '?x=1', '#fragment', ';params'].map(suffix => [suffix, f => ['--url', f.url + suffix, ...f.receiptArgs]]),
    ['名單漂移', null, f => { const s = read(f.snapshot); s.calls[0].name = 'foreign'; f.json('ep66/published-calls.json', s) }],
    ['原卡漂移', null, f => fs.appendFileSync(path.join(f.root, read(f.snapshot).card_source), 'foreign')],
    ['收據少一檔', null, f => { f.receipt.calls = [] }],
    ['收據多一檔', null, f => { f.receipt.calls.push({ code: '2330', name: '台積電', quadrant: 2 }) }],
    ['收據名字不同', null, f => { f.receipt.calls[0].name = 'foreign' }],
    ['收據象限不同', null, f => { f.receipt.calls[0].quadrant = 3 }],
    ['收據EP不同', null, f => { f.receipt.episode_label = 'EP64' }],
    ['圖SHA不同', null, f => { f.receipt.slides[0].sha256 = '0'.repeat(64) }],
    ['圖檔不存在', null, f => fs.unlinkSync(path.join(f.root, 'slide.jpg'))],
    ['JSON owner不同', null, f => { f.receipt.owner.username = 'someone' }],
    ['公開頁og:url屬別帳號', null, f => { fs.writeFileSync(path.join(f.root, 'page.html'), fs.readFileSync(path.join(f.root, 'page.html'), 'utf8').replace('/jiucaivoice/p/', '/someone/p/')); f.receipt.public_page = f.ref('page.html') }],
    ['公開頁JSON owner不同但og:url正確', null, f => { fs.writeFileSync(path.join(f.root, 'page.html'), fs.readFileSync(path.join(f.root, 'page.html'), 'utf8').replace('"username":"jiucaivoice"', '"username":"someone"')); f.receipt.public_page = f.ref('page.html') }],
    ['未來時間', null, f => { f.receipt.posted_at = '2099-01-01T00:00:00Z' }],
    ['交易日曆缺 source', null, f => { delete f.receipt.trading_calendar.source }],
    ['OpenAPI 日曆謊填官網年度網址', null, f => { f.receipt.trading_calendar.source = twseHolidayScheduleYearUrl(2026) }],
    ['官網年度日曆謊填 OpenAPI', null, f => { f.receipt.trading_calendar = { ...f.officialYearCalendar(), source: OPENAPI_CALENDAR } }],
    ['官網年度日曆謊填別年網址', null, f => { f.receipt.trading_calendar = { ...f.officialYearCalendar(), source: twseHolidayScheduleYearUrl(2027) } }],
    ['兩年合一檔只填一個來源', null, f => { f.receipt.trading_calendar = { ...f.crossYearCalendar(), source: OPENAPI_CALENDAR } }],
    ['只有marker', null, f => { fs.writeFileSync(path.join(f.root, 'page.html'), 'EP66 韭菜之聲'); f.receipt.public_page = f.ref('page.html') }],
    ['假owner source無history列', null, f => { const h = read(path.join(f.root, 'tools/biaotai-history.json')); h.owner_ruled_cards = []; f.json('tools/biaotai-history.json', h) }],
  ]
  for (const [name, args, mutate] of cases) await t.test(name, st => {
    const f = publicationFixture(st)
    mutate?.(f)
    f.json('receipt.json', f.receipt)
    const before = fs.readFileSync(f.snapshot)
    const history = fs.readFileSync(path.join(f.root, 'tools/biaotai-history.json'))
    const result = f.publish(args ? args(f) : ['--url', f.url, ...f.receiptArgs])
    assert.equal(result.status, 1, result.stderr)
    assert.match(result.stderr, /BLOCK: owner-ruled-card preflight/u)
    assert.deepEqual(fs.readFileSync(f.snapshot), before)
    assert.deepEqual(fs.readFileSync(path.join(f.root, 'tools/biaotai-history.json')), history)
  })
})

test('owner 蓋章後 proof／版本截短／union／history digest 手改皆 BLOCK', async t => {
  for (const [name, mutate] of [
    ['proof.type', s => { s.published_versions[0].proof.type = 'url_claimed' }],
    ['proof.method', s => { s.published_versions[0].proof.method = 'foreign' }],
    ['truncate-one', s => { s.published_versions.pop() }],
    ['truncate-all', s => { s.published_versions = []; s.published_at = null; s.published_urls = []; delete s.scored_population_union }],
    ['union', s => { s.scored_population_union = ['2330'] }],
  ]) await t.test(name, st => {
    const f = publicationFixture(st)
    assert.equal(f.publish().status, 0)
    assert.equal(f.publish(['--url', f.url, ...f.receiptArgs, '--correction', 'second']).status, 0)
    const snapshot = read(f.snapshot)
    mutate(snapshot); f.json('ep66/published-calls.json', snapshot)
    const checked = f.runPublication('verify-publication')
    assert.equal(checked.status, 1)
    assert.match(checked.stderr, /BLOCK: owner-ruled-card/u)
    const result = f.publish()
    assert.equal(result.status, 1)
    assert.match(result.stderr, /BLOCK: owner-ruled-card preflight/u)
  })
})

test('owner history 的發布 digest 手改不能被 readback 或 correction 蓋掉', t => {
  const f = publicationFixture(t)
  assert.equal(f.publish().status, 0)
  const history = read(path.join(f.root, 'tools/biaotai-history.json'))
  history.owner_ruled_publications[0].published_versions_sha256 = '0'.repeat(64)
  f.json('tools/biaotai-history.json', history)
  const result = f.runPublication('verify-publication')
  assert.equal(result.status, 1)
  assert.match(result.stderr, /BLOCK: owner-ruled-card/u)
  const correction = f.publish(['--url', f.url, ...f.receiptArgs, '--correction', 'cannot repair drift'])
  assert.equal(correction.status, 1)
  assert.match(correction.stderr, /BLOCK: owner-ruled-card preflight/u)
})

test('owner 發布章前後都可驗既有開獎來源 pin，結算數字不因 metadata 改變', t => {
  for (const publishFirst of [false, true]) {
    const f = publicationFixture(t)
    if (publishFirst) assert.equal(f.publish().status, 0)
    fs.mkdirSync(path.join(f.root, 'ep68'))
    f.json('prices.json', pricePacket())
    const settled = f.run('freeze', ['--source', 'owner-ruled-card', '--settle', '--official-prices', path.join(f.root, 'prices.json'), '--card-grade-declaration', path.join(f.root, 'CARD.md')])
    assert.equal(settled.status, 0, settled.stderr)
    if (!publishFirst) assert.equal(f.publish().status, 0)
    const result = f.run('verify', ['--source', 'owner-ruled-card'])
    assert.equal(result.status, 0, result.stderr)
    assert.equal(read(path.join(f.root, 'ep68/scoring-population.json')).items[0].verdict, '中')
  }
})


test('owner --status 先回報，尚無發布章／壞鏈都不做驗鏈或連線', t => {
  const f = publicationFixture(t)
  fs.writeFileSync(path.join(f.root, 'live-fail'), '')
  const result = f.runPublication('verify-publication', ['--status'])
  assert.equal(result.status, 0, result.stderr)
  assert.deepEqual(JSON.parse(result.stdout).published_versions, [])
  fs.unlinkSync(path.join(f.root, 'live-fail'))
  assert.equal(f.publish().status, 0)
  const snapshot = read(f.snapshot)
  snapshot.published_versions[0].proof.type = 'url_claimed'
  f.json('ep66/published-calls.json', snapshot)
  fs.writeFileSync(path.join(f.root, 'live-fail'), '')
  assert.equal(f.runPublication('verify-publication', ['--status']).status, 0, '--status 不驗壞鏈')
  assert.equal(f.runPublication('verify-publication').status, 1, '真正回讀仍驗壞鏈')
})

test('owner 缺 --url 給明確錯誤；裸 /p/ 加雙讀收據可過', t => {
  const f = publicationFixture(t)
  assert.match(f.publish(f.receiptArgs).stderr, /owner-ruled-card preflight.*缺 --url/u)
  assert.equal(f.publish().status, 0)
})

test('另一帳號自己的 shortcode 不能憑正確外觀 og:url 過關', t => {
  const f = publicationFixture(t)
  fs.writeFileSync(path.join(f.root, 'page.html'), fs.readFileSync(path.join(f.root, 'page.html'), 'utf8').replace('"username":"jiucaivoice"', '"username":"foreign"'))
  f.receipt.public_page = f.ref('page.html'); f.json('receipt.json', f.receipt)
  const result = f.publish()
  assert.equal(result.status, 1)
  assert.match(result.stderr, /owner-ruled-card preflight.*現抓 IG 失敗/u)
})

test('owner 必須現抓、兩個家族各讀一次、現抓與兩讀同 SHA，否則 BLOCK', async t => {
  for (const [name, mutate] of [
    ['HTTP429不可退回存檔', f => fs.writeFileSync(path.join(f.root, 'live-fail'), '')],
    ['現抓圖不同', f => fs.writeFileSync(path.join(f.root, 'live-drift'), '')],
    ['缺第二讀', f => { f.receipt.independent_reads.pop() }],
    ['同一家族', f => { const r = read(path.join(f.root, 'claude.json')); r.visual_read_by = 'codex:second'; f.json('claude.json', r); f.receipt.independent_reads[1] = f.ref('claude.json') }],
    ['第二讀名單錯', f => { const r = read(path.join(f.root, 'claude.json')); r.roster = []; f.json('claude.json', r); f.receipt.independent_reads[1] = f.ref('claude.json') }],
    ['第二讀EP錯', f => { const r = read(path.join(f.root, 'claude.json')); r.episode_label = 'EP68'; f.json('claude.json', r); f.receipt.independent_reads[1] = f.ref('claude.json') }],
    ['第二讀sha錯', f => { const r = read(path.join(f.root, 'claude.json')); r.slides[0].sha256 = '0'.repeat(64); f.json('claude.json', r); f.receipt.independent_reads[1] = f.ref('claude.json') }],
  ]) await t.test(name, st => {
    const f = publicationFixture(st)
    mutate(f); f.json('receipt.json', f.receipt)
    const before = fs.readFileSync(f.snapshot)
    const result = f.publish()
    assert.equal(result.status, 1, result.stderr)
    assert.match(result.stderr, /BLOCK: owner-ruled-card preflight/u)
    assert.deepEqual(fs.readFileSync(f.snapshot), before)
  })
})

test('owner 每個封存證據檔缺失或改 bytes，兩個回讀入口各自 BLOCK', async t => {
  for (const action of ['delete', 'edit']) await t.test(action, st => {
    const f = publicationFixture(st)
    assert.equal(f.publish().status, 0)
    const refs = read(path.join(f.root, 'tools/biaotai-history.json')).owner_ruled_publications[0].evidence
    for (const ref of refs) {
      const file = path.join(f.root, ref.path)
      const saved = fs.readFileSync(file)
      if (action === 'delete') fs.unlinkSync(file)
      else fs.appendFileSync(file, 'drift')
      const checked = f.runPublication('verify-publication')
      assert.equal(checked.status, 1, ref.path)
      assert.match(checked.stderr, /BLOCK: owner-ruled-card/u)
      const owner = f.run('verify', ['--source', 'owner-ruled-card'])
      assert.equal(owner.status, 2, ref.path)
      assert.match(owner.stderr, /BLOCK:.*publication-evidence/u)
      fs.writeFileSync(file, saved)
    }
  })
})

test('history 已寫 snapshot 未寫，依 intent 補回同一版，不追加版本；異常舊 snapshot 不覆蓋', async t => {
  for (const drift of [false, true]) await t.test(String(drift), st => {
    const f = publicationFixture(st)
    const before = fs.readFileSync(f.snapshot)
    assert.equal(f.publish().status, 0)
    const sealed = fs.readFileSync(f.snapshot)
    const history = fs.readFileSync(path.join(f.root, 'tools/biaotai-history.json'))
    fs.writeFileSync(f.snapshot, drift ? Buffer.from(before.toString().replace('GOGOLOOK', 'foreign')) : before)
    fs.renameSync(path.join(f.root, 'ep66/.owner-ruled-publications/v1.completed.json'), path.join(f.root, 'ep66/.owner-ruled-publications/v1.json'))
    const readonly = f.runPublication('verify-publication')
    assert.equal(readonly.status, 1)
    assert.match(readonly.stderr, /owner-ruled-card.*mark-published --resume/u)
    const result = f.runPublication('mark-published', ['--resume'])
    assert.equal(result.status, drift ? 1 : 0, result.stderr)
    if (drift) assert.match(result.stderr, /BLOCK: owner-ruled-card/u)
    else assert.deepEqual(fs.readFileSync(f.snapshot), sealed)
    assert.deepEqual(fs.readFileSync(path.join(f.root, 'tools/biaotai-history.json')), history)
  })
})

test('實際在 history rename 後中斷，明確 mark --resume 從 durable intent 補完 snapshot', t => {
  const f = publicationFixture(t)
  const original = fs.readFileSync(f.snapshot)
  const fault = path.join(f.root, 'interrupt.mjs')
  fs.writeFileSync(fault, `import fs from 'node:fs'; const rename = fs.renameSync; fs.renameSync = function(from, to) { if (to === ${JSON.stringify(f.snapshot)}) throw new Error('test interruption after history commit'); return rename(from, to) }`)
  const interrupted = f.runPublication('mark-published', ['--url', f.url, ...f.receiptArgs], { NODE_OPTIONS: `--import=${fault}` })
  assert.equal(interrupted.status, 1, interrupted.stderr)
  assert.match(interrupted.stderr, /owner-ruled-card 發布交易未完成/u)
  assert.deepEqual(fs.readFileSync(f.snapshot), original)
  const history = fs.readFileSync(path.join(f.root, 'tools/biaotai-history.json'))
  assert.equal(JSON.parse(history).owner_ruled_publications.length, 1)
  const recovered = f.runPublication('mark-published', ['--resume'])
  assert.equal(recovered.status, 0, recovered.stderr)
  assert.equal(read(f.snapshot).published_versions.length, 1)
  assert.deepEqual(fs.readFileSync(path.join(f.root, 'tools/biaotai-history.json')), history)
})


test('intent 的凍結欄位被改，中斷恢復仍不得寫入 canonical', t => {
  const f = publicationFixture(t)
  const before = fs.readFileSync(f.snapshot)
  assert.equal(f.publish().status, 0)
  fs.writeFileSync(f.snapshot, before)
  const file = path.join(f.root, 'ep66/.owner-ruled-publications/v1.json')
  fs.renameSync(file.replace('.json', '.completed.json'), file)
  const intent = read(file)
  intent.snapshot.waived_gates = []
  fs.writeFileSync(file, JSON.stringify(intent))
  const result = f.runPublication('mark-published', ['--resume'])
  assert.equal(result.status, 1)
  assert.match(result.stderr, /owner-ruled-card.*intent 不得改凍結母體/u)
  assert.deepEqual(fs.readFileSync(f.snapshot), before)
})


test('已完成第一版章被截成原凍結快照，不能假冒未完成交易自動修回', t => {
  const f = publicationFixture(t)
  const original = fs.readFileSync(f.snapshot)
  assert.equal(f.publish().status, 0)
  assert.ok(fs.existsSync(path.join(f.root, 'ep66/.owner-ruled-publications/v1.completed.json')))
  fs.writeFileSync(f.snapshot, original)
  const result = f.runPublication('verify-publication')
  assert.equal(result.status, 1)
  assert.match(result.stderr, /owner-ruled-card.*鏈長度不符/u)
  assert.deepEqual(fs.readFileSync(f.snapshot), original)
})


test('EP64 真貼文 Deo8j2flHlQ 的 taken_at 早於 EP66 資料，截至日下限 BLOCK', t => {
  const f = publicationFixture(t)
  // Captured public EP64 identity/time: 2026-10-18(Sun)22:55:19+08:00;
  // use synthetic pixels/reads so this test isolates the mechanical date guard.
  const shortcode = 'Deo8j2flHlQ'
  const posted = '2026-10-18T14:55:19Z'
  const url = `https://www.instagram.com/p/${shortcode}/`
  const page = fs.readFileSync(path.join(f.root, 'page.html'), 'utf8')
    .replaceAll('OwnerFixture', shortcode)
    .replace(String(Date.parse('2026-10-26T14:17:25Z') / 1000), String(Date.parse(posted) / 1000))
  fs.writeFileSync(path.join(f.root, 'page.html'), page)
  for (const family of ['codex', 'claude']) {
    const r = read(path.join(f.root, `${family}.json`)); r.shortcode = shortcode
    f.json(`${family}.json`, r)
  }
  Object.assign(f.receipt, { shortcode, canonical_url: url.replace('/p/', '/jiucaivoice/p/'), posted_at: posted,
    public_page: f.ref('page.html'), independent_reads: [f.ref('codex.json'), f.ref('claude.json')] })
  f.json('receipt.json', f.receipt)
  const before = fs.readFileSync(f.snapshot)
  const result = f.publish(['--url', url, ...f.receiptArgs])
  assert.equal(result.status, 1)
  assert.match(result.stderr, /owner-ruled-card preflight.*selection_week_end/u)
  assert.deepEqual(fs.readFileSync(f.snapshot), before)
})

test('taken_at 必須嚴格晚於 selection_week_end 台北當天 23:59:59', async t => {
  const { assertPublicationNotBeforeData } = await import('./lib/instagram-publication.mjs')
  const snapshot = { selection_week_end: '2026-10-23' }
  assert.throws(() => assertPublicationNotBeforeData(snapshot, '2026-10-23T23:59:59+08:00'), /selection_week_end/u)
  assert.doesNotThrow(() => assertPublicationNotBeforeData(snapshot, '2026-10-24T00:00:00+08:00'))
})

test('同一 shortcode 已在別集的 published_versions 或 history，各自 BLOCK', async t => {
  for (const source of ['snapshot', 'owner-history', 'legacy-history']) await t.test(source, st => {
    const f = publicationFixture(st)
    if (source === 'snapshot') {
      fs.mkdirSync(path.join(f.root, 'ep64'))
      f.json('ep64/published-calls.json', { episode: 'EP64', published_versions: [{ url: f.url + '?legacy=1' }] })
    } else {
      const history = read(path.join(f.root, 'tools/biaotai-history.json'))
      if (source === 'owner-history') history.owner_ruled_publications = [{ episode: 'EP64', evidence: [{ path: 'ep64/publication-evidence/OwnerFixture/v1/receipt.json' }] }]
      else history.publications = [{ episode: 'EP64', url: f.url }]
      f.json('tools/biaotai-history.json', history)
    }
    const result = f.publish()
    assert.equal(result.status, 1)
    assert.match(result.stderr, /owner-ruled-card preflight.*shortcode.*別集/u)
  })
})

test('intent-only 中斷：verify 全程唯讀，mark --resume 清理後可重新蓋章', t => {
  const f = publicationFixture(t)
  const fault = path.join(f.root, 'interrupt-history.mjs')
  const historyFile = path.join(f.root, 'tools/biaotai-history.json')
  fs.writeFileSync(fault, `import fs from 'node:fs'; const rename = fs.renameSync; fs.renameSync = function(from, to) { if (to === ${JSON.stringify(historyFile)}) throw Error('interrupt before history'); return rename(from, to) }`)
  const interrupted = f.runPublication('mark-published', ['--url', f.url, ...f.receiptArgs], { NODE_OPTIONS: `--import=${fault}` })
  assert.equal(interrupted.status, 1, interrupted.stderr)
  const intent = path.join(f.root, 'ep66/.owner-ruled-publications/v1.json')
  const evidence = path.join(f.root, 'ep66/publication-evidence/OwnerFixture/v1')
  assert.ok(fs.existsSync(intent)); assert.ok(fs.existsSync(evidence))
  function state() {
    const files = {}
    function visit(dir) {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const file = path.join(dir, entry.name)
        if (entry.isDirectory()) visit(file)
        else if (entry.isFile()) { const stat = fs.statSync(file); files[file] = { sha: sha(fs.readFileSync(file)), mtime: stat.mtimeMs, mode: stat.mode } }
      }
    }
    visit(f.root); return files
  }
  const before = state()
  for (const run of [() => f.runPublication('verify-publication'),
    () => f.run('verify', ['--source', 'owner-ruled-card']),
    () => f.run('freeze', ['--source', 'owner-ruled-card', '--settle'])]) {
    const result = run(); assert.notEqual(result.status, 0)
    assert.match(result.stderr, /owner-ruled-card.*mark-published --resume/u)
    assert.deepEqual(state(), before, 'verify／settle 不得改任何檔案、mtime 或權限')
  }
  const resumed = f.runPublication('mark-published', ['--resume'])
  assert.equal(resumed.status, 0, resumed.stderr)
  assert.equal(fs.existsSync(intent), false); assert.equal(fs.existsSync(evidence), false)
  assert.equal(read(f.snapshot).published_versions.length, 0)
  const published = f.publish(); assert.equal(published.status, 0, published.stderr)
})

test('publication-evidence 固定檔名集合，多一個、少一個、改名各自 BLOCK', async t => {
  const { verifyPublicationEvidence } = await import('./lib/instagram-publication.mjs')
  const f = publicationFixture(t)
  assert.equal(f.publish().status, 0)
  const row = read(path.join(f.root, 'tools/biaotai-history.json')).owner_ruled_publications[0]
  const removed = row.evidence.filter(ref => !ref.path.endsWith('/input-page.html'))
  assert.throws(() => verifyPublicationEvidence(f.root, removed, row.receipt_sha256), /publication-evidence.*固定檔名/u)
  const data = Buffer.from('extra')
  const extra = { path: row.evidence[0].path.replace('content-receipt.json', 'extra.json'), bytes: data.length, sha256: sha(data) }
  fs.writeFileSync(path.join(f.root, extra.path), data)
  assert.throws(() => verifyPublicationEvidence(f.root, [...row.evidence, extra], row.receipt_sha256), /publication-evidence.*固定檔名/u)
  fs.unlinkSync(path.join(f.root, extra.path))
  const renamed = row.evidence.map(ref => ref.path.endsWith('/input-page.html') ? { ...ref, path: ref.path.replace('input-page.html', 'arbitrary.html') } : ref)
  fs.renameSync(path.join(f.root, row.evidence.find(ref => ref.path.endsWith('/input-page.html')).path), path.join(f.root, renamed.find(ref => ref.path.endsWith('/arbitrary.html')).path))
  assert.throws(() => verifyPublicationEvidence(f.root, renamed, row.receipt_sha256), /publication-evidence.*固定檔名/u)
})

test('六小時內開發機證據包可離線蓋章；過期、缺檔、改頁皆 owner BLOCK', async t => {
  for (const mode of ['pass', 'stale', 'missing', 'drift', 'future']) await t.test(mode, st => {
    const f = publicationFixture(st)
    const bundle = path.join(f.root, 'bundle')
    const fetched = spawnSync('python3', [path.join(f.root, 'tools/public-release-context.py'), '--fetch-ig-evidence', f.url,
      '--frozen-at', read(f.snapshot).recorded_at, '--evidence-dir', bundle], { encoding: 'utf8', env: { ...process.env, PATH: `${f.root}/bin:${process.env.PATH}` } })
    assert.equal(fetched.status, 0, fetched.stderr)
    fs.writeFileSync(path.join(f.root, 'live-fail'), '', 'utf8')
    const receipt = read(path.join(bundle, 'fetch-receipt.json'))
    if (mode === 'stale' || mode === 'future') {
      receipt.fetched_at = new Date(Date.now() + (mode === 'stale' ? -7 : 1) * 60 * 60 * 1000).toISOString()
      fs.writeFileSync(path.join(bundle, 'fetch-receipt.json'), JSON.stringify(receipt))
    }
    if (mode === 'missing') fs.unlinkSync(path.join(bundle, 'slide-1.jpg'))
    if (mode === 'drift') fs.appendFileSync(path.join(bundle, 'page.html'), 'drift')
    const result = f.publish(['--url', f.url, ...f.receiptArgs, '--ig-evidence', bundle])
    assert.equal(result.status, mode === 'pass' ? 0 : 1, result.stderr)
    if (mode !== 'pass') assert.match(result.stderr, /BLOCK: owner-ruled-card preflight/u)
    else assert.match(read(f.snapshot).published_versions[0].proof.method, /recent-ig-bundle/u)
  })
})


test('成功發布後兩個 verify 入口皆不改檔案內容、檔名、mtime 或權限', t => {
  const f = publicationFixture(t)
  assert.equal(f.publish().status, 0)
  function state(directory = f.root, result = {}) {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const file = path.join(directory, entry.name)
      if (entry.isDirectory()) state(file, result)
      else if (entry.isFile()) { const stat = fs.statSync(file); result[file] = { sha: sha(fs.readFileSync(file)), mtime: stat.mtimeMs, mode: stat.mode } }
    }
    return result
  }
  const before = state()
  assert.equal(f.runPublication('verify-publication').status, 0)
  assert.deepEqual(state(), before)
  assert.equal(f.run('verify', ['--source', 'owner-ruled-card']).status, 0)
  assert.deepEqual(state(), before)
})


test('publication-confirmations 的 IG shortcode 也保留集號，壞 JSON 列出集號與檔名', async t => {
  for (const mode of ['published_url', 'published_urls', 'cross-directory', 'same-episode', 'other-shortcode',
    'invalid-json', 'invalid-json-current', 'invalid-json-hit', 'invalid-json-owner-path-hit', 'invalid-json-current-hit', 'invalid-json-case-different']) await t.test(mode, st => {
    const f = publicationFixture(st)
    const directory = path.join(f.root, `${mode.startsWith('invalid-json-current') || mode === 'same-episode' ? 'ep66' : 'ep64'}/publication-confirmations`)
    fs.mkdirSync(directory, { recursive: true })
    const file = path.join(directory, 'owner-confirmation.json')
    const owner = mode === 'same-episode' ? 'EP66' : mode === 'cross-directory' ? 'EP54' : 'EP64'
    const url = mode === 'other-shortcode' ? 'https://www.instagram.com/p/OtherPost/' : f.url + '?img_index=1'
    const confirmation = { episode: owner, published: true,
      ...(mode === 'published_urls' ? { published_urls: [url.replace('/p/', '/jiucaivoice/p/')] } : { published_url: url }) }
    const broken = mode.includes('owner-path') ? `{invalid ${f.url.replace('/p/', '/jiucaivoice/p/')}`
      : mode.endsWith('-hit') ? `{invalid ${f.url}` : mode.endsWith('case-different') ? `{invalid ${f.url.toLowerCase()}` : '{invalid'
    fs.writeFileSync(file, mode.startsWith('invalid-json') ? broken : JSON.stringify(confirmation))
    const before = fs.readFileSync(f.snapshot)
    const result = f.publish()
    if (['same-episode', 'other-shortcode', 'invalid-json', 'invalid-json-current', 'invalid-json-current-hit', 'invalid-json-case-different'].includes(mode)) {
      assert.equal(result.status, 0, result.stderr)
      if (mode.startsWith('invalid-json')) {
        const sealed = read(path.join(f.root, 'ep66/publication-evidence/OwnerFixture/v1/receipt.json'))
        assert.equal(sealed.binding_gaps[0].shortcode_hit, mode === 'invalid-json-current-hit')
        assert.match(sealed.binding_gaps[0].path, /ep(?:64|66)\/publication-confirmations\/owner-confirmation.json/u)
      }
    }
    else {
      assert.equal(result.status, 1, result.stderr)
      assert.match(result.stderr, /BLOCK: owner-ruled-card preflight/u)
      if (mode.startsWith('invalid-json')) assert.match(result.stderr, /RAW_SHORTCODE_HIT.*shortcode.*OwnerFixture/u)
      else assert.match(result.stderr, /shortcode.*別集/u)
      assert.deepEqual(fs.readFileSync(f.snapshot), before)
    }
  })
})

test('G15: recorded / contract normal freeze→verify→formal-reader→card-materials keeps exact owner originals without legacy Q1', async t => {
  const { planCardMaterials } = await import('./lib/drive-session/card-materials.mjs')
  for (const ep of ['ep66', 'ep68']) await t.test(ep === 'ep66' ? 'recorded' : 'contract', st => {
    const f = fixture(st, ep)
    const registry = read(path.join(f.root, 'episode-registry.json'))
    registry.active_episode = ep
    for (const row of Object.values(registry.episodes)) row.status = 'in_production'
    f.json('episode-registry.json', registry)
    assert.equal(f.run('freeze', ep === 'ep66' ? f.args : prospective(f)).status, 0)
    assert.equal(f.run('verify', ['--source', 'owner-ruled-card']).status, 0)
    const program = `import importlib.util,json,sys\nfrom pathlib import Path\nfrom unittest.mock import patch\nspec=importlib.util.spec_from_file_location('reader',sys.argv[1]);m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)\nwith patch.object(m,'ROOT',Path(sys.argv[2])),patch.object(m.socket,'gethostname',return_value='Mac-mini.local'):\n print(json.dumps(m.collect(json.loads(sys.argv[3]))))\n`
    const request = { episode: ep, air_date: registry.episodes[ep].air_date, slot: 'fri' }
    const collect = () => {
      const run = spawnSync('python3', ['-c', program, path.join(tools, 'lib/drive-session/formal-reader.py'), f.root, JSON.stringify(request)], { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 })
      assert.equal(run.status, 0, run.stderr)
      return JSON.parse(run.stdout)
    }
    const snapshot = collect(), originals = read(f.snapshot).source_refs
    const material = planCardMaterials({ snapshot })
    for (const ref of originals) {
      const source = snapshot.files.find(r => r.path === ref.path)
      assert.ok(source, `formal reader must ship ${ref.path}`); assert.equal(source.sha256, ref.sha256)
      const row = material.files.find(r => r.path === ref.path)
      assert.ok(row, `planner must ship ${ref.path}`); assert.equal(row.sha256, ref.sha256); assert.equal(row.bytes, source.bytes)
    }
    const gap = material.gaps.join('\n')
    assert.doesNotMatch(gap, new RegExp(`${ep}/(?:selection-finalization|research-mainline-shadow-settlement|biaotai-scan)\\.json`))
    if (ep === 'ep66') assert.doesNotMatch(gap, /ep66\/(?:frozen-calls|forecast-contracts)/)
    else for (const name of ['frozen-calls.json', 'forecast-contracts.json']) {
      const canonical = snapshot.files.find(r => r.path === `${ep}/${name}`)
      const original = snapshot.files.find(r => r.path === `${ep}/owner-ruled-card/${name}`)
      assert.ok(canonical && original); assert.equal(canonical.sha256, original.sha256)
    }
    fs.appendFileSync(path.join(f.root, originals[0].path), 'corruption')
    const drift = collect()
    assert.ok(drift.card_gaps.some(g => g.includes(originals[0].path) && g.includes('sha_mismatch')))
    assert.ok(!drift.files.some(r => r.path === originals[0].path))
    assert.notEqual(f.run('verify', ['--source', 'owner-ruled-card']).status, 0)
  })
})

test('G15: run-slot settlement / strategy prerequisites allow R075 typed source and next compute without new mainline issuance', async t => {
  const { settleResearchMainline } = await import('./settle-research-mainline.mjs')
  const { checkResearchMainlineRevealState } = await import('./check-research-mainline-strategy.mjs')
  const f = fixture(t, 'ep68')
  assert.equal(f.run('freeze', prospective(f)).status, 0)
  await prepareContractReveal(f)
  fs.mkdirSync(path.join(f.root, 'data/strategy-evaluation'), { recursive: true })
  f.json('data/strategy-evaluation/research-mainline-shadow-index.json', { contract_version: 'research-mainline-shadow-index-v1', strategy_id: 'research-mainline-shadow-v1',
    active_policy_ref: { path: 'data/strategy-evaluation/research-mainline-shadow-policy-v2.json', version: 'research-mainline-shadow-v2', sha256: 'a'.repeat(64) }, entries: [], reviews: [] })
  const before = fs.readFileSync(path.join(f.root, 'data/strategy-evaluation/research-mainline-shadow-index.json'))
  const settled = settleResearchMainline({ podcastDir: f.root, revealEpisode: 'ep70', write: true, now: '2026-11-06T18:00:00+08:00' })
  assert.equal(settled.skip_reason, 'SOURCE_EPISODE_NOT_INDEXED')
  assert.equal(checkResearchMainlineRevealState(f.root, 'ep70').settlement_status, 'NOT_APPLICABLE_OWNER_TYPED')
  // R075 typed contracts have no legacy research-mainline state authority.
  // An unrelated invalid legacy index stays untouched and cannot block them.
  f.json('data/strategy-evaluation/research-mainline-shadow-index.json', { invalid_legacy_state_fixture: true })
  assert.equal(checkResearchMainlineRevealState(f.root, 'ep70').settlement_status, 'NOT_APPLICABLE_OWNER_TYPED')
  assert.deepEqual(read(path.join(f.root, 'data/strategy-evaluation/research-mainline-shadow-index.json')), { invalid_legacy_state_fixture: true })
  fs.writeFileSync(path.join(f.root, 'data/strategy-evaluation/research-mainline-shadow-index.json'), before)
  const computed = spawnSync(process.execPath, [path.join(f.root, 'tools/compute-verdicts.mjs'), 'ep70', '--write'], { encoding: 'utf8' })
  assert.equal(computed.status, 0, computed.stderr)
  assert.equal(read(path.join(f.root, 'ep70/verdicts.computed.json')).results[0].verdict, '中')
  assert.deepEqual(fs.readFileSync(path.join(f.root, 'data/strategy-evaluation/research-mainline-shadow-index.json')), before)
  assert.equal(fs.existsSync(path.join(f.root, 'ep70/research-mainline-shadow-issuance.json')), false)
  const contract = read(path.join(f.root, 'ep68/forecast-contracts.json'))
  contract.profile_snapshots['quadrants-v2.q2-no-chase@2'].direction = 'research_mainline_settlement'
  f.json('ep68/forecast-contracts.json', contract)
  assert.throws(() => checkResearchMainlineRevealState(f.root, 'ep70'), /SHA|sha|pin|漂移|R075/)
})

test('既有owner章回讀對壞confirmation/history原件的raw shortcode hit仍BLOCK', async t => {
  for (const kind of ['confirmation', 'history']) await t.test(kind, st => {
    const f = publicationFixture(st)
    assert.equal(f.publish().status, 0)
    const snapshotBefore = fs.readFileSync(f.snapshot)
    const file = kind === 'history' ? path.join(f.root, 'tools/biaotai-history.json')
      : path.join(f.root, 'ep64/publication-confirmations/broken.json')
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, `{invalid ${f.url.replace('/p/', '/jiucaivoice/p/')}`)
    const result = f.run('verify', ['--source', 'owner-ruled-card'])
    assert.equal(result.status, 2)
    assert.match(result.stderr, /RAW_SHORTCODE_HIT.*OwnerFixture/u)
    assert.deepEqual(fs.readFileSync(f.snapshot), snapshotBefore)
    if (kind === 'confirmation') {
      fs.writeFileSync(file, '{invalid no candidate here')
      assert.equal(f.run('verify', ['--source', 'owner-ruled-card']).status, 0)
    }
  })
})


test('raw scan covers parseable nonstandard links and every confirmation filename with row ownership', async t => {
  const variants = [
    ['no-scheme', 'owner.json', 'www.instagram.com/p/OwnerFixture/'],
    ['bare-path', 'owner.json', '/p/OwnerFixture/'],
    ['percent-encoded', 'owner.json', 'https%3A%2F%2Fwww.instagram.com%2Fp%2FOwnerFixture%2F'],
    ['uppercase-extension', 'owner.JSON', '/p/OwnerFixture/'],
    ['temporary-extension', 'owner.json.tmp', '/p/OwnerFixture/'],
    ['unparseable', 'owner.json.tmp', null],
  ]
  for (const [label, filename, url] of variants) {
    for (const same of [false, true]) for (const hit of [false, true]) {
      await t.test(`${label} same=${same} hit=${hit}`, st => {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ig-raw-binding-'))
        st.after(() => fs.rmSync(root, { recursive: true, force: true }))
        const directory = path.join(root, same ? 'ep66' : 'ep64', 'publication-confirmations')
        fs.mkdirSync(directory, { recursive: true })
        const candidate = hit ? 'OwnerFixture' : 'OtherPost'
        const raw = url ? JSON.stringify({ published_url: url.replaceAll('OwnerFixture', candidate) }) : `{invalid ${candidate}`
        fs.writeFileSync(path.join(directory, filename), raw)
        const check = () => assertUniquePublicationShortcode(root, 'EP66', 'https://www.instagram.com/p/OwnerFixture/')
        if (hit && !same) assert.throws(check, { code: 'IG_BINDING_RAW_SHORTCODE_HIT' })
        else {
          const result = check()
          assert.equal(result.gaps.length, url ? 0 : 1)
          if (!url) assert.equal(result.gaps[0].shortcode_hit, hit)
        }
      })
    }
  }
  for (const owner of ['EP64', 'EP66', 66, null]) for (const hit of [false, true]) {
    await t.test(`history row=${owner} hit=${hit}`, st => {
      const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ig-history-raw-'))
      st.after(() => fs.rmSync(root, { recursive: true, force: true }))
      fs.mkdirSync(path.join(root, 'tools'))
      fs.writeFileSync(path.join(root, 'tools/biaotai-history.json'), JSON.stringify({ rows: [
        { episode: owner, url: '/p/' + (hit ? 'OwnerFixture' : 'OtherPost') + '/' },
        { episode: 'EP64', url: '/p/OtherPost/' },
      ] }))
      const check = () => assertUniquePublicationShortcode(root, 'EP66', 'https://www.instagram.com/p/OwnerFixture/')
      if (hit && !['EP66', 66].includes(owner)) assert.throws(check, { code: 'IG_BINDING_RAW_SHORTCODE_HIT' })
      else assert.deepEqual(check(), { gaps: [] })
    })
  }
  await t.test('empty subdirectory is scanned and unreadable entries leave explicit gaps', st => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ig-binding-gap-'))
    st.after(() => fs.rmSync(root, { recursive: true, force: true }))
    const directory = path.join(root, 'ep64/publication-confirmations')
    fs.mkdirSync(path.join(directory, 'nested'), { recursive: true })
    fs.writeFileSync(path.join(directory, 'unreadable.json'), 'OwnerFixture')
    const original = fs.readFileSync
    st.mock.method(fs, 'readFileSync', function(file, ...args) {
      if (file === path.join(directory, 'unreadable.json')) { const error = new Error('permission denied'); error.code = 'EACCES'; throw error }
      return original.call(this, file, ...args)
    })
    const result = assertUniquePublicationShortcode(root, 'EP66', 'https://www.instagram.com/p/OwnerFixture/')
    assert.equal(result.gaps.length, 1)
    assert.equal(result.gaps.every(gap => gap.shortcode_hit === null), true)
    assert.match(result.gaps.find(gap => gap.path.endsWith('unreadable.json')).reason, /EACCES/u)
    const originalReaddir = fs.readdirSync
    st.mock.method(fs, 'readdirSync', (file, ...args) => {
      if (file === directory) { const error = new Error('permission denied'); error.code = 'EACCES'; throw error }
      return originalReaddir(file, ...args)
    })
    const unreadableDirectory = assertUniquePublicationShortcode(root, 'EP66', 'https://www.instagram.com/p/OwnerFixture/')
    assert.equal(unreadableDirectory.gaps.length, 1)
    assert.match(unreadableDirectory.gaps[0].reason, /directory_read_error: EACCES/u)
  })
})

test('#97 parseable confirmations check every declared episode against directory ownership', async t => {
  const declarations = [
    ['episode', owner => `"episode":"${owner}"`],
    ['episode_label', owner => `"episode_label":"${owner}"`],
    ['ep', owner => `"ep":"${owner}"`],
    ['case insensitive key', owner => `"Episode":"${owner}"`],
    ['nested alias', owner => `"row":{"episode_label":"${owner}"}`],
    ['duplicate declaration', owner => `"episode_label":"${owner}","episode_label":"EP66"`],
    ['conflicting aliases', owner => `"episode":"EP66","ep":"${owner}"`],
  ]
  for (const [label, declaration] of declarations) for (const owner of ['EP66', 'EP68']) for (const hit of [true, false]) {
    await t.test(`${label} declared=${owner} hit=${hit}`, st => {
      const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ig-parsed-owner-'))
      st.after(() => fs.rmSync(root, { recursive: true, force: true }))
      const file = path.join(root, 'ep66/publication-confirmations/owner.json')
      fs.mkdirSync(path.dirname(file), { recursive: true })
      const raw = `{${declaration(owner)},"url":"/p/${hit ? 'OwnerFixture' : 'OtherPost'}/"}`
      JSON.parse(raw)
      fs.writeFileSync(file, raw)
      const check = () => assertUniquePublicationShortcode(root, 'EP66', 'https://www.instagram.com/p/OwnerFixture/')
      if (hit && owner !== 'EP66') assert.throws(check, { code: 'IG_BINDING_RAW_SHORTCODE_HIT' })
      else assert.deepEqual(check(), { gaps: [] })
      assert.equal(fs.readFileSync(file, 'utf8'), raw)
    })
  }
})

test('#97 misplaced quotes and alternate declaration syntax cannot hide a foreign episode', async t => {
  const declarations = [
    ['missing quote before key', owner => `"note":"abc,"episode":"${owner}",`],
    ['extra quote before key', owner => `"note":"abc"","episode":"${owner}",`],
    ['single quoted key', owner => `'episode':"${owner}",`],
    ['single quoted key and value', owner => `'episode_label':'${owner}',`],
    ['capitalized key', owner => `"Episode":"${owner}",`],
    ['unquoted key', owner => `episode:"${owner}",`],
    ['unquoted alias', owner => `ep:"${owner}",`],
    ['missing comma before unquoted key', owner => `"note":"abc" episode:"${owner}",`],
    ['unquoted key at array start', owner => `"rows":[episode:"${owner}"],`],
    ['misplaced quote with alternate key', owner => `"note":"abc,'Episode_Label':"${owner}",`],
  ]
  for (const [label, declaration] of declarations) for (const owner of ['EP66', 'EP68']) for (const hit of [true, false]) {
    await t.test(`${label} declared=${owner} hit=${hit}`, st => {
      const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ig-quote-owner-'))
      st.after(() => fs.rmSync(root, { recursive: true, force: true }))
      const file = path.join(root, 'ep66/publication-confirmations/owner.json.tmp')
      fs.mkdirSync(path.dirname(file), { recursive: true })
      const raw = `{${declaration(owner)}"url":"/p/${hit ? 'OwnerFixture' : 'OtherPost'}/",`
      assert.throws(() => JSON.parse(raw), SyntaxError)
      fs.writeFileSync(file, raw)
      const check = () => assertUniquePublicationShortcode(root, 'EP66', 'https://www.instagram.com/p/OwnerFixture/')
      if (hit && owner !== 'EP66') assert.throws(check, { code: 'IG_BINDING_RAW_SHORTCODE_HIT' })
      else {
        const result = check()
        assert.equal(result.gaps.length, 1)
        assert.equal(result.gaps[0].shortcode_hit, hit)
        assert.equal(result.gaps[0].same_episode, hit)
      }
      assert.equal(fs.readFileSync(file, 'utf8'), raw)
    })
  }
})

test('#97 escaped declarations and plain text remain mentions in valid and truncated confirmations', async t => {
  for (const note of ['EP68 was mentioned', 'the text "episode":"EP68" is a mention',
    "the text 'episode':'EP68' is a mention", 'the text, episode: EP68 is a mention',
    ["the text, 'episode':'EP68' is a mention"], ['the text, episode: EP68 is a mention'],
    [["the text, 'episode':'EP68' is a mention"]]]) {
    for (const truncated of [false, true]) await t.test(`${JSON.stringify(note)} truncated=${truncated}`, st => {
      const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ig-mention-owner-'))
      st.after(() => fs.rmSync(root, { recursive: true, force: true }))
      const file = path.join(root, 'ep66/publication-confirmations/owner.json')
      fs.mkdirSync(path.dirname(file), { recursive: true })
      const raw = JSON.stringify({ episode: 'EP66', note, url: '/p/OwnerFixture/' })
      fs.writeFileSync(file, truncated ? raw.slice(0, -1) : raw)
      const result = assertUniquePublicationShortcode(root, 'EP66', 'https://www.instagram.com/p/OwnerFixture/')
      assert.equal(result.gaps.length, truncated ? 1 : 0)
    })
  }
})

test('#97 intact mentions survive missing separators without hiding real declarations', async t => {
  for (const owner of ['EP66', 'EP68']) for (const hit of [true, false]) await t.test(`declared=${owner} hit=${hit}`, st => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ig-separator-mention-'))
    st.after(() => fs.rmSync(root, { recursive: true, force: true }))
    const file = path.join(root, 'ep66/publication-confirmations/owner.json.tmp')
    fs.mkdirSync(path.dirname(file), { recursive: true })
    const raw = `{"episode":"${owner}","note":"the text, episode: EP68 is a mention" "url":"/p/${hit ? 'OwnerFixture' : 'OtherPost'}/"}`
    assert.throws(() => JSON.parse(raw), SyntaxError)
    fs.writeFileSync(file, raw)
    const check = () => assertUniquePublicationShortcode(root, 'EP66', 'https://www.instagram.com/p/OwnerFixture/')
    if (hit && owner !== 'EP66') assert.throws(check, { code: 'IG_BINDING_RAW_SHORTCODE_HIT' })
    else {
      const result = check()
      assert.equal(result.gaps.length, 1)
      assert.equal(result.gaps[0].same_episode, hit)
    }
  })
  for (const owner of ['EP66', 'EP68']) await t.test(`quoted mention followed by malformed tail owner=${owner}`, st => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ig-mention-tail-'))
    st.after(() => fs.rmSync(root, { recursive: true, force: true }))
    const file = path.join(root, 'ep66/publication-confirmations/owner.json')
    fs.mkdirSync(path.dirname(file), { recursive: true })
    const declaration = owner === 'EP66' ? '' : '"episode":"EP68",'
    const raw = `{"episode":"EP66","note":"the text, episode: EP68 is a mention"${declaration}"url":"/p/OwnerFixture/"}`
    assert.throws(() => JSON.parse(raw), SyntaxError)
    fs.writeFileSync(file, raw)
    const check = () => assertUniquePublicationShortcode(root, 'EP66', 'https://www.instagram.com/p/OwnerFixture/')
    if (owner === 'EP68') assert.throws(check, { code: 'IG_BINDING_RAW_SHORTCODE_HIT' })
    else {
      const result = check()
      assert.equal(result.gaps.length, 1)
      assert.equal(result.gaps[0].same_episode, true)
    }
  })
})

test('#97 comma after an episode in a quoted mention stays text, while a real declaration still binds', async t => {
  for (const truncated of [false, true]) await t.test(`mention truncated=${truncated}`, st => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ig-comma-mention-'))
    st.after(() => fs.rmSync(root, { recursive: true, force: true }))
    const file = path.join(root, 'ep66/publication-confirmations/owner.json')
    fs.mkdirSync(path.dirname(file), { recursive: true })
    const complete = JSON.stringify({ episode: 'EP66', note: 'the text, episode: EP68, is a mention', url: '/p/OwnerFixture/' })
    fs.writeFileSync(file, truncated ? complete.slice(0, -1) : complete)
    const result = assertUniquePublicationShortcode(root, 'EP66', 'https://www.instagram.com/p/OwnerFixture/')
    assert.equal(result.gaps.length, truncated ? 1 : 0)
    if (truncated) assert.equal(result.gaps[0].shortcode_hit, true)
  })
  for (const truncated of [false, true]) await t.test(`real foreign declaration truncated=${truncated}`, st => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ig-comma-declaration-'))
    st.after(() => fs.rmSync(root, { recursive: true, force: true }))
    const file = path.join(root, 'ep66/publication-confirmations/owner.json')
    fs.mkdirSync(path.dirname(file), { recursive: true })
    const complete = '{"episode":"EP66","note":"the text, episode: EP68, is a mention","Episode":"EP68","url":"/p/OwnerFixture/"}'
    const raw = truncated ? complete.slice(0, -1) : complete
    fs.writeFileSync(file, raw)
    const check = () => assertUniquePublicationShortcode(root, 'EP66', 'https://www.instagram.com/p/OwnerFixture/')
    if (truncated) assert.throws(() => JSON.parse(raw), SyntaxError)
    else assert.doesNotThrow(() => JSON.parse(raw))
    assert.throws(check, { code: 'IG_BINDING_RAW_SHORTCODE_HIT' })
  })
})

test('#97 note text with another key-looking pair remains a mention but external declarations still bind', async t => {
  for (const truncated of [false, true]) await t.test(`note mention truncated=${truncated}`, st => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ig-note-key-mention-'))
    st.after(() => fs.rmSync(root, { recursive: true, force: true }))
    const file = path.join(root, 'ep66/publication-confirmations/owner.json')
    fs.mkdirSync(path.dirname(file), { recursive: true })
    const complete = JSON.stringify({ episode: 'EP66', note: 'episode: EP68, url: OtherPost', url: '/p/OwnerFixture/' })
    fs.writeFileSync(file, truncated ? complete.slice(0, -1) : complete)
    const result = assertUniquePublicationShortcode(root, 'EP66', 'https://www.instagram.com/p/OwnerFixture/')
    assert.equal(result.gaps.length, truncated ? 1 : 0)
    if (truncated) assert.equal(result.gaps[0].same_episode, true)
  })
  for (const truncated of [false, true]) await t.test(`external foreign declaration truncated=${truncated}`, st => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ig-note-key-declaration-'))
    st.after(() => fs.rmSync(root, { recursive: true, force: true }))
    const file = path.join(root, 'ep66/publication-confirmations/owner.json')
    fs.mkdirSync(path.dirname(file), { recursive: true })
    const complete = '{"episode":"EP66","note":"episode: EP68, url: OtherPost","Episode":"EP68","url":"/p/OwnerFixture/"}'
    const raw = truncated ? complete.slice(0, -1) : complete
    fs.writeFileSync(file, raw)
    const check = () => assertUniquePublicationShortcode(root, 'EP66', 'https://www.instagram.com/p/OwnerFixture/')
    if (truncated) assert.throws(() => JSON.parse(raw), SyntaxError)
    else assert.doesNotThrow(() => JSON.parse(raw))
    assert.throws(check, { code: 'IG_BINDING_RAW_SHORTCODE_HIT' })
  })
})

test('#97 confirmation subdirectories retain ownership and never follow symbolic links', async t => {
  for (const owner of ['ep66', 'ep68']) for (const hit of [true, false]) {
    await t.test(`nested directory=${owner} hit=${hit}`, st => {
      const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ig-nested-owner-'))
      st.after(() => fs.rmSync(root, { recursive: true, force: true }))
      const file = path.join(root, owner, 'publication-confirmations/archive/old/owner.json.tmp')
      fs.mkdirSync(path.dirname(file), { recursive: true })
      fs.writeFileSync(file, JSON.stringify({ url: `/p/${hit ? 'OwnerFixture' : 'OtherPost'}/` }))
      const check = () => assertUniquePublicationShortcode(root, 'EP66', 'https://www.instagram.com/p/OwnerFixture/')
      if (hit && owner !== 'ep66') assert.throws(check, { code: 'IG_BINDING_RAW_SHORTCODE_HIT' })
      else assert.deepEqual(check(), { gaps: [] })
    })
  }
  await t.test('directory symlink leaves a gap without following its cycle', st => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ig-symlink-owner-'))
    st.after(() => fs.rmSync(root, { recursive: true, force: true }))
    const directory = path.join(root, 'ep66/publication-confirmations')
    fs.mkdirSync(directory, { recursive: true })
    fs.symlinkSync(directory, path.join(directory, 'cycle'))
    const result = assertUniquePublicationShortcode(root, 'EP66', 'https://www.instagram.com/p/OwnerFixture/')
    assert.equal(result.gaps.length, 1)
    assert.match(result.gaps[0].reason, /not_regular_file/u)
  })
  await t.test('episode directory symlink is rejected instead of skipped', st => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ig-episode-symlink-'))
    st.after(() => fs.rmSync(root, { recursive: true, force: true }))
    const target = path.join(root, 'outside-ep64')
    fs.mkdirSync(target)
    fs.writeFileSync(path.join(target, 'published-calls.json'), JSON.stringify({
      published_versions: [{ url: 'https://www.instagram.com/p/OwnerFixture/' }],
    }))
    fs.symlinkSync(target, path.join(root, 'ep64'))
    assert.throws(() => assertUniquePublicationShortcode(root, 'EP66', 'https://www.instagram.com/p/OwnerFixture/'),
      { code: 'IG_BINDING_SCAN_GAP' })
  })
})

test('#97 invalid episode directories leave gaps and cannot lend ownership', async t => {
  for (const directory of ['ep0', 'ep066', 'EP66', 'ep66-old', 'archive']) for (const hit of [false, true]) {
    await t.test(`directory=${directory} hit=${hit}`, st => {
      const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ig-invalid-directory-'))
      st.after(() => fs.rmSync(root, { recursive: true, force: true }))
      const file = path.join(root, directory, 'publication-confirmations/owner.json')
      fs.mkdirSync(path.dirname(file), { recursive: true })
      fs.writeFileSync(file, JSON.stringify({ episode: 'EP66', url: `/p/${hit ? 'OwnerFixture' : 'OtherPost'}/` }))
      const check = () => assertUniquePublicationShortcode(root, 'EP66', 'https://www.instagram.com/p/OwnerFixture/')
      if (hit) assert.throws(check, { code: 'IG_BINDING_RAW_SHORTCODE_HIT' })
      else {
        const result = check()
        assert.equal(result.gaps.length, 1)
        assert.equal(result.gaps[0].path, directory)
        assert.match(result.gaps[0].reason, /invalid_episode_directory/u)
      }
    })
  }
  await t.test('canonical episode and unrelated tools directory are not gaps', st => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ig-valid-directory-'))
    st.after(() => fs.rmSync(root, { recursive: true, force: true }))
    fs.mkdirSync(path.join(root, 'tools'))
    fs.mkdirSync(path.join(root, 'ep66/publication-confirmations'), { recursive: true })
    fs.writeFileSync(path.join(root, 'ep66/publication-confirmations/owner.json'), '{"episode_label":"EP66","url":"/p/OwnerFixture/"}')
    assert.deepEqual(assertUniquePublicationShortcode(root, 'EP66', 'https://www.instagram.com/p/OwnerFixture/'), { gaps: [] })
  })
  for (const hit of [false, true]) await t.test(`malformed published-calls hit=${hit} records or blocks`, st => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ig-invalid-snapshot-'))
    st.after(() => fs.rmSync(root, { recursive: true, force: true }))
    const file = path.join(root, 'ep066/published-calls.json')
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, hit ? '{"url":"/p/OwnerFixture/"' : '{broken')
    const check = () => assertUniquePublicationShortcode(root, 'EP66', 'https://www.instagram.com/p/OwnerFixture/')
    if (hit) assert.throws(check, { code: 'IG_BINDING_RAW_SHORTCODE_HIT' })
    else {
      const result = check()
      assert.ok(result.gaps.some(gap => gap.reason === 'published-calls 無法解析'))
    }
  })
  await t.test('null published-calls snapshot records a gap; a normal object does not', st => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ig-null-snapshot-'))
    st.after(() => fs.rmSync(root, { recursive: true, force: true }))
    const file = path.join(root, 'ep066/published-calls.json')
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, 'null')
    const invalid = assertUniquePublicationShortcode(root, 'EP66', 'https://www.instagram.com/p/OwnerFixture/')
    assert.ok(invalid.gaps.some(gap => gap.reason === 'published-calls 結構無效'))
    fs.writeFileSync(file, JSON.stringify({ published_versions: [] }))
    const valid = assertUniquePublicationShortcode(root, 'EP66', 'https://www.instagram.com/p/OwnerFixture/')
    assert.ok(!valid.gaps.some(gap => gap.reason === 'published-calls 結構無效'))
  })
})

// #97 malformed-episode-owner only: exercise the real authority and actual UTF-8 files.
// With the pre-fix authority, the same-directory foreign/unknown/conflicting hit cases
// below fail assert.throws (Missing expected exception), rather than a fixture setup error.
test('#97 malformed confirmation episode declarations constrain directory ownership', async t => {
  const declarations = [
    ['foreign string', '"episode":"EP64",', false],
    ['foreign number', '"episode":64,', false],
    ['foreign episode_label', '"episode_label":"EP68",', false],
    ['same episode_label', '"episode_label":"EP66",', true],
    ['foreign ep', '"ep":"EP68",', false],
    ['same ep', '"ep":66,', true],
    ['foreign escaped episode key', String.raw`"\u0065pisode":"EP68",`, false],
    ['same escaped episode key', String.raw`"\u0065pisode":"EP66",`, true],
    ['foreign escaped episode_label key', String.raw`"episode\u005flabel":"EP68",`, false],
    ['foreign escaped ep key', String.raw`"\u0065p":"EP68",`, false],
    ['conflicting aliases', '"episode":"EP66","ep":"EP68",', false],
    ['unknown alias', '"episode_label":"unknown",', false],
    ['plain-text foreign mention', '"note":"EP68 was mentioned",', true],
    ['quoted declaration in plain text', String.raw`"note":"the text \"episode\":\"EP68\" is a mention",`, true],
    ['same string', '"episode":"EP66",', true],
    ['same normalized string', '"episode":"ep66",', true],
    ['same number', '"episode":66,', true],
    ['no declaration', '', true],
    ['unknown string', '"episode":"unknown",', false],
    ['null owner', '"episode":null,', false],
    ['boolean owner', '"episode":true,', false],
    ['array is not an owner', '"episode":["EP66"],', false],
    ['truncated owner', '"episode":"EP6', false],
    ['missing owner', '"episode":', false],
    ['conflicting duplicate', '"episode":"EP66","episode":"EP64",', false],
    ['conflicting reverse duplicate', '"episode":"EP64","episode":"EP66",', false],
    ['agreeing duplicate', '"episode":"EP66","episode":66,', true],
    ['conflicting nested owner', '"episode":"EP66","row":{"episode":"EP64"},', false],
  ]
  for (const [label, declaration, agrees] of declarations) {
    for (const directoryOwner of ['ep66', 'ep64']) for (const hit of [true, false]) {
      await t.test(`${label} directory=${directoryOwner} hit=${hit}`, st => {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ig-malformed-owner-'))
        st.after(() => fs.rmSync(root, { recursive: true, force: true }))
        const relative = `${directoryOwner}/publication-confirmations/owner.json.tmp`
        const file = path.join(root, relative)
        fs.mkdirSync(path.dirname(file), { recursive: true })
        const candidate = hit ? 'OwnerFixture' : 'OtherPost'
        // Truncated document: even declarations with a complete scalar cannot parse.
        const raw = Buffer.from(`{${declaration}\n"published_url":"https://www.instagram.com/p/${candidate}/",\n`)
        fs.writeFileSync(file, raw)
        assert.throws(() => JSON.parse(raw.toString('utf8')), SyntaxError)
        const expectedGap = { episode: directoryOwner, path: relative,
          reason: 'publication-confirmations 無法解析', bytes: raw.length, raw_sha256: sha(raw),
          shortcode_hit: hit, same_episode: hit && directoryOwner === 'ep66' && agrees }
        const check = () => assertUniquePublicationShortcode(root, 'EP66', 'https://www.instagram.com/p/OwnerFixture/')
        if (hit && !expectedGap.same_episode) {
          assert.throws(check, error => {
            assert.equal(error.code, 'IG_BINDING_RAW_SHORTCODE_HIT')
            assert.match(error.message, /RAW_SHORTCODE_HIT.*OwnerFixture/u)
            assert.deepEqual(error.bindingGap, expectedGap)
            return true
          })
        } else assert.deepEqual(check(), { gaps: [expectedGap] })
        assert.deepEqual(fs.readFileSync(file), raw, 'binding checks never repair or rewrite the original')
        assert.deepEqual(fs.readdirSync(path.dirname(file)), ['owner.json.tmp'])
      })
    }
  }
})

test('#97 mismatched confirmation blocks publication preflight and owner readback', async t => {
  for (const mode of ['malformed owner', 'parseable label', 'misplaced quote', 'alternate key']) for (const stage of ['preflight', 'readback']) await t.test(`${mode} ${stage}`, st => {
    const f = publicationFixture(st)
    if (stage === 'readback') assert.equal(f.publish().status, 0)
    const before = fs.readFileSync(f.snapshot)
    const historyFile = path.join(f.root, 'tools/biaotai-history.json')
    const history = fs.readFileSync(historyFile)
    const file = path.join(f.root, 'ep66/publication-confirmations/foreign.json')
    const raw = Buffer.from({
      'malformed owner': `{"episode":"EP64","published_url":"${f.url}",`,
      'parseable label': JSON.stringify({ episode_label: 'EP68', published_url: f.url }),
      'misplaced quote': `{"note":"abc,"episode":"EP68","published_url":"${f.url}",`,
      'alternate key': `{'Episode':"EP68","published_url":"${f.url}",`,
    }[mode])
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, raw)
    const result = stage === 'preflight' ? f.publish() : f.run('verify', ['--source', 'owner-ruled-card'])
    assert.equal(result.status, stage === 'preflight' ? 1 : 2, result.stderr)
    assert.match(result.stderr, /RAW_SHORTCODE_HIT.*OwnerFixture/u)
    assert.deepEqual(fs.readFileSync(f.snapshot), before)
    assert.deepEqual(fs.readFileSync(historyFile), history)
    assert.deepEqual(fs.readFileSync(file), raw)
    if (stage === 'preflight') assert.equal(fs.existsSync(path.join(f.root, 'ep66/publication-evidence')), false)
  })
})

// #211: the legacy scanner's published-call loader (used by the Friday biaotai preview)
// must accept a verified R075 card without a legacy scan, keep it out of model inputs,
// and still reject ordinary ledgers, bare exemption flags and swapped originals.
// All data here is synthetic; the real EP66 replay lives outside the repo.
const SCAN_LOADER = `
import importlib.util, json, sys
from datetime import date
from pathlib import Path
spec = importlib.util.spec_from_file_location('scan_biaotai_211', sys.argv[1])
S = importlib.util.module_from_spec(spec); spec.loader.exec_module(S)
try:
    calls, hashes = S.load_published_call_ledger(Path(sys.argv[2]), selection_week_end=date.fromisoformat(sys.argv[3]))
except S.DataAbort as exc:
    print(json.dumps({'abort': str(exc)})); sys.exit(0)
print(json.dumps({'calls': list(calls), 'populations': calls.populations, 'exclusions': calls.owner_ruled_exclusions, 'hashes': hashes}))
`
// Production launches the scanner with PODCAST_NODE_BIN pinned to the running Node binary
// (run-slot.mjs and podcast-biaotai-preview.mjs); the tests do the same.
function scanLoad(root, week, { env = { ...process.env, PODCAST_NODE_BIN: process.execPath }, python = 'python3' } = {}) {
  const r = spawnSync(python, ['-c', SCAN_LOADER, path.join(tools, 'scan_biaotai.py'), root, week], { encoding: 'utf8', env })
  assert.equal(r.status, 0, r.stderr)
  return { ...JSON.parse(r.stdout), stderr: r.stderr }
}
function ordinaryLedger(root, { scan = true, extra = {} } = {}) {
  fs.mkdirSync(path.join(root, 'ep64'), { recursive: true })
  fs.writeFileSync(path.join(root, 'ep64/published-calls.json'), JSON.stringify({ episode: 'EP64', published_at: '2026-10-16T21:00:00+08:00', published_versions: [],
    calls: [{ call_id: 'EP64-6278', code: '6278', card_role: 'quadrants', quadrant: 2 }], ...extra }))
  if (scan) fs.writeFileSync(path.join(root, 'ep64/biaotai-scan.json'), JSON.stringify({ metadata: { episode: '64', week_end: '2026-10-16(Fri)' }, validation: { official_date_gate: 'PASS' } }))
}
const R075_GATES = ['card-qa.config', 'card_observation_week_marker', 'card_finalization_gap_marker', 'scan_week_window_validator'].map(gate => ({ gate, waived_by: 'R075' }))

test('#211 scanner：已驗 R075 卡無舊 scan 可過，不進 cooldown／Q2；一般模型列照常讀 scan', t => {
  const f = publicationFixture(t)
  assert.equal(f.publish().status, 0)
  ordinaryLedger(f.root)
  const snapshot = read(f.snapshot)
  assert.equal(fs.existsSync(path.join(f.root, 'ep66/biaotai-scan.json')), false)
  assert.notEqual(snapshot.issued_at, snapshot.selection_week_end, 'fixture 的 issued_at 與選股週不同，才能證明沒有拿 issued_at 猜')
  const loaded = scanLoad(f.root, '2026-12-04')
  assert.equal(loaded.abort, undefined, loaded.abort)
  assert.deepEqual(loaded.calls.map(c => [c.episode, c.stock_id, c.quadrant]), [['EP64', '6278', 2]], 'R075 卡不進 cooldown 列')
  assert.deepEqual(loaded.populations.map(p => p.episode), ['EP64'], 'R075 卡不當 Q2 延續母體')
  assert.equal(loaded.exclusions.length, 1)
  assert.equal(loaded.exclusions[0].episode, 'EP66')
  assert.equal(loaded.exclusions[0].selection_week_end, snapshot.selection_week_end)
  const base = path.basename(f.root)
  assert.equal(loaded.hashes[`${base}/ep66/published-calls.json`], sha(fs.readFileSync(f.snapshot)))
  for (const ref of snapshot.source_refs) assert.equal(loaded.hashes[`${base}/${ref.path}`], ref.sha256)
  assert.match(loaded.stderr, /\[R075\] EP66/u)
  // Current/future selection week: skipped like any other ledger, never feeds itself.
  assert.deepEqual(scanLoad(f.root, snapshot.selection_week_end).exclusions, [])
})

test('#211 scanner：一般已發布模型列缺 scan、只貼豁免旗標、冒稱 owner-ruled 都仍拒', t => {
  const f = publicationFixture(t)
  assert.equal(f.publish().status, 0)
  ordinaryLedger(f.root, { scan: false })
  assert.match(scanLoad(f.root, '2026-12-04').abort, /source scan.*ep64/u)
  ordinaryLedger(f.root, { scan: false, extra: { excluded_from_formal_model_alpha: true, waived_gates: R075_GATES } })
  assert.match(scanLoad(f.root, '2026-12-04').abort, /source scan.*ep64/u, '沒有 source 的豁免旗標不是 owner-ruled 例外')
  ordinaryLedger(f.root, { scan: false, extra: { source: 'owner-ruled-card', owner_ruling_id: 'R075', excluded_from_formal_model_alpha: true,
    waived_gates: R075_GATES, selection_week_end: '2026-10-16', publication_evidence: 'owner-ruling' } })
  assert.match(scanLoad(f.root, '2026-12-04').abort, /R075 owner-ruled-card 尚未正式發布.*ep64/u, '旗標齊全但無發布版本仍拒（R1）')
  ordinaryLedger(f.root, { scan: false, extra: { source: 'owner-ruled-card', owner_ruling_id: 'R075', excluded_from_formal_model_alpha: true,
    waived_gates: R075_GATES, selection_week_end: '2026-10-16', publication_evidence: 'owner-ruling',
    published_versions: [{ url: 'https://www.instagram.com/p/Forged/', published_at: '2026-10-16T21:00:00+08:00' }] } })
  assert.match(scanLoad(f.root, '2026-12-04').abort, /R075 owner-ruled-card 原件驗證未通過.*ep64/u, '旗標齊全但缺原件仍拒')
})

test('#211 scanner：R075 卡換原件、拿掉 scan 豁免或 formal alpha 排除，都不能略過 scan', t => {
  for (const [name, mutate, pattern] of [
    ['換錄音原件', f => fs.appendFileSync(path.join(f.root, 'ep66/owner-ruled-card/recording.md'), ' 改'), /原件驗證未通過.*原件 SHA 不符/u],
    ['換卡', f => fs.writeFileSync(path.join(f.root, 'ep66/owner-ruled-card/card.html'), '<section data-role="quadrants"></section>'), /原件驗證未通過/u],
    ['拿掉 scan 豁免', f => { const s = read(f.snapshot); s.waived_gates = R075_GATES.slice(0, 3); fs.writeFileSync(f.snapshot, JSON.stringify(s)) }, /缺 R075／scan 豁免/u],
    ['冒稱模型績效', f => { const s = read(f.snapshot); s.excluded_from_formal_model_alpha = false; fs.writeFileSync(f.snapshot, JSON.stringify(s)) }, /缺 R075／scan 豁免/u],
    ['改選股週', f => { const s = read(f.snapshot); s.selection_week_end = s.issued_at; fs.writeFileSync(f.snapshot, JSON.stringify(s)) }, /原件驗證未通過.*selection_week_end/u],
  ]) {
    const f = publicationFixture(t)
    assert.equal(f.publish().status, 0)
    assert.equal(scanLoad(f.root, '2026-12-04').abort, undefined, `${name} 前應可過`)
    mutate(f)
    assert.match(scanLoad(f.root, '2026-12-04').abort ?? '', pattern, name)
  }
})

test('#211 R1 scanner：別集目錄冒填已驗 EP66 的 R075 帳本（複製或 symlink）都拒，不借真 ep66 的 PASS', t => {
  for (const [name, plant] of [
    // published_versions 清空，才不會被 verifier 的 shortcode 唯一性檢查順手擋下，凸顯缺的是位置驗證。
    ['複製真帳本、清空發布版本並改選股週', f => {
      const forged = { ...read(f.snapshot), published_versions: [], selection_week_end: '2026-10-02' }
      fs.writeFileSync(path.join(f.root, 'ep64/published-calls.json'), JSON.stringify(forged))
    }],
    ['symlink 指向真帳本', f => fs.symlinkSync(f.snapshot, path.join(f.root, 'ep64/published-calls.json'))],
  ]) {
    const f = publicationFixture(t)
    assert.equal(f.publish().status, 0)
    assert.equal(scanLoad(f.root, '2026-12-04').abort, undefined, `${name} 前應可過`)
    fs.mkdirSync(path.join(f.root, 'ep64'), { recursive: true })
    plant(f)
    const loaded = scanLoad(f.root, '2026-12-04')
    assert.match(loaded.abort ?? '', /R075 owner-ruled-card 帳本位置與集數不符.*ep64/u, `${name}：${JSON.stringify(loaded.exclusions)}`)
  }
})

test('#211 R1 scanner：真 ep66 帳本本身是 symlink 也拒', t => {
  const f = publicationFixture(t)
  assert.equal(f.publish().status, 0)
  const moved = path.join(f.root, 'ep66-ledger-elsewhere.json')
  fs.renameSync(f.snapshot, moved)
  fs.symlinkSync(moved, f.snapshot)
  assert.match(scanLoad(f.root, '2026-12-04').abort ?? '', /帳本位置與集數不符|原件驗證未通過/u)
})

const VERIFY_DIRECT = `
import importlib.util, json, sys
from pathlib import Path
spec = importlib.util.spec_from_file_location('scan_biaotai_211', sys.argv[1])
S = importlib.util.module_from_spec(spec); spec.loader.exec_module(S)
root = Path(sys.argv[2]); path = root / 'ep66' / 'published-calls.json'
payload = json.loads(path.read_text(encoding='utf-8')); payload.update(json.loads(sys.argv[3]))
try:
    S.verify_owner_ruled_card_publication(root, path, 'EP66', S.sha256_file(path), payload)
except S.DataAbort as exc:
    print(json.dumps({'abort': str(exc)})); sys.exit(0)
print(json.dumps({'abort': None}))
`
test('#211 R1 scanner：R075 帳本缺 published_at 或 published_versions 一律拒（不靠 owner proof 補）', t => {
  const f = publicationFixture(t)
  assert.equal(f.publish().status, 0)
  const direct = patch => {
    const r = spawnSync('python3', ['-c', VERIFY_DIRECT, path.join(tools, 'scan_biaotai.py'), f.root, JSON.stringify(patch)],
      { encoding: 'utf8', env: { ...process.env, PODCAST_NODE_BIN: process.execPath } })
    assert.equal(r.status, 0, r.stderr)
    return JSON.parse(r.stdout).abort
  }
  assert.equal(direct({}), null, '已發布真帳本應可過')
  for (const patch of [{ published_at: null }, { published_at: '  ' }, { published_versions: [] }, { published_versions: null }]) {
    assert.match(direct(patch) ?? '', /R075 owner-ruled-card 尚未正式發布.*published_at.*published_versions/u, JSON.stringify(patch))
  }
})

test('#211 R1 scanner：PATH 沒有 node 時靠 PODCAST_NODE_BIN 仍能驗 R075 卡', t => {
  const f = publicationFixture(t)
  assert.equal(f.publish().status, 0)
  const python = spawnSync('python3', ['-c', 'import sys; print(sys.executable)'], { encoding: 'utf8' }).stdout.trim()
  const bin = fs.mkdtempSync(path.join(os.tmpdir(), 'no-node-bin-'))
  t.after(() => fs.rmSync(bin, { recursive: true, force: true }))
  fs.symlinkSync(python, path.join(bin, 'python3'))
  const bare = { PATH: bin, HOME: os.tmpdir() }
  assert.notEqual(spawnSync('/bin/sh', ['-c', 'command -v node'], { env: bare }).status, 0, 'PATH 內不得有 node')
  assert.match(scanLoad(f.root, '2026-12-04', { env: bare, python }).abort ?? '', /verifier 無法執行/u, '負對照：沒有 PODCAST_NODE_BIN 就找不到 node')
  const loaded = scanLoad(f.root, '2026-12-04', { env: { ...bare, PODCAST_NODE_BIN: process.execPath }, python })
  assert.equal(loaded.abort, undefined, loaded.abort)
  assert.equal(loaded.exclusions.length, 1)
  assert.equal(loaded.exclusions[0].episode, 'EP66')
})
