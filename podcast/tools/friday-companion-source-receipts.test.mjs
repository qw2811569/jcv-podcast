// Synthetic receipt records only; no fetch, model, renderer, or formal acceptance.
import test from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import { prepareFutureFridayCardFixture } from './testlib/friday-future-authority-fixture.mjs'
import { fridayCompanionSourceSnapshot } from './run-podcast-card-job.mjs'
const sha=raw=>crypto.createHash('sha256').update(raw).digest('hex')
for(const [role,scope] of [['weekly_taiwan_watch','每週台股大小事'],['weekly_event_review','上週大小事開獎']])test(`source snapshot binds a failed receipt without inventing raw bytes: ${role}`,async t=>{
 const f=await prepareFutureFridayCardFixture(t,{q1:'issued',priorFriday:role==='weekly_event_review'})
 const map=`ep60/${scope}/source-map.json`
 const failed={source_id:'synthetic-pending-official',raw_sha256:null,retrieval_status:'fetch_failed',retrieval_note:'SYNTHETIC official response not yet available; no empty raw cache'}
 const writeMap=source=>{const raw=JSON.stringify({sources:[source]})+'\n';f.write(map,raw);return raw}
 const raw=writeMap(failed),snapshot=fridayCompanionSourceSnapshot(f.root,'ep60',role)
 assert.equal(snapshot[map],sha(raw),'the complete failed receipt stays bound')
 assert.equal(Object.keys(snapshot).some(name=>/\/raw\/(?:null|undefined)\.json$/u.test(name)),false)
 for(const source of [{...failed,retrieval_status:'fetched'},{...failed,retrieval_note:''},{...failed,raw_sha256:'not-a-sha'},{source_id:'synthetic-omitted-ref'}]){
  writeMap(source);assert.throws(()=>fridayCompanionSourceSnapshot(f.root,'ep60',role),/FRIDAY_COMPANION_RAW_REF/u)
 }
 const fetchedRaw=JSON.stringify({synthetic:true,claim:'source remains bound'})+'\n',hash=sha(fetchedRaw),rel=`ep60/${scope}/raw/${hash}.json`
 f.write(rel,fetchedRaw);writeMap({...failed,raw_sha256:hash,retrieval_status:'fetched',retrieval_note:null})
 assert.equal(fridayCompanionSourceSnapshot(f.root,'ep60',role)[rel],hash)
})
