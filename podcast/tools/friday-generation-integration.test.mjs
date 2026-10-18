// Synthetic provider fixtures exercise the real carousel and companion gates.
// Includes peer-only QA changes and one episode's actual three-role coordinator.
// No fixture verdict represents a real model review or public content acceptance.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'
import { fixtureForEpisode, eventReviewFixture } from './lib/weekly-taiwan-watch.fixture.mjs'
import { buildWeeklyTaiwanWatch, serializeJson, generateWeeklyTaiwanWatchCalendar, seriesRolesFromCards, seriesProfile, seriesCardFilename, seriesHtmlFilename } from './lib/weekly-taiwan-watch.mjs'
import { buildManifest, loadEpisodeContract } from './lib/episode-contract.mjs'
const TOOLS=import.meta.dirname
const {prepareFutureFridayCardFixture}=await import(pathToFileURL(`${TOOLS}/testlib/friday-future-authority-fixture.mjs`).href)
const {carouselAudienceForScope}=await import(pathToFileURL(`${TOOLS}/lib/audience-tone-contract.mjs`).href)
const hash=raw=>crypto.createHash('sha256').update(raw).digest('hex')
function prepareCompanion(f,role){
 const scope=seriesProfile(role).seriesDirName
  const input=role==='weekly_event_review'?eventReviewFixture('EP60'):fixtureForEpisode('EP60'),series=`ep60/${scope}`,shift=raw=>raw.replace(/2026-08-\d{2}/gu,day=>{const d=new Date(`${day}T00:00:00Z`);d.setUTCDate(d.getUTCDate()+(role==='weekly_event_review'?63:70));return d.toISOString().slice(0,10)})
  input.feed=JSON.parse(shift(JSON.stringify(input.feed)))
  for(const source of input.feed.sources){const raw=serializeJson({synthetic:true,source_id:source.source_id,claim:'哪個事件改變下一段利率預期，需求能不能跟上？'});source.raw_sha256=hash(raw);source.retrieval_status='fetched';source.retrieval_note=null;f.write(`${series}/raw/${source.raw_sha256}.json`,raw)}
  input.feedRaw=serializeJson(input.feed);input.calendar=generateWeeklyTaiwanWatchCalendar(input.feed,input.feedRaw);input.calendarRaw=serializeJson(input.calendar)
  input.editorial=JSON.parse(shift(JSON.stringify(input.editorial)));input.editorial.calendar_sha256=hash(input.calendarRaw);input.editorial.window={...input.calendar.window};input.editorial.review={status:'pending',reviewers:[],approved_at:null};input.editorialRaw=serializeJson(input.editorial)
  for(const [name,raw]of Object.entries({'calendar-feed.json':input.feedRaw,'calendar.json':input.calendarRaw,'editorial.json':input.editorialRaw,'card-data.json':serializeJson(buildWeeklyTaiwanWatch(input))}))f.write(`${series}/${name}`,raw)
  f.write(`${series}/source-map.json`,{schema_version:'synthetic-source-map/v1',sources:input.feed.sources,raw_input_refs:Object.fromEntries(['feed','calendar','editorial'].map((key,i)=>[key,{path:`${series}/${['calendar-feed.json','calendar.json','editorial.json'][i]}`,sha256:hash(input[`${key}Raw`]),bytes:Buffer.byteLength(input[`${key}Raw`])}]))})
  const profile=seriesProfile(role),data=buildWeeklyTaiwanWatch(input),roles=seriesRolesFromCards(data.cards)
  const manifest=JSON.parse(fs.readFileSync(path.join(f.root,'ep60/deliverables.json'))) // producer merges only its own descriptor
  manifest.artifacts[role]={feed:`${scope}/calendar-feed.json`,calendar:`${scope}/calendar.json`,editorial:`${scope}/editorial.json`,card_data:`${scope}/card-data.json`,html:`${scope}/${seriesHtmlFilename('EP60',profile)}`,cards:Object.fromEntries(roles.map((r,i)=>[r,`${scope}/${seriesCardFilename('EP60',i+1,r,profile)}`]))}
  f.write('ep60/deliverables.json',manifest)
 }

test('SYNTHETIC trusted original REJECT repairs one generation through actual runner and original gates',{timeout:600000},async t=>{
 const f=await prepareFutureFridayCardFixture(t,{q1:'issued',priorFriday:true})
 const local=await import(pathToFileURL(path.join(f.root,'tools/run-podcast-card-job.mjs')).href)
 const role='weekly_taiwan_watch',calls=[],owner=`data/friday-card-scopes/ep60/${role}`,scope=seriesProfile(role).seriesDirName
 const usage=provider=>provider==='claude'?JSON.stringify({type:'result',usage:{input_tokens:11,output_tokens:7},total_cost_usd:0.02})+'\n':'tokens used\n123\n'
 const originals=()=>Object.fromEntries(['ep60/cowork/staged/research-pack.md','data/research-card-inputs/ep60/verified.json','ep60/cowork/source-freeze.json','ep60/cowork/method-snapshots/manifest.json'].filter(p=>fs.existsSync(path.join(f.root,p))).map(p=>[p,hash(fs.readFileSync(path.join(f.root,p)))]))
 const researchBefore=originals()
 f.write('synthetic-clock.mjs',`const D=Date;globalThis.Date=class extends D{constructor(...a){super(...(a.length?a:['2026-10-23T10:31:00Z']))}static now(){return new D('2026-10-23T10:31:00Z').getTime()}}`)
 const runner=async(file,args,options)=>{
  const tool=path.basename(args[0]??''),prompt=tool.startsWith('launch-')?fs.readFileSync(args.at(-1),'utf8'):''
  if(tool.startsWith('launch-')){
   if(prompt.includes('產製階段不作內容接受簽核')){
    calls.push('production')
    if(calls.length===1)prepareCompanion(f,role)
    else {
     const api=await import(pathToFileURL(path.join(f.root,'tools/lib/weekly-taiwan-watch.mjs')).href)
     const series=path.join(f.root,'ep60',scope),input=api.loadWeeklyTaiwanWatch(series)
     input.editorial.cover.question='哪個事件改變下一段利率預期，需求能不能跟上？';input.editorialRaw=serializeJson(input.editorial)
     f.write(`ep60/${scope}/editorial.json`,input.editorialRaw)
     f.write(`ep60/${scope}/card-data.json`,serializeJson(buildWeeklyTaiwanWatch(input)))
     const map=JSON.parse(fs.readFileSync(path.join(series,'source-map.json')));map.raw_input_refs.editorial.sha256=hash(input.editorialRaw);map.raw_input_refs.editorial.bytes=Buffer.byteLength(input.editorialRaw);f.write(`ep60/${scope}/source-map.json`,map)
    }
    fs.appendFileSync(options.log,usage('claude'));return {code:0,group_gone:true}
   }
   const provider=tool==='launch-claude.sh'?'claude':'codex';calls.push(provider)
   const candidate=local.fridayCompanionCandidateSubject(f.root,'ep60',role),nonce=/CARD_REVIEW_RUN_NONCE: ([a-f0-9]{32})/u.exec(prompt)?.[1];assert.ok(nonce)
   const brief=JSON.parse(fs.readFileSync(path.join(f.root,'ep60/audience-brief.json'))),aud=carouselAudienceForScope(brief,scope)
   const audience={brief_sha256:hash(fs.readFileSync(path.join(f.root,'ep60/audience-brief.json'))),audience_version:brief.audience_version,primary_entry_state:brief.primary_entry_state,scope,audience_binding:aud.audience_binding,named_subject:aud.named_subject,current_conflict:aud.current_conflict,stock_or_financial_payoff:aud.stock_or_financial_payoff,next_public_checkpoint:aud.next_public_checkpoint,canonical_refs:brief.canonical_refs}
   const methods=JSON.parse(fs.readFileSync(path.join(f.root,'ep60/cowork/method-snapshots/manifest.json')))
   const items=Object.fromEntries(['CARD-COPY-04','CARD-COPY-05','CARD-ILLO-02','CARD-PROC-01','CARD-PROC-02','CARD-COVER-02','CARD-AUD-01'].map(key=>[key,{status:'pass',note:`SYNTHETIC ${provider} own ${key} finding, no human acceptance claimed`}]))
   items['CARD-COVER-02']=role==='weekly_taiwan_watch'?{status:'n_a',note:'固定系列 h1 依 CARD-WEEKLY-H1-01 驗；合成fixture，不冒內容審核。'}:{status:'pass',note:'主標：合成消息之後\n具體錨點：本集研究原件\n觀眾問題：價格能否接上\n淘汰平淡候選：資料目錄；沒有衝突'}
   const findings={schema_version:'friday-companion-human-findings/v1',provider,candidate_manifest_sha256:candidate.manifest_sha256,cards:Object.keys(candidate.outputs).filter(name=>name.endsWith('.png')&&!name.startsWith('240/')).map(name=>({path:name,content:'SYNTHETIC content finding',numbers:'SYNTHETIC per-number finding',view_1080:'SYNTHETIC image review fixture',view_240:'SYNTHETIC image review fixture'})),process:{reviewers:[provider],audited:[...methods.inputs.filter(x=>['audience_and_tone','voice_profile','card_format_system'].includes(x.role)).map(x=>x.snapshot_path),'ep60/audience-brief.json'],audience,items}}
   const dir=path.relative(f.root,path.dirname(args.at(-1))),verdict=provider==='claude'&&calls.length<=3?'REJECT':'ACCEPT'
   if(verdict==='REJECT'){
    const base=path.posix.dirname(candidate.manifest_path),target=`${base}/inputs/card-data.json`,manifest=JSON.parse(fs.readFileSync(path.join(f.root,candidate.manifest_path))),evidence=Object.keys(manifest.outputs).find(n=>n.startsWith('inputs/raw/'))
    const ref=p=>{const raw=fs.readFileSync(path.join(f.root,p));return {path:p,sha256:hash(raw),bytes:raw.length}}
    findings.defects=[{defect_id:`${provider}-question-1`,kind:'json_text_mismatch/v1',target:{ref:ref(target),pointer:'/cover/question',observed:JSON.parse(fs.readFileSync(path.join(f.root,target))).cover.question},evidence:{ref:ref(`${base}/${evidence}`),pointer:'/claim',expected:'哪個事件改變下一段利率預期，需求能不能跟上？'}}]
   }
   const raw=serializeJson(findings)
   f.write(`${dir}/${provider}-findings-1.json`,raw)
   f.write(`${dir}/${provider}-review-1.md`,`SYNTHETIC wrapper fixture; no real model or human review.\nREVIEWER: ${provider==='claude'?'Claude':'Codex'}\nCARD_REVIEW_VERDICT: ${verdict}\nCARD_SUBJECT_SHA256: ${candidate.manifest_sha256}\nCARD_SOURCE_SHA256: ${candidate.research_source_digest}\nCARD_CANDIDATE_SOURCE_SHA256: ${candidate.source_digest}\nCARD_RENDER_SCOPE_SHA256: ${hash(JSON.stringify(local.fridayCardOutputHashes(f.root,'ep60',role)))}\nCARD_REVIEW_RUN_NONCE: ${nonce}\nCARD_HUMAN_FINDINGS_SHA256: ${hash(raw)}\n`)
   fs.appendFileSync(options.log,usage(provider));return {code:0,group_gone:true}
  }
  const r=spawnSync(file,args,{cwd:options.cwd,env:{...options.env,NODE_OPTIONS:`--import=${pathToFileURL(path.join(f.root,'synthetic-clock.mjs')).href}`},encoding:'utf8',timeout:110000})
  fs.appendFileSync(options.log,(r.stdout??'')+(r.stderr??''));if(r.status!==0)t.diagnostic(tool+' exit='+r.status+' '+(r.stdout??'')+(r.stderr??''));return {code:r.status??1,group_gone:true}
 }
 const options={podcastDir:f.root,workspaceRoot:f.root,episodeArg:'ep60',role,now:f.now,clock:()=>f.now,runner,diskSpace:()=>({ok:true}),producerBusy:()=>false}
 const rejected=await local.runFridayCardScope(options)
 t.diagnostic('ORIGINAL '+JSON.stringify({status:rejected.status,reason:rejected.reason,errors:rejected.input_errors,calls}))
 assert.equal(rejected.reason,'friday_original_pair_rejected')
 assert.deepEqual(calls,['production','claude','codex'])
 const originalManifest=JSON.parse(fs.readFileSync(path.join(f.root,rejected.candidate_manifest)))
 const oldNames=[rejected.candidate_manifest,...Object.keys(originalManifest.outputs).map(n=>`${path.posix.dirname(rejected.candidate_manifest)}/${n}`),`${owner}/claude-review-1.md`,`${owner}/codex-review-1.md`,`${owner}/claude-findings-1.json`,`${owner}/codex-findings-1.json`,rejected.terminal_review_pair.path]
 const old=Object.fromEntries(oldNames.map(p=>[p,hash(fs.readFileSync(path.join(f.root,p)))]))
 const noDisk=await local.runFridayCardScope({...options,diskSpace:()=>({ok:false})})
 assert.equal(noDisk.formal,false);assert.equal(calls.length,3,'no repair entitlement spent on disk gate')
 const expired=new Date('2026-10-23T22:00:00+08:00')
 assert.equal((await local.runFridayCardScope({...options,clock:()=>expired})).formal,false)
 assert.equal(calls.length,3,'fresh 22:00 clock cannot launch a correction')
 const repaired=await local.runFridayCardScope(options)
 t.diagnostic('REPAIR '+JSON.stringify({status:repaired.status,reason:repaired.reason,errors:repaired.input_errors,steps:repaired.steps?.map(s=>({label:s.label,code:s.code,error:s.error})),sets:repaired.sets,calls}))
 assert.equal(repaired.formal,true,'one original typed REJECT must reach fresh capture/pair and original gates')
 assert.deepEqual(calls,['production','claude','codex','production','claude','codex'])
 assert.deepEqual(originals(),researchBefore)
 for(const [p,h]of Object.entries(old))assert.equal(hash(fs.readFileSync(path.join(f.root,p))),h,p)
 assert.equal((await local.inspectFridayCardScope(options)).formal,true)
 assert.equal((await local.runFridayCardScope(options)).formal,true)
 assert.equal(calls.length,6,'idempotent current winner zero new calls')
 const accounting=JSON.parse(fs.readFileSync(path.join(f.root,owner,'latest.json')))
 assert.equal(accounting.model_usage_history.length,6,'root owner keeps complete old and new usage')
 const generation=await import(pathToFileURL(path.join(f.root,'tools/lib/friday-card-generation.mjs')).href)
 const selected=generation.resolveFridayCardGeneration(f.root,'ep60',role)
 assert.equal(selected.generation,2)
 const candidate=local.fridayCompanionCandidateSubject(f.root,'ep60',role)
 assert.ok(candidate.manifest_path.startsWith(selected.evidenceDirectory+'/'))
 const statePath=path.join(f.root,selected.evidenceDirectory,'latest.json'),stateRaw=fs.readFileSync(statePath)
 fs.unlinkSync(statePath)
 assert.equal((await local.runFridayCardScope(options)).formal,false,'activated generation without state is spent/unknown')
 assert.equal(calls.length,6)
 fs.writeFileSync(statePath,stateRaw)
 const currentPath=path.join(f.root,owner,'current-generation.json'),currentRaw=fs.readFileSync(currentPath)
 const bad=JSON.parse(currentRaw);bad.descriptor_ref.sha256='a'.repeat(64);fs.writeFileSync(currentPath,serializeJson(bad))
 assert.equal((await local.runFridayCardScope(options)).formal,false,'tampered pointer rejects without paid fallback')
 assert.equal(calls.length,6)
 fs.writeFileSync(currentPath,currentRaw)
 const output=path.join(f.root,'ep60',scope,'card-data.json'),outputRaw=fs.readFileSync(output)
 const changed=JSON.parse(outputRaw);changed.cover.question='SYNTHETIC wrong current';fs.writeFileSync(output,serializeJson(changed))
 assert.equal((await local.runFridayCardScope(options)).formal,false,'current output drift rejects')
 assert.equal(calls.length,6);fs.writeFileSync(output,outputRaw);fs.writeFileSync(statePath,stateRaw) // restore exact fixture state after the intentional blocked observation
 fs.unlinkSync(currentPath)
 assert.equal((await local.inspectFridayCardScope(options)).formal,false,'started protocol missing pointer cannot fallback')
 fs.writeFileSync(currentPath,currentRaw)
 const receipt=path.join(f.root,selected.evidenceDirectory,'card-process-receipt.json'),receiptRaw=fs.readFileSync(receipt)
 fs.appendFileSync(receipt,' ')
 assert.equal((await local.inspectFridayCardScope(options)).formal,false,'fast read pins new generation receipt bytes')
 assert.equal((await local.runFridayCardScope(options)).formal,false);assert.equal(calls.length,6)
 fs.writeFileSync(receipt,receiptRaw)
 const ordinary=await local.runCardJob({...options,check:true})
 assert.equal(ordinary.groups.find(g=>g.role===role).formal,true,'ordinary check selects current generation')
 assert.equal(ordinary.formal,false,'missing peer scopes remain actual debt')
 const nextDay=new Date('2026-10-24T10:00:00+08:00')
 const overdue=await local.runCardJob({...options,now:nextDay,clock:()=>nextDay,check:true})
 assert.equal(overdue.groups.find(g=>g.role===role).formal,true,'next-day read keeps exact repaired winner')
 const {readFridayCardsStatus}=await import(pathToFileURL(path.join(f.root,'tools/friday-cards-deadline.mjs')).href)
 const priorNodeOptions=process.env.NODE_OPTIONS
 process.env.NODE_OPTIONS=`--import=${pathToFileURL(path.join(f.root,'synthetic-clock.mjs')).href}`
 try{const deadline=await readFridayCardsStatus({podcastDir:f.root,episode:'ep60'});assert.equal(deadline.groups.find(g=>g.role===role).formal,true,'actual deadline subprocess selects same current')}
 finally{if(priorNodeOptions===undefined)delete process.env.NODE_OPTIONS;else process.env.NODE_OPTIONS=priorNodeOptions}
 const {inspectPriorCardDebts}=await import(pathToFileURL(path.join(f.root,'tools/run-podcast-production-tick.mjs')).href)
 const debtRoot=path.join(f.root,'synthetic-debt-registry');fs.mkdirSync(debtRoot)
 fs.writeFileSync(path.join(debtRoot,'episode-registry.json'),serializeJson({active_episode:'ep61',episodes:{ep60:{air_date:'2026-10-23',slot_type:'fri'}}}))
 const debt=await inspectPriorCardDebts({podcastDir:debtRoot,cards:async()=>overdue})
 assert.equal(debt.length,1,'unfinished peer roles cannot be erased')
 assert.equal(debt[0].groups.find(g=>g.role===role).formal,true,'debt consumer retains selected repaired scope')
 assert.equal(calls.length,6,'ordinary, deadline and debt consumers zero new calls')
 const research=path.join(f.root,'ep60/cowork/staged/research-pack.md'),researchRaw=fs.readFileSync(research);fs.appendFileSync(research,'SYNTHETIC drift')
 assert.equal((await local.runFridayCardScope(options)).formal,false);assert.equal(calls.length,6)
 fs.writeFileSync(research,researchRaw)
 assert.equal((await local.inspectFridayCardScope(options)).formal,true)
})


test('SYNTHETIC carousel original visible financial text REJECT repairs new capture and five gates',{timeout:600000},async t=>{
 const {prepareGenerationFridayCardFixture}=await import('./testlib/friday-generation-authority-fixture.mjs')
 const f=await prepareGenerationFridayCardFixture(t,{q1:'issued'})
 const local=await import(pathToFileURL(path.join(f.root,'tools/run-podcast-card-job.mjs')).href)
 const generation=await import(pathToFileURL(path.join(f.root,'tools/lib/friday-card-generation.mjs')).href)
 const directory='data/research-card-jobs/ep60',scope='下週族群風向',calls=[],correctSlot=f.input.card.score.items[0].slot
 const latest=()=>JSON.parse(fs.readFileSync(path.join(f.root,generation.resolveFridayCardGeneration(f.root,'ep60','friday_carousel').evidenceDirectory,'latest.json')))
 const usage=provider=>provider==='claude'?JSON.stringify({type:'result',usage:{input_tokens:11,output_tokens:7},total_cost_usd:0.02})+'\n':'tokens used\n123\n'
 const sealed=['ep60/market-pack.json','ep60/cowork/source-freeze.json','ep60/cowork/staged/research-pack.md','data/research-card-inputs/ep60/verified.json']
 const before=Object.fromEntries(sealed.map(p=>[p,hash(fs.readFileSync(path.join(f.root,p)))]))
 f.write('synthetic-clock.mjs',`const D=Date;globalThis.Date=class extends D{constructor(...a){super(...(a.length?a:['2026-10-23T10:31:00Z']))}static now(){return new D('2026-10-23T10:31:00Z').getTime()}}`)
 const runner=async(file,args,options)=>{
  const tool=path.basename(args[0]??''),prompt=tool.startsWith('launch-')?fs.readFileSync(args.at(-1),'utf8'):''
  if(tool.startsWith('launch-')){
   assert.ok(fs.existsSync(path.join(f.root,'data/card-jobs/ep60/.worker-lock/owner.json')),'actual writer lock remains held throughout asynchronous pair')
   if(prompt.includes('這次只有產製')){
    calls.push('production');f.input.card.score.items[0].slot=calls.length===1?'合成錯誤：雙買可以追價':correctSlot
    const priorLease=process.env.JCV_CARD_WRITER_LEASE;process.env.JCV_CARD_WRITER_LEASE=options.env.JCV_CARD_WRITER_LEASE
    try{await f.prepareDraft()}finally{if(priorLease===undefined)delete process.env.JCV_CARD_WRITER_LEASE;else process.env.JCV_CARD_WRITER_LEASE=priorLease}
    fs.appendFileSync(options.log,usage('claude'));return {code:0,group_gone:true}
   }
   const directory=path.relative(f.root,path.dirname(args.at(-1)))
   const provider=tool==='launch-claude.sh'?'claude':'codex';calls.push(provider)
   const state=latest(),payload=state.draft_archive.payload,nonce=/CARD_REVIEW_RUN_NONCE: ([a-f0-9]{32})/u.exec(prompt)?.[1];assert.ok(nonce)
   const briefRaw=fs.readFileSync(path.join(f.root,'ep60/audience-brief.json')),brief=JSON.parse(briefRaw),aud=carouselAudienceForScope(brief,scope)
   const audience={brief_sha256:hash(briefRaw),audience_version:brief.audience_version,primary_entry_state:brief.primary_entry_state,scope,audience_binding:aud.audience_binding,named_subject:aud.named_subject,current_conflict:aud.current_conflict,stock_or_financial_payoff:aud.stock_or_financial_payoff,next_public_checkpoint:aud.next_public_checkpoint,canonical_refs:brief.canonical_refs}
   const methods=JSON.parse(fs.readFileSync(path.join(f.root,'ep60/cowork/method-snapshots/manifest.json')))
   const items=Object.fromEntries(['CARD-COPY-04','CARD-COPY-05','CARD-ILLO-02','CARD-PROC-01','CARD-PROC-02','CARD-COVER-02','CARD-AUD-01'].map(key=>[key,{status:'pass',note:`SYNTHETIC ${provider} own ${key} finding; no real human review`}]))
   items['CARD-COVER-02']={status:'pass',note:'主標：合成消息之後\n具體錨點：本集研究原件\n觀眾問題：價格能否接上\n淘汰平淡候選：資料目錄；沒有衝突'}
   const findings={schema_version:'friday-human-findings/v1',provider,draft_evidence_sha256:state.draft_evidence_sha256,cards:payload.images.filter(row=>row.view===1080).map(row=>({path:row.path,content:`SYNTHETIC ${provider} content finding`,numbers:`SYNTHETIC ${provider} per-number finding`,view_1080:'SYNTHETIC image review fixture',view_240:'SYNTHETIC image review fixture'})),process:{reviewers:[provider],audited:[...methods.inputs.filter(row=>['audience_and_tone','voice_profile','card_format_system'].includes(row.role)).map(row=>row.snapshot_path),'ep60/audience-brief.json'],audience,items}}
   const verdict=provider==='claude'&&calls.length<=3?'REJECT':'ACCEPT'
   if(verdict==='REJECT'){
    const target=`${state.draft_archive.archive_root}/ep60/下週族群風向/card-data.json`,evidence=`${state.draft_archive.archive_root}/ep60/market-pack.json`
    const ref=p=>{const raw=fs.readFileSync(path.join(f.root,p));return {path:p,sha256:hash(raw),bytes:raw.length}}
    findings.defects=[{defect_id:'claude-slot-1',kind:'json_text_mismatch/v1',target:{ref:ref(target),pointer:'/score/items/0/slot',observed:JSON.parse(fs.readFileSync(path.join(f.root,target))).score.items[0].slot},evidence:{ref:ref(evidence),pointer:'/extensions/synthetic_score_slot',expected:correctSlot}}]
   }
   const raw=JSON.stringify(findings,null,2)+'\n'
   f.write(`${directory}/${provider}-findings-1.json`,raw)
   f.write(`${directory}/${provider}-review-1.md`,`SYNTHETIC wrapper fixture; no real model or human review.\nREVIEWER: ${provider==='claude'?'Claude':'Codex'}\nCARD_REVIEW_VERDICT: ${verdict}\nCARD_SUBJECT_SHA256: ${payload.subject}\nCARD_SOURCE_SHA256: ${payload.source_digest}\nCARD_DRAFT_PROJECTION_SHA256: ${payload.draft_projection_digest}\nCARD_DRAFT_EVIDENCE_SHA256: ${state.draft_evidence_sha256}\nCARD_HUMAN_FINDINGS_SHA256: ${hash(raw)}\nCARD_REVIEW_RUN_NONCE: ${nonce}\n`)
   fs.appendFileSync(options.log,usage(provider))

   return {code:0,group_gone:true}
  }
  const r=spawnSync(file,args,{cwd:options.cwd,env:{...options.env,NODE_OPTIONS:`--import=${pathToFileURL(path.join(f.root,'synthetic-clock.mjs')).href}`},encoding:'utf8',timeout:110000})
  fs.appendFileSync(options.log,(r.stdout??'')+(r.stderr??''));if(r.status!==0)t.diagnostic(tool+' exit='+r.status+' '+(r.stdout??'')+(r.stderr??''));return {code:r.status??1,group_gone:true}
 }
 const options={podcastDir:f.root,workspaceRoot:f.root,episodeArg:'ep60',role:'friday_carousel',now:f.now,clock:()=>f.now,runner,diskSpace:()=>({ok:true}),producerBusy:()=>false}
 const rejected=await local.runFridayCardScope(options)
 t.diagnostic('CAROUSEL_ORIGINAL '+JSON.stringify({status:rejected.status,reason:rejected.reason,errors:rejected.input_errors,calls}))
 assert.equal(rejected.reason,'friday_original_pair_rejected')
 const oldState=latest(),oldArchive=oldState.draft_archive.archive_root
 const oldPaths=[oldState.terminal_review_pair.path,...oldState.draft_review_paths,...Object.keys(oldState.draft_archive.payload.files).map(p=>`${oldArchive}/${p}`)]
 const old=Object.fromEntries(oldPaths.map(p=>[p,hash(fs.readFileSync(path.join(f.root,p)))]))
 const repaired=await local.runFridayCardScope(options)
 t.diagnostic('CAROUSEL_REPAIR '+JSON.stringify({status:repaired.status,reason:repaired.reason,errors:repaired.input_errors,steps:repaired.steps?.map(s=>({label:s.label,code:s.code,error:s.error})),sets:repaired.sets,calls}))
 assert.equal(repaired.formal,true,'new same-role carousel must pass original five gates')
 assert.deepEqual(calls,['production','claude','codex','production','claude','codex'])
 assert.notEqual(latest().draft_archive.archive_root,oldArchive)
 for(const [p,h]of Object.entries({...before,...old}))assert.equal(hash(fs.readFileSync(path.join(f.root,p))),h,p)
 assert.equal((await local.inspectFridayCardScope(options)).formal,true)
 const check=spawnSync(process.execPath,[path.join(f.root,'tools/lib/friday-mechanical-release.mjs'),'ep60','--root',f.root,'--check'],{cwd:f.root,encoding:'utf8'})
 t.diagnostic('CAROUSEL_FULL_CHECK '+check.status+' '+(check.stdout??'')+(check.stderr??''));assert.equal(check.status,0)
 assert.equal((await local.runFridayCardScope(options)).formal,true)
 assert.equal(calls.length,6,'new carousel current winner rerun zero paid calls')
 assert.equal(JSON.parse(fs.readFileSync(path.join(f.root,directory,'latest.json'))).model_usage_history.length,6)
})
