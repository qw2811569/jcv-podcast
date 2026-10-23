import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { spawnSync } from 'node:child_process'
const evidence = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(evidence, '../../../../..')
const podcast = path.join(root, 'podcast'), tools = path.join(podcast, 'tools')
const { resolveQ4WeekAdoption, resolveIndustryInputs, industryWeekSections } = await import(pathToFileURL(path.join(tools,'build-cowork-brief.mjs')))
const { checkResearchMainlineStrategyState } = await import(pathToFileURL(path.join(tools,'check-research-mainline-strategy.mjs')))
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'pi-c05c06-g1-'))
const hash = b => crypto.createHash('sha256').update(b).digest('hex')
const read = p => JSON.parse(fs.readFileSync(path.join(podcast,p)))
const put = (p,v) => { fs.mkdirSync(path.dirname(path.join(scratch,p)),{recursive:true}); fs.writeFileSync(path.join(scratch,p), typeof v === 'string' ? v : JSON.stringify(v,null,2)) }
for (const p of ['data/industry-map-curriculum.json','industry-map-roadmap.md','data/q4-2026-opportunities.json']) put(p,fs.readFileSync(path.join(podcast,p),'utf8'))
fs.cpSync(path.join(podcast,'產業地圖/data'),path.join(scratch,'產業地圖/data'),{recursive:true})
const q4=read('data/q4-2026-opportunities.json'), week=read('data/industry-map-curriculum.json').weeks.find(w=>w.week===8)
const planned=q4.weeks.find(w=>w.week===8)
put('data/industry-map-series-state.json',{episodes:[{episode:'ep67',air_date:week.air_date,chain_id:null,purpose:'cross_chain',chain_ref:null}]})
const registry=read('episode-registry.json');registry.active_episode='ep67';registry.episodes.ep67={episode:67,air_date:week.air_date,weekday:'wed',slot_type:'wed',status:'in_production'}
put('episode-registry.json',registry)
const report={group:'G1',synthetic_identity:'ep67 W08 only; not native',scratch,cases:[],upstream_calls:0,model_calls:0}
const attempt=(name,fn)=>{try { const value=fn();report.cases.push({name,accepted:true,value});return value }catch(e){report.cases.push({name,accepted:false,error:e.message})}}
attempt('provisional research context',()=>resolveQ4WeekAdoption({q4,week}))
planned.status='adopted'; planned.adoption={due:'2026-10-27(Tue)',result_path:'review/synthetic-adopt.json'}
const raw='review/synthetic-opportunity.json';put(raw,{synthetic:true,week:8})
const originalHash=hash(fs.readFileSync(path.join(scratch,raw)))
let result={week:8,sector:'ccl',as_of:'2026-10-27(Tue)',decision:'adopted',ranking:['ccl'],researcher:'Codex',cross_model_review:{reviewer:'Claude',status:'PASS'},valuation_three_rulers:read('review/w04-2026-09-30-recheck.json').valuation_three_rulers,source_refs:[{path:raw,sha256:originalHash}]}
const save=()=>{put('data/q4-2026-opportunities.json',q4);put(planned.adoption.result_path,result)}
save()
const receipt=(role,p)=>{const b=fs.readFileSync(path.join(scratch,p));return {role,path:p,bytes:b.length,sha256:hash(b)}}
const cli=name=>{save();const argv=[process.execPath,path.join(tools,'check-industry-q4-due.mjs'),'--episode','ep67','--today','2026-10-27','--root',scratch];const p=spawnSync(argv[0],argv.slice(1),{encoding:'utf8'});report.cases.push({name,argv,exit:p.status,stdout:p.stdout,stderr:p.stderr})}
attempt('synthetic baseline real industry resolver',()=>{save();const v=resolveIndustryInputs(scratch,'ep67',week.air_date,receipt);return {rulers:v.q4Plan.currentRulers,refs:v.q4AdoptionSourceReceipts}})
cli('baseline due CLI')
put(raw,{synthetic:true,week:8,tampered:true})
cli('raw SHA drift due CLI')
attempt('raw SHA drift real industry resolver',()=>resolveIndustryInputs(scratch,'ep67',week.air_date,receipt))
result.source_refs=[];save()
attempt('empty source_refs real industry resolver',()=>{const v=resolveIndustryInputs(scratch,'ep67',week.air_date,receipt);return {bound_sources:v.q4AdoptionSourceReceipts,has_current_rulers:!!v.q4Plan.currentRulers}})
planned.adoption.due='2026-09-29(Tue)'; result.as_of='2026-09-30(Wed)';save()
attempt('W08 relabelled September result real industry resolver',()=>{const v=resolveIndustryInputs(scratch,'ep67',week.air_date,receipt);return {q4_as_of:v.q4Plan.as_of,result_as_of:result.as_of,has_current_rulers:!!v.q4Plan.currentRulers,sections:industryWeekSections(v,67)}})
cli('September result due CLI')
planned.adoption.due='2026-10-27(Tue)';result.as_of='2026-10-27(Fri)';save()
attempt('wrong weekday real resolver',()=>resolveQ4WeekAdoption({q4,week,result}))
result.as_of='2026-10-27(Tue)'; result.week=7
attempt('wrong week rejected',()=>resolveQ4WeekAdoption({q4,week,result}))
result.week=8;result.cross_model_review.reviewer='Codex'
attempt('same author rejected',()=>resolveQ4WeekAdoption({q4,week,result}))
// Retained originals only: recursively restore exact authority refs, never fabricate metadata.
const packet=path.join(podcast,'review/ep66-recording-2026-10-23/packet/sources/formal-native')
const native=path.join(scratch,'native');fs.mkdirSync(native)
const copied=new Set(), missing=[]
function copyRef(p,expected=null){
  if(copied.has(p))return
  let bytes
  for(const base of [packet,podcast]){try{const b=fs.readFileSync(path.join(base,p));if(!expected||hash(b)===expected){bytes=b;break}}catch{}}
  if(!bytes){missing.push({path:p,expected_sha256:expected});return}
  if(bytes.length>20*1024*1024){missing.push({path:p,reason:'bounded ref >20MiB',bytes:bytes.length});return}
  copied.add(p);fs.mkdirSync(path.dirname(path.join(native,p)),{recursive:true});fs.writeFileSync(path.join(native,p),bytes)
  try{walk(JSON.parse(bytes))}catch{}
}
function walk(v){if(!v||typeof v!=='object')return;if(typeof v.path==='string'&&/^[a-f0-9]{64}$/.test(v.sha256??''))copyRef(v.path,v.sha256);for(const x of Object.values(v))walk(x)}
copyRef('data/strategy-evaluation/research-mainline-shadow-index.json')
copyRef('ep64/research-mainline-shadow-issuance.json','274f3f134008f32db5940ef84dba8e55cb44656b199645af3d64f7bf11a48f24')
const issuance=JSON.parse(fs.readFileSync(path.join(native,'ep64/research-mainline-shadow-issuance.json')))
report.ep64={issuance_sha256:hash(fs.readFileSync(path.join(native,'ep64/research-mainline-shadow-issuance.json'))),kind:issuance.calls.map(x=>x.kind),source_refs:issuance.source_refs.map(r=>({...r,present:copied.has(r.path)})),copied:[...copied],missing}
attempt('real EP64 strategy authority (no stub)',()=>checkResearchMainlineStrategyState(native,'ep64'))
report.ep64.brief_checker_context='NOT_REACHED: do not fabricate authority or downgrade true v3 issuance; exact strategy result above is prerequisite'
fs.writeFileSync(path.join(evidence,'G1.result.json'),JSON.stringify(report,null,2)+'\n')
console.log(JSON.stringify(report,null,2))
