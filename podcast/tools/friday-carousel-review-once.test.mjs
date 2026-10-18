// Synthetic wrapper accounting; no real provider call or human acceptance.
const syntheticUsage=provider=>provider==='claude'?JSON.stringify({type:'result',usage:{input_tokens:11,output_tokens:7},total_cost_usd:0.02})+'\n':'tokens used\n123\n'
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import * as core from './run-podcast-card-job.mjs'

test('carousel has its own V2 source collector and real cross-namespace history admission',t=>{
 assert.equal(typeof core.fridayCarouselReviewSourceSnapshot,'function')
 assert.equal(typeof core.fridayCarouselPaidHistory,'function')
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'carousel-admission-'))
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}))
 const write=(rel,v)=>{fs.mkdirSync(path.dirname(path.join(root,rel)),{recursive:true});fs.writeFileSync(path.join(root,rel),JSON.stringify(v))}
 assert.deepEqual(core.fridayCarouselPaidHistory(root,'ep66'),[])
 write('data/card-jobs/ep66/latest.json',{attempts:1,model_usage_history:[]})
 assert.ok(core.fridayCarouselPaidHistory(root,'ep66').includes('data/card-jobs/ep66/latest.json'))
 write('data/card-jobs/ep66/latest.json',{attempts:0,model_usage_history:[]})
 assert.deepEqual(core.fridayCarouselPaidHistory(root,'ep66'),[])
 write('data/card-jobs/ep66/full-episode/orphan-review.md',{})
 assert.ok(core.fridayCarouselPaidHistory(root,'ep66').length)
})

import crypto from 'node:crypto'
import {pathToFileURL} from 'node:url'
import childProcess, {spawnSync} from 'node:child_process'
import {syncBuiltinESMExports} from 'node:module'
import {prepareFutureFridayCardFixture} from './testlib/friday-future-authority-fixture.mjs'
const hash=b=>crypto.createHash('sha256').update(b).digest('hex')
test('real future authority terminal fixture is after 22:00: zero production/reviews and no owner binding',async t=>{
 const f=await prepareFutureFridayCardFixture(t)
 const local=await import(pathToFileURL(path.join(f.root,'tools/run-podcast-card-job.mjs')).href)
 assert.equal(f.now.toISOString(),'2026-10-23T16:31:00.000Z')
 const result=await local.runFridayCardScope({podcastDir:f.root,workspaceRoot:f.root,episodeArg:f.episode,role:'friday_carousel',now:f.now,runner:async()=>assert.fail('deadline invoked child')})
 assert.equal(result.status,'WAITING_CARD_OWNER');assert.equal(result.formal,false)
 assert.equal(fs.existsSync(path.join(f.root,'data/research-card-jobs/ep60/owner.json')),false)
 const staleNow=await local.runFridayCardScope({podcastDir:f.root,episodeArg:f.episode,role:'friday_carousel',now:new Date('2026-10-23T18:31:00+08:00'),runner:async()=>assert.fail('stale now bypassed actual clock')})
 assert.equal(staleNow.formal,false)
 assert.equal(fs.existsSync(path.join(f.root,'data/research-card-jobs/ep60/owner.json')),false)
})

test('real sealed future sources include raw mirror/renderQA from absent to captured; no artificial authority',async t=>{
 const f=await prepareFutureFridayCardFixture(t)
 const moduleAt=name=>import(pathToFileURL(path.join(f.root,'tools',name)).href)
 const local=await moduleAt('run-podcast-card-job.mjs'),lane=await moduleAt('lib/research-card-lane.mjs')
 lane.bindResearchCardOwner(f.root,f.episode)
 const directory=lane.resolveFridayCardLifecycle(f.root,f.episode).directory,baseline=`${directory}/equivalence-source-baseline.json`,qa='ep60/下週族群風向/render-qa.json'
 f.write(`${directory}/equivalence-mode.json`,{schema_version:'friday-equivalence-mode/v1',episode:f.episode,evidence_mode:'deterministic-equivalence-v1',selected_at:f.now.toISOString()})
 const before=local.fridayCarouselReviewSourceSnapshot(f.root,f.episode)
 assert.equal(before[baseline],null);assert.equal(before[qa],null)
 await f.prepareDraft()
 const after=local.fridayCarouselReviewSourceSnapshot(f.root,f.episode)
 assert.equal(after[qa],hash(fs.readFileSync(path.join(f.root,qa))))
 f.write('synthetic-clock.mjs',`const D=Date;globalThis.Date=class extends D{constructor(...a){super(...(a.length?a:['2026-10-23T16:31:00Z']))}static now(){return new D('2026-10-23T16:31:00Z').getTime()}}`)
 const recorded=spawnSync(process.execPath,[path.join(f.root,'tools/check-card-source-alignment.mjs'),f.episode,'--record','--research-role','friday_carousel'],{cwd:f.root,env:{...process.env,NODE_OPTIONS:`--import=${pathToFileURL(path.join(f.root,'synthetic-clock.mjs')).href}`},encoding:'utf8'})
 assert.equal(recorded.status,0,(recorded.stdout??'')+(recorded.stderr??''))
 const archiveApi=await moduleAt('lib/friday-signed-draft.mjs')
 const captured=archiveApi.captureFridayDraftArchive({root:f.root,episodeArg:f.episode,now:f.now})
 assert.deepEqual(captured.payload.source_sha256,local.fridayCarouselReviewSourceSnapshot(f.root,f.episode))
 assert.equal(captured.payload.source_sha256[baseline],hash(fs.readFileSync(path.join(f.root,baseline))))
 assert.equal(captured.payload.images.length,8)
 assert.equal(fs.existsSync(path.join(f.root,captured.archive_root,'capture.json')),true)
 const originals=['payload.json','capture.json'].map(name=>fs.readFileSync(path.join(f.root,captured.archive_root,name)))
 archiveApi.captureFridayDraftArchive({root:f.root,episodeArg:f.episode,now:new Date(f.now.getTime()+1000)})
 assert.deepEqual(originals,['payload.json','capture.json'].map(name=>fs.readFileSync(path.join(f.root,captured.archive_root,name))))
 f.write(`${directory}/latest.json`,{episode:f.episode,status:'RESEARCH_CARD_SCOPE_VERIFIED',review_protocol:'friday-single-draft/v2',review_paths:[],model_usage_history:[]})
 const methods=['spawn','spawnSync','exec','execSync','execFile','execFileSync','fork'],saved=Object.fromEntries(methods.map(name=>[name,childProcess[name]]))
 let childCalls=0,readonly
 for(const name of methods)childProcess[name]=()=>{childCalls++;throw Error('READONLY_CHILD_FORBIDDEN')}
 syncBuiltinESMExports()
 try{readonly=await local.inspectFridayCardScope({podcastDir:f.root,episodeArg:f.episode,role:'friday_carousel',now:f.now,runner:async()=>assert.fail('incomplete V2 check spawned child')})}
 finally{Object.assign(childProcess,saved);syncBuiltinESMExports()}
 assert.equal(childCalls,0)
 assert.equal(readonly.formal,false);assert.equal(readonly.reason,'carousel_complete_proof_unverified')

})

import {carouselAudienceForScope} from './lib/audience-tone-contract.mjs'
for(const rejectOriginal of [false,true])test(`issued carousel full pipeline ${rejectOriginal?'seals original REJECT pair':'preserves original pair and rejects signed evidence drift'}`, {timeout:240000},async t=>{
 const f=await prepareFutureFridayCardFixture(t,{q1:'issued'})
 const local=await import(pathToFileURL(path.join(f.root,'tools/run-podcast-card-job.mjs')).href)
 const calls=[],cli=[],scope='下週族群風向',directory=`data/research-card-jobs/${f.episode}`
 const latest=()=>JSON.parse(fs.readFileSync(path.join(f.root,directory,'latest.json')))
 f.write('synthetic-clock.mjs',`const D=Date;globalThis.Date=class extends D{constructor(...a){super(...(a.length?a:['2026-10-23T10:31:00Z']))}static now(){return new D('2026-10-23T10:31:00Z').getTime()}}`)
 const transaction=fs.readFileSync(path.join(f.root,'ep60/cowork/author-transaction.json'))
 const runner=async(file,args,options)=>{
  const tool=path.basename(args[0]??''),prompt=tool.startsWith('launch-')?fs.readFileSync(args.at(-1),'utf8'):''
  if(tool.startsWith('launch-')){
   if(prompt.includes('這次只有產製')){
    calls.push('production');await f.prepareDraft({env:options.env})
    assert.ok(fs.existsSync(path.join(f.root,'ep60/card-qa.config.json')), 'the real renderer supplies native policy; the model mock must not mutate QA')
    fs.appendFileSync(options.log,rejectOriginal?JSON.stringify({type:'result',usage:{input_tokens:11,output_tokens:7},total_cost_usd:0.02})+'\n':'SYNTHETIC production, no acceptance\n'+syntheticUsage('claude'));return {code:0,group_gone:true}
   }
   const provider=tool==='launch-claude.sh'?'claude':'codex';calls.push(provider)
   const verdict=rejectOriginal&&provider==='claude'?'REJECT':'ACCEPT'
   const state=latest(),payload=state.draft_archive.payload,nonce=/CARD_REVIEW_RUN_NONCE: ([a-f0-9]{32})/u.exec(prompt)?.[1];assert.ok(nonce)
   const briefRaw=fs.readFileSync(path.join(f.root,'ep60/audience-brief.json')),brief=JSON.parse(briefRaw),aud=carouselAudienceForScope(brief,scope)
   const audience={brief_sha256:hash(briefRaw),audience_version:brief.audience_version,primary_entry_state:brief.primary_entry_state,scope,audience_binding:aud.audience_binding,named_subject:aud.named_subject,current_conflict:aud.current_conflict,stock_or_financial_payoff:aud.stock_or_financial_payoff,next_public_checkpoint:aud.next_public_checkpoint,canonical_refs:brief.canonical_refs}
   const methods=JSON.parse(fs.readFileSync(path.join(f.root,'ep60/cowork/method-snapshots/manifest.json')))
   const items=Object.fromEntries(['CARD-COPY-04','CARD-COPY-05','CARD-ILLO-02','CARD-PROC-01','CARD-PROC-02','CARD-COVER-02','CARD-AUD-01'].map(key=>[key,{status:'pass',note:`SYNTHETIC ${provider} own ${key} finding; no real human review`}]))
   items['CARD-COVER-02']={status:'pass',note:'主標：合成消息之後\n具體錨點：本集研究原件\n觀眾問題：價格能否接上\n淘汰平淡候選：資料目錄；沒有衝突'}
   const findings={schema_version:'friday-human-findings/v1',provider,draft_evidence_sha256:state.draft_evidence_sha256,cards:payload.images.filter(row=>row.view===1080).map(row=>({path:row.path,content:`SYNTHETIC ${provider} content finding`,numbers:`SYNTHETIC ${provider} per-number finding`,view_1080:'SYNTHETIC image review fixture',view_240:'SYNTHETIC image review fixture'})),process:{reviewers:[provider],audited:[...methods.inputs.filter(row=>['audience_and_tone','voice_profile','card_format_system'].includes(row.role)).map(row=>row.snapshot_path),'ep60/audience-brief.json'],audience,items}}
   const raw=JSON.stringify(findings,null,2)+'\n'
   f.write(`${directory}/${provider}-findings-1.json`,raw)
   f.write(`${directory}/${provider}-review-1.md`,`SYNTHETIC wrapper fixture; no real model or human review.\nREVIEWER: ${provider==='claude'?'Claude':'Codex'}\nCARD_REVIEW_VERDICT: ${verdict}\nCARD_SUBJECT_SHA256: ${payload.subject}\nCARD_SOURCE_SHA256: ${payload.source_digest}\nCARD_DRAFT_PROJECTION_SHA256: ${payload.draft_projection_digest}\nCARD_DRAFT_EVIDENCE_SHA256: ${state.draft_evidence_sha256}\nCARD_HUMAN_FINDINGS_SHA256: ${hash(raw)}\nCARD_REVIEW_RUN_NONCE: ${nonce}\n`)
   fs.appendFileSync(options.log,rejectOriginal?(provider==='claude'?JSON.stringify({type:'result',usage:{input_tokens:11,output_tokens:7},total_cost_usd:0.02})+'\n':'tokens used\n123\n'):`SYNTHETIC ${provider} launcher original bytes\n`+syntheticUsage(provider));return {code:0,group_gone:true}
  }
  cli.push({tool,args:args.slice(1)})
  const r=spawnSync(file,args,{cwd:options.cwd,env:{...options.env,NODE_OPTIONS:`${options.env?.NODE_OPTIONS??''} --import=${pathToFileURL(path.join(f.root,'synthetic-clock.mjs')).href}`.trim()},encoding:'utf8',timeout:110000})
  fs.appendFileSync(options.log,(r.stdout??'')+(r.stderr??''));return {code:r.status??1,group_gone:true}
 }
 const options={podcastDir:f.root,workspaceRoot:f.root,episodeArg:f.episode,role:'friday_carousel',now:f.now,clock:()=>f.now,runner,diskSpace:()=>({ok:true}),producerBusy:()=>false}
 try{
  const result=await local.runFridayCardScope(options)
  t.diagnostic(JSON.stringify({status:result.status,reason:result.reason,errors:result.input_errors,changed:result.changed,calls,cli,steps:result.steps}))
  assert.deepEqual(calls,['production','claude','codex'])
  if(rejectOriginal){
   assert.equal(result.formal,false)
   assert.equal(result.status,'REVIEW_REQUIRED');assert.equal(result.reason,'friday_original_pair_rejected')
   const pairPath=path.join(f.root,`${directory}/review-pairs/attempt-1.json`)
   assert.equal(fs.existsSync(pairPath),true,'original carousel REJECT must be sealed before return')
   const pairRaw=fs.readFileSync(pairPath);assert.equal(JSON.parse(pairRaw).repair_eligible,false)
   const before=latest(),originals=Object.fromEntries(before.draft_review_paths.flatMap(rel=>[rel,before.draft_review_provenance[rel].findings_path,`${directory}/${before.draft_review_provenance[rel].provider}-review-launcher-1.log`]).map(rel=>[rel,fs.readFileSync(path.join(f.root,rel))]))
   const again=await local.runFridayCardScope(options)
   assert.equal(again.formal,false);assert.equal(again.reason,'friday_original_pair_rejected')
   assert.deepEqual(fs.readFileSync(pairPath),pairRaw)
   for(const [rel,raw]of Object.entries(originals))assert.deepEqual(fs.readFileSync(path.join(f.root,rel)),raw)
   const inspected=await local.inspectFridayCardScope(options)
   assert.equal(inspected.reason,'friday_original_pair_rejected');assert.equal(inspected.model_calls,0)
   const findingPath=before.draft_review_provenance[before.draft_review_paths[0]].findings_path,findingRaw=originals[findingPath]
   fs.appendFileSync(path.join(f.root,findingPath),'SYNTHETIC tamper')
   const drift=await local.inspectFridayCardScope(options)
   assert.equal(drift.formal,false);assert.equal(drift.reason,'friday_original_pair_unverified');assert.equal(drift.model_calls,0)
   assert.deepEqual(fs.readFileSync(pairPath),pairRaw)
   fs.writeFileSync(path.join(f.root,findingPath),findingRaw)
   assert.deepEqual(calls,['production','claude','codex'])
   assert.deepEqual(fs.readFileSync(path.join(f.root,'ep60/cowork/author-transaction.json')),transaction)
   return
  }
  assert.equal(result.status,'CARDS_VERIFIED')
  assert.equal(result.formal,true)
  assert.equal((await runner(process.execPath,[path.join(f.root,'tools/lib/friday-mechanical-release.mjs'),f.episode,'--root',f.root,'--check'],{cwd:f.root,env:process.env,log:path.join(f.root,directory,'full-check.log')})).code,0)
  assert.equal(result.steps.some(row=>/final-review|postattest/u.test(row.label)),false)
  assert.deepEqual(fs.readFileSync(path.join(f.root,'ep60/cowork/author-transaction.json')),transaction)
  let childCalls=0
  const methods=['spawn','spawnSync','exec','execSync','execFile','execFileSync','fork'],saved=Object.fromEntries(methods.map(name=>[name,childProcess[name]]))
  for(const name of methods)childProcess[name]=()=>{childCalls++;assert.fail(`readonly child ${name}`)}
  syncBuiltinESMExports()
  try{assert.equal((await local.inspectFridayCardScope(options)).formal,true)}finally{Object.assign(childProcess,saved);syncBuiltinESMExports()}
  assert.equal(childCalls,0)
  assert.equal((await local.runFridayCardScope(options)).formal,true)
  const state=latest(),review=state.draft_review_paths[0],proof=state.draft_review_provenance[review]
  const targets=[review,proof.findings_path,`${directory}/${proof.provider}-review-launcher-1.log`,state.draft_archive.payload.images.find(row=>row.view===240).path,'ep60/card-qa.config.json','ep60/cowork/method-snapshots/manifest.json']
  for(const rel of targets){
   const target=path.join(f.root,rel),original=fs.readFileSync(target)
   try{
    if(rel==='ep60/card-qa.config.json'){const qa=JSON.parse(original);qa.scopes.friday_carousel.allowed_canvas=[[720,720]];fs.writeFileSync(target,JSON.stringify(qa,null,2)+'\n')}
    else fs.appendFileSync(target,'SYNTHETIC drift')
    assert.equal((await local.inspectFridayCardScope(options)).formal,false,rel)
   }finally{fs.writeFileSync(target,original)}
   assert.equal((await local.inspectFridayCardScope(options)).formal,true,rel)
  }
  assert.deepEqual(calls,['production','claude','codex'])
 }finally{
  if(process.env.FRIDAY_CAROUSEL_EVIDENCE){
   const dest=process.env.FRIDAY_CAROUSEL_EVIDENCE;fs.mkdirSync(dest,{recursive:true})
   fs.cpSync(f.root,path.join(dest,'root'),{recursive:true,filter:name=>path.basename(name)!=='node_modules'})
   fs.writeFileSync(path.join(dest,'calls.json'),JSON.stringify({calls,cli},null,2)+'\n')
  }
 }
})

// R4: companion expenditure is independent; legacy carousel history cannot select V2.
test('R4 companion history never counts as carousel paid history',t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'carousel-companion-history-'))
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}))
 const dir=path.join(root,'data/friday-card-scopes/ep66/weekly_taiwan_watch')
 fs.mkdirSync(dir,{recursive:true})
 fs.writeFileSync(path.join(dir,'latest.json'),JSON.stringify({attempts:1,model_usage_history:[{label:'claude-card-production'}]}))
 assert.deepEqual(core.fridayCarouselPaidHistory(root,'ep66'),[])
})
for(const mode of ['fresh','mode','legacy','legacy-mode','missing-mode','v2-other-history','v2-orphan-review','v2-attempt-no-receipt'])test(`R4 future carousel admission ${mode}`,async t=>{
 const f=await prepareFutureFridayCardFixture(t,{q1:'issued'}),dir=`data/research-card-jobs/${f.episode}`,calls=[]
 ;(await import(pathToFileURL(path.join(f.root,'tools/lib/research-card-lane.mjs')).href)).bindResearchCardOwner(f.root,f.episode)
 f.write(`data/friday-card-scopes/${f.episode}/weekly_taiwan_watch/latest.json`,{attempts:1,model_usage_history:[{label:'claude-card-production'}]})
 if(mode.includes('legacy'))f.write(`${dir}/latest.json`,{attempts:1,review_protocol:'legacy-v1',model_usage_history:[{label:'claude-card-production',attempt:1}]})
 if(mode==='missing-mode')f.write(`${dir}/latest.json`,{attempts:1,review_protocol:'friday-single-draft/v2',model_usage_history:[{label:'claude-card-production',attempt:1}]})
 if(mode.startsWith('v2-')){
  f.write(`${dir}/latest.json`,{attempts:mode==='v2-attempt-no-receipt'?1:0,review_protocol:'friday-single-draft/v2',model_usage_history:[]})
  if(mode==='v2-other-history')f.write(`data/card-jobs/${f.episode}/latest.json`,{attempts:1,model_usage_history:[{label:'claude-card-production'}]})
  if(mode==='v2-orphan-review')f.write(`${dir}/claude-review-1.md`,'SYNTHETIC orphan original')
 }
 if(['mode','legacy-mode'].includes(mode)||mode.startsWith('v2-'))f.write(`${dir}/equivalence-mode.json`,{schema_version:'friday-equivalence-mode/v1',episode:f.episode,evidence_mode:'deterministic-equivalence-v1',selected_at:f.now.toISOString()})
 const local=await import(pathToFileURL(path.join(f.root,'tools/run-podcast-card-job.mjs')).href)
 const result=await local.runFridayCardScope({podcastDir:f.root,workspaceRoot:f.root,episodeArg:f.episode,role:'friday_carousel',now:f.now,clock:()=>f.now,producerBusy:()=>false,diskSpace:()=>({ok:true}),runner:async(file,args,o)=>{
  const tool=path.basename(args[0]??'');if(tool.startsWith('launch-'))calls.push(tool)
  fs.appendFileSync(o.log,'SYNTHETIC admission launcher failed; no external model\n');return {code:tool.startsWith('launch-')?127:0,group_gone:true}
 }})
 t.diagnostic(JSON.stringify({mode,status:result.status,reason:result.reason,protocol:result.review_protocol,calls}))
 if(['fresh','mode'].includes(mode)){assert.equal(result.review_protocol,'friday-single-draft/v2');assert.deepEqual(calls,['launch-claude.sh'])}
 else {assert.equal(result.status,'INPUT_BLOCKED');assert.equal(calls.length,0)}
})
