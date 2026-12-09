// The parent receiver observes sends and the debit-before-send invariant.
// Run in a network namespace with only loopback; credentials are synthetic.
import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import http from 'node:http'
import crypto from 'node:crypto'
import { spawn } from 'node:child_process'

const sourceRoot = path.resolve(import.meta.dirname, '../..')
const sha = s => crypto.createHash('sha256').update(s).digest('hex')
const ordinary = '2026-10-19T04:00:00Z'
const beforeSunday = '2026-10-24T15:59:59Z'
const sundayStart = '2026-10-24T16:00:00Z'
let temp, project, server, receiver, sends = [], invariant = [], held = [], mode = 'ok'
const entry = { entry: 'test:approved', sourceSha256: sha('synthetic-source') }
const wait = ms => new Promise(r => setTimeout(r, ms))
const readRows = dir => fs.readFileSync(path.join(dir, 'ledger.jsonl'), 'utf8').trim().split('\n').map(s => JSON.parse(s))
const write = (file, s) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, s) }
before(async () => {
  temp = fs.mkdtempSync(path.join(os.tmpdir(), 'jcv-finmind-gate-'))
  project = path.join(temp, 'project')
  entry.sourcePath = path.join(temp, 'approved-source.mjs'); write(entry.sourcePath,'synthetic-source')
  for (const file of ['podcast/tools/finmind-research-gate.mjs', 'podcast/tools/lib/finmind-research-gate.mjs', 'podcast/tools/lib/finmind-maintenance.mjs', 'podcast/tools/lib/finmind-research-calendar.mjs', 'podcast/tools/lib/finmind-research-guard.mjs', 'podcast/tools/lib/finmind_research_guard.py']) write(path.join(project, file), fs.readFileSync(path.join(sourceRoot, file)))
  write(path.join(project, 'podcast/episode-registry.json'), JSON.stringify({ schema_version: 1, active_episode: 'ep1', episodes: { ep1: { episode: 1, air_date: '2026-10-20' } } }))
  write(path.join(temp, 'preload.mjs'), `
import fs from 'node:fs'
import http from 'node:http'
import https from 'node:https'
import { syncBuiltinESMExports } from 'node:module'
const RealDate=Date,read=fs.readFileSync.bind(fs)
const now=()=>RealDate.parse(read(process.env.CLOCK_FILE,'utf8'))
globalThis.Date=class extends RealDate {constructor(...args){super(...(args.length?args:[now()]))}static now(){return now()}}
fs.readFileSync=(file,...args)=>String(file)==='/proc/uptime'?String((now()-RealDate.parse('2026-01-01T00:00:00Z')-Number(process.env.MONO_LAG_MS||0))/1000)+' 0':String(file)==='/proc/sys/kernel/random/boot_id'&&(process.env.FAKE_BOOT||process.platform==='darwin')?(process.env.FAKE_BOOT||'fixture-boot'):read(file,...args)
const opened=new Map(),open=fs.openSync.bind(fs),close=fs.closeSync.bind(fs)
fs.openSync=(file,...args)=>{const fd=open(file,...args);opened.set(fd,String(file));return fd}
fs.closeSync=fd=>{opened.delete(fd);return close(fd)}
if(process.platform==='darwin'){
 const cp=process.getBuiltinModule('node:child_process'),spawn=cp.spawn
 cp.spawn=(file,...args)=>spawn(file==='/usr/bin/flock'?'flock':file,...args)
 syncBuiltinESMExports()
}
const sync=fs.fsyncSync.bind(fs)
fs.fsyncSync=fd=>{
 const file=opened.get(fd)||''
 if(process.env.FAIL_DEBIT_FSYNC && file.endsWith('ledger.jsonl') && read(file,'utf8').trim().split('\\n').at(-1).includes('"type":"debit"'))throw Error('SYNTHETIC_ENOSPC')
 if(process.env.PAUSE_BARRIER && file.endsWith('ledger.jsonl') && read(file,'utf8').trim().split('\\n').at(-1).includes('"pause":true')){
  fs.writeFileSync(process.env.PAUSE_BARRIER,'before pause fsync')
  const deadline=performance.now()+10000
  while(!fs.existsSync(process.env.PAUSE_BARRIER+'.release')&&performance.now()<deadline)Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,10)
 }
 const result=sync(fd)
 if(process.env.CROSS_MIDNIGHT && file.endsWith('ledger.jsonl') && read(file,'utf8').trim().split('\\n').at(-1).includes('"type":"debit"')) {
  fs.writeFileSync(process.env.CLOCK_FILE,process.env.CROSS_MIDNIGHT)
 }
 return result
}
const request=http.request.bind(http)
http.request=(input,options,callback)=>{
 if(process.env.BEFORE_HTTP){fs.writeFileSync(process.env.BEFORE_HTTP,'debit durable, before HTTP');while(true)Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,100)}
 const original=new URL(input)
 const req=request(process.env.RECEIVER+original.pathname+original.search,{...options,headers:{...options.headers,'x-observer-state':process.env.JCV_FINMIND_RESEARCH_STATE}},callback)
 if(process.env.CROSS_ON_SOCKET)req.once('socket',()=>fs.writeFileSync(process.env.CLOCK_FILE,process.env.CROSS_ON_SOCKET))
 return req
}
`)
  server = http.createServer((req, res) => {
    const state = req.headers['x-observer-state'], id = req.headers['x-attempt']
    const rows = readRows(state), debit = rows.find(r => r.type === 'debit' && r.attempt === sha(`test-run\0${id}`))
    invariant.push({ state, id, debit: Boolean(debit) })
    sends.push({ state, id, url: req.url })
    if (mode === 'hold') { held.push(res); return }
    if (mode === 'reset') { req.socket.destroy(); return }
    if (mode === 'redirect') { res.writeHead(302, { location: receiver + '/followed' }); res.end(); return }
    if (mode === 'body402') { res.end('{"status":402}'); return }
    const status = mode === '402' ? 402 : mode === '429' ? 429 : mode === '500' ? 500 : 200
    res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify({ status, data: [] }))
  })
  await new Promise(r => server.listen(0, '127.0.0.1', r)); receiver = `http://127.0.0.1:${server.address().port}`
})
after(async () => { for (const res of held) res.destroy(); server.closeAllConnections(); await new Promise(r => server.close(r)); fs.rmSync(temp, { recursive: true, force: true }) })
function launch(dir, command, input = {}, extra = {}) {
  const env = { PATH: process.env.PATH, TZ: 'UTC', NODE_OPTIONS: `--import=${path.join(temp, 'preload.mjs')}`, JCV_FINMIND_RESEARCH_STATE: dir, CLOCK_FILE: dir + '.clock', RECEIVER: receiver, ...extra }
  const child = spawn(process.execPath, [path.join(project, 'podcast/tools/finmind-research-gate.mjs'), command], { env, cwd: project })
  let stdout = '', stderr = ''
  child.stdout.on('data', c => { stdout += c }); child.stderr.on('data', c => { stderr += c })
  child.stdin.end(JSON.stringify(input))
  const result = new Promise(resolve => child.once('close', code => resolve({ code, stdout, stderr, json: stdout ? JSON.parse(stdout) : null })))
  return { child, result }
}
const cli = async (...args) => launch(...args).result
const request = id => ({ ...entry, runId: 'test-run', attemptId: id, retry: 0, url: 'https://api.finmindtrade.com/api/v4/data?dataset=TaiwanStockPrice&token=SYNTHETIC_SECRET', headers: { Authorization: 'Bearer SYNTHETIC_SECRET', 'x-attempt': id } })
async function setup({ cap = 2, active = true, httpTimeoutMs = 3000, lockTimeoutMs = 2000, entries = [entry], expiry = '2026-10-26T04:00:00Z' } = {}) {
  mode = 'ok'; held = []
  const dir = path.join(temp, crypto.randomUUID()); write(dir + '.clock', ordinary)
  assert.equal((await cli(dir, 'init', { pool: 'synthetic-pool', cap, entries, httpTimeoutMs, lockTimeoutMs, testReceiver: receiver })).code, 0)
  if (active) assert.equal((await cli(dir, 'activate', { operator: 'synthetic', reason: 'test', expiry })).code, 0)
  return dir
}
async function until(fn) { for (let i = 0; i < 300; i++) { if (fn()) return; await wait(10) } assert.fail('observer timed out') }
function count(dir) { return sends.filter(s => s.state === dir).length }
async function blocked(dir, input = request(crypto.randomUUID()), extra = {}) { const r = await cli(dir, 'send', input, extra); assert.equal(r.code, 42, r.stdout + r.stderr); return r }

test('single send debit is observable before receipt at the external server',async()=>{
  const dir=await setup();assert.equal((await cli(dir,'send',request('first'))).code,0)
  assert.equal(count(dir),1)
  assert.equal(invariant.find(r=>r.state===dir).debit,true,'external receiver saw HTTP without a prior debit')
})
test('Sunday maintenance: crossing during durable debit records not_sent, does not spend, pause or reuse identity', async () => {
  const dir = await setup({ cap: 1 })
  write(dir + '.clock', beforeSunday)
  const result = await blocked(dir, request('midnight'), { CROSS_MIDNIGHT: sundayStart })
  assert.equal(result.json.reasonCode, 'FINMIND_MAINTENANCE')
  assert.match(result.json.reason, /維護中/u)
  assert.equal(count(dir), 0)
  const rows = readRows(dir)
  assert.deepEqual(rows.slice(-3).map(r => r.type), ['debit', 'not_sent', 'refusal'])
  assert.equal(rows.at(-2).attempt, rows.at(-3).attempt)
  assert.equal(rows.at(-1).reason, 'FINMIND_MAINTENANCE')
  const status = (await cli(dir, 'status')).json
  assert.equal(status.rollingDebits, 0)
  assert.equal(status.unknown, 0)
  assert.equal(status.state, 'ACTIVE')
  write(dir + '.clock', '2026-10-24T23:00:00Z')
  assert.match((await blocked(dir, request('midnight'))).json.reason, /ATTEMPT_ALREADY_SPENT/)
  assert.equal((await cli(dir, 'send', { ...request('07:00'), retry: 1 })).code, 0)
  assert.equal(count(dir), 1)
  assert.equal((await cli(dir, 'status')).json.rollingDebits, 1)
})
test('Sunday maintenance: window refusal at the gate keeps Saturday debit and existing cap', async () => {
  const dir = await setup({ cap: 2 })
  write(dir + '.clock', beforeSunday)
  assert.equal((await cli(dir, 'send', request('sat'))).code, 0)
  write(dir + '.clock', sundayStart)
  const result = await blocked(dir, { ...request('retry'), retry: 1 })
  assert.equal(result.json.reasonCode, 'FINMIND_MAINTENANCE')
  assert.equal(count(dir), 1)
  assert.equal((await cli(dir, 'status')).json.rollingDebits, 1)
  assert.equal(readRows(dir).filter(r => r.type === 'debit').length, 1)
})
test('last slot: eight real processes contend, exactly one received; all debit before send', async () => {
  const dir = await setup({ cap: 2 })
  assert.equal((await cli(dir, 'send', request('first'))).code, 0)
  const results = await Promise.all(Array.from({ length: 8 }, (_, i) => cli(dir, 'send', request('race' + i))))
  assert.equal(results.filter(r => r.code === 0).length, 1)
  assert.equal(count(dir), 2)
  assert(invariant.filter(r => r.state === dir).every(r => r.debit), 'receiver saw request without prior debit')
  assert.equal(readRows(dir).filter(r => r.type === 'debit').length, 2)
})
test('retry is a new debit; same attempt rejected forever; 500 causes no transparent resend', async () => {
  const dir = await setup(); mode = '500'
  await cli(dir, 'send', request('first')); await blocked(dir, request('first'))
  const second = request('second'); second.retry = 1
  await cli(dir, 'send', second); await blocked(dir)
  assert.equal(count(dir), 2)
  assert.deepEqual(readRows(dir).filter(r => r.type === 'debit').map(r => r.retry), [0, 1])
})
test('redirect never sends follow-up', async () => {
  const dir = await setup(); mode = 'redirect'; await blocked(dir)
  assert.equal(count(dir), 1); assert(!sends.some(s => s.state === dir && s.url === '/followed'))
})
test('402 barrier: waiter sends zero before pause fsync and is denied after commit', async () => {
  const dir = await setup(), barrier = path.join(temp, 'pause-barrier'); mode = 'hold'
  const a = launch(dir, 'send', request('A'), { PAUSE_BARRIER: barrier })
  await until(() => count(dir) === 1)
  const b = launch(dir, 'send', request('B')); await wait(80); assert.equal(count(dir), 1)
  held[0].writeHead(402); held[0].end('{"status":402}')
  await until(() => fs.existsSync(barrier)); await wait(120)
  assert.equal(count(dir), 1, 'waiter sent while pause commit blocked')
  write(barrier + '.release', 'continue')
  assert.equal((await a.result).code, 42); assert.equal((await b.result).code, 42)
  assert.equal(count(dir), 1)
})
for (const classification of ['429', 'body402']) test(`${classification}: durable pause, operator required, no grant reset`, async () => {
  const dir = await setup(); mode = classification; await blocked(dir, request('A')); await blocked(dir, request('B'))
  assert.equal(count(dir), 1)
  assert.notEqual((await cli(dir, 'resume', { reason: 'missing operator' })).code, 0)
  assert.equal((await cli(dir, 'resume', { operator: 'test', reason: 'checked' })).code, 0)
  mode = 'ok'; await blocked(dir, request('A')); assert.equal((await cli(dir, 'send', request('C'))).code, 0)
  await blocked(dir); assert.equal(count(dir), 2)
})
test('SIGKILL after durable debit/send: next process records unknown, does not resend, even after 60min', async () => {
  const dir = await setup(); mode = 'hold'
  const a = launch(dir, 'send', request('killed')); await until(() => count(dir) === 1)
  a.child.kill('SIGKILL'); await a.result; held[0].destroy(); mode = 'ok'
  await blocked(dir, request('killed')); await blocked(dir, request('new'))
  write(dir + '.clock', '2026-10-19T06:00:00Z'); await blocked(dir, request('later'))
  assert.equal(count(dir), 1); assert.equal(readRows(dir).filter(r => r.type === 'unknown').length, 1)
})
for (const failure of ['reset', 'hold']) test(`${failure}: unknown+pause, no automatic retry`, async () => {
  const dir = await setup({ httpTimeoutMs: 100 }); mode = failure
  await blocked(dir); await blocked(dir); assert.equal(count(dir), 1)
  assert.equal(readRows(dir).filter(r => r.type === 'unknown').length, 1)
  for (const res of held) res.destroy()
})
test('debit fsync failure prevents send; restart remains fail closed', async () => {
  const dir = await setup(); await blocked(dir, request('fsync'), { FAIL_DEBIT_FSYNC: '1' }); await blocked(dir)
  assert.equal(count(dir), 0)
})
test('lock wait has finite timeout and does not bypass flock', async () => {
  const dir = await setup({ lockTimeoutMs: 100 }); mode = 'hold'
  const a = launch(dir, 'send', request('held')); await until(() => count(dir) === 1)
  await blocked(dir, request('waiter')); assert.equal(count(dir), 1)
  held[0].end('{"status":200}'); assert.equal((await a.result).code, 0)
})
for (const corrupt of ['ledger-missing', 'half-line', 'bad-json', 'config-missing', 'config-bad', 'config-drift', 'lock-missing', 'lock-replaced', 'ledger-replaced', 'clock-rollback', 'expired', 'unactivated']) test(`${corrupt}: observer receives zero`, async () => {
  const dir = await setup({ active: corrupt !== 'unactivated' })
  if (corrupt === 'ledger-missing') fs.unlinkSync(path.join(dir, 'ledger.jsonl'))
  if (corrupt === 'half-line') fs.appendFileSync(path.join(dir, 'ledger.jsonl'), '{')
  if (corrupt === 'bad-json') fs.appendFileSync(path.join(dir, 'ledger.jsonl'), '{}\n')
  if (corrupt === 'config-missing') fs.unlinkSync(path.join(dir, 'config.json'))
  if (corrupt === 'config-bad') fs.writeFileSync(path.join(dir, 'config.json'), '{')
  if (corrupt === 'config-drift') { const file = path.join(dir, 'config.json'), c = JSON.parse(fs.readFileSync(file)); c.cap = 3; fs.writeFileSync(file, JSON.stringify(c)) }
  if (corrupt === 'lock-missing') fs.unlinkSync(path.join(dir, 'lock'))
  if (corrupt === 'lock-replaced' || corrupt === 'ledger-replaced') { const file = path.join(dir, corrupt === 'lock-replaced' ? 'lock' : 'ledger.jsonl'); fs.renameSync(file, file + '.old'); fs.copyFileSync(file + '.old', file) }
  if (corrupt === 'clock-rollback') write(dir + '.clock', '2026-10-19T03:59:59Z')
  if (corrupt === 'expired') write(dir + '.clock', '2026-10-26T04:00:00Z')
  await blocked(dir); assert.equal(count(dir), 0)
})
test('recording weekdays and registry union, bad/missing registry all receive zero', async () => {
  const file = path.join(project, 'podcast/episode-registry.json'), original = fs.readFileSync(file)
  for (const clock of ['2026-10-21T04:00:00Z', '2026-10-23T04:00:00Z', '2026-10-20T04:00:00Z']) {
    const dir = await setup(); write(dir + '.clock', clock); await blocked(dir); assert.equal(count(dir), 0)
  }
  for (const value of ['{', null]) {
    const dir = await setup(); if (value === null) fs.unlinkSync(file); else write(file, value)
    await blocked(dir); assert.equal(count(dir), 0); write(file, original)
  }
})
test('rolling window expires at exactly 60min, earlier millisecond remains charged', async () => {
  const dir = await setup({ cap: 1 }); await cli(dir, 'send', request('first'))
  write(dir + '.clock', '2026-10-19T04:59:59.999Z'); await blocked(dir, request('too-early'))
  write(dir + '.clock', '2026-10-19T05:00:00Z'); assert.equal((await cli(dir, 'send', request('boundary'))).code, 0)
  assert.equal(count(dir), 2)
})
test('ledger contains no token, token URL or free-form operator/descriptor text', async () => {
  const dir = await setup(); const input = request('secrets'); input.descriptor = 'SYNTHETIC_SECRET'
  assert.equal((await cli(dir, 'send', input)).code, 0)
  await cli(dir, 'pause', { operator: 'SYNTHETIC_SECRET', reason: 'https://user:SYNTHETIC_SECRET@api.finmindtrade.com/path?token=SYNTHETIC_SECRET' })
  const raw = fs.readFileSync(path.join(dir, 'ledger.jsonl'), 'utf8')
  assert(!raw.includes('SYNTHETIC_SECRET')); assert(!raw.includes('?token=')); assert(!raw.includes('Bearer'))
})

test('kill after debit fsync but before HTTP: zero received; restart records unknown and refuses', async () => {
  const dir=await setup(), marker=path.join(temp,'before-http')
  const a=launch(dir,'send',request('before-http'),{BEFORE_HTTP:marker})
  await until(()=>fs.existsSync(marker)); assert.equal(count(dir),0)
  assert.equal(readRows(dir).filter(r=>r.type==='debit').length,1)
  a.child.kill('SIGKILL');await a.result
  await blocked(dir,request('before-http'));await blocked(dir,request('other'))
  assert.equal(count(dir),0);assert.equal(readRows(dir).filter(r=>r.type==='unknown').length,1)
})
test('queued request rechecks recording day after lock grant',async()=>{
  const dir=await setup();mode='hold'
  const a=launch(dir,'send',request('A'));await until(()=>count(dir)===1)
  const b=launch(dir,'send',request('B'));await wait(70)
  write(dir+'.clock','2026-10-20T16:00:00Z')
  held[0].end('{"status":200}');assert.equal((await a.result).code,0)
  assert.equal((await b.result).code,42);assert.equal(count(dir),1)
})
test('reboot requires operator resume and does not reset debits or activation',async()=>{
  const dir=await setup({cap:1});await cli(dir,'send',request('old'))
  const env={FAKE_BOOT:'synthetic-new-boot'}
  await blocked(dir,request('boot'),env)
  assert.equal((await cli(dir,'resume',{operator:'test',reason:'reviewed reboot'},env)).code,0)
  await blocked(dir,request('old'),env);await blocked(dir,request('new'),env)
  assert.equal(count(dir),1)
})
test('forward clock discontinuity cannot clear rolling cap',async()=>{
  const dir=await setup({cap:1});await cli(dir,'send',request('first'))
  write(dir+'.clock','2026-10-19T06:00:00Z');await blocked(dir,request('jump'),{MONO_LAG_MS:'7200000'})
  assert.equal(count(dir),1)
})

test('clock status checkpoints cannot ratchet a cumulative clock offset',async()=>{
  const dir=await setup({cap:1});await cli(dir,'send',request('first'))
  write(dir+'.clock','2026-10-19T04:00:04Z');assert.equal((await cli(dir,'status',{}, {MONO_LAG_MS:'4000'})).code,0)
  write(dir+'.clock','2026-10-19T04:00:08Z');await blocked(dir,request('ratchet'),{MONO_LAG_MS:'8000'})
  assert.equal(count(dir),1)
})
test('approved source changed on disk cannot be asserted with stale source SHA',async()=>{
  const dir=await setup(),original=fs.readFileSync(entry.sourcePath)
  write(entry.sourcePath,'changed-source')
  await blocked(dir);assert.equal(count(dir),0)
  write(entry.sourcePath,original)
})
test('custom state cannot select a public upstream',async()=>{
  const dir=path.join(temp,crypto.randomUUID());write(dir+'.clock',ordinary)
  assert.notEqual((await cli(dir,'init',{pool:'synthetic',entries:[entry],testReceiver:'https://api.finmindtrade.com'})).code,0)
  await blocked(dir);assert.equal(count(dir),0)
})

const oldExpiry = Date.parse('2026-10-26T04:00:00Z'), newExpiry = '2026-11-02T04:00:00Z'
const renewal = (extra = {}) => ({ operator: 'synthetic', reason: 'SYNTHETIC_RENEW_REASON', approval: 'consensus.md:R18', expiry: newExpiry, ...extra })
const renewRows = dir => readRows(dir).filter(r => r.type === 'renew')
test('renew: ACTIVE trial moves expiry once by at most 7 days; config, cap and entries unchanged', async () => {
  const dir = await setup(), config = fs.readFileSync(path.join(dir, 'config.json'))
  const r = await cli(dir, 'renew', renewal()); assert.equal(r.code, 0, r.stdout + r.stderr)
  assert.equal(r.json.state, 'ACTIVE'); assert.equal(r.json.expiry, Date.parse(newExpiry)); assert.equal(r.json.cap, 2)
  assert.deepEqual(fs.readFileSync(path.join(dir, 'config.json')), config)
  const [row] = renewRows(dir)
  assert.equal(row.previousExpiry, oldExpiry); assert.equal(row.approval, 'consensus.md:R18'); assert.equal(row.configDigest, sha(config.toString().trim()))
  assert(!fs.readFileSync(path.join(dir, 'ledger.jsonl'), 'utf8').includes('SYNTHETIC_RENEW_REASON'))
  write(dir + '.clock', '2026-10-27T04:00:00Z'); assert.equal((await cli(dir, 'send', request('after-old-expiry'))).code, 0)
  write(dir + '.clock', newExpiry); await blocked(dir, request('after-new-expiry'))
  assert.equal(count(dir), 1)
})
for (const [name, input, prepare] of [
  ['missing approval', renewal({ approval: undefined })],
  ['activation approval reused', renewal({ approval: 'consensus.md:R13:B_trial' })],
  ['unknown approval', renewal({ approval: 'consensus.md:R19' })],
  ['missing operator', renewal({ operator: undefined })],
  ['same expiry', renewal({ expiry: '2026-10-26T04:00:00Z' })],
  ['shrink', renewal({ expiry: '2026-10-25T04:00:00Z' })],
  ['over 7 days', renewal({ expiry: '2026-11-02T04:00:00.001Z' })],
  ['bad expiry', renewal({ expiry: 'not-a-date' })],
  ['expired', renewal(), dir => write(dir + '.clock', '2026-10-26T04:00:00Z')],
  ['unactivated', renewal(), null],
  ['paused', renewal(), dir => cli(dir, 'pause', { operator: 'synthetic', reason: 'test' })],
  ['reboot review', renewal(), () => ({ FAKE_BOOT: 'synthetic-new-boot' })],
  ['second renew under same ruling', renewal({ expiry: '2026-11-03T04:00:00Z' }), dir => cli(dir, 'renew', renewal())],
]) test(`renew refused: ${name}`, async () => {
  const dir = await setup({ active: prepare !== null })
  const env = (await prepare?.(dir))?.FAKE_BOOT ? { FAKE_BOOT: 'synthetic-new-boot' } : {}
  const before = renewRows(dir).length, r = await cli(dir, 'renew', input, env)
  assert.equal(r.code, 42, r.stdout + r.stderr); assert.equal(r.json.ok, false)
  assert.equal(renewRows(dir).length, before)
})
for (const [name, forged] of [
  ['beyond 7 days', config => ({ expiry: oldExpiry + 8 * 24 * 3600000, configDigest: sha(config) })],
  ['other config digest', () => ({ expiry: Date.parse(newExpiry), configDigest: sha('other-config') })],
  ['stale previous expiry', config => ({ previousExpiry: oldExpiry - 1, expiry: Date.parse(newExpiry), configDigest: sha(config) })],
]) test(`forged renew row (${name}) fails closed despite a valid hash chain`, async () => {
  const dir = await setup(), rows = readRows(dir), last = rows.at(-1)
  const config = fs.readFileSync(path.join(dir, 'config.json'), 'utf8').trim()
  const r = { seq: rows.length, previous: last.sha256, at: last.at, monotonic: last.monotonic, boot: last.boot, time: last.time,
    type: 'renew', approval: 'consensus.md:R18', previousExpiry: oldExpiry, operatorDigest: sha('forger'), reasonDigest: sha('forged'),
    reasonClass: 'RENEWAL_APPROVAL', ...forged(config) }
  fs.appendFileSync(path.join(dir, 'ledger.jsonl'), `${JSON.stringify({ ...r, sha256: sha(JSON.stringify(r)) })}\n`)
  await blocked(dir); assert.equal(count(dir), 0)
})

test('R1 B2: socket queue crosses midnight before any research HTTP bytes', async () => {
  const dir = await setup({ cap: 1 })
  write(dir + '.clock', beforeSunday)
  const result = await cli(dir, 'send', request('queued'), { CROSS_ON_SOCKET: sundayStart })
  assert.equal(count(dir), 0, 'wire sends before cancellation')
  assert.equal(result.json.reasonCode, 'FINMIND_MAINTENANCE')
  assert.deepEqual(readRows(dir).slice(-3).map(r => r.type), ['debit', 'not_sent', 'refusal'])
  write(dir + '.clock', '2026-10-24T22:59:59.999Z')
  assert.match((await blocked(dir)).json.reason, /維護中/u)
  assert.equal(count(dir), 0)
  write(dir + '.clock', '2026-10-24T23:00:00.000Z')
  assert.equal((await cli(dir, 'send', request('after'))).code, 0)
  assert.equal(count(dir), 1)
})

test('R1 M1: expiry at midnight after debit preserves refusal without charge or pause', async () => {
  const dir = await setup({ expiry: sundayStart })
  write(dir + '.clock', beforeSunday)
  const result = await blocked(dir, request('expired'), { CROSS_MIDNIGHT: sundayStart })
  assert.match(result.json.reason, /ACTIVATION_EXPIRED_OR_MISSING/u)
  assert.equal(count(dir), 0)
  const status = (await cli(dir, 'status')).json
  assert.deepEqual([status.state, status.rollingDebits, status.unknown], ['EXPIRED', 0, 0])
  assert.deepEqual(readRows(dir).filter(r => ['not_sent', 'unknown'].includes(r.type)).map(r => r.type), ['not_sent'])
  assert.match((await blocked(dir, request('expired'))).json.reason, /ATTEMPT_ALREADY_SPENT/u)
})
