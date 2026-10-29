import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { diagnoseDriveCandidate } from './lib/drive-candidate-diagnostics.mjs'

const fixture = process.env.P3_DRIVE_CANDIDATE_FIXTURE_ROOT
  ?? fileURLToPath(new URL('../review/drive-writing/ep67/20261028T130300Z', import.meta.url))
const sha = value => crypto.createHash('sha256').update(value).digest('hex')
function candidate(t) {
  const podcastDir = fs.mkdtempSync(path.join(os.tmpdir(), 'p3-10-'))
  t.after(() => fs.rmSync(podcastDir, { recursive: true, force: true }))
  const receipt = { ...JSON.parse(fs.readFileSync(path.join(fixture, 'receipt.json'))), episode: 'ep67', revision: 2 }
  const originals = Object.fromEntries(receipt.files.map(row => {
    const raw = fs.readFileSync(path.join(fixture, row.name))
    assert.equal(sha(raw), row.sha256, 'F3 original hash')
    return [row.name, raw.toString('utf8')]
  }))
  return { receipt, podcastDir, script: originals['broadcast-script.md'], titleText: originals['title-and-description.md'] }
}
function bind(f) {
  for (const row of f.receipt.files) {
    const value = row.name === 'broadcast-script.md' ? f.script : row.name === 'title-and-description.md' ? f.titleText : null
    if (value !== null) { row.sha256 = sha(value); row.bytes = Buffer.byteLength(value) }
  }
}

test('T33 mechanical script and title faults are warnings bound to the exact candidate bytes', async t => {
  const f = candidate(t)
  f.script += '\n各位好，**今天——看看。**\n' // Explicit mechanical fault on F3; no rewrite of original.
  f.titleText = '標題缺少必要 heading。'
  bind(f)
  const result = await diagnoseDriveCandidate(f)
  assert.deepEqual(result.source_version, {
    episode: 'ep67', revision: 2, script_sha256: sha(f.script), title_sha256: sha(f.titleText),
  })
  assert.equal(result.checks.find(c => c.name === 'writing-style').status, 'WARN')
  assert.equal(result.checks.find(c => c.name === 'title-and-description').status, 'WARN')
  assert.ok(result.warnings.some(w => w.rule === 'owner-rejected-phrase'))
  assert.ok(result.warnings.some(w => w.rule === 'em-dash'))
  assert.deepEqual(fs.readdirSync(f.podcastDir), [], 'diagnostics write no root or canonical files')
})

test('D05 root checks distinguish missing dependencies from unexpected I/O errors and preserve candidate bytes', async t => {
  for (const fault of ['missing', 'directory']) await t.test(fault, async st => {
    const f = candidate(st), before = JSON.stringify(f)
    if (fault === 'directory') fs.mkdirSync(path.join(f.podcastDir, 'episode-registry.json'))
    const result = await diagnoseDriveCandidate(f)
    const check = result.checks.find(c => c.name === 'writing-structure')
    assert.equal(check?.status, fault === 'missing' ? 'NOT_RUN' : 'ERROR')
    if (fault === 'missing') {
      assert.deepEqual(check.missing_dependency, ['episode-registry.json', 'tools/episode-types.json'])
      assert.ok(check.reason)
    } else {
      assert.equal(check.error.code, 'EISDIR')
      assert.ok(check.reason.includes('episode-registry.json'))
    }
    const strict = result.checks.find(c => c.name === 'canonical-recording-ready')
    assert.equal(strict.status, 'NOT_RUN')
    assert.ok(strict.reason.includes('canonical'))
    assert.ok(strict.missing_dependency.includes('independent canonical recording-ready result'))
    assert.equal(JSON.stringify(f), before, 'candidate and receipt preserved on error')
    assert.ok(result.checks.every(c => ['PASS', 'WARN', 'NOT_RUN', 'ERROR'].includes(c.status)))
  })
})

test('T36 a one-byte candidate drift reports receipt version mismatch instead of certifying that version', async t => {
  const f = candidate(t), expected = f.receipt.files[0].sha256
  f.script += '\n' // Explicit single-byte drift from the received F3 original.
  const result = await diagnoseDriveCandidate(f)
  const check = result.checks.find(c => c.name === 'receipt-source-version')
  assert.equal(check?.status, 'ERROR')
  assert.equal(check.mismatches[0].file, 'broadcast-script.md')
  assert.equal(check.mismatches[0].expected_sha256, expected)
  assert.equal(check.mismatches[0].actual_sha256, sha(f.script))
  assert.notEqual(result.source_version.script_sha256, expected)
  assert.equal(f.receipt.files[0].sha256, expected, 'received receipt is not rewritten')
})
