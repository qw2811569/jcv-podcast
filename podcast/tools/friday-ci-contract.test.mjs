import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'

const root = path.resolve(import.meta.dirname, '../..')
const read = name => fs.readFileSync(path.join(root, name), 'utf8')
const workflow = () => read('.github/workflows/podcast-ci.yml')
const commands = {'friday-cards': 'npm run -s test:friday-cards', bug45: 'npm run -s test:bug45'}

function checkRequiredJobs(source) {
  const active = source.split('\n').filter(line => !/^\s*#/u.test(line)).join('\n')
  for (const [name, command] of Object.entries(commands)) {
    const job = active.split(`\n  ${name}:`)[1]?.split(/\n  [a-z0-9-]+:/u)[0]
    assert.ok(job, `missing required Friday job ${name}`)
    assert.match(job, /timeout-minutes: 45\b/u)
    assert.doesNotMatch(job, /^\s*(?:if|continue-on-error):/mu, 'Friday jobs must not be gated')
    assert.ok(job.includes(`run: ${command}`), `missing required Friday suite ${command}`)
    assert.ok(job.includes('run: npm run install:browsers'))
    assert.ok(job.includes('run: python3 -I -B scripts/ci/p3-runner-readback.py'))
  }
}

test('M2 retains separate required full Friday and Bug45 jobs within the measured runner budget', () => {
  checkRequiredJobs(workflow())
  const scripts = JSON.parse(read('package.json')).scripts
  const entries = new Set(`${scripts['test:friday-cards']} ${scripts['test:podcast-runtime']}`.split(/\s+/u))
  for (const name of ['podcast/tools/run-temporary-vm-lane.test.mjs',
    'podcast/tools/lib/friday-runtime-import-closure.test.mjs',
    'podcast/tools/run-podcast-card-job-settlement.test.mjs',
    'podcast/tools/lib/production-ops-friday-receipts.test.mjs']) {
    assert.ok(entries.has(name), name)
  }
  assert.ok(scripts['test:ci'].split(/\s+/u).includes('podcast/tools/friday-ci-contract.test.mjs'))
})

test('omitting or conditionally bypassing either Friday suite is rejected', () => {
  for (const [name, command] of Object.entries(commands)) {
    assert.throws(() => checkRequiredJobs(workflow().replace(`run: ${command}`, 'run: true')),
      /missing required Friday suite/u)
    assert.throws(() => checkRequiredJobs(workflow().replace(`\n  ${name}:`, `\n  ${name}:\n    if: false`)),
      /Friday jobs must not be gated/u)
  }
})

test('synthetic operator CI preserves its original entry and both event source triggers', () => {
  const source = read('.github/workflows/friday-operator-ci.yml')
  assert.ok(source.includes('run: python3 -I -B scripts/friday-operator/run-checks.py'))
  for (const event of ['push', 'pull_request']) {
    const section = source.split(`\n  ${event}:`)[1]?.split(/\n  [a-z_]+:/u)[0]
    assert.ok(section, event)
    for (const name of ['scripts/friday-operator/**', 'scripts/ci/**', 'deploy/**', 'podcast/tools/**',
      'podcast/tests/**', 'package.json', 'package-lock.json']) assert.ok(section.includes(`'${name}'`), name)
  }
})
