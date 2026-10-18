import test from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {spawnSync} from 'node:child_process'
import {deflateSync} from 'node:zlib'
import {verifyFridayCarouselPng,buildFridayCarouselHumanReceipts,verifyFridayMechanicalRelease} from './friday-mechanical-release.mjs'
const sha=b=>crypto.createHash('sha256').update(b).digest('hex')
const json=x=>Buffer.from(JSON.stringify(x,null,2)+'\n')
const crc=b=>{let n=0xffffffff;for(const byte of b){n^=byte;for(let i=0;i<8;i++)n=(n>>>1)^((n&1)?0xedb88320:0)}return(n^0xffffffff)>>>0}
function chunk(name,b){const t=Buffer.from(name),r=Buffer.alloc(b.length+12);r.writeUInt32BE(b.length);t.copy(r,4);b.copy(r,8);r.writeUInt32BE(crc(Buffer.concat([t,b])),r.length-4);return r}
function png(size,{filter=0,truncate=false}={}){const h=Buffer.alloc(13);h.writeUInt32BE(size);h.writeUInt32BE(size,4);h[8]=8;h[9]=6;const p=Buffer.alloc((size*4+1)*size);for(let i=0;i<size;i++)p[i*(size*4+1)]=filter;return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',h),chunk('IDAT',deflateSync(truncate?p.subarray(0,10):p)),chunk('IEND',Buffer.alloc(0))])}
test('real full PNG decoder accepts 1080 and 240, rejects CRC/truncation/filter/dimension/trailing bytes',()=>{
 for(const size of [1080,240]){
  const raw=png(size);assert.equal(verifyFridayCarouselPng(raw,size).sha256,sha(raw))
  const bad=Buffer.from(raw);bad[40]^=1
  for(const input of [bad,raw.subarray(0,-1),Buffer.concat([raw,Buffer.from('x')]),png(size,{truncate:true}),png(size,{filter:5})])assert.throws(()=>verifyFridayCarouselPng(input,size),/PNG_DECODE/)
  assert.throws(()=>verifyFridayCarouselPng(raw,size===240?1080:240),/PNG_DECODE/)
 }
})
function humanFixture(){
 const episode='ep998',html=`${episode}/下週族群風向/EP998-下週族群風向.html`,draftEvidenceSha='d'.repeat(64),images=[]
 for(let n=1;n<=4;n++)for(const view of [1080,240])images.push({path:`${episode}/下週族群風向/${n}${view===240?'-240':''}.png`,sha256:sha(`${n}/${view}`),view})
 const reviews=['claude','codex'].map(provider=>({provider,path:`data/research-card-jobs/${episode}/${provider}-review-1.md`,bytes:Buffer.from(`SYNTHETIC ${provider} raw original, no model acceptance claimed.\n`),findingsBytes:json({schema_version:'friday-human-findings/v1',provider,draft_evidence_sha256:draftEvidenceSha,
 cards:images.filter(x=>x.view===1080).map(x=>({path:x.path,content:`${provider} content`,numbers:`${provider} numbers`,view_1080:`${provider} 1080`,view_240:`${provider} 240`})),
 process:{reviewers:[provider],audited:[`${episode}/audience-brief.json`,`${provider}-original-audit.md`],items:Object.fromEntries(['CARD-COPY-04','CARD-COPY-05','CARD-ILLO-02','CARD-PROC-01','CARD-PROC-02','CARD-COVER-02','CARD-AUD-01'].map(id=>[id,{status:'pass',note:id==='CARD-COVER-02'?`${provider} original\n主標：合成\n具體錨點：fixture\n觀眾問題：合成\n淘汰平淡候選：合成`:`${provider} ${id} original\nverbatim note.`}])),audience:{synthetic:true,subject:'exact current audience fixture'}}})}))
 return {episode,html,htmlSha:'f'.repeat(64),images,draftEvidenceSha,issuedAt:'2026-10-23T13:00:00.000Z',artifactProof:{path:'data/research-card-jobs/ep998/equivalence-artifacts.json',sha256:'a'.repeat(64),bytes:100},reviews}
}
test('pure human converter retains both original notes and all 1080/240 findings without minting a reviewer',()=>{
 const f=humanFixture(),before=f.reviews.map(x=>x.findingsBytes.toString()),r=buildFridayCarouselHumanReceipts(f)
 assert.deepEqual(r.process.reviews[0].reviewers,['Claude','Codex'])
 assert.equal(r.visual.reviews[0].pngs.length,4)
 for(const who of ['claude','codex']){assert.match(r.process.reviews[0].items['CARD-COPY-04'].note,new RegExp(`${who} CARD-COPY-04 original\\nverbatim note`));assert.match(r.visual.reviews[0].note,new RegExp(`${who} 240`))}
 assert.deepEqual(f.reviews.map(x=>x.findingsBytes.toString()),before)
 assert.equal(r.REVIEWER,undefined)
})
for(const [label,change]of [
 ['one provider twice',f=>f.reviews[1].provider='claude'],
 ['another payload',f=>{const x=JSON.parse(f.reviews[0].findingsBytes);x.draft_evidence_sha256='c'.repeat(64);f.reviews[0].findingsBytes=json(x)}],
 ['one missing card',f=>{const x=JSON.parse(f.reviews[0].findingsBytes);x.cards.pop();f.reviews[0].findingsBytes=json(x)}],
 ['reviewer impersonates pair',f=>{const x=JSON.parse(f.reviews[0].findingsBytes);x.process.reviewers=['claude','codex'];f.reviews[0].findingsBytes=json(x)}],
 ['blocked original',f=>{const x=JSON.parse(f.reviews[0].findingsBytes);x.process.items['CARD-COPY-04'].status='blocked';f.reviews[0].findingsBytes=json(x)}],
 ['empty note',f=>{const x=JSON.parse(f.reviews[0].findingsBytes);x.process.items['CARD-COPY-04'].note=' ';f.reviews[0].findingsBytes=json(x)}],
 ['ineligible n_a',f=>{const x=JSON.parse(f.reviews[0].findingsBytes);x.process.items['CARD-AUD-01'].status='n_a';f.reviews[0].findingsBytes=json(x)}],
 ['audience disagreement',f=>{const x=JSON.parse(f.reviews[0].findingsBytes);x.process.audience.subject='changed';f.reviews[0].findingsBytes=json(x)}],
 ['missing process item',f=>{const x=JSON.parse(f.reviews[0].findingsBytes);delete x.process.items['CARD-AUD-01'];f.reviews[0].findingsBytes=json(x)}],
 ['unknown process item key',f=>{const x=JSON.parse(f.reviews[0].findingsBytes);x.process.items['CARD-AUD-01'].trusted=true;f.reviews[0].findingsBytes=json(x)}]
])test(`pure converter rejects ${label}`,()=>{const f=humanFixture();change(f);assert.throws(()=>buildFridayCarouselHumanReceipts(f),/HUMAN_PROCESS|SCHEMA/)})
test('synchronous reader and real CLI cannot upgrade caller proof or legacy into mechanical authority; zero writes',t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'mechanical-cli-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}))
 const snapshot=()=>fs.readdirSync(root,{recursive:true})
 const before=snapshot()
 assert.throws(()=>verifyFridayMechanicalRelease({root,episodeArg:'ep998',trusted:true}),/SCHEMA/)
 assert.throws(()=>verifyFridayMechanicalRelease({root,episodeArg:'ep64',phase:'artifacts'}),/LEGACY/)
 const cli=new URL('./friday-mechanical-release.mjs',import.meta.url).pathname
 for(const args of [['ep64','--root',root,'--check'],['ep998','--root',root,'--check','--phase','unknown'],['ep998','--root',root,'--check','--audit'],['ep998','--root',root,'--check','--trusted']]){
  const r=spawnSync(process.execPath,[cli,...args],{encoding:'utf8'});assert.notEqual(r.status,0,r.stdout+r.stderr)
 }
 assert.deepEqual(snapshot(),before)
})

test('real visual CLI rejects a forged two-provider mechanical marker without original pair; legacy sign bytes remain intact',t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'mechanical-visual-cli-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}))
 fs.cpSync(new URL('../',import.meta.url),path.join(root,'tools'),{recursive:true})
 fs.symlinkSync(path.resolve(new URL('../../../node_modules',import.meta.url).pathname),path.join(root,'node_modules'),'dir')
 const write=(p,b)=>{fs.mkdirSync(path.dirname(path.join(root,p)),{recursive:true});fs.writeFileSync(path.join(root,p),Buffer.isBuffer(b)?b:json(b))}
 write('episode-registry.json',{schema_version:1,active_episode:'ep60',episodes:{ep60:{episode:60,air_date:'2026-10-23',weekday:'fri',slot_type:'fri',status:'in_production',previous_published_episode:'ep59',exception:null}}})
 // Dynamic import of the actual contract uses fixed code; no fixture validator.
 return import('./episode-contract.mjs').then(async({loadEpisodeContract,buildManifest})=>{
  const descriptor=buildManifest(loadEpisodeContract({podcastDir:root,episodeArg:'ep60'})).artifacts.friday_carousel
  write('ep60/deliverables.json',{episode:60,slot:'fri',artifacts:{friday_carousel:descriptor}})
  for(const name of Object.values(descriptor))write(`ep60/${name}`,name.endsWith('.html')?Buffer.from('<html>synthetic visual fixture</html>'):png(240))
  write('data/research-card-jobs/ep60/owner.json',{schema_version:'research-card-owner/v1',episode:'ep60',role:'friday_carousel',lane:'research-card'})
  const run=args=>spawnSync(process.execPath,[path.join(root,'tools/check-visual-signoff.mjs'),'ep60',...args],{cwd:root,encoding:'utf8'})
  const signed=run(['--sign','Claude／Codex','--scope','下週族群風向','--research-role','friday_carousel'])
  assert.equal(signed.status,0,signed.stdout+signed.stderr)
  assert.equal(run(['--research-role','friday_carousel']).status,0,'legacy visual receipt still uses the original behavior')
  const receipt=JSON.parse(fs.readFileSync(path.join(root,'ep60/visual-signoff.json')))
  receipt.reviews[0].mechanical_transition={schema_version:'friday-carousel-human-materialization/v1',trusted:true}
  write('ep60/visual-signoff.json',receipt)
  const before=fs.readFileSync(path.join(root,'ep60/visual-signoff.json')),bad=run(['--research-role','friday_carousel'])
  assert.notEqual(bad.status,0,bad.stdout+bad.stderr);assert.match(bad.stderr,/carousel mechanical visual.*RAW_MISSING/s)
  assert.doesNotMatch(bad.stderr,/reader load|ERR_REQUIRE_ASYNC_MODULE/)
  assert.deepEqual(fs.readFileSync(path.join(root,'ep60/visual-signoff.json')),before)
 })
})

import { verifyFridayCarouselReviewImages } from './friday-mechanical-release.mjs'
test('full protocol accepts the actual renderer receipt thumbnail layout through exact durable copies; swapped/omitted pairs fail',()=>{
 const directory='data/research-card-jobs/ep60',prefix='ep60/下週族群風向/',expectedLarge=[],files={},images=[]
 const receipt={schema_version:'friday-carousel-draft-render-v1',status:'DRAFT_VISUAL_QA_PASS',episode:'EP60',outputs:{},review_thumbnails_240:{dir:'.tmp/friday-carousel-review/ep60/rendered-SYNTHETIC',files:{}}}
 for(let i=1;i<=4;i++){
  const name=`EP60-card-${i}.png`,large=`${prefix}${name}`,thumb=name.replace('.png','-240.png')
  expectedLarge.push(large)
  files[large]=png(1080,{filter:i-1});receipt.outputs[large]=sha(files[large]);receipt.review_thumbnails_240.files[thumb]=sha(png(240,{filter:i-1}))
 }
 const receiptPath=`${prefix}render-qa.json`,raw=json(receipt),receiptSha=sha(raw);files[receiptPath]=raw
 for(let i=0;i<4;i++){
  const large=expectedLarge[i],small=`${directory}/review-thumbnails/${receiptSha}/${path.posix.basename(large).replace('.png','-240.png')}`
  files[small]=png(240,{filter:i})
  for(const [view,name]of [[1080,large],[240,small]])images.push({path:name,sha256:sha(files[name]),bytes:files[name].length,width:view,height:view,view})
 }
 const input={episode:'ep60',directory,prefix,expectedLarge,images,files}
 assert.equal(verifyFridayCarouselReviewImages(input).length,8)
 const swapped=structuredClone(images);[swapped[1],swapped[3]]=[swapped[3],swapped[1]]
 assert.throws(()=>verifyFridayCarouselReviewImages({...input,images:swapped}),/IMAGES/)
 assert.throws(()=>verifyFridayCarouselReviewImages({...input,images:images.slice(0,-1)}),/IMAGES/)
 const altered={...files,[receiptPath]:Buffer.concat([raw,Buffer.from(' ')])}
 assert.throws(()=>verifyFridayCarouselReviewImages({...input,files:altered}),/IMAGES/)
})
