// SYNTHETIC findings and provider usage; exercises real repair admission only.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fridayPairFixture } from './testlib/friday-pair-fixture.mjs'
import { sealFridayReviewPair } from './lib/friday-review-pair-journal.mjs'
import * as repair from './lib/friday-repair-transaction.mjs'
function fixture(t){
 const f=fridayPairFixture(t,'weekly_taiwan_watch',['REJECT','ACCEPT'],{targetRaw:Buffer.from(JSON.stringify({schema_version:'weekly-taiwan-watch-card-data/v3',series:'每週台股大小事',cards:[{fact:'Original claim'}]})),evidenceRaw:Buffer.from(JSON.stringify({claim:'Corrected claim'}))})
 Object.assign(f.defect,{kind:'json_text_mismatch/v1',target:{...f.defect.target,pointer:'/cards/0/fact',observed:'Original claim'},evidence:{...f.defect.evidence,pointer:'/claim',expected:'Corrected claim'}});f.signedDefects('claude',[f.defect]);const o=f.options,pair=sealFridayReviewPair(o)
 f.put(`${f.directory}/latest.json`,{status:'REVIEW_REQUIRED',formal:false,attempts:1,review_protocol:pair.protocol,terminal_review_pair:pair.journal_ref,source_sha256:o.sourceSha256,candidate_output_sha256:o.outputSha256,draft_review_paths:o.reviewPaths,draft_review_provenance:o.reviewProvenance,model_usage_history:o.usageHistory,pending_model_launch:null,active_child:null,model_usage_history_incomplete:false,candidate_manifest:o.candidateRef.path,candidate_manifest_sha256:o.candidateRef.sha256})
 const lease='c'.repeat(64);f.put('data/card-jobs/ep66/.worker-lock/owner.json',{pid:process.pid,lease});return {...f,lease}
}
test('repair directory entry is durably fsynced in owner before reservation completes',t=>{
 const f=fixture(t),sync=fs.fsyncSync,owner=fs.statSync(path.join(f.root,f.directory));let seen=false
 fs.fsyncSync=fd=>{const st=fs.fstatSync(fd);if(st.dev===owner.dev&&st.ino===owner.ino)seen=true;return sync(fd)}
 try{repair.reserveFridayRepair(f.options,{clock:()=>f.options.now})}finally{fs.fsyncSync=sync}
 assert.equal(seen,true)
})
test('launch authority rejects serialized true, expired clock and replay',t=>{
 const f=fixture(t),config={clock:()=>f.options.now,writerLock:f.lease}
 repair.reserveFridayRepair(f.options,config);const result=repair.consumeFridayRepair(f.options,config)
 assert.throws(()=>repair.authorizeFridayRepairLaunch(f.options,JSON.parse(JSON.stringify(result)),config))
 assert.throws(()=>repair.authorizeFridayRepairLaunch(f.options,result,{...config,clock:()=>new Date('2026-10-23T14:00:00Z')}))
 assert.equal(repair.authorizeFridayRepairLaunch(f.options,result,config).status,'LAUNCH_AUTHORIZED')
 assert.throws(()=>repair.authorizeFridayRepairLaunch(f.options,result,config))
})

test('actual companion runner protocol and two-field terminal ref bind the same original pair',t=>{
 const f=fixture(t),rel=`${f.directory}/latest.json`,state=JSON.parse(fs.readFileSync(path.join(f.root,rel)))
 state.review_protocol='friday-final-candidate/v1'
 delete state.terminal_review_pair.bytes
 f.put(rel,state)
 assert.equal(repair.reserveFridayRepair(f.options,{clock:()=>f.options.now}).status,'REPAIR_RESERVED')
})
test('runner protocol mapping still rejects foreign protocol or terminal SHA',t=>{
 const f=fixture(t),rel=`${f.directory}/latest.json`,state=JSON.parse(fs.readFileSync(path.join(f.root,rel)))
 state.review_protocol='untrusted-protocol';f.put(rel,state)
 assert.throws(()=>repair.reserveFridayRepair(f.options,{clock:()=>f.options.now}),/RUNNER_IDENTITY/u)
 state.review_protocol='friday-final-candidate/v1';state.terminal_review_pair.sha256='0'.repeat(64);f.put(rel,state)
 assert.throws(()=>repair.reserveFridayRepair(f.options,{clock:()=>f.options.now}),/RUNNER_IDENTITY/u)
})
