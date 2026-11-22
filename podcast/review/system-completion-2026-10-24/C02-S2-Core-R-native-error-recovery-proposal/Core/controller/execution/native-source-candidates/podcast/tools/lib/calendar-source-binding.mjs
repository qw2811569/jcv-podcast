import fs from 'node:fs'
import path from 'node:path'
import { createHash, randomUUID } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { loadResearchMainlinePolicyLineage, assertResearchMainlinePolicyRefIsEffective } from './research-mainline-lineage.mjs'
import { parseResearchMainlineTradingCalendar } from './research-mainline-strategy.mjs'

export const CALENDAR_SOURCE_PROFILE = 'TWSE_CALENDAR_YEAR_VIEW_KNOWN_EXCEPTIONS/v1'
export const CALENDAR_BINDING_CONTRACT = 'episode-calendar-source-binding/v1'
const SHA = /^[a-f0-9]{64}$/u
const G_KEYS = ['contract','profile','scope','source_as_of','exception_inventory','annual_ref','exceptions']
const B_KEYS = ['contract','source_profile','view_ref','episode','registry_ref','registry_air_date','selection_date','purpose','required_calendar_range','policy_ref','authority_refs','source_cutoff_at','bound_at','previous_binding_ref']
const D_KEYS = ['issuer','market','source_type','id','url','affected_date','scope','published','retrieved_at','raw_ref','text_ref','retrieval','extraction','import_ref','adoption_ref']
const PROFILE_REF = { path: 'review/system-completion-2026-10-24/C02-S2-forward-profile-clarification/clarification.md', bytes: 12174, sha256: 'c3fcc131d2e70ebf5d754e657e0a56e4d68931559ae11fb16795bbc3ff5211bf' }
const INPUT_NAMES = ['annual','twse_raw','twse_text','tpex_raw','tpex_text']
const ADMITTED_INPUTS = { annual:[3774,'7644c1a8af784c09f54670fd7413f536b13eb76c54d658058e8873d1aee32117'], twse_raw:[113085,'07cdb8663b36ad6a89f4568fd653f6bdb8c2699af60781187c1d8e77279cbd5f'], twse_text:[363,'7aa1cf01b845b86910d4e391e50578bf5871250261263ea97f037951d2f453f7'], tpex_raw:[703,'5f4f06dbe27a1bf5c4cf8731dda35ad29e15a1338e8cf3e23cef15f53d0bc220'], tpex_text:[470,'9132ff20a8aa5690bd748931976f2612af83ee70ad91dc912e255fed16971aa1'] }
const HANDLE_PROVENANCE = new WeakMap()
const IMPORT_KEYS = ['contract','entry','inputs','retrieval_ref','extraction_ref','imported_at']
const ADOPTION_KEYS = ['contract','entry','profile','profile_contract_ref','import_ref','inputs','adopted_at']
const INTENT_KEYS = ['contract','episode','request_path','request_sha256','binding_ref']
const PIN_KEYS = ['contract','episode','binding_ref','view_generation']

export class CalendarSourceBindingError extends Error {
  constructor(code, message, options = {}) { super(message, options); this.name = 'CalendarSourceBindingError'; this.code = code; this.critical = true }
}
const fail = (code, message, cause) => { throw new CalendarSourceBindingError(code, message, cause === undefined ? {} : { cause }) }
function boundary(code, effect) { try { return effect() } catch (error) { if (error instanceof CalendarSourceBindingError) throw error; fail(code, error?.message || String(error), error) } }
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
  catch (error) { if (error instanceof CalendarSourceBindingError) throw error; fail('REF_MISSING', `${label} is missing: ${ref.path}`, error) }
  if (raw.length !== ref.bytes || sha(raw) !== ref.sha256) fail('REF_DRIFT', `${label} does not match its caller-provided bytes and SHA`)
  if (!json) return raw
  try { return { raw, value: JSON.parse(raw) } } catch (error) { fail('JSON_INVALID', `${label} is not JSON`, error) }
}
function micros(value, label) {
  const match = /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d):(\d\d)(?:\.(\d{1,6}))?([+-])(\d\d):(\d\d)$/u.exec(value)
  if (!match) fail('TIME_INVALID', `${label} must be an offset-aware timestamp with at most six fractional digits`)
  const [,y,m,d,h,mi,s,f='',sign,oh,om] = match
  if (+m < 1 || +m > 12 || +d < 1 || +h > 23 || +mi > 59 || +s > 59 || +oh > 23 || +om > 59) fail('TIME_INVALID', `${label} is invalid`)
  const base = Date.UTC(+y,+m-1,+d,+h,+mi,+s)
  const check = new Date(base)
  if (!Number.isFinite(base) || check.getUTCFullYear() !== +y || check.getUTCMonth() !== +m-1 || check.getUTCDate() !== +d) fail('TIME_INVALID', `${label} is invalid`)
  const offset = (+oh * 60 + +om) * 60_000 * (sign === '+' ? 1 : -1)
  return BigInt(base - offset) * 1000n + BigInt(f.padEnd(6,'0'))
}
function date(value,label) {
  const m=/^(\d{4})-(\d\d)-(\d\d)$/u.exec(value)
  if(!m) fail('DATE_INVALID',`${label} must be YYYY-MM-DD`)
  const d=new Date(`${value}T00:00:00Z`)
  if(!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==value) fail('DATE_INVALID',`${label} is not a real date`)
  return value
}
function sameRef(a,b,label) { exact(a,['path','bytes','sha256'],label); exact(b,['path','bytes','sha256'],label); if(!isDeepStrictEqual(a,b)) fail('LINKAGE_INVALID',`${label} triple does not match`) }
function deepFreeze(value) { if(value&&typeof value==='object'&&!Object.isFrozen(value)){Object.freeze(value);for(const child of Object.values(value))deepFreeze(child)}return value }
function range(value,label){exact(value,['from','through'],label);date(value.from,`${label}.from`);date(value.through,`${label}.through`);if(value.from>value.through)fail('RANGE_INVALID',`${label} is reversed`);return value}
function refFor(rel, raw) { return { path: rel, bytes: raw.length, sha256: sha(raw) } }
function writeCreate(root, rel, raw) {
  const file = safe(root, rel)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  try { fs.writeFileSync(file, raw, { flag: 'wx' }) }
  catch (error) { if (error.code !== 'EEXIST') throw error; if (!fs.readFileSync(file).equals(raw)) fail('CREATE_ONLY_CONFLICT', `${rel} already contains different bytes`) }
  return refFor(rel, raw)
}
function withLock(root, effect) {
  const rel = 'data/calendar-source-bundles.lock'; let lock
  try { lock = safe(root, rel); fs.mkdirSync(path.dirname(lock), { recursive: true }) }
  catch (error) { if (error instanceof CalendarSourceBindingError) throw error; fail('LOCK_INVALID', 'calendar source binding lock could not be prepared', error) }
  let fd
  try { fd = fs.openSync(lock, 'wx') }
  catch (error) { if (error.code === 'EEXIST') fail('BUSY', 'calendar source binding lock is busy', error); fail('LOCK_INVALID', 'calendar source binding lock could not be acquired', error) }
  let value, primary, cleanup
  try { fs.writeFileSync(fd, `${process.pid}\n`) }
  catch (error) { primary = error instanceof CalendarSourceBindingError ? error : new CalendarSourceBindingError('LOCK_INVALID', 'calendar source binding lock metadata could not be written', { cause: error }) }
  if (!primary) { try { value = effect() } catch (error) { primary = error } }
  try { fs.closeSync(fd) } catch (error) { cleanup = error }
  try { fs.unlinkSync(lock) } catch (error) { cleanup ??= error }
  if (primary) throw primary
  if (cleanup) fail('LOCK_INVALID', 'calendar source binding lock could not be released', cleanup)
  return value
}
function validateRequest(request) {
  exact(request, ['contract','episode','selection_date','purpose','required_calendar_range','source_cutoff_at','inputs','retrieval_ref','extraction_ref','policy_ref','authority_refs'], 'request')
  if (request.contract !== 'calendar-source-binding-request/v1' || !/^ep\d+$/u.test(request.episode)) fail('REQUEST_INVALID','request identity is invalid')
  if (!['FORWARD_ISSUANCE','RECORDING_KNOWN_FACTS'].includes(request.purpose)) fail('REQUEST_INVALID','purpose is invalid')
  date(request.selection_date,'selection_date'); range(request.required_calendar_range,'required_calendar_range'); micros(request.source_cutoff_at,'source_cutoff_at')
  const selected = new Date(`${request.selection_date}T00:00:00Z`)
  if (selected.getUTCDay() !== 5) fail('DATE_INVALID','selection_date must be an actual Friday')
  const monday = new Date(selected); monday.setUTCDate(monday.getUTCDate()-4)
  const end = new Date(selected); end.setUTCDate(end.getUTCDate()+(request.purpose==='FORWARD_ISSUANCE'?7:0))
  const needed={from:monday.toISOString().slice(0,10),through:end.toISOString().slice(0,10)}
  if(request.required_calendar_range.from>needed.from||request.required_calendar_range.through<needed.through)fail('REQUEST_INVALID',`${request.purpose} range does not cover its selected-week requirement`)
  exact(request.inputs, INPUT_NAMES, 'inputs')
  if (!Array.isArray(request.authority_refs) || request.authority_refs.length !== 2) fail('REQUEST_INVALID','two authority refs are required')
  return request
}
function validateRegistry(root, episode, selectionDate, requireActive) {
  const rel = 'episode-registry.json'; const raw = boundary('REGISTRY_INVALID',()=>fs.readFileSync(safe(root,rel))); const registry = boundary('REGISTRY_INVALID',()=>JSON.parse(raw))
  const row = registry.episodes?.[episode]
  if (!row || `ep${row.episode}`!==episode || row.air_date !== selectionDate || row.slot_type !== 'fri' || row.weekday !== 'fri' || new Date(`${date(row.air_date,'registry.air_date')}T00:00:00Z`).getUTCDay()!==5) fail('REGISTRY_INVALID',`${episode} is not the fixed Friday identity`)
  if (requireActive && registry.active_episode !== episode) fail('REGISTRY_INVALID',`${episode} is not active`)
  return { raw, row, ref: refFor(rel,raw) }
}
function assertAdmittedInputs(root, request) {
  // Admission is deliberately a byte-only gate.  Parsing before every input has
  // crossed this gate lets malformed JSON hide a more fundamental provenance
  // failure behind JSON_INVALID.
  const loaded = Object.fromEntries(INPUT_NAMES.map(name => [name, readRef(root,request.inputs[name],`inputs.${name}`)]))
  for(const name of INPUT_NAMES){const [bytes,digest]=ADMITTED_INPUTS[name],raw=loaded[name];if(raw.length!==bytes||sha(raw)!==digest)fail('SOURCE_ADMISSION_INVALID',`inputs.${name} is not the independently admitted content`)}
  return loaded
}
function validateSources(root, request, importedAt, adoptedAt) {
  const loaded = assertAdmittedInputs(root,request)
  const annual = boundary('ANNUAL_INVALID',()=>parseResearchMainlineTradingCalendar(loaded.annual))
  if (annual.year !== 2026 || !annual.closed_dates.includes('2026-10-26') || annual.closed_dates.includes('2026-10-23')) fail('SOURCE_INVALID','annual calendar does not have the pinned 2026 coverage')
  const tpex = boundary('JSON_INVALID',()=>JSON.parse(loaded.tpex_raw))
  const tpexContent = tpex?.data?.content
  if (typeof tpexContent !== 'string' || !Buffer.from(tpexContent).equals(readRef(root,request.inputs.tpex_text,'inputs.tpex_text'))) fail('SOURCE_INVALID','TPEx raw data.content does not exactly produce the pinned text')
  const receipt = readRef(root,request.retrieval_ref,'retrieval_ref',{json:true}).value
  const audit = readRef(root,request.extraction_ref,'extraction_ref',{json:true}).value
  const descriptors = [
    sourceDescriptor(root,'twse',request,receipt,audit,importedAt,adoptedAt),
    sourceDescriptor(root,'tpex',request,receipt,audit,importedAt,adoptedAt),
  ]
  return { loaded, descriptors, annual }
}
function sourceDescriptor(root, market, request, receipt, audit, importedAt, adoptedAt) {
  const twse = market === 'twse'
  const expected = twse ? { issuer:'Taiwan Stock Exchange', source_type:'TWSE_CLOSURE_PDF', id:'8a8216d6a0fa351b01a1638507a10203', url:'https://www.twse.com.tw/staticFiles/news/news/tsecnews/8a8216d6a0fa351b01a1638507940202.pdf', retrieved_at:'2026-10-24T01:55:00.844667+00:00', raw:'twse_raw', text:'twse_text', record_id:'twse_pdf', method:'PDF.js extraction reused from pinned audit' }
    : { issuer:'Taipei Exchange', source_type:'TPEX_CLOSURE_JSON', id:'23117', url:'https://www.tpex.org.tw/www/zh-tw/news/detail?id=23117', retrieved_at:'2026-10-24T01:54:05.494118+00:00', raw:'tpex_raw', text:'tpex_text', record_id:'tpex_detail', method:'UTF8 JSON data.content' }
  const records = receipt.markets
  const hits = Array.isArray(records) ? records.filter(row => row.market === market) : []
  if (hits.length !== 1) fail('RECEIPT_INVALID',`retrieval receipt must uniquely identify ${market}`)
  const hit = hits[0]
  const rawRef = request.inputs[expected.raw]
  if (hit.url !== expected.url || hit.status !== 200 || hit.bytes !== rawRef.bytes || hit.sha256 !== rawRef.sha256 || hit.freshRetrievedAt !== expected.retrieved_at) fail('RECEIPT_INVALID',`${market} retrieval receipt metadata drifted`)
  const original = Array.isArray(audit.originals) ? audit.originals.filter(row=>row.id===expected.record_id) : []
  if(original.length!==1 || original[0].url!==expected.url || original[0].body_sha256!==rawRef.sha256 || original[0].body_bytes!==rawRef.bytes) fail('EXTRACTION_INVALID',`${market} extraction audit record is not exact`)
  if(twse) { const x=audit.twse_pdf_extraction; if(x?.raw_pdf_sha256!==rawRef.sha256||x?.text_sha256!==request.inputs.twse_text.sha256||x?.text_bytes_utf8!==request.inputs.twse_text.bytes||x?.method!=='TPEx official PDF.js embedded-text extraction over exact TWSE raw PDF bytes; no OCR') fail('EXTRACTION_INVALID','TWSE raw-to-text extraction is not exact') }
  else { let decoded; try{decoded=Buffer.from(JSON.parse(loadedRaw(root,rawRef)).data.content)}catch{fail('EXTRACTION_INVALID','TPEx raw content is invalid')} if(!decoded.equals(readRef(root,request.inputs.tpex_text,'inputs.tpex_text')))fail('EXTRACTION_INVALID','TPEx raw-to-text extraction is not exact') }
  const descriptor = { issuer:expected.issuer, market, source_type:expected.source_type, id:expected.id, url:expected.url, affected_date:'2026-10-23', scope:'FULL_DAY', published:{date:'2026-10-22',at:null,precision:'date'}, retrieved_at:expected.retrieved_at, raw_ref:rawRef, text_ref:request.inputs[expected.text], retrieval:{ref:request.retrieval_ref,market}, extraction:{ref:request.extraction_ref,record_id:expected.record_id,method:expected.method}, import_ref:null, adoption_ref:null }
  exact(descriptor,D_KEYS,'descriptor')
  if (micros(descriptor.retrieved_at,'retrieved_at') > micros(importedAt,'imported_at') || micros(importedAt,'imported_at') > micros(adoptedAt,'adopted_at')) fail('TIME_ORDER_INVALID','retrieval/import/adoption chronology is invalid')
  return descriptor
}
function loadedRaw(root,ref){return readRef(root,ref,'raw_ref').toString('utf8')}
function policyCensus(root, request) {
  readRef(root,request.policy_ref,'policy_ref')
  const authorities = request.authority_refs.map((ref,i)=>({ ref, raw:readRef(root,ref,`authority_refs[${i}]`) }))
  const policy = readRef(root,request.policy_ref,'policy_ref',{json:true}).value
  const activeRef = { path:request.policy_ref.path, version:policy.policy_version, sha256:request.policy_ref.sha256 }
  const lineage = boundary('POLICY_INVALID',()=>loadResearchMainlinePolicyLineage({podcastDir:root,activeRef}))
  const effective = boundary('POLICY_INVALID',()=>assertResearchMainlinePolicyRefIsEffective(lineage,{episode:request.episode,selection_date:request.selection_date,policyRef:activeRef,label:'binding.policy_ref'}))
  if (effective.policy.policy_version !== 'research-mainline-shadow-v3') fail('POLICY_INVALID','original effective policy must be v3')
  if(lineage.length!==3||lineage[0].policy.policy_version!=='research-mainline-shadow-v3'||lineage[1].policy.policy_version!=='research-mainline-shadow-v2'||lineage[2].policy.policy_version!=='research-mainline-shadow-v1')fail('POLICY_INVALID','policy lineage must be v3 -> v2 -> v1 BASE')
  const actual = lineage.filter(x=>x.authority).map(x=>x.policy.revision.authority_ref)
  for (const ref of request.authority_refs) if (!actual.some(item=>item.path===ref.path&&item.sha256===ref.sha256)) fail('POLICY_INVALID','authority ref triple is not the effective lineage')
  if(new Set(request.authority_refs.map(ref=>ref.path)).size!==actual.length)fail('POLICY_INVALID','authority census must be complete and unique')
  return { effective, lineage: lineage.map(item=>{const raw=boundary('POLICY_INVALID',()=>readRef(root,{path:item.ref.path,bytes:fs.statSync(safe(root,item.ref.path)).size,sha256:item.ref.sha256},'lineage.policy'));const authorityRef=item.authority?item.policy.revision.authority_ref:null;const verifiedAuthority=authorityRef?authorities.find(({ref})=>ref.path===authorityRef.path&&ref.sha256===authorityRef.sha256):null;if(authorityRef&&!verifiedAuthority)fail('POLICY_INVALID','lineage authority is not in the verified caller census');return {ref:{path:item.ref.path,bytes:raw.length,sha256:item.ref.sha256},version:item.policy.policy_version,policy:structuredClone(item.policy),authority_ref:verifiedAuthority?{path:verifiedAuthority.ref.path,bytes:verifiedAuthority.raw.length,sha256:verifiedAuthority.ref.sha256}:null,authority:item.authority?structuredClone(item.authority):null}}) }
}
function pathsFor(episode) { const base=`data/calendar-source-bindings/${episode}`; return {base,import:`${base}/normal-import.json`,adoption:`${base}/profile-adoption.json`,registry:`${base}/registry-snapshot.json`,view:`${base}/year-view.json`,binding:`${base}/binding.json`,intent:`${base}/intent.json`,pin:`${base}/pin.json`} }
function validateDescriptor(root,d,request,importRef,adoptionRef) {
  exact(d,D_KEYS,'descriptor')
  readRef(root,d.raw_ref,'descriptor.raw_ref'); readRef(root,d.text_ref,'descriptor.text_ref')
  const expected=sourceDescriptor(root,d.market,request,JSON.parse(readRef(root,request.retrieval_ref,'retrieval_ref').toString()),JSON.parse(readRef(root,request.extraction_ref,'extraction_ref').toString()),JSON.parse(readRef(root,importRef,'import_ref').toString()).imported_at,JSON.parse(readRef(root,adoptionRef,'adoption_ref').toString()).adopted_at)
  expected.import_ref=importRef; expected.adoption_ref=adoptionRef
  if(!isDeepStrictEqual(d,expected))fail('DESCRIPTOR_INVALID',`${d.market} descriptor semantic fields drifted`)
}
function fresh(root, bindingRef, expectedEpisode = null) {
  const binding = readRef(root,bindingRef,'binding_ref',{json:true}).value; exact(binding,B_KEYS,'Binding')
  if (binding.contract !== CALENDAR_BINDING_CONTRACT || !/^ep\d+$/u.test(binding.episode) || (expectedEpisode && binding.episode !== expectedEpisode)) fail('BINDING_INVALID','binding identity is invalid')
  const p=pathsFor(binding.episode); if(bindingRef.path!==p.binding||binding.view_ref?.path!==p.view||binding.registry_ref?.path!==p.registry)fail('PATH_INVALID','binding/view/registry must use fixed per-episode paths')
  if(binding.previous_binding_ref!==null)fail('REBIND_UNSUPPORTED','previous_binding_ref is unsupported'); const intent=readRef(root,refForExisting(root,p.intent),'intent',{json:true}).value; exact(intent,INTENT_KEYS,'intent')
  const pin=readRef(root,refForExisting(root,p.pin),'pin',{json:true}).value; exact(pin,PIN_KEYS,'pin')
  sameRef(pin.binding_ref,bindingRef,'pin.binding_ref');sameRef(intent.binding_ref,bindingRef,'intent.binding_ref')
  if(intent.contract!=='calendar-source-binding-intent/v1'||pin.contract!=='calendar-source-binding-pin/v1'||intent.episode!==binding.episode||pin.episode!==binding.episode)fail('PIN_INVALID','PIN/intent identity is invalid')
  if(intent.binding_ref.path!==p.binding||pin.binding_ref.path!==p.binding)fail('PATH_INVALID','PIN/intent binding path is not canonical')
  const requestRaw=boundary('REQUEST_INVALID',()=>readRef(root,{path:intent.request_path,bytes:fs.statSync(safe(root,intent.request_path)).size,sha256:intent.request_sha256},'intent.request'))
  const request=boundary('REQUEST_INVALID',()=>validateRequest(JSON.parse(requestRaw))); if(request.episode!==binding.episode)fail('LINKAGE_INVALID','request episode differs')
  const view=readRef(root,binding.view_ref,'view_ref',{json:true}).value; exact(view,G_KEYS,'YearView')
  if (view.contract!=='closure-bundle/v3'||view.profile!==CALENDAR_SOURCE_PROFILE||binding.source_profile!==CALENDAR_SOURCE_PROFILE||binding.purpose!==request.purpose) fail('PROFILE_INVALID','view/binding profile or purpose is invalid')
  if(!isDeepStrictEqual(view.scope,{market:'TWSE',calendar_year:2026,from:'2026-01-01',through:'2026-12-31'})||view.source_as_of!=='2026-10-24T01:58:52.525577+00:00'||view.exception_inventory!=='EXPLICIT_KNOWN_FACTS_NOT_FUTURE_COMPLETENESS')fail('VIEW_INVALID','YearView fixed scope/as-of/inventory drifted')
  sameRef(view.annual_ref,request.inputs.annual,'annual_ref'); const calendar=boundary('ANNUAL_INVALID',()=>parseResearchMainlineTradingCalendar(readRef(root,view.annual_ref,'annual_ref')));if(calendar.year!==view.scope.calendar_year)fail('VIEW_INVALID','annual year differs')
  if(!Array.isArray(view.exceptions)||view.exceptions.length!==1||view.exceptions[0].date!=='2026-10-23'||view.exceptions[0].closure!=='FULL_DAY'||!Array.isArray(view.exceptions[0].sources)||view.exceptions[0].sources.length!==2)fail('VIEW_INVALID','known exception inventory is invalid')
  const markets=view.exceptions[0].sources.map(x=>x.market).sort();if(!isDeepStrictEqual(markets,['tpex','twse']))fail('VIEW_INVALID','source market census must be exactly TWSE and TPEx')
  const importRef=view.exceptions[0].sources[0].import_ref, adoptionRef=view.exceptions[0].sources[0].adoption_ref
  if(importRef?.path!==p.import||adoptionRef?.path!==p.adoption)fail('PATH_INVALID','import/adoption paths are not canonical')
  const imp=readRef(root,importRef,'import_ref',{json:true}).value;exact(imp,IMPORT_KEYS,'import');if(imp.contract!=='calendar-source-normal-import/v1'||imp.entry!=='NORMAL_SOURCE_ONLY'||!isDeepStrictEqual(imp.inputs,request.inputs))fail('IMPORT_INVALID','normal import semantic fields drifted');sameRef(imp.retrieval_ref,request.retrieval_ref,'import.retrieval_ref');sameRef(imp.extraction_ref,request.extraction_ref,'import.extraction_ref')
  const adoption=readRef(root,adoptionRef,'adoption_ref',{json:true}).value;exact(adoption,ADOPTION_KEYS,'adoption');if(adoption.contract!=='calendar-source-profile-adoption/v1'||adoption.entry!=='NORMAL_ENGINEERING_ADOPTION'||adoption.profile!==CALENDAR_SOURCE_PROFILE||!isDeepStrictEqual(adoption.inputs,request.inputs))fail('ADOPTION_INVALID','profile adoption semantic fields drifted');sameRef(adoption.profile_contract_ref,PROFILE_REF,'profile_contract_ref');sameRef(adoption.import_ref,importRef,'adoption.import_ref');readRef(root,PROFILE_REF,'profile_contract_ref')
  assertAdmittedInputs(root,request)
  for(const d of view.exceptions[0].sources){sameRef(d.import_ref,importRef,'descriptor.import_ref');sameRef(d.adoption_ref,adoptionRef,'descriptor.adoption_ref');validateDescriptor(root,d,request,importRef,adoptionRef)}
  sameRef(binding.registry_ref,refForExisting(root,p.registry),'registry_ref'); const current=validateRegistry(root,binding.episode,binding.registry_air_date,false);const snapshot=boundary('REGISTRY_INVALID',()=>JSON.parse(readRef(root,binding.registry_ref,'registry_ref').toString()));const old=snapshot.episodes?.[binding.episode],identity=x=>x&&({episode:x.episode,air_date:x.air_date,slot_type:x.slot_type,weekday:x.weekday});if(!isDeepStrictEqual(identity(old),identity(current.row)))fail('REGISTRY_INVALID','fixed episode registry identity drifted')
  if(binding.registry_air_date!==request.selection_date||binding.selection_date!==request.selection_date||!isDeepStrictEqual(binding.required_calendar_range,request.required_calendar_range)||binding.source_cutoff_at!==request.source_cutoff_at)fail('LINKAGE_INVALID','binding/request semantic linkage drifted')
  sameRef(binding.policy_ref,request.policy_ref,'binding.policy_ref');if(!isDeepStrictEqual(binding.authority_refs,request.authority_refs))fail('LINKAGE_INVALID','binding authorities differ from request');const policy=boundary('POLICY_INVALID',()=>policyCensus(root,request));const sources=validateSources(root,request,imp.imported_at,adoption.adopted_at)
  range(binding.required_calendar_range,'binding.required_calendar_range');if(binding.required_calendar_range.from<view.scope.from||binding.required_calendar_range.through>view.scope.through)fail('RANGE_INVALID','binding range is outside view scope')
  const bound=micros(binding.bound_at,'bound_at'), cutoff=micros(binding.source_cutoff_at,'source_cutoff_at'), imported=micros(imp.imported_at,'imported_at'), adopted=micros(adoption.adopted_at,'adopted_at'), asof=micros(view.source_as_of,'source_as_of');if(asof>imported||imported>adopted||adopted>bound||bound>cutoff)fail('TIME_ORDER_INVALID','source/import/adoption/bound/cutoff chronology is invalid')
  if (binding.view_ref.sha256!==pin.view_generation) fail('PIN_INVALID','view generation mismatch')
  return {binding,view,pin,intent,calendar:sources.annual,policy,registry:current.row}
}
function refForExisting(root,rel) { let raw; try { raw=fs.readFileSync(safe(root,rel)) } catch (error) { if (error instanceof CalendarSourceBindingError) throw error; fail('BOUND_ARTIFACT_MISSING',`${rel} is missing from an owned binding`,error) }; return refFor(rel,raw) }

export function readCalendarSourceBinding({podcastDir,bindingRef,episode,requiredRange=null}) {
  const root=boundary('ROOT_INVALID',()=>fs.realpathSync(podcastDir)); const result=boundary('SOURCE_INVALID',()=>fresh(root,bindingRef,episode))
  if(requiredRange)range(requiredRange,'requiredRange')
  if (requiredRange && (requiredRange.from<result.binding.required_calendar_range.from || requiredRange.through>result.binding.required_calendar_range.through)) fail('RANGE_INVALID','caller range is outside binding range')
  const requested=requiredRange?structuredClone(requiredRange):structuredClone(result.binding.required_calendar_range)
  const data={G:structuredClone(result.view),B:structuredClone(result.binding),annual_view:{market:result.calendar.market,sha256:result.calendar.sha256,year:result.calendar.year,closed_dates:[...result.calendar.closed_dates],trading_exception_dates:[...result.calendar.trading_exception_dates]},policy:{effective_ref:structuredClone(result.binding.policy_ref),effective_policy:structuredClone(result.policy.effective.policy),lineage:result.policy.lineage},registry_identity:{episode:result.binding.episode,air_date:result.registry.air_date,slot_type:result.registry.slot_type,weekday:result.registry.weekday},range:{requested,binding:structuredClone(result.binding.required_calendar_range),scope:structuredClone(result.view.scope)}}
  const handle=deepFreeze({profile:CALENDAR_SOURCE_PROFILE,binding_ref:{...bindingRef},view_generation:result.binding.view_ref.sha256,applied_exceptions:result.view.exceptions.filter(x=>x.date>=requested.from&&x.date<=requested.through),data})
  HANDLE_PROVENANCE.set(handle,{root,bindingRef:{...bindingRef},episode:result.binding.episode,data:handle.data})
  return handle
}

function provenance(podcastDir,handle){const root=boundary('ROOT_INVALID',()=>fs.realpathSync(podcastDir)),p=HANDLE_PROVENANCE.get(handle);if(!p||p.root!==root)fail('PRIVATE_HANDLE_REQUIRED','a current private binding handle is required');return {root,...p}}
export function refreshCalendarSourceBinding({podcastDir,handle,requiredRange=null}){const p=provenance(podcastDir,handle);return readCalendarSourceBinding({podcastDir:p.root,bindingRef:p.bindingRef,episode:p.episode,requiredRange})}
export function consumeCalendarSourceBindingLeaf({podcastDir,handle,requiredRange=null,effect}){if(typeof effect!=='function')fail('EFFECT_INVALID','effect must be synchronous function');const p=provenance(podcastDir,handle);return withLock(p.root,()=>{const current=readCalendarSourceBinding({podcastDir:p.root,bindingRef:p.bindingRef,episode:p.episode,requiredRange});const out=effect(current);if(out&&typeof out.then==='function')fail('ASYNC_EFFECT_UNSUPPORTED','source leaf effect must initiate synchronously');return out})}
export function readCalendarSourceBindingPin({podcastDir,episode,required=false}){const root=boundary('ROOT_INVALID',()=>fs.realpathSync(podcastDir));return boundary('PIN_INVALID',()=>{if(!/^ep\d+$/u.test(episode))fail('PIN_INVALID','episode is invalid');const paths=pathsFor(episode),p=paths.pin,owned=[paths.import,paths.adoption,paths.registry,paths.view,paths.binding,paths.intent];if(!fs.existsSync(safe(root,p))){if(required||owned.some(rel=>fs.existsSync(safe(root,rel))))fail('BOUND_ARTIFACT_MISSING','owned binding PIN is missing');return null}const pin=readRef(root,refForExisting(root,p),'pin',{json:true}).value;exact(pin,PIN_KEYS,'pin');if(pin.contract!=='calendar-source-binding-pin/v1'||pin.episode!==episode||pin.binding_ref?.path!==paths.binding||pin.view_generation!==readRef(root,pin.binding_ref,'pin.binding_ref',{json:true}).value.view_ref.sha256)fail('PIN_INVALID','PIN semantics are invalid');return deepFreeze(pin)})}

export function prepareCalendarSourceBinding({podcastDir,requestPath,expectedSha256,write=false,clock=()=>new Date()}) {
  const root=boundary('ROOT_INVALID',()=>fs.realpathSync(podcastDir))
  return boundary('SOURCE_INVALID',()=>{
  if (!SHA.test(expectedSha256)) fail('REQUEST_INVALID','expected request SHA is invalid')
  const requestRaw=boundary('REQUEST_INVALID',()=>fs.readFileSync(safe(root,requestPath,'requestPath'))); if(sha(requestRaw)!==expectedSha256) fail('REQUEST_DRIFT','request manifest SHA differs')
  const request=boundary('JSON_INVALID',()=>validateRequest(JSON.parse(requestRaw))); const p=pathsFor(request.episode)
  const existing=fs.existsSync(safe(root,p.intent))
  if(existing)return withLock(root,()=>{if(!fs.existsSync(safe(root,p.pin)))fail('BOUND_ARTIFACT_MISSING','owned intent exists but PIN is missing');const intent=boundary('JSON_INVALID',()=>JSON.parse(fs.readFileSync(safe(root,p.intent))));if(intent.request_sha256!==expectedSha256||intent.request_path!==requestPath)fail('REBIND_UNSUPPORTED','different intent/rebinding is unsupported');const reread=boundary('SOURCE_INVALID',()=>fresh(root,intent.binding_ref,request.episode));return {status:'READY',descriptor:{profile:CALENDAR_SOURCE_PROFILE,binding_ref:intent.binding_ref,view_generation:reread.binding.view_ref.sha256},reused:true,bound_at:reread.binding.bound_at}})
  const registry=validateRegistry(root,request.episode,request.selection_date,true); policyCensus(root,request)
  const now=boundary('DATE_INVALID',()=>{const value=clock();if(!(value instanceof Date)||!Number.isFinite(value.getTime()))fail('DATE_INVALID','clock returned an invalid date');return value.toISOString().replace('Z','+00:00')}); if(micros(now,'now')>micros(request.source_cutoff_at,'source_cutoff_at')) fail('CUTOFF_EXCEEDED','normal binding time is after source cutoff')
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
  })
}
