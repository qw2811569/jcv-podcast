// A verified locator is evidence only. This module never grants repair or calls models.
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { isDeepStrictEqual as equal } from 'node:util'
import { readFridayReviewPair } from './friday-review-pair-journal.mjs'
const sha=raw=>crypto.createHash('sha256').update(raw).digest('hex')
const SHA=/^[a-f0-9]{64}$/u
const directories={friday_carousel:'下週族群風向',weekly_taiwan_watch:'每週台股大小事',weekly_event_review:'上週大小事開獎'}
const insist=(value,code)=>{if(!value)throw Error(`FRIDAY_TYPED_${code}`)}
const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value)
function closed(value,keys){insist(object(value)&&keys.every(k=>Object.hasOwn(value,k))&&Object.keys(value).every(k=>keys.includes(k)),'SCHEMA')}
function relative(value){insist(typeof value==='string'&&value.length>0&&!path.isAbsolute(value)&&!value.includes('\\')&&!value.includes('\0')&&value.split('/').every(p=>p&&p!=='.'&&p!=='..'),'PATH');return value}
function checkRef(value){closed(value,['path','sha256','bytes']);relative(value.path);insist(SHA.test(value.sha256)&&Number.isSafeInteger(value.bytes)&&value.bytes>0,'REF')}
function original(root,rel){
 relative(rel);insist(path.resolve(root)===fs.realpathSync(root),'ROOT_ALIAS')
 const descriptors=[]
 try{
  let parent=fs.openSync(root,fs.constants.O_RDONLY|fs.constants.O_DIRECTORY|fs.constants.O_NOFOLLOW);descriptors.push(parent)
  const parts=rel.split('/')
  for(const part of parts.slice(0,-1)){parent=fs.openSync(`/proc/self/fd/${parent}/${part}`,fs.constants.O_RDONLY|fs.constants.O_DIRECTORY|fs.constants.O_NOFOLLOW);descriptors.push(parent)}
  const file=`/proc/self/fd/${parent}/${parts.at(-1)}`,fd=fs.openSync(file,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK);descriptors.push(fd)
  const before=fs.fstatSync(fd);insist(before.isFile()&&before.nlink===1,'FILE_ALIAS')
  const raw=fs.readFileSync(fd),after=fs.fstatSync(fd),named=fs.lstatSync(file)
  insist(['dev','ino','size','mtimeMs','ctimeMs','nlink'].every(k=>before[k]===after[k]&&after[k]===named[k]),'READ_DRIFT')
  insist(raw.length>0,'EMPTY');return raw
 }finally{for(const fd of descriptors.reverse())fs.closeSync(fd)}
}
function parse(raw){
 const text=raw.toString('utf8');insist(Buffer.from(text).equals(raw),'UTF8')
 const value=JSON.parse(text),stack=[]
 // JSON.parse validates grammar; scan the same string tokens to reject keys it
 // would otherwise overwrite, including identical keys written with escapes.
 for(const token of text.matchAll(/"(?:\\[\s\S]|[^"\\])*"|[{}\[\],:]/gu)){
  const part=token[0],frame=stack.at(-1)
  if(part==='{')stack.push({keys:new Set(),key:true})
  else if(part==='[')stack.push({keys:null})
  else if(part==='}'||part===']')stack.pop()
  else if(frame?.keys){
   if(part===',')frame.key=true
   else if(part===':')frame.key=false
   else if(part.startsWith('"')&&frame.key){const key=JSON.parse(part);insist(!frame.keys.has(key),'JSON_DUPLICATE_KEY');frame.keys.add(key)}
  }
 }
 return value
}
function finiteExact(value){return typeof value==='number'&&Number.isFinite(value)&&(!Number.isInteger(value)||Number.isSafeInteger(value))}
function valueAt(value,pointer){
 insist(typeof pointer==='string'&&pointer.startsWith('/')&&!pointer.includes('\0'),'POINTER')
 for(const encoded of pointer.slice(1).split('/')){
  insist(!/~(?:[^01]|$)/u.test(encoded),'POINTER_ESCAPE')
  const key=encoded.replace(/~1/gu,'/').replace(/~0/gu,'~')
  insist(!['__proto__','prototype','constructor'].includes(key),'POINTER_PROPERTY')
  insist(value!==null&&typeof value==='object'&&Object.hasOwn(value,key),'POINTER_PROPERTY')
  if(Array.isArray(value))insist(/^(?:0|[1-9]\d*)$/u.test(key)&&Number.isSafeInteger(Number(key))&&Number(key)<value.length,'POINTER_INDEX')
  value=value[key]
 }
 return value
}
function numberAt(value,pointer){const found=valueAt(value,pointer);insist(finiteExact(found),'NUMBER');return found}
function nonemptyText(value){return typeof value==='string'&&value.trim().length>0}
function textAt(value,pointer){const found=valueAt(value,pointer);insist(nonemptyText(found),'TEXT');return found}
function visibleText(value,pointer,role){
 // Closed renderer-input allowlist, not caller-supplied semantic mappings.
 // weekly-taiwan-watch-render.mjs: renderCover/renderEventCard. Source labels,
 // metadata, folios, dates and layout settings do not locate content claims.
 if(role!=='friday_carousel'){
  insist(value.schema_version==='weekly-taiwan-watch-card-data/v3'&&value.series===(role==='weekly_taiwan_watch'?'每週台股大小事':'大小事後來呢'),'TEXT_SCHEMA')
  if(/^\/cover\/(?:headline|question|kicker|scope)$/u.test(pointer))return
  const match=pointer.match(/^\/cards\/(0|[1-9]\d*)\/(headline|title|fact|watch|uncertainty|details\/(?:0|[1-9]\d*)\/text)$/u)
  insist(match,'TEXT_TARGET_FIELD')
  const card=value.cards?.[Number(match[1])];insist(object(card),'TEXT_TARGET_FIELD')
  if(match[2]==='title')insist(card.headline===null||card.headline===undefined,'TEXT_HIDDEN')
  if(match[2]==='uncertainty')insist(!/時間表(?:尚)?未公開/u.test(card.time_label??''),'TEXT_HIDDEN')
  return
 }
 // friday-carousel-presentation.mjs plus cleanupFridayCopy/stripFridayExplanations:
 // market/industry sub, q4 disclosure and some status tags are removed. Keep
 // only direct, retained string inputs; never format numbers or take substrings.
 insist(value.schema_version===1&&!value.reviewed_presentation,'TEXT_SCHEMA')
 if(/^\/ranking\/(?:0|[1-9]\d*)\/name$/u.test(pointer))return
 if(/^\/score\/items\/(?:0|[1-9]\d*)\/(?:slot|verdict)$/u.test(pointer)){
  if(pointer.endsWith('/slot'))insist(!['週一開盤至週五收盤','當週首個交易日開盤至週五收盤','當週首個交易日開盤至最後交易日收盤'].includes(valueAt(value,pointer)),'TEXT_HIDDEN')
  return
 }
 insist(false,'TEXT_TARGET_FIELD')
}
export function inspectFridayTypedRepairFindings(originalPairOptions){
 // Never accept an isolated journal from a caller: same original identity and ledger.
 const journal=readFridayReviewPair(originalPairOptions),root=originalPairOptions.root
 const reads=new Map(),blockers=[],valid=[]
 const read=ref=>{checkRef(ref);const raw=original(root,ref.path);insist(raw.length===ref.bytes&&sha(raw)===ref.sha256,'REF_DRIFT');if(reads.has(ref.path))insist(raw.equals(reads.get(ref.path)),'READ_DRIFT');reads.set(ref.path,raw);return raw}
 const inventory=new Map(journal.archive_refs.map(r=>[r.path,r]))
 const archived=ref=>{checkRef(ref);insist(inventory.has(ref.path)&&equal(inventory.get(ref.path),ref),'ARCHIVE_INVENTORY');return read(ref)}
 const candidate=parse(read(journal.candidate_ref)),dir=path.posix.dirname(journal.candidate_ref.path)
 const series=`${journal.episode}/${directories[journal.role]}`,carousel=journal.role==='friday_carousel'
 const identifiers=new Set()
 for(const review of journal.reviews){
  try{parse(read(review.findings_ref))}catch(error){blockers.push({provider:review.provider,code:error.message});continue}
  if(review.verdict==='ACCEPT'&&review.defects.length){blockers.push({provider:review.provider,code:'FRIDAY_TYPED_ACCEPT_DEFECT'});continue}
  if(review.verdict!=='REJECT')continue
  if(review.defects.length===0){blockers.push({provider:review.provider,code:'FRIDAY_TYPED_NO_DEFECTS'});continue}
  for(const defect of review.defects){
   try{
    closed(defect,['defect_id','kind','target','evidence'])
    insist(typeof defect.defect_id==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/u.test(defect.defect_id)&&!identifiers.has(defect.defect_id),'DEFECT_ID');identifiers.add(defect.defect_id)
    const text=defect.kind==='json_text_mismatch/v1'
    insist(text||defect.kind==='json_number_mismatch/v1','UNSUPPORTED_KIND')
    closed(defect.target,['ref','pointer','observed']);closed(defect.evidence,['ref','pointer','expected'])
    const {target,evidence}=defect;checkRef(target.ref);checkRef(evidence.ref)
    insist(text?nonemptyText(target.observed)&&nonemptyText(evidence.expected):finiteExact(target.observed)&&finiteExact(evidence.expected),text?'TEXT':'NUMBER')
    if(carousel){
     const allowed=(text?['card-data.json']:['card-data.json','draft-roster-projection.json']).map(n=>`${series}/${n}`)
     const declared=[candidate.paths?.card,candidate.paths?.projection].filter(n=>allowed.includes(n))
     insist(declared.some(n=>target.ref.path===`${dir}/${n}`),'TARGET_DOMAIN')
     const sourceName=[`${journal.episode}/market-pack.json`,`${journal.episode}/sector-board.json`].find(n=>evidence.ref.path===`${dir}/${n}`)
     insist(sourceName&&journal.source_sha256[sourceName]===evidence.ref.sha256,'EVIDENCE_DOMAIN')
    }else{
     insist(target.ref.path===`${dir}/inputs/card-data.json`,'TARGET_DOMAIN')
     const sourceName=`${series}/raw/${evidence.ref.sha256}.json`
     insist(evidence.ref.path===`${dir}/inputs/raw/${evidence.ref.sha256}.json`&&journal.source_sha256[sourceName]===evidence.ref.sha256,'EVIDENCE_DOMAIN')
     // Existing archived companion source-map, never arbitrary caller metadata.
     const mapRef=inventory.get(`${dir}/inputs/source-map.json`);insist(mapRef,'SOURCE_MAP_REQUIRED')
     const mapRaw=archived(mapRef),mapName=`${series}/source-map.json`
     insist(journal.source_sha256[mapName]===sha(mapRaw),'SOURCE_MAP_DOMAIN')
     const map=parse(mapRaw);insist(Array.isArray(map.sources)&&map.sources.filter(s=>object(s)&&s.raw_sha256===evidence.ref.sha256).length===1,'SOURCE_MAP_EVIDENCE')
    }
    const data=parse(archived(target.ref)),research=parse(archived(evidence.ref))
    if(text)visibleText(data,target.pointer,journal.role)
    const at=text?textAt:numberAt,actual=at(data,target.pointer),expected=at(research,evidence.pointer)
    insist(actual===target.observed&&expected===evidence.expected,'VALUE_MISMATCH')
    // This verifies the reviewer's exact content-correction locator, not that
    // the different sentences prove a factual error or grant repair authority.
    insist(actual!==expected,text?'TEXTS_EQUAL':'NUMBERS_EQUAL')
    valid.push({...defect,provider:review.provider,review_ref:review.review_ref,findings_ref:review.findings_ref,journal_ref:journal.journal_ref,repair_eligible:false,formal:false})
   }catch(error){blockers.push({provider:review.provider,defect_id:typeof defect?.defect_id==='string'?defect.defect_id:null,code:error.message})}
  }
 }
 if(!journal.reviews.some(r=>r.verdict==='REJECT'))blockers.push({code:'FRIDAY_TYPED_NO_REJECT'})
 for(const [rel,raw]of reads)insist(original(root,rel).equals(raw),'READ_DRIFT')
 insist(equal(readFridayReviewPair(originalPairOptions),journal),'PAIR_DRIFT')
 return {schema_version:'friday-typed-repair-findings/v1',status:blockers.length?'NEEDS_STAGE':'TYPED_FINDINGS_VERIFIED',episode:journal.episode,role:journal.role,subject:journal.subject,journal_ref:journal.journal_ref,valid_defects:blockers.length?[]:valid,blockers,repair_eligible:false,formal:false}
}
