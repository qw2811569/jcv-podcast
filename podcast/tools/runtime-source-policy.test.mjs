// Mutable producer outputs must never become immutable runtime sources.
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, mkdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const preview = 'podcast/每週對帳單.html'
const read = relative => JSON.parse(readFileSync(path.join(root, relative), 'utf8'))
const code = /\.(cjs|js|mjs|py|sh)$/iu

function assertBoundary(manifest, policy, sourceRoot = root) {
  const pinned = new Set(manifest.files.map(row => row.path))
  assert.equal(pinned.has(preview), false, `generated preview must not be pinned: ${preview}`)
  assert.ok(policy.paths.includes(preview), 'generated preview must be owned by external-input policy')
  assert.deepEqual(policy.paths.filter(file => pinned.has(file)), [], 'manifest and external-input policy must be disjoint')
  const exceptions = policy.generated_code_exceptions ?? {}
  assert.ok(exceptions && typeof exceptions === 'object' && !Array.isArray(exceptions))
  const generatedCode = policy.paths.filter(file => code.test(file)).sort()
  assert.deepEqual(Object.keys(exceptions).sort(), generatedCode, 'every policy code file needs its own generated exception; no stale or wildcard exceptions')
  for (const file of generatedCode) {
    const entry = exceptions[file]
    assert.ok(entry && typeof entry === 'object' && !Array.isArray(entry), file)
    assert.ok(typeof entry.producer === 'string' && entry.producer.trim(), `${file}: missing producer`)
    assert.ok(typeof entry.reason === 'string' && entry.reason.trim(), `${file}: missing generated reason`)
    const producer = path.resolve(sourceRoot, entry.producer)
    assert.ok(!path.isAbsolute(entry.producer) && !path.relative(sourceRoot, producer).split(path.sep).includes('..'), `${file}: producer must stay under root`)
    assert.ok(existsSync(producer) && statSync(producer).isFile(), `${file}: producer file missing`)
    assert.ok(!path.relative(realpathSync(sourceRoot), realpathSync(producer)).split(path.sep).includes('..'), `${file}: producer must stay under root`)
    const source = readFileSync(producer, 'utf8')
    // Producers commonly assemble the output path with path.join; the exact
    // output basename is the static witness in that case (build-data.mjs:42).
    assert.ok(source.includes(file) || source.includes(path.posix.basename(file)), `${file}: producer does not reference generated output`)
  }
}

const manifest = read('deploy/vm-runtime-manifest.json')
const policy = read('deploy/runtime-external-inputs.json')
test('runtime manifest and mutable input policy keep a disjoint source boundary', () => {
  assertBoundary(manifest, policy)
})
test('JP-131 tpex-corporate-actions.live.json is owned by external policy and never pinned in manifest', () => {
  const baseRel = 'podcast/data/tpex-corporate-actions.json'
  const liveRel = 'podcast/data/tpex-corporate-actions.live.json'
  assert.ok(manifest.files.some(row => row.path === baseRel), 'base ledger must remain pinned in manifest')
  assert.equal(manifest.files.some(row => row.path === liveRel), false, 'live ledger must not be pinned in manifest')
  assert.ok(policy.paths.includes(liveRel), 'live ledger must be listed in runtime-external-inputs.json')
  assert.equal(policy.paths.includes(baseRel), false, 'base ledger must not overlap with external policy')
  assert.throws(
    () => assertBoundary({ files: [...manifest.files, { path: liveRel }] }, policy),
    /must be disjoint/u,
  )
})
test('preview re-pin and arbitrary manifest/policy overlap both fail', () => {
  assert.throws(() => assertBoundary({ files: [...manifest.files, { path: preview }] }, policy), /preview must not be pinned/u)
  const file = 'podcast/data/example.json'
  assert.throws(() => assertBoundary({ files: [...manifest.files, { path: file }] }, { ...policy, paths: [...policy.paths, file] }), /must be disjoint/u)
  assert.throws(() => assertBoundary(manifest, { ...policy, paths: policy.paths.filter(file => file !== preview) }), /must be owned/u)
})
for (const extension of ['cjs', 'js', 'mjs', 'py', 'sh']) {
  test(`policy .${extension} requires a real per-file generated producer`, t => {
    const sourceRoot = mkdtempSync(path.join(os.tmpdir(), 'source-policy-'))
    t.after(() => rmSync(sourceRoot, { recursive: true, force: true }))
    mkdirSync(path.join(sourceRoot, 'tools'))
    const producer = 'tools/producer.mjs'
    const file = `podcast/generated/example.${extension}`
    writeFileSync(path.join(sourceRoot, producer), `fs.writeFileSync('${file}', projection)\n`)
    const candidate = { paths: [preview, file] }
    assert.throws(() => assertBoundary(manifest, candidate, sourceRoot), /generated exception/u)
    const exceptions = { [file]: { producer, reason: 'Generated projection of runtime data.' } }
    assert.doesNotThrow(() => assertBoundary(manifest, { ...candidate, generated_code_exceptions: exceptions }, sourceRoot))
    for (const [entry, error] of [
      [{}, /missing producer/u],
      [{ producer }, /missing generated reason/u],
      [{ producer: 'missing.mjs', reason: 'Generated' }, /producer file missing/u],
      [{ producer: '../outside.mjs', reason: 'Generated' }, /must stay under root/u],
    ]) {
      assert.throws(() => assertBoundary(manifest, { ...candidate, generated_code_exceptions: { [file]: entry } }, sourceRoot), error)
    }
    assert.throws(() => assertBoundary(manifest, { paths: [preview], generated_code_exceptions: exceptions }, sourceRoot), /no stale or wildcard/u)
    writeFileSync(path.join(sourceRoot, producer), '// Unrelated source with no output witness\n')
    assert.throws(() => assertBoundary(manifest, { ...candidate, generated_code_exceptions: exceptions }, sourceRoot), /does not reference generated output/u)
  })
}
