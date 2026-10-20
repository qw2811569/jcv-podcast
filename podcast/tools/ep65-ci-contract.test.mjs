import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'

const root = path.resolve(import.meta.dirname, '../..')
const workflow = () => fs.readFileSync(path.join(root, '.github/workflows/podcast-ci.yml'), 'utf8')
const required = [
  'npm run -s test:ci',
  'npm run test:podcast-runtime:isolated',
  'npm run test:browser',
  'npm run install:browsers',
  'ep65-writer-stream.test.mjs',
  'ep65-writer-cap.test.mjs',
  'ep65-writer-recovery.test.mjs',
  'ep65-workspace-retirement.test.mjs',
  'ep65-candidate-consumer.test.mjs',
  'ep65-selection-delivery.test.mjs',
  'ep65-candidate-review.test.mjs',
  'ep65-app-intake.test.py',
  'ep65-distribution.test.py',
  'ep65-package-proof.test.py',
  'ep65-flow-integration.test.py',
  'feedback-deploy.test.py',
  'install-staging.test.py',
]

function checkWorkflow(source) {
  const active = source.split('\n').filter(line => !/^\s*#/u.test(line)).join('\n')
  assert.match(active, /^env:\n  PLAYWRIGHT_BROWSERS_PATH: '0'$/mu, 'browser install and isolated tests must use the dependency-local cache')
  const job = active.slice(active.indexOf('\n  fast:'))
  assert.match(job, /timeout-minutes: 45\b/u)
  assert.doesNotMatch(job, /^\s*(?:if|continue-on-error):/mu)
  for (const command of required) assert.ok(job.includes(command), `missing required EP65 CI suite: ${command}`)
  const events = active.slice(active.indexOf('\non:'), active.indexOf('\nconcurrency:'))
  for (const name of ['push', 'pull_request']) {
    const section = events.split(`\n  ${name}:`)[1]?.split(/\n  [a-z_]+:/u)[0]
    assert.ok(section, name)
    for (const trigger of ['podcast/review/claude-app-skills-pilot-2026-10-16/**', 'deploy/**', 'scripts/**']) {
      assert.ok(section.includes(`'${trigger}'`), `${name} missing trigger ${trigger}`)
    }
  }
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json')))
  assert.ok(pkg.scripts['test:ci'].split(/\s+/u).includes('podcast/tools/ep65-ci-contract.test.mjs'))
}

test('EP65 required CI suites and source triggers remain mandatory', () => checkWorkflow(workflow()))

test('dropping an EP65 trigger or runtime/browser step fails the CI contract', () => {
  for (const token of ["      - 'podcast/review/claude-app-skills-pilot-2026-10-16/**'", 'npm run test:podcast-runtime:isolated', 'npm run test:browser']) {
    assert.throws(() => checkWorkflow(workflow().replaceAll(token, 'REMOVED')), /missing (?:trigger|required EP65 CI suite)/u)
  }
})

test('dropping the shared browser cache setting fails the CI contract', () => {
  assert.throws(() => checkWorkflow(workflow().replace("  PLAYWRIGHT_BROWSERS_PATH: '0'", '  REMOVED: true')),
    /browser install and isolated tests must use the dependency-local cache/u)
})

const imports = /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s*|\brequire\s*\(\s*)['"](\.[^'"\n]+)['"]/gu
function runtimeClosure() {
  const pending = ['podcast/tools/ep65-flow.mjs', 'podcast/tools/ep65-flow-adapter.mjs', 'podcast/tools/ep65-candidate-consumer.mjs']
  const seen = new Set()
  while (pending.length) {
    const name = pending.pop()
    if (seen.has(name)) continue
    assert.ok(!name.startsWith('../') && !path.isAbsolute(name), name)
    seen.add(name)
    const source = fs.readFileSync(path.join(root, name), 'utf8')
    for (const match of source.matchAll(imports)) {
      const child = path.posix.normalize(path.posix.join(path.posix.dirname(name), match[1]))
      if (/\.(?:mjs|js|json)$/u.test(child)) pending.push(child)
    }
  }
  return [...seen].sort()
}

function checkPins(files, closure) {
  const pins = new Map(files.map(row => [row.path, row.sha256]))
  assert.equal(pins.size, files.length, 'duplicate runtime pin')
  for (const name of closure) {
    assert.ok(pins.has(name), `missing reachable EP65 runtime pin: ${name}`)
    assert.equal(pins.get(name), crypto.createHash('sha256').update(fs.readFileSync(path.join(root, name))).digest('hex'), name)
  }
}

test('EP65 entry imports are byte exact pinned; removing a reachable import is rejected', () => {
  const files = JSON.parse(fs.readFileSync(path.join(root, 'deploy/vm-runtime-manifest.json'))).files
  const closure = runtimeClosure()
  checkPins(files, closure)
  const target = 'podcast/tools/lib/production-lock.mjs'
  assert.ok(closure.includes(target), 'negative case must remove a real reachable import')
  assert.throws(() => checkPins(files.filter(row => row.path !== target), closure), /missing reachable EP65 runtime pin/u)
})
