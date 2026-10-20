import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import { initializeFlow, registerCandidate, snapshot, handleRequest, candidateSubject, prepareCandidateWorkspace } from './ep65-flow.mjs'

// SYNTHETIC ONLY: native package integrity + real flow/renderer; no EP65 market
// facts, model review, recording approval, publication, Notion or network data.
const HERE = path.dirname(fileURLToPath(import.meta.url))
const WEEKLY = 'ep65/weekly-scorecard-2026-10-20-data.json'
const sha = b => createHash('sha256').update(b).digest('hex')
const sort = v => Array.isArray(v) ? v.map(sort) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, sort(v[k])])) : v
const hashObject = v => sha(JSON.stringify(sort(v)) + '\n')
const read = (root, rel) => fs.readFileSync(path.join(root, rel))
const doc = (root, rel) => JSON.parse(read(root, rel))
function put(root, rel, value) {
  const p = path.join(root, rel)
  fs.mkdirSync(path.dirname(p), { recursive: true })
  fs.writeFileSync(p, typeof value === 'string' || Buffer.isBuffer(value) ? value : JSON.stringify(value))
  return p
}
function nativeRun(root, weekly, sector, correction) {
  const code = `import importlib.util,json,sys
from pathlib import Path
from datetime import date
spec=importlib.util.spec_from_file_location('fixture',Path(sys.argv[1])/'ep65-package-proof.test.py')
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
extra={'evidence/source.txt':b'SYNTHETIC ONLY; NOT EP65 MARKET DATA'}
if sys.argv[3]=='weekly':
 end=date.fromisoformat('2026-10-20');start=date.fromisoformat('2026-10-13')
 data={'episode':'EP65','version':'SYNTHETIC','scope':'SYNTHETIC_NOT_EP65_MARKET_DATA',
  'universe':{'count':1,'version':'SYNTHETIC'},
  'window':{'end':end.isoformat(),'end_label':'2026-10-20（星期二）','week_start':start.isoformat(),'week_start_label':'2026-10-13（星期二）'},
  'rows':[{'code':'9999','name':'測試甲','status_label':'Watch','discipline_marker':'追蹤',
   'group':{'key':'a-grade','title':'合成','post_date':'2026-10-12','source_label':'SYNTHETIC'},
   'cumulative':{'display_return_pct':0},'weekly':{'display_return_pct':0,'events':[]}}]}
 extra['${WEEKLY}']=json.dumps(data,ensure_ascii=False).encode()
if sys.argv[4]=='sector':
 extra['ep65/sector-board.json']=json.dumps({'schema_version':'sector-board/v1','episode':65,'window':{'baseline_date':'2026-10-19','as_of':'2026-10-20','session_dates':['2026-10-20']},'rows':[{'security':{'stock_id':str(i),'name':'測試'+str(i),'market':'twse','official_industry_name':'合成分類'},'memberships':{'leader_topic_id':'synthetic','leader_topic_label':'測試'},'measures':{'eligible':True,'published_return_pct':float(i-1003)}} for i in range(1000,1010)],'board':{'strong_row_ids':[str(i) for i in range(1009,1002,-1)],'weak_row_ids':['1002','1001','1000'],'leader_topic_ids':['synthetic'],'claims':[{'text':'SYNTHETIC 非真EP65行情'}],'display_precision':2}}).encode()
if sys.argv[5]=='correction':
 extra['ep65/correction-display-decisions.json']=json.dumps({'schema_version':'correction-display-decisions/v1','episode':'EP65','suppressed_corrections':[]}).encode()
manifest,pin=m.build_run(Path(sys.argv[2]),extra=extra)
print(pin)`
  const r = spawnSync('python3', ['-c', code, HERE, root, weekly ? 'weekly' : 'missing', sector ? 'sector' : 'none', correction ? 'correction' : 'none'], {
    shell: false, encoding: 'utf8', timeout: 60000, maxBuffer: 1024 ** 2,
    env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' },
  })
  assert.equal(r.status, 0, r.stderr || r.error?.message)
  assert.match(r.stdout.trim(), /^[a-f0-9]{64}$/)
  return r.stdout.trim()
}
function fixture(t, weekly = true, sector = false, correction = false) {
  // Like the existing native render fixture, stay below the repo for actual
  // producer dependency resolution. Only this unique SYNTHETIC tree is owned.
  const root = fs.mkdtempSync(path.join(HERE, '../review/claude-app-skills-pilot-2026-10-16/ep65-r11-weekly-SYNTHETIC-'))
  t.after(() => {
    const lock = path.join(root, 'data/ep65-flow/.writer')
    if (fs.existsSync(lock)) {
      assert.equal(fs.lstatSync(lock).isSymbolicLink(), false)
      assert.equal(doc(root, 'data/ep65-flow/.writer/protocol.json').schema, 'ep65-writer-kernel/1')
      const names = fs.readdirSync(lock), owners = names.filter(name => name.endsWith('.owner.json'))
      assert.ok(owners.length > 0, `Missing writer receipt; inspect SYNTHETIC fixture ${root}`)
      assert.equal(names.length, 1 + 2 * owners.length)
      for (const name of owners) assert.deepEqual(JSON.parse(fs.readFileSync(path.join(lock, name.replace('.owner.', '.done.')))), { ownerSha: sha(fs.readFileSync(path.join(lock, name))) })
      return // Preserve this owned SYNTHETIC tree and every persistent lock receipt.
    }
    fs.rmSync(root, { recursive: true, force: true })
  })
  const packageDirectory = path.join(root, 'package')
  const packageSha = nativeRun(packageDirectory, weekly, sector, correction)
  put(root, 'episode-registry.json', read(packageDirectory, 'sources/episode-registry.json'))
  initializeFlow({ root, packageDirectory, expectedPackageSha: packageSha, expectedSkillSha: sha('SYNTHETIC skill'), gateRoots: { B: path.join(root, 'data/ep65-flow/sandboxes/B') } })
  const values = {
    'broadcast-script.md': 'SYNTHETIC fixture manuscript; NOT EP65 content.\n',
    'candidate-review.md': 'SYNTHETIC self-review only; NOT independent ACCEPT.\n',
    'title-and-description.md': '## 推薦標題\nEP.65 SYNTHETIC candidate\n## 節目描述\nSYNTHETIC ONLY\n',
  }
  const files = Object.entries(values).map(([name, value]) => {
    put(root, `intake/B/0/${name}`, value)
    return { path: name, bytes: Buffer.byteLength(value), sha256: sha(value) }
  }).sort((a, b) => a.path.localeCompare(b.path, 'en'))
  const manifest = { schema: 'jcv-ep65-app-intake/1', episode: 'ep65', candidate: 'B', revision: 0, package_sha256: packageSha, skill_zip_sha256: sha('SYNTHETIC skill'), parent_subject_sha256: null, files, provenance: 'CLAUDE_APP_DECLARED_NOT_INDEPENDENTLY_VERIFIED' }
  const submission = JSON.stringify({ ...manifest, schema: 'jcv-ep65-app-submission/1', author_platform: 'Claude app' })
  put(root, 'intake/B/0/submission.json', submission)
  Object.assign(manifest, { submission_sha256: sha(submission), status: 'RECEIVED_UNREVIEWED', recording_ready: false, publication_allowed: false })
  manifest.subject_sha256 = candidateSubject(manifest)
  const manifestPath = put(root, 'intake/B/0/manifest.json', manifest)
  assert.equal(registerCandidate({ root, manifestPath }).ok, true)
  return { root, packageSha }
}
const current = f => snapshot(f).candidates.find(c => c.id === 'B')
const state = f => doc(f.root, 'data/ep65-flow/state.json')
function request(f, operation, c, extra = {}) {
  return handleRequest({ root: f.root, trustedActor: 'owner', request: {
    version: 1, episode: 65, actor: 'owner', operation,
    input: { candidateId: c.id, expectedRevision: c.revision, contentSha: c.contentSha, packageSha: c.packageSha, ...extra },
  } })
}
function artifact(f, c, size, cardId = 'weekly-scorecard') {
  return handleRequest({ root: f.root, request: { version: 1, episode: 65, operation: 'card_artifact', input: { candidateId: c.id, contentSha: c.contentSha, cardId, size } } })
}
function originals(f, candidates = []) {
  const saved = new Map()
  function walk(rel) {
    for (const e of fs.readdirSync(path.join(f.root, rel), { withFileTypes: true })) {
      const p = `${rel}/${e.name}`
      assert.equal(e.isSymbolicLink(), false)
      if (e.isDirectory()) walk(p)
      else saved.set(p, read(f.root, p))
    }
  }
  walk('package'); walk('intake')
  for (const c of candidates) walk(`data/ep65-flow/${c.relative}`)
  saved.set('episode-registry.json', read(f.root, 'episode-registry.json'))
  return () => { for (const [p, b] of saved) assert.deepEqual(read(f.root, p), b, `SYNTHETIC original changed: ${p}`) }
}
function pngDimensions(b, width, height) {
  assert.deepEqual(b.subarray(0, 8), Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
  assert.equal(b.toString('ascii', 12, 16), 'IHDR')
  assert.equal(b.readUInt32BE(16), width)
  assert.equal(b.readUInt32BE(20), height)
}
function noSuccessfulPreview(f) {
  const c = current(f)
  assert.ok(c.cards.every(card => card.status !== 'PREVIEW_UNREVIEWED'))
  const m = doc(f.root, `data/ep65-flow/${c.relative}/manifest.json`)
  assert.equal((m.previews ?? []).length, 0)
  const base = path.join(f.root, 'data/ep65-flow/previews')
  if (fs.existsSync(base)) for (const name of fs.readdirSync(base)) {
    const p = path.join(base, name, 'projection.json')
    if (fs.existsSync(p)) assert.notEqual(JSON.parse(fs.readFileSync(p)).status, 'PREVIEW_UNREVIEWED')
  }
}

test('R11 SYNTHETIC: real weekly render -> snapshot -> exact original/thumb artifacts; r1 budget and originals survive', { timeout: 240000 }, async t => {
  // Deliberately no sector-board source: weekly rendering is its own series.
  const f = fixture(t), first = current(f)
  const revised = await request(f, 'revise_draft', first, { idempotencyKey: 'synthetic-r1', draft: first.draft + 'SYNTHETIC r1 full manuscript.\n', title: first.title, selfReview: 'SYNTHETIC r1; no gate PASS claim.' })
  assert.equal(revised.ok, true, JSON.stringify(revised))
  const before = current(f), history = state(f).histories
  assert.equal(before.revision, 1)
  assert.equal(history.B.length, 2)
  const unchanged = originals(f, [first, before])
  const rendered = await request(f, 'render_card', before, { idempotencyKey: 'synthetic-weekly-render', cardId: 'weekly-scorecard' })
  // Expected RED on base: CARD_PRODUCER_NOT_CONNECTED_FOR_SERIES (503).
  assert.equal(rendered.ok, true, JSON.stringify(rendered))
  assert.equal(rendered.status, 200)
  assert.equal(rendered.recordingReady, false)
  assert.equal(rendered.publicationAllowed, false)
  const view = await handleRequest({ root: f.root, request: { version: 1, episode: 65, operation: 'snapshot' } })
  assert.equal(view.ok, true)
  assert.equal(view.recordingReady, false)
  assert.equal(view.publicationAllowed, false)
  assert.equal(view.selection, null)
  const c = view.candidates.find(c => c.id === 'B')
  assert.equal(c.contentSha, rendered.subjectSha)
  assert.notEqual(c.contentSha, before.contentSha)
  assert.deepEqual(c.cards.map(card => [card.id, card.status, card.renderable, card.contentSha]), [['weekly-scorecard', 'PREVIEW_UNREVIEWED', true, c.contentSha]])
  assert.equal(c.checks.status, 'NOT_RUN')
  assert.equal(c.revision, before.revision)
  assert.equal(c.draft, before.draft)
  assert.equal(c.previousDraft, first.draft)
  assert.equal(c.capabilities.reviseDraft, false)
  assert.deepEqual(state(f).histories, { ...history, B: [history.B[0], c.contentSha] })
  const m = doc(f.root, `data/ep65-flow/${c.relative}/manifest.json`)
  assert.equal(m.context_parent_subject_sha256, before.contentSha)
  assert.deepEqual(m.files, doc(f.root, `data/ep65-flow/${before.relative}/manifest.json`).files)
  const preview = m.previews.find(p => p.cardId === 'weekly-scorecard')
  assert.ok(preview)
  assert.match(preview.directory, /^data\/ep65-flow\/previews\/[a-f0-9-]+$/)
  assert.equal(preview.status, 'PREVIEW_UNREVIEWED')
  assert.equal(preview.recordingReady, false)
  assert.equal(preview.inputSubjectSha, before.contentSha)
  const proof = doc(f.root, `${preview.directory}/projection.json`)
  assert.equal(hashObject(proof), preview.proofSha)
  assert.equal(proof.schema, 'ep65-weekly-scorecard-preview/1')
  assert.equal(proof.cardId, 'weekly-scorecard')
  assert.equal(proof.status, 'PREVIEW_UNREVIEWED')
  assert.notEqual(proof.formal, true)
  assert.equal(proof.inputContentSha, before.contentSha)
  assert.equal(proof.sourceSha, sha(read(f.root, `package/sources/${WEEKLY}`)))
  assert.equal(proof.codePins['gen-weekly-scorecard.mjs'], sha(fs.readFileSync(path.join(HERE, 'gen-weekly-scorecard.mjs'))))
  for (const [size, w, h] of [['original', 1080, 1920], ['thumb', 240, 427]]) {
    const image = await artifact(f, c, size)
    assert.equal(image.ok, true, JSON.stringify(image))
    assert.equal(image.mimeType, 'image/png')
    assert.equal(image.contentSha, c.contentSha)
    const b = Buffer.from(image.dataBase64, 'base64')
    pngDimensions(b, w, h)
    assert.equal(b.length, preview[size].bytes)
    assert.equal(sha(b), preview[size].sha256)
    assert.equal(image.sha256, preview[size].sha256)
    assert.deepEqual(b, read(f.root, `${preview.directory}/${size}.png`))
    const stale = await artifact(f, before, size)
    assert.equal(stale.ok, false)
    assert.equal(stale.status, 409)
  }
  const committed = read(f.root, 'data/ep65-flow/state.json')
  const staleRender = await request(f, 'render_card', before, { idempotencyKey: 'synthetic-stale-render', cardId: 'weekly-scorecard' })
  assert.equal(staleRender.status, 409)
  const overBudget = await request(f, 'revise_draft', c, { idempotencyKey: 'synthetic-r2-refused', draft: c.draft + 'FORBIDDEN', title: c.title, selfReview: 'SYNTHETIC must reject' })
  assert.equal(overBudget.status, 409)
  assert.match(overBudget.error, /REVISION_LIMIT/)
  assert.deepEqual(read(f.root, 'data/ep65-flow/state.json'), committed)
  assert.equal(fs.existsSync(path.join(f.root, 'ep65/draft.md')), false)
  unchanged()
})

test('R11 SYNTHETIC: genuinely absent frozen weekly source rejects without a successful preview', async t => {
  const f = fixture(t, false), c = current(f), unchanged = originals(f, [c])
  const history = state(f).histories
  const out = await request(f, 'render_card', c, { idempotencyKey: 'synthetic-weekly-missing', cardId: 'weekly-scorecard' })
  assert.equal(out.ok, false)
  assert.ok([422, 503].includes(out.status), JSON.stringify(out))
  assert.match(out.error ?? out.preview?.reason ?? '', /WEEKLY/i)
  assert.match(out.error ?? out.preview?.reason ?? '', /MISSING|NOT_FOUND/i)
  assert.equal(out.recordingReady, false)
  assert.notEqual(out.preview?.status, 'PREVIEW_UNREVIEWED')
  assert.equal(current(f).contentSha, c.contentSha)
  assert.deepEqual(state(f).histories, history)
  noSuccessfulPreview(f)
  const image = await artifact(f, c, 'original')
  assert.equal(image.ok, false)
  assert.match(image.error, /CARD_ARTIFACT_NOT_AVAILABLE/)
  assert.equal(snapshot(f).recordingReady, false)
  unchanged()
})

test('R11 SYNTHETIC: unknown/traversal card IDs and wrong subjects fail through real requests without state mutation', async t => {
  const f = fixture(t), c = current(f), unchanged = originals(f, [c])
  const before = read(f.root, 'data/ep65-flow/state.json')
  for (const [i, cardId] of ['not-declared', '../../secret', '__proto__', 'constructor'].entries()) {
    const out = await request(f, 'render_card', c, { idempotencyKey: `synthetic-unknown-${i}`, cardId })
    assert.equal(out.ok, false, JSON.stringify(out))
    assert.match(out.error, /CARD/)
    assert.equal((await artifact(f, c, 'original', cardId)).ok, false)
  }
  const stale = { ...c, contentSha: sha('SYNTHETIC wrong subject') }
  assert.equal((await request(f, 'render_card', stale, { idempotencyKey: 'synthetic-wrong-subject', cardId: 'weekly-scorecard' })).status, 409)
  assert.equal((await artifact(f, stale, 'thumb')).status, 409)
  assert.deepEqual(read(f.root, 'data/ep65-flow/state.json'), before)
  noSuccessfulPreview(f)
  unchanged()
})


test('R11 phone snapshot offers the current frozen weekly series before first render', t => {
 const f=fixture(t), c=current(f)
 const card=c.cards.find(x=>x.id==='weekly-scorecard')
 assert.ok(card,'phone must show the weekly render control before any artifact exists')
 assert.equal(card.renderable,true); assert.equal(card.status,'NOT_RENDERED')
 assert.equal(c.capabilities.renderCard,true)
})

test('R11 real sequential weekly and sector rendering keeps both current artifacts on one subject', {timeout:240000},async t=>{
 const f=fixture(t,true,true), first=current(f)
 const weekly=await request(f,'render_card',first,{idempotencyKey:'two-weekly',cardId:'weekly-scorecard'})
 assert.equal(weekly.ok,true,JSON.stringify(weekly))
 const before=current(f)
 const sector=await request(f,'render_card',before,{idempotencyKey:'two-sector',cardId:'sector-board'})
 assert.equal(sector.ok,true,JSON.stringify(sector))
 const c=current(f)
 assert.deepEqual(c.cards.filter(x=>x.status==='PREVIEW_UNREVIEWED').map(x=>x.id).sort(),['sector-board','weekly-scorecard'])
 for(const id of ['sector-board','weekly-scorecard']) {
  const image=await artifact(f,c,'original',id);assert.equal(image.ok,true,JSON.stringify(image))
 }
 const m=doc(f.root,`data/ep65-flow/${c.relative}/manifest.json`)
 assert.equal(m.previews.length,2)
 for(const preview of m.previews)assert.equal(preview.inputSubjectSha,before.contentSha)
 assert.equal(c.revision,0);assert.equal(state(f).histories.B.length,1)
 assert.equal(c.draft,first.draft);assert.equal(snapshot(f).recordingReady,false)
})


test('R11 M1 rejects a sandbox correction that was absent from the frozen package',async t=>{
 const f=fixture(t), c=current(f)
 prepareCandidateWorkspace({root:f.root,arm:'B'})
 const correction='ep65/correction-display-decisions.json'
 assert.equal(fs.existsSync(path.join(f.root,'package/sources',correction)),false)
 put(f.root,'data/ep65-flow/sandboxes/B/'+correction,{schema_version:'correction-display-decisions/v1',episode:'EP65',suppressed_corrections:[]})
 const before=read(f.root,'data/ep65-flow/state.json')
 const out=await request(f,'render_card',c,{idempotencyKey:'unfrozen-correction',cardId:'weekly-scorecard'})
 assert.equal(out.ok,false,JSON.stringify(out))
 assert.match(out.error,/CORRECTION_NOT_FROZEN/)
 assert.deepEqual(read(f.root,'data/ep65-flow/state.json'),before)
 noSuccessfulPreview(f)
})

test('R11 M1 accepts the exact correction declared in the frozen package', {timeout:120000},async t=>{
 const f=fixture(t,true,false,true), c=current(f)
 const expected=sha(read(f.root,'package/sources/ep65/correction-display-decisions.json'))
 const out=await request(f,'render_card',c,{idempotencyKey:'frozen-correction',cardId:'weekly-scorecard'})
 assert.equal(out.ok,true,JSON.stringify(out))
 const latest=current(f), m=doc(f.root,`data/ep65-flow/${latest.relative}/manifest.json`)
 const proof=doc(f.root,m.previews[0].directory+'/projection.json')
 assert.equal(proof.correctionSha,expected);assert.equal(out.recordingReady,false)
})
