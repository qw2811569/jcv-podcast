請按 IMAP 規格 §9 的 Claude 跨模型複審責任，唯讀審查以下完整原件。只回報 PASS/BLOCK 及具體重大問題（檔案/函式/修法），不要修改任何檔，不派其他 agent、不操作環境、不發通知、不連網、不讀其他檔或秘密。這是一份 P3 獨立 worktree 的新 consumer，正式機 reader 僅 latest / packet <releaseId> / release <releaseId> / status。ssh forced command，from=/32，全 forwarding 禁止；reader 無其他 group，sudo 只允許 root-owned helper 無 argv；helper 驗 stdin、固定路徑、不寫資料。planImport Pi 原件 SHA b361a7b31a2b82ad307e6cd2391b30853987fc140aa261d4e452c61aca3e0abc 未改。狀態機 consumed 優先且不換 frozen；不合格 candidate 全拒；prefetch 只 cache；freeze 寫 packet raw bytes。本人已授權此 root 變更与 P3 新分支，未授權接 runtime。67 node 測試+5 reader gate 測試通過，真正式機 prefetch preview-only，8 個拒絕測試通過。檢查會導致讀取秘密、任意 shell／寫入、SHA錯或未驗證資料落地、已消費當集被換版／ready 的重大缺陷。不要重審 packet 數字、行情雙證或 recording-ready；本包不做這些聲明。

## podcast/tools/prepare-industry-map.mjs
```
#!/usr/bin/env node
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { createHash, randomUUID } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'
import Ajv2020 from 'ajv/dist/2020.js'
import { planImport } from './lib/industry-map-import-plan.mjs'

const RELEASE = /^[0-9]{8}-[0-9]{4}-[0-9a-f]{8}$/u
const HASH = /^[0-9a-f]{64}$/u
const schema = JSON.parse(fs.readFileSync(new URL('./schema/packet-v1.schema.json', import.meta.url)))
// The producer's schema constrains inherited types inside allOf/then.
const validate = new Ajv2020({ strict: true, strictTypes: false, allErrors: true }).compile(schema)
const digest = bytes => createHash('sha256').update(bytes).digest('hex')
const jsonBytes = value => Buffer.from(`${JSON.stringify(value, null, 2)}\n`)
const consumedFiles = ['cowork/brief.research.json', 'cowork/brief.writing.json',
  'cowork/staged/research-pack.md', 'cowork/source-freeze.json', 'cowork/industry-map-consumed.json',
  'research.md', 'research-codex.md', 'research-claude.md', 'draft.md']

export function dateLabel(value) {
  if (typeof value !== 'string' || !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/u.test(value)) throw new Error('IMAP_INVALID_DATE')
  const date = new Date(`${value}T00:00:00Z`)
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) throw new Error('IMAP_INVALID_DATE')
  return `${value}(${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][date.getUTCDay()]})`
}

function reference(packet, bytes) {
  return { releaseId: packet.releaseId, packetSha256: digest(bytes), marketTradeDate: packet.marketTradeDate }
}

// Reject symlink components even when they point inside the root. Reads and writes
// remain in this consumer's physical podcast directory.
function contained(root, relative) {
  const target = path.resolve(root, relative)
  if (!target.startsWith(`${root}${path.sep}`)) throw new Error('IMAP_PATH_ESCAPE')
  let current = root
  for (const part of path.relative(root, target).split(path.sep)) {
    current = path.join(current, part)
    if (fs.existsSync(current) || fs.lstatSync(current, { throwIfNoEntry: false })) {
      if (fs.lstatSync(current).isSymbolicLink()) throw new Error('IMAP_SYMLINK_REFUSED')
    }
  }
  return target
}

function read(root, relative) {
  const target = contained(root, relative)
  return fs.existsSync(target) ? fs.readFileSync(target) : null
}

function write(root, relative, bytes, immutable = false) {
  const target = contained(root, relative)
  fs.mkdirSync(path.dirname(target), { recursive: true, mode: 0o700 })
  const temporary = `${target}.${randomUUID()}.tmp`
  fs.writeFileSync(temporary, bytes, { flag: 'wx', mode: 0o600 })
  try {
    if (immutable) {
      try { fs.linkSync(temporary, target) } catch (error) {
        if (error.code !== 'EEXIST' || !fs.readFileSync(target).equals(bytes)) throw new Error('IMAP_IMMUTABLE_CONFLICT')
      }
    } else fs.renameSync(temporary, target)
  } finally { if (fs.existsSync(temporary)) fs.unlinkSync(temporary) }
}

function validPacket(packet) {
  if (!validate(packet)) return false
  try {
    if (packet.marketTradeDateLabel !== dateLabel(packet.marketTradeDate)) return false
    dateLabel(packet.evaluationDate)
    dateLabel(packet.judgment.approvedAt)
    if (packet.baselineRef) dateLabel(packet.baselineRef.marketTradeDate)
    for (const direction of packet.directions) dateLabel(direction.close.date)
    return new Set(packet.directions.map(d => d.directionId)).size === packet.directions.length
      && new Set(packet.directions.map(d => d.representative.code)).size === packet.directions.length
  } catch { return false }
}

function readFrozen(root, episode) {
  const bytes = read(root, `${episode}/cowork/industry-map-packet.json`)
  if (!bytes) return null
  const packet = JSON.parse(bytes)
  if (!validPacket(packet)) throw new Error('IMAP_FROZEN_INVALID')
  return { packet, bytes, ref: reference(packet, bytes) }
}

function isConsumed(root, episode) {
  return consumedFiles.some(name => read(root, `${episode}/${name}`) !== null)
}

export function sshReader(command, { runner = spawnSync } = {}) {
  return runner('ssh', ['-i', path.join(os.homedir(), '.ssh/jcv-imap-reader'),
    '-o', 'BatchMode=yes', '-o', 'IdentitiesOnly=yes', '-o', 'StrictHostKeyChecking=yes',
    '-o', 'ConnectTimeout=10', '-o', 'HostKeyAlias=compute.6713727124463636319',
    '-o', `UserKnownHostsFile=${path.join(os.homedir(), '.ssh/google_compute_known_hosts')}`,
    '-o', 'ClearAllForwardings=yes', 'jcv-imap-reader@34.80.207.76', command],
  { encoding: null, timeout: 20000, maxBuffer: 5 * 1024 * 1024 })
}

function fetch(reader, command) {
  const result = reader(command)
  if (result.error || result.status !== 0) {
    const diagnostic = String(result.stderr || '')
    const reason = result.error?.code === 'ETIMEDOUT' ? 'timeout'
      : /401|Permission denied|unauthorized/iu.test(diagnostic) ? 'unauthorized'
        : /403|IMAP_READER_DENIED|forbidden/iu.test(diagnostic) ? 'forbidden' : 'network'
    throw new Error(reason)
  }
  const bytes = Buffer.from(result.stdout || '')
  if (/^\s*</u.test(bytes.toString('utf8'))) throw new Error('login-html')
  return bytes
}

function parse(bytes) {
  try { return JSON.parse(bytes) } catch { throw new Error('http') }
}

function remoteCandidate(root, reader, { requiredScenarios, requiredDirections, expectedRubricSha256 }) {
  const latest = parse(fetch(reader, 'latest'))
  if (!RELEASE.test(latest.releaseId ?? '') || latest.releaseId.length !== 22
    || !HASH.test(latest.packetSha256 ?? '') || latest.packetSha256.length !== 64) throw new Error('http')
  try { dateLabel(latest.marketTradeDate) } catch { throw new Error('http') }
  // Pin the discovered release. Never fetch release/packet via mutable current.
  const manifest = parse(fetch(reader, `release ${latest.releaseId}`))
  const bytes = fetch(reader, `packet ${latest.releaseId}`)
  const packet = parse(bytes)
  const status = parse(fetch(reader, 'status'))
  const actualSha = digest(bytes)
  const version = read(root, `data/industry-map/versions/${actualSha}.json`)
  if (version && (!version.equals(bytes) || digest(version) !== actualSha)) throw new Error('IMAP_CACHE_CORRUPT')
  const schemaValid = validPacket(packet)
    && manifest.schema === 'imap.public-release/v1'
    && packet.releaseId === latest.releaseId && manifest.releaseId === latest.releaseId
    && packet.marketTradeDate === latest.marketTradeDate && manifest.marketTradeDate === latest.marketTradeDate
    && manifest.files?.['packet.json']?.bytes === bytes.length
    && manifest.judgment?.sha256 === packet.judgment?.sha256
    && manifest.judgment?.bundleId === packet.judgment?.bundleId
    && manifest.judgment?.approvedAt === packet.judgment?.approvedAt
    && manifest.rubric?.sha256 === packet.rubric?.sha256 && manifest.rubric?.version === packet.rubric?.version
    && (!expectedRubricSha256 || packet.rubric?.sha256 === expectedRubricSha256)
    && manifest.coverage?.directions === packet.coverage?.directions
    && manifest.coverage?.repriced === packet.coverage?.repriced
    && JSON.stringify(manifest.coverage?.notRepriced) === JSON.stringify(packet.coverage?.notRepriced)
  const coverageComplete = schemaValid && packet.coverage.directions === 20
    && packet.coverage.repriced === 20 && packet.coverage.notRepriced.length === 0
    && packet.directions.length === 20 && packet.directions.every(d => d.close.date === packet.marketTradeDate)
    && requiredDirections.every(code => packet.directions.some(d => d.representative.code === code))
  const requiredScenariosPresent = schemaValid && requiredScenarios.every(({ code, id }) =>
    packet.directions.some(d => d.representative.code === code && d.scenarios.some(s => s.id === id && s.adopted)))
  const normalizedStatus = status.schema !== 'imap.status/v1' ? 'unknown'
    : status.activeReleaseId !== latest.releaseId || latest.statusReleaseId !== latest.releaseId ? 'stale'
      : status.status === 'normal' && latest.status === 'normal' && status.reasonCode === 'OK'
        && status.consecutiveFailures === 0 ? 'ok'
        : status.status === 'stale' ? 'stale' : status.status === 'stopped' ? 'failed' : 'unknown'
  return { packet, bytes, candidate: { releaseId: latest.releaseId, packetSha256: latest.packetSha256,
    marketTradeDate: latest.marketTradeDate,
    judgmentSha256: HASH.test(packet.judgment?.sha256 ?? '') ? packet.judgment.sha256 : '0'.repeat(64),
    status: normalizedStatus, cached: Boolean(version), checks: {
      shaMatch: actualSha === latest.packetSha256 && actualSha === manifest.files?.['packet.json']?.sha256,
      schemaValid, coverageComplete, requiredScenariosPresent,
    } } }
}

export function prepareIndustryMap({ podcastDir = path.join(import.meta.dirname, '..'), episode, mode,
  expectedDate, expectedJudgmentSha256 = null, expectedRubricSha256 = null,
  requiredScenarios = [], requiredDirections = [], reader = sshReader } = {}) {
  if (!/^ep[0-9]+(?:-imap-dryrun)?$/u.test(episode ?? '')) throw new Error('IMAP_INVALID_EPISODE')
  dateLabel(expectedDate)
  if (!['prefetch', 'freeze'].includes(mode)) throw new Error('IMAP_INVALID_MODE')
  for (const sha of [expectedJudgmentSha256, expectedRubricSha256]) {
    if (sha !== null && (typeof sha !== 'string' || sha.length !== 64 || !HASH.test(sha))) throw new Error('IMAP_INVALID_HASH')
  }
  if (!requiredDirections.every(code => /^[0-9]{4}$/u.test(code))
    || !requiredScenarios.every(s => /^[0-9]{4}$/u.test(s.code) && typeof s.id === 'string' && s.id.length > 0)) {
    throw new Error('IMAP_INVALID_REQUIREMENTS')
  }
  const root = fs.realpathSync(podcastDir)
  const cache = contained(root, 'data/industry-map')
  fs.mkdirSync(cache, { recursive: true, mode: 0o700 })
  const lock = contained(root, 'data/industry-map/.import-lock')
  try { fs.mkdirSync(lock, { mode: 0o700 }) } catch { throw new Error('IMAP_IMPORT_LOCKED') }
  try {
    const frozen = readFrozen(root, episode)
    const localLatest = read(root, 'data/industry-map/latest.json')
    const latest = localLatest ? parse(localLatest) : null
    const episodeState = { id: episode, frozen: frozen?.ref ?? null, consumed: isConsumed(root, episode) }
    let remote = null, fetchError = null
    if (!episodeState.consumed) {
      try { remote = remoteCandidate(root, reader, { requiredScenarios, requiredDirections, expectedRubricSha256 }) }
      catch (error) {
        if (error.message.startsWith('IMAP_')) throw error
        fetchError = ['unauthorized', 'forbidden', 'timeout', 'http', 'login-html', 'network'].includes(error.message)
          ? error.message : 'network'
      }
    }
    // A consumer may have started while the reader was running. Recheck before any writes.
    episodeState.consumed = isConsumed(root, episode)
    const plan = planImport({ mode, episode: episodeState,
      expected: { marketTradeDate: expectedDate, judgmentSha256: expectedJudgmentSha256 },
      latest, candidate: remote?.candidate ?? null, fetchError })
    if (plan.writeVersion) {
      // Pi's consumed repair rule assumes caller-verified bytes. Never bypass I/O checks.
      if (!remote || !Object.values(remote.candidate.checks).every(Boolean)) throw new Error('IMAP_UNVERIFIED_WRITE')
      write(root, `data/industry-map/versions/${remote.candidate.packetSha256}.json`, remote.bytes, true)
    }
    if (plan.updateLatest) write(root, 'data/industry-map/latest.json', jsonBytes(reference(remote.packet, remote.bytes)))
    if (plan.action === 'freeze-new') write(root, `${episode}/cowork/industry-map-packet.json`, remote.bytes)
    const acceptedRemote = ['cache-only', 'freeze-new'].includes(plan.action)
      || (plan.action === 'reuse-frozen' && plan.reason === 'already-frozen')
    const selected = acceptedRemote ? { packet: remote.packet, ref: reference(remote.packet, remote.bytes) } : frozen
    const receipt = { schema: 'imap.consumer-receipt/v1', observedAt: new Date().toISOString(),
      host: os.hostname(), physicalRoot: fs.realpathSync(path.join(root, '..')), podcastRoot: root,
      episode, mode, expectedMarketTradeDate: expectedDate, expectedMarketTradeDateLabel: dateLabel(expectedDate),
      releaseId: selected?.ref.releaseId ?? null, packetSha256: selected?.ref.packetSha256 ?? null,
      marketTradeDate: selected?.ref.marketTradeDate ?? null,
      marketTradeDateLabel: selected ? dateLabel(selected.ref.marketTradeDate) : null,
      judgmentSha256: selected?.packet.judgment.sha256 ?? null, rubricSha256: selected?.packet.rubric.sha256 ?? null,
      candidate: remote ? { ...remote.candidate, marketTradeDateLabel: dateLabel(remote.candidate.marketTradeDate) } : null,
      consumed: episodeState.consumed, plan,
      plannerSha256: digest(fs.readFileSync(new URL('./lib/industry-map-import-plan.mjs', import.meta.url))),
      schemaSha256: digest(fs.readFileSync(new URL('./schema/packet-v1.schema.json', import.meta.url))),
      recordingReadyVerified: false }
    const receiptPath = `data/industry-map/receipts/${episode}-${mode}-${randomUUID()}.json`
    write(root, receiptPath, jsonBytes(receipt), true)
    return { ...receipt, receiptPath }
  } finally { fs.rmdirSync(lock) }
}

function main() {
  const args = process.argv.slice(2), options = {}, scenarios = [], directions = []
  const names = { '--episode': 'episode', '--mode': 'mode', '--expected-date': 'expectedDate',
    '--podcast-dir': 'podcastDir', '--expected-judgment-sha': 'expectedJudgmentSha256',
    '--expected-rubric-sha': 'expectedRubricSha256', '--reader': 'readerPath' }
  while (args.length) {
    const flag = args.shift(), value = args.shift()
    if (!value || value.startsWith('--')) throw new Error('IMAP_INVALID_ARGUMENTS')
    if (flag === '--required-scenario') {
      const separator = value.indexOf(':')
      scenarios.push({ code: value.slice(0, separator), id: value.slice(separator + 1) })
    } else if (flag === '--required-direction') directions.push(value)
    else if (names[flag] && !(names[flag] in options)) options[names[flag]] = value
    else throw new Error('IMAP_INVALID_ARGUMENTS')
  }
  if (options.readerPath) {
    const executable = fs.realpathSync(options.readerPath)
    options.reader = command => spawnSync(executable, [command],
      { encoding: null, timeout: 20000, maxBuffer: 5 * 1024 * 1024 })
    delete options.readerPath
  }
  const result = prepareIndustryMap({ ...options, requiredScenarios: scenarios, requiredDirections: directions })
  console.log(JSON.stringify(result))
  if (!['ready', 'preview-only'].includes(result.plan.report)) process.exitCode = 2
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try { main() } catch (error) {
    console.error(JSON.stringify({ status: 'blocked', error: error.message.startsWith('IMAP_') ? error.message : 'IMAP_IMPORT_FAILED' }))
    process.exitCode = 2
  }
}

```

## podcast/tools/prepare-industry-map.test.mjs
```
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { prepareIndustryMap, dateLabel, sshReader } from './prepare-industry-map.mjs'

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

test('cache corrupt, lock contention and symlink escape fail closed', t => {
  const env = setup(t)
  prepareIndustryMap(env.options)
  const version = path.join(env.podcastDir, 'data/industry-map/versions', `${sha(env.raw)}.json`)
  fs.writeFileSync(version, 'corrupt')
  assert.throws(() => prepareIndustryMap(env.options), /IMAP_CACHE_CORRUPT/u)
  fs.mkdirSync(path.join(env.podcastDir, 'data/industry-map/.import-lock'))
  assert.throws(() => prepareIndustryMap(env.options), /IMAP_IMPORT_LOCKED/u)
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

```

## docs/imap/ops/imap-reader-gate.py
```
#!/usr/bin/python3
"""Root-owned read-only helper. No shell, writes, or caller-provided paths."""
import hashlib
import json
import os
import re
import stat
import sys
from pathlib import Path

SITE = Path('/srv/jcv-imap/site')
RELEASE = re.compile(r'[0-9]{8}-[0-9]{4}-[0-9a-f]{8}', re.ASCII)


def deny():
    sys.stderr.write('IMAP_READER_DENIED\n')
    raise SystemExit(64)


def read_file(path):
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW)
    with os.fdopen(fd, 'rb') as stream:
        info = os.fstat(stream.fileno())
        if not stat.S_ISREG(info.st_mode) or info.st_size > 5 * 1024 * 1024:
            deny()
        return stream.read()


def release_file(release_id, name):
    if not RELEASE.fullmatch(release_id):
        deny()
    folder = SITE / 'releases' / release_id
    if folder.is_symlink() or folder.resolve() != folder or not folder.is_dir():
        deny()
    return read_file(folder / name)


def main():
    if len(sys.argv) != 1:
        deny()
    command = sys.stdin.buffer.readline(129)
    if len(command) > 128 or not command.endswith(b'\n') or sys.stdin.buffer.read(1):
        deny()
    command = command[:-1].decode('ascii')
    if command == 'status':
        output = read_file(SITE / 'status.json')
    elif command == 'latest':
        folder = (SITE / 'current').resolve(strict=True)
        release_id = folder.name
        if not RELEASE.fullmatch(release_id) or folder.parent != SITE / 'releases':
            deny()
        release = json.loads(release_file(release_id, 'release.json'))
        packet = release_file(release_id, 'packet.json')
        sha = hashlib.sha256(packet).hexdigest()
        if release['releaseId'] != release_id or release['files']['packet.json']['sha256'] != sha:
            deny()
        status = json.loads(read_file(SITE / 'status.json'))
        output = (json.dumps({'releaseId': release_id, 'packetSha256': sha,
                             'marketTradeDate': release['marketTradeDate'],
                             'status': status['status'], 'statusReleaseId': status['activeReleaseId']}) + '\n').encode()
    else:
        match = re.fullmatch(r'(packet|release) ([0-9]{8}-[0-9]{4}-[0-9a-f]{8})', command, re.ASCII)
        if not match:
            deny()
        output = release_file(match[2], match[1] + '.json')
    sys.stdout.buffer.write(output)


if __name__ == '__main__':
    try:
        main()
    except (OSError, ValueError, KeyError, TypeError):
        deny()

```

## docs/imap/ops/imap-reader-command
```
#!/bin/sh
set -eu
printf '%s\n' "${SSH_ORIGINAL_COMMAND-}" | /usr/bin/sudo -n /opt/jcv-imap/bin/imap-reader-gate.py

```

## docs/imap/ops/install-reader.py
```
#!/usr/bin/python3
"""Run as root through the explicitly authorized O1 administrative connection."""
import datetime
import hashlib
import json
import os
import pwd
import shutil
import subprocess
from pathlib import Path

stamp = datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%SZ')
backup = Path('/var/backups/jcv-imap-reader') / stamp
backup.mkdir(parents=True, mode=0o700)
paths = ['/opt/jcv-imap/bin/imap-reader-gate.py', '/opt/jcv-imap/bin/imap-reader-command',
         '/etc/ssh/sshd_config.d/91-jcv-imap-reader.conf', '/etc/sudoers.d/jcv-imap-reader',
         '/home/jcv-imap-reader/.ssh/authorized_keys']
previous = []
for name in paths:
    p = Path(name)
    item = {'path': name, 'existed': p.exists()}
    if p.exists():
        dest = backup / p.relative_to('/')
        dest.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(p, dest)
        item['sha256'] = hashlib.sha256(p.read_bytes()).hexdigest()
    previous.append(item)
deploy_paths = ['/opt/jcv-imap/bin/imap-deploy-gate', '/opt/jcv-imap/bin/imap-admin',
                '/home/jcv-imap-deploy/.ssh/authorized_keys', '/etc/sudoers.d/jcv-imap-deploy',
                '/etc/ssh/sshd_config.d/90-jcv-imap-deploy.conf']
deploy_before = {p: hashlib.sha256(Path(p).read_bytes()).hexdigest() for p in deploy_paths}
try:
    pwd.getpwnam('jcv-imap-reader')
    raise RuntimeError('Reader account already exists; review backup before updating')
except KeyError:
    subprocess.run(['useradd', '--system', '--create-home', '--home-dir', '/home/jcv-imap-reader',
                    '--shell', '/bin/sh', 'jcv-imap-reader'], check=True)
home = Path('/home/jcv-imap-reader')
os.chown(home, 0, 0)
os.chmod(home, 0o755)
ssh = home / '.ssh'
ssh.mkdir(mode=0o755)
os.chown(ssh, 0, 0)
for name in ['imap-reader-gate.py', 'imap-reader-command']:
    p = Path('/opt/jcv-imap/bin') / name
    shutil.copyfile(Path('/tmp/jcv-imap-reader-install') / name, p)
    os.chown(p, 0, 0)
    os.chmod(p, 0o755)
pub = Path('/tmp/jcv-imap-reader-install/reader.pub').read_text().strip()
if not pub.startswith('ssh-ed25519 ') or '\n' in pub:
    raise RuntimeError('Invalid public key')
key = ssh / 'authorized_keys'
key.write_text('command="/opt/jcv-imap/bin/imap-reader-command",no-pty,no-port-forwarding,'
               'no-agent-forwarding,no-X11-forwarding,from="34.81.197.227/32" ' + pub + '\n')
os.chown(key, 0, 0)
os.chmod(key, 0o644)
sudo = Path('/etc/sudoers.d/jcv-imap-reader')
sudo.write_text('jcv-imap-reader ALL=(root) NOPASSWD: /opt/jcv-imap/bin/imap-reader-gate.py ""\n')
os.chown(sudo, 0, 0)
os.chmod(sudo, 0o440)
subprocess.run(['visudo', '-cf', str(sudo)], check=True)
config = Path('/etc/ssh/sshd_config.d/91-jcv-imap-reader.conf')
config.write_text('''Match User jcv-imap-reader
    AuthenticationMethods publickey
    PasswordAuthentication no
    KbdInteractiveAuthentication no
    PermitTTY no
    DisableForwarding yes
    PermitTunnel no
    ForceCommand /opt/jcv-imap/bin/imap-reader-command
Match all
''')
os.chown(config, 0, 0)
os.chmod(config, 0o644)
subprocess.run(['/usr/sbin/sshd', '-t'], check=True)
subprocess.run(['systemctl', 'reload', 'ssh'], check=True)
deploy_after = {p: hashlib.sha256(Path(p).read_bytes()).hexdigest() for p in deploy_paths}
if deploy_before != deploy_after:
    raise RuntimeError('Deployment key boundary changed')
receipt = {'status': 'READER_INSTALLED', 'backupRoot': str(backup), 'previous': previous,
           'sourceIp': '34.81.197.227/32', 'account': 'jcv-imap-reader',
           'groups': subprocess.check_output(['id', 'jcv-imap-reader'], text=True).strip(),
           'keyFingerprint': subprocess.check_output(['ssh-keygen', '-lf', '/tmp/jcv-imap-reader-install/reader.pub'], text=True).strip(),
           'installedHashes': {p: hashlib.sha256(Path(p).read_bytes()).hexdigest() for p in paths},
           'deploymentBoundaryUnchanged': deploy_before == deploy_after, 'deploymentBoundaryHashes': deploy_after}
(backup / 'receipt.json').write_text(json.dumps(receipt, indent=2) + '\n')
print(json.dumps(receipt))

```
