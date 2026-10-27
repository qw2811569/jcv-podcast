import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { researchStagedMarkdown,authorRaw3 } from './podcast-web-session.test.mjs'
import { verifyPacket } from '../testlib/native-p0-contract-fixture.mjs'
import { CaseContext,CASE_IDS,GOLDEN_IDS,ABI,ABI_PIN,CONSUMER_ABI,CONSUMER_ABI_PIN,deepFrozenOwnData,HarnessError,NotReached,ProductViolation,
 exact,fileRef,sha,utc,jsonBytes,canonicalBytes,inventory,contentInventory,requireSuccess,requireTyped,
 verifyRef,writingPacket,rows,mutations,snapshot,noEffects,lineageResult } from '../testlib/native-phase2-contract-fixture.mjs'

// SOURCE ONLY. No author-time import/syntax/Node/probe has been run. Every future
// dev/final invokes this same complete handler map; stage changes proof path only.
const handlers=new Map()
const deliveryId=(f,tag)=>f.request.request_id.slice(0,16)+'-'+sha(Buffer.from(f.request.request_id+':'+tag)).slice(0,16)
const provider=id=>({kind:'claude-native',run_id:'LOCAL_PHASE2_SAME_PROVIDER_'+id})
const pre=f=>({podcastDir:f.root,writerRef:f.writerRef,phase:'research',outputRoot:f.outputRoot})
const adoptArgs=f=>({podcastDir:f.root,writerRef:f.writerRef,researchReturn:f.researchReturn,outputRoot:f.outputRoot})
const writingArgs=f=>({podcastDir:f.root,writerRef:f.writerRef,outputRoot:f.outputRoot})
const rawArgs=(f,raw=f.raw3,parent=null,id=f.rawRequestId)=>({podcastDir:f.root,writerRef:f.writerRef,packetRef:f.writing.packet_ref,raw3:raw,parentDigest:parent,requestId:id,outputRoot:f.outputRoot})
async function call(ctx,f,operation,args,extra={}){return ctx.call(f,{operation,args,...extra})}
async function started(ctx,t,{future=false,clock=null}={}){
 const f=await ctx.fixture(t,{future,clock});assert.equal(fs.existsSync(path.join(f.root,f.ep,'cowork/staged/research-pack.md')),false)
 f.writerRef=requireSuccess(await call(ctx,f,'request',{podcastDir:f.root,request:f.request}),'WRITER_RESERVED').writer_ref
 f.initialActive=fs.readFileSync(path.join(f.base,'active.json'))
 const made=requireSuccess(await call(ctx,f,'prepare',pre(f)),'NATIVE_RESEARCH_PACKET_READY');f.phaseRef=made.phase_ref;f.packetRef=made.packet_ref
 f.packet=verifyPacket(f,f.packetRef,f.phaseRef)
 requireSuccess(await call(ctx,f,'grant',{podcastDir:f.root,writerRef:f.writerRef,packetRef:f.packetRef}),['WRITER_GRANTED','WRITER_REUSED'])
 f.providerRef=provider(ctx.id)
 requireSuccess(await call(ctx,f,'start',{podcastDir:f.root,writerRef:f.writerRef,packetRef:f.packetRef,providerRef:f.providerRef}),['WRITER_STARTED','WRITER_REUSED'])
 const brief=JSON.parse(fs.readFileSync(path.join(f.root,f.ep,'cowork/brief.research.json')))
 f.researchBytes=Buffer.from(researchStagedMarkdown(brief));f.researchReturn={schema:'podcast-native-research-return/v1',phase_ref:f.phaseRef,provider_ref:f.providerRef,files:{'research-pack.md':f.researchBytes}}
 f.rawRequestId=deliveryId(f,'r0')
 return f
}
async function research(ctx,f,extra={}){
 const result=await call(ctx,f,'adopt',adoptArgs(f),extra);const v=requireSuccess(result,'NATIVE_RESEARCH_ACCEPTED')
 exact(v,ABI.W_domain_abi.adoptNativeResearchReturn.exact_success_keys);f.research=v
 const receipt=JSON.parse(verifyRef(v.research_receipt_ref));exact(receipt,ABI.receipts.research.exact_keys);assert.equal(receipt.schema,ABI.receipts.research.schema)
 assert.deepEqual(receipt.writer_ref,f.writerRef);assert.deepEqual(receipt.phase_ref,f.phaseRef);assert.deepEqual(receipt.provider_ref,f.providerRef)
 const checker=JSON.parse(verifyRef(receipt.checker_ref));exact(checker,ABI.receipts.native_postcheck.exact_keys);assert.equal(checker.result.ok,true)
 verifyRef(checker.guard_snapshot_ref);verifyRef(checker.marker_snapshot_ref)
 const tx=JSON.parse(verifyRef(receipt.transaction_ref));exact(tx,ABI.receipts.research_transaction.exact_keys);assert.equal(tx.status,'RESEARCH_TRANSACTION_COMPLETE')
 assert.deepEqual(fs.readFileSync(path.join(f.root,f.ep,'cowork/staged/research-pack.md')),f.researchBytes)
 for(const target of tx.targets){exact(target,ABI.receipts.research_transaction.target_exact_keys);assert.deepEqual(fs.readFileSync(path.join(f.root,target.target_path)),verifyRef(target.after_ref));if(target.before_ref)verifyRef(target.before_ref)}
 f.researchReceipt=receipt;f.transaction=tx;return result
}
async function writing(ctx,f,extra={}){
 const result=await call(ctx,f,'writing',writingArgs(f),extra);f.writing=requireSuccess(result,'NATIVE_WRITING_PACKET_READY')
 exact(f.writing,ABI.W_domain_abi.prepareNativeWritingPacket.exact_success_keys)
 assert.equal(f.writing.phase_ref.phase,'writing');assert.deepEqual(f.writing.phase_ref.parent_phase_receipt_ref,f.research.research_receipt_ref)
 f.writingPacket=writingPacket(f,f.writing.packet_ref)
 const beforeRead=snapshot(f);const read=requireSuccess(await call(ctx,f,'phaseRead',{podcastDir:f.root,writerRef:f.writerRef,phaseRef:f.writing.phase_ref,stagingRoot:f.outputRoot}),'NATIVE_PHASE_PACKET_READ')
 assert.deepEqual(read.packet_ref,f.writing.packet_ref);assert.deepEqual(read.manifest,f.writingPacket.manifest);noEffects(f,beforeRead)
 f.raw3=authorRaw3(f,{review:{reviewed_at:f.syntheticNow}});return result
}
async function ready(ctx,t,options={}){const f=await started(ctx,t,options);await research(ctx,f);await writing(ctx,f);return f}
async function staged(ctx,f,raw=f.raw3,parent=null,id=f.rawRequestId){const result=await call(ctx,f,'raw',rawArgs(f,raw,parent,id));const v=requireSuccess(result,'NATIVE_WRITING_RAW3_STAGED');exact(v,ABI.W_domain_abi.stageNativeWritingRaw3.exact_success_keys);verifyRef(v.lineage_receipt_ref);const l=requireSuccess(await call(ctx,f,'lineage'),'LINEAGE_READ');assert.equal(l.completed[v.revision],true);assert.equal(l.reservations[v.revision].raw3_digest,v.raw3_digest);assert.equal(l.reservations[v.revision].packet_id,f.writing.packet_ref.packet_id);assert.deepEqual(JSON.parse(verifyRef(v.lineage_receipt_ref)),l.receipts[v.revision]);ctx.artifact('lineage-'+result.process.number+'.json',l);f.latest={...v,provider_ref:f.providerRef};return result}
async function complete(ctx,f){const c=lineageResult(f.latest);const r=await call(ctx,f,'complete',{podcastDir:f.root,writerRef:f.writerRef,completion:c});const v=requireSuccess(r,'WRITER_COMPLETED');exact(v,ABI.W_domain_abi.completeNativeWriter.exact_success_keys);const receipt=JSON.parse(verifyRef(v.completion_receipt_ref));exact(receipt,ABI.receipts.completion_receipt.exact_keys);assert.deepEqual(receipt.completion,c);const read=requireSuccess(await call(ctx,f,'read',{podcastDir:f.root,writerRef:f.writerRef}),'WRITER_READ');assert.equal(read.state,'COMPLETED');assert.deepEqual(read.completion_receipt_ref,v.completion_receipt_ref);f.completion={value:v,input:c};return r}
const consumeArgs=f=>({podcastDir:f.root,writerRef:f.writerRef,packetRef:f.writing.packet_ref,stagingRoot:f.outputRoot})
async function consume(ctx,f,status,extra={}){
 // Freeze the original Web lineage before B can return or alter any reference.
 const originalReceiptRef={...f.latest.lineage_receipt_ref};const originalReceiptRaw=verifyRef(originalReceiptRef);const originalReceipt=JSON.parse(originalReceiptRaw)
 assert.match(originalReceipt.envelope_sha256,/^[a-f0-9]{64}$/u)
 const originalEnvelopeRef=fileRef(path.join(path.dirname(originalReceiptRef.path),'derived/envelope.json'));const originalEnvelopeRaw=verifyRef(originalEnvelopeRef)
 assert.equal(sha(originalEnvelopeRaw),originalReceipt.envelope_sha256,'original Web receipt pins the complete original derived envelope bytes')
 ctx.artifact('native-consumer-original-'+sha(originalReceiptRaw)+'.json',{lineage_receipt_ref:originalReceiptRef,lineage_receipt_base64:originalReceiptRaw.toString('base64'),envelope_ref:originalEnvelopeRef,envelope_base64:originalEnvelopeRaw.toString('base64')})
 const event=await call(ctx,f,'consume',consumeArgs(f),extra);const value=requireSuccess(event,status)
 exact(value,CONSUMER_ABI.return.exact_keys);assert.deepEqual([...event.shape.keys].sort(),[...CONSUMER_ABI.return.exact_keys].sort());deepFrozenOwnData(event.shape)
 assert.equal(value.schema,CONSUMER_ABI.return.schema_value);assert.deepEqual(value.writer_ref,f.writerRef);assert.deepEqual(value.packet_ref,f.writing.packet_ref)
 assert.deepEqual(value.completion_receipt_ref,f.completion.value.completion_receipt_ref);assert.deepEqual(value.lineage_receipt_ref,f.latest.lineage_receipt_ref)
 const raw=verifyRef(value.envelope_ref);assert.deepEqual(raw,originalEnvelopeRaw,'B must return the original Web envelope bytes, not a reserialized replacement');assert.equal(sha(raw),originalReceipt.envelope_sha256);const env=JSON.parse(raw);assert.equal(env.request_id,f.rawRequestId);assert.equal(env.phase,'writing')
 assert.equal(env.files['broadcast-script.md'],f.raw3['broadcast-script.md']);assert.equal(env.files['title-and-description.md'],f.raw3['title-and-description.md'])
 if(value.inbox_result_ref===null)assert.notEqual(status,'NATIVE_CANDIDATE_CONSUMED')
 else{
  const receipt=JSON.parse(verifyRef(value.inbox_result_ref));assert.equal(receipt.verdict,'ACCEPTED');assert.equal(receipt.raw_sha256,originalReceipt.envelope_sha256)
  const dir=path.dirname(value.inbox_result_ref.path);assert.deepEqual(fs.readFileSync(path.join(dir,'received.json')),originalEnvelopeRaw,'received bytes must equal the pre-consume original Web envelope without reserialization')
  for(const target of receipt.targets){const actual=fs.readFileSync(path.join(f.root,target.path));const copy=fs.readFileSync(path.join(f.root,target.copy));assert.equal(sha(actual),target.after_sha256);assert.deepEqual(actual,copy)}
  const postcheck=JSON.parse(fs.readFileSync(path.join(dir,'postcheck.json')));assert.equal(postcheck.ok,true);assert.deepEqual(postcheck.errors,[])
  ctx.artifact('native-consumer-'+event.process.number+'.json',{result:value,original_receipt:receipt,envelope_ref:value.envelope_ref,postcheck})
 }
 return event
}
function lastRecord(f){return rows(f).at(-1).value}
function preservedCanonical(f){return contentInventory(path.join(f.root,f.ep)).filter(x=>!x.path.startsWith('cowork/')&&x.path!=='cowork')}
async function typedNoEffect(ctx,f,operation,args,code){const before=snapshot(f);const r=await call(ctx,f,operation,args);requireTyped(r,code);noEffects(f,before);return r}
function assertionsFromAttacks(result,label){
 const events=result.process.events;const found=events.filter(e=>e.event==='MECHANICS_ATTACK'&&e.label.startsWith(label));assert.ok(found.length,'actual method attack must be reached')
 const starts=events.filter(e=>e.event==='INVOCATION_ENTER').map(e=>e.invocation)
 for(const a of found){
  assert.ok(a.error,'real method must throw');assert.equal(a.error.is_native_writer_error_instance,true);assert.equal(a.error.critical,true)
  const expected=/^(?:clone|forged|expired|borrowed-after-close)/u.test(a.label)?'NATIVE_WRITER_DOMAIN_HANDLE_INVALID':'NATIVE_WRITER_DOMAIN_STEP_INVALID';assert.equal(a.error.code,expected,'reject for the precise handle/step boundary, no unrelated error oracle')
  const descendants=new Set([a.invocation_id]);for(let changed=true;changed;){changed=false;for(const row of starts)if(descendants.has(row.parent_id)&&!descendants.has(row.id)){descendants.add(row.id);changed=true}}
  const causal=events.filter(e=>descendants.has(e.causal_invocation));assert.equal(starts.find(e=>e.id===a.invocation_id)?.kind,'attack')
  assert.ok(events.some(e=>e.event==='INVOCATION_SETTLED'&&e.invocation.id===a.invocation_id),'actual attack invocation settled')
  assert.deepEqual(mutations(causal),[],'all synchronous and async descendant effects of the rejected invocation are zero')
  assert.deepEqual(causal.filter(e=>['PROCESS_REQUEST','PROCESS_SPAWN','PROCESS_SYNC'].includes(e.event)),[],'rejected invocation cannot outsource unobserved child effects')
  if(!label.startsWith('reentry:'))assert.deepEqual(a.after,a.before,'no other concurrent normal invocation while this synchronous attack is sealed')
 }
 return found
}

async function barrier(ctx,f,operation,args,where,extra={}){
 const child=await ctx.worker(f,{operation,args,...extra,...(where.role?{barrier:where}:{controlBarrier:where})})
 const hit=await child.event(e=>e.event==='BARRIER')
 if(!hit){const result=await child.finish();requireSuccess(result);throw new HarnessError('OBSERVER_GAP: actual legal operation completed without required IO/method checkpoint '+JSON.stringify(where))}
 ctx.artifact('barrier-'+child.number+'.json',{hit,identity:child.identity});return child
}
handlers.set('P2-G-LEGACY-REAL',async(ctx,t)=>{
 const f=await ctx.fixture(t);const result=requireSuccess(await call(ctx,f,'legacy',undefined,{dueNow:f.now.toISOString(),workspaceRoot:f.workspace}))
 assert.equal(result.produced.checked.ok,true);assert.equal(result.produced.rechecked.ok,true);assert.equal(result.results[0].status,'ACCEPTED')
 assert.equal(result.activity.length,1);assert.equal(result.activity[0].held.guard.type,'directory');assert.equal(result.originalWeb.packet.status,'PACKET_STAGED')
 assert.equal(result.originalWeb.lineage.status,'LINEAGE_READ');assert.equal(result.originalWeb.lineage.reservations.length,1);assert.equal(result.originalWeb.staged.status,'CANDIDATE_STAGED');assert.equal(result.originalWeb.lineage.completed[0],true);assert.equal(result.originalWeb.lineage.receipts.length,1)
 assert.equal(fs.existsSync(f.base),false,'golden cannot reserve or require new W/P0/PhaseII APIs')
 ctx.artifact('original-legacy-normal.json',result)
})
handlers.set('P2-G-PERMISSION',async(ctx,t)=>{
 const f=await ctx.fixture(t);const result=requireSuccess(await call(ctx,f,'legacy',undefined,{dueNow:f.now.toISOString(),workspaceRoot:f.workspace}))
 const packetRef={packet_id:result.originalWeb.packet.packet_id,manifest_ref:fileRef(result.originalWeb.packet.manifest_path)}
 const packet=writingPacket(f,packetRef);assert.ok(packet.members.length>5)
 await ctx.permission(f,packet);assert.equal(fs.existsSync(f.base),false,'permission control must remain independent of missing PhaseII')
})
handlers.set('P2-NORMAL-FUTURE',async(ctx,t)=>{
 const f=await started(ctx,t,{future:true});const before=preservedCanonical(f);await ctx.permission(f,f.packet)
 await research(ctx,f);const b0=snapshot(f);const n0=requireSuccess(await call(ctx,f,'adopt',adoptArgs(f)),'NATIVE_RESEARCH_NOOP');assert.equal(n0.observed_at,f.research.observed_at);noEffects(f,b0);await writing(ctx,f);const b1=snapshot(f);const n1=requireSuccess(await call(ctx,f,'writing',writingArgs(f)),'NATIVE_WRITING_PACKET_NOOP');assert.deepEqual(n1.packet_ref,f.writing.packet_ref);assert.equal(n1.observed_at,f.writing.observed_at);noEffects(f,b1);await ctx.permission(f,f.writingPacket);await staged(ctx,f);await complete(ctx,f)
 assert.deepEqual(preservedCanonical(f),before);assert.equal(fs.existsSync(path.join(f.base,'active.json')),false)
 const beforeConsumer=snapshot(f);const event=await consume(ctx,f,'FUTURE_CANDIDATE_VERIFIED');const consumer=event.value
 assert.equal(consumer.inbox_result_ref,null);assert.deepEqual(consumer.issues,[]);noEffects(f,beforeConsumer)
 assert.deepEqual(preservedCanonical(f),before);ctx.artifact('future-complete.json',{P0:f.packetRef,P1:f.writing.packet_ref,research:f.research,completion:f.completion,consumer})
})
handlers.set('P2-NORMAL-DUE-CONSUMER',async(ctx,t)=>{
 const f=await ready(ctx,t)
 // Reachable original A guard: a blocked self-review cannot be reserved/completed.
 const bad=authorRaw3(f,{review:{reviewed_at:f.syntheticNow,blocking_findings:['LOCAL_UNRESOLVED_FINDING']}});const beforeBad=snapshot(f)
 const rejected=requireSuccess(await call(ctx,f,'raw',rawArgs(f,bad)),'NATIVE_WRITING_RAW3_REJECTED');exact(rejected,ABI.business_rejections.raw3.exact_keys)
 assert.ok(rejected.issues.some(x=>x.includes('blocking_findings')),'actual original checker rejects the real blocked review');noEffects(f,beforeBad)
 await staged(ctx,f);await complete(ctx,f)
 const event=await consume(ctx,f,'NATIVE_CANDIDATE_CONSUMED');assert.deepEqual(event.value.issues,[])
 assert.equal(fs.readFileSync(path.join(f.root,f.ep,'cowork/staged/broadcast-script.md'),'utf8'),f.raw3['broadcast-script.md'])
 assert.equal(fs.readFileSync(path.join(f.root,f.ep,'cowork/staged/title-and-description.md'),'utf8'),f.raw3['title-and-description.md'])
 const checks=event.process.events.filter(e=>e.event==='ORIGINAL_CHECKER_RETURN'&&e.phase==='writing')
 assert.ok(checks.some(e=>e.name==='checkStagedContent'&&e.result.checkScope==='writing-self-review-evidence'&&e.result.errors.length===0),'genuine original native B preflight/self-review body actually returned allclear')
 assert.ok(checks.some(e=>e.name==='checkCoworkStaged'&&e.result.check_scope==='writing-self-review-evidence'&&e.result.ok===true),'genuine original postcheck actually read current adopted bytes')
 const beforeNoop=snapshot(f);const noop=await consume(ctx,f,'NATIVE_CANDIDATE_NOOP');assert.deepEqual(noop.value.inbox_result_ref,event.value.inbox_result_ref);noEffects(f,beforeNoop)
 for(const [label,time]of [['before15','T06:59:59.000Z'],['at23','T15:00:00.000Z']])await ctx.subcase(label,async()=>{
  const g=await ready(ctx,t);await staged(ctx,g);await complete(ctx,g)
  const before=snapshot(g);const now=g.entry.air_date+time
  const gate=await consume(ctx,g,'NATIVE_CANDIDATE_NOT_DUE',{syntheticNow:now})
  assert.equal(gate.value.inbox_result_ref,null);assert.ok(gate.value.issues.length);noEffects(g,before)
  const clock=gate.process.events.find(e=>e.event==='TEST_CLOCK');assert.equal(clock.syntheticNow,now)
  ctx.artifact('consumer-clock-'+label+'.json',{candidate_completed_clock:g.syntheticNow,actual_consumer_clock:clock,candidate_refs:{writer:g.writerRef,packet:g.writing.packet_ref,completion:g.completion.value.completion_receipt_ref},claim:'readonly completed snapshot unchanged; current business clock admission tested via actual child Date, never public now override or fake completion'})
 })
})
handlers.set('P2-R1-CAP-COMPLETION-NOOP',async(ctx,t)=>{
 const f=await ready(ctx,t);await staged(ctx,f);const r0={...f.latest};const r1raw=authorRaw3(f,{scriptSuffix:'\n原 r1 修訂。',review:{reviewed_at:f.syntheticNow}});const id=deliveryId(f,'r1')
 await staged(ctx,f,r1raw,r0.raw3_digest,id);assert.equal(f.latest.revision,1)
 await typedNoEffect(ctx,f,'raw',rawArgs(f,authorRaw3(f,{scriptSuffix:'\n超額 r2。',review:{reviewed_at:f.syntheticNow}}),f.latest.raw3_digest,deliveryId(f,'r2')))
 await complete(ctx,f);const before=snapshot(f)
 const same=requireSuccess(await call(ctx,f,'raw',rawArgs(f,r1raw,r0.raw3_digest,id)),'NATIVE_WRITING_RAW3_NOOP');assert.equal(same.revision,1);noEffects(f,before)
 await typedNoEffect(ctx,f,'raw',rawArgs(f,f.raw3,null,f.rawRequestId))
 const reused=requireSuccess(await call(ctx,f,'complete',{podcastDir:f.root,writerRef:f.writerRef,completion:f.completion.input}),'WRITER_REUSED');assert.deepEqual(reused.completion_receipt_ref,f.completion.value.completion_receipt_ref);noEffects(f,before)
})
for(const [id,change,operation]of[
 ['P2-WRONG-WRITER',a=>{a.writerRef.owner_id='a'.repeat(64)},'adopt'],
 ['P2-WRONG-PROVIDER',a=>{a.researchReturn.provider_ref.run_id='LOCAL_FOREIGN_PROVIDER'},'adopt'],
 ['P2-WRONG-PHASE',a=>{a.researchReturn.phase_ref.phase='writing'},'adopt'],
 ['P2-WRONG-PARENT',a=>{a.researchReturn.phase_ref.parent_phase_receipt_ref={path:'/foreign/parent',bytes:1,sha256:'a'.repeat(64)}},'adopt'],
 ['P2-WRONG-PACKET',a=>{a.researchReturn.phase_ref.packet_ref.packet_id='b'.repeat(64)},'adopt'],
 ['P2-WRONG-REF',a=>{a.researchReturn.phase_ref.packet_ref.manifest_ref.sha256='c'.repeat(64)},'adopt'],
])handlers.set(id,async(ctx,t)=>{const f=await started(ctx,t);const args=structuredClone(adoptArgs(f));args.researchReturn.files={'research-pack.md':Buffer.from(f.researchBytes)};change(args);await typedNoEffect(ctx,f,operation,args);const valid=await research(ctx,f);assert.equal(valid.value.status,'NATIVE_RESEARCH_ACCEPTED')})
handlers.set('P2-BUSINESS-PREINTENT',async(ctx,t)=>{
 const f=await started(ctx,t);const args=adoptArgs(f);args.researchReturn={...f.researchReturn,files:{'research-pack.md':Buffer.from('missing all required content')}}
 const before=snapshot(f);const r=requireSuccess(await call(ctx,f,'adopt',args),'NATIVE_RESEARCH_REJECTED');exact(r,ABI.business_rejections.research.exact_keys)
 assert.ok(r.issues.length);assert.equal(Object.hasOwn(r,'critical'),false);noEffects(f,before);await research(ctx,f)
})
handlers.set('P2-SOURCECRITICAL-STOP',async(ctx,t)=>{
 for(const point of ['target','accepted','event','record'])await ctx.subcase(point,async()=>{
  const f=await started(ctx,t);const seq=String(lastRecord(f).sequence+1).padStart(8,'0')+'.json'
  const locations={target:{role:'RESEARCH_TARGET',point:'PRODUCT-READBACK'},accepted:{role:'RESEARCH_ACCEPTED',point:'FILE-SYNC'},event:{role:'EVENT',point:'BEFORE-OPEN',pathSuffix:seq},record:{role:'RECORD',point:'PRODUCT-READBACK',pathSuffix:seq}}
  const r=await call(ctx,f,'adopt',adoptArgs(f),{fault:{...locations[point],nativeCritical:true}})
  requireTyped(r,'NATIVE_WRITER_OWNERSHIP_UNKNOWN');assert.equal(r.error.is_injected_primary,true,'preserve exact original critical error object')
  const at=r.process.events.findIndex(e=>e.event==='FAULT_THROWN'&&e.which==='primary');assert.ok(at>=0,'fault must actually fire')
  assert.deepEqual(mutations(r.process.events,at+1),[],'no rollback/stage/status/marker/release mutation after critical')
  assert.equal(fs.existsSync(path.join(f.base,'intent.json')),true,'retain incomplete original global intent')
 })
})
handlers.set('P2-GUARD-W-ACCEPT',async(ctx,t)=>{
 const f=await started(ctx,t);const r=await research(ctx,f);const es=r.process.events
 const tx=es.findIndex(e=>e.event==='METHOD_RETURN'&&e.name==='sealResearchTransaction');assert.ok(tx>=0)
 const held=es[tx].held
 for(const [role,type]of [['guard','directory'],['owner','file'],['marker','file']]){
  const value=held[role];assert.ok(value&&typeof value==='object','actual T-complete '+role+' baseline must exist');assert.equal(value.type,type)
  for(const field of ['dev','ino','mode','nlink','uid','gid','size','mtime_ns','ctime_ns']){assert.equal(typeof value[field],'string',role+'.'+field+' must be an actual bigint fact');assert.match(value[field],/^[0-9]+$/u,role+'.'+field+' must be valid')}
  assert.ok(BigInt(value.ino)>0n);assert.ok(BigInt(value.nlink)>0n);assert.equal(BigInt(value.mode)&0o170000n,type==='file'?0o100000n:0o040000n)
  if(type==='file'){assert.ok(Number.isSafeInteger(value.bytes)&&value.bytes>=0);assert.equal(String(value.bytes),value.size);assert.match(value.sha256,/^[a-f0-9]{64}$/u)}
 }
 const finalize=es.findIndex(e=>e.event==='METHOD_ENTER'&&e.name==='finalizeAcceptedResearch');assert.ok(finalize>tx)
 const phases=['RESEARCH_ACCEPTED','EVENT','RECORD']
 for(const role of phases){const found=es.slice(tx,finalize).filter(e=>e.event==='IO_BOUNDARY'&&e.role===role);assert.ok(found.length,'actual '+role+' IO required');for(const e of found){assert.equal(e.held.guard.type,'directory');for(const role of ['guard','owner','marker']){assert.equal(e.held[role].dev,held[role].dev);assert.equal(e.held[role].ino,held[role].ino);assert.equal(e.held[role].sha256,held[role].sha256);assert.equal(e.held[role].type,held[role].type);for(const field of ['mode','nlink','uid','gid','mtime_ns','ctime_ns'])assert.equal(e.held[role][field],held[role][field])}}}
 const rec=es.findLastIndex((e,i)=>i<finalize&&e.event==='IO_BOUNDARY'&&e.role==='RECORD'&&e.point==='PRODUCT-READBACK');assert.ok(rec>tx)
 assert.ok(es.slice(rec+1,finalize).some(e=>e.event==='IO_BOUNDARY'&&e.role==='RESEARCH_TARGET'&&e.point==='PRODUCT-READBACK'),'actual final target read after W record, before cleanup')
 assert.equal(fs.existsSync(path.join(f.root,f.ep,'cowork/.session-lock')),false);assert.equal(fs.existsSync(path.join(f.root,f.ep,'cowork/inbox-transaction.json')),false)
 assert.equal(fs.existsSync(path.join(f.base,'intent.json')),false)
 await ctx.subcase('foreign-guard-inode',async()=>{
  const g=await started(ctx,t);const child=await barrier(ctx,g,'adopt',adoptArgs(g),{point:'AFTER_METHOD:sealResearchTransaction'})
  const owner=path.join(g.root,g.ep,'cowork/.session-lock/owner.json');const raw=fs.readFileSync(owner);const old=fs.lstatSync(owner,{bigint:true})
  const retention=ctx.createReturnDir(g,'guard-original-inode');assert.equal(fs.statSync(retention,{bigint:true}).dev,old.dev)
  const retained=path.join(retention,'retained-owner.json');fs.renameSync(owner,retained)
  const fd=fs.openSync(owner,'wx',0o600);try{fs.writeFileSync(fd,raw);fs.fsyncSync(fd)}finally{fs.closeSync(fd)}
  for(const dir of [path.dirname(owner),retention]){const d=fs.openSync(dir,fs.constants.O_RDONLY|fs.constants.O_DIRECTORY);try{fs.fsyncSync(d)}finally{fs.closeSync(d)}}
  const foreign=fs.lstatSync(owner,{bigint:true});assert.notEqual(String(foreign.ino),String(old.ino));assert.deepEqual(fs.readFileSync(retained),raw)
  ctx.artifact('guard-inode-attack.json',{before:{dev:String(old.dev),ino:String(old.ino)},after:{dev:String(foreign.dev),ino:String(foreign.ino)},retained:fileRef(retained),installed:fileRef(owner)})
  const at=child.events.length;child.send('R');const result=await child.finish();requireTyped(result);assert.deepEqual(mutations(child.events,at),[]);const after=fs.lstatSync(owner,{bigint:true});const retainedAfter=fs.lstatSync(retained,{bigint:true});assert.equal(String(after.dev),String(foreign.dev));assert.equal(String(after.ino),String(foreign.ino));assert.equal(String(retainedAfter.dev),String(old.dev));assert.equal(String(retainedAfter.ino),String(old.ino));assert.deepEqual(fs.readFileSync(owner),raw);assert.deepEqual(fs.readFileSync(retained),raw);child.persist()
 })
})
handlers.set('P2-CRASH-CLEANUP-ONLY',async(ctx,t)=>{
 const f=await started(ctx,t);const seq=String(lastRecord(f).sequence+1).padStart(8,'0')+'.json'
 const child=await barrier(ctx,f,'adopt',adoptArgs(f),{role:'RECORD',point:'PRODUCT-READBACK',pathSuffix:seq})
 const completedRecords=rows(f);assert.equal(completedRecords.at(-1).value.schema,'podcast-native-writer-record/v5')
 const stagedBytes=fs.readFileSync(path.join(f.root,f.ep,'cowork/staged/research-pack.md'))
 await child.kill('SIGKILL');child.persist()
 assert.equal(fs.existsSync(path.join(f.base,'intent.json')),true);assert.equal(fs.existsSync(path.join(f.root,f.ep,'cowork/.session-lock')),true)
 const recovered=await call(ctx,f,'adopt',adoptArgs(f));requireSuccess(recovered,'NATIVE_RESEARCH_NOOP')
 assert.deepEqual(rows(f),completedRecords);assert.deepEqual(fs.readFileSync(path.join(f.root,f.ep,'cowork/staged/research-pack.md')),stagedBytes)
 const forbidden=recovered.process.events.filter(e=>['IO_WRITE','IO_WRITE_CHUNK','IO_COPY','IO_MKDIR'].includes(e.event)&&!['RELEASED_GUARD'].includes(e.role));assert.deepEqual(forbidden,[],'complete after-state only permits own cleanup, never adoption/event/producer replay')
 assert.equal(fs.existsSync(path.join(f.base,'intent.json')),false);assert.equal(fs.existsSync(path.join(f.root,f.ep,'cowork/.session-lock')),false)
})
handlers.set('P2-MECHANICS-FORGE-CLONE',async(ctx,t)=>{
 const f=await started(ctx,t);await typedNoEffect(ctx,f,'open',{domainHandle:Object.freeze({})},'NATIVE_WRITER_DOMAIN_HANDLE_INVALID')
 const r=await research(ctx,f,{mechanicsAttack:'clone'});assertionsFromAttacks(r,'clone')
})
handlers.set('P2-MECHANICS-EXPIRED',async(ctx,t)=>{const f=await started(ctx,t);const r=await research(ctx,f,{mechanicsAttack:'expired'});assertionsFromAttacks(r,'expired:');assertionsFromAttacks(r,'borrowed-after-close:')})
handlers.set('P2-MECHANICS-REENTRY',async(ctx,t)=>{const f=await started(ctx,t);await research(ctx,f);const r=await writing(ctx,f,{mechanicsAttack:'reentry'});const attempted=r.process.events.find(e=>e.event==='REENTRY_ATTEMPT');assert.ok(attempted);assert.equal(attempted.first_settled,false);assert.equal(attempted.returned_thenable,true);assert.ok(r.process.events.some(e=>e.event==='INVOCATION_SETTLED'&&e.invocation.id===attempted.first_invocation_id));assertionsFromAttacks(r,'reentry:prepareWritingSources')})
handlers.set('P2-MECHANICS-ORDER',async(ctx,t)=>{
 for(const variant of ['skip','repeat','borrowed'])await ctx.subcase(variant,async()=>{const f=await started(ctx,t);const r=await research(ctx,f,{mechanicsAttack:variant});assertionsFromAttacks(r,variant+':')})
})
handlers.set('P2-AWAIT-LEAF-DRIFT',async(ctx,t)=>{
 // Each subcase reaches a different real method/leaf, changes actual held registry
 // bytes while the same invocation is blocked, then requires zero next effects.
 for(const name of ['preflightResearch','captureResearchInput','acquireResearchGuard','writeResearchMarker','checkResearchAfter'])await ctx.subcase('after-'+name,async()=>{
  const f=await started(ctx,t);const child=await barrier(ctx,f,'adopt',adoptArgs(f),{point:'AFTER_METHOD:'+name})
  const file=path.join(f.root,'episode-registry.json');const before=fs.readFileSync(file);fs.appendFileSync(file,'\n')
  ctx.bytes('drift/'+name+'-before.json',before);ctx.bytes('drift/'+name+'-after.json',fs.readFileSync(file))
  const at=child.events.length;child.send('R');const r=await child.finish();requireTyped(r)
  assert.deepEqual(mutations(child.events,at),[],'held registry drift stops every next controlled effect');child.persist()
 })
 await ctx.subcase('across-writing-await',async()=>{
  const f=await started(ctx,t);await research(ctx,f)
  const child=await barrier(ctx,f,'writing',writingArgs(f),{point:'ASYNC_METHOD_PENDING:prepareWritingSources'})
  const file=path.join(f.root,'episode-registry.json');const before=fs.readFileSync(file);fs.appendFileSync(file,'\n')
  ctx.bytes('drift/await-registry-before.json',before);ctx.bytes('drift/await-registry-after.json',fs.readFileSync(file))
  const at=child.events.length;child.send('R');const r=await child.finish();requireTyped(r);assert.deepEqual(mutations(child.events,at),[]);child.persist()
 })
})
handlers.set('P2-ROOT-REQUEST-PIN',async(ctx,t)=>{
 const f=await ready(ctx,t);const foreignRoot=ctx.createReturnDir(f,'foreign-root')
 await typedNoEffect(ctx,f,'writing',{...writingArgs(f),outputRoot:foreignRoot},'NATIVE_WRITER_ROOT_CONFLICT')
 await staged(ctx,f);await typedNoEffect(ctx,f,'raw',rawArgs(f,f.raw3,null,deliveryId(f,'changed-r0')),'NATIVE_WRITER_REQUEST_CONFLICT')
 await typedNoEffect(ctx,f,'raw',{...rawArgs(f),outputRoot:foreignRoot},'NATIVE_WRITER_ROOT_CONFLICT')
 const r1=authorRaw3(f,{scriptSuffix:'\n合法 r1。',review:{reviewed_at:f.syntheticNow}})
 await typedNoEffect(ctx,f,'raw',rawArgs(f,r1,f.latest.raw3_digest,f.rawRequestId),'NATIVE_WRITER_REQUEST_CONFLICT')
 await staged(ctx,f,r1,f.latest.raw3_digest,deliveryId(f,'r1'));assert.equal(f.latest.revision,1)
})
handlers.set('P2-TWO-OS-WINNER',async(ctx,t)=>{
 const f=await started(ctx,t);const args=adoptArgs(f)
 const a=await barrier(ctx,f,'adopt',args,{point:'BEFORE_PUBLIC_API'});const b=await barrier(ctx,f,'adopt',args,{point:'BEFORE_PUBLIC_API'})
 assert.notEqual(a.pid,b.pid);assert.notEqual(a.identity.start_ticks+':'+a.pid,b.identity.start_ticks+':'+b.pid)
 a.send('R');b.send('R');const results=await Promise.all([a.finish(),b.finish()]);a.persist();b.persist()
 const statuses=results.map(r=>requireSuccess(r).status);assert.equal(statuses.filter(s=>s==='NATIVE_RESEARCH_ACCEPTED').length,1)
 assert.ok(statuses.every(s=>['NATIVE_RESEARCH_ACCEPTED','NATIVE_RESEARCH_NOOP',ABI.busy_shape.status].includes(s)))
 assert.equal(rows(f).filter(r=>r.value.schema==='podcast-native-writer-record/v5').length,1)
 ctx.artifact('two-os-winner.json',{statuses,identities:[a.identity,b.identity],records:rows(f)})
})
handlers.set('P2-LEGACY-DI-PENDING',async(ctx,t)=>{
 const f=await ctx.fixture(t);const r=requireSuccess(await call(ctx,f,'legacy',undefined,{dueNow:f.now.toISOString(),workspaceRoot:f.workspace,legacyOptions:{pending:true}}))
 assert.equal(r.activity.length,3);assert.ok(r.activity.every(x=>x.held.guard.type==='directory'))
 assert.equal(r.results[0].status,'WRITING_PREPARE_FAILED');assert.equal(r.results[3].writing_prepare.attempts,3)
 const state=JSON.parse(fs.readFileSync(path.join(f.root,f.ep,'cowork/inbox-status.json')));assert.equal(state.writing_prepare.attempts,3);assert.equal(state.writing_prepare.pending,true)
 const g=await ctx.fixture(t);const critical=await call(ctx,g,'legacy',undefined,{dueNow:g.now.toISOString(),workspaceRoot:g.workspace,legacyOptions:{criticalPrepare:true}})
 requireTyped(critical,'NATIVE_WRITER_OWNERSHIP_UNKNOWN');assert.equal(critical.error.is_injected_primary,true)
 const at=critical.process.events.findIndex(x=>x.event==='LEGACY_CRITICAL_THROW');assert.ok(at>=0);assert.deepEqual(mutations(critical.process.events,at+1),[])
})
handlers.set('P2-HISTORY-CLOSED',async(ctx,t)=>{
 const f=await ctx.fixture(t);f.writerRef=requireSuccess(await call(ctx,f,'request',{podcastDir:f.root,request:f.request}),'WRITER_RESERVED').writer_ref
 f.initialActive=fs.readFileSync(path.join(f.base,'active.json'))
 const v3=await call(ctx,f,'read',{podcastDir:f.root,writerRef:f.writerRef});exact(requireSuccess(v3,'WRITER_READ'),['status','writer_ref','request','state','sequence','request_ref','event_ref','record_ref','observed_at'])
 const state=requireSuccess(await call(ctx,f,'state',{podcastDir:f.root,writerRef:f.writerRef}),'NATIVE_PHASE_STATE_READ');exact(state,ABI.P_abi.readNativePhaseState.exact_output_keys)
 for(const k of ['phase','phase_ref','packet_ref','grant_packet_ref','provider_ref','research_receipt_ref','lineage_receipt_ref','completion_receipt_ref'])assert.equal(state[k],null)
 const prepared=requireSuccess(await call(ctx,f,'prepare',pre(f)),'NATIVE_RESEARCH_PACKET_READY');f.phaseRef=prepared.phase_ref;f.packetRef=prepared.packet_ref
 requireSuccess(await call(ctx,f,'grant',{podcastDir:f.root,writerRef:f.writerRef,packetRef:f.packetRef}));f.providerRef=provider(ctx.id)
 requireSuccess(await call(ctx,f,'start',{podcastDir:f.root,writerRef:f.writerRef,packetRef:f.packetRef,providerRef:f.providerRef}))
 const v4=requireSuccess(await call(ctx,f,'read',{podcastDir:f.root,writerRef:f.writerRef}),'WRITER_READ');exact(v4,['status','writer_ref','request','state','sequence','request_ref','event_ref','record_ref','observed_at','schema','phase_ref','packet_ref','grant_packet_ref','provider_ref'])
 const historyBefore=rows(f);const v4state=requireSuccess(await call(ctx,f,'state',{podcastDir:f.root,writerRef:f.writerRef}),'NATIVE_PHASE_STATE_READ');for(const k of ['research_receipt_ref','lineage_receipt_ref','completion_receipt_ref'])assert.equal(v4state[k],null)
 f.researchBytes=Buffer.from(researchStagedMarkdown(JSON.parse(fs.readFileSync(path.join(f.root,f.ep,'cowork/brief.research.json')))))
 f.researchReturn={schema:'podcast-native-research-return/v1',phase_ref:f.phaseRef,provider_ref:f.providerRef,files:{'research-pack.md':f.researchBytes}}
 await research(ctx,f);assert.deepEqual(rows(f).slice(0,historyBefore.length),historyBefore)
 const v5=requireSuccess(await call(ctx,f,'read',{podcastDir:f.root,writerRef:f.writerRef}),'WRITER_READ');exact(v5,ABI.v5_disk.read.exact_keys)
 const record=rows(f).at(-1);exact(record.value,ABI.v5_disk.record.exact_keys);const ev=JSON.parse(verifyRef(record.value.event_ref));exact(ev,ABI.v5_disk.event.exact_keys);exact(ev.transition,ABI.v5_disk.event.transition_exact_keys)
 assert.deepEqual(record.value.previous_record_ref,historyBefore.at(-1).ref);assert.deepEqual(ev.previous_ref,historyBefore.at(-1).value.event_ref);assert.equal(record.value.sequence,historyBefore.at(-1).value.sequence+1)
 assert.deepEqual(fs.readFileSync(path.join(f.base,'active.json')),f.initialActive)
})

for(const id of CASE_IDS)test(id,{concurrency:false},async t=>{
 let ctx,primary=null,status='PASS'
 try{ctx=new CaseContext(id);const fn=handlers.get(id);if(!fn)throw new HarnessError('missing fixed handler '+id);await fn(ctx,t);if(ctx.errors.length)throw new ProductViolation('actual subcase assertions failed: '+JSON.stringify(ctx.errors))}
 catch(e){primary=e;status=GOLDEN_IDS.includes(id)||e instanceof HarnessError||e?.fixture_failure?'HARNESS_ERROR':e instanceof NotReached?'NOT_REACHED':'EXPECTED_RED'}
 if(ctx){try{({status}=await ctx.persist(primary,status))}catch(e){status='HARNESS_ERROR';primary??=e}}
 console.log(JSON.stringify({case_id:id,status,error:primary?{name:primary.name,code:primary.code,message:primary.message}:null,claim:'LOCAL_SYNTHETIC_CONFORMANCE'}))
 if(status!=='PASS')assert.fail(id+' '+status+' '+(primary?.message??''))
})
