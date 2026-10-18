import test from 'node:test'
import assert from 'node:assert/strict'
import { selectFridayEquivalenceMode, captureFridaySignedDraft, verifyFridaySignedDraft,
  verifyFridayArtifactTransformation, verifyFridayReleaseEquivalence, readFridayArchiveFile } from './friday-release-equivalence.mjs'

test('future policy is fixed before calls; historical and paid legacy cannot migrate', () => {
  const authority={episode:'ep998',air_date:'2026-10-23',slot_type:'fri',role:'friday_carousel',scope:'research',lane:'research-card',policy_id:'deterministic-equivalence-v1'}
  assert.equal(selectFridayEquivalenceMode({authority,history:{model_calls:0,releases:0,reviews:0}}),'deterministic-equivalence-v1')
  assert.throws(()=>selectFridayEquivalenceMode({authority:{...authority,air_date:'2026-10-16'},history:{model_calls:0,releases:0,reviews:0}}),/FUTURE/)
  assert.throws(()=>selectFridayEquivalenceMode({authority,history:{model_calls:1,releases:0,reviews:0}}),/LEGACY/)
})

test('no partial proof is a complete release verifier', () => {
  assert.throws(()=>verifyFridayReleaseEquivalence({}),/INTEGRATION_PENDING/)
})

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import { deflateSync } from 'node:zlib'
import { renderFridayCarouselHtml } from './friday-carousel-presentation.mjs'
import { HYBRID_QUADRANT_SELECTION_CONTRACT } from './hybrid-quadrant-selection.mjs'
import { expectedFridayReleasePlan } from '../prepare-friday-release.mjs'
const sha=b=>crypto.createHash('sha256').update(b).digest('hex')
const json=x=>Buffer.from(`${JSON.stringify(x,null,2)}\n`)
const ref=(name,b)=>({path:name,sha256:sha(b),bytes:b.length})
const clone=x=>structuredClone(x)

// Solid-colour valid PNGs. No fixture assertion is a real human view or browser replay.
function png(size) {
  const crc=bytes=>{let n=0xffffffff; for(const b of bytes){n^=b;for(let i=0;i<8;i++)n=(n>>>1)^((n&1)?0xedb88320:0)}return (n^0xffffffff)>>>0}
  const chunk=(type,data)=>{const t=Buffer.from(type),header=Buffer.alloc(4),tail=Buffer.alloc(4);header.writeUInt32BE(data.length);tail.writeUInt32BE(crc(Buffer.concat([t,data])));return Buffer.concat([header,t,data,tail])}
  const ihdr=Buffer.alloc(13);ihdr.writeUInt32BE(size);ihdr.writeUInt32BE(size,4);ihdr[8]=8;ihdr[9]=6
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',ihdr),chunk('IDAT',deflateSync(Buffer.alloc((size*4+1)*size))),chunk('IEND',Buffer.alloc(0))])
}
function fixture(t,edit=()=>{}) {
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'friday-equivalence-'))
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}))
  fs.mkdirSync(path.join(root,'tools'))
  fs.copyFileSync(new URL('../episode-types.json',import.meta.url),path.join(root,'tools/episode-types.json'))
  fs.writeFileSync(path.join(root,'episode-registry.json'),json({schema_version:1,active_episode:'ep998',episodes:{ep998:{
    episode:998,air_date:'2026-10-23',weekday:'fri',slot_type:'fri',status:'in_production',previous_published_episode:'ep997',exception:null}}}))
  const authority={episode:'ep998',air_date:'2026-10-23',slot_type:'fri',role:'friday_carousel',scope:'research',lane:'research-card',policy_id:'deterministic-equivalence-v1'}
  const prefix='ep998/下週族群風向/'
  const paths={card:`${prefix}card-data.json`,projection:`${prefix}draft-roster-projection.json`,html:`${prefix}EP998-下週族群風向.html`,
    render_options:`${prefix}render-options.json`,human_process:'evidence/process-input.json',visual_subject:'evidence/visual-input.json',resources:['tools/lib/friday-carousel-presentation.mjs']}
  const hybrid={contract_version:HYBRID_QUADRANT_SELECTION_CONTRACT,copy_bindings:{cover_q1_count:{value:0},cover_non_q1_count:{value:1},cover_kicker:{value:10.2}}}
  const card={schema_version:1,episode:'EP998',draft:true,friday_carousel_variant:'core4',canonical_frozen_calls_sha256:null,
    generated_from:{'scan.json':'f'.repeat(64),'frozen-calls.json':null,'forecast-contracts.json':null},
    q1_research_issuance:{state:'CASH'},hybrid_selection_authority:hybrid,
    dates:{drafted_at:'2026-10-23T12:00:00.000Z',as_of:'2026-10-23',selection_slot_date:'2026-10-23',
      price_start:'2026-10-15',actual_start:'2026-10-19',prediction_start:'2026-10-27',prediction_end:'2026-10-30',
      prediction_sessions:['2026-10-27','2026-10-28','2026-10-29','2026-10-30']},
    score:{source_episode:'EP996',items:[{stock:'9998 合成回顧',slot:'合成',verdict:'中',published_return_pct:10.2,return_basis:'first_trading_day_open_to_last_trading_day_close_total_return'}]},
    ranking:[{code:'9999',name:'合成測試',quadrant:2,status:'新訊號',market:'上市',industry:'合成',foreign_lots:12,trust_lots:13,adjusted_return_pct:10.2}],
    q4_disclosure:null,unknown_field:{null_value:null,array:[1,'x'],opaque:'must remain exact'}}
  const options={revealWindows:{evaluation:{start:'2026-10-19',end:'2026-10-23'},price:{start:'2026-10-15',end:'2026-10-23'}},closedDayNames:{},revealCorrection:null}
  const projection={schema_version:'friday-draft-roster-projection-v1',episode:'EP998',drafted_at:card.dates.drafted_at,
    draft_roster:{episode:'EP998',drafted_at:card.dates.drafted_at,canonical_frozen_calls:null,calls:[{call_id:'EP998-9999',code:'9999'}]},
    draft_contracts:{schema_version:'forecast-contracts-v2',episode:'EP998',drafted_at:card.dates.drafted_at,note:'DRAFT：未升格。原契約。',
      window:{start:'2026-10-27',end:'2026-10-30'},contracts:[{call_id:'EP998-9999',signal:'watch',qualifiers:['keep']}],benchmark:'profile-specific',
      profile_snapshots:{test:{benchmark:'exact original',unknown:{k:1}}},evaluation_order:['data_pending','invalidation','threshold','large_hit_upgrade'],
      selection_policy:{hybrid_selection_authority:hybrid}}}
  const files={ [paths.card]:json(card),[paths.projection]:json(projection),[paths.html]:Buffer.from(renderFridayCarouselHtml(card,options)),
    [paths.render_options]:json(options),[paths.human_process]:json({note:'synthetic human input; no human inspection claimed',status:'pending'}),
    [paths.visual_subject]:json({note:'synthetic view subjects'}),[paths.resources[0]]:fs.readFileSync(new URL('./friday-carousel-presentation.mjs',import.meta.url)) }
  // Existing legal policy/calendar bytes are archived whole, not reduced to call IDs.
  files['ep998/research-mainline-trading-calendar-2026-10-23.json']=fs.readFileSync(new URL('../../ep58/下週族群風向/twse-holiday-schedule.json',import.meta.url))
  files['data/strategy-evaluation/research-mainline-shadow-policy-v3.json']=fs.readFileSync(new URL('../../data/strategy-evaluation/research-mainline-shadow-policy-v3.json',import.meta.url))
  const images=[]
  const names=['01-封面','02-上週開獎','03-籌碼矩陣','04-排行']
  for (const name of names) for (const view of [1080,240]) {
    const file=`${prefix}EP998-下週族群風向-${name}${view===240?'-240':''}.png`,bytes=png(view)
    files[file]=bytes; images.push({...ref(file,bytes),width:view,height:view,view})
  }
  edit({card,projection,files,paths,options})
  const source=Object.fromEntries(Object.entries(files).map(([name,bytes])=>[name,sha(bytes)]))
  for (const name of ['frozen-calls.json','forecast-contracts.json','published-calls.json']) source[`ep998/${name}`]=null
  const output=Object.fromEntries([paths.html,...images.map(x=>x.path)].map(name=>[name.slice(6),sha(files[name])]))
  const projectionMap=Object.fromEntries([paths.card,paths.projection].map(name=>[name,sha(files[name])]))
  const snapshot=captureFridaySignedDraft({authority,files,images,paths,source_sha256:source,output_sha256:output,draft_projection:projectionMap})
  const p=JSON.parse(snapshot.payload)
  const acceptance={schema_version:'friday-draft-acceptance-v2',episode:'ep998',attempt:1,authority:clone(authority),evidence_mode:'deterministic-equivalence-v1',
    draft_evidence:sha(snapshot.payload),subject:p.subject,output_sha256:p.output_sha256,source_digest:p.source_digest,source_sha256:p.source_sha256,
    draft_projection:p.draft_projection,draft_projection_digest:p.draft_projection_digest,reviews:[],review_provenance:{},human_findings:{}}
  const reviews=[],ledgerProvenance={}
  for (const [i,provider] of ['claude','codex'].entries()) {
    const reviewPath=`data/card-jobs/ep998/${provider}-review-1.md`,nonce=String(i+1).repeat(32)
    const findingsBytes=json({schema_version:'friday-human-findings/v1',provider,draft_evidence_sha256:sha(snapshot.payload),
      cards:images.filter(x=>x.view===1080).map(x=>({path:x.path,content:'SYNTHETIC content fixture',numbers:'SYNTHETIC per-number fixture',view_1080:'SYNTHETIC 1080 fixture',view_240:'SYNTHETIC 240 fixture'}))})
    const findingsPath=`evidence/${provider}-findings.json`
    const bytes=Buffer.from(Object.entries({REVIEWER:i===0?'Claude':'Codex',CARD_REVIEW_VERDICT:'ACCEPT',CARD_REVIEW_RUN_NONCE:nonce,
      CARD_SUBJECT_SHA256:p.subject,CARD_SOURCE_SHA256:p.source_digest,CARD_DRAFT_PROJECTION_SHA256:p.draft_projection_digest,
      CARD_DRAFT_EVIDENCE_SHA256:sha(snapshot.payload),CARD_HUMAN_FINDINGS_SHA256:sha(findingsBytes)}).map(([k,v])=>`${k}: ${v}`).join('\n')+'\n')
    const launcherBytes=json({provider,nonce,code:0,note:'SYNTHETIC wrapper fixture, never launched'})
    const provenance={provider,nonce,launcher_code:0,review_sha256:sha(bytes),launcher_sha256:sha(launcherBytes)}
    reviews.push({path:reviewPath,bytes,findingsPath,findingsBytes,launcherBytes})
    acceptance.reviews.push(reviewPath);acceptance.review_provenance[reviewPath]=provenance;ledgerProvenance[reviewPath]=clone(provenance)
    acceptance.human_findings[provider]=ref(findingsPath,findingsBytes)
  }
  const inventory={paths:clone(paths),images:clone(images),files:Object.keys(files)}
  const preparing={episode:'ep998',issued_at:'2026-10-23T13:00:00.000Z',draft_evidence_sha256:sha(snapshot.payload)}
  const plan=expectedFridayReleasePlan({root,episodeArg:'ep998',projection,draftHtml:files[paths.html].toString(),draftCard:card,issuedAt:preparing.issued_at})
  const currentFiles={...snapshot.files,...Object.fromEntries(plan.map(x=>[x.rel,Buffer.from(x.bytes)]))}
  return {snapshot,acceptance,reviews,ledgerProvenance,authority,inventory,root,preparing,currentFiles,paths,plan}
}

test('P1 stage: exact raw signed archive, both original findings and full producer plan; no human or formal result created', t=>{
  const f=fixture(t),before=JSON.stringify(f.acceptance)
  assert.equal(verifyFridaySignedDraft(f).kind,'FRIDAY_SIGNED_DRAFT')
  const proof=verifyFridayArtifactTransformation(f)
  assert.equal(proof.kind,'FRIDAY_ARTIFACT_EQUIVALENCE')
  assert.equal(proof.integration_pending.length,5)
  assert.equal(JSON.stringify(f.acceptance),before)
  assert.equal(proof.REVIEWER,undefined);assert.equal(proof.formal,undefined)
})

test('P2/P3 stage: same durable issued_at gives byte-identical proof after crash/retry; no nonce materialization', t=>{
  const f=fixture(t),first=verifyFridayArtifactTransformation(f)
  // The stage is a read-only proof seam. Actual atomic writes/resume remain producer-owned.
  const resumed=verifyFridayArtifactTransformation(f)
  assert.deepEqual(resumed,first)
  f.preparing.issued_at='2026-10-23T13:01:00.000Z'
  assert.throws(()=>verifyFridayArtifactTransformation(f),/TRANSFORMATION/)
})

for (const [name,mutate,pattern] of [
  ['N1 HTML 10.2 -> 10.3',f=>{f.currentFiles[f.paths.html]=Buffer.from(f.currentFiles[f.paths.html].toString().replace('10.2','10.3'))},/TRANSFORMATION/],
  ['N2 raw card-data whitespace',f=>{f.snapshot.files[f.paths.card]=Buffer.concat([f.snapshot.files[f.paths.card],Buffer.from(' ')])},/SIGNED_BYTES/],
  ['N2 missing original card bytes',f=>{delete f.snapshot.files[f.paths.card]},/INVENTORY/],
  ['N3 unknown semantic field changed',f=>{const c=JSON.parse(f.currentFiles[f.paths.card]);c.unknown_field.array[0]=2;f.currentFiles[f.paths.card]=json(c)},/TRANSFORMATION/],
  ['N3 generated_from unknown raw field',f=>{const c=JSON.parse(f.currentFiles[f.paths.card]);c.generated_from['unreviewed.json']='x';f.currentFiles[f.paths.card]=json(c)},/TRANSFORMATION/],
  ['N4 fake human findings after seal',f=>{f.reviews[0].findingsBytes=Buffer.from(f.reviews[0].findingsBytes.toString().replace('per-number','none'))},/SIGNATURE|SIGNED_BYTES/],
  ['N4 unsigned process changed from pending to pass',f=>{f.snapshot.files[f.paths.human_process]=json({status:'pass',note:'none'})},/SIGNED_BYTES/],
  ['N5 forecast arbitrary profile benchmark',f=>{const c=JSON.parse(f.currentFiles['ep998/forecast-contracts.json']);c.profile_snapshots.test.benchmark='fabricated';f.currentFiles['ep998/forecast-contracts.json']=json(c)},/TRANSFORMATION/],
  ['N5 frozen arbitrary metadata',f=>{const c=JSON.parse(f.currentFiles['ep998/frozen-calls.json']);c.status='self-consistent';f.currentFiles['ep998/frozen-calls.json']=json(c)},/TRANSFORMATION/],
  ['N6 PNG recompression/ancillary bytes',f=>{const p=f.inventory.images[0].path;f.currentFiles[p]=Buffer.concat([f.currentFiles[p],Buffer.from('same pixels, different bytes')])},/TRANSFORMATION/],
  ['N6 240 bytes drift',f=>{const p=f.inventory.images[1].path;f.currentFiles[p]=Buffer.concat([f.currentFiles[p],Buffer.from('x')])},/TRANSFORMATION/],
  ['N7 dropped archive cannot downgrade',f=>{f.snapshot=undefined},/SCHEMA/],
  ['N7 old acceptance cannot downgrade',f=>{f.acceptance.schema_version='friday-draft-acceptance-v1'},/ACCEPTANCE/],
  ['N8 forged nonce',f=>{f.acceptance.review_provenance[f.reviews[0].path].nonce='f'.repeat(32)},/PROVENANCE/],
  ['N8 failed launcher',f=>{f.acceptance.review_provenance[f.reviews[0].path].launcher_code=1},/PROVENANCE/],
  ['N8 launcher original bytes drift',f=>{f.reviews[0].launcherBytes=Buffer.from('forged')},/PROVENANCE/],
  ['N8 original text drift',f=>{f.reviews[0].bytes=Buffer.concat([f.reviews[0].bytes,Buffer.from('edited')])},/PROVENANCE/],
  ['N10 signed process receipt drift',f=>{f.currentFiles[f.paths.human_process]=Buffer.concat([f.currentFiles[f.paths.human_process],Buffer.from(' ')])},/TRANSFORMATION/],
  ['unknown acceptance field',f=>{f.acceptance.skip_numbers=true},/SCHEMA/],
  ['wrong role',f=>{f.authority.role='weekly_taiwan_watch'},/AUTHORITY/],
  ['old date',f=>{f.authority.air_date='2026-10-16'},/FUTURE/],
  ['extra marker',f=>{f.currentFiles[f.paths.html]=Buffer.concat([f.currentFiles[f.paths.html],Buffer.from('data-draft="false"')])},/TRANSFORMATION/],
  ['arbitrary HTML DOM',f=>{f.currentFiles[f.paths.html]=Buffer.concat([f.currentFiles[f.paths.html],Buffer.from('<p>9991</p>')])},/TRANSFORMATION/],
  ['shrunken trusted inventory',f=>{f.inventory.images.pop()},/INVENTORY/],
]) test(name,t=>{const f=fixture(t);mutate(f);assert.throws(()=>verifyFridayArtifactTransformation(f),pattern)})

test('N9 signed HTML with dynamic marker-dependent script cannot acquire archive evidence despite reversible marker hash',t=>{
  assert.throws(()=>fixture(t,({files,paths})=>{files[paths.html]=Buffer.from(files[paths.html].toString().replace('</head>',`<script>if(document.documentElement.getAttribute(['data','draft'].join('-'))==='false')document.body.append('9991')</script></head>`))}),/BLESSED_RENDERER/)
})

test('unknown draft schema refused; unknown fields preserved as bytes rather than reconstructed away',t=>{
  assert.throws(()=>fixture(t,({card,files,paths})=>{card.schema_version=2;files[paths.card]=json(card)}),/CARD_SCHEMA/)
  assert.throws(()=>fixture(t,({files,paths})=>{files[paths.card]=Buffer.from(JSON.stringify(JSON.parse(files[paths.card])))}),/CANONICAL_DRAFT/)
})

test('safe archive reader rejects traversal, symlinks, parent symlinks, hardlinks and changed raw bytes',t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'friday-safe-read-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}))
  const bytes=Buffer.from('signed raw\n');fs.mkdirSync(path.join(root,'archive'));fs.writeFileSync(path.join(root,'archive/a'),bytes)
  assert.deepEqual(readFridayArchiveFile(root,ref('archive/a',bytes)),bytes)
  assert.throws(()=>readFridayArchiveFile(root,ref('../escape',bytes)),/PATH/)
  fs.symlinkSync('a',path.join(root,'archive/link'));assert.throws(()=>readFridayArchiveFile(root,ref('archive/link',bytes)),/ARCHIVE_LINK/)
  fs.symlinkSync('archive',path.join(root,'parent'));assert.throws(()=>readFridayArchiveFile(root,ref('parent/a',bytes)),/ARCHIVE_LINK/)
  fs.linkSync(path.join(root,'archive/a'),path.join(root,'archive/hard'));assert.throws(()=>readFridayArchiveFile(root,ref('archive/hard',bytes)),/ARCHIVE_LINK/)
  fs.unlinkSync(path.join(root,'archive/hard'));fs.writeFileSync(path.join(root,'archive/a'),'drift');assert.throws(()=>readFridayArchiveFile(root,ref('archive/a',bytes)),/SIGNED_BYTES/)
})

test('source raw bytes cannot disagree with the original source map at capture',t=>{
  const f=fixture(t),p=JSON.parse(f.snapshot.payload)
  const source={...p.source_sha256,[f.paths.resources[0]]:'f'.repeat(64)}
  assert.throws(()=>captureFridaySignedDraft({authority:f.authority,files:f.snapshot.files,
    images:p.images,paths:p.paths,source_sha256:source,output_sha256:p.output_sha256,draft_projection:p.draft_projection}),/SOURCE_BYTES/)
})


test('P4 stage: existing legal calendar/profile bytes and unknown metadata remain exact',t=>{
  const f=fixture(t)
  assert.equal(verifyFridayArtifactTransformation(f).kind,'FRIDAY_ARTIFACT_EQUIVALENCE')
  for (const name of ['ep998/research-mainline-trading-calendar-2026-10-23.json','data/strategy-evaluation/research-mainline-shadow-policy-v3.json']) {
    const original=f.currentFiles[name];f.currentFiles[name]=Buffer.concat([original,Buffer.from(' ')])
    assert.throws(()=>verifyFridayArtifactTransformation(f),/TRANSFORMATION/)
    f.currentFiles[name]=original
  }
})

test('canonical files must be explicitly signed absent before future promotion',t=>{
  const f=fixture(t),p=JSON.parse(f.snapshot.payload),source={...p.source_sha256}
  delete source['ep998/published-calls.json']
  assert.throws(()=>captureFridaySignedDraft({authority:f.authority,files:f.snapshot.files,
    images:p.images,paths:p.paths,source_sha256:source,output_sha256:p.output_sha256,draft_projection:p.draft_projection}),/CANONICAL_ABSENCE/)
})

// Re-reading full signed originals and current root is mandatory; no caller
// supplied currentFiles/snapshot or trusted:true may bypass this bounded reader.
test('R2 published archive reader requires exact root originals and original draft authority validation', async t=>{
  const {inspectFridayPublishedEquivalence}=await import('./friday-release-equivalence.mjs')
  assert.equal(typeof inspectFridayPublishedEquivalence,'function')
  const f=fixture(t), archiveRoot=path.join(f.root,'archive')
  const write=(name,bytes)=>{const file=path.join(archiveRoot,name);fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,bytes);return ref(name,bytes)}
  const payloadRef=write('payload.json',f.snapshot.payload)
  for (const [name,bytes] of Object.entries(f.snapshot.files)) write(name,bytes)
  const acceptanceRef=write('acceptance.json',json(f.acceptance))
  const reviewRefs=f.reviews.map((row,i)=>({review:write(row.path,row.bytes),findings:write(row.findingsPath,row.findingsBytes),launcher:write(`evidence/launcher-${i}.json`,row.launcherBytes)}))
  for(const [name,bytes] of Object.entries(f.currentFiles)) {
    const file=path.join(f.root,name);fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,bytes)
  }
  const input={root:f.root,episodeArg:f.authority.episode,archiveRoot,payloadRef,acceptanceRef,reviewRefs,
    authority:f.authority,inventory:f.inventory,ledgerProvenance:f.ledgerProvenance,preparing:f.preparing}
  await assert.rejects(inspectFridayPublishedEquivalence({...input,trusted:true}),/SCHEMA/)
  const card=path.join(archiveRoot,f.paths.card),original=fs.readFileSync(card)
  fs.appendFileSync(card,' ')
  await assert.rejects(inspectFridayPublishedEquivalence(input),/SIGNED_BYTES/)
  fs.writeFileSync(card,original)
  const html=path.join(f.root,f.paths.html),after=fs.readFileSync(html)
  fs.appendFileSync(html,' ')
  await assert.rejects(inspectFridayPublishedEquivalence(input),/SIGNED_BYTES|TRANSFORMATION/)
  fs.writeFileSync(html,after)
  // The original stage fixture intentionally has no independent scanner or
  // mainline authority. It must fail the actual prepare validator, not pass on
  // the plan or a trusted boolean. This is NOT a full positive release fixture.
  await assert.rejects(inspectFridayPublishedEquivalence(input),/DRAFT_AUTHORITY/)
})

test('R2 full verifier stays blocked with explicit durable trust gaps even for a caller trusted flag',()=>{
  assert.throws(()=>verifyFridayReleaseEquivalence({trusted:true,kind:'FRIDAY_PUBLISHED_INSPECTION'}),
    error=>error.code==='INTEGRATION_PENDING' && /ledger\/PREPARING chain readers/u.test(error.message)
      && /five gates and final manifest/u.test(error.message))
})

test('R2 signed source projection uses fixed raw-to-logical adapter and keeps raw refs', t=>{
  const f=fixture(t),p=JSON.parse(f.snapshot.payload)
  const name='episode-registry.json',registry=JSON.parse(fs.readFileSync(path.join(f.root,name)))
  registry.episodes.ep999={...registry.episodes.ep998,episode:999,air_date:'2026-10-30'}
  const bytes=json(registry)
  return import('./friday-source-bindings.mjs').then(({fridaySourceBindingSha})=>{
    const files={...f.snapshot.files,[name]:bytes}
    const source={...p.source_sha256,[name]:fridaySourceBindingSha({root:f.root,episode:'ep998',name,bytes})}
    assert.notEqual(source[name],sha(bytes))
    const captured=captureFridaySignedDraft({authority:f.authority,files,images:p.images,paths:p.paths,
      source_sha256:source,output_sha256:p.output_sha256,draft_projection:p.draft_projection,sourceRoot:f.root})
    assert.deepEqual(JSON.parse(captured.payload).files[name],ref(name,bytes))
  })
})

test('R2 reviewer-owned process is an optional closed addition to stage findings',t=>{
  const f=fixture(t),review=f.reviews[0],finding=JSON.parse(review.findingsBytes)
  finding.process={reviewers:['claude'],audited:['podcast/editorial-method.md'],items:{'CARD-COPY-04':{status:'pass',note:'SYNTHETIC'}},audience:{synthetic:true}}
  review.findingsBytes=json(finding)
  const previous=f.acceptance.human_findings.claude.sha256
  f.acceptance.human_findings.claude=ref(review.findingsPath,review.findingsBytes)
  review.bytes=Buffer.from(review.bytes.toString().replace(previous,sha(review.findingsBytes)))
  f.acceptance.review_provenance[review.path].review_sha256=sha(review.bytes)
  f.ledgerProvenance[review.path]=clone(f.acceptance.review_provenance[review.path])
  assert.equal(verifyFridaySignedDraft(f).kind,'FRIDAY_SIGNED_DRAFT')
})

test('R2 actual producer options retain schema_version/episode raw and cannot rebind another episode',t=>{
 const f=fixture(t),p=JSON.parse(f.snapshot.payload),options=JSON.parse(f.snapshot.files[f.paths.render_options])
 const original={schema_version:'friday-carousel-render-options-v1',episode:'EP998',...options}
 const files={...f.snapshot.files,[f.paths.render_options]:json(original)}
 const capture=()=>captureFridaySignedDraft({authority:f.authority,files,images:p.images,paths:p.paths,source_sha256:{...p.source_sha256,[f.paths.render_options]:sha(files[f.paths.render_options])},output_sha256:p.output_sha256,draft_projection:p.draft_projection,sourceRoot:f.root})
 const snapshot=capture()
 assert.deepEqual(snapshot.files[f.paths.render_options],json(original))
 files[f.paths.render_options]=json({...original,episode:'EP997'})
 assert.throws(capture,/RENDER_OPTIONS/)
})
