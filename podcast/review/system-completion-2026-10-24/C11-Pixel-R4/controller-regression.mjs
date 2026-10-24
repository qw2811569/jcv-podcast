// Isolated review diagnostics. Production sources and original evidence are read-only.
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { deflateSync } from 'node:zlib'
import { pathToFileURL } from 'node:url'
import {makeOpaqueScope} from './controller-opaque-fixture.mjs'

const O = import.meta.dirname
const C = '/home/chenkuichen/app/jcv-podcast.worktrees/p3-pixel-source-c11-r4-20261024'
const A = '/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024'
const E = path.join(C, 'podcast/review/system-completion-2026-10-24/C11-Pixel-R4')
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
const decoder = await import(pathToFileURL(path.join(C, 'podcast/tools/lib/png-rgba-decoder.mjs')))
if (process.argv[2] === '--classify') {
  try { const d = decoder.decodePngRgba(fs.readFileSync(process.argv[3])); console.log(JSON.stringify({method:d.method,size:d.size,hash:d.hash})); }
  catch (error) { console.error(JSON.stringify({code:error.code,message:error.message})); process.exitCode = error.code === 'PNG_UNSUPPORTED' ? 2 : 1 }
} else {
  const runtime = path.join(O, 'isolated-runtime')
  fs.mkdirSync(runtime)
  process.env.TMPDIR = runtime
  const h = await import(pathToFileURL(path.join(E, 'candidate-test-helpers.diagnostic.mjs')))
  const seal = JSON.parse(fs.readFileSync(path.join(E, 'source-seal.json')))
  const allFiles = dir => fs.readdirSync(dir, {withFileTypes:true}).flatMap(e => e.isDirectory() ? allFiles(path.join(dir,e.name)) : e.isFile() ? [path.join(dir,e.name)] : [])
  const protectedPaths = [...new Set([
    ...seal.source.map(x=>path.join(C,x.path)), ...allFiles(path.join(E,'reference')), ...allFiles(path.join(E,'author')),
    ...['source-seal.json','native-full.diff','source-only.diff','reference-pins.json','work-order.md','C11-prompt.md','candidate-test-helpers.diagnostic.mjs'].map(x=>path.join(E,x)),
    ...['report.md','summary.json','diagnostic-results.json'].map(x=>path.join(A,'podcast/review/system-completion-2026-10-24/C11-pi-source-review',x)),
    path.join(O,'work-order.md'),
    path.join(A,'podcast/tools/check-card-source-alignment.mjs'), path.join(A,'podcast/tools/check-card-source-alignment.test.mjs'),
  ])].sort()
  const pin = file => { const b=fs.readFileSync(file);return {path:file,bytes:b.length,sha256:sha(b)} }
  const before = protectedPaths.map(pin)
  fs.writeFileSync(path.join(O,'pins-before.json'),JSON.stringify(before,null,2)+'\n')
  for (const x of seal.source) {const p=pin(path.join(C,x.path));assert.equal(p.sha256,x.sha256);assert.equal(p.bytes,x.bytes)}
  const expected = Buffer.from('285a8cffc83c14ff1ea046ffdcc81eff','hex')
  // Independent, bit-at-a-time CRC writer (not production's table implementation).
  const chunk = (name,data=Buffer.alloc(0)) => {
    const type=Buffer.from(name); const b=Buffer.concat([type,data]); let crc=0xffffffff
    for (const byte of b) {crc^=byte;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0)}
    const head=Buffer.alloc(4);head.writeUInt32BE(data.length);const tail=Buffer.alloc(4);tail.writeUInt32BE((crc^0xffffffff)>>>0)
    return Buffer.concat([head,b,tail])
  }
  const palettePng = malformed => {
    const header=Buffer.alloc(13);header.writeUInt32BE(2);header.writeUInt32BE(2,4);header[8]=8;header[9]=3
    const colors=malformed?expected.subarray(0,3):Buffer.from([40,90,140,200,60,20,30,160,70,220,200,30])
    return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',header),chunk('PLTE',colors),
      ...(malformed?[chunk('tRNS',Buffer.from([255,128]))]:[]),
      chunk('IDAT',deflateSync(Buffer.from(malformed?[0,0,0,0,0,0]:[0,0,1,0,2,3]))),chunk('IEND')])
  }
  const validPalette=fs.readFileSync(path.join(O,'reference/pi-r2-valid-palette.png')), malformedPalette=fs.readFileSync(path.join(O,'reference/pi-r2-malformed-trns.png'))
  assert.deepEqual(validPalette,palettePng(false));assert.deepEqual(malformedPalette,palettePng(true))
  fs.writeFileSync(path.join(O,'valid-palette.png'),validPalette)
  fs.writeFileSync(path.join(O,'malformed-trns.png'),malformedPalette)
  const rows=[]
  function capture(dir,name,child) {
    fs.writeFileSync(path.join(dir,name+'.stdout'),child.stdout??'')
    fs.writeFileSync(path.join(dir,name+'.stderr'),child.stderr??'')
    const r={exit:child.status,signal:child.signal,error:child.error?String(child.error):null,stdoutSha256:sha(child.stdout??''),stderrSha256:sha(child.stderr??'')}
    fs.writeFileSync(path.join(dir,name+'.json'),JSON.stringify(r,null,2)+'\n');return r
  }
  function shims(dir,all) {
    const shim=path.join(dir,'shims');fs.mkdirSync(shim)
    for(const name of ['ffmpeg','ffprobe',...(all?['python3']:[])])fs.writeFileSync(path.join(shim,name),'#!/bin/sh\nexit 127\n',{mode:0o755})
    return {...process.env,PATH:shim+':/usr/bin:/bin',NODE_OPTIONS:'--jitless'}
  }
  function classify(id,png) {
    const dir=path.join(O,id);fs.mkdirSync(dir);const p=path.join(dir,'input.png');fs.writeFileSync(p,png)
    const child=spawnSync(process.execPath,[import.meta.filename,'--classify',p],{encoding:'utf8',timeout:30000})
    const row={id,kind:'direct-helper',...capture(dir,'decode',child),receipt:'not applicable (pure helper)'};rows.push(row);return row
  }
  function cliCase(id,kind,scope) {
    const dir=path.join(O,id);fs.mkdirSync(dir);const cleanup=[],t={after:fn=>cleanup.push(fn)}
    const row={id,kind:'real-cli',consumer:scope?'scope':'ordinary',issue:kind,synthetic:true,formal:false}
    try {
      const {fixture:f,receiptPath}=kind==='unsupported-cross-method' ? makeOpaqueScope(t,dir) : h.makeScopeExtensionFixture(t)
      for(const x of seal.source)assert.equal(sha(fs.readFileSync(path.join(f.podcastDir,x.path.slice('podcast/'.length)))),x.sha256)
      fs.writeFileSync(path.join(dir,'initial-valid-receipt.json'),fs.readFileSync(receiptPath))
      const prior=JSON.parse(fs.readFileSync(receiptPath));const cover=prior.cards.find(x=>x.rel==='cards/cover.png')
      let png=fs.readFileSync(path.join(f.cardDir,'cover.png'))
      if(kind==='unsupported-cross-method') {
        png=validPalette;fs.writeFileSync(path.join(f.cardDir,'cover.png'),png)
        for(const [tool,args] of [
          ['/usr/bin/ffmpeg',['-v','error','-i',path.join(f.cardDir,'cover.png'),'-f','rawvideo','-pix_fmt','rgba','-']],
          ['/usr/bin/python3',['-c',"from PIL import Image;import sys;im=Image.open(sys.argv[1]);sys.stderr.write(str(im.size));sys.stdout.buffer.write(im.convert('RGBA').tobytes())",path.join(f.cardDir,'cover.png')]],
        ]) {const child=spawnSync(tool,args,{timeout:30000});const name=tool.endsWith('ffmpeg')?'ffmpeg':'pillow';capture(dir,name,child);assert.equal(child.status,0);assert.deepEqual(child.stdout,expected);fs.writeFileSync(path.join(dir,name+'.rgba'),child.stdout)}
        assert.equal(cover.hash,sha(expected));assert.equal(cover.size,'2x2');assert.equal(cover.raw_length,16)
        cover.method='ffmpeg_rgba_pixels';row.oracle={hash:sha(expected),bytes:16,size:'2x2',ffmpegPillowExact:true}
      } else if(kind==='leading-zero-size') cover.size='02x2'
      else if(kind==='malformed-trns') {
        png=malformedPalette;fs.writeFileSync(path.join(f.cardDir,'cover.png'),png)
        cover.method='file_bytes_fallback';cover.hash=sha(png);cover.encoded_length=png.length;delete cover.size;delete cover.raw_length
      } else if(kind==='shape-control') cover.size='1x4'
      else if(kind==='rawlength-control') cover.raw_length=15
      else if(kind==='unknown-control') cover.method='mystery_pixels'
      else if(kind==='crc-control') {png=Buffer.from(png);png[png.length-1]^=1;fs.writeFileSync(path.join(f.cardDir,'cover.png'),png)}
      else if(kind==='pixel-control') {png=Buffer.from(png); /* use a known distinct, valid palette pixel image */
        const py=spawnSync('/usr/bin/python3',['-c',"from PIL import Image;import sys;im=Image.open(sys.argv[1]);im.putpixel((0,0),(41,90,140,255));im.save(sys.argv[1])",path.join(f.cardDir,'cover.png')]);assert.equal(py.status,0);png=fs.readFileSync(path.join(f.cardDir,'cover.png'))}
      fs.writeFileSync(path.join(dir,'current-cover.png'),png)
      const pre=Buffer.from(JSON.stringify(prior,null,2)+'\n');fs.writeFileSync(receiptPath,pre);fs.writeFileSync(path.join(dir,'receipt-before.json'),pre)
      h.commitReceiptOracle(f)
      if(scope) {const added=h.addScopeDir(f,'大小事後來呢',{names:['cover','reveal']});h.writeStrictDeliverables(f,{...h.FIRST_SCOPE_ROLE,weekly_event_review:added.descriptor})}
      const env=kind==='unsupported-cross-method'?shims(dir,false):kind==='malformed-trns'?shims(dir,true):{...process.env,NODE_OPTIONS:'--jitless'}
      const run=(...args)=>spawnSync(process.execPath,[path.join(f.podcastDir,'tools/check-card-source-alignment.mjs'),'ep52',...args],{cwd:f.podcastDir,env,encoding:'utf8',timeout:30000})
      let child
      if(scope) {
        const reason='C11 R4 controller regression '+id
        const probe=run('--record','--scope-extend','--reason',reason);row.probe=capture(dir,'probe',probe)
        const subject=(probe.stdout+probe.stderr).match(/SCOPE_EXTENSION_SUBJECT_SHA256=([a-f0-9]{64})/u)?.[1]
        assert.deepEqual(fs.readFileSync(receiptPath),pre)
        if(probe.status===1) { child=probe;row.rejectionStage='structural-before-review';assert.ok(!/恰好兩份|缺少.*review|missing.*review/iu.test(probe.stdout+probe.stderr)) }
        else { assert.equal(probe.status,2,probe.stdout+probe.stderr);assert.ok(subject)
          const reviews=['Codex','Claude CLI'].map((reviewer,i)=>h.writeScopeReview(f,'synthetic-controller-regression-'+i+'.md',{reviewer,subjectSha:subject}))
          for(const rel of reviews)fs.copyFileSync(path.join(f.epDir,rel),path.join(dir,path.basename(rel)))
          row.syntheticReviewMarkersOnly=true;row.rejectionStage='reviewed-final-consumer'
          child=run('--record','--scope-extend','--reason',reason,...reviews.flatMap(rel=>['--review-evidence',rel])) }

      } else child=run()
      row.cli=capture(dir,'cli',child)
      const post=fs.readFileSync(receiptPath);fs.writeFileSync(path.join(dir,'receipt-after.json'),post)
      row.receiptByteExact=post.equals(pre);row.receiptBeforeSha256=sha(pre);row.receiptAfterSha256=sha(post)
      row.priorCover=cover;row.afterCover=JSON.parse(post).cards.find(x=>x.rel==='cards/cover.png')
      row.cardsBefore=prior.cards.length;row.cardsAfter=JSON.parse(post).cards.length
      row.expectedByContract='reject exit1 and byteexact receipt'
      row.counterexampleReproduced=!kind.endsWith('-control')&&child.status===0
      assert.equal(child.status,1,child.stdout+child.stderr)
      assert.ok(row.receiptByteExact)
      row.harnessChecksPassed=true
    } catch(error) {row.harnessChecksPassed=false;row.error=error.stack??String(error)}
    finally {for(const fn of cleanup.reverse())fn();fs.writeFileSync(path.join(dir,'result.json'),JSON.stringify(row,null,2)+'\n');rows.push(row)}
  }
  const valid=classify('F1-valid-unsupported-classification',validPalette);valid.expectedExit=2;valid.expectedCode='PNG_UNSUPPORTED';valid.harnessChecksPassed=valid.exit===2&&JSON.parse(fs.readFileSync(path.join(O,valid.id,'decode.stderr'),'utf8')).code==='PNG_UNSUPPORTED'
  const malformed=classify('F3-malformed-trns-classification',malformedPalette);malformed.expectedExit=1;malformed.expectedCode='PNG_INVALID';malformed.harnessChecksPassed=malformed.exit===1&&JSON.parse(fs.readFileSync(path.join(O,malformed.id,'decode.stderr'),'utf8')).code==='PNG_INVALID'
  for(const [issue,kind] of [['F1','unsupported-cross-method'],['F2','leading-zero-size'],['F3','malformed-trns']])for(const scope of [false,true])cliCase(issue+'-'+(scope?'scope':'ordinary'),kind,scope)
  for(const kind of ['shape-control','rawlength-control','unknown-control','crc-control','pixel-control'])cliCase(kind,kind,false)
  const after=protectedPaths.map(pin);fs.writeFileSync(path.join(O,'pins-after.json'),JSON.stringify(after,null,2)+'\n')
  const result={node:process.version,registeredOriginalTestsRun:0,fullSuiteRerun:false,originalPi13ObservationRegression:true,rows,protectedInputsUnchanged:JSON.stringify(before)===JSON.stringify(after)}
  fs.writeFileSync(path.join(O,'diagnostic-results.json'),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result,null,2))
  if(rows.some(x=>x.harnessChecksPassed===false)||!result.protectedInputsUnchanged)process.exitCode=1
}
