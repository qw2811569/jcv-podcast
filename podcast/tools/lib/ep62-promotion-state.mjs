import { readCleanupState } from './ep62-copy-cleanup.mjs'
// R3 journal lives outside the immutable R066 version. A pending transaction fails closed.
import fs from './podcast-native-read-fs.mjs'
import path from 'node:path'
import crypto from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
export const PROMOTION_LOG='data/card-jobs/ep62/friday-reselection-promotions.jsonl'
export const PROMOTION_SEALS='data/card-jobs/ep62/promotion-seals'
const digest=bytes=>crypto.createHash('sha256').update(bytes).digest('hex')
const demand=(ok,message)=>{if(!ok)throw Error(`R066_PROMOTION BLOCK: ${message}`)}
function read(root,rel) {
 demand(typeof rel==='string' && !path.isAbsolute(rel) && !rel.split(/[\\/]/u).some(p=>!p || p==='.' || p==='..'),'invalid path')
 const file=path.join(root,rel),stat=fs.lstatSync(file)
 demand(stat.isFile() && !stat.isSymbolicLink() && fs.realpathSync(path.dirname(file))===path.dirname(file),`not regular ${rel}`)
 return fs.readFileSync(file)
}
export function promotionFiles(entry) {
 return Object.keys(entry.outputs).sort().map(rel=>({path:rel,old_sha256:entry.protected_sha256[rel]??null,new_sha256:entry.outputs[rel]}))
}
export function readPromotionState(root,{allowPending=false,verifyLive=true,copyCleanupRecovery=false}={}) {
 if(!fs.existsSync(path.join(root,PROMOTION_LOG))) {
  demand(!fs.existsSync(path.join(root,PROMOTION_SEALS)),'promotion log missing; cannot fall back')
  return null
 }
 const raw=read(root,PROMOTION_LOG).toString(),lines=raw.split('\n')
 demand(lines.at(-1)==='' && [2,3].includes(lines.length),'promotion journal truncated or extra entries')
 const entries=lines.slice(0,-1).map(JSON.parse)
 const registration=read(root,'data/card-jobs/ep62/friday-reselections.jsonl').toString(),parts=registration.split('\n')
 demand(parts.length===2 && parts[1]==='','registration truncated')
 const e=JSON.parse(parts[0]),{sha256,...body}=e
 demand(sha256===digest(JSON.stringify(body)),'registration digest drift')
 demand(read(root,`data/card-jobs/ep62/reselection-versions/${e.subject}/receipt.json`).toString()===registration,'registration seal drift')
 const files=promotionFiles(e)
 demand(files.length===11 && files.every(f=>f.path.startsWith('ep62/')),'promotion artifact set drift')
 demand(isDeepStrictEqual(fs.readdirSync(path.join(root,PROMOTION_SEALS)).sort(),entries.map((_,i)=>`${i+1}.json`).sort()),'promotion seal index drift')
 for(const [i,item] of entries.entries()) {
  const {sha256:hash,...record}=item
  demand(read(root,`${PROMOTION_SEALS}/${i+1}.json`).toString()===JSON.stringify(item)+'\n','promotion record seal drift')
  demand(hash===digest(JSON.stringify(record)) && item.schema_version==='ep62-r066-promotion/v1' && item.episode==='ep62' && item.reselection_sha256===e.sha256 && item.subject===e.subject && isDeepStrictEqual(item.files,files),'promotion record integrity')
  demand(item.stage===(i===0?'PREPARED':'COMPLETED') && item.parent_sha256===(i===0?e.sha256:entries[0].sha256),'promotion stage/parent drift')
  demand(Number.isFinite(Date.parse(item.at)) && Date.parse(item.at)>=Date.parse(i===0?e.frozen_at:entries[0].at),'promotion time drift')
 }
 const completed=entries.length===2
 demand(completed || allowPending,'pending promotion; rerun promote-ep62-reselection to recover')
 const cleanup=readCleanupState(root,{allowPending:copyCleanupRecovery,verifyLive:verifyLive && !copyCleanupRecovery})
 if(verifyLive && completed && !copyCleanupRecovery)for(const f of files)demand(digest(read(root,f.path))===(cleanup?.acceptance.outputs[f.path]??f.new_sha256),`promoted live drift ${f.path}`)
 return {entry:e,entries,files,completed}
}
export const promotionOriginalFile=(promotion,rel)=>promotion && Object.hasOwn(promotion.entry.outputs,rel)?promotion.entry.original_files[rel]??rel:rel
