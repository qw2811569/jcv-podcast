// Future-only mechanical evidence. No launcher, writes, nonce creation or human verdicts.
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { fridayRoleQaBindingSha, FRIDAY_ROLE_QA_BINDING, fridaySourceBindingSha } from './friday-source-bindings.mjs'
import { verifyFridayMechanicalRelease } from './friday-mechanical-release.mjs'
import { expectedFridayReleasePlan, validateDraftProjection } from '../prepare-friday-release.mjs'
import { loadEpisodeContract, buildManifest } from './episode-contract.mjs'
import { verifyExpectedPublishedSnapshot } from './friday-published-inspection.mjs'
import { renderFridayCarouselHtml } from './friday-carousel-presentation.mjs'
import { DRAFT_MARKER, releaseMarker } from './friday-release-markers.mjs'

export const EQUIVALENCE_MODE = 'deterministic-equivalence-v1'
export const SIGNED_DRAFT_SCHEMA = 'friday-signed-draft-evidence/v1'
export const SCOPED_SIGNED_DRAFT_SCHEMA = 'friday-signed-draft-evidence/v2'
export const isFridayScopedQaOutput = (payload,name) => payload.schema_version===SCOPED_SIGNED_DRAFT_SCHEMA && name===`${payload.authority.episode}/card-qa.config.json`
const SHA = /^[a-f0-9]{64}$/u
const AUTHORITY_KEYS = ['episode','air_date','slot_type','role','scope','lane','policy_id']
const PATH_KEYS = ['card','projection','html','render_options','human_process','visual_subject','resources']
const jsonBytes = value => Buffer.from(`${JSON.stringify(value, null, 2)}\n`)
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
const digest = value => sha(JSON.stringify(value)) // original ordered-map digest; do not sort
export class FridayEquivalenceBlocked extends Error {
  constructor(code, message) { super(`${code}: ${message}`); this.name='FridayEquivalenceBlocked'; this.code=code }
}
function insist(ok, code, message) { if (!ok) throw new FridayEquivalenceBlocked(code,message) }
function closed(value, keys, label) {
  insist(value && typeof value === 'object' && !Array.isArray(value)
    && isDeepStrictEqual(Object.keys(value).sort(),[...keys].sort()),'SCHEMA',label)
}
function relative(value) {
  insist(typeof value === 'string' && value.length > 0 && !value.includes('\\') && !value.includes('\0')
    && !path.posix.isAbsolute(value) && value.split('/').every(x=>x && x!=='.' && x!=='..'), 'PATH',String(value))
  return value
}
function raw(value, label) {
  insist(Buffer.isBuffer(value) && value.length>0,'RAW_BYTES',label)
  return value
}
function parse(bytes, label) {
  raw(bytes,label)
  const text=bytes.toString('utf8')
  insist(Buffer.from(text).equals(bytes),'UTF8',label)
  try { return JSON.parse(text) } catch { throw new FridayEquivalenceBlocked('JSON',label) }
}
function ref(name, bytes) { relative(name); raw(bytes,name); return {path:name,sha256:sha(bytes),bytes:bytes.length} }
function matches(bytes, entry, label) {
  closed(entry,['path','sha256','bytes'],label); relative(entry.path)
  insist(SHA.test(entry.sha256) && Number.isSafeInteger(entry.bytes) && entry.bytes>0,'REF',label)
  insist(raw(bytes,label).length===entry.bytes && sha(bytes)===entry.sha256,'SIGNED_BYTES',label)
}
function validateAuthority(authority) {
  closed(authority,AUTHORITY_KEYS,'authority')
  const date=new Date(`${authority.air_date}T00:00:00Z`)
  insist(/^ep\d+$/u.test(authority.episode) && Number(authority.episode.slice(2))>=60,'AUTHORITY','episode')
  insist(/^\d{4}-\d{2}-\d{2}$/u.test(authority.air_date) && Number.isFinite(date.valueOf())
    && date.toISOString().slice(0,10)===authority.air_date && date.getUTCDay()===5
    && authority.air_date>='2026-10-23','FUTURE','Friday authority date')
  insist(authority.slot_type==='fri' && authority.role==='friday_carousel'
    && authority.scope==='research' && authority.lane==='research-card'
    && authority.policy_id===EQUIVALENCE_MODE,'AUTHORITY','role/scope/lane/policy')
}
export function selectFridayEquivalenceMode({authority,history}) {
  validateAuthority(authority)
  closed(history,['model_calls','releases','reviews'],'history')
  insist(Object.values(history).every(x=>x===0),'LEGACY','existing or paid lane cannot migrate')
  return EQUIVALENCE_MODE
}
function validateMaps(payload, files, sourceRoot) {
  const {authority,paths}=payload
  for (const name of ['frozen-calls.json','forecast-contracts.json','published-calls.json']) {
    const key=`${authority.episode}/${name}`
    insist(Object.hasOwn(payload.source_sha256 ?? {},key) && payload.source_sha256[key]===null
      && !Object.hasOwn(files,key),'CANONICAL_ABSENCE',key)
  }
  for (const [mapKey,digestKey] of [['source_sha256','source_digest'],['output_sha256','subject'],['draft_projection','draft_projection_digest']]) {
    const map=payload[mapKey]
    insist(map && Object.keys(map).length>0 && digest(map)===payload[digestKey],'MAP_DIGEST',mapKey)
    for (const [key,value] of Object.entries(map)) {
      relative(key)
      insist(value===null || SHA.test(value),'MAP_SHA',key)
    }
  }
  insist(isDeepStrictEqual(Object.keys(payload.draft_projection).sort(),[paths.card,paths.projection].sort()),'PROJECTION','exact card+projection')
  for (const name of [paths.card,paths.projection]) {
    insist(payload.draft_projection[name]===sha(raw(files[name],name))
      && payload.source_sha256[name]===payload.draft_projection[name],'UNSIGNED_CARD',name)
  }
  for (const [name,value] of Object.entries(payload.source_sha256)) {
    // Scoped/logical registry or index digests need an explicit trusted adapter.
    // This stage refuses them rather than pretending they hash full raw bytes.
    insist(value===null ? !Object.hasOwn(files,name)
      : Object.hasOwn(files,name) && (sourceRoot ? fridaySourceBindingSha({root:sourceRoot,episode:authority.episode,name,bytes:raw(files[name],name)}) : sha(raw(files[name],name)))===value,'SOURCE_BYTES',name)
  }
  for (const [name,value] of Object.entries(payload.output_sha256)) {
    const full=`${authority.episode}/${name}`
    insist(value!==null && (isFridayScopedQaOutput(payload,full) ? fridayRoleQaBindingSha({episode:authority.episode,name:full,role:authority.role,bytes:raw(files[full],full)}) : sha(raw(files[full],full)))===value,'OUTPUT',full)
  }
  insist(payload.output_sha256[paths.html.slice(authority.episode.length+1)]===sha(files[paths.html]),'OUTPUT','HTML must be signed')
}
function validateImages(images, files) {
  insist(Array.isArray(images) && images.length>0 && new Set(images.map(x=>x.path)).size===images.length,'IMAGES','nonempty unique ordered inventory')
  const pairs=new Map()
  for (const image of images) {
    closed(image,['path','sha256','bytes','width','height','view'],'image')
    insist([1080,240].includes(image.view) && image.width===image.view && image.height===image.view,'IMAGES','1080/240 dimensions')
    const bytes=raw(files[image.path],image.path)
    insist(bytes.length===image.bytes && sha(bytes)===image.sha256,'SIGNED_BYTES',image.path)
    // Header dimensions are evidence of file identity only, not evidence of visual review.
    insist(bytes.length>=24 && bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))
      && bytes.toString('ascii',12,16)==='IHDR' && bytes.readUInt32BE(16)===image.width
      && bytes.readUInt32BE(20)===image.height,'PNG_HEADER',image.path)
    const count=pairs.get(image.view) ?? 0; pairs.set(image.view,count+1)
  }
  insist(pairs.get(1080)>0 && pairs.get(1080)===pairs.get(240),'IMAGES','both view inventories required')
}
export function captureFridaySignedDraft({authority,files,images,paths,source_sha256,output_sha256,draft_projection,sourceRoot,schemaVersion=SIGNED_DRAFT_SCHEMA}) {
  validateAuthority(authority); closed(paths,PATH_KEYS,'paths')
  insist(Array.isArray(paths.resources) && paths.resources.length>0,'RESOURCES','exact deployed dependency inventory required')
  const copied=Object.fromEntries(Object.entries(files).map(([name,bytes])=>[relative(name),Buffer.from(raw(bytes,name))]))
  const payload={schema_version:schemaVersion,authority:structuredClone(authority),evidence_mode:EQUIVALENCE_MODE,
    paths:structuredClone(paths),files:Object.fromEntries(Object.entries(copied).map(([name,bytes])=>[name,ref(name,bytes)])),
    images:structuredClone(images),source_sha256:structuredClone(source_sha256),source_digest:digest(source_sha256),
    output_sha256:structuredClone(output_sha256),subject:digest(output_sha256),draft_projection:structuredClone(draft_projection),
    draft_projection_digest:digest(draft_projection)}
  verifySnapshot({payload:jsonBytes(payload),files:copied},authority,sourceRoot)
  return {payload:jsonBytes(payload),files:copied}
}
function verifySnapshot(snapshot, authority, sourceRoot) {
  closed(snapshot,['payload','files'],'snapshot')
  const p=parse(snapshot.payload,'payload')
  closed(p,['schema_version','authority','evidence_mode','paths','files','images','source_sha256','source_digest','output_sha256','subject','draft_projection','draft_projection_digest'],'signed evidence')
  insist([SIGNED_DRAFT_SCHEMA,SCOPED_SIGNED_DRAFT_SCHEMA].includes(p.schema_version) && p.evidence_mode===EQUIVALENCE_MODE,'SCHEMA','signed evidence mode/schema')
  validateAuthority(authority); insist(isDeepStrictEqual(p.authority,authority),'AUTHORITY','archive authority differs')
  closed(p.paths,PATH_KEYS,'paths')
  insist(Array.isArray(p.paths.resources) && p.paths.resources.length>0,'RESOURCES','missing resources')
  insist(isDeepStrictEqual(Object.keys(p.files),Object.keys(snapshot.files)),'INVENTORY','raw inventory differs')
  for (const [name,entry] of Object.entries(p.files)) {
    insist(name===entry.path,'PATH','ref key differs'); matches(snapshot.files[name],entry,name)
  }
  for (const name of [...Object.values(p.paths).filter(x=>typeof x==='string'),...p.paths.resources]) {
    insist(Object.hasOwn(p.files,relative(name)),'MISSING_ARCHIVE',name)
  }
  if(p.schema_version===SCOPED_SIGNED_DRAFT_SCHEMA)insist(Object.hasOwn(p.output_sha256, 'card-qa.config.json'),'OUTPUT','fixed QA required')
  validateMaps(p,snapshot.files,sourceRoot); validateImages(p.images,snapshot.files)
  const card=parse(snapshot.files[p.paths.card],'card-data')
  insist(card.schema_version===1 && card.episode===authority.episode.toUpperCase() && card.draft===true
    && card.canonical_frozen_calls_sha256===null && card.friday_carousel_variant==='core4'
    && !card.reviewed_presentation,'CARD_SCHEMA','only ordinary future core4 drafts')
  insist(jsonBytes(card).equals(snapshot.files[p.paths.card]),'CANONICAL_DRAFT','original signed JSON bytes must be producer canonical')
  const options=parse(snapshot.files[p.paths.render_options],'render options')
  closed(options,['revealWindows','closedDayNames','revealCorrection',
    ...(Object.hasOwn(options,'schema_version')?['schema_version','episode']:[])],'render options')
  if(Object.hasOwn(options,'schema_version'))insist(options.schema_version==='friday-carousel-render-options-v1'&&options.episode===authority.episode.toUpperCase(),'RENDER_OPTIONS','actual producer schema/episode')
  insist(options.revealCorrection===null,'UNSUPPORTED_BRANCH','copy/correction cannot migrate')
  const html=raw(snapshot.files[p.paths.html],'HTML')
  insist(Buffer.from(renderFridayCarouselHtml(card,options)).equals(html),'BLESSED_RENDERER','signed HTML must exactly rebuild with deployed core4 renderer')
  insist(!html.includes(Buffer.from('data-issued-at')) && html.toString().split(DRAFT_MARKER).length===2,'MARKER','draft marker exactly once')
  // Human payloads must be raw signed inputs, never post-hoc process/visual receipts.
  parse(snapshot.files[p.paths.human_process],'human process'); parse(snapshot.files[p.paths.visual_subject],'visual subject')
  return p
}
const ACCEPTANCE_KEYS=['schema_version','episode','attempt','authority','evidence_mode','draft_evidence','subject','output_sha256',
  'source_digest','source_sha256','draft_projection','draft_projection_digest','reviews','review_provenance','human_findings']
function single(text,key) {
  const rows=text.split(/\r?\n/u).filter(line=>line.startsWith(`${key}:`))
  insist(rows.length===1,'SIGNATURE',`exact one ${key}`)
  return rows[0].slice(key.length+1).trim()
}
export function verifyFridaySignedDraft({snapshot,acceptance,reviews,ledgerProvenance,authority,inventory,root}) {
  const p=verifySnapshot(snapshot,authority,root)
  // inventory is supplied by the trusted collector, never reconstructed from proof declarations.
  closed(inventory,['paths','images','files'],'trusted inventory')
  insist(isDeepStrictEqual(inventory.paths,p.paths) && isDeepStrictEqual(inventory.images,p.images)
    && isDeepStrictEqual(inventory.files,Object.keys(p.files)),'INVENTORY','trusted collector differs')
  closed(acceptance,ACCEPTANCE_KEYS,'acceptance')
  insist(acceptance.schema_version==='friday-draft-acceptance-v2' && acceptance.evidence_mode===EQUIVALENCE_MODE
    && acceptance.episode===authority.episode && isDeepStrictEqual(acceptance.authority,authority)
    && Number.isSafeInteger(acceptance.attempt) && acceptance.attempt>0,'ACCEPTANCE','v2 exact authority required')
  insist(acceptance.draft_evidence===sha(snapshot.payload),'SIGNED_BYTES','draft evidence digest')
  for (const key of ['subject','output_sha256','source_digest','source_sha256','draft_projection','draft_projection_digest']) {
    // Comparing ordered serialized maps retains the original digest algorithm.
    insist(JSON.stringify(acceptance[key])===JSON.stringify(p[key]),'ACCEPTANCE',key)
  }
  insist(Array.isArray(reviews) && reviews.length===2 && new Set(reviews.map(x=>x.path)).size===2
    && isDeepStrictEqual(acceptance.reviews,reviews.map(x=>x.path)),'REVIEWS','exact original pair')
  insist(isDeepStrictEqual(Object.keys(acceptance.review_provenance).sort(),[...acceptance.reviews].sort())
    && isDeepStrictEqual(Object.keys(ledgerProvenance).sort(),[...acceptance.reviews].sort())
    && isDeepStrictEqual(Object.keys(acceptance.human_findings).sort(),['claude','codex']),'PROVENANCE','exact pair maps')
  const providers=[],nonces=[],result={}
  for (const review of reviews) {
    closed(review,['path','bytes','findingsPath','findingsBytes','launcherBytes'],'review raw archive')
    relative(review.path); relative(review.findingsPath)
    const proof=acceptance.review_provenance[review.path]
    closed(proof,['provider','nonce','launcher_code','review_sha256','launcher_sha256',
      ...(Object.hasOwn(proof,'started_at')?['findings_path','findings_sha256','started_at','finished_at','candidate_evidence_sha256']:[])],'provenance')
    insist(['claude','codex'].includes(proof.provider) && /^[a-f0-9]{32}$/u.test(proof.nonce)
      && proof.launcher_code===0 && proof.review_sha256===sha(raw(review.bytes,'review'))
      && proof.launcher_sha256===sha(raw(review.launcherBytes,'launcher'))
      && isDeepStrictEqual(proof,ledgerProvenance[review.path]),'PROVENANCE','original launcher/ledger mismatch')
    // Actual wrapper output formats remain the core owner's responsibility; raw output is hash-bound here.
    const text=review.bytes.toString('utf8')
    insist(Buffer.from(text).equals(review.bytes),'UTF8','review')
    for (const [key,value] of Object.entries({REVIEWER:proof.provider==='claude'?'Claude':'Codex',CARD_REVIEW_VERDICT:'ACCEPT',
      CARD_SUBJECT_SHA256:p.subject,CARD_SOURCE_SHA256:p.source_digest,CARD_DRAFT_PROJECTION_SHA256:p.draft_projection_digest,
      CARD_DRAFT_EVIDENCE_SHA256:sha(snapshot.payload),CARD_REVIEW_RUN_NONCE:proof.nonce,
      CARD_HUMAN_FINDINGS_SHA256:sha(raw(review.findingsBytes,'findings'))})) insist(single(text,key)===value,'SIGNATURE',key)
    const findingRef=acceptance.human_findings[proof.provider]
    insist(findingRef?.path===review.findingsPath,'FINDINGS','original findings ref')
    matches(review.findingsBytes,findingRef,'findings')
    const findings=parse(review.findingsBytes,'human findings')
    closed(findings,['schema_version','provider','draft_evidence_sha256','cards',
      ...(Object.hasOwn(findings,'process')?['process']:[])],'human findings')
    if (Object.hasOwn(findings,'process')) closed(findings.process,['reviewers','audited','items','audience'],'human process')
    insist(findings.schema_version==='friday-human-findings/v1' && findings.provider===proof.provider
      && findings.draft_evidence_sha256===sha(snapshot.payload),'FINDINGS','signed subject')
    const cards=p.images.filter(x=>x.view===1080).map(x=>x.path)
    insist(Array.isArray(findings.cards) && isDeepStrictEqual(findings.cards.map(x=>x.path),cards),'FINDINGS','every card in authoritative order')
    for (const row of findings.cards) {
      closed(row,['path','content','numbers','view_1080','view_240'],'card findings')
      insist(['content','numbers','view_1080','view_240'].every(k=>typeof row[k]==='string' && row[k].trim().length>0),'FINDINGS','missing original human payload')
    }
    providers.push(proof.provider); nonces.push(proof.nonce)
    result[proof.provider]={review_sha256:proof.review_sha256,findings_sha256:findingRef.sha256,launcher_sha256:proof.launcher_sha256}
  }
  insist(new Set(providers).size===2 && new Set(nonces).size===2,'PROVENANCE','distinct original providers/nonces')
  return {kind:'FRIDAY_SIGNED_DRAFT',draft_evidence_sha256:sha(snapshot.payload),human_findings:result,
    ...(p.schema_version===SCOPED_SIGNED_DRAFT_SCHEMA?{qa_binding:{path:`${authority.episode}/card-qa.config.json`,sha256:p.output_sha256['card-qa.config.json'],binding:FRIDAY_ROLE_QA_BINDING}}:{})}
}

export function verifyFridayArtifactTransformation(input) {
  const {snapshot,acceptance,authority,currentFiles,root,preparing,inventory}=input
  const signed=verifyFridaySignedDraft(input)
  const p=parse(snapshot.payload,'payload')
  // Caller must extract this exact object from the hash-bound PREPARING JSONL entry.
  closed(preparing,['episode','issued_at','draft_evidence_sha256'],'PREPARING binding')
  insist(preparing.episode===authority.episode && preparing.draft_evidence_sha256===signed.draft_evidence_sha256
    && typeof preparing.issued_at==='string' && Number.isFinite(Date.parse(preparing.issued_at)),'PREPARING','stable original issued_at required')
  const issueDate=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(preparing.issued_at))
  insist(issueDate===authority.air_date,'PREPARING','issue date must equal authoritative future Friday')
  const projection=parse(snapshot.files[p.paths.projection],'projection')
  insist(projection.schema_version==='friday-draft-roster-projection-v1' && projection.episode===authority.episode.toUpperCase(),'PROJECTION','schema/episode')
  const card=parse(snapshot.files[p.paths.card],'card')
  const plan=expectedFridayReleasePlan({root,episodeArg:authority.episode,projection,
    draftHtml:snapshot.files[p.paths.html].toString('utf8'),draftCard:card,issuedAt:preparing.issued_at})
  insist(isDeepStrictEqual(plan.map(x=>x.key),['frozen','forecast','html','card']),'UNSUPPORTED_BRANCH','ordinary generic plan only')
  const byPath=new Map(plan.map(item=>[item.rel,item]))
  insist(byPath.get(p.paths.card)?.key==='card' && byPath.get(p.paths.html)?.key==='html','AUTHORITY','contract path differs')
  const expectedNames=[...new Set([...inventory.files,...plan.map(x=>x.rel)])].sort()
  insist(isDeepStrictEqual(Object.keys(currentFiles).sort(),expectedNames),'INVENTORY','current transformation inventory')
  const artifacts=[]
  for (const name of expectedNames) {
    const expected=byPath.has(name)?Buffer.from(byPath.get(name).bytes):snapshot.files[name]
    if(isFridayScopedQaOutput(p,name)) {
      const current=raw(currentFiles[name],name)
      insist(fridayRoleQaBindingSha({episode:authority.episode,name,role:authority.role,bytes:current})===p.output_sha256['card-qa.config.json'],'TRANSFORMATION',name)
      artifacts.push({path:name,before_sha256:sha(expected),after_sha256:p.output_sha256['card-qa.config.json'],binding:FRIDAY_ROLE_QA_BINDING,rule:'role-scoped-qa'})
      continue
    }
    insist(raw(currentFiles[name],name).equals(expected),'TRANSFORMATION',name)
    artifacts.push({path:name,before_sha256:snapshot.files[name]?sha(snapshot.files[name]):null,
      after_sha256:sha(expected),bytes:expected.length,rule:byPath.get(name)?.key ?? 'unchanged'})
  }
  const released=raw(currentFiles[p.paths.html],'released HTML')
  const marker=releaseMarker(issueDate)
  insist(released.toString().split(marker).length===2 && !released.includes(Buffer.from(DRAFT_MARKER))
    && sha(released.toString().replace(marker,DRAFT_MARKER))===sha(snapshot.files[p.paths.html]),'MARKER','exact forward and reverse replacement')
  return {kind:'FRIDAY_ARTIFACT_EQUIVALENCE',schema_version:'friday-release-equivalence-artifacts/v1',
    evidence_mode:EQUIVALENCE_MODE,draft_evidence_sha256:signed.draft_evidence_sha256,
    issued_at:preparing.issued_at,artifacts,integration_pending:[
      'independent-authority-calendar-profile-validation','published-inspection-and-issuance',
      'process-source-transitions','five-gates-completion-manifest-and-fast-paths',
      'deployment-pins-logical-source-adapters-and-launcher-materialization']}
}

export function readFridayArchiveFile(root, entry) {
  closed(entry,['path','sha256','bytes'],'archive ref')
  const bytes=readFridayOriginalFile(root,entry.path)
  matches(bytes,entry,entry.path)
  return bytes
}
function readFridayOriginalFile(root, name) {
  relative(name)
  // Linux dirfd walk closes parent-symlink races as well as final-component ones.
  // There is deliberately no weaker lstat-then-open fallback on other hosts.
  insist(process.platform==='linux','ARCHIVE_PLATFORM','dirfd reader requires Linux')
  const physical=path.resolve(root)
  insist(fs.realpathSync(physical)===physical,'ARCHIVE_LINK','root must be physical')
  const descriptors=[]
  try {
    let parent=fs.openSync(physical,fs.constants.O_RDONLY|fs.constants.O_DIRECTORY|fs.constants.O_NOFOLLOW)
    descriptors.push(parent)
    const components=name.split('/')
    for (const component of components.slice(0,-1)) {
      parent=fs.openSync(`/proc/self/fd/${parent}/${component}`,fs.constants.O_RDONLY|fs.constants.O_DIRECTORY|fs.constants.O_NOFOLLOW)
      descriptors.push(parent)
    }
    const fd=fs.openSync(`/proc/self/fd/${parent}/${components.at(-1)}`,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK)
    descriptors.push(fd)
    const before=fs.fstatSync(fd)
    insist(before.isFile() && before.nlink===1,'ARCHIVE_LINK','regular single-link file required')
    const bytes=fs.readFileSync(fd),after=fs.fstatSync(fd)
    insist(before.dev===after.dev && before.ino===after.ino && before.size===after.size
      && before.mtimeMs===after.mtimeMs && before.ctimeMs===after.ctimeMs,'ARCHIVE_DRIFT',name)
    return bytes
  } catch (error) {
    if (error instanceof FridayEquivalenceBlocked) throw error
    throw new FridayEquivalenceBlocked('ARCHIVE_LINK',`${name}: ${error.code ?? 'read failed'}`)
  } finally { for (const fd of descriptors.reverse()) fs.closeSync(fd) }
}

// Bounded published phase only. These refs/authority/inventory/provenance and
// PREPARING must come from the controlled collector/ledger, never proof JSON.
// Full completion remains blocked until their durable readers and final gates
// are connected; this function cannot establish that external trust boundary.
export async function inspectFridayPublishedEquivalence(input) {
  closed(input,['root','episodeArg','archiveRoot','payloadRef','acceptanceRef','reviewRefs',
    'authority','inventory','ledgerProvenance','preparing'],'published phase inputs')
  const {root,episodeArg,archiveRoot,payloadRef,acceptanceRef,reviewRefs,authority,inventory,ledgerProvenance,preparing}=input
  validateAuthority(authority)
  insist(episodeArg===authority.episode,'AUTHORITY','episode argument differs')
  const payload=readFridayArchiveFile(archiveRoot,payloadRef), p=parse(payload,'payload')
  const snapshot={payload,files:Object.fromEntries(Object.entries(p.files ?? {}).map(([name,entry])=>
    [name,readFridayArchiveFile(archiveRoot,entry)]))}
  const acceptance=parse(readFridayArchiveFile(archiveRoot,acceptanceRef),'acceptance')
  insist(Array.isArray(reviewRefs) && reviewRefs.length===2,'REVIEWS','original refs required')
  const reviews=reviewRefs.map(row=>{
    closed(row,['review','findings','launcher'],'original review refs')
    return {path:row.review.path,bytes:readFridayArchiveFile(archiveRoot,row.review),
      findingsPath:row.findings.path,findingsBytes:readFridayArchiveFile(archiveRoot,row.findings),
      launcherBytes:readFridayArchiveFile(archiveRoot,row.launcher)}
  })
  const verified={snapshot,acceptance,reviews,ledgerProvenance,authority,inventory,root,preparing}
  verifyFridaySignedDraft(verified)
  const contract=loadEpisodeContract({podcastDir:root,episodeArg})
  insist(contract.slotType==='fri' && contract.registry.air_date===authority.air_date,'AUTHORITY','current registry date/slot differs')
  const htmlRel=buildManifest(contract).artifacts.friday_carousel?.source_html
  insist(typeof htmlRel==='string' && `${episodeArg}/${htmlRel}`===p.paths.html,'AUTHORITY','current contract HTML differs')
  const epDir=path.join(root,episodeArg), cardDir=path.dirname(path.join(epDir,htmlRel))
  insist(path.relative(root,path.join(cardDir,'card-data.json'))===p.paths.card
    && path.relative(root,path.join(cardDir,'draft-roster-projection.json'))===p.paths.projection,
  'AUTHORITY','current contract projection/card differ')
  const projection=parse(snapshot.files[p.paths.projection],'projection'), card=parse(snapshot.files[p.paths.card],'card')
  const html=snapshot.files[p.paths.html].toString('utf8')
  const plan=expectedFridayReleasePlan({root,episodeArg,projection,draftHtml:html,draftCard:card,issuedAt:preparing.issued_at})
  const expected=new Map(Object.entries(snapshot.files))
  for (const item of plan) expected.set(item.rel,Buffer.from(item.bytes))
  // Use independently computed refs for current files, never caller currentFiles.
  const currentBytes=(name,bytes)=>{
    if(!isFridayScopedQaOutput(p,name))return readFridayArchiveFile(root,ref(name,bytes))
    const current=readFridayOriginalFile(root,name)
    insist(fridayRoleQaBindingSha({episode:authority.episode,name,role:authority.role,bytes:current})===p.output_sha256['card-qa.config.json'],'TRANSFORMATION',name)
    return current
  }
  const currentFiles=Object.fromEntries([...expected].map(([name,bytes])=>[name,currentBytes(name,bytes)]))
  const artifacts=verifyFridayArtifactTransformation({...verified,currentFiles})
  try {
    validateDraftProjection({root,episodeArg,projection,card,html,paths:{contract,epDir,
      scan:path.join(epDir,'biaotai-scan.json'),finalization:path.join(epDir,'selection-finalization.json')}})
  } catch(error) { throw new FridayEquivalenceBlocked('DRAFT_AUTHORITY',error.message) }
  const published=await verifyExpectedPublishedSnapshot({root,episodeArg,card:htmlRel,policy:'quadrants-v2'})
  readFridayArchiveFile(root,ref(`${episodeArg}/published-calls.json`,published.bytes))
  // Source/PNG/240 drift during the browser pass must not be hidden by its
  // observations. Re-read every archived/planned current file after inspection.
  for (const [name,bytes] of expected) currentBytes(name,bytes)
  return {kind:'FRIDAY_PUBLISHED_INSPECTION',draft_evidence_sha256:artifacts.draft_evidence_sha256,
    published:{path:`${episodeArg}/published-calls.json`,sha256:sha(published.bytes),bytes:published.bytes.length},
    snapshot:published.snapshot,integration_pending:['durable-collector-ledger-PREPARING-readers',
      'process-source-transitions-five-gates-final-manifest-and-fast-paths']}
}

// Public synchronous reader: no caller proof, observations, or callbacks.
export function verifyFridayReleaseEquivalence(options) {
  if (!options || !Object.hasOwn(options,'root') || !Object.hasOwn(options,'episodeArg')) {
    throw new FridayEquivalenceBlocked('INTEGRATION_PENDING',
      'missing trusted durable archive/acceptance refs, original launcher ledger/PREPARING chain readers, five gates and final manifest')
  }
  return verifyFridayMechanicalRelease(options)
}
