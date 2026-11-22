// The full lane imports exact evidence; the independent receipt is never edited.
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { resolveFridayCardLifecycle } from './research-card-lane.mjs'
const sha = raw => crypto.createHash('sha256').update(raw).digest('hex')
export const fullCardDirectory = ep => `data/card-jobs/${ep}/full-episode`
export const fullCardImportPath = ep => `${fullCardDirectory(ep)}/research-import.json`
const safe = (root,rel) => {
 if (typeof rel!=='string'||path.isAbsolute(rel)||rel.split(/[\\/]/u).some(p=>!p||p==='.'||p==='..'))throw Error('CARD_IMPORT_PATH')
 let file=path.resolve(root)
 for(const part of rel.split('/')){file=path.join(file,part);if(fs.existsSync(file)&&fs.lstatSync(file).isSymbolicLink())throw Error('CARD_IMPORT_SYMLINK')}
 return file
}
const raw = (root,rel) => fs.readFileSync(safe(root,rel))
const json = (root,rel) => JSON.parse(raw(root,rel))
// Only additive scope extensions qualify. Every original object/value remains
// exact; original array members cannot be replaced or dropped. Audit history
// additionally retains its original ordered prefix.
function extension(before,after) {
 if(isDeepStrictEqual(before,after))return true
 if(Array.isArray(before)){
  if(!Array.isArray(after))return false
  const used=new Set()
  return before.every(v=>{const i=after.findIndex((candidate,index)=>!used.has(index)&&isDeepStrictEqual(v,candidate));if(i<0)return false;used.add(i);return true})
 }
 if(before&&typeof before==='object')return after&&typeof after==='object'&&!Array.isArray(after)&&Object.entries(before).every(([k,v])=>extension(v,after[k]))
 return false
}
export function importedResearchHash(root,ep,rel) {
 const file=safe(root,fullCardImportPath(ep))
 if(!fs.existsSync(file))return null
 const imported=json(root,fullCardImportPath(ep)),ref=imported.shared?.[rel]
 if(!ref)return null
 const original=raw(root,ref.path)
 if(sha(original)!==ref.sha256)throw Error('CARD_IMPORT_ARCHIVE_DRIFT')
 const before=JSON.parse(original),after=json(root,rel)
 if(rel.endsWith('/card-qa.config.json') && !isDeepStrictEqual(Object.keys(before).sort(),Object.keys(after).sort()))throw Error('CARD_IMPORT_QA_GLOBAL_CHANGED')
 if(rel.endsWith('/card-render-receipt.json')) {
  // Scope extension records a new timestamp and the enlarged manifest hash;
  // the fixed Friday descriptor is checked independently by the dispatcher.
  if(!isDeepStrictEqual((after.audit_history??[]).slice(0,(before.audit_history??[]).length),before.audit_history??[]))throw Error('CARD_IMPORT_AUDIT_PREFIX_CHANGED')
  after.recorded_at=before.recorded_at
  if(before.source_hashes?.['deliverables.json'])after.source_hashes['deliverables.json']=before.source_hashes['deliverables.json']
 }
 if(!extension(before,after))throw Error(`CARD_IMPORT_RESEARCH_EVIDENCE_CHANGED ${rel}`)
 return ref.sha256
}
export function readResearchImport(root,ep) {
 const imported=json(root,fullCardImportPath(ep))
 const scope=resolveFridayCardLifecycle(root,ep)
 if(imported.schema_version!=='research-card-full-import/v1'||imported.episode!==ep||!scope.owner
   ||imported.receipt.path!==`${scope.directory}/latest.json`||sha(raw(root,imported.receipt.path))!==imported.receipt.sha256)throw Error('CARD_IMPORT_RECEIPT_DRIFT')
 const receipt=json(root,imported.receipt.path)
 if(!Number.isInteger(imported.attempts)||imported.attempts!==receipt.attempts||imported.attempts<0||imported.attempts>2)throw Error('CARD_IMPORT_BUDGET_DRIFT')
 for(const [rel,hash]of Object.entries(imported.protected_sha256))if(sha(raw(root,rel))!==hash)throw Error(`CARD_IMPORT_PROTECTED_CHANGED ${rel}`)
 for(const rel of Object.keys(imported.shared))importedResearchHash(root,ep,rel)
 return imported
}
export function sealResearchImport(root,ep,state,hashes) {
 const rounds=[state.inherited_attempts??0,...(state.model_usage_history??[]).filter(x=>['claude-card-production','codex-card-review','claude-final-review'].includes(x.label)).map(x=>x.attempt),...Object.values(state.release_attestation_provenance??{}).map(x=>x.round)].filter(Number.isInteger)
 if(!Number.isInteger(state.attempts)||state.attempts<Math.max(0,...rounds)||state.attempts>2)throw Error('CARD_IMPORT_BUDGET_INVALID')
 const file=safe(root,fullCardImportPath(ep))
 if(fs.existsSync(file))return readResearchImport(root,ep)
 const lifecycle=resolveFridayCardLifecycle(root,ep),dir=fullCardDirectory(ep)
 const protectedHashes={...hashes,...Object.fromEntries([`${lifecycle.directory}/latest.json`,lifecycle.owner,lifecycle.receipt,...state.review_paths,...state.draft_review_paths].map(rel=>[rel,sha(raw(root,rel))]))}
 const shared={}
 for(const name of ['card-process-receipt.json','card-render-receipt.json','visual-signoff.json','card-qa.config.json']) {
  const rel=`${ep}/${name}`,content=raw(root,rel),copy=`${dir}/research-proof/${name}`
  fs.mkdirSync(path.dirname(safe(root,copy)),{recursive:true})
  try{fs.writeFileSync(safe(root,copy),content,{flag:'wx'})}catch(e){if(e.code!=='EEXIST'||!raw(root,copy).equals(content))throw e}
  shared[rel]={path:copy,sha256:sha(content)};delete protectedHashes[name]
 }
 const value={schema_version:'research-card-full-import/v1',episode:ep,receipt:{path:`${lifecycle.directory}/latest.json`,sha256:sha(raw(root,`${lifecycle.directory}/latest.json`))},attempts:state.attempts,shared,protected_sha256:protectedHashes}
 fs.writeFileSync(file,JSON.stringify(value,null,2)+'\n',{flag:'wx'})
 return readResearchImport(root,ep)
}
