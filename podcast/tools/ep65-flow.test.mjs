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
function nativeRun(root, scale = false) {
  const code = `import importlib.util,json,sys
from pathlib import Path
spec=importlib.util.spec_from_file_location('fixture',Path(sys.argv[1])/'ep65-package-proof.test.py')
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
extra={'evidence/source.txt':b'fixture source only'}
if sys.argv[3]=='scale':
 raw=json.dumps({'synthetic':'x'*(5063857-17)},separators=(',',':')).encode()
 extra.update({f'evidence/scale-{i}.json':raw if i==0 else b'{}'+b' '*(512*1024-2) for i in range(135)})
manifest,pin=m.build_run(Path(sys.argv[2]),extra=extra)
if sys.argv[3]=='scale':
 doc=json.loads((Path(sys.argv[2])/'native.json').read_bytes());doc['fixture_padding']='x'*(160*1024)
 manifest,pin=m.seal_run(Path(sys.argv[2]),doc)
print(pin)`
  const r = spawnSync('python3', ['-c', code, HERE, root, scale ? 'scale' : 'small'], { shell: false, encoding: 'utf8', timeout: 60000, maxBuffer: 1024 ** 2, env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' } })
  assert.equal(r.status, 0, r.stderr); return r.stdout.trim()
}
function fixture(t, { gate = false, writer = null, scale = false } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ep65-flow-test-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const packageSha = nativeRun(path.join(root, 'package'), scale)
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
  const text = arm === 'A' ? '正常author fixture原稿' : 'Claude app fixture原稿'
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
  const subject = { candidateId: 'B', expectedRevision: 1, contentSha: c.contentSha, packageSha: c.packageSha, gateReceiptSha: c.checks.receiptSha }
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
