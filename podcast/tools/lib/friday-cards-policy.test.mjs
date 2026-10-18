import test from 'node:test'
import assert from 'node:assert/strict'
import { fridayCardsWindow, scopeView } from './friday-cards-policy.mjs'

test('Friday deadline uses actual Taipei date, full year and weekday; no 20:00 publication-hour gate', () => {
  const early = fridayCardsWindow({ airDate: '2026-10-23', now: new Date('2026-10-23T10:00:00+08:00') })
  assert.equal(early.canProduce, false)
  assert.equal(early.deadline, '2026-10-23T22:00:00+08:00')
  assert.equal(early.deadline_label, '2026-10-23(Fri) 22:00:00 +0800')
  assert.equal(fridayCardsWindow({ airDate: '2026-10-23', now: new Date('2026-10-23T22:00:00+08:00') }).canProduce, false)
  assert.equal(fridayCardsWindow({ airDate: '2026-10-23', now: new Date('2026-10-22T23:59:59+08:00') }).status, 'NOT_DUE')
  assert.equal(fridayCardsWindow({ airDate: '2026-10-16', now: new Date('2026-10-16T20:00:00+08:00') }).status, 'NOT_APPLICABLE')
})
test('invalid dates and non-Friday registry are rejected, rather than silently normalized', () => {
  for (const airDate of ['2026-02-30', '26-10-23', '2026-10-21']) assert.throws(() => fridayCardsWindow({ airDate, now: new Date() }))
  assert.throws(() => fridayCardsWindow({ airDate: '2026-10-23', now: new Date('bad') }))
})
test('bare READY, ACCEPT and mismatched role cannot become verified formal cards', () => {
  for (const value of [{ status: 'READY', formal: true, verified: true }, {status: 'ACCEPT'}, { status: 'CARDS_VERIFIED', role: 'weekly_event_review', formal: true, verified: true }]) {
    assert.equal(scopeView('friday_carousel', value).formal, false)
  }
  assert.equal(scopeView('friday_carousel', {friday_scope_api:'friday-card-scope/v1',role:'friday_carousel',status:'RESEARCH_CARD_SCOPE_VERIFIED',formal:true,verified:true}).formal, true)
})
test('normal new Friday production starts at actual postclose 15:30, rather than midnight',()=>{
 assert.equal(fridayCardsWindow({airDate:'2026-10-23',now:new Date('2026-10-23T15:29:59+08:00')}).status,'NOT_DUE')
 assert.equal(fridayCardsWindow({airDate:'2026-10-23',now:new Date('2026-10-23T15:30:00+08:00')}).canProduce,true)
})
