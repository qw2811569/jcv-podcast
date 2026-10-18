import test from 'node:test'
import assert from 'node:assert/strict'
import { fixtureForEpisode } from './weekly-taiwan-watch.fixture.mjs'
import { buildWeeklyTaiwanWatch, serializeJson, generateWeeklyTaiwanWatchCalendar, hashText } from './weekly-taiwan-watch.mjs'
const api = await import('./friday-companion-candidate.mjs').catch(error => {
  if (error.code === 'ERR_MODULE_NOT_FOUND') return {}
  throw error
})
function input() {
  const value = fixtureForEpisode('EP66')
  const shift = raw => raw.replace(/2026-08-\d{2}/gu, day => { const d = new Date(`${day}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + 70); return d.toISOString().slice(0,10) })
  value.feed = JSON.parse(shift(JSON.stringify(value.feed)))
  value.feedRaw = serializeJson(value.feed)
  value.calendar = generateWeeklyTaiwanWatchCalendar(value.feed, value.feedRaw)
  value.calendarRaw = serializeJson(value.calendar)
  value.editorial = JSON.parse(shift(JSON.stringify(value.editorial)))
  value.editorial.calendar_sha256 = hashText(value.calendarRaw)
  value.editorial.window = { ...value.calendar.window }
  value.editorial.review = { status: 'pending', reviewers: [], approved_at: null }
  value.editorialRaw = serializeJson(value.editorial)
  return value
}
test('private final-layout candidate shows source labels without approving editorial or changing canonical preview', () => {
  assert.equal(typeof api.planFridayCompanionCandidate, 'function', 'new private candidate planner required')
  const source = input(), before = JSON.stringify(source)
  const result = api.planFridayCompanionCandidate({ episode: 'ep66', airDate: '2026-10-23', role: 'weekly_taiwan_watch', input: source })
  assert.equal(result.formal, false)
  assert.equal(result.review_status, 'pending')
  assert.equal(JSON.stringify(source), before)
  assert.equal(result.card_data, serializeJson(buildWeeklyTaiwanWatch(source)))
  assert.match(result.html, /data-formal="false" data-review-candidate="true"/u)
  assert.match(result.html, /官方：/u)
  assert.match(result.html, /韭菜之聲 EP\./u)
  assert.doesNotMatch(result.html, /開發預覽 EP\./u)
  assert.match(result.directory, /^data\/friday-card-scopes\/ep66\/weekly_taiwan_watch\/candidates\/[a-f0-9]{64}$/u)
})
test('candidate refuses old or invalid Friday, wrong role, wrong episode and partial source coverage', () => {
  assert.equal(typeof api.planFridayCompanionCandidate, 'function')
  const options = { episode: 'ep66', airDate: '2026-10-23', role: 'weekly_taiwan_watch', input: input() }
  for (const change of [{ airDate: '2026-10-16' }, { airDate: '2026-10-24' }, { airDate: '2026-02-30' }, { role: 'arbitrary' }, { episode: 'ep64' }]) {
    assert.throws(() => api.planFridayCompanionCandidate({ ...options, ...change }))
  }
  const stale = fixtureForEpisode('EP66'); stale.editorial.review = { status: 'pending', reviewers: [], approved_at: null }; stale.editorialRaw = serializeJson(stale.editorial)
  assert.throws(() => api.planFridayCompanionCandidate({ ...options, input: stale }), /WINDOW/u)
  const partial = input(); partial.feed.export.coverage = 'partial'; partial.feedRaw = serializeJson(partial.feed)
  assert.throws(() => api.planFridayCompanionCandidate({ ...options, input: partial }))
})
test('source changes create a different candidate; pending and approved are separate evidence', () => {
  assert.equal(typeof api.planFridayCompanionCandidate, 'function')
  const options = { episode: 'ep66', airDate: '2026-10-23', role: 'weekly_taiwan_watch', input: input() }
  const a = api.planFridayCompanionCandidate(options)
  const modified = input(); modified.editorial.slots[0].details[0].text += '，合成不同檢查點'; modified.editorialRaw = serializeJson(modified.editorial)
  assert.notEqual(api.planFridayCompanionCandidate({ ...options, input: modified }).directory, a.directory)
  const approved = fixtureForEpisode('EP66')
  assert.throws(() => api.planFridayCompanionCandidate({ ...options, input: approved }), /PENDING/u)
})

test('unbound parsed input cannot alter a card while retaining the original raw-source digest', () => {
  const source = input()
  source.editorial.slots[0].details[0].text += '，未綁原件的變更'
  assert.throws(() => api.planFridayCompanionCandidate({ episode:'ep66', airDate:'2026-10-23', role:'weekly_taiwan_watch', input:source }), /RAW/u)
})

test('review candidate labels the pending editorial hash as reviewed provenance so approval cannot force a second HTML change',()=>{
 const source=input(),result=api.planFridayCompanionCandidate({episode:'ep66',airDate:'2026-10-23',role:'weekly_taiwan_watch',input:source})
 assert.match(result.html,new RegExp(`<meta name="reviewed-editorial-sha256" content="${hashText(source.editorialRaw)}">`,'u'))
 assert.doesNotMatch(result.html,/<meta name="editorial-sha256"/u)
})
