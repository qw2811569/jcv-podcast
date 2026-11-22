import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import assert from 'node:assert/strict'
import { appendClosureBundle } from '/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024/podcast/tools/lib/closure-witness.mjs'
const OUT=path.dirname(new URL(import.meta.url).pathname),ROOT='/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024'
const R=ROOT+'/podcast/review/system-completion-2026-10-24/C02-official-readback-20261024'
const readback=JSON.parse(fs.readFileSync(R+'/root-direct-official-source-readback.json'))
const audit=JSON.parse(fs.readFileSync(ROOT+'/podcast/review/system-completion-2026-10-23/cloud/closure-authority-audit.json'))
const sha=b=>crypto.createHash('sha256').update(b).digest('hex')
fs.mkdirSync(OUT+'/scratch',{recursive:true})
const scratch=fs.mkdtempSync(OUT+'/scratch/truthful-metadata-')
const results=[]
try {
 for (const mode of ['old-actual-retrieval-date-only-TPEx','fresh-actual-retrieval-date-only-TPEx']) {
  const root=path.join(scratch,mode);fs.mkdirSync(root,{recursive:true});const put=(p,b)=>{fs.mkdirSync(path.dirname(path.join(root,p)),{recursive:true});fs.writeFileSync(path.join(root,p),b);return {path:p,bytes:b.length,sha256:sha(b)}}
  const annual=put('inputs/annual.json',fs.readFileSync(ROOT+'/podcast/tools/fixtures/research-mainline/twse-holiday-schedule-2026.json'))
  assert.equal(annual.sha256,'7644c1a8af784c09f54670fd7413f536b13eb76c54d658058e8873d1aee32117')
  const twse=readback.markets.find(x=>x.market==='twse'),tpex=readback.markets.find(x=>x.market==='tpex')
  const tr=put('inputs/twse.pdf',fs.readFileSync(R+'/twse-existing-authority-url-native.body')),tt=put('inputs/twse.txt',fs.readFileSync(R+'/twse-existing-native-extraction-reused.txt'))
  const pr=put('inputs/tpex.json',fs.readFileSync(R+'/tpex-existing-authority-url-native.body')),pt=put('inputs/tpex.html',fs.readFileSync(R+'/tpex-existing-authority-text.html'))
  assert.deepEqual(fs.readFileSync(path.join(root,pt.path)),Buffer.from(JSON.parse(fs.readFileSync(path.join(root,pr.path))).data.content))
  assert.equal(tr.sha256,twse.sha256);assert.equal(pr.sha256,tpex.sha256)
  const source=(m,issuer,type,id,raw,text,published)=>({issuer,market:m.market,source_type:type,affected_date:'2026-10-23',scope:'FULL_DAY',published_at:published,retrieved_at:mode.startsWith('fresh')?m.freshRetrievedAt:m.oldNativeFetchedAt,url:m.url,id,raw_path:raw.path,raw_bytes:raw.bytes,raw_sha256:raw.sha256,text_path:text.path,text_bytes:text.bytes,text_sha256:text.sha256})
  const manifest={schema_version:'trading-calendar-closure-source-bundle/v2',affected_date:'2026-10-23',full_day:true,annual,previous_generation:null,sources:[source(twse,'Taiwan Stock Exchange','TWSE_CLOSURE_PDF','8a8216d6a0fa351b01a1638507a10203',tr,tt,audit.findings.twse_published_local),source(tpex,'Taipei Exchange','TPEX_CLOSURE_JSON','23117',pr,pt,null)]}
  const bytes=Buffer.from(JSON.stringify(manifest));put('inputs/manifest.json',bytes);let result=null,error=null
  try{result=appendClosureBundle({root,manifestPath:'inputs/manifest.json',expectedSha256:sha(bytes)})}catch(e){error=e.message}
  assert.equal(error,'SOURCE_DATE_OR_SCOPE_INVALID');assert.equal(fs.existsSync(path.join(root,'data/calendar-source-bundles')),false)
  results.push({case:mode,status:'SOURCE_CONTRACT_NOT_REPRESENTABLE',accepted:result!==null,error,truthful_publication_facts:{twse:audit.findings.twse_published_local,tpex_date:audit.findings.tpex_published_local_date,tpex_instant:null,unknown_instant_not_fabricated:true},retrieved_at:manifest.sources.map(x=>({market:x.market,retrieved_at:x.retrieved_at})),raw_pins:[tr,tt,pr,pt,annual],bundle_write_count:0,proof_layer:mode.startsWith('fresh')?'v2 also rejects true fresh TWSE retrieval dated10/24 before reaching TPEx date-only; both constraints independently visible in exact source':'v2 full descriptor shape with TPEx published_at=null, old true retrieved10/23; no synthetic timestamp supplied'})
  console.log(JSON.stringify(results.at(-1)))
 }
 console.log(JSON.stringify({runtime:process.version,cases:results.length,source_mutations:0,canonical_mutations:0,network_calls:0,annual_unchanged:true,source_contract_completion:false}))
 process.exitCode=1
}finally{fs.rmSync(scratch,{recursive:true,force:true})}
