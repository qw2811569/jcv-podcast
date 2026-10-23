import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {fileURLToPath,pathToFileURL} from 'node:url'
const E=path.dirname(fileURLToPath(import.meta.url)),ROOT=path.resolve(E,'../../../../..'),P=path.join(ROOT,'podcast'),T=path.join(P,'tools')
const imp=p=>import(pathToFileURL(path.join(T,p)))
const {resolveIndustryInputs,resolveQ4WeekAdoption,industryWeekSections,readJsonInput,buildCoworkBrief,writeCoworkBrief}=await imp('build-cowork-brief.mjs')
const {checkCoworkBrief}=await imp('check-cowork-brief.mjs')
const {authorContext}=await imp('lib/podcast-author-context.mjs')
const {freezeBoundMethods}=await imp('lib/bound-method-snapshots.mjs')
const {selectTranscript}=await imp('lib/transcript-authority.mjs')
const {deferIndustryMap}=await imp('lib/industry-map-binding.mjs')
const {checkEditorialIntake}=await imp('check-editorial-intake.mjs')
const {projectionFixture}=await imp('testlib/wednesday-projection-fixture.mjs')
const {resolveMaterialCandidates}=await imp('prepare-cowork-materials.mjs')
const {seasonWeeks,writeSeason}=await imp('testlib/industry-season-fixture.mjs')
process.env.NODE_OPTIONS=`--import ${path.join(E,'dependencies.mjs')}`
const sha=b=>crypto.createHash('sha256').update(b).digest('hex'), read=p=>JSON.parse(fs.readFileSync(path.join(P,p)))
const report={group:'G1',scope:'same-point R1/R2 recheck only',cases:[],fullflow:[],true_network:0,true_models:0}
const ajvManifest='/home/chenkuichen/app/jcv-podcast/node_modules/ajv/package.json'
const ajvBefore=fs.readFileSync(ajvManifest)
report.dependency={path:ajvManifest,version:JSON.parse(ajvBefore).version,before_sha256:sha(ajvBefore),boundary:'only authorized installed P3 node_modules and package transitives; no install or external checkout code'}
const root=fs.mkdtempSync(path.join(os.tmpdir(),'c05c06-r1-g1-'))
function put(r,p,v){fs.mkdirSync(path.dirname(path.join(r,p)),{recursive:true});fs.writeFileSync(path.join(r,p),typeof v==='string'?v:JSON.stringify(v,null,2)+'\n')}
for(const p of ['data/industry-map-curriculum.json','industry-map-roadmap.md','data/q4-2026-opportunities.json','episode-registry.json'])put(root,p,fs.readFileSync(path.join(P,p),'utf8'))
fs.cpSync(path.join(P,'產業地圖/data'),path.join(root,'產業地圖/data'),{recursive:true})
const registry=read('episode-registry.json');registry.active_episode='ep67';registry.episodes.ep67={episode:67,air_date:'2026-10-28',weekday:'wed',slot_type:'wed',status:'in_production'};put(root,'episode-registry.json',registry)
put(root,'data/industry-map-series-state.json',{episodes:[{episode:'ep67',air_date:'2026-10-28',chain_id:null,purpose:'cross_chain',chain_ref:null}]})
const pristine=read('data/q4-2026-opportunities.json'),week=read('data/industry-map-curriculum.json').weeks.find(w=>w.week===8)
const rawPath='review/synthetic-w08-raw.json',resultPath='review/synthetic-w08-result.json'
const rulers=Object.fromEntries(['odm','ccl','optical','abf'].map((s,i)=>[s,{pe:17+i,pb:2+i/10,ps:null,ps_status:'SYNTHETIC unavailable'}]))
function seed(r=root){const q=structuredClone(pristine);const planned=q.weeks.find(w=>w.week===8);planned.status='adopted';planned.adoption={due:'2026-10-27(Tue)',result_path:resultPath};const raw={fixture:'synthetic engineering only',week:8,sector:'ccl',as_of:'2026-10-27(Tue)',valuation_three_rulers:rulers};put(r,rawPath,raw);const b=fs.readFileSync(path.join(r,rawPath));const result={week:8,sector:'ccl',as_of:'2026-10-27(Tue)',decision:'adopted',ranking:['ccl'],researcher:'synthetic researcher A',cross_model_review:{reviewer:'synthetic reviewer B',status:'PASS'},valuation_three_rulers:rulers,source_refs:[{path:rawPath,sha256:sha(b),bytes:b.length}]};return {q,raw,result,save(){put(r,'data/q4-2026-opportunities.json',q);put(r,resultPath,result)}}}
function receipt(r,role,p){let absolute;if(p.endsWith('.json'))absolute=readJsonInput(r,p,role).resolved.absolute;else{absolute=path.join(r,p);if(fs.lstatSync(absolute).isSymbolicLink()||!fs.statSync(absolute).isFile()||!fs.realpathSync(absolute).startsWith(fs.realpathSync(r)+path.sep))throw Error('unsafe fixture receipt '+p)}const b=fs.readFileSync(absolute);return {role,path:p,sha256:sha(b),bytes:b.length}}
function pair(name,mutate=()=>{},today='2026-10-27'){
 const f=seed();mutate(f);f.save();const before=sha(fs.readFileSync(path.join(root,resultPath)))
 const argv=[process.execPath,path.join(T,'check-industry-q4-due.mjs'),'--episode','ep67','--today',today,'--root',root]
 const cli=spawnSync(argv[0],argv.slice(1),{encoding:'utf8'});let resolver
 try{const v=resolveIndustryInputs(root,'ep67','2026-10-28',(role,p)=>receipt(root,role,p));resolver={accepted:true,as_of:v.q4Plan.as_of,status:v.q4Plan.status,refs:v.q4AdoptionSourceReceipts,sections:industryWeekSections(v,67)}}catch(e){resolver={accepted:false,error:e.message}}
 report.cases.push({name,argv,exit:cli.status,stdout:cli.stdout,stderr:cli.stderr,resolver,result_unchanged:before===sha(fs.readFileSync(path.join(root,resultPath)))})
}
pair('legal forward baseline')
pair('original raw SHA drift',()=>fs.appendFileSync(path.join(root,rawPath),' '))
pair('original September relabel and empty refs',f=>{f.q.weeks.find(w=>w.week===8).adoption.due='2026-09-29(Tue)';f.result.as_of='2026-09-30(Wed)';f.result.source_refs=[]})
pair('empty refs alone',f=>f.result.source_refs=[])
pair('wrong weekday',f=>f.result.as_of='2026-10-27(Fri)')
pair('wrong week',f=>f.result.week=7)
pair('same reviewer',f=>f.result.cross_model_review.reviewer=f.result.researcher)
pair('old raw with current result',f=>{f.raw.as_of='2026-09-30(Wed)';put(root,rawPath,f.raw);const b=fs.readFileSync(path.join(root,rawPath));Object.assign(f.result.source_refs[0],{sha256:sha(b),bytes:b.length})})
// Future relative to T-1 is intentionally phase-specific: recording-day resolver
// allows target day; the T-1 CLI must not use tomorrow's result.
pair('tomorrow result at T-1',f=>f.result.as_of='2026-10-28(Wed)')
pair('missing raw',()=>fs.unlinkSync(path.join(root,rawPath)))
pair('source bytes drift',f=>f.result.source_refs[0].bytes++)
pair('invalid calendar date',f=>f.result.as_of='2026-02-30(Mon)')
pair('future after target day',f=>f.result.as_of='2026-10-29(Thu)')
report.cases.push({name:'provisional research',value:resolveQ4WeekAdoption({q4:pristine,week})})
const w04=read('data/industry-map-curriculum.json').weeks.find(w=>w.week===4)
try{const value=resolveQ4WeekAdoption({q4:pristine,week:w04,result:read('review/w04-2026-09-30-recheck.json')});report.cases.push({name:'original W04 resolver',accepted:true,currentRulers:value.currentRulers})}catch(e){report.cases.push({name:'original W04 resolver',accepted:false,error:e.message})}

// Extract only fixture construction functions; NO test registration, verifier
// stub, or production implementation is replaced or executed as an assertion.
const testSource=fs.readFileSync(path.join(T,'build-cowork-brief.test.mjs'),'utf8')
const names=['writeText','writeJson','sha256File','writePostCloseWitness','makePodcastRoot','writeTrackingSnapshot','baseDocs','sourceReceipt','writeEditorialIntakePreclose','makeWedFixture','writeIndustryCurriculum','writeEditorialIntakePostclose','makeCodeFirstWedFixture','writeSharedFixture','writeRelayResearchFixture','writeNewsFixture']
const extracted=names.map(n=>{const m=new RegExp(`^function ${n}\\b[\\s\\S]*?^}\\r?$`,'m').exec(testSource);if(!m)throw Error('fixture extraction '+n);return m[0]}).join('\n')
const constants=['METHOD_CANONICAL_FILES','VOICE_CALIBRATION_FILES','RELAY_RESEARCH_PATH','RELAY_RESEARCH_FILES'].map(n=>{
 const line=new RegExp(`^const ${n} = [^\\n]+`,'m').exec(testSource)
 if(!line)throw Error('fixture constant '+n)
 return line[0].endsWith('[')?testSource.slice(line.index,testSource.indexOf('\n]',line.index)+2):line[0]
}).join('\n')
report.fixture_extract={functions:names,sha256:sha(extracted+'\n'+constants),changes:'import.meta.dirname -> actual tools; new W08 synthetic inputs, no core stubs'}
const factory=new Function('fs','os','path','crypto','assert','spawnSync','seasonWeeks','writeSeason','checkEditorialIntake','deferIndustryMap',
 `const TRACKING_SYNC=${JSON.stringify(path.join(T,'sync-tracking-universe.mjs'))};const EPISODE_TYPES=${JSON.stringify(path.join(T,'episode-types.json'))};\n${constants}\n${extracted.replaceAll('import.meta.dirname',JSON.stringify(T))}\nreturn {makeCodeFirstWedFixture,writeEditorialIntakePreclose,writeEditorialIntakePostclose,writePostCloseWitness,writeSharedFixture,writeNewsFixture}`)
try{
 const helpers=factory(fs,os,path,crypto,assert,spawnSync,seasonWeeks,writeSeason,checkEditorialIntake,deferIndustryMap)
 const f=helpers.makeCodeFirstWedFixture({after(){}},67);report.fullflow_root=f.root
 const reg=JSON.parse(fs.readFileSync(path.join(f.root,'episode-registry.json')));reg.episodes={...read('episode-registry.json').episodes,...reg.episodes};reg.episodes.ep67.air_date='2026-10-28';reg.episodes.ep50.air_date='2026-10-23';put(f.root,'episode-registry.json',reg)
 for(const p of ['data/industry-map-curriculum.json','industry-map-roadmap.md'])put(f.root,p,fs.readFileSync(path.join(P,p),'utf8'))
 fs.cpSync(path.join(P,'產業地圖/data'),path.join(f.root,'產業地圖/data'),{recursive:true})
 put(f.root,'data/industry-map-series-state.json',{episodes:[{episode:'ep67',air_date:'2026-10-28',chain_id:null,purpose:'cross_chain',chain_ref:null}]})
 helpers.writeEditorialIntakePreclose(f.root,{episodeArg:'ep67',episode:67,airDate:'2026-10-28',airDateLabel:'2026-10-28(Wed)',slotType:'wed',marketAsOf:'2026-10-27(Tue)',completedSessions:['2026-10-26(Mon)','2026-10-27(Tue)']})
 helpers.writeEditorialIntakePostclose(f.root,'ep67');helpers.writePostCloseWitness(f.root,'2026-10-28');helpers.writeSharedFixture(f.root,'ep67','2026-10-28')
 helpers.writeNewsFixture(f.root,'ep67','2026-10-28','2026-10-23')
 for(const name of fs.readdirSync(path.join(f.root,'ep67')).filter(n=>/^weekly-scorecard-/.test(n)))fs.unlinkSync(path.join(f.root,'ep67',name))
 put(f.root,'ep67/weekly-scorecard-2026-10-27-data.json',{episode:67,fixture:'synthetic'})
 put(f.root,'course-transfer-current.md',fs.readFileSync(path.join(P,'course-transfer-current.md'),'utf8'))
 selectTranscript({podcastDir:f.root,episode:'ep50',path:'ep50/EP50.txt',sha256:sha(fs.readFileSync(path.join(f.root,'ep50/EP50.txt'))),reason:'synthetic prior actual',selectedBy:'fixture'})
 const projection=projectionFixture({after(){}},{episode:67,airDate:'2026-10-28',baseline:'2026-10-22',sessions:['2026-10-26','2026-10-27','2026-10-28']})
 for(const relative of ['tools','data/raw'])fs.cpSync(path.join(projection.root,relative),path.join(f.root,relative),{recursive:true})
 for(const name of ['market-pack.json','sector-board.json'])fs.copyFileSync(path.join(projection.root,'ep67',name),path.join(f.root,'ep67',name))
 // Factory seeded a 9/9 synthetic deferral. This NEW scratch fixture changes
 // its date before any consumption; remove only that scratch input and let
 // the real producer create the 10/28 edition, never hand-forge its receipt.
 fs.unlinkSync(path.join(f.root,'ep67/cowork/industry-map-deferred.json'))
 deferIndustryMap({podcastDir:f.root,episode:'ep67',expectedDate:'2026-10-28',reason:'synthetic review fixture only'})
 const adopted=seed(f.root);adopted.save()
 // Byte-identical pre-existing calendar fixture; no date/holiday edits.
 fs.copyFileSync(path.join(T,'fixtures/research-mainline/twse-holiday-schedule-2026.json'),path.join(f.root,'ep67/research-mainline-trading-calendar-2026-10-28.json'))
 // Existing normal financial branch shape, with explicit synthetic raw and
 // exact candidate union from the REAL materials resolver, never fixed nine.
 const financialPath='ep67/editorial-intake-sources/research/financial-raw.json'
 put(f.root,financialPath,{fixture:'synthetic',amount:123,period_basis:'H1_YTD',unit:'NTD'})
 const financialRaw=fs.readFileSync(path.join(f.root,financialPath))
 // Retained same-P3 ledger exact bytes, read only. Do not invent owner events.
 const ledgerBytes=fs.readFileSync(path.join(P,'holdings-disclosure-ledger.json'))
 fs.writeFileSync(path.join(f.root,'holdings-disclosure-ledger.json'),ledgerBytes)
 report.retained_ledger={path:'podcast/holdings-disclosure-ledger.json',bytes:ledgerBytes.length,sha256:sha(ledgerBytes)}
 const selection=resolveMaterialCandidates({podcastRoot:f.root,episodeArg:'ep67'})
 put(f.root,'ep67/editorial-intake-sources/research/candidate-financials.json',{
  version:'candidate-financials/v1',episode:'ep67',as_of_date:'2026-10-28',retrieved_at:'2026-10-23T07:10:00Z',retro_collected:false,
  candidates:selection.stockIds.map(stock_id=>({stock_id})),source_receipts:[{path:financialPath,sha256:sha(financialRaw),bytes:financialRaw.length}],selection_context:{source_refs:selection.sourceRefs}})
 // Research is not consumed/frozen yet. Provisional can build/check/context
 // first; then a reviewed fixture result may replace this unconsumed edition.
 put(f.root,'data/q4-2026-opportunities.json',pristine)
 const provisionalOptions={podcastDir:f.root,episodeArg:'ep67',phase:'research'}
 const provisionalBrief=buildCoworkBrief(provisionalOptions);writeCoworkBrief({podcastDir:f.root,brief:provisionalBrief})
 const provisionalCheck=checkCoworkBrief(provisionalOptions),provisionalContext=authorContext(f.root,'ep67','research')
 report.provisional_fullflow={check:provisionalCheck,required_input_count:provisionalBrief.required_inputs.length,has_no_adopted_result:!provisionalBrief.required_inputs.some(r=>r.role==='industry_q4_recheck'),provisional_visible:JSON.stringify(provisionalContext).includes('本週暫定研究題目')}
 if(!provisionalCheck.ok)throw Error('provisional true checker rejected '+provisionalCheck.errors.join('; '))
 adopted.save()
 for(const phase of ['research','writing']){
  const options={podcastDir:f.root,episodeArg:'ep67',phase};const brief=buildCoworkBrief(options);writeCoworkBrief({podcastDir:f.root,brief})
  const checked=checkCoworkBrief(options),context=authorContext(f.root,'ep67',phase)
  const bindings=brief.required_inputs.filter(r=>r.role.startsWith('industry_q4'))
  const contextInputs=context.contract.required_inputs
  report.fullflow.push({phase,built:true,check:checked,adoption_receipts:bindings,adoption_visible:JSON.stringify(context).includes('2026-10-27(Tue)'),context_has_source_path:contextInputs.some(r=>r.path===rawPath),context_derived_from:context.derived_from,required_inputs_digest_verified:context.derived_from.required_inputs_sha256===sha(JSON.stringify(brief.required_inputs)),context_adoption_inputs:contextInputs.filter(r=>r.role.startsWith('industry_q4')),all_context_input_paths_preserved:JSON.stringify(contextInputs.map(r=>r.path))===JSON.stringify(brief.required_inputs.map(r=>r.path)),financial_branch_bound:brief.required_inputs.some(r=>r.role==='candidate_financials'),sections:brief.task.required_sections,industry_map:brief.industry_map})
  if(!checked.ok)throw Error('true brief checker rejected '+checked.errors.join('; '))
  if(phase==='research'){
   const digest=sha(fs.readFileSync(path.join(f.root,'ep67/cowork/brief.research.json')))
   freezeBoundMethods({podcastDir:f.root,episode:'ep67',briefSha256:digest})
   put(f.root,'ep67/cowork/source-freeze.json',{schema_version:'podcast-source-freeze/v1',episode:'ep67',brief_research_sha256:digest,...(brief.industry_map?{input_refs:brief.required_inputs.filter(r=>['industry_map_packet','industry_map_freeze_receipt'].includes(r.role))}:{})})
  }
 }
 const frozenRaw=sha(fs.readFileSync(path.join(f.root,rawPath)))
 fs.appendFileSync(path.join(f.root,rawPath),'\n')
 report.fullflow_source_drift={original_sha256:frozenRaw,mutated_sha256:sha(fs.readFileSync(path.join(f.root,rawPath))),phases:[]}
 for(const phase of ['research','writing']){
  const options={podcastDir:f.root,episodeArg:'ep67',phase};let built
  try{buildCoworkBrief(options);built={accepted:true}}catch(e){built={accepted:false,error:e.message}}
  const check=checkCoworkBrief(options)
  report.fullflow_source_drift.phases.push({phase,built,check})
 }
}catch(e){report.fullflow.push({built:false,error:e.message,stack:e.stack});report.fullflow_status='UNPROVEN unless both phases explicitly built/check/context above'}
report.dependency.after_sha256=sha(fs.readFileSync(ajvManifest));report.dependency.unchanged=report.dependency.before_sha256===report.dependency.after_sha256
fs.writeFileSync(path.join(E,'G1.result.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report,null,2))
