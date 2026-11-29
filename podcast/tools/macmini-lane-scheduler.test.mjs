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
  SIX_LANES, FORBIDDEN_LANES, compileLanes, continuity, createScheduler, expandDaySpec, planSlots, prelaunchCheck, readEnvFile,
  slotsBetween, startClockLock, taipeiParts, validateConfig,
} from './macmini-lane-scheduler.mjs'

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const lanesFile = path.join(repo, 'deploy/launchd-macmini/lanes.json')
const lanesDoc = JSON.parse(fs.readFileSync(lanesFile, 'utf8'))
const at = iso => Date.parse(iso)
const python = fs.existsSync('/usr/bin/python3') ? '/usr/bin/python3' : 'python3'

// ---- schedule parity with the v9 systemd timers -------------------------------------------------
function systemdSlots(lane, weekday) {
  const name = `jcv-podcast-${lane}.timer`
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

test('six-lane allowlist and every weekday slot match the v9 systemd timers exactly; macOS entrypoints, no hold', () => {
  const compiled = compileLanes(lanesDoc)
  assert.deepEqual(Object.keys(compiled).sort(), [...SIX_LANES].sort())
  assert.deepEqual([...lanesDoc.disabledLanes].sort(), [...FORBIDDEN_LANES].sort())
  for (const lane of SIX_LANES) for (const day of ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']) {
    const ours = compiled[lane].every ? Array.from({ length: 1440 / compiled[lane].every }, (_, i) => i * compiled[lane].every) : compiled[lane].weekly[day] ?? []
    assert.deepEqual(ours, systemdSlots(lane, day), `${lane} ${day}`)
  }
  for (const lane of SIX_LANES) {
    const files = compiled[lane].command.filter(t => t.startsWith('{root}/')).map(t => t.replace('{root}/', ''))
    for (const file of files) assert.ok(fs.statSync(path.join(repo, file)).isFile(), file)
    assert.ok(!compiled[lane].command.includes('production-vm'), lane)
  }
  assert.ok(compiled['drive-receive'].command.includes('{root}/deploy/drive-candidate-runtime.macmini.json'))
  for (const lane of SIX_LANES.filter(l => l !== 'drive-receive')) assert.deepEqual(compiled[lane].command.slice(2, 4), ['--mode', 'production-macmini'])
  assert.equal(compiled['drive-receive'].timeoutMs, 20 * 60_000)
  assert.throws(() => compileLanes({ ...lanesDoc, lanes: { ...lanesDoc.lanes, release: { ...lanesDoc.lanes.release, hold: 'X' } } }), /HOLD_NOT_SUPPORTED/)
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

const obs = (wall, awake, total) => ({ wall, awake: awake * 1e6, total: total * 1e6 })
test('continuity uses two monotonic clocks: any sleep, even inside the gap tolerance, is never awake', () => {
  const limits = { maxGapMs: 5000, skewToleranceMs: 1500 }
  assert.equal(continuity(obs(0, 0, 0), obs(1000, 1000, 1000), limits), 'OK')
  assert.equal(continuity(obs(0, 0, 0), obs(2000, 1000, 2000), limits), 'HOST_SLEPT') // 1 s sleep, 2 s gap
  assert.equal(continuity(obs(0, 0, 0), obs(1_800_000, 1000, 1_800_000), limits), 'HOST_SLEPT')
  assert.equal(continuity(obs(0, 0, 0), obs(9000, 9000, 9000), limits), 'OBSERVATION_GAP')
  assert.equal(continuity(obs(0, 0, 0), obs(1_800_000, 1000, 1000), limits), 'CLOCK_DISCONTINUITY')
  assert.equal(continuity(obs(5000, 0, 0), obs(4000, 1000, 1000), limits), 'CLOCK_BACKWARD')
  assert.equal(prelaunchCheck(obs(1000, 1000, 1000), obs(1000, 1000, 1000), limits), 'OK')
  assert.equal(prelaunchCheck(obs(1000, 1000, 1000), obs(1200, 1100, 1200), limits), 'HOST_SLEPT')
  assert.deepEqual(slotsBetween(compileLanes(lanesDoc).release, at('2026-12-02T10:04:59+08:00'), at('2026-12-02T10:05:00+08:00')).map(s => s.hhmm), ['1005'])
})

test('macmini-clock helper: real clocks, and the flock admits exactly one scheduler', async t => {
  const once = spawnSync(python, [path.join(repo, 'podcast/tools/lib/macmini-clock.py'), '--once'], { encoding: 'utf8' })
  assert.equal(once.status, 0, once.stderr)
  const value = JSON.parse(once.stdout)
  assert.ok(value.total_ns >= value.awake_ns && value.sleep_ns >= 0)
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jp109-lock-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const lockFile = path.join(dir, 'scheduler.lock')
  const first = await startClockLock({ pythonBinary: python, lockFile })
  const o1 = await first.observe(); const o2 = await first.observe()
  assert.ok(o2.total >= o1.total && o2.awake >= o1.awake && Math.abs(o2.wall - Date.now()) < 5000)
  await assert.rejects(startClockLock({ pythonBinary: python, lockFile }), /SCHEDULER_ALREADY_RUNNING/)
  let lost = false
  const exited = new Promise(r => { first.release(); setTimeout(r, 300) })
  await exited
  const second = await startClockLock({ pythonBinary: python, lockFile, onLost: () => { lost = true } })
  second.release()
  await new Promise(r => setTimeout(r, 300))
  assert.equal(lost, true)
})

// ---- scheduler harness --------------------------------------------------------------------------
function fakeClock(iso) {
  const c = { wall: at(iso), awake: 1e12, total: 1e12 }
  const hooks = []
  return {
    observe: async () => { hooks.shift()?.(c); return { wall: c.wall, awake: c.awake, total: c.total } },
    now: () => ({ wall: c.wall, awake: c.awake, total: c.total }),
    step: (ms = 1000) => { c.wall += ms; c.awake += ms * 1e6; c.total += ms * 1e6 },
    sleep: ms => { c.wall += ms; c.total += ms * 1e6 },
    jump: ms => { c.wall += ms },
    set: iso2 => { const d = at(iso2) - c.wall; c.wall += d; c.awake += d * 1e6; c.total += d * 1e6 },
    onNextObserve: fn => hooks.push(fn),
  }
}
function fakeSpawn() {
  const children = []
  const impl = (command, args, options) => {
    const child = new EventEmitter()
    child.pid = 40000 + children.length
    child.command = command; child.args = args; child.options = options
    child.exit = (code = 0) => { child.emit('exit', code, null); child.emit('close', code, null) }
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
    tmpDir: path.join(top, 'tmp'), nodeBinary: process.execPath, pythonBinary: python.startsWith('/') ? python : '/usr/bin/python3', enabledLanes: enabled,
    minFreeBytes: 1,
  }
  if (flag) { fs.mkdirSync(config.stateRoot, { recursive: true }); fs.writeFileSync(config.enableFlag, '') }
  return { base, top, config }
}
const make = (opts) => createScheduler({ groupAliveImpl: () => false, ...opts, initial: opts.clock.now() })
const run = async (s, clock, n = 1, ms = 1000) => { const out = []; for (let i = 0; i < n; i++) { clock.step(ms); out.push(...await s.tick()) } return out }
const started = results => results.filter(r => r.status === 'STARTED').map(r => `${r.lane}@${r.slot}`)

test('normal Wednesday: postclose/drive launch once with macOS env, outbound deadline and sleep baseline', async t => {
  const { config } = sandbox(t)
  const clock = fakeClock('2026-12-02T15:00:57+08:00')
  const spawn = fakeSpawn()
  const s = make({ config, lanesDoc, clock, spawnImpl: spawn.impl })
  assert.deepEqual(started(await run(s, clock, 6)), ['postclose@2026-12-02T15:01:00+08:00'])
  const child = spawn.children[0]
  const env = child.options.env
  assert.equal(child.options.detached, true)
  assert.deepEqual(child.options.stdio, ['ignore', 'pipe', 'pipe'])
  assert.equal(env.TZ, 'Asia/Taipei')
  assert.equal(env.PODCAST_RUNTIME_MODE, 'production-macmini')
  assert.equal(env.PODCAST_OFFICIAL_RELAY, 'disabled')
  assert.equal(env.PODCAST_OUTBOUND_NOT_AFTER, new Date(at('2026-12-02T15:01:00+08:00') + 240 * 60_000).toISOString())
  assert.match(env.PODCAST_SCHEDULER_SLEEP_BASELINE_NS, /^\d+$/u)
  assert.deepEqual(child.args, [path.join(config.executionRoot, 'podcast/tools/run-temporary-vm-lane.mjs'), '--mode', 'production-macmini', 'postclose'])
  child.exit(0)
  const result = await s.running.get('postclose')?.done ?? JSON.parse(fs.readFileSync(path.join(config.stateRoot, 'slots/postclose/2026-12-02/1501.result.json'), 'utf8'))
  void result
  await new Promise(r => setTimeout(r, 20))
  const saved = JSON.parse(fs.readFileSync(path.join(config.stateRoot, 'slots/postclose/2026-12-02/1501.result.json'), 'utf8'))
  assert.equal(saved.status, 'COMPLETED')
  assert.equal(saved.group_exited, true)
  assert.equal(fs.statSync(path.join(config.stateRoot, 'slots/postclose/2026-12-02/1501.result.json')).mode & 0o777, 0o600)
  clock.set('2026-12-02T15:04:58+08:00'); await s.tick()
  const out = await run(s, clock, 4)
  assert.deepEqual(started(out).sort(), ['drive-receive@2026-12-02T15:05:00+08:00', 'release@2026-12-02T15:05:00+08:00'])
  const drive = spawn.children.find(c => c.options.env.PODCAST_SCHEDULER_LANE === 'drive-receive')
  assert.deepEqual(drive.args, [path.join(config.executionRoot, 'podcast/tools/run-drive-receive-tick.py'), '--runtime-contract', path.join(config.executionRoot, 'deploy/drive-candidate-runtime.macmini.json')])
})

test('sleep across slots (long, 1-second short inside the gap tolerance, same-minute wake) never runs the slot later', async t => {
  const { config } = sandbox(t)
  const clock = fakeClock('2026-12-04T16:05:58+08:00')
  const spawn = fakeSpawn()
  const s = make({ config, lanesDoc, clock, spawnImpl: spawn.impl })
  await run(s, clock, 1)
  clock.sleep(25 * 60_000)
  assert.deepEqual(await s.tick(), [])
  await run(s, clock, 30)
  assert.equal(spawn.children.length, 0)
  clock.set('2026-12-04T16:39:59+08:00'); await s.tick()
  clock.step(500); clock.sleep(1000) // 1 s sleep straddling 16:40:00, observed 1.5 s later
  assert.deepEqual(await s.tick(), [])
  assert.ok(s.events.some(e => e.type === 'REBASE' && e.reason === 'HOST_SLEPT'))
  clock.set('2026-12-04T17:09:55+08:00'); await s.tick()
  clock.sleep(8000)
  assert.deepEqual(await s.tick(), [])
  await run(s, clock, 10)
  assert.equal(spawn.children.length, 0)
  for (const lane of ['postclose', 'biaotai-preview', 'release']) assert.equal(fs.existsSync(path.join(config.stateRoot, 'slots', lane)), false)
  clock.jump(3600_000)
  assert.deepEqual(await s.tick(), [])
  assert.ok(s.events.some(e => e.reason === 'CLOCK_DISCONTINUITY'))
})

test('claim-to-launch recheck: a sleep between claim and launch records the claim and launches nothing', async t => {
  const { config } = sandbox(t, { enabled: ['release'] })
  const clock = fakeClock('2026-12-01T10:04:59+08:00')
  const spawn = fakeSpawn()
  const s = make({ config, lanesDoc, clock, spawnImpl: spawn.impl })
  clock.step(1000)
  clock.onNextObserve(() => {}) // the tick observation itself
  clock.onNextObserve(c => { c.wall += 3000; c.total += 3000 * 1e6 }) // fresh observation after the claim: host slept
  const out = await s.tick()
  assert.equal(out[0].status, 'SKIPPED_PRELAUNCH_RECHECK')
  assert.equal(out[0].reason, 'HOST_SLEPT')
  assert.equal(spawn.children.length, 0)
  assert.ok(fs.existsSync(path.join(config.stateRoot, 'slots/release/2026-12-01/1005.claim.json')))
})

test('restart and concurrent schedulers on one state root launch a slot exactly once', async t => {
  const { config } = sandbox(t)
  const clockA = fakeClock('2026-12-04T17:09:59+08:00'); const clockB = fakeClock('2026-12-04T17:09:59+08:00')
  const spawnA = fakeSpawn(); const spawnB = fakeSpawn()
  const a = make({ config, lanesDoc, clock: clockA, spawnImpl: spawnA.impl })
  const b = make({ config, lanesDoc, clock: clockB, spawnImpl: spawnB.impl })
  const ra = await run(a, clockA); const rb = await run(b, clockB)
  assert.equal(spawnA.children.length + spawnB.children.length, 4) // release, postclose, biaotai-preview, drive-receive at Fri 17:10
  assert.equal([...ra, ...rb].filter(r => r.status === 'SKIPPED_DUPLICATE').length, 4)
  for (const c of [...spawnA.children, ...spawnB.children]) c.exit(0)
  const clockC = fakeClock('2026-12-04T17:09:59+08:00'); const spawnC = fakeSpawn()
  const c = make({ config, lanesDoc, clock: clockC, spawnImpl: spawnC.impl })
  await run(c, clockC, 3)
  assert.equal(spawnC.children.length, 0)
})

test('lane still running: next slot is claimed as SKIPPED_BUSY and never retried', async t => {
  const { config } = sandbox(t, { enabled: ['release'] })
  const clock = fakeClock('2026-12-01T10:04:59+08:00')
  const spawn = fakeSpawn()
  const s = make({ config, lanesDoc, clock, spawnImpl: spawn.impl })
  await run(s, clock)
  assert.equal(spawn.children.length, 1)
  clock.set('2026-12-01T10:09:59+08:00'); await s.tick()
  const out = await run(s, clock)
  assert.equal(out[0].status, 'SKIPPED_BUSY')
  spawn.children[0].exit(1)
  await new Promise(r => setTimeout(r, 20))
  assert.equal(JSON.parse(fs.readFileSync(path.join(config.stateRoot, 'slots/release/2026-12-01/1005.result.json'))).status, 'FAILED')
  await run(s, clock, 5)
  assert.equal(spawn.children.length, 1)
})

test('kill switch, lane allowlist, late detection, low disk and claim write failure all prevent launch', async t => {
  const spawn = fakeSpawn()
  const off = sandbox(t, { flag: false })
  const clock = fakeClock('2026-12-01T10:04:59+08:00')
  const s = make({ config: off.config, lanesDoc, clock, spawnImpl: spawn.impl })
  await run(s, clock)
  assert.ok(s.events.some(e => e.status === 'SKIPPED_SCHEDULER_DISABLED'))
  assert.equal(fs.existsSync(path.join(off.config.stateRoot, 'slots')), false)

  const none = sandbox(t, { enabled: [] })
  const noneClock = fakeClock('2026-12-01T10:04:59+08:00')
  const s2 = make({ config: none.config, lanesDoc, clock: noneClock, spawnImpl: spawn.impl })
  assert.ok((await run(s2, noneClock)).every(r => r.status === 'SKIPPED_NOT_ENABLED'))

  const late = sandbox(t, { enabled: ['release'] })
  const lateClock = fakeClock('2026-12-01T10:04:30+08:00')
  const s3 = make({ config: { ...late.config, maxGapSeconds: 600, graceSeconds: 60 }, lanesDoc, clock: lateClock, spawnImpl: spawn.impl })
  lateClock.step(120_000); await s3.tick()
  assert.ok(s3.events.some(e => e.status === 'SKIPPED_LATE'))

  const low = sandbox(t, { enabled: ['release'] })
  const lowClock = fakeClock('2026-12-01T10:04:59+08:00')
  const s4 = make({ config: { ...low.config, minFreeBytes: 10 }, lanesDoc, clock: lowClock, spawnImpl: spawn.impl, freeBytesImpl: () => 5 })
  await run(s4, lowClock)
  assert.ok(s4.events.some(e => e.status === 'SKIPPED_LOW_DISK'))
  assert.equal(fs.existsSync(path.join(low.config.stateRoot, 'slots')), false)

  const full = sandbox(t, { enabled: ['release'] })
  fs.mkdirSync(path.join(full.config.stateRoot, 'slots'), { recursive: true })
  fs.writeFileSync(path.join(full.config.stateRoot, 'slots/release'), 'not a directory')
  const fullClock = fakeClock('2026-12-01T10:04:59+08:00')
  const s5 = make({ config: full.config, lanesDoc, clock: fullClock, spawnImpl: spawn.impl })
  await run(s5, fullClock)
  assert.ok(s5.events.some(e => e.status === 'CLAIM_FAILED'))
  assert.equal(spawn.children.length, 0)
})

test('interrupted claim -> INTERRUPTED_UNKNOWN; alive orphan blocks the lane, keeps its timeout, and stop() terminates it', async t => {
  const { config } = sandbox(t, { enabled: ['release'] })
  const dir = path.join(config.stateRoot, 'slots/release/2026-12-01')
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(path.join(dir, '1000.claim.json'), '{}')
  fs.writeFileSync(path.join(dir, '1000.running.json'), JSON.stringify({ child_pid: 99999, started_at: new Date(Date.now() - 10_000).toISOString(), timeout_ms: 1000 }))
  fs.writeFileSync(path.join(dir, '1005.claim.json'), '{}')
  let alive = true
  const kills = []
  const spawn = fakeSpawn()
  const clock = fakeClock('2026-12-01T10:09:59+08:00')
  const s = make({ config: { ...config, drainSeconds: 0, reapSeconds: 1 }, lanesDoc, clock, spawnImpl: spawn.impl,
    groupAliveImpl: pid => pid === 99999 && alive, killImpl: (pid, sig) => { kills.push([pid, sig]); if (sig === 'SIGKILL') alive = false } })
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, '1005.result.json'))).status, 'INTERRUPTED_UNKNOWN')
  assert.ok(s.events.some(e => e.type === 'ORPHAN_STILL_RUNNING'))
  const out = await run(s, clock) // supervision applies the original timeout to the orphan group
  assert.deepEqual(kills.map(k => k[1]), ['SIGTERM', 'SIGKILL'])
  assert.equal(kills[0][0], -99999)
  const r = JSON.parse(fs.readFileSync(path.join(dir, '1000.result.json')))
  assert.equal(r.status, 'INTERRUPTED_UNKNOWN'); assert.equal(r.orphan_timeout, true)
  assert.equal(out[0].status, 'STARTED') // lane free again only after the group is confirmed gone
  assert.equal(spawn.children.length, 1)
})

test('config guards run before any write: snapshot, /Volumes, symlinks, approved root, data volume, worktree, platform', t => {
  const { config, base } = sandbox(t)
  const dar = { platform: 'darwin', arch: 'arm64' }
  const approved = path.join(base, 'approved'); fs.mkdirSync(approved, { mode: 0o700 })
  const prod = { ...config, profile: 'production', approvedRoot: fs.realpathSync(approved), dataVolumeProbe: fs.realpathSync(approved),
    executionRoot: path.join(fs.realpathSync(approved), 'runtime'), stateRoot: path.join(fs.realpathSync(approved), 'state'),
    logRoot: path.join(fs.realpathSync(approved), 'logs'), enableFlag: path.join(fs.realpathSync(approved), 'state/ENABLED'),
    tmpDir: path.join(fs.realpathSync(approved), 'tmp'), lanesFile: path.join(fs.realpathSync(approved), 'runtime/deploy/launchd-macmini/lanes.json') }
  if (!fs.realpathSync(base).split(path.sep).some((_, i, a) => fs.existsSync(path.join('/', ...a.slice(0, i + 1), '.git')))) {
    assert.doesNotThrow(() => validateConfig(prod, dar))
  }
  assert.throws(() => validateConfig(prod, { platform: 'linux', arch: 'x64' }), /PLATFORM_UNSUPPORTED/)
  assert.throws(() => validateConfig({ ...prod, approvedRoot: undefined }, dar), /APPROVED_ROOT_REQUIRED/)
  assert.throws(() => validateConfig({ ...prod, stateRoot: '/Volumes/jcv-prod-snapshot/state' }, dar), /SNAPSHOT_PATH/)
  assert.throws(() => validateConfig({ ...prod, stateRoot: path.join(base, 'elsewhere') }, dar), /OUTSIDE_APPROVED_ROOT|SYMLINK/)
  assert.throws(() => validateConfig({ ...prod, dataVolumeProbe: '/dev' }, dar), /NOT_ON_DATA_VOLUME/)
  fs.chmodSync(approved, 0o777)
  assert.throws(() => validateConfig(prod, dar), /APPROVED_ROOT_PERMISSIONS/)
  fs.chmodSync(approved, 0o700)
  const link = path.join(fs.realpathSync(approved), 'linked'); fs.symlinkSync(os.tmpdir(), link)
  assert.throws(() => validateConfig({ ...prod, stateRoot: path.join(link, 'state') }, dar), /SYMLINK_PATH/)
  const wt = path.join(fs.realpathSync(approved), 'gitwt'); fs.mkdirSync(path.join(wt, '.git'), { recursive: true })
  assert.throws(() => validateConfig({ ...prod, stateRoot: path.join(wt, 'state') }, dar), /DEV_WORKTREE/)
  assert.throws(() => validateConfig({ ...prod, extraEnv: { A: '1' } }, dar), /EXTRA_ENV/)
  assert.throws(() => validateConfig({ ...config, envFile: '/x/pins.env' }), /SECRETS_FORBIDDEN/)
  assert.throws(() => validateConfig({ ...config, enabledLanes: ['postrecord'] }), /LANE_NOT_ALLOWED/)
  assert.throws(() => validateConfig({ ...config, logRoot: path.join(config.stateRoot, 'logs') }), /ROOT_OVERLAP/)
  // CLI: an invalid config exits before creating the state root or any lock.
  const bad = { ...config, stateRoot: path.join(base, 'never-created'), enableFlag: path.join(base, 'never-created/ENABLED'), logRoot: path.join(config.stateRoot, '../logs2'), enabledLanes: ['postrecord'] }
  const file = path.join(base, 'bad.json'); fs.writeFileSync(file, JSON.stringify(bad))
  const r = spawnSync(process.execPath, [path.join(repo, 'podcast/tools/macmini-lane-scheduler.mjs'), '--config', file], { encoding: 'utf8' })
  assert.equal(r.status, 2); assert.match(r.stderr, /LANE_NOT_ALLOWED/)
  assert.equal(fs.existsSync(path.join(base, 'never-created')), false)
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
  for (const key of ['PATH', 'PODCAST_OUTBOUND_NOT_AFTER', 'PODCAST_RUNTIME_MODE']) {
    fs.writeFileSync(file, `${key}=x\n`)
    assert.throws(() => readEnvFile(file), /INVALID/)
  }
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
const realMake = opts => createScheduler({ ...opts, initial: opts.clock.now() })

test('real child under a path with spaces: env and receipts; per-run log cap; timeout kills and reaps the whole group', async t => {
  const { config, top } = sandbox(t, { enabled: ['release', 'postclose'] })
  assert.match(top, / /u)
  const marker = path.join(top, 'fixture-out.json')
  const doc = fixtureLanes(config.executionRoot, {
    release: { script: `import fs from 'node:fs'; fs.writeFileSync(${JSON.stringify(marker)}, JSON.stringify({ tz: process.env.TZ, slot: process.env.PODCAST_SCHEDULER_SLOT, mode: process.env.PODCAST_RUNTIME_MODE, cwd: process.cwd(), proxy: Object.keys(process.env).filter(k => /proxy/i.test(k)) })); process.stdout.write('x'.repeat(200000))` },
    postclose: { timeoutSeconds: 1, script: `import { spawn } from 'node:child_process'; import fs from 'node:fs'; const g = spawn('/bin/sleep', ['30'], { stdio: 'ignore' }); fs.writeFileSync(${JSON.stringify(path.join(top, 'grandchild.pid'))}, String(g.pid)); setInterval(() => {}, 1000)` },
  })
  const clock = fakeClock('2026-12-02T15:04:59+08:00')
  const s = realMake({ config: { ...config, drainSeconds: 1, runLogMaxBytes: 1000 }, lanesDoc: doc, clock })
  const first = (await run(s, clock)).filter(r => r.status === 'STARTED')
  assert.equal(first.length, 1)
  const ok = await first[0].done
  assert.equal(ok.status, 'COMPLETED')
  assert.equal(ok.group_exited, true)
  assert.equal(ok.output_bytes, 1000)
  assert.equal(ok.output_dropped_bytes, 199000)
  assert.ok(fs.statSync(path.join(config.logRoot, 'release.out.log')).size <= 1000)
  const seen = JSON.parse(fs.readFileSync(marker, 'utf8'))
  assert.deepEqual(seen, { tz: 'Asia/Taipei', slot: '2026-12-02T15:05:00+08:00', mode: 'production-macmini', cwd: fs.realpathSync(path.join(config.executionRoot, 'podcast')), proxy: [] })
  assert.equal(fs.statSync(path.join(config.logRoot, 'release.out.log')).mode & 0o777, 0o600)

  clock.set('2026-12-02T15:09:59+08:00'); await s.tick()
  const timed = (await run(s, clock)).filter(r => r.status === 'STARTED' && r.lane === 'postclose')
  const result = await timed[0].done
  assert.equal(result.status, 'TIMEOUT')
  assert.equal(result.group_exited, true)
  const grandchild = Number(fs.readFileSync(path.join(top, 'grandchild.pid'), 'utf8'))
  assert.throws(() => process.kill(grandchild, 0), /ESRCH/)
  assert.equal(s.running.has('postclose'), false)
})

test('leader exits leaving descendants: reaped before the lane is free; unreapable group keeps the lane busy', async t => {
  const { config, top } = sandbox(t, { enabled: ['release'] })
  const doc = fixtureLanes(config.executionRoot, {
    release: { script: `import { spawn } from 'node:child_process'; import fs from 'node:fs'; const g = spawn('/bin/sleep', ['30'], { stdio: 'ignore' }); g.unref(); fs.writeFileSync(${JSON.stringify(path.join(top, 'leftover.pid'))}, String(g.pid))` },
  })
  const clock = fakeClock('2026-12-02T15:04:59+08:00')
  const s = realMake({ config: { ...config, drainSeconds: 1 }, lanesDoc: doc, clock })
  const result = await (await run(s, clock)).find(r => r.status === 'STARTED').done
  assert.equal(result.status, 'COMPLETED')
  assert.equal(result.descendants_remaining, true)
  assert.equal(result.group_exited, true)
  assert.throws(() => process.kill(Number(fs.readFileSync(path.join(top, 'leftover.pid'), 'utf8')), 0), /ESRCH/)

  const stuck = sandbox(t, { enabled: ['release'] })
  const spawn = fakeSpawn()
  const clock2 = fakeClock('2026-12-02T15:04:59+08:00')
  const s2 = createScheduler({ config: { ...stuck.config, reapSeconds: 0.2 }, lanesDoc, clock: clock2, spawnImpl: spawn.impl, groupAliveImpl: () => true,
    killImpl: () => {}, initial: clock2.now() })
  const r = (await run(s2, clock2)).find(x => x.status === 'STARTED')
  spawn.children[0].exit(0)
  const res = await r.done
  assert.equal(res.status, 'DESCENDANTS_SURVIVED')
  assert.equal(s2.running.has('release'), true)
})

test('stop drains running lanes and reports zero survivors', async t => {
  const { config } = sandbox(t, { enabled: ['release'] })
  const doc = fixtureLanes(config.executionRoot, { release: { script: `setInterval(() => {}, 1000)` } })
  const clock = fakeClock('2026-12-02T15:09:59+08:00')
  const s = realMake({ config: { ...config, drainSeconds: 1 }, lanesDoc: doc, clock })
  const running = (await run(s, clock)).find(r => r.status === 'STARTED')
  const { survivors } = await s.stop()
  assert.equal(survivors, 0)
  assert.equal((await running.done).status, 'TERMINATED')
  assert.ok(s.events.some(e => e.type === 'SCHEDULER_STOPPED'))
})

test('scheduler source has no network or outbound transport', () => {
  const source = fs.readFileSync(path.join(repo, 'podcast/tools/macmini-lane-scheduler.mjs'), 'utf8')
  for (const forbidden of [/from 'node:(net|http|https|dns|tls|dgram)'/u, /\bfetch\(/u, /from '[^']*(send-ops-alert|production-notify|notion|googleapis)[^']*'/iu]) assert.doesNotMatch(source, forbidden)
})

test('launchd candidate: disabled daemon, owner account, no calendar interval, umask 077; example config validates', t => {
  const plist = fs.readFileSync(path.join(repo, 'deploy/launchd-macmini/com.jcv.podcast.lane-scheduler.plist'), 'utf8')
  assert.match(plist, /<key>Disabled<\/key>\s*<true\/>/u)
  assert.match(plist, /<key>UserName<\/key>\s*<string>chenkuichen<\/string>/u)
  assert.match(plist, /<key>Umask<\/key>\s*<integer>63<\/integer>/u)
  assert.match(plist, /macmini-lane-scheduler\.mjs<\/string>/u)
  assert.doesNotMatch(plist.replaceAll(/<!--[\s\S]*?-->/gu, ''), /StartCalendarInterval|StartInterval/u)
  assert.doesNotMatch(plist, /jcv-prod-snapshot|\/Volumes\//u)
  const example = JSON.parse(fs.readFileSync(path.join(repo, 'deploy/launchd-macmini/scheduler.macmini.example.json'), 'utf8'))
  assert.deepEqual(example.enabledLanes, [])
  assert.equal(example.approvedRoot, '/Users/chenkuichen/Library/Application Support/jcv-podcast')
  for (const key of ['executionRoot', 'stateRoot', 'logRoot', 'enableFlag', 'tmpDir', 'envFile', 'lanesFile']) assert.ok(example[key].startsWith(example.approvedRoot + '/'), key)
})
