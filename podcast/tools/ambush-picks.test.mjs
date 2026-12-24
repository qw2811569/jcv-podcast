import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')

test('ambush-picks v1.0.0/v1.0.1/v1.0.2 CLI tests pass', () => {
  const result = spawnSync('python3', [path.join(repoRoot, 'podcast/tools/ambush-picks.test.py')], {
    encoding: 'utf8',
    timeout: 60_000,
  })
  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`)
})

test('build-ambush-data offline and feed wiring tests pass', () => {
  const result = spawnSync('python3', [path.join(repoRoot, 'podcast/tools/build-ambush-data.test.py')], {
    encoding: 'utf8',
    timeout: 60_000,
  })
  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`)
})
