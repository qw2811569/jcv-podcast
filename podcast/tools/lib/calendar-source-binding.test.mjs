import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import {
  prepareCalendarSourceBinding as prepare,
  readCalendarSourceBinding as read,
  refreshCalendarSourceBinding as refresh,
  consumeCalendarSourceBindingLeaf as leaf,
  CalendarSourceBindingError,
} from './calendar-source-binding.mjs'
import {
  makeCalendarSourceBindingFixture as factory,
  readCalendarBindingJSON as json,
  putCalendarBindingJSON as put,
  snapshotCalendarBindingBank as snapshot,
  pinCalendarBindingBank as pins,
  resetCalendarBindingBank as reset,
  resealCalendarBindingState as reseal,
} from '../testlib/calendar-source-binding-fixture.mjs'

const evidence=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../review/system-completion-2026-10-24/C02-S2-K2-U1-R1-source')
const save=(rel,value)=>{const dest=path.join(evidence,rel);fs.mkdirSync(path.dirname(dest),{recursive:true});fs.writeFileSync(dest,Buffer.isBuffer(value)||typeof value==='string'?value:JSON.stringify(value,null,2)+'\n')}
const receipts=[]
const record=(finiteID,value)=>{receipts.push({finiteID,source:'podcast/tools/lib/calendar-source-binding.test.mjs',raw:'focused5.stdout',setup_error:null,...value});save('case-receipts.json',{schema:'k2-u1-r1-case-receipts/v1',cases:receipts})}
const repo=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../..')
const range={from:'2026-11-02',through:'2026-11-06'}
const base='data/calendar-source-bindings/ep68/'
const prepareArgs=f=>({podcastDir:f.root,requestPath:f.requestPath,expectedSha256:f.ref(f.requestPath).sha256,write:true})
const state=f=>({episode:'ep68',request:json(f,f.requestPath),binding:json(f,base+'binding.json'),view:json(f,base+'year-view.json'),adoption:json(f,base+'profile-adoption.json')})
const assertCritical=(code)=>(error)=>{assert.ok(error instanceof CalendarSourceBindingError);assert.equal(error.code,code);assert.equal(error.critical,true);return true}
const assertNoCanonicalWrite=(before,after)=>assert.deepEqual(after,before)
const frozen=value=>{assert.ok(Object.isFrozen(value));if(value&&typeof value==='object')for(const child of Object.values(value))frozen(child)}
function normal(){const f=factory(repo);const zero=pins(f),check=prepare({...prepareArgs(f),write:false});assert.equal(check.status,'IMPORT_REQUIRED');assertNoCanonicalWrite(zero,pins(f));const made=prepare(prepareArgs(f));assert.equal(made.descriptor.binding_ref.bytes,f.ref(base+'binding.json').bytes);assert.equal(made.status,'WRITTEN');return {f,made,bank:snapshot(f)}}
function persist(label,f,made){const prefix=`data/calendar-source-bindings/${f.request.episode}/`;save(`normal/${label}/request.json`,fs.readFileSync(path.join(f.root,f.requestPath)));const rows=artifacts(f,f.request.episode);for(const row of rows)save(`normal/${label}/${row.name}`,fs.readFileSync(path.join(f.root,row.ref.path)));save(`normal/${label}/truth.json`,{producer:made,request_ref:f.ref(f.requestPath),artifacts:rows,inputs:f.request.inputs,retrieval_ref:f.request.retrieval_ref,extraction_ref:f.request.extraction_ref,policy_ref:f.request.policy_ref,authority_refs:f.request.authority_refs});return rows}
function artifacts(f,episode='ep68') { const prefix=`data/calendar-source-bindings/${episode}/`; return ['normal-import.json','profile-adoption.json','registry-snapshot.json','year-view.json','binding.json','intent.json','pin.json'].map(name=>({name,value:json(f,prefix+name),ref:f.ref(prefix+name),pin:pins(f)[prefix+name]})) }

// The two original smoke checks remain independent of the named Pi finite projection.
test('C02-S2-K2-normal source creates and freshly reads an immutable binding',()=>{const f=factory(repo);try{const zero=pins(f),check=prepare({...prepareArgs(f),write:false});assert.equal(check.status,'IMPORT_REQUIRED');assertNoCanonicalWrite(zero,pins(f));const made=prepare({...prepareArgs(f),clock:()=>new Date('2026-10-24T06:30:00.123Z')});assert.deepEqual(read({podcastDir:f.root,bindingRef:made.descriptor.binding_ref,episode:'ep68',requiredRange:range}).applied_exceptions,[]);const again=prepare({...prepareArgs(f),clock:()=>new Date('2026-10-25T00:00:00Z')});assert.equal(again.reused,true);assert.equal(again.bound_at,made.bound_at);assert.equal(again.reused,true);assert.deepEqual(again.descriptor,made.descriptor)}finally{f.cleanup()}})
test('C02-S2-K2 caller triple and deleted PIN fail critically',()=>{const {f,made}=normal();try{assert.throws(()=>read({podcastDir:f.root,bindingRef:{...made.descriptor.binding_ref,bytes:1},episode:'ep68'}),e=>e instanceof CalendarSourceBindingError&&e.critical);fs.unlinkSync(path.join(f.root,base+'pin.json'));assert.throws(()=>prepare({...prepareArgs(f),write:false}),/PIN is missing/u)}finally{f.cleanup()}})

test('C02-S2-K2-U1 original Pi16 executable finite projection',async t=>{
  await t.test('O16-P0-normal-default-clock',()=>{const f=factory(repo);try{const before=pins(f), made=prepare(prepareArgs(f));persist('P0',f,made);assert.equal(made.status,'WRITTEN');const actual=artifacts(f);assert.equal(actual.length,7);for(const item of actual){assert.equal(item.ref.bytes,fs.readFileSync(path.join(f.root,item.ref.path)).length);assert.equal(typeof item.value,'object')}const handle=read({podcastDir:f.root,bindingRef:made.descriptor.binding_ref,episode:'ep68',requiredRange:range});assert.deepEqual(handle.applied_exceptions,[]);assert.equal(handle.data.B.source_cutoff_at,f.request.source_cutoff_at);assert.notDeepEqual(pins(f),before);record('O16-P0',{mutation:'normal/default Date',actual:{status:made.status},before,after:pins(f)})}finally{f.cleanup()}})

  const negatives=[
    ['O16-N1','PROFILE_INVALID',s=>{s.binding.purpose='INVALID_PURPOSE'}],
    ['O16-N2','VIEW_INVALID',s=>{s.view.scope.calendar_year=2027}],
    ['O16-N3','VIEW_INVALID',s=>{s.view.exception_inventory=[]}],
    ['O16-N4','DESCRIPTOR_INVALID',s=>{s.view.exceptions[0].sources[0].published={date:'2026-10-22',at:'2026-10-22T00:00:00+08:00',precision:'date'}}],
    ['O16-N5','POLICY_INVALID',(s,f)=>{const v2=f.ref('data/strategy-evaluation/research-mainline-shadow-policy-v2.json');s.request.policy_ref=v2;s.binding.policy_ref=v2;s.requestDirty=true}],
    ['O16-N6','LINKAGE_INVALID',s=>{s.binding.source_cutoff_at='2026-10-24T01:55:00.844666+00:00'}],
    ['O16-N7','ADOPTION_INVALID',s=>{s.adoption.entry='OWNER_FINANCIAL_APPROVAL'}],
  ]
  for(const [id,code,mutate] of negatives)await t.test(id,()=>{const {f,bank}=normal();try{const s=state(f);mutate(s,f);const caller=reseal(f,s),before=pins(f);assert.throws(()=>read({podcastDir:f.root,bindingRef:caller,episode:'ep68',requiredRange:range}),assertCritical(code));assertNoCanonicalWrite(before,pins(f));assert.ok(bank[base+'binding.json']);record(id,{mutation:id,entry:'read',expected_guard:code,caller,before,after:pins(f),request_ref:f.ref(f.requestPath),view_ref:s.binding.view_ref})}finally{f.cleanup()}})

  await t.test('O16-A-market-census',()=>{const {f}=normal();try{const s=state(f);const twse=s.view.exceptions[0].sources.find(x=>x.market==='twse');s.view.exceptions[0].sources=[structuredClone(twse),structuredClone(twse)];assert.equal(Object.keys(s.request.inputs).length,5);fs.appendFileSync(path.join(f.root,s.request.inputs.tpex_text.path),'owned foreign drift\n');const caller=reseal(f,s),before=pins(f);assert.throws(()=>read({podcastDir:f.root,bindingRef:caller,episode:'ep68',requiredRange:range}),assertCritical('VIEW_INVALID'));assertNoCanonicalWrite(before,pins(f));record('O16-A-market-census',{mutation:'O16-A-market-census',entry:'read',before,after:pins(f)})}finally{f.cleanup()}})
  await t.test('O16-B-status-progress',()=>{const {f,made}=normal();try{const registry=json(f,'episode-registry.json');registry.episodes.ep68.status='recorded';put(f,'episode-registry.json',registry);const before=pins(f),handle=read({podcastDir:f.root,bindingRef:made.descriptor.binding_ref,episode:'ep68',requiredRange:range});assert.equal(handle.data.registry_identity.episode,'ep68');record('O16-B-status-progress',{mutation:'only status=recorded',actual:{outcome:'SUCCESS',identity:handle.data.registry_identity},before,after:pins(f)});assertNoCanonicalWrite(before,pins(f))}finally{f.cleanup()}})
  await t.test('O16-C-sameintent-active-progress',()=>{const {f,made}=normal();try{const registry=json(f,'episode-registry.json');registry.active_episode='ep69';registry.episodes.ep69={...registry.episodes.ep68,episode:69,air_date:'2026-11-06'};put(f,'episode-registry.json',registry);const before=artifacts(f),ready=prepare(prepareArgs(f)),after=artifacts(f);assert.equal(ready.status,'READY');assert.equal(ready.reused,true);assert.equal(ready.bound_at,made.bound_at);assert.deepEqual(ready.descriptor,made.descriptor);assert.deepEqual(after,before);record('O16-C-sameintent-active-progress',{mutation:'active ep69',actual:ready,before:pins(f),after:pins(f)})}finally{f.cleanup()}})
  await t.test('O16-D-alternate-binding',()=>{const {f}=normal();try{const s=state(f);s.callerPath=base+'alternate-binding.json';fs.writeFileSync(path.join(f.root,s.callerPath),fs.readFileSync(path.join(f.root,base+'binding.json')));const caller=reseal(f,s),before=pins(f);assert.throws(()=>read({podcastDir:f.root,bindingRef:caller,episode:'ep68',requiredRange:range}),assertCritical('PATH_INVALID'));assertNoCanonicalWrite(before,pins(f));record('O16-D-alternate-binding',{mutation:'O16-D-alternate-binding',entry:'read',before,after:pins(f)})}finally{f.cleanup()}})
  await t.test('O16-E-previous-binding',()=>{const {f,bank}=normal();try{const previous=base+'previous-binding.json';fs.writeFileSync(path.join(f.root,previous),bank[base+'binding.json']);const s=state(f);s.binding.previous_binding_ref=f.ref(previous);const caller=reseal(f,s),before=pins(f);assert.throws(()=>read({podcastDir:f.root,bindingRef:caller,episode:'ep68',requiredRange:range}),assertCritical('REBIND_UNSUPPORTED'));assertNoCanonicalWrite(before,pins(f));record('O16-E-previous-binding',{mutation:'O16-E-previous-binding',entry:'read',before,after:pins(f)})}finally{f.cleanup()}})
  await t.test('O16-F-month13',()=>{const {f,made}=normal();try{const before=pins(f);assert.throws(()=>read({podcastDir:f.root,bindingRef:made.descriptor.binding_ref,episode:'ep68',requiredRange:{from:'2026-13-01',through:'2026-11-06'}}),assertCritical('DATE_INVALID'));assertNoCanonicalWrite(before,pins(f));record('O16-F-month13',{mutation:'O16-F-month13',entry:'read',before,after:pins(f)})}finally{f.cleanup()}})
  await t.test('O16-API-data',()=>{const {f,made}=normal();try{const handle=read({podcastDir:f.root,bindingRef:made.descriptor.binding_ref,episode:'ep68',requiredRange:range}),next=refresh({podcastDir:f.root,handle,requiredRange:range});assert.notEqual(next,handle);let callbacks=0;const observed=leaf({podcastDir:f.root,handle,requiredRange:range,effect:current=>{callbacks++;frozen(current.data);return current.data}});assert.equal(callbacks,1);assert.deepEqual(Object.keys(observed),['G','B','annual_view','policy','registry_identity','range']);assert.ok(observed.annual_view.trading_exception_dates.length>0);assert.deepEqual(observed.policy.lineage.map(row=>row.version),['research-mainline-shadow-v3','research-mainline-shadow-v2','research-mainline-shadow-v1']);assert.deepEqual(observed.range.requested,range);const api={read:handle,refresh:next,leaf:observed,callback_calls:callbacks};save('api-data.json',api);record('O16-API-data',{mutation:'read/refresh/leaf',entry:'read/refresh/leaf',actual:api,before:pins(f),after:pins(f)})}finally{f.cleanup()}})
  await t.test('O16-RANGE-generic-Friday',()=>{const f=factory(repo);try{const request=structuredClone(f.request),registry=json(f,'episode-registry.json');request.episode='ep69';request.selection_date='2026-11-13';request.required_calendar_range={from:'2026-11-09',through:'2026-11-20'};request.source_cutoff_at='2026-11-13T20:00:00+08:00';registry.active_episode='ep69';registry.episodes={ep69:{...registry.episodes.ep68,episode:69,air_date:'2026-11-13'}};put(f,'episode-registry.json',registry);f.request=request;f.requestPath='requests/ep69.json';put(f,f.requestPath,request);const made=prepare(prepareArgs(f));persist('RANGE',f,made);assert.equal(made.status,'WRITTEN');assert.equal(artifacts(f,'ep69').length,7);const handle=read({podcastDir:f.root,bindingRef:made.descriptor.binding_ref,episode:'ep69',requiredRange:{from:'2026-11-16',through:'2026-11-20'}});assert.equal(handle.data.registry_identity.air_date,'2026-11-13');assert.deepEqual(handle.data.range.requested,{from:'2026-11-16',through:'2026-11-20'});record('O16-RANGE-generic-Friday',{mutation:'ep69 legal Friday',actual:{producer:made,range:handle.data.range},before:pins(f),after:pins(f)})}finally{f.cleanup()}})
})
