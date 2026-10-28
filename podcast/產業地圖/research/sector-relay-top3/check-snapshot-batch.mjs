#!/usr/bin/env node
// A bounded consistency check, not proof of a provider-issued data vintage.
import { researchFetchFor } from '../../../tools/lib/finmind-research-guard.mjs'
const researchFetch = researchFetchFor(import.meta.url)
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const data = path.join(here, 'data')
const hash = b => crypto.createHash('sha256').update(b).digest('hex')
const manifest = JSON.parse(fs.readFileSync(path.join(data, 'stock-snapshots-manifest.json')))
if (!manifest.complete || manifest.records.length !== 93) throw Error('SNAPSHOT_BATCH_INCOMPLETE')
const records = [...manifest.records].sort((a,b) => a.date.localeCompare(b.date))
const stocks = ['2330', '2383', '1519']
const expected = new Map(stocks.map(id => [id, new Map()]))
for (const entry of records) {
  const compressed = fs.readFileSync(path.join(data, entry.file))
  const bytes = zlib.gunzipSync(compressed)
  if (hash(bytes) !== entry.sha256_raw || hash(compressed) !== entry.sha256_gzip) throw Error('BATCH_HASH_MISMATCH')
  const rows = JSON.parse(bytes).data
  for (const id of stocks) {
    const matches = rows.filter(r => r.stock_id === id && r.date === entry.date)
    if (matches.length !== 1) throw Error('BATCH_STOCK_DATE_MISSING_OR_DUPLICATE')
    expected.get(id).set(entry.date, matches[0].close)
  }
}
const directory = path.join(data, 'batch-check')
fs.mkdirSync(directory, {recursive: true})
const results = []
for (const id of stocks) {
  const query = {dataset:'TaiwanStockPriceAdj', data_id:id, start_date:records[0].date, end_date:records.at(-1).date}
  const source = `https://api.finmindtrade.com/api/v4/data?${new URLSearchParams(query)}`
  const file = path.join(directory, `${id}.json.gz`)
  const metaFile = path.join(directory, `${id}.meta.json`)
  let raw, meta
  if (fs.existsSync(file) && fs.existsSync(metaFile)) {
    raw = zlib.gunzipSync(fs.readFileSync(file))
    meta = JSON.parse(fs.readFileSync(metaFile))
    if (meta.sha256_raw !== hash(raw) || meta.source_url !== source) throw Error('BATCH_CHECK_CACHE_MISMATCH')
  } else {
    if (fs.existsSync(file) || fs.existsSync(metaFile)) throw Error('BATCH_CHECK_ORPHAN')
    if (!process.argv.includes('--collect')) throw Error('BATCH_CHECK_SOURCE_MISSING_USE_COLLECT')
    if (!process.env.FINMIND_TOKEN) throw Error('FINMIND_TOKEN_REQUIRED')
    const r = await researchFetch(source, {redirect:'error', headers:{Authorization:`Bearer ${process.env.FINMIND_TOKEN}`},signal:AbortSignal.timeout(20000)})
    if (!r.ok) throw Error(`BATCH_CHECK_HTTP_${r.status}`)
    const chunks = []; let length = 0
    for await (const chunk of r.body) {
      length += chunk.length
      if (length > 2 * 1024 * 1024) throw Error('BATCH_CHECK_SIZE_LIMIT')
      chunks.push(Buffer.from(chunk))
    }
    raw = Buffer.concat(chunks)
    meta = {query,source_url:source,fetched_at:new Date().toISOString(),sha256_raw:hash(raw)}
  }
  const payload = JSON.parse(raw)
  if (payload.status !== 200 || !Array.isArray(payload.data) || !payload.data.length) throw Error('BATCH_CHECK_PAYLOAD_INVALID')
  const seen = new Map()
  for (const row of payload.data) {
    if (row.stock_id !== id || row.date < query.start_date || row.date > query.end_date || seen.has(row.date)) throw Error('BATCH_CHECK_ID_DATE_INVALID')
    seen.set(row.date,row.close)
  }
  const discrepancies = [...expected.get(id)].filter(([date,close]) => seen.get(date) !== close)
  if (discrepancies.length) throw Error(`BATCH_CHECK_PRICE_CHANGED_${id}_${discrepancies.length}`)
  if (!fs.existsSync(file)) {
    fs.writeFileSync(file,zlib.gzipSync(raw),{flag:'wx',mode:0o600})
    fs.writeFileSync(metaFile,JSON.stringify(meta,null,2)+'\n',{flag:'wx',mode:0o600})
  }
  results.push({stock_id:id,checked_endpoints:expected.get(id).size,discrepancies:0,source_sha256:meta.sha256_raw,fetched_at:meta.fetched_at})
}
const retrieval = records.map(x=>x.fetched_at).sort()
const report = {schema_version:1,status:'CONSISTENT_SAMPLED_ENDPOINTS',snapshot_manifest_sha256:hash(fs.readFileSync(path.join(data,'stock-snapshots-manifest.json'))),
  snapshots:records.length,retrieval_first:retrieval[0],retrieval_last:retrieval.at(-1),provider_vintage_id:null,
  limitation:'Three sampled stocks agree across sparse and range endpoints. Retrieval times differ; this does not certify the provider vintage, all securities, historical classification or publication-time values.',results}
fs.writeFileSync(path.join(directory,'receipt.json'),JSON.stringify(report,null,2)+'\n')
console.log(JSON.stringify(report))
