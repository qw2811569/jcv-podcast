#!/usr/bin/env node
// Bounded company-level research evidence, not point-in-time strategy inputs.
import { researchFetchFor, ResearchFinMindBlockedError } from '../../../tools/lib/finmind-research-guard.mjs'
const researchFetch = researchFetchFor(import.meta.url)
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import crypto from 'node:crypto'
import {fileURLToPath} from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
export const STOCKS = ['2317','2382','6669','2330','3711','2383','6274','6213','1519','1513','1503']
export const DATASETS = ['TaiwanStockMonthRevenue','TaiwanStockBalanceSheet','TaiwanStockFinancialStatements','TaiwanStockPER']
export const START = '2021-01-01', END = '2026-09-08'
export const LIMITS = {calls:48, rawBytes:8*1024*1024, gzipBytes:15*1024*1024, timeoutMs:20000}
const endpoint = 'https://api.finmindtrade.com/api/v4/data'
const documentation = {
  fundamental:'https://finmind.github.io/tutor/TaiwanMarket/Fundamental/',
  technical:'https://finmind.github.io/tutor/TaiwanMarket/Technical/',
}
export const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
export function dateLabel(value) {
  const d = new Date(`${value}T00:00:00Z`)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(+d) || d.toISOString().slice(0,10)!==value) throw Error('FUND_DATE_INVALID')
  return `${value}(${['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][d.getUTCDay()]})`
}
export function makePlan(chainsDirectory = path.resolve(here,'../../data/chains')) {
  const files=fs.readdirSync(chainsDirectory).filter(f=>f.endsWith('.json')).sort(),seats=[],sources=[]
  for (const file of files) {
    const bytes=fs.readFileSync(path.join(chainsDirectory,file)),chain=JSON.parse(bytes)
    sources.push({file,sha256:sha(bytes)})
    for(const member of chain.competition?.members??[]) if(/^\d{4}$/.test(member.ticker)) seats.push({stock_id:member.ticker,name:member.name,chain:file})
  }
  if(JSON.stringify([...new Set(seats.map(s=>s.stock_id))].sort())!==JSON.stringify([...STOCKS].sort())) throw Error('FUND_COURSE_SEATS_CHANGED')
  return {schema_version:1,start_date:START,start_label:dateLabel(START),end_date:END,end_label:dateLabel(END),
    stocks:STOCKS,datasets:DATASETS,seats,chain_sources:sources,jobs:STOCKS.flatMap(stock_id=>DATASETS.map(dataset=>({stock_id,dataset}))),
    point_in_time:false,selection_basis:'Current course direct Taiwan seats; NOT a historical full-market universe',documentation,
    date_semantics:{TaiwanStockMonthRevenue:'date is a next-month index label; revenue_year/month identify the economic month, not the announcement date',
      TaiwanStockBalanceSheet:'date is a fiscal reporting period end, not publication',TaiwanStockFinancialStatements:'date is a fiscal reporting period end, not publication',
      TaiwanStockPER:'date is the historical daily observation; no historical retrieval vintage is supplied'},
    limitations:['All packets are fetched now; official publication timestamps and earlier revisions are not supplied.',
      'MonthRevenue create_time is FinMind ingestion date, not MOPS announcement; history before 2026-04-21 is blank; 2026-04-21 initialization is not release timing.',
      'Rows observed after cutoff remain in raw and are explicitly counted; never use a period date as availability.',
      'Company-wide revenue, gross profit and inventory do not isolate the six product themes.',
      'Statement monetary units and quarterly-versus-cumulative conventions need source reconciliation before ratios; EPS cannot be blindly summed across capital changes.',
      'PER/PBR/dividend_yield are preserved as reported; zero or missing values are not evidence of cheap valuation. No ranks, scores, returns or outcomes computed.']}
}

export function profilePayload(payload,{dataset,stock_id,start=START,end=END}) {
  if(!DATASETS.includes(dataset)||!STOCKS.includes(stock_id))throw Error('FUND_TARGET_OUTSIDE_SCOPE')
  if(payload?.status!==200||!Array.isArray(payload.data)||!payload.data.length)throw Error('FUND_PAYLOAD_INVALID')
  const columns=new Set(),keys=new Set(),dates=new Set(),periods=new Set(),types=new Map(),nulls={},numeric={}
  let duplicates=0,createBlank=0,createInitialization=0,createAfterCutoff=0,periodBeforeStart=0
  for(const row of payload.data) {
    if(row.stock_id!==stock_id)throw Error('FUND_STOCK_MISMATCH')
    dateLabel(row.date)
    if(row.date<start||row.date>end)throw Error('FUND_DATE_OUTSIDE_QUERY')
    dates.add(row.date)
    for(const [key,value] of Object.entries(row)) {
      columns.add(key)
      if(value===null||value===''||value===undefined)nulls[key]=(nulls[key]??0)+1
      if(typeof value==='number'&&Number.isFinite(value)) {
        const p=numeric[key]??={n:0,min:value,max:value,negative:0,zero:0}
        p.n++;p.min=Math.min(p.min,value);p.max=Math.max(p.max,value);if(value<0)p.negative++;if(value===0)p.zero++
      }
    }
    let key
    if(dataset==='TaiwanStockMonthRevenue') {
      if(!Number.isSafeInteger(row.revenue_year)||!Number.isSafeInteger(row.revenue_month)||row.revenue_month<1||row.revenue_month>12||typeof row.revenue!=='number'||!Number.isFinite(row.revenue))throw Error('FUND_REVENUE_SCHEMA')
      const month=`${row.revenue_year}-${String(row.revenue_month).padStart(2,'0')}`
      dateLabel(`${month}-01`);periods.add(month);if(`${month}-01`<start)periodBeforeStart++
      const nextMonth=row.revenue_month===12?`${row.revenue_year+1}-01-01`:`${row.revenue_year}-${String(row.revenue_month+1).padStart(2,'0')}-01`
      if(row.date!==nextMonth)throw Error('FUND_REVENUE_DATE_SEMANTICS_CHANGED')
      key=`${stock_id}|${month}`
      if(!row.create_time)createBlank++
      else {dateLabel(row.create_time);if(row.create_time==='2026-04-21')createInitialization++;if(row.create_time>end)createAfterCutoff++}
    } else if(dataset==='TaiwanStockPER') {
      for(const field of ['PER','PBR','dividend_yield'])if(!Object.hasOwn(row,field)||(row[field]!==null&&(typeof row[field]!=='number'||!Number.isFinite(row[field]))))throw Error('FUND_PER_SCHEMA')
      key=`${stock_id}|${row.date}`
    } else {
      if(!/-(03-31|06-30|09-30|12-31)$/.test(row.date))throw Error('FUND_FISCAL_PERIOD_INVALID')
      if(typeof row.type!=='string'||!row.type||typeof row.value!=='number'||!Number.isFinite(row.value)||typeof row.origin_name!=='string')throw Error('FUND_STATEMENT_SCHEMA')
      key=`${stock_id}|${row.date}|${row.type}`;periods.add(row.date)
      const entry=types.get(row.type)??{rows:0,origin_names:[],min:row.value,max:row.value}
      entry.rows++;entry.min=Math.min(entry.min,row.value);entry.max=Math.max(entry.max,row.value)
      if(!entry.origin_names.includes(row.origin_name))entry.origin_names.push(row.origin_name)
      types.set(row.type,entry)
    }
    if(keys.has(key))duplicates++;keys.add(key)
  }
  const ordered=[...dates].sort(),periodList=[...periods].sort()
  return {row_count:payload.data.length,columns:[...columns].sort(),null_or_blank_counts:nulls,numeric_profile:numeric,
    duplicate_natural_keys:duplicates,distinct_dates:ordered.length,first_date:ordered[0],first_label:dateLabel(ordered[0]),last_date:ordered.at(-1),last_label:dateLabel(ordered.at(-1)),
    economic_periods:periodList,period_before_query_start_count:periodBeforeStart,create_time_blank_count:createBlank,
    create_time_initialization_count:createInitialization,create_time_after_cutoff_count:createAfterCutoff,
    available_statement_types:Object.fromEntries([...types].sort(([a],[b])=>a.localeCompare(b))),point_in_time:false,
    publication_time_coverage:'NOT_VERIFIED',requires_revision_and_publication_review:true}
}
function atomicWrite(file,bytes) {
  const temporary=`${file}.tmp-${process.pid}-${crypto.randomBytes(4).toString('hex')}`
  try {fs.writeFileSync(temporary,bytes,{flag:'wx',mode:0o600});fs.renameSync(temporary,file)}
  finally {if(fs.existsSync(temporary))fs.unlinkSync(temporary)}
}
export async function requestPacket(job,token,fetchImpl=fetch,maxBytes=LIMITS.rawBytes) {
  const url=`${endpoint}?${new URLSearchParams({dataset:job.dataset,data_id:job.stock_id,start_date:START,end_date:END})}`
  let response
  try {response=await researchFetch(url,{headers:{Authorization:`Bearer ${token}`},signal:AbortSignal.timeout(LIMITS.timeoutMs),redirect:'error'},fetchImpl)}
  catch(error) {if(error instanceof ResearchFinMindBlockedError)throw error;throw Error('FUND_TRANSPORT_FAILED')}
  if(!response.ok)throw Error(`FUND_HTTP_${response.status}`)
  if(!String(response.headers.get('content-type')??'').includes('application/json'))throw Error('FUND_CONTENT_TYPE_SECURITY_STOP')
  if(Number(response.headers.get('content-length')??0)>maxBytes){await response.body?.cancel();throw Error('FUND_RAW_SIZE_LIMIT')}
  const chunks=[];let size=0
  try {for await(const chunk of response.body){size+=chunk.length;if(size>maxBytes)throw Error('FUND_RAW_SIZE_LIMIT');chunks.push(Buffer.from(chunk))}}
  catch(e){throw Error(e.message==='FUND_RAW_SIZE_LIMIT'?e.message:'FUND_BODY_FAILED')}
  const raw=Buffer.concat(chunks)
  if(token&&raw.includes(Buffer.from(token)))throw Error('FUND_SECRET_IN_RESPONSE')
  return {raw,source_url:url}
}
export async function collectFundamentals({plan,output,token,jobs=plan.jobs,fetchImpl=fetch,intervalMs=250,
  pause=ms=>new Promise(resolve=>setTimeout(resolve,ms)),maxCalls=LIMITS.calls,maxRawBytes=LIMITS.rawBytes,maxGzipBytes=LIMITS.gzipBytes}={}) {
  if(typeof token!=='string'||!token.trim())throw Error('FUND_TOKEN_REQUIRED')
  if(![maxCalls,maxRawBytes,maxGzipBytes].every(n=>Number.isSafeInteger(n)&&n>0)||maxCalls>LIMITS.calls||maxRawBytes>LIMITS.rawBytes||maxGzipBytes>LIMITS.gzipBytes)throw Error('FUND_LIMIT_OVERRIDE')
  const allowed=new Set(plan.jobs.map(j=>`${j.dataset}/${j.stock_id}`))
  if(!Array.isArray(jobs)||new Set(jobs.map(j=>`${j.dataset}/${j.stock_id}`)).size!==jobs.length||jobs.some(j=>!DATASETS.includes(j.dataset)||!STOCKS.includes(j.stock_id)||!allowed.has(`${j.dataset}/${j.stock_id}`)))throw Error('FUND_JOBS_OUTSIDE_PLAN')
  const planHash=sha(JSON.stringify(plan)),manifestFile=path.join(output,'manifest.json')
  fs.mkdirSync(output,{recursive:true})
  const manifest=fs.existsSync(manifestFile)?JSON.parse(fs.readFileSync(manifestFile)):{schema_version:1,plan,plan_sha256:planHash,attempts:[],records:[],complete:false,point_in_time:false}
  if(manifest.plan_sha256!==planHash)throw Error('FUND_PLAN_CHANGED')
  const save=()=>atomicWrite(manifestFile,JSON.stringify(manifest,null,2)+'\n')
  let total=manifest.records.reduce((sum,r)=>sum+r.bytes_gzip,0)
  if(total>=maxGzipBytes)throw Error('FUND_TOTAL_GZIP_LIMIT')
  for(const job of jobs) {
    const id=`${job.dataset}/${job.stock_id}`,name=`${job.dataset}-${job.stock_id}-${START}-${END}.json.gz`,file=path.join(output,name)
    const prior=manifest.records.find(r=>r.id===id)
    if(prior){const gz=fs.readFileSync(file),raw=zlib.gunzipSync(gz,{maxOutputLength:maxRawBytes});if(sha(gz)!==prior.sha256_gzip||sha(raw)!==prior.sha256_raw||gz.length!==prior.bytes_gzip||raw.length!==prior.bytes_raw)throw Error('FUND_CACHE_HASH_MISMATCH');profilePayload(JSON.parse(raw),job);continue}
    if(fs.existsSync(file))throw Error('FUND_ORPHAN_CACHE')
    if(manifest.attempts.some(a=>a.id===id))throw Error('FUND_NO_RETRY_FOR_SPENT_ATTEMPT')
    if(manifest.attempts.length>=maxCalls)throw Error('FUND_CALL_BUDGET')
    const attempt={id,started_at:new Date().toISOString(),status:'started'};manifest.attempts.push(attempt);save()
    try {
      const {raw,source_url}=await requestPacket(job,token,fetchImpl,maxRawBytes)
      let payload;try{payload=JSON.parse(raw)}catch{throw Error('FUND_JSON_INVALID')}
      const profile=profilePayload(payload,job),gz=zlib.gzipSync(raw)
      if(total+gz.length>=maxGzipBytes)throw Error('FUND_TOTAL_GZIP_LIMIT')
      atomicWrite(file,gz);total+=gz.length
      attempt.status='stored'
      manifest.records.push({id,...job,file:name,source_url,fetched_at:new Date().toISOString(),sha256_raw:sha(raw),sha256_gzip:sha(gz),bytes_raw:raw.length,bytes_gzip:gz.length,profile})
      manifest.complete=plan.jobs.every(j=>manifest.records.some(r=>r.id===`${j.dataset}/${j.stock_id}`));manifest.total_gzip_bytes=total;save()
      console.log(`[fundamental] ${job.stock_id} ${job.dataset} ${profile.first_label}..${profile.last_label}: ${profile.row_count} rows, ${gz.length} gzip bytes, PIT=false`)
    } catch(error) {if(error instanceof ResearchFinMindBlockedError){attempt.status='blocked';attempt.error_code=error.code;save();throw error}attempt.status='failed';attempt.error_code=/^FUND_[A-Z0-9_]+$/.test(error.message)?error.message:'FUND_PROCESSING_FAILED';save();throw Error(attempt.error_code)}
    await pause(intervalMs)
  }
  return manifest
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const plan=makePlan(),probe=process.argv.includes('--probe'),perProbe=process.argv.includes('--per-probe')
  const jobs=probe?plan.jobs.filter(j=>j.stock_id==='2330'&&j.dataset!=='TaiwanStockPER'):perProbe?plan.jobs.filter(j=>j.stock_id==='2330'&&j.dataset==='TaiwanStockPER'):plan.jobs
  console.log(JSON.stringify({mode:process.argv.includes('--collect')?'COLLECT':'PLAN_ONLY',stocks:plan.stocks,requested_jobs:jobs.length,total_jobs:plan.jobs.length,limits:LIMITS,point_in_time:false}))
  if(process.argv.includes('--collect')){
    const manifest=await collectFundamentals({plan,output:path.join(here,'data/fundamentals'),token:process.env.FINMIND_TOKEN,jobs})
    console.log(JSON.stringify({records:manifest.records.length,attempts:manifest.attempts.length,gzip_bytes:manifest.total_gzip_bytes,complete:manifest.complete,point_in_time:false}))
  }
}
