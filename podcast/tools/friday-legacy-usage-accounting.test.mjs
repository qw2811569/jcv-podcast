// Synthetic accounting probe; no external model or human acceptance.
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
import childProcess from 'node:child_process'
import { syncBuiltinESMExports } from 'node:module'
import { fixtureForEpisode, eventReviewFixture } from './lib/weekly-taiwan-watch.fixture.mjs'
import { buildWeeklyTaiwanWatch, serializeJson, generateWeeklyTaiwanWatchCalendar, seriesRolesFromCards, seriesProfile, seriesCardFilename, seriesHtmlFilename } from './lib/weekly-taiwan-watch.mjs'
import { buildManifest, loadEpisodeContract } from './lib/episode-contract.mjs'
import { carouselAudienceForScope } from './lib/audience-tone-contract.mjs'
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
 fs.cpSync(import.meta.dirname,path.join(root,'tools'),{recursive:true})
 fs.symlinkSync(path.resolve(import.meta.dirname,'../../node_modules'),path.join(root,'node_modules'),'dir')
 return {root,guard,now,write}
}
for(const accountingCase of ['settled','live-child','missing-usage'])test(`legacy call accounting preserves settled metadata and refuses unknown calls: ${accountingCase}`,async t=>{
 const f=await sealedFutureResearch(t),role='weekly_taiwan_watch',scope='每週台股大小事',calls=[]
 ;(await import('./lib/research-card-lane.mjs')).bindFridayCompanionOwner(f.root,'ep60',role)
 f.write(`data/friday-card-scopes/ep60/${role}/latest.json`,{status:'REVIEW_REQUIRED',review_protocol:'legacy-v1',attempts:0,model_usage_history:[]})
 const runner=async(file,args,options)=>{
  const tool=path.basename(args[0]??'')
  if(['check-cowork-brief.mjs','check-cowork-staged.mjs'].includes(tool)){
   const checked=(tool==='check-cowork-brief.mjs'?checkCoworkBrief:checkCoworkStaged)({podcastDir:f.root,episodeArg:'ep60',phase:'research'})
   fs.appendFileSync(options.log,JSON.stringify(checked)+'\n');return {code:checked.ok?0:1,group_gone:true}
  }
  if(!tool.startsWith('launch-'))assert.fail(`no final checker or producer may run before promotion: ${tool}`)
  calls.push(tool)
  const who=tool==='launch-claude.sh'?'claude':'codex'
  if(who==='claude'){
   const cards=Object.fromEntries([1,2,3,4].map(n=>[`card${n}`,`${scope}/${n}.png`]))
   for(const name of Object.values(cards))f.write(`ep60/${name}`,'offline draft bytes; not a validated or approved PNG')
   const descriptor={cards,html:`${scope}/draft.html`,card_data:`${scope}/card-data.json`,feed:`${scope}/calendar-feed.json`,calendar:`${scope}/calendar.json`,editorial:`${scope}/editorial.json`}
   for(const name of [descriptor.html,descriptor.card_data,descriptor.feed,descriptor.calendar])f.write(`ep60/${name}`,'{}')
   f.write(`ep60/${descriptor.editorial}`,{review:{status:'pending',reviewers:[],approved_at:null}})
   f.write('ep60/deliverables.json',{schema_version:1,episode:60,slot:'fri',artifacts:{[role]:descriptor}})
  }
  const prompt=fs.readFileSync(args.at(-1),'utf8'),nonce=/CARD_REVIEW_RUN_NONCE: ([a-f0-9]{32})/u.exec(prompt)?.[1]
  assert.ok(nonce)
  f.write(`data/friday-card-scopes/ep60/${role}/${who}-review-1.md`,`CARD_REVIEW_VERDICT: ACCEPT\nCARD_SUBJECT_SHA256: ${core.cardSubject(f.root,'ep60',[role])}\nCARD_SOURCE_SHA256: ${hash(JSON.stringify(core.fridayCompanionSourceSnapshot(f.root,'ep60',role)))}\nCARD_REVIEW_RUN_NONCE: ${nonce}\nOFFLINE MOCK: no real model or human visual acceptance.\n`)
  if(accountingCase!=='missing-usage')fs.appendFileSync(options.log,who==='claude'?JSON.stringify({type:'result',usage:{input_tokens:20,output_tokens:10},total_cost_usd:0.02})+'\n':'tokens used\n123\n')
  return {code:0,group_gone:accountingCase!=='live-child'}
 }
 const options={podcastDir:f.root,workspaceRoot:f.root,episodeArg:'ep60',role,now:f.now,runner,diskSpace:()=>({ok:true}),producerBusy:()=>false}
 if(accountingCase!=='settled'){
  if(accountingCase==='live-child'){const result=await core.runFridayCardScope(options);assert.equal(result.status,'PROCESS_WAITING');assert.equal(result.formal,false)}
  else await assert.rejects(core.runFridayCardScope(options),/FRIDAY_MODEL_USAGE_UNSETTLED/u)
  assert.equal(calls.length,1,'an unsettled first call cannot buy a second call')
  const prior=JSON.parse(fs.readFileSync(path.join(f.root,'data/friday-card-scopes/ep60',role,'latest.json')))
  assert.equal(prior.model_usage_history.length,1,'the real first call remains recorded')
  assert.equal(prior.model_usage_history[0].code,0)
  assert.equal(prior.model_usage_history[0].group_gone,accountingCase!=='live-child')
  assert.equal(prior.model_usage_history[0].usage_status,accountingCase==='missing-usage'?'missing_receipt':'recorded')
  assert.equal(prior.formal===true,false)
  return
 }
 const result=await core.runFridayCardScope(options)
 assert.equal(result.status,'COMPANION_PROMOTION_REQUIRED');assert.equal(result.formal,false)
 assert.equal(calls.length,2)
 assert.deepEqual(JSON.parse(fs.readFileSync(path.join(f.root,'ep60',scope,'editorial.json'))).review,{status:'pending',reviewers:[],approved_at:null})
 assert.equal((await core.runFridayCardScope(options)).status,'COMPANION_PROMOTION_REQUIRED')
 assert.equal(calls.length,2,'no routine third content review')
 const accounting=JSON.parse(fs.readFileSync(path.join(f.root,'data/friday-card-scopes/ep60',role,'latest.json')))
 assert.equal(accounting.model_usage_history.length,2)
 assert.ok(accounting.model_usage_history.every(row=>row.code===0&&row.group_gone===true&&row.usage_status==='recorded'),'all settled legacy calls retain real response fields')
 const latest=path.join(f.root,'data/friday-card-scopes/ep60',role,'latest.json'),before=fs.readFileSync(latest)
 const originals={}
 for(const name of ['spawn','spawnSync','execFile','execFileSync','exec','execSync','fork']){originals[name]=childProcess[name];childProcess[name]=()=>assert.fail(`ready observer invoked ${name}`)}
 syncBuiltinESMExports()
 try {assert.equal((await core.inspectFridayCardScope(options)).status,'COMPANION_PROMOTION_REQUIRED')}
 finally {Object.assign(childProcess,originals);syncBuiltinESMExports()}
 assert.deepEqual(fs.readFileSync(latest),before)
})
