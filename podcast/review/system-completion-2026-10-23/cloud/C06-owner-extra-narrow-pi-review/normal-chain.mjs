import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'
const candidate='/home/chenkuichen/app/jcv-podcast.worktrees/p3-c06-owner-extra-review-20261023'
const tools=`${candidate}/podcast/tools`, out=import.meta.dirname
const load=p=>import(pathToFileURL(`${tools}/${p}`))
const {buildCoworkHandoffPlan,executeCoworkHandoffPlan,inspectCoworkHandoff}=await load('run-cowork-handoff.mjs')
const {checkCoworkBrief}=await load('check-cowork-brief.mjs')
const {checkCoworkStaged}=await load('check-cowork-staged.mjs')
const {authorContext}=await load('lib/podcast-author-context.mjs')
const {freezeBoundMethods}=await load('lib/bound-method-snapshots.mjs')
const {selectTranscript}=await load('lib/transcript-authority.mjs')
const {checkEditorialIntake}=await load('check-editorial-intake.mjs')
const {confirmedDualMarketClosure,requiredClosureRecheck}=await load('lib/market-closure.mjs')
const {canonicalSha256}=await load('preflight-new-call.mjs')
const {dateLabel,outcomeBaselineFromSelectionScan,POLICY_PATH}=await load('selection-validation.mjs')
const {runDeliveryJob,deliveryInputs,sourceDigest}=await load('run-podcast-delivery-job.mjs')
const sha=b=>crypto.createHash('sha256').update(b).digest('hex')
const fixtureText=fs.readFileSync(`${tools}/build-cowork-brief.test.mjs`,'utf8')
const names=['writeText','writeJson','sha256File','writePostCloseWitness','makePodcastRoot','baseDocs','sourceReceipt','writeEditorialIntakePreclose','writeEditorialIntakePostclose','writeNewsFixture','writeSharedFixture','stagedResearchMarkdown']
const fixtureFunctions=names.map(n=>{const s=fixtureText.indexOf(`function ${n}(`);assert.ok(s>=0);return fixtureText.slice(s,fixtureText.indexOf('\n}\n',s)+2).replaceAll('202609','202610')}).join('\n')
const methods=['cowork-workflow.md','production-guideline.md','ep-planning-checklist.md','EPISODE-PLAYBOOK.md','card-format-system.md','short-video-tagging.md','handoff-gate.md'].map(p=>['',p])
const voice=['voice-lexicon-奎叔.md','pre-write-transcript-review.md'].map(p=>['',p])
const F=new Function('fs','os','path','crypto','assert','EPISODE_TYPES','METHOD_CANONICAL_FILES','VOICE_CALIBRATION_FILES','checkEditorialIntake',`${fixtureFunctions}\nreturn {${names.join(',')}}`)(fs,os,path,crypto,assert,`${tools}/episode-types.json`,methods,voice,checkEditorialIntake)
let cleanup;const root=F.makePodcastRoot({after:f=>{cleanup=f}},'c06-normal-chain-')
const put=(p,v)=>{fs.mkdirSync(path.dirname(`${root}/${p}`),{recursive:true});fs.writeFileSync(`${root}/${p}`,Buffer.isBuffer(v)||typeof v==='string'?v:JSON.stringify(v,null,2)+'\n')}
const get=p=>JSON.parse(fs.readFileSync(`${root}/${p}`))
const digest=p=>sha(fs.readFileSync(`${root}/${p}`))
const add=(d,n)=>{const x=new Date(`${d}T00:00:00Z`);x.setUTCDate(x.getUTCDate()+n);return x.toISOString().slice(0,10)}
const result={node:process.version,argv:process.argv,root,steps:[],commands:[],claims:{},fixturePins:[]}
try {
  F.baseDocs(root);F.writePostCloseWitness(root,'2026-10-23')
  const registry={schema_version:1,active_episode:'ep66',episodes:Object.fromEntries([[64,'2026-10-16','fri','published','ep63'],[65,'2026-10-21','wed','published','ep64'],[66,'2026-10-23','fri','in_production','ep65']].map(([n,d,s,status,prior])=>[`ep${n}`,{episode:n,air_date:d,weekday:s,slot_type:s,status,previous_published_episode:prior,exception:null}]))}
  put('episode-registry.json',registry)
  F.writeEditorialIntakePreclose(root,{episodeArg:'ep66',episode:66,airDate:'2026-10-23',airDateLabel:'2026-10-23(Fri)',slotType:'fri',marketAsOf:'2026-10-22(Thu)',completedSessions:['2026-10-19(Mon)','2026-10-20(Tue)','2026-10-21(Wed)','2026-10-22(Thu)']})
  if(confirmedDualMarketClosure('2026-10-23')) {
    const sourceRoot='ep66/editorial-intake-sources/postclose'
    const refs=[['current_market_pack','closing_market_delta','market-pack.postclose.json',{as_of:'2026-10-22',session_dates:['2026-10-22'],rows:[]}],['current_sector_board','closing_candidate_delta','sector-board.postclose.json',{rows:1900}],['mops_conferences_1','closing_conference_and_deck_delta','mops-conferences-sii-202610.json',{market:'sii'}],['mops_conferences_2','closing_conference_and_deck_delta','mops-conferences-otc-202610.json',{market:'otc'}]].map(([id,role,file,value])=>{put(`${sourceRoot}/${file}`,value);return {id,role,path:`${sourceRoot}/${file}`,sha256:digest(`${sourceRoot}/${file}`),...(value.market?{market:value.market}:{})}})
    const preclose={path:'ep66/editorial-intake.preclose.json',sha256:digest('ep66/editorial-intake.preclose.json')}
    put('ep66/editorial-intake.postclose-delta.json',{schema_version:'editorial-intake/postclose-delta-v1',episode:'EP66',phase:'postclose_delta',air_date:'2026-10-23(Fri)',built_at:'2026-10-23T18:47:37+08:00',preclose,current_source_receipts:refs,market_delta:{before_as_of:'2026-10-22(Thu)',after_as_of:'2026-10-22',new_sessions:[],rows:[]},candidate_delta:{top_entered:[],top_exited:[],bottom_entered:[],bottom_exited:[],changed_returns:[]},conference_delta:{mops_ir_as_of:'2026-10-23T18:47:37+08:00',mainline_relevance:{basis:'preclose_cross_signal_candidates',source:preclose,stock_ids:[]},pending_after_snapshot:[],added_events:[],removed_events:[],presentation_added:[]},required_rechecks:['2026-10-23 休市，最後完整交易日 2026-10-22，無當日行情。']})
    const post=get('ep66/editorial-intake.postclose-delta.json');post.market_delta.after_as_of='2026-10-22(Thu)';post.required_rechecks=['MOPS_IR_AFTER_SNAPSHOT_MANUAL_RECHECK',requiredClosureRecheck('2026-10-23')];put('ep66/editorial-intake.postclose-delta.json',post)
    const check=checkEditorialIntake({podcastDir:root,episodeArg:'ep66',phase:'postclose'});assert.equal(check.status,'PASS',JSON.stringify(check))
  } else F.writeEditorialIntakePostclose(root,'ep66')
  F.writeNewsFixture(root,'ep66','2026-10-23');F.writeSharedFixture(root,'ep66','2026-10-23')
  put('ep66/holdings-source.md','fixture：沒有交易。\n')
  put('ep65/EP65.txt','fixture：最近週三已發布實錄；不是週五親代。\n')
  selectTranscript({podcastDir:root,episode:'ep65',path:'ep65/EP65.txt',sha256:digest('ep65/EP65.txt'),reason:'isolated fixture prior Wednesday',selectedBy:'test'})
  put('ep66/research-mainline-trading-calendar-2026-10-23.json',fs.readFileSync(`${tools}/fixtures/research-mainline/twse-holiday-schedule-2026.json`))
  const manifestRel='review/ep66-recording-2026-10-23/packet/source-manifest.json'
  const manifestBytes=fs.readFileSync(`${candidate}/podcast/${manifestRel}`);put(manifestRel,manifestBytes)
  const manifest=JSON.parse(manifestBytes), native={}
  for(const name of ['published-calls.json','frozen-calls.json','forecast-contracts.json','research-mainline-shadow-issuance.json']) {
    const row=manifest.files.find(r=>r.path===`ep64/${name}`);const rel=row.packet_path.replace(/^podcast\//u,'');const b=fs.readFileSync(`${candidate}/podcast/${rel}`)
    assert.equal(sha(b),row.sha256);put(rel,b);native[name]=b
    result.fixturePins.push({path:rel,bytes:b.length,sha256:sha(b)})
  }
  const published=JSON.parse(native['published-calls.json']),contracts=JSON.parse(native['forecast-contracts.json'])
  assert.deepEqual(published.calls.map(c=>c.call_id),['EP64-6278','EP64-8210','EP64-3131','EP64-6526','EP64-8112'])
  // Peripheral historical validation fixtures have no claimed calls; the actual
  // parent EP64 original population and all its original bytes stay untouched.
  put(POLICY_PATH,fs.readFileSync(`${candidate}/podcast/${POLICY_PATH}`))
  for(let n=40;n<=64;n+=2) {
    const end=add('2026-10-16',-7*(64-n)/2),start=add(end,-4),days=Array.from({length:5},(_,k)=>add(start,k))
    let baseline=add(start,-3);while(confirmedDualMarketClosure(baseline))baseline=add(baseline,-1)
    const trading=days.filter(d=>!confirmedDualMarketClosure(d))
    const payload={contract_version:'dual-market-session-calendar-v1',selection_slot_date:end,market_as_of_date:trading.at(-1),observations:days.map(d=>({date:d,status:confirmedDualMarketClosure(d)?'CLOSED':'COMPLETE',twse_source_sha256:'a'.repeat(64),tpex_source_sha256:'b'.repeat(64)}))}
    const scan={metadata:{episode:n,week_start:dateLabel(start),week_end:dateLabel(end),price_start:dateLabel(baseline),trading_days:trading.map(dateLabel),rule_version:'isolated-fixture'},market_calendar:{...payload,snapshot_sha256:canonicalSha256(payload)},evidence:[]}
    if(n===64) {
      const policyBytes=fs.readFileSync(`${candidate}/podcast/data/biaotai-policy-q34-r7-2026-10-11.json`)
      scan.policy=JSON.parse(policyBytes);Object.assign(scan.metadata,{selection_slot_date:end,policy_version:'q34-r7-2026-10-11',policy_sha256:sha(policyBytes)})
      scan.evidence=published.calls.map(c=>({stock_id:c.code,name:c.name,market:'上市',price:{raw_return_pct:0,adjusted_return_pct:0,corporate_actions:[]},metrics:{excess_pct_points:0},benchmark:{name:'加權價指數 FMTQIK'}}))
      scan.quadrant_34_raw_rankings={flow_out:[],divergence:[]};scan.provisional_rankings={q2:[],q3:[],q4:[]};scan.legacy_seat_rankings={q2:[],q3:[],q4:[]}
    }
    put(`ep${n}/biaotai-scan.json`,scan)
    if(n!==64) {
      put(`ep${n}/published-calls.json`,{episode:`EP${n}`,window:{start:add(end,3),end:add(end,7)},calls:[]})
      put(`ep${n}/forecast-contracts.json`,{episode:`EP${n}`,contracts:[],profile_snapshots:{}})
    } else {
      put('ep64/published-calls.json',native['published-calls.json']);put('ep64/forecast-contracts.json',{...contracts,parent_population:'published-calls.json'})
      put('ep64/research-mainline-shadow-issuance.json',native['research-mainline-shadow-issuance.json'])
    }
    const outcomeEnd=add(end,7), outcomeStart=add(end,3)
    put(`ep${n+2}/reveal-scan-contract.json`,{episode:`ep${n+2}`,meta:{resolved_end:outcomeEnd,observation_window:{start:outcomeStart,end:outcomeEnd},price_window:{start:outcomeBaselineFromSelectionScan(scan,n),end:outcomeEnd}}})
    put(`ep${n+2}/verdicts.computed.json`,{episode:`ep${n+2}`,parent_population:`ep${n}/published-calls.json`,source_contracts:`ep${n}/forecast-contracts.json`,results:n===64?published.calls.map(c=>({call_id:c.call_id,code:c.code,quadrant:c.quadrant,issuance_profile:contracts.contracts.find(x=>x.call_id===c.call_id).contract_profile,verdict:'data_pending'})):[]})
  }
  put('ep66/reveal-daily.json',{episode:'ep66'})
  put('ep66/biaotai-scan.json',{episode_contract:{episode:'ep66'},market_calendar:{selection_slot_date:'2026-10-23'},main_ranking:[],expressed_ranking:[],flow_out_ranking:[],divergence_ranking:[]})
  put('ep64/event-forward-register.json',{schema_version:'friday-event-forward/v1',episode:'ep64',air_date:'2026-10-16',status:'recording_ready',events:[]})
  put('ep66/cowork/staged/event-review-verdicts.json',{schema_version:'friday-event-review/v3',episode:'ep66',air_date:'2026-10-23',status:'recording_ready',source_register:{path:'ep64/event-forward-register.json',sha256:digest('ep64/event-forward-register.json')},events:[]})
  put('ep66/cowork/staged/event-forward-register.json',{schema_version:'friday-event-forward/v1',episode:'ep66',air_date:'2026-10-23',status:'recording_ready',events:[]})
  const runner=(file,args,options)=> {
    const tool=path.basename(args[0]);result.steps.push({tool,args:args.slice(1)})
    result.commands.push({command:file,argv:args,cwd:options.cwd,NODE_OPTIONS:process.env.NODE_OPTIONS??null,fakeExternalPort:['prepare-cowork-materials.mjs','prepare-shared-research.mjs','script-vs-delivery.py'].includes(tool)})
    // Fake only external collection/publish transports, not C06 consumers or
    // selection verification. All caller guards and ordering execute normally.
    if(tool==='prepare-cowork-materials.mjs') {put('ep64/frozen-calls.json',native['frozen-calls.json']);return {status:0,stdout:'FIXTURE_COLLECTOR_PORT prepared local bytes\n',stderr:''}}
    if(tool==='prepare-shared-research.mjs'||tool==='script-vs-delivery.py')return {status:0,stdout:`FIXTURE_EXTERNAL_PORT ${tool}\n`,stderr:''}
    const child=spawnSync(file,[`${tools}/${tool}`,...args.slice(1)],{...options,env:{...process.env,NODE_OPTIONS:`--import ${out}/dependencies.mjs`}})
    assert.equal(child.status,0,`${tool}: ${child.stdout}\n${child.stderr}`)
    return child
  }
  executeCoworkHandoffPlan({podcastDir:root,plan:buildCoworkHandoffPlan({registry,episodeArg:'ep66',phase:'research',mode:'prepare'}),runner})
  const researchCheck=checkCoworkBrief({podcastDir:root,episodeArg:'ep66',phase:'research'});assert.equal(researchCheck.ok,true,researchCheck.errors.join('\n'))
  const research=get('ep66/cowork/brief.research.json')
  assert.ok(!fs.existsSync(`${root}/ep66/forecast-contracts.json`));assert.ok(!fs.existsSync(`${root}/ep66/selection-validation-issuance.json`))
  const context=authorContext(root,'ep66','research');assert.equal(context.prior_review_index.calls.length,5);assert.ok(context.prior_review_index.cash)
  assert.equal(research.input_dispositions.parent_friday_transcript.consumable,false)
  put('ep66/cowork/staged/research-pack.md',F.stagedResearchMarkdown(research))
  assert.equal(checkCoworkStaged({podcastDir:root,episodeArg:'ep66',phase:'research'}).ok,true)
  const ref=research.required_inputs.find(r=>r.role==='previous_review_context_generated'), debtSha=digest(ref.path)
  const briefSha=digest('ep66/cowork/brief.research.json')
  freezeBoundMethods({podcastDir:root,episode:'ep66',briefSha256:briefSha})
  put('ep66/cowork/source-freeze.json',{schema_version:'podcast-source-freeze/v1',episode:'ep66',brief_research_sha256:briefSha})
  put('ep64/ep64-逐字稿.md','late actual arrived after research; must not replace frozen missing optional prior Friday\n')
  executeCoworkHandoffPlan({podcastDir:root,plan:buildCoworkHandoffPlan({registry,episodeArg:'ep66',phase:'writing',mode:'prepare'}),runner})
  const writingCheck=checkCoworkBrief({podcastDir:root,episodeArg:'ep66',phase:'writing'});assert.equal(writingCheck.ok,true,writingCheck.errors.join('\n'))
  const writing=get('ep66/cowork/brief.writing.json');assert.equal(digest(ref.path),debtSha)
  const writingContext=authorContext(root,'ep66','writing');assert.deepEqual(writingContext.prior_review_index,context.prior_review_index)
  assert.equal(writing.input_dispositions.parent_friday_transcript.consumable,false)
  result.claims.normalChain={researchCheck,writingCheck,sourceFreeze:true,fiveCalls:writingContext.prior_review_index.calls.map(c=>c.call_id),cash:writingContext.prior_review_index.cash,generated_sha256:debtSha,noForecast:true,noSelectionIssuance:true,lateActualNotSelected:true}
  console.log('NORMAL_CHAIN_PASS',JSON.stringify(result.claims.normalChain))
  // Missing fifth known call must reach the real inspect early-return branch.
  put('ep66/cowork/staged/broadcast-script.md','## 第一段 大盤週報\n下週法說週一，營收週二，除權息沒有，美國CPI週三。\n## 第二段 上週開獎與誰先表態\n台表科、勤誠、弘塑、達發逐筆回顧。誰先表態，目前沒有股票入榜。\n## 第三段 持倉動作\n沒有交易。\n')
  put('ep66/cowork/staged/title-and-description.md','## 推薦標題\nEP.66｜隔離測試\n## 節目描述\n市場觀察。\n')
  put('ep66/cowork/review.md','# fixture 協作紀錄\n未聲稱模型自審，漏名稿不得錄音。\n')
  const now=new Date('2026-10-23T17:00:00+08:00'),observed=inspectCoworkHandoff({podcastDir:root,episodeArg:'ep66',now})
  assert.equal(observed.state,'WRITING_REVIEW_REQUIRED',JSON.stringify(observed));assert.ok(observed.errors.some(s=>s.includes('漏開獎')&&s.includes('至上')),JSON.stringify(observed))
  const statePath='data/delivery-jobs/ep66/latest.json',oldState={schema_version:'podcast-delivery/v1',episode:'ep66',input_sha256:null,status:'REVIEW_PENDING',rounds:[],model_usage_history:[],attempts:0,review_issues:[],superseded_acceptances:[]}
  put(statePath,oldState)
  const activity={model:0,guard:0,notion:0},refuse=key=>()=>{activity[key]++;throw Error(`FORBIDDEN_PORT ${key}`)}
  const delivery=await runDeliveryJob({podcastDir:root,workspaceRoot:path.resolve(root,'../../..'),now,runner:refuse('model'),acquire:refuse('guard'),notionClient:refuse('notion')})
  const durable=get(statePath);assert.equal(delivery.status,'WRITING_REVIEW_REQUIRED');assert.ok(durable.review_issues.some(s=>s.includes('至上')))
  assert.equal(durable.prior_debt_check.script.sha256,digest('ep66/cowork/staged/broadcast-script.md'));assert.equal(durable.prior_debt_check.brief.sha256,digest('ep66/cowork/brief.writing.json'));assert.match(durable.prior_debt_check.source_sha256,/^[a-f0-9]{64}$/)
  assert.equal(durable.prior_debt_check.source_sha256,sourceDigest('ep66',deliveryInputs(root,'ep66')))
  assert.deepEqual(durable.rounds,oldState.rounds);assert.deepEqual(durable.model_usage_history,oldState.model_usage_history);assert.equal(durable.attempts,oldState.attempts);assert.deepEqual(activity,{model:0,guard:0,notion:0})
  const {prior_debt_check,review_issues,...unchanged}=durable;const {review_issues:oldIssues,...oldRest}=oldState;assert.deepEqual(unchanged,oldRest)
  result.claims.durable={delivery,diagnostic:durable.prior_debt_check,activity,roundsDelta:0,usageDelta:0,attemptsDelta:0}
  console.log('DURABLE_PASS',JSON.stringify(result.claims.durable));result.pass=true
} catch(error) {
  result.pass=false;result.error={message:error.message,stack:error.stack};console.error(error.stack);process.exitCode=1
} finally {
  fs.writeFileSync(`${out}/normal-chain-result.json`,JSON.stringify(result,null,2)+'\n')
  // Preserve this bounded fixture for diagnosis; only our own path, no tree copy.
  console.log(`FIXTURE_ROOT ${root}`)
}
