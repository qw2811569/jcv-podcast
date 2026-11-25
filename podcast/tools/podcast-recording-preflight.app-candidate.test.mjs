import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { inspectRecordingPreflight } from './podcast-recording-preflight.mjs'

const template = JSON.parse(fs.readFileSync(new URL('./fixtures/recording-preflight/ep71-r1-delivery-state.json', import.meta.url)))
const sha = raw => crypto.createHash('sha256').update(raw).digest('hex')

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ep71-preflight-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const podcastDir = path.join(root, 'podcast')
  const candidateDir = path.join(root, 'drive-candidates/ep71/r1')
  fs.mkdirSync(podcastDir)
  fs.mkdirSync(candidateDir, { recursive: true })
  fs.writeFileSync(path.join(podcastDir, 'episode-registry.json'), JSON.stringify({ episodes: {
    ep71: { episode: 71, air_date: '2026-11-11', slot_type: 'wed' },
  } }))
  const state = structuredClone(template)
  state.candidate_path = candidateDir
  state.recording_handoff.state_path = path.join(candidateDir, 'delivery-state.json')
  for (const [name, row] of Object.entries(state.sources)) {
    const raw = Buffer.from(`Synthetic offline EP71 ${name}; no episode content.\n`)
    fs.writeFileSync(path.join(candidateDir, name), raw)
    row.sha256 = sha(raw); row.bytes = raw.length
  }
  state.signature = sha(JSON.stringify([state.episode, state.revision, state.sources]))
  state.diagnostics.source_version.script_sha256 = state.sources['broadcast-script.md'].sha256
  state.diagnostics.source_version.title_sha256 = state.sources['title-and-description.md'].sha256
  const receiptRaw = Buffer.from(JSON.stringify({ episode: 'ep71', revision: 1, complete: true,
    files: Object.entries(state.sources).map(([name, row]) => ({ name, ...row, path: path.join(candidateDir, name) })) }))
  state.received_receipt = { rel: `receipt-${sha(receiptRaw)}.json`, sha256: sha(receiptRaw), bytes: receiptRaw.length }
  fs.writeFileSync(path.join(candidateDir, state.received_receipt.rel), receiptRaw)
  const statePath = state.recording_handoff.state_path
  const save = () => fs.writeFileSync(statePath, JSON.stringify(state))
  save()
  const sourcePath = path.join(root, 'owner.txt'), ownerPath = path.join(root, 'owner.json')
  fs.writeFileSync(sourcePath, 'Synthetic offline confirmation; not a real owner statement.')
  fs.writeFileSync(ownerPath, JSON.stringify({ schema: 'recording-owner-dependency/v1', episode: 'ep71',
    air_date: '2026-11-11', status: 'CONFIRMED', source: { path: sourcePath, sha256: sha(fs.readFileSync(sourcePath)) } }))
  fs.writeFileSync(path.join(root, '.podcast-local.json'), JSON.stringify({ recordingNotionWriter: 'claude-app',
    recordingPreflight: { ownerDependencyPath: ownerPath, candidateStatePath: statePath } }))
  const newer = complete => {
    const dir = path.join(root, 'drive-candidates/ep71/r2')
    fs.mkdirSync(dir)
    fs.writeFileSync(path.join(dir, 'delivery-state.json'), JSON.stringify({ ...state, revision: 2,
      candidate_path: dir, complete }))
  }
  const inspect = () => {
    const before = fs.readFileSync(statePath)
    const result = inspectRecordingPreflight({ podcastDir, now: new Date('2026-11-11T11:30:00Z'), freeBytes: 50 * 1024 ** 3 })
    assert.deepEqual(fs.readFileSync(statePath), before, 'preflight must not change the receipt')
    assert.equal(result.status, result.app.candidate === 'CANDIDATE_ONLY' ? 'READY' : 'CODE_ACTION_REQUIRED',
      '只有完整收件的最新候選才 READY；READY 仍不是錄前 gate')
    assert.equal(result.app.owner_dependency, 'CONFIRMED')
    assert.equal(result.app.canonical_gate, 'NOT_RUN')
    assert.deepEqual(result.owner_asks, [])
    return result
  }
  return { root, podcastDir, candidateDir, state, save, newer, inspect }
}

test('EP71 r1 actual delivery-state shape is recognized as candidate-only', t => {
  const f = fixture(t), result = f.inspect()
  assert.equal(result.app.candidate, 'CANDIDATE_ONLY')
  assert.equal(result.app.revision, 1)
  assert.equal(result.app.canonical, 'NOT_ADOPTED')
})

test('EP71 newer incomplete delivery preserves the latest complete candidate, as drive-receive does', t => {
  const f = fixture(t); f.newer(false)
  assert.equal(f.inspect().app.candidate, 'CANDIDATE_ONLY')
})

test('EP71 stale complete candidate is blocked with its real revision reason', t => {
  const f = fixture(t); f.newer(true)
  const result = f.inspect()
  assert.equal(result.app.candidate, 'STALE_CANDIDATE')
  assert.equal(result.app.revision, 1)
  assert.equal(result.app.newer_revision, 2)
  assert.match(result.code_issues.join('\n'), /r1.*r2.*舊輪/u)
  assert.ok(!result.code_issues.some(issue => issue.includes('缺有效本機候選原件')))
})

for (const name of Object.keys(template.sources)) {
  test(`EP71 missing ${name} is blocked`, t => {
    const f = fixture(t); fs.unlinkSync(path.join(f.candidateDir, name))
    assert.equal(f.inspect().app.candidate, 'UNKNOWN')
  })
  test(`EP71 SHA drift in ${name} is blocked`, t => {
    const f = fixture(t), file = path.join(f.candidateDir, name), raw = fs.readFileSync(file)
    raw[0] ^= 1; fs.writeFileSync(file, raw)
    assert.equal(f.inspect().app.candidate, 'UNKNOWN')
  })
}

test('EP71 byte-count mismatch is blocked even with matching SHA', t => {
  const f = fixture(t); f.state.sources['broadcast-script.md'].bytes += 1; f.save()
  assert.equal(f.inspect().app.candidate, 'UNKNOWN')
})

test('EP71 cross-episode receipt is blocked', t => {
  const f = fixture(t); f.state.episode = 'ep70'; f.save()
  assert.equal(f.inspect().app.candidate, 'UNKNOWN')
})

test('EP71 revision and directory must agree', t => {
  const f = fixture(t); f.state.revision = 0; f.save()
  assert.equal(f.inspect().app.candidate, 'UNKNOWN')
})

test('EP71 original escaping approved candidate root is blocked despite matching bytes', t => {
  const f = fixture(t), file = path.join(f.candidateDir, 'broadcast-script.md'), outside = path.join(f.root, 'outside.md')
  fs.renameSync(file, outside); fs.symlinkSync(outside, file)
  assert.equal(f.inspect().app.candidate, 'UNKNOWN')
})

test('EP71 partial readable pair is identified without granting a complete candidate', t => {
  const f = fixture(t)
  f.state.complete = false; delete f.state.sources['candidate-review.md']; f.save()
  fs.unlinkSync(path.join(f.candidateDir, 'candidate-review.md'))
  assert.equal(f.inspect().app.candidate, 'PARTIAL_CANDIDATE')
})

test('EP71 copied canonical text still does not run or pass recording gates', t => {
  const f = fixture(t), dir = path.join(f.podcastDir, 'ep71')
  fs.mkdirSync(dir)
  fs.copyFileSync(path.join(f.candidateDir, 'broadcast-script.md'), path.join(dir, 'draft.md'))
  fs.copyFileSync(path.join(f.candidateDir, 'title-and-description.md'), path.join(dir, 'title-and-description.md'))
  const result = f.inspect()
  assert.equal(result.app.candidate, 'CANDIDATE_ONLY')
  assert.equal(result.app.canonical, 'PRESENT_UNVERIFIED')
})
