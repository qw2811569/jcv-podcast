import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import test from 'node:test'

const tools = import.meta.dirname
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'))
function fixture(t, episode = 'ep66') {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'owner-card-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  fs.mkdirSync(path.join(root, 'tools'))
  fs.cpSync(path.join(tools, 'lib'), path.join(root, 'tools/lib'), { recursive: true })
  for (const file of ['freeze-published-calls.mjs', 'verify-published-calls.mjs', 'preflight-new-call.mjs']) fs.copyFileSync(path.join(tools, file), path.join(root, 'tools', file))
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
  fs.writeFileSync(path.join(root, 'card.html'), '<!doctype html><section>GOGOLOOK <span>69</span><span>02</span></section>')
  const args = ['--source', 'owner-ruled-card', '--owner-ruling', 'R075', '--card', path.join(root, 'card.html'), '--card-sha256', sha(fs.readFileSync(path.join(root, 'card.html'))), '--roster', path.join(root, 'roster.json'), '--official-list', path.join(root, 'official.json')]
  const run = (tool, extra = args) => spawnSync(process.execPath, [path.join(root, 'tools', `${tool}-published-calls.mjs`), episode, ...extra], { encoding: 'utf8' })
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
  assert.deepEqual(snapshot.window, { start: '2026-10-26', end: '2026-10-30', source: 'episode-registry/market-closure' })
  assert.deepEqual(snapshot.recording_close_window, { start: '2026-10-22', end: '2026-10-29', source: 'R075 EP68 r3 S12 recording cutoff / registry' })
  assert.equal(snapshot.reveal_episode, 'EP68')
  assert.equal(snapshot.published_at, null, '不得補造平台發布時間')
  assert.deepEqual(snapshot.waived_gates, ['card-qa.config', 'card_observation_week_marker', 'card_finalization_gap_marker', 'scan_week_window_validator'].map(gate => ({ gate, waived_by: 'R075' })))
  const verified = f.run('verify', [])
  assert.equal(verified.status, 0, verified.stderr || verified.stdout)
  assert.match(verified.stdout, /PASS.*owner-ruled-card/u)
})

test('verify 拒絕 snapshot 把 card_source 換成未封存的同名檔', t => {
  const f = fixture(t)
  assert.equal(f.run('freeze').status, 0)
  const snapshot = read(f.snapshot)
  snapshot.card_source = 'elsewhere/card.html'
  fs.writeFileSync(f.snapshot, JSON.stringify(snapshot))
  const verified = f.run('verify', [])
  assert.notEqual(verified.status, 0)
  assert.match(verified.stderr, /card_source/u)
})

test('PNG 必須為真 PNG 且 manifest 同集、同 SHA、同名單', t => {
  const f = fixture(t)
  const png = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000b49444154789c636000020000050001a5f645400000000049454e44ae426082', 'hex')
  fs.writeFileSync(path.join(f.root, 'card.png'), png)
  f.json('manifest.json', { episode: 'EP66', card_sha256: sha(png), calls: f.calls })
  const args = [...f.args]
  args[args.indexOf('--card') + 1] = path.join(f.root, 'card.png')
  args[args.indexOf('--card-sha256') + 1] = sha(png)
  args.push('--manifest', path.join(f.root, 'manifest.json'))
  assert.equal(f.run('freeze', args).status, 0)
  assert.equal(f.run('verify', []).status, 0)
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
  const settled = f.run('freeze', ['--source', 'owner-ruled-card', '--settle', '--official-prices', path.join(f.root, 'prices.json')])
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
  assert.equal(f.run('verify', []).status, 0)
})

test('verify 拒絕原件 symlink，即使 SHA 相同也不得讀到封存目錄外', t => {
  const f = fixture(t)
  assert.equal(f.run('freeze').status, 0)
  const snapshot = read(f.snapshot)
  const card = path.join(f.root, snapshot.card_source)
  fs.unlinkSync(card)
  fs.symlinkSync(path.join(f.root, 'card.html'), card)
  const result = f.run('verify', [])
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
  assert.notEqual(valid.run('verify', []).status, 0)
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
    assert.notEqual(f.run('freeze').status, 0)
    assert.deepEqual(fs.readFileSync(f.snapshot), before)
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
    const settled = f.run('freeze', ['--source', 'owner-ruled-card', '--settle', '--official-prices', path.join(f.root, 'prices.json')])
    assert.notEqual(settled.status, 0)
    assert.equal(fs.existsSync(path.join(f.root, 'ep68/scoring-population.json')), false)
    assert.deepEqual(fs.readFileSync(f.snapshot), before)
  })
})
