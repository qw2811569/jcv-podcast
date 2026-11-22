#!/usr/bin/env node
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { resolveFridayCopyBase } from './lib/friday-copy-amendment.mjs'
import { resolveR066Reselection, readR066Bytes, hashR066File, sha } from './lib/ep62-reselection.mjs'
import { PROMOTION_LOG, PROMOTION_SEALS, readPromotionState, promotionFiles } from './lib/ep62-promotion-state.mjs'
export { PROMOTION_LOG }
const demand=(ok,message)=>{if(!ok)throw Error(`R066_PROMOTION BLOCK: ${message}`)}
function present(root,rel) {try{fs.lstatSync(path.join(root,rel));return true}catch(error){if(error.code==='ENOENT')return false;throw error}}
function syncDirectory(dir) {const fd=fs.openSync(dir,'r');try{fs.fsyncSync(fd)}finally{fs.closeSync(fd)}}
function atomicReplace(root,rel,source) {
 const target=path.join(root,rel),dir=path.dirname(target)
 demand(fs.realpathSync(dir)===dir,`symlink parent ${rel}`)
 const temporary=`${target}.r066-${process.pid}-${crypto.randomBytes(6).toString('hex')}.tmp`
 const fd=fs.openSync(temporary,'wx',0o644)
 try{fs.writeFileSync(fd,readR066Bytes(root,source));fs.fsyncSync(fd)}finally{fs.closeSync(fd)}
 try{fs.renameSync(temporary,target);syncDirectory(dir)}finally{if(fs.existsSync(temporary))fs.unlinkSync(temporary)}
}
function appendRecord(root,e,files,stage,parent,now) {
 const record={schema_version:'ep62-r066-promotion/v1',episode:'ep62',stage,at:now.toISOString(),subject:e.subject,reselection_sha256:e.sha256,parent_sha256:parent,files}
 record.sha256=sha(JSON.stringify(record));const raw=JSON.stringify(record)+'\n'
 const number=stage==='PREPARED'?1:2,seal=`${PROMOTION_SEALS}/${number}.json`
 fs.mkdirSync(path.join(root,PROMOTION_SEALS),{recursive:true})
 const fd=fs.openSync(path.join(root,seal),'wx')
 try{fs.writeFileSync(fd,raw);fs.fsyncSync(fd)}finally{fs.closeSync(fd)}
 syncDirectory(path.join(root,PROMOTION_SEALS))
 const log=fs.openSync(path.join(root,PROMOTION_LOG),stage==='PREPARED'?'ax':'a')
 try{fs.writeFileSync(log,raw);fs.fsyncSync(log)}finally{fs.closeSync(log)}
 syncDirectory(path.dirname(path.join(root,PROMOTION_LOG)))
 return record
}
export function promoteEP62Reselection({podcastDir,check=false,onWrite=()=>{},now=new Date()}={}) {
 const root=path.resolve(podcastDir),lock=path.join(root,'data/card-jobs/ep62/.r066-promotion-writer')
 let ownsLock=false,e,files,committed=false,started=false
 try {
  if(!check){fs.mkdirSync(lock);ownsLock=true}
  else demand(!fs.existsSync(lock),'promotion writer active')
  const state=readPromotionState(root,{allowPending:true,verifyLive:false})
  demand(!state?.completed,'already promoted; second promotion forbidden')
  // Pending recovery validates FROZEN/R064 and R066 against preserved originals.
  const base=resolveFridayCopyBase({podcastDir:root,episodeArg:'ep62',promotionRecovery:!!state})
  const view=resolveR066Reselection({podcastDir:root,episodeArg:'ep62',base,promotionRecovery:!!state})
  e=view.reselection;demand(e,'sealed R066 registration required')
  demand(!view.snapshot.published_at,'requires unpublished registration')
  files=promotionFiles(e)
  demand(files.length===11,'requires exactly eleven outputs')
  for(const f of files) {
   if(f.old_sha256)demand(hashR066File(root,e.original_files[f.path])===f.old_sha256,`original drift ${f.path}`)
   else demand(f.path==='ep62/r066-preflight.json','unarchived existing output')
   demand(hashR066File(root,e.files[f.path])===f.new_sha256,`after drift ${f.path}`)
   const actual=present(root,f.path)?hashR066File(root,f.path):null
   demand(actual===f.old_sha256 || (state && actual===f.new_sha256),`live is not allowed old/new bytes ${f.path}`)
   if(actual!==null)demand(readR066Bytes(root,f.path).equals(readR066Bytes(root,actual===f.old_sha256?e.original_files[f.path]:e.files[f.path])),`live bytes differ from archive ${f.path}`)
  }
  if(check)return {status:'PASS',resume:!!state,reselection_sha256:e.sha256,files}
  started=true
  const prepared=state?.entries[0]??appendRecord(root,e,files,'PREPARED',e.sha256,now)
  for(const f of files) {
   if(!present(root,f.path) || hashR066File(root,f.path)!==f.new_sha256)atomicReplace(root,f.path,e.files[f.path])
   onWrite(f.path)
  }
  // Validate all archived semantics before committing; verify the eleven live hashes separately.
  resolveR066Reselection({podcastDir:root,episodeArg:'ep62',base:resolveFridayCopyBase({podcastDir:root,episodeArg:'ep62',promotionRecovery:true}),promotionRecovery:true})
  for(const f of files)demand(hashR066File(root,f.path)===f.new_sha256,`final live drift ${f.path}`)
  appendRecord(root,e,files,'COMPLETED',prepared.sha256,new Date(Math.max(now.valueOf(),Date.now())))
  committed=true
  readPromotionState(root)
  return {status:'PROMOTED',reselection_sha256:e.sha256,receipt:PROMOTION_LOG,files}
 }catch(error) {
  // If completion append itself was interrupted, leave the journal BLOCKED for inspection.
  let rollback='not started'
  if(started && !check && e && !committed && fs.existsSync(path.join(root,PROMOTION_LOG))) {
   try {
    const pending=readPromotionState(root,{allowPending:true,verifyLive:false})
    if(pending?.completed)rollback='completion recorded; inspect before retry'
    else {
     for(const f of files) {
      const actual=present(root,f.path)?hashR066File(root,f.path):null
      demand(actual===f.old_sha256 || actual===f.new_sha256,`rollback third bytes ${f.path}`)
     }
     for(const f of files) {
      if(f.old_sha256)atomicReplace(root,f.path,e.original_files[f.path])
      else if(present(root,f.path)){fs.unlinkSync(path.join(root,f.path));syncDirectory(path.dirname(path.join(root,f.path)))}
     }
     rollback='originals restored; pending journal retained for safe retry'
    }
   }catch(cause){rollback=`BLOCKED: ${cause.message}`}
  }
  return {status:'BLOCKED',error:error.message,rollback}
 }finally{if(ownsLock)fs.rmdirSync(lock)}
}
if(process.argv[1] && path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
 const args=process.argv.slice(2)
 if(args.some(a=>a!=='--check')){console.error('usage: promote-ep62-reselection.mjs [--check]');process.exitCode=1}
 else {const result=promoteEP62Reselection({podcastDir:path.resolve(import.meta.dirname,'..'),check:args.includes('--check')});console.log(JSON.stringify(result,null,2));if(result.status==='BLOCKED')process.exitCode=1}
}
