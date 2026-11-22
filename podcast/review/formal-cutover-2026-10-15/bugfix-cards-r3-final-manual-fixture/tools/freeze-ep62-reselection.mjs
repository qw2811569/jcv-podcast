#!/usr/bin/env node
import fs from 'node:fs'
import path from 'node:path'
import { resolveFridayCopyBase } from './lib/friday-copy-amendment.mjs'
import { freezeR066Reselection, checkR066Candidate } from './lib/ep62-reselection.mjs'
const root=path.resolve(import.meta.dirname,'..'),acceptedPath=process.argv[2]
try {
 if(!acceptedPath)throw Error('usage: freeze-ep62-reselection.mjs data/card-jobs/ep62/r066-candidates/.../acceptance.json [--check]')
 const base=resolveFridayCopyBase({podcastDir:root,episodeArg:'ep62'})
 if(process.argv.includes('--check')){
  checkR066Candidate({podcastDir:root,acceptedPath,base,reviews:true})
  console.log('PASS: R066 candidate and both same-subject visual ACCEPTs; not registered')
 }else {
  const result=freezeR066Reselection({podcastDir:root,episodeArg:'ep62',acceptedPath,base})
  console.log(JSON.stringify(result,null,2));if(result.status==='BLOCKED')process.exitCode=1
 }
}catch(error){console.error(error.message);process.exitCode=1}
