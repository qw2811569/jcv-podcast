import { resolveFridayCardLifecycle } from './research-card-lane.mjs'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
const alive = pid => {try {process.kill(pid,0);return true}catch(e){return e.code==='EPERM'}}
// Shared with the existing card runner. Nested producer/renderer calls inherit
// a random capability, rather than a force/bypass boolean or a second lock.
export function acquireCardWriter(root,episode,{lease=process.env.JCV_CARD_WRITER_LEASE}={}) {
 if(!/^ep\d+$/u.test(episode??''))throw Error('EPISODE_INVALID')
 resolveFridayCardLifecycle(root,episode)
 const dir=path.join(root,'data/card-jobs',episode),lock=path.join(dir,'.worker-lock')
 const created = [path.join(root,'data'),path.join(root,'data/card-jobs'),dir].filter(p=>!fs.existsSync(p))
 fs.mkdirSync(dir,{recursive:true})
 if(fs.existsSync(lock)) {
  if(fs.lstatSync(lock).isSymbolicLink()||!fs.lstatSync(lock).isDirectory())throw Error('CARD_WRITER_LOCK_INVALID')
  const owner=JSON.parse(fs.readFileSync(path.join(lock,'owner.json'),'utf8'))
  if(lease && /^[a-f0-9]{64}$/u.test(lease) && owner.lease===lease && alive(owner.pid))return {lease,release:()=>{}}
  return null
 }
 try {fs.mkdirSync(lock)}catch(e){if(e.code==='EEXIST')return null;throw e}
 const token=crypto.randomBytes(32).toString('hex')
 fs.writeFileSync(path.join(lock,'owner.json'),JSON.stringify({pid:process.pid,started_at:new Date().toISOString(),lease:token})+'\n',{flag:'wx',mode:0o600})
 return {lease:token,release:()=>{const owner=JSON.parse(fs.readFileSync(path.join(lock,'owner.json'),'utf8'));if(owner.lease!==token||owner.pid!==process.pid)throw Error('CARD_WRITER_OWNER_CHANGED');fs.rmSync(lock,{recursive:true});for(const parent of created.reverse()){try{fs.rmdirSync(parent)}catch(e){if(!['ENOTEMPTY','ENOENT','EEXIST'].includes(e.code))throw e}}}}
}
export async function withCardWriter(root,episode,fn,options) {
 const writer=acquireCardWriter(root,episode,options)
 if(!writer)return {status:'WORKER_BUSY'}
 try{return {value:await fn(writer.lease)}}finally{writer.release()}
}
