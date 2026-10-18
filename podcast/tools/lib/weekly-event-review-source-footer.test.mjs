import assert from 'node:assert/strict'
import test from 'node:test'
import { buildWeeklyTaiwanWatch } from './weekly-taiwan-watch.mjs'
import { eventReviewFixture } from './weekly-taiwan-watch.fixture.mjs'
import { renderWeeklyTaiwanWatchHtml } from './weekly-taiwan-watch-render.mjs'

test('EP64 pending preview shows its own bound sources on every page and retains preview identity', () => {
  const data = buildWeeklyTaiwanWatch(eventReviewFixture('EP64'))
  const html = renderWeeklyTaiwanWatchHtml(data, { reviewStatus: 'pending' })
  const cards = html.match(/<section class="card[\s\S]*?<\/section>/gu)
  assert.equal(cards.length, data.cards.length + 1)
  assert.match(html, /開發預覽 EP\.64/u)
  for (let i = 1; i < cards.length; i++) {
    for (const label of data.cards[i - 1].source_labels) assert.ok(cards[i].includes(label), label)
  }
  for (const label of data.cards.flatMap(c => c.source_labels)) {
    const names = label.replace(/^(?:官方|交叉)：/u, '').split('／')
    for (const name of names) assert.ok(cards[0].includes(name), name)
  }
})
