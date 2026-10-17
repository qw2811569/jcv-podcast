import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { initializeFlow, registerCandidate, snapshot, handleRequest, candidateSubject, runCandidateChecks, consumeSelectionProposal, notionPlan, captureAuthor } from './ep65-flow.mjs'
import { adapter } from './ep65-flow-adapter.mjs'

const sha = b => createHash('sha256').update(b).digest('hex')
const put = (root, rel, value) => { const p = path.join(root, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, typeof value === 'string' ? value : JSON.stringify(value)); return p }
function fixture(t, { gate = false } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ep65-flow-test-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  put(root, 'episode-registry.json', { active_episode: 'ep65', episodes: { ep65: { episode: 65, air_date: '2026-10-21', slot_type: 'wed', status: 'planned' } } })
  const content = 'fixture source only'
  put(root, 'package/raw/source.txt', content)
  const file = { path: 'raw/source.txt', canonical_path: 'evidence/source.txt', bytes: Buffer.byteLength(content), sha256: sha(content) }
  const manifest = put(root, 'package/manifest.json', { schema: 'jcv-ep65-data-package/1', episode: 'ep65', air_date: '2026-10-21', status: 'FROZEN', gaps: [], consumable: true, dry_run: false, files: [file] })
  const packageSha = sha(fs.readFileSync(manifest))
  const gateRoots = gate ? { B: path.join(root, 'data/ep65-flow/sandboxes/B') } : {}
  initializeFlow({ root, packageDirectory: path.join(root, 'package'), expectedPackageSha: packageSha, expectedSkillSha: sha('skill'), gateRoots })
  return { root, packageSha }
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
  put(f.root, 'package/raw/source.txt', 'tampered')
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
  const c = snapshot(f).candidates[0]; const sandbox = path.join(f.root, 'data/ep65-flow/sandboxes/B')
  put(sandbox, 'episode-registry.json', fs.readFileSync(path.join(f.root, 'episode-registry.json')).toString())
  put(sandbox, 'evidence/source.txt', 'fixture source only')
  put(sandbox, 'ep65/draft.md', c.draft)
  put(sandbox, 'ep65/title-and-description.md', '## 推薦標題\nEP.65 候選\n## 節目描述\n測試描述')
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
test('A真export schema與sources/沿原manifest SHA接收，WAITING_SOURCE仍拒', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ep65-native-export-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  put(root, 'package/sources/episode-registry.json', '{}')
  const m = { schema_version: 'ep65-frozen-export/v1', episode: 'ep65', air_date: '2026-10-21(Wed)', frozen: true, status: 'FROZEN_EXACT_EXPORT', missing: [], blockers: [], sourceIdentity: { 'instance/name': 'jcv-dev', 'project/project-id': 'jcv-dev-joyce-20260605' }, shared: { status: 'PASS' }, exporter_sha256: sha('exporter'), native_transport: { exitCode: 0, closedObserved: true, sourceSha256: sha('exporter') }, checks: { research: { exit_code: 0 }, writing: { exit_code: 0 } }, files: [{ path: 'episode-registry.json', source_path: 'episode-registry.json', bytes: 2, sha256: sha('{}') }] }
  put(root, 'package/manifest.json', m)
  const pin = sha(fs.readFileSync(path.join(root, 'package/manifest.json')))
  const out = initializeFlow({ root, packageDirectory: path.join(root, 'package'), expectedPackageSha: pin, expectedSkillSha: sha('skill') })
  assert.equal(out.ok, true)
  assert.equal(JSON.parse(fs.readFileSync(path.join(root, 'data/ep65-flow/config.json'))).packageSha, pin)
  m.frozen = false; m.status = 'WAITING_SOURCE'; put(root, 'package/manifest.json', m)
  assert.throws(() => snapshot({ root }), /PACKAGE/)
})
