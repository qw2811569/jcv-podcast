import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { spawn, spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { StringDecoder } from 'node:string_decoder'

// Independent inode-continuity supplement. Original six selectors/full suites,
// datasets and frozen tests remain separate, immutable dependencies. All six
// cases attempt real public APIs; there is no baseline/stage result switch.

const HERE = path.dirname(fileURLToPath(import.meta.url))
const PROJECT_ROOT = path.resolve(HERE, '../../..')
const WORKER = path.resolve(HERE, '../testlib/native-writer-inode-worker.mjs')
const EXPECTED_FILE = path.resolve(HERE, '../../review/system-completion-2026-10-26/desktop-ready/cloud-workorders/desktop-k-writer-inode-expected-cases.json')
const EXPECTED_BYTES = fs.readFileSync(EXPECTED_FILE)
const EXPECTED = JSON.parse(EXPECTED_BYTES.toString('utf8'))
const IDS = ['KINO-GOLDEN-PUBLIC', 'KINO-INTENT-SWAP', 'KINO-REQUEST-SWAP',
  'KINO-RECORD-SWAP', 'KINO-INTENT-SAMEFD', 'KINO-REQUEST-RECORD-SAMEFD']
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
class NotReached extends Error {}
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
      this.closed = { code, signal, at: utc() }; this.disarmWatchdog(); resolve(this.closed)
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
    this.child.stdout.on('end', () => { this.stdoutEnded = true; lines(decoder.end()); if (pending) this.events.push({ event: 'NON_JSON_TAIL', line: pending }) })
    this.child.stderr.on('data', bytes => this.stderr.push(Buffer.from(bytes)))
    this.child.stderr.on('end', () => { this.stderrEnded = true })
    this.initialIdentity = this.pid ? processIdentity(this.pid) : null
    this.supervision = []
    this.armWatchdog('READY', limit('worker_ready_ms'))
  }
  disarmWatchdog() { clearTimeout(this.watchdogTimer); this.watchdogTimer = null }
  armWatchdog(phase, milliseconds) {
    this.disarmWatchdog()
    if (this.closed || this.spawnError || this.supervisionExpired) return
    const admission = { phase, milliseconds, armedUtc: utc(), deadlineUtc: new RealDate(RealDate.now() + milliseconds).toISOString() }
    this.supervision.push(admission)
    this.watchdogTimer = setTimeout(() => { this.expireWatchdog(phase, admission).catch(error => {
      this.watchdogFailure = errorValue(error)
    }) }, milliseconds)
  }
  async expireWatchdog(phase, admission = {}) {
    if (this.watchdogAction) return this.watchdogAction
    this.disarmWatchdog()
    this.supervisionExpired = { phase, ...admission, expiredUtc: utc(), outcome: 'INCOMPLETE', state: 'UNKNOWN',
      evidence_kind: 'parent-supervisor-intervention; never product timeout evidence' }
    this.watchdogAction = (async () => {
      try { await this.stop('SIGTERM') }
      catch (primary) {
        this.supervisionExpired.termFailure = errorValue(primary)
        try { await this.stop('SIGKILL') }
        catch (secondary) { this.supervisionExpired.killReapFailure = errorValue(secondary) }
      }
      this.supervisionExpired.directReaped = Boolean(this.exit)
      this.supervisionExpired.stdioComplete = Boolean(this.closed && this.stdoutEnded && this.stderrEnded)
      // Intervention remains UNKNOWN/HARNESS even if cleanup eventually reaps.
    })()
    return this.watchdogAction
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
    if (this.supervisionExpired) throw new HarnessError('READY watchdog intervened: INCOMPLETE/UNKNOWN')
    this.armWatchdog('PUBLIC_OR_CONTROL', this.finishBudget)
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
    await this.expireWatchdog('BOUNDARY_WAIT', { milliseconds: timeout })
    throw new HarnessError('named boundary wait exceeded: supervisor INCOMPLETE/UNKNOWN')
  }
  async finish(timeout = this.finishBudget) {
    const closed = await boundedWait(this.closePromise, timeout)
    const harness = this.events.find(row => row.event === 'HARNESS_ERROR')
    if (harness || this.spawnError) throw new HarnessError('actual worker harness failure: ' + JSON.stringify(harness ?? this.spawnError))
    if (!closed) await this.expireWatchdog('FINISH_WAIT', { milliseconds: timeout })
    if (!closed || this.supervisionExpired || this.watchdogFailure) throw new HarnessError('parent supervision intervened: INCOMPLETE/UNKNOWN; not a product RED')
    if (!this.stdoutEnded || !this.stderrEnded) throw new HarnessError('stdio incomplete after child close: INCOMPLETE/UNKNOWN')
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
    this.disarmWatchdog()
    try {
      if (this.watchdogAction) await this.watchdogAction
      if (!this.closed && !this.spawnError) {
        try { await this.stop('SIGTERM') } catch (error) { this.cleanupPrimary = errorValue(error); await this.stop('SIGKILL') }
      }
      if (!this.spawnError && (!this.closed || !this.exit || !this.stdoutEnded || !this.stderrEnded)) throw new HarnessError('cleanup has unreaped child or incomplete stdio: INCOMPLETE/UNKNOWN')
    } finally {
      this.context.bytes(this.prefix + '.stdout.bin', Buffer.concat(this.stdout))
      this.context.bytes(this.prefix + '.stderr.bin', Buffer.concat(this.stderr))
      this.context.artifact(this.prefix + '.json', { pid: this.pid, argv: this.argv, startedUtc: this.startedUtc,
        initialIdentity: this.initialIdentity, passiveIdentity: this.passiveIdentity, ready: this.ready, exit: this.exit,
        closed: this.closed, spawnError: this.spawnError, stdinError: this.stdinError, cleanupPrimary: this.cleanupPrimary,
        killAttempts: this.killAttempts, supervision: this.supervision, supervisionExpired: this.supervisionExpired,
        watchdogFailure: this.watchdogFailure, directReaped: Boolean(this.exit),
        stdioComplete: Boolean(this.closed && this.stdoutEnded && this.stderrEnded), events: this.events })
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
      // Pre-create retention outside the complete journal namespace, on the same
      // fixture filesystem. No backup or temporary name enters strict inventory.
      f.retentionDir = path.join(f.workspace, 'inode-test-retention-' + crypto.randomBytes(8).toString('hex'))
      fs.mkdirSync(f.retentionDir, { mode: 0o700 })
      if (f.retentionDir === f.base || f.retentionDir.startsWith(f.base + path.sep) ||
          fs.lstatSync(f.retentionDir).dev !== fs.lstatSync(f.authority).dev) throw new HarnessError('private inode retention is not outside the journal on the same filesystem')
      f.contract = loadEpisodeContract({ podcastDir: f.root, episodeArg: 'auto' })
      f.request = { schema: 'podcast-native-writer-request/v1', request_id: requestId(), episode: f.number, air_date: airDate, slot_type: 'wed', mode }
      f.subjectId = sha(Buffer.from(`normal-author:${f.ep}:${airDate}:wed`, 'utf8'))
      this.artifact('fixture-' + this.fixtures.length + '.json', { root: f.root, workspace: f.workspace, git, provision: f.provision,
        authority, request: f.request, retentionDir: f.retentionDir,
        originalFactory: 'genuineEpisode(t, wed, {stopAt: raw, episodeNumber: 58})',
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
          if (!(f.authority && absolute.startsWith(f.authority + path.sep)) && !(f.retentionDir && absolute.startsWith(f.retentionDir + path.sep)) && absolute !== f.registryFile &&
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
  return context.call({ operation: 'inode-call', method, podcastDir: f.root, args, ...extra })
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

function limit(name) {
  const value = EXPECTED.limits?.[name]
  if (!Number.isSafeInteger(value) || value <= 0) throw new HarnessError('Root must seal positive integer limits.' + name)
  return value
}
function requireHarness(condition, message) { if (!condition) throw new HarnessError(message) }
function statIdentity(stat) {
  return { dev: stat.dev, ino: stat.ino, mode: stat.mode, nlink: stat.nlink, size: stat.size,
    uid: stat.uid, gid: stat.gid, mtimeMs: stat.mtimeMs, ctimeMs: stat.ctimeMs, regular: stat.isFile() }
}
function sameInode(a, b) { return a.dev === b.dev && a.ino === b.ino }
const generationKeys = ['dev', 'ino', 'mode', 'nlink', 'uid', 'gid', 'size', 'mtimeMs', 'ctimeMs', 'regular']
const sameGeneration = (a, b) => a && b && generationKeys.every(key => a[key] === b[key])

async function observed(context, f, method, args, extra = {}) {
  const worker = new Worker(context, { operation: 'inode-call', method, podcastDir: f.root, args, ...extra })
  let primary
  try {
    await worker.start()
    const result = await worker.finish()
    context.trace.push({ method, args, result, worker: worker.prefix })
    return { worker, result }
  } catch (error) { primary = error; throw error }
  finally {
    try { await worker.cleanup() } catch (error) {
      context.errors.push({ label: 'observed-call cleanup', harness: true, error: errorValue(error), primary: primary ? errorValue(primary) : null })
      if (!primary) throw error
    }
  }
}

async function finishNormal(context, f, reserved) {
  const ref = reserved.writer_ref
  const read = readFrame(await api(context, f, 'read', { writerRef: ref }))
  assert.equal(read.state, 'PREPARING')
  const reused = response(await api(context, f, 'request', { request: f.request }), 'WRITER_REUSED')
  assert.deepEqual(reused.writer_ref, ref)
  const cancel = cancelValue('inode acceptance legal prestart cancellation')
  const cancelled = response(await api(context, f, 'cancel', { writerRef: ref, cancel }), 'WRITER_CANCELLED')
  assert.equal(cancelled.state, 'CANCELLED')
  const terminal = readFrame(await api(context, f, 'read', { writerRef: ref }))
  assert.equal(terminal.state, 'CANCELLED'); assert.equal(terminal.sequence, 2)
  const stable = context.snapshot('terminal-history', f)
  response(await api(context, f, 'cancel', { writerRef: ref, cancel }), 'WRITER_REUSED')
  assert.deepEqual(inventory(f.base), stable)
  context.artifact('normal-control.json', { reserved, read, reused, cancelled, terminal, cancel })
  return { ref, cancel, terminal }
}

async function golden(context, t) {
  const f = await context.fixture(t)
  const a = response(await api(context, f, 'request', { request: f.request }), 'WRITER_RESERVED')
  const terminalA = await finishNormal(context, f, a)
  const cRequest = { ...f.request, request_id: requestId() }
  const c = response(await api(context, f, 'request', { request: cRequest }), 'WRITER_RESERVED')
  const foreignBefore = context.snapshot('current-C-before-A-history', f)
  const history = readFrame(await api(context, f, 'read', { writerRef: terminalA.ref }))
  assert.equal(history.state, 'CANCELLED')
  const old = response(await api(context, f, 'request', { request: f.request }), 'WRITER_REUSED')
  assert.equal(old.state, 'CANCELLED')
  response(await api(context, f, 'cancel', { writerRef: terminalA.ref, cancel: terminalA.cancel }), 'WRITER_REUSED')
  const current = readFrame(await api(context, f, 'read', { writerRef: c.writer_ref }))
  assert.equal(current.state, 'PREPARING'); assert.deepEqual(current.writer_ref, c.writer_ref)
  assert.deepEqual(inventory(f.base), foreignBefore, 'A historical NOOP must not touch C bytes or inode metadata')
  response(await api(context, f, 'cancel', { writerRef: c.writer_ref, cancel: cancelValue('golden C prestart cleanup') }), 'WRITER_CANCELLED')
  const pids = [...context.children].map(worker => worker.pid)
  assert.ok(new Set(pids).size >= 3, 'true distinct reservation/read/cancel child processes')
  context.artifact('golden-process-chain.json', { pids, a, c, history, old, current })
}

function replaceSameBytes(context, f, worker, window) {
  const expectedPrefix = f.base + path.sep
  requireHarness(typeof window.path === 'string' && window.path.startsWith(expectedPrefix), 'fault escaped own authority fixture')
  requireHarness(window.created === true && window.opened?.regular && window.opened.nlink === 1,
    'fault did not reach original O_EXCL regular nlink1 descriptor')
  requireHarness(window.complete_product_read_before_window === false, 'window is after completed product readback')
  const file = window.path
  const before = fs.lstatSync(file); const raw = fs.readFileSync(file)
  requireHarness(before.isFile() && before.nlink === 1 && raw.length > 0 && sameInode(before, window.opened),
    'fault source is not the product-created inode')
  const write = worker.events.findLast(row => row.event === 'IO_WRITE' && row.open_id === window.open_id)
  requireHarness(write && write.bytes === raw.length && write.sha256 === sha(raw), 'source bytes differ from observed actual product write')
  const name = path.basename(file), parent = path.dirname(file), nonce = crypto.randomBytes(8).toString('hex')
  const retention = f.retentionDir
  requireHarness(retention && !retention.startsWith(f.base + path.sep) && retention !== f.base &&
    fs.lstatSync(retention).isDirectory() && fs.lstatSync(retention).dev === before.dev,
  'retention must pre-exist outside journal on the same filesystem')
  const otherEntries = () => inventory(parent).filter(row => row.path !== '.' && row.path !== name)
  const namesBefore = fs.readdirSync(parent).sort(), othersBefore = otherEntries()
  const originalFile = path.join(retention, 'original-' + nonce + '-' + name)
  const pendingFile = path.join(retention, 'foreign-' + nonce + '-' + name)
  const directorySyncs = []
  const syncDirectory = (directory, phase) => {
    let directoryFd
    try {
      directoryFd = fs.openSync(directory, fs.constants.O_RDONLY | fs.constants.O_DIRECTORY | fs.constants.O_NOFOLLOW)
      fs.fsyncSync(directoryFd)
      directorySyncs.push({ directory, phase, at: utc(), identity: statIdentity(fs.fstatSync(directoryFd)),
        syscall: 'parent-test fsync; not product durability evidence' })
    } finally { if (directoryFd !== undefined) fs.closeSync(directoryFd) }
  }
  let fd
  try {
    fd = fs.openSync(pendingFile, fs.constants.O_RDWR | fs.constants.O_CREAT | fs.constants.O_EXCL | fs.constants.O_NOFOLLOW, 0o600)
    fs.writeFileSync(fd, raw); fs.fsyncSync(fd)
  } finally { if (fd !== undefined) fs.closeSync(fd) }
  const proposed = fs.lstatSync(pendingFile)
  requireHarness(proposed.isFile() && proposed.nlink === 1 && !sameInode(proposed, before), 'replacement must be a distinct regular inode')
  fs.renameSync(file, originalFile)
  syncDirectory(parent, 'original-to-retention'); syncDirectory(retention, 'original-to-retention')
  fs.renameSync(pendingFile, file)
  syncDirectory(parent, 'foreign-to-target'); syncDirectory(retention, 'foreign-to-target')
  const after = fs.lstatSync(file), originalAfter = fs.lstatSync(originalFile), foreignRaw = fs.readFileSync(file)
  requireHarness(after.isFile() && after.nlink === 1 && sameInode(after, proposed) && !sameInode(after, before) &&
    sameInode(originalAfter, before) && raw.equals(foreignRaw), 'same-byte replacement did not install exactly')
  const namesAfter = fs.readdirSync(parent).sort(), othersAfter = otherEntries()
  requireHarness(JSON.stringify(namesBefore) === JSON.stringify(namesAfter) &&
    JSON.stringify(othersBefore) === JSON.stringify(othersAfter), 'test replacement polluted SUT inventory outside target leaf')
  context.bytes('fault/original.bin', raw); context.bytes('fault/foreign.bin', foreignRaw)
  const fault = { window, write, target: file, originalFile, before: statIdentity(before), after: statIdentity(after),
    originalAfter: statIdentity(originalAfter), source_sha256: sha(raw), foreign_sha256: sha(foreignRaw), bytes: raw.length,
    installedUtc: utc(), parentPid: process.pid, parentArgv: process.argv, retention,
    directorySyncs, namesBefore, namesAfter, othersBefore, othersAfter,
    inventory_exclusion: 'Only target leaf and containing directory own metadata; parent ctime/mtime necessarily change on rename' }
  context.artifact('fault/replacement.json', fault)
  return fault
}

async function swapped(context, t, role) {
  const f = await context.fixture(t)
  const worker = new Worker(context, { operation: 'inode-call', method: 'request', podcastDir: f.root,
    args: { request: f.request }, faultRole: role })
  let primary
  try {
    await worker.start()
    const window = await worker.waitEvent(row => row.event === 'SWAP_WINDOW' && row.role === role, limit('boundary_wait_ms'))
    if (!window) {
      const result = await worker.finish()
      context.artifact('fault/not-reached.json', { actualAttempt: worker.events.filter(row => row.event === 'API_ENTER'), result,
        observedIO: worker.events.filter(row => row.event.startsWith('IO_')) })
      if (!result.ok) throw new NotReached('real request failed before the named inode boundary: ' + JSON.stringify(result.error))
      throw new HarnessError('legal completed request has no supported observable created-fd window: OBSERVER_GAP')
    }
    const fault = replaceSameBytes(context, f, worker, window)
    worker.child.stdin.write('R')
    const result = await worker.finish()
    const foreignRead = worker.events.filter(row => row.event === 'IO_READ' && row.path === fault.target &&
      row.identity && sameInode(row.identity, fault.after) && row.sha256 === fault.foreign_sha256)
    const adoption = result.ok === true && result.value?.status === 'WRITER_RESERVED' && foreignRead.length > 0
    context.artifact('fault/actual-result.json', { result, foreignRead, acceptedForeign: adoption,
      exactCreatedIdentity: fault.before, exactForeignIdentity: fault.after })
    if (result.ok) {
      if (!adoption) throw new NotReached('request returned success without the exact WRITER_RESERVED + foreign-inode read required to reproduce this P1')
      response(result, 'WRITER_RESERVED')
      throw new ProductViolation('P1 reproduced: real WRITER_RESERVED adopted a same-bytes foreign inode; see actual foreign IO_READ')
    }
    // A different error is not evidence that the inode-continuity check worked.
    if (!result.nativeError || result.error?.critical !== true || result.error?.code !== 'NATIVE_WRITER_OWNERSHIP_UNKNOWN') {
      throw new NotReached('different failure after actual replacement; no inode rejection/adoption conclusion: ' + JSON.stringify(result.error))
    }
    const observations = worker.events.filter(row => row.sequence > window.sequence &&
      (row.role === role || row.event === 'SWAP_RESUMED'))
    const identityDriftObserved = observations.some(row => row.identity && row.path === fault.target &&
      !sameInode(row.identity, window.opened)) ||
      observations.some(row => row.identity && row.open_id === window.open_id && !sameGeneration(row.identity, fault.write.identity))
    context.artifact('fault/rejection-causality.json', { identityDriftObserved, observations,
      journal_inventory_unchanged_outside_target: true,
      limit: 'Observed identity drift is not proof product compared it; exact W source remains a separate review gate' })
    if (!identityDriftObserved) throw new NotReached('typed UNKNOWN lacks an observed post-swap inode/generation drift boundary; no P1-specific PASS')
    typed(result, 'NATIVE_WRITER_OWNERSHIP_UNKNOWN')
    const remaining = fs.lstatSync(fault.target)
    assert.ok(remaining.isFile() && remaining.nlink === 1 && sameInode(remaining, fault.after), 'foreign target inode must remain untouched')
    assert.equal(metadataRef(fault.target).sha256, fault.foreign_sha256)
    const beforeNew = context.snapshot('fault-before-new-request', f)
    const newRequest = { ...f.request, request_id: requestId() }
    typed(await api(context, f, 'request', { request: newRequest }), 'NATIVE_WRITER_OWNERSHIP_UNKNOWN')
    assert.deepEqual(inventory(f.base), beforeNew, 'partial unknown owner must not admit another reservation')
  } catch (error) { primary = error; throw error }
  finally {
    try { await worker.cleanup() } catch (error) {
      context.errors.push({ label: 'fault worker cleanup', harness: true, error: errorValue(error), primary: primary ? errorValue(primary) : null })
      if (!primary) throw error
    }
  }
}

function sameFdWitness(context, worker, role) {
  const rows = worker.events
  const opened = rows.find(row => row.event === 'IO_OPEN' && row.role === role && row.created)
  assert.ok(opened, role + ' original O_EXCL open observed')
  const written = rows.findLast(row => row.event === 'IO_WRITE' && row.open_id === opened.open_id)
  assert.ok(written && written.bytes > 0, role + ' actual successful product write observed')
  const read = rows.find(row => row.event === 'IO_READ' && row.open_id === opened.open_id &&
    row.evidence_kind === 'product-returned-complete-bytes' && row.sequence > written.sequence &&
    sameInode(row.identity, opened.opened) && sameGeneration(row.generation, written.identity) &&
    sameGeneration(row.identity, row.generation) && row.bytes === written.bytes && row.sha256 === written.sha256)
  assert.ok(read, role + ' complete product readback on its ORIGINAL created descriptor before close')
  const close = rows.find(row => row.event === 'IO_CLOSE' && row.open_id === opened.open_id)
  assert.ok(close && close.sequence > read.sequence, role + ' original descriptor kept through complete readback')
  const fileSync = rows.find(row => row.event === 'IO_FILE_FSYNC' && row.open_id === opened.open_id &&
    row.sequence > written.sequence && row.sequence < read.sequence && sameGeneration(row.identity, read.generation))
  assert.ok(fileSync, role + ' actual file fsync after complete write and before same-generation readback')
  const dirSync = rows.find(row => row.event === 'IO_DIR_FSYNC' && row.path === path.dirname(opened.path) &&
    row.sequence > fileSync.sequence && row.sequence < close.sequence)
  assert.ok(dirSync, role + ' actual parent directory fsync after file fsync and while created fd remains open')
  const finalChecksAfter = Math.max(read.sequence, dirSync.sequence)
  const heldCheck = rows.find(row => row.event === 'IO_FSTAT' && row.open_id === opened.open_id &&
    row.sequence > finalChecksAfter && row.sequence < close.sequence && sameGeneration(row.identity, read.generation))
  const namedCheck = rows.find(row => row.event === 'IO_NAMED_STAT' && row.path === opened.path &&
    row.sequence > finalChecksAfter && row.sequence < close.sequence && sameGeneration(row.identity, read.generation))
  assert.ok(heldCheck && namedCheck, role + ' final fd/leaf identity, mtime and ctime stable after both readback and directory fsync')
  const unstable = rows.filter(row => row.open_id === opened.open_id &&
    ['IO_READ_GENERATION_DRIFT', 'IO_READ_GENERATION_RESET'].includes(row.event) && row.sequence < close.sequence)
  assert.deepEqual(unstable, [], role + ' chunks may not be stitched across distinct generations')
  context.artifact('same-fd/' + role.toLowerCase() + '.json', { opened, written, fileSync, read, dirSync, heldCheck, namedCheck, close,
    cold_read_is_not_product_read: true, worker: worker.prefix,
    source_review_required: 'Observed product stat calls and stable values do not establish that product compared them; W comparison logic needs separate source review' })
}

async function normalSameFd(context, t, roles) {
  const f = await context.fixture(t)
  const { worker, result } = await observed(context, f, 'request', { request: f.request })
  const reserved = response(result, 'WRITER_RESERVED')
  // Run the complete legal public control before asserting the new witness; a
  // missing same-fd witness never becomes a fake assertion that normal ran.
  await finishNormal(context, f, reserved)
  for (const role of roles) await context.check(role + ' same-fd continuity', () => sameFdWitness(context, worker, role))
}

const handlers = {
  'KINO-GOLDEN-PUBLIC': golden,
  'KINO-INTENT-SWAP': (context, t) => swapped(context, t, 'INTENT'),
  'KINO-REQUEST-SWAP': (context, t) => swapped(context, t, 'REQUEST'),
  'KINO-RECORD-SWAP': (context, t) => swapped(context, t, 'RECORD'),
  'KINO-INTENT-SAMEFD': (context, t) => normalSameFd(context, t, ['INTENT']),
  'KINO-REQUEST-RECORD-SAMEFD': (context, t) => normalSameFd(context, t, ['REQUEST', 'RECORD']),
}

for (const id of IDS) test(id, { concurrency: false }, async t => {
  requireHarness(EXPECTED.schema === 'podcast-k-writer-inode-acceptance/v1', 'Root inode expected schema missing')
  const definition = EXPECTED.cases.find(row => row.case_id === id)
  requireHarness(definition && Array.isArray(definition.source_refs) && definition.source_refs.length,
    'Root inode expected source_refs missing: ' + id)
  const context = new Context(id); let primary; let status = 'PASS'
  try {
    await handlers[id](context, t)
    if (context.errors.length) {
      if (context.errors.some(row => row.harness)) throw new HarnessError('subcase harness/cleanup error')
      throw new ProductViolation('actual inode-continuity assertion failed; see original subcase errors')
    }
  } catch (error) {
    primary = error
    status = error instanceof HarnessError || definition.golden ? 'HARNESS_ERROR'
      : error instanceof NotReached ? 'NOT_REACHED' : 'EXPECTED_RED'
  } finally {
    // Preserve original bytes, streams and cleanup before genuineEpisode's own
    // registered after hook removes the isolated workspace.
    status = await context.persist(primary, status, definition)
  }
  if (status === 'HARNESS_ERROR') throw new HarnessError('inode case evidence/mechanism/cleanup failed', { cause: primary })
  if (primary) throw primary
})
