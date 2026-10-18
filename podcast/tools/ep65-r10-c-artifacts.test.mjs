import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import { initializeFlow, registerCandidate, snapshot, handleRequest, candidateSubject, runCandidateChecks, consumeSelectionProposal, notionPlan, captureAuthor, syncNotion, treeDigest } from './ep65-flow.mjs'
import { recordingProjection, syncRecordingNotion } from './lib/notion-recording-delivery.mjs'
import { adapter } from './ep65-flow-adapter.mjs'

const sha = b => createHash('sha256').update(b).digest('hex')
const put = (root, rel, value) => { const p = path.join(root, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, typeof value === 'string' || Buffer.isBuffer(value) ? value : JSON.stringify(value)); return p }
const HERE = path.dirname(fileURLToPath(import.meta.url))
function nativeRun(root, scale = false, sector = false) {
  const code = `import importlib.util,json,sys
from pathlib import Path
spec=importlib.util.spec_from_file_location('fixture',Path(sys.argv[1])/'ep65-package-proof.test.py')
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
extra={'evidence/source.txt':b'fixture source only'}
if sys.argv[3]=='sector':
 extra['ep65/sector-board.json']=json.dumps({'schema_version':'sector-board/v1','episode':65,'window':{'baseline_date':'2026-10-15','as_of':'2026-10-16','session_dates':['2026-10-16']},'rows':[{'security':{'stock_id':str(i),'name':'測試'+str(i),'market':'twse','official_industry_name':'合成分類'},'memberships':{'leader_topic_id':'synthetic','leader_topic_label':'測試'},'measures':{'eligible':True,'published_return_pct':float(i-1003)}} for i in range(1000,1010)],'board':{'strong_row_ids':[str(i) for i in range(1009,1002,-1)],'weak_row_ids':['1002','1001','1000'],'leader_topic_ids':['synthetic'],'claims':[{'text':'合成來源，非真EP65行情'}],'display_precision':2}}).encode()
if sys.argv[3]=='scale':
 raw=json.dumps({'synthetic':'x'*(5063857-17)},separators=(',',':')).encode()
 extra.update({f'evidence/scale-{i}.json':raw if i==0 else b'{}'+b' '*(512*1024-2) for i in range(135)})
manifest,pin=m.build_run(Path(sys.argv[2]),extra=extra)
if sys.argv[3]=='scale':
 doc=json.loads((Path(sys.argv[2])/'native.json').read_bytes());doc['fixture_padding']='x'*(160*1024)
 manifest,pin=m.seal_run(Path(sys.argv[2]),doc)
print(pin)`
  const r = spawnSync('python3', ['-c', code, HERE, root, sector ? 'sector' : scale ? 'scale' : 'small'], { shell: false, encoding: 'utf8', timeout: 60000, maxBuffer: 1024 ** 2, env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' } })
  assert.equal(r.status, 0, r.stderr); return r.stdout.trim()
}
function fixture(t, { gate = false, writer = null, scale = false, sector = false, local = false } = {}) {
  const root = fs.mkdtempSync(local ? path.join(HERE, '../review/claude-app-skills-pilot-2026-10-16/ep65-d3-flow-render-') : path.join(os.tmpdir(), 'ep65-flow-test-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const packageSha = nativeRun(path.join(root, 'package'), scale, sector)
  put(root, 'episode-registry.json', fs.readFileSync(path.join(root, 'package/sources/episode-registry.json')).toString())
  const gateRoots = gate ? { B: path.join(root, 'data/ep65-flow/sandboxes/B') } : {}
  initializeFlow({ root, packageDirectory: path.join(root, 'package'), expectedPackageSha: packageSha, expectedSkillSha: sha('skill'), gateRoots, writer })
  return { root, packageSha }
}
function candidate(f, arm = 'B', revision = 0, parent = null) {
  const dir = `intake/${arm}/${revision}`
  const text = f.customDraft ?? (arm === 'A' ? '正常author fixture原稿' : 'Claude app fixture原稿')
  const values = { 'broadcast-script.md': text, 'title-and-description.md': '## 推薦標題\nEP.65 候選\n## 節目描述\n測試描述', 'candidate-review.md': '自審fixture原件；不能冒充真審核。' }
  const files = Object.entries(values).map(([name, bytes]) => { put(f.root, `${dir}/${name}`, bytes); return { path: name, bytes: Buffer.byteLength(bytes), sha256: sha(bytes) } }).sort((a, b) => a.path.localeCompare(b.path, 'en'))
  const value = { schema: 'jcv-ep65-app-intake/1', episode: 'ep65', candidate: arm, revision, package_sha256: f.packageSha, skill_zip_sha256: sha('skill'), parent_subject_sha256: parent, files, provenance: 'CLAUDE_APP_DECLARED_NOT_INDEPENDENTLY_VERIFIED' }
  const submission = JSON.stringify({ ...value, schema: 'jcv-ep65-app-submission/1', author_platform: 'Claude app' })
  put(f.root, `${dir}/submission.json`, submission)
  Object.assign(value, { submission_sha256: sha(submission), status: 'RECEIVED_UNREVIEWED', recording_ready: false, publication_allowed: false })
  value.subject_sha256 = candidateSubject(value)
  return put(f.root, `${dir}/manifest.json`, value)
}

// Synthetic manifest/PNG contracts only; no renderer or market-data claims.
function cardFixture(t) {
 const f=fixture(t);registerCandidate({...f,manifestPath:candidate(f)})
 const statePath=path.join(f.root,'data/ep65-flow/state.json'),state=JSON.parse(fs.readFileSync(statePath)),c=state.candidates.B
 const manifestPath=path.join(f.root,'data/ep65-flow',c.relative,'manifest.json'),m=JSON.parse(fs.readFileSync(manifestPath))
 m.context_parent_subject_sha256=c.contentSha
 m.previews=['sector-board','weekly-scorecard'].map((id,i)=>{
  const png=Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),Buffer.from('SYNTHETIC '+id)])
  const directory=`data/ep65-flow/previews/aaaa-${i}`
  const producer=id==='sector-board'?'gen-sector-card.mjs':'gen-weekly-scorecard.mjs'
  const proof={schema:`ep65-${id==='sector-board'?'sector-focus':'weekly-scorecard'}-preview/1`,cardId:id,status:'PREVIEW_UNREVIEWED',inputContentSha:c.contentSha,codePins:{[producer]:sha(fs.readFileSync(path.join(HERE,producer)))}}
  put(f.root,`${directory}/projection.json`,proof);put(f.root,`${directory}/original.png`,png);put(f.root,`${directory}/thumb.png`,png)
  return {cardId:id,directory,inputSubjectSha:c.contentSha,proofSha:hashObject(proof),original:{bytes:png.length,sha256:sha(png)},thumb:{bytes:png.length,sha256:sha(png)}}
 })
 function seal(){m.subject_sha256=candidateSubject(m);c.contentSha=m.subject_sha256;put(f.root,path.relative(f.root,manifestPath),m);put(f.root,'data/ep65-flow/state.json',state)}
 seal();return {...f,m,c,seal}
}
function hashObject(x){const sort=v=>Array.isArray(v)?v.map(sort):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,sort(v[k])])):v;return sha(JSON.stringify(sort(x))+'\n')}
async function artifact(f,id='weekly-scorecard',extra={}){return adapter({root:f.root,trustedBridge:true,raw:JSON.stringify({version:1,episode:65,operation:'card_artifact',input:{candidateId:f.c.id,contentSha:f.c.contentSha,cardId:id,size:'original',...extra}})})}
test('R10 C manifest declares two Wednesday series: snapshot and artifact select each exact card',async t=>{
 const f=cardFixture(t),out=snapshot(f)
 assert.deepEqual(out.candidates[0].cards.map(c=>c.id),['sector-board','weekly-scorecard'])
 assert.ok(out.candidates[0].cards.every(c=>c.status==='PREVIEW_UNREVIEWED'))
 assert.equal(out.candidates[0].cards[1].renderable,true)
 for(const row of f.m.previews){const r=await artifact(f,row.cardId);assert.equal(r.ok,true,JSON.stringify(r));assert.equal(r.sha256,row.original.sha256);assert.equal(sha(Buffer.from(r.dataBase64,'base64')),row.original.sha256)}
 assert.equal(out.recordingReady,false)
})
test('R10 C artifact rejects undeclared card, traversal, stale candidate, wrong size and changed PNG',async t=>{
 const f=cardFixture(t)
 for(const id of ['not-declared','../../secret'])assert.equal((await artifact(f,id)).ok,false)
 assert.equal((await artifact(f,'weekly-scorecard',{contentSha:sha('stale')})).status,409)
 assert.equal((await artifact(f,'weekly-scorecard',{size:'../../secret'})).ok,false)
 put(f.root,`${f.m.previews[1].directory}/original.png`,'changed')
 assert.match((await artifact(f)).error,/SHA_OR_BYTES_CHANGED/)
})
test('R10 C rejects undeclared producer series and cross-subject or duplicate manifest cards',async t=>{
 for(const mutation of [m=>m.previews[1].cardId='friday-carousel',m=>m.previews[1].inputSubjectSha=sha('other candidate'),m=>m.previews[1].cardId='sector-board']){
  const f=cardFixture(t);mutation(f.m);f.seal();assert.equal((await artifact(f)).ok,false)
 }
})
test('R10 C declared second card artifact is addressable instead of the last sector preview',async t=>{
 const f=cardFixture(t),r=await artifact(f)
 assert.equal(r.ok,true,JSON.stringify(r));assert.equal(r.sha256,f.m.previews[1].original.sha256)
})
test('R10 C legacy sector preview stays readable without explicit cardId',async t=>{
 const f=cardFixture(t);f.m.previews=[f.m.previews[0]];delete f.m.previews[0].cardId;f.seal()
 assert.deepEqual(snapshot(f).candidates[0].cards.map(c=>c.id),['sector-board'])
 assert.equal((await artifact(f,'sector-board')).ok,true)
})
test('R10 C unsupported render cannot create a successful card or alter subject',async t=>{
 const f=cardFixture(t),before=fs.readFileSync(path.join(f.root,'data/ep65-flow/state.json'))
 const r=await handleRequest({root:f.root,trustedActor:'owner',request:{version:1,episode:65,actor:'owner',operation:'render_card',input:{candidateId:f.c.id,expectedRevision:f.c.revision,contentSha:f.c.contentSha,packageSha:f.c.packageSha,idempotencyKey:'blocked-unsupported',cardId:'friday-carousel'}}})
 assert.equal(r.status,503);assert.equal(r.error,'CARD_PRODUCER_NOT_CONNECTED_FOR_SERIES')
 assert.deepEqual(fs.readFileSync(path.join(f.root,'data/ep65-flow/state.json')),before)
})
test('R10 C wrong producer pin, receipt identity, proof SHA, path and symlink are refused',async t=>{
 for(const mutation of [
  (f,p)=>{p.codePins={}},(f,p)=>{p.cardId='sector-board'},
  f=>{f.m.previews[1].proofSha=sha('wrong')},
  f=>{f.m.previews[1].directory='../secret'},
  f=>{const p=path.join(f.root,f.m.previews[1].directory,'original.png');fs.renameSync(p,p+'.original');fs.symlinkSync(p+'.original',p)},
 ]){
  const f=cardFixture(t),row=f.m.previews[1],p=JSON.parse(fs.readFileSync(path.join(f.root,row.directory,'projection.json')))
  mutation(f,p)
  if(row.directory.startsWith('data/')){
   put(f.root,`${row.directory}/projection.json`,p)
   if(row.proofSha!==sha('wrong'))row.proofSha=hashObject(p)
  }
  f.seal();const r=await artifact(f);assert.equal(r.ok,false,JSON.stringify(r))
 }
})

test('R10 R2 valid-looking unaccepted producer digests are rejected for every declared series',async t=>{
 for(const [id,producer] of [['sector-board','gen-sector-card.mjs'],['weekly-scorecard','gen-weekly-scorecard.mjs']]){
  const f=cardFixture(t),row=f.m.previews.find(x=>x.cardId===id),proof=JSON.parse(fs.readFileSync(path.join(f.root,row.directory,'projection.json')))
  proof.codePins[producer]=sha('different unaccepted producer')
  put(f.root,`${row.directory}/projection.json`,proof);row.proofSha=hashObject(proof);f.seal()
  assert.equal((await artifact(f,id)).ok,false,'64hex format alone is not an accepted producer digest')
 }
})
test('R10 R2 legacy previews still require the accepted producer digest',async t=>{
 for(const supplied of [null,sha('legacy substituted producer')]){
  const f=cardFixture(t);f.m.previews=[f.m.previews[0]];const row=f.m.previews[0];delete row.cardId
  const proof=JSON.parse(fs.readFileSync(path.join(f.root,row.directory,'projection.json')))
  if(supplied===null)delete proof.codePins['gen-sector-card.mjs'];else proof.codePins['gen-sector-card.mjs']=supplied
  put(f.root,`${row.directory}/projection.json`,proof);row.proofSha=hashObject(proof);f.seal()
  assert.equal((await artifact(f,'sector-board')).ok,false,'legacy only omits cardId, never producer verification')
 }
})
