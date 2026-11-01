import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { chromium } from 'playwright'
import { renderReceivedCards, readCardReceipt, loadCardBaseline, hashRendererSources } from './render-received-cards.mjs'
import { playwrightLaunchOptions } from './lib/episode-artifacts.mjs'

const kit = new URL('../card-kit/', import.meta.url)
const sha = raw => crypto.createHash('sha256').update(raw).digest('hex')
const example = name => JSON.parse(fs.readFileSync(new URL(name + '.card-data.json', kit)))
function fixture(root, data = example('weekly-taiwan-watch')) {
  const directory = path.join(root, 'received', 'ep998', 'cards', 'r12')
  fs.mkdirSync(directory, { recursive: true })
  fs.writeFileSync(path.join(directory, 'README.md'), '合成模板，禁止發布；PNG 不作收件條件。\n')
  fs.writeFileSync(path.join(directory, 'card-data.json'), JSON.stringify(data))
  const files = ['README.md', 'card-data.json'].map((name, i) => {
    const file = path.join(directory, name), raw = fs.readFileSync(file)
    return { name, driveId: 'synthetic-' + i, path: file, bytes: raw.length, sha256: sha(raw) }
  })
  const receiptPath = path.join(directory, 'receipt.json')
  fs.writeFileSync(receiptPath, JSON.stringify({ schema: 'drive-card-receive/v1', episode: 'ep998', revision: 12, complete: true, files }))
  return receiptPath
}

test('received originals -> existing three card-kit renderers -> PNG/240/overview/ZIP with matching receipts', { timeout: 120000 }, async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'received-card-e2e-'))
  try {
    // Read-only Drive seam is synthetic; the three draft byte fixtures are real EP67 originals.
    const sets = ['weekly-taiwan-watch', 'weekly-event-review', 'friday-carousel'].map(name => ({ ...example(name), episode: 'EP67' }))
    for (const data of sets) for (const [index, card] of (data.cards ?? []).entries()) card.source_labels = [`合成事件 ${index + 1} 第一來源`, `合成事件 ${index + 1} 第二來源，禁止發布`]
    const dataFile = path.join(root, 'synthetic-card-data.json')
    fs.writeFileSync(dataFile, JSON.stringify({ episode: 'EP67', sets }))
    const python = `import importlib.util,json,sys\nfrom pathlib import Path\nspec=importlib.util.spec_from_file_location('helpers',sys.argv[1]);h=importlib.util.module_from_spec(spec);spec.loader.exec_module(h)\nd=h.FakeDrive();d.revision(3);d.add('cards','cards','ep-folder',h.FOLDER);d.add('card-r12','r12','cards',h.FOLDER)\nd.add('card-readme','README.md','card-r12','text/markdown',b'Synthetic fixture only; never publish');d.add('card-data','card-data.json','card-r12','application/json',Path(sys.argv[2]).read_bytes())\nroot=Path(sys.argv[3]);result=h.m.discover('ep67',root/'received',root/'state',d);assert result['selected_revision']==3;print(result['cards']['revisions'][0]['receipt'])`
    const intake = spawnSync('python3', ['-c', python, fileURLToPath(new URL('./discover-drive-deliveries.test.py', import.meta.url)), dataFile, root], { encoding: 'utf8' })
    assert.equal(intake.status, 0, intake.stderr)
    const receiptPath = intake.stdout.trim(), output = path.join(root, 'export')
    const received = readCardReceipt(receiptPath)
    const result = await renderReceivedCards({ receiptPath, outputDir: output })
    assert.equal(result.cards, 12)
    const receipt = JSON.parse(fs.readFileSync(result.receipt))
    assert.equal(receipt.formal, false)
    assert.equal(receipt.scope, 'DEVELOPMENT_REPRODUCTION_ONLY')
    assert.deepEqual(receipt.inputs, received.inputs)
    assert.equal(receipt.source_receipt_sha256, sha(fs.readFileSync(receiptPath)))
    assert.equal(receipt.cover_baselines[0].episode, 'EP66')
    for (const name of ['podcast/tools/lib/strict-number.mjs', 'podcast/tools/lib/biaotai-seat-policy.mjs', 'podcast/card-kit/cover-baselines.json', 'package-lock.json']) {
      const row = receipt.rendererSources.find(row => row.name === name)
      assert.ok(row, `${name} must be hashed through the complete closure`)
      assert.equal(row.sha256, sha(fs.readFileSync(new URL('../../' + name, import.meta.url))))
    }
    for (const row of receipt.files) {
      const raw = fs.readFileSync(path.join(output, row.name))
      assert.equal(sha(raw), row.sha256, row.name)
      assert.equal(raw.length, row.bytes)
    }
    const browser = await chromium.launch(playwrightLaunchOptions(chromium))
    try {
      const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
      await page.goto(pathToFileURL(path.join(output, 'index.html')).href)
      const images = await page.locator('img').evaluateAll(async nodes => {
        await Promise.all(nodes.map(image => image.decode()))
        return nodes.map(image => [image.naturalWidth, image.naturalHeight])
      })
      assert.deepEqual(images, Array.from({ length: 12 }, () => [240, 240]))
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
    } finally { await browser.close() }
    const zipCheck = spawnSync('python3', ['-c', 'import hashlib,json,pathlib,sys,zipfile; root=pathlib.Path(sys.argv[1]); z=zipfile.ZipFile(root/sys.argv[2]); assert z.testzip() is None; batch=json.loads(z.read("batch.json")); assert len(batch["pictures"])==12; [None for row in batch["files"] if hashlib.sha256(z.read(row["name"])).hexdigest()==row["sha256"] or (_ for _ in ()).throw(AssertionError(row["name"]))]; assert z.read("card-data.json")==pathlib.Path(sys.argv[3]).read_bytes()', output, receipt.archive, dataFile], { encoding: 'utf8' })
    assert.equal(zipCheck.status, 0, zipCheck.stderr)
    await assert.rejects(renderReceivedCards({ receiptPath, outputDir: output }), /OUTPUT_ALREADY_EXISTS/u)
  } finally { fs.rmSync(root, { recursive: true, force: true }) }
})

test('renderer receipt hashes the transitive import closure and locks external dependencies', () => {
  const closure = hashRendererSources()
  assert.ok(closure.files.length > 30)
  assert.ok(closure.files.some(row => row.name === 'podcast/tools/lib/disclosure-stock-name.mjs'))
  assert.ok(closure.files.some(row => row.name === 'deploy/check-runtime-closure.py'))
  assert.ok(closure.npm_and_external.includes('playwright'))
  assert.ok(closure.files.some(row => row.name === 'package-lock.json'))
})

test('newest verified cover baseline is data-driven; unverified or corrupt records cannot replace EP66', () => {
  assert.equal(loadCardBaseline('下週族群表態').record.episode, 'EP66')
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'card-baseline-index-'))
  try {
    const baseline = JSON.parse(fs.readFileSync(new URL('friday-cover-ep66.json', kit)))
    const records = [66, 70].map(episode => {
      const file = `ep${episode}.json`, raw = Buffer.from(JSON.stringify({ ...baseline, episode: `EP${episode}` }))
      fs.writeFileSync(path.join(root, file), raw)
      return { episode: `EP${episode}`, series: baseline.series, verified: episode === 66, file, sha256: sha(raw) }
    })
    const indexPath = path.join(root, 'index.json')
    const save = () => fs.writeFileSync(indexPath, JSON.stringify({ schema: 'card-kit-cover-baselines/v1', records }))
    save(); assert.equal(loadCardBaseline(baseline.series, indexPath).record.episode, 'EP66')
    records[1].verified = true
    save(); assert.equal(loadCardBaseline(baseline.series, indexPath).record.episode, 'EP70')
    records[1].sha256 = '0'.repeat(64)
    save(); assert.throws(() => loadCardBaseline(baseline.series, indexPath), /COVER_BASELINE_SHA/u)
    records[1].verified = false; records[0].verified = false
    save(); assert.throws(() => loadCardBaseline(baseline.series, indexPath), /COVER_BASELINE_NOT_VERIFIED/u)
  } finally { fs.rmSync(root, { recursive: true, force: true }) }
})

test('wrong EP, partial receipt, SHA tampering and foreign paths stop before launching browser', async () => {
  for (const fault of ['episode', 'partial', 'sha', 'path', 'duplicate-id']) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'received-card-negative-'))
    try {
      const receiptPath = fixture(root), receipt = JSON.parse(fs.readFileSync(receiptPath))
      if (fault === 'episode') receipt.episode = 'ep67'
      if (fault === 'partial') receipt.complete = false
      if (fault === 'sha') fs.appendFileSync(path.join(path.dirname(receiptPath), 'card-data.json'), ' ')
      if (fault === 'path') receipt.files[0].path = path.join(root, 'foreign.md')
      if (fault === 'duplicate-id') receipt.files[0].driveId = receipt.files[1].driveId
      fs.writeFileSync(receiptPath, JSON.stringify(receipt))
      await assert.rejects(renderReceivedCards({ receiptPath, outputDir: path.join(root, 'export'), launch: () => assert.fail('browser opened') }), /CARD_/u)
      assert.equal(fs.existsSync(path.join(root, 'export')), false)
    } finally { fs.rmSync(root, { recursive: true, force: true }) }
  }
})

test('unsupported card data and missing fixed cover fields cannot create a delivery', async () => {
  const bad = example('friday-carousel'); delete bad.cover.disclaimer
  // Shape observed in the real EP68 original: editorial summary, not renderer data.
  const nativeSummary = { episode: 'EP998', series: [{ name: '每週台股大小事', window: 'summary', cover: {}, cards: [] }] }
  for (const data of [{ episode: 'EP998', series: 'unknown' }, nativeSummary, bad]) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'received-card-schema-'))
    try {
      await assert.rejects(renderReceivedCards({ receiptPath: fixture(root, data), outputDir: path.join(root, 'export'), launch: () => assert.fail('browser opened') }))
      assert.equal(fs.existsSync(path.join(root, 'export')), false)
    } finally { fs.rmSync(root, { recursive: true, force: true }) }
  }
})

test('symlinked originals and output overlapping originals are rejected', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'received-card-paths-'))
  try {
    const receiptPath = fixture(root), directory = path.dirname(receiptPath)
    await assert.rejects(renderReceivedCards({ receiptPath, outputDir: path.join(directory, 'export') }), /OUTPUT_OVERLAPS_ORIGINALS/u)
    const original = path.join(directory, 'card-data.json'), foreign = path.join(root, 'foreign.json')
    fs.renameSync(original, foreign); fs.symlinkSync(foreign, original)
    assert.throws(() => readCardReceipt(receiptPath), /UNSAFE_SYMLINK/u)
    assert.equal(fs.existsSync(path.join(root, 'export')), false)
  } finally { fs.rmSync(root, { recursive: true, force: true }) }
})

test('real browser overflow blocks the entire export and leaves originals untouched', { timeout: 60000 }, async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'received-card-overflow-'))
  try {
    const data = example('weekly-taiwan-watch'); data.cards[0].title = '爆版測試'.repeat(100)
    const receiptPath = fixture(root, data), original = fs.readFileSync(receiptPath)
    await assert.rejects(renderReceivedCards({ receiptPath, outputDir: path.join(root, 'export') }), /CARD_VISUAL_QA_FAILED/u)
    assert.equal(fs.existsSync(path.join(root, 'export')), false)
    assert.deepEqual(fs.readFileSync(receiptPath), original)
    assert.equal(fs.readdirSync(root).some(name => name.startsWith('.received-cards-')), false)
  } finally { fs.rmSync(root, { recursive: true, force: true }) }
})
