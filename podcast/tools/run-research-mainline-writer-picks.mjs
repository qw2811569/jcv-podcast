#!/usr/bin/env node
// Writer-picks CLI for research-mainline-shadow-v4.
// Delegates parsing/6 checks to JP-90's ambush-picks Python tool and data prep to
// build-ambush-data.mjs, writes podcast/data/ambush-results/<ep>.md, and issues
// issuance-v4 when approved. ZERO model or launcher calls.
// Usage:
//   node tools/run-research-mainline-writer-picks.mjs --scheduled
//   node tools/run-research-mainline-writer-picks.mjs --verify [--episode ep<N>] [--now <ISO>]
//   node tools/run-research-mainline-writer-picks.mjs --issue [--episode ep<N>] [--before-slot]
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { runWriterPicks, formatWriterPicksAlert, writeAmbushResultReport } from './lib/research-mainline-writer-picks.mjs'
import { sendOpsAlert } from './send-ops-alert.mjs'

const PODCAST_DIR = path.resolve(import.meta.dirname, '..')
const EXIT_ZERO = new Set(['NOT_DUE', 'VERIFIED_OK', 'ISSUED', 'ALREADY_ISSUED'])

export function parseArgs(argv) {
  const out = {
    mode: null,
    episode: null,
    now: null,
    beforeSlot: false,
    podcastDir: null,
    checkerTool: null,
    dataBuilder: null,
  }
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--scheduled' || arg === '--verify' || arg === '--issue') {
      if (out.mode) throw new Error('只能選一種模式：--scheduled / --verify / --issue')
      out.mode = arg.slice(2)
    } else if (arg === '--episode') {
      out.episode = argv[++i] ?? null
    } else if (arg === '--now') {
      out.now = argv[++i] ?? null
    } else if (arg === '--before-slot') {
      out.beforeSlot = true
    } else if (arg === '--podcast-dir') {
      out.podcastDir = argv[++i] ?? null
    } else if (arg === '--checker-tool') {
      out.checkerTool = argv[++i] ?? null
    } else if (arg === '--data-builder') {
      out.dataBuilder = argv[++i] ?? null
    } else {
      throw new Error(`unknown argument: ${arg}`)
    }
  }
  if (!out.mode) throw new Error('必須指定 --scheduled、--verify 或 --issue')
  if (out.now && out.mode !== 'verify') {
    throw new Error('入帳時間只能用當下，不能指定')
  }
  if (out.now && !Number.isFinite(Date.parse(out.now))) {
    throw new Error(`--now is not an ISO timestamp: ${out.now}`)
  }
  return out
}

export async function main(argv = process.argv.slice(2), options = {}) {
  const args = parseArgs(argv)
  const hasExplicitNow = Boolean(args.now) || (Object.hasOwn(options, 'now') && options.now != null)
  const result = await runWriterPicks({
    podcastDir: args.podcastDir ?? options.podcastDir ?? PODCAST_DIR,
    mode: args.mode,
    episode: args.episode,
    ...(hasExplicitNow ? { now: args.now ? new Date(args.now) : options.now } : {}),
    ...(options.clock ? { clock: options.clock } : {}),
    ...(options.sleep ? { sleep: options.sleep } : {}),
    ...(options.retryIntervalMs != null ? { retryIntervalMs: options.retryIntervalMs } : {}),
    ...(Object.hasOwn(options, 'retryUntilMinute') ? { retryUntilMinute: options.retryUntilMinute } : {}),
    ...(args.beforeSlot || options.beforeSlot ? { beforeSlot: true } : {}),
    ...(args.checkerTool || options.checkerToolPath ? { checkerToolPath: args.checkerTool ?? options.checkerToolPath } : {}),
    ...(args.dataBuilder || options.dataBuilderPath ? { dataBuilderPath: args.dataBuilder ?? options.dataBuilderPath } : {}),
    ...(options.priorYearCalendar ? { priorYearCalendar: options.priorYearCalendar } : {}),
    ...(options.pythonBin ? { pythonBin: options.pythonBin } : {}),
    ...(options.transport ? { transport: options.transport } : {}),
    ...(options.env ? { env: options.env } : {}),
    ...(options.notify ? { notify: options.notify } : {}),
    ...(options.checker ? { checker: options.checker } : {}),
  })
  return { result, code: EXIT_ZERO.has(result.status) ? 0 : 1 }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const { result, code } = await main()
    console.log(JSON.stringify({
      status: result.status,
      episode: result.episode ?? null,
      revision: result.revision ?? null,
      mode: result.mode,
      model_calls: result.model_calls,
      error_count: result.errors?.length ?? 0,
      unverified_count: result.unverified?.length ?? 0,
      reminder_count: result.reminders?.length ?? 0,
      result_report: result.result_report ?? null,
      ...(result.issuance_ref ? { issuance_ref: result.issuance_ref } : {}),
      ...(result.notified ? { notified: result.notified.action } : {}),
    }))
    process.exitCode = code
  } catch (error) {
    console.error(`WRITER_PICKS_ERROR ${error.message}`)
    process.exitCode = 2
  }
}
