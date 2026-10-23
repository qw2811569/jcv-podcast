import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { pathToFileURL } from 'node:url'
const tools='/home/chenkuichen/app/jcv-podcast.worktrees/p3-event-runtime-combined-review-20261023/podcast/tools'
const {buildResearchMarketHistory,hash,canonical}=await import(pathToFileURL(path.join(tools,'build-research-market-history.mjs')))
const {projectEventRuntimeScope}=await import(pathToFileURL(path.join(tools,'lib/event-runtime-scope.mjs')))
const root=fs.mkdtempSync(path.join(os.tmpdir(),'c04-c05-market-date-'))
const put=(p,v)=>{fs.mkdirSync(path.dirname(path.join(root,p)),{recursive:true});fs.writeFileSync(path.join(root,p),JSON.stringify(v))}
const seed=(prefix,date,v)=>{if(['mi_','tpex_q_'].includes(prefix))for(const t of v.tables??[])t.title=prefix==='mi_'?'每日收盤行情':'上櫃股票行情';const text=JSON.stringify(canonical(v));put(`.cache/official/${prefix}${date}.json`,v);fs.mkdirSync(path.join(root,'data/raw'),{recursive:true});fs.writeFileSync(path.join(root,`data/raw/${hash(text)}.json`),text)}
try {
 put('data/sector-taxonomy.json',{groups:{test:['2330']}})
 put('episode-registry.json',{episodes:{ep52:{episode:52,air_date:'2026-10-09',slot_type:'fri'}}})
 seed('mi_','20261009',{date:'20261009',stat:'很抱歉，沒有符合條件的資料!'})
 seed('tpex_q_','20261009',{date:'20261009',stat:'ok',tables:[{fields:['代號','名稱','收盤'],data:[]}]})
 seed('mi_','20261008',{date:'20261008',stat:'OK',tables:[{fields:['證券代號','證券名稱','成交股數','成交金額','開盤價','最高價','最低價','收盤價','本益比'],data:[['2330','台積電',100,10000,100,100,100,100,20]]}]})
 seed('tpex_q_','20261008',{date:'20261008',stat:'ok',tables:[{fields:['代號','名稱','收盤'],data:[]}]})
 // A nonempty TPEx market with another (unselected) ticker avoids calendar divergence.
 seed('tpex_q_','20261008',{date:'20261008',stat:'ok',tables:[{fields:['代號','名稱','成交股數','成交金額(元)','開盤','最高','最低','收盤'],data:[['9999','另一股票',100,10000,100,100,100,100]]}]})
 seed('t86_','20261008',{date:'20261008',stat:'OK',fields:['證券代號','證券名稱','外陸資買賣超股數(不含外資自營商)','外資自營商買賣超股數','投信買賣超股數','自營商買賣超股數','三大法人買賣超股數'],data:[['2330','台積電',0,0,0,0,0]]})
 seed('tpex_detail_','20261008',{date:'20261008',stat:'ok',tables:[{fields:['代號','名稱',...Array.from({length:7},()=>['買進股數','賣出股數','買賣超股數']).flat(),'三大法人買賣超股數合計'],data:[['9999','另一股票',...Array(22).fill(0)]]}]})
 const marketResult=buildResearchMarketHistory({podcastRoot:root,episodeArg:'ep52',asOfDate:'2026-10-09',stockIds:['2330']})
 const materialSource=fs.readFileSync(path.join(tools,'prepare-cowork-materials.mjs'),'utf8')
 const expression=materialSource.match(/const marketAsOf = ([\s\S]*?)\n  const eventRuntimeScopeReceipt/)[1].trim()
 const marketAsOf=new Function('marketResult','result',`return (${expression})`)(marketResult,{})
 const projection=projectEventRuntimeScope({podcastRoot:root,episodeArg:'ep52',researchCutoff:'2026-10-11',marketAsOf})
 console.log(JSON.stringify({node:process.version,argv:process.argv,proof_layer:'real offline market producer + exact unchanged materials expression + real projector; NOT full materials caller',expression,market_manifest_as_of:marketResult.manifest.as_of_date,official_closed_dates:marketResult.manifest.official_closed_dates,actual_price_dates:marketResult.manifest.candidates[0].series.filter(r=>r.price!==null).map(r=>r.date),projection_dates:{air_date:projection.air_date,research_cutoff:projection.research_cutoff,market_as_of:projection.market_as_of}}))
} finally {fs.rmSync(root,{recursive:true,force:true})}
