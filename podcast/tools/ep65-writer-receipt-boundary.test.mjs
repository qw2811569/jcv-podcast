// Synthetic package/Skill with actual fixed adapter process; no live EP65/P2 proof.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { spawnSync } from 'node:child_process'
import { receiveFixture } from './ep65-app-receive-fixture.mjs'
const evidence = fs.mkdtempSync(path.join(os.tmpdir(), 'ep65-writer-boundary-SYNTHETIC-'))
fs.mkdirSync(evidence,{recursive:true})
const adapter=new URL('./ep65-flow-adapter.mjs',import.meta.url).pathname
const send=(f,request)=>{const raw=JSON.stringify(request),r=spawnSync(process.execPath,[adapter,'--root',f.root],{input:raw,encoding:'utf8',timeout:60000,env:{...process.env,EP65_FLOW_TRUSTED_BRIDGE:'1'}});assert.equal(r.signal,null);return {processExit:r.status,rawBytes:Buffer.byteLength(raw),...JSON.parse(r.stdout)}}
for(const oversized of [false,true])test(`R24 B1 bounded owner preserves near-cap ${oversized?'rejected draft':'valid request'} without poisoning later writes`,()=>{
 const f=receiveFixture(fs.mkdtempSync(path.join(evidence,'case-')))
 const original={version:1,episode:65,operation:'receive_app_candidate',actor:'owner-fixture',input:f.input}
 const request=oversized?{...original,input:{...f.input,draftBase64:Buffer.alloc(600*1024,65).toString('base64')}}:original
 const rawBytes=Buffer.byteLength(JSON.stringify(request))
 const padded={...request,padding:'x'.repeat(1024*1024-rawBytes-64)}
 const first=send(f,padded),state=JSON.parse(fs.readFileSync(path.join(f.root,'data/ep65-flow/state.json')))
 const lock=path.join(f.root,'data/ep65-flow/.writer')
 const sizes=fs.readdirSync(lock).filter(n=>n.endsWith('.owner.json')).map(n=>fs.statSync(path.join(lock,n)).size)
 fs.writeFileSync(path.join(f.root,'boundary-result.json'),JSON.stringify({first,sizes,historiesB:state.histories.B.length},null,2))
 assert.ok(first.rawBytes<1024*1024)
 if(oversized){assert.equal(first.status,413,JSON.stringify(first));assert.equal(state.histories.B.length,0)}
 else {assert.equal(first.ok,true,JSON.stringify(first));assert.equal(first.processExit,0);assert.equal(state.histories.B.length,1)}
 assert.ok(sizes.every(n=>n<64*1024),JSON.stringify(sizes))
 const next=send(f,oversized?{...original,input:{...f.input,idempotencyKey:'normal-after-near-cap'}}:padded)
 assert.equal(next.ok,true,JSON.stringify(next));assert.equal(next.processExit,0)
 assert.equal(JSON.parse(fs.readFileSync(path.join(f.root,'data/ep65-flow/state.json'))).histories.B.length,1)
})
