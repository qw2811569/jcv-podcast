import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {createHash} from 'node:crypto'
import {gunzipSync} from 'node:zlib'
import {fileURLToPath} from 'node:url'
const here=path.dirname(fileURLToPath(import.meta.url))
const repoRoot=path.resolve(here,'../../../..')
const sha=b=>createHash('sha256').update(b).digest('hex')
export const HISTORY_MANIFEST_PIN=Object.freeze({bytes:158136,sha256:'9136d4197512753bd44629cda8ebde56bc06d4d53645b48463de937afe712403'})
function readRegular(root,relative){
 if(typeof relative!=='string'||path.isAbsolute(relative)||relative.includes('\\')||relative.split('/').some(p=>!p||p==='.'||p==='..'))throw Error('HISTORY_PATH')
 let current=path.resolve(root)
 for(const part of [null,...relative.split('/')]){
  if(part!==null)current=path.join(current,part)
  const stat=fs.lstatSync(current)
  if(stat.isSymbolicLink())throw Error('HISTORY_SYMLINK')
 }
 if(fs.realpathSync(current)!==current)throw Error('HISTORY_SYMLINK')
 if(!fs.statSync(current).isFile())throw Error('HISTORY_NOT_FILE')
 return fs.readFileSync(current)
}
// Verify the anchored inventory, compressed package, and every original byte
// before creating a private replay root. Documentary source paths are never read.
function readManifest(fixtureDir){
 const raw=readRegular(fixtureDir,'source-pins.json')
 if(raw.length!==HISTORY_MANIFEST_PIN.bytes||sha(raw)!==HISTORY_MANIFEST_PIN.sha256)throw Error('HISTORY_MANIFEST_DRIFT')
 return JSON.parse(raw)
}
function unpack(fixtureDir,name,pin,rows,maxOutputLength){
 const packed=readRegular(fixtureDir,name)
 if(packed.length!==pin.bytes||sha(packed)!==pin.sha256)throw Error('HISTORY_ARCHIVE_DRIFT')
 const raw=gunzipSync(packed,{maxOutputLength}),blobs=new Map()
 let offset=0
 for(const row of rows){
  const bytes=raw.subarray(offset,offset+row.bytes);offset+=row.bytes
  if(bytes.length!==row.bytes||sha(bytes)!==row.sha256)throw Error('HISTORY_BYTES_DRIFT')
  blobs.set(row.sha256,bytes)
 }
 if(offset!==raw.length)throw Error('HISTORY_ARCHIVE_DRIFT')
 return blobs
}
function inventory(rows,blobs,sourceRepo){
 const files=new Map()
 for(const row of rows){
  const bytes=row.reuse?readRegular(sourceRepo,row.reuse):blobs.get(row.sha256)
  if(!bytes||bytes.length!==row.bytes||sha(bytes)!==row.sha256)throw Error(`HISTORY_BYTES_DRIFT: ${row.path}`)
  files.set(row.path,bytes)
 }
 return files
}
export function verifyHistoryFixture({fixtureDir=here,sourceRepo=repoRoot}={}){
 const manifest=readManifest(fixtureDir)
 const blobs=unpack(fixtureDir,'bytes.json.gz',manifest.archive,manifest.blobs,100*1024*1024)
 return {manifest,files:inventory(manifest.files,blobs,sourceRepo),registeredFiles:inventory(manifest.registered_files,blobs,sourceRepo)}
}
export function verifyWarningHistory({fixtureDir=here,sourceRepo=repoRoot}={}){
 const manifest=readManifest(fixtureDir)
 const blobs=unpack(fixtureDir,'warning-history.json.gz',manifest.warning_archive,manifest.warning_blobs,150*1024*1024)
 return inventory(manifest.warning_files,blobs,sourceRepo)
}
function copyFiles(root,files){
 for(const [relative,bytes] of files){
  const target=path.join(root,relative)
  fs.mkdirSync(path.dirname(target),{recursive:true})
  if(fs.existsSync(target)){
   if(!fs.readFileSync(target).equals(bytes))throw Error(`HISTORY_TARGET_DRIFT: ${relative}`)
  }else fs.writeFileSync(target,bytes,{flag:'wx'})
 }
}
export function copyWarningHistory(root){copyFiles(root,verifyWarningHistory())}
let cache
export function historicalBytes(relative){
 cache??=verifyHistoryFixture()
 const bytes=cache.files.get(relative)
 if(!bytes)throw Error(`HISTORY_MISSING: ${relative}`)
 return Buffer.from(bytes)
}
function createFixture(lifecycle,registered){
 cache??=verifyHistoryFixture()
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'ep62-history-'))
 const cleanup=()=>fs.rmSync(root,{recursive:true,force:true})
 try{
  copyFiles(root,registered?cache.registeredFiles:cache.files)
  lifecycle.after(cleanup)
  return root
 }catch(error){cleanup();throw error}
}

export const createHistoryFixture=lifecycle=>createFixture(lifecycle,false)
export const createRegisteredHistoryFixture=lifecycle=>createFixture(lifecycle,true)
