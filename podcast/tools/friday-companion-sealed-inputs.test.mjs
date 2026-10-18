import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {prepareFutureFridayCardFixture} from './testlib/friday-future-authority-fixture.mjs'
import * as api from './run-podcast-card-job.mjs'

test('companion consumes exact sealed research inputs instead of replaying carousel production',async t=>{
 const f=await prepareFutureFridayCardFixture(t,{q1:'issued',priorFriday:true})
 assert.equal(typeof api.verifyFridayCompanionResearchInputs,'function')
 const verify=()=>api.verifyFridayCompanionResearchInputs(f.root,f.episode,'weekly_taiwan_watch')
 const result=verify();assert.equal(result.status,'SEALED_RESEARCH_INPUTS_VERIFIED')
 assert.ok(result.inputs>40)
 const brief=JSON.parse(fs.readFileSync(path.join(f.root,f.episode,'cowork/brief.research.json')))
 const row=brief.required_inputs.find(x=>x.role==='selection_validation_report')
 const original=fs.readFileSync(path.join(f.root,row.path))
 for(const relative of [row.path,`${f.episode}/cowork/staged/research-pack.md`,brief.required_inputs.find(x=>x.role==='research_news_source_1').path]){
  await t.test(`selected input drift rejects: ${relative}`,async()=>{
   const file=path.join(f.root,relative),raw=fs.readFileSync(file)
   try{
    fs.appendFileSync(file,' ');assert.throws(verify,/RESEARCH_COMPLETION_|FRIDAY_COMPANION_BOUND_/u)
    let calls=0
    const blocked=await api.runFridayCardScope({podcastDir:f.root,workspaceRoot:f.root,episodeArg:f.episode,role:'weekly_taiwan_watch',now:f.now,clock:()=>f.now,runner:async()=>{calls++;return {code:1,group_gone:true}}})
    assert.equal(blocked.status,'INPUT_BLOCKED');assert.equal(calls,0,'source drift must block before any paid launch')
   }finally{fs.writeFileSync(file,raw)}
  })
 }
 const method=JSON.parse(fs.readFileSync(path.join(f.root,f.episode,'cowork/method-snapshots/manifest.json'))).inputs[0]
 await t.test('frozen method bytes reject drift',()=>{
  const file=path.join(f.root,method.snapshot_path),raw=fs.readFileSync(file)
  try{fs.appendFileSync(file,' ');assert.throws(verify)}finally{fs.writeFileSync(file,raw)}
 })
 await t.test('selected original alias and hardlink reject',()=>{
  const file=path.join(f.root,row.path),saved=file+'.owned-test-original';fs.renameSync(file,saved)
  try{
   fs.symlinkSync(saved,file);assert.throws(verify);fs.unlinkSync(file)
   fs.linkSync(saved,file);assert.throws(verify);fs.unlinkSync(file)
  }finally{fs.renameSync(saved,file)}
 })
 assert.deepEqual(fs.readFileSync(path.join(f.root,row.path)),original)
 assert.equal(verify().status,'SEALED_RESEARCH_INPUTS_VERIFIED')
 assert.throws(()=>api.verifyFridayCompanionResearchInputs(f.root,f.episode,'friday_carousel'),/FRIDAY_COMPANION_BOUND_ROLE/u)
})
