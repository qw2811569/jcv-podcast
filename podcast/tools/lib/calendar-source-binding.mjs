import fs from 'node:fs'
import path from 'node:path'
import { createHash, randomUUID } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { loadResearchMainlinePolicyLineage, assertResearchMainlinePolicyRefIsEffective } from './research-mainline-lineage.mjs'

export const CALENDAR_SOURCE_PROFILE = 'TWSE_CALENDAR_YEAR_VIEW_KNOWN_EXCEPTIONS/v1'
export const CALENDAR_BINDING_CONTRACT = 'episode-calendar-source-binding/v1'
const SHA = /^[a-f0-9]{64}$/u
const G_KEYS = ['contract','profile','scope','source_as_of','exception_inventory','annual_ref','exceptions']
const B_KEYS = ['contract','source_profile','view_ref','episode','registry_ref','registry_air_date','selection_date','purpose','required_calendar_range','policy_ref','authority_refs','source_cutoff_at','bound_at','previous_binding_ref']
const D_KEYS = ['issuer','market','source_type','id','url','affected_date','scope','published','retrieved_at','raw_ref','text_ref','retrieval','extraction','import_ref','adoption_ref']
const PROFILE_REF = { path: 'review/system-completion-2026-10-24/C02-S2-forward-profile-clarification/clarification.md', bytes: 12174, sha256: 'c3fcc131d2e70ebf5d754e657e0a56e4d68931559ae11fb16795bbc3ff5211bf' }
const INPUT_NAMES = ['annual','twse_raw','twse_text','tpex_raw','tpex_text']

export class CalendarSourceBindingError extends Error {
  constructor(code, message) { super(message); this.name = 'CalendarSourceBindingError'; this.code = code; this.critical = true }
}
const fail = (code, message) => { throw new CalendarSourceBindingError(code, message) }
const sha = raw => createHash('sha256').update(raw).digest('hex')
const canonical = value => Buffer.from(`${JSON.stringify(sort(value), null, 2)}\n`)
function sort(value) {
  if (Array.isArray(value)) return value.map(sort)
  if (!value || typeof value !== 'object') return value
  return Object.fromEntries(Object.keys(value).sort().map(key => [key, sort(value[key])]))
}
const exact = (value, keys, label) => {
  if (!value || typeof value !== 'object' || Array.isArray(value) || !isDeepStrictEqual(Object.keys(value).sort(), [...keys].sort())) fail('SCHEMA_INVALID', `${label} keys are not closed`)
}
function safe(root, rel, label = 'path') {
  if (typeof rel !== 'string' || !rel || path.isAbsolute(rel) || rel.includes('\\') || rel.split('/').includes('..')) fail('PATH_INVALID', `${label} must be a root-relative POSIX path`)
  const target = path.resolve(root, rel)
  if (target !== root && !target.startsWith(`${root}${path.sep}`)) fail('PATH_INVALID', `${label} escaped root`)
  let current = root
  for (const part of rel.split('/')) { current = path.join(current, part); if (fs.existsSync(current) && fs.lstatSync(current).isSymbolicLink()) fail('PATH_INVALID', `${label} contains a symlink`) }
  return target
}
function readRef(root, ref, label, { json = false } = {}) {
  exact(ref, ['path','bytes','sha256'], label)
  if (!Number.isSafeInteger(ref.bytes) || ref.bytes < 0 || !SHA.test(ref.sha256)) fail('REF_INVALID', `${label} triple is invalid`)
  const file = safe(root, ref.path, label)
  let raw
  try { const stat = fs.lstatSync(file); if (!stat.isFile() || stat.isSymbolicLink()) fail('REF_INVALID', `${label} is not a regular file`); raw = fs.readFileSync(file) }
  catch (error) { if (error instanceof CalendarSourceBindingError) throw error; fail('REF_MISSING', `${label} is missing: ${ref.path}`) }
  if (raw.length !== ref.bytes || sha(raw) !== ref.sha256) fail('REF_DRIFT', `${label} does not match its caller-provided bytes and SHA`)
  if (!json) return raw
  try { return { raw, value: JSON.parse(raw) } } catch { fail('JSON_INVALID', `${label} is not JSON`) }
}
function micros(value, label) {
  const match = /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d):(\d\d)(?:\.(\d{1,6}))?([+-])(\d\d):(\d\d)$/u.exec(value)
  if (!match) fail('TIME_INVALID', `${label} must be an offset-aware timestamp with at most six fractional digits`)
  const [,y,m,d,h,mi,s,f='',sign,oh,om] = match
  const base = Date.UTC(+y,+m-1,+d,+h,+mi,+s)
  if (!Number.isFinite(base)) fail('TIME_INVALID', `${label} is invalid`)
  const offset = (+oh * 60 + +om) * 60_000 * (sign === '+' ? 1 : -1)
  return BigInt(base - offset) * 1000n + BigInt(f.padEnd(6,'0'))
}
function refFor(rel, raw) { return { path: rel, bytes: raw.length, sha256: sha(raw) } }
function writeCreate(root, rel, raw) {
  const file = safe(root, rel)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  try { fs.writeFileSync(file, raw, { flag: 'wx' }) }
  catch (error) { if (error.code !== 'EEXIST') throw error; if (!fs.readFileSync(file).equals(raw)) fail('CREATE_ONLY_CONFLICT', `${rel} already contains different bytes`) }
  return refFor(rel, raw)
}
function withLock(root, effect) {
  const rel = 'data/calendar-source-bundles.lock'; const lock = safe(root, rel)
  fs.mkdirSync(path.dirname(lock), { recursive: true })
  let fd
  try { fd = fs.openSync(lock, 'wx'); fs.writeFileSync(fd, `${process.pid}\n`); return effect() }
  catch (error) { if (error.code === 'EEXIST') fail('BUSY', 'calendar source binding lock is busy'); throw error }
  finally { if (fd !== undefined) { fs.closeSync(fd); fs.unlinkSync(lock) } }
}
function validateRequest(request) {
  exact(request, ['contract','episode','selection_date','purpose','required_calendar_range','source_cutoff_at','inputs','retrieval_ref','extraction_ref','policy_ref','authority_refs'], 'request')
  if (request.contract !== 'calendar-source-binding-request/v1' || !/^ep\d+$/u.test(request.episode)) fail('REQUEST_INVALID','request identity is invalid')
  if (!['FORWARD_ISSUANCE','RECORDING_KNOWN_FACTS'].includes(request.purpose)) fail('REQUEST_INVALID','purpose is invalid')
  exact(request.required_calendar_range,['from','through'],'required_calendar_range')
  if (request.required_calendar_range.from > '2026-11-02' || request.required_calendar_range.through < '2026-11-06') fail('REQUEST_INVALID','required range must cover 2026-11-02 through 2026-11-06')
  exact(request.inputs, INPUT_NAMES, 'inputs')
  if (!Array.isArray(request.authority_refs) || request.authority_refs.length !== 2) fail('REQUEST_INVALID','two authority refs are required')
  return request
}
function validateRegistry(root, episode, selectionDate, requireActive) {
  const rel = 'episode-registry.json'; const raw = fs.readFileSync(safe(root,rel)); const registry = JSON.parse(raw)
  const row = registry.episodes?.[episode]
  if (!row || row.air_date !== selectionDate || row.slot_type !== 'fri' || row.weekday !== 'fri') fail('REGISTRY_INVALID',`${episode} is not the fixed Friday identity`)
  if (requireActive && registry.active_episode !== episode) fail('REGISTRY_INVALID',`${episode} is not active`)
  return { raw, row, ref: refFor(rel,raw) }
}
function validateSources(root, request, importedAt, adoptedAt) {
  const loaded = Object.fromEntries(INPUT_NAMES.map(name => [name, readRef(root,request.inputs[name],`inputs.${name}`, { json: name === 'annual' || name === 'tpex_raw' })]))
  const annual = loaded.annual.value
  const rows = annual.data ?? annual
  const serialized = JSON.stringify(rows)
  if (!serialized.includes('1151026') || serialized.includes('1151023')) fail('SOURCE_INVALID','annual calendar content does not have the required known coverage')
  const tpexContent = loaded.tpex_raw.value?.data?.content
  if (typeof tpexContent !== 'string' || !Buffer.from(tpexContent).equals(readRef(root,request.inputs.tpex_text,'inputs.tpex_text'))) fail('SOURCE_INVALID','TPEx raw data.content does not exactly produce the pinned text')
  const receipt = readRef(root,request.retrieval_ref,'retrieval_ref',{json:true}).value
  const audit = readRef(root,request.extraction_ref,'extraction_ref',{json:true}).value
  const descriptors = [
    sourceDescriptor('twse',request,receipt,audit,importedAt,adoptedAt),
    sourceDescriptor('tpex',request,receipt,audit,importedAt,adoptedAt),
  ]
  return { loaded, descriptors }
}
function sourceDescriptor(market, request, receipt, audit, importedAt, adoptedAt) {
  const twse = market === 'twse'
  const expected = twse ? { issuer:'Taiwan Stock Exchange', source_type:'TWSE_CLOSURE_PDF', id:'8a8216d6a0fa351b01a1638507a10203', url:'https://www.twse.com.tw/staticFiles/news/news/tsecnews/8a8216d6a0fa351b01a1638507940202.pdf', retrieved_at:'2026-10-24T01:55:00.844667+00:00', raw:'twse_raw', text:'twse_text', record_id:'twse_pdf', method:'PDF.js extraction reused from pinned audit' }
    : { issuer:'Taipei Exchange', source_type:'TPEX_CLOSURE_JSON', id:'23117', url:'https://www.tpex.org.tw/www/zh-tw/news/detail?id=23117', retrieved_at:'2026-10-24T01:54:05.494118+00:00', raw:'tpex_raw', text:'tpex_text', record_id:'tpex_detail', method:'UTF8 JSON data.content' }
  const records = receipt.markets
  const hits = Array.isArray(records) ? records.filter(row => row.market === market) : []
  if (hits.length !== 1) fail('RECEIPT_INVALID',`retrieval receipt must uniquely identify ${market}`)
  const hit = hits[0]
  const rawRef = request.inputs[expected.raw]
  if (hit.url !== expected.url || hit.status !== 200 || hit.bytes !== rawRef.bytes || hit.sha256 !== rawRef.sha256 || hit.freshRetrievedAt !== expected.retrieved_at) fail('RECEIPT_INVALID',`${market} retrieval receipt metadata drifted`)
  const auditText = JSON.stringify(audit)
  if (!auditText.includes(expected.record_id) || !auditText.includes(rawRef.sha256) || (twse && !auditText.includes(request.inputs[expected.text].sha256))) fail('EXTRACTION_INVALID',`${market} extraction audit does not bind the original extraction`) 
  const descriptor = { issuer:expected.issuer, market, source_type:expected.source_type, id:expected.id, url:expected.url, affected_date:'2026-10-23', scope:'FULL_DAY', published:{date:'2026-10-22',at:null,precision:'date'}, retrieved_at:expected.retrieved_at, raw_ref:rawRef, text_ref:request.inputs[expected.text], retrieval:{ref:request.retrieval_ref,market}, extraction:{ref:request.extraction_ref,record_id:expected.record_id,method:expected.method}, import_ref:null, adoption_ref:null }
  exact(descriptor,D_KEYS,'descriptor')
  if (micros(descriptor.retrieved_at,'retrieved_at') > micros(importedAt,'imported_at') || micros(importedAt,'imported_at') > micros(adoptedAt,'adopted_at')) fail('TIME_ORDER_INVALID','retrieval/import/adoption chronology is invalid')
  return descriptor
}
function policyCensus(root, request) {
  readRef(root,request.policy_ref,'policy_ref')
  request.authority_refs.forEach((ref,i)=>readRef(root,ref,`authority_refs[${i}]`))
  const policy = JSON.parse(fs.readFileSync(safe(root,request.policy_ref.path)))
  const activeRef = { path:request.policy_ref.path, version:policy.policy_version, sha256:request.policy_ref.sha256 }
  const lineage = loadResearchMainlinePolicyLineage({podcastDir:root,activeRef})
  const effective = assertResearchMainlinePolicyRefIsEffective(lineage,{episode:request.episode,selection_date:request.selection_date,policyRef:activeRef,label:'binding.policy_ref'})
  if (effective.policy.policy_version !== 'research-mainline-shadow-v3') fail('POLICY_INVALID','original effective policy must be v3')
  const actual = lineage.filter(x=>x.authority).map(x=>x.policy.revision.authority_ref)
  for (const ref of request.authority_refs) if (!actual.some(item=>item.path===ref.path && item.sha256===ref.sha256)) fail('POLICY_INVALID','authority ref is not in the effective lineage')
}
function pathsFor(episode) { const base=`data/calendar-source-bindings/${episode}`; return {base,import:`${base}/normal-import.json`,adoption:`${base}/profile-adoption.json`,registry:`${base}/registry-snapshot.json`,view:`${base}/year-view.json`,binding:`${base}/binding.json`,intent:`${base}/intent.json`,pin:`${base}/pin.json`} }
function fresh(root, bindingRef, expectedEpisode = null) {
  const binding = readRef(root,bindingRef,'binding_ref',{json:true}).value; exact(binding,B_KEYS,'Binding')
  if (binding.contract !== CALENDAR_BINDING_CONTRACT || (expectedEpisode && binding.episode !== expectedEpisode)) fail('BINDING_INVALID','binding identity is invalid')
  const p=pathsFor(binding.episode); const intent=readRef(root,refForExisting(root,p.intent),'intent',{json:true}).value
  const pin=readRef(root,refForExisting(root,p.pin),'pin',{json:true}).value
  if (pin.binding_ref.sha256!==bindingRef.sha256 || intent.binding_ref.sha256!==bindingRef.sha256) fail('PIN_INVALID','pin or intent does not identify binding')
  const view=readRef(root,binding.view_ref,'view_ref',{json:true}).value; exact(view,G_KEYS,'YearView')
  if (view.contract!=='closure-bundle/v3'||view.profile!==CALENDAR_SOURCE_PROFILE||binding.source_profile!==CALENDAR_SOURCE_PROFILE) fail('PROFILE_INVALID','view profile is invalid')
  readRef(root,view.annual_ref,'annual_ref')
  for (const exception of view.exceptions) for (const descriptor of exception.sources) { exact(descriptor,D_KEYS,'descriptor'); readRef(root,descriptor.raw_ref,'raw_ref'); readRef(root,descriptor.text_ref,'text_ref'); readRef(root,descriptor.retrieval.ref,'retrieval.ref'); readRef(root,descriptor.extraction.ref,'extraction.ref'); readRef(root,descriptor.import_ref,'import_ref'); readRef(root,descriptor.adoption_ref,'adoption_ref') }
  readRef(root,binding.registry_ref,'registry_ref'); validateRegistry(root,binding.episode,binding.registry_air_date,false)
  readRef(root,binding.policy_ref,'policy_ref'); binding.authority_refs.forEach((ref,i)=>readRef(root,ref,`authority_refs[${i}]`))
  if (binding.view_ref.sha256!==pin.view_generation) fail('PIN_INVALID','view generation mismatch')
  return {binding,view,pin,intent}
}
function refForExisting(root,rel) { let raw; try { raw=fs.readFileSync(safe(root,rel)) } catch { fail('BOUND_ARTIFACT_MISSING',`${rel} is missing from an owned binding`) }; return refFor(rel,raw) }

export function readCalendarSourceBinding({podcastDir,bindingRef,episode,requiredRange=null}) {
  const root=fs.realpathSync(podcastDir); const result=fresh(root,bindingRef,episode)
  if (requiredRange && (requiredRange.from<result.binding.required_calendar_range.from || requiredRange.through>result.binding.required_calendar_range.through)) fail('RANGE_INVALID','caller range is outside binding range')
  return Object.freeze({profile:CALENDAR_SOURCE_PROFILE,binding_ref:{...bindingRef},view_generation:result.binding.view_ref.sha256,applied_exceptions:result.view.exceptions.filter(x=>requiredRange && x.date>=requiredRange.from&&x.date<=requiredRange.through)})
}

export function prepareCalendarSourceBinding({podcastDir,requestPath,expectedSha256,write=false,clock=()=>new Date()}) {
  const root=fs.realpathSync(podcastDir)
  if (!SHA.test(expectedSha256)) fail('REQUEST_INVALID','expected request SHA is invalid')
  const requestRaw=fs.readFileSync(safe(root,requestPath,'requestPath')); if(sha(requestRaw)!==expectedSha256) fail('REQUEST_DRIFT','request manifest SHA differs')
  const request=validateRequest(JSON.parse(requestRaw)); const p=pathsFor(request.episode)
  const registry=validateRegistry(root,request.episode,request.selection_date,true); policyCensus(root,request)
  const existing=fs.existsSync(safe(root,p.intent))
  if(existing){ if(!fs.existsSync(safe(root,p.pin))) fail('BOUND_ARTIFACT_MISSING','owned intent exists but PIN is missing'); const intent=JSON.parse(fs.readFileSync(safe(root,p.intent))); if(intent.request_sha256!==expectedSha256) fail('REBIND_UNSUPPORTED','different intent/rebinding is unsupported'); const reread=fresh(root,intent.binding_ref,request.episode); return {status:'READY',descriptor:{profile:CALENDAR_SOURCE_PROFILE,binding_ref:intent.binding_ref,view_generation:reread.binding.view_ref.sha256},reused:true,bound_at:reread.binding.bound_at} }
  const now=clock().toISOString().replace('Z','+00:00'); if(micros(now,'now')>micros(request.source_cutoff_at,'source_cutoff_at')) fail('CUTOFF_EXCEEDED','normal binding time is after source cutoff')
  validateSources(root,request,now,now)
  if(!write) return {status:'IMPORT_REQUIRED',episode:request.episode,request_sha256:expectedSha256}
  return withLock(root,()=>{
    validateRegistry(root,request.episode,request.selection_date,true); policyCensus(root,request)
    const {descriptors}=validateSources(root,request,now,now)
    readRef(root,PROFILE_REF,'profile_contract_ref')
    const census=Object.fromEntries(INPUT_NAMES.map(name=>[name,request.inputs[name]]))
    const importValue={contract:'calendar-source-normal-import/v1',entry:'NORMAL_SOURCE_ONLY',inputs:census,retrieval_ref:request.retrieval_ref,extraction_ref:request.extraction_ref,imported_at:now}
    const importRef=writeCreate(root,p.import,canonical(importValue))
    const adoptionValue={contract:'calendar-source-profile-adoption/v1',entry:'NORMAL_ENGINEERING_ADOPTION',profile:CALENDAR_SOURCE_PROFILE,profile_contract_ref:PROFILE_REF,import_ref:importRef,inputs:census,adopted_at:now}
    const adoptionRef=writeCreate(root,p.adoption,canonical(adoptionValue))
    descriptors.forEach(d=>{d.import_ref=importRef;d.adoption_ref=adoptionRef})
    const view={contract:'closure-bundle/v3',profile:CALENDAR_SOURCE_PROFILE,scope:{market:'TWSE',calendar_year:2026,from:'2026-01-01',through:'2026-12-31'},source_as_of:'2026-10-24T01:58:52.525577+00:00',exception_inventory:'EXPLICIT_KNOWN_FACTS_NOT_FUTURE_COMPLETENESS',annual_ref:request.inputs.annual,exceptions:[{date:'2026-10-23',closure:'FULL_DAY',sources:descriptors}]}; exact(view,G_KEYS,'YearView')
    const viewRef=writeCreate(root,p.view,canonical(view)); const registryRef=writeCreate(root,p.registry,registry.raw)
    const binding={contract:CALENDAR_BINDING_CONTRACT,source_profile:CALENDAR_SOURCE_PROFILE,view_ref:viewRef,episode:request.episode,registry_ref:registryRef,registry_air_date:request.selection_date,selection_date:request.selection_date,purpose:request.purpose,required_calendar_range:request.required_calendar_range,policy_ref:request.policy_ref,authority_refs:request.authority_refs,source_cutoff_at:request.source_cutoff_at,bound_at:now,previous_binding_ref:null}; exact(binding,B_KEYS,'Binding')
    const bindingRef=writeCreate(root,p.binding,canonical(binding)); const intent={contract:'calendar-source-binding-intent/v1',episode:request.episode,request_path:requestPath,request_sha256:expectedSha256,binding_ref:bindingRef}; const pin={contract:'calendar-source-binding-pin/v1',episode:request.episode,binding_ref:bindingRef,view_generation:viewRef.sha256}
    writeCreate(root,p.intent,canonical(intent)); writeCreate(root,p.pin,canonical(pin)); fresh(root,bindingRef,request.episode)
    return {status:'WRITTEN',descriptor:{profile:CALENDAR_SOURCE_PROFILE,binding_ref:bindingRef,view_generation:viewRef.sha256},reused:false,bound_at:now}
  })
}
