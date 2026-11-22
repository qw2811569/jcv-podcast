#!/usr/bin/env node
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { resolveFridayCopy } from './lib/friday-copy-amendment.mjs'
import { applyCleanup } from './lib/ep62-copy-cleanup.mjs'
const args=process.argv.slice(2),index=args.indexOf('--accepted'),acceptedPath=args[index+1]
if(index!==0 || !acceptedPath || args.length!==(args.includes('--check')?3:2) || (args.length===3 && args[2]!=='--check')) {
 console.error('usage: node tools/apply-ep62-copy-cleanup.mjs --accepted data/card-jobs/ep62/r06{7,8}-candidates/<version>/acceptance.json [--check]');process.exitCode=2
} else {
 const root=path.resolve(import.meta.dirname,'..')
 try {
  resolveFridayCopy({podcastDir:root,episodeArg:'ep62',copyCleanupRecovery:true})
  const result=applyCleanup({podcastDir:root,acceptedPath,check:args.includes('--check')})
  if(result.status==='APPLIED' || result.status==='ALREADY_APPLIED')resolveFridayCopy({podcastDir:root,episodeArg:'ep62'})
  console.log(JSON.stringify(result,null,2));if(['BLOCKED','WAITING_CLAUDE_ACCEPT'].includes(result.status))process.exitCode=1
 }catch(error){console.log(JSON.stringify({status:'BLOCKED',error:error.message}));process.exitCode=1}
}
