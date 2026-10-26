import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { spawn, spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import test from 'node:test'

const HERE = path.dirname(fileURLToPath(import.meta.url))
export const PROJECT_ROOT = path.resolve(HERE, '../../..')
const EXPECTED_FILE = path.resolve(HERE, '../../review/system-completion-2026-10-26/desktop-ready/cloud-workorders/desktop-k-contract-tests-expected-cases.json')
const EXPECTED_BYTES = fs.readFileSync(EXPECTED_FILE)
export const EXPECTED = JSON.parse(EXPECTED_BYTES.toString('utf8'))
const WORKER = path.join(HERE, 'native-writer-contract-worker.mjs')
const RealDate = Date
export const utc = () => new RealDate().toISOString()
export const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
export const jsonBytes = value => Buffer.from(JSON.stringify(value, null, 2) + '\n')
const delay = ms => new Promise(resolve => setTimeout(resolve, ms))

export class HarnessError extends Error {}
export class NotReached extends Error {}
export class ProductViolation extends Error {}

function clean(relative) {
  if (typeof relative !== 'string' || !relative || path.isAbsolute(relative) ||
      relative.split('/').some(part => !part || part === '.' || part === '..')) throw new HarnessError('unsafe proof path')
  return relative
}
function write(file, bytes) {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 })
  fs.writeFileSync(file, bytes, { mode: 0o600 })
}
export function inventory(root) {
  const rows = []
  const visit = (file, relative) => {
    let stat
    try { stat = fs.lstatSync(file) } catch (error) {
      if (error.code === 'ENOENT') { rows.push({ path: relative, type: 'absent' }); return }
      throw error
    }
    const row = { path: relative, dev: stat.dev, ino: stat.ino, mode: stat.mode, uid: stat.uid,
      gid: stat.gid, nlink: stat.nlink, size: stat.size, mtimeMs: stat.mtimeMs, ctimeMs: stat.ctimeMs }
    if (stat.isSymbolicLink()) Object.assign(row, { type: 'symlink', target: fs.readlinkSync(file) })
    else if (stat.isDirectory()) {
      row.type = 'directory'; rows.push(row)
      for (const name of fs.readdirSync(file).sort()) visit(path.join(file, name), relative === '.' ? name : relative + '/' + name)
      return
    } else if (stat.isFile()) { const raw = fs.readFileSync(file); Object.assign(row, { type: 'file', bytes: raw.length, sha256: sha(raw) }) }
    else row.type = stat.isFIFO() ? 'fifo' : 'special'
    rows.push(row)
  }
  visit(root, '.')
  return rows
}
export const sameTree = (left, right) => assert.deepEqual(left, right)
export function requestId() { return utc().replace(/[-:]/gu, '').slice(0, 15) + 'Z-' + crypto.randomBytes(8).toString('hex') }
export const cancelValue = reason => ({ schema: 'podcast-native-writer-cancel/v1', reason })
export function metadataRef(file) {
  const raw = fs.readFileSync(file)
  return { path: file, bytes: raw.length, sha256: sha(raw) }
}
function processIdentity(pid) {
  try {
    const readStart = () => {
      const text = fs.readFileSync('/proc/' + pid + '/stat', 'utf8')
      return text.slice(text.lastIndexOf(')') + 2).split(' ')[19]
    }
    const before = readStart()
    const raw = fs.readFileSync('/proc/' + pid + '/cmdline')
    const after = readStart()
    if (!before || before !== after) return null
    return { pid, startTicks: before, argv: raw.toString('utf8').split('\0').filter(Boolean),
      cmdlineBase64: raw.toString('base64'), observedUtc: utc() }
  } catch { return null }
}
function errorValue(error) {
  return { name: error?.name, message: String(error?.message ?? error), code: error?.code,
    stack: error?.stack, cause: error?.cause ? String(error.cause.message ?? error.cause) : null }
}

class Worker {
  constructor(context, payload) {
    this.context = context; this.number = ++context.workerCount; this.events = []; this.stdout = []; this.stderr = []
    this.prefix = 'workers/' + String(this.number).padStart(3, '0')
    this.input = path.join(context.directory, this.prefix + '.input.json')
    write(this.input, jsonBytes(payload))
    this.startedUtc = utc(); this.argv = [process.execPath, WORKER, this.input]
    this.child = spawn(process.execPath, [WORKER, this.input], {
      cwd: PROJECT_ROOT, stdio: ['pipe', 'pipe', 'pipe'],
      env: Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_'))),
    })
    context.children.add(this)
    this.pid = this.child.pid; this.initialIdentity = this.pid ? processIdentity(this.pid) : null
    this.startTicks = this.initialIdentity?.startTicks ?? null
    // Both listeners exist before any awaited READY, barrier or output.
    this.exitPromise = new Promise(resolve => {
      this.child.once('exit', (code, signal) => { this.exit = { code, signal, at: utc() }; resolve(this.exit) })
      this.child.once('error', error => { this.spawnError = errorValue(error); resolve({ error: this.spawnError }) })
    })
    this.closePromise = new Promise(resolve => {
      this.child.once('close', (code, signal) => { this.closed = { code, signal, at: utc() }; resolve(this.closed) })
    })
    this.child.stdin.on('error', error => { this.stdinError = errorValue(error) })
    let pending = ''
    this.child.stdout.on('data', bytes => {
      this.stdout.push(Buffer.from(bytes)); pending += bytes.toString('utf8')
      while (pending.includes('\n')) {
        const at = pending.indexOf('\n'); const line = pending.slice(0, at); pending = pending.slice(at + 1)
        try { this.events.push(JSON.parse(line)) } catch { this.events.push({ event: 'NON_JSON_STDOUT', line }) }
      }
    })
    this.child.stderr.on('data', bytes => this.stderr.push(Buffer.from(bytes)))
  }
  async waitEvent(predicate, timeout = 7000) {
    const deadline = RealDate.now() + timeout
    while (RealDate.now() < deadline) {
      const found = this.events.find(predicate)
      if (found) return found
      if (this.closed || this.spawnError) return null
      await delay(10)
    }
    return null
  }
  async start() {
    const ready = await this.waitEvent(event => event.event === 'WORKER_READY')
    if (!ready) throw new HarnessError('worker READY missing: ' + JSON.stringify(this.spawnError ?? this.events))
    this.ready = ready
    this.passiveIdentity = this.pid ? processIdentity(this.pid) : null
    if (!this.passiveIdentity?.startTicks || !this.passiveIdentity.argv.length) throw new HarnessError('parent passive postexec identity missing')
    if (this.passiveIdentity.argv.length !== this.argv.length ||
        this.passiveIdentity.argv.some((value, at) => value !== this.argv[at])) throw new HarnessError('parent postexec argv mismatch')
    if (ready.pid !== this.pid || String(ready.startTicks) !== this.passiveIdentity.startTicks) throw new HarnessError('READY identity differs from parent OS readback')
    if (this.startTicks === null) {
      // Retain the now-verified identity for safe cleanup, but refuse this operation.
      this.startTicks = this.passiveIdentity.startTicks
      throw new HarnessError('initial parent startTicks unavailable')
    }
    if (this.passiveIdentity.startTicks !== this.startTicks) throw new HarnessError('postexec PID start identity changed')
    this.child.stdin.write('S')
    return this
  }
  async finish(timeout = 7000) {
    const result = await Promise.race([this.closePromise, delay(timeout).then(() => null)])
    if (result === null) throw new ProductViolation('actual worker timed out after API attempt: ' + JSON.stringify(this.events.slice(-5)))
    if (this.spawnError) throw new HarnessError('worker spawn: ' + JSON.stringify(this.spawnError))
    const failure = this.events.find(event => event.event === 'HARNESS_ERROR')
    if (failure) throw new HarnessError(failure.error?.message ?? 'worker harness failure')
    return this.events.findLast(event => event.event === 'RESULT')
  }
  async kill(signal = 'SIGKILL') {
    this.killAttempts ??= []
    if (this.child.exitCode === null && this.child.signalCode === null && this.pid) {
      const current = processIdentity(this.pid)
      if (!this.startTicks || !current?.startTicks || current.startTicks !== this.startTicks ||
          current.argv.length !== this.argv.length || current.argv.some((value, at) => value !== this.argv[at])) {
        throw new HarnessError('refuse kill without matching passive startTicks/cmdline')
      }
      this.killAttempts.push({ signal, pid: this.pid, identity: current, at: utc(), sent: this.child.kill(signal) })
    }
    const ended = await Promise.race([this.closePromise, delay(2000).then(() => null)])
    if (!ended) throw new HarnessError('own worker not reaped after ' + signal)
    return ended
  }
  async cleanup() {
    try {
      if (!this.closed && !this.spawnError) {
        try { await this.kill('SIGTERM') } catch (primary) {
          this.cleanupPrimary = errorValue(primary)
          await this.kill('SIGKILL')
        }
      }
    } finally { this.persist() }
  }
  persist() {
    this.context.bytes(this.prefix + '.stdout.bin', Buffer.concat(this.stdout))
    this.context.bytes(this.prefix + '.stderr.bin', Buffer.concat(this.stderr))
    this.context.artifact(this.prefix + '.json', { argv: this.argv, pid: this.pid, startTicks: this.startTicks,
      startedUtc: this.startedUtc, initialIdentity: this.initialIdentity, passiveIdentity: this.passiveIdentity,
      ready: this.ready, exit: this.exit, closed: this.closed, spawnError: this.spawnError,
      events: this.events, killAttempts: this.killAttempts, stdinError: this.stdinError, cleanupPrimary: this.cleanupPrimary })
  }
}

class CaseContext {
  constructor(id, golden) {
    this.id = id; this.golden = golden; this.children = new Set(); this.fixtures = []; this.workerCount = 0
    this.errors = []; this.trace = []; this.artifacts = new Set(); this.startedUtc = utc()
    const root = process.env.PODCAST_NATIVE_PROOF_ROOT
    if (!root || !path.isAbsolute(root)) throw new HarnessError('PODCAST_NATIVE_PROOF_ROOT required')
    this.proofRoot = fs.realpathSync(root); this.directory = path.join(this.proofRoot, id)
    fs.mkdirSync(this.directory, { recursive: false, mode: 0o700 })
  }
  bytes(name, bytes) {
    try { clean(name); write(path.join(this.directory, name), bytes); this.artifacts.add(name) }
    catch (cause) { throw new HarnessError('proof artifact write failed: ' + name, { cause }) }
  }
  artifact(name, value) { this.bytes(name, jsonBytes(value)) }
  check(action, label) { try { action() } catch (error) { this.errors.push({ label, error: errorValue(error) }) } }
  conclude() { if (this.errors.length) throw new ProductViolation(JSON.stringify(this.errors)) }
  async worker(payload) {
    const child = new Worker(this, payload)
    try { return await child.start() } catch (error) { await child.cleanup(); throw error }
  }
  async call(payload, timeout) {
    const worker = await this.worker(payload)
    try {
      const result = await worker.finish(timeout)
      if (!result) throw new HarnessError('RESULT missing for actual worker')
      this.trace.push({ operation: payload.operation, result })
      return result
    } finally { await worker.cleanup() }
  }
  async fixture(t) {
    try {
      const [{ genuineEpisode }, { provisionWebNormalAuthority, resolveLineageAuthority }, { loadEpisodeContract }] =
        await Promise.all([import('../lib/podcast-web-session.test.mjs'), import('../lib/podcast-web-session.mjs'),
          import('../lib/episode-contract.mjs')])
      const fixture = genuineEpisode(t, 'wed', { stopAt: 'raw', episodeNumber: 58 })
      const workspace = path.resolve(fixture.root, '../../..')
      const registryFile = path.join(fixture.root, 'episode-registry.json')
      const registry = JSON.parse(fs.readFileSync(registryFile, 'utf8')); const entry = registry.episodes[fixture.ep]
      const date = new RealDate(RealDate.now() + 3 * 86400000)
      while (date.getUTCDay() !== 3) date.setUTCDate(date.getUTCDate() + 1)
      entry.air_date = date.toISOString().slice(0, 10); entry.weekday = 'wed'; entry.slot_type = 'wed'; entry.status = 'planned'
      registry.active_episode = fixture.ep; fs.writeFileSync(registryFile, jsonBytes(registry))
      const repo = path.dirname(fixture.root); const git = []
      for (const args of [['init', '-q'], ['remote', 'add', 'origin', 'https://github.com/qw2811569/jcv-podcast.git']]) {
        const started = utc()
        const child = spawnSync('/usr/bin/git', ['-C', repo, ...args], {
          encoding: 'utf8', env: Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_'))),
        })
        git.push({ argv: ['/usr/bin/git', '-C', repo, ...args], pid: child.pid, status: child.status,
          signal: child.signal, stdout: child.stdout, stderr: child.stderr, started, finished: utc() })
        if (child.error || child.status !== 0) throw new HarnessError('private git setup failed')
      }
      const provision = provisionWebNormalAuthority({ podcastDir: fixture.root, approvedBy: 'local-conformance-fixture', approvedAt: utc() })
      if (provision.status !== 'AUTHORITY_PROVISIONED') throw new HarnessError('original provision: ' + JSON.stringify(provision))
      const authority = resolveLineageAuthority({ podcastDir: fixture.root })
      if (authority.status !== 'AUTHORITY_BOUND') throw new HarnessError('original authority reader: ' + JSON.stringify(authority))
      const contract = loadEpisodeContract({ podcastDir: fixture.root, episodeArg: 'auto' })
      const request = { schema: 'podcast-native-writer-request/v1', request_id: requestId(), episode: fixture.number,
        air_date: entry.air_date, slot_type: 'wed', mode: 'future-prepare' }
      assert.match(request.request_id, /^\d{8}T\d{6}Z-[a-z0-9]{6,32}$/u)
      const value = { ...fixture, workspace, repo, registryFile, registry, entry, request, authority: authority.root,
        bindingId: authority.binding_id, base: path.join(authority.root, 'native-writer'), git, provision, contract }
      this.fixtures.push(value)
      this.artifact('fixture-' + this.fixtures.length + '.json', {
        root: value.root, workspace, request, git, provision, authority, contract: { episode: contract.episode, registry: contract.registry },
        source: EXPECTED.contract_sources.fixture84, initialInventory: inventory(workspace),
      })
      return value
    } catch (cause) { throw new HarnessError('genuine fixture/provision failed: ' + cause.message, { cause }) }
  }
  async checkpoint(t) {
    const fixture = await this.fixture(t)
    const reserve = await this.call({ operation: 'request', podcastDir: fixture.root, request: fixture.request })
    requireSuccess(reserve, 'WRITER_RESERVED')
    fixture.writerRef = reserve.value.writer_ref
    const read = await this.call({ operation: 'read', podcastDir: fixture.root, writerRef: fixture.writerRef })
    requireSuccess(read, 'WRITER_READ'); fixture.read = read.value
    this.artifact('checkpoint-' + this.fixtures.length + '.json', { reserve, read })
    return fixture
  }
  snapshot(label, root) {
    const rows = inventory(root)
    this.artifact(label + '.inventory.json', { root, entries: rows })
    for (const row of rows) {
      if (row.type === 'file') this.bytes('snapshots/' + label + '/' + row.path, fs.readFileSync(path.join(root, row.path)))
    }
    return rows
  }
  async persist(primary, status) {
    const cleanup = []; const secondary = []
    for (const child of this.children) {
      try { await child.cleanup(); cleanup.push({ pid: child.pid, reaped: Boolean(child.closed || child.spawnError) }) }
      catch (error) {
        cleanup.push({ pid: child.pid, error: errorValue(error) })
        secondary.push({ phase: 'worker-cleanup', pid: child.pid, error: errorValue(error) })
      }
    }
    const rows = []
    try {
      for (let i = 0; i < this.fixtures.length; i++) {
        const f = this.fixtures[i]; const all = inventory(f.workspace)
        rows.push({ root: f.workspace, entries: all })
        // Preserve writer/authority originals and inputs, not unrelated synthetic materials.
        for (const row of all) {
          if (row.type !== 'file') continue
          const file = path.join(f.workspace, row.path)
          const relevant = file.startsWith(f.authority + path.sep) || file === f.registryFile ||
            file.endsWith('/.podcast-local.json') || file.endsWith('/.git/config') ||
            file.endsWith('/worker.lock') || file.endsWith('/recording-binding.json') ||
            file.endsWith('/recording-completed.json') || file.endsWith('/author-transaction.json') ||
            file.endsWith('/inbox-transaction.json') || file.includes('/conformance-extra/')
          if (relevant) {
            const storedPath = 'fixture-bytes/' + i + '/' +
              row.path.split('/').map(part => part === '.git' ? 'git-metadata' : part).join('/')
            const raw = fs.readFileSync(file)
            this.bytes(storedPath, raw)
            row.original_path = row.path
            row.saved_ref = { path: this.id + '/' + storedPath, bytes: raw.length, sha256: sha(raw) }
          }
        }
      }
      if (!rows.length) rows.push({ root: this.directory, entries: inventory(this.directory) })
      this.artifact('inventory.json', { entries: rows })
    } catch (error) {
      secondary.push({ phase: 'inventory-capture', error: errorValue(error) })
      // Keep the partial observations and error. This is HARNESS, never a product RED.
      this.artifact('inventory.json', { entries: rows.length ? rows : [{ root: this.directory, error: errorValue(error) }] })
    }
    const caseAt = EXPECTED.cases.findIndex(row => row.case_id === this.id)
    const definition = EXPECTED.cases[caseAt]
    const authority = {
      expected_file: { path: EXPECTED_FILE, bytes: EXPECTED_BYTES.length, sha256: sha(EXPECTED_BYTES),
        locator: '/cases/' + caseAt, case_id: this.id },
      source_refs: definition.source_refs.map(key => ({ key, ...EXPECTED.contract_sources[key] })),
    }
    const operation = () => ({ case_id: this.id, status, authority, startedUtc: this.startedUtc, finishedUtc: utc(),
      pid: process.pid, argv: process.argv, trace: this.trace, assertions: this.errors,
      primary: primary ? errorValue(primary) : null, secondary, cleanup })
    if (secondary.length) status = 'HARNESS_ERROR'
    this.artifact('operation.json', operation())
    const refs = () => [...this.artifacts].sort().map(name => {
      const file = path.join(this.directory, name); const raw = fs.readFileSync(file)
      return { path: this.id + '/' + name, bytes: raw.length, sha256: sha(raw) }
    })
    let evidence
    try { evidence = refs() } catch (error) {
      secondary.push({ phase: 'evidence-readback', error: errorValue(error) }); status = 'HARNESS_ERROR'
      this.artifact('operation.json', operation())
      evidence = ['inventory.json', 'operation.json'].map(name => {
        const raw = fs.readFileSync(path.join(this.directory, name))
        return { path: this.id + '/' + name, bytes: raw.length, sha256: sha(raw) }
      })
    }
    const indexFile = path.join(this.proofRoot, 'index.json')
    const index = fs.existsSync(indexFile) ? JSON.parse(fs.readFileSync(indexFile, 'utf8')) :
      { schema: 'podcast-conformance-case-index/v1', cases: [] }
    if (index.schema !== 'podcast-conformance-case-index/v1') throw new HarnessError('proof index schema')
    index.cases = index.cases.filter(row => row.case_id !== this.id)
    index.cases.push({ case_id: this.id, status, evidence })
    const rank = new Map(EXPECTED.required_case_ids.map((id, at) => [id, at]))
    index.cases.sort((a, b) => rank.get(a.case_id) - rank.get(b.case_id))
    write(indexFile, jsonBytes(index))
    // No fallible work remains after publishing the actual final case status.
    return { status, secondary }
  }
}

export function contractCase(id, action) {
  const definition = EXPECTED.cases.find(row => row.case_id === id)
  if (!definition) throw new Error('unknown case ' + id)
  test(id, { concurrency: false }, async t => {
    const context = new CaseContext(id, definition.golden)
    let primary; let status = 'PASS'
    try { await action(context, t); context.conclude() }
    catch (error) {
      primary = error
      status = error instanceof HarnessError || definition.golden ? 'HARNESS_ERROR' :
        error instanceof NotReached ? 'NOT_REACHED' : 'EXPECTED_RED'
    } finally {
      try {
        const persisted = await context.persist(primary, status)
        status = persisted.status
        if (status === 'HARNESS_ERROR') primary = new HarnessError('case capture/cleanup failed; original primary and secondary preserved',
          { cause: primary ?? persisted.secondary[0] })
      } catch (error) { primary ??= error; status = 'HARNESS_ERROR'; throw error }
    }
    if (primary) throw primary
  })
}
export async function kernelCheckpoint(context, t) { return context.checkpoint(t) }
export function requireSuccess(result, status) {
  if (!result?.ok) throw new ProductViolation('actual API refused legal operation: ' + JSON.stringify(result))
  if (status) assert.equal(result.value.status, status)
  return result.value
}
export function requireError(result, code) {
  assert.equal(result?.ok, false, 'actual public API must refuse')
  assert.equal(result.error?.critical, true, 'public failure is critical')
  assert.match(result.error?.code ?? '', /^NATIVE_WRITER_/u)
  if (code) assert.equal(result.error.code, code)
}
