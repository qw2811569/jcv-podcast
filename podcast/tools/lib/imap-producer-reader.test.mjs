// JP-24 B: prepare-industry-map reads this host's producer release (read-only) by default.
// Fixtures only: a synthetic producer data root in a temporary directory, never the real one.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { createProducerReader, isProducerReader, IMAP_DATA_ROOT_ENV } from './imap-producer-reader.mjs'
import { prepareIndustryMap, dateLabel } from '../prepare-industry-map.mjs'

const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const bytes = value => Buffer.from(`${JSON.stringify(value)}\n`)
const releaseId = '20261209-1830-0a1b2c3d'
const date = '2026-12-09'

function packet(id = releaseId) {
  return { schema: 'imap.packet/v1', releaseId: id, marketTradeDate: date, marketTradeDateLabel: dateLabel(date), evaluationDate: date,
    judgment: { bundleId: 'synthetic-test', sha256: 'a'.repeat(64), approvedAt: date },
    rubric: { version: 'synthetic', sha256: 'b'.repeat(64) }, baselineRef: null,
    coverage: { directions: 20, repriced: 20, notRepriced: [] },
    directions: Array.from({ length: 20 }, (_, i) => ({ directionId: i + 1,
      direction: `synthetic-${i}`, status: 'scored', representative: { code: String(1000 + i), name: 'synthetic' },
      close: { value: '10', date }, scores: { total: 10, rank: i + 1,
        breakdown: { 轉: 0, 缺: 0, 漲: 0, 財: 10, valuation: 0, catalyst: 0 } },
      seat: 'none', seatExclusions: [], valuation: { method: 'none', quality: null, comparable: false,
        window: null, fairValue: null, upsidePct: null, bandPct: null, valuationScore: 0, thresholds: [] },
      majorGaps: [], factorGaps: [], expiry: { expired: [], epsWindowStale: false },
      headline: 'synthetic fixture', scenarios: [], rankingSensitivity: [], diff: { reasons: [], before: null },
      sources: [], internalSourceCount: 0 })) }
}

function realisticPacket(dateValue = date, id = releaseId, overrides = {}) {
  const bands = [
    { bandPct: -40, price: { display: '166.67', exact: '500/3' }, scoreAbove: -20, scoreAtOrBelow: -16 },
    { bandPct: -30, price: { display: '142.86', exact: '1000/7' }, scoreAbove: -16, scoreAtOrBelow: -12 },
    { bandPct: -20, price: { display: '125.00', exact: '125/1' }, scoreAbove: -12, scoreAtOrBelow: -8 },
    { bandPct: -10, price: { display: '111.11', exact: '1000/9' }, scoreAbove: -8, scoreAtOrBelow: 0 },
    { bandPct: 10, price: { display: '90.91', exact: '1000/11' }, scoreAbove: 0, scoreAtOrBelow: 4 },
    { bandPct: 20, price: { display: '83.33', exact: '250/3' }, scoreAbove: 4, scoreAtOrBelow: 8 },
    { bandPct: 30, price: { display: '76.92', exact: '1000/13' }, scoreAbove: 8, scoreAtOrBelow: 12 },
    { bandPct: 40, price: { display: '71.43', exact: '500/7' }, scoreAbove: 12, scoreAtOrBelow: 16 },
  ]
  const base = {
    schema: 'imap.packet/v1',
    releaseId: id,
    marketTradeDate: dateValue,
    marketTradeDateLabel: dateLabel(dateValue),
    evaluationDate: dateValue,
    judgment: { bundleId: 'synthetic-bundle-2026-12-12-a', sha256: 'd'.repeat(64), approvedAt: '2026-12-11' },
    rubric: { version: 'synthetic-rubric-v2', sha256: 'e'.repeat(64) },
    baselineRef: { releaseId: '20261215-1510-11223344', marketTradeDate: '2026-12-15', judgmentSha256: 'd'.repeat(64), rubricVersion: 'synthetic-rubric-v2' },
    coverage: { directions: 20, repriced: 20, notRepriced: [] },
    directions: Array.from({ length: 20 }, (_, i) => ({
      directionId: i + 1,
      direction: `synthetic-sector-${i}`,
      status: i === 0 ? 'provisional' : i < 15 ? 'scored' : 'initial',
      representative: { code: String(1000 + i), name: `synthetic-co-${i}` },
      close: { value: i === 0 ? '70.5' : '10', date: dateValue },
      scores: { total: 50 - i, rank: i + 1, breakdown: { 轉: 10, 缺: 0, 漲: 0, 財: 10, valuation: i === 0 ? 16 : 0, catalyst: i === 0 ? 14 : 0 } },
      seat: i === 0 ? 'priority' : i < 5 ? 'watch' : 'none',
      seatExclusions: [],
      valuation: i === 0
        ? { method: 'pe', quality: 'research', comparable: true, window: 'synthetic-4q', fairValue: { display: '100.00', exact: '100/1' }, upsidePct: { display: '41.84', exact: '295/7' }, bandPct: 40, valuationScore: 16, thresholds: bands }
        : { method: 'none', quality: null, comparable: false, window: null, fairValue: null, upsidePct: null, bandPct: null, valuationScore: 0, thresholds: [] },
      majorGaps: [],
      factorGaps: i === 0 ? [{ factor: '轉', status: 'outlook', label: 'synthetic outlook', reason: 'synthetic reason' }] : [],
      expiry: { expired: [], epsWindowStale: false },
      headline: `synthetic headline ${i}`,
      scenarios: [],
      rankingSensitivity: i === 0 ? [{ versusCode: '1001', trigger: 'synthetic trigger', hypothetical: false, before: 50, after: 46, versusTotal: 49, result: 'behind' }] : [],
      diff: { reasons: i === 0 ? ['price'] : [], before: i === 0 ? { total: 50, rank: 1, seat: 'priority' } : null },
      sources: i === 0 ? [{ scope: '財', label: 'synthetic filing', url: 'https://example.invalid/source/0' }] : [],
      internalSourceCount: i === 0 ? 2 : 0,
    })),
  }
  return { ...base, ...overrides }
}

// Same layout as tw.jcv.imap.producer's dataRoot: site/current -> releases/<id>, status.json, manifests/<id>.json.
function producer(t, { id = releaseId, status = 'normal', value = null, scope = 'full', releaseOverrides = {} } = {}) {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'jp24-imap-')))
  t.after(() => fs.rmSync(base, { recursive: true, force: true }))
  const dataRoot = path.join(base, 'imap-producer/data')
  const packetValue = value ?? packet(id)
  const raw = bytes(packetValue)
  const files = { 'packet.json': { bytes: raw.length, sha256: sha(raw) } }
  const release = { schema: 'imap.public-release/v1', releaseId: id, marketTradeDate: packetValue.marketTradeDate ?? date, scope,
    judgment: packetValue.judgment, rubric: packetValue.rubric, coverage: packetValue.coverage, files, ...releaseOverrides }
  const releaseDir = path.join(dataRoot, 'site/releases', id)
  fs.mkdirSync(releaseDir, { recursive: true }); fs.mkdirSync(path.join(dataRoot, 'manifests'))
  fs.writeFileSync(path.join(releaseDir, 'packet.json'), raw)
  fs.writeFileSync(path.join(releaseDir, 'release.json'), bytes(release))
  fs.writeFileSync(path.join(dataRoot, 'manifests', `${id}.json`), bytes({ schema: 'imap.internal-manifest/v1', releaseId: id, marketTradeDate: packetValue.marketTradeDate ?? date, scope, files }))
  fs.writeFileSync(path.join(dataRoot, 'site/status.json'), bytes({ schema: 'imap.status/v1', activeReleaseId: id,
    status, reasonCode: status === 'normal' ? 'OK' : 'STALE', consecutiveFailures: 0 }))
  fs.symlinkSync(`releases/${id}`, path.join(dataRoot, 'site/current'))
  // The formal podcast root is a Git checkout (N has .git); the consumer must still work there.
  const formal = path.join(base, 'runtime/jcv-podcast')
  fs.mkdirSync(path.join(formal, '.git'), { recursive: true }); fs.mkdirSync(path.join(formal, 'podcast'))
  return { base, dataRoot, raw, release, podcastDir: path.join(formal, 'podcast'), releaseDir }
}

function snapshot(root) {
  const out = []
  const walk = dir => { for (const name of fs.readdirSync(dir).sort()) {
    const full = path.join(dir, name), stat = fs.lstatSync(full)
    out.push([path.relative(root, full), stat.mode, stat.size, stat.mtimeMs, stat.ino])
    if (stat.isDirectory()) walk(full)
  } }
  walk(root); return JSON.stringify(out)
}

test('latest answers the old SSH reader shape from the producer release; release/packet/status are exact bytes', t => {
  const p = producer(t)
  const reader = createProducerReader({ dataRoot: p.dataRoot })
  assert.ok(isProducerReader(reader))
  const latest = reader('latest')
  assert.equal(latest.status, 0)
  assert.deepEqual(JSON.parse(latest.stdout), { releaseId, packetSha256: sha(p.raw), marketTradeDate: date, status: 'normal', statusReleaseId: releaseId })
  assert.deepEqual(reader(`packet ${releaseId}`).stdout, p.raw)
  assert.deepEqual(reader(`release ${releaseId}`).stdout, fs.readFileSync(path.join(p.releaseDir, 'release.json')))
  assert.deepEqual(reader('status').stdout, fs.readFileSync(path.join(p.dataRoot, 'site/status.json')))
  for (const command of ['packet ../x', 'release 2026', 'manifest ' + releaseId, 'calls', '']) {
    assert.equal(reader(command).status, 1, command)
  }
})

test('default reader freezes into a formal root that has .git; receipt names the producer root; producer files untouched', t => {
  const p = producer(t)
  const before = snapshot(p.dataRoot)
  const previous = process.env[IMAP_DATA_ROOT_ENV]
  process.env[IMAP_DATA_ROOT_ENV] = p.dataRoot
  t.after(() => { if (previous === undefined) delete process.env[IMAP_DATA_ROOT_ENV]; else process.env[IMAP_DATA_ROOT_ENV] = previous })
  const result = prepareIndustryMap({ podcastDir: p.podcastDir, episode: 'ep79', mode: 'freeze', expectedDate: date,
    now: new Date('2026-12-09T09:00:00Z') })
  assert.equal(result.plan.action, 'freeze-new')
  assert.equal(result.plan.report, 'ready')
  assert.equal(result.releaseId, releaseId)
  assert.equal(result.packetSha256, sha(p.raw))
  assert.equal(result.marketTradeDate, date)
  assert.deepEqual(Object.values(result.candidate.checks), [true, true, true, true])
  assert.equal(result.candidate.status, 'ok')
  assert.equal(result.reader.kind, 'producer-local')
  assert.equal(result.reader.dataRoot, p.dataRoot)
  assert.deepEqual(fs.readFileSync(path.join(p.podcastDir, 'ep79/cowork/industry-map-packet.json')), p.raw)
  assert.equal(snapshot(p.dataRoot), before, 'producer data root must stay byte- and inode-identical')
})

test('a stale date is not ready: consumer date check still applies to producer releases', t => {
  const p = producer(t)
  const result = prepareIndustryMap({ podcastDir: p.podcastDir, episode: 'ep79', mode: 'freeze', expectedDate: '2026-12-10',
    reader: createProducerReader({ dataRoot: p.dataRoot }), now: new Date('2026-12-10T05:00:00Z') })
  assert.equal(result.status, 'IMAP_NOT_YET')
  assert.equal(fs.existsSync(path.join(p.podcastDir, 'ep79/cowork/industry-map-packet.json')), false)
})

test('packet bytes that disagree with either manifest never reach the consumer as a candidate', t => {
  for (const fault of ['packet', 'internal']) {
    const p = producer(t)
    if (fault === 'packet') fs.appendFileSync(path.join(p.releaseDir, 'packet.json'), ' ')
    else fs.writeFileSync(path.join(p.dataRoot, 'manifests', `${releaseId}.json`), bytes({ releaseId, marketTradeDate: date, files: { 'packet.json': { bytes: 1, sha256: 'c'.repeat(64) } } }))
    const reader = createProducerReader({ dataRoot: p.dataRoot })
    const latest = reader('latest')
    assert.equal(latest.status, 1, fault)
    assert.equal(String(latest.stderr), 'IMAP_PRODUCER_SHA_MISMATCH')
    const result = prepareIndustryMap({ podcastDir: p.podcastDir, episode: 'ep79', mode: 'freeze', expectedDate: date,
      reader, now: new Date('2026-12-09T05:00:00Z') })
    assert.equal(result.status, 'IMAP_NOT_YET', fault)
  }
})

test('isolation is checked on the producer data root: inside a Git tree or behind a symlink it stops', t => {
  const p = producer(t)
  fs.mkdirSync(path.join(p.base, 'imap-producer/.git'))
  assert.throws(() => prepareIndustryMap({ podcastDir: p.podcastDir, episode: 'ep79', mode: 'freeze', expectedDate: date,
    reader: createProducerReader({ dataRoot: p.dataRoot }), now: new Date('2026-12-09T09:00:00Z') }), /IMAP_PRODUCER_ROOT_NOT_ISOLATED/u)
  const q = producer(t)
  const link = path.join(q.base, 'data-link'); fs.symlinkSync(q.dataRoot, link)
  assert.throws(() => createProducerReader({ dataRoot: link })('latest'), /IMAP_PRODUCER_ROOT_SYMLINK/u)
  const r = producer(t)
  const moved = path.join(r.base, 'elsewhere'); fs.renameSync(r.releaseDir, moved); fs.symlinkSync(moved, r.releaseDir)
  assert.equal(String(createProducerReader({ dataRoot: r.dataRoot })(`packet ${releaseId}`).stderr), 'IMAP_PRODUCER_SYMLINK_REFUSED')
})

test('no producer on this host behaves like an unreachable reader (not-yet, then deferred), never a crash', t => {
  const p = producer(t)
  const reader = createProducerReader({ dataRoot: path.join(p.base, 'missing/data') })
  assert.equal(String(reader('latest').stderr), 'IMAP_PRODUCER_ROOT_UNAVAILABLE')
  const early = prepareIndustryMap({ podcastDir: p.podcastDir, episode: 'ep79', mode: 'freeze', expectedDate: date,
    reader, now: new Date('2026-12-09T05:00:00Z') })
  assert.equal(early.status, 'IMAP_NOT_YET')
  const late = prepareIndustryMap({ podcastDir: p.podcastDir, episode: 'ep79', mode: 'freeze', expectedDate: date,
    reader, now: new Date('2026-12-09T12:00:00Z') })
  assert.equal(late.plan.reason, 'fetch-network')
  assert.notEqual(late.plan.report, 'ready')
})

test('CLI --imap-data-root uses the producer reader; no SSH is attempted by default', t => {
  const p = producer(t)
  const tool = path.join(import.meta.dirname, '..', 'prepare-industry-map.mjs')
  const result = spawnSync(process.execPath, [tool, '--episode', 'ep79', '--mode', 'prefetch', '--expected-date', date,
    '--podcast-dir', p.podcastDir, '--imap-data-root', p.dataRoot], { encoding: 'utf8', env: { ...process.env, PATH: '/nonexistent' } })
  assert.equal(result.status, 0, result.stderr)
  const value = JSON.parse(result.stdout)
  assert.equal(value.plan.action, 'cache-only')
  assert.equal(value.reader.kind, 'producer-local')
  const source = fs.readFileSync(tool, 'utf8')
  assert.match(source, /reader = null, localReaderDetails/u)
  assert.doesNotMatch(source, /reader = sshReader/u)
})

test('JP-78 producer-local freezes newly signed 12/16-shaped packet without policy SHA pins and records both SHAs', t => {
  const tradeDate = '2026-12-16'
  const id = '20261216-1510-0a1b2c3d'
  const value = realisticPacket(tradeDate, id, {
    judgment: { bundleId: 'synthetic-newly-signed', sha256: 'c'.repeat(64), approvedAt: '2026-12-11' },
    rubric: { version: 'synthetic-rubric-new', sha256: 'f'.repeat(64) },
  })
  const p = producer(t, { id, value, scope: 'critical-early', releaseOverrides: { earlyComparison: null, fullMarketTradeDate: '2026-12-15' } })
  const result = prepareIndustryMap({
    podcastDir: p.podcastDir,
    episode: 'ep81',
    mode: 'freeze',
    expectedDate: tradeDate,
    reader: createProducerReader({ dataRoot: p.dataRoot }),
    now: new Date('2026-12-16T15:15:00+08:00'),
  })
  assert.equal(result.plan.report, 'ready')
  assert.equal(result.plan.action, 'freeze-new')
  assert.equal(result.judgmentSha256, 'c'.repeat(64))
  assert.equal(result.rubricSha256, 'f'.repeat(64))
  assert.deepEqual(Object.values(result.candidate.checks), [true, true, true, true])
  assert.equal(result.reader.kind, 'producer-local')
})

test('JP-78 producer-local rejects missing/future approvedAt, empty bundleId, invalid hashes and empty rubric version', t => {
  const tradeDate = '2026-12-16'
  const id = '20261216-1510-0a1b2c3d'
  const cases = [
    ['missing approvedAt', { judgment: { bundleId: 'synthetic-b', sha256: 'c'.repeat(64) } }, 'judgment-not-approved'],
    ['invalid approvedAt date', { judgment: { bundleId: 'synthetic-b', sha256: 'c'.repeat(64), approvedAt: '2026-02-30' } }, 'judgment-not-approved'],
    ['approvedAt after marketTradeDate', { judgment: { bundleId: 'synthetic-b', sha256: 'c'.repeat(64), approvedAt: '2026-12-17' } }, 'judgment-not-approved'],
    ['empty bundleId', { judgment: { bundleId: '   ', sha256: 'c'.repeat(64), approvedAt: '2026-12-11' } }, 'judgment-not-approved'],
    ['invalid judgment sha256', { judgment: { bundleId: 'synthetic-b', sha256: 'bad', approvedAt: '2026-12-11' } }, 'judgment-not-approved'],
    ['empty rubric version', { rubric: { version: '  ', sha256: 'f'.repeat(64) } }, 'rubric-not-approved'],
    ['invalid rubric sha256', { rubric: { version: 'synthetic-r', sha256: 'bad' } }, 'rubric-not-approved'],
  ]
  for (const [label, overrides, expectedReason] of cases) {
    const p = producer(t, { id, value: realisticPacket(tradeDate, id, overrides), scope: 'critical-early' })
    const afterCutoff = prepareIndustryMap({
      podcastDir: p.podcastDir, episode: 'ep81', mode: 'freeze', expectedDate: tradeDate,
      reader: createProducerReader({ dataRoot: p.dataRoot }), now: new Date('2026-12-16T15:55:00+08:00'),
    })
    assert.equal(afterCutoff.plan.action, 'reject', label)
    assert.equal(afterCutoff.plan.report, 'blocked', label)
    assert.equal(afterCutoff.plan.reason, expectedReason, label)
  }
  const pEarly = producer(t, { id, value: realisticPacket(tradeDate, id, { judgment: { bundleId: 'synthetic-b', sha256: 'c'.repeat(64), approvedAt: '2026-12-20' } }), scope: 'critical-early' })
  const beforeCutoff = prepareIndustryMap({
    podcastDir: pEarly.podcastDir, episode: 'ep81', mode: 'freeze', expectedDate: tradeDate,
    reader: createProducerReader({ dataRoot: pEarly.dataRoot }), now: new Date('2026-12-16T15:54:00+08:00'),
  })
  assert.equal(beforeCutoff.status, 'IMAP_NOT_YET')
  assert.equal(beforeCutoff.retryable, true)
  assert.equal(beforeCutoff.rejectedSameDay, true)
  assert.equal(beforeCutoff.rejectionReason, 'judgment-not-approved')
  assert.equal(beforeCutoff.candidateReleaseId, id)
  assert.equal(beforeCutoff.candidateMarketTradeDate, tradeDate)
  assert.deepEqual(fs.readdirSync(pEarly.podcastDir), [])

  const pStale = producer(t)
  const staleBeforeCutoff = prepareIndustryMap({
    podcastDir: pStale.podcastDir, episode: 'ep81', mode: 'freeze', expectedDate: '2026-12-10',
    reader: createProducerReader({ dataRoot: pStale.dataRoot }), now: new Date('2026-12-10T15:54:00+08:00'),
  })
  assert.equal(staleBeforeCutoff.status, 'IMAP_NOT_YET')
  assert.equal(staleBeforeCutoff.rejectedSameDay, undefined)

  const pExplicit = producer(t, { id, value: realisticPacket(tradeDate, id), scope: 'critical-early' })
  assert.equal(prepareIndustryMap({
    podcastDir: pExplicit.podcastDir, episode: 'ep81', mode: 'freeze', expectedDate: tradeDate,
    expectedJudgmentSha256: '1'.repeat(64),
    reader: createProducerReader({ dataRoot: pExplicit.dataRoot }), now: new Date('2026-12-16T15:55:00+08:00'),
  }).plan.reason, 'judgment-mismatch')
  assert.equal(prepareIndustryMap({
    podcastDir: pExplicit.podcastDir, episode: 'ep81', mode: 'freeze', expectedDate: tradeDate,
    expectedRubricSha256: '2'.repeat(64),
    reader: createProducerReader({ dataRoot: pExplicit.dataRoot }), now: new Date('2026-12-16T15:55:00+08:00'),
  }).plan.reason, 'schema-invalid')
})
