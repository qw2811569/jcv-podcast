import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { fixtureForEpisode, eventReviewFixture } from './lib/weekly-taiwan-watch.fixture.mjs'
import { buildWeeklyTaiwanWatch, serializeJson, generateWeeklyTaiwanWatchCalendar, hashText } from './lib/weekly-taiwan-watch.mjs'
const hash = raw => crypto.createHash('sha256').update(raw).digest('hex')
const api = await import('./lib/friday-companion-promotion.mjs').catch(e=>{if(e.code==='ERR_MODULE_NOT_FOUND')return {};throw e})
for(const role of ['weekly_taiwan_watch','weekly_event_review'])test(`${role}: synthetic actual Chrome CLI candidate promotes only from two exact durable reviews without changing pixels or public copy`, { timeout:120_000 }, t => {
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'friday-candidate-'))
 t.after(()=>{if(process.env.COMPANION_PROMOTION_EVIDENCE_DIR){const dir=path.resolve(process.env.COMPANION_PROMOTION_EVIDENCE_DIR,role);fs.mkdirSync(path.dirname(dir),{recursive:true});fs.cpSync(path.join(root,'data/friday-card-scopes/ep66',role),dir,{recursive:true});fs.writeFileSync(path.join(dir,'SYNTHETIC-ONLY.txt'),'SYNTHETIC FIXTURE ONLY; no model call or real ACCEPT; canonical last PNG deliberately tampered in final negative test.\n')}fs.rmSync(root,{recursive:true,force:true})})
 fs.cpSync(import.meta.dirname,path.join(root,'tools'),{recursive:true})
 fs.mkdirSync(path.join(root,'data'),{recursive:true})
 fs.copyFileSync(path.resolve(import.meta.dirname,'../data/weekly-taiwan-watch-authorities.json'),path.join(root,'data/weekly-taiwan-watch-authorities.json'))
 fs.mkdirSync(path.join(root,'vendor'));fs.symlinkSync(path.resolve(import.meta.dirname,'../vendor/fonts'),path.join(root,'vendor/fonts'),'dir')
 fs.symlinkSync(path.resolve(import.meta.dirname,'../../node_modules'),path.join(root,'node_modules'),'dir')
 const write=(rel,raw)=>{fs.mkdirSync(path.dirname(path.join(root,rel)),{recursive:true});fs.writeFileSync(path.join(root,rel),raw)}
 write('episode-registry.json',serializeJson({schema_version:1,active_episode:'ep66',episodes:{ep66:{episode:66,air_date:'2026-10-23',weekday:'fri',slot_type:'fri',status:'in_production',previous_published_episode:'ep64',exception:null}}}))
 const series=role==='weekly_event_review'?'ep66/上週大小事開獎':'ep66/每週台股大小事'
 const rawRefs={}
 const input=role==='weekly_event_review'?eventReviewFixture('EP66'):fixtureForEpisode('EP66'),shift=raw=>raw.replace(/2026-08-\d{2}/gu,day=>{const d=new Date(`${day}T00:00:00Z`);d.setUTCDate(d.getUTCDate()+(role==='weekly_event_review'?63:70));return d.toISOString().slice(0,10)})
 input.feed=JSON.parse(shift(JSON.stringify(input.feed)))
 for(const source of input.feed.sources){const raw=serializeJson({synthetic:true,source_id:source.source_id});source.raw_sha256=hash(raw);source.retrieval_status='fetched';source.retrieval_note=null;const rel=`${series}/raw/${source.raw_sha256}.json`;write(rel,raw);rawRefs[rel]=source.raw_sha256}
 input.feedRaw=serializeJson(input.feed)
 input.calendar=generateWeeklyTaiwanWatchCalendar(input.feed,input.feedRaw);input.calendarRaw=serializeJson(input.calendar)
 input.editorial=JSON.parse(shift(JSON.stringify(input.editorial)));input.editorial.calendar_sha256=hashText(input.calendarRaw);input.editorial.window={...input.calendar.window};input.editorial.review={status:'pending',reviewers:[],approved_at:null};input.editorialRaw=serializeJson(input.editorial)
 const sources={'calendar-feed.json':input.feedRaw,'calendar.json':input.calendarRaw,'editorial.json':input.editorialRaw,'card-data.json':serializeJson(buildWeeklyTaiwanWatch(input))}
 for(const [name,raw]of Object.entries(sources))write(`${series}/${name}`,raw)
 write(`${series}/original.png`,'preserved canonical placeholder')
 const before=Object.fromEntries([...Object.keys(sources),'original.png'].map(name=>[name,hash(fs.readFileSync(path.join(root,series,name)))]))
 const run=(extra=[])=>spawnSync(process.execPath,[path.join(root,'tools/render-weekly-taiwan-watch.mjs'),'--episode','ep66','--stage','review','--series-dir',path.join(root,series),'--layout','candidate-final',...extra],{cwd:root,encoding:'utf8',timeout:100_000})
 write(`${series}/source-map.json`,serializeJson({schema_version:'synthetic-source-map/v1',raw_input_refs:Object.fromEntries(['feed','calendar','editorial'].map((key,i)=>[key,{path:`${series}/${['calendar-feed.json','calendar.json','editorial.json'][i]}`,sha256:hash(input[`${key}Raw`]),bytes:Buffer.byteLength(input[`${key}Raw`])} ])),text:'合成固定原文 2026-10-23(Fri)'}))
 const made=run();assert.equal(made.status,0,(made.stderr+made.stdout).slice(-2500))
 const base=path.join(root,`data/friday-card-scopes/ep66/${role}/candidates`)
 const directories=fs.readdirSync(base);assert.equal(directories.length,1)
 const candidate=path.join(base,directories[0]),manifest=JSON.parse(fs.readFileSync(path.join(candidate,'candidate-manifest.json')))
 for(const hash of Object.values(rawRefs))assert.ok(manifest.outputs[`inputs/raw/${hash}.json`],'candidate must archive original raw source before first review')
 assert.equal(manifest.formal,false);assert.equal(manifest.review_status,'pending')
 const outputs=Object.entries(manifest.outputs)
 const full=outputs.filter(([rel])=>rel.endsWith('.png')&&!rel.startsWith('240/')),small=outputs.filter(([rel])=>rel.startsWith('240/')&&rel.endsWith('.png'))
 assert.equal(full.length,5);assert.equal(small.length,5)
 for(const [rel,ref]of outputs){const bytes=fs.readFileSync(path.join(candidate,rel));assert.equal(hash(bytes),ref.sha256);if(rel.endsWith('.png')){const size=rel.startsWith('240/')?240:1080;assert.equal(bytes.readUInt32BE(16),size);assert.equal(bytes.readUInt32BE(20),size)}}
 for(const [name,sha]of Object.entries(before))assert.equal(hash(fs.readFileSync(path.join(root,series,name))),sha)
 assert.match(outputs.find(([rel])=>rel.endsWith('.html'))[0],/EP66/u)

 assert.equal(typeof api.promoteFridayCompanionCandidate,'function','missing typed companion promotion leaves canonical pending')
 const candidateManifest=path.relative(root,path.join(candidate,'candidate-manifest.json'))
 const options={podcastDir:root,episode:'ep66',role,candidateManifest}
 const localApi=createRequire(import.meta.url)(path.join(root,'tools/lib/friday-companion-promotion.mjs'))
 write(`data/friday-card-scopes/ep66/${role}/owner.json`,serializeJson({schema_version:'friday-companion-owner/v1',episode:'ep66',role,lane:'friday-companion',air_date:'2026-10-23'}))
 const collected=localApi.collectFridayCompanionCandidate(options)
 assert.equal(collected.manifest_sha256,hash(fs.readFileSync(path.join(root,candidateManifest))))
 // All review/findings/launcher records below are explicit synthetic fixtures,
 // never a model ACCEPT or a human signoff. No launcher/model/network is called.
 const started=new Date().toISOString(),finished=new Date().toISOString()
 const trustedLedger={episode:'ep66',draft_review_paths:[],draft_review_provenance:{},source_sha256:{}}
 const research='data/research-card-inputs/ep66',log=`${research}/author-research-model.log`,ledger=`${research}/author-research-ledger.json`
 const sourceNames=['cowork/brief.research.json','cowork/source-freeze.json','cowork/staged/research-pack.md','cowork/staged/event-review-verdicts.json','cowork/staged/event-forward-register.json']
 for(const rel of sourceNames)write(`ep66/${rel}`,serializeJson({synthetic:true,rel}))
 write(log,'synthetic research log')
 write(ledger,serializeJson({schema_version:'podcast-author/v1',episode:'ep66',phase:'research',child:{phase:'research',group_gone:true,finished_at:finished},steps:[{label:'author-research',code:0,group_gone:true,log}]}))
 const researchSources=Object.fromEntries(sourceNames.map(rel=>[`ep66/${rel}`,hash(fs.readFileSync(path.join(root,'ep66',rel)))]))
 write(`${research}/verified.json`,serializeJson({schema_version:'research-card-input-completion/v1',episode:'ep66',producer:'run-podcast-author-job',authority:'settled-author-research',ledger:{path:ledger,sha256:hash(fs.readFileSync(path.join(root,ledger)))},event:{label:'author-research',code:0,group_gone:true,log,log_sha256:hash(fs.readFileSync(path.join(root,log)))},sources:researchSources}))
 write('ep66/audience-brief.json',serializeJson({synthetic:true}))
 write('ep66/cowork/method-snapshots/manifest.json',serializeJson({synthetic:true}))
 trustedLedger.source_sha256={...Object.fromEntries(['calendar-feed.json','calendar.json','editorial.json','card-data.json','source-map.json'].map(name=>[`${series}/${name}`,hash(fs.readFileSync(path.join(root,series,name)))])),...researchSources,...Object.fromEntries(['ep66/audience-brief.json','ep66/cowork/method-snapshots/manifest.json'].map(rel=>[rel,hash(fs.readFileSync(path.join(root,rel)))]))}
 for(const [who,nonce]of [['Claude','a'.repeat(32)],['Codex','b'.repeat(32)]]) {
  const rel=`data/friday-card-scopes/ep66/${role}/${who}.md`,findings=`data/friday-card-scopes/ep66/${role}/${who}-findings.json`
  write(findings,serializeJson({synthetic:true,reviewer:who,observations:['明示合成 fixture，非真審核']}))
  write(rel,`SYNTHETIC ONLY\nREVIEWER: ${who}\nCARD_REVIEW_VERDICT: ACCEPT\nCARD_SUBJECT_SHA256: ${collected.manifest_sha256}\nCARD_SOURCE_SHA256: ${hash(JSON.stringify(trustedLedger.source_sha256))}\nCARD_REVIEW_RUN_NONCE: ${nonce}\n`)
  trustedLedger.draft_review_paths.push(rel)
  trustedLedger.draft_review_provenance[rel]={provider:who.toLowerCase(),launcher_code:0,nonce,review_sha256:hash(fs.readFileSync(path.join(root,rel))),candidate_manifest_sha256:collected.manifest_sha256,started_at:started,finished_at:finished,findings_path:findings,findings_sha256:hash(fs.readFileSync(path.join(root,findings)))}
 }
 const beforeBad=hash(fs.readFileSync(path.join(root,series,'editorial.json')))
 for(const mutate of [l=>{l.draft_review_provenance[l.draft_review_paths[0]].launcher_code=1},l=>{delete l.draft_review_provenance[l.draft_review_paths[0]].finished_at},l=>{l.draft_review_provenance[l.draft_review_paths[0]].candidate_manifest_sha256='0'.repeat(64)},l=>{l.draft_review_paths=[l.draft_review_paths[0],l.draft_review_paths[0]]},l=>{l.draft_review_provenance[l.draft_review_paths[0]].started_at='2026-10-17T00:00:00Z'},l=>{l.draft_review_provenance[l.draft_review_paths[1]].nonce='a'.repeat(32)},l=>{l.draft_review_provenance[l.draft_review_paths[1]].findings_path=l.draft_review_provenance[l.draft_review_paths[0]].findings_path},l=>{l.draft_review_provenance[l.draft_review_paths[0]].findings_sha256='f'.repeat(64)},l=>{l.source_sha256['ep66/audience-brief.json']='0'.repeat(64)}]) {
  const bad=structuredClone(trustedLedger);mutate(bad)
  assert.throws(()=>localApi.promoteFridayCompanionCandidate({...options,trustedLedger:bad}))
  assert.equal(hash(fs.readFileSync(path.join(root,series,'editorial.json'))),beforeBad)
 }
 const reviewed=localApi.verifyFridayCompanionCandidateReviews({...options,trustedLedger})
 assert.equal(reviewed.source_digest,hash(JSON.stringify(trustedLedger.source_sha256)))
 assert.notEqual(reviewed.source_digest,collected.source_digest)
 assert.throws(()=>localApi.promoteFridayCompanionCandidate({...options,trusted:true,reviewers:['Claude','Codex']}))
 const sourceOriginal=fs.readFileSync(path.join(root,series,'calendar-feed.json'))
 fs.appendFileSync(path.join(root,series,'calendar-feed.json'),' ')
 assert.throws(()=>localApi.promoteFridayCompanionCandidate({...options,trustedLedger}),/SOURCE_DRIFT/)
 fs.writeFileSync(path.join(root,series,'calendar-feed.json'),sourceOriginal)
 const promoted=localApi.promoteFridayCompanionCandidate({...options,trustedLedger})
 assert.equal(promoted.schema_version,'friday-companion-promotion-proof/v1')
 assert.equal(promoted.formal,false,'four parent gates are still required')
 const approval=JSON.parse(fs.readFileSync(path.join(root,series,'editorial.json'))).review
 assert.deepEqual(approval,{status:'approved',reviewers:['Claude','Codex'],approved_at:finished.replace(/\.\d{3}Z$/u,'Z')})
 const approvedEditorial=JSON.parse(fs.readFileSync(path.join(root,series,'editorial.json')));delete approvedEditorial.review
 const original=structuredClone(input.editorial);delete original.review;assert.deepEqual(approvedEditorial,original)
 for(const [rel]of [...full,...small])assert.deepEqual(fs.readFileSync(path.join(root,series,rel)),fs.readFileSync(path.join(candidate,rel)))
 const html=outputs.find(([rel])=>rel.endsWith('.html'))[0]
 assert.equal(fs.readFileSync(path.join(root,series,html),'utf8'),fs.readFileSync(path.join(candidate,html),'utf8').replace('data-formal="false" data-review-candidate="true" ',''))
 const map=JSON.parse(fs.readFileSync(path.join(root,series,'source-map.json')))
 assert.equal(map.text,'合成固定原文 2026-10-23(Fri)')
 assert.equal(map.raw_input_refs.editorial.sha256,hash(fs.readFileSync(path.join(root,series,'editorial.json'))))
 assert.deepEqual(localApi.promoteFridayCompanionCandidate({...options,trustedLedger}),promoted,'complete own receipt is idempotent')
 assert.deepEqual(localApi.verifyFridayCompanionPromotion(options),promoted)
 // A partial write cannot be read as verified. Exact PREPARING may resume.
 const rawRel=Object.keys(rawRefs)[0],rawOriginal=fs.readFileSync(path.join(root,rawRel))
 fs.appendFileSync(path.join(root,rawRel),'raw mutation')
 assert.throws(()=>localApi.verifyFridayCompanionPromotion(options),/RAW_SOURCE_DRIFT/)
 fs.writeFileSync(path.join(root,rawRel),rawOriginal)
 const complete=promoted.receipt_path,completeRaw=fs.readFileSync(path.join(root,complete))
 fs.unlinkSync(path.join(root,complete)) // isolated fault simulation, never production lock deletion
 assert.throws(()=>localApi.verifyFridayCompanionPromotion(options),/COMPLETE/)
 const resumed=localApi.promoteFridayCompanionCandidate({...options,trustedLedger});assert.deepEqual(resumed,promoted)
 assert.deepEqual(fs.readFileSync(path.join(root,complete)),completeRaw)
 fs.appendFileSync(path.join(root,series,full[0][0]),'tampered')
 assert.throws(()=>localApi.verifyFridayCompanionPromotion(options),/DRIFT/)
 assert.throws(()=>localApi.promoteFridayCompanionCandidate({...options,trustedLedger}),/DRIFT/)
})
