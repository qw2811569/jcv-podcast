import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import { prepareFridayRelease } from './prepare-friday-release.mjs'
import { assertFridayDraftReleaseState } from './render-friday-carousel-draft.mjs'
import { repairRevisionMarker, repairRevisionArchiveRel } from './lib/ep64-repair-revision.mjs'
const sha=v=>crypto.createHash('sha256').update(v).digest('hex'),json=v=>JSON.stringify(v,null,2)+'\n',digest=v=>sha(JSON.stringify(v))
// Synthetic filesystem contracts, never live acceptances or market data.
function fixture(t,{reviewed=false}={}) {
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'friday-revision-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}))
 const write=(rel,raw)=>{fs.mkdirSync(path.dirname(path.join(root,rel)),{recursive:true});fs.writeFileSync(path.join(root,rel),raw)}
 const read=rel=>fs.readFileSync(path.join(root,rel)),hash=rel=>sha(read(rel))
 const receipt='data/card-jobs/ep64/friday-release.jsonl',cardRel='ep64/下週族群風向/card-data.json',htmlRel='ep64/下週族群風向/EP64-下週族群風向.html'
 const leaves=['frozen-calls.json','forecast-contracts.json','published-calls.json','selection-validation-issuance.json',...(reviewed?['reviewed-evaluation-disposition.json']:[])].map(f=>`ep64/${f}`)
 for(const rel of leaves)write(rel,json(rel.includes('published-calls')?{published_at:null,old:true}:{old:true}))
 write(cardRel,json({old:true}));write(htmlRel,'old html')
 const outputs=Object.fromEntries([...leaves,cardRel,htmlRel].map(rel=>[rel,hash(rel)]))
 const oldReceipt=JSON.stringify({stage:'FROZEN',episode:'ep64',outputs})+'\n';write(receipt,oldReceipt)
 const latest='data/card-jobs/ep64/latest.json',oldAccept='data/card-jobs/ep64/draft-acceptance-manual-1234567890abcdef.json'
 const oldReviews=['data/card-jobs/ep64/old-claude.md','data/card-jobs/ep64/old-codex.md']
 for(const rel of oldReviews)write(rel,`synthetic predecessor ${rel}`)
 const origin=json({synthetic:'old plan'}),originSha=sha(origin),originRel=`data/ep64-reviewed-repair/${originSha}/plan.json`,proofRel=`data/ep64-reviewed-repair/${originSha}/deterministic-render.json`
 write(originRel,origin);write(proofRel,json({synthetic:'old render'}))
 write(oldAccept,json({reviews:oldReviews}))
 write(latest,json({draft_acceptance:oldAccept,reviewed_repair_render_proof_sha256:hash(proofRel),manual_draft_confirm_provenance:{claude:{review_sha256:hash(oldReviews[0])},codex:{review_sha256:hash(oldReviews[1])}}}))
 const predecessor={acceptance_sha256:hash(oldAccept),latest_sha256:hash(latest),outputs,plan_sha256:originSha,release_receipt_sha256:hash(receipt)}
 const archive=repairRevisionArchiveRel(predecessor),originals={...outputs,[receipt]:hash(receipt),[latest]:hash(latest),[oldAccept]:hash(oldAccept),[originRel]:hash(originRel),[proofRel]:hash(proofRel),...Object.fromEntries(oldReviews.map(rel=>[rel,hash(rel)]))}
 for(const [rel,value]of Object.entries(originals))write(`${archive}/${value}`,read(rel))
 write(`${archive}/originals.json`,json(originals))
 const marker=repairRevisionMarker({predecessor,packet_sha256:'b'.repeat(64)});write(receipt,oldReceipt+JSON.stringify(marker)+'\n')
 write('tools/episode-types.json',fs.readFileSync(new URL('./episode-types.json',import.meta.url)))
 write('episode-registry.json',json({schema_version:1,active_episode:'ep64',episodes:{ep64:{episode:64,air_date:'2026-10-16',weekday:'fri',slot_type:'fri',status:'in_production',previous_published_episode:'ep63',exception:null}}}))
 const hybrid={synthetic:true},calls=[{call_id:'EP64-2330',code:'2330'}],window={start:'2026-10-19',end:'2026-10-23'}
 const roster={episode:'EP64',drafted_at:'2026-10-16T12:00:00Z',canonical_frozen_calls:null,hybrid_selection_authority:hybrid,calls,q1_research_issuance:{state:'CASH',release_blocker:null}}
 const contracts={episode:'EP64',schema_version:'forecast-contracts-v2',note:'DRAFT：新草稿。契約。',drafted_at:roster.drafted_at,window,benchmark:'profile-specific',evaluation_order:['data_pending','invalidation','threshold','large_hit_upgrade'],profile_snapshots:{},selection_policy:{hybrid_selection_authority:hybrid},contracts:calls}
 const card={episode:'EP64',draft:true,canonical_frozen_calls_sha256:null,generated_from:{},dates:{issued_at:null,drafted_at:roster.drafted_at},hybrid_selection_authority:hybrid}
 write(cardRel,json(card));write(htmlRel,'<html data-draft="true" data-release-ready="false"><body>new draft</body></html>')
 const projection='ep64/下週族群風向/draft-roster-projection.json';write(projection,json({draft_roster:roster,draft_contracts:contracts}))
 const pngs=['01-封面','02-上週開獎','03-籌碼矩陣','04-排行'].map(x=>`下週族群風向/EP64-下週族群風向-${x}.png`)
 for(const rel of pngs)write(`ep64/${rel}`,'synthetic PNG')
 const output=Object.fromEntries([htmlRel.slice(5),...pngs].sort().map(rel=>[rel,hash(`ep64/${rel}`)]))
 const sources={...Object.fromEntries(leaves.map(rel=>[rel,predecessor.outputs[rel]])),[receipt]:hash(receipt)}
 const projections=Object.fromEntries([cardRel,projection].sort().map(rel=>[rel,hash(rel)]))
 const acceptance={schema_version:'friday-draft-acceptance-v1',episode:'ep64',output_sha256:output,subject:digest(output),source_sha256:sources,source_digest:digest(sources),draft_projection:projections,draft_projection_digest:digest(projections),reviews:['data/card-jobs/ep64/claude-review-1.md','data/card-jobs/ep64/codex-review-1.md']}
 const accepted='data/card-jobs/ep64/draft-acceptance-1.json'
 const sign=()=>{for(const rel of acceptance.reviews)write(rel,`CARD_REVIEW_VERDICT: ACCEPT\nCARD_SUBJECT_SHA256: ${acceptance.subject}\nCARD_SOURCE_SHA256: ${acceptance.source_digest}\nCARD_DRAFT_PROJECTION_SHA256: ${acceptance.draft_projection_digest}\n`);write(accepted,json(acceptance))};sign()
 let freezes=0
 const options={podcastDir:root,episodeArg:'ep64',mode:'promote',now:new Date('2026-10-18T02:00:00Z'),clock:()=>new Date('2026-10-18T02:00:00Z'),acceptedPath:accepted,validateDraft:()=>({roster,contracts,window}),
 freezeRunner:()=>{freezes++;write('ep64/published-calls.json',json({published_at:null,card_html_sha256:hash(htmlRel),calls}));write('ep64/selection-validation-issuance.json',json({status:'FROZEN',new:true}));return{code:0,stdout:'',stderr:''}},issuanceFreezer:()=>({status:'FROZEN'})}
 return{root,read,write,hash,receipt,oldReceipt,outputs,predecessor,archive,originals,acceptance,sign,options,run:extra=>prepareFridayRelease({...options,...extra}),freezes:()=>freezes}
}
test('revision replaces only archived predecessor outputs and appends a new active release segment',t=>{
 const f=fixture(t),prefix=f.read(f.receipt).toString(),result=f.run()
 assert.equal(result.status,'PREPARED',result.error);assert.deepEqual(result.calls,['EP64-2330'])
 assert.ok(f.read(f.receipt).toString().startsWith(prefix))
 for(const [rel,value]of Object.entries(f.originals))assert.equal(f.hash(`${f.archive}/${value}`),value,rel)
 assert.equal(f.freezes(),1);assert.equal(f.run().status,'PREPARED');assert.equal(f.freezes(),1)
})
test('revision check is read-only and missing new acceptance prevents replacement',t=>{
 const f=fixture(t),before=f.read(f.receipt).toString(),r=f.run({mode:'check'})
 assert.equal(r.status,'READY',r.error);assert.equal(f.read(f.receipt).toString(),before);assert.equal(f.freezes(),0)
 const noAcceptance=f.run({acceptedPath:null});assert.equal(noAcceptance.status,'BLOCKED');assert.equal(f.read(f.receipt).toString(),before)
})
test('revision refuses sources signed as absent rather than exact predecessor hashes',t=>{
 const f=fixture(t);f.acceptance.source_sha256['ep64/frozen-calls.json']=null;f.acceptance.source_digest=digest(f.acceptance.source_sha256);f.sign()
 const before=f.read(f.receipt).toString(),r=f.run();assert.equal(r.status,'BLOCKED');assert.equal(f.read(f.receipt).toString(),before);assert.equal(f.freezes(),0)
})
test('revision refuses archive drift and leaves all canonical bytes alone',t=>{
 const f=fixture(t),target=`${f.archive}/${f.outputs['ep64/frozen-calls.json']}`;f.write(target,'changed')
 const before=f.read(f.receipt).toString();const r=f.run();assert.equal(r.status,'BLOCKED');assert.equal(f.read(f.receipt).toString(),before);assert.equal(f.freezes(),0)
})
test('revision resumes a crash after frozen output without changing historical receipt prefix',t=>{
 const f=fixture(t),prefix=f.read(f.receipt).toString()
 assert.throws(()=>f.run({onWrite:key=>{if(key==='frozen')throw Error('injected crash')}}),/injected crash/)
 const r=f.run();assert.equal(r.status,'PREPARED',r.error);assert.ok(f.read(f.receipt).toString().startsWith(prefix));assert.equal(f.freezes(),1)
})

test('revision renderer accepts only the archived pre-promotion segment and refuses canonical drift',t=>{
 const f=fixture(t),args={root:f.root,episodeArg:'ep64',epDir:path.join(f.root,'ep64'),html:path.join(f.root,'ep64/下週族群風向/EP64-下週族群風向.html')}
 assert.doesNotThrow(()=>assertFridayDraftReleaseState(args))
 f.write('ep64/frozen-calls.json','unexpected current');assert.throws(()=>assertFridayDraftReleaseState(args))
})
test('revision renderer refuses redraw once new PREPARING starts',t=>{
 const f=fixture(t),args={root:f.root,episodeArg:'ep64',epDir:path.join(f.root,'ep64'),html:path.join(f.root,'ep64/下週族群風向/EP64-下週族群風向.html')}
 fs.appendFileSync(path.join(f.root,f.receipt),JSON.stringify({stage:'PREPARING',episode:'ep64'})+'\n')
 assert.throws(()=>assertFridayDraftReleaseState(args))
})

for(const key of ['forecast','html','card'])test(`revision crash after ${key} safely resumes from signed accepted card`,t=>{
 const f=fixture(t),prefix=f.read(f.receipt).toString()
 assert.throws(()=>f.run({onWrite:written=>{if(written===key)throw Error('injected crash')}}),/injected crash/)
 const r=f.run();assert.equal(r.status,'PREPARED',r.error);assert.ok(f.read(f.receipt).toString().startsWith(prefix));assert.equal(f.freezes(),1)
})
test('revision FROZEN never rolls back a changed snapshot to its archived predecessor',t=>{
 const f=fixture(t);assert.equal(f.run().status,'PREPARED')
 const rel='ep64/published-calls.json';f.write(rel,f.read(`${f.archive}/${f.outputs[rel]}`))
 const before=f.read(f.receipt).toString(),r=f.run()
 assert.equal(r.status,'BLOCKED');assert.equal(f.freezes(),1);assert.equal(f.read(f.receipt).toString(),before)
 assert.equal(f.hash(rel),f.outputs[rel])
})

test('owner revision cannot drop the reviewed projection and leave the old exclusion disposition active',t=>{
 const f=fixture(t,{reviewed:true}),before=f.read(f.receipt).toString(),r=f.run()
 assert.equal(r.status,'BLOCKED');assert.match(r.error,/formal_scoring/)
 assert.equal(f.read(f.receipt).toString(),before);assert.equal(f.freezes(),0)
})
