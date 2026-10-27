// Mechanical release DAG: original pair -> artifacts -> receipts -> five gates.
// Read-only verification never invokes a child, browser, model, or writer.
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { inflateSync } from 'node:zlib'
import { fileURLToPath } from 'node:url'
import { isDeepStrictEqual } from 'node:util'
import { spawnSync } from 'node:child_process'
import { fridayRuntimeResourceNames, assertFridayResearchRuntimeInputs } from './friday-runtime-resources.mjs'
import { cardSourceSnapshot } from '../run-podcast-card-job.mjs'
import { resolveFridayCardLifecycle } from './research-card-lane.mjs'
import { loadEpisodeContract, buildManifest } from './episode-contract.mjs'
import { fridayRoleQaBindingSha, FRIDAY_ROLE_QA_BINDING, fridaySourceBindingSha } from './friday-source-bindings.mjs'
import { readActiveBoundMethodSnapshots } from './bound-method-snapshots-read.mjs'
import { expectedFridayReleasePlan, validateDraftProjection } from '../prepare-friday-release.mjs'
import { verifyExpectedPublishedSnapshot } from './friday-published-inspection.mjs'
import { FridayEquivalenceBlocked, readFridayArchiveFile, verifyFridaySignedDraft,
  verifyFridayArtifactTransformation, EQUIVALENCE_MODE, isFridayScopedQaOutput } from './friday-release-equivalence.mjs'

const SHA=/^[a-f0-9]{64}$/u
const hash=b=>crypto.createHash('sha256').update(b).digest('hex')
const encoded=x=>Buffer.from(JSON.stringify(x,null,2)+'\n')
const ref=(p,b)=>({path:p,sha256:hash(b),bytes:b.length})
const insist=(ok,code,detail='')=>{if(!ok)throw new FridayEquivalenceBlocked(code,detail)}
const closed=(x,keys,label)=>insist(x&&typeof x==='object'&&!Array.isArray(x)&&isDeepStrictEqual(Object.keys(x).sort(),[...keys].sort()),'SCHEMA',label)
const parse=(b,label)=>{try{insist(Buffer.from(b.toString('utf8')).equals(b),'UTF8',label);return JSON.parse(b)}catch(e){if(e instanceof FridayEquivalenceBlocked)throw e;throw new FridayEquivalenceBlocked('JSON',label)}}
const relative=p=>insist(typeof p==='string'&&p.length&&!path.isAbsolute(p)&&!p.includes('\\')&&!p.includes('\0')&&p.split('/').every(x=>x&&x!=='.'&&x!=='..'),'PATH',String(p))
// Open through the same secure dirfd walker even before a digest is known.
function read(root,name) {
  relative(name)
  const dirs=[]
  try {
    insist(path.resolve(root)===fs.realpathSync(root),'ARCHIVE_LINK','physical root required')
    let fd=fs.openSync(root,fs.constants.O_RDONLY|fs.constants.O_DIRECTORY|fs.constants.O_NOFOLLOW);dirs.push(fd)
    for(const item of name.split('/').slice(0,-1)){fd=fs.openSync(`/proc/self/fd/${fd}/${item}`,fs.constants.O_RDONLY|fs.constants.O_DIRECTORY|fs.constants.O_NOFOLLOW);dirs.push(fd)}
    fd=fs.openSync(`/proc/self/fd/${fd}/${name.split('/').at(-1)}`,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK);dirs.push(fd)
    const a=fs.fstatSync(fd);insist(a.isFile()&&a.nlink===1&&a.size>0,'ARCHIVE_LINK',name)
    const b=fs.readFileSync(fd),z=fs.fstatSync(fd)
    insist(a.dev===z.dev&&a.ino===z.ino&&a.size===z.size&&a.mtimeMs===z.mtimeMs&&a.ctimeMs===z.ctimeMs,'ARCHIVE_DRIFT',name)
    return b
  }catch(e){if(e instanceof FridayEquivalenceBlocked)throw e;throw new FridayEquivalenceBlocked('RAW_MISSING',`${name}: ${e.code??e.message}`)}
  finally{for(const fd of dirs.reverse())fs.closeSync(fd)}
}
function stableWrite(root,name,bytes) {
  relative(name)
  // All parents must already exist and be physical. Never create directories
  // through an unverified path supplied by a receipt.
  readDirectory(root,path.posix.dirname(name))
  try {readFridayArchiveFile(root,ref(name,bytes));return}
  catch(e){if(e.code!=='ARCHIVE_LINK'&&e.code!=='RAW_MISSING')throw e;if(fs.existsSync(path.join(root,name)))throw e}
  const descriptors=[]
  try {
    let parent=fs.openSync(root,fs.constants.O_RDONLY|fs.constants.O_DIRECTORY|fs.constants.O_NOFOLLOW);descriptors.push(parent)
    for(const part of name.split('/').slice(0,-1)){parent=fs.openSync(`/proc/self/fd/${parent}/${part}`,fs.constants.O_RDONLY|fs.constants.O_DIRECTORY|fs.constants.O_NOFOLLOW);descriptors.push(parent)}
    const fd=fs.openSync(`/proc/self/fd/${parent}/${name.split('/').at(-1)}`,fs.constants.O_CREAT|fs.constants.O_EXCL|fs.constants.O_WRONLY|fs.constants.O_NOFOLLOW,0o600);descriptors.push(fd)
    fs.writeFileSync(fd,bytes);fs.fsyncSync(fd);fs.fsyncSync(parent)
  }finally{for(const fd of descriptors.reverse())fs.closeSync(fd)}
  readFridayArchiveFile(root,ref(name,bytes))
}
function readDirectory(root,name) {
  let current=fs.realpathSync(root)
  insist(current===path.resolve(root),'ARCHIVE_LINK','physical root')
  relative(name)
  for(const part of name.split('/')){current=path.join(current,part);const st=fs.lstatSync(current);insist(st.isDirectory()&&!st.isSymbolicLink(),'ARCHIVE_LINK',name)}
}
function options(o,phases=false) {
  insist(o&&Object.keys(o).every(k=>['root','episodeArg',...(phases?['phase']:[])].includes(k)),'SCHEMA','fixed reader arguments only')
  insist(typeof o.root==='string'&&path.isAbsolute(o.root)&&/^ep[1-9]\d*$/u.test(o.episodeArg??''),'AUTHORITY','root/episode')
  const phase=o.phase??'complete';insist(['artifacts','receipts','complete'].includes(phase),'PHASE',phase)
  const lifecycle=resolveFridayCardLifecycle(o.root,o.episodeArg)
  insist(lifecycle.owner&&lifecycle.lane==='research-card','LEGACY','new research carousel owner required')
  return {root:o.root,episodeArg:o.episodeArg,phase,lifecycle}
}

// Full decoding, CRCs, zlib bounds and scanline filters. Only the actual
// blessed browser's non-interlaced RGB/RGBA 8-bit PNG format is supported.
export function verifyFridayCarouselPng(bytes,size) {
  insist(Buffer.isBuffer(bytes)&&bytes.length>32&&bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])),'PNG_DECODE','signature')
  const crc=b=>{let c=0xffffffff;for(const n of b){c^=n;for(let i=0;i<8;i++)c=(c>>>1)^((c&1)?0xedb88320:0)}return(c^0xffffffff)>>>0}
  let offset=8,header=null,ended=false,hadData=false,dataEnded=false;const compressed=[]
  while(offset<bytes.length){
    insist(offset+12<=bytes.length&&!ended,'PNG_DECODE','truncated/trailing chunk')
    const n=bytes.readUInt32BE(offset),type=bytes.toString('ascii',offset+4,offset+8)
    insist(n<=bytes.length-offset-12,'PNG_DECODE','chunk length')
    const body=bytes.subarray(offset+8,offset+8+n)
    insist(crc(bytes.subarray(offset+4,offset+8+n))===bytes.readUInt32BE(offset+8+n),'PNG_DECODE','CRC')
    if(!header)insist(type==='IHDR'&&n===13,'PNG_DECODE','first IHDR')
    if(type==='IHDR'){
      insist(!header&&n===13,'PNG_DECODE','duplicate IHDR');header=body
      insist(body.readUInt32BE(0)===size&&body.readUInt32BE(4)===size&&body[8]===8&&[2,6].includes(body[9])&&body[10]===0&&body[11]===0&&body[12]===0,'PNG_DECODE','dimensions/format')
    }else if(type==='IDAT'){insist(!dataEnded,'PNG_DECODE','nonconsecutive IDAT');hadData=true;compressed.push(body)}
    else {if(hadData)dataEnded=true;if(type==='IEND'){insist(n===0&&hadData,'PNG_DECODE','IEND');ended=true}else insist(type[0]===type[0].toLowerCase()||type==='PLTE','PNG_DECODE','unknown critical chunk')}
    offset+=n+12
  }
  insist(ended&&offset===bytes.length,'PNG_DECODE','missing IEND')
  const channels=header[9]===6?4:3,row=size*channels+1,expected=row*size
  let pixels;try{pixels=inflateSync(Buffer.concat(compressed),{maxOutputLength:expected})}catch{throw new FridayEquivalenceBlocked('PNG_DECODE','zlib')}
  insist(pixels.length===expected,'PNG_DECODE','scanline length')
  for(let y=0;y<size;y++)insist(pixels[y*row]<=4,'PNG_DECODE','scanline filter')
  return {width:size,height:size,sha256:hash(bytes),bytes:bytes.length}
}

function codePins(root) {
  const names=fridayRuntimeResourceNames()
  const executingRoot=path.resolve(fileURLToPath(new URL('../..',import.meta.url)))
  return names.map(name=>{
    const bytes=read(root,name)
    insist(bytes.equals(read(executingRoot,name)),'EXECUTABLE_CLOSURE',`${name}: candidate tools differ from the executing reader`)
    return ref(name,bytes)
  })
}

// Fixed renderer dependency closure, not the candidate's chosen list. Keep
// whole raw modules and all file:// fonts; never reduce them to fingerprints.
export function collectFridayCarouselResources({root,html}) {
  const seen=new Set(fridayRuntimeResourceNames())
  for(const name of seen)read(root,name)
  for(const match of html.matchAll(/file:\/\/[^'"\s)<>]+/gu)){
    const file=fileURLToPath(match[0]),name=path.relative(root,file).split(path.sep).join('/')
    relative(name);read(root,name);seen.add(name)
  }
  return [...seen].sort()
}

export function verifyFridayCarouselReviewImages({episode,directory,prefix,expectedLarge,images,files}) {
  insist(Array.isArray(images)&&images.length===8,'IMAGES','four page pairs required')
  const large=images.filter(x=>x.view===1080),small=images.filter(x=>x.view===240)
  insist(isDeepStrictEqual(large.map(x=>x.path),expectedLarge)&&large.length===4&&small.length===4
    &&new Set(large.map(x=>x.sha256)).size===4&&new Set(small.map(x=>x.sha256)).size===4,'IMAGES','exact four distinct public pages')
  const receiptPath=`${prefix}render-qa.json`,raw=files[receiptPath]
  insist(Buffer.isBuffer(raw),'IMAGES','original renderer receipt required')
  const receipt=parse(raw,'renderer receipt')
  insist(receipt.schema_version==='friday-carousel-draft-render-v1'&&receipt.status==='DRAFT_VISUAL_QA_PASS'&&receipt.episode===episode.toUpperCase(),'IMAGES','original renderer identity')
  const thumbnailNames=expectedLarge.map(name=>path.posix.basename(name).replace(/\.png$/u,'-240.png'))
  insist(isDeepStrictEqual(Object.keys(receipt.review_thumbnails_240?.files??{}).sort(),[...thumbnailNames].sort()),'IMAGES','original four thumbnails')
  for(let i=0;i<4;i++){
    insist(images[2*i]===large[i]&&images[2*i+1]===small[i],'IMAGES','ordered paired views')
    const expectedSmall=`${directory}/review-thumbnails/${hash(raw)}/${thumbnailNames[i]}`
    insist(small[i].path===expectedSmall&&receipt.outputs?.[large[i].path]===large[i].sha256
      &&receipt.review_thumbnails_240.files[thumbnailNames[i]]===small[i].sha256,'IMAGES','exact producer thumbnail origin and durable byte copy')
    for(const [image,size]of [[large[i],1080],[small[i],240]]){
      const verified=verifyFridayCarouselPng(files[image.path],size)
      insist(verified.sha256===image.sha256&&files[image.path].length===image.bytes,'IMAGES','exact image original')
    }
  }
  return images
}

export function loadFridayMechanicalContext(o) {
  const context=options(o),{root,episodeArg,lifecycle}=context,directory=lifecycle.directory
  const inputName=`${directory}/equivalence-input.json`,inputBytes=read(root,inputName),input=parse(inputBytes,inputName)
  closed(input,['schema_version','episode','authority','archive_root','payload_ref','inventory','acceptance_ref','reviews'],'equivalence input')
  insist(input.schema_version==='friday-equivalence-input/v1'&&input.episode===episodeArg,'SCHEMA','input identity')
  insist(SHA.test(input.payload_ref?.sha256)&&input.archive_root===`${directory}/signed-draft/${input.payload_ref.sha256}`&&input.payload_ref.path==='payload.json','ARCHIVE_ROOT','fixed content-addressed archive')
  readDirectory(root,input.archive_root)
  const archiveRoot=path.join(root,input.archive_root)
  const payload=readFridayArchiveFile(archiveRoot,input.payload_ref),p=parse(payload,'payload')
  const snapshot={payload,files:Object.fromEntries(Object.entries(p.files??{}).map(([name,r])=>[name,readFridayArchiveFile(archiveRoot,r)]))}
  const modeName=`${lifecycle.ownerDirectory ?? directory}/equivalence-mode.json`,modeBytes=read(root,modeName),mode=parse(modeBytes,'mode')
  closed(mode,['schema_version','episode','evidence_mode','selected_at'],'immutable mode')
  insist(mode.schema_version==='friday-equivalence-mode/v1'&&mode.episode===episodeArg&&mode.evidence_mode===EQUIVALENCE_MODE&&Number.isFinite(Date.parse(mode.selected_at)),'MODE','fixed before paid')
  const captureName=`${input.archive_root}/capture.json`,captureBytes=read(root,captureName),capture=parse(captureBytes,'capture')
  closed(capture,['schema_version','episode','payload_sha256','captured_at'],'capture boundary')
  insist(capture.schema_version==='friday-equivalence-capture/v1'&&capture.episode===episodeArg&&capture.payload_sha256===hash(payload)&&Number.isFinite(Date.parse(capture.captured_at))&&Date.parse(mode.selected_at)<=Date.parse(capture.captured_at),'CAPTURE','durable pre-review boundary')
  relative(input.acceptance_ref?.path)
  insist(path.posix.dirname(input.acceptance_ref.path)===directory,'ACCEPTANCE','fixed owner namespace')
  const acceptanceBytes=readFridayArchiveFile(root,input.acceptance_ref),acceptance=parse(acceptanceBytes,'acceptance')
  const latest=parse(read(root,`${directory}/latest.json`),'latest')
  if(lifecycle.ownerDirectory && directory!==lifecycle.ownerDirectory){
    const owner=parse(read(root,`${lifecycle.ownerDirectory}/latest.json`),'owner latest')
    insist(!owner.pending_model_launch&&!owner.active_child&&!owner.model_usage_history_incomplete,'LEDGER','settled owner accounting required')
  }
  insist(latest.episode===episodeArg&&!latest.pending_model_launch&&!latest.active_child&&!latest.model_usage_history_incomplete,'LEDGER','settled owner ledger required')
  insist(Array.isArray(input.reviews)&&input.reviews.length===2,'REVIEWS','original pair')
  const originals=input.reviews.map(r=>{
    closed(r,['path','sha256','bytes','findings_ref','launcher_ref'],'original review input')
    insist(path.posix.dirname(r.path)===directory,'REVIEWS','review owner namespace')
    const rawRef={path:r.path,sha256:r.sha256,bytes:r.bytes}
    const bytes=readFridayArchiveFile(root,rawRef),findingsBytes=readFridayArchiveFile(root,r.findings_ref),launcherBytes=readFridayArchiveFile(root,r.launcher_ref)
    const proof=latest.draft_review_provenance?.[r.path]
    closed(proof,['provider','nonce','launcher_code','review_sha256','launcher_sha256','findings_path','findings_sha256','started_at','finished_at','candidate_evidence_sha256'],'durable review provenance')
    insist(proof.review_sha256===hash(bytes)&&proof.launcher_sha256===hash(launcherBytes)&&proof.findings_path===r.findings_ref.path&&proof.findings_sha256===hash(findingsBytes)&&proof.candidate_evidence_sha256===hash(payload),'LEDGER','raw bindings')
    const a=Date.parse(proof.started_at),b=Date.parse(proof.finished_at)
    insist(Number.isFinite(a)&&Number.isFinite(b)&&Date.parse(capture.captured_at)<=a&&a<=b,'LEDGER_TIME','capture before original review interval')
    // Wrapper output need not echo the nonce. The original review signs it;
    // the durable wrapper ledger binds the exact unmodified log slice bytes.
    const findings=parse(findingsBytes,'findings')
    insist(Object.hasOwn(findings,'process'),'HUMAN_PROCESS','original reviewer process required')
    return {path:r.path,bytes,findingsPath:r.findings_ref.path,findingsBytes,launcherBytes}
  })
  const ledgerProvenance=Object.fromEntries(originals.map(r=>[r.path,latest.draft_review_provenance[r.path]]))
  const signedInput={snapshot,acceptance,reviews:originals,ledgerProvenance,authority:input.authority,inventory:input.inventory,root}
  const signed=verifyFridaySignedDraft(signedInput)
  const renderOptions=parse(snapshot.files[p.paths.render_options],'original render options')
  insist(renderOptions.schema_version==='friday-carousel-render-options-v1'&&renderOptions.episode===episodeArg.toUpperCase(),'RENDER_OPTIONS','full reader requires actual original five-key options')
  const contract=loadEpisodeContract({podcastDir:root,episodeArg}),manifest=buildManifest(contract),htmlRel=manifest.artifacts.friday_carousel?.source_html
  insist(contract.slotType==='fri'&&contract.registry.air_date===input.authority.air_date&&`${episodeArg}/${htmlRel}`===p.paths.html,'AUTHORITY','current contract identity')
  const prefix=`${episodeArg}/${path.posix.dirname(htmlRel)}/`
  insist(p.paths.card===`${prefix}card-data.json`&&p.paths.projection===`${prefix}draft-roster-projection.json`,'AUTHORITY','fixed producer paths')
  // The full protocol has exactly four ordered page pairs, not arbitrary equal
  // nonempty 1080/240 inventories accepted by the early pure stage.
  verifyFridayCarouselReviewImages({episode:episodeArg,directory,prefix,expectedLarge:Object.values(manifest.artifacts.friday_carousel).filter(name=>name.endsWith('.png')).map(name=>`${episodeArg}/${name}`),images:p.images,files:snapshot.files})
  // Independently require the actual source contract and follow raw refs from
  // declared research inputs. The original domain validators still decide
  // calendar/profile/policy/index authority; signed inventory alone never does.
  for(const name of ['episode-registry.json',`${episodeArg}/biaotai-scan.json`,`${episodeArg}/selection-finalization.json`,`${episodeArg}/selection-preflight.json`,`${episodeArg}/selection-first-pass.json`,`${episodeArg}/audience-brief.json`,`${episodeArg}/cowork/brief.research.json`,`${episodeArg}/cowork/source-freeze.json`,`${episodeArg}/research-mainline-trading-calendar-${input.authority.air_date}.json`,'data/strategy-evaluation/research-mainline-shadow-index.json'])insist(Object.hasOwn(p.source_sha256,name)&&Object.hasOwn(p.files,name),'SOURCE_CLOSURE',name)
  const brief=parse(snapshot.files[`${episodeArg}/cowork/brief.research.json`],'research brief')
  assertFridayResearchRuntimeInputs({root,episode:episodeArg,brief})
  // The research seal freezes method roles to their original snapshots.
  // Canonical method files may advance after that seal and are deliberately
  // absent from the producer's card source map.
  const methodManifest=`${episodeArg}/cowork/method-snapshots/manifest.json`
  insist(Object.hasOwn(p.source_sha256,methodManifest)&&Object.hasOwn(p.files,methodManifest),'SOURCE_CLOSURE',methodManifest)
  const methods=readActiveBoundMethodSnapshots({podcastDir:root,episode:episodeArg}).inputs
  const byRole=new Map(methods.map(row=>[row.role,row]))
  for(const row of [...(brief.required_inputs??[]),...(brief.optional_inputs??[]).filter(x=>x.consumable===true)]){
    const method=byRole.get(row.role),name=method?.snapshot_path??row.path
    relative(name)
    insist(Object.hasOwn(p.source_sha256,name)&&Object.hasOwn(p.files,name),'SOURCE_CLOSURE',name)
    if(method)insist(p.source_sha256[name]===method.sha256&&snapshot.files[name].length===method.bytes,'SOURCE_CLOSURE',`bound method: ${name}`)
  }
  // The original producer's collector is fixed code, not an injected callback
  // or input.inventory assertion. Retain every source, including signed nulls.
  const collected=cardSourceSnapshot(root,episodeArg)
  for(const name of Object.keys(collected))insist(Object.hasOwn(p.source_sha256,name),'SOURCE_CLOSURE',`producer collector: ${name}`)
  const requiredResources=collectFridayCarouselResources({root,html:snapshot.files[p.paths.html].toString()})
  for(const name of requiredResources)insist(p.paths.resources.includes(name)&&Object.hasOwn(p.files,name),'RESOURCE_CLOSURE',name)
  const releaseBytes=read(root,lifecycle.receipt),chain=releaseBytes.toString().trim().split('\n').map(s=>parse(Buffer.from(s),'release entry'))
  const prep=chain.filter(x=>x.stage==='PREPARING'),frozen=chain.at(-1)
  insist(prep.length===1&&chain[0]===prep[0]&&frozen?.stage==='FROZEN'&&chain.every(x=>x.episode===episodeArg),'PREPARING','single original PREPARING to FROZEN chain')
  const preparingRaw=prep[0],issuedAt=preparingRaw.issued_at
  insist(preparingRaw.acceptance?.path===input.acceptance_ref.path&&preparingRaw.acceptance.sha256===input.acceptance_ref.sha256,'PREPARING','original acceptance raw ref')
  insist(isDeepStrictEqual(preparingRaw.reviews,Object.fromEntries(originals.map(r=>[r.path,hash(r.bytes)]))),'PREPARING','exact original pair refs')
  const times=chain.map(x=>Date.parse(x.at))
  insist(chain.filter(x=>x.stage==='FROZEN').length===1&&chain.every(x=>['PREPARING','PROMOTED','FREEZE_FAILED','FROZEN'].includes(x.stage))&&times.every((n,i)=>Number.isFinite(n)&&(i===0||n>=times[i-1])),'PREPARING','original ordered producer chain')
  for(const r of originals)insist(Date.parse(ledgerProvenance[r.path].finished_at)<=Date.parse(issuedAt),'PREPARING','review must finish before issue')
  const projection=parse(snapshot.files[p.paths.projection],'projection'),card=parse(snapshot.files[p.paths.card],'card'),html=snapshot.files[p.paths.html].toString()
  const preparing={episode:episodeArg,issued_at:issuedAt,draft_evidence_sha256:hash(payload)}
  const plan=expectedFridayReleasePlan({root,episodeArg,projection,draftHtml:html,draftCard:card,issuedAt})
  const planned=Object.fromEntries(plan.map(x=>[x.rel,hash(Buffer.from(x.bytes))]))
  insist(isDeepStrictEqual(preparingRaw.outputs,planned),'PREPARING','full original planned outputs')
  insist(isDeepStrictEqual(Object.keys(frozen.outputs??{}).sort(),[...Object.keys(planned),`${episodeArg}/published-calls.json`,`${episodeArg}/selection-validation-issuance.json`].sort()),'FROZEN','only full ordinary producer output set')
  for(const item of plan){insist(frozen.outputs?.[item.rel]===planned[item.rel],'FROZEN','planned output');if(item.draft)insist(preparingRaw.draft?.[item.rel]===item.draft,'PREPARING','original draft bytes')}
  const derived=new Set([...Object.keys(planned),`${episodeArg}/published-calls.json`,`${episodeArg}/selection-validation-issuance.json`,lifecycle.receipt])
  for(const [name,value]of Object.entries(p.source_sha256))if(value===null&&!derived.has(name)){
    // Fail on a newly appeared source as well as a removed source. The only
    // signed-absence changes are this producer's explicit release outputs.
    try{read(root,name);throw new FridayEquivalenceBlocked('SOURCE_ABSENCE',name)}catch(e){if(e.code!=='RAW_MISSING')throw e}
  }
  const immutable=[ref(inputName,inputBytes),ref(modeName,modeBytes),ref(captureName,captureBytes),input.acceptance_ref,...input.reviews.flatMap(r=>[{path:r.path,sha256:r.sha256,bytes:r.bytes},r.findings_ref,r.launcher_ref]),ref(lifecycle.receipt,releaseBytes)]
  const expected=new Map(Object.entries(snapshot.files));for(const item of plan)expected.set(item.rel,Buffer.from(item.bytes))
  const currentFiles={}
  for(const [name,b]of expected){
    const current=read(root,name)
    const logical=!plan.some(x=>x.rel===name)&&['episode-registry.json','data/strategy-evaluation/research-mainline-shadow-index.json'].includes(name)
    const scopedQa=!plan.some(x=>x.rel===name)&&isFridayScopedQaOutput(p,name)
    insist(scopedQa?fridayRoleQaBindingSha({episode:episodeArg,name,role:input.authority.role,bytes:current})===p.output_sha256['card-qa.config.json']:logical?fridaySourceBindingSha({root,episode:episodeArg,name,bytes:current})===p.source_sha256[name]:current.equals(b),'TRANSFORMATION',name)
    // The pure stage checks raw equality; for the two explicitly supported
    // logical identities retain the archived raw in that comparison only.
    currentFiles[name]=logical?b:current
  }
  const artifacts=verifyFridayArtifactTransformation({...signedInput,preparing,currentFiles})
  try{validateDraftProjection({root,episodeArg,projection,card,html,paths:{contract,epDir:path.join(root,episodeArg),scan:path.join(root,episodeArg,'biaotai-scan.json'),finalization:path.join(root,episodeArg,'selection-finalization.json')}})}catch(e){throw new FridayEquivalenceBlocked('DRAFT_AUTHORITY',e.message)}
  for(const [name,digest]of Object.entries(frozen.outputs??{})){const b=read(root,name);insist(hash(b)===digest,'FROZEN',name)}
  insist(Object.hasOwn(frozen.outputs,`${episodeArg}/published-calls.json`)&&Object.hasOwn(frozen.outputs,`${episodeArg}/selection-validation-issuance.json`),'FROZEN','published and issuance required')
  const published=parse(read(root,`${episodeArg}/published-calls.json`),'published')
  insist(!published.published_at&&Array.isArray(published.published_versions)&&published.published_versions.length===0,'PUBLISHED','future new chain only')
  // Snapshot current immutable refs. Mutable latest is revalidated for the exact
  // detached pair on every read, never placed in a self-referential SHA chain.
  insist(isDeepStrictEqual(resolveFridayCardLifecycle(root,episodeArg),lifecycle),'GENERATION_DRIFT','selected evidence changed during inspection')
  return {...context,input,inputBytes,inputName,p,snapshot,acceptance,originals,ledgerProvenance,signed,artifacts,plan,preparing,preparingRaw,frozen,immutable,
    current_refs:[...expected].map(([name])=>isFridayScopedQaOutput(p,name)
      ?{path:name,sha256:p.output_sha256['card-qa.config.json'],binding:FRIDAY_ROLE_QA_BINDING}:['episode-registry.json','data/strategy-evaluation/research-mainline-shadow-index.json'].includes(name)
      ?{path:name,sha256:p.source_sha256[name],binding:'friday-source-binding/v1'}:ref(name,read(root,name))),published_ref:ref(`${episodeArg}/published-calls.json`,read(root,`${episodeArg}/published-calls.json`)),code_pins:codePins(root)}
}

function leafValue(c) {
  return {schema_version:'friday-equivalence-artifacts/v1',episode:c.episodeArg,evidence_mode:EQUIVALENCE_MODE,draft_evidence_sha256:c.signed.draft_evidence_sha256,
    input:ref(c.inputName,c.inputBytes),original_refs:c.immutable,current_refs:c.current_refs,code_pins:c.code_pins,published:c.published_ref}
}
function artifactsLeaf(c) {
  const name=`${c.lifecycle.directory}/equivalence-artifacts.json`,b=read(c.root,name),value=parse(b,'artifacts leaf')
  insist(isDeepStrictEqual(value,leafValue(c)),'ARTIFACT_PROOF','full inspection refs or code drift')
  return {path:name,sha256:hash(b),bytes:b.length}
}
export async function auditFridayMechanicalRelease(o) {
  const before=loadFridayMechanicalContext(o)
  if(fs.existsSync(path.join(before.root,before.lifecycle.directory,'equivalence-artifacts.json')))return verifyFridayMechanicalRelease({...o,phase:'artifacts'})
  await verifyExpectedPublishedSnapshot({root:before.root,episodeArg:before.episodeArg,card:before.p.paths.html.slice(before.episodeArg.length+1),policy:'quadrants-v2'})
  const after=loadFridayMechanicalContext(o)
  insist(isDeepStrictEqual(leafValue(before),leafValue(after)),'AUDIT_DRIFT','browser interval')
  stableWrite(after.root,`${after.lifecycle.directory}/equivalence-artifacts.json`,encoded(leafValue(after)))
  return verifyFridayMechanicalRelease({...o,phase:'artifacts'})
}

const PROCESS_IDS=['CARD-COPY-04','CARD-COPY-05','CARD-ILLO-02','CARD-PROC-01','CARD-PROC-02','CARD-COVER-02','CARD-AUD-01']
function humanReceipts(c,leaf) {
  const originals=['claude','codex'].map(provider=>{
    const row=c.originals.find(r=>c.ledgerProvenance[r.path].provider===provider),f=parse(row.findingsBytes,'findings'),p=f.process
    closed(p,['reviewers','audited','items','audience'],'reviewer process')
    insist(isDeepStrictEqual(p.reviewers,[provider])&&Array.isArray(p.audited)&&p.audited.length&&p.audited.every(x=>typeof x==='string'&&x.trim()),'HUMAN_PROCESS','own provider and real audits')
    insist(isDeepStrictEqual(Object.keys(p.items??{}).sort(),[...PROCESS_IDS].sort()),'HUMAN_PROCESS','complete original item population')
    for(const [id,item]of Object.entries(p.items)){
      closed(item,['status','note'],'original process item')
      insist(typeof item.note==='string'&&item.note.trim()&&(item.status==='pass'||(id==='CARD-ILLO-02'&&item.status==='n_a')),'HUMAN_PROCESS',id)
    }
    return {provider,row,findings:f,process:p}
  })
  insist(isDeepStrictEqual(originals[0].process.audience,originals[1].process.audience),'HUMAN_PROCESS','original audience disagreement')
  const items=Object.fromEntries(PROCESS_IDS.map(id=>{
    const [a,b]=originals.map(x=>x.process.items[id]);insist(a.status===b.status,'HUMAN_PROCESS','original status disagreement')
    return [id,{status:a.status,note:`Claude：\n${a.note}\nCodex：\n${b.note}`}]
  }))
  const transition={schema_version:'friday-carousel-human-materialization/v1',artifact_proof:leaf,draft_evidence_sha256:c.signed.draft_evidence_sha256,
    originals:originals.map(({provider,row})=>({provider,path:row.path,review_sha256:hash(row.bytes),findings_sha256:hash(row.findingsBytes)}))}
  const html=c.p.paths.html.slice(c.episodeArg.length+1),scope=path.posix.dirname(html),reviewed_at=c.preparing.issued_at
  const base={episode:c.episodeArg.toUpperCase()}
  const processReceipt={...base,reviews:[{scope,reviewed_at,reviewers:['Claude','Codex'],audited:[...new Set(originals.flatMap(x=>x.process.audited))],audience:originals[0].process.audience,
    cards:[{rel:html,sha256:c.frozen.outputs[c.p.paths.html]}],items,mechanical_transition:transition}]}
  const note=originals.map(({provider,findings})=>`${provider}：\n`+findings.cards.map(row=>`${row.path}\n${row.content}\n${row.numbers}\n1080：${row.view_1080}\n240：${row.view_240}`).join('\n')).join('\n')
  const visualReceipt={...base,reviews:[{scope,reviewed_by:'Claude／Codex',reviewed_at,note,pngs:c.p.images.filter(x=>x.view===1080).map(x=>({rel:x.path.slice(c.episodeArg.length+1),sha256:x.sha256})),mechanical_transition:transition}]}
  return {process:processReceipt,visual:visualReceipt}
}
// Pure projection, not authentication. Callers cannot pass its return value to
// a gate as proof: the reader reconstructs it from authenticated originals.
export function buildFridayCarouselHumanReceipts({episode,html,htmlSha,images,draftEvidenceSha,issuedAt,artifactProof,reviews}) {
  insist(/^ep[1-9]\d*$/u.test(episode??'')&&typeof html==='string'&&html.startsWith(`${episode}/`)&&SHA.test(htmlSha)&&SHA.test(draftEvidenceSha)&&Number.isFinite(Date.parse(issuedAt)),'HUMAN_PROCESS','identity')
  insist(Array.isArray(images)&&images.length===8&&images.every(x=>typeof x.path==='string'&&SHA.test(x.sha256)),'HUMAN_PROCESS','image inventory')
  insist(Array.isArray(reviews)&&reviews.length===2&&isDeepStrictEqual(reviews.map(x=>x.provider).sort(),['claude','codex']),'HUMAN_PROCESS','original pair')
  for(const r of reviews){
    insist(Buffer.isBuffer(r.bytes)&&Buffer.isBuffer(r.findingsBytes),'HUMAN_PROCESS','raw original bytes')
    const f=parse(r.findingsBytes,'findings')
    insist(f.schema_version==='friday-human-findings/v1'&&f.provider===r.provider&&f.draft_evidence_sha256===draftEvidenceSha&&isDeepStrictEqual(f.cards?.map(x=>x.path),images.filter(x=>x.view===1080).map(x=>x.path)),'HUMAN_PROCESS','signed subject/card population')
    for(const row of f.cards)insist(['content','numbers','view_1080','view_240'].every(key=>typeof row[key]==='string'&&row[key].trim()),'HUMAN_PROCESS','original per-card findings')
  }
  return humanReceipts({episodeArg:episode,p:{paths:{html},images},signed:{draft_evidence_sha256:draftEvidenceSha},frozen:{outputs:{[html]:htmlSha}},preparing:{issued_at:issuedAt},
    originals:reviews.map(({path,bytes,findingsBytes})=>({path,bytes,findingsBytes})),ledgerProvenance:Object.fromEntries(reviews.map(r=>[r.path,{provider:r.provider}]))},artifactProof)
}
export function expectedFridayCarouselHumanReceipts(o) {
  const c=loadFridayMechanicalContext(o),leaf=artifactsLeaf(c)
  return {artifact_proof:leaf,...humanReceipts(c,leaf)}
}
function receiptName(c,name) {
  return `${c.lifecycle.ownerDirectory && c.lifecycle.directory!==c.lifecycle.ownerDirectory ? c.lifecycle.directory : c.episodeArg}/${name}`
}
export function materializeFridayMechanicalReceipts(o) {
  const c=loadFridayMechanicalContext(o),leaf=artifactsLeaf(c),receipts=humanReceipts(c,leaf)
  const files={'card-process-receipt.json':encoded(receipts.process),'visual-signoff.json':encoded(receipts.visual)}
  // Preflight both before creating either. Existing different receipts are
  // evidence, not material to overwrite or silently migrate.
  for(const [name,b]of Object.entries(files)){const target=path.join(c.root,receiptName(c,name));if(fs.existsSync(target))readFridayArchiveFile(c.root,ref(receiptName(c,name),b))}
  for(const [name,b]of Object.entries(files))stableWrite(c.root,receiptName(c,name),b)
  return {schema_version:'friday-carousel-human-receipts/v1',artifact_proof:leaf,files:Object.entries(files).map(([name,b])=>ref(receiptName(c,name),b))}
}

const canonicalValue=x=>Array.isArray(x)?x.map(canonicalValue):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonicalValue(x[k])])):x
const canonicalHash=x=>hash(JSON.stringify(canonicalValue(x)))
const SOURCE_MODE='friday-carousel-source-transition/v1'
function sourceTransition(c,leaf,entry,receipt) {
  const baselineName=`${c.lifecycle.directory}/equivalence-source-baseline.json`
  insist(Object.hasOwn(c.p.files,baselineName),'SOURCE_BASELINE','pre-review raw baseline missing from signed payload')
  const baselineBytes=c.snapshot.files[baselineName],baseline=parse(baselineBytes,'signed source baseline')
  insist(baseline.schema_version===2&&baseline.episode===c.episodeArg.toUpperCase()&&!baseline.binding_mode,'SOURCE_BASELINE','ordinary schema2 source baseline only')
  const transition=entry?.mechanical_equivalence
  closed(transition,['schema_version','artifact_proof','baseline','draft_evidence_sha256'],'source mechanical transition')
  insist(transition.schema_version===SOURCE_MODE&&isDeepStrictEqual(transition.artifact_proof,leaf)&&transition.draft_evidence_sha256===c.signed.draft_evidence_sha256&&isDeepStrictEqual(transition.baseline,ref(baselineName,baselineBytes)),'SOURCE_TRANSITION','original leaf/baseline bindings')
  insist(entry.action==='scope_extension'&&Array.isArray(entry.review_evidence)&&entry.review_evidence.length===0&&entry.subject_sha256===canonicalHash(entry.subject),'SOURCE_TRANSITION','mechanical audit does not invent a new review')
  const s=entry.subject,scope=path.posix.dirname(c.p.paths.html.slice(c.episodeArg.length+1))
  insist(s?.episode===c.episodeArg.toUpperCase()&&s.schema==='scope-extension-subject/v1'&&s.added_cards?.length===0&&s.added_roles?.length===0&&s.refreshed_scopes?.length===1&&s.refreshed_scopes[0].scope===scope,'SOURCE_TRANSITION','only original carousel refresh')
  const relativePlan=new Map(c.plan.map(x=>[x.rel.slice(c.episodeArg.length+1),hash(Buffer.from(x.bytes))]))
  relativePlan.set('published-calls.json',c.published_ref.sha256)
  const expectedSources={...baseline.source_hashes}
  for(const [key,sha]of relativePlan)if(Object.hasOwn(expectedSources,key)||key==='published-calls.json')expectedSources[key]=sha
  const expectedTemplates={...baseline.template_hashes}
  const html=c.p.paths.html.slice(c.episodeArg.length+1)
  insist(Object.hasOwn(expectedTemplates,html),'SOURCE_BASELINE','original HTML not bound')
  expectedTemplates[html]=c.frozen.outputs[c.p.paths.html]
  insist(isDeepStrictEqual(receipt.source_hashes,expectedSources)&&isDeepStrictEqual(receipt.template_hashes,expectedTemplates),'SOURCE_TRANSITION','only full producer plan may change source/template maps')
  insist(isDeepStrictEqual(receipt.cards,baseline.cards)&&isDeepStrictEqual(receipt.card_roles,baseline.card_roles)&&isDeepStrictEqual(receipt.render_fingerprint,baseline.render_fingerprint),'SOURCE_TRANSITION','pixels/role/renderer/font baseline unchanged')
  const originalHistory=baseline.audit_history??[]
  insist(isDeepStrictEqual(receipt.audit_history,[...originalHistory,entry]),'SOURCE_TRANSITION','complete original audit history prefix')
  // Original source checker validates schema2/HEAD/population/resources and the
  // subject semantics. Independently bind its full current state here, so a
  // stored typed kind can never substitute an arbitrary current source map.
  const state={source_hashes_sha256:canonicalHash(receipt.source_hashes),template_hashes_sha256:canonicalHash(receipt.template_hashes),cards_sha256:canonicalHash(receipt.cards),card_roles_sha256:canonicalHash(receipt.card_roles)}
  insist(isDeepStrictEqual(s.current_state,state),'SOURCE_TRANSITION','full current state')
  const human=humanReceipts(c,leaf)
  insist(isDeepStrictEqual(s.gate_receipts,{card_process_receipt_sha256:hash(encoded(human.process)),visual_signoff_sha256:hash(encoded(human.visual))}),'SOURCE_TRANSITION','original human projections')
  return transition
}
export function fridayCarouselSourceTransitionFields(o) {
  const c=loadFridayMechanicalContext(o),leaf=artifactsLeaf(c),name=`${c.lifecycle.directory}/equivalence-source-baseline.json`
  insist(Object.hasOwn(c.p.files,name),'SOURCE_BASELINE','root must capture original schema2 baseline before pair')
  return {schema_version:SOURCE_MODE,artifact_proof:leaf,baseline:ref(name,c.snapshot.files[name]),draft_evidence_sha256:c.signed.draft_evidence_sha256}
}
// Staging seam for the existing source CLI; caller values are compared to the
// authenticated baseline and exact producer plan, not accepted as authority.
export function validateFridayCarouselSourceTransition({root,episodeArg,entry,receipt}) {
  const c=loadFridayMechanicalContext({root,episodeArg}),leaf=artifactsLeaf(c)
  return sourceTransition(c,leaf,entry,receipt)
}
export function verifyFridayCarouselSourceReceipt(o) {
  const c=loadFridayMechanicalContext(o),leaf=artifactsLeaf(c),name=receiptName(c,'card-render-receipt.json'),b=read(c.root,name),receipt=parse(b,'source receipt')
  const entry=receipt.audit_history?.at(-1)
  sourceTransition(c,leaf,entry,receipt)
  return ref(name,b)
}

function receiptSubjects(c,leaf) {
  const human=humanReceipts(c,leaf)
  const receipts=Object.entries({'card-process-receipt.json':human.process,'visual-signoff.json':human.visual}).map(([name,value])=>{
    const r=ref(receiptName(c,name),encoded(value));readFridayArchiveFile(c.root,r);return r
  })
  receipts.push(verifyFridayCarouselSourceReceipt({root:c.root,episodeArg:c.episodeArg}))
  return receipts
}
function gateResults(c,leaf,receipts) {
  const name=`${c.lifecycle.directory}/equivalence-gates.json`,bytes=read(c.root,name),value=parse(bytes,'five gate results')
  closed(value,['schema_version','episode','artifact_proof','receipts','gates','code_pins'],'five gate results')
  insist(value.schema_version==='friday-equivalence-gates/v1'&&value.episode===c.episodeArg&&isDeepStrictEqual(value.artifact_proof,leaf)&&isDeepStrictEqual(value.receipts,receipts)&&isDeepStrictEqual(value.code_pins,c.code_pins),'FIVE_GATES','exact current DAG')
  insist(Array.isArray(value.gates)&&isDeepStrictEqual(value.gates.map(x=>x.gate),GATES),'FIVE_GATES','fixed five gate outputs')
  for(const gate of value.gates){
    closed(gate,['gate','code','argv','output'],'gate result')
    insist(gate.code===0&&isDeepStrictEqual(gate.argv,gateArgs(c,gate.gate))&&gate.output.path===`${c.lifecycle.directory}/mechanical-${gate.gate}.log`,'FIVE_GATES','actual fixed CLI results')
    readFridayArchiveFile(c.root,gate.output)
  }
  return ref(name,bytes)
}
export function verifyFridayMechanicalRelease(o) {
  const {phase}=options(o,true),fixed={root:o.root,episodeArg:o.episodeArg},c=loadFridayMechanicalContext(fixed),leaf=artifactsLeaf(c)
  const proof={kind:'FRIDAY_RELEASE_EQUIVALENCE',schema_version:'friday-release-equivalence/v1',phase,episode:c.episodeArg,evidence_mode:EQUIVALENCE_MODE,
    draft_evidence_sha256:c.signed.draft_evidence_sha256,artifact_proof:leaf,artifacts:c.artifacts.artifacts}
  if(phase==='artifacts')return proof
  const receipts=receiptSubjects(c,leaf),gates=gateResults(c,leaf,receipts)
  if(phase==='receipts')return {...proof,receipts,gates}
  const name=`${c.lifecycle.directory}/equivalence-completion.json`,bytes=read(c.root,name),completion=parse(bytes,'completion manifest')
  closed(completion,['schema_version','episode','artifact_proof','original_refs','receipts','gates','code_pins'],'completion manifest')
  insist(completion.schema_version==='friday-equivalence-completion/v1'&&completion.episode===c.episodeArg&&isDeepStrictEqual(completion.artifact_proof,leaf)&&isDeepStrictEqual(completion.original_refs,c.immutable)&&isDeepStrictEqual(completion.receipts,receipts)&&isDeepStrictEqual(completion.gates,gates)&&isDeepStrictEqual(completion.code_pins,c.code_pins),'COMPLETION','exact original receipt/code DAG')
  return {...proof,receipts,gates,completion:ref(name,bytes)}
}

const GATES=['check-card-source-alignment','check-card-process','check-visual-signoff','check-card-qa','check-forecast-contracts']
function gateArgs(c,gate){return [path.join(c.root,'tools',`${gate}.mjs`),c.episodeArg,...(gate==='check-forecast-contracts'?[]:['--research-role','friday_carousel'])]}
export function finalizeFridayMechanicalRelease(o) {
  const before=loadFridayMechanicalContext(o),leaf=artifactsLeaf(before),receipts=receiptSubjects(before,leaf),gates=[]
  if(fs.existsSync(path.join(before.root,before.lifecycle.directory,'equivalence-completion.json')))return verifyFridayMechanicalRelease(o)
  for(const gate of GATES){
    const argv=gateArgs(before,gate),result=spawnSync(process.execPath,argv,{cwd:before.root,encoding:'utf8',maxBuffer:32*1024*1024,timeout:300000})
    const output=Buffer.from((result.stdout??'')+(result.stderr??''))
    insist(!result.error&&result.status===0&&output.length>0,'FIVE_GATES',`${gate}: exit ${result.status}; ${(result.stderr??'').slice(-500)}`)
    gates.push({gate,code:0,argv,output:ref(`${before.lifecycle.directory}/mechanical-${gate}.log`,output)})
    stableWrite(before.root,gates.at(-1).output.path,output)
  }
  const after=loadFridayMechanicalContext(o),rechecked=receiptSubjects(after,artifactsLeaf(after))
  insist(isDeepStrictEqual(leafValue(before),leafValue(after))&&isDeepStrictEqual(receipts,rechecked),'GATE_DRIFT','gate interval')
  const gateRecord={schema_version:'friday-equivalence-gates/v1',episode:after.episodeArg,artifact_proof:leaf,receipts,gates,code_pins:after.code_pins}
  stableWrite(after.root,`${after.lifecycle.directory}/equivalence-gates.json`,encoded(gateRecord))
  const completion={schema_version:'friday-equivalence-completion/v1',episode:after.episodeArg,artifact_proof:leaf,original_refs:after.immutable,receipts,gates:gateResults(after,leaf,receipts),code_pins:after.code_pins}
  stableWrite(after.root,`${after.lifecycle.directory}/equivalence-completion.json`,encoded(completion))
  return verifyFridayMechanicalRelease(o)
}

function main() {
  const args=process.argv.slice(2),episodeArg=args.shift(),value=k=>{const n=args.indexOf(k);return n<0?undefined:args[n+1]}
  const root=value('--root')??path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..'),phase=value('--phase')??'complete'
  const operations=['--audit','--materialize','--complete','--check'].filter(x=>args.includes(x))
  const allowed=new Set(operations)
  for(let i=0;i<args.length;i++){if(['--root','--phase'].includes(args[i])){insist(typeof args[++i]==='string','CLI','missing value');continue}insist(allowed.has(args[i]),'CLI',args[i])}
  insist(operations.length===1,'CLI','exactly one operation')
  const o={root,episodeArg}
  const result=operations[0]==='--audit'?auditFridayMechanicalRelease(o):operations[0]==='--materialize'?materializeFridayMechanicalReceipts(o):operations[0]==='--complete'?finalizeFridayMechanicalRelease(o):verifyFridayMechanicalRelease({...o,phase})
  return Promise.resolve(result).then(x=>console.log(JSON.stringify(x,null,2)))
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))Promise.resolve().then(main).catch(e=>{console.error(e.message);process.exitCode=1})
