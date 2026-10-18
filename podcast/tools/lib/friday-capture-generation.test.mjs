// SYNTHETIC provider and pixels only. No model, browser or human ACCEPT.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import { fixtureForEpisode } from './weekly-taiwan-watch.fixture.mjs'
import { buildWeeklyTaiwanWatch, serializeJson, generateWeeklyTaiwanWatchCalendar, hashText } from './weekly-taiwan-watch.mjs'
import { planFridayCompanionCandidate } from './friday-companion-candidate.mjs'
import { verifyFridayCompanionPromotion } from './friday-companion-promotion.mjs'
function input() {
  const value = fixtureForEpisode('EP66')
  const shift = raw => raw.replace(/2026-08-\d{2}/gu, day => { const d = new Date(`${day}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + 70); return d.toISOString().slice(0,10) })
  value.feed = JSON.parse(shift(JSON.stringify(value.feed)))
  value.feedRaw = serializeJson(value.feed)
  value.calendar = generateWeeklyTaiwanWatchCalendar(value.feed, value.feedRaw)
  value.calendarRaw = serializeJson(value.calendar)
  value.editorial = JSON.parse(shift(JSON.stringify(value.editorial)))
  value.editorial.calendar_sha256 = hashText(value.calendarRaw)
  value.editorial.window = { ...value.calendar.window }
  value.editorial.review = { status: 'pending', reviewers: [], approved_at: null }
  value.editorialRaw = serializeJson(value.editorial)
  return value
}

test('new generation marker never falls back to legacy candidate or promotion',t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'r10-capture-'))
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}))
 const owner='data/friday-card-scopes/ep66/weekly_taiwan_watch'
 fs.mkdirSync(path.join(root,owner),{recursive:true})
 fs.mkdirSync(path.join(root,'tools'));fs.copyFileSync(new URL('../episode-types.json',import.meta.url),path.join(root,'tools/episode-types.json'))
 fs.writeFileSync(path.join(root,'episode-registry.json'),serializeJson({schema_version:1,active_episode:'ep66',episodes:{ep66:{episode:66,air_date:'2026-10-23',weekday:'fri',slot_type:'fri',status:'in_production',previous_published_episode:'ep64',exception:null}}}))
 const opts={episode:'ep66',airDate:'2026-10-23',role:'weekly_taiwan_watch',input:input(),podcastDir:root}
 const legacy=planFridayCompanionCandidate(opts)
 assert.ok(legacy.directory.startsWith(`${owner}/candidates/`))
 fs.writeFileSync(path.join(root,owner,'generation-protocol.json'),'{}')
 assert.throws(()=>planFridayCompanionCandidate(opts),/FRIDAY_GENERATION_/u,'marker started: missing pointer must reject')
 assert.throws(()=>verifyFridayCompanionPromotion({podcastDir:root,episode:opts.episode,role:opts.role}),/FRIDAY_GENERATION_/u)
})

import { fridayPairFixture } from '../testlib/friday-pair-fixture.mjs'
import { sealFridayReviewPair, readFridayReviewPair } from './friday-review-pair-journal.mjs'
import { reserveFridayRepair, consumeFridayRepair } from './friday-repair-transaction.mjs'
import { prepareFridayCardGeneration, activateFridayCardGeneration, resolveFridayCardGeneration } from './friday-card-generation.mjs'
import { collectFridayCompanionCandidate, promoteFridayCompanionCandidate } from './friday-companion-promotion.mjs'
import { materializeFridayCompanionHumanReceipts, verifyFridayCompanionHumanReceipts } from './friday-companion-human-receipts.mjs'
import { seriesRolesFromCards, seriesCardFilename, seriesHtmlFilename } from './weekly-taiwan-watch.mjs'
import { deflateSync } from 'node:zlib'
const hash=raw=>crypto.createHash('sha256').update(raw).digest('hex')
const enc=value=>Buffer.from(serializeJson(value))
const ref=raw=>({sha256:hash(raw),bytes:raw.length})
function pixels(size){
 const crc=b=>{let c=0xffffffff;for(const n of b){c^=n;for(let i=0;i<8;i++)c=(c>>>1)^((c&1)?0xedb88320:0)}return(c^0xffffffff)>>>0}
 const chunk=(name,raw)=>{const label=Buffer.from(name),out=Buffer.alloc(raw.length+12);out.writeUInt32BE(raw.length);label.copy(out,4);raw.copy(out,8);out.writeUInt32BE(crc(Buffer.concat([label,raw])),out.length-4);return out}
 const header=Buffer.alloc(13);header.writeUInt32BE(size);header.writeUInt32BE(size,4);header[8]=8;header[9]=6
 return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',header),chunk('IDAT',deflateSync(Buffer.alloc((size*4+1)*size))),chunk('IEND',Buffer.alloc(0))])
}
function selectedFixture(t,role='weekly_taiwan_watch'){
 const carousel=role==='friday_carousel'
 const f=fridayPairFixture(t,role,['REJECT','ACCEPT'],{targetRaw:enc(carousel?{schema_version:1,ranking:[{name:'Original claim'}]}:{schema_version:'weekly-taiwan-watch-card-data/v3',series:'每週台股大小事',cards:[{fact:'Original claim'}]}),evidenceRaw:enc({claim:'Corrected claim'})})
 f.defect.kind='json_text_mismatch/v1';f.defect.target.pointer=carousel?'/ranking/0/name':'/cards/0/fact';f.defect.target.observed='Original claim';f.defect.evidence.pointer='/claim';f.defect.evidence.expected='Corrected claim';f.signedDefects('claude',[f.defect])
 const pair=sealFridayReviewPair(f.options)
 const state={status:'REVIEW_REQUIRED',episode:'ep66',formal:false,attempts:1,review_protocol:pair.protocol,terminal_review_pair:pair.journal_ref,source_sha256:f.options.sourceSha256,candidate_output_sha256:f.options.outputSha256,draft_review_paths:f.options.reviewPaths,draft_review_provenance:f.options.reviewProvenance,model_usage_history:f.options.usageHistory,pending_model_launch:null,active_child:null,model_usage_history_incomplete:false,candidate_manifest:f.options.candidateRef.path,candidate_manifest_sha256:f.options.candidateRef.sha256}
 if(carousel){delete state.candidate_manifest;delete state.candidate_manifest_sha256;state.draft_archive={archive_root:path.posix.dirname(f.options.candidateRef.path),payload_ref:{...f.options.candidateRef,path:'payload.json'},payload:{subject:f.options.subject,output_sha256:f.options.outputSha256}}}
 f.put(`${f.directory}/latest.json`,state)
 const oldFiles=[f.options.candidateRef.path,pair.journal_ref.path,...pair.reviews.flatMap(x=>[x.review_ref.path,x.findings_ref.path,x.launcher_ref.path]),`${f.directory}/latest.json`]
 const before=Object.fromEntries(oldFiles.map(name=>[name,hash(fs.readFileSync(path.join(f.root,name)))]))
 const reservation=reserveFridayRepair(f.options,{clock:()=>f.options.now}),lease='a'.repeat(64)
 f.put('data/card-jobs/ep66/.worker-lock/owner.json',{pid:process.pid,lease})
 const prepared=prepareFridayCardGeneration({root:f.root,episode:'ep66',role:f.options.role,parentPairOptions:f.options,reservation,writerLock:lease})
 assert.equal(consumeFridayRepair(f.options,{clock:()=>f.options.now}).launch_allowed,true)
 const selected=activateFridayCardGeneration({root:f.root,episode:'ep66',role:f.options.role,prepared_descriptor_ref:prepared.prepared_descriptor_ref,writerLock:lease})
 assert.equal(selected.ownerDirectory,f.directory);assert.equal(selected.evidenceDirectory,`${f.directory}/generations/2`)
 return {...f,selected,before,pair,parentArchive:prepared.parent_archive_ref}
}
function captureSyntheticCompanion(f){
 const {root,put,selected}=f,role=f.options.role,episode='ep66',series='ep66/每週台股大小事',source=input()
 const rawSources=[]
 for(const item of source.feed.sources){const raw=enc({synthetic:true,source_id:item.source_id});item.raw_sha256=hash(raw);item.retrieval_status='fetched';item.retrieval_note=null;const name=`raw/${hash(raw)}.json`;put(`${series}/${name}`,raw);rawSources.push(name)}
 source.feedRaw=serializeJson(source.feed);source.calendar=generateWeeklyTaiwanWatchCalendar(source.feed,source.feedRaw);source.calendarRaw=serializeJson(source.calendar);source.editorial.calendar_sha256=hash(source.calendarRaw);source.editorialRaw=serializeJson(source.editorial)
 fs.mkdirSync(path.join(root,'tools'));fs.copyFileSync(new URL('../episode-types.json',import.meta.url),path.join(root,'tools/episode-types.json'))
 put('episode-registry.json',{schema_version:1,active_episode:episode,episodes:{ep66:{episode:66,air_date:'2026-10-23',weekday:'fri',slot_type:'fri',status:'in_production',previous_published_episode:'ep64',exception:null}}})
 put(`${f.directory}/owner.json`,{schema_version:'friday-companion-owner/v1',episode,role,lane:'friday-companion',air_date:'2026-10-23'})
 const candidate=planFridayCompanionCandidate({episode,airDate:'2026-10-23',role,input:source,podcastDir:root})
 assert.ok(candidate.directory.startsWith(`${selected.evidenceDirectory}/candidates/`))
 const inputs={'calendar-feed.json':source.feedRaw,'calendar.json':source.calendarRaw,'editorial.json':source.editorialRaw,'card-data.json':candidate.card_data}
 for(const [name,raw]of Object.entries(inputs))put(`${series}/${name}`,raw)
 put(`${series}/source-map.json`,{schema_version:'synthetic-source-map/v1',raw_input_refs:Object.fromEntries(['feed','calendar','editorial'].map((key,i)=>[key,{path:`${series}/${['calendar-feed.json','calendar.json','editorial.json'][i]}`,...ref(Buffer.from(source[`${key}Raw`]))}]))})
 const profile=candidate.profile,roles=seriesRolesFromCards(candidate.data.cards),html=seriesHtmlFilename('EP66',profile),files={}
 for(const name of [...Object.keys(inputs),'source-map.json',...rawSources])files[`inputs/${name}`]=fs.readFileSync(path.join(root,series,name))
 files[html]=Buffer.from(candidate.html)
 const cards=roles.map((r,i)=>{const file=seriesCardFilename('EP66',i+1,r,profile),thumbnail=`240/${file}`;files[file]=pixels(1080);files[thumbnail]=pixels(240);return {role:r,file,thumbnail,size:[1080,1080],thumbnail_size:[240,240]}})
 files['render-qa.json']=enc({schema_version:'weekly-events-render-qa/v1',cards})
 for(const [name,raw]of Object.entries(files))put(`${candidate.directory}/${name}`,raw)
 const created=new Date().toISOString()
 const manifest={schema_version:candidate.schema_version,episode,air_date:candidate.air_date,role,formal:false,review_status:'pending',created_at:created,source_digest:candidate.source_digest,source_sha256:candidate.source_sha256,outputs:Object.fromEntries(Object.entries(files).map(([name,raw])=>[name,ref(raw)]))}
 const candidateRef=put(`${candidate.directory}/candidate-manifest.json`,manifest)
 const options={podcastDir:root,episode,role,candidateManifest:candidateRef.path}
 assert.equal(collectFridayCompanionCandidate(options).manifest_sha256,candidateRef.sha256)
 const sourceNames=['cowork/brief.research.json','cowork/source-freeze.json','cowork/staged/research-pack.md','cowork/staged/event-review-verdicts.json','cowork/staged/event-forward-register.json']
 const sources={}
 for(const name of sourceNames)sources[`${episode}/${name}`]=put(`${episode}/${name}`,{synthetic:true,name}).sha256
 for(const name of ['audience-brief.json','cowork/method-snapshots/manifest.json'])put(`${episode}/${name}`,{synthetic:true,name})
 const research='data/research-card-inputs/ep66',log=`${research}/author-research-model.log`,ledger=`${research}/author-research-ledger.json`
 put(log,'SYNTHETIC research log')
 const ledgerRef=put(ledger,{schema_version:'podcast-author/v1',episode,phase:'research',child:{phase:'research',group_gone:true,finished_at:created},steps:[{label:'author-research',code:0,group_gone:true,log}]})
 put(`${research}/verified.json`,{schema_version:'research-card-input-completion/v1',episode,producer:'run-podcast-author-job',authority:'settled-author-research',ledger:{path:ledger,sha256:ledgerRef.sha256},event:{label:'author-research',code:0,group_gone:true,log,log_sha256:hash(fs.readFileSync(path.join(root,log)))},sources})
 const trustedLedger={episode,draft_review_paths:[],draft_review_provenance:{},source_sha256:{...sources,...Object.fromEntries([...Object.keys(inputs),'source-map.json'].map(name=>[`${series}/${name}`,hash(fs.readFileSync(path.join(root,series,name)))])),...Object.fromEntries(['audience-brief.json','cowork/method-snapshots/manifest.json'].map(name=>[`${episode}/${name}`,hash(fs.readFileSync(path.join(root,episode,name)))]))}}
 for(const [i,provider]of ['claude','codex'].entries()){
  const nonce=String(i+3).repeat(32),review=`${selected.evidenceDirectory}/${provider}-review-1.md`,findings=`${selected.evidenceDirectory}/${provider}-findings-1.json`
  const findingsRef=put(findings,{schema_version:'friday-companion-human-findings/v1',provider,candidate_manifest_sha256:candidateRef.sha256,cards:cards.map(x=>({path:x.file,content:'SYNTHETIC original content finding',numbers:'SYNTHETIC numbers finding',view_1080:'SYNTHETIC 1080 finding',view_240:'SYNTHETIC 240 finding'})),process:{reviewers:[provider],audited:['SYNTHETIC research'],items:{check:{status:'pass',note:'SYNTHETIC original note'}},audience:{scope:role}}})
  const reviewRef=put(review,`SYNTHETIC ONLY\nREVIEWER: ${provider==='claude'?'Claude':'Codex'}\nCARD_REVIEW_VERDICT: ACCEPT\nCARD_SUBJECT_SHA256: ${candidateRef.sha256}\nCARD_SOURCE_SHA256: ${hash(JSON.stringify(trustedLedger.source_sha256))}\nCARD_REVIEW_RUN_NONCE: ${nonce}\n`)
  trustedLedger.draft_review_paths.push(review);trustedLedger.draft_review_provenance[review]={provider,nonce,launcher_code:0,review_sha256:reviewRef.sha256,candidate_manifest_sha256:candidateRef.sha256,started_at:created,finished_at:created,findings_path:findings,findings_sha256:findingsRef.sha256}
 }
 return {options,trustedLedger,series,candidateRef}
}
test('same owner second generation capture, promotion and human readers select only current evidence',t=>{
 const f=selectedFixture(t),c=captureSyntheticCompanion(f)
 const oldCandidate={...c.options,candidateManifest:f.options.candidateRef.path}
 assert.throws(()=>collectFridayCompanionCandidate(oldCandidate))
 assert.throws(()=>promoteFridayCompanionCandidate({...c.options,trustedLedger:{...c.trustedLedger,draft_review_paths:f.options.reviewPaths}}))
 const proof=promoteFridayCompanionCandidate({...c.options,trustedLedger:c.trustedLedger})
 assert.equal(proof.formal,false,'promotion preserves original four-gate requirement')
 assert.equal(proof.plan_path,`${f.selected.evidenceDirectory}/promotion-plan.json`)
 assert.equal(proof.receipt_path,`${f.selected.evidenceDirectory}/promotion-complete.json`)
 assert.deepEqual(verifyFridayCompanionPromotion(c.options),proof)
 const human=materializeFridayCompanionHumanReceipts(c.options)
 assert.ok(Object.keys(human.files).every(name=>name.startsWith(`${f.selected.evidenceDirectory}/`)))
 assert.deepEqual(verifyFridayCompanionHumanReceipts(c.options),human)
 for(const [name,sha]of Object.entries(f.before))assert.equal(hash(fs.readFileSync(path.join(f.root,name))),sha,'parent original remains exact')
 assert.deepEqual(readFridayReviewPair({...f.options,historyArchiveRef:f.parentArchive}).journal_ref,f.pair.journal_ref)
 const pointer=path.join(f.root,f.directory,'current-generation.json'),raw=fs.readFileSync(pointer)
 fs.writeFileSync(pointer,'{}')
 for(const read of [()=>planFridayCompanionCandidate({episode:'ep66',airDate:'2026-10-23',role:f.options.role,input:input(),podcastDir:f.root}),()=>verifyFridayCompanionPromotion(c.options),()=>verifyFridayCompanionHumanReceipts(c.options)])assert.throws(read,/FRIDAY_GENERATION_/u)
 fs.writeFileSync(pointer,raw)
 fs.appendFileSync(path.join(f.root,c.series,'calendar-feed.json'),' ')
 assert.throws(()=>verifyFridayCompanionPromotion(c.options),/DRIFT/u)
})


import { loadFridayMechanicalContext } from './friday-mechanical-release.mjs'
import { captureFridayDraftArchive, verifyFridayDraftArchiveAcceptance } from './friday-signed-draft.mjs'
import { verifyDraftAcceptance } from '../prepare-friday-release.mjs'
test('carousel readers select second evidence input, keep mode and release owner, refuse legacy fallback',t=>{
 const f=selectedFixture(t,'friday_carousel'),{root,put,selected}=f
 fs.mkdirSync(path.join(root,'tools'));fs.copyFileSync(new URL('../episode-types.json',import.meta.url),path.join(root,'tools/episode-types.json'))
 put('episode-registry.json',{schema_version:1,active_episode:'ep66',episodes:{ep66:{episode:66,air_date:'2026-10-23',weekday:'fri',slot_type:'fri',status:'in_production',previous_published_episode:'ep64',exception:null}}})
 put(`${f.directory}/equivalence-input.json`,{synthetic:'old legacy input cannot satisfy current'})
 assert.throws(()=>loadFridayMechanicalContext({root,episodeArg:'ep66'}),error=>error.message.includes(`${selected.evidenceDirectory}/equivalence-input.json`))
 const payload=enc({files:{}}),payloadSha=hash(payload),archive=`${selected.evidenceDirectory}/signed-draft/${payloadSha}`
 put(`${archive}/payload.json`,payload)
 put(`${selected.evidenceDirectory}/equivalence-input.json`,{schema_version:'friday-equivalence-input/v1',episode:'ep66',authority:{},archive_root:archive,payload_ref:{path:'payload.json',...ref(payload)},inventory:{},acceptance_ref:{},reviews:[]})
 put(`${selected.evidenceDirectory}/equivalence-mode.json`,{synthetic:'a generation cannot create a second mode'})
 assert.throws(()=>loadFridayMechanicalContext({root,episodeArg:'ep66'}),error=>error.message.includes(`${f.directory}/equivalence-mode.json`))
 put(`${f.directory}/equivalence-mode.json`,{schema_version:'friday-equivalence-mode/v1',episode:'ep66',evidence_mode:'deterministic-equivalence-v1',selected_at:'2026-10-23T10:00:00.000Z'})
 assert.throws(()=>loadFridayMechanicalContext({root,episodeArg:'ep66'}),error=>error.message.includes(`${archive}/capture.json`),'fixed owner mode passed; selected capture remains mandatory')
 put(`${f.directory}/friday-release.jsonl`,'SYNTHETIC PREPARING exists')
 assert.throws(()=>captureFridayDraftArchive({root,episodeArg:'ep66'}),/CANONICAL_RELEASE_STARTED/u)
 const pointer=path.join(root,f.directory,'current-generation.json'),bytes=fs.readFileSync(pointer)
 fs.writeFileSync(pointer,'{}')
 for(const read of [()=>loadFridayMechanicalContext({root,episodeArg:'ep66'}),()=>captureFridayDraftArchive({root,episodeArg:'ep66'}),()=>verifyFridayDraftArchiveAcceptance({root,episodeArg:'ep66',acceptance:{}}),()=>verifyDraftAcceptance({root,episodeArg:'ep66',paths:{card:path.join(root,'ep66/card-data.json')},acceptance:{schema_version:'friday-draft-acceptance-v1',episode:'ep66'}})])assert.throws(read,/FRIDAY_GENERATION_/u)
 fs.writeFileSync(pointer,bytes)
})

import * as transitionApi from './friday-companion-promotion.mjs'
test('partial promotion transition verifies exact before-or-after bytes and resumes original plan',t=>{
 const f=selectedFixture(t),c=captureSyntheticCompanion(f),rename=fs.renameSync
 fs.renameSync=(from,to)=>{rename(from,to);if(to===path.join(f.root,c.series,'editorial.json'))throw Error('SYNTHETIC_CRASH_AFTER_FIRST_RENAME')}
 try{assert.throws(()=>promoteFridayCompanionCandidate({...c.options,trustedLedger:c.trustedLedger}),/SYNTHETIC_CRASH/u)}finally{fs.renameSync=rename}
 const directory=f.selected.evidenceDirectory,planPath=path.join(f.root,directory,'promotion-plan.json'),planRaw=fs.readFileSync(planPath)
 assert.equal(fs.existsSync(path.join(f.root,directory,'promotion-complete.json')),false)
 assert.equal(typeof transitionApi.inspectFridayCompanionPromotionTransition,'function')
 const partial=transitionApi.inspectFridayCompanionPromotionTransition(c.options)
 assert.equal(partial.status,'PREPARING');assert.equal(partial.formal,false)
 assert.equal(partial.candidate_manifest_sha256,c.candidateRef.sha256)
 const target=path.join(f.root,c.series,'source-map.json'),original=fs.readFileSync(target)
 fs.appendFileSync(target,' ')
 assert.throws(()=>transitionApi.inspectFridayCompanionPromotionTransition(c.options),/DRIFT/u)
 fs.writeFileSync(target,original)
 const completed=promoteFridayCompanionCandidate({...c.options,trustedLedger:c.trustedLedger})
 assert.equal(completed.status,'PROMOTED')
 assert.equal(transitionApi.inspectFridayCompanionPromotionTransition(c.options).status,'PROMOTED')
 assert.deepEqual(fs.readFileSync(planPath),planRaw)
 for(const [name,sha]of Object.entries(f.before))assert.equal(hash(fs.readFileSync(path.join(f.root,name))),sha)
})
