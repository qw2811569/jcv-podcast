import { spawnSync } from 'node:child_process'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import test from 'node:test'
import { buildRevealScanContract, sealTradingCalendar } from './collect-reveal-scan.mjs'
import { scoreLegacySeat, issueLegacyComparison, settleLegacyComparison, issueLegacyComparisonBackground, settleLegacyComparisonBackground } from './biaotai-legacy-comparison.mjs'
const ROOT=path.resolve(import.meta.dirname,'..')
import {historicalBytes} from './fixtures/ep62-history/index.mjs'
const profiles=JSON.parse(historicalBytes('ep62/forecast-contracts.json')).profile_snapshots
const sha = p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex')
const read = (root,rel)=>JSON.parse(fs.readFileSync(path.join(root,rel)))
const write = (root,rel,obj)=>{fs.mkdirSync(path.dirname(path.join(root,rel)),{recursive:true});fs.writeFileSync(path.join(root,rel),JSON.stringify(obj,null,2)+'\n')}
function fixture(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'r065-shadow-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}))
 for(const rel of ['episode-registry.json','data/biaotai-policy-q34-r7-2026-10-11.json','data/biaotai-seat-policy-q2-r2-2026-10-11.json']){fs.mkdirSync(path.dirname(path.join(root,rel)),{recursive:true});fs.copyFileSync(path.join(ROOT,rel),path.join(root,rel))}
 const registry=read(root,'episode-registry.json');registry.episodes.ep64={episode:64,air_date:'2026-10-16',slot_type:'fri'};write(root,'episode-registry.json',registry)
 const evidence=[],raw={flow_out:[],divergence:[]},legacy={q2:[],q3:[],q4:[]},provisional={q1:[],q2:[],q3:[],q4:[]}
 for(const q of [2,3,4])for(let i=1;i<=3;i++){
  const stock_id=String(q*1000+i),row={stock_id,name:stock_id,market:'上市',price:{end_close:100+(4-i),ma20:100},metrics:{display_bucket:q===2?'expressed':'other',display_score:4-i,raw_lane_score:4-i,adjusted_return_pct:0,excess_pct_points:0},status:{trigger:q===2}}
  evidence.push(row);legacy['q'+q].push(stock_id)
  if(q>2)raw[q===3?'flow_out':'divergence'].push({stock_id,ranking_score:4-i,public_eligibility:'eligible',original_rank:i})
 }
 for(const q of [2,3,4])provisional['q'+q]=[...legacy['q'+q]].reverse()
 const scan={metadata:{episode:64,price_start:'2026-10-08(Thu)',week_start:'2026-10-12(Mon)',week_end:'2026-10-16(Fri)',trading_days:['2026-10-12(Mon)','2026-10-13(Tue)','2026-10-14(Wed)','2026-10-15(Thu)','2026-10-16(Fri)'],selection_slot_date:'2026-10-16',selection_week_end:'2026-10-16',market_as_of_date:'2026-10-16',policy_version:'q34-r7-2026-10-11',policy_sha256:sha(path.join(root,'data/biaotai-policy-q34-r7-2026-10-11.json'))},policy:read(root,'data/biaotai-policy-q34-r7-2026-10-11.json'),evidence,provisional_rankings:provisional,quadrant_34_raw_rankings:raw,same_quadrant_cooldown:[],legacy_seat_rankings:legacy,selection_preflight:{gate:'PASS'},legacy_seat_comparison:{}}
 const calls=[]
 for(const q of [2,3,4]){
  scan.legacy_seat_comparison['q'+q]={capacity:2,gate:'PASS',selected_stock_ids:legacy['q'+q].slice(0,2),resolved_prefix:legacy['q'+q].slice(0,2).map(stock_id=>({stock_id,status:'PASS'}))}
  scan[{2:'expressed_ranking',3:'flow_out_ranking',4:'divergence_ranking'}[q]]=provisional['q'+q].slice(0,2).map(stock_id=>({stock_id}))
  for(const code of provisional['q'+q].slice(0,2))calls.push({call_id:'EP64-'+code,code,name:code,market:'上市',quadrant:q,scored:true})
 }
 write(root,'ep64/biaotai-scan.json',scan);write(root,'ep64/selection-preflight.json',{legacy_seat_comparison:scan.legacy_seat_comparison});write(root,'ep64/selection-first-pass.json',{})
 write(root,'ep64/selection-finalization.json',{episode:'ep64',scan_sha256:sha(path.join(root,'ep64/biaotai-scan.json')),receipt_sha256:sha(path.join(root,'ep64/selection-preflight.json')),first_pass_sha256:sha(path.join(root,'ep64/selection-first-pass.json'))})
 write(root,'ep64/published-calls.json',{episode:'EP64',window:{start:'2026-10-19',end:'2026-10-23'},calls})
 write(root,'ep64/forecast-contracts.json',{episode:'EP64',window:{start:'2026-10-19',end:'2026-10-23'},profile_snapshots:profiles,contracts:calls.map(c=>({call_id:c.call_id,contract_profile:Object.keys(profiles)[c.quadrant-2]})),large_hit_rule:'abs(excess) >= 10 pp'})
 fs.writeFileSync(path.join(root,'ep64/research-mainline-trading-calendar-2026-10-16.json'),historicalBytes('ep62/research-mainline-trading-calendar-2026-10-09.json'))
 return root
}
const before=new Date('2026-10-16T18:00:00+08:00')
test('formal existing Q2 Q3 Q4 boundaries and precision preserved',()=>{
 const row=adj=>({return_status:'ok',return_basis:'total_return_adjusted',adj_pct:adj,excess_pp_vs_taiex_total_return:adj})
 const cases=[[2,0,'中'],[2,0.000001,'失準'],[3,-2,'平手'],[3,-2.000001,'中'],[3,2.000001,'失準'],[4,4.999999,'中'],[4,5,'平手'],[4,10,'平手'],[4,10.000001,'失準']]
 for(const [q,x,v] of cases)assert.equal(scoreLegacySeat(row(x),profiles[Object.keys(profiles)[q-2]],10).verdict,v)
})
test('immutable issue/rerun, actual clock deadline, policy/source drift and no public writes',t=>{
 const root=fixture(t), protectedHash=sha(path.join(root,'ep64/published-calls.json'))
 const first=issueLegacyComparison({podcastDir:root,episodeArg:'ep64',now:before,sourceVerifier:()=>{}})
 assert.equal(first.status,'ISSUED');assert.equal(first.issuance.price_baseline,'2026-10-16(Fri)')
 assert.deepEqual(first.issuance.arms.legacy.q2.map(r=>r.code),['2001','2002'])
 assert.equal(issueLegacyComparison({podcastDir:root,episodeArg:'ep64',now:new Date('2026-10-24'),sourceVerifier:()=>{}}).status,'VERIFIED')
 assert.equal(sha(path.join(root,'ep64/published-calls.json')),protectedHash)
 const registry=read(root,'episode-registry.json');registry.episodes.ep66={episode:66,air_date:'2026-10-23',slot_type:'fri'};write(root,'episode-registry.json',registry)
 assert.equal(issueLegacyComparison({podcastDir:root,episodeArg:'ep64',now:before,sourceVerifier:()=>{}}).status,'VERIFIED')
 fs.appendFileSync(path.join(root,'ep64/selection-first-pass.json'),'\n')
 assert.throws(()=>issueLegacyComparison({podcastDir:root,episodeArg:'ep64',now:before,sourceVerifier:()=>{}}),/drift|SHA/)
 const late=fixture(t);assert.throws(()=>issueLegacyComparison({podcastDir:late,episodeArg:'ep64',now:new Date('2026-10-19T09:00:00+08:00'),sourceVerifier:()=>{}}),/MISSED_ISSUANCE/)
})
test('settlement waits for official close and rejects invalid outcome before writing',async t=>{
 const root=fixture(t);issueLegacyComparison({podcastDir:root,episodeArg:'ep64',now:before,sourceVerifier:()=>{}})
 let calls=0
 const collector=async()=>{calls++;return {}}
 assert.equal((await settleLegacyComparison({podcastDir:root,episodeArg:'ep64',now:before,collector,sourceVerifier:()=>{}})).status,'NOT_DUE')
 assert.equal(calls,0)
 await assert.rejects(settleLegacyComparison({podcastDir:root,episodeArg:'ep64',now:new Date('2026-10-24'),collector,sourceVerifier:()=>{}}),/contract|schema|reveal/i)
 assert.equal(fs.existsSync(path.join(root,'ep64/biaotai-legacy-comparison-settlement.json')),false)
})

const hash = value => crypto.createHash('sha256').update(value).digest('hex')
function outcome(issuance) {
  const lock = issuance.outcome_lock, codes = lock.scoring_population.codes
  const dates = ['2026-10-16', '2026-10-19', '2026-10-20', '2026-10-21', '2026-10-22', '2026-10-23']
  const observations = dates.map(date => ({ date, status: 'COMPLETE', twse_source_sha256: hash(date + 'twse'), tpex_source_sha256: hash(date + 'tpex') }))
  const calendar = sealTradingCalendar({ contract_version: 'dual-market-session-calendar-v1', fetch_policy: 'force_refresh', observations })
  const marketDays = Object.fromEntries(dates.map(date => [date, { status: 'COMPLETE', ...Object.fromEntries(['twse', 'tpex'].map(m => [m, { raw_sha256: hash(date + m), url: m === 'twse' ? `https://www.twse.com.tw/rwd/zh/afterTrading/MI_INDEX?date=${date.replaceAll('-', '')}&type=ALLBUT0999&response=json` : `https://www.tpex.org.tw/www/zh-tw/afterTrading/dailyQuotes?date=${date.replaceAll('-', '/')}&id=&response=json`, quotes: Object.fromEntries(codes.filter(c => issuance.outcome_calls.find(x => x.code === c).market === (m === 'twse' ? '上市' : '上櫃')).map(c => [c, { name: issuance.outcome_calls.find(x => x.code === c).name, close: date === '2026-10-16' ? 100 : c === '2449' ? 106 : c === '6488' ? 96 : 100 }])) }])) }]))
  return buildRevealScanContract({ episodeArg: 'ep64', lock, sourceCalls: issuance.outcome_calls, calendar, marketDays,
    benchmark: { name: '發行量加權股價報酬指數', start_date: '2026-10-16', end_date: '2026-10-23', start_value: 100, end_value: 101, return_pct: 1, source_urls: ['20261016', '20261023'].map(d => `https://www.twse.com.tw/rwd/zh/afterTrading/MI_INDEX?date=${d}&type=IND&response=json`), raw_sha256: [hash('index-start'), hash('index-end')] },
    corporateActions: [], corporateActionSources: [{ source_id: 'twse_corporate_actions', dataset: 'TWSE TWT49U/TWT49UDetail', url: 'https://www.twse.com.tw/rwd/zh/exRight/TWT49U?startDate=20261016&endDate=20261023&response=json', raw_sha256: hash('twse-actions') }, { source_id: 'tpex_corporate_actions', dataset: 'TPEx tpex_exright_prepost', url: 'https://www.tpex.org.tw/openapi/v1/tpex_exright_prepost', raw_sha256: hash('tpex-actions') }],
    exclusionChecks: { twse_reduction_resume_rows: 0, twse_par_value_resume_rows: 0, tpex_target_suspension_rows: 0, sources: [ ['TWSE TWTAUU', 'https://www.twse.com.tw/exchangeReport/TWTAUU?startDate=20251023&endDate=20261023&response=json'], ['TWSE TWTB8U', 'https://www.twse.com.tw/exchangeReport/TWTB8U?startDate=20251023&endDate=20261023&response=json'], ['TPEx tpex_spendi_history', 'https://www.tpex.org.tw/openapi/v1/tpex_spendi_history'] ].map(([dataset, url]) => ({ dataset, url, raw_sha256: hash(dataset) })) } })
}

test('background Q2 zero/one freezes and settles only existing seats in both arms', async t => {
 for (const count of [0,1]) {
  const root=fixture(t),scan=read(root,'ep64/biaotai-scan.json'),ids=scan.legacy_seat_rankings.q2.slice(0,count)
  scan.evidence=scan.evidence.filter(row=>!row.status.trigger||ids.includes(row.stock_id))
  scan.provisional_rankings.q2=[...ids];scan.legacy_seat_rankings.q2=[...ids]
  scan.expressed_ranking=ids.map(stock_id=>({stock_id}))
  scan.legacy_seat_comparison.q2.selected_stock_ids=[...ids]
  scan.legacy_seat_comparison.q2.resolved_prefix=ids.map(stock_id=>({stock_id,status:'PASS'}))
  write(root,'ep64/biaotai-scan.json',scan);write(root,'ep64/selection-preflight.json',{legacy_seat_comparison:scan.legacy_seat_comparison})
  const final=read(root,'ep64/selection-finalization.json')
  final.scan_sha256=sha(path.join(root,'ep64/biaotai-scan.json'));final.receipt_sha256=sha(path.join(root,'ep64/selection-preflight.json'));write(root,'ep64/selection-finalization.json',final)
  const calls=read(root,'ep64/published-calls.json');calls.calls=calls.calls.filter(c=>c.quadrant!==2).concat(ids.map(code=>({call_id:'EP64-'+code,code,name:code,market:'上市',quadrant:2,scored:true})));write(root,'ep64/published-calls.json',calls)
  const contracts=read(root,'ep64/forecast-contracts.json');contracts.contracts=calls.calls.map(c=>({call_id:c.call_id,contract_profile:Object.keys(profiles)[c.quadrant-2]}));write(root,'ep64/forecast-contracts.json',contracts)
  const args={podcastDir:root,episodeArg:'ep64',sourceVerifier:()=>{}},publicHash=sha(path.join(root,'ep64/published-calls.json'))
  const issued=issueLegacyComparisonBackground({...args,now:before});assert.equal(issued.status,'ISSUED')
  for(const arm of ['live','legacy'])assert.equal(issued.issuance.arms[arm].q2.length,count)
  const settled=await settleLegacyComparison({...args,now:new Date('2026-10-23T18:00:00+08:00'),collector:async()=>outcome(issued.issuance),rawVerifier:()=>{}})
  for(const arm of ['live','legacy']) {
   assert.equal(settled.settlement.arms[arm].q2.length,count)
   assert.equal(Object.values(settled.settlement.arms[arm]).flat().length,4+count)
  }
  assert.equal(sha(path.join(root,'ep64/published-calls.json')),publicHash)
 }
})
test('paired settlement scores both old/new six seats, immutable rerun and raw outcome drift rejection',async t=>{
 const root=fixture(t),options={podcastDir:root,episodeArg:'ep64',sourceVerifier:()=>{}}
 const issuance=issueLegacyComparison({...options,now:before}).issuance
 const result=await settleLegacyComparison({...options,now:new Date('2026-10-23T18:00:00+08:00'),collector:async()=>outcome(issuance),rawVerifier:()=>{}})
 assert.equal(result.status,'SETTLED');for(const arm of ['live','legacy'])for(const q of ['q2','q3','q4'])assert.equal(result.settlement.arms[arm][q].length,2)
 const settled=path.join(root,'ep64/biaotai-legacy-comparison-settlement.json'),h=sha(settled)
 assert.equal((await settleLegacyComparison({...options,now:new Date('2026-10-24'),rawVerifier:()=>{}})).status,'VERIFIED');assert.equal(sha(settled),h)
 fs.appendFileSync(path.join(root,'ep64/biaotai-legacy-comparison-outcome.json'),'\n')
 await assert.rejects(settleLegacyComparison({...options,now:new Date('2026-10-24'),rawVerifier:()=>{}}),/outcome drift/)
})

test('Friday freezer child CLI reaches immutable verifier with explicit root and rejects invalid fixture',t=>{
 const root=fixture(t)
 const child=spawnSync(process.execPath,[path.join(ROOT,'tools/biaotai-legacy-comparison.mjs'),'issue','--episode','ep64','--podcast-dir',root],{encoding:'utf8'})
 assert.equal(child.status,0);const result=JSON.parse(child.stdout);assert.equal(result.status,'INADMISSIBLE');assert.match(result.disposition.reason,/selection_policy|scan|contract/i)
 assert.equal(fs.existsSync(path.join(root,'ep64/biaotai-legacy-comparison-issuance.json')),false)
})
test('background late issue and unresolved legacy seats record immutable terminal dispositions without public writes',t=>{
 const late=fixture(t),publicHash=sha(path.join(late,'ep64/published-calls.json'))
 const missed=issueLegacyComparisonBackground({podcastDir:late,episodeArg:'ep64',now:new Date('2026-10-19T09:00:00+08:00'),sourceVerifier:()=>{}})
 assert.equal(missed.status,'MISSED_ISSUANCE');assert.equal(sha(path.join(late,'ep64/published-calls.json')),publicHash)
 assert.equal(issueLegacyComparisonBackground({podcastDir:late,episodeArg:'ep64',now:before,sourceVerifier:()=>{}}).status,'MISSED_ISSUANCE')
 const root=fixture(t),scan=read(root,'ep64/biaotai-scan.json');scan.legacy_seat_comparison.q2.gate='FAIL'
 write(root,'ep64/biaotai-scan.json',scan);const final=read(root,'ep64/selection-finalization.json');final.scan_sha256=sha(path.join(root,'ep64/biaotai-scan.json'));write(root,'ep64/selection-finalization.json',final)
 write(root,'ep64/selection-preflight.json',{legacy_seat_comparison:scan.legacy_seat_comparison});final.receipt_sha256=sha(path.join(root,'ep64/selection-preflight.json'));write(root,'ep64/selection-finalization.json',final)
 const invalid=issueLegacyComparisonBackground({podcastDir:root,episodeArg:'ep64',now:before,sourceVerifier:()=>{}})
 assert.equal(invalid.status,'INADMISSIBLE');assert.match(invalid.disposition.reason,/resolved live\/legacy/)
 assert.equal(fs.existsSync(path.join(root,'ep64/biaotai-legacy-comparison-issuance.json')),false)
})
test('background settlement source drift is terminal and never scores inadmissible data',async t=>{
 const root=fixture(t),args={podcastDir:root,episodeArg:'ep64',sourceVerifier:()=>{}}
 issueLegacyComparison({...args,now:before});fs.appendFileSync(path.join(root,'ep64/selection-first-pass.json'),'\n')
 let fetches=0
 const result=await settleLegacyComparisonBackground({...args,now:new Date('2026-10-24'),collector:async()=>{fetches++;return {}}})
 assert.equal(result.status,'INADMISSIBLE');assert.equal(fetches,0);assert.equal(fs.existsSync(path.join(root,'ep64/biaotai-legacy-comparison-settlement.json')),false)
 assert.equal((await settleLegacyComparisonBackground({...args,now:new Date('2026-10-25')})).status,'INADMISSIBLE')
})
