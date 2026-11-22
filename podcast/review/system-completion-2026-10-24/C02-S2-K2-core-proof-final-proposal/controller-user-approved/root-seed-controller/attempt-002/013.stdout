import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createHash } from 'node:crypto'

const sha = raw => createHash('sha256').update(raw).digest('hex')
const ref = (root, rel) => { const raw=fs.readFileSync(path.join(root,rel)); return {path:rel,bytes:raw.length,sha256:sha(raw)} }
const copy = (source, root, rel) => { const dest=path.join(root,rel); fs.mkdirSync(path.dirname(dest),{recursive:true}); fs.copyFileSync(source,dest); return ref(root,rel) }

const ordered = value => Array.isArray(value) ? value.map(ordered) : value && typeof value === 'object'
  ? Object.fromEntries(Object.keys(value).sort().map(key=>[key,ordered(value[key])])) : value
export const calendarBindingMaterialJSON = value => Buffer.from(`${JSON.stringify(ordered(value),null,2)}\n`)
export const readCalendarBindingJSON = (fixture, rel) => JSON.parse(fs.readFileSync(path.join(fixture.root,rel)))
export function putCalendarBindingJSON(fixture, rel, value) {
  const dest=path.join(fixture.root,rel); fs.mkdirSync(path.dirname(dest),{recursive:true})
  fs.writeFileSync(dest,calendarBindingMaterialJSON(value)); return fixture.ref(rel)
}
const walk = root => fs.readdirSync(root,{withFileTypes:true}).flatMap(entry=>entry.isDirectory()?walk(path.join(root,entry.name)):[path.join(root,entry.name)])
export const snapshotCalendarBindingBank = fixture => Object.fromEntries(walk(fixture.root).map(file=>[path.relative(fixture.root,file),fs.readFileSync(file)]))
export const pinCalendarBindingBank = fixture => Object.fromEntries(walk(fixture.root).sort().map(file=>{const rel=path.relative(fixture.root,file),stat=fs.statSync(file);return [rel,{...ref(fixture.root,rel),device:String(stat.dev),inode:String(stat.ino),nlink:stat.nlink}]}))
export function resetCalendarBindingBank(fixture, bank) {
  for(const file of walk(fixture.root)) if(!Object.hasOwn(bank,path.relative(fixture.root,file))) fs.unlinkSync(file)
  for(const [rel,raw] of Object.entries(bank)){const dest=path.join(fixture.root,rel);fs.mkdirSync(path.dirname(dest),{recursive:true});fs.writeFileSync(dest,raw)}
}
export function resealCalendarBindingState(fixture, state) {
  const base=`data/calendar-source-bindings/${state.episode??'ep68'}/`
  if(state.requestDirty) putCalendarBindingJSON(fixture,fixture.requestPath,state.request)
  if(state.adoption){const adoptionRef=putCalendarBindingJSON(fixture,base+'profile-adoption.json',state.adoption);for(const descriptor of state.view.exceptions[0].sources)descriptor.adoption_ref=adoptionRef}
  state.binding.view_ref=putCalendarBindingJSON(fixture,base+'year-view.json',state.view)
  const bindingRef=putCalendarBindingJSON(fixture,state.callerPath??base+'binding.json',state.binding)
  const intent=readCalendarBindingJSON(fixture,base+'intent.json'), pin=readCalendarBindingJSON(fixture,base+'pin.json')
  intent.request_sha256=fixture.ref(fixture.requestPath).sha256; intent.binding_ref=bindingRef
  pin.binding_ref=bindingRef; pin.view_generation=state.binding.view_ref.sha256
  putCalendarBindingJSON(fixture,base+'intent.json',intent); putCalendarBindingJSON(fixture,base+'pin.json',pin)
  return bindingRef
}

export function makeCalendarSourceBindingFixture(repoRoot) {
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'calendar-binding-'))
  const source=(...parts)=>path.join(repoRoot,'podcast',...parts)
  const inputs={
    annual:copy(source('ep58','下週族群風向','twse-holiday-schedule.json'),root,'input/official/annual.json'),
    twse_raw:copy(source('review/system-completion-2026-10-24/C02-official-readback-20261024/twse-existing-authority-url-native.body'),root,'input/official/twse.pdf'),
    twse_text:copy(source('review/system-completion-2026-10-24/C02-official-readback-20261024/twse-existing-native-extraction-reused.txt'),root,'input/official/twse.txt'),
    tpex_raw:copy(source('review/system-completion-2026-10-24/C02-official-readback-20261024/tpex-existing-authority-url-native.body'),root,'input/official/tpex.json'),
    tpex_text:copy(source('review/system-completion-2026-10-24/C02-official-readback-20261024/tpex-existing-authority-text.html'),root,'input/official/tpex.html'),
  }
  const retrieval_ref=copy(source('review/system-completion-2026-10-24/C02-official-readback-20261024/root-direct-official-source-readback.json'),root,'input/receipts/direct-readback.json')
  const extraction_ref=copy(source('review/system-completion-2026-10-23/cloud/closure-authority-audit.json'),root,'input/receipts/extraction-audit.json')
  const profile='review/system-completion-2026-10-24/C02-S2-forward-profile-clarification/clarification.md'
  copy(source(profile),root,profile)
  for(const name of ['research-mainline-shadow-policy-v1.json','research-mainline-shadow-policy-v2.json','research-mainline-shadow-policy-v3.json','research-mainline-shadow-v2-amendment-authority-2026-09-25.json','research-mainline-shadow-v3-amendment-authority-2026-09-26.json']) copy(source('data/strategy-evaluation',name),root,`data/strategy-evaluation/${name}`)
  const registry={schema_version:1,active_episode:'ep68',episodes:{ep68:{episode:68,air_date:'2026-10-30',weekday:'fri',slot_type:'fri',previous_published_episode:'ep67',status:'planned',exception:null}}}
  fs.writeFileSync(path.join(root,'episode-registry.json'),`${JSON.stringify(registry,null,2)}\n`)
  const policy_ref=ref(root,'data/strategy-evaluation/research-mainline-shadow-policy-v3.json')
  const authority_refs=['research-mainline-shadow-v2-amendment-authority-2026-09-25.json','research-mainline-shadow-v3-amendment-authority-2026-09-26.json'].map(name=>ref(root,`data/strategy-evaluation/${name}`))
  const request={contract:'calendar-source-binding-request/v1',episode:'ep68',selection_date:'2026-10-30',purpose:'FORWARD_ISSUANCE',required_calendar_range:{from:'2026-10-26',through:'2026-11-06'},source_cutoff_at:'2026-10-30T20:00:00+08:00',inputs,retrieval_ref,extraction_ref,policy_ref,authority_refs}
  const requestPath='requests/ep68.json'; fs.mkdirSync(path.join(root,'requests')); fs.writeFileSync(path.join(root,requestPath),`${JSON.stringify(request,null,2)}\n`)
  return {root,request,requestPath,expectedSha256:ref(root,requestPath).sha256,cleanup:()=>fs.rmSync(root,{recursive:true,force:true}),ref:rel=>ref(root,rel)}
}
