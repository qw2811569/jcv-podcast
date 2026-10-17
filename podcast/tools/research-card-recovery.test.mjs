// Offline model replacements; real author transaction, inspectors, delivery and card gates.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {recoveryFixture,resumeAndAdopt} from './testlib/research-card-resume-fixture.mjs'
import {checkResearchMainlineStrategyState} from './check-research-mainline-strategy.mjs'
import {exerciseFullContinuation} from './testlib/research-card-full-fixture.mjs'
import {signSyntheticCard} from './testlib/research-card-model-fixture.mjs'
import {runCardJob} from './run-podcast-card-job.mjs'

test('normal issued Friday: rejected research round1 -> true author resume/adoption -> original round2 -> full manual two nonces and all gates',async t=>{
 const f=await recoveryFixture(t,{normal:true})
 checkResearchMainlineStrategyState(f.f.root,'ep60')
 const first=await f.tick('2026-10-02T19:00:00+08:00')
 assert.equal(first.cards.research_lane.status,'REVIEW_REQUIRED',JSON.stringify(first.cards))
 assert.equal(first.cards.research_lane.steps.find(step=>step.label==='claude-card-production').code,0)
 await resumeAndAdopt(f.f.root)
 f.accept()
 let second
 for(const now of ['2026-10-02T19:30:00+08:00','2026-10-02T19:35:00+08:00','2026-10-02T19:36:00+08:00','2026-10-02T19:37:00+08:00']){
  second=await f.tick(now)
  if(second.cards.research_lane?.status==='RESEARCH_CARD_SCOPE_VERIFIED')break
 }
 assert.equal(second.cards.research_lane?.status,'RESEARCH_CARD_SCOPE_VERIFIED',JSON.stringify(second.cards))
 assert.equal(f.scopeState().attempts,2)
 const full=await exerciseFullContinuation(t,f.f.root,{spent:true,adopt:false,now:new Date('2026-10-02T19:40:00+08:00')})
 assert.equal(full.getCalls(),2)
 const dir=path.join(f.f.root,'data/card-jobs/ep60/full-episode'),latest=fs.readFileSync(path.join(dir,'latest.json'))
 const state=JSON.parse(latest)
 const nonces=Object.values(state.manual_draft_confirm_provenance).map(row=>row.nonce)
 assert.equal(new Set(nonces).size,2)
 assert.ok(nonces.every(nonce=>/^[a-f0-9]{32}$/u.test(nonce)))
 for(const gate of ['check-card-source-alignment','check-card-process','check-visual-signoff','check-card-qa','check-forecast-contracts'])assert.ok(state.steps.some(step=>step.label===gate&&step.code===0),gate)
 assert.equal(state.attempts,2)
 assert.equal(state.inherited_attempts,2)
 fs.renameSync(path.join(dir,'latest.json'),path.join(dir,'saved-latest.json'))
 const missing=await runCardJob({...full.options,now:new Date('2026-10-02T19:50:00+08:00'),runner:()=>assert.fail('missing full latest must never buy another round')})
 assert.equal(missing.reason,'full_episode_receipt_missing',JSON.stringify(missing))
 fs.renameSync(path.join(dir,'saved-latest.json'),path.join(dir,'latest.json'))
 assert.deepEqual(fs.readFileSync(path.join(dir,'latest.json')),latest)
 // Each existing model artifact independently proves this continuation started.
 // research-import/proof remain in place throughout; first legal import above still succeeds.
 const evidence = /^(?:attempt-\d+\.log|(?:claude|codex)-manual-draft-confirm-\d+\.md|manual-(?:claude|codex)-attested-[a-f0-9]+\.md|draft-acceptance(?:-manual-[a-f0-9]+|-\d+)\.json)$/u
 const artifacts = fs.readdirSync(dir).filter(name=>evidence.test(name))
 for (const [label,pattern] of [
  ['attempt log',/^attempt-\d+\.log$/u],
  ['confirm prompt',/^(?:claude|codex)-manual-draft-confirm-\d+\.md$/u],
  ['confirm raw',/^manual-(?:claude|codex)-attested-[a-f0-9]+\.md$/u],
  ['draft acceptance',/^draft-acceptance/u],
 ]) await t.test(`both full receipts missing with only ${label} holds zero models`,async()=>{
  const witness=artifacts.find(name=>pattern.test(name));assert.ok(witness,label)
  const before=fs.readFileSync(path.join(dir,witness))
  const hidden=['latest.json','continuation-started.json',...artifacts.filter(name=>name!==witness)]
  for(const name of hidden)fs.renameSync(path.join(dir,name),path.join(dir,'r2-held-'+name))
  let calls=0
  try {
   const missingBoth=await runCardJob({...full.options,now:new Date('2026-10-02T19:51:00+08:00'),runner:async(file,args,opts)=>{
    if(path.basename(args[0]??'').startsWith('launch-'))calls++
    fs.appendFileSync(opts.log,'Offline missing-receipt probe; no model spend.\n')
    return {code:1,group_gone:true}
   }})
   assert.equal(missingBoth.reason,'full_episode_receipt_missing',JSON.stringify(missingBoth))
   assert.equal(calls,0,'existing model artifact cannot reopen paid confirmations')
   assert.equal(fs.existsSync(path.join(dir,'latest.json')),false)
   assert.equal(fs.existsSync(path.join(dir,'continuation-started.json')),false)
   assert.deepEqual(fs.readFileSync(path.join(dir,witness)),before)
  } finally {
   // Restore fixture receipts only. Original source/runtime outside tmp is untouched.
   for(const name of hidden)fs.renameSync(path.join(dir,'r2-held-'+name),path.join(dir,name))
  }
 })
 t.diagnostic('2026-10-02(Fri) 18:00 issuance -> 19:00 rejected research -> 19:10 author resume -> 19:20 delivery -> 19:30 research round2 -> 19:40 full manual -> 19:50 missing-receipt fail closed')
})


test('adoption with both research rounds rejected keeps original research manual repair reachable without a third drawing round',async t=>{
 const f=await recoveryFixture(t,{normal:true})
 for(const now of ['2026-10-02T19:00:00+08:00','2026-10-02T19:02:00+08:00']) {
  const rejected=await f.tick(now)
  assert.equal(rejected.cards.research_lane.status,'REVIEW_REQUIRED',JSON.stringify(rejected.cards.research_lane))
  assert.equal(rejected.cards.research_lane.steps.find(step=>step.label==='claude-card-production').code,0)
 }
 assert.equal(f.scopeState().attempts,2)
 await resumeAndAdopt(f.f.root)
 f.accept()
 const calls=f.launches.length
 const pending=await f.tick('2026-10-02T19:30:00+08:00')
 assert.equal(pending.cards.research_lane.status,'REPAIR_REQUIRED',JSON.stringify(pending.cards))
 assert.equal(f.launches.length,calls)
 assert.equal(f.scopeState().attempts,2)
 const job=path.join(f.f.root,'data/research-card-jobs/ep60')
 for(const who of ['claude','codex'])signSyntheticCard(f.f.root,path.join(job,`manual-${who}-review.md`),'')
 let repaired
 for(const now of ['2026-10-02T19:35:00+08:00','2026-10-02T19:36:00+08:00','2026-10-02T19:37:00+08:00','2026-10-02T19:38:00+08:00']) {
  repaired=await f.tick(now)
  if(repaired.cards.research_lane.status==='RESEARCH_CARD_SCOPE_VERIFIED')break
 }
 assert.equal(repaired.cards.research_lane.status,'RESEARCH_CARD_SCOPE_VERIFIED',JSON.stringify(repaired.cards.research_lane))
 assert.equal(f.scopeState().attempts,2)
 assert.equal(f.launches.slice(calls).some(name=>/^producer-/u.test(name)),false)
 assert.equal(f.launches.slice(calls).filter(name=>name.includes('manual-draft-confirm')).length,2)
})
