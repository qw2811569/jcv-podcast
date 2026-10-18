// Synthetic wrapper accounting; no real provider call or human acceptance.
const syntheticUsage=provider=>provider==='claude'?JSON.stringify({type:'result',usage:{input_tokens:11,output_tokens:7},total_cost_usd:0.02})+'\n':'tokens used\n123\n'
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
  for(const source of input.feed.sources){const raw=serializeJson({synthetic:true,source_id:source.source_id});source.raw_sha256=hash(raw);source.retrieval_status='fetched';source.retrieval_note=null;f.write(`${series}/raw/${source.raw_sha256}.json`,raw)}
  input.feedRaw=serializeJson(input.feed);input.calendar=generateWeeklyTaiwanWatchCalendar(input.feed,input.feedRaw);input.calendarRaw=serializeJson(input.calendar)
  input.editorial=JSON.parse(shift(JSON.stringify(input.editorial)));input.editorial.calendar_sha256=hash(input.calendarRaw);input.editorial.window={...input.calendar.window};input.editorial.review={status:'pending',reviewers:[],approved_at:null};input.editorialRaw=serializeJson(input.editorial)
  for(const [name,raw]of Object.entries({'calendar-feed.json':input.feedRaw,'calendar.json':input.calendarRaw,'editorial.json':input.editorialRaw,'card-data.json':serializeJson(buildWeeklyTaiwanWatch(input))}))f.write(`${series}/${name}`,raw)
  f.write(`${series}/source-map.json`,{schema_version:'synthetic-source-map/v1',sources:input.feed.sources,raw_input_refs:Object.fromEntries(['feed','calendar','editorial'].map((key,i)=>[key,{path:`${series}/${['calendar-feed.json','calendar.json','editorial.json'][i]}`,sha256:hash(input[`${key}Raw`]),bytes:Buffer.byteLength(input[`${key}Raw`])}]))})
  const profile=seriesProfile(role),data=buildWeeklyTaiwanWatch(input),roles=seriesRolesFromCards(data.cards)
  const manifest=JSON.parse(fs.readFileSync(path.join(f.root,'ep60/deliverables.json'))) // producer merges only its own descriptor
  manifest.artifacts[role]={feed:`${scope}/calendar-feed.json`,calendar:`${scope}/calendar.json`,editorial:`${scope}/editorial.json`,card_data:`${scope}/card-data.json`,html:`${scope}/${seriesHtmlFilename('EP60',profile)}`,cards:Object.fromEntries(roles.map((r,i)=>[r,`${scope}/${seriesCardFilename('EP60',i+1,r,profile)}`]))}
  f.write('ep60/deliverables.json',manifest)
 }
for(const when of (process.env.WHEN??'after-verified,busy-after-capture-peer,three-role').split(','))
test(`peer companion QA scope write vs carousel (${when})`,{timeout:600000},async t=>{
 const f=await prepareFutureFridayCardFixture(t,{q1:'issued',priorFriday:when==='three-role'})
 try {
 const local=await import(pathToFileURL(path.join(f.root,'tools/run-podcast-card-job.mjs')).href)
 const calls=[],roleCalls=[],scope='下週族群風向',directory=`data/research-card-jobs/${f.episode}`
 const latest=()=>JSON.parse(fs.readFileSync(path.join(f.root,directory,'latest.json')))
 f.write('synthetic-clock.mjs',`const D=Date;globalThis.Date=class extends D{constructor(...a){super(...(a.length?a:['2026-10-23T10:31:00Z']))}static now(){return new D('2026-10-23T10:31:00Z').getTime()}}`)
 const qaPath=path.join(f.root,'ep60/card-qa.config.json')
 const peerWrite=()=>{ // verbatim shape of sealCompanionCandidate's first QA write
  const qa=JSON.parse(fs.readFileSync(qaPath)); qa.scopes??={}
  qa.scopes.weekly_taiwan_watch={allowed_canvas:[[1080,1080]]}
  const tmp=`${qaPath}.${process.pid}.tmp`;fs.writeFileSync(tmp,`${JSON.stringify(qa,null,2)}\n`);fs.renameSync(tmp,qaPath)
 }
 let stopAfterClaude=false,activeRole='friday_carousel'


 const runner=async(file,args,options)=>{
  const tool=path.basename(args[0]??''),prompt=tool.startsWith('launch-')?fs.readFileSync(args.at(-1),'utf8'):''
  if(tool.startsWith('launch-')){
   roleCalls.push({role:activeRole,stage:prompt.includes('產製階段不作內容接受簽核')||prompt.includes('這次只有產製')?'production':tool==='launch-claude.sh'?'claude':'codex'})
   if(activeRole!=='friday_carousel'){
    const role=activeRole,scope=seriesProfile(role).seriesDirName
    if(prompt.includes('產製階段不作內容接受簽核')){calls.push('production');prepareCompanion(f,role);fs.appendFileSync(options.log,'SYNTHETIC production without acceptance\n'+syntheticUsage('claude'));return {code:0,group_gone:true}}
   const provider=tool==='launch-claude.sh'?'claude':'codex';calls.push(provider)
   const candidate=local.fridayCompanionCandidateSubject(f.root,'ep60',role),nonce=/CARD_REVIEW_RUN_NONCE: ([a-f0-9]{32})/u.exec(prompt)?.[1];assert.ok(nonce)
   const brief=JSON.parse(fs.readFileSync(path.join(f.root,'ep60/audience-brief.json'))),aud=carouselAudienceForScope(brief,scope)
   const audience={brief_sha256:hash(fs.readFileSync(path.join(f.root,'ep60/audience-brief.json'))),audience_version:brief.audience_version,primary_entry_state:brief.primary_entry_state,scope,audience_binding:aud.audience_binding,named_subject:aud.named_subject,current_conflict:aud.current_conflict,stock_or_financial_payoff:aud.stock_or_financial_payoff,next_public_checkpoint:aud.next_public_checkpoint,canonical_refs:brief.canonical_refs}
   const methods=JSON.parse(fs.readFileSync(path.join(f.root,'ep60/cowork/method-snapshots/manifest.json')))
   const items=Object.fromEntries(['CARD-COPY-04','CARD-COPY-05','CARD-ILLO-02','CARD-PROC-01','CARD-PROC-02','CARD-COVER-02','CARD-AUD-01'].map(key=>[key,{status:'pass',note:`SYNTHETIC ${provider} own ${key} finding, no human acceptance claimed`}]))
   items['CARD-COVER-02']=role==='weekly_taiwan_watch'?{status:'n_a',note:'固定系列 h1 依 CARD-WEEKLY-H1-01 驗；合成fixture，不冒內容審核。'}:{status:'pass',note:'主標：合成消息之後\n具體錨點：本集研究原件\n觀眾問題：價格能否接上\n淘汰平淡候選：資料目錄；沒有衝突'}
   const findings={schema_version:'friday-companion-human-findings/v1',provider,candidate_manifest_sha256:candidate.manifest_sha256,cards:Object.keys(candidate.outputs).filter(name=>name.endsWith('.png')&&!name.startsWith('240/')).map(name=>({path:name,content:'SYNTHETIC content finding',numbers:'SYNTHETIC per-number finding',view_1080:'SYNTHETIC image review fixture',view_240:'SYNTHETIC image review fixture'})),process:{reviewers:[provider],audited:[...methods.inputs.filter(x=>['audience_and_tone','voice_profile','card_format_system'].includes(x.role)).map(x=>x.snapshot_path),'ep60/audience-brief.json'],audience,items}}
   const dir=`data/friday-card-scopes/ep60/${role}`,raw=serializeJson(findings)
   f.write(`${dir}/${provider}-findings-1.json`,raw)
   f.write(`${dir}/${provider}-review-1.md`,`SYNTHETIC wrapper fixture; no real model or human review.\nREVIEWER: ${provider==='claude'?'Claude':'Codex'}\nCARD_REVIEW_VERDICT: ACCEPT\nCARD_SUBJECT_SHA256: ${candidate.manifest_sha256}\nCARD_SOURCE_SHA256: ${candidate.research_source_digest}\nCARD_CANDIDATE_SOURCE_SHA256: ${candidate.source_digest}\nCARD_RENDER_SCOPE_SHA256: ${hash(JSON.stringify(local.fridayCardOutputHashes(f.root,'ep60',role)))}\nCARD_REVIEW_RUN_NONCE: ${nonce}\nCARD_HUMAN_FINDINGS_SHA256: ${hash(raw)}\n`)
   fs.appendFileSync(options.log,`SYNTHETIC ${provider} launcher original bytes\n`+syntheticUsage(provider));return {code:0,group_gone:true}
   }

   if(prompt.includes('這次只有產製')){
    calls.push('production');await f.prepareDraft({env:options.env})
    assert.ok(fs.existsSync(path.join(f.root,'ep60/card-qa.config.json')),'renderer native policy')
    fs.appendFileSync(options.log,'SYNTHETIC production, no acceptance\n'+syntheticUsage('claude'));return {code:0,group_gone:true}
   }
   const provider=tool==='launch-claude.sh'?'claude':'codex';calls.push(provider)
   const state=latest(),payload=state.draft_archive.payload,nonce=/CARD_REVIEW_RUN_NONCE: ([a-f0-9]{32})/u.exec(prompt)?.[1];assert.ok(nonce)
   const briefRaw=fs.readFileSync(path.join(f.root,'ep60/audience-brief.json')),brief=JSON.parse(briefRaw),aud=carouselAudienceForScope(brief,scope)
   const audience={brief_sha256:hash(briefRaw),audience_version:brief.audience_version,primary_entry_state:brief.primary_entry_state,scope,audience_binding:aud.audience_binding,named_subject:aud.named_subject,current_conflict:aud.current_conflict,stock_or_financial_payoff:aud.stock_or_financial_payoff,next_public_checkpoint:aud.next_public_checkpoint,canonical_refs:brief.canonical_refs}
   const methods=JSON.parse(fs.readFileSync(path.join(f.root,'ep60/cowork/method-snapshots/manifest.json')))
   const items=Object.fromEntries(['CARD-COPY-04','CARD-COPY-05','CARD-ILLO-02','CARD-PROC-01','CARD-PROC-02','CARD-COVER-02','CARD-AUD-01'].map(key=>[key,{status:'pass',note:`SYNTHETIC ${provider} own ${key} finding; no real human review`}]))
   items['CARD-COVER-02']={status:'pass',note:'主標：合成消息之後\n具體錨點：本集研究原件\n觀眾問題：價格能否接上\n淘汰平淡候選：資料目錄；沒有衝突'}
   const findings={schema_version:'friday-human-findings/v1',provider,draft_evidence_sha256:state.draft_evidence_sha256,cards:payload.images.filter(row=>row.view===1080).map(row=>({path:row.path,content:`SYNTHETIC ${provider} content finding`,numbers:`SYNTHETIC ${provider} per-number finding`,view_1080:'SYNTHETIC image review fixture',view_240:'SYNTHETIC image review fixture'})),process:{reviewers:[provider],audited:[...methods.inputs.filter(row=>['audience_and_tone','voice_profile','card_format_system'].includes(row.role)).map(row=>row.snapshot_path),'ep60/audience-brief.json'],audience,items}}
   const raw=JSON.stringify(findings,null,2)+'\n'
   f.write(`${directory}/${provider}-findings-1.json`,raw)
   f.write(`${directory}/${provider}-review-1.md`,`SYNTHETIC wrapper fixture; no real model or human review.\nREVIEWER: ${provider==='claude'?'Claude':'Codex'}\nCARD_REVIEW_VERDICT: ACCEPT\nCARD_SUBJECT_SHA256: ${payload.subject}\nCARD_SOURCE_SHA256: ${payload.source_digest}\nCARD_DRAFT_PROJECTION_SHA256: ${payload.draft_projection_digest}\nCARD_DRAFT_EVIDENCE_SHA256: ${state.draft_evidence_sha256}\nCARD_HUMAN_FINDINGS_SHA256: ${hash(raw)}\nCARD_REVIEW_RUN_NONCE: ${nonce}\n`)
   fs.appendFileSync(options.log,`SYNTHETIC ${provider} launcher original bytes\n`+syntheticUsage(provider))
   // Mechanical interruption after the first settled review: the Codex launch
   // is never reached in this tick (L3-style coordinator stop).
   if(stopAfterClaude&&provider==='claude'){return {code:0,group_gone:true}}
   return {code:0,group_gone:true}
  }
  const r=spawnSync(file,args,{cwd:options.cwd,env:{...options.env,NODE_OPTIONS:`${options.env?.NODE_OPTIONS??''} --import=${pathToFileURL(path.join(f.root,'synthetic-clock.mjs')).href}`.trim()},encoding:'utf8',timeout:110000})
  fs.appendFileSync(options.log,(r.stdout??'')+(r.stderr??''));if(r.status!==0)t.diagnostic(tool+' exit='+r.status+' '+(r.stdout??'')+(r.stderr??''));return {code:r.status??1,group_gone:true}
 }
 const options={podcastDir:f.root,workspaceRoot:f.root,episodeArg:f.episode,role:'friday_carousel',now:f.now,clock:()=>f.now,runner,...(when==='three-role'?{}:{diskSpace:()=>({ok:true}),producerBusy:()=>false})}
 if(when==='three-role'){
  const {runFridayCardsJob}=await import(pathToFileURL(path.join(f.root,'tools/run-friday-cards-job.mjs')).href)
  const worker={inspect:o=>local.inspectFridayCardScope({...options,...o}),run:o=>{activeRole=o.role;return local.runFridayCardScope({...options,...o})}}
  const result=await runFridayCardsJob({...options,worker})
  t.diagnostic('THREE_ROLE '+JSON.stringify({status:result.status,formal:result.formal,groups:result.groups,calls,roleCalls}))
  assert.equal(result.formal,true,'same episode actual coordinator and all three scope APIs')
  for(const role of ['friday_carousel','weekly_taiwan_watch','weekly_event_review']){const checked=await local.inspectFridayCardScope({...options,role});t.diagnostic('FINAL_SCOPE '+JSON.stringify({role,status:checked.status,formal:checked.formal,reason:checked.reason,missing:checked.missing}));assert.equal(checked.formal,true,role)}
  assert.deepEqual(calls,['production','claude','codex','production','claude','codex','production','claude','codex'])
  const replay=await runFridayCardsJob({...options,worker});assert.equal(replay.formal,true)
  assert.equal(calls.length,9,'no provider rebuy on coordinator rerun')
  // Legacy shell/API callers must consume the same completed scopes. A live
  // author transaction cannot turn these already finished cards into debt.
  const originalStates=Object.fromEntries(['friday_carousel','weekly_taiwan_watch','weekly_event_review'].map(role=>{
   const directory=role==='friday_carousel'?'data/research-card-jobs/ep60':`data/friday-card-scopes/ep60/${role}`
   return [directory,fs.readFileSync(path.join(f.root,directory,'latest.json'))]
  }))
  const normalCheck=await local.runCardJob({...options,check:true})
  t.diagnostic('NORMAL_CONSUMER_CHECK '+JSON.stringify({status:normalCheck.status,formal:normalCheck.formal,calls:calls.length}))
  assert.equal(normalCheck.formal,true,'ordinary read-only API consumes all three existing formal scopes')
  const {classifyLaneResult}=await import(pathToFileURL(path.join(f.root,'tools/lib/production-notify.mjs')).href)
  const {inspectPriorCardDebts}=await import(pathToFileURL(path.join(f.root,'tools/run-podcast-production-tick.mjs')).href)
  const debtRoot=fs.mkdtempSync(path.join(path.dirname(f.root),'friday-ordinary-debt-'))
  t.after(()=>fs.rmSync(debtRoot,{recursive:true,force:true}))
  fs.writeFileSync(path.join(debtRoot,'episode-registry.json'),serializeJson({active_episode:'ep61',episodes:{ep60:{air_date:'2026-10-23',slot_type:'fri'},ep61:{air_date:'2026-10-28',slot_type:'wed'}}}))
  assert.equal(classifyLaneResult('cards',normalCheck)?.kind,'done','actual ordinary result must retain the notification contract')
  assert.equal((await inspectPriorCardDebts({podcastDir:debtRoot,cards:async()=>normalCheck})).length,0,'a completed Friday cannot become rollover debt')
  assert.equal((await local.runCardJob(options)).formal,true,'ordinary API cannot buy a full-episode review')
  const {productionTick}=await import(pathToFileURL(path.join(f.root,'tools/run-podcast-production-tick.mjs')).href)
  const ordinaryTick=await productionTick({cards:()=>local.runCardJob(options),delivery:async()=>({status:'NOT_DUE'})})
  assert.equal(ordinaryTick.cards.formal,true,'original production tick uses the same scope completion')
  const nextDay=new Date('2026-10-24T10:00:00+08:00')
  assert.equal((await local.runCardJob({...options,now:nextDay,clock:()=>nextDay,check:true})).formal,true,'next-day debt inspection consumes the original exact scope proofs')
  for(const [directory,raw]of Object.entries(originalStates))assert.deepEqual(fs.readFileSync(path.join(f.root,directory,'latest.json')),raw,'ordinary completed consumers preserve '+directory)
  assert.equal(calls.length,9,'ordinary API, tick and next-day checks cannot rebuy models')
  assert.deepEqual(roleCalls,['friday_carousel','weekly_taiwan_watch','weekly_event_review'].flatMap(role=>['production','claude','codex'].map(stage=>({role,stage}))))
  // Completed source/own policy drift must fail without another paid call.
  for(const role of ['friday_carousel','weekly_taiwan_watch','weekly_event_review']){
   const raw=fs.readFileSync(qaPath),qa=JSON.parse(raw);qa.scopes[role].allowed_canvas=[[720,720]]
   fs.writeFileSync(qaPath,serializeJson(qa))
   assert.equal((await local.inspectFridayCardScope({...options,role})).formal,false,`${role}: own QA drift`)
   assert.equal((await local.runFridayCardScope({...options,role})).formal,false,`${role}: no drift rebuy`)
   fs.writeFileSync(qaPath,raw)
   assert.equal((await local.inspectFridayCardScope({...options,role})).formal,true,`${role}: restore own QA`)
  }
  const source=path.join(f.root,'ep60/cowork/staged/research-pack.md'),sourceRaw=fs.readFileSync(source)
  fs.appendFileSync(source,'SYNTHETIC source drift')
  for(const role of ['friday_carousel','weekly_taiwan_watch','weekly_event_review'])assert.equal((await local.runFridayCardScope({...options,role})).formal,false,`${role}: source drift`)
  fs.writeFileSync(source,sourceRaw)
  assert.equal(calls.length,9,'own/source drift cannot buy new model calls')
  // Existing canonical release with a missing acceptance stays blocked. Keep
  // the original state bytes and restore them after this negative observation.
  const statePath=path.join(f.root,directory,'latest.json'),stateRaw=fs.readFileSync(statePath),state=JSON.parse(stateRaw)
  assert.ok(fs.existsSync(path.join(f.root,'ep60/frozen-calls.json')))
  assert.ok(state.draft_acceptance)
  state.status='REVIEW_REQUIRED' // interrupted release, not a verified fast-path claim
  delete state.draft_acceptance;fs.writeFileSync(statePath,serializeJson(state))
  const callsBeforeMissing=calls.length
  const missing=await local.runFridayCardScope(options)
  t.diagnostic('MISSING_ACCEPTANCE '+JSON.stringify({status:missing.status,new_calls:calls.length-callsBeforeMissing,total_calls:roleCalls.length}))
  assert.equal(missing.status,'RELEASE_BLOCKED');assert.equal(calls.length,9,'missing acceptance zero new calls')
  const overdue=await local.runCardJob({...options,now:nextDay,clock:()=>nextDay,check:true})
  assert.equal(overdue.friday_cards_status,'DEADLINE_MISSED')
  assert.equal(classifyLaneResult('cards',overdue)?.kind,'blocked','overdue invalid original proof cannot be silently ignored')
  assert.equal((await inspectPriorCardDebts({podcastDir:debtRoot,cards:async()=>overdue})).length,1,'invalid original proof remains reported debt')
  fs.writeFileSync(statePath,stateRaw)
  for(const role of ['friday_carousel','weekly_taiwan_watch','weekly_event_review'])assert.equal((await local.inspectFridayCardScope({...options,role})).formal,true,`${role}: final exact inspection`)
  t.diagnostic('THREE_ROLE_REPLAY '+JSON.stringify({status:replay.status,formal:replay.formal,calls:roleCalls}))
 } else if(when==='after-verified'){
  const result=await local.runFridayCardScope(options)
  assert.equal(result.status,'CARDS_VERIFIED',JSON.stringify({reason:result.reason,errors:result.input_errors}))
  assert.equal((await local.inspectFridayCardScope(options)).formal,true)
  const before=fs.readFileSync(qaPath)
  peerWrite()
  const scoped=JSON.parse(fs.readFileSync(qaPath));assert.deepEqual(scoped.scopes.friday_carousel,JSON.parse(before).scopes.friday_carousel)
  const after=await local.inspectFridayCardScope(options)
  t.diagnostic('AFTER_PEER_QA '+JSON.stringify({status:after.status,formal:after.formal,reason:after.reason,missing:after.missing}))
  const cli=spawnSync(process.execPath,[path.join(f.root,'tools/lib/friday-mechanical-release.mjs'),f.episode,'--root',f.root,'--check'],{cwd:f.root,encoding:'utf8'})
  t.diagnostic('MECHANICAL_CHECK exit='+cli.status+' '+(cli.stderr||'').trim().slice(0,300))
  const rerun=await local.runFridayCardScope(options)
  t.diagnostic('RERUN '+JSON.stringify({status:rerun.status,formal:rerun.formal,reason:rerun.reason,calls}))
  fs.writeFileSync(qaPath,before)
  t.diagnostic('RESTORED formal='+(await local.inspectFridayCardScope(options)).formal)
  assert.equal(after.formal,true,'peer-only QA scope addition must not revoke verified carousel')
  assert.equal(cli.status,0,'full mechanical check after peer write')
  const peerRaw=(()=>{peerWrite();return fs.readFileSync(qaPath)})()
  const archived=latest().draft_archive.payload
  const rawRef=archived.files['ep60/card-qa.config.json']
  const archiveRaw=fs.readFileSync(path.join(f.root,latest().draft_archive.archive_root,rawRef.path))
  assert.equal(hash(archiveRaw),rawRef.sha256);assert.equal(archiveRaw.length,rawRef.bytes)
  assert.notEqual(rawRef.sha256,archived.output_sha256['card-qa.config.json'],'raw ref is never logical output identity')
  for(const mutation of [
   q=>{q.scopes.friday_carousel.allowed_canvas=[[720,720]]},
   q=>{q.common={allowed_canvas:[[720,720]]}},
   q=>{q.scopes.friday_carousel.font_integrity.renderer='SYNTHETIC drift'},
   q=>{delete q.scopes.friday_carousel},
   q=>{q.minimum_font_px=999},
  ]){
   const q=JSON.parse(peerRaw);mutation(q);fs.writeFileSync(qaPath,JSON.stringify(q,null,2)+'\n')
   assert.equal((await local.inspectFridayCardScope(options)).formal,false,'own/global policy drift must block')
   fs.writeFileSync(qaPath,peerRaw);assert.equal((await local.inspectFridayCardScope(options)).formal,true)
  }
  for(const rel of [
   `${latest().draft_archive.archive_root}/${rawRef.path}`,
   latest().draft_review_paths[0],
   latest().draft_review_provenance[latest().draft_review_paths[0]].findings_path,
   archived.images.find(row=>row.view===1080).path,
   'vendor/fonts/NotoSansTC-VariableFont_wght.ttf',
   'ep60/market-pack.json',
  ]){
   const target=path.join(f.root,rel),raw=fs.readFileSync(target)
   try{fs.appendFileSync(target,'SYNTHETIC numeric/original drift 720');assert.equal((await local.inspectFridayCardScope(options)).formal,false,rel)}
   finally{fs.writeFileSync(target,raw)}
   assert.equal((await local.inspectFridayCardScope(options)).formal,true,'restored '+rel)
  }
  assert.deepEqual(calls,['production','claude','codex'])
 } else if(when==='history') {
  const result=await local.runFridayCardScope(options)
  assert.equal(result.status,'CARDS_VERIFIED',JSON.stringify({reason:result.reason,errors:result.input_errors}))
  const hist=path.join(f.root,'tools/biaotai-history.json'),orig=fs.readFileSync(hist),h=JSON.parse(orig)
  h.weeks=[...(h.weeks??[]),{episode:60,week_start:'2026-10-19',week_end:'2026-10-23',generated_at_asia_taipei:'2026-10-23T20:05:00+08:00',signals:[]}]
  fs.writeFileSync(hist,JSON.stringify(h,null,2)+'\n')
  const after=await local.inspectFridayCardScope(options)
  const cli=spawnSync(process.execPath,[path.join(f.root,'tools/lib/friday-mechanical-release.mjs'),f.episode,'--root',f.root,'--check'],{cwd:f.root,encoding:'utf8'})
  t.diagnostic('HISTORY_UPSERT '+JSON.stringify({formal:after.formal,status:after.status,cli:cli.status}))
  assert.equal(after.formal,true);assert.equal(cli.status,0)
  for(const rel of ['ep60/cowork/staged/research-pack.md','tools/lib/friday-runtime-resources.mjs','tools/lib/friday-prereview-qa.mjs','vendor/fonts/NotoSansTC-VariableFont_wght.ttf']){
   const file=path.join(f.root,rel),raw=fs.readFileSync(file);fs.appendFileSync(file,' ')
   const d=await local.inspectFridayCardScope(options);t.diagnostic('DRIFT '+rel+' formal='+d.formal)
   assert.equal(d.formal,false,rel);fs.writeFileSync(file,raw)
   assert.equal((await local.inspectFridayCardScope(options)).formal,true,'restored '+rel)
  }
  assert.deepEqual(calls,['production','claude','codex'])
 } else if(when.startsWith('busy-after-capture')) {
  // Producer lock is legitimately busy right after capture (postclose holds it
  // every 10 min). First tick: archive captured, no review bought. Then a peer
  // companion seals its own QA scope. Second tick: producer free.
  let tick=1
  const busy=()=>tick===1&&Boolean(fs.existsSync(path.join(f.root,directory,'latest.json'))&&latest().draft_archive)
  const first=await local.runFridayCardScope({...options,producerBusy:busy})
  t.diagnostic('FIRST '+JSON.stringify({status:first.status,reason:first.reason,errors:first.input_errors,calls}))
  assert.deepEqual(calls,['production'])
  if(when==='busy-after-capture-peer')peerWrite()
  tick=2
  const second=await local.runFridayCardScope(options)
  t.diagnostic('SECOND '+JSON.stringify({status:second.status,reason:second.reason,formal:second.formal,calls}))
  const third=await local.runFridayCardScope(options)
  t.diagnostic('THIRD '+JSON.stringify({status:third.status,reason:third.reason,formal:third.formal,calls}))
  assert.equal(second.status,'CARDS_VERIFIED','resume after deterministic busy interruption')
 } else {
  // Interrupt: run once with a runner that makes the Codex launcher unknown.
  const unknown=async(file,args,o)=>{if(path.basename(args[0]??'')==='launch-codex.sh'){calls.push('codex-unknown');fs.appendFileSync(o.log,'SYNTHETIC launcher unknown\n');return {code:null,group_gone:true}}return runner(file,args,o)}
  const first=await local.runFridayCardScope({...options,runner:unknown})
  t.diagnostic('FIRST '+JSON.stringify({status:first.status,reason:first.reason,calls}))
  peerWrite()
  const st=latest();t.diagnostic('STATE '+JSON.stringify({captured:Boolean(st.draft_archive),qaInArchive:Object.keys(st.draft_archive?.payload?.files??{}).includes('ep60/card-qa.config.json')}))
 }
 } finally {
  if(when==='three-role'&&process.env.FRIDAY_EVIDENCE_DIR){
   // Preserve the actual FS/model-transport logs and gate receipts before the
   // disposable fixture's registered cleanup runs, including on assertion fail.
   const target=path.resolve(process.env.FRIDAY_EVIDENCE_DIR)
   assert.equal(fs.existsSync(target),false,'evidence must never overwrite an earlier run')
   fs.cpSync(f.root,target,{recursive:true})
   t.diagnostic('SYNTHETIC_EVIDENCE '+target)
  }
 }
})

// Pure fixed-adapter boundaries complement the real Chrome/release repros.
test('three fixed QA roles ignore only peer semantics; own/global/path/schema failures remain bound',async()=>{
 const {fridayRoleQaBindingSha}=await import('./lib/friday-source-bindings.mjs')
 const dirs={friday_carousel:'下週族群風向',weekly_taiwan_watch:'每週台股大小事',weekly_event_review:'上週大小事開獎'}
 for(const role of Object.keys(dirs)){
  const digest=q=>fridayRoleQaBindingSha({episode:'ep60',name:'ep60/card-qa.config.json',role,bytes:Buffer.from(JSON.stringify(q))})
  const q={common:{minimum_font_px:20},scopes:{[role]:{allowed_canvas:[[1080,1080]],font_integrity:{renderer:'original'}}}},before=digest(q)
  for(const peer of Object.keys(dirs).filter(p=>p!==role)){
   q.scopes[peer]={allowed_canvas:[[720,720]],font_integrity:{renderer:'peer'}}
   q.rhythm_groups=[{id:`${peer}-rhythm`,htmls:[`${dirs[peer]}/a.html`,`${dirs[peer]}/b.html`]}]
   q.standalone_html=[`${dirs[peer]}/c.html`]
   assert.equal(digest(q),before,`${role}: peer-only settings`)
  }
  for(const change of [x=>{x.scopes[role].allowed_canvas=[[720,720]]},x=>{x.scopes[role].font_integrity.renderer='changed'},x=>{x.common.minimum_font_px=99},x=>{x.policy_value=1},x=>{x.scopes.unknown_role={policy:3}},x=>{x.standalone_html.push(`${dirs[role]}/own.html`)},x=>{x.rhythm_groups.push({id:'cross',htmls:[`${dirs[role]}/own.html`,`${dirs.weekly_taiwan_watch}/peer.html`]})},x=>{x.standalone_html.push(`${dirs.weekly_taiwan_watch}/../${dirs[role]}/own.html`)}]){
   const changed=structuredClone(q);change(changed);assert.notEqual(digest(changed),before,`${role}: own/global drift`)
  }
  const deleted=structuredClone(q);delete deleted.scopes[role];assert.throws(()=>digest(deleted),/QA_SCOPE/)
  assert.throws(()=>fridayRoleQaBindingSha({episode:'ep60',name:'ep60/else.json',role,bytes:Buffer.from(JSON.stringify(q))}),/QA_IDENTITY/)
  assert.throws(()=>fridayRoleQaBindingSha({episode:'ep60',name:'ep60/card-qa.config.json',role:'arbitrary',bytes:Buffer.from(JSON.stringify(q))}),/QA_IDENTITY/)
 }
})
