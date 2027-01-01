// Structured retry & runner helpers for post-close-trigger.mjs.
// Uses structured JCV_POSTCLOSE_RESULT_FILE metadata from producers/checkers
// instead of grepping the accumulated log file.
import { setTimeout as delayMs } from 'node:timers/promises'
import { logLine, runCommand, runQuiet } from './runtime.mjs'
import { acknowledgeAlert, blockRetry, blockRun } from './witness-alert.mjs'

/**
 * @typedef {import('./runtime.mjs').PostCloseContext} PostCloseContext
 * @typedef {import('./witness-alert.mjs').BlockDeps} BlockDeps
 */

const PENDING_KINDS = new Set(['TPEX_NOT_PUBLISHED', 'TWSE_NOT_PUBLISHED', 'QUOTES_NOT_PUBLISHED'])
const SINGLE_MARKET_PENDING_KINDS = new Set(['TWSE_NOT_PUBLISHED', 'TPEX_NOT_PUBLISHED', 'T86_NOT_PUBLISHED'])

/** @param {{ stepResult?: Record<string, any> | null }} params */
export function extractStepSource({ stepResult }) {
  // Match baseline `case "$source"`: only match when exactly one distinct source was emitted.
  if (stepResult && Array.isArray(stepResult.sources) && stepResult.sources.length === 1) {
    const only = stepResult.sources[0]
    if (only === 'MOPS' || only === 'SECTOR' || only === 'MARKET') return only
  }
  return ''
}

/**
 * @param {{
 *   phase: string,
 *   rc: number,
 *   today: string,
 *   stepResult?: Record<string, any> | null,
 * }} params
 */
export function classifyStepFailure({ phase, rc, today, stepResult }) {
  if (rc !== 1) return { kind: `COLLECT_FAILED_EXIT_${rc}`, retry: false, missingResult: false }
  if (!stepResult || !Array.isArray(stepResult.failures)) {
    return { kind: `COLLECT_FAILED_EXIT_${rc}`, retry: false, missingResult: true }
  }
  const failures = stepResult.failures

  if (failures.length !== 1) {
    return { kind: `COLLECT_FAILED_EXIT_${rc}`, retry: false, missingResult: false }
  }
  const { emitter, code, date } = failures[0]
  if (emitter === 'MARKET_PACK_FAILURE' && code === 'T86_NOT_PUBLISHED' && date === today) {
    return { kind: 'T86_NOT_PUBLISHED', retry: false, missingResult: false }
  }
  if (emitter === 'MARKET_PACK_FAILURE' && code === 'TPEX_NOT_PUBLISHED' && date === today) {
    if (phase === 'sector-board-collect') return { kind: `COLLECT_FAILED_EXIT_${rc}`, retry: false, missingResult: false }
    return { kind: 'TPEX_NOT_PUBLISHED', retry: true, missingResult: false }
  }
  if (emitter === 'MARKET_PACK_FAILURE' && code === 'TWSE_NOT_PUBLISHED' && date === today) {
    return { kind: 'TWSE_NOT_PUBLISHED', retry: true, missingResult: false }
  }
  if (emitter === 'SECTOR_BOARD_FAILURE' && code === 'QUOTES_NOT_PUBLISHED' && date === today) {
    return { kind: 'QUOTES_NOT_PUBLISHED', retry: true, missingResult: false }
  }
  if (emitter === 'POSTCLOSE_FAILURE' && (code === 'TIMEOUT' || code === 'HTTP_5XX')) {
    return { kind: code, retry: true, missingResult: false }
  }
  if (emitter === 'POSTCLOSE_FAILURE' && (code === 'DATA_CONFLICT' || code === 'SCHEMA' || code === 'CHECK_FAILED')) {
    return { kind: code, retry: false, missingResult: false }
  }
  return { kind: `COLLECT_FAILED_EXIT_${rc}`, retry: false, missingResult: false }
}

/**
 * @param {PostCloseContext} ctx
 * @param {string} phase
 * @param {string[]} args
 */
export async function collectPostclose(ctx, phase, args) {
  let prevKind = ''
  let lastRc = 1
  ctx.bothMarketsNoData = false
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    const attemptEnv = {
      ...ctx.env,
      JCV_POSTCLOSE_DATE: ctx.today,
      JCV_POSTCLOSE_ATTEMPT: String(attempt),
    }
    let result
    if (attempt === 1) {
      result = await runCommand(ctx.targetNodeBin, args, {
        ctx,
        cwd: ctx.podcastDir,
        env: attemptEnv,
        logPath: ctx.logPath,
        useStepResultFile: true,
      })
    } else {
      const remaining = ctx.retryUntil - ctx.elapsedSeconds()
      if (remaining <= 0) return lastRc
      result = await runCommand(ctx.targetNodeBin, args, {
        ctx,
        cwd: ctx.podcastDir,
        env: attemptEnv,
        logPath: ctx.logPath,
        timeoutSec: remaining,
        detached: true,
        useStepResultFile: true,
      })
    }
    lastRc = result.rc
    ctx.lastStepSource = extractStepSource({
      stepResult: result.stepResult,
    })
    if (result.rc === 0) {
      ctx.bothMarketsNoData = false
      return 0
    }
    if (result.stepResult?.both_markets_no_data === true) {
      ctx.bothMarketsNoData = true
    }
    if (attempt > 1 && result.deadlineKilled) {
      ctx.collectKind = PENDING_KINDS.has(prevKind) ? prevKind : 'TIMEOUT'
      logLine(ctx, `RETRY_BUDGET phase=${phase} kind=${ctx.collectKind} attempt=${attempt} killed=1`)
      return result.rc
    }
    const classified = classifyStepFailure({
      phase,
      rc: result.rc,
      today: ctx.today,
      stepResult: result.stepResult,
    })
    ctx.collectKind = classified.kind
    if (result.stepResult?.both_markets_no_data !== true && SINGLE_MARKET_PENDING_KINDS.has(classified.kind)) {
      ctx.bothMarketsNoData = false
    }
    if (classified.missingResult) {
      logLine(ctx, `POSTCLOSE_RESULT_MISSING phase=${phase} exit=${result.rc}`)
    }
    if (!classified.retry) return result.rc
    prevKind = classified.kind
    if (attempt === 3) return result.rc
    const waitSec = attempt === 1 ? 60 : 120
    if (ctx.elapsedSeconds() + waitSec >= ctx.retryUntil) {
      logLine(ctx, `RETRY_BUDGET phase=${phase} kind=${ctx.collectKind} attempt=${attempt}`)
      return result.rc
    }
    logLine(ctx, `POSTCLOSE_RETRY phase=${phase} kind=${ctx.collectKind} attempt=${attempt} wait=${waitSec}`)
    if (ctx.env.PODCAST_TEST_NOW) {
      ctx.retryUntil -= waitSec
    } else {
      await delayMs(waitSec * 1000)
    }
  }
  return lastRc
}

/**
 * @param {PostCloseContext} ctx
 * @param {string} phase
 * @param {string} label
 * @param {string[]} args
 * @param {BlockDeps} [blockDeps]
 */
export async function runOrBlock(ctx, phase, label, args, blockDeps = {}) {
  let rc
  if (
    phase === 'editorial-intake-postclose-collect'
    || phase === 'market-pack-collect'
    || phase === 'sector-board-collect'
  ) {
    rc = await collectPostclose(ctx, phase, args)
  } else {
    const res = await runCommand(ctx.targetNodeBin, args, {
      ctx,
      cwd: ctx.podcastDir,
      env: ctx.env,
      logPath: ctx.logPath,
    })
    rc = res.rc
  }
  if (rc !== 0) {
    await blockRun(ctx, phase, rc, `${label}（exit ${rc}）`, blockDeps)
  }
}

/**
 * @param {PostCloseContext} ctx
 * @param {string} phase
 * @param {string} label
 * @param {string[]} args
 */
export async function runOrBlockRetry(ctx, phase, label, args) {
  let rc
  if (phase === 'cowork-brief-recheck' && ctx.dow === 5) {
    const res = await runCommand(ctx.targetNodeBin, args, {
      ctx,
      cwd: ctx.podcastDir,
      env: ctx.env,
      logPath: ctx.logPath,
      useStepResultFile: true,
    })
    rc = res.rc
    if (rc !== 0 && !res.stepResult) {
      logLine(ctx, `POSTCLOSE_RESULT_MISSING phase=${phase} exit=${rc}`)
    }
    const driftFromResult = res.stepResult?.mainline_issuance_drift === true
    if (rc !== 0 && driftFromResult) {
      const alertRes = await runQuiet(
        ctx.targetNodeBin,
        ['tools/send-ops-alert.mjs', '--friday-mainline-drift', ctx.today, ctx.activeEpisode],
        { ctx, cwd: ctx.podcastDir, env: ctx.env, mergeOutput: false },
      )
      if (alertRes.stderr) logLine(ctx, alertRes.stderr.replace(/\n$/u, ''))
      const decision = alertRes.stdout.replace(/\n$/u, '')
      if (decision === 'notified' || decision === 'deduped' || decision === 'suppressed') {
        acknowledgeAlert(ctx)
      }
    }
  } else {
    const res = await runCommand(ctx.targetNodeBin, args, {
      ctx,
      cwd: ctx.podcastDir,
      env: ctx.env,
      logPath: ctx.logPath,
    })
    rc = res.rc
  }
  if (rc !== 0) {
    await blockRetry(ctx, phase, rc, `${label}（exit ${rc}）；已保留既有 post-close witness bytes`)
  }
}
