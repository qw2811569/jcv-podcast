import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { appendClosureBundle, readClosureBundle, validateClosureManifest } from './closure-witness.mjs'
import { confirmedDualMarketClosure, consumeVerifiedClosure } from './market-closure.mjs'

const repo = path.resolve(import.meta.dirname, '../..')
const auditPath = path.join(repo, 'review/system-completion-2026-10-23/cloud/closure-authority-audit.json')
const sha = bytes => createHash('sha256').update(bytes).digest('hex')

function fixture(root) {
  const audit = JSON.parse(fs.readFileSync(auditPath))
  const by = fragment => audit.originals.find(item => item.url.includes(fragment))
  const twse = Buffer.from(by('.pdf').raw_base64, 'base64')
  const tpex = Buffer.from(by('tpex.org.tw').raw_base64, 'base64')
  const twseText = Buffer.from(audit.twse_pdf_extraction.text)
  const tpexText = Buffer.from(JSON.parse(tpex).data.content)
  fs.mkdirSync(path.join(root, 'sources'))
  const annualSource = path.join(repo, 'tools/fixtures/research-mainline/twse-holiday-schedule-2026.json')
  fs.copyFileSync(annualSource, path.join(root, 'sources/annual.json'))
  for (const [name, bytes] of [['twse.pdf', twse], ['twse.txt', twseText], ['tpex.json', tpex], ['tpex.txt', tpexText]]) fs.writeFileSync(path.join(root, 'sources', name), bytes)
  const descriptor = (market, raw, text) => ({
    issuer: market === 'twse' ? 'Taiwan Stock Exchange' : 'Taipei Exchange', market,
    source_type: market === 'twse' ? 'TWSE_CLOSURE_PDF' : 'TPEX_CLOSURE_JSON', affected_date: '2026-10-23', scope: 'FULL_DAY',
    published_at: '2026-10-22T20:10:00+08:00', retrieved_at: '2026-10-23T05:12:45Z',
    url: market === 'twse' ? by('.pdf').url : by('tpex.org.tw').url, id: market === 'twse' ? '8a8216d6a0fa351b01a1638507a10203' : '23117',
    raw_path: `sources/${raw}`, raw_bytes: fs.statSync(path.join(root, 'sources', raw)).size, raw_sha256: sha(fs.readFileSync(path.join(root, 'sources', raw))),
    text_path: `sources/${text}`, text_bytes: fs.statSync(path.join(root, 'sources', text)).size, text_sha256: sha(fs.readFileSync(path.join(root, 'sources', text))),
  })
  const manifest = { schema_version: 'trading-calendar-closure-source-bundle/v2', affected_date: '2026-10-23', full_day: true, annual: { path: 'sources/annual.json', bytes: fs.statSync(path.join(root, 'sources/annual.json')).size, sha256: sha(fs.readFileSync(path.join(root, 'sources/annual.json'))) }, previous_generation: null,
    sources: [descriptor('twse', 'twse.pdf', 'twse.txt'), descriptor('tpex', 'tpex.json', 'tpex.txt')] }
  const bytes = Buffer.from(JSON.stringify(manifest))
  fs.writeFileSync(path.join(root, 'manifest.json'), bytes)
  return { expected: sha(bytes), manifest }
}

function saveManifest(root, manifest) {
  const bytes = Buffer.from(JSON.stringify(manifest))
  fs.writeFileSync(path.join(root, 'manifest.json'), bytes)
  return sha(bytes)
}

test('official audit bytes form a typed dual-market, append-only generation and rerun is a no-op', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'closure-'))
  const { expected } = fixture(root)
  const protectedFiles = ['sources/annual.json', 'sources/twse.pdf', 'sources/twse.txt', 'sources/tpex.json', 'sources/tpex.txt']
    .map(name => ({ name, inode: fs.statSync(path.join(root, name)).ino, sha256: sha(fs.readFileSync(path.join(root, name))) }))
  const checked = validateClosureManifest({ root, manifestPath: 'manifest.json', expectedSha256: expected })
  assert.match(checked.generation, /^[a-f0-9]{64}$/u)
  const first = appendClosureBundle({ root, manifestPath: 'manifest.json', expectedSha256: expected })
  const stat = fs.statSync(path.join(root, first.path))
  assert.equal(first.status, 'WRITTEN')
  const consumed = readClosureBundle({ root, bundlePath: first.path, expectedGeneration: first.generation })
  assert.equal(confirmedDualMarketClosure('2026-10-23', consumed).source_generation, first.generation)
  assert.equal(appendClosureBundle({ root, manifestPath: 'manifest.json', expectedSha256: expected }).status, 'READY')
  assert.equal(fs.statSync(path.join(root, first.path)).ino, stat.ino)
  for (const item of protectedFiles) {
    assert.equal(fs.statSync(path.join(root, item.name)).ino, item.inode)
    assert.equal(sha(fs.readFileSync(path.join(root, item.name))), item.sha256)
  }
  assert.deepEqual(confirmedDualMarketClosure('2026-10-23'), { last_complete_session: '2026-10-22', reason: '薔琵颱風全日休市' })
  assert.equal(confirmedDualMarketClosure('2026-10-16'), null)
  assert.equal(confirmedDualMarketClosure('2026-10-09').last_complete_session, '2026-10-08')
  assert.equal(confirmedDualMarketClosure('2026-09-25').last_complete_session, '2026-09-24')
})

test('verified closure snapshot cannot acquire different claims after readback', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'closure-snapshot-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const { expected } = fixture(root)
  const issued = appendClosureBundle({ root, manifestPath: 'manifest.json', expectedSha256: expected })
  const consumed = readClosureBundle({ root, bundlePath: issued.path, expectedGeneration: issued.generation })
  const original = JSON.stringify(consumed)
  Reflect.set(consumed, 'affected_date', '2026-10-26')
  Reflect.set(consumed, 'full_day', false)
  Reflect.set(consumed.sources, 'length', 0)
  Reflect.deleteProperty(consumed, 'annual')
  Reflect.set(consumed, 'generation', '0'.repeat(64))
  assert.throws(() => confirmedDualMarketClosure('2026-10-26', consumed), /CLOSURE_SOURCE_BUNDLE_INVALID/)
  assert.equal(JSON.stringify(consumed), original)
  assert.equal(confirmedDualMarketClosure('2026-10-23', consumed).source_generation, issued.generation)
  assert.throws(() => confirmedDualMarketClosure('2026-10-23', structuredClone(consumed)), /CLOSURE_SOURCE_BUNDLE_INVALID/)
})

test('wrong hash, issuer, one market, path escape and body contradiction fail closed before output', () => {
  for (const mutate of [
    value => { value.sources[0].issuer = 'news' },
    value => { value.sources.pop() },
    value => { value.sources[0].raw_path = '../escape' },
  ]) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'closure-bad-'))
    const { manifest } = fixture(root); mutate(manifest)
    const bytes = Buffer.from(JSON.stringify(manifest)); fs.writeFileSync(path.join(root, 'manifest.json'), bytes)
    assert.throws(() => appendClosureBundle({ root, manifestPath: 'manifest.json', expectedSha256: sha(bytes) }))
    assert.equal(fs.existsSync(path.join(root, 'data')), false)
  }
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'closure-hash-')); const { expected } = fixture(root)
  assert.throws(() => validateClosureManifest({ root, manifestPath: 'manifest.json', expectedSha256: `${expected.slice(0, 63)}0` }), /MANIFEST_SHA_MISMATCH/)
})

test('two independent CLI processes cannot replace a generation', async () => {
  const relative = `.tmp-closure-${process.pid}`
  const root = path.join(repo, relative); fs.rmSync(root, { recursive: true, force: true }); fs.mkdirSync(root)
  fixture(root)
  const childManifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json')))
  for (const source of childManifest.sources) {
    source.raw_path = `${relative}/${source.raw_path}`
    source.text_path = `${relative}/${source.text_path}`
  }
  childManifest.annual.path = `${relative}/${childManifest.annual.path}`
  const childBytes = Buffer.from(JSON.stringify(childManifest))
  fs.writeFileSync(path.join(root, 'manifest.json'), childBytes)
  const expected = sha(childBytes)
  const cli = path.join(repo, 'tools/prepare-research-mainline-calendar.mjs')
  const run = () => new Promise(resolve => {
    const child = spawn(process.execPath, [cli, '--closure-manifest', `${relative}/manifest.json`, '--expected-sha256', expected, '--bundle-root', `${relative}/bundles`], { cwd: repo })
    let stdout = '', stderr = ''; child.stdout.on('data', b => { stdout += b }); child.stderr.on('data', b => { stderr += b }); child.on('close', code => resolve({ code, stdout, stderr }))
  })
  const results = await Promise.all([run(), run()])
  assert.ok(results.every(item => item.code === 0 || (item.code === 2 && item.stderr.includes('CALENDAR_SOURCE_BUSY'))), JSON.stringify(results))
  assert.equal(fs.readdirSync(path.join(root, 'bundles')).filter(name => name.endsWith('.json')).length, 1)
  fs.rmSync(root, { recursive: true, force: true })
})

test('annual hex alone and independently hashed contradictory text are rejected without output', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'closure-trust-'))
  const { manifest } = fixture(root)
  manifest.annual = undefined
  manifest.annual_sha256 = '0'.repeat(64)
  assert.throws(() => appendClosureBundle({ root, manifestPath: 'manifest.json', expectedSha256: saveManifest(root, manifest) }), /MANIFEST_CONTRACT_INVALID/)
  assert.equal(fs.existsSync(path.join(root, 'data')), false)

  const root2 = fs.mkdtempSync(path.join(os.tmpdir(), 'closure-trust-text-'))
  const fresh = fixture(root2).manifest
  const contradiction = Buffer.from('2026年10月23日照常開市。「10/23全日休市」公告已撤銷，當日正常交易；不得判定休市。')
  for (const source of fresh.sources) {
    fs.writeFileSync(path.join(root2, source.text_path), contradiction)
    source.text_bytes = contradiction.length
    source.text_sha256 = sha(contradiction)
  }
  assert.throws(() => appendClosureBundle({ root: root2, manifestPath: 'manifest.json', expectedSha256: saveManifest(root2, fresh) }), /(?:TWSE_NATIVE_EXTRACTION_MISMATCH|TPEX_RAW_TEXT_MISMATCH)/)
  assert.equal(fs.existsSync(path.join(root2, 'data')), false)
})

test('read freshly revalidates annual/raw/text and adapter rejects thin, direct, or spread-forged objects', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'closure-read-'))
  const { expected } = fixture(root)
  const made = appendClosureBundle({ root, manifestPath: 'manifest.json', expectedSha256: expected })
  const valid = readClosureBundle({ root, bundlePath: made.path, expectedGeneration: made.generation })
  assert.equal(confirmedDualMarketClosure('2026-10-23', valid).source_generation, made.generation)
  assert.throws(() => confirmedDualMarketClosure('2026-10-23', { ...valid }), /CLOSURE_SOURCE_BUNDLE_INVALID/)
  const thin = { schema_version: valid.schema_version, affected_date: valid.affected_date, full_day: true, generation: made.generation, sources: [{ market: 'twse' }, { market: 'tpex' }] }
  assert.throws(() => confirmedDualMarketClosure('2026-10-23', thin), /CLOSURE_SOURCE_BUNDLE_INVALID/)
  fs.appendFileSync(path.join(root, valid.sources[0].raw_path), 'DRIFT')
  assert.throws(() => readClosureBundle({ root, bundlePath: made.path, expectedGeneration: made.generation }), /SOURCE_RAW_HASH_OR_SIZE_MISMATCH/)
  for (const source of valid.sources) for (const key of ['raw_path', 'text_path']) fs.rmSync(path.join(root, source[key]), { force: true })
  assert.throws(() => readClosureBundle({ root, bundlePath: made.path, expectedGeneration: made.generation }), /ENOENT/)
})

test('input and output ancestor symlinks fail before mkdir, lock, temp, or append', () => {
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'closure-links-'))
  const outside = path.join(parent, 'outside'); fs.mkdirSync(outside)
  const inputRoot = path.join(parent, 'input'); fs.mkdirSync(inputRoot)
  const staged = path.join(parent, 'staged'); fs.mkdirSync(staged)
  fixture(staged)
  fs.renameSync(path.join(staged, 'sources'), path.join(outside, 'sources'))
  fs.renameSync(path.join(staged, 'manifest.json'), path.join(inputRoot, 'manifest.json'))
  fs.symlinkSync(path.join(outside, 'sources'), path.join(inputRoot, 'sources'))
  const manifestBytes = fs.readFileSync(path.join(inputRoot, 'manifest.json'))
  assert.throws(() => appendClosureBundle({ root: inputRoot, manifestPath: 'manifest.json', expectedSha256: sha(manifestBytes) }), /PATH_ANCESTOR_SYMLINK/)
  assert.deepEqual(fs.readdirSync(inputRoot).sort(), ['manifest.json', 'sources'])

  const outputRoot = path.join(parent, 'output'); fs.mkdirSync(outputRoot); const { expected } = fixture(outputRoot)
  fs.mkdirSync(path.join(outside, 'bundles')); fs.symlinkSync(path.join(outside, 'bundles'), path.join(outputRoot, 'bundles'))
  assert.throws(() => appendClosureBundle({ root: outputRoot, manifestPath: 'manifest.json', expectedSha256: expected, bundleRoot: 'bundles/generations' }), /PATH_ANCESTOR_SYMLINK/)
  assert.deepEqual(fs.readdirSync(path.join(outside, 'bundles')), [])
  assert.equal(fs.existsSync(path.join(outputRoot, 'bundles.lock')), false)
})

test('C02-S1-fresh consumption accepts real append and no-op while preserving source identity', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'c02-s1-good-')); t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const { expected } = fixture(root)
  const sourceNames = ['sources/annual.json', 'sources/twse.pdf', 'sources/twse.txt', 'sources/tpex.json', 'sources/tpex.txt']
  const before = sourceNames.map(name => [name, fs.statSync(path.join(root, name)).ino, sha(fs.readFileSync(path.join(root, name)))])
  const made = appendClosureBundle({ root, manifestPath: 'manifest.json', expectedSha256: expected })
  const generationInode = fs.statSync(path.join(root, made.path)).ino
  const snapshot = readClosureBundle({ root, bundlePath: made.path, expectedGeneration: made.generation })
  const ref = { root, bundlePath: made.path, expectedGeneration: made.generation }
  assert.equal(confirmedDualMarketClosure('2026-10-23', snapshot).source_generation, made.generation)
  assert.equal(consumeVerifiedClosure('2026-10-23', snapshot, ref).source_generation, made.generation)
  assert.ok(Object.isFrozen(snapshot) && Object.isFrozen(snapshot.annual) && Object.isFrozen(snapshot.sources) && Object.isFrozen(snapshot.sources[0]))
  const unchanged = JSON.stringify(snapshot)
  Reflect.set(snapshot.annual, 'bytes', 0); Reflect.set(snapshot.sources[0], 'market', 'fake'); Reflect.set(snapshot.sources, 'length', 0)
  assert.equal(JSON.stringify(snapshot), unchanged)
  assert.equal(appendClosureBundle({ root, manifestPath: 'manifest.json', expectedSha256: expected }).source_state, 'identical_noop')
  assert.equal(fs.statSync(path.join(root, made.path)).ino, generationInode)
  for (const [name, inode, digest] of before) assert.deepEqual([fs.statSync(path.join(root, name)).ino, sha(fs.readFileSync(path.join(root, name)))], [inode, digest])
})

test('C02-S1-stale brand rejects every source drift and missing source through both APIs', t => {
  const cases = ['annual.json', 'twse.pdf', 'twse.txt', 'tpex.json', 'tpex.txt']
  for (const [index, leaf] of cases.entries()) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), `c02-s1-stale-${index}-`)); t.after(() => fs.rmSync(root, { recursive: true, force: true }))
    const { expected } = fixture(root)
    const made = appendClosureBundle({ root, manifestPath: 'manifest.json', expectedSha256: expected })
    const snapshot = readClosureBundle({ root, bundlePath: made.path, expectedGeneration: made.generation })
    const original = JSON.stringify(snapshot); const target = path.join(root, 'sources', leaf)
    if (index % 2) fs.rmSync(target); else fs.appendFileSync(target, 'DRIFT')
    const ref = { root, bundlePath: made.path, expectedGeneration: made.generation }
    assert.throws(() => confirmedDualMarketClosure('2026-10-23', snapshot), /(?:HASH_OR_SIZE_MISMATCH|ENOENT)/)
    assert.throws(() => consumeVerifiedClosure('2026-10-23', snapshot, ref), /(?:HASH_OR_SIZE_MISMATCH|ENOENT)/)
    assert.equal(JSON.stringify(snapshot), original)
  }
})

test('C02-S1-private provenance rejects foreign root path generation refs and forged snapshots', t => {
  const roots = [0, 1].map(i => fs.mkdtempSync(path.join(os.tmpdir(), `c02-s1-root-${i}-`)))
  t.after(() => roots.forEach(root => fs.rmSync(root, { recursive: true, force: true })))
  const made = roots.map(root => { const { expected } = fixture(root); return appendClosureBundle({ root, manifestPath: 'manifest.json', expectedSha256: expected }) })
  const snapshot = readClosureBundle({ root: roots[0], bundlePath: made[0].path, expectedGeneration: made[0].generation })
  const good = { root: roots[0], bundlePath: made[0].path, expectedGeneration: made[0].generation }
  fs.mkdirSync(path.join(roots[0], 'other')); fs.copyFileSync(path.join(roots[0], made[0].path), path.join(roots[0], 'other', `${made[0].generation}.json`))
  for (const ref of [
    { ...good, root: roots[1] }, { ...good, bundlePath: `other/${made[0].generation}.json` }, { ...good, expectedGeneration: '0'.repeat(64) },
    { root: roots[0], bundlePath: made[0].path }, { ...good, extra: true }, null,
  ]) assert.throws(() => consumeVerifiedClosure('2026-10-23', snapshot, ref), /CLOSURE_EXPECTED_REF_(?:INVALID|MISMATCH)/)
  assert.throws(() => consumeVerifiedClosure('2026-10-23', snapshot), /CLOSURE_EXPECTED_REF_REQUIRED/)
  for (const forged of [{ ...snapshot }, structuredClone(snapshot), { generation: made[0].generation }, JSON.parse(JSON.stringify(snapshot))]) {
    assert.throws(() => confirmedDualMarketClosure('2026-10-23', forged), /CLOSURE_SOURCE_BUNDLE_INVALID/)
    assert.throws(() => consumeVerifiedClosure('2026-10-23', forged, good), /CLOSURE_SOURCE_BUNDLE_INVALID/)
  }
  assert.throws(() => consumeVerifiedClosure('2026-10-22', snapshot, good), /CLOSURE_SOURCE_BUNDLE_INVALID/)
})

test('C02-S1-bundle and path drift fail fresh while legacy static values remain exact', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'c02-s1-bundle-')); t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const { expected } = fixture(root); const made = appendClosureBundle({ root, manifestPath: 'manifest.json', expectedSha256: expected })
  const snapshot = readClosureBundle({ root, bundlePath: made.path, expectedGeneration: made.generation })
  const ref = { root, bundlePath: made.path, expectedGeneration: made.generation }
  fs.appendFileSync(path.join(root, made.path), 'DRIFT')
  assert.throws(() => confirmedDualMarketClosure('2026-10-23', snapshot), /BUNDLE_GENERATION_MISMATCH/)
  assert.throws(() => consumeVerifiedClosure('2026-10-23', snapshot, ref), /BUNDLE_GENERATION_MISMATCH/)
  assert.deepEqual(confirmedDualMarketClosure('2026-09-25'), { last_complete_session: '2026-09-24', reason: '中秋節' })
  assert.deepEqual(confirmedDualMarketClosure('2026-09-28'), { last_complete_session: '2026-09-24', reason: '教師節' })
  assert.deepEqual(confirmedDualMarketClosure('2026-10-09'), { last_complete_session: '2026-10-08', reason: '國慶日補假' })
  assert.deepEqual(confirmedDualMarketClosure('2026-10-23'), { last_complete_session: '2026-10-22', reason: '薔琵颱風全日休市' })
  assert.equal(confirmedDualMarketClosure('2026-10-16'), null)
})

test('C02-S1-replaced source symlink and malformed generation fail closed', t => {
  for (const mode of ['leaf-symlink', 'ancestor-symlink', 'wrong-date', 'missing-market', 'descriptor-disconnect']) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), `c02-s1-replaced-${mode}-`)); t.after(() => fs.rmSync(root, { recursive: true, force: true }))
    const { expected } = fixture(root); const made = appendClosureBundle({ root, manifestPath: 'manifest.json', expectedSha256: expected })
    const snapshot = readClosureBundle({ root, bundlePath: made.path, expectedGeneration: made.generation })
    const ref = { root, bundlePath: made.path, expectedGeneration: made.generation }
    if (mode === 'leaf-symlink') {
      const target = path.join(root, 'sources/twse.pdf'); fs.renameSync(target, `${target}.real`); fs.symlinkSync(`${target}.real`, target)
    } else if (mode === 'ancestor-symlink') {
      const sourceDir = path.join(root, 'sources'); fs.renameSync(sourceDir, `${sourceDir}.real`); fs.symlinkSync(`${sourceDir}.real`, sourceDir)
    } else {
      const generationPath = path.join(root, made.path); const bundle = JSON.parse(fs.readFileSync(generationPath))
      if (mode === 'wrong-date') bundle.affected_date = '2026-10-22'
      if (mode === 'missing-market') bundle.sources.pop()
      if (mode === 'descriptor-disconnect') bundle.sources[0].text_path = bundle.sources[1].text_path
      fs.writeFileSync(generationPath, JSON.stringify(bundle))
    }
    assert.throws(() => confirmedDualMarketClosure('2026-10-23', snapshot), /(?:PATH_ANCESTOR_SYMLINK|SOURCE_NOT_BOUNDED_REGULAR_FILE|BUNDLE_GENERATION_MISMATCH)/)
    assert.throws(() => consumeVerifiedClosure('2026-10-23', snapshot, ref), /(?:PATH_ANCESTOR_SYMLINK|SOURCE_NOT_BOUNDED_REGULAR_FILE|BUNDLE_GENERATION_MISMATCH)/)
  }
})
