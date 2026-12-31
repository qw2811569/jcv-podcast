#!/usr/bin/env node
// R065: frozen old-rule seats and outcomes, independent of public card contents.
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { isDeepStrictEqual } from 'node:util'
import { auditPublicSeatPolicy, policyPathForEpisode } from './lib/biaotai-seat-policy.mjs'
import { dateLabel, validateScanTradingSessions } from './selection-validation.mjs'
import { validateObservationWindow, scoreQ3 } from './q3-confirmation-shadow.mjs'
import { collectRevealScan, validateRevealScanContract } from './collect-reveal-scan.mjs'
import { parseCmp, cmpHolds } from './lib/threshold-grammar.mjs'
import { verifySelectionPreflightReceipt, strategyPolicyPinsFromFreeze } from './preflight-new-call.mjs'
import { rule } from './lib/shared-rules.mjs'
const A3_SELECTION_POLICY_VERSION = rule('versions.selection_policy_a3')
export const INDEX_PATH = 'data/strategy-evaluation/biaotai-legacy-comparison-index.jsonl'
export const LEDGER_PATH = 'data/strategy-evaluation/biaotai-legacy-comparison-ledger.jsonl'
const ROOT = path.resolve(import.meta.dirname,'..'), ID = 'r065-legacy-q234-v1'
const PROFILE = {q2:'quadrants-v2.q2-no-chase@2',q3:'quadrants-v2.q3-flow-out@1',q4:'quadrants-v2.q4-divergence-avoid@3'}
const Q = Object.keys(PROFILE), finite=x=>typeof x==='number'&&Number.isFinite(x)
const sha=raw=>crypto.createHash('sha256').update(raw).digest('hex'), bytes=o=>JSON.stringify(o,null,2)+'\n'
const fail=m=>{throw Error(`R065 comparison: ${m}`)}, equal=(a,b,m)=>{if(!isDeepStrictEqual(a,b))fail(m)}
const epNumber=ep=>{if(!/^ep[1-9]\d*$/.test(ep))fail('invalid episode');return Number(ep.slice(2))}
const stamp=now=>{const d=new Date(now??new Date());if(!finite(d.getTime()))fail('invalid clock');return d}
const rel=(ep,kind)=>`${ep}/biaotai-legacy-comparison-${kind}.json`
function local(root,relative,output=false){
 if(typeof relative!=='string'||path.isAbsolute(relative)||relative.includes('\\')||relative.split('/').some(x=>!x||x==='.'||x==='..'))fail('unsafe path')
 let cursor=fs.realpathSync(root)
 for(const part of relative.split('/')){cursor=path.join(cursor,part);try{if(fs.lstatSync(cursor).isSymbolicLink())fail('symlink')}catch(e){if(e.code!=='ENOENT')throw e;if(!output)fail(`missing ${relative}`)}}
 return cursor
}
const exists=(root,r)=>{try{fs.lstatSync(path.join(root,r));local(root,r);return true}catch(e){if(e.code==='ENOENT')return false;throw e}}
const read=(root,r)=>JSON.parse(fs.readFileSync(local(root,r)))
const ref=(root,r)=>({path:r,sha256:sha(fs.readFileSync(local(root,r)))})
function writeOnce(root,r,obj){
 const file=local(root,r,true);fs.mkdirSync(path.dirname(file),{recursive:true})
 const temporary=`${file}.tmp-${process.pid}-${crypto.randomBytes(6).toString('hex')}`
 const fd=fs.openSync(temporary,'wx',0o600)
 try{fs.writeFileSync(fd,bytes(obj));fs.fsyncSync(fd);try{fs.linkSync(temporary,file)}catch(e){if(e.code!=='EEXIST')throw e;equal(read(root,r),obj,`immutable conflict ${r}`)}}finally{fs.closeSync(fd);fs.unlinkSync(temporary)}
}
function logRows(root,r){
 if(!exists(root,r))return []
 const text=fs.readFileSync(local(root,r),'utf8');if(text&&!text.endsWith('\n'))fail('truncated log')
 const map=new Map()
 for(const line of text.split('\n').filter(Boolean)){const row=JSON.parse(line);if(row.experiment_id!==ID||epNumber(row.episode)<64)fail('log identity');if(map.has(row.episode))equal(row,map.get(row.episode),'duplicate conflict');map.set(row.episode,row)}
 return [...map.values()]
}
function appendRef(root,r,ep,source){
 const row={experiment_id:ID,episode:ep,ref:source},old=logRows(root,r).find(x=>x.episode===ep)
 if(old){equal(old,row,'index drift');return}
 const file=local(root,r,true);fs.mkdirSync(path.dirname(file),{recursive:true});const fd=fs.openSync(file,'a',0o600)
 try{fs.writeSync(fd,JSON.stringify(row)+'\n');fs.fsyncSync(fd)}finally{fs.closeSync(fd)}
}
function verifyPreflight(root,ep){
 const raw=fs.readFileSync(local(root,`${ep}/selection-first-pass.json`),'utf8'),scan=JSON.parse(raw)
 let pins=null
 if(scan.selection_policy?.policy_version===A3_SELECTION_POLICY_VERSION){
  pins=strategyPolicyPinsFromFreeze(read(root,'data/strategy-evaluation/q1-live-strategy-freeze.json'),'data/strategy-evaluation/q1-live-strategy-freeze.json')
  for(const key of ['live_policy','shadow_policy']){equal(ref(root,pins[key].path).sha256,pins[key].sha256,'strategy policy SHA drift');equal(read(root,pins[key].path).policy_version,pins[key].version,'strategy version drift')}
 }
 verifySelectionPreflightReceipt({scan,scanRaw:raw,receipt:read(root,`${ep}/selection-preflight.json`),strategyPolicyPins:pins})
}
function publicProjection(calls,contracts){
 return {calls:(calls.calls??[]).filter(c=>c.scored===true&&[2,3,4].includes(c.quadrant)),window:calls.window,contracts:contracts.contracts,profile_snapshots:contracts.profile_snapshots,large_hit_rule:contracts.large_hit_rule??null}
}
function projection(root,ep,sourceVerifier){
 const n=epNumber(ep);if(n<64)fail('before effective episode')
 const scan=read(root,`${ep}/biaotai-scan.json`),slot=read(root,'episode-registry.json').episodes[ep]
 const audit=auditPublicSeatPolicy(scan,{podcastDir:root});if(audit.errors.length)fail(audit.errors.join(';'))
 if(slot?.slot_type!=='fri'||scan.metadata.episode!==n||dateLabel(slot.air_date)!==dateLabel(scan.metadata.week_end)||scan.selection_preflight.gate!=='PASS')fail('episode/slot/preflight drift')
 const baseline=validateScanTradingSessions(scan,n).at(-1)
 const final=read(root,`${ep}/selection-finalization.json`),receipt=read(root,`${ep}/selection-preflight.json`)
 if(final.episode!==ep||final.scan_sha256!==ref(root,`${ep}/biaotai-scan.json`).sha256||final.receipt_sha256!==ref(root,`${ep}/selection-preflight.json`).sha256||final.first_pass_sha256!==ref(root,`${ep}/selection-first-pass.json`).sha256)fail('finalization SHA drift')
 sourceVerifier(root,ep)
 equal(scan.legacy_seat_comparison,receipt.legacy_seat_comparison,'legacy comparison receipt drift')
 const calls=read(root,`${ep}/published-calls.json`),contracts=read(root,`${ep}/forecast-contracts.json`),live=publicProjection(calls,contracts)
 equal(calls.window,contracts.window,'window drift')
 const window={start:dateLabel(calls.window.start),end:dateLabel(calls.window.end)}
 const calendar=`${ep}/research-mainline-trading-calendar-${slot.air_date}.json`
 validateObservationWindow(slot.air_date,window,fs.readFileSync(local(root,calendar)))
 const evidence=new Map(scan.evidence.map(r=>[String(r.stock_id),r])),arms={live:{},legacy:{}},large=String(live.large_hit_rule??'').match(/>=\s*(\d+(?:\.\d+)?)\s*pp/)
 for(const q of Q){
  const profile=contracts.profile_snapshots?.[PROFILE[q]];if(!profile)fail('missing formal profile')
  const published=live.calls.filter(c=>c.quadrant===Number(q.slice(1)))
  const selected=scan[{q2:'expressed_ranking',q3:'flow_out_ranking',q4:'divergence_ranking'}[q]]
  equal(published.map(c=>String(c.code)),selected.map(c=>String(c.stock_id)),'live roster drift')
  const old=scan.legacy_seat_comparison[q]
  if(old?.gate!=='PASS'||!Array.isArray(old.selected_stock_ids)||old.selected_stock_ids.length>2||published.length>2)fail('requires resolved live/legacy seats within capacity')
  for(const c of published){const matching=contracts.contracts.filter(x=>x.call_id===c.call_id);if(matching.length!==1||matching[0].contract_profile!==PROFILE[q]||Object.keys(matching[0].overrides??{}).length)fail('unsupported profile/override')}
  const view=code=>{const e=evidence.get(code);if(!e)fail('missing candidate evidence');return {code,name:e.name,market:e.market,quadrant:Number(q.slice(1)),profile:PROFILE[q]}}
  arms.live[q]=published.map(c=>view(String(c.code)));arms.legacy[q]=old.selected_stock_ids.map(view)
 }
 const outcomeCalls=[...new Map(Object.values(arms).flatMap(arm=>Object.values(arm).flat()).map(c=>[c.code,{code:c.code,name:c.name,market:c.market,scored:true}])).values()]
 const outcomeLock={episode:ep.toUpperCase(),scoring_population:{codes:outcomeCalls.map(c=>c.code),source_published_snapshot:{path:rel(ep,'population'),sha256:sha(bytes({calls:outcomeCalls}))}},evaluation_window:{start:window.start.slice(0,10),end:window.end.slice(0,10)},price_window:{start_rule:'previous_trading_session(evaluation_window.start)',start_expected:baseline,end:window.end.slice(0,10)}}
 const sourceRefs=[policyPathForEpisode(n),scan.policy.public_seat_selection.q2_policy.path,`${ep}/biaotai-scan.json`,`${ep}/selection-finalization.json`,`${ep}/selection-first-pass.json`,`${ep}/selection-preflight.json`,calendar].map(r=>ref(root,r))
 return {experiment_id:ID,episode:ep,owner_ruling:'R065',selection_date:dateLabel(slot.air_date),price_baseline:dateLabel(baseline),window,source_refs:sourceRefs,live_projection:live,arms,profiles:live.profile_snapshots,large_hit_pp:large?Number(large[1]):10,outcome_calls:outcomeCalls,outcome_lock:outcomeLock}
}
function verifyIssue(root,ep,sourceVerifier){
 const record=read(root,rel(ep,'issuance'))
 if(record.schema_version!=='biaotai-legacy-comparison-issuance/v1'||record.status!=='FROZEN'||stamp(record.issued_at)>=new Date(`${record.window.start.slice(0,10)}T09:00:00+08:00`))fail('issuance identity/timing')
 for(const source of record.source_refs)equal(ref(root,source.path),source,'source SHA drift')
 const {schema_version,status,issued_at,...p}=record;equal(p,projection(root,ep,sourceVerifier),'issuance projection drift')
 return record
}
export function issueLegacyComparison({podcastDir=ROOT,episodeArg,now=null,sourceVerifier=verifyPreflight}){
 const clock=()=>stamp(now);epNumber(episodeArg)
 if(exists(podcastDir,rel(episodeArg,'issuance'))){const issuance=verifyIssue(podcastDir,episodeArg,sourceVerifier);appendRef(podcastDir,INDEX_PATH,episodeArg,ref(podcastDir,rel(episodeArg,'issuance')));return {status:'VERIFIED',issuance}}
 const p=projection(podcastDir,episodeArg,sourceVerifier),deadline=new Date(`${p.window.start.slice(0,10)}T09:00:00+08:00`)
 if(clock()>=deadline)fail('MISSED_ISSUANCE')
 equal(p,projection(podcastDir,episodeArg,sourceVerifier),'source changed before issue')
 const issuedAt=clock();if(issuedAt>=deadline)fail('MISSED_ISSUANCE')
 const issuance={schema_version:'biaotai-legacy-comparison-issuance/v1',status:'FROZEN',issued_at:issuedAt.toISOString(),...p}
 writeOnce(podcastDir,rel(episodeArg,'population'),{calls:p.outcome_calls});writeOnce(podcastDir,rel(episodeArg,'issuance'),issuance)
 appendRef(podcastDir,INDEX_PATH,episodeArg,ref(podcastDir,rel(episodeArg,'issuance')))
 return {status:'ISSUED',issuance}
}
export function scoreLegacySeat(row,profile,largeHitPP){
 if(row?.return_status!=='ok'||row.return_basis!=='total_return_adjusted'||!finite(row.adj_pct)||!finite(row.excess_pp_vs_taiex_total_return))fail('invalid total-return outcome')
 if(profile.direction==='underperform'){
  equal(profile.threshold,{metric:'excess_return_vs_taiex_total_return_pp',hit:'excess < -2',partial:'-2 <= excess <= +2',miss:'excess > +2'},'Q3 formal threshold drift')
  return scoreQ3(row,profile,largeHitPP)
 }
 let verdict
 if(profile.direction==='two_stage_no_chase'){
  const t=profile.stage_b_threshold,hit=parseCmp(t?.hit),miss=parseCmp(t?.miss)
  equal(t,{metric:'excess_return_vs_taiex_total_return_pp',hit:'excess <= 0',miss:'excess > 0',partial:'無平手帶'},'Q2 formal threshold drift')
  if(t?.metric!=='excess_return_vs_taiex_total_return_pp'||!hit||!miss)fail('invalid Q2 profile')
  const excess=row.excess_pp_vs_taiex_total_return
  verdict=cmpHolds(hit,excess)?'中':cmpHolds(miss,excess)?'失準':null
  if(verdict==='中'&&profile.large_hit_policy!=='none'&&Math.abs(excess)>=largeHitPP)verdict='大中'
 }else if(profile.direction==='risk_reward_no_position_return_band'){
  equal(profile.threshold,{metric:'individual_total_return_adjusted_pct',hit_lt:5,tie_gte:5,tie_lte:10,miss_gt:10},'Q4 formal band drift')
  if(profile.large_hit_policy!=='none')fail('Q4 large hit policy drift')
  verdict=row.adj_pct<5?'中':row.adj_pct<=10?'平手':'失準'
 }else fail('unsupported profile')
 if(!verdict)fail('threshold gap')
 return {verdict,utility:verdict==='失準'?-1:verdict==='平手'?0:1,excess_pp:row.excess_pp_vs_taiex_total_return,individual_total_return_adjusted_pct:row.adj_pct}
}
const rawVerifier=(root,issuance,outcome)=>validateRevealScanContract(outcome,issuance.outcome_lock,{podcastDir:root})
function grade(root,issuance,outcome,verify){
 validateRevealScanContract(outcome,issuance.outcome_lock);verify(root,issuance,outcome)
 const rows=new Map(outcome.rows.map(r=>[r.id,r]));if(rows.size!==outcome.rows.length)fail('duplicate outcome')
 return Object.fromEntries(['live','legacy'].map(arm=>[arm,Object.fromEntries(Q.map(q=>[q,issuance.arms[arm][q].map(c=>{
  const r=rows.get(c.code);if(r?.name!==c.name||r.market!==c.market)fail('outcome identity drift')
  return {code:c.code,name:c.name,...scoreLegacySeat(r,issuance.profiles[c.profile],issuance.large_hit_pp)}
 })]))]))
}
async function collector(root,issuance){
 const parent=local(root,'.cache/r065-comparison',true);fs.mkdirSync(parent,{recursive:true});const temporary=fs.mkdtempSync(path.join(parent,'outcome-'))
 try{writeOnce(temporary,rel(issuance.episode,'population'),{calls:issuance.outcome_calls});writeOnce(temporary,`${issuance.episode}/definition-lock.json`,issuance.outcome_lock);return await collectRevealScan({episodeArg:issuance.episode,podcastDir:temporary})}finally{fs.rmSync(temporary,{recursive:true,force:true})}
}
function rawManifest(root,ep,outcome){
 const hashes=new Set(),visit=o=>{if(!o||typeof o!=='object')return;for(const [k,v] of Object.entries(o)){if(['raw_sha256','twse_source_sha256','tpex_source_sha256'].includes(k)){for(const hash of Array.isArray(v)?v:[v]){if(!/^[0-9a-f]{64}$/.test(hash))fail('invalid raw hash');hashes.add(hash)}}else visit(v)}};visit(outcome)
 return {outcome_ref:ref(root,rel(ep,'outcome')),files:[...hashes].sort().map(h=>({path:`data/raw/${h}.json`,sha256:h})),preservation:'PROTECT_FROM_CLEANUP; raw required for every verification'}
}
export async function settleLegacyComparison({podcastDir=ROOT,episodeArg,now=null,collector:collect=collector,rawVerifier:verify=rawVerifier,sourceVerifier=verifyPreflight}){
 const clock=()=>stamp(now),issuance=verifyIssue(podcastDir,episodeArg,sourceVerifier)
 const indexed=logRows(podcastDir,INDEX_PATH).find(x=>x.episode===episodeArg);if(!indexed)fail('unregistered issuance')
 equal(indexed.ref,ref(podcastDir,rel(episodeArg,'issuance')),'index SHA drift')
 const due=new Date(`${issuance.window.end.slice(0,10)}T13:30:00+08:00`)
 if(clock()<due)return {status:'NOT_DUE',episode:episodeArg,due_after:due.toISOString()}
 if(exists(podcastDir,rel(episodeArg,'settlement'))){
  const s=read(podcastDir,rel(episodeArg,'settlement')),o=read(podcastDir,rel(episodeArg,'outcome'))
  equal(s.issuance_ref,ref(podcastDir,rel(episodeArg,'issuance')),'settlement issuance drift');equal(s.outcome_ref,ref(podcastDir,rel(episodeArg,'outcome')),'settlement outcome drift')
  equal(s.raw_manifest_ref,ref(podcastDir,rel(episodeArg,'raw-manifest')),'manifest SHA drift');equal(read(podcastDir,rel(episodeArg,'raw-manifest')),rawManifest(podcastDir,episodeArg,o),'manifest projection drift')
  if(s.status!=='SETTLED'||s.episode!==episodeArg||s.experiment_id!==ID||stamp(s.settled_at)<due)fail('settlement identity/timing')
  equal(s.arms,grade(podcastDir,issuance,o,verify),'settlement score drift');appendRef(podcastDir,LEDGER_PATH,episodeArg,ref(podcastDir,rel(episodeArg,'settlement')));return {status:'VERIFIED',settlement:s}
 }
 const outcome=exists(podcastDir,rel(episodeArg,'outcome'))?read(podcastDir,rel(episodeArg,'outcome')):await collect(podcastDir,issuance),arms=grade(podcastDir,issuance,outcome,verify)
 equal(verifyIssue(podcastDir,episodeArg,sourceVerifier),issuance,'issuance changed during collection')
 writeOnce(podcastDir,rel(episodeArg,'outcome'),outcome);writeOnce(podcastDir,rel(episodeArg,'raw-manifest'),rawManifest(podcastDir,episodeArg,outcome))
 const settlement={schema_version:'biaotai-legacy-comparison-settlement/v1',experiment_id:ID,episode:episodeArg,status:'SETTLED',settled_at:clock().toISOString(),issuance_ref:ref(podcastDir,rel(episodeArg,'issuance')),outcome_ref:ref(podcastDir,rel(episodeArg,'outcome')),raw_manifest_ref:ref(podcastDir,rel(episodeArg,'raw-manifest')),arms}
 writeOnce(podcastDir,rel(episodeArg,'settlement'),settlement);appendRef(podcastDir,LEDGER_PATH,episodeArg,ref(podcastDir,rel(episodeArg,'settlement')));return {status:'SETTLED',settlement}
}
// Background failures preserve their reason without blocking formal gates or
// inventing a pair of seats. Strict issue/settle exports still reject bad proof.
function terminalDisposition(options,phase,error=null){
 const root=options.podcastDir??ROOT,ep=options.episodeArg;epNumber(ep)
 const file=rel(ep,`${phase}-disposition`),index=`data/strategy-evaluation/biaotai-legacy-comparison-${phase}-dispositions.jsonl`
 if(exists(root,file)){
  const record=read(root,file)
  if(record.schema_version!=='biaotai-legacy-comparison-disposition/v1'||record.experiment_id!==ID||record.episode!==ep||record.phase!==phase||!['INADMISSIBLE','MISSED_ISSUANCE'].includes(record.status)||typeof record.reason!=='string')fail('invalid terminal disposition')
  appendRef(root,index,ep,ref(root,file));return {status:record.status,disposition:record}
 }
 if(!error)return null
 const reason=String(error.message??error),status=phase==='issuance'&&reason.includes('MISSED_ISSUANCE')?'MISSED_ISSUANCE':'INADMISSIBLE'
 const record={schema_version:'biaotai-legacy-comparison-disposition/v1',experiment_id:ID,episode:ep,phase,status,recorded_at:stamp(options.now).toISOString(),reason}
 writeOnce(root,file,record);appendRef(root,index,ep,ref(root,file));return {status,disposition:record}
}
export function issueLegacyComparisonBackground(options){
 const terminal=terminalDisposition(options,'issuance');if(terminal)return terminal
 try{return issueLegacyComparison(options)}catch(error){return terminalDisposition(options,'issuance',error)}
}
export async function settleLegacyComparisonBackground(options){
 const terminal=terminalDisposition(options,'settlement')??terminalDisposition(options,'issuance');if(terminal)return terminal
 try{return await settleLegacyComparison(options)}catch(error){return terminalDisposition(options,'settlement',error)}
}
export async function main(argv=process.argv.slice(2)){
 const [command,...rawArgs]=argv
 const rootIndex=rawArgs.indexOf('--podcast-dir')
 if(rootIndex!==-1&&(rootIndex!==rawArgs.length-2||!path.isAbsolute(rawArgs[rootIndex+1])))fail('invalid --podcast-dir')
 const podcastDir=rootIndex===-1?ROOT:fs.realpathSync(rawArgs[rootIndex+1]),args=rootIndex===-1?rawArgs:rawArgs.slice(0,rootIndex)
 if(command==='settle-due'&&args.length===0){const results=[];for(const row of logRows(podcastDir,INDEX_PATH))results.push(await settleLegacyComparisonBackground({podcastDir,episodeArg:row.episode}));return {results}}
 if(!['issue','settle'].includes(command)||args.length!==2||args[0]!=='--episode')fail('usage: issue|settle --episode ep<N>; settle-due')
 return command==='issue'?issueLegacyComparisonBackground({podcastDir,episodeArg:args[1]}):settleLegacyComparisonBackground({podcastDir,episodeArg:args[1]})
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 main().then(result=>console.log(JSON.stringify(result,null,2)),e=>{console.error(e.message);process.exitCode=2})
}
