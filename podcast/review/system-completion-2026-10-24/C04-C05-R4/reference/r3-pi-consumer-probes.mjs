import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import crypto from 'node:crypto'
import assert from 'node:assert/strict'
import {pathToFileURL} from 'node:url'
import {basic,temp,put,receipt,cleanups,project,write,context} from './fixtures.mjs'
const C='/home/chenkuichen/app/jcv-podcast.worktrees/p3-event-runtime-r3-review-20261024',T=C+'/podcast/tools'
const {preparePriorDebt}=await import(pathToFileURL(T+'/prepare-prior-debt.mjs'))
const {checkFridayEvents}=await import(pathToFileURL(T+'/check-friday-events.mjs'))
const s=fs.readFileSync(T+'/check-friday-events.test.mjs','utf8')
const extract=n=>{const a=s.indexOf('function '+n+'(');assert.ok(a>=0,n);return s.slice(a,s.indexOf('\n}\n',a)+2).replaceAll('import.meta.dirname',JSON.stringify(T))}
const decl=['writeJson','sha','sources','reviewEvent','viewpointCopy','makeFixture','makeNextFridayFixture'].map(extract).join('\n')
const makeFriday=new Function('fs','path','os','crypto',s.slice(s.indexOf('const PRIOR_IDS'),s.indexOf('function writeJson'))+decl+';return makeNextFridayFixture')(fs,path,os,crypto)
const counts={pass:0,fail:0}
async function run(name,fn){try{const evidence=await fn();counts.pass++;console.log(JSON.stringify({name,status:'PASS',evidence}))}catch(e){counts.fail++;console.log(JSON.stringify({name,status:'FAIL',error:e.message,stack:e.stack}))}}
try{
 await run('B4-two-kind-labels-without-source-identities',()=>{
  const f=makeFriday({after:fn=>cleanups.push(fn)}),root=f.podcastDir,p='ep52/event-review-verdicts.json'
  assert.equal(checkFridayEvents({podcastDir:root,episodeArg:'ep52'}).status,'PASS')
  const v=JSON.parse(fs.readFileSync(path.join(root,p)));v.events[0].source=[{kind:'official',as_of:'2026-09-04'},{kind:'news',as_of:'2026-09-04'}];put(root,p,v)
  const validator=checkFridayEvents({podcastDir:root,episodeArg:'ep52'});assert.equal(validator.status,'BLOCKED')
  let accepted=null,error=null;try{accepted=project({podcastRoot:root,episodeArg:'ep52',researchCutoff:'2026-09-04'}).events[0]}catch(e){error=e.message}
  console.log(JSON.stringify({observation:'Friday-current-source-identities',validator,accepted,error}));assert.ok(error,'Two kind labels without URL/title still resolved');return {validator,error}
 })
 await run('B5-data-raw-prefix-with-staged-md-not-governed-raw',()=>{
  const f=basic();const raw=put(f.root,'data/raw/staged-script.md','staged script, not a content-addressed official raw')
  const p='ep62/editorial-intake-sources/research/research-documents.json';put(f.root,p,{version:'research-documents/v1',episode:'ep62',source_receipts:[raw],documents:[{stock_id:'2330',pdf_path:raw.path,extraction_status:'NOT_RUN_COWORK_READS_ORIGINAL'}]})
  let accepted=null,error=null;try{accepted=project({...f.options,documentsPath:p}).source_scope.official_documents}catch(e){error=e.message}
  console.log(JSON.stringify({observation:'raw-prefix-only',accepted,error,proof_layer:'strict helper; not a claim normal builder accepts the noncanonical path'}));assert.ok(error,'data/raw prefix accepted staged md without governed raw identity');return {error}
 })
 await run('C06-five-calls-CASH-and-event-scope-normal-producer-context',()=>{
  const root=temp();fs.cpSync(C+'/podcast/review/ep66-recording-2026-10-23',root+'/review/ep66-recording-2026-10-23',{recursive:true})
  put(root,'episode-registry.json',{active_episode:'ep66',episodes:{ep64:{episode:64,air_date:'2026-10-16',slot_type:'fri',status:'published'},ep66:{episode:66,air_date:'2026-10-23',slot_type:'fri',status:'in_production'}}})
  put(root,'review/ep66-recording-2026-10-23/prior-debt.md','manual fixture must remain unchanged')
  const made=preparePriorDebt({podcastDir:root,episodeArg:'ep66',phase:'research',write:true})
  const event=write({podcastRoot:root,episodeArg:'ep66',researchCutoff:'2026-10-24'})
  const required=[receipt(root,made.path,'previous_review_context_generated'),event]
  put(root,'ep66/cowork/brief.writing.json',{episode:'ep66',phase:'writing',required_inputs:required})
  const c=context(root,'ep66','writing');assert.deepEqual(c.prior_review_index.calls.map(c=>c.name),['台表科','勤誠','弘塑','達發','至上']);assert.ok(c.prior_review_index.cash);assert.ok(c.event_runtime_scope);assert.equal(fs.readFileSync(root+'/review/ep66-recording-2026-10-23/prior-debt.md','utf8'),'manual fixture must remain unchanged')
  return {status:made.status,names:c.prior_review_index.calls.map(c=>c.name),cash:c.prior_review_index.cash,event_source:c.event_runtime_scope.source_scope.event_source,proof_layer:'true accepted current producer + typed consumer with both bindings; not a replacement for full C06 caller suite'}
 })
}finally{for(const fn of cleanups.reverse())fn()}
console.log(JSON.stringify({summary:counts,node:process.version,argv:process.argv}));if(counts.fail)process.exitCode=1
