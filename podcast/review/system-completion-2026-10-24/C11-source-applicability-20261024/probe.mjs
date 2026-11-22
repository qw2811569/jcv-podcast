import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import crypto from 'node:crypto'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import * as h from './current-test-helpers.diagnostic.mjs'
const O=import.meta.dirname, sha=b=>crypto.createHash('sha256').update(b).digest('hex')
const current=JSON.parse(fs.readFileSync(path.join(O,'source-pins-before.json'))).files[0]
const rows=[]
function shims(t,all){const d=fs.mkdtempSync(path.join(os.tmpdir(),'c11-no-decoders-'));t.after(()=>fs.rmSync(d,{recursive:true,force:true}));for(const n of ['ffmpeg','ffprobe',...(all?['python3']:[])])fs.writeFileSync(path.join(d,n),'#!/bin/sh\nexit 127\n',{mode:0o755});return{...process.env,PATH:d+':/usr/bin:/bin',NODE_OPTIONS:'--jitless'}}
function receiptCheck(id,receiptPath,before,child,extra={}) {
 const dir=path.join(O,id);fs.mkdirSync(dir);const after=fs.readFileSync(receiptPath);const root=path.dirname(path.dirname(receiptPath));const tool=path.join(root,'tools/check-card-source-alignment.mjs');assert.equal(sha(fs.readFileSync(tool)),current.sha256)
 fs.writeFileSync(path.join(dir,'receipt-before.json'),before);fs.writeFileSync(path.join(dir,'receipt-after.json'),after);fs.writeFileSync(path.join(dir,'stdout'),child.stdout??'');fs.writeFileSync(path.join(dir,'stderr'),child.stderr??'')
 const png=fs.readFileSync(path.join(path.dirname(receiptPath),'cards/cover.png'));fs.writeFileSync(path.join(dir,'cover.png'),png)
 const record={id,synthetic:true,cliExecuted:true,node:process.version,exit:child.status,signal:child.signal,error:child.error?String(child.error):null,toolSourceSha256:sha(fs.readFileSync(tool)),receiptUnchanged:before.equals(after),receiptBeforeSha256:sha(before),receiptAfterSha256:sha(after),pngBytes:png.length,pngSha256:sha(png),pngIhdrSize:`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`,priorCover:JSON.parse(before).cards.find(c=>c.rel==='cards/cover.png'),...extra};rows.push(record);fs.writeFileSync(path.join(dir,'result.json'),JSON.stringify(record,null,2)+'\n');return record
}
function scopeAdd(f){const second=h.addScopeDir(f,'大小事後來呢',{names:['cover','reveal']});h.writeStrictDeliverables(f,{...h.FIRST_SCOPE_ROLE,weekly_event_review:second.descriptor})}
function one(id,fn){const cleanups=[];const t={after:f=>cleanups.push(f)};try{fn(t)}finally{for(const f of cleanups.reverse())f()}}
const envPil=spawnSync('/usr/bin/python3',['-c','import PIL;print(PIL.__version__)'],{encoding:'utf8'});assert.equal(envPil.status,0)
// Every named case is called once. Fixture helper records a fresh synthetic prior through its original CLI.
one('scope-ffmpeg-to-pil',t=>{
 const r=h.rejectAfterDecoderChange(t,{shimPython3:false});const png=path.join(path.dirname(r.receiptPath),'cards/cover.png')
 const ff=spawnSync('/usr/bin/ffmpeg',['-v','error','-i',png,'-f','rawvideo','-pix_fmt','rgba','-']);const pil=spawnSync('/usr/bin/python3',['-c',"from PIL import Image;import sys;sys.stdout.buffer.write(Image.open(sys.argv[1]).convert('RGBA').tobytes())",png]);assert.equal(ff.status,0);assert.equal(pil.status,0);assert.ok(ff.stdout.equals(pil.stdout));assert.equal(ff.stdout.length,16)
 const x=receiptCheck('scope-ffmpeg-to-pil',r.receiptPath,r.beforeReceipt,r.rejected,{externalRawRgbaExact:true,ffmpegRawRgbaSha256:sha(ff.stdout),pilRawRgbaSha256:sha(pil.stdout),rawRgbaBytes:16,pillowVersion:envPil.stdout.trim(),observation:'same RGBA hash and dimensions rejected solely because method family labels differ'})
 fs.writeFileSync(path.join(O,'scope-ffmpeg-to-pil/ffmpeg.rgba'),ff.stdout);fs.writeFileSync(path.join(O,'scope-ffmpeg-to-pil/pillow.rgba'),pil.stdout)
 assert.equal(x.priorCover.hash,sha(ff.stdout));assert.equal(x.exit,1);assert.ok(r.all.includes('ffmpeg_rgba_pixels／rgba_pixels'));assert.ok(x.receiptUnchanged)
})
one('scope-no-external-decoders',t=>{const r=h.rejectAfterDecoderChange(t,{shimPython3:true});const x=receiptCheck('scope-no-external-decoders',r.receiptPath,r.beforeReceipt,r.rejected,{observation:'current implementation falls back to encoded file bytes; cross-method scope stays rejected'});assert.equal(x.exit,1);assert.ok(r.all.includes('file_bytes_fallback'));assert.ok(x.receiptUnchanged)})
for(const [id,all] of [['verify-ffmpeg-to-pil',false],['verify-no-external-decoders',true]])one(id,t=>{
 const {fixture:f,receiptPath,beforeReceipt}=h.makeScopeExtensionFixture(t);const argv=[path.join(f.podcastDir,'tools/check-card-source-alignment.mjs'),'ep52'];const r=spawnSync(process.execPath,argv,{cwd:f.podcastDir,env:shims(t,all),encoding:'utf8',timeout:30000});const x=receiptCheck(id,receiptPath,beforeReceipt,r,{argv:[process.execPath,...argv],observation:all?'ordinary verification rejects encoded-file fallback':'ordinary verification rejects same RGBA family solely on method labels'});assert.equal(x.exit,1);assert.ok((r.stdout+r.stderr).includes('解碼方式不同'));assert.ok(x.receiptUnchanged)
})
for(const [id,change,expected] of [
 ['scope-changed-one-channel',()=>h.makeChangedPixelPng(),'像素已改變'],
 ['scope-changed-dimensions',()=>h.makeRealPng(3,2,[...h.BASE_PIXELS,[10,20,30,255],[40,50,60,255]]),'尺寸已改變']
])one(id,t=>{const {fixture:f,receiptPath,beforeReceipt}=h.makeScopeExtensionFixture(t);scopeAdd(f);fs.writeFileSync(path.join(f.cardDir,'cover.png'),change());const r=h.runScopeExtendDirect(f);const x=receiptCheck(id,receiptPath,beforeReceipt,r,{expectedRejection:expected});assert.equal(x.exit,1);assert.ok((r.stdout+r.stderr).includes(expected));assert.ok(x.receiptUnchanged)})
one('verify-same-pixels-reencoded',t=>{const {fixture:f,receiptPath,beforeReceipt}=h.makeScopeExtensionFixture(t);const before=fs.readFileSync(path.join(f.cardDir,'cover.png'));fs.writeFileSync(path.join(f.cardDir,'cover.png'),h.makeSamePixelDifferentEncodingPng());const r=f.run();const x=receiptCheck('verify-same-pixels-reencoded',receiptPath,beforeReceipt,r,{encodedPngChanged:true,encodedBeforeSha256:sha(before),observation:'same ffmpeg pixel path accepts harmless recompression/metadata without replacing original receipt'});assert.notEqual(x.pngSha256,sha(before));assert.equal(x.exit,0);assert.ok(x.receiptUnchanged)})
assert.equal(rows.length,7)
const result={schema:'c11-current-source-applicability-probe/v1',at:new Date().toISOString(),currentHead:'622f12fde5efd17ece9382f143ab07502617f9fb',sourceChanged:false,synthetic:true,formal:false,legacyReferenceAdopted:false,registeredOriginalTestsRun:0,probeCases:rows.length,rows}
fs.writeFileSync(path.join(O,'results.json'),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify({cases:rows.length,allReceiptPreserved:rows.every(r=>r.receiptUnchanged),sameRgbaExternallyEqual:rows[0].externalRawRgbaExact,exits:rows.map(r=>[r.id,r.exit])},null,2))
