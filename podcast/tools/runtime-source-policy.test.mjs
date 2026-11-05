// Mutable producer outputs must never become immutable runtime sources.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const preview = 'podcast/每週對帳單.html'
const read = relative => JSON.parse(readFileSync(path.join(root, relative), 'utf8'))
const code = /\.(js|mjs|py|sh)$/iu

function assertBoundary(manifest, policy) {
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
  }
}

const manifest = read('deploy/vm-runtime-manifest.json')
const policy = read('deploy/runtime-external-inputs.json')
test('runtime manifest and mutable input policy keep a disjoint source boundary', () => {
  assertBoundary(manifest, policy)
})
test('preview re-pin and arbitrary manifest/policy overlap both fail', () => {
  assert.throws(() => assertBoundary({ files: [...manifest.files, { path: preview }] }, policy), /preview must not be pinned/u)
  const file = 'podcast/data/example.json'
  assert.throws(() => assertBoundary({ files: [...manifest.files, { path: file }] }, { ...policy, paths: [...policy.paths, file] }), /must be disjoint/u)
  assert.throws(() => assertBoundary(manifest, { ...policy, paths: policy.paths.filter(file => file !== preview) }), /must be owned/u)
})
for (const extension of ['js', 'mjs', 'py', 'sh']) {
  test(`policy .${extension} requires an explicit per-file generated exception`, () => {
    const file = `podcast/generated/example.${extension}`
    const candidate = { ...policy, paths: [...policy.paths, file] }
    assert.throws(() => assertBoundary(manifest, candidate), /generated exception/u)
    const exceptions = { ...policy.generated_code_exceptions, [file]: { producer: 'podcast/tools/example.mjs', reason: 'Generated projection of runtime data.' } }
    assert.doesNotThrow(() => assertBoundary(manifest, { ...candidate, generated_code_exceptions: exceptions }))
    assert.throws(() => assertBoundary(manifest, { ...candidate, generated_code_exceptions: { ...exceptions, [file]: {} } }), /missing producer/u)
    assert.throws(() => assertBoundary(manifest, { ...policy, generated_code_exceptions: exceptions }), /no stale or wildcard/u)
  })
}
