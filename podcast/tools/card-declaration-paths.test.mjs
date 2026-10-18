import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { spawnSync } from 'node:child_process'
import { isCardArtifactRel, isDeclaredCardArtifactRel } from './lib/card-artifact-classification.mjs'
import { discoverEpisodeArtifactRels, detectEpisodeOutputs } from './lib/audience-tone-contract.mjs'
import { inspectCardOutputApplicability } from './lib/card-output-applicability.mjs'

function fixture(t, declaration, rawRel) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'card-declaration-paths-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const epDir = path.join(root, 'ep64')
  for (const rel of ['sources/card.png', 'wrapup-r2-receipts/cards.html']) {
    const file = path.join(epDir, rel)
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, 'unchanged evidence bytes')
  }
  if (declaration && rawRel.includes('reviews')) {
    const target = path.posix.normalize(rawRel).replace(/^ep64\//u, '')
    fs.mkdirSync(path.dirname(path.join(epDir, target)), { recursive: true })
    fs.writeFileSync(path.join(epDir, target), 'public card hidden in reviewer namespace')
  }
  if (declaration) {
    const value = declaration === 'deliverables'
      ? { artifacts: { friday_carousel: { cover: rawRel } } }
      : declaration === 'card_source' ? { card_source: rawRel } : { assets: [{ file: rawRel }] }
    fs.writeFileSync(path.join(epDir, declaration === 'deliverables' ? 'deliverables.json' : 'published-calls.json'), JSON.stringify(value))
  }
  return epDir
}

for (const [declaration, rawRel] of [
  ...['reviews/card.png', 'series/reviews/hidden.html', 'series//reviews/card.webp', 'sources/card.png', 'sources//card.png', 'x/../sources/card.png',
    'wrapup-r2-receipts/cards.html', 'wrapup-r2-receipts//cards.html',
    'x/../wrapup-r2-receipts/cards.html'].map(rel => ['deliverables', rel]),
  ...['ep64/reviews/card.png', './ep64/series/reviews/hidden.html', 'ep64/series/x/../reviews/card.webp', 'ep64/sources/card.png', './ep64/sources/card.png', 'ep64//sources/card.png',
    'ep64/x/../sources/card.png', 'ep64/wrapup-r2-receipts/cards.html',
    './ep64/wrapup-r2-receipts/cards.html', 'ep64//wrapup-r2-receipts/cards.html',
    'ep64/x/../wrapup-r2-receipts/cards.html'].flatMap(rel => [['card_source', rel], ['assets', rel]]),
]) {
  test(`public declaration cannot hide evidence: ${declaration} ${rawRel}`, t => {
    const epDir = fixture(t, declaration, rawRel)
    assert.ok(inspectCardOutputApplicability(epDir).errors.length > 0, 'applicability must reject the raw declaration')
    assert.throws(() => discoverEpisodeArtifactRels(epDir), /宣告.*公開卡/u, 'scope discovery must reject before an empty-card N/A')
  })
}

test('canonical evidence without public declarations stays outside the card population', t => {
  const epDir = fixture(t)
  assert.deepEqual(detectEpisodeOutputs(epDir), ['podcast'])
  const population = inspectCardOutputApplicability(epDir)
  assert.equal(population.applies, false)
  assert.deepEqual(population.errors, [])
})

for (const rawRel of ['card.png', 'unknown/card.html', 'unknown//card.html', 'x/../card.png']) {
  test(`unknown/root public card stays visible: ${rawRel}`, t => {
    const epDir = fixture(t, 'deliverables', rawRel)
    const file = path.join(epDir, rawRel)
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, 'public card')
    assert.equal(detectEpisodeOutputs(epDir).includes('carousel'), true)
    assert.equal(inspectCardOutputApplicability(epDir).applies, true)
  })
}

for (const rel of ['sources//card.png', 'x/../sources/card.png', '/outside/card.png', '../outside/card.png']) {
  test(`declaration validation does not reuse malformed discovery candidates: ${rel}`, () => {
    assert.equal(isCardArtifactRel(rel), true)
    assert.equal(isDeclaredCardArtifactRel(rel), false)
  })
}

test('published prefix is removed after normalizing the declared target', () => {
  assert.equal(isDeclaredCardArtifactRel('./ep64/wrapup-r2-receipts/cards.html', { episodePrefix: 'ep64' }), false)
  assert.equal(isDeclaredCardArtifactRel('ep64/x/../sources/card.png', { episodePrefix: 'ep64' }), false)
  assert.equal(isDeclaredCardArtifactRel('./ep64/unknown/card.png', { episodePrefix: 'ep64' }), true)
  assert.equal(isDeclaredCardArtifactRel('ep64/wrapup-r2-receipts/cards.html'), true, 'episode-looking directory is not implicitly a prefix')
})

test('real scope CLI rejects a hidden declared card before no-card N/A', t => {
  const epDir = fixture(t, 'card_source', './ep64/wrapup-r2-receipts/cards.html')
  const tools = path.join(path.dirname(epDir), 'tools')
  fs.cpSync(import.meta.dirname, tools, { recursive: true, filter: file => !file.endsWith('.test.mjs') })
  fs.symlinkSync(path.resolve(import.meta.dirname, '../../node_modules'), path.join(path.dirname(epDir), 'node_modules'))
  const run = spawnSync(process.execPath, [path.join(tools, 'check-card-process.mjs'), 'ep64'], { encoding: 'utf8', timeout: 30000 })
  assert.equal(run.status, 2, run.stdout + run.stderr)
  assert.match(run.stderr, /宣告的公開卡不得藏在來源目錄/u)
  assert.doesNotMatch(run.stdout, /沒有卡面 artifact/u)
  assert.equal(fs.existsSync(path.join(epDir, 'card-process-receipt.json')), false)
})
