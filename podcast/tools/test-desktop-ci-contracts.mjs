#!/usr/bin/env node
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { fileURLToPath } from 'node:url'
import { isolatedEnvironment, verifyLauncherFixture, FIXTURE_DIR, LAUNCHER_FILES } from './test-isolated-runtime.mjs'
import { parseNativeJson, hasExactKeys } from './lib/podcast-native-json.mjs'

// SOURCE-ONLY DRAFT. No callbacks/argv/env overrides select commands at runtime.
export const FRAME_SCHEMA = 'podcast-ci-capture-frames/v1'
export const POLICY_PATH = 'podcast/ci/desktop-capture.policy.json'
export const CATALOG_PATH = 'podcast/ci/desktop-capture.catalog.json'
export const ADAPTER_PATH = 'scripts/ci/desktop-ci-capture-adapter.py'
export const SOURCE_OBJECTS_PATH = 'podcast/ci/desktop-capture.source-objects.json'
const MAX_OUTPUT = 128 * 1024 * 1024
const TOTAL_MS = 1800000
const CLEANUP_MS = 15000
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
let artifactRootForFailure = null
const sha = raw => crypto.createHash('sha256').update(raw).digest('hex')
const json = value => Buffer.from(JSON.stringify(value, null, 2) + '\n')
const mono = () => Number(process.hrtime.bigint()) / 1e6
const fail = code => { throw Object.assign(new Error(code), { code }) }
const exact = (value, keys) => { if (!hasExactKeys(value, keys)) fail('CI_WRAPPER_CLOSED_SCHEMA') }
function clean(value) {
  if (typeof value !== 'string' || !value || value.startsWith('/') || value.includes('\\') ||
      /[\u0000-\u001f\u007f]/u.test(value) || value.split('/').some(part => !part || ['.', '..', '.git'].includes(part))) fail('CI_WRAPPER_PATH')
  return value
}
function sourceRef(value) { if (typeof value !== 'string' || !/^[a-f0-9]{40}$/u.test(value)) fail('CI_WRAPPER_SOURCE_REF'); return value }
function checkedList(values) {
  if (!Array.isArray(values) || !values.length || new Set(values).size !== values.length) fail('CI_WRAPPER_PATH_LIST')
  values.forEach(clean); return values
}
function strict(raw) { return parseNativeJson(raw, { code: 'CI_WRAPPER_JSON' }) }
function importSourceObjects(work, raw, source, deadline) {
  const capsule = strict(raw)
  exact(capsule, ['schema', 'source_commit', 'root_tree', 'total_bytes', 'object_count', 'max_depth', 'objects'])
  if (capsule.schema !== 'podcast-ci-source-objects/v1' || capsule.source_commit !== source ||
      !/^[a-f0-9]{40}$/u.test(capsule.root_tree) || !Array.isArray(capsule.objects) ||
      !capsule.objects.length || capsule.objects.length > 20000 || capsule.object_count !== capsule.objects.length ||
      !Number.isSafeInteger(capsule.max_depth) || capsule.max_depth < 0 || capsule.max_depth > 64 ||
      raw.length > 32 * 1024 * 1024) fail('CI_WRAPPER_SOURCE_OBJECTS')
  const objects = new Map(); let total = 0
  for (const item of capsule.objects) {
    exact(item, ['type', 'oid', 'bytes', 'sha256', 'base64'])
    if (!['commit', 'tree'].includes(item.type) || !/^[a-f0-9]{40}$/u.test(item.oid) ||
        objects.has(item.oid) || !Number.isSafeInteger(item.bytes) || item.bytes < 0) fail('CI_WRAPPER_OBJECT_SHAPE')
    const body = Buffer.from(item.base64, 'base64')
    if (body.toString('base64') !== item.base64 || body.length !== item.bytes || sha(body) !== item.sha256) fail('CI_WRAPPER_OBJECT_PIN')
    total += body.length
    if (total > 16 * 1024 * 1024) fail('CI_WRAPPER_OBJECT_BYTES')
    const oid = git(work, ['hash-object', '-t', item.type, '-w', '--stdin'], deadline, body).toString().trim()
    if (oid !== item.oid) fail('CI_WRAPPER_OBJECT_OID')
    objects.set(oid, { ...item, body })
  }
  if (total !== capsule.total_bytes || objects.get(source)?.type !== 'commit' ||
      [...objects.values()].filter(item => item.type === 'commit').length !== 1) fail('CI_WRAPPER_OBJECT_COUNT')
  const root = /^tree ([a-f0-9]{40})\n/u.exec(objects.get(source).body.toString('utf8'))?.[1]
  if (root !== capsule.root_tree) fail('CI_WRAPPER_OBJECT_ROOT')
  const reached = new Set([source])
  const heights = new Map(), active = new Set(), blobs = new Set()
  const walk = (oid, depth) => {
    if (depth > 64) fail('CI_WRAPPER_OBJECT_DEPTH')
    if (heights.has(oid)) { if (depth + heights.get(oid) > 64) fail('CI_WRAPPER_OBJECT_DEPTH'); return heights.get(oid) }
    if (active.has(oid)) fail('CI_WRAPPER_OBJECT_CYCLE')
    const item = objects.get(oid)
    if (item?.type !== 'tree') fail('CI_WRAPPER_OBJECT_TREE_MISSING')
    reached.add(oid); active.add(oid); let height = 0
    for (let offset = 0; offset < item.body.length;) {
      const space = item.body.indexOf(32, offset), nul = item.body.indexOf(0, space + 1)
      if (space < offset || nul <= space || nul + 21 > item.body.length) fail('CI_WRAPPER_OBJECT_TREE')
      const mode = item.body.subarray(offset, space).toString('ascii')
      const name = new TextDecoder('utf-8', { fatal: true }).decode(item.body.subarray(space + 1, nul))
      if (!name || name.includes('/') || ['.', '..', '.git'].includes(name)) fail('CI_WRAPPER_OBJECT_NAME')
      const child = item.body.subarray(nul + 1, nul + 21).toString('hex')
      if (['40000', '040000'].includes(mode)) height = Math.max(height, 1 + walk(child, depth + 1))
      else {
        if (!['100644', '100755', '120000'].includes(mode)) fail('CI_WRAPPER_OBJECT_BLOB_MISSING')
        blobs.add(child)
      }
      offset = nul + 21
    }
    active.delete(oid); heights.set(oid, height)
    if (depth + height > 64) fail('CI_WRAPPER_OBJECT_DEPTH')
    return height
  }
  if (walk(root, 0) !== capsule.max_depth) fail('CI_WRAPPER_OBJECT_DEPTH')
  if (reached.size !== objects.size) fail('CI_WRAPPER_OBJECT_EXTRA')
  const blobList = [...blobs]
  const checked = git(work, ['cat-file', '--batch-check'], deadline, Buffer.from(blobList.join('\n') + '\n')).toString().trimEnd().split('\n')
  if (checked.length !== blobList.length || checked.some((line, at) => {
    const [oid, type] = line.split(' '); return oid !== blobList[at] || type !== 'blob'
  })) fail('CI_WRAPPER_OBJECT_BLOB_MISSING')
}
function before(deadline) { if (mono() >= deadline) fail('CI_WRAPPER_WHOLE_DEADLINE') }
function git(repo, args, deadline, input) {
  before(deadline)
  const result = spawnSync('/usr/bin/git', ['--no-optional-locks', '-c', 'core.pager=cat', '-C', repo, ...args], {
    input, timeout: Math.max(1, Math.min(5000, Math.floor(deadline - mono()))), killSignal: 'SIGKILL',
    maxBuffer: 32 * 1024 * 1024, env: { PATH: '/usr/bin:/bin', HOME: '/nonexistent',
      GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null', LANG: 'C.UTF-8',
      GIT_AUTHOR_NAME: 'CI private input', GIT_AUTHOR_EMAIL: 'ci@local.invalid',
      GIT_COMMITTER_NAME: 'CI private input', GIT_COMMITTER_EMAIL: 'ci@local.invalid' },
  })
  if (result.error || result.status !== 0 || result.signal) fail('CI_WRAPPER_GIT:' + args[0])
  return result.stdout
}
function writeVerified(file, raw, mode = 0o644) {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 })
  const fd = fs.openSync(file, fs.constants.O_RDWR | fs.constants.O_CREAT | fs.constants.O_EXCL | fs.constants.O_NOFOLLOW, mode)
  let primary
  try {
    fs.writeFileSync(fd, raw); fs.fchmodSync(fd, mode); fs.fsyncSync(fd)
    const before = fs.fstatSync(fd), output = Buffer.alloc(raw.length)
    for (let offset = 0; offset < raw.length;) {
      const count = fs.readSync(fd, output, offset, Math.min(65536, raw.length - offset), offset)
      if (!count) fail('CI_WRAPPER_PRIVATE_COPY_SHORT'); offset += count
    }
    if (fs.readSync(fd, Buffer.alloc(1), 0, 1, raw.length) !== 0) fail('CI_WRAPPER_PRIVATE_COPY_EXTRA')
    const after = fs.fstatSync(fd), named = fs.lstatSync(file)
    const keys = ['dev', 'ino', 'mode', 'nlink', 'size', 'mtimeMs', 'ctimeMs']
    if (!before.isFile() || before.nlink !== 1 || keys.some(key => before[key] !== after[key] || after[key] !== named[key]) || !output.equals(raw)) fail('CI_WRAPPER_PRIVATE_COPY_DRIFT')
  } catch (error) { primary = error; throw error }
  finally {
    try { fs.closeSync(fd) } catch (error) { if (!primary) throw error }
  }
}

export function decodeFrames(bytes) {
  if (!Buffer.isBuffer(bytes) || bytes.length > MAX_OUTPUT || !bytes.length || bytes.at(-1) !== 10) fail('CI_WRAPPER_FRAME_TRUNCATED')
  const output = new Map(); let current = null; let footer = null
  for (const line of new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, -1)).split('\n')) {
    const row = strict(Buffer.from(line))
    if (footer || row.schema !== FRAME_SCHEMA) fail('CI_WRAPPER_FRAME_SCHEMA')
    if (row.type === 'BEGIN' || row.type === 'END') {
      exact(row, ['type', 'schema', 'group', 'kind', 'bytes', 'sha256'])
      if (!Number.isSafeInteger(row.bytes) || row.bytes < 0 || !/^[a-f0-9]{64}$/u.test(row.sha256)) fail('CI_WRAPPER_FRAME_PIN')
      const key = clean(row.group) + ':' + clean(row.kind)
      if (row.type === 'BEGIN') {
        if (current || output.has(key)) fail('CI_WRAPPER_FRAME_DUPLICATE')
        current = { key, declaration: row, parts: [], length: 0 }
      } else {
        if (!current || current.key !== key || current.declaration.group !== row.group || current.declaration.kind !== row.kind ||
            current.declaration.bytes !== row.bytes || current.declaration.sha256 !== row.sha256) fail('CI_WRAPPER_FRAME_END')
        const raw = Buffer.concat(current.parts)
        if (raw.length !== row.bytes || sha(raw) !== row.sha256) fail('CI_WRAPPER_FRAME_HASH')
        output.set(key, raw); current = null
      }
    } else if (row.type === 'CHUNK') {
      exact(row, ['type', 'schema', 'group', 'kind', 'offset', 'bytes', 'sha256', 'base64'])
      if (!current || current.key !== row.group + ':' + row.kind || current.declaration.group !== row.group ||
          current.declaration.kind !== row.kind || row.offset !== current.length ||
          !Number.isSafeInteger(row.bytes) || row.bytes <= 0 || row.bytes > 24576 || typeof row.base64 !== 'string') fail('CI_WRAPPER_FRAME_OFFSET')
      const raw = Buffer.from(row.base64, 'base64')
      if (raw.toString('base64') !== row.base64 || raw.length !== row.bytes || sha(raw) !== row.sha256) fail('CI_WRAPPER_FRAME_CHUNK_HASH')
      current.length += raw.length
      if (current.length > current.declaration.bytes) fail('CI_WRAPPER_FRAME_OVERFLOW')
      current.parts.push(raw)
    } else if (row.type === 'FOOTER') {
      exact(row, ['type', 'schema', 'complete', 'execution_unknown', 'export_incomplete', 'primary', 'secondary',
        'groups', 'source_commit', 'tree_commit', 'private_input', 'artifact_root'])
      if (current || typeof row.complete !== 'boolean' || typeof row.execution_unknown !== 'boolean' ||
          typeof row.export_incomplete !== 'boolean' || !Array.isArray(row.groups) || !Array.isArray(row.secondary)) fail('CI_WRAPPER_FOOTER')
      if (row.complete && (row.execution_unknown || row.export_incomplete || row.primary || row.secondary.length || !row.groups.length)) fail('CI_WRAPPER_FALSE_GREEN')
      footer = row
    } else fail('CI_WRAPPER_FRAME_TYPE')
  }
  if (current || !footer) fail('CI_WRAPPER_FRAME_TRUNCATED')
  return { payloads: output, footer }
}

function procIdentity(pid) {
  try {
    const first = fs.readFileSync('/proc/' + pid + '/stat', 'utf8')
    const ticks = first.slice(first.lastIndexOf(')') + 2).split(' ')[19]
    const argv = fs.readFileSync('/proc/' + pid + '/cmdline').toString('utf8').split('\0').filter(Boolean)
    const last = fs.readFileSync('/proc/' + pid + '/stat', 'utf8')
    if (ticks !== last.slice(last.lastIndexOf(')') + 2).split(' ')[19]) return null
    return { pid, start_ticks: ticks, argv }
  } catch { return null }
}

async function executeAdapter(capsule, work, env, deadline, runtime) {
  const argv = [runtime.python.path, '-I', '-B', path.join(work, ADAPTER_PATH), path.join(capsule, 'context.json')]
  const stdout = fs.openSync(path.join(capsule, 'adapter.stdout.bin'), 'wx', 0o600)
  const stderr = fs.openSync(path.join(capsule, 'adapter.stderr.bin'), 'wx', 0o600)
  const child = spawn(argv[0], argv.slice(1), { cwd: work, env, detached: true, stdio: ['ignore', 'pipe', 'pipe'] })
  let exited; let closed; let spawnError; let intervention = false; let destroyed = false; let transportError
  const chunks = []; const actions = []
  const exit = new Promise(resolve => {
    child.once('exit', (code, signal) => { exited = { code, signal }; resolve(exited) })
    child.once('error', error => { spawnError = String(error); resolve(null) })
  })
  const close = new Promise(resolve => child.once('close', (code, signal) => { closed = { code, signal }; resolve(closed) }))
  const identity = procIdentity(child.pid)
  const signal = value => {
    intervention = true
    const current = procIdentity(child.pid)
    if (!identity || !current || identity.start_ticks !== current.start_ticks || current.argv.join('\0') !== argv.join('\0')) {
      actions.push({ signal: value, refused: 'PID_IDENTITY_UNKNOWN', current }); return
    }
    actions.push({ signal: value, current, sent: child.kill(value) })
  }
  const timerTerm = setTimeout(() => signal('SIGTERM'), Math.max(1, deadline - mono() - CLEANUP_MS))
  const timerKill = setTimeout(() => { if (!closed) signal('SIGKILL') }, Math.max(1, deadline - mono() - 5000))
  let timerHard
  const hard = new Promise(resolve => { timerHard = setTimeout(() => {
    if (!closed) { intervention = true; destroyed = true; child.stdout.destroy(); child.stderr.destroy() }
    resolve(null)
  }, Math.max(1, deadline - mono())) })
  const outputError = error => { transportError = String(error); signal('SIGTERM') }
  process.stdout.on('error', outputError)
  const interrupted = () => signal('SIGTERM')
  for (const name of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(name, interrupted)
  let relay = Promise.resolve()
  child.stdout.on('data', raw => {
    child.stdout.pause()
    const copy = Buffer.from(raw)
    try { fs.writeSync(stdout, copy); chunks.push(copy) }
    catch (error) { outputError(error) }
    relay = relay.then(async () => {
      if (!process.stdout.write(copy)) await once(process.stdout, 'drain')
    }).catch(error => { transportError = String(error); signal('SIGTERM') })
      .finally(() => child.stdout.resume())
  })
  child.stderr.on('data', raw => { try { fs.writeSync(stderr, raw) } catch (error) { outputError(error) } })
  try {
    await Promise.race([close, hard]); await Promise.race([relay, hard]); await Promise.race([exit, hard])
  } finally {
    clearTimeout(timerTerm); clearTimeout(timerKill); clearTimeout(timerHard)
    process.stdout.off('error', outputError)
    for (const name of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.off(name, interrupted)
    fs.fsyncSync(stdout); fs.fsyncSync(stderr); fs.closeSync(stdout); fs.closeSync(stderr)
    writeVerified(path.join(capsule, 'adapter-process.json'), json({ pid: child.pid, argv, identity, exited, closed,
      spawnError, intervention, destroyed, actions, transportError, direct_reaped: Boolean(exited),
      pipe_complete: Boolean(closed && !destroyed), unknown: Boolean(intervention || destroyed || !exited || !closed) }))
  }
  if (spawnError || intervention || destroyed || !exited || !closed || transportError) fail('CI_WRAPPER_EXECUTION_UNKNOWN')
  const decoded = decodeFrames(Buffer.concat(chunks))
  return decoded.footer.complete && exited.code === 0 && !exited.signal ? 0 : 1
}

export async function main() {
  const started = mono(); const deadline = started + TOTAL_MS
  if (process.platform !== 'linux' || process.argv.length !== 2 || fs.realpathSync(process.cwd()) !== fs.realpathSync(ROOT)) fail('CI_WRAPPER_ENTRY')
  if (process.version !== 'v24.13.1') fail('CI_WRAPPER_NODE_RUNTIME')
  const tree = sourceRef(git(ROOT, ['rev-parse', 'HEAD'], deadline).toString().trim())
  const catalogRaw = git(ROOT, ['show', tree + ':' + CATALOG_PATH], deadline)
  const catalog = strict(catalogRaw); exact(catalog, ['schema', 'source_commit', 'groups'])
  if (catalog.schema !== 'podcast-ci-capture-catalog/v2') fail('CI_WRAPPER_CATALOG')
  const source = sourceRef(catalog.source_commit)
  // Required workflows stay fetch-depth1. Import only the declared C commit
  // and necessary trees into this new private ODB; existing T blobs are a
  // read-only alternate. No fetch, parent history, duplicate blob bundle or
  // actual-checkout object/index/ref mutation is needed.
  const capsule = fs.mkdtempSync('/tmp/jcv-ci-capture-'); fs.chmodSync(capsule, 0o700)
  artifactRootForFailure = capsule
  const work = path.join(capsule, 'work'); fs.mkdirSync(work, { mode: 0o700 })
  const template = path.join(capsule, 'git-template'); fs.mkdirSync(template, { mode: 0o700 })
  git(work, ['init', '-q', '--template=' + template], deadline)
  const objectsName = git(ROOT, ['rev-parse', '--git-path', 'objects'], deadline).toString().trim()
  writeVerified(path.join(work, '.git/objects/info/alternates'), Buffer.from(path.resolve(ROOT, objectsName) + '\n'))
  importSourceObjects(work, git(ROOT, ['show', tree + ':' + SOURCE_OBJECTS_PATH], deadline), source, deadline)
  const policyRaw = git(work, ['show', source + ':' + POLICY_PATH], deadline)
  const policy = strict(policyRaw); exact(policy, ['schema', 'source_paths', 'metadata_paths', 'groups', 'limits'])
  if (policy.schema !== 'podcast-ci-capture-policy/v1') fail('CI_WRAPPER_POLICY')
  const paths = checkedList(policy.source_paths), metadata = checkedList(policy.metadata_paths)
  if (paths.some(value => metadata.includes(value)) || !paths.includes(POLICY_PATH) || !paths.includes(ADAPTER_PATH) ||
      !metadata.includes(CATALOG_PATH) || !metadata.includes(SOURCE_OBJECTS_PATH) || metadata.some(value => !/\.(json|md)$/u.test(value))) fail('CI_WRAPPER_SCOPE')
  const changed = git(work, ['diff', '--no-ext-diff', '--name-only', '-z', source, tree], deadline).toString().split('\0').filter(Boolean)
  if (changed.some(value => !metadata.includes(value))) fail('CI_WRAPPER_T_SOURCE_DELTA')
  const sourceRows = git(work, ['ls-tree', '-r', '-z', source], deadline).toString().split('\0').filter(Boolean)
    .map(value => { const [header, name] = value.split('\t'); const [mode, type, blob] = header.split(' '); return { name, mode, type, blob } })
  const entries = new Map(sourceRows.map(row => [row.name, row]))
  for (const relative of [...paths, ...metadata]) {
    before(deadline - CLEANUP_MS)
    const bytes = git(work, ['show', (paths.includes(relative) ? source : tree) + ':' + relative], deadline)
    const row = paths.includes(relative) ? entries.get(relative) : { mode: '100644', type: 'blob' }
    if (!row || row.type !== 'blob' || !['100644', '100755'].includes(row.mode)) fail('CI_WRAPPER_SOURCE_TYPE')
    writeVerified(path.join(work, relative), bytes, row.mode === '100755' ? 0o755 : 0o644)
  }
  const fixture = verifyLauncherFixture(work)
  const home = path.join(capsule, 'home'), workspace = path.join(capsule, 'workspace'), guardBin = path.join(capsule, 'guard-bin')
  for (const directory of [home, workspace, guardBin]) fs.mkdirSync(directory, { mode: 0o700 })
  for (const file of fixture.files) writeVerified(path.join(workspace, file.path), file.bytes, file.path.endsWith('.sh') ? 0o500 : 0o400)
  for (const cli of ['claude', 'codex', 'gemini']) writeVerified(path.join(guardBin, cli), Buffer.from('#!/bin/sh\nexit 127\n'), 0o555)
  const envFile = path.join(capsule, 'empty.env'); writeVerified(envFile, Buffer.alloc(0), 0o600)
  git(work, ['add', '--force', '--', ...paths, ...metadata], deadline)
  const selectedTree = git(work, ['write-tree'], deadline).toString().trim()
  const privateInput = git(work, ['commit-tree', selectedTree, '-p', source], deadline, Buffer.from('Private frozen CI input\n')).toString().trim()
  git(work, ['update-ref', 'HEAD', privateInput], deadline)
  const excludes = policy.groups.map(group => '/' + strict(git(work, ['show', privateInput + ':' + clean(group.manifest_path)], deadline)).unit + '/raw/')
  const exclude = path.join(work, '.git/info/exclude')
  fs.mkdirSync(path.dirname(exclude), { recursive: true, mode: 0o700 })
  fs.writeFileSync(exclude, excludes.join('\n') + '\n', { flag: 'wx', mode: 0o600 })
  const env = isolatedEnvironment({ home, workspace, envFile, guardBin, withWorkspace: true, env: { LANG: process.env.LANG, TZ: process.env.TZ } })
  // This is a fixed OS runtime, not a caller PATH/host override. Its real
  // version/hash are closed before any suite; missing Python3.12 is a concrete
  // pre-H2 dependency, never a synthetic successful probe.
  const python = fs.realpathSync('/usr/bin/python3')
  const version = spawnSync(python, ['--version'], { env, timeout: 5000, killSignal: 'SIGKILL', maxBuffer: 65536 })
  if (version.error || version.status !== 0 || !/^Python 3\.12\.[0-9]+$/u.test(version.stdout.toString().trim())) fail('CI_WRAPPER_PYTHON_RUNTIME')
  const runtime = { node: { path: process.execPath, version: process.version, sha256: sha(fs.readFileSync(process.execPath)) },
    python: { path: python, version: version.stdout.toString().trim(), sha256: sha(fs.readFileSync(python)) } }
  writeVerified(path.join(capsule, 'context.json'), json({ work, actual_checkout: ROOT, source_commit: source,
    tree_commit: tree, private_input: privateInput, started_monotonic: started / 1000, runtime }), 0o400)
  return executeAdapter(capsule, work, env, deadline, runtime)
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().then(code => { process.exitCode = code }).catch(error => {
    process.stderr.write(JSON.stringify({ code: error.code ?? 'CI_WRAPPER_REFUSED', message: error.message,
      artifact_root: artifactRootForFailure, complete: false,
      execution_unknown: error.code === 'CI_WRAPPER_EXECUTION_UNKNOWN' }) + '\n')
    process.exitCode = 1
  })
}
