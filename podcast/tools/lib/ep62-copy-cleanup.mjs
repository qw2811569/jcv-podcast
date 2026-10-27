// R067/R068 append-only revision chain; independent of R064/R066 resolvers to avoid recursive verification.
import fs from './podcast-native-read-fs.mjs'
import { isNativeReadContextError } from './podcast-native-read-context.mjs'
import path from 'node:path'
import crypto from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { cleanupFridayCopy, verifyCopyDataTokens } from './friday-copy-cleanup-text.mjs'
export const CLEANUP_LOG='data/card-jobs/ep62/friday-copy-cleanups.jsonl'
export const CLEANUP_VERSIONS='data/card-jobs/ep62/copy-cleanup-versions'
export const R067_LINE_SHA256='0648a685cc0b903f0421e3751d7de62e63eb9bc10a95f1717144da6a54b13316'
export const R068_LINE_SHA256='20b4950e8b47cf8ec1b42e296fa88bd9372084daf84960bd8eeb3a6875d2d163'
export const digest=raw=>crypto.createHash('sha256').update(raw).digest('hex')
export const json=value=>JSON.stringify(value,null,2)+'\n'
const demand=(ok,message)=>{if(!ok)throw Error(`R067_COPY BLOCK: ${message}`)}
export function readCleanupBytes(root,rel) {
 demand(typeof rel==='string' && !path.isAbsolute(rel) && !rel.split(/[\\/]/u).some(p=>!p || p==='.' || p==='..'),'invalid path')
 const file=path.join(root,rel),stat=fs.lstatSync(file)
 demand(stat.isFile() && !stat.isSymbolicLink() && stat.size>0 && fs.realpathSync(path.dirname(file))===path.dirname(file),`not regular ${rel}`)
 return fs.readFileSync(file)
}
export const cleanupHash=(root,rel)=>digest(readCleanupBytes(root,rel))
const read=(root,rel)=>JSON.parse(readCleanupBytes(root,rel))
const canonical=x=>Array.isArray(x)?x.map(canonical):x && typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])])):x
export const cleanupSubject=a=>digest(JSON.stringify(canonical(Object.fromEntries(Object.entries(a).filter(([k])=>!['subject','reviews'].includes(k))))))
export function verifyR067Authority(root) {
 const lines=readCleanupBytes(root,'decisions/owner-rulings.jsonl').toString().split('\n')
 demand(digest(lines[64]+'\n')===R067_LINE_SHA256 && JSON.parse(lines[64]).id==='R067','owner line 65 LF SHA drift')
 return {ruling:'R067',line:65,line_sha256:R067_LINE_SHA256}
}
export function verifyCopyAuthority(root,ruling='R067') {
 if(ruling==='R067')return verifyR067Authority(root)
 demand(ruling==='R068','unsupported ruling')
 const lines=readCleanupBytes(root,'decisions/owner-rulings.jsonl').toString().split('\n')
 demand(digest(lines[65]+'\n')===R068_LINE_SHA256 && JSON.parse(lines[65]).id==='R068','owner line 66 LF SHA drift')
 return {ruling:'R068',line:66,line_sha256:R068_LINE_SHA256}
}
// Protect all earlier review subjects and retained bytes; the journal prefix is pinned separately.
export function parentCleanupProtected(root,state) {
 const protectedFiles={}
 for(const revision of state?.revisions??[]) {
  const a=revision.acceptance,e=revision.entries[0]
  for(const rel of [e.acceptance.path,...Object.values(a.before_files),...Object.values(a.candidate_files),a.qa.path,...a.reviews.map(r=>r.path),...revision.entries.map((_,i)=>`${CLEANUP_VERSIONS}/${a.subject}/${i+1}.json`)])protectedFiles[rel]=cleanupHash(root,rel)
 }
 return protectedFiles
}
export function cleanupSnapshot(root,before,outputs,files) {
 return {...before,card_html_sha256:outputs[before.card_source],assets:before.assets.map(a=>{
  const rel=`${path.posix.dirname(before.card_source)}/${a.file}`
  return {...a,sha256:outputs[rel],bytes:readCleanupBytes(root,files[rel]).length}
 })}
}
const signature=(text,key)=>{
 const plain=text.replace(/```[^\n]*\n[\s\S]*?```/gu,'').replace(/^>.*$/gmu,'')
 const matches=[...plain.matchAll(new RegExp(`^${key}: *([^\\s]+) *$`,'gmu'))]
 return matches.length===1?matches[0][1]:null
}
export function checkCleanupAcceptance(root,a,{reviews=true,verifyBefore=true,parentState=null}={}) {
 const ruling=a.ruling
 demand(['R067','R068'].includes(ruling) && a.schema_version===`ep62-${ruling.toLowerCase()}-copy-acceptance/v1` && a.episode==='ep62','schema/scope')
 if(ruling==='R068') {
  parentState??=readCleanupState(root,{verifyLive:false})
  demand(parentState?.completed && a.parent_entry_sha256===parentState.entry.sha256,'R068 completed parent drift')
  demand(a.parent_prefix_sha256===digest(parentState.entries.map(e=>JSON.stringify(e)+'\n').join('')),'parent prefix drift')
  demand(Date.parse(a.prepared_at)>=Date.parse(parentState.entry.at),'preparation precedes parent')
 }
 demand(a.subject===cleanupSubject(a),'subject digest drift')
 demand(isDeepStrictEqual(a.authority,verifyCopyAuthority(root,ruling)),'copy authority drift')
 demand(Number.isFinite(Date.parse(a.prepared_at)),'invalid preparation time')
 const reg='data/card-jobs/ep62/friday-reselections.jsonl',prom='data/card-jobs/ep62/friday-reselection-promotions.jsonl'
 demand(cleanupHash(root,reg)===a.r066_registration_sha256 && cleanupHash(root,prom)===a.r066_promotion_sha256,'R066 registration/promotion bytes drift')
 const e=read(root,reg),{sha256,...body}=e
 demand(sha256===digest(JSON.stringify(body)) && e.sha256===a.r066_entry_sha256,'R066 entry drift')
 const promotion=readCleanupBytes(root,prom).toString().trimEnd().split('\n').map(JSON.parse).at(-1)
 demand(promotion.stage==='COMPLETED' && promotion.reselection_sha256===e.sha256,'R066 promotion incomplete')
 const oldPub=read(root,ruling==='R068'?parentState.acceptance.candidate_files['ep62/published-calls.json']:e.files['ep62/published-calls.json']),html=oldPub.card_source,card=`${path.posix.dirname(html)}/card-data.json`
 demand(oldPub.published_at===null && html.startsWith('ep62/下週族群風向/'),'published/scope')
 const targets=[html,...oldPub.assets.map(x=>`${path.posix.dirname(html)}/${x.file}`),'ep62/published-calls.json'].sort()
 demand(targets.length===6,'requires four pages/HTML/snapshot')
 for(const key of ['outputs','before_sha256','before_files','candidate_files'])demand(isDeepStrictEqual(Object.keys(a[key]).sort(),targets),`${key} keyset drift`)
 const expectedProtected={...Object.fromEntries(Object.entries(e.outputs).filter(([r])=>!targets.includes(r)))}
 for(const [r,h] of Object.entries(e.outputs))expectedProtected[e.files[r]]=h
 for(const [r,h] of Object.entries(e.protected_sha256))expectedProtected[e.original_files[r]]=h
 Object.assign(expectedProtected,parentCleanupProtected(root,parentState))
 demand(isDeepStrictEqual(a.protected_sha256,expectedProtected),'protected set drift')
 for(const [r,h] of Object.entries(a.protected_sha256))demand(cleanupHash(root,r)===h,`protected drift ${r}`)
 const prefix=a.directory
 demand(new RegExp(`^data/card-jobs/ep62/${ruling.toLowerCase()}-candidates/[^/]+$`,'u').test(prefix),'candidate namespace')
 for(const rel of targets) {
  demand(a.before_files[rel]===`${prefix}/before/${rel}` && a.candidate_files[rel]===`${prefix}/after/${rel}`,'archive path drift')
  demand(a.before_sha256[rel]===(parentState?.acceptance.outputs[rel]??e.outputs[rel]) && cleanupHash(root,a.before_files[rel])===a.before_sha256[rel],`before archive drift ${rel}`)
  demand(cleanupHash(root,a.candidate_files[rel])===a.outputs[rel],`candidate drift ${rel}`)
  if(verifyBefore)demand(cleanupHash(root,rel)===a.before_sha256[rel],`live before drift ${rel}`)
 }
 const proof=verifyCopyDataTokens(readCleanupBytes(root,a.before_files[html]).toString(),readCleanupBytes(root,a.candidate_files[html]).toString(),readCleanupBytes(root,e.files[card]),readCleanupBytes(root,card),{ruling})
 demand(isDeepStrictEqual(a.data_token_proof,proof),'data token receipt drift')
 if(ruling==='R068') {
  const originalCard=read(root,card)
  demand(a.metadata?.face_policy==='R068_NO_EXPLANATIONS' && a.metadata.removed_face_html===readCleanupBytes(root,a.before_files[html]).toString() && isDeepStrictEqual(a.metadata.historical_disclosure,originalCard.q4_disclosure) && isDeepStrictEqual(a.metadata.price_windows,originalCard.dates),'off-card metadata drift')
 }
 demand(isDeepStrictEqual(read(root,a.candidate_files['ep62/published-calls.json']),cleanupSnapshot(root,oldPub,a.outputs,a.candidate_files)),'calls/contracts/population or snapshot metadata changed')
 const qa=read(root,a.qa.path)
 demand(a.qa.path===`${prefix}/render-qa.json` && cleanupHash(root,a.qa.path)===a.qa.sha256,'QA receipt drift')
 demand(isDeepStrictEqual(qa.outputs,Object.fromEntries(Object.entries(a.outputs).filter(([r])=>r.endsWith('.png') || r===html))),'QA output hashes drift')
 demand(isDeepStrictEqual(qa.geometry?.map(g=>g.role),['cover','opening','matrix','quadrants']) && qa.geometry.every(g=>g.width===1080 && g.height===1080 && Number.isFinite(g.overflow) && g.overflow<=0 && Number.isFinite(g.footerBottom) && g.footerBottom>=25),'render geometry')
 demand(isDeepStrictEqual(qa.fonts?.map(f=>f.family).sort(),['Gloock','Noto Sans TC','Noto Serif TC','PlexMono','PlexMonoB']) && qa.fonts.every(f=>f.status==='loaded'),'font fallback/unloaded')
 for(const rel of targets.filter(r=>r.endsWith('.png'))) {
  const b=readCleanupBytes(root,a.candidate_files[rel])
  demand(b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])) && b.readUInt32BE(16)===1080 && b.readUInt32BE(20)===1080,'invalid 1080 PNG')
 }
 const reviewErrors=[]
 for(const reviewer of ['Codex','Claude']) {
  const matches=a.reviews?.filter(r=>r.reviewer===reviewer)??[]
  if(matches.length!==1){reviewErrors.push(`${reviewer} ACCEPT missing`);continue}
  const r=matches[0]
  demand(r.path.startsWith(`${prefix}/`) && cleanupHash(root,r.path)===r.sha256,'review SHA/path drift')
  const text=readCleanupBytes(root,r.path).toString()
  demand(signature(text,'REVIEWER')===reviewer && signature(text,'CARD_REVIEW_VERDICT')==='ACCEPT' && signature(text,'CARD_SUBJECT_SHA256')===a.subject && signature(text,'COPY_VISUAL_1080_240')==='PASS',`${reviewer} signature/subject/visual drift`)
 }
 demand((a.reviews??[]).every(r=>['Codex','Claude'].includes(r.reviewer)),'unknown reviewer')
 if(reviews)demand(reviewErrors.length===0,reviewErrors.join('; '))
 return {html,card,oldPub,targets,review_errors:reviewErrors,data_tokens:'PASS',authority:'PASS',archives:'PASS',render:'PASS'}
}
export function readCleanupState(root,{allowPending=false,verifyLive=true}={}) {
 if(!fs.existsSync(path.join(root,CLEANUP_LOG))) {
  demand(!fs.existsSync(path.join(root,CLEANUP_VERSIONS)),'cleanup chain missing; no fallback')
  return null
 }
 const raw=readCleanupBytes(root,CLEANUP_LOG).toString(),parts=raw.split('\n')
 demand(parts.at(-1)==='' && parts.length>=2,'cleanup log truncated/extra records')
 const entries=parts.slice(0,-1).map(JSON.parse),revisions=[]
 let state=null,cursor=0
 while(cursor<entries.length) {
  const e=entries[cursor],pair=entries.slice(cursor,cursor+2),dir=`${CLEANUP_VERSIONS}/${e.subject}`
  demand(e.stage==='PREPARED' && !revisions.some(r=>r.acceptance.subject===e.subject),'cleanup repeated subject/stage drift')
  demand(e.ruling===(cursor===0?'R067':'R068'),'cleanup ruling order drift')
  demand(isDeepStrictEqual(fs.readdirSync(path.join(root,dir)).sort(),pair.map((_,i)=>`${i+1}.json`)),'cleanup seal index drift')
  demand(cleanupHash(root,e.acceptance.path)===e.acceptance.sha256,'sealed acceptance drift')
  const a=read(root,e.acceptance.path),v=checkCleanupAcceptance(root,a,{verifyBefore:false,parentState:state})
  for(const [i,item] of pair.entries()) {
   const {sha256,...body}=item
   demand(parts[cursor+i]===JSON.stringify(item),'cleanup journal bytes drift')
   demand(sha256===digest(JSON.stringify(body)) && item.schema_version===`ep62-${a.ruling.toLowerCase()}-copy-cleanup/v1` && item.stage===(i===0?'PREPARED':'COMPLETED') && item.subject===e.subject && item.parent_sha256===(i===0?(state?.entry.sha256??e.r066_entry_sha256):e.sha256),'cleanup stage/parent/digest drift')
   demand(readCleanupBytes(root,`${dir}/${i+1}.json`).toString()===JSON.stringify(item)+'\n','cleanup seal drift')
   demand(item.acceptance.path===e.acceptance.path && item.acceptance.sha256===e.acceptance.sha256,'cleanup acceptance reference drift')
   const authorityKey=a.ruling.toLowerCase()+'_line_sha256'
   demand(item.episode==='ep62' && item.ruling===a.ruling && item[authorityKey]===a.authority.line_sha256 && Number.isFinite(Date.parse(item.at)) && Date.parse(item.at)>=Date.parse(i===0?a.prepared_at:pair[0].at),'cleanup scope/time/authority drift')
   demand(item.subject===a.subject && item.r066_entry_sha256===a.r066_entry_sha256 && isDeepStrictEqual(item.outputs,a.outputs) && isDeepStrictEqual(item.before_sha256,a.before_sha256),'cleanup subject/base/output drift')
  }
  const completed=pair.length===2
  demand(completed || allowPending,'pending cleanup; resume apply-ep62-copy-cleanup')
  revisions.push({entries:pair,entry:pair.at(-1),acceptance:a,completed})
  state={entries:entries.slice(0,cursor+pair.length),entry:pair.at(-1),acceptance:a,completed,revisions:[...revisions],...v}
  cursor+=pair.length
 }
 demand(isDeepStrictEqual(fs.readdirSync(path.join(root,CLEANUP_VERSIONS)).sort(),revisions.map(r=>r.acceptance.subject).sort()),'cleanup version index drift')
 if(verifyLive && state.completed)for(const [r,h] of Object.entries(state.acceptance.outputs))demand(cleanupHash(root,r)===h,`live cleanup drift ${r}`)
 return state
}

export function overlayCleanup(root,view,{recovery=false}={}) {
 const state=readCleanupState(root,{allowPending:recovery,verifyLive:!recovery})
 if(!state || recovery)return view
 demand(view.reselection?.sha256===state.acceptance.r066_entry_sha256,'resolver R066 parent drift')
 const a=state.acceptance
 return {...view,copy_cleanup:state.entry,outputs:{...view.outputs,...a.outputs},artifact_files:{...view.artifact_files,...Object.fromEntries(state.targets.map(r=>[r,r]))},snapshot:read(root,'ep62/published-calls.json')}
}
function append(root,a,acceptedPath,stage,parent,now) {
 const record={schema_version:`ep62-${a.ruling.toLowerCase()}-copy-cleanup/v1`,episode:'ep62',ruling:a.ruling,stage,at:now.toISOString(),subject:a.subject,[a.ruling.toLowerCase()+'_line_sha256']:a.authority.line_sha256,r066_entry_sha256:a.r066_entry_sha256,parent_sha256:parent,acceptance:{path:acceptedPath,sha256:cleanupHash(root,acceptedPath)},before_sha256:a.before_sha256,outputs:a.outputs}
 record.sha256=digest(JSON.stringify(record));const raw=JSON.stringify(record)+'\n',dir=path.join(root,CLEANUP_VERSIONS,a.subject)
 fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(path.join(dir,stage==='PREPARED'?'1.json':'2.json'),raw,{flag:'wx'})
 const fd=fs.openSync(path.join(root,CLEANUP_LOG),!fs.existsSync(path.join(root,CLEANUP_LOG))?'ax':'a')
 try{fs.writeFileSync(fd,raw);fs.fsyncSync(fd)}finally{fs.closeSync(fd)}
 return record
}
export function applyCleanup({podcastDir,acceptedPath,check=false,onWrite=()=>{},now=new Date()}={}) {
 const root=path.resolve(podcastDir),lock=path.join(root,'data/card-jobs/ep62/.r067-copy-writer');let owns=false
 try {
  if(!check){fs.mkdirSync(lock);owns=true}else demand(!fs.existsSync(lock),'writer active')
  demand(/^data\/card-jobs\/ep62\/r06[78]-candidates\//u.test(acceptedPath??''),'acceptance namespace')
  const a=read(root,acceptedPath),state=readCleanupState(root,{allowPending:true,verifyLive:false})
  const resuming=state?.acceptance.subject===a.subject
  if(resuming)demand(state.revisions.at(-1).entries[0].acceptance.path===acceptedPath,'acceptance path drift')
  else demand(!state || (state.completed && a.ruling==='R068' && a.parent_entry_sha256===state.entry.sha256),'second cleanup parent drift')
  const parentState=resuming?(state.revisions.length>1?{...state,...state.revisions.at(-2),entries:state.entries.slice(0,-state.revisions.at(-1).entries.length),revisions:state.revisions.slice(0,-1)}:null):state
  const result=checkCleanupAcceptance(root,a,{reviews:false,verifyBefore:!resuming,parentState})
  for(const [r,h] of Object.entries(a.outputs)) {
   const actual=cleanupHash(root,r)
   demand(actual===a.before_sha256[r] || (resuming && actual===h),`third live bytes ${r}`)
   if(resuming && state.completed)demand(actual===h,`completed live drift ${r}`)
  }
  if(check)return {status:result.review_errors.length?'WAITING_CLAUDE_ACCEPT':'PASS',subject:a.subject,checks:{data_tokens:'PASS',authority:'PASS',archives:'PASS',render:'PASS',base:'PASS',live:'PASS'},review_errors:result.review_errors,resume:!!resuming && !state.completed}
  demand(result.review_errors.length===0,result.review_errors.join('; '))
  demand(Number.isFinite(now.valueOf()) && now.valueOf()>=Date.parse(a.prepared_at),'writer time precedes preparation')
  if(resuming && state.completed){readCleanupState(root);return {status:'ALREADY_APPLIED',subject:a.subject}}
  const prepared=(resuming?state.revisions.at(-1).entries[0]:null)??append(root,a,acceptedPath,'PREPARED',parentState?.entry.sha256??a.r066_entry_sha256,now)
  for(const rel of Object.keys(a.outputs)) {
   if(cleanupHash(root,rel)!==a.outputs[rel]) {
    const target=path.join(root,rel),tmp=`${target}.r067-${crypto.randomBytes(8).toString('hex')}.tmp`
    fs.copyFileSync(path.join(root,a.candidate_files[rel]),tmp,fs.constants.COPYFILE_EXCL)
    const fd=fs.openSync(tmp,'r');try{fs.fsyncSync(fd)}finally{fs.closeSync(fd)}
    fs.renameSync(tmp,target)
   }
   onWrite(rel)
  }
  for(const [r,h] of Object.entries(a.outputs))demand(cleanupHash(root,r)===h,`final live drift ${r}`)
  append(root,a,acceptedPath,'COMPLETED',prepared.sha256,now);readCleanupState(root)
  return {status:'APPLIED',subject:a.subject,receipt:CLEANUP_LOG,outputs:a.outputs}
 }catch(error){ if (isNativeReadContextError(error)) throw error;return {status:'BLOCKED',error:error.message}}
 finally{if(owns)fs.rmdirSync(lock)}
}
export { cleanupFridayCopy }
