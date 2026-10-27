import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { spawn, spawnSync } from 'node:child_process'
import { gunzipSync } from 'node:zlib'
import { fileURLToPath } from 'node:url'
import { decodeFrames, POLICY_PATH, CATALOG_PATH, ADAPTER_PATH, SOURCE_OBJECTS_PATH } from './test-desktop-ci-contracts.mjs'
import { FIXTURE_DIR, LAUNCHER_FILES } from './test-isolated-runtime.mjs'

// These are mechanism fixtures, not a claim that K/P0/PhaseII/native IO passed.
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const PREFIX = 'podcast/review/system-completion-2026-10-26/desktop-ready/'
const CAPTURE = PREFIX + 'node-source-capture-v2.1.py'
const WRAPPER = 'podcast/tools/test-desktop-ci-contracts.mjs'
const SELF = 'podcast/tools/test-desktop-ci-contracts.test.mjs'
const H1 = 'scripts/ci/podcast-desktop-preflight.py'
const sha = raw => crypto.createHash('sha256').update(raw).digest('hex')
const json = value => Buffer.from(JSON.stringify(value, null, 2) + '\n')
const utc = () => new Date().toISOString()
const delay = ms => new Promise(resolve => setTimeout(resolve, ms))
let launchStopped = null
function bounded(promise, milliseconds) {
  let timer
  return Promise.race([promise, new Promise(resolve => { timer = setTimeout(() => resolve(null), milliseconds) })])
    .finally(() => clearTimeout(timer))
}
class HarnessError extends Error {}
const nativeIO = new Set(['ENOSPC', 'EACCES', 'EPERM', 'EROFS', 'EIO', 'ENOENT', 'ENOTDIR', 'EISDIR', 'EMFILE', 'ENFILE', 'ENOMEM', 'EFBIG', 'EDQUOT', 'EEXIST', 'EBUSY', 'ENOTEMPTY', 'EPIPE', 'ENXIO', 'ENODEV', 'ETIMEDOUT', 'ESRCH'])
function errorRecord(error) {
  return { name: error?.name, code: error?.code, message: error?.message ?? String(error), stack: error?.stack,
    cause: error?.cause ? { name: error.cause.name, code: error.cause.code, message: error.cause.message, stack: error.cause.stack } : null,
    secondary: error?.secondary ?? [] }
}
function setupFailure(error, phase) {
  launchStopped ??= phase + ': ' + (error.message ?? String(error))
  if (error instanceof HarnessError) return error
  return new HarnessError(phase + ': ' + error.message, { cause: error })
}
const FIXED_READS = [
  '.github/workflows/podcast-ci.yml', '.github/workflows/friday-operator-ci.yml',
  'scripts/ci/p3-wake.py', 'scripts/ci/p3-guest.py', 'scripts/ci/jcv-p3-ci-runner.service',
  'scripts/ci/p3-runner-readback.py', 'podcast/tools/friday-ci-contract.test.mjs',
  '.github/workflows/podcast-desktop-preflight-native.yml', '.github/workflows/podcast-desktop-preflight.yml',
  H1, 'scripts/ci/podcast-desktop-preflight.test.py',
  'podcast/tools/prepare-research-mainline-calendar.test.mjs', 'podcast/tools/record-research-mainline-missed.test.mjs',
  'podcast/tools/lib/prior-debt-context.test.mjs', 'podcast/tools/lib/podcast-source-freeze.test.mjs',
  'podcast/tools/lib/author-resume-authority.test.mjs', 'podcast/tools/ep65-writer-cap.test.mjs',
  'podcast/tools/ep65-writer-stream.test.mjs', 'podcast/tools/ep65-writer-recovery.test.mjs',
  'podcast/tools/run-cowork-handoff.test.mjs', 'podcast/tools/run-podcast-inbox-job.test.mjs',
  'podcast/tools/cowork-receipt-freshness.test.mjs', 'podcast/tools/lib/cowork-handoff-receipt.test.mjs',
]
const DEPENDENCIES = [...new Set([WRAPPER, SELF, ADAPTER_PATH, CAPTURE, H1,
  'podcast/tools/test-isolated-runtime.mjs', 'podcast/tools/lib/podcast-native-json.mjs',
  ...FIXED_READS, FIXTURE_DIR + '/source-pins.json', ...LAUNCHER_FILES.map(name => FIXTURE_DIR + '/' + name)])]
const IDS = ['CW-GOLDEN-REAL-CAPTURE', 'CW-ZERO-STREAM', 'CW-CHECKOUT-PIN-DRIFT',
  'CW-AFTER-PIN-DRIFT', 'CW-UNSAFE-RAW', 'CW-PRIMARY-SECONDARY', 'CW-OWN-GRANDCHILD-TERM-PIPE',
  'CW-FOREIGN-PRESERVED', 'CW-T-METADATA-ONLY', 'CW-HASH-MISMATCH', 'CW-FRAME-TRUNCATION', 'CW-EXPORT-BOUND']

function write(root, relative, raw, mode = 0o644) {
  const target = path.join(root, relative)
  fs.mkdirSync(path.dirname(target), { recursive: true, mode: 0o700 })
  fs.writeFileSync(target, raw, { flag: 'wx', mode })
}
function git(repo, argv, input, raw = false) {
  const result = spawnSync('/usr/bin/git', ['--no-optional-locks', '-C', repo, ...argv], {
    input, timeout: 5000, killSignal: 'SIGKILL', maxBuffer: 32 * 1024 * 1024,
    env: { PATH: '/usr/bin:/bin', HOME: '/nonexistent', GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null',
      GIT_AUTHOR_NAME: 'CI test fixture', GIT_AUTHOR_EMAIL: 'fixture@local.invalid',
      GIT_COMMITTER_NAME: 'CI test fixture', GIT_COMMITTER_EMAIL: 'fixture@local.invalid' },
  })
  if (result.error || result.status !== 0) throw new HarnessError('own Git fixture failed: ' + argv[0])
  return raw ? result.stdout : result.stdout.toString().trim()
}
function sourceObjects(repo, source) {
  const root = git(repo, ['rev-parse', source + '^{tree}'])
  const treeRows = git(repo, ['ls-tree', '-r', '-d', '-z', source], undefined, true).toString().split('\0').filter(Boolean)
  const trees = treeRows.map(line => line.split('\t')[0].split(' ')[2])
  const items = [[source, 'commit'], ...[...new Set([root, ...trees])].map(oid => [oid, 'tree'])]
    .map(([oid, type]) => { const raw = git(repo, ['cat-file', type, oid], undefined, true)
      return { oid, type, bytes: raw.length, sha256: sha(raw), base64: raw.toString('base64') } })
  return json({ schema: 'podcast-ci-source-objects/v1', source_commit: source, root_tree: root,
    total_bytes: items.reduce((sum, item) => sum + item.bytes, 0), object_count: items.length,
    max_depth: Math.max(0, ...treeRows.map(line => line.split('\t')[1].split('/').length)), objects: items })
}
function identity(pid, includeArgv = true) {
  try {
    const readStat = () => fs.readFileSync('/proc/' + pid + '/stat', 'utf8')
    const firstRaw = readStat(), first = firstRaw.slice(firstRaw.lastIndexOf(')') + 2).split(' ')
    const raw = includeArgv ? fs.readFileSync('/proc/' + pid + '/cmdline') : Buffer.alloc(0)
    const lastRaw = readStat(), last = lastRaw.slice(lastRaw.lastIndexOf(')') + 2).split(' ')
    if (first[19] !== last[19]) throw new HarnessError('process generation changed during identity read')
    return { pid, ppid: Number(last[1]), pgid: Number(last[2]), sid: Number(last[3]), state: last[0], start_ticks: last[19],
      stat_before: firstRaw, stat_after: lastRaw, state_before: first[0], state_after: last[0],
      argv: raw.toString().split('\0').filter(Boolean), raw_cmdline_base64: raw.toString('base64') }
  } catch (error) {
    if (['ENOENT', 'ESRCH'].includes(error.code)) return null
    throw new HarnessError('proc identity UNKNOWN: ' + error.message)
  }
}
function processTable() {
  const table = new Map()
  for (const name of fs.readdirSync('/proc')) if (/^[1-9][0-9]*$/u.test(name)) {
    const row = identity(Number(name), false); if (row) table.set(row.pid, row)
  }
  return table
}
function observeOwned(owned) {
  const table = processTable(); let added
  do {
    added = false
    for (const row of table.values()) {
      const parent = table.get(row.ppid), proven = owned.get(row.ppid)
      if (!owned.has(row.pid) && parent && proven && parent.start_ticks === proven.start_ticks) {
        const full = identity(row.pid)
        if (full && full.start_ticks === row.start_ticks) { owned.set(row.pid, full); added = true }
      }
    }
  } while (added)
  return table
}

const LEAF = `import os,sys,time,json,signal
observer,witness=sys.argv[1:]
signal.signal(signal.SIGTERM,lambda *_:None)
pid=os.getpid()
until=time.monotonic()+10
while time.monotonic()<until:
 try:
  info=json.load(open(observer))
  if any(edge['child']['pid']==pid for edge in info['provenance']): break
 except (FileNotFoundError,ValueError,KeyError): pass
 time.sleep(.01)
else: raise RuntimeError('true H1 parent edge never observed')
os.setsid()
raw=open('/proc/self/stat').read(); ticks=raw[raw.rfind(')')+2:].split()[19]
json.dump({'pid':pid,'start_ticks':ticks,'sid':os.getsid(0),'pgid':os.getpgrp(),'ignoreTERM':True,'pipe_inherited':True},open(witness,'w'))
while True: time.sleep(.1)
`
const PIPE_PARENT = `import os,sys,json,subprocess,time
leaf,observer,witness=sys.argv[1:]
parent=os.getppid(); adapter=None
for _ in range(12):
 argv=open('/proc/%d/cmdline'%parent,'rb').read().split(bytes([0]))
 if any(item.endswith(b'desktop-ci-capture-adapter.py') for item in argv): adapter=parent; break
 raw=open('/proc/%d/stat'%parent).read(); parent=int(raw[raw.rfind(')')+2:].split()[1])
 if parent<=1: break
if adapter is None: raise RuntimeError('own adapter ancestor not found')
# This is an actual inherited pipe, not a fake receipt flag. The leaf receives
# this already-open own ancestor stdout pipe at spawn and holds it through setsid.
fd=os.open('/proc/%d/fd/1'%adapter,os.O_WRONLY|os.O_NONBLOCK)
with open(os.path.join(os.path.dirname(witness),'leaf.stderr.bin'),'xb',buffering=0) as leaf_errors:
 child=subprocess.Popen([sys.executable,'-I','-c',leaf,observer,witness],stdout=fd,stderr=leaf_errors)
os.close(fd)
until=time.monotonic()+10
while not os.path.exists(witness) and time.monotonic()<until: time.sleep(.01)
if not os.path.exists(witness): raise RuntimeError('leaf never reached true observed escape')
`

function nodeProgram(mode, actualRoot) {
  return Buffer.from(`import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';import {spawn,spawnSync} from 'node:child_process';
const mode=${JSON.stringify(mode)};const root=process.env.PODCAST_NATIVE_PROOF_ROOT;const actualRoot=${JSON.stringify(actualRoot)};
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
fs.mkdirSync(path.join(root,'fixture-golden'),{recursive:true});
const raw=mode==='cap'?crypto.randomBytes(131072):Buffer.from(JSON.stringify({pid:process.pid,argv:process.argv,at:new Date().toISOString(),mechanism:'real capture fixture'})+'\\n');
const witness='fixture-golden/witness.bin';fs.writeFileSync(path.join(root,witness),raw);fs.writeFileSync(path.join(root,'fixture-golden/empty-stderr.bin'),Buffer.alloc(0));
const refs=[{path:witness,bytes:raw.length,sha256:mode==='hash'?'0'.repeat(64):sha(raw)},{path:'fixture-golden/empty-stderr.bin',bytes:0,sha256:sha(Buffer.alloc(0))}];
fs.writeFileSync(path.join(root,'index.json'),JSON.stringify({schema:'podcast-conformance-case-index/v1',cases:[{case_id:'fixture-golden',status:'PASS',evidence:refs}]}));
if(mode==='drift')fs.appendFileSync(import.meta.filename,'\\n// actual post-launch source drift\\n');
if(mode==='aftercheckout')fs.appendFileSync(path.join(actualRoot,'podcast/tools/fixtures/ci-capture-mechanism.test.mjs'),'\\n// actual checkout drift after private copy\\n');
if(mode==='swap'){fs.mkdirSync(path.join(root,'fixture-golden/race-dir'));fs.writeFileSync(path.join(root,'fixture-golden/race-dir/large.bin'),Buffer.alloc(16777216,83));}
if(mode==='unsafe'){fs.symlinkSync('witness.bin',path.join(root,'fixture-golden/unsafe-link'));spawnSync('/usr/bin/mkfifo',[path.join(root,'fixture-golden/unsafe-fifo')]);fs.linkSync(path.join(root,witness),path.join(root,'fixture-golden/unsafe-hardlink'));}
if(mode==='grandchild'||mode==='timeout'){
 const observer=path.join(process.env.JCV_PREFLIGHT_OUTPUT,'owned-observer.json');const escaped=path.join(root,'fixture-golden/escaped.json');
 const parentErrors=fs.openSync(path.join(root,'fixture-golden/pipe-parent.stderr.bin'),'wx',0o600);
 try { const c=spawn('/usr/bin/python3',['-I','-c',${JSON.stringify(PIPE_PARENT)},${JSON.stringify(LEAF)},observer,escaped],{stdio:['ignore','ignore',parentErrors]});c.unref(); } finally { fs.closeSync(parentErrors); }
 const until=Date.now()+12000;while(!fs.existsSync(escaped)&&Date.now()<until)await new Promise(r=>setTimeout(r,10));
 for(const name of ['pipe-parent.stderr.bin','leaf.stderr.bin']){const relative='fixture-golden/'+name;const file=path.join(root,relative);if(fs.existsSync(file)){const bytes=fs.readFileSync(file);refs.push({path:relative,bytes:bytes.length,sha256:sha(bytes)});}}
 fs.writeFileSync(path.join(root,'index.json'),JSON.stringify({schema:'podcast-conformance-case-index/v1',cases:[{case_id:'fixture-golden',status:'PASS',evidence:refs}]}));
 if(!fs.existsSync(escaped))throw new Error('actual child provenance/escape not reached');
 if(mode==='timeout')await new Promise(r=>setTimeout(r,30000));
}
console.log('mechanism fixture complete');
`)
}
function pythonFailure() {
  return Buffer.from(`import os,json,hashlib,pathlib,sys
r=pathlib.Path(os.environ['PODCAST_NATIVE_PROOF_ROOT']);(r/'fixture-golden').mkdir()
b=b'actual primary-seven witness\\n';p=r/'fixture-golden/witness.bin';p.write_bytes(b)
(r/'index.json').write_text(json.dumps({'schema':'podcast-conformance-case-index/v1','cases':[{'case_id':'fixture-golden','status':'PASS','evidence':[{'path':'fixture-golden/witness.bin','bytes':len(b),'sha256':hashlib.sha256(b).hexdigest()}]}]}))
(r/'fixture-golden/unsafe-link').symlink_to('witness.bin')
print('real direct Python exit7 before unsafe export');sys.exit(7)
`)
}

function fixture(mode = 'normal', register) {
  try {
  const root = fs.mkdtempSync('/tmp/ci-wrapper-fixture-')
  register(root) // Register the real resource before every later fallible setup.
  fs.chmodSync(root, 0o700)
  const template = path.join(root, 'empty-template'); fs.mkdirSync(template)
  for (const relative of DEPENDENCIES) {
    const source = path.join(ROOT, relative)
    if (!fs.existsSync(source)) throw new HarnessError('fixed genuine dependency missing: ' + relative)
    const raw = fs.readFileSync(source)
    write(root, relative, raw, fs.statSync(source).mode & 0o111 ? 0o755 : 0o644)
  }
  const producer = mode === 'primary' ? 'podcast/tools/fixtures/ci-capture-mechanism.test.py' : 'podcast/tools/fixtures/ci-capture-mechanism.test.mjs'
  write(root, producer, mode === 'primary' ? pythonFailure() : nodeProgram(mode === 'timeout-two' ? 'timeout' : mode, root))
  const sourcePaths = [...new Set([...DEPENDENCIES, producer, POLICY_PATH])].sort()
  const snapshots = [WRAPPER, ADAPTER_PATH, CAPTURE, H1, producer]
  const capture = { unit: 'podcast/review/ci-mechanism/flow', engine: mode === 'primary' ? 'python-script' : 'node-test',
    max_dev: 1, source_paths: sourcePaths, source_owner_paths: snapshots, snapshot_paths: snapshots,
    dev_tests: [producer], final_tests: [producer], required_cases: ['fixture-golden'], golden_case_ids: ['fixture-golden'],
    require_all_cases_pass: true, outbound_limit_bytes: 32000000 }
  const manifestPath = 'podcast/ci/capture/flow.json'
  const groups = [{ group_id: 'flow', manifest_path: manifestPath, manifest_template: capture,
    with_workspace: false, capture_timeout_seconds: mode.startsWith('timeout') ? 2 : 30 }]
  if (mode === 'timeout-two') groups.push({ group_id: 'flow-next', manifest_path: 'podcast/ci/capture/flow-next.json',
    manifest_template: { ...capture, unit: 'podcast/review/ci-mechanism/flow-next' }, with_workspace: false, capture_timeout_seconds: 30 })
  const policy = { schema: 'podcast-ci-capture-policy/v1', source_paths: sourcePaths,
    metadata_paths: [CATALOG_PATH, SOURCE_OBJECTS_PATH, ...groups.map(group => group.manifest_path)], groups,
    limits: { max_file_bytes: 33554432, max_raw_bytes: 134217728, max_members: 20000,
      max_encoded_bytes: mode === 'cap' ? 16384 : 134217728 } }
  write(root, POLICY_PATH, json(policy))
  git(root, ['init', '-q', '--template=' + template]); git(root, ['add', '--all'])
  git(root, ['commit', '-q', '-m', 'mechanism Source C; no production acceptance'])
  const C = git(root, ['rev-parse', 'HEAD'])
  write(root, SOURCE_OBJECTS_PATH, sourceObjects(root, C))
  const catalog = { schema: 'podcast-ci-capture-catalog/v2', source_commit: C, groups: [] }
  for (const group of groups) {
    const raw = json({ ...group.manifest_template, dependency_ref: C })
    write(root, group.manifest_path, raw)
    catalog.groups.push({ group_id: group.group_id, manifest_path: group.manifest_path, bytes: raw.length, sha256: sha(raw) })
  }
  write(root, CATALOG_PATH, json(catalog)); git(root, ['add', '--all']); git(root, ['commit', '-q', '-m', 'Root metadata T only'])
  return { root, mode, producer, C, T: git(root, ['rev-parse', 'HEAD']), catalog, policy, manifestPath }
  } catch (error) { throw setupFailure(error, 'FIXTURE_SETUP') }
}

function tarMembers(gzip) {
  const tar = gunzipSync(gzip, { maxOutputLength: 134217728 })
  const result = new Map(); result.modes = new Map(); let pax = {}; let eof = false
  for (let at = 0; at + 512 <= tar.length;) {
    const header = tar.subarray(at, at + 512); at += 512
    if (header.every(value => value === 0)) {
      assert.ok(tar.length - at + 512 >= 1024 && tar.subarray(at - 512).every(value => value === 0), 'two zero EOF blocks and no extra tar payload')
      eof = true; break
    }
    const text = (start, length) => header.subarray(start, start + length).toString().replace(/\0.*$/su, '')
    const declaredChecksum = parseInt(text(148, 8).trim(), 8)
    const checksum = [...header].reduce((sum, value, position) => sum + (position >= 148 && position < 156 ? 32 : value), 0)
    assert.equal(checksum, declaredChecksum, 'independent tar header checksum')
    const size = parseInt(text(124, 12).trim() || '0', 8)
    assert.ok(Number.isSafeInteger(size) && size >= 0 && at + size <= tar.length)
    const body = tar.subarray(at, at + size); at += Math.ceil(size / 512) * 512
    if (text(156, 1) === 'x') {
      let position = 0; pax = {}
      while (position < body.length) {
        const space = body.indexOf(32, position); const length = Number(body.subarray(position, space).toString())
        assert.ok(length > 0 && position + length <= body.length)
        const row = body.subarray(space + 1, position + length - 1).toString(); const split = row.indexOf('=')
        pax[row.slice(0, split)] = row.slice(split + 1); position += length
      }
      continue
    }
    assert.ok(['0', ''].includes(text(156, 1)), 'archive only regular payload members')
    const name = pax.path ?? text(0, 100); pax = {}
    assert.ok(name && !name.startsWith('/') && !name.split('/').some(part => ['..', '.', '.git', ''].includes(part)))
    assert.ok(!result.has(name)); result.set(name, Buffer.from(body)); result.modes.set(name, parseInt(text(100, 8).trim(), 8))
  }
  assert.ok(eof && Object.keys(pax).length === 0)
  return result
}

function safeLocalFile(file, maximum = 134217728) {
  const parts = path.resolve(file).split('/').filter(Boolean), rows = []
  let leaf, primary, closeFailure
  const dirId = item => [item.dev, item.ino, item.mode, item.uid, item.gid]
  const same = (a, b, keys) => keys.every(key => a[key] === b[key])
  try {
    rows.push({ fd: fs.openSync('/', fs.constants.O_RDONLY | fs.constants.O_DIRECTORY | fs.constants.O_NOFOLLOW), parent: null })
    rows[0].identity = dirId(fs.fstatSync(rows[0].fd, { bigint: true }))
    for (const name of parts.slice(0, -1)) {
      const parent = rows.at(-1).fd
      const fd = fs.openSync('/proc/self/fd/' + parent + '/' + name, fs.constants.O_RDONLY | fs.constants.O_DIRECTORY | fs.constants.O_NOFOLLOW)
      rows.push({ fd, parent, name, identity: dirId(fs.fstatSync(fd, { bigint: true })) })
    }
    const verify = () => {
      for (const row of rows) {
        assert.deepEqual(dirId(fs.fstatSync(row.fd, { bigint: true })), row.identity)
        if (row.parent !== null) assert.deepEqual(dirId(fs.lstatSync('/proc/self/fd/' + row.parent + '/' + row.name, { bigint: true })), row.identity)
      }
    }
    verify()
    const named = '/proc/self/fd/' + rows.at(-1).fd + '/' + parts.at(-1)
    leaf = fs.openSync(named, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK)
    const first = fs.fstatSync(leaf, { bigint: true })
    const keys = ['dev', 'ino', 'mode', 'nlink', 'uid', 'gid', 'size', 'mtimeNs', 'ctimeNs']
    if (!first.isFile() || first.nlink !== 1n || first.size > BigInt(maximum) || !same(first, fs.lstatSync(named, { bigint: true }), keys)) throw new HarnessError('unsafe local original')
    const chunks = []; let total = 0
    while (true) {
      const chunk = Buffer.alloc(Math.min(65536, maximum + 1 - total)), count = fs.readSync(leaf, chunk)
      if (!count) break
      total += count; if (total > maximum) throw new HarnessError('local original cap')
      chunks.push(chunk.subarray(0, count))
    }
    verify()
    if (!same(first, fs.fstatSync(leaf, { bigint: true }), keys) || !same(first, fs.lstatSync(named, { bigint: true }), keys) || BigInt(total) !== first.size) throw new HarnessError('local original generation drift')
    return Buffer.concat(chunks)
  } catch (error) { primary = error; throw error }
  finally {
    for (const fd of [leaf, ...rows.map(row => row.fd).reverse()].filter(value => value !== undefined)) {
      try { fs.closeSync(fd) } catch (secondary) { if (primary) (primary.secondary ??= []).push(String(secondary)); else closeFailure ??= secondary }
    }
    if (closeFailure) throw closeFailure
  }
}

function actualCatalog(f) {
  try {
    const T = git(f.root, ['rev-parse', 'HEAD'])
    const raw = git(f.root, ['show', T + ':' + CATALOG_PATH], undefined, true)
    const value = JSON.parse(raw)
    const freeze = item => { if (item && typeof item === 'object') { Object.values(item).forEach(freeze); Object.freeze(item) }; return item }
    // This is the actual immutable T metadata, not an inherited fixture pin.
    // The original C policy remains unchanged and the SUT must reject drift.
    return { T, raw, catalog: freeze(value) }
  } catch (error) { throw setupFailure(error, 'ACTUAL_T_CATALOG_SETUP') }
}

const channelMono = () => Number(process.hrtime.bigint()) / 1e6
function fifoChannel(context) {
  const root = fs.mkdtempSync('/tmp/ci-wrapper-channel-'); context.extraRoots.add(root)
  const channel = { root, file: path.join(root, 'stdout.fifo'), read: null, write: null,
    proof: { kind: 'OWN_POSIX_FIFO', root, created_utc: utc(), eof: false, bytes: 0, descriptors: [], observed_fd1: [] } }
  ;(context.channelResources ??= []).push(channel.proof)
  try {
    fs.chmodSync(root, 0o700)
    const argv = ['/usr/bin/mkfifo', '--mode=600', '--', channel.file]
    const made = spawnSync(argv[0], argv.slice(1), { timeout: 5000, killSignal: 'SIGKILL', maxBuffer: 65536,
      env: { PATH: '/usr/bin:/bin', HOME: '/nonexistent' } })
    channel.proof.mkfifo = { argv, exit: made.status, signal: made.signal, stdout: made.stdout?.toString('base64'), stderr: made.stderr?.toString('base64') }
    if (made.error || made.status !== 0 || made.signal) throw new HarnessError('own mkfifo failed', { cause: made.error })
    const named = fs.lstatSync(channel.file)
    if (!named.isFIFO() || named.uid !== process.getuid() || (named.mode & 0o777) !== 0o600) throw new HarnessError('own FIFO identity')
    channel.proof.identity = { dev: named.dev, ino: named.ino, mode: named.mode, isFIFO: named.isFIFO() }
    channel.read = fs.openSync(channel.file, fs.constants.O_RDONLY | fs.constants.O_NONBLOCK | fs.constants.O_NOFOLLOW)
    channel.proof.descriptors.push({ role: 'read', fd: channel.read, opened_utc: utc() })
    channel.write = fs.openSync(channel.file, fs.constants.O_WRONLY | fs.constants.O_NONBLOCK | fs.constants.O_NOFOLLOW)
    channel.proof.descriptors.push({ role: 'write', fd: channel.write, opened_utc: utc() })
    for (const fd of [channel.read, channel.write]) { const held = fs.fstatSync(fd); if (!held.isFIFO() || held.dev !== named.dev || held.ino !== named.ino) throw new HarnessError('FIFO descriptor identity drift') }
    return channel
  } catch (error) {
    for (const role of ['write', 'read']) if (channel[role] !== null) {
      try { fs.closeSync(channel[role]); channel[role] = null } catch (secondary) { context.frameworkError('FIFO_SETUP_CLOSE:' + role, secondary) }
    }
    context.setupIncomplete = true; context.retainRoots = true
    throw setupFailure(error, 'FIFO_SETUP')
  }
}
async function drainFifo(context, channel, chunks, deadline) {
  const buffer = Buffer.alloc(65536)
  try {
    while (channelMono() < deadline) {
      let count
      try { count = fs.readSync(channel.read, buffer, 0, buffer.length, null) }
      catch (error) { if (['EAGAIN', 'EWOULDBLOCK'].includes(error.code)) { await delay(2); continue }; throw error }
      if (count === 0) { channel.proof.eof = true; channel.proof.eof_utc = utc(); return true }
      channel.proof.bytes += count
      if (channel.proof.bytes > 134217728) throw new HarnessError('FIFO raw byte bound exceeded')
      chunks.push(Buffer.from(buffer.subarray(0, count)))
    }
    throw new HarnessError('FIFO drain deadline without actual EOF')
  } catch (error) {
    channel.proof.error = errorRecord(error); context.unreaped = true
    context.frameworkError('FIFO_DRAIN_UNKNOWN', error); return false
  } finally {
    if (channel.read !== null) {
      try { fs.closeSync(channel.read); channel.proof.read_closed_utc = utc(); channel.read = null }
      catch (error) { context.unreaped = true; context.frameworkError('FIFO_READ_CLOSE_UNKNOWN', error) }
    }
  }
}

async function run(context, f) {
  if (launchStopped) throw new HarnessError('global launch stopped: ' + launchStopped)
  let expected
  try { expected = actualCatalog(f) }
  catch (error) { context.setupIncomplete = true; context.retainRoots = true; throw error }
  context.tryProof('ACTUAL_T_CATALOG_SAVE', () => context.save('run-' + context.runs + '.catalog.json', expected.raw))
  if (context.proofIncomplete) throw new HarnessError('actual T catalog proof incomplete', { cause: context.firstFrameworkError })
  const argv = [process.execPath, path.join(f.root, WRAPPER)]
  const channel = ['grandchild', 'timeout-two'].includes(f.mode) ? fifoChannel(context) : null
  let child
  try { child = spawn(argv[0], argv.slice(1), { cwd: f.root, env: { PATH: path.dirname(process.execPath) + ':/usr/bin:/bin', HOME: '/nonexistent', LANG: 'C.UTF-8' }, stdio: ['ignore', channel ? channel.write : 'pipe', 'pipe'] }) }
  catch (error) {
    if (channel) for (const role of ['write', 'read']) if (channel[role] !== null) {
      const fd = channel[role]; channel[role] = null
      try { fs.closeSync(fd); channel.proof[role + '_closed_on_spawn_error'] = utc() }
      catch (secondary) { context.unreaped = true; context.frameworkError('FIFO_SPAWN_CLOSE_UNKNOWN:' + role, secondary) }
    }
    context.setupIncomplete = true; context.retainRoots = true; throw setupFailure(error, 'FIFO_WRAPPER_SPAWN')
  }
  const resource = { pid: child.pid, argv, root: f.root, started_utc: utc(), stdout_channel: channel?.proof ?? { kind: 'ORIGINAL_NODE_CHANNEL' } }
  context.processes.push(resource) // Before every later fallible observation.
  const chunks = [], errors = [], phases = [], actions = [], owned = new Map()
  let processProof
  let exit, close, spawnError, own, observerError, watching = true, timedOut = false, swapped = null
  const exitPromise = new Promise(resolve => child.once('exit', (code, signal) => { exit = { code, signal }; resolve(exit) }))
  const closePromise = new Promise(resolve => child.once('close', (code, signal) => { close = { code, signal }; resolve(close) }))
  const spawnPromise = new Promise(resolve => child.once('error', error => { spawnError = errorRecord(error); resolve({ spawnError }) }))
  if (channel) {
    const fd = channel.write; channel.write = null // One close attempt; never retry a possibly reused fd.
    try { fs.closeSync(fd); channel.proof.parent_write_closed_utc = utc() }
    catch (error) { context.unreaped = true; context.frameworkError('FIFO_PARENT_WRITE_CLOSE_UNKNOWN', error) }
  } else child.stdout.on('data', raw => chunks.push(Buffer.from(raw)))
  child.stderr.on('data', raw => errors.push(Buffer.from(raw)))
  const fifoDone = channel ? drainFifo(context, channel, chunks, channelMono() + 220000) : Promise.resolve(true)
  const completed = Promise.all([closePromise, fifoDone])

  const signalOwn = (pid, tick, signalName) => {
    const row = identity(pid)
    if (!row) { actions.push({ pid, signal: signalName, absence: true, utc: utc() }); return false }
    if (row.start_ticks !== tick) throw new HarnessError('refuse signal: changed PID generation')
    process.kill(pid, signalName); actions.push({ pid, signal: signalName, identity: row, utc: utc() }); return true
  }
  const observe = async () => {
    while (watching) {
      try {
        const row = identity(child.pid)
        if (row) {
          const phase = row.argv.join('\0') === argv.join('\0') ? 'node' :
            row.argv.length === 5 && row.argv[1] === '-I' && row.argv[2] === '-B' && row.argv[3].endsWith('/' + ADAPTER_PATH) ? 'python' :
              channel && row.argv.length === 0 ? 'terminal_pending' : 'other'
          if (channel && (phase === 'other' || (phase === 'node' && phases.some(item => item.phase === 'python')))) throw new HarnessError('unexpected live root phase')
          if (phase === 'node' && !own) { own = row; owned.set(row.pid, row) }
          if (own && row.start_ticks !== own.start_ticks) throw new HarnessError('exec changed PID generation')
          if (!phases.length || phases.at(-1).phase !== phase || phases.at(-1).identity.argv.join('\0') !== row.argv.join('\0')) phases.push({ phase, identity: row, utc: utc() })
          if (phase === 'python') {
            const capsule = path.dirname(row.argv[4])
            if (!/^\/tmp\/jcv-ci-capture-[A-Za-z0-9_-]+$/u.test(capsule) || fs.realpathSync(capsule) !== capsule || fs.lstatSync(capsule).uid !== process.getuid()) throw new HarnessError('passive exec capsule identity')
            context.capsules.add(capsule); resource.capsule = capsule
            if (f.mode === 'swap' && !swapped) {
              const target = path.join(capsule, 'work', f.policy.groups[0].manifest_template.unit, 'raw/final/cases/fixture-golden/race-dir')
              const links = []
              for (const name of fs.readdirSync('/proc/' + child.pid + '/fd')) {
                try { links.push({ fd: Number(name), path: fs.readlinkSync('/proc/' + child.pid + '/fd/' + name) }) }
                catch (error) { if (!['ENOENT', 'ESRCH'].includes(error.code)) throw error }
              }
              if (links.some(link => link.path === target) && links.some(link => link.path === path.join(capsule, 'work'))) {
                if (!own) throw new HarnessError('swap reached without original Node identity')
                signalOwn(child.pid, own.start_ticks, 'SIGSTOP')
                try {
                  const until = Date.now() + 2000
                  while (identity(child.pid)?.state !== 'T' && Date.now() < until) await delay(1)
                  if (identity(child.pid)?.state !== 'T') throw new HarnessError('actual adapter STOP not observed')
                  const entry = links.find(link => link.path === target)
                  const held = fs.statSync('/proc/' + child.pid + '/fd/' + entry.fd)
                  const before = fs.lstatSync(target)
                  if (held.ino !== before.ino || held.dev !== before.dev) throw new HarnessError('target did not hold original directory')
                  const retention = path.join(capsule, 'test-retention'); fs.mkdirSync(retention, { mode: 0o700 })
                  const original = path.join(retention, 'race-original')
                  fs.renameSync(target, original); fs.mkdirSync(target, { mode: before.mode & 0o777 })
                  fs.copyFileSync(path.join(original, 'large.bin'), path.join(target, 'large.bin'))
                  swapped = { target, original, passive_fds: links, held: { dev: held.dev, ino: held.ino },
                    replacement: { dev: fs.lstatSync(target).dev, ino: fs.lstatSync(target).ino },
                    original_sha256: sha(safeLocalFile(path.join(original, 'large.bin'))), utc: utc() }
                  context.object('ancestor-swap.json', swapped)
                } finally { signalOwn(child.pid, own.start_ticks, 'SIGCONT') }
              }
            }
          }
          if (owned.size) observeOwned(owned)
          const liveFifo = () => ['node', 'python'].map(expectedPhase => channel.proof.observed_fd1.find(item =>
            item.pid === row.pid && item.start_ticks === row.start_ticks && item.phase === expectedPhase &&
            item.isFIFO && item.dev === channel.proof.identity.dev && item.ino === channel.proof.identity.ino))
          const pendingFd = (kind, processRow, error, beforeIdentity, afterIdentity, afterError = null) => {
            channel.proof.pending_fd1 ??= []
            const prior = liveFifo()
            const terminalAfter = afterIdentity === null || (afterIdentity &&
              (['Z', 'X'].includes(afterIdentity.state) || afterIdentity.argv.length === 0))
            const eligible = processRow.pid === child.pid && own && processRow.start_ticks === own.start_ticks &&
              prior.every(Boolean) && !afterError && terminalAfter
            const entry = { kind, pid: processRow.pid, start_ticks: processRow.start_ticks, phase,
              error: error ? errorRecord(error) : null, identity_before: beforeIdentity, identity_after: afterIdentity,
              identity_after_error: afterError ? errorRecord(afterError) : null, prior_live_fd1: prior,
              eligible_terminal: Boolean(eligible), status: 'PENDING', utc: utc() }
            channel.proof.pending_fd1.push(entry)
            if (!eligible || afterError) throw new HarnessError('fd observation unknown before both live FIFO phases', { cause: error ?? afterError })
          }
          // Empty cmdline is neither a new live phase nor proof of absence.
          // Keep it pending until actual wait, FIFO EOF and full H1 reap close.
          const pendingRoot = channel && (phase === 'terminal_pending' || ['Z', 'X'].includes(row.state))
          if (pendingRoot && !channel.proof.pending_fd1?.some(item => item.kind === 'EMPTY_OR_TERMINAL_ROOT')) {
            let afterIdentity, afterError
            try { afterIdentity = identity(child.pid) } catch (error) { afterError = error }
            pendingFd('EMPTY_OR_TERMINAL_ROOT', row, null, row, afterIdentity, afterError)
          }
          if (channel) for (const processRow of owned.values()) {
            if (pendingRoot && processRow.pid === row.pid && processRow.start_ticks === row.start_ticks) continue
            const fdPhase = processRow.pid === child.pid ? phase : 'observed_descendant'
            if (channel.proof.observed_fd1.some(item => item.pid === processRow.pid && item.phase === fdPhase && item.start_ticks === processRow.start_ticks)) continue
            let beforeIdentity
            try {
              beforeIdentity = identity(processRow.pid)
              if (!beforeIdentity || beforeIdentity.start_ticks !== processRow.start_ticks) throw new HarnessError('fd observation identity changed or unavailable')
              const link = fs.readlinkSync('/proc/' + processRow.pid + '/fd/1'), info = fs.statSync('/proc/' + processRow.pid + '/fd/1')
              const afterIdentity = identity(processRow.pid)
              if (!afterIdentity || afterIdentity.start_ticks !== processRow.start_ticks) throw new HarnessError('fd observation generation not stable')
              if (processRow.pid === child.pid && [beforeIdentity, afterIdentity].some(item =>
                item.argv.join('\0') !== row.argv.join('\0') || ['Z', 'X'].includes(item.state))) throw new HarnessError('actual live fd phase was not stable')
              channel.proof.observed_fd1.push({ pid: processRow.pid, start_ticks: processRow.start_ticks,
                phase: fdPhase, link, identity_before: beforeIdentity, identity_after: afterIdentity,
                dev: info.dev, ino: info.ino, mode: info.mode, isFIFO: info.isFIFO(), isSocket: info.isSocket(), utc: utc() })
              if (processRow.pid === child.pid && (!info.isFIFO() || info.dev !== channel.proof.identity.dev || info.ino !== channel.proof.identity.ino)) throw new HarnessError('actual wrapper/adapter fd1 is not the own FIFO')
            } catch (error) {
              let afterIdentity, afterError
              try { afterIdentity = identity(processRow.pid) } catch (secondary) { afterError = secondary }
              pendingFd('FD_READ_UNKNOWN', processRow, error, beforeIdentity ?? processRow, afterIdentity, afterError)
            }
          }
        }
      } catch (error) { observerError = error; break }
      await delay(2)
    }
  }
  const observer = observe()
  let runPrimary
  try {
    const settled = await bounded(Promise.race([completed, spawnPromise]), 180000)
    if (!settled) {
      timedOut = true; launchStopped = 'PARENT_WATCHDOG_UNKNOWN'; context.unreaped = true
      if (own) signalOwn(child.pid, own.start_ticks, 'SIGTERM')
      if (!await bounded(completed, 20000)) {
        // Descendants first; let the actual Python reaper finish its waitpid.
        for (const row of [...owned.values()].reverse()) if (row.pid !== child.pid) signalOwn(row.pid, row.start_ticks, 'SIGTERM')
        await delay(2000)
        for (const row of [...owned.values()].reverse()) if (row.pid !== child.pid) signalOwn(row.pid, row.start_ticks, 'SIGKILL')
        if (!await bounded(completed, 10000) && own) signalOwn(child.pid, own.start_ticks, 'SIGKILL')
        await bounded(completed, 5000)
      }
    }
    await bounded(exitPromise, 1000)
  } catch (error) { runPrimary = error; throw error }
  finally {
    if (channel) {
      const settled = await bounded(fifoDone, 220000)
      if (settled !== true || !channel.proof.eof) { context.unreaped = true; context.frameworkError('FIFO_EOF_UNPROVEN', new HarnessError('no true FIFO EOF')) }
      if (channel.write !== null) {
        try { fs.closeSync(channel.write); channel.write = null; channel.proof.parent_write_closed_utc = utc() }
        catch (error) { context.unreaped = true; context.frameworkError('FIFO_WRITE_CLOSE_UNKNOWN', error) }
      }
    }
    watching = false
    try { await observer } catch (error) { context.frameworkError('OBSERVER_SETTLE', error) }
    const residual = []
    for (const row of owned.values()) {
      try {
        const current = identity(row.pid)
        if (channel && row.pid === child.pid) {
          channel.proof.terminal_after = { identity: current, exit, close, eof: channel.proof.eof, utc: utc() }
        }
        if (current?.start_ticks === row.start_ticks) residual.push(current)
      }
      catch (error) { residual.push({ pid: row.pid, unknown: String(error) }) }
    }
    resource.exit = exit; resource.close = close; resource.ended_utc = utc(); resource.residual = residual
    if (observerError) context.frameworkError('OBSERVER', observerError)
    processProof = { ...resource, own, phases, owned: [...owned.values()], actions,
      spawnError, timedOut, observerError: observerError ? errorRecord(observerError) : null, primary: runPrimary ? errorRecord(runPrimary) : null,
      C: f.C, T: expected.T, catalog_bytes: expected.raw.length, catalog_sha256: sha(expected.raw), root: f.root }
    context.tryProof('PROCESS_SAVE', () => context.object('run-' + context.runs + '.process.json', processProof))
    if (channel?.proof.pending_fd1?.length) context.tryProof('PENDING_FD_SAVE', () => context.object('run-' + context.runs + '.fd1-pending.json', channel.proof))
    context.tryProof('STDOUT_SAVE', () => context.save('run-' + context.runs + '.stdout.bin', Buffer.concat(chunks)))
    context.tryProof('STDERR_SAVE', () => context.save('run-' + context.runs + '.stderr.bin', Buffer.concat(errors)))
    context.runs++
    if (!exit || !close || residual.length || timedOut || observerError) {
      context.unreaped = true; launchStopped = 'OWNERSHIP_OR_OBSERVER_UNKNOWN'
      // Never destroy/unref a pipe and claim cleanup. Retain every fixture and
      // stop all later launches; a direct leader wait is not descendant reap.
    }
  }
  if (context.proofIncomplete) throw new HarnessError('proof IO incomplete; originals retained', { cause: context.firstFrameworkError })
  if (!own || !exit || !close || timedOut || observerError || spawnError || context.unreaped) throw new HarnessError('real wrapper identity/wait/census incomplete; UNKNOWN')
  const raw = Buffer.concat(chunks), stderr = Buffer.concat(errors)
  let decoded
  try { decoded = decodeFrames(raw, expected.catalog) }
  catch (error) { throw new HarnessError('actual wrapper frames invalid: ' + error.message) }
  const handed = decoded.payloads.has('wrapper:handoff')
  if (handed) {
    const phase = phases.find(row => row.phase === 'python')
    if (!phase || phase.identity.pid !== own.pid || phase.identity.start_ticks !== own.start_ticks) throw new HarnessError('true same-PID exec phase not observed')
    const transfer = JSON.parse(decoded.payloads.get('wrapper:handoff'))
    assert.equal(transfer.node.pid, own.pid); assert.equal(transfer.python.pid, own.pid)
    assert.equal(transfer.node.start_ticks, own.start_ticks); assert.equal(transfer.python.start_ticks, own.start_ticks)
  }
  if (f.mode === 'swap' && !swapped) throw new HarnessError('real held-ancestor swap boundary NOT_REACHED')
  const capsule = decoded.footer.artifact_root
  if (capsule) {
    context.capsules.add(capsule)
    const exports = path.join(capsule, 'exports')
    if (fs.existsSync(exports)) for (const name of fs.readdirSync(exports)) { if (context.tryProof('LOCAL_EXPORT_SAVE:' + name, () => context.save('local-exports/' + context.runs + '/' + name, safeLocalFile(path.join(exports, name))))) context.savedLocalExports++ }
    for (const name of ['context.json', 'adapter.frames-prefix.jsonl', 'failure-ledger.json', 'terminal-footer.json', 'node-setup-failure.json', 'node-failure.frames.jsonl']) {
      if (fs.existsSync(path.join(capsule, name))) context.tryProof('TERMINAL_SAVE:' + name, () => context.save('local-terminal/' + context.runs + '/' + name, safeLocalFile(path.join(capsule, name))))
    }
  }
  const innerReaps = []
  for (const group of decoded.footer.groups) {
    context.tryProof('INNER_REAP_PROOF:' + group.group_id, () => {
      try {
        const framed = decoded.payloads.get(group.group_id + ':group-receipt')
        const detail = JSON.parse(framed ?? safeLocalFile(path.join(capsule, 'exports', group.group_id + '.receipt.json')))
        if (group.supervisor_status === null && !group.execution_unknown) return // Explicitly never launched.
        const final = detail.supervisor?.finalizer
        if (!final?.complete || final.residual?.length || final.unknown_adopted?.length || final.direct_results?.length !== 1 ||
            !final.direct_results.every(row => row.waited === true && Number.isInteger(row.exit))) throw new HarnessError('inner reap proof incomplete')
        innerReaps.push({ group_id: group.group_id, supervisor: detail.supervisor })
      } catch (error) { context.unreaped = true; throw error }
    })
  }
  for (const [key, data] of decoded.payloads) context.tryProof('INNER_SAVE:' + key, () => context.save('inner/' + context.runs + '/' + key.replace(':', '/') + '.bin', data))
  if (channel?.proof.pending_fd1?.length) context.tryProof('PENDING_FD_RECONCILE', () => {
    try {
      const prior = ['node', 'python'].map(phase => channel.proof.observed_fd1.find(item =>
        item.pid === own.pid && item.start_ticks === own.start_ticks && item.phase === phase && item.isFIFO &&
        item.dev === channel.proof.identity.dev && item.ino === channel.proof.identity.ino))
      const after = channel.proof.terminal_after
      if (!handed || prior.some(item => !item) || !exit || !close || exit.code !== close.code || exit.signal !== close.signal ||
          !channel.proof.eof || !after || after.identity !== null || resource.residual.length || !innerReaps.length) throw new HarnessError('terminal fd closure incomplete')
      for (const pending of channel.proof.pending_fd1) {
        if (!pending.eligible_terminal || pending.identity_after_error ||
            (pending.identity_after && pending.identity_after.start_ticks !== own.start_ticks)) throw new HarnessError('pending fd identity not exact own generation')
        const terminalAfter = pending.identity_after === null || (pending.identity_after &&
          (['Z', 'X'].includes(pending.identity_after.state) || pending.identity_after.argv.length === 0))
        if (!terminalAfter) throw new HarnessError('pending fd uncertainty occurred in an actual live phase')
      }
      for (const { supervisor } of innerReaps) {
        const final = supervisor.finalizer
        if (supervisor.subreaper !== true || supervisor.repository_census_unchanged !== true || supervisor.repository_pins_unchanged !== true ||
            supervisor.unknown_adopted?.length || !final.complete || final.residual.length || final.unknown_adopted.length) throw new HarnessError('terminal H1 census incomplete')
        const provenance = supervisor.groups.flatMap(group => group.provenance ?? [])
        for (const result of [...final.direct_results, ...final.adopted_reaps]) {
          const target = result.identity
          if (!target || !owned.has(target.pid) || owned.get(target.pid).start_ticks !== String(target.start_ticks) ||
              identity(target.pid) !== null || (result.waited !== true && result.waited !== target.pid && result.already_reaped !== true)) throw new HarnessError('terminal H1 wait/provenance identity incomplete')
          if (!final.direct_results.includes(result) && !provenance.some(edge => edge.child.pid === target.pid && String(edge.child.start_ticks) === String(target.start_ticks))) throw new HarnessError('terminal adopted process lacks real provenance')
        }
      }
      channel.proof.terminal_resolution = { status: 'CLOSED_TERMINAL_OBSERVATION', prior_live_fd1: prior,
        after, h1_reap_groups: innerReaps.map(item => item.group_id), utc: utc() }
      for (const pending of channel.proof.pending_fd1) pending.status = 'CLOSED_TERMINAL_OBSERVATION'
    } catch (error) {
      channel.proof.terminal_resolution = { status: 'UNRESOLVED', error: errorRecord(error), utc: utc() }
      context.unreaped = true; throw error
    } finally {
      context.tryProof('FD_RESOLUTION_SAVE', () => context.object('run-' + (context.runs - 1) + '.fd1-resolution.json', {
        immutable_process: 'run-' + (context.runs - 1) + '.process.json', channel: channel.proof,
        exit, close, residual: resource.residual }))
    }
  })
  if (context.proofIncomplete) throw new HarnessError('proof IO incomplete; originals retained', { cause: context.firstFrameworkError })
  return { raw, stderr, exit, ...decoded, catalog: expected.catalog, phases, swapped, process: resource, owned: [...owned.values()] }
}

function receipt(result) { return JSON.parse(result.payloads.get('flow:group-receipt').toString()) }
function ledger(result) { return JSON.parse(result.payloads.get('wrapper:failure-ledger').toString()) }
function normal(result) {
  try {
  assert.equal(result.exit.code, 0); assert.equal(result.footer.complete, true)
  const detail = receipt(result); assert.equal(detail.supervisor.finalizer.complete, true)
  assert.deepEqual(detail.supervisor.finalizer.residual, []); assert.deepEqual(detail.supervisor.finalizer.unknown_adopted, [])
  assert.equal(detail.supervisor.finalizer.direct_results.length, 1)
  for (const direct of detail.supervisor.finalizer.direct_results) {
    assert.equal(direct.waited, true); assert.equal(direct.exit, 0)
    assert.ok(result.owned.some(row => row.pid === direct.identity.pid && row.start_ticks === String(direct.identity.start_ticks)), 'passive true capture PID/generation matches actual H1 waited child')
    assert.equal(identity(direct.identity.pid), null)
  }
  const members = tarMembers(result.payloads.get('flow:safe-subset-gzip'))
  const expected = JSON.parse(result.payloads.get('flow:safe-subset-manifest').toString())
  assert.equal(members.size, expected.length)
  for (const ref of expected) { const raw = members.get(ref.path); assert.ok(raw); assert.equal(raw.length, ref.bytes); assert.equal(sha(raw), ref.sha256); assert.equal(members.modes.get(ref.path), parseInt(ref.mode, 8)) }
  const indexName = [...members.keys()].find(name => name.endsWith('/raw/final/cases/index.json'))
  assert.ok(indexName)
  const index = JSON.parse(members.get(indexName)); assert.equal(index.schema, 'podcast-conformance-case-index/v1')
  assert.equal(index.cases.length, 1); assert.equal(index.cases[0].case_id, 'fixture-golden'); assert.equal(index.cases[0].status, 'PASS')
  const casePrefix = indexName.slice(0, -'index.json'.length)
  for (const ref of index.cases[0].evidence) { const raw = members.get(casePrefix + ref.path); assert.ok(raw); assert.equal(raw.length, ref.bytes); assert.equal(sha(raw), ref.sha256) }
  for (const name of ['stdout.bin', 'stderr.bin']) {
    const raw = members.get(indexName.replace('cases/index.json', name)); assert.ok(raw)
    assert.equal(raw.length, detail.inner_outcome.streams[name].bytes); assert.equal(sha(raw), detail.inner_outcome.streams[name].sha256)
  }
  assert.equal(detail.inner_outcome.case_gate, true); assert.equal(detail.inner_outcome.pins_unchanged, true)
  return { detail, members }
  } catch (error) { throw new HarnessError('normal mechanism control failed: ' + error.message) }
}

function footerFailure(result, code) {
  assert.equal(result.exit.code, 1); assert.equal(result.footer.complete, false)
  assert.ok(ledger(result).some(row => row.code === code || row.detail?.message === code || row.detail?.code === code), code)
}
function commitMetadata(f, mutate) {
  try {
    mutate()
    git(f.root, ['add', '--all']); git(f.root, ['commit', '-q', '-m', 'own adversarial T metadata subcase'])
  } catch (error) { throw setupFailure(error, 'T_METADATA_SETUP') }
}
function changedManifest(f, mutate) {
  commitMetadata(f, () => {
    const name = path.join(f.root, f.manifestPath), manifest = JSON.parse(fs.readFileSync(name))
    mutate(manifest)
    const raw = json(manifest); fs.writeFileSync(name, raw)
    const catalogName = path.join(f.root, CATALOG_PATH), catalog = JSON.parse(fs.readFileSync(catalogName))
    catalog.groups[0].bytes = raw.length; catalog.groups[0].sha256 = sha(raw)
    fs.writeFileSync(catalogName, json(catalog))
  })
}
function encodedBlob(group, kind, raw) {
  const common = { schema: 'podcast-ci-capture-frames/v1', group, kind, bytes: raw.length, sha256: sha(raw) }
  const frames = [{ type: 'BEGIN', ...common }]
  for (let offset = 0; offset < raw.length; offset += 24576) { const part = raw.subarray(offset, offset + 24576)
    frames.push({ type: 'CHUNK', schema: common.schema, group, kind, offset, bytes: part.length, sha256: sha(part), base64: part.toString('base64') }) }
  frames.push({ type: 'END', ...common }); return frames
}

const handlers = {
  'CW-GOLDEN-REAL-CAPTURE': async c => {
    const f = c.fixture(); const result = await run(c, f); const out = normal(result)
    assert.equal(out.detail.inner_outcome.streams['stderr.bin'].bytes, 0)
    const phases = result.phases.filter(row => ['node', 'python'].includes(row.phase))
    assert.deepEqual(phases.map(row => row.phase), ['node', 'python'])
    assert.equal(phases[0].identity.pid, phases[1].identity.pid)
    assert.equal(phases[0].identity.start_ticks, phases[1].identity.start_ticks)
  },
  'CW-ZERO-STREAM': async c => { const { members } = normal(await run(c, c.fixture())); assert.ok([...members].some(([name, raw]) => name.endsWith('/empty-stderr.bin') && raw.length === 0)) },
  'CW-CHECKOUT-PIN-DRIFT': async c => {
    const f = c.fixture(); fs.appendFileSync(path.join(f.root, f.producer), '\n// real before drift\n')
    const result = await run(c, f); assert.equal(result.exit.code, 1); assert.equal(result.footer.complete, false)
    assert.ok(ledger(result).some(row => row.detail?.message?.startsWith('ACTUAL_CHECKOUT_PIN_DRIFT:')))
    assert.deepEqual(result.footer.groups, [])
    assert.ok(result.payloads.has('wrapper:failure-ledger'))
  },
  'CW-AFTER-PIN-DRIFT': async c => {
    const result = await run(c, c.fixture('drift')); assert.equal(result.footer.complete, false)
    assert.equal(result.footer.primary.code, 'SOURCE_PIN_DRIFT'); const detail = receipt(result)
    assert.equal(detail.inner_outcome.pins_unchanged, false); assert.ok(result.payloads.get('flow:safe-subset-gzip').length)
    const actual = await run(c, c.fixture('aftercheckout'))
    footerFailure(actual, 'ACTUAL_CHECKOUT_AFTER')
    assert.equal(receipt(actual).inner_outcome.pins_unchanged, true, 'private source unchanged; actual checkout after check must catch it')
    const proof = JSON.parse(actual.payloads.get('wrapper:actual-checkout'))
    assert.equal(proof.unchanged, false); assert.ok(proof.errors.length)
  },
  'CW-UNSAFE-RAW': async c => {
    const result = await run(c, c.fixture('unsafe')); assert.equal(result.footer.complete, false); assert.equal(result.footer.export_incomplete, true)
    const detail = receipt(result); assert.ok(detail.refused.some(row => row.path.endsWith('unsafe-link')))
    assert.ok(detail.refused.some(row => row.path.endsWith('unsafe-fifo'))); assert.ok(detail.refused.some(row => row.path.endsWith('unsafe-hardlink')))
    const members = tarMembers(result.payloads.get('flow:safe-subset-gzip')); assert.ok([...members.keys()].some(name => name.endsWith('/stdout.bin')))
    assert.ok(![...members.keys()].some(name => /unsafe-(link|fifo|hardlink)$/u.test(name)))
    const raced = await run(c, c.fixture('swap'))
    assert.ok(raced.swapped, 'passive held-FD boundary, STOP/swap/CONT actually reached')
    assert.notEqual(raced.swapped.held.ino, raced.swapped.replacement.ino)
    assert.equal(raced.footer.complete, false); assert.equal(raced.footer.export_incomplete, true)
    assert.ok(receipt(raced).refused.some(row => /ANCESTOR_|GENERATION_DRIFT/u.test(JSON.stringify(row))))
    const safe = tarMembers(raced.payloads.get('flow:safe-subset-gzip'))
    assert.ok(![...safe.keys()].some(name => name.endsWith('/race-dir/large.bin')), 'no sampled member through substituted ancestor escapes')
  },
  'CW-PRIMARY-SECONDARY': async c => {
    const result = await run(c, c.fixture('primary')); assert.equal(result.footer.primary.code, 'SUITE_EXIT')
    const failures = ledger(result); assert.equal(failures[0].detail.exit, 7)
    assert.ok(failures.some(row => row.code === 'CANONICAL_EXPORT')); assert.equal(result.footer.complete, false)
    assert.equal(receipt(result).inner_outcome.returncode, 7)
    assert.ok(result.payloads.get('flow:safe-subset-gzip').length, 'safe raw survives original exit7 and export secondary')
  },
  'CW-OWN-GRANDCHILD-TERM-PIPE': async c => {
    const { detail, members } = normal(await run(c, c.fixture('grandchild')))
    const reaps = detail.supervisor.finalizer.adopted_reaps
    assert.ok(reaps.some(row => row.waited === row.identity.pid && row.status !== undefined), 'actual waitpid of observed descendant')
    assert.ok(detail.supervisor.finalizer.actions.some(row => row.phase === 'kill' && row.detail.sent.length))
    const escaped = [...members].find(([name]) => name.endsWith('/escaped.json')); assert.ok(escaped)
    const witness = JSON.parse(escaped[1]); assert.equal(witness.pipe_inherited, true); assert.equal(witness.ignoreTERM, true)
    assert.equal(identity(witness.pid), null, 'actual escaped leaf gone, not a boolean receipt')
    const timeout = await run(c, c.fixture('timeout-two')); assert.equal(timeout.footer.complete, false)
    assert.equal(receipt(timeout).supervisor.finalizer.complete, true); assert.equal(timeout.footer.execution_unknown, true)
    assert.deepEqual(timeout.footer.groups.map(row => row.group_id), ['flow'])
    assert.ok(!fs.existsSync(path.join(timeout.footer.artifact_root, 'work/podcast/review/ci-mechanism/flow-next/final.intent.json')))
    assert.ok(!timeout.process.residual.length)
  },
  'CW-FOREIGN-PRESERVED': async c => {
    const child = spawn(process.execPath, ['-e', 'setInterval(()=>{},1000)'], { stdio: 'ignore' })
    const resource = { pid: child.pid, argv: [process.execPath, '-e', 'setInterval(()=>{},1000)'], foreign: true, started_utc: utc() }
    c.processes.push(resource)
    child.once('error', error => { resource.error = String(error) })
    const closed = new Promise(resolve => child.once('close', (code, signal) => { resource.close = { code, signal }; resolve(resource.close) })); let own
    try {
      for (let at = 0; at < 100 && !own; at++) { own = identity(child.pid); if (!own) await delay(5) }
      normal(await run(c, c.fixture())); assert.ok(own); assert.equal(identity(child.pid)?.start_ticks, own.start_ticks)
    } finally {
      const now = identity(child.pid)
      if (now && own?.start_ticks === now.start_ticks) child.kill('SIGKILL')
      if (!await bounded(closed, 7000)) { c.unreaped = true; launchStopped = 'FOREIGN_FIXTURE_REAP_UNKNOWN' }
      c.object('foreign.json', { own, after: identity(child.pid), fixture_only_cleanup: true, resource })
    }
  },
  'CW-T-METADATA-ONLY': async c => {
    const deep = c.fixture(); normal(await run(c, deep))
    const parent = fs.mkdtempSync('/tmp/ci-wrapper-shallow-'); c.extraRoots.add(parent)
    const shallowRoot = path.join(parent, 'checkout')
    git(parent, ['clone', '-q', '--depth=1', '--no-local', 'file://' + deep.root, shallowRoot])
    const shallow = { ...deep, root: shallowRoot }
    assert.equal(git(shallowRoot, ['rev-parse', '--is-shallow-repository']), 'true')
    assert.equal(git(shallowRoot, ['rev-list', '--count', '--all']), '1')
    const missingBefore = spawnSync('/usr/bin/git', ['-C', shallowRoot, 'cat-file', '-e', deep.C], { timeout: 5000 })
    assert.notEqual(missingBefore.status, 0)
    normal(await run(c, shallow))
    const missingAfter = spawnSync('/usr/bin/git', ['-C', shallowRoot, 'cat-file', '-e', deep.C], { timeout: 5000 })
    assert.notEqual(missingAfter.status, 0, 'source capsule only imports into private ODB')
    const source = c.fixture()
    commitMetadata(source, () => fs.appendFileSync(path.join(source.root, source.producer), '\n// disallowed T source\n'))
    footerFailure(await run(c, source), 'CI_WRAPPER_T_SOURCE_DELTA')
    const unlisted = c.fixture()
    commitMetadata(unlisted, () => write(unlisted.root, 'podcast/ci/unlisted.json', json({ not_approved: true })))
    footerFailure(await run(c, unlisted), 'CI_WRAPPER_T_SOURCE_DELTA')
    const selector = c.fixture()
    changedManifest(selector, manifest => { manifest.dev_tests = [SELF]; manifest.final_tests = [SELF] })
    footerFailure(await run(c, selector), 'MANIFEST_POLICY_DRIFT')
    const expected = c.fixture()
    changedManifest(expected, manifest => { manifest.required_cases = ['forged-expected']; manifest.golden_case_ids = ['forged-expected'] })
    footerFailure(await run(c, expected), 'MANIFEST_POLICY_DRIFT')
  },
  'CW-HASH-MISMATCH': async c => {
    const result = await run(c, c.fixture('hash')); const detail = receipt(result)
    assert.match(detail.inner_outcome.case_error, /EVIDENCE_HASH/u); assert.equal(detail.inner_outcome.returncode, 0)
    assert.equal(result.footer.primary.code, 'CASE_PROOF_REJECT'); assert.equal(result.footer.complete, false)
  },
  'CW-FRAME-TRUNCATION': async c => {
    const result = await run(c, c.fixture()); normal(result)
    const lines = result.raw.toString().trimEnd().split('\n').map(line => JSON.parse(line))
    const encode = rows => Buffer.from(rows.map(row => JSON.stringify(row)).join('\n') + '\n')
    const rejects = (raw, code) => assert.throws(() => decodeFrames(raw, result.catalog), error => error.code === code)
    rejects(result.raw.subarray(0, -1), 'CI_WRAPPER_FRAME_TRUNCATED')
    rejects(encode(lines.slice(0, -1)), 'CI_WRAPPER_FRAME_TRUNCATED')
    rejects(encode([lines.at(-1)]), 'CI_WRAPPER_REQUIRED_FRAME')
    const at = lines.findIndex(row => row.type === 'CHUNK')
    const offset = structuredClone(lines); offset[at].offset++
    rejects(encode(offset), 'CI_WRAPPER_FRAME_OFFSET')
    const changed = structuredClone(lines), bytes = Buffer.from(changed[at].base64, 'base64'); bytes[0] ^= 1; changed[at].base64 = bytes.toString('base64')
    rejects(encode(changed), 'CI_WRAPPER_FRAME_CHUNK_HASH')
    const blocks = []; let begin = 0
    for (let index = 0; index < lines.length; index++) if (lines[index].type === 'END') { blocks.push(lines.slice(begin, index + 1)); begin = index + 1 }
    rejects(encode([...blocks[0], ...blocks[0], ...blocks.slice(1).flat(), lines.at(-1)]), 'CI_WRAPPER_FRAME_DUPLICATE')
    rejects(encode([...blocks[1], ...blocks[0], ...blocks.slice(2).flat(), lines.at(-1)]), 'CI_WRAPPER_FRAME_ORDER')
    const missing = blocks.filter(block => block[0].group !== 'flow')
    rejects(encode([...missing.flat(), lines.at(-1)]), 'CI_WRAPPER_GROUP_FRAME_HASH')
    const forged = structuredClone(lines); forged.at(-1).groups[0].group_id = 'forged-group'
    rejects(encode(forged), 'CI_WRAPPER_GROUP_SET')
    const receiptBlock = blocks.findIndex(block => block[0].group === 'flow' && block[0].kind === 'group-receipt')
    const changedReceipt = JSON.parse(result.payloads.get('flow:group-receipt')); changedReceipt.supervisor_status = 99
    const tampered = [...blocks.slice(0, receiptBlock).flat(), ...encodedBlob('flow', 'group-receipt', json(changedReceipt)), ...blocks.slice(receiptBlock + 1).flat(), lines.at(-1)]
    rejects(encode(tampered), 'CI_WRAPPER_GROUP_FRAME_HASH')
    c.object('decoder-corruptions.json', { variants: ['truncatedLF', 'missingFooter', 'emptyGreenFooter', 'offset', 'changedBytes', 'duplicate', 'reorder', 'missingGroupPayload', 'forgedGroup', 'changedReceipt'], all_actual_positive_first: true })
  },
  'CW-EXPORT-BOUND': async c => {
    const result = await run(c, c.fixture('cap')); assert.equal(result.footer.complete, false); assert.equal(result.footer.export_incomplete, true)
    assert.ok(ledger(result).some(row => row.detail?.message === 'ENCODED_EXPORT_CAP'))
    assert.ok(result.raw.length <= 16384)
    assert.ok(c.savedLocalExports > 0, 'full available local archive remains when outward frames exceed bound')
  },
}

function publishCaseIndex(file, value, caseId) {
  const raw = json(value), pending = file + '.' + caseId + '.pending'
  const fd = fs.openSync(pending, fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_EXCL | fs.constants.O_NOFOLLOW, 0o600)
  let primary
  try { fs.writeFileSync(fd, raw); fs.fsyncSync(fd) }
  catch (error) { primary = error; throw error }
  finally { try { fs.closeSync(fd) } catch (error) { if (primary) (primary.secondary ??= []).push(String(error)); else throw error } }
  fs.renameSync(pending, file)
  const parent = fs.openSync(path.dirname(file), fs.constants.O_RDONLY | fs.constants.O_DIRECTORY | fs.constants.O_NOFOLLOW)
  let parentPrimary
  try { fs.fsyncSync(parent) } catch (error) { parentPrimary = error; throw error }
  finally { try { fs.closeSync(parent) } catch (error) { if (parentPrimary) (parentPrimary.secondary ??= []).push(String(error)); else throw error } }
  if (!safeLocalFile(file, 33554432).equals(raw)) throw new HarnessError('case index readback drift')
}

for (const id of IDS) test(id, { concurrency: false }, async () => {
  const proof = process.env.PODCAST_NATIVE_PROOF_ROOT
  if (!proof || !path.isAbsolute(proof)) throw new HarnessError('Root absolute proof root required')
  const directory = path.join(proof, id)
  try { fs.mkdirSync(directory, { mode: 0o700 }) }
  catch (error) { throw setupFailure(error, 'CASE_PROOF_DIRECTORY_SETUP') }
  const artifacts = new Set()
  const context = { runs: 0, capsules: new Set(), extraRoots: new Set(), processes: [], savedLocalExports: 0,
    proofErrors: [], retainRoots: false, proofIncomplete: false, setupIncomplete: false,
    fixture(mode) {
      try { return fixture(mode, root => this.extraRoots.add(root)) }
      catch (error) { this.setupIncomplete = true; this.retainRoots = true; throw error }
    },
    save(relative, bytes) { write(directory, relative, bytes, 0o600); artifacts.add(relative) },
    object(relative, value) { this.save(relative, json(value)) },
    frameworkError(phase, error) {
      this.proofErrors.push({ phase, error: errorRecord(error) }); this.firstFrameworkError ??= error
      this.proofIncomplete = true; this.retainRoots = true
      launchStopped ??= phase + ': ' + (error.message ?? String(error))
    },
    tryProof(phase, action) {
      try { action(); return true } catch (error) { this.frameworkError(phase, error); return false }
    } }
  let primary; let status = 'PASS'
  const cleanup = [], secondary = []
  try {
    if (launchStopped) throw new HarnessError('GLOBAL_LAUNCH_STOP: ' + launchStopped)
    await handlers[id](context)
  } catch (error) {
    primary = error
    status = error instanceof HarnessError || nativeIO.has(error.code) || context.proofIncomplete || context.setupIncomplete || IDS.slice(0, 2).includes(id) ? 'HARNESS_ERROR' : 'EXPECTED_RED'
    if (status === 'HARNESS_ERROR') { context.retainRoots = true; launchStopped ??= error.message }
  } finally {
    for (const resource of context.processes) if (!resource.close) context.unreaped = true
    if (context.unreaped || context.proofIncomplete || context.setupIncomplete) {
      status = 'HARNESS_ERROR'; context.retainRoots = true; launchStopped ??= 'PROOF_SETUP_OR_REAP_INCOMPLETE'
    }
    const roots = [...new Set([...context.extraRoots, ...context.capsules])]
    // Cold proof and the pre-cleanup operation are sealed BEFORE any root can
    // be removed. A process save error cannot skip either original stream.
    context.tryProof('OPERATION_SAVE', () => context.object('operation.json', {
      case_id: id, status, phase: 'BEFORE_CLEANUP', pid: process.pid, argv: process.argv, utc: utc(),
      cleanup_plan: roots.map(root => ({ root, retained: context.retainRoots, reason: context.retainRoots ? 'PROOF_SETUP_OR_REAP_INCOMPLETE' : 'REMOVE_ONLY_AFTER_PROOF_SEAL' })),
      primary: primary ? errorRecord(primary) : null, secondary: context.proofErrors,
      global_launch_stop: launchStopped, processes: context.processes, channel_resources: context.channelResources ?? [],
      source_ref: { path: SELF, sha256: sha(fs.readFileSync(fileURLToPath(import.meta.url))),
        locator: "handlers['" + id + "']", evidence_kind: 'mechanism fixture, not production suite acceptance' } }))
    if (context.proofErrors.length) context.tryProof('IO_FAILURES_SAVE', () => context.object('proof-errors.json', {
      primary: primary ? errorRecord(primary) : null, secondary: context.proofErrors }))
    context.tryProof('INVENTORY_SAVE', () => context.object('inventory.json', { files: [...artifacts].sort() }))
    const evidence = []
    for (const name of [...artifacts].sort()) {
      context.tryProof('PROOF_READBACK:' + name, () => {
        const raw = safeLocalFile(path.join(directory, name))
        evidence.push({ path: id + '/' + name, bytes: raw.length, sha256: sha(raw) })
      })
    }
    if (context.proofIncomplete) { status = 'HARNESS_ERROR'; context.retainRoots = true }
    const indexFile = path.join(proof, 'index.json')
    let index, indexSealed = false
    context.tryProof('INDEX_SEAL', () => {
      index = fs.existsSync(indexFile) ? JSON.parse(safeLocalFile(indexFile, 33554432)) : { schema: 'podcast-conformance-case-index/v1', cases: [] }
      if (index.schema !== 'podcast-conformance-case-index/v1' || index.cases.some(row => row.case_id === id)) throw new HarnessError('index schema or duplicate')
      index.cases.push({ case_id: id, status, evidence }); publishCaseIndex(indexFile, index, id)
      indexSealed = true
    })
    if (context.proofIncomplete || !indexSealed) { status = 'HARNESS_ERROR'; context.retainRoots = true }
    for (const root of roots) {
      if (context.retainRoots || context.unreaped) { cleanup.push({ root, retained: 'PROOF_SETUP_OR_REAP_INCOMPLETE' }); continue }
      try { fs.rmSync(root, { recursive: true }); cleanup.push({ root, removed: true }) }
      catch (error) {
        status = 'HARNESS_ERROR'; context.retainRoots = true; context.frameworkError('FIXTURE_CLEANUP', error)
        cleanup.push({ root, retained: true, error: errorRecord(error) })
      }
    }
    // After a cleanup failure all remaining scenes are retained. The already
    // sealed raw copies stay available; updating only the case status cannot
    // disguise cleanup failure as a PASS.
    if (index?.cases.some(row => row.case_id === id) && status !== index.cases.find(row => row.case_id === id).status) {
      context.tryProof('INDEX_FAILURE_STATUS', () => {
        index.cases.find(row => row.case_id === id).status = status
        publishCaseIndex(indexFile, index, id + '-failure')
      })
    }
    if (status === 'HARNESS_ERROR' || context.proofIncomplete) {
      status = 'HARNESS_ERROR'; launchStopped ??= 'HARNESS_OR_CLEANUP_FAILED'
      process.stderr.write(JSON.stringify({ schema: 'ci-wrapper-harness-failure/v1', case_id: id,
        primary: primary ? errorRecord(primary) : null, secondary: context.proofErrors, cleanup,
        retained_roots: roots.filter(root => cleanup.some(row => row.root === root && row.retained)) }) + '\n')
    }
  }
  if (primary) throw primary
  if (status !== 'PASS') throw new HarnessError('proof/setup/cleanup incomplete', { cause: context.firstFrameworkError })
})
