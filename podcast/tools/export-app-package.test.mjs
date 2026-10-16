import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { buildAppPackage, verifyAppPackage, prepareDriveUploadPlan, sha256, canonicalBytes, fullDate } from './lib/app-package.mjs'
import { main } from './export-app-package.mjs'

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'p3-app-package-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const sourceRoot = path.join(root, 'source'); fs.mkdirSync(sourceRoot)
  const outputRoot = path.join(root, 'packages'); fs.mkdirSync(outputRoot)
  fs.mkdirSync(path.join(sourceRoot, 'ep64'))
  const content = Buffer.from('synthetic source, not market data\n')
  fs.writeFileSync(path.join(sourceRoot, 'ep64/research.md'), content)
  const config = { schema: 'jcv-app-export/1', episode: 'ep64', slot: 'fri', air_date: '2026-10-16', as_of: '2026-10-15',
    generation: 1, dry_run: true, skill: { id: 'jcv-host-script', version: '0.1.0', sha256: 'a'.repeat(64) }, gaps: [],
    inputs: [{ path: 'ep64/research.md', target: 'raw/research.md', role: 'research', classification: 'FROZEN_INPUT',
      origin: 'canonical', privacy: 'market-or-rules', bytes: content.length, sha256: sha256(content) }] }
  return { root, sourceRoot, outputRoot, config }
}

test('frozen package deterministic, idempotent, every payload hashed and source unchanged', t => {
  const f = fixture(t)
  const before = fs.readFileSync(path.join(f.sourceRoot, 'ep64/research.md'))
  const first = buildAppPackage(f)
  assert.equal(first.changed, true)
  assert.equal(first.consumable, false)
  assert.equal(first.dry_run, true)
  const manifestBytes = fs.readFileSync(path.join(first.directory, 'manifest.json'))
  assert.equal(sha256(manifestBytes), first.package_id)
  assert.match(fs.readFileSync(path.join(first.directory, 'START-HERE.txt'), 'utf8'), /2026-10-16\(Fri\)/u)
  assert.deepEqual(fs.readFileSync(path.join(f.sourceRoot, 'ep64/research.md')), before)
  const second = buildAppPackage(f)
  assert.equal(second.changed, false)
  assert.equal(second.package_id, first.package_id)
})
test('source pin drift aborts before producing a package', t => {
  const f = fixture(t)
  fs.appendFileSync(path.join(f.sourceRoot, 'ep64/research.md'), 'one edit')
  assert.throws(() => buildAppPackage(f), /SOURCE_DRIFT/u)
  assert.deepEqual(fs.readdirSync(f.outputRoot), [])
})
test('one byte changed, extra file or wrong package id is rejected', t => {
  const f = fixture(t); const r = buildAppPackage(f)
  const verify = () => verifyAppPackage({ directory: r.directory, expectedPackageId: r.package_id })
  const file = path.join(r.directory, 'raw/research.md')
  fs.chmodSync(file, 0o600); const bytes = fs.readFileSync(file); fs.appendFileSync(file, 'x')
  assert.throws(verify, /FILE_DRIFT/u)
  fs.writeFileSync(file, bytes)
  fs.writeFileSync(path.join(r.directory, 'unlisted.txt'), 'oops')
  assert.throws(verify, /UNLISTED/u)
  assert.throws(() => verifyAppPackage({ directory: r.directory, expectedPackageId: 'b'.repeat(64) }), /ID_MISMATCH/u)
})
test('path traversal and source symlink are rejected without reading outside root', t => {
  for (const input of ['../secret.txt', '/etc/passwd', 'ep64/../research.md', 'ep64\\secret']) {
    const f = fixture(t); f.config.inputs[0].path = input
    assert.throws(() => buildAppPackage(f), /PATH_INVALID/u)
  }
  const f = fixture(t)
  fs.symlinkSync(f.sourceRoot, path.join(f.sourceRoot, 'link'))
  f.config.inputs[0].path = 'link/ep64/research.md'
  assert.throws(() => buildAppPackage(f), /SYMLINK/u)
})
test('output symlink and payload symlink are rejected', t => {
  const f = fixture(t)
  fs.symlinkSync(f.sourceRoot, path.join(f.outputRoot, 'ep64'))
  assert.throws(() => buildAppPackage(f), /SYMLINK/u)
  fs.unlinkSync(path.join(f.outputRoot, 'ep64'))
  const r = buildAppPackage(f)
  const raw = path.join(r.directory, 'raw/research.md')
  fs.unlinkSync(raw); fs.symlinkSync(path.join(f.sourceRoot, 'ep64/research.md'), raw)
  assert.throws(() => verifyAppPackage({ directory: r.directory, expectedPackageId: r.package_id }), /SYMLINK/u)
})
test('missing roles and unchecked facts cannot become consumable', t => {
  const f = fixture(t); f.config.dry_run = false; f.config.consumable = true
  const r = buildAppPackage(f)
  assert.equal(r.consumable, false)
  assert.ok(r.gaps.includes('MISSING_ROLE:stations'))
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(r.directory, 'facts.json'))).metrics, [])
})
test('oversized input and duplicate destinations rejected; no truncation', t => {
  const f = fixture(t)
  f.config.inputs.push({ ...f.config.inputs[0] })
  assert.throws(() => buildAppPackage(f), /INPUT_INVALID/u)
  f.config.inputs.pop()
  const bytes = Buffer.alloc(2 * 1024 ** 2, 97)
  fs.writeFileSync(path.join(f.sourceRoot, 'ep64/research.md'), bytes)
  f.config.inputs[0].bytes = bytes.length; f.config.inputs[0].sha256 = sha256(bytes)
  assert.throws(() => buildAppPackage(f), /TOO_LARGE/u)
  assert.deepEqual(fs.readdirSync(f.outputRoot), [])
})
test('Drive plan verifies package and exact folder, has no execution/network path', t => {
  const f = fixture(t); const r = buildAppPackage(f)
  const plan = prepareDriveUploadPlan({ directory: r.directory, expectedPackageId: r.package_id, folderId: 'private_folder_id_123' })
  assert.equal(plan.mode, 'PLAN_ONLY'); assert.equal(plan.executable, false)
  assert.equal(plan.network_writes, 0); assert.equal(plan.current_eligible, false); assert.equal(plan.allow_overwrite, false)
  assert.equal(plan.files.length, r.file_count)
  assert.throws(() => prepareDriveUploadPlan({ directory: r.directory, expectedPackageId: r.package_id, folderId: 'folder name' }), /EXACT_PRIVATE_FOLDER/u)
})
test('real calendar validation, strict CLI and canonical serialization', () => {
  assert.equal(fullDate('2026-10-16'), '2026-10-16(Fri)')
  assert.throws(() => fullDate('2025-02-29'), /DATE_INVALID/u)
  assert.deepEqual(canonicalBytes({ z: 1, a: { z: 2, a: 3 } }), canonicalBytes({ a: { a: 3, z: 2 }, z: 1 }))
  assert.throws(() => main(['upload']), /Usage/u)
  assert.throws(() => main(['verify', '--directory', '/tmp', '--directory', '/tmp']), /ARGUMENTS/u)
})

test('re-pinned changed source needs next generation and exact parent package', t => {
  const f = fixture(t); const first = buildAppPackage(f)
  const bytes = Buffer.from('new generation synthetic data')
  fs.writeFileSync(path.join(f.sourceRoot, 'ep64/research.md'), bytes)
  f.config.inputs[0].sha256 = sha256(bytes); f.config.inputs[0].bytes = bytes.length
  assert.throws(() => buildAppPackage(f), /LINEAGE_INVALID/u)
  f.config.generation = 2
  assert.throws(() => buildAppPackage(f), /LINEAGE_INVALID/u)
  f.config.parent_package_id = first.package_id
  const second = buildAppPackage(f)
  assert.equal(second.generation, 2)
  assert.notEqual(second.package_id, first.package_id)
  assert.equal(verifyAppPackage({ directory: first.directory, expectedPackageId: first.package_id }).generation, 1)
})
test('forged readiness, identity, omitted core or excessive manifest are rejected', t => {
  const f = fixture(t); const r = buildAppPackage(f)
  const original = JSON.parse(fs.readFileSync(path.join(r.directory, 'manifest.json')))
  const file = path.join(r.directory, 'manifest.json'); fs.chmodSync(file, 0o600)
  for (const edit of [x => { x.episode = '../../escape' }, x => { x.generation = -1 }, x => { x.consumable = true },
    x => { x.files = x.files.filter(y => y.path !== 'facts.json') }, x => { x.padding = 'a'.repeat(65536) }]) {
    const value = structuredClone(original); edit(value); const bytes = canonicalBytes(value); fs.writeFileSync(file, bytes)
    assert.throws(() => prepareDriveUploadPlan({ directory: r.directory, expectedPackageId: sha256(bytes), folderId: 'TEST_ONLY_FOLDER_ID' }), /PACKAGE_/u)
  }
})

test('audio renamed to text, invalid UTF8/NUL and broken JSON fail closed', t => {
  const f = fixture(t)
  const input = f.config.inputs[0]
  fs.copyFileSync(path.join(f.sourceRoot, input.path), path.join(f.sourceRoot, 'ep64/audio.mp3'))
  input.path = 'ep64/audio.mp3'
  assert.throws(() => buildAppPackage(f), /INPUT_INVALID/u)
  input.path = 'ep64/research.md'
  const bytes = Buffer.from([0xff, 0x00, 0xfe]); fs.writeFileSync(path.join(f.sourceRoot, input.path), bytes)
  input.bytes = bytes.length; input.sha256 = sha256(bytes)
  assert.throws(() => buildAppPackage(f), /TEXT_INVALID/u)
  const json = Buffer.from('{not JSON}')
  input.path = 'ep64/data.json'; input.target = 'raw/data.json'; input.bytes = json.length; input.sha256 = sha256(json)
  fs.writeFileSync(path.join(f.sourceRoot, input.path), json)
  assert.throws(() => buildAppPackage(f), /JSON_INVALID/u)
})
