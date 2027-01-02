// Witness, preclose receipt, missing-item alerts, desktop notifications, and
// BLOCK/RETRY_BLOCK/DEFER exits for post-close-trigger.mjs.
import fs from 'node:fs'
import path from 'node:path'
import {
  PostCloseExit,
  assertParentAlive,
  atomicWriteJson,
  logLine,
  logStamp,
  parseEpisodeNumber,
  runQuiet,
  taipeiParts,
  utcIsoNow,
} from './runtime.mjs'

/**
 * @typedef {import('./runtime.mjs').PostCloseContext} PostCloseContext
 * @typedef {{
 *   onIndependentWedMarketSector?: ((subCtx: PostCloseContext, opts: { marketOnly: boolean }) => Promise<void>) | null,
 *   onIndependentWedScorecard?: ((subCtx: PostCloseContext) => Promise<void>) | null,
 * }} BlockDeps
 */

/**
 * @param {PostCloseContext} ctx
 * @param {{
 *   status: string,
 *   phase: string,
 *   exitCode: number,
 *   message: string,
 *   alert?: boolean,
 *   partial?: Record<string, any> | null,
 * }} payload
 */
export function writeWitness(ctx, {
  status,
  phase,
  exitCode,
  message,
  alert = false,
  partial = null,
}) {
  assertParentAlive(ctx)
  /** @type {Record<string, any>} */
  const witness = {
    schema_version: 'post-close-operational-witness/v1',
    run_id: ctx.runId,
    started_at: ctx.startedAt,
    updated_at: utcIsoNow(),
    status,
    phase,
    exit_code: Number(exitCode),
    episode: 'auto',
    node_path: ctx.targetNodeBin,
    node_version: ctx.nodeVersion,
    recording_lane_exit_code: Number(ctx.recordingRc),
    release_lane_exit_code: Number(ctx.releaseRc),
    strategy_evaluation_exit_code: Number(ctx.evaluationRc),
    message,
    log_path: ctx.logPath,
  }
  if (partial) witness.partial = partial
  try {
    assertParentAlive(ctx)
    atomicWriteJson(ctx.runReceipt, witness)
    assertParentAlive(ctx)
    atomicWriteJson(ctx.latestReceipt, witness)
    if (alert) {
      assertParentAlive(ctx)
      atomicWriteJson(path.join(ctx.alertsDir, `${ctx.runId}.json`), witness)
    }
    return true
  } catch (error) {
    if (error instanceof PostCloseExit) throw error
    try {
      logLine(ctx, `WRITE_WITNESS_FAILED ${/** @type {any} */ (error)?.message ?? error}`)
    } catch {}
    return false
  }
}

/**
 * @param {PostCloseContext} ctx
 * @param {{ collectRc: number, checkRc: number, disposition: string }} payload
 */
export function writePrecloseReceipt(ctx, { collectRc, checkRc, disposition }) {
  assertParentAlive(ctx)
  const skipped = disposition === 'skipped-existing'
  const receipt = {
    schema_version: 'post-close-preclose-lane/v1',
    episode: ctx.activeEpisode,
    run_id: ctx.runId,
    ran_on: ctx.today,
    checked_at: utcIsoNow(),
    status: (skipped || collectRc === 0) && checkRc === 0 ? 'PRECLOSE_READY' : 'BLOCKED',
    collect_disposition: disposition,
    collect_exit_code: skipped ? null : collectRc,
    check_exit_code: checkRc,
    artifact_path: `${ctx.activeEpisode}/editorial-intake.preclose.json`,
    post_close_witness_written: false,
  }
  try {
    assertParentAlive(ctx)
    atomicWriteJson(path.join(ctx.logDir, 'preclose-latest.json'), receipt)
    return true
  } catch (error) {
    if (error instanceof PostCloseExit) throw error
    try {
      logLine(ctx, `WRITE_PRECLOSE_RECEIPT_FAILED ${/** @type {any} */ (error)?.message ?? error}`)
    } catch {}
    return false
  }
}

export const DEFAULT_DESKTOP_ALERT_MESSAGE = '盤後流程需要檢查，請看本輪執行紀錄'
export const EMERGENCY_CLOSURE_HINT = '；今天可能臨時停市，確認公告後登記 lib/emergency-closures.json'

/** @param {boolean} [bothMarketsNoData] */
export function desktopAlertMessage(bothMarketsNoData = false) {
  return `${DEFAULT_DESKTOP_ALERT_MESSAGE}${bothMarketsNoData ? EMERGENCY_CLOSURE_HINT : ''}`
}

/**
 * @param {PostCloseContext} ctx
 * @param {string} phase
 */
function shouldAppendEmergencyClosureHint(ctx, phase) {
  return Boolean(ctx.bothMarketsNoData && (phase === 'market-pack-collect' || phase === 'editorial-intake-postclose-collect'))
}

/**
 * @param {PostCloseContext} ctx
 * @param {string} message
 * @param {string} [desktopMessage]
 */
export async function emitAlert(ctx, message, desktopMessage = DEFAULT_DESKTOP_ALERT_MESSAGE) {
  logLine(ctx, `${logStamp(new Date(), ctx.env)} ALERT ${message}`)
  if (ctx.env.PODCAST_DISABLE_DESKTOP_ALERT !== '1') {
    await runQuiet('/usr/bin/logger', ['-t', 'jiucai-podcast-postclose', message], { ctx, env: ctx.env }).catch((error) => { if (error instanceof PostCloseExit) throw error })
    if (process.platform === 'darwin' || ctx.env.PODCAST_OSASCRIPT_BIN) {
      const osascript = ctx.env.PODCAST_OSASCRIPT_BIN || '/usr/bin/osascript'
      await runQuiet(osascript, [
        '-e', 'on run argv',
        '-e', 'display notification (item 1 of argv) with title "韭菜之聲 production alert"',
        '-e', 'end run',
        desktopMessage,
      ], { ctx, env: ctx.env }).catch((error) => { if (error instanceof PostCloseExit) throw error })
    }
  }
}

/** @param {PostCloseContext} ctx */
export function acknowledgeAlert(ctx) {
  if (ctx.env.JCV_POSTCLOSE_ALERT_FD === '3' && !ctx.independentRaw) {
    try {
      fs.writeSync(3, 'handled\n')
    } catch {
      // Wrapper pipe closed or unavailable; do not alter producer exit code.
    }
  }
}

/**
 * @param {PostCloseContext} ctx
 * @param {string} phase
 */
function fileForMissingPhase(ctx, phase) {
  if (phase.startsWith('editorial-intake-postclose-')) return 'editorial-intake.postclose-delta.json'
  if (phase.startsWith('editorial-intake-preclose-')) return 'editorial-intake.preclose.json'
  if (phase === 'editorial-intake-provenance-conflict' || phase.startsWith('editorial-intake-late-start-')) {
    return 'editorial-intake.late-start.json'
  }
  if (phase.startsWith('market-pack-')) {
    if (ctx.recordingFallback) return 'recording-market-pack.json'
    return fs.existsSync(path.join(ctx.podcastDir, ctx.activeEpisode, 'market-pack.json'))
      ? 'market-pack.json'
      : fs.existsSync(path.join(ctx.podcastDir, ctx.activeEpisode, 'recording-market-pack.json'))
        ? 'recording-market-pack.json'
        : 'market-pack.json'
  }
  if (phase.startsWith('sector-board-')) return 'sector-board.json'
  if (phase.startsWith('weekly-scorecard-')) return 'weekly-scorecard-*-data.json'
  if (phase === 'friday-route-declare') return 'friday-release-route.json'
  if (phase === 'industry-map-rejected') return 'cowork/industry-map-packet.json'
  if (phase === 'cowork-brief-recheck') return null
  if (phase.startsWith('cowork-') || phase.startsWith('reveal-') || phase === 'definition-lock-check' || phase.startsWith('recording-')) {
    return 'cowork/brief.research.json'
  }
  return null
}

/**
 * @param {PostCloseContext} ctx
 * @param {string} phase
 * @param {string} kind
 * @param {string} [extraStockIds]
 */
export async function missingAlert(ctx, phase, kind, extraStockIds = '') {
  const file = fileForMissingPhase(ctx, phase)
  if (!file) return
  let body = `${ctx.today} ${ctx.activeEpisode} ${phase}（${kind}）缺少或未通過驗證：${ctx.activeEpisode}/${file}`
  if (kind === 'MOPS_SYSTEMIC_UNAVAILABLE' && extraStockIds) {
    const count = extraStockIds.split(',').length
    body = `${body}；單季損益缺 ${count} 檔：${extraStockIds}`
  }
  const epNum = parseEpisodeNumber(ctx.activeEpisode)
  if (
    phase !== 'industry-map-rejected'
    && file !== 'cowork/brief.research.json'
    && Number.isFinite(epNum) && epNum >= 53
    && !fs.existsSync(path.join(ctx.podcastDir, ctx.activeEpisode, 'cowork/brief.research.json'))
  ) {
    body = `${body}、${ctx.activeEpisode}/cowork/brief.research.json`
  }
  const baseBody = body
  if (shouldAppendEmergencyClosureHint(ctx, phase)) {
    body = `${body}${EMERGENCY_CLOSURE_HINT}`
  }
  ctx.missingBody = body
  logLine(ctx, `POSTCLOSE_MISSING ${body}`)
  const result = await sendPostcloseAlert(ctx, body, baseBody)
  if (result === 'notified' || result === 'deduped') acknowledgeAlert(ctx)
}

/** @param {PostCloseContext} ctx @param {string} body @param {string} [baseBody] */
export async function sendPostcloseAlert(ctx, body, baseBody = body) {
  if (ctx.env.PODCAST_DISABLE_TELEGRAM_ALERT === '1') return
  const alertArgs = ['tools/send-ops-alert.mjs', '--postclose-missing', body]
  if (body !== baseBody) alertArgs.push('--dedup-body', baseBody)
  const res = await runQuiet(
    ctx.targetNodeBin,
    alertArgs,
    { ctx, cwd: ctx.podcastDir, env: ctx.env, mergeOutput: false },
  )
  if (res.stderr) logLine(ctx, res.stderr.replace(/\n$/u, ''))
  const result = res.stdout.replace(/\n$/u, '')
  logLine(ctx, `POSTCLOSE_NOTIFICATION ${result}`)
  return result
}

export function retryActionMessage(env = process.env) {
  const now = env.PODCAST_TEST_NOW ? new Date(env.PODCAST_TEST_NOW) : new Date()
  const p = taipeiParts(now)
  return (p.hour > 18 || (p.hour === 18 && p.minute >= 0))
    ? '已到18:00末輪，請查本輪回執與官方資料'
    : '下個排程補跑（最晚18:00）'
}

/**
 * @param {PostCloseContext} ctx
 * @param {string} phase
 * @param {number} exitCode
 * @param {string} message
 * @param {BlockDeps} [deps]
 */
export async function blockRun(ctx, phase, exitCode, message, {
  onIndependentWedMarketSector = null,
  onIndependentWedScorecard = null,
} = {}) {
  let status = exitCode === 3 ? 'REVIEW_REQUIRED' : 'BLOCKED'
  let kind = `EXIT_${exitCode}`
  let finalMessage = message

  if (
    phase === 'editorial-intake-postclose-collect'
    || phase === 'market-pack-collect'
    || phase === 'sector-board-collect'
  ) {
    kind = ctx.collectKind
    if (kind.endsWith('_NOT_PUBLISHED')) {
      status = 'PENDING_OFFICIAL_DATA'
      finalMessage = `${finalMessage}；官方原料待齊，${retryActionMessage(ctx.env)}，不放寬雙市場與日期驗證`
    }
  }

  if (ctx.independentRaw) {
    logLine(ctx, `INDEPENDENT_RAW_BLOCKED phase=${phase} exit=${exitCode}`)
    await missingAlert(ctx, phase, kind)
    throw new PostCloseExit(exitCode)
  }

  const epNum = parseEpisodeNumber(ctx.activeEpisode)
  if (
    ctx.dow === 3
    && Number.isFinite(epNum) && epNum >= 53
    && (
      phase.startsWith('editorial-intake-postclose-')
      || phase.startsWith('market-pack-')
      || phase.startsWith('sector-board-')
    )
  ) {
    const source = phase === 'editorial-intake-postclose-collect' ? ctx.lastStepSource : ''
    /** @param {((subCtx: PostCloseContext) => Promise<void>) | null} fn */
    const runIsolated = async (fn) => {
      if (!fn) return 0
      const subCtx = { ...ctx, independentRaw: true }
      try {
        await fn(subCtx)
        return 0
      } catch (error) {
        if (error instanceof PostCloseExit) return error.exitCode
        throw error
      }
    }
    if (source === 'MOPS') {
      const subRc = await runIsolated(onIndependentWedMarketSector ? (c) => onIndependentWedMarketSector(c, { marketOnly: false }) : null)
      finalMessage = `${finalMessage}；行情與族群獨立驗收 exit=${subRc}`
    } else if (source === 'SECTOR') {
      const subRc = await runIsolated(onIndependentWedMarketSector ? (c) => onIndependentWedMarketSector(c, { marketOnly: true }) : null)
      finalMessage = `${finalMessage}；行情獨立驗收 exit=${subRc}`
    }
    if (onIndependentWedScorecard) {
      const scRc = await runIsolated((c) => onIndependentWedScorecard(c))
      finalMessage = `${finalMessage}；對帳單獨立驗收 exit=${scRc}`
    }
  }

  await missingAlert(ctx, phase, kind)
  if (ctx.missingBody) finalMessage = `${finalMessage}；${ctx.missingBody}`
  writeWitness(ctx, { status, phase, exitCode, message: finalMessage, alert: true })
  await emitAlert(ctx, finalMessage, desktopAlertMessage(shouldAppendEmergencyClosureHint(ctx, phase)))
  throw new PostCloseExit(exitCode)
}

/**
 * @param {PostCloseContext} ctx
 * @param {string} phase
 * @param {number} exitCode
 * @param {string} message
 */
export async function blockRetry(ctx, phase, exitCode, message) {
  logLine(
    ctx,
    `${logStamp(new Date(), ctx.env)} RETRY_BLOCKED episode=${ctx.activeEpisode} mode=${ctx.rawFirstMode} phase=${phase} exit=${exitCode} witness_preserved=true ${message}`,
  )
  await missingAlert(ctx, phase, `EXIT_${exitCode}`)
  await emitAlert(ctx, message, desktopAlertMessage(shouldAppendEmergencyClosureHint(ctx, phase)))
  throw new PostCloseExit(exitCode)
}

/**
 * @param {PostCloseContext} ctx
 * @param {string} phase
 * @param {string} message
 */
export function deferRun(ctx, phase, message) {
  writeWitness(ctx, { status: 'DEFERRED', phase, exitCode: 0, message, alert: false })
  logLine(ctx, `${logStamp(new Date(), ctx.env)} DEFERRED ${message}`)
  throw new PostCloseExit(0)
}
