// 每週對帳單的兩個「前一集」查找各有自己的規則，不走上一個週五 resolver（Codex R18 盤點）：
// - previousCardMarkers 掃集目錄挑最近有對帳卡的較早集，不讀 registry；
// - resolveScorecardWindow 依 episode-registry.json 與官方休市表找前一集完整週三對帳窗，只跳過 cancelled／無交易週。
// 腳本沒有可匯出的函式，所以在複製出來的真實檔案樹裡整支跑；假 token、假 fetch 攔截所有 HTTP，絕不連網。
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

const TOOLS = import.meta.dirname
const LIBS = ['workspace-roots.mjs', 'episode-artifacts.mjs', 'calendar-date.mjs', 'sha256.mjs', 'market-closure.mjs', 'emergency-closures.mjs', 'emergency-closures.json', 'scorecard-window.mjs', 'disclosure-ledger.mjs', 'scorecard-sources.mjs', 'weekly-scorecard-dividend.mjs', 'official-capital-events.mjs', 'input-tolerance.mjs', 'telegram-transport.mjs', 'strict-number.mjs', 'market-fetch.mjs', 'official-vm-transport.mjs', 'postclose-step-result.mjs', 'tpex-corporate-actions.mjs']

function fixture(t) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'weekly-scorecard-prior-'))
  t.after(() => fs.rmSync(base, { recursive: true, force: true }))
  const podcast = path.join(base, 'repo/docs/self-media/podcast')
  // 被執行的腳本要是真實檔案：symlink 會讓 import.meta.url 走回正式樹，讀到正式資料。
  fs.mkdirSync(path.join(podcast, 'tools/lib'), { recursive: true })
  fs.copyFileSync(path.join(TOOLS, 'collect-weekly-scorecard.mjs'), path.join(podcast, 'tools/collect-weekly-scorecard.mjs'))
  for (const name of LIBS) fs.copyFileSync(path.join(TOOLS, 'lib', name), path.join(podcast, 'tools/lib', name))
  fs.mkdirSync(path.join(base, 'repo/docs/podcast'), { recursive: true })
  // 正式追蹤池在主 repo，self-media 的 CI 拿不到；寫一份最小合法表（10 欄、一檔）。
  fs.writeFileSync(path.join(base, 'repo/docs/podcast/tracking-universe.md'), [
    'universe_version: fixture-1', '',
    '| # | 代碼 | 名稱 | 來源 | 標籤 | 估值 | 狀態 | 事件 | 警訊 | 加入日 |',
    '|---|---|---|---|---|---|---|---|---|---|',
    '| 1 | 2330 | 台積電 | fixture | AI | PE | 主攻 | 法說 | 無 | 2026-01-05 |', '',
  ].join('\n'))
  fs.writeFileSync(path.join(base, 'repo/.env.local'), 'FINMIND_TOKEN=fixture-never-sent\n')
  fs.writeFileSync(path.join(podcast, 'holdings-disclosure-ledger.json'), JSON.stringify({
    states: ['持有'], events: [{ code: '2330', state: '持有', effective_date: '2026-01-05', episode: 'EP40', source: 'fixture' }],
  }))
  for (const episode of ['ep58', 'ep59', 'ep60', 'ep61']) fs.mkdirSync(path.join(podcast, episode))
  const write = (relative, text) => fs.writeFileSync(path.join(podcast, relative), text)
  const data = (episode, weekStart, end) => write(`${episode}/weekly-scorecard-${end}-data.json`, JSON.stringify({
    episode: episode.toUpperCase(), window: { week_start: weekStart, end }, generated_at_asia_taipei: `${end}T19:00:00+08:00`,
  }))
  const fetchLogFile = path.join(base, 'fetch-log.txt')
  const preload = path.join(base, 'fake-fetch.mjs')
  fs.writeFileSync(preload, `import fs from 'node:fs'
const FROZEN_MS = Date.parse('2026-10-06T19:00:00+08:00')
const RealDate = Date
class FrozenDate extends RealDate {
  constructor(...args) {
    if (args.length === 0) super(FROZEN_MS)
    else super(...args)
  }
  static now() { return FROZEN_MS }
}
globalThis.Date = FrozenDate
const logFile = ${JSON.stringify(fetchLogFile)}
globalThis.fetch = async (input) => {
  fs.appendFileSync(logFile, String(input) + '\\n')
  throw new Error('OFFLINE_TEST_BLOCKED ' + String(input))
}
`)
  const run = () => spawnSync(process.execPath, ['--import', preload, path.join(podcast, 'tools/collect-weekly-scorecard.mjs'), '--episode', 'ep61'],
    { encoding: 'utf8', timeout: 20_000, env: {
      ...process.env,
      PODCAST_WORKSPACE_ROOT: path.join(base, 'repo'),
      PODCAST_ENV_FILE: path.join(base, 'repo/.env.local'),
    } })
  const fetchLog = () => fs.existsSync(fetchLogFile)
    ? fs.readFileSync(fetchLogFile, 'utf8').trim().split('\n').filter(Boolean)
    : []
  const clearFetchLog = () => fs.rmSync(fetchLogFile, { force: true })
  return { podcast, write, data, run, fetchLog, clearFetchLog, remove: relative => fs.rmSync(path.join(podcast, relative)) }
}

test('週報前卡查找：挑集號最近、有對帳卡的較早集（不讀 registry）；那一集沒卡就往前一集', (t) => {
  const f = fixture(t)
  assert.equal(fs.existsSync(path.join(f.podcast, 'episode-registry.json')), false, '前提：沒有 registry 也照樣查得到')
  f.write('ep58/EP58-每週對帳單-2026-09-22.html', '<html></html>')
  f.write('ep60/EP60-每週對帳單-2026-09-29.html', '<html></html>')
  let result = f.run()
  assert.equal(result.status, 2)
  assert.match(result.stderr, /EP60-每週對帳單-2026-09-29\.html 缺同日 scorecard data JSON/u)
  // 對照組：EP60 沒有卡，EP59 也沒有，查找要跳到 EP58，不是停在集號 −1。
  f.remove('ep60/EP60-每週對帳單-2026-09-29.html')
  result = f.run()
  assert.equal(result.status, 2)
  assert.match(result.stderr, /EP58-每週對帳單-2026-09-22\.html 缺同日 scorecard data JSON/u)
  assert.deepEqual(f.fetchLog(), [])
})

test('週報前一份對帳窗：依 registry 找前集；缺卡且非停播或無交易週必須停下，不得跳過', (t) => {
  const f = fixture(t)
  const entry = (episode, air_date, slot_type, status) => ({
    episode, air_date, weekday: slot_type, slot_type, previous_published_episode: `ep${episode - 1}`, status, exception: null,
  })
  const writeRegistry = (overrides = {}) => f.write('episode-registry.json', JSON.stringify({
    schema_version: 1,
    active_episode: 'ep61',
    episodes: {
      ep58: entry(58, '2026-09-23', 'wed', 'published'),
      ep59: entry(59, '2026-09-25', 'fri', 'published'),
      ep60: entry(60, '2026-09-30', 'wed', 'published'),
      ep61: entry(61, '2026-10-07', 'wed', 'in_production'),
      ...overrides,
    },
  }))
  const dataFull = (episode, weekStart, end) => f.write(`${episode}/weekly-scorecard-${end}-data.json`, JSON.stringify({
    episode: episode.toUpperCase(),
    window: { week_start: weekStart, end, expected_full_end: end, completeness: 'full' },
    generated_at_asia_taipei: `${end}T19:00:00+08:00`,
  }))
  writeRegistry()
  dataFull('ep58', '2026-09-15', '2026-09-22')
  // 1) 最近週三 ep60 是 partial：必須擋下，exit 2。
  f.data('ep60', '2026-09-22', '2026-09-25')
  let result = f.run()
  assert.equal(result.status, 2)
  assert.match(result.stderr, /ep60|2026-09-29/u)
  // 2) 最近週三 ep60 缺檔、既不是 cancelled 也不是無交易週：必須停下，不得跳到 ep58。
  f.remove('ep60/weekly-scorecard-2026-09-25-data.json')
  result = f.run()
  assert.equal(result.status, 2)
  assert.match(result.stderr, /ep60/u)
  // 3) ep60 標記 cancelled 且 ep58 正常：可跨過 ep60，進入假 fetch 查詢 2026-10-06（絕不連真網路）。
  assert.deepEqual(f.fetchLog(), [])
  writeRegistry({ ep60: entry(60, '2026-09-30', 'wed', 'cancelled') })
  f.clearFetchLog()
  result = f.run()
  assert.equal(result.status, 2)
  assert.doesNotMatch(result.stderr, /找不到.*ep60|缺.*ep60/u)
  assert.match(result.stderr, /OFFLINE_TEST_BLOCKED/u)
  const urls = f.fetchLog()
  assert.ok(urls.length > 0, '應透過假 fetch 嘗試查詢官方收盤')
  assert.ok(urls.some((u) => u.includes('20261006') || u.includes('2026%2F10%2F06') || u.includes('2026/10/06')), urls.join('\n'))
})

test('週報無交易週（2027-02-10）：不帶日期直接 exit 0 且不寫任何檔案', (t) => {
  const f = fixture(t)
  const entry = (episode, air_date, status) => ({
    episode, air_date, weekday: 'wed', slot_type: 'wed', previous_published_episode: `ep${episode - 1}`, status, exception: null,
  })
  f.write('episode-registry.json', JSON.stringify({
    schema_version: 1,
    active_episode: 'ep61',
    episodes: {
      ep59: entry(59, '2027-02-03', 'published'),
      ep61: entry(61, '2027-02-10', 'in_production'),
    },
  }))
  f.write('ep59/weekly-scorecard-2027-02-01-data.json', JSON.stringify({
    episode: 'EP59',
    window: { week_start: '2027-01-26', end: '2027-02-01', expected_full_end: '2027-02-01', completeness: 'full' },
    generated_at_asia_taipei: '2027-02-02T19:00:00+08:00',
  }))
  const result = f.run()
  assert.equal(result.status, 0, result.stderr)
  assert.match(result.stdout, /NO_TRADING_WEEK/)
  assert.deepEqual(fs.readdirSync(path.join(f.podcast, 'ep61')), [])
  assert.deepEqual(f.fetchLog(), [])
})
