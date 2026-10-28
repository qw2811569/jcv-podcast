#!/usr/bin/env node
// Prepare an immutable review subject. This never registers or publishes calls.
import { researchFetchFor, ResearchFinMindBlockedError } from './lib/finmind-research-guard.mjs'
const researchFetch = researchFetchFor(import.meta.url)
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parse } from 'parse5'
import { chromium } from 'playwright'
import { resolveFridayCopyBase } from './lib/friday-copy-amendment.mjs'
import { buildR066Preflight, validateR066Authority, r066CallProjection, r066CardProjection, r066DisclosureProjection, R066_REVIEW_INPUTS, rankR066Pool, r066UpdateDate, r066Subject, hashR066File, sha, json, R066_ROOT } from './lib/ep62-reselection.mjs'
import { createFinMindEvaluator, loadFinMindToken, canonicalSha256 } from './preflight-new-call.mjs'
const ROOT=path.resolve(import.meta.dirname,'..')

const escape=x=>String(x).replace(/[&<>"']/gu,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const lots=x=>(x>=0?'+':'−')+Math.round(Math.abs(x)).toLocaleString('en-US')
const pct=x=>(x>=0?'+':'−')+Math.abs(x).toFixed(1)+'%'
export function renderR066Html(originalHtml,card,preparedAt) {
 const doc=parse(originalHtml,{sourceCodeLocationInfo:true}),nodes=[]
 const attr=(n,k)=>n.attrs?.find(a=>a.name===k)?.value
 const cls=(n,c)=>attr(n,'class')?.split(/\s+/u).includes(c)
 const walk=(n,anc=[])=>{nodes.push({n,anc});for(const c of n.childNodes??[])walk(c,[...anc,n])};walk(doc)
 const changes=[]
 const replaceChildren=(n,content)=>changes.push([n.sourceCodeLocation.startTag.endOffset,n.sourceCodeLocation.endTag.startOffset,content])
 for(const {n,anc} of nodes) {
  if(n.tagName==='tbody' && anc.some(x=>attr(x,'data-role')==='matrix')) {
   replaceChildren(n,card.ranking.map(r=>`<tr data-stock-code="${r.code}" data-scored="false"><td>${escape(r.name)} ${r.code}<span class="sub">${escape(r.industry)}・${escape(r.market)}</span></td><td style="color:${r.foreign_lots>0?'var(--orange)':'var(--gloss)'}">${lots(r.foreign_lots)}</td><td style="color:${r.trust_lots>0?'var(--orange)':'var(--gloss)'}">${lots(r.trust_lots)}</td><td style="color:${r.adjusted_return_pct>0?'var(--orange)':'var(--gloss)'}">${pct(r.adjusted_return_pct)}</td><td class="nature">${['① 埋伏股','② 已發動','③ 雙賣風險','④ 法人分歧'][r.quadrant-1]}</td></tr>`).join(''))
  }
  if(n.tagName==='article' && Number(attr(n,'data-quadrant'))>=2) {
   const quadrant=Number(attr(n,'data-quadrant')),stocks=(n.childNodes??[]).filter(x=>cls(x,'q-stock'))
   if(!stocks.length)throw Error('original quadrant missing q-stock template')
   const content=card.ranking.filter(r=>r.quadrant===quadrant).map(r=>`<div class="q-stock" data-stock-code="${r.code}" data-source-status="${escape(r.status)}"><div class="q-head"><span><span class="q-name">${escape(r.name)}</span> <span class="q-code">${r.code}</span><span class="q-tag">${escape(r.status)}</span></span><span class="q-price" style="color:${r.adjusted_return_pct>=0?'var(--orange)':'#B9AE9C'}">${pct(r.adjusted_return_pct)}</span></div></div>`).join('')
   changes.push([stocks[0].sourceCodeLocation.startOffset,stocks.at(-1).sourceCodeLocation.endOffset,content])
  }
  if(cls(n,'register-note')) {
   const loc=n.sourceCodeLocation
   changes.push([loc.endTag.startOffset,loc.endTag.startOffset,`<br>圖卡名單更新：${r066UpdateDate(preparedAt)}。`])
  }
 }
 let html=originalHtml
 for(const [start,end,replacement] of changes.sort((a,b)=>b[0]-a[0]))html=html.slice(0,start)+replacement+html.slice(end)
 return html.replace(/data-issued-at="[^"]*"/u,`data-issued-at="${preparedAt}"`)
}
async function renderPNGs({htmlPath,base,root,directory,reviewDir}) {
 const browser=await chromium.launch({headless:true})
 try {
  const page=await browser.newPage({viewport:{width:1200,height:1400},deviceScaleFactor:1})
  await page.route(/^https?:/u,route=>route.abort())
  await page.goto(`file://${htmlPath}`,{waitUntil:'networkidle'})
  await page.evaluate(async()=>{for(const font of ["900 30px 'Noto Sans TC'","900 30px 'Noto Serif TC'","400 30px Gloock","400 20px PlexMono","700 20px PlexMonoB"])await document.fonts.load(font);await document.fonts.ready})
  const qa=await page.locator('section.card').evaluateAll(cards=>cards.map(c=>({role:c.dataset.role,width:c.offsetWidth,height:c.offsetHeight,overflow:c.scrollHeight-c.clientHeight,footerBottom:c.getBoundingClientRect().bottom-c.querySelector('.foot').getBoundingClientRect().bottom})))
  if(qa.length!==4 || qa.some(c=>c.width!==1080 || c.height!==1080 || c.overflow>0 || c.footerBottom<25))throw Error('R066 render geometry BLOCK '+JSON.stringify(qa))
  fs.mkdirSync(reviewDir,{recursive:true})
  for(const [i,asset] of base.snapshot.assets.entries()) {
   const file=path.join(directory,path.basename(asset.file))
   if(i===1)fs.copyFileSync(path.join(root,path.posix.dirname(base.html),asset.file),file,fs.constants.COPYFILE_EXCL)
   else await page.locator('section.card').nth(i).screenshot({path:file})
   const bytes=fs.readFileSync(file)
   const thumb=await page.evaluate(async b64=>{const img=new Image();img.src='data:image/png;base64,'+b64;await img.decode();const c=document.createElement('canvas');c.width=c.height=240;c.getContext('2d').drawImage(img,0,0,240,240);return c.toDataURL('image/png').split(',')[1]},bytes.toString('base64'))
   fs.writeFileSync(path.join(reviewDir,path.basename(asset.file).replace('.png','-240.png')),Buffer.from(thumb,'base64'),{flag:'wx'})
  }
  return {geometry:qa,fonts:await page.evaluate(()=>[...document.fonts].map(f=>({family:f.family,status:f.status})))}
 }finally{await browser.close()}
}
export async function supplementR066PreflightSources({podcastDir=ROOT,scan,token,fetchImpl=globalThis.fetch}={}) {
 // Only formal-preflight histories missing from the frozen source; no market scan.
 if(scan.metadata.market_as_of_date!=='2026-10-08' || scan.selection_preflight.end_date_exclusive!=='2026-10-09')throw Error('R066 history as-of/end-exclusive mismatch')
 const sourceEvidence=structuredClone(scan.selection_preflight.source_evidence),rankings=rankR066Pool(scan)
 const pool=new Set(Object.values(rankings).flat()),fetched=[],sourceHashes={},requestHashes={}
 const asOfDate=scan.metadata.market_as_of_date,endDateExclusive=scan.selection_preflight.end_date_exclusive
 let guardRefusal
 const evaluate=createFinMindEvaluator({token:token??await loadFinMindToken(),asOfDate,endDateExclusive,sourceHashes,requestHashes,sourceEvidence,fetchImpl:async(url,options)=>{
  if(guardRefusal)throw guardRefusal
  const descriptor=Object.fromEntries(new URL(url).searchParams);delete descriptor.token
  const id=descriptor.data_id
  if(id==='0050') {
   const key='finmind:TaiwanStockPrice:0050',record=sourceEvidence.response_records[key]
   if(JSON.stringify(descriptor)!==JSON.stringify(sourceEvidence.request_descriptors[key]) || record?.kind!=='http_response')throw Error('frozen benchmark descriptor/response unavailable')
   return new Response(record.raw_body,{status:record.http_status})
  }
  if(!pool.has(id))throw Error('history request outside frozen qualified pool')
  try { return await researchFetch(url,options,fetchImpl) }
  catch(error) {if(error instanceof ResearchFinMindBlockedError)guardRefusal=error;throw error}
 }})
 const query=async id=>{
  if(sourceEvidence.response_records[`finmind:TaiwanStockPrice:${id}`])return
  try {await evaluate(id)} finally {if(guardRefusal)throw guardRefusal}
  fetched.push(id)
  sourceEvidence.external_keys=Object.keys(sourceEvidence.response_records).sort()
 }
 for(const id of ['6488','4763','4915'])await query(id)
 let preflight=buildR066Preflight({scan,sourceEvidence})
 while(preflight.gate!=='PASS') {
  const required=Object.values(preflight.quadrants).map(q=>q.unknown_stock_id).filter(id=>id && !sourceEvidence.response_records[`finmind:TaiwanStockPrice:${id}`])
  if(!required.length)break
  for(const id of required)await query(id)
  preflight=buildR066Preflight({scan,sourceEvidence})
 }
 const prefix=`${R066_ROOT}/r066-preflight-sources`,directory=path.join(podcastDir,prefix)
 fs.mkdirSync(directory,{recursive:true})
 const persist=(name,raw)=>{const file=path.join(directory,name);if(fs.existsSync(file)){if(!fs.readFileSync(file).equals(Buffer.from(raw)))throw Error('content-addressed source collision')}else fs.writeFileSync(file,raw,{flag:'wx'})}
 const raw_records={}
 for(const id of fetched){const key=`finmind:TaiwanStockPrice:${id}`,record=sourceEvidence.response_records[key],raw=json(record),digest=sha(raw);persist(`${digest}.json`,raw);raw_records[key]={path:`${prefix}/${digest}.json`,sha256:digest,canonical_sha256:canonicalSha256(record),request:sourceEvidence.request_descriptors[key]}}
 const raw=json(sourceEvidence),digest=sha(raw),source_path=`${prefix}/${digest}.json`;persist(`${digest}.json`,raw)
 const receipt={captured_at:new Date().toISOString(),as_of_date:asOfDate,end_date_exclusive:endDateExclusive,benchmark:'0050 frozen response reused; zero benchmark network requests',fetched_stock_ids:fetched,raw_records,source_path,source_sha256:digest,gate:preflight.gate}
 const receiptRaw=json(receipt),receipt_path=`${prefix}/${sha(receiptRaw)}.json`;persist(path.basename(receipt_path),receiptRaw)
 return {sourceEvidence,source_path,receipt_path,receipt}
}
export async function prepareEP62Reselection({podcastDir=ROOT,sourceEvidence,now=new Date(),render=true}={}) {
 const root=path.resolve(podcastDir),prepared_at=now.toISOString(),authority=validateR066Authority({podcastDir:root,episodeArg:'ep62',issuedAt:prepared_at,now})
 const base=resolveFridayCopyBase({podcastDir:root,episodeArg:'ep62'})
 if(!base.latest || base.snapshot.published_at)throw Error('R066 requires unpublished R064 base')
 const read=rel=>JSON.parse(fs.readFileSync(path.join(root,rel))),scan=read('ep62/biaotai-scan.json')
 const preflight=buildR066Preflight({scan,sourceEvidence:sourceEvidence??scan.selection_preflight.source_evidence,generatedAt:prepared_at})
 const prefix=`${R066_ROOT}/r066-candidates/${prepared_at.replace(/[:.]/gu,'-')}`
 const destination=path.join(root,prefix);fs.mkdirSync(destination,{recursive:true})
 const files={},outputs={},write=(rel,value)=>{const out=`${prefix}/${rel}`,raw=typeof value==='string'?value:json(value);fs.mkdirSync(path.dirname(path.join(root,out)),{recursive:true});fs.writeFileSync(path.join(root,out),raw,{flag:'wx'});files[rel]=out;outputs[rel]=sha(raw)}
 write('ep62/r066-preflight.json',preflight)
 // A failed candidate is a visibly pending proposal; its formal receipt keeps UNKNOWN intact.
 const projected=preflight.gate==='PASS'?preflight:{...preflight,quadrants:Object.fromEntries(['q2','q3','q4'].map(q=>[q,{...preflight.quadrants[q],selected_stock_ids:preflight.rankings[q].slice(0,2)}]))}
 const originalFrozen=read('ep62/frozen-calls.json'),frozen={...originalFrozen,calls:r066CallProjection(scan,projected,originalFrozen),issued:prepared_at}
 frozen.hybrid_selection_authority=structuredClone(originalFrozen.hybrid_selection_authority)
 frozen.hybrid_selection_authority.q2_q4.stock_ids_by_quadrant=Object.fromEntries(['q2','q3','q4'].map(q=>[q,projected.quadrants[q].selected_stock_ids]))
 frozen.note='R066 發布前重選；原凍結席次存背景對照。'
 frozen.hybrid_selection_authority=r066CardProjection(scan,projected,read(base.card)).hybrid_selection_authority
 write('ep62/frozen-calls.json',frozen)
 const originalForecast=read('ep62/forecast-contracts.json'),forecast={...originalForecast,parent_population:'published-calls.json',benchmark:base.snapshot.benchmark,evaluation_order:['data_pending','invalidation','threshold','large_hit_upgrade'],issued_at:prepared_at,contracts:frozen.calls.map(c=>({...originalForecast.contracts.find(t=>t.contract_profile===c.contract_profile),call_id:c.call_id}))}
 forecast.selection_policy={hybrid_selection_authority:structuredClone(frozen.hybrid_selection_authority)}
 write('ep62/forecast-contracts.json',forecast)
 const calls=r066CallProjection(scan,projected,base.snapshot),card=r066CardProjection(scan,projected,read(base.card))
 card.dates.issued_at=prepared_at;card.canonical_frozen_calls_sha256=outputs['ep62/frozen-calls.json'];card.generated_from['frozen-calls.json']=outputs['ep62/frozen-calls.json'];card.generated_from['forecast-contracts.json']=outputs['ep62/forecast-contracts.json'];card.generated_from['r066-preflight.json']=outputs['ep62/r066-preflight.json'];card.r066_authority=authority
 write(base.card,card)
 const html=renderR066Html(fs.readFileSync(path.join(root,base.html),'utf8'),card,prepared_at);write(base.html,html)
 const pngDirectory=path.dirname(path.join(root,files[base.html])),reviewDir=path.join(root,prefix,'thumbnails')
 let qa=null
 if(render)qa=await renderPNGs({htmlPath:path.join(root,files[base.html]),base,root,directory:pngDirectory,reviewDir})
 else for(const asset of base.snapshot.assets)fs.copyFileSync(path.join(root,path.posix.dirname(base.html),asset.file),path.join(pngDirectory,asset.file),fs.constants.COPYFILE_EXCL)
 for(const asset of base.snapshot.assets){const rel=`${path.posix.dirname(base.html)}/${asset.file}`;files[rel]=`${prefix}/${rel}`;outputs[rel]=hashR066File(root,files[rel])}
 const pub={...base.snapshot,disclosure:r066DisclosureProjection(card),calls,issued_at:prepared_at,card_html_sha256:outputs[base.html],assets:base.snapshot.assets.map(a=>({...a,sha256:outputs[`${path.posix.dirname(base.html)}/${a.file}`],bytes:fs.statSync(path.join(root,files[`${path.posix.dirname(base.html)}/${a.file}`])).size}))}
 write('ep62/published-calls.json',pub)
 write('ep62/selection-validation-issuance.json',{schema_version:'ep62-r066-validation-issuance/v1',episode:'ep62',status:'CANDIDATE',prepared_at,original_issuance_sha256:hashR066File(root,'ep62/selection-validation-issuance.json'),calls,policy_sha256:authority.policy_sha256,preflight_sha256:outputs['ep62/r066-preflight.json']})
 const protected_sha256={...base.protected_sha256,...base.outputs,[base.chain_path]:hashR066File(root,base.chain_path),[base.receipt]:hashR066File(root,base.receipt)}
 for(const rel of R066_REVIEW_INPUTS)protected_sha256[rel]=hashR066File(root,rel)
 const acceptance={schema_version:'ep62-r066-acceptance/v1',episode:'ep62',ruling:'R066',prepared_at,authority,base_receipt_sha256:base.base_receipt_sha256,r064_receipt_sha256:hashR066File(root,base.chain_path),parent_sha256:base.latest.sha256,outputs,files,protected_sha256,background_only_codes:['2449','6805','8021'],reviews:[]}
 acceptance.subject=r066Subject(acceptance)
 fs.writeFileSync(path.join(destination,'acceptance.json'),json(acceptance),{flag:'wx'})
 fs.writeFileSync(path.join(destination,'render-qa.json'),json({prepared_at,subject:acceptance.subject,qa,preflight_gate:preflight.gate,official_registration:false}),{flag:'wx'})
 return {status:preflight.gate==='PASS'?'READY_FOR_REVIEW':'PREFLIGHT_BLOCKED',acceptance_path:`${prefix}/acceptance.json`,subject:acceptance.subject,preflight,files,thumbnails:`${prefix}/thumbnails`}
}
if(process.argv[1] && path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
 try {
  const index=process.argv.indexOf('--source-evidence'),sourceEvidence=index<0?undefined:JSON.parse(fs.readFileSync(process.argv[index+1]))
  let supplement
  if(process.argv.includes('--fetch-required-preflight')){if(sourceEvidence)throw Error('choose source replay or supplemental fetch');supplement=await supplementR066PreflightSources({scan:JSON.parse(fs.readFileSync(path.join(ROOT,'ep62/biaotai-scan.json')))})}
  const result=await prepareEP62Reselection({sourceEvidence:supplement?.sourceEvidence??sourceEvidence})
  console.log(JSON.stringify({...result,source_receipt:supplement?.receipt_path,source_path:supplement?.source_path,preflight:{gate:result.preflight.gate,quadrants:result.preflight.quadrants,evaluations:result.preflight.evaluations}},null,2))
 }catch(error){console.error('R066 PREPARE BLOCK: '+error.message);process.exitCode=1}
}
