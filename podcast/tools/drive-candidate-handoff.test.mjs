import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import { inspectDriveCandidateHandoff } from './lib/drive-candidate-handoff.mjs'

const sha = raw => crypto.createHash('sha256').update(raw).digest('hex')
function setup(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'p3-drive-handoff-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const podcastDir = path.join(root, 'podcast'), candidateDir = path.join(root, 'candidates', 'ep67', 'r2')
  fs.mkdirSync(path.join(podcastDir, 'ep67', 'cowork', 'staged'), { recursive: true })
  fs.mkdirSync(candidateDir, { recursive: true })
  const script = Buffer.from('同輪口播稿。'), title = Buffer.from('同輪標題。'), review = Buffer.from('同輪自審。')
  const sources = { 'broadcast-script.md': { sha256: sha(script), bytes: script.length, driveId: 'scriptId' },
    'title-and-description.md': { sha256: sha(title), bytes: title.length, driveId: 'titleId' },
    'candidate-review.md': { sha256: sha(review), bytes: review.length, driveId: 'reviewId' } }
  for (const [name, raw] of [['broadcast-script.md', script], ['title-and-description.md', title], ['candidate-review.md', review]]) {
    fs.writeFileSync(path.join(candidateDir, name), raw)
    if (name !== 'candidate-review.md') fs.writeFileSync(path.join(podcastDir, 'ep67', 'cowork', 'staged', name), raw)
  }
  fs.writeFileSync(path.join(podcastDir, 'ep67', 'draft.md'), script)
  fs.writeFileSync(path.join(podcastDir, 'ep67', 'title-and-description.md'), title)
  fs.writeFileSync(path.join(podcastDir, 'episode-registry.json'), JSON.stringify({
    episodes: { ep67: { status: 'in_production', air_date: '2026-10-28' } },
  }))
  const statePath = path.join(candidateDir, 'delivery-state.json')
  fs.writeFileSync(statePath, JSON.stringify({ status: 'DELIVERED', episode: 'ep67', revision: 2,
    candidate_path: candidateDir, complete: true, sources }))
  const calls = []
  const gates = { checkStaged: () => { calls.push('staged'); return { ok: true, errors: [] } },
    checkReady: () => { calls.push('ready'); return { status: 'READY', exitCode: 0 } },
    verifyBinding: () => { calls.push('binding'); return { ok: true } } }
  return { root, podcastDir, candidateDir, statePath, calls, gates }
}

test('DELIVERED stays candidate-only until exact canonical bytes and existing gates pass', t => {
  const f = setup(t)
  fs.unlinkSync(path.join(f.podcastDir, 'ep67', 'draft.md'))
  const waiting = inspectDriveCandidateHandoff({ statePath: f.statePath, podcastDir: f.podcastDir, ...f.gates })
  assert.equal(waiting.status, 'WAITING_CANONICAL')
  assert.deepEqual(f.calls, [])
  fs.writeFileSync(path.join(f.podcastDir, 'ep67', 'draft.md'), 'different version')
  assert.equal(inspectDriveCandidateHandoff({ statePath: f.statePath, podcastDir: f.podcastDir, ...f.gates }).status, 'CANONICAL_VERSION_MISMATCH')
  assert.deepEqual(f.calls, [])
})

test('same-version canonical files invoke staged and recording-ready gates, then await actual audio', t => {
  const f = setup(t)
  const result = inspectDriveCandidateHandoff({ statePath: f.statePath, podcastDir: f.podcastDir, ...f.gates })
  assert.equal(result.status, 'RECORDING_READY')
  assert.equal(result.candidate.revision, 2)
  assert.equal(result.candidate.script_sha256, sha('同輪口播稿。'))
  assert.deepEqual(f.calls, ['staged', 'ready'])
  assert.equal(result.binding.status, 'AWAITING_RECORDING')
})

test('failed canonical gate never becomes recording-ready', t => {
  const f = setup(t)
  const result = inspectDriveCandidateHandoff({ statePath: f.statePath, podcastDir: f.podcastDir,
    ...f.gates, checkReady: () => ({ status: 'BLOCKED', exitCode: 1, issues: ['source gap'] }) })
  assert.equal(result.status, 'CANONICAL_BLOCKED')
  assert.equal(result.recording_ready.status, 'BLOCKED')
  assert.deepEqual(f.calls, ['staged'])
})

test('complete delivery with missing review original cannot enter canonical gates', t => {
  const f = setup(t)
  fs.unlinkSync(path.join(f.candidateDir, 'candidate-review.md'))
  assert.equal(inspectDriveCandidateHandoff({ statePath: f.statePath, podcastDir: f.podcastDir, ...f.gates }).status,
    'CANDIDATE_SOURCE_DRIFT')
  assert.deepEqual(f.calls, [])
})

test('candidate mutation during canonical gate invalidates the same-version result', t => {
  const f = setup(t)
  const result = inspectDriveCandidateHandoff({ statePath: f.statePath, podcastDir: f.podcastDir,
    ...f.gates, checkReady: () => { fs.writeFileSync(path.join(f.candidateDir, 'broadcast-script.md'), 'changed');
      return { status: 'READY', exitCode: 0 } } })
  assert.equal(result.status, 'CANDIDATE_SOURCE_DRIFT')
})

test('public handoff CLI reports waiting without claiming recording-ready', async t => {
  const f = setup(t)
  const { spawnSync } = await import('node:child_process')
  fs.unlinkSync(path.join(f.podcastDir, 'ep67', 'draft.md'))
  const cli = path.join(import.meta.dirname, 'check-drive-candidate-handoff.mjs')
  const run = spawnSync(process.execPath, [cli, '--state', f.statePath, '--podcast-dir', f.podcastDir], { encoding: 'utf8' })
  assert.equal(run.status, 2)
  assert.equal(JSON.parse(run.stdout).status, 'WAITING_CANONICAL')
})

test('public handoff CLI reaches the real staged gate and reports missing brief', async t => {
  const f = setup(t)
  const { spawnSync } = await import('node:child_process')
  const cli = path.join(import.meta.dirname, 'check-drive-candidate-handoff.mjs')
  const run = spawnSync(process.execPath, [cli, '--state', f.statePath, '--podcast-dir', f.podcastDir], { encoding: 'utf8' })
  assert.equal(run.status, 2)
  const result = JSON.parse(run.stdout)
  assert.equal(result.status, 'CANONICAL_BLOCKED')
  assert.equal(result.staged.ok, false)
  assert.equal(result.recording_ready, undefined)
})

test('a newer delivered revision makes an older candidate stale', t => {
  const f = setup(t)
  const newer = path.join(f.root, 'candidates', 'ep67', 'r3')
  fs.mkdirSync(newer)
  fs.writeFileSync(path.join(newer, 'delivery-state.json'), JSON.stringify({ status: 'DELIVERED' }))
  assert.equal(inspectDriveCandidateHandoff({ statePath: f.statePath, podcastDir: f.podcastDir, ...f.gates }).status,
    'STALE_CANDIDATE')
  assert.deepEqual(f.calls, [])
})

test('recorded state requires original bind-recording verification and bound script SHA', t => {
  const f = setup(t)
  const binding = { episode: 'EP67', air_date: '2026-10-28', bound_at: '2026-10-28 18:00:00',
    audio: { rel: 'ep67/audio.mp3', sha256: sha('audio'), bytes: 5, duration_seconds: null },
    targets: [{ kind: 'text', rel: 'draft.md', sha256: sha('同輪口播稿。'), bytes: Buffer.byteLength('同輪口播稿。') },
    { kind: 'text', rel: 'title-and-description.md', sha256: sha('同輪標題。'), bytes: Buffer.byteLength('同輪標題。') }] }
  fs.writeFileSync(path.join(f.podcastDir, 'ep67', 'recording-binding.json'), JSON.stringify(binding))
  const result = inspectDriveCandidateHandoff({ statePath: f.statePath, podcastDir: f.podcastDir, ...f.gates })
  assert.equal(result.status, 'RECORDED_BOUND')
  assert.deepEqual(f.calls, ['staged', 'ready', 'binding'])
  fs.writeFileSync(path.join(f.podcastDir, 'ep67', 'recording-binding.json'), JSON.stringify({ ...binding, targets: [] }))
  assert.equal(inspectDriveCandidateHandoff({ statePath: f.statePath, podcastDir: f.podcastDir, ...f.gates }).status, 'BINDING_VERSION_MISMATCH')
})

test('matching binding still fails when original bind-recording verifier rejects', t => {
  const f = setup(t)
  const binding = { episode: 'EP67', air_date: '2026-10-28', bound_at: '2026-10-28 18:00:00',
    audio: { rel: 'ep67/audio.mp3', sha256: sha('audio'), bytes: 5, duration_seconds: null },
    targets: [{ kind: 'text', rel: 'draft.md', sha256: sha('同輪口播稿。'), bytes: Buffer.byteLength('同輪口播稿。') },
      { kind: 'text', rel: 'title-and-description.md', sha256: sha('同輪標題。'), bytes: Buffer.byteLength('同輪標題。') }] }
  fs.writeFileSync(path.join(f.podcastDir, 'ep67', 'recording-binding.json'), JSON.stringify(binding))
  const result = inspectDriveCandidateHandoff({ statePath: f.statePath, podcastDir: f.podcastDir,
    ...f.gates, verifyBinding: () => ({ ok: false, reason: 'BIND_RECORDING_VERIFY_FAILED' }) })
  assert.equal(result.status, 'BINDING_BLOCKED')
})
