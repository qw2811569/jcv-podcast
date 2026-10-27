import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { StringDecoder } from 'node:string_decoder'
import { fileURLToPath } from 'node:url'
import { CaseContext as P0CaseContext, PROJECT_ROOT, HarnessError, NotReached, ProductViolation,
  sha, utc, jsonBytes, canonicalBytes, inventory, contentInventory, passiveIdentity, exact,
  requireSuccess, fileRef, delay } from './native-p0-contract-fixture.mjs'
export { PROJECT_ROOT, HarnessError, NotReached, ProductViolation, sha, utc, jsonBytes, canonicalBytes,
  inventory, contentInventory, passiveIdentity, exact, requireSuccess, fileRef }
const RealDate = Date
const HERE = path.dirname(fileURLToPath(import.meta.url))
const WORKER = path.join(HERE, 'native-phase2-contract-worker.mjs')
const ABI_REL = 'podcast/review/system-completion-2026-10-26/desktop-ready/cloud-workorders/desktop-phase2-b-abi-addendum.json'
export const ABI_PIN = Object.freeze({path: ABI_REL,bytes:62777,sha256:'951229629d631786b0778df2a76e537b7a0e6c0deea50ea53f5ee2edde1307ce'})
export const ABI = JSON.parse(fs.readFileSync(path.join(PROJECT_ROOT,ABI_REL),'utf8'))
const B_ABI_REL='podcast/review/system-completion-2026-10-26/desktop-ready/cloud-workorders/desktop-phase2-b-consumer-abi-addendum.json'
export const CONSUMER_ABI_PIN=Object.freeze({path:B_ABI_REL,bytes:10122,sha256:'4b23a6c8bfc70291c8d8392016752f7a6db01e27da63d2b25b027652f86b6c9a'})
export const CONSUMER_ABI=JSON.parse(fs.readFileSync(path.join(PROJECT_ROOT,B_ABI_REL),'utf8'))
let executionUnknown = null
const errorValue = e => ({name:e?.name,code:e?.code,critical:e?.critical,message:String(e?.message??e),stack:e?.stack})
async function bounded(promise,ms) { let timer;try{return await Promise.race([promise,new Promise(r=>{timer=setTimeout(()=>r(null),ms)})])}finally{clearTimeout(timer)}}
function groupCensus(pgid) { const rows=[];for(const n of fs.readdirSync('/proc')) {if(!/^[0-9]+$/u.test(n))continue;try{const t=fs.readFileSync('/proc/'+n+'/stat','utf8');const f=t.slice(t.lastIndexOf(')')+2).split(' ');if(Number(f[2])===pgid)rows.push({pid:Number(n),ppid:Number(f[1]),pgid,state:f[0],start_ticks:f[19]})}catch{}}return rows}
export const OWN_PATHS = Object.freeze(['podcast/tools/lib/podcast-native-phase2.contract.test.mjs','podcast/tools/testlib/native-phase2-contract-fixture.mjs','podcast/tools/testlib/native-phase2-contract-worker.mjs'])
function pins(){return OWN_PATHS.map(p=>({...fileRef(path.join(PROJECT_ROOT,p)),path:p}))}
class Child {
  constructor(context, script, payload, flags = [], gated = true) {
    if (executionUnknown) throw new HarnessError('launch halted after execution unknown: ' + JSON.stringify(executionUnknown))
    this.context = context; this.gated = gated; this.events = []; this.stdout = []; this.stderr = []
    this.number = ++context.childNumber; this.prefix = 'processes/' + String(this.number).padStart(4, '0')
    this.input = path.join(context.directory, this.prefix + '.input.json'); context.artifact(this.prefix + '.input.json', payload)
    this.argv = [process.execPath, ...(typeof flags === 'function' ? flags(this.input) : flags), script, this.input]; this.started_utc = utc()
    const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_') && !['NODE_OPTIONS', 'NODE_PATH', 'BASH_ENV'].includes(key)))
    this.child = spawn(this.argv[0], this.argv.slice(1), { cwd: PROJECT_ROOT, env, detached: true, stdio: ['pipe', 'pipe', 'pipe'] })
    context.children.add(this); this.pid = this.child.pid
    this.exited = new Promise(resolve => {
      this.child.once('exit', (code, signal) => { this.exit = { code, signal, utc: utc() }; resolve(this.exit) })
      this.child.once('error', error => { this.spawnError = errorValue(error); resolve({ spawn_error: this.spawnError }) })
    })
    this.closedPromise = new Promise(resolve => this.child.once('close', (code, signal) => { this.closed = { code, signal, utc: utc() }; resolve(this.closed) }))
    this.child.stdin.on('error', error => { this.stdinError = errorValue(error) })
    const decoder = new StringDecoder('utf8'); let pending = ''
    const consume = text => {
      pending += text
      while (pending.includes('\n')) {
        const at = pending.indexOf('\n'); const line = pending.slice(0, at); pending = pending.slice(at + 1)
        try { this.events.push(JSON.parse(line)) } catch { this.events.push({ event: 'NON_JSON_STDOUT', line }) }
      }
    }
    this.child.stdout.on('data', bytes => { this.stdout.push(Buffer.from(bytes)); consume(decoder.write(bytes)) })
    this.child.stdout.on('end', () => { this.stdoutEnded = true; consume(decoder.end()); if (pending) this.events.push({ event: 'NON_JSON_TAIL', line: pending }) })
    this.child.stderr.on('data', bytes => this.stderr.push(Buffer.from(bytes)))
    this.child.stderr.on('end', () => { this.stderrEnded = true })
    this.child.stdout.on('error', error => { this.stdoutError = errorValue(error) })
    this.child.stderr.on('error', error => { this.stderrError = errorValue(error) })
    this.initial_identity = this.pid ? passiveIdentity(this.pid) : null
  }
  async event(predicate, ms = 7000) {
    const end = RealDate.now() + ms
    while (RealDate.now() < end) {
      const row = this.events.find(predicate)
      if (row) return row
      if (this.closed || this.spawnError) return null
      await delay(5)
    }
    return null
  }
  async start() {
    this.ready = await this.event(row => row.event === 'WORKER_READY' || row.event === 'PROVIDER_READY')
    this.identity = passiveIdentity(this.pid)
    if (!this.ready || !this.identity || !this.initial_identity ||
      this.identity.start_ticks !== this.initial_identity.start_ticks || this.ready.pid !== this.pid ||
      this.ready.startTicks !== undefined && String(this.ready.startTicks) !== this.identity.start_ticks ||
      JSON.stringify(this.identity.argv) !== JSON.stringify(this.argv)) throw new HarnessError('post-exec READY/PID/start-ticks/NUL argv mismatch')
    this.send('S'); return this
  }
  send(byte = 'R') { this.child.stdin.write(byte) }
  async finish(ms = 30000) {
    if (!await bounded(this.closedPromise, ms)) {
      this.timed_out = true
      executionUnknown = { pid: this.pid, reason: 'execution deadline; no further child launches' }
      // A controller timeout is never a synthetic product PASS.
      throw new HarnessError('worker execution deadline; originals retained')
    }
    if (this.spawnError) throw new HarnessError('child spawn failed')
    this.group_residual = groupCensus(this.pid)
    if (this.group_residual.length) {
      executionUnknown = { pid: this.pid, reason: 'launched group has residual processes after close', residual: this.group_residual }
      throw new HarnessError('own process group residual; halt further launches')
    }
    if (!this.stdoutEnded || !this.stderrEnded || this.stdoutError || this.stderrError) {
      executionUnknown = { pid: this.pid, reason: 'stdio capture incomplete after child close' }
      throw new HarnessError('controlled child requires both complete stdio pipes')
    }
    if (!this.exit || this.exit.code !== 0 || this.exit.signal !== null || this.closed.code !== 0 || this.closed.signal !== null) {
      throw new HarnessError('controlled child requires actual exit0 and no signal')
    }
    const harness = this.events.find(row => row.event === 'HARNESS_ERROR')
    if (harness) throw new HarnessError(harness.error?.message ?? 'worker observer/fixture failed')
    const results = this.events.filter(row => row.event === 'RESULT')
    const finished = this.events.filter(row => row.event === 'WORKER_FINISHED')
    const result = results[0]
    if (results.length !== 1 || finished.length !== 1 || finished[0].pid !== this.pid || finished[0].result_count !== 1 ||
      finished[0].protocol !== 'podcast-phase2-child/v1' || finished[0].status !== (result.error ? 'API_REJECTED' : 'API_RETURNED') ||
      this.events.indexOf(finished[0]) !== this.events.length - 1 || this.events.indexOf(result) >= this.events.indexOf(finished[0])) {
      throw new HarnessError('child requires one RESULT followed by final WORKER_FINISHED/footer protocol')
    }
    this.result = result; return result
  }
  async kill(signal = 'SIGKILL') {
    if (!this.closed && !this.spawnError && this.pid) {
      const current = passiveIdentity(this.pid)
      if (!current || !this.identity || current.start_ticks !== this.identity.start_ticks ||
        JSON.stringify(current.argv) !== JSON.stringify(this.identity.argv)) {
        executionUnknown = { pid: this.pid, reason: 'unverifiable identity before own kill' }
        throw new HarnessError('refuse signal to an unverifiable process')
      }
      this.signals ??= []; this.signals.push({ signal, identity: current, utc: utc() })
      try { process.kill(-this.pid, signal) } catch (error) { if (error.code !== 'ESRCH') throw error }
    }
    if (!await bounded(this.closedPromise, 2500)) {
      executionUnknown = { pid: this.pid, reason: 'own child not closed/reaped' }
      throw new HarnessError('own child not reaped')
    }
    this.group_residual = groupCensus(this.pid)
    if (this.group_residual.length) {
      executionUnknown = { pid: this.pid, reason: 'own killed group has residual processes after close', residual: this.group_residual }
      throw new HarnessError('own killed group residual; halt further launches')
    }
    return this.closed
  }
  async cleanup() {
    try {
      if (!this.closed && !this.spawnError) {
        try { await this.kill('SIGTERM') } catch (primary) { this.cleanup_primary = errorValue(primary); await this.kill('SIGKILL') }
      }
    } finally { this.persist() }
  }
  persist() {
    this.context.bytes(this.prefix + '.stdout.bin', Buffer.concat(this.stdout))
    this.context.bytes(this.prefix + '.stderr.bin', Buffer.concat(this.stderr))
    this.context.artifact(this.prefix + '.receipt.json', { argv: this.argv, pid: this.pid, initial_identity: this.initial_identity,
      identity: this.identity, ready: this.ready, started_utc: this.started_utc, exit: this.exit, close: this.closed,
      signals: this.signals ?? [], timed_out: this.timed_out ?? false, stdin_error: this.stdinError, spawn_error: this.spawnError,
      group_residual: this.group_residual, cleanup_primary: this.cleanup_primary, events: this.events,
      stdio_complete: { stdout_end: this.stdoutEnded ?? false, stderr_end: this.stderrEnded ?? false,
        stdout_error: this.stdoutError, stderr_error: this.stderrError },
      cleanup_scope: 'own launched process group; escaped descendants UNKNOWN, no whole-tree claim' })
  }
}

export const CASE_IDS = Object.freeze(['P2-G-LEGACY-REAL','P2-G-PERMISSION','P2-NORMAL-FUTURE','P2-NORMAL-DUE-CONSUMER',
 'P2-R1-CAP-COMPLETION-NOOP','P2-WRONG-WRITER','P2-WRONG-PROVIDER','P2-WRONG-PHASE','P2-WRONG-PARENT',
 'P2-WRONG-PACKET','P2-WRONG-REF','P2-BUSINESS-PREINTENT','P2-SOURCECRITICAL-STOP','P2-GUARD-W-ACCEPT',
 'P2-CRASH-CLEANUP-ONLY','P2-MECHANICS-FORGE-CLONE','P2-MECHANICS-EXPIRED','P2-MECHANICS-REENTRY',
 'P2-MECHANICS-ORDER','P2-AWAIT-LEAF-DRIFT','P2-ROOT-REQUEST-PIN','P2-TWO-OS-WINNER','P2-LEGACY-DI-PENDING','P2-HISTORY-CLOSED'])
export const GOLDEN_IDS = Object.freeze(CASE_IDS.slice(0,2))
const CASE_META_BYTES = 19641
const CASE_META_SHA = '72e6fa215659317958352b3c1b53d28abc834da67f52430b1655d7464757bda5'
const META_REL = 'podcast/review/system-completion-2026-10-26/desktop-ready/local-conformance/desktop-phase2-b-contract-tests/metadata/phase2-cases.json'
export class CaseContext extends P0CaseContext {
 constructor(id) {
  super(id);this.phase2Pins=pins()
  for(const pin of [ABI_PIN,CONSUMER_ABI_PIN]){const b=fs.readFileSync(path.join(PROJECT_ROOT,pin.path));if(b.length!==pin.bytes||sha(b)!==pin.sha256)throw new HarnessError('Root ABI pin drift '+pin.path)}
  const metaBytes=fs.readFileSync(path.join(PROJECT_ROOT,META_REL));if(metaBytes.length!==CASE_META_BYTES||sha(metaBytes)!==CASE_META_SHA)throw new HarnessError('frozen PhaseII case metadata drift');this.phase2Metadata=JSON.parse(metaBytes)
  assert.deepEqual(this.phase2Metadata.required_case_ids,CASE_IDS)
  this.artifact('phase2-expected.json',{abi_pin:ABI_PIN,consumer_abi_pin:CONSUMER_ABI_PIN,metadata:{path:META_REL,bytes:metaBytes.length,sha256:sha(metaBytes)},
    definition:this.phase2Metadata.cases.find(c=>c.case_id===id),source_pins:this.phase2Pins,
    execution_claim:'SOURCE_ONLY authoring until separately sealed Root GO; LOCAL_SYNTHETIC when run'})
 }
 async fixture(t,{future=false,clock=null}={}) {
  if(executionUnknown)throw new HarnessError('halt fixture executable launches after actual execution unknown')
  const f=await super.fixture(t)
  // The authority request wire uses original W's actual normal/future-prepare enum.
  f.request.mode=future?'future-prepare':'normal'
  if(future) {const day=new Date(f.entry.air_date+'T12:00:00Z');day.setUTCDate(day.getUTCDate()-1);f.syntheticNow=day.toISOString().slice(0,10)+'T15:59:59.000Z'}
  if(clock==='before15')f.syntheticNow=f.entry.air_date+'T06:59:59.000Z'
  else if(clock==='at23')f.syntheticNow=f.entry.air_date+'T15:00:00.000Z'
  else if(clock!==null)throw new HarnessError('unknown fixture-only clock scenario')
  f.returnDirs??=[]
  this.artifact('fixtures/'+this.fixtures.length+'/phase2-admission.json',{request:f.request,synthetic_clock:f.syntheticNow,
    real_utc:utc(),normal_day_clock:f.now.toISOString(),normalization:'only request enum and explicitly synthetic previous-day clock; original raw producer data and checker are unchanged'})
  return f
 }
 async discover(f){
  if(this.phase2Capabilities)return this.phase2Capabilities
  const child=new Child(this,WORKER,{podcastDir:f.root,authorityRoot:f.authority,outputRoot:f.outputRoot,ep:f.ep,syntheticNow:f.syntheticNow,operation:'capabilities',enableDomainSpy:false})
  try{await child.start();const r=await child.finish();this.phase2Capabilities=requireSuccess(r,'CAPABILITIES_READ');this.artifact('actual-unwrapped-capabilities.json',{value:this.phase2Capabilities,identity:child.identity});return this.phase2Capabilities}finally{await child.cleanup()}
 }
 async worker(f,payload,flags=[]) {
  const caps=GOLDEN_IDS.includes(this.id)?null:await this.discover(f)
  const enableDomainSpy=Boolean(caps?.writer_exports.includes('openNativeDomainMechanics'))
  const child=new Child(this,WORKER,{podcastDir:f.root,authorityRoot:f.authority,outputRoot:f.outputRoot,
    ep:f.ep,syntheticNow:f.syntheticNow,...payload,enableDomainSpy},flags)
  try{return await child.start()}catch(e){try{await child.cleanup()}catch(cleanup){e.cleanup_secondary=errorValue(cleanup)}throw e}
 }
 async call(f,payload) {const child=await this.worker(f,payload);try{return {...await child.finish(),process:child}}finally{await child.cleanup()}}
 async permission(f,packet) {
  const returnDir=this.createReturnDir(f,'phase2-permission');const members=packet.members.map(x=>({path:x.copy_path,relative_path:x.path,bytes:x.bytes,sha256:x.sha256}))
  const payload={permissionProvider:true,canary:path.join(PROJECT_ROOT,'podcast/tools/lib/podcast-native-writer.mjs'),
   packetRoot:packet.directory,manifestPath:packet.manifest_path,manifestRef:fileRef(packet.manifest_path),members,returnDir}
  const flags=input=>['--permission','--allow-fs-read='+WORKER,'--allow-fs-read='+packet.directory,'--allow-fs-read='+input,'--allow-fs-write='+returnDir]
  const child=new Child(this,WORKER,payload,flags)
  try {
   await child.start();const result=await child.finish();requireSuccess(result,'PERMISSION_PACKET_READ')
   assert.equal(child.closed.code,0);assert.equal(child.closed.signal,null)
   assert.ok(child.events.findIndex(x=>x.event==='P3_READ_DENIED')<child.events.findIndex(x=>x.event==='MEMBER_READ'))
   assert.deepEqual(fs.readFileSync(path.join(returnDir,'manifest.bin')),fs.readFileSync(packet.manifest_path))
   for(const [i,m] of packet.members.entries())assert.deepEqual(fs.readFileSync(path.join(returnDir,'members',String(i).padStart(4,'0')+'.bin')),fs.readFileSync(m.copy_path))
   this.artifact('permission-'+child.number+'.json',{pid:child.pid,identity:child.identity,returnDir,members,result});return child
  } finally {await child.cleanup()}
 }
 async retainUnknown(primary){
  const secondary=[]
  for(const child of this.children){try{await child.cleanup()}catch(e){secondary.push({phase:'own-child-cleanup',error:errorValue(e)})}}
  this.artifact('execution-unknown.json',{execution_unknown:executionUnknown,primary:primary?errorValue(primary):null,secondary,retained_fixture_roots:this.fixtures.map(f=>({workspace:f.workspace,outputRoot:f.outputRoot,returns:f.returnDirs??[]})),teardown:false})
  for(const [i,f]of this.fixtures.entries())for(const [j,root]of [f.workspace,f.outputRoot,...(f.returnDirs??[])].entries())try{
   const entries=inventory(root);this.artifact('retained/'+i+'/'+j+'/inventory.json',entries)
   for(const e of entries)if(e.type==='file'){const raw=fs.readFileSync(path.join(root,e.path));if(raw.length!==e.bytes||sha(raw)!==e.sha256)throw new HarnessError('unknown fixture changed during cold read');this.bytes('retained/'+i+'/'+j+'/bytes/'+e.path.split('/').map(x=>x==='.git'?'git-metadata':x).join('/'),raw)}
  }catch(e){this.artifact('retained/'+i+'/'+j+'/incomplete.json',{error:errorValue(e),claim:'UNKNOWN_NOT_COMPLETE'})}
  const evidence=[...this.artifacts].sort().map(n=>{const b=fs.readFileSync(path.join(this.directory,n));return {path:this.id+'/'+n,bytes:b.length,sha256:sha(b)}})
  const indexFile=path.join(this.proofRoot,'index.json');const index=fs.existsSync(indexFile)?JSON.parse(fs.readFileSync(indexFile)):{schema:'podcast-conformance-case-index/v1',cases:[]}
  if(index.schema!=='podcast-conformance-case-index/v1'||index.cases.some(c=>c.case_id===this.id))throw new HarnessError('index duplicate/schema during retained unknown')
  index.cases.push({case_id:this.id,status:'HARNESS_ERROR',evidence});const tmp=indexFile+'.'+process.pid+'.tmp';fs.writeFileSync(tmp,jsonBytes(index),{flag:'wx',mode:0o600});fs.renameSync(tmp,indexFile)
  return {status:'HARNESS_ERROR',secondary}
 }

 async persist(primary,status) {
  try {assert.deepEqual(pins(),this.phase2Pins);this.artifact('phase2-source-pins-after.json',pins())}
  catch(e){this.errors.push({label:'phase2-source-drift',error:errorValue(e)});status='HARNESS_ERROR'}
  if(executionUnknown)return this.retainUnknown(primary)
  return super.persist(primary,status)
 }
}
export const snapshot = f => ({authority:contentInventory(f.authority),podcast:contentInventory(f.workspace),packet:contentInventory(f.outputRoot)})
export function noEffects(f,before){assert.deepEqual(snapshot(f),before,'next source/authority/packet effect must be zero')}
export function verifyRef(ref){exact(ref,['path','bytes','sha256']);assert.deepEqual(fileRef(ref.path),ref);return fs.readFileSync(ref.path)}
export function writingPacket(f,ref){
 const raw=verifyRef(ref.manifest_ref);const m=JSON.parse(raw);exact(m,['schema','packet_id','staging_only','provenance','core','files','native','claims']);assert.equal(m.schema,'podcast-web-normal-packet/v1');assert.equal(m.packet_id,ref.packet_id)
 assert.equal(ref.packet_id,sha(canonicalBytes({schema:'podcast-web-normal-packet/v1',core:m.core})),'same original web packet ID; no native wrapper ID')
 exact(m.core,['episode','air_date','slot_type','research_brief','writing_brief','source_freeze','method_manifest','research_stage','sources'])
 const brief=JSON.parse(fs.readFileSync(path.join(f.root,f.ep,'cowork/brief.writing.json')))
 assert.deepEqual(m.core.sources,brief.required_inputs.map(x=>({path:x.path,sha256:x.sha256,bytes:x.bytes,role:x.role})))
 const wanted=new Map();for(const x of [m.core.research_brief,m.core.writing_brief,m.core.source_freeze,m.core.method_manifest,...m.core.method_manifest.inputs,...m.core.research_stage,...m.core.sources]){assert.ok(x);const r={path:x.path,bytes:x.bytes,sha256:x.sha256};if(wanted.has(x.path))assert.deepEqual(wanted.get(x.path),r);else wanted.set(x.path,r)}
 assert.deepEqual(m.files.map(x=>({path:x.path,bytes:x.bytes,sha256:x.sha256})),[...wanted.values()].sort((a,b)=>a.path.localeCompare(b.path,'en')))
 const directory=path.dirname(ref.manifest_ref.path);assert.equal(directory,path.join(f.outputRoot,f.ep,'packets',ref.packet_id))
 const members=m.files.map(x=>{const copy=path.join(directory,x.packet_path);const b=fs.readFileSync(copy);assert.equal(b.length,x.bytes);assert.equal(sha(b),x.sha256);assert.deepEqual(b,fs.readFileSync(path.join(f.root,x.path)));return {...x,copy_path:copy}})
 return {manifest:m,manifest_path:ref.manifest_ref.path,directory,members}
}
export function rows(f){const root=path.join(f.base,'requests',f.request.request_id);return fs.readdirSync(path.join(root,'records')).sort().map(n=>{const file=path.join(root,'records',n);return {file,ref:fileRef(file),value:JSON.parse(fs.readFileSync(file))}})}
export function lineageResult(value){return {schema:'podcast-native-writer-completion/v1',provider_ref:value.provider_ref,
 packet_ref:value.packet_ref,revision:value.revision,raw3_digest:value.raw3_digest,context_digest:value.context_digest,lineage_receipt_ref:value.lineage_receipt_ref}}
export function mutations(events,after=0){return events.slice(after).filter(e=>['IO_WRITE_CALL','IO_WRITE','IO_WRITE_CHUNK','IO_COPY','IO_MKDIR'].includes(e.event)||e.event==='IO_BOUNDARY'&&(['BEFORE-WRITE','BEFORE-COPY','BEFORE-RENAME','BEFORE-UNLINK','FILE-FSYNC','FILE-FDATASYNC','DIR-FSYNC','DIR-FDATASYNC','UNLINK-DIR-FSYNC','UNLINK-DIR-FDATASYNC'].includes(e.point)||e.point==='BEFORE-OPEN'&&e.open_material_effect!=='none'))}
export function deepFrozenOwnData(shape){
 if(!shape)return
 assert.ok(!['function','undefined','symbol'].includes(shape.type),'closed output cannot hide callable/undefined/symbol data behind JSON IPC')
 if(!['object','array'].includes(shape.type))return
 assert.equal(shape.frozen,true,'actual returned object/array must be frozen')
 for(const row of shape.properties){assert.equal(typeof row.key,'string');assert.equal(row.getter,false);assert.equal(row.setter,false);if(!(shape.type==='array'&&row.key==='length'))assert.equal(row.enumerable,true);if(row.value)deepFrozenOwnData(row.value)}
}

export function requireTyped(event,code=/^NATIVE_(?:WRITER|PHASE)_/u){
 if(event.value?.status==='NOT_REACHED')throw new NotReached(JSON.stringify(event.value.capability_attempt))
 assert.ok(event.error,'actual public API must reject')
 assert.equal(event.error.is_native_writer_error_instance===true||event.error.is_native_phase_error_instance===true,true,'actual instanceof the imported product error class; name/code alone cannot prove type')
 assert.equal(event.error.critical,true)
 if(typeof code==='string')assert.equal(event.error.code,code);else assert.match(event.error.code??'',code)
 return event.error
}
