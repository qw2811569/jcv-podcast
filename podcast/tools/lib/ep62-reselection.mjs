import { overlayCleanup } from './ep62-copy-cleanup.mjs'
import { disclosureStockName } from './disclosure-stock-name.mjs'
import { readPromotionState, promotionOriginalFile } from './ep62-promotion-state.mjs'
// R066 seals original EP62 bytes; R3 may promote only the eleven sealed outputs.
import fs from './podcast-native-read-fs.mjs'
import { isNativeReadContextError } from './podcast-native-read-context.mjs'
import path from 'node:path'
import crypto from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { legacySeatRankings, rankPublicSeats, R065_POLICY_SHA256 } from './biaotai-seat-policy.mjs'
import { replayEvaluationsFromSourceEvidence, resolvePrefixFromEvaluationMap } from '../preflight-new-call.mjs'
// This entry froze the pre-fix disclosure grammar. Future candidates use the
// shared corrected rule; sealed legacy bytes remain an exact historical fact.
const LEGACY_DISCLOSURE_ENTRY_SHA256 = '72a992f8996e14839e95a60b49d45385e8ee0103531f061cd88c0f682ce202d3'
export const R066_LINE_SHA256 = '82b3770dfc971cae684c54acf1bb3eaf1d3e6f428d8d7fe49d94511bef47e6a3'
export const EP62_SCAN_SHA256 = '07792caf8655783aa76e4e4c7c747269cf1b4e18cbb94b16fb8305d8328c5379'
export const R066_DEADLINE = '2026-10-12T01:00:00Z'
export const R066_RECEIPT = 'friday-reselections.jsonl'
export const R066_ROOT = 'data/card-jobs/ep62'
export const sha = raw => crypto.createHash('sha256').update(raw).digest('hex')
export const json = value => JSON.stringify(value,null,2)+'\n'
export const R066_REVIEW_INPUTS = ['ep62/q3-confirmation-shadow-issuance.json','ep62/q3-confirmation-shadow-population.json','ep62/card-process-receipt.json','ep62/visual-signoff.json','ep62/audience-brief.json','card-format-system.md','audience-and-tone.md','voice-profile-奎叔.md']
const requireThat = (ok,message) => {if(!ok)throw Error(`R066_RESELECTION BLOCK: ${message}`)}
export function readR066Bytes(root,rel) {
 requireThat(typeof rel==='string' && !path.isAbsolute(rel) && !rel.split(/[\\/]/u).some(s=>!s || s==='..' || s==='.'),'invalid relative path')
 const file=path.join(root,rel)
 requireThat(fs.realpathSync(path.dirname(file))===path.dirname(file),'symlink parent')
 const stat=fs.lstatSync(file)
 requireThat(stat.isFile() && !stat.isSymbolicLink() && stat.size>0,`missing regular file ${rel}`)
 return fs.readFileSync(file)
}
export const readR066Json = (root,rel) => JSON.parse(readR066Bytes(root,rel))
export const hashR066File = (root,rel) => sha(readR066Bytes(root,rel))
export function validateR066Authority({podcastDir,episodeArg,issuedAt,now=new Date()}={}) {
 requireThat(episodeArg==='ep62','R066 only permits ep62')
 const at=Date.parse(issuedAt)
 requireThat(Number.isFinite(at) && at>=Date.parse('2026-10-11T00:00:00+08:00') && at<Date.parse(R066_DEADLINE) && at<=now.valueOf(),'registration outside R066 window or in future')
 const raw=readR066Bytes(podcastDir,'decisions/owner-rulings.jsonl')
 const line=raw.toString().match(/[^\n]*\n/gu)?.[63]
 requireThat(line && sha(line)===R066_LINE_SHA256,'owner line 64 SHA (including LF) mismatch')
 const ruling=JSON.parse(line)
 requireThat(ruling.id==='R066' && ruling.owner_words_verbatim===true && ruling.scope==='EP62','owner ruling identity mismatch')
 requireThat(hashR066File(podcastDir,'ep62/biaotai-scan.json')===EP62_SCAN_SHA256,'frozen scan drift')
 const policyPath='data/biaotai-policy-q34-r7-2026-10-11.json'
 requireThat(hashR066File(podcastDir,policyPath)===R065_POLICY_SHA256,'r7 policy drift')
 const policy=readR066Json(podcastDir,policyPath),q2=policy.public_seat_selection.q2_policy
 requireThat(hashR066File(podcastDir,q2.path)===q2.sha256,'Q2 r2 seat policy drift')
 return {ruling:'R066',ruling_path:'decisions/owner-rulings.jsonl',ruling_line:64,ruling_sha256:R066_LINE_SHA256,scan_path:'ep62/biaotai-scan.json',scan_sha256:EP62_SCAN_SHA256,policy_path:policyPath,policy_sha256:R065_POLICY_SHA256,q2_policy_path:q2.path,q2_policy_sha256:q2.sha256}
}
export function rankR066Pool(scan) {
 requireThat(scan.metadata?.episode===62,'pool episode is not EP62')
 const legacy=legacySeatRankings(scan),byId=new Map(scan.evidence.map(r=>[String(r.stock_id),r]))
 return Object.fromEntries(['q2','q3','q4'].map(q=>[q,rankPublicSeats(legacy[q].map(id=>{
  requireThat(byId.has(id),`missing evidence ${id}`);return byId.get(id)
 }),Number(q.slice(1))).map(r=>String(r.stock_id))]))
}
export function buildR066Preflight({scan,sourceEvidence,generatedAt=new Date().toISOString()}={}) {
 const rankings=rankR066Pool(scan),asOf=scan.metadata.market_as_of_date,endExclusive=scan.selection_preflight.end_date_exclusive
 const evaluations={},quadrants={}
 for(const q of ['q2','q3','q4']) {
  const ids=[];let passed=0
  for(const id of rankings[q]) {
   if(passed>=2)break
   const value=replayEvaluationsFromSourceEvidence({sourceEvidence,stockIds:[id],asOfDate:asOf,endDateExclusive:endExclusive})[id]
   evaluations[id]=value;ids.push(id)
   if(value.status==='UNKNOWN')break
   if(value.status==='PASS')passed++
  }
  quadrants[q]=resolvePrefixFromEvaluationMap(ids,evaluations)
 }
 return {schema_version:'ep62-r066-preflight/v1',episode:'ep62',generated_at:generatedAt,scan_sha256:EP62_SCAN_SHA256,policy_sha256:R065_POLICY_SHA256,gate:Object.values(quadrants).every(q=>q.gate==='PASS')?'PASS':'FAIL',as_of_date:asOf,end_date_exclusive:endExclusive,rankings,quadrants,evaluations,source_evidence:sourceEvidence}
}
export function verifyR066Preflight(scan,receipt) {
 const replay=buildR066Preflight({scan,sourceEvidence:receipt.source_evidence,generatedAt:receipt.generated_at})
 requireThat(isDeepStrictEqual(receipt,replay),'formal preflight cannot be replayed from immutable source')
 requireThat(receipt.gate==='PASS','formal preflight contains UNKNOWN; cannot freeze')
 return receipt
}
const canonical = x => Array.isArray(x)?x.map(canonical):x && typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])])):x
export const r066Subject = a => sha(JSON.stringify(canonical(Object.fromEntries(Object.entries(a).filter(([k])=>!['subject','reviews'].includes(k))))))
function signature(text,key) {
 const plain=text.replace(/```[^\n]*\n[\s\S]*?```/gu,'').replace(/^>.*$/gmu,'')
 const hits=[...plain.matchAll(new RegExp(`^${key}: *([^\\s]+) *$`,'gmu'))]
 return hits.length===1?hits[0][1]:null
}
export function verifyR066Reviews(root,acceptance) {
 requireThat(acceptance.subject===r066Subject(acceptance),'subject mismatch')
 requireThat(Array.isArray(acceptance.reviews) && isDeepStrictEqual(acceptance.reviews.map(r=>r.reviewer).sort(),['Claude','Codex']),'need Codex and Claude ACCEPT')
 for(const r of acceptance.reviews){
  requireThat(r.path.startsWith(`${R066_ROOT}/`) && hashR066File(root,r.path)===r.sha256,'review bytes drift')
  const text=readR066Bytes(root,r.path).toString()
  requireThat(signature(text,'REVIEWER')===r.reviewer && signature(text,'CARD_REVIEW_VERDICT')==='ACCEPT' && signature(text,'CARD_SUBJECT_SHA256')===acceptance.subject && signature(text,'COPY_VISUAL_1080_240')==='PASS',`${r.reviewer} missing same subject visual ACCEPT`)
 }
}

export function r066CallProjection(scan,preflight,original) {
 const byId=new Map(scan.evidence.map(row=>[String(row.stock_id),row]))
 return ['q2','q3','q4'].flatMap(q=>preflight.quadrants[q].selected_stock_ids.map(code=>{
  const row=byId.get(code),quadrant=Number(q.slice(1))
  const template=original.calls.find(c=>Number(c.quadrant)===quadrant)
  requireThat(template && row,`missing frozen call template/evidence ${code}`)
  const call={...structuredClone(template),call_id:`EP62-${code}`,code}
  if(Object.hasOwn(call,'name'))call.name=row.name
  if(Object.hasOwn(call,'group'))call.group=row.name
  if(Object.hasOwn(call,'named_constituents'))call.named_constituents=[`${code} ${row.name}`]
  if(call.attribution){
   const m=row.metrics,q12=row.gates?.quadrant_1_2??{}
   Object.assign(call.attribution,{q:m.q_weaker_side_over_adv,foreign_lots:m.foreign_lots,trust_lots:m.trust_lots,recent2_foreign:m.recent2_foreign_lots,recent2_trust:m.recent2_trust_lots,price_state:m.price_state,raw_return_pct:m.raw_return_pct,excess_pct_points:m.excess_pct_points,avg_daily_volume_lots:m.avg_daily_volume_lots,industry:row.industry,q2_entry_class:q12.raw_price_stage==='q2'?q12.entry_class??null:null,q2_entry_rule_id:q12.raw_price_stage==='q2'?q12.q2_entry_gate?.rule_id??null:null,q2_entry_gate_pass:q12.raw_price_stage==='q2'?q12.q2_entry_gate_pass??null:null})
  }
  return call
 }))
}
export function r066CardProjection(scan,preflight,oldCard) {
 const card=structuredClone(oldCard),byId=new Map(scan.evidence.map(r=>[String(r.stock_id),r]))
 card.ranking=['q2','q3','q4'].flatMap(q=>preflight.quadrants[q].selected_stock_ids.map(code=>{
  const r=byId.get(code),quadrant=Number(q.slice(1)),template=oldCard.ranking.find(x=>x.quadrant===quadrant)
  return {...structuredClone(template),code,name:r.name,market:r.market,industry:r.industry,foreign_lots:r.metrics.foreign_lots,trust_lots:r.metrics.trust_lots,adjusted_return_pct:r.metrics.adjusted_return_pct}
 }))
 card.empty_quadrants=[1,2,3,4].filter(q=>!card.ranking.some(r=>r.quadrant===q))
 card.matrix=card.ranking.map(r=>({...structuredClone(oldCard.matrix.find(x=>x.quadrant===r.quadrant)),code:r.code,name:r.name}))
 card.hybrid_selection_authority.q2_q4.stock_ids_by_quadrant=Object.fromEntries(['q2','q3','q4'].map(q=>[q,preflight.quadrants[q].selected_stock_ids]))
 card.hybrid_selection_authority.copy_bindings.cover_non_q1_count.value=card.ranking.length
 card.variant_note='R066：同份凍結掃描，發布前重選②③④。舊席次只留背景對照。'
 return card
}
export const r066UpdateDate=at=>{const d=new Date(at),date=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).format(d),day=new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Taipei',weekday:'short'}).format(d);return `${date}(${day})`}
export function r066DisclosureProjection(card, {legacy=false}={}) {
 // Match freeze-published-calls' retrospective matrix fields and visible-name rule.
 return card.ranking.map(r=>{
  const name=disclosureStockName(`${r.name} ${r.code}`,r.code,{legacy})
  return {code:r.code,name,card_role:'matrix',layer:'retrospective',nature:['① 埋伏股','② 已發動','③ 雙賣風險','④ 法人分歧'][r.quadrant-1],scored:false,is_recommendation:false,note:'卡③籌碼矩陣＝回顧已發生法人籌碼，不是下週承諾（§2.2.6 R14）'}
 })
}
function fixedArtifactSet(base) {
 return [base.html,base.card,...base.snapshot.assets.map(a=>`${path.posix.dirname(base.html)}/${a.file}`),...['published-calls','frozen-calls','forecast-contracts','selection-validation-issuance','r066-preflight'].map(n=>`ep62/${n}.json`)].sort()
}
function validateCandidate(root,a,base,{reviews=true,sealed=null,promotion=null}={}) {
 const original=rel=>promotionOriginalFile(promotion,rel)
 requireThat(a.schema_version==='ep62-r066-acceptance/v1' && a.episode==='ep62' && a.ruling==='R066','candidate schema/scope')
 const authority=validateR066Authority({podcastDir:root,episodeArg:a.episode,issuedAt:a.prepared_at})
 requireThat(isDeepStrictEqual(a.authority,authority),'authority pins mismatch')
 requireThat(base.latest?.ruling==='R064' && base.snapshot?.published_at===null,'requires unpublished R064 base')
 requireThat(a.base_receipt_sha256===base.base_receipt_sha256 && a.r064_receipt_sha256===hashR066File(root,base.chain_path) && a.parent_sha256===base.latest.sha256,'base FROZEN/R064 chain mismatch')
 requireThat(isDeepStrictEqual(Object.keys(a.outputs).sort(),fixedArtifactSet(base)) && isDeepStrictEqual(Object.keys(a.files).sort(),fixedArtifactSet(base)),'artifact keyset drift')
 requireThat(a.subject===r066Subject(a),'candidate subject drift')
 const expectedProtected={...base.protected_sha256,...base.outputs,[base.chain_path]:hashR066File(root,base.chain_path),[base.receipt]:hashR066File(root,base.receipt)}
 for(const rel of R066_REVIEW_INPUTS)expectedProtected[rel]=sealed?a.protected_sha256[rel]:hashR066File(root,rel)
 requireThat(isDeepStrictEqual(a.protected_sha256,expectedProtected),'protected original set drift')
 for(const [rel,value] of Object.entries(expectedProtected)) {
  // R064 already verifies archived cross-episode sources; those may legally advance later.
  if(sealed)requireThat(hashR066File(root,sealed.original_files[rel])===value,`old archive drift ${rel}`)
  if(!sealed || !R066_REVIEW_INPUTS.includes(rel)) {
   if(rel.startsWith('ep62/') || rel.startsWith(R066_ROOT) || !rel.includes('/'))requireThat(hashR066File(root,original(rel))===value,`original bytes drift ${rel}`)
  }
 }
 for(const [rel,value] of Object.entries(a.outputs)) {
  requireThat(a.files[rel].startsWith(`${R066_ROOT}/r066-candidates/`) && hashR066File(root,a.files[rel])===value,`candidate bytes drift ${rel}`)
 }
 const scan=readR066Json(root,authority.scan_path),preflight=readR066Json(root,a.files['ep62/r066-preflight.json'])
 verifyR066Preflight(scan,preflight)
 const pub=readR066Json(root,a.files['ep62/published-calls.json']),frozen=readR066Json(root,a.files['ep62/frozen-calls.json']),forecast=readR066Json(root,a.files['ep62/forecast-contracts.json']),card=readR066Json(root,a.files[base.card])
 requireThat(isDeepStrictEqual(pub.calls,r066CallProjection(scan,preflight,base.snapshot)),'published calls not exact frozen-evidence projection')
 requireThat(isDeepStrictEqual(frozen.calls,r066CallProjection(scan,preflight,readR066Json(root,original('ep62/frozen-calls.json')))),'frozen calls not exact evidence projection')
 const oldForecast=readR066Json(root,original('ep62/forecast-contracts.json'))
 requireThat(isDeepStrictEqual(forecast.profile_snapshots,oldForecast.profile_snapshots) && isDeepStrictEqual(forecast.window,oldForecast.window),'profile/window changed')
 requireThat(isDeepStrictEqual(forecast.contracts,pub.calls.map(c=>{const t=oldForecast.contracts.find(x=>x.contract_profile===frozen.calls.find(f=>f.code===c.code).contract_profile);return {...t,call_id:c.call_id}})),'forecast contracts drift')
 requireThat(forecast.parent_population==='published-calls.json' && isDeepStrictEqual(forecast.evaluation_order,['data_pending','invalidation','threshold','large_hit_upgrade']) && forecast.benchmark===base.snapshot.benchmark,'reveal contract connection mismatch')
 const expectedCard=r066CardProjection(scan,preflight,readR066Json(root,original(base.card)))
 expectedCard.dates.issued_at=a.prepared_at
 expectedCard.canonical_frozen_calls_sha256=a.outputs['ep62/frozen-calls.json']
 expectedCard.generated_from['frozen-calls.json']=a.outputs['ep62/frozen-calls.json']
 expectedCard.generated_from['forecast-contracts.json']=a.outputs['ep62/forecast-contracts.json']
 expectedCard.generated_from['r066-preflight.json']=a.outputs['ep62/r066-preflight.json']
 expectedCard.r066_authority=authority
 requireThat(isDeepStrictEqual(card,expectedCard),'card-data changed outside reselection projection')
 requireThat(isDeepStrictEqual(frozen.hybrid_selection_authority,card.hybrid_selection_authority) && isDeepStrictEqual(forecast.selection_policy,{hybrid_selection_authority:card.hybrid_selection_authority}),'contract/frozen hybrid authority differs from new card')
 const oldPub={...base.snapshot,disclosure:r066DisclosureProjection(card,{legacy:sealed?.sha256===LEGACY_DISCLOSURE_ENTRY_SHA256}),calls:pub.calls,issued_at:a.prepared_at,card_html_sha256:a.outputs[base.html],assets:base.snapshot.assets.map(x=>({...x,sha256:a.outputs[`${path.posix.dirname(base.html)}/${x.file}`],bytes:readR066Bytes(root,a.files[`${path.posix.dirname(base.html)}/${x.file}`]).length}))}
 requireThat(isDeepStrictEqual(pub,oldPub),'snapshot changed beyond new seats and artifacts')
 const newHtml=readR066Bytes(root,a.files[base.html]).toString(),oldHtml=readR066Bytes(root,original(base.html)).toString()
 const role=h=>{const start=h.lastIndexOf('<section',h.indexOf('data-role="reveal"'));return h.slice(start,h.indexOf('</section>',start)+10)}
 const coverFooter=h=>h.match(/<section[^>]*data-role="cover"[\s\S]*?<div class="foot">([\s\S]*?)<\/div>/u)?.[1]
 requireThat(coverFooter(newHtml)===coverFooter(oldHtml) && coverFooter(newHtml)?.includes('觀念分享 · 非投資建議') && coverFooter(newHtml)?.includes('四象限看位置，不是買進排序'),'cover footer DESIGN LOCK drift')
 requireThat((newHtml.match(/圖卡名單更新/gu)??[]).length===1 && newHtml.match(/<p class="register-note">([\s\S]*?)<\/p>/u)?.[1].includes(`圖卡名單更新：${r066UpdateDate(a.prepared_at)}。`),'update note must occur once on ranking with actual Taipei date')
 requireThat(role(newHtml)===role(oldHtml),'EP60 opening page changed')
 requireThat(newHtml.includes(card.presentation.q1_research_conclusion),'Q1 copy lost')
 for(const code of ['2449','6805','8021'])requireThat(!newHtml.includes(`data-stock-code="${code}"`),'old seat remains on public card')
 for(const code of pub.calls.map(c=>c.code))requireThat(newHtml.includes(`data-stock-code="${code}"`),`new seat missing on card ${code}`)
 const opening=base.snapshot.assets.find(x=>/-02-上週開獎\.png$/u.test(x.file))
 requireThat(opening && a.outputs[`${path.posix.dirname(base.html)}/${opening.file}`]===opening.sha256,'EP60 opening PNG changed')
 const issuance=readR066Json(root,a.files['ep62/selection-validation-issuance.json'])
 requireThat(issuance.schema_version==='ep62-r066-validation-issuance/v1' && isDeepStrictEqual(issuance.calls,pub.calls) && issuance.original_issuance_sha256===hashR066File(root,original('ep62/selection-validation-issuance.json')),'new validation issuance mismatch')
 requireThat(isDeepStrictEqual(a.background_only_codes,['2449','6805','8021']),'background-only list drift')
 if(reviews)verifyR066Reviews(root,a)
 return {preflight,pub,frozen,forecast,card}
}
export function freezeR066Reselection({podcastDir,episodeArg,acceptedPath,base,now=new Date()}={}) {
 let lock
 try {
  requireThat(episodeArg==='ep62','R066 only permits ep62')
  requireThat(now.valueOf()<Date.parse(R066_DEADLINE),'window already opened; do not register')
  requireThat(acceptedPath?.startsWith(`${R066_ROOT}/r066-candidates/`),'acceptance path outside candidate namespace')
  lock=path.join(podcastDir,R066_ROOT,'.r066-writer');fs.mkdirSync(lock)
 }catch(error){ if (isNativeReadContextError(error)) throw error;return {status:'BLOCKED',error:error.message}}
 try {
  const a=readR066Json(podcastDir,acceptedPath),values=validateCandidate(podcastDir,a,base)
  const chain=`${R066_ROOT}/${R066_RECEIPT}`,version=`${R066_ROOT}/reselection-versions/${a.subject}`
  requireThat(!fs.existsSync(path.join(podcastDir,chain)) && !fs.existsSync(path.join(podcastDir,`${R066_ROOT}/reselection-versions`)),'reselection already exists; no second registration')
  const originals={}
  for(const [rel,value] of Object.entries(a.protected_sha256)) {
   const target=`${version}/originals/${rel}`
   const source=rel.startsWith('ep62/') || rel.startsWith(R066_ROOT) || !rel.includes('/')?rel:`${R066_ROOT}/copy-versions/base-${base.base_receipt_sha256}/sources/${rel}`
   requireThat(hashR066File(podcastDir,source)===value,`archive source drift ${rel}`)
   fs.mkdirSync(path.dirname(path.join(podcastDir,target)),{recursive:true});fs.copyFileSync(path.join(podcastDir,source),path.join(podcastDir,target),fs.constants.COPYFILE_EXCL);originals[rel]=target
  }
  const files={}
  for(const rel of Object.keys(a.files)) {
   const target=`${version}/after/${rel}`;fs.mkdirSync(path.dirname(path.join(podcastDir,target)),{recursive:true});fs.copyFileSync(path.join(podcastDir,a.files[rel]),path.join(podcastDir,target),fs.constants.COPYFILE_EXCL);files[rel]=target
  }
  const entry={schema_version:'ep62-r066-reselection/v1',episode:'ep62',ruling:'R066',frozen_at:now.toISOString(),subject:a.subject,authority:a.authority,base_receipt_sha256:a.base_receipt_sha256,r064_receipt_sha256:a.r064_receipt_sha256,parent_sha256:a.parent_sha256,acceptance:{path:acceptedPath,sha256:hashR066File(podcastDir,acceptedPath)},outputs:a.outputs,files,original_files:originals,protected_sha256:a.protected_sha256,background_only_codes:a.background_only_codes}
  entry.sha256=sha(JSON.stringify(entry))
  fs.writeFileSync(path.join(podcastDir,version,'receipt.json'),JSON.stringify(entry)+'\n',{flag:'wx'})
  fs.appendFileSync(path.join(podcastDir,chain),JSON.stringify(entry)+'\n',{flag:'ax'})
  resolveR066Reselection({podcastDir,episodeArg,base})
  return {status:'FROZEN',receipt:chain,sha256:entry.sha256,subject:entry.subject,codes:values.pub.calls.map(c=>c.code)}
 }catch(error){ if (isNativeReadContextError(error)) throw error;return {status:'BLOCKED',error:error.message}}
 finally{fs.rmdirSync(lock)}
}
export function resolveR066Reselection({podcastDir,episodeArg,base,promotionRecovery=false,copyCleanupRecovery=false}={}) {
 const promotion=episodeArg==='ep62'?readPromotionState(podcastDir,{allowPending:promotionRecovery,verifyLive:!promotionRecovery,copyCleanupRecovery}):null
 const chain=`data/card-jobs/${episodeArg}/${R066_RECEIPT}`,versionRoot=`data/card-jobs/${episodeArg}/reselection-versions`
 if(!fs.existsSync(path.join(podcastDir,chain))) {
  requireThat(!fs.existsSync(path.join(podcastDir,versionRoot)),'reselection chain missing; cannot fall back')
  return base
 }
 requireThat(episodeArg==='ep62','R066 cannot apply to another episode')
 const raw=readR066Bytes(podcastDir,chain).toString(),lines=raw.split('\n')
 requireThat(lines.length===2 && lines[1]==='','single complete append-only registration required')
 const e=JSON.parse(lines[0]),{sha256:digest,...body}=e
 requireThat(e.schema_version==='ep62-r066-reselection/v1' && e.episode==='ep62' && e.ruling==='R066' && digest===sha(JSON.stringify(body)),'reselection receipt integrity')
 validateR066Authority({podcastDir,episodeArg,issuedAt:e.frozen_at})
 requireThat(fs.readdirSync(path.join(podcastDir,versionRoot)).join(',')===e.subject,'reselection index drift')
 requireThat(readR066Bytes(podcastDir,`${versionRoot}/${e.subject}/receipt.json`).toString()===raw,'registration seal drift')
 requireThat(hashR066File(podcastDir,e.acceptance.path)===e.acceptance.sha256,'acceptance bytes drift')
 const a=readR066Json(podcastDir,e.acceptance.path),v=validateCandidate(podcastDir,a,base,{sealed:e,promotion})
 requireThat(Date.parse(e.frozen_at)>=Date.parse(a.prepared_at),'frozen_at precedes preparation')
 for(const key of ['subject','authority','base_receipt_sha256','r064_receipt_sha256','parent_sha256','outputs','protected_sha256','background_only_codes'])requireThat(isDeepStrictEqual(e[key],a[key]),`receipt field drift ${key}`)
 requireThat(isDeepStrictEqual(Object.keys(e.files).sort(),Object.keys(a.files).sort()) && isDeepStrictEqual(Object.keys(e.original_files).sort(),Object.keys(a.protected_sha256).sort()),'archive keyset drift')
 for(const [rel,value] of Object.entries(e.outputs))requireThat(e.files[rel]===`${versionRoot}/${e.subject}/after/${rel}` && hashR066File(podcastDir,e.files[rel])===value,`new artifact archive drift ${rel}`)
 for(const [rel,value] of Object.entries(e.protected_sha256))requireThat(e.original_files[rel]===`${versionRoot}/${e.subject}/originals/${rel}` && hashR066File(podcastDir,e.original_files[rel])===value,`old archive drift ${rel}`)
 return resolveR066Publication(podcastDir,overlayCleanup(podcastDir,{...base,reselection:e,promotion:promotion?.completed?promotion.entries.at(-1):null,artifact_files:promotion?.completed?Object.fromEntries(Object.keys(e.files).map(rel=>[rel,rel])):e.files,outputs:{...base.outputs,...e.outputs},snapshot:v.pub,r066_preflight:v.preflight,r066_card:v.card,forecast:v.forecast,frozen_calls:v.frozen},{recovery:copyCleanupRecovery}))
}
export function checkR066Candidate({podcastDir,acceptedPath,base,reviews=false}={}) {
 const a=readR066Json(podcastDir,acceptedPath)
 return validateCandidate(podcastDir,a,base,{reviews})
}

const publicationStrip = value => {
 const clone=structuredClone(value)
 for(const key of ['published_at','published_urls','published_versions','scored_population_union'])delete clone[key]
 return clone
}
function validPublicationSnapshot(next,current) {
 requireThat(isDeepStrictEqual(publicationStrip(next),publicationStrip(current)),'publication changed immutable selection/artifact bytes')
 requireThat(Array.isArray(next.published_versions) && next.published_versions.length>0,'publication versions missing')
 const prior=current.published_versions??[]
 requireThat(next.published_versions.length>=prior.length,'publication history truncated')
 for(const [i,version] of prior.entries()) {
  const withoutProof=v=>Object.fromEntries(Object.entries(v).filter(([key])=>key!=='proof'))
  requireThat(isDeepStrictEqual(withoutProof(next.published_versions[i]),withoutProof(version)),'publication history changed')
 }
 for(const [i,v] of next.published_versions.entries())requireThat(v.version===i+1 && v.card_html_sha256===current.card_html_sha256 && isDeepStrictEqual(v.calls,current.calls.map(c=>c.code)),'publication attempted to score old seats or wrong HTML')
 requireThat(next.published_at===next.published_versions[0].published_at && isDeepStrictEqual(next.published_urls,next.published_versions.map(v=>v.url).filter(Boolean)) && isDeepStrictEqual(next.scored_population_union,[...new Set(next.published_versions.flatMap(v=>v.calls))]),'publication metadata mirrors drift')
}
function resolveR066Publication(root,effective) {
 const prefix=`${R066_ROOT}/reselection-versions/${effective.reselection.subject}`,chain=`${prefix}/publications.jsonl`,directory=`${prefix}/publication-versions`
 if(!fs.existsSync(path.join(root,chain))){requireThat(!fs.existsSync(path.join(root,directory)),'publication chain missing');return effective}
 const raw=readR066Bytes(root,chain).toString();requireThat(raw.endsWith('\n'),'publication chain truncated')
 const entries=raw.trimEnd().split('\n').map(JSON.parse)
 requireThat(isDeepStrictEqual(fs.readdirSync(path.join(root,directory)).sort(),entries.map((_,i)=>String(i+1)).sort()),'publication index drift')
 let parent=effective.reselection.sha256,next=effective.snapshot
 for(const [i,e] of entries.entries()) {
  const {sha256:digest,...body}=e
  requireThat(e.schema_version==='ep62-r066-publication/v1' && e.parent_sha256===parent && e.reselection_sha256===effective.reselection.sha256 && digest===sha(JSON.stringify(body)),'publication receipt drift')
  requireThat(e.file===`${directory}/${i+1}/published-calls.json` && hashR066File(root,e.file)===e.file_sha256,'publication snapshot drift')
  const snap=readR066Json(root,e.file);validPublicationSnapshot(snap,next)
  next=snap;parent=digest
 }
 const latest=entries.at(-1)
 return {...effective,snapshot:next,artifact_files:{...effective.artifact_files,'ep62/published-calls.json':latest.file},outputs:{...effective.outputs,'ep62/published-calls.json':latest.file_sha256}}
}
export function appendR066Publication({podcastDir,effective,snapshot,now=new Date()}={}) {
 requireThat(effective.reselection?.episode==='ep62','missing sealed R066 registration')
 const fresh=resolveR066Publication(podcastDir,overlayCleanup(podcastDir,{...effective,snapshot:readR066Json(podcastDir,effective.reselection.files['ep62/published-calls.json'])}))
 requireThat(isDeepStrictEqual(fresh.snapshot,effective.snapshot),'publication caller is stale')
 validPublicationSnapshot(snapshot,fresh.snapshot)
 const prefix=`${R066_ROOT}/reselection-versions/${effective.reselection.subject}`,chain=`${prefix}/publications.jsonl`
 const entries=fs.existsSync(path.join(podcastDir,chain))?readR066Bytes(podcastDir,chain).toString().trimEnd().split('\n').map(JSON.parse):[]
 const file=`${prefix}/publication-versions/${entries.length+1}/published-calls.json`
 fs.mkdirSync(path.dirname(path.join(podcastDir,file)),{recursive:true});fs.writeFileSync(path.join(podcastDir,file),json(snapshot),{flag:'wx'})
 const entry={schema_version:'ep62-r066-publication/v1',at:now.toISOString(),reselection_sha256:effective.reselection.sha256,parent_sha256:entries.at(-1)?.sha256??effective.reselection.sha256,file,file_sha256:hashR066File(podcastDir,file)}
 entry.sha256=sha(JSON.stringify(entry));fs.appendFileSync(path.join(podcastDir,chain),JSON.stringify(entry)+'\n')
 return entry
}
