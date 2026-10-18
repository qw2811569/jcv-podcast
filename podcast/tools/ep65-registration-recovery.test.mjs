// Synthetic local package, real Node child exits; no native app/production proof.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { spawnSync } from 'node:child_process'
import { adapter } from './ep65-flow-adapter.mjs'
import { snapshot, registerCandidate, captureAuthor } from './ep65-flow.mjs'
import { receiveFixture, sha } from './ep65-app-receive-fixture.mjs'
import { appReceiveInput, receiveAppOriginals } from './ep65-app-receive.mjs'
const evidence = process.env.EP65_R8_EVIDENCE_DIR || os.tmpdir()
const fixture = () => receiveFixture(fs.mkdtempSync(path.join(evidence, 'ep65-r8-d-')))
const sort = v => Array.isArray(v) ? v.map(sort) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, sort(v[k])])) : v
const request = (f, actor = 'owner-fixture', input = f.input) => ({ version: 1, episode: 65, operation: 'receive_app_candidate', actor, input })
const owner = req => ({ actor: req.actor, requestSha: sha(`${JSON.stringify(sort(req))}\n`) })
const send = (f, actor = 'owner-fixture', input = f.input) => adapter({ root: f.root, raw: JSON.stringify(request(f, actor, input)), trustedBridge: true })
function intake(f) {
 const req = request(f), config = JSON.parse(fs.readFileSync(path.join(f.root, 'data/ep65-flow/config.json')))
 return receiveAppOriginals({root:f.root,config,input:f.input,prepared:appReceiveInput(config,f.input),...owner(req)})
}
const bdir = f => path.join(f.root, 'data/ep65-flow/candidates/B')
const target = f => path.join(bdir(f), fs.readdirSync(bdir(f))[0])
const pin = p => { const s=fs.lstatSync(p); return {bytes:fs.readFileSync(p),mtime:s.mtimeMs,ino:s.ino,nlink:s.nlink} }
function child(f, manifestPath, mode = 'complete', cli = false, http = false) {
 const patch = mode === 'state' ? `const rn=fs.renameSync;fs.renameSync=(a,b)=>{if(String(b).endsWith('/data/ep65-flow/state.json'))process.exit(73);return rn(a,b)}` : mode === 'half' ? `const w=fs.writeFileSync;fs.writeFileSync=(p,b,...a)=>{if(String(p).includes('/candidates/B/')&&String(p).includes('title-and-description.md')){w(p,b.subarray(0,Math.floor(b.length/2)),...a);process.exit(73)}return w(p,b,...a)}` : `const rn=fs.renameSync;fs.renameSync=(a,b)=>{if(String(b).includes('/candidates/B/')&&String(b).endsWith('title-and-description.md'))process.exit(73);return rn(a,b)}`
 const pre = `data:text/javascript,${encodeURIComponent(`import fs from 'node:fs';${patch}`)}`
 let args, input
 if (cli) args=['--import',pre,new URL('./ep65-flow.mjs',import.meta.url).pathname,'register','--root',f.root,'--candidate',manifestPath]
 else if (http) { args=['--import',pre,new URL('./ep65-flow-adapter.mjs',import.meta.url).pathname,'--root',f.root];input=JSON.stringify(request(f)) }
 else args=['--input-type=module','-e',`import fs from 'node:fs';import {registerCandidate} from ${JSON.stringify(new URL('./ep65-flow.mjs',import.meta.url).href)};${patch};registerCandidate(${JSON.stringify({root:f.root,manifestPath,registrationOwner:owner(request(f))})});process.exit(74)`]
 const r=spawnSync(process.execPath,args,{encoding:'utf8',input,timeout:60000,env:{...process.env,EP65_FLOW_TRUSTED_BRIDGE:'1'}})
 assert.equal(r.status,73,r.stdout+r.stderr)
}
test('R8 known complete and half-written temp survive child exit and exact request retries without changing originals',async t=>{
 for(const mode of ['complete','half'])await t.test(mode,async()=>{
  const f=fixture(),received=intake(f);child(f,received.manifestPath,mode)
  const dir=target(f),before=Object.fromEntries(fs.readdirSync(dir).map(n=>[n,pin(path.join(dir,n))]))
  assert.ok(Object.keys(before).some(n=>n.endsWith('.tmp')))
  assert.equal(snapshot(f).candidates.length,0)
  const r=await send(f);assert.equal(r.ok,true,JSON.stringify(r))
  assert.equal(snapshot(f).candidates[0].contentSha,received.result.contentSha)
  for(const [n,p]of Object.entries(before))assert.deepEqual(pin(path.join(dir,n)),p)
  assert.deepEqual(await send(f),r)
 })
})
test('R8 actual adapter exception releases only its own lock and retries known temp',async()=>{
 const f=fixture(),rn=fs.renameSync;let failed
 fs.renameSync=(a,b)=>{if(String(b).includes('/candidates/B/')&&String(b).endsWith('title-and-description.md'))throw Error('R8_BEFORE_RENAME');return rn(a,b)}
 try{failed=await send(f)}finally{fs.renameSync=rn}
 assert.equal(failed.error,'R8_BEFORE_RENAME');assert.equal(fs.existsSync(path.join(f.root,'data/ep65-flow/.writer/protocol.json')),true)
 const dir=target(f),tmp=fs.readdirSync(dir).find(n=>n.endsWith('.tmp')),before=pin(path.join(dir,tmp))
 const r=await send(f);assert.equal(r.ok,true,JSON.stringify(r));assert.deepEqual(pin(path.join(dir,tmp)),before)
})
test('R8 unknown tmp, altered known tmp, symlink, hardlink, actor/request/state drift stay fail closed',async t=>{
 for(const kind of ['unknown','changed','symlink','hardlink','missing-intent','intent','actor','request','state'])await t.test(kind,async()=>{
  const f=fixture(),received=intake(f);child(f,received.manifestPath)
  const dir=target(f),tmp=path.join(dir,fs.readdirSync(dir).find(n=>n.endsWith('.tmp')))
  if(kind==='unknown')fs.writeFileSync(path.join(dir,'unknown.tmp'),'owner unknown')
  if(kind==='changed')fs.appendFileSync(tmp,'OWNER CHANGED')
  if(kind==='missing-intent')fs.writeFileSync(path.join(dir,'broadcast-script.md.1.0123456789.tmp'),f.draft)
  if(kind==='intent'){const subject=fs.readdirSync(bdir(f))[0].split('-').slice(1).join('-');fs.appendFileSync(path.join(f.root,'data/ep65-flow/registration-temp-intents',subject,path.basename(tmp)+'.json'),'OWNER CHANGED')}
  // Extra links preserve the original temp as evidence; no unlink/lock removal.
  if(kind==='symlink')fs.symlinkSync(tmp,path.join(dir,'owner-link.tmp'))
  if(kind==='hardlink')fs.linkSync(tmp,path.join(f.root,'owner-hardlink'))
  if(kind==='state'){const p=path.join(f.root,'data/ep65-flow/state.json'),s=JSON.parse(fs.readFileSync(p));s.replay.kept={owner:true};fs.writeFileSync(p,JSON.stringify(s))}
  const before=fs.readFileSync(tmp),state=fs.readFileSync(path.join(f.root,'data/ep65-flow/state.json'))
  const r=await send(f,kind==='actor'?'another-owner':'owner-fixture',kind==='request'?{...f.input,idempotencyKey:'another-request'}:f.input)
  assert.equal(r.ok,false,JSON.stringify(r));assert.equal(r.status,409,JSON.stringify(r))
  assert.deepEqual(fs.readFileSync(tmp),before);assert.deepEqual(fs.readFileSync(path.join(f.root,'data/ep65-flow/state.json')),state)
  assert.equal(snapshot(f).candidates.length,0)
 })
})
test('R24 legacy empty writer remains busy for CLI and adapter without deleting original lock',async t=>{
 for(const transport of ['CLI','HTTP-adapter'])await t.test(transport,async()=>{
  const f=fixture(),received=intake(f);child(f,received.manifestPath,'complete')
  // Model the pre-protocol empty directory; current hard-exit recovery is tested in ep65-writer-recovery.test.mjs.
  const lock=path.join(f.root,'data/ep65-flow/.writer');fs.mkdirSync(lock)
  const before=fs.lstatSync(lock),dir=target(f)
  const originals=Object.fromEntries(fs.readdirSync(dir).map(n=>[n,pin(path.join(dir,n))]))
  const cli=spawnSync(process.execPath,[new URL('./ep65-flow.mjs',import.meta.url).pathname,'register','--root',f.root,'--candidate',received.manifestPath],{encoding:'utf8',timeout:60000})
  assert.match(cli.stdout,/FLOW_BUSY_NO_LOCK_STEAL/)
  const r=await send(f);assert.equal(r.error,'FLOW_BUSY_NO_LOCK_STEAL');assert.equal(r.status,409)
  assert.equal(fs.lstatSync(lock).ino,before.ino);assert.equal(snapshot(f).candidates.length,0)
  for(const [n,p]of Object.entries(originals))assert.deepEqual(pin(path.join(dir,n)),p)
 })
})

function authorFixture() {
 const f=fixture(),base=path.join(f.root,'ep65/cowork');fs.mkdirSync(path.join(base,'staged'),{recursive:true})
 for(const name of ['brief.research.json','brief.writing.json'])fs.copyFileSync(path.join(f.root,'package/sources/ep65/cowork',name),path.join(base,name))
 const values={'broadcast-script.md':f.draft,'title-and-description.md':f.title}
 for(const [n,b]of Object.entries(values))fs.writeFileSync(path.join(base,'staged',n),b)
 fs.writeFileSync(path.join(base,'review.md'),f.selfReview)
 const author={schema_version:'podcast-author/v1',episode:'ep65',status:'NOOP_SELF_REVIEWED_DRAFT',fixture_scope:'SYNTHETIC_INSPECTOR_ONLY',source_sha256:{research_brief:sha(fs.readFileSync(path.join(base,'brief.research.json'))),writing_brief:sha(fs.readFileSync(path.join(base,'brief.writing.json')))},output:{staged:Object.fromEntries(Object.entries(values).map(([n,b])=>[n,sha(b)])),review_md:sha(f.selfReview)}}
 const authorFile=path.join(f.root,'data/author-jobs/ep65/latest.json');fs.mkdirSync(path.dirname(authorFile),{recursive:true});fs.writeFileSync(authorFile,JSON.stringify(author))
 return {...f,inspect:()=>({state:'SELF_REVIEWED_DRAFT'}),authorFile}
}
test('R8 A r0/r1 candidate temp recovery retains author originals and shared revision budget (synthetic inspector)',async t=>{
 for(const revision of [0,1])await t.test(`r${revision}`,()=>{
  const f=authorFixture()
  if(revision===1){captureAuthor(f);const p=path.join(f.root,'ep65/cowork/staged/broadcast-script.md'),b=f.draft+'synthetic revision';fs.writeFileSync(p,b);const a=JSON.parse(fs.readFileSync(f.authorFile));a.output.staged['broadcast-script.md']=sha(b);fs.writeFileSync(f.authorFile,JSON.stringify(a))}
  const code=`import fs from 'node:fs';import {captureAuthor} from ${JSON.stringify(new URL('./ep65-flow.mjs',import.meta.url).href)};const rn=fs.renameSync;fs.renameSync=(a,b)=>{if(String(b).includes('/candidates/A/')&&String(b).endsWith('title-and-description.md'))process.exit(73);return rn(a,b)};captureAuthor({root:process.argv[1],revision:Number(process.argv[2]),inspect:()=>({state:'SELF_REVIEWED_DRAFT'})});process.exit(74)`
  const c=spawnSync(process.execPath,['--input-type=module','-e',code,f.root,String(revision)],{encoding:'utf8',timeout:60000});assert.equal(c.status,73,c.stdout+c.stderr)
  const dir=path.join(f.root,'data/ep65-flow/candidates/A'),name=fs.readdirSync(dir).find(n=>n.startsWith(`r${revision}-`)),dest=path.join(dir,name)
  const originals=[dest,path.join(f.root,`data/ep65-flow/author-capture/r${revision}`)].flatMap(d=>fs.readdirSync(d).map(n=>[path.join(d,n),pin(path.join(d,n))]))
  assert.equal(captureAuthor({...f,revision}).ok,true)
  for(const [p,b]of originals)assert.deepEqual(pin(p),b)
  const state=fs.readFileSync(path.join(f.root,'data/ep65-flow/state.json'));assert.equal(JSON.parse(state).histories.A.length,revision+1)
  assert.equal(captureAuthor({...f,revision}).disposition,'EXACT_NOOP');assert.deepEqual(fs.readFileSync(path.join(f.root,'data/ep65-flow/state.json')),state)
 })
})

test('R8 pending registration after last original rename keeps owner/request binding',async()=>{
 const f=fixture(),received=intake(f);child(f,received.manifestPath,'state')
 const p=path.join(f.root,'data/ep65-flow/state.json'),before=fs.readFileSync(p)
 const r=await send(f,'another-owner');assert.equal(r.ok,false,JSON.stringify(r));assert.equal(r.status,409)
 assert.deepEqual(fs.readFileSync(p),before)
 assert.equal((await send(f)).ok,true)
})
