// 真實 fetchOfficial → fetchViaOfficialRelay → raw/cache 消費路徑。
// 外部 HTTP/SSH 故障注入；不是實際行情、網路可用性或自然排程驗收。
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { spawnSync } from 'node:child_process'

function replay(t, mode, { attempt, failure } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'official-consumer-replay-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  fs.mkdirSync(path.join(root, 'tools/lib'), { recursive: true })
  fs.mkdirSync(path.join(root, 'data'), { recursive: true })
  for (const name of ['market-fetch.mjs', 'tpex-corporate-actions.mjs', 'calendar-date.mjs', 'official-vm-transport.mjs', 'postclose-step-result.mjs', 'strict-number.mjs', 'sha256.mjs']) fs.copyFileSync(path.join(import.meta.dirname, 'lib', name), path.join(root, 'tools/lib', name))
  fs.copyFileSync(path.join(import.meta.dirname, '../data/official-empty-means-zero-fields.json'), path.join(root, 'data/official-empty-means-zero-fields.json'))
  const script = `
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import cp from 'node:child_process';
import {syncBuiltinESMExports} from 'node:module';
import {promisify} from 'node:util';
let direct=0, relay=0;
const url='https://www.tpex.org.tw/openapi/v1/mopsfin_t187ap03_O';
const data=[{fixture:'transport-only',CompanyCode:'8086'}];
const server=http.createServer((req,res)=>{ res.writeHead(200,{'Content-Type':'application/json'}); res.write('[{"partial":'); });
const failure=${JSON.stringify(failure)};
if (!failure) await new Promise(r=>server.listen(0,'127.0.0.1',r));
const actualFetch=globalThis.fetch;
globalThis.fetch=async()=>{
 direct++;
 if (failure==='TIMEOUT') throw new DOMException('fixture','TimeoutError');
 if (failure==='HTTP_5XX') return new Response('',{status:503});
 if (${JSON.stringify(mode)}!=='success' && direct>1) return new Response(JSON.stringify(data));
 return actualFetch('http://127.0.0.1:'+server.address().port,{signal:AbortSignal.timeout(100)});
};
cp.execFile=(file,args,options,callback)=>{
  relay++; assert.equal(file,'/usr/bin/ssh'); assert.ok(args.includes('BatchMode=yes')); assert.ok(args.includes('jcv-dev'));
  assert.ok(!args.some(a=>a.includes('StrictHostKeyChecking=no')));
  if (${JSON.stringify(mode)}==='unavailable') return callback(new Error('Permission denied (publickey)'), '', '');
  callback(null, JSON.stringify({url,body:JSON.stringify(data),fetched_at:'2026-09-11T07:30:00Z'}),'');
};
cp.execFile[promisify.custom]=(file,args,options)=>new Promise((resolve,reject)=>cp.execFile(file,args,options,(err,stdout,stderr)=>err?reject(err):resolve({stdout,stderr})));
syncBuiltinESMExports();
const {fetchOfficial,sha256}=await import('./tools/lib/market-fetch.mjs');
try {
 const result=await fetchOfficial(url,'integration_master',{forceRefresh:true});
 assert.deepEqual(result.json,data); assert.equal(relay,${mode === 'disabled' ? 0 : 1});
 assert.equal(result.transport.transport,${JSON.stringify(mode === 'success' ? 'ssh:jcv-dev' : 'direct')});
 const bytes=fs.readFileSync('data/raw/'+result.raw_sha256+'.json');
 assert.equal(sha256(bytes),result.raw_sha256); assert.deepEqual(JSON.parse(bytes),data);
 assert.deepEqual(JSON.parse(fs.readFileSync('.cache/official/integration_master.json')),data);
 if (${JSON.stringify(mode)}==='success') {
   assert.equal(direct,failure?0:1);
   await fetchOfficial(url,'integration_next',{forceRefresh:true});
   assert.equal(direct,failure?0:1); assert.equal(relay,2);
 } else { assert.equal(direct,2); }
 console.log('CONSUMER_REPLAY_PASS '+${JSON.stringify(mode)});
} finally {
 if (failure) console.log({direct,relay});
 if (server.listening) {server.closeAllConnections(); await new Promise(r=>server.close(r));}
}
`
  fs.writeFileSync(path.join(root, 'replay.mjs'), script)
  const env = { ...process.env, PODCAST_OFFICIAL_TRANSPORT: 'direct', PODCAST_OFFICIAL_RELAY_SSH: '1' }
  if (attempt) env.JCV_POSTCLOSE_ATTEMPT = String(attempt)
  // JP-24: 'disabled' is the default off the relay host: no opt-in, never SSH.
  if (mode === 'disabled') delete env.PODCAST_OFFICIAL_RELAY_SSH
  return spawnSync(process.execPath, [path.join(root, 'replay.mjs')], { cwd: root, encoding: 'utf8', timeout: 20000, env })
}
test('真串接：HTTP200半截 body timeout → SSH同官方URL成功 → cache/raw SHA完整；下一支直接重用成功transport', t => {
  const child = replay(t, 'success')
  assert.equal(child.status, 0, child.stdout + child.stderr)
  assert.match(child.stdout, /CONSUMER_REPLAY_PASS success/)
})
test('反證：SSH auth不可用不繞hostkey，回到direct有界重試；所有檔案在隔離root', t => {
  const child = replay(t, 'unavailable')
  assert.equal(child.status, 0, child.stdout + child.stderr)
  assert.match(child.stdout, /CONSUMER_REPLAY_PASS unavailable/)
})
test('JP-24 反證：未明示開 SSH 備援時完全不啟動 ssh，只走 direct 有界重試', t => {
  const child = replay(t, 'disabled')
  assert.equal(child.status, 0, child.stdout + child.stderr)
  assert.match(child.stdout, /CONSUMER_REPLAY_PASS disabled/)
})

// Like collect_postclose, start a fresh collector for every supervisor attempt.
for (const failure of ['TIMEOUT', 'HTTP_5XX']) {
  test(`JP-72 ${failure}：啟用備援後第二次改走 relay，保留 raw、cache 與成功路徑`, t => {
    const first = replay(t, 'success', { attempt: 1, failure })
    assert.equal(first.status, 1, first.stdout + first.stderr)
    assert.match(first.stderr, new RegExp('POSTCLOSE_FAILURE ' + failure))
    assert.match(first.stdout, /direct: 1, relay: 0/)
    const second = replay(t, 'success', { attempt: 2, failure })
    assert.equal(second.status, 0, second.stdout + second.stderr)
    assert.match(second.stdout, /CONSUMER_REPLAY_PASS success/)
  })
}

test('JP-72 未啟用 SSH 備援時，三次都只直連一次', t => {
  for (const attempt of [1, 2, 3]) {
    const child = replay(t, 'disabled', { attempt, failure: 'HTTP_5XX' })
    assert.equal(child.status, 1, child.stdout + child.stderr)
    assert.match(child.stderr, /POSTCLOSE_FAILURE HTTP_5XX/)
    assert.match(child.stdout, /direct: 1, relay: 0/)
  }
})

test('JP-72 SSH 無法驗證時仍回到直連，第三次不再優先走 relay', t => {
  const second = replay(t, 'unavailable', { attempt: 2, failure: 'HTTP_5XX' })
  assert.equal(second.status, 1, second.stdout + second.stderr)
  assert.match(second.stdout, /direct: 1, relay: 1/)
  assert.match(second.stderr, /POSTCLOSE_FAILURE HTTP_5XX/)
  const third = replay(t, 'success', { attempt: 3, failure: 'HTTP_5XX' })
  assert.equal(third.status, 1, third.stdout + third.stderr)
  assert.match(third.stdout, /direct: 1, relay: 0/)
})
