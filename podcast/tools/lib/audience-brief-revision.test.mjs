import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { recordAudienceBriefRevision, verifyAudienceBriefRevision, audienceBriefRevisionFiles } from './audience-brief-revision.mjs'

const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
const digest = value => sha(JSON.stringify(value))

function fixture(t, ep = 'ep62') {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'audience-revision-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const write = (p, value) => {
    fs.mkdirSync(path.dirname(path.join(root, p)), { recursive: true })
    fs.writeFileSync(path.join(root, p), typeof value === 'string' ? value : JSON.stringify(value))
  }
  const original = '{"brief":"promoted"}'
  write(`${ep}/cowork/audience-brief-promotion.json`, {
    schema_version: 'audience-brief-promotion/v1', episode: ep, promoted_at: '2026-10-14T08:00:00Z',
    staged: { path: `${ep}/cowork/staged/audience-brief.json`, sha256: sha(original), bytes: original.length },
    canonical: { path: `${ep}/audience-brief.json`, sha256: sha(original), bytes: original.length },
  })
  const revised = '{"brief":"revised by delivery review"}'
  write(`${ep}/audience-brief.json`, revised)
  const inputs = { [`${ep}/cowork/staged/broadcast-script.md`]: sha('script'), $cowork_self_review: digest(['ok']) }
  const proposal = { 'audience-brief.json': { source: `${ep}/audience-brief.json`, before: sha(revised), after: sha(revised) } }
  const subject = digest({ inputs, proposal })
  const review = verdict => ({ verdict, subject_sha256: subject, issues: [], reason: 'fixture review accepted for isolated test only, no editorial claim.' })
  write(`data/delivery-jobs/${ep}/codex-review-1.json`, review('ACCEPT'))
  write(`data/delivery-jobs/${ep}/claude-final-1.json`, review('ACCEPT'))
  const accepted = { subject, proposal, reviews: [`data/delivery-jobs/${ep}/codex-review-1.json`, `data/delivery-jobs/${ep}/claude-final-1.json`] }
  const record = (overrides = {}) => recordAudienceBriefRevision({ root, ep, airDate: '2026-10-14', accepted, acceptedSha256: digest(accepted), inputs, attempt: 1, now: new Date('2026-10-14T10:00:00Z'), ...overrides })
  const verify = () => verifyAudienceBriefRevision(root, ep)
  return { root, ep, write, revised, record, verify, accepted, inputs }
}

test('送審採用與升格不同的受眾簡報時，當下寫不可變收據並可離線驗證', t => {
  const f = fixture(t)
  const pointer = f.record()
  assert.ok(pointer)
  const result = f.verify()
  assert.equal(result.ok, true, result.issues?.join('\n'))
  assert.equal(result.adoptedAt, '2026-10-14T10:00:00.000Z')
  assert.deepEqual(audienceBriefRevisionFiles(f.root, f.ep).length, 2)
})

test('採用的就是升格原版時不寫收據', t => {
  const f = fixture(t)
  f.write(`${f.ep}/audience-brief.json`, '{"brief":"promoted"}')
  const accepted = structuredClone(f.accepted)
  accepted.proposal['audience-brief.json'].after = sha('{"brief":"promoted"}')
  assert.equal(f.record({ accepted }), null)
  assert.equal(f.verify().ok, false)
})

test('同一版重跑不重寫、不衝突', t => {
  const f = fixture(t)
  const first = f.record()
  const second = f.record({ now: new Date('2026-10-14T11:00:00Z') })
  assert.deepEqual(second, first)
  assert.equal(f.verify().adoptedAt, '2026-10-14T10:00:00.000Z')
})

test('受眾簡報採用後再改一個 byte 就不認', t => {
  const f = fixture(t)
  f.record()
  f.write(`${f.ep}/audience-brief.json`, `${f.revised} `)
  assert.equal(f.verify().ok, false)
})

test('審查原文快照被改、或收據內容被改，都不認', t => {
  const f = fixture(t)
  f.record()
  const record = JSON.parse(fs.readFileSync(path.join(f.root, JSON.parse(fs.readFileSync(path.join(f.root, f.ep, 'cowork/audience-brief-revision.json'), 'utf8')).path), 'utf8'))
  const reviewSnap = record.acceptance.reviews[0].path
  fs.chmodSync(path.join(f.root, reviewSnap), 0o600)
  fs.writeFileSync(path.join(f.root, reviewSnap), '{"verdict":"ACCEPT"}')
  assert.equal(f.verify().ok, false)
})

test('兩份 ACCEPT 不同 subject 不認', t => {
  const f = fixture(t)
  f.write(`data/delivery-jobs/${f.ep}/claude-final-1.json`, { verdict: 'ACCEPT', subject_sha256: 'f'.repeat(64), issues: [], reason: 'fixture review accepted for isolated test only, no editorial claim.' })
  assert.throws(() => f.record(), /AUDIENCE_REVISION_REVIEW_INVALID/u)
})

test('別集的收據指標不認', t => {
  const f = fixture(t)
  f.record()
  const pointerFile = path.join(f.root, f.ep, 'cowork/audience-brief-revision.json')
  const pointer = JSON.parse(fs.readFileSync(pointerFile, 'utf8'))
  fs.writeFileSync(pointerFile, JSON.stringify({ ...pointer, episode: 'ep99' }))
  assert.equal(f.verify().ok, false)
})

test('第二次修訂保留上一份收據作為來源鏈', t => {
  const f = fixture(t)
  const first = f.record()
  const again = '{"brief":"revised twice"}'
  f.write(`${f.ep}/audience-brief.json`, again)
  const accepted = structuredClone(f.accepted)
  accepted.proposal['audience-brief.json'] = { source: `${f.ep}/audience-brief.json`, before: sha(again), after: sha(again) }
  accepted.subject = digest({ inputs: f.inputs, proposal: accepted.proposal })
  for (const p of accepted.reviews) f.write(p, { verdict: 'ACCEPT', subject_sha256: accepted.subject, issues: [], reason: 'fixture review accepted for isolated test only, no editorial claim.' })
  f.record({ accepted, acceptedSha256: digest(accepted), now: new Date('2026-10-14T12:00:00Z') })
  const result = f.verify()
  assert.equal(result.ok, true, result.issues?.join('\n'))
  const pointer = JSON.parse(fs.readFileSync(path.join(f.root, f.ep, 'cowork/audience-brief-revision.json'), 'utf8'))
  const record = JSON.parse(fs.readFileSync(path.join(f.root, pointer.path), 'utf8'))
  assert.deepEqual(record.previous_revision, { path: first.path, sha256: first.sha256 })
})
