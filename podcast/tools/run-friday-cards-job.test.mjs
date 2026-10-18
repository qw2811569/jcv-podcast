import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { runFridayCardsJob } from './run-friday-cards-job.mjs'
import { FRIDAY_CARD_ROLES } from './lib/friday-cards-policy.mjs'
const instant = text => new Date(`2026-10-23T${text}+08:00`)
const pending = role => ({friday_scope_api:'friday-card-scope/v1',role,status:'WAITING_CARD_INPUT',formal:false,verified:false,missing:[`${role}:已保存官方原件尚未驗過`],step:'source-verification',owner:'source-owner'})
const done = role => ({...pending(role), status:role === 'friday_carousel'?'RESEARCH_CARD_SCOPE_VERIFIED':'CARDS_VERIFIED',formal:true,verified:true,missing:[]})
function fixture(t) {
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'friday-cards-lane-'))
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}))
 fs.mkdirSync(path.join(root,'tools'))
 fs.copyFileSync(path.join(import.meta.dirname,'episode-types.json'),path.join(root,'tools/episode-types.json'))
 fs.mkdirSync(path.join(root,'ep66/cowork'),{recursive:true})
 fs.writeFileSync(path.join(root,'episode-registry.json'),JSON.stringify({schema_version:1,active_episode:'ep66',episodes:{ep66:{episode:66,air_date:'2026-10-23',weekday:'fri',slot_type:'fri',status:'in_production',previous_published_episode:'ep64',exception:null}}}))
 return {podcastDir:root,workspaceRoot:root,episodeArg:'ep66',now:instant('20:00:00')}
}
test('source waits are isolated and all three actual scope consumers are dispatched',async t=>{
 const o=fixture(t), calls=[],finished=new Set()
 const worker={inspect:async({role})=>finished.has(role)?done(role):pending(role),run:async options=>{calls.push(options);if(options.role!=='friday_carousel')finished.add(options.role);return finished.has(options.role)?done(options.role):pending(options.role)}}
 const result=await runFridayCardsJob({...o,worker})
 assert.deepEqual(calls.map(x=>x.role).sort(),[...FRIDAY_CARD_ROLES].sort())
 assert.equal(result.formal,false)
 assert.equal(result.groups.filter(g=>g.formal).length,2)
 assert.equal(result.next_retry_at,'2026-10-23T20:10:00+08:00')
})
test('ten-minute retry survives process restart; check never writes or dispatches',async t=>{
 const o=fixture(t);let runs=0
 const worker={inspect:async({role})=>pending(role),run:async({role})=>{runs++;return pending(role)}}
 await runFridayCardsJob({...o,worker})
 const file=path.join(o.podcastDir,'data/friday-card-jobs/ep66/latest.json'),before=fs.readFileSync(file)
 const check=await runFridayCardsJob({...o,worker,check:true,now:instant('20:05:00')})
 assert.equal(check.formal,false);assert.equal(runs,3);assert.deepEqual(fs.readFileSync(file),before)
 await runFridayCardsJob({...o,worker,now:instant('20:09:59')});assert.equal(runs,3)
 await runFridayCardsJob({...o,worker,now:instant('20:10:00')});assert.equal(runs,6)
})
test('deadline only inspects exact current evidence, without buying a new round',async t=>{
 const o=fixture(t);let runs=0
 const worker={inspect:async({role})=>pending(role),run:async()=>{runs++;throw Error('must not run')}}
 const result=await runFridayCardsJob({...o,worker,now:instant('22:00:00')})
 assert.equal(runs,0);assert.equal(result.status,'DEADLINE_MISSED');assert.equal(result.formal,false);assert.equal(result.next_retry_at,null)
 assert.equal(fs.existsSync(path.join(o.podcastDir,'data/friday-card-jobs')),false)
})
test('check before first run creates no state; verified outputs require fresh worker inspection',async t=>{
 const o=fixture(t);let valid=true
 const worker={inspect:async({role})=>valid?done(role):pending(role),run:async()=>{throw Error('unexpected')}}
 const result=await runFridayCardsJob({...o,worker,check:true})
 assert.equal(result.status,'CARDS_VERIFIED');assert.equal(result.formal,true)
 valid=false
 assert.equal((await runFridayCardsJob({...o,worker,check:true})).formal,false)
 assert.equal(fs.existsSync(path.join(o.podcastDir,'data')),false)
})
test('one worker failure cannot consume another group attempt or claim completion',async t=>{
 const o=fixture(t),calls=[]
 const worker={inspect:async({role})=>pending(role),run:async({role})=>{calls.push(role);if(role==='weekly_taiwan_watch')throw Error('SOURCE_EMPTY');return done(role)}}
 const result=await runFridayCardsJob({...o,worker})
 assert.equal(calls.length,3);assert.equal(result.formal,false)
 assert.equal(result.groups.find(g=>g.role==='weekly_taiwan_watch').status,'WORKER_ERROR')
})
test('real existing worker scope rejects bare files as CONTENT_PENDING without verified research',async t=>{
 const o=fixture(t)
 for(const file of ['brief.research.json','source-freeze.json'])fs.writeFileSync(path.join(o.podcastDir,'ep66/cowork',file),'{}')
 const result=await runFridayCardsJob({...o,check:true})
 assert.equal(result.formal,false)
 assert.ok(result.groups.every(g=>g.status==='CONTENT_PENDING'&&!g.verified&&g.missing.length))
 assert.equal(fs.existsSync(path.join(o.podcastDir,'data')),false)
})

test('producer ACCEPT is rechecked; stale output cannot become a completed scope',async t=>{
 const o=fixture(t)
 const result=await runFridayCardsJob({...o,worker:{inspect:async({role})=>pending(role),run:async({role})=>done(role)}})
 assert.equal(result.formal,false);assert.ok(result.groups.every(g=>!g.formal))
})
test('corrupt persisted retry state fails closed before paid dispatch',async t=>{
 const o=fixture(t),dir=path.join(o.podcastDir,'data/friday-card-jobs/ep66')
 fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(path.join(dir,'latest.json'),'{}')
 await assert.rejects(runFridayCardsJob({...o,worker:{inspect:async({role})=>pending(role),run:async()=>assert.fail('must not spend')}}),/FRIDAY_STATE_INVALID/)
})
test('a long first scope crossing 22:00 prevents a fresh second paid dispatch',async t=>{
 const o=fixture(t),calls=[];let at=instant('21:59:00')
 const result=await runFridayCardsJob({...o,now:at,clock:()=>at,worker:{inspect:async({role})=>pending(role),run:async({role})=>{calls.push(role);at=instant('22:01:00');return pending(role)}}})
 assert.equal(calls.length,1)
 assert.equal(result.status,'DEADLINE_MISSED')
 assert.equal(result.next_retry_at,null)
})
test('a second coordinator respects the actual held OS lock without deleting it',async t=>{
 const o=fixture(t);let entered,finish
 const ready=new Promise(resolve=>{entered=resolve}),hold=new Promise(resolve=>{finish=resolve})
 let calls=0
 const worker={inspect:async({role})=>pending(role),run:async({role})=>{calls++;entered();await hold;return pending(role)}}
 const first=runFridayCardsJob({...o,worker})
 await ready
 const lock=path.join(o.podcastDir,'data/friday-card-jobs/ep66/worker.lock'),inode=fs.statSync(lock).ino
 const other=await runFridayCardsJob({...o,worker})
 assert.equal(other.status,'WORKER_BUSY');assert.equal(calls,1);assert.equal(fs.statSync(lock).ino,inode)
 finish();await first
 assert.equal(fs.statSync(lock).ino,inode)
})

test('later scope invalidation cannot leave an earlier stale formal group in the final result',async t=>{
 const o=fixture(t),finished=new Set(),calls=[]
 const worker={inspect:async({role})=>finished.has(role)?done(role):pending(role),run:async({role})=>{
  calls.push(role);finished.add(role)
  if(role==='weekly_event_review')finished.delete('weekly_taiwan_watch')
  return done(role)
 }}
 const result=await runFridayCardsJob({...o,worker})
 assert.deepEqual(calls,[...FRIDAY_CARD_ROLES])
 assert.equal(result.formal,false)
 assert.equal(result.groups.find(g=>g.role==='weekly_taiwan_watch').formal,false)
 const saved=JSON.parse(fs.readFileSync(path.join(o.podcastDir,'data/friday-card-jobs/ep66/latest.json')))
 assert.equal(saved.formal,false,'durable coordinator state also reflects the final readback')
})
