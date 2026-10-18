import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import zlib from 'node:zlib'
import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
import { freezeBoundMethods } from './lib/bound-method-snapshots.mjs'
import * as lane from './lib/research-card-lane.mjs'
import { buildManifest, loadEpisodeContract } from './lib/episode-contract.mjs'
import { fixtureForEpisode, eventReviewFixture } from './lib/weekly-taiwan-watch.fixture.mjs'
import { buildWeeklyTaiwanWatch, generateWeeklyTaiwanWatchCalendar, hashText, serializeJson, seriesProfile, seriesRolesFromCards, seriesHtmlFilename, seriesCardFilename } from './lib/weekly-taiwan-watch.mjs'
import { renderWeeklyTaiwanWatchHtml } from './lib/weekly-taiwan-watch-render.mjs'
import { audienceBriefFromValues, CANONICAL_METHOD_DOCS } from './testlib/audience-brief-fixture.mjs'
import { currentCanonicalRefs, readCanonicalAudienceVersion } from './lib/audience-tone-contract.mjs'
const sha = raw => crypto.createHash('sha256').update(raw).digest('hex')
const roles = ['weekly_taiwan_watch', 'weekly_event_review']
let evidenceIndex=0
// Synthetic opaque pixels, valid decoder input; no rendered/real-review claim.
function png(index) {
 const chunk=(name,b)=>{const c=Buffer.concat([Buffer.from(name),b]);let n=0xffffffff;for(const v of c){n^=v;for(let i=0;i<8;i++)n=(n>>>1)^((n&1)?0xedb88320:0)}const out=Buffer.alloc(b.length+12);out.writeUInt32BE(b.length);c.copy(out,4);out.writeUInt32BE((n^0xffffffff)>>>0,out.length-4);return out}
 const h=Buffer.alloc(13);h.writeUInt32BE(1080);h.writeUInt32BE(1080,4);h[8]=8;h[9]=6
 const raw=Buffer.alloc(1080*(1080*4+1),200+index);for(let y=0;y<1080;y++)raw[y*(1080*4+1)]=0
 return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',h),chunk('IDAT',zlib.deflateSync(raw)),chunk('IEND',Buffer.alloc(0))])
}
function fixture(t, role, date='2026-10-23') {
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'friday-companion-synthetic-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}))
 const write=(rel,value)=>{const file=path.join(root,rel);fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,typeof value==='string'||Buffer.isBuffer(value)?value:serializeJson(value))}
 fs.cpSync(import.meta.dirname,path.join(root,'tools'),{recursive:true})
 fs.mkdirSync(path.join(root,'data'),{recursive:true});fs.copyFileSync(path.resolve(import.meta.dirname,'../data/weekly-taiwan-watch-authorities.json'),path.join(root,'data/weekly-taiwan-watch-authorities.json'))
 fs.mkdirSync(path.join(root,'vendor'),{recursive:true});fs.symlinkSync(path.resolve(import.meta.dirname,'../vendor/fonts'),path.join(root,'vendor/fonts'),'dir')
 fs.symlinkSync(path.resolve(import.meta.dirname,'../../node_modules'),path.join(root,'node_modules'),'dir')
 write('episode-registry.json',{schema_version:1,active_episode:'ep66',episodes:{ep64:{episode:64,air_date:'2026-10-16',weekday:'fri',slot_type:'fri',status:'published',previous_published_episode:'ep63',exception:null},ep66:{episode:66,air_date:date,weekday:'fri',slot_type:'fri',status:'in_production',previous_published_episode:'ep64',exception:null}}})
 const contract=loadEpisodeContract({podcastDir:root,episodeArg:'ep66'}),manifest=buildManifest(contract)
 const profile=seriesProfile(role),scope=profile.seriesDirName,input=role==='weekly_event_review'?eventReviewFixture('EP66'):fixtureForEpisode('EP66')
 // Move the synthetic event windows with datetime, never epoch arithmetic.
 const shift=raw=>raw.replace(/2026-08-\d{2}/gu,date=>{const d=new Date(`${date}T00:00:00Z`);d.setUTCDate(d.getUTCDate()+(role==='weekly_event_review'?63:70));return d.toISOString().slice(0,10)})
 input.feed=JSON.parse(shift(JSON.stringify(input.feed)));input.feedRaw=serializeJson(input.feed)
 input.calendar=generateWeeklyTaiwanWatchCalendar(input.feed,input.feedRaw);input.calendarRaw=serializeJson(input.calendar)
 input.editorial=JSON.parse(shift(JSON.stringify(input.editorial)));input.editorial.calendar_sha256=hashText(input.calendarRaw)
 input.editorial.window={...input.calendar.window}
 input.editorial.review.reviewers=['Claude synthetic fixture','Codex synthetic fixture'];input.editorialRaw=serializeJson(input.editorial)
 const data=buildWeeklyTaiwanWatch(input,{requireApproval:true}),cardRoles=seriesRolesFromCards(data.cards)
 const descriptor={feed:`${scope}/calendar-feed.json`,calendar:`${scope}/calendar.json`,editorial:`${scope}/editorial.json`,card_data:`${scope}/card-data.json`,html:`${scope}/${seriesHtmlFilename('EP66',profile)}`,cards:Object.fromEntries(cardRoles.map((r,i)=>[r,`${scope}/${seriesCardFilename('EP66',i+1,r,profile)}`]))}
 manifest.artifacts[role]=descriptor;write('ep66/deliverables.json',manifest)
 for(const [name,raw]of Object.entries({'calendar-feed.json':input.feedRaw,'calendar.json':input.calendarRaw,'editorial.json':input.editorialRaw,'card-data.json':serializeJson(data),'source-map.json':serializeJson({synthetic:true,sources:input.feed.sources})}))write(`ep66/${scope}/${name}`,raw)
 const localRender=require(path.join(root,'tools/lib/weekly-taiwan-watch-render.mjs')).renderWeeklyTaiwanWatchHtml
 write(`ep66/${descriptor.html}`,localRender(data,{reviewStatus:'approved'}))
 Object.values(descriptor.cards).forEach((r,i)=>write(`ep66/${r}`,png(i)))
 // Real existing lineage rule, synthetic prior preview/review; no carousel exists.
 write('ep64/每週台股大小事/editorial.json',{slots:input.editorial.slots.map(s=>({event_id:s.event_id}))})
 write('ep64/上週大小事開獎/editorial.json',{window:{end:'2026-10-18'},slots:[]})
 for(const [rel,raw]of Object.entries(CANONICAL_METHOD_DOCS))write(rel,raw)
 write('ep66/audience-brief.json',audienceBriefFromValues({episode_label:'EP66',audience_version:readCanonicalAudienceVersion(root,66),canonical_refs:currentCanonicalRefs(root,66),carousel_scopes:[scope]},{episode:'ep66',checkpoint:'2026-10-29(Thu) 合成驗證點'}))
 // A clearly synthetic exact verifier fixture, never used as a production seal.
 for(const rel of ['cowork/brief.research.json','cowork/source-freeze.json','cowork/staged/research-pack.md','cowork/staged/event-review-verdicts.json','cowork/staged/event-forward-register.json'])write(`ep66/${rel}`,{synthetic:true,rel})
 const methodRefs=['audience_and_tone','voice_profile','card_format_system'].map((role,i)=>{const rel=['audience-and-tone.md','voice-profile-奎叔.md','card-format-system.md'][i],raw=fs.readFileSync(path.join(root,rel));return {role,path:rel,sha256:sha(raw),bytes:raw.length,producer_lane:'none'}})
 write('ep66/cowork/brief.research.json',{episode:'ep66',phase:'research',required_inputs:methodRefs})
 const briefSha=sha(fs.readFileSync(path.join(root,'ep66/cowork/brief.research.json')))
 freezeBoundMethods({podcastDir:root,episode:'ep66',briefSha256:briefSha})
 write('ep66/cowork/source-freeze.json',{schema_version:'podcast-source-freeze/v1',episode:'ep66',brief_research_sha256:briefSha})
 const base='data/research-card-inputs/ep66',log=`${base}/author-research-model.log`,ledger=`${base}/author-research-ledger.json`
 write(log,'synthetic settled research log')
 write(ledger,{schema_version:'podcast-author/v1',episode:'ep66',phase:'research',child:{phase:'research',group_gone:true,finished_at:'2026-10-23T16:00:00+08:00'},steps:[{label:'author-research',code:0,group_gone:true,log}]})
 const sources=Object.fromEntries(['cowork/brief.research.json','cowork/source-freeze.json','cowork/staged/research-pack.md','cowork/staged/event-review-verdicts.json','cowork/staged/event-forward-register.json'].map(r=>[`ep66/${r}`,sha(fs.readFileSync(path.join(root,'ep66',r)))]))
 write(`${base}/verified.json`,{schema_version:'research-card-input-completion/v1',episode:'ep66',producer:'run-podcast-author-job',authority:'settled-author-research',ledger:{path:ledger,sha256:sha(fs.readFileSync(path.join(root,ledger)))},event:{label:'author-research',code:0,group_gone:true,log,log_sha256:sha(fs.readFileSync(path.join(root,log)))},sources})
 const run=(tool,...args)=>{const p=spawnSync(process.execPath,[path.join(root,'tools',`${tool}.mjs`),'ep66','--research-role',role,...args],{cwd:root,encoding:'utf8',timeout:20000,maxBuffer:1024*1024});assert.ifError(p.error)
  if(process.env.COMPANION_EVIDENCE_DIR) {
   const out=path.resolve(process.env.COMPANION_EVIDENCE_DIR);fs.mkdirSync(out,{recursive:true})
   const prefix=`${String(++evidenceIndex).padStart(3,'0')}-${role}-${tool}`
   fs.writeFileSync(path.join(out,`${prefix}.log`),`SYNTHETIC FIXTURE ONLY\nargs=${JSON.stringify(args)}\nexit=${p.status}\n${p.stdout}${p.stderr}`)
   if(tool==='check-card-source-alignment' && args.includes('--record') && p.status===0)for(const name of ['owner.json','card-render-receipt.json','card-process-receipt.json','visual-signoff.json'])fs.copyFileSync(path.join(root,`data/friday-card-scopes/ep66/${role}/${name}`),path.join(out,`${role}-${name}`))
  }
  return {...p,text:p.stdout+p.stderr}}
 return {lane:require(path.join(root,'tools/lib/research-card-lane.mjs')),root,write,run,scope,descriptor,manifest,base,receipt:name=>path.join(root,`data/friday-card-scopes/ep66/${role}/${name}`)}
}
for(const role of roles)test(`${role}: fixed future owner without carousel; actual source/process/visual gates and mutation rejection`,t=>{
 const f=fixture(t,role)
 assert.equal(typeof lane.bindFridayCompanionOwner,'function')
 const owner=lane.bindFridayCompanionOwner(f.root,'ep66',role)
 assert.equal(owner.directory,`data/friday-card-scopes/ep66/${role}`)
 assert.equal(fs.existsSync(path.join(f.root,'data/research-card-jobs/ep66')),false)
 assert.equal(fs.existsSync(path.join(f.root,'ep66/下週族群風向')),false)
 const population=f.lane.researchCardPopulation(f.root,'ep66',role);assert.equal(population.html,f.descriptor.html)
 assert.notEqual(f.run('check-visual-signoff').status,0)
 assert.notEqual(f.run('check-card-process').status,0)
 assert.notEqual(f.run('check-card-source-alignment').status,0)
 const init=f.run('check-card-process','--scope',f.scope,'--init');assert.equal(init.status,0,init.text)
 const receipt=JSON.parse(fs.readFileSync(f.receipt('card-process-receipt.json'))),rev=receipt.reviews[0]
 rev.reviewers=['Claude synthetic fixture','Codex synthetic fixture'];rev.reviewed_at='2026-10-23(Fri) 21:00:00';rev.audited=[...JSON.parse(fs.readFileSync(path.join(f.root,'ep66/cowork/method-snapshots/manifest.json'))).inputs.filter(i=>['audience_and_tone','voice_profile','card_format_system'].includes(i.role)).map(i=>i.snapshot_path),'ep66/audience-brief.json']
 for(const key of Object.keys(rev.items))rev.items[key]={status:'pass',note:`${key} 合成 fixture，當版檢查未解問題為零；不是模型或本人簽核。`}
 rev.items['CARD-COVER-02']=role==='weekly_taiwan_watch'?{status:'n_a',note:'固定系列每週台股大小事依 CARD-WEEKLY-H1-01 驗。'}:{status:'pass',note:'主標：合成消息之後\n具體錨點：本集研究原件\n觀眾問題：價格能否接上\n淘汰平淡候選：資料目錄；沒有衝突'}
 f.write(path.relative(f.root,f.receipt('card-process-receipt.json')),receipt)
 const process=f.run('check-card-process');assert.equal(process.status,0,process.text)
 const signed=f.run('check-visual-signoff','--sign','synthetic fixture reviewer','--scope',f.scope);assert.equal(signed.status,0,signed.text)
 assert.equal(f.run('check-visual-signoff').status,0)
 const record=f.run('check-card-source-alignment','--record');assert.equal(record.status,0,record.text)
 const snapshot=JSON.parse(fs.readFileSync(f.receipt('card-render-receipt.json')))
 for(const key of ['feed','calendar','editorial','card_data'])assert.ok(snapshot.source_hashes[f.descriptor[key]],f.descriptor[key])
 assert.ok(snapshot.source_hashes[`${f.scope}/source-map.json`])
 assert.equal(f.run('check-card-source-alignment').status,0)
 const other=role==='weekly_taiwan_watch'?'weekly_event_review':'weekly_taiwan_watch'
 f.manifest.artifacts[other]={html:'unrelated/card.html',cards:{cover:'unrelated/card.png'}}
 f.write('ep66/deliverables.json',f.manifest)
 const independent=f.run('check-card-source-alignment');assert.equal(independent.status,0,independent.text)
 // QA's actual CLI refuses cross-role HTML before any browser launch.
 const qa=f.run('check-card-qa','--html','../other.html');assert.notEqual(qa.status,0);assert.match(qa.text,/RESEARCH_CARD_HTML_OVERRIDE/)
 f.write(`ep66/${f.scope}/source-map.json`,{synthetic:true,mutated:true});assert.notEqual(f.run('check-card-source-alignment').status,0)
 f.write(`ep66/${f.descriptor.html}`,'<main>synthetic source mutation</main>');assert.notEqual(f.run('check-card-process').status,0)
})
test('future/role/owner/manifest/source guards fail closed',t=>{
 assert.equal(typeof lane.bindFridayCompanionOwner,'function')
 const f=fixture(t,roles[0]);assert.throws(()=>f.lane.researchCardPopulation(f.root,'ep66',roles[0]),/OWNER/)
 assert.throws(()=>lane.bindFridayCompanionOwner(f.root,'ep66','arbitrary'),/ROLE/)
 const old=fixture(t,roles[0],'2026-10-16');assert.throws(()=>lane.bindFridayCompanionOwner(old.root,'ep66',roles[0]),/APPLICABLE/)
 lane.bindFridayCompanionOwner(f.root,'ep66',roles[0]);const pop=f.lane.researchCardPopulation(f.root,'ep66',roles[0])
 f.write(`ep66/${pop.scope}/undeclared.png`,png(7));assert.throws(()=>f.lane.researchCardPopulation(f.root,'ep66',roles[0]),/UNDECLARED/);fs.unlinkSync(path.join(f.root,`ep66/${pop.scope}/undeclared.png`))
 f.manifest.artifacts[roles[1]]={html:f.descriptor.html};f.write('ep66/deliverables.json',f.manifest);assert.throws(()=>f.lane.researchCardPopulation(f.root,'ep66',roles[0]),/DUPLICATE_OWNER/)
 delete f.manifest.artifacts[roles[1]];f.manifest.artifacts[roles[0]].feed='../outside.json';f.write('ep66/deliverables.json',f.manifest);assert.throws(()=>f.lane.researchCardPopulation(f.root,'ep66',roles[0]),/MANIFEST/)
})

test('fixed owner rejects spoofing, old dates, orphan ledgers, aliases and missing semantic research',t=>{
 const role=roles[0],f=fixture(t,role)
 const nonFriday=fixture(t,role),registry=JSON.parse(fs.readFileSync(path.join(nonFriday.root,'episode-registry.json')))
 registry.episodes.ep66.air_date='2026-10-24';nonFriday.write('episode-registry.json',registry)
 assert.throws(()=>lane.bindFridayCompanionOwner(nonFriday.root,'ep66',role))
 assert.equal(fs.existsSync(path.join(nonFriday.root,'data/friday-card-scopes')),false)
 const orphan=`data/friday-card-scopes/ep66/${role}`
 f.write(`${orphan}/latest.json`,{attempts:1})
 assert.throws(()=>lane.bindFridayCompanionOwner(f.root,'ep66',role),/OWNER/)
 fs.unlinkSync(path.join(f.root,`${orphan}/latest.json`));lane.bindFridayCompanionOwner(f.root,'ep66',role)
 const file=path.join(f.root,`${orphan}/owner.json`),original=fs.readFileSync(file)
 f.write(`${orphan}/owner.json`,{schema_version:'friday-companion-owner/v1',episode:'ep66',role,lane:'friday-companion',air_date:'2026-10-16'})
 assert.throws(()=>f.lane.researchCardPopulation(f.root,'ep66',role),/OWNER/);fs.writeFileSync(file,original)
 f.manifest.artifacts.weekly_event_review={feed:`./${f.descriptor.feed}`};f.write('ep66/deliverables.json',f.manifest)
 assert.throws(()=>f.lane.researchCardPopulation(f.root,'ep66',role),/DUPLICATE_OWNER/)
 delete f.manifest.artifacts.weekly_event_review;f.write('ep66/deliverables.json',f.manifest)
 const sourceMap=`ep66/${f.scope}/source-map.json`;fs.unlinkSync(path.join(f.root,sourceMap))
 f.write('synthetic-outside.json',{synthetic:true})
 fs.symlinkSync(path.join(f.root,'synthetic-outside.json'),path.join(f.root,sourceMap))
 assert.throws(()=>f.lane.researchCardPopulation(f.root,'ep66',role),/SYMLINK/)
 fs.unlinkSync(path.join(f.root,sourceMap));f.write(sourceMap,{synthetic:true})
 f.write('ep66/cowork/staged/research-pack.md','synthetic research source mutation')
 assert.throws(()=>f.lane.researchCardPopulation(f.root,'ep66',role),/RESEARCH_COMPLETION/)
 fs.unlinkSync(path.join(f.root,`${f.base}/verified.json`))
 assert.throws(()=>f.lane.researchCardPopulation(f.root,'ep66',role),/RESEARCH_COMPLETION/)
})
