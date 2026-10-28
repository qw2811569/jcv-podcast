#!/usr/bin/env node
// Independent raw oracle: no imports from any production loader, engine or feature helper.
// Reads frozen packets and required output artifacts; never fetches or writes.
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import crypto from 'node:crypto'
import assert from 'node:assert/strict'
import {fileURLToPath} from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const hash = x => crypto.createHash('sha256').update(x).digest('hex')
const average = a => a.length ? a.reduce((s, v) => s + v, 0) / a.length : null
const median = a => {
  if (!a.length || a.some(x => !Number.isFinite(x))) return null
  const b = [...a].sort((x, y) => x - y), m = Math.floor(b.length / 2)
  return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2
}
const label = d => d == null ? null : `${d}(${['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][new Date(`${d}T00:00:00Z`).getUTCDay()]})`
const positive = x => typeof x === 'number' && Number.isFinite(x) && x > 0
const counts = (rows, states) => Object.fromEntries(states.map(s => [s, rows.filter(r => r.status === s).length]))
const STATES = ['ineligible','pending','unresolved','confirmed_hit','confirmed_miss','ambiguous']

export function compareFields(actual, expected, location = '') {
  assert(actual != null, `MISSING_ARTIFACT_FIELD ${location}`)
  for (const [key, value] of Object.entries(expected)) {
    const site = `${location}/${key}`, a = actual[key]
    if (typeof value === 'number') assert(Number.isFinite(a) && Math.abs(a - value) <= 0.00000051, `${site}: ${a} != ${value}`)
    else if (value && typeof value === 'object' && !Array.isArray(value)) compareFields(a, value, site)
    else assert.deepEqual(a, value, site)
  }
}

export function resolveRawIdentities(rows) {
  const perStock = new Map(), accepted = new Set(), rejected = {unknown: [], type: [], category: []}
  const excluded = new Set(['ETF','存託憑證','ETN','受益證券','債券','創新板股票','創新版股票'])
  for (const row of rows) if (/^\d{4}$/.test(row.stock_id)) {
    if (!perStock.has(row.stock_id)) perStock.set(row.stock_id, [])
    perStock.get(row.stock_id).push(row)
  }
  for (const [id, entries] of perStock) {
    const dates = entries.map(r => r.date).filter(d => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return false
      const parsed = new Date(`${d}T00:00:00Z`)
      return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0,10) === d
    }).sort()
    if (!dates.length) {rejected.unknown.push(id);continue}
    const sameDay = entries.filter(r => r.date === dates.at(-1))
    if (new Set(sameDay.map(r=>r.type)).size !== 1) {rejected.unknown.push(id);continue}
    // Eligibility exclusion is not a leaf-name-length contest.
    if (sameDay.some(r => excluded.has(r.industry_category))) {rejected.category.push(id);continue}
    if (!sameDay.every(r => ['twse','tpex'].includes(r.type))) {rejected.type.push(id);continue}
    accepted.add(id)
  }
  return {accepted, rejected}
}

export function computeFeatures(raw, date) {
  const monthIndex = m => Number(m.slice(0, 4)) * 12 + Number(m.slice(5, 7)) - 1
  const monthKey = n => `${Math.floor(n / 12)}-${String(n % 12 + 1).padStart(2, '0')}`
  const available = (period, lag) => {
    const d = new Date(`${period}T00:00:00Z`);d.setUTCDate(d.getUTCDate() + lag)
    return d.toISOString().slice(0, 10)
  }
  const monthEnds = []
  for (let n = monthIndex(date.slice(0, 7)) - 36; n <= monthIndex(date.slice(0, 7)); n++) {
    const end = new Date(Date.UTC(Math.floor(n / 12), n % 12 + 1, 0)).toISOString().slice(0, 10)
    monthEnds.push({n, end})
  }
  const monthly = monthEnds.filter(x => available(x.end, 45) <= date).at(-1)
  const quarter = monthEnds.filter(x => [2,5,8,11].includes(x.n % 12) && available(x.end, 120) <= date).at(-1)
  const sum = offset => {
    const values = [0,1,2].map(i => raw.month.get(monthKey(monthly.n + offset - i)))
    return values.every(x => Number.isFinite(x) && x >= 0) ? values.reduce((a,b) => a+b,0) : null
  }
  const blocks = [sum(0),sum(-3),sum(-12),sum(-15)]
  let demand = {value: null, label: 'unknown', period: monthKey(monthly.n), available_on: available(monthly.end,45)}
  if (blocks.every(x => x !== null) && blocks[2] > 0 && blocks[3] > 0) {
    const now = blocks[0] / blocks[2] - 1, prior = blocks[1] / blocks[3] - 1
    demand = {...demand, value: now-prior, label: now-prior > 0 ? 'accelerating':'not_accelerating', current_3m_yoy: now, previous_3m_yoy: prior}
  }
  const previous = `${Number(quarter.end.slice(0,4))-1}${quarter.end.slice(4)}`
  const q = [raw.inventory.get(quarter.end),raw.revenue.get(quarter.end),raw.inventory.get(previous),raw.revenue.get(previous)]
  let inventory = {value: null, label: 'unknown', period: quarter.end, available_on: available(quarter.end,120), comparison_period: previous}
  if (q.every(Number.isFinite) && q[0]>=0 && q[2]>=0 && q[1]>0 && q[3]>0) {
    const now=q[0]/q[1],prior=q[2]/q[3]
    inventory={...inventory,value:now-prior,label:now-prior<0?'improving':'not_improving',density:now,previous_density:prior}
  }
  const pb = raw.pb.get(date), history=[...raw.pb].filter(([d,v])=>d<date&&positive(v)).sort(([a],[b])=>a.localeCompare(b)).slice(-252)
  let valuation={value:null,label:'unknown',period:date}
  // Known raw scale break was discovered after the initial run. Never divide by three to repair it.
  if (positive(pb) && history.length>=120 && !(raw.id==='6669' && date>='2026-09-02')) {
    const below=history.filter(([,v])=>v<pb).length,value=below/history.length
    valuation={...valuation,value,label:value<=1/3?'low':value<=2/3?'middle':'high',pb,valid_observations:history.length,
      historical_start:history[0][0],historical_end:history.at(-1)[0],strictly_below:below}
  }
  return {demand,inventory,valuation,arithmetic:{monthly_blocks:blocks,quarter_values:q,pb,prior_pb_count:history.length}}
}

export function audit({dir=here}={}) {
  const read = p => JSON.parse(fs.readFileSync(path.join(dir,p)))
  const digest = p => hash(fs.readFileSync(path.join(dir,p)))
  const packet = (p, rawHash, gzipHash) => {
    const compressed=fs.readFileSync(path.join(dir,p)),bytes=zlib.gunzipSync(compressed)
    if(rawHash)assert.equal(hash(bytes),rawHash,`RAW_HASH ${p}`)
    if(gzipHash)assert.equal(hash(compressed),gzipHash,`GZIP_HASH ${p}`)
    const payload=JSON.parse(bytes);assert.equal(payload.status,200,p);assert(Array.isArray(payload.data),p)
    return payload.data
  }
  const spec=read('six-chain-spec.json'), originalManifest=read('data/manifest.json')
  assert.equal(spec.user_target_validated,false);assert.equal(spec.pit_claimed,false)
  const benchmarkSource=originalManifest.records.find(x=>x.file.startsWith('calendar-'))
  const benchmarkRaw=packet(`data/${benchmarkSource.file}`,benchmarkSource.sha256_raw)
  const dates=benchmarkRaw.map(x=>x.date).sort(), benchmark=new Map(benchmarkRaw.map(x=>[x.date,x.price]))
  assert.deepEqual(dates,originalManifest.calendar_dates)
  assert.equal(dates.at(-1),'2026-09-08')
  const snapshots=read('data/stock-snapshots-manifest.json'), quotes=new Map()
  let priceRows=0
  for(const source of snapshots.records) {
    const rows=packet(`data/${source.file}`,source.sha256_raw,source.sha256_gzip),day=new Map()
    assert.equal(rows.length,source.row_count)
    for(const row of rows) {
      assert.equal(row.date,source.date);assert(!day.has(row.stock_id),'duplicate quote')
      day.set(row.stock_id,row)
    }
    quotes.set(source.date,day);priceRows+=rows.length
  }
  const infoMeta=read('data/classification-probe/query-2.meta.json'),taxonomyMeta=read('data/classification-probe/query-0.meta.json')
  const info=packet('data/classification-probe/query-2.json.gz',infoMeta.sha256)
  const taxonomy=packet('data/classification-probe/query-0.json.gz',taxonomyMeta.sha256)
  const {accepted:universe,rejected}=resolveRawIdentities(info), rawBuckets=new Map()
  for(const r of taxonomy) {
    const key=`${r.industry}|${r.sub_industry}`
    if(!rawBuckets.has(key))rawBuckets.set(key,new Set())
    if(universe.has(r.stock_id))rawBuckets.get(key).add(r.stock_id)
  }
  assert.equal(rawBuckets.size,512)
  const teaching=spec.teaching_baskets.included
  for(const b of teaching) {
    const chain=JSON.parse(fs.readFileSync(path.resolve(dir,'../../data/chains',`${b.basket_id}.json`)))
    assert.deepEqual(chain.competition.members.map(x=>String(x.ticker)).filter(x=>/^\d{4}$/.test(x)),b.members)
  }
  const actual=read('results/six-chain-summary.json')
  const rowBytes=zlib.gunzipSync(fs.readFileSync(path.join(dir,'results/six-chain-rows.jsonl.gz')))
  const storedRows=rowBytes.toString().trim().split('\n').map(JSON.parse)
  assert.equal(storedRows.length,360);assert.equal(actual.selection_rows.length,90)
  const receipt=read('results/six-chain-receipt.json')
  assert.equal(receipt.outputs['results/six-chain-rows.jsonl'].sha256,hash(rowBytes))
  for(const [file,expected] of Object.entries(receipt.sources.code))assert.equal(digest(file),expected,`CODE_CHANGED ${file}`)
  assert.equal(actual.meta.universe_stock_count,universe.size,'universe current same-day category priority')
  assert.equal(receipt.universe.accepted,universe.size)
  const index=new Map(storedRows.map(r=>[`${r.checkpoint}|${r.basket_id}|${r.horizon_sessions}`,r]))
  assert.equal(index.size,360,'duplicate result keys')
  const vol=t=>{
    const rs=Array.from({length:20},(_,j)=>Math.log(benchmark.get(dates[t-19+j])/benchmark.get(dates[t-20+j])))
    const m=average(rs);return Math.sqrt(rs.reduce((s,r)=>s+(r-m)**2,0)/19)
  }
  const regime=t=>({trend:benchmark.get(dates[t])>=average(dates.slice(t-119,t+1).map(d=>benchmark.get(d)))?'up':'down',
    volatility:vol(t)>median(Array.from({length:252},(_,j)=>vol(t-252+j)))?'high':'low'})
  const quote=(d,id)=>quotes.get(d)?.get(id)
  const outcome=(ids,entry,end)=>{
    if(ids.some(id=>!positive(quote(entry,id)?.close)||!positive(quote(end,id)?.close)))return null
    return average(ids.map(id=>quote(end,id).close/quote(entry,id).close-1))*100
  }
  const rows=[], selections=[], checkpoints=[], held={leader:null,sticky:null}, needed=new Set()
  let ordinal=0
  for(let t=dates.indexOf('2023-01-03');t<dates.length;t+=20,ordinal++) {
    const signal=dates[t],start=dates[t-60],entry=dates[t+1]??null,tech=regime(t)
    const eligible=new Set([...universe].filter(id=>positive(quote(start,id)?.close)&&positive(quote(signal,id)?.close)&&positive(quote(signal,id)?.Trading_Volume)))
    const eligibleSets=[...rawBuckets.values()].map(set=>[...set].filter(id=>eligible.has(id)).sort()).filter(ids=>ids.length>=5)
    const dedup=new Map(eligibleSets.map(ids=>[ids.join(','),ids]))
    const states=teaching.map(b=>({b,eligible:b.members.every(id=>eligible.has(id)),signal:outcome(b.members,start,signal)}))
    const cp={checkpoint:ordinal,signal_date_label:label(signal),entry_date_label:label(entry),technical_regime:tech,
      raw_bucket_count:512,min_members_bucket_count:eligibleSets.length,deduped_bucket_count:dedup.size,
      universe_stock_count:universe.size}
    // engine reports eligibility only for universe members involved in at least one tested basket.
    const involved=new Set([...rawBuckets.values()].flatMap(s=>[...s]).concat(teaching.flatMap(b=>b.members)))
    cp.eligible_stock_count=[...involved].filter(id=>eligible.has(id)).length
    compareFields(actual.checkpoints[ordinal],cp,`checkpoint/${ordinal}`);checkpoints.push(cp)
    for(const h of [20,60]) {
      const end=dates[t+1+h]??null
      for(const d of [start,signal,entry,end])if(d)needed.add(d)
      const comparators=[...dedup].map(([key,ids])=>({key,value:end?outcome(ids,entry,end):null}))
      for(const {b,eligible:ok,signal:signalReturn} of states) {
        const key=[...b.members].sort().join(','),pool=comparators.filter(x=>x.key!==key)
        let ret=null,lower=null,upper=null,status='ineligible',total=0,known=0,unknown=0,self=0
        if(ok) {
          if(!end)status='pending'
          else {
            ret=outcome(b.members,entry,end);total=pool.length;known=pool.filter(x=>x.value!==null).length;unknown=total-known;self=comparators.length-total
            if(ret===null)status='unresolved'
            else {
              lower=1+pool.filter(x=>x.value!==null&&x.value>ret).length;upper=lower+unknown
              status=upper<=3?'confirmed_hit':lower>3?'confirmed_miss':'ambiguous'
            }
          }
        }
        const row={checkpoint:ordinal,session_index:t,basket_id:b.basket_id,horizon_sessions:h,nonoverlap_anchor:ordinal%Math.ceil(h/20)===0,
          members:b.members,frozen_members:ok?[...b.members].sort():[],eligible:ok,
          signal_start_date:start,signal_start_date_label:label(start),signal_date:signal,signal_date_label:label(signal),entry_date:entry,entry_date_label:label(entry),end_date:end,end_date_label:label(end),
          signal_return_pct:ok?signalReturn:null,technical_regime:tech,status,mean_return_pct:ret,rank_lower:lower,rank_upper:upper,
          comparator_count:total,comparator_known_count:known,comparator_unknown_count:unknown,comparator_self_excluded:self,
          raw_bucket_count:512,min_members_bucket_count:eligibleSets.length,deduped_bucket_count:dedup.size}
        compareFields(index.get(`${ordinal}|${b.basket_id}|${h}`),row,`row/${ordinal}/${b.basket_id}/${h}`)
        // The public aggregation contract consumes six-decimal row values. Rank comparisons
        // above still use full raw precision; this is not a looser tolerance for rank errors.
        rows.push({...row,mean_return_pct:ret===null?null:Number(ret.toFixed(6))})
      }
    }
    const ranked=states.filter(s=>s.eligible).sort((a,b)=>b.signal-a.signal||a.b.basket_id.localeCompare(b.b.basket_id))
    const positiveStates=ranked.filter(s=>s.signal>0)
    for(const strategy of ['leader','sticky']) {
      const previous=held[strategy],keep=ranked.slice(0,2).some(s=>s.b.basket_id===previous&&s.signal>0)
      const selected=strategy==='sticky'&&keep?previous:positiveStates[0]?.b.basket_id??null
      const action=selected===null?'cash':previous===null?'start':selected===previous?'continue':'switch'
      held[strategy]=selected
      const sel={checkpoint:ordinal,strategy,signal_date:signal,signal_date_label:label(signal),entry_date:entry,entry_date_label:label(entry),
        previous_basket_id:previous,selected_basket_id:selected,action,cash_reason:selected?null:ranked.length?'no_positive_momentum':'insufficient_eligible_baskets',
        selected_signal_return_pct:selected?ranked.find(s=>s.b.basket_id===selected).signal:null,
        eligible_basket_count:ranked.length,positive_basket_count:positiveStates.length,technical_regime:tech,
        nonoverlap_anchor:{20:true,60:ordinal%3===0},outcomes:{}}
      for(const h of [20,60]) {
        const r=rows.find(r=>r.checkpoint===ordinal&&r.basket_id===selected&&r.horizon_sessions===h)
        sel.outcomes[h]=r?Object.fromEntries(['status','mean_return_pct','rank_lower','rank_upper'].map(k=>[k,r[k]])):{status:'cash',mean_return_pct:null,rank_lower:null,rank_upper:null}
      }
      compareFields(actual.selection_rows.find(s=>s.checkpoint===ordinal&&s.strategy===strategy),sel,`selection/${ordinal}/${strategy}`);selections.push(sel)
    }
  }
  assert.equal(ordinal,45);assert.equal(checkpoints.at(-1).signal_date_label,'2026-08-27(Thu)')
  assert.deepEqual([...needed].sort(),[...quotes.keys()].sort());assert.equal(needed.size,93)
  const groups=[]
  for(const b of teaching)for(const h of [20,60])for(const view of ['all','nonoverlap_anchors']) {
    const rr=rows.filter(r=>r.basket_id===b.basket_id&&r.horizon_sessions===h&&(view==='all'||r.nonoverlap_anchor)), cc=counts(rr,STATES)
    const vals=rr.map(r=>r.mean_return_pct).filter(Number.isFinite),den=rr.filter(r=>r.eligible&&r.status!=='pending').length
    const g={basket_id:b.basket_id,horizon_sessions:h,view,n:rr.length,status_counts:cc,return_n:vals.length,
      mean_return_pct:average(vals),median_return_pct:median(vals),mature_eligible_denominator:den,
      mature_including_ineligible_denominator:rr.filter(r=>r.status!=='pending').length,
      confirmed_hit:cc.confirmed_hit,confirmed_miss:cc.confirmed_miss,ambiguous:cc.ambiguous,unresolved:cc.unresolved,
      hit_rate_low:den?cc.confirmed_hit/den:null,hit_rate_high:den?(cc.confirmed_hit+cc.ambiguous+cc.unresolved)/den:null}
    compareFields(actual.summary.baskets.find(x=>x.basket_id===b.basket_id&&x.horizon_sessions===h&&x.view===view),g,`summary/${b.basket_id}/${h}/${view}`);groups.push(g)
  }
  const strategyGroups=[]
  for(const strategy of ['leader','sticky'])for(const h of [20,60]) {
    const ss=selections.filter(x=>x.strategy===strategy),outs=ss.map(s=>s.outcomes[h]),vals=outs.map(o=>o.mean_return_pct).filter(Number.isFinite)
    const g={strategy,horizon_sessions:h,n:ss.length,cash:ss.filter(s=>s.selected_basket_id===null).length,
      cash_reasons:Object.fromEntries(['no_positive_momentum','insufficient_eligible_baskets'].map(k=>[k,ss.filter(s=>s.cash_reason===k).length])),
      switches:ss.filter(s=>s.action==='switch').length,starts:ss.filter(s=>s.action==='start').length,continues:ss.filter(s=>s.action==='continue').length,
      status_counts:counts(outs,[...STATES,'cash']),return_n:vals.length,mean_return_pct:average(vals),median_return_pct:median(vals)}
    compareFields(actual.summary.selection.find(x=>x.strategy===strategy&&x.horizon_sessions===h),g,`strategy-summary/${strategy}/${h}`);strategyGroups.push(g)
  }
  const strategyViews=[]
  assert.equal(actual.summary.selection_views?.length,12,'twelve required selection-view cells')
  for(const strategy of ['leader','sticky'])for(const h of [20,60])for(const view of ['all','new_or_switch','nonoverlap_anchors']) {
    const slice=selections.filter(s=>s.strategy===strategy&&(view==='all'||view==='new_or_switch'&&['start','switch'].includes(s.action)||view==='nonoverlap_anchors'&&s.checkpoint%Math.ceil(h/20)===0))
    const outcomes=slice.map(s=>s.outcomes[h]),cc=counts(outcomes,[...STATES,'cash'])
    // Mature held observations only: cash and pending stay separate, never become zero returns.
    const den=outcomes.filter(o=>['confirmed_hit','confirmed_miss','ambiguous','unresolved'].includes(o.status)).length
    const vals=outcomes.map(o=>o.mean_return_pct).filter(Number.isFinite)
    const g={strategy,horizon_sessions:h,view,n:slice.length,...cc,
      cash_reasons:Object.fromEntries(['no_positive_momentum','insufficient_eligible_baskets'].map(reason=>[reason,slice.filter(s=>s.cash_reason===reason).length])),
      eligible_denominator:den,hit_rate_low:den?cc.confirmed_hit/den:null,hit_rate_high:den?(cc.confirmed_hit+cc.ambiguous+cc.unresolved)/den:null,
      return_n:vals.length,mean_return_pct:average(vals),median_return_pct:median(vals),
      starts:slice.filter(s=>s.action==='start').length,switches:slice.filter(s=>s.action==='switch').length,continues:slice.filter(s=>s.action==='continue').length}
    compareFields(actual.summary.selection_views.find(x=>x.strategy===strategy&&x.horizon_sessions===h&&x.view===view),g,`selection-view/${strategy}/${h}/${view}`)
    strategyViews.push(g)
  }
  // Separate raw feature reconstruction, with the original packet dates and values intact.
  const mf=read('data/fundamentals/manifest.json'),companies=new Map()
  assert.equal(mf.records.length,44);assert.equal(mf.complete,true)
  for(const r of mf.records) {
    const data=packet(`data/fundamentals/${r.file}`,r.sha256_raw,r.sha256_gzip)
    if(!companies.has(r.stock_id))companies.set(r.stock_id,{id:r.stock_id,month:new Map(),inventory:new Map(),revenue:new Map(),pb:new Map()})
    const c=companies.get(r.stock_id)
    for(const x of data) {
      assert.equal(x.stock_id,r.stock_id)
      let map,k,v
      if(r.dataset==='TaiwanStockMonthRevenue'){map=c.month;k=`${x.revenue_year}-${String(x.revenue_month).padStart(2,'0')}`;v=x.revenue}
      if(r.dataset==='TaiwanStockBalanceSheet'&&x.type==='Inventories'){map=c.inventory;k=x.date;v=x.value}
      if(r.dataset==='TaiwanStockFinancialStatements'&&x.type==='Revenue'){map=c.revenue;k=x.date;v=x.value}
      if(r.dataset==='TaiwanStockPER'){map=c.pb;k=x.date;v=x.PBR}
      if(map){assert(!map.has(k),'duplicate feature source key');map.set(k,v)}
    }
  }
  const context=read('results/fundamental-context.json') // Missing artifacts must fail, not silently pass.
  const quality=read('data-quality-overrides.json')
  assert.equal(quality.phase,'DATA_DEFECT_FOUND_AFTER_INITIAL_EXPLORATORY_RUN')
  assert.equal(quality.overrides.length,1)
  compareFields(quality.overrides[0],{stock_id:'6669',field:'PBR',from:'2026-09-02',through:null,
    reason:'CORPORATE_ACTION_PER_SHARE_BASIS_UNRECONCILED',evidence:'data-quality-findings.md'},'quality override')
  assert(fs.readFileSync(path.join(dir,quality.overrides[0].evidence)).length>0,'quality evidence required')
  compareFields(context.data_quality,{...quality,source_sha256:digest('data-quality-overrides.json')},'stored quality provenance')
  compareFields(context.provenance,{manifest_sha256:digest('data/fundamentals/manifest.json'),grain_sha256:digest('data/fundamentals/grain-check.json'),
    spec_sha256:digest('six-chain-spec.json'),basket_rows_sha256:digest('results/six-chain-rows.jsonl.gz'),basket_rows_raw_sha256:hash(rowBytes),
    code_sha256:digest('fundamental-context.mjs'),current_technical_sha256:digest('results/current-context.json')},'feature provenance')
  assert.equal(context.as_of,dates.at(-1));assert.equal(context.historical.length,180);assert.equal(context.current.length,4)
  const expectedContexts=[],examples=[]
  for(const [date,tech] of [...checkpoints.map(c=>[c.signal_date_label.slice(0,10),c.technical_regime]),[dates.at(-1),regime(dates.length-1)]]) {
    for(const b of teaching) {
      const members=b.members.map(id=>({stock_id:id,...computeFeatures(companies.get(id),date)})),features={}
      for(const f of ['demand','inventory','valuation']) {
        const vals=members.map(m=>m[f].value),value=vals.some(v=>v===null)?null:median(vals)
        features[f]={value,label:value===null?'unknown':f==='demand'?(value>0?'accelerating':'not_accelerating'):f==='inventory'?(value<0?'improving':'not_improving'):value<=1/3?'low':value<=2/3?'middle':'high',
          periods:[...new Set(members.map(m=>m[f].period))].sort(),available_members:vals.filter(v=>v!==null).length,total_members:b.members.length}
      }
      const known=Object.values(features).every(f=>f.value!==null),signature=known?[tech.trend,tech.volatility,...Object.values(features).map(f=>f.label)].join('|'):null
      const expected={basket_id:b.basket_id,as_of:date,as_of_label:label(date),known,signature,technical_regime:tech,features,
        supply_bottleneck:'UNKNOWN',market_expectations:'UNKNOWN',point_in_time:false}
      const stored=(date===dates.at(-1)?context.current:context.historical).find(x=>x.as_of===date&&x.basket_id===b.basket_id)
      compareFields(stored,expected,`context/${date}/${b.basket_id}`)
      for(const member of members)for(const f of ['demand','inventory','valuation'])compareFields(stored.members.find(x=>x.stock_id===member.stock_id)[f],member[f],`feature/${date}/${member.stock_id}/${f}`)
      expectedContexts.push({...expected,members})
      if(date===dates.at(-1))examples.push(...members.map(m=>({date_label:label(date),...m})))
    }
  }
  const matchSummary=[]
  for(const now of expectedContexts.filter(c=>c.as_of===dates.at(-1)))for(const h of [60,20])for(const view of ['all_updates','nonoverlap']) {
    const candidates=expectedContexts.filter(c=>c.as_of!==dates.at(-1)&&c.basket_id===now.basket_id&&
      (view==='all_updates'||checkpoints.findIndex(cp=>cp.signal_date_label.slice(0,10)===c.as_of)%Math.ceil(h/20)===0))
    const matched=candidates.filter(c=>now.known&&c.known&&c.signature===now.signature)
    const outs=matched.map(c=>rows.find(r=>r.basket_id===now.basket_id&&r.signal_date===c.as_of&&r.horizon_sessions===h))
    const allCounts=counts(outs,STATES),cc=Object.fromEntries(Object.entries(allCounts).filter(([,n])=>n>0))
    const den=allCounts.confirmed_hit+allCounts.confirmed_miss+allCounts.ambiguous+allCounts.unresolved, vals=outs.map(r=>r.mean_return_pct).filter(Number.isFinite)
    const m={basket_id:now.basket_id,horizon_sessions:h,view,current_background_known:now.known,current_signature:now.signature,
      candidate_checkpoints:candidates.length,known_background_checkpoints:candidates.filter(c=>c.known).length,matched_checkpoints:matched.length,
      signal_dates:matched.map(c=>label(c.as_of)),rows:outs.length,status_counts:cc,confirmed_hit:allCounts.confirmed_hit,confirmed_miss:allCounts.confirmed_miss,
      mature_eligible:den,unresolved:allCounts.unresolved+allCounts.ambiguous,
      descriptive_hit_fraction_bounds:den?[allCounts.confirmed_hit/den,(allCounts.confirmed_hit+allCounts.unresolved+allCounts.ambiguous)/den]:null,
      mean_return_pct:average(vals),median_return_pct:median(vals)}
    compareFields(context.matches.find(x=>x.basket_id===now.basket_id&&x.horizon_sessions===h&&x.view===view),m,`matches/${now.basket_id}/${h}/${view}`)
    matchSummary.push(m)
  }
  return {status:'PASS',oracle:'raw-only; zero production imports',price_packets:quotes.size,price_rows:priceRows,universe:universe.size,
    excluded_current_category:rejected.category,checkpoints:45,basket_rows_verified:rows.length,selection_rows_verified:selections.length,selection_outcomes_verified:selections.length*2,
    basket_summary_groups_verified:groups.length,strategy_summary_groups_verified:strategyGroups.length,selection_views_verified:strategyViews.length,
    fundamental_packets_verified:mf.records.length,company_date_features_verified:11*46*3,historical_contexts_verified:180,current_contexts_verified:4,matching_cells_verified:matchSummary.length,
    min_members_bucket_range:[Math.min(...checkpoints.map(c=>c.min_members_bucket_count)),Math.max(...checkpoints.map(c=>c.min_members_bucket_count))],
    deduped_bucket_range:[Math.min(...checkpoints.map(c=>c.deduped_bucket_count)),Math.max(...checkpoints.map(c=>c.deduped_bucket_count))],
    basket_primary:groups.filter(g=>g.horizon_sessions===60),strategy_groups:strategyGroups,strategy_views:strategyViews,current_examples:examples,
    matches:matchSummary.filter(m=>m.horizon_sessions===60),
    hashes:Object.fromEntries(['six-chain-spec.json','six-chain-engine.mjs','six-chain-run.mjs','fundamental-context.mjs','data-quality-overrides.json','data-quality-findings.md','results/six-chain-summary.json','results/six-chain-rows.jsonl.gz','results/fundamental-context.json','six-chain-independent-check.mjs'].map(f=>[f,digest(f)]))}
}

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))console.log(JSON.stringify(audit(),null,2))
