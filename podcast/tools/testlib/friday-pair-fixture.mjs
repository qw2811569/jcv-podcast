// Synthetic fixture only; importing this module registers no tests.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import { parseModelUsage } from '../lib/model-usage.mjs'
import { fridayRoleQaBindingSha } from '../lib/friday-source-bindings.mjs'
const hash=raw=>crypto.createHash('sha256').update(raw).digest('hex')
const digest=value=>hash(JSON.stringify(value))
const encoded=value=>Buffer.from(JSON.stringify(value,null,2)+'\n')
export function fridayPairFixture(t,role='weekly_taiwan_watch',verdicts=['REJECT','ACCEPT'],config={}) {
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'friday-pair-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}))
 const episode='ep66',carousel=role==='friday_carousel',directory=carousel?`data/research-card-jobs/${episode}`:`data/friday-card-scopes/${episode}/${role}`
 const put=(rel,value)=>{const raw=Buffer.isBuffer(value)?value:typeof value==='string'?Buffer.from(value):encoded(value);fs.mkdirSync(path.dirname(path.join(root,rel)),{recursive:true});fs.writeFileSync(path.join(root,rel),raw);return {path:rel,sha256:hash(raw),bytes:raw.length}}
 if(carousel)put(`${directory}/owner.json`,{schema_version:'research-card-owner/v1',episode,role,lane:'research-card'})
 const sourceSha256={[`${episode}/source.json`]:put(`${episode}/source.json`,{note:'SYNTHETIC immutable research'}).sha256,[`${episode}/absent.json`]:null}
 const series={friday_carousel:'下週族群風向',weekly_taiwan_watch:'每週台股大小事',weekly_event_review:'上週大小事開獎'}[role]
 const evidenceRaw=config.evidenceRaw??encoded({value:config.equalNumbers?12:21}),evidenceSha=hash(evidenceRaw)
 const evidenceName=carousel?`${episode}/market-pack.json`:`${episode}/${series}/raw/${evidenceSha}.json`
 const evidenceOriginal=put(evidenceName,evidenceRaw);if(!config.unsealedEvidence)sourceSha256[evidenceName]=evidenceOriginal.sha256
 const mapName=`${episode}/${series}/source-map.json`
 const mapRaw=encoded({sources:[{source_id:'synthetic',raw_sha256:evidenceSha}]})
 if(!carousel){const mapRef=put(mapName,mapRaw);if(!config.unsealedSourceMap)sourceSha256[mapName]=mapRef.sha256}
 const targetName=`${episode}/${series}/card-data.json`
 put(targetName,config.targetRaw??(config.badTargetUtf8?Buffer.from([0xff]):{cards:[{value:12}], 'a/b':{'~key':12}}))
 const qa={scopes:{[role]:{threshold:1},weekly_event_review:{threshold:2}}}
 put(`${episode}/card-qa.config.json`,qa)
 const outputSha256={'card.png':put(`${episode}/card.png`,'SYNTHETIC image bytes').sha256,'card-qa.config.json':fridayRoleQaBindingSha({episode,name:`${episode}/card-qa.config.json`,role,bytes:encoded(qa)})}
 let candidate,candidatePath,subject,candidateRef
 if(carousel){
  const archiveRaw=Buffer.from('SYNTHETIC image bytes'),fileRef={path:`${episode}/card.png`,sha256:hash(archiveRaw),bytes:archiveRaw.length}
  const files=Object.fromEntries([...Object.keys(sourceSha256).filter(k=>sourceSha256[k]!==null),...Object.keys(outputSha256).map(k=>`${episode}/${k}`),targetName,evidenceName].map(k=>{const raw=fs.readFileSync(path.join(root,k));return [k,{path:k,sha256:hash(raw),bytes:raw.length}]}))
  candidate={schema_version:'friday-signed-draft-evidence/v2',evidence_mode:'deterministic-equivalence-v1',authority:{episode,air_date:'2026-10-23',slot_type:'fri',role,scope:'research',lane:'research-card',policy_id:'deterministic-equivalence-v1'},paths:{card:targetName},files,images:[{...fileRef,width:1080,height:1080,view:1080}],subject:digest(outputSha256),source_sha256:sourceSha256,source_digest:digest(sourceSha256),output_sha256:outputSha256,draft_projection:{a:hash('projection')},draft_projection_digest:digest({a:hash('projection')})}
  candidatePath=`${directory}/signed-draft/${hash(encoded(candidate))}/payload.json`;candidateRef=put(candidatePath,candidate);subject=candidate.subject
  for(const [name]of Object.entries(files))put(`${path.posix.dirname(candidatePath)}/${name}`,fs.readFileSync(path.join(root,name)))
  put(`${path.posix.dirname(candidatePath)}/capture.json`,{schema_version:'friday-equivalence-capture/v1',episode,payload_sha256:candidateRef.sha256,captured_at:'2026-10-23T10:00:00.000Z'})
 }else{
  const inputs={feed:Buffer.from('SYNTHETIC feed'),calendar:Buffer.from('SYNTHETIC calendar'),editorial:Buffer.from('SYNTHETIC editorial')}
  const sources=Object.fromEntries(Object.entries(inputs).map(([k,b])=>[k,hash(b)])),sourceDigest=digest({episode,air_date:'2026-10-23',role,source_sha256:sources}),dir=`${directory}/candidates/${sourceDigest}`
  const outputs={}
  for(const [k,name]of [['feed','calendar-feed.json'],['calendar','calendar.json'],['editorial','editorial.json']]){const r=put(`${dir}/inputs/${name}`,inputs[k]);outputs[`inputs/${name}`]={sha256:r.sha256,bytes:r.bytes}}
  for(const [name,raw]of [['inputs/card-data.json',fs.readFileSync(path.join(root,targetName))],['inputs/source-map.json',config.badSourceMap?encoded({sources:[]}):mapRaw],[`inputs/raw/${evidenceSha}.json`,evidenceRaw]]){const r=put(`${dir}/${name}`,raw);outputs[name]={sha256:r.sha256,bytes:r.bytes}}
  const image=put(`${dir}/card.png`,'SYNTHETIC candidate pixels');outputs['card.png']={sha256:image.sha256,bytes:image.bytes}
  candidate={schema_version:'friday-companion-review-candidate/v1',episode,air_date:'2026-10-23',role,formal:false,review_status:'pending',created_at:'2026-10-23T10:00:00.000Z',source_digest:sourceDigest,source_sha256:sources,outputs}
  candidatePath=`${dir}/candidate-manifest.json`;candidateRef=put(candidatePath,candidate);subject=candidateRef.sha256
 }
 const reviewPaths=[],reviewProvenance={},usageHistory=[]
 const launch=provider=>provider==='claude'?JSON.stringify({type:'result',usage:{input_tokens:11,output_tokens:7},total_cost_usd:0.02})+'\n':'tokens used\n123\n'
 for(const label of ['claude-card-production','claude-card-review','codex-card-review']){const provider=label.startsWith('claude')?'claude':'codex',raw=launch(provider);usageHistory.push({attempt:1,label,duration_ms:100,usage:parseModelUsage(raw,provider),usage_status:'recorded',code:0,group_gone:true,log_offset_start:0,log_offset_end:Buffer.byteLength(raw),log_truncated:false})}
 for(const [i,provider]of ['claude','codex'].entries()){
  const findings={schema_version:carousel?'friday-human-findings/v1':'friday-companion-human-findings/v1',provider,[carousel?'draft_evidence_sha256':'candidate_manifest_sha256']:candidateRef.sha256,cards:[{path:carousel?`${episode}/card.png`:'card.png',content:'SYNTHETIC reject or accept content',numbers:'SYNTHETIC numbers',view_1080:'SYNTHETIC view',view_240:'SYNTHETIC thumb'}],process:{reviewers:[provider],audited:[`${episode}/source.json`],items:{check:{status:verdicts[i]==='REJECT'?'fail':'pass',note:'SYNTHETIC observation'}},audience:{scope:role}}}
  const findingsRef=put(`${directory}/${provider}-findings-1.json`,findings),launcher=put(`${directory}/${provider}-review-launcher-1.log`,launch(provider)),nonce=String(i+1).repeat(32)
  const signatures={REVIEWER:provider==='claude'?'Claude':'Codex',CARD_REVIEW_VERDICT:verdicts[i],CARD_SUBJECT_SHA256:subject,CARD_SOURCE_SHA256:digest(sourceSha256),...(carousel?{CARD_DRAFT_PROJECTION_SHA256:candidate.draft_projection_digest,CARD_DRAFT_EVIDENCE_SHA256:candidateRef.sha256}:{CARD_CANDIDATE_SOURCE_SHA256:candidate.source_digest,CARD_RENDER_SCOPE_SHA256:digest(outputSha256)}),CARD_HUMAN_FINDINGS_SHA256:findingsRef.sha256,CARD_REVIEW_RUN_NONCE:nonce}
  const review=put(`${directory}/${provider}-review-1.md`,'SYNTHETIC ONLY\n'+Object.entries(signatures).map(([k,v])=>`${k}: ${v}`).join('\n')+'\nCARD_DEFECT: free prose grants no repair\n');reviewPaths.push(review.path)
  reviewProvenance[review.path]={provider,nonce,launcher_code:0,review_sha256:review.sha256,launcher_sha256:launcher.sha256,findings_path:findingsRef.path,findings_sha256:findingsRef.sha256,started_at:'2026-10-23T10:01:00.000Z',finished_at:'2026-10-23T10:02:00.000Z',[carousel?'candidate_evidence_sha256':'candidate_manifest_sha256']:candidateRef.sha256,...(carousel?{}:{group_gone:true,launcher_path:launcher.path})}
 }
 const candidateDir=path.posix.dirname(candidatePath)
 const targetPath=carousel?`${candidateDir}/${targetName}`:`${candidateDir}/inputs/card-data.json`
 const evidencePath=carousel?`${candidateDir}/${evidenceName}`:`${candidateDir}/inputs/raw/${evidenceSha}.json`
 const rawRef=rel=>{const raw=fs.readFileSync(path.join(root,rel));return {path:rel,sha256:hash(raw),bytes:raw.length}}
 const defect={defect_id:'number-1',kind:'json_number_mismatch/v1',target:{ref:rawRef(targetPath),pointer:'/cards/0/value',observed:12},evidence:{ref:rawRef(evidencePath),pointer:'/value',expected:config.equalNumbers?12:21}}
 const signedDefects=(provider,defects)=>{const p=`${directory}/${provider}-review-1.md`,proof=reviewProvenance[p],findings=JSON.parse(fs.readFileSync(path.join(root,proof.findings_path)));if(defects===undefined)delete findings.defects;else findings.defects=defects;const r=put(proof.findings_path,findings),text=fs.readFileSync(path.join(root,p),'utf8').replace(proof.findings_sha256,r.sha256);proof.findings_sha256=r.sha256;proof.review_sha256=put(p,text).sha256}
 signedDefects('claude',[defect])
 return {root,directory,put,defect,signedDefects,evidenceName,mapName,targetName,options:{root,episode,role,attempt:1,subject,sourceSha256,outputSha256,candidateRef,reviewPaths,reviewProvenance,usageHistory,pendingModelLaunch:null,activeChild:null,usageHistoryIncomplete:false,now:new Date('2026-10-23T10:03:00.000Z')}}
}
