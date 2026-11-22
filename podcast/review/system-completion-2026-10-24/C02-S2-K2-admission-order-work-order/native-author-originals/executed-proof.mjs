import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import {
  CalendarSourceBindingError,
  prepareCalendarSourceBinding,
  readCalendarSourceBinding,
} from '../../../tools/lib/calendar-source-binding.mjs'
import {
  makeCalendarSourceBindingFixture,
  pinCalendarBindingBank,
  putCalendarBindingJSON,
  readCalendarBindingJSON,
  snapshotCalendarBindingBank,
} from '../../../tools/testlib/calendar-source-binding-fixture.mjs'

const sha = raw => createHash('sha256').update(raw).digest('hex')
const ref = (root, rel) => { const raw=fs.readFileSync(path.join(root,rel)); return {path:rel,bytes:raw.length,sha256:sha(raw)} }
const assert = (condition, message) => { if (!condition) throw new Error(message) }
const walk = root => fs.readdirSync(root,{withFileTypes:true}).flatMap(entry=>entry.isDirectory()?walk(path.join(root,entry.name)):[path.join(root,entry.name)])
const sameBank = (a,b) => isDeepStrictEqual(Object.keys(a).sort(),Object.keys(b).sort()) && Object.keys(a).every(key=>a[key].equals(b[key]))
const copyBank = (root,dest) => { fs.mkdirSync(dest,{recursive:true}); for(const file of walk(root)){const rel=path.relative(root,file),out=path.join(dest,rel);fs.mkdirSync(path.dirname(out),{recursive:true});fs.copyFileSync(file,out)} }
const json = (file,value) => fs.writeFileSync(file,`${JSON.stringify(value,null,2)}\n`)
const evidenceRel='podcast/review/system-completion-2026-10-24/C02-S2-K2-admission-order-source'
const repo=fs.realpathSync(process.argv[2]??'')
const evidence=path.join(repo,evidenceRel)
const startedAt=new Date().toISOString()
const stdout=[]
const emit = line => { stdout.push(line); process.stdout.write(`${line}\n`) }
const execution={contract:'k2-admission-order-proof/v1',argv:process.argv,cwd:process.cwd(),execPath:process.execPath,node:process.version,pid:process.pid,ppid:process.ppid,platform:process.platform,arch:process.arch,hostname:os.hostname(),started_at:startedAt,status:'RUNNING'}
let fixture
try {
  assert(process.argv.length===3,'proof requires exactly one physical repository root argument')
  assert(repo===fs.realpathSync(repo),'repository root must be physical')
  fs.copyFileSync(path.join(repo,'podcast/tools/lib/calendar-source-binding.mjs'),path.join(evidence,'executed-helper.mjs'))
  fs.copyFileSync(import.meta.filename,path.join(evidence,'executed-proof.mjs'))
  fixture=makeCalendarSourceBindingFixture(repo)
  const five=['annual','twse_raw','twse_text','tpex_raw','tpex_text']
  const pristine=snapshotCalendarBindingBank(fixture)
  const dry=prepareCalendarSourceBinding({podcastDir:fixture.root,requestPath:fixture.requestPath,expectedSha256:fixture.expectedSha256,write:false})
  assert(dry.status==='IMPORT_REQUIRED','normal write:false did not return IMPORT_REQUIRED')
  assert(sameBank(pristine,snapshotCalendarBindingBank(fixture)),'normal write:false changed the bank')
  const written=prepareCalendarSourceBinding({podcastDir:fixture.root,requestPath:fixture.requestPath,expectedSha256:fixture.expectedSha256,write:true})
  assert(written.status==='WRITTEN' && written.reused===false,'normal write:true did not create the binding')
  const normalHandle=readCalendarSourceBinding({podcastDir:fixture.root,bindingRef:written.descriptor.binding_ref,episode:'ep68'})
  assert(normalHandle.profile==='TWSE_CALENDAR_YEAR_VIEW_KNOWN_EXCEPTIONS/v1','normal read profile drifted')
  const normalPins=pinCalendarBindingBank(fixture)
  copyBank(fixture.root,path.join(evidence,'normal-bank'))
  json(path.join(evidence,'normal-five-input-refs.json'),Object.fromEntries(five.map(name=>[name,fixture.request.inputs[name]])))

  const base='data/calendar-source-bindings/ep68/'
  const request=readCalendarBindingJSON(fixture,fixture.requestPath)
  const retrieval=readCalendarBindingJSON(fixture,request.retrieval_ref.path)
  const audit=readCalendarBindingJSON(fixture,request.extraction_ref.path)
  const imp=readCalendarBindingJSON(fixture,base+'normal-import.json')
  const adoption=readCalendarBindingJSON(fixture,base+'profile-adoption.json')
  const view=readCalendarBindingJSON(fixture,base+'year-view.json')
  const binding=readCalendarBindingJSON(fixture,base+'binding.json')

  const rawPath=request.inputs.tpex_raw.path
  const oldRaw=fs.readFileSync(path.join(fixture.root,rawPath))
  const oldValue=JSON.parse(oldRaw)
  const oldContent=oldValue.data.content
  const needle=JSON.stringify(oldContent)
  const replacement=JSON.stringify(`${oldContent} `)
  const oldText=oldRaw.toString('utf8')
  assert(oldText.split(needle).length===2,'TPEx content token was not unique')
  fs.writeFileSync(path.join(fixture.root,rawPath),oldText.replace(needle,replacement))
  const changedRaw=fs.readFileSync(path.join(fixture.root,rawPath))
  assert(JSON.parse(changedRaw).data.content===`${oldContent} `,'only intended TPEx content projection was not produced')
  assert(!changedRaw.equals(oldRaw),'TPEx raw bytes did not change')
  const tpexRawRef=ref(fixture.root,rawPath)
  request.inputs.tpex_raw=tpexRawRef
  const receiptRow=retrieval.markets.find(row=>row.market==='tpex')
  receiptRow.bytes=tpexRawRef.bytes; receiptRow.sha256=tpexRawRef.sha256
  request.retrieval_ref=putCalendarBindingJSON(fixture,request.retrieval_ref.path,retrieval)
  const auditRow=audit.originals.find(row=>row.id==='tpex_detail')
  auditRow.body_bytes=tpexRawRef.bytes; auditRow.body_sha256=tpexRawRef.sha256
  request.extraction_ref=putCalendarBindingJSON(fixture,request.extraction_ref.path,audit)
  putCalendarBindingJSON(fixture,fixture.requestPath,request)

  imp.inputs=request.inputs; imp.retrieval_ref=request.retrieval_ref; imp.extraction_ref=request.extraction_ref
  const importRef=putCalendarBindingJSON(fixture,base+'normal-import.json',imp)
  adoption.inputs=request.inputs; adoption.import_ref=importRef
  const adoptionRef=putCalendarBindingJSON(fixture,base+'profile-adoption.json',adoption)
  for(const descriptor of view.exceptions[0].sources){
    const rawName=descriptor.market==='twse'?'twse_raw':'tpex_raw'
    const textName=descriptor.market==='twse'?'twse_text':'tpex_text'
    descriptor.raw_ref=request.inputs[rawName]; descriptor.text_ref=request.inputs[textName]
    descriptor.retrieval.ref=request.retrieval_ref; descriptor.extraction.ref=request.extraction_ref
    descriptor.import_ref=importRef; descriptor.adoption_ref=adoptionRef
  }
  const viewRef=putCalendarBindingJSON(fixture,base+'year-view.json',view)
  binding.view_ref=viewRef
  const bindingRef=putCalendarBindingJSON(fixture,base+'binding.json',binding)
  const intent=readCalendarBindingJSON(fixture,base+'intent.json')
  intent.request_sha256=fixture.ref(fixture.requestPath).sha256; intent.binding_ref=bindingRef
  putCalendarBindingJSON(fixture,base+'intent.json',intent)
  const pin=readCalendarBindingJSON(fixture,base+'pin.json')
  pin.binding_ref=bindingRef; pin.view_generation=viewRef.sha256
  putCalendarBindingJSON(fixture,base+'pin.json',pin)

  const resealedRequest=readCalendarBindingJSON(fixture,fixture.requestPath)
  const resealedImport=readCalendarBindingJSON(fixture,base+'normal-import.json')
  const resealedAdoption=readCalendarBindingJSON(fixture,base+'profile-adoption.json')
  const resealedView=readCalendarBindingJSON(fixture,base+'year-view.json')
  const resealedBinding=readCalendarBindingJSON(fixture,base+'binding.json')
  assert(isDeepStrictEqual(resealedImport.inputs,resealedRequest.inputs),'import input census is not relinked')
  assert(isDeepStrictEqual(resealedAdoption.inputs,resealedRequest.inputs),'adoption input census is not relinked')
  assert(isDeepStrictEqual(resealedView.annual_ref,resealedRequest.inputs.annual),'annual ref is not relinked')
  assert(isDeepStrictEqual(resealedBinding.view_ref,viewRef),'binding view ref is not relinked')
  assert(fs.readFileSync(path.join(fixture.root,request.inputs.tpex_text.path)).equals(pristine[request.inputs.tpex_text.path]),'TPEx text bytes changed')

  const beforeApi=pinCalendarBindingBank(fixture)
  copyBank(fixture.root,path.join(evidence,'mutated-bank'))
  json(path.join(evidence,'mutated-five-input-refs.json'),Object.fromEntries(five.map(name=>[name,resealedRequest.inputs[name]])))
  json(path.join(evidence,'full-refs.json'),{request:fixture.ref(fixture.requestPath),retrieval:resealedRequest.retrieval_ref,extraction:resealedRequest.extraction_ref,import:importRef,adoption:adoptionRef,view:viewRef,binding:bindingRef,intent:fixture.ref(base+'intent.json'),pin:fixture.ref(base+'pin.json')})
  let actual
  try { readCalendarSourceBinding({podcastDir:fixture.root,bindingRef,episode:'ep68'}) }
  catch(error) { actual={name:error?.name??null,code:error?.code??null,critical:error?.critical??null,message:error?.message??String(error),cause:error?.cause?{name:error.cause.name??null,code:error.cause.code??null,message:error.cause.message??String(error.cause)}:null}; assert(error instanceof CalendarSourceBindingError,'counterexample did not throw CalendarSourceBindingError') }
  assert(actual,'counterexample unexpectedly succeeded')
  assert(actual.name==='CalendarSourceBindingError' && actual.code==='SOURCE_ADMISSION_INVALID' && actual.critical===true,'counterexample did not stop at SOURCE_ADMISSION_INVALID')
  const afterApi=pinCalendarBindingBank(fixture)
  assert(isDeepStrictEqual(beforeApi,afterApi),'read API changed canonical bytes or inode metadata')
  const receipt={contract:'k2-admission-order-actual-receipt/v1',status:'PASS',normal:{dry,write:written,bound_at:written.bound_at,read_profile:normalHandle.profile,pins:normalPins},mutation:{target:'tpex_raw.data.content',raw_changed:true,text_unchanged:true,expected:'SOURCE_ADMISSION_INVALID',actual,before_api:beforeApi,after_api:afterApi,canonical_delta:[]}}
  json(path.join(evidence,'actual-receipt.json'),receipt)
  execution.status='PASS'; execution.finished_at=new Date().toISOString(); execution.actual_bound_at=written.bound_at; execution.error=null
  emit('PASS K2 normal binding and read')
  emit('PASS K2 fully relinked TPEx raw-content/text counterexample => SOURCE_ADMISSION_INVALID')
} catch(error) {
  const actual={name:error?.name??null,code:error?.code??null,critical:error?.critical??null,message:error?.message??String(error),stack:error?.stack??null,cause:error?.cause?{name:error.cause.name??null,code:error.cause.code??null,message:error.cause.message??String(error.cause)}:null}
  execution.status='FAIL'; execution.finished_at=new Date().toISOString(); execution.error=actual
  json(path.join(evidence,'actual-receipt.json'),{contract:'k2-admission-order-actual-receipt/v1',status:'FAIL',actual})
  fs.writeFileSync(path.join(evidence,'proof.stderr'),`${actual.stack??actual.message}\n`)
  throw error
} finally {
  if(fixture) fixture.cleanup()
  json(path.join(evidence,'execution.json'),execution)
  fs.writeFileSync(path.join(evidence,'proof.stdout'),stdout.map(line=>`${line}\n`).join(''))
  if(execution.status==='PASS')fs.writeFileSync(path.join(evidence,'proof.stderr'),'')
  const files=walk(evidence).map(file=>path.relative(evidence,file)).filter(rel=>rel!=='delivery-manifest.json').sort()
  json(path.join(evidence,'delivery-manifest.json'),{contract:'k2-delivery-manifest/v1',generated_at:new Date().toISOString(),excluded:['delivery-manifest.json'],files:files.map(rel=>{const raw=fs.readFileSync(path.join(evidence,rel));return {path:rel,bytes:raw.length,sha256:sha(raw)}})})
}
