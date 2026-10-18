// SYNTHETIC provider receipts; no model, renderer, browser or external calls.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fridayPairFixture } from './testlib/friday-pair-fixture.mjs'
import { reserveFridayRepair, consumeFridayRepair } from './lib/friday-repair-transaction.mjs'
import { sealFridayReviewPair, readFridayReviewPair } from './lib/friday-review-pair-journal.mjs'
const api=()=>import('./lib/friday-card-generation.mjs')
test('legacy owner remains fixed and marker without pointer cannot reuse old ACCEPT',async t=>{
 const f=fridayPairFixture(t),a=await api()
 assert.equal(a.resolveFridayCardGeneration(f.root,'ep66',f.options.role).evidenceDirectory,f.directory)
 f.put(`${f.directory}/generation-protocol.json`,{schema_version:'friday-card-generation-protocol/v1',episode:'ep66',role:f.options.role})
 assert.throws(()=>a.resolveFridayCardGeneration(f.root,'ep66',f.options.role))
})
test('complete immutable parent history survives changed live bytes; current read still refuses',async t=>{
 const f=fridayPairFixture(t),pair=sealFridayReviewPair(f.options),a=await api()
 f.put(`${f.directory}/latest.json`,{formal:false,model_usage_history:f.options.usageHistory,pending_model_launch:null,active_child:null,model_usage_history_incomplete:false})
 const archive=a.archiveFridayGenerationParent({root:f.root,episode:'ep66',role:f.options.role,parentPairOptions:f.options})
 fs.appendFileSync(path.join(f.root,f.evidenceName),' changed')
 assert.throws(()=>readFridayReviewPair(f.options))
 const history=readFridayReviewPair({...f.options,historyArchiveRef:archive})
 assert.deepEqual(history.journal_ref,pair.journal_ref)
 assert.deepEqual(history.usage_history,pair.usage_history)
 const archived=a.readFridayGenerationArchive({root:f.root,episode:'ep66',role:f.options.role,archiveRef:archive})
 const entry=archived.manifest.files.find(x=>x.original===f.evidenceName)
 fs.appendFileSync(path.join(f.root,entry.ref.path),' tampered')
 assert.throws(()=>readFridayReviewPair({...f.options,historyArchiveRef:archive}))
})
test('SYNTHETIC one role prepare keeps current, activation has one pending selection and lease CAS',async t=>{
 const f=fridayPairFixture(t,'weekly_taiwan_watch',['REJECT','ACCEPT'],{targetRaw:Buffer.from(JSON.stringify({schema_version:'weekly-taiwan-watch-card-data/v3',series:'每週台股大小事',cards:[{fact:'Original claim'}]})),evidenceRaw:Buffer.from(JSON.stringify({claim:'Corrected claim'}))})
 Object.assign(f.defect,{kind:'json_text_mismatch/v1',target:{...f.defect.target,pointer:'/cards/0/fact',observed:'Original claim'},evidence:{...f.defect.evidence,pointer:'/claim',expected:'Corrected claim'}});f.signedDefects('claude',[f.defect])
 const pair=sealFridayReviewPair(f.options),a=await api(),lease='a'.repeat(64),o=f.options
 f.put(`${f.directory}/latest.json`,{status:'REVIEW_REQUIRED',formal:false,attempts:1,review_protocol:pair.protocol,terminal_review_pair:pair.journal_ref,source_sha256:o.sourceSha256,candidate_output_sha256:o.outputSha256,draft_review_paths:o.reviewPaths,draft_review_provenance:o.reviewProvenance,model_usage_history:o.usageHistory,pending_model_launch:null,active_child:null,model_usage_history_incomplete:false,candidate_manifest:o.candidateRef.path,candidate_manifest_sha256:o.candidateRef.sha256})
 f.put('data/card-jobs/ep66/.worker-lock/owner.json',{pid:process.pid,lease})
 const reservation=reserveFridayRepair(f.options,{clock:()=>o.now})
 const options={root:f.root,episode:'ep66',role:f.options.role,parentPairOptions:f.options,reservation,writerLock:lease}
 assert.throws(()=>a.prepareFridayCardGeneration({...options,writerLock:'b'.repeat(64)}))
 const prepared=a.prepareFridayCardGeneration(options)
 assert.equal(a.resolveFridayCardGeneration(f.root,'ep66',f.options.role).generation,1)
 assert.throws(()=>a.activateFridayCardGeneration({...options,prepared_descriptor_ref:prepared.prepared_descriptor_ref}))
 consumeFridayRepair(f.options,{clock:()=>o.now})
 const selected=a.activateFridayCardGeneration({...options,prepared_descriptor_ref:prepared.prepared_descriptor_ref})
 assert.equal(selected.generation,2);assert.equal(selected.descriptor.status,'PENDING');assert.equal(selected.descriptor.formal,false)
 assert.equal(selected.ownerDirectory,f.directory);assert.equal(selected.evidenceDirectory,`${f.directory}/generations/2`)
 assert.deepEqual(a.activateFridayCardGeneration({...options,prepared_descriptor_ref:prepared.prepared_descriptor_ref}),selected)
 assert.deepEqual(readFridayReviewPair({...f.options,historyArchiveRef:prepared.parent_archive_ref}).journal_ref,pair.journal_ref)
 // A second same-role synthetic candidate must bind the selected generation
 // and the complete owner ledger, without rewriting the old reviews.
 const next=fridayPairFixture(t,'weekly_taiwan_watch',['ACCEPT','ACCEPT'],{targetRaw:Buffer.from(JSON.stringify({schema_version:'weekly-taiwan-watch-card-data/v3',series:'每週台股大小事',cards:[{fact:'Corrected claim'}]})),evidenceRaw:Buffer.from(JSON.stringify({claim:'Corrected claim'}))})
 next.signedDefects('claude',undefined)
 const copy=(source,dest)=>{fs.mkdirSync(dest,{recursive:true});for(const name of fs.readdirSync(source)){const from=path.join(source,name),to=path.join(dest,name);if(fs.statSync(from).isDirectory())copy(from,to);else fs.copyFileSync(from,to)}}
 copy(path.join(next.root,next.directory),path.join(f.root,selected.evidenceDirectory))
 const replace=value=>typeof value==='string'?value.replaceAll(next.directory,selected.evidenceDirectory):Array.isArray(value)?value.map(replace):value&&typeof value==='object'?Object.fromEntries(Object.entries(value).map(([k,v])=>[replace(k),replace(v)])):value
 const newOptions={...replace({...next.options,now:undefined}),root:f.root,now:o.now,ownerUsageHistory:[...o.usageHistory,...next.options.usageHistory]}
 const ownerState=JSON.parse(fs.readFileSync(path.join(f.root,f.directory,'latest.json')));ownerState.model_usage_history=newOptions.ownerUsageHistory;f.put(`${f.directory}/latest.json`,ownerState)
 assert.throws(()=>sealFridayReviewPair({...newOptions,ownerUsageHistory:next.options.usageHistory}))
 const nextPair=sealFridayReviewPair(newOptions)
 assert.equal(nextPair.schema_version,'friday-review-pair-journal/v2');assert.equal(nextPair.generation,2);assert.deepEqual(nextPair.owner_usage_history,newOptions.ownerUsageHistory)
 assert.deepEqual(readFridayReviewPair({...f.options,historyArchiveRef:prepared.parent_archive_ref}).journal_ref,pair.journal_ref)
 fs.unlinkSync(path.join(f.root,f.directory,'current-generation.json'))
 assert.throws(()=>a.resolveFridayCardGeneration(f.root,'ep66',f.options.role))
 fs.unlinkSync(path.join(f.root,f.directory,'generation-protocol.json'))
 assert.throws(()=>a.resolveFridayCardGeneration(f.root,'ep66',f.options.role))
})
test('history recomputes mainline policy and registry projections solely from archived raw tree',async t=>{
 const { createHash }=await import('node:crypto'),{ fridaySourceBindingSha }=await import('./lib/friday-source-bindings.mjs'),a=await api()
 const hash=b=>createHash('sha256').update(b).digest('hex'),f=fridayPairFixture(t,'friday_carousel')
 const policyPath='data/strategy-evaluation/research-mainline-shadow-policy-v1.json'
 const policyRaw=fs.readFileSync(new URL('../data/strategy-evaluation/research-mainline-shadow-policy-v1.json',import.meta.url)),policy=JSON.parse(policyRaw)
 f.put(policyPath,policyRaw)
 const policyRef={path:policyPath,sha256:hash(policyRaw),version:policy.policy_version},indexPath='data/strategy-evaluation/research-mainline-shadow-index.json'
 const index={active_policy_ref:policyRef,entries:[{episode:'ep66',selection_date:'2026-10-23',issuance_ref:{path:'ep66/issuance.json',sha256:'a'.repeat(64)},settlement_ref:{path:'ep66/settlement.json'}}],reviews:[{synthetic:true}]}
 f.put(indexPath,index);f.put('episode-registry.json',{active_episode:'ep66',episodes:{ep66:{slot_type:'fri',status:'in_production'}}})
 const oldDigest=hash(JSON.stringify(f.options.sourceSha256))
 for(const name of [policyPath,indexPath,'episode-registry.json'])f.options.sourceSha256[name]=fridaySourceBindingSha({root:f.root,episode:'ep66',name,bytes:fs.readFileSync(path.join(f.root,name))})
 // The carousel signed payload also binds its full source map, so rebuild it
 // before signing the synthetic reviewers; no signed original is modified.
 const oldCandidate=f.options.candidateRef,oldDir=path.posix.dirname(oldCandidate.path),payload=JSON.parse(fs.readFileSync(path.join(f.root,oldCandidate.path)))
 payload.source_sha256=f.options.sourceSha256;payload.source_digest=hash(JSON.stringify(f.options.sourceSha256))
 const payloadRaw=Buffer.from(JSON.stringify(payload,null,2)+'\n'),newDir=`${f.directory}/signed-draft/${hash(payloadRaw)}`
 fs.cpSync(path.join(f.root,oldDir),path.join(f.root,newDir),{recursive:true})
 f.options.candidateRef=f.put(`${newDir}/payload.json`,payloadRaw)
 const capture=JSON.parse(fs.readFileSync(path.join(f.root,newDir,'capture.json')));capture.payload_sha256=f.options.candidateRef.sha256;f.put(`${newDir}/capture.json`,capture)
 for(const reviewPath of f.options.reviewPaths){
  const proof=f.options.reviewProvenance[reviewPath],findings=JSON.parse(fs.readFileSync(path.join(f.root,proof.findings_path)));findings.draft_evidence_sha256=f.options.candidateRef.sha256
  const findingsRef=f.put(proof.findings_path,findings)
  const review=fs.readFileSync(path.join(f.root,reviewPath),'utf8').replace(oldDigest,payload.source_digest).replaceAll(oldCandidate.sha256,f.options.candidateRef.sha256).replace(proof.findings_sha256,findingsRef.sha256)
  proof.findings_sha256=findingsRef.sha256;proof.review_sha256=f.put(reviewPath,review).sha256;proof.candidate_evidence_sha256=f.options.candidateRef.sha256
 }
 const pair=sealFridayReviewPair(f.options)
 f.put(`${f.directory}/latest.json`,{formal:false,effective_policy_ref:policyRef,model_usage_history:f.options.usageHistory,pending_model_launch:null,active_child:null,model_usage_history_incomplete:false})
 const archiveRef=a.archiveFridayGenerationParent({root:f.root,episode:'ep66',role:f.options.role,parentPairOptions:f.options})
 fs.appendFileSync(path.join(f.root,policyPath),' LIVE DRIFT')
 assert.throws(()=>readFridayReviewPair(f.options))
 assert.deepEqual(readFridayReviewPair({...f.options,historyArchiveRef:archiveRef}).journal_ref,pair.journal_ref)
})
test('signed null history rejects an injected absent raw file',async t=>{
 const f=fridayPairFixture(t),a=await api();sealFridayReviewPair(f.options)
 f.put(`${f.directory}/latest.json`,{formal:false,model_usage_history:f.options.usageHistory,pending_model_launch:null,active_child:null,model_usage_history_incomplete:false})
 const archiveRef=a.archiveFridayGenerationParent({root:f.root,episode:'ep66',role:f.options.role,parentPairOptions:f.options}),history=a.readFridayGenerationArchive({root:f.root,episode:'ep66',role:f.options.role,archiveRef})
 fs.writeFileSync(path.join(history.archiveRoot,'ep66/absent.json'),'SYNTHETIC injected bytes')
 assert.throws(()=>readFridayReviewPair({...f.options,historyArchiveRef:archiveRef}),/HISTORY_ABSENCE_DRIFT/u)
})

test('history preserves an existing empty diagnostic log as empty bytes',async t=>{
 const f=fridayPairFixture(t),a=await api()
 sealFridayReviewPair(f.options)
 f.put(`${f.directory}/latest.json`,{formal:false,model_usage_history:f.options.usageHistory,pending_model_launch:null,active_child:null,model_usage_history_incomplete:false})
 const empty=`${f.directory}/empty-diagnostic.log`;f.put(empty,Buffer.alloc(0))
 const archiveRef=a.archiveFridayGenerationParent({root:f.root,episode:'ep66',role:f.options.role,parentPairOptions:f.options})
 const history=a.readFridayGenerationArchive({root:f.root,episode:'ep66',role:f.options.role,archiveRef})
 assert.deepEqual(history.read(empty),Buffer.alloc(0))
 assert.equal(fs.statSync(path.join(f.root,empty)).size,0)
})
