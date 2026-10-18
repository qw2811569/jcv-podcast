// First-review boundary. All shared candidate bytes are copied before either
// review starts; this collector creates no human findings, verdict or nonce.
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { captureFridaySignedDraft, EQUIVALENCE_MODE, SCOPED_SIGNED_DRAFT_SCHEMA } from './friday-release-equivalence.mjs'
import { fridayRuntimeResourceNames, assertFridayResearchRuntimeInputs } from './friday-runtime-resources.mjs'
import { collectFridayCarouselResources } from './friday-mechanical-release.mjs'
import { loadEpisodeContract, buildManifest } from './episode-contract.mjs'
import { resolveFridayCardLifecycle } from './research-card-lane.mjs'
import * as cardJob from '../run-podcast-card-job.mjs'
import { cardSourceSnapshot, draftProjectionBinding, fridayCardOutputHashes } from '../run-podcast-card-job.mjs'
const hash=bytes=>crypto.createHash('sha256').update(bytes).digest('hex')
const encoded=value=>Buffer.from(JSON.stringify(value,null,2)+'\n')
const insist=(ok,code)=>{if(!ok)throw Error(`FRIDAY_ARCHIVE_${code}`)}
function target(root,relative,create=false) {
 insist(typeof relative==='string'&&!path.isAbsolute(relative)&&!relative.includes('\\')&&relative.split('/').every(x=>x&&x!=='.'&&x!=='..'),'PATH')
 let cursor=path.resolve(root);insist(fs.realpathSync(cursor)===cursor,'ROOT_ALIAS')
 const parts=relative.split('/')
 for(const part of parts.slice(0,-1)) {
  cursor=path.join(cursor,part)
  if(!fs.existsSync(cursor)&&create)fs.mkdirSync(cursor,{mode:0o700})
  const st=fs.lstatSync(cursor);insist(st.isDirectory()&&!st.isSymbolicLink(),'PARENT_ALIAS')
 }
 return path.join(cursor,parts.at(-1))
}
function original(root,relative) {
 const file=target(root,relative),fd=fs.openSync(file,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK)
 try{const before=fs.fstatSync(fd);insist(before.isFile()&&before.nlink===1,'FILE');const raw=fs.readFileSync(fd),after=fs.fstatSync(fd);insist(before.ino===after.ino&&before.dev===after.dev&&before.size===after.size&&before.mtimeMs===after.mtimeMs&&before.ctimeMs===after.ctimeMs,'DRIFT');return raw}finally{fs.closeSync(fd)}
}
export function writeFridayArchiveOnce(root,relative,bytes) {
 insist(Buffer.isBuffer(bytes)&&bytes.length>0,'RAW')
 insist(typeof relative==='string'&&!path.isAbsolute(relative)&&!relative.includes('\\')&&relative.split('/').every(x=>x&&x!=='.'&&x!=='..'),'PATH')
 const descriptors=[]
 try {
  insist(fs.realpathSync(path.resolve(root))===path.resolve(root),'ROOT_ALIAS')
  let parent=fs.openSync(path.resolve(root),fs.constants.O_RDONLY|fs.constants.O_DIRECTORY|fs.constants.O_NOFOLLOW);descriptors.push(parent)
  const parts=relative.split('/')
  for(const part of parts.slice(0,-1)){
   const contained=`/proc/self/fd/${parent}/${part}`
   try{fs.mkdirSync(contained,{mode:0o700})}catch(error){if(error.code!=='EEXIST')throw error}
   parent=fs.openSync(contained,fs.constants.O_RDONLY|fs.constants.O_DIRECTORY|fs.constants.O_NOFOLLOW);descriptors.push(parent)
  }
  const parentPath=`/proc/self/fd/${parent}`,name=`${parentPath}/${parts.at(-1)}`
  // Same-directory staging names bind both the destination and complete bytes.
  // Partial unpublished files remain evidence; only our exact linked inode is
  // eligible for removal after a crash between link and unlink.
  const prefix=`.friday-archive-${hash(Buffer.from(parts.at(-1)))}-${hash(bytes)}-`
  if(!fs.existsSync(name)) {
   const temporary=`${parentPath}/${prefix}${crypto.randomBytes(16).toString('hex')}.tmp`
   const fd=fs.openSync(temporary,fs.constants.O_WRONLY|fs.constants.O_CREAT|fs.constants.O_EXCL|fs.constants.O_NOFOLLOW,0o600)
   try{fs.writeFileSync(fd,bytes);fs.fsyncSync(fd)}finally{fs.closeSync(fd)}
   try{fs.linkSync(temporary,name)}catch(error){if(error.code!=='EEXIST')throw error}
   fs.fsyncSync(parent)
   fs.unlinkSync(temporary);fs.fsyncSync(parent)
  }
  const fd=fs.openSync(name,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK);descriptors.push(fd)
  let before=fs.fstatSync(fd);insist(before.isFile(),'FILE')
  const value=fs.readFileSync(fd),after=fs.fstatSync(fd)
  insist(before.ino===after.ino&&before.dev===after.dev&&before.size===after.size&&before.mtimeMs===after.mtimeMs&&before.ctimeMs===after.ctimeMs,'DRIFT')
  insist(value.equals(bytes),'DIFFERENT_ORIGINAL')
  if(before.nlink===2){
   const owned=fs.readdirSync(parentPath).filter(entry=>entry.startsWith(prefix)&&/^[a-f0-9]{32}\.tmp$/u.test(entry.slice(prefix.length))).filter(entry=>{
    const st=fs.lstatSync(`${parentPath}/${entry}`)
    return st.isFile()&&!st.isSymbolicLink()&&st.ino===before.ino&&st.dev===before.dev&&st.nlink===2
   })
   insist(owned.length===1,'FILE')
   const staging=`${parentPath}/${owned[0]}`
   const stagingFd=fs.openSync(staging,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK);descriptors.push(stagingFd)
   const st=fs.fstatSync(stagingFd)
   insist(st.isFile()&&st.ino===before.ino&&st.dev===before.dev&&st.nlink===2
     &&st.uid===process.getuid()&&(st.mode&0o777)===0o600&&fs.readFileSync(stagingFd).equals(bytes),'FILE')
   fs.fsyncSync(parent)
   const current=fs.lstatSync(staging)
   insist(current.isFile()&&current.ino===st.ino&&current.dev===st.dev&&current.nlink===2,'FILE')
   fs.unlinkSync(staging);fs.fsyncSync(parent)
   before=fs.fstatSync(fd)
  }
  insist(before.nlink===1,'FILE');fs.fsyncSync(parent)
  return {path:relative,sha256:hash(bytes),bytes:bytes.length}
 }catch(error){if(error.message.startsWith('FRIDAY_ARCHIVE_'))throw error;throw Error(`FRIDAY_ARCHIVE_PATH_OR_WRITE ${error.code??error.message}`)}
 finally{for(const fd of descriptors.reverse())fs.closeSync(fd)}
}

export function captureFridayDraftArchive({root,episodeArg,now=new Date()}) {
 const lifecycle=resolveFridayCardLifecycle(root,episodeArg),contract=loadEpisodeContract({podcastDir:root,episodeArg})
 insist(lifecycle.owner&&contract.slotType==='fri'&&contract.registry.air_date>='2026-10-23','FUTURE_OWNER')
 assertFridayResearchRuntimeInputs({root,episode:episodeArg,brief:JSON.parse(original(root,`${episodeArg}/cowork/brief.research.json`))})
 const mode=JSON.parse(original(root,`${lifecycle.directory}/equivalence-mode.json`))
 insist(mode.episode===episodeArg&&mode.evidence_mode===EQUIVALENCE_MODE&&Date.parse(mode.selected_at)<=now.getTime(),'MODE')
 const descriptor=buildManifest(contract).artifacts.friday_carousel,html=`${episodeArg}/${descriptor.source_html}`,directory=path.posix.dirname(html)
 const paths={card:`${directory}/card-data.json`,projection:`${directory}/draft-roster-projection.json`,html,render_options:`${directory}/render-options.json`,
  human_process:`${lifecycle.directory}/human-process-subject.json`,visual_subject:`${lifecycle.directory}/human-visual-subject.json`,resources:[...new Set([...fridayRuntimeResourceNames(),...collectFridayCarouselResources({root,html:original(root,html).toString('utf8')})])].sort()}
 const renderReceiptPath=`${directory}/render-qa.json`,renderReceiptRaw=original(root,renderReceiptPath),renderReceipt=JSON.parse(renderReceiptRaw)
 insist(renderReceipt.schema_version==='friday-carousel-draft-render-v1'&&renderReceipt.status==='DRAFT_VISUAL_QA_PASS'&&renderReceipt.episode===episodeArg.toUpperCase(),'RENDER_RECEIPT')
 const images=[]
 for(const name of Object.values(descriptor).filter(name=>name.endsWith('.png'))) {
  const full=`${episodeArg}/${name}`
  const thumbnail=path.posix.basename(full).replace(/\.png$/u,'-240.png')
  const thumbOriginal=`${renderReceipt.review_thumbnails_240.dir}/${thumbnail}`,thumbBytes=original(root,thumbOriginal)
  insist(renderReceipt.review_thumbnails_240.files[thumbnail]===hash(thumbBytes),'THUMBNAIL_ORIGINAL')
  const durableThumb=`${lifecycle.directory}/review-thumbnails/${hash(renderReceiptRaw)}/${thumbnail}`
  writeFridayArchiveOnce(root,durableThumb,thumbBytes)
  for(const [view,relative]of [[1080,full],[240,durableThumb]]) {
   const bytes=original(root,relative)
   images.push({path:relative,sha256:hash(bytes),bytes:bytes.length,width:view,height:view,view})
  }
 }
 insist(images.length===8,'FOUR_PAGE_PAIRS')
 const human={schema_version:'friday-human-process-subject/v1',episode:episodeArg,scope:path.posix.basename(directory),
  purpose:'Each reviewer supplies only their own original process, per-number and 1080/240 findings; no acceptance is recorded here.'}
 writeFridayArchiveOnce(root,paths.human_process,encoded(human))
 writeFridayArchiveOnce(root,paths.visual_subject,encoded({schema_version:'friday-human-visual-subject/v1',episode:episodeArg,images}))
 const baseline=`${lifecycle.directory}/equivalence-source-baseline.json`
 writeFridayArchiveOnce(root,baseline,original(root,`${episodeArg}/card-render-receipt.json`))
 insist(typeof cardJob.fridayCarouselReviewSourceSnapshot==='function','SOURCE_COLLECTOR_UNAVAILABLE')
 const sources={...cardJob.fridayCarouselReviewSourceSnapshot(root,episodeArg),[baseline]:hash(original(root,baseline)),[renderReceiptPath]:hash(renderReceiptRaw)}
 const output=fridayCardOutputHashes(root,episodeArg,'friday_carousel'),projection=draftProjectionBinding(root,episodeArg)
 const names=[...new Set([...Object.entries(sources).filter(([,value])=>value!==null).map(([name])=>name),...Object.keys(output).map(name=>`${episodeArg}/${name}`),...Object.values(paths).filter(x=>typeof x==='string'),...paths.resources,...images.map(x=>x.path)])]
 const files=Object.fromEntries(names.map(name=>[name,original(root,name)]))
 const authority={episode:episodeArg,air_date:contract.registry.air_date,slot_type:'fri',role:'friday_carousel',scope:'research',lane:'research-card',policy_id:EQUIVALENCE_MODE}
 const snapshot=captureFridaySignedDraft({authority,files,images,paths,source_sha256:sources,output_sha256:output,draft_projection:projection,sourceRoot:root,schemaVersion:SCOPED_SIGNED_DRAFT_SCHEMA})
 const payloadSha=hash(snapshot.payload),archive_root=`${lifecycle.directory}/signed-draft/${payloadSha}`
 for(const [name,bytes]of Object.entries(snapshot.files))writeFridayArchiveOnce(root,`${archive_root}/${name}`,bytes)
 const stored=writeFridayArchiveOnce(root,`${archive_root}/payload.json`,snapshot.payload)
 const capturePath=`${archive_root}/capture.json`
 if(!fs.existsSync(path.join(root,capturePath)))writeFridayArchiveOnce(root,capturePath,encoded({schema_version:'friday-equivalence-capture/v1',episode:episodeArg,payload_sha256:payloadSha,captured_at:now.toISOString()}))
 const boundary=JSON.parse(original(root,capturePath))
 insist(boundary.schema_version==='friday-equivalence-capture/v1'&&boundary.episode===episodeArg&&boundary.payload_sha256===payloadSha
  &&Date.parse(mode.selected_at)<=Date.parse(boundary.captured_at)&&Date.parse(boundary.captured_at)<=now.getTime(),'CAPTURE_BOUNDARY')
 return {authority,archive_root,payload_ref:{...stored,path:'payload.json'},inventory:{paths,images,files:Object.keys(files)},payload:JSON.parse(snapshot.payload)}
}

import { readFridayArchiveFile, verifyFridaySignedDraft } from './friday-release-equivalence.mjs'
import { isDeepStrictEqual } from 'node:util'
// Producer-side V2 admission before PREPARING exists. Later release phases
// re-read this same immutable package and independently check the entire plan.
export function verifyFridayDraftArchiveAcceptance({root,episodeArg,acceptance}) {
 const lifecycle=resolveFridayCardLifecycle(root,episodeArg),contract=loadEpisodeContract({podcastDir:root,episodeArg})
 insist(lifecycle.owner&&contract.slotType==='fri'&&contract.registry.air_date>='2026-10-23','V2_AUTHORITY')
 const latest=JSON.parse(original(root,`${lifecycle.directory}/latest.json`))
 insist(latest.review_protocol==='friday-single-draft/v2','V2_PROTOCOL')
 assertFridayResearchRuntimeInputs({root,episode:episodeArg,brief:JSON.parse(original(root,`${episodeArg}/cowork/brief.research.json`))})
 const mode=JSON.parse(original(root,`${lifecycle.directory}/equivalence-mode.json`))
 insist(mode.schema_version==='friday-equivalence-mode/v1'&&mode.episode===episodeArg&&mode.evidence_mode===EQUIVALENCE_MODE,'V2_MODE')
 const input=JSON.parse(original(root,`${lifecycle.directory}/equivalence-input.json`))
 insist(input.schema_version==='friday-equivalence-input/v1'&&input.episode===episodeArg&&input.payload_ref?.path==='payload.json'
  &&input.archive_root===`${lifecycle.directory}/signed-draft/${input.payload_ref.sha256}`,'V2_INPUT')
 const acceptedRaw=readFridayArchiveFile(root,input.acceptance_ref)
 insist(isDeepStrictEqual(JSON.parse(acceptedRaw),acceptance)&&latest.draft_acceptance===input.acceptance_ref.path,'V2_ACCEPTANCE')
 const archiveRoot=path.join(root,input.archive_root),payload=readFridayArchiveFile(archiveRoot,input.payload_ref),p=JSON.parse(payload)
 const snapshot={payload,files:Object.fromEntries(Object.entries(p.files).map(([name,ref])=>[name,readFridayArchiveFile(archiveRoot,ref)]))}
 const capture=JSON.parse(original(root,`${input.archive_root}/capture.json`))
 insist(capture.schema_version==='friday-equivalence-capture/v1'&&capture.episode===episodeArg&&capture.payload_sha256===hash(payload)
  &&Date.parse(mode.selected_at)<=Date.parse(capture.captured_at),'V2_CAPTURE')
 const authority={episode:episodeArg,air_date:contract.registry.air_date,slot_type:'fri',role:'friday_carousel',scope:'research',lane:'research-card',policy_id:EQUIVALENCE_MODE}
 insist(isDeepStrictEqual(input.authority,authority)&&isDeepStrictEqual(input.inventory,{paths:p.paths,images:p.images,files:Object.keys(p.files)}),'V2_INVENTORY')
 const descriptor=buildManifest(contract).artifacts.friday_carousel,expectedImages=Object.values(descriptor).filter(name=>name.endsWith('.png')).map(name=>`${episodeArg}/${name}`)
 insist(isDeepStrictEqual(p.images.filter(x=>x.view===1080).map(x=>x.path),expectedImages)&&p.images.length===8,'V2_IMAGE_INVENTORY')
 for(const name of Object.keys(cardSourceSnapshot(root,episodeArg)))insist(Object.hasOwn(p.source_sha256,name),'V2_SOURCE_CLOSURE')
 for(const name of collectFridayCarouselResources({root,html:snapshot.files[p.paths.html].toString('utf8')}))insist(p.paths.resources.includes(name),'V2_RENDERER_CLOSURE')
 const reviews=input.reviews.map(ref=>{
  const bytes=readFridayArchiveFile(root,{path:ref.path,sha256:ref.sha256,bytes:ref.bytes})
  const findingsBytes=readFridayArchiveFile(root,ref.findings_ref),launcherBytes=readFridayArchiveFile(root,ref.launcher_ref)
  const proof=latest.draft_review_provenance?.[ref.path]
  insist(proof?.launcher_code===0&&proof.candidate_evidence_sha256===hash(payload)&&proof.review_sha256===hash(bytes)
   &&proof.findings_path===ref.findings_ref.path&&proof.findings_sha256===hash(findingsBytes)&&proof.launcher_sha256===hash(launcherBytes)
   &&Date.parse(capture.captured_at)<=Date.parse(proof.started_at)&&Date.parse(proof.started_at)<=Date.parse(proof.finished_at),'V2_ORIGINAL_LEDGER')
  insist(JSON.parse(findingsBytes).process,'V2_HUMAN_PROCESS')
  return {path:ref.path,bytes,findingsPath:ref.findings_ref.path,findingsBytes,launcherBytes}
 })
 return verifyFridaySignedDraft({root,snapshot,acceptance,reviews,ledgerProvenance:Object.fromEntries(reviews.map(x=>[x.path,latest.draft_review_provenance[x.path]])),authority,inventory:input.inventory})
}


import { fileURLToPath } from 'node:url'
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
 try {
  const args=process.argv.slice(2)
  insist(args.length===7&&args[0]==='--verify-acceptance'&&args[1]==='--episode'&&args[3]==='--root'&&args[5]==='--accepted','CLI')
  const episodeArg=args[2],root=path.resolve(args[4]),accepted=args[6],lifecycle=resolveFridayCardLifecycle(root,episodeArg)
  const input=JSON.parse(original(root,`${lifecycle.directory}/equivalence-input.json`))
  insist(input.acceptance_ref?.path===accepted,'V2_ACCEPTED_PATH')
  const acceptance=JSON.parse(readFridayArchiveFile(root,input.acceptance_ref))
  const proof=verifyFridayDraftArchiveAcceptance({root,episodeArg,acceptance})
  console.log(JSON.stringify({status:'DRAFT_ARCHIVE_VERIFIED',acceptance_value_digest:hash(JSON.stringify(acceptance)),proof}))
 }catch(error){console.error(error.message);process.exitCode=1}
}
