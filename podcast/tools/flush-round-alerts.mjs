#!/usr/bin/env node
// M8：排程結束時把本次執行各步驟記下的跳過摘要合併成一則通知。永遠 exit 0，不擋排程；
// 最多跑 FLUSH_DEADLINE_MS，網路卡住也不會拖住排程結束。這個計時器中斷不了同步 I/O，
// 所以兩個排程入口另外各有 60 秒的外層上限。
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { flushRoundAlertSpool } from './lib/input-tolerance.mjs'

const FLUSH_DEADLINE_MS = 45_000
const defaultPodcastDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

setTimeout(() => {
  console.error(JSON.stringify({ status: 'OPS_ALERT_FLUSH_TIMEOUT', after_ms: FLUSH_DEADLINE_MS }))
  process.exit(0)
}, FLUSH_DEADLINE_MS).unref()

try {
  const { values } = parseArgs({
    args: process.argv.slice(2),
    strict: true,
    allowPositionals: false,
    options: {
      spool: { type: 'string' },
      pending: { type: 'string' },
      label: { type: 'string' },
      'podcast-dir': { type: 'string' },
    },
  })
  if (!values.spool) {
    console.error(JSON.stringify({ status: 'OPS_ALERT_FLUSH_SKIPPED', reason: 'NO_SPOOL' }))
  } else {
    const result = await flushRoundAlertSpool({
      spoolPath: values.spool,
      pendingPath: values.pending ?? null,
      runLabel: values.label ?? 'unknown',
      podcastDir: values['podcast-dir'] ? path.resolve(values['podcast-dir']) : defaultPodcastDir,
    })
    console.log(JSON.stringify({
      status: 'OPS_ALERT_FLUSHED',
      sent: result.sent,
      steps: result.steps ?? 0,
      ok: result.ok,
      action: result.result?.action ?? null,
      retry_pending: Boolean(result.retry_pending),
    }))
  }
} catch (error) {
  console.error(JSON.stringify({ status: 'OPS_ALERT_FLUSH_ERROR', error: error?.message ?? 'FLUSH_FAILED' }))
}
