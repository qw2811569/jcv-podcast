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

import { FRIDAY_REVIEW_POLICY, fridayCardReviewInstructions } from './friday-cards-policy.mjs'
test('new Friday briefs require one original review per provider and mechanical promotion, not two extra attestation calls',()=>{
 assert.equal(FRIDAY_REVIEW_POLICY.post_promotion_exact_attestation,false)
 for(const role of ['friday_carousel','weekly_taiwan_watch','weekly_event_review']) {
  const prompt=fridayCardReviewInstructions(role)
  assert.match(prompt,/封存.*Claude.*Codex.*各一輪/u)
  assert.match(prompt,/機械等價/u)
  assert.doesNotMatch(prompt,/升格後仍須兩位真實 exact attestation/u)
  assert.match(prompt,/逐數字.*1080.*240/u)
 }
})

test('deadline status names the exact active model step and distinguishes an unsettled launch',()=>{
 const role='weekly_taiwan_watch',base={friday_scope_api:'friday-card-scope/v1',role,status:'PROCESS_WAITING',step:'card-worker',owner:'card-owner'}
 for(const [provider,label]of [['Claude','claude-card-production'],['Codex','codex-card-review']]){
  const active=scopeView(role,{...base,active_child:{label}})
  assert.equal(active.step,label);assert.match(active.owner,new RegExp(provider));assert.match(active.owner,/Code/u)
 }
 const pending=scopeView(role,{...base,pending_model_launch:{label:'claude-card-review'}})
 assert.equal(pending.step,'claude-card-review');assert.match(pending.owner,/Code.*核對.*Claude.*啟動結果/u)
 const unknown=scopeView(role,{...base,active_child:{label:'unrecognized-child'}})
 assert.equal(unknown.step,'unrecognized-child');assert.match(unknown.owner,/Code/u);assert.doesNotMatch(unknown.owner,/Claude|Codex/u)
 assert.equal(scopeView(role,base).owner,'Code（圖卡主責）')
})
