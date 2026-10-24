import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import crypto from 'node:crypto'
import assert from 'node:assert/strict'
import {pathToFileURL} from 'node:url'
import {put,get,project,cleanups} from './fixtures.mjs'
const T='/home/chenkuichen/app/jcv-podcast.worktrees/p3-event-runtime-r3-review-20261024/podcast/tools'
const {checkFridayEvents}=await import(pathToFileURL(T+'/check-friday-events.mjs'))
const s=fs.readFileSync(T+'/check-friday-events.test.mjs','utf8')
const extract=n=>{const a=s.indexOf('function '+n+'(');assert.ok(a>=0,n);return s.slice(a,s.indexOf('\n}\n',a)+2).replaceAll('import.meta.dirname',JSON.stringify(T))}
const decl=['writeJson','sha','sources','reviewEvent','viewpointCopy','makeFixture','makeNextFridayFixture'].map(extract).join('\n')
const makeFriday=new Function('fs','path','os','crypto',s.slice(s.indexOf('const PRIOR_IDS'),s.indexOf('function writeJson'))+decl+';return makeNextFridayFixture')(fs,path,os,crypto)
const counts={pass:0,fail:0}
async function run(name,fn){try{const evidence=await fn();counts.pass++;console.log(JSON.stringify({name,status:'PASS',evidence}))}catch(e){counts.fail++;console.log(JSON.stringify({name,status:'FAIL',error:e.message,stack:e.stack}))}}
try{
 await run('B4-stale-evidence-before-source-event-floor-must-not-resolve',()=>{
  const f=makeFriday({after:fn=>cleanups.push(fn)}),root=f.podcastDir,p='ep52/event-review-verdicts.json',opts={podcastRoot:root,episodeArg:'ep52',researchCutoff:'2026-09-04'}
  assert.equal(checkFridayEvents({podcastDir:root,episodeArg:'ep52'}).status,'PASS');assert.equal(project(opts).events[0].temporal_state,'resolved')
  const v=get(root,p);v.events[0].source[0].as_of='2026-08-01';put(root,p,v)
  const validator=checkFridayEvents({podcastDir:root,episodeArg:'ep52'});assert.equal(validator.status,'BLOCKED')
  assert.ok(validator.issues.some(i=>i.includes('evidence floor')))
  let accepted=null,error=null;try{accepted=project(opts).events[0]}catch(e){error=e.message}
  console.log(JSON.stringify({observation:'stale-current-review-source-evidence',validator,accepted,error,review_sources:v.events[0].source,proof_layer:'same production Friday validator + event projector point as original B4'}))
  assert.ok(error,'Stale current-review source accepted as resolved despite real evidence-floor rejection')
  return {validator,error}
 })
 await run('B4-legal-deferred-with-maintained-stance-remains-unresolved',()=>{
  const f=makeFriday({after:fn=>cleanups.push(fn)}),root=f.podcastDir,p='ep52/event-review-verdicts.json',opts={podcastRoot:root,episodeArg:'ep52',researchCutoff:'2026-09-04'}
  assert.equal(checkFridayEvents({podcastDir:root,episodeArg:'ep52'}).status,'PASS')
  const v=get(root,p);v.events[0].outcome='延後';v.events[0].checkpoint='2026-09-11';put(root,p,v)
  const validator=checkFridayEvents({podcastDir:root,episodeArg:'ep52'});assert.equal(validator.status,'PASS',validator.issues.join('\n'))
  const accepted=project(opts).events[0];assert.notEqual(accepted.temporal_state,'resolved');assert.equal(accepted.matched_review.stance,'維持');assert.equal(accepted.unresolved_reason,'matched_review_pending_or_deferred')
  return {validator,accepted}
 })
}finally{for(const fn of cleanups.reverse())fn()}
console.log(JSON.stringify({summary:counts,node:process.version,argv:process.argv}));if(counts.fail)process.exitCode=1
