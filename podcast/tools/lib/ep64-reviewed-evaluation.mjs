// One bounded projection shared by the EP64 producer and historical readers.
// Published calls, verdicts and the internal draft roster remain immutable inputs.
import { activeRepairReleaseRows, readActiveRepairRevision } from './ep64-repair-revision.mjs'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { readForecastRoleRenderedText, readCardRoleRenderedTextDetails } from './forecast-role-rendered-text.mjs'
import { extractForecastRoleStockCodes } from './forecast-role-stock-codes.mjs'
import { fridayArtifactFileForPath } from './friday-copy-amendment.mjs'
import { validateFridayQualitative, verifyFridayQualitativeSources } from './friday-reviewed-qualitative.mjs'
const historicalPins=JSON.parse(fs.readFileSync(new URL('./ep64-reviewed-historical-pins.json',import.meta.url)))
export const REVIEWED_EVALUATION_PATH = 'ep64/reviewed-evaluation-disposition.json'
export const REVIEWED_EVALUATION_SCHEMA = 'ep64-reviewed-evaluation-v1'
export const FORMAL_EVALUATION_SCHEMA = 'ep64-reviewed-evaluation-v2'
export const isFormalReviewedEvaluation = card => card?.reviewed_presentation?.evaluation_disposition?.schema_version === FORMAL_EVALUATION_SCHEMA && card.reviewed_presentation.evaluation_disposition.mode === 'formal_scoring' && card.reviewed_presentation.evaluation_disposition.evaluation_eligible === true
const CARD = 'ep64/下週族群風向/card-data.json'
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
const demand = (ok, why) => { if (!ok) throw Error(`EP64 reviewed evaluation: ${why}`) }
const eq = (a,b) => isDeepStrictEqual(a,b)
export function deriveReviewedEvaluation(card) {
 const view = validateFridayQualitative(card,{evaluation:{start:card.dates.actual_start,end:card.dates.as_of}})
 demand(eq(view.roster_codes,['6278','8210','3131','6526','8112']),'bounded observation roster differs')
 const callIds = card.score.items.map(row=>row.call_id)
 demand(eq(callIds,['EP62-6672','EP62-4979','EP62-6488','EP62-4763','EP62-4915']),'bounded EP62 population differs')
 const q4ids = ['EP62-4763','EP62-4915']
 const q4 = structuredClone(card.q4_disclosure)
 demand(eq(Object.keys(historicalPins.files).sort(),[...q4.record_source.published_calls,...q4.record_source.verdicts].sort()),'historical source closure differs')
 const records=pairs=>{
  const rows=pairs.flatMap(pair=>pair.calls)
  demand(new Set(rows.map(row=>row.call_id)).size===rows.length,'duplicate Q4 call ID')
  const counts=rows.reduce((sum,row)=>{
   demand(['大中','中','平手','失準'].includes(row.verdict),'unknown Q4 verdict')
   if(['大中','中'].includes(row.verdict)) sum.hit_count++
   else if(row.verdict==='平手') sum.tie_count++
   else sum.miss_count++
   return sum
  },{hit_count:0,tie_count:0,miss_count:0})
  return {published_count:rows.length,opened_count:rows.length,pending_count:0,tie_count:counts.tie_count,hit_count:counts.hit_count,miss_count:counts.miss_count,effective_denominator:counts.hit_count+counts.miss_count}
 }
 const old=records(q4.opened_pairs)
 demand(eq(q4.historical_record,old) && old.published_count===26 && old.hit_count===16 && old.tie_count===3 && old.miss_count===7,'original Q4 rows/record differ')
 const formal = isFormalReviewedEvaluation(card)
 const removed = q4.opened_pairs.flatMap(pair=>pair.calls).filter(row=>q4ids.includes(row.call_id))
 demand(eq(removed.map(row=>row.call_id),q4ids) && removed.every(row=>row.verdict==='中' && row.verdict_file==='ep64/verdicts.computed.json'),'Q4 exclusions differ')
 if (!formal) {
 q4.opened_pairs = q4.opened_pairs.map(pair=>({...pair,calls:pair.calls.filter(row=>!q4ids.includes(row.call_id))})).filter(pair=>pair.calls.length)
 q4.historical_record=records(q4.opened_pairs)
 const effective=q4.historical_record
 demand(effective.published_count===old.published_count-removed.length && effective.hit_count===old.hit_count-removed.length,'Q4 subtraction differs')
 q4.card_copy=`④ 歷史 ${effective.published_count} 筆：${effective.hit_count} 中、${effective.tie_count} 平手、${effective.miss_count} 失準。`
 q4.publication_proof_note='EP62 原週開盤後發布；本輪追加排除其兩筆 Q4 開獎，不改原始 published-calls 或 verdicts。'
 }
 const refs=[view.original_card_ref,...Object.values(view.evidence_refs),'ep62/published-calls.json','scoring-population.json','verdicts.computed.json','research-mainline-shadow-issuance.json']
 const source_refs=Object.fromEntries(refs.map(ref=>{demand(/^[a-f0-9]{64}$/u.test(card.generated_from[ref]??''),`missing source SHA ${ref}`);return[ref,card.generated_from[ref]]}))
 if (formal) {
  const verdicts = card.score.items.map(row=>row.verdict)
  demand(eq(verdicts,['失準','中','大中','中','中']),'EP62 settlement differs from four hits and one miss')
  return {schema_version:FORMAL_EVALUATION_SCHEMA,episode:'EP64',
   settlement:{source_episode:'EP62',call_ids:callIds,hit_count:4,miss_count:1,tie_count:0},
   current_issuance:{mode:'formal_scoring',evaluation_eligible:true,observation_codes:[...view.roster_codes],formal_call_ids:view.roster_codes.map(code=>`EP64-${code}`)},
   historical_exclusion:{source_episode:'EP62',call_ids:[],q4_call_ids:[],reason:null},source_refs,historical_source_refs:{...historicalPins.files},registration_source_refs:{...historicalPins.registration_sources},q4_disclosure:q4}
 }
 return {schema_version:REVIEWED_EVALUATION_SCHEMA,episode:'EP64',current_issuance:{mode:'disclosure_only',evaluation_eligible:false,observation_codes:[...view.roster_codes],formal_call_ids:[]},historical_exclusion:{source_episode:'EP62',call_ids:callIds,q4_call_ids:q4ids,published_at:view.publication.published_at,reason:'published_after_window_open'},source_refs,historical_source_refs:{...historicalPins.files},registration_source_refs:{...historicalPins.registration_sources},q4_disclosure:q4}
}
function visibleWindowRows(text) {
 return [...text.matchAll(/(\d{4}-\d{2}-\d{2})\(([A-Z][a-z]{2})\)(?:收盤)?\s*[–-]\s*(\d{4}-\d{2}-\d{2})\(([A-Z][a-z]{2})\)(?:收盤)?/gu)].map(row=>({
  start:row[1],startDay:row[2],end:row[3],endDay:row[4],
  label:text.slice(0,row.index).match(/(下週＝|觀察週|籌碼：|週報酬：)\s*$/u)?.[1],
 }))
}
export function reviewedEvaluationWindow(card,text) {
 deriveReviewedEvaluation(card)
 const start=card.dates.prediction_start,end=card.dates.prediction_end
 const formal=isFormalReviewedEvaluation(card)
 // v1 keeps its original all-ranges comparison. The normal v2 matrix also
 // exposes historical chip/return windows; bind each visible range to its use.
 const rows=formal ? visibleWindowRows(text) : [...text.matchAll(/(\d{4}-\d{2}-\d{2})\(([A-Z][a-z]{2})\)\s*[–-]\s*(\d{4}-\d{2}-\d{2})\(([A-Z][a-z]{2})\)/gu)].map(row=>({start:row[1],startDay:row[2],end:row[3],endDay:row[4]}))
 const weekday=date=>new Intl.DateTimeFormat('en-US',{weekday:'short',timeZone:'Asia/Taipei'}).format(new Date(`${date}T12:00:00+08:00`))
 const windows=new Map([['下週＝',[start,end]],['觀察週',[start,end]],['籌碼：',[card.dates.actual_start,card.dates.as_of]],['週報酬：',[card.dates.price_start,card.dates.as_of]]])
 if(formal) for(const label of ['下週＝','觀察週']) demand(rows.filter(row=>row.label===label).length===1,'visible window role label missing or duplicated')
 demand(rows.length>0 && rows.every(row=>{
  const expected=formal ? windows.get(row.label) : [start,end]
  return expected && row.start===expected[0] && row.end===expected[1] && row.startDay===weekday(expected[0]) && row.endDay===weekday(expected[1])
 }),'visible window differs from accepted card')
 return {start,end,source:isFormalReviewedEvaluation(card)?'reviewed formal accepted visible range':'reviewed disclosure-only accepted visible range'}
}
export async function readReviewedEvaluationRoleText(page,evaluation) {
 // Preserve the existing full-public-surface anti-paint / generated text audit.
 const fullText = await readForecastRoleRenderedText(page)
 if (evaluation.schema_version === FORMAL_EVALUATION_SCHEMA) {
  demand(eq(extractForecastRoleStockCodes(fullText),evaluation.current_issuance.observation_codes),'rendered formal roster differs')
  for(const [role,label] of [['cover','下週＝'],['quadrants','觀察週']]) {
   const scoped=await readCardRoleRenderedTextDetails(page,[role])
   const rows=visibleWindowRows(scoped.renderedText)
   demand(rows.length===1 && rows[0].label===label,`visible window role differs: ${role}`)
  }
  return fullText
 }
 const matrix=await readCardRoleRenderedTextDetails(page,['matrix'])
 demand(eq(extractForecastRoleStockCodes(matrix.renderedText),evaluation.current_issuance.observation_codes),'rendered neutral matrix roster differs')
 const other=await readCardRoleRenderedTextDetails(page,['cover','quadrants','ranking'],{documentSurface:true,surfaceRoles:['cover','opening','matrix','quadrants','ranking']})
 demand(extractForecastRoleStockCodes(other.renderedText).length===0,'ticker outside neutral matrix')
 return other.renderedText
}
export function verifyReviewedEvaluationSources(root,card) {
 const value=deriveReviewedEvaluation(card)
 const load=ref=>{
  demand(typeof ref==='string' && !ref.includes('..') && !path.isAbsolute(ref),'unsafe source path')
  const rel=/^ep\d+\//u.test(ref)?ref:`ep64/${ref}`
  const file=fridayArtifactFileForPath(path.join(root,rel))
  demand(fs.lstatSync(file).isFile() && !fs.lstatSync(file).isSymbolicLink(),`source not regular ${ref}`)
  const bytes=fs.readFileSync(file)
  demand(sha(bytes)===card.generated_from[ref],`source SHA differs ${ref}`)
  return bytes
 }
 for(const ref of Object.keys(value.source_refs)) load(ref)
 for(const [ref,expected]of Object.entries(value.historical_source_refs)){
  demand(/^ep(?:38|40|42|44|46|48|50|52|54|56|58|60|62|64)\/(?:published-calls|verdicts\.computed)\.json$/u.test(ref),'historical source scope differs')
  const file=path.join(root,ref),stat=fs.lstatSync(file)
  demand(stat.isFile()&&!stat.isSymbolicLink()&&sha(fs.readFileSync(file))===expected,`historical source SHA differs ${ref}`)
 }
 for(const [ref,expected]of Object.entries(value.registration_source_refs)){
  demand(ref.startsWith('ep60/')&&!ref.includes('..'),'registration source scope differs')
  const file=path.join(root,ref),stat=fs.lstatSync(file)
  demand(stat.isFile()&&!stat.isSymbolicLink()&&sha(fs.readFileSync(file))===expected,`registration source SHA differs ${ref}`)
 }
 verifyFridayQualitativeSources(card,card.reviewed_presentation,load)
 const published=JSON.parse(load('ep62/published-calls.json'))
 demand(eq(published.calls.filter(row=>row.scored!==false).map(row=>row.call_id),(value.settlement?.call_ids ?? value.historical_exclusion.call_ids)),'EP62 published population differs')
 if (value.settlement) {
  const verdicts=JSON.parse(load('verdicts.computed.json'))
  demand(eq(verdicts.results.map(row=>row.call_id),value.settlement.call_ids) && eq(verdicts.results.map(row=>row.verdict),card.score.items.map(row=>row.verdict)),'EP62 settlement source verdicts differ')
 }
 return value
}
// The producer writes this append-only file as a planned output after the exact
// candidate is accepted. It binds immutable draft bytes; release adds only the
// original producer's five allowed leaves, which are normalised for comparison.
export function buildReviewedEvaluationDisposition(root,card) {
 const evaluation=verifyReviewedEvaluationSources(root,card)
 return {...evaluation,card_sha256:sha(Buffer.from(`${JSON.stringify(card,null,2)}\n`)),accepted_card:card}
}
export function reviewedCardPromotionMatches(current,draft) {
 const normal=structuredClone(current)
 normal.draft=draft.draft;normal.canonical_frozen_calls_sha256=draft.canonical_frozen_calls_sha256
 if(Object.hasOwn(draft.dates,'issued_at')) normal.dates.issued_at=draft.dates.issued_at
 else delete normal.dates.issued_at
 for(const ref of ['frozen-calls.json','forecast-contracts.json']) {
  if(Object.hasOwn(draft.generated_from,ref)) normal.generated_from[ref]=draft.generated_from[ref]
  else delete normal.generated_from[ref]
 }
 return eq(normal,draft)
}
export const selectReviewedEvaluationPreparing = receipts => [...activeRepairReleaseRows(receipts)].reverse().find(row=>row.stage==='PREPARING')
export function loadReviewedEvaluationDisposition(root,{required=false}={}) {
 const file=path.join(root,REVIEWED_EVALUATION_PATH)
 if(!fs.existsSync(file)){demand(!required,'disposition missing');return null}
 demand(fs.lstatSync(file).isFile()&&!fs.lstatSync(file).isSymbolicLink(),'disposition not regular')
 const stored=JSON.parse(fs.readFileSync(file))
 demand(stored.card_sha256===sha(Buffer.from(`${JSON.stringify(stored.accepted_card,null,2)}\n`)),'accepted card SHA differs')
 const evaluation=verifyReviewedEvaluationSources(root,stored.accepted_card)
 demand(eq(stored,{...evaluation,card_sha256:stored.card_sha256,accepted_card:stored.accepted_card}),'disposition projection differs')
 const receiptFile=path.join(root,'data/card-jobs/ep64/friday-release.jsonl')
 demand(fs.existsSync(receiptFile),'producer receipt missing')
 const receipts=fs.readFileSync(receiptFile,'utf8').trim().split('\n').map(row=>JSON.parse(row))
 if (receipts.some(row=>row.stage==='REVISION_READY')) readActiveRepairRevision(root)
 const preparing=selectReviewedEvaluationPreparing(receipts)
 demand(preparing?.episode==='ep64' && preparing.outputs?.[REVIEWED_EVALUATION_PATH]===sha(fs.readFileSync(file)),'producer planned disposition SHA differs')
 const ar=preparing.acceptance
 demand(typeof ar?.path==='string' && /^data\/card-jobs\/ep64\/[^/]+\.json$/u.test(ar.path),'acceptance path differs')
 const ab=fs.readFileSync(path.join(root,ar.path));demand(sha(ab)===ar.sha256,'acceptance SHA differs')
 const acceptance=JSON.parse(ab)
 demand(acceptance.schema_version==='friday-draft-acceptance-v1' && acceptance.episode==='ep64' && acceptance.draft_projection?.[CARD]===stored.card_sha256,'acceptance does not bind disposition card')
 for(const [map,digest] of [['output_sha256','subject'],['source_sha256','source_digest'],['draft_projection','draft_projection_digest']]) demand(sha(JSON.stringify(acceptance[map]))===acceptance[digest],`acceptance ${digest} differs`)
 demand(Array.isArray(acceptance.reviews)&&acceptance.reviews.length===2,'two reviews required')
 const providers=[]
 for(const ref of acceptance.reviews){
  demand(/^data\/card-jobs\/ep64\/(?:reviewed-repair-[a-f0-9]{64}\/)?[^/]+\.md$/u.test(ref),'review path differs')
  const raw=fs.readFileSync(path.join(root,ref)),text=raw.toString('utf8')
  demand(preparing.reviews?.[ref]===sha(raw),'review SHA differs')
  const line=key=>{const rows=text.split(/\r?\n/u).filter(row=>row.startsWith(`${key}:`));return rows.length===1?rows[0].slice(key.length+1).trim():null}
  demand(line('CARD_REVIEW_VERDICT')==='ACCEPT'&&line('CARD_SUBJECT_SHA256')===acceptance.subject&&line('CARD_SOURCE_SHA256')===acceptance.source_digest&&line('CARD_DRAFT_PROJECTION_SHA256')===acceptance.draft_projection_digest,'review identity differs')
  const provider=ref.includes('claude')?'Claude':ref.includes('codex')?'Codex':null
  demand(provider && (!path.basename(ref).startsWith('manual-') || line('REVIEWER')===provider && /^[a-f0-9]{32}$/u.test(line('CARD_REVIEW_RUN_NONCE')??'')),'review provider or nonce differs')
  providers.push(provider)
 }
 demand(eq([...providers].sort(),['Claude','Codex']),'independent providers required')
 const current=JSON.parse(fs.readFileSync(path.join(root,CARD)))
 const currentSha=sha(fs.readFileSync(path.join(root,CARD)))
 demand(currentSha===stored.card_sha256 || currentSha===preparing.outputs?.[CARD],'current card is not producer-planned bytes')
 demand(reviewedCardPromotionMatches(current,stored.accepted_card),'current card differs from accepted disposition')
 if(currentSha!==stored.card_sha256) for(const ref of ['frozen-calls.json','forecast-contracts.json']) {
  const rel=`ep64/${ref}`,actual=sha(fs.readFileSync(path.join(root,rel)))
  demand(actual===preparing.outputs?.[rel] && current.generated_from[ref]===actual,'canonical source is not producer-planned bytes')
 }

 return stored
}
