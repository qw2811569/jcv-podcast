import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { spawn, spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { StringDecoder } from 'node:string_decoder'

// Root's same-version FULL regression selectors (no filtering):
// podcast/tools/lib/podcast-web-session.test.mjs
// podcast/tools/lib/podcast-source-freeze.test.mjs
// plus original writer.contract/json.contract and this nine-case supplement.
// Static imports of those two FULL suites at 253d09f4 total 109 Git blobs;
// only podcast-source-freeze.test.mjs is absent from original 157 pins. This
// is a literal-import inventory, not a claim of complete runtime file IO.
// readRegularIn callers: provision/resolve authority; packet export/read;
// readJsonIfPresent/loadReservations; readBlob/loadRevisionContext/readJournal;
// validateLineage/completeRevision -> stage/read lineage/cutover consumers.

const HERE = path.dirname(fileURLToPath(import.meta.url))
const PROJECT_ROOT = path.resolve(HERE, '../../..')
const WORKER = path.resolve(HERE, '../testlib/native-writer-acceptance-worker.mjs')
const EXPECTED_FILE = path.resolve(HERE, '../../review/system-completion-2026-10-26/desktop-ready/cloud-workorders/desktop-k-acceptance-supplement.json')
const EXPECTED_BYTES = fs.readFileSync(EXPECTED_FILE)
const EXPECTED = JSON.parse(EXPECTED_BYTES.toString('utf8'))
const IDS = ['KA-GOLDEN-FIXTURE', 'KA-OWNED-INPUT', 'KA-EXACT-FROZEN-FRAMES', 'KA-NORMAL-TODAY',
  'KA-SLOT-DRIFT', 'KA-VALID-OUTER-TAMPER', 'KA-TYPED-IDENTITY', 'KA-AUTHORITY-FS-GUARD', 'KA-GIT-BOUND']
const RealDate = Date
const utc = () => new RealDate().toISOString()
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
const jsonBytes = value => Buffer.from(JSON.stringify(value, null, 2) + '\n')
const writeJson = (file, value) => fs.writeFileSync(file, jsonBytes(value))
const requestId = () => utc().replace(/[-:]/gu, '').slice(0, 15) + 'Z-' + crypto.randomBytes(8).toString('hex')
const cancelValue = reason => ({ schema: 'podcast-native-writer-cancel/v1', reason })
const delay = ms => new Promise(resolve => setTimeout(resolve, ms))
function boundedWait(promise, timeout) {
  let timer
  return Promise.race([promise, new Promise(resolve => { timer = setTimeout(() => resolve(null), timeout) })])
    .finally(() => clearTimeout(timer))
}
class HarnessError extends Error {}
class ProductViolation extends Error {}
const errorValue = error => ({ name: error?.name, code: error?.code, message: String(error?.message ?? error),
  stack: error?.stack, cause: error?.cause ? String(error.cause.message ?? error.cause) : null })
function metadataRef(file) { const raw = fs.readFileSync(file); return { path: file, bytes: raw.length, sha256: sha(raw) } }
function inventory(root) {
  const rows = []
  function visit(file, relative) {
    let stat
    try { stat = fs.lstatSync(file) } catch (error) {
      if (error.code === 'ENOENT') { rows.push({ path: relative, type: 'absent' }); return }
      throw error
    }
    const row = { path: relative, dev: stat.dev, ino: stat.ino, mode: stat.mode, nlink: stat.nlink,
      size: stat.size, mtimeMs: stat.mtimeMs, ctimeMs: stat.ctimeMs }
    if (stat.isSymbolicLink()) Object.assign(row, { type: 'symlink', target: fs.readlinkSync(file) })
    else if (stat.isDirectory()) {
      rows.push({ ...row, type: 'directory' })
      for (const name of fs.readdirSync(file).sort()) visit(path.join(file, name), relative === '.' ? name : relative + '/' + name)
      return
    } else if (stat.isFile()) Object.assign(row, { type: 'file', ...metadataRef(file) }, { path: relative })
    else row.type = stat.isFIFO() ? 'fifo' : 'special'
    rows.push(row)
  }
  visit(root, '.'); return rows
}
function processIdentity(pid) {
  try {
    const start = () => { const raw = fs.readFileSync('/proc/' + pid + '/stat', 'utf8'); return raw.slice(raw.lastIndexOf(')') + 2).split(' ')[19] }
    const before = start(); const raw = fs.readFileSync('/proc/' + pid + '/cmdline'); const after = start()
    if (!before || before !== after) return null
    return { pid, startTicks: before, argv: raw.toString('utf8').split('\0').filter(Boolean),
      cmdlineBase64: raw.toString('base64'), observedUtc: utc() }
  } catch { return null }
}
class Worker {
  constructor(context, payload) {
    this.context = context; this.number = ++context.workerCount; this.events = []; this.stdout = []; this.stderr = []
    this.prefix = 'workers/' + String(this.number).padStart(3, '0')
    const budgetKey = { 'acceptance-owned': 'owned_finish_ms', 'acceptance-frames': 'frames_finish_ms' }[payload.operation] ?? 'worker_finish_ms'
    this.finishBudget = limit(budgetKey) // Fixed semantic call budget, never a payload timeout override.
    this.input = path.join(context.directory, this.prefix + '.input.json')
    context.artifact(this.prefix + '.input.json', payload)
    this.argv = [process.execPath, WORKER, this.input]; this.startedUtc = utc()
    const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')))
    if (payload.testPathPrefix) env.PATH = payload.testPathPrefix + path.delimiter + (env.PATH ?? '')
    this.child = spawn(process.execPath, [WORKER, this.input], { cwd: PROJECT_ROOT, stdio: ['pipe', 'pipe', 'pipe'], env })
    context.children.add(this)
    this.pid = this.child.pid
    // Register exit/close/error before any fallible readback or await.
    this.exitPromise = new Promise(resolve => {
      this.child.once('exit', (code, signal) => { this.exit = { code, signal, at: utc() }; resolve(this.exit) })
      this.child.once('error', error => { this.spawnError = errorValue(error); resolve({ error: this.spawnError }) })
    })
    this.closePromise = new Promise(resolve => this.child.once('close', (code, signal) => {
      this.closed = { code, signal, at: utc() }; resolve(this.closed)
    }))
    this.child.stdin.on('error', error => { this.stdinError = errorValue(error) })
    const decoder = new StringDecoder('utf8'); let pending = ''
    const lines = text => {
      pending += text
      while (pending.includes('\n')) {
        const at = pending.indexOf('\n'); const line = pending.slice(0, at); pending = pending.slice(at + 1)
        try { this.events.push(JSON.parse(line)) } catch { this.events.push({ event: 'NON_JSON_STDOUT', line }) }
      }
    }
    this.child.stdout.on('data', bytes => { this.stdout.push(Buffer.from(bytes)); lines(decoder.write(bytes)) })
    this.child.stdout.on('end', () => { lines(decoder.end()); if (pending) this.events.push({ event: 'NON_JSON_TAIL', line: pending }) })
    this.child.stderr.on('data', bytes => this.stderr.push(Buffer.from(bytes)))
    this.initialIdentity = this.pid ? processIdentity(this.pid) : null
  }
  async start() {
    const deadline = RealDate.now() + limit('worker_ready_ms')
    while (!this.events.some(row => row.event === 'WORKER_READY') && !this.closed && !this.spawnError && RealDate.now() < deadline) await delay(10)
    this.ready = this.events.find(row => row.event === 'WORKER_READY')
    this.passiveIdentity = this.pid ? processIdentity(this.pid) : null
    if (!this.ready || !this.passiveIdentity?.startTicks) throw new HarnessError('worker READY/passive OS identity missing')
    this.startTicks = this.passiveIdentity.startTicks
    if (!this.initialIdentity?.startTicks || this.initialIdentity.startTicks !== this.startTicks ||
        this.passiveIdentity.argv.length !== this.argv.length || this.passiveIdentity.argv.some((value, at) => value !== this.argv[at]) ||
        this.ready.pid !== this.pid || String(this.ready.startTicks) !== this.startTicks) throw new HarnessError('worker OS cmdline/startTicks mismatch')
    this.child.stdin.write('S'); return this
  }
  async waitEvent(predicate, timeout) {
    const deadline = RealDate.now() + timeout
    while (RealDate.now() < deadline) {
      const row = this.events.find(predicate)
      if (row) return row
      if (this.closed || this.spawnError) return null
      await delay(10)
    }
    return null
  }
  async finish(timeout = this.finishBudget) {
    const closed = await boundedWait(this.closePromise, timeout)
    const harness = this.events.find(row => row.event === 'HARNESS_ERROR')
    if (harness || this.spawnError) throw new HarnessError('actual worker harness failure: ' + JSON.stringify(harness ?? this.spawnError))
    if (!closed) {
      if (!this.events.some(row => row.event === 'API_ENTER' || typeof row.event === 'string' && row.event.endsWith('_ATTEMPT'))) throw new HarnessError('worker timed out before a true attempt')
      throw new ProductViolation('actual public attempt did not return before bounded wait')
    }
    if (closed.code !== 0 || closed.signal) throw new HarnessError('worker exited without successful protocol footer: ' + JSON.stringify(closed))
    const result = this.events.findLast(row => row.event === 'RESULT')
    if (!result) throw new HarnessError('actual RESULT missing')
    return result
  }
  async stop(signal) {
    this.killAttempts ??= []
    if (!this.closed && !this.spawnError && this.child.exitCode === null && this.child.signalCode === null) {
      const current = processIdentity(this.pid)
      const identity = this.passiveIdentity ?? this.initialIdentity
      if (!identity?.startTicks || !current || current.startTicks !== identity.startTicks ||
          current.argv.length !== this.argv.length || current.argv.some((value, at) => value !== this.argv[at])) throw new HarnessError('refuse kill of unverified pid/argv')
      this.killAttempts.push({ at: utc(), signal, identity: current, sent: this.child.kill(signal) })
    }
    if (!await boundedWait(this.closePromise, 2000)) throw new HarnessError('own worker not reaped')
  }
  async cleanup() {
    try {
      if (!this.closed && !this.spawnError) {
        try { await this.stop('SIGTERM') } catch (error) { this.cleanupPrimary = errorValue(error); await this.stop('SIGKILL') }
      }
    } finally {
      this.context.bytes(this.prefix + '.stdout.bin', Buffer.concat(this.stdout))
      this.context.bytes(this.prefix + '.stderr.bin', Buffer.concat(this.stderr))
      this.context.artifact(this.prefix + '.json', { pid: this.pid, argv: this.argv, startedUtc: this.startedUtc,
        initialIdentity: this.initialIdentity, passiveIdentity: this.passiveIdentity, ready: this.ready, exit: this.exit,
        closed: this.closed, spawnError: this.spawnError, stdinError: this.stdinError, cleanupPrimary: this.cleanupPrimary,
        killAttempts: this.killAttempts, events: this.events })
    }
  }
}
class Context {
  constructor(id) {
    this.id = id; this.children = new Set(); this.fixtures = []; this.artifacts = new Set(); this.trace = []; this.errors = []; this.workerCount = 0; this.startedUtc = utc()
    const root = process.env.PODCAST_NATIVE_PROOF_ROOT
    if (!root || !path.isAbsolute(root)) throw new HarnessError('absolute PODCAST_NATIVE_PROOF_ROOT required')
    this.proofRoot = fs.realpathSync(root); this.directory = path.join(this.proofRoot, id)
    fs.mkdirSync(this.directory, { mode: 0o700 })
  }
  bytes(name, bytes) {
    if (!name || path.isAbsolute(name) || name.split('/').some(part => !part || part === '.' || part === '..' || part === '.git')) throw new HarnessError('unsafe proof path')
    const file = path.join(this.directory, name)
    fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 }); fs.writeFileSync(file, bytes, { mode: 0o600 }); this.artifacts.add(name)
  }
  artifact(name, value) { this.bytes(name, jsonBytes(value)) }
  async worker(payload) {
    const child = new Worker(this, payload)
    try { return await child.start() } catch (primary) {
      try { await child.cleanup() } catch (error) { this.errors.push({ label: 'worker startup cleanup', harness: true, primary: errorValue(primary), error: errorValue(error) }) }
      throw primary
    }
  }
  async check(label, action) {
    try { await action() } catch (error) { this.errors.push({ label, harness: error instanceof HarnessError, error: errorValue(error) }) }
  }
  async call(payload) {
    const child = new Worker(this, payload)
    let primary
    try { await child.start(); const result = await child.finish(); this.trace.push({ payload, result }); return result }
    catch (error) { primary = error; throw error }
    finally {
      try { await child.cleanup() } catch (error) {
        this.errors.push({ label: 'call cleanup', harness: true, error: errorValue(error), primary: primary ? errorValue(primary) : null })
        if (!primary) throw error
      }
    }
  }
  async fixture(t, { airDate, mode = 'future-prepare' } = {}) {
    try {
      const [{ genuineEpisode }, { provisionWebNormalAuthority, resolveLineageAuthority }, { loadEpisodeContract }] = await Promise.all([
        import('./podcast-web-session.test.mjs'), import('./podcast-web-session.mjs'), import('./episode-contract.mjs'),
      ])
      const originalFixture = genuineEpisode(t, 'wed', { stopAt: 'raw', episodeNumber: 58 })
      const f = { ...originalFixture, workspace: path.resolve(originalFixture.root, '../../..') }
      this.fixtures.push(f)
      f.registryFile = path.join(f.root, 'episode-registry.json')
      const registry = JSON.parse(fs.readFileSync(f.registryFile, 'utf8')); const entry = registry.episodes[f.ep]
      if (!airDate) {
        const date = new RealDate(RealDate.now() + 3 * 86400000)
        while (date.getUTCDay() !== 3) date.setUTCDate(date.getUTCDate() + 1)
        airDate = date.toISOString().slice(0, 10)
      }
      Object.assign(entry, { air_date: airDate, weekday: 'wed', slot_type: 'wed', status: 'planned' })
      registry.active_episode = f.ep; writeJson(f.registryFile, registry)
      const repo = path.dirname(f.root); f.repo = repo; const git = []
      for (const args of [['init', '-q'], ['remote', 'add', 'origin', 'https://github.com/qw2811569/jcv-podcast.git']]) {
        const start = utc(); const result = spawnSync('/usr/bin/git', ['-C', repo, ...args], {
          encoding: 'utf8', env: Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_'))), timeout: 5000,
        })
        git.push({ argv: ['/usr/bin/git', '-C', repo, ...args], pid: result.pid, startedUtc: start, endedUtc: utc(),
          exit: result.status, signal: result.signal, stdout: result.stdout, stderr: result.stderr, error: result.error ? errorValue(result.error) : null })
        if (result.error || result.status !== 0) throw new HarnessError('isolated original-origin git setup failed')
      }
      f.provision = provisionWebNormalAuthority({ podcastDir: f.root, approvedBy: 'local-acceptance-fixture', approvedAt: utc() })
      const authority = resolveLineageAuthority({ podcastDir: f.root })
      if (f.provision.status !== 'AUTHORITY_PROVISIONED' || authority.status !== 'AUTHORITY_BOUND') throw new HarnessError('original authority provision/read did not succeed')
      f.authority = authority.root; f.bindingId = authority.binding_id; f.base = path.join(authority.root, 'native-writer')
      f.contract = loadEpisodeContract({ podcastDir: f.root, episodeArg: 'auto' })
      f.request = { schema: 'podcast-native-writer-request/v1', request_id: requestId(), episode: f.number, air_date: airDate, slot_type: 'wed', mode }
      f.subjectId = sha(Buffer.from(`normal-author:${f.ep}:${airDate}:wed`, 'utf8'))
      this.artifact('fixture-' + this.fixtures.length + '.json', { root: f.root, workspace: f.workspace, git, provision: f.provision,
        authority, request: f.request, originalFactory: 'genuineEpisode(t, wed, {stopAt: raw, episodeNumber: 58})',
        contract: { episode: f.contract.episode, registry: f.contract.registry }, initialInventory: inventory(f.workspace) })
      return f
    } catch (cause) { throw new HarnessError('genuine/provision fixture failed: ' + cause.message, { cause }) }
  }
  async checkpoint(t) {
    const f = await this.fixture(t)
    f.reserve = success(await api(this, f, 'request', { request: f.request }), 'WRITER_RESERVED')
    f.writerRef = f.reserve.writer_ref
    f.read = success(await api(this, f, 'read', { writerRef: f.writerRef }), 'WRITER_READ')
    this.artifact('checkpoint-' + this.fixtures.length + '.json', { reserve: f.reserve, read: f.read })
    return f
  }
  snapshot(label, f) { const rows = inventory(f.base); this.artifact(label + '.json', { root: f.base, entries: rows }); return rows }
  async persist(primary, status, definition) {
    const secondary = []; const cleanup = []; const entries = []
    for (const child of this.children) {
      try { await child.cleanup(); cleanup.push({ pid: child.pid, reaped: Boolean(child.closed || child.spawnError) }) }
      catch (error) { secondary.push({ phase: 'cleanup', pid: child.pid, error: errorValue(error) }) }
    }
    try {
      for (let at = 0; at < this.fixtures.length; at++) {
        const f = this.fixtures[at]; const rows = inventory(f.workspace); entries.push({ root: f.workspace, entries: rows })
        for (const row of rows) {
          if (row.type !== 'file') continue
          const absolute = path.join(f.workspace, row.path)
          if (!(f.authority && absolute.startsWith(f.authority + path.sep)) && absolute !== f.registryFile &&
              !absolute.endsWith('/.podcast-local.json') && !absolute.endsWith('/.git/config') && !absolute.endsWith('/worker.lock')) continue
          const name = 'fixture-bytes/' + at + '/' + row.path.split('/').map(part => part === '.git' ? 'git-metadata' : part).join('/')
          const raw = fs.readFileSync(absolute); this.bytes(name, raw)
          row.original_path = row.path; row.saved_ref = { path: this.id + '/' + name, bytes: raw.length, sha256: sha(raw) }
        }
      }
    } catch (error) { secondary.push({ phase: 'inventory', error: errorValue(error) }) }
    this.artifact('inventory.json', { entries: entries.length ? entries : [{ root: this.directory, entries: inventory(this.directory) }] })
    if (secondary.length || this.errors.some(row => row.harness)) status = 'HARNESS_ERROR'
    const at = EXPECTED.cases.findIndex(row => row.case_id === this.id)
    const authority = { expected_file: { path: EXPECTED_FILE, bytes: EXPECTED_BYTES.length, sha256: sha(EXPECTED_BYTES), locator: '/cases/' + at, case_id: this.id },
      source_refs: definition.source_refs.map(key => {
        if (!EXPECTED.contract_sources[key]) throw new HarnessError('supplement source ref missing: ' + key)
        return { key, ...EXPECTED.contract_sources[key] }
      }) }
    this.artifact('operation.json', { case_id: this.id, status, authority, startedUtc: this.startedUtc, finishedUtc: utc(),
      pid: process.pid, argv: process.argv, trace: this.trace, assertions: this.errors, primary: primary ? errorValue(primary) : null, secondary, cleanup })
    const evidence = [...this.artifacts].sort().map(name => {
      const raw = fs.readFileSync(path.join(this.directory, name)); return { path: this.id + '/' + name, bytes: raw.length, sha256: sha(raw) }
    })
    const indexFile = path.join(this.proofRoot, 'index.json')
    const index = fs.existsSync(indexFile) ? JSON.parse(fs.readFileSync(indexFile, 'utf8')) : { schema: 'podcast-conformance-case-index/v1', cases: [] }
    if (index.schema !== 'podcast-conformance-case-index/v1' || !Array.isArray(index.cases) || index.cases.some(row => row.case_id === this.id)) throw new HarnessError('case index schema/duplicate; original rows preserved')
    index.cases.push({ case_id: this.id, status, evidence })
    const temporary = path.join(this.proofRoot, 'acceptance-index-' + process.pid + '.tmp')
    fs.writeFileSync(temporary, jsonBytes(index), { flag: 'wx', mode: 0o600 }); fs.renameSync(temporary, indexFile)
    return status
  }
}
async function api(context, f, method, args, extra = {}) {
  return context.call({ operation: 'acceptance-call', method, podcastDir: f.root, args, ...extra })
}
function success(result, status) {
  if (!result?.ok) throw new ProductViolation('legal public API refused: ' + JSON.stringify(result))
  if (status) assert.equal(result.value.status, status)
  return result.value
}
function typed(result, code) {
  assert.equal(result?.ok, false, 'true public invocation must refuse')
  assert.equal(result.error?.critical, true)
  assert.match(result.error?.code ?? '', /^NATIVE_WRITER_/u)
  assert.equal(result.nativeError, true, 'typed NativeWriterError identity')
  if (code) assert.equal(result.error.code, code)
}
function exact(value, keys) { assert.ok(value && typeof value === 'object' && !Array.isArray(value)); assert.deepEqual(Object.keys(value).sort(), [...keys].sort()) }
function iso(value) { assert.equal(typeof value, 'string'); assert.equal(new RealDate(value).toISOString(), value) }
function writerRef(value) {
  exact(value, ['schema', 'owner_id', 'request_id', 'request_sha256', 'authority_binding_id', 'subject_id'])
  assert.equal(value.schema, 'podcast-native-writer-ref/v1'); assert.match(value.request_id, /^\d{8}T\d{6}Z-[a-z0-9]{6,32}$/u)
  for (const key of ['owner_id', 'request_sha256', 'authority_binding_id', 'subject_id']) assert.match(value[key], /^[a-f0-9]{64}$/u)
}
function fileRef(value) { exact(value, ['path', 'bytes', 'sha256']); assert.ok(path.isAbsolute(value.path)); assert.ok(Number.isSafeInteger(value.bytes) && value.bytes > 0); assert.match(value.sha256, /^[a-f0-9]{64}$/u); assert.deepEqual(metadataRef(value.path), value) }
function deepFrozen(result) { assert.ok(result.shape?.length); for (const row of result.shape) assert.equal(row.frozen, true, 'deep-frozen output ' + row.path) }
function response(result, status) {
  const value = success(result, status); exact(value, ['status', 'writer_ref', 'state', 'observed_at']); writerRef(value.writer_ref)
  assert.ok(['PREPARING', 'CANCELLED'].includes(value.state)); iso(value.observed_at); deepFrozen(result); return value
}
function readFrame(result) {
  const value = success(result, 'WRITER_READ')
  exact(value, ['status', 'writer_ref', 'request', 'state', 'sequence', 'request_ref', 'event_ref', 'record_ref', 'observed_at'])
  writerRef(value.writer_ref); exact(value.request, ['schema', 'request_id', 'episode', 'air_date', 'slot_type', 'mode'])
  assert.equal(value.request.schema, 'podcast-native-writer-request/v1'); assert.ok(Number.isSafeInteger(value.request.episode) && value.request.episode > 0)
  assert.match(value.request.air_date, /^\d{4}-\d{2}-\d{2}$/u); assert.ok(['wed', 'fri'].includes(value.request.slot_type)); assert.ok(['normal', 'future-prepare'].includes(value.request.mode))
  assert.equal(value.request.request_id, value.writer_ref.request_id); iso(value.observed_at)
  assert.ok(['PREPARING', 'CANCELLED'].includes(value.state)); assert.equal(value.sequence, value.state === 'PREPARING' ? 1 : 2)
  for (const key of ['request_ref', 'event_ref', 'record_ref']) fileRef(value[key])
  assert.equal(result.syncRead, true); deepFrozen(result); return value
}

function authorityTargets(f) {
  return { AUTH_BINDING: path.join(f.root, 'web-normal-authority-binding.json'), AUTH_ANCHOR: path.join(f.authority, 'authority.json') }
}
function limit(name) {
  const value = EXPECTED.limits?.[name]
  if (!Number.isSafeInteger(value) || value <= 0) throw new HarnessError('Root supplement must seal positive integer limits.' + name)
  return value
}
async function cleanupWorker(context, worker, primary, label) {
  try { await worker.cleanup() } catch (error) {
    context.errors.push({ label, harness: true, error: errorValue(error), primary: primary ? errorValue(primary) : null })
    if (!primary) throw new HarnessError(label, { cause: error })
  }
}
async function authorityPositive(context, f, label) {
  const before = inventory(f.workspace)
  const worker = await context.worker({ operation: 'acceptance-authority', podcastDir: f.root, authorityTargets: authorityTargets(f) })
  let primary
  try {
    const observed = success(await worker.finish(limit('helper_return_ms')))
    assert.deepEqual(observed.authority, { status: 'AUTHORITY_BOUND', root: f.authority, binding_id: f.bindingId })
    assert.deepEqual(observed.afterFds, observed.beforeFds); assert.deepEqual(observed.openFdsRemaining, [])
    for (const role of ['AUTH_BINDING', 'AUTH_ANCHOR']) {
      if (!worker.events.some(row => row.event === 'AUTHORITY_IO' && row.role === role && row.point === 'AFTER-READ')) throw new HarnessError('OBSERVER_GAP: legal helper read not observed for ' + role)
    }
    assert.deepEqual(inventory(f.workspace), before)
    context.artifact(label + '.json', { observed, actualTrace: worker.events, scope: 'direct original public helper; real Git; no writer and no fake PATH' })
  } catch (error) { primary = error; throw error }
  finally { await cleanupWorker(context, worker, primary, label + ' cleanup') }
}
async function authorityFault(context, t, role, kind) {
  const f = await context.fixture(t)
  const targets = authorityTargets(f); const target = targets[role]
  const originalBytes = fs.readFileSync(target)
  const point = kind === 'regular-drift' ? 'AFTER-READ' : 'BEFORE-LEAF-OPEN'
  const label = role + '-' + kind
  context.bytes('authority-originals/' + label + '.bin', originalBytes)
  const worker = await context.worker({ operation: 'acceptance-authority', podcastDir: f.root, authorityTargets: targets,
    authorityFault: { role, point } })
  let primary
  try {
    const boundary = await worker.waitEvent(row => row.event === 'AUTHORITY_BOUNDARY' && row.role === role && row.point === point, limit('boundary_wait_ms'))
    if (!boundary) {
      const result = await worker.finish(limit('helper_return_ms'))
      context.artifact(label + '-not-reached.json', { result, actualTrace: worker.events })
      if (result.ok && result.value.authority?.status === 'AUTHORITY_BOUND') throw new HarnessError('OBSERVER_GAP: successful authority helper did not reach requested physical syscall boundary')
      throw new ProductViolation('legal helper refused before the named fault attempt; target boundary unproven')
    }
    assert.equal(boundary.pid, worker.pid); assert.equal(boundary.actualPath, target)
    assert.ok(boundary.stack.includes('/podcast-web-session.mjs:'), 'true helper call frame, not a probe')
    const beforeStat = fs.lstatSync(target)
    let mutation
    if (kind === 'fifo') {
      const saved = target + '.local-held-original'; fs.renameSync(target, saved)
      const argv = ['/usr/bin/mkfifo', '-m', '600', target]; const start = utc()
      const actual = spawnSync(argv[0], argv.slice(1), { encoding: 'utf8', timeout: 3000 })
      context.artifact(label + '-mkfifo.json', { argv, pid: actual.pid, start, end: utc(), exit: actual.status, signal: actual.signal,
        stdout: actual.stdout, stderr: actual.stderr, error: actual.error ? errorValue(actual.error) : null })
      if (actual.error || actual.status !== 0) throw new HarnessError('own FIFO mutation failed')
      assert.equal(fs.lstatSync(target).isFIFO(), true)
      mutation = { kind, target, saved, savedRef: metadataRef(saved) }
    } else if (kind === 'regular-drift') {
      fs.appendFileSync(target, ' ')
      const after = fs.lstatSync(target)
      assert.equal(after.dev, beforeStat.dev); assert.equal(after.ino, beforeStat.ino); assert.notEqual(after.size, beforeStat.size)
      mutation = { kind, target, originalBytes: originalBytes.length, changed: metadataRef(target) }
    } else {
      const parent = path.dirname(target); const held = parent + '.local-held-original'
      const beforeParent = fs.lstatSync(parent)
      fs.renameSync(parent, held); fs.mkdirSync(parent, { mode: 0o700 }); fs.writeFileSync(target, originalBytes, { flag: 'wx', mode: 0o600 })
      const replacement = fs.lstatSync(parent)
      assert.notEqual(replacement.ino, beforeParent.ino)
      assert.deepEqual(fs.readFileSync(target), originalBytes)
      mutation = { kind, target, parent, held, oldParent: { dev: beforeParent.dev, ino: beforeParent.ino },
        newParent: { dev: replacement.dev, ino: replacement.ino }, heldRef: metadataRef(path.join(held, path.basename(target))), replacementRef: metadataRef(target) }
    }
    context.artifact(label + '-fault.json', { boundary, mutation, worker: { pid: worker.pid, argv: worker.argv, passiveIdentity: worker.passiveIdentity } })
    const mutated = inventory(f.workspace)
    worker.child.stdin.write('R')
    const observed = success(await worker.finish(limit('helper_return_ms')))
    assert.equal(observed.authority.status, 'AUTHORITY_BINDING_INVALID')
    assert.equal(observed.authority.writes, 0); assert.equal(observed.faultReached, true)
    assert.deepEqual(observed.afterFds, observed.beforeFds); assert.deepEqual(observed.openFdsRemaining, [])
    assert.deepEqual(inventory(f.workspace), mutated, 'failed helper preserves the injected originals and performs zero repair')
    context.artifact(label + '-result.json', { observed, actualTrace: worker.events, unchangedAfterFault: true })
  } catch (error) { primary = error; throw error }
  finally { await cleanupWorker(context, worker, primary, label + ' cleanup') }
}
function childPids(pid) {
  try { return fs.readFileSync('/proc/' + pid + '/task/' + pid + '/children', 'utf8').trim().split(/\s+/u).filter(Boolean).map(Number) }
  catch { return [] }
}
function sameProcess(identity) {
  const current = identity ? processIdentity(identity.pid) : null
  return current?.startTicks === identity?.startTicks && current?.argv.length === identity?.argv.length && current?.argv.every((value, at) => value === identity.argv[at]) ? current : null
}
async function waitGone(identity, timeout) {
  const deadline = RealDate.now() + timeout
  while (sameProcess(identity) && RealDate.now() < deadline) await delay(10)
  return sameProcess(identity) === null
}
async function gitBound(context, t) {
  const f = await context.fixture(t)
  await authorityPositive(context, f, 'git-real-positive-before')
  const bin = path.join(context.directory, 'fake-git'); fs.mkdirSync(bin)
  const fakeGit = path.join(bin, 'git'); const readiness = path.join(context.directory, 'git-live-ready.json')
  const termLog = path.join(context.directory, 'git-live-term.jsonl')
  const script = `#!${process.execPath}\nimport fs from 'node:fs'\n` +
    `const stat = fs.readFileSync('/proc/self/stat', 'utf8')\n` +
    `const startTicks = stat.slice(stat.lastIndexOf(')') + 2).split(' ')[19]\n` +
    `process.on('SIGTERM', () => fs.appendFileSync(${JSON.stringify(termLog)}, JSON.stringify({pid:process.pid,signal:'SIGTERM',at:new Date().toISOString()})+'\\n'))\n` +
    `fs.writeFileSync(${JSON.stringify(readiness)}, JSON.stringify({pid:process.pid,ppid:process.ppid,argv:process.argv,startTicks,at:new Date().toISOString()})+'\\n')\n` +
    `process.stderr.write('LOCAL_GIT_TEST_PRIVATE_DIAGNOSTIC\\n')\nsetInterval(() => {}, 1000)\n`
  context.bytes('fake-git/git', Buffer.from(script)); fs.chmodSync(fakeGit, 0o700)
  context.bytes('fake-git/package.json', Buffer.from('{"type":"module"}\n'))
  const before = inventory(f.workspace)
  const worker = await context.worker({ operation: 'acceptance-git-bound', podcastDir: f.root, authorityTargets: authorityTargets(f), testPathPrefix: bin })
  let owned; let controllerIntervened = false; let primary
  const cleanup = []
  function discover() {
    return childPids(worker.pid).map(pid => processIdentity(pid)).find(value => value?.argv[0] === process.execPath && value?.argv[1] === fakeGit) ?? null
  }
  try {
    const deadline = RealDate.now() + limit('boundary_wait_ms')
    while (!fs.existsSync(readiness) && !worker.closed && RealDate.now() < deadline) { owned ??= discover(); await delay(10) }
    owned ??= discover()
    if (!fs.existsSync(readiness)) {
      context.artifact('git-boundary-not-reached.json', { children: childPids(worker.pid), actualTrace: worker.events, owned })
      throw new HarnessError('OBSERVER_GAP: real fake-Git readiness absent; no timeout guarantee claimed')
    }
    const raw = fs.readFileSync(readiness); context.bytes('git-child/readiness.json', raw)
    const ready = JSON.parse(raw); const identity = processIdentity(ready.pid)
    if (!identity || !childPids(worker.pid).includes(ready.pid) || identity.argv[0] !== process.execPath || identity.argv[1] !== fakeGit ||
        identity.startTicks !== String(ready.startTicks) || ready.ppid !== worker.pid) throw new HarnessError('fake-Git actual child PID/cmdline/startTicks mismatch')
    owned = identity
    const sent = process.kill(owned.pid, 'SIGTERM')
    const termDeadline = RealDate.now() + 1000
    while (!fs.existsSync(termLog) && sameProcess(owned) && RealDate.now() < termDeadline) await delay(10)
    if (!fs.existsSync(termLog) || !sameProcess(owned)) throw new HarnessError('fake-Git TERM-resistance control was not observed alive')
    context.bytes('git-child/term-ignored.jsonl', fs.readFileSync(termLog))
    context.artifact('git-child/os-identity.json', { ready, passive: identity, afterTerm: sameProcess(owned), sent, observedUtc: utc(), parent: worker.passiveIdentity })
    const observed = success(await worker.finish(limit('git_return_ms')))
    const actual = worker.events.filter(row => row.event === 'GIT_SPAWN_RETURN')
    const entered = worker.events.find(row => row.event === 'GIT_SPAWN_ENTER')
    if (actual.length !== 1) throw new HarnessError('OBSERVER_GAP: expected actual single failed Git spawn result')
    assert.equal(actual[0].childPid, owned.pid); assert.equal(actual[0].error?.code, 'ETIMEDOUT')
    assert.equal(actual[0].signal, 'SIGKILL'); assert.equal(actual[0].killSignal, 'SIGKILL')
    assert.ok(Number.isInteger(actual[0].timeout) && actual[0].timeout > 0 && actual[0].timeout < limit('git_return_ms'))
    assert.ok(entered && RealDate.parse(actual[0].finishedUtc) - RealDate.parse(entered.startedUtc) <= limit('git_return_ms'), 'actual Git spawn elapsed time is bounded')
    assert.ok(Number.isInteger(actual[0].maxBuffer) && actual[0].maxBuffer > 0 && actual[0].maxBuffer <= limit('git_max_buffer_bytes'))
    assert.equal(observed.authority.status, 'AUTHORITY_REPO_INVALID'); assert.equal(observed.authority.writes, 0)
    assert.equal(JSON.stringify(observed.authority).includes('LOCAL_GIT_TEST_PRIVATE_DIAGNOSTIC'), false)
    assert.equal(await waitGone(owned, 1500), true, 'actual Git child was killed and reaped before normal completion')
    assert.deepEqual(observed.afterFds, observed.beforeFds); assert.deepEqual(observed.openFdsRemaining, []); assert.deepEqual(inventory(f.workspace), before)
    context.artifact('git-child/result.json', { actual, observed, controllerIntervened, childGone: sameProcess(owned) === null, workerExit: worker.exit, workerClose: worker.closed })
  } catch (error) { primary = error; throw error }
  finally {
    // A rescue kill is cold proof of a failed product bound, never counted as
    // the product's own timeout. Reap the Git child while its own parent lives.
    owned ??= discover()
    const current = sameProcess(owned)
    try {
      if (current) {
        controllerIntervened = true
        let sent = false
        try { sent = process.kill(owned.pid, 'SIGKILL') } catch (error) { if (error.code !== 'ESRCH') throw error }
        cleanup.push({ pid: owned.pid, identity: current, at: utc(), signal: 'SIGKILL', sent })
        const gone = await waitGone(owned, 2000)
        if (!gone) throw new HarnessError('actual child not reaped after bounded rescue')
      }
    } catch (error) { context.errors.push({ label: 'own fake-Git cleanup', harness: true, error: errorValue(error), primary: primary ? errorValue(primary) : null }) }
    finally {
      try { await cleanupWorker(context, worker, primary, 'Git helper worker cleanup') }
      finally { context.artifact('git-child/cleanup.json', { controllerIntervened, attempts: cleanup, owned, childGone: sameProcess(owned) === null,
        workerExit: worker.exit, workerClose: worker.closed, primary: primary ? errorValue(primary) : null }) }
    }
  }
  await authorityPositive(context, f, 'git-real-positive-after')
}

const handlers = {
  'KA-GOLDEN-FIXTURE': async (context, t) => {
    const f = await context.fixture(t)
    assert.equal(f.provision.status, 'AUTHORITY_PROVISIONED'); assert.equal(f.contract.episode, 58)
    assert.equal(f.contract.registry.air_date, f.request.air_date); assert.equal(f.contract.registry.slot_type, 'wed')
    assert.equal(fs.existsSync(f.base), false); assert.match(f.request.request_id, /^\d{8}T\d{6}Z-[a-z0-9]{6,32}$/u)
    context.artifact('golden.json', { genuine: true, provision: f.provision, contract: { episode: f.contract.episode, registry: f.contract.registry },
      authorityRoot: f.authority, bindingId: f.bindingId, registry: metadataRef(f.registryFile), scope: 'original raw/provision mechanics; no K reservation claimed' })
  },
  'KA-OWNED-INPUT': async (context, t) => {
    const f = await context.fixture(t)
    const value = success(await context.call({ operation: 'acceptance-owned', podcastDir: f.root, request: f.request }))
    context.artifact('owned-observations.json', value)
    assert.equal(value.requestMutation.ok, true); for (const row of value.callerFrozen) assert.equal(row.frozen, false, 'caller request/options remain mutable')
    response(value.reserved, 'WRITER_RESERVED'); readFrame(value.readBefore)
    assert.deepEqual(value.persistentRequest, f.request); assert.deepEqual(value.readBefore.value.request, f.request)
    assert.equal(value.cancelMutation.ok, true); for (const row of value.callerCancelFrozen) assert.equal(row.frozen, false, 'caller cancel/ref/options remain mutable')
    response(value.cancelled, 'WRITER_CANCELLED'); const terminal = readFrame(value.readAfter)
    assert.equal(terminal.state, 'CANCELLED'); assert.deepEqual(value.persistentRecord.cancel, value.originalCancel)
    assert.deepEqual(terminal.writer_ref, value.reserved.value.writer_ref)
  },
  'KA-EXACT-FROZEN-FRAMES': async (context, t) => {
    const f = await context.fixture(t)
    const rows = success(await context.call({ operation: 'acceptance-frames', podcastDir: f.root, request: f.request, otherRequestId: requestId() }))
    context.artifact('frames.json', rows)
    assert.deepEqual(rows.map(row => row.label), ['reserve', 'reuse', 'read', 'foreignbusy', 'cancel', 'cancel-reuse', 'terminal-read'])
    const by = Object.fromEntries(rows.map(row => [row.label, row.result]))
    const reserved = response(by.reserve, 'WRITER_RESERVED'); assert.equal(reserved.state, 'PREPARING')
    const reused = response(by.reuse, 'WRITER_REUSED'); assert.deepEqual(reused.writer_ref, reserved.writer_ref); assert.equal(reused.observed_at, reserved.observed_at)
    const active = readFrame(by.read); assert.deepEqual(active.writer_ref, reserved.writer_ref); assert.equal(active.state, 'PREPARING')
    const busy = success(by.foreignbusy, 'WRITER_BUSY'); const keys = Object.keys(busy)
    for (const key of ['status', 'model_counter']) assert.ok(keys.includes(key))
    assert.ok(keys.every(key => ['status', 'model_counter', 'writer_ref', 'state', 'observed_at'].includes(key)))
    assert.ok(Number.isInteger(busy.model_counter)); assert.equal(busy.model_counter, 0); deepFrozen(by.foreignbusy)
    if (Object.hasOwn(busy, 'writer_ref')) { writerRef(busy.writer_ref); assert.deepEqual(busy.writer_ref, reserved.writer_ref) }
    if (Object.hasOwn(busy, 'state')) assert.equal(busy.state, 'PREPARING')
    if (Object.hasOwn(busy, 'observed_at')) iso(busy.observed_at)
    const cancelled = response(by.cancel, 'WRITER_CANCELLED'); assert.equal(cancelled.state, 'CANCELLED'); assert.deepEqual(cancelled.writer_ref, reserved.writer_ref)
    const cancelReuse = response(by['cancel-reuse'], 'WRITER_REUSED'); assert.deepEqual(cancelReuse, { ...cancelled, status: 'WRITER_REUSED' })
    const terminal = readFrame(by['terminal-read']); assert.equal(terminal.state, 'CANCELLED'); assert.deepEqual(terminal.writer_ref, reserved.writer_ref)
  },
  'KA-NORMAL-TODAY': async (context, t) => {
    for (const syntheticNow of ['2026-10-27T16:00:00.000Z', '2026-10-28T15:59:59.999Z']) {
      await context.check(syntheticNow, async () => {
        const f = await context.fixture(t, { airDate: '2026-10-28', mode: 'normal' })
        const taipei = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei' }).format(new RealDate(syntheticNow))
        assert.equal(taipei, f.request.air_date)
        const result = await api(context, f, 'request', { request: f.request }, { syntheticNow })
        const value = response(result, 'WRITER_RESERVED'); assert.equal(value.state, 'PREPARING'); assert.equal(value.observed_at, syntheticNow)
        const current = readFrame(await api(context, f, 'read', { writerRef: value.writer_ref }, { syntheticNow }))
        assert.equal(current.request.mode, 'normal'); assert.equal(current.request.air_date, taipei)
        context.artifact('today-' + context.fixtures.length + '.json', { realUtc: utc(), syntheticNow, taipei, request: f.request, observed: value.observed_at })
      })
    }
  },
  'KA-SLOT-DRIFT': async (context, t) => {
    const fresh = await context.fixture(t); const registry = JSON.parse(fs.readFileSync(fresh.registryFile, 'utf8'))
    const beforeEntry = structuredClone(registry.episodes[fresh.ep]); registry.episodes[fresh.ep].slot_type = 'fri'; writeJson(fresh.registryFile, registry)
    const afterEntry = registry.episodes[fresh.ep]
    assert.deepEqual({ ...afterEntry, slot_type: beforeEntry.slot_type }, beforeEntry)
    const before = context.snapshot('fresh-slot-before', fresh)
    typed(await api(context, fresh, 'request', { request: fresh.request }))
    assert.deepEqual(inventory(fresh.base), before); assert.equal(fs.existsSync(fresh.base), false)
    const f = await context.checkpoint(t); const cancel = cancelValue('history ignores later admission drift')
    success(await api(context, f, 'cancel', { writerRef: f.writerRef, cancel }), 'WRITER_CANCELLED')
    const changed = JSON.parse(fs.readFileSync(f.registryFile, 'utf8')); changed.episodes[f.ep].slot_type = 'fri'; writeJson(f.registryFile, changed)
    const historical = context.snapshot('historical-slot-before', f)
    const read = readFrame(await api(context, f, 'read', { writerRef: f.writerRef })); assert.equal(read.state, 'CANCELLED')
    assert.equal(success(await api(context, f, 'request', { request: f.request }), 'WRITER_REUSED').state, 'CANCELLED')
    assert.equal(success(await api(context, f, 'cancel', { writerRef: f.writerRef, cancel }), 'WRITER_REUSED').state, 'CANCELLED')
    assert.deepEqual(inventory(f.base), historical)
  },
  'KA-VALID-OUTER-TAMPER': async (context, t) => {
    for (const field of ['subject_id', 'authority_binding_id']) for (const method of ['read', 'request', 'cancel']) {
      await context.check(field + '/' + method, async () => {
        const f = await context.checkpoint(t)
        assert.equal(f.writerRef.authority_binding_id, f.bindingId); assert.equal(f.writerRef.subject_id, f.subjectId)
        const tampered = { ...f.writerRef, [field]: (f.writerRef[field][0] === 'a' ? 'b' : 'a').repeat(64) }
        const record = JSON.parse(fs.readFileSync(f.read.record_ref.path, 'utf8')); record.writer_ref = tampered
        writeJson(f.read.record_ref.path, record)
        const pointerFile = path.join(f.base, 'active.json'); const active = JSON.parse(fs.readFileSync(pointerFile, 'utf8'))
        active.record_ref = metadataRef(f.read.record_ref.path); writeJson(pointerFile, active)
        assert.deepEqual(record.writer_ref, tampered); assert.deepEqual(active.record_ref, metadataRef(f.read.record_ref.path))
        assert.equal(active.owner_id, tampered.owner_id); assert.equal(active.request_id, tampered.request_id)
        assert.deepEqual(record.request_ref, metadataRef(f.read.request_ref.path)); assert.deepEqual(record.event_ref, metadataRef(f.read.event_ref.path))
        context.artifact('matching-outer-' + context.fixtures.length + '.json', { originalRef: f.writerRef, suppliedRef: tampered,
          record, active, expectedAuthority: f.bindingId, expectedSubject: f.subjectId, changedField: field, method })
        const before = context.snapshot('matching-outer-before-' + context.fixtures.length, f)
        const args = method === 'request' ? { request: f.request } : { writerRef: tampered, ...(method === 'cancel' ? { cancel: cancelValue('must reject recomputed outer tamper') } : {}) }
        typed(await api(context, f, method, args))
        assert.deepEqual(inventory(f.base), before)
      })
    }
  },
  'KA-TYPED-IDENTITY': async (context, t) => {
    const cases = [
      ['bad-request', 'NATIVE_WRITER_REQUEST_INVALID'], ['bad-ref', 'NATIVE_WRITER_REF_INVALID'],
      ['bad-cancel', 'NATIVE_WRITER_CANCEL_INVALID'], ['request-conflict', 'NATIVE_WRITER_REQUEST_CONFLICT'],
      ['cancel-conflict', 'NATIVE_WRITER_CANCEL_CONFLICT'], ['forged-permit', 'NATIVE_WRITER_MUTEX_PERMIT_INVALID'],
      ['unknown-chain', 'NATIVE_WRITER_OWNERSHIP_UNKNOWN'],
    ]
    for (const [kind, code] of cases) await context.check(kind, async () => {
      const f = ['bad-request', 'forged-permit'].includes(kind) ? await context.fixture(t) : await context.checkpoint(t)
      if (kind === 'cancel-conflict') success(await api(context, f, 'cancel', { writerRef: f.writerRef, cancel: cancelValue('first cancel') }), 'WRITER_CANCELLED')
      if (kind === 'unknown-chain') {
        const event = JSON.parse(fs.readFileSync(f.read.event_ref.path, 'utf8')); event.transition = { unknown: true }; writeJson(f.read.event_ref.path, event)
        const record = JSON.parse(fs.readFileSync(f.read.record_ref.path, 'utf8')); record.event_ref = metadataRef(f.read.event_ref.path); writeJson(f.read.record_ref.path, record)
        const pointerFile = path.join(f.base, 'active.json'); const pointer = JSON.parse(fs.readFileSync(pointerFile, 'utf8')); pointer.record_ref = metadataRef(f.read.record_ref.path); writeJson(pointerFile, pointer)
      }
      const before = context.snapshot('typed-before-' + kind, f)
      let result
      if (kind === 'bad-request') result = await api(context, f, 'request', { request: { ...f.request, request_id: 'kernel-invalid' } })
      else if (kind === 'bad-ref') result = await api(context, f, 'read', { writerRef: { ...f.writerRef, unexpected: true } })
      else if (kind === 'bad-cancel') result = await api(context, f, 'cancel', { writerRef: f.writerRef, cancel: cancelValue('') })
      else if (kind === 'request-conflict') result = await api(context, f, 'request', { request: { ...f.request, mode: 'normal' } })
      else if (kind === 'cancel-conflict') result = await api(context, f, 'cancel', { writerRef: f.writerRef, cancel: cancelValue('different cancel') })
      else if (kind === 'forged-permit') result = await context.call({ operation: 'acceptance-forged', podcastDir: f.root, request: f.request })
      else result = await api(context, f, 'read', { writerRef: f.writerRef })
      typed(result, code); assert.deepEqual(inventory(f.base), before)
    })
    for (const secondaryClose of [false, true]) await context.check('critical identity; secondary=' + secondaryClose, async () => {
      const f = await context.fixture(t)
      const observed = success(await context.call({ operation: 'acceptance-critical', podcastDir: f.root, secondaryClose }))
      context.artifact('critical-' + secondaryClose + '.json', observed)
      assert.equal(observed.sameIdentity, true); assert.equal(observed.sameCause, true); assert.equal(observed.critical, true); assert.equal(observed.nativeError, true)
      assert.equal(observed.during.length, 1); assert.deepEqual(observed.after, observed.before)
      assert.equal(observed.injected, secondaryClose); assert.equal(observed.caught.code, 'NATIVE_WRITER_TEST_SENTINEL')
      assert.equal(fs.existsSync(f.base), false, 'mutex mechanics do not reserve a writer')
    })
  },
  'KA-AUTHORITY-FS-GUARD': async (context, t) => {
    const legal = await context.fixture(t)
    await authorityPositive(context, legal, 'authority-legal-positive')
    for (const role of ['AUTH_BINDING', 'AUTH_ANCHOR']) for (const kind of ['fifo', 'regular-drift', 'ancestor-swap']) {
      await context.check(role + '/' + kind, () => authorityFault(context, t, role, kind))
    }
  },
  'KA-GIT-BOUND': gitBound,
}

for (const id of IDS) test(id, { concurrency: false }, async t => {
  const definition = EXPECTED.cases.find(row => row.case_id === id)
  if (!definition || !Array.isArray(definition.source_refs) || !definition.source_refs.length) throw new HarnessError('Root supplement definition/source_refs missing: ' + id)
  const context = new Context(id); let primary; let status = 'PASS'
  try {
    await handlers[id](context, t)
    if (context.errors.length) {
      if (context.errors.some(row => row.harness)) throw new HarnessError('subcase harness error; see operation assertions')
      throw new ProductViolation('actual subcase violations; see operation assertions')
    }
  } catch (error) {
    primary = error; status = error instanceof HarnessError || definition.golden ? 'HARNESS_ERROR' : 'EXPECTED_RED'
  } finally {
    // Explicitly preserve all originals BEFORE genuineEpisode's registered after
    // cleanup runs; do not register a later after hook and lose the only proof.
    status = await context.persist(primary, status, definition)
  }
  if (status === 'HARNESS_ERROR') throw new HarnessError('case evidence/cleanup or mechanism failed', { cause: primary })
  if (primary) throw primary
})
