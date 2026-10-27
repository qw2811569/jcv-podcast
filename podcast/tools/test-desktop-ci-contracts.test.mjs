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
function bounded(promise, milliseconds) {
  let timer
  return Promise.race([promise, new Promise(resolve => { timer = setTimeout(() => resolve(null), milliseconds) })])
    .finally(() => clearTimeout(timer))
}
class HarnessError extends Error {}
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
function identity(pid) {
  try {
    const readTicks = () => { const raw = fs.readFileSync('/proc/' + pid + '/stat', 'utf8'); return raw.slice(raw.lastIndexOf(')') + 2).split(' ')[19] }
    const first = readTicks(); const raw = fs.readFileSync('/proc/' + pid + '/cmdline')
    return first === readTicks() ? { pid, start_ticks: first, argv: raw.toString().split('\0').filter(Boolean), raw_cmdline_base64: raw.toString('base64') } : null
  } catch { return null }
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
 argv=open('/proc/%d/cmdline'%parent,'rb').read().split(b'\\0')
 if any(item.endswith(b'desktop-ci-capture-adapter.py') for item in argv): adapter=parent; break
 raw=open('/proc/%d/stat'%parent).read(); parent=int(raw[raw.rfind(')')+2:].split()[1])
 if parent<=1: break
if adapter is None: raise RuntimeError('own adapter ancestor not found')
# This is an actual inherited pipe, not a fake receipt flag. The leaf receives
# this already-open own ancestor stdout pipe at spawn and holds it through setsid.
fd=os.open('/proc/%d/fd/1'%adapter,os.O_WRONLY|os.O_NONBLOCK)
child=subprocess.Popen([sys.executable,'-I','-c',leaf,observer,witness],stdout=fd,stderr=subprocess.DEVNULL)
os.close(fd)
until=time.monotonic()+10
while not os.path.exists(witness) and time.monotonic()<until: time.sleep(.01)
if not os.path.exists(witness): raise RuntimeError('leaf never reached true observed escape')
`

function nodeProgram(mode) {
  return Buffer.from(`import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';import {spawn,spawnSync} from 'node:child_process';
const mode=${JSON.stringify(mode)};const root=process.env.PODCAST_NATIVE_PROOF_ROOT;
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
fs.mkdirSync(path.join(root,'fixture-golden'),{recursive:true});
const raw=mode==='cap'?crypto.randomBytes(131072):Buffer.from(JSON.stringify({pid:process.pid,argv:process.argv,at:new Date().toISOString(),mechanism:'real capture fixture'})+'\\n');
const witness='fixture-golden/witness.bin';fs.writeFileSync(path.join(root,witness),raw);fs.writeFileSync(path.join(root,'fixture-golden/empty-stderr.bin'),Buffer.alloc(0));
const refs=[{path:witness,bytes:raw.length,sha256:mode==='hash'?'0'.repeat(64):sha(raw)},{path:'fixture-golden/empty-stderr.bin',bytes:0,sha256:sha(Buffer.alloc(0))}];
fs.writeFileSync(path.join(root,'index.json'),JSON.stringify({schema:'podcast-conformance-case-index/v1',cases:[{case_id:'fixture-golden',status:'PASS',evidence:refs}]}));
if(mode==='drift')fs.appendFileSync(import.meta.filename,'\\n// actual post-launch source drift\\n');
if(mode==='unsafe'){fs.symlinkSync('witness.bin',path.join(root,'fixture-golden/unsafe-link'));spawnSync('/usr/bin/mkfifo',[path.join(root,'fixture-golden/unsafe-fifo')]);fs.linkSync(path.join(root,witness),path.join(root,'fixture-golden/unsafe-hardlink'));}
if(mode==='grandchild'||mode==='timeout'){
 const observer=path.join(process.env.JCV_PREFLIGHT_OUTPUT,'owned-observer.json');const escaped=path.join(root,'fixture-golden/escaped.json');
 const c=spawn('/usr/bin/python3',['-I','-c',${JSON.stringify(PIPE_PARENT)},${JSON.stringify(LEAF)},observer,escaped],{stdio:'ignore'});c.unref();
 const until=Date.now()+12000;while(!fs.existsSync(escaped)&&Date.now()<until)await new Promise(r=>setTimeout(r,10));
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

function fixture(mode = 'normal') {
  const root = fs.mkdtempSync('/tmp/ci-wrapper-fixture-'); fs.chmodSync(root, 0o700)
  const template = path.join(root, 'empty-template'); fs.mkdirSync(template)
  for (const relative of DEPENDENCIES) {
    const source = path.join(ROOT, relative)
    if (!fs.existsSync(source)) throw new HarnessError('fixed genuine dependency missing: ' + relative)
    const raw = fs.readFileSync(source)
    write(root, relative, raw, fs.statSync(source).mode & 0o111 ? 0o755 : 0o644)
  }
  const producer = mode === 'primary' ? 'podcast/tools/fixtures/ci-capture-mechanism.test.py' : 'podcast/tools/fixtures/ci-capture-mechanism.test.mjs'
  write(root, producer, mode === 'primary' ? pythonFailure() : nodeProgram(mode))
  const sourcePaths = [...new Set([...DEPENDENCIES, producer, POLICY_PATH])].sort()
  const snapshots = [WRAPPER, ADAPTER_PATH, CAPTURE, H1, producer]
  const capture = { unit: 'podcast/review/ci-mechanism/flow', engine: mode === 'primary' ? 'python-script' : 'node-test',
    max_dev: 1, source_paths: sourcePaths, source_owner_paths: snapshots, snapshot_paths: snapshots,
    dev_tests: [producer], final_tests: [producer], required_cases: ['fixture-golden'], golden_case_ids: ['fixture-golden'],
    require_all_cases_pass: true, outbound_limit_bytes: 32000000 }
  const manifestPath = 'podcast/ci/capture/flow.json'
  const policy = { schema: 'podcast-ci-capture-policy/v1', source_paths: sourcePaths,
    metadata_paths: [CATALOG_PATH, SOURCE_OBJECTS_PATH, manifestPath], groups: [{ group_id: 'flow', manifest_path: manifestPath,
      manifest_template: capture, with_workspace: false, capture_timeout_seconds: mode === 'timeout' ? 2 : 30 }],
    limits: { max_file_bytes: 33554432, max_raw_bytes: 134217728, max_members: 20000,
      max_encoded_bytes: mode === 'cap' ? 16384 : 134217728 } }
  write(root, POLICY_PATH, json(policy))
  git(root, ['init', '-q', '--template=' + template]); git(root, ['add', '--all'])
  git(root, ['commit', '-q', '-m', 'mechanism Source C; no production acceptance'])
  const C = git(root, ['rev-parse', 'HEAD'])
  write(root, SOURCE_OBJECTS_PATH, sourceObjects(root, C))
  const manifest = json({ ...capture, dependency_ref: C })
  write(root, manifestPath, manifest)
  const catalog = { schema: 'podcast-ci-capture-catalog/v2', source_commit: C,
    groups: [{ group_id: 'flow', manifest_path: manifestPath, bytes: manifest.length, sha256: sha(manifest) }] }
  write(root, CATALOG_PATH, json(catalog)); git(root, ['add', '--all']); git(root, ['commit', '-q', '-m', 'Root metadata T only'])
  return { root, C, T: git(root, ['rev-parse', 'HEAD']), policy, producer, manifestPath, catalog }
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

async function run(context, f) {
  const argv = [process.execPath, path.join(f.root, WRAPPER)]
  const child = spawn(argv[0], argv.slice(1), { cwd: f.root, env: { PATH: path.dirname(process.execPath) + ':/usr/bin:/bin', HOME: '/nonexistent', LANG: 'C.UTF-8' }, stdio: ['ignore', 'pipe', 'pipe'] })
  const chunks = [], errors = []; let exit; let close; let timedOut = false
  const exitPromise = new Promise(resolve => child.once('exit', (code, signal) => { exit = { code, signal }; resolve(exit) }))
  const closePromise = new Promise(resolve => child.once('close', (code, signal) => { close = { code, signal }; resolve(close) }))
  const spawnPromise = new Promise(resolve => child.once('error', error => { errors.push(String(error)); resolve(null) }))
  child.stdout.on('data', raw => chunks.push(Buffer.from(raw))); child.stderr.on('data', raw => errors.push(Buffer.from(raw)))
  let own = null
  for (let at = 0; at < 100 && !own && !exit; at++) { const current = identity(child.pid); if (current?.argv.join('\0') === argv.join('\0')) own = current; else await delay(5) }
  const timer = setTimeout(() => {
    timedOut = true
    const current = identity(child.pid)
    if (own && current?.start_ticks === own.start_ticks && current.argv.join('\0') === argv.join('\0')) child.kill('SIGTERM')
  }, 80000)
  const killer = setTimeout(() => {
    const current = identity(child.pid)
    if (own && current?.start_ticks === own.start_ticks && current.argv.join('\0') === argv.join('\0')) child.kill('SIGKILL')
  }, 85000)
  try {
    await bounded(Promise.race([closePromise, spawnPromise]), 90000)
    await bounded(exitPromise, 1000)
  } finally {
    clearTimeout(timer); clearTimeout(killer)
    context.save('run-' + context.runs + '.stdout.bin', Buffer.concat(chunks))
    context.save('run-' + context.runs + '.stderr.bin', Buffer.concat(errors.map(value => Buffer.isBuffer(value) ? value : Buffer.from(value))))
    context.object('run-' + context.runs + '.process.json', { pid: child.pid, argv, own, exit, close, timedOut, C: f.C, T: f.T, root: f.root, utc: utc() })
    context.runs++
  }
  if (!own || !exit || !close || timedOut || errors.some(value => !Buffer.isBuffer(value))) {
    context.unreaped = !exit || !close
    throw new HarnessError('true wrapper child identity/footer/reap incomplete; UNKNOWN')
  }
  const raw = Buffer.concat(chunks), stderr = Buffer.concat(errors.filter(Buffer.isBuffer))
  if (!raw.length) {
    const refusal = JSON.parse(stderr.toString().trim())
    if (refusal.artifact_root?.startsWith('/tmp/jcv-ci-capture-') && fs.realpathSync(refusal.artifact_root) === refusal.artifact_root) context.capsules.add(refusal.artifact_root)
    return { raw, stderr, exit, refusal }
  }
  const decoded = decodeFrames(raw)
  const capsule = decoded.footer.artifact_root
  if (capsule) {
    if (!capsule.startsWith('/tmp/jcv-ci-capture-') || fs.realpathSync(capsule) !== capsule || fs.lstatSync(capsule).uid !== process.getuid()) throw new HarnessError('unexpected owned capsule identity')
    context.capsules.add(capsule)
    const exports = path.join(capsule, 'exports')
    if (fs.existsSync(exports)) for (const name of fs.readdirSync(exports)) {
      const file = path.join(exports, name); const stat = fs.lstatSync(file)
      if (!stat.isFile() || stat.nlink !== 1) throw new HarnessError('export local original is unsafe')
      context.save('local-exports/' + context.runs + '/' + name, fs.readFileSync(file))
    }
  }
  for (const [key, data] of decoded.payloads) context.save('inner/' + context.runs + '/' + key.replace(':', '/') + '.bin', data)
  return { raw, stderr, exit, ...decoded }
}

function receipt(result) { return JSON.parse(result.payloads.get('flow:group-receipt').toString()) }
function ledger(result) { return JSON.parse(result.payloads.get('wrapper:failure-ledger').toString()) }
function normal(result) {
  assert.equal(result.exit.code, 0); assert.equal(result.footer.complete, true)
  const detail = receipt(result); assert.equal(detail.supervisor.finalizer.complete, true)
  assert.deepEqual(detail.supervisor.finalizer.residual, []); assert.deepEqual(detail.supervisor.finalizer.unknown_adopted, [])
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
}

const handlers = {
  'CW-GOLDEN-REAL-CAPTURE': async c => { const f = c.fixture(); const out = normal(await run(c, f)); assert.equal(out.detail.inner_outcome.streams['stderr.bin'].bytes, 0) },
  'CW-ZERO-STREAM': async c => { const { members } = normal(await run(c, c.fixture())); assert.ok([...members].some(([name, raw]) => name.endsWith('/empty-stderr.bin') && raw.length === 0)) },
  'CW-CHECKOUT-PIN-DRIFT': async c => {
    const f = c.fixture(); fs.appendFileSync(path.join(f.root, f.producer), '\n// real before drift\n')
    const result = await run(c, f); assert.equal(result.exit.code, 1); assert.equal(result.footer.complete, false)
    assert.ok(ledger(result).some(row => row.detail?.message?.startsWith('ACTUAL_CHECKOUT_PIN_DRIFT:')))
    assert.deepEqual(result.footer.groups, [])
  },
  'CW-AFTER-PIN-DRIFT': async c => {
    const result = await run(c, c.fixture('drift')); assert.equal(result.footer.complete, false)
    assert.equal(result.footer.primary.code, 'SOURCE_PIN_DRIFT'); const detail = receipt(result)
    assert.equal(detail.inner_outcome.pins_unchanged, false); assert.ok(result.payloads.get('flow:safe-subset-gzip').length)
  },
  'CW-UNSAFE-RAW': async c => {
    const result = await run(c, c.fixture('unsafe')); assert.equal(result.footer.complete, false); assert.equal(result.footer.export_incomplete, true)
    const detail = receipt(result); assert.ok(detail.refused.some(row => row.path.endsWith('unsafe-link')))
    assert.ok(detail.refused.some(row => row.path.endsWith('unsafe-fifo'))); assert.ok(detail.refused.some(row => row.path.endsWith('unsafe-hardlink')))
    const members = tarMembers(result.payloads.get('flow:safe-subset-gzip')); assert.ok([...members.keys()].some(name => name.endsWith('/stdout.bin')))
    assert.ok(![...members.keys()].some(name => /unsafe-(link|fifo|hardlink)$/u.test(name)))
  },
  'CW-PRIMARY-SECONDARY': async c => {
    const result = await run(c, c.fixture('primary')); assert.equal(result.footer.primary.code, 'SUITE_EXIT')
    const failures = ledger(result); assert.equal(failures[0].detail.exit, 7)
    assert.ok(failures.some(row => row.code === 'CANONICAL_EXPORT')); assert.equal(result.footer.complete, false)
    assert.equal(receipt(result).inner_outcome.returncode, 7)
  },
  'CW-OWN-GRANDCHILD-TERM-PIPE': async c => {
    const { detail, members } = normal(await run(c, c.fixture('grandchild')))
    const reaps = detail.supervisor.finalizer.adopted_reaps
    assert.ok(reaps.some(row => row.waited === row.identity.pid && row.status !== undefined), 'actual waitpid of observed descendant')
    assert.ok(detail.supervisor.finalizer.actions.some(row => row.phase === 'kill' && row.detail.sent.length))
    const escaped = [...members].find(([name]) => name.endsWith('/escaped.json')); assert.ok(escaped)
    const witness = JSON.parse(escaped[1]); assert.equal(witness.pipe_inherited, true); assert.equal(witness.ignoreTERM, true)
    assert.equal(identity(witness.pid), null, 'actual escaped leaf gone, not merely a boolean receipt')
    const timeout = await run(c, c.fixture('timeout')); assert.equal(timeout.footer.complete, false)
    assert.equal(receipt(timeout).supervisor.finalizer.complete, true); assert.equal(timeout.footer.execution_unknown, true)
  },
  'CW-FOREIGN-PRESERVED': async c => {
    const child = spawn(process.execPath, ['-e', 'setInterval(()=>{},1000)'], { stdio: 'ignore' })
    const closed = new Promise(resolve => child.once('close', resolve)); let own
    for (let at = 0; at < 100 && !own; at++) { own = identity(child.pid); if (!own) await delay(5) }
    try { normal(await run(c, c.fixture())); assert.ok(own); assert.equal(identity(child.pid)?.start_ticks, own.start_ticks) }
    finally { const now = identity(child.pid); if (now && own?.start_ticks === now.start_ticks) child.kill('SIGKILL'); await closed; c.object('foreign.json', { own, after: identity(child.pid), fixture_only_cleanup: true }) }
  },
  'CW-T-METADATA-ONLY': async c => {
    const deep = c.fixture(); normal(await run(c, deep))
    const parent = fs.mkdtempSync('/tmp/ci-wrapper-shallow-'), shallowRoot = path.join(parent, 'checkout')
    git(parent, ['clone', '-q', '--depth=1', '--no-local', 'file://' + deep.root, shallowRoot])
    const shallow = { ...deep, root: shallowRoot }
    c.extraRoots.add(parent)
    assert.equal(git(shallowRoot, ['rev-parse', '--is-shallow-repository']), 'true')
    assert.equal(git(shallowRoot, ['rev-list', '--count', '--all']), '1')
    const missingBefore = spawnSync('/usr/bin/git', ['-C', shallowRoot, 'cat-file', '-e', deep.C], { timeout: 5000 })
    assert.notEqual(missingBefore.status, 0, 'genuine depth1 checkout lacks C before wrapper')
    normal(await run(c, shallow))
    const missingAfter = spawnSync('/usr/bin/git', ['-C', shallowRoot, 'cat-file', '-e', deep.C], { timeout: 5000 })
    assert.notEqual(missingAfter.status, 0, 'C objects only entered private ODB, not actual T checkout')
    const f = c.fixture()
    fs.appendFileSync(path.join(f.root, f.producer), '\n// disallowed T source\n'); git(f.root, ['add', '--all']); git(f.root, ['commit', '-q', '-m', 'illegal Source delta in T'])
    const result = await run(c, f); assert.equal(result.refusal.code, 'CI_WRAPPER_T_SOURCE_DELTA'); assert.equal(result.raw.length, 0)
  },
  'CW-HASH-MISMATCH': async c => {
    const result = await run(c, c.fixture('hash')); const detail = receipt(result)
    assert.match(detail.inner_outcome.case_error, /EVIDENCE_HASH/u); assert.equal(detail.inner_outcome.returncode, 0)
    assert.equal(result.footer.primary.code, 'CASE_PROOF_REJECT'); assert.equal(result.footer.complete, false)
  },
  'CW-FRAME-TRUNCATION': async c => {
    const result = await run(c, c.fixture()); normal(result)
    assert.throws(() => decodeFrames(result.raw.subarray(0, -1)), error => error.code === 'CI_WRAPPER_FRAME_TRUNCATED')
    const lines = result.raw.toString().trimEnd().split('\n'); const at = lines.findIndex(line => JSON.parse(line).type === 'CHUNK')
    const changed = JSON.parse(lines[at]); changed.offset++
    assert.throws(() => decodeFrames(Buffer.from([...lines.slice(0, at), JSON.stringify(changed), ...lines.slice(at + 1)].join('\n') + '\n')),
      error => error.code === 'CI_WRAPPER_FRAME_OFFSET')
  },
  'CW-EXPORT-BOUND': async c => {
    const result = await run(c, c.fixture('cap')); assert.equal(result.footer.complete, false); assert.equal(result.footer.export_incomplete, true)
    assert.ok(ledger(result).some(row => row.detail?.message === 'ENCODED_EXPORT_CAP'))
    assert.ok(result.raw.length <= 16384)
  },
}

for (const id of IDS) test(id, { concurrency: false }, async () => {
  const proof = process.env.PODCAST_NATIVE_PROOF_ROOT
  if (!proof || !path.isAbsolute(proof)) throw new HarnessError('Root absolute proof root required')
  const directory = path.join(proof, id); fs.mkdirSync(directory, { mode: 0o700 })
  const artifacts = new Set(), fixtures = []
  const context = { runs: 0, capsules: new Set(), extraRoots: new Set(), fixture(mode) { const f = fixture(mode); fixtures.push(f); return f },
    save(relative, bytes) { write(directory, relative, bytes, 0o600); artifacts.add(relative) },
    object(relative, value) { this.save(relative, json(value)) } }
  let primary; let status = 'PASS'; const cleanup = []
  try { await handlers[id](context) }
  catch (error) { primary = error; status = error instanceof HarnessError ? 'HARNESS_ERROR' : 'EXPECTED_RED' }
  finally {
    // Before removing any fixture, all returned full raw/frames/archive payloads
    // and real PID/argv/startticks/exit are already immutable case artifacts.
    for (const root of [...fixtures.map(f => f.root), ...context.extraRoots, ...context.capsules]) {
      if (context.unreaped) { status = 'HARNESS_ERROR'; cleanup.push({ root, retained: 'UNKNOWN_UNREAPED_NO_CLEANUP' }); continue }
      try { fs.rmSync(root, { recursive: true }); cleanup.push({ root, removed: true }) }
      catch (error) { status = 'HARNESS_ERROR'; cleanup.push({ root, error: String(error) }) }
    }
    context.object('operation.json', { case_id: id, status, pid: process.pid, argv: process.argv, utc: utc(), cleanup,
      primary: primary ? { name: primary.name, message: primary.message, stack: primary.stack } : null,
      source_ref: { path: SELF, sha256: sha(fs.readFileSync(fileURLToPath(import.meta.url))),
        locator: "handlers['" + id + "']", evidence_kind: 'mechanism fixture, not production suite acceptance' } })
    context.object('inventory.json', { files: [...artifacts].sort() })
    const evidence = [...artifacts].sort().map(name => { const raw = fs.readFileSync(path.join(directory, name)); return { path: id + '/' + name, bytes: raw.length, sha256: sha(raw) } })
    const indexFile = path.join(proof, 'index.json')
    const index = fs.existsSync(indexFile) ? JSON.parse(fs.readFileSync(indexFile, 'utf8')) : { schema: 'podcast-conformance-case-index/v1', cases: [] }
    if (index.schema !== 'podcast-conformance-case-index/v1' || index.cases.some(row => row.case_id === id)) throw new HarnessError('index schema or duplicate')
    index.cases.push({ case_id: id, status, evidence }); fs.writeFileSync(indexFile, json(index))
  }
  if (primary) throw primary
  if (status !== 'PASS') throw new HarnessError('cleanup/inventory incomplete')
})
