import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import * as barrel from './bound-method-snapshots.mjs'
import * as reader from './bound-method-snapshots-read.mjs'

const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
function fixture(t) {
  const parent = process.env.A05_TEST_DATA
  assert.ok(parent && path.isAbsolute(parent), 'A05_TEST_DATA must name an owned absolute scratch root')
  const root = fs.mkdtempSync(path.join(parent, 'a05-methods-'))
  assert.ok(fs.realpathSync(root).startsWith(fs.realpathSync(parent) + path.sep))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  fs.mkdirSync(path.join(root, 'ep62/cowork'), { recursive: true })
  const bytes = Buffer.from('synthetic method only\n')
  fs.writeFileSync(path.join(root, 'method.md'), bytes)
  const brief = { episode: 'ep62', phase: 'research', required_inputs: [
    { role: 'card_format_system', path: 'method.md', sha256: sha(bytes), bytes: bytes.length, producer_lane: 'none' },
  ] }
  const briefBytes = Buffer.from(JSON.stringify(brief))
  fs.writeFileSync(path.join(root, 'ep62/cowork/brief.research.json'), briefBytes)
  return { root, options: { podcastDir: root, episode: 'ep62', briefSha256: sha(briefBytes) } }
}

export function registerMethodTests(golden) {
  test('barrel preserves exactly seven exports and six read bindings', () => {
    const names = ['METHOD_SNAPSHOT_SCHEMA', 'validateBoundMethodManifest', 'readBoundMethodSnapshots',
      'readActiveBoundMethodSnapshots', 'hasBoundSourceFreeze', 'boundCardFormatReceipt', 'freezeBoundMethods']
    assert.deepEqual(Object.keys(barrel).sort(), names.sort())
    for (const name of names.filter(n => n !== 'freezeBoundMethods')) assert.equal(barrel[name], reader[name])
  })
  test('fake freeze/read/idempotence and immutable source bytes match donor', t => {
    const { root, options } = fixture(t), source = fs.readFileSync(path.join(root, 'method.md'))
    assert.equal(reader.hasBoundSourceFreeze(options), false)
    const original = golden && fixture(t)
    const expected = original && golden.freezeBoundMethods(original.options)
    const got = barrel.freezeBoundMethods(options)
    assert.equal(got.changed, true)
    if (golden) assert.deepEqual(got, expected)
    const manifest = reader.readBoundMethodSnapshots(options)
    if (golden) {
      assert.deepEqual(manifest, golden.readBoundMethodSnapshots(original.options))
      assert.deepEqual(fs.readFileSync(path.join(root, got.path)), fs.readFileSync(path.join(original.root, expected.path)))
      for (const input of manifest.inputs) assert.deepEqual(fs.readFileSync(path.join(root, input.snapshot_path)),
        fs.readFileSync(path.join(original.root, input.snapshot_path)))
    }
    assert.equal(barrel.freezeBoundMethods(options).changed, false)
    // The writer creates a manifest, never invents the source-freeze epoch.
    assert.throws(() => reader.hasBoundSourceFreeze(options), /METHOD_SNAPSHOT_SOURCE_FREEZE_MISSING/)
    fs.writeFileSync(path.join(root, 'ep62/cowork/source-freeze.json'), JSON.stringify({
      schema_version: 'podcast-source-freeze/v1', episode: 'ep62', brief_research_sha256: options.briefSha256,
    }))
    assert.equal(reader.hasBoundSourceFreeze(options), true)
    assert.deepEqual(reader.readActiveBoundMethodSnapshots(options), manifest)
    if (golden) {
      assert.deepEqual(reader.readActiveBoundMethodSnapshots(options), golden.readActiveBoundMethodSnapshots(options))
      assert.deepEqual(reader.boundCardFormatReceipt(options), golden.boundCardFormatReceipt(options))
    }
    assert.deepEqual(fs.readFileSync(path.join(root, 'method.md')), source)
  })
  test('snapshot corruption detected after positive read', t => {
    const { root, options } = fixture(t)
    barrel.freezeBoundMethods(options)
    const manifest = reader.readBoundMethodSnapshots(options)
    fs.writeFileSync(path.join(root, manifest.inputs[0].snapshot_path), 'corrupt')
    assert.throws(() => reader.readBoundMethodSnapshots(options), /METHOD_SNAPSHOT_CORRUPT/)
    if (golden) assert.throws(() => golden.readBoundMethodSnapshots(options), /METHOD_SNAPSHOT_CORRUPT/)
  })
  test('brief drift detected after positive read', t => {
    const { root, options } = fixture(t)
    barrel.freezeBoundMethods(options); reader.readBoundMethodSnapshots(options)
    fs.appendFileSync(path.join(root, 'ep62/cowork/brief.research.json'), '\n')
    assert.throws(() => reader.readBoundMethodSnapshots(options), /METHOD_SNAPSHOT_BRIEF_DRIFT/)
    if (golden) assert.throws(() => golden.readBoundMethodSnapshots(options), /METHOD_SNAPSHOT_BRIEF_DRIFT/)
  })
}

function existingManifest(t) {
  const f = fixture(t), relative = `ep62/cowork/method-snapshots/${sha(Buffer.from('synthetic method only\n'))}.bin`
  fs.mkdirSync(path.dirname(path.join(f.root, relative)), { recursive: true })
  fs.copyFileSync(path.join(f.root, 'method.md'), path.join(f.root, relative))
  const bytes = fs.readFileSync(path.join(f.root, relative))
  const manifest = { schema_version: reader.METHOD_SNAPSHOT_SCHEMA, episode: 'ep62', brief_sha256: f.options.briefSha256,
    inputs: [{ role: 'card_format_system', source_path: 'method.md', sha256: sha(bytes), bytes: bytes.length, snapshot_path: relative }] }
  fs.writeFileSync(path.join(f.root, 'ep62/cowork/method-snapshots/manifest.json'), JSON.stringify(manifest))
  fs.writeFileSync(path.join(f.root, 'ep62/cowork/source-freeze.json'), JSON.stringify({
    schema_version: 'podcast-source-freeze/v1', episode: 'ep62', brief_research_sha256: f.options.briefSha256,
  }))
  return { ...f, manifest, relative }
}

// Separate permission-boundary evidence, NOT native successful writer proof.
// The normal positive writer suite above remains unexecuted under permission.
export function registerWriterBoundaryTests(golden) {
  test('boundary namespace exact seven and six identical read bindings', () => {
    const names = ['METHOD_SNAPSHOT_SCHEMA', 'validateBoundMethodManifest', 'readBoundMethodSnapshots',
      'readActiveBoundMethodSnapshots', 'hasBoundSourceFreeze', 'boundCardFormatReceipt', 'freezeBoundMethods']
    assert.deepEqual(Object.keys(barrel).sort(), names.sort())
    assert.deepEqual(Object.keys(golden).sort(), names.sort())
    for (const name of names.filter(n => n !== 'freezeBoundMethods')) assert.equal(barrel[name], reader[name])
  })
  test('native fsync denial matches old/new partial bytes, not successful freeze', t => {
    const current = fixture(t), original = fixture(t)
    const caught = (api, f) => {
      let error
      try { api.freezeBoundMethods(f.options) } catch (e) { error = e }
      assert.equal(error?.code, 'ERR_ACCESS_DENIED')
      assert.match(error.message, /fsync API is disabled/)
      return { name: error.name, message: error.message, code: error.code }
    }
    assert.deepEqual(caught(barrel, current), caught(golden, original))
    for (const f of [current, original]) assert.equal(fs.existsSync(path.join(f.root, 'ep62/cowork/method-snapshots/manifest.json')), false)
    const directory = 'ep62/cowork/method-snapshots'
    const names = fs.readdirSync(path.join(current.root, directory))
    assert.equal(names.length, 1)
    assert.deepEqual(names, fs.readdirSync(path.join(original.root, directory)))
    for (const name of names) assert.deepEqual(fs.readFileSync(path.join(current.root, directory, name)),
      fs.readFileSync(path.join(original.root, directory, name)))
    assert.deepEqual(names.map(name => fs.statSync(path.join(current.root, directory, name)).mode & 0o777),
      names.map(name => fs.statSync(path.join(original.root, directory, name)).mode & 0o777))
    // Retry follows the original EEXIST weakness, verifies the existing bin,
    // then hits fsync again at the uncommitted temporary manifest, not success.
    assert.deepEqual(caught(barrel, current), caught(golden, original))
    const pending = f => fs.readdirSync(path.join(f.root, directory)).filter(name => /^\.manifest-\d+-\d+\.tmp$/u.test(name))
    const cur = pending(current), old = pending(original)
    assert.equal(cur.length, 1); assert.equal(old.length, 1)
    assert.deepEqual(fs.readFileSync(path.join(current.root, directory, cur[0])), fs.readFileSync(path.join(original.root, directory, old[0])))
    assert.equal(fs.statSync(path.join(current.root, directory, cur[0])).mode & 0o777,
      fs.statSync(path.join(original.root, directory, old[0])).mode & 0o777)
    const tree = f => fs.readdirSync(path.join(f.root, directory)).map(name => ({
      name: name.replace(/^\.manifest-\d+-\d+\.tmp$/u, '.manifest-PID-MS.tmp'),
      mode: fs.statSync(path.join(f.root, directory, name)).mode & 0o777,
      bytes: fs.readFileSync(path.join(f.root, directory, name)).toString('hex'),
    })).sort((a, b) => a.name.localeCompare(b.name))
    assert.deepEqual(tree(current), tree(original), 'complete retry tree, normalizing only temp filename')
  })
  test('pre-existing synthetic manifest/freeze readonly differential', t => {
    const f = existingManifest(t)
    const files = ['method.md', 'ep62/cowork/brief.research.json', 'ep62/cowork/source-freeze.json',
      'ep62/cowork/method-snapshots/manifest.json', f.relative]
    const before = files.map(file => fs.readFileSync(path.join(f.root, file)))
    assert.equal(reader.hasBoundSourceFreeze(f.options), true)
    assert.deepEqual(reader.readActiveBoundMethodSnapshots(f.options), f.manifest)
    for (const name of ['readBoundMethodSnapshots', 'readActiveBoundMethodSnapshots', 'boundCardFormatReceipt']) {
      assert.deepEqual(reader[name](f.options), golden[name](f.options))
    }
    assert.deepEqual(barrel.freezeBoundMethods(f.options), golden.freezeBoundMethods(f.options))
    assert.equal(barrel.freezeBoundMethods(f.options).changed, false)
    assert.deepEqual(files.map(file => fs.readFileSync(path.join(f.root, file))), before)
  })
  test('pre-existing native freeze catches manifest drift without fsync', t => {
    const f = existingManifest(t)
    assert.equal(barrel.freezeBoundMethods(f.options).changed, false)
    const m = { ...f.manifest, unexpected: 'drift' }
    fs.writeFileSync(path.join(f.root, 'ep62/cowork/method-snapshots/manifest.json'), JSON.stringify(m))
    const error = api => { try { api.freezeBoundMethods(f.options); assert.fail('must reject') } catch (e) { return { name: e.name, message: e.message } } }
    const current = error(barrel)
    assert.equal(current.message, 'METHOD_SNAPSHOT_MANIFEST_DRIFT')
    assert.deepEqual(current, error(golden))
  })
  test('pre-existing snapshot corruption old/new exact error', t => {
    const f = existingManifest(t)
    reader.readBoundMethodSnapshots(f.options)
    fs.writeFileSync(path.join(f.root, f.relative), 'corrupt')
    assert.throws(() => reader.readBoundMethodSnapshots(f.options), { message: 'METHOD_SNAPSHOT_CORRUPT role=card_format_system' })
    assert.throws(() => golden.readBoundMethodSnapshots(f.options), { message: 'METHOD_SNAPSHOT_CORRUPT role=card_format_system' })
  })
  test('pre-existing brief drift old/new exact error', t => {
    const f = existingManifest(t)
    reader.readBoundMethodSnapshots(f.options)
    fs.appendFileSync(path.join(f.root, 'ep62/cowork/brief.research.json'), '\n')
    assert.throws(() => reader.readBoundMethodSnapshots(f.options), { message: 'METHOD_SNAPSHOT_BRIEF_DRIFT' })
    assert.throws(() => golden.readBoundMethodSnapshots(f.options), { message: 'METHOD_SNAPSHOT_BRIEF_DRIFT' })
  })
}
// Without an explicit root the generic glob registers no writer IO cases.
if (process.env.A05_TEST_DRIVER !== 'external' && process.env.A05_TEST_DATA) registerMethodTests()
