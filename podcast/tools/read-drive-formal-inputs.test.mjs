import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import childProcess, { spawnSync } from 'node:child_process'
import { syncBuiltinESMExports } from 'node:module'
import { fileURLToPath } from 'node:url'
import { chunkPlan, assembleBatch, collectFormal, CHUNK_BYTES, BATCH_BYTES } from './read-drive-formal-inputs.mjs'
import { buildSession, INBOX, PACKET_ID } from './prepare-drive-session.mjs'
import { buildCardMaterials } from './lib/drive-session/card-materials.mjs'
process.env.PODCAST_PYTHON_BIN ??= spawnSync('which', ['python3'], { encoding: 'utf8' }).stdout.trim()
const sha = raw => crypto.createHash('sha256').update(raw).digest('hex')
const identity = { 'instance/name': 'jcv-dev', 'instance/id': '6713727124463636319', 'project/project-id': 'jcv-dev-joyce-20260605' }
const row = (path, raw) => ({ path, bytes: raw.length, sha256: sha(raw), base64: raw.toString('base64') })

test('JP-7 Mac collector reads and rechecks the EP78 source without starting the Bridge', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jp7-mac-'))
  try {
    // TEST-ONLY layer: <tmp>/Volumes/JCV-Projects stands in for the approved SSD. The reader's
    // fixed root and reviewed volume pin are rebound after its source; Darwin, the mount answer,
    // ioreg, diskutil and the launcher's directory pin are injected. lstat/fstat, git and hashes are real.
    const home = path.join(dir, 'home'), volume = path.join(fs.realpathSync(dir), 'Volumes/JCV-Projects')
    const clone = path.join(volume, 'runtime/jcv-podcast'), formal = path.join(clone, 'podcast')
    fs.mkdirSync(formal, { recursive: true, mode: 0o755 })
    spawnSync('git', ['init', '-q', clone], { env: { PATH: '/usr/bin:/bin', GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', HOME: dir } })
    for (const p of [volume, path.dirname(clone), clone, formal]) fs.chmodSync(p, 0o755)
    const volumeUuid = '0fedcba9-8765-4321-8fed-cba987654321'
    const uuidSha = value => sha(Buffer.from(value.replaceAll('-', ''), 'hex'))
    const config = path.join(home, '.config/jcv-podcast/dev-hosts.json')
    const uuid = '01234567-89ab-4cde-8123-456789abcdef'
    const request = { episode: 'auto', slot: 'fri', air_date: '2026-12-04', require_active: true }
    const entry = { episode: 78, air_date: request.air_date, slot_type: 'fri', status: 'in_production' }
    function write(base, relative, value, mode = 0o600) {
      const dest = path.join(base, relative)
      fs.mkdirSync(path.dirname(dest), { recursive: true, mode: 0o700 })
      fs.writeFileSync(dest, JSON.stringify(value), { mode })
    }
    write(home, '.config/jcv-podcast/dev-hosts.json', { mac_io_platform_uuids: [uuid] })
    write(formal, 'episode-registry.json', { active_episode: 'ep78', episodes: {
      ep78: entry, ep76: { episode: 76, air_date: '2026-11-27', slot_type: 'fri', status: 'published' },
    } })
    write(formal, 'ep76/published-calls.json', { episode: 'ep76', source: 'owner-ruled-card', verdict_source: 'recorded' })
    const original = 'ep78/editorial-intake-sources/research/research-news.json'
    const value = { episode: 'ep78', as_of_date: request.air_date, synthetic: true }
    write(formal, original, value)
    write(formal, 'ep78/cowork/brief.research.json', { episode: 'ep78', air_date: request.air_date,
      slot_type: 'fri', phase: 'research', required_inputs: [row(original, Buffer.from(JSON.stringify(value)))] })
    let qualified = true, failOnce = false, mounted = true, ownership = false, clonePin = null
    const before = fs.readFileSync(path.join(formal, original))
    const testPython = process.env.PODCAST_PYTHON_BIN
    assert.ok(testPython.startsWith('/'))
    const commands = []
    const run = (bin, args, opts) => {
      assert.equal(bin, testPython)
      assert.deepEqual(args, ['-I', '-'])
      commands.push(bin)
      const marker = '\nprint(json.dumps(mac_stage('
      assert.equal(opts.input.split(marker).length, 2)
      const rebound = opts.input.replace(marker, `
MAC_FORMAL_VOLUME = Path(${JSON.stringify(volume)})
MAC_FORMAL_CLONE = Path(${JSON.stringify(clone)})
MAC_FORMAL_ROOT = Path(${JSON.stringify(formal)})
MAC_FORMAL_VOLUME_UUID_SHA256 = ${JSON.stringify(uuidSha(volumeUuid))}` + marker)
      // Inject OS responses only. All reads, validation and hashes hit the real fixture.
      const osResponses = `
import errno, os, pathlib, platform, pwd, stat, subprocess, types, urllib.request
platform.system = lambda: "Darwin"
os.environ["JCV_FEED_FORMAL_DIRECTORY_PIN"] = ${JSON.stringify(clonePin ?? `clone=${fs.lstatSync(clone).ino}`)}
pwd.getpwuid = lambda uid: types.SimpleNamespace(pw_dir=${JSON.stringify(home)})
native_output = subprocess.check_output
def fixture_output(command, **kwargs):
    if command[0] == "/usr/sbin/ioreg":
        return '"IOPlatformUUID" = "${qualified ? uuid : '01234567-89ab-4cde-8123-456789abcdee'}"'
    if command[0] == "/usr/sbin/diskutil":
        import plistlib
        return plistlib.dumps({"MountPoint": ${JSON.stringify(volume)}, "FilesystemType": "apfs",
                               "GlobalPermissionsEnabled": ${ownership ? 'True' : 'False'}, "VolumeUUID": ${JSON.stringify(volumeUuid)}})
    if ${process.platform === 'linux' ? 'True' : 'False'} and command[0] == "/bin/ls":
        # GNU ls lacks the Darwin ACL flag; use real fixture mode for this mock.
        return stat.filemode(pathlib.Path(command[-1]).lstat().st_mode) + " fixture\\n"
    return native_output(command, **kwargs)
subprocess.check_output = fixture_output
native_open = os.open
def fixture_open(file, flags, *args, **kwargs):
    if ${failOnce ? 'True' : 'False'} and file == "research-news.json":
        raise OSError(errno.EAGAIN, "fixture detail must not enter receipts")
    return native_open(file, flags, *args, **kwargs)
os.open = fixture_open
native_ismount = os.path.ismount
os.path.ismount = lambda p: (${mounted ? 'True' : 'False'} and str(p) == ${JSON.stringify(volume)}) or native_ismount(p)
def forbidden(*args, **kwargs):
    raise AssertionError("legacy cloud must not be contacted")
urllib.request.urlopen = forbidden
`
      return spawnSync(bin, args, { ...opts, input: osResponses + rebound })
    }
    const target = path.join(dir, 'snapshot.json')
    const collected = collectFormal({ macLocal: true, target, request, run, formalRoot: formal })
    const snapshot = JSON.parse(fs.readFileSync(target))
    assert.equal(collected.status, 'READ_ONLY_COLLECTED')
    assert.equal(snapshot.episode, 'ep78')
    assert.equal(snapshot.identity.kind, 'mac-local/v1')
    assert.equal(snapshot.identity.root, formal)
    assert.equal(snapshot.identity.volume_uuid_sha256, uuidSha(volumeUuid))
    assert.deepEqual(snapshot.files.find(x => x.path === original).sha256, sha(before))
    assert.deepEqual(fs.readFileSync(path.join(formal, original)), before)
    assert.deepEqual(commands, [testPython, testPython, testPython])
    assert.equal(collected.models, 0)
    assert.equal(collected.writes, 0)
    const out = path.join(dir, 'packet'), options = { macLocal: true, dataAsOf: request.air_date, formalRoot: formal }
    // Without the test seam the production root is exact: a fixture identity is not formal.
    assert.throws(() => buildSession({ macLocal: true, dataAsOf: request.air_date, snapshot, out: path.join(dir, 'no-seam') }),
      /CURRENT_WRITABLE_FORMAL_EPISODE_REQUIRED/u)
    const result = buildSession({ ...options, snapshot, out })
    assert.equal(result.core_ready, true)
    const manifest = JSON.parse(fs.readFileSync(result.manifest))
    const last = manifest.files.at(-1), packet = fs.readFileSync(last.local_path)
    const start = manifest.files.find(row => row.file_name === 'START-HERE-EP78.md')
    assert.equal(last.file_id, PACKET_ID)
    assert.equal(last.folder_id, INBOX)
    assert.equal(last.operation, 'update')
    assert.equal(last.publish_last, true)
    assert.ok(start && start.folder_id === INBOX && !start.publish_last)
    const note = fs.readFileSync(start.local_path, 'utf8')
    assert.match(note, /# EP78 原料/u)
    assert.match(note, /資料截至 2026-12-04\(Fri\)/u)
    assert.match(note, /來源 mac-local\/v1/u)
    assert.deepEqual(JSON.parse(packet), { episode: 'ep78', air_date: '2026-12-04', slot: 'fri',
      data_as_of: '2026-12-04', phase: 'writing', feed_number: 1 })
    assert.throws(() => buildSession({ ...options, snapshot, out }), /OUTPUT_EXISTS_USE_NEW_ATTEMPT/u)
    assert.equal(sha(fs.readFileSync(last.local_path)), sha(packet))
    assert.equal(fs.readFileSync(start.local_path, 'utf8'), note)
    assert.throws(() => buildSession({ ...options, snapshot: { ...snapshot, identity }, out: path.join(dir, 'cloud-packet') }),
      /CURRENT_WRITABLE_FORMAL_EPISODE_REQUIRED/u)
    t.diagnostic('SSD fixture · ' + JSON.stringify(JSON.parse(packet)))
    t.diagnostic(note.split('\n').slice(0, 3).join(' ').trim() + ' · SHA256 ' + sha(note))
    const negative = (label, req, code, episode) => {
      const out = path.join(dir, label + '.json')
      assert.throws(() => collectFormal({ macLocal: true, target: out, request: req, run, formalRoot: formal }), /FORMAL_READER_FAILED/u)
      const failure = JSON.parse(fs.readFileSync(path.join(dir, label + '-error.json')))
      assert.equal(failure.reason, code)
      assert.equal(failure.episode, episode)
      assert.equal(failure.external_mutations, 0)
      assert.equal(fs.existsSync(out), false)
      return failure
    }
    negative('wrong-day', { ...request, episode: 'ep78', air_date: '2026-11-27' }, 'REGISTRY_DATE_OR_SLOT_MISMATCH', null)
    failOnce = true
    const temporary = negative('temporary', request, 'LOCAL_SOURCE_IO_EAGAIN', 'ep78')
    assert.equal(temporary.temporary, true)
    assert.equal(temporary.closedObserved, true)
    assert.ok(!JSON.stringify(temporary).includes('fixture detail'))
    failOnce = false
    fs.writeFileSync(path.join(formal, original), '{}')
    negative('corrupt', request, 'SOURCE_REFERENCE_BINDING_MISMATCH: ' + original, 'ep78')
    fs.writeFileSync(path.join(formal, original), before)
    qualified = false
    negative('unqualified', request, 'DEVELOPMENT_HOST_REQUIRED', null)
    qualified = true
    mounted = false
    negative('unmounted-volume', request, 'FORMAL_MAC_VOLUME_NOT_MOUNTED', null)
    mounted = true
    // Single-account model: the approved volume with ownership disabled is valid; a wrong directory pin is not.
    clonePin = `clone=${fs.lstatSync(clone).ino + 1}`
    negative('directory-pin-mismatch', request, 'FORMAL_MAC_DIRECTORY_PIN_MISMATCH', null)
    clonePin = null
    fs.writeFileSync(path.join(clone, '.git/objects/info/alternates'), '/Volumes/JCV-Projects/app/jcv-podcast/.git/objects\n')
    negative('shared-clone', request, 'FORMAL_MAC_CLONE_NOT_INDEPENDENT', null)
    fs.unlinkSync(path.join(clone, '.git/objects/info/alternates'))
    assert.throws(() => buildSession({ ...options, snapshot: { ...snapshot, identity: { ...snapshot.identity,
      root: path.join(home, 'app/jcv-podcast/podcast') } }, out: path.join(dir, 'old-root-packet') }),
      /CURRENT_WRITABLE_FORMAL_EPISODE_REQUIRED/u)
    fs.unlinkSync(path.join(formal, original))
    const outside = path.join(dir, 'outside.json')
    fs.writeFileSync(outside, '"not a source"')
    fs.symlinkSync(outside, path.join(formal, original))
    negative('linked-original', request, 'SOURCE_REQUIRED_SYMLINK: ' + original, 'ep78')
    fs.unlinkSync(path.join(formal, original))
    const missing = path.join(dir, 'missing.json')
    collectFormal({ macLocal: true, target: missing, request, run, formalRoot: formal })
    const incomplete = JSON.parse(fs.readFileSync(missing))
    assert.ok(incomplete.gaps.includes(original + ':missing'))
    const missingResult = buildSession({ ...options, snapshot: incomplete, out: path.join(dir, 'incomplete') })
    assert.equal(missingResult.status, 'NOT_READY')
    assert.equal(missingResult.manifest, null)
    assert.ok(missingResult.core_gaps.includes(original + ': missing/empty required original'))
    t.diagnostic(missingResult.status + ' · ' + missingResult.core_gaps.join('; '))
    assert.throws(() => collectFormal({ macLocal: true, target, request, run, formalRoot: formal }), /OUTPUT_EXISTS/u)
    assert.equal(fs.lstatSync(config).mode & 0o777, 0o600)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('JP-137 reader rejects a missing interpreter before collection on every platform', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jp137-reader-'))
  const saved = process.env
  const alert = t.mock.method(childProcess, 'spawnSync', () => ({ status: 0 }))
  syncBuiltinESMExports()
  try {
    const missing = path.join(dir, 'missing-python')
    const request = { episode: 'auto', slot: 'fri', air_date: '2026-12-04', require_active: true }
    for (const disabled of [false, true]) {
      process.env = { ...saved, PODCAST_PYTHON_BIN: missing }
      if (disabled) process.env.PODCAST_DISABLE_TELEGRAM_ALERT = '1'
      else delete process.env.PODCAST_DISABLE_TELEGRAM_ALERT
      alert.mock.resetCalls()
      const run = () => assert.fail('must stop before launching Python')
      assert.throws(() => collectFormal({ macLocal: true, target: path.join(dir, 'out.json'), request, run }),
        { code: 'PINNED_PYTHON_MISSING', pythonPath: missing })
      assert.equal(alert.mock.callCount(), disabled ? 0 : 1)
      if (!disabled) assert.match(alert.mock.calls[0].arguments[1][0], /send-ops-alert\.mjs$/u)
    }
  } finally {
    process.env = saved
    alert.mock.restore()
    syncBuiltinESMExports()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('JP-7 Mac CLI refuses the retired cloud route before executing an operator', { skip: process.platform !== 'darwin' }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jp7-legacy-'))
  try {
    const operator = path.join(dir, 'operator.mjs'), touched = path.join(dir, 'touched')
    fs.writeFileSync(operator, 'import fs from "node:fs"; fs.writeFileSync(' + JSON.stringify(touched) + ', "")')
    const result = spawnSync(process.execPath, [fileURLToPath(new URL('./read-drive-formal-inputs.mjs', import.meta.url)),
      '--bridge-exec', operator, '--out', path.join(dir, 'snapshot.json'), '--air-date', '2026-12-04', '--slot', 'fri'],
    { encoding: 'utf8', timeout: 5000 })
    assert.notEqual(result.status, 0)
    assert.match(result.stderr, /LEGACY_CLOUD_FEED_DISABLED_ON_MAC/u)
    assert.equal(fs.existsSync(touched), false)
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
})
test('Mac collector, prepare and cards refuse outputs inside the pinned SSD formal clone before any write', () => {
  const runtime = '/Volumes/JCV-Projects/runtime/jcv-podcast'
  const existed = fs.existsSync(runtime)
  const request = { episode: 'auto', slot: 'fri', air_date: '2026-12-11', require_active: true }
  const run = () => { throw Error('reader must not start') }
  for (const target of [runtime + '/podcast/snapshot.json', runtime + '.json/../jcv-podcast/out.json', runtime])
    assert.throws(() => collectFormal({ macLocal: true, target: path.resolve(target), request, run }), /FORMAL_OUTPUT_INSIDE_RUNTIME/u)
  assert.throws(() => buildSession({ macLocal: true, dataAsOf: '2026-12-11', snapshot: {}, out: runtime + '/podcast/packet' }), /FORMAL_OUTPUT_INSIDE_RUNTIME/u)
  assert.throws(() => buildCardMaterials({ snapshot: {}, out: runtime + '/cards' }), /FORMAL_OUTPUT_INSIDE_RUNTIME/u)
  // The real reader process cannot be relocated: only an injected test runner may pass formalRoot.
  assert.throws(() => collectFormal({ macLocal: true, target: path.join(os.tmpdir(), 'never.json'), request, formalRoot: '/tmp/x/podcast' }), /FORMAL_ROOT_OVERRIDE_DENIED/u)
  assert.equal(fs.existsSync(runtime), existed)
})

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
test('JP-40 352 MiB transport backstop: limit -1 / equal pass, +1 stops with SOURCE_CAPACITY_EXCEEDED and MiB', () => {
  const MiB = 1024 * 1024
  const rows = last => [...Array.from({ length: 10 }, (_, i) => ({ path: `ep82/research-${i}.pdf`, bytes: 32 * MiB, sha256: 'a'.repeat(64) })),
    { path: 'ep82/research-last.pdf', bytes: last, sha256: 'b'.repeat(64) }]
  assert.ok(chunkPlan(rows(32 * MiB - 1)).length > 0)   // 352 MiB - 1
  assert.ok(chunkPlan(rows(32 * MiB)).length > 0)       // exactly 352 MiB
  assert.throws(() => chunkPlan([...rows(32 * MiB), { path: 'ep82/one-more.json', bytes: 1, sha256: 'c'.repeat(64) }]),
    error => error.message === 'SOURCE_CAPACITY_EXCEEDED: ep82/one-more.json (352.1/352.0 MiB)')
  assert.throws(() => chunkPlan([...rows(32 * MiB), { path: 'ep82/' + 'x'.repeat(390) + '.json', bytes: 1, sha256: 'c'.repeat(64) }]),
    error => error.message === 'SOURCE_CAPACITY_EXCEEDED: (352.1/352.0 MiB)')
})

test('JP-40 a bound plan over 352 MiB stops through the existing local witness, never LOCAL_SOURCE_RESULT_UNPROVED', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jp40-capacity-'))
  try {
    const MiB = 1024 * 1024
    const formal = path.join(dir, 'Volumes/JCV-Projects/runtime/jcv-podcast/podcast')
    const request = { episode: 'auto', slot: 'fri', air_date: '2026-12-18', require_active: true }
    const plan = (files, airDate = request.air_date) => ({
      identity: { kind: 'mac-local/v1', host_uuid_sha256: 'a'.repeat(64), volume_uuid_sha256: 'b'.repeat(64), root: formal },
      writes: 0, models: 0, episode: 'ep82', active_episode: 'ep82',
      registry_entry: { air_date: airDate, slot_type: 'fri', status: 'in_production' }, files, gaps: [], card_gaps: [] })
    const over = [...Array.from({ length: 11 }, (_, i) => ({ path: `ep82/research-${i}.pdf`, bytes: 32 * MiB, sha256: 'a'.repeat(64) })),
      { path: 'ep82/cowork/brief.research.json', bytes: 1, sha256: 'c'.repeat(64) }]
    const stages = []
    const runFor = value => (bin, args, opts) => {
      stages.push(opts.input.split('\nprint(json.dumps(mac_stage(').at(-1).split(',')[0])
      return { status: 0, stdout: JSON.stringify({ data: value }) }
    }
    const target = path.join(dir, 'snapshot.json')
    assert.throws(() => collectFormal({ macLocal: true, target, request, run: runFor(plan(over)), formalRoot: formal }),
      /^Error: FORMAL_READER_FAILED: plan: SOURCE_CAPACITY_EXCEEDED: ep82\/cowork\/brief\.research\.json \(352\.1\/352\.0 MiB\)$/u)
    assert.deepEqual(stages, ['"plan"'])   // stopped before any batch read
    assert.equal(fs.existsSync(target), false)
    const failure = JSON.parse(fs.readFileSync(path.join(dir, 'snapshot-error.json')))
    assert.equal(failure.reason, 'SOURCE_CAPACITY_EXCEEDED: ep82/cowork/brief.research.json (352.1/352.0 MiB)')
    assert.equal(failure.episode, 'ep82')   // the bound episode, like the reader's own capacity stop
    assert.equal(failure.rejected_by, 'collector_transport_capacity')
    // The feed waiter accepts the witness as-is: same code and MiB, no retry.
    const waiter = fileURLToPath(new URL('./wait-drive-session.py', import.meta.url))
    const check = spawnSync('python3', ['-I', '-c', `
import importlib.util, json, sys
from pathlib import Path
spec = importlib.util.spec_from_file_location('waiter', sys.argv[1]); m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
print(json.dumps(m.mac_read_failure(Path(sys.argv[2]), '2026-12-18', 'fri', 'auto')))`, waiter, target], { encoding: 'utf8' })
    assert.equal(check.status, 0, check.stderr)
    assert.deepEqual(JSON.parse(check.stdout), ['SOURCE_CAPACITY_EXCEEDED: ep82/cowork/brief.research.json (352.1/352.0 MiB)', 'ep82', false])
    // A path the diagnostic redaction would change keeps only the usage, so the MiB still arrives.
    for (const [name, last] of [['bearer', 'ep82/Bearer a.json'], ['auth', 'ep82/authorization=overview.json']]) {
      const out = path.join(dir, name + '.json')
      assert.throws(() => collectFormal({ macLocal: true, target: out, request, formalRoot: formal,
        run: runFor(plan([...over.slice(0, -1), { path: last, bytes: 1, sha256: 'c'.repeat(64) }])) }),
      /FORMAL_READER_FAILED: plan: SOURCE_CAPACITY_EXCEEDED: \(352\.1\/352\.0 MiB\)$/u)
      assert.equal(JSON.parse(fs.readFileSync(path.join(dir, name + '-error.json'))).reason, 'SOURCE_CAPACITY_EXCEEDED: (352.1/352.0 MiB)')
    }
    // An unbound plan keeps its original binding stop, even when it is also over capacity.
    const unbound = path.join(dir, 'unbound.json')
    assert.throws(() => collectFormal({ macLocal: true, target: unbound, request, run: runFor(plan(over, '2026-12-11')), formalRoot: formal }),
      /FORMAL_LOCAL_PLAN_BINDING_MISMATCH/u)
    assert.equal(fs.existsSync(path.join(dir, 'unbound-error.json')), false)
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
})
