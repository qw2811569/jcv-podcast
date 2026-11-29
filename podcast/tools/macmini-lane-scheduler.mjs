#!/usr/bin/env node
// JP-109 candidate: Mac mini launchd front-end for the six formal P3 lanes.
//
// launchd StartCalendarInterval coalesces missed calendar events and fires them on wake, so it
// cannot replace systemd `Persistent=false`. This foreground scheduler is started once by a single
// launchd label and decides slots itself:
// - Slots are computed in Asia/Taipei (fixed +08:00, verified against tzdata at start), never from
//   the host TZ.
// - A slot fires only if two consecutive observations, both awake and continuous, straddle the slot
//   start. Sleep, launchd restart, clock jumps or observation gaps only rebase the time base; any
//   slot crossed during the gap is never run later (no catch-up).
// - Each lane+Taipei date+slot is claimed atomically (O_EXCL) before launch. A claimed slot is
//   never launched again: busy, late, interrupted and unknown results are not retried.
// - The scheduler does not take business locks; release/postclose keep lockf, Drive keeps flock and
//   production writes keep withProductionLock inside the lane entrypoints.
// Nothing here talks to the network, Drive, Notion or notifications.
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn, spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

export const SIX_LANES = Object.freeze(['release', 'postclose', 'recording-preflight', 'drive-receive', 'biaotai-preview', 'mainline-deadline'])
export const FORBIDDEN_LANES = Object.freeze(['postrecord', '4.3', 'lane-health', 'transcript-drive', 'tuesday-scorecard', 'drive-feed'])
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const TAIPEI_OFFSET_MS = 8 * 3600_000
const DAY_MS = 86_400_000
const RESERVED_ENV = new Set(['PATH', 'HOME', 'TZ', 'TMPDIR', 'USER', 'LOGNAME', 'NODE_OPTIONS'])
const pad = n => String(n).padStart(2, '0')
const sha256 = value => crypto.createHash('sha256').update(value).digest('hex')

export function taipeiParts(ms) {
  const d = new Date(ms + TAIPEI_OFFSET_MS)
  return { date: `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`, weekday: WEEKDAYS[d.getUTCDay()],
    minutes: d.getUTCHours() * 60 + d.getUTCMinutes(), dayStartMs: Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - TAIPEI_OFFSET_MS }
}

// Asia/Taipei has no DST since 1979; refuse to run if the host tzdata disagrees with the fixed offset.
export function assertTaipeiTzData(ms = Date.now()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Taipei', hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date(ms)).map(p => [p.type, p.value]))
  const fixed = taipeiParts(ms)
  if (`${parts.year}-${parts.month}-${parts.day}` !== fixed.date || Number(parts.hour) * 60 + Number(parts.minute) !== fixed.minutes) throw Error('SCHEDULER_TZDATA_UNEXPECTED')
}

const hhmm = text => {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/u.exec(text)
  if (!m) throw Error('SCHEDULER_LANES_TIME_INVALID')
  return Number(m[1]) * 60 + Number(m[2])
}
export function expandDaySpec(entries) {
  if (!Array.isArray(entries) || !entries.length) throw Error('SCHEDULER_LANES_SCHEDULE_INVALID')
  const out = new Set()
  for (const entry of entries) {
    const range = /^(\d\d:\d\d)-(\d\d:\d\d)\/(\d+)$/u.exec(String(entry))
    if (!range) { out.add(hhmm(String(entry))); continue }
    const [from, to, step] = [hhmm(range[1]), hhmm(range[2]), Number(range[3])]
    if (!(step > 0) || to < from) throw Error('SCHEDULER_LANES_SCHEDULE_INVALID')
    for (let m = from; m <= to; m += step) out.add(m)
  }
  return [...out].sort((a, b) => a - b)
}
const minuteLabel = m => `${pad(Math.floor(m / 60))}${pad(m % 60)}`

export function compileLanes(doc) {
  if (doc?.schema !== 'jcv-podcast-macmini-lanes/v1' || doc.timezone !== 'Asia/Taipei' || !doc.lanes || typeof doc.lanes !== 'object') throw Error('SCHEDULER_LANES_INVALID')
  const names = Object.keys(doc.lanes)
  if (names.length !== SIX_LANES.length || SIX_LANES.some(l => !names.includes(l))) throw Error('SCHEDULER_LANES_ALLOWLIST_MISMATCH')
  if (JSON.stringify([...(doc.disabledLanes ?? [])].sort()) !== JSON.stringify([...FORBIDDEN_LANES].sort())) throw Error('SCHEDULER_LANES_DISABLED_SET_MISMATCH')
  const compiled = {}
  for (const lane of SIX_LANES) {
    const spec = doc.lanes[lane]
    const command = spec.command
    if (!Array.isArray(command) || !command.length || command.some(t => typeof t !== 'string' || !t)) throw Error('SCHEDULER_LANES_COMMAND_INVALID')
    if (!['{node}', '{python}'].includes(command[0]) || command.some(t => /\{(?!node\}|python\}|root\})/u.test(t))) throw Error('SCHEDULER_LANES_COMMAND_INVALID')
    if (spec.timeoutSeconds !== null && !(Number.isInteger(spec.timeoutSeconds) && spec.timeoutSeconds > 0)) throw Error('SCHEDULER_LANES_TIMEOUT_INVALID')
    const out = { lane, command, timeoutMs: spec.timeoutSeconds === null ? null : spec.timeoutSeconds * 1000, hold: spec.hold ?? null }
    const schedule = spec.schedule ?? {}
    if (Object.keys(schedule).length !== 1) throw Error('SCHEDULER_LANES_SCHEDULE_INVALID')
    if (schedule.everyMinutes !== undefined) {
      if (!Number.isInteger(schedule.everyMinutes) || schedule.everyMinutes <= 0 || 1440 % schedule.everyMinutes) throw Error('SCHEDULER_LANES_SCHEDULE_INVALID')
      out.every = schedule.everyMinutes
    } else if (schedule.weekly && typeof schedule.weekly === 'object') {
      out.weekly = {}
      for (const [day, entries] of Object.entries(schedule.weekly)) {
        if (!WEEKDAYS.includes(day)) throw Error('SCHEDULER_LANES_SCHEDULE_INVALID')
        out.weekly[day] = expandDaySpec(entries)
      }
    } else throw Error('SCHEDULER_LANES_SCHEDULE_INVALID')
    compiled[lane] = Object.freeze(out)
  }
  return Object.freeze(compiled)
}

export function minutesFor(compiledLane, weekday) {
  if (compiledLane.every) return Array.from({ length: 1440 / compiledLane.every }, (_, i) => i * compiledLane.every)
  return compiledLane.weekly[weekday] ?? []
}

// Slots with prevMs < start <= currMs. Callers only pass continuous awake intervals.
export function slotsBetween(compiledLane, prevMs, currMs) {
  if (!(currMs > prevMs) || currMs - prevMs > 2 * DAY_MS) return []
  const slots = []
  for (let day = taipeiParts(prevMs).dayStartMs; day <= currMs; day += DAY_MS) {
    const { date, weekday } = taipeiParts(day)
    for (const m of minutesFor(compiledLane, weekday)) {
      const atMs = day + m * 60_000
      if (atMs > prevMs && atMs <= currMs) slots.push({ lane: compiledLane.lane, date, hhmm: minuteLabel(m), atMs })
    }
  }
  return slots
}

// wall = Date.now(); mono = process.hrtime in ms. A wall/mono disagreement is a clock jump (or a
// sleep, where hrtime pauses); any gap longer than maxGapMs is treated as sleep/stall regardless of
// whether the monotonic source counts sleep. Either way the host was not observed awake across it.
export function continuity(prev, curr, { maxGapMs, skewToleranceMs }) {
  const wall = curr.wall - prev.wall
  const mono = curr.mono - prev.mono
  if (wall <= 0) return 'CLOCK_BACKWARD'
  if (Math.abs(wall - mono) > skewToleranceMs) return 'CLOCK_DISCONTINUITY'
  if (wall > maxGapMs) return 'OBSERVATION_GAP'
  return 'OK'
}

const realClock = { now: () => ({ wall: Date.now(), mono: Number(process.hrtime.bigint() / 1_000_000n) }) }

const isUnder = (child, parent) => { const rel = path.relative(parent, child); return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel)) }
function hasGitAncestor(target) {
  for (let dir = path.resolve(target); ; dir = path.dirname(dir)) {
    if (fs.existsSync(path.join(dir, '.git'))) return true
    if (path.dirname(dir) === dir) return false
  }
}

export function validateConfig(config, { platform = process.platform, arch = process.arch } = {}) {
  if (config?.schema !== 'jcv-podcast-macmini-scheduler/v1') throw Error('SCHEDULER_CONFIG_INVALID')
  if (!['production', 'acceptance'].includes(config.profile)) throw Error('SCHEDULER_CONFIG_PROFILE_INVALID')
  for (const key of ['lanesFile', 'executionRoot', 'stateRoot', 'logRoot', 'enableFlag', 'nodeBinary', 'pythonBinary', 'tmpDir']) {
    if (typeof config[key] !== 'string' || !path.isAbsolute(config[key]) || path.normalize(config[key]) !== config[key]) throw Error(`SCHEDULER_CONFIG_PATH_INVALID ${key}`)
    if (isUnder(config[key], '/Volumes/jcv-prod-snapshot')) throw Error(`SCHEDULER_CONFIG_SNAPSHOT_PATH ${key}`)
  }
  if (!Array.isArray(config.enabledLanes) || config.enabledLanes.some(l => !SIX_LANES.includes(l))) throw Error('SCHEDULER_CONFIG_LANE_NOT_ALLOWED')
  if (config.profile === 'production') {
    if (platform !== 'darwin' || arch !== 'arm64') throw Error('SCHEDULER_PLATFORM_UNSUPPORTED')
    for (const key of ['executionRoot', 'stateRoot', 'logRoot', 'enableFlag', 'tmpDir']) {
      if (isUnder(config[key], '/Volumes')) throw Error(`SCHEDULER_CONFIG_UNSTABLE_VOLUME ${key}`)
      if (hasGitAncestor(path.dirname(config[key]))) throw Error(`SCHEDULER_CONFIG_DEV_WORKTREE ${key}`)
    }
    if (config.extraEnv) throw Error('SCHEDULER_CONFIG_EXTRA_ENV_FORBIDDEN')
  } else if (config.envFile) throw Error('SCHEDULER_CONFIG_ACCEPTANCE_SECRETS_FORBIDDEN')
  if (config.envFile !== undefined && (typeof config.envFile !== 'string' || !path.isAbsolute(config.envFile))) throw Error('SCHEDULER_CONFIG_PATH_INVALID envFile')
  const roots = ['stateRoot', 'logRoot'].map(k => config[k])
  if (isUnder(roots[0], roots[1]) || isUnder(roots[1], roots[0])) throw Error('SCHEDULER_CONFIG_ROOT_OVERLAP')
  return {
    graceMs: (config.graceSeconds ?? 60) * 1000, maxGapMs: (config.maxGapSeconds ?? 5) * 1000, skewToleranceMs: config.skewToleranceMs ?? 1500,
    logMaxBytes: config.logMaxBytes ?? 5 * 1024 * 1024, drainMs: (config.drainSeconds ?? 30) * 1000,
  }
}

// Secrets stay on the host: owner-only file in a non-group/world-writable parent; values are never logged.
export function readEnvFile(file) {
  const stat = fs.lstatSync(file)
  if (!stat.isFile() || stat.isSymbolicLink() || (stat.mode & 0o077) !== 0 || (process.getuid && stat.uid !== process.getuid())) throw Error('SCHEDULER_ENV_FILE_UNSAFE')
  const parent = fs.lstatSync(path.dirname(file))
  if (!parent.isDirectory() || (parent.mode & 0o022) !== 0) throw Error('SCHEDULER_ENV_FILE_UNSAFE')
  const env = {}
  for (const raw of fs.readFileSync(file, 'utf8').split('\n')) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue
    const m = /^([A-Z][A-Z0-9_]*)=(.*)$/u.exec(line)
    if (!m || RESERVED_ENV.has(m[1])) throw Error('SCHEDULER_ENV_FILE_INVALID')
    env[m[1]] = m[2]
  }
  return env
}

function writeAtomic(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 })
  const temporary = `${file}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`
  fs.writeFileSync(temporary, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600, flag: 'wx' })
  fs.renameSync(temporary, file)
}
const readJson = file => { try { return JSON.parse(fs.readFileSync(file, 'utf8')) } catch { return null } }
const groupAlive = pid => { try { process.kill(-pid, 0); return true } catch (error) { return error.code === 'EPERM' } }

function openRotated(file, maxBytes) {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 })
  try { if (fs.statSync(file).size > maxBytes) fs.renameSync(file, `${file}.1`) } catch (error) { if (error.code !== 'ENOENT') throw error }
  return fs.openSync(file, 'a', 0o600)
}

export function createScheduler({ config, lanesDoc, clock = realClock, spawnImpl = spawn, killImpl = process.kill.bind(process),
  groupAliveImpl = groupAlive, platform, arch } = {}) {
  const limits = validateConfig(config, { platform, arch })
  const compiled = compileLanes(lanesDoc)
  const secrets = config.envFile ? readEnvFile(config.envFile) : {}
  const running = new Map()
  const events = []
  let prev = clock.now()
  let stopping = false
  assertTaipeiTzData(prev.wall)

  const log = (record) => {
    const line = { at: new Date(clock.now().wall).toISOString(), ...record }
    events.push(line)
    try {
      const fd = openRotated(path.join(config.logRoot, 'scheduler.log'), limits.logMaxBytes)
      try { fs.writeSync(fd, `${JSON.stringify(line)}\n`) } finally { fs.closeSync(fd) }
    } catch { /* logging must never launch or block a lane */ }
    return line
  }
  const slotBase = slot => path.join(config.stateRoot, 'slots', slot.lane, slot.date, slot.hhmm)
  const slotIso = slot => `${slot.date}T${slot.hhmm.slice(0, 2)}:${slot.hhmm.slice(2)}:00+08:00`
  const finish = (slot, result) => {
    const record = { schema: 'jcv-podcast-macmini-lane-result/v1', lane: slot.lane, slot: slotIso(slot), scheduler_pid: process.pid,
      external_writes_verified: false, ...result }
    try {
      writeAtomic(`${slotBase(slot)}.result.json`, record)
      writeAtomic(path.join(config.stateRoot, 'lanes', slot.lane, 'latest.json'), record)
    } catch (error) { log({ type: 'RESULT_WRITE_FAILED', lane: slot.lane, slot: slotIso(slot), code: error.code ?? 'ERROR' }) }
    log({ type: 'LANE_RESULT', lane: slot.lane, slot: slotIso(slot), status: record.status, exit_code: record.exit_code ?? null })
    return record
  }

  const childEnv = slot => ({
    ...secrets, ...(config.profile === 'acceptance' ? config.extraEnv ?? {} : {}),
    HOME: config.home ?? os.homedir(), USER: os.userInfo().username, LOGNAME: os.userInfo().username, TZ: 'Asia/Taipei', LANG: 'en_US.UTF-8',
    TMPDIR: config.tmpDir, PATH: [...new Set([path.dirname(config.nodeBinary), path.dirname(config.pythonBinary), '/usr/bin', '/bin', '/usr/sbin', '/sbin'])].join(':'),
    PODCAST_NODE_BIN: config.nodeBinary, PODCAST_DISABLE_DESKTOP_ALERT: '1', PODCAST_NOTIFY_ISOLATE_SECONDARY: '1', PYTHONDONTWRITEBYTECODE: '1',
    PODCAST_SCHEDULER_LANE: slot.lane, PODCAST_SCHEDULER_SLOT: slotIso(slot),
  })

  function launch(slot) {
    const lane = compiled[slot.lane]
    const argv = lane.command.map(t => t.replaceAll('{node}', config.nodeBinary).replaceAll('{python}', config.pythonBinary).replaceAll('{root}', config.executionRoot))
    const startedAt = clock.now().wall
    let out, err, child
    try {
      out = openRotated(path.join(config.logRoot, `${slot.lane}.out.log`), limits.logMaxBytes)
      err = openRotated(path.join(config.logRoot, `${slot.lane}.err.log`), limits.logMaxBytes)
      child = spawnImpl(argv[0], argv.slice(1), { cwd: path.join(config.executionRoot, 'podcast'), env: childEnv(slot), detached: true, stdio: ['ignore', out, err] })
    } catch (error) {
      for (const fd of [out, err]) if (fd !== undefined) fs.closeSync(fd)
      return finish(slot, { status: 'SPAWN_FAILED', error_code: error.code ?? 'SPAWN_ERROR', started_at: new Date(startedAt).toISOString() })
    }
    const entry = { slot, child, pid: child.pid, timer: null, killTimer: null, reason: null }
    running.set(slot.lane, entry)
    try { writeAtomic(`${slotBase(slot)}.running.json`, { lane: slot.lane, slot: slotIso(slot), child_pid: child.pid ?? null, started_at: new Date(startedAt).toISOString() }) } catch { /* claim already blocks reruns */ }
    log({ type: 'LANE_STARTED', lane: slot.lane, slot: slotIso(slot), pid: child.pid ?? null, argv_sha256: sha256(argv.join('\0')) })
    const terminate = reason => {
      if (entry.reason) return
      entry.reason = reason
      try { killImpl(-entry.pid, 'SIGTERM') } catch { /* already gone */ }
      entry.killTimer = setTimeout(() => { try { killImpl(-entry.pid, 'SIGKILL') } catch { /* gone */ } }, limits.drainMs)
      entry.killTimer.unref?.()
    }
    entry.terminate = terminate
    if (lane.timeoutMs) { entry.timer = setTimeout(() => terminate('TIMEOUT'), lane.timeoutMs); entry.timer.unref?.() }
    entry.done = new Promise(resolve => {
      let settled = false
      const settle = (result) => {
        if (settled) return
        settled = true
        clearTimeout(entry.timer); clearTimeout(entry.killTimer)
        for (const fd of [out, err]) { try { fs.closeSync(fd) } catch { /* closed */ } }
        let descendants = false
        if (entry.pid && groupAliveImpl(entry.pid)) { descendants = true; try { killImpl(-entry.pid, 'SIGKILL') } catch { /* gone */ } }
        running.delete(slot.lane)
        const finishedAt = clock.now().wall
        const status = entry.reason === 'TIMEOUT' ? 'TIMEOUT' : entry.reason === 'SHUTDOWN' ? 'TERMINATED' : result.error_code ? 'SPAWN_FAILED' : result.exit_code === 0 ? 'COMPLETED' : 'FAILED'
        resolve(finish(slot, { status, ...result, descendants_remaining: descendants, started_at: new Date(startedAt).toISOString(),
          finished_at: new Date(finishedAt).toISOString(), duration_ms: finishedAt - startedAt }))
      }
      child.once('error', error => settle({ exit_code: 127, error_code: /^[A-Z_]+$/u.test(error.code ?? '') ? error.code : 'SPAWN_ERROR' }))
      child.once('exit', (code, signal) => settle({ exit_code: code ?? 128, signal: signal ?? null }))
    })
    return { status: 'STARTED', lane: slot.lane, slot: slotIso(slot), done: entry.done }
  }

  function dispatch(slot) {
    const lane = compiled[slot.lane]
    if (!config.enabledLanes.includes(slot.lane)) return { status: 'SKIPPED_NOT_ENABLED', lane: slot.lane }
    if (lane.hold) return log({ type: 'SLOT_SKIPPED', status: 'SKIPPED_HOLD', reason: lane.hold, lane: slot.lane, slot: slotIso(slot) })
    if (!fs.existsSync(config.enableFlag)) return log({ type: 'SLOT_SKIPPED', status: 'SKIPPED_SCHEDULER_DISABLED', lane: slot.lane, slot: slotIso(slot) })
    const now = clock.now().wall
    if (now - slot.atMs > limits.graceMs) return log({ type: 'SLOT_SKIPPED', status: 'SKIPPED_LATE', lane: slot.lane, slot: slotIso(slot) })
    const claim = `${slotBase(slot)}.claim.json`
    try {
      fs.mkdirSync(path.dirname(claim), { recursive: true, mode: 0o700 })
      fs.writeFileSync(claim, `${JSON.stringify({ lane: slot.lane, slot: slotIso(slot), claimed_at: new Date(now).toISOString(), scheduler_pid: process.pid })}\n`, { flag: 'wx', mode: 0o600 })
    } catch (error) {
      if (error.code === 'EEXIST') return log({ type: 'SLOT_SKIPPED', status: 'SKIPPED_DUPLICATE', lane: slot.lane, slot: slotIso(slot) })
      return log({ type: 'SLOT_SKIPPED', status: 'CLAIM_FAILED', code: error.code ?? 'ERROR', lane: slot.lane, slot: slotIso(slot) })
    }
    if (running.has(slot.lane)) return finish(slot, { status: 'SKIPPED_BUSY', busy_with: slotIso(running.get(slot.lane).slot) })
    // Re-check the gates right before launch; a claim without a launch is recorded, never retried.
    if (!fs.existsSync(config.enableFlag) || clock.now().wall - slot.atMs > limits.graceMs) return finish(slot, { status: 'SKIPPED_GATE_CLOSED_AFTER_CLAIM' })
    return launch(slot)
  }

  // A previous scheduler died mid-run: never relaunch; wait for a still-alive orphan group, then record unknown.
  function recoverInterrupted() {
    const today = taipeiParts(prev.wall)
    const dates = [taipeiParts(prev.wall - DAY_MS).date, today.date]
    for (const lane of SIX_LANES) for (const date of dates) {
      const dir = path.join(config.stateRoot, 'slots', lane, date)
      let names = []
      try { names = fs.readdirSync(dir) } catch { continue }
      for (const name of names.filter(n => n.endsWith('.claim.json'))) {
        const label = name.slice(0, -'.claim.json'.length)
        const slot = { lane, date, hhmm: label }
        if (fs.existsSync(`${slotBase(slot)}.result.json`)) continue
        const runningRecord = readJson(`${slotBase(slot)}.running.json`)
        const pid = runningRecord?.child_pid
        if (Number.isInteger(pid) && pid > 1 && groupAliveImpl(pid)) {
          running.set(lane, { slot, pid, orphan: true })
          log({ type: 'ORPHAN_STILL_RUNNING', lane, slot: slotIso(slot), pid })
        } else finish(slot, { status: 'INTERRUPTED_UNKNOWN', launched: Boolean(runningRecord) })
      }
    }
  }
  function pollOrphans() {
    for (const [lane, entry] of running) {
      if (entry.orphan && !groupAliveImpl(entry.pid)) { running.delete(lane); finish(entry.slot, { status: 'INTERRUPTED_UNKNOWN', launched: true, orphan_exited: true }) }
    }
  }

  function tick() {
    const curr = clock.now()
    const last = prev
    prev = curr
    if (stopping) return []
    pollOrphans()
    const state = continuity(last, curr, limits)
    if (state !== 'OK') { log({ type: 'REBASE', reason: state, gap_ms: curr.wall - last.wall }); return [] }
    const results = []
    for (const lane of SIX_LANES) for (const slot of slotsBetween(compiled[lane], last.wall, curr.wall)) results.push(dispatch(slot))
    return results
  }

  async function stop() {
    stopping = true
    const pending = []
    for (const entry of running.values()) if (!entry.orphan) { entry.terminate('SHUTDOWN'); pending.push(entry.done) }
    await Promise.all(pending)
    log({ type: 'SCHEDULER_STOPPED' })
  }

  recoverInterrupted()
  log({ type: 'SCHEDULER_STARTED', profile: config.profile, enabled_lanes: config.enabledLanes, enable_flag_present: fs.existsSync(config.enableFlag) })
  return { tick, stop, running, events, limits, compiled }
}

export function planSlots(lanesDoc, fromMs, toMs) {
  const compiled = compileLanes(lanesDoc)
  const out = []
  for (let start = fromMs; start < toMs; start += DAY_MS) {
    const end = Math.min(toMs, start + DAY_MS)
    for (const lane of SIX_LANES) out.push(...slotsBetween(compiled[lane], start - 1, end - 1))
  }
  return out.sort((a, b) => a.atMs - b.atMs || a.lane.localeCompare(b.lane))
}

function acquireInstanceLock(stateRoot) {
  fs.mkdirSync(stateRoot, { recursive: true, mode: 0o700 })
  const file = path.join(stateRoot, 'scheduler.pid')
  const holder = Number(fs.existsSync(file) ? fs.readFileSync(file, 'utf8').trim() : NaN)
  if (Number.isInteger(holder) && holder > 1 && holder !== process.pid) {
    // Alive and really this scheduler (a reused PID running something else is a stale file).
    const ps = spawnSync('/bin/ps', ['-p', String(holder), '-o', 'command='], { encoding: 'utf8' })
    if (ps.status === 0 && /macmini-lane-scheduler\.mjs/u.test(ps.stdout)) throw Error('SCHEDULER_ALREADY_RUNNING')
  }
  const temporary = `${file}.${process.pid}.tmp`
  fs.writeFileSync(temporary, `${process.pid}\n`, { mode: 0o600, flag: 'wx' })
  fs.renameSync(temporary, file)
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.umask(0o077)
  const args = process.argv.slice(2)
  const value = flag => { const i = args.indexOf(flag); return i >= 0 ? args[i + 1] : undefined }
  try {
    if (args.includes('--plan')) {
      const lanesDoc = JSON.parse(fs.readFileSync(value('--lanes'), 'utf8'))
      for (const slot of planSlots(lanesDoc, Date.parse(value('--from')), Date.parse(value('--to')))) console.log(`${slot.date} ${taipeiParts(slot.atMs).weekday} ${slot.hhmm} ${slot.lane}${compileLanes(lanesDoc)[slot.lane].hold ? ' (hold)' : ''}`)
    } else {
      const config = JSON.parse(fs.readFileSync(value('--config'), 'utf8'))
      const lanesDoc = JSON.parse(fs.readFileSync(config.lanesFile, 'utf8'))
      if (args.includes('--check')) {
        validateConfig(config); compileLanes(lanesDoc); assertTaipeiTzData()
        console.log(JSON.stringify({ status: 'CONFIG_OK', profile: config.profile, enabled_lanes: config.enabledLanes, enable_flag_present: fs.existsSync(config.enableFlag) }))
      } else {
        acquireInstanceLock(config.stateRoot)
        const scheduler = createScheduler({ config, lanesDoc })
        let timer
        const loop = () => { scheduler.tick(); timer = setTimeout(loop, 1000 - (Date.now() % 1000) + 20) }
        timer = setTimeout(loop, 1000 - (Date.now() % 1000) + 20)
        const shutdown = async () => { clearTimeout(timer); await scheduler.stop(); process.exit(0) }
        process.once('SIGTERM', shutdown)
        process.once('SIGINT', shutdown)
      }
    }
  } catch (error) {
    console.error(/^SCHEDULER_[A-Z_]+(?: [a-zA-Z]+)?$/u.test(error.message) ? error.message : 'SCHEDULER_START_FAILED')
    process.exitCode = 2
  }
}
