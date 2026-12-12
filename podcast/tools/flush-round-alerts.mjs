#!/usr/bin/env node
// M8：排程結束時把本次執行各步驟記下的跳過摘要合併成一則通知。永遠 exit 0，不擋排程。
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { flushRoundAlertSpool } from './lib/input-tolerance.mjs'

const defaultPodcastDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

try {
  const { values } = parseArgs({
    args: process.argv.slice(2),
    strict: true,
    allowPositionals: false,
    options: { spool: { type: 'string' }, label: { type: 'string' }, 'podcast-dir': { type: 'string' } },
  })
  if (!values.spool) {
    console.error(JSON.stringify({ status: 'OPS_ALERT_FLUSH_SKIPPED', reason: 'NO_SPOOL' }))
  } else {
    const result = await flushRoundAlertSpool({
      spoolPath: values.spool,
      runLabel: values.label ?? 'unknown',
      podcastDir: values['podcast-dir'] ? path.resolve(values['podcast-dir']) : defaultPodcastDir,
    })
    console.log(JSON.stringify({ status: 'OPS_ALERT_FLUSHED', sent: result.sent, steps: result.steps ?? 0, ok: result.ok }))
  }
} catch (error) {
  console.error(JSON.stringify({ status: 'OPS_ALERT_FLUSH_ERROR', error: error?.message ?? 'FLUSH_FAILED' }))
}
