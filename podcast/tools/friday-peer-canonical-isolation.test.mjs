// SYNTHETIC pair/provider data. No model, browser or canonical writer.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {fridayPairFixture} from './testlib/friday-pair-fixture.mjs'
import {sealFridayReviewPair} from './lib/friday-review-pair-journal.mjs'
import {reserveFridayRepair,consumeFridayRepair} from './lib/friday-repair-transaction.mjs'
import {prepareFridayCardGeneration,activateFridayCardGeneration} from './lib/friday-card-generation.mjs'
function setup(t,role){
 const carousel=role==='friday_carousel'
 const target=carousel?{schema_version:1,ranking:[{name:'Original claim'}]}:{schema_version:'weekly-taiwan-watch-card-data/v3',series:role==='weekly_taiwan_watch'?'每週台股大小事':'大小事後來呢',cards:[{fact:'Original claim'}]}
 const f=fridayPairFixture(t,role,['REJECT','ACCEPT'],{targetRaw:Buffer.from(JSON.stringify(target)),evidenceRaw:Buffer.from(JSON.stringify({claim:'Corrected claim'}))})
 f.defect.kind='json_text_mismatch/v1';f.defect.target.pointer=carousel?'/ranking/0/name':'/cards/0/fact';f.defect.target.observed='Original claim';f.defect.evidence.pointer='/claim';f.defect.evidence.expected='Corrected claim';f.signedDefects('claude',[f.defect])
 const o=f.options,pair=sealFridayReviewPair(o)
 const state={status:'REVIEW_REQUIRED',formal:false,attempts:1,review_protocol:carousel?'friday-single-draft/v2':'friday-final-candidate/v1',terminal_review_pair:pair.journal_ref,source_sha256:o.sourceSha256,candidate_output_sha256:o.outputSha256,draft_review_paths:o.reviewPaths,draft_review_provenance:o.reviewProvenance,model_usage_history:o.usageHistory,pending_model_launch:null,active_child:null,model_usage_history_incomplete:false}
 if(carousel)state.draft_archive={archive_root:path.posix.dirname(o.candidateRef.path),payload_ref:{...o.candidateRef,path:'payload.json'},payload:{subject:o.subject,output_sha256:o.outputSha256}}
 else Object.assign(state,{candidate_manifest:o.candidateRef.path,candidate_manifest_sha256:o.candidateRef.sha256})
 f.put(`${f.directory}/latest.json`,state)
 const lease='d'.repeat(64);f.put('data/card-jobs/ep66/.worker-lock/owner.json',{pid:process.pid,lease})
 const reservation=reserveFridayRepair(o,{clock:()=>o.now})
 return {...f,reservation,lease,prepare:()=>prepareFridayCardGeneration({root:f.root,episode:'ep66',role,parentPairOptions:o,reservation,writerLock:lease})}
}
for(const role of ['weekly_taiwan_watch','weekly_event_review'])test(`${role} can prepare a correction after carousel froze, preserving all peer canonicals`,t=>{
 const f=setup(t,role),names=['frozen-calls.json','forecast-contracts.json','published-calls.json']
 const before=names.map(name=>{const rel=`ep66/${name}`;f.put(rel,{synthetic:true,owner:'friday_carousel',name});return [rel,fs.readFileSync(path.join(f.root,rel))]})
 const prepared=f.prepare();assert.equal(prepared.generation,2)
 assert.equal(fs.existsSync(path.join(f.root,f.directory,'repair/launch-claim')),false,'prepare does not consume')
 assert.equal(consumeFridayRepair(f.options,{clock:()=>f.options.now}).launch_allowed,true)
 assert.equal(activateFridayCardGeneration({root:f.root,episode:'ep66',role,prepared_descriptor_ref:prepared.prepared_descriptor_ref,writerLock:f.lease}).generation,2)
 for(const [rel,raw]of before)assert.deepEqual(fs.readFileSync(path.join(f.root,rel)),raw)
 assert.deepEqual(JSON.parse(fs.readFileSync(path.join(f.root,f.directory,'latest.json'))).model_usage_history,f.options.usageHistory,'owner original usage is preserved')
})
test('carousel cannot reopen its own canonical release',t=>{
 const f=setup(t,'friday_carousel');f.put('ep66/frozen-calls.json',{synthetic:true,owner:'friday_carousel'})
 assert.throws(f.prepare,/CANONICAL_STARTED/u)
})
for(const role of ['weekly_taiwan_watch','weekly_event_review'])test(`${role} cannot reopen its own promotion`,t=>{
 const f=setup(t,role);f.put(`${f.directory}/promotion-plan.json`,{synthetic:true})
 assert.throws(f.prepare,/PROMOTION_STARTED/u)
})
