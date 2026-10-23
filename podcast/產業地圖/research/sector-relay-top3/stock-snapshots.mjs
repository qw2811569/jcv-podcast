#!/usr/bin/env node
// Sparse adjusted-price evidence only. A price response never certifies a historical sector universe.
import { researchFetchFor, ResearchFinMindBlockedError } from '../../../tools/lib/finmind-research-guard.mjs'
const researchFetch = researchFetchFor(import.meta.url)
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const endpoint = 'https://api.finmindtrade.com/api/v4/data'
export const digest = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
export const LIMITATION = 'Price snapshots do not certify historical membership. Current StockInfo and restated historical-month MOPS classifications are not point-in-time universes.'
export function dateLabel(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw Error('INVALID_DATE')
  const d = new Date(`${value}T00:00:00Z`)
  if (!Number.isFinite(+d) || d.toISOString().slice(0, 10) !== value) throw Error('INVALID_DATE')
  return `${value}(${['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][d.getUTCDay()]})`
}
export function buildSnapshotPlan(spec, calendar, now = new Date()) {
  if (!Array.isArray(calendar) || !calendar.length) throw Error('EMPTY_CALENDAR')
  calendar.forEach(dateLabel)
  if (calendar.some((d,i) => i > 0 && calendar[i-1] >= d)) throw Error('CALENDAR_ORDER_OR_DUPLICATE')
  for (const key of ['checkpoint_step_sessions','signal_sessions','primary_horizon_sessions','diagnostic_horizon_sessions']) {
    if (!Number.isSafeInteger(spec[key]) || spec[key] < 1) throw Error(`INVALID_SPEC_${key}`)
  }
  dateLabel(spec.evaluation_start); dateLabel(spec.end_date)
  const today = new Intl.DateTimeFormat('en-CA', {timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).format(now)
  if (spec.end_date > today || calendar.at(-1) !== spec.end_date) throw Error('CALENDAR_CUTOFF')
  const first = calendar.indexOf(spec.evaluation_start)
  if (first < spec.signal_sessions) throw Error('EVALUATION_START_OR_LOOKBACK')
  const dates = new Set(), checkpoints = []
  for (let i=first; i<calendar.length; i+=spec.checkpoint_step_sessions) {
    const indices = {signal_start:i-spec.signal_sessions,signal_end:i,entry:i+1,
      diagnostic_endpoint:i+1+spec.diagnostic_horizon_sessions,primary_endpoint:i+1+spec.primary_horizon_sessions}
    const row = {signal_date:calendar[i],signal_label:dateLabel(calendar[i]),dates:{},pending:[]}
    for (const [role, index] of Object.entries(indices)) {
      if (index >= calendar.length) { row.pending.push(role); continue }
      row.dates[role] = calendar[index]; dates.add(calendar[index])
    }
    checkpoints.push(row)
  }
  return {schema_version:1,dataset:'TaiwanStockPriceAdj',limitation:LIMITATION,
    spec_sha256:digest(JSON.stringify(spec)),calendar_sha256:digest(JSON.stringify(calendar)),
    cutoff:spec.end_date,cutoff_label:dateLabel(spec.end_date),checkpoints,
    dates:[...dates].sort(),unique_date_count:dates.size}
}
export function validateSnapshot(payload, expectedDate, calendar) {
  dateLabel(expectedDate)
  if (!calendar.includes(expectedDate)) throw Error('NOT_A_CALENDAR_SESSION')
  if (payload?.status !== 200 || !Array.isArray(payload.data) || !payload.data.length) throw Error('INVALID_PRICE_PAYLOAD')
  const seen = new Set(); let unavailable=0,zeroVolume=0
  for (const row of payload.data) {
    if (row?.date !== expectedDate) throw Error(`WRONG_DATE ${dateLabel(expectedDate)}`)
    if (typeof row.stock_id !== 'string' || !row.stock_id.trim() || row.stock_id !== row.stock_id.trim()) throw Error('INVALID_STOCK_ID')
    if (seen.has(row.stock_id)) throw Error('DUPLICATE_STOCK_DATE')
    seen.add(row.stock_id)
    if (typeof row.close !== 'number' || !Number.isFinite(row.close) || row.close <= 0) unavailable++
    if (typeof row.Trading_Volume === 'number' && row.Trading_Volume === 0) zeroVolume++
  }
  if (unavailable === payload.data.length) throw Error('NO_USABLE_PRICES')
  return {date:expectedDate,date_label:dateLabel(expectedDate),row_count:payload.data.length,
    usable_close_count:payload.data.length-unavailable,unusable_close_count:unavailable,zero_volume_count:zeroVolume,
    universe_completeness:'NOT_CERTIFIED_BY_PRICE_RESPONSE',retains_nonordinary_securities:true}
}
function atomicWrite(file, bytes) {
  const temporary = `${file}.tmp-${process.pid}-${crypto.randomBytes(4).toString('hex')}`
  try { fs.writeFileSync(temporary,bytes,{flag:'wx',mode:0o600}); fs.renameSync(temporary,file) }
  finally { if(fs.existsSync(temporary))fs.unlinkSync(temporary) }
}
async function requestSnapshot(date, token, fetchImpl, maxBytes) {
  const sourceUrl = `${endpoint}?${new URLSearchParams({dataset:'TaiwanStockPriceAdj',start_date:date})}`
  let response
  try { response = await researchFetch(sourceUrl,{headers:{Authorization:`Bearer ${token}`},signal:AbortSignal.timeout(20000)},fetchImpl) }
  catch (error) { if (error instanceof ResearchFinMindBlockedError) throw error; throw Error('PRICE_TRANSPORT_FAILED') }
  if (!response.ok) throw Error(`PRICE_HTTP_${response.status}`)
  let size=0; const chunks=[]
  try {
    for await(const chunk of response.body) {
      size+=chunk.length
      if(size>maxBytes)throw Error('PRICE_SIZE_LIMIT')
      chunks.push(Buffer.from(chunk))
    }
  } catch (e) { throw Error(e.message==='PRICE_SIZE_LIMIT' ? e.message : 'PRICE_BODY_FAILED') }
  return {raw:Buffer.concat(chunks),sourceUrl}
}
export async function collectSnapshots({plan,calendar,output,token,dates=plan.dates,
  fetchImpl=fetch,pause=ms=>new Promise(r=>setTimeout(r,ms)),intervalMs=800,maxDates=150,maxBytes=8*1024*1024}={}) {
  if(!token || typeof token!=='string')throw Error('FINMIND_TOKEN_REQUIRED')
  if(!Number.isSafeInteger(maxDates)||maxDates<1||!Array.isArray(dates)||dates.length>maxDates)throw Error('DATE_BUDGET_EXCEEDED')
  if(new Set(dates).size!==dates.length || dates.some(d=>!plan.dates.includes(d)||!calendar.includes(d)||d>plan.cutoff))throw Error('DATE_OUTSIDE_PLAN')
  fs.mkdirSync(output,{recursive:true})
  const manifestFile=path.join(output,'stock-snapshots-manifest.json')
  const old=fs.existsSync(manifestFile)?JSON.parse(fs.readFileSync(manifestFile)):null
  if(old && (old.spec_sha256!==plan.spec_sha256 || old.calendar_sha256!==plan.calendar_sha256))throw Error('SOURCE_PLAN_CHANGED')
  const manifest=old ?? {schema_version:1,source:endpoint,dataset:plan.dataset,spec_sha256:plan.spec_sha256,
    calendar_sha256:plan.calendar_sha256,cutoff:plan.cutoff,limitation:LIMITATION,records:[],complete:false}
  for(const date of dates) {
    const name=`stock-price-adj-${date}.json.gz`, file=path.join(output,name)
    const prior=manifest.records.find(x=>x.date===date)
    if(prior) {
      if(!fs.existsSync(file))throw Error('CACHED_FILE_MISSING')
      const compressed=fs.readFileSync(file),raw=zlib.gunzipSync(compressed)
      if(digest(raw)!==prior.sha256_raw || digest(compressed)!==prior.sha256_gzip)throw Error('CACHED_HASH_MISMATCH')
      validateSnapshot(JSON.parse(raw),date,calendar)
      continue
    }
    if(fs.existsSync(file))throw Error('ORPHAN_CACHE_REQUIRES_REVIEW')
    const {raw,sourceUrl}=await requestSnapshot(date,token,fetchImpl,maxBytes)
    let payload
    try {payload=JSON.parse(raw)} catch {throw Error('PRICE_JSON_INVALID')}
    const quality=validateSnapshot(payload,date,calendar), compressed=zlib.gzipSync(raw)
    atomicWrite(file,compressed)
    manifest.records.push({...quality,file:name,source_url:sourceUrl,fetched_at:new Date().toISOString(),
      sha256_raw:digest(raw),sha256_gzip:digest(compressed),bytes_raw:raw.length,bytes_gzip:compressed.length})
    manifest.records.sort((a,b)=>a.date.localeCompare(b.date))
    manifest.complete=plan.dates.every(d=>manifest.records.some(r=>r.date===d))
    atomicWrite(manifestFile,JSON.stringify(manifest,null,2)+'\n')
    console.log(`[stock-snapshot] ${dateLabel(date)} ${quality.row_count} rows; ${compressed.length} gzip bytes`)
    await pause(intervalMs)
  }
  return manifest
}
if(process.argv[1] && path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const value=name=>{const i=process.argv.indexOf(name);return i<0?undefined:process.argv[i+1]}
  const dataDir=value('--data-dir')??path.join(here,'data')
  const spec=JSON.parse(fs.readFileSync(value('--spec')??path.join(here,'spec.json')))
  const source=JSON.parse(fs.readFileSync(path.join(dataDir,'manifest.json')))
  const calendar=source.calendar_dates,plan=buildSnapshotPlan(spec,calendar)
  const dates=value('--date')?[value('--date')]:plan.dates
  console.log(JSON.stringify({mode:process.argv.includes('--collect')?'COLLECT':'PLAN_ONLY',
    checkpoint_count:plan.checkpoints.length,planned_dates:plan.unique_date_count,requested_dates:dates.length,
    earliest_label:dateLabel(plan.dates[0]),latest_label:dateLabel(plan.dates.at(-1)),limitation:LIMITATION}))
  if(process.argv.includes('--collect'))await collectSnapshots({plan,calendar,output:dataDir,token:process.env.FINMIND_TOKEN,dates})
}
