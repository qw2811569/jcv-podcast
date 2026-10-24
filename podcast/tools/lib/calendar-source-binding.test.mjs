import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import { prepareCalendarSourceBinding, readCalendarSourceBinding, CalendarSourceBindingError } from './calendar-source-binding.mjs'
import { makeCalendarSourceBindingFixture } from '../testlib/calendar-source-binding-fixture.mjs'

const repo=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../..')
const digest=raw=>createHash('sha256').update(raw).digest('hex')
const canonical=value=>Buffer.from(`${JSON.stringify(Object.fromEntries(Object.keys(value).sort().map(k=>[k,value[k]])),null,2)}\n`)
const rewrite=(root,rel,value)=>{const raw=canonical(value);fs.writeFileSync(path.join(root,rel),raw);return {path:rel,bytes:raw.length,sha256:digest(raw)}}
function semanticMutation(f,mutate){
  const base='data/calendar-source-bindings/ep68/', read=rel=>JSON.parse(fs.readFileSync(path.join(f.root,rel)))
  const state={request:read(f.requestPath),binding:read(base+'binding.json'),view:read(base+'year-view.json'),adoption:read(base+'profile-adoption.json')};mutate(state)
  const adoptionRef=rewrite(f.root,base+'profile-adoption.json',state.adoption);for(const d of state.view.exceptions[0].sources)d.adoption_ref=adoptionRef
  state.binding.view_ref=rewrite(f.root,base+'year-view.json',state.view);const requestRaw=canonical(state.request);fs.writeFileSync(path.join(f.root,f.requestPath),requestRaw)
  const bindingRef=rewrite(f.root,base+'binding.json',state.binding),intent=read(base+'intent.json'),pin=read(base+'pin.json');intent.request_sha256=digest(requestRaw);intent.binding_ref=bindingRef;pin.binding_ref=bindingRef;pin.view_generation=state.binding.view_ref.sha256;rewrite(f.root,base+'intent.json',intent);rewrite(f.root,base+'pin.json',pin);return bindingRef
}
test('C02-S2-K2-normal source creates and freshly reads an immutable binding',()=>{
  const f=makeCalendarSourceBindingFixture(repo); try {
    const clock=()=>new Date('2026-10-24T06:30:00.123Z')
    assert.equal(prepareCalendarSourceBinding({podcastDir:f.root,requestPath:f.requestPath,expectedSha256:f.expectedSha256,clock}).status,'IMPORT_REQUIRED')
    const made=prepareCalendarSourceBinding({podcastDir:f.root,requestPath:f.requestPath,expectedSha256:f.expectedSha256,write:true,clock})
    assert.equal(made.status,'WRITTEN'); assert.equal(made.descriptor.binding_ref.bytes,f.ref('data/calendar-source-bindings/ep68/binding.json').bytes)
    const read=readCalendarSourceBinding({podcastDir:f.root,bindingRef:made.descriptor.binding_ref,episode:'ep68',requiredRange:{from:'2026-11-02',through:'2026-11-06'}})
    assert.deepEqual(read.applied_exceptions,[])
    const again=prepareCalendarSourceBinding({podcastDir:f.root,requestPath:f.requestPath,expectedSha256:f.expectedSha256,write:true,clock:()=>new Date('2026-10-25T00:00:00Z')})
    assert.equal(again.reused,true); assert.equal(again.bound_at,made.bound_at); assert.deepEqual(again.descriptor,made.descriptor)
  } finally { f.cleanup() }
})

test('C02-S2-K2 caller triple and deleted PIN fail critically',()=>{
  const f=makeCalendarSourceBindingFixture(repo); try {
    const made=prepareCalendarSourceBinding({podcastDir:f.root,requestPath:f.requestPath,expectedSha256:f.expectedSha256,write:true,clock:()=>new Date('2026-10-24T06:30:00Z')})
    assert.throws(()=>readCalendarSourceBinding({podcastDir:f.root,bindingRef:{...made.descriptor.binding_ref,bytes:1},episode:'ep68'}),error=>error instanceof CalendarSourceBindingError&&error.critical)
    fs.unlinkSync(path.join(f.root,'data/calendar-source-bindings/ep68/pin.json'))
    assert.throws(()=>prepareCalendarSourceBinding({podcastDir:f.root,requestPath:f.requestPath,expectedSha256:f.expectedSha256}),/PIN is missing/u)
  } finally { f.cleanup() }
})

test('C02-S2-K2 Pi P0 succeeds and N1-N7 semantic mutations all reject critically',async t=>{
  const cases=[
    ['N1 purpose',s=>{s.binding.purpose='INVALID_PURPOSE'}],
    ['N2 2027 scope',s=>{s.view.scope.calendar_year=2027}],
    ['N3 empty inventory',s=>{s.view.exception_inventory=[]}],
    ['N4 date-only midnight',s=>{s.view.exceptions[0].sources[0].published.at='2026-10-22T00:00:00+08:00'}],
    ['N5 effective v2 substitution',s=>{s.binding.policy_ref=fakeRef(s.binding.policy_ref,'research-mainline-shadow-policy-v2.json')}],
    ['N6 cutoff 1us early',s=>{s.request.source_cutoff_at='2026-10-24T01:55:00.844666+00:00';s.binding.source_cutoff_at=s.request.source_cutoff_at}],
    ['N7 fake financial adoption',s=>{s.adoption.entry='OWNER_FINANCIAL_APPROVAL'}],
  ]
  function fakeRef(ref,name){const rel=`data/strategy-evaluation/${name}`,raw=fs.readFileSync(path.join(repo,'podcast',rel));return {path:rel,bytes:raw.length,sha256:digest(raw)}}
  for(const [name,mutate] of cases)await t.test(name,()=>{const f=makeCalendarSourceBindingFixture(repo);try{const made=prepareCalendarSourceBinding({podcastDir:f.root,requestPath:f.requestPath,expectedSha256:f.expectedSha256,write:true,clock:()=>new Date('2026-10-24T06:30:00.123Z')});assert.doesNotThrow(()=>readCalendarSourceBinding({podcastDir:f.root,bindingRef:made.descriptor.binding_ref,episode:'ep68'}));const ref=semanticMutation(f,mutate);assert.throws(()=>readCalendarSourceBinding({podcastDir:f.root,bindingRef:ref,episode:'ep68'}),e=>e instanceof CalendarSourceBindingError&&e.critical)}finally{f.cleanup()}})
})

test('C02-S2-K2-R3 exposes frozen verified data and permits identity-stable registry progress',()=>{
  const f=makeCalendarSourceBindingFixture(repo);try{
    const made=prepareCalendarSourceBinding({podcastDir:f.root,requestPath:f.requestPath,expectedSha256:f.expectedSha256,write:true,clock:()=>new Date('2026-10-24T06:30:00Z')})
    const registry=JSON.parse(fs.readFileSync(path.join(f.root,'episode-registry.json')))
    registry.episodes.ep68.status='recorded';registry.active_episode='ep69';registry.episodes.ep69={...registry.episodes.ep68,episode:69,air_date:'2026-11-06'}
    fs.writeFileSync(path.join(f.root,'episode-registry.json'),`${JSON.stringify(registry,null,2)}\n`)
    const ready=prepareCalendarSourceBinding({podcastDir:f.root,requestPath:f.requestPath,expectedSha256:f.expectedSha256,write:true,clock:()=>new Date('2026-10-25T00:00:00Z')})
    assert.equal(ready.status,'READY');assert.equal(ready.bound_at,made.bound_at)
    const handle=readCalendarSourceBinding({podcastDir:f.root,bindingRef:made.descriptor.binding_ref,episode:'ep68'})
    assert.deepEqual(Object.keys(handle.data),['G','B','annual_view','policy','registry_identity','range'])
    assert.equal(handle.data.policy.lineage.length,3);assert.equal(handle.data.policy.effective_ref.sha256,handle.data.B.policy_ref.sha256)
    assert.equal(handle.data.annual_view.market,'TWSE');assert.ok(handle.data.annual_view.trading_exception_dates.length>0)
    assert.deepEqual(handle.data.range.requested,{from:'2026-10-26',through:'2026-11-06'});assert.ok(Object.isFrozen(handle.data.policy.lineage[0].policy))
  }finally{f.cleanup()}
})

test('C02-S2-K2-R3 generic Friday range succeeds and strict date/path/rebind cases reject',()=>{
  const f=makeCalendarSourceBindingFixture(repo);try{
    const registry=JSON.parse(fs.readFileSync(path.join(f.root,'episode-registry.json')));registry.active_episode='ep69';registry.episodes={ep69:{...registry.episodes.ep68,episode:69,air_date:'2026-11-13'}};fs.writeFileSync(path.join(f.root,'episode-registry.json'),`${JSON.stringify(registry,null,2)}\n`)
    const request=JSON.parse(fs.readFileSync(path.join(f.root,f.requestPath)));request.episode='ep69';request.selection_date='2026-11-13';request.required_calendar_range={from:'2026-11-09',through:'2026-11-20'};const requestPath='requests/ep69.json', requestRef=rewrite(f.root,requestPath,request)
    const made=prepareCalendarSourceBinding({podcastDir:f.root,requestPath,expectedSha256:requestRef.sha256,write:true,clock:()=>new Date('2026-10-24T06:30:00Z')})
    assert.equal(readCalendarSourceBinding({podcastDir:f.root,bindingRef:made.descriptor.binding_ref,episode:'ep69',requiredRange:request.required_calendar_range}).data.registry_identity.air_date,'2026-11-13')
    assert.throws(()=>readCalendarSourceBinding({podcastDir:f.root,bindingRef:made.descriptor.binding_ref,episode:'ep69',requiredRange:{from:'2026-13-01',through:'2026-11-20'}}),e=>e.code==='DATE_INVALID'&&e.critical)
    const alternate={...made.descriptor.binding_ref,path:'data/calendar-source-bindings/ep69/alternate.json'};fs.copyFileSync(path.join(f.root,made.descriptor.binding_ref.path),path.join(f.root,alternate.path));assert.throws(()=>readCalendarSourceBinding({podcastDir:f.root,bindingRef:alternate,episode:'ep69'}),e=>e.code==='REF_DRIFT'||e.code==='PATH_INVALID')
  }finally{f.cleanup()}
})
