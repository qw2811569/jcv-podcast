import fs from 'node:fs'
import path from 'node:path'
import {createHash} from 'node:crypto'
import {prepareCalendarSourceBinding,readCalendarSourceBinding} from '/home/chenkuichen/app/jcv-podcast.worktrees/p3-calendar-normal-k2-20261024/podcast/tools/lib/calendar-source-binding.mjs'
import {makeCalendarSourceBindingFixture} from '/home/chenkuichen/app/jcv-podcast.worktrees/p3-calendar-normal-k2-20261024/podcast/tools/testlib/calendar-source-binding-fixture.mjs'

const out=path.dirname(new URL(import.meta.url).pathname)
const accepted='/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024'
const sha=b=>createHash('sha256').update(b).digest('hex')
const sort=v=>Array.isArray(v)?v.map(sort):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,sort(v[k])])):v
const bytes=v=>Buffer.from(JSON.stringify(sort(v),null,2)+'\n')
const filePin=p=>{const b=fs.readFileSync(p),s=fs.statSync(p);return {bytes:b.length,sha256:sha(b),inode:s.ino}}
const save=(name,value)=>fs.writeFileSync(path.join(out,name),JSON.stringify(value,null,2)+'\n')
const cases=[]
let f
try {
  if(process.version!=='v24.13.1')throw Error('REVIEW_SETUP_WRONG_NODE')
  f=makeCalendarSourceBindingFixture(accepted)
  if(!f.root.startsWith(out+'/tmp/'))throw Error('REVIEW_SETUP_FIXTURE_NOT_OWNED')
  const prefix='data/calendar-source-bindings/ep68/'
  const bindingPath=prefix+'binding.json',viewPath=prefix+'year-view.json'
  const json=rel=>JSON.parse(fs.readFileSync(path.join(f.root,rel)))
  const put=(rel,v)=>fs.writeFileSync(path.join(f.root,rel),bytes(v))
  const bank=()=>Object.fromEntries(fs.readdirSync(path.join(f.root,prefix)).sort().map(n=>[n,filePin(path.join(f.root,prefix,n))]))
  const requiredRange={from:'2026-11-02',through:'2026-11-06'}
  const fixtureStart=Object.fromEntries(Object.entries(f.request.inputs).map(([k,v])=>[k,filePin(path.join(f.root,v.path))]))
  const made=prepareCalendarSourceBinding({podcastDir:f.root,requestPath:f.requestPath,expectedSha256:f.expectedSha256,write:true,clock:()=>new Date('2026-10-24T06:30:00.123Z')})
  const initial=readCalendarSourceBinding({podcastDir:f.root,bindingRef:made.descriptor.binding_ref,episode:'ep68',requiredRange})
  if(made.status!=='WRITTEN'||initial.applied_exceptions.length!==0)throw Error('REVIEW_SETUP_NORMAL_POSITIVE_FAILED')
  cases.push({id:'P0-normal',expected:'WRITTEN then fresh success / empty applied exceptions',actual:{producer:made,reader:initial},setup_success:true})
  console.log(JSON.stringify(cases.at(-1)))
  const originals=Object.fromEntries(fs.readdirSync(path.join(f.root,prefix)).map(n=>[n,fs.readFileSync(path.join(f.root,prefix,n))]))
  const protectedPaths=[...Object.values(f.request.inputs),f.request.retrieval_ref,f.request.extraction_ref,f.request.policy_ref,...f.request.authority_refs]
  for(const name of ['research-mainline-shadow-policy-v1.json','research-mainline-shadow-policy-v2.json'])protectedPaths.push(f.ref('data/strategy-evaluation/'+name))
  const protectedBefore=Object.fromEntries(protectedPaths.map(r=>[r.path,filePin(path.join(f.root,r.path))]))
  const reset=()=>{for(const[n,b]of Object.entries(originals))fs.writeFileSync(path.join(f.root,prefix,n),b)}
  const experiments=[
    ['N1-invalid-purpose',(b,g)=>{b.purpose='INVALID_PURPOSE'},'closed Binding.purpose enum'],
    ['N2-wrong-year-scope',(b,g)=>{g.scope.calendar_year=2027},'YearView calendar_year contradicts 2026 scope/annual'],
    ['N3-empty-inventory',(b,g)=>{g.exception_inventory=[]},'required literal inventory replaced by empty array'],
    ['N4-wrong-publication',(b,g)=>{g.exceptions[0].sources[0].published={date:'2026-10-22',at:'2026-10-22T00:00:00+08:00',precision:'date'}},'date-only publication must have at:null; invented midnight'],
    ['N5-wrong-effective-policy',(b,g)=>{b.policy_ref=f.ref('data/strategy-evaluation/research-mainline-shadow-policy-v2.json')},'correct raw SHA/bytes of original v2 policy is not effective v3'],
    ['N6-cutoff-before-availability',(b,g)=>{b.source_cutoff_at='2026-10-24T01:55:00.844666+00:00'},'cutoff exactly 1us before latest official retrieval; also before original import/adoption/bound'],
    ['N7-fake-adoption',(b,g)=>{const rel=prefix+'profile-adoption.json',a=json(rel);a.entry='OWNER_FINANCIAL_APPROVAL';put(rel,a);for(const d of g.exceptions[0].sources)d.adoption_ref=f.ref(rel)},'normal engineering adoption entry must not become financial approval'],
  ]
  for(const[id,mutate,target]of experiments){
    reset();const baseline=bank(),b=json(bindingPath),g=json(viewPath)
    mutate(b,g)
    put(viewPath,g);b.view_ref=f.ref(viewPath);put(bindingPath,b)
    const caller=f.ref(bindingPath),intent=json(prefix+'intent.json'),pin=json(prefix+'pin.json')
    intent.binding_ref=caller;pin.binding_ref=caller;pin.view_generation=b.view_ref.sha256
    put(prefix+'intent.json',intent);put(prefix+'pin.json',pin)
    const before=bank()
    const row={id,target,expected:'typed critical rejection',caller,view_ref:b.view_ref,baseline,before,rehash_and_owned_pin_intent_synchronized:true}
    try{row.actual={outcome:'ACCEPTED_INVALID',returned:readCalendarSourceBinding({podcastDir:f.root,bindingRef:caller,episode:'ep68',requiredRange})}}
    catch(e){row.actual={outcome:'THREW',name:e.name,code:e.code??null,critical:e.critical??false,message:e.message}}
    row.after=bank();row.reader_bank_unchanged=JSON.stringify(row.before)===JSON.stringify(row.after)
    row.observation_layer='public fresh reader acceptance only; no downstream mutation/spawn proof'
    cases.push(row);console.log(JSON.stringify(row))
  }
  reset()
  const protectedAfter=Object.fromEntries(protectedPaths.map(r=>[r.path,filePin(path.join(f.root,r.path))]))
  if(JSON.stringify(protectedBefore)!==JSON.stringify(protectedAfter))throw Error('REVIEW_SETUP_PROTECTED_FIXTURE_INPUT_DRIFT')
  save('results.json',{runtime:{execPath:process.execPath,version:process.version,pid:process.pid},fixture_root:f.root,normal_initialization_succeeded:true,reader_experiments:8,negative_acceptances:cases.filter(c=>c.actual?.outcome==='ACCEPTED_INVALID').length,cases,official_and_PQ_receipts_fixture_preserved:{before:protectedBefore,after:protectedAfter},five_input_initial:fixtureStart,owned_bank_reset:true,source_edit:false,writer_cli_executed:false})
  fs.rmSync(f.root,{recursive:true,force:true})
  save('fixture-cleanup.json',{owned_fixture_removed:true,path:f.root,raw_results_retained:true})
  process.exitCode=cases.some(c=>c.actual?.outcome==='ACCEPTED_INVALID')?1:0
}catch(e){console.error(JSON.stringify({classification:'SETUP_OR_HARNESS_ERROR_NOT_PRODUCT_RED',name:e.name,message:e.message,stack:e.stack}));save('setup-error.json',{message:e.message,cases_completed:cases.length});process.exitCode=2}
