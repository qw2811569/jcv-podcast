import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { chunkPlan, assembleBatch, collectFormal, CHUNK_BYTES, BATCH_BYTES } from './read-drive-formal-inputs.mjs'
const sha = raw => crypto.createHash('sha256').update(raw).digest('hex')
const identity = { 'instance/name': 'jcv-dev', 'instance/id': '6713727124463636319', 'project/project-id': 'jcv-dev-joyce-20260605' }
const row = (path, raw) => ({ path, bytes: raw.length, sha256: sha(raw), base64: raw.toString('base64') })
test('JP54 Bridge process diagnostics survive failure without a snapshot or retries', () => {
  for (const failedStage of ['plan', 'batch-1', 'verify']) for (const kind of ['dns', 'login', 'timeout']) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bridge-diagnostic-'))
    try {
      const target = path.join(dir, 'snapshot.json'), calls = []
      const original = row('episode-registry.json', Buffer.from('{}'))
      const brief = row('ep73/cowork/brief.research.json', Buffer.from('{}'))
      const message = kind === 'dns' ? 'Error: getaddrinfo ENOTFOUND bridge.invalid' : kind === 'login' ? 'Error: Bridge login required' : 'spawnSync node ETIMEDOUT'
      const run = (_bin, [_heap, _operator, output, source]) => {
        const stage = output.endsWith('-plan') ? 'plan' : output.endsWith('-verify') ? 'verify' : 'batch-1'
        calls.push(stage)
        if (stage === failedStage) {
          fs.writeFileSync(output + '.json', 'PARTIAL_ORIGINAL_UNCHANGED')
          return kind === 'timeout' ? { status: null, signal: 'SIGTERM', error: Object.assign(new Error(message), { code: 'ETIMEDOUT' }), stderr: '' }
            : { status: 1, stderr: message, stdout: 'Bridge diagnostic stdout' }
        }
        let value = { episode: 'ep73', files: [original, brief], identity, gaps: [] }
        if (stage !== 'plan') {
          const code = fs.readFileSync(source, 'utf8').split('\n').at(-2)
          const request = JSON.parse(JSON.parse(code.match(/json.loads\(("(?:\\.|[^"\\])*")\)/u)[1]))
          value = { identity, writes: 0, models: 0, verify_only: request.verify_only === true,
            verified: request.rows.map(row => row.path), chunks: request.verify_only ? [] : request.rows.map(row => ({ ...row, chunk_sha256: sha(Buffer.from('{}')), base64: Buffer.from('{}').toString('base64') })) }
        }
        fs.writeFileSync(output + '.json', JSON.stringify(value))
        fs.writeFileSync(output + '-transport.json', JSON.stringify({ exitCode: 0, closedObserved: true }))
        return { status: 0 }
      }
      assert.throws(() => collectFormal({ bridgeExec: 'offline-fixture', target, request: { slot: 'wed' }, run }), /BRIDGE_TRANSPORT_FAILED/u)
      const failure = JSON.parse(fs.readFileSync(path.join(dir, 'snapshot-error.json')))
      assert.equal(failure.stage, failedStage)
      assert.equal(failure.closedObserved, false)
      assert.equal(failure.upstream_gap, null)
      assert.equal(failure.transient_source_drift, null)
      assert.match(fs.readFileSync(failure.isolated_output, 'utf8'), new RegExp(message))
      if (kind === 'timeout') assert.match(fs.readFileSync(failure.isolated_output, 'utf8'), /error_code=ETIMEDOUT/u)
      else assert.match(fs.readFileSync(failure.isolated_output, 'utf8'), /Bridge diagnostic stdout/u)
      assert.equal(fs.readFileSync(path.join(dir, 'snapshot-' + failedStage + '.json'), 'utf8'), 'PARTIAL_ORIGINAL_UNCHANGED')
      assert.equal(fs.existsSync(target), false)
      assert.equal(fs.existsSync(path.join(dir, 'snapshot-transport.json')), false)
      assert.equal(calls.length, ['plan', 'batch-1', 'verify'].indexOf(failedStage) + 1)
    } finally { fs.rmSync(dir, { recursive: true, force: true }) }
  }
})
test('JP54 Bridge diagnostic size is bounded and cannot create an upstream retry witness', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bridge-diagnostic-bound-'))
  try {
    const target = path.join(dir, 'snapshot.json')
    const run = () => ({ status: 1, stderr: 'ValueError: REGISTRY_TARGET_MISSING: 2026-11-18 wed; waiting for upstream episode initialization\n' + 'x'.repeat(128 * 1024) })
    assert.throws(() => collectFormal({ bridgeExec: 'offline', target, request: { slot: 'wed', air_date: '2026-11-18' }, run }), /BRIDGE_TRANSPORT_FAILED/u)
    const failure = JSON.parse(fs.readFileSync(path.join(dir, 'snapshot-error.json')))
    assert.ok(fs.statSync(failure.isolated_output).size <= 64 * 1024)
    assert.equal(fs.statSync(failure.isolated_output).mode & 0o777, 0o600)
    assert.equal(failure.diagnostic_truncated, true)
    assert.equal(failure.closedObserved, false)
    assert.equal(failure.upstream_gap, null)
    assert.equal(failure.transient_source_drift, null)
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
})
test('JP90 Bridge error artifacts redact URL credentials and tokens before writing', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bridge-redact-'))
  try {
    const target = path.join(dir, 'snapshot.json')
    const stderr = [
      'https://fake-user:fake-password@bridge.invalid/?access_token=fake-query sk-fake_fixture_secret',
      'AGENT_BRIDGE_REMOTE_PIN=fake-remote', '"AGENT_BRIDGE_DASHBOARD_PIN": "fake-dashboard"',
      'Set-Cookie: sid=fake-cookie; csrf=fake-csrf', 'Cookie: sid=fake-session; other=fake-other',
      'Authorization: Basic fake-basic', '"Authorization": "Bearer fake-bearer"',
    ].join('\n')
    assert.throws(() => collectFormal({bridgeExec:'offline', target, request:{}, run:() => ({ status: 1, stderr })}), /BRIDGE_TRANSPORT_FAILED/u)
    const diagnostic = fs.readFileSync(path.join(dir, 'snapshot-plan-bridge-error.txt'), 'utf8')
    assert.match(diagnostic, /REDACTED/u)
    assert.doesNotMatch(diagnostic, /fake-|fake_fixture_secret/u)
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
})
for (const relative of ['./lib/drive-session/formal-reader.test.py', './drive-native-adapter.test.py']) {
  test(`Python feed regressions: ${relative}`, () => {
    const result = spawnSync('python3', [fileURLToPath(new URL(relative, import.meta.url))], {
      encoding: 'utf8', timeout: 60000, maxBuffer: 1024 * 1024,
      env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' },
    })
    assert.ifError(result.error)
    assert.equal(result.status, 0, result.stdout + result.stderr)
  })
}
test('whole reader pipeline transports >24MiB and >4MiB files in bounded batches', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'feed-transport-'))
  try {
    const originals = [row('episode-registry.json', Buffer.from('{}')), row('ep69/cowork/brief.research.json', Buffer.from('{}')),
      ...Array.from({ length: 6 }, (_, i) => row(`ep69/raw-${i}.json`, Buffer.alloc(5 * 1024 * 1024 + i, i)))]
    const plan = { episode: 'ep69', files: originals.map(({ base64, ...r }) => r), identity, gaps: [], writes: 0, models: 0 }
    const raw = new Map(originals.map(r => [r.path, Buffer.from(r.base64, 'base64')]))
    let calls = 0
    const run = (_bin, [heap, _operator, output, source]) => {
      calls++
      const code = fs.readFileSync(source, 'utf8').split('\n').filter(line => line.startsWith('print(json.dumps(')).at(-1)
      let value
      if (code.includes('transport_plan(')) value = plan
      else {
        const literal = code.match(/json.loads\(("(?:\\.|[^"\\])*")\)/u)[1]
        const request = JSON.parse(JSON.parse(literal))
        assert.equal(request.anchors.length, 2)
        assert.ok(request.verify_only || request.rows.reduce((n, r) => n + r.length, 0) <= BATCH_BYTES)
        value = { identity, writes: 0, models: 0, verify_only: request.verify_only === true,
          verified: [...new Set(request.rows.map(r => r.path))], chunks: request.verify_only ? [] : request.rows.map(r => {
            const piece = raw.get(r.path).subarray(r.offset, r.offset + r.length)
            return { ...r, chunk_sha256: sha(piece), base64: piece.toString('base64') }
          }) }
      }
      fs.writeFileSync(output + '.json', JSON.stringify(value))
      fs.writeFileSync(output + '-transport.json', JSON.stringify({ exitCode: 0, closedObserved: true }))
      return { status: 0 }
    }
    const target = path.join(dir, 'snapshot.json')
    const receipt = collectFormal({ bridgeExec: 'operator.mjs', target, request: { episode: 'ep69' }, run })
    assert.ok(receipt.batches >= 3); assert.equal(calls, receipt.batches + 2)
    assert.deepEqual(JSON.parse(fs.readFileSync(target)).files, originals)
    assert.throws(() => collectFormal({ bridgeExec: 'operator.mjs', target, request: {}, run }), /OUTPUT_EXISTS/u)
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
})
test('chunk plan hard limits and path safety fail before transport', () => {
  const r = row('ep69/a.json', Buffer.from('a'))
  for (const bad of [{ ...r, path: '../a.json' }, { ...r, bytes: 33 * 1024 * 1024 }, { ...r, bytes: -1 }, { ...r, sha256: 'bad' }]) assert.throws(() => chunkPlan([bad]), /SOURCE_PLAN_INVALID/u)
  assert.throws(() => chunkPlan([r, r]), /SOURCE_PLAN_INVALID/u)
  assert.throws(() => chunkPlan(Array.from({ length: 801 }, () => r)), /SOURCE_PLAN_COUNT/u)
})
test('same length corrupt chunks, wrong identity, missing and reordered chunks are rejected', () => {
  const r = { ...row('ep69/a.json', Buffer.from('ab')), offset: 0, length: 2 }
  const ok = { identity, writes: 0, models: 0, chunks: [{ ...r, chunk_sha256: sha(Buffer.from('ab')) }] }
  for (const bad of [{ ...ok, chunks: [] }, { ...ok, writes: 1 }, { ...ok, identity: {} },
    { ...ok, chunks: [{ ...ok.chunks[0], base64: Buffer.from('ac').toString('base64') }] },
    { ...ok, chunks: [{ ...ok.chunks[0], offset: CHUNK_BYTES }] }]) assert.throws(() => assembleBatch([r], bad, new Map(), identity))
})

test('failed plan or chunk output never becomes a snapshot, even if it contains base64', () => {
  for (const stage of ['plan', 'batch-1']) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'feed-failure-'))
    try {
      const target = path.join(dir, 'snapshot.json')
      const originals = [row('episode-registry.json', Buffer.from('{}')), row('ep69/cowork/brief.research.json', Buffer.from('{}'))]
      const request = { air_date: '2026-11-06', slot: 'fri' }
      const run = (_bin, [heap, _operator, output]) => {
        const fails = output.endsWith('-' + stage)
        const value = output.endsWith('-plan') && !fails ? JSON.stringify({ episode: 'ep69', files: originals, identity, gaps: [] })
          : stage === 'plan' ? 'ValueError: REGISTRY_TARGET_MISSING: 2026-11-06 fri; waiting for upstream episode initialization\n'
            : JSON.stringify({ chunks: [{ base64: 'cGFydGlhbA==' }] })
        fs.writeFileSync(output + '.json', value)
        fs.writeFileSync(output + '-transport.json', JSON.stringify({ exitCode: fails ? 1 : 0, closedObserved: true }))
        return { status: 0 }
      }
      assert.throws(() => collectFormal({ bridgeExec: 'operator.mjs', target, request, run }), /FORMAL_READER_FAILED/u)
      assert.equal(fs.existsSync(target), false)
      assert.equal(fs.existsSync(target.slice(0, -5) + '-transport.json'), false)
      const failure = JSON.parse(fs.readFileSync(target.slice(0, -5) + '-error.json'))
      assert.equal(failure.stage, stage)
      assert.equal(failure.upstream_gap !== null, stage === 'plan')
      assert.equal(JSON.stringify(failure).includes('cGFydGlhbA=='), false)
    } finally { fs.rmSync(dir, { recursive: true, force: true }) }
  }
})
test('Bridge PTY CRLF preserves the exact waiting gap without accepting other errors', () => {
  const gap = 'REGISTRY_TARGET_MISSING: 2026-11-06 fri; waiting for upstream episode initialization'
  for (const line of ['ValueError: ' + gap, 'prefix ValueError: ' + gap, 'ValueError: ' + gap + ' extra']) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'feed-crlf-'))
    try {
      const target = path.join(dir, 'snapshot.json')
      const run = (_bin, [heap, _operator, output]) => {
        fs.writeFileSync(output + '.json', 'Traceback (most recent call last):\r\n' + line + '\r\n')
        fs.writeFileSync(output + '-transport.json', JSON.stringify({ exitCode: 1, closedObserved: true }))
        return { status: 0 }
      }
      assert.throws(() => collectFormal({ bridgeExec: 'operator.mjs', target,
        request: { air_date: '2026-11-06', slot: 'fri' }, run }), /FORMAL_READER_FAILED/u)
      const failure = JSON.parse(fs.readFileSync(target.slice(0, -5) + '-error.json'))
      assert.equal(failure.upstream_gap, line === 'ValueError: ' + gap ? gap : null)
      assert.equal(fs.existsSync(target), false)
    } finally { fs.rmSync(dir, { recursive: true, force: true }) }
  }
})

test('a brief appearing after an absence-pinned plan yields only a closed named drift witness', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'feed-brief-drift-'))
  try {
    const registry = row('episode-registry.json', Buffer.from('{}'))
    const run = (_bin, [heap, _operator, output, source]) => {
      assert.equal(heap, '--max-old-space-size=3072')
      const plan = output.endsWith('-plan')
      if (!plan) {
        const code = fs.readFileSync(source, 'utf8').split('\n').at(-2)
        const literal = code.match(/json.loads\(("(?:\\.|[^"\\])*")\)/u)[1]
        assert.deepEqual(JSON.parse(JSON.parse(literal)).anchors[1], { path: 'ep69/cowork/brief.research.json', absent: true })
      }
      fs.writeFileSync(output + '.json', plan ? JSON.stringify({ episode: 'ep69', files: [registry], identity, gaps: [] })
        : 'ValueError: SOURCE_ABSENT_ANCHOR_CHANGED: ep69/cowork/brief.research.json\r\n')
      fs.writeFileSync(output + '-transport.json', JSON.stringify({ exitCode: plan ? 0 : 1, closedObserved: true }))
      return { status: 0 }
    }
    const target = path.join(dir, 'snapshot.json')
    assert.throws(() => collectFormal({ bridgeExec: 'operator.mjs', target, request: { episode: 'ep69' }, run }), /FORMAL_READER_FAILED/u)
    assert.equal(fs.existsSync(target), false)
    const failure = JSON.parse(fs.readFileSync(path.join(dir, 'snapshot-error.json')))
    assert.equal(failure.transient_source_drift, 'SOURCE_ABSENT_ANCHOR_CHANGED: ep69/cowork/brief.research.json')
    assert.equal(failure.closedObserved, true)
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
})

test('Friday source drift requires exact closed error evidence', () => {
  for (const slot of ['wed', 'fri']) for (const closed of [false, true]) for (const prefix of ['', 'prefix ']) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'feed-source-stable-'))
    try {
      const target = path.join(dir, 'snapshot.json')
      const gap = 'SOURCE_CHANGED_DURING_READ: ep69/cowork/brief.research.json'
      const run = (_bin, [_heap, _operator, output]) => {
        fs.writeFileSync(output + '.json', `${prefix}ValueError: ${gap}\r\n`)
        fs.writeFileSync(output + '-transport.json', JSON.stringify({ exitCode: 1, closedObserved: closed }))
        return { status: 0 }
      }
      assert.throws(() => collectFormal({ bridgeExec: 'operator.mjs', target, request: { slot }, run }), /FORMAL_READER_FAILED/u)
      const failure = JSON.parse(fs.readFileSync(path.join(dir, 'snapshot-error.json')))
      assert.equal(failure.transient_source_drift, slot === 'fri' && closed && !prefix ? gap : null)
      assert.equal(fs.existsSync(target), false)
    } finally { fs.rmSync(dir, { recursive: true, force: true }) }
  }
})

for (const slot of ['wed', 'fri']) test(`JP54 ${slot} transports missing brief with an absence-pinned anchor`, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'feed-absent-anchor-'))
  try {
    const target = path.join(dir, 'snapshot.json')
    const originals = [row('episode-registry.json', Buffer.from('{}')), row('ep73/holdings-source.md', Buffer.from('SYNTHETIC_OFFLINE'))]
    const raw = new Map(originals.map(row => [row.path, Buffer.from(row.base64, 'base64')]))
    const run = (_bin, [_heap, _operator, output, source]) => {
      let value
      if (output.endsWith('-plan')) value = { episode: 'ep73', files: originals.map(({ base64, ...row }) => row), identity, gaps: ['ep73/cowork/brief.research.json:missing'] }
      else {
        const code = fs.readFileSync(source, 'utf8').split('\n').at(-2)
        const literal = code.match(/json.loads\(("(?:\\.|[^"\\])*")\)/u)[1]
        const request = JSON.parse(JSON.parse(literal))
        assert.deepEqual(request.anchors[1], { path: 'ep73/cowork/brief.research.json', absent: true })
        value = { identity, writes: 0, models: 0, verify_only: request.verify_only === true,
          verified: request.rows.map(row => row.path), chunks: request.verify_only ? [] : request.rows.map(row => {
            const piece = raw.get(row.path).subarray(row.offset, row.offset + row.length)
            return { ...row, base64: piece.toString('base64'), chunk_sha256: sha(piece) }
          }) }
      }
      fs.writeFileSync(output + '.json', JSON.stringify(value))
      fs.writeFileSync(output + '-transport.json', JSON.stringify({ exitCode: 0, closedObserved: true }))
      return { status: 0 }
    }
    const result = collectFormal({ bridgeExec: 'operator.mjs', target, request: { slot }, run })
    assert.equal(result.status, 'READ_ONLY_COLLECTED')
    assert.deepEqual(JSON.parse(fs.readFileSync(target)).files, originals)
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
})
