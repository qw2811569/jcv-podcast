#!/usr/bin/env node
// Lagged, restated company-level background. Never a publication-vintage claim.
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { dateLabel } from './stock-snapshots.mjs'
import { loadStudy } from './six-chain-run.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const sha = b => crypto.createHash('sha256').update(b).digest('hex')
const finite = x => typeof x === 'number' && Number.isFinite(x)
const read = file => JSON.parse(fs.readFileSync(file))
const unknown = (reason, extra={}) => ({value:null,label:'unknown',reason,...extra})
const statuses = new Set(['confirmed_hit','confirmed_miss','ambiguous','unresolved','pending','ineligible'])
const PB_WINDOW=252,PB_MINIMUM=120
const PB_PERCENTILE_CONTRACT=`歷史值嚴格小於當期值的個數 / 歷史有效個數；比較對象為當期之前的 ${PB_WINDOW} 個有效觀察，至少 ${PB_MINIMUM} 個才成立，當期不進分母`
export const median = values => {
  if (!values.length || values.some(x=>!finite(x))) return null
  const a=[...values].sort((x,y)=>x-y),m=Math.floor(a.length/2)
  return a.length%2 ? a[m] : (a[m-1]+a[m])/2
}
export function addDays(iso, days) {
  dateLabel(iso)
  const d=new Date(`${iso}T00:00:00Z`); d.setUTCDate(d.getUTCDate()+days)
  return d.toISOString().slice(0,10)
}
function shiftMonth(month, offset) {
  dateLabel(`${month}-01`)
  const d=new Date(`${month}-01T00:00:00Z`);d.setUTCMonth(d.getUTCMonth()+offset)
  return d.toISOString().slice(0,7)
}
function monthEnd(month) {return addDays(`${shiftMonth(month,1)}-01`,-1)}
export function latestPeriod(asOf, lag, quarterly=false) {
  dateLabel(asOf)
  if (!Number.isInteger(lag)||lag<0)throw Error('INVALID_AVAILABILITY_LAG')
  for (let offset=0;offset<36;offset++) {
    const month=shiftMonth(asOf.slice(0,7),-offset)
    if(quarterly && !['03','06','09','12'].includes(month.slice(5)))continue
    const end=monthEnd(month),available=addDays(end,lag)
    if(available<=asOf)return {period:quarterly?end:month,available_on:available}
  }
  throw Error('AVAILABILITY_PERIOD_NOT_FOUND')
}
export function demandAt(company,asOf,lag=45) {
  const latest=latestPeriod(asOf,lag)
  const sum=offset=>{
    const values=[0,1,2].map(j=>company.months.get(shiftMonth(latest.period,offset-j)))
    return values.every(x=>finite(x)&&x>=0) ? values.reduce((a,b)=>a+b,0) : null
  }
  const now=sum(0),prior=sum(-3),base=sum(-12),priorBase=sum(-15)
  if([now,prior,base,priorBase].some(x=>x===null)||base<=0||priorBase<=0)return unknown('MISSING_MONTH_OR_NONPOSITIVE_BASE',latest)
  const currentYoY=now/base-1,previousYoY=prior/priorBase-1,value=currentYoY-previousYoY
  return {value,label:value>0?'accelerating':'not_accelerating',...latest,current_3m_yoy:currentYoY,previous_3m_yoy:previousYoY}
}
export function inventoryAt(company,asOf,lag=120) {
  const latest=latestPeriod(asOf,lag,true),previous=`${Number(latest.period.slice(0,4))-1}${latest.period.slice(4)}`
  if(!company.quarterly_grain_supported)return unknown('QUARTERLY_GRAIN_UNVERIFIED',{...latest,comparison_period:previous})
  const inv=company.inventory.get(latest.period),rev=company.revenue.get(latest.period)
  const priorInv=company.inventory.get(previous),priorRev=company.revenue.get(previous)
  if(![inv,rev,priorInv,priorRev].every(finite)||inv<0||priorInv<0||rev<=0||priorRev<=0)return unknown('MISSING_QUARTER_OR_NONPOSITIVE_REVENUE',{...latest,comparison_period:previous})
  const density=inv/rev,priorDensity=priorInv/priorRev,value=density-priorDensity
  return {value,label:value<0?'improving':'not_improving',...latest,comparison_period:previous,density,previous_density:priorDensity,
    grain_evidence:'EMPIRICAL_SINGLE_QUARTER_WITH_RECONCILIATION_GAPS',unit:'inventory / single-quarter revenue; not inventory days'}
}
export const valuationLabel = x => x<=1/3?'low':x<=2/3?'middle':'high'
export function valuationAt(company,asOf,window=PB_WINDOW,minimum=PB_MINIMUM) {
  dateLabel(asOf)
  const blockedAt=date=>(company.quality_overrides??[]).find(r=>r.field==='PBR'&&date>=r.from&&(r.through===null||date<=r.through))
  const blocked=blockedAt(asOf)
  if(blocked)return unknown(blocked.reason,{period:asOf,evidence:blocked.evidence})
  const current=company.pb.get(asOf)
  if(!finite(current)||current<=0)return unknown('NO_POSITIVE_PB_ON_EXACT_DATE',{period:asOf})
  const history=[...company.pb].filter(([d,v])=>d<asOf&&finite(v)&&v>0&&!blockedAt(d)).sort(([a],[b])=>a.localeCompare(b)).slice(-window)
  if(history.length<minimum)return unknown('INSUFFICIENT_PRIOR_PB',{period:asOf,valid_observations:history.length})
  const below=history.filter(([,v])=>v<current).length,value=below/history.length
  return {value,label:valuationLabel(value),period:asOf,pb:current,valid_observations:history.length,
    historical_start:history[0][0],historical_end:history.at(-1)[0],strictly_below:below}
}
export function groupContext(basket,companies,asOf,technical,config) {
  const members=basket.members.map(id=>{
    const c=companies.get(id)
    if(!c)throw Error(`MISSING_FUNDAMENTAL_COMPANY_${id}`)
    return {stock_id:id,demand:demandAt(c,asOf,config.monthly_lag_days),inventory:inventoryAt(c,asOf,config.quarterly_lag_days),valuation:valuationAt(c,asOf)}
  })
  const features={}
  for(const field of ['demand','inventory','valuation']) {
    const value=median(members.map(m=>m[field].value))
    features[field]={value,label:value===null?'unknown':field==='demand'?(value>0?'accelerating':'not_accelerating'):field==='inventory'?(value<0?'improving':'not_improving'):valuationLabel(value),
      periods:[...new Set(members.map(m=>m[field].period))].sort(),available_members:members.filter(m=>m[field].value!==null).length,total_members:members.length}
  }
  const tech={trend:technical?.trend??'unknown',volatility:technical?.volatility??technical?.vol??'unknown'}
  const known=['up','down'].includes(tech.trend)&&['low','high'].includes(tech.volatility)&&Object.values(features).every(v=>v.value!==null)
  return {basket_id:basket.basket_id,as_of:asOf,as_of_label:dateLabel(asOf),known,
    signature:known?[tech.trend,tech.volatility,...Object.values(features).map(f=>f.label)].join('|'):null,
    technical_regime:tech,features,members,supply_bottleneck:'UNKNOWN',market_expectations:'UNKNOWN',point_in_time:false}
}
export function outcomeStats(rows) {
  const counts={}
  for(const row of rows) {
    if(!statuses.has(row.status))throw Error('UNKNOWN_OUTCOME_STATUS')
    if(['confirmed_hit','confirmed_miss','ambiguous'].includes(row.status) ? !finite(row.mean_return_pct) : row.mean_return_pct!==null)throw Error('OUTCOME_RETURN_STATUS_MISMATCH')
    counts[row.status]=(counts[row.status]??0)+1
  }
  const hit=counts.confirmed_hit??0,miss=counts.confirmed_miss??0,unresolved=(counts.unresolved??0)+(counts.ambiguous??0)
  const mature=hit+miss+unresolved
  const returns=rows.map(r=>r.mean_return_pct).filter(finite)
  return {rows:rows.length,status_counts:counts,confirmed_hit:hit,confirmed_miss:miss,mature_eligible:mature,unresolved,
    descriptive_hit_fraction_bounds:mature?[hit/mature,(hit+unresolved)/mature]:null,
    mean_return_pct:returns.length?returns.reduce((a,b)=>a+b,0)/returns.length:null,median_return_pct:median(returns)}
}
export function loadFundamentals(directory=path.join(here,'data/fundamentals')) {
  const file=path.join(directory,'manifest.json'),manifestBytes=fs.readFileSync(file),manifest=JSON.parse(manifestBytes)
  if(!manifest.complete||manifest.records.length!==44)throw Error('FUNDAMENTAL_SOURCE_INCOMPLETE')
  const grain=read(path.join(directory,'grain-check.json'))
  if(grain.manifest_sha256!==sha(manifestBytes))throw Error('GRAIN_MANIFEST_CHANGED')
  const companies=new Map()
  for(const record of manifest.records) {
    const compressed=fs.readFileSync(path.join(directory,record.file)),raw=zlib.gunzipSync(compressed)
    if(sha(raw)!==record.sha256_raw||sha(compressed)!==record.sha256_gzip)throw Error('FUNDAMENTAL_HASH_MISMATCH')
    const rows=JSON.parse(raw).data
    if(!Array.isArray(rows)||rows.some(r=>r.stock_id!==record.stock_id))throw Error('FUNDAMENTAL_ID_MISMATCH')
    if(!companies.has(record.stock_id)) {
      const evidence=grain.companies.find(c=>c.stock_id===record.stock_id)
      companies.set(record.stock_id,{months:new Map(),inventory:new Map(),revenue:new Map(),pb:new Map(),
        quarterly_grain_supported:evidence?.grain_assessment==='ALL_NON_Q1_ROWS_EMPIRICALLY_SINGLE_QUARTER_NOT_YTD'})
    }
    const company=companies.get(record.stock_id)
    for(const row of rows) {
      let map,key,value
      if(record.dataset==='TaiwanStockMonthRevenue'){map=company.months;key=`${row.revenue_year}-${String(row.revenue_month).padStart(2,'0')}`;value=row.revenue;dateLabel(`${key}-01`)}
      else if(record.dataset==='TaiwanStockPER'){map=company.pb;key=row.date;value=row.PBR;dateLabel(key)}
      else if(record.dataset==='TaiwanStockBalanceSheet'&&row.type==='Inventories'){map=company.inventory;key=row.date;value=row.value;dateLabel(key)}
      else if(record.dataset==='TaiwanStockFinancialStatements'&&row.type==='Revenue'){map=company.revenue;key=row.date;value=row.value;dateLabel(key)}
      else continue
      if(map.has(key))throw Error('DUPLICATE_FUNDAMENTAL_KEY')
      map.set(key,value)
    }
  }
  return {companies,manifest_sha256:sha(manifestBytes),grain_sha256:sha(fs.readFileSync(path.join(directory,'grain-check.json')))}
}
export function validateSpec(spec,bytes,lock) {
  if(sha(bytes)!==lock.trim().split(/\s+/)[0])throw Error('SIX_CHAIN_SPEC_HASH_MISMATCH')
  if(spec.study_id!=='six-chain-teaching-basket-exploratory-v1'||spec.pit_claimed!==false||spec.user_target_validated!==false||spec.fundamental_context.monthly_lag_days!==45||spec.fundamental_context.quarterly_lag_days!==120||spec.calendar.cutoff!=='2026-09-08')throw Error('FUNDAMENTAL_SPEC_DRIFT')
  // Keep the original frozen JSON byte-identical. Reject a re-hashed prose contract drift too.
  if(spec.fundamental_context.valuation?.percentile!==PB_PERCENTILE_CONTRACT)throw Error('PB_WINDOW_CONTRACT_DRIFT')
}
export function buildContext({spec,companies,checkpoints,basketRows,currentTechnical}) {
  const baskets=spec.teaching_baskets.included,config=spec.fundamental_context
  const current=baskets.map(b=>groupContext(b,companies,spec.calendar.cutoff,currentTechnical,config))
  const expected=checkpoints.length*baskets.length*2
  if(basketRows.length!==expected)throw Error('SIX_CHAIN_ROW_COVERAGE')
  const index=new Map()
  outcomeStats(basketRows)
  for(const r of basketRows) {
    const key=`${r.basket_id}|${r.signal_date}|${r.horizon_sessions}`
    if(index.has(key))throw Error('DUPLICATE_BASKET_RESULT')
    index.set(key,r)
  }
  const historical=[],matches=[]
  for(const [ordinal,cp] of checkpoints.entries())for(const basket of baskets) {
    const row=index.get(`${basket.basket_id}|${cp.signal_date}|60`)
    const diagnostic=index.get(`${basket.basket_id}|${cp.signal_date}|20`)
    if(!row||!diagnostic)throw Error('BASKET_RESULT_MISSING')
    if(JSON.stringify(row.technical_regime)!==JSON.stringify(diagnostic.technical_regime))throw Error('HORIZON_TECHNICAL_MISMATCH')
    const context=groupContext(basket,companies,cp.signal_date,row.technical_regime,config)
    historical.push({...context,checkpoint_index:ordinal})
  }
  for(const now of current)for(const horizon of [60,20])for(const view of ['all_updates','nonoverlap']) {
    const contexts=historical.filter(r=>r.basket_id===now.basket_id&&(view==='all_updates'||r.checkpoint_index%Math.ceil(horizon/20)===0))
    const matched=contexts.filter(r=>now.known&&r.known&&r.signature===now.signature)
    const rows=matched.map(r=>index.get(`${r.basket_id}|${r.as_of}|${horizon}`))
    matches.push({basket_id:now.basket_id,horizon_sessions:horizon,view,current_background_known:now.known,
      current_signature:now.signature,candidate_checkpoints:contexts.length,known_background_checkpoints:contexts.filter(r=>r.known).length,
      matched_checkpoints:matched.length,signal_dates:matched.map(r=>dateLabel(r.as_of)),...outcomeStats(rows)})
  }
  return {schema_version:1,study_id:spec.study_id,conclusion_class:'EXPLORATORY_LAGGED_RESTATED_BACKGROUND',point_in_time:false,
    six_chain_full_market_validated:false,expectation_or_supply_matching_validated:false,as_of:spec.calendar.cutoff,
    availability_assumptions:{month_end_plus_days:45,quarter_end_plus_days:120},current,historical,matches}
}
export function renderContext(report) {
  const labels={'ai-server':'AI伺服器樣本','advanced-packaging':'封裝樣本','pcb-ccl':'CCL樣本','heavy-electrical':'重電樣本'}
  const demand={accelerating:'加速',not_accelerating:'未加速',unknown:'未知'},inventory={improving:'改善',not_improving:'未改善',unknown:'未知'},valuation={low:'低位',middle:'中位',high:'高位',unknown:'未知'}
  const matched=report.matches.filter(r=>r.horizon_sessions===60)
  return `# 相似背景：把營收、庫存與估值接回60日結果\n\n資料截點 ${dateLabel(report.as_of)}。比較四組教材台股樣本；分類、財務值均為回溯修訂資料，這是探索研究。\n\n月營收採月底後45日、季報採季末後120日的可得性假設，**不是實際公告版本**。庫存是「存貨／單季營收」；估值只看提供者PB相對自身過去位置，不能據此判定所有利多是否反映。供給瓶頸與市場原先預期尚未量化匹配。\n\n## 截點背景\n\n| 教材樣本 | 最近3月營收年增加速 | 庫存密度 | 自身歷史PB位置 | 營收期／季報期 |\n| --- | --- | --- | --- | --- |\n${report.current.map(c=>`| ${labels[c.basket_id]} | ${demand[c.features.demand.label]} | ${inventory[c.features.inventory.label]} | ${valuation[c.features.valuation.label]} | ${c.features.demand.periods.join('、')}／${c.features.inventory.periods.join('、')} |`).join('\n')}\n\n## 60日：技術兩軸＋上述三項背景皆相符\n\n| 樣本 | 視角 | 相符／可檢查時點 | 已確認進前三／未進 | 排名未決／未到期／不合格 |\n| --- | --- | ---: | ---: | ---: |\n${matched.map(m=>`| ${labels[m.basket_id]} | ${m.view==='all_updates'?'全部更新（重疊）':'非重疊窗'} | ${m.current_background_known?`${m.matched_checkpoints}／${m.candidate_checkpoints}`:'目前資料待核，停用'} | ${m.confirmed_hit}／${m.confirmed_miss} | ${m.unresolved}／${m.status_counts.pending??0}／${m.status_counts.ineligible??0} |`).join('\n')}\n\n上表只核對這批來源分類籃的保守排名，非全台股精確前三。少量或零筆相似案例，不能換算可靠成功率；不放寬條件湊樣本。非重疊也不等於獨立。20日診斷、逐公司原值、各歷史時點與排名界保留於JSON。\n\n本表是固定樣本在相似財務背景的結果，沒有證明語意策略能提前選中它們。已有歷史文字證據見 [六鏈歷史來源](../fundamental-history-inventory.md)；那些來源目前是研究材料，未偷換成完整逐期預測。\n`
}
export async function main() {
  const specFile=path.join(here,'six-chain-spec.json'),specBytes=fs.readFileSync(specFile),spec=JSON.parse(specBytes)
  validateSpec(spec,specBytes,fs.readFileSync(path.join(here,'six-chain-spec.sha256'),'utf8'))
  const {companies,...provenance}=loadFundamentals()
  const qualityBytes=fs.readFileSync(path.join(here,'data-quality-overrides.json')),quality=JSON.parse(qualityBytes)
  for(const rule of quality.overrides) {
    dateLabel(rule.from);if(rule.through!==null)dateLabel(rule.through)
    if(rule.field!=='PBR'||!companies.has(rule.stock_id))throw Error('UNKNOWN_QUALITY_OVERRIDE_TARGET')
    const company=companies.get(rule.stock_id)
    company.quality_overrides=[...(company.quality_overrides??[]),rule]
  }
  const {checkpoints}=loadStudy()
  const rowsFile=path.join(here,'results/six-chain-rows.jsonl.gz'),rowBytes=fs.readFileSync(rowsFile)
  const rawRows=zlib.gunzipSync(rowBytes)
  const receipt=read(path.join(here,'results/six-chain-receipt.json'))
  if(receipt.spec_sha256!==sha(specBytes)||receipt.outputs['results/six-chain-rows.jsonl'].sha256!==sha(rawRows))throw Error('SIX_CHAIN_RESULT_RECEIPT_MISMATCH')
  for(const [file,digest] of Object.entries(receipt.sources.code))if(sha(fs.readFileSync(path.join(here,file)))!==digest)throw Error('SIX_CHAIN_CODE_CHANGED_RERUN_REQUIRED')
  const basketRows=rawRows.toString().trim().split('\n').map(JSON.parse)
  const current=read(path.join(here,'results/current-context.json'))
  if(current.as_of!==spec.calendar.cutoff)throw Error('CURRENT_TECHNICAL_DATE_MISMATCH')
  const report=buildContext({spec,companies,checkpoints,basketRows,currentTechnical:current.regime})
  report.data_quality={...quality,source_sha256:sha(qualityBytes)}
  report.provenance={...provenance,spec_sha256:sha(specBytes),basket_rows_sha256:sha(rowBytes),basket_rows_raw_sha256:sha(rawRows),
    code_sha256:sha(fs.readFileSync(fileURLToPath(import.meta.url))),current_technical_sha256:sha(fs.readFileSync(path.join(here,'results/current-context.json')))}
  fs.writeFileSync(path.join(here,'results/fundamental-context.json'),JSON.stringify(report,null,2)+'\n')
  fs.writeFileSync(path.join(here,'results/fundamental-context.md'),renderContext(report)+renderQualityNotes(report))
  console.log(JSON.stringify({as_of:report.as_of,company_count:companies.size,historical_backgrounds:report.historical.length,
    matches:report.matches.filter(x=>x.horizon_sessions===60&&x.view==='nonoverlap').map(x=>({basket:x.basket_id,n:x.matched_checkpoints,hits:x.confirmed_hit,misses:x.confirmed_miss})),validated:false}))
  return report
}
export function renderQualityNotes(report) {
  const blocked=report.current.filter(c=>!c.known)
  return `\n## 資料品質修正與解讀\n\n${blocked.map(c=>`- ${c.basket_id}：目前背景不完整，匹配停用；表格的0表示無法啟動比較，不能讀成歷史零次命中。`).join('\n')}\n\n緯穎在 ${dateLabel('2026-09-02')} 起的每股基準待核，整組AI伺服器估值背景標未知。初次試算曾誤列低位；互審發現提供者倍數斷點後撤回，沒有乘三猜修，也沒有刪除舊時點。證據見 [資料品質覆核](../data-quality-findings.md)。\n\n營收加速是已報導收入的同比變化，會受售價、產品組合、認列及代採購影響，不等於純產品需求量。庫存密度也會受生意型態影響；上述標籤只供同定義資料分層。季度假設使本截點使用${dateLabel('2026-03-31')}資料，不能稱最新一季景氣判定。PB只是一把尺，沒有估算price-in比例。\n`
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))await main()
