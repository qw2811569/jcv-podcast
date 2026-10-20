import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import * as consumer from './ep65-candidate-consumer.mjs'

const sha = b => crypto.createHash('sha256').update(b).digest('hex')
const SOURCE = 'ep65/weekly-scorecard-2026-10-20-data.json'
function put(root, rel, v) {
  const p = path.join(root, rel); fs.mkdirSync(path.dirname(p), { recursive: true })
  fs.writeFileSync(p, typeof v === 'string' || Buffer.isBuffer(v) ? v : JSON.stringify(v))
}
function fixture(t) {
  const parent = path.resolve(import.meta.dirname, '../../.tmp'); fs.mkdirSync(parent, { recursive: true })
  const root = fs.mkdtempSync(path.join(parent, 'ep65-r11-c-'))
  const workspace = path.join(root, 'data/ep65-flow/sandboxes/B'); fs.mkdirSync(workspace, { recursive: true })
  // SYNTHETIC contract input: invented test identifier, zero returns; never market evidence.
  const data = { episode: 'EP65', universe: { version: 'SYNTHETIC_NOT_MARKET', count: 1 }, window: { end: '2026-10-20', end_label: '2026-10-20（星期二）', week_start: '2026-10-13', week_start_label: '2026-10-13（星期二）' }, rows: [{ code: '9999', name: '測試甲', status_label: 'Watch', discipline_marker: '追蹤', group: { key: 'a-grade', title: '合成測試', post_date: '2026-10-12', source_label: 'SYNTHETIC 非市場資料' }, cumulative: { display_return_pct: 0 }, weekly: { display_return_pct: 0, events: [] } }] }
  put(workspace, SOURCE, data); put(root, 'data/ep65-flow/state.json', 'SYNTHETIC state preimage')
  t.after(() => { if (process.env.EP65_R11_C_KEEP !== '1') fs.rmSync(root, { recursive: true, force: true }) })
  return { root, workspace, data, contentSha: sha('SYNTHETIC candidate'), authorize() {} }
}
function renderer() { assert.equal(typeof consumer.renderCandidateWeeklyPreview, 'function', 'weekly JPG -> candidate PNG/projection consumer is missing'); return consumer.renderCandidateWeeklyPreview }
function artifact(root, result, name) { return fs.readFileSync(path.join(root, result.directory, name)) }

test('R11 C actual weekly producer yields a long PNG and per-card manifest-compatible projection', async t => {
  const f = fixture(t), before = fs.readFileSync(path.join(f.root, 'data/ep65-flow/state.json'))
  const r = await renderer()(f)
  assert.equal(r.status, 'PREVIEW_UNREVIEWED'); assert.equal(r.cardId, 'weekly-scorecard'); assert.equal(r.recordingReady, false)
  const png = artifact(f.root, r, 'original.png'), thumb = artifact(f.root, r, 'thumb.png')
  assert.equal(png.subarray(0,8).toString('hex'), '89504e470d0a1a0a')
  assert.equal(png.readUInt32BE(16), 1080); assert.equal(png.readUInt32BE(20), 1920)
  assert.equal(thumb.readUInt32BE(16), 240); assert.equal(thumb.readUInt32BE(20), 427)
  assert.equal(sha(png), r.original.sha256); assert.equal(png.length, r.original.bytes)
  assert.equal(sha(thumb), r.thumb.sha256)
  const proof = JSON.parse(artifact(f.root,r,'projection.json'))
  assert.equal(proof.schema,'ep65-weekly-scorecard-preview/1'); assert.equal(proof.cardId,r.cardId)
  assert.equal(proof.inputContentSha,f.contentSha); assert.equal(proof.sourceSha,sha(fs.readFileSync(path.join(f.workspace,SOURCE))))
  assert.equal(proof.codePins['gen-weekly-scorecard.mjs'],sha(fs.readFileSync(path.join(import.meta.dirname,'gen-weekly-scorecard.mjs'))))
  assert.equal(proof.rows[0].code,'9999'); assert.equal(proof.rows[0].cumulative,'0.00'); assert.equal(proof.rows[0].weekly,'0.00')
  assert.equal(proof.producerExit,0); assert.equal(proof.rendererCheck.layer_overflow,0)
  assert.equal(r.proofSha,consumer.planSha(proof))
  assert.deepEqual(fs.readFileSync(path.join(f.root,'data/ep65-flow/state.json')),before)
  if(process.env.EP65_R11_C_KEEP==='1') console.log('R11_C_IMAGE '+path.join(f.root,r.directory,'original.png'))
})
test('R11 C missing current frozen weekly input refuses without successful artifact or state mutation', async t => {
  const f=fixture(t);fs.renameSync(path.join(f.workspace,SOURCE),path.join(f.workspace,SOURCE.replace('10-20','10-13')))
  await assert.rejects(()=>renderer()(f),/RENDER_FROZEN_WEEKLY_SCORECARD_MISSING/)
  assert.equal(fs.existsSync(path.join(f.root,'data/ep65-flow/previews')),false)
})
test('R11 C wrong date label reaches real renderer rejection and never emit a success projection', async t => {
  const f=fixture(t);f.data.window.end_label='WRONG YEAR';put(f.workspace,SOURCE,f.data)
  const r=await renderer()(f);assert.equal(r.status,'RENDER_BLOCKED');assert.equal(r.reason,'EXISTING_WEEKLY_PRODUCER_REJECTED')
  assert.equal(fs.existsSync(path.join(f.root,r.directory,'projection.json')),false)
  assert.match(artifact(f.root,r,'producer.log').toString(),/end_label/)
})
test('R11 C later authorization/source drift prevents successful PNG/proof commit', async t => {
  const f=fixture(t);let calls=0;f.authorize=()=>{if(++calls===2)put(f.workspace,SOURCE,'changed by another owner')}
  await assert.rejects(()=>renderer()(f),/RENDER_SOURCE_DRIFT/)
  const previews=path.join(f.root,'data/ep65-flow/previews')
  for(const dir of fs.readdirSync(previews)) assert.equal(fs.existsSync(path.join(previews,dir,'projection.json')),false)
})
test('R11 C unisolated or symlinked source is refused before producer', async t => {
  const f=fixture(t);await assert.rejects(()=>renderer()({...f,workspace:f.root}),/RENDER_ROOT_NOT_ISOLATED/)
  const p=path.join(f.workspace,SOURCE);fs.renameSync(p,p+'.saved');fs.symlinkSync(p+'.saved',p)
  await assert.rejects(()=>renderer()(f),/CONSUMER_SYMLINK/)
})


test('R11 M1 correction references require the exact frozen path, bytes and digest before producer',async t=>{
 const f=fixture(t), rel='ep65/correction-display-decisions.json'
 const value=JSON.stringify({schema_version:'correction-display-decisions/v1',episode:'EP65',suppressed_corrections:[]})
 put(f.workspace,rel,value)
 const ref={path:rel,bytes:Buffer.byteLength(value),sha256:sha(value)}
 for(const changed of [{...ref,path:'ep65/other.json'},{...ref,bytes:ref.bytes+1},{...ref,sha256:sha('wrong frozen bytes')}]){
  await assert.rejects(()=>renderer()({...f,correctionSource:changed}),/RENDER_CORRECTION_NOT_FROZEN/)
 }
 assert.equal(fs.existsSync(path.join(f.root,'data/ep65-flow/previews')),false)
})
