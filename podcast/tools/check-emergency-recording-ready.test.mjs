import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { inspectEmergencyRecording, main } from './check-emergency-recording-ready.mjs'

const TOOLS = path.dirname(fileURLToPath(import.meta.url))
const fixture = path.join(TOOLS, 'fixtures/drive-candidate/ep67')
const FILES = ['broadcast-script.md', 'title-and-description.md', 'candidate-review.md']
const registry = slot => JSON.stringify({ schema_version: 1, active_episode: 'ep67', episodes: { ep67: { episode: 67,
  air_date: '2026-10-28', weekday: slot, slot_type: slot, previous_published_episode: 'ep66', status: 'in_production', exception: null } } })

// A complete emergency candidate: all three delivery files, and the exact same
// bytes already in the canonical staged and episode positions.
function workspace(t, { canonical = true, realTools = false } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'p3-emergency-ready-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const podcastDir = path.join(root, 'podcast'), candidateDir = path.join(root, 'r0'), ep = path.join(podcastDir, 'ep67')
  fs.mkdirSync(path.join(ep, 'cowork/staged'), { recursive: true })
  fs.mkdirSync(candidateDir)
  // Real copies, not a symlink: tools guard their CLI entry on the real script path.
  if (realTools) fs.cpSync(TOOLS, path.join(podcastDir, 'tools'), { recursive: true,
    filter: source => !/(\/fixtures(\/|$)|\.test\.(mjs|py)$)/u.test(source) })
  else {
    fs.mkdirSync(path.join(podcastDir, 'tools'))
    fs.copyFileSync(path.join(TOOLS, 'episode-types.json'), path.join(podcastDir, 'tools/episode-types.json'))
  }
  fs.writeFileSync(path.join(podcastDir, 'episode-registry.json'), registry('wed'))
  for (const name of FILES) fs.copyFileSync(path.join(fixture, name), path.join(candidateDir, name))
  if (canonical) {
    for (const name of ['broadcast-script.md', 'title-and-description.md']) fs.copyFileSync(path.join(fixture, name), path.join(ep, 'cowork/staged', name))
    fs.copyFileSync(path.join(fixture, 'broadcast-script.md'), path.join(ep, 'draft.md'))
    fs.copyFileSync(path.join(fixture, 'title-and-description.md'), path.join(ep, 'title-and-description.md'))
  }
  return { podcastDir, candidateDir, ep }
}
const passing = calls => ({
  checkStaged: args => { calls.push(['staged', args]); return { ok: true, errors: [] } },
  checkReady: args => { calls.push(['ready', args]); return { status: 'READY', exitCode: 0 } },
})

test('complete same-version emergency candidate is READY only after the staged and recording gates both pass', t => {
  const f = workspace(t), calls = []
  const result = inspectEmergencyRecording({ podcastDir: f.podcastDir, episode: 'ep67', candidateDir: f.candidateDir, ...passing(calls) })
  assert.equal(result.status, 'RECORDING_READY')
  assert.deepEqual(calls.map(([name]) => name), ['staged', 'ready'])
  assert.deepEqual(calls[0][1], { podcastDir: f.podcastDir, episodeArg: 'ep67' })
  assert.equal(typeof result.diagnostics_warnings, 'number')
})

test('failed canonical recording gate never becomes READY, whatever the candidate diagnostics said', t => {
  const f = workspace(t)
  const result = inspectEmergencyRecording({ podcastDir: f.podcastDir, episode: 'ep67', candidateDir: f.candidateDir,
    checkStaged: () => ({ ok: true }), checkReady: () => ({ status: 'BLOCKED', exitCode: 1, issues: ['source gap'] }) })
  assert.equal(result.status, 'CANONICAL_BLOCKED')
  assert.deepEqual(result.recording_ready.issues, ['source gap'])
})

test('empty script and no candidate-review stay a partial candidate and never reach the gates', t => {
  const f = workspace(t)
  fs.writeFileSync(path.join(f.candidateDir, 'broadcast-script.md'), '')
  fs.rmSync(path.join(f.candidateDir, 'candidate-review.md'))
  const gates = { checkStaged: () => assert.fail('partial candidate reached staged gate'), checkReady: () => assert.fail('partial candidate reached recording gate') }
  const result = inspectEmergencyRecording({ podcastDir: f.podcastDir, episode: 'ep67', candidateDir: f.candidateDir, ...gates })
  assert.equal(result.status, 'PARTIAL_CANDIDATE')
  assert.deepEqual(result.missing_files, ['broadcast-script.md', 'candidate-review.md'])
})

test('missing canonical draft waits; different canonical bytes are a version mismatch', t => {
  const f = workspace(t), gates = { checkStaged: () => assert.fail('gate ran'), checkReady: () => assert.fail('gate ran') }
  fs.rmSync(path.join(f.ep, 'draft.md'))
  assert.equal(inspectEmergencyRecording({ podcastDir: f.podcastDir, episode: 'ep67', candidateDir: f.candidateDir, ...gates }).status, 'WAITING_CANONICAL')
  fs.writeFileSync(path.join(f.ep, 'draft.md'), 'another version')
  const mismatch = inspectEmergencyRecording({ podcastDir: f.podcastDir, episode: 'ep67', candidateDir: f.candidateDir, ...gates })
  assert.equal(mismatch.status, 'CANONICAL_VERSION_MISMATCH')
  assert.equal(mismatch.canonical, 'ep67/draft.md')
})

test('candidate diagnostics that could not read the registry block before any gate', t => {
  const f = workspace(t)
  fs.writeFileSync(path.join(f.podcastDir, 'episode-registry.json'), 'invalid json')
  const result = inspectEmergencyRecording({ podcastDir: f.podcastDir, episode: 'ep67', candidateDir: f.candidateDir,
    checkStaged: () => assert.fail('gate ran'), checkReady: () => assert.fail('gate ran') })
  assert.equal(result.status, 'CANDIDATE_DIAGNOSTICS_BLOCKED')
})

test('candidate edited while the gates run invalidates the result', t => {
  const f = workspace(t)
  const result = inspectEmergencyRecording({ podcastDir: f.podcastDir, episode: 'ep67', candidateDir: f.candidateDir,
    checkStaged: () => ({ ok: true }),
    checkReady: () => { fs.writeFileSync(path.join(f.candidateDir, 'candidate-review.md'), 'changed'); return { status: 'READY', exitCode: 0 } } })
  assert.equal(result.status, 'CANDIDATE_SOURCE_DRIFT')
})

test('real staged gate: no writing brief means CANONICAL_BLOCKED, and the CLI exits non-zero', t => {
  const f = workspace(t)
  const log = t.mock.method(console, 'log', () => {})
  assert.equal(main(['--podcast-dir', f.podcastDir, '--episode', 'ep67', '--candidate', f.candidateDir]), 1)
  const result = JSON.parse(log.mock.calls.at(-1).arguments[0])
  assert.equal(result.status, 'CANONICAL_BLOCKED')
  assert.ok(result.staged.errors.some(error => error.includes('brief.writing.json')))
})

test('real recording gate keeps the Wednesday industry-map hard gate: missing series state blocks', t => {
  const f = workspace(t, { realTools: true })
  const result = inspectEmergencyRecording({ podcastDir: f.podcastDir, episode: 'ep67', candidateDir: f.candidateDir,
    checkStaged: () => ({ ok: true }) })
  assert.equal(result.status, 'CANONICAL_BLOCKED')
  assert.ok(result.recording_ready.issues.some(issue => issue.includes('BLOCKED INDUSTRY-MAP ep67 slot=wed')),
    result.recording_ready.issues.join('\n'))
  assert.ok(result.recording_ready.issues.some(issue => issue.includes('EP59+ 缺當版 Code 交付與口吻候選雙簽')))
})

test('bad arguments stop with exit 2', t => {
  t.mock.method(console, 'log', () => {})
  assert.equal(main(['--episode', 'ep67']), 2)
  assert.equal(main(['--podcast-dir', '/x', '--episode', '67', '--candidate', '/x']), 2)
})
