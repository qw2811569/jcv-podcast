#!/usr/bin/env node
// Record a published Friday carousel pair after strict offline + official verification.
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { recordFridayPublished, runPendingFridayPublished } from './lib/friday-published-ledger.mjs'
import { sendOpsAlert } from './send-ops-alert.mjs'

function opt(args, flag) {
  const idx = args.indexOf(flag)
  return idx >= 0 ? args[idx + 1] : null
}

const args = process.argv.slice(2)
const pending = args.includes('--pending')
const episodeArg = args.find(arg => /^ep[1-9]\d*$/u.test(arg))
if (!pending && !episodeArg) {
  console.error('用法：node podcast/tools/record-friday-published.mjs (<epN> | --pending) [--write] [--podcast-dir <dir>] [--received-root <dir>] [--official-list <file>] [--now <iso>]')
  process.exit(2)
}
const podcastDir = path.resolve(opt(args, '--podcast-dir') ?? path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'))
const receivedRoot = path.resolve(opt(args, '--received-root') ?? path.join(podcastDir, 'data', 'drive-received'))
const nowArg = opt(args, '--now')
const common = {
  podcastDir,
  receivedRoot,
  write: args.includes('--write'),
  now: nowArg ? new Date(nowArg) : new Date(),
  officialListPath: opt(args, '--official-list'),
  sendAlert: sendOpsAlert,
}
const result = pending ? await runPendingFridayPublished(common) : await recordFridayPublished({ ...common, episodeArg })
console.log(JSON.stringify(result))
const ok = pending || ['RECORDED', 'ALREADY_RECORDED', 'PREVIEW_PASS', 'WAITING', 'FETCH_PENDING'].includes(result.status)
process.exitCode = ok ? 0 : 1
