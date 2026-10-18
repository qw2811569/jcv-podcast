import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { fridayPairFixture as basePairFixture } from './testlib/friday-pair-fixture.mjs'
import { sealFridayReviewPair as sealOriginalPair } from './lib/friday-review-pair-journal.mjs'
function fridayPairFixture(t,role='weekly_taiwan_watch',verdicts=['REJECT','ACCEPT']){
 const target=role==='friday_carousel'?{schema_version:1,ranking:[{name:'Original claim'}]}:{schema_version:'weekly-taiwan-watch-card-data/v3',series:role==='weekly_taiwan_watch'?'每週台股大小事':'大小事後來呢',cards:[{fact:'Original claim'}]}
 const f=basePairFixture(t,role,verdicts,{targetRaw:Buffer.from(JSON.stringify(target)),evidenceRaw:Buffer.from(JSON.stringify({claim:'Corrected claim'}))})
 f.defect.kind='json_text_mismatch/v1';f.defect.target.pointer=role==='friday_carousel'?'/ranking/0/name':'/cards/0/fact';f.defect.target.observed='Original claim';f.defect.evidence.pointer='/claim';f.defect.evidence.expected='Corrected claim';f.signedDefects('claude',[f.defect]);return f
}
const roles=['friday_carousel','weekly_taiwan_watch','weekly_event_review']
const api=async()=>{const a=await import('./lib/friday-repair-transaction.mjs');return Object.fromEntries(['reserveFridayRepair','consumeFridayRepair'].map(k=>[k,options=>a[k](options,{clock:()=>options.now})]))}
function sealFridayReviewPair(options){
 const pair=sealOriginalPair(options),directory=path.posix.dirname(path.posix.dirname(pair.journal_ref.path))
 const state={status:'REVIEW_REQUIRED',formal:false,attempts:options.attempt,review_protocol:pair.protocol,terminal_review_pair:pair.journal_ref,
 source_sha256:options.sourceSha256,candidate_output_sha256:options.outputSha256,draft_review_paths:options.reviewPaths,
 draft_review_provenance:options.reviewProvenance,model_usage_history:options.usageHistory,pending_model_launch:null,active_child:null,model_usage_history_incomplete:false,
 ...(options.role==='friday_carousel'?{draft_archive:{archive_root:path.posix.dirname(options.candidateRef.path),payload_ref:{...options.candidateRef,path:'payload.json'},payload:{subject:options.subject,output_sha256:options.outputSha256}}}:{candidate_manifest:options.candidateRef.path,candidate_manifest_sha256:options.candidateRef.sha256})}
 fs.writeFileSync(path.join(options.root,directory,'latest.json'),JSON.stringify(state,null,2)+'\n');return pair
}
for(const role of roles)test(`${role} one original rejection reserves once and consumes once`,async t=>{
 const f=fridayPairFixture(t,role),j=sealFridayReviewPair(f.options),before=fs.readFileSync(path.join(f.root,j.journal_ref.path))
 const a=await api(),r=a.reserveFridayRepair(f.options),again=a.reserveFridayRepair({...f.options,now:new Date('2026-10-23T10:04:00Z')})
 assert.equal(r.status,'REPAIR_RESERVED');assert.deepEqual(again,r);assert.equal(r.formal,false);assert.equal(r.parent_journal_ref.sha256,j.journal_ref.sha256)
 const first=a.consumeFridayRepair(f.options),second=a.consumeFridayRepair(f.options)
 assert.equal(first.launch_allowed,true);assert.equal(second.launch_allowed,false);assert.equal(second.status,'ALREADY_CONSUMED')
 assert.equal(first.transaction_sha256,second.transaction_sha256);assert.equal(first.formal,false)
 assert.deepEqual(fs.readFileSync(path.join(f.root,j.journal_ref.path)),before);assert.deepEqual(j.usage_history,f.options.usageHistory)
})
for(const role of roles)for(const kind of ['dual ACCEPT','free prose','unsettled','wrong source','deadline','pre-window','parent generation','ACCEPT defect'])test(`${role} refuses ${kind} before any repair write`,async t=>{
 const f=fridayPairFixture(t,role,kind==='dual ACCEPT'?['ACCEPT','ACCEPT']:['REJECT','ACCEPT'])
 if(kind==='free prose')f.signedDefects('claude',undefined)
 if(kind==='ACCEPT defect')f.signedDefects('codex',[{...f.defect,defect_id:'accept-defect'}])
 sealFridayReviewPair(f.options)
 if(kind==='unsettled')f.options.pendingModelLaunch={label:'unknown'}
 if(kind==='wrong source')fs.appendFileSync(path.join(f.root,f.evidenceName),' ')
 if(kind==='deadline')f.options.now=new Date('2026-10-23T14:00:00Z')
 if(kind==='pre-window')f.options.now=new Date('2026-10-23T07:00:00Z')
 if(kind==='parent generation')f.options.attempt=2
 const a=await api();assert.throws(()=>a.reserveFridayRepair(f.options));assert.throws(()=>a.consumeFridayRepair(f.options))
 assert.equal(fs.existsSync(path.join(f.root,f.directory,'repair')),false)
})
for(const role of roles)for(const kind of ['reservation drift','reservation symlink','reservation hardlink','consume orphan','consume symlink','consume hardlink','missing reservation'])test(`${role} refuses ${kind} without another launch`,async t=>{
 const f=fridayPairFixture(t,role);sealFridayReviewPair(f.options);const a=await api()
 let r;if(kind!=='missing reservation')r=a.reserveFridayRepair(f.options)
 const reserve=path.join(f.root,f.directory,'repair/reservation.json'),intent=path.join(f.root,f.directory,'repair/consume-intent.json')
 if(kind==='reservation drift')fs.appendFileSync(reserve,' ')
 if(kind==='reservation symlink'){fs.renameSync(reserve,reserve+'.original');fs.symlinkSync(reserve+'.original',reserve)}
 if(kind==='reservation hardlink')fs.linkSync(reserve,reserve+'.alias')
 if(kind==='consume orphan')fs.writeFileSync(intent,'')
 if(kind==='consume symlink')fs.symlinkSync(reserve,intent)
 if(kind==='consume hardlink')fs.linkSync(reserve,intent)
 assert.throws(()=>a.consumeFridayRepair(f.options));if(r)assert.equal(r.launch_allowed,false)
})
test('two independent processes share only one consumed launch even after reentry',async t=>{
 const f=fridayPairFixture(t);sealFridayReviewPair(f.options);const a=await api();a.reserveFridayRepair(f.options)
 const module=new URL('./lib/friday-repair-transaction.mjs',import.meta.url).href
 const source=`const options=JSON.parse(process.argv[1]);process.argv[1]=${JSON.stringify(import.meta.filename)};const {consumeFridayRepair}=await import(${JSON.stringify(module)});options.now=new Date(options.now);console.log(JSON.stringify(consumeFridayRepair(options,{clock:()=>options.now})))`
 const run=()=>new Promise((resolve,reject)=>{const child=spawn(process.execPath,['--input-type=module','-e',source,JSON.stringify(f.options)],{stdio:['ignore','pipe','pipe']});let out='',err='';child.stdout.on('data',b=>out+=b);child.stderr.on('data',b=>err+=b);child.on('error',reject);child.on('exit',code=>code===0?resolve(JSON.parse(out)):reject(Error(err)))})
 const rows=await Promise.all([run(),run()]);assert.equal(rows.filter(r=>r.launch_allowed).length,1);assert.equal(a.consumeFridayRepair(f.options).launch_allowed,false)
})
test('source drift after reservation preserves consumed unknown receipt and never launches twice',async t=>{
 const f=fridayPairFixture(t);sealFridayReviewPair(f.options);const a=await api();const r=a.reserveFridayRepair(f.options);a.consumeFridayRepair(f.options)
 const intent=path.join(f.root,f.directory,'repair/consume-intent.json'),before=fs.readFileSync(intent)
 fs.appendFileSync(path.join(f.root,f.defect.target.ref.path),' ');assert.throws(()=>a.consumeFridayRepair(f.options));assert.deepEqual(fs.readFileSync(intent),before);assert.equal(r.formal,false)
})

for(const kind of ['missing latest','spent generation','other terminal journal','unknown launch','incomplete usage'])test(`runner ledger ${kind} cannot reserve from old caller options`,async t=>{
 const f=fridayPairFixture(t);sealFridayReviewPair(f.options);const latest=path.join(f.root,f.directory,'latest.json'),state=JSON.parse(fs.readFileSync(latest))
 if(kind==='missing latest')fs.unlinkSync(latest)
 else{if(kind==='spent generation')state.attempts=2;if(kind==='other terminal journal')state.terminal_review_pair.sha256='0'.repeat(64);if(kind==='unknown launch')state.pending_model_launch={label:'repair'};if(kind==='incomplete usage')state.model_usage_history_incomplete=true;fs.writeFileSync(latest,JSON.stringify(state))}
 assert.throws(()=>(awaitedApi).reserveFridayRepair(f.options));assert.equal(fs.existsSync(path.join(f.root,f.directory,'repair')),false)
})
const awaitedApi=await api()
for(const role of roles)test(`${role} crash at durable claim before intent never buys again`,async t=>{
 const f=fridayPairFixture(t,role);sealFridayReviewPair(f.options);const a=await api();a.reserveFridayRepair(f.options)
 fs.mkdirSync(path.join(f.root,f.directory,'repair/launch-claim'));const r=a.consumeFridayRepair(f.options)
 assert.equal(r.status,'CONSUME_OUTCOME_UNKNOWN');assert.equal(r.launch_allowed,false);assert.equal(fs.existsSync(path.join(f.root,f.directory,'repair/consume-intent.json')),false)
})
for(const kind of ['duplicate latest key','invalid latest UTF8','claim directory replaced'])test(`damaged authority ${kind} never grants a launch`,async t=>{
 const f=fridayPairFixture(t);sealFridayReviewPair(f.options);const a=await api(),latest=path.join(f.root,f.directory,'latest.json')
 if(kind==='duplicate latest key'){const s=fs.readFileSync(latest,'utf8');fs.writeFileSync(latest,s.replace('"attempts": 1','"attempts": 2, "attempts": 1'));assert.throws(()=>a.reserveFridayRepair(f.options));return}
 if(kind==='invalid latest UTF8'){const s=fs.readFileSync(latest);fs.writeFileSync(latest,Buffer.concat([s.subarray(0,s.length-2),Buffer.from(',"note":"'),Buffer.from([0xff]),Buffer.from('"}\n')]));assert.throws(()=>a.reserveFridayRepair(f.options));return}
 a.reserveFridayRepair(f.options);const claim=path.join(f.root,f.directory,'repair/launch-claim'),sync=fs.fsyncSync;let swapped=false
 try{fs.fsyncSync=fd=>{sync(fd);if(!swapped&&fs.existsSync(claim)){swapped=true;fs.renameSync(claim,claim+'.replaced');fs.mkdirSync(claim)}};assert.throws(()=>a.consumeFridayRepair(f.options))}finally{fs.fsyncSync=sync}
 assert.equal(swapped,true)
})
test('deadline crossing during durable consume never authorizes a late model',async t=>{
 const f=fridayPairFixture(t);sealFridayReviewPair(f.options);const a=await api();a.reserveFridayRepair(f.options)
 const direct=await import('./lib/friday-repair-transaction.mjs');let ticks=0
 assert.throws(()=>direct.consumeFridayRepair(f.options,{clock:()=>new Date(++ticks===1?'2026-10-23T13:59:59Z':'2026-10-23T14:00:00Z')}),/DEADLINE/)
 assert.equal(fs.existsSync(path.join(f.root,f.directory,'repair/launch-claim')),true)
})
test('numeric diagnostic without visible renderer mapping never authorizes paid correction',async t=>{
 const f=basePairFixture(t);sealFridayReviewPair(f.options);const a=await api()
 assert.throws(()=>a.reserveFridayRepair(f.options));assert.equal(fs.existsSync(path.join(f.root,f.directory,'repair')),false)
})
