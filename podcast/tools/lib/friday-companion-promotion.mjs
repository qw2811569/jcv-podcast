// Trusted entry: the card runner supplies its durable launcher ledger, never a
// caller approval flag. This module verifies bytes and deterministic promotion;
// research semantics, bound-method/audience completeness and four gates remain
// the runner's responsibility. No model or human findings are synthesized here.
import fs from 'node:fs'
import { resolveFridayCardGeneration } from './friday-card-generation.mjs'
import path from 'node:path'
import crypto from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { isDeepStrictEqual } from 'node:util'
import { fridaySourceBindingSha } from './friday-source-bindings.mjs'
import { loadEpisodeContract } from './episode-contract.mjs'
import { verifyResearchCardCompletion } from './research-card-completion.mjs'
import { planFridayCompanionCandidate } from './friday-companion-candidate.mjs'
import { buildWeeklyTaiwanWatch, serializeJson, seriesProfile, seriesHtmlFilename, seriesCardFilename, seriesRolesFromCards } from './weekly-taiwan-watch.mjs'
import { renderWeeklyTaiwanWatchHtml } from './weekly-taiwan-watch-render.mjs'
const sha = raw => crypto.createHash('sha256').update(raw).digest('hex')
const SHA = /^[a-f0-9]{64}$/u
const MARKER = 'data-formal="false" data-review-candidate="true" '
const fail = code => { throw Error(`FRIDAY_COMPANION_${code}`) }
const insist = (ok,code) => {if(!ok)fail(code)}
function safe(root,rel) {
 insist(typeof rel==='string' && rel.length && !rel.includes('\\') && !rel.includes('\0') && !path.isAbsolute(rel) && rel.split('/').every(p=>p && p!=='.' && p!=='..'),'PATH')
 let file=path.resolve(root)
 insist(fs.realpathSync(file)===file,'ROOT_ALIAS')
 for(const p of rel.split('/')) { file=path.join(file,p);try {insist(!fs.lstatSync(file).isSymbolicLink(),'PATH_ALIAS')}catch(e){if(e.code!=='ENOENT')throw e} }
 return file
}
function bytes(root,rel) {
 const file=safe(root,rel),stat=fs.lstatSync(file)
 insist(stat.isFile() && stat.nlink===1,'FILE_UNSAFE')
 return fs.readFileSync(file)
}
const exists = (root,rel) => fs.existsSync(safe(root,rel))
const json = (root,rel) => JSON.parse(bytes(root,rel))
const encoded = value => Buffer.from(serializeJson(value))
const ref = raw => ({sha256:sha(raw),bytes:raw.length})
function matches(root,rel,expected) {
 const raw=bytes(root,rel)
 insist(isDeepStrictEqual(ref(raw),expected),`DRIFT ${rel}`)
 return raw
}
function context({podcastDir,episode,role}) {
 const root=path.resolve(podcastDir)
 insist(/^ep[1-9]\d*$/u.test(episode??'') && ['weekly_taiwan_watch','weekly_event_review'].includes(role),'ROLE')
 const contract=loadEpisodeContract({podcastDir:root,episodeArg:episode}),date=contract.registry.air_date
 const d=new Date(`${date}T00:00:00Z`)
 insist(contract.slotType==='fri' && /^\d{4}-\d{2}-\d{2}$/u.test(date??'') && Number.isFinite(+d) && d.toISOString().slice(0,10)===date && d.getUTCDay()===5 && date>='2026-10-23','FUTURE_FRIDAY')
 const profile=seriesProfile(role),selection=resolveFridayCardGeneration(root,episode,role),directory=selection.evidenceDirectory
 return {root,episode,role,air_date:date,profile,directory,ownerDirectory:selection.ownerDirectory,selection,series:`${episode}/${profile.seriesDirName}`}
}
function timestamp(value) {
 insist(typeof value==='string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/u.test(value) && Number.isFinite(Date.parse(value)),'TIMESTAMP')
 return Date.parse(value)
}
function readCandidate(options) {
 const c=context(options),{root,episode,role}=c,rel=options.candidateManifest
 const raw=bytes(root,rel),manifest=JSON.parse(raw),dir=path.posix.dirname(rel)
 insist(manifest.schema_version==='friday-companion-review-candidate/v1' && manifest.episode===episode && manifest.role===role && manifest.air_date===c.air_date && manifest.formal===false && manifest.review_status==='pending','CANDIDATE_SCHEMA')
 const owner=json(root,`${c.ownerDirectory}/owner.json`)
 insist(isDeepStrictEqual(owner,{schema_version:'friday-companion-owner/v1',episode,role,lane:'friday-companion',air_date:c.air_date}),'OWNER')
 const created=timestamp(manifest.created_at)
 insist(created<=Date.now(),'CANDIDATE_TIME')
 const input={}
 for(const [key,name] of [['feed','calendar-feed.json'],['calendar','calendar.json'],['editorial','editorial.json']]) {
  input[`${key}Raw`]=bytes(root,`${dir}/inputs/${name}`).toString('utf8');input[key]=JSON.parse(input[`${key}Raw`])
 }
 const candidate=planFridayCompanionCandidate({episode,airDate:c.air_date,role,input,podcastDir:root})
 insist(rel===`${candidate.directory}/candidate-manifest.json` && manifest.source_digest===candidate.source_digest && isDeepStrictEqual(manifest.source_sha256,candidate.source_sha256),'CANDIDATE_SOURCE')
 const html=seriesHtmlFilename(episode.toUpperCase(),c.profile),cardRoles=seriesRolesFromCards(candidate.data.cards)
 const images=cardRoles.flatMap((role,i)=>{const name=seriesCardFilename(episode.toUpperCase(),i+1,role,c.profile);return [name,`240/${name}`]})
 const rawSources=[...new Set(input.feed.sources.filter(x=>x.raw_sha256).map(x=>`raw/${x.raw_sha256}.json`))]
 const expected=[html,'render-qa.json','inputs/calendar-feed.json','inputs/calendar.json','inputs/editorial.json','inputs/card-data.json','inputs/source-map.json',...rawSources.map(rel=>`inputs/${rel}`),...images].sort()
 insist(isDeepStrictEqual(Object.keys(manifest.outputs??{}).sort(),expected),'CANDIDATE_INVENTORY')
 for(const [name,value]of Object.entries(manifest.outputs))matches(root,`${dir}/${name}`,value)
 insist(bytes(root,`${dir}/${html}`).toString()===candidate.html && bytes(root,`${dir}/inputs/card-data.json`).toString()===candidate.card_data,'CANDIDATE_REBUILD')
 for(const name of rawSources)insist(sha(bytes(root,`${dir}/inputs/${name}`))===path.posix.basename(name,'.json'),'RAW_SOURCE_DRIFT')
 for(const name of images) {
  const image=bytes(root,`${dir}/${name}`),size=name.startsWith('240/')?240:1080
  insist(image.length>24 && image.subarray(0,8).toString('hex')==='89504e470d0a1a0a' && image.readUInt32BE(16)===size && image.readUInt32BE(20)===size,'PNG')
 }
 const qa=json(root,`${dir}/render-qa.json`)
 insist(qa.schema_version==='weekly-events-render-qa/v1' && isDeepStrictEqual(qa.cards?.map(x=>[x.role,x.file,x.thumbnail,x.size,x.thumbnail_size]),cardRoles.map((r,i)=>[r,images[i*2],images[i*2+1],[1080,1080],[240,240]])),'RENDER_QA')
 return {...c,input,candidate,manifest,dir,html,images,rawSources,manifest_path:rel,manifest_sha256:sha(raw),source_digest:candidate.source_digest}
}
function candidatePublic(c) {return {schema_version:'friday-companion-candidate-subject/v1',episode:c.episode,role:c.role,air_date:c.air_date,manifest_path:c.manifest_path,manifest_sha256:c.manifest_sha256,source_digest:c.source_digest,outputs:c.manifest.outputs,created_at:c.manifest.created_at}}
function assertCurrent(c) {
 insist(isDeepStrictEqual(resolveFridayCardGeneration(c.root,c.episode,c.role),c.selection),'GENERATION_DRIFT')
}
function pendingSources(c) {
 assertCurrent(c)
 for(const name of ['calendar-feed.json','calendar.json','editorial.json','card-data.json','source-map.json',...c.rawSources])insist(bytes(c.root,`${c.series}/${name}`).equals(bytes(c.root,`${c.dir}/inputs/${name}`)),'SOURCE_DRIFT')
}
export function collectFridayCompanionCandidate(options) {
 const c=readCandidate(options);pendingSources(c);return candidatePublic(c)
}
function single(text,key) {const lines=text.split(/\r?\n/u).filter(x=>x.startsWith(`${key}:`));insist(lines.length===1,`REVIEW_FIELD ${key}`);return lines[0].slice(key.length+1).trim()}
function reviews(c,ledger) {
 insist(ledger?.episode===c.episode && Array.isArray(ledger.draft_review_paths) && ledger.draft_review_paths.length===2 && new Set(ledger.draft_review_paths).size===2,'TRUSTED_LEDGER')
 const values=[],used=new Set(),nonces=new Set()
 for(const rel of ledger.draft_review_paths) {
  insist(rel.startsWith(`${c.directory}/`) && !rel.startsWith(`${c.directory}/candidates/`),'REVIEW_PATH')
  const raw=bytes(c.root,rel),text=raw.toString('utf8'),proof=ledger.draft_review_provenance?.[rel]
  insist(proof?.launcher_code===0 && /^[a-f0-9]{32}$/u.test(proof.nonce??'') && proof.review_sha256===sha(raw) && proof.candidate_manifest_sha256===c.manifest_sha256,'REVIEW_PROVENANCE')
  const start=timestamp(proof.started_at),end=timestamp(proof.finished_at)
  insist(start>=timestamp(c.manifest.created_at) && end>=start && end<=Date.now(),'REVIEW_TIME')
  const who=single(text,'REVIEWER')
  insist(['Claude','Codex'].includes(who)&&who.toLowerCase()===proof.provider,'REVIEWER_IDENTITY')
  insist(['Claude','Codex'].includes(who) && single(text,'CARD_REVIEW_VERDICT')==='ACCEPT' && single(text,'CARD_SUBJECT_SHA256')===c.manifest_sha256 && single(text,'CARD_SOURCE_SHA256')===sha(JSON.stringify(ledger.source_sha256)) && single(text,'CARD_REVIEW_RUN_NONCE')===proof.nonce && !nonces.has(proof.nonce),'REVIEW_BINDING')
  insist(typeof proof.findings_path==='string' && proof.findings_path.startsWith(`${c.directory}/`) && !proof.findings_path.startsWith(`${c.directory}/candidates/`) && !ledger.draft_review_paths.includes(proof.findings_path) && !used.has(proof.findings_path),'FINDINGS_PATH')
  const findings=bytes(c.root,proof.findings_path)
  insist(findings.toString('utf8').trim().length>0 && proof.findings_sha256===sha(findings),'FINDINGS_DRIFT')
  used.add(proof.findings_path);nonces.add(proof.nonce)
  values.push({reviewer:who,path:rel,...proof})
 }
 values.sort((a,b)=>['Claude','Codex'].indexOf(a.reviewer)-['Claude','Codex'].indexOf(b.reviewer))
 insist(values[0].reviewer==='Claude' && values[1].reviewer==='Codex','REVIEWERS')
 return {schema_version:'friday-companion-candidate-reviews/v1',candidate_manifest_sha256:c.manifest_sha256,source_digest:sha(JSON.stringify(ledger.source_sha256)),candidate_source_digest:c.source_digest,reviews:values,review:{status:'approved',reviewers:values.map(x=>x.reviewer),approved_at:new Date(Math.max(...values.map(x=>timestamp(x.finished_at)))).toISOString().replace(/\.\d{3}Z$/u,'Z')}}
}
export function verifyFridayCompanionCandidateReviews(options) {const c=readCandidate(options);pendingSources(c);return reviews(c,options.trustedLedger)}
function sourceRefs(c,ledger,{archive=null,plan=null}={}) {
 const map=ledger?.source_sha256
 insist(map && !Array.isArray(map) && Object.keys(map).length>0,'SOURCE_LEDGER')
 for(const rel of [`${c.episode}/cowork/brief.research.json`,`${c.episode}/cowork/source-freeze.json`,`${c.episode}/cowork/method-snapshots/manifest.json`,`${c.episode}/audience-brief.json`])insist(SHA.test(map[rel]??''),'SOURCE_LEDGER_REQUIRED')
 const candidate_raw_refs={}
 for(const name of c.rawSources){const rel=`${c.series}/${name}`,raw=bytes(c.root,rel);insist(sha(raw)===path.posix.basename(name,'.json') && raw.equals(bytes(c.root,`${c.dir}/inputs/${name}`)),'RAW_SOURCE_DRIFT');candidate_raw_refs[rel]=ref(raw)}
 const raw_refs={}
 for(const [rel,value]of Object.entries(map)) {
  safe(c.root,rel)
  const original=archive?`${archive}/sources/${rel}`:rel
  if(value===null) {
   insist(!exists(c.root,original),'SOURCE_NULL_DRIFT')
   if(plan && Object.hasOwn(plan.after,rel))insist(plan.before[rel]===null && (!exists(c.root,rel) || isDeepStrictEqual(ref(bytes(c.root,rel)),plan.after[rel])),'SOURCE_NULL_TRANSITION')
   else insist(!exists(c.root,rel),'SOURCE_NULL_DRIFT')
   raw_refs[rel]=null;continue
  }
  insist(SHA.test(value??''),'SOURCE_LEDGER_SHA')
  const raw=bytes(c.root,original)
  insist(fridaySourceBindingSha({root:c.root,episode:c.episode,name:rel,bytes:raw})===value,'SOURCE_LEDGER_DRIFT')
  raw_refs[rel]=ref(raw)
  if(plan && Object.hasOwn(plan.after,rel)) {
   insist(isDeepStrictEqual(ref(raw),plan.before[rel]),'SOURCE_ORIGINAL_DRIFT')
   const current=exists(c.root,rel)?ref(bytes(c.root,rel)):null
   insist(isDeepStrictEqual(current,plan.before[rel]) || isDeepStrictEqual(current,plan.after[rel]),'SOURCE_TRANSITION_DRIFT')
  } else insist(fridaySourceBindingSha({root:c.root,episode:c.episode,name:rel,bytes:bytes(c.root,rel)})===value,'SOURCE_LEDGER_DRIFT')
 }
 const research=verifyResearchCardCompletion(c.root,c.episode)
 for(const [rel,value]of Object.entries(research.sources))insist(map[rel]===value,'SOURCE_RESEARCH')
 return {source_sha256:map,source_digest:sha(JSON.stringify(map)),raw_refs,candidate_raw_refs,research}
}
function approvedMap(c,editorialRaw) {
 const original=bytes(c.root,`${c.dir}/inputs/source-map.json`),map=JSON.parse(original),refs=map.raw_input_refs
 insist(refs && !Array.isArray(refs) && isDeepStrictEqual(Object.keys(refs).sort(),['calendar','editorial','feed']),'SOURCE_MAP_REFS')
 for(const [key,name]of [['feed','calendar-feed.json'],['calendar','calendar.json'],['editorial','editorial.json']]) {
  const expected={path:`${c.series}/${name}`,...ref(bytes(c.root,`${c.dir}/inputs/${name}`))}
  insist(isDeepStrictEqual(refs[key],expected),'SOURCE_MAP_DRIFT')
 }
 refs.editorial={path:`${c.series}/editorial.json`,...ref(editorialRaw)}
 return encoded(map)
}
function desired(c,review) {
 const editorial=structuredClone(c.input.editorial);editorial.review=review
 const editorialRaw=serializeJson(editorial),input={...c.input,editorial,editorialRaw}
 const data=buildWeeklyTaiwanWatch(input,{requireApproval:true})
 // Keep the reviewed pending original's provenance, not a not-yet-known
 // approval timestamp hash. Canonical bytes differ only by the private marker.
 const html=renderWeeklyTaiwanWatchHtml(data,{reviewStatus:'approved'}).replace(`<meta name="editorial-sha256" content="${data.built_from.editorial_sha256}">`,`<meta name="reviewed-editorial-sha256" content="${c.manifest.source_sha256.editorial}">`)
 insist(c.candidate.html.split(MARKER).length===2 && c.candidate.html.replace(MARKER,'')===html,'VISIBLE_CHANGE')
 const dataBefore=structuredClone(c.candidate.data);dataBefore.built_from.editorial_sha256=sha(editorialRaw)
 insist(isDeepStrictEqual(data,dataBefore),'CARD_DATA_CHANGE')
 const output={
  [`${c.series}/editorial.json`]:Buffer.from(editorialRaw),
  [`${c.series}/card-data.json`]:encoded(data),
  [`${c.series}/source-map.json`]:approvedMap(c,Buffer.from(editorialRaw)),
  [`${c.series}/${c.html}`]:Buffer.from(html),
  [`${c.series}/render-qa.json`]:bytes(c.root,`${c.dir}/render-qa.json`),
 }
 for(const name of c.images)output[`${c.series}/${name}`]=bytes(c.root,`${c.dir}/${name}`)
 output[`${c.directory}/promotion-artifacts.json`]=encoded({schema_version:'friday-companion-promoted-artifacts/v1',episode:c.episode,role:c.role,candidate_manifest:c.manifest_path,candidate_manifest_sha256:c.manifest_sha256,outputs:Object.fromEntries(Object.entries(output).map(([rel,raw])=>[rel,ref(raw)]))})
 return output
}
function syncDirectory(dir) {const fd=fs.openSync(dir,'r');try{fs.fsyncSync(fd)}finally{fs.closeSync(fd)}}
function writeOnce(root,rel,raw) {
 const file=safe(root,rel)
 if(exists(root,rel)){insist(bytes(root,rel).equals(raw),`ARCHIVE_DRIFT ${rel}`);return}
 fs.mkdirSync(path.dirname(file),{recursive:true,mode:0o700})
 const temp=`${file}.${process.pid}.${crypto.randomBytes(6).toString('hex')}.tmp`
 const fd=fs.openSync(temp,'wx',0o600)
 try {fs.writeFileSync(fd,raw);fs.fsyncSync(fd)}finally{fs.closeSync(fd)}
 try {fs.linkSync(temp,file)}catch(e){if(e.code!=='EEXIST')throw e;insist(bytes(root,rel).equals(raw),'WRITE_ONCE_CONFLICT')}finally{fs.unlinkSync(temp)}
 syncDirectory(path.dirname(file))
}
function replace(root,rel,raw) {
 const file=safe(root,rel);fs.mkdirSync(path.dirname(file),{recursive:true,mode:0o700})
 const temp=`${file}.${process.pid}.${crypto.randomBytes(6).toString('hex')}.tmp`,fd=fs.openSync(temp,'wx',0o600)
 try {fs.writeFileSync(fd,raw);fs.fsyncSync(fd)}finally{fs.closeSync(fd)}
 fs.renameSync(temp,file);syncDirectory(path.dirname(file))
}
const planPath = c => `${c.directory}/promotion-plan.json`
const completePath = c => `${c.directory}/promotion-complete.json`
function verifyPlan(c,plan) {
 assertCurrent(c)
 insist(plan.schema_version==='friday-companion-promotion-plan/v1' && plan.status==='PREPARING' && plan.episode===c.episode && plan.role===c.role && plan.candidate_manifest===c.manifest_path && plan.candidate_manifest_sha256===c.manifest_sha256,'PLAN')
 const archive=`${c.directory}/promotions/${c.manifest_sha256}`
 insist(plan.archive===archive,'PLAN_ARCHIVE')
 const ledger=json(c.root,`${archive}/trusted-ledger.json`)
 insist(sha(bytes(c.root,`${archive}/trusted-ledger.json`))===plan.ledger_sha256,'LEDGER_DRIFT')
 const reviewed=reviews(c,ledger),sources=sourceRefs(c,ledger,{archive,plan}),output=desired(c,reviewed.review)
 insist(isDeepStrictEqual(plan.review_proof,reviewed) && isDeepStrictEqual(plan.source_proof,sources) && isDeepStrictEqual(Object.keys(plan.after).sort(),Object.keys(output).sort()) && isDeepStrictEqual(Object.keys(plan.before).sort(),Object.keys(output).sort()),'PLAN_REBUILD')
 for(const [rel,raw]of Object.entries(output)) {
  insist(isDeepStrictEqual(plan.after[rel],ref(raw)),'PLAN_AFTER')
  matches(c.root,`${archive}/after/${rel}`,plan.after[rel])
  if(plan.before[rel]!==null)matches(c.root,`${archive}/before/${rel}`,plan.before[rel])
 }
 // Immutable original raw sources survive even while canonical is halfway through.
 for(const [name,key]of [['calendar-feed.json','feed'],['calendar.json','calendar']])insist(sha(bytes(c.root,`${c.series}/${name}`))===c.manifest.source_sha256[key],'SOURCE_DRIFT')
 for(const name of ['editorial.json','card-data.json','source-map.json']) {
  const original=bytes(c.root,`${c.dir}/inputs/${name}`)
  insist(isDeepStrictEqual(plan.before[`${c.series}/${name}`],ref(original)),'BEFORE_ORIGINAL')
 }
 return output
}
function proof(c,plan) {
 return {schema_version:'friday-companion-promotion-proof/v1',episode:c.episode,role:c.role,air_date:c.air_date,formal:false,status:'PROMOTED',receipt_path:completePath(c),plan_path:planPath(c),plan_sha256:sha(bytes(c.root,planPath(c))),candidate_manifest:c.manifest_path,candidate_manifest_sha256:c.manifest_sha256,source_digest:plan.source_proof.source_digest,candidate_source_digest:c.source_digest,approved_at:plan.review_proof.review.approved_at,before:plan.before,after:plan.after,pixels_unchanged:c.images.map(name=>({candidate:`${c.dir}/${name}`,canonical:`${c.series}/${name}`,...c.manifest.outputs[name]})),review_proof:plan.review_proof,source_proof:plan.source_proof}
}
export function verifyFridayCompanionPromotion(options) {
 const c0=context(options)
 insist(exists(c0.root,completePath(c0)),'COMPLETE_REQUIRED')
 const plan=json(c0.root,planPath(c0)),c=readCandidate({...options,candidateManifest:plan.candidate_manifest})
 verifyPlan(c,plan)
 for(const [rel,value]of Object.entries(plan.after))matches(c.root,rel,value)
 const expected=proof(c,plan),complete=json(c.root,completePath(c))
 insist(isDeepStrictEqual(complete,expected),'COMPLETE_DRIFT')
 return expected
}
// Source readers may resume an interrupted deterministic promotion. This is
// never completion: both original reviews, every archived byte and all live
// before/after states must still match the same immutable plan.
export function inspectFridayCompanionPromotionTransition(options) {
 const c0=context(options),plan=json(c0.root,planPath(c0))
 const c=readCandidate({...options,candidateManifest:plan.candidate_manifest})
 const output=verifyPlan(c,plan)
 for(const rel of Object.keys(output)) {
  const current=exists(c.root,rel)?ref(bytes(c.root,rel)):null
  insist(isDeepStrictEqual(current,plan.before[rel])||isDeepStrictEqual(current,plan.after[rel]),`CANONICAL_DRIFT ${rel}`)
 }
 assertCurrent(c)
 if(exists(c.root,completePath(c)))return verifyFridayCompanionPromotion(options)
 return {schema_version:'friday-companion-promotion-transition/v1',episode:c.episode,role:c.role,
  status:'PREPARING',formal:false,candidate_manifest:c.manifest_path,candidate_manifest_sha256:c.manifest_sha256,
  source_digest:plan.source_proof.source_digest,source_proof:plan.source_proof,review_proof:plan.review_proof,
  plan_path:planPath(c),plan_sha256:sha(bytes(c.root,planPath(c)))}
}
export function promoteFridayCompanionCandidate(options) {
 const initial=context(options),{root}=initial
 fs.mkdirSync(safe(root,initial.directory),{recursive:true,mode:0o700})
 const lock=safe(root,`${initial.ownerDirectory}/.promotion.lock`),fd=fs.openSync(lock,fs.constants.O_CREAT|fs.constants.O_RDWR|fs.constants.O_NOFOLLOW,0o600)
 try {
  const darwin=process.platform==='darwin',locked=spawnSync(darwin?'/usr/bin/lockf':'/usr/bin/flock',darwin?['-s','-t','0','9']:['-n','9'],{stdio:['ignore','ignore','ignore','ignore','ignore','ignore','ignore','ignore','ignore',fd]})
  insist(locked.status===0,'PROMOTION_BUSY')
  const c=readCandidate(options)
  let plan
  if(exists(root,planPath(c))) {
   plan=json(root,planPath(c))
   insist(isDeepStrictEqual(json(root,`${plan.archive}/trusted-ledger.json`),options.trustedLedger),'RESUME_LEDGER_DRIFT')
  } else {
   pendingSources(c)
   const reviewed=reviews(c,options.trustedLedger),sources=sourceRefs(c,options.trustedLedger),output=desired(c,reviewed.review)
   const archive=`${c.directory}/promotions/${c.manifest_sha256}`,before={},after={}
   for(const [rel,value]of Object.entries(options.trustedLedger.source_sha256))if(value!==null)writeOnce(root,`${archive}/sources/${rel}`,bytes(root,rel))
   writeOnce(root,`${archive}/trusted-ledger.json`,encoded(options.trustedLedger))
   for(const [rel,raw]of Object.entries(output)) {
    before[rel]=exists(root,rel)?ref(bytes(root,rel)):null;after[rel]=ref(raw)
    if(before[rel])writeOnce(root,`${archive}/before/${rel}`,bytes(root,rel))
    writeOnce(root,`${archive}/after/${rel}`,raw)
   }
   plan={schema_version:'friday-companion-promotion-plan/v1',status:'PREPARING',episode:c.episode,role:c.role,candidate_manifest:c.manifest_path,candidate_manifest_sha256:c.manifest_sha256,archive,ledger_sha256:sha(encoded(options.trustedLedger)),review_proof:reviewed,source_proof:sources,before,after}
   pendingSources(c);writeOnce(root,planPath(c),encoded(plan))
  }
  const output=verifyPlan(c,plan)
  if(exists(root,completePath(c)))return verifyFridayCompanionPromotion(options)
  // Validate the entire current state before the first canonical write.
  for(const rel of Object.keys(output)) {
   const current=exists(root,rel)?ref(bytes(root,rel)):null
   insist(isDeepStrictEqual(current,plan.before[rel]) || isDeepStrictEqual(current,plan.after[rel]),`CANONICAL_DRIFT ${rel}`)
  }
  assertCurrent(c)
  for(const [rel,raw]of Object.entries(output))if(!exists(root,rel) || !bytes(root,rel).equals(raw))replace(root,rel,raw)
  verifyPlan(c,plan)
  for(const [rel,value]of Object.entries(plan.after))matches(root,rel,value)
  writeOnce(root,completePath(c),encoded(proof(c,plan)))
  return verifyFridayCompanionPromotion(options)
 } finally {fs.closeSync(fd)}
}
