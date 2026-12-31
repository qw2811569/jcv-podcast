#!/usr/bin/env node
// Detached deadline supervisor for post-close retry attempts.
// Replaces inline Python RETRY_PY: inherits producer.lock fd 9 from the
// orchestrator, spawns the target command in its own session/process group,
// and still SIGKILLs the whole group at deadline even if the orchestrator dies.
import fs from 'node:fs'
import os from 'node:os'
import { spawn } from 'node:child_process'

/** @param {number} fd */
function hasOpenFd(fd) {
  try {
    return fs.fstatSync(fd).isFile()
  } catch {
    return false
  }
}

/**
 * @param {number} fd
 * @param {string} text
 */
function writeSafe(fd, text) {
  try {
    fs.writeSync(fd, text)
  } catch {
    // Parent orchestrator may already be gone (SIGKILL); ignore EPIPE/EBADF.
  }
}

const [, , timeoutRaw, targetFile, ...targetArgs] = process.argv
const timeoutSec = Number(timeoutRaw)
if (!targetFile || !Number.isFinite(timeoutSec) || timeoutSec <= 0) {
  process.exit(2)
}

const inheritFd9 = hasOpenFd(9)
/** @type {import('node:child_process').StdioOptions} */
const stdio = inheritFd9
  ? ['ignore', 1, 2, 'ignore', 'ignore', 'ignore', 'ignore', 'ignore', 'ignore', 9]
  : ['ignore', 1, 2]

let deadlineKilled = false
let settled = false
/** @type {NodeJS.Timeout | null} */
let timer = null

/** @type {import('node:child_process').ChildProcess} */
let child
try {
  child = spawn(targetFile, targetArgs, {
    detached: true,
    stdio,
  })
} catch {
  // Match baseline Python Popen unhandled exception exit code 1.
  process.exit(1)
}

/**
 * @param {number | null} code
 * @param {NodeJS.Signals | null} signal
 * @param {boolean} [spawnError]
 */
const finish = (code, signal, spawnError = false) => {
  if (settled) return
  settled = true
  if (timer) clearTimeout(timer)
  if (deadlineKilled) {
    writeSafe(1, 'POSTCLOSE_DEADLINE_KILLED\n')
    if (process.env.JCV_DEADLINE_STATUS_FD === '3') {
      writeSafe(3, 'killed\n')
    }
    process.exit(1)
  }
  if (spawnError) {
    // Match baseline Python Popen unhandled exception exit code 1.
    process.exit(1)
  }
  if (typeof code === 'number') {
    process.exit(code)
  }
  if (signal) {
    /** @type {Record<string, number | undefined>} */
    const signals = os.constants.signals
    process.exit(128 + (signals[signal] ?? 1))
  }
  process.exit(1)
}

timer = setTimeout(() => {
  deadlineKilled = true
  if (child.pid) {
    try {
      process.kill(-child.pid, 'SIGKILL')
    } catch {
      // Child group may have already exited.
    }
  }
}, timeoutSec * 1000)
timer.unref?.()

child.once('error', () => finish(1, null, true))
child.once('close', (code, signal) => finish(code, signal, false))
