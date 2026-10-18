// Synthetic wrapper accounting; no real provider call or human acceptance.
const syntheticUsage=provider=>provider==='claude'?JSON.stringify({type:'result',usage:{input_tokens:11,output_tokens:7},total_cost_usd:0.02})+'\n':'tokens used\n123\n'
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import {spawnSync} from 'node:child_process'
import {pathToFileURL} from 'node:url'
import {prepareFutureFridayCardFixture} from './testlib/friday-future-authority-fixture.mjs'
import {carouselAudienceForScope} from './lib/audience-tone-contract.mjs'
const hash=b=>crypto.createHash('sha256').update(b).digest('hex')
for(const outcome of ['capture','nonzero','unknown','live'])test(`R4 carousel recovery ${outcome}`,{timeout:240000},async t=>{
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
   fs.appendFileSync(options.log,`SYNTHETIC ${provider} launcher original bytes\n`+syntheticUsage(provider));return provider==='claude'&&outcome!=='capture'?{code:outcome==='nonzero'?127:outcome==='unknown'?null:0,group_gone:outcome==='live'?false:true,pid:12345,pgid:12345}:{code:0,group_gone:true}
  }
  cli.push({tool,args:args.slice(1)})
  const r=spawnSync(file,args,{cwd:options.cwd,env:{...options.env,NODE_OPTIONS:`${options.env?.NODE_OPTIONS??''} --import=${pathToFileURL(path.join(f.root,'synthetic-clock.mjs')).href}`.trim()},encoding:'utf8',timeout:110000})
  fs.appendFileSync(options.log,(r.stdout??'')+(r.stderr??''));return {code:r.status??1,group_gone:true}
 }
 const options={podcastDir:f.root,workspaceRoot:f.root,episodeArg:f.episode,role:'friday_carousel',now:f.now,clock:()=>f.now,runner,diskSpace:()=>({ok:true}),producerBusy:()=>false,groupAlive:()=>false}
 let interrupted=false
 const realSync=fs.fsyncSync
 if(outcome==='capture')t.mock.method(fs,'fsyncSync',fd=>{
  if(!interrupted&&fs.readlinkSync(`/proc/self/fd/${fd}`).includes(`/.friday-archive-${hash(Buffer.from('equivalence-source-baseline.json'))}-`)){interrupted=true;throw Error('SYNTHETIC crash after baseline bytes')}
  return realSync(fd)
 })
 const first=await local.runFridayCardScope(options)
 t.diagnostic(JSON.stringify({first:first.status,reason:first.reason,calls}))
 assert.equal(first.formal,false)
 if(outcome==='capture'){
  assert.equal(interrupted,true,JSON.stringify({reason:first.reason,errors:first.input_errors}))
  const receipt=path.join(f.root,'ep60/下週族群風向/render-qa.json'),original=fs.readFileSync(receipt)
  fs.appendFileSync(receipt,'\n')
  const drift=await local.runFridayCardScope(options)
  assert.equal(drift.formal,false)
  assert.equal(drift.draft_archive,undefined,'capture retry must preserve the production source pin')
  assert.deepEqual(calls,['production'])
  fs.writeFileSync(receipt,original)
 }
 const second=await local.runFridayCardScope(options)
 t.diagnostic(JSON.stringify({second:second.status,reason:second.reason,errors:second.input_errors,calls}))
 if(outcome==='capture'){
  assert.equal(interrupted,true)
  assert.ok(second.draft_archive,'valid interrupted baseline must resume deterministic capture')
  assert.equal(second.status,'CARDS_VERIFIED',JSON.stringify(second.input_errors))
  assert.deepEqual(calls,['production','claude','codex'])
 }else assert.deepEqual(calls,['production','claude'])
 if(outcome!=='capture')assert.equal(second.formal,false)
 assert.deepEqual(fs.readFileSync(path.join(f.root,'ep60/cowork/author-transaction.json')),transaction)
 await local.runFridayCardScope(options)
 assert.deepEqual(calls,outcome==='capture'?['production','claude','codex']:['production','claude'])
})
