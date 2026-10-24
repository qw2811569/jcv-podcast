
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import {sealedFutureResearch} from './scope-fixture-extract.mjs'
import {prepareFutureFridayCardFixture} from 'file:///home/chenkuichen/app/jcv-podcast.worktrees/p3-c14-ci-r2-20261024/podcast/tools/testlib/friday-future-authority-fixture.mjs'
import {prepareGenerationFridayCardFixture} from 'file:///home/chenkuichen/app/jcv-podcast.worktrees/p3-c14-ci-r2-20261024/podcast/tools/testlib/friday-generation-authority-fixture.mjs'
import {checkEditorialIntake} from 'file:///home/chenkuichen/app/jcv-podcast.worktrees/p3-c14-ci-r2-20261024/podcast/tools/check-editorial-intake.mjs'
const OUT=path.join(process.cwd(),'podcast/review/system-completion-2026-10-24/C14-CI/controller-verify/closure-negative')
fs.mkdirSync(OUT,{recursive:true})
const hash=raw=>crypto.createHash('sha256').update(raw).digest('hex')
for(const [name,prepare] of [['scope',sealedFutureResearch],['future',prepareFutureFridayCardFixture],['generation',prepareGenerationFridayCardFixture]])test(`real closure source checker positive and four unweakened negatives: ${name}`,async t=>{
 const f=await prepare(t),root=f.root,rows=[]
 const preFile=path.join(root,'ep60/editorial-intake.preclose.json'),postFile=path.join(root,'ep60/editorial-intake.postclose-delta.json')
 const originalPre=fs.readFileSync(preFile),originalPost=fs.readFileSync(postFile),original=JSON.parse(originalPost)
 const packReceipt=original.current_source_receipts.find(row=>row.role==='closing_market_delta'),packFile=path.join(root,packReceipt.path),originalPack=fs.readFileSync(packFile)
 const run=label=>{const r=checkEditorialIntake({podcastDir:root,episodeArg:'ep60',phase:'postclose'});rows.push({label,...r});return r}
 assert.equal(run('positive-valid-closure').status,'PASS')
 const restore=()=>{fs.writeFileSync(preFile,originalPre);fs.writeFileSync(postFile,originalPost);fs.writeFileSync(packFile,originalPack)}
 const repin=(post,file,ref)=>{const bytes=fs.readFileSync(file);ref.sha256=hash(bytes);if('bytes'in ref)ref.bytes=bytes.length;fs.writeFileSync(postFile,JSON.stringify(post,null,2)+'\n')}
 let post=JSON.parse(originalPost),pack=JSON.parse(originalPack);pack.as_of='2026-10-23';pack.session_dates.push('2026-10-23');pack.rows.push({date:'2026-10-23',market:'twse'});fs.writeFileSync(packFile,JSON.stringify(pack,null,2)+'\n');repin(post,packFile,post.current_source_receipts.find(row=>row.role==='closing_market_delta'))
 let r=run('fake-air-date-market-repinned');assert.equal(r.status,'BLOCKED');assert.match(r.errors.join('\n'),/current market pack 必須停在最後完整交易日/u);restore()
 post=JSON.parse(originalPost);const pre=JSON.parse(originalPre);pre.data_cutoff.market_as_of='2026-10-21(Wed)';fs.writeFileSync(preFile,JSON.stringify(pre,null,2)+'\n');repin(post,preFile,post.preclose)
 r=run('stale-preclose-cutoff-repinned');assert.equal(r.status,'BLOCKED');assert.match(r.errors.join('\n'),/before_as_of|市場截點|market_as_of/u);restore()
 post=JSON.parse(originalPost);post.required_rechecks=post.required_rechecks.filter(row=>!row.includes('上市與上櫃'));fs.writeFileSync(postFile,JSON.stringify(post,null,2)+'\n')
 r=run('missing-exact-closure-recheck');assert.equal(r.status,'BLOCKED');assert.match(r.errors.join('\n'),/required_rechecks/u);restore()
 fs.writeFileSync(packFile,Buffer.concat([originalPack,Buffer.from(' ')]));r=run('receipt-byte-sha-drift');assert.equal(r.status,'BLOCKED');assert.match(r.errors.join('\n'),/sha256|SHA|bytes/u);restore()
 fs.writeFileSync(path.join(OUT,`${name}.json`),JSON.stringify({fixture:name,originalPreSha256:hash(originalPre),originalPostSha256:hash(originalPost),rows},null,2)+'\n')
})
