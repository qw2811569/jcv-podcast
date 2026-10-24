// Synthetic wrapper accounting; no real provider call or human acceptance.
const syntheticUsage=provider=>provider==='claude'?JSON.stringify({type:'result',usage:{input_tokens:11,output_tokens:7},total_cost_usd:0.02})+'\n':'tokens used\n123\n'
const TOOLS=import.meta.dirname
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import * as core from './run-podcast-card-job.mjs'
import crypto from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { researchFridayFixture } from './testlib/research-card-integration-fixture.mjs'
import { prepareSyntheticCardSources } from './testlib/research-card-model-fixture.mjs'
import { writeSelectionValidationReport } from './selection-validation.mjs'
import { buildCoworkBrief, writeCoworkBrief } from './build-cowork-brief.mjs'
import { freezeBoundMethods } from './lib/bound-method-snapshots.mjs'
import { acquireGuard, releaseGuard } from './cowork-session-guard.mjs'
import { audienceBriefFromValues, CANONICAL_METHOD_DOCS } from './testlib/audience-brief-fixture.mjs'
import { currentCanonicalRefs, readCanonicalAudienceVersion } from './lib/audience-tone-contract.mjs'
import { promoteAudienceBrief } from './promote-audience-brief.mjs'
import { checkCoworkBrief } from './check-cowork-brief.mjs'
import { checkCoworkStaged } from './check-cowork-staged.mjs'
import { sealResearchCardCompletion } from './lib/research-card-completion.mjs'
const hash=raw=>crypto.createHash('sha256').update(raw).digest('hex')
async function sealedFutureResearch(t,{withPriorFriday=false}={}) {
 t.mock.timers.enable({apis:['Date'],now:new Date('2026-10-23T18:31:00+08:00').getTime()})
 const f=researchFridayFixture(t),root=f.root
 const write=(rel,value)=>{fs.mkdirSync(path.dirname(path.join(root,rel)),{recursive:true});fs.writeFileSync(path.join(root,rel),typeof value==='string'?value:JSON.stringify(value,null,2)+'\n')}
 for(const [rel,v]of Object.entries(CANONICAL_METHOD_DOCS))write(rel,v)
 prepareSyntheticCardSources(root)
 const registry=JSON.parse(fs.readFileSync(path.join(root,'episode-registry.json')))
 registry.episodes.ep60.air_date='2026-10-23'
 if(withPriorFriday){registry.episodes.ep58={episode:58,air_date:'2026-10-16',weekday:'fri',slot_type:'fri',status:'published',previous_published_episode:'ep57',exception:null};write('ep58/每週台股大小事/editorial.json',{slots:eventReviewFixture('EP60').editorial.slots.map(row=>({event_id:row.event_id}))});write('ep58/上週大小事開獎/editorial.json',{window:{end:'2026-10-18'},slots:[]})}
 write('episode-registry.json',registry)
 write('.tmp/post-close/latest.json',fs.readFileSync(path.join(root,'.tmp/post-close/latest.json'),'utf8').replaceAll('2026-10-02','2026-10-23'))
 const walk=dir=>fs.readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(path.join(dir,e.name)):[path.join(dir,e.name)])
 for(const file of walk(path.join(root,'ep60')).filter(file=>file.includes('editorial-intake')||file.endsWith('/market-pack.json')||file.endsWith('/recording-market-pack.json')))fs.writeFileSync(file,fs.readFileSync(file,'utf8').replaceAll('2026-10-02','2026-10-23'))
 // Rebuild the confirmed 10/23 closure shape; a date substitution would retain
 // impossible same-day market rows from the ordinary 10/02 fixture.
 const preclose=JSON.parse(fs.readFileSync(path.join(root,'ep60/editorial-intake.preclose.json')))
 preclose.data_cutoff.market_as_of='2026-10-22(Thu)'
 preclose.data_cutoff.completed_sessions=['2026-10-19(Mon)','2026-10-20(Tue)','2026-10-21(Wed)','2026-10-22(Thu)']
 write('ep60/editorial-intake.preclose.json',preclose)
 const postclose=JSON.parse(fs.readFileSync(path.join(root,'ep60/editorial-intake.postclose-delta.json')))
 const marketReceipt=postclose.current_source_receipts.find(receipt=>receipt.role==='closing_market_delta')
 const currentPack=JSON.parse(fs.readFileSync(path.join(root,marketReceipt.path)))
 const retainedMarketRows=['twse','tpex'].map(market=>({date:'2026-10-22',market,breadth:{scope:'ordinary_share',advancing:400,universe_count:800}}))
 currentPack.as_of='2026-10-22';currentPack.session_dates=preclose.data_cutoff.completed_sessions.map(day=>day.slice(0,10));currentPack.rows=retainedMarketRows;currentPack.synthetic=true
 write(marketReceipt.path,currentPack)
 postclose.market_delta={before_as_of:'2026-10-22(Thu)',after_as_of:'2026-10-22(Thu)',new_sessions:[],rows:[]}
 const {requiredClosureRecheck}=await import('./lib/market-closure.mjs')
 postclose.required_rechecks=[requiredClosureRecheck('2026-10-23'),...postclose.required_rechecks.filter(item=>!item.includes('2026-10-23')&&!item.includes('上市與上櫃'))]
 write('ep60/editorial-intake.postclose-delta.json',postclose)
 for(const rel of ['ep60/market-pack.json','ep60/recording-market-pack.json']){const file=path.join(root,rel);if(!fs.existsSync(file))continue;const pack=JSON.parse(fs.readFileSync(file));pack.as_of='2026-10-22';if(Array.isArray(pack.session_dates))pack.session_dates=pack.session_dates.filter(day=>day<='2026-10-22');if(Array.isArray(pack.rows))pack.rows=retainedMarketRows;pack.synthetic=true;write(rel,pack)}
 const rebind=value=>{if(Array.isArray(value)){value.forEach(rebind);return}if(!value||typeof value!=='object')return;Object.values(value).forEach(rebind);if(typeof value.path==='string'&&typeof value.sha256==='string'){const file=path.join(root,value.path);if(fs.existsSync(file)&&fs.statSync(file).isFile()){const raw=fs.readFileSync(file);value.sha256=hash(raw);if('bytes'in value)value.bytes=raw.length}}}
 for(let pass=0;pass<3;pass++)for(const file of walk(path.join(root,'ep60')).filter(p=>p.includes('editorial-intake')&&p.endsWith('.json'))){let value;try{value=JSON.parse(fs.readFileSync(file))}catch{continue}rebind(value);fs.writeFileSync(file,JSON.stringify(value,null,2)+'\n')}

 fs.copyFileSync(path.join(root,'ep60/research-mainline-trading-calendar-2026-10-02.json'),path.join(root,'ep60/research-mainline-trading-calendar-2026-10-23.json'))
 const now=new Date('2026-10-23T18:31:00+08:00')
 writeSelectionValidationReport({podcastDir:root,episodeArg:'ep60',now})
 const daily=f.daily.replace('2026-10-02','2026-10-23')
 write(daily,fs.readFileSync(path.join(root,f.daily),'utf8').replaceAll('2026-10-02','2026-10-23'))
 const brief=buildCoworkBrief({podcastDir:root,episodeArg:'ep60',phase:'research',dailyAnalysis:daily})
 writeCoworkBrief({podcastDir:root,episodeArg:'ep60',phase:'research',brief})
 const bound=hash(fs.readFileSync(path.join(root,'ep60/cowork/brief.research.json')))
 freezeBoundMethods({podcastDir:root,episode:'ep60',briefSha256:bound})
 write('ep60/cowork/source-freeze.json',{schema_version:'podcast-source-freeze/v1',episode:'ep60',brief_research_sha256:bound})
 write('ep60/cowork/staged/research-pack.md',brief.output_contract.required_sections.map(h=>`## ${h}\n\n合成離線研究；證據、反證、驗證點。`).join('\n\n'))
 for(const name of ['event-review-verdicts.json','event-forward-register.json'])write(`ep60/cowork/staged/${name}`,fs.readFileSync(path.join(root,'ep60',name),'utf8'))
 write('ep60/cowork/author-transaction.json',{schema_version:'podcast-author/v1',episode:'ep60',window:'16:30',attempt:1})
 const guard=acquireGuard({podcastDirArg:root,episodeArg:'ep60',actor:'claude-code'})
 t.after(()=>{try{releaseGuard({podcastDirArg:root,episodeArg:'ep60',token:guard.token})}catch{}})
 const audience=audienceBriefFromValues({episode_label:'EP60',audience_version:readCanonicalAudienceVersion(root,60),canonical_refs:currentCanonicalRefs(root,60),carousel_scopes:['下週族群風向','每週台股大小事','上週大小事開獎']},{episode:'ep60',checkpoint:'2026-10-29(Thu) 台股收盤驗證點'})
 audience.carousel_scopes=audience.carousel_scopes.map(scope=>scope.scope==='下週族群風向'?scope:{...scope,audience_binding:'override',named_subject:'已發生事件與個股結果',current_conflict:'新聞已發生，股價與獲利未同步',stock_or_financial_payoff:'連回營收與獲利',next_public_checkpoint:'2026-10-29(Thu) 台股收盤對帳'})
 write('ep60/cowork/staged/audience-brief.json',audience)
 assert.equal(promoteAudienceBrief({podcastDir:root,episodeArg:'ep60',guardToken:guard.token,producers:[{phase:'research',attempt:1,sha256:hash(fs.readFileSync(path.join(root,'ep60/cowork/staged/audience-brief.json')))}],trigger:'fixture-research-complete',now:()=>now}).status,'PROMOTED')
 write('data/author-jobs/ep60/research.log','offline synthetic research child completed\n')
 write('data/author-jobs/ep60/latest.json',{schema_version:'podcast-author/v1',episode:'ep60',phase:'research',window:'16:30',status:'AUTHORING',child:{phase:'research',group_gone:true,finished_at:now.toISOString(),code:0},steps:[{label:'author-research',code:0,group_gone:true,log:'data/author-jobs/ep60/research.log'}]})
 await sealResearchCardCompletion({podcastDir:root,episode:'ep60',guardToken:guard.token})
 write('data/author-jobs/ep60/latest.json',{schema_version:'podcast-author/v1',episode:'ep60',phase:'writing',window:'16:30',status:'AUTHORING',active_child:{phase:'writing',pgid:process.pid},steps:[]})
 fs.cpSync(TOOLS,path.join(root,'tools'),{recursive:true})
 fs.symlinkSync(path.resolve(TOOLS,'../../node_modules'),path.join(root,'node_modules'),'dir')
 return {root,guard,now,write}
}
import { fixtureForEpisode, eventReviewFixture } from './lib/weekly-taiwan-watch.fixture.mjs'
import { buildWeeklyTaiwanWatch, serializeJson, generateWeeklyTaiwanWatchCalendar, seriesRolesFromCards, seriesProfile, seriesCardFilename, seriesHtmlFilename } from './lib/weekly-taiwan-watch.mjs'
import { buildManifest, loadEpisodeContract } from './lib/episode-contract.mjs'
import { carouselAudienceForScope } from './lib/audience-tone-contract.mjs'
for(const role of ['weekly_taiwan_watch'])test(`REPRO producer busy at promotion: sealed research -> private final candidate -> exactly one review per provider -> ${role} controlled promotion and real gates`, {timeout:180000},async t=>{
 const f=await sealedFutureResearch(t,{withPriorFriday:role==='weekly_event_review'}),scope=seriesProfile(role).seriesDirName,calls=[]
 f.write('synthetic-clock.mjs',`const OriginalDate=globalThis.Date;const iso='2026-10-23T10:31:00Z';globalThis.Date=class extends OriginalDate{constructor(...args){super(...(args.length?args:[iso]))}static now(){return new OriginalDate(iso).getTime()}};`)
 const localCore=await import((await import('node:url')).pathToFileURL(path.join(f.root,'tools/run-podcast-card-job.mjs')).href)
 const originalTransaction=fs.readFileSync(path.join(f.root,'ep60/cowork/author-transaction.json'))
 fs.mkdirSync(path.join(f.root,'vendor'),{recursive:true});fs.cpSync(path.resolve(TOOLS,'../vendor/fonts'),path.join(f.root,'vendor/fonts'),{recursive:true})
 fs.copyFileSync(path.resolve(TOOLS,'../data/weekly-taiwan-watch-authorities.json'),path.join(f.root,'data/weekly-taiwan-watch-authorities.json'))
 const prepare=()=>{
  const input=role==='weekly_event_review'?eventReviewFixture('EP60'):fixtureForEpisode('EP60'),series=`ep60/${scope}`,shift=raw=>raw.replace(/2026-08-\d{2}/gu,day=>{const d=new Date(`${day}T00:00:00Z`);d.setUTCDate(d.getUTCDate()+(role==='weekly_event_review'?63:70));return d.toISOString().slice(0,10)})
  input.feed=JSON.parse(shift(JSON.stringify(input.feed)))
  for(const source of input.feed.sources){const raw=serializeJson({synthetic:true,source_id:source.source_id});source.raw_sha256=hash(raw);source.retrieval_status='fetched';source.retrieval_note=null;f.write(`${series}/raw/${source.raw_sha256}.json`,raw)}
  input.feedRaw=serializeJson(input.feed);input.calendar=generateWeeklyTaiwanWatchCalendar(input.feed,input.feedRaw);input.calendarRaw=serializeJson(input.calendar)
  input.editorial=JSON.parse(shift(JSON.stringify(input.editorial)));input.editorial.calendar_sha256=hash(input.calendarRaw);input.editorial.window={...input.calendar.window};input.editorial.review={status:'pending',reviewers:[],approved_at:null};input.editorialRaw=serializeJson(input.editorial)
  for(const [name,raw]of Object.entries({'calendar-feed.json':input.feedRaw,'calendar.json':input.calendarRaw,'editorial.json':input.editorialRaw,'card-data.json':serializeJson(buildWeeklyTaiwanWatch(input))}))f.write(`${series}/${name}`,raw)
  f.write(`${series}/source-map.json`,{schema_version:'synthetic-source-map/v1',sources:input.feed.sources,raw_input_refs:Object.fromEntries(['feed','calendar','editorial'].map((key,i)=>[key,{path:`${series}/${['calendar-feed.json','calendar.json','editorial.json'][i]}`,sha256:hash(input[`${key}Raw`]),bytes:Buffer.byteLength(input[`${key}Raw`])}]))})
  const profile=seriesProfile(role),data=buildWeeklyTaiwanWatch(input),roles=seriesRolesFromCards(data.cards)
  const manifest=buildManifest(loadEpisodeContract({podcastDir:f.root,episodeArg:'ep60'}))
  manifest.artifacts[role]={feed:`${scope}/calendar-feed.json`,calendar:`${scope}/calendar.json`,editorial:`${scope}/editorial.json`,card_data:`${scope}/card-data.json`,html:`${scope}/${seriesHtmlFilename('EP60',profile)}`,cards:Object.fromEntries(roles.map((r,i)=>[r,`${scope}/${seriesCardFilename('EP60',i+1,r,profile)}`]))}
  f.write('ep60/deliverables.json',manifest)
 }
 const runner=async(file,args,options)=>{
  const tool=path.basename(args[0]??''),prompt=tool.startsWith('launch-')?fs.readFileSync(args.at(-1),'utf8'):''
  if(tool.startsWith('launch-')){
   if(prompt.includes('產製階段不作內容接受簽核')){calls.push('production');prepare();fs.appendFileSync(options.log,'SYNTHETIC production without acceptance\n'+syntheticUsage('claude'));return {code:0,group_gone:true}}
   const provider=tool==='launch-claude.sh'?'claude':'codex';calls.push(provider)
   const candidate=localCore.fridayCompanionCandidateSubject(f.root,'ep60',role),nonce=/CARD_REVIEW_RUN_NONCE: ([a-f0-9]{32})/u.exec(prompt)?.[1];assert.ok(nonce)
   const brief=JSON.parse(fs.readFileSync(path.join(f.root,'ep60/audience-brief.json'))),aud=carouselAudienceForScope(brief,scope)
   const audience={brief_sha256:hash(fs.readFileSync(path.join(f.root,'ep60/audience-brief.json'))),audience_version:brief.audience_version,primary_entry_state:brief.primary_entry_state,scope,audience_binding:aud.audience_binding,named_subject:aud.named_subject,current_conflict:aud.current_conflict,stock_or_financial_payoff:aud.stock_or_financial_payoff,next_public_checkpoint:aud.next_public_checkpoint,canonical_refs:brief.canonical_refs}
   const methods=JSON.parse(fs.readFileSync(path.join(f.root,'ep60/cowork/method-snapshots/manifest.json')))
   const items=Object.fromEntries(['CARD-COPY-04','CARD-COPY-05','CARD-ILLO-02','CARD-PROC-01','CARD-PROC-02','CARD-COVER-02','CARD-AUD-01'].map(key=>[key,{status:'pass',note:`SYNTHETIC ${provider} own ${key} finding, no human acceptance claimed`}]))
   items['CARD-COVER-02']=role==='weekly_taiwan_watch'?{status:'n_a',note:'固定系列 h1 依 CARD-WEEKLY-H1-01 驗；合成fixture，不冒內容審核。'}:{status:'pass',note:'主標：合成消息之後\n具體錨點：本集研究原件\n觀眾問題：價格能否接上\n淘汰平淡候選：資料目錄；沒有衝突'}
   const findings={schema_version:'friday-companion-human-findings/v1',provider,candidate_manifest_sha256:candidate.manifest_sha256,cards:Object.keys(candidate.outputs).filter(name=>name.endsWith('.png')&&!name.startsWith('240/')).map(name=>({path:name,content:'SYNTHETIC content finding',numbers:'SYNTHETIC per-number finding',view_1080:'SYNTHETIC image review fixture',view_240:'SYNTHETIC image review fixture'})),process:{reviewers:[provider],audited:[...methods.inputs.filter(x=>['audience_and_tone','voice_profile','card_format_system'].includes(x.role)).map(x=>x.snapshot_path),'ep60/audience-brief.json'],audience,items}}
   const dir=`data/friday-card-scopes/ep60/${role}`,raw=serializeJson(findings)
   f.write(`${dir}/${provider}-findings-1.json`,raw)
   f.write(`${dir}/${provider}-review-1.md`,`SYNTHETIC wrapper fixture; no real model or human review.\nREVIEWER: ${provider==='claude'?'Claude':'Codex'}\nCARD_REVIEW_VERDICT: ACCEPT\nCARD_SUBJECT_SHA256: ${candidate.manifest_sha256}\nCARD_SOURCE_SHA256: ${candidate.research_source_digest}\nCARD_CANDIDATE_SOURCE_SHA256: ${candidate.source_digest}\nCARD_RENDER_SCOPE_SHA256: ${hash(JSON.stringify(localCore.fridayCardOutputHashes(f.root,'ep60',role)))}\nCARD_REVIEW_RUN_NONCE: ${nonce}\nCARD_HUMAN_FINDINGS_SHA256: ${hash(raw)}\n`)
   fs.appendFileSync(options.log,`SYNTHETIC ${provider} launcher original bytes\n`+syntheticUsage(provider));return {code:0,group_gone:true}
  }
  if(['check-cowork-brief.mjs','check-cowork-staged.mjs'].includes(tool)){
   const checked=(tool==='check-cowork-brief.mjs'?checkCoworkBrief:checkCoworkStaged)({podcastDir:f.root,episodeArg:'ep60',phase:'research'})
   fs.appendFileSync(options.log,JSON.stringify(checked)+'\n');return {code:checked.ok?0:1,group_gone:true}
  }
  const r=spawnSync(file,args,{cwd:options.cwd,env:{...options.env,NODE_OPTIONS:`${options.env?.NODE_OPTIONS??''} --import=${(await import('node:url')).pathToFileURL(path.join(f.root,'synthetic-clock.mjs')).href}`.trim()},encoding:'utf8',timeout:110000});fs.appendFileSync(options.log,(r.stdout??'')+(r.stderr??''))
  return {code:r.status??1,group_gone:true}
 }
 let busyCalls=0,held=false
 const busy=()=>{busyCalls++;if(calls.length===3&&!held){held=true;return true}return false}
 const options={podcastDir:f.root,workspaceRoot:f.root,episodeArg:'ep60',role,now:f.now,runner,diskSpace:()=>({ok:true}),producerBusy:busy}
 const first=await localCore.runFridayCardScope(options)
 const st1=JSON.parse(fs.readFileSync(path.join(f.root,'data/friday-card-scopes/ep60',role,'latest.json')))
 t.diagnostic('FIRST '+JSON.stringify({status:first.status,reason:first.reason,busyCalls,calls,promotion_ledger:st1.promotion_ledger??null,attempts:st1.attempts}))
 const insp=await localCore.inspectFridayCardScope({...options,producerBusy:()=>false})
 t.diagnostic('INSPECT '+JSON.stringify({status:insp.status,reason:insp.reason}))
 const dir=`data/friday-card-scopes/ep60/${role}`,latest=path.join(f.root,dir,'latest.json')
 assert.ok(st1.promotion_ledger,'the original pair must be durable before a busy return')
 const captured=JSON.parse(fs.readFileSync(path.join(f.root,st1.candidate_manifest))),captureDir=path.posix.dirname(st1.candidate_manifest)
 const originals=[...st1.draft_review_paths,...Object.values(st1.draft_review_provenance).flatMap(x=>[x.findings_path,x.launcher_path]),st1.promotion_ledger,st1.candidate_manifest,`${captureDir}/${Object.keys(captured.outputs).find(x=>x.endsWith('.png'))}`]
 for(const rel of originals){
  const file=path.join(f.root,rel),before=fs.readFileSync(file)
  fs.appendFileSync(file,'SYNTHETIC original tamper')
  const rejected=await localCore.runFridayCardScope({...options,producerBusy:()=>false})
  assert.equal(rejected.formal,false,`tamper must reject ${rel}`)
  assert.equal(fs.existsSync(path.join(f.root,dir,'promotion-plan.json')),false,'no commit before original verification')
  fs.writeFileSync(file,before)
  fs.writeFileSync(latest,JSON.stringify(st1))
 }
 for(const change of ['pending','active','unsettled-history','unsettled-proof']){
  const changed=structuredClone(st1)
  if(change==='pending')changed.pending_model_launch={label:'codex-card-review',attempt:1}
  if(change==='active')changed.active_child={label:'codex-card-review',pid:12345,pgid:12345}
  if(change==='unsettled-history')changed.model_usage_history.find(x=>x.label==='codex-card-review').group_gone=false
  if(change==='unsettled-proof')changed.draft_review_provenance[changed.draft_review_paths[1]].group_gone=false
  fs.writeFileSync(latest,JSON.stringify(changed))
  assert.equal((await localCore.runFridayCardScope({...options,producerBusy:()=>false,groupAlive:()=>false})).formal,false,change)
  fs.writeFileSync(latest,JSON.stringify(st1))
 }
 assert.equal((await localCore.runFridayCardScope({...options,clock:()=>new Date('2026-10-23T22:00:00+08:00'),producerBusy:()=>false})).formal,false)
 assert.equal(fs.existsSync(path.join(f.root,dir,'promotion-plan.json')),false)
 fs.writeFileSync(latest,JSON.stringify(st1))
 const second=await localCore.runFridayCardScope({...options,producerBusy:()=>false})
 const st2=JSON.parse(fs.readFileSync(path.join(f.root,'data/friday-card-scopes/ep60',role,'latest.json')))
 t.diagnostic('SECOND '+JSON.stringify({status:second.status,reason:second.reason,calls,attempts:st2.attempts,promotion_ledger:st2.promotion_ledger??null,next_action:second.next_action}))
 const third=await localCore.runFridayCardScope({...options,producerBusy:()=>false})
 t.diagnostic('THIRD '+JSON.stringify({status:third.status,reason:third.reason,calls}))
 assert.equal(first.reason,'producer_busy_before_promotion')
 assert.equal(second.status,'CARDS_VERIFIED')
 assert.equal(third.formal,true)
 assert.deepEqual(calls,['production','claude','codex'])
})
