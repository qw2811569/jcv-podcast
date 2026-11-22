import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { createRequire, syncBuiltinESMExports } from 'node:module'
import { runChild, processGroupAlive } from './run-child.mjs'

const node = process.execPath
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'run-child-test-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  return { dir, log: path.join(dir, 'child.log') }
}

test('L1 legacy success preserves streams, shape, pid and synchronous onSpawn', async t => {
  const { log } = fixture(t); const seen = []
  const promise = runChild(node, ['-e', "console.log('OUT_nonce');console.error('ERR_nonce')"],
    { log, onSpawn: value => seen.push(value) })
  assert.equal(seen.length, 1)
  const result = await promise
  assert.deepEqual(Object.keys(result), ['code', 'pid', 'pgid', 'group_gone'])
  assert.equal(result.code, 0); assert.equal(result.pid, result.pgid); assert.equal(result.group_gone, true)
  assert.deepEqual(seen, [{ pid: result.pid, pgid: result.pgid }])
  assert.equal(fs.readFileSync(log, 'utf8'), 'OUT_nonce\nERR_nonce\n')
})

test('L2 legacy nonzero, null timeout and real timeout outcomes', async t => {
  const { dir } = fixture(t)
  assert.equal((await runChild(node, ['-e', 'process.exit(7)'], { log: path.join(dir, 'a') })).code, 7)
  assert.equal((await runChild(node, ['-e', 'setTimeout(()=>{},30)'], { log: path.join(dir, 'b'), timeoutMs: null })).code, 0)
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
  let descendant
  const wrapper = await runChild(node, ['-e',
    "const{spawn}=require('child_process');const c=spawn(process.execPath,['-e','setInterval(()=>{},1000)'],{stdio:'ignore'});c.unref();console.log(c.pid)"],
  { log: path.join(dir, 'group'), groupGraceMs: 30, onSpawn: ({ pgid }) => { descendant = pgid } })
  assert.equal(wrapper.group_gone, false); assert.equal(processGroupAlive(descendant), true)
  try { process.kill(-descendant, 'SIGKILL') } catch {}
  for (let i = 0; i < 20 && processGroupAlive(descendant); i++) await sleep(25)
  assert.equal(processGroupAlive(0), true); assert.equal(processGroupAlive(-1), true)
})

test('G1 guard encloses actual start and synchronous bookkeeping only', async t => {
  const { log } = fixture(t); const events = []
  const result = await runChild(node, ['-e', "console.log('child')"], { log,
    startGuard(start) { events.push('entry'); const child = start(); events.push(`guardexit:${child.pid}`) },
    onSpawn({ pid }) { assert.equal(fs.existsSync(log), true); events.push(`spawn:${pid}`) } })
  events.push('exit')
  assert.deepEqual(events, ['entry', `spawn:${result.pid}`, `guardexit:${result.pid}`, 'exit'])
})

test('G2/G3 before-start rejection, abort, missing and delayed saved thunks make no effects', async t => {
  const { dir } = fixture(t)
  const sentinel = new Error('source sentinel'); const abort = new DOMException('cancelled', 'AbortError')
  for (const name of ['throw', 'abort', 'missing']) {
    let saved
    const guard = name === 'throw' ? () => { throw sentinel }
      : name === 'abort' ? () => { throw abort }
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
})

test('G4 reuse, AsyncFunction and ordinary thenables reject and clean started group', async t => {
  const { dir } = fixture(t); let count = 0; let pid
  const reuse = await runChild(node, ['-e', 'setInterval(()=>{},1000)'], { log: path.join(dir, 'reuse'),
    onSpawn: value => { count++; pid = value.pid }, groupGraceMs: 3000,
    startGuard(start) { start(); try { start() } catch {} } }).catch(e => e)
  assert.equal(reuse.name, 'ChildStartGuardReuseError'); assert.equal(count, 1); assert.equal(processGroupAlive(pid), false)
  for (const guard of [async () => {}, () => Promise.resolve()]) {
    const error = await runChild(node, ['-e', ''], { log: path.join(dir, Math.random().toString()), startGuard: guard }).catch(e => e)
    assert.match(error.name, /AsyncFunction|Thenable/)
  }
  const after = await runChild(node, ['-e', 'setInterval(()=>{},1000)'], { log: path.join(dir, 'after'), groupGraceMs: 3000,
    startGuard(start) { start(); return { then() {} } } }).catch(e => e)
  assert.equal(after.name, 'ChildStartGuardThenableError')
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
  const asyncError = await runChild(node, ['-e', 'setInterval(()=>{},1000)'], { log: path.join(dir, 'async'),
    groupGraceMs: 3000, onSpawn: () => Promise.resolve(), startGuard: start => start() }).catch(e => e)
  assert.equal(asyncError.name, 'ChildStartAsyncBookkeepingError')
})

async function driftBarrier(t, label, guardFactory) {
  const { dir, log } = fixture(t); const source = path.join(dir, 'source'); fs.writeFileSync(source, 'original')
  const request = path.join(dir, 'request'); const ack = path.join(dir, 'ack')
  const writer = spawn(node, ['-e', `const fs=require('fs');while(!fs.existsSync(${JSON.stringify(request)})){};fs.writeFileSync(${JSON.stringify(source)},'drift');fs.writeFileSync(${JSON.stringify(ack)},'ack')`])
  t.after(() => { if (writer.exitCode === null) writer.kill('SIGKILL') })
  fs.writeFileSync(request, 'go'); while (!fs.existsSync(ack)) await sleep(5)
  const transcript = ['original', fs.readFileSync(source, 'utf8'), label]; let spawned = 0
  const error = await runChild(node, ['-e', ''], { log, onSpawn: () => spawned++,
    startGuard: guardFactory(source, transcript) }).catch(e => e)
  assert.equal(error.message, 'source drift'); assert.deepEqual(transcript.slice(0, 2), ['original', 'drift'])
  assert.equal(spawned, 0); assert.equal(fs.existsSync(log), false)
}

test('B1 transparent OS barrier detects drift before guard', t => driftBarrier(t, 'beforeguard', source => () => {
  if (fs.readFileSync(source, 'utf8') !== 'original') throw new Error('source drift')
}))

test('B2 transparent OS barrier rechecks bytes immediately before actual start', t => driftBarrier(t, 'beforestart',
  (source, transcript) => start => {
    transcript.push('guard-check')
    if (fs.readFileSync(source, 'utf8') !== 'original') throw new Error('source drift')
    start()
  }))
