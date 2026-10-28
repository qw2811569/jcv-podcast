import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import crypto from 'node:crypto'
import {addDays,latestPeriod,demandAt,inventoryAt,valuationAt,valuationLabel,groupContext,median,outcomeStats,buildContext,validateSpec} from './fundamental-context.mjs'

const config={monthly_lag_days:45,quarterly_lag_days:120}
function company() {
  const months=new Map()
  for(let y=2021;y<=2026;y++)for(let m=1;m<=12;m++)months.set(`${y}-${String(m).padStart(2,'0')}`,100)
  const inventory=new Map(),revenue=new Map()
  for(let y=2021;y<=2026;y++)for(const s of ['03-31','06-30','09-30','12-31']) {inventory.set(`${y}-${s}`,50);revenue.set(`${y}-${s}`,100)}
  const pb=new Map()
  for(let i=0;i<500;i++)pb.set(addDays('2022-01-01',i),i+1)
  return {months,inventory,revenue,pb,quarterly_grain_supported:true}
}
test('UTC date arithmetic handles leap years; monthly lag boundary is inclusive',()=>{
  assert.equal(addDays('2024-02-28',1),'2024-02-29')
  assert.deepEqual(latestPeriod('2023-02-14',45),{period:'2022-12',available_on:'2023-02-14'})
  assert.equal(latestPeriod('2023-02-13',45).period,'2022-11')
  assert.throws(()=>addDays('2023-02-29',1),/INVALID_DATE/)
})
test('quarterly lag at 120 days and cutoff chooses Q1, not unpublished Q2',()=>{
  assert.equal(latestPeriod('2023-07-28',120,true).period,'2022-12-31')
  assert.equal(latestPeriod('2023-07-29',120,true).period,'2023-03-31')
  assert.equal(latestPeriod('2026-09-08',120,true).period,'2026-03-31')
})
test('demand uses sum ratios, then compares adjacent three-month cohorts',()=>{
  const c=company()
  c.months.set('2022-07',10);c.months.set('2022-08',20);c.months.set('2022-09',70)
  c.months.set('2023-07',20);c.months.set('2023-08',20);c.months.set('2023-09',160)
  const d=demandAt(c,'2023-11-14')
  assert.equal(d.period,'2023-09');assert.equal(d.current_3m_yoy,1);assert.equal(d.previous_3m_yoy,0)
  assert.equal(d.value,1);assert.equal(d.label,'accelerating')
})
test('missing newest economic month stays unknown, does not silently roll backwards',()=>{
  const c=company();c.months.delete('2023-09')
  assert.equal(demandAt(c,'2023-11-14').value,null)
})
test('demand missing prior year or zero base fails closed',()=>{
  const c=company();c.months.delete('2022-09')
  assert.equal(demandAt(c,'2023-11-14').value,null)
  for(const m of ['07','08','09'])c.months.set(`2022-${m}`,0)
  assert.equal(demandAt(c,'2023-11-14').value,null)
})
test('future monthly evidence cannot affect a historical feature',()=>{
  const c=company(),before=demandAt(c,'2023-11-14')
  c.months.set('2023-10',1000000);c.months.set('2026-08',0)
  assert.deepEqual(demandAt(c,'2023-11-14'),before)
})
test('inventory compares same quarter density; unchanged is not improvement',()=>{
  const c=company();c.inventory.set('2022-06-30',100);c.inventory.set('2023-06-30',60);c.revenue.set('2023-06-30',120)
  const d=inventoryAt(c,'2023-11-01')
  assert.equal(d.period,'2023-06-30');assert.equal(d.density,.5);assert.equal(d.value,-.5);assert.equal(d.label,'improving')
  c.inventory.set('2022-06-30',50)
  assert.equal(inventoryAt(c,'2023-11-01').label,'not_improving')
})
test('unverified quarterly grain, missing inventory or nonpositive revenue is unknown',()=>{
  const c=company();c.quarterly_grain_supported=false
  assert.equal(inventoryAt(c,'2023-11-01').reason,'QUARTERLY_GRAIN_UNVERIFIED')
  c.quarterly_grain_supported=true;c.revenue.set('2023-06-30',0)
  assert.equal(inventoryAt(c,'2023-11-01').value,null)
})
test('PB excludes current and future values and uses only last252 valid prior observations',()=>{
  const c=company(),date=addDays('2022-01-01',350)
  c.pb.set(date,200)
  const d=valuationAt(c,date)
  assert.equal(d.valid_observations,252);assert.equal(d.strictly_below,101);assert.equal(d.value,101/252)
  c.pb.set(addDays(date,1),1000000)
  assert.deepEqual(valuationAt(c,date),d)
})
test('PB at exact date absent or nonpositive does not reuse older value',()=>{
  const c=company(),date=addDays('2022-01-01',350)
  c.pb.delete(date);assert.equal(valuationAt(c,date).value,null)
  c.pb.set(date,0);assert.equal(valuationAt(c,date).value,null)
  assert.equal(valuationAt(c,'2022-03-01').value,null)
})
test('PB ties are strict below; fixed boundary goes to lower band',()=>{
  const c=company();for(const key of c.pb.keys())c.pb.set(key,2)
  assert.equal(valuationAt(c,'2023-01-03').value,0)
  assert.equal(valuationLabel(1/3),'low');assert.equal(valuationLabel(2/3),'middle');assert.equal(valuationLabel(.9),'high')
})
test('group takes member median with all-member coverage, not remaining-company substitutes',()=>{
  const a=company(),b=company(),companies=new Map([['a',a],['b',b]])
  b.months.delete('2022-10')
  const d=groupContext({basket_id:'group',members:['a','b']},companies,'2023-01-03',{trend:'up',vol:'low'},config)
  assert.equal(d.known,false);assert.equal(d.signature,null);assert.equal(d.features.demand.value,null)
  assert.equal(d.features.demand.available_members,1);assert.equal(d.features.valuation.value,1)
})
test('null is not zero for group median',()=>{
  assert.equal(median([1,null]),null);assert.equal(median([1,3]),2);assert.equal(median([]),null)
})
test('result bounds keep missing outcomes in denominator; do not treat cash as a zero return',()=>{
  const rows=[{status:'confirmed_hit',mean_return_pct:10},{status:'confirmed_miss',mean_return_pct:-10},{status:'ambiguous',mean_return_pct:5},
    {status:'unresolved',mean_return_pct:null},{status:'pending',mean_return_pct:null},{status:'ineligible',mean_return_pct:null}]
  const s=outcomeStats(rows)
  assert.equal(s.rows,6);assert.equal(s.mature_eligible,4);assert.deepEqual(s.descriptive_hit_fraction_bounds,[.25,.75])
  assert.equal(s.mean_return_pct,5/3);assert.equal(s.median_return_pct,5)
})
test('all axis matching never substitutes unknown; duplicate basket rows rejected',()=>{
  const c=company(),spec={study_id:'fixture',calendar:{cutoff:'2023-01-03'},fundamental_context:config,teaching_baskets:{included:[{basket_id:'g',members:['x']}]}}
  const rows=[20,60].map(h=>({basket_id:'g',signal_date:'2023-01-03',horizon_sessions:h,status:'pending',mean_return_pct:null,technical_regime:{trend:'up',volatility:'low'}}))
  const args={spec,companies:new Map([['x',c]]),checkpoints:[{signal_date:'2023-01-03'}],basketRows:rows,currentTechnical:{trend:'up',vol:'low'}}
  const r=buildContext(args);assert.equal(r.matches[0].matched_checkpoints,1)
  rows[1]={...rows[0]};assert.throws(()=>buildContext(args),/DUPLICATE_BASKET_RESULT/)
})
test('unknown outcome status or fabricated return on missing window is rejected',()=>{
  assert.throws(()=>outcomeStats([{status:'new_status',mean_return_pct:null}]),/UNKNOWN_OUTCOME_STATUS/)
  assert.throws(()=>outcomeStats([{status:'pending',mean_return_pct:0}]),/OUTCOME_RETURN_STATUS_MISMATCH/)
  assert.throws(()=>outcomeStats([{status:'confirmed_hit',mean_return_pct:null}]),/OUTCOME_RETURN_STATUS_MISMATCH/)
})
test('known corporate-action defect blocks valuation at and after its date without erasing earlier values',()=>{
  const c=company(),before=valuationAt(c,'2023-01-02')
  c.quality_overrides=[{field:'PBR',from:'2023-01-03',through:null,reason:'CORPORATE_ACTION_PER_SHARE_BASIS_UNRECONCILED',evidence:'fixture'}]
  assert.deepEqual(valuationAt(c,'2023-01-02'),before)
  assert.equal(valuationAt(c,'2023-01-03').value,null)
  assert.equal(valuationAt(c,'2023-01-04').reason,'CORPORATE_ACTION_PER_SHARE_BASIS_UNRECONCILED')
  const d=groupContext({basket_id:'g',members:['x']},new Map([['x',c]]),'2023-01-03',{trend:'up',vol:'low'},config)
  assert.equal(d.known,false);assert.equal(d.features.valuation.label,'unknown')
})
test('ending a quality block never re-admits its invalid observations into PB history',()=>{
  const c=company()
  c.pb.set('2023-01-05',1)
  c.quality_overrides=[{field:'PBR',from:'2023-01-01',through:'2023-01-03',reason:'fixture'}]
  const result=valuationAt(c,'2023-01-05')
  const allowed=[...c.pb].filter(([date])=>date<'2023-01-05'&&(date<'2023-01-01'||date>'2023-01-03')).slice(-252)
  assert.equal(result.valid_observations,252)
  assert.equal(result.historical_start,allowed[0][0])
  assert.equal(result.strictly_below,allowed.filter(([,v])=>v<1).length)
})
test('PB prose window drift is rejected even if someone updates the spec hash alongside it',()=>{
  const spec=JSON.parse(fs.readFileSync(new URL('./six-chain-spec.json',import.meta.url)))
  const checked=s=>{const bytes=Buffer.from(JSON.stringify(s));return validateSpec(s,bytes,crypto.createHash('sha256').update(bytes).digest('hex'))}
  assert.doesNotThrow(()=>checked(spec))
  spec.fundamental_context.valuation.percentile=spec.fundamental_context.valuation.percentile.replace('252','251')
  assert.throws(()=>checked(spec),/PB_WINDOW_CONTRACT_DRIFT/)
})
