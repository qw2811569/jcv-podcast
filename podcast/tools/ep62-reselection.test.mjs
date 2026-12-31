import { beforeEach } from 'node:test'
import { setupResearchGate, fakeGateHttp } from './test-support/research-gate-fixture.mjs'
beforeEach(t => { t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-10-19T04:00:00Z') }) })
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { rankR066Pool, buildR066Preflight, validateR066Authority, r066CallProjection, r066CardProjection } from './lib/ep62-reselection.mjs'
const root = path.resolve(import.meta.dirname, '..')
// EP62 was registered and promoted on 2026-10-11, so its live outputs are the new
// bytes. Fixtures that model the pre-registration state read the sealed originals.
const realRegistrationPath = path.join(root, 'data/card-jobs/ep62/friday-reselections.jsonl')
const realRegistration = fs.existsSync(realRegistrationPath) ? JSON.parse(fs.readFileSync(realRegistrationPath, 'utf8').split('\n')[0]) : null
const preRegistrationFile = rel => path.join(root, realRegistration?.original_files?.[rel] ?? rel)
const EP62_ARCHIVE_SKIP = 'EP62 local archive unavailable (gitignored since 2026-10-29); replay not executed'
const hasEp62Archive = fs.existsSync(path.join(root, 'ep62/biaotai-scan.json'))
 && fs.existsSync(path.join(root, 'data/card-jobs/ep62/friday-release.jsonl'))
const RESEARCH_GATE_SKIP = `finmind-research-gate requires Linux (/proc/uptime, /proc/sys/kernel/random/boot_id, /usr/bin/flock); unavailable on ${process.platform}`
const hasResearchGatePlatform = process.platform === 'linux'
 && fs.existsSync('/proc/uptime')
 && fs.existsSync('/proc/sys/kernel/random/boot_id')
 && fs.existsSync('/usr/bin/flock')
let _scan
const getScan = () => (_scan ??= JSON.parse(fs.readFileSync(path.join(root, 'ep62/biaotai-scan.json'))))
const getSourceEvidence = () => getScan().selection_preflight.source_evidence

test('R066 same frozen pool ranks r7 Q2/Q3/Q4 without market retrieval', t => {
 if (!hasEp62Archive) return t.skip(EP62_ARCHIVE_SKIP)
 const ranked = rankR066Pool(getScan())
 assert.deepEqual(ranked.q2, ['6672'])
 assert.deepEqual(ranked.q3.slice(0,2), ['4979','6488'])
 assert.deepEqual(ranked.q4.slice(0,2), ['4763','4915'])
 assert.equal(ranked.q3.length, 4); assert.equal(ranked.q4.length, 15)
})
test('formal historical replay: missing new-seat source is UNKNOWN and cannot be skipped', async t => {
 if (!hasEp62Archive) return t.skip(EP62_ARCHIVE_SKIP)
 const result = await buildR066Preflight({scan: getScan(), sourceEvidence: getSourceEvidence()})
 assert.equal(result.gate, 'FAIL')
 assert.deepEqual(result.quadrants.q2.selected_stock_ids, ['6672'])
 assert.equal(result.quadrants.q3.unknown_stock_id, '6488')
 assert.equal(result.quadrants.q4.unknown_stock_id, '4763')
 assert.equal(result.evaluations['4979'].status, 'PASS')
 assert.equal(result.evaluations['6488'].status, 'UNKNOWN')
 assert(!result.quadrants.q3.selected_stock_ids.includes('2449'))
})
test('R066 authority validates exact LF-inclusive owner line, scan and both policy bytes', t => {
 if (!hasEp62Archive) return t.skip(EP62_ARCHIVE_SKIP)
 assert.equal(validateR066Authority({podcastDir:root, episodeArg:'ep62', issuedAt:'2026-10-11T04:00:00Z', now:new Date('2026-10-11T05:00:00Z')}).ruling_sha256, '82b3770dfc971cae684c54acf1bb3eaf1d3e6f428d8d7fe49d94511bef47e6a3')
})
for (const ep of ['ep60','ep63','ep64']) test(`R066 cannot authorize ${ep}`, () => {
 assert.throws(() => validateR066Authority({podcastDir:root,episodeArg:ep,issuedAt:'2026-10-11T04:00:00Z',now:new Date('2026-10-11T05:00:00Z')}), /R066.*BLOCK/)
})
for (const at of ['2026-10-12T01:00:00Z','2026-10-12T01:00:01Z','2026-10-10T00:00:00Z','invalid']) test(`invalid registration time ${at}`, () => {
 assert.throws(() => validateR066Authority({podcastDir:root,episodeArg:'ep62',issuedAt:at,now:new Date('2026-10-12T02:00:00Z')}), /R066.*BLOCK/)
})

test('R066 resolver and artifact routing exports exist before integration', async () => {
 const m=await import('./lib/ep62-reselection.mjs')
 assert.equal(typeof m.resolveR066Reselection,'function')
 assert.equal(typeof m.freezeR066Reselection,'function')
 const resolver=await import('./lib/friday-copy-amendment.mjs')
 assert.equal(typeof resolver.fridayArtifactFile,'function')
})

test('candidate producer exports append-only preparation and HTML reselection',async()=>{
 const m=await import('./prepare-ep62-reselection.mjs')
 assert.equal(typeof m.prepareEP62Reselection,'function')
 assert.equal(typeof m.renderR066Html,'function')
})

import os from 'node:os'
import { resolveFridayCopyBase, resolveFridayCopy, fridayArtifactFile } from './lib/friday-copy-amendment.mjs'
import { freezeR066Reselection as realFreezeR066Reselection, hashR066File, sha, json } from './lib/ep62-reselection.mjs'
import { prepareEP62Reselection as realPrepareEP62Reselection, renderR066Html } from './prepare-ep62-reselection.mjs'
// Replay the authorized window; do not make fixture behavior depend on wall time.
const prepareEP62Reselection=options=>realPrepareEP62Reselection({now:new Date('2026-10-11T05:00:00Z'),...options})
const freezeR066Reselection=options=>realFreezeR066Reselection({now:new Date('2026-10-11T05:01:00Z'),...options})
// The source is retained registration/archives, independent of the current live copy layer.
// Resolve its immutable inventory once; each isolated fixture still re-verifies copied bytes.
let _retainedSourceBase
const getRetainedSourceBase = () => (_retainedSourceBase ??= resolveFridayCopyBase({podcastDir:root,episodeArg:'ep62',verifyCurrent:false,promotionRecovery:true,copyCleanupRecovery:true}))
function frozenFixture(t) {
 const temp=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'ep62-r066-')))
 t.after(()=>fs.rmSync(temp,{recursive:true,force:true}))
 const base=getRetainedSourceBase()
 const copy=rel=>{const dest=path.join(temp,rel);fs.mkdirSync(path.dirname(dest),{recursive:true});fs.copyFileSync(preRegistrationFile(rel),dest)}
 const files=new Set(['decisions/owner-rulings.jsonl','data/biaotai-policy-q34-r7-2026-10-11.json','data/biaotai-seat-policy-q2-r2-2026-10-11.json',base.chain_path,base.receipt,base.archivedBase,...Object.keys(base.protected_sha256).filter(r=>r.startsWith('ep62/')),base.html,base.card,'ep62/q3-confirmation-shadow-issuance.json','ep62/q3-confirmation-shadow-population.json','ep62/card-process-receipt.json','ep62/visual-signoff.json','ep62/audience-brief.json','card-format-system.md','audience-and-tone.md','voice-profile-奎叔.md'])
 for(const e of base.entries){files.add(e.acceptance.path);files.add(`data/card-jobs/ep62/copy-versions/${e.subject}/receipt.json`);for(const r of e.reviews)files.add(r.path);for(const rel of Object.values(e.before_files))files.add(rel);for(const rel of Object.values(e.after_files))files.add(rel)}
 for(const rel of Object.keys(base.protected_sha256))if(!rel.startsWith('ep62/'))files.add(`data/card-jobs/ep62/copy-versions/base-${base.base_receipt_sha256}/sources/${rel}`)
 for(const a of base.snapshot.assets)files.add(`${path.posix.dirname(base.html)}/${a.file}`)
 for(const rel of ['data/strategy-evaluation/research-mainline-shadow-policy-v3.json','data/strategy-evaluation/research-mainline-shadow-policy-v2.json','data/strategy-evaluation/research-mainline-shadow-policy-v1.json','data/strategy-evaluation/research-mainline-shadow-index.json'])files.add(rel)
 for(const version of [2,3])files.add(JSON.parse(fs.readFileSync(path.join(root,`data/strategy-evaluation/research-mainline-shadow-policy-v${version}.json`))).revision.authority_ref.path)
 for(const rel of files)copy(rel)
 return {temp,base:resolveFridayCopyBase({podcastDir:temp,episodeArg:'ep62'})}
}
function syntheticSource() {
 // Only a test fixture; never persisted in the canonical episode or used as market evidence.
 const source=structuredClone(getSourceEvidence())
 for(const id of ['6488','4763','4915']) {
  const key=`finmind:TaiwanStockPrice:${id}`,original='finmind:TaiwanStockPrice:2449'
  source.request_descriptors[key]={...source.request_descriptors[original],data_id:id}
  source.response_records[key]=structuredClone(source.response_records[original])
  const payload=JSON.parse(source.response_records[key].raw_body);payload.data.forEach(r=>r.stock_id=id);source.response_records[key].raw_body=JSON.stringify(payload)
  source.external_keys.push(key)
 }
 source.external_keys.sort();return source
}
async function acceptedFixture(t) {
 const f=frozenFixture(t),a=await prepareEP62Reselection({podcastDir:f.temp,sourceEvidence:syntheticSource(),render:false})
 const accepted=JSON.parse(fs.readFileSync(path.join(f.temp,a.acceptance_path)))
 for(const reviewer of ['Codex','Claude']) {
  const rel=`data/card-jobs/ep62/test-${reviewer}.md`,text=`REVIEWER: ${reviewer}\nCARD_REVIEW_VERDICT: ACCEPT\nCARD_SUBJECT_SHA256: ${accepted.subject}\nCOPY_VISUAL_1080_240: PASS\nSynthetic test signature only.\n`
  fs.writeFileSync(path.join(f.temp,rel),text);accepted.reviews.push({reviewer,path:rel,sha256:sha(text)})
 }
 fs.writeFileSync(path.join(f.temp,a.acceptance_path),json(accepted))
 return {...f,...a,accepted}
}
test('append-only freeze routes new seats; originals and R064 unchanged; readers work after open',async t => {
 if (!hasEp62Archive) return t.skip(EP62_ARCHIVE_SKIP)
 const f=await acceptedFixture(t),originals=Object.fromEntries(Object.keys(f.base.outputs).map(r=>[r,hashR066File(f.temp,r)]))
 const result=freezeR066Reselection({podcastDir:f.temp,episodeArg:'ep62',acceptedPath:f.acceptance_path,base:f.base})
 assert.equal(result.status,'FROZEN',result.error)
 const v=resolveFridayCopy({podcastDir:f.temp,episodeArg:'ep62'})
 assert.deepEqual(v.snapshot.calls.map(c=>c.code),['6672','4979','6488','4763','4915'])
 assert.deepEqual(v.forecast.contracts.map(c=>c.call_id),['EP62-6672','EP62-4979','EP62-6488','EP62-4763','EP62-4915'])
 for(const id of ['2449','6805','8021'])assert(!v.snapshot.calls.some(c=>c.code===id))
 for(const [rel,value] of Object.entries(originals))assert.equal(hashR066File(f.temp,rel),value,rel)
 assert.equal(JSON.parse(fs.readFileSync(fridayArtifactFile(f.temp,'ep62/published-calls.json'))).calls[2].code,'6488')
})
test('pending Claude ACCEPT and UNKNOWN each block official registration',async t => {
 if (!hasEp62Archive) return t.skip(EP62_ARCHIVE_SKIP)
 const f=frozenFixture(t),a=await prepareEP62Reselection({podcastDir:f.temp,render:false})
 assert.equal(a.status,'PREFLIGHT_BLOCKED')
 assert.equal(freezeR066Reselection({podcastDir:f.temp,episodeArg:'ep62',acceptedPath:a.acceptance_path,base:f.base}).status,'BLOCKED')
 const good=await prepareEP62Reselection({podcastDir:f.temp,sourceEvidence:syntheticSource(),render:false,now:new Date('2026-10-11T05:00:01Z')})
 assert.match(freezeR066Reselection({podcastDir:f.temp,episodeArg:'ep62',acceptedPath:good.acceptance_path,base:f.base}).error,/ACCEPT/)
})
test('writer refuses registration at window open, even with earlier reviewed candidate',async t => {
 if (!hasEp62Archive) return t.skip(EP62_ARCHIVE_SKIP)
 const f=await acceptedFixture(t)
 assert.match(freezeR066Reselection({podcastDir:f.temp,episodeArg:'ep62',acceptedPath:f.acceptance_path,base:f.base,now:new Date('2026-10-12T01:00:00Z')}).error,/opened/)
})
test('any original, new candidate or archive mutation blocks resolver, never rolls back seats',async t => {
 if (!hasEp62Archive) return t.skip(EP62_ARCHIVE_SKIP)
 const f=await acceptedFixture(t)
 assert.equal(freezeR066Reselection({podcastDir:f.temp,episodeArg:'ep62',acceptedPath:f.acceptance_path,base:f.base}).status,'FROZEN')
 const v=resolveFridayCopy({podcastDir:f.temp,episodeArg:'ep62'})
 const targets=[...Object.keys(f.accepted.protected_sha256).filter(r=>r.startsWith('ep62/') && !['ep62/card-process-receipt.json','ep62/visual-signoff.json','ep62/audience-brief.json','ep62/q3-confirmation-shadow-issuance.json','ep62/q3-confirmation-shadow-population.json'].includes(r)),...Object.values(f.accepted.files),...Object.values(v.reselection.files),...Object.values(v.reselection.original_files),v.reselection.acceptance.path,'data/card-jobs/ep62/friday-reselections.jsonl']
 for(const rel of targets){const file=path.join(f.temp,rel),before=fs.readFileSync(file);fs.appendFileSync(file,' ');assert.throws(()=>resolveFridayCopy({podcastDir:f.temp,episodeArg:'ep62'}),undefined,rel);fs.writeFileSync(file,before)}
 const chain=path.join(f.temp,'data/card-jobs/ep62/friday-reselections.jsonl'),raw=fs.readFileSync(chain);fs.unlinkSync(chain)
 assert.throws(()=>resolveFridayCopy({podcastDir:f.temp,episodeArg:'ep62'}),/chain missing/);fs.writeFileSync(chain,raw)
})
import { auditPublicSeatPolicy, legacySeatRankings, R065_POLICY_VERSION } from './lib/biaotai-seat-policy.mjs'
test('r7 episode exception requires actual sealed R066 receipt; every other episode remains blocked',async t => {
 if (!hasEp62Archive) return t.skip(EP62_ARCHIVE_SKIP)
 const f=await acceptedFixture(t)
 assert.equal(freezeR066Reselection({podcastDir:f.temp,episodeArg:'ep62',acceptedPath:f.acceptance_path,base:f.base}).status,'FROZEN')
 const v=resolveFridayCopy({podcastDir:f.temp,episodeArg:'ep62'}),next=structuredClone(getScan())
 next.policy=JSON.parse(fs.readFileSync(path.join(f.temp,'data/biaotai-policy-q34-r7-2026-10-11.json')))
 Object.assign(next.metadata,{policy_version:R065_POLICY_VERSION,policy_sha256:v.reselection.authority.policy_sha256})
 Object.assign(next.provisional_rankings,v.r066_preflight.rankings);next.legacy_seat_rankings=legacySeatRankings(getScan())
 next.r066_receipt_sha256=v.reselection.sha256
 assert.deepEqual(auditPublicSeatPolicy(next,{podcastDir:f.temp}).errors,[])
 for(const ep of [60,61,63]){const bad=structuredClone(next);bad.metadata.episode=ep;assert(auditPublicSeatPolicy(bad,{podcastDir:f.temp}).errors.length)}
 const noProof=structuredClone(next);delete noProof.r066_receipt_sha256;assert(auditPublicSeatPolicy(noProof,{podcastDir:f.temp}).errors.length)
 next.evidence[0].name+='tamper';assert(auditPublicSeatPolicy(next,{podcastDir:f.temp}).errors.length)
})
import { spawnSync } from 'node:child_process'
import { prepareRevealInputs } from './prepare-reveal-inputs.mjs'
function installTools(temp,entries) {
 const seen=new Set()
 const visit=rel=>{
  if(seen.has(rel))return;seen.add(rel)
  const file=path.join(root,rel),text=fs.readFileSync(file,'utf8'),dest=path.join(temp,rel)
  fs.mkdirSync(path.dirname(dest),{recursive:true});fs.copyFileSync(file,dest)
  for(const hit of text.matchAll(/(?:from\s*|import\s*)['"]([^'"]+)['"]/gu))if(hit[1].startsWith('.'))visit(path.posix.normalize(path.posix.join(path.posix.dirname(rel),hit[1])))
 }
 for(const entry of entries)visit(`tools/${entry}.mjs`)
 fs.copyFileSync(path.join(root,'tools/episode-types.json'),path.join(temp,'tools/episode-types.json'))
 fs.mkdirSync(path.join(temp,'data'),{recursive:true});fs.copyFileSync(path.join(root,'data/shared-rules.json'),path.join(temp,'data/shared-rules.json'))
 fs.symlinkSync(path.resolve(root,'../node_modules'),path.join(temp,'node_modules'),'dir')
}
test('real CLI snapshot and EP64 reveal/compute consume five new seats, reject old lock and damaged R066',async t => {
 if (!hasEp62Archive) return t.skip(EP62_ARCHIVE_SKIP)
 const f=await acceptedFixture(t)
 assert.equal(freezeR066Reselection({podcastDir:f.temp,episodeArg:'ep62',acceptedPath:f.acceptance_path,base:f.base}).status,'FROZEN')
 const entries=['verify-published-calls','freeze-published-calls','compute-verdicts','check-definition-lock','init-reveal-adjudication','check-forecast-contracts']
 installTools(f.temp,entries)
 const run=(name,args)=>spawnSync(process.execPath,[path.join(f.temp,'tools',`${name}.mjs`),...args],{encoding:'utf8',timeout:60000})
 for(const name of ['verify-published-calls','freeze-published-calls','check-forecast-contracts']){const r=run(name,['ep62']);assert.equal(r.status,0,r.stdout+r.stderr)}
 const registry=JSON.parse(fs.readFileSync(path.join(root,'episode-registry.json')))
 registry.episodes.ep64={episode:64,air_date:'2026-10-16',weekday:'fri',slot_type:'fri',status:'in_production',previous_published_episode:'ep63',exception:null}
 fs.writeFileSync(path.join(f.temp,'episode-registry.json'),json(registry));fs.mkdirSync(path.join(f.temp,'ep64'))
 const reveal=prepareRevealInputs({podcastDir:f.temp,episodeArg:'ep64',sourceArg:'ep62',priceStart:'2026-10-08',write:true})
 assert.deepEqual(reveal.lock.scoring_population.codes,['6672','4979','6488','4763','4915'])
 for(const name of ['check-definition-lock','init-reveal-adjudication']){const r=run(name,['ep64']);assert.equal(r.status,0,r.stdout+r.stderr)}
 // No performance invented: identity-only synthetic rows leave returns UNKNOWN/data_pending.
 fs.writeFileSync(path.join(f.temp,'ep64/reveal-scan-contract.json'),json({meta:{resolved_end:'2026-10-16'},rows:resolveFridayCopy({podcastDir:f.temp,episodeArg:'ep62'}).snapshot.calls.map(c=>({id:c.code,name:c.name,raw_pct:null,excess_pct:null}))}))
 const computed=run('compute-verdicts',['ep64','--write']);assert.equal(computed.status,0,computed.stdout+computed.stderr)
 const out=JSON.parse(fs.readFileSync(path.join(f.temp,'ep64/verdicts.computed.json')))
 assert.deepEqual(out.results.map(r=>r.code),['6672','4979','6488','4763','4915'])
 for(const id of ['2449','6805','8021'])assert(!out.results.some(r=>r.code===id))
 const old=structuredClone(reveal.lock);old.scoring_population.codes=['6672','4979','2449','6805','8021'];fs.writeFileSync(path.join(f.temp,'ep64/definition-lock.json'),json(old))
 assert.notEqual(run('compute-verdicts',['ep64']).status,0)
 assert.notEqual(run('check-definition-lock',['ep64']).status,0)
})

import { appendR066Publication } from './lib/ep62-reselection.mjs'
test('publication receipts append without rewriting either frozen version; cannot erase history or score old seats',async t => {
 if (!hasEp62Archive) return t.skip(EP62_ARCHIVE_SKIP)
 const f=await acceptedFixture(t)
 assert.equal(freezeR066Reselection({podcastDir:f.temp,episodeArg:'ep62',acceptedPath:f.acceptance_path,base:f.base}).status,'FROZEN')
 let view=resolveFridayCopy({podcastDir:f.temp,episodeArg:'ep62'})
 const original=hashR066File(f.temp,'ep62/published-calls.json'),sealed=hashR066File(f.temp,view.artifact_files['ep62/published-calls.json'])
 const snapshot=structuredClone(view.snapshot),at=new Date().toISOString()
 snapshot.published_at=at;snapshot.published_urls=[];snapshot.scored_population_union=snapshot.calls.map(c=>c.code)
 snapshot.published_versions=[{version:1,published_at:at,url:null,card_html_sha256:snapshot.card_html_sha256,calls:snapshot.scored_population_union,correction:null,proof:{type:'local_seal',verified_at:null}}]
 appendR066Publication({podcastDir:f.temp,effective:view,snapshot})
 view=resolveFridayCopy({podcastDir:f.temp,episodeArg:'ep62'})
 const firstFile=view.artifact_files['ep62/published-calls.json'],firstSHA=hashR066File(f.temp,firstFile)
 const checked=structuredClone(view.snapshot);checked.published_versions[0].proof={type:'url_verified',verified_at:at}
 appendR066Publication({podcastDir:f.temp,effective:view,snapshot:checked})
 view=resolveFridayCopy({podcastDir:f.temp,episodeArg:'ep62'})
 assert.equal(hashR066File(f.temp,firstFile),firstSHA);assert.equal(hashR066File(f.temp,'ep62/published-calls.json'),original)
 assert.equal(hashR066File(f.temp,view.reselection.files['ep62/published-calls.json']),sealed)
 const erased=structuredClone(view.snapshot);erased.published_versions[0].published_at='2026-10-10T00:00:00Z';erased.published_at=erased.published_versions[0].published_at
 assert.throws(()=>appendR066Publication({podcastDir:f.temp,effective:view,snapshot:erased}),/history/)
 const bad=structuredClone(view.snapshot);bad.published_versions[0].calls.push('2449');bad.scored_population_union.push('2449')
 assert.throws(()=>appendR066Publication({podcastDir:f.temp,effective:view,snapshot:bad}),/old seats|history/)
 const lastFile=view.artifact_files['ep62/published-calls.json'];fs.appendFileSync(path.join(f.temp,lastFile),' ')
 assert.throws(()=>resolveFridayCopy({podcastDir:f.temp,episodeArg:'ep62'}),/snapshot drift/)
})

test('R066 formal HARD_BLOCK continues in same ranking; UNKNOWN successor still blocks rather than taking old seat',t => {
 if (!hasEp62Archive) return t.skip(EP62_ARCHIVE_SKIP)
 const source=syntheticSource(),key='finmind:TaiwanStockPrice:6488'
 const payload=JSON.parse(source.response_records[key].raw_body);payload.data.forEach(row=>row.close=100);source.response_records[key].raw_body=JSON.stringify(payload)
 const result=buildR066Preflight({scan: getScan(),sourceEvidence:source})
 assert.equal(result.evaluations['6488'].status,'HARD_BLOCK')
 assert.equal(result.quadrants.q3.unknown_stock_id,result.rankings.q3[2])
 assert.deepEqual(result.quadrants.q3.selected_stock_ids,['4979']);assert.equal(result.gate,'FAIL')
 assert(!result.quadrants.q3.selected_stock_ids.includes('2449'))
})

test('all thirteen R064 consumers explicitly resolve R066; publication writers use append-only snapshots',()=>{
 const consumers=['check-card-process','check-card-source-alignment','check-ep-deliverables','check-card-qa','check-visual-signoff','mark-published','ep-deliverables.check-all','freeze-published-calls','prepare-reveal-inputs','verify-publication','verify-published-calls','run-podcast-card-job','prepare-friday-release']
 for(const name of consumers) {
  const code=fs.readFileSync(path.join(root,'tools',`${name}.mjs`),'utf8')
  assert.match(code,/resolveFridayCopy\(/u,name);assert.match(code,/fridayArtifactFileForPath\(/u,name)
 }
 for(const name of ['mark-published','verify-publication'])assert.match(fs.readFileSync(path.join(root,'tools',`${name}.mjs`),'utf8'),/appendR066Publication\(/u,name)
})

test('real read-only card/release consumers BLOCK damaged R066 instead of reading original seats',async t => {
 if (!hasEp62Archive) return t.skip(EP62_ARCHIVE_SKIP)
 const f=await acceptedFixture(t)
 assert.equal(freezeR066Reselection({podcastDir:f.temp,episodeArg:'ep62',acceptedPath:f.acceptance_path,base:f.base}).status,'FROZEN')
 const entries=['check-card-process','check-card-source-alignment','check-ep-deliverables','check-card-qa','check-visual-signoff','ep-deliverables.check-all','freeze-published-calls','verify-published-calls','prepare-friday-release','run-podcast-card-job']
 installTools(f.temp,entries);fs.copyFileSync(path.join(root,'episode-registry.json'),path.join(f.temp,'episode-registry.json'))
 fs.appendFileSync(path.join(f.temp,'data/card-jobs/ep62/friday-reselections.jsonl'),' ')
 for(const name of entries) {
  const args=name==='check-ep-deliverables'?[path.join(f.temp,'ep62'),'--slot','fri']:name==='run-podcast-card-job'?['--subject','ep62']:['ep62']
  const r=spawnSync(process.execPath,[path.join(f.temp,'tools',`${name}.mjs`),...args],{encoding:'utf8',timeout:60000})
  assert.notEqual(r.status,0,name);assert.match(r.stdout+r.stderr,/R066_RESELECTION BLOCK/u,name+' '+r.stdout+r.stderr)
 }
})


test('F1 sealed resolver permits live method/signoff changes but verifies archived originals and frozen selection',async t => {
 if (!hasEp62Archive) return t.skip(EP62_ARCHIVE_SKIP)
 const f=await acceptedFixture(t)
 assert.equal(freezeR066Reselection({podcastDir:f.temp,episodeArg:'ep62',acceptedPath:f.acceptance_path,base:f.base}).status,'FROZEN')
 const v=resolveFridayCopy({podcastDir:f.temp,episodeArg:'ep62'})
 for(const rel of ['card-format-system.md','audience-and-tone.md','voice-profile-奎叔.md','ep62/card-process-receipt.json','ep62/visual-signoff.json','ep62/audience-brief.json','ep62/q3-confirmation-shadow-issuance.json','ep62/q3-confirmation-shadow-population.json']) {
  fs.appendFileSync(path.join(f.temp,rel),' ')
  assert.deepEqual(resolveFridayCopy({podcastDir:f.temp,episodeArg:'ep62'}).snapshot.calls.map(c=>c.code),v.snapshot.calls.map(c=>c.code),rel)
 }
 const archive=v.reselection.original_files['ep62/visual-signoff.json']
 fs.appendFileSync(path.join(f.temp,archive),' ')
 assert.throws(()=>resolveFridayCopy({podcastDir:f.temp,episodeArg:'ep62'}),/archive|original/)
})
test('F1 registration rejects live method drift before freeze',async t => {
 if (!hasEp62Archive) return t.skip(EP62_ARCHIVE_SKIP)
 const f=await acceptedFixture(t)
 fs.appendFileSync(path.join(f.temp,'card-format-system.md'),' ')
 assert.equal(freezeR066Reselection({podcastDir:f.temp,episodeArg:'ep62',acceptedPath:f.acceptance_path,base:f.base}).status,'BLOCKED')
})
test('F2 disclosure exactly follows new matrix and excludes background seats',async t => {
 if (!hasEp62Archive) return t.skip(EP62_ARCHIVE_SKIP)
 const f=await acceptedFixture(t),pub=JSON.parse(fs.readFileSync(path.join(f.temp,f.files['ep62/published-calls.json']))),card=JSON.parse(fs.readFileSync(path.join(f.temp,f.files[f.base.card])))
 assert.deepEqual(pub.disclosure.map(r=>r.code),card.ranking.map(r=>r.code))
 assert(pub.disclosure.every(r=>r.card_role==='matrix' && r.layer==='retrospective' && r.scored===false && r.is_recommendation===false))
 assert(!pub.disclosure.some(r=>['2449','6805','8021'].includes(r.code)))
})
test('F3 attribution derives q2 entry fields from each selected evidence row, never a same-quadrant template',t => {
 if (!hasEp62Archive) return t.skip(EP62_ARCHIVE_SKIP)
 const altered=structuredClone(getScan()),row=altered.evidence.find(r=>r.stock_id==='6488')
 row.gates.quadrant_1_2={raw_price_stage:'q2',entry_class:'fixture-entry',q2_entry_gate:{rule_id:'fixture-rule'},q2_entry_gate_pass:false}
 const p=buildR066Preflight({scan:altered,sourceEvidence:syntheticSource()})
 const original=JSON.parse(fs.readFileSync(preRegistrationFile('ep62/published-calls.json')))
 const calls=r066CallProjection(altered,p,original),a=calls.find(c=>c.code==='6488').attribution
 assert.deepEqual([a.q2_entry_class,a.q2_entry_rule_id,a.q2_entry_gate_pass],['fixture-entry','fixture-rule',false])
 row.gates.quadrant_1_2.raw_price_stage='q1'
 const b=r066CallProjection(altered,p,original).find(c=>c.code==='6488').attribution
 assert.deepEqual([b.q2_entry_class,b.q2_entry_rule_id,b.q2_entry_gate_pass],[null,null,null])
})
test('F4 cover footer remains original; update appears once on ranking page with actual Taipei date',t => {
 if (!hasEp62Archive) return t.skip(EP62_ARCHIVE_SKIP)
 const html=fs.readFileSync(preRegistrationFile('ep62/下週族群風向/EP62-下週族群風向.html'),'utf8'),p=buildR066Preflight({scan: getScan(),sourceEvidence:syntheticSource()}),card=r066CardProjection(getScan(),p,JSON.parse(fs.readFileSync(preRegistrationFile('ep62/下週族群風向/card-data.json'))))
 for(const [at,date] of [['2026-10-11T15:59:59Z','2026-10-11(Sun)'],['2026-10-11T16:00:00Z','2026-10-12(Mon)']]) {
  const out=renderR066Html(html,card,at),cover=h=>h.match(/<section[^>]*data-role="cover"[\s\S]*?<\/section>/u)[0],foot=h=>h.match(/<div class="foot">[\s\S]*?<\/div>/u)[0]
  assert.equal(foot(cover(out)),foot(cover(html)))
  assert.equal((out.match(/圖卡名單更新/gu)??[]).length,1)
  assert(out.includes(`圖卡名單更新：${date}。`))
  assert.match(out,/<p class="register-note">[^]*圖卡名單更新：/u)
 }
})


import { supplementR066PreflightSources } from './prepare-ep62-reselection.mjs'
test('supplement uses evaluator with exactly required ids, locked dates, frozen benchmark and content-addressed responses',async t => {
 if (!hasEp62Archive) return t.skip(EP62_ARCHIVE_SKIP)
 if (!hasResearchGatePlatform) return t.skip(RESEARCH_GATE_SKIP)
 await setupResearchGate(t)
 const f=frozenFixture(t),source=syntheticSource(),requests=[]
 const result=await supplementR066PreflightSources({podcastDir:f.temp,scan: getScan(),token:'synthetic-fixture-token',fetchImpl:fakeGateHttp(t,async url=>{
  const p=new URL(url).searchParams,id=p.get('data_id');requests.push(id)
  assert.equal(p.get('start_date'),'2025-10-08');assert.equal(p.get('end_date'),'2026-10-09')
  return new Response(source.response_records[`finmind:TaiwanStockPrice:${id}`].raw_body,{status:200})
 })})
 assert.deepEqual(requests,['6488','4763','4915']);assert.equal(result.receipt.gate,'PASS')
 assert.deepEqual(JSON.parse(fs.readFileSync(path.join(f.temp,result.source_path))),result.sourceEvidence)
 for(const record of Object.values(result.receipt.raw_records))assert.equal(hashR066File(f.temp,record.path),record.sha256)
 assert(!JSON.stringify(result.receipt).includes('synthetic-fixture-token'))
})
test('supplement fetches only same-pool required successor after HARD_BLOCK, stops at a real UNKNOWN',async t => {
 if (!hasEp62Archive) return t.skip(EP62_ARCHIVE_SKIP)
 if (!hasResearchGatePlatform) return t.skip(RESEARCH_GATE_SKIP)
 await setupResearchGate(t)
 const f=frozenFixture(t),source=syntheticSource(),requests=[]
 const result=await supplementR066PreflightSources({podcastDir:f.temp,scan: getScan(),token:'synthetic-fixture-token',fetchImpl:fakeGateHttp(t,async url=>{
  const id=new URL(url).searchParams.get('data_id');requests.push(id)
  if(!source.response_records[`finmind:TaiwanStockPrice:${id}`])return new Response('{}',{status:503})
  const payload=JSON.parse(source.response_records[`finmind:TaiwanStockPrice:${id}`].raw_body)
  if(id==='6488')payload.data.forEach(row=>row.close=100)
  return new Response(JSON.stringify(payload),{status:200})
 })})
 assert.deepEqual(requests,['6488','4763','4915',rankR066Pool(getScan()).q3[2]])
 assert.equal(result.receipt.gate,'FAIL');assert(!requests.includes('0050'))
})

// R3 promotion tests deliberately run before the promotion implementation exists.
async function sealedFixture(t) {
 const f=await acceptedFixture(t)
 assert.equal(freezeR066Reselection({podcastDir:f.temp,episodeArg:'ep62',acceptedPath:f.acceptance_path,base:f.base}).status,'FROZEN')
 return {...f,view:resolveFridayCopy({podcastDir:f.temp,episodeArg:'ep62'})}
}
const promotionModule=()=>import('./promote-ep62-reselection.mjs')
test('R3 promotion check is read-only; eleven live outputs become sealed new bytes and route live',async t => {
 if (!hasEp62Archive) return t.skip(EP62_ARCHIVE_SKIP)
 const f=await sealedFixture(t),m=await promotionModule(),before=hashR066File(f.temp,'ep62/published-calls.json')
 assert.equal(m.promoteEP62Reselection({podcastDir:f.temp,check:true}).status,'PASS')
 assert.equal(hashR066File(f.temp,'ep62/published-calls.json'),before)
 const result=m.promoteEP62Reselection({podcastDir:f.temp})
 assert.equal(result.status,'PROMOTED',result.error);assert.equal(result.files.length,11)
 const view=resolveFridayCopy({podcastDir:f.temp,episodeArg:'ep62'})
 assert(view.promotion)
 for(const [rel,digest] of Object.entries(f.view.reselection.outputs)) {
  assert.equal(hashR066File(f.temp,rel),digest)
  assert.equal(fridayArtifactFile(f.temp,rel),path.join(f.temp,rel))
 }
 assert.deepEqual(view.snapshot.calls.map(c=>c.code),['6672','4979','6488','4763','4915'])
 assert.equal(m.promoteEP62Reselection({podcastDir:f.temp}).status,'BLOCKED')
 assert.equal(m.promoteEP62Reselection({podcastDir:f.temp,check:true}).status,'BLOCKED')
})
test('R3 every promoted live file, original, after archive, promotion record and registration tamper BLOCK',async t => {
 if (!hasEp62Archive) return t.skip(EP62_ARCHIVE_SKIP)
 const f=await sealedFixture(t),m=await promotionModule()
 assert.equal(m.promoteEP62Reselection({podcastDir:f.temp}).status,'PROMOTED')
 const targets=[...Object.keys(f.view.reselection.outputs),...Object.values(f.view.reselection.original_files),...Object.values(f.view.reselection.files),m.PROMOTION_LOG,'data/card-jobs/ep62/friday-reselections.jsonl']
 for(const rel of targets) {
  const file=path.join(f.temp,rel),raw=fs.readFileSync(file);fs.appendFileSync(file,' ')
  assert.throws(()=>resolveFridayCopy({podcastDir:f.temp,episodeArg:'ep62'}),undefined,rel)
  fs.writeFileSync(file,raw)
 }
 const file=path.join(f.temp,m.PROMOTION_LOG),raw=fs.readFileSync(file);fs.unlinkSync(file)
 assert.throws(()=>resolveFridayCopy({podcastDir:f.temp,episodeArg:'ep62'}),/promotion/i);fs.writeFileSync(file,raw)
})
test('R3 promotion rejects live drift and newly-created preflight before writing a journal',async t => {
 if (!hasEp62Archive) return t.skip(EP62_ARCHIVE_SKIP)
 const f=await sealedFixture(t),m=await promotionModule()
 for(const rel of ['ep62/published-calls.json','ep62/r066-preflight.json']) {
  const file=path.join(f.temp,rel),raw=fs.existsSync(file)?fs.readFileSync(file):null
  fs.writeFileSync(file,'unexpected')
  assert.equal(m.promoteEP62Reselection({podcastDir:f.temp,check:true}).status,'BLOCKED')
  assert(!fs.existsSync(path.join(f.temp,m.PROMOTION_LOG)))
  if(raw)fs.writeFileSync(file,raw);else fs.unlinkSync(file)
 }
})
test('R3 caught failure rolls back all eleven files; pending journal BLOCKs resolver and safely resumes',async t => {
 if (!hasEp62Archive) return t.skip(EP62_ARCHIVE_SKIP)
 const f=await sealedFixture(t),m=await promotionModule(),old=Object.fromEntries(Object.keys(f.view.reselection.outputs).map(rel=>[rel,fs.existsSync(path.join(f.temp,rel))?hashR066File(f.temp,rel):null]))
 const fail=m.promoteEP62Reselection({podcastDir:f.temp,onWrite:()=>{throw Error('injected interruption')}})
 assert.equal(fail.status,'BLOCKED');assert.match(fail.error,/injected/)
 for(const [rel,digest] of Object.entries(old))assert.equal(fs.existsSync(path.join(f.temp,rel))?hashR066File(f.temp,rel):null,digest)
 assert.throws(()=>resolveFridayCopy({podcastDir:f.temp,episodeArg:'ep62'}),/pending/i)
 assert.equal(m.promoteEP62Reselection({podcastDir:f.temp,check:true}).status,'PASS')
 assert.equal(m.promoteEP62Reselection({podcastDir:f.temp}).status,'PROMOTED')
})
test('R3 pending crash mixture resumes only old/new bytes; third bytes BLOCK without further writes',async t => {
 if (!hasEp62Archive) return t.skip(EP62_ARCHIVE_SKIP)
 const f=await sealedFixture(t),m=await promotionModule()
 m.promoteEP62Reselection({podcastDir:f.temp,onWrite:()=>{throw Error('injected')}})
 const rel='ep62/published-calls.json';fs.copyFileSync(path.join(f.temp,f.view.reselection.files[rel]),path.join(f.temp,rel))
 assert.throws(()=>resolveFridayCopy({podcastDir:f.temp,episodeArg:'ep62'}),/pending/i)
 fs.writeFileSync(path.join(f.temp,'ep62/r066-preflight.json'),'third bytes')
 assert.equal(m.promoteEP62Reselection({podcastDir:f.temp}).status,'BLOCKED')
 assert.equal(hashR066File(f.temp,rel),f.view.reselection.outputs[rel])
 fs.unlinkSync(path.join(f.temp,'ep62/r066-preflight.json'))
 assert.equal(m.promoteEP62Reselection({podcastDir:f.temp}).status,'PROMOTED')
})
test('R3 unpromoted sealed resolver preserves original live files and routes after archives',async t => {
 if (!hasEp62Archive) return t.skip(EP62_ARCHIVE_SKIP)
 const f=await sealedFixture(t)
 assert.equal(fridayArtifactFile(f.temp,'ep62/published-calls.json'),path.join(f.temp,f.view.reselection.files['ep62/published-calls.json']))
 assert.deepEqual(JSON.parse(fs.readFileSync(path.join(f.temp,'ep62/published-calls.json'))).calls.map(c=>c.code),['6672','4979','2449','6805','8021'])
})
test('R3 actual disclosure, scanner cooldown, carousel opening and cowork readers consume new five and exclude background',async t => {
 if (!hasEp62Archive) return t.skip(EP62_ARCHIVE_SKIP)
 const f=await sealedFixture(t),m=await promotionModule(),codes=['6672','4979','6488','4763','4915'],background=['2449','6805','8021']
 assert.equal(m.promoteEP62Reselection({podcastDir:f.temp}).status,'PROMOTED')
 const disclosure=await import('./lib/biaotai-disclosure.mjs')
 const calls=disclosure.readDisclosurePublishedCalls(path.join(f.temp,'ep62/published-calls.json'))
 assert.deepEqual(calls.calls.map(c=>c.code),codes)
 const historical=disclosure.deriveQ4Disclosure(f.temp,{asOf:'2026-10-16',beforeEpisode:'EP64'})
 assert.equal(historical.historical_record.published_count,2)
 const inputs={},lock={scoring_population:{source_published_snapshot:{path:'ep62/published-calls.json',sha256:hashR066File(f.temp,'ep62/published-calls.json')}}}
 const carousel=await import('./render-friday-carousel-draft.mjs')
 assert.deepEqual(carousel.readFridayOpeningCalls({root:f.temp,lock,inputs}).map(c=>c.code),codes)
 const cowork=await import('./build-cowork-brief.mjs')
 assert.deepEqual(cowork.readJsonInput(f.temp,'ep62/published-calls.json','parent_published_calls').value.calls.map(c=>c.code),codes)
 fs.mkdirSync(path.join(f.temp,'ep64'))
 fs.writeFileSync(path.join(f.temp,'ep64/verdicts.computed.json'),json({parent_population:'ep62/published-calls.json',source_contracts:'ep62/forecast-contracts.json',results:calls.calls.map(c=>({call_id:c.call_id,verdict:'data_pending'}))}))
 assert.equal(cowork.resolveFridayCallSources(f.temp,'ep64',null,(role,rel)=>({role,path:rel,sha256:hashR066File(f.temp,rel)})).parent,'ep62/published-calls.json')
 // Separate synthetic publication fixture: promotion itself is not publication.
 const scanner=path.join(f.temp,'scanner');fs.mkdirSync(path.join(scanner,'ep62'),{recursive:true})
 for(const rel of ['published-calls.json','biaotai-scan.json'])fs.copyFileSync(path.join(f.temp,'ep62',rel),path.join(scanner,'ep62',rel))
 const script=`import sys,json\nfrom pathlib import Path\nfrom datetime import date\nsys.path.insert(0,sys.argv[1])\nimport scan_biaotai as s\np=Path(sys.argv[2])\ncalls,_=s.load_published_call_ledger(p,selection_week_end=date(2026,10,16))\nassert not calls, 'unpublished promotion must not cool down'\nf=p/'ep62/published-calls.json'\nd=json.loads(f.read_text()); d['published_at']='2026-10-11T06:00:00Z'; f.write_text(json.dumps(d))\ncalls,_=s.load_published_call_ledger(p,selection_week_end=date(2026,10,16))\nids=[c['stock_id'] for c in calls]\nassert ids==['6672','4979','6488','4763','4915'],ids\nfor c in calls:\n assert s.latest_same_quadrant_call_in_cooldown(calls,stock_id=c['stock_id'],quadrant=c['quadrant'],selection_week_end=date(2026,10,16),complete_weeks=2) is not None\nprint(json.dumps(ids))\n`
 const r=spawnSync('python3',['-c',script,path.join(root,'tools'),scanner],{encoding:'utf8'})
 assert.equal(r.status,0,r.stderr)
 assert.deepEqual(JSON.parse(r.stdout),codes)
 for(const code of background)assert(!r.stdout.includes(code) && !calls.calls.some(c=>c.code===code))
})

test('R3 disclosure timestamp uses Taipei date boundary and rejects malformed timestamps',async()=>{
 const {disclosureIssueDate}=await import('./lib/biaotai-disclosure.mjs')
 assert.equal(disclosureIssueDate('2026-10-11T15:59:59.000Z'),'2026-10-11')
 assert.equal(disclosureIssueDate('2026-10-11T16:00:00.000Z'),'2026-10-12')
 for(const value of ['2026-02-30T00:00:00.000Z','2026-10-11T25:00:00.000Z','2026-10-11T16:00:00','garbage'])assert.throws(()=>disclosureIssueDate(value))
})
test('R3 late failure after all outputs restores absent preflight and every old SHA',async t => {
 if (!hasEp62Archive) return t.skip(EP62_ARCHIVE_SKIP)
 const f=await sealedFixture(t),m=await promotionModule();let written=0
 const result=m.promoteEP62Reselection({podcastDir:f.temp,onWrite:()=>{if(++written===11)throw Error('last-file failure')}})
 assert.equal(result.status,'BLOCKED');assert.equal(written,11)
 for(const item of result.files??[])assert(item)
 for(const [rel,digest] of Object.entries(f.view.reselection.outputs)) {
  const old=f.view.reselection.protected_sha256[rel]
  if(old)assert.equal(hashR066File(f.temp,rel),old)
  else assert(!fs.existsSync(path.join(f.temp,rel)))
 }
 assert.equal(m.promoteEP62Reselection({podcastDir:f.temp}).status,'PROMOTED')
})
test('R3 promotion journal self-rehash, seal mutation, truncation and deletion remain BLOCKED',async t => {
 if (!hasEp62Archive) return t.skip(EP62_ARCHIVE_SKIP)
 const f=await sealedFixture(t),m=await promotionModule()
 assert.equal(m.promoteEP62Reselection({podcastDir:f.temp}).status,'PROMOTED')
 const file=path.join(f.temp,m.PROMOTION_LOG),raw=fs.readFileSync(file),rows=raw.toString().trimEnd().split('\n').map(JSON.parse)
 rows[1].at='2026-10-11T05:25:00.000Z';delete rows[1].sha256;rows[1].sha256=sha(JSON.stringify(rows[1]))
 fs.writeFileSync(file,rows.map(JSON.stringify).join('\n')+'\n')
 assert.throws(()=>resolveFridayCopy({podcastDir:f.temp,episodeArg:'ep62'}),/promotion/i)
 fs.writeFileSync(file,raw)
 const seal=path.join(f.temp,'data/card-jobs/ep62/promotion-seals/2.json'),before=fs.readFileSync(seal)
 fs.appendFileSync(seal,' ');assert.throws(()=>resolveFridayCopy({podcastDir:f.temp,episodeArg:'ep62'}),/promotion/i);fs.writeFileSync(seal,before)
 fs.writeFileSync(file,raw.toString().split('\n')[0]+'\n');assert.throws(()=>resolveFridayCopy({podcastDir:f.temp,episodeArg:'ep62'}),/promotion/i);fs.writeFileSync(file,raw)
 fs.unlinkSync(seal);assert.throws(()=>resolveFridayCopy({podcastDir:f.temp,episodeArg:'ep62'}),/promotion/i)
})
test('R3 protected draft projection remains original and tampering it BLOCKs after promotion',async t => {
 if (!hasEp62Archive) return t.skip(EP62_ARCHIVE_SKIP)
 const f=await sealedFixture(t),m=await promotionModule(),rel='ep62/下週族群風向/draft-roster-projection.json',before=hashR066File(f.temp,rel)
 assert.equal(m.promoteEP62Reselection({podcastDir:f.temp}).status,'PROMOTED')
 assert.equal(hashR066File(f.temp,rel),before)
 fs.appendFileSync(path.join(f.temp,rel),' ')
 assert.throws(()=>resolveFridayCopy({podcastDir:f.temp,episodeArg:'ep62'}))
})
test('R3 pending --check is read-only even on third bytes; dangling live symlink BLOCKs',async t => {
 if (!hasEp62Archive) return t.skip(EP62_ARCHIVE_SKIP)
 const f=await sealedFixture(t),m=await promotionModule(),rel='ep62/r066-preflight.json',file=path.join(f.temp,rel)
 fs.symlinkSync('/missing-r066-fixture-target',file)
 assert.equal(m.promoteEP62Reselection({podcastDir:f.temp,check:true}).status,'BLOCKED')
 assert(fs.lstatSync(file).isSymbolicLink());fs.unlinkSync(file)
 m.promoteEP62Reselection({podcastDir:f.temp,onWrite:()=>{throw Error('pending fixture')}})
 const pub='ep62/published-calls.json';fs.copyFileSync(path.join(f.temp,f.view.reselection.files[pub]),path.join(f.temp,pub))
 fs.writeFileSync(file,'third bytes')
 const before=fs.readFileSync(path.join(f.temp,m.PROMOTION_LOG))
 assert.equal(m.promoteEP62Reselection({podcastDir:f.temp,check:true}).status,'BLOCKED')
 assert.equal(fs.readFileSync(file,'utf8'),'third bytes')
 assert.equal(hashR066File(f.temp,pub),f.view.reselection.outputs[pub])
 assert.deepEqual(fs.readFileSync(path.join(f.temp,m.PROMOTION_LOG)),before)
})
test('R3 promoted formal card checker accepts exact sealed subject and rejects mutated live card',async t => {
 if (!hasEp62Archive) return t.skip(EP62_ARCHIVE_SKIP)
 const f=await sealedFixture(t),m=await promotionModule()
 assert.equal(m.promoteEP62Reselection({podcastDir:f.temp}).status,'PROMOTED')
 const {validateFormalScannerProvenance}=await import('./lib/biaotai-formal-provenance.mjs')
 const options={episodeDir:path.join(f.temp,'ep62'),cardDataPath:path.join(f.temp,f.base.card)}
 assert.equal(validateFormalScannerProvenance(options).lane,'r066_frozen_evidence_reselection')
 fs.appendFileSync(options.cardDataPath,' ')
 assert.throws(()=>validateFormalScannerProvenance(options))
})

// R4: exercise readers against a sealed, promoted fixture; canonical bytes stay untouched.
import { freezeSelectionValidation, buildSelectionValidationReport } from './selection-validation.mjs'
import { issueShadow, settleShadow, reportShadow } from './q3-confirmation-shadow.mjs'
const r4copy=(target,rel)=>{fs.mkdirSync(path.dirname(path.join(target,rel)),{recursive:true});fs.copyFileSync(path.join(root,rel),path.join(target,rel))}
test('R4 warning reader accepts registered R066, binds original issuance and never rewrites it',async t => {
 if (!hasEp62Archive) return t.skip(EP62_ARCHIVE_SKIP)
 const f=await sealedFixture(t),m=await promotionModule();m.promoteEP62Reselection({podcastDir:f.temp})
 r4copy(f.temp,'data/strategy-evaluation/warning-confirmation-shadow-policy-v1.json')
 const rel='ep62/selection-validation-issuance.json',before=hashR066File(f.temp,rel)
 assert.equal(freezeSelectionValidation({podcastDir:f.temp,episodeArg:'ep62',now:new Date('2026-10-17T00:00:00Z')}).status,'FROZEN')
 assert.equal(hashR066File(f.temp,rel),before)
 const archive=f.view.reselection.original_files[rel];fs.appendFileSync(path.join(f.temp,archive),' ')
 assert.throws(()=>freezeSelectionValidation({podcastDir:f.temp,episodeArg:'ep62'}),/archive|original|drift|原件/)
})
test('R4 EP64 warning report uses only new public five, with registered R066 provenance',async t => {
 if (!hasEp62Archive) return t.skip(EP62_ARCHIVE_SKIP)
 const f=await sealedFixture(t),m=await promotionModule();m.promoteEP62Reselection({podcastDir:f.temp})
 r4copy(f.temp,'data/strategy-evaluation/warning-confirmation-shadow-policy-v1.json')
 for(let n=40;n<=60;n+=2)for(const file of ['biaotai-scan','published-calls','forecast-contracts','selection-validation-issuance','reveal-scan-contract','verdicts.computed']) {
  const rel=`ep${n}/${file}.json`;if(fs.existsSync(path.join(root,rel)))r4copy(f.temp,rel)
 }
 // Real EP62 reveal concerns EP60 and is immutable input, while EP64 outcome below is synthetic.
 r4copy(f.temp,'ep62/reveal-scan-contract.json');r4copy(f.temp,'ep62/verdicts.computed.json')
 fs.mkdirSync(path.join(f.temp,'ep64'))
 fs.writeFileSync(path.join(f.temp,'ep64/reveal-scan-contract.json'),json({meta:{resolved_end:'2026-10-16',observation_window:{start:'2026-10-12',end:'2026-10-16'},price_window:{start:'2026-10-08',end:'2026-10-16'}}}))
 const contracts=f.view.forecast.contracts
 fs.writeFileSync(path.join(f.temp,'ep64/verdicts.computed.json'),json({parent_population:'ep62/published-calls.json',results:f.view.snapshot.calls.map(c=>({call_id:c.call_id,code:c.code,quadrant:c.quadrant,issuance_profile:contracts.find(x=>x.call_id===c.call_id).contract_profile,baseline_verdict:'平手',verdict:'平手'}))}))
 const report=buildSelectionValidationReport({podcastDir:f.temp,episodeArg:'ep64',now:new Date('2026-10-17T00:00:00Z')})
 assert.deepEqual(report.calls.filter(x=>x.source_episode==='ep62').map(c=>c.code),['6672','4979','6488','4763','4915'])
 assert.equal(report.prospective.cohorts.find(c=>c.episode==='ep62').reselection.entry_sha256,f.view.reselection.sha256)
})
test('R4 Q3 old experiment replays originals, appends explicit live note and retains old paired comparator',async t => {
 if (!hasEp62Archive) return t.skip(EP62_ARCHIVE_SKIP)
 const f=await sealedFixture(t),m=await promotionModule();m.promoteEP62Reselection({podcastDir:f.temp})
 for(const rel of ['data/strategy-evaluation/q3-confirmation-shadow-policy-v1.json','data/strategy-evaluation/q3-confirmation-shadow-index.jsonl','episode-registry.json','ep60/biaotai-scan.json','ep62/research-mainline-trading-calendar-2026-10-09.json'])r4copy(f.temp,rel)
 const protectedFiles=['ep62/q3-confirmation-shadow-issuance.json','ep62/q3-confirmation-shadow-population.json'],before=protectedFiles.map(r=>hashR066File(f.temp,r))
 const result=issueShadow({podcastDir:f.temp,episodeArg:'ep62'})
 assert.equal(result.status,'VERIFIED');assert.deepEqual(result.live_comparison.experiment_live_codes,['4979','2449'])
 assert.deepEqual(result.live_comparison.current_public_live_codes,['4979','6488'])
 assert.equal(result.live_comparison.registered_at,f.view.reselection.frozen_at)
 assert.equal(result.live_comparison.entry_sha256,f.view.reselection.sha256)
 assert.equal(result.live_comparison.paired_comparator,'original_frozen_experiment_live')
 assert.deepEqual(protectedFiles.map(r=>hashR066File(f.temp,r)),before)
 const notePath='data/strategy-evaluation/q3-confirmation-shadow-live-amendments.jsonl',note=fs.readFileSync(path.join(f.temp,notePath))
 issueShadow({podcastDir:f.temp,episodeArg:'ep62'});assert.deepEqual(fs.readFileSync(path.join(f.temp,notePath)),note)
 const report=reportShadow({podcastDir:f.temp,now:new Date('2026-10-11T12:00:00+08:00')})
 assert.equal(report.live_comparisons[0].paired_comparator,'original_frozen_experiment_live')
 const pending=await settleShadow({podcastDir:f.temp,episodeArg:'ep62',now:new Date('2026-10-11T12:00:00+08:00'),collector:()=>{throw Error('must not collect before due')}})
 assert.equal(pending.status,'NOT_DUE');assert.deepEqual(pending.live_comparison.experiment_live_codes,['4979','2449'])
})
test('R4 future disclosure recognizes interior star KY; registered EP62 legacy null still verifies',async t => {
 if (!hasEp62Archive) return t.skip(EP62_ARCHIVE_SKIP)
 const {r066DisclosureProjection}=await import('./lib/ep62-reselection.mjs')
 const {disclosureStockName}=await import('./lib/disclosure-stock-name.mjs')
 for(const name of ['材料*-KY','材料＊-KY','材料-KY*','材料†-KY'])assert.equal(disclosureStockName(`${name} 4763`,'4763'),name.replace(/[*＊†]/gu,''))
 assert.equal(r066DisclosureProjection({ranking:[{code:'4763',name:'材料*-KY',quadrant:4}]} )[0].name,'材料-KY')
 assert.equal(resolveFridayCopy({podcastDir:root,episodeArg:'ep62'}).snapshot.disclosure.find(c=>c.code==='4763').name,null)
})
test('R4 background research entry exists and cannot run before locked window closes',async t => {
 if (!hasEp62Archive) return t.skip(EP62_ARCHIVE_SKIP)
 const {settleEP62Background}=await import('./settle-ep62-background.mjs')
 const result=await settleEP62Background({podcastDir:root,now:new Date('2026-10-11T12:00:00+08:00'),collector:()=>{throw Error('must not collect')}})
 assert.equal(result.status,'NOT_DUE');assert.deepEqual(result.codes,['2449','6805','8021'])
})

import { outcome as researchOutcome } from './testlib/q3-reveal-fixture.mjs'
test('R4 background settles original three with unchanged Q3/Q4 thresholds, append-only and public isolation',async t => {
 if (!hasEp62Archive) return t.skip(EP62_ARCHIVE_SKIP)
 const f=await sealedFixture(t),m=await promotionModule();m.promoteEP62Reselection({podcastDir:f.temp})
 const {settleEP62Background,BACKGROUND_PATH}=await import('./settle-ep62-background.mjs')
 const publicBefore=Object.fromEntries(['ep62/published-calls.json','ep62/forecast-contracts.json','ep62/selection-validation-issuance.json'].map(rel=>[rel,hashR066File(f.temp,rel)]))
 const opts={podcastDir:f.temp,now:new Date('2026-10-17T00:00:00Z'),rawVerifier:()=>{},collector:async(_root,c)=>researchOutcome({outcome_lock:c.lock,outcome_calls:c.population.calls})}
 const result=await settleEP62Background(opts)
 assert.equal(result.status,'SETTLED')
 assert.deepEqual(result.record.results.map(r=>[r.code,r.verdict]),[['2449','失準'],['6805','中'],['8021','中']])
 assert(result.record.results.every(r=>r.scored===false && r.background_only===true))
 assert.equal(result.record.lock.price_window.start_expected,'2026-10-08')
 assert.equal(result.record.lock.evaluation_window.end,'2026-10-16')
 const raw=fs.readFileSync(path.join(f.temp,BACKGROUND_PATH))
 assert.equal((await settleEP62Background({...opts,collector:()=>{throw Error('retry must not collect')}})).status,'VERIFIED')
 assert.deepEqual(fs.readFileSync(path.join(f.temp,BACKGROUND_PATH)),raw)
 for(const [rel,digest] of Object.entries(publicBefore))assert.equal(hashR066File(f.temp,rel),digest)
 assert(!fs.existsSync(path.join(f.temp,'ep64/verdicts.computed.json')))
 assert(!fs.existsSync(path.join(f.temp,'ep64/scoring-population.json')))
 const record=JSON.parse(raw);record.results[0].verdict='中';delete record.sha256;record.sha256=sha(JSON.stringify(record))
 fs.writeFileSync(path.join(f.temp,BACKGROUND_PATH),JSON.stringify(record)+'\n')
 await assert.rejects(settleEP62Background(opts),/score drift/)
})
test('R4 background missing outcome/raw evidence fails before the first research append',async t => {
 if (!hasEp62Archive) return t.skip(EP62_ARCHIVE_SKIP)
 const f=await sealedFixture(t),m=await promotionModule();m.promoteEP62Reselection({podcastDir:f.temp})
 const {settleEP62Background,BACKGROUND_PATH}=await import('./settle-ep62-background.mjs')
 const opts={podcastDir:f.temp,now:new Date('2026-10-17T00:00:00Z'),collector:async(_root,c)=>researchOutcome({outcome_lock:c.lock,outcome_calls:c.population.calls})}
 await assert.rejects(settleEP62Background(opts),/ENOENT|raw/)
 assert(!fs.existsSync(path.join(f.temp,BACKGROUND_PATH)))
 await assert.rejects(settleEP62Background({...opts,rawVerifier:()=>{},collector:async(_root,c)=>{const out=researchOutcome({outcome_lock:c.lock,outcome_calls:c.population.calls});out.rows.pop();return out}}))
 assert(!fs.existsSync(path.join(f.temp,BACKGROUND_PATH)))
})

test('R4 Q3 settled output and report explicitly pair against original two, reject note/settlement drift',async t => {
 if (!hasEp62Archive) return t.skip(EP62_ARCHIVE_SKIP)
 const f=await sealedFixture(t),m=await promotionModule();m.promoteEP62Reselection({podcastDir:f.temp})
 for(const rel of ['data/strategy-evaluation/q3-confirmation-shadow-policy-v1.json','data/strategy-evaluation/q3-confirmation-shadow-index.jsonl','episode-registry.json','ep60/biaotai-scan.json','ep62/research-mainline-trading-calendar-2026-10-09.json'])r4copy(f.temp,rel)
 const opts={podcastDir:f.temp,episodeArg:'ep62',now:new Date('2026-10-17T00:00:00Z'),rawVerifier:()=>{},collector:async(_root,issuance)=>researchOutcome(issuance)}
 const result=await settleShadow(opts)
 assert.equal(result.status,'SETTLED');assert.deepEqual(result.settlement.arms.live.results.map(r=>r.code),['4979','2449'])
 assert.deepEqual(result.settlement.live_comparison.current_public_live_codes,['4979','6488'])
 assert.equal(result.settlement.live_comparison.paired_comparator,'original_frozen_experiment_live')
 assert.equal((await settleShadow({...opts,collector:()=>{throw Error('retry must not collect')}})).status,'VERIFIED')
 assert.equal(reportShadow({podcastDir:f.temp,now:opts.now,rawVerifier:opts.rawVerifier}).arms.C.paired_utility_delta,2)
 const rel='data/strategy-evaluation/q3-confirmation-shadow-live-amendments.jsonl',file=path.join(f.temp,rel),raw=fs.readFileSync(file),row=JSON.parse(raw)
 row.paired_comparator='current_public_live';fs.writeFileSync(file,JSON.stringify(row)+'\n')
 assert.throws(()=>reportShadow({podcastDir:f.temp,now:opts.now,rawVerifier:opts.rawVerifier}),/amendment log drift/)
 fs.writeFileSync(file,raw)
 fs.appendFileSync(path.join(f.temp,'ep62/q3-confirmation-shadow-settlement.json'),' ')
 await assert.rejects(settleShadow(opts),/SHA drift|index drift/)
})
test('R4 warning refuses an unregistered CANDIDATE and forged replacement of registered issuance',async t => {
 if (!hasEp62Archive) return t.skip(EP62_ARCHIVE_SKIP)
 const f=await sealedFixture(t),m=await promotionModule();m.promoteEP62Reselection({podcastDir:f.temp})
 r4copy(f.temp,'data/strategy-evaluation/warning-confirmation-shadow-policy-v1.json')
 const opts={podcastDir:f.temp,episodeArg:'ep62'}
 const rel='ep62/selection-validation-issuance.json',file=path.join(f.temp,rel),original=fs.readFileSync(file)
 const candidate=JSON.parse(original);candidate.original_issuance_sha256='a'.repeat(64)
 fs.writeFileSync(file,json(candidate));assert.throws(()=>freezeSelectionValidation(opts),/drift|改變/)
 fs.writeFileSync(file,original)
 const missing=path.join(f.temp,'data/card-jobs/ep62/friday-reselections.jsonl'),raw=fs.readFileSync(missing);fs.unlinkSync(missing)
 assert.throws(()=>freezeSelectionValidation(opts));fs.writeFileSync(missing,raw)
})

// R067 fixtures are reconstructed from R066 sealed originals; never the current live revision.
import { prepareCleanup } from './prepare-ep62-copy-cleanup.mjs'
import { applyCleanup as realApplyCleanup, readCleanupState, cleanupSubject, CLEANUP_LOG } from './lib/ep62-copy-cleanup.mjs'
const applyCleanup=options=>realApplyCleanup({now:new Date('2026-10-12T10:00:00Z'),...options})
import { readPromotionState } from './lib/ep62-promotion-state.mjs'
async function cleanupFixture(t,{claude=true}={}) {
 const f=await sealedFixture(t),m=await promotionModule()
 assert.equal(m.promoteEP62Reselection({podcastDir:f.temp}).status,'PROMOTED')
 const candidate=await prepareCleanup({podcastDir:f.temp,render:false,now:new Date('2026-10-11T14:30:00Z')}),a=JSON.parse(fs.readFileSync(path.join(f.temp,candidate.accepted_path)))
 // Synthetic test-only render receipt/signatures; no real episode is signed by these fixtures.
 const qa=JSON.parse(fs.readFileSync(path.join(f.temp,a.qa.path)))
 qa.geometry=['cover','opening','matrix','quadrants'].map(role=>({role,width:1080,height:1080,overflow:0,footerBottom:64}))
 qa.fonts=['Noto Sans TC','Noto Serif TC','Gloock','PlexMono','PlexMonoB'].map(family=>({family,status:'loaded'}))
 fs.writeFileSync(path.join(f.temp,a.qa.path),json(qa));a.qa.sha256=sha(json(qa));a.subject=cleanupSubject(a)
 for(const reviewer of (claude?['Codex','Claude']:['Codex'])) {
  const rel=`${a.directory}/${reviewer}.md`,text=`REVIEWER: ${reviewer}\nCARD_REVIEW_VERDICT: ACCEPT\nCARD_SUBJECT_SHA256: ${a.subject}\nCOPY_VISUAL_1080_240: PASS\nSynthetic fixture only.\n`
  fs.writeFileSync(path.join(f.temp,rel),text);a.reviews.push({reviewer,path:rel,sha256:sha(text)})
 }
 fs.writeFileSync(path.join(f.temp,candidate.accepted_path),json(a))
 return {...f,candidate,a,apply:options=>applyCleanup({podcastDir:f.temp,acceptedPath:candidate.accepted_path,...options})}
}
test('R067 check waits only for Claude; no log/archive index/live writes',async t => {
 if (!hasEp62Archive) return t.skip(EP62_ARCHIVE_SKIP)
 const f=await cleanupFixture(t,{claude:false}),before=Object.fromEntries(Object.keys(f.a.outputs).map(r=>[r,hashR066File(f.temp,r)]))
 const result=f.apply({check:true});assert.equal(result.status,'WAITING_CLAUDE_ACCEPT',result.error)
 assert.deepEqual(result.review_errors,['Claude ACCEPT missing']);assert.equal(f.apply().status,'BLOCKED')
 assert(!fs.existsSync(path.join(f.temp,CLEANUP_LOG)))
 for(const [r,h] of Object.entries(before))assert.equal(hashR066File(f.temp,r),h)
})
test('R067 append-only overlay routes R064/R066/direct readers to new card; calls/contracts unchanged',async t => {
 if (!hasEp62Archive) return t.skip(EP62_ARCHIVE_SKIP)
 const f=await cleanupFixture(t),original=f.view.snapshot.calls,contract=hashR066File(f.temp,'ep62/forecast-contracts.json'),reg=hashR066File(f.temp,'data/card-jobs/ep62/friday-reselections.jsonl'),prom=hashR066File(f.temp,'data/card-jobs/ep62/friday-reselection-promotions.jsonl')
 assert.equal(f.apply({check:true}).status,'PASS');assert.equal(f.apply().status,'APPLIED')
 const view=resolveFridayCopy({podcastDir:f.temp,episodeArg:'ep62'})
 assert(view.copy_cleanup);assert.deepEqual(view.snapshot.calls,original)
 assert.equal(view.outputs[view.html],f.a.outputs[view.html]);assert.equal(readPromotionState(f.temp).completed,true)
 assert.equal(fridayArtifactFile(f.temp,view.html),path.join(f.temp,view.html))
 assert.equal(JSON.parse(fs.readFileSync(path.join(f.temp,'ep62/published-calls.json'))).card_html_sha256,f.a.outputs[view.html])
 assert.equal(hashR066File(f.temp,'ep62/forecast-contracts.json'),contract)
 assert.equal(hashR066File(f.temp,'data/card-jobs/ep62/friday-reselections.jsonl'),reg)
 assert.equal(hashR066File(f.temp,'data/card-jobs/ep62/friday-reselection-promotions.jsonl'),prom)
 assert.equal(f.apply().status,'ALREADY_APPLIED')
})
test('R067 every candidate, before archive, protected original, live and seal mutation BLOCKs',async t => {
 if (!hasEp62Archive) return t.skip(EP62_ARCHIVE_SKIP)
 const f=await cleanupFixture(t);assert.equal(f.apply().status,'APPLIED')
 const files=[...Object.values(f.a.candidate_files),...Object.values(f.a.before_files),...Object.keys(f.a.outputs),...Object.keys(f.a.protected_sha256),CLEANUP_LOG,`data/card-jobs/ep62/copy-cleanup-versions/${f.a.subject}/1.json`,f.candidate.accepted_path]
 for(const r of files) {
  const p=path.join(f.temp,r),raw=fs.readFileSync(p);fs.appendFileSync(p,' ')
  assert.throws(()=>resolveFridayCopy({podcastDir:f.temp,episodeArg:'ep62'}),undefined,r)
  fs.writeFileSync(p,raw)
 }
 assert(readCleanupState(f.temp).completed)
})
test('R067 pending mixed old/new bytes BLOCK normal resolver; recovery resumes, third bytes do not',async t => {
 if (!hasEp62Archive) return t.skip(EP62_ARCHIVE_SKIP)
 const f=await cleanupFixture(t),result=f.apply({onWrite:()=>{throw Error('synthetic crash')}})
 assert.equal(result.status,'BLOCKED');assert.throws(()=>resolveFridayCopy({podcastDir:f.temp,episodeArg:'ep62'}),/pending cleanup/)
 assert.equal(f.apply({check:true}).status,'PASS')
 const rel=Object.keys(f.a.outputs)[0],p=path.join(f.temp,rel),raw=fs.readFileSync(p);fs.appendFileSync(p,' ')
 assert.equal(f.apply().status,'BLOCKED');fs.writeFileSync(p,raw)
 assert.equal(f.apply().status,'APPLIED');assert(resolveFridayCopy({podcastDir:f.temp,episodeArg:'ep62'}).copy_cleanup)
})
test('R067 deleted/truncated journal and self-rehashed seal cannot fall back',async t => {
 if (!hasEp62Archive) return t.skip(EP62_ARCHIVE_SKIP)
 const f=await cleanupFixture(t);assert.equal(f.apply().status,'APPLIED')
 const p=path.join(f.temp,CLEANUP_LOG),raw=fs.readFileSync(p)
 fs.unlinkSync(p);assert.throws(()=>resolveFridayCopy({podcastDir:f.temp,episodeArg:'ep62'}),/chain missing/);fs.writeFileSync(p,raw)
 fs.writeFileSync(p,raw.subarray(0,raw.length-1));assert.throws(()=>readCleanupState(f.temp),/truncated/);fs.writeFileSync(p,raw)
 const e=JSON.parse(raw.toString().split('\n')[0]);e.outputs[Object.keys(e.outputs)[0]]='0'.repeat(64);delete e.sha256;e.sha256=sha(JSON.stringify(e))
 const lines=raw.toString().split('\n');lines[0]=JSON.stringify(e);fs.writeFileSync(p,lines.join('\n'))
 assert.throws(()=>readCleanupState(f.temp))
})
test('R067 wrong review subject, ruling line, published metadata or changed stock data BLOCK before write',async t => {
 if (!hasEp62Archive) return t.skip(EP62_ARCHIVE_SKIP)
 for(const kind of ['subject','ruling','published','stock']) {
  const f=await cleanupFixture(t)
  if(kind==='subject'){const r=f.a.reviews[1],p=path.join(f.temp,r.path);fs.writeFileSync(p,fs.readFileSync(p,'utf8').replace(f.a.subject,'0'.repeat(64)));r.sha256=hashR066File(f.temp,r.path);fs.writeFileSync(path.join(f.temp,f.candidate.accepted_path),json(f.a))}
  if(kind==='ruling'){const p=path.join(f.temp,'decisions/owner-rulings.jsonl');fs.writeFileSync(p,fs.readFileSync(p,'utf8').replace('圖卡刪去無用文字','圖卡刪去有用文字'))}
  if(kind==='published'){const rel='ep62/published-calls.json',p=path.join(f.temp,rel),v=JSON.parse(fs.readFileSync(p));v.published_at='2026-10-11T14:31:00Z';fs.writeFileSync(p,json(v))}
  if(kind==='stock'){const p=path.join(f.temp,f.a.candidate_files[f.view.html]);fs.writeFileSync(p,fs.readFileSync(p,'utf8').replace('6672','6673'))}
  assert.equal(f.apply().status,'BLOCKED',kind);assert(!fs.existsSync(path.join(f.temp,CLEANUP_LOG)))
 }
})
test('R067 future publication metadata preserves clean HTML/PNG fingerprints through append-only R066 reader',async t => {
 if (!hasEp62Archive) return t.skip(EP62_ARCHIVE_SKIP)
 const f=await cleanupFixture(t);assert.equal(f.apply().status,'APPLIED')
 const v=resolveFridayCopy({podcastDir:f.temp,episodeArg:'ep62'}),snap=structuredClone(v.snapshot)
 snap.published_at='2026-10-11T15:00:00Z';snap.published_urls=['https://example.test/r067-synthetic'];snap.published_versions=[{version:1,published_at:snap.published_at,url:snap.published_urls[0],card_html_sha256:snap.card_html_sha256,calls:snap.calls.map(c=>c.code)}];snap.scored_population_union=snap.calls.map(c=>c.code)
 appendR066Publication({podcastDir:f.temp,effective:v,snapshot:snap})
 const next=resolveFridayCopy({podcastDir:f.temp,episodeArg:'ep62'})
 assert.deepEqual(next.snapshot,snap);assert.equal(next.snapshot.card_html_sha256,f.a.outputs[v.html])
 assert.equal(JSON.parse(fs.readFileSync(fridayArtifactFile(f.temp,'ep62/published-calls.json'))).published_at,snap.published_at)
})

async function r068Fixture(t,{claude=true}={}) {
 const f=await cleanupFixture(t);assert.equal(f.apply().status,'APPLIED')
 const prefix=fs.readFileSync(path.join(f.temp,CLEANUP_LOG)),parent=readCleanupState(f.temp)
 const candidate=await prepareCleanup({podcastDir:f.temp,ruling:'R068',render:false,now:new Date('2026-10-12T10:00:00Z')}),a=JSON.parse(fs.readFileSync(path.join(f.temp,candidate.accepted_path)))
 const qa=JSON.parse(fs.readFileSync(path.join(f.temp,a.qa.path)))
 qa.geometry=['cover','opening','matrix','quadrants'].map(role=>({role,width:1080,height:1080,overflow:0,footerBottom:64}))
 qa.fonts=['Noto Sans TC','Noto Serif TC','Gloock','PlexMono','PlexMonoB'].map(family=>({family,status:'loaded'}))
 fs.writeFileSync(path.join(f.temp,a.qa.path),json(qa));a.qa.sha256=sha(json(qa));a.subject=cleanupSubject(a)
 for(const reviewer of (claude?['Codex','Claude']:['Codex'])) {
  const rel=`${a.directory}/${reviewer}.md`,text=`REVIEWER: ${reviewer}\nCARD_REVIEW_VERDICT: ACCEPT\nCARD_SUBJECT_SHA256: ${a.subject}\nCOPY_VISUAL_1080_240: PASS\nSynthetic fixture only.\n`
  fs.writeFileSync(path.join(f.temp,rel),text);a.reviews.push({reviewer,path:rel,sha256:sha(text)})
 }
 fs.writeFileSync(path.join(f.temp,candidate.accepted_path),json(a))
 return {...f,parent,prefix,candidate,a,apply:options=>applyCleanup({podcastDir:f.temp,acceptedPath:candidate.accepted_path,...options})}
}
test('R068 waits for Claude without append or live changes',async t => {
 if (!hasEp62Archive) return t.skip(EP62_ARCHIVE_SKIP)
 const f=await r068Fixture(t,{claude:false}),live=Object.fromEntries(Object.keys(f.a.outputs).map(r=>[r,hashR066File(f.temp,r)]))
 assert.equal(f.a.parent_entry_sha256,f.parent.entry.sha256)
 assert.equal(f.apply({check:true}).status,'WAITING_CLAUDE_ACCEPT');assert.equal(f.apply().status,'BLOCKED')
 assert(fs.readFileSync(path.join(f.temp,CLEANUP_LOG)).equals(f.prefix))
 for(const [r,h] of Object.entries(live))assert.equal(hashR066File(f.temp,r),h)
})
test('R068 appends behind R067, preserves prefix/seals and routes every reader',async t => {
 if (!hasEp62Archive) return t.skip(EP62_ARCHIVE_SKIP)
 const f=await r068Fixture(t),calls=resolveFridayCopy({podcastDir:f.temp,episodeArg:'ep62'}).snapshot.calls
 assert.equal(f.apply().status,'APPLIED')
 const raw=fs.readFileSync(path.join(f.temp,CLEANUP_LOG));assert(raw.subarray(0,f.prefix.length).equals(f.prefix))
 const state=readCleanupState(f.temp),v=resolveFridayCopy({podcastDir:f.temp,episodeArg:'ep62'})
 assert.equal(state.entries.length,4);assert.equal(state.entries[2].parent_sha256,f.parent.entry.sha256)
 assert.equal(v.copy_cleanup.ruling,'R068');assert.deepEqual(v.snapshot.calls,calls)
 assert.equal(v.outputs[v.html],f.a.outputs[v.html]);assert(readPromotionState(f.temp).completed)
 assert.equal(fridayArtifactFile(f.temp,v.html),path.join(f.temp,v.html))
 assert(!fs.readFileSync(fridayArtifactFile(f.temp,v.html),'utf8').includes('歷史 24'))
 assert.equal(f.apply().status,'ALREADY_APPLIED')
})
test('R068 pending transaction blocks readers and resumes exact subject',async t => {
 if (!hasEp62Archive) return t.skip(EP62_ARCHIVE_SKIP)
 const f=await r068Fixture(t)
 assert.equal(f.apply({onWrite:()=>{throw Error('synthetic crash')}}).status,'BLOCKED')
 assert.throws(()=>resolveFridayCopy({podcastDir:f.temp,episodeArg:'ep62'}),/pending cleanup/)
 assert.equal(f.apply({check:true}).status,'PASS');assert.equal(f.apply().status,'APPLIED')
 assert.equal(readCleanupState(f.temp).entry.subject,f.a.subject)
})
test('R068 cannot mutate parent, authority, archive, reviewed subject or live bytes',async t => {
 if (!hasEp62Archive) return t.skip(EP62_ARCHIVE_SKIP)
 const f=await r068Fixture(t);assert.equal(f.apply().status,'APPLIED')
 const files=[...Object.values(f.a.before_files),...Object.values(f.a.candidate_files),...Object.keys(f.a.protected_sha256),...Object.keys(f.a.outputs),f.candidate.accepted_path,CLEANUP_LOG,`data/card-jobs/ep62/copy-cleanup-versions/${f.a.subject}/1.json`]
 for(const rel of files){const p=path.join(f.temp,rel),b=fs.readFileSync(p);fs.appendFileSync(p,' ');assert.throws(()=>readCleanupState(f.temp),undefined,rel);fs.writeFileSync(p,b)}
 const raw=fs.readFileSync(path.join(f.temp,CLEANUP_LOG));fs.writeFileSync(path.join(f.temp,CLEANUP_LOG),' '+raw.toString())
 assert.throws(()=>readCleanupState(f.temp),/journal bytes/);fs.writeFileSync(path.join(f.temp,CLEANUP_LOG),raw)
 fs.writeFileSync(path.join(f.temp,CLEANUP_LOG),f.prefix)
 assert.throws(()=>readCleanupState(f.temp),/index|drift/);fs.writeFileSync(path.join(f.temp,CLEANUP_LOG),raw)
})

test('R068 chain supports a third text subject without rewriting either completed revision',async t => {
 if (!hasEp62Archive) return t.skip(EP62_ARCHIVE_SKIP)
 const f=await r068Fixture(t);assert.equal(f.apply().status,'APPLIED')
 const prefix=fs.readFileSync(path.join(f.temp,CLEANUP_LOG)),parent=readCleanupState(f.temp),now=new Date('2026-10-12T10:01:00Z')
 const candidate=await prepareCleanup({podcastDir:f.temp,ruling:'R068',render:false,now}),a=JSON.parse(fs.readFileSync(path.join(f.temp,candidate.accepted_path)))
 const qa=JSON.parse(fs.readFileSync(path.join(f.temp,a.qa.path)))
 qa.geometry=['cover','opening','matrix','quadrants'].map(role=>({role,width:1080,height:1080,overflow:0,footerBottom:64}));qa.fonts=['Noto Sans TC','Noto Serif TC','Gloock','PlexMono','PlexMonoB'].map(family=>({family,status:'loaded'}))
 fs.writeFileSync(path.join(f.temp,a.qa.path),json(qa));a.qa.sha256=sha(json(qa));a.subject=cleanupSubject(a)
 for(const reviewer of ['Codex','Claude']) {
  const rel=`${a.directory}/${reviewer}.md`,text=`REVIEWER: ${reviewer}\nCARD_REVIEW_VERDICT: ACCEPT\nCARD_SUBJECT_SHA256: ${a.subject}\nCOPY_VISUAL_1080_240: PASS\nSynthetic fixture only.\n`
  fs.writeFileSync(path.join(f.temp,rel),text);a.reviews.push({reviewer,path:rel,sha256:sha(text)})
 }
 fs.writeFileSync(path.join(f.temp,candidate.accepted_path),json(a))
 assert.equal(applyCleanup({podcastDir:f.temp,acceptedPath:candidate.accepted_path,now}).status,'APPLIED')
 const state=readCleanupState(f.temp);assert.equal(state.entries.length,6);assert.equal(state.entries[4].parent_sha256,parent.entry.sha256)
 assert(fs.readFileSync(path.join(f.temp,CLEANUP_LOG)).subarray(0,prefix.length).equals(prefix))
 assert.equal(resolveFridayCopy({podcastDir:f.temp,episodeArg:'ep62'}).copy_cleanup.subject,a.subject)
})
test('R068 authority and rehashed parent/off-card metadata drift block before append',async t => {
 if (!hasEp62Archive) return t.skip(EP62_ARCHIVE_SKIP)
 const f=await r068Fixture(t,{claude:false}),file=path.join(f.temp,f.candidate.accepted_path)
 for(const mutate of [a=>a.parent_entry_sha256='0'.repeat(64),a=>a.parent_prefix_sha256='0'.repeat(64),a=>a.metadata.historical_disclosure.historical_record.opened_count++]) {
  const a=structuredClone(f.a);mutate(a);a.subject=cleanupSubject(a);a.reviews=[];fs.writeFileSync(file,json(a))
  assert.equal(f.apply({check:true}).status,'BLOCKED');assert(fs.readFileSync(path.join(f.temp,CLEANUP_LOG)).equals(f.prefix))
 }
 fs.writeFileSync(file,json(f.a))
 const authority=path.join(f.temp,'decisions/owner-rulings.jsonl'),raw=fs.readFileSync(authority),lines=raw.toString().split('\n')
 lines[65]+=' ';fs.writeFileSync(authority,lines.join('\n'));assert.equal(f.apply({check:true}).status,'BLOCKED');fs.writeFileSync(authority,raw)
})
