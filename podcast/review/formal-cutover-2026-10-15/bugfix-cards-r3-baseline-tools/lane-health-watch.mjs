#!/usr/bin/env node
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { watchLaneHealth, HEALTH_LANES, beginLaneObservation, observeServiceResult } from './lib/lane-health-watch.mjs'
import { verifyLaneGate, startupFailureAction } from './run-temporary-vm-lane.mjs'

// Production-only read/notification hook. Existing writer/config/source pins still apply.
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const podcastDir=path.resolve(import.meta.dirname,'..')
 const args=process.argv.slice(2);const lane=['--lane','--begin'].includes(args[0])?args[1]:null
 try{
  if(args.length&&!(args.length===2&&['--lane','--begin'].includes(args[0])&&HEALTH_LANES.includes(lane)))throw Error('LANE_HEALTH_ARGUMENTS')
  verifyLaneGate({lane:lane??'postclose',podcastDir,expectedMode:'production-vm'})
  if(args[0]==='--begin') {
   beginLaneObservation({podcastDir,lane})
  } else {
   if(lane) {
    let latest=null,begin=null
    try { latest=JSON.parse(fs.readFileSync(path.join(podcastDir,'data/vm-runtime',lane,'latest.json'),'utf8')) } catch { /* service result is still usable */ }
    try { begin=JSON.parse(fs.readFileSync(path.join(podcastDir,'data/lane-health/begins',`${lane}.json`),'utf8')) } catch { /* stale/missing begin cannot certify an old result */ }
    observeServiceResult({podcastDir,lane,latest,begin})
   }
  console.log(JSON.stringify(await watchLaneHealth({podcastDir})))
  }
 }catch(error){
  if(startupFailureAction(error)!=='silent'){console.error('LANE_HEALTH_CHECK_FAILED');process.exitCode=1}
 }
}
