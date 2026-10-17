import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import {renderFrozenCard,digest} from './card-renderer.mjs'
const sha=b=>crypto.createHash('sha256').update(b).digest('hex')
const pngSide=(b,n)=>b.length>24&&b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))&&b.readUInt32BE(16)===n&&b.readUInt32BE(20)===n
const safeId=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(x)
export function createHostCallbacks({inputsRoot,manifest,playwrightPath,fontsRoot}){
 const root=path.dirname(inputsRoot),manifestSha=sha(fs.readFileSync(path.join(inputsRoot,'manifest.json')))
 if(manifest.rendererPins?.adapterSha256!==sha(fs.readFileSync(import.meta.filename)))throw Error('ADAPTER_CODE_SHA_MISMATCH')
 const safeRead=(base,rel)=>{
  if(typeof rel!=='string'||path.isAbsolute(rel)||rel.split('/').includes('..'))throw Error('UNSAFE_SOURCE_PATH')
  const p=path.join(base,rel)
  if(!fs.realpathSync(p).startsWith(fs.realpathSync(base)+path.sep)||fs.lstatSync(p).isSymbolicLink())throw Error('UNSAFE_SOURCE_PATH')
  return fs.readFileSync(p)
 }
 const validateFiles=()=>{
  if(sha(safeRead(inputsRoot,'manifest.json'))!==manifestSha)throw Error('MANIFEST_SHA_MISMATCH')
  for(const f of manifest.files){const b=safeRead(inputsRoot,f.path);if(b.length!==f.bytes||sha(b)!==f.sha256)throw Error('SOURCE_SHA_MISMATCH')}
 }
 const fence=(snapshot,candidate,cardId,revision=snapshot.revision)=>({candidateId:candidate.id,versionId:snapshot.versionId,contentSha:snapshot.contentSha,revision,cardId,titleSha256:sha(Buffer.from(candidate.title)),selection:candidate.selection,manifestSha256:manifestSha,rendererPinsSha256:digest(manifest.rendererPins||{})})
 return {
  async render(snapshot,outputDir){
   if(snapshot.renderRequest?.cardId!=='quadrants')throw Error('UNSUPPORTED_CARD')
   if(manifest.cards.find(c=>c.id===snapshot.renderRequest.cardId)?.renderable!==true)throw Error('CARD_NOT_RENDERABLE')
   validateFiles()
   const candidate=snapshot.candidates.find(x=>x.id===snapshot.renderRequest.candidateId)
   if(!candidate)throw Error('EXPLICIT_CANDIDATE_REQUIRED')
   const inputFence=fence(snapshot,candidate,'quadrants')
   const result=await renderFrozenCard({candidate,manifest,inputsRoot,outputDir,playwrightPath,fontsRoot,inputFence})
   const ref=file=>{const b=fs.readFileSync(path.join(outputDir,file));return {file,bytes:b.length,sha256:sha(b)}}
   return {cardId:'quadrants',inputFence,coveredSymbols:candidate.selection,projectionReceipt:ref('projection.json'),original:ref('original.png'),thumbnail:ref('thumb.png'),visualReview:result.visualReview}
  },
  async checks(snapshot){
   const items=['manifest-bytes-sha','symbol-evidence','candidate-linkage','card-linkage','render-integrity','interface'].map(id=>({id,status:'NOT_RUN'}))
   const set=(id,status,detail)=>Object.assign(items.find(x=>x.id===id),{status,...(detail?{detail}: {})})
   let error,checkJob,candidate
   try{
    validateFiles();set('manifest-bytes-sha','PASS')
    const allowed=new Set(manifest.allowedSymbols.map(x=>x.symbol))
    const sourceLinked=c=>{
     const source=manifest.candidates.find(x=>x.id===c.id)
     if(!source||c.draftFile&&c.draftFile!==source.draftFile||c.sandbox_exercise!==true||digest(c.derivedFrom)!==digest(source.derivedFrom))return false
     const original=safeRead(inputsRoot,source.draftFile)
     return sha(original)===source.derivedFrom?.sourceSha256&&typeof c.draft==='string'&&c.draft.trim().length>0&&!c.draft.includes('\0')&&Buffer.byteLength(c.draft)<=512*1024
    }
    const complete=Array.isArray(snapshot.candidates)&&snapshot.candidates.length===manifest.candidates.length&&new Set(snapshot.candidates.map(c=>c.id)).size===manifest.candidates.length&&snapshot.candidates.every(sourceLinked)
    const changed=complete&&snapshot.candidates.some(c=>c.draft!==safeRead(inputsRoot,manifest.candidates.find(x=>x.id===c.id).draftFile).toString('utf8'))
    let versionLinked=!changed
    if(changed&&Array.isArray(snapshot.versions)&&snapshot.versions.length>1){
     let parentSha=null,previousRevision=-1
     versionLinked=snapshot.manifestSha===manifestSha&&snapshot.versions.every((v,i)=>{
      const valid=v.manifestSha===manifestSha&&v.parentSha===parentSha&&Number.isSafeInteger(v.revision)&&v.revision>previousRevision&&v.revision<=snapshot.revision&&Array.isArray(v.candidates)&&v.candidates.length===manifest.candidates.length&&new Set(v.candidates.map(c=>c.id)).size===manifest.candidates.length&&v.candidates.every(sourceLinked)&&v.contentSha===digest({manifestSha,parentSha,candidates:v.candidates})&&v.id===`v_${v.contentSha.slice(0,32)}`&&(i!==0||v.candidates.every(c=>c.draft===safeRead(inputsRoot,manifest.candidates.find(x=>x.id===c.id).draftFile).toString('utf8')))
      parentSha=v.contentSha;previousRevision=v.revision;return valid
     })
     const last=snapshot.versions.at(-1)
     versionLinked=versionLinked&&last.id===snapshot.versionId&&last.contentSha===snapshot.contentSha&&digest(last.candidates)===digest(snapshot.candidates)
    }
    const links=complete&&versionLinked
    set('candidate-linkage',links?'PASS':'FAIL')
    const evidence=snapshot.candidates?.every(c=>Array.isArray(c.selection)&&c.selection.length&&new Set(c.selection).size===c.selection.length&&c.selection.every(s=>allowed.has(s)))
    set('symbol-evidence',evidence?'PASS':'FAIL')
    const cardLinks=manifest.cards.every(c=>['original','thumbnail'].every((k,i)=>{const r=c[k],f=manifest.files.find(x=>x.path===r.file),b=safeRead(inputsRoot,r.file);return f&&f.bytes===r.bytes&&f.sha256===r.sha256&&sha(b)===r.sha256&&pngSide(b,i===0?1080:240)}))
    set('card-linkage',cardLinks?'PASS':'FAIL')
    checkJob=snapshot.jobs?.find(j=>j.action==='checks'&&j.revision===snapshot.revision)
    candidate=snapshot.candidates?.find(c=>c.id===checkJob?.candidateId)
    const artifacts=snapshot.artifacts?.filter(a=>a.adopted&&a.versionId===snapshot.versionId&&a.contentSha===snapshot.contentSha&&a.candidateId===candidate?.id)||[]
    if(artifacts.length&&candidate){
     for(const a of artifacts){
      const job=snapshot.jobs.find(j=>j.action==='render'&&j.revision===a.inputFence?.revision&&j.versionId===a.versionId&&j.candidateId===a.candidateId)
      if(!job||job.status!=='completed'||!safeId(job.id)||digest(a.inputFence)!==digest(fence(snapshot,candidate,a.cardId,job.revision)))throw Error('STALE_RENDER_FENCE')
      const base=path.join(root,'artifacts',job.id),proofBytes=safeRead(base,'projection.json'),proof=JSON.parse(proofBytes)
      const original=safeRead(base,'original.png'),thumb=safeRead(base,'thumb.png')
      if(!a.projectionReceipt||a.projectionReceipt.bytes!==proofBytes.length||a.projectionReceipt.sha256!==sha(proofBytes)||digest(proof.inputFence)!==digest(a.inputFence)||proof.originalSha256!==sha(original)||proof.thumbSha256!==sha(thumb)||proof.thumbDerivedFromSha256!==sha(original)||a.original.sha256!==sha(original)||a.thumbnail.sha256!==sha(thumb)||!pngSide(original,1080)||!pngSide(thumb,240))throw Error('RENDER_RECEIPT_MISMATCH')
      if(proof.sourceTemplateSha256!==manifest.rendererPins.templateSha256||proof.sourceCardDataSha256!==manifest.rendererPins.cardDataSha256||proof.fontsSha256!==digest(manifest.rendererPins.fonts)||proof.projection.title!==candidate.title||digest(proof.projection.selection)!==digest(candidate.selection)||proof.projection.fontsLoaded.length!==5)throw Error('RENDER_PROJECTION_MISMATCH')
      if(candidate.selection.some(s=>!proof.projection.rows.some(r=>r.code===s))||proof.projection.rows.some(r=>!candidate.selection.includes(r.code)||digest(r)!==digest(proof.projection.originalSourceRows.find(x=>x.code===r.code))))throw Error('ROW_PROJECTION_MISMATCH')
     }
     set('render-integrity','PASS')
    }
    // This is a typed payload/projection check, not browser usability or visual sign-off.
    const typed=Boolean(checkJob&&candidate&&safeId(checkJob.id)&&snapshot.manifestSha===manifestSha&&/^[a-f0-9]{64}$/.test(snapshot.contentSha)&&snapshot.versionId&&candidate.sandbox_exercise&&candidate.derivedFrom)
    set('interface',typed?'PASS':'NOT_RUN','候選及渲染回執的型別／版本反查；不代表手機或視覺審查')
   }catch(e){error=/^[A-Z_]+$/.test(e.message)?e.message:'INTEGRITY_CHECK_FAILED';set(items.find(x=>x.status!=='PASS')?.id||'render-integrity','FAIL',error)}
   const result={ok:items.every(x=>x.status==='PASS'),items,domainStatus:'BLOCKED',domainFindings:manifest.cards.flatMap(c=>(c.sourceRejectionReasons||[]).map(reason=>({status:'BLOCKED',reason}))),reviewerReceipts:[],gaps:manifest.gaps,recordingReady:false,...(error?{error}: {})}
   if(checkJob&&safeId(checkJob.id)){
    const outputDir=path.join(root,'artifacts',checkJob.id);fs.mkdirSync(outputDir,{recursive:true,mode:0o700})
    const b=Buffer.from(JSON.stringify({input:{candidateId:candidate?.id,versionId:snapshot.versionId,contentSha:snapshot.contentSha,manifestSha},result},null,2)+'\n')
    fs.writeFileSync(path.join(outputDir,'check.json'),b,{flag:'wx',mode:0o600})
    result.checkerReceipt={jobId:checkJob.id,file:'check.json',bytes:b.length,sha256:sha(b)}
   }
   return result
  },
 }
}
