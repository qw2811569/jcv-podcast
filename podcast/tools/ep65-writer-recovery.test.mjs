// Synthetic package/Skill; real local CLI/fixed adapter children, no P2 socket.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { spawn, spawnSync } from 'node:child_process'
import { receiveFixture, sha } from './ep65-app-receive-fixture.mjs'
import { appReceiveInput, receiveAppOriginals } from './ep65-app-receive.mjs'
const evidence = fs.mkdtempSync(path.join(os.tmpdir(), 'ep65-writer-recovery-SYNTHETIC-'))
const flow = new URL('./ep65-flow.mjs', import.meta.url).pathname
const adapter = new URL('./ep65-flow-adapter.mjs', import.meta.url).pathname
const fixture = () => receiveFixture(fs.mkdtempSync(path.join(evidence, 'fixture-')))
const sort = v => Array.isArray(v) ? v.map(sort) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k=>[k,sort(v[k])])) : v
const req = f => ({ version:1,episode:65,operation:'receive_app_candidate',actor:'owner-fixture',input:f.input })
function received(f) { const request=req(f),config=JSON.parse(fs.readFileSync(path.join(f.root,'data/ep65-flow/config.json'))); return receiveAppOriginals({root:f.root,config,input:f.input,prepared:appReceiveInput(config,f.input),actor:request.actor,requestSha:sha(`${JSON.stringify(sort(request))}\n`)}) }
const pin = p => { const s=fs.lstatSync(p);return {ino:s.ino,uid:s.uid,gid:s.gid,mode:s.mode,nlink:s.nlink,sha:s.isFile()?sha(fs.readFileSync(p)):null} }
function inventory(f) { const result={}; const walk=p=>{for(const n of fs.readdirSync(p)){const q=path.join(p,n),s=fs.lstatSync(q);result[q]=pin(q);if(s.isDirectory())walk(q)}};walk(path.join(f.root,'data/ep65-flow'));return result }
function run(f, transport, manifest, crash=false, request=req(f)) {
 const patch=`import fs from 'node:fs';const rn=fs.renameSync;fs.renameSync=(a,b)=>{if(String(b).includes('/candidates/B/')&&String(b).endsWith('title-and-description.md'))process.exit(73);return rn(a,b)}`
 const args=[...(crash?['--import',`data:text/javascript,${encodeURIComponent(patch)}`]:[]),...(transport==='CLI'?[flow,'register','--root',f.root,'--candidate',manifest]:[adapter,'--root',f.root])]
 return spawnSync(process.execPath,args,{encoding:'utf8',input:JSON.stringify(request),timeout:60000,env:{...process.env,EP65_FLOW_TRUSTED_BRIDGE:'1'}})
}
test('R24 real CLI and fixed adapter hard-exit exact retries retain originals and one revision budget',async t=>{
 for(const transport of ['CLI','HTTP-adapter']) await t.test(transport,()=>{
  const f=fixture(),r=received(f),c=run(f,transport,r.manifestPath,true);assert.equal(c.status,73,c.stdout+c.stderr)
  const before=inventory(f);assert.ok(Object.keys(before).some(p=>p.endsWith('.tmp')))
  fs.writeFileSync(path.join(f.root,'red-before.json'),JSON.stringify(before,null,2))
  const retry=run(f,transport,r.manifestPath);fs.writeFileSync(path.join(f.root,'retry.json'),JSON.stringify(retry))
  assert.equal(retry.status,0,retry.stdout+retry.stderr)
  for(const [p,b]of Object.entries(before)) if(!p.endsWith('/state.json')) assert.deepEqual(pin(p),b,p)
  const state=fs.readFileSync(path.join(f.root,'data/ep65-flow/state.json'));assert.equal(JSON.parse(state).histories.B.length,1)
  assert.equal(run(f,transport,r.manifestPath).status,0);assert.deepEqual(fs.readFileSync(path.join(f.root,'data/ep65-flow/state.json')),state)
  const first=JSON.parse(state).candidates.B
  f.input={...f.input,revision:1,expectedRevision:0,expectedContentSha:first.contentSha,idempotencyKey:'intake-r1',draftBase64:Buffer.from(f.draft+'same-budget revision').toString('base64')}
  const next=received(f);assert.equal(run(f,transport,next.manifestPath,true).status,73)
  assert.equal(run(f,transport,next.manifestPath).status,0)
  assert.equal(JSON.parse(fs.readFileSync(path.join(f.root,'data/ep65-flow/state.json'))).histories.B.length,2)
  const over=run(f,'HTTP-adapter',null,false,{...req(f),input:{...f.input,revision:2,idempotencyKey:'over-budget'}})
  assert.equal(over.status,2);assert.equal(JSON.parse(fs.readFileSync(path.join(f.root,'data/ep65-flow/state.json'))).histories.B.length,2)
 })
})

test('R24 pending owner/request/identity drift and unknown legacy never become recoverable',async t=>{
 for(const kind of ['actor','request','state','config','unknown-temp','owner-bytes','owner-symlink','owner-hardlink','protocol-symlink','protocol-hardlink','legacy','lock-symlink'])await t.test(kind,()=>{
  const f=fixture(),r=received(f),base=path.join(f.root,'data/ep65-flow'),lock=path.join(base,'.writer')
  if(kind==='legacy')fs.mkdirSync(lock)
  else if(kind==='lock-symlink'){const other=path.join(f.root,'foreign');fs.mkdirSync(other);fs.symlinkSync(other,lock)}
  else assert.equal(run(f,'HTTP-adapter',r.manifestPath,true).status,73)
  const owner=fs.existsSync(path.join(lock,'protocol.json'))?path.join(lock,fs.readdirSync(lock).find(n=>n.endsWith('.owner.json'))):null
  if(kind==='owner-bytes')fs.appendFileSync(owner,'changed')
  if(kind==='owner-hardlink')fs.linkSync(owner,path.join(f.root,'owner-hardlink'))
  if(kind==='owner-symlink'){const copy=path.join(f.root,'owner-original');fs.renameSync(owner,copy);fs.symlinkSync(copy,owner)}
  if(kind==='protocol-hardlink')fs.linkSync(path.join(lock,'protocol.json'),path.join(f.root,'protocol-hardlink'))
  if(kind==='protocol-symlink'){const p=path.join(lock,'protocol.json'),copy=path.join(f.root,'protocol-original');fs.renameSync(p,copy);fs.symlinkSync(copy,p)}
  if(['state','config'].includes(kind))fs.appendFileSync(path.join(base,kind+'.json'),' ')
  if(kind==='unknown-temp'){const b=path.join(base,'candidates/B'),dir=path.join(b,fs.readdirSync(b)[0]);fs.writeFileSync(path.join(dir,'unknown.tmp'),'unattributed original')}
  const state=fs.readFileSync(path.join(base,'state.json')),before=inventory(f),request=req(f)
  if(kind==='actor')request.actor='another-owner'
  if(kind==='request')request.input={...request.input,idempotencyKey:'different-request'}
  const retry=run(f,'HTTP-adapter',r.manifestPath,false,request)
  assert.equal(retry.status,2,retry.stdout+retry.stderr);assert.equal(JSON.parse(retry.stdout).status,409,retry.stdout)
  assert.deepEqual(fs.readFileSync(path.join(base,'state.json')),state)
  for(const [p,b]of Object.entries(before))assert.deepEqual(pin(p),b,p)
 })
})
test('R24 live writer excludes concurrent CLI/adapter, SIGKILL releases kernel owner without orphan helper',async()=>{
 const f=fixture(),r=received(f)
 const patch=`import fs from 'node:fs';const rn=fs.renameSync;fs.renameSync=(a,b)=>{if(String(b).includes('/candidates/B/')&&String(b).endsWith('title-and-description.md')){process.stdout.write('R24_READY'+String.fromCharCode(10));Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0)}return rn(a,b)}`
 const child=spawn(process.execPath,['--import',`data:text/javascript,${encodeURIComponent(patch)}`,adapter,'--root',f.root],{stdio:['pipe','pipe','pipe'],env:{...process.env,EP65_FLOW_TRUSTED_BRIDGE:'1'}})
 const exited=new Promise(resolve=>child.once('exit',(code,signal)=>resolve({code,signal})))
 try {
  const ready=new Promise((resolve,reject)=>{let text='';child.stdout.on('data',b=>{text+=b;if(text.includes('R24_READY'))resolve()});child.once('exit',()=>reject(Error('writer exited before ready')))})
  child.stdin.end(JSON.stringify(req(f)))
  await Promise.race([ready,new Promise((_,reject)=>{const timer=setTimeout(()=>reject(Error('writer ready timeout')),10000);timer.unref()})])
  assert.equal(fs.readFileSync(`/proc/${child.pid}/task/${child.pid}/children`,'utf8').trim(),'','Python helper has already exited while Node holds flock')
  for(const transport of ['CLI','HTTP-adapter']){const other=run(f,transport,r.manifestPath);assert.equal(other.status,2);assert.match(other.stdout,/FLOW_BUSY_NO_LOCK_STEAL/)}
  const before=inventory(f);child.kill('SIGKILL');assert.equal((await exited).signal,'SIGKILL')
  const retry=run(f,'HTTP-adapter',r.manifestPath);assert.equal(retry.status,0,retry.stdout+retry.stderr)
  for(const [p,b]of Object.entries(before))if(!p.endsWith('/state.json'))assert.deepEqual(pin(p),b,p)
 }finally{if(child.exitCode===null&&child.signalCode===null)child.kill('SIGKILL')}
})
test('R24 normal adapter exception closes kernel descriptor, retains receipts and retries exact bytes',async()=>{
 const f=fixture(),r=received(f)
 const patch=`import fs from 'node:fs';const rn=fs.renameSync;fs.renameSync=(a,b)=>{if(String(b).includes('/candidates/B/')&&String(b).endsWith('title-and-description.md'))throw Error('R24_NORMAL_EXCEPTION');return rn(a,b)}`
 const child=spawnSync(process.execPath,['--import',`data:text/javascript,${encodeURIComponent(patch)}`,adapter,'--root',f.root],{encoding:'utf8',input:JSON.stringify(req(f)),timeout:60000,env:{...process.env,EP65_FLOW_TRUSTED_BRIDGE:'1'}})
 assert.equal(child.status,2);assert.match(child.stdout,/R24_NORMAL_EXCEPTION/)
 const before=inventory(f),retry=run(f,'HTTP-adapter',r.manifestPath);assert.equal(retry.status,0,retry.stdout+retry.stderr)
 for(const [p,b]of Object.entries(before))if(!p.endsWith('/state.json'))assert.deepEqual(pin(p),b,p)
})
test('R24 CLI pending owner cannot change source path or manifest identity',()=>{
 const f=fixture(),r=received(f);assert.equal(run(f,'CLI',r.manifestPath,true).status,73)
 const other=path.join(f.root,'other-source');fs.cpSync(path.dirname(r.manifestPath),other,{recursive:true})
 const before=inventory(f),retry=run(f,'CLI',path.join(other,path.basename(r.manifestPath)))
 assert.equal(retry.status,2);assert.match(retry.stdout,/FLOW_WRITER_OWNER_OR_REQUEST_CHANGED/)
 for(const [p,b]of Object.entries(before))assert.deepEqual(pin(p),b,p)
 const raw=fs.readFileSync(r.manifestPath),mode=fs.statSync(r.manifestPath).mode;fs.chmodSync(r.manifestPath,0o600);fs.appendFileSync(r.manifestPath,' ');fs.chmodSync(r.manifestPath,mode)
 // The writer owner binds exact source bytes before the callback, with the same source path/mode.
 const drift=run(f,'CLI',r.manifestPath);assert.equal(drift.status,2);assert.match(drift.stdout,/FLOW_WRITER_OWNER_OR_REQUEST_CHANGED/)
 assert.equal(fs.readFileSync(r.manifestPath).length,raw.length+1)
})
test('R24 killed acquisition helper cannot admit callback or invent legacy owner',()=>{
 const f=fixture(),r=received(f)
 const patch=`import cp from 'node:child_process';import {syncBuiltinESMExports} from 'node:module';const original=cp.spawnSync;cp.spawnSync=(command,args,opts)=>command==='python3'&&args[0]==='-I'?original(command,['-I','-c','import os,signal;os.kill(os.getpid(),signal.SIGKILL)'],opts):original(command,args,opts);syncBuiltinESMExports()`
 const child=spawnSync(process.execPath,['--import',`data:text/javascript,${encodeURIComponent(patch)}`,flow,'register','--root',f.root,'--candidate',r.manifestPath],{encoding:'utf8',timeout:60000})
 assert.equal(child.status,2);assert.match(child.stdout,/FLOW_BUSY_NO_LOCK_STEAL/)
 const before=inventory(f);assert.equal(JSON.parse(fs.readFileSync(path.join(f.root,'data/ep65-flow/state.json'))).histories.B.length,0)
 const retry=run(f,'CLI',r.manifestPath);assert.equal(retry.status,2);assert.match(retry.stdout,/FLOW_BUSY_NO_LOCK_STEAL/)
 for(const [p,b]of Object.entries(before))assert.deepEqual(pin(p),b,p)
})
