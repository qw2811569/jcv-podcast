// Core runtime helpers for post-close-trigger.mjs.
// Pure JS replacements for inline Python/Perl utilities (timestamps, dates,
// atomic writes, fd-9-inheriting subprocess runner, detached deadline supervisor).
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { performance } from 'node:perf_hooks'
import { POSTCLOSE_RESULT_FILE_ENV, readPostcloseStepResult } from '../postclose-step-result.mjs'

export const BASELINE_PYTHON_BIN = '/usr/bin/python3'
const DEADLINE_CHILD_PATH = path.join(path.dirname(fileURLToPath(import.meta.url)), 'deadline-child.mjs')
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/u
const ZH_WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六']
const EN_WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

// Anchor monotonic hrtime to wall-clock epoch once at module load so seconds
// and 6-digit UTC microseconds always come from the same clock.
const WALL_CLOCK_ANCHOR_NS = BigInt(Date.now()) * 1_000_000n - process.hrtime.bigint()

/**
 * @typedef {ReturnType<typeof createContext>} PostCloseContext
 * @typedef {{ dir: string, filePath: string, ownedDir: boolean }} StepResultHandle
 * @typedef {{ filePath: string, fd: number | null }} MergedCaptureFile
 * @typedef {{
 *   rc: number,
 *   stdout: string,
 *   stderr: string,
 *   combined: string,
 *   deadlineKilled: boolean,
 *   stepResult: Record<string, any> | null,
 *   spawnError: Error | null,
 * }} RunCommandResult
 * @typedef {{
 *   ctx?: PostCloseContext | null,
 *   cwd?: string,
 *   env?: NodeJS.ProcessEnv,
 *   logPath?: string | null,
 *   timeoutSec?: number | null,
 *   detached?: boolean,
 *   capture?: boolean,
 *   mergeOutput?: boolean,
 *   useStepResultFile?: boolean,
 * }} RunCommandOptions
 */

export class PostCloseExit extends Error {
  /** @param {number} exitCode */
  constructor(exitCode) {
    super(`POSTCLOSE_EXIT_${exitCode}`)
    this.exitCode = exitCode
  }
}

/** @param {string} filePath */
export function isExecutable(filePath) {
  try {
    fs.accessSync(filePath, fs.constants.X_OK)
    return true
  } catch {
    return false
  }
}

/** @param {string} target */
export function isRegularFileFollow(target) {
  try {
    return fs.statSync(target).isFile()
  } catch {
    return false
  }
}

/** @param {string} target */
export function existsFollow(target) {
  return fs.existsSync(target)
}

/** @param {string} target */
export function existsOrSymlink(target) {
  try {
    fs.lstatSync(target)
    return true
  } catch {
    return false
  }
}

/** @param {string} target */
export function isSymlink(target) {
  try {
    return fs.lstatSync(target).isSymbolicLink()
  } catch {
    return false
  }
}

/** @param {number} fd */
export function hasOpenFd(fd) {
  try {
    return fs.fstatSync(fd).isFile()
  } catch {
    return false
  }
}

export function utcIsoSeconds(date = new Date()) {
  return `${date.toISOString().slice(0, 19)}Z`
}

/** @param {Date | null} [date] */
export function utcIsoNow(date = null) {
  // Match Python datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"):
  // omit fractional seconds only when microseconds == 0; otherwise emit 6 digits.
  if (date !== null) {
    const ms = date.getUTCMilliseconds()
    const base = date.toISOString().slice(0, 19)
    return ms === 0 ? `${base}Z` : `${base}.${String(ms * 1000).padStart(6, '0')}Z`
  }
  if (process.env.REPLAY_EPOCH) {
    const now = new Date()
    const ms = now.getUTCMilliseconds()
    const base = now.toISOString().slice(0, 19)
    return ms === 0 ? `${base}Z` : `${base}.${String(ms * 1000).padStart(6, '0')}Z`
  }
  const nowNs = WALL_CLOCK_ANCHOR_NS + process.hrtime.bigint()
  const totalMicrosSinceEpoch = nowNs / 1000n
  const epochMs = Number(totalMicrosSinceEpoch / 1000n)
  const microsInSecond = Number(((totalMicrosSinceEpoch % 1_000_000n) + 1_000_000n) % 1_000_000n)
  const base = new Date(epochMs).toISOString().slice(0, 19)
  return microsInSecond === 0 ? `${base}Z` : `${base}.${String(microsInSecond).padStart(6, '0')}Z`
}

export function utcCompactNow(date = new Date()) {
  /** @param {number} n */
  const pad = (n) => String(n).padStart(2, '0')
  return `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}T`
    + `${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}Z`
}

/**
 * @param {Date} [date]
 * @param {string | undefined} [timeZone]
 */
export function zonedParts(date = new Date(), timeZone = undefined) {
  /** @type {Intl.DateTimeFormatOptions} */
  const options = {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    weekday: 'short',
    hourCycle: 'h23',
    ...(timeZone ? { timeZone } : {}),
  }
  const formatter = new Intl.DateTimeFormat('en-US', options)
  const map = Object.fromEntries(formatter.formatToParts(date).map((part) => [part.type, part.value]))
  const year = Number(map.year)
  const month = Number(map.month)
  const day = Number(map.day)
  const hour = Number(map.hour === '24' ? '0' : map.hour)
  const minute = Number(map.minute)
  const second = Number(map.second)
  const dow = EN_WEEKDAYS.indexOf(map.weekday)
  const isoWeekday = dow === 0 ? 7 : dow
  const isoDate = `${map.year}-${map.month}-${map.day}`
  return {
    year,
    month,
    day,
    hour,
    minute,
    second,
    dow,
    isoWeekday,
    isoDate,
    ymStr: isoDate,
    hmsStr: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:${String(second).padStart(2, '0')}`,
  }
}

export function taipeiParts(date = new Date()) {
  return zonedParts(date, 'Asia/Taipei')
}

export function resolveEffectiveTimeZone(env = process.env) {
  return env.TZ || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
}

/**
 * @param {Date} date
 * @param {NodeJS.ProcessEnv} [env]
 */
export function formatTimeZoneAbbr(date, env = process.env) {
  const tz = resolveEffectiveTimeZone(env)
  if (tz === 'Asia/Taipei') return 'CST'
  if (tz === 'UTC' || tz === 'Etc/UTC') return 'UTC'
  const part = new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'short' })
    .formatToParts(date)
    .find((p) => p.type === 'timeZoneName')?.value
  return part || tz
}

export function logStamp(date = new Date(), env = process.env) {
  const tz = resolveEffectiveTimeZone(env)
  const p = zonedParts(date, tz)
  const lc = env.LC_ALL || env.LC_TIME || env.LANG || ''
  // Match macOS/POSIX date '+%a': empty locale (e.g. launchd) formats English weekday.
  const useZh = /^zh/iu.test(lc)
  const weekday = (useZh ? ZH_WEEKDAYS : EN_WEEKDAYS)[p.dow] ?? EN_WEEKDAYS[p.dow]
  const tzAbbr = formatTimeZoneAbbr(date, env)
  return `${p.isoDate}(${weekday}) ${p.hmsStr} ${tzAbbr}`
}

/**
 * @param {unknown} value
 * @returns {value is string}
 */
export function isValidIsoDate(value) {
  if (typeof value !== 'string' || !ISO_DATE_RE.test(value)) return false
  const parsed = new Date(`${value}T00:00:00Z`)
  if (Number.isNaN(parsed.getTime())) return false
  return parsed.toISOString().slice(0, 10) === value
}

/**
 * @param {string} iso
 * @param {number} days
 */
export function addIsoDays(iso, days) {
  if (!isValidIsoDate(iso)) throw new Error(`Invalid ISO date: ${iso}`)
  const parsed = new Date(`${iso}T00:00:00Z`)
  parsed.setUTCDate(parsed.getUTCDate() + days)
  return parsed.toISOString().slice(0, 10)
}

/** @param {string} todayIso */
export function computeWeekWindow(todayIso) {
  if (!isValidIsoDate(todayIso)) throw new Error(`Invalid ISO date: ${todayIso}`)
  const d = new Date(`${todayIso}T00:00:00Z`)
  const pythonWeekday = (d.getUTCDay() + 6) % 7 // Mon=0 ... Sun=6
  const monday = addIsoDays(todayIso, -pythonWeekday)
  const lastFriday = addIsoDays(monday, -3)
  return { monday, lastFriday }
}

/** @param {unknown} episodeArg */
export function parseEpisodeNumber(episodeArg) {
  const match = /^ep(\d+)$/u.exec(String(episodeArg ?? ''))
  return match ? Number(match[1]) : NaN
}

/**
 * @param {string} targetPath
 * @param {unknown} payload
 */
export function atomicWriteJson(targetPath, payload) {
  fs.mkdirSync(path.dirname(targetPath), { recursive: true })
  const temporary = path.join(path.dirname(targetPath), `${path.basename(targetPath)}.tmp-${process.pid}`)
  try {
    fs.writeFileSync(temporary, `${JSON.stringify(payload, null, 2)}\n`, 'utf8')
    fs.renameSync(temporary, targetPath)
  } catch (error) {
    try { fs.rmSync(temporary, { force: true }) } catch {}
    throw error
  }
}

/**
 * @param {PostCloseContext} ctx
 * @param {string} text
 */
export function appendLog(ctx, text) {
  try {
    fs.mkdirSync(path.dirname(ctx.logPath), { recursive: true })
    fs.appendFileSync(ctx.logPath, text, 'utf8')
    return true
  } catch {
    return false
  }
}

/**
 * @param {PostCloseContext} ctx
 * @param {string} line
 */
export function logLine(ctx, line) {
  return appendLog(ctx, `${line}\n`)
}

/** @param {string} filePath */
export function sha256File(filePath) {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex')
}

/**
 * @param {PostCloseContext | null} [ctx]
 * @returns {StepResultHandle | null}
 */
export function createStepResultPath(ctx = null) {
  if (ctx?.stepsDir) {
    try {
      fs.mkdirSync(ctx.stepsDir, { recursive: true })
      ctx.stepSeq = (ctx.stepSeq ?? 0) + 1
      const filePath = path.join(ctx.stepsDir, `${ctx.runId}-${ctx.stepSeq}.json`)
      return { dir: ctx.stepsDir, filePath, ownedDir: false }
    } catch (error) {
      try {
        const msg = error instanceof Error ? error.message : String(error)
        logLine(ctx, `POSTCLOSE_RESULT_DIR_FAILED ${msg}`)
      } catch {}
      return null
    }
  }
  try {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'postclose-res-'))
    return { dir, filePath: path.join(dir, 'result.json'), ownedDir: true }
  } catch {
    return null
  }
}

/** @param {StepResultHandle | null | undefined} handle */
export function cleanupStepResultPath(handle) {
  if (!handle) return
  try {
    if (handle.ownedDir && handle.dir) {
      fs.rmSync(handle.dir, { recursive: true, force: true })
    } else if (handle.filePath) {
      fs.rmSync(handle.filePath, { force: true })
    }
  } catch {
    // Ignore cleanup errors for ephemeral result files.
  }
}

/**
 * @param {PostCloseContext | null} ctx
 * @returns {MergedCaptureFile | null}
 */
function openMergedCaptureFile(ctx) {
  const candidates = []
  if (ctx?.stepsDir) candidates.push(ctx.stepsDir)
  candidates.push(os.tmpdir())
  for (const dir of candidates) {
    try {
      fs.mkdirSync(dir, { recursive: true })
      const filePath = path.join(dir, `cap-${process.pid}-${process.hrtime.bigint()}.out`)
      const fd = fs.openSync(filePath, 'w+', 0o600)
      return { filePath, fd }
    } catch {
      // Try next directory.
    }
  }
  return null
}

/**
 * @param {Array<'ignore' | 'pipe' | number>} base3
 * @param {{ inheritLockFd?: boolean, extraFd3?: 'pipe' | null }} [opts]
 * @returns {import('node:child_process').StdioOptions}
 */
function buildStdio(base3, { inheritLockFd = true, extraFd3 = null } = {}) {
  const passLockFd9 = inheritLockFd && hasOpenFd(9)
  if (!passLockFd9 && extraFd3 === null) {
    return base3
  }
  return [
    base3[0],
    base3[1],
    base3[2],
    extraFd3 ?? 'ignore',
    'ignore',
    'ignore',
    'ignore',
    'ignore',
    'ignore',
    passLockFd9 ? 9 : 'ignore',
  ]
}

/** @param {PostCloseContext} ctx */
export function assertParentAlive(ctx) {
  if (ctx?.parentPid && process.ppid !== ctx.parentPid) {
    try {
      logLine(ctx, `POSTCLOSE_PARENT_EXITED parent_pid=${ctx.parentPid} current_ppid=${process.ppid}`)
    } catch {}
    throw new PostCloseExit(143)
  }
}

/**
 * @param {{
 *   podcastDir: string,
 *   targetNodeBin: string,
 *   env?: NodeJS.ProcessEnv,
 *   now?: Date,
 *   pid?: number,
 * }} opts
 */
export function createContext({
  podcastDir,
  targetNodeBin,
  env = process.env,
  now = new Date(),
  pid = process.pid,
}) {
  const logDir = path.join(podcastDir, '.tmp', 'post-close')
  const runsDir = path.join(logDir, 'runs')
  const alertsDir = path.join(logDir, 'alerts')
  const stepsDir = path.join(logDir, 'steps')
  try { fs.mkdirSync(runsDir, { recursive: true }) } catch {}
  try { fs.mkdirSync(alertsDir, { recursive: true }) } catch {}
  try { fs.mkdirSync(stepsDir, { recursive: true }) } catch {}

  const stamp = env.JCV_POSTCLOSE_STAMP || zonedParts(now, resolveEffectiveTimeZone(env)).isoDate
  const runId = env.JCV_POSTCLOSE_RUN_ID || `${utcCompactNow(now)}-${pid}`
  const startedAt = env.JCV_POSTCLOSE_STARTED_AT || utcIsoSeconds(now)
  const startPerfMs = performance.now()
  const shellSecondsRaw = env.JCV_POSTCLOSE_SHELL_SECONDS
  const hasShellSeconds = typeof shellSecondsRaw === 'string' && /^\d+$/u.test(shellSecondsRaw)
  const shellSecondsStart = hasShellSeconds ? Number(shellSecondsRaw) : 0
  const parentPidRaw = env.JCV_POSTCLOSE_PARENT_PID
  const parentPid = typeof parentPidRaw === 'string' && /^\d+$/u.test(parentPidRaw) ? Number(parentPidRaw) : null

  return {
    podcastDir,
    logDir,
    runsDir,
    alertsDir,
    stepsDir,
    stepSeq: 0,
    stamp,
    runId,
    startedAt,
    logPath: path.join(logDir, `${stamp}.log`),
    runReceipt: path.join(runsDir, `${runId}.json`),
    latestReceipt: path.join(logDir, 'latest.json'),
    roundAlertPending: path.join(logDir, 'round-alerts-pending.jsonl'),
    roundAlertSpool: env.JCV_ROUND_ALERT_SPOOL || '',
    parentPid,
    targetNodeBin,
    pythonBin: BASELINE_PYTHON_BIN,
    env,
    nodeVersion: env.JCV_POSTCLOSE_NODE_VERSION || 'unavailable',
    recordingRc: -1,
    releaseRc: -1,
    evaluationRc: -1,
    releaseSkippedAfterDryRunRc: -2,
    recordingReadyMessage: '錄音資料已就緒',
    rawFirstMode: 'first-delivery',
    rawFirstPartialResearch: false,
    partialResearch: false,
    independentRaw: false,
    recordingFallback: false,
    missingBody: '',
    collectKind: '',
    lastStepSource: '',
    activeEpisode: '',
    dow: 0,
    today: '',
    monday: '',
    lastFri: '',
    retryUntil: 0,
    mopsResume: 0,
    startPerfMs,
    elapsedSeconds: () => (hasShellSeconds
      ? Math.floor(shellSecondsStart + process.uptime())
      : Math.floor((performance.now() - startPerfMs) / 1000)),
    exitCode: 0,
  }
}

/**
 * @param {PostCloseContext} ctx
 * @param {Partial<PostCloseContext>} [overrides]
 * @returns {PostCloseContext}
 */
export function createSubContext(ctx, overrides = {}) {
  return {
    ...ctx,
    ...overrides,
  }
}

/**
 * @param {string} file
 * @param {string[]} args
 * @param {RunCommandOptions} [options]
 * @returns {Promise<RunCommandResult>}
 */
export function runCommand(
  file,
  args,
  {
    ctx = null,
    cwd,
    env = process.env,
    logPath = null,
    timeoutSec = null,
    detached = false,
    capture = false,
    mergeOutput = true,
    useStepResultFile = false,
  } = {},
) {
  if (ctx) assertParentAlive(ctx)

  const stepHandle = useStepResultFile ? createStepResultPath(ctx) : null
  /** @type {NodeJS.ProcessEnv} */
  const childEnv = {
    ...env,
    ...(cwd ? { PWD: path.resolve(cwd) } : {}),
    ...(stepHandle ? { [POSTCLOSE_RESULT_FILE_ENV]: stepHandle.filePath } : {}),
  }

  const useDeadlineSupervisor = timeoutSec !== null && timeoutSec > 0
  const spawnFile = useDeadlineSupervisor ? process.execPath : file
  const spawnArgs = useDeadlineSupervisor
    ? [DEADLINE_CHILD_PATH, String(timeoutSec), file, ...args]
    : args
  if (useDeadlineSupervisor) {
    childEnv.JCV_DEADLINE_STATUS_FD = '3'
  }

  return new Promise((resolve, reject) => {
    let deadlineKilled = false
    let settled = false
    /** @type {number | null} */
    let logFd = null
    /** @type {MergedCaptureFile | null} */
    let captureFile = null
    /** @type {Buffer[]} */
    const stdoutChunks = []
    /** @type {Buffer[]} */
    const stderrChunks = []

    if (logPath && !capture) {
      try {
        fs.mkdirSync(path.dirname(logPath), { recursive: true })
        logFd = fs.openSync(logPath, 'a', 0o644)
      } catch {
        logFd = null
      }
    } else if (capture && mergeOutput) {
      captureFile = openMergedCaptureFile(ctx)
    }

    /** @type {Array<'ignore' | 'pipe' | number>} */
    const base3 = logFd !== null
      ? ['ignore', logFd, logFd]
      : captureFile !== null && captureFile.fd !== null
        ? ['ignore', captureFile.fd, captureFile.fd]
        : ['ignore', 'pipe', 'pipe']

    const stdio = buildStdio(base3, {
      inheritLockFd: true,
      extraFd3: useDeadlineSupervisor ? 'pipe' : null,
    })

    /** @type {import('node:child_process').ChildProcess} */
    let child
    try {
      child = spawn(spawnFile, spawnArgs, {
        cwd,
        env: childEnv,
        detached: useDeadlineSupervisor ? false : detached,
        stdio,
      })
    } catch (error) {
      const errObj = error instanceof Error ? error : new Error(String(error))
      if (logFd !== null) {
        try { fs.closeSync(logFd) } catch {}
      }
      if (captureFile !== null) {
        if (captureFile.fd !== null) {
          try { fs.closeSync(captureFile.fd) } catch {}
        }
        try { fs.rmSync(captureFile.filePath, { force: true }) } catch {}
      }
      const stepResult = stepHandle ? readPostcloseStepResult(stepHandle.filePath) : null
      cleanupStepResultPath(stepHandle)
      if (logPath && capture) {
        try { fs.appendFileSync(logPath, `${errObj.message}\n`, 'utf8') } catch {}
      }
      resolve({
        rc: 127,
        stdout: '',
        stderr: errObj.message,
        combined: errObj.message,
        deadlineKilled: false,
        stepResult,
        spawnError: errObj,
      })
      return
    }

    if (logFd !== null) {
      try { fs.closeSync(logFd) } catch {}
      logFd = null
    }
    if (captureFile !== null && captureFile.fd !== null) {
      try { fs.closeSync(captureFile.fd) } catch {}
      captureFile.fd = null
    }

    if (useDeadlineSupervisor && child.stdio?.[3]) {
      let statusBuf = ''
      child.stdio[3].on('data', (chunk) => {
        statusBuf += chunk.toString('utf8')
        if (statusBuf.includes('killed')) deadlineKilled = true
      })
    }
    if (child.stdout) {
      child.stdout.on('data', (chunk) => {
        if (capture) stdoutChunks.push(chunk)
      })
    }
    if (child.stderr) {
      child.stderr.on('data', (chunk) => {
        if (capture) stderrChunks.push(chunk)
      })
    }

    /**
     * @param {number | null} code
     * @param {NodeJS.Signals | null} signal
     * @param {Error | null} [spawnError]
     */
    const finish = (code, signal, spawnError = null) => {
      if (settled) return
      settled = true

      let stdout = ''
      let stderr = ''
      let combined = ''
      if (captureFile !== null) {
        try {
          combined = fs.readFileSync(captureFile.filePath, 'utf8')
          stdout = combined
        } catch {}
        try { fs.rmSync(captureFile.filePath, { force: true }) } catch {}
      } else if (capture) {
        stdout = Buffer.concat(stdoutChunks).toString('utf8')
        stderr = Buffer.concat(stderrChunks).toString('utf8')
        combined = `${stdout}${stderr}`
      }

      const stepResult = stepHandle ? readPostcloseStepResult(stepHandle.filePath) : null
      cleanupStepResultPath(stepHandle)
      if (ctx) {
        try {
          assertParentAlive(ctx)
        } catch (err) {
          reject(err)
          return
        }
      }
      if (logPath && capture && combined) {
        try { fs.appendFileSync(logPath, combined, 'utf8') } catch {}
      }
      let rc
      if (deadlineKilled) {
        rc = 1
      } else if (spawnError) {
        rc = 127
      } else if (typeof code === 'number') {
        rc = code
      } else if (signal) {
        /** @type {Record<string, number | undefined>} */
        const signals = os.constants.signals
        rc = 128 + (signals[signal] ?? 1)
      } else {
        rc = 1
      }
      resolve({ rc, stdout, stderr, combined, deadlineKilled, stepResult, spawnError })
    }

    child.once('error', (error) => finish(127, null, error))
    child.once('close', (code, signal) => finish(code, signal, null))
  })
}

/**
 * @param {string} file
 * @param {string[]} args
 * @param {RunCommandOptions} [options]
 * @returns {Promise<RunCommandResult>}
 */
export async function runQuiet(file, args, options = {}) {
  return runCommand(file, args, { ...options, logPath: null, capture: true })
}
