// JP-109: synthetic, offline acceptance for the Mac mini launchd scheduler candidate.
// Fixture/loopback only: no network, Drive, Notion, notifications or formal data.
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import {
  SIX_LANES, FORBIDDEN_LANES, compileLanes, continuity, createScheduler, expandDaySpec, planSlots, readEnvFile,
  slotsBetween, taipeiParts, validateConfig,
} from './macmini-lane-scheduler.mjs'

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const lanesFile = path.join(repo, 'deploy/launchd-macmini/lanes.json')
const lanesDoc = JSON.parse(fs.readFileSync(lanesFile, 'utf8'))
const at = iso => Date.parse(iso)

// ---- schedule parity with the v9 systemd timers -------------------------------------------------
function systemdSlots(lane, weekday) {
  const name = lane === 'drive-receive' ? 'jcv-podcast-drive-receive.timer' : `jcv-podcast-${lane}.timer`
  const text = fs.readFileSync(path.join(repo, 'deploy/systemd-user-formal', name), 'utf8')
  if (lane === 'release') {
    assert.match(text, /^OnUnitActiveSec=300s$/mu)
    return Array.from({ length: 288 }, (_, i) => i * 5)
  }
  const out = []
  for (const [, days, hour, minute] of text.matchAll(/^OnCalendar=([\w,]+) \*-\*-\* ([\d.]+):([\d/]+):00 Asia\/Taipei$/gmu)) {
    if (!days.split(',').includes(weekday)) continue
    const hours = hour.includes('..') ? (([a, b]) => Array.from({ length: b - a + 1 }, (_, i) => a + i))(hour.split('..').map(Number)) : [Number(hour)]
    const [start, step] = minute.split('/').map(Number)
    for (const h of hours) for (let m = start; m < 60; m += step ?? 60) out.push(h * 60 + m)
  }
  assert.ok(!/^OnCalendar=/mu.test(text.replaceAll(/^OnCalendar=[\w,]+ \*-\*-\* [\d.]+:[\d/]+:00 Asia\/Taipei$/gmu, '')), `${name}: unparsed OnCalendar`)
  assert.match(text, /^Persistent=false$/mu)
  return [...new Set(out)].sort((a, b) => a - b)
}

test('six-lane allowlist and every weekday slot match the v9 systemd timers exactly', () => {
  const compiled = compileLanes(lanesDoc)
  assert.deepEqual(Object.keys(compiled).sort(), [...SIX_LANES].sort())
  assert.deepEqual([...lanesDoc.disabledLanes].sort(), [...FORBIDDEN_LANES].sort())
  for (const lane of SIX_LANES) for (const day of ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']) {
    const ours = compiled[lane].every ? Array.from({ length: 1440 / compiled[lane].every }, (_, i) => i * compiled[lane].every) : compiled[lane].weekly[day] ?? []
    assert.deepEqual(ours, systemdSlots(lane, day), `${lane} ${day}`)
  }
  // Commands point at real pinned entrypoints; only drive-receive is on hold.
  for (const lane of SIX_LANES) {
    const files = compiled[lane].command.filter(t => t.startsWith('{root}/')).map(t => t.replace('{root}/', ''))
    for (const file of files) assert.ok(fs.statSync(path.join(repo, file)).isFile(), file)
  }
  assert.deepEqual(SIX_LANES.filter(l => compiled[l].hold), ['drive-receive'])
})

test('week plan: drive window ends at 20:55, Friday midnight crosses into Saturday mainline-deadline', () => {
  const slots = planSlots(lanesDoc, at('2026-12-02T00:00:00+08:00'), at('2026-12-09T00:00:00+08:00'))
  const by = lane => slots.filter(s => s.lane === lane)
  assert.equal(by('release').length, 7 * 288)
  assert.equal(by('drive-receive').length, 2 * (5 + 7 * 12))
  assert.ok(!slots.some(s => s.lane === 'drive-receive' && s.hhmm >= '2100'))
  assert.equal(by('drive-receive').at(-1).hhmm, '2055')
  assert.deepEqual(by('mainline-deadline').map(s => `${s.date} ${s.hhmm}`), ['2026-12-05 0005', '2026-12-05 0035', '2026-12-05 0105', '2026-12-05 0135'])
  assert.equal(by('postclose').length, 2 + 19 + 1 + 16)
  assert.equal(by('recording-preflight').length, 4)
  assert.equal(by('biaotai-preview').length, 6)
  assert.deepEqual(expandDaySpec(['15:01', '15:10-15:30/10']), [901, 910, 920, 930])
})

test('host timezone deviation does not move Taipei slots', () => {
  const script = `import { planSlots } from ${JSON.stringify(path.join(repo, 'podcast/tools/macmini-lane-scheduler.mjs'))};
    import fs from 'node:fs';
    const doc = JSON.parse(fs.readFileSync(${JSON.stringify(lanesFile)}, 'utf8'));
    const s = planSlots(doc, Date.parse('2026-12-04T15:00:00+08:00'), Date.parse('2026-12-05T02:00:00+08:00')).filter(x => x.lane !== 'release');
    console.log(JSON.stringify(s));`
  const outputs = ['America/New_York', 'UTC', 'Asia/Taipei', 'Pacific/Kiritimati'].map(TZ => {
    const r = spawnSync(process.execPath, ['--input-type=module', '-e', script], { env: { ...process.env, TZ }, encoding: 'utf8' })
    assert.equal(r.status, 0, r.stderr)
    return r.stdout
  })
  assert.equal(new Set(outputs).size, 1)
  assert.ok(JSON.parse(outputs[0]).some(s => s.lane === 'mainline-deadline' && s.date === '2026-12-05' && s.hhmm === '0005'))
  assert.equal(taipeiParts(at('2026-12-04T16:30:00Z')).date, '2026-12-05')
})

test('continuity: sleep gaps, clock jumps and backwards clocks never count as awake', () => {
  const limits = { maxGapMs: 5000, skewToleranceMs: 1500 }
  assert.equal(continuity({ wall: 0, mono: 0 }, { wall: 1000, mono: 1000 }, limits), 'OK')
  assert.equal(continuity({ wall: 0, mono: 0 }, { wall: 1_800_000, mono: 1_800_000 }, limits), 'OBSERVATION_GAP')
  assert.equal(continuity({ wall: 0, mono: 0 }, { wall: 1_800_000, mono: 1000 }, limits), 'CLOCK_DISCONTINUITY')
  assert.equal(continuity({ wall: 5000, mono: 0 }, { wall: 4000, mono: 1000 }, limits), 'CLOCK_BACKWARD')
  assert.deepEqual(slotsBetween(compileLanes(lanesDoc).release, at('2026-12-02T10:04:59+08:00'), at('2026-12-02T10:05:00+08:00')).map(s => s.hhmm), ['1005'])
  assert.deepEqual(slotsBetween(compileLanes(lanesDoc).release, at('2026-12-02T10:05:00+08:00'), at('2026-12-02T10:05:01+08:00')), [])
})

// ---- scheduler harness --------------------------------------------------------------------------
function fakeClock(iso) {
  const clock = { wall: at(iso), mono: 1_000_000 }
  return {
    now: () => ({ wall: clock.wall, mono: clock.mono }),
    step: (ms = 1000) => { clock.wall += ms; clock.mono += ms },
    sleep: ms => { clock.wall += ms; clock.mono += ms }, // continuous-clock semantics; caught by the gap rule
    jump: ms => { clock.wall += ms; clock.mono += 1000 },
    set: iso2 => { clock.wall = at(iso2); clock.mono += 1000 },
  }
}
function fakeSpawn() {
  const children = []
  const impl = (command, args, options) => {
    const child = new EventEmitter()
    child.pid = 40000 + children.length
    child.command = command; child.args = args; child.options = options
    child.exit = (code = 0) => child.emit('exit', code, null)
    children.push(child)
    return child
  }
  return { impl, children }
}
function sandbox(t, { profile = 'acceptance', enabled = [...SIX_LANES], flag = true, root } = {}) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'jp109-'))
  t.after(() => fs.rmSync(base, { recursive: true, force: true }))
  const top = root ?? path.join(base, 'Application Support', 'jcv-podcast')
  fs.mkdirSync(path.join(top, 'runtime/podcast/tools'), { recursive: true })
  const config = {
    schema: 'jcv-podcast-macmini-scheduler/v1', profile, lanesFile, executionRoot: path.join(top, 'runtime'),
    stateRoot: path.join(top, 'state/scheduler'), logRoot: path.join(top, 'logs'), enableFlag: path.join(top, 'state/scheduler/ENABLED'),
    tmpDir: path.join(top, 'tmp'), nodeBinary: process.execPath, pythonBinary: '/usr/bin/python3', enabledLanes: enabled,
  }
  if (flag) { fs.mkdirSync(config.stateRoot, { recursive: true }); fs.writeFileSync(config.enableFlag, '') }
  return { base, top, config }
}
const run = (s, clock, n = 1, ms = 1000) => { const out = []; for (let i = 0; i < n; i++) { clock.step(ms); out.push(...s.tick()) } return out }
const started = results => results.filter(r => r.status === 'STARTED').map(r => `${r.lane}@${r.slot}`)

test('normal Wednesday: postclose 15:01 launches once with Taipei env; drive-receive held; release on 5-minute boundary', t => {
  const { config } = sandbox(t)
  const clock = fakeClock('2026-12-02T15:00:57+08:00')
  const spawn = fakeSpawn()
  const s = createScheduler({ config, lanesDoc, clock, spawnImpl: spawn.impl, groupAliveImpl: () => false })
  assert.deepEqual(started(run(s, clock, 6)), ['postclose@2026-12-02T15:01:00+08:00'])
  const child = spawn.children[0]
  assert.equal(child.options.detached, true)
  assert.equal(child.options.env.TZ, 'Asia/Taipei')
  assert.equal(child.options.env.PODCAST_DISABLE_DESKTOP_ALERT, '1')
  assert.equal(child.options.cwd, path.join(config.executionRoot, 'podcast'))
  assert.deepEqual(child.args, [path.join(config.executionRoot, 'podcast/tools/run-temporary-vm-lane.mjs'), '--mode', 'production-vm', 'postclose'])
  child.exit(0)
  const result = JSON.parse(fs.readFileSync(path.join(config.stateRoot, 'slots/postclose/2026-12-02/1501.result.json'), 'utf8'))
  assert.equal(result.status, 'COMPLETED')
  assert.equal(fs.statSync(path.join(config.stateRoot, 'slots/postclose/2026-12-02/1501.result.json')).mode & 0o777, 0o600)
  clock.set('2026-12-02T15:04:58+08:00'); s.tick()
  const out = run(s, clock, 4)
  assert.deepEqual(started(out), ['release@2026-12-02T15:05:00+08:00'])
  assert.ok(s.events.some(e => e.status === 'SKIPPED_HOLD' && e.lane === 'drive-receive' && e.slot === '2026-12-02T15:05:00+08:00'))
  assert.equal(fs.existsSync(path.join(config.stateRoot, 'slots/drive-receive')), false)
})

test('sleep across one or many slots, and waking within the slot minute, never runs the missed slot later', t => {
  const { config } = sandbox(t)
  const clock = fakeClock('2026-12-04T16:05:58+08:00')
  const spawn = fakeSpawn()
  const s = createScheduler({ config, lanesDoc, clock, spawnImpl: spawn.impl, groupAliveImpl: () => false })
  run(s, clock, 1)
  clock.sleep(25 * 60_000) // across 16:10 postclose/biaotai/release slots
  assert.deepEqual(s.tick(), [])
  assert.ok(s.events.some(e => e.type === 'REBASE' && e.reason === 'OBSERVATION_GAP'))
  run(s, clock, 30)
  assert.equal(spawn.children.length, 0)
  clock.set('2026-12-04T16:39:55+08:00'); s.tick()
  clock.sleep(8000) // wakes 16:40:03, same minute as the slot
  assert.deepEqual(s.tick(), [])
  run(s, clock, 10)
  assert.equal(spawn.children.length, 0)
  for (const lane of ['postclose', 'biaotai-preview', 'release']) assert.equal(fs.existsSync(path.join(config.stateRoot, 'slots', lane)), false)
  clock.jump(3600_000) // wall jumps an hour, monotonic does not
  assert.deepEqual(s.tick(), [])
  assert.ok(s.events.some(e => e.reason === 'CLOCK_DISCONTINUITY'))
})

test('restart and concurrent schedulers on one state root launch a slot exactly once', t => {
  const { config } = sandbox(t)
  const clockA = fakeClock('2026-12-04T17:09:59+08:00'); const clockB = fakeClock('2026-12-04T17:09:59+08:00')
  const spawnA = fakeSpawn(); const spawnB = fakeSpawn()
  const a = createScheduler({ config, lanesDoc, clock: clockA, spawnImpl: spawnA.impl, groupAliveImpl: () => false })
  const b = createScheduler({ config, lanesDoc, clock: clockB, spawnImpl: spawnB.impl, groupAliveImpl: () => false })
  const ra = run(a, clockA); const rb = run(b, clockB)
  const total = spawnA.children.length + spawnB.children.length
  assert.equal(total, 3) // release, postclose, biaotai-preview at 17:10 — each once across both
  assert.equal(rb.filter(r => r.status === 'SKIPPED_DUPLICATE').length + ra.filter(r => r.status === 'SKIPPED_DUPLICATE').length, 3)
  for (const c of [...spawnA.children, ...spawnB.children]) c.exit(0)
  // A fresh scheduler whose clock replays 17:10 (restart / manual clock fix) must not relaunch.
  const clockC = fakeClock('2026-12-04T17:09:59+08:00'); const spawnC = fakeSpawn()
  const c = createScheduler({ config, lanesDoc, clock: clockC, spawnImpl: spawnC.impl, groupAliveImpl: () => false })
  run(c, clockC, 3)
  assert.equal(spawnC.children.length, 0)
})

test('lane still running: next slot is claimed as SKIPPED_BUSY and never retried', t => {
  const { config } = sandbox(t, { enabled: ['release'] })
  const clock = fakeClock('2026-12-01T10:04:59+08:00')
  const spawn = fakeSpawn()
  const s = createScheduler({ config, lanesDoc, clock, spawnImpl: spawn.impl, groupAliveImpl: () => false })
  run(s, clock)
  assert.equal(spawn.children.length, 1)
  clock.set('2026-12-01T10:09:59+08:00'); s.tick()
  const out = run(s, clock)
  assert.equal(out[0].status, 'SKIPPED_BUSY')
  spawn.children[0].exit(1)
  assert.equal(JSON.parse(fs.readFileSync(path.join(config.stateRoot, 'slots/release/2026-12-01/1005.result.json'))).status, 'FAILED')
  run(s, clock, 5)
  assert.equal(spawn.children.length, 1)
})

test('kill switch, lane allowlist, late detection and claim write failure all prevent launch', t => {
  const off = sandbox(t, { flag: false })
  const clock = fakeClock('2026-12-01T10:04:59+08:00')
  const spawn = fakeSpawn()
  const s = createScheduler({ config: off.config, lanesDoc, clock, spawnImpl: spawn.impl, groupAliveImpl: () => false })
  run(s, clock)
  assert.ok(s.events.some(e => e.status === 'SKIPPED_SCHEDULER_DISABLED'))
  assert.equal(fs.existsSync(path.join(off.config.stateRoot, 'slots')), false)

  const none = sandbox(t, { enabled: [] })
  const noneClock = fakeClock('2026-12-01T10:04:59+08:00')
  const s2 = createScheduler({ config: none.config, lanesDoc, clock: noneClock, spawnImpl: spawn.impl })
  assert.ok(run(s2, noneClock).every(r => r.status === 'SKIPPED_NOT_ENABLED'))
  assert.equal(spawn.children.length, 0)

  const late = sandbox(t, { enabled: ['release'] })
  const lateClock = fakeClock('2026-12-01T10:04:30+08:00')
  const s3 = createScheduler({ config: { ...late.config, maxGapSeconds: 600, graceSeconds: 60 }, lanesDoc, clock: lateClock, spawnImpl: spawn.impl })
  lateClock.step(120_000); s3.tick()
  assert.ok(s3.events.some(e => e.status === 'SKIPPED_LATE'))

  const full = sandbox(t, { enabled: ['release'] })
  fs.mkdirSync(path.join(full.config.stateRoot, 'slots'), { recursive: true })
  fs.writeFileSync(path.join(full.config.stateRoot, 'slots/release'), 'not a directory') // write failure (disk-full class)
  const fullClock = fakeClock('2026-12-01T10:04:59+08:00')
  const s4 = createScheduler({ config: full.config, lanesDoc, clock: fullClock, spawnImpl: spawn.impl })
  run(s4, fullClock)
  assert.ok(s4.events.some(e => e.status === 'CLAIM_FAILED' && e.lane === 'release'))
  assert.equal(spawn.children.length, 0)
})

test('claim left by an interrupted run is recorded INTERRUPTED_UNKNOWN; an alive orphan blocks the lane until it exits', t => {
  const { config } = sandbox(t, { enabled: ['release'] })
  const dir = path.join(config.stateRoot, 'slots/release/2026-12-01')
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(path.join(dir, '1000.claim.json'), '{}')
  fs.writeFileSync(path.join(dir, '1000.running.json'), JSON.stringify({ child_pid: 99999 }))
  fs.writeFileSync(path.join(dir, '1005.claim.json'), '{}')
  let alive = true
  const spawn = fakeSpawn()
  const clock = fakeClock('2026-12-01T10:09:59+08:00')
  const s = createScheduler({ config, lanesDoc, clock, spawnImpl: spawn.impl, groupAliveImpl: pid => pid === 99999 && alive })
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, '1005.result.json'))).status, 'INTERRUPTED_UNKNOWN')
  assert.ok(s.events.some(e => e.type === 'ORPHAN_STILL_RUNNING'))
  assert.equal(run(s, clock)[0].status, 'SKIPPED_BUSY')
  alive = false
  run(s, clock)
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, '1000.result.json'))).status, 'INTERRUPTED_UNKNOWN')
  assert.equal(spawn.children.length, 0)
})

test('config guards: production refuses snapshot, /Volumes, dev worktree, non-arm64 hosts and extra env; acceptance refuses secrets', t => {
  const { config } = sandbox(t)
  const prod = { ...config, profile: 'production' }
  assert.throws(() => validateConfig(prod, { platform: 'linux', arch: 'x64' }), /PLATFORM_UNSUPPORTED/)
  assert.throws(() => validateConfig({ ...prod, stateRoot: '/Volumes/jcv-prod-snapshot/state' }, { platform: 'darwin', arch: 'arm64' }), /SNAPSHOT_PATH/)
  assert.throws(() => validateConfig({ ...prod, stateRoot: '/Volumes/JCV-Projects/x/state' }, { platform: 'darwin', arch: 'arm64' }), /UNSTABLE_VOLUME/)
  const wt = path.join(config.executionRoot, 'gitwt'); fs.mkdirSync(path.join(wt, '.git'), { recursive: true })
  assert.throws(() => validateConfig({ ...prod, stateRoot: path.join(wt, 'state') }, { platform: 'darwin', arch: 'arm64' }), /DEV_WORKTREE/)
  assert.throws(() => validateConfig({ ...prod, extraEnv: { A: '1' } }, { platform: 'darwin', arch: 'arm64' }), /EXTRA_ENV/)
  assert.throws(() => validateConfig({ ...config, envFile: '/x/pins.env' }), /SECRETS_FORBIDDEN/)
  assert.throws(() => validateConfig({ ...config, enabledLanes: ['postrecord'] }), /LANE_NOT_ALLOWED/)
  assert.throws(() => validateConfig({ ...config, logRoot: path.join(config.stateRoot, 'logs') }), /ROOT_OVERLAP/)
  assert.throws(() => compileLanes({ ...lanesDoc, lanes: { ...lanesDoc.lanes, postrecord: lanesDoc.lanes.release } }), /ALLOWLIST/)
  assert.throws(() => compileLanes({ ...lanesDoc, disabledLanes: [] }), /DISABLED_SET/)
})

test('env file must be owner-only in a safe parent; reserved keys rejected', t => {
  const { base } = sandbox(t)
  const dir = path.join(base, 'private'); fs.mkdirSync(dir, { mode: 0o700 })
  const file = path.join(dir, 'pins.env')
  fs.writeFileSync(file, '# synthetic\nPODCAST_VM_MANIFEST_SHA256=synthetic-not-a-secret\n', { mode: 0o644 })
  fs.chmodSync(file, 0o644)
  assert.throws(() => readEnvFile(file), /UNSAFE/)
  fs.chmodSync(file, 0o600)
  assert.deepEqual(readEnvFile(file), { PODCAST_VM_MANIFEST_SHA256: 'synthetic-not-a-secret' })
  fs.writeFileSync(file, 'PATH=/evil\n')
  assert.throws(() => readEnvFile(file), /INVALID/)
})

// ---- real child processes (fixture commands, fake clock) ----------------------------------------
function fixtureLanes(executionRoot, scripts) {
  const doc = structuredClone(lanesDoc)
  for (const [lane, { script, timeoutSeconds = null }] of Object.entries(scripts)) {
    fs.writeFileSync(path.join(executionRoot, 'podcast/tools', `${lane}-fixture.mjs`), script)
    doc.lanes[lane] = { ...doc.lanes[lane], command: ['{node}', `{root}/podcast/tools/${lane}-fixture.mjs`], timeoutSeconds }
  }
  return doc
}

test('real child under a path with spaces: logs, receipts and env; timeout kills the whole process group', async t => {
  const { config, top } = sandbox(t, { enabled: ['release', 'postclose'] })
  assert.match(top, / /u)
  const marker = path.join(top, 'fixture-out.json')
  const doc = fixtureLanes(config.executionRoot, {
    release: { script: `import fs from 'node:fs'; fs.writeFileSync(${JSON.stringify(marker)}, JSON.stringify({ tz: process.env.TZ, slot: process.env.PODCAST_SCHEDULER_SLOT, cwd: process.cwd(), proxy: Object.keys(process.env).filter(k => /proxy/i.test(k)) })); console.log('fixture-ok')` },
    postclose: { timeoutSeconds: 1, script: `import { spawn } from 'node:child_process'; import fs from 'node:fs'; const g = spawn('/bin/sleep', ['30'], { stdio: 'ignore' }); fs.writeFileSync(${JSON.stringify(path.join(top, 'grandchild.pid'))}, String(g.pid)); setInterval(() => {}, 1000)` },
  })
  const clock = fakeClock('2026-12-02T15:04:59+08:00')
  const s = createScheduler({ config: { ...config, drainSeconds: 1 }, lanesDoc: doc, clock })
  const first = run(s, clock).filter(r => r.status === 'STARTED')
  assert.equal(first.length, 1)
  const ok = await first[0].done
  assert.equal(ok.status, 'COMPLETED')
  assert.equal(ok.descendants_remaining, false)
  const seen = JSON.parse(fs.readFileSync(marker, 'utf8'))
  assert.deepEqual(seen, { tz: 'Asia/Taipei', slot: '2026-12-02T15:05:00+08:00', cwd: fs.realpathSync(path.join(config.executionRoot, 'podcast')), proxy: [] })
  assert.match(fs.readFileSync(path.join(config.logRoot, 'release.out.log'), 'utf8'), /fixture-ok/)
  assert.equal(fs.statSync(path.join(config.logRoot, 'release.out.log')).mode & 0o777, 0o600)

  clock.set('2026-12-02T15:09:59+08:00'); s.tick()
  const timed = run(s, clock).filter(r => r.status === 'STARTED' && r.lane === 'postclose')
  const result = await timed[0].done
  assert.equal(result.status, 'TIMEOUT')
  const grandchild = Number(fs.readFileSync(path.join(top, 'grandchild.pid'), 'utf8'))
  await new Promise(r => setTimeout(r, 200))
  assert.throws(() => process.kill(grandchild, 0), /ESRCH/)
  const logLines = fs.readFileSync(path.join(config.logRoot, 'scheduler.log'), 'utf8')
  assert.match(logLines, /"status":"TIMEOUT"/)
})

test('leader exits but leaves descendants: they are reported and killed; shutdown drains running lanes', async t => {
  const { config, top } = sandbox(t, { enabled: ['release'] })
  const doc = fixtureLanes(config.executionRoot, {
    release: { script: `import { spawn } from 'node:child_process'; import fs from 'node:fs'; const g = spawn('/bin/sleep', ['30'], { stdio: 'ignore' }); g.unref(); fs.writeFileSync(${JSON.stringify(path.join(top, 'leftover.pid'))}, String(g.pid))` },
  })
  const clock = fakeClock('2026-12-02T15:04:59+08:00')
  const s = createScheduler({ config: { ...config, drainSeconds: 1 }, lanesDoc: doc, clock })
  const result = await run(s, clock).find(r => r.status === 'STARTED').done
  assert.equal(result.status, 'COMPLETED')
  assert.equal(result.descendants_remaining, true)
  await new Promise(r => setTimeout(r, 200))
  assert.throws(() => process.kill(Number(fs.readFileSync(path.join(top, 'leftover.pid'), 'utf8')), 0), /ESRCH/)

  const doc2 = fixtureLanes(config.executionRoot, { release: { script: `setInterval(() => {}, 1000)` } })
  const clock2 = fakeClock('2026-12-02T15:09:59+08:00')
  const s2 = createScheduler({ config: { ...config, drainSeconds: 1 }, lanesDoc: doc2, clock: clock2 })
  const running = run(s2, clock2).find(r => r.status === 'STARTED')
  await s2.stop()
  assert.equal((await running.done).status, 'TERMINATED')
})

test('scheduler source has no network or outbound transport', () => {
  const source = fs.readFileSync(path.join(repo, 'podcast/tools/macmini-lane-scheduler.mjs'), 'utf8')
  for (const forbidden of [/from 'node:(net|http|https|dns|tls|dgram)'/u, /\bfetch\(/u, /from '[^']*(send-ops-alert|production-notify|notion|googleapis)[^']*'/iu]) assert.doesNotMatch(source, forbidden)
})

test('launchd candidate: disabled daemon, owner account, no calendar interval, umask 077', () => {
  const plist = fs.readFileSync(path.join(repo, 'deploy/launchd-macmini/com.jcv.podcast.lane-scheduler.plist'), 'utf8')
  assert.match(plist, /<key>Disabled<\/key>\s*<true\/>/u)
  assert.match(plist, /<key>UserName<\/key>\s*<string>chenkuichen<\/string>/u)
  assert.match(plist, /<key>Umask<\/key>\s*<integer>63<\/integer>/u)
  assert.match(plist, /macmini-lane-scheduler\.mjs<\/string>/u)
  assert.doesNotMatch(plist.replaceAll(/<!--[\s\S]*?-->/gu, ''), /StartCalendarInterval|StartInterval/u)
  assert.doesNotMatch(plist, /jcv-prod-snapshot|\/Volumes\//u)
  const example = JSON.parse(fs.readFileSync(path.join(repo, 'deploy/launchd-macmini/scheduler.macmini.example.json'), 'utf8'))
  assert.deepEqual(example.enabledLanes, [])
  assert.doesNotThrow(() => validateConfig(example, { platform: 'darwin', arch: 'arm64' }))
})
