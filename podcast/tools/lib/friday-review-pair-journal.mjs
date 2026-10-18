// Runner-owned terminal evidence, never an acceptance or a repair entitlement.
// Callers supply the original settled ledger and exact expected identity on read.
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { isDeepStrictEqual as equal } from 'node:util'
import { fridaySourceBindingSha, fridayRoleQaBindingSha } from './friday-source-bindings.mjs'
import { resolveFridayCardGeneration, readFridayGenerationArchive } from './friday-card-generation.mjs'
import { writeFridayArchiveOnce } from './friday-archive-write-once.mjs'
import { parseModelUsage } from './model-usage.mjs'
const sha=raw=>crypto.createHash('sha256').update(raw).digest('hex')
const digest=value=>sha(JSON.stringify(value))
const encode=value=>Buffer.from(JSON.stringify(value,null,2)+'\n')
const SHA=/^[a-f0-9]{64}$/u
const roles=['friday_carousel','weekly_taiwan_watch','weekly_event_review']
const insist=(ok,code)=>{if(!ok)throw Error(`FRIDAY_PAIR_${code}`)}
const object=value=>value&&typeof value==='object'&&!Array.isArray(value)
function closed(value,required,optional=[]) {
 insist(object(value)&&required.every(k=>Object.hasOwn(value,k))&&Object.keys(value).every(k=>[...required,...optional].includes(k)),'SCHEMA')
}
function relative(rel) {
 insist(typeof rel==='string'&&rel.length>0&&!rel.includes('\\')&&!rel.includes('\0')&&!path.isAbsolute(rel)&&rel.split('/').every(x=>x&&x!=='.'&&x!=='..'),'PATH')
 return rel
}
function safe(root,rel) {
 relative(rel);let file=path.resolve(root)
 insist(fs.realpathSync(file)===file,'ROOT_ALIAS')
 for(const part of rel.split('/')){file=path.join(file,part);try{insist(!fs.lstatSync(file).isSymbolicLink(),'PATH_ALIAS')}catch(e){if(e.code!=='ENOENT')throw e}}
 return file
}
function original(root,rel) {
 const file=safe(root,rel),fd=fs.openSync(file,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK)
 try {
  const a=fs.fstatSync(fd);insist(a.isFile()&&a.nlink===1,'FILE_ALIAS')
  const raw=fs.readFileSync(fd),b=fs.fstatSync(fd),named=fs.lstatSync(safe(root,rel))
  insist(['dev','ino','size','mtimeMs','ctimeMs','nlink'].every(k=>a[k]===b[k]&&b[k]===named[k]),'READ_DRIFT')
  insist(raw.length>0,'EMPTY');return raw
 }finally{fs.closeSync(fd)}
}
function parse(raw) {const text=raw.toString('utf8');insist(Buffer.from(text).equals(raw),'UTF8');return JSON.parse(text)}
function ref(rel,raw) {return {path:relative(rel),sha256:sha(raw),bytes:raw.length}}
function checkRef(value) {closed(value,['path','sha256','bytes']);relative(value.path);insist(SHA.test(value.sha256)&&Number.isSafeInteger(value.bytes)&&value.bytes>0,'REF')}
function time(value) {insist(typeof value==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/u.test(value)&&Number.isFinite(Date.parse(value)),'TIME');return Date.parse(value)}
function single(text,key) {const lines=text.split(/\r?\n/u).filter(x=>x.startsWith(`${key}:`));insist(lines.length===1,`SIGNATURE_${key}`);return lines[0].slice(key.length+1).trim()}
function inspect(options) {
 closed(options,['root','episode','role','attempt','subject','sourceSha256','outputSha256','candidateRef','reviewPaths','reviewProvenance','usageHistory','pendingModelLaunch','activeChild','usageHistoryIncomplete'],['now','historyArchiveRef','ownerUsageHistory'])
 const {root,episode,role,attempt,subject,sourceSha256,outputSha256,candidateRef,reviewPaths,reviewProvenance,usageHistory}=options
 insist(/^ep[1-9]\d*$/u.test(episode??'')&&roles.includes(role)&&Number.isSafeInteger(attempt)&&attempt>0&&SHA.test(subject),'IDENTITY')
 const now=options.now??new Date();insist(now instanceof Date&&Number.isFinite(+now),'NOW')
 insist(options.pendingModelLaunch===null&&options.activeChild===null&&options.usageHistoryIncomplete===false,'UNSETTLED')
 const carousel=role==='friday_carousel'
 const history=options.historyArchiveRef?readFridayGenerationArchive({root,episode,role,archiveRef:options.historyArchiveRef}):null
 const selected=history?null:resolveFridayCardGeneration(root,episode,role)
 const directory=history?path.posix.dirname(path.posix.dirname(history.manifest.parent_journal_ref.path)):selected.evidenceDirectory
 const ownerDirectory=history?directory:selected.ownerDirectory
 insist(!carousel||ownerDirectory===`data/research-card-jobs/${episode}`,'OWNER')
 safe(root,`${directory}/review-pairs/attempt-${attempt}.json`)
 const originals=new Map(),absent=new Set()
 const read=rel=>{const raw=history?history.read(rel):original(root,rel);if(originals.has(rel))insist(raw.equals(originals.get(rel)),'ORIGINAL_DRIFT');else originals.set(rel,raw);return raw}
 const byRef=value=>{checkRef(value);const raw=read(value.path);insist(equal(ref(value.path,raw),value),'REF_DRIFT');return raw}
 const checkMap=(map,output=false)=>{
  insist(object(map)&&Object.keys(map).length>0,'MAP')
  for(const [name,value]of Object.entries(map)) {
   relative(name);const rel=output?`${episode}/${name}`:name
   if(value===null&&!output){insist(history?history.absent(rel):!fs.existsSync(safe(root,rel)),'ABSENCE_DRIFT');absent.add(rel);continue}
   insist(SHA.test(value),'MAP_SHA');const raw=read(rel)
   const actual=output?(name==='card-qa.config.json'?fridayRoleQaBindingSha({episode,name:rel,role,bytes:raw}):sha(raw)):fridaySourceBindingSha({root:history?history.archiveRoot:root,episode,name,bytes:raw})
   insist(actual===value,output?'OUTPUT_DRIFT':'SOURCE_DRIFT')
  }
 }
 checkMap(sourceSha256);checkMap(outputSha256,true)
 const candidateRaw=byRef(candidateRef),candidate=parse(candidateRaw),candidateDir=path.posix.dirname(candidateRef.path)
 let capturedAt,cards,protocol
 const archiveRefs=[]
 if(carousel) {
  closed(candidate,['schema_version','evidence_mode','authority','paths','files','images','subject','source_sha256','source_digest','output_sha256','draft_projection','draft_projection_digest'])
  insist(candidate.schema_version==='friday-signed-draft-evidence/v2'&&candidate.evidence_mode==='deterministic-equivalence-v1','CANDIDATE_SCHEMA')
  closed(candidate.authority,['episode','air_date','slot_type','role','scope','lane','policy_id'])
  insist(candidate.authority.episode===episode&&candidate.authority.role===role&&candidate.authority.slot_type==='fri'&&candidate.authority.scope==='research'&&candidate.authority.lane==='research-card'&&candidate.authority.policy_id==='deterministic-equivalence-v1','CANDIDATE_IDENTITY')
  insist(candidateRef.path===`${directory}/signed-draft/${candidateRef.sha256}/payload.json`,'CANDIDATE_PATH')
  insist(candidate.subject===subject&&digest(outputSha256)===subject&&candidate.source_digest===digest(sourceSha256)&&JSON.stringify(candidate.source_sha256)===JSON.stringify(sourceSha256)&&JSON.stringify(candidate.output_sha256)===JSON.stringify(outputSha256)&&digest(candidate.draft_projection)===candidate.draft_projection_digest,'CANDIDATE_DOMAIN')
  insist(object(candidate.files)&&Object.keys(candidate.files).length>0&&Array.isArray(candidate.images)&&candidate.images.length>0,'INVENTORY')
  for(const [name,value]of Object.entries(candidate.files)){relative(name);checkRef(value);insist(value.path===name,'ARCHIVE_PATH');const actual={...value,path:`${candidateDir}/${value.path}`};byRef(actual);archiveRefs.push(actual)}
  const captureRaw=read(`${candidateDir}/capture.json`),capture=parse(captureRaw)
  closed(capture,['schema_version','episode','payload_sha256','captured_at'])
  insist(capture.schema_version==='friday-equivalence-capture/v1'&&capture.episode===episode&&capture.payload_sha256===candidateRef.sha256,'CAPTURE')
  capturedAt=capture.captured_at;archiveRefs.push(ref(`${candidateDir}/capture.json`,captureRaw))
  cards=candidate.images.filter(x=>x.view===1080).map(x=>x.path);protocol='friday-single-draft/v2'
 } else {
  closed(candidate,['schema_version','episode','air_date','role','formal','review_status','created_at','source_digest','source_sha256','outputs'])
  insist(candidate.schema_version==='friday-companion-review-candidate/v1'&&candidate.episode===episode&&candidate.role===role&&candidate.formal===false&&candidate.review_status==='pending','CANDIDATE_IDENTITY')
  insist(subject===candidateRef.sha256&&SHA.test(candidate.source_digest)&&candidateRef.path===`${directory}/candidates/${candidate.source_digest}/candidate-manifest.json`,'CANDIDATE_DOMAIN')
  closed(candidate.source_sha256,['feed','calendar','editorial'])
  insist(digest({episode,air_date:candidate.air_date,role,source_sha256:candidate.source_sha256})===candidate.source_digest,'CANDIDATE_SOURCE_DOMAIN')
  insist(object(candidate.outputs)&&Object.keys(candidate.outputs).length>0,'INVENTORY')
  for(const [name,value]of Object.entries(candidate.outputs)){relative(name);closed(value,['sha256','bytes']);const actual={path:`${candidateDir}/${name}`,...value};byRef(actual);archiveRefs.push(actual)}
  for(const [key,name]of [['feed','calendar-feed.json'],['calendar','calendar.json'],['editorial','editorial.json']])insist(sha(read(`${candidateDir}/inputs/${name}`))===candidate.source_sha256[key],'CANDIDATE_SOURCE')
  capturedAt=candidate.created_at;cards=Object.keys(candidate.outputs).filter(x=>x.endsWith('.png')&&!x.startsWith('240/'));protocol='friday-companion-candidate/v1'
 }
 insist(cards.length>0&&new Set(cards).size===cards.length&&time(capturedAt)<=+now,'CANDIDATE_TIME')
 // No unidentified calls, partial histories or inherited generations may seal.
 const finiteUsage=value=>typeof value==='number'?Number.isFinite(value)&&value>=0:Array.isArray(value)?value.every(finiteUsage):object(value)?Object.values(value).every(finiteUsage):typeof value==='string'
 const labels=['claude-card-production','claude-card-review','codex-card-review']
 insist(Array.isArray(usageHistory)&&usageHistory.length===3&&labels.every(label=>usageHistory.filter(x=>x.label===label).length===1),'USAGE_PAIR')
 for(const row of usageHistory) {
  closed(row,['attempt','label','duration_ms','usage','usage_status','code','group_gone','log_offset_start','log_offset_end','log_truncated'])
  insist(row.attempt===attempt&&row.code===0&&row.group_gone===true&&row.usage_status==='recorded'&&object(row.usage)&&Object.keys(row.usage).length>0&&finiteUsage(row.usage)&&row.log_truncated===false&&Number.isFinite(row.duration_ms)&&row.duration_ms>=0&&Number.isSafeInteger(row.log_offset_start)&&row.log_offset_start>=0&&Number.isSafeInteger(row.log_offset_end)&&row.log_offset_end>row.log_offset_start,'USAGE_UNSETTLED')
 }
 if(selected?.generation>1) {
  const full=options.ownerUsageHistory
  insist(Array.isArray(full)&&full.length===6&&equal(full.slice(-3),usageHistory)&&equal(full.slice(0,3),readFridayGenerationArchive({root,episode,role,archiveRef:selected.descriptor.parent_archive_ref}).manifest.pair_options.usageHistory),'OWNER_USAGE_SLICE')
  const state=parse(original(root,`${ownerDirectory}/latest.json`))
  insist(equal(state.model_usage_history,full)&&state.pending_model_launch==null&&state.active_child==null&&state.model_usage_history_incomplete!==true,'OWNER_USAGE_DRIFT')
  insist(full.slice(0,3).every(row=>row.attempt===1),'GENERATION_ATTEMPT')
 }
 insist(Array.isArray(reviewPaths)&&reviewPaths.length===2&&new Set(reviewPaths).size===2&&object(reviewProvenance)&&equal(Object.keys(reviewProvenance).sort(),[...reviewPaths].sort()),'PAIR')
 const reviews=[],providers=new Set(),nonces=new Set()
 for(const reviewPath of reviewPaths) {
  const proof=reviewProvenance[reviewPath]
  closed(proof,['provider','nonce','launcher_code','review_sha256','launcher_sha256','findings_path','findings_sha256','started_at','finished_at',carousel?'candidate_evidence_sha256':'candidate_manifest_sha256'],carousel?['launcher_path','group_gone']:['launcher_path','group_gone'])
  insist(['claude','codex'].includes(proof.provider)&&!providers.has(proof.provider)&&/^[a-f0-9]{32}$/u.test(proof.nonce??'')&&!nonces.has(proof.nonce)&&proof.launcher_code===0&&(carousel?(!Object.hasOwn(proof,'group_gone')||proof.group_gone===true):proof.group_gone===true),'PROVENANCE')
  const provider=proof.provider,label=`${provider}-card-review`,row=usageHistory.find(x=>x.label===label)
  insist(reviewPath===`${directory}/${provider}-review-${attempt}.md`&&proof.findings_path===`${directory}/${provider}-findings-${attempt}.json`,'REVIEW_PATH')
  const launcherPath=`${directory}/${provider}-review-launcher-${attempt}.log`
  insist(!Object.hasOwn(proof,'launcher_path')||proof.launcher_path===launcherPath,'LAUNCHER_PATH')
  const reviewRaw=read(reviewPath),findingsRaw=read(proof.findings_path),launcherRaw=read(launcherPath),findings=parse(findingsRaw),text=reviewRaw.toString('utf8')
  insist(Buffer.from(text).equals(reviewRaw)&&proof.review_sha256===sha(reviewRaw)&&proof.findings_sha256===sha(findingsRaw)&&proof.launcher_sha256===sha(launcherRaw),'REVIEW_BYTES')
  insist(proof[carousel?'candidate_evidence_sha256':'candidate_manifest_sha256']===candidateRef.sha256,'PROOF_DOMAIN')
  insist(time(capturedAt)<=time(proof.started_at)&&time(proof.started_at)<=time(proof.finished_at)&&time(proof.finished_at)<=+now,'REVIEW_TIME')
  insist(equal(parseModelUsage(launcherRaw.toString('utf8'),provider),row.usage)&&row.log_offset_end-row.log_offset_start===launcherRaw.length,'LAUNCHER_USAGE')
  const verdict=single(text,'CARD_REVIEW_VERDICT');insist(['ACCEPT','REJECT'].includes(verdict),'VERDICT')
  const signatures={REVIEWER:provider==='claude'?'Claude':'Codex',CARD_SUBJECT_SHA256:subject,CARD_SOURCE_SHA256:digest(sourceSha256),CARD_REVIEW_RUN_NONCE:proof.nonce,CARD_HUMAN_FINDINGS_SHA256:sha(findingsRaw),...(carousel?{CARD_DRAFT_PROJECTION_SHA256:candidate.draft_projection_digest,CARD_DRAFT_EVIDENCE_SHA256:candidateRef.sha256}:{CARD_CANDIDATE_SOURCE_SHA256:candidate.source_digest,CARD_RENDER_SCOPE_SHA256:digest(outputSha256)})}
  for(const [key,value]of Object.entries(signatures))insist(single(text,key)===value,`SIGNATURE_${key}`)
  const binding=carousel?'draft_evidence_sha256':'candidate_manifest_sha256'
  closed(findings,['schema_version','provider',binding,'cards','process'],['defects'])
  insist(findings.schema_version===(carousel?'friday-human-findings/v1':'friday-companion-human-findings/v1')&&findings.provider===provider&&findings[binding]===candidateRef.sha256&&Array.isArray(findings.cards)&&equal(findings.cards.map(x=>x.path),cards),'FINDINGS_BINDING')
  for(const card of findings.cards){closed(card,['path','content','numbers','view_1080','view_240']);relative(card.path);insist(['content','numbers','view_1080','view_240'].every(key=>typeof card[key]==='string'&&card[key].trim()),'FINDINGS_CONTENT')}
  closed(findings.process,['reviewers','audited','items','audience'])
  insist(equal(findings.process.reviewers,[provider])&&Array.isArray(findings.process.audited)&&findings.process.audited.length>0&&findings.process.audited.every(x=>typeof x==='string'&&relative(x))&&object(findings.process.items)&&Object.keys(findings.process.items).length>0&&object(findings.process.audience),'FINDINGS_PROCESS')
  for(const item of Object.values(findings.process.items)){closed(item,['status','note']);insist(['pass','n_a','fail'].includes(item.status)&&typeof item.note==='string'&&item.note.trim(),'FINDINGS_PROCESS')}
  if(Object.hasOwn(findings,'defects'))insist(Array.isArray(findings.defects),'FINDINGS_DEFECTS')
  reviews.push({provider,verdict,review_ref:ref(reviewPath,reviewRaw),findings_ref:ref(proof.findings_path,findingsRaw),launcher_ref:ref(launcherPath,launcherRaw),provenance:proof,defects:findings.defects??[]})
  providers.add(provider);nonces.add(proof.nonce)
 }
 const journal={schema_version:selected?.generation>1?'friday-review-pair-journal/v2':'friday-review-pair-journal/v1',...(selected?.generation>1?{generation:selected.generation,generation_descriptor_ref:selected.descriptor_ref,owner_directory:ownerDirectory,owner_usage_history:options.ownerUsageHistory}:{}),status:'TERMINAL',episode,role,protocol,attempt,subject,source_sha256:sourceSha256,output_sha256:outputSha256,candidate_ref:candidateRef,archive_refs:archiveRefs,review_paths:reviewPaths,reviews,usage_history:usageHistory,settled_at:new Date(Math.max(...reviews.map(x=>time(x.provenance.finished_at)))).toISOString(),repair_eligible:false,formal:false}
 const recheck=()=>{for(const [rel,raw]of originals)insist((history?history.read(rel):original(root,rel)).equals(raw),'ORIGINAL_DRIFT');for(const rel of absent)insist(history?history.absent(rel):!fs.existsSync(safe(root,rel)),'ABSENCE_DRIFT');history?.recheck();if(selected?.generation>1)insist(equal(resolveFridayCardGeneration(root,episode,role).descriptor_ref,selected.descriptor_ref),'GENERATION_DRIFT')}
 recheck()
 return {root,journal,history,relativePath:`${directory}/review-pairs/attempt-${attempt}.json`,recheck}
}
export function sealFridayReviewPair(options) {
 insist(!options.historyArchiveRef,'HISTORY_READ_ONLY')
 const checked=inspect(options),raw=encode(checked.journal)
 checked.recheck();writeFridayArchiveOnce(checked.root,checked.relativePath,raw);checked.recheck()
 return readFridayReviewPair(options)
}
export function readFridayReviewPair(options) {
 const checked=inspect(options),raw=checked.history?checked.history.read(checked.relativePath):original(checked.root,checked.relativePath)
 insist(raw.equals(encode(checked.journal)),'JOURNAL_DRIFT');checked.recheck()
 return {...checked.journal,journal_ref:ref(checked.relativePath,raw)}
}
