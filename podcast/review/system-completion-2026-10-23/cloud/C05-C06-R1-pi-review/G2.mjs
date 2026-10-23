import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import assert from 'node:assert/strict'
import {fileURLToPath,pathToFileURL} from 'node:url'
const E=path.dirname(fileURLToPath(import.meta.url)),ROOT=path.resolve(E,'../../../../..'),T=path.join(ROOT,'podcast/tools')
const imp=p=>import(pathToFileURL(path.join(T,p)))
const {runAuthorJob,AUTHOR_SCHEMA_VERSION}=await imp('run-podcast-author-job.mjs')
const {inspectCoworkHandoff}=await imp('run-cowork-handoff.mjs')
const {FRIDAY_EVENT_FILES}=await imp('promote-friday-events.mjs')
const sha=b=>crypto.createHash('sha256').update(b).digest('hex'),source=fs.readFileSync(path.join(T,'run-podcast-author-job.test.mjs'),'utf8')
const extracted=source.slice(source.indexOf('function fixture(t,'),source.indexOf('\nconst repairPrepare ='))
const forwardRegister=(episode,air_date)=>({schema_version:'friday-event-forward/v1',episode,air_date,status:'recording_ready',events:[]})
const fixture=new Function('fs','os','path','assert','FRI','at','FRIDAY_EVENT_FILES','forwardRegister','SELF_REVIEW_FENCE',extracted.replaceAll('import.meta.dirname',JSON.stringify(T))+';return fixture')(fs,os,path,assert,'2026-09-18',x=>new Date(x),FRIDAY_EVENT_FILES,forwardRegister,'```cowork-self-review\n{"schema_version":"cowork-self-review/1"}\n```')
const report={group:'G2',fixture_extract_sha256:sha(extracted),boundary:'true runAuthorJob; existing test fixture lifecycle inspector, except EP65 true inspectCoworkHandoff; only capture/model I/O spies; not full brief proof',cases:[],true_network:0,true_models:0}
const body=(ep='ep56')=>({episode:ep,air_date:'2026-09-18',purpose:'synthetic canonical producer-shaped body; description not actual',podcast:{status:'read',recent_items:[{description:'VALID_SYNTHETIC_PUBLIC_DESCRIPTION'}]},instagram:{status:'profile_read',known_posts:[],discovery_limited:true}})
async function record(name,fn){try{report.cases.push({name,...await fn()})}catch(e){report.cases.push({name,error:e.message,stack:e.stack})}}
await record('canonical producer body two phases (no invented window/attempt/time required)',async()=>{
 const f=fixture({after(){}});f.stage.raw();let captures=0
 const r=await runAuthorJob({...f.options,publicContext:()=>{captures++;return body(f.ep)}})
 return {root:f.root,status:r.status,error:r.error,captures,model_spy:f.activity.models.length,receipt:r.public_release_context,writing_reused:f.activity.modelBriefs[1]?.includes('"reused":true'),valid_description:f.activity.modelBriefs.every(x=>x.includes('VALID_SYNTHETIC_PUBLIC_DESCRIPTION'))}
})
await record('same-window original capture timestamp preserved',async()=>{
 const f=fixture({after(){}});f.stage.raw();let captures=0;const captured_at='2026-09-18T16:29:00+08:00'
 const r=await runAuthorJob({...f.options,publicContext:()=>{captures++;return {...body(f.ep),captured_at}}})
 return {root:f.root,status:r.status,captures,model_spy:f.activity.models.length,receipt:r.public_release_context,writing_reused:f.activity.modelBriefs[1]?.includes('"reused":true'),writing_original_time:f.activity.modelBriefs[1]?.includes(captured_at)}
})
for(const freshWrong of [false,true])await record(`original matching outer foreign inner; refresh ${freshWrong?'also foreign':'valid'}`,async()=>{
 const f=fixture({after(){}});f.stage.raw();let captures=0
 const rel=`data/author-jobs/${f.ep}/foreign-context.json`,old={...body('ep54'),air_date:'2026-09-11',captured_at:'2026-09-11T16:29:00+08:00',podcast:{status:'read',recent_items:[{description:'FOREIGN_OLD_DESCRIPTION_NOT_ACTUAL'}]}}
 f.write(rel,old)
 f.write(`data/author-jobs/${f.ep}/latest.json`,{schema_version:AUTHOR_SCHEMA_VERSION,episode:f.ep,air_date:'2026-09-18',slot_type:'fri',window:'16:30',attempt:1,status:'WAITING_SOURCE',model_calls:0,steps:[],model_usage_history:[],public_release_context:{episode:f.ep,window:'16:30',attempt:1,path:rel,sha256:sha(fs.readFileSync(path.join(f.root,rel))),captured_at:old.captured_at,checked_at:'2026-09-11T16:30:00+08:00'}})
 const original=sha(fs.readFileSync(path.join(f.root,rel)))
 const r=await runAuthorJob({...f.options,publicContext:()=>{captures++;return freshWrong?old:body(f.ep)}})
 return {root:f.root,status:r.status,error:r.error,captures,model_spy:f.activity.models.length,foreign_received:f.activity.modelBriefs.some(x=>x.includes('FOREIGN_OLD_DESCRIPTION_NOT_ACTUAL')),unavailable_received:f.activity.modelBriefs.some(x=>x.includes('PUBLIC_RELEASE_CONTEXT_IDENTITY_MISMATCH')),receipt:r.public_release_context,old_file_unchanged:sha(fs.readFileSync(path.join(f.root,rel)))===original}
})
for(const [name,patch] of [['wrong air_date',{air_date:'2026-09-11'}],['wrong cutoff',{current_cutoff:'2026-09-11'}],['wrong inner window',{window:'18:30'}],['future capture',{captured_at:'2099-01-01T00:00:00Z'}],['malformed capture',{captured_at:'not-a-date'}]])await record(name,async()=>{
 const f=fixture({after(){}});f.stage.raw();let captures=0
 const r=await runAuthorJob({...f.options,publicContext:()=>{captures++;return {...body(f.ep),...patch,podcast:{status:'read',recent_items:[{description:'INVALID_BODY_SENTINEL'}]}}}})
 return {status:r.status,captures,model_spy:f.activity.models.length,invalid_received:f.activity.modelBriefs.some(x=>x.includes('INVALID_BODY_SENTINEL')),receipt:r.public_release_context}
})
for(const fail of [false,true])await record(`cross-window refresh ${fail?'unavailable':'success'} preserves history`,async()=>{
 const f=fixture({after(){}});f.stage.raw();f.activity.skipSelfReview=true;let captures=0
 const capture=()=>{captures++;if(captures>1&&fail)throw Error('SYNTHETIC_CAPTURE_UNAVAILABLE');return {...body(f.ep),captured_at:captures===1?'2026-09-18T16:29:00+08:00':'2026-09-18T18:29:00+08:00'}}
 const a=await runAuthorJob({...f.options,publicContext:capture}),old=a.public_release_context,oldHash=sha(fs.readFileSync(path.join(f.root,old.path)))
 f.activity.skipSelfReview=false
 const b=await runAuthorJob({...f.options,now:new Date('2026-09-18T18:30:00+08:00'),publicContext:capture})
 return {root:f.root,first_status:a.status,second_status:b.status,captures,model_spy:f.activity.models.length,prior_model_calls:a.model_calls,current_model_calls:b.model_calls,prior_attempt:a.attempt,current_attempt:b.attempt,receipt:b.public_release_context,old_file_unchanged:oldHash===sha(fs.readFileSync(path.join(f.root,old.path))),history_prefix_preserved:JSON.stringify(b.model_usage_history.slice(0,a.model_usage_history.length))===JSON.stringify(a.model_usage_history)}
})
await record('EP65 real inspector marker without binding',async()=>{
 const f=fixture({after(){}},{ep:'ep65',slot:'wed',date:'2026-10-21'});f.stage.raw();let captures=0,models=0
 f.write('ep65/cowork/recording-completed.json',{schema_version:'host-recording-completed/v1',episode:'ep65',air_date:'2026-10-21',source:'direct-user-message',owner_words:'本人已錄完',observed_at:'2026-10-21T15:00:00+08:00'})
 const snapshot=()=>{const rows={};function walk(d){for(const f of fs.readdirSync(d,{withFileTypes:true})){const p=path.join(d,f.name);if(f.isDirectory())walk(p);else rows[path.relative(d,p)+'@'+path.dirname(p)]=sha(fs.readFileSync(p))}}walk(f.root);return rows}
 const before=snapshot();const r=await runAuthorJob({...f.options,inspect:inspectCoworkHandoff,publicContext:()=>{captures++;throw Error('NO_CAPTURE')},runner:()=>{models++;throw Error('NO_MODEL')}})
 return {root:f.root,status:r.status,errors:r.errors,captures,models,no_binding:!fs.existsSync(path.join(f.root,'ep65/recording-binding.json')),files_unchanged:JSON.stringify(before)===JSON.stringify(snapshot())}
})
fs.writeFileSync(path.join(E,'G2.result.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report,null,2))
