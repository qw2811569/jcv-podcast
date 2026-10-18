// SYNTHETIC sources only; production Chrome, prepare, checker and freezer run unchanged.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import {pathToFileURL} from 'node:url'
import {prepareFutureFridayCardFixture} from '../testlib/friday-future-authority-fixture.mjs'
const hash=b=>crypto.createHash('sha256').update(b).digest('hex')

test('bounded prereview ignores unrelated nested audio aliases and large data; selected originals remain immutable', {timeout:240000}, async t=>{
 const f=await prepareFutureFridayCardFixture(t,{q1:'issued'})
 const local=await import(pathToFileURL(path.join(f.root,'tools/lib/friday-prereview-qa.mjs')).href)
 const {bindResearchCardOwner}=await import(pathToFileURL(path.join(f.root,'tools/lib/research-card-lane.mjs')).href)
 bindResearchCardOwner(f.root,f.episode)
 await f.prepareDraft()
 const unrelated='data/transcript-proofread/run/sandbox/ep99/published-audio'
 f.write(`${unrelated}/large.mp3`,Buffer.alloc(8*1024*1024,17))
 fs.symlinkSync('/SYNTHETIC/missing-original',path.join(f.root,unrelated,'alias.mp3'))
 fs.symlinkSync('/SYNTHETIC/unrelated',path.join(f.root,'data/unrelated-alias'))
 const originals=['episode-registry.json','ep60/card-qa.config.json','ep60/biaotai-scan.json','ep60/下週族群風向/EP60-下週族群風向.html']
 const originalStats=new Map()
 const snapshot=dir=>{
  for(const entry of fs.readdirSync(dir,{withFileTypes:true})){
   if(entry.name==='published-audio'||entry.name==='node_modules')continue
   const file=path.join(dir,entry.name)
   if(entry.isDirectory())snapshot(file)
   else if(entry.isFile())originalStats.set(path.relative(f.root,file),{sha:hash(fs.readFileSync(file)),mtime:fs.statSync(file).mtimeMs})
  }
 }
 snapshot(f.root)
 const before=originals.map(rel=>{const p=path.join(f.root,rel);return {rel,sha:hash(fs.readFileSync(p)),mtime:fs.statSync(p).mtimeMs}})
 const result=await local.prereviewFridayCarouselQa({root:f.root,episodeArg:f.episode,now:f.now})
 assert.equal(result.status,'READY')
 assert.equal(result.overlay.copy_files,result.overlay.files.length)
 assert.equal(result.overlay.copy_bytes,result.overlay.files.reduce((n,row)=>n+row.bytes,0))
 assert.equal(result.overlay.reserve_bytes,5*1024**3)
 assert.equal(result.overlay.disk_before.min_free_bytes,result.overlay.reserve_bytes+result.overlay.copy_bytes+result.overlay.planned_bytes)
 assert.ok(result.overlay.disk_before.ok && result.overlay.disk_after.ok)
 assert.ok(result.overlay.files.every(row=>!row.path.includes('published-audio')&&!row.path.includes('transcript-proofread')&&!row.path.includes('unrelated-alias')))
 assert.ok(result.overlay.copy_bytes<64*1024**2)
 if(process.env.FRIDAY_OVERLAY_EVIDENCE)fs.writeFileSync(process.env.FRIDAY_OVERLAY_EVIDENCE,JSON.stringify(result,null,2)+'\n')
 t.diagnostic(JSON.stringify({...result,overlay:{...result.overlay,files:undefined}}))
 for(const row of result.overlay.files){
  const file=path.join(f.root,row.path),before=originalStats.get(row.path)
  assert.ok(before,`selected original was present before inspection: ${row.path}`)
  assert.equal(hash(fs.readFileSync(file)),before.sha,row.path)
  assert.equal(fs.statSync(file).mtimeMs,before.mtime,row.path)
 }
 for(const defect of ['symlink','hardlink','missing','drift','parent-alias'])await t.test(`selected dependency ${defect} rejects`,async()=>{
  const target=path.join(f.root,'vendor/fonts/SOURCE.json'),raw=fs.readFileSync(target)
  const saved=path.join(f.root,'SYNTHETIC-original-font-metadata')
  if(defect==='parent-alias'){
   const dir=path.join(f.root,'vendor/fonts'),original=path.join(f.root,'SYNTHETIC-fonts')
   fs.renameSync(dir,original);fs.symlinkSync(original,dir,'dir')
   try{await assert.rejects(local.prereviewFridayCarouselQa({root:f.root,episodeArg:f.episode,now:f.now}),/alias|symlink/iu)}finally{fs.unlinkSync(dir);fs.renameSync(original,dir)}
   return
  }
  fs.renameSync(target,saved)
  if(defect==='symlink')fs.symlinkSync(saved,target)
  if(defect==='hardlink')fs.linkSync(saved,target)
  if(defect==='drift'){
   // Rendered receipt binds each pixel original; byte drift must fail before QA.
   fs.writeFileSync(target,raw)
   const image=result.overlay.files.find(row=>row.path.endsWith('.png'))
   const file=path.join(f.root,image.path),bytes=fs.readFileSync(file)
   try{fs.appendFileSync(file,'SYNTHETIC drift');await assert.rejects(local.prereviewFridayCarouselQa({root:f.root,episodeArg:f.episode,now:f.now}),/drift|prepare/iu)}finally{fs.writeFileSync(file,bytes);fs.unlinkSync(target);fs.renameSync(saved,target)}
   return
  }
  try{await assert.rejects(local.prereviewFridayCarouselQa({root:f.root,episodeArg:f.episode,now:f.now}),/alias|hardlink|ENOENT|missing|找不到/iu)}finally{if(fs.existsSync(target)||defect==='symlink')fs.unlinkSync(target);fs.renameSync(saved,target)}
 })
 for(const row of before){const p=path.join(f.root,row.rel);assert.equal(hash(fs.readFileSync(p)),row.sha,row.rel);assert.equal(fs.statSync(p).mtimeMs,row.mtime,row.rel)}
 for(const rel of ['ep60/frozen-calls.json','ep60/published-calls.json','ep60/forecast-contracts.json'])assert.equal(fs.existsSync(path.join(f.root,rel)),false)
})
