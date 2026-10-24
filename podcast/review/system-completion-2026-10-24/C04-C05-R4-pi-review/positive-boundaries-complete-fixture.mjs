import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import crypto from 'node:crypto'
import assert from 'node:assert/strict'
import {pathToFileURL} from 'node:url'
import {callerFixture,put,get,sha,cleanups,project,materials,build,writeBrief,check,context} from './fixtures.mjs'
const C='/home/chenkuichen/app/jcv-podcast.worktrees/p3-event-runtime-r4-review-20261024',T=C+'/podcast/tools'
const {checkFridayEvents}=await import(pathToFileURL(T+'/check-friday-events.mjs'))
const s=fs.readFileSync(T+'/check-friday-events.test.mjs','utf8')
const extract=n=>{const a=s.indexOf('function '+n+'(');assert.ok(a>=0,n);return s.slice(a,s.indexOf('\n}\n',a)+2).replaceAll('import.meta.dirname',JSON.stringify(T))}
const decl=['writeJson','sha','sources','reviewEvent','viewpointCopy','makeFixture','makeNextFridayFixture'].map(extract).join('\n')
const makeFriday=new Function('fs','path','os','crypto',s.slice(s.indexOf('const PRIOR_IDS'),s.indexOf('function writeJson'))+decl+';return makeNextFridayFixture')(fs,path,os,crypto)
const counts={pass:0,fail:0}
async function run(name,fn){try{const evidence=await fn();counts.pass++;console.log(JSON.stringify({name,status:'PASS',evidence}))}catch(e){counts.fail++;console.log(JSON.stringify({name,status:'FAIL',error:e.message,stack:e.stack}))}}
function chain(f){
 const opts=f.briefOptions
 const research=build(opts);writeBrief({podcastDir:f.root,brief:research});const rc=check(opts);assert.ok(rc.ok,rc.errors.join('\n'))
 const r=context(f.root,'ep52','research')
 put(f.root,'ep52/cowork/staged/research-pack.md','staged research');put(f.root,'ep52/audience-brief.json',{})
 const writing=build({...opts,phase:'writing'});writeBrief({podcastDir:f.root,brief:writing});const wc=check({...opts,phase:'writing'});assert.ok(wc.ok,wc.errors.join('\n'))
 return {opts,research,writing,r,w:context(f.root,'ep52','writing'),checks:{research:rc,writing:wc}}
}
try{
 await run('B2-initial-documents-bound-then-byte-drift-rejected-real-consumers',async()=>{
  const f=callerFixture()
  const pre=get(f.root,'ep52/editorial-intake.preclose.json'),first=pre.source_receipts.find(r=>r.id.startsWith('mops_'))
  const roster=get(f.root,first.path);roster.events=[{stock_id:'3037',name:'欣興',presentation_files_zh:['303720260904M001.pdf']}]
  const rosterReceipt=put(f.root,first.path,roster);first.sha256=rosterReceipt.sha256;if(first.bytes!==undefined)first.bytes=rosterReceipt.bytes
  const preReceipt=put(f.root,'ep52/editorial-intake.preclose.json',pre),delta=get(f.root,'ep52/editorial-intake.postclose-delta.json')
  delta.preclose.sha256=preReceipt.sha256;delta.conference_delta.mainline_relevance.source.sha256=preReceipt.sha256;put(f.root,'ep52/editorial-intake.postclose-delta.json',delta)
  const doc='ep52/editorial-intake-sources/research/research-documents.json'
  const raw=put(f.root,'data/raw/'+sha('%PDF-initial-bound-fixture')+'.pdf','%PDF-initial-bound-fixture')
  await materials({podcastRoot:f.root,episodeArg:'ep52',fetchedAt:'2026-09-06T16:00:00Z',collect:async()=>({}),collectDocuments:async()=>{
   put(f.root,doc,{version:'research-documents/v1',episode:'ep52',as_of_date:'2026-09-04',retrieved_at:'2026-09-06T16:00:00Z',retro_collected:true,complete:true,selection_context:{coverage:[]},source_receipts:[raw],documents:[{stock_id:'3037',company_name:'欣興',pdf_path:raw.path,pdf_sha256:raw.sha256,publication_date:'2026-09-03',publication_time_verified:true,extraction_status:'NOT_RUN_COWORK_READS_ORIGINAL'}]})
   return {manifestPath:doc}
  }})
  const c=chain(f)
  for(const phase of ['research','writing']){
   const b=c[phase],ctx=phase==='research'?c.r:c.w
   assert.ok(b.required_inputs.some(i=>i.role==='research_documents'))
   assert.ok(b.required_inputs.some(i=>i.role.startsWith('research_document_source_')&&i.path===raw.path))
   assert.ok(ctx.document_index.documents.some(d=>d.pdf_path===raw.path&&d.reading_status==='BOUND_SOURCE'))
   assert.ok(ctx.event_runtime_scope.source_scope.official_documents.some(d=>d.pdf_path===raw.path&&d.receipt.sha256===raw.sha256))
  }
  fs.appendFileSync(path.join(f.root,raw.path),'\nDRIFT')
  const results={}
  for(const phase of ['research','writing']){
   const checked=check({...c.opts,phase});assert.equal(checked.ok,false)
   assert.throws(()=>context(f.root,'ep52',phase),/DRIFT|漂移/u)
   results[phase]=checked
  }
  assert.throws(()=>build({...c.opts,phase:'writing'}),/DRIFT|漂移/u)
  return {initial_checks:c.checks,initial_roles:c.research.required_inputs.filter(i=>i.role.startsWith('research_document')).map(i=>i.role),drift_checks:results}
 })
 await run('B2-late-documents-full-context-and-rebuilt-inputs-unchanged',async()=>{
  const f=callerFixture()
  await materials({podcastRoot:f.root,episodeArg:'ep52',fetchedAt:'2026-09-06T16:00:00Z',collect:async()=>({})})
  const c=chain(f),raw=put(f.root,'data/raw/'+sha('late valid source')+'.pdf','late valid source')
  put(f.root,'ep52/editorial-intake-sources/research/research-documents.json',{version:'research-documents/v1',episode:'ep52',as_of_date:'2026-09-04',retrieved_at:'2026-09-06T16:00:00Z',retro_collected:true,complete:true,selection_context:{coverage:[]},source_receipts:[raw],documents:[{stock_id:'3037',company_name:'欣興',pdf_path:raw.path,pdf_sha256:raw.sha256,publication_date:'2026-09-03',publication_time_verified:true,extraction_status:'NOT_RUN_COWORK_READS_ORIGINAL'}]})
  assert.deepEqual(context(f.root,'ep52','research'),c.r);assert.deepEqual(context(f.root,'ep52','writing'),c.w)
  const rebuilt=build({...c.opts,phase:'writing'});assert.deepEqual(rebuilt.required_inputs,c.writing.required_inputs)
  writeBrief({podcastDir:f.root,brief:rebuilt});assert.deepEqual(context(f.root,'ep52','writing'),c.w)
  for(const phase of ['research','writing'])assert.equal(check({...c.opts,phase}).ok,true)
  return {both_full_contexts_unchanged:true,rebuilt_writing_full_context_unchanged:true,required_inputs_unchanged:true,document_index:context(f.root,'ep52','writing').document_index}
 })
 await run('B4-legal-current-distinct-compound-domains',()=>{
  const f=makeFriday({after:fn=>cleanups.push(fn)}),root=f.podcastDir,p='ep52/event-review-verdicts.json'
  assert.equal(checkFridayEvents({podcastDir:root,episodeArg:'ep52'}).status,'PASS')
  const before=project({podcastRoot:root,episodeArg:'ep52',researchCutoff:'2026-09-04'});assert.equal(before.events[0].temporal_state,'resolved')
  const v=get(root,p);v.events[0].source[0].url='https://mops.twse.com.tw/official-event';v.events[0].source[1].url='https://www.cna.com.tw/news/confirmed-event';put(root,p,v)
  const validator=checkFridayEvents({podcastDir:root,episodeArg:'ep52'});assert.equal(validator.status,'PASS',validator.issues.join('\n'))
  let accepted=null,error=null;try{accepted=project({podcastRoot:root,episodeArg:'ep52',researchCutoff:'2026-09-04'}).events[0]}catch(e){error=e.message}
  console.log(JSON.stringify({observation:'legal-compound-domain-evidence',validator,sources:v.events[0].source,accepted,error,registrable_domains:['twse.com.tw','cna.com.tw'],proof_layer:'true existing Friday fixture + real validator + exact production event projector'}))
  assert.equal(error,null,'Legal distinct registrable domains must not collide on public suffix com.tw');assert.equal(accepted.temporal_state,'resolved')
  return {validator,accepted}
 })
}finally{for(const fn of cleanups.reverse())fn()}
console.log(JSON.stringify({summary:counts,node:process.version,argv:process.argv}));if(counts.fail)process.exitCode=1
