// Keep plan/chunk/verify binding across both source transports. No credential reader here.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { parseArgs } from 'node:util'
import { resolvePinnedPython } from './lib/pinned-python.mjs'
import { redactBridgeDiagnostic } from './lib/drive-session/bridge-local-config.mjs'
import { isFormalIdentity, assertOutsideFormalRuntime, MAC_LOCAL_SOURCE, MAC_FORMAL_ROOT } from './lib/drive-session/card-materials.mjs'

export const CHUNK_BYTES = 2 * 1024 * 1024
export const BATCH_BYTES = 12 * 1024 * 1024
export const COLLECTION_TIMEOUT_MS = 900000
const MAX_FILE = 32 * 1024 * 1024
const MAX_TOTAL = 352 * 1024 * 1024  // the formal reader's research 256 + card 96 MiB
const MAX_BRIDGE_DIAGNOSTIC = 64 * 1024
const sha = raw => crypto.createHash('sha256').update(raw).digest('hex')
const mib = value => (Math.ceil(value * 10 / 1048576) / 10).toFixed(1)  // rounded up: over never reads as equal
function validPath(value) {
  return typeof value === 'string' && !/[\\\u0000-\u001f]/u.test(value) && !value.startsWith('/')
    && value.split('/').every(part => part && !part.startsWith('.'))
}
export function chunkPlan(files) {
  if (!Array.isArray(files) || !files.length || files.length > 800) throw Error('SOURCE_PLAN_COUNT_LIMIT')
  const seen = new Set(), chunks = []
  let total = 0
  for (const row of files) {
    if (!validPath(row.path) || seen.has(row.path) || !Number.isSafeInteger(row.bytes) || row.bytes < 0
      || row.bytes > MAX_FILE || !/^[a-f0-9]{64}$/u.test(row.sha256)) throw Error('SOURCE_PLAN_INVALID: ' + row.path)
    seen.add(row.path); total += row.bytes
    if (total > MAX_TOTAL) {
      // Same stop as the formal reader's: the code and the actual MiB; a path too long for the
      // bounded local diagnostic (400 characters) is dropped so the MiB always survives.
      const usage = `${mib(total)}/${mib(MAX_TOTAL)} MiB`
      throw Error('SOURCE_CAPACITY_EXCEEDED: ' + (row.path.length + usage.length + 3 <= 400 ? `${row.path} (${usage})` : `(${usage})`))
    }
    for (let offset = 0; offset < row.bytes || offset === 0; offset += CHUNK_BYTES) {
      chunks.push({ path: row.path, bytes: row.bytes, sha256: row.sha256, offset, length: Math.min(CHUNK_BYTES, row.bytes - offset) })
    }
  }
  const batches = []
  let batch = [], bytes = 0
  for (const chunk of chunks) {
    if (batch.length && (bytes + chunk.length > BATCH_BYTES || batch.length >= 100)) {
      batches.push(batch); batch = []; bytes = 0
    }
    batch.push(chunk); bytes += chunk.length
  }
  if (batch.length) batches.push(batch)
  return batches
}
// A capacity stop keeps its usage: when redaction would change the path part (or push it past the
// bounded diagnostic), only the usage in parentheses is kept, so the MiB always reaches the STOP.
function keepCapacityUsage(reason) {
  if (typeof reason !== 'string' || !reason.startsWith('SOURCE_CAPACITY_EXCEEDED: ') || redactBridgeDiagnostic(reason) === reason) return reason
  const usage = /\(((?:files [0-9]+\/[0-9]+; )?[0-9]+\.[0-9]\/[0-9]+\.[0-9] MiB(?: per file)?)\)$/u.exec(reason)?.[1]
  return usage ? `SOURCE_CAPACITY_EXCEEDED: (${usage})` : 'SOURCE_CAPACITY_EXCEEDED'
}
export function assembleBatch(expected, result, buffers, identity) {
  if (JSON.stringify(result.identity) !== JSON.stringify(identity) || result.writes !== 0 || result.models !== 0
    || !Array.isArray(result.chunks) || result.chunks.length !== expected.length) throw Error('SOURCE_BATCH_BINDING_MISMATCH')
  for (let index = 0; index < expected.length; index++) {
    const want = expected[index], row = result.chunks[index]
    if (['path', 'bytes', 'sha256', 'offset', 'length'].some(key => row[key] !== want[key])
      || typeof row.base64 !== 'string' || row.base64.length > Math.ceil(CHUNK_BYTES / 3) * 4) throw Error('SOURCE_CHUNK_BINDING_MISMATCH')
    const raw = Buffer.from(row.base64, 'base64')
    if (raw.toString('base64') !== row.base64 || raw.length !== want.length || sha(raw) !== row.chunk_sha256) throw Error('SOURCE_CHUNK_SHA_MISMATCH: ' + row.path)
    let value = buffers.get(row.path)
    if (!value) { value = { raw: Buffer.alloc(row.bytes), offset: 0 }; buffers.set(row.path, value) }
    if (value.offset !== row.offset) throw Error('SOURCE_CHUNK_ORDER_MISMATCH')
    raw.copy(value.raw, row.offset); value.offset += raw.length
  }
}
export function collectFormal({ bridgeExec, macLocal = false, target, request, run = spawnSync, timeoutMs = COLLECTION_TIMEOUT_MS, formalRoot = MAC_FORMAL_ROOT }) {
  // The fixed root is mandatory for the real reader process; only an injected test runner may relocate it.
  if (run === spawnSync && formalRoot !== MAC_FORMAL_ROOT) throw Error('FORMAL_ROOT_OVERRIDE_DENIED')
  if (Boolean(bridgeExec) === macLocal) throw Error('REQUIRE_EXACTLY_ONE_FORMAL_SOURCE_ROUTE')
  if (bridgeExec && run === spawnSync && process.platform === 'darwin') throw Error('LEGACY_CLOUD_FEED_DISABLED_ON_MAC')
  if (macLocal && run === spawnSync && process.platform !== 'darwin') throw Error('FORMAL_MAC_ONLY')
  // Snapshot and every diagnostic share this directory; isolate before any mkdir/write.
  if (macLocal) assertOutsideFormalRuntime(path.resolve(target))
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > COLLECTION_TIMEOUT_MS) throw Error('INVALID_COLLECTION_TIMEOUT')
  if (!target.endsWith('.json')) throw Error('OUTPUT_MUST_END_JSON')
  if (request.without_brief !== undefined) {
    if (typeof request.without_brief !== 'string'
      || !/^[A-Z][A-Z0-9_]{3,95}(?:: [^\r\n\u0000-\u001f\\]{1,400})?$/u.test(request.without_brief)) {
      throw Error('WITHOUT_BRIEF_REASON_INVALID')
    }
  }
  const stem = target.slice(0, -5)
  if (fs.existsSync(target) || fs.existsSync(stem + '-transport.json') || fs.existsSync(stem + '-plan.json') || fs.existsSync(stem + '-error.json')) throw Error('OUTPUT_EXISTS')
  fs.mkdirSync(path.dirname(target), { recursive: true })
  const started = Date.now()
  const reader = fs.readFileSync(new URL('./lib/drive-session/formal-reader.py', import.meta.url), 'utf8')
  const publicationReader = macLocal ? '' : fs.readFileSync(new URL('./lib/drive-session/ig-patrol-reader.py', import.meta.url), 'utf8')
  const receipts = []
  let absentBriefPath = null
  let boundEpisode = null
  const literal = value => JSON.stringify(JSON.stringify(value))
  function local(label, payload) {
    const output = stem + '-' + label
    const remaining = timeoutMs - (Date.now() - started)
    if (remaining <= 0) throw Error('SOURCE_COLLECTION_TIMEOUT')
    const source = reader + '\nprint(json.dumps(mac_stage(' + JSON.stringify(label)
      + ',json.loads(' + literal(payload) + ')),ensure_ascii=False))\n'
    const result = run(resolvePinnedPython(), ['-I', '-'], {
      input: source, encoding: 'utf8', timeout: Math.min(195000, remaining), maxBuffer: 18 * 1024 * 1024,
    })
    let envelope
    if (result.status === 0) {
      try { envelope = JSON.parse(result.stdout) } catch {}
    }
    // The 352 MiB transport backstop rejects a bound plan as this stage's closed result, so the
    // stop keeps SOURCE_CAPACITY_EXCEEDED and the MiB through the existing local witness.
    const overCapacity = label === 'plan' && envelope?.data && !envelope.error && planBound(envelope.data)
      ? capacityStop(envelope.data.files) : null
    // The bound episode, as the reader's own 256 MiB capacity stop carries: the same stop path, so a
    // Friday second feed keeps the reason and the MiB instead of SECOND_FEED_EPISODE_CHANGED.
    if (overCapacity) envelope = { error: { reason: overCapacity, episode: envelope.data.episode, temporary: false } }
    const closed = Boolean(envelope?.data || envelope?.error)
    const receipt = { source_route: MAC_LOCAL_SOURCE, closedObserved: closed,
      exitCode: closed ? (envelope.error ? 1 : 0) : (Number.isInteger(result.status) && result.status !== 0 ? result.status : null),
      sourceSha256: sha(source), models: 0, external_mutations: 0,
      ...(overCapacity ? { rejected_by: 'collector_transport_capacity' } : {}) }
    fs.writeFileSync(output + '-transport.json', JSON.stringify(receipt) + '\n', { flag: 'wx', mode: 0o600 })
    receipts.push(receipt)
    if (!closed || envelope.error) {
      const failure = envelope?.error ?? {}
      const stated = keepCapacityUsage(failure.reason)
      const reason = typeof stated === 'string' && /^[A-Z][A-Z0-9_]{3,95}(?:: [^\r\n]{1,400})?$/u.test(stated)
        ? redactBridgeDiagnostic(stated) : (result.error?.code === 'ETIMEDOUT' ? 'LOCAL_SOURCE_PROCESS_TIMEOUT' : 'LOCAL_SOURCE_PROCESS_FAILED')
      const episode = boundEpisode ?? (/^ep[1-9][0-9]*$/u.test(failure.episode ?? '') ? failure.episode : null)
      const briefPresent = closed && (failure.brief_present === true
        || (label !== 'plan' && !request.without_brief && !absentBriefPath))
      const diagnostic = { ...receipt, stage: label, reason, episode,
        air_date: request.air_date, slot: request.slot,
        temporary: closed && failure.temporary === true,
        ...(briefPresent ? { brief_present: true } : {}),
        isolated_output: output + '.json', isolated_transport: output + '-transport.json' }
      fs.writeFileSync(output + '.json', JSON.stringify({ reason, episode }) + '\n', { flag: 'wx', mode: 0o600 })
      fs.writeFileSync(stem + '-error.json', JSON.stringify(diagnostic) + '\n', { flag: 'wx', mode: 0o600 })
      throw Error('FORMAL_READER_FAILED: ' + label + ': ' + reason)
    }
    return envelope.data
  }
  function remote(label, code) {
    const source = stem + '-' + label + '.reader.py', output = stem + '-' + label
    fs.writeFileSync(source, reader + '\n' + publicationReader + '\n' + code + '\n', { flag: 'wx', mode: 0o600 })
    const remaining = timeoutMs - (Date.now() - started)
    if (remaining <= 0) throw Error('SOURCE_COLLECTION_TIMEOUT')
    const result = run(process.execPath, ['--max-old-space-size=3072', path.resolve(bridgeExec), output, source], {
      encoding: 'utf8', timeout: Math.min(195000, remaining), maxBuffer: 1024 * 1024,
    })
    if (result.status !== 0) {
      // A failed Bridge process did not prove a closed remote result. Preserve
      // bounded diagnostics separately from any partial original; never retry it.
      const body = Buffer.from(redactBridgeDiagnostic(`process error:\n${String(result.error?.stack ?? result.error?.message ?? result.error ?? '')}\nstderr:\n${String(result.stderr ?? '')}\nstdout:\n${String(result.stdout ?? '')}`))
      const status = Number.isInteger(result.status) ? result.status : null
      const signal = /^SIG[A-Z]{2,12}$/u.test(result.signal) ? result.signal : null
      const errorCode = /^(?:E[A-Z]{3,20}|ERR_CHILD_PROCESS_STDIO_MAXBUFFER)$/u.test(result.error?.code) ? result.error.code : null
      const header = truncated => Buffer.from(`Bridge process status=${status} signal=${signal} error_code=${errorCode}; truncated=${truncated}; redacted_bytes=${body.length}\n`)
      const truncated = header(false).length + body.length > MAX_BRIDGE_DIAGNOSTIC
      const prefix = header(truncated)
      const diagnostic = output + '-bridge-error.txt'
      fs.writeFileSync(diagnostic, Buffer.concat([prefix, body.subarray(0, MAX_BRIDGE_DIAGNOSTIC - prefix.length)]), { flag: 'wx', mode: 0o600 })
      fs.writeFileSync(stem + '-error.json', JSON.stringify({ stage: label, failure_kind: 'bridge_process',
        closedObserved: false, exitCode: status, signal, diagnostic_truncated: truncated,
        upstream_gap: null, transient_source_drift: null, isolated_output: diagnostic,
        isolated_transport: output + '-transport.json' }) + '\n', { flag: 'wx', mode: 0o600 })
      throw Error('BRIDGE_TRANSPORT_FAILED_SEE_TRANSPORT_RECEIPT: ' + label)
    }
    const receipt = JSON.parse(fs.readFileSync(output + '-transport.json'))
    receipts.push(receipt)
    if (receipt.exitCode !== 0 || !receipt.closedObserved) {
      // Failed/partial output stays at its isolated per-stage path, never at target.
      const gap = `REGISTRY_TARGET_MISSING: ${request.air_date} ${request.slot}; waiting for upstream episode initialization`
      const upstream = label === 'plan' && receipt.closedObserved === true && receipt.exitCode === 1
        && fs.readFileSync(output + '.json', 'utf8').split('\n').some(line => line.replace(/\r$/u, '') === 'ValueError: ' + gap)
      const drift = label !== 'plan' && receipt.closedObserved === true && receipt.exitCode === 1 && absentBriefPath
        && fs.readFileSync(output + '.json', 'utf8').split('\n').some(line => line.replace(/\r$/u, '') === 'ValueError: SOURCE_ABSENT_ANCHOR_CHANGED: ' + absentBriefPath)
      const changed = request.slot === 'fri' && receipt.closedObserved === true && receipt.exitCode === 1
        ? fs.readFileSync(output + '.json', 'utf8').split('\n').map(line => line.replace(/\r$/u, '')).find(line => /^ValueError: SOURCE_CHANGED_DURING_READ: [^\r\n]+$/u.test(line))?.slice('ValueError: '.length) : null
      fs.writeFileSync(stem + '-error.json', JSON.stringify({ stage: label, closedObserved: receipt.closedObserved,
        exitCode: receipt.exitCode, upstream_gap: upstream ? gap : null, transient_source_drift: changed ?? (drift ? 'SOURCE_ABSENT_ANCHOR_CHANGED: ' + absentBriefPath : null), isolated_output: output + '.json',
        isolated_transport: output + '-transport.json' }) + '\n', { flag: 'wx', mode: 0o600 })
      throw Error('FORMAL_READER_FAILED: ' + label)
    }
    if (fs.statSync(output + '.json').size > 18 * 1024 * 1024) throw Error('SOURCE_TRANSPORT_BYTES_LIMIT')
    return JSON.parse(fs.readFileSync(output + '.json'))
  }
  function planBound(plan) {
    return isFormalIdentity(plan.identity, true, { formalRoot }) && plan.writes === 0 && plan.models === 0
      && /^ep[1-9][0-9]*$/u.test(plan.episode ?? '') && plan.active_episode === plan.episode
      && (request.episode === 'auto' || plan.episode === request.episode)
      && plan.registry_entry?.air_date === request.air_date && plan.registry_entry?.slot_type === request.slot
      && plan.registry_entry?.status === 'in_production'
  }
  function capacityStop(files) {
    try { chunkPlan(files) } catch (error) {
      if (/^SOURCE_CAPACITY_EXCEEDED: /u.test(error.message)) return error.message
    }
    return null
  }
  const plan = macLocal ? local('plan', request) : remote('plan', `print(json.dumps(transport_plan(add_ig_publication_bindings(collect(json.loads(${literal(request)})))),ensure_ascii=False))`)
  if (macLocal && !planBound(plan)) throw Error('FORMAL_LOCAL_PLAN_BINDING_MISMATCH')
  boundEpisode = plan.episode
  const batches = chunkPlan(plan.files)
  const anchors = ['episode-registry.json', `${plan.episode}/cowork/brief.research.json`].map(name => {
    const row = plan.files.find(row => row.path === name)
    if (!row) {
      if (name === 'episode-registry.json') throw Error('SOURCE_BATCH_ANCHOR_MISSING: ' + name)
      if (request.without_brief) return { path: name, skipped_brief: true }
      absentBriefPath = name
      return { path: name, absent: true }
    }
    if (request.without_brief && name !== 'episode-registry.json') {
      throw Error('WITHOUT_BRIEF_PLAN_CONTAINED_BRIEF')
    }
    return { path: row.path, bytes: row.bytes, sha256: row.sha256 }
  })
  const buffers = new Map()
  for (const [index, rows] of batches.entries()) {
    const result = macLocal ? local(`batch-${index + 1}`, { anchors, rows }) : remote(`batch-${index + 1}`, `print(json.dumps(read_source_batch(json.loads(${literal({ anchors, rows })})),ensure_ascii=False))`)
    assembleBatch(rows, result, buffers, plan.identity)
  }
  const rows = plan.files.map(({ path, bytes, sha256 }) => ({ path, bytes, sha256 }))
  const final = macLocal ? local('verify', { anchors, rows, verify_only: true }) : remote('verify', `print(json.dumps(read_source_batch(json.loads(${literal({ anchors, rows, verify_only: true })})),ensure_ascii=False))`)
  if (JSON.stringify(final.identity) !== JSON.stringify(plan.identity) || final.writes !== 0 || final.models !== 0
    || final.verify_only !== true || JSON.stringify(final.verified) !== JSON.stringify(rows.map(row => row.path))) throw Error('SOURCE_FINAL_VERIFICATION_MISMATCH')
  const snapshot = { ...plan, files: plan.files.map(row => {
    const value = buffers.get(row.path)
    if (!value || value.offset !== row.bytes || value.raw.length !== row.bytes || sha(value.raw) !== row.sha256) throw Error('SOURCE_REASSEMBLY_SHA_MISMATCH: ' + row.path)
    return { ...row, base64: value.raw.toString('base64') }
  }) }
  const receipt = { closedObserved: true, exitCode: 0, method: 'pinned plan; bounded chunks; whole-file SHA before/after each batch and final verification',
    ...(macLocal ? { source_route: MAC_LOCAL_SOURCE, identity: plan.identity } : {}),
    at: new Date().toISOString(), elapsed_seconds: (Date.now() - started) / 1000, batches: batches.length,
    chunk_bytes: CHUNK_BYTES, batch_bytes: BATCH_BYTES, writes: 0, models: 0, receipts }
  fs.writeFileSync(target, JSON.stringify(snapshot) + '\n', { flag: 'wx', mode: 0o600 })
  fs.writeFileSync(stem + '-transport.json', JSON.stringify(receipt, null, 2) + '\n', { flag: 'wx', mode: 0o600 })
  return { status: 'READ_ONLY_COLLECTED', episode: snapshot.episode, files: snapshot.files.length, gaps: snapshot.gaps.length, out: target, ...receipt }
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({ options: {
    'bridge-exec': { type: 'string' }, 'mac-local': { type: 'boolean', default: false },
    out: { type: 'string' }, episode: { type: 'string', default: 'auto' },
    'air-date': { type: 'string' }, slot: { type: 'string' }, historical: { type: 'boolean', default: false },
    'timeout-ms': { type: 'string' }, 'without-brief': { type: 'string' },
  } })
  if (!values.out || !/^\d{4}-\d{2}-\d{2}$/.test(values['air-date'] ?? '') || !['wed', 'fri'].includes(values.slot)) throw Error('Require --mac-local or --bridge-exec, with --out --air-date YYYY-MM-DD --slot wed|fri [--episode epN]')
  console.log(JSON.stringify(collectFormal({ bridgeExec: values['bridge-exec'], macLocal: values['mac-local'], target: path.resolve(values.out), timeoutMs: values['timeout-ms'] === undefined ? COLLECTION_TIMEOUT_MS : Number(values['timeout-ms']), request: {
    episode: values.episode, air_date: values['air-date'], slot: values.slot, require_active: !values.historical,
    ...(values['without-brief'] !== undefined ? { without_brief: values['without-brief'] } : {}),
  } })))
}
