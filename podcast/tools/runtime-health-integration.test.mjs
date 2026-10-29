import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import { spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { runTemporaryLane } from './run-temporary-vm-lane.mjs'
import { watchLaneHealth, observeServiceResult, runtimeHistory } from './lib/lane-health-watch.mjs'

const day = date => new Intl.DateTimeFormat('en-CA', { timeZone:'Asia/Taipei', year:'numeric',month:'2-digit',day:'2-digit' }).format(date)
const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
function fixture(t) {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'runtime-health-integration-'))
  t.after(()=>fs.rmSync(repo,{recursive:true,force:true}))
  const root = path.join(repo,'podcast')
  const write = (rel,value) => { const file=path.join(root,rel);fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,typeof value==='string'?value:JSON.stringify(value)) }
  const today=day(new Date())
  write('episode-registry.json',{active_episode:'ep64',episodes:{ep64:{air_date:today,slot_type:'fri',status:'in_production'}}})
  const setup = (lane,source) => {
    const script=lane==='postclose'?'post-close-trigger.sh':'podcast-friday-author-trigger.sh'
    write(`tools/${script}`,source)
    const config=JSON.stringify({mode:'temporary-development-vm',temporaryRuntimeDate:today,enabledLanes:[lane]})
    fs.writeFileSync(path.join(repo,'.podcast-local.json'),config)
    fs.mkdirSync(path.join(repo,'deploy'),{recursive:true})
    fs.writeFileSync(path.join(repo,'deploy/vm-runtime-manifest.json'),JSON.stringify({schema:'podcast-vm-runtime/v1',configuration_sha256:hash(config),files:[{path:`podcast/tools/${script}`,sha256:hash(source)}]}))
  }
  const calls=[]
  const run=lane=>runTemporaryLane({podcastDir:root,lane,notify:async e=>{calls.push(e);return {action:'notified'}}})
  const check=()=>watchLaneHealth({podcastDir:root,now:new Date(),maxAlerts:20,notify:async e=>{calls.push(e);return {outcome:'sent'}}})
  return {root,repo,write,today,setup,run,check,calls}
}
const pendingSource = change => `#!/bin/bash
"$1" --input-type=module - <<'JS'
import fs from 'node:fs'
const updated_at=new Date().toISOString()
const witness={schema_version:'post-close-operational-witness/v1',episode:'auto',started_at:updated_at,updated_at,status:'PENDING_OFFICIAL_DATA',phase:'market-pack-collect',exit_code:1}
${change}
fs.mkdirSync('.tmp/post-close',{recursive:true})
fs.writeFileSync('.tmp/post-close/latest.json',JSON.stringify(witness))
JS
exit 1
`

test('integration: two real postclose children keep exit1/terminal receipts and emit no generic pending alert',async t=>{
  const f=fixture(t);f.setup('postclose',pendingSource(''))
  for(let i=0;i<2;i++){
    const r=await f.run('postclose')
    assert.equal(r.exit_code,1);assert.equal(r.status,'COMMAND_FAILED')
    assert.equal(r.diagnostic,'OFFICIAL_DATA_PENDING')
    assert.equal(r.notification,undefined)
  }
  assert.equal(f.calls.length,0)
  const rows=runtimeHistory(f.root,'postclose',f.today)
  assert.equal(rows.length,2);assert.ok(rows.every(r=>r.exit_code===1))
  // Before editorial deadlines, a pending exit must also break a crash streak.
  await watchLaneHealth({podcastDir:f.root,now:new Date(`${f.today}T15:20:00+08:00`),notify:async e=>{f.calls.push(e);return {outcome:'sent'}}})
  assert.equal(f.calls.length,0)
})
for(const [name,change] of [
  ['stale',"witness.updated_at='2020-01-01T00:00:00Z'"],
  ['bad phase',"witness.phase='recording-ready'"],
  ['bad status',"witness.status='BLOCKED'"],
  ['wrong exit',"witness.exit_code=2"],
  ['wrong episode',"witness.episode='ep63'"],
  ['wrong date',"witness.air_date='2020-01-01'"],
  ['changed target',"fs.writeFileSync('episode-registry.json',JSON.stringify({active_episode:'ep65',episodes:{ep65:{air_date:'2020-01-01'}}}))"],
]) test(`integration: postclose ${name} still notifies with original nonzero exit`,async t=>{
  const f=fixture(t);f.setup('postclose',pendingSource(change));const r=await f.run('postclose')
  assert.equal(r.exit_code,1);assert.equal(r.notification?.action,'notified');assert.equal(f.calls.length,1)
})
test('integration: malformed witness and real crash do not borrow old pending state',async t=>{
  const f=fixture(t)
  for(const source of ['mkdir -p .tmp/post-close; echo "{" > .tmp/post-close/latest.json; exit 1','exit 139']){
    f.setup('postclose',source);const r=await f.run('postclose');assert.ok(r.exit_code>0);assert.equal(r.notification?.action,'notified')
  }
  assert.equal(f.calls.length,2)
})

async function heldLock(t,f) {
  const file=path.join(f.root,'data/author-jobs/worker.lock');fs.mkdirSync(path.dirname(file),{recursive:true})
  const child=spawn('/usr/bin/flock',['--no-fork','-x',file,process.execPath,'-e','process.stdout.write("held\\n");setInterval(()=>{},1000)'],{stdio:['ignore','pipe','ignore']})
  t.after(()=>{try{child.kill('SIGTERM')}catch{}})
  await once(child.stdout,'data')
  return child
}
const trigger=fs.readFileSync(new URL('./podcast-friday-author-trigger.sh',import.meta.url),'utf8')
test('integration: real held worker flock is mutual exclusion, original native busy leaf is retained, no crash streak',async t=>{
  const f=fixture(t);f.setup('author',trigger)
  f.write('tools/lib/platform-runtime.sh',fs.readFileSync(new URL('./lib/platform-runtime.sh',import.meta.url),'utf8'))
  const holder=await heldLock(t,f)
  const inode=fs.statSync(path.join(f.root,'data/author-jobs/worker.lock')).ino
  for(let i=0;i<2;i++){
    const r=await f.run('author');assert.equal(r.exit_code,1);assert.equal(r.status,'COMMAND_FAILED')
    assert.equal(r.diagnostic,'AUTHOR_WORKER_BUSY');assert.equal(r.worker_lock_evidence?.native_exit_code,75)
    const begin={invocation:`busy-${i}`,started_at:r.started_at,log_offset:0}
    const observed=observeServiceResult({podcastDir:f.root,lane:'author',begin,latest:r,env:{INVOCATION_ID:begin.invocation,SERVICE_RESULT:'exit-code',EXIT_CODE:'exited',EXIT_STATUS:'1'}})
    assert.equal(observed.diagnostic,'AUTHOR_WORKER_BUSY')
  }
  await watchLaneHealth({podcastDir:f.root,now:new Date(`${f.today}T15:20:00+08:00`),notify:async e=>{f.calls.push(e);return {outcome:'sent'}}})
  assert.equal(f.calls.length,0)
  assert.equal(fs.statSync(path.join(f.root,'data/author-jobs/worker.lock')).ino,inode)
  holder.kill('SIGTERM');await once(holder,'exit')
})
test('integration: model stdout, stale state and dead PGID cannot disguise a crash as worker busy',async t=>{
  const f=fixture(t);f.setup('author','echo AUTHOR_WORKER_BUSY; exit 1')
  f.write('data/author-jobs/ep64/latest.json',{status:'AUTHOR_WORKER_BUSY',child:{pgid:2147483647}})
  for(let i=0;i<2;i++){const r=await f.run('author');assert.notEqual(r.diagnostic,'AUTHOR_WORKER_BUSY')}
  await watchLaneHealth({podcastDir:f.root,now:new Date(`${f.today}T15:20:00+08:00`),notify:async e=>{f.calls.push(e);return {outcome:'sent'}}})
  assert.equal(f.calls.length,1);assert.match(f.calls[0].body,/author 連續失敗/)
})
test('integration: exited lock holder leaves inode, subsequent true crashes still alert',async t=>{
  const f=fixture(t);const holder=await heldLock(t,f);holder.kill('SIGTERM');await once(holder,'exit')
  f.setup('author','exit 139')
  for(let i=0;i<2;i++)assert.equal((await f.run('author')).exit_code,139)
  await watchLaneHealth({podcastDir:f.root,now:new Date(`${f.today}T15:20:00+08:00`),notify:async e=>{f.calls.push(e);return {outcome:'sent'}}})
  assert.equal(f.calls.length,1)
})

function recordingFixture(t) {
  const f=fixture(t)
  // Same synthetic real bind + verify CLI proof as the parent's regression.
  fs.cpSync(path.resolve(import.meta.dirname),path.join(f.root,'tools'),{recursive:true,filter:p=>!p.includes('/fixtures')&&!p.endsWith('.test.mjs')})
  fs.symlinkSync(path.resolve(import.meta.dirname,'../../node_modules'),path.join(f.root,'node_modules'))
  fs.copyFileSync(path.resolve(import.meta.dirname,'../card-format-system.md'),path.join(f.root,'card-format-system.md'))
  f.write('ep64/draft.md','離線合成 fixture，非實際節目稿。\n')
  const wav=Buffer.alloc(46);wav.write('RIFF');wav.writeUInt32LE(38,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(8000,24);wav.writeUInt32LE(16000,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(2,40)
  fs.writeFileSync(path.join(f.root,'ep64/fixture.wav'),wav)
  // Recording facts happen before the 23:40 watcher; a wall-clock bind after 23:40 would be a future fact.
  f.recordedAt=`${f.today}T21:00:00+08:00`
  const clock=path.join(f.repo,'fixed-clock.mjs')
  fs.writeFileSync(clock,`const Real=Date,fixed=Real.parse(${JSON.stringify(f.recordedAt)})
globalThis.Date=class extends Real{constructor(...a){super(...(a.length?a:[fixed]))}static now(){return fixed}}
`)
  const env={...process.env,NODE_OPTIONS:`${process.env.NODE_OPTIONS||''} --import=${clock}`.trim()}
  f.bind=()=>{for(const args of [['--audio','fixture.wav'],['--verify']]){
    const r=spawnSync(process.execPath,[path.join(f.root,'tools/bind-recording.mjs'),'ep64',...args],{cwd:f.root,encoding:'utf8',env})
    assert.equal(r.status,0,r.stdout+r.stderr)
  }}
  f.deadline=()=>watchLaneHealth({podcastDir:f.root,now:new Date(`${f.today}T23:40:00+08:00`),maxAlerts:20,notify:async e=>{f.calls.push(e);return {outcome:'sent'}}})
  return f
}
test('integration: verified real binding suppresses all pre-recording deadlines despite stale registry/delivery and later artifact drift',async t=>{
  const f=recordingFixture(t);f.bind();f.write('data/delivery-jobs/ep64/latest.json',{episode:'ep64',status:'BLOCKED'})
  await f.deadline();assert.equal(f.calls.length,0,fs.readFileSync(path.join(f.root,'ep64/recording-binding.json'),'utf8'))
  f.write('ep64/draft.md','稿件漂移');fs.appendFileSync(path.join(f.root,'ep64/fixture.wav'),'audio drift');f.write('ep64/card.html','card drift')
  await f.deadline();assert.equal(f.calls.length,0)
})
test('integration: existing completed authority stops pre-recording deadlines without audio binding',async t=>{
  const f=recordingFixture(t)
  f.write('ep64/cowork/recording-completed.json',{schema_version:'host-recording-completed/v1',episode:'ep64',air_date:f.today,source:'direct-user-message',owner_words:'合成測試：錄完了',observed_at:new Date(f.recordedAt).toISOString()})
  await f.deadline();assert.equal(f.calls.length,0)
})
for(const marker of ['recording-binding.json','cowork/recording-completed.json'])test(`integration: invalid ${marker} yields one explicit unknown-recording incident, never READY or pre-recording nag`,async t=>{
  const f=recordingFixture(t);f.write(`ep64/${marker}`,{})
  await f.deadline();await f.deadline()
  assert.equal(f.calls.length,1);assert.match(f.calls[0].body,/錄音狀態.*待查/);assert.doesNotMatch(f.calls[0].body,/可錄稿仍未完成|已錄音|READY/)
})
test('integration: no recording follows normal deadlines; published and recorded registry preserve completed facts',async t=>{
  const f=recordingFixture(t);await f.deadline();assert.ok(f.calls.some(e=>/可錄稿仍未完成/.test(e.body)))
  for(const status of ['published','recorded']){
    f.calls.length=0;f.write('episode-registry.json',{active_episode:'ep64',episodes:{ep64:{air_date:f.today,status}}})
    await f.deadline();assert.equal(f.calls.length,0)
  }
})
