#!/usr/bin/env node
// Historical revenue tables are currently retrievable revisions, not publication-vintage memberships.
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import zlib from 'node:zlib'
import {fileURLToPath} from 'node:url'
import {parse} from 'parse5'

const here = path.dirname(fileURLToPath(import.meta.url))
const MARKETS = {sii: '上市公司', otc: '上櫃公司'}
const NEW_2023_CATEGORIES = new Set(['綠能環保','數位雲端','運動休閒','居家生活'])
export const sha256 = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
export function periodParts(period) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) throw Error(`INVALID_PERIOD ${period}`)
  const [year,month] = period.split('-').map(Number)
  if (year < 2013 || year > 2100) throw Error(`UNSUPPORTED_PERIOD ${period}`)
  return {year,month}
}
export function dateLabel(value) {
  const date = new Date(`${value}T00:00:00Z`)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(+date) || date.toISOString().slice(0,10) !== value) throw Error(`INVALID_DATE ${value}`)
  return `${value}(${['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][date.getUTCDay()]})`
}
export function sourceUrl(period,market,part) {
  const {year,month} = periodParts(period)
  if (!Object.hasOwn(MARKETS,market) || ![0,1].includes(part)) throw Error('INVALID_MARKET_OR_PART')
  return `https://mopsov.twse.com.tw/nas/t21/${market}/t21sc03_${year-1911}_${month}_${part}.html`
}
const children = node => node.childNodes || []
function text(node) {
  if (node.nodeName === '#text') return node.value
  if (['script','style'].includes(node.tagName)) return ''
  return children(node).map(text).join('')
}
const clean = node => text(node).replace(/\s+/g,' ').trim()
function walk(node,visit) {visit(node);for(const child of children(node)) walk(child,visit)}
function numericOrNull(value) {
  if (!/^-?[\d,]+(?:\.\d+)?$/.test(value)) return null
  const n=Number(value.replaceAll(',','')); return Number.isFinite(n)?n:null
}

export function parseMopsRevenue(bytes,{period,market,part}) {
  const url=sourceUrl(period,market,part), {year,month}=periodParts(period)
  const html=new TextDecoder('big5',{fatal:true}).decode(bytes)
  if (/FOR SECURITY REASONS|Access Denied|驗證碼|您的連線過於頻繁/i.test(html)) throw Error('MOPS_SECURITY_RESPONSE')
  const doc=parse(html), allText=clean(doc)
  const expected=`${MARKETS[market]}${year-1911}年${month}月份`
  if(!allText.includes(expected)) throw Error(`MOPS_PERIOD_OR_MARKET ${period} ${market}`)
  const outputDate=allText.match(/出表日期[：:]\s*(\d{2,3})\/(\d{1,2})\/(\d{1,2})/)
  if(!outputDate) throw Error('MOPS_GENERATED_DATE_MISSING')
  const generated=`${Number(outputDate[1])+1911}-${outputDate[2].padStart(2,'0')}-${outputDate[3].padStart(2,'0')}`
  dateLabel(generated)
  const digest=sha256(bytes), rows=[], excluded=[], duplicateRows=[], seen=new Map(), industries=[]
  let industry=null
  // Traversal follows source order. Only direct cells of a row are inspected,
  // so nested outer layout tables cannot duplicate the inner company rows.
  walk(doc,node=>{
    if(node.tagName!=='tr') return
    const cells=children(node).filter(c=>['td','th'].includes(c.tagName))
    const industryCell=cells.find(c=>/^產業別[：:]/.test(clean(c)) && !children(c).some(x=>x.tagName==='table'))
    if(industryCell) {
      industry=clean(industryCell).replace(/^產業別[：:]\s*/,'')
      if(!industry) throw Error('MOPS_EMPTY_INDUSTRY')
      industries.push(industry)
      return
    }
    const values=cells.map(clean), id=values[0] || ''
    if(!/^\d{4,6}$/.test(id)) return
    if(cells.some(c=>{let nested=false;walk(c,n=>{if(n.tagName==='table')nested=true});return nested})) return
    if(!industry) throw Error(`MOPS_UNCLASSIFIED ${id}`)
    if(values.length!==11 || !values[1]) throw Error(`MOPS_COMPANY_ROW_WIDTH ${id} ${values.length}`)
    const row={period,market,part,stock_id:id,name:values[1],industry,source_url:url,source_sha256:digest,
      report_generated_date:generated,report_generated_date_label:dateLabel(generated),
      revenue_current_thousand_ntd:numericOrNull(values[2]),revenue_previous_month_thousand_ntd:numericOrNull(values[3]),
      revenue_previous_year_thousand_ntd:numericOrNull(values[4]),revenue_yoy_pct:numericOrNull(values[6])}
    if(!/^\d{4}$/.test(id) || industry==='存託憑證') {excluded.push({...row,reason:'NOT_FOUR_DIGIT_DOMESTIC_OR_FOREIGN_ORDINARY_SHARE'});return}
    if(seen.has(id)) {
      const prior=seen.get(id)
      if(prior.industry!==industry || prior.name!==row.name || prior.revenue_current_thousand_ntd!==row.revenue_current_thousand_ntd) throw Error(`MOPS_CONFLICTING_DUPLICATE ${id}`)
      duplicateRows.push({stock_id:id,industry,reason:'EXACT_DUPLICATE_SOURCE_ROW'})
      return
    }
    seen.set(id,row);rows.push(row)
  })
  if(!industries.length) throw Error('MOPS_INDUSTRIES_MISSING')
  const newCategoryRows=period<'2023-07'?rows.filter(r=>NEW_2023_CATEGORIES.has(r.industry)):[]
  return {schema_version:1,period,market,part,source_url:url,source_sha256:digest,bytes_raw:bytes.length,
    report_generated_date:generated,report_generated_date_label:dateLabel(generated),
    publication_vintage_verified:false,
    historical_classification_verified:false,
    source_interpretation:'Currently available historical-period revenue table; generation date is not the original publication date. Historical classification must be audited separately.',
    industries:[...new Set(industries)],rows,excluded,duplicate_rows:duplicateRows,
    taxonomy_timing_flags:newCategoryRows.map(r=>({stock_id:r.stock_id,name:r.name,industry:r.industry,reason:'NONEMPTY_POST_2023_07_CATEGORY_IN_EARLIER_REVENUE_PERIOD'}))}
}

export function combinePages(pages) {
  const periods=[...new Set(pages.map(p=>p.period))].sort(), rows=[], seen=new Map(), duplicates=[]
  for(const period of periods) for(const market of Object.keys(MARKETS)) for(const part of [0,1]) {
    if(pages.filter(p=>p.period===period&&p.market===market&&p.part===part).length!==1) throw Error(`MOPS_PAGE_COVERAGE ${period} ${market} ${part}`)
  }
  for(const page of pages) for(const row of page.rows) {
    const key=`${row.period}:${row.stock_id}`, prior=seen.get(key)
    if(prior) {
      if(prior.market!==row.market || prior.industry!==row.industry || prior.name!==row.name || prior.revenue_current_thousand_ntd!==row.revenue_current_thousand_ntd) throw Error(`MOPS_CROSS_PAGE_CONFLICT ${key}`)
      duplicates.push({period:row.period,stock_id:row.stock_id,source_urls:[prior.source_url,row.source_url],reason:'EXACT_DUPLICATE_ACROSS_SOURCE_PAGES'})
      continue
    }
    seen.set(key,row);rows.push(row)
  }
  return {periods,rows,duplicates}
}

async function readPage({period,market,part,output,delayMs,transport=fetch}) {
  const url=sourceUrl(period,market,part), filename=`${market}-${period}-${part}.json.gz`, file=path.join(output,filename)
  if(fs.existsSync(file)) {
    if(fs.lstatSync(file).isSymbolicLink()) throw Error('MOPS_CACHE_SYMLINK')
    const cached=JSON.parse(zlib.gunzipSync(fs.readFileSync(file)))
    const raw=Buffer.from(cached.raw_base64,'base64')
    if(cached.source_url!==url || cached.sha256_raw!==sha256(raw) || cached.bytes_raw!==raw.length || !Number.isFinite(Date.parse(cached.fetched_at))) throw Error(`MOPS_CACHE_IDENTITY ${filename}`)
    return {page:parseMopsRevenue(raw,{period,market,part}),receipt:{file:filename,source_url:url,sha256_raw:sha256(raw),bytes_raw:raw.length,fetched_at:cached.fetched_at},cached:true}
  }
  // No automatic retries or alternate identities after a security response.
  const response=await transport(url,{redirect:'manual',headers:{Accept:'text/html'},signal:AbortSignal.timeout(25000)})
  if(!response.ok) throw Error(`MOPS_HTTP_${response.status} ${period} ${market} ${part}`)
  const raw=Buffer.from(await response.arrayBuffer())
  const page=parseMopsRevenue(raw,{period,market,part})
  const fetchedAt=new Date().toISOString()
  const packet={schema_version:1,source_url:url,encoding:'big5',sha256_raw:sha256(raw),bytes_raw:raw.length,fetched_at:fetchedAt,raw_base64:raw.toString('base64')}
  fs.writeFileSync(file,zlib.gzipSync(Buffer.from(JSON.stringify(packet)),{level:9}),{flag:'wx'})
  await new Promise(resolve=>setTimeout(resolve,delayMs))
  return {page,receipt:{file:filename,source_url:url,sha256_raw:sha256(raw),bytes_raw:raw.length,fetched_at:fetchedAt},cached:false}
}

export async function collectMembership({periods=['2022-11','2023-01'],output=path.join(here,'data','mops'),evidenceFile=path.join(here,'mops-membership-evidence.json.gz'),delayMs=500,transport}={}) {
  if(!Array.isArray(periods)||!periods.length||new Set(periods).size!==periods.length) throw Error('MOPS_PERIODS_EMPTY_OR_DUPLICATED')
  periods.forEach(periodParts)
  if(!(delayMs>=400)) throw Error('MOPS_MINIMUM_DELAY_400MS')
  fs.mkdirSync(output,{recursive:true})
  if(fs.lstatSync(output).isSymbolicLink()) throw Error('MOPS_OUTPUT_SYMLINK')
  const pages=[],receipts=[]
  for(const period of [...periods].sort()) for(const market of Object.keys(MARKETS)) for(const part of [0,1]) {
    const result=await readPage({period,market,part,output,delayMs,transport})
    pages.push(result.page);receipts.push(result.receipt)
    console.log(`[mops] ${period} ${market}/${part} rows=${result.page.rows.length} generated=${result.page.report_generated_date_label} cached=${result.cached}`)
  }
  const combined=combinePages(pages)
  const evidence={schema_version:1,purpose:'Historical classification counterexample probe, not a point-in-time membership authority',
    publication_vintage_verified:false,historical_classification_verified:false,periods:combined.periods,
    page_count:pages.length,row_count:combined.rows.length,source_receipts:receipts,
    rows:combined.rows,duplicate_rows:combined.duplicates,pages:pages.map(({rows,excluded,...p})=>({...p,row_count:rows.length,excluded_rows:excluded})),
    taxonomy_timing_flags:pages.flatMap(p=>p.taxonomy_timing_flags.map(f=>({period:p.period,market:p.market,part:p.part,...f}))),
    limitations:['Revenue period is not the table generation date.','Current availability does not establish original publication-vintage membership.','Post-period classification headings alone are inconclusive; nonempty memberships are preserved as audit evidence.','Excluded non-four-digit depositary receipts are retained separately.','No latest StockInfo fallback.']}
  if(fs.existsSync(evidenceFile)&&fs.lstatSync(evidenceFile).isSymbolicLink()) throw Error('MOPS_EVIDENCE_SYMLINK')
  fs.writeFileSync(evidenceFile,zlib.gzipSync(Buffer.from(JSON.stringify(evidence)),{level:9}))
  console.log(`[mops-finished] ${pages.length} pages, ${combined.rows.length} rows, ${evidence.taxonomy_timing_flags.length} nonempty timing flags; original-vintage status remains unverified`)
  return evidence
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const i=process.argv.indexOf('--periods')
  await collectMembership({periods:i<0?undefined:process.argv[i+1]?.split(',')})
}
