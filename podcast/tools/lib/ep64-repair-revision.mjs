// One EP64 owner-authorized revision. Historical release bytes stay archived;
// readers select the segment after the explicit marker, never first PREPARING.
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
export const REVISION_SCHEMA = 'ep64-reviewed-repair-revision/v1'
export const REVISION_AUTHORIZATION_SHA = 'f34cf375170c0e21dc9ae5e5b6b2f3769a116394ef1dab839e1464b4b2069527'
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
const digest = value => sha(JSON.stringify(value))
const SHA = /^[a-f0-9]{64}$/u
const RECEIPT = 'data/card-jobs/ep64/friday-release.jsonl'
const LATEST = 'data/card-jobs/ep64/latest.json'
const fail = reason => { throw Error(`EP64_REVIEWED_REPAIR_REVISION_${reason}`) }
function file(root,rel) {
  if(typeof rel!=='string' || !rel || rel.includes('\\') || path.isAbsolute(rel) || rel.split('/').some(p=>!p || p==='.' || p==='..')) fail('PATH')
  let current=root
  for(const part of rel.split('/')) {current=path.join(current,part);if(fs.lstatSync(current).isSymbolicLink()) fail('SYMLINK')}
  const stat=fs.statSync(current);if(!stat.isFile() || stat.nlink!==1) fail('FILE')
  return current
}
const bytes=(root,rel)=>fs.readFileSync(file(root,rel))
const read=(root,rel)=>JSON.parse(bytes(root,rel))
export function repairRevisionPredecessorSha(predecessor) { return digest(predecessor) }
export function validateRepairRevisionPredecessor(p) {
  if(!p || !isDeepStrictEqual(Object.keys(p).sort(),['acceptance_sha256','latest_sha256','outputs','plan_sha256','release_receipt_sha256'])
    || !['acceptance_sha256','latest_sha256','plan_sha256','release_receipt_sha256'].every(k=>SHA.test(p[k]??''))
    || !p.outputs || typeof p.outputs!=='object' || Array.isArray(p.outputs)
    || Object.entries(p.outputs).some(([rel,value])=>!/^ep64\/(?:frozen-calls\.json|forecast-contracts\.json|published-calls\.json|selection-validation-issuance\.json|reviewed-evaluation-disposition\.json|下週族群風向\/(?:card-data\.json|EP64-下週族群風向\.html))$/u.test(rel) || !SHA.test(value??''))) fail('PREDECESSOR')
}
export function repairRevisionMarker(plan) {
  validateRepairRevisionPredecessor(plan.predecessor)
  if(!SHA.test(plan.packet_sha256??'')) fail('PACKET')
  return {stage:'REVISION_READY',episode:'ep64',schema_version:REVISION_SCHEMA,authorization_sha256:REVISION_AUTHORIZATION_SHA,
    predecessor:plan.predecessor,predecessor_sha256:digest(plan.predecessor),packet_sha256:plan.packet_sha256}
}
export function activeRepairReleaseRows(rows) {
  const positions=rows.flatMap((row,i)=>row.stage==='REVISION_READY'?[i]:[])
  if(!positions.length) return rows
  if(positions.length!==1) fail('CHAIN')
  const index=positions[0],marker=rows[index]
  if(rows[index-1]?.stage!=='FROZEN' || marker.schema_version!==REVISION_SCHEMA || marker.episode!=='ep64'
    || marker.authorization_sha256!==REVISION_AUTHORIZATION_SHA || marker.predecessor_sha256!==digest(marker.predecessor)) fail('CHAIN')
  validateRepairRevisionPredecessor(marker.predecessor)
  return rows.slice(index+1)
}
const line=(text,key)=>{const rows=text.split(/\r?\n/u).filter(row=>row.startsWith(`${key}:`));return rows.length===1?rows[0].slice(key.length+1).trim():null}
export function readRepairRevision(root,plan) {
  const p=plan.predecessor;validateRepairRevisionPredecessor(p)
  const latestBytes=bytes(root,LATEST),receiptBytes=bytes(root,RECEIPT),state=JSON.parse(latestBytes)
  if(receiptBytes.toString('utf8').split('\n').filter(Boolean).some(row=>JSON.parse(row).stage==='REVISION_READY')) {
    const active=readActiveRepairRevision(root)
    if(active.predecessor_sha256!==digest(p) || active.packet_sha256!==plan.packet_sha256) fail('ACTIVE_PACKET')
    if(sha(latestBytes)!==plan.latest_sha256 || state.attempts!==2 || state.active_child || !Array.isArray(state.model_usage_history)) fail('ACTIVE_STATE')
    return {alreadyActivated:true,predecessor_sha256:digest(p),originals:active.originals,state,rows:active.rows}
  }
  if(sha(latestBytes)!==p.latest_sha256 || plan.latest_sha256!==p.latest_sha256 || sha(receiptBytes)!==p.release_receipt_sha256) fail('PREIMAGE')
  if(state.attempts!==2 || state.active_child || !Array.isArray(state.model_usage_history) || state.reviewed_repair_id!==p.plan_sha256) fail('STATE')
  const planRel=`data/ep64-reviewed-repair/${p.plan_sha256}/plan.json`,originalBytes=bytes(root,planRel),original=JSON.parse(originalBytes)
  if(sha(originalBytes)!==p.plan_sha256 || original.schema_version!=='ep64-reviewed-repair/v1' || original.episode!=='ep64') fail('ORIGIN')
  const proofRel=`data/ep64-reviewed-repair/${p.plan_sha256}/deterministic-render.json`,proofBytes=bytes(root,proofRel),proof=JSON.parse(proofBytes)
  if(sha(proofBytes)!==state.reviewed_repair_render_proof_sha256 || proof.status!=='EXACT_SIGNED_SURFACES_RENDERED'
    || proof.plan_sha256!==p.plan_sha256 || ['packet_sha256','subject_sha256','source_sha256'].some(k=>proof[k]!==original[k])) fail('RENDER')
  const rows=receiptBytes.toString('utf8').split('\n').filter(Boolean).map(JSON.parse),first=rows[0],last=rows.at(-1)
  if(!receiptBytes.toString().endsWith('\n') || first?.stage!=='PREPARING' || last?.stage!=='FROZEN'
    || rows.filter(row=>row.stage==='PREPARING').length!==1 || rows.some(row=>row.episode!=='ep64' || !isDeepStrictEqual(row.calls,[]) || row.q1!=='CASH'
      || !['PREPARING','PROMOTED','FREEZE_FAILED','FROZEN'].includes(row.stage)) || !isDeepStrictEqual(last.outputs,p.outputs)) fail('CHAIN')
  const required=['ep64/frozen-calls.json','ep64/forecast-contracts.json','ep64/published-calls.json','ep64/selection-validation-issuance.json','ep64/下週族群風向/card-data.json','ep64/下週族群風向/EP64-下週族群風向.html']
  if(required.some(rel=>!Object.hasOwn(p.outputs,rel))) fail('OUTPUT_SET')
  for(const [rel,value] of Object.entries(p.outputs)) if(sha(bytes(root,rel))!==value) fail(`OUTPUT ${rel}`)
  if(read(root,'ep64/published-calls.json').published_at!==null) fail('PUBLISHED')
  if(typeof state.draft_acceptance!=='string' || !/^data\/card-jobs\/ep64\/draft-acceptance-manual-[a-f0-9]{16}\.json$/u.test(state.draft_acceptance)) fail('ACCEPTANCE_PATH')
  const acceptanceBytes=bytes(root,state.draft_acceptance),accepted=JSON.parse(acceptanceBytes)
  if(sha(acceptanceBytes)!==p.acceptance_sha256 || first.acceptance?.path!==state.draft_acceptance || first.acceptance?.sha256!==p.acceptance_sha256
    || accepted.episode!=='ep64' || accepted.subject!==original.subject_sha256 || accepted.source_digest!==original.source_sha256
    || accepted.draft_projection_digest!==original.projection_sha256) fail('ACCEPTANCE')
  for(const [map,key] of [['output_sha256','subject'],['source_sha256','source_digest'],['draft_projection','draft_projection_digest']]) if(digest(accepted[map])!==accepted[key]) fail('ACCEPTANCE_DIGEST')
  const binding=digest([accepted.subject,accepted.source_digest,accepted.draft_projection_digest])
  if(state.manual_draft_confirm_binding!==binding || (state.manual_draft_confirm_origin_repair_id??state.reviewed_repair_id)!==p.plan_sha256
    || !Array.isArray(accepted.reviews) || accepted.reviews.length!==2 || Object.keys(state.manual_draft_confirm_provenance??{}).sort().join(',')!=='claude,codex') fail('CONFIRM')
  const originals={[LATEST]:p.latest_sha256,[RECEIPT]:p.release_receipt_sha256,[state.draft_acceptance]:p.acceptance_sha256,[planRel]:p.plan_sha256,[proofRel]:sha(proofBytes),...p.outputs}
  for(const [i,who] of ['claude','codex'].entries()) {
    const ref=accepted.reviews[i],proof=state.manual_draft_confirm_provenance[who],raw=bytes(root,ref),text=raw.toString('utf8')
    const expected=`data/card-jobs/ep64/reviewed-repair-${p.plan_sha256}/manual-${who}-attested-${binding.slice(0,16)}-${proof.nonce}.md`
    const legacy=expected.replace(`-${proof.nonce}.md`,'.md')
    if((ref!==expected && ref!==legacy) || (proof.review_path && proof.review_path!==ref) || proof.launcher_code!==0 || !/^[a-f0-9]{32}$/u.test(proof.nonce??'')
      || sha(raw)!==proof.review_sha256 || first.reviews?.[ref]!==sha(raw) || line(text,'CARD_REVIEW_RUN_NONCE')!==proof.nonce || line(text,'REVIEWER')!==(who==='claude'?'Claude':'Codex')
      || line(text,'CARD_REVIEW_VERDICT')!=='ACCEPT' || line(text,'CARD_SUBJECT_SHA256')!==accepted.subject || line(text,'CARD_SOURCE_SHA256')!==accepted.source_digest || line(text,'CARD_DRAFT_PROJECTION_SHA256')!==accepted.draft_projection_digest) fail('CONFIRM')
    originals[ref]=sha(raw)
  }
  return {predecessor_sha256:digest(p),originals,state,rows}
}
export function repairRevisionArchiveRel(predecessor) {return `data/ep64-reviewed-repair/revisions/${digest(predecessor)}`}
export function archiveRepairRevision(root,plan) {
  const checked=readRepairRevision(root,plan)
  if(checked.alreadyActivated) fail('ARCHIVE_EXISTS')
  // Validate the complete source set before writing even one archive object.
  const items=Object.entries(checked.originals).map(([rel,value])=>{const raw=bytes(root,rel);if(sha(raw)!==value) fail('ARCHIVE_SOURCE');return [rel,value,raw]})
  const rel=repairRevisionArchiveRel(plan.predecessor),dir=path.join(root,rel)
  if(fs.existsSync(dir)) fail('ARCHIVE_EXISTS')
  let parent=root
  for(const part of rel.split('/')) {
    parent=path.join(parent,part)
    try {fs.mkdirSync(parent,{mode:0o700})} catch(error) {if(error.code!=='EEXIST')throw error}
    const stat=fs.lstatSync(parent);if(stat.isSymbolicLink() || !stat.isDirectory()) fail('ARCHIVE_DIRECTORY')
  }
  for(const [,value,raw] of items) {const target=path.join(dir,value);if(!fs.existsSync(target))fs.writeFileSync(target,raw,{flag:'wx',mode:0o600})}
  fs.writeFileSync(path.join(dir,'originals.json'),`${JSON.stringify(checked.originals,null,2)}\n`,{flag:'wx',mode:0o600})
  return rel
}
export function readActiveRepairRevision(root) {
  if(!fs.existsSync(path.join(root,RECEIPT)))return null
  const receiptBytes=bytes(root,RECEIPT),rows=receiptBytes.toString('utf8').split('\n').filter(Boolean).map(JSON.parse)
  activeRepairReleaseRows(rows)
  const marker=rows.find(row=>row.stage==='REVISION_READY')
  if(!marker)return null
  const index=rows.indexOf(marker),prefix=rows.slice(0,index).map(JSON.stringify).join('\n')+'\n'
  // Receipts are canonical JSONL generated by the producer. Also compare the
  // actual byte prefix so reformatting historical rows cannot hide a change.
  const markerOffset=receiptBytes.toString('utf8').split('\n').slice(0,index).join('\n')+'\n'
  if(sha(markerOffset)!==marker.predecessor.release_receipt_sha256 || sha(prefix)!==marker.predecessor.release_receipt_sha256)fail('PREFIX')
  const archive=repairRevisionArchiveRel(marker.predecessor),originals=read(root,`${archive}/originals.json`)
  const required={...marker.predecessor.outputs,[LATEST]:marker.predecessor.latest_sha256,[RECEIPT]:marker.predecessor.release_receipt_sha256}
  for(const [rel,value] of Object.entries(originals)) if(!SHA.test(value??'') || sha(bytes(root,`${archive}/${value}`))!==value)fail('ARCHIVE_SHA')
  for(const [rel,value] of Object.entries(required)) if(originals[rel]!==value)fail('ARCHIVE_BINDING')
  const acceptance=Object.entries(originals).find(([rel,value])=>rel.startsWith('data/card-jobs/ep64/draft-acceptance-manual-')&&value===marker.predecessor.acceptance_sha256)
  if(!acceptance)fail('ARCHIVE_ACCEPTANCE')
  const oldState=read(root,`${archive}/${marker.predecessor.latest_sha256}`)
  const exact={...required,[oldState.draft_acceptance]:marker.predecessor.acceptance_sha256,
    [`data/ep64-reviewed-repair/${marker.predecessor.plan_sha256}/plan.json`]:marker.predecessor.plan_sha256,
    [`data/ep64-reviewed-repair/${marker.predecessor.plan_sha256}/deterministic-render.json`]:oldState.reviewed_repair_render_proof_sha256}
  const oldAcceptance=read(root,`${archive}/${marker.predecessor.acceptance_sha256}`)
  for(const [i,who] of ['claude','codex'].entries()) exact[oldAcceptance.reviews?.[i]]=oldState.manual_draft_confirm_provenance?.[who]?.review_sha256
  if(!isDeepStrictEqual(originals,exact)) fail('ARCHIVE_ORIGINALS')
  const markerPrefix=markerOffset+JSON.stringify(marker)+'\n'
  return {...marker,receipt_sha256:sha(receiptBytes),marker_receipt_sha256:sha(markerPrefix),rows:activeRepairReleaseRows(rows),archive,originals}
}

// A new binding must never inherit the predecessor's acceptance/attestations.
// Paid attempts, episode-wide confirmation counts and every usage row survive.
export function revisionJobPrior(prior) {
  return {attempts:prior.attempts,model_usage_history:prior.model_usage_history,
    ...(prior.model_usage_history_incomplete?{model_usage_history_incomplete:true}:{}),
    manual_draft_confirm_total_launches:prior.manual_draft_confirm_total_launches??0,
    source_sha256:prior.source_sha256,repaired_from:prior.repaired_from??{source_sha256:prior.source_sha256}}
}
export function revisionOwnedSourceMatches(revision,rel,value) {
  return Boolean(revision && revision.rows.length===0 && (rel===RECEIPT
    ? value===(revision.marker_receipt_sha256??revision.receipt_sha256) : Object.hasOwn(revision.predecessor.outputs,rel) && value===revision.predecessor.outputs[rel]))
}
