#!/usr/bin/env node
// JP-109 candidate: Mac mini launchd front-end for the six formal P3 lanes.
//
// launchd StartCalendarInterval coalesces missed calendar events and fires them on wake, so it
// cannot replace systemd `Persistent=false`. This foreground scheduler is started once by a single
// launchd label and decides slots itself:
// - Slots are computed in Asia/Taipei (fixed +08:00, verified against tzdata at start), never from
//   the host TZ.
// - Every observation reads two monotonic clocks (one stops while the host sleeps, one does not;
//   lib/macmini-clock.py). A slot fires only if two consecutive observations straddle the slot
//   start with no sleep, no wall-clock jump and no gap between them. The same check runs again on a
//   fresh observation after the claim, right before launch. Anything else only rebases the time
//   base; a crossed slot is never run later (no catch-up).
// - Each lane+Taipei date+slot is claimed atomically (O_EXCL) before launch; a claimed slot is never
//   launched again. One scheduler per state root, enforced by an OS flock held by the clock helper.
// - Each run gets its slot, an outbound deadline and the host sleep baseline; lane entrypoints and
//   the notification transport refuse outbound actions after a sleep or past the deadline
//   (lib/outbound-slot-gate.mjs). Business locks stay inside the lane entrypoints.
// Nothing here talks to the network, Drive, Notion or notifications.
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

export const SIX_LANES = Object.freeze(['release', 'postclose', 'recording-preflight', 'drive-receive', 'biaotai-preview', 'mainline-deadline'])
export const FORBIDDEN_LANES = Object.freeze(['postrecord', '4.3', 'lane-health', 'transcript-drive', 'tuesday-scorecard', 'drive-feed'])
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const TAIPEI_OFFSET_MS = 8 * 3600_000
const DAY_MS = 86_400_000
const SLEEP_TOLERANCE_NS = 50_000_000
const RESERVED_ENV = new Set(['PATH', 'HOME', 'TZ', 'TMPDIR', 'USER', 'LOGNAME', 'NODE_OPTIONS', 'PODCAST_RUNTIME_MODE',
  'PODCAST_OFFICIAL_RELAY', 'PODCAST_SCHEDULER_LANE', 'PODCAST_SCHEDULER_SLOT', 'PODCAST_SCHEDULER_SLEEP_BASELINE_NS', 'PODCAST_OUTBOUND_NOT_AFTER'])
const CLOCK_HELPER = path.join(path.dirname(fileURLToPath(import.meta.url)), 'lib/macmini-clock.py')
const pad = n => String(n).padStart(2, '0')
const sha256 = value => crypto.createHash('sha256').update(value).digest('hex')
const delay = ms => new Promise(resolve => setTimeout(resolve, ms))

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
    if (!Number.isInteger(spec.outboundMinutes) || spec.outboundMinutes <= 0 || spec.outboundMinutes > 720) throw Error('SCHEDULER_LANES_OUTBOUND_INVALID')
    if (spec.hold !== undefined) throw Error('SCHEDULER_LANES_HOLD_NOT_SUPPORTED')
    const out = { lane, command, timeoutMs: spec.timeoutSeconds === null ? null : spec.timeoutSeconds * 1000, outboundMs: spec.outboundMinutes * 60_000 }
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

// Observation: wall (ms), awake/total (ns; awake stops during sleep, total does not).
export const sleptNs = o => o.total - o.awake
export function continuity(prev, curr, { maxGapMs, skewToleranceMs }) {
  if (sleptNs(curr) - sleptNs(prev) > SLEEP_TOLERANCE_NS) return 'HOST_SLEPT'
  const wall = curr.wall - prev.wall
  const total = (curr.total - prev.total) / 1e6
  if (wall <= 0) return 'CLOCK_BACKWARD'
  if (Math.abs(wall - total) > skewToleranceMs) return 'CLOCK_DISCONTINUITY'
  if (total > maxGapMs) return 'OBSERVATION_GAP'
  return 'OK'
}

// Claim-to-launch recheck on two observations that may share a millisecond.
export function prelaunchCheck(observed, fresh, { maxGapMs, skewToleranceMs }) {
  if (sleptNs(fresh) - sleptNs(observed) > SLEEP_TOLERANCE_NS) return 'HOST_SLEPT'
  const wall = fresh.wall - observed.wall
  const total = (fresh.total - observed.total) / 1e6
  if (wall < 0) return 'CLOCK_BACKWARD'
  if (Math.abs(wall - total) > skewToleranceMs) return 'CLOCK_DISCONTINUITY'
  if (total > maxGapMs) return 'OBSERVATION_GAP'
  return 'OK'
}

const isUnder = (child, parent) => { const rel = path.relative(parent, child); return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel)) }
function hasGitAncestor(target) {
  for (let dir = path.resolve(target); ; dir = path.dirname(dir)) {
    if (fs.existsSync(path.join(dir, '.git'))) return true
    if (path.dirname(dir) === dir) return false
  }
}
// Every existing component must be a real (non-symlink) entry; missing tails are created later
// beneath a verified ancestor.
function assertNoSymlinkComponents(target, key) {
  for (let p = target; ; p = path.dirname(p)) {
    const stat = fs.lstatSync(p, { throwIfNoEntry: false })
    if (stat?.isSymbolicLink()) throw Error(`SCHEDULER_CONFIG_SYMLINK_PATH ${key}`)
    if (path.dirname(p) === p) break
  }
}

const PATH_KEYS = ['lanesFile', 'executionRoot', 'stateRoot', 'logRoot', 'enableFlag', 'nodeBinary', 'pythonBinary', 'tmpDir']
// Validation reads only; nothing is created before it passes.
export function validateConfig(config, { platform = process.platform, arch = process.arch, getuid = process.getuid?.bind(process) } = {}) {
  if (config?.schema !== 'jcv-podcast-macmini-scheduler/v1') throw Error('SCHEDULER_CONFIG_INVALID')
  if (!['production', 'acceptance'].includes(config.profile)) throw Error('SCHEDULER_CONFIG_PROFILE_INVALID')
  for (const key of [...PATH_KEYS, ...(config.envFile !== undefined ? ['envFile'] : []), ...(config.approvedRoot !== undefined ? ['approvedRoot'] : [])]) {
    if (typeof config[key] !== 'string' || !path.isAbsolute(config[key]) || path.normalize(config[key]) !== config[key]) throw Error(`SCHEDULER_CONFIG_PATH_INVALID ${key}`)
    if (isUnder(config[key], '/Volumes/jcv-prod-snapshot')) throw Error(`SCHEDULER_CONFIG_SNAPSHOT_PATH ${key}`)
    // Data/runtime paths must resolve to themselves; interpreter binaries may be symlinks (e.g. /usr/bin/python3).
    if (!['nodeBinary', 'pythonBinary'].includes(key)) assertNoSymlinkComponents(config[key], key)
  }
  if (!Array.isArray(config.enabledLanes) || config.enabledLanes.some(l => !SIX_LANES.includes(l))) throw Error('SCHEDULER_CONFIG_LANE_NOT_ALLOWED')
  if (config.profile === 'production') {
    if (platform !== 'darwin' || arch !== 'arm64') throw Error('SCHEDULER_PLATFORM_UNSUPPORTED')
    if (typeof config.approvedRoot !== 'string') throw Error('SCHEDULER_CONFIG_APPROVED_ROOT_REQUIRED')
    const root = fs.statSync(config.approvedRoot, { throwIfNoEntry: false })
    if (!root?.isDirectory() || fs.realpathSync(config.approvedRoot) !== config.approvedRoot) throw Error('SCHEDULER_CONFIG_APPROVED_ROOT_INVALID')
    if ((getuid && root.uid !== getuid()) || (root.mode & 0o022) !== 0) throw Error('SCHEDULER_CONFIG_APPROVED_ROOT_PERMISSIONS')
    const probe = config.dataVolumeProbe ?? '/System/Volumes/Data'
    if (root.dev !== fs.statSync(probe).dev) throw Error('SCHEDULER_CONFIG_APPROVED_ROOT_NOT_ON_DATA_VOLUME')
    for (const key of ['lanesFile', 'executionRoot', 'stateRoot', 'logRoot', 'enableFlag', 'tmpDir', ...(config.envFile ? ['envFile'] : [])]) {
      if (isUnder(config[key], '/Volumes')) throw Error(`SCHEDULER_CONFIG_UNSTABLE_VOLUME ${key}`)
      if (!isUnder(config[key], config.approvedRoot)) throw Error(`SCHEDULER_CONFIG_OUTSIDE_APPROVED_ROOT ${key}`)
      if (hasGitAncestor(path.dirname(config[key]))) throw Error(`SCHEDULER_CONFIG_DEV_WORKTREE ${key}`)
    }
    if (config.extraEnv) throw Error('SCHEDULER_CONFIG_EXTRA_ENV_FORBIDDEN')
  } else if (config.envFile) throw Error('SCHEDULER_CONFIG_ACCEPTANCE_SECRETS_FORBIDDEN')
  const roots = ['stateRoot', 'logRoot'].map(k => config[k])
  if (isUnder(roots[0], roots[1]) || isUnder(roots[1], roots[0])) throw Error('SCHEDULER_CONFIG_ROOT_OVERLAP')
  return {
    graceMs: (config.graceSeconds ?? 60) * 1000, maxGapMs: (config.maxGapSeconds ?? 5) * 1000, skewToleranceMs: config.skewToleranceMs ?? 1500,
    logMaxBytes: config.logMaxBytes ?? 5 * 1024 * 1024, runLogMaxBytes: config.runLogMaxBytes ?? 20 * 1024 * 1024,
    minFreeBytes: config.minFreeBytes ?? 2 * 1024 ** 3, drainMs: (config.drainSeconds ?? 30) * 1000, reapMs: (config.reapSeconds ?? 10) * 1000,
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
const freeBytes = dir => { const s = fs.statfsSync(dir); return Number(s.bavail) * Number(s.bsize) }

function openRotated(file, maxBytes) {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 })
  try { if (fs.statSync(file).size > maxBytes) fs.renameSync(file, `${file}.1`) } catch (error) { if (error.code !== 'ENOENT') throw error }
  return fs.openSync(file, 'a', 0o600)
}

export function createScheduler({ config, lanesDoc, clock, spawnImpl = spawn, killImpl = process.kill.bind(process),
  groupAliveImpl = groupAlive, freeBytesImpl = freeBytes, platform, arch, initial } = {}) {
  const limits = validateConfig(config, { platform, arch })
  const compiled = compileLanes(lanesDoc)
  const secrets = config.envFile ? readEnvFile(config.envFile) : {}
  const running = new Map()
  const events = []
  let prev = initial
  let stopping = false
  if (!prev || !Number.isFinite(prev.wall)) throw Error('SCHEDULER_INITIAL_OBSERVATION_REQUIRED')
  assertTaipeiTzData(prev.wall)

  const log = (record) => {
    const line = { at: new Date(Date.now()).toISOString(), ...record }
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

  const childEnv = (slot, observation) => ({
    ...secrets, ...(config.profile === 'acceptance' ? config.extraEnv ?? {} : {}),
    HOME: config.home ?? os.homedir(), USER: os.userInfo().username, LOGNAME: os.userInfo().username, TZ: 'Asia/Taipei', LANG: 'en_US.UTF-8',
    TMPDIR: config.tmpDir, PATH: [...new Set([path.dirname(config.nodeBinary), path.dirname(config.pythonBinary), '/usr/bin', '/bin', '/usr/sbin', '/sbin'])].join(':'),
    PODCAST_NODE_BIN: config.nodeBinary, PODCAST_PYTHON_BIN: config.pythonBinary, PODCAST_DISABLE_DESKTOP_ALERT: '1',
    PODCAST_NOTIFY_ISOLATE_SECONDARY: '1', PYTHONDONTWRITEBYTECODE: '1',
    PODCAST_RUNTIME_MODE: 'production-macmini', PODCAST_OFFICIAL_RELAY: 'disabled',
    PODCAST_SCHEDULER_LANE: slot.lane, PODCAST_SCHEDULER_SLOT: slotIso(slot),
    PODCAST_SCHEDULER_SLEEP_BASELINE_NS: String(Math.max(0, Math.round(sleptNs(observation)))),
    PODCAST_OUTBOUND_NOT_AFTER: new Date(slot.atMs + compiled[slot.lane].outboundMs).toISOString(),
  })

  // Wait until the whole process group is gone (bounded); SIGKILL stragglers. True = group empty.
  async function reapGroup(pid) {
    if (!pid || !groupAliveImpl(pid)) return true
    try { killImpl(-pid, 'SIGKILL') } catch { /* gone */ }
    const deadline = Date.now() + limits.reapMs
    while (Date.now() < deadline) {
      if (!groupAliveImpl(pid)) return true
      await delay(50)
    }
    return !groupAliveImpl(pid)
  }

  function launch(slot, observation) {
    const lane = compiled[slot.lane]
    const argv = lane.command.map(t => t.replaceAll('{node}', config.nodeBinary).replaceAll('{python}', config.pythonBinary).replaceAll('{root}', config.executionRoot))
    const startedAt = Date.now()
    let out, err, child
    try {
      out = openRotated(path.join(config.logRoot, `${slot.lane}.out.log`), limits.logMaxBytes)
      err = openRotated(path.join(config.logRoot, `${slot.lane}.err.log`), limits.logMaxBytes)
      child = spawnImpl(argv[0], argv.slice(1), { cwd: path.join(config.executionRoot, 'podcast'), env: childEnv(slot, observation), detached: true, stdio: ['ignore', 'pipe', 'pipe'] })
    } catch (error) {
      for (const fd of [out, err]) if (fd !== undefined) fs.closeSync(fd)
      return finish(slot, { status: 'SPAWN_FAILED', error_code: error.code ?? 'SPAWN_ERROR', started_at: new Date(startedAt).toISOString() })
    }
    // Per-run cap: output beyond runLogMaxBytes is drained and counted, never written.
    const output = { written: 0, dropped: 0 }
    const sink = fd => chunk => {
      const room = limits.runLogMaxBytes - output.written
      if (room <= 0) { output.dropped += chunk.length; return }
      const part = chunk.length > room ? chunk.subarray(0, room) : chunk
      try { fs.writeSync(fd, part); output.written += part.length } catch { output.dropped += part.length }
      output.dropped += chunk.length - part.length
    }
    child.stdout?.on('data', sink(out))
    child.stderr?.on('data', sink(err))
    const closed = new Promise(r => child.once('close', r))
    const entry = { slot, child, pid: child.pid, timer: null, killTimer: null, reason: null, startedAt, timeoutMs: lane.timeoutMs }
    running.set(slot.lane, entry)
    try { writeAtomic(`${slotBase(slot)}.running.json`, { lane: slot.lane, slot: slotIso(slot), child_pid: child.pid ?? null, started_at: new Date(startedAt).toISOString(), timeout_ms: lane.timeoutMs }) } catch { /* claim already blocks reruns */ }
    log({ type: 'LANE_STARTED', lane: slot.lane, slot: slotIso(slot), pid: child.pid ?? null, argv_sha256: sha256(argv.join('\0')) })
    entry.terminate = reason => {
      if (entry.reason) return
      entry.reason = reason
      try { killImpl(-entry.pid, 'SIGTERM') } catch { /* already gone */ }
      entry.killTimer = setTimeout(() => { try { killImpl(-entry.pid, 'SIGKILL') } catch { /* gone */ } }, limits.drainMs)
      entry.killTimer.unref?.()
    }
    if (lane.timeoutMs) { entry.timer = setTimeout(() => entry.terminate('TIMEOUT'), lane.timeoutMs); entry.timer.unref?.() }
    entry.done = new Promise(resolve => {
      let settled = false
      const settle = async (result) => {
        if (settled) return
        settled = true
        clearTimeout(entry.timer)
        const descendants = Boolean(entry.pid && groupAliveImpl(entry.pid))
        const groupExited = await reapGroup(entry.pid)
        clearTimeout(entry.killTimer)
        await Promise.race([closed, delay(1000)])
        for (const fd of [out, err]) { try { fs.closeSync(fd) } catch { /* closed */ } }
        // The lane stays busy until its group is confirmed empty.
        if (groupExited) running.delete(slot.lane)
        else { entry.orphan = true; entry.reason ??= 'REAP_FAILED' }
        const finishedAt = Date.now()
        const status = !groupExited ? 'DESCENDANTS_SURVIVED' : entry.reason === 'TIMEOUT' ? 'TIMEOUT' : entry.reason === 'SHUTDOWN' ? 'TERMINATED'
          : result.error_code ? 'SPAWN_FAILED' : result.exit_code === 0 ? 'COMPLETED' : 'FAILED'
        resolve(finish(slot, { status, ...result, descendants_remaining: descendants, group_exited: groupExited,
          output_bytes: output.written, output_dropped_bytes: output.dropped,
          started_at: new Date(startedAt).toISOString(), finished_at: new Date(finishedAt).toISOString(), duration_ms: finishedAt - startedAt }))
      }
      child.once('error', error => settle({ exit_code: 127, error_code: /^[A-Z_]+$/u.test(error.code ?? '') ? error.code : 'SPAWN_ERROR' }))
      child.once('exit', (code, signal) => settle({ exit_code: code ?? 128, signal: signal ?? null }))
    })
    return { status: 'STARTED', lane: slot.lane, slot: slotIso(slot), done: entry.done }
  }

  async function dispatch(slot, observed) {
    if (!config.enabledLanes.includes(slot.lane)) return { status: 'SKIPPED_NOT_ENABLED', lane: slot.lane }
    const skip = (status, extra = {}) => log({ type: 'SLOT_SKIPPED', status, lane: slot.lane, slot: slotIso(slot), ...extra })
    if (!fs.existsSync(config.enableFlag)) return skip('SKIPPED_SCHEDULER_DISABLED')
    if (observed.wall - slot.atMs > limits.graceMs) return skip('SKIPPED_LATE')
    let free
    try { free = freeBytesImpl(config.stateRoot) } catch { free = -1 }
    if (!(free >= limits.minFreeBytes)) return skip('SKIPPED_LOW_DISK', { free_bytes: free })
    const claim = `${slotBase(slot)}.claim.json`
    try {
      fs.mkdirSync(path.dirname(claim), { recursive: true, mode: 0o700 })
      fs.writeFileSync(claim, `${JSON.stringify({ lane: slot.lane, slot: slotIso(slot), claimed_at: new Date().toISOString(), scheduler_pid: process.pid })}\n`, { flag: 'wx', mode: 0o600 })
    } catch (error) {
      if (error.code === 'EEXIST') return skip('SKIPPED_DUPLICATE')
      return skip('CLAIM_FAILED', { code: error.code ?? 'ERROR' })
    }
    if (running.has(slot.lane)) return finish(slot, { status: 'SKIPPED_BUSY', busy_with: slotIso(running.get(slot.lane).slot) })
    // Fresh observation right before launch: still awake, continuous, enabled and within grace.
    const fresh = await clock.observe()
    const state = prelaunchCheck(observed, fresh, limits)
    if (state !== 'OK') return finish(slot, { status: 'SKIPPED_PRELAUNCH_RECHECK', reason: state })
    if (!fs.existsSync(config.enableFlag)) return finish(slot, { status: 'SKIPPED_PRELAUNCH_RECHECK', reason: 'SCHEDULER_DISABLED' })
    if (fresh.wall - slot.atMs > limits.graceMs) return finish(slot, { status: 'SKIPPED_PRELAUNCH_RECHECK', reason: 'LATE' })
    return launch(slot, fresh)
  }

  // A previous scheduler died mid-run: never relaunch; supervise a still-alive orphan group
  // (its original timeout still applies), then record unknown.
  function recoverInterrupted() {
    const dates = [taipeiParts(prev.wall - DAY_MS).date, taipeiParts(prev.wall).date]
    for (const lane of SIX_LANES) for (const date of dates) {
      const dir = path.join(config.stateRoot, 'slots', lane, date)
      let names = []
      try { names = fs.readdirSync(dir) } catch { continue }
      for (const name of names.filter(n => n.endsWith('.claim.json'))) {
        const slot = { lane, date, hhmm: name.slice(0, -'.claim.json'.length) }
        if (fs.existsSync(`${slotBase(slot)}.result.json`)) continue
        const runningRecord = readJson(`${slotBase(slot)}.running.json`)
        const pid = runningRecord?.child_pid
        if (Number.isInteger(pid) && pid > 1 && groupAliveImpl(pid)) {
          const startedAt = Date.parse(runningRecord.started_at ?? '')
          running.set(lane, { slot, pid, orphan: true, startedAt: Number.isFinite(startedAt) ? startedAt : Date.now(),
            timeoutMs: runningRecord.timeout_ms ?? compiled[lane].timeoutMs, reason: null })
          log({ type: 'ORPHAN_STILL_RUNNING', lane, slot: slotIso(slot), pid })
        } else finish(slot, { status: 'INTERRUPTED_UNKNOWN', launched: Boolean(runningRecord) })
      }
    }
  }
  async function terminateOrphan(entry, reason) {
    entry.reason ??= reason
    try { killImpl(-entry.pid, 'SIGTERM') } catch { /* gone */ }
    const deadline = Date.now() + limits.drainMs
    while (Date.now() < deadline && groupAliveImpl(entry.pid)) await delay(50)
    return reapGroup(entry.pid)
  }
  async function superviseOrphans() {
    for (const [lane, entry] of running) {
      if (!entry.orphan) continue
      if (!groupAliveImpl(entry.pid)) { running.delete(lane); finish(entry.slot, { status: 'INTERRUPTED_UNKNOWN', launched: true, orphan_exited: true, orphan_reason: entry.reason }); continue }
      if (!entry.reason && entry.timeoutMs && Date.now() - entry.startedAt > entry.timeoutMs) {
        const gone = await terminateOrphan(entry, 'TIMEOUT')
        if (gone) { running.delete(lane); finish(entry.slot, { status: 'INTERRUPTED_UNKNOWN', launched: true, orphan_timeout: true }) }
      }
    }
  }

  async function tick() {
    const curr = await clock.observe()
    const last = prev
    prev = curr
    if (stopping) return []
    await superviseOrphans()
    const state = continuity(last, curr, limits)
    if (state !== 'OK') { log({ type: 'REBASE', reason: state, gap_ms: curr.wall - last.wall }); return [] }
    const results = []
    for (const lane of SIX_LANES) for (const slot of slotsBetween(compiled[lane], last.wall, curr.wall)) results.push(await dispatch(slot, curr))
    return results
  }

  // Stop: terminate every group this scheduler supervises (including orphans) and confirm empty.
  async function stop() {
    stopping = true
    const pending = []
    for (const entry of [...running.values()]) {
      if (entry.orphan) pending.push(terminateOrphan(entry, 'SHUTDOWN').then(gone => { if (gone) { running.delete(entry.slot.lane); finish(entry.slot, { status: 'INTERRUPTED_UNKNOWN', launched: true, orphan_terminated: true }) } return gone }))
      else { entry.terminate('SHUTDOWN'); pending.push(entry.done.then(r => r.group_exited)) }
    }
    const results = await Promise.all(pending)
    const survivors = results.filter(ok => !ok).length
    log({ type: survivors ? 'SCHEDULER_STOP_INCOMPLETE' : 'SCHEDULER_STOPPED', survivors })
    return { survivors }
  }

  // Acceptance only: run one lane now through the same claim/recheck/launch path (no calendar).
  async function runNow(laneName) {
    if (config.profile !== 'acceptance') throw Error('SCHEDULER_RUN_NOW_ACCEPTANCE_ONLY')
    if (!SIX_LANES.includes(laneName)) throw Error('SCHEDULER_CONFIG_LANE_NOT_ALLOWED')
    const observed = await clock.observe()
    const atMs = observed.wall - (observed.wall % 60_000)
    const parts = taipeiParts(atMs)
    return dispatch({ lane: laneName, date: parts.date, hhmm: minuteLabel(parts.minutes), atMs }, observed)
  }

  recoverInterrupted()
  log({ type: 'SCHEDULER_STARTED', profile: config.profile, enabled_lanes: config.enabledLanes, enable_flag_present: fs.existsSync(config.enableFlag) })
  return { tick, stop, runNow, running, events, limits, compiled }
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

// One helper process: holds the scheduler's flock for its whole life and answers clock reads.
// If it exits, the lock is gone and the scheduler must stop.
export function startClockLock({ pythonBinary, lockFile, onLost, spawnImpl = spawn }) {
  return new Promise((resolve, reject) => {
    const child = spawnImpl(pythonBinary, [CLOCK_HELPER, '--lock', lockFile], { stdio: ['pipe', 'pipe', 'ignore'], env: { PATH: '/usr/bin:/bin', PYTHONDONTWRITEBYTECODE: '1' } })
    let buffer = ''
    let locked = false
    const waiters = []
    child.stdout.setEncoding('utf8')
    child.stdout.on('data', chunk => {
      buffer += chunk
      let index
      while ((index = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, index); buffer = buffer.slice(index + 1)
        if (!locked) {
          if (line === 'LOCKED') { locked = true; resolve(api) } else reject(Error(line === 'BUSY' ? 'SCHEDULER_ALREADY_RUNNING' : 'SCHEDULER_LOCK_FAILED'))
          continue
        }
        const [awake, total, wall] = line.split(' ').map(Number)
        waiters.shift()?.resolve({ wall: Math.round(wall / 1e6), awake, total })
      }
    })
    child.once('exit', () => {
      for (const w of waiters.splice(0)) w.reject(Error('SCHEDULER_CLOCK_LOST'))
      if (!locked) reject(Error('SCHEDULER_LOCK_FAILED')); else onLost?.()
    })
    const api = {
      observe: () => new Promise((res, rej) => { waiters.push({ resolve: res, reject: rej }); child.stdin.write('c\n') }),
      release: () => { try { child.stdin.end() } catch { /* gone */ } },
      pid: child.pid,
    }
  })
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.umask(0o077)
  const args = process.argv.slice(2)
  const value = flag => { const i = args.indexOf(flag); return i >= 0 ? args[i + 1] : undefined }
  try {
    if (args.includes('--plan')) {
      const lanesDoc = JSON.parse(fs.readFileSync(value('--lanes'), 'utf8'))
      for (const slot of planSlots(lanesDoc, Date.parse(value('--from')), Date.parse(value('--to')))) console.log(`${slot.date} ${taipeiParts(slot.atMs).weekday} ${slot.hhmm} ${slot.lane}`)
    } else {
      const config = JSON.parse(fs.readFileSync(value('--config'), 'utf8'))
      // Validate (read-only) before creating anything under the configured roots.
      validateConfig(config)
      const lanesDoc = JSON.parse(fs.readFileSync(config.lanesFile, 'utf8'))
      compileLanes(lanesDoc); assertTaipeiTzData()
      if (args.includes('--check')) {
        console.log(JSON.stringify({ status: 'CONFIG_OK', profile: config.profile, enabled_lanes: config.enabledLanes, enable_flag_present: fs.existsSync(config.enableFlag) }))
      } else {
        fs.mkdirSync(config.stateRoot, { recursive: true, mode: 0o700 })
        let scheduler
        let timer
        const clock = await startClockLock({ pythonBinary: config.pythonBinary, lockFile: path.join(config.stateRoot, 'scheduler.lock'),
          onLost: async () => { clearTimeout(timer); console.error('SCHEDULER_CLOCK_LOST'); await scheduler?.stop(); process.exit(3) } })
        scheduler = createScheduler({ config, lanesDoc, clock, initial: await clock.observe() })
        if (value('--run-now')) {
          const started = await scheduler.runNow(value('--run-now'))
          const result = started.done ? await started.done : started
          await scheduler.stop(); clock.release()
          console.log(JSON.stringify({ lane: value('--run-now'), status: result.status, exit_code: result.exit_code ?? null }))
          process.exit(result.status === 'COMPLETED' ? 0 : 1)
        }
        const loop = async () => {
          try { await scheduler.tick() } catch (error) { console.error(/^SCHEDULER_[A-Z_]+$/u.test(error.message) ? error.message : 'SCHEDULER_TICK_FAILED') }
          timer = setTimeout(loop, 1000 - (Date.now() % 1000) + 20)
        }
        timer = setTimeout(loop, 1000 - (Date.now() % 1000) + 20)
        const shutdown = async () => { clearTimeout(timer); const { survivors } = await scheduler.stop(); clock.release(); process.exit(survivors ? 4 : 0) }
        process.once('SIGTERM', shutdown)
        process.once('SIGINT', shutdown)
      }
    }
  } catch (error) {
    console.error(/^SCHEDULER_[A-Z_]+(?: [a-zA-Z]+)?$/u.test(error.message) ? error.message : 'SCHEDULER_START_FAILED')
    process.exitCode = 2
  }
}
