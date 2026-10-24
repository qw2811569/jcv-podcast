// Synthetic wrapper accounting; no real provider call or human acceptance.
const syntheticUsage=provider=>provider==='claude'?JSON.stringify({type:'result',usage:{input_tokens:11,output_tokens:7},total_cost_usd:0.02})+'\n':'tokens used\n123\n'
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import * as core from './run-podcast-card-job.mjs'
function fixture(t,{airDate='2026-10-23',ep='ep66'}={}) {
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'friday-scope-'))
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}))
 fs.mkdirSync(path.join(root,'tools'));fs.copyFileSync(path.join(import.meta.dirname,'episode-types.json'),path.join(root,'tools/episode-types.json'))
 fs.mkdirSync(path.join(root,ep,'cowork'),{recursive:true})
 fs.writeFileSync(path.join(root,'episode-registry.json'),JSON.stringify({schema_version:1,active_episode:ep,episodes:{[ep]:{episode:Number(ep.slice(2)),air_date:airDate,weekday:'fri',slot_type:'fri',status:'in_production',previous_published_episode:'ep64',exception:null}}}))
 return {podcastDir:root,workspaceRoot:root,episodeArg:ep,now:new Date(`${airDate}T16:00:00+08:00`),role:'friday_carousel',runner:async()=>assert.fail('missing source cannot launch')}
}
test('actual scope exports exist; new source wait is content pending before the 20:00 publication-hour gate',async t=>{
 assert.equal(typeof core.inspectFridayCardScope,'function');assert.equal(typeof core.runFridayCardScope,'function')
 const o=fixture(t),result=await core.runFridayCardScope(o)
 assert.equal(result.status,'CONTENT_PENDING');assert.equal(result.formal,false)
 assert.equal(result.owner,'research-producer');assert.equal(result.role,'friday_carousel')
 assert.equal(fs.existsSync(path.join(o.podcastDir,'data')),false)
})
test('real check mode is read-only for all fixed roles; bare packet cannot impersonate seal',async t=>{
 const o=fixture(t)
 for(const name of ['brief.research.json','source-freeze.json'])fs.writeFileSync(path.join(o.podcastDir,'ep66/cowork',name),'{}')
 for(const role of ['friday_carousel','weekly_taiwan_watch','weekly_event_review']) {
  const r=await core.inspectFridayCardScope({...o,role})
  assert.equal(r.friday_scope_api,'friday-card-scope/v1');assert.equal(r.formal,false);assert.equal(r.status,'CONTENT_PENDING')
 }
 assert.equal(fs.existsSync(path.join(o.podcastDir,'data')),false)
})
test('new admission never resets legacy history, applies retroactively, accepts rescue or arbitrary role',async t=>{
 const old=fixture(t,{airDate:'2026-10-16',ep:'ep64'}),o=fixture(t)
 for(const options of [old,{...o,role:'arbitrary'},{...o,rescueAuthority:{}},{...o,reviewedRepairAuthority:{}}]) await assert.rejects(core.runFridayCardScope(options))
 assert.equal(fs.existsSync(path.join(old.podcastDir,'data')),false)
})
test('22:00 call inspects but cannot bind owner or start a new paid draw',async t=>{
 const o=fixture(t)
 const r=await core.runFridayCardScope({...o,now:new Date('2026-10-23T22:00:00+08:00')})
 assert.equal(r.formal,false);assert.equal(fs.existsSync(path.join(o.podcastDir,'data')),false)
})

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
 fs.cpSync(import.meta.dirname,path.join(root,'tools'),{recursive:true})
 fs.symlinkSync(path.resolve(import.meta.dirname,'../../node_modules'),path.join(root,'node_modules'),'dir')
 return {root,guard,now,write}
}
test('real sealed research dispatches a companion without carousel outputs while normal author keeps its guard',async t=>{
 const f=await sealedFutureResearch(t),seen=[]
 const marker=fs.readFileSync(path.join(f.root,'ep60/cowork/author-transaction.json'))
 const runner=async(file,args,options)=>{
  if(path.basename(args[0]??'').startsWith('launch-')){seen.push(path.basename(args[0]));return {code:127,error:'offline no model',group_gone:true}}
  if(['check-cowork-brief.mjs','check-cowork-staged.mjs'].includes(path.basename(args[0]??''))){const check=path.basename(args[0])==='check-cowork-brief.mjs'?checkCoworkBrief:checkCoworkStaged;const checked=check({podcastDir:f.root,episodeArg:'ep60',phase:'research'});fs.appendFileSync(options.log,JSON.stringify(checked)+'\n');return {code:checked.ok?0:1,group_gone:true}}
  const r=spawnSync(file,args,{cwd:options.cwd,env:options.env,encoding:'utf8'})
  fs.appendFileSync(options.log,(r.stdout??'')+(r.stderr??''));return {code:r.status??1,group_gone:true}
 }
 const result=await core.runFridayCardScope({podcastDir:f.root,workspaceRoot:f.root,episodeArg:'ep60',role:'weekly_taiwan_watch',now:f.now,runner,diskSpace:()=>({ok:true}),producerBusy:()=>false,inspectMainline:()=>({status:'ISSUED_VERIFIED',episode:'ep60'})})
 t.diagnostic(JSON.stringify({status:result.status,reason:result.reason,input_errors:result.input_errors,seen,steps:result.steps?.map(s=>({label:s.label,code:s.code})),log:fs.existsSync(path.join(f.root,'data/friday-card-scopes/ep60/weekly_taiwan_watch/attempt-1.log'))?fs.readFileSync(path.join(f.root,'data/friday-card-scopes/ep60/weekly_taiwan_watch/attempt-1.log'),'utf8').slice(-1800):null}))
 assert.equal(fs.existsSync(path.join(f.root,'data/friday-card-scopes/ep60/weekly_taiwan_watch/owner.json')),true)
 assert.ok(!['AUTHOR_TRANSACTION_BLOCKED','WAITING_AUTHOR_SETTLED','NOT_DUE'].includes(result.status))
 assert.deepEqual(fs.readFileSync(path.join(f.root,'ep60/cowork/author-transaction.json')),marker)
 assert.equal(fs.readFileSync(path.join(f.root,'ep60/cowork/.session-lock/owner'),'utf8'),f.guard.token)
 assert.ok(seen.length>0,'must reach actual model dispatch after real sealed-input check')
 assert.equal(result.formal,false)
})

test('a third content pass needs an unchanged, exact bound REJECT with a named real defect',t=>{
 assert.equal(typeof core.fridayHasBoundRepairFinding,'function')
 const o=fixture(t),rel='data/research-card-jobs/ep66/codex-review-1.md',file=path.join(o.podcastDir,rel)
 fs.mkdirSync(path.dirname(file),{recursive:true})
 const prior={output_sha256:{'每週台股大小事/card-data.json':'a'.repeat(64)},source_sha256:{'原件.json':'b'.repeat(64)},review_paths:[rel]}
 const text=`CARD_REVIEW_VERDICT: REJECT\nCARD_SUBJECT_SHA256: ${hash(JSON.stringify(prior.output_sha256))}\nCARD_SOURCE_SHA256: ${hash(JSON.stringify(prior.source_sha256))}\nCARD_DEFECT: card-data.json:score[0] 與保存原件的數字不一致\nCARD_REVIEW_RUN_NONCE: ${'a'.repeat(32)}\n`
 fs.writeFileSync(file,text);prior.rejected_review_sha256={[rel]:hash(text)};prior.draft_review_provenance={[rel]:{launcher_code:0,nonce:'a'.repeat(32),review_sha256:hash(text)}}
 assert.equal(core.fridayHasBoundRepairFinding(o.podcastDir,prior),true)
 fs.writeFileSync(file,text.replace('REJECT','ACCEPT'));assert.equal(core.fridayHasBoundRepairFinding(o.podcastDir,prior),false)
 fs.writeFileSync(file,text.replace('CARD_DEFECT:','COMMENT:'));prior.rejected_review_sha256[rel]=hash(fs.readFileSync(file));assert.equal(core.fridayHasBoundRepairFinding(o.podcastDir,prior),false)
})

test('exact per-scope subject survives unrelated QA additions but revokes own or shared rules',t=>{
 const o=fixture(t),file=path.join(o.podcastDir,'ep66/card-qa.config.json')
 const write=value=>fs.writeFileSync(file,JSON.stringify(value))
 const cfg={common:{min_font:28},scopes:{weekly_taiwan_watch:{must_contain:['甲']}},rhythm_groups:[],standalone_html:['每週台股大小事/EP66.html']}
 write(cfg)
 const before=core.fridayScopedQaHash(o.podcastDir,'ep66','weekly_taiwan_watch')
 cfg.scopes.weekly_event_review={must_contain:['乙']};cfg.standalone_html.push('上週大小事開獎/EP66.html');write(cfg)
 assert.equal(core.fridayScopedQaHash(o.podcastDir,'ep66','weekly_taiwan_watch'),before)
 cfg.common.min_font=20;write(cfg);assert.notEqual(core.fridayScopedQaHash(o.podcastDir,'ep66','weekly_taiwan_watch'),before)
 cfg.common.min_font=28;cfg.scopes.weekly_taiwan_watch.must_contain=['丙'];write(cfg);assert.notEqual(core.fridayScopedQaHash(o.podcastDir,'ep66','weekly_taiwan_watch'),before)
})

import childProcess from 'node:child_process'
import { syncBuiltinESMExports } from 'node:module'
test('actual observer invokes zero child processes even with copy, interrupted or misleading green state',async t=>{
 const o=fixture(t),originals={}
 for(const name of ['spawn','spawnSync','execFile','execFileSync','exec','execSync','fork']){originals[name]=childProcess[name];childProcess[name]=()=>assert.fail(`observer invoked ${name}`)}
 syncBuiltinESMExports()
 t.after(()=>{Object.assign(childProcess,originals);syncBuiltinESMExports()})
 for(const state of ['none','RUNNING','CARDS_VERIFIED','copy']) {
  const dir=path.join(o.podcastDir,'data/card-jobs/ep66')
  if(state!=='none'){fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(path.join(dir,'latest.json'),JSON.stringify({status:state,model_usage_history:[]}))}
  if(state==='copy')fs.mkdirSync(path.join(dir,'copy-versions'))
  const before=fs.existsSync(dir)?fs.readdirSync(dir).sort():[]
  for(const role of ['friday_carousel','weekly_taiwan_watch','weekly_event_review']){
   const result=await core.inspectFridayCardScope({...o,role})
   assert.equal(result.formal,false)
   if(state==='copy')assert.equal(result.status,'REVIEW_REQUIRED')
  }
  assert.deepEqual(fs.existsSync(dir)?fs.readdirSync(dir).sort():[],before)
 }
})

test('legacy two content signatures remain pending controlled promotion; they never become fake approved formal cards',async t=>{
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
  fs.appendFileSync(options.log,'offline mock provider; no external call\n'+syntheticUsage(who))
  return {code:0,group_gone:true}
 }
 const options={podcastDir:f.root,workspaceRoot:f.root,episodeArg:'ep60',role,now:f.now,runner,diskSpace:()=>({ok:true}),producerBusy:()=>false}
 const result=await core.runFridayCardScope(options)
 assert.equal(result.status,'COMPANION_PROMOTION_REQUIRED');assert.equal(result.formal,false)
 assert.equal(calls.length,2)
 assert.deepEqual(JSON.parse(fs.readFileSync(path.join(f.root,'ep60',scope,'editorial.json'))).review,{status:'pending',reviewers:[],approved_at:null})
 assert.equal((await core.runFridayCardScope(options)).status,'COMPANION_PROMOTION_REQUIRED')
 assert.equal(calls.length,2,'no routine third content review')
 const latest=path.join(f.root,'data/friday-card-scopes/ep60',role,'latest.json'),before=fs.readFileSync(latest)
 const originals={}
 for(const name of ['spawn','spawnSync','execFile','execFileSync','exec','execSync','fork']){originals[name]=childProcess[name];childProcess[name]=()=>assert.fail(`ready observer invoked ${name}`)}
 syncBuiltinESMExports()
 try {assert.equal((await core.inspectFridayCardScope(options)).status,'COMPANION_PROMOTION_REQUIRED')}
 finally {Object.assign(childProcess,originals);syncBuiltinESMExports()}
 assert.deepEqual(fs.readFileSync(latest),before)
})

test('model launch rechecks actual clock after inputs; crossing 22:00 does not purchase even the first call',async t=>{
 const f=await sealedFutureResearch(t),calls=[]
 let dispatchNow=f.now
 const runner=async(file,args,options)=>{
  const tool=path.basename(args[0]??'')
  if(tool.startsWith('launch-')){calls.push(tool);assert.fail('deadline must fence actual model branch')}
  const checked=(tool==='check-cowork-brief.mjs'?checkCoworkBrief:checkCoworkStaged)({podcastDir:f.root,episodeArg:'ep60',phase:'research'})
  fs.appendFileSync(options.log,JSON.stringify(checked)+'\n');return {code:checked.ok?0:1,group_gone:true}
 }
 const result=await core.runFridayCardScope({podcastDir:f.root,workspaceRoot:f.root,episodeArg:'ep60',role:'weekly_taiwan_watch',now:f.now,clock:()=>dispatchNow,runner,diskSpace:()=>{dispatchNow=new Date('2026-10-23T22:00:00+08:00');return {ok:true}},producerBusy:()=>false})
 assert.equal(result.reason,'friday_model_deadline_reached');assert.deepEqual(calls,[])
 assert.equal(result.formal,false)
})

test('a live card child from another scope is not mistaken for a reclaimable dead parent lock',async t=>{
 const f=await sealedFutureResearch(t)
 f.write('data/card-jobs/ep60/latest.json',{status:'RUNNING',active_child:{pgid:12345,label:'claude-card-production'}})
 const result=await core.runFridayCardScope({podcastDir:f.root,workspaceRoot:f.root,episodeArg:'ep60',role:'weekly_taiwan_watch',now:f.now,groupAlive:()=>true,runner:async()=>assert.fail('other card child is still writing')})
 const view=(await import('./lib/friday-cards-policy.mjs')).scopeView('weekly_taiwan_watch',result)
 assert.equal(view.step,'claude-card-production');assert.match(view.owner,/Claude/u);assert.match(view.owner,/Code/u)
 assert.equal(result.status,'PROCESS_WAITING');assert.equal(result.formal,false)
 assert.equal(fs.existsSync(path.join(f.root,'data/friday-card-scopes/ep60/weekly_taiwan_watch/owner.json')),false)
})

test('a new namespace never resets a same-episode paid legacy/full card history',async t=>{
 const f=await sealedFutureResearch(t)
 f.write('data/card-jobs/ep60/latest.json',{status:'REVIEW_REQUIRED',attempts:1,model_usage_history:[{label:'claude-card-production',usage_status:'missing_receipt'}]})
 const result=await core.runFridayCardScope({podcastDir:f.root,workspaceRoot:f.root,episodeArg:'ep60',role:'weekly_taiwan_watch',now:f.now,runner:async()=>assert.fail('must not buy against a reset namespace')})
 assert.equal(result.status,'INPUT_BLOCKED')
 assert.ok(result.missing.some(text=>text.includes('既有付費')))
 assert.equal(fs.existsSync(path.join(f.root,'data/friday-card-scopes/ep60/weekly_taiwan_watch/owner.json')),false)
})

test('future candidate protocol does not buy reviewers when draft production failed before a candidate was sealed',async t=>{
 const f=await sealedFutureResearch(t),calls=[]
 const runner=async(file,args,options)=>{
  const tool=path.basename(args[0]??'')
  if(tool.startsWith('launch-')){
   calls.push(tool)
   const brief=fs.readFileSync(args.at(-1),'utf8')
   assert.match(brief,/產製階段不作內容接受簽核/u)
   return {code:127,error:'offline production did not start',group_gone:true}
  }
  const checked=(tool==='check-cowork-brief.mjs'?checkCoworkBrief:checkCoworkStaged)({podcastDir:f.root,episodeArg:'ep60',phase:'research'})
  fs.appendFileSync(options.log,JSON.stringify(checked)+'\n');return {code:checked.ok?0:1,group_gone:true}
 }
 const result=await core.runFridayCardScope({podcastDir:f.root,workspaceRoot:f.root,episodeArg:'ep60',role:'weekly_taiwan_watch',now:f.now,runner,diskSpace:()=>({ok:true}),producerBusy:()=>false})
 assert.equal(result.formal,false)
 assert.equal(result.status,'LAUNCHER_UNAVAILABLE')
 assert.deepEqual(calls,['launch-claude.sh'])
 const state=JSON.parse(fs.readFileSync(path.join(f.root,'data/friday-card-scopes/ep60/weekly_taiwan_watch/latest.json')))
 assert.equal(state.review_protocol,'friday-final-candidate/v1')
 assert.equal(Object.keys(state.draft_review_provenance??{}).length,0,'production must not masquerade as the first content review')
})

import { fixtureForEpisode, eventReviewFixture } from './lib/weekly-taiwan-watch.fixture.mjs'
import { buildWeeklyTaiwanWatch, serializeJson, generateWeeklyTaiwanWatchCalendar, seriesRolesFromCards, seriesProfile, seriesCardFilename, seriesHtmlFilename } from './lib/weekly-taiwan-watch.mjs'
import { buildManifest, loadEpisodeContract } from './lib/episode-contract.mjs'
import { carouselAudienceForScope } from './lib/audience-tone-contract.mjs'
for(const [role,swapIdentity,rejectProvider] of [['weekly_taiwan_watch',false],['weekly_event_review',false],['weekly_taiwan_watch',true],['weekly_taiwan_watch',false,'claude'],['weekly_event_review',false,'codex']])test(`sealed research -> private final candidate -> exactly one review per provider -> ${role}${rejectProvider?' seals original '+rejectProvider+' REJECT pair':swapIdentity?' rejects swapped reviewer identities':' controlled promotion and real gates'}`, {timeout:180000},async t=>{
 const f=await sealedFutureResearch(t,{withPriorFriday:role==='weekly_event_review'}),scope=seriesProfile(role).seriesDirName,calls=[]
 f.write('synthetic-clock.mjs',`const OriginalDate=globalThis.Date;const iso='2026-10-23T10:31:00Z';globalThis.Date=class extends OriginalDate{constructor(...args){super(...(args.length?args:[iso]))}static now(){return new OriginalDate(iso).getTime()}};`)
 const localCore=await import((await import('node:url')).pathToFileURL(path.join(f.root,'tools/run-podcast-card-job.mjs')).href)
 const originalTransaction=fs.readFileSync(path.join(f.root,'ep60/cowork/author-transaction.json'))
 fs.mkdirSync(path.join(f.root,'vendor'),{recursive:true});fs.cpSync(path.resolve(import.meta.dirname,'../vendor/fonts'),path.join(f.root,'vendor/fonts'),{recursive:true})
 fs.copyFileSync(path.resolve(import.meta.dirname,'../data/weekly-taiwan-watch-authorities.json'),path.join(f.root,'data/weekly-taiwan-watch-authorities.json'))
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
   if(prompt.includes('產製階段不作內容接受簽核')){calls.push('production');prepare();fs.appendFileSync(options.log,rejectProvider?JSON.stringify({type:'result',usage:{input_tokens:11,output_tokens:7},total_cost_usd:0.02})+'\n':'SYNTHETIC production without acceptance\n'+syntheticUsage('claude'));return {code:0,group_gone:true}}
   const provider=tool==='launch-claude.sh'?'claude':'codex';calls.push(provider)
   const claimed=swapIdentity?(provider==='claude'?'codex':'claude'):provider
   if(rejectProvider)assert.ok(prompt.includes('ACCEPT或REJECT都必須簽'), 'REJECT must carry the same exact identity fields as ACCEPT')
   const verdict=rejectProvider===provider?'REJECT':'ACCEPT'
   const candidate=localCore.fridayCompanionCandidateSubject(f.root,'ep60',role),nonce=/CARD_REVIEW_RUN_NONCE: ([a-f0-9]{32})/u.exec(prompt)?.[1];assert.ok(nonce)
   const brief=JSON.parse(fs.readFileSync(path.join(f.root,'ep60/audience-brief.json'))),aud=carouselAudienceForScope(brief,scope)
   const audience={brief_sha256:hash(fs.readFileSync(path.join(f.root,'ep60/audience-brief.json'))),audience_version:brief.audience_version,primary_entry_state:brief.primary_entry_state,scope,audience_binding:aud.audience_binding,named_subject:aud.named_subject,current_conflict:aud.current_conflict,stock_or_financial_payoff:aud.stock_or_financial_payoff,next_public_checkpoint:aud.next_public_checkpoint,canonical_refs:brief.canonical_refs}
   const methods=JSON.parse(fs.readFileSync(path.join(f.root,'ep60/cowork/method-snapshots/manifest.json')))
   const items=Object.fromEntries(['CARD-COPY-04','CARD-COPY-05','CARD-ILLO-02','CARD-PROC-01','CARD-PROC-02','CARD-COVER-02','CARD-AUD-01'].map(key=>[key,{status:'pass',note:`SYNTHETIC ${provider} own ${key} finding, no human acceptance claimed`}]))
   items['CARD-COVER-02']=role==='weekly_taiwan_watch'?{status:'n_a',note:'固定系列 h1 依 CARD-WEEKLY-H1-01 驗；合成fixture，不冒內容審核。'}:{status:'pass',note:'主標：合成消息之後\n具體錨點：本集研究原件\n觀眾問題：價格能否接上\n淘汰平淡候選：資料目錄；沒有衝突'}
   const findings={schema_version:'friday-companion-human-findings/v1',provider:claimed,candidate_manifest_sha256:candidate.manifest_sha256,cards:Object.keys(candidate.outputs).filter(name=>name.endsWith('.png')&&!name.startsWith('240/')).map(name=>({path:name,content:'SYNTHETIC content finding',numbers:'SYNTHETIC per-number finding',view_1080:'SYNTHETIC image review fixture',view_240:'SYNTHETIC image review fixture'})),process:{reviewers:[claimed],audited:[...methods.inputs.filter(x=>['audience_and_tone','voice_profile','card_format_system'].includes(x.role)).map(x=>x.snapshot_path),'ep60/audience-brief.json'],audience,items}}
   const dir=`data/friday-card-scopes/ep60/${role}`,raw=serializeJson(findings)
   f.write(`${dir}/${provider}-findings-1.json`,raw)
   f.write(`${dir}/${provider}-review-1.md`,`SYNTHETIC wrapper fixture; no real model or human review.\nREVIEWER: ${claimed==='claude'?'Claude':'Codex'}\nCARD_REVIEW_VERDICT: ${verdict}\nCARD_SUBJECT_SHA256: ${candidate.manifest_sha256}\nCARD_SOURCE_SHA256: ${candidate.research_source_digest}\nCARD_CANDIDATE_SOURCE_SHA256: ${candidate.source_digest}\nCARD_RENDER_SCOPE_SHA256: ${hash(JSON.stringify(localCore.fridayCardOutputHashes(f.root,'ep60',role)))}\nCARD_REVIEW_RUN_NONCE: ${nonce}\nCARD_HUMAN_FINDINGS_SHA256: ${hash(raw)}\n`)
   fs.appendFileSync(options.log,rejectProvider?(provider==='claude'?JSON.stringify({type:'result',usage:{input_tokens:11,output_tokens:7},total_cost_usd:0.02})+'\n':'tokens used\n123\n'):`SYNTHETIC ${provider} launcher original bytes\n`+syntheticUsage(provider));return {code:0,group_gone:true}
  }
  if(['check-cowork-brief.mjs','check-cowork-staged.mjs'].includes(tool)){
   const checked=(tool==='check-cowork-brief.mjs'?checkCoworkBrief:checkCoworkStaged)({podcastDir:f.root,episodeArg:'ep60',phase:'research'})
   fs.appendFileSync(options.log,JSON.stringify(checked)+'\n');return {code:checked.ok?0:1,group_gone:true}
  }
  const r=spawnSync(file,args,{cwd:options.cwd,env:{...options.env,NODE_OPTIONS:`${options.env?.NODE_OPTIONS??''} --import=${(await import('node:url')).pathToFileURL(path.join(f.root,'synthetic-clock.mjs')).href}`.trim()},encoding:'utf8',timeout:110000});fs.appendFileSync(options.log,(r.stdout??'')+(r.stderr??''))
  return {code:r.status??1,group_gone:true}
 }
 const options={podcastDir:f.root,workspaceRoot:f.root,episodeArg:'ep60',role,now:f.now,runner,diskSpace:()=>({ok:true}),producerBusy:()=>false}
 let result
 try{result=await localCore.runFridayCardScope(options)}catch(error){t.diagnostic(fs.readFileSync(path.join(f.root,'data/friday-card-scopes/ep60',role,'attempt-1.log'),'utf8').slice(-5000));throw error}
 const log=fs.readFileSync(path.join(f.root,'data/friday-card-scopes/ep60',role,'attempt-1.log'),'utf8')
 t.diagnostic(JSON.stringify({status:result.status,reason:result.reason,errors:result.input_errors,steps:result.steps,calls,tail:log.slice(-3500)}))
 assert.deepEqual(calls,['production','claude','codex'])
 if(swapIdentity){
  assert.equal(result.formal,false,'launcher provider must match the signed reviewer identity')
  assert.match(result.input_errors?.join(';')??'',/REVIEWER_IDENTITY/u)
  assert.equal(result.status,'REVIEW_REQUIRED','invalid original reviewers cannot be described as accepted')
  assert.equal(result.step,'candidate_promotion_blocked')
  assert.equal(result.owner,'Code（圖卡主責）')
  assert.deepEqual(fs.readFileSync(path.join(f.root,'ep60/cowork/author-transaction.json')),originalTransaction)
  return
 }
 if(rejectProvider){
  assert.equal(result.formal,false)
  assert.equal(result.status,'REVIEW_REQUIRED')
  assert.equal(result.reason,'friday_original_pair_rejected')
  const pairPath=path.join(f.root,`data/friday-card-scopes/ep60/${role}/review-pairs/attempt-1.json`)
  assert.equal(fs.existsSync(pairPath),true,'a settled original REJECT must have a durable pair receipt')
  const pairRaw=fs.readFileSync(pairPath),pair=JSON.parse(pairRaw)
  assert.equal(pair.repair_eligible,false,'journal alone cannot authorize a repair generation')
  const statePath=path.join(f.root,`data/friday-card-scopes/ep60/${role}/latest.json`),before=JSON.parse(fs.readFileSync(statePath))
  const originals=Object.fromEntries(before.draft_review_paths.flatMap(rel=>[rel,before.draft_review_provenance[rel].findings_path,before.draft_review_provenance[rel].launcher_path]).map(rel=>[rel,fs.readFileSync(path.join(f.root,rel))]))
  const again=await localCore.runFridayCardScope(options)
  assert.equal(again.formal,false);assert.equal(again.reason,'friday_original_pair_rejected')
  assert.deepEqual(fs.readFileSync(pairPath),pairRaw)
  for(const [rel,raw]of Object.entries(originals))assert.deepEqual(fs.readFileSync(path.join(f.root,rel)),raw)
  const inspected=await localCore.inspectFridayCardScope(options)
  assert.equal(inspected.reason,'friday_original_pair_rejected');assert.equal(inspected.model_calls,0)
  const findingPath=before.draft_review_provenance[before.draft_review_paths[0]].findings_path,findingRaw=originals[findingPath]
  fs.appendFileSync(path.join(f.root,findingPath),'SYNTHETIC tamper')
  const drift=await localCore.inspectFridayCardScope(options)
  assert.equal(drift.formal,false);assert.equal(drift.reason,'friday_original_pair_unverified');assert.equal(drift.model_calls,0)
  assert.deepEqual(fs.readFileSync(pairPath),pairRaw)
  fs.writeFileSync(path.join(f.root,findingPath),findingRaw)
  assert.deepEqual(calls,['production','claude','codex'],'a REJECT retry preserves the original paid pair')
  assert.deepEqual(fs.readFileSync(path.join(f.root,'ep60/cowork/author-transaction.json')),originalTransaction)
  return
 }
 assert.equal(result.status,'CARDS_VERIFIED')
 assert.equal(result.formal,true)
 assert.deepEqual(fs.readFileSync(path.join(f.root,'ep60/cowork/author-transaction.json')),originalTransaction)
 const originalMethods={}
 for(const name of ['spawn','spawnSync','execFile','execFileSync','exec','execSync','fork']){originalMethods[name]=childProcess[name];childProcess[name]=()=>assert.fail(`verified observer invoked ${name}`)}
 syncBuiltinESMExports()
 try{assert.equal((await localCore.inspectFridayCardScope(options)).formal,true)}finally{Object.assign(childProcess,originalMethods);syncBuiltinESMExports()}
 assert.equal((await localCore.runFridayCardScope(options)).formal,true)
 const receipt=JSON.parse(fs.readFileSync(path.join(f.root,`data/friday-card-scopes/ep60/${role}/promotion-complete.json`)))
 for(const rel of [receipt.review_proof.reviews[0].findings_path,receipt.review_proof.reviews[0].launcher_path,receipt.pixels_unchanged.find(x=>x.canonical.includes('/240/')).canonical]){
  const file=path.join(f.root,rel),before=fs.readFileSync(file);fs.appendFileSync(file,'SYNTHETIC drift')
  assert.equal((await localCore.inspectFridayCardScope(options)).formal,false,rel)
  fs.writeFileSync(file,before);assert.equal((await localCore.inspectFridayCardScope(options)).formal,true,rel)
 }
 const qaFile=path.join(f.root,'ep60/card-qa.config.json'),qaOriginal=fs.readFileSync(qaFile),cfg=JSON.parse(qaOriginal)
 cfg.scopes[role].allowed_canvas=[[720,720]];fs.writeFileSync(qaFile,serializeJson(cfg));assert.equal((await localCore.inspectFridayCardScope(options)).formal,false)
 fs.writeFileSync(qaFile,qaOriginal)

 assert.deepEqual(calls,['production','claude','codex'],'fast and resume must not repeat a reviewer')
})
