import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { initializeFlow, captureAuthor, snapshot } from './ep65-flow.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const sha = b => createHash('sha256').update(b).digest('hex')
const put = (root, relative, value) => {
  const target = path.join(root, relative)
  fs.mkdirSync(path.dirname(target), { recursive: true })
  fs.writeFileSync(target, typeof value === 'string' || Buffer.isBuffer(value) ? value : JSON.stringify(value))
}
function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ep65-author-preflight-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const r = spawnSync('python3', ['-c', `import importlib.util,sys
from pathlib import Path
spec=importlib.util.spec_from_file_location('fixture',Path(sys.argv[1])/'ep65-package-proof.test.py')
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
_,pin=m.build_run(Path(sys.argv[2]));print(pin)`, HERE, path.join(root, 'package')], { encoding: 'utf8', env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' } })
  assert.equal(r.status, 0, r.stderr)
  put(root, 'episode-registry.json', fs.readFileSync(path.join(root, 'package/sources/episode-registry.json')))
  initializeFlow({ root, packageDirectory: path.join(root, 'package'), expectedPackageSha: r.stdout.trim(), expectedSkillSha: sha('skill') })
  const source_sha256 = {}
  for (const [key, name] of [['research_brief', 'brief.research.json'], ['writing_brief', 'brief.writing.json']]) {
    const relative = `ep65/cowork/${name}`
    const raw = fs.readFileSync(path.join(root, 'package/sources', relative))
    put(root, relative, raw); source_sha256[key] = sha(raw)
  }
  function stage(text) {
    const title = '## 推薦標題\nEP.65 合成測試\n## 節目描述\n合成資料，非真EP65。'
    const review = 'SYNTHETIC_SELF_REVIEW_NOT_NATIVE_AUTHOR'
    put(root, 'ep65/cowork/staged/broadcast-script.md', text)
    put(root, 'ep65/cowork/staged/title-and-description.md', title)
    put(root, 'ep65/cowork/review.md', review)
    put(root, 'data/author-jobs/ep65/latest.json', { schema_version: 'podcast-author/v1', episode: 'ep65', status: 'SELF_REVIEWED_DRAFT', source_sha256,
      fixture_scope: 'SYNTHETIC_PACKAGE_AUTHOR_RECEIPT_WITH_INJECTED_STAGED_INSPECTOR_NO_AUTHOR_RUN',
      output: { staged: { 'broadcast-script.md': sha(text), 'title-and-description.md': sha(title) }, review_md: sha(review) } })
  }
  stage('合成原稿 r0')
  return { root, stage, inspect: () => ({ state: 'SELF_REVIEWED_DRAFT' }) }
}

test('premature author r1 must not poison the later legitimate r0 then r1 capture', t => {
  const f = fixture(t)
  const statePath = path.join(f.root, 'data/ep65-flow/state.json')
  const before = fs.readFileSync(statePath)
  assert.throws(() => captureAuthor({ ...f, revision: 1 }), /REVISION_PARENT_OR_LIMIT/)
  assert.deepEqual(fs.readFileSync(statePath), before)
  assert.equal(captureAuthor(f).ok, true)
  const r0 = snapshot(f).candidates.find(c => c.arm === 'A')
  f.stage('合成合法修訂 r1')
  assert.equal(captureAuthor({ ...f, revision: 1 }).ok, true)
  const r1 = snapshot(f).candidates.find(c => c.arm === 'A')
  assert.equal(r1.revision, 1)
  assert.notEqual(r1.contentSha, r0.contentSha)
  assert.equal(fs.readFileSync(path.join(f.root, 'data/ep65-flow', r0.relative, 'broadcast-script.md'), 'utf8'), '合成原稿 r0')
  assert.equal(captureAuthor({ ...f, revision: 1 }).disposition, 'EXACT_NOOP')
})

test('out-of-order and invalid author revisions reject before author receipts or capture writes', t => {
  const f = fixture(t)
  for (const revision of [1, 2, -1, 0.5, NaN, '0']) {
    assert.throws(() => captureAuthor({ ...f, revision }), /REVISION/)
    for (const relative of ['author-capture', 'author-receipts', 'registration-temp-intents']) {
      assert.equal(fs.existsSync(path.join(f.root, 'data/ep65-flow', relative)), false, `${relative} written for rejected revision ${revision}`)
    }
  }
  assert.equal(snapshot(f).candidates.length, 0)
})
