// Transport regression only. Synthetic verified scopes are injected at the
// worker boundary; the authority reader, coordinator, ordinary API and final
// classifier remain real. No model, browser, notification or release is run.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { runFridayCardsJob } from './run-friday-cards-job.mjs'
import { scopeView, FRIDAY_CARD_ROLES, fridayCardsWindow } from './lib/friday-cards-policy.mjs'
import { FRIDAY_PROCESS_TERMINAL_STATUSES, loadVerifiedProcessTerminal, resolveResearchMainlineEntry } from './lib/friday-selection-authority.mjs'
import { classifyLaneResult } from './lib/production-notify.mjs'

// Keep the normal node --test entry usable. Only this child needs Node's module
// mock flag, to inject a worker through the ordinary API's real coordinator.
if (!process.execArgv.includes('--experimental-test-module-mocks')) {
 test('settlement transport through ordinary future-Friday consumer', t => {
  // A new node --test process must not inherit the parent runner context.
  const { NODE_TEST_CONTEXT, ...env } = process.env
  const child=spawnSync(process.execPath,['--experimental-test-module-mocks','--test','--test-reporter=tap',fileURLToPath(import.meta.url)],
   {encoding:'utf8',env:{...env,TMPDIR:'/tmp'},timeout:30000})
  assert.equal(child.status,0,child.stdout+child.stderr)
  assert.match(child.stdout, /^# tests 5$/mu, 'all five inner regressions must execute')
  assert.match(child.stdout, /^# fail 0$/mu, child.stdout+child.stderr)
  t.diagnostic('inner regressions executed: tests 5, fail 0')
 })
} else {
 const verified=role=>({friday_scope_api:'friday-card-scope/v1',role,status:'ALREADY_VERIFIED',formal:true,verified:true,missing:[]})
 function fixture(t, {withTerminal=true}={}) {
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'card-settlement-transport-'))
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}))
  const write=(rel,value)=>{const file=path.join(root,rel);fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,typeof value==='string'?value:JSON.stringify(value))}
  write('tools/episode-types.json',fs.readFileSync(new URL('./episode-types.json',import.meta.url),'utf8'))
  write('episode-registry.json',{schema_version:1,active_episode:'ep66',episodes:{ep66:{episode:66,air_date:'2026-10-23',weekday:'fri',slot_type:'fri',status:'in_production',previous_published_episode:'ep64',exception:null}}})
  const settlement={contract_version:'research-mainline-shadow-settlement-v1',strategy_id:'research-mainline-shadow-v1',episode:'ep66',cohort_kind:'WEEKLY',sequence:4,
   settled_at:'2026-10-24T00:10:00+08:00',issuance_ref:null,price_evidence_ref:null,status:'MISSED_ISSUANCE',window:null,results:[],reason:'SYNTHETIC transport only; no actual missed event',source_refs:[]}
  const rel='ep66/research-mainline-shadow-settlement.json'
  if(withTerminal)write(rel,settlement)
  const entry={episode:'ep66',cohort_kind:'WEEKLY',sequence:4,selection_date:'2026-10-23',issuance_ref:null,
   settlement_ref:withTerminal?{path:rel,sha256:crypto.createHash('sha256').update(fs.readFileSync(path.join(root,rel))).digest('hex')}:null}
  if(withTerminal)write('data/strategy-evaluation/research-mainline-shadow-index.json',{entries:[entry]})
  // The ordinary inventory checks presence; the injected scope workers below
  // replace all semantic authority. This marker is never a valid issuance.
  else write('ep66/research-mainline-shadow-issuance.json',{synthetic:true,purpose:'inventory wiring only; no issuance authority'})
  const readAuthority=()=>loadVerifiedProcessTerminal({podcastDir:root,episode:'ep66',entry:resolveResearchMainlineEntry({episode:'ep66',
   index:JSON.parse(fs.readFileSync(path.join(root,'data/strategy-evaluation/research-mainline-shadow-index.json')))})})
  // Real inventory discovery, synthetic image bytes: no visual acceptance claim.
  const {buildManifest,loadEpisodeContract}=fixture.contract
  const artifacts={}
  for(const role of FRIDAY_CARD_ROLES){
   artifacts[role]=buildManifest(loadEpisodeContract({podcastDir:root,episodeArg:'ep66'})).artifacts[role]
   if(!artifacts[role]?.cover)artifacts[role]=Object.fromEntries([1,2,3,4].map(n=>[`card${n}`,`${role}/${n}.png`]))
   for(const rel of Object.values(artifacts[role]))write(`ep66/${rel}`,'SYNTHETIC image bytes; no rendering')
  }
  write('ep66/deliverables.json',{artifacts})
  for(const name of ['biaotai-scan.json','selection-preflight.json','selection-first-pass.json','selection-finalization.json'])write(`ep66/${name}`,{synthetic:true})
  return {root,write,entry,settlement,readAuthority,options:{podcastDir:root,workspaceRoot:root,episodeArg:'ep66',now:new Date('2026-10-24T00:31:00+08:00'),check:true}}
 }
 fixture.contract=await import('./lib/episode-contract.mjs')

 test('ordinary three-scope wiring completes without a terminal and rechecks already-complete/next-day evidence',async t=>{
  const f=fixture(t,{withTerminal:false}),finished=new Set(),calls=[]
  let now=new Date('2026-10-23T20:00:00+08:00')
  const worker={inspect:async({role})=>finished.has(role)?verified(role):{...verified(role),status:'WAITING_CARD_INPUT',formal:false,verified:false,missing:['SYNTHETIC worker boundary']},
   run:async({role})=>{calls.push(role);finished.add(role);return verified(role)}}
  t.mock.module('./run-friday-cards-job.mjs',{namedExports:{runFridayCardsJob:options=>runFridayCardsJob({...options,worker})}})
  const {runCardJob}=await import('./run-podcast-card-job.mjs')
  const options={...f.options,check:false,clock:()=>now}
  const result=await runCardJob({...options,now})
  assert.deepEqual(calls,[...FRIDAY_CARD_ROLES])
  assert.equal(result.formal,true)
  assert.equal(result.status,'CARDS_VERIFIED')
  assert.equal(classifyLaneResult('cards',result).kind,'done')
  assert.equal(Object.hasOwn(result,'process_settlement'),false)
  const file=path.join(f.root,'data/friday-card-jobs/ep66/latest.json'),before=fs.readFileSync(file)
  const already=await runCardJob({...options,now})
  assert.equal(already.status,'CARDS_VERIFIED')
  assert.deepEqual(calls,[...FRIDAY_CARD_ROLES],'already complete creates no new producer attempts')
  now=new Date('2026-10-24T10:00:00+08:00')
  assert.equal((await runCardJob({...options,now})).status,'CARDS_VERIFIED')
  finished.delete('weekly_event_review')
  const stale=await runCardJob({...options,now})
  assert.equal(stale.status,'REPAIR_REQUIRED')
  assert.equal(stale.friday_cards_status,'DEADLINE_MISSED')
  assert.equal(stale.formal,false)
  assert.equal(stale.next_retry_at,null)
  assert.equal(classifyLaneResult('cards',stale).kind,'blocked')
  assert.deepEqual(calls,[...FRIDAY_CARD_ROLES],'next-day inspection never starts production')
  assert.deepEqual(fs.readFileSync(file),before,'already-complete and overdue reads leave the stored receipt unchanged')
  assert.equal(fs.existsSync(path.join(f.root,'ep66/research-mainline-shadow-settlement.json')),false)
  t.diagnostic('SYNTHETIC scope workers only; real ordinary API/coordinator/inventory/classifier. No terminal, real content acceptance or delivered notification claimed.')
 })

 test('real indexed MISSED reader → scope projection → ordinary runCardJob → missed classifier',async t=>{
  // This is a synthetic future session, not the host session Date.now().
  t.mock.timers.enable({apis:['Date'],now:new Date('2026-10-24T00:31:00+08:00').getTime()})
  const f=fixture(t),inspected=[],before=Date.now()
  const worker={inspect:async({role})=>{inspected.push(role);return {...verified(role),...(role==='friday_carousel'?{process_settlement:f.readAuthority().settlement.status}:{})}},run:async()=>assert.fail('no paid production')}
  // Only dependency injection is mocked; call the original coordinator body.
  t.mock.module('./run-friday-cards-job.mjs',{namedExports:{runFridayCardsJob:options=>runFridayCardsJob({...options,worker})}})
  const {runCardJob}=await import('./run-podcast-card-job.mjs')
  const result=await runCardJob(f.options),notification=classifyLaneResult('cards',result)
  assert.deepEqual(inspected,[...FRIDAY_CARD_ROLES])
  assert.equal(result.formal,true)
  assert.equal(result.friday_cards_status,'CARDS_VERIFIED')
  assert.equal(notification.status,'CARDS_VERIFIED_MAINLINE_MISSED','consumer must retain the verified process settlement')
  assert.equal(notification.kind,'missed')
  assert.equal(result.groups[0].process_settlement,'MISSED_ISSUANCE')
  assert.equal(result.process_settlement,'MISSED_ISSUANCE')
  assert.equal(Date.now(),before)
  assert.equal(fs.existsSync(path.join(f.root,'data/friday-card-jobs')),false,'read-only path creates no coordinator state')
  // A re-read cannot reuse a formerly valid reader result after bytes drift.
  f.write('ep66/research-mainline-shadow-settlement.json',{...f.settlement,reason:'changed bytes'})
  const stale=await runCardJob(f.options)
  assert.equal(stale.formal,false)
  assert.equal(Object.hasOwn(stale,'process_settlement'),false)
  assert.equal(classifyLaneResult('cards',stale).kind,'blocked')
  t.diagnostic('SYNTHETIC 2026-10-24(Sat) 00:31 +0800; real authority reader; injected scope verification only. No formal cards, provider acceptance or notification delivery proved.')
 })

 test('scope projection retains only recognized terminal from its own verified carousel',()=>{
  for(const status of FRIDAY_PROCESS_TERMINAL_STATUSES)assert.equal(scopeView('friday_carousel',{...verified('friday_carousel'),process_settlement:status}).process_settlement,status)
  const base={...verified('friday_carousel'),process_settlement:'MISSED_ISSUANCE'}
  for(const delta of [{process_settlement:undefined},{process_settlement:'CLOSED_CASH'},{process_settlement:'UNKNOWN'},{status:'UNKNOWN'},
   {friday_scope_api:'bad'},{role:'weekly_taiwan_watch'},{formal:false},{verified:false}]){
   assert.equal(Object.hasOwn(scopeView('friday_carousel',{...base,...delta}),'process_settlement'),false,JSON.stringify(delta))
  }
  for(const role of FRIDAY_CARD_ROLES.slice(1))assert.equal(Object.hasOwn(scopeView(role,{...verified(role),process_settlement:'MISSED_ISSUANCE'}),'process_settlement'),false)
 })

 test('coordinator ignores companion claims and persisted stale settlement, and refreshes final carousel',async t=>{
  const f=fixture(t)
  f.write('data/friday-card-jobs/ep66/latest.json',{schema_version:'friday-cards-job/v1',episode:'ep66',last_attempt_at:{},process_settlement:'MISSED_ISSUANCE',groups:[{...verified('friday_carousel'),process_settlement:'MISSED_ISSUANCE'}]})
  const prior=fs.readFileSync(path.join(f.root,'data/friday-card-jobs/ep66/latest.json'))
  const result=await runFridayCardsJob({...f.options,worker:{inspect:async({role})=>({...verified(role),...(role!=='friday_carousel'?{process_settlement:'VOID_SOURCE'}:{})})}})
  assert.equal(result.formal,true)
  assert.equal(Object.hasOwn(result,'process_settlement'),false)
  assert.deepEqual(fs.readFileSync(path.join(f.root,'data/friday-card-jobs/ep66/latest.json')),prior)
  // Production result may carry a terminal, but the final fresh inspection
  // removes it; neither an earlier projection nor persisted summary can win.
  let stale=true
  const refreshed=await runFridayCardsJob({...f.options,check:false,now:new Date('2026-10-23T20:00:00+08:00'),worker:{
   inspect:async({role})=>role==='friday_carousel'?{...verified(role),...(stale?{process_settlement:'MISSED_ISSUANCE'}:{})}:
    {...verified(role),...(stale?{status:'WAITING_CARD_INPUT',formal:false,verified:false}:{})},
   run:async({role})=>{stale=false;return verified(role)} }})
  assert.equal(refreshed.formal,true)
  assert.equal(Object.hasOwn(refreshed,'process_settlement'),false)
  assert.equal(Object.hasOwn(JSON.parse(fs.readFileSync(path.join(f.root,'data/friday-card-jobs/ep66/latest.json'))),'process_settlement'),false)
 })

 test('legal future-Friday process terminal starts after the card production window; VOID lacks a writer',t=>{
  t.mock.timers.enable({apis:['Date'],now:new Date('2026-10-23T20:00:00+08:00').getTime()})
  const f=fixture(t)
  assert.equal(fridayCardsWindow({airDate:'2026-10-23',now:new Date()}).canProduce,true)
  assert.throws(f.readAuthority,/未到當集截止|倒填/u)
  t.mock.timers.setTime(new Date('2026-10-24T00:31:00+08:00').getTime())
  assert.equal(f.readAuthority().settlement.status,'MISSED_ISSUANCE')
  assert.equal(fridayCardsWindow({airDate:'2026-10-23',now:new Date()}).canProduce,false)
  for(const status of ['VOID_SOURCE','VOID_CALENDAR']){
   f.write('ep66/research-mainline-shadow-settlement.json',{...f.settlement,status})
   f.entry.settlement_ref.sha256=crypto.createHash('sha256').update(fs.readFileSync(path.join(f.root,'ep66/research-mainline-shadow-settlement.json'))).digest('hex')
   f.write('data/strategy-evaluation/research-mainline-shadow-index.json',{entries:[f.entry]})
   assert.throws(f.readAuthority,/尚無具來源證據的 writer/u)
  }
 })
}
