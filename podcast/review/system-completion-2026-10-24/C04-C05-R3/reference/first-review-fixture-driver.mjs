import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import crypto from 'node:crypto'
import { pathToFileURL } from 'node:url'
const C='/home/chenkuichen/app/jcv-podcast.worktrees/p3-event-runtime-combined-review-20261023'
const tools=path.join(C,'podcast/tools')
const load=relative=>import(pathToFileURL(path.join(tools,relative)))
const {projectEventRuntimeScope:project,readEventRuntimeScope:read,writeEventRuntimeScope:write}=await load('lib/event-runtime-scope.mjs')
const {prepareCoworkMaterials:materials}=await load('prepare-cowork-materials.mjs')
const {buildCoworkBrief:build,writeCoworkBrief:writeBrief}=await load('build-cowork-brief.mjs')
const {checkCoworkBrief:check}=await load('check-cowork-brief.mjs')
const {authorContext:context}=await load('lib/podcast-author-context.mjs')
const {checkEditorialIntake}=await load('check-editorial-intake.mjs')
const sha=b=>crypto.createHash('sha256').update(b).digest('hex')
const cleanups=[]
const temp=()=>{const r=fs.mkdtempSync(path.join(os.tmpdir(),'c04-c05-first-pi-'));cleanups.push(()=>fs.rmSync(r,{recursive:true,force:true}));return r}
const put=(root,p,v)=>{const b=Buffer.isBuffer(v)?v:Buffer.from(typeof v==='string'?v:JSON.stringify(v));fs.mkdirSync(path.dirname(path.join(root,p)),{recursive:true});fs.writeFileSync(path.join(root,p),b);return {path:p,sha256:sha(b),bytes:b.length}}
const get=(root,p)=>JSON.parse(fs.readFileSync(path.join(root,p)))
const receipt=(root,p,role='event_runtime_scope')=>{const b=fs.readFileSync(path.join(root,p));return {path:p,role,sha256:sha(b),bytes:b.length}}
function basic(){
 const root=temp();const episodeArg='ep62'
 put(root,'episode-registry.json',{episodes:{ep60:{episode:60,air_date:'2026-10-02',slot_type:'fri',status:'published'},ep62:{episode:62,air_date:'2026-10-09',slot_type:'fri',status:'in_production'}}})
 const row=(id,date)=>({broadcast:true,checkpoint:date,date,event_id:id,linked_call_id:null,source:[{kind:'official',url:'https://example.test/'+id,title:id,as_of:'2026-10-02'}],stance:'原條件原立場不得替換為已採用 '+id})
 const reg={schema_version:'friday-event-forward/v1',episode:'ep60',air_date:'2026-10-02',status:'recording_ready',events:[row('past','2026-10-08'),row('due','2026-10-09'),row('future','2026-10-10'),row('unknown',null)]}
 put(root,'ep60/event-forward-register.json',reg)
 return {root,reg,options:{podcastRoot:root,episodeArg,researchCutoff:'2026-10-09',marketAsOf:'2026-10-08'}}
}
// Reuse only fixture-function declarations, NOT test callbacks, assertions or a
// copied source tree. Production modules above are imported unchanged.
const native=fs.readFileSync(path.join(tools,'build-cowork-brief.test.mjs'),'utf8')
const names=['writeText','writeJson','sha256File','writePostCloseWitness','makePodcastRoot','baseDocs','sourceReceipt','writeEditorialIntakePreclose','writeEditorialIntakePostclose','makeFriFixture']
const declarations=names.map(n=>{const start=native.indexOf(`function ${n}(`);if(start<0)throw Error('missing fixture '+n);const end=native.indexOf('\n}\n',start)+2;return native.slice(start,end)}).join('\n')
const fixtureFactory=new Function('fs','path','os','crypto','assert','checkEditorialIntake','EPISODE_TYPES',`const METHOD_CANONICAL_FILES=[];const VOICE_CALIBRATION_FILES=[];${declarations};return makeFriFixture`)
const assert=(await import('node:assert/strict')).default
const fixture=()=>fixtureFactory(fs,path,os,crypto,assert,checkEditorialIntake,path.join(tools,'episode-types.json'))({after:fn=>cleanups.push(fn)})
function callerFixture(){
 const f=fixture();const r=get(f.root,'episode-registry.json');r.episodes.ep50={episode:50,air_date:'2026-08-28',weekday:'fri',slot_type:'fri',status:'published',previous_published_episode:'ep49',exception:null};put(f.root,'episode-registry.json',r)
 const reg={schema_version:'friday-event-forward/v1',episode:'ep50',air_date:'2026-08-28',status:'recording_ready',events:[{broadcast:true,checkpoint:'2026-09-04',date:'2026-09-04',event_id:'caller-due',linked_call_id:null,source:[{kind:'official',url:'https://example.test/caller',title:'原件',as_of:'2026-08-28'}],stance:'原本的可反駁條件與立場完整保留'}]}
 const ref=put(f.root,'ep50/event-forward-register.json',reg)
 put(f.root,'ep52/event-review-verdicts.json',{schema_version:'friday-event-review/v3',episode:'ep52',air_date:'2026-09-04',status:'recording_ready',source_register:{path:ref.path,sha256:ref.sha256},events:[]})
 return {...f,scopeOptions:{podcastRoot:f.root,episodeArg:'ep52',researchCutoff:'2026-09-05',marketAsOf:'2026-09-04'},briefOptions:{podcastDir:f.root,episodeArg:'ep52',phase:'research'}}
}
async function probe(name,expect,fn){if(process.argv.includes('--fixture-retry')&&!/^(layered-builder|late-unbound|semantic-population|bound-scope-drift)/u.test(name))return;if(process.argv.includes('--remaining')&&!name.startsWith('remaining-'))return;try{const value=await fn();console.log(JSON.stringify({name,expect,accepted:true,value}))}catch(e){console.log(JSON.stringify({name,expect,accepted:false,error:e.message,stack:e.stack}))}}
console.log(JSON.stringify({node:process.version,argv:process.argv,cwd:process.cwd(),fixtureFunctions:names,fixtureSourceSha:sha(native)}))
try {
 await probe('real-materials-canonical-intake','success/durable then research build/write/check/context',async()=>{
  const f=callerFixture();const before=fs.readFileSync(path.join(f.root,'ep52/editorial-intake.preclose.json'));let calls=0
  try {const produced=await materials({podcastRoot:f.root,episodeArg:'ep52',fetchedAt:'2026-09-05T16:10:00Z',collect:async()=>{calls++;return {manifest:{market_as_of_date:'2026-09-04'}}}});const b=build(f.briefOptions);writeBrief({podcastDir:f.root,brief:b});return {produced,check:check(f.briefOptions),context:context(f.root,'ep52','research').event_runtime_scope}}
  catch(e){e.message+=` [financial_calls=${calls}; durable_exists=${fs.existsSync(path.join(f.root,'ep52/cowork/event-runtime-scope.json'))}; intake_unchanged=${before.equals(fs.readFileSync(path.join(f.root,'ep52/editorial-intake.preclose.json')))}]`;throw e}
 })
 await probe('real-materials-lowercase-intake-no-byte-receipts','no new bytes field requirement',async()=>{
  const f=callerFixture();for(const p of ['ep52/editorial-intake.preclose.json','ep52/editorial-intake.postclose-delta.json']){const v=get(f.root,p);v.episode='ep52';put(f.root,p,v)}
  return await materials({podcastRoot:f.root,episodeArg:'ep52',fetchedAt:'2026-09-05T16:10:00Z',collect:async()=>({manifest:{market_as_of_date:'2026-09-04'}})})
 })
 await probe('layered-builder-write-check-context','success (helper-produced scope, NOT materials)',()=>{
  const f=callerFixture();const produced=write(f.scopeOptions);const b=build(f.briefOptions);writeBrief({podcastDir:f.root,brief:b});const checked=check(f.briefOptions);const c=context(f.root,'ep52','research');return {produced,bound:b.required_inputs.filter(x=>x.role==='event_runtime_scope'),checked,projection:c.event_runtime_scope}
 })
 await probe('late-unbound-scope-check-and-writing','legacy remains null',()=>{
  const f=callerFixture();let b=build(f.briefOptions);writeBrief({podcastDir:f.root,brief:b});write(f.scopeOptions);const checked=check(f.briefOptions);put(f.root,'ep52/cowork/staged/research-pack.md','staged research');put(f.root,'ep52/audience-brief.json',{});const writing=build({...f.briefOptions,phase:'writing'});return {checked,writing_bound:writing.required_inputs.filter(x=>x.role==='event_runtime_scope'),context:context(f.root,'ep52','research').event_runtime_scope}
 })
 await probe('bound-late-review-not-reselected','scope unchanged/no resolved rows',()=>{
  const f=basic();const rec=write(f.options);const regref=receipt(f.root,'ep60/event-forward-register.json','event_register');put(f.root,'ep62/event-review-verdicts.json',{schema_version:'friday-event-review/v3',episode:'ep62',air_date:'2026-10-09',source_register:regref,events:[{source_event_id:'past',outcome:'兌現',stance:'維持'}]});return read({podcastRoot:f.root,episodeArg:'ep62',receipt:rec}).projection.events.map(x=>[x.event_id,x.temporal_state])
 })
 for(const mutation of ['delete-row','date','stance','identity','clear-all-receipts']) await probe('target-rehash-'+mutation,'reject',()=>{
  const f=basic();const rec=write(f.options);const p=get(f.root,rec.path)
  if(mutation==='delete-row')p.events.pop();if(mutation==='date')p.events[0].date='2027-01-01';if(mutation==='stance')p.events[0].stance='竄改';if(mutation==='identity')p.events[0].source_register.episode='ep59';if(mutation==='clear-all-receipts')p.source_receipts=[]
  put(f.root,rec.path,p);return read({podcastRoot:f.root,episodeArg:'ep62',receipt:receipt(f.root,rec.path)}).projection.events.length
 })
 for(const omission of ['register','news','intake']) await probe('semantic-population-omit-'+omission+'-fresh-builder','reject despite fresh builder receipt',()=>{
  const f=callerFixture();let extra={}
  if(omission==='news'){put(f.root,'ep52/news.json',{version:'research-news/v1',episode:'ep52',complete:true,coverage:[{status:'ok'}],source_receipts:[]});extra.newsPath='ep52/news.json'}
  if(omission==='intake'){put(f.root,'ep52/manual-intake.json',{episode:'ep52',source_receipts:[]});extra.intakePaths=['ep52/manual-intake.json']}
  write({...f.scopeOptions,...extra});let original=read({podcastRoot:f.root,episodeArg:'ep52'}).projection
  // Real projector signs the omitted population; no scope reader/builder stub.
  const forged=project({...f.scopeOptions,...(omission==='register'?{knownEventRefs:[]}:{}),...(omission==='news'||omission==='intake'?{}:extra)})
  put(f.root,'ep52/cowork/event-runtime-scope.json',Buffer.from(JSON.stringify(forged,null,2)+'\n'))
  const b=build(f.briefOptions);writeBrief({podcastDir:f.root,brief:b});return {before_events:original.events.length,after_events:context(f.root,'ep52','research').event_runtime_scope.events.length,before_roles:original.source_receipts.map(x=>x.role),after_roles:forged.source_receipts.map(x=>x.role),checked:check(f.briefOptions)}
 })
 await probe('bound-scope-drift-checker','reject',()=>{const f=callerFixture();write(f.scopeOptions);writeBrief({podcastDir:f.root,brief:build(f.briefOptions)});fs.appendFileSync(path.join(f.root,'ep52/cowork/event-runtime-scope.json'),' ');return check(f.briefOptions)})
 for(const change of ['wrong-role','wrong-path','wrong-bytes','cross-episode']) await probe('receipt-'+change,'reject',()=>{const f=basic();const rec=write(f.options);if(change==='wrong-role')rec.role='research_news';if(change==='wrong-path')rec.path='ep62/other.json';if(change==='wrong-bytes')rec.bytes++;return read({podcastRoot:f.root,episodeArg:change==='cross-episode'?'ep60':'ep62',receipt:rec})})
 await probe('missing-parent-register','success with named gap, no new hard gate',()=>{const f=basic();fs.unlinkSync(path.join(f.root,'ep60/event-forward-register.json'));return project(f.options)})
 await probe('empty-register','named empty-event gap',()=>{const f=basic();f.reg.events=[];put(f.root,'ep60/event-forward-register.json',f.reg);return project(f.options)})
 await probe('invalid-review-row','reject illegal matched review',()=>{const f=basic();put(f.root,'ep62/event-review-verdicts.json',{schema_version:'friday-event-review/v3',episode:'ep62',air_date:'2026-10-09',source_register:receipt(f.root,'ep60/event-forward-register.json'),events:[{source_event_id:'past'}]});return project(f.options).events[0]})
 await probe('valid-pending-review','preserve 待公布 unresolved meaning',()=>{const f=basic();put(f.root,'ep62/event-review-verdicts.json',{schema_version:'friday-event-review/v3',episode:'ep62',air_date:'2026-10-09',status:'recording_ready',source_register:receipt(f.root,'ep60/event-forward-register.json'),events:[{source_event_id:'future',outcome:'延後',stance:'待公布'}]});return project(f.options).events.find(x=>x.event_id==='future')})
 await probe('duplicate-review-ref-empty-register','reject duplicate role',()=>{const f=basic();f.reg.events=[];const ref=put(f.root,'ep60/event-forward-register.json',f.reg);put(f.root,'ep62/event-review-verdicts.json',{schema_version:'friday-event-review/v3',episode:'ep62',air_date:'2026-10-09',source_register:ref,events:[]});return project({...f.options,knownEventRefs:[{path:ref.path,role:'event_register'},...Array(2).fill({path:'ep62/event-review-verdicts.json',role:'event_review'})]}).source_receipts})
 await probe('writer-symlink-ancestor','reject/no outside write',()=>{const f=basic();const outside=temp();fs.mkdirSync(path.join(f.root,'ep62'),{recursive:true});fs.symlinkSync(outside,path.join(f.root,'ep62/cowork'));const r=write(f.options);return {r,outside_written:fs.existsSync(path.join(outside,'event-runtime-scope.json'))}})
 await probe('reader-symlink-root','reject root symlink',()=>{const f=basic();const rec=write(f.options);const wrapper=temp();fs.symlinkSync(f.root,path.join(wrapper,'alias'));return read({podcastRoot:path.join(wrapper,'alias'),episodeArg:'ep62',receipt:rec}).projection.events.length})
 await probe('nested-cross-episode-source','reject unrelated cross-episode raw',()=>{const f=basic();const raw=put(f.root,'ep99/raw/other.json',{arbitrary:true});put(f.root,'ep62/news.json',{version:'research-news/v1',episode:'ep62',complete:true,coverage:[],source_receipts:[raw]});return project({...f.options,newsPath:'ep62/news.json'}).source_receipts})
 await probe('scope-source-role-coverage','complete RSS/PDF/manual semantics retained',()=>{
  const f=basic();const pdf=put(f.root,'data/raw/a.pdf','%PDF-fixture');const raw=put(f.root,'ep62/mops.json',{events:[]})
  put(f.root,'ep62/intake.json',{episode:'ep62',source_receipts:[{id:'mops_conferences_sii',...raw}],required_rechecks:['MANUAL_REQUIRED original page'],gap_labels:[{id:'manual_gap',statement:'manual official page not checked'}]})
  put(f.root,'ep62/docs.json',{version:'research-documents/v1',episode:'ep62',complete:false,selection_context:{coverage:'only declared MOPS decks, not all history'},documents:[{stock_id:'2330',title:'Original PDF',source_url:'https://example.test/pdf',mops_filename:'233020261009M001.pdf',pdf_path:pdf.path,extraction_status:'NOT_RUN_COWORK_READS_ORIGINAL',publication_time_verified:false,warning:'must read original'}],source_receipts:[pdf],gaps:['no actual statement']})
  put(f.root,'ep62/news.json',{version:'research-news/v1',episode:'ep62',complete:true,supplemental_request_receipt:null,coverage:[{status:'ok',raw_item_count:1,kept_count:0,all_quarantined:true}],source_receipts:[],gaps:[]})
  return project({...f.options,intakePaths:['ep62/intake.json'],documentsPath:'ep62/docs.json',newsPath:'ep62/news.json'}).source_scope
 })
 await probe('materials-taipei-boundary-and-idempotence','success actual Taiwan day independent target/market',async()=>{const root=temp();put(root,'episode-registry.json',{episodes:{ep52:{episode:52,air_date:'2026-10-09',slot_type:'fri'}}});put(root,'ep52/editorial-intake.late-start.json',{episode:'ep52',candidate_union:[{stock_id:'2330'}],tracking_universe:[]});const opts={podcastRoot:root,episodeArg:'ep52',fetchedAt:'2026-10-10T16:01:00Z',collect:async()=>({manifest:{market_as_of_date:'2026-10-08'}})};const a=await materials(opts);const st=fs.statSync(path.join(root,a.eventRuntimeScopeReceipt.path));const b=await materials(opts);const st2=fs.statSync(path.join(root,a.eventRuntimeScopeReceipt.path));return {scope:get(root,a.eventRuntimeScopeReceipt.path),same_inode:st.ino===st2.ino,same_mtime:st.mtimeMs===st2.mtimeMs,written:b.eventRuntimeScopeReceipt.written}})
 for(const marker of ['cowork/source-freeze.json','recording-binding.json','cowork/recording-completed.json'])await probe('materials-protection-'+marker,'reject before financial port',async()=>{const root=temp();put(root,'ep52/'+marker,{schema_version:'podcast-source-freeze/v1',episode:'ep52'});let calls=0;try{return await materials({podcastRoot:root,episodeArg:'ep52',collect:async()=>{calls++;return {}}})}catch(e){e.message+=` calls=${calls}`;throw e}})
 await probe('remaining-bound-writing-check-context','same research receipt and checker passes',()=>{const f=callerFixture();write(f.scopeOptions);const b=build(f.briefOptions);writeBrief({podcastDir:f.root,brief:b});put(f.root,'ep52/cowork/staged/research-pack.md','staged research');put(f.root,'ep52/audience-brief.json',{});const w=build({...f.briefOptions,phase:'writing'});writeBrief({podcastDir:f.root,brief:w});return {same:JSON.stringify(w.required_inputs.find(x=>x.role==='event_runtime_scope'))===JSON.stringify(b.required_inputs.find(x=>x.role==='event_runtime_scope')),checked:check({...f.briefOptions,phase:'writing'}),projection:context(f.root,'ep52','writing').event_runtime_scope}})
 await probe('remaining-builder-wrong-receipt-role','reject',()=>{const f=callerFixture();const r=write(f.scopeOptions);return build({...f.briefOptions,eventRuntimeScopeReceipt:{...r,role:'research_news'}})})
 await probe('remaining-reader-rehash-omission-no-builder','reject self-declared population',()=>{const f=basic();const r=write(f.options);const p=project({...f.options,knownEventRefs:[]});put(f.root,r.path,Buffer.from(JSON.stringify(p,null,2)+'\n'));return read({podcastRoot:f.root,episodeArg:'ep62',receipt:receipt(f.root,r.path)}).projection})
} finally {for(const fn of cleanups.reverse())fn()}
