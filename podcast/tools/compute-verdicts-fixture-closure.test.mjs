import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import {
  COMPUTE_VERDICTS_FIXTURE_FILES,
  copyComputeVerdictsFixture,
  inspectFixtureImports,
} from './lib/compute-verdicts-fixture.mjs'

const toolsDir = path.dirname(fileURLToPath(import.meta.url))
const podcastDir = path.resolve(toolsDir, '..')

test('compute-verdicts fixture 靜態依賴閉包完整；漏 transport 或 threshold 必須失敗', (t) => {
  const fixture = copyComputeVerdictsFixture(podcastDir)
  t.after(() => fs.rmSync(fixture.root, { recursive: true, force: true }))
  const complete = inspectFixtureImports(fixture.podcastDir)
  assert.equal(complete.status, 0, complete.stderr)
  const closure = JSON.parse(complete.stdout)
  assert.deepEqual(closure, COMPUTE_VERDICTS_FIXTURE_FILES.filter(file => file.endsWith('.mjs')).sort())
  for (const missing of ['tools/lib/official-vm-transport.mjs', 'tools/lib/threshold-grammar.mjs']) {
    const target = path.join(fixture.podcastDir, missing)
    fs.unlinkSync(target)
    const broken = inspectFixtureImports(fixture.podcastDir)
    assert.equal(broken.status, 1, '移除依賴後檢查不得通過')
    assert.ok(broken.stderr.includes(path.basename(missing)), broken.stderr)
    fs.copyFileSync(path.join(podcastDir, missing), target)
    assert.equal(inspectFixtureImports(fixture.podcastDir).status, 0)
  }
})

test('compute-verdicts fixture 複製清單少列靜態 import 檔時必須變紅（JP-60 回歸）', (t) => {
  const omitted = 'tools/lib/friday-release-route.mjs'
  const reduced = COMPUTE_VERDICTS_FIXTURE_FILES.filter(file => file !== omitted)
  const fixture = copyComputeVerdictsFixture(podcastDir, reduced)
  t.after(() => fs.rmSync(fixture.root, { recursive: true, force: true }))
  const broken = inspectFixtureImports(fixture.podcastDir, reduced.filter(file => file.endsWith('.mjs')))
  assert.equal(broken.status, 1, '少列靜態 import 檔時檢查不得通過')
  assert.ok(broken.stderr.includes(path.basename(omitted)), broken.stderr)
})
