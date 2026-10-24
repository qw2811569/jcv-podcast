import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import crypto from 'node:crypto'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import * as h from './candidate-test-helpers.diagnostic.mjs'
const O=path.join(import.meta.dirname,'controller-supported-corrected-fixture'), sha=b=>crypto.createHash('sha256').update(b).digest('hex')
fs.mkdirSync(O)
const root=path.resolve(import.meta.dirname,'../../../..'), source=path.join(root,'podcast/tools/check-card-source-alignment.mjs')
const sourceSha=sha(fs.readFileSync(source)), rows=[]
const expected=Buffer.from('285a8c00c83c14ff1ea046ffdcc81eff','hex')
function capture(dir,name,child){fs.writeFileSync(path.join(dir,name+'.stdout'),child.stdout??'');fs.writeFileSync(path.join(dir,name+'.stderr'),child.stderr??'');return {exit:child.status,signal:child.signal,error:child.error?String(child.error):null,stdoutSha256:sha(child.stdout??''),stderrSha256:sha(child.stderr??'')}}
function one(id,scope){const dir=path.join(O,id);assert.ok(!fs.existsSync(dir),'original run preserved');fs.mkdirSync(dir);const cleanups=[],t={after:f=>cleanups.push(f)};let row={id,synthetic:true,reviewMarkersSynthetic:true,formal:false,sourceSha256:sourceSha,node:process.version};try{
 const {fixture:f,receiptPath}=h.makeScopeExtensionFixture(t)
 assert.equal(sha(fs.readFileSync(path.join(f.podcastDir,'tools/check-card-source-alignment.mjs'))),sourceSha)
 const original=fs.readFileSync(receiptPath);fs.writeFileSync(path.join(dir,'portable-baseline.json'),original)
 const prior=JSON.parse(original);row.external=[]
 for(const card of prior.cards){const png=path.join(f.epDir,card.rel),bytes=fs.readFileSync(png);const ff=spawnSync('/usr/bin/ffmpeg',['-v','error','-i',png,'-f','rawvideo','-pix_fmt','rgba','-']);const pil=spawnSync('/usr/bin/python3',['-c',"from PIL import Image;import sys;im=Image.open(sys.argv[1]);sys.stderr.write(str(im.size));sys.stdout.buffer.write(im.convert('RGBA').tobytes())",png]);assert.equal(ff.status,0);assert.equal(pil.status,0);assert.deepEqual(ff.stdout,expected);assert.deepEqual(pil.stdout,expected);assert.equal(card.hash,sha(expected));assert.equal(card.size,'2x2');const stem=card.rel.replaceAll('/','_');fs.writeFileSync(path.join(dir,stem+'.png'),bytes);fs.writeFileSync(path.join(dir,stem+'.ffmpeg.rgba'),ff.stdout);fs.writeFileSync(path.join(dir,stem+'.pillow.rgba'),pil.stdout);row.external.push({rel:card.rel,rgbaBytes:expected.length,rgbaSha256:sha(expected),ffmpeg:capture(dir,stem+'.ffmpeg',ff),pillow:capture(dir,stem+'.pillow',pil)});card.method='ffmpeg_rgba_pixels'}
 const before=Buffer.from(JSON.stringify(prior,null,2)+'\n');fs.writeFileSync(receiptPath,before);fs.writeFileSync(path.join(dir,'legacy-prior.json'),before);h.commitReceiptOracle(f)
 const shim=fs.mkdtempSync(path.join(os.tmpdir(),'c11-oracle-no-decoders-'));t.after(()=>fs.rmSync(shim,{recursive:true,force:true}));for(const n of ['ffmpeg','ffprobe','python3'])fs.writeFileSync(path.join(shim,n),'#!/bin/sh\nexit 127\n',{mode:0o755})
 const env={...process.env,PATH:shim+':/usr/bin:/bin',NODE_OPTIONS:'--jitless'}
 const run=(...args)=>spawnSync(process.execPath,[path.join(f.podcastDir,'tools/check-card-source-alignment.mjs'),'ep52',...args],{cwd:f.podcastDir,env,encoding:'utf8',timeout:30000})
 let result
 if(scope){const second=h.addScopeDir(f,'大小事後來呢',{names:['cover','reveal']});h.writeStrictDeliverables(f,{...h.FIRST_SCOPE_ROLE,weekly_event_review:second.descriptor});const probe=run('--record','--scope-extend','--reason','C11 synthetic independent CLI oracle');row.reviewProbe=capture(dir,'review-probe',probe);assert.equal(probe.status,2,probe.stdout+probe.stderr);const subject=(probe.stdout+probe.stderr).match(/SCOPE_EXTENSION_SUBJECT_SHA256=([a-f0-9]{64})/u)?.[1];assert.ok(subject,probe.stdout+probe.stderr);assert.deepEqual(fs.readFileSync(receiptPath),before);const reviews=['Codex','Claude CLI'].map((reviewer,i)=>h.writeScopeReview(f,'controller-synthetic-'+i+'.md',{reviewer,subjectSha:subject}));for(const rel of reviews)fs.copyFileSync(path.join(f.epDir,rel),path.join(dir,path.basename(rel)));result=run('--record','--scope-extend','--reason','C11 synthetic independent CLI oracle',...reviews.flatMap(rel=>['--review-evidence',rel]));row.expectedReceiptAppend=true
 }else result=run()
 row.cli=capture(dir,'cli',result);const after=fs.readFileSync(receiptPath);fs.writeFileSync(path.join(dir,'receipt-after.json'),after);row.receiptBeforeSha256=sha(before);row.receiptAfterSha256=sha(after);row.receiptUnchanged=before.equals(after);assert.equal(result.status,0,result.stdout+result.stderr)
 if(scope){const next=JSON.parse(after);for(const beforeCard of prior.cards){const afterCard=next.cards.find(x=>x.rel===beforeCard.rel);assert.ok(afterCard);for(const k of ['rel','hash','size','raw_length'])assert.deepEqual(afterCard[k],beforeCard[k]);assert.equal(beforeCard.method,'ffmpeg_rgba_pixels');assert.equal(afterCard.method,'rgba_pixels')}
 assert.deepEqual(next.render_fingerprint,prior.render_fingerprint);assert.deepEqual(next.audit_history.slice(0,-1),prior.audit_history);for(const [k,v] of Object.entries(prior.template_hashes))assert.equal(next.template_hashes[k],v);for(const [k,v] of Object.entries(prior.source_hashes))if(k!=='deliverables.json')assert.equal(next.source_hashes[k],v);for(const [k,v] of Object.entries(prior.card_roles))assert.equal(next.card_roles[k],v);assert.equal(next.cards.length,prior.cards.length+2);assert.equal(next.audit_history.length,(prior.audit_history?.length??0)+1);row.priorPixelIdentityAndProtectedFieldsExact=true;row.addedCards=2}else assert.ok(row.receiptUnchanged)
 row.pass=true
 }catch(error){row.pass=false;row.error=error.stack??String(error)}finally{for(const f of cleanups.reverse())f();fs.writeFileSync(path.join(dir,'result.json'),JSON.stringify(row,null,2)+'\n');rows.push(row)}}
one('controller-cli-ordinary-no-external',false)
one('controller-cli-scope-no-external',true)
const result={synthetic:true,formal:false,sourceSha256:sourceSha,cases:rows.length,passed:rows.filter(r=>r.pass).length,rows};fs.writeFileSync(path.join(O,'controller-cli-oracles.json'),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result,null,2));if(rows.some(r=>!r.pass))process.exitCode=1
