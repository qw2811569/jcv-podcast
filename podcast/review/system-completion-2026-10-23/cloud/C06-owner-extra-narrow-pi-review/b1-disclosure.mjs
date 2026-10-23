import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import crypto from 'node:crypto'
import assert from 'node:assert/strict'
import { preparePriorDebt, readBoundPriorDebt } from '/home/chenkuichen/app/jcv-podcast.worktrees/p3-c06-owner-extra-review-20261023/podcast/tools/prepare-prior-debt.mjs'
import { authorContext } from '/home/chenkuichen/app/jcv-podcast.worktrees/p3-c06-owner-extra-review-20261023/podcast/tools/lib/podcast-author-context.mjs'

const source = '/home/chenkuichen/app/jcv-podcast.worktrees/p3-c06-owner-extra-review-20261023/podcast'
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'c06-r1-b1-consumer-'))
const relative = 'review/ep66-recording-2026-10-23/packet/source-manifest.json'
const sha = b => crypto.createHash('sha256').update(b).digest('hex')
const put = (rel,b) => { fs.mkdirSync(path.dirname(path.join(root,rel)),{recursive:true}); fs.writeFileSync(path.join(root,rel),b) }
const rawManifest = fs.readFileSync(path.join(source,relative))
const manifest = JSON.parse(rawManifest)
const names = ['published-calls.json','frozen-calls.json','forecast-contracts.json','research-mainline-shadow-issuance.json']
const rawPins = []
put(relative,rawManifest)
for (const name of names) {
  const rows = manifest.files.filter(r => r.path === `ep64/${name}`)
  assert.equal(rows.length,1)
  const row = rows[0], packet = row.packet_path.replace(/^podcast\//u,'')
  const bytes = fs.readFileSync(path.join(source,packet))
  assert.equal(bytes.length,row.bytes); assert.equal(sha(bytes),row.sha256)
  put(packet,bytes)
  rawPins.push({path:packet,bytes:bytes.length,sha256:sha(bytes)})
}
put('episode-registry.json',JSON.stringify({active_episode:'ep66',episodes:{
  ep64:{episode:64,air_date:'2026-10-16',slot_type:'fri',status:'published'},
  ep65:{episode:65,air_date:'2026-10-21',slot_type:'wed',status:'published'},
  ep66:{episode:66,air_date:'2026-10-23',slot_type:'fri',status:'in_production'},
}}))
const make = () => preparePriorDebt({podcastDir:root,episodeArg:'ep66',phase:'research',write:true})
const bind = made => {
  const input={role:'previous_review_context_generated',path:made.path,bytes:made.bytes,sha256:made.sha256,episode:'ep66',air_date:'2026-10-23'}
  put('ep66/cowork/brief.writing.json',JSON.stringify({episode:'ep66',phase:'writing',required_inputs:[input,...made.value.source_receipts]}))
  return input
}
const result={node:process.version,argv:process.argv,root,manifest:{path:relative,bytes:rawManifest.length,sha256:sha(rawManifest)},rawPins}
try {
  const baseline=make();const input=bind(baseline)
  assert.equal(readBoundPriorDebt(root,input).calls.length,5)
  assert.equal(authorContext(root,'ep66','writing').prior_review_index.calls.length,5)
  assert.ok(baseline.value.cash);assert.equal(baseline.value.assertions.actual,null)
  console.log('PACKET_ONLY_CONSUMER_PASS',JSON.stringify({calls:5,cash:baseline.value.cash,actual:null,manifest:result.manifest}))
  fs.unlinkSync(path.join(root,baseline.path))
  const canonicalPins=[]
  for (const name of names) {
    const row=manifest.files.find(r=>r.path===`ep64/${name}`)
    const raw=fs.readFileSync(path.join(root,row.packet_path.replace(/^podcast\//u,'')))
    let bytes=raw
    if(name!=='research-mainline-shadow-issuance.json') {
      const value=JSON.parse(raw);if(value.calls)value.calls=name==='published-calls.json'?[{call_id:'EP64-DISCLOSURE',name:'風險揭露',scored:false}]:[];if(value.contracts)value.contracts=[]
      bytes=Buffer.from(JSON.stringify(value))
    }
    put(`ep64/${name}`,bytes);canonicalPins.push({path:`ep64/${name}`,sha256:sha(bytes)})
  }
  const made=make();const canonicalBound=bind(made)
  assert.equal(made.value.calls.length,5);assert.ok(made.value.cash)
  for(const pin of canonicalPins)assert.equal(sha(fs.readFileSync(path.join(root,pin.path))),pin.sha256,'producer must not rewrite formal source population')
  result.generated={path:made.path,bytes:made.bytes,sha256:made.sha256,calls:made.value.calls.length,cash:made.value.cash,gaps:made.value.gaps}
  result.canonicalPins=canonicalPins
  console.log('CANONICAL_DISCLOSURE_PRODUCER',JSON.stringify(result.generated))
  // This is a positive requirement: a legitimate producer projection with a
  // contextual version gap must be readable. Do NOT catch rejection as success.
  const consumed=readBoundPriorDebt(root,canonicalBound)
  assert.equal(consumed.calls.length,5)
  assert.equal(authorContext(root,'ep66','writing').prior_review_index.calls.length,5)
  result.pass=true
  console.log('CANONICAL_DISCLOSURE_CONSUMER_PASS')
} catch(error) {
  result.pass=false;result.error={message:error.message,stack:error.stack}
  console.error('B1_MATERIAL_RED',error.stack)
  process.exitCode=1
} finally {
  fs.writeFileSync(path.join(import.meta.dirname,'b1-disclosure-result.json'),JSON.stringify(result,null,2)+'\n')
  // The pinned driver reconstructs the fixture; retain only compressed evidence
  // in OUT, not another full packet tree. Never touches other workers' tmp.
  fs.rmSync(root,{recursive:true,force:true})
}
