// Fixed Friday role ownership. Readers never accept a caller-selected receipt path.
import fs from 'node:fs'
import path from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { buildManifest, loadEpisodeContract, staticManifestDescriptorMatches } from './episode-contract.mjs'
export const RESEARCH_CARD_ROLE = 'friday_carousel'
export const RESEARCH_CARD_SCHEMA = 'research-card-lane/v1'
const exists = p => { try { fs.lstatSync(p); return true } catch(e) { if(e.code==='ENOENT')return false; throw e } }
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
 return {lane:bound?'research-card':'cards',role:RESEARCH_CARD_ROLE,directory,receipt:`${directory}/friday-release.jsonl`,owner:bound?owner:null}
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
 catch(e){if(e.code!=='EEXIST')throw e}
 return resolveFridayCardLifecycle(root,episode)
}
const strings = v => typeof v==='string'?[v]:v && typeof v==='object'?Object.values(v).flatMap(strings):[]
export function researchCardPopulation(root,episode,role) {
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
 return {role,rels,scope:path.posix.dirname(fixed.source_html),html:fixed.source_html,descriptor:fixed}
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
 return {...population,imageFiles:filter(population.imageFiles),htmlFiles:filter(population.htmlFiles)}
}
