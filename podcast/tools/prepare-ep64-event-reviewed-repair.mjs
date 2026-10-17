// EP64 development-only source repair; all original feed/calendar/editorial hashes remain pinned.
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import {generateWeeklyTaiwanWatchCalendar,serializeJson,hashText} from './lib/weekly-taiwan-watch.mjs'
import {prepareEventReviewRender} from './prepare-event-review-render.mjs'
const base=process.cwd(), b=path.join(base,'cards-parallel-b'), original=path.join(base,'ep64-biaotai-card/final-runtime/cards/上週大小事開獎'), source=path.join(b,'runtime/source'), output=path.join(b,'runtime/ep64/上週大小事開獎')
fs.mkdirSync(source,{recursive:true})
const feed=JSON.parse(fs.readFileSync(path.join(original,'calendar-feed.json'))), editorial=JSON.parse(fs.readFileSync(path.join(original,'editorial.json')))
if(editorial.review.status!=='pending')throw Error('review repair requires pending source, never carries approval')
const receipts=JSON.parse(fs.readFileSync(path.join(b,'sources/receipts.json')))
const stamp=receipts.at(-1).retrieved_at.replace(/\.\d+(?:\+00:00|Z)$/u,'Z')
const pinned=JSON.parse(fs.readFileSync(path.join(base,'cards-source/event-recipe.json'))).inputs
for(const [name,expected] of Object.entries(pinned))if(hashText(fs.readFileSync(path.join(original,name)))!==expected)throw Error('preserved input drift: '+name)
feed.export.mode='retrospective_correction';feed.export.exported_at=stamp
const added=[]
for(const [key,kind,authority,publisher,claim] of [
 ['twse-mi-20261013','official','twse','臺灣證券交易所','2026-10-13(Tue)官方收盤：台光電'],
 ['moneydj-20261013','news',null,'MoneyDJ','2026-10-13(Tue)盤後：台光電逼近跌停'],
 ['udn-q4-20261015','news',null,'經濟日報','2026-10-15(Thu)台積電第四季美元營收與毛利率指引'],
]){
 const receipt=receipts.find(r=>r.id===key),raw=fs.readFileSync(path.join(b,'sources',key+'.raw'))
 if(hashText(raw)!==receipt.sha256)throw Error('source SHA changed')
 if(kind==='official'){
  const data=JSON.parse(raw);if(data.date!=='20261013'||data.stat!=='OK')throw Error('wrong official date')
  const table=data.tables.find(t=>t.fields?.includes('證券代號')),row=table.data.find(r=>r[0]==='2383')
  const close=Number(row[table.fields.indexOf('收盤價')].replaceAll(',','')),fall=Number(row[table.fields.indexOf('漲跌價差')].replaceAll(',',''))
  if(close!==5545||fall!==605||!String(row[table.fields.indexOf('漲跌(+/-)')]).includes('-'))throw Error('official close differs')
 } else if(key==='moneydj-20261013' ? (!raw.toString().includes('逼近跌停')||!raw.toString().includes('2026-10-13')) : !['523','543','65','67','2026-10-15'].every(t=>raw.toString().includes(t)))throw Error('news anchor absent')
 const src={source_id:key,kind,authority_id:authority,publisher,citation_label:kind==='official'?'證交所':publisher,title:claim,url:receipt.url,published_or_updated_at:key==='udn-q4-20261015'?'2026-10-15':'2026-10-13',retrieved_at:receipt.retrieved_at.replace(/\.\d+(?:\+00:00|Z)$/u,'Z'),raw_sha256:receipt.sha256,retrieval_status:'fetched',retrieval_note:null}
 feed.sources.push(src);added.push(src)
 fs.mkdirSync(path.join(source,'raw'),{recursive:true});fs.writeFileSync(path.join(source,'raw',receipt.sha256+'.json'),raw)
}
const event=feed.candidates.find(x=>x.event_id==='tw-ccl-trust-check-20261012'),before=structuredClone(event)
event.title='材料檢查後台光電轉弱';event.fact='2026-10-13(Tue)台光電（2383）收盤接近跌停。';event.entity_names=['台光電'];event.local_date='2026-10-13';delete event.local_date_end
event.evidence_groups=[{claim_id:'ccl-emc-close-20261013',source_ids:added.filter(s=>s.source_id!=='udn-q4-20261015').map(s=>s.source_id)}]
const bindings=[]
const sec=feed.sources.find(s=>s.source_id==='tsmc-6k-3q26');bindings.push({before:structuredClone(sec)});sec.url=sec.url.replace(/\.raw$/u,'.htm');bindings.at(-1).after=structuredClone(sec)
const guidance=feed.candidates.find(x=>x.event_id==='tw-tsmc-conference-20261015');guidance.evidence_groups[0].source_ids=guidance.evidence_groups[0].source_ids.filter(id=>id!=='udn-tsmc-guidance');guidance.evidence_groups[0].source_ids.push('udn-q4-20261015')
const closeNews=feed.sources.find(s=>s.source_id==='cna-tsmc-close'),closeRaw=fs.readFileSync(path.join(base,'integrate-sources/network/cna-close-1016.raw'));bindings.push({before:structuredClone(closeNews)});closeNews.raw_sha256=hashText(closeRaw);const closeReceipt=JSON.parse(fs.readFileSync(path.join(base,'integrate-sources/source-manifest.json'))).find(s=>s.source_id==='cna-close-1016');if(closeReceipt.sha256!==closeNews.raw_sha256)throw Error('close raw receipt drift');closeNews.retrieved_at=closeReceipt.retrieved_at.replace(/\([A-Za-z]{3}\)/u,'').replace(' ','T').replace(' CST','+08:00');closeNews.title='2026-10-16(Fri)中央社盤後：台積電收2420元';bindings.at(-1).after=structuredClone(closeNews);fs.writeFileSync(path.join(source,'raw',closeNews.raw_sha256+'.json'),closeRaw)
const closeEvent=feed.candidates.find(x=>x.event_id==='tw-tsmc-close-check-20261016'),closeBefore=structuredClone(closeEvent);closeEvent.fact='台積電（2330）2026-10-16(Fri)收2,420元，低於前週收盤。'
const feedRaw=serializeJson(feed), calendar=generateWeeklyTaiwanWatchCalendar(feed,feedRaw),calendarRaw=serializeJson(calendar)
editorial.slots.find(s=>s.event_id===event.event_id).evidence_claim_ids=['ccl-emc-close-20261013']
editorial.slots.find(s=>s.event_id===event.event_id).date_label='2026-10-13(Tue)'
editorial.calendar_sha256=hashText(calendarRaw)
// Keep authorship/review status as original; this is a new retrospective candidate, not a revision of the recording.
const recipe=JSON.parse(fs.readFileSync(path.join(base,'cards-source/event-recipe.json')))
recipe.windows=[]
delete editorial.slots[0].price_window_source_ids;delete editorial.slots[0].date_window_label
const changes=JSON.parse(fs.readFileSync(path.join(b,'event-copy.json')))
for(const change of changes){
 const old=recipe.copy_replacements.find(x=>x.field===change.field)
 if(old)old.after=change.after
 else{
  const [,id,key]=change.field.split('.'),slot=editorial.slots.find(s=>s.event_id===id)
  const labels={'detail-price':'價格反應','detail-price-gate':'價格這關','detail-checkpoint':'下一個檢查','detail-judgment':'目前判斷','detail-individual':'個別差距'}
  recipe.copy_replacements.push({field:change.field,before:labels[key]?slot.details.find(d=>d.label===labels[key]).text:slot[key],after:change.after,reason:'R3 固定角色去重；證據事實留 fact、條件只在末頁講一次。'})
 }
}
for(const [name,body] of [['calendar-feed.json',feedRaw],['calendar.json',calendarRaw],['editorial.json',serializeJson(editorial)]]){fs.writeFileSync(path.join(source,name),body);recipe.inputs[name]=hashText(body)}
// Date-window raw sources remain pinned; original input tree is read only.
for(const s of feed.sources){const p=path.join(original,'raw',s.raw_sha256+'.json');if(fs.existsSync(p))fs.copyFileSync(p,path.join(source,'raw',s.raw_sha256+'.json'))}
fs.writeFileSync(path.join(b,'event-recipe-r3.json'),serializeJson(recipe))
fs.writeFileSync(path.join(b,'source-amendment.json'),serializeJson({scope:'EP64 development retrospective candidate',before,after:event,close_before:closeBefore,close_after:closeEvent,source_rebindings:bindings,added,original_inputs:JSON.parse(fs.readFileSync(path.join(base,'cards-source/event-recipe.json'))).inputs,review_unchanged:editorial.review,recording_unchanged:true}))
prepareEventReviewRender(source,output,recipe)
console.log(output)
