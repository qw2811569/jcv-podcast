import test from 'node:test'
import assert from 'node:assert/strict'
import {resolveRawIdentities,computeFeatures,compareFields} from './six-chain-independent-check.mjs'

test('latest same-day exclusion wins over a longer industry label',()=>{
  const rows=[
    {stock_id:'1234',date:'2026-08-01',industry_category:'創新板股票',type:'twse'},
    {stock_id:'1234',date:'2026-08-01',industry_category:'綠能環保及各類長名稱產業',type:'twse'},
    {stock_id:'2345',date:'2026-08-01',industry_category:'半導體',type:'twse'},
    {stock_id:'2345',date:'None',industry_category:'創新板股票',type:'twse'},
    {stock_id:'3456',date:'None',industry_category:'半導體',type:'twse'},
  ]
  const r=resolveRawIdentities(rows)
  assert.deepEqual([...r.accepted],['2345'])
  assert.deepEqual(r.rejected.category,['1234'])
  assert.deepEqual(r.rejected.unknown,['3456'])
})

test('impossible calendar dates and same-day market identity conflicts remain unknown',()=>{
  const r=resolveRawIdentities([
    {stock_id:'1234',date:'2026-02-30',industry_category:'半導體',type:'twse'},
    {stock_id:'2345',date:'2026-09-09',industry_category:'半導體',type:'twse'},
    {stock_id:'2345',date:'2026-09-09',industry_category:'半導體',type:'tpex'},
    {stock_id:'3456',date:'2026-13-01',industry_category:'半導體',type:'twse'},
    {stock_id:'4567',date:'2024-02-29',industry_category:'半導體',type:'twse'},
  ])
  assert.deepEqual([...r.accepted],['4567'])
  assert.deepEqual(r.rejected.unknown,['1234','2345','3456'])
})

const fixture=(id='2330')=>{
  const company={id,month:new Map(),inventory:new Map(),revenue:new Map(),pb:new Map()}
  for(let year=2023;year<=2026;year++)for(let m=1;m<=12;m++)company.month.set(`${year}-${String(m).padStart(2,'0')}`,m<=3?100:200)
  company.month.set('2026-04',300);company.month.set('2026-05',400);company.month.set('2026-06',500)
  company.inventory.set('2025-03-31',100);company.revenue.set('2025-03-31',200)
  company.inventory.set('2026-03-31',75);company.revenue.set('2026-03-31',300)
  for(let i=0;i<300;i++){
    const d=new Date('2025-09-01T00:00:00Z');d.setUTCDate(d.getUTCDate()+i)
    company.pb.set(d.toISOString().slice(0,10),i+1)
  }
  company.pb.set('2026-09-01',200);company.pb.set('2026-09-02',100);company.pb.set('2026-09-08',150)
  return company
}

test('raw feature oracle uses quarter revenue, summed three-month YoY and strict prior positive PB observations',()=>{
  const r=computeFeatures(fixture(),'2026-09-08')
  assert.equal(r.demand.period,'2026-06')
  assert.equal(r.demand.current_3m_yoy,1)
  assert.equal(r.demand.previous_3m_yoy,0)
  assert.equal(r.demand.value,1)
  assert.equal(r.inventory.period,'2026-03-31')
  assert.equal(r.inventory.density,0.25)
  assert.equal(r.inventory.previous_density,0.5)
  assert.equal(r.inventory.value,-0.25)
  assert.equal(r.valuation.valid_observations,252)
  assert.equal(r.valuation.strictly_below,100)
  assert.equal(r.valuation.value,100/252)
  assert.equal(r.valuation.historical_end,'2026-09-02')
})

test('missing one month does not shrink the demand block',()=>{
  const c=fixture();c.month.delete('2025-05')
  assert.equal(computeFeatures(c,'2026-09-08').demand.value,null)
})

test('current PB zero remains unknown rather than carrying a previous positive observation',()=>{
  const c=fixture();c.pb.set('2026-09-08',0)
  assert.equal(computeFeatures(c,'2026-09-08').valuation.value,null)
})

test('known 6669 scale-break date blocks only current/post-break valuations and preserves earlier history',()=>{
  const c=fixture('6669')
  assert.notEqual(computeFeatures(c,'2026-09-01').valuation.value,null)
  assert.equal(computeFeatures(c,'2026-09-02').valuation.value,null)
  assert.equal(computeFeatures(c,'2026-09-08').valuation.value,null)
  assert.equal(c.pb.get('2026-09-08'),150)
})

test('missing artifact fields and forged known values fail closed',()=>{
  assert.throws(()=>compareFields(undefined,{value:1}),'missing artifact')
  assert.throws(()=>compareFields({value:0},{value:null}),'forged zero')
  assert.throws(()=>compareFields({value:null},{value:0}),'forged null')
})
