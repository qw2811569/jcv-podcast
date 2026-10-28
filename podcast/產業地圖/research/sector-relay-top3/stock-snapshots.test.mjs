import { beforeEach } from 'node:test'
import { setupResearchGate, fakeGateHttp } from '../../../tools/test-support/research-gate-fixture.mjs'
beforeEach(async t => { t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-10-19T04:00:00Z') }); await setupResearchGate(t) })
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {buildSnapshotPlan,validateSnapshot,collectSnapshots,dateLabel} from './stock-snapshots.mjs'

const calendar=Array.from({length:160},(_,i)=>{const d=new Date('2024-01-01T00:00:00Z');d.setUTCDate(d.getUTCDate()+i);return d.toISOString().slice(0,10)})
const spec={evaluation_start:calendar[60],end_date:calendar.at(-1),checkpoint_step_sessions:20,signal_sessions:60,primary_horizon_sessions:60,diagnostic_horizon_sessions:20}
const payload=date=>({status:200,data:[{date,stock_id:'0050',close:22,Trading_Volume:100},{date,stock_id:'2330',close:500,Trading_Volume:0}]})
test('session offsets, next-session entry, deduplication, and pending outcomes',()=>{
  const plan=buildSnapshotPlan(spec,calendar)
  assert.equal(plan.checkpoints.length,5)
  assert.deepEqual(plan.checkpoints[0].dates,{signal_start:calendar[0],signal_end:calendar[60],entry:calendar[61],diagnostic_endpoint:calendar[81],primary_endpoint:calendar[121]})
  assert.ok(plan.checkpoints.at(-1).pending.includes('primary_endpoint'))
  assert.ok(plan.dates.every(d=>calendar.includes(d)))
  assert.equal(plan.unique_date_count,new Set(plan.dates).size)
})
test('invalid dates, mutated calendar, missing lookback and future cutoff rejected',()=>{
  assert.throws(()=>dateLabel('2023-02-29'),/INVALID_DATE/)
  assert.throws(()=>dateLabel('23-01-01'),/INVALID_DATE/)
  assert.throws(()=>buildSnapshotPlan(spec,[...calendar,calendar.at(-1)]),/CALENDAR_ORDER/)
  assert.throws(()=>buildSnapshotPlan({...spec,evaluation_start:calendar[0]},calendar),/LOOKBACK/)
  assert.throws(()=>buildSnapshotPlan(spec,calendar,new Date('2024-01-01')),/CUTOFF/)
})
test('exact date, status, duplicate and calendar checks fail closed',()=>{
  const d=calendar[60]
  assert.throws(()=>validateSnapshot(payload(calendar[59]),d,calendar),/WRONG_DATE/)
  assert.throws(()=>validateSnapshot({status:200,data:[]},d,calendar),/INVALID_PRICE/)
  assert.throws(()=>validateSnapshot({status:402,data:payload(d).data},d,calendar),/INVALID_PRICE/)
  assert.throws(()=>validateSnapshot({status:200,data:[payload(d).data[0],payload(d).data[0]]},d,calendar),/DUPLICATE/)
  assert.throws(()=>validateSnapshot(payload(d),d,[]),/CALENDAR/)
})
test('ETF and unavailable prices remain in raw, no current-universe inference',()=>{
  const d=calendar[60],j=payload(d);j.data.push({date:d,stock_id:'9999',close:null})
  const q=validateSnapshot(j,d,calendar)
  assert.equal(q.row_count,3);assert.equal(q.usable_close_count,2)
  assert.equal(q.unusable_close_count,1);assert.equal(q.zero_volume_count,1)
  assert.equal(q.universe_completeness,'NOT_CERTIFIED_BY_PRICE_RESPONSE')
})
test('gzip evidence persists with hashes; resume is network-free; corruption rejected',async t=>{
  const output=fs.mkdtempSync(path.join(os.tmpdir(),'sector-price-test-'))
  t.after(()=>fs.rmSync(output,{recursive:true,force:true}))
  const plan=buildSnapshotPlan(spec,calendar),dates=[plan.dates[0]],options={plan,calendar,output,token:'TEST_ONLY',dates,pause:async()=>{}}
  let calls=0
  const fetchImpl=async(url,init)=>{calls++;assert.equal(new URL(url).searchParams.get('data_id'),null);assert.equal(init.headers.Authorization,'Bearer TEST_ONLY');return new Response(JSON.stringify(payload(dates[0])))};fakeGateHttp(t,fetchImpl)
  const manifest=await collectSnapshots({...options,fetchImpl})
  assert.equal(manifest.records.length,1);assert.equal(manifest.complete,false)
  assert.match(manifest.records[0].sha256_raw,/^[a-f0-9]{64}$/)
  await collectSnapshots({...options,fetchImpl});assert.equal(calls,1)
  const file=path.join(output,manifest.records[0].file),bytes=fs.readFileSync(file);bytes[bytes.length-1]^=1;fs.writeFileSync(file,bytes)
  await assert.rejects(collectSnapshots({...options,fetchImpl}))
})
test('network failures never persist packet or echo token; budget blocks network',async t=>{
  const output=fs.mkdtempSync(path.join(os.tmpdir(),'sector-price-fail-'))
  t.after(()=>fs.rmSync(output,{recursive:true,force:true}))
  const plan=buildSnapshotPlan(spec,calendar),options={plan,calendar,output,token:'SECRET_SENTINEL',dates:[plan.dates[0]],pause:async()=>{}}
  assert.deepEqual(fs.readdirSync(output),[])
  await assert.rejects(collectSnapshots({...options,maxDates:0,fetchImpl:async()=>{throw Error('must not fetch')}}),/BUDGET/)
  await assert.rejects(collectSnapshots({...options,fetchImpl:fakeGateHttp(t,async()=>new Response('SECRET_SENTINEL',{status:403}))}),/^Error: PRICE_HTTP_403$/)
  await assert.rejects(collectSnapshots({...options,fetchImpl:fakeGateHttp(t,async()=>{throw Error('SECRET_SENTINEL')})}),/RESEARCH_FINMIND_BLOCKED: UNKNOWN_OUTCOME_PAUSED/)
})
