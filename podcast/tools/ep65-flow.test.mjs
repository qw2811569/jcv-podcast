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
const put = (root, rel, value) => { const p = path.join(root, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, typeof value === 'string' ? value : JSON.stringify(value)); return p }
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
function seedSandbox(f, c) {
  const sandbox = path.join(f.root, 'data/ep65-flow/sandboxes/B')
  const manifest = JSON.parse(fs.readFileSync(path.join(f.root, 'package/manifest.json')))
  for (const row of manifest.files) {
    const target = path.join(sandbox, row.path); fs.mkdirSync(path.dirname(target), { recursive: true })
    fs.copyFileSync(path.join(f.root, 'package/sources', row.path), target)
  }
  put(sandbox, 'ep65/draft.md', c.draft)
  put(sandbox, 'ep65/title-and-description.md', '## 推薦標題\nEP.65 候選\n## 節目描述\n測試描述')
  return sandbox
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
test('未來A尚未產稿時只列缺件，不建立假候選', t => {
  const f = fixture(t); const out = snapshot(f)
  assert.equal(out.recordingReady, false)
  assert.equal(out.candidates.length, 0)
  assert.ok(out.gaps.includes('CANDIDATE_A_MISSING'))
  assert.equal(fs.existsSync(path.join(f.root, 'ep65')), false)
})
test('同包收件保留exact bytes，不能偽裝已審或已可錄', t => {
  const f = fixture(t); registerCandidate({ ...f, manifestPath: candidate(f) })
  const c = snapshot(f).candidates[0]
  assert.equal(c.draft, 'Claude app fixture原稿'); assert.equal(c.checks.status, 'NOT_RUN')
  assert.equal(c.packageSha, f.packageSha); assert.match(c.contentSha, /^[a-f0-9]{64}$/)
})
test('拒收錯包或偽造subject', t => {
  const f = fixture(t); const p = candidate(f); const v = JSON.parse(fs.readFileSync(p))
  v.package_sha256 = sha('wrong'); fs.writeFileSync(p, JSON.stringify(v))
  assert.throws(() => registerCandidate({ ...f, manifestPath: p }), /PACKAGE|SUBJECT/)
})
test('各最多一次修訂，舊版不覆蓋且subject漂移令檢查失效', t => {
  const f = fixture(t); registerCandidate({ ...f, manifestPath: candidate(f) })
  const first = snapshot(f).candidates[0]
  registerCandidate({ ...f, manifestPath: candidate(f, 'B', 1, first.contentSha) })
  assert.equal(snapshot(f).candidates[0].revision, 1)
  assert.throws(() => registerCandidate({ ...f, manifestPath: candidate(f, 'B', 2) }), /REVISION/)
})
test('不接受C端gate布林、缺雙稿時不產選稿nonce', async t => {
  const f = fixture(t); registerCandidate({ ...f, manifestPath: candidate(f) })
  const c = snapshot(f).candidates[0]
  const out = await handleRequest({ ...f, trustedActor: 'owner', request: { version: 1, operation: 'propose_selection', episode: 65, actor: 'owner', input: { candidateId: c.id, expectedRevision: c.revision, contentSha: c.contentSha, packageSha: c.packageSha, idempotencyKey: 'select-one', profile: 'recording', checks: { ok: true } } } })
  assert.equal(out.ok, false); assert.equal(out.status, 422); assert.equal(out.proposal, undefined)
})
test('保護recording binding；讀狀態不修改原件', async t => {
  const f = fixture(t); registerCandidate({ ...f, manifestPath: candidate(f) })
  const p = put(f.root, 'ep65/recording-binding.json', '{"protected":true}')
  const before = fs.readFileSync(p)
  const out = await handleRequest({ ...f, request: { version: 1, operation: 'run_checks', episode: 65, actor: 'owner', input: {} } })
  assert.equal(out.ok, false); assert.match(out.error, /RECORDED/); assert.deepEqual(fs.readFileSync(p), before)
})
test('未接backend的render或改選股不冒充完成', async t => {
  const f = fixture(t)
  const out = await handleRequest({ ...f, request: { version: 1, operation: 'render_card', episode: 65, actor: 'owner', input: {} } })
  assert.equal(out.ok, false); assert.equal(out.status, 503)
})
test('真正checker未配置時gate fail closed，零PASS收據', async t => {
  const f = fixture(t); registerCandidate({ ...f, manifestPath: candidate(f) })
  await assert.rejects(runCandidateChecks({ ...f, arm: 'B' }), { message: 'GATE_BACKEND_NOT_CONFIGURED', status: 503 })
  assert.equal(snapshot(f).candidates[0].checks.status, 'NOT_RUN')
})
test('package原件及候選snapshot被改後都阻擋', t => {
  const f = fixture(t); registerCandidate({ ...f, manifestPath: candidate(f) })
  put(f.root, 'package/sources/evidence/source.txt', 'tampered')
  assert.throws(() => snapshot(f), /PACKAGE/)
})
test('禁止未列package檔案及候選快照改寫', t => {
  const f = fixture(t); registerCandidate({ ...f, manifestPath: candidate(f) })
  const c = snapshot(f).candidates[0]
  put(f.root, `data/ep65-flow/${c.relative}/broadcast-script.md`, 'snapshot tampered')
  assert.throws(() => snapshot(f), /SHA_OR_BYTES_CHANGED/)
})
test('前端自報actor無法繞過可信P2server邊界', async t => {
  const f = fixture(t); registerCandidate({ ...f, manifestPath: candidate(f) })
  const c = snapshot(f).candidates[0]
  const request = { version: 1, episode: 65, operation: 'run_checks', actor: 'owner', input: { candidateId: c.id, expectedRevision: c.revision, contentSha: c.contentSha, packageSha: c.packageSha, idempotencyKey: 'gate', profile: 'recording' } }
  const out = await adapter({ root: f.root, raw: JSON.stringify(request) })
  assert.equal(out.status, 503); assert.equal(out.error, 'AUTHENTICATED_BRIDGE_REQUIRED')
})
test('adapter拒錯集，未init snapshot只讀且不造檔', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ep65-empty-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const out = await adapter({ root, raw: JSON.stringify({ version: 1, episode: 65, operation: 'snapshot' }) })
  assert.ok(out.gaps.includes('FROZEN_PACKAGE_NOT_INITIALIZED')); assert.equal(fs.existsSync(path.join(root, 'data')), false)
  assert.equal((await adapter({ root, raw: JSON.stringify({ version: 1, episode: 64, operation: 'snapshot' }) })).ok, false)
})
test('不搶占既有flow鎖，不刪外部鎖', async t => {
  const f = fixture(t); fs.mkdirSync(path.join(f.root, 'data/ep65-flow/.writer'))
  const out = await handleRequest({ ...f, request: { version: 1, episode: 65, operation: 'run_checks', input: {} } })
  assert.equal(out.status, 409); assert.equal(fs.existsSync(path.join(f.root, 'data/ep65-flow/.writer')), true)
})
test('真checker紅燈存console+subject receipt，不能自報PASS', async t => {
  const f = fixture(t, { gate: true }); registerCandidate({ ...f, manifestPath: candidate(f) })
  const c = snapshot(f).candidates[0]; seedSandbox(f, c)
  const out = await runCandidateChecks({ ...f, arm: 'B' })
  assert.equal(out.ok, false); assert.equal(out.checks.status, 'BLOCKED')
  const receipt = JSON.parse(fs.readFileSync(path.join(f.root, 'data/ep65-flow', out.checks.receipt)))
  assert.equal(receipt.subjectSha, c.contentSha); assert.equal(receipt.runs.length, 2)
  assert.equal(receipt.runs[1].name, 'recording_ready'); assert.notEqual(receipt.runs[1].exit, 0)
  for (const r of receipt.runs) assert.equal(sha(fs.readFileSync(path.join(f.root, 'data/ep65-flow', r.log))), r.logSha)
  if (process.env.EP65_FLOW_TEST_EVIDENCE_DIR) {
    const evidence = process.env.EP65_FLOW_TEST_EVIDENCE_DIR
    put(evidence, 'scope.json', { scope: 'SYNTHETIC_MISSING_INPUT_FIXTURE_REAL_CHECKER_BLOCKED', contentAccepted: false, externalWrites: 0 })
    put(evidence, 'receipt.json', receipt)
    for (const r of receipt.runs) put(evidence, `${r.name}.log`, fs.readFileSync(path.join(f.root, 'data/ep65-flow', r.log)).toString())
  }
})
test('純nonce消耗單次、expiry及exact candidate gate subject檢查', () => {
  const c = { id: 'B', revision: 1, contentSha: sha('candidate'), packageSha: sha('package'), checks: { receiptSha: sha('receipt') } }
  const subject = { candidateId: 'B', expectedRevision: 1, contentSha: c.contentSha, packageSha: c.packageSha, purpose: 'selection', gateReceiptSha: c.checks.receiptSha }
  const p = { actor: 'server-owner', used: false, expiresAt: '2026-10-21T10:05:00Z', payloadSha: sha(`${JSON.stringify(Object.fromEntries(Object.entries(subject).sort()))}\n`), subject }
  const input = { nonce: 'unit-nonce', confirmed: true, payloadSha: p.payloadSha }
  assert.throws(() => consumeSelectionProposal({ proposal: structuredClone(p), input, candidate: c, actor: 'other', now: new Date('2026-10-21T10:01:00Z') }), /NONCE/)
  assert.throws(() => consumeSelectionProposal({ proposal: structuredClone(p), input, candidate: c, actor: p.actor, now: new Date('2026-10-21T10:05:00Z') }), /NONCE/)
  const result = consumeSelectionProposal({ proposal: p, input, candidate: c, actor: p.actor, now: new Date('2026-10-21T10:01:00Z') })
  assert.equal(result.status, 'OWNER_SELECTED_NOT_SYNCED')
  assert.throws(() => consumeSelectionProposal({ proposal: p, input, candidate: c, actor: p.actor, now: new Date('2026-10-21T10:02:00Z') }), /NONCE/)
})
test('沒有本人selection/gate禁止正式Notion計畫，候選DB缺席不寫入', t => {
  const f = fixture(t); registerCandidate({ ...f, manifestPath: candidate(f) })
  assert.throws(() => notionPlan({ ...f, target: 'selected' }), /TWO_CANDIDATES/)
  assert.throws(() => notionPlan({ ...f, target: 'candidates' }), /DATABASE_NOT_CONFIGURED/)
  assert.equal(fs.existsSync(path.join(f.root, 'data/ep65-flow/notion')), false)
  assert.throws(() => captureAuthor(f), /FILE_MISSING/)
})
test('完整合成native鏈沿原manifest SHA接收，刪sidecar與legacy自證皆拒', t => {
  const f = fixture(t)
  const config = JSON.parse(fs.readFileSync(path.join(f.root, 'data/ep65-flow/config.json')))
  assert.equal(config.packageSha, f.packageSha)
  assert.equal(config.packageProof.manifestSha, f.packageSha)
  assert.match(config.packageProof.scope, /NOT_REMOTE_SIGNATURE/)
  for (const [name, key] of [['native.json', 'nativeSha'], ['native-transport.json', 'transportSha'], ['export-source.py', 'exporterSha'], ['source-manifest.json', 'sourceManifestSha']]) {
    const p = path.join(f.root, 'package', name); const raw = fs.readFileSync(p)
    assert.equal(config.packageProof[key], sha(raw))
    fs.unlinkSync(p); assert.throws(() => snapshot(f), /PACKAGE/); fs.writeFileSync(p, raw)
  }
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ep65-legacy-reject-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const m = { schema: 'jcv-ep65-data-package/1', episode: 'ep65', air_date: '2026-10-21', status: 'FROZEN', consumable: true, gaps: [], files: [] }
  const p = put(root, 'package/manifest.json', m)
  assert.throws(() => initializeFlow({ root, packageDirectory: path.dirname(p), expectedPackageSha: sha(fs.readFileSync(p)), expectedSkillSha: sha('skill') }), /PACKAGE_NATIVE_RUN_REQUIRED/)
  assert.equal(fs.existsSync(path.join(root, 'data')), false)
})

// Same workspace and real writer for both steps; no network or formal root bypass.
function notionWorkspace() {
  const pages = new Map(); const calls = []
  const client = { close() {}, async call(name, args) {
    calls.push([name, structuredClone(args)])
    if (name === 'API_post_search') return { results: [...pages.values()].map(p => p.page), has_more: false }
    if (name === 'API_retrieve_a_database') return { properties: { 名稱: { type: 'title' } } }
    if (name === 'API_post_page') {
      const id = `page${pages.size + 1}`
      const page = { id, url: `https://notion.so/${id}`, parent: args.parent, properties: { 名稱: { type: 'title', ...args.properties.名稱 } } }
      pages.set(id, { page, blocks: [] }); return page
    }
    const row = pages.get(args.page_id ?? args.block_id)
    if (name === 'API_retrieve_a_page') return row.page
    if (name === 'API_get_block_children') return { results: structuredClone(row.blocks), has_more: false }
    if (name === 'API_patch_block_children') { row.blocks.push(...args.children.map((b, i) => ({ ...b, id: `${args.block_id}-b${row.blocks.length + i}`, has_children: false }))); return { results: [] } }
    assert.fail(name)
  } }
  return { client, pages, calls }
}
test('EP63規模143檔/約73MB/5MB JSON與160KiB manifest能到真checker，缺研究仍BLOCKED', async t => {
  const f = fixture(t, { gate: true, scale: true }); registerCandidate({ ...f, manifestPath: candidate(f) })
  const c = snapshot(f).candidates[0]; seedSandbox(f, c)
  const manifest = JSON.parse(fs.readFileSync(path.join(f.root, 'package/manifest.json')))
  assert.equal(manifest.files.length, 143)
  assert.ok(manifest.files.reduce((n, r) => n + r.bytes, 0) > 73_176_335)
  assert.ok(fs.statSync(path.join(f.root, 'package/manifest.json')).size > 128 * 1024)
  const out = await runCandidateChecks({ ...f, arm: 'B' })
  assert.equal(out.error, 'REAL_RECORDING_GATE_BLOCKED')
  const receipt = JSON.parse(fs.readFileSync(path.join(f.root, 'data/ep65-flow', out.checks.receipt)))
  assert.equal(receipt.runs.length, 2); assert.equal(receipt.status, 'BLOCKED')
  assert.match(receipt.sandboxSha, /^[a-f0-9]{64}$/)
  if (process.env.EP65_FLOW_TEST_EVIDENCE_DIR) {
    const evidence = path.join(process.env.EP65_FLOW_TEST_EVIDENCE_DIR, 'scale')
    put(evidence, 'summary.json', { scope: 'SYNTHETIC_NATIVE_CHAIN_CAPACITY_REAL_CHECKER_BLOCKED_NOT_CONTENT_ACCEPTANCE', sourceCount: manifest.files.length, sourceBytes: manifest.files.reduce((n, r) => n + r.bytes, 0), largestSourceBytes: Math.max(...manifest.files.map(r => r.bytes)), manifestBytes: fs.statSync(path.join(f.root, 'package/manifest.json')).size, packageProof: receipt.packageProof })
    put(evidence, 'receipt.json', receipt)
    for (const r of receipt.runs) put(evidence, `${r.name}.log`, fs.readFileSync(path.join(f.root, 'data/ep65-flow', r.log)).toString())
  }
})
test('真D候選同步後同workspace真writer能建立正式頁，既有本人正式頁仍阻擋', async t => {
  const f = fixture(t, { writer: { enabled: true, hostname: os.hostname(), candidateDatabaseId: 'candidate-db' } })
  registerCandidate({ ...f, manifestPath: candidate(f) })
  const w = notionWorkspace()
  const out = await syncNotion({ ...f, target: 'candidates', maintenanceReference: 'SYNTHETIC_ONLY', clientFactory: async () => w.client })
  assert.equal(out.applied, true); assert.equal(w.pages.size, 1)
  const c = snapshot(f).candidates[0]
  const title = '## 推薦標題\nEP.65 候選\n## 節目描述\n測試描述'
  const projection = recordingProjection(c.draft, title)
  // Test the existing formal writer search directly. D selected path still requires
  // dual real gates/selection/canonical adoption/root gate before opening this writer.
  const formal = await syncRecordingNotion({ client: w.client, episode: 'ep65', projection, save: async () => {} })
  assert.equal(formal.status, 'DELIVERED'); assert.equal(w.pages.size, 2)
  const before = JSON.stringify([...w.pages]); const callsBefore = w.calls.length
  await assert.rejects(syncRecordingNotion({ client: w.client, episode: 'ep65', projection, save: async () => {} }), /NOTION_EXISTING_PAGE_REVIEW_REQUIRED/)
  assert.equal(JSON.stringify([...w.pages]), before)
  assert.ok(w.calls.slice(callsBefore).every(([method]) => method === 'API_post_search'))
  let clientOpened = false
  await assert.rejects(syncNotion({ ...f, target: 'selected', maintenanceReference: 'SYNTHETIC_ONLY', clientFactory: async () => { clientOpened = true; return w.client } }), /TWO_CANDIDATES/)
  assert.equal(clientOpened, false)
  if (process.env.EP65_FLOW_TEST_EVIDENCE_DIR) put(process.env.EP65_FLOW_TEST_EVIDENCE_DIR, 'notion-two-step.json', { scope: 'MOCK_WORKSPACE_REAL_P3_WRITER_TWO_STEPS_NO_NETWORK_NO_D_SELECTED_GATE_BYPASS', candidateTitle: w.pages.get('page1').page.properties.名稱.title[0].text.content, formalTitle: projection.title, formalMockReceipt: formal, existingFormalPagePreserved: true, selectedClientOpened: clientOpened, liveWrites: 0 })
})

test('支援樹仍有限：超16MiB regular檔、4096檔與深度32皆在checker前拒絕', async t => {
  for (const kind of ['file', 'count', 'depth']) {
    const f = fixture(t, { gate: true }); registerCandidate({ ...f, manifestPath: candidate(f) })
    const sandbox = seedSandbox(f, snapshot(f).candidates[0])
    if (kind === 'file') {
      const p = put(sandbox, 'support/oversized.bin', 'x'); fs.truncateSync(p, 16 * 1024 ** 2 + 1)
    } else if (kind === 'count') {
      for (let i = 0; i < 4097; i++) put(sandbox, `support/${i}.txt`, 'x')
    } else put(sandbox, `${'deep/'.repeat(34)}source.txt`, 'x')
    const expected = { file: /FILE_NOT_REGULAR_OR_TOO_LARGE/, count: /GATE_TREE_TOO_MANY_FILES/, depth: /GATE_TREE_TOO_DEEP/ }[kind]
    await assert.rejects(runCandidateChecks({ ...f, arm: 'B' }), expected)
    assert.equal(fs.existsSync(path.join(f.root, 'data/ep65-flow/gates')), false)
  }
})

test('共用proof helper缺件明報503，不建立placeholder PASS或狀態', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ep65-no-proof-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const packageDirectory = path.join(root, 'package'); const pin = nativeRun(packageDirectory)
  const exists = fs.existsSync
  t.mock.method(fs, 'existsSync', p => path.resolve(String(p)) === path.join(HERE, 'ep65-package-proof.py') ? false : exists(p))
  assert.throws(() => initializeFlow({ root, packageDirectory, expectedPackageSha: pin, expectedSkillSha: sha('skill') }), { message: 'PACKAGE_PROOF_HELPER_MISSING', status: 503 })
  assert.equal(exists(path.join(root, 'data/ep65-flow/config.json')), false)
})


test('真EP63唯讀143來源/73176335bytes與工具樹可digest，原件SHA前後相同', { skip: !process.env.EP65_FLOW_REAL_EP63_ROOT }, t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ep65-real-ep63-digest-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const code = `import json,sys,hashlib,shutil\nfrom pathlib import Path\nroot=Path(sys.argv[1]);target=Path(sys.argv[2]);ep='ep63'\nsnap=json.loads((root/ep/'cowork/method-snapshots/manifest.json').read_bytes())\nmapping={r['source_path']:r['snapshot_path'] for r in snap['inputs']};paths=set()\nfor phase in ['research','writing']:\n b=json.loads((root/ep/f'cowork/brief.{phase}.json').read_bytes())\n for r in b['required_inputs']+[v for v in b.get('input_dispositions',{}).values() if isinstance(v,dict) and v.get('consumable') is True]:paths.add(mapping.get(r['path'],r['path']))\npaths.update(['episode-registry.json',*[f'ep63/cowork/{n}' for n in ['brief.research.json','brief.writing.json','source-freeze.json','method-snapshots/manifest.json','staged/research-pack.md']]])\nrows=[]\nfor p in sorted(paths):\n raw=(root/p).read_bytes();dest=target/p;dest.parent.mkdir(parents=True,exist_ok=True);dest.write_bytes(raw);rows.append({'path':p,'bytes':len(raw),'sha256':hashlib.sha256(raw).hexdigest()})\nprint(json.dumps(rows))`
  const r = spawnSync('python3', ['-c', code, process.env.EP65_FLOW_REAL_EP63_ROOT, root], { shell: false, encoding: 'utf8', maxBuffer: 1024 ** 2 })
  assert.equal(r.status, 0, r.stderr)
  const rows = JSON.parse(r.stdout)
  assert.equal(rows.length, 143); assert.equal(rows.reduce((n, r) => n + r.bytes, 0), 73176335)
  assert.ok(rows.some(r => r.path.endsWith('.json') && r.bytes >= 5063857))
  const digest = treeDigest(root); assert.match(digest, /^[a-f0-9]{64}$/)
  assert.equal(treeDigest(root), digest)
  assert.match(treeDigest(HERE, true), /^[a-f0-9]{64}$/)
  for (const row of rows) assert.equal(sha(fs.readFileSync(path.join(process.env.EP65_FLOW_REAL_EP63_ROOT, row.path))), row.sha256)
  if (process.env.EP65_FLOW_TEST_EVIDENCE_DIR) {
    put(process.env.EP65_FLOW_TEST_EVIDENCE_DIR, 'real-ep63-digest.json', { scope: 'READONLY_CURRENT_EP63_BYTES_CAPACITY_NOT_FROZEN_EP65_NOT_CONTENT_ACCEPTANCE', sourceCount: rows.length, sourceBytes: rows.reduce((n, r) => n + r.bytes, 0), sandboxSha: digest, files: rows })
  }
})

test('digest總量仍有限：sandbox512MiB及工具支援樹128MiB超量拒絕', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ep65-tree-budget-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  for (let i = 0; i < 33; i++) { const p = put(root, `support-${i}.json`, 'x'); fs.truncateSync(p, 16 * 1024 ** 2) }
  assert.throws(() => treeDigest(root, true), /GATE_TREE_TOO_LARGE/)
  assert.throws(() => treeDigest(root), /GATE_TREE_TOO_LARGE/)
})

// D3: real HTTP facade must persist exact full revision, not a successful stub.
test('D3 全文修訂保留前版與同包subject且一次額度持久', async t => {
  const f = fixture(t); registerCandidate({ ...f, manifestPath: candidate(f) })
  const first = snapshot(f).candidates[0]
  const draft = '完整中文稿\n\n'.repeat(2300)
  const input = { candidateId: first.id, expectedRevision: first.revision, contentSha: first.contentSha, packageSha: first.packageSha, idempotencyKey: 'revise-full', draft, title: 'EP.65 本人編修候選', selfReview: '本人編修說明，仍須重新跑真雙審和錄音gate。' }
  const request = { version: 1, episode: 65, operation: 'revise_draft', actor: 'owner', input }
  const result = await adapter({ root: f.root, raw: JSON.stringify(request), trustedBridge: true })
  assert.equal(result.ok, true, JSON.stringify(result))
  const current = snapshot(f).candidates[0]
  assert.equal(current.draft, draft); assert.equal(current.previousDraft, first.draft)
  assert.equal(current.packageSha, first.packageSha); assert.notEqual(current.contentSha, first.contentSha)
  assert.equal(current.revision, 1); assert.equal(current.checks.status, 'NOT_RUN')
  assert.ok(current.diff.includes('完整中文稿')); assert.equal(current.capabilities.reviseDraft, false)
  const replay = await adapter({ root: f.root, raw: JSON.stringify(request), trustedBridge: true })
  assert.deepEqual(replay, result)
  const second = await adapter({ root: f.root, raw: JSON.stringify({ ...request, input: { ...input, expectedRevision: 1, contentSha: current.contentSha, idempotencyKey: 'second' } }), trustedBridge: true })
  assert.equal(second.ok, false); assert.match(second.error, /REVISION_LIMIT/)
  assert.equal(snapshot(f).candidates[0].draft, draft)
})
test('D3 snapshot exposes capabilities and no arbitrary image path is accepted', async t => {
 const f=fixture(t);registerCandidate({...f,manifestPath:candidate(f)})
 const c=snapshot(f).candidates[0]
 assert.deepEqual(c.cards,[]);assert.equal(c.previousDraft,null);assert.equal(typeof c.capabilities.reviseDraft,'boolean')
 const r=await adapter({root:f.root,raw:JSON.stringify({version:1,episode:65,operation:'card_artifact',input:{candidateId:c.id,contentSha:c.contentSha,cardId:'../../secret',size:'original'}})})
 assert.equal(r.ok,false);assert.match(r.error,/CARD/)
})
test('D3 actual prepare-workspace -> same candidate -> actual complete checker chain stays BLOCKED without real reviews',async t=>{
 const f=fixture(t,{gate:true});registerCandidate({...f,manifestPath:candidate(f)})
 const c=snapshot(f).candidates[0]
 const {main}=await import('./ep65-flow.mjs')
 const prepared=await main(['prepare-workspace','--root',f.root,'--arm','B'])
 assert.equal(prepared.ok,true)
 const workspace=path.join(f.root,'data/ep65-flow/sandboxes/B')
 assert.equal(fs.readFileSync(path.join(workspace,'ep65/draft.md'),'utf8'),c.draft)
 assert.equal(fs.readFileSync(path.join(workspace,'ep65/cowork/staged/broadcast-script.md'),'utf8'),c.draft)
 const r=await runCandidateChecks({...f,arm:'B'})
 assert.equal(r.checks.status,'BLOCKED');assert.equal(snapshot(f).selection,null)
 const plan=await handleRequest({...f,trustedActor:'owner',request:{version:1,episode:65,operation:'propose_selection',actor:'owner',input:{candidateId:c.id,expectedRevision:c.revision,contentSha:c.contentSha,packageSha:c.packageSha,idempotencyKey:'select-after-real-check',profile:'recording'}}})
 assert.equal(plan.ok,false);assert.match(plan.error,/TWO_CANDIDATES/)
})

test('D3 frozen focus owner proposal/confirmation changes subject and invalidates gates without rewriting rankings',async t=>{
 const f=fixture(t,{sector:true});registerCandidate({...f,manifestPath:candidate(f)})
 const c=snapshot(f).candidates[0]
 const source=fs.readFileSync(path.join(f.root,'package/sources/ep65/sector-board.json'))
 assert.equal(c.capabilities.editorialChoice,true)
 const base={candidateId:c.id,expectedRevision:c.revision,contentSha:c.contentSha,packageSha:c.packageSha}
 const request=(operation,input)=>handleRequest({...f,trustedActor:'owner',request:{version:1,episode:65,operation,actor:'owner',input:{...base,...input}}})
 const proposed=await request('propose_editorial_choice',{idempotencyKey:'focus-propose',beforeSymbols:c.selection,afterSymbols:['1009'],reason:'合成本人焦點',ownerText:'合成本人明確確認，不是真本人紀錄'})
 assert.equal(proposed.ok,true,JSON.stringify(proposed));assert.equal(proposed.proposal.subject.purpose,'editorial_choice')
 assert.equal(snapshot(f).candidates[0].contentSha,c.contentSha)
 const confirmed=await request('confirm_editorial_choice',{idempotencyKey:'focus-confirm',nonce:proposed.proposal.nonce,payloadSha:proposed.proposal.payloadSha,confirmed:true})
 assert.equal(confirmed.ok,true,JSON.stringify(confirmed))
 const next=snapshot(f).candidates[0];assert.notEqual(next.contentSha,c.contentSha);assert.deepEqual(next.selection,['1009']);assert.equal(next.revision,0)
 assert.equal(next.checks.status,'NOT_RUN');assert.equal(next.draft,c.draft)
 assert.deepEqual(fs.readFileSync(path.join(f.root,'package/sources/ep65/sector-board.json')),source)
 const repeated=await request('confirm_editorial_choice',{idempotencyKey:'focus-confirm',nonce:proposed.proposal.nonce,payloadSha:proposed.proposal.payloadSha,confirmed:true})
 assert.deepEqual(repeated,confirmed)
 const invalid=await handleRequest({...f,trustedActor:'owner',request:{version:1,episode:65,operation:'propose_editorial_choice',actor:'owner',input:{...base,contentSha:next.contentSha,idempotencyKey:'bad-focus',beforeSymbols:['1009'],afterSymbols:['9999'],reason:'bad',ownerText:'bad'}}})
 assert.equal(invalid.ok,false);assert.match(invalid.error,/FOCUS/)
})
test('D3 actual CLI preserves UTF8 codepoint split across separate stdin chunks',async t=>{
 const f=fixture(t);registerCandidate({...f,manifestPath:candidate(f)})
 const c=snapshot(f).candidates[0]
 const draft='中文稿\n\n'.repeat(12000)
 const raw=Buffer.from(JSON.stringify({version:1,episode:65,operation:'revise_draft',actor:'owner',input:{candidateId:c.id,expectedRevision:0,contentSha:c.contentSha,packageSha:c.packageSha,idempotencyKey:'split-utf8',draft,title:c.title,selfReview:'完整自審原文，不冒PASS'}}))
 const {spawn}=await import('node:child_process')
 const out=await new Promise((resolve,reject)=>{
  const child=spawn(process.execPath,[path.join(HERE,'ep65-flow-adapter.mjs'),'--root',f.root],{env:{...process.env,EP65_FLOW_TRUSTED_BRIDGE:'1'}})
  const parts=[];child.stdout.on('data',b=>parts.push(b));child.on('error',reject);child.on('close',()=>{try{resolve(JSON.parse(Buffer.concat(parts).toString()))}catch(e){reject(e)}})
  const split=raw.indexOf(Buffer.from('中文稿'))+1;child.stdin.write(raw.subarray(0,split));setTimeout(()=>child.stdin.end(raw.subarray(split)),30)
 })
 assert.equal(out.ok,true,JSON.stringify(out));assert.equal(sha(snapshot(f).candidates[0].draft),sha(draft))
})

test('D3 actual adapter -> frozen source -> existing renderer -> authenticated SHA-pinned PNG -> full recording blocker',async t=>{
 const f=fixture(t,{gate:true,sector:true,local:true});registerCandidate({...f,manifestPath:candidate(f)})
 const c=snapshot(f).candidates[0]
 const req={version:1,episode:65,operation:'render_card',actor:'owner',input:{candidateId:c.id,expectedRevision:c.revision,contentSha:c.contentSha,packageSha:c.packageSha,idempotencyKey:'render-real',cardId:'sector-board'}}
 const rendered=await adapter({root:f.root,raw:JSON.stringify(req),trustedBridge:true})
 assert.equal(rendered.ok,true,JSON.stringify(rendered))
 const current=snapshot(f).candidates[0];assert.notEqual(current.contentSha,c.contentSha);assert.equal(current.cards[0].status,'PREVIEW_UNREVIEWED')
 const image=await adapter({root:f.root,raw:JSON.stringify({version:1,episode:65,operation:'card_artifact',input:{candidateId:c.id,cardId:'sector-board',size:'original',contentSha:current.contentSha}})})
 assert.equal(image.ok,true,JSON.stringify(image));const png=Buffer.from(image.dataBase64,'base64');assert.equal(sha(png),image.sha256);assert.equal(png.readUInt32BE(16),1080)
 const old=await adapter({root:f.root,raw:JSON.stringify({version:1,episode:65,operation:'card_artifact',input:{candidateId:c.id,cardId:'sector-board',size:'thumb',contentSha:c.contentSha}})})
 assert.equal(old.status,409)
 const gate=await runCandidateChecks({...f,arm:'B'});assert.equal(gate.checks.status,'BLOCKED')
 assert.equal(snapshot(f).recordingReady,false)
 if(process.env.EP65_FLOW_TEST_EVIDENCE_DIR){const evidence=process.env.EP65_FLOW_TEST_EVIDENCE_DIR;fs.mkdirSync(evidence,{recursive:true});fs.writeFileSync(path.join(evidence,'flow-preview-original.png'),png);put(evidence,'flow-preview-scope.json',{scope:'SYNTHETIC_FIXTURE_ACTUAL_ADAPTER_AND_EXISTING_RENDERER_NOT_NATIVE_EP65',subjectSha:current.contentSha,sourcePackage:f.packageSha,gate:gate.checks,recordingReady:false})}
})

test('D3 owner focus nonce remains confirmable after real checker produced a receipt',()=>{
 const c={id:'B',revision:0,contentSha:sha('content'),packageSha:sha('package'),checks:{status:'BLOCKED',receiptSha:sha('failed actual checker receipt')}}
 const subject={candidateId:'B',expectedRevision:0,contentSha:c.contentSha,packageSha:c.packageSha,purpose:'editorial_choice',beforeSymbols:['1009','1008'],afterSymbols:['1009'],reason:'synthetic owner focus',ownerText:'synthetic only'}
 const payloadSha=sha(JSON.stringify(Object.fromEntries(Object.entries(subject).sort()))+'\n')
 const proposal={actor:'owner',used:false,expiresAt:'2026-10-21T10:05:00Z',subject,payloadSha}
 const confirmed=consumeSelectionProposal({proposal,input:{nonce:'synthetic',payloadSha,confirmed:true},candidate:c,actor:'owner',now:new Date('2026-10-21T10:01:00Z'),expectedPurpose:'editorial_choice'})
 assert.equal(confirmed.status,'OWNER_FOCUS_CONFIRMED');assert.equal(proposal.used,true)
})

test('D3 bounded tail diff shows changed end of long draft without truncating either original',async t=>{
 const f=fixture(t);f.customDraft='共同長稿內容\n'.repeat(8000)+'原版最後一句\n';registerCandidate({...f,manifestPath:candidate(f)})
 const c=snapshot(f).candidates[0],draft=f.customDraft.replace('原版最後一句','新版最後一句')
 const r=await handleRequest({...f,trustedActor:'owner',request:{version:1,episode:65,operation:'revise_draft',actor:'owner',input:{candidateId:c.id,expectedRevision:0,contentSha:c.contentSha,packageSha:c.packageSha,idempotencyKey:'tail-edit',draft,title:c.title,selfReview:'合成尾段變更說明，仍須重跑真gate。'}}})
 assert.equal(r.ok,true,JSON.stringify(r));const next=snapshot(f).candidates[0]
 assert.equal(sha(next.previousDraft),sha(f.customDraft));assert.equal(sha(next.draft),sha(draft))
 assert.ok(next.diff.includes('- 原版最後一句'));assert.ok(next.diff.includes('+ 新版最後一句'));assert.ok(Buffer.byteLength(next.diff)<=64*1024)
})
test('D3 producer NOOP_SELF_REVIEWED_DRAFT exact output/brief capture is idempotent with immutable raw author receipts',t=>{
 const f=normalAuthorFixture(t)
 const a=fs.readFileSync(path.join(f.root,'data/author-jobs/ep65/latest.json'),'utf8'),author=JSON.parse(a)
 const result=captureAuthor({...f,inspect:()=>({state:'SELF_REVIEWED_DRAFT'})})
 assert.equal(result.ok,true)
 const first=snapshot(f).candidates[0],firstManifest=fs.readFileSync(path.join(f.root,'data/ep65-flow',first.relative,'manifest.json'))
 const b=JSON.stringify({...author,updated_at:'synthetic second normal window',next_action:'NOOP metadata only'});put(f.root,'data/author-jobs/ep65/latest.json',b)
 const repeated=captureAuthor({...f,inspect:()=>({state:'SELF_REVIEWED_DRAFT'})})
 assert.equal(repeated.disposition,'EXACT_NOOP');assert.equal(snapshot(f).candidates[0].contentSha,first.contentSha)
 assert.deepEqual(fs.readFileSync(path.join(f.root,'data/ep65-flow',first.relative,'manifest.json')),firstManifest)
 for(const original of [a,b])assert.equal(fs.readFileSync(path.join(f.root,'data/ep65-flow/author-receipts',sha(original)+'.json'),'utf8'),original)
 assert.throws(()=>captureAuthor({...f,inspect:undefined}),/AUTHOR_CURRENT_STAGED_CHECK_NOT_READY/)
 put(f.root,'data/author-jobs/ep65/latest.json',{...author,output:{...author.output,review_md:sha('tampered')}})
 assert.throws(()=>captureAuthor({...f,inspect:()=>({state:'SELF_REVIEWED_DRAFT'})}),/AUTHOR_OUTPUT_DRIFT/)
})

test('手機正式頁同步先核當次選稿，錯subject不開Notion client', async t => {
  const f = fixture(t); registerCandidate({ ...f, manifestPath: candidate(f) })
  let opened = false
  await assert.rejects(syncNotion({ ...f, target: 'selected', expectedSubjectSha: sha('another selected manuscript'), maintenanceReference: 'SYNTHETIC', clientFactory: async () => { opened = true; throw Error('UNEXPECTED_NOTION_CALL') } }), /NOTION_SELECTED_SUBJECT_DRIFT/)
  assert.equal(opened, false)
})

test('手機只提供當版已讀回正式頁的網址，錯包或外部網址不顯示', t => {
  const f = fixture(t); registerCandidate({ ...f, manifestPath: candidate(f) })
  const c = snapshot(f).candidates[0]
  const statePath = path.join(f.root, 'data/ep65-flow/state.json')
  const state = JSON.parse(fs.readFileSync(statePath)); state.selection = { candidateId: c.id, contentSha: c.contentSha }; put(f.root, 'data/ep65-flow/state.json', state)
  const receiptPath = `data/ep65-flow/notion/selected/${c.arm}-${c.contentSha}.json`
  const receipt = { status: 'DELIVERED', subject_sha256: c.contentSha, package_sha256: c.packageSha, readback_sha256: sha('synthetic readback'), page_url: 'https://www.notion.so/selected' }
  put(f.root, receiptPath, receipt)
  assert.equal(snapshot(f).notionReadonlyUrl, receipt.page_url)
  for (const patch of [{ package_sha256: sha('other package') }, { page_url: 'https://unrelated.example/' }, { status: 'CREATING' }]) {
    put(f.root, receiptPath, { ...receipt, ...patch }); assert.equal(snapshot(f).notionReadonlyUrl, null)
  }
})


test('R2 selection nonce consumer rejects a focus-purpose or unknown-purpose proposal without consuming it',()=>{
 const c={id:'B',revision:0,contentSha:sha('candidate'),packageSha:sha('package'),checks:{receiptSha:sha('gate')}}
 for(const purpose of ['editorial_choice','unknown']){
  const subject={candidateId:'B',expectedRevision:0,contentSha:c.contentSha,packageSha:c.packageSha,purpose,gateReceiptSha:c.checks.receiptSha}
  const payloadSha=sha(JSON.stringify(Object.fromEntries(Object.entries(subject).sort()))+'\n')
  const proposal={actor:'owner',used:false,expiresAt:'2026-10-21T10:05:00Z',subject,payloadSha}
  assert.throws(()=>consumeSelectionProposal({proposal,input:{nonce:'synthetic',payloadSha,confirmed:true},candidate:c,actor:'owner',now:new Date('2026-10-21T10:01:00Z')}),/PURPOSE/)
  assert.equal(proposal.used,false)
 }
})

function normalAuthorFixture(t, options = {}) {
 const f=fixture(t,options)
 for(const rel of ['ep65/cowork/brief.research.json','ep65/cowork/brief.writing.json'])put(f.root,rel,fs.readFileSync(path.join(f.root,'package/sources',rel)).toString())
 const p=candidate(f),m=JSON.parse(fs.readFileSync(p)),dir=path.dirname(p)
 for(const [file,target] of [['broadcast-script.md','ep65/cowork/staged/broadcast-script.md'],['title-and-description.md','ep65/cowork/staged/title-and-description.md'],['candidate-review.md','ep65/cowork/review.md']])put(f.root,target,fs.readFileSync(path.join(dir,file)).toString())
 const author={schema_version:'podcast-author/v1',episode:'ep65',status:'NOOP_SELF_REVIEWED_DRAFT',fixture_scope:'SYNTHETIC_RECEIPT_WITH_EXPLICIT_STAGED_INSPECTOR_INJECTION',source_sha256:{research_brief:sha(fs.readFileSync(path.join(f.root,'ep65/cowork/brief.research.json'))),writing_brief:sha(fs.readFileSync(path.join(f.root,'ep65/cowork/brief.writing.json')))},output:{staged:Object.fromEntries(m.files.filter(x=>x.path!=='candidate-review.md').map(x=>[x.path,x.sha256])),review_md:m.files.find(x=>x.path==='candidate-review.md').sha256}}
 const a=JSON.stringify(author);put(f.root,'data/author-jobs/ep65/latest.json',a)
 return {...f,inspect:()=>({state:'SELF_REVIEWED_DRAFT'})}
}

async function ownerFocus(f, symbols, key) {
 const c=snapshot(f).candidates.find(c=>c.arm==='A')
 const base={candidateId:c.id,expectedRevision:c.revision,contentSha:c.contentSha,packageSha:c.packageSha}
 const request=(operation,input)=>handleRequest({...f,trustedActor:'owner',request:{version:1,episode:65,operation,actor:'owner',input:{...base,...input}}})
 const p=await request('propose_editorial_choice',{idempotencyKey:key+'-propose',beforeSymbols:c.selection,afterSymbols:symbols,reason:'synthetic context',ownerText:'synthetic owner only'})
 assert.equal(p.ok,true,JSON.stringify(p))
 const r=await request('confirm_editorial_choice',{idempotencyKey:key+'-confirm',nonce:p.proposal.nonce,payloadSha:p.proposal.payloadSha,confirmed:true})
 assert.equal(r.ok,true,JSON.stringify(r))
}
test('author context retry follows verified A ancestors without mutating state or originals',async t=>{
 const f=normalAuthorFixture(t,{sector:true})
 assert.equal(captureAuthor(f).ok,true)
 assert.equal(captureAuthor(f).disposition,'EXACT_NOOP')
 const base=snapshot(f).candidates[0]
 const original=path.join(f.root,'data/ep65-flow',base.relative,'manifest.json')
 const raw=fs.readFileSync(original),mtime=fs.statSync(original).mtimeMs
 for(const [i,symbols] of [['one',['1009']],['two',['1008']]]){
  await ownerFocus(f,symbols,i)
  const stateFile=path.join(f.root,'data/ep65-flow/state.json'),before=fs.readFileSync(stateFile),stamp=fs.statSync(stateFile).mtimeMs
  for(let tick=0;tick<3;tick++)assert.equal(captureAuthor(f).disposition,'VERIFIED_AUTHOR_CONTEXT_NOOP')
  assert.deepEqual(fs.readFileSync(stateFile),before);assert.equal(fs.statSync(stateFile).mtimeMs,stamp)
 }
 assert.deepEqual(fs.readFileSync(original),raw);assert.equal(fs.statSync(original).mtimeMs,mtime)
})
test('author context retry rejects drift and unknown lineage while preserving revised A',async t=>{
 const f=normalAuthorFixture(t,{sector:true});captureAuthor(f);await ownerFocus(f,['1009'],'negative')
 const statePath=path.join(f.root,'data/ep65-flow/state.json'),stateRaw=fs.readFileSync(statePath),state=JSON.parse(stateRaw)
 state.histories.A[0]=sha('unknown state subject');fs.writeFileSync(statePath,JSON.stringify(state))
 assert.throws(()=>captureAuthor(f),/AUTHOR_CONTEXT/);fs.writeFileSync(statePath,stateRaw)
 const c=snapshot(f).candidates[0],manifest=path.join(f.root,'data/ep65-flow',c.relative,'manifest.json')
 const raw=fs.readFileSync(manifest),m=JSON.parse(raw)
 fs.writeFileSync(manifest,JSON.stringify({...m,context_parent_subject_sha256:sha('unknown')}))
 assert.throws(()=>captureAuthor(f),/CANDIDATE_SUBJECT_CHANGED|AUTHOR_CONTEXT/)
 fs.writeFileSync(manifest,raw)
 for(const change of [{package_sha256:sha('wrong package')},{author_version_sha256:sha('wrong version')},{context_parent_subject_sha256:sha('unknown ancestor')}]){
  const changed={...m,...change};changed.subject_sha256=candidateSubject(changed)
  const rel=`candidates/A/r0-${changed.subject_sha256}`
  fs.cpSync(path.dirname(manifest),path.join(f.root,'data/ep65-flow',rel),{recursive:true})
  put(f.root,`data/ep65-flow/${rel}/manifest.json`,changed)
  const forged=JSON.parse(stateRaw);forged.candidates.A={...forged.candidates.A,contentSha:changed.subject_sha256,relative:rel};forged.histories.A[0]=changed.subject_sha256
  fs.writeFileSync(statePath,JSON.stringify(forged));assert.throws(()=>captureAuthor(f),/AUTHOR_CONTEXT|AUTHOR_RECEIPT|FILE_MISSING/)
  fs.writeFileSync(statePath,stateRaw)
 }
 const authorState=path.join(f.root,'data/author-jobs/ep65/latest.json'),authorRaw=fs.readFileSync(authorState),author=JSON.parse(authorRaw)
 put(f.root,'data/author-jobs/ep65/latest.json',{...author,status:'BLOCKED'});assert.throws(()=>captureAuthor(f),/AUTHOR_NOT_SELF_REVIEWED/);fs.writeFileSync(authorState,authorRaw)
 const cli=spawnSync(process.execPath,[path.join(HERE,'ep65-flow.mjs'),'capture-author','--root',f.root,'--revision','0'],{encoding:'utf8',env:process.env})
 assert.equal(cli.status,2);assert.match(cli.stdout,/AUTHOR_CURRENT_STAGED_CHECK_NOT_READY/)
 const staged=path.join(f.root,'ep65/cowork/staged/broadcast-script.md'),draft=fs.readFileSync(staged)
 fs.writeFileSync(staged,'drift');assert.throws(()=>captureAuthor(f),/AUTHOR_OUTPUT_DRIFT/);fs.writeFileSync(staged,draft)
 const receipt=path.join(f.root,'data/ep65-flow',m.author_receipt.path),receiptRaw=fs.readFileSync(receipt)
 fs.writeFileSync(receipt,'{}');assert.throws(()=>captureAuthor(f),/SHA|BYTES|DRIFT/);fs.writeFileSync(receipt,receiptRaw)
 const revised=await handleRequest({...f,trustedActor:'owner',request:{version:1,episode:65,operation:'revise_draft',actor:'owner',input:{candidateId:c.id,expectedRevision:0,contentSha:c.contentSha,packageSha:c.packageSha,idempotencyKey:'revise-A',draft:c.draft+' revised',title:c.title,selfReview:'synthetic revision'}}})
 assert.equal(revised.ok,true,JSON.stringify(revised))
 const before=fs.readFileSync(statePath)
 assert.equal(captureAuthor(f).ok,true)
 assert.deepEqual(fs.readFileSync(statePath),before)
 assert.equal(snapshot(f).candidates[0].revision,1)
 assert.throws(()=>captureAuthor({...f,revision:2}),/REVISION/)
})


test('R7 author exact retry rejects changed capture bytes, owner manifest and symlink without changing current', async t => {
 const f=normalAuthorFixture(t,{sector:true});captureAuthor(f)
 const capture=path.join(f.root,'data/ep65-flow/author-capture/r0')
 const statePath=path.join(f.root,'data/ep65-flow/state.json'),before=fs.readFileSync(statePath)
 for(const [file,changed] of [['broadcast-script.md','owner bytes'],['manifest.json',null]]){
  const p=path.join(capture,file),raw=fs.readFileSync(p)
  fs.writeFileSync(p,changed??JSON.stringify({...JSON.parse(raw),provenance:{platform:'owner changed'}}))
  assert.throws(()=>captureAuthor(f),/SHA|BYTES|ORIGINAL|CHANGED/)
  assert.deepEqual(fs.readFileSync(statePath),before);fs.writeFileSync(p,raw)
 }
 const p=path.join(capture,'broadcast-script.md'),raw=fs.readFileSync(p)
 fs.unlinkSync(p);fs.symlinkSync(path.join(capture,'missing-owner-target'),p)
 assert.throws(()=>captureAuthor(f),/SYMLINK|ORIGINAL|CHANGED/)
 assert.equal(fs.lstatSync(p).isSymbolicLink(),true)
 assert.deepEqual(fs.readFileSync(statePath),before)
})

test('R7 author render context retry reads original r0 and leaves preview, checks and revision current', async t => {
 const f=normalAuthorFixture(t,{sector:true,local:true})
 const configPath=path.join(f.root,'data/ep65-flow/config.json'),config=JSON.parse(fs.readFileSync(configPath))
 config.gateRoots.A=path.join(f.root,'data/ep65-flow/sandboxes/A');fs.writeFileSync(configPath,JSON.stringify(config))
 captureAuthor(f)
 const c=snapshot(f).candidates[0]
 const rendered=await adapter({root:f.root,trustedBridge:true,raw:JSON.stringify({version:1,episode:65,operation:'render_card',actor:'owner',input:{candidateId:'A',expectedRevision:0,contentSha:c.contentSha,packageSha:c.packageSha,idempotencyKey:'r7-author-render',cardId:'sector-board'}})})
 assert.equal(rendered.ok,true,JSON.stringify(rendered))
 const statePath=path.join(f.root,'data/ep65-flow/state.json'),before=fs.readFileSync(statePath)
 assert.equal(captureAuthor(f).ok,true)
 assert.deepEqual(fs.readFileSync(statePath),before)
 assert.equal(snapshot(f).candidates[0].contentSha,rendered.subjectSha)
 assert.equal(snapshot(f).candidates[0].cards[0].status,'PREVIEW_UNREVIEWED')
})


test('R7 author r0 retry after phone r1 without context remains EXACT_NOOP with unchanged budget', async t => {
 const f=normalAuthorFixture(t);captureAuthor(f)
 const c=snapshot(f).candidates[0]
 const revised=await handleRequest({...f,trustedActor:'owner',request:{version:1,episode:65,operation:'revise_draft',actor:'owner',input:{candidateId:'A',expectedRevision:0,contentSha:c.contentSha,packageSha:c.packageSha,idempotencyKey:'r7-author-r1',draft:c.draft+' revised',title:c.title,selfReview:'synthetic revision'}}})
 assert.equal(revised.ok,true,JSON.stringify(revised))
 const statePath=path.join(f.root,'data/ep65-flow/state.json'),before=fs.readFileSync(statePath),current=snapshot(f)
 assert.equal(captureAuthor(f).disposition,'EXACT_NOOP')
 assert.deepEqual(fs.readFileSync(statePath),before);assert.deepEqual(snapshot(f),current)
 const another=await handleRequest({...f,trustedActor:'owner',request:{version:1,episode:65,operation:'revise_draft',actor:'owner',input:{candidateId:'A',expectedRevision:1,contentSha:current.candidates[0].contentSha,packageSha:c.packageSha,idempotencyKey:'r7-author-another-r1',draft:c.draft,title:c.title,selfReview:'must reject'}}})
 assert.equal(another.status,409);assert.equal(JSON.parse(before).histories.A.length,2)
 assert.deepEqual(fs.readFileSync(statePath),before)
})


test('R7 author disk-only capture resumes uncommitted r0 and r1 after bounded state-save fault', t => {
 for(const revision of [0,1]){
  const f=normalAuthorFixture(t)
  if(revision===1){
   captureAuthor(f)
   const draft='正常author 第二窗修訂稿',rel='ep65/cowork/staged/broadcast-script.md'
   put(f.root,rel,draft)
   const author=JSON.parse(fs.readFileSync(path.join(f.root,'data/author-jobs/ep65/latest.json')))
   author.output.staged['broadcast-script.md']=sha(draft)
   put(f.root,'data/author-jobs/ep65/latest.json',author)
  }
  const statePath=path.join(f.root,'data/ep65-flow/state.json'),before=fs.readFileSync(statePath)
  const rename=fs.renameSync
  let faults=0
  try{
   fs.renameSync=(source,target)=>{
    if(target===statePath){faults++;throw Error('SYNTHETIC_BEFORE_STATE_COMMIT')}
    return rename(source,target)
   }
   assert.throws(()=>captureAuthor({...f,revision}),/SYNTHETIC_BEFORE_STATE_COMMIT/)
  }finally{fs.renameSync=rename}
  assert.equal(faults,1)
  assert.deepEqual(fs.readFileSync(statePath),before)
  assert.equal(JSON.parse(before).histories.A.length,revision)
  const capture=path.join(f.root,`data/ep65-flow/author-capture/r${revision}`)
  const manifest=JSON.parse(fs.readFileSync(path.join(capture,'manifest.json')))
  const registered=path.join(f.root,`data/ep65-flow/candidates/A/r${revision}-${manifest.subject_sha256}`)
  const originals=[capture,registered].flatMap(dir=>['manifest.json',...manifest.files.map(x=>x.path)].map(file=>{
   const p=path.join(dir,file);return {p,raw:fs.readFileSync(p),mtime:fs.statSync(p).mtimeMs}
  }))
  const resumed=captureAuthor({...f,revision})
  assert.equal(resumed.ok,true)
  assert.equal(resumed.disposition,undefined)
  const state=JSON.parse(fs.readFileSync(statePath))
  assert.equal(state.histories.A.length,revision+1)
  assert.equal(state.candidates.A.revision,revision)
  assert.equal(state.candidates.A.contentSha,manifest.subject_sha256)
  const committed=fs.readFileSync(statePath)
  assert.equal(captureAuthor({...f,revision}).disposition,'EXACT_NOOP')
  assert.deepEqual(fs.readFileSync(statePath),committed)
  for(const original of originals){
   assert.deepEqual(fs.readFileSync(original.p),original.raw)
   assert.equal(fs.statSync(original.p).mtimeMs,original.mtime)
  }
 }
})
