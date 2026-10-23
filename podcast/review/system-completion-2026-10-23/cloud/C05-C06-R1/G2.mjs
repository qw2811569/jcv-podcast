import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import assert from 'node:assert/strict'
import { fileURLToPath, pathToFileURL } from 'node:url'
const evidence=path.dirname(fileURLToPath(import.meta.url)),root=path.resolve(evidence,'../../../../..'),tools=path.join(root,'podcast/tools')
const {runAuthorJob,AUTHOR_SCHEMA_VERSION,DEFAULT_TRANSACTION_MARKER}=await import(pathToFileURL(path.join(tools,'run-podcast-author-job.mjs')))
const {inspectCoworkHandoff}=await import(pathToFileURL(path.join(tools,'run-cowork-handoff.mjs')))
const {FRIDAY_EVENT_FILES}=await import(pathToFileURL(path.join(tools,'promote-friday-events.mjs')))
const source=fs.readFileSync(path.join(tools,'run-podcast-author-job.test.mjs'),'utf8')
const extracted=source.slice(source.indexOf('function fixture(t,'),source.indexOf('\nconst repairPrepare ='))
const hash=b=>crypto.createHash('sha256').update(b).digest('hex')
const forwardRegister=(episode,air_date)=>({schema_version:'friday-event-forward/v1',episode,air_date,status:'recording_ready',events:[]})
const SELF_REVIEW_FENCE='```cowork-self-review\n{"schema_version":"cowork-self-review/1"}\n```'
// Reuse ONLY existing scratch builder and I/O spies. Never substitute runAuthorJob.
// Lifecycle inspector is the original fixture simulation, NOT full brief/checker proof.
const fixture=new Function('fs','os','path','assert','FRI','at','FRIDAY_EVENT_FILES','forwardRegister','SELF_REVIEW_FENCE',
  extracted.replaceAll('import.meta.dirname',JSON.stringify(tools))+';return fixture')(fs,os,path,assert,'2026-09-18',x=>new Date(x),FRIDAY_EVENT_FILES,forwardRegister,SELF_REVIEW_FENCE)
const t={after:()=>{}},report={group:'G2',provenance:{fixture_extract_sha256:hash(extracted),source:'podcast/tools/run-podcast-author-job.test.mjs:function fixture',lifecycle:'existing staged fixture inspector for public-cache orchestration; real inspector for EP65 stop marker'},cases:[],true_upstream_calls:0,true_model_calls:0}
async function attempt(name,fn){try{report.cases.push({name,...await fn()})}catch(e){report.cases.push({name,error:e.message,stack:e.stack})}}
await attempt('same-window two phases reuse exact capture',async()=>{
 const f=fixture(t,{slot:'wed',date:'2026-09-23'});f.stage.raw();let captures=0
 const result=await runAuthorJob({...f.options,publicContext:()=>{captures++;return {episode:f.ep,captured_at:'2026-09-23T16:29:00+08:00',podcast:{status:'read',recent_items:[]},instagram:{status:'profile_read'}}}})
 return {scratch:f.root,status:result.status,error:result.error,captures,model_spy:f.activity.models.length,receipt:result.public_release_context,writing_has_reused:f.activity.modelBriefs[1]?.includes('"reused":true')}
})
await attempt('cross-window failed refresh retains unavailable and prior original',async()=>{
 const f=fixture(t);f.stage.raw();f.activity.skipSelfReview=true;let captures=0
 const capture=()=>{captures++;if(captures>1)throw Error('SYNTHETIC_CAPTURE_UNAVAILABLE');return {episode:f.ep,captured_at:'2026-09-18T16:29:00+08:00',podcast:{status:'read'},instagram:{status:'profile_read'}}}
 const a=await runAuthorJob({...f.options,publicContext:capture});const old=a.public_release_context,oldBytes=fs.readFileSync(path.join(f.root,old.path));f.activity.skipSelfReview=false
 const b=await runAuthorJob({...f.options,now:new Date('2026-09-18T18:30:00+08:00'),publicContext:capture})
 return {scratch:f.root,first_status:a.status,second_status:b.status,error:b.error,captures,model_spy:f.activity.models.length,prior_file_unchanged:oldBytes.equals(fs.readFileSync(path.join(f.root,old.path))),receipt:b.public_release_context,payload:JSON.parse(fs.readFileSync(path.join(f.root,b.public_release_context.path))),history_prefix_preserved:JSON.stringify(b.model_usage_history.slice(0,a.model_usage_history.length))===JSON.stringify(a.model_usage_history)}
})
await attempt('same episode/window/attempt prior ref with foreign cached payload',async()=>{
 const f=fixture(t);f.stage.raw();let captures=0
 const p=`data/author-jobs/${f.ep}/foreign-context.json`,body={episode:'ep54',captured_at:'2026-09-11T16:29:00+08:00',podcast:{status:'read',recent_items:[{description:'FOREIGN_OLD_DESCRIPTION_NOT_ACTUAL'}]},instagram:{status:'profile_read'}}
 f.write(p,body);const bytes=fs.readFileSync(path.join(f.root,p))
 f.write(`data/author-jobs/${f.ep}/latest.json`,{schema_version:AUTHOR_SCHEMA_VERSION,episode:f.ep,air_date:'2026-09-18',slot_type:'fri',window:'16:30',attempt:1,status:'WAITING_SOURCE',model_calls:0,steps:[],model_usage_history:[],public_release_context:{episode:f.ep,window:'16:30',attempt:1,path:p,sha256:hash(bytes),captured_at:body.captured_at,checked_at:'2026-09-11T16:30:00+08:00'}})
 const r=await runAuthorJob({...f.options,publicContext:()=>{captures++;throw Error('SHOULD_REFRESH_FOREIGN')}})
 return {scratch:f.root,status:r.status,error:r.error,captures,model_spy:f.activity.models.length,model_received_foreign:f.activity.modelBriefs.some(x=>x.includes('FOREIGN_OLD_DESCRIPTION_NOT_ACTUAL')),model_received_reused:f.activity.modelBriefs.some(x=>x.includes('"reused":true')),receipt:r.public_release_context}
})
await attempt('EP65 recording-completed marker without binding REAL inspector',async()=>{
 const f=fixture(t,{ep:'ep65',slot:'wed',date:'2026-10-21'});f.stage.raw();let captures=0,models=0
 f.write('ep65/cowork/recording-completed.json',{schema_version:'host-recording-completed/v1',episode:'ep65',air_date:'2026-10-21',source:'direct-user-message',owner_words:'本人已錄完',observed_at:'2026-10-21T15:00:00+08:00'})
 const snap=()=>{const out={};function walk(p){for(const d of fs.readdirSync(p,{withFileTypes:true})){const a=path.join(p,d.name);if(d.isDirectory())walk(a);else out[path.relative(f.root,a)]=hash(fs.readFileSync(a))}}walk(f.root);return out}
 const before=snap();const r=await runAuthorJob({...f.options,inspect:inspectCoworkHandoff,publicContext:()=>{captures++;throw Error('NO_CAPTURE')},runner:()=>{models++;throw Error('NO_MODEL')}})
 return {scratch:f.root,status:r.status,errors:r.errors,captures,model_spy:models,no_binding:!fs.existsSync(path.join(f.root,'ep65/recording-binding.json')),all_fixture_files_unchanged:JSON.stringify(before)===JSON.stringify(snap())}
})
// Trace the actual registration trigger, not an invented approved review receipt.
const builder=fs.readFileSync(path.join(tools,'build-cowork-brief.mjs'),'utf8')
report.prior_debt={source:'podcast/review/ep66-recording-2026-10-23/prior-debt.md',sha256:hash(fs.readFileSync(path.join(root,'podcast/review/ep66-recording-2026-10-23/prior-debt.md'))),consumer:'currentResearchReceipts -> forecast.previous_review_ref -> previous_review_context',actual_call:builder.includes('currentResearchReceipts(root, contract, receipts, makeReceipt)'),gap:'canonical producer for forecast.previous_review_ref and evidence/source metadata not supplied; no owner PASS manufactured',semantic_limit:'new binding copies file receipt only; metadata/evidence_kind/research_date/source refs are not projected as typed prior review data'}
fs.writeFileSync(path.join(evidence,'G2.result.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report,null,2))
