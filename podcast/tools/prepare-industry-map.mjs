#!/usr/bin/env node
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { createHash, randomUUID } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'
import Ajv2020 from 'ajv/dist/2020.js'
import { openRuntimeFlock } from './lib/runtime-flock.mjs'
import { planImport } from './lib/industry-map-import-plan.mjs'
import { loadIndustryMapPolicy } from './lib/industry-map-policy.mjs'
import { createProducerReader, isProducerReader } from './lib/imap-producer-reader.mjs'
export { createProducerReader }

const RELEASE = /^[0-9]{8}-[0-9]{4}-[0-9a-f]{8}$/u
const HASH = /^[0-9a-f]{64}$/u
const schema = JSON.parse(fs.readFileSync(new URL('./schema/packet-v1.schema.json', import.meta.url)))
// The producer's schema constrains inherited types inside allOf/then.
const validate = new Ajv2020({ strict: true, strictTypes: false, allErrors: true }).compile(schema)
const digest = bytes => createHash('sha256').update(bytes).digest('hex')
const jsonBytes = value => Buffer.from(`${JSON.stringify(value, null, 2)}\n`)
const consumedFiles = ['cowork/industry-map-deferred.json', 'cowork/brief.research.json', 'cowork/brief.writing.json',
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
export function contained(root, relative) {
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

export function read(root, relative) {
  const target = contained(root, relative)
  return fs.existsSync(target) ? fs.readFileSync(target) : null
}

export function write(root, relative, bytes, immutable = false) {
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

export function validPacket(packet) {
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

function validIsoDate(value) {
  try {
    dateLabel(value)
    return true
  } catch { return false }
}

function validPacketWithoutApprovalDate(packet) {
  try {
    if (packet.marketTradeDateLabel !== dateLabel(packet.marketTradeDate)) return false
    dateLabel(packet.evaluationDate)
    if (packet.baselineRef) dateLabel(packet.baselineRef.marketTradeDate)
    for (const direction of packet.directions) dateLabel(direction.close.date)
    return new Set(packet.directions.map(d => d.directionId)).size === packet.directions.length
      && new Set(packet.directions.map(d => d.representative.code)).size === packet.directions.length
  } catch { return false }
}

function onlyApprovalSchemaErrors(errors) {
  return Array.isArray(errors) && errors.length > 0 && errors.every(err => {
    const p = err?.instancePath ?? ''
    if (p === '/judgment' || p.startsWith('/judgment/') || p === '/rubric' || p.startsWith('/rubric/')) return true
    return p === '' && err?.keyword === 'required'
      && (err.params?.missingProperty === 'judgment' || err.params?.missingProperty === 'rubric')
  })
}

function producerApprovalFailure(packet, { expectedJudgmentSha256, expectedRubricSha256 }) {
  if (expectedJudgmentSha256 === null) {
    const j = packet?.judgment
    const ok = Boolean(j) && typeof j === 'object' && !Array.isArray(j)
      && typeof j.sha256 === 'string' && j.sha256.length === 64 && HASH.test(j.sha256)
      && typeof j.bundleId === 'string' && j.bundleId.trim().length > 0
      && validIsoDate(j.approvedAt)
      && (!validIsoDate(packet?.marketTradeDate) || j.approvedAt <= packet.marketTradeDate)
    if (!ok) return 'judgment-not-approved'
  }
  if (expectedRubricSha256 === null) {
    const r = packet?.rubric
    const ok = Boolean(r) && typeof r === 'object' && !Array.isArray(r)
      && typeof r.sha256 === 'string' && r.sha256.length === 64 && HASH.test(r.sha256)
      && typeof r.version === 'string' && r.version.trim().length > 0
    if (!ok) return 'rubric-not-approved'
  }
  return null
}

function applyProducerApproval(plan, remote, { mode, expectedDate, frozen }) {
  if (!remote?.approvalFailure) return plan
  const rejectPlan = reason => ({
    action: 'reject',
    freeze: frozen,
    writeVersion: false,
    updateLatest: false,
    report: mode === 'prefetch' ? 'delayed' : 'blocked',
    reason,
  })
  if (plan.action === 'reject') {
    if (plan.reason === 'schema-invalid' && remote.schemaFailedOnlyOnApproval) {
      if (remote.candidate.marketTradeDate > expectedDate) return rejectPlan('future-trade-date')
      if (remote.candidate.marketTradeDate < expectedDate) return rejectPlan('stale-trade-date')
      return rejectPlan(remote.approvalFailure)
    }
    if (['coverage-incomplete', 'scenarios-missing'].includes(plan.reason)) {
      return rejectPlan(remote.approvalFailure)
    }
    return plan
  }
  if (plan.action === 'keep-previous' || plan.reason === 'consumed' || plan.reason === 'repair-frozen-version') {
    return plan
  }
  return rejectPlan(remote.approvalFailure)
}

function isSameDayRejection({ expectedDate, plan, candidate }) {
  return Boolean(
    candidate
    && candidate.marketTradeDate === expectedDate
    && plan?.action === 'reject'
    && typeof plan.reason === 'string'
    && plan.reason.length > 0
    && !['stale-trade-date', 'future-trade-date', 'no-candidate'].includes(plan.reason)
    && !plan.reason.startsWith('fetch-')
  )
}

function notYetResult({ expectedDate, plan, candidate }) {
  const rejectedSameDay = isSameDayRejection({ expectedDate, plan, candidate })
  return {
    status: 'IMAP_NOT_YET',
    retryable: true,
    expectedMarketTradeDate: expectedDate,
    expectedMarketTradeDateLabel: dateLabel(expectedDate),
    retryAfter: 'next-post-close-or-author-tick',
    ...(rejectedSameDay ? {
      rejectedSameDay: true,
      rejectionReason: plan.reason,
      candidateReleaseId: candidate.releaseId,
      candidateMarketTradeDate: candidate.marketTradeDate,
    } : {}),
    plan: { ...plan, report: 'not-yet' },
  }
}


// Importer and brief consumer serialize through the same lock; never steal it.
export function withIndustryMapLock(podcastDir, action) {
  const root = fs.realpathSync(podcastDir)
  const cache = contained(root, 'data/industry-map')
  fs.mkdirSync(cache, { recursive: true, mode: 0o700 })
  const lock = openRuntimeFlock(contained(root, 'data/industry-map/.import.flock'))
  if ('busy' in lock) throw new Error('IMAP_IMPORT_LOCKED')
  try { return action(root) } finally { lock.release() }
}

export function protectEpisode(root, episode, mode) {
  if (mode !== 'freeze') return
  for (const relative of ['recording-binding.json', 'cowork/recording-completed.json']) {
    if (fs.lstatSync(contained(root, `${episode}/${relative}`), { throwIfNoEntry: false })) throw new Error('IMAP_RECORDED_PROTECTED')
  }
  const registry = read(root, 'episode-registry.json')
  if (registry && ['recorded', 'published'].includes(JSON.parse(registry).episodes?.[episode]?.status)) throw new Error('IMAP_RECORDED_PROTECTED')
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

// Legacy reader for the retired GCP producer (port 22 closed). Never a default since JP-24;
// kept only for callers that pass it explicitly.
export function sshReader(command, { runner = spawnSync } = {}) {
  return runner('ssh', ['-F', '/dev/null', '-i', path.join(os.homedir(), '.ssh/jcv-imap-reader'),
    '-o', 'BatchMode=yes', '-o', 'IdentitiesOnly=yes', '-o', 'StrictHostKeyChecking=yes',
    '-o', 'ConnectTimeout=10', '-o', 'HostKeyAlias=compute.6713727124463636319',
    '-o', 'GlobalKnownHostsFile=/dev/null',
    '-o', `UserKnownHostsFile=${path.join(os.homedir(), '.ssh/google_compute_known_hosts')}`,
    '-o', 'ClearAllForwardings=yes', 'jcv-imap-reader@34.80.207.76', command],
  { encoding: null, timeout: 20000, maxBuffer: 5 * 1024 * 1024 })
}

export function fetch(reader, command) {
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

function assertVerified(remote) {
  if (!remote || remote.candidate.status !== 'ok' || !Object.values(remote.candidate.checks).every(Boolean)) {
    throw new Error('IMAP_UNVERIFIED_WRITE')
  }
}

function remoteCandidate(root, reader, { requiredScenarios, requiredDirections, expectedJudgmentSha256 = null, expectedRubricSha256, producerLocal = false }) {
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
  const ajvOk = validate(packet)
  const ajvErrors = ajvOk ? null : [...(validate.errors ?? [])]
  const packetOk = ajvOk && validPacket(packet)
  const manifestCommonValid = manifest.schema === 'imap.public-release/v1'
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
  const schemaValid = packetOk && manifestCommonValid
  const approvalFailure = producerLocal ? producerApprovalFailure(packet, { expectedJudgmentSha256, expectedRubricSha256 }) : null
  const schemaFailedOnlyOnApproval = producerLocal
    && !schemaValid
    && Boolean(approvalFailure)
    && manifestCommonValid
    && (ajvOk || onlyApprovalSchemaErrors(ajvErrors))
    && validPacketWithoutApprovalDate(packet)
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
  return { packet, bytes, approvalFailure, schemaFailedOnlyOnApproval,
    candidate: { releaseId: latest.releaseId, packetSha256: latest.packetSha256,
      marketTradeDate: latest.marketTradeDate,
      judgmentSha256: HASH.test(packet.judgment?.sha256 ?? '') ? packet.judgment.sha256 : '0'.repeat(64),
      status: normalizedStatus, cached: Boolean(version), checks: {
        shaMatch: actualSha === latest.packetSha256 && actualSha === manifest.files?.['packet.json']?.sha256,
        schemaValid, coverageComplete, requiredScenariosPresent,
      } } }
}

export function industryMapNotYet(expectedDate, now = new Date(), { policyPath } = {}) {
  dateLabel(expectedDate)
  if (!Number.isFinite(now.getTime())) throw new Error('IMAP_INVALID_CLOCK')
  const policy = loadIndustryMapPolicy(policyPath)
  const cutoff = new Date(`${expectedDate}T${policy.deferAfterTaipei}:00+08:00`)
  if (!Number.isFinite(cutoff.getTime())) throw new Error('IMAP_INVALID_POLICY')
  return now < cutoff
}

export function prepareIndustryMap({ podcastDir = path.join(import.meta.dirname, '..'), episode, mode,
  expectedDate, expectedJudgmentSha256 = null, expectedRubricSha256 = null,
  requiredScenarios = [], requiredDirections = [], reader = null, localReaderDetails = null, now = new Date(), policyPath } = {}) {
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
  // JP-24: default is this host's formal producer release (read-only). Its isolation
  // check is on the producer data root, so the formal podcast root may be a Git checkout.
  reader ??= createProducerReader()
  if (reader !== sshReader && !isProducerReader(reader)) {
    for (let ancestor = root; ; ancestor = path.dirname(ancestor)) {
      if (fs.existsSync(path.join(ancestor, '.git'))) throw new Error('IMAP_LOCAL_READER_REQUIRES_ISOLATED_ROOT')
      if (path.dirname(ancestor) === ancestor) break
    }
  }
  const readerIdentity = reader === sshReader
    ? { kind: 'ssh', destination: 'jcv-imap-reader@34.80.207.76', hostKeyAlias: 'compute.6713727124463636319' }
    : isProducerReader(reader) ? { ...reader.details }
      : localReaderDetails ?? { kind: 'injected-test', sha256: digest(Buffer.from(reader.toString())) }
  const producerLocal = isProducerReader(reader)
  // Before the deadline, inspect without creating directories, locks or receipts.
  // A qualified candidate is revalidated under the existing importer lock below.
  if (mode === 'freeze' && industryMapNotYet(expectedDate, now, { policyPath })
    && !readFrozen(root, episode) && !isConsumed(root, episode)) {
    protectEpisode(root, episode, mode)
    let preRemote = null, fetchError = null
    try { preRemote = remoteCandidate(root, reader, { requiredScenarios, requiredDirections, expectedJudgmentSha256, expectedRubricSha256, producerLocal }) }
    catch (error) {
      if (error.message.startsWith('IMAP_')) throw error
      fetchError = ['unauthorized', 'forbidden', 'timeout', 'http', 'login-html', 'network'].includes(error.message) ? error.message : 'network'
    }
    const planned = planImport({ mode, episode: { id: episode, frozen: null, consumed: false },
      expected: { marketTradeDate: expectedDate, judgmentSha256: expectedJudgmentSha256 }, latest: null, candidate: preRemote?.candidate ?? null, fetchError })
    const availability = applyProducerApproval(planned, preRemote, { mode, expectedDate, frozen: null })
    if (availability.report !== 'ready') return notYetResult({ expectedDate, plan: availability, candidate: preRemote?.candidate ?? null })
  }
  return withIndustryMapLock(root, () => {
    protectEpisode(root, episode, mode)
    const frozen = readFrozen(root, episode)
    const localLatest = read(root, 'data/industry-map/latest.json')
    const latest = localLatest ? parse(localLatest) : null
    const episodeState = { id: episode, frozen: frozen?.ref ?? null, consumed: isConsumed(root, episode) }
    let remote = null, fetchError = null
    if (!episodeState.consumed) {
      try { remote = remoteCandidate(root, reader, { requiredScenarios, requiredDirections, expectedJudgmentSha256, expectedRubricSha256, producerLocal }) }
      catch (error) {
        if (error.message.startsWith('IMAP_')) throw error
        fetchError = ['unauthorized', 'forbidden', 'timeout', 'http', 'login-html', 'network'].includes(error.message)
          ? error.message : 'network'
      }
    }
    protectEpisode(root, episode, mode)
    // A consumer may have started while the reader was running. Recheck before any writes.
    episodeState.consumed = isConsumed(root, episode)
    const planned = planImport({ mode, episode: episodeState,
      expected: { marketTradeDate: expectedDate, judgmentSha256: expectedJudgmentSha256 },
      latest, candidate: remote?.candidate ?? null, fetchError })
    const plan = applyProducerApproval(planned, remote, { mode, expectedDate, frozen: episodeState.frozen })
    if (mode === 'freeze' && !frozen && !episodeState.consumed && plan.report !== 'ready'
      && industryMapNotYet(expectedDate, now, { policyPath })) return notYetResult({ expectedDate, plan, candidate: remote?.candidate ?? null })
    // A different existing edition requires an explicit new revision. The
    // planner permits unconsumed replacement; this I/O entry point cannot prove
    // that a reader outside the importer lock has not already opened the file.
    if (plan.action === 'freeze-new' && frozen && !frozen.bytes.equals(remote.bytes)) {
      throw new Error('IMAP_FROZEN_REVISION_REQUIRED')
    }
    if (plan.writeVersion) {
      // Pi's consumed repair rule assumes caller-verified bytes. Never bypass I/O checks.
      assertVerified(remote)
      write(root, `data/industry-map/versions/${remote.candidate.packetSha256}.json`, remote.bytes, true)
    }
    if (plan.updateLatest || plan.action === 'freeze-new') {
      assertVerified(remote)
      const version = read(root, `data/industry-map/versions/${remote.candidate.packetSha256}.json`)
      if (!version || !version.equals(remote.bytes)) throw new Error('IMAP_VERSION_MISSING')
    }
    if (plan.action === 'freeze-new') write(root, `${episode}/cowork/industry-map-packet.json`, remote.bytes, true)
    if (plan.updateLatest) write(root, 'data/industry-map/latest.json', jsonBytes(reference(remote.packet, remote.bytes)))
    const acceptedRemote = ['cache-only', 'freeze-new'].includes(plan.action)
    const selected = mode === 'freeze' ? readFrozen(root, episode)
      : acceptedRemote ? { packet: remote.packet, ref: reference(remote.packet, remote.bytes) } : frozen
    const receipt = { schema: 'imap.consumer-receipt/v1', observedAt: new Date().toISOString(),
      host: os.hostname(), physicalRoot: fs.realpathSync(path.join(root, '..')), podcastRoot: root,
      episode, mode, expectedMarketTradeDate: expectedDate, expectedMarketTradeDateLabel: dateLabel(expectedDate),
      releaseId: selected?.ref.releaseId ?? null, packetSha256: selected?.ref.packetSha256 ?? null,
      marketTradeDate: selected?.ref.marketTradeDate ?? null,
      marketTradeDateLabel: selected ? dateLabel(selected.ref.marketTradeDate) : null,
      judgmentSha256: selected?.packet.judgment.sha256 ?? null, rubricSha256: selected?.packet.rubric.sha256 ?? null,
      candidate: remote ? { ...remote.candidate, marketTradeDateLabel: dateLabel(remote.candidate.marketTradeDate) } : null,
      consumed: episodeState.consumed, plan, requiredScenarios, requiredDirections,
      plannerSha256: digest(fs.readFileSync(new URL('./lib/industry-map-import-plan.mjs', import.meta.url))),
      consumerSha256: digest(fs.readFileSync(new URL('./prepare-industry-map.mjs', import.meta.url))),
      reader: readerIdentity,
      schemaSha256: digest(fs.readFileSync(new URL('./schema/packet-v1.schema.json', import.meta.url))),
      recordingReadyVerified: false }
    const receiptPath = `data/industry-map/receipts/${episode}-${mode}-${randomUUID()}.json`
    write(root, receiptPath, jsonBytes(receipt), true)
    return { ...receipt, receiptPath }
  })
}

function main() {
  const args = process.argv.slice(2), options = {}, scenarios = [], directions = []
  const names = { '--episode': 'episode', '--mode': 'mode', '--expected-date': 'expectedDate',
    '--podcast-dir': 'podcastDir', '--expected-judgment-sha': 'expectedJudgmentSha256',
    '--expected-rubric-sha': 'expectedRubricSha256', '--reader': 'readerPath', '--imap-data-root': 'imapDataRoot' }
  while (args.length) {
    const flag = args.shift(), value = args.shift()
    if (!value || value.startsWith('--')) throw new Error('IMAP_INVALID_ARGUMENTS')
    if (flag === '--required-scenario') {
      const separator = value.indexOf(':')
      if (separator < 1 || separator === value.length - 1) throw new Error('IMAP_INVALID_REQUIREMENTS')
      scenarios.push({ code: value.slice(0, separator), id: value.slice(separator + 1) })
    } else if (flag === '--required-direction') directions.push(value)
    else if (names[flag] && !(names[flag] in options)) options[names[flag]] = value
    else throw new Error('IMAP_INVALID_ARGUMENTS')
  }
  if (options.readerPath) {
    const executable = fs.realpathSync(options.readerPath)
    options.reader = command => spawnSync(executable, [command],
      { encoding: null, timeout: 20000, maxBuffer: 5 * 1024 * 1024 })
    options.localReaderDetails = { kind: 'local', path: executable, sha256: digest(fs.readFileSync(executable)) }
    delete options.readerPath
  }
  if (options.imapDataRoot) {
    if (options.reader) throw new Error('IMAP_INVALID_ARGUMENTS')
    options.reader = createProducerReader({ dataRoot: options.imapDataRoot })
    delete options.imapDataRoot
  }
  const result = prepareIndustryMap({ ...options, requiredScenarios: scenarios, requiredDirections: directions })
  console.log(JSON.stringify(result))
  if (result.status === 'IMAP_NOT_YET') process.exitCode = 75
  else if (!['ready', 'preview-only'].includes(result.plan.report)) process.exitCode = 2
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try { main() } catch (error) {
    console.error(JSON.stringify({ status: 'blocked', error: error.message.startsWith('IMAP_') ? error.message : 'IMAP_IMPORT_FAILED' }))
    process.exitCode = 2
  }
}
