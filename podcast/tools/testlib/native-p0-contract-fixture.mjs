import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn, spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { StringDecoder } from 'node:string_decoder'

// SOURCE ONLY. Root supplies accepted K and a closed execution projection later.
const HERE = path.dirname(fileURLToPath(import.meta.url))
export const PROJECT_ROOT = path.resolve(HERE, '../../..')
export const WORKER = path.join(HERE, 'native-p0-contract-worker.mjs')
export const PROVIDER = path.join(HERE, 'native-p0-provider.mjs')
const REVIEW = 'podcast/review/system-completion-2026-10-26/desktop-ready/cloud-workorders/'
export const META_PATH = REVIEW + 'desktop-p0-normal-flow-cases.json'
export const ALLOWLIST_PATH = REVIEW + 'desktop-p0-writer-api-allowlist.json'
export const SELECTOR_PATH = REVIEW + 'desktop-p0-full-selectors-v2.json'
export const INPUT_PINS = Object.freeze([
  { path: META_PATH, bytes: 249189, sha256: '5f6b4252523cf95951a322e635386dddf2723e1835fc92015c39fc2dd818b8cb' },
  { path: ALLOWLIST_PATH, bytes: 376, sha256: 'fcceebd879a368cff6d9c9a45a5f204d899414fbf542b1a269718ca6a2de7df6' },
  { path: SELECTOR_PATH, bytes: 3745, sha256: '85ed88a2b0f67fad6ae4e825036a3c5b3b54c499a2684dc6c03904ba55fa45c0' },
])
export const EXECUTION_CLOSURE = Object.freeze({
  scope: 'Root supplies accepted K and the full immutable execution projection; this is not a completeness claim',
  own_paths: ['podcast/tools/lib/podcast-native-p0.contract.test.mjs', 'podcast/tools/lib/podcast-native-writer.contract.test.mjs',
    'podcast/tools/testlib/native-p0-contract-fixture.mjs', 'podcast/tools/testlib/native-p0-contract-worker.mjs', 'podcast/tools/testlib/native-p0-provider.mjs'],
  original_entries: ['podcast/tools/lib/podcast-web-session.test.mjs', 'podcast/tools/lib/podcast-web-session.mjs',
    'podcast/tools/lib/episode-contract.mjs', 'podcast/tools/build-cowork-brief.mjs', 'podcast/tools/check-cowork-brief.mjs',
    'podcast/tools/lib/podcast-source-freeze.mjs', 'podcast/tools/lib/bound-method-snapshots.mjs'],
  future_SUT: ['podcast/tools/lib/podcast-native-writer.mjs', 'podcast/tools/lib/podcast-native-phases.mjs', 'podcast/tools/lib/podcast-native-research-packet.mjs'],
  executables: ['actual process.execPath Node24', '/usr/bin/git', '/usr/bin/flock', '/usr/bin/mkfifo'],
  computed: 'Root metadata literal_import_closure + computed_Git_resources + real required_inputs/method inputs; all fixture source/copy/provider bytes and spawn resources require a Root sealed full closure before GO',
})
const RealDate = Date
export const utc = () => new RealDate().toISOString()
export const newRequestId = () => utc().replace(/[-:]/gu, '').slice(0, 15) + 'Z-' + crypto.randomBytes(8).toString('hex')
export const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
export const jsonBytes = value => Buffer.from(JSON.stringify(value, null, 2) + '\n')
export const canonical = value => Array.isArray(value) ? value.map(canonical) :
  value !== null && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])])) : value
export const canonicalBytes = value => Buffer.from(JSON.stringify(canonical(value)))
export const fileRef = file => { const raw = fs.readFileSync(file); return { path: file, bytes: raw.length, sha256: sha(raw) } }
export const cancelValue = reason => ({ schema: 'podcast-native-writer-cancel/v1', reason })
export const delay = ms => new Promise(resolve => setTimeout(resolve, ms))
export class HarnessError extends Error {}
export class NotReached extends Error {}
export class ProductViolation extends Error {}
let executionUnknown = null
export const errorValue = error => ({ name: error?.name, code: error?.code, critical: error?.critical,
  message: String(error?.message ?? error), stack: error?.stack,
  cause: error?.cause ? errorValue(error.cause) : null })

function readInputs() {
  for (const row of INPUT_PINS) {
    const raw = fs.readFileSync(path.join(PROJECT_ROOT, row.path))
    if (raw.length !== row.bytes || sha(raw) !== row.sha256) throw new HarnessError('Root input pin drift: ' + row.path)
  }
  const meta = JSON.parse(fs.readFileSync(path.join(PROJECT_ROOT, META_PATH), 'utf8'))
  const selectors = JSON.parse(fs.readFileSync(path.join(PROJECT_ROOT, SELECTOR_PATH), 'utf8'))
  assert.deepEqual(Object.keys(selectors).sort(), ['schema', 'selectors', 'required_case_ids', 'golden_case_ids',
    'original_P0_metadata_sha256', 'prior_versions_retained', 'state'].sort())
  assert.equal(selectors.schema, 'podcast-native-p0-selector-manifest/v2')
  assert.equal(selectors.original_P0_metadata_sha256, INPUT_PINS[0].sha256)
  assert.equal(selectors.selectors.length, 11); assert.equal(selectors.required_case_ids.length, 100)
  assert.equal(selectors.golden_case_ids.length, 6)
  assert.equal(new Set(selectors.required_case_ids).size, 100)
  assert.ok(meta.required_case_ids.every(id => selectors.required_case_ids.includes(id)))
  return { meta, selectors }
}
export let META, SELECTORS, META_ERROR
try { const value = readInputs(); META = value.meta; SELECTORS = value.selectors } catch (error) { META_ERROR = error }

function clean(relative) {
  if (typeof relative !== 'string' || !relative || path.isAbsolute(relative) ||
    relative.split('/').some(part => !part || part === '.' || part === '..' || part === '.git')) throw new HarnessError('unsafe evidence path')
  return relative
}
function write(file, bytes) {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 })
  fs.writeFileSync(file, bytes, { mode: 0o600 })
}
export function inventory(root) {
  const rows = []
  function visit(file, relative) {
    let s
    try { s = fs.lstatSync(file) } catch (error) {
      if (error.code === 'ENOENT') { rows.push({ path: relative, type: 'absent' }); return }
      throw error
    }
    const row = { path: relative, dev: s.dev, ino: s.ino, mode: s.mode, nlink: s.nlink,
      size: s.size, mtimeNs: String(s.mtimeMs), ctimeNs: String(s.ctimeMs) }
    if (s.isSymbolicLink()) rows.push({ ...row, type: 'symlink', target: fs.readlinkSync(file) })
    else if (s.isDirectory()) {
      rows.push({ ...row, type: 'directory' })
      for (const name of fs.readdirSync(file).sort()) visit(path.join(file, name), relative === '.' ? name : relative + '/' + name)
    } else if (s.isFile()) { const raw = fs.readFileSync(file); rows.push({ ...row, type: 'file', bytes: raw.length, sha256: sha(raw) }) }
    else rows.push({ ...row, type: s.isFIFO() ? 'fifo' : 'special' })
  }
  visit(root, '.'); return rows
}
export function contentInventory(root) {
  return inventory(root).map(({ path, type, bytes, sha256, target }) => ({ path, type, ...(bytes === undefined ? {} : { bytes, sha256 }), ...(target === undefined ? {} : { target }) }))
}
export function passiveIdentity(pid) {
  try {
    const start = () => { const s = fs.readFileSync('/proc/' + pid + '/stat', 'utf8'); return s.slice(s.lastIndexOf(')') + 2).split(' ')[19] }
    const before = start(); const raw = fs.readFileSync('/proc/' + pid + '/cmdline'); const after = start()
    if (before !== after) return null
    return { pid, start_ticks: before, argv: raw.toString('utf8').split('\0').filter(Boolean), cmdline_base64: raw.toString('base64'), utc: utc() }
  } catch { return null }
}
function groupCensus(pgid) {
  const rows = []
  for (const name of fs.readdirSync('/proc')) {
    if (!/^[0-9]+$/u.test(name)) continue
    try {
      const text = fs.readFileSync('/proc/' + name + '/stat', 'utf8'); const fields = text.slice(text.lastIndexOf(')') + 2).split(' ')
      if (Number(fields[2]) === pgid) rows.push({ pid: Number(name), ppid: Number(fields[1]), pgid,
        session: Number(fields[3]), state: fields[0], start_ticks: fields[19] })
    } catch {}
  }
  return rows
}
function physicalDirectory(file) {
  if (!path.isAbsolute(file) || path.resolve(file) !== file) throw new HarnessError('physical absolute directory required')
  let at = path.parse(file).root
  for (const part of file.slice(at.length).split('/').filter(Boolean)) {
    at = path.join(at, part); const s = fs.lstatSync(at)
    if (s.isSymbolicLink() || !s.isDirectory()) throw new HarnessError('return/proof ancestor must be a physical directory')
  }
  return fs.statSync(file)
}
// Parent-only sealing of the permission child's own return proof. No SUT state
// or permission policy is supplied by this helper, and no child fsync is assumed.
function providerReturnScope(root, expected) {
  const descriptors = [], directories = [], files = new Map()
  const same = (a, b) => ['dev', 'ino', 'mode', 'uid', 'gid', 'size', 'mtimeMs', 'ctimeMs', 'nlink'].every(key => a[key] === b[key])
  const regular = s => s.isFile() && s.nlink === 1
  const verify = () => {
    for (const d of directories) {
      const held = fs.fstatSync(d.fd), named = fs.lstatSync(d.named)
      if (!held.isDirectory() || !named.isDirectory() || held.nlink < 1 ||
          ['dev', 'ino', 'mode', 'uid', 'gid'].some(key => held[key] !== d[key] || named[key] !== d[key]) ||
          fs.readlinkSync('/proc/self/fd/' + d.fd) !== d.path) throw new HarnessError('provider return ancestor/named generation drift')
    }
  }
  const openDir = (named, absolute) => {
    verify(); const before = fs.lstatSync(named)
    if (!before.isDirectory() || before.isSymbolicLink()) throw new HarnessError('provider return directory alias')
    const fd = fs.openSync(named, fs.constants.O_RDONLY | fs.constants.O_DIRECTORY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK)
    descriptors.push(fd)
    const held = fs.fstatSync(fd), after = fs.lstatSync(named)
    if (!held.isDirectory() || held.dev !== before.dev || held.ino !== before.ino ||
        !after.isDirectory() || held.dev !== after.dev || held.ino !== after.ino ||
        fs.readlinkSync('/proc/self/fd/' + fd) !== absolute) throw new HarnessError('provider return directory changed during open')
    const d = { fd, named, path: absolute, dev: held.dev, ino: held.ino, mode: held.mode, uid: held.uid, gid: held.gid }
    directories.push(d); return d
  }
  const close = primary => {
    let secondary
    for (const fd of descriptors.reverse()) { try { fs.closeSync(fd) } catch (error) { secondary ??= error } }
    descriptors.length = 0
    if (!primary && secondary) throw secondary
  }
  const whole = (fd, size) => {
    if (!Number.isSafeInteger(size) || size < 0) throw new HarnessError('provider return invalid file size')
    const chunks = []; let offset = 0
    while (offset < size) {
      const chunk = Buffer.alloc(Math.min(65536, size - offset)), count = fs.readSync(fd, chunk, 0, chunk.length, offset)
      if (count === 0) throw new HarnessError('provider return premature EOF')
      chunks.push(Buffer.from(chunk.subarray(0, count))); offset += count
    }
    if (fs.readSync(fd, Buffer.alloc(1), 0, 1, offset) !== 0) throw new HarnessError('provider return bytes after declared complete size')
    return { raw: Buffer.concat(chunks, offset), eof: true }
  }
  try {
    if (process.platform !== 'linux' || !path.isAbsolute(root) || path.resolve(root) !== root) throw new HarnessError('provider return sealing requires physical Linux root')
    let dir = openDir('/', '/'), absolute = '/'
    for (const part of root.slice(1).split('/')) {
      if (!part || part === '.' || part === '..') throw new HarnessError('provider return root path invalid')
      absolute = path.join(absolute, part); dir = openDir('/proc/self/fd/' + dir.fd + '/' + part, absolute)
    }
    if (dir.dev !== expected.dev || dir.ino !== expected.ino) throw new HarnessError('provider return root generation mismatch')
    const parent = directories.at(-2)
    const seal = (memberNames, child) => {
      if (child.closed?.code !== 0 || child.closed.signal !== null || !child.stdoutEnded || !child.stderrEnded) throw new HarnessError('return proof sealing requires real child exit0 and complete stdio')
      verify()
      const memberDir = openDir('/proc/self/fd/' + dir.fd + '/members', path.join(root, 'members'))
      assert.deepEqual(fs.readdirSync('/proc/self/fd/' + dir.fd).sort(), ['members', 'provider-manifest.bin', 'provider-return.json'])
      assert.deepEqual(fs.readdirSync('/proc/self/fd/' + memberDir.fd).sort(), [...memberNames].sort())
      const wanted = [['provider-return.json', dir], ['provider-manifest.bin', dir], ...memberNames.map(name => ['members/' + name, memberDir])]
      for (const [relative, owner] of wanted) {
        verify(); const named = '/proc/self/fd/' + owner.fd + '/' + path.basename(relative), before = fs.lstatSync(named)
        if (!regular(before)) throw new HarnessError('provider return non-regular/hardlinked file')
        const fd = fs.openSync(named, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK)
        descriptors.push(fd)
        const held = fs.fstatSync(fd)
        if (!regular(held) || !same(before, held) || fs.readlinkSync('/proc/self/fd/' + fd) !== path.join(root, relative)) throw new HarnessError('provider return leaf generation changed')
        const read = whole(fd, held.size), after = fs.fstatSync(fd), current = fs.lstatSync(named)
        if (!regular(after) || !regular(current) || !same(held, after) || !same(after, current) || read.raw.length !== after.size) throw new HarnessError('provider return incomplete bytes or read drift')
        if (relative === 'provider-return.json' && JSON.parse(read.raw).return_generation !== expected.generation) throw new HarnessError('provider return report generation mismatch before sealing')
        files.set(relative, { fd, named, stat: after, raw: read.raw, eof: read.eof })
        fs.fsyncSync(fd); verify()
      }
      fs.fsyncSync(memberDir.fd); fs.fsyncSync(dir.fd); fs.fsyncSync(parent.fd)
      const buffers = new Map(), refs = []
      for (const [relative, file] of files) {
        verify(); const before = fs.fstatSync(file.fd), named = fs.lstatSync(file.named)
        if (!regular(before) || !regular(named) || !same(file.stat, before) || !same(before, named)) throw new HarnessError('provider return changed before durable readback')
        const readback = whole(file.fd, before.size), after = fs.fstatSync(file.fd), current = fs.lstatSync(file.named)
        if (!readback.eof || !readback.raw.equals(file.raw) || !same(before, after) || !same(after, current) || !regular(current)) throw new HarnessError('provider return durable readback drift')
        buffers.set(relative, readback.raw)
        refs.push({ path: relative, bytes: readback.raw.length, sha256: sha(readback.raw), complete_eof: true, same_fd_readback: true })
      }
      verify()
      const report = JSON.parse(buffers.get('provider-return.json'))
      if (report.return_generation !== expected.generation) throw new HarnessError('provider return report generation mismatch')
      return { buffers, proof: { claim: 'LOCAL_SYNTHETIC_PERMISSION_RETURN_PROOF_ONLY', return_generation: expected.generation,
        return_root: { path: root, dev: dir.dev, ino: dir.ino }, child_pid: child.pid, child_start_ticks: child.identity.start_ticks,
        actual_exit: child.closed, stdio_eof: { stdout: child.stdoutEnded, stderr: child.stderrEnded },
        file_fsync: true, member_dir_fsync: true, return_dir_fsync: true, parent_dir_fsync: true, files: refs, sealed_utc: utc() } }
    }
    return { seal, close }
  } catch (primary) { close(primary); throw primary }
}
function executableSourcePins() {
  return [...EXECUTION_CLOSURE.own_paths, ...EXECUTION_CLOSURE.original_entries, ...EXECUTION_CLOSURE.future_SUT].map(relative => {
    const file = path.join(PROJECT_ROOT, relative)
    try { return { ...fileRef(file), path: relative } }
    catch (error) { if (error.code === 'ENOENT') return { path: relative, type: 'absent-capability' }; throw error }
  })
}
async function bounded(promise, ms) {
  let timer
  try { return await Promise.race([promise, new Promise(resolve => { timer = setTimeout(() => resolve(null), ms) })]) }
  finally { clearTimeout(timer) }
}

class Child {
  constructor(context, script, payload, flags = [], gated = true) {
    if (executionUnknown) throw new HarnessError('launch halted after execution unknown: ' + JSON.stringify(executionUnknown))
    this.context = context; this.gated = gated; this.events = []; this.stdout = []; this.stderr = []
    this.number = ++context.childNumber; this.prefix = 'processes/' + String(this.number).padStart(4, '0')
    this.input = path.join(context.directory, this.prefix + '.input.json'); context.artifact(this.prefix + '.input.json', payload)
    this.argv = [process.execPath, ...(typeof flags === 'function' ? flags(this.input) : flags), script, this.input]; this.started_utc = utc()
    const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_') && !['NODE_OPTIONS', 'NODE_PATH', 'BASH_ENV'].includes(key)))
    this.child = spawn(this.argv[0], this.argv.slice(1), { cwd: PROJECT_ROOT, env, detached: true, stdio: ['pipe', 'pipe', 'pipe'] })
    context.children.add(this); this.pid = this.child.pid
    this.exited = new Promise(resolve => {
      this.child.once('exit', (code, signal) => { this.exit = { code, signal, utc: utc() }; resolve(this.exit) })
      this.child.once('error', error => { this.spawnError = errorValue(error); resolve({ spawn_error: this.spawnError }) })
    })
    this.closedPromise = new Promise(resolve => this.child.once('close', (code, signal) => { this.closed = { code, signal, utc: utc() }; resolve(this.closed) }))
    this.child.stdin.on('error', error => { this.stdinError = errorValue(error) })
    const decoder = new StringDecoder('utf8'); let pending = ''
    const consume = text => {
      pending += text
      while (pending.includes('\n')) {
        const at = pending.indexOf('\n'); const line = pending.slice(0, at); pending = pending.slice(at + 1)
        try { this.events.push(JSON.parse(line)) } catch { this.events.push({ event: 'NON_JSON_STDOUT', line }) }
      }
    }
    this.child.stdout.on('data', bytes => { this.stdout.push(Buffer.from(bytes)); consume(decoder.write(bytes)) })
    this.child.stdout.on('end', () => { this.stdoutEnded = true; consume(decoder.end()); if (pending) this.events.push({ event: 'NON_JSON_TAIL', line: pending }) })
    this.child.stderr.on('data', bytes => this.stderr.push(Buffer.from(bytes)))
    this.child.stderr.on('end', () => { this.stderrEnded = true })
    this.child.stdout.on('error', error => { this.stdoutError = errorValue(error) })
    this.child.stderr.on('error', error => { this.stderrError = errorValue(error) })
    this.initial_identity = this.pid ? passiveIdentity(this.pid) : null
  }
  async event(predicate, ms = 7000) {
    const end = RealDate.now() + ms
    while (RealDate.now() < end) {
      const row = this.events.find(predicate)
      if (row) return row
      if (this.closed || this.spawnError) return null
      await delay(5)
    }
    return null
  }
  async start() {
    this.ready = await this.event(row => row.event === 'WORKER_READY' || row.event === 'PROVIDER_READY')
    this.identity = passiveIdentity(this.pid)
    if (!this.ready || !this.identity || !this.initial_identity ||
      this.identity.start_ticks !== this.initial_identity.start_ticks || this.ready.pid !== this.pid ||
      this.ready.startTicks !== undefined && String(this.ready.startTicks) !== this.identity.start_ticks ||
      JSON.stringify(this.identity.argv) !== JSON.stringify(this.argv)) throw new HarnessError('post-exec READY/PID/start-ticks/NUL argv mismatch')
    this.send('S'); return this
  }
  send(byte = 'R') { this.child.stdin.write(byte) }
  async finish(ms = 30000) {
    if (!await bounded(this.closedPromise, ms)) {
      this.timed_out = true
      executionUnknown = { pid: this.pid, reason: 'execution deadline; no further child launches' }
      // A controller timeout is never a synthetic product PASS.
      throw new HarnessError('worker execution deadline; originals retained')
    }
    if (this.spawnError) throw new HarnessError('child spawn failed')
    this.group_residual = groupCensus(this.pid)
    if (this.group_residual.length) {
      executionUnknown = { pid: this.pid, reason: 'launched group has residual processes after close', residual: this.group_residual }
      throw new HarnessError('own process group residual; halt further launches')
    }
    if (!this.stdoutEnded || !this.stderrEnded || this.stdoutError || this.stderrError) {
      executionUnknown = { pid: this.pid, reason: 'stdio capture incomplete after child close' }
      throw new HarnessError('controlled child requires both complete stdio pipes')
    }
    if (!this.exit || this.exit.code !== 0 || this.exit.signal !== null || this.closed.code !== 0 || this.closed.signal !== null) {
      throw new HarnessError('controlled child requires actual exit0 and no signal')
    }
    const harness = this.events.find(row => row.event === 'HARNESS_ERROR')
    if (harness) throw new HarnessError(harness.error?.message ?? 'worker observer/fixture failed')
    const results = this.events.filter(row => row.event === 'RESULT')
    const finished = this.events.filter(row => row.event === 'WORKER_FINISHED')
    const result = results[0]
    if (results.length !== 1 || finished.length !== 1 || finished[0].pid !== this.pid || finished[0].result_count !== 1 ||
      finished[0].protocol !== 'podcast-p0-child/v1' || finished[0].status !== (result.error ? 'API_REJECTED' : 'API_RETURNED') ||
      this.events.indexOf(finished[0]) !== this.events.length - 1 || this.events.indexOf(result) >= this.events.indexOf(finished[0])) {
      throw new HarnessError('child requires one RESULT followed by final WORKER_FINISHED/footer protocol')
    }
    this.result = result; return result
  }
  async kill(signal = 'SIGKILL') {
    if (!this.closed && !this.spawnError && this.pid) {
      const current = passiveIdentity(this.pid)
      if (!current || !this.identity || current.start_ticks !== this.identity.start_ticks ||
        JSON.stringify(current.argv) !== JSON.stringify(this.identity.argv)) {
        executionUnknown = { pid: this.pid, reason: 'unverifiable identity before own kill' }
        throw new HarnessError('refuse signal to an unverifiable process')
      }
      this.signals ??= []; this.signals.push({ signal, identity: current, utc: utc() })
      try { process.kill(-this.pid, signal) } catch (error) { if (error.code !== 'ESRCH') throw error }
    }
    if (!await bounded(this.closedPromise, 2500)) {
      executionUnknown = { pid: this.pid, reason: 'own child not closed/reaped' }
      throw new HarnessError('own child not reaped')
    }
    this.group_residual = groupCensus(this.pid)
    if (this.group_residual.length) {
      executionUnknown = { pid: this.pid, reason: 'own killed group has residual processes after close', residual: this.group_residual }
      throw new HarnessError('own killed group residual; halt further launches')
    }
    return this.closed
  }
  async cleanup() {
    try {
      if (!this.closed && !this.spawnError) {
        try { await this.kill('SIGTERM') } catch (primary) { this.cleanup_primary = errorValue(primary); await this.kill('SIGKILL') }
      }
    } finally { this.persist() }
  }
  persist() {
    this.context.bytes(this.prefix + '.stdout.bin', Buffer.concat(this.stdout))
    this.context.bytes(this.prefix + '.stderr.bin', Buffer.concat(this.stderr))
    this.context.artifact(this.prefix + '.receipt.json', { argv: this.argv, pid: this.pid, initial_identity: this.initial_identity,
      identity: this.identity, ready: this.ready, started_utc: this.started_utc, exit: this.exit, close: this.closed,
      signals: this.signals ?? [], timed_out: this.timed_out ?? false, stdin_error: this.stdinError, spawn_error: this.spawnError,
      group_residual: this.group_residual, cleanup_primary: this.cleanup_primary, events: this.events,
      stdio_complete: { stdout_end: this.stdoutEnded ?? false, stderr_end: this.stderrEnded ?? false,
        stdout_error: this.stdoutError, stderr_error: this.stderrError },
      cleanup_scope: 'own launched process group; escaped descendants UNKNOWN, no whole-tree claim' })
  }
}

export class CaseContext {
  constructor(id) {
    this.id = id; this.children = new Set(); this.fixtures = []; this.artifacts = new Set(); this.errors = []; this.childNumber = 0
    this.returnRoots = new Map(); this.started_utc = utc()
    const root = process.env.PODCAST_NATIVE_PROOF_ROOT
    if (!root) throw new HarnessError('absolute PODCAST_NATIVE_PROOF_ROOT required')
    physicalDirectory(root); this.proofRoot = root; this.directory = path.join(root, id)
    fs.mkdirSync(this.directory, { mode: 0o700 })
    this.sourcePinsBefore = executableSourcePins()
  }
  bytes(relative, raw) { clean(relative); write(path.join(this.directory, relative), raw); this.artifacts.add(relative) }
  artifact(relative, value) { this.bytes(relative, jsonBytes(value)) }
  async subcase(label, action) {
    const start = utc()
    try { const value = await action(); this.artifact('subcases/' + label + '.json', { label, start, end: utc(), status: 'PASS' }); return value }
    catch (error) {
      this.artifact('subcases/' + label + '.json', { label, start, end: utc(), error: errorValue(error) })
      if (error instanceof HarnessError || error instanceof NotReached) throw error
      this.errors.push({ label, error: errorValue(error) }); return null
    }
  }
  async worker(f, payload) {
    const value = { podcastDir: f.root, authorityRoot: f.authority, outputRoot: f.outputRoot,
      ep: f.ep, syntheticNow: f.syntheticNow, ...payload }
    const child = new Child(this, WORKER, value)
    try { return await child.start() } catch (error) { await child.cleanup(); throw error }
  }
  async call(f, payload) {
    const child = await this.worker(f, payload)
    try { const result = await child.finish(); return { ...result, process: child } }
    finally { await child.cleanup() }
  }
  async fixture(t) {
    if (META_ERROR) throw new HarnessError('Root complete metadata missing/drift', { cause: META_ERROR })
    const f = { cleanups: [], setup_roots: [], returnDirs: [], retentionDirs: [], setup_complete: false }
    this.fixtures.push(f)
    const n = this.fixtures.length
    try {
      const [{ genuineEpisode }, { provisionWebNormalAuthority, resolveLineageAuthority, normalSubject }, { loadEpisodeContract }] = await Promise.all([
        import('../lib/podcast-web-session.test.mjs'), import('../lib/podcast-web-session.mjs'), import('../lib/episode-contract.mjs'),
      ])
      // The synchronous original factory may throw after mkdtemp. Register its
      // real created paths and cleanup callbacks before any later fallible step.
      const mkdtemp = fs.mkdtempSync
      fs.mkdtempSync = function(...args) { const root = mkdtemp(...args); f.setup_roots.push(root); return root }
      try { Object.assign(f, genuineEpisode({ after: action => f.cleanups.push(action) }, 'wed', { stopAt: 'raw', episodeNumber: 58 })) }
      finally { fs.mkdtempSync = mkdtemp }
      f.workspace = path.resolve(f.root, '../../..'); f.repo = path.dirname(f.root)
      const placeholder = path.join(f.root, f.ep, 'cowork/staged/research-pack.md')
      const raw = fs.readFileSync(placeholder)
      if (!raw.equals(Buffer.from(META.fixture_normalization.known_placeholder_utf8)) || sha(raw) !== META.fixture_normalization.known_placeholder_sha256) throw new HarnessError('known fixture placeholder drift')
      this.bytes('fixtures/' + n + '/placeholder-before.bin', raw)
      fs.unlinkSync(placeholder)
      f.forbidden = ['cowork/staged/research-pack.md', 'cowork/brief.research.json', 'cowork/brief.writing.json',
        'cowork/source-freeze.json', 'cowork/author-transaction.json', 'cowork/staged/broadcast-script.md',
        'cowork/staged/title-and-description.md', 'cowork/staged/candidate-review.md'].map(relative => path.join(f.root, f.ep, relative))
      if (f.forbidden.some(file => fs.existsSync(file))) throw new HarnessError('fixture is not raw/research-absent before request')
      const git = []
      for (const args of [['init', '-q'], ['remote', 'add', 'origin', 'https://github.com/qw2811569/jcv-podcast.git']]) {
        const started = utc(); const value = spawnSync('/usr/bin/git', ['-C', f.repo, ...args], {
          encoding: 'utf8', timeout: 5000, killSignal: 'SIGKILL', env: Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_'))),
        })
        git.push({ argv: ['/usr/bin/git', '-C', f.repo, ...args], pid: value.pid, started, end: utc(), status: value.status,
          signal: value.signal, stdout: value.stdout, stderr: value.stderr, error: value.error ? errorValue(value.error) : null })
        if (value.error || value.status !== 0) throw new HarnessError('private fixture git bootstrap failed')
      }
      f.provision = provisionWebNormalAuthority({ podcastDir: f.root, approvedBy: 'LOCAL_SYNTHETIC_P0_fixture', approvedAt: utc() })
      const authority = resolveLineageAuthority({ podcastDir: f.root })
      if (f.provision.status !== 'AUTHORITY_PROVISIONED' || authority.status !== 'AUTHORITY_BOUND') throw new HarnessError('genuine authority provision/read failed')
      f.authority = authority.root; f.base = path.join(authority.root, 'native-writer')
      if (fs.existsSync(f.base)) throw new HarnessError('fixture already has a native reservation')
      f.registryFile = path.join(f.root, 'episode-registry.json'); f.registry = JSON.parse(fs.readFileSync(f.registryFile, 'utf8'))
      f.contract = loadEpisodeContract({ podcastDir: f.root, episodeArg: 'auto' })
      f.syntheticNow = f.now.toISOString()
      const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(f.now)
      const day = Object.fromEntries(parts.map(row => [row.type, row.value])); const today = `${day.year}-${day.month}-${day.day}`
      if (f.entry.air_date < today) throw new HarnessError('fixture request date is before its synthetic clock')
      f.request = { schema: 'podcast-native-writer-request/v1', request_id: newRequestId(),
        episode: f.number, air_date: f.entry.air_date, slot_type: 'wed', mode: f.entry.air_date === today ? 'normal' : 'future-prepare' }
      assert.match(f.request.request_id, /^\d{8}T\d{6}Z-[a-z0-9]{6,32}$/u)
      f.subject = normalSubject({ episode: f.ep, airDate: f.entry.air_date, slotType: 'wed' })
      assert.match(f.subject.id, /^[a-f0-9]{64}$/u)
      f.outputRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'podcast-p0-packets-')); physicalDirectory(f.outputRoot)
      f.setup_complete = true
      this.artifact('fixtures/' + n + '/before-request.json', { root: f.root, workspace: f.workspace, outputRoot: f.outputRoot,
        request: f.request, synthetic_clock: f.syntheticNow, real_utc: utc(), git, provision: f.provision, authority,
        contract: f.contract, forbidden: f.forbidden, inventory: inventory(f.workspace) })
      return f
    } catch (cause) {
      f.setup_error = errorValue(cause)
      this.artifact('fixtures/' + n + '/setup-failure.json', { error: f.setup_error, root: f.root, workspace: f.workspace,
        outputRoot: f.outputRoot, created_roots: f.setup_roots, cleanup_callbacks_registered: f.cleanups.length })
      if (cause instanceof HarnessError) throw cause
      throw new HarnessError('original raw fixture failed', { cause })
    }
  }
  createReturnDir(f, label = 'return') {
    const parent = path.dirname(f.outputRoot); const root = fs.mkdtempSync(path.join(parent, 'podcast-p0-' + label + '-'))
    f.returnDirs ??= []; f.returnDirs.push(root)
    const s = physicalDirectory(root); this.returnRoots.set(root, { dev: s.dev, ino: s.ino, root: f.outputRoot, generation: crypto.randomBytes(32).toString('hex') })
    return root
  }
  async provider(f, packet, returnDir) {
    const expected = this.returnRoots.get(returnDir)
    const s = physicalDirectory(returnDir)
    if (!expected || s.dev !== expected.dev || s.ino !== expected.ino || expected.root !== f.outputRoot) throw new HarnessError('returnDir was not precreated/verified by this parent')
    const members = packet.members.map(row => ({ path: row.copy_path, relative_path: row.path, bytes: row.bytes, sha256: row.sha256 }))
    const canary = path.join(PROJECT_ROOT, 'podcast/tools/lib/podcast-native-writer.mjs')
    if (!fs.lstatSync(canary).isFile()) throw new HarnessError('real P3 canary missing')
    const flags = input => ['--permission', '--allow-fs-read=' + PROVIDER, '--allow-fs-read=' + packet.directory,
      '--allow-fs-read=' + input, '--allow-fs-write=' + returnDir]
    const scope = providerReturnScope(returnDir, expected)
    let child, primary
    try {
      child = new Child(this, PROVIDER, { canary, packetRoot: packet.directory, manifestPath: packet.manifest_path,
        manifestRef: fileRef(packet.manifest_path), members, returnDir, returnGeneration: expected.generation }, flags)
      await child.start(); const result = await child.finish()
      assert.equal(child.closed.code, 0); assert.equal(child.closed.signal, null)
      assert.equal(result.value?.status, 'PROVIDER_PACKET_READ')
      const sealed = scope.seal(packet.members.map((_row, index) => String(index).padStart(4, '0') + '.bin'), child)
      const report = JSON.parse(sealed.buffers.get('provider-return.json'))
      assert.deepEqual(sealed.buffers.get('provider-manifest.bin'), fs.readFileSync(packet.manifest_path))
      assert.equal(report.denial.code, 'ERR_ACCESS_DENIED'); assert.equal(report.denial.permission, 'FileSystemRead')
      assert.deepEqual(report.members.map(({ relative_path, bytes, sha256 }) => ({ path: relative_path, bytes, sha256 })),
        packet.members.map(({ path, bytes, sha256 }) => ({ path, bytes, sha256 })))
      for (const [index, row] of packet.members.entries()) assert.deepEqual(sealed.buffers.get('members/' + String(index).padStart(4, '0') + '.bin'), fs.readFileSync(row.copy_path))
      this.artifact('provider-' + child.number + '.durability.json', sealed.proof)
      this.artifact('provider-' + child.number + '.json', { report, returnDir, return_identity: expected }); return child
    } catch (error) { primary = error; throw error }
    finally {
      let secondary
      try { if (child) await child.cleanup() } catch (error) { secondary = error }
      try { scope.close(primary || secondary) } catch (error) { secondary ??= error }
      if (!primary && secondary) throw secondary
    }
  }
  snapshot(label, root) { const result = inventory(root); this.artifact('snapshots/' + label + '.json', result); return result }
  async persist(primary, status) {
    const secondary = []
    for (const child of this.children) {
      try { await child.cleanup() } catch (error) { secondary.push({ phase: 'child-cleanup', error: errorValue(error) }) }
    }
    const preserve = (root, prefix) => {
      const rows = inventory(root); this.artifact(prefix + '/inventory.json', rows)
      for (const row of rows) if (row.type === 'file') {
        const source = path.join(root, row.path)
        const relative = row.path.split('/').map(part => part === '.git' ? 'git-metadata' : part).join('/')
        const raw = fs.readFileSync(source)
        if (raw.length !== row.bytes || sha(raw) !== row.sha256) throw new HarnessError('fixture drift during cold sealing')
        this.bytes(prefix + '/bytes/' + relative, raw)
      }
    }
    for (const [i, f] of this.fixtures.entries()) {
      try {
        if (f.workspace) preserve(f.workspace, 'sealed/' + i + '/workspace')
        for (const [j, root] of f.setup_roots.entries()) if (root !== f.workspace) preserve(root, 'sealed/' + i + '/setup-' + j)
        if (f.outputRoot) preserve(f.outputRoot, 'sealed/' + i + '/packet')
        for (const [j, root] of (f.returnDirs ?? []).entries()) preserve(root, 'sealed/' + i + '/provider-' + j)
        for (const [j, root] of (f.retentionDirs ?? []).entries()) preserve(root, 'sealed/' + i + '/retention-' + j)
      } catch (error) { secondary.push({ phase: 'cold-seal', fixture: i, error: errorValue(error) }) }
    }
    if (!secondary.length && !executionUnknown) {
      for (const f of this.fixtures) {
        try {
          for (const cleanup of f.cleanups) await cleanup()
          for (const root of f.setup_roots) fs.rmSync(root, { recursive: true, force: true })
          if (f.outputRoot) fs.rmSync(f.outputRoot, { recursive: true, force: true })
          for (const root of f.returnDirs ?? []) fs.rmSync(root, { recursive: true, force: true })
          for (const root of f.retentionDirs ?? []) fs.rmSync(root, { recursive: true, force: true })
        } catch (error) { secondary.push({ phase: 'fixture-teardown-after-seal', error: errorValue(error) }) }
      }
    }
    const sourcePinsAfter = executableSourcePins()
    if (JSON.stringify(sourcePinsAfter) !== JSON.stringify(this.sourcePinsBefore)) secondary.push({ phase: 'source-drift', before: this.sourcePinsBefore, after: sourcePinsAfter })
    if (secondary.length || executionUnknown) status = 'HARNESS_ERROR'
    this.artifact('operation.json', { case_id: this.id, definition: META?.cases.find(row => row.case_id === this.id),
      expected_input_pins: INPUT_PINS, closure_contract: EXECUTION_CLOSURE,
      source_pins_before: this.sourcePinsBefore, source_pins_after: sourcePinsAfter,
      started_utc: this.started_utc, finished_utc: utc(), status, primary: primary ? errorValue(primary) : null,
      subcase_failures: this.errors, secondary, execution_unknown: executionUnknown,
      process_count_observed: this.children.size, claim: 'LOCAL_SYNTHETIC; no native/provider identity attestation' })
    this.artifact('inventory.json', [...this.artifacts].sort().map(name => ({ path: name, ...fileRef(path.join(this.directory, name)) })).map(row => ({ ...row, path: row.path.startsWith(this.directory) ? path.relative(this.directory, row.path) : row.path })))
    const evidence = [...this.artifacts].sort().map(name => { const raw = fs.readFileSync(path.join(this.directory, name)); return { path: this.id + '/' + name, bytes: raw.length, sha256: sha(raw) } })
    if (!evidence.some(row => row.bytes > 0)) throw new HarnessError('case has no nonempty evidence')
    const file = path.join(this.proofRoot, 'index.json')
    const index = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : { schema: 'podcast-conformance-case-index/v1', cases: [] }
    if (index.schema !== 'podcast-conformance-case-index/v1' || !Array.isArray(index.cases) || index.cases.some(row => row.case_id === this.id)) throw new HarnessError('case index duplicate/schema; original preserved')
    index.cases.push({ case_id: this.id, status, evidence })
    const order = SELECTORS?.required_case_ids ?? []
    const rank = new Map(order.map((id, at) => [id, at])); index.cases.sort((a, b) => (rank.get(a.case_id) ?? 9999) - (rank.get(b.case_id) ?? 9999))
    const temp = file + '.' + process.pid + '.tmp'; fs.writeFileSync(temp, jsonBytes(index), { flag: 'wx', mode: 0o600 }); fs.renameSync(temp, file)
    // Original bytes were sealed before teardown. No further fallible cleanup follows index publication.
    return { status, secondary }
  }
}

export function requireSuccess(event, statuses = null) {
  if (event.value?.status === 'NOT_REACHED') throw new NotReached(JSON.stringify(event.value.capability_attempt))
  if (event.error) throw new ProductViolation('legal actual API refused: ' + JSON.stringify(event.error))
  if (statuses) assert.ok([].concat(statuses).includes(event.value?.status), 'actual public status: ' + JSON.stringify(event.value))
  return event.value
}
export function requireTyped(event, code = /^NATIVE_(?:WRITER|PHASE)_/u) {
  if (event.value?.status === 'NOT_REACHED') throw new NotReached(JSON.stringify(event.value.capability_attempt))
  assert.ok(event.error, 'actual API must reject')
  if (typeof code === 'string') assert.equal(event.error.code, code)
  else assert.match(event.error.code ?? '', code)
  const family = event.error.code.startsWith('NATIVE_PHASE_') ? 'phase' : 'writer'
  assert.equal(event.error[family === 'phase' ? 'instanceof_native_phase_error' : 'instanceof_native_writer_error'], true,
    'must be the actual corresponding imported class instance, not plain Error with code')
  assert.equal(event.error.critical, true, 'Root scope: typed schema/authority/ownership/integrity/permit/phase violations')
  assert.equal(typeof event.error.has_own_cause, 'boolean')
  assert.equal(typeof event.error.cause_is_error, 'boolean')
  assert.ok(Object.hasOwn(event.error, 'cause'), 'complete serialized actual cause chain is required')
  return event.error
}
export function exact(value, names) { assert.deepEqual(Object.keys(value).sort(), [...names].sort()) }

export function bindPreparationOracle(ctx, f, child) {
  const snapshots = new Map()
  for (const row of child.events) {
    if (!['IO_WRITE', 'IO_READ'].includes(row.event) || row.role !== 'INTENT' || typeof row.rawBase64 !== 'string') continue
    const raw = Buffer.from(row.rawBase64, 'base64')
    let value
    try { value = JSON.parse(raw) } catch { continue }
    if (value.schema !== 'podcast-native-writer-intent/v4' || value.operation !== 'prepare-research') continue
    exact(value, META.closed_schemas_proposal.v4_intent.exact_keys)
    assert.deepEqual(value.writer_ref, f.writerRef, 'actual preparation intent belongs to the true reservation')
    assert.deepEqual(value.request, f.request)
    assert.equal(value.preparation.phase, 'research'); assert.equal(value.preparation.output_root, f.outputRoot)
    assert.equal(new Date(value.observed_at).toISOString(), value.observed_at)
    const digest = sha(raw); snapshots.set(digest, { value, raw, observation: row })
  }
  if (!snapshots.size) {
    if (f.preparationOracle) return f.preparationOracle
    throw new HarnessError('original preparation intent bytes were not observed; cannot invent the normal identity/time oracle')
  }
  assert.equal(snapshots.size, 1, 'the original prepare marker must not be rewritten into a different authority')
  const [digest, snapshot] = [...snapshots][0]
  const oracle = { writer_ref: structuredClone(f.writerRef), observed_at: snapshot.value.observed_at,
    bytes: snapshot.raw.length, sha256: digest, actual_pid: child.pid, observation: snapshot.observation }
  if (f.preparationOracle) assert.equal(oracle.sha256, f.preparationOracle.sha256)
  else f.preparationOracle = oracle
  ctx.bytes('oracle/prepare-intent-' + child.number + '.bin', snapshot.raw)
  ctx.artifact('oracle/prepare-intent-' + child.number + '.json', oracle)
  return f.preparationOracle
}

export function verifyPacket(f, packetRef, phaseRef = null, { permissionControl = false } = {}) {
  exact(packetRef, ['packet_id', 'manifest_ref']); exact(packetRef.manifest_ref, ['path', 'bytes', 'sha256'])
  const directory = path.join(f.outputRoot, packetRef.packet_id); const manifestPath = path.join(directory, 'manifest.json')
  assert.equal(packetRef.manifest_ref.path, manifestPath); assert.deepEqual(fileRef(manifestPath), packetRef.manifest_ref)
  const bytes = fs.readFileSync(manifestPath); const manifest = JSON.parse(bytes)
  exact(manifest, META.closed_schemas_proposal.manifest.exact_keys)
  assert.equal(manifest.schema, 'podcast-native-phase-packet/v1'); assert.equal(manifest.phase, 'research')
  assert.equal(manifest.parent_phase_receipt_ref, null)
  if (!permissionControl) {
    assert.ok(f.writerRef && f.preparationOracle && phaseRef, 'normal packet requires true reservation, original intent bytes and phase identity')
    assert.deepEqual(manifest.owner_ref, f.writerRef)
    assert.deepEqual(f.preparationOracle.writer_ref, f.writerRef)
  } else {
    assert.equal(phaseRef, null, 'synthetic permission structure control cannot attest a P0 phase identity')
    assert.equal(manifest.owner_ref.subject_id, f.subject.id)
  }
  assert.deepEqual(bytes, jsonBytes(manifest)); assert.equal(sha(canonicalBytes(manifest)), packetRef.packet_id)
  if (phaseRef) {
    exact(phaseRef, META.closed_schemas_proposal.phase_ref.exact_keys)
    assert.equal(phaseRef.parent_phase_receipt_ref, null); assert.equal(phaseRef.phase, 'research')
    assert.equal(phaseRef.owner_id, f.writerRef.owner_id)
    assert.equal(phaseRef.request_sha256, f.writerRef.request_sha256)
    assert.deepEqual(phaseRef.packet_ref, packetRef)
  }
  const core = manifest.core; exact(core, META.closed_schemas_proposal.core.exact_keys)
  assert.equal(core.episode, f.ep); assert.equal(core.air_date, f.entry.air_date); assert.equal(core.slot_type, 'wed')
  assert.equal(core.mode, f.request.mode); assert.equal(core.writing_brief, null); assert.deepEqual(core.research_stage, [])
  assert.equal(new Date(core.observed_at).toISOString(), core.observed_at)
  if (!permissionControl) assert.equal(core.observed_at, f.preparationOracle.observed_at, 'bound to original intent bytes, not a second SUT return')
  const briefPath = path.join(f.root, f.ep, 'cowork/brief.research.json')
  const brief = JSON.parse(fs.readFileSync(briefPath)); const methodPath = path.join(f.root, f.ep, 'cowork/method-snapshots/manifest.json')
  const methods = JSON.parse(fs.readFileSync(methodPath)); assert.equal(methods.brief_sha256, sha(fs.readFileSync(briefPath)))
  const sources = brief.required_inputs.map(row => ({ role: row.role, path: row.path, bytes: row.bytes, sha256: row.sha256, producer_lane: row.producer_lane })).sort((a, b) => a.role < b.role ? -1 : a.role > b.role ? 1 : 0)
  assert.deepEqual(core.sources, sources); assert.deepEqual(core.method_inputs, methods.inputs)
  const wanted = new Map()
  const add = row => {
    const previous = wanted.get(row.path)
    if (previous) assert.deepEqual(previous, { path: row.path, bytes: row.bytes, sha256: row.sha256 }, 'dedup only identical content')
    else wanted.set(row.path, { path: row.path, bytes: row.bytes, sha256: row.sha256 })
  }
  for (const row of [core.research_brief, core.source_freeze, core.method_manifest]) { exact(row, ['path', 'bytes', 'sha256']); add(row) }
  for (const row of methods.inputs) add({ path: row.snapshot_path, bytes: row.bytes, sha256: row.sha256 })
  for (const row of sources) add(row)
  assert.equal(core.research_brief.path, f.ep + '/cowork/brief.research.json')
  assert.equal(core.source_freeze.path, f.ep + '/cowork/source-freeze.json')
  assert.equal(core.method_manifest.path, f.ep + '/cowork/method-snapshots/manifest.json')
  const members = [...wanted.values()].sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0).map(row => {
    clean(row.path); const source = path.join(f.root, row.path); const copy = path.join(directory, 'files', row.path)
    const original = fs.readFileSync(source); const bytes = fs.readFileSync(copy)
    assert.equal(original.length, row.bytes); assert.equal(sha(original), row.sha256); assert.deepEqual(bytes, original)
    return { ...row, source_path: source, copy_path: copy }
  })
  const actual = inventory(path.join(directory, 'files')).filter(row => row.type === 'file').map(row => row.path).sort()
  assert.deepEqual(actual, members.map(row => row.path).sort())
  return { manifest, directory, manifest_path: manifestPath, members }
}
