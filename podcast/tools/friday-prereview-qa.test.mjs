// Synthetic wrapper accounting; no real provider call or human acceptance.
const syntheticUsage=provider=>provider==='claude'?JSON.stringify({type:'result',usage:{input_tokens:11,output_tokens:7},total_cost_usd:0.02})+'\n':'tokens used\n123\n'
// SYNTHETIC authority/reviewer fixture; real production renderer and pre-review QA.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import * as core from './run-podcast-card-job.mjs'
import crypto from 'node:crypto'
import {pathToFileURL} from 'node:url'
import childProcess, {spawnSync} from 'node:child_process'
import {syncBuiltinESMExports} from 'node:module'
import {prepareFutureFridayCardFixture} from './testlib/friday-future-authority-fixture.mjs'
const hash=b=>crypto.createHash('sha256').update(b).digest('hex')
import {carouselAudienceForScope} from './lib/audience-tone-contract.mjs'
const progressingDateSource=(iso,wallStarted)=>`const NativeDate=Date;const epoch=NativeDate.parse(${JSON.stringify(iso)});const wallStarted=${wallStarted};globalThis.Date=class extends NativeDate{constructor(...args){super(...(args.length?args:[epoch+NativeDate.now()-wallStarted]))}static now(){return epoch+NativeDate.now()-wallStarted}}`
function useProgressingFixtureClock(t,now){
 t.mock.timers.reset()
 const NativeDate=Date,wallStarted=NativeDate.now(),epoch=now.getTime()
 globalThis.Date=class extends NativeDate{constructor(...args){super(...(args.length?args:[epoch+NativeDate.now()-wallStarted]))}static now(){return epoch+NativeDate.now()-wallStarted}}
 Object.setPrototypeOf(now,globalThis.Date.prototype)
 t.after(()=>{globalThis.Date=NativeDate})
 return progressingDateSource(now.toISOString(),wallStarted)
}
test('native production policy carousel full pipeline preserves original pair and rejects signed evidence drift', {timeout:240000},async t=>{
 const f=await prepareFutureFridayCardFixture(t,{q1:'issued'})
 const fixtureClockSource=useProgressingFixtureClock(t,f.now)
 const local=await import(pathToFileURL(path.join(f.root,'tools/run-podcast-card-job.mjs')).href)
 const calls=[],cli=[],scope='下週族群風向',directory=`data/research-card-jobs/${f.episode}`
 const latest=()=>JSON.parse(fs.readFileSync(path.join(f.root,directory,'latest.json')))
 f.write('synthetic-clock.mjs',fixtureClockSource)
 const transaction=fs.readFileSync(path.join(f.root,'ep60/cowork/author-transaction.json'))
 const runner=async(file,args,options)=>{
  const tool=path.basename(args[0]??''),prompt=tool.startsWith('launch-')?fs.readFileSync(args.at(-1),'utf8'):''
  if(tool.startsWith('launch-')){
   if(prompt.includes('這次只有產製')){
    calls.push('production');await f.prepareDraft({env:options.env})
    assert.ok(fs.existsSync(path.join(f.root,'ep60/card-qa.config.json')), 'production renderer must generate policy without model/testlib help')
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
   fs.appendFileSync(options.log,`SYNTHETIC ${provider} launcher original bytes\n`+syntheticUsage(provider));return {code:0,group_gone:true}
  }
  cli.push({tool,args:args.slice(1)})
  const r=spawnSync(file,args,{cwd:options.cwd,env:{...options.env,NODE_OPTIONS:`${options.env?.NODE_OPTIONS??''} --import=${pathToFileURL(path.join(f.root,'synthetic-clock.mjs')).href}`.trim()},encoding:'utf8',timeout:110000})
  fs.appendFileSync(options.log,(r.stdout??'')+(r.stderr??''))
  if(r.status!==0)t.diagnostic(JSON.stringify({failed_tool:tool,exit:r.status,stdout:r.stdout,stderr:r.stderr}))
  return {code:r.status??1,group_gone:true}
 }
 const options={podcastDir:f.root,workspaceRoot:f.root,episodeArg:f.episode,role:'friday_carousel',now:f.now,clock:()=>new Date(),runner,diskSpace:()=>({ok:true}),producerBusy:()=>false}
 try{
  const result=await local.runFridayCardScope(options)
  t.diagnostic(JSON.stringify({status:result.status,reason:result.reason,errors:result.input_errors,changed:result.changed,calls,cli,steps:result.steps}))
  assert.deepEqual(calls,['production','claude','codex'])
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
