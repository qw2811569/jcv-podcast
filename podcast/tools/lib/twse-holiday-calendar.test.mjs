import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import { appReleaseCalendarReceipt, prepareResearchMainlineCalendar } from '../prepare-research-mainline-calendar.mjs'
import { validateForecastWindow } from '../prepare-friday-release.mjs'
import { validateObservationWindow } from '../q3-confirmation-shadow.mjs'
import { ARCHIVED_TWSE_HOLIDAY_SCHEDULES, combineHolidaySchedules, readArchivedHolidaySchedule } from './twse-holiday-calendar.mjs'
import { isResearchMainlineTradingDay, parseResearchMainlineTradingCalendar, researchMainlineCalendarName,
  researchMainlineCalendarYears, resolveResearchMainlineExecutionWindow, RESEARCH_MAINLINE_V3_CALENDAR_CONTRACT,
  TWSE_HOLIDAY_SCHEDULE_YEARS_SCHEMA, twseHolidayScheduleYearUrl } from './research-mainline-strategy.mjs'

// 全部是官方回的原文：openapi-2027／year-* 為 2026-11-25(Wed) 12:14 CST 實抓，2026 OpenAPI 版為 11/12 封存。
const FIX = path.resolve(import.meta.dirname, '../fixtures/twse-holiday-schedule')
const fixture = name => fs.readFileSync(path.join(FIX, name))
const OPENAPI = RESEARCH_MAINLINE_V3_CALENDAR_CONTRACT.source
const openapi2026 = readArchivedHolidaySchedule(2026).bytes
const openapi2027 = fixture('openapi-2027.json')
const year2026 = fixture('year-2026.json')
const year2027 = fixture('year-2027.json')
const year2028Empty = fixture('year-2028-empty.json')
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const json = bytes => new Response(bytes, { status: 200, headers: { 'content-type': 'application/json;charset=UTF-8' } })
const V3_EXIT = 'LAST_TWSE_TRADING_DAY_OF_WEEK_CLOSE'
const windowOf = (selectionDate, calendar, exitRule = V3_EXIT) => resolveResearchMainlineExecutionWindow({ selectionDate,
  entryTiming: 'FIRST_TRADING_DAY_OPEN', exitRule, calendar })
const year2026Part = { year: 2026, source: twseHolidayScheduleYearUrl(2026), bytes: year2026 }
const openapi2027Part = { year: 2027, source: OPENAPI, bytes: openapi2027 }
const crossYear = () => combineHolidaySchedules([year2026Part, openapi2027Part])

function episode(t, airDate) {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'twse-cal-')), root = path.join(repo, 'podcast')
  t.after(() => fs.rmSync(repo, { recursive: true, force: true }))
  fs.mkdirSync(path.join(root, 'ep90'), { recursive: true })
  fs.writeFileSync(path.join(root, 'episode-registry.json'), JSON.stringify({ active_episode: 'ep90',
    episodes: { ep90: { episode: 90, air_date: airDate, slot_type: 'fri', status: 'in_production' } } }))
  fs.writeFileSync(path.join(repo, '.podcast-local.json'), JSON.stringify({ recordingNotionWriter: 'claude-app' }))
  const rel = `ep90/research-mainline-trading-calendar-${airDate}.json`
  return { root, rel, file: path.join(root, rel), put: bytes => fs.writeFileSync(path.join(root, rel), bytes) }
}

// 官方兩個端點的替身；byYear 沒給的年度視為端點故障。
function official({ openapi = openapi2027, byYear = {} } = {}) {
  const urls = []
  const request = async url => {
    urls.push(url)
    if (url === OPENAPI) return json(openapi)
    const value = byYear[new URL(url).searchParams.get('date').slice(0, 4)]
    if (typeof value === 'function') return value()
    if (value === undefined) return new Response('blocked', { status: 403 })
    return json(value)
  }
  return { urls, request }
}

// 選集日前一天週四 19:00 台北，就是正式機取日曆的第一個時點。
const prepare = (f, airDate, opts) => {
  const thursday = new Date(`${airDate}T11:00:00Z`)
  thursday.setUTCDate(thursday.getUTCDate() - 1)
  return prepareResearchMainlineCalendar({ podcastDir: f.root, now: thursday, write: true, ...opts })
}
const blocked = (f, result, pattern) => {
  assert.equal(result.status, 'SOURCE_UNAVAILABLE')
  assert.match(result.error, pattern)
  assert.equal(fs.existsSync(f.file), false, '擋下時不得留下日曆檔')
}

test('官方兩種格式逐日同義：2026 封存 OpenAPI＝官網年度版，2027 亦同', () => {
  for (const [a, b, year] of [[openapi2026, year2026, 2026], [openapi2027, year2027, 2027]]) {
    const left = parseResearchMainlineTradingCalendar(a), right = parseResearchMainlineTradingCalendar(b)
    assert.equal(left.year, year)
    assert.deepEqual(right.years, [year])
    assert.deepEqual(left.closed_dates, right.closed_dates)
    assert.deepEqual(left.trading_exception_dates, right.trading_exception_dates)
    assert.deepEqual([left.sources, right.sources], [[OPENAPI], [twseHolidayScheduleYearUrl(year)]], '來源由格式決定')
    for (const date of left.closed_dates) assert.equal(researchMainlineCalendarName(left, date), researchMainlineCalendarName(right, date))
  }
})

test('需要的年度由選集日與次週 Mon–Fri 決定', () => {
  assert.deepEqual(researchMainlineCalendarYears('2026-11-27'), [2026])
  assert.deepEqual(researchMainlineCalendarYears('2026-12-18'), [2026])
  assert.deepEqual(researchMainlineCalendarYears('2026-12-25'), [2026, 2027])
  assert.deepEqual(researchMainlineCalendarYears('2027-01-01'), [2027])
  assert.deepEqual(researchMainlineCalendarYears('2027-01-08'), [2027])
  assert.deepEqual(researchMainlineCalendarYears('2027-12-31'), [2027, 2028])
})

test('2026-11-27 選集、OpenAPI 只回 2027：照年度取官網 2026 原件，11/27 是交易日', async t => {
  const f = episode(t, '2026-11-27'), net = official({ byYear: { 2026: year2026 } })
  const result = await prepare(f, '2026-11-27', net)
  assert.equal(result.status, 'WRITTEN')
  assert.deepEqual(net.urls, [OPENAPI, twseHolidayScheduleYearUrl(2026)])
  assert.deepEqual(result.sources, [{ year: 2026, source: twseHolidayScheduleYearUrl(2026), source_state: 'official_year_fetch', sha256: sha(year2026) }])
  assert.deepEqual(fs.readFileSync(f.file), year2026, '單一年度存官方原文，不改寫')
  const calendar = parseResearchMainlineTradingCalendar(fs.readFileSync(f.file))
  assert.equal(isResearchMainlineTradingDay(calendar, '2026-11-27'), true)
  assert.equal(isResearchMainlineTradingDay(calendar, '2026-12-25'), false)
  assert.deepEqual(windowOf('2026-11-27', calendar), { entry_date: '2026-11-30', exit_date: '2026-12-04', skipped_closed_dates: [] })
  assert.equal(appReleaseCalendarReceipt(f.root, 'ep90').sha256, sha(year2026))
  const again = await prepare(f, '2026-11-27', net)
  assert.equal(again.status, 'READY')
  assert.equal(net.urls.length, 2, '已有原件只驗證，不再抓')
})

test('官方只回 2027 版或年度端點故障：用封存、SHA 釘住的 2026 原件', async t => {
  const cases = {
    '年度端點也只回 2027': { byYear: { 2026: year2027 } },
    '年度端點說該年無資料': { byYear: { 2026: Buffer.from(JSON.stringify({ ...JSON.parse(year2028Empty), date: '20260101', title: '115 年市場開休市日期', queryYear: 2026 })) } },
    '年度端點 200 但 stat 說沒有資料': { byYear: { 2026: Buffer.from('{"stat":"很抱歉，沒有符合條件的資料!"}') } },
    '年度端點 HTTP 403': {},
    '年度端點回 HTML': { byYear: { 2026: () => new Response('<html>', { status: 200, headers: { 'content-type': 'text/html' } }) } },
    '年度端點連不上': { byYear: { 2026: () => { throw Error('ECONNRESET') } } },
  }
  for (const [name, net] of Object.entries(cases)) await t.test(name, async st => {
    const f = episode(st, '2026-11-27')
    const result = await prepare(f, '2026-11-27', official(net))
    assert.equal(result.status, 'WRITTEN')
    assert.equal(result.sha256, '7644c1a8af784c09f54670fd7413f536b13eb76c54d658058e8873d1aee32117')
    assert.deepEqual(result.sources.map(row => [row.year, row.source_state, row.source]), [[2026, 'archived_original', OPENAPI]])
    assert.equal(result.source_state, 'archived_original', '退用封存版不得對外標成官方抓取')
    const calendar = parseResearchMainlineTradingCalendar(fs.readFileSync(f.file))
    assert.equal(isResearchMainlineTradingDay(calendar, '2026-11-27'), true)
    assert.equal(isResearchMainlineTradingDay(calendar, '2026-12-25'), false)
  })
})

test('封存原件 SHA 不符、年度不對都擋；不寫日曆檔', async t => {
  const pinned = ARCHIVED_TWSE_HOLIDAY_SCHEDULES[2026]
  const bytesOf = {
    '改一個字、長度相同': [Buffer.from(openapi2026.toString().replace('"Date":"1151225"', '"Date":"1151224"')), {}, /2026 年 TWSE 休市表 SHA 不符/u],
    '少一列': [Buffer.from(JSON.stringify(JSON.parse(openapi2026).slice(1))), {}, /2026 年 TWSE 休市表 SHA 不符/u],
    'SHA 對但年度是 2027': [openapi2027, { sha256: sha(openapi2027), bytes: openapi2027.length }, /2026 年 TWSE 休市表其實是 2027 年/u],
  }
  for (const [name, [bytes, override, pattern]] of Object.entries(bytesOf)) await t.test(name, async st => {
    const f = episode(st, '2026-11-27'), tampered = path.join(f.root, 'tampered.json')
    fs.writeFileSync(tampered, bytes)
    blocked(f, await prepare(f, '2026-11-27', { ...official(), archive: { 2026: { ...pinned, ...override, file: pathToFileURL(tampered) } } }), pattern)
  })
})

test('年度對不上、又沒有同年度原件：照樣擋，不外推', async t => {
  const f = episode(t, '2026-11-27')
  blocked(f, await prepare(f, '2026-11-27', { ...official({ byYear: { 2026: year2027 } }), archive: {} }), /缺 2026 年官方休市表.*回的是 2027 年.*不得外推/u)
  const later = episode(t, '2028-01-07')
  blocked(later, await prepare(later, '2028-01-07', official({ byYear: { 2028: year2028Empty } })), /缺 2028 年官方休市表.*2028 年尚無資料/u)
})

test('年度端點回同年度但看不懂的內容：擋，不拿舊原件蓋過官方改版', async t => {
  const revised = JSON.parse(year2026)
  revised.data.push(['2026-12-31', '市場試辦延長交易', ''])
  revised.total += 1
  const f = episode(t, '2026-11-27')
  blocked(f, await prepare(f, '2026-11-27', official({ byYear: { 2026: Buffer.from(JSON.stringify(revised)) } })), /2026-12-31「市場試辦延長交易」無法判定/u)
  const broken = episode(t, '2026-11-27')
  blocked(broken, await prepare(broken, '2026-11-27', official({ byYear: { 2026: Buffer.from('{broken') } })), /不是合法 JSON/u)
})

test('OpenAPI 取不到：整輪停、不啟用備援，跟原本一樣', async t => {
  const f = episode(t, '2026-11-27')
  let calls = 0
  blocked(f, await prepare(f, '2026-11-27', { request: async () => { calls += 1; throw Error('ETIMEDOUT') } }), /ETIMEDOUT/u)
  assert.equal(calls, 1)
})

test('2027-01-08 選集用 2027 版：OpenAPI 原文一份、只抓一次', async t => {
  const f = episode(t, '2027-01-08'), net = official()
  const result = await prepare(f, '2027-01-08', net)
  assert.equal(result.status, 'WRITTEN')
  assert.deepEqual(net.urls, [OPENAPI])
  assert.deepEqual(fs.readFileSync(f.file), openapi2027)
  assert.deepEqual(result.years, [2027])
  assert.deepEqual(windowOf('2027-01-08', parseResearchMainlineTradingCalendar(openapi2027)),
    { entry_date: '2027-01-11', exit_date: '2027-01-15', skipped_closed_dates: [] })
})

test('2026-12-18 選集窗口 12/21–12/24 不跨年，單一年度就過', async t => {
  const f = episode(t, '2026-12-18')
  assert.equal((await prepare(f, '2026-12-18', official({ byYear: { 2026: year2026 } }))).status, 'WRITTEN')
  assert.deepEqual(windowOf('2026-12-18', parseResearchMainlineTradingCalendar(fs.readFileSync(f.file))),
    { entry_date: '2026-12-21', exit_date: '2026-12-24', skipped_closed_dates: ['2026-12-25'] })
})

test('窗口跨年：兩年原件都在才過，各自 SHA 可回驗，窗口 12/28–12/31、2027-01-01 休市', async t => {
  for (const [name, byYear, first] of [['官網年度版', { 2026: year2026 }, year2026], ['封存版', {}, openapi2026]]) await t.test(name, async st => {
    const f = episode(st, '2026-12-25'), net = official({ byYear })
    const result = await prepare(f, '2026-12-25', net)
    assert.equal(result.status, 'WRITTEN')
    assert.deepEqual(net.urls, [OPENAPI, twseHolidayScheduleYearUrl(2026)])
    assert.deepEqual(result.years, [2026, 2027])
    const saved = JSON.parse(fs.readFileSync(f.file))
    assert.equal(saved.schema, TWSE_HOLIDAY_SCHEDULE_YEARS_SCHEMA)
    assert.deepEqual(saved.originals.map(row => [row.year, row.sha256]), [[2026, sha(first)], [2027, sha(openapi2027)]])
    assert.deepEqual(saved.originals.map(row => Buffer.from(row.raw, 'utf8')), [first, openapi2027], '官方原文一個 byte 都不能變')
    const calendar = parseResearchMainlineTradingCalendar(fs.readFileSync(f.file))
    assert.equal(calendar.year, null)
    assert.deepEqual(windowOf('2026-12-25', calendar), { entry_date: '2026-12-28', exit_date: '2026-12-31', skipped_closed_dates: ['2027-01-01'] })
    assert.equal(isResearchMainlineTradingDay(calendar, '2026-12-25'), false)
    assert.equal(researchMainlineCalendarName(calendar, '2027-01-01'), '中華民國開國紀念日')
    assert.equal(researchMainlineCalendarName(calendar, '2026-12-28'), null)
    assert.throws(() => isResearchMainlineTradingDay(calendar, '2028-01-03'), /只涵蓋 2026、2027，不得外推 2028-01-03/u)
    assert.deepEqual(validateObservationWindow('2026-12-25', { start: '2026-12-28', end: '2026-12-31' }, fs.readFileSync(f.file)),
      ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31'])
    assert.equal(appReleaseCalendarReceipt(f.root, 'ep90').sha256, sha(fs.readFileSync(f.file)))
    assert.equal((await prepare(f, '2026-12-25', net)).status, 'READY')
  })
  // v2 沒有週五休市的結算規則，合併後仍要交裁決，不因跨年放行。
  assert.throws(() => windowOf('2026-12-25', parseResearchMainlineTradingCalendar(crossYear()), 'SAME_WEEK_FRIDAY_CLOSE'),
    error => error.code === 'CALENDAR_RULING_REQUIRED')
})

test('窗口跨年缺任何一年就擋：抓不到、單年檔、外推都不行', async t => {
  const noOld = episode(t, '2026-12-25')
  blocked(noOld, await prepare(noOld, '2026-12-25', { ...official(), archive: {} }), /缺 2026 年官方休市表/u)
  const noNew = episode(t, '2026-12-25')
  blocked(noNew, await prepare(noNew, '2026-12-25', official({ openapi: openapi2026,
    byYear: { 2027: Buffer.from(JSON.stringify({ ...JSON.parse(year2028Empty), date: '20270101', title: '116 年市場開休市日期', queryYear: 2027 })) } })), /缺 2027 年官方休市表.*尚無資料/u)
  for (const bytes of [openapi2026, year2026, openapi2027]) {
    const f = episode(t, '2026-12-25')
    f.put(bytes)
    const result = await prepare(f, '2026-12-25', official())
    assert.equal(result.status, 'SOURCE_INVALID')
    assert.match(result.error, /!= selection year 2026、2027/u)
    assert.throws(() => appReleaseCalendarReceipt(f.root, 'ep90'), /!= selection year/u)
  }
  assert.throws(() => windowOf('2026-12-25', parseResearchMainlineTradingCalendar(openapi2026)), /只涵蓋 2026，不得外推 2027-01-01/u)
  assert.throws(() => windowOf('2026-12-25', parseResearchMainlineTradingCalendar(openapi2027)), /只涵蓋 2027，不得外推 2026-12-28/u)
  const single = episode(t, '2026-11-27')
  single.put(crossYear())
  assert.equal((await prepare(single, '2026-11-27', official())).status, 'SOURCE_INVALID', '不跨年的集不收兩年檔')
})

test('跨年檔任何一份被動過都擋', () => {
  const reject = (change, pattern) => {
    const value = JSON.parse(crossYear())
    change(value)
    assert.throws(() => parseResearchMainlineTradingCalendar(JSON.stringify(value)), pattern)
  }
  assert.deepEqual(parseResearchMainlineTradingCalendar(crossYear()).years, [2026, 2027])
  reject(v => { v.originals[0].raw = v.originals[0].raw.replace('2026-12-25', '2026-12-24') }, /2026 年官方原件 SHA 不符/u)
  reject(v => { v.originals[1].raw = v.originals[1].raw.replace('1160101', '1160104') }, /2027 年官方原件 SHA 不符/u)
  reject(v => { v.originals[1].sha256 = '0'.repeat(64) }, /2027 年官方原件 SHA 不符/u)
  reject(v => { v.originals.pop() }, /恰好有兩個年度/u)
  reject(v => { v.originals.push(v.originals[1]) }, /恰好有兩個年度/u)
  reject(v => { v.originals.reverse() }, /相鄰年度/u)
  reject(v => { v.originals[1] = v.originals[0] }, /相鄰年度/u)
  reject(v => { v.originals[1].year = 2028 }, /相鄰年度/u)
  for (const source of ['https://example.com/holiday', twseHolidayScheduleYearUrl(2025), OPENAPI]) {
    reject(v => { v.originals[0].source = source }, /與原件格式對應的官方來源/u)
  }
  reject(v => { v.originals[1].source = twseHolidayScheduleYearUrl(2027) }, /與原件格式對應的官方來源/u)
  reject(v => { v.note = '手動補' }, /trading_calendar_years/u)
  // 原文與 SHA 一起換成另一年：年度仍對不上。
  reject(v => { v.originals[0].raw = openapi2027.toString(); v.originals[0].sha256 = sha(openapi2027) }, /宣告 2026 年，原件是 2027 年/u)
  assert.throws(() => parseResearchMainlineTradingCalendar(JSON.stringify({ schema: TWSE_HOLIDAY_SCHEDULE_YEARS_SCHEMA, originals: [
    { year: 2026, source: OPENAPI, sha256: sha(crossYear()), raw: crossYear().toString() },
    { year: 2027, source: OPENAPI, sha256: sha(openapi2027), raw: openapi2027.toString() }] })), /宣告 2026 年/u)
})

test('官網年度版的信封與列自相矛盾就擋', () => {
  const reject = (change, pattern) => {
    const value = JSON.parse(year2026)
    change(value)
    assert.throws(() => parseResearchMainlineTradingCalendar(JSON.stringify(value)), pattern)
  }
  reject(v => { v.stat = 'no data' }, /沒有資料：no data/u)
  reject(v => { delete v.stat }, /不一致/u)
  reject(v => { v.queryYear = 2027 }, /不一致/u)
  reject(v => { v.date = '20270101' }, /不一致/u)
  reject(v => { v.title = '116 年市場開休市日期' }, /不一致/u)
  reject(v => { v.fields = ['名稱', '日期', '說明'] }, /不一致/u)
  reject(v => { v.total = 26 }, /不一致/u)
  reject(v => { v.data[0][0] = '2027-01-01' }, /不在 queryYear 2026/u)
  reject(v => { v.data[0][0] = '2026-02-30' }, /日期/u)
  reject(v => { v.data[0].pop() }, /必須是 \[日期, 名稱, 說明\]/u)
  reject(v => { v.data[1] = v.data[0] }, /重複列示/u)
  assert.throws(() => parseResearchMainlineTradingCalendar(year2028Empty), error => error.code === 'CALENDAR_YEAR_NOT_PUBLISHED')
  assert.throws(() => parseResearchMainlineTradingCalendar('{}'), /非空 TWSE holidaySchedule array/u)
  assert.throws(() => parseResearchMainlineTradingCalendar('[]'), /非空 TWSE holidaySchedule array/u)
})

test('週五正式預測窗用跨年檔重算：12/28–12/31，少寫或多寫 2027-01-01 都擋', () => {
  const selectionDate = '2026-12-25', calendarBytes = crossYear()
  const policy = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, '../../data/strategy-evaluation/research-mainline-shadow-policy-v3.json')))
  const sessions = ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31']
  const window = { start: sessions[0], end: sessions.at(-1) }
  const card = { dates: { prediction_start: window.start, prediction_end: window.end, prediction_sessions: sessions,
    prediction_calendar_note: '2027-01-01 休市，觀察窗四個交易日' },
  generated_from: { [`research-mainline-trading-calendar-${selectionDate}.json`]: sha(calendarBytes) } }
  const input = { selectionDate, policy, calendarBytes, card, contracts: { window }, calls: [{ call_id: 'EP90-2330', window }],
    html: '<div class="cover-week">下週＝<span class="range">2026-12-28(Mon)–2026-12-31(Thu)</span></div>' }
  assert.deepEqual(validateForecastWindow(input), { ...window, sessions, skipped_closed_dates: ['2027-01-01'] })
  assert.throws(() => validateForecastWindow({ ...input, card: { ...card, dates: { ...card.dates, prediction_end: '2027-01-01' } } }), /不是官方日曆重算/u)
  assert.throws(() => validateForecastWindow({ ...input, card: { ...card, dates: { ...card.dates, prediction_calendar_note: '四個交易日' } } }), /未交代 2027-01-01 休市/u)
  assert.throws(() => validateForecastWindow({ ...input, calendarBytes: openapi2026 }), /不得外推 2027-01-01/u)
})

test('JP-59 兩年官方表每個平日休市都必須有對照，連假往前找到最後完整交易日', async () => {
  const { confirmedDualMarketClosure } = await import('./market-closure.mjs')
  const days = [openapi2026, openapi2027].flatMap(raw => parseResearchMainlineTradingCalendar(raw).closed_dates)
  const weekday = date => ![0, 6].includes(new Date(date).getUTCDay())
  const missing = days.filter(date => weekday(date) && !confirmedDualMarketClosure(date))
  assert.deepEqual(missing, [])
  for (const date of days.filter(weekday)) {
    const previous = new Date(date)
    let last
    do {
      previous.setUTCDate(previous.getUTCDate() - 1)
      last = previous.toISOString().slice(0, 10)
    } while (!weekday(last) || days.includes(last) || last === '2026-10-23')
    assert.equal(confirmedDualMarketClosure(date).last_complete_session, last, date)
  }
})

test('JP-59 跨年日曆不依賴圖卡宣告，壞宣告仍由圖卡端拒絕', async t => {
  const f = episode(t, '2026-12-25')
  fs.writeFileSync(path.join(f.root, 'ep90/friday-release-route.json'), '{}')
  assert.equal((await prepare(f, '2026-12-25', official())).status, 'WRITTEN')
  const { readFridayReleaseRoute } = await import('./friday-release-route.mjs')
  assert.throws(() => readFridayReleaseRoute({ podcastDir: f.root, episode: 'ep90' }), /BINDING_INVALID/)
})

test('JP-60 休市表改內容未換 window calendar version 必須拒絕', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jp60-closure-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  for (const name of ['calendar-date.mjs', 'emergency-closures.mjs', 'emergency-closures.json']) {
    fs.copyFileSync(path.join(import.meta.dirname, name), path.join(dir, name))
  }
  const source = fs.readFileSync(path.join(import.meta.dirname, 'market-closure.mjs'), 'utf8')
  const changed = source.replace("last_complete_session: '2026-12-31'", "last_complete_session: '2026-12-30'")
  assert.notEqual(changed, source)
  const target = path.join(dir, 'market-closure.mjs')
  fs.writeFileSync(target, changed)
  await assert.rejects(import(`${target}?jp60=${Date.now()}`), /WINDOW_CALENDAR_VERSION_MISMATCH/)
})

test('JP-128 P5：超過休市表涵蓋年度（2028）直接停止並指出缺哪一年；2025 舊日維持 null', async () => {
  const { confirmedDualMarketClosure } = await import('./market-closure.mjs')
  assert.throws(() => confirmedDualMarketClosure('2028-01-03'), /2028/u)
  assert.equal(confirmedDualMarketClosure('2025-10-10'), null)
  assert.equal(confirmedDualMarketClosure('2027-02-10')?.last_complete_session, '2027-02-01')
})

test('JP-128 連續休市：臨時停市（06-08）接年度休市（06-09）時 last_complete_session 連退到 06-07', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jp128-chain-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  for (const name of ['market-closure.mjs', 'calendar-date.mjs', 'emergency-closures.mjs']) {
    fs.copyFileSync(path.join(import.meta.dirname, name), path.join(dir, name))
  }
  const emergency = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'emergency-closures.json'), 'utf8'))
  emergency.closures['2027-06-08'] = {
    last_complete_session: '2027-06-07',
    reason: '測試颱風',
    announcement_url: null,
    evidence: '測試連續休市',
    market_data_only: false,
  }
  fs.writeFileSync(path.join(dir, 'emergency-closures.json'), `${JSON.stringify(emergency, null, 2)}\n`)
  const mod = await import(`${path.join(dir, 'market-closure.mjs')}?chain=${Date.now()}`)
  assert.equal(mod.confirmedDualMarketClosure('2027-06-08')?.last_complete_session, '2027-06-07')
  assert.equal(mod.confirmedDualMarketClosure('2027-06-09')?.last_complete_session, '2027-06-07')
  assert.equal(mod.lastTradingSessionOnOrBefore('2027-06-09'), '2027-06-07')
})

test('JP-128 v2 固定不變：改動現行表任何一列（含 10/23 與新增 12-24），v3 看得到但 v2 不變且不拋錯', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jp128-v2-pin-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  for (const name of ['market-closure.mjs', 'calendar-date.mjs', 'emergency-closures.mjs']) {
    fs.copyFileSync(path.join(import.meta.dirname, name), path.join(dir, name))
  }
  const emergency = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'emergency-closures.json'), 'utf8'))
  emergency.closures['2026-10-23'].reason = '測試改動 10/23 原因'
  emergency.closures['2026-12-24'] = {
    last_complete_session: '2026-12-23',
    reason: '測試新增臨時停市',
    announcement_url: null,
    evidence: '測試 v2 隔離',
    market_data_only: false,
  }
  fs.writeFileSync(path.join(dir, 'emergency-closures.json'), `${JSON.stringify(emergency, null, 2)}\n`)
  const mod = await import(`${path.join(dir, 'market-closure.mjs')}?v2pin=${Date.now()}`)
  assert.equal(mod.confirmedDualMarketClosure('2026-10-23')?.reason, '測試改動 10/23 原因')
  assert.equal(mod.confirmedDualMarketClosure('2026-12-24')?.last_complete_session, '2026-12-23')
  const v2 = mod.closureForWindowCalendarVersion('market-closure-v2')
  assert.equal(v2('2026-12-24'), null)
  assert.equal(v2('2026-10-23')?.last_complete_session, '2026-10-22')
  assert.equal(v2('2026-10-23')?.reason, '薔琵颱風')
})
