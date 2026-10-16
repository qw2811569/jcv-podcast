import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { spawnSync } from 'node:child_process'
import test, { after } from 'node:test'
import { chromium } from 'playwright'
import { playwrightLaunchOptions } from './lib/episode-artifacts.mjs'
import { eventReviewFixture } from './lib/weekly-taiwan-watch.fixture.mjs'
import { buildWeeklyTaiwanWatch, generateWeeklyTaiwanWatchCalendar, hashText, serializeJson } from './lib/weekly-taiwan-watch.mjs'
import { renderWeeklyTaiwanWatchHtml } from './lib/weekly-taiwan-watch-render.mjs'
import { installCardFontResourceTracker, readCardFontIntegrity } from './lib/card-font-integrity.mjs'
import { weeklyEventFontContractErrors } from './lib/weekly-event-font-contract.mjs'
import { prepareEventReviewRender } from './prepare-event-review-render.mjs'

const root = process.env.EVENT_REVIEW_TEST_ROOT
  ?? fs.mkdtempSync(path.join(os.tmpdir(), 'event-review-render-'))
fs.mkdirSync(root, { recursive: true })
after(() => { if (!process.env.EVENT_REVIEW_TEST_ROOT) fs.rmSync(root, { recursive: true, force: true }) })

function windowFixture() {
  const input = eventReviewFixture('EP64')
  const event = input.feed.candidates[0]
  // The publication dates belong to price observations, independently of the event date.
  const ids = [event.evidence_groups[0].source_ids[0], 'official-extra']
  event.evidence_groups[0].source_ids.push('official-extra')
  input.feed.sources.find((s) => s.source_id === ids[0]).published_or_updated_at = '2026-08-17'
  input.feed.sources.find((s) => s.source_id === ids[1]).published_or_updated_at = '2026-08-21'
  Object.assign(input.feed.sources.find((s) => s.source_id === ids[1]), { kind: 'official', authority_id: 'twse', url: 'https://www.twse.com.tw/price' })
  input.feedRaw = serializeJson(input.feed)
  input.calendar = generateWeeklyTaiwanWatchCalendar(input.feed, input.feedRaw)
  input.calendarRaw = serializeJson(input.calendar)
  input.editorial.calendar_sha256 = hashText(input.calendarRaw)
  Object.assign(input.editorial.slots[0], {
    date_window_label: '投信檢查日', price_window_source_ids: ids,
  })
  input.editorialRaw = serializeJson(input.editorial)
  return input
}

test('event date and price date are projected separately from source dates', () => {
  const input = windowFixture()
  const data = buildWeeklyTaiwanWatch(input)
  assert.equal(data.cards[0].date_label, '2026-08-19(Wed)')
  assert.deepEqual(data.cards[0].price_window, {
    start: '2026-08-17', end: '2026-08-21', source_ids: input.editorial.slots[0].price_window_source_ids,
  })
  const html = renderWeeklyTaiwanWatchHtml(data)
  assert.match(html, /投信檢查日/u)
  assert.match(html, /價格窗/u)
  assert.match(html, /2026-08-17\(Mon\).*2026-08-21\(Fri\)/u)
})

test('price window rejects missing, unrelated, nonofficial and same-date source mutations', () => {
  for (const mutate of [
    (i) => { i.editorial.slots[0].price_window_source_ids[0] = 'missing' },
    (i) => { i.editorial.slots[0].price_window_source_ids[0] = 'official-b' },
    (i) => { Object.assign(i.feed.sources.find((s) => s.source_id === 'official-extra'), { kind: 'news', authority_id: null }) },
    (i) => { i.feed.sources.find((s) => s.source_id === 'official-extra').published_or_updated_at = '2026-08-17' },
  ]) {
    const input = windowFixture()
    mutate(input)
    input.feedRaw = serializeJson(input.feed)
    input.calendar = generateWeeklyTaiwanWatchCalendar(input.feed, input.feedRaw)
    input.calendarRaw = serializeJson(input.calendar)
    input.editorial.calendar_sha256 = hashText(input.calendarRaw)
    input.editorialRaw = serializeJson(input.editorial)
    assert.throws(() => buildWeeklyTaiwanWatch(input), /price.window|價格窗/u)
  }
})

test('renderer CLI loads bundled fonts, emits 1080 + 240 and font proof without episode checkout', () => {
  const input = eventReviewFixture('EP910064')
  const dir = fs.mkdtempSync(path.join(root, 'render-'))
  for (const [name, body] of [
    ['calendar-feed.json', input.feedRaw], ['calendar.json', input.calendarRaw],
    ['editorial.json', input.editorialRaw], ['card-data.json', serializeJson(buildWeeklyTaiwanWatch(input))],
  ]) fs.writeFileSync(path.join(dir, name), body)
  const result = spawnSync(process.execPath, [path.join(import.meta.dirname, 'render-weekly-taiwan-watch.mjs'),
    '--episode', 'ep910064', '--stage', 'review', '--series-dir', dir, '--out-dir', path.join(dir, 'out')],
  { encoding: 'utf8', timeout: 180_000 })
  assert.equal(result.status, 0, result.stdout + result.stderr)
  const qa = JSON.parse(fs.readFileSync(path.join(dir, 'out/render-qa.json')))
  assert.equal(qa.font_contract.status, 'PASS')
  assert.equal(qa.font_integrity.platformFonts.some((font) => !font.isCustomFont), false)
  assert.equal(qa.cards.length, input.editorial.slots.length + 1)
  for (const card of qa.cards) {
    assert.deepEqual(card.size, [1080, 1080])
    assert.deepEqual(card.thumbnail_size, [240, 240])
    assert.ok(fs.statSync(path.join(dir, 'out', card.thumbnail)).size > 1000)
  }
})

test('browser file navigation loads every declared font; missing font is observable', async () => {
  const data = buildWeeklyTaiwanWatch(eventReviewFixture('EP64'))
  const html = renderWeeklyTaiwanWatchHtml(data)
  const dir = fs.mkdtempSync(path.join(root, 'font-'))
  const file = path.join(dir, 'card.html')
  fs.writeFileSync(file, html)
  const browser = await chromium.launch(playwrightLaunchOptions(chromium))
  try {
    const page = await browser.newPage()
    const tracker = await installCardFontResourceTracker(page)
    await page.goto(`file://${file}`)
    await page.evaluate(() => document.fonts.ready)
    const unloaded = await page.evaluate(() => [...document.fonts].filter((f) => f.status !== 'loaded').map((f) => f.family))
    assert.deepEqual(unloaded, [])
    const integrity = await readCardFontIntegrity(page, tracker)
    assert.equal(integrity.localFonts.length, 5)
    assert.deepEqual(integrity.platformFonts.filter((font) => !font.isCustomFont), [])
    const loaded = await page.evaluate(() => Object.fromEntries([...document.fonts].map((face) => [face.family, face.status === 'loaded'])))
    assert.deepEqual(weeklyEventFontContractErrors(integrity, loaded), [])
    for (const [name, mutate] of [
      ['declaration', (i) => { i.declarations.fontFaces[0] += ' altered' }],
      ['binary', (i) => { i.localFonts[0].sha256 = '0'.repeat(64) }],
      ['platform', (i) => { i.platformFonts[0].isCustomFont = false }],
    ]) {
      const changed = structuredClone(integrity)
      mutate(changed)
      assert.ok(weeklyEventFontContractErrors(changed, loaded).length > 0, `${name} mutation escaped`)
    }
    assert.match(weeklyEventFontContractErrors(integrity, { ...loaded, 'Noto Sans TC Local': false }).join('\n'), /未載入/u)
    const mutated = html.replaceAll('NotoSansTC-VariableFont_wght.ttf', 'missing-NotoSansTC.ttf')
    fs.writeFileSync(file, mutated)
    await page.reload()
    await page.evaluate(() => document.fonts.ready)
    const failures = await page.evaluate(() => [...document.fonts].filter((f) => f.status !== 'loaded').map((f) => f.family))
    assert.ok(failures.includes('Noto Sans TC Local'), JSON.stringify(failures))
    const blank = await browser.newPage()
    const blankTracker = await installCardFontResourceTracker(blank)
    await blank.setContent(html)
    await blank.evaluate(() => document.fonts.ready)
    const blankIntegrity = await readCardFontIntegrity(blank, blankTracker)
    const blankLoaded = await blank.evaluate(() => Object.fromEntries([...document.fonts].map((face) => [face.family, face.status === 'loaded'])))
    assert.ok(weeklyEventFontContractErrors(blankIntegrity, blankLoaded).some((error) => /未載入|glyph/u.test(error)), 'about:blank regression escaped')
  } finally { await browser.close() }
})

test('recipe pins source input SHA and rejects a rehashed raw observation with a different year', () => {
  const dir = fs.mkdtempSync(path.join(root, 'recipe-'))
  const source = path.join(dir, 'source')
  fs.mkdirSync(path.join(source, 'raw'), { recursive: true })
  const input = windowFixture()
  for (const row of input.feed.sources) {
    const date = row.published_or_updated_at.replaceAll('-', '')
    const raw = serializeJson({ stat: 'OK', date, params: { date } })
    row.raw_sha256 = hashText(raw)
    row.retrieval_status = 'fetched'
    row.retrieval_note = null
    fs.writeFileSync(path.join(source, 'raw', `${row.raw_sha256}.json`), raw)
  }
  input.feedRaw = serializeJson(input.feed)
  input.calendarRaw = serializeJson(generateWeeklyTaiwanWatchCalendar(input.feed, input.feedRaw))
  input.editorial.calendar_sha256 = hashText(input.calendarRaw)
  input.editorialRaw = serializeJson(input.editorial)
  const recipe = { episode: 'EP64', inputs: {}, windows: [{
    event_id: input.editorial.slots[0].event_id, date_window_label: '投信檢查日',
    price_window_source_ids: input.editorial.slots[0].price_window_source_ids,
  }] }
  for (const [name, body] of [['calendar-feed.json', input.feedRaw], ['calendar.json', input.calendarRaw], ['editorial.json', input.editorialRaw]]) {
    fs.writeFileSync(path.join(source, name), body)
    recipe.inputs[name] = hashText(body)
  }
  const data = prepareEventReviewRender(source, path.join(dir, 'out'), recipe)
  assert.equal(data.cards[0].date_label, '2026-08-19(Wed)')
  assert.deepEqual(data.cards[0].price_window, { start: '2026-08-17', end: '2026-08-21', source_ids: recipe.windows[0].price_window_source_ids })
  const wrong = structuredClone(recipe)
  wrong.inputs['calendar.json'] = '0'.repeat(64)
  assert.throws(() => prepareEventReviewRender(source, path.join(dir, 'wrong-sha'), wrong), /原件 SHA 不符/u)
  // Rehash all referencing metadata so a SHA-only check cannot catch the wrong raw year.
  const copied = path.join(dir, 'mutated-source')
  fs.mkdirSync(path.join(copied, 'raw'), { recursive: true })
  const feed = structuredClone(input.feed)
  const row = feed.sources.find((item) => item.source_id === recipe.windows[0].price_window_source_ids[0])
  const raw = JSON.parse(fs.readFileSync(path.join(source, 'raw', `${row.raw_sha256}.json`)))
  raw.date = '20250817'
  raw.params.date = raw.date
  const changedRaw = serializeJson(raw)
  row.raw_sha256 = hashText(changedRaw)
  fs.writeFileSync(path.join(copied, 'raw', `${row.raw_sha256}.json`), changedRaw)
  const feedRaw = serializeJson(feed)
  const calendarRaw = serializeJson(generateWeeklyTaiwanWatchCalendar(feed, feedRaw))
  const editorial = structuredClone(input.editorial)
  editorial.calendar_sha256 = hashText(calendarRaw)
  const editorialRaw = serializeJson(editorial)
  const rehashed = structuredClone(recipe)
  for (const [name, body] of [['calendar-feed.json', feedRaw], ['calendar.json', calendarRaw], ['editorial.json', editorialRaw]]) {
    fs.writeFileSync(path.join(copied, name), body)
    rehashed.inputs[name] = hashText(body)
  }
  assert.throws(() => prepareEventReviewRender(copied, path.join(dir, 'wrong-year'), rehashed), /原件日期不符/u)
  assert.equal(fs.existsSync(path.join(dir, 'wrong-year')), false, 'date gate must fail before output')
})
