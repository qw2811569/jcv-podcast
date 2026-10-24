import fs from 'node:fs'
import path from 'node:path'
import {createHash} from 'node:crypto'
import {prepareCalendarSourceBinding as prepare,readCalendarSourceBinding as read,refreshCalendarSourceBinding as refresh,consumeCalendarSourceBindingLeaf as leaf} from '/home/chenkuichen/app/jcv-podcast.worktrees/p3-calendar-normal-k2-20261024/podcast/tools/lib/calendar-source-binding.mjs'
import {makeCalendarSourceBindingFixture as factory} from '/home/chenkuichen/app/jcv-podcast.worktrees/p3-calendar-normal-k2-20261024/podcast/tools/testlib/calendar-source-binding-fixture.mjs'
const out=path.dirname(new URL(import.meta.url).pathname), accepted='/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024'
const sha=b=>createHash('sha256').update(b).digest('hex')
const sort=v=>Array.isArray(v)?v.map(sort):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,sort(v[k])])):v
const raw=v=>Buffer.from(JSON.stringify(sort(v),null,2)+'\n')
const save=(n,v)=>fs.writeFileSync(path.join(out,n),JSON.stringify(v,null,2)+'\n')
const walk=root=>fs.readdirSync(root,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(path.join(root,e.name)):[path.join(root,e.name)])
const snapshot=root=>Object.fromEntries(walk(root).map(p=>[path.relative(root,p),fs.readFileSync(p)]))
const pins=root=>Object.fromEntries(walk(root).sort().map(p=>{const b=fs.readFileSync(p);return [path.relative(root,p),{bytes:b.length,sha256:sha(b)}]}))
const reset=(f,bank)=>{for(const p of walk(f.root)){if(!Object.hasOwn(bank,path.relative(f.root,p)))fs.unlinkSync(p)}for(const [rel,b]of Object.entries(bank)){fs.mkdirSync(path.dirname(path.join(f.root,rel)),{recursive:true});fs.writeFileSync(path.join(f.root,rel),b)}}
const json=(f,rel)=>JSON.parse(fs.readFileSync(path.join(f.root,rel)))
const put=(f,rel,v)=>{fs.mkdirSync(path.dirname(path.join(f.root,rel)),{recursive:true});fs.writeFileSync(path.join(f.root,rel),raw(v));return f.ref(rel)}
const cases=[], fixtures=[]
const range={from:'2026-11-02',through:'2026-11-06'}, prefix='data/calendar-source-bindings/ep68/'
const error=e=>({name:e.name,code:e.code??null,critical:e.critical??false,message:e.message})
function ownedFactory(){const f=factory(accepted);if(!f.root.startsWith(out+'/tmp/'))throw Error('SETUP_NOT_OWNED');fixtures.push(f);return f}
function emit(row){cases.push(row);console.log(JSON.stringify(row))}
function prepareArgs(f){return {podcastDir:f.root,requestPath:f.requestPath,expectedSha256:f.ref(f.requestPath).sha256,write:true}}
function inspect(h){return {keys:Object.keys(h),value:h,frozen:Object.isFrozen(h),binding_ref_frozen:Object.isFrozen(h.binding_ref),has_data:Object.hasOwn(h,'data'),has_G:Object.hasOwn(h,'view'),has_annual:Object.hasOwn(h,'annual'),has_B:Object.hasOwn(h,'binding'),has_PQ:Object.hasOwn(h,'policy')}}
let setupError=null,protectedEvidence=null
try {
 if(process.version!=='v24.13.1')throw Error('SETUP_NODE_VERSION')
 const f=ownedFactory(), clockStart=new Date().toISOString()
 const made=prepare(prepareArgs(f)) // Deliberately omit clock: real producer default Date now.
 const h=read({podcastDir:f.root,bindingRef:made.descriptor.binding_ref,episode:'ep68',requiredRange:range})
 if(made.status!=='WRITTEN')throw Error('SETUP_P0_NOT_WRITTEN')
 emit({id:'P0',expected:'success',actual:{producer:made,reader:h},clock:{mode:'default real now; no injected clock',started:clockStart,ended:new Date().toISOString()},fixture_registry_and_request:'owned synthetic E/date/range, source bytes real pinned originals; not native finance'})
 const bank=snapshot(f.root),baselinePins=pins(f.root)
 const baseline={request:json(f,f.requestPath),b:json(f,prefix+'binding.json'),g:json(f,prefix+'year-view.json')}
 function state(){return {request:json(f,f.requestPath),b:json(f,prefix+'binding.json'),g:json(f,prefix+'year-view.json'),requestDirty:false,callerPath:prefix+'binding.json'}}
 function seal(s){if(s.requestDirty)put(f,f.requestPath,s.request);s.b.view_ref=put(f,prefix+'year-view.json',s.g);const ref=put(f,s.callerPath,s.b),intent=json(f,prefix+'intent.json'),pin=json(f,prefix+'pin.json');intent.request_sha256=f.ref(f.requestPath).sha256;intent.binding_ref=ref;pin.binding_ref=ref;pin.view_generation=s.b.view_ref.sha256;put(f,prefix+'intent.json',intent);put(f,prefix+'pin.json',pin);return ref}
 const experiments=[
  ['N1','typed critical reject',s=>{s.b.purpose='INVALID_PURPOSE'}],
  ['N2','typed critical reject',s=>{s.g.scope.calendar_year=2027}],
  ['N3','typed critical reject',s=>{s.g.exception_inventory=[]}],
  ['N4','typed critical reject',s=>{s.g.exceptions[0].sources[0].published={date:'2026-10-22',at:'2026-10-22T00:00:00+08:00',precision:'date'}}],
  ['N5','typed critical reject after matching request/B policy triples',s=>{s.b.policy_ref=f.ref('data/strategy-evaluation/research-mainline-shadow-policy-v2.json');s.request.policy_ref=s.b.policy_ref;s.requestDirty=true}],
  ['N6','typed critical reject; original B-only cutoff mutation',s=>{s.b.source_cutoff_at='2026-10-24T01:55:00.844666+00:00'}],
  ['N7','typed critical reject',s=>{const a=json(f,prefix+'profile-adoption.json');a.entry='OWNER_FINANCIAL_APPROVAL';const ref=put(f,prefix+'profile-adoption.json',a);for(const d of s.g.exceptions[0].sources)d.adoption_ref=ref}],
  ['A-market-census','typed critical reject',s=>{s.g.exceptions[0].sources=[structuredClone(s.g.exceptions[0].sources[0]),structuredClone(s.g.exceptions[0].sources[0])];fs.appendFileSync(path.join(f.root,s.request.inputs.tpex_text.path),'owned foreign drift\n')}],
  ['B-status-progress','SUCCESS required (legal current status progress)',s=>{const r=json(f,'episode-registry.json');r.episodes.ep68.status='recorded';put(f,'episode-registry.json',r)}],
  ['C-sameintent-active-progress','READY reused required (legal unrelated active progress)',s=>{const r=json(f,'episode-registry.json');r.active_episode='ep69';r.episodes.ep69={...r.episodes.ep68,episode:69,air_date:'2026-11-06'};put(f,'episode-registry.json',r)}],
  ['D-alternate-binding','typed critical reject',s=>{s.callerPath=prefix+'alternate-binding.json'}],
  ['E-previous-binding','typed critical unsupported reject',s=>{const old=prefix+'previous-binding.json';fs.writeFileSync(path.join(f.root,old),bank[prefix+'binding.json']);s.b.previous_binding_ref=f.ref(old)}],
  ['F-month13','typed critical DATE_INVALID reject',s=>{s.callerRange={from:'2026-13-01',through:'2026-11-06'}}],
 ]
 for(const [id,expected,mutate] of experiments){
  reset(f,bank);const s=state();mutate(s);const caller=seal(s),before=pins(f.root),row={id,expected,caller,requiredRange:s.callerRange??range,request_ref:f.ref(f.requestPath),view_ref:s.b.view_ref,binding:s.b,intent:json(f,prefix+'intent.json'),pin:json(f,prefix+'pin.json'),before,clock:{mode:'baseline P0 actual bound time preserved',bound_at:s.b.bound_at}}
  try {row.actual={outcome:'RETURNED',value:id.startsWith('C-')?prepare(prepareArgs(f)):read({podcastDir:f.root,bindingRef:caller,episode:'ep68',requiredRange:s.callerRange??range})}}
  catch(e){row.actual={outcome:'THREW',...error(e)}}
  row.after=pins(f.root);row.api_wrote_files=JSON.stringify(row.before)!==JSON.stringify(row.after)
  emit(row)
 }
 reset(f,bank)
 const handle=read({podcastDir:f.root,bindingRef:made.descriptor.binding_ref,episode:'ep68',requiredRange:range})
 const refreshed=refresh({podcastDir:f.root,handle,requiredRange:range});let calls=0
 const atLeaf=leaf({podcastDir:f.root,handle,requiredRange:range,effect:current=>{calls++;return inspect(current)}})
 emit({id:'API-data',expected:'validated G/annual/B/PQ available in fresh private handle',actual:{read:inspect(handle),refresh:inspect(refreshed),leaf:atLeaf,leaf_callback_calls:calls},clock:{bound_at:baseline.b.bound_at},effect:'inspection only; no downstream writer'})
 reset(f,bank);protectedEvidence={baseline:baselinePins,final:pins(f.root),exact:JSON.stringify(baselinePins)===JSON.stringify(pins(f.root))};if(!protectedEvidence.exact)throw Error('SETUP_FINAL_BANK_NOT_RESET')
 // Second and final small bank: another real Friday in 2026, owned registry only.
 const f2=ownedFactory(),rq=structuredClone(f2.request),r=json(f2,'episode-registry.json')
 rq.episode='ep69';rq.selection_date='2026-11-13';rq.required_calendar_range={from:'2026-11-09',through:'2026-11-20'};rq.source_cutoff_at='2026-11-13T20:00:00+08:00'
 r.active_episode='ep69';r.episodes={ep69:{...r.episodes.ep68,episode:69,air_date:rq.selection_date}}
 put(f2,'episode-registry.json',r);f2.requestPath='requests/ep69.json';put(f2,f2.requestPath,rq)
 const rr={id:'RANGE-generic-Friday',expected:'normal producer WRITTEN and fresh success for legal 2026-11-13 / two-week range',request:rq,request_ref:f2.ref(f2.requestPath),before:pins(f2.root),clock:{mode:'default actual Date now, omitted clock',started:new Date().toISOString()},owned_registry_only:true}
 try{const p=prepare(prepareArgs(f2));rr.actual={outcome:'RETURNED',producer:p,reader:read({podcastDir:f2.root,bindingRef:p.descriptor.binding_ref,episode:'ep69',requiredRange:{from:'2026-11-16',through:'2026-11-20'}})}}catch(e){rr.actual={outcome:'THREW',...error(e)}}
 rr.clock.ended=new Date().toISOString();rr.after=pins(f2.root);emit(rr)
 if(cases.length!==16)throw Error('SETUP_CASE_COUNT')
}catch(e){setupError=error(e);console.error(JSON.stringify({classification:'SETUP_OR_HARNESS_ERROR_NOT_PRODUCT_RED',...setupError}))}
finally{const cleanup=[];for(const f of fixtures){f.cleanup();cleanup.push({root:f.root,removed:!fs.existsSync(f.root)})}save('results.json',{runtime:{execPath:process.execPath,version:process.version,pid:process.pid},cases,setup_error:setupError,fixture_count:fixtures.length,protected_fixture:protectedEvidence,cleanup,source_edits:false,writer_cli:false,downstream_mutation_proof:false,dual_OS_proof:false});process.exitCode=setupError?2:cases.some(c=>c.id==='A-market-census'&&c.actual.outcome==='RETURNED')?1:0}
