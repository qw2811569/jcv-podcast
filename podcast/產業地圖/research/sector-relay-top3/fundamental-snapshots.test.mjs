import { beforeEach } from 'node:test'
import { setupResearchGate, fakeGateHttp } from '../../../tools/test-support/research-gate-fixture.mjs'
beforeEach(async t => { t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-10-19T04:00:00Z') }); await setupResearchGate(t) })
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import zlib from 'node:zlib'
import {makePlan,STOCKS,DATASETS,profilePayload,requestPacket,collectFundamentals,sha} from './fundamental-snapshots.mjs'

const revenueJob={dataset:'TaiwanStockMonthRevenue',stock_id:'2330'}
const perJob={dataset:'TaiwanStockPER',stock_id:'2330'}
const revenue={status:200,data:[{date:'2021-02-01',stock_id:'2330',country:'Taiwan',revenue:100,revenue_year:2021,revenue_month:1,create_time:''}]}
const per={status:200,data:[{date:'2021-01-04',stock_id:'2330',PER:0,PBR:3,dividend_yield:1}]}
const reply=payload=>new Response(JSON.stringify(payload),{status:200,headers:{'content-type':'application/json'}})
function setup(t,jobs=[revenueJob]) {
  const output=fs.mkdtempSync(path.join(os.tmpdir(),'fundamental-evidence-test-'))
  t.after(()=>fs.rmSync(output,{recursive:true,force:true}))
  t.mock.method(console,'log',()=>{})
  return {output,plan:{jobs},token:'mock-token-private',intervalMs:0,pause:async()=>{}}
}

test('course competition 精確去重為 11 檔、四資料集44包；一律非PIT',()=>{
  const p=makePlan()
  assert.deepEqual(p.stocks,STOCKS);assert.equal(p.jobs.length,44);assert.equal(p.point_in_time,false)
  assert.deepEqual(p.datasets,DATASETS);assert.equal(new Set(p.jobs.map(j=>`${j.dataset}/${j.stock_id}`)).size,44)
})
test('月營收期間、次月label與入庫日分離，不把入庫當正式公開',()=>{
  const p=profilePayload(revenue,revenueJob)
  assert.deepEqual(p.economic_periods,['2021-01']);assert.equal(p.create_time_blank_count,1);assert.equal(p.point_in_time,false)
  const changed=structuredClone(revenue);changed.data[0].create_time='2026-09-09'
  assert.equal(profilePayload(changed,revenueJob).create_time_after_cutoff_count,1)
  changed.data[0].date='2021-01-01';assert.throws(()=>profilePayload(changed,revenueJob),/SEMANTICS_CHANGED/)
})
test('財報日期只能是季末；負值保留；不捏造公告時間或季度grain',()=>{
  const job={dataset:'TaiwanStockFinancialStatements',stock_id:'2330'}
  const p={status:200,data:[{date:'2021-03-31',stock_id:'2330',type:'GrossProfit',value:-5,origin_name:'營業毛損'}]}
  assert.equal(profilePayload(p,job).numeric_profile.value.negative,1)
  p.data[0].date='2021-05-15';assert.throws(()=>profilePayload(p,job),/FISCAL_PERIOD_INVALID/)
})
test('錯股、超出日期、schema錯誤擋下；重複原件僅標示並不刪除',()=>{
  const p=structuredClone(per);p.data.push({...p.data[0]})
  assert.equal(profilePayload(p,perJob).duplicate_natural_keys,1)
  assert.equal(profilePayload(p,perJob).numeric_profile.PER.zero,2)
  p.data[0].stock_id='2317';assert.throws(()=>profilePayload(p,perJob),/STOCK_MISMATCH/)
  p.data[0].stock_id='2330';p.data[0].date='2026-09-09';assert.throws(()=>profilePayload(p,perJob),/DATE_OUTSIDE_QUERY/)
})
test('請求只用授權header、固定範圍、caller abort signal；gate無連線重用；URL及raw不含token',async t=>{
  let seen
  const r=await requestPacket(perJob,'mock-token-private',fakeGateHttp(t,async(url,options)=>{seen={url,options};return reply(per)}))
  assert.equal(new URL(seen.url).searchParams.get('end_date'),'2026-09-08')
  assert(!r.source_url.includes('mock-token-private'));assert.equal(seen.options.headers.Authorization,'Bearer mock-token-private')
  assert(seen.options.signal instanceof AbortSignal);assert.equal(seen.options.agent,false)
  await assert.rejects(()=>requestPacket(perJob,'mock-token-private',fakeGateHttp(t,async()=>reply({secret:'mock-token-private'}))),/SECRET_IN_RESPONSE/)
})
test('HTML安全挑戰、HTTP授權錯、body size 過大立即停止',async t=>{
  await assert.rejects(()=>requestPacket(perJob,'t',fakeGateHttp(t,async()=>new Response('<html>challenge</html>',{headers:{'content-type':'text/html'}}))),/CONTENT_TYPE_SECURITY_STOP/)
  await assert.rejects(()=>requestPacket(perJob,'t',fakeGateHttp(t,async()=>new Response('',{status:403}))),/HTTP_403/)
  await assert.rejects(()=>requestPacket(perJob,'mock-token-private',fakeGateHttp(t,async()=>reply(per)),10),/RAW_SIZE_LIMIT/)
})
test('正常gzip與原件SHA、收據完整；第二次只讀cache零API',async t=>{
  const options=setup(t);let calls=0
  const fetchImpl=async()=>{calls++;return reply(revenue)};fakeGateHttp(t,fetchImpl)
  const m=await collectFundamentals({...options,fetchImpl});assert.equal(m.complete,true);assert.equal(m.point_in_time,false)
  const r=m.records[0],gz=fs.readFileSync(path.join(options.output,r.file)),raw=zlib.gunzipSync(gz)
  assert.equal(sha(raw),r.sha256_raw);assert.equal(sha(gz),r.sha256_gzip);assert(r.fetched_at.endsWith('Z'))
  await collectFundamentals({...options,fetchImpl});assert.equal(calls,1)
})
test('失敗call仍計入且無重試，重新執行也不偷偷重抓',async t=>{
  const options=setup(t);let calls=0;const fetchImpl=async()=>{calls++;return new Response('',{status:401})};fakeGateHttp(t,fetchImpl)
  await assert.rejects(()=>collectFundamentals({...options,fetchImpl}),/FUND_HTTP_401/)
  await assert.rejects(()=>collectFundamentals({...options,fetchImpl}),/NO_RETRY_FOR_SPENT_ATTEMPT/)
  assert.equal(calls,1)
})
test('總call budget先擋第二包；gzip budget擋下不得落raw包',async t=>{
  const options=setup(t,[revenueJob,perJob]);let calls=0
  await assert.rejects(()=>collectFundamentals({...options,maxCalls:1,fetchImpl:fakeGateHttp(t,async()=>{calls++;return reply(revenue)})}),/CALL_BUDGET/)
  assert.equal(calls,1)
  const second=setup(t)
  await assert.rejects(()=>collectFundamentals({...second,maxGzipBytes:1,fetchImpl:fakeGateHttp(t,async()=>reply(revenue))}),/TOTAL_GZIP_LIMIT/)
  assert.deepEqual(fs.readdirSync(second.output),['manifest.json'])
})
test('超授權限制、非名單股及非整數 budget 在網路之前拒絕',async t=>{
  const options=setup(t);let called=false;const fetchImpl=async()=>{called=true;return reply(per)};fakeGateHttp(t,fetchImpl)
  for(const bad of [{maxCalls:49},{maxCalls:NaN},{maxGzipBytes:16*1024*1024}])await assert.rejects(()=>collectFundamentals({...options,...bad,fetchImpl}),/LIMIT_OVERRIDE/)
  await assert.rejects(()=>collectFundamentals({...options,jobs:[{...perJob,stock_id:'9999'}],fetchImpl}),/JOBS_OUTSIDE_PLAN/)
  assert.equal(called,false)
})
