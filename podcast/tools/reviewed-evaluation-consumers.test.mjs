import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import {spawnSync} from 'node:child_process'
import {deriveQ4Disclosure} from './lib/biaotai-disclosure.mjs'
import {copyReviewedHistoryFixture} from './fixtures/ep64-reviewed-history/index.mjs'
const write=(root,rel,value)=>{const file=path.join(root,rel);fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,JSON.stringify(value,null,2)+'\n')}
function fixture(){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'reviewed-consumers-'))
 write(root,'ep62/published-calls.json',{episode:'EP62',issued_at:'2026-10-09',window:{start:'2026-10-12',end:'2026-10-16'},calls:[{call_id:'EP62-4763',code:'4763',name:'材料*-KY',quadrant:4,scored:true},{call_id:'EP62-4915',code:'4915',name:'致伸',quadrant:4,scored:true}]})
 write(root,'ep64/verdicts.computed.json',{episode:'EP64',results:[{call_id:'EP62-4763',code:'4763',name:'材料*-KY',quadrant:4,verdict:'中',excess_pp:6.6093},{call_id:'EP62-4915',code:'4915',name:'致伸',quadrant:4,verdict:'中',excess_pp:3.5178}]})
 write(root,'ep64/scoring-population.json',{episode:'EP64',call_episode:'EP62',reveal_date:'2026-10-16',items:[{id:'卡④-EP62-4763',stock:'4763 材料*-KY',verdict:'中',excess_pp:6.6093},{id:'卡④-EP62-4915',stock:'4915 致伸',verdict:'中',excess_pp:3.5178}]})
 write(root,'ep64/下週族群風向/card-data.json',{episode:'EP64',reviewed_presentation:{evaluation_disposition:{schema_version:'ep64-reviewed-evaluation-v1',mode:'disclosure_only',evaluation_eligible:false}}})
 return root
}
for(const fake of [false,true])test(`future Q4 refuses ${fake?'fabricated':'missing'} EP64 late-publication disposition`,()=>{
 const root=fixture()
 try{
  if(fake)write(root,'ep64/reviewed-evaluation-disposition.json',{schema_version:'ep64-reviewed-evaluation-v1',episode:'EP64',historical_exclusion:{call_ids:['EP62-4763','EP62-4915']}})
  assert.throws(()=>deriveQ4Disclosure(root,{asOf:'2026-10-23',beforeEpisode:'EP66'}),/reviewed evaluation|disposition/u)
 }finally{fs.rmSync(root,{recursive:true,force:true})}
})
for(const fake of [false,true])test(`calls-stats refuses ${fake?'fabricated':'missing'} disposition before emitting a public table`,()=>{
 const root=fixture()
 try{
  if(fake)write(root,'ep64/reviewed-evaluation-disposition.json',{schema_version:'ep64-reviewed-evaluation-v1',episode:'EP64'})
  const result=spawnSync(process.execPath,[path.join(import.meta.dirname,'calls-stats.mjs'),'--podcast-dir',root],{encoding:'utf8'})
  assert.notEqual(result.status,0)
  assert.equal(result.stdout,'')
  assert.match(result.stderr,/reviewed evaluation|disposition/u)
 }finally{fs.rmSync(root,{recursive:true,force:true})}
})

// Immutable native historical sources with synthetic owner/attention/review
// protocol. ACCEPT text exercises the parser, never a real model review or approval.
import crypto from 'node:crypto'
import { buildReviewedEvaluationDisposition } from './lib/ep64-reviewed-evaluation.mjs'
import { assertReviewedQ4DisclosureMatchesLedger } from './lib/biaotai-disclosure.mjs'
const digest=bytes=>crypto.createHash('sha256').update(bytes).digest('hex')
const json=value=>JSON.stringify(value,null,2)+'\n'
function completeFixture({canonical=true,formal=false}={}){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'synthetic-reviewed-protocol-'))
 // Exact native historical inputs; only acceptance/owner/attention protocol
 // evidence and the statistics aggregate below are synthetic test material.
 copyReviewedHistoryFixture(root)
 const lateCalls=JSON.parse(fs.readFileSync(path.join(root,'ep62/published-calls.json'))).calls.filter(c=>c.scored!==false)
 const lateResults=JSON.parse(fs.readFileSync(path.join(root,'ep64/verdicts.computed.json'))).results.filter(r=>lateCalls.some(c=>c.call_id===r.call_id))
 const rawQ4=deriveQ4Disclosure(root,{asOf:'2026-10-16',beforeEpisode:'EP64'})
 const oldResults=rawQ4.opened_pairs.flatMap(pair=>pair.calls).filter(r=>!r.call_id.startsWith('EP62-'))
 for(const [ep,callEpisode,date,results] of [['ep62','SYNTHETIC-AGGREGATE','2026-10-09',oldResults],['ep64','EP62','2026-10-16',lateResults]]){
  write(root,`${ep}/scoring-population.json`,{episode:ep.toUpperCase(),call_episode:callEpisode,reveal_date:date,items:results.map(r=>({call_id:r.call_id,stock:`${r.code??r.stock_id} ${r.name}`,verdict:r.verdict,excess_pp:r.excess_pp}))})
 }
 write(root,'ep64/research-mainline-shadow-issuance.json',{episode:'ep64',status:'FROZEN',selection_date:'2026-10-16',calls:[{kind:'CASH'}]})
 const evidence_refs={owner:'ep64/reviewed-qualitative/owner.md',ig_posts:'ep64/reviewed-qualitative/posts.json',public_card3:'ep64/reviewed-qualitative/03.jpg',public_card4:'ep64/reviewed-qualitative/04.jpg',official:'ep64/reviewed-qualitative/official.raw',news:'ep64/reviewed-qualitative/news.raw'}
 const raw=(rel,bytes)=>{fs.mkdirSync(path.dirname(path.join(root,rel)),{recursive:true});fs.writeFileSync(path.join(root,rel),bytes)}
 raw(evidence_refs.owner,'SYNTHETIC TEST ONLY\n## 本人回答\n沒有 2026-10-12(Mon) 開盤前的其他公開版本')
 write(root,evidence_refs.ig_posts,[{url:'https://www.instagram.com/p/DeZuj6fIyn1/',published_at_taipei:'2026-10-13(Tue) 01:04:23+0800',children:[1,2,3,4]}])
 const jpeg=Buffer.alloc(10001);jpeg[0]=0xff;jpeg[1]=0xd8
 raw(evidence_refs.public_card3,jpeg);raw(evidence_refs.public_card4,jpeg)
 write(root,evidence_refs.official,{stat:'OK',fields:['注意交易資訊'],data:[['','6278','','','','115.10.15']]})
 raw(evidence_refs.news,'SYNTHETIC TEST ONLY 2026-10-16 時報新聞 台表科(6278)於15日遭證交所列入注意股')
 const generated_from=Object.fromEntries(['ep62/published-calls.json','scoring-population.json','verdicts.computed.json','research-mainline-shadow-issuance.json'].map(ref=>[ref,digest(fs.readFileSync(path.join(root,ref.startsWith('ep62/')?ref:`ep64/${ref}`)))]))
 const card={episode:'EP64',draft:true,canonical_frozen_calls_sha256:null,dates:{actual_start:'2026-10-12',as_of:'2026-10-16',selection_slot_date:'2026-10-16'},generated_from,q1_research_issuance:{state:'CASH'},ranking:['6278','8210','3131','6526','8112'].map(code=>({code})),score:{source_episode:'EP62',items:lateCalls.map(({call_id})=>({call_id,...(formal?{verdict:lateResults.find(r=>r.call_id===call_id).verdict}:{})}))},q4_disclosure:deriveQ4Disclosure(root,{asOf:'2026-10-16',beforeEpisode:'EP64'})}
 for(const key of ['published_calls','verdicts'])card.q4_disclosure.record_source[key]=card.q4_disclosure.record_source[key].map(ref=>ref.replace(/^.*?(ep[0-9]+\/)/u,'$1'))
 for(const pair of card.q4_disclosure.opened_pairs)for(const row of pair.calls)row.verdict_file=pair.episode==='EP62'?'ep64/verdicts.computed.json':'ep62/verdicts.computed.json'
 for(const ref of [...card.q4_disclosure.record_source.published_calls,...card.q4_disclosure.record_source.verdicts]){const rel=ref.replace(/^.*?(ep[0-9]+\/)/u,'$1');card.generated_from[ref]=digest(fs.readFileSync(path.join(root,rel)))}
 const original='ep64/reviewed-qualitative/original-card.json'
 write(root,original,card)
 card.reviewed_presentation={schema_version:'friday-reviewed-qualitative-v1',original_card_ref:original,publication:{source_episode:'EP62',published_at:'2026-10-13T01:04:23+08:00',post_url:'https://www.instagram.com/p/DeZuj6fIyn1/',disposition:'not_scored_late_publication'},evidence_refs,attention:{code:'6278',event_date:'2026-10-15',news_date:'2026-10-16',kind:'twse_attention'},roster_codes:card.ranking.map(r=>r.code),evaluation_disposition:{schema_version:'ep64-reviewed-evaluation-v1',mode:'disclosure_only',evaluation_eligible:false}}
 if(formal){card.reviewed_presentation.evaluation_disposition={schema_version:'ep64-reviewed-evaluation-v2',mode:'formal_scoring',evaluation_eligible:true};card.reviewed_presentation.publication.disposition='scored_per_owner'}
 for(const ref of [original,...Object.values(evidence_refs)])card.generated_from[ref]=digest(fs.readFileSync(path.join(root,ref)))
 write(root,'ep64/下週族群風向/card-data.json',card)
 const disposition=buildReviewedEvaluationDisposition(root,card)
 if(canonical){
  const rel='ep64/reviewed-evaluation-disposition.json';write(root,rel,disposition)
  const acceptance={schema_version:'friday-draft-acceptance-v1',episode:'ep64',output_sha256:{synthetic:'1'.repeat(64)},source_sha256:{synthetic:'2'.repeat(64)},draft_projection:{'ep64/下週族群風向/card-data.json':disposition.card_sha256}}
  for(const [map,key] of [['output_sha256','subject'],['source_sha256','source_digest'],['draft_projection','draft_projection_digest']])acceptance[key]=digest(JSON.stringify(acceptance[map]))
  acceptance.reviews=['codex','claude'].map(provider=>`data/card-jobs/ep64/synthetic-${provider}.md`)
  const reviewText=`SYNTHETIC PARSER FIXTURE ONLY; NOT A MODEL REVIEW\nCARD_REVIEW_VERDICT: ACCEPT\nCARD_SUBJECT_SHA256: ${acceptance.subject}\nCARD_SOURCE_SHA256: ${acceptance.source_digest}\nCARD_DRAFT_PROJECTION_SHA256: ${acceptance.draft_projection_digest}\n`
  for(const ref of acceptance.reviews)raw(ref,reviewText)
  const acceptanceRel='data/card-jobs/ep64/synthetic-acceptance.json';write(root,acceptanceRel,acceptance)
  const receipt={stage:'PREPARING',episode:'ep64',outputs:{[rel]:digest(fs.readFileSync(path.join(root,rel)))},acceptance:{path:acceptanceRel,sha256:digest(fs.readFileSync(path.join(root,acceptanceRel)))},reviews:Object.fromEntries(acceptance.reviews.map(ref=>[ref,digest(fs.readFileSync(path.join(root,ref)))]))}
  raw('data/card-jobs/ep64/friday-release.jsonl',JSON.stringify(receipt)+'\n')
 }
 return {root,card,disposition}
}
const immutableHashes=root=>Object.fromEntries(['ep60/published-calls.json','ep62/published-calls.json','ep62/verdicts.computed.json','ep64/verdicts.computed.json','ep62/scoring-population.json','ep64/scoring-population.json','ep64/下週族群風向/card-data.json'].map(ref=>[ref,digest(fs.readFileSync(path.join(root,ref)))]))
test('synthetic full protocol excludes exactly five historical calls and two Q4 hits; immutable 26/16 blob stays',()=>{
 const {root,card,disposition}=completeFixture()
 try{
  const before=immutableHashes(root)
  assert.deepEqual(disposition.historical_exclusion.call_ids,['EP62-6672','EP62-4979','EP62-6488','EP62-4763','EP62-4915'])
  const actual=deriveQ4Disclosure(root,{asOf:'2026-10-23',beforeEpisode:'EP66'})
  assert.deepEqual(actual.historical_record,{published_count:24,opened_count:24,pending_count:0,tie_count:3,effective_denominator:21,hit_count:14,miss_count:7})
  assertReviewedQ4DisclosureMatchesLedger(disposition.q4_disclosure,actual)
  assert.equal(card.q4_disclosure.historical_record.published_count,26);assert.equal(card.q4_disclosure.historical_record.hit_count,16)
  const stats=spawnSync(process.execPath,[path.join(import.meta.dirname,'calls-stats.mjs'),'--podcast-dir',root],{encoding:'utf8'})
  assert.equal(stats.status,0,stats.stderr)
  assert.match(stats.stdout,/\| \*\*累計\*\* \| \*\*24\*\* \| 1 \| 13 \| 7 \| 3 \|/u)
  assert.doesNotMatch(stats.stdout,/\| EP64 \|/u)
  assert.deepEqual(immutableHashes(root),before)
 }finally{fs.rmSync(root,{recursive:true,force:true})}
})
test('same-EP64 candidate verifies sources and exact ledger without pretending canonical acceptance',()=>{
 const {root,disposition}=completeFixture({canonical:false})
 try{
  const ledger=deriveQ4Disclosure(root,{asOf:'2026-10-16',beforeEpisode:'EP64',allowReviewedCandidate:true})
  assertReviewedQ4DisclosureMatchesLedger(disposition.q4_disclosure,ledger)
  const wrong=structuredClone(disposition.q4_disclosure);wrong.opened_pairs[0].calls[0].excess_pp+=1
  assert.throws(()=>assertReviewedQ4DisclosureMatchesLedger(wrong,ledger),/independently joined ledger/)
  assert.throws(()=>deriveQ4Disclosure(root,{asOf:'2026-10-23',beforeEpisode:'EP66',allowReviewedCandidate:true}),/bounded/)
 }finally{fs.rmSync(root,{recursive:true,force:true})}
})
for(const canonical of [false,true])test(`wrong source SHA rejects ${canonical?'canonical':'candidate'} correction before statistics`,()=>{
 const {root,card}=completeFixture({canonical})
 try{
  fs.appendFileSync(path.join(root,card.reviewed_presentation.evidence_refs.owner),'\n')
  assert.throws(()=>deriveQ4Disclosure(root,{asOf:'2026-10-16',beforeEpisode:canonical?'EP66':'EP64',allowReviewedCandidate:!canonical}),/source SHA differs/u)
  const stats=spawnSync(process.execPath,[path.join(import.meta.dirname,'calls-stats.mjs'),'--podcast-dir',root],{encoding:'utf8'})
  assert.notEqual(stats.status,0);assert.equal(stats.stdout,'')
 }finally{fs.rmSync(root,{recursive:true,force:true})}
})
for(const kind of ['producer receipt','acceptance SHA','review SHA'])test(`historical consumers reject canonical disposition with wrong ${kind}`,()=>{
 const {root}=completeFixture()
 try{
  if(kind==='producer receipt')fs.unlinkSync(path.join(root,'data/card-jobs/ep64/friday-release.jsonl'))
  if(kind==='acceptance SHA')fs.appendFileSync(path.join(root,'data/card-jobs/ep64/synthetic-acceptance.json'),'\n')
  if(kind==='review SHA')fs.appendFileSync(path.join(root,'data/card-jobs/ep64/synthetic-claude.md'),'\n')
  assert.throws(()=>deriveQ4Disclosure(root,{asOf:'2026-10-23',beforeEpisode:'EP66'}),/producer receipt|acceptance SHA|review SHA/u)
  const stats=spawnSync(process.execPath,[path.join(import.meta.dirname,'calls-stats.mjs'),'--podcast-dir',root],{encoding:'utf8'})
  assert.notEqual(stats.status,0);assert.equal(stats.stdout,'')
 }finally{fs.rmSync(root,{recursive:true,force:true})}
})
for(const kind of ['missing published history','missing verdict history','wrong history SHA'])test(`future Q4 refuses ${kind} instead of counting an incomplete source closure`,()=>{
 const {root}=completeFixture()
 try{
  const ref=kind==='missing published history'?'ep60/published-calls.json':'ep62/verdicts.computed.json'
  if(kind==='wrong history SHA')fs.appendFileSync(path.join(root,ref),'\n')
  else fs.unlinkSync(path.join(root,ref))
  assert.throws(()=>deriveQ4Disclosure(root,{asOf:'2026-10-23',beforeEpisode:'EP66'}),error=>kind==='wrong history SHA' ? /historical source SHA differs|Q4 history source SHA differs/u.test(error.message) : error.code==='ENOENT' && error.path===path.join(root,ref))
 }finally{fs.rmSync(root,{recursive:true,force:true})}
})

for(const canonical of [false,true])test(`formal owner settlement keeps EP62 in actual Q4 ${canonical?'canonical':'candidate'} consumer`,()=>{
 const {root,card,disposition}=completeFixture({canonical,formal:true})
 try {
  const before=immutableHashes(root)
  const ledger=deriveQ4Disclosure(root,{asOf:canonical?'2026-10-23':'2026-10-16',beforeEpisode:canonical?'EP66':'EP64',allowReviewedCandidate:!canonical})
  assertReviewedQ4DisclosureMatchesLedger(disposition.q4_disclosure,ledger)
  assert.deepEqual(ledger.historical_record,{published_count:26,opened_count:26,pending_count:0,tie_count:3,effective_denominator:23,hit_count:16,miss_count:7})
  assert.deepEqual(disposition.historical_exclusion.call_ids,[])
  if(canonical){
   const stats=spawnSync(process.execPath,[path.join(import.meta.dirname,'calls-stats.mjs'),'--podcast-dir',root],{encoding:'utf8'})
   assert.equal(stats.status,0,stats.stderr)
   assert.match(stats.stdout,/\| EP64 \| 2026-10-16 \| EP62 \| 5 \| 1 \| 3 \| 1 \| 0 \|/u)
   assert.doesNotMatch(stats.stdout,/不列入統計/u)
   assert.match(stats.stdout,/\| \*\*累計\*\* \| \*\*29\*\* \|/u)
  }
  assert.deepEqual(immutableHashes(root),before)
 } finally {fs.rmSync(root,{recursive:true,force:true})}
})
