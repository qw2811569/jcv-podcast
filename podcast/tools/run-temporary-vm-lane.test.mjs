import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { spawnSync } from 'node:child_process'
import { runTemporaryLane, verifyRuntime, reportStartupFailure, lanes, verifyLaneGate, startupFailureAction } from './run-temporary-vm-lane.mjs'

test('future Friday VM lane retains the real shell, tick, lock and durable notification path (SYNTHETIC card result)', async t => {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'friday-vm-notify-'))
  t.after(() => fs.rmSync(repo, { recursive: true, force: true }))
  const podcastDir = path.join(repo, 'podcast'), tools = path.join(podcastDir, 'tools')
  fs.mkdirSync(path.join(tools, 'lib'), { recursive: true })
  fs.mkdirSync(path.join(repo, 'deploy'))
  for (const name of ['podcast-card-trigger.sh', 'lib/platform-runtime.sh', 'episode-types.json']) {
    fs.copyFileSync(path.join(import.meta.dirname, name), path.join(tools, name))
  }
  const wire = path.join(repo, 'wire.jsonl'), bypass = path.join(repo, 'bypass')
  const roles = ['friday_carousel', 'weekly_taiwan_watch', 'weekly_event_review']
  const cards = { schema_version: 'friday-cards-job/v1', episode: 'ep66', air_date: '2026-10-23', slot_type: 'fri',
    status: 'CARDS_VERIFIED', formal: true, groups: roles.map(role => ({role, status: 'CARDS_VERIFIED', formal: true, verified: true})),
    expected_roles: roles, sets: roles.map(role => ({role, status: 'PRESENT_UNVERIFIED', images: 4, required_images: 4, missing: [], input_missing: []})) }
  // The successful content is synthetic; the scheduler, shell, kernel locks,
  // production tick and notification state below are the actual implementations.
  const tick = `import fs from 'node:fs';
import {runLockedTick, productionTick} from ${JSON.stringify(path.join(import.meta.dirname, 'run-podcast-production-tick.mjs'))};
import {withProductionLock} from ${JSON.stringify(path.join(import.meta.dirname, 'lib/production-lock.mjs'))};
import {notifyLaneResult} from ${JSON.stringify(path.join(import.meta.dirname, 'lib/production-notify.mjs'))};
const podcastDir=${JSON.stringify(podcastDir)};
const locked=await withProductionLock(podcastDir,async()=>{
  process.exitCode=await runLockedTick({podcastDir,auditDebts:async()=>{},
    tick:options=>productionTick({...options,mainline:async()=>({status:'NOT_DUE'}),
      delivery:async()=>({status:'NOT_DUE'}),cards:async()=>(${JSON.stringify(cards)})}),
    notify:options=>notifyLaneResult({...options,secondaries:[],transport:async message=>{
      fs.appendFileSync(${JSON.stringify(wire)},JSON.stringify(message)+'\\n');
      return {outcome:'sent',channel:'test-transport'};
    }})});
});
if(locked.busy)process.exitCode=3;`
  fs.writeFileSync(path.join(tools, 'run-podcast-production-tick.mjs'), tick)
  fs.writeFileSync(path.join(tools, 'run-friday-cards-job.mjs'), `import fs from 'node:fs';fs.writeFileSync(${JSON.stringify(bypass)},'bypassed tick');`)
  fs.writeFileSync(path.join(podcastDir, 'episode-registry.json'), JSON.stringify({schema_version:1,active_episode:'ep66',episodes:{
    ep66:{episode:66,air_date:'2026-10-23',slot_type:'fri',weekday:'fri',status:'in_production',previous_published_episode:'ep64',exception:null}}}))
  const config = JSON.stringify({mode:'production-vm',writerHost:'jcv-dev',enabledLanes:['cards']})
  fs.writeFileSync(path.join(repo, '.podcast-local.json'), config)
  const hash = value => crypto.createHash('sha256').update(value).digest('hex')
  const names = ['podcast-card-trigger.sh','lib/platform-runtime.sh','episode-types.json','run-podcast-production-tick.mjs','run-friday-cards-job.mjs']
  const manifest = JSON.stringify({schema:'podcast-vm-runtime/v1',configuration_sha256:'d'.repeat(64),
    files:names.map(name=>({path:`podcast/tools/${name}`,sha256:hash(fs.readFileSync(path.join(tools,name)))}))})
  fs.writeFileSync(path.join(repo, 'deploy/vm-runtime-manifest.json'), manifest)
  const run = () => runTemporaryLane({podcastDir,lane:'cards',now:new Date('2026-10-23T20:00:00+08:00'),
    hostname:'jcv-dev',expectedMode:'production-vm',env:{PODCAST_VM_MANIFEST_SHA256:hash(manifest),PODCAST_VM_CONFIG_SHA256:hash(config)}})
  assert.equal((await run()).status, 'COMMAND_COMPLETED')
  assert.equal(fs.existsSync(wire), true, 'future Friday must reach the existing completion notification path')
  assert.equal(fs.existsSync(bypass), false, 'coordinator-only CLI bypasses ordinary notification')
  assert.equal((await run()).status, 'COMMAND_COMPLETED')
  const messages = fs.readFileSync(wire, 'utf8').trim().split('\n').map(line=>JSON.parse(line))
  assert.equal(messages.length, 1, 'the original notifier deduplicates the repeated completed state')
  assert.match(messages[0].title, /圖卡/u)
  const state = JSON.parse(fs.readFileSync(path.join(podcastDir, 'data/production-notify/state.json')))
  const accepted = Object.values(state).filter(row=>row?.outcome==='sent')
  assert.equal(accepted.length, 1)
  assert.equal(accepted[0].status, 'CARDS_VERIFIED')
  assert.equal(accepted[0].channel, 'test-transport')
  assert.equal(accepted[0].semantics, 'transport_accepted_not_read')
  assert.equal(fs.existsSync(path.join(podcastDir, 'data/.production-tick.lock')), false)
})

test('real child leaves terminal receipt; tampered source and expired date cannot launch', async t => {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'podcast-vm-'))
  t.after(() => fs.rmSync(repo, { recursive: true, force: true }))
  const podcastDir = path.join(repo, 'podcast')
  fs.mkdirSync(path.join(podcastDir, 'tools'), { recursive: true })
  fs.mkdirSync(path.join(repo, 'deploy'))
  const script = path.join(podcastDir, 'tools/podcast-recording-preflight.mjs')
  const marker = path.join(repo, 'child-fired')
  const source = `import fs from 'node:fs'; fs.writeFileSync(${JSON.stringify(marker)}, 'real-child');`
  fs.writeFileSync(script, source)
  fs.writeFileSync(path.join(repo, '.podcast-local.json'), JSON.stringify({ mode: 'temporary-development-vm', temporaryRuntimeDate: '2026-10-07', enabledLanes: ['recording-preflight'] }))
  const manifest = path.join(repo, 'deploy/vm-runtime-manifest.json')
  const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
  const configSha = hash(fs.readFileSync(path.join(repo, '.podcast-local.json')))
  fs.writeFileSync(manifest, JSON.stringify({ schema: 'podcast-vm-runtime/v1', configuration_sha256: configSha, files: [{ path: 'podcast/tools/podcast-recording-preflight.mjs', sha256: hash(source) }] }))
  const now = new Date('2026-10-07T12:30:00+08:00')
  assert.ok(verifyRuntime(repo))
  const result = await runTemporaryLane({ podcastDir, lane: 'recording-preflight', now })
  assert.equal(result.status, 'COMMAND_COMPLETED')
  assert.equal(fs.readFileSync(marker, 'utf8'), 'real-child')
  const receipt = JSON.parse(fs.readFileSync(path.join(podcastDir, 'data/vm-runtime/recording-preflight/latest.json')))
  assert.equal(receipt.exit_code, 0)
  fs.rmSync(marker)
  assert.equal((await runTemporaryLane({ podcastDir, lane: 'recording-preflight', now: new Date('2026-10-08T00:00:00+08:00') })).status, 'TEMPORARY_RUNTIME_EXPIRED')
  assert.equal(fs.existsSync(marker), false)
  await assert.rejects(runTemporaryLane({ podcastDir, lane: 'cards', now }), /LANE_DISABLED/)
  fs.appendFileSync(script, '\nprocess.exit(0)')
  await assert.rejects(runTemporaryLane({ podcastDir, lane: 'recording-preflight', now }), /VM_RUNTIME_SOURCE_CHANGED/)
  assert.equal(fs.existsSync(marker), false)
  await assert.rejects(runTemporaryLane({ podcastDir, lane: '../bad', now }), /UNKNOWN_LANE/)
})

test('startup failure replaces stale success and alerts before any producer starts', async t => {
  const podcastDir = fs.mkdtempSync(path.join(os.tmpdir(), 'podcast-startup-'))
  t.after(() => fs.rmSync(podcastDir, { recursive: true, force: true }))
  const dir = path.join(podcastDir, 'data/vm-runtime/postclose')
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(path.join(dir, 'latest.json'), '{"status":"COMMAND_COMPLETED"}')
  let calls = 0
  const result = await reportStartupFailure({ podcastDir, lane: 'postclose', notify: async () => { calls++; return { action: 'notified' } } })
  assert.equal(calls, 1)
  assert.equal(result.status, 'START_FAILED')
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'latest.json'))).status, 'START_FAILED')
  assert.equal(result.notification.action, 'notified')
})

test('all recording lanes alert on startup failures; terminal failure does not claim startup', async t => {
  const podcastDir = fs.mkdtempSync(path.join(os.tmpdir(), 'podcast-startup-'))
  t.after(() => fs.rmSync(podcastDir, { recursive: true, force: true }))
  let calls = 0
  const result = await reportStartupFailure({ podcastDir, lane: 'recording-preflight', phase: 'terminal-receipt', notify: async () => { calls++; return { action: 'notified' } } })
  assert.equal(calls, 1)
  assert.equal(result.status, 'TERMINAL_RECEIPT_FAILED')
})

// Formal runtime (2026-10-09 handoff): no date gate, but only the configured writer host may produce,
// and that host pins its own config SHA (the repo manifest carries the development config).
test('production-vm mode runs on the writer host only, with its own config pin', async t => {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'podcast-vm-prod-'))
  t.after(() => fs.rmSync(repo, { recursive: true, force: true }))
  const podcastDir = path.join(repo, 'podcast')
  fs.mkdirSync(path.join(podcastDir, 'tools'), { recursive: true })
  fs.mkdirSync(path.join(repo, 'deploy'))
  const marker = path.join(repo, 'child-fired')
  const source = `import fs from 'node:fs'; fs.writeFileSync(${JSON.stringify(marker)}, 'real-child');`
  fs.writeFileSync(path.join(podcastDir, 'tools/podcast-recording-preflight.mjs'), source)
  const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
  const writeConfig = config => { fs.writeFileSync(path.join(repo, '.podcast-local.json'), JSON.stringify(config)); return hash(fs.readFileSync(path.join(repo, '.podcast-local.json'))) }
  const configSha = writeConfig({ mode: 'production-vm', writerHost: 'jcv-dev', enabledLanes: ['recording-preflight'] })
  const manifestBytes = JSON.stringify({ schema: 'podcast-vm-runtime/v1', configuration_sha256: 'd'.repeat(64),
    files: [{ path: 'podcast/tools/podcast-recording-preflight.mjs', sha256: hash(source) }] })
  fs.writeFileSync(path.join(repo, 'deploy/vm-runtime-manifest.json'), manifestBytes)
  const env = { PODCAST_VM_MANIFEST_SHA256: hash(manifestBytes), PODCAST_VM_CONFIG_SHA256: configSha }
  const now = new Date('2026-10-13T18:30:00+08:00')
  const run = (options = {}) => runTemporaryLane({ podcastDir, lane: 'recording-preflight', now, hostname: 'jcv-dev.asia-east1-b.c.example.internal', env, expectedMode: 'production-vm', ...options })
  const result = await run()
  assert.equal(result.status, 'COMMAND_COMPLETED')
  assert.equal(fs.readFileSync(marker, 'utf8'), 'real-child')
  fs.rmSync(marker)
  await assert.rejects(run({ hostname: 'jcv-code-dev.asia-east1-b.c.example.internal' }), /VM_RUNTIME_WRITER_HOST_MISMATCH/)
  await assert.rejects(run({ env: { PODCAST_VM_MANIFEST_SHA256: env.PODCAST_VM_MANIFEST_SHA256 } }), /VM_RUNTIME_CONFIG_PIN/)
  await assert.rejects(run({ env: { ...env, PODCAST_VM_CONFIG_SHA256: 'e'.repeat(64) } }), /VM_RUNTIME_CONFIG_PIN/)
  await assert.rejects(run({ env: { PODCAST_VM_CONFIG_SHA256: configSha } }), /VM_RUNTIME_MANIFEST_PIN/)
  const hostless = writeConfig({ mode: 'production-vm', enabledLanes: ['recording-preflight'] })
  await assert.rejects(run({ env: { ...env, PODCAST_VM_CONFIG_SHA256: hostless } }), /VM_RUNTIME_WRITER_HOST/)
  assert.equal(fs.existsSync(marker), false, 'no producer starts when any gate fails')
})

test('formal systemd units cover every lane, point each timer at its own service and never self-expire', () => {
  const dir = path.join(import.meta.dirname, '../../deploy/systemd-user-formal')
  const names = fs.readdirSync(dir).sort()
  assert.deepEqual(names, ['jcv-podcast@.service', 'jcv-podcast-lane-health.service', 'jcv-podcast-lane-health.timer', ...Object.keys(lanes).map(lane => `jcv-podcast-${lane}.timer`)].sort())
  const service = fs.readFileSync(path.join(dir, 'jcv-podcast@.service'), 'utf8')
  assert.match(service, /ExecStart=\S+\/node \S+\/podcast\/tools\/run-temporary-vm-lane\.mjs --mode production-vm %i/u)
  for (const lane of Object.keys(lanes)) {
    const timer = fs.readFileSync(path.join(dir, `jcv-podcast-${lane}.timer`), 'utf8')
    assert.match(timer, new RegExp(`^Unit=jcv-podcast@${lane}\\.service$`, 'mu'), lane)
    assert.match(timer, /^(OnCalendar|OnUnitActiveSec)=/mu, lane)
    assert.doesNotMatch(timer, /today|20\d\d-\d\d-\d\d/u, `${lane} 不得綁臨時日期`)
  }
  assert.equal(names.some(name => name.includes('expire')), false)
})

// Codex formal-runner review: the unit states the mode it expects, a non-writer host refuses before
// any pin check and stays silent (no alert, no receipt over that host's own state).
test('unit mode must match the config; non-writer hosts refuse first and silently; gate check spawns nothing', async t => {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'podcast-vm-mode-'))
  t.after(() => fs.rmSync(repo, { recursive: true, force: true }))
  const podcastDir = path.join(repo, 'podcast')
  fs.mkdirSync(path.join(podcastDir, 'tools'), { recursive: true })
  fs.mkdirSync(path.join(repo, 'deploy'))
  const marker = path.join(repo, 'child-fired')
  const source = `import fs from 'node:fs'; fs.writeFileSync(${JSON.stringify(marker)}, 'real-child');`
  fs.writeFileSync(path.join(podcastDir, 'tools/podcast-recording-preflight.mjs'), source)
  const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
  const writeConfig = config => { fs.writeFileSync(path.join(repo, '.podcast-local.json'), JSON.stringify(config)); return hash(fs.readFileSync(path.join(repo, '.podcast-local.json'))) }
  const temporarySha = writeConfig({ mode: 'temporary-development-vm', temporaryRuntimeDate: '2026-10-13', enabledLanes: ['recording-preflight'] })
  const manifestBytes = JSON.stringify({ schema: 'podcast-vm-runtime/v1', configuration_sha256: temporarySha,
    files: [{ path: 'podcast/tools/podcast-recording-preflight.mjs', sha256: hash(source) }] })
  fs.writeFileSync(path.join(repo, 'deploy/vm-runtime-manifest.json'), manifestBytes)
  const now = new Date('2026-10-13T18:30:00+08:00')
  const host = 'jcv-dev.asia-east1-b.c.example.internal'
  // A formal unit on a host still carrying a temporary config must not fall back to the temporary path.
  await assert.rejects(runTemporaryLane({ podcastDir, lane: 'recording-preflight', now, hostname: host, env: {}, expectedMode: 'production-vm' }), /VM_RUNTIME_MODE_MISMATCH/)
  const productionSha = writeConfig({ mode: 'production-vm', writerHost: 'jcv-dev', enabledLanes: ['recording-preflight'] })
  // A temporary unit must not run a production config either.
  await assert.rejects(runTemporaryLane({ podcastDir, lane: 'recording-preflight', now, hostname: host, env: {} }), /VM_RUNTIME_MODE_MISMATCH/)
  // Wrong host is refused before (and regardless of) the pins.
  await assert.rejects(runTemporaryLane({ podcastDir, lane: 'recording-preflight', now, hostname: 'jcv-code-dev.x', env: {}, expectedMode: 'production-vm' }), /VM_RUNTIME_WRITER_HOST_MISMATCH/)
  assert.equal(startupFailureAction(Error('VM_RUNTIME_WRITER_HOST_MISMATCH')), 'silent')
  assert.equal(startupFailureAction(Error('VM_RUNTIME_MODE_MISMATCH')), 'silent')
  assert.equal(startupFailureAction(Error('VM_RUNTIME_MANIFEST_PIN_MISMATCH')), 'report')
  // Read-only acceptance gate: same checks as a launch, never starts the producer.
  const env = { PODCAST_VM_MANIFEST_SHA256: hash(manifestBytes), PODCAST_VM_CONFIG_SHA256: productionSha }
  const gate = verifyLaneGate({ podcastDir, lane: 'recording-preflight', hostname: host, env, expectedMode: 'production-vm', now })
  assert.deepEqual([gate.ok, gate.mode, gate.writer_host, gate.manifest_sha256], [true, 'production-vm', 'jcv-dev', hash(manifestBytes)])
  assert.equal(fs.existsSync(marker), false)
  assert.equal(fs.existsSync(path.join(podcastDir, 'data/vm-runtime')), false, 'a gate check writes no receipt')
})


test('R2 真deadline runtime CLI啟動pin/config與terminal receipt失敗走原sendOpsAlert fake transport；非writer silent', t => {
  for (const fault of ['config-pin', 'lane-disabled', 'terminal-receipt', 'non-writer', 'wrong-mode', 'transport-failed']) {
    const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'deadline-runtime-start-'))
    t.after(() => fs.rmSync(repo, { recursive: true, force: true }))
    const podcastDir = path.join(repo, 'podcast'), tools = path.join(podcastDir, 'tools')
    fs.mkdirSync(path.join(tools, 'lib'), { recursive: true })
    fs.mkdirSync(path.join(repo, 'deploy'))
    for (const rel of ['run-temporary-vm-lane.mjs', 'send-ops-alert.mjs', 'lib/workspace-roots.mjs', 'lib/runtime-result.mjs', 'lib/telegram-channel-config.mjs', 'lib/telegram-transport.mjs']) {
      fs.copyFileSync(path.join(import.meta.dirname, rel), path.join(tools, rel))
    }
    const script = "import fs from 'node:fs'; fs.writeFileSync('child-fired', 'fixture');"
    fs.writeFileSync(path.join(tools, 'friday-cards-deadline.mjs'), script)
    const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
    const config = JSON.stringify({ mode: fault === 'wrong-mode' ? 'temporary-development-vm' : 'production-vm', writerHost: 'fixture-writer', enabledLanes: fault === 'lane-disabled' ? [] : ['friday-cards-deadline'] })
    fs.writeFileSync(path.join(repo, '.podcast-local.json'), config)
    const manifest = JSON.stringify({ schema: 'podcast-vm-runtime/v1', files: [{ path: 'podcast/tools/friday-cards-deadline.mjs', sha256: hash(script) }] })
    fs.writeFileSync(path.join(repo, 'deploy/vm-runtime-manifest.json'), manifest)
    fs.mkdirSync(path.join(podcastDir, 'data/production-notify'), { recursive: true })
    fs.writeFileSync(path.join(podcastDir, 'data/production-notify/telegram-channel.json'), JSON.stringify({ enabled: true, env_file: '/fixture/no-token' }))
    const hook = path.join(repo, 'fixture.mjs')
    fs.writeFileSync(hook, `import os from 'node:os'; import fs from 'node:fs'; import https from 'node:https'; import { EventEmitter } from 'node:events';
os.hostname = () => ${JSON.stringify(fault === 'non-writer' ? 'fixture-other' : 'fixture-writer')};
const rename = fs.renameSync; let latestWrites = 0;
fs.renameSync = (a, b) => {
  if (${JSON.stringify(fault)} === 'terminal-receipt' && b.endsWith('/friday-cards-deadline/latest.json') && ++latestWrites === 2) throw Object.assign(Error('fixture EIO'), { code: 'EIO' });
  return rename(a, b);
};
https.request = (_url, options, callback) => {
  const req = new EventEmitter();
  req.destroy = error => req.emit('error', error);
  req.end = body => {
    fs.appendFileSync(${JSON.stringify(path.join(repo, 'fake-transport.jsonl'))}, body + '\\n');
    const res = new EventEmitter(); res.statusCode = 200;
    queueMicrotask(() => { callback(res); res.emit('data', Buffer.from(${JSON.stringify(fault === 'transport-failed' ? '{"ok":false}' : '{"ok":true}')})); res.emit('end'); });
  };
  return req;
};`)
    const child = spawnSync(process.execPath, ['--import', hook, path.join(tools, 'run-temporary-vm-lane.mjs'), '--mode', 'production-vm', 'friday-cards-deadline'], {
      cwd: repo, encoding: 'utf8', timeout: 10_000, env: { ...process.env,
        PODCAST_VM_MANIFEST_SHA256: hash(manifest), PODCAST_VM_CONFIG_SHA256: ['config-pin', 'transport-failed'].includes(fault) ? '0'.repeat(64) : hash(config),
        PODCAST_DISABLE_TELEGRAM_ALERT: '0', TELEGRAM_BOT_TOKEN: 'fixture-token', TELEGRAM_CHAT_ID: 'fixture-chat' },
    })
    assert.equal(child.status, 2, `${fault}: ${child.stderr}`)
    const wire = path.join(repo, 'fake-transport.jsonl')
    if (['non-writer', 'wrong-mode'].includes(fault)) {
      assert.equal(child.stdout, '', fault)
      assert.equal(fs.existsSync(wire), false, fault)
      assert.equal(fs.existsSync(path.join(podcastDir, 'data/vm-runtime')), false, fault)
      continue
    }
    assert.equal(fs.existsSync(wire), true, `${fault}: must reach actual sendOpsAlert transport; stdout=${child.stdout}`)
    const message = JSON.parse(fs.readFileSync(wire, 'utf8').trim())
    assert.match(message.text, /韭菜之聲｜VM 製作入口待修/u)
    assert.match(message.text, /friday-cards-deadline/u)
    const result = JSON.parse(child.stdout)
    assert.equal(result.status, fault === 'terminal-receipt' ? 'TERMINAL_RECEIPT_FAILED' : 'START_FAILED')
    assert.equal(result.external_writes_verified, false)
    assert.equal(result.notification.action, fault === 'transport-failed' ? 'send_failed' : 'notified')
    const ops = fs.readdirSync(path.join(podcastDir, 'data/production-notify/ops-alert')).find(x => x.endsWith('.json'))
    const receipt = JSON.parse(fs.readFileSync(path.join(podcastDir, 'data/production-notify/ops-alert', ops)))
    assert.equal(receipt.outcome, fault === 'transport-failed' ? 'failed' : 'sent')
    assert.equal(receipt.semantics, 'transport_accepted_not_read')
    assert.equal(fs.existsSync(path.join(podcastDir, 'child-fired')), fault === 'terminal-receipt')
  }
})
