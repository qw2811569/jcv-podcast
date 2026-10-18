#!/usr/bin/env node
// 獨立 watchdog；由 formal runtime verifyLaneGate 後執行，不持 production tick 鎖。
import path from 'node:path'
import { execFile } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { runFridayCardsDeadline } from './lib/friday-cards-deadline.mjs'
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

export function readFridayCardsStatus({ podcastDir, episode, timeoutMs = 15_000 } = {}) {
  return new Promise((resolve, reject) => {
    execFile(process.execPath, [path.join(podcastDir, 'tools/run-friday-cards-job.mjs'), '--check', '--episode', episode],
      { cwd: podcastDir, timeout: timeoutMs, killSignal: 'SIGKILL', maxBuffer: 1024 * 1024, encoding: 'utf8' }, (error, stdout) => {
        if (error?.killed || error?.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER') { reject(Error('FRIDAY_STATUS_TIMEOUT_OR_OVERSIZE')); return }
        try { resolve(JSON.parse(stdout.trim())) } catch { reject(Error('FRIDAY_STATUS_UNAVAILABLE')) }
      })
  })
}

export async function main({ podcastDir = ROOT, now = new Date(), inspect = readFridayCardsStatus, ...options } = {}) {
  return runFridayCardsDeadline({ podcastDir, now, inspect, ...options })
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const result = await main()
    console.log(JSON.stringify(result))
    if (result.alerts?.some(x => x.outcome === 'failed')) process.exitCode = 1
  } catch {
    console.error('FRIDAY_CARDS_DEADLINE_FAILED')
    process.exitCode = 1
  }
}
