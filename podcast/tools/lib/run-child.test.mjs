import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { performance } from 'node:perf_hooks'
import { createRequire, syncBuiltinESMExports } from 'node:module'
import { runChild, processGroupAlive } from './run-child.mjs'

// Linux leaves an orphaned grandchild as a zombie until its parent (or the
// nearest subreaper) collects it.  Run the suite below a tiny, test-only
// subreaper so L4 can prove that its original process group really reaches
// ESRCH rather than treating a zombie as gone.
if (process.platform === 'linux' && process.env.RUN_CHILD_TEST_SUBREAPER !== '1') {
  const coordinator = String.raw`
import ctypes, json, os, signal, subprocess, sys, time
libc = ctypes.CDLL(None, use_errno=True)
if libc.prctl(36, 1, 0, 0, 0) != 0:
    raise OSError(ctypes.get_errno(), 'PR_SET_CHILD_SUBREAPER')
env = os.environ.copy()
env['RUN_CHILD_TEST_SUBREAPER'] = '1'
# node:test marks its worker environment and otherwise suppresses a nested
# direct invocation.  The coordinator is the new test-process parent.
env.pop('NODE_TEST_CONTEXT', None)
child = None
status = None
timed_out = False
cause = None
reaped = []
term_sent = []
kill_sent = []
drained = False
children_error = None
def owned_children():
    global children_error
    try:
        return [int(value) for value in open(f'/proc/{os.getpid()}/task/{os.getpid()}/children').read().split()]
    except FileNotFoundError as error:
        children_error = repr(error)
        return [child.pid] if child is not None and child.poll() is None else []
def reap_owned():
    for pid in owned_children():
        if child is not None and pid == child.pid and child.returncode is None: continue
        try:
            done, wait_status = os.waitpid(pid, os.WNOHANG)
            if done: reaped.append({'pid': done, 'status': wait_status})
        except ChildProcessError: pass
def signal_owned(sig, recorded):
    for pid in owned_children():
        try: pgid = os.getpgid(pid)
        except ProcessLookupError: continue
        if pgid == os.getpgrp(): continue
        try:
            os.killpg(pgid, sig)
            if pgid not in recorded: recorded.append(pgid)
        except ProcessLookupError: pass
def drain_until(deadline):
    while time.monotonic() < deadline:
        if child is not None: child.poll()
        reap_owned()
        if not owned_children(): return True
        time.sleep(0.005)
    reap_owned()
    return not owned_children()
try:
    owned_children()
    if children_error is not None:
        raise RuntimeError('OWN_CHILDREN_UNAVAILABLE: ' + children_error)
    child = subprocess.Popen([sys.argv[1], '--test', sys.argv[2]], env=env, start_new_session=True)
    worker_deadline = time.monotonic() + 45
    while time.monotonic() < worker_deadline:
        status = child.poll()
        reap_owned()
        if status is not None: break
        time.sleep(0.005)
    if status is None:
        timed_out = True
        cause = 'worker deadline exceeded (45000ms)'
except BaseException as error:
    cause = repr(error)
finally:
    if owned_children():
        signal_owned(signal.SIGTERM, term_sent)
        drained = drain_until(time.monotonic() + 3)
    else: drained = True
    if not drained:
        signal_owned(signal.SIGKILL, kill_sent)
        drained = drain_until(time.monotonic() + 5)
    if child is not None:
        observed = child.poll()
        if observed is not None: status = observed
    if not drained and cause is None: cause = 'owned descendants not drained after TERM/KILL deadlines'
    if children_error is not None:
        drained = False
        if cause is None: cause = 'OWN_CHILDREN_UNAVAILABLE: ' + children_error
facts = {'worker_exit': status, 'timeout': timed_out, 'owned_reap': reaped,
         'term_pgid': term_sent, 'kill_pgid': kill_sent, 'drained': drained, 'cause': cause,
         'children_error': children_error}
print('RUN_CHILD_COORDINATOR ' + json.dumps(facts, sort_keys=True), flush=True)
if cause is not None or not drained or status is None:
    sys.exit(124 if timed_out else 125)
sys.exit(status)
`
  const coordinated = spawnSync('python3', ['-c', coordinator, process.execPath, new URL(import.meta.url).pathname],
    { stdio: 'inherit', timeout: 60_000 })
  if (coordinated.error) throw coordinated.error
  process.exit(coordinated.status ?? 1)
}

const node = process.execPath
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

async function assertGroupGone(pgid, attempts = 120) {
  for (let i = 0; i < attempts && processGroupAlive(pgid); i++) await sleep(25)
  assert.equal(processGroupAlive(pgid), false)
}

async function assertProcessStopped(pid) {
  for (let i = 0; i < 120; i++) {
    try {
      const state = fs.readFileSync(`/proc/${pid}/stat`, 'utf8').split(' ')[2]
      if (state === 'Z') return
    } catch (error) {
      if (error.code === 'ENOENT') return
      throw error
    }
    await sleep(25)
  }
  assert.fail(`process ${pid} remained runnable`)
}

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'run-child-test-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  return { dir, log: path.join(dir, 'child.log') }
}

test('L1 legacy success preserves streams, shape, pid and synchronous onSpawn', async t => {
  const { log } = fixture(t); const seen = []
  fs.writeFileSync(log, 'existing\n')
  const promise = runChild(node, ['-e', "console.log('OUT_nonce');console.error('ERR_nonce')"],
    { log, onSpawn: value => seen.push(value) })
  assert.equal(seen.length, 1)
  const result = await promise
  assert.deepEqual(Object.keys(result), ['code', 'pid', 'pgid', 'group_gone'])
  assert.equal(result.code, 0); assert.equal(result.pid, result.pgid); assert.equal(result.group_gone, true)
  assert.deepEqual(seen, [{ pid: result.pid, pgid: result.pgid }])
  assert.equal(fs.readFileSync(log, 'utf8'), 'existing\nOUT_nonce\nERR_nonce\n')
})

test('L2 legacy nonzero, null timeout and real timeout outcomes', async t => {
  const { dir } = fixture(t)
  const nonzero = await runChild(node, ['-e', 'process.exit(7)'], { log: path.join(dir, 'a') })
  assert.equal(nonzero.code, 7); assert.equal(nonzero.group_gone, true)
  const untimed = await runChild(node, ['-e', 'setTimeout(()=>{},30)'], { log: path.join(dir, 'b'), timeoutMs: null })
  assert.equal(untimed.code, 0); assert.equal(untimed.group_gone, true)
  const timed = await runChild(node, ['-e', 'setInterval(()=>{},1000)'],
    { log: path.join(dir, 'c'), timeoutMs: 20, groupGraceMs: 3000 })
  assert.equal(timed.code, 124); assert.equal(timed.group_gone, true)
})

test('L3 legacy failures retain rejection identity, async error 127, and onSpawn 127', async t => {
  const { dir } = fixture(t)
  const openError = await runChild(node, ['-e', ''], { log: dir }).catch(error => error)
  assert.equal(openError.code, 'EISDIR')
  const originalOpen = fs.openSync; const syncError = new Error('open sentinel')
  fs.openSync = () => { throw syncError }
  const rejected = await runChild(node, [], { log: path.join(dir, 'sync') }).catch(error => error)
  fs.openSync = originalOpen
  assert.equal(rejected, syncError)
  const spawnError = new Error('spawn sentinel'); const childProcess = createRequire(import.meta.url)('node:child_process')
  const originalSpawn = childProcess.spawn
  childProcess.spawn = () => { throw spawnError }; syncBuiltinESMExports()
  const spawnRejected = await runChild(node, [], { log: path.join(dir, 'spawn-sync') }).catch(error => error)
  childProcess.spawn = originalSpawn; syncBuiltinESMExports()
  assert.equal(spawnRejected, spawnError)
  const missing = await runChild(path.join(dir, 'does-not-exist'), [], { log: path.join(dir, 'missing') })
  assert.equal(missing.code, 127); assert.match(missing.error, /ENOENT/)
  const sentinel = new Error('legacy onSpawn')
  const callback = await runChild(node, ['-e', 'setInterval(()=>{},1000)'], {
    log: path.join(dir, 'callback'), onSpawn: () => { throw sentinel }, groupGraceMs: 3000 })
  assert.equal(callback.code, 127); assert.equal(callback.error, sentinel.message); assert.equal(callback.group_gone, true)
})

test('L4 inherited fd, surviving descendant result, and pgid protection', async t => {
  const { dir } = fixture(t); const shared = path.join(dir, 'shared')
  const fd = fs.openSync(shared, 'w+')
  t.after(() => fs.closeSync(fd))
  const inherited = await runChild(node, ['-e', "require('fs').writeSync(3,'child')"],
    { log: path.join(dir, 'fdlog'), inheritedFd: fd })
  assert.equal(inherited.code, 0); fs.writeSync(fd, 'parent')
  assert.equal(fs.readFileSync(shared, 'utf8'), 'childparent')
  let wrapperPgid
  const wrapper = await runChild(node, ['-e',
    "const{spawn}=require('child_process');const c=spawn(process.execPath,['-e','setInterval(()=>{},1000)'],{stdio:'ignore'});c.unref();console.log(c.pid)"],
  { log: path.join(dir, 'group'), groupGraceMs: 30, onSpawn: ({ pgid }) => { wrapperPgid = pgid } })
  assert.equal(wrapper.group_gone, false); assert.equal(processGroupAlive(wrapperPgid), true)
  const descendant = Number(fs.readFileSync(path.join(dir, 'group'), 'utf8').trim())
  t.diagnostic(`owned-wrapper-pgid=${wrapperPgid} descendant=${descendant}`)
  try { process.kill(-wrapperPgid, 'SIGKILL') } catch {}
  await assertProcessStopped(descendant)
  await assertGroupGone(wrapperPgid)
  assert.equal(processGroupAlive(wrapperPgid), false)
  const terminal = await runChild(node, ['-e', 'setInterval(()=>{},1000)'], {
    log: path.join(dir, 'strict-group'), timeoutMs: 20, groupGraceMs: 3000 })
  assert.equal(terminal.code, 124)
  assert.equal(terminal.group_gone, true)
  assert.equal(processGroupAlive(terminal.pgid), false)
  assert.equal(processGroupAlive(0), true); assert.equal(processGroupAlive(-1), true)
})

test('G1 guard encloses actual start and synchronous bookkeeping only', async t => {
  const { log } = fixture(t); const events = []
  const result = await runChild(node, ['-e', "console.log('child')"], { log,
    startGuard(start) { events.push('entry'); const child = start(); events.push(`guardexit:${child.pid}`) },
    onSpawn({ pid }) { assert.equal(fs.existsSync(log), true); events.push(`spawn:${pid}`) } })
  events.push('exit')
  assert.deepEqual(events, ['entry', `spawn:${result.pid}`, `guardexit:${result.pid}`, 'exit'])
  assert.equal(result.code, 0); assert.equal(result.pid, result.pgid); assert.equal(result.group_gone, true)
})

test('S1 incomplete guarded cleanup is explicit and retains the original cause and ownership', async t => {
  const { log } = fixture(t); const sentinel = new Error('cleanup source failure')
  const originalKill = process.kill; let pid; let suppressed = 0
  try {
    process.kill = (target, signal) => {
      if (pid && target === -pid && signal === 'SIGKILL') { suppressed++; return true }
      return originalKill(target, signal)
    }
    const error = await runChild(node, ['-e', 'setInterval(()=>{},1000)'], { log, groupGraceMs: 30,
      onSpawn: value => { pid = value.pid }, startGuard(start) { start(); throw sentinel } }).catch(error => error)
    assert.equal(error.name, 'ChildStartCleanupError')
    assert.equal(error.code, 'CHILD_START_CLEANUP_INCOMPLETE')
    assert.equal(error.cause, sentinel); assert.equal(error.pid, pid); assert.equal(error.pgid, pid)
    assert.equal(error.group_gone, false); assert.equal(processGroupAlive(pid), true); assert.equal(suppressed, 1)
  } finally {
    process.kill = originalKill
    if (pid) { try { originalKill(-pid, 'SIGKILL') } catch {}; await assertGroupGone(pid) }
  }
})

test('S2 guarded log-fd close failure owns, observes, and drains the real child', async t => {
  const { dir, log } = fixture(t); const sentinel = new Error('close sentinel')
  const inheritedPath = path.join(dir, 'parent-fd'); const inheritedFd = fs.openSync(inheritedPath, 'w+')
  const originalOpen = fs.openSync; const originalClose = fs.closeSync
  const originalKill = process.kill
  let logFd; let ownedPid; let closeCalls = 0
  try {
    fs.openSync = (...args) => { const fd = originalOpen(...args); if (args[0] === log) logFd = fd; return fd }
    fs.closeSync = fd => {
      if (fd === logFd) { closeCalls++; throw sentinel }
      return originalClose(fd)
    }
    process.kill = (target, signal) => {
      if (target < 0 && signal === 'SIGKILL') ownedPid = -target
      return originalKill(target, signal)
    }
    const error = await runChild(node, ['-e', 'setInterval(()=>{},1000)'], { log, inheritedFd,
      groupGraceMs: 3000,
      startGuard(start) { try { start() } catch (error) { assert.equal(error, sentinel) } } }).catch(error => error)
    assert.equal(error, sentinel); assert.equal(closeCalls, 1)
    assert.equal(Number.isInteger(ownedPid), true); assert.equal(processGroupAlive(ownedPid), false)
    assert.throws(() => originalClose(logFd), { code: 'EBADF' })
    fs.writeSync(inheritedFd, 'parent-still-open')
  } finally {
    fs.openSync = originalOpen; fs.closeSync = originalClose; process.kill = originalKill
    originalClose(inheritedFd)
  }
  assert.equal(fs.readFileSync(inheritedPath, 'utf8'), 'parent-still-open')
})

test('S3 guarded cleanup never closes a descriptor reused for a foreign file', async t => {
  const { dir, log } = fixture(t); const sentinel = new Error('close-after-close sentinel')
  const foreign = path.join(dir, 'foreign'); const originalOpen = fs.openSync; const originalClose = fs.closeSync
  let logFd; let foreignFd
  try {
    fs.openSync = (...args) => { const fd = originalOpen(...args); if (args[0] === log) logFd = fd; return fd }
    fs.closeSync = fd => {
      if (fd !== logFd) return originalClose(fd)
      originalClose(fd)
      foreignFd = originalOpen(foreign, 'w+')
      assert.equal(foreignFd, fd)
      throw sentinel
    }
    const error = await runChild(node, ['-e', 'setInterval(()=>{},1000)'], { log, groupGraceMs: 3000,
      startGuard(start) { try { start() } catch (caught) { assert.equal(caught, sentinel) } } }).catch(caught => caught)
    assert.equal(error.name, 'ChildStartCleanupError')
    assert.equal(error.code, 'CHILD_START_CLEANUP_INCOMPLETE')
    assert.equal(error.cause, sentinel); assert.equal(error.log_fd_closed, false)
    assert.equal(error.group_gone, true)
    fs.writeSync(foreignFd, 'foreign-still-open')
  } finally {
    fs.openSync = originalOpen; fs.closeSync = originalClose
    if (foreignFd !== undefined) originalClose(foreignFd)
  }
  assert.equal(fs.readFileSync(foreign, 'utf8'), 'foreign-still-open')
})

test('G2/G3 before-start rejection, abort, missing and delayed saved thunks make no effects', async t => {
  const { dir } = fixture(t)
  const sentinel = new Error('source sentinel'); const abort = new DOMException('cancelled', 'AbortError')
  for (const name of ['throw', 'abort', 'missing']) {
    let saved
    const guard = name === 'throw' ? start => { saved = start; throw sentinel }
      : name === 'abort' ? start => { saved = start; throw abort }
        : start => { saved = start }
    const expected = name === 'throw' ? sentinel : name === 'abort' ? abort : 'ChildStartGuardMissingStartError'
    const log = path.join(dir, name); if (name === 'throw') fs.writeFileSync(log, 'keep')
    const before = name === 'throw' ? fs.statSync(log) : null; let calls = 0
    const error = await runChild(node, ['-e', ''], { log, startGuard: guard, onSpawn: () => calls++ }).catch(e => e)
    if (typeof expected === 'string') assert.equal(error.name, expected); else assert.equal(error, expected)
    if (saved) { queueMicrotask(saved); setTimeout(saved, 0); await sleep(20) }
    assert.equal(calls, 0)
    if (before) { assert.equal(fs.readFileSync(log, 'utf8'), 'keep'); assert.equal(fs.statSync(log).mtimeMs, before.mtimeMs) }
    else assert.equal(fs.existsSync(log), false)
  }
  let calls = 0; const typeLog = path.join(dir, 'nonfunction')
  const typeError = await runChild(node, ['-e', ''], {
    log: typeLog, startGuard: 1, onSpawn: () => calls++ }).catch(error => error)
  assert.equal(typeError.name, 'ChildStartGuardTypeError'); assert.equal(calls, 0)
  assert.equal(fs.existsSync(typeLog), false)
})

test('G4 reuse, AsyncFunction and ordinary thenables reject and clean started group', async t => {
  const { dir } = fixture(t); let count = 0; let pid
  const reuse = await runChild(node, ['-e', 'setInterval(()=>{},1000)'], { log: path.join(dir, 'reuse'),
    onSpawn: value => { count++; pid = value.pid }, groupGraceMs: 3000,
    startGuard(start) { start(); try { start() } catch {} } }).catch(e => e)
  assert.equal(reuse.name, 'ChildStartGuardReuseError'); assert.equal(count, 1); assert.equal(processGroupAlive(pid), false)
  for (const guard of [async () => {}, () => Promise.resolve()]) {
    const log = path.join(dir, Math.random().toString()); let spawned = 0
    const error = await runChild(node, ['-e', ''], { log, startGuard: guard, onSpawn: () => spawned++ }).catch(e => e)
    assert.match(error.name, /AsyncFunction|Thenable/)
    assert.equal(spawned, 0); assert.equal(fs.existsSync(log), false)
  }
  let afterPid
  const after = await runChild(node, ['-e', 'setInterval(()=>{},1000)'], { log: path.join(dir, 'after'), groupGraceMs: 3000,
    onSpawn: value => { afterPid = value.pid }, startGuard(start) { start(); return { then() {} } } }).catch(e => e)
  assert.equal(after.name, 'ChildStartGuardThenableError'); assert.equal(processGroupAlive(afterPid), false)
  const getterSentinel = new Error('then getter')
  const getterError = await runChild(node, ['-e', ''], { log: path.join(dir, 'getter'),
    startGuard: () => ({ get then() { throw getterSentinel } }) }).catch(error => error)
  assert.equal(getterError, getterSentinel)
  const rejected = await runChild(node, ['-e', ''], { log: path.join(dir, 'rejected'),
    startGuard: () => Promise.reject(new Error('expected rejection')) }).catch(error => error)
  assert.equal(rejected.name, 'ChildStartGuardThenableError')
})

test('G5 post-start guard/onSpawn errors keep identity, clean group, and reject async bookkeeping', async t => {
  const { dir } = fixture(t)
  for (const mode of ['guard', 'onSpawn']) {
    const sentinel = new Error(mode); let pid
    const error = await runChild(node, ['-e', 'setInterval(()=>{},1000)'], { log: path.join(dir, mode), groupGraceMs: 3000,
      onSpawn: value => { pid = value.pid; if (mode === 'onSpawn') throw sentinel },
      startGuard(start) { start(); if (mode === 'guard') throw sentinel } }).catch(e => e)
    assert.equal(error, sentinel); assert.equal(processGroupAlive(pid), false)
  }
  let asyncPid
  const asyncError = await runChild(node, ['-e', 'setInterval(()=>{},1000)'], { log: path.join(dir, 'async'),
    groupGraceMs: 3000, onSpawn: value => { asyncPid = value.pid; return Promise.reject(new Error('expected bookkeeping rejection')) },
    startGuard: start => start() }).catch(e => e)
  assert.equal(asyncError.name, 'ChildStartAsyncBookkeepingError'); assert.equal(processGroupAlive(asyncPid), false)
})

test('G6 swallowed guarded no-child start errors reject with original identity', async t => {
  const { dir } = fixture(t)
  const cases = [
    { name: 'open', log: path.join(dir, 'missing', 'child.log') },
    { name: 'spawn', log: path.join(dir, 'spawn.log'), spawnError: new Error('synchronous spawn sentinel') }
  ]
  for (const item of cases) {
    const childProcess = createRequire(import.meta.url)('node:child_process')
    const originalSpawn = childProcess.spawn
    if (item.spawnError) { childProcess.spawn = () => { throw item.spawnError }; syncBuiltinESMExports() }
    let captured; let spawned = 0
    try {
      let timer
      const timeout = new Error(`G6 ${item.name} remained pending after 350ms`)
      let error
      try {
        error = await Promise.race([
          runChild(node, [], { log: item.log, timeoutMs: 20,
            startGuard(start) { try { start() } catch (caught) { captured = caught } },
            onSpawn: () => spawned++ }).catch(caught => caught),
          new Promise((resolve, reject) => { timer = setTimeout(() => reject(timeout), 350) })
        ])
      } finally { clearTimeout(timer) }
      assert.equal(error, captured)
      if (item.spawnError) assert.equal(error, item.spawnError)
      else assert.equal(error.code, 'ENOENT')
      assert.equal(spawned, 0)
    } finally {
      childProcess.spawn = originalSpawn; syncBuiltinESMExports()
    }
  }
})

async function driftBarrier(t, label, guardFactory) {
  const { dir, log } = fixture(t); const source = path.join(dir, 'source'); fs.writeFileSync(source, 'original')
  const request = path.join(dir, 'request'); const ack = path.join(dir, 'ack'); const marker = path.join(dir, 'child-marker')
  const digest = value => createHash('sha256').update(value).digest('hex')
  const transcript = [{ event: 'original', bytes: 8, sha256: digest('original'), monotonic_ms: performance.now() }]
  const writer = spawn(node, ['-e', `const fs=require('fs');while(!fs.existsSync(${JSON.stringify(request)})){};fs.writeFileSync(${JSON.stringify(source)},'drift');fs.writeFileSync(${JSON.stringify(ack)},'ack')`])
  let writerClosed = false
  const writerClose = new Promise((resolve, reject) => {
    writer.once('error', reject)
    writer.once('close', () => { writerClosed = true; resolve(true) })
  })
  const waitWriterClose = async (milliseconds, phase) => {
    let timer
    try {
      return await Promise.race([
        writerClose,
        new Promise((resolve, reject) => { timer = setTimeout(() => reject(new Error(`writer ${phase} close timeout`)), milliseconds) })
      ])
    } finally { clearTimeout(timer) }
  }
  t.after(async () => {
    if (!writerClosed) writer.kill('SIGKILL')
    await waitWriterClose(1000, 'finally')
  })
  fs.writeFileSync(request, 'go'); transcript.push({ event: 'request', monotonic_ms: performance.now() })
  const deadline = performance.now() + 3000
  while (!fs.existsSync(ack) && performance.now() < deadline) await sleep(5)
  assert.equal(fs.existsSync(ack), true)
  const fresh = fs.readFileSync(source)
  transcript.push({ event: 'ack', monotonic_ms: performance.now() },
    { event: label, bytes: fresh.length, sha256: digest(fresh), monotonic_ms: performance.now() })
  let spawned = 0
  const error = await runChild(node, ['-e', `require('fs').writeFileSync(${JSON.stringify(marker)},'started')`], { log, onSpawn: () => spawned++,
    startGuard: guardFactory(source, transcript) }).catch(e => e)
  assert.equal(error.message, 'source drift')
  assert.equal(transcript[0].sha256, digest('original')); assert.equal(transcript[3].sha256, digest('drift'))
  assert.equal(transcript.every((entry, index) => index === 0 || entry.monotonic_ms >= transcript[index - 1].monotonic_ms), true)
  assert.equal(spawned, 0); assert.equal(fs.existsSync(log), false); assert.equal(fs.existsSync(marker), false)
  t.diagnostic(`barrier-transcript ${JSON.stringify(transcript)}`)
  if (!writerClosed) {
    let closedNormally = true
    try { await waitWriterClose(1000, 'normal') } catch { closedNormally = false }
    if (!closedNormally) { writer.kill('SIGKILL'); await waitWriterClose(1000, 'post-kill') }
    assert.equal(closedNormally, true)
  }
}

test('B1 transparent OS barrier detects drift before guard', t => driftBarrier(t, 'beforeguard', source => () => {
  if (fs.readFileSync(source, 'utf8') !== 'original') throw new Error('source drift')
}))

test('B2 transparent OS barrier rechecks bytes immediately before actual start', t => driftBarrier(t, 'beforestart',
  (source, transcript) => start => {
    const fresh = fs.readFileSync(source)
    transcript.push({ event: 'guard-check', bytes: fresh.length,
      sha256: createHash('sha256').update(fresh).digest('hex'), monotonic_ms: performance.now() })
    if (fresh.toString() !== 'original') throw new Error('source drift')
    start()
  }))
