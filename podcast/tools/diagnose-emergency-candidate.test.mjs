import test from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { diagnoseEmergencyCandidate, exitCode, main } from './diagnose-emergency-candidate.mjs'

const fixture = fileURLToPath(new URL('./fixtures/drive-candidate/ep67', import.meta.url))
const sha = value => crypto.createHash('sha256').update(value).digest('hex')

function workspace(t, { registry = true } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'p3-emergency-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const podcastDir = path.join(root, 'podcast'), candidateDir = path.join(root, 'r0')
  fs.mkdirSync(path.join(podcastDir, 'tools'), { recursive: true })
  fs.mkdirSync(candidateDir)
  for (const name of ['broadcast-script.md', 'title-and-description.md']) fs.copyFileSync(path.join(fixture, name), path.join(candidateDir, name))
  if (registry) {
    fs.copyFileSync(new URL('./episode-types.json', import.meta.url), path.join(podcastDir, 'tools/episode-types.json'))
    fs.writeFileSync(path.join(podcastDir, 'episode-registry.json'), JSON.stringify({ schema_version: 1,
      active_episode: 'ep67', episodes: { ep67: { episode: 67, air_date: '2026-10-28', weekday: 'wed', slot_type: 'wed',
        previous_published_episode: 'ep66', status: 'in_production', exception: null } } }))
  }
  return { podcastDir, candidateDir }
}

test('binds the result to the exact local candidate bytes and runs the receiver checks', t => {
  const { podcastDir, candidateDir } = workspace(t)
  const result = diagnoseEmergencyCandidate({ podcastDir, episode: 'ep67', candidateDir })
  const script = fs.readFileSync(path.join(candidateDir, 'broadcast-script.md'))
  assert.equal(result.source_version.script_sha256, sha(script))
  assert.equal(result.source_version.revision, 'r0')
  assert.equal(result.checks.find(c => c.name === 'receipt-source-version').status, 'PASS')
  assert.notEqual(result.checks.find(c => c.name === 'writing-structure').status, 'NOT_RUN')
  // Candidate diagnostics never stand in for the canonical recording gate.
  assert.equal(result.checks.find(c => c.name === 'canonical-recording-ready').status, 'NOT_RUN')
  assert.equal(exitCode(result), 0)
})

test('a missing registry cannot pass: the structure check did not run', t => {
  const { podcastDir, candidateDir } = workspace(t, { registry: false })
  const result = diagnoseEmergencyCandidate({ podcastDir, episode: 'ep67', candidateDir })
  assert.equal(result.checks.find(c => c.name === 'writing-structure').status, 'NOT_RUN')
  assert.equal(exitCode(result), 2)
})

test('an unreadable registry is an error, not a warning', t => {
  const { podcastDir, candidateDir } = workspace(t)
  fs.writeFileSync(path.join(podcastDir, 'episode-registry.json'), 'invalid json')
  assert.equal(exitCode(diagnoseEmergencyCandidate({ podcastDir, episode: 'ep67', candidateDir })), 1)
})

test('missing candidate files, bad episode ids and missing arguments stop with exit 2', t => {
  const { podcastDir, candidateDir } = workspace(t)
  const log = t.mock.method(console, 'log', () => {})
  fs.rmSync(path.join(candidateDir, 'title-and-description.md'))
  assert.equal(main(['--podcast-dir', podcastDir, '--episode', 'ep67', '--candidate', candidateDir]), 2)
  assert.match(log.mock.calls.at(-1).arguments[0], /EMERGENCY_FILE_MISSING/u)
  assert.equal(main(['--podcast-dir', podcastDir, '--episode', '67', '--candidate', candidateDir]), 2)
  assert.equal(main(['--podcast-dir', podcastDir]), 2)
  assert.match(log.mock.calls.at(-1).arguments[0], /EMERGENCY_ARGUMENTS_REQUIRED/u)
})
