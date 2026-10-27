// Fixed Friday role ownership. Readers never accept a caller-selected receipt path.
import fs from './podcast-native-read-fs.mjs'
import { isNativeReadContextError } from './podcast-native-read-context.mjs'
import path from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import crypto from 'node:crypto'
import { createRequire } from 'node:module'
import { inspectCardOutputApplicability } from './card-output-applicability.mjs'
import { resolveFridayCardGeneration } from './friday-card-generation.mjs'
import { verifyResearchCardCompletion } from './research-card-completion.mjs'
const require = createRequire(import.meta.url)
import { buildManifest, loadEpisodeContract, staticManifestDescriptorMatches } from './episode-contract.mjs'
export const RESEARCH_CARD_ROLE = 'friday_carousel'
export const RESEARCH_CARD_SCHEMA = 'research-card-lane/v1'
const exists = p => { try { fs.lstatSync(p); return true } catch(e) { if (isNativeReadContextError(e)) throw e; if(e.code==='ENOENT')return false; throw e } }
const checked = (root, rel) => {
 let p=path.resolve(root)
 for(const part of rel.split('/')) { p=path.join(p,part); if(exists(p) && fs.lstatSync(p).isSymbolicLink())throw Error(`CARD_OWNER_SYMLINK ${rel}`) }
 return p
}
const json = (root, rel) => JSON.parse(fs.readFileSync(checked(root,rel),'utf8'))
const ownerValue = episode => ({schema_version:'research-card-owner/v1',episode,role:RESEARCH_CARD_ROLE,lane:'research-card'})
export function resolveFridayCardLifecycle(root, episode) {
 if(!/^ep\d+$/u.test(episode??''))throw Error('EPISODE_INVALID')
 const legacy=`data/card-jobs/${episode}`, scoped=`data/research-card-jobs/${episode}`
 checked(root,legacy); checked(root,scoped)
 const owner=`${scoped}/owner.json`
 const bound=exists(checked(root,owner))
 if(bound && !isDeepStrictEqual(json(root,owner),ownerValue(episode)))throw Error('CARD_OWNER_INVALID')
 if(!bound && ['latest.json','friday-release.jsonl'].some(n=>exists(checked(root,`${scoped}/${n}`))))throw Error('CARD_OWNER_MISSING')
 if(bound && exists(checked(root,`${legacy}/friday-release.jsonl`)))throw Error('CARD_OWNER_CONFLICT')
 const directory=bound?scoped:legacy
 const generation=resolveFridayCardGeneration(root,episode,RESEARCH_CARD_ROLE)
 return {...generation,lane:bound?'research-card':'cards',role:RESEARCH_CARD_ROLE,directory:generation.evidenceDirectory,receipt:`${directory}/friday-release.jsonl`,owner:bound?owner:null}
}
export function bindResearchCardOwner(root, episode) {
 const resolved=resolveFridayCardLifecycle(root,episode)
 if(resolved.owner)return resolved
 const legacy=`data/card-jobs/${episode}`
 for(const rel of [`${legacy}/friday-release.jsonl`,`${legacy}/friday-copy-amendments.jsonl`,`${legacy}/copy-versions`,`${legacy}/.worker-lock`,`${episode}/published-calls.json`,`${episode}/frozen-calls.json`,`${episode}/forecast-contracts.json`]) {
  if(exists(checked(root,rel)))throw Error(`LEGACY_CARD_LIFECYCLE_PRESENT_OR_PUBLISHED ${rel}`)
 }
 if(exists(checked(root,`${legacy}/latest.json`))) {
  const prior=json(root,`${legacy}/latest.json`)
  if (['RUNNING','PROCESS_WAITING','CHECKING_INPUT'].includes(prior.status)) throw Error('LEGACY_CARD_LIFECYCLE_UNSETTLED')
  // A source wait with no paid attempt keeps its history and the same two-round ceiling.
  if(prior.pending_model_launch || prior.model_usage_history_incomplete || (prior.steps??[]).some(s=>/^(?:claude|codex)-(?:card|final|release|manual)/u.test(s.label??'') && s.code!==127) || prior.active_child || ((prior.attempts??0)>0 && !(Array.isArray(prior.model_usage_history) && prior.model_usage_history.length && prior.model_usage_history.every(x=>x.usage_status==='not_started'))) || (prior.model_usage_history??[]).some(x=>x.usage_status!=='not_started') || prior.last_verified_source_digest || prior.draft_acceptance || prior.status==='CARDS_VERIFIED')throw Error('LEGACY_PAID_CARD_LIFECYCLE_PRESENT')
 }
 const dir=checked(root,`data/research-card-jobs/${episode}`)
 fs.mkdirSync(dir,{recursive:true})
 const owner=path.join(dir,'owner.json')
 try {fs.writeFileSync(owner,`${JSON.stringify(ownerValue(episode),null,2)}\n`,{flag:'wx'})}
 catch(e){ if (isNativeReadContextError(e)) throw e;if(e.code!=='EEXIST')throw e}
 return resolveFridayCardLifecycle(root,episode)
}
const strings = v => typeof v==='string'?[v]:v && typeof v==='object'?Object.values(v).flatMap(strings):[]
export function researchCardPopulation(root,episode,role) {
 if(FRIDAY_COMPANION_ROLES.includes(role))return fridayCompanionPopulation(root,episode,role)
 if(role!==RESEARCH_CARD_ROLE)throw Error('RESEARCH_CARD_ROLE_INVALID')
 if(!resolveFridayCardLifecycle(root,episode).owner)throw Error('CARD_OWNER_REQUIRED')
 const contract=loadEpisodeContract({podcastDir:root,episodeArg:episode})
 if(contract.slotType!=='fri' || contract.episode<60)throw Error('RESEARCH_CARD_ROLE_NOT_APPLICABLE')
 const fixed=buildManifest(contract).artifacts.friday_carousel
 const manifest=json(root,`${episode}/deliverables.json`)
 if(!staticManifestDescriptorMatches(manifest.artifacts?.friday_carousel,fixed))throw Error('RESEARCH_CARD_MANIFEST_DRIFT')
 const rels=strings(fixed).filter(p=>/\.(png|jpe?g|html?)$/iu.test(p))
 if(new Set(rels).size!==rels.length)throw Error('RESEARCH_CARD_DUPLICATE_OUTPUT')
 for(const [other,value] of Object.entries(manifest.artifacts??{}))if(other!==role && strings(value).some(p=>rels.includes(p)))throw Error('RESEARCH_CARD_DUPLICATE_OWNER')
 for(const rel of rels) {const f=checked(root,`${episode}/${rel}`);if(!exists(f)||!fs.statSync(f).isFile()||!fs.statSync(f).size)throw Error(`RESEARCH_CARD_OUTPUT_MISSING ${rel}`)}
 const lifecycle=resolveFridayCardLifecycle(root,episode)
 return {role,rels,scope:path.posix.dirname(fixed.source_html),html:fixed.source_html,descriptor:fixed,...(lifecycle.generation>1?{generationLifecycle:lifecycle}:{})}
}
export function researchRoleFromArgs(root,episode,args=process.argv) {
 if(!args.includes('--research-role'))return null
 const i=args.indexOf('--research-role')
 if(args.lastIndexOf('--research-role')!==i)throw Error('RESEARCH_CARD_ROLE_DUPLICATE')
 return researchCardPopulation(root,episode,args[i+1])
}
export function restrictResearchPopulation(population,role) {
 if(!role)return population
 const inScope=p=>p===role.scope||p.startsWith(`${role.scope}/`)
 const filter=files=>files.filter(f=>inScope(f.rel))
 // Undeclared extra pixels/HTML in this role cannot be hidden by the selector.
 const extra=[...population.imageFiles,...population.htmlFiles].filter(f=>inScope(f.rel)&&!role.rels.includes(f.rel))
 if(extra.length)throw Error(`RESEARCH_CARD_UNDECLARED_OUTPUT ${extra.map(f=>f.rel).join(',')}`)
 return {...population,imageFiles:filter(population.imageFiles).filter(file=>!(role.review_rels??[]).includes(file.rel)),htmlFiles:filter(population.htmlFiles)}
}

// Closed companion ownership, independent of the carousel lifecycle. Binding an
// owner reserves the namespace; it never attests semantic research or content.
export const FRIDAY_COMPANION_ROLES = Object.freeze(['weekly_taiwan_watch', 'weekly_event_review'])
function companionContract(root, episode, role) {
 if(!FRIDAY_COMPANION_ROLES.includes(role))throw Error('RESEARCH_CARD_ROLE_INVALID')
 if(!/^ep[1-9]\d*$/u.test(episode??''))throw Error('EPISODE_INVALID')
 const contract=loadEpisodeContract({podcastDir:root,episodeArg:episode})
 const date=contract.registry.air_date
 if(contract.slotType!=='fri' || date<'2026-10-23' || new Date(`${date}T00:00:00Z`).getUTCDay()!==5 || (!contract.type.dynamic_manifest_artifacts[role] || contract.episode < contract.type.dynamic_manifest_artifacts[role].since_episode))throw Error('FRIDAY_COMPANION_NOT_APPLICABLE')
 return contract
}
function companionLifecycle(root, episode, role, { bind=false, allowMissing=false }={}) {
 const contract=companionContract(root,episode,role)
 const directory=`data/friday-card-scopes/${episode}/${role}`, owner=`${directory}/owner.json`
 const expected={schema_version:'friday-companion-owner/v1',episode,role,lane:'friday-companion',air_date:contract.registry.air_date}
 const file=checked(root,owner)
 if(bind && !exists(file)) {
  const directoryPath=checked(root,directory)
  if(exists(directoryPath) && fs.readdirSync(directoryPath).length)throw Error('CARD_OWNER_MISSING')
  fs.mkdirSync(checked(root,directory),{recursive:true})
  try {fs.writeFileSync(file,`${JSON.stringify(expected,null,2)}\n`,{flag:'wx'})}catch(e){ if (isNativeReadContextError(e)) throw e;if(e.code!=='EEXIST')throw e}
 }
 if(!exists(file) && !allowMissing)throw Error('CARD_OWNER_REQUIRED')
 if(exists(file) && !isDeepStrictEqual(json(root,owner),expected))throw Error('CARD_OWNER_INVALID')
 const generation=resolveFridayCardGeneration(root,episode,role),evidenceDirectory=generation.evidenceDirectory
 return {...generation,lane:'friday-companion',role,directory:evidenceDirectory,owner:exists(file)?owner:null,receipt:`${directory}/friday-release.jsonl`,gate_receipts:{source_alignment:`${evidenceDirectory}/card-render-receipt.json`,process:`${evidenceDirectory}/card-process-receipt.json`,visual:`${evidenceDirectory}/visual-signoff.json`}}
}
export function bindFridayCompanionOwner(root, episode, role) {
 return companionLifecycle(root,episode,role,{bind:true})
}
export function resolveFridayCompanionLifecycle(root, episode, role) {
 return companionLifecycle(root,episode,role,{allowMissing:true})
}
export function fridayCompanionOwner(root, episode, role) {
 return companionLifecycle(root,episode,role)
}
// Lazy loading preserves historical readers that do not carry event authority
// data. The existing weekly library owns schema, numerical and copy validation.
function fridayCompanionPopulation(root, episode, role) {
 const lifecycle=companionLifecycle(root,episode,role)
 const research=verifyResearchCardCompletion(root,episode)
 const {seriesProfile,seriesHtmlFilename,seriesCardFilename,loadWeeklyTaiwanWatch,buildWeeklyTaiwanWatch,seriesRolesFromCards,serializeJson,assertWeeklyTaiwanWatchEpisode}=require('./weekly-taiwan-watch.mjs')
 const {renderWeeklyTaiwanWatchHtml}=require('./weekly-taiwan-watch-render.mjs')
 const {assertWeeklyTaiwanWatchVisualLock}=require('./weekly-taiwan-watch-visual-lock.mjs')
 const profile=seriesProfile(role), scope=profile.seriesDirName, label=episode.toUpperCase()
 const input=loadWeeklyTaiwanWatch(checked(root,`${episode}/${scope}`))
 assertWeeklyTaiwanWatchEpisode(input,label)
 if((input.editorial.scope_id??'weekly_taiwan_watch')!==role)throw Error('RESEARCH_CARD_MANIFEST_ROLE')
 const rebuilt=buildWeeklyTaiwanWatch(input,{requireApproval:true}), cardRoles=seriesRolesFromCards(rebuilt.cards)
 if(cardRoles.length<4 || cardRoles.length>9 || cardRoles[0]!=='cover' || new Set(cardRoles).size!==cardRoles.length)throw Error('RESEARCH_CARD_CARD_COUNT')
 const descriptor={feed:`${scope}/calendar-feed.json`,calendar:`${scope}/calendar.json`,editorial:`${scope}/editorial.json`,card_data:`${scope}/card-data.json`,html:`${scope}/${seriesHtmlFilename(label,profile)}`,cards:Object.fromEntries(cardRoles.map((r,i)=>[r,`${scope}/${seriesCardFilename(label,i+1,r,profile)}`]))}
 const currentState=exists(checked(root,`${lifecycle.directory}/latest.json`))?json(root,`${lifecycle.directory}/latest.json`):null
 if(currentState?.review_protocol==='friday-final-candidate/v1')descriptor.thumbnails=Object.fromEntries(Object.entries(descriptor.cards).map(([key,rel])=>[key,`${path.posix.dirname(rel)}/240/${path.posix.basename(rel)}`]))
 const manifest=json(root,`${episode}/deliverables.json`)
 if(manifest.schema_version!==1 || manifest.episode!==Number(episode.slice(2)) || manifest.slot!=='fri' || !isDeepStrictEqual(manifest.artifacts?.[role],descriptor))throw Error('RESEARCH_CARD_MANIFEST_DRIFT')
 const sourceRefs=['tools/episode-types.json','data/weekly-taiwan-watch-authorities.json',...['feed','calendar','editorial','card-data'].map(name=>`tools/weekly-taiwan-watch.${name}.schema.json`)]
 const declared=strings(descriptor)
 for(const [other,value] of Object.entries(manifest.artifacts??{}))if(other!==role && strings(value).some(p=>declared.includes(path.posix.normalize(p.replaceAll('\\','/')))))throw Error('RESEARCH_CARD_DUPLICATE_OWNER')
 for(const rel of declared) {
  const file=checked(root,`${episode}/${rel}`)
  if(!exists(file)||!fs.statSync(file).isFile()||!fs.statSync(file).size)throw Error(`RESEARCH_CARD_OUTPUT_MISSING ${rel}`)
 }
 if(fs.readFileSync(checked(root,`${episode}/${descriptor.card_data}`),'utf8')!==serializeJson(rebuilt))throw Error('RESEARCH_CARD_DATA_DRIFT')
 const html=fs.readFileSync(checked(root,`${episode}/${descriptor.html}`),'utf8')
 let candidateProof=null
 if(html!==renderWeeklyTaiwanWatchHtml(rebuilt,{reviewStatus:input.editorial.review.status})) {
  // A reviewed final-layout candidate displays the archived editorial input
  // hash. Approval only changes metadata; recomputing that visible hash would
  // change what both reviewers saw. Only the exact typed producer output is
  // allowed to retain that original provenance label.
  const state=exists(checked(root,`${lifecycle.directory}/latest.json`))?json(root,`${lifecycle.directory}/latest.json`):null
  if(state?.review_protocol!=='friday-final-candidate/v1')throw Error('RESEARCH_CARD_HTML_DRIFT')
  const proof=require('./friday-companion-promotion.mjs').verifyFridayCompanionPromotion({podcastDir:root,episode,role})
  candidateProof=proof
  if(proof.candidate_manifest_sha256!==state.candidate_manifest_sha256
    || proof.after[`${episode}/${descriptor.html}`]?.sha256!==crypto.createHash('sha256').update(html).digest('hex'))throw Error('RESEARCH_CARD_HTML_DRIFT')
 }
 assertWeeklyTaiwanWatchVisualLock(html)
 if(role==='weekly_event_review') {
  const {resolvePriorFriday,ambiguousPriorFridayMessage}=require('./previous-friday.mjs')
  const {eventReviewLineageErrors}=require('./weekly-taiwan-watch-gate.mjs')
  const registry=json(root,'episode-registry.json'),current=registry.episodes[episode]
  const {prior,ambiguous}=resolvePriorFriday(registry.episodes,{airDate:current.air_date,episode:current.episode})
  if(ambiguous)throw Error(ambiguousPriorFridayMessage(ambiguous))
  if(!prior)throw Error('RESEARCH_CARD_PRIOR_FRIDAY_MISSING')
  const priorPaths=[`${prior.episodeArg}/每週台股大小事/editorial.json`,`${prior.episodeArg}/上週大小事開獎/editorial.json`]
  sourceRefs.push(...priorPaths)
  const errors=eventReviewLineageErrors({priorPreview:json(root,priorPaths[0]),priorReview:json(root,priorPaths[1]),currentReview:input.editorial})
  if(errors.length)throw Error(errors.join('；'))
 }
 const pngHashes=[]
 for(const rel of Object.values(descriptor.cards)) {
  const bytes=fs.readFileSync(checked(root,`${episode}/${rel}`))
  if(bytes.length<24 || bytes.subarray(0,8).toString('hex')!=='89504e470d0a1a0a' || bytes.subarray(12,16).toString()!=='IHDR' || bytes.readUInt32BE(16)!==1080 || bytes.readUInt32BE(20)!==1080)throw Error(`RESEARCH_CARD_PNG_INVALID ${rel}`)
  pngHashes.push(crypto.createHash('sha256').update(bytes).digest('hex'))
 }
 if(new Set(pngHashes).size!==pngHashes.length)throw Error('RESEARCH_CARD_DUPLICATE_PIXELS')
 const rels=[descriptor.html,...Object.values(descriptor.cards)]
 if(candidateProof) {
  const expectedThumbs=Object.values(descriptor.cards).map(rel=>`${path.posix.dirname(rel)}/240/${path.posix.basename(rel)}`)
  const proofThumbs=candidateProof.pixels_unchanged.filter(x=>x.canonical.includes('/240/')).map(x=>x.canonical.slice(episode.length+1))
  if(!isDeepStrictEqual(proofThumbs,expectedThumbs))throw Error('RESEARCH_CARD_THUMBNAIL_INVENTORY')
  rels.push(...expectedThumbs)
 }
 const sources=[descriptor.feed,descriptor.calendar,descriptor.editorial,descriptor.card_data]
 for(const name of ['source-map.json','prepare-receipt.json'])if(exists(checked(root,`${episode}/${scope}/${name}`)))sources.push(`${scope}/${name}`)
 // Raw receipts are authoritative inputs when the feed declares them.
 for(const source of input.feed.sources)if(source.raw_sha256) {
  if(!/^[a-f0-9]{64}$/u.test(source.raw_sha256))throw Error('RESEARCH_CARD_RAW_SHA')
  const rel=`${scope}/raw/${source.raw_sha256}.json`
  if(crypto.createHash('sha256').update(fs.readFileSync(checked(root,`${episode}/${rel}`))).digest('hex')!==source.raw_sha256)throw Error('RESEARCH_CARD_RAW_DRIFT')
  sources.push(rel)
 }
 const population={role,rels,...(candidateProof?{review_rels:Object.values(descriptor.thumbnails)}:{}),scope,html:descriptor.html,descriptor,sources:[...new Set(sources)],sourceRefs,lifecycle,research}
 restrictResearchPopulation(inspectCardOutputApplicability(checked(root,episode)),population)
 return population
}
// Receipt names are code-owned, never selected by a CLI path.
export function researchCardReceiptPath(root, episode, population, name) {
 if(!['card-render-receipt.json','card-process-receipt.json','visual-signoff.json'].includes(name))throw Error('RESEARCH_CARD_RECEIPT_INVALID')
 const lifecycle=population?.lifecycle??population?.generationLifecycle
 return lifecycle ? checked(root,`${lifecycle.directory}/${name}`) : path.join(root,episode,name)
}
