// One same-role correction may consume an original, settled REJECT. This module
// records admission and one launch intent; it never calls a model or promotes cards.
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { isDeepStrictEqual as equal } from 'node:util'
import { resolveFridayCardGeneration, readFridayGenerationArchive } from './friday-card-generation.mjs'
import { readFridayReviewPair } from './friday-review-pair-journal.mjs'
import { inspectFridayTypedRepairFindings } from './friday-typed-repair-findings.mjs'
import { writeFridayArchiveOnce } from './friday-archive-write-once.mjs'
import { fridayCardsWindow } from './friday-cards-policy.mjs'
const hash=bytes=>crypto.createHash('sha256').update(bytes).digest('hex')
const launchCapabilities=new WeakMap()
const encoded=value=>Buffer.from(JSON.stringify(value,null,2)+'\n')
const insist=(ok,code)=>{if(!ok)throw Error(`FRIDAY_REPAIR_${code}`)}
function relative(rel){insist(typeof rel==='string'&&rel&&!path.isAbsolute(rel)&&!rel.includes('\\')&&!rel.includes('\0')&&rel.split('/').every(x=>x&&x!=='.'&&x!=='..'),'PATH');return rel}
// Descriptor-relative traversal pins every parent and rejects aliases on reads
// as well as creation. A named inode must still match after the bytes are read.
function parent(root,rel,callback){
 relative(rel);insist(path.resolve(root)===fs.realpathSync(root),'ROOT_ALIAS');const fds=[]
 try{
  let fd=fs.openSync(root,fs.constants.O_RDONLY|fs.constants.O_DIRECTORY|fs.constants.O_NOFOLLOW);fds.push(fd)
  const parts=rel.split('/')
  for(const part of parts.slice(0,-1)){fd=fs.openSync(`/proc/self/fd/${fd}/${part}`,fs.constants.O_RDONLY|fs.constants.O_DIRECTORY|fs.constants.O_NOFOLLOW);fds.push(fd)}
  return callback(`/proc/self/fd/${fd}/${parts.at(-1)}`,fd)
 }finally{for(const fd of fds.reverse())fs.closeSync(fd)}
}
function raw(root,rel){return parent(root,rel,name=>{
 const fd=fs.openSync(name,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK)
 try{const before=fs.fstatSync(fd);insist(before.isFile()&&before.nlink===1,'FILE_ALIAS');const bytes=fs.readFileSync(fd),after=fs.fstatSync(fd),named=fs.lstatSync(name);insist(['dev','ino','nlink','size','mtimeMs','ctimeMs'].every(k=>before[k]===after[k]&&after[k]===named[k]),'READ_DRIFT');insist(bytes.length>0,'EMPTY');return bytes}finally{fs.closeSync(fd)}
})}
function exists(root,rel){return parent(root,rel,name=>{try{fs.lstatSync(name);return true}catch(e){if(e.code==='ENOENT')return false;throw e}})}
const ref=(name,bytes)=>({path:name,sha256:hash(bytes),bytes:bytes.length})
function parse(bytes){
 const text=bytes.toString('utf8');insist(Buffer.from(text).equals(bytes),'UTF8');const value=JSON.parse(text),stack=[]
 for(const token of text.matchAll(/"(?:\\[\s\S]|[^"\\])*"|[{}\[\],:]/gu)){
  const part=token[0],frame=stack.at(-1)
  if(part==='{')stack.push({keys:new Set(),key:true})
  else if(part==='[')stack.push({keys:null})
  else if(part==='}'||part===']')stack.pop()
  else if(frame?.keys){if(part===',')frame.key=true;else if(part===':')frame.key=false;else if(part.startsWith('"')&&frame.key){const key=JSON.parse(part);insist(!frame.keys.has(key),'DUPLICATE_KEY');frame.keys.add(key)}}
 }
 return value
}
function admission(options){
 const pair=readFridayReviewPair(options),typed=inspectFridayTypedRepairFindings(options)
 insist(pair.attempt===1&&typed.status==='TYPED_FINDINGS_VERIFIED'&&typed.valid_defects.length>0&&typed.blockers.length===0,'NO_BOUND_REJECT')
 insist(equal(pair.journal_ref,typed.journal_ref)&&pair.reviews.some(r=>r.verdict==='REJECT'),'PARENT_PAIR')
 // Numeric pointer diagnostics can still locate metadata/layout values. Only
 // the renderer-bound text contract currently has a paid correction adapter.
 insist(typed.valid_defects.every(d=>d.kind==='json_text_mismatch/v1'),'UNSUPPORTED_CORRECTION')
 const candidateRaw=raw(options.root,pair.candidate_ref.path)
 insist(equal(ref(pair.candidate_ref.path,candidateRaw),pair.candidate_ref),'CANDIDATE_DRIFT')
 const candidate=parse(candidateRaw),airDate=pair.role==='friday_carousel'?candidate.authority.air_date:candidate.air_date
 const now=options.now??new Date();insist(now instanceof Date&&Number.isFinite(+now),'NOW')
 insist(fridayCardsWindow({airDate,now}).canProduce,'DEADLINE')
 const directory=path.posix.dirname(path.posix.dirname(pair.journal_ref.path))
 const stateRaw=raw(options.root,`${directory}/latest.json`),state=parse(stateRaw)
 const runnerProtocol=pair.role==='friday_carousel'?'friday-single-draft/v2':'friday-final-candidate/v1'
 const terminal=state.terminal_review_pair
 const terminalBound=terminal&&typeof terminal==='object'&&!Array.isArray(terminal)
  &&Object.keys(terminal).every(key=>['path','sha256','bytes'].includes(key))
  &&terminal.path===pair.journal_ref.path&&terminal.sha256===pair.journal_ref.sha256
  &&(!Object.hasOwn(terminal,'bytes')||terminal.bytes===pair.journal_ref.bytes)
 insist(state.attempts===pair.attempt&&[pair.protocol,runnerProtocol].includes(state.review_protocol)&&terminalBound
  &&state.formal!==true&&!['CARDS_VERIFIED','ALREADY_VERIFIED'].includes(state.status),'RUNNER_IDENTITY')
 insist(state.pending_model_launch==null&&state.active_child==null&&state.model_usage_history_incomplete!==true
  &&equal(state.model_usage_history,pair.usage_history),'RUNNER_USAGE')
 insist(equal(state.source_sha256,pair.source_sha256)&&equal(state.draft_review_paths,pair.review_paths)
  &&equal(state.draft_review_provenance,Object.fromEntries(pair.reviews.map(r=>[r.review_ref.path,r.provenance]))),'RUNNER_PAIR')
 if(pair.role==='friday_carousel')insist(state.draft_archive?.archive_root===path.posix.dirname(pair.candidate_ref.path)
  &&state.draft_archive?.payload_ref?.path==='payload.json'&&state.draft_archive?.payload_ref?.sha256===pair.candidate_ref.sha256
  &&state.draft_archive?.payload?.subject===pair.subject&&equal(state.draft_archive?.payload?.output_sha256,pair.output_sha256),'RUNNER_CANDIDATE')
 else insist(state.candidate_manifest===pair.candidate_ref.path&&state.candidate_manifest_sha256===pair.candidate_ref.sha256
  &&equal(state.candidate_output_sha256,pair.output_sha256),'RUNNER_CANDIDATE')
 insist(raw(options.root,`${directory}/latest.json`).equals(stateRaw),'RUNNER_DRIFT')
 const binding={schema_version:'friday-repair-reservation/v1',episode:pair.episode,role:pair.role,air_date:airDate,
  generation:2,parent_generation:1,parent_journal_ref:pair.journal_ref,parent_candidate_ref:pair.candidate_ref,
  parent_subject:pair.subject,parent_settled_at:pair.settled_at,source_sha256:pair.source_sha256,
  parent_usage_history:pair.usage_history,defects:typed.valid_defects,
  authority_scope:'same-role-card-correction-only',formal:false}
 const transaction=hash(encoded(binding)),reservation={...binding,transaction_sha256:transaction}
 return {root:options.root,pair,typed,directory,reservation,transaction,reservationPath:`${directory}/repair/reservation.json`}
}
function result(a,reservationRef,extra={}){return {schema_version:'friday-repair-transaction/v1',status:'REPAIR_RESERVED',episode:a.pair.episode,role:a.pair.role,
 transaction_sha256:a.transaction,parent_journal_ref:a.pair.journal_ref,reservation_ref:reservationRef,launch_allowed:false,formal:false,...extra}}
export function reserveFridayRepair(originalPairOptions,{clock=()=>new Date()}={}){
 const a=admission({...originalPairOptions,now:clock()}),bytes=encoded(a.reservation)
 const reservationRef=writeFridayArchiveOnce(a.root,a.reservationPath,bytes)
 insist(raw(a.root,a.reservationPath).equals(bytes),'RESERVATION_DRIFT')
 insist(equal(admission({...originalPairOptions,now:clock()}).reservation,a.reservation),'PARENT_DRIFT')
 return result(a,reservationRef)
}
export function consumeFridayRepair(originalPairOptions,{clock=()=>new Date()}={}){
 const a=admission({...originalPairOptions,now:clock()}),bytes=raw(a.root,a.reservationPath)
 insist(bytes.equals(encoded(a.reservation)),'RESERVATION_DRIFT')
 const reservationRef=ref(a.reservationPath,bytes),claim=`${a.directory}/repair/launch-claim`,intent=`${a.directory}/repair/consume-intent.json`
 const intentBytes=encoded({schema_version:'friday-repair-consume-intent/v1',transaction_sha256:a.transaction,reservation_ref:reservationRef,
  parent_journal_ref:a.pair.journal_ref,model_action:'one-same-role-correction',outcome:'unknown-until-runner-records-terminal',formal:false})
 const claimed=parent(a.root,claim,(name,fd)=>{
  // An intent without its original claim is damaged accounting, never a fresh launch.
  if(!fs.existsSync(name))insist(!exists(a.root,intent),'ORPHAN_INTENT')
  try{fs.mkdirSync(name,{mode:0o700});const st=fs.lstatSync(name);fs.fsyncSync(fd);return {created:true,dev:st.dev,ino:st.ino}}
  catch(error){if(error.code!=='EEXIST')throw error;const st=fs.lstatSync(name);insist(st.isDirectory()&&!st.isSymbolicLink(),'CLAIM_ALIAS');return {created:false}}
 })
 if(!claimed.created){
  // A crash immediately after mkdir has spent the sole claim. Never fill in a
  // missing intent and then pretend no model could have been started.
  if(!exists(a.root,intent))return result(a,reservationRef,{status:'CONSUME_OUTCOME_UNKNOWN'})
  let stored
  try{stored=raw(a.root,intent)}catch(error){
   // The creator may be between its atomic link and unlink. A loser never
   // gets launch authority, including when this is a foreign hardlink.
   if(error.message==='FRIDAY_REPAIR_FILE_ALIAS')return result(a,reservationRef,{status:'CONSUME_OUTCOME_UNKNOWN'})
   throw error
  }
  insist(stored.equals(intentBytes),'INTENT_DRIFT')
  return result(a,reservationRef,{status:'ALREADY_CONSUMED',consume_intent_ref:ref(intent,stored)})
 }
 const intentRef=writeFridayArchiveOnce(a.root,intent,intentBytes)
 insist(raw(a.root,intent).equals(intentBytes)&&raw(a.root,a.reservationPath).equals(bytes),'INTENT_DRIFT')
 insist(equal(admission({...originalPairOptions,now:clock()}).reservation,a.reservation),'PARENT_DRIFT')
 parent(a.root,claim,name=>{const st=fs.lstatSync(name);insist(st.isDirectory()&&!st.isSymbolicLink()&&st.dev===claimed.dev&&st.ino===claimed.ino,'CLAIM_DRIFT')})
 const consumed=result(a,reservationRef,{status:'CONSUMED',consume_intent_ref:intentRef,launch_allowed:true})
 launchCapabilities.set(consumed,{a,reservationRef,intentRef})
 return consumed
}

// An in-process consume result is necessary, but never sufficient. Recheck the
// live lease and trusted wall clock immediately before the correction launcher.
export function authorizeFridayRepairLaunch(originalPairOptions,consumed,{clock=()=>new Date(),writerLock}={}){
 const capability=launchCapabilities.get(consumed)
 insist(capability,'LAUNCH_CAPABILITY')
 const {a,reservationRef,intentRef}=capability
 insist(originalPairOptions.root===a.root&&originalPairOptions.episode===a.pair.episode&&originalPairOptions.role===a.pair.role,'LAUNCH_IDENTITY')
 const now=clock();insist(now instanceof Date&&Number.isFinite(+now),'NOW')
 insist(fridayCardsWindow({airDate:a.reservation.air_date,now}).canProduce,'DEADLINE')
 const leasePath=`data/card-jobs/${a.pair.episode}/.worker-lock/owner.json`,leaseRaw=raw(a.root,leasePath),lease=parse(leaseRaw)
 insist(typeof writerLock==='string'&&/^[a-f0-9]{64}$/u.test(writerLock)&&lease.lease===writerLock&&lease.pid===process.pid,'WRITER_LOCK')
 insist(equal(ref(reservationRef.path,raw(a.root,reservationRef.path)),reservationRef)&&equal(ref(intentRef.path,raw(a.root,intentRef.path)),intentRef),'INTENT_DRIFT')
 const selection=resolveFridayCardGeneration(a.root,a.pair.episode,a.pair.role)
 const pairOptions=selection.generation>1?{...originalPairOptions,historyArchiveRef:selection.descriptor.parent_archive_ref,now}: {...originalPairOptions,now}
 const pair=readFridayReviewPair(pairOptions)
 insist(equal(pair.journal_ref,a.pair.journal_ref),'PARENT_DRIFT')
 const state=parse(raw(a.root,`${a.directory}/latest.json`))
 insist(state.pending_model_launch==null&&state.active_child==null&&state.model_usage_history_incomplete!==true&&equal(state.model_usage_history,a.pair.usage_history),'RUNNER_USAGE')
 insist(raw(a.root,leasePath).equals(leaseRaw),'WRITER_LOCK_DRIFT')
 launchCapabilities.delete(consumed)
 return {status:'LAUNCH_AUTHORIZED',transaction_sha256:a.transaction,consume_intent_ref:intentRef,formal:false}
}
