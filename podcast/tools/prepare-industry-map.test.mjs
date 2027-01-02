import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { withIndustryMapLock, prepareIndustryMap, dateLabel, sshReader } from './prepare-industry-map.mjs'
import { loadIndustryMapPolicy, parseIndustryMapPolicy } from './lib/industry-map-policy.mjs'

const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const bytes = value => Buffer.from(`${JSON.stringify(value)}\n`)
const releaseId = '20261008-1930-01234567'

function packet(date = '2026-10-08', id = releaseId) {
  return { schema: 'imap.packet/v1', releaseId: id, marketTradeDate: date,
    marketTradeDateLabel: dateLabel(date), evaluationDate: date,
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

function setup(t, value = packet(), modify = () => {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'imap-consumer-test-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const podcastDir = path.join(root, 'podcast')
  fs.mkdirSync(podcastDir)
  const raw = bytes(value)
  const manifest = { schema: 'imap.public-release/v1', releaseId: value.releaseId,
    marketTradeDate: value.marketTradeDate, judgment: value.judgment, rubric: value.rubric,
    coverage: value.coverage, files: { 'packet.json': { bytes: raw.length, sha256: sha(raw) } } }
  const responses = { latest: bytes({ releaseId: value.releaseId, packetSha256: sha(raw),
    marketTradeDate: value.marketTradeDate, status: 'normal', statusReleaseId: value.releaseId }),
  [`release ${value.releaseId}`]: bytes(manifest), [`packet ${value.releaseId}`]: raw,
  status: bytes({ schema: 'imap.status/v1', activeReleaseId: value.releaseId,
    status: 'normal', reasonCode: 'OK', consecutiveFailures: 0 }) }
  modify(responses, manifest)
  const responseDir = path.join(root, 'responses')
  fs.mkdirSync(responseDir)
  for (const [command, body] of Object.entries(responses)) fs.writeFileSync(path.join(responseDir, command), body)
  // Run a real local subprocess reader, preserving stdout as binary bytes.
  const readerPath = path.join(root, 'fake-reader.mjs')
  fs.writeFileSync(readerPath, `#!/usr/bin/env node\nimport fs from 'node:fs';\nimport path from 'node:path';\nconst command=process.argv[2];\nif (!['latest','status',${JSON.stringify(`release ${value.releaseId}`)},${JSON.stringify(`packet ${value.releaseId}`)}].includes(command)) process.exit(64);\nprocess.stdout.write(fs.readFileSync(path.join(${JSON.stringify(responseDir)}, command)));\n`, { mode: 0o700 })
  const calls = []
  const reader = command => { calls.push(command); return spawnSync(readerPath, [command], { encoding: null }) }
  return { root, podcastDir, raw, responses, responseDir, readerPath, reader, calls,
    options: { podcastDir, episode: 'ep63', mode: 'prefetch', expectedDate: '2026-10-08', reader } }
}

test('prefetch pins release, preserves exact bytes and emits actual consumer receipt', t => {
  const env = setup(t)
  const result = prepareIndustryMap(env.options)
  assert.equal(result.plan.action, 'cache-only')
  assert.equal(result.plan.report, 'preview-only')
  assert.equal(result.marketTradeDateLabel, '2026-10-08(Thu)')
  assert.deepEqual(env.calls, ['latest', `release ${releaseId}`, `packet ${releaseId}`, 'status'])
  assert.deepEqual(fs.readFileSync(path.join(env.podcastDir, 'data/industry-map/versions', `${sha(env.raw)}.json`)), env.raw)
  assert.equal(fs.existsSync(path.join(env.podcastDir, 'ep63/cowork/industry-map-packet.json')), false)
  assert.equal(result.physicalRoot, fs.realpathSync(env.root))
  assert.equal(result.host, os.hostname())
  assert.equal(result.plannerSha256, 'b361a7b31a2b82ad307e6cd2391b30853987fc140aa261d4e452c61aca3e0abc')
})

test('CLI uses the local fake reader', t => {
  const env = setup(t)
  const result = spawnSync(process.execPath, [path.join(import.meta.dirname, 'prepare-industry-map.mjs'),
    '--episode', 'ep00-imap-dryrun', '--mode', 'prefetch', '--expected-date', '2026-10-08',
    '--podcast-dir', env.podcastDir, '--reader', env.readerPath], { encoding: 'utf8' })
  assert.equal(result.status, 0, result.stderr)
  assert.equal(JSON.parse(result.stdout).plan.action, 'cache-only')
  const identity = JSON.parse(result.stdout).reader
  assert.equal(identity.kind, 'local')
  assert.equal(identity.path, env.readerPath)
  assert.equal(identity.sha256, sha(fs.readFileSync(env.readerPath)))
})

test('freeze persists raw bytes; consumed episode never fetches or switches editions', t => {
  const env = setup(t)
  const first = prepareIndustryMap({ ...env.options, mode: 'freeze' })
  assert.equal(first.plan.action, 'freeze-new')
  const target = path.join(env.podcastDir, 'ep63/cowork/industry-map-packet.json')
  fs.writeFileSync(path.join(env.podcastDir, 'ep63/cowork/brief.research.json'), '{}\n')
  const before = fs.readFileSync(target)
  const latest = fs.readFileSync(path.join(env.podcastDir, 'data/industry-map/latest.json'))
  const second = prepareIndustryMap({ ...env.options, mode: 'freeze', expectedDate: '2026-10-14',
    reader: () => { throw new Error('must not fetch') } })
  assert.equal(second.plan.reason, 'consumed')
  assert.equal(second.packetSha256, first.packetSha256)
  assert.deepEqual(fs.readFileSync(target), before)
  assert.deepEqual(fs.readFileSync(path.join(env.podcastDir, 'data/industry-map/latest.json')), latest)
})

test('consumed without frozen blocks and does not create a packet', t => {
  const env = setup(t)
  fs.mkdirSync(path.join(env.podcastDir, 'ep63/cowork'), { recursive: true })
  fs.writeFileSync(path.join(env.podcastDir, 'ep63/cowork/brief.research.json'), '{}')
  const result = prepareIndustryMap({ ...env.options, mode: 'freeze' })
  assert.equal(result.plan.reason, 'consumed-without-frozen')
  assert.equal(result.plan.report, 'blocked')
  assert.deepEqual(env.calls, [])
})

test('an existing unconsumed frozen edition cannot be overwritten by another release', t => {
  const env = setup(t)
  prepareIndustryMap({ ...env.options, mode: 'freeze' })
  const target = path.join(env.podcastDir, 'ep63/cowork/industry-map-packet.json')
  const before = fs.readFileSync(target)
  const latest = fs.readFileSync(path.join(env.podcastDir, 'data/industry-map/latest.json'))
  const next = setup(t, packet('2026-10-08', '20261008-1940-87654321'))
  assert.throws(() => prepareIndustryMap({ ...env.options, mode: 'freeze', reader: next.reader }), /IMAP_FROZEN_REVISION_REQUIRED/u)
  assert.deepEqual(fs.readFileSync(target), before)
  assert.deepEqual(fs.readFileSync(path.join(env.podcastDir, 'data/industry-map/latest.json')), latest)
})

test('unconsumed frozen reuse and 401 receipts refer to the actual frozen bytes', t => {
  const env = setup(t)
  const first = prepareIndustryMap({ ...env.options, mode: 'freeze' })
  const reused = prepareIndustryMap({ ...env.options, mode: 'freeze' })
  assert.equal(reused.plan.reason, 'already-frozen')
  assert.equal(reused.packetSha256, first.packetSha256)
  const denied = prepareIndustryMap({ ...env.options, mode: 'freeze',
    reader: () => ({ status: 1, stderr: Buffer.from('401 unauthorized') }) })
  assert.equal(denied.plan.reason, 'fetch-unauthorized')
  assert.equal(denied.packetSha256, first.packetSha256)
  assert.equal(denied.plan.report, 'blocked')
})

test('custom readers cannot write into the repository, including dryrun episodes', t => {
  const env = setup(t)
  assert.throws(() => prepareIndustryMap({ ...env.options, podcastDir: path.join(import.meta.dirname, '..'),
    episode: 'ep00-imap-dryrun' }), /IMAP_LOCAL_READER_REQUIRES_ISOLATED_ROOT/u)
})

test('401 rejection retains prior cache and blocks freeze', t => {
  const env = setup(t)
  prepareIndustryMap(env.options)
  const latest = path.join(env.podcastDir, 'data/industry-map/latest.json')
  const before = fs.readFileSync(latest)
  const denied = path.join(env.root, 'denied-reader')
  fs.writeFileSync(denied, '#!/bin/sh\nprintf "401 unauthorized\\n" >&2\nexit 1\n', { mode: 0o700 })
  const result = prepareIndustryMap({ ...env.options, mode: 'freeze', reader: command => spawnSync(denied, [command]) })
  assert.equal(result.plan.reason, 'fetch-unauthorized')
  assert.equal(result.plan.report, 'blocked')
  assert.deepEqual(fs.readFileSync(latest), before)
})

for (const [name, change, expected] of [
  ['SHA mismatch', r => { const v = JSON.parse(r.latest); v.packetSha256 = 'c'.repeat(64); r.latest = bytes(v) }, 'sha-mismatch'],
  ['status failure', r => { const v = JSON.parse(r.status); v.status = 'stopped'; r.status = bytes(v) }, 'status-failed'],
  ['status release race', r => { const v = JSON.parse(r.status); v.activeReleaseId = '20261008-1940-87654321'; r.status = bytes(v) }, 'status-stale'],
  ['manifest judgment drift', (r, m) => { m.judgment = { ...m.judgment, sha256: 'c'.repeat(64) }; r[`release ${releaseId}`] = bytes(m) }, 'schema-invalid'],
  ['schema malformed', (r, m) => { const p = JSON.parse(r[`packet ${releaseId}`]); p.schema = 'wrong'; const raw = bytes(p);
    r[`packet ${releaseId}`] = raw; m.files['packet.json'] = { bytes: raw.length, sha256: sha(raw) };
    r[`release ${releaseId}`] = bytes(m); const l = JSON.parse(r.latest); l.packetSha256 = sha(raw); r.latest = bytes(l) }, 'schema-invalid'],
]) {
  test(`${name} rejects all packet writes`, t => {
    const env = setup(t, packet(), change)
    const result = prepareIndustryMap(env.options)
    assert.equal(result.plan.reason, expected)
    assert.equal(result.plan.action, 'reject')
    assert.equal(fs.existsSync(path.join(env.podcastDir, 'data/industry-map/latest.json')), false)
    assert.equal(fs.existsSync(path.join(env.podcastDir, 'data/industry-map/versions')), false)
  })
}

test('old trading date rejected with full year and weekday in receipt', t => {
  const env = setup(t, packet('2025-10-08'))
  const result = prepareIndustryMap(env.options)
  assert.equal(result.plan.reason, 'stale-trade-date')
  assert.equal(result.releaseId, null)
  assert.equal(fs.existsSync(path.join(env.podcastDir, 'data/industry-map/versions')), false)
})

test('future date is rejected', t => {
  const env = setup(t, packet('2026-10-14'))
  assert.equal(prepareIndustryMap(env.options).plan.reason, 'future-trade-date')
})

test('coverage and required scenarios cannot be silently omitted', t => {
  const env = setup(t)
  const missing = prepareIndustryMap({ ...env.options, requiredScenarios: [{ code: '1000', id: 'stress' }] })
  assert.equal(missing.plan.reason, 'scenarios-missing')
  const direction = prepareIndustryMap({ ...env.options, requiredDirections: ['9999'] })
  assert.equal(direction.plan.reason, 'coverage-incomplete')
})

test('expected judgment and rubric hashes are verified', t => {
  const env = setup(t)
  assert.equal(prepareIndustryMap({ ...env.options, expectedJudgmentSha256: 'c'.repeat(64) }).plan.reason, 'judgment-mismatch')
  assert.equal(prepareIndustryMap({ ...env.options, expectedRubricSha256: 'c'.repeat(64) }).plan.reason, 'schema-invalid')
})

test('JP-139 產業地圖持鎖時 SIGKILL，下一輪立即完成匯入', t => {
  const env = setup(t)
  const child = spawnSync(process.execPath, ['--input-type=module', '-e', `
    import { withIndustryMapLock } from './prepare-industry-map.mjs'
    withIndustryMapLock(process.argv[1], () => process.kill(process.pid, 'SIGKILL'))
  `, env.podcastDir], { cwd: import.meta.dirname, encoding: 'utf8' })
  assert.equal(child.signal, 'SIGKILL', child.stderr)
  assert.equal(prepareIndustryMap(env.options).plan.action, 'cache-only')
})

test('cache corrupt, lock contention and symlink escape fail closed', t => {
  const env = setup(t)
  prepareIndustryMap(env.options)
  const version = path.join(env.podcastDir, 'data/industry-map/versions', `${sha(env.raw)}.json`)
  fs.writeFileSync(version, 'corrupt')
  assert.throws(() => prepareIndustryMap(env.options), /IMAP_CACHE_CORRUPT/u)
  withIndustryMapLock(env.podcastDir, () => {
    assert.throws(() => prepareIndustryMap(env.options), /IMAP_IMPORT_LOCKED/u)
  })
  const second = setup(t)
  fs.mkdirSync(path.join(second.podcastDir, 'data'))
  fs.symlinkSync(env.root, path.join(second.podcastDir, 'data/industry-map'))
  assert.throws(() => prepareIndustryMap(second.options), /IMAP_SYMLINK_REFUSED/u)
})

test('a consumer appearing during the fetch prevents freezing', t => {
  const env = setup(t)
  const result = prepareIndustryMap({ ...env.options, mode: 'freeze', reader: command => {
    if (command === 'status') {
      fs.mkdirSync(path.join(env.podcastDir, 'ep63/cowork'), { recursive: true })
      fs.writeFileSync(path.join(env.podcastDir, 'ep63/cowork/brief.research.json'), '{}')
    }
    return env.reader(command)
  } })
  assert.equal(result.plan.reason, 'consumed-without-frozen')
  assert.equal(result.plan.writeVersion, false)
})

test('SSH reader pins host identity, disables forwarding and preserves stdout bytes', () => {
  const raw = Buffer.from([0xff, 0x00, 0x0a])
  const result = sshReader('latest', { runner: (command, args, options) => {
    assert.equal(command, 'ssh')
    assert.deepEqual(args.slice(0, 2), ['-F', '/dev/null'])
    assert.ok(args.includes('IdentitiesOnly=yes'))
    assert.ok(args.includes('GlobalKnownHostsFile=/dev/null'))
    assert.ok(args.includes('StrictHostKeyChecking=yes'))
    assert.ok(args.includes('ClearAllForwardings=yes'))
    assert.ok(args.includes('HostKeyAlias=compute.6713727124463636319'))
    assert.equal(args.at(-1), 'latest')
    assert.equal(options.encoding, null)
    return { status: 0, stdout: raw }
  } })
  assert.deepEqual(result.stdout, raw)
  assert.throws(() => dateLabel('2026-02-30'), /IMAP_INVALID_DATE/u)
})

for (const clock of ['15:01', '15:54']) test(`${clock}（台北）無當日合格包：NOT_YET、零寫入`, t => {
  const env = setup(t)
  const result = prepareIndustryMap({ ...env.options, mode: 'freeze', expectedDate: '2026-10-14', now: new Date(`2026-10-14T${clock}:00+08:00`) })
  assert.equal(result.status, 'IMAP_NOT_YET')
  assert.equal(result.retryable, true)
  assert.equal(result.rejectedSameDay, undefined)
  assert.deepEqual(fs.readdirSync(env.podcastDir), [])
})

test('16:00（台北）已出 15:40 合格早版：freeze，不等 full', t => {
  const env = setup(t, packet('2026-10-14', '20261014-1540-01234567'))
  assert.equal(prepareIndustryMap({ ...env.options, mode: 'freeze', expectedDate: '2026-10-14', now: new Date('2026-10-14T16:00:00+08:00') }).plan.action, 'freeze-new')
})

test('15:55 起無包可延後，deferred 未 consumed 也不得晚到換版', t => {
  const env = setup(t)
  assert.equal(prepareIndustryMap({ ...env.options, mode: 'freeze', expectedDate: '2026-10-14', now: new Date('2026-10-14T15:55:00+08:00') }).plan.report, 'blocked')
  assert.equal(prepareIndustryMap({ ...env.options, mode: 'freeze', expectedDate: '2026-10-14', now: new Date('2026-10-14T16:50:00+08:00') }).plan.report, 'blocked')
  const folder = path.join(env.podcastDir, 'ep63/cowork')
  fs.mkdirSync(folder, { recursive: true })
  fs.writeFileSync(path.join(folder, 'industry-map-deferred.json'), '{}')
  const again = prepareIndustryMap({ ...env.options, mode: 'freeze', expectedDate: '2026-10-14', reader: () => assert.fail('deferred 不讀新版') })
  assert.equal(again.plan.reason, 'consumed-without-frozen')
  assert.equal(fs.existsSync(path.join(folder, 'industry-map-packet.json')), false)
})

test('JP-78 政策檔出現舊欄位或未知欄位直接報錯，不可默默忽略', t => {
  assert.equal(loadIndustryMapPolicy().deferAfterTaipei, '15:55')
  for (const field of ['expectedJudgmentSha256', 'expectedRubricSha256']) {
    assert.throws(
      () => parseIndustryMapPolicy({ schema: 'imap.podcast-policy/v1', deferAfterTaipei: '15:55', [field]: 'a'.repeat(64) }),
      new RegExp(`IMAP_POLICY_LEGACY_FIELD_FORBIDDEN:${field}`, 'u'),
    )
  }
  assert.throws(
    () => parseIndustryMapPolicy({ schema: 'imap.podcast-policy/v1', deferAfterTaipei: '15:55', extraField: true }),
    /IMAP_POLICY_UNKNOWN_FIELD:extraField/u,
  )
  const env = setup(t)
  const legacyPolicy = path.join(env.root, 'legacy-policy.json')
  fs.writeFileSync(legacyPolicy, JSON.stringify({
    schema: 'imap.podcast-policy/v1',
    deferAfterTaipei: '15:55',
    expectedJudgmentSha256: 'a'.repeat(64),
  }))
  assert.throws(() => prepareIndustryMap({
    ...env.options,
    mode: 'freeze',
    expectedDate: '2026-10-14',
    now: new Date('2026-10-14T15:30:00+08:00'),
    policyPath: legacyPolicy,
  }), /IMAP_POLICY_LEGACY_FIELD_FORBIDDEN:expectedJudgmentSha256/u)
})
