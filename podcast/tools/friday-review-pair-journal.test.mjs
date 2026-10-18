import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { pathToFileURL } from 'node:url'
test('terminal pair journal has real seal/read exports (first RED)', async()=>{
 const file=new URL('./lib/friday-review-pair-journal.mjs',import.meta.url)
 assert.ok(fs.existsSync(file),'missing terminal pair journal module; original REJECT pair has no durable terminal')
 const api=await import(pathToFileURL(file.pathname))
 assert.equal(typeof api.sealFridayReviewPair,'function')
 assert.equal(typeof api.readFridayReviewPair,'function')
})
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import { parseModelUsage } from './lib/model-usage.mjs'
import { fridayRoleQaBindingSha } from './lib/friday-source-bindings.mjs'
const hash=raw=>crypto.createHash('sha256').update(raw).digest('hex')
const digest=value=>hash(JSON.stringify(value))
const encoded=value=>Buffer.from(JSON.stringify(value,null,2)+'\n')
const api=()=>import('./lib/friday-review-pair-journal.mjs')
// Every byte below is synthetic. No model, Chrome, real content or paid launch.
function fixture(t,role='weekly_taiwan_watch',verdicts=['REJECT','ACCEPT']) {
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'friday-pair-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}))
 const episode='ep66',carousel=role==='friday_carousel',directory=carousel?`data/research-card-jobs/${episode}`:`data/friday-card-scopes/${episode}/${role}`
 const put=(rel,value)=>{const raw=Buffer.isBuffer(value)?value:typeof value==='string'?Buffer.from(value):encoded(value);fs.mkdirSync(path.dirname(path.join(root,rel)),{recursive:true});fs.writeFileSync(path.join(root,rel),raw);return {path:rel,sha256:hash(raw),bytes:raw.length}}
 if(carousel)put(`${directory}/owner.json`,{schema_version:'research-card-owner/v1',episode,role,lane:'research-card'})
 const sourceSha256={[`${episode}/source.json`]:put(`${episode}/source.json`,{note:'SYNTHETIC immutable research'}).sha256,[`${episode}/absent.json`]:null}
 const qa={scopes:{[role]:{threshold:1},weekly_event_review:{threshold:2}}}
 put(`${episode}/card-qa.config.json`,qa)
 const outputSha256={'card.png':put(`${episode}/card.png`,'SYNTHETIC image bytes').sha256,'card-qa.config.json':fridayRoleQaBindingSha({episode,name:`${episode}/card-qa.config.json`,role,bytes:encoded(qa)})}
 let candidate,candidatePath,subject,candidateRef
 if(carousel){
  const archiveRaw=Buffer.from('SYNTHETIC image bytes'),fileRef={path:`${episode}/card.png`,sha256:hash(archiveRaw),bytes:archiveRaw.length}
  const files=Object.fromEntries([...Object.keys(sourceSha256).filter(k=>sourceSha256[k]!==null),...Object.keys(outputSha256).map(k=>`${episode}/${k}`)].map(k=>{const raw=fs.readFileSync(path.join(root,k));return [k,{path:k,sha256:hash(raw),bytes:raw.length}]}))
  candidate={schema_version:'friday-signed-draft-evidence/v2',evidence_mode:'deterministic-equivalence-v1',authority:{episode,air_date:'2026-10-23',slot_type:'fri',role,scope:'research',lane:'research-card',policy_id:'deterministic-equivalence-v1'},paths:{},files,images:[{...fileRef,width:1080,height:1080,view:1080}],subject:digest(outputSha256),source_sha256:sourceSha256,source_digest:digest(sourceSha256),output_sha256:outputSha256,draft_projection:{a:hash('projection')},draft_projection_digest:digest({a:hash('projection')})}
  candidatePath=`${directory}/signed-draft/${hash(encoded(candidate))}/payload.json`;candidateRef=put(candidatePath,candidate);subject=candidate.subject
  for(const [name]of Object.entries(files))put(`${path.posix.dirname(candidatePath)}/${name}`,fs.readFileSync(path.join(root,name)))
  put(`${path.posix.dirname(candidatePath)}/capture.json`,{schema_version:'friday-equivalence-capture/v1',episode,payload_sha256:candidateRef.sha256,captured_at:'2026-10-23T10:00:00.000Z'})
 }else{
  const inputs={feed:Buffer.from('SYNTHETIC feed'),calendar:Buffer.from('SYNTHETIC calendar'),editorial:Buffer.from('SYNTHETIC editorial')}
  const sources=Object.fromEntries(Object.entries(inputs).map(([k,b])=>[k,hash(b)])),sourceDigest=digest({episode,air_date:'2026-10-23',role,source_sha256:sources}),dir=`${directory}/candidates/${sourceDigest}`
  const outputs={}
  for(const [k,name]of [['feed','calendar-feed.json'],['calendar','calendar.json'],['editorial','editorial.json']]){const r=put(`${dir}/inputs/${name}`,inputs[k]);outputs[`inputs/${name}`]={sha256:r.sha256,bytes:r.bytes}}
  const image=put(`${dir}/card.png`,'SYNTHETIC candidate pixels');outputs['card.png']={sha256:image.sha256,bytes:image.bytes}
  candidate={schema_version:'friday-companion-review-candidate/v1',episode,air_date:'2026-10-23',role,formal:false,review_status:'pending',created_at:'2026-10-23T10:00:00.000Z',source_digest:sourceDigest,source_sha256:sources,outputs}
  candidatePath=`${dir}/candidate-manifest.json`;candidateRef=put(candidatePath,candidate);subject=candidateRef.sha256
 }
 const reviewPaths=[],reviewProvenance={},usageHistory=[]
 const launch=provider=>provider==='claude'?JSON.stringify({type:'result',usage:{input_tokens:11,output_tokens:7},total_cost_usd:0.02})+'\n':'tokens used\n123\n'
 for(const label of ['claude-card-production','claude-card-review','codex-card-review']){const provider=label.startsWith('claude')?'claude':'codex',raw=launch(provider);usageHistory.push({attempt:1,label,duration_ms:100,usage:parseModelUsage(raw,provider),usage_status:'recorded',code:0,group_gone:true,log_offset_start:0,log_offset_end:Buffer.byteLength(raw),log_truncated:false})}
 for(const [i,provider]of ['claude','codex'].entries()){
  const findings={schema_version:carousel?'friday-human-findings/v1':'friday-companion-human-findings/v1',provider,[carousel?'draft_evidence_sha256':'candidate_manifest_sha256']:candidateRef.sha256,cards:[{path:carousel?`${episode}/card.png`:'card.png',content:'SYNTHETIC reject or accept content',numbers:'SYNTHETIC numbers',view_1080:'SYNTHETIC view',view_240:'SYNTHETIC thumb'}],process:{reviewers:[provider],audited:[`${episode}/source.json`],items:{check:{status:verdicts[i]==='REJECT'?'fail':'pass',note:'SYNTHETIC observation'}},audience:{scope:role}}}
  const findingsRef=put(`${directory}/${provider}-findings-1.json`,findings),launcher=put(`${directory}/${provider}-review-launcher-1.log`,launch(provider)),nonce=String(i+1).repeat(32)
  const signatures={REVIEWER:provider==='claude'?'Claude':'Codex',CARD_REVIEW_VERDICT:verdicts[i],CARD_SUBJECT_SHA256:subject,CARD_SOURCE_SHA256:digest(sourceSha256),...(carousel?{CARD_DRAFT_PROJECTION_SHA256:candidate.draft_projection_digest,CARD_DRAFT_EVIDENCE_SHA256:candidateRef.sha256}:{CARD_CANDIDATE_SOURCE_SHA256:candidate.source_digest,CARD_RENDER_SCOPE_SHA256:digest(outputSha256)}),CARD_HUMAN_FINDINGS_SHA256:findingsRef.sha256,CARD_REVIEW_RUN_NONCE:nonce}
  const review=put(`${directory}/${provider}-review-1.md`,'SYNTHETIC ONLY\n'+Object.entries(signatures).map(([k,v])=>`${k}: ${v}`).join('\n')+'\nCARD_DEFECT: free prose grants no repair\n');reviewPaths.push(review.path)
  reviewProvenance[review.path]={provider,nonce,launcher_code:0,review_sha256:review.sha256,launcher_sha256:launcher.sha256,findings_path:findingsRef.path,findings_sha256:findingsRef.sha256,started_at:'2026-10-23T10:01:00.000Z',finished_at:'2026-10-23T10:02:00.000Z',[carousel?'candidate_evidence_sha256':'candidate_manifest_sha256']:candidateRef.sha256,...(carousel?{}:{group_gone:true,launcher_path:launcher.path})}
 }
 return {root,directory,put,options:{root,episode,role,attempt:1,subject,sourceSha256,outputSha256,candidateRef,reviewPaths,reviewProvenance,usageHistory,pendingModelLaunch:null,activeChild:null,usageHistoryIncomplete:false,now:new Date('2026-10-23T10:03:00.000Z')}}
}
for(const role of ['friday_carousel','weekly_taiwan_watch','weekly_event_review'])for(const verdicts of [['REJECT','ACCEPT'],['ACCEPT','REJECT'],['REJECT','REJECT'],['ACCEPT','ACCEPT']])test(`${role} terminal ${verdicts.join('/')} and exact reentry`,async t=>{
 const f=fixture(t,role,verdicts),a=await api(),sealed=a.sealFridayReviewPair(f.options)
 assert.equal(sealed.status,'TERMINAL');assert.equal(sealed.repair_eligible,false);assert.equal(sealed.formal,false);assert.deepEqual(sealed.reviews.map(x=>x.verdict),verdicts)
 const file=path.join(f.root,sealed.journal_ref.path),before=fs.statSync(file)
 const read=a.readFridayReviewPair({...f.options,now:new Date('2026-10-23T11:00:00Z')});assert.deepEqual(read,sealed)
 assert.deepEqual(a.sealFridayReviewPair(f.options),sealed);assert.equal(fs.statSync(file).mtimeMs,before.mtimeMs);assert.equal(fs.statSync(file).ino,before.ino)
})
const mutations={
 'missing findings original':(o,f)=>fs.unlinkSync(path.join(f.root,o.reviewProvenance[o.reviewPaths[0]].findings_path)),
 'review nonce mismatch signed':(o,f)=>{const p=o.reviewPaths[0],raw=fs.readFileSync(path.join(f.root,p),'utf8').replace(/CARD_REVIEW_RUN_NONCE: [a-f0-9]{32}/u,'CARD_REVIEW_RUN_NONCE: '+ 'f'.repeat(32));o.reviewProvenance[p].review_sha256=f.put(p,raw).sha256},
 'nonfinite usage':o=>{o.usageHistory[0].usage.input_tokens=Infinity},
 'wrong attempt':o=>{o.usageHistory[1].attempt=2},
 'unknown label':o=>{o.usageHistory[1].label='unidentified-paid-call'},
 'missing original reviewer signature':(o,f)=>{const p=o.reviewPaths[0],raw=fs.readFileSync(path.join(f.root,p),'utf8').replace(/^REVIEWER:.*\n/mu,'');o.reviewProvenance[p].review_sha256=f.put(p,raw).sha256},
 'provider swap':o=>{o.reviewProvenance[o.reviewPaths[0]].provider='codex'},
 'same nonce':o=>{o.reviewProvenance[o.reviewPaths[1]].nonce=o.reviewProvenance[o.reviewPaths[0]].nonce},
 'nonzero launch':o=>{o.reviewProvenance[o.reviewPaths[0]].launcher_code=127},
 'child not gone':o=>{o.usageHistory[1].group_gone=false},
 'unknown usage':o=>{o.usageHistory[1].usage_status='missing_receipt'},
 'usage forged':o=>{o.usageHistory[1].usage.output_tokens=999},
 'duplicate call':o=>{o.usageHistory.push(structuredClone(o.usageHistory[1]))},
 'history incomplete':o=>{o.usageHistoryIncomplete=true},
 'pending launch':o=>{o.pendingModelLaunch={label:'codex-card-review'}},
 'active child':o=>{o.activeChild={pid:1}},
 'missing state':o=>{delete o.activeChild},
 'wrong subject domain':o=>{o.subject=digest(o.sourceSha256)},
 'wrong role':o=>{o.role=o.role==='friday_carousel'?'weekly_taiwan_watch':'friday_carousel'},
 'wrong episode':o=>{o.episode='ep68'},
 'unknown option':o=>{o.approved=true},
 'unknown proof':o=>{o.reviewProvenance[o.reviewPaths[0]].approved=true},
 'traversal candidate':o=>{o.candidateRef.path='../payload.json'},
 'mutable candidate':o=>{o.candidateRef.path='latest.json'},
 'source drift':(o,f)=>f.put('ep66/source.json',{tampered:true}),
 'output drift':(o,f)=>f.put('ep66/card.png','changed'),
 'review tamper':(o,f)=>f.put(o.reviewPaths[0],'changed'),
 'findings tamper':(o,f)=>f.put(o.reviewProvenance[o.reviewPaths[0]].findings_path,{bad:true}),
 'launcher tamper':(o,f)=>f.put(`${f.directory}/claude-review-launcher-1.log`,'changed'),
 'duplicate signature':(o,f)=>{const p=o.reviewPaths[0],raw=fs.readFileSync(path.join(f.root,p),'utf8')+'REVIEWER: Claude\n';o.reviewProvenance[p].review_sha256=f.put(p,raw).sha256},
 'wrong findings provider signed':(o,f)=>{const p=o.reviewPaths[0],proof=o.reviewProvenance[p],findings=JSON.parse(fs.readFileSync(path.join(f.root,proof.findings_path)));findings.provider='codex';const r=f.put(proof.findings_path,findings),text=fs.readFileSync(path.join(f.root,p),'utf8').replace(proof.findings_sha256,r.sha256);proof.findings_sha256=r.sha256;proof.review_sha256=f.put(p,text).sha256},
 'symlink review':(o,f)=>{const p=path.join(f.root,o.reviewPaths[0]);fs.renameSync(p,p+'.original');fs.symlinkSync(p+'.original',p)},
 'hardlink review':(o,f)=>{const p=path.join(f.root,o.reviewPaths[0]);fs.linkSync(p,p+'.alias')},
 'parent symlink':(o,f)=>{const p=path.join(f.root,f.directory);fs.renameSync(p,p+'.original');fs.symlinkSync(p+'.original',p)},
}
for(const role of ['friday_carousel','weekly_taiwan_watch','weekly_event_review'])for(const [name,mutate]of Object.entries(mutations))test(`${role} refuses ${name}`,async t=>{
 const f=fixture(t,role),a=await api();mutate(f.options,f);assert.throws(()=>a.sealFridayReviewPair(f.options));assert.equal(fs.existsSync(path.join(f.root,f.directory,'review-pairs/attempt-1.json')),false)
})
for(const role of ['friday_carousel','weekly_taiwan_watch','weekly_event_review'])test(`${role} sealed evidence cannot rebind or be replaced`,async t=>{
 const f=fixture(t,role),a=await api(),j=a.sealFridayReviewPair(f.options),file=path.join(f.root,j.journal_ref.path),before=fs.readFileSync(file)
 const changed={...f.options,attempt:2};assert.throws(()=>a.readFridayReviewPair(changed))
 f.put(f.options.reviewPaths[0],'postseal tamper');assert.throws(()=>a.readFridayReviewPair(f.options));assert.throws(()=>a.sealFridayReviewPair(f.options));assert.deepEqual(fs.readFileSync(file),before)
})
for(const role of ['friday_carousel','weekly_taiwan_watch'])test(`${role} peer QA change retains scope identity; own QA change blocks`,async t=>{
 const f=fixture(t,role),a=await api(),j=a.sealFridayReviewPair(f.options)
 const qa=JSON.parse(fs.readFileSync(path.join(f.root,'ep66/card-qa.config.json')));qa.scopes.weekly_event_review.threshold=9;f.put('ep66/card-qa.config.json',qa)
 assert.deepEqual(a.readFridayReviewPair(f.options),j)
 qa.scopes[role].threshold=8;f.put('ep66/card-qa.config.json',qa);assert.throws(()=>a.readFridayReviewPair(f.options))
})
test('writeonce collision preserves original journal bytes',async t=>{
 const f=fixture(t),a=await api(),rel=`${f.directory}/review-pairs/attempt-1.json`;f.put(rel,{forged:'existing'});const before=fs.readFileSync(path.join(f.root,rel));assert.throws(()=>a.sealFridayReviewPair(f.options));assert.deepEqual(fs.readFileSync(path.join(f.root,rel)),before)
})
for(const role of ['friday_carousel','weekly_taiwan_watch','weekly_event_review'])test(`${role} sealed journal aliases and bytes are refused`,async t=>{
 const f=fixture(t,role),a=await api(),j=a.sealFridayReviewPair(f.options),file=path.join(f.root,j.journal_ref.path)
 fs.linkSync(file,file+'.alias');assert.throws(()=>a.readFridayReviewPair(f.options));fs.unlinkSync(file+'.alias')
 fs.writeFileSync(file,JSON.stringify({...j,status:'ACCEPTED'}));assert.throws(()=>a.readFridayReviewPair(f.options))
})
test('logical registry binding is used instead of a raw SHA',async t=>{
 const f=fixture(t),a=await api(),o=f.options,registry={active_episode:'ep66',episodes:{ep66:{slot_type:'fri',air_date:'2026-10-23',status:'in_production'}}}
 const {fridaySourceBindingSha}=await import('./lib/friday-source-bindings.mjs')
 const raw=encoded(registry);f.put('episode-registry.json',raw);o.sourceSha256['episode-registry.json']=fridaySourceBindingSha({root:f.root,episode:'ep66',name:'episode-registry.json',bytes:raw})
 // Resign the synthetic original source digest before sealing.
 for(const p of o.reviewPaths){const proof=o.reviewProvenance[p],text=fs.readFileSync(path.join(f.root,p),'utf8').replace(/CARD_SOURCE_SHA256: [a-f0-9]{64}/u,`CARD_SOURCE_SHA256: ${digest(o.sourceSha256)}`);proof.review_sha256=f.put(p,text).sha256}
 const j=a.sealFridayReviewPair(o);registry.active_episode='ep68';registry.episodes.ep68={slot_type:'fri',air_date:'2026-10-30'};f.put('episode-registry.json',registry)
 assert.deepEqual(a.readFridayReviewPair(o),j)
 registry.episodes.ep66.air_date='2026-10-30';f.put('episode-registry.json',registry);assert.throws(()=>a.readFridayReviewPair(o))
})
