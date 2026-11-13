import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { spawnSync } from 'node:child_process'
import { HISTORICAL_VERDICT_RULERS, verifyHistoricalVerdictBundle } from './lib/historical-verdict-rulers.mjs'

const source = path.resolve(import.meta.dirname, '..')
function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'historical-ruler-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  for (const rel of Object.keys(HISTORICAL_VERDICT_RULERS.ep42.files)) {
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true })
    fs.copyFileSync(path.join(source, rel), path.join(root, rel))
  }
  return root
}

test('EP42 stored-bundle integrity checks pinned bytes and stored consistency without claiming old-ruler recomputation', t => {
  const root = fixture(t)
  const result = verifyHistoricalVerdictBundle(root, 'ep42')
  assert.equal(result.status, 'HISTORICAL_FROZEN_INTEGRITY_PASS')
  assert.equal(result.checked_files, 8)
  assert.equal(result.hits, 5)
  assert.equal(result.denominator, 7)
  assert.equal(result.hit_rate_pct, 71.4)
  assert.equal(result.basis, 'stored-bundle integrity, not recomputation')
  assert.equal(verifyHistoricalVerdictBundle(root, 'ep46'), null)
})

for (const rel of Object.keys(HISTORICAL_VERDICT_RULERS.ep42.files)) {
  test(`historical authority rejects changed or absent ${rel}`, t => {
    const root = fixture(t)
    const file = path.join(root, rel)
    fs.appendFileSync(file, '\n')
    assert.throws(() => verifyHistoricalVerdictBundle(root, 'ep42'), /HISTORICAL_RULER_DRIFT/)
    fs.unlinkSync(file)
    assert.throws(() => verifyHistoricalVerdictBundle(root, 'ep42'), /ENOENT/)
  })
}

test('rewritten frozen verdict, rounded excess, hit rate or population all fail', t => {
  const root = fixture(t)
  const file = path.join(root, 'ep42/scoring-population.json')
  const raw = fs.readFileSync(file)
  for (const mutate of [
    pop => { pop.items[2].verdict = '失準' },
    pop => { pop.items[0].excess_pp = 99.9 },
    pop => { pop.hit_rate_pct = 99.9 },
    pop => { pop.items.push(pop.items[0]) },
    pop => { pop.expected_strip['中']++ },
  ]) {
    const pop = JSON.parse(raw)
    mutate(pop)
    fs.writeFileSync(file, JSON.stringify(pop))
    assert.throws(() => verifyHistoricalVerdictBundle(root, 'ep42'), /HISTORICAL_RULER_DRIFT/)
  }
})

test('symlink substitute is rejected even when target bytes match', t => {
  const root = fixture(t)
  const file = path.join(root, 'ep42/verdicts.computed.json')
  fs.unlinkSync(file)
  fs.symlinkSync(path.join(source, 'ep42/verdicts.computed.json'), file)
  assert.throws(() => verifyHistoricalVerdictBundle(root, 'ep42'), /not a regular file/)
})

test('real CLI verify runs the current ruler read-only and exposes its failure as non-gating while preserving the integrity gate', () => {
  const cli = path.join(source, 'tools/compute-verdicts.mjs')
  const run = (...args) => spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' })
  const before = Object.keys(HISTORICAL_VERDICT_RULERS.ep42.files).map(rel => fs.readFileSync(path.join(source, rel)))
  const ok = run('ep42', '--verify')
  assert.equal(ok.status, 0, ok.stderr)
  assert.match(ok.stdout, /5\/7 = 71\.4%/)
  assert.match(ok.stdout, /stored-bundle integrity, not recomputation/)
  assert.match(ok.stdout, /WARN_CURRENT_RULER current_ruler=FAIL\(.*invalidation 授權不完整.*authored_by.*\) non_gating/u)
  assert.doesNotMatch(ok.stdout, /NOT_REPLAYED/)
  for (const flag of ['--write', '--sync-scoring-population']) {
    const fail = run('ep42', '--verify', flag)
    assert.equal(fail.status, 1)
    assert.match(fail.stderr, /不可混用寫入選項/)
  }
  const current = run('ep42')
  assert.equal(current.status, 1)
  assert.match(current.stderr, /invalidation 授權不完整/)
  assert.ok(ok.stdout.includes(current.stderr.trim().split('\n').slice(0, 2).join(' | ')))
  const absent = run('ep999', '--verify')
  assert.equal(absent.status, 1)
  assert.match(absent.stderr, /缺 ep999\/definition-lock/)
  assert.doesNotMatch(absent.stdout, /HISTORICAL_FROZEN_INTEGRITY_PASS/)
  Object.keys(HISTORICAL_VERDICT_RULERS.ep42.files).forEach((rel, i) => {
    assert.deepEqual(fs.readFileSync(path.join(source, rel)), before[i])
  })
})
