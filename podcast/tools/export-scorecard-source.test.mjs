import test from 'node:test'
import { spawnSync } from 'node:child_process'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { exportScorecardSource, verifyScorecardSource } from './export-scorecard-source.mjs'

const sha = bytes => createHash('sha256').update(bytes).digest('hex')

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'p3-scorecard-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const podcastDir = path.join(root, 'podcast')
  const epDir = path.join(podcastDir, 'ep70')
  const cardDir = path.join(epDir, '下週族群風向')
  fs.mkdirSync(cardDir, { recursive: true })
  const write = (relative, value) => {
    const target = path.join(podcastDir, relative)
    fs.mkdirSync(path.dirname(target), { recursive: true })
    fs.writeFileSync(target, Buffer.isBuffer(value) || typeof value === 'string' ? value : JSON.stringify(value))
    return target
  }
  write('episode-registry.json', { active_episode: 'ep70', episodes: { ep70: { air_date: '2026-11-06', slot_type: 'fri', status: 'in_production' } } })
  const card = write('ep70/下週族群風向/card.html', '<html data-episode="EP70">下週排序</html>')
  const calls = [
    { call_id: 'EP70-2330', code: '2330', name: '台積電', scored: true, source_status: '新訊號', slot: '值得埋伏', quadrant: 1 },
    { call_id: 'EP70-5347', code: '5347', name: '世界', scored: true, source_status: '續用', slot: '觀察', quadrant: 2 },
  ]
  write('ep70/published-calls.json', { episode: 'EP70', issued_at: '2026-11-06T17:00:00+08:00', published_at: null,
    card_source: 'ep70/下週族群風向/card.html', card_html_sha256: sha(fs.readFileSync(card)),
    forecast_role_policy: 'quadrants-v2', window: { start: '2026-11-09', end: '2026-11-13' }, calls })
  write('ep70/frozen-calls.json', { episode: 'EP70', status: 'FROZEN', calls: calls.map(c => ({ call_id: c.call_id, code: c.code, window: { start: '2026-11-09', end: '2026-11-13' } })) })
  write('ep70/forecast-contracts.json', { episode: 'EP70', parent_population: 'published-calls.json', window: { start: '2026-11-09', end: '2026-11-13' }, contracts: calls.map(c => ({ call_id: c.call_id })) })
  write('ep70/biaotai-scan.json', { episode: 'EP70', evidence: [{ stock_id: '2330', market: '上市' }, { stock_id: '5347', market: '上櫃' }] })
  const zip = write('ep70/cards.zip', Buffer.from('UEsDBBQAAAgAALamXl3TyEZICwAAAAsAAAAbAAAA5LiL6YCx5peP576k6aKo5ZCRL2NhcmQucG5nUE5HIGZpeHR1cmVQSwECFAMUAAAIAAC2pl5d08hGSAsAAAALAAAAGwAAAAAAAAAAAAAAgAEAAAAA5LiL6YCx5peP576k6aKo5ZCRL2NhcmQucG5nUEsFBgAAAAABAAEASQAAAEQAAAAAAA==', 'base64'))
  return { root, podcastDir, zip, out: path.join(root, 'package'), write }
}

test('frozen roster becomes a source package with exact symbols, markets, window and source hashes', t => {
  const f = fixture(t)
  const result = exportScorecardSource({ podcastDir: f.podcastDir, episodeArg: 'ep70', zipPath: f.zip, out: f.out })
  assert.equal(result.status, 'EXPORTED')
  const manifest = JSON.parse(fs.readFileSync(path.join(f.out, 'scorecard-source.json')))
  assert.equal(manifest.episode, 'EP70')
  assert.deepEqual(manifest.forecast_window, { start: '2026-11-09', end: '2026-11-13' })
  assert.equal(Object.hasOwn(manifest, 'calls'), false)
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(f.out, 'sources/ep70/published-calls.json'))).calls.map(c => c.code), ['2330', '5347'])
  assert.equal(manifest.source_zip.sha256, sha(fs.readFileSync(f.zip)))
  assert.equal(manifest.publication_state, 'UNPROVEN')
  assert.equal(manifest.rest_day_baseline, '2026-11-06')
  assert.ok(manifest.files.every(row => sha(fs.readFileSync(path.join(f.out, row.package_path))) === row.sha256))
})

test('missing canonical roster and changed card bytes stop before any package exists', t => {
  const f = fixture(t)
  fs.rmSync(path.join(f.podcastDir, 'ep70/published-calls.json'))
  assert.throws(() => exportScorecardSource({ podcastDir: f.podcastDir, episodeArg: 'ep70', zipPath: f.zip, out: f.out }), /MISSING_CANONICAL/)
  assert.equal(fs.existsSync(f.out), false)
  f.write('ep70/published-calls.json', { episode: 'EP70' })
  assert.throws(() => exportScorecardSource({ podcastDir: f.podcastDir, episodeArg: 'ep70', zipPath: f.zip, out: f.out }))
  assert.equal(fs.existsSync(f.out), false)
})

test('formal consumer sees exact install list and refuses a tampered or conflicting package', t => {
  const f = fixture(t)
  exportScorecardSource({ podcastDir: f.podcastDir, episodeArg: 'ep70', zipPath: f.zip, out: f.out })
  const formal = path.join(f.root, 'formal-podcast')
  fs.mkdirSync(formal)
  const first = verifyScorecardSource({ packageDir: f.out, formalPodcastDir: formal })
  assert.equal(first.status, 'VERIFIED_FOR_CONTROLLED_INSTALL')
  assert.deepEqual(first.to_install.sort(), ['ep70/biaotai-scan.json', 'ep70/frozen-calls.json', 'ep70/forecast-contracts.json', 'ep70/published-calls.json', 'ep70/下週族群風向/card.html'].sort())
  const target = path.join(formal, 'ep70/published-calls.json')
  fs.mkdirSync(path.dirname(target), { recursive: true })
  fs.writeFileSync(target, 'conflict')
  assert.throws(() => verifyScorecardSource({ packageDir: f.out, formalPodcastDir: formal }), /FORMAL_SOURCE_CONFLICT/u)
  fs.rmSync(target)
  fs.writeFileSync(path.join(f.out, 'sources/ep70/frozen-calls.json'), 'tampered')
  assert.throws(() => verifyScorecardSource({ packageDir: f.out, formalPodcastDir: formal }), /PACKAGE_SHA_DRIFT/u)
})

test('formal consumer rejects a shadow roster, altered install scope and rest-day baseline declarations', t => {
  const f = fixture(t)
  exportScorecardSource({ podcastDir: f.podcastDir, episodeArg: 'ep70', zipPath: f.zip, out: f.out })
  const formal = path.join(f.root, 'formal-podcast')
  fs.mkdirSync(formal)
  const manifestPath = path.join(f.out, 'scorecard-source.json')
  const original = JSON.parse(fs.readFileSync(manifestPath))
  for (const change of [
    m => { m.calls = [{ call_id: 'FORGED' }] },
    m => { m.files.find(row => row.source_path.endsWith('biaotai-scan.json')).install = false },
    m => { m.files.find(row => row.source_path.endsWith('card-package.zip')).install = true },
    m => { m.rest_day_baseline = '2026-10-23' },
  ]) {
    const altered = structuredClone(original)
    change(altered)
    fs.writeFileSync(manifestPath, JSON.stringify(altered))
    assert.throws(() => verifyScorecardSource({ packageDir: f.out, formalPodcastDir: formal }))
  }
})

test('formal consumer rejects a redirected target and a forged registry or publication claim', t => {
  const f = fixture(t)
  exportScorecardSource({ podcastDir: f.podcastDir, episodeArg: 'ep70', zipPath: f.zip, out: f.out })
  const formal = path.join(f.root, 'formal-podcast')
  const elsewhere = path.join(f.root, 'elsewhere')
  fs.mkdirSync(formal)
  fs.mkdirSync(elsewhere)
  fs.symlinkSync(elsewhere, path.join(formal, 'ep70'))
  assert.throws(() => verifyScorecardSource({ packageDir: f.out, formalPodcastDir: formal }), /FORMAL_SOURCE_ESCAPE/u)
  fs.rmSync(path.join(formal, 'ep70'))
  const manifestPath = path.join(f.out, 'scorecard-source.json')
  const manifest = JSON.parse(fs.readFileSync(manifestPath))
  manifest.publication_state = 'DECLARED_UNVERIFIED'
  fs.writeFileSync(manifestPath, JSON.stringify(manifest))
  assert.throws(() => verifyScorecardSource({ packageDir: f.out, formalPodcastDir: formal }), /PACKAGE_PUBLICATION_MISMATCH/u)
  manifest.publication_state = 'UNPROVEN'
  fs.writeFileSync(manifestPath, JSON.stringify(manifest))
  const registryPath = path.join(f.out, 'sources/episode-registry.json')
  const registry = JSON.parse(fs.readFileSync(registryPath))
  registry.episodes.ep70.air_date = '2026-10-30'
  fs.writeFileSync(registryPath, JSON.stringify(registry))
  manifest.files.find(row => row.source_path === 'episode-registry.json').sha256 = sha(fs.readFileSync(registryPath))
  manifest.files.find(row => row.source_path === 'episode-registry.json').bytes = fs.statSync(registryPath).size
  fs.writeFileSync(manifestPath, JSON.stringify(manifest))
  assert.throws(() => verifyScorecardSource({ packageDir: f.out, formalPodcastDir: formal }), /PACKAGE_REGISTRY_MISMATCH/u)
})

test('empty ZIP cannot impersonate a card package even when the canonical files exist', t => {
  const f = fixture(t)
  fs.writeFileSync(f.zip, Buffer.from('UEsFBgAAAAAAAAAAAAAAAAAAAAAAAA==', 'base64'))
  assert.throws(() => exportScorecardSource({ podcastDir: f.podcastDir, episodeArg: 'ep70', zipPath: f.zip, out: f.out }), /CARD_ZIP_INVALID/u)
  assert.equal(fs.existsSync(f.out), false)
})

test('2026-10-23(Fri) closure keeps 2026-10-22(Thu) as the declared last complete session', t => {
  const f = fixture(t)
  const read = relative => JSON.parse(fs.readFileSync(path.join(f.podcastDir, relative)))
  const registry = read('episode-registry.json')
  registry.episodes.ep70.air_date = '2026-10-23'
  f.write('episode-registry.json', registry)
  for (const name of ['published-calls.json', 'frozen-calls.json', 'forecast-contracts.json']) {
    const relative = `ep70/${name}`
    const value = read(relative)
    if (value.window) value.window = { start: '2026-10-26', end: '2026-10-30' }
    if (name === 'frozen-calls.json') for (const call of value.calls) call.window = { start: '2026-10-26', end: '2026-10-30' }
    f.write(relative, value)
  }
  exportScorecardSource({ podcastDir: f.podcastDir, episodeArg: 'ep70', zipPath: f.zip, out: f.out })
  const manifest = JSON.parse(fs.readFileSync(path.join(f.out, 'scorecard-source.json')))
  assert.equal(manifest.air_date_label, '2026-10-23(Fri)')
  assert.equal(manifest.rest_day_baseline_label, '2026-10-22(Thu)')
})

test('G13 指定集不受 registry 列順序影響，錯誤集型必拒', t => {
  for (const reverse of [false, true]) {
    const f = fixture(t)
    const rows = [['ep70', { air_date: '2026-11-06', slot_type: 'fri', status: 'in_production' }],
      ['ep69', { air_date: '2026-11-06', slot_type: 'fri', status: 'published' }]]
    f.write('episode-registry.json', { episodes: Object.fromEntries(reverse ? rows.reverse() : rows) })
    exportScorecardSource({ podcastDir: f.podcastDir, episodeArg: 'ep70', zipPath: f.zip, out: f.out })
    const manifest = JSON.parse(fs.readFileSync(path.join(f.out, 'scorecard-source.json')))
    assert.equal(manifest.episode, 'EP70')
    const bad = fixture(t)
    bad.write('episode-registry.json', { episodes: { ep70: { air_date: '2026-11-06', slot_type: 'wed', status: 'in_production' } } })
    assert.throws(() => exportScorecardSource({ podcastDir: bad.podcastDir, episodeArg: 'ep70', zipPath: bad.zip, out: bad.out }), /FRIDAY_REGISTRY_REQUIRED/u)
  }
})

test('G13 ZIP 驗證只需既有 Python：無 unzip 仍驗真 CRC 與路徑，缺 Python 必拒', t => {
  const f = fixture(t)
  const python = spawnSync('python3', ['-c', 'import sys; print(sys.executable)'], { encoding: 'utf8' })
  assert.equal(python.status, 0, python.stderr)
  const bin = path.join(f.root, 'bin')
  fs.mkdirSync(bin)
  fs.symlinkSync(python.stdout.trim(), path.join(bin, 'python3'))
  const previous = process.env.PATH
  try {
    process.env.PATH = bin
    exportScorecardSource({ podcastDir: f.podcastDir, episodeArg: 'ep70', zipPath: f.zip, out: f.out })
    const corrupted = fs.readFileSync(f.zip)
    const offset = corrupted.indexOf(Buffer.from('PNG fixture'))
    assert.ok(offset > 0)
    corrupted[offset] ^= 1
    fs.writeFileSync(f.zip, corrupted)
    const exportAgain = () => exportScorecardSource({ podcastDir: f.podcastDir, episodeArg: 'ep70', zipPath: f.zip, out: path.join(f.root, 'negative-package') })
    assert.throws(exportAgain, /CARD_ZIP_INVALID/u)
    for (const name of ['../card.png', '/card.png', 'dir\\card.png', 'dir/../card.png', 'only.txt']) {
      const made = spawnSync('python3', ['-c', 'import sys,zipfile; z=zipfile.ZipFile(sys.argv[1],"w"); z.writestr(sys.argv[2],b"fixture"); z.close()', f.zip, name], { encoding: 'utf8' })
      assert.equal(made.status, 0, made.stderr)
      assert.throws(exportAgain, /CARD_ZIP_INVALID/u, name)
    }
    const duplicate = spawnSync('python3', ['-c', 'import sys,zipfile; z=zipfile.ZipFile(sys.argv[1],"w"); z.writestr("card.png",b"G13_FIRST_ENTRY"); z.writestr("card.png",b"last"); z.close()', f.zip], { encoding: 'utf8' })
    assert.equal(duplicate.status, 0, duplicate.stderr)
    const duplicateBytes = fs.readFileSync(f.zip)
    const firstEntry = duplicateBytes.indexOf(Buffer.from('G13_FIRST_ENTRY'))
    assert.ok(firstEntry > 0)
    duplicateBytes[firstEntry] ^= 1
    fs.writeFileSync(f.zip, duplicateBytes)
    assert.throws(exportAgain, /CARD_ZIP_INVALID/u, '後一同名 entry 不可藏掉前一 entry 的壞 CRC')
    const made = spawnSync('python3', ['-c', 'import sys,zipfile; z=zipfile.ZipFile(sys.argv[1],"w"); z.writestr("card.png",b"fixture"); z.close()', f.zip], { encoding: 'utf8' })
    assert.equal(made.status, 0, made.stderr)
    process.env.PATH = path.join(f.root, 'no-executables')
    assert.throws(exportAgain, /CARD_ZIP_INVALID/u)
    assert.equal(fs.existsSync(path.join(f.root, 'negative-package')), false)
  } finally {
    if (previous === undefined) delete process.env.PATH
    else process.env.PATH = previous
  }
})
