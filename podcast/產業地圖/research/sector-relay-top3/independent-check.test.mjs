import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import {verifyContextArtifact, isNonoverlapAnchor} from './independent-check.mjs'

function fixture(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'sector-independent-check-'))
  t.after(() => fs.rmSync(directory, {recursive: true, force: true}))
  const context = {as_of: '2026-09-08', regime: {trend: 'up', vol: 'low'}, cells: [], six_chain_target_validated: false}
  const artifactPath = path.join(directory, 'current-context.json')
  const source = Buffer.from('independent test source\n')
  fs.writeFileSync(path.join(directory, 'source.mjs'), source)
  const stored = {...context, provenance: {source_manifest_sha256: 'fixture-manifest', files: {
    'source.mjs': crypto.createHash('sha256').update(source).digest('hex'),
  }}}
  const write = value => fs.writeFileSync(artifactPath, JSON.stringify(value))
  return {stored, write, args: {artifactPath, context, sourceManifestSha256: 'fixture-manifest', sourceDirectory: directory}}
}

test('缺少截止日 artifact 必須失敗，不能 skip 後宣稱 PASS', t => {
  const f = fixture(t)
  assert.throws(() => verifyContextArtifact(f.args), /CURRENT_CONTEXT_ARTIFACT_MISSING/)
})

test('完整 artifact 與來源收據可通過', t => {
  const f = fixture(t)
  f.write(f.stored)
  assert.doesNotThrow(() => verifyContextArtifact(f.args))
})

test('artifact 內容不同必須失敗', t => {
  const f = fixture(t)
  f.write({...f.stored, regime: {trend: 'up', vol: 'high'}})
  assert.throws(() => verifyContextArtifact(f.args), /stored current context payload/)
})

test('artifact 來源 hash 不同必須失敗', t => {
  const f = fixture(t)
  f.stored.provenance.files['source.mjs'] = 'wrong-hash'
  f.write(f.stored)
  assert.throws(() => verifyContextArtifact(f.args), /stored provenance\/source.mjs/)
})

test('固定 20／60 日非重疊錨點不變', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6].filter(k => isNonoverlapAnchor(k, 60)), [0, 3, 6])
  assert.deepEqual([0, 1, 2, 3].filter(k => isNonoverlapAnchor(k, 20)), [0, 1, 2, 3])
})

test('horizon 非 stride 整倍數時向上取整，與 engine 定義一致', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6].filter(k => isNonoverlapAnchor(k, 35)), [0, 2, 4, 6])
})
