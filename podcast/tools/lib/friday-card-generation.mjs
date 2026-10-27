// Generation selects evidence only. Owner, accounting and the shared writer
// lease remain fixed; neither this pointer nor a serialized result buys a call.
import fs from './podcast-native-read-fs.mjs'
import { isNativeReadContextError } from './podcast-native-read-context.mjs'
import path from 'node:path'
import crypto from 'node:crypto'
import { isDeepStrictEqual as equal } from 'node:util'
import { writeFridayArchiveOnce } from './friday-archive-write-once.mjs'
import { loadResearchMainlinePolicyLineage } from './research-mainline-lineage.mjs'
import { fridaySourceBindingSha, fridayRoleQaBindingSha } from './friday-source-bindings.mjs'
import { reserveFridayRepair } from './friday-repair-transaction.mjs'
import { readFridayReviewPair } from './friday-review-pair-journal.mjs'
const roles=['friday_carousel','weekly_taiwan_watch','weekly_event_review']
const hash=b=>crypto.createHash('sha256').update(b).digest('hex')
const encode=v=>Buffer.from(JSON.stringify(v,null,2)+'\n')
const insist=(ok,code)=>{if(!ok)throw Error(`FRIDAY_GENERATION_${code}`)}
function relative(rel){insist(typeof rel==='string'&&rel&&!path.isAbsolute(rel)&&!rel.includes('\\')&&!rel.includes('\0')&&rel.split('/').every(x=>x&&x!=='.'&&x!=='..'),'PATH');return rel}
function target(root,rel){relative(rel);let cursor=path.resolve(root);insist(fs.realpathSync(cursor)===cursor,'ROOT_ALIAS');for(const part of rel.split('/')){cursor=path.join(cursor,part);try{insist(!fs.lstatSync(cursor).isSymbolicLink(),'PATH_ALIAS')}catch(e){ if (isNativeReadContextError(e)) throw e;if(e.code!=='ENOENT')throw e}}return cursor}
function exists(root,rel){try{fs.lstatSync(target(root,rel));return true}catch(e){ if (isNativeReadContextError(e)) throw e;if(e.code==='ENOENT')return false;throw e}}
function raw(root,rel){const file=target(root,rel),fd=fs.openSync(file,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK);try{const a=fs.fstatSync(fd);insist(a.isFile()&&a.nlink===1,'FILE_ALIAS');const b=fs.readFileSync(fd),s=fs.fstatSync(fd),n=fs.lstatSync(target(root,rel));insist(['dev','ino','nlink','size','mtimeMs','ctimeMs'].every(k=>a[k]===s[k]&&s[k]===n[k]),'READ_DRIFT');return b}finally{fs.closeSync(fd)}}
function parse(b){const text=b.toString('utf8');insist(Buffer.from(text).equals(b),'UTF8');const value=JSON.parse(text),stack=[];for(const match of text.matchAll(/"(?:\\[\s\S]|[^"\\])*"|[{}\[\],:]/gu)){const token=match[0],frame=stack.at(-1);if(token==='{')stack.push({keys:new Set(),key:true});else if(token==='[')stack.push({keys:null});else if(token==='}'||token===']')stack.pop();else if(frame?.keys){if(token===',')frame.key=true;else if(token===':')frame.key=false;else if(token.startsWith('"')&&frame.key){const key=JSON.parse(token);insist(!frame.keys.has(key),'DUPLICATE_KEY');frame.keys.add(key)}}}return value}
const ref=(rel,b)=>({path:relative(rel),sha256:hash(b),bytes:b.length})
function byRef(root,r){insist(r&&Object.keys(r).sort().join(',')==='bytes,path,sha256'&&/^[a-f0-9]{64}$/u.test(r.sha256)&&Number.isSafeInteger(r.bytes)&&r.bytes>=0,'REF');const b=raw(root,r.path);insist(equal(ref(r.path,b),r),'REF_DRIFT');return b}
function owner(root,episode,role){insist(/^ep[1-9]\d*$/u.test(episode??'')&&roles.includes(role),'IDENTITY');if(role!=='friday_carousel')return `data/friday-card-scopes/${episode}/${role}`;return exists(root,`data/research-card-jobs/${episode}/owner.json`)?`data/research-card-jobs/${episode}`:`data/card-jobs/${episode}`}
const protocol=(episode,role)=>({schema_version:'friday-card-generation-protocol/v1',episode,role})
export function resolveFridayCardGeneration(root,episode,role){
 const ownerDirectory=owner(root,episode,role),marker=`${ownerDirectory}/generation-protocol.json`,pointer=`${ownerDirectory}/current-generation.json`
 const legacy={ownerDirectory,evidenceDirectory:ownerDirectory,generation:1,descriptor_ref:null,legacy:true}
 if(!exists(root,marker)&&!exists(root,pointer)){insist(!exists(root,`${ownerDirectory}/generation-activation.json`),'POINTER_REQUIRED');return legacy}
 insist(exists(root,marker)&&exists(root,pointer),'POINTER_REQUIRED');insist(equal(parse(raw(root,marker)),protocol(episode,role)),'PROTOCOL')
 const p=parse(raw(root,pointer));insist(Object.keys(p).sort().join(',')==='descriptor_ref,episode,formal,generation,role,schema_version'&&p.schema_version==='friday-card-current-generation/v1'&&p.episode===episode&&p.role===role&&p.generation===2&&p.formal===false,'POINTER')
 const expected=`${ownerDirectory}/generations/2/generation.json`;insist(p.descriptor_ref?.path===expected,'DESCRIPTOR_PATH')
 const descriptor=parse(byRef(root,p.descriptor_ref));checkDescriptor(descriptor,{episode,role,ownerDirectory});activationBindings(root,descriptor)
 insist(equal(parse(raw(root,`${ownerDirectory}/generation-activation.json`)),{schema_version:'friday-card-generation-activation/v1',episode,role,descriptor_ref:p.descriptor_ref}),'ACTIVATION_DRIFT')
 return {ownerDirectory,evidenceDirectory:`${ownerDirectory}/generations/2`,generation:2,descriptor_ref:p.descriptor_ref,legacy:false,descriptor,pointer_ref:ref(pointer,raw(root,pointer))}
}
function checkDescriptor(d,{episode,role,ownerDirectory}){insist(d.schema_version==='friday-card-generation/v1'&&d.episode===episode&&d.role===role&&d.generation===2&&d.parent_generation===1&&d.owner_directory===ownerDirectory&&d.evidence_directory===`${ownerDirectory}/generations/2`&&d.formal===false&&d.status==='PENDING'&&d.predecessor_ref===null,'DESCRIPTOR')}
function activationBindings(root,d){
 const reservation=parse(byRef(root,d.reservation_ref))
 insist(d.reservation_ref.path===`${d.owner_directory}/repair/reservation.json`&&reservation.schema_version==='friday-repair-reservation/v1'&&reservation.episode===d.episode&&reservation.role===d.role&&equal(reservation.parent_journal_ref,d.parent_journal_ref),'RESERVATION')
 const {transaction_sha256,...binding}=reservation
 insist(transaction_sha256===hash(encode(binding)),'RESERVATION_DOMAIN')
 const history=readFridayGenerationArchive({root,episode:d.episode,role:d.role,archiveRef:d.parent_archive_ref})
 insist(equal(history.manifest.parent_journal_ref,d.parent_journal_ref),'PARENT_IDENTITY')
 const intent=parse(raw(root,`${d.owner_directory}/repair/consume-intent.json`))
 insist(equal(intent,{schema_version:'friday-repair-consume-intent/v1',transaction_sha256,reservation_ref:d.reservation_ref,parent_journal_ref:d.parent_journal_ref,model_action:'one-same-role-correction',outcome:'unknown-until-runner-records-terminal',formal:false}),'CONSUME_REQUIRED')
 const claim=fs.lstatSync(target(root,`${d.owner_directory}/repair/launch-claim`));insist(claim.isDirectory()&&!claim.isSymbolicLink(),'CONSUME_REQUIRED')
}
function walk(root,dir,files){if(!exists(root,dir))return;for(const name of fs.readdirSync(target(root,dir)).sort()){if(['.worker-lock','generation-history','generations'].includes(name))continue;const rel=`${dir}/${name}`,st=fs.lstatSync(target(root,rel));insist(!st.isSymbolicLink(),'PATH_ALIAS');if(st.isDirectory())walk(root,rel,files);else{insist(st.isFile()&&st.nlink===1,'FILE_ALIAS');files.add(rel)}}}
export function archiveFridayGenerationParent({root,episode,role,parentPairOptions}){
 const pair=readFridayReviewPair(parentPairOptions),directory=owner(root,episode,role)
 insist(pair.episode===episode&&pair.role===role&&pair.attempt===1&&pair.journal_ref.path===`${directory}/review-pairs/attempt-1.json`,'PARENT_IDENTITY')
 const names=new Set([pair.journal_ref.path,pair.candidate_ref.path,`${directory}/latest.json`,...pair.archive_refs.map(r=>r.path),...pair.reviews.flatMap(r=>[r.review_ref.path,r.findings_ref.path,r.launcher_ref.path])]),absent=[]
 for(const [name,value]of Object.entries(pair.source_sha256)){if(value===null)absent.push(name);else names.add(name)}
 for(const name of Object.keys(pair.output_sha256))names.add(`${episode}/${name}`)
 // Keep the original policy projector usable against an isolated raw root.
 // Its policy/authority dependencies are pinned by the captured refs, never
 // supplied later from live canonical state.
 const indexPath='data/strategy-evaluation/research-mainline-shadow-index.json'
 if(names.has(indexPath)) {
  const index=parse(raw(root,indexPath)),state=parse(raw(root,`${directory}/latest.json`))
  if(index.entries?.some(row=>row.episode===episode)&&/^data\/strategy-evaluation\/research-mainline-shadow-policy-v\d+\.json$/u.test(index.active_policy_ref?.path??'')) {
   for(const item of loadResearchMainlinePolicyLineage({podcastDir:root,activeRef:state.effective_policy_ref??index.active_policy_ref})) {
    names.add(item.ref.path)
    if(item.policy.revision.authority_ref)names.add(item.policy.revision.authority_ref.path)
   }
  }
 }
 walk(root,directory,names)
 const originals=new Map([...names].sort().map(name=>[name,raw(root,name)]))
 const latest=parse(originals.get(`${directory}/latest.json`));insist(latest.pending_model_launch==null&&latest.active_child==null&&latest.model_usage_history_incomplete!==true&&equal(latest.model_usage_history,pair.usage_history),'PARENT_USAGE')
 const base=`${directory}/generation-history/${pair.journal_ref.sha256}`
 const files=[...originals].map(([name,b])=>({original:name,ref:writeFridayArchiveOnce(root,`${base}/raw/${name}`,b,{allowEmpty:true})}))
 for(const name of absent)insist(!exists(root,name),'ABSENCE_DRIFT')
 for(const [name,b]of originals)insist(raw(root,name).equals(b),'PARENT_DRIFT')
 const options={...parentPairOptions,now:parentPairOptions.now?.toISOString()};delete options.root
 const manifest={schema_version:'friday-generation-history/v1',episode,role,generation:1,parent_journal_ref:pair.journal_ref,source_sha256:pair.source_sha256,output_sha256:pair.output_sha256,files,absent:absent.sort(),pair_options:options,formal:false}
 const archiveRef=writeFridayArchiveOnce(root,`${base}/manifest.json`,encode(manifest))
 readFridayGenerationArchive({root,episode,role,archiveRef});return archiveRef
}
export function readFridayGenerationArchive({root,episode,role,archiveRef}){
 const directory=owner(root,episode,role),manifest=parse(byRef(root,archiveRef))
 insist(manifest.schema_version==='friday-generation-history/v1'&&manifest.episode===episode&&manifest.role===role&&manifest.generation===1&&manifest.formal===false,'HISTORY_IDENTITY')
 const base=`${directory}/generation-history/${manifest.parent_journal_ref?.sha256}`;insist(archiveRef.path===`${base}/manifest.json`&&manifest.parent_journal_ref.path===`${directory}/review-pairs/attempt-1.json`,'HISTORY_PATH')
 insist(Array.isArray(manifest.files)&&Array.isArray(manifest.absent)&&new Set(manifest.absent).size===manifest.absent.length,'HISTORY_INVENTORY')
 const files=new Map()
 for(const item of manifest.files){relative(item.original);insist(!files.has(item.original)&&!manifest.absent.includes(item.original)&&item.ref.path===`${base}/raw/${item.original}`,'HISTORY_INVENTORY');files.set(item.original,byRef(root,item.ref))}
 const pair=parse(files.get(manifest.parent_journal_ref.path));insist(equal(ref(manifest.parent_journal_ref.path,files.get(manifest.parent_journal_ref.path)),manifest.parent_journal_ref)&&equal(pair.source_sha256,manifest.source_sha256)&&equal(pair.output_sha256,manifest.output_sha256),'HISTORY_PAIR')
 const required=[pair.journal_ref?.path??manifest.parent_journal_ref.path,pair.candidate_ref.path,...pair.archive_refs.map(r=>r.path),...pair.reviews.flatMap(r=>[r.review_ref.path,r.findings_ref.path,r.launcher_ref.path]),`${directory}/latest.json`,...Object.entries(pair.source_sha256).filter(([,v])=>v!==null).map(([n])=>n),...Object.keys(pair.output_sha256).map(n=>`${episode}/${n}`)]
 insist(required.every(n=>files.has(n))&&equal(Object.entries(pair.source_sha256).filter(([,v])=>v===null).map(([n])=>n).sort(),manifest.absent),'HISTORY_INCOMPLETE')
 const read=name=>{relative(name);insist(files.has(name),'HISTORY_MISSING');return Buffer.from(files.get(name))}
 const archiveRoot=target(root,`${base}/raw`)
 for(const name of manifest.absent){relative(name);insist(!exists(archiveRoot,name),'HISTORY_ABSENCE_DRIFT')}
 for(const [name,expected]of Object.entries(pair.source_sha256))if(expected!==null)insist(fridaySourceBindingSha({root:archiveRoot,episode,name,bytes:read(name)})===expected,'HISTORY_SOURCE_DRIFT')
 for(const [name,expected]of Object.entries(pair.output_sha256)) {
  const bytes=read(`${episode}/${name}`),actual=name==='card-qa.config.json'?fridayRoleQaBindingSha({episode,name:`${episode}/${name}`,role,bytes}):hash(bytes)
  insist(actual===expected,'HISTORY_OUTPUT_DRIFT')
 }
 const options={...manifest.pair_options,root,now:manifest.pair_options.now?new Date(manifest.pair_options.now):undefined,historyArchiveRef:archiveRef}
 return {manifest,pairOptions:options,archiveRoot,read,has:name=>files.has(name),absent:name=>manifest.absent.includes(name),recheck:()=>{byRef(root,archiveRef);for(const item of manifest.files)insist(byRef(root,item.ref).equals(files.get(item.original)),'HISTORY_DRIFT')}}
}
function lock(root,episode,writerLock){
 const rel=`data/card-jobs/${episode}/.worker-lock/owner.json`,b=raw(root,rel),value=parse(b)
 insist(writerLock&&value.pid===process.pid&&value.lease===writerLock&&typeof writerLock==='string'&&/^[a-f0-9]{64}$/u.test(writerLock),'WRITER_LOCK')
 const st=fs.lstatSync(target(root,path.posix.dirname(rel)))
 return ()=>{const n=fs.lstatSync(target(root,path.posix.dirname(rel)));insist(n.dev===st.dev&&n.ino===st.ino&&raw(root,rel).equals(b),'WRITER_LOCK_DRIFT')}
}
function noPromotion(root,directory,episode,role){
 for(const dir of [directory,`${directory}/generations/2`]){
  for(const name of ['promotion-plan.json','promotion-complete.json'])insist(!exists(root,`${dir}/${name}`),'PROMOTION_STARTED')
  if(exists(root,`${dir}/friday-release.jsonl`))insist(raw(root,`${dir}/friday-release.jsonl`).toString('utf8').trim()==='','RELEASE_STARTED')
 }
 // Only the carousel owns these canonical files; companions preserve them.
 if(role==='friday_carousel')for(const name of ['frozen-calls.json','forecast-contracts.json','published-calls.json'])insist(!exists(root,`${episode}/${name}`),'CANONICAL_STARTED')
}
export function prepareFridayCardGeneration({root,episode,role,parentPairOptions,reservation,writerLock}){
 const recheck=lock(root,episode,writerLock),selection=resolveFridayCardGeneration(root,episode,role)
 insist(selection.generation===1,'ALREADY_SELECTED');const directory=selection.ownerDirectory
 noPromotion(root,directory,episode,role)
 const reservationRef=reservation?.reservation_ref??reservation,stored=parse(byRef(root,reservationRef))
 const admitted=reserveFridayRepair(parentPairOptions,{clock:()=>parentPairOptions.now??new Date()})
 insist(equal(admitted.reservation_ref,reservationRef),'RESERVATION')
 insist(reservationRef.path===`${directory}/repair/reservation.json`&&stored.schema_version==='friday-repair-reservation/v1'&&stored.episode===episode&&stored.role===role&&stored.generation===2&&stored.parent_generation===1,'RESERVATION')
 const parent_archive_ref=archiveFridayGenerationParent({root,episode,role,parentPairOptions}),history=readFridayGenerationArchive({root,episode,role,archiveRef:parent_archive_ref})
 insist(equal(stored.parent_journal_ref,history.manifest.parent_journal_ref),'RESERVATION_PARENT')
 const descriptor={schema_version:'friday-card-generation/v1',episode,role,generation:2,parent_generation:1,owner_directory:directory,evidence_directory:`${directory}/generations/2`,status:'PENDING',formal:false,predecessor_ref:null,parent_archive_ref,reservation_ref:reservationRef,parent_journal_ref:stored.parent_journal_ref}
 recheck();noPromotion(root,directory,episode,role)
 const prepared_descriptor_ref=writeFridayArchiveOnce(root,`${directory}/generations/2/generation.json`,encode(descriptor));recheck()
 return {...selection,evidenceDirectory:descriptor.evidence_directory,generation:2,prepared_descriptor_ref,parent_archive_ref,parent_state_ref:history.manifest.files.find(x=>x.original===`${directory}/latest.json`).ref,predecessor_ref:null}
}
export function activateFridayCardGeneration({root,episode,role,prepared_descriptor_ref,writerLock}){
 const recheck=lock(root,episode,writerLock),selection=resolveFridayCardGeneration(root,episode,role),directory=selection.ownerDirectory
 if(selection.generation===2){insist(equal(selection.descriptor_ref,prepared_descriptor_ref),'CAS');return selection}
 insist(prepared_descriptor_ref.path===`${directory}/generations/2/generation.json`,'DESCRIPTOR_PATH')
 const descriptor=parse(byRef(root,prepared_descriptor_ref));checkDescriptor(descriptor,{episode,role,ownerDirectory:directory})
 const history=readFridayGenerationArchive({root,episode,role,archiveRef:descriptor.parent_archive_ref});history.recheck()
 for(const item of history.manifest.files){if(item.original.startsWith(`${directory}/repair/`))continue;insist(raw(root,item.original).equals(history.read(item.original)),'PREDECESSOR_DRIFT')}
 for(const rel of history.manifest.absent)insist(!exists(root,rel),'ABSENCE_DRIFT')
 noPromotion(root,directory,episode,role);recheck();activationBindings(root,descriptor)
 writeFridayArchiveOnce(root,`${directory}/generation-activation.json`,encode({schema_version:'friday-card-generation-activation/v1',episode,role,descriptor_ref:prepared_descriptor_ref}))
 writeFridayArchiveOnce(root,`${directory}/generation-protocol.json`,encode(protocol(episode,role)))
 recheck()
 writeFridayArchiveOnce(root,`${directory}/current-generation.json`,encode({schema_version:'friday-card-current-generation/v1',episode,role,generation:2,descriptor_ref:prepared_descriptor_ref,formal:false}))
 recheck();return resolveFridayCardGeneration(root,episode,role)
}
