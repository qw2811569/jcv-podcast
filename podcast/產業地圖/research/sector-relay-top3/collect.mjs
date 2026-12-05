#!/usr/bin/env node
// Small immutable official-index source packets. No stock/holdings mutation.
import { researchFetchFor, ResearchFinMindBlockedError, assertResearchFinMindAllowed, isFinMindUrl } from '../../../tools/lib/finmind-research-guard.mjs'
import { inFinMindMaintenance } from '../../../tools/lib/finmind-maintenance.mjs'
const researchFetch = researchFetchFor(import.meta.url)
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import zlib from 'node:zlib'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
export const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
export function dateLabel(value) {
  const date = new Date(`${value}T00:00:00Z`)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(+date) || date.toISOString().slice(0, 10) !== value) throw Error(`INVALID_DATE ${value}`)
  return `${value}(${['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][date.getUTCDay()]})`
}
export async function getPacket(file, url, headers = {}, send = researchFetch) {
  if (fs.existsSync(file)) return { bytes: zlib.gunzipSync(fs.readFileSync(file)), cached: true }
  const finmind = isFinMindUrl(url)
  let last
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      // Match the project's official-data adapter request contract; bare undici
      // requests receive HTTP 428 for some archived dates (e.g. 2022-01-03).
      const planned = new Date()
      if (finmind && inFinMindMaintenance(planned)) assertResearchFinMindAllowed(planned)
      const response = await send(url, {redirect:'manual',headers:{Accept:'application/json','User-Agent':'Mozilla/5.0 (portfolio-dashboard/1.0; TWSE market data adapter)',...headers}, signal: AbortSignal.timeout(20000)})
      if (!response.ok) {
        const error = Error(`HTTP_${response.status}`)
        error.noRetry = [301,302,303,307,308,401,403,404,428].includes(response.status)
        error.retryMs = response.status === 429 ? Math.max(3000, Number(response.headers.get('retry-after') || 0) * 1000) : 1500
        throw error
      }
      const bytes = Buffer.from(await response.arrayBuffer())
      JSON.parse(bytes)
      return {bytes, cached: false}
    } catch (error) {
      last = error
      if (error instanceof ResearchFinMindBlockedError) throw error
      if (error.noRetry) break
      if (attempt < 2) {
        const delay = error.retryMs || 1500 * (attempt + 1)
        const retryAt = new Date(Date.now() + delay)
        // No seven-hour sleep or new retry budget. Leave a non-send receipt
        // rather than wait for a known maintenance-window retry.
        if (finmind && Number.isFinite(+retryAt) && inFinMindMaintenance(retryAt)) assertResearchFinMindAllowed(retryAt)
        await new Promise(resolve => setTimeout(resolve, delay))
      }
    }
  }
  throw Error(`FETCH_FAILED ${new URL(url).hostname}: ${/^HTTP_\d+$/.test(last?.message || '') ? last.message : last?.name}`)
}
export async function collect({start = '2021-11-01', end = '2026-09-08', output = path.join(here, 'data'), cachedTwseOnly = false} = {}) {
  dateLabel(start); dateLabel(end)
  if (end < start) throw Error('DATE_ORDER')
  fs.mkdirSync(output, {recursive: true})
  const records = [], gaps=[]
  async function packet(name, url, validate, headers) {
    const file = path.join(output, `${name}.json.gz`)
    const result = await getPacket(file, url, headers)
    const json = JSON.parse(result.bytes)
    validate(json)
    if (!result.cached) fs.writeFileSync(file, zlib.gzipSync(result.bytes))
    records.push({file: `${name}.json.gz`, source_url: url, sha256_raw: sha(result.bytes), bytes_raw: result.bytes.length})
    return json
  }
  const token = process.env.FINMIND_TOKEN
  const calendarUrl = `https://api.finmindtrade.com/api/v4/data?${new URLSearchParams({dataset:'TaiwanStockTotalReturnIndex',data_id:'TAIEX',start_date:start,end_date:end})}`
  const calendar = await packet(`calendar-${start}-${end}`,calendarUrl,j=>{
    if (j.status !== 200 || !Array.isArray(j.data) || !j.data.length) throw Error('CALENDAR_PAYLOAD')
    if (j.data.some(r => r.stock_id !== 'TAIEX' || r.date < start || r.date > end || !(Number(r.price) > 0))) throw Error('CALENDAR_ROWS')
    if (!j.data.some(r=>r.date===end)) throw Error(`EXPECT_DATE_MISSING ${dateLabel(end)}`)
  }, {Authorization:`Bearer ${token || ''}`})
  const dates = calendar.data.map(r=>r.date).sort()
  if (new Set(dates).size !== dates.length) throw Error('CALENDAR_DUPLICATE')
  console.log(`[calendar] ${dateLabel(dates[0])}..${dateLabel(dates.at(-1))} ${dates.length} sessions`)
  // One rate-limited worker; ~20 KB per day, not the all-stock multi-MB endpoint.
  let cursor = 0
  async function worker() {
    while (cursor < dates.length) {
      const i = cursor++, date = dates[i]
      const compact = date.replaceAll('-', '')
      const url = `https://www.twse.com.tw/rwd/zh/afterTrading/MI_INDEX?date=${compact}&type=IND&response=json`
      const wasCached=fs.existsSync(path.join(output,`twse-${date}.json.gz`))
      if(cachedTwseOnly && !wasCached) {gaps.push({market:'twse',date,date_label:dateLabel(date),reason:'NETWORK_DISABLED_AFTER_OFFICIAL_SECURITY_RESPONSE'});continue}
      await packet(`twse-${date}`,url,j=>{
        if (j.date !== compact || j.stat !== 'OK') throw Error(`TWSE_DATE_OR_STATUS ${dateLabel(date)}`)
        const table=j.tables?.find(t=>t.title==='報酬指數(臺灣證券交易所)')
        if (!table?.data?.length || !table.fields?.includes('收盤指數')) throw Error(`TWSE_TABLE ${dateLabel(date)}`)
      })
      if (i % 100 === 0 || i === dates.length - 1) console.log(`[twse] ${i+1}/${dates.length} ${dateLabel(date)}`)
      if (!wasCached) await new Promise(resolve=>setTimeout(resolve,400))
    }
  }
  await worker()
  const months=[...new Set(dates.map(d=>d.slice(0,7)))]
  for (const month of months) {
    const date=`${month}-01`, compact=date.replaceAll('-','')
    const url=`https://www.tpex.org.tw/www/zh-tw/indexInfo/idxsm?date=${date.replaceAll('-','/')}&response=json`
    await packet(`tpex-${month}`,url,j=>{
      if (j.date !== compact || String(j.stat).toLowerCase()!=='ok') throw Error(`TPEX_DATE_OR_STATUS ${dateLabel(date)}`)
      if (!j.tables?.some(t=>t.title==='上櫃各產業類報酬指數' && t.data?.length)) throw Error(`TPEX_TABLE ${month}`)
    })
    console.log(`[tpex] ${month}`)
  }
  records.sort((a,b)=>a.file.localeCompare(b.file))
  const manifest={schema_version:1, purpose:'official-broad-sector-baseline-not-six-chain-validation',start_date:start,end_date:end,start_label:dateLabel(start),end_label:dateLabel(end),calendar_dates:dates,records,gaps}
  fs.writeFileSync(path.join(output,'manifest.json'),JSON.stringify(manifest,null,2)+'\n')
  console.log(`[collection-finished] ${records.length} verified packets; ${gaps.length} explicit source gaps; small compressed raw sources preserved`)
  return manifest
}
if (process.argv[1] && path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const arg = name => {const i=process.argv.indexOf(name);return i<0?undefined:process.argv[i+1]}
  await collect({start:arg('--start'),end:arg('--end'),output:arg('--output'),cachedTwseOnly:process.argv.includes('--cached-twse-only')})
}
