import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { acquireScorecardLock, resolveWindow, runWeeklyScorecard, scorecardCodeFiles, scorecardDataFiles } from './run-weekly-scorecard.mjs'
import { confirmedDualMarketClosure } from './lib/market-closure.mjs'
import { isIsoDate, nextScorecardEnd, resolveScorecardWindow, SCORECARD_NO_TRADING_WEEK } from './lib/scorecard-window.mjs'

const now = new Date('2026-09-08T20:45:00+08:00')
const suffixes = ['data.csv', 'cumulative-scan.json', 'weekly-scan.json', 'cumulative-events.json', 'weekly-events.json', 'capital-events.json', 'data.json']
const prefix = 'weekly-scorecard-2026-09-08'

test('收據涵蓋實際本地 import 閉包，expected 不由受測清單生成', () => {
  const seen = new Set()
  const visit = (name) => {
    if (seen.has(name)) return
    seen.add(name)
    const source = fs.readFileSync(path.join(import.meta.dirname, name), 'utf8')
    // 對這四支 ESM 的本地 from/import 語法做回歸檢查，不宣稱通用 JS parser。
    for (const match of source.matchAll(/(?:from\s*|import\s*\(\s*|import\s*)['"](\.[^'"]+)['"]/gu)) {
      visit(path.normalize(path.join(path.dirname(name), match[1])))
    }
  }
  for (const entry of ['run-weekly-scorecard.mjs', 'collect-weekly-scorecard.mjs', 'verify-weekly-scorecard.mjs', 'gen-weekly-scorecard.mjs']) visit(entry)
  seen.add('episode-types.json')
  assert.deepEqual([...scorecardCodeFiles].sort(), [...seen].sort())
})
function fixture(t) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'scorecard-runner-'))
  t.after(() => fs.rmSync(base, { recursive: true, force: true }))
  const root = path.join(base, 'self-media', 'podcast')
  fs.mkdirSync(path.join(root, 'tools'), { recursive: true })
  fs.mkdirSync(path.join(root, 'ep51'))
  fs.mkdirSync(path.join(root, 'ep53'))
  fs.mkdirSync(path.join(base, 'docs/podcast'), { recursive: true })
  fs.writeFileSync(path.join(root, '..', '.podcast-local.json'), JSON.stringify({ workspaceRoot: base }))
  fs.copyFileSync(path.join(import.meta.dirname, 'episode-types.json'), path.join(root, 'tools', 'episode-types.json'))
  fs.mkdirSync(path.join(root, 'data'), { recursive: true })
  fs.copyFileSync(path.join(import.meta.dirname, '../data/official-empty-means-zero-fields.json'), path.join(root, 'data', 'official-empty-means-zero-fields.json'))
  for (const name of scorecardCodeFiles.filter(name => name !== 'episode-types.json')) {
    fs.mkdirSync(path.dirname(path.join(root, 'tools', name)), { recursive: true })
    fs.writeFileSync(path.join(root, 'tools', name), 'fixture')
  }
  const entry = (episode, air_date, status) => ({ episode, air_date, weekday: 'wed', slot_type: 'wed', previous_published_episode: `ep${episode - 1}`, status, exception: null })
  fs.writeFileSync(path.join(root, 'episode-registry.json'), JSON.stringify({ schema_version: 1, active_episode: 'ep53', episodes: {
    ep51: entry(51, '2026-09-02', 'published'), ep53: entry(53, '2026-09-09', 'in_production'),
  } }))
  fs.writeFileSync(path.join(base, 'docs/podcast', 'tracking-universe.md'), 'fixture universe')
  fs.writeFileSync(path.join(root, 'holdings-disclosure-ledger.json'), '{}')
  fs.writeFileSync(path.join(root, 'ep51', 'weekly-scorecard-2026-09-01-data.json'), JSON.stringify({ episode: 'EP51', window: { week_start: '2026-08-25', end: '2026-09-01', completeness: 'full' } }))
  const calls = []
  let failRender = false
  let partial = false
  let drift = false
  let corrupt = false
  const execute = async (_, script, args) => {
    calls.push(script)
    const arg = (key) => args[args.indexOf(key) + 1]
    if (script === 'collect-weekly-scorecard.mjs') {
      const dir = arg('--out-dir')
      const ep = arg('--episode')
      const weekStart = arg('--week-start')
      const end = arg('--end')
      if (confirmedDualMarketClosure(end)) throw new Error(`fake collector refused closed date: ${end}`)
      for (const suffix of suffixes) {
        fs.writeFileSync(
          path.join(dir, `weekly-scorecard-${end}-${suffix}`),
          suffix === 'data.json'
            ? JSON.stringify({
                episode: ep.toUpperCase(),
                window: { week_start: weekStart, end, expected_full_end: end, completeness: partial ? 'partial' : 'full' },
              })
            : '{}',
        )
      }
    }
    if (script === 'gen-weekly-scorecard.mjs') {
      if (failRender) throw new Error('render interrupted')
      const dir = arg('--out-dir')
      const ep = arg('--episode')
      const end = arg('--end')
      fs.writeFileSync(path.join(dir, `${ep.toUpperCase()}-每週對帳單-${end}.html`), '<html>fixture</html>')
      fs.writeFileSync(path.join(dir, `${ep.toUpperCase()}-每週對帳單-${end}.jpg`), 'fixture JPG')
      if (drift) fs.writeFileSync(path.join(root, 'holdings-disclosure-ledger.json'), '{"changed":true}')
    }
  }
  const inspect = async () => { if (corrupt) throw new Error('JPG decode failed'); return { width: 1080, height: 1920 } }
  const run = (options = {}) => runWeeklyScorecard({ root, now, mode: 'prepare', execute, inspect, ...options })
  return { root, calls, run, set: (value) => { ({ failRender = false, partial = false, drift = false, corrupt = false } = value) } }
}

test('週二完整窗、7 份資料與真圖片驗收入口；重跑沿用相同 bytes', async t => {
  const f = fixture(t)
  const result = await f.run()
  assert.equal(result.status, 'CARD_READY')
  assert.equal(result.outputs.length, 9)
  assert.equal(result.published, false)
  assert.equal(result.window.week_start, '2026-09-01')
  assert.equal(result.window.end, '2026-09-08')
  assert.match(result.window.label, /2026-09-01.*2026-09-08/)
  const again = await f.run()
  assert.equal(again.disposition, 'EXISTING_VERIFIED')
  assert.equal(f.calls.filter(x => x === 'collect-weekly-scorecard.mjs').length, 1)
  assert.equal(f.calls.filter(x => x === 'gen-weekly-scorecard.mjs').length, 1)
  assert.match(fs.readFileSync(path.join(f.root, '每週對帳單.html'), 'utf8'), /ep53\/每週對帳單\/EP53-每週對帳單-2026-09-08.jpg/)
  assert.equal((await f.run({ mode: 'check', now: new Date('2026-09-10T12:00:00+08:00') })).status, 'CARD_READY')
})

const uuid = '8ecc3f12-42aa-4bad-934b-c48ee4d09220'
const leftovers = [
  `.tmp/weekly-scorecard/latest.json.${uuid}.tmp`,
  `每週對帳單.html.${uuid}.tmp`,
  'ep53/.weekly-scorecard-staging/run-Ab12Cd',
]

function leaveTemp(root, name) {
  const target = path.join(root, name)
  const file = name.endsWith('.tmp') ? target : path.join(target, 'partial')
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, 'interrupted')
  return target
}

for (const name of leftovers) {
  test(`JP-138 清除 ${name}，成品逐位元相同`, async t => {
    t.mock.timers.enable({ apis: ['Date'], now: now.getTime() })
    const clean = fixture(t)
    const retry = fixture(t)
    const baseline = await clean.run()
    const stale = leaveTemp(retry.root, name)
    const keep = ['ep51/.weekly-scorecard-staging/run-Ab12Cd', 'ep53/.weekly-scorecard-staging/run-Ab12Cd-more',
      'ep53/.weekly-scorecard-staging/batch-other', `.tmp/weekly-scorecard/last-success.json.${uuid}.tmp`,
      '每週對帳單.html.invalid.tmp'].map(item => leaveTemp(retry.root, item))
    const log = t.mock.method(console, 'log', () => {})
    assert.deepEqual(await retry.run(), baseline)
    assert.equal(fs.existsSync(stale), false)
    assert.ok(keep.every(file => fs.existsSync(file)))
    assert.deepEqual(log.mock.calls.map(call => call.arguments), [['收掉上次中斷留下的 1 個暫存檔']])
    for (const file of [...baseline.outputs.map(ref => ref.path), 'ep53/weekly-scorecard-delivery.json',
      '.tmp/weekly-scorecard/latest.json', '每週對帳單.html']) {
      assert.deepEqual(fs.readFileSync(path.join(retry.root, file)), fs.readFileSync(path.join(clean.root, file)))
    }
  })
}

test('JP-138 週報拿不到集鎖時三種殘留全保留', async t => {
  const f = fixture(t)
  const stale = leftovers.map(name => leaveTemp(f.root, name))
  const fd = acquireScorecardLock(path.join(f.root, '.tmp/weekly-scorecard/ep53.lock'))
  t.after(() => fs.closeSync(fd))
  await assert.rejects(f.run(), /BUSY/)
  assert.ok(stale.every(file => fs.existsSync(file)))
})

test('JP-138 週報跳過含捷徑的目錄和類型不符的暫存檔，其他照收，成品相同', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: now.getTime() })
  const clean = fixture(t)
  const f = fixture(t)
  const baseline = await clean.run()
  const stale = leaveTemp(f.root, leftovers[0])
  const wrongType = path.join(f.root, leftovers[1])
  fs.mkdirSync(wrongType)
  const link = path.join(leaveTemp(f.root, leftovers[2]), 'link')
  const target = path.join(f.root, 'keep')
  fs.writeFileSync(target, 'untouched')
  fs.symlinkSync(target, link)
  const log = t.mock.method(console, 'log', () => {})
  assert.deepEqual(await f.run(), baseline)
  assert.equal(fs.existsSync(stale), false)
  assert.ok(fs.lstatSync(wrongType).isDirectory())
  assert.ok(fs.lstatSync(link).isSymbolicLink())
  assert.equal(fs.readFileSync(target, 'utf8'), 'untouched')
  assert.deepEqual(fs.readFileSync(path.join(f.root, '每週對帳單.html')), fs.readFileSync(path.join(clean.root, '每週對帳單.html')))
  const messages = log.mock.calls.map(call => call.arguments[0])
  assert.ok(messages.includes('收掉上次中斷留下的 1 個暫存檔'))
  assert.equal(messages.filter(line => /^有 2 個暫存檔沒收：.*symlink/.test(line)).length, 1)
})

test('前一期節目尚未上架仍承接完整對帳資料，不修改 registry', t => {
  const f = fixture(t)
  const registryPath = path.join(f.root, 'episode-registry.json')
  const registry = JSON.parse(fs.readFileSync(registryPath, 'utf8'))
  registry.episodes.ep51.status = 'in_production'
  fs.writeFileSync(registryPath, JSON.stringify(registry))
  const before = fs.readFileSync(registryPath, 'utf8')
  const result = resolveWindow(f.root, 'ep53', now)
  assert.equal(result.previousFile, path.join(f.root, 'ep51', 'weekly-scorecard-2026-09-01-data.json'))
  assert.equal(fs.readFileSync(registryPath, 'utf8'), before)
})

test('最近週三缺檔或 partial 不得退回更早已發布集', t => {
  const f = fixture(t)
  const registryPath = path.join(f.root, 'episode-registry.json')
  const registry = JSON.parse(fs.readFileSync(registryPath, 'utf8'))
  registry.episodes.ep51.status = 'in_production'
  registry.episodes.ep49 = { ...registry.episodes.ep51, episode: 49, air_date: '2026-08-26', status: 'published' }
  fs.writeFileSync(registryPath, JSON.stringify(registry))
  const prior = path.join(f.root, 'ep51', 'weekly-scorecard-2026-09-01-data.json')
  fs.unlinkSync(prior)
  assert.throws(() => resolveWindow(f.root, 'ep53', now), /ep51/)
  for (const completeness of ['partial', 'unknown', undefined]) {
    fs.writeFileSync(prior, JSON.stringify({ episode: 'EP51', window: { week_start: '2026-08-25', end: '2026-09-01', completeness } }))
    assert.throws(() => resolveWindow(f.root, 'ep53', now), /完整對帳窗不連續/)
  }
})

test('partial 不交付，不出圖；收集失敗可再跑', async t => {
  const f = fixture(t)
  f.set({ partial: true })
  await assert.rejects(f.run(), /完整週二/)
  assert.equal(f.calls.includes('gen-weekly-scorecard.mjs'), false)
  assert.equal(fs.existsSync(path.join(f.root, 'ep53', 'weekly-scorecard-delivery.json')), false)
  f.set({})
  assert.equal((await f.run()).status, 'CARD_READY')
})

test('render 失敗保留 frozen raw；retry 不重抓行情', async t => {
  const f = fixture(t)
  f.set({ failRender: true })
  await assert.rejects(f.run(), /render interrupted/)
  f.set({})
  assert.equal((await f.run()).status, 'CARD_READY')
  assert.equal(f.calls.filter(x => x === 'collect-weekly-scorecard.mjs').length, 1)
})

test('正式資料只發布一部分時，以 frozen batch 接續，不生成第二套來源', async t => {
  const f = fixture(t)
  f.set({ failRender: true })
  await assert.rejects(f.run(), /render interrupted/)
  const name = `${prefix}-data.csv`
  fs.copyFileSync(path.join(f.root, 'ep53', '.weekly-scorecard-staging', 'batch-2026-09-08', name), path.join(f.root, 'ep53', name))
  f.set({})
  assert.equal((await f.run()).status, 'CARD_READY')
  assert.equal(f.calls.filter(x => x === 'collect-weekly-scorecard.mjs').length, 1)
})

test('交付 JPG 缺件時只補圖，已交付 raw 與 HTML 保留', async t => {
  const f = fixture(t)
  const first = await f.run()
  fs.unlinkSync(path.join(f.root, 'ep53', '每週對帳單', 'EP53-每週對帳單-2026-09-08.jpg'))
  const second = await f.run()
  assert.deepEqual(second.outputs.slice(0, 8), first.outputs.slice(0, 8))
  assert.equal(f.calls.filter(x => x === 'collect-weekly-scorecard.mjs').length, 1)
  assert.equal(f.calls.filter(x => x === 'gen-weekly-scorecard.mjs').length, 2)
})

test('已交付後來源變動標待複核，固定入口保留最後成功卡與本輪狀態', async t => {
  const f = fixture(t)
  const delivered = await f.run()
  fs.writeFileSync(path.join(f.root, 'holdings-disclosure-ledger.json'), '{"new_disclosure":true}')
  await assert.rejects(f.run(), error => error.code === 'REVIEW_REQUIRED_SOURCE_CHANGED')
  assert.equal(JSON.parse(fs.readFileSync(path.join(f.root, '.tmp/weekly-scorecard/latest.json'))).status, 'REVIEW_REQUIRED_SOURCE_CHANGED')
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(f.root, '.tmp/weekly-scorecard/last-success.json'))), delivered)
  const page = fs.readFileSync(path.join(f.root, '每週對帳單.html'), 'utf8')
  assert.match(page, /現有圖卡保留待複核/)
  assert.match(page, /最近交付 · EP53/)
  assert.match(page, /2026-09-08/)
})

test('週三不與另一 producer 同時收 raw，但可補畫已有完整 raw', async t => {
  const f = fixture(t)
  const wednesday = new Date('2026-09-09T15:01:00+08:00')
  await assert.rejects(f.run({ now: wednesday }), /週三僅補畫/)
  assert.equal(f.calls.includes('collect-weekly-scorecard.mjs'), false)
  assert.match(fs.readFileSync(path.join(f.root, '每週對帳單.html'), 'utf8'), /本輪尚未完成/)
  await f.run()
  fs.unlinkSync(path.join(f.root, 'ep53', 'weekly-scorecard-delivery.json'))
  assert.equal((await f.run({ now: wednesday })).status, 'CARD_READY')
  assert.equal(f.calls.filter(x => x === 'collect-weekly-scorecard.mjs').length, 1)
})

test('來源漂移、JPG 解碼失敗，都不能寫 CARD_READY', async t => {
  for (const option of [{ drift: true }, { corrupt: true }]) {
    const f = fixture(t)
    f.set(option)
    await assert.rejects(f.run(), /來源漂移|decode failed/)
    assert.equal(fs.existsSync(path.join(f.root, 'ep53', 'weekly-scorecard-delivery.json')), false)
    assert.equal(JSON.parse(fs.readFileSync(path.join(f.root, '.tmp', 'weekly-scorecard', 'latest.json'))).status, 'BLOCKED')
  }
})

test('Cowork 已有 brief 而 raw 缺件時，不重收原料', async t => {
  const f = fixture(t)
  fs.mkdirSync(path.join(f.root, 'ep53', 'cowork'))
  fs.writeFileSync(path.join(f.root, 'ep53', 'cowork', 'brief.research.json'), '{}')
  await assert.rejects(f.run(), /Cowork 已收到/)
  assert.equal(f.calls.length, 0)
})

test('日期、前卡窗口、歷史集與 owner 均有檢查', async t => {
  const f = fixture(t)
  assert.throws(() => resolveWindow(f.root, 'auto', new Date('2026-09-08T18:00:00+08:00')), /18:30/)
  assert.throws(() => resolveWindow(f.root, 'ep51', now), /active episode/)
  const dir = path.join(f.root, '.tmp', 'weekly-scorecard')
  fs.mkdirSync(dir, { recursive: true })
  const file = path.join(dir, 'ep53.lock')
  const fd = acquireScorecardLock(file)
  try { await assert.rejects(f.run(), /BUSY/) } finally { fs.closeSync(fd) }
  // 留下空鎖檔也能立即重跑，不要求人為解鎖。
  assert.equal(fs.existsSync(file), true)
  assert.equal((await f.run()).status, 'CARD_READY')
})

test('真跨程序：持鎖程序被終止後 OS 釋放，留檔可接續', { timeout: 6000 }, async t => {
  const f = fixture(t)
  const file = path.join(f.root, 'process.lock')
  const moduleUrl = new URL('./run-weekly-scorecard.mjs', import.meta.url).href
  const script = `import { acquireScorecardLock } from ${JSON.stringify(moduleUrl)}; acquireScorecardLock(${JSON.stringify(file)}); process.stdout.write('HELD'); setInterval(() => {}, 1000);`
  const child = spawn(process.execPath, ['--input-type=module', '-e', script], { stdio: ['ignore', 'pipe', 'pipe'] })
  t.after(() => { if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL') })
  const [chunk] = await once(child.stdout, 'data')
  assert.equal(chunk.toString(), 'HELD')
  assert.throws(() => acquireScorecardLock(file), /BUSY/)
  const closed = once(child, 'close')
  child.kill('SIGKILL')
  await closed
  assert.equal(fs.existsSync(file), true)
  const fd = acquireScorecardLock(file)
  fs.closeSync(fd)
})

test('JP-120 小2：共用空白代表 0 JSON 納入 run-weekly-scorecard 來源清單，漂移必待複核', async t => {
  assert.ok(Array.isArray(scorecardDataFiles) && scorecardDataFiles.includes('data/official-empty-means-zero-fields.json'))
  const f = fixture(t)
  const ready = await f.run()
  assert.ok(ready.inputs.some(ref => ref.path === 'data/official-empty-means-zero-fields.json'))
  fs.appendFileSync(path.join(f.root, 'data/official-empty-means-zero-fields.json'), '\n')
  await assert.rejects(f.run(), /來源已變|待複核/)
})

function setupScheduleFixture(t, wednesdays, seed) {
  const f = fixture(t)
  const entry = (episode, air_date, status, prev) => ({
    episode, air_date, weekday: 'wed', slot_type: 'wed', previous_published_episode: prev, status, exception: null,
  })
  const episodes = {}
  episodes[seed.ep] = entry(Number(seed.ep.slice(2)), seed.air_date, 'published', `ep${Number(seed.ep.slice(2)) - 1}`)
  fs.mkdirSync(path.join(f.root, seed.ep), { recursive: true })
  fs.writeFileSync(
    path.join(f.root, seed.ep, `weekly-scorecard-${seed.end}-data.json`),
    JSON.stringify({
      episode: seed.ep.toUpperCase(),
      window: { week_start: seed.week_start, end: seed.end, expected_full_end: seed.end, completeness: 'full' },
    }),
  )
  let prevEp = seed.ep
  for (const w of wednesdays) {
    episodes[w.ep] = entry(Number(w.ep.slice(2)), w.air_date, w.status ?? 'planned', prevEp)
    fs.mkdirSync(path.join(f.root, w.ep), { recursive: true })
    if (w.status !== 'cancelled') prevEp = w.ep
  }
  const writeRegistry = (active) => {
    fs.writeFileSync(path.join(f.root, 'episode-registry.json'), JSON.stringify({
      schema_version: 1, active_episode: active, episodes,
    }))
  }
  const setStatus = (ep, status) => { episodes[ep].status = status }
  const removeEp = (ep) => { delete episodes[ep] }
  return { ...f, episodes, writeRegistry, setStatus, removeEp }
}

test('測試1 春節五週連續接續（01-26→02-02→02-09無交易→02-16→02-23）', async t => {
  const f = setupScheduleFixture(t, [
    { ep: 'ep91', air_date: '2027-01-27' },
    { ep: 'ep93', air_date: '2027-02-03' },
    { ep: 'ep95', air_date: '2027-02-10' },
    { ep: 'ep97', air_date: '2027-02-17' },
    { ep: 'ep99', air_date: '2027-02-24' },
  ], { ep: 'ep89', air_date: '2027-01-20', week_start: '2027-01-12', end: '2027-01-19' })

  const steps = [
    { ep: 'ep91', tuesday: '2027-01-26', start: '2027-01-19', end: '2027-01-26', status: 'CARD_READY' },
    { ep: 'ep93', tuesday: '2027-02-02', start: '2027-01-26', end: '2027-02-01', status: 'CARD_READY' },
    { ep: 'ep95', tuesday: '2027-02-09', start: '2027-02-01', end: '2027-02-01', status: SCORECARD_NO_TRADING_WEEK },
    { ep: 'ep97', tuesday: '2027-02-16', start: '2027-02-01', end: '2027-02-16', status: 'CARD_READY' },
    { ep: 'ep99', tuesday: '2027-02-23', start: '2027-02-16', end: '2027-02-23', status: 'CARD_READY' },
  ]
  for (const step of steps) {
    f.setStatus(step.ep, 'in_production')
    f.writeRegistry(step.ep)
    const callsBefore = f.calls.length
    const res = await f.run({ episodeArg: step.ep, now: new Date(`${step.tuesday}T18:45:00+08:00`) })
    assert.equal(res.status, step.status, step.ep)
    if (step.tuesday === step.end && step.status !== SCORECARD_NO_TRADING_WEEK) {
      assert.equal(Object.hasOwn(res.window, 'nominal_tuesday'), false, `${step.ep} 平常週不應新增 nominal_tuesday`)
    } else {
      assert.equal(res.window.nominal_tuesday, step.tuesday, step.ep)
    }
    assert.equal(res.window.week_start, step.start, step.ep)
    assert.equal(res.window.end, step.end, step.ep)
    if (step.status === SCORECARD_NO_TRADING_WEEK) {
      assert.equal(f.calls.length, callsBefore, '無交易週不得呼叫 collect/gen/verify')
      assert.deepEqual(res.outputs, [])
      assert.equal(res.closure_basis.nominal_tuesday, '2027-02-09')
      assert.equal(res.closure_basis.last_complete_session, '2027-02-01')
      const preview = fs.readFileSync(path.join(f.root, '每週對帳單.html'), 'utf8')
      assert.match(preview, /本週沒有交易日/)
      assert.doesNotMatch(preview, /EP95-每週對帳單/)
      assert.match(preview, /最近交付 · EP93/)
      const again = await f.run({ episodeArg: step.ep, now: new Date(`${step.tuesday}T18:45:00+08:00`) })
      assert.equal(again.disposition, 'EXISTING_VERIFIED')
      assert.equal(again.status, SCORECARD_NO_TRADING_WEEK)
      const checked = await f.run({ episodeArg: step.ep, mode: 'check', now: new Date(`${step.tuesday}T19:00:00+08:00`) })
      assert.equal(checked.status, SCORECARD_NO_TRADING_WEEK)
      const lastSuccess = JSON.parse(fs.readFileSync(path.join(f.root, '.tmp/weekly-scorecard/last-success.json'), 'utf8'))
      assert.equal(lastSuccess.episode, 'ep93')
    }
    f.setStatus(step.ep, 'published')
  }
})

test('測試2 清明連續接續（03-30→04-06期末04-02→04-13）', async t => {
  const f = setupScheduleFixture(t, [
    { ep: 'ep109', air_date: '2027-03-31' },
    { ep: 'ep111', air_date: '2027-04-07' },
    { ep: 'ep113', air_date: '2027-04-14' },
  ], { ep: 'ep107', air_date: '2027-03-24', week_start: '2027-03-16', end: '2027-03-23' })
  for (const step of [
    { ep: 'ep109', tuesday: '2027-03-30', start: '2027-03-23', end: '2027-03-30' },
    { ep: 'ep111', tuesday: '2027-04-06', start: '2027-03-30', end: '2027-04-02' },
    { ep: 'ep113', tuesday: '2027-04-13', start: '2027-04-02', end: '2027-04-13' },
  ]) {
    f.setStatus(step.ep, 'in_production')
    f.writeRegistry(step.ep)
    const res = await f.run({ episodeArg: step.ep, now: new Date(`${step.tuesday}T18:45:00+08:00`) })
    assert.equal(res.status, 'CARD_READY')
    if (step.tuesday === step.end) {
      assert.equal(Object.hasOwn(res.window, 'nominal_tuesday'), false, `${step.ep} 平常週不應新增 nominal_tuesday`)
    } else {
      assert.equal(res.window.nominal_tuesday, step.tuesday)
    }
    assert.equal(res.window.week_start, step.start)
    assert.equal(res.window.end, step.end)
    f.setStatus(step.ep, 'published')
  }
})

test('測試3 教師節連續接續（09-21→09-28期末09-27→10-05）', async t => {
  const f = setupScheduleFixture(t, [
    { ep: 'ep159', air_date: '2027-09-22' },
    { ep: 'ep161', air_date: '2027-09-29' },
    { ep: 'ep163', air_date: '2027-10-06' },
  ], { ep: 'ep157', air_date: '2027-09-15', week_start: '2027-09-07', end: '2027-09-14' })
  for (const step of [
    { ep: 'ep159', tuesday: '2027-09-21', start: '2027-09-14', end: '2027-09-21' },
    { ep: 'ep161', tuesday: '2027-09-28', start: '2027-09-21', end: '2027-09-27' },
    { ep: 'ep163', tuesday: '2027-10-05', start: '2027-09-27', end: '2027-10-05' },
  ]) {
    f.setStatus(step.ep, 'in_production')
    f.writeRegistry(step.ep)
    const res = await f.run({ episodeArg: step.ep, now: new Date(`${step.tuesday}T18:45:00+08:00`) })
    assert.equal(res.status, 'CARD_READY')
    if (step.tuesday === step.end) {
      assert.equal(Object.hasOwn(res.window, 'nominal_tuesday'), false, `${step.ep} 平常週不應新增 nominal_tuesday`)
    } else {
      assert.equal(res.window.nominal_tuesday, step.tuesday)
    }
    assert.equal(res.window.week_start, step.start)
    assert.equal(res.window.end, step.end)
    f.setStatus(step.ep, 'published')
  }
})

test('測試6 臨時颱風休市走同路徑（不改正式休市表）', t => {
  const f = fixture(t)
  const typhoonClosure = (day) => (day === '2026-09-08'
    ? { last_complete_session: '2026-09-07', reason: '合成颱風假' }
    : null)
  const win = resolveWindow(f.root, 'ep53', new Date('2026-09-08T18:45:00+08:00'), { closureFor: typhoonClosure })
  assert.equal(win.nominalTuesday, '2026-09-08')
  assert.equal(win.end, '2026-09-07')
  assert.equal(win.weekStart, '2026-09-01')
  assert.equal(win.closure.reason, '合成颱風假')
})

test('測試7 2026 下半年 24 個週三回歸：新舊期初與期末完全相同', t => {
  const base = Date.UTC(2026, 6, 22, 12)
  const wednesdays = []
  for (let i = 0; i < 24; i += 1) {
    const airDate = new Date(base + i * 7 * 86_400_000).toISOString().slice(0, 10)
    wednesdays.push({ ep: `ep${51 + i * 2}`, air_date: airDate, status: 'planned' })
  }
  assert.equal(wednesdays[0].air_date, '2026-07-22')
  assert.equal(wednesdays.at(-1).air_date, '2026-12-30')
  assert.equal(wednesdays.length, 24)
  const f = setupScheduleFixture(t, wednesdays, {
    ep: 'ep49', air_date: '2026-07-15', week_start: '2026-07-07', end: '2026-07-14',
  })
  for (const w of wednesdays) {
    const expectedEnd = new Date(Date.parse(`${w.air_date}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10)
    const expectedStart = new Date(Date.parse(`${expectedEnd}T12:00:00Z`) - 7 * 86_400_000).toISOString().slice(0, 10)
    const res = resolveScorecardWindow({ root: f.root, episodeArg: w.ep, registry: { episodes: f.episodes } })
    assert.equal(res.weekStart, expectedStart, w.air_date)
    assert.equal(res.end, expectedEnd, w.air_date)
    assert.equal(res.nominalTuesday, expectedEnd, w.air_date)
    assert.equal(res.strictSevenDays, true, w.air_date)
    fs.writeFileSync(
      path.join(f.root, w.ep, `weekly-scorecard-${expectedEnd}-data.json`),
      JSON.stringify({ episode: w.ep.toUpperCase(), window: { week_start: expectedStart, end: expectedEnd, completeness: 'full' } }),
    )
    f.setStatus(w.ep, 'published')
  }
})

test('測試8 休市表查詢失敗時停下並保留原因，不當開盤', t => {
  const f = fixture(t)
  const broken = () => { throw new Error('holiday table corrupted') }
  assert.throws(() => resolveWindow(f.root, 'ep53', now, { closureFor: broken }), /holiday table corrupted/)
})

test('測試10 停播與缺集：三種組合接續 02-16 與恢復 02-23 七日窗', async t => {
  const makeCase = (mode) => {
    const f = setupScheduleFixture(t, [
      { ep: 'ep91', air_date: '2027-01-27', status: 'published' },
      { ep: 'ep93', air_date: '2027-02-03', status: mode === 'both-cancelled' ? 'cancelled' : 'published' },
      { ep: 'ep95', air_date: '2027-02-10', status: 'cancelled' },
      { ep: 'ep97', air_date: '2027-02-17', status: 'in_production' },
      { ep: 'ep99', air_date: '2027-02-24', status: 'planned' },
    ], { ep: 'ep89', air_date: '2027-01-20', week_start: '2027-01-12', end: '2027-01-19' })
    fs.writeFileSync(path.join(f.root, 'ep91', 'weekly-scorecard-2027-01-26-data.json'), JSON.stringify({
      episode: 'EP91', window: { week_start: '2027-01-19', end: '2027-01-26', expected_full_end: '2027-01-26', completeness: 'full' },
    }))
    if (mode === 'only-0210-cancelled') {
      fs.writeFileSync(path.join(f.root, 'ep93', 'weekly-scorecard-2027-02-01-data.json'), JSON.stringify({
        episode: 'EP93', window: { week_start: '2027-01-26', end: '2027-02-01', expected_full_end: '2027-02-01', completeness: 'full' },
      }))
    }
    if (mode === 'both-absent') {
      f.removeEp('ep93')
      f.removeEp('ep95')
    }
    f.writeRegistry('ep97')
    return f
  }
  for (const [mode, expectedStart] of [
    ['both-cancelled', '2027-01-26'],
    ['both-absent', '2027-01-26'],
    ['only-0210-cancelled', '2027-02-01'],
  ]) {
    const f = makeCase(mode)
    const r97 = await f.run({ episodeArg: 'ep97', now: new Date('2027-02-16T18:45:00+08:00') })
    assert.equal(r97.window.week_start, expectedStart, mode)
    assert.equal(r97.window.end, '2027-02-16', mode)
    f.setStatus('ep97', 'published')
    f.setStatus('ep99', 'in_production')
    f.writeRegistry('ep99')
    const r99 = await f.run({ episodeArg: 'ep99', now: new Date('2027-02-23T18:45:00+08:00') })
    assert.equal(r99.window.week_start, '2027-02-16', mode)
    assert.equal(r99.window.end, '2027-02-23', mode)
  }
})

test('測試11 下一次對帳寫死預期答案（不得用被測函式算 expected）', () => {
  const cases = [
    ['2027-01-26', '2027-01-26', '2027-02-01'],
    ['2027-02-02', '2027-02-01', '2027-02-16'],
    ['2027-03-30', '2027-03-30', '2027-04-02'],
    ['2027-04-06', '2027-04-02', '2027-04-13'],
    ['2027-09-21', '2027-09-21', '2027-09-27'],
    ['2027-09-28', '2027-09-27', '2027-10-05'],
  ]
  for (const [nominal, end, expected] of cases) {
    assert.equal(nextScorecardEnd(nominal, end), expected, `${nominal}/${end}`)
  }
  const doubleCancelledRegistry = {
    episodes: {
      ep91: { episode: 91, air_date: '2027-01-27', slot_type: 'wed', status: 'published' },
      ep93: { episode: 93, air_date: '2027-02-03', slot_type: 'wed', status: 'cancelled' },
      ep95: { episode: 95, air_date: '2027-02-10', slot_type: 'wed', status: 'cancelled' },
      ep97: { episode: 97, air_date: '2027-02-17', slot_type: 'wed', status: 'planned' },
    },
  }
  assert.equal(
    nextScorecardEnd('2027-01-26', '2027-01-26', undefined, { registry: doubleCancelledRegistry }),
    '2027-02-16',
  )
  const plannedRegistry = {
    episodes: {
      ep91: { episode: 91, air_date: '2027-01-27', slot_type: 'wed', status: 'published' },
      ep93: { episode: 93, air_date: '2027-02-03', slot_type: 'wed', status: 'planned' },
    },
  }
  assert.equal(
    nextScorecardEnd('2027-01-26', '2027-01-26', undefined, { registry: plannedRegistry }),
    '2027-02-01',
  )
  const bothAbsentRegistry = {
    episodes: {
      ep91: { episode: 91, air_date: '2027-01-27', slot_type: 'wed', status: 'published' },
      ep97: { episode: 97, air_date: '2027-02-17', slot_type: 'wed', status: 'planned' },
    },
  }
  assert.equal(
    nextScorecardEnd('2027-01-26', '2027-01-26', undefined, { registry: bothAbsentRegistry }),
    '2027-02-16',
  )
  const onlyNoTradingRegistered = {
    episodes: {
      ep93: { episode: 93, air_date: '2027-02-03', slot_type: 'wed', status: 'published' },
      ep95: { episode: 95, air_date: '2027-02-10', slot_type: 'wed', status: 'planned' },
    },
  }
  assert.equal(
    nextScorecardEnd('2027-02-02', '2027-02-01', undefined, { registry: onlyNoTradingRegistered }),
    '2027-02-16',
  )
  // M1: 01-27 有集、02-03 缺集、02-10 cancelled，有無補登 02-17 都必須回 2027-02-16。
  const mixedWithout0217 = {
    episodes: {
      ep91: { episode: 91, air_date: '2027-01-27', slot_type: 'wed', status: 'published' },
      ep95: { episode: 95, air_date: '2027-02-10', slot_type: 'wed', status: 'cancelled' },
    },
  }
  const mixedWith0217 = {
    episodes: {
      ...mixedWithout0217.episodes,
      ep97: { episode: 97, air_date: '2027-02-17', slot_type: 'wed', status: 'planned' },
    },
  }
  assert.equal(
    nextScorecardEnd('2027-01-26', '2027-01-26', undefined, { registry: mixedWithout0217 }),
    '2027-02-16',
  )
  assert.equal(
    nextScorecardEnd('2027-01-26', '2027-01-26', undefined, { registry: mixedWith0217 }),
    '2027-02-16',
  )
})

test('t11 r1 M2：isIsoDate 複用 calendar-date.mjs 正本 assertIsoDate（拒絕陣列與無效日期）', () => {
  assert.equal(isIsoDate('2027-02-01'), true)
  assert.equal(isIsoDate(['2027-02-01']), false)
  assert.equal(isIsoDate('2027-02-30'), false)
})

test('t11 r1 m1：平常沒有休市的週收據 window 欄位與 d8fb32d3 一致（不含 nominal_tuesday）', async t => {
  const f = fixture(t)
  const receipt = await f.run({ episodeArg: 'ep53', now })
  assert.equal(receipt.status, 'CARD_READY')
  assert.deepEqual(Object.keys(receipt.window), ['week_start', 'end', 'label'])
})

test('t11 r1 m2：休市表期末倒退時必須拋錯，不得當作無交易週跨過', t => {
  const f = setupScheduleFixture(t, [
    { ep: 'ep91', air_date: '2027-01-27', status: 'published' },
    { ep: 'ep93', air_date: '2027-02-03', status: 'published' },
    { ep: 'ep95', air_date: '2027-02-10', status: 'published' },
    { ep: 'ep97', air_date: '2027-02-17', status: 'in_production' },
  ], { ep: 'ep89', air_date: '2027-01-20', week_start: '2027-01-12', end: '2027-01-19' })
  fs.writeFileSync(path.join(f.root, 'ep91', 'weekly-scorecard-2027-01-26-data.json'), JSON.stringify({
    episode: 'EP91', window: { week_start: '2027-01-19', end: '2027-01-26', expected_full_end: '2027-01-26', completeness: 'full' },
  }))
  fs.writeFileSync(path.join(f.root, 'ep93', 'weekly-scorecard-2027-02-01-data.json'), JSON.stringify({
    episode: 'EP93', window: { week_start: '2027-01-26', end: '2027-02-01', expected_full_end: '2027-02-01', completeness: 'full' },
  }))
  const reg = { episodes: f.episodes }
  const backwardsClosure = (day) => {
    if (day === '2027-02-02') return { last_complete_session: '2027-02-01', reason: '正常春節前' }
    if (day === '2027-02-09') return { last_complete_session: '2027-01-29', reason: '合成倒退錯誤' }
    return null
  }
  assert.throws(
    () => resolveScorecardWindow({ root: f.root, episodeArg: 'ep95', registry: reg, closureFor: backwardsClosure }),
    /晚於期末/,
  )
  assert.throws(
    () => resolveScorecardWindow({ root: f.root, episodeArg: 'ep97', registry: reg, closureFor: backwardsClosure }),
    /休市表期末倒退/,
  )
  // t11 r2 m1：nextScorecardEnd 往後算同樣不得跳過倒退日期（有無 registry 都要拋錯）。
  assert.throws(
    () => nextScorecardEnd('2027-02-02', '2027-02-01', backwardsClosure),
    /休市表期末倒退/,
  )
  assert.throws(
    () => nextScorecardEnd('2027-02-02', '2027-02-01', backwardsClosure, { registry: reg }),
    /休市表期末倒退/,
  )
})

test('t11 r2 M3：allowOwnBootstrap 複用 loadScorecardData 驗證集號與檔名期末', t => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'scorecard-bootstrap-'))
  t.after(() => fs.rmSync(base, { recursive: true, force: true }))
  fs.mkdirSync(path.join(base, 'ep51'))
  const reg = {
    episodes: {
      ep51: { episode: 51, air_date: '2026-09-02', slot_type: 'wed', status: 'in_production' },
    },
  }
  fs.writeFileSync(
    path.join(base, 'ep51', 'weekly-scorecard-2026-09-01-data.json'),
    JSON.stringify({ episode: 'EP99', window: { week_start: '2026-08-25', end: '2026-09-01' } }),
  )
  assert.throws(
    () => resolveScorecardWindow({ root: base, episodeArg: 'ep51', registry: reg, allowOwnBootstrap: true }),
    /episode=.*EP99/,
  )
  fs.writeFileSync(
    path.join(base, 'ep51', 'weekly-scorecard-2026-09-01-data.json'),
    JSON.stringify({ episode: 'EP51', window: { week_start: '2026-08-25', end: '2026-08-31' } }),
  )
  assert.throws(
    () => resolveScorecardWindow({ root: base, episodeArg: 'ep51', registry: reg, allowOwnBootstrap: true }),
    /檔名截止日 2026-09-01/,
  )
})

test('t11 r1 m3：第一張前卡即使帶 expected_full_end 也仍須通過七日窗檢查', t => {
  const f = setupScheduleFixture(t, [
    { ep: 'ep159', air_date: '2027-09-22', status: 'in_production' },
  ], { ep: 'ep157', air_date: '2027-09-15', week_start: '2027-09-08', end: '2027-09-14' })
  f.writeRegistry('ep159')
  assert.throws(
    () => resolveScorecardWindow({ root: f.root, episodeArg: 'ep159' }),
    /不連續/,
  )
})

test('測試4 週二 18:45 製卡入口缺官方收盤時失敗，不產出原料、圖片與成功收據', async t => {
  const f = fixture(t)
  await assert.rejects(
    runWeeklyScorecard({
      root: f.root,
      episodeArg: 'ep53',
      mode: 'prepare',
      now: new Date('2026-09-08T18:45:00+08:00'),
      execute: async (_, script) => {
        if (script === 'collect-weekly-scorecard.mjs') throw new Error('官方收盤缺件')
        throw new Error(`不應呼叫 ${script}`)
      },
      inspect: async () => { throw new Error('不應呼叫 inspect') },
    }),
    /官方收盤缺件/,
  )
  const epDir = path.join(f.root, 'ep53')
  assert.equal(fs.readdirSync(epDir).some((name) => /^weekly-scorecard-.*-data\.json$/u.test(name)), false)
  assert.equal(fs.existsSync(path.join(epDir, '每週對帳單')), false)
  assert.equal(fs.existsSync(path.join(epDir, 'weekly-scorecard-delivery.json')), false)
})

test('測試12 產製日判斷看標稱週二（02-01拒絕、02-02可產、02-09無交易exit 0）', async t => {
  const f = setupScheduleFixture(t, [
    { ep: 'ep91', air_date: '2027-01-27', status: 'published' },
    { ep: 'ep93', air_date: '2027-02-03', status: 'in_production' },
    { ep: 'ep95', air_date: '2027-02-10', status: 'planned' },
  ], { ep: 'ep89', air_date: '2027-01-20', week_start: '2027-01-12', end: '2027-01-19' })
  fs.writeFileSync(path.join(f.root, 'ep91', 'weekly-scorecard-2027-01-26-data.json'), JSON.stringify({
    episode: 'EP91', window: { week_start: '2027-01-19', end: '2027-01-26', expected_full_end: '2027-01-26', completeness: 'full' },
  }))
  f.writeRegistry('ep93')
  assert.throws(() => resolveWindow(f.root, 'ep93', new Date('2027-02-01T18:45:00+08:00')), /18:30|產製日/)
  const win = resolveWindow(f.root, 'ep93', new Date('2027-02-02T18:45:00+08:00'))
  assert.equal(win.nominalTuesday, '2027-02-02')
  assert.equal(win.end, '2027-02-01')
  const r93 = await f.run({ episodeArg: 'ep93', now: new Date('2027-02-02T18:45:00+08:00') })
  assert.equal(r93.status, 'CARD_READY')
  f.setStatus('ep93', 'published')
  f.setStatus('ep95', 'in_production')
  f.writeRegistry('ep95')
  const r95 = await f.run({ episodeArg: 'ep95', now: new Date('2027-02-09T18:45:00+08:00') })
  assert.equal(r95.status, SCORECARD_NO_TRADING_WEEK)
})
