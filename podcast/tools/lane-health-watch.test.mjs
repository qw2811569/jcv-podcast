import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
const modulePath = './lib/lane-health-watch.mjs'
const names = ['postclose','release','mainline-deadline','biaotai-preview','recording-preflight']
function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lane-health-')); t.after(()=>fs.rmSync(root,{recursive:true,force:true}))
  const write = (rel, value) => { const p=path.join(root,rel);fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,JSON.stringify(value)) }
  write('episode-registry.json',{active_episode:'ep64',episodes:{ep64:{air_date:'2026-10-16',status:'in_production'}}})
  const receipt = (lane, n, exit) => write(`data/vm-runtime/${lane}/${n}.json`, {lane, status:exit?'COMMAND_FAILED':'COMMAND_COMPLETED',exit_code:exit,started_at:`2026-10-16T07:0${n}:00Z`,finished_at:`2026-10-16T07:0${n}:30Z`})
  return {root,write,receipt}
}
test('bug6: all remaining runtime lanes alert on two failed commands; dedup, bounded retries, recovery resets',async t=>{
  const {watchLaneHealth}=await import(modulePath);const f=fixture(t);let calls=[]
  const notify=async event=>{calls.push(event);return {outcome:'failed',error:'TIMEOUT'}}
  for(const lane of names){f.receipt(lane,1,2);f.receipt(lane,2,2)}
  const run=minutes=>watchLaneHealth({podcastDir:f.root,maxAlerts:20,now:new Date(`2026-10-16T07:${minutes}:00Z`),notify})
  await run('10');assert.equal(calls.length,names.length);assert.ok(calls.every(e=>e.body.includes('連續')&&e.body.includes('exit 2')))
  await run('11');assert.equal(calls.length,names.length)
  await run('15');await run('20');await run('30');assert.equal(calls.length,3*names.length,'three attempts per incident only')
  for(const lane of names) f.receipt(lane,3,0)
  await run('31');for(const lane of names){f.receipt(lane,4,2);f.receipt(lane,5,2)}
  await run('35');assert.equal(calls.length,4*names.length,'fresh failures after recovery can alert again')
})
test('bug6: accepted transport dedupes, deadlines fire even with exit zero; malformed/missing output is not ready',async t=>{
 const {watchLaneHealth}=await import(modulePath); const f=fixture(t);const calls=[]
 const notify=async e=>{calls.push(e);return {outcome:'sent',semantics:'transport_accepted_not_read'}}
 for(const lane of names)f.receipt(lane,1,0)
 await watchLaneHealth({podcastDir:f.root,maxAlerts:20,now:new Date('2026-10-16T10:40:00Z'),notify})
 assert.ok(calls.some(e=>e.body.includes('研究原料')));assert.ok(calls.some(e=>e.body.includes('可錄')))
 const count=calls.length;await watchLaneHealth({podcastDir:f.root,maxAlerts:20,now:new Date('2026-10-16T10:50:00Z'),notify});assert.equal(calls.length,count)
})
test('bug6: systemd hooks consume command exits for all remaining lanes and independent timer covers no execution',()=>{
 const service=fs.readFileSync(path.resolve(import.meta.dirname,'../../deploy/systemd-user-formal/jcv-podcast@.service'),'utf8')
 assert.match(service,/ExecStopPost=.*lane-health-watch.mjs --lane %i/)
 assert.match(fs.readFileSync(path.resolve(import.meta.dirname,'../../deploy/systemd-user-formal/jcv-podcast-lane-health.timer'),'utf8'),/OnUnitActiveSec=5min/)
})

test('bug6: missing receipts cannot masquerade as recovery and reset accepted dedup',async t=>{
 const {watchLaneHealth}=await import(modulePath);const f=fixture(t);let calls=0
 const run=()=>watchLaneHealth({podcastDir:f.root,now:new Date('2026-10-16T07:20:00Z'),notify:async()=>{calls++;return {outcome:'sent'}}})
 f.receipt('release',1,2);f.receipt('release',2,2);await run();assert.equal(calls,1)
 fs.rmSync(path.join(f.root,'data/vm-runtime/release'),{recursive:true});await run()
 f.receipt('release',1,2);f.receipt('release',2,2);await run();assert.equal(calls,1,'absence is not successful recovery')
})

test('bug6: real child command failures flow through existing runtime receipts into watchdog',async t=>{
 const {runTemporaryLane}=await import('./run-temporary-vm-lane.mjs')
 const {watchLaneHealth}=await import(modulePath)
 const {createHash}=await import('node:crypto')
 const repo=fs.mkdtempSync(path.join(os.tmpdir(),'health-real-runtime-'));t.after(()=>fs.rmSync(repo,{recursive:true,force:true}))
 const root=path.join(repo,'podcast');fs.mkdirSync(path.join(root,'tools'),{recursive:true});fs.mkdirSync(path.join(repo,'deploy'))
 const now=new Date();const day=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).format(now)
 const config=JSON.stringify({mode:'temporary-development-vm',temporaryRuntimeDate:day,enabledLanes:['release']})
 const source='#!/bin/bash\nexit 2\n';const hash=s=>createHash('sha256').update(s).digest('hex')
 fs.writeFileSync(path.join(repo,'.podcast-local.json'),config)
 fs.writeFileSync(path.join(root,'tools/podcast-release-trigger.sh'),source)
 fs.writeFileSync(path.join(repo,'deploy/vm-runtime-manifest.json'),JSON.stringify({schema:'podcast-vm-runtime/v1',configuration_sha256:hash(config),files:[{path:'podcast/tools/podcast-release-trigger.sh',sha256:hash(source)}]}))
 const calls=[];const check=()=>watchLaneHealth({podcastDir:root,now:new Date(),notify:async e=>{calls.push(e);return {outcome:'sent'}}})
 assert.equal((await runTemporaryLane({podcastDir:root,lane:'release',now})).exit_code,2);await check();assert.equal(calls.length,0)
 assert.equal((await runTemporaryLane({podcastDir:root,lane:'release',now})).exit_code,2);await check();assert.equal(calls.length,1)
 assert.match(calls[0].body,/release 連續失敗 2 次（exit 2）/)
})

test('bug6: handoff READY receipt without research brief cannot silence missing-output deadline',async t=>{
 const {watchLaneHealth}=await import(modulePath);const f=fixture(t);const calls=[]
 f.write('.tmp/post-close/cowork-handoff-latest.json',{episode:'ep64',status:'RESEARCH_INPUT_READY'})
 await watchLaneHealth({podcastDir:f.root,now:new Date('2026-10-16T08:40:00Z'),notify:async e=>{calls.push(e);return {outcome:'sent'}}})
 assert.ok(calls.some(e=>e.body.includes('研究原料')))
})

test('review R1: reported business exit4 is not a command crash on cards/mainline lanes',async t=>{
 const {watchLaneHealth}=await import(modulePath);const f=fixture(t);const calls=[]
 for(const lane of ['mainline-deadline']){f.receipt(lane,1,4);f.receipt(lane,2,4)}
 await watchLaneHealth({podcastDir:f.root,now:new Date('2026-10-16T07:20:00Z'),notify:async e=>{calls.push(e);return {outcome:'sent'}}})
 assert.equal(calls.length,0)
})
test('review R1: one startup/terminal failure stays one execution; stale success cannot hide current invocation',async t=>{
 const {observeServiceResult,runtimeHistory}=await import(modulePath);const f=fixture(t)
 for(const status of ['START_FAILED','TERMINAL_RECEIPT_FAILED']){
  const lane='release';const begin={invocation:'current',started_at:'2026-10-16T07:10:00Z',log_offset:0}
  const latest={lane,status,exit_code:2,finished_at:'2026-10-16T07:11:00Z'}
  f.write('data/vm-runtime/release/latest.json',latest)
  const observed=observeServiceResult({podcastDir:f.root,lane,begin,latest,env:{INVOCATION_ID:'current',SERVICE_RESULT:'exit-code',EXIT_CODE:'exited',EXIT_STATUS:'2'},now:new Date('2026-10-16T07:11:01Z')})
  assert.equal(observed.status,status)
  assert.equal(runtimeHistory(f.root,lane,'2026-10-16').length,1)
 }
 const begin={invocation:'next',started_at:'2026-10-16T07:20:00Z',log_offset:0}
 const stale={lane:'release',status:'COMMAND_COMPLETED',exit_code:0,started_at:'2026-10-16T07:00:00Z',finished_at:'2026-10-16T07:01:00Z'}
 const result=observeServiceResult({podcastDir:f.root,lane:'release',begin,latest:stale,env:{INVOCATION_ID:'next',SERVICE_RESULT:'exit-code',EXIT_CODE:'exited',EXIT_STATUS:'127'},now:new Date('2026-10-16T07:21:00Z')})
 assert.equal(result.status,'SERVICE_FAILED');assert.equal(result.exit_code,127)
})
test('review R1: safe current diagnostic becomes plain-language cause; arbitrary stderr never enters Telegram',async t=>{
 const {watchLaneHealth}=await import(modulePath);const f=fixture(t);const calls=[]
 for(const n of [1,2])f.write(`data/vm-runtime/biaotai-preview/${n}.json`,{lane:'biaotai-preview',status:'COMMAND_FAILED',exit_code:3,started_at:`2026-10-16T07:0${n}:00Z`,finished_at:`2026-10-16T07:0${n}:30Z`,diagnostic:'SOURCE_DATE_CHECK_FAILED'})
 await watchLaneHealth({podcastDir:f.root,now:new Date('2026-10-16T07:20:00Z'),notify:async e=>{calls.push(e);return {outcome:'sent'}}})
 assert.match(calls[0].body,/證交所|櫃買/);assert.match(calls[0].body,/日期/)
})
test('review R1: observer hook failure cannot turn successful lane into failed unit; invocation begins before producer',()=>{
 const service=fs.readFileSync(path.resolve(import.meta.dirname,'../../deploy/systemd-user-formal/jcv-podcast@.service'),'utf8')
 assert.match(service,/^ExecStopPost=-\S+\/node .*lane-health-watch.mjs --lane %i$/m)
 assert.match(service,/^ExecStartPre=-\S+\/node .*lane-health-watch.mjs --begin %i$/m)
})

async function healthCliFixture(t) {
 const {createHash}=await import('node:crypto')
 const repo=fs.mkdtempSync(path.join(os.tmpdir(),'health-invocation-cli-'));t.after(()=>fs.rmSync(repo,{recursive:true,force:true}))
 const root=path.join(repo,'podcast');const copied=new Set()
 function copy(relative){
  if(copied.has(relative))return;copied.add(relative)
  const original=path.resolve(import.meta.dirname,relative);const text=fs.readFileSync(original,'utf8');const dest=path.join(root,'tools',relative)
  fs.mkdirSync(path.dirname(dest),{recursive:true});fs.writeFileSync(dest,text)
  for(const match of text.matchAll(/(?:from\s*|import\s*)['"]([.][^'"]+\.(?:mjs|json))['"]/g))copy(path.join(path.dirname(relative),match[1]))
 }
 copy('lane-health-watch.mjs')
 fs.writeFileSync(path.join(root,'tools/podcast-release-trigger.sh'),'#!/bin/bash\nexit 2\n')
 const hash=bytes=>createHash('sha256').update(bytes).digest('hex')
 const config=JSON.stringify({mode:'production-vm',writerHost:os.hostname().split('.')[0],enabledLanes:['release','postclose']})
 fs.writeFileSync(path.join(repo,'.podcast-local.json'),config);fs.mkdirSync(path.join(repo,'deploy'))
 const files=[...copied,'podcast-release-trigger.sh'].map(rel=>({path:`podcast/tools/${rel}`,sha256:hash(fs.readFileSync(path.join(root,'tools',rel)))}))
 const manifest=JSON.stringify({schema:'podcast-vm-runtime/v1',files});fs.writeFileSync(path.join(repo,'deploy/vm-runtime-manifest.json'),manifest)
 const env={...process.env,PODCAST_VM_CONFIG_SHA256:hash(config),PODCAST_VM_MANIFEST_SHA256:hash(manifest),PODCAST_DISABLE_TELEGRAM_ALERT:'1',PODCAST_DISABLE_DESKTOP_ALERT:'1'}
 return { root, env }
}

test('review R1: real begin/end CLI binds current invocation, dedupes runtime terminal, and catches failure before first receipt',async t=>{
 const {spawnSync}=await import('node:child_process')
 const {runTemporaryLane}=await import('./run-temporary-vm-lane.mjs');const {runtimeHistory}=await import(modulePath)
 const {root,env}=await healthCliFixture(t)
 const cli=(flag,invocation,extra={})=>spawnSync(process.execPath,[path.join(root,'tools/lane-health-watch.mjs'),flag,'release'],{env:{...env,INVOCATION_ID:invocation,...extra},encoding:'utf8'})
 assert.equal(cli('--begin','one').status,0)
 const result=await runTemporaryLane({podcastDir:root,lane:'release',expectedMode:'production-vm',env});assert.equal(result.exit_code,2)
 assert.equal(cli('--lane','one',{SERVICE_RESULT:'exit-code',EXIT_CODE:'exited',EXIT_STATUS:'2'}).status,0)
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())
 assert.equal(runtimeHistory(root,'release',today).length,1,'runtime receipt and observation belong to one actual invocation')
 assert.equal(cli('--begin','two').status,0)
 // No runtime call: emulate process failing before its first RUNNING/startup receipt write.
 assert.equal(cli('--lane','two',{SERVICE_RESULT:'exit-code',EXIT_CODE:'exited',EXIT_STATUS:'127'}).status,0)
 const rows=runtimeHistory(root,'release',today);assert.equal(rows.length,2);assert.equal(rows.at(-1).status,'SERVICE_FAILED');assert.equal(rows.at(-1).exit_code,127)
 const bad=cli('--begin','three',{PODCAST_VM_CONFIG_SHA256:'f'.repeat(64)});assert.equal(bad.status,1,'new hook still fails closed on source/config pins')
})

test('review R1: cause comes only from current invocation stdout and stores enum, not secrets',async t=>{
 const {beginLaneObservation,observeServiceResult}=await import(modulePath);const f=fixture(t)
 f.write('data/vm-runtime/logs/placeholder.json',{})
 const log=path.join(f.root,'data/vm-runtime/logs/biaotai-preview.out.log');fs.writeFileSync(log,JSON.stringify({status:'AUTHOR_TRANSACTION_BLOCKED',error:'OLD_SECRET'})+'\n')
 const env={INVOCATION_ID:'diagnostic',SERVICE_RESULT:'exit-code',EXIT_CODE:'exited',EXIT_STATUS:'3'}
 const begin=beginLaneObservation({podcastDir:f.root,lane:'biaotai-preview',env,now:new Date('2026-10-16T07:10:00Z')})
 const latest={lane:'biaotai-preview',status:'COMMAND_FAILED',exit_code:3,started_at:'2026-10-16T07:10:01Z',finished_at:'2026-10-16T07:11:00Z'}
 const before=observeServiceResult({podcastDir:f.root,lane:'biaotai-preview',begin,latest,env});assert.equal(before.diagnostic,null)
 fs.appendFileSync(log,JSON.stringify({status:'PREVIEW_NOT_READY',reason:'ABORT TWSE T86 日期不符 SECRET_TOKEN'})+'\n')
 const after=observeServiceResult({podcastDir:f.root,lane:'biaotai-preview',begin,latest,env});assert.equal(after.diagnostic,'SOURCE_DATE_CHECK_FAILED')
 assert.equal(JSON.stringify(after).includes('SECRET'),false)
 fs.appendFileSync(log,JSON.stringify({status:'PREVIEW_NOT_READY',reason:'TWSE NETWORK_ERROR SECRET_TOKEN'})+'\nnull\n')
 const network=observeServiceResult({podcastDir:f.root,lane:'biaotai-preview',begin,latest,env});assert.equal(network.diagnostic,'PREVIEW_NOT_READY','transport errors do not prove a date mismatch')
})

test('review R2: 15:01/15:10 official pending never raises crash alarm; 18:00 missing raw data alerts once',async t=>{
 const {observeServiceResult,watchLaneHealth}=await import(modulePath);const f=fixture(t);const calls=[]
 f.write('.tmp/post-close/cowork-handoff-latest.json',{episode:'ep64',status:'RESEARCH_INPUT_READY'})
 f.write('ep64/cowork/brief.research.json',{episode:'ep64',air_date:'2026-10-16',phase:'research'})
 for(const [n,time]of [[1,'01'],[2,'10']]){
  const begin={invocation:`pending-${n}`,target:{episode:'ep64',date:'2026-10-16'},started_at:`2026-10-16T07:${time}:00Z`,log_offset:0}
  const latest={lane:'postclose',status:'COMMAND_FAILED',exit_code:1,started_at:begin.started_at,finished_at:`2026-10-16T07:${time}:45Z`}
  f.write(`data/vm-runtime/postclose/${n}.json`,latest)
  f.write('.tmp/post-close/latest.json',{schema_version:'post-close-operational-witness/v1',episode:'auto',started_at:begin.started_at,status:'PENDING_OFFICIAL_DATA',phase:'editorial-intake-postclose-collect',exit_code:1,updated_at:`2026-10-16T07:${time}:30Z`})
  observeServiceResult({podcastDir:f.root,lane:'postclose',begin,latest,env:{INVOCATION_ID:begin.invocation,SERVICE_RESULT:'exit-code',EXIT_CODE:'exited',EXIT_STATUS:'1'},now:new Date(`2026-10-16T07:${time}:46Z`)})
  await watchLaneHealth({podcastDir:f.root,now:new Date(`2026-10-16T07:${time}:47Z`),notify:async e=>{calls.push(e);return {outcome:'sent'}}})
 }
 assert.equal(calls.length,0,'expected official-data waits are not program failures')
 const check=()=>watchLaneHealth({podcastDir:f.root,now:new Date('2026-10-16T10:01:00Z'),notify:async e=>{calls.push(e);return {outcome:'sent'}}})
 await check();assert.equal(calls.length,1);assert.match(calls[0].body,/18:00/);assert.match(calls[0].body,/官方.*未取齊/)
 await check();assert.equal(calls.length,1)
})
test('review R2: cards crash never borrows an unrelated delivery business cause',async t=>{
 const {observeServiceResult}=await import(modulePath);const f=fixture(t)
 const log=path.join(f.root,'data/vm-runtime/logs/release.out.log');fs.mkdirSync(path.dirname(log),{recursive:true})
 fs.writeFileSync(log,JSON.stringify({lane:'delivery',status:'AUTHOR_TRANSACTION_BLOCKED'})+'\n')
 const begin={invocation:'crash',started_at:'2026-10-16T07:10:00Z',log_offset:0}
 const latest={lane:'release',status:'COMMAND_FAILED',exit_code:1,started_at:begin.started_at,finished_at:'2026-10-16T07:11:00Z'}
 const result=observeServiceResult({podcastDir:f.root,lane:'release',begin,latest,env:{INVOCATION_ID:'crash',SERVICE_RESULT:'exit-code',EXIT_CODE:'exited',EXIT_STATUS:'1'},now:new Date('2026-10-16T07:11:01Z')})
 assert.equal(result.diagnostic,null,'exit1 is not explained by a delivery business block')
})
test('review R2: command archive plus terminal-write failure latest remains one actual invocation',async t=>{
 const {observeServiceResult,runtimeHistory}=await import(modulePath);const f=fixture(t)
 const begin={invocation:'terminal-write',started_at:'2026-10-16T07:10:00Z',log_offset:0}
 const command={lane:'release',status:'COMMAND_FAILED',exit_code:1,started_at:'2026-10-16T07:10:01Z',finished_at:'2026-10-16T07:11:00Z'}
 const latest={lane:'release',status:'TERMINAL_RECEIPT_FAILED',exit_code:2,finished_at:'2026-10-16T07:11:01Z'}
 f.write('data/vm-runtime/release/command.json',command);f.write('data/vm-runtime/release/latest.json',latest)
 observeServiceResult({podcastDir:f.root,lane:'release',begin,latest,env:{INVOCATION_ID:'terminal-write',SERVICE_RESULT:'exit-code',EXIT_CODE:'exited',EXIT_STATUS:'2'},now:new Date('2026-10-16T07:11:02Z')})
 const rows=runtimeHistory(f.root,'release','2026-10-16');assert.equal(rows.length,1);assert.equal(rows[0].exit_code,2)
 assert.deepEqual(JSON.parse(fs.readFileSync(path.join(f.root,'data/vm-runtime/release/command.json'))),command,'raw command receipt is preserved')
})

test('review R2: native invocation identities stay distinct at an equal timestamp boundary',async t=>{
 const {observeServiceResult,runtimeHistory}=await import(modulePath);const f=fixture(t)
 for(const [id,start,end]of [['a','10','11'],['b','11','12']]){
  const begin={invocation:id,started_at:`2026-10-16T07:${start}:00Z`,log_offset:0}
  const latest={lane:'release',status:'START_FAILED',exit_code:2,finished_at:`2026-10-16T07:${end}:00Z`}
  observeServiceResult({podcastDir:f.root,lane:'release',begin,latest,env:{INVOCATION_ID:id,SERVICE_RESULT:'exit-code',EXIT_CODE:'exited',EXIT_STATUS:'2'},now:new Date(latest.finished_at)})
 }
 assert.equal(runtimeHistory(f.root,'release','2026-10-16').length,2)
})

test('Friday research deadline is 16:00 while Wednesday remains 16:30', async t => {
  const { watchLaneHealth } = await import(modulePath)
  for (const [date, slot, before, at] of [['2026-11-06', 'fri', '15:59', '16:00'], ['2026-11-04', 'wed', '16:29', '16:30']]) {
    const f = fixture(t)
    f.write('episode-registry.json', { active_episode: 'ep64', episodes: { ep64: { air_date: date, slot_type: slot, status: 'in_production' } } })
    const run = hour => watchLaneHealth({ podcastDir: f.root, maxAlerts: 20, now: new Date(`${date}T${hour}:00+08:00`), notify: async () => ({outcome: 'sent'}) })
    for (const hour of ['15:20', '16:30', before].filter(hour => hour < at)) {
      assert.ok(!(await run(hour)).incidents.includes(`${date}:ep64:research`))
    }
    assert.ok((await run(at)).incidents.includes(`${date}:ep64:research`))
  }
})


async function appCandidate(t) {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'health-app-'))
  t.after(() => fs.rmSync(repo, { recursive: true, force: true }))
  const root = path.join(repo, 'podcast'), input = path.join(repo, 'received')
  fs.mkdirSync(root); fs.mkdirSync(input); fs.mkdirSync(path.join(repo, 'deploy'))
  fs.writeFileSync(path.join(repo, '.podcast-local.json'), JSON.stringify({ recordingNotionWriter: 'claude-app' }))
  const write = (rel, value) => { const file = path.join(root, rel); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(value)) }
  const registry = { active_episode: 'ep67', episodes: { ep67: { air_date: '2026-10-28', slot_type: 'wed', status: 'in_production' } } }
  write('episode-registry.json', registry)
  const candidateRoot = path.join(root, 'data/drive-candidates')
  fs.writeFileSync(path.join(repo, 'deploy/drive-candidate-runtime.production.json'), JSON.stringify({ schema: 'drive-candidate-runtime/v1', podcast_dir: root, candidate_root: candidateRoot }))
  const { createHash } = await import('node:crypto')
  const sha = raw => createHash('sha256').update(raw).digest('hex')
  const receipt = { schema: 'drive-candidate-receive/v1', episode: 'ep67', revision: 2, complete: true, files: [], warnings: [] }
  const fixtureRoot = path.join(import.meta.dirname, 'fixtures/drive-candidate/ep67')
  for (const row of JSON.parse(fs.readFileSync(path.join(fixtureRoot, 'receipt.json'))).files) {
    const raw = fs.readFileSync(path.join(fixtureRoot, row.name)), file = path.join(input, row.name)
    assert.equal(sha(raw), row.sha256); fs.writeFileSync(file, raw)
    receipt.files.push({ ...row, path: file })
  }
  const receiptPath = path.join(input, 'receipt.json'); fs.writeFileSync(receiptPath, JSON.stringify(receipt))
  const { deliverDriveCandidate } = await import('./lib/drive-candidate-delivery.mjs')
  const state = await deliverDriveCandidate({ receipt, receiptPath, episode: 'ep67', revision: 2, podcastDir: root, candidateRoot,
    selection: { episode: 'ep67', selection_reason: 'LATEST_COMPLETE', selected_revision: 2, latest_seen_revision: 2,
      latest_complete_revision: 2, revisions: [{ revision: 2, receipt: receiptPath, complete: true }] },
    readIdentity: async () => ({ episode: 'ep67', entry: registry.episodes.ep67 }) })
  return { root, repo, write, state, candidateRoot }
}

test('R01: real claude-app receive path completes the receipt deadline without legacy delivery or canonical adoption', async t => {
  const { watchLaneHealth } = await import(modulePath), f = await appCandidate(t)
  const run = () => watchLaneHealth({ podcastDir: f.root, maxAlerts: 20, now: new Date('2026-10-28T18:30:00+08:00'), notify: async () => ({ outcome: 'sent' }) })
  const result = await run()
  assert.ok(!result.incidents.includes('2026-10-28:ep67:recording'))
  assert.ok(result.incidents.includes('2026-10-28:ep67:research'), 'other missing data still alerts')
  assert.equal(fs.existsSync(path.join(f.root, 'ep67/draft.md')), false)
  assert.equal(f.state.recording_handoff.status, 'CANDIDATE_ONLY')
  f.write('.tmp/post-close/latest.json', { status: 'PENDING_OFFICIAL_DATA', updated_at: '2026-10-28T18:29:00+08:00' })
  assert.ok((await run()).incidents.includes('2026-10-28:ep67:official-postclose'))
})

test('R01: missing, partial, wrong-episode, malformed, changed or linked app originals keep the deadline active', async t => {
  const { watchLaneHealth } = await import(modulePath)
  for (const kind of ['missing-state', 'partial', 'wrong-episode', 'malformed', 'changed', 'missing-review', 'symlink', 'bad-contract']) {
    await t.test(kind, async t => {
      const f = await appCandidate(t), statePath = path.join(f.state.candidate_path, 'delivery-state.json')
      if (kind === 'missing-state') fs.unlinkSync(statePath)
      if (kind === 'partial') { f.state.complete = false; fs.writeFileSync(statePath, JSON.stringify(f.state)) }
      if (kind === 'wrong-episode') { f.state.episode = 'ep68'; fs.writeFileSync(statePath, JSON.stringify(f.state)) }
      if (kind === 'malformed') fs.writeFileSync(statePath, '{')
      if (kind === 'changed') fs.appendFileSync(path.join(f.state.candidate_path, 'broadcast-script.md'), 'drift')
      if (kind === 'missing-review') fs.unlinkSync(path.join(f.state.candidate_path, 'candidate-review.md'))
      if (kind === 'symlink') { const file = path.join(f.state.candidate_path, 'broadcast-script.md'); fs.renameSync(file, file+'.original'); fs.symlinkSync(file+'.original', file) }
      if (kind === 'bad-contract') fs.writeFileSync(path.join(f.repo, 'deploy/drive-candidate-runtime.production.json'), '{}')
      // Even an old successful legacy writer receipt cannot silence an app receive gap.
      f.write('data/delivery-jobs/ep67/latest.json', { episode: 'ep67', status: 'DELIVERED', recording_version: { url: 'https://notion.so/old', projection_sha256: 'a'.repeat(64) } })
      const calls = [], result = await watchLaneHealth({ podcastDir: f.root, maxAlerts: 20, now: new Date('2026-10-28T18:30:00+08:00'), notify: async e => { calls.push(e); return { outcome: 'sent' } } })
      assert.ok(result.incidents.includes('2026-10-28:ep67:recording'), kind)
      assert.ok(calls.some(e => e.body.includes('三稿候選收件')), 'message describes receipt, not recording acceptance')
    })
  }
})

test('R01: legacy still requires its delivery URL and projection SHA', async t => {
  const { watchLaneHealth } = await import(modulePath), f = fixture(t)
  const run = () => watchLaneHealth({ podcastDir: f.root, maxAlerts: 20, now: new Date('2026-10-16T18:30:00+08:00'), notify: async () => ({ outcome: 'sent' }) })
  f.write('data/delivery-jobs/ep64/latest.json', { episode: 'ep64', status: 'DELIVERED', recording_version: { url: 'https://notion.so/reading', projection_sha256: 'a'.repeat(64) } })
  assert.ok(!(await run()).incidents.includes('2026-10-16:ep64:recording'))
  f.write('data/delivery-jobs/ep64/latest.json', { episode: 'ep64', status: 'DELIVERED', recording_version: { url: 'https://notion.so/reading' } })
  assert.ok((await run()).incidents.includes('2026-10-16:ep64:recording'))
})


test('R01: newest complete candidate is required; newer partial keeps an intact complete revision usable', async t => {
  const { watchLaneHealth } = await import(modulePath), f = await appCandidate(t)
  const run = () => watchLaneHealth({ podcastDir: f.root, maxAlerts: 20, now: new Date('2026-10-28T18:30:00+08:00'), notify: async () => ({ outcome: 'sent' }) })
  const newer = path.join(f.candidateRoot, 'ep67/r3'); fs.mkdirSync(newer)
  const partial = { ...f.state, revision: 3, candidate_path: newer, complete: false, sources: { ...f.state.sources } }
  delete partial.sources['candidate-review.md']
  for (const name of Object.keys(partial.sources)) fs.copyFileSync(path.join(f.state.candidate_path, name), path.join(newer, name))
  fs.writeFileSync(path.join(newer, 'delivery-state.json'), JSON.stringify(partial))
  const received = await run()
  assert.ok(!received.incidents.includes('2026-10-28:ep67:recording'))
  assert.deepEqual(received.warnings, [{ code: 'NEWER_PARTIAL_CANDIDATE', episode: 'ep67', revision: 3, missing_files: ['candidate-review.md'], blocking: false }])
  fs.writeFileSync(path.join(newer, 'delivery-state.json'), JSON.stringify({ status: 'DELIVERED', complete: true }))
  assert.ok((await run()).incidents.includes('2026-10-28:ep67:recording'), 'a broken newer complete receipt cannot fall back to old bytes')
})


test('R01 review: writer config read failures warn and retain legacy, raw-data and runtime alarms', async t => {
  const { watchLaneHealth } = await import(modulePath)
  for (const kind of ['malformed-json', 'invalid-writer', 'unreadable-config']) await t.test(kind, async t => {
    const f = await appCandidate(t), config = path.join(f.repo, '.podcast-local.json')
    if (kind === 'malformed-json') fs.writeFileSync(config, '{SECRET_NEVER_PRINT')
    if (kind === 'invalid-writer') fs.writeFileSync(config, JSON.stringify({ recordingNotionWriter: 'unknown' }))
    if (kind === 'unreadable-config') { fs.unlinkSync(config); fs.mkdirSync(config) }
    f.write('.tmp/post-close/latest.json', { status: 'PENDING_OFFICIAL_DATA', updated_at: '2026-10-28T18:29:00+08:00' })
    for (const n of [1,2]) f.write(`data/vm-runtime/release/${n}.json`, { lane: 'release', status: 'COMMAND_FAILED', exit_code: 2, finished_at: `2026-10-28T07:0${n}:00Z` })
    const result = await watchLaneHealth({ podcastDir: f.root, maxAlerts: 20, now: new Date('2026-10-28T18:30:00+08:00'), notify: async () => ({ outcome: 'sent' }) })
    for (const key of ['2026-10-28:ep67:recording', '2026-10-28:ep67:research', '2026-10-28:ep67:official-postclose', '2026-10-28:release']) assert.ok(result.incidents.includes(key), key)
    assert.deepEqual(result.warnings, [{ code: 'RECORDING_WRITER_CONFIG_UNREADABLE', fallback: 'legacy', blocking: false }])
    assert.ok(!JSON.stringify(result).includes('SECRET_NEVER_PRINT'))
  })
})

test('G7: historical failures from retired schedules do not create active lane alerts', async t => {
 const {watchLaneHealth, HEALTH_LANES}=await import(modulePath);const f=fixture(t);const calls=[]
 assert.deepEqual(HEALTH_LANES,names)
 for(const lane of ['author','recording-refresh','recording-deadline']){f.receipt(lane,1,2);f.receipt(lane,2,2)}
 await watchLaneHealth({podcastDir:f.root,maxAlerts:20,now:new Date('2026-10-16T07:20:00Z'),notify:async e=>{calls.push(e);return {outcome:'sent'}}})
 assert.deepEqual(calls,[])
 assert.equal(fs.existsSync(path.join(f.root,'data/vm-runtime/author/1.json')),true,'historical receipts are retained')
})

test('G13 只觀察 active_episode 的截止日，不因同日其他列或列順序改選前集', async t => {
  const { watchLaneHealth } = await import(modulePath)
  for (const reverse of [false, true]) {
    const f = fixture(t)
    const rows = [['ep64', { air_date: '2026-10-16', slot_type: 'fri', status: 'in_production' }],
      ['ep62', { air_date: '2026-10-16', slot_type: 'fri', status: 'in_production' }]]
    f.write('episode-registry.json', { active_episode: 'ep64', episodes: Object.fromEntries(reverse ? rows.reverse() : rows) })
    const sent = []
    await watchLaneHealth({ podcastDir: f.root, now: new Date('2026-10-16T23:00:00+08:00'), maxAlerts: 20,
      notify: async event => { sent.push(event); return { outcome: 'sent' } } })
    assert.deepEqual(sent.map(event => [event.episode, event.key]).sort(), [
      ['ep64', '2026-10-16:ep64:recording:1'], ['ep64', '2026-10-16:ep64:research:1'],
    ])
    const incidents = JSON.parse(fs.readFileSync(path.join(f.root, 'data/lane-health/state.json'))).incidents
    assert.ok(Object.keys(incidents).some(key => key.includes(':ep64:')))
    assert.ok(Object.keys(incidents).every(key => !key.includes(':ep62:')))
    const future = fixture(t)
    future.write('episode-registry.json', { active_episode: 'ep64', episodes: { ep64: { air_date: '2026-10-23', slot_type: 'fri', status: 'in_production' } } })
    const futureSent = []
    await watchLaneHealth({ podcastDir: future.root, now: new Date('2026-10-16T23:00:00+08:00'),
      notify: async event => { futureSent.push(event); return { outcome: 'sent' } } })
    assert.deepEqual(futureSent, [])
  }
})

test('watch.lock retains the OS lock through notify and releases it after the check', async t => {
  const { watchLaneHealth } = await import(modulePath)
  const { root: podcastDir } = fixture(t)
  const now = new Date('2026-10-16T08:40:00Z')
  const competing = () => watchLaneHealth({ podcastDir, now, notify: assert.fail })
  let busy
  const result = await watchLaneHealth({ podcastDir, now, notify: async () => {
    busy = await competing()
    return { outcome: 'sent' }
  } })
  assert.equal(result.status, 'CHECKED')
  assert.deepEqual(busy, { status: 'BUSY' })
  assert.equal((await competing()).status, 'CHECKED')
})

for (const scenario of ['no invocation', 'crash before receipt', 'missing output after success']) {
  test(`watchdog sends once: ${scenario}`, async t => {
    const { watchLaneHealth, beginLaneObservation, observeServiceResult } = await import(modulePath)
    const { root: podcastDir, receipt } = fixture(t)
    const lane = 'release'
    const calls = []
    const check = time => watchLaneHealth({ podcastDir, now: new Date(`2026-10-16T${time}:00Z`),
      notify: async event => { calls.push(event.key); return { outcome: 'sent' } } })
    if (scenario === 'crash before receipt') {
      for (const n of [1, 2]) {
        const env = { INVOCATION_ID: `job-${n}`, SERVICE_RESULT: 'exit-code', EXIT_CODE: 'exited', EXIT_STATUS: '127' }
        const begin = beginLaneObservation({ podcastDir, lane, env, now: new Date(`2026-10-16T07:0${n}:00Z`) })
        observeServiceResult({ podcastDir, lane, env, begin, now: new Date(`2026-10-16T07:0${n}:30Z`) })
        await check(`07:0${n + 1}`)
        assert.equal(calls.length, n - 1)
      }
      await check('07:10')
      assert.deepEqual(calls, ['2026-10-16:release:1'])
    } else {
      if (scenario === 'missing output after success') receipt(lane, 1, 0)
      await check('08:29')
      assert.deepEqual(calls, [])
      await check('08:30')
      await check('08:35')
      assert.deepEqual(calls, ['2026-10-16:ep64:research:1'])
    }
  })
}

test('runtime flock uses the pinned platform binary, only conflict means busy', async () => {
  const { tryRuntimeFlock } = await import('./lib/runtime-flock.mjs')
  for (const [platform, binary] of [['linux', '/usr/bin/flock'], ['darwin', '/opt/homebrew/bin/flock']]) {
    const run = result => tryRuntimeFlock(42, platform, (file, args, options) => {
      assert.equal(file, binary)
      assert.deepEqual(args, ['-n', '-E', '75', '3'])
      assert.equal(options.stdio[3], 42)
      return result
    })
    assert.deepEqual(run({ status: 0 }), { locked: true })
    assert.deepEqual(run({ status: 75 }), { busy: true })
    for (const result of [{ status: 1 }, { status: null, signal: 'SIGTERM' },
      { status: null, error: { code: 'ENOENT' } }, { status: 0, error: { code: 'ETIMEDOUT' } }]) {
      assert.ok(run(result).error)
    }
  }
  assert.ok(tryRuntimeFlock(42, 'unknown', assert.fail).error)
})

test('unopenable watch.lock cannot send or mark an incident', async t => {
  const { watchLaneHealth } = await import(modulePath)
  const { root: podcastDir } = fixture(t)
  const dir = path.join(podcastDir, 'data/lane-health')
  fs.mkdirSync(path.join(dir, 'watch.lock'), { recursive: true })
  let calls = 0
  await assert.rejects(watchLaneHealth({ podcastDir, now: new Date('2026-10-16T08:40:00Z'),
    notify: async () => { calls++ } }), /EISDIR/u)
  assert.equal(calls, 0)
  assert.equal(fs.existsSync(path.join(dir, 'state.json')), false)
})

test('mac launcher brackets each watched lane, preserves exit on hook errors and passes the service result', async t => {
  const { spawnSync } = await import('node:child_process')
  const { HEALTH_LANES } = await import(modulePath)
  const { root } = fixture(t)
  const script = path.join(import.meta.dirname, 'run-mac-health-lane.sh')
  const calls = path.join(root, 'calls')
  const node = path.join(root, 'node')
  fs.writeFileSync(node, `#!/bin/bash
echo "\${1##*/} $2 $3 $4|$INVOCATION_ID|$SERVICE_RESULT|$EXIT_CODE|$EXIT_STATUS|$PODCAST_DISABLE_DESKTOP_ALERT|$PODCAST_NOTIFY_ISOLATE_SECONDARY" >> "$CALLS"
case "$1" in
  */lane-health-watch.mjs) exit 9 ;;
  */run-temporary-vm-lane.mjs) exit "$LANE_RC" ;;
  *) exit 88 ;;
esac
`, { mode: 0o700 })
  const invoke = (lane, rc) => {
    fs.writeFileSync(calls, '')
    const result = spawnSync('/bin/bash', [script, node, lane], {
      env: { ...process.env, CALLS: calls, LANE_RC: String(rc),
        PODCAST_DISABLE_DESKTOP_ALERT: '0', PODCAST_NOTIFY_ISOLATE_SECONDARY: '0' },
      encoding: 'utf8', timeout: 60000,
    })
    assert.equal(result.status, rc, result.stderr)
    return fs.readFileSync(calls, 'utf8').trim().split('\n').map(line => line.split('|'))
  }
  const ids = new Set()
  for (const lane of HEALTH_LANES) {
    for (const rc of [0, 127]) {
      const rows = invoke(lane, rc)
      assert.deepEqual(rows.map(row => row[0].trim()), [
        `lane-health-watch.mjs --begin ${lane}`, `run-temporary-vm-lane.mjs --mode production-vm ${lane}`,
        `lane-health-watch.mjs --lane ${lane}`,
      ])
      const id = rows[0][1]
      assert.match(id, /^[A-Za-z0-9_-]{1,64}$/u)
      assert.ok(!ids.has(id))
      ids.add(id)
      assert.deepEqual(rows[0].slice(-2), ['1', '1'])
      assert.deepEqual(rows[1].slice(-2), ['0', '0'], 'producer retains the host notification settings')
      assert.deepEqual(rows[2].slice(1), [id, rc ? 'exit-code' : 'success', 'exited', String(rc), '1', '1'])
    }
  }
  const timer = invoke('lane-health', 9)
  assert.equal(timer.length, 1)
  assert.deepEqual(timer[0].slice(-2), ['1', '1'])
  assert.equal(timer[0][0].trim(), 'lane-health-watch.mjs')
})

test('mac timer uses the host wrapper every five minutes without an immediate run', async () => {
  const { spawnSync } = await import('node:child_process')
  const plist = path.resolve(import.meta.dirname, '../../deploy/lane-health/local.jcv.podcast.lane-health.plist')
  const parsed = spawnSync('python3', ['-I', '-c',
    'import json,plistlib,sys; print(json.dumps(plistlib.load(open(sys.argv[1],"rb"))))', plist], { encoding: 'utf8' })
  assert.equal(parsed.status, 0, parsed.stderr)
  const job = JSON.parse(parsed.stdout)
  assert.equal(job.Label, 'local.jcv.podcast.lane-health')
  assert.equal(job.StartInterval, 300)
  assert.ok(!job.RunAtLoad && !job.KeepAlive)
  assert.deepEqual(job.ProgramArguments, [
    '/Volumes/JCV-Projects/runtime/jcv-podcast/.host-runtime/bin/jcv-podcast-lane.sh', 'lane-health',
  ])
})

test('mac wrapper runs real pinned hooks and the timer reads the same history', async t => {
  const { spawnSync } = await import('node:child_process')
  const { root, env } = await healthCliFixture(t)
  const script = path.join(root, 'tools/run-mac-health-lane.sh')
  fs.copyFileSync(path.join(import.meta.dirname, 'run-mac-health-lane.sh'), script)
  const run = lane => {
    // Three serial Node starts and pin checks for a lane, one for the timer.
    const result = spawnSync('/bin/bash', [script, process.execPath, lane], {
      env, encoding: 'utf8', timeout: 120000,
    })
    assert.ifError(result.error)
    return result
  }
  const read = name => JSON.parse(fs.readFileSync(path.join(root, 'data/lane-health', name), 'utf8'))
  const lane = run('release')
  assert.equal(lane.status, 2, lane.stderr)
  const begin = read('begins/release.json')
  const row = read(`observations/release/${begin.invocation}.json`)
  assert.equal(row.execution_started_at, begin.started_at)
  assert.equal(row.status, 'COMMAND_FAILED')
  assert.equal(row.exit_code, 2)
  const timer = run('lane-health')
  assert.equal(timer.status, 0, timer.stderr)
  assert.deepEqual(JSON.parse(timer.stdout).incidents, [], 'one failed run counts once across both hooks')
})
