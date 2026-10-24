import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import crypto from 'node:crypto'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {pathToFileURL} from 'node:url'
import {callerFixture,basic,put,get,receipt,sha,cleanups,build,materials,write,project,writeBrief,check,context} from './fixtures.mjs'
const C='/home/chenkuichen/app/jcv-podcast.worktrees/p3-event-runtime-r3-review-20261024',T=C+'/podcast/tools'
const {collectResearchNews}=await import(pathToFileURL(T+'/collect-research-news.mjs'))
const {resolveActualMarketAsOf}=await import(pathToFileURL(T+'/prepare-cowork-materials.mjs'))
const {checkEditorialIntake}=await import(pathToFileURL(T+'/check-editorial-intake.mjs'))
const {seasonWeeks,writeSeason}=await import(pathToFileURL(T+'/testlib/industry-season-fixture.mjs'))
const native=fs.readFileSync(T+'/build-cowork-brief.test.mjs','utf8')
const extract=n=>{const a=native.indexOf('function '+n+'(');assert.ok(a>=0,n);return native.slice(a,native.indexOf('\n}\n',a)+2)}
const names=['writeText','writeJson','sha256File','writePostCloseWitness','makePodcastRoot','baseDocs','sourceReceipt','writeTrackingSnapshot','writeEditorialIntakePreclose','writeEditorialIntakePostclose','writeIndustryCurriculum','writeNewsFixture','writeRelayResearchFixture','makeWedFixture','makeCodeFirstWedFixture']
const makeWed=new Function('fs','path','os','crypto','assert','checkEditorialIntake','EPISODE_TYPES','seasonWeeks','writeSeason','spawnSync','TRACKING_SYNC',`const METHOD_CANONICAL_FILES=[],VOICE_CALIBRATION_FILES=[];const RELAY_RESEARCH_PATH='產業地圖/research/sector-relay-top3';const RELAY_RESEARCH_FILES=['README.md','results/six-chain-report.md','results/fundamental-context.md','data-quality-findings.md'];${names.map(extract).join('\n')};return makeCodeFirstWedFixture`)(fs,path,os,crypto,assert,checkEditorialIntake,T+'/episode-types.json',seasonWeeks,writeSeason,spawnSync,T+'/sync-tracking-universe.mjs')
const result={pass:0,fail:0}
async function run(name,fn){if(process.argv.includes('--b7-only')&&!name.startsWith('B7-'))return;try{const evidence=await fn();result.pass++;console.log(JSON.stringify({name,status:'PASS',evidence}))}catch(e){result.fail++;console.log(JSON.stringify({name,status:'FAIL',error:e.message,stack:e.stack}))}}
const stage=f=>{put(f.root,'ep52/cowork/staged/research-pack.md','staged research');put(f.root,'ep52/audience-brief.json',{})}
const canonical=v=>Array.isArray(v)?v.map(canonical):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v
function transport(root,target,mode){return async(_url,key)=>{
 const [,prefix,compact]=key.match(/^(mi_|tpex_q_|t86_|tpex_detail_)(\d{8})$/u)
 if(compact===target.replaceAll('-','')&&mode==='missing-target')throw Object.assign(Error('fixture offline target unavailable'),{retriable:true})
 const invalid=compact===target.replaceAll('-','')&&mode==='invalid-target-price'
 const closed=compact===target.replaceAll('-','')&&mode==='closed-target'
 const ids=['2330','3037','3026']
 let row=prefix==='mi_'?{date:compact,stat:'OK',tables:[{title:'每日收盤行情',fields:['證券代號','證券名稱','成交股數','成交金額','開盤價','最高價','最低價','收盤價','本益比'],data:ids.map(id=>[id,'fixture','1000','100000',invalid?'--':'99',invalid?'--':'101',invalid?'--':'98',invalid?'--':'100','10'])}]}
 :prefix==='tpex_q_'?{date:compact,stat:'ok',tables:[{title:'上櫃股票行情',fields:['代號','名稱','收盤','漲跌','開盤','最高','最低','成交股數','成交金額(元)'],data:[['9999','fixture','10','0','10','10','10','1000','10000']]}]}
 :prefix==='t86_'?{date:compact,stat:'OK',fields:['證券代號','證券名稱','外陸資買賣超股數(不含外資自營商)','外資自營商買賣超股數','投信買賣超股數','自營商買賣超股數','三大法人買賣超股數'],data:ids.map(id=>[id,'fixture',100,0,50,0,150])}
 :{date:compact,stat:'ok',tables:[{fields:['代號','名稱',...Array.from({length:7},()=>['買進股數','賣出股數','買賣超股數']).flat(),'三大法人買賣超股數合計'],data:[['9999','fixture',...Array(22).fill(0)]]}]}
 if(closed&&prefix==='mi_')row={date:compact,stat:'很抱歉，沒有符合條件的資料!'}
 if(closed&&prefix==='tpex_q_')row.tables[0].data=[]
 put(root,'.cache/official/'+key+'.json',row)
 const bytes=JSON.stringify(canonical(row));put(root,'data/raw/'+sha(bytes)+'.json',bytes)
 return {json:row,fromCache:false}
}}
function financial(root){return async o=>{
 const raw=put(root,'data/raw/'+sha('financial-fixture')+'.json','financial-fixture')
 const manifest={version:'candidate-financials/v1',episode:o.episodeArg,as_of_date:o.asOfDate,retrieved_at:o.fetchedAt,retro_collected:o.fetchedAt.slice(0,10)>o.asOfDate,selection_context:o.selectionContext,candidates:o.stockIds.map(stock_id=>({stock_id})),source_receipts:[raw],complete:false,gaps:['explicit fake financial port; no live financial claim']}
 const manifestPath=o.episodeArg+'/editorial-intake-sources/research/candidate-financials.json';put(root,manifestPath,manifest);return {manifest,manifestPath}
}}
function fullChain(f,episode){
 const opts={podcastDir:f.root,episodeArg:episode,phase:'research'}
 const b=build(opts);writeBrief({podcastDir:f.root,brief:b});const rc=check(opts);assert.equal(rc.ok,true,rc.errors.join('\n'))
 const r=context(f.root,episode,'research')
 put(f.root,episode+'/cowork/staged/research-pack.md','staged research');put(f.root,episode+'/audience-brief.json',{})
 const w=build({...opts,phase:'writing'});writeBrief({podcastDir:f.root,brief:w});const wc=check({...opts,phase:'writing'});assert.equal(wc.ok,true,wc.errors.join('\n'))
 const c=context(f.root,episode,'writing');assert.deepEqual(c.event_runtime_scope,r.event_runtime_scope)
 return {r,c,b,w,checks:{research:rc,writing:wc}}
}
try {
 for(const mode of ['valid','missing-target','closed-target','invalid-target-price'])await run('B3-true-materials-research-writing-'+mode,async()=>{
  const f=callerFixture();put(f.root,'data/sector-taxonomy.json',{groups:{fixture:['3037','3026','2330']}})
  const produced=await materials({podcastRoot:f.root,episodeArg:'ep52',fetchedAt:'2026-09-05T16:10:00Z',collect:financial(f.root),marketTransport:transport(f.root,'2026-09-04',mode)})
  const chain=fullChain(f,'ep52');const scope=chain.r.event_runtime_scope
  const targetRows=produced.marketResult.manifest.candidates.flatMap(c=>c.series.filter(r=>r.date==='2026-09-04').map(r=>({stock_id:c.stock_id,...r})))
  const expected=mode==='valid'?'2026-09-04':mode==='closed-target'?'2026-09-03':null
  console.log(JSON.stringify({observation:'market-chain',mode,expected,actual:scope.market_as_of,dates:{air:scope.air_date,cutoff:scope.research_cutoff,actual_market:scope.market_as_of},targetRows,checks:chain.checks,source_gaps:scope.source_scope.gaps,scope_receipt:produced.eventRuntimeScopeReceipt}))
  assert.equal(scope.market_as_of,expected,'Invalid/no usable target prices must not produce target observation date')
  if(expected===null)assert.ok(scope.source_scope.gaps.includes('market_as_of_unknown'))
  return {mode,dates:[scope.air_date,scope.research_cutoff,scope.market_as_of],checks:chain.checks,writing_same:true}
 })
 await run('B3-empty-invalid-price-resolver',()=>{
  const probes=[{},[],{close:null},{close:0},{close:-1},{close:'not-a-number'},{close:NaN}]
  const rows=probes.map(price=>({price,actual:resolveActualMarketAsOf({as_of_date:'2026-09-04',candidates:[{series:[{date:'2026-09-04',price}]}]})}))
  console.log(JSON.stringify({observation:'invalid-price-matrix',rows}));assert.ok(rows.every(r=>r.actual===null),'Invalid price objects accepted as usable');return rows
 })
 await run('B2-late-valid-documents-checker-and-all-context',async()=>{
  const f=callerFixture();await materials({podcastRoot:f.root,episodeArg:'ep52',fetchedAt:'2026-09-05T16:10:00Z',collect:financial(f.root)})
  const before=fullChain(f,'ep52');const raw=put(f.root,'data/raw/'+sha('late PDF fixture')+'.pdf','late PDF fixture')
  const doc={version:'research-documents/v1',episode:'ep52',as_of_date:'2026-09-04',retrieved_at:'2026-09-05T16:10:00Z',retro_collected:true,selection_context:{coverage:'late unbound optional deck'},documents:[{stock_id:'3037',pdf_path:raw.path,extraction_status:'NOT_RUN_COWORK_READS_ORIGINAL',publication_time_verified:false}],source_receipts:[raw],gaps:[],complete:true}
  put(f.root,'ep52/editorial-intake-sources/research/research-documents.json',doc)
  const originalContextsSame=['research','writing'].every(phase=>JSON.stringify(context(f.root,'ep52',phase).event_runtime_scope)===JSON.stringify(before.r.event_runtime_scope))
  const rc=check(f.briefOptions),wc=check({...f.briefOptions,phase:'writing'})
  const rebuilt=build({...f.briefOptions,phase:'writing'});writeBrief({podcastDir:f.root,brief:rebuilt});const rebuiltContext=context(f.root,'ep52','writing')
  const acquired=rebuilt.required_inputs.filter(i=>i.path===raw.path||i.role==='research_documents')
  const proof={originalContextsSame,research_checker_after_late:rc,writing_checker_after_late:wc,new_writing_acquired:acquired,new_document_index:rebuiltContext.document_index,event_scope_unchanged:JSON.stringify(rebuiltContext.event_runtime_scope)===JSON.stringify(before.r.event_runtime_scope)}
  console.log(JSON.stringify({observation:'late-valid-documents',...proof}))
  assert.equal(rc.ok,true,'Late valid unbound documents invalidated research checker');assert.equal(wc.ok,true,'Late valid unbound documents invalidated writing checker');assert.equal(acquired.length,0,'Late optional docs were promoted into new writing inputs');return proof
 })
 await run('B7-true-news-materials-to-research-writing-quality',async()=>{
  const f=makeWed({after:fn=>cleanups.push(fn)},53)
  put(f.root,'holdings-disclosure-ledger.json',{states:['持倉','已下車'],events:[{code:'3037',state:'已下車',effective_date:'2026-09-01',episode:'EP50',source:'synthetic fixture only; not owner trade evidence'}]})
  put(f.root,'data/sector-taxonomy.json',{groups:{fixture:['3037','3026','2330']}})
  const produced=await materials({podcastRoot:f.root,episodeArg:'ep53',fetchedAt:'2026-09-09T12:10:00Z',collect:financial(f.root),marketTransport:transport(f.root,'2026-09-09','valid'),collectNews:o=>collectResearchNews({...o,fetchImpl:async url=>new Response(`<rss><channel><title>${String(url)}</title><item><title>quarantined fixture</title><link>https://example.test/news</link><pubDate>invalid publication date</pubDate></item></channel></rss>`,{status:200})})})
  const chain=fullChain(f,'ep53');const rss=chain.r.event_runtime_scope.source_scope.rss
  assert.equal(rss.usable_article_count,0);assert.equal(rss.has_data_quality_gap,true);assert.equal(rss.complete,true);assert.ok(rss.coverage.every(c=>c.all_quarantined===true))
  assert.deepEqual(chain.c.event_runtime_scope.source_scope.rss,rss)
  return {checks:chain.checks,rss,manifest_quality:{usable_article_count:produced.newsResult.manifest.usable_article_count,has_data_quality_gap:produced.newsResult.manifest.has_data_quality_gap},industry_map:chain.b.industry_map??null,method_roles:chain.b.required_inputs.filter(i=>['editorial_method','cowork_workflow'].includes(i.role)).map(i=>i.role),writing_same:true}
 })
} finally {for(const fn of cleanups.reverse())fn()}
console.log(JSON.stringify({summary:result,node:process.version,argv:process.argv}));if(result.fail)process.exitCode=1
