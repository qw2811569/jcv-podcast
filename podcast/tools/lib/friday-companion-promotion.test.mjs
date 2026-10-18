import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import * as api from './friday-companion-promotion.mjs'
const methods=['collectFridayCompanionCandidate','verifyFridayCompanionCandidateReviews','promoteFridayCompanionCandidate','verifyFridayCompanionPromotion']
function root(t,date='2026-10-23') {
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'companion-promotion-boundary-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
 fs.mkdirSync(path.join(dir,'tools'))
 fs.copyFileSync(path.resolve(import.meta.dirname,'../episode-types.json'),path.join(dir,'tools/episode-types.json'))
 fs.writeFileSync(path.join(dir,'episode-registry.json'),JSON.stringify({schema_version:1,active_episode:'ep66',episodes:{ep66:{episode:66,air_date:date,weekday:'fri',slot_type:'fri',status:'in_production',previous_published_episode:'ep64',exception:null}}}))
 return dir
}
test('all companion readers and producer reject foreign roles and legacy Friday before creating lifecycle files',t=>{
 const legacy=root(t,'2026-10-16')
 for(const name of methods) {
  assert.throws(()=>api[name]({podcastDir:legacy,episode:'ep66',role:'friday_carousel',trusted:true,reviewers:['Claude','Codex']}),/ROLE/u)
  assert.throws(()=>api[name]({podcastDir:legacy,episode:'ep66',role:'weekly_taiwan_watch'}),/FUTURE_FRIDAY/u)
 }
 assert.equal(fs.existsSync(path.join(legacy,'data')),false)
})
test('candidate collector refuses escaped or symlinked manifests and missing COMPLETE readback stays read only',t=>{
 const dir=root(t),options={podcastDir:dir,episode:'ep66',role:'weekly_event_review'}
 assert.throws(()=>api.collectFridayCompanionCandidate({...options,candidateManifest:'../outside.json'}),/PATH/u)
 fs.writeFileSync(path.join(dir,'outside.json'),'synthetic fixture')
 fs.symlinkSync(path.join(dir,'outside.json'),path.join(dir,'alias.json'))
 assert.throws(()=>api.collectFridayCompanionCandidate({...options,candidateManifest:'alias.json'}),/PATH_ALIAS/u)
 assert.throws(()=>api.verifyFridayCompanionPromotion(options),/COMPLETE_REQUIRED/u)
 assert.equal(fs.existsSync(path.join(dir,'data')),false)
})
