// Cowork handoff, PARTIAL_RESEARCH_ONLY handoff, raw-first handoff (EP53+),
// and legacy release-first handoff (EP52 and earlier) for post-close-trigger.mjs.
import fs from 'node:fs'
import path from 'node:path'
import {
  PostCloseExit,
  existsFollow,
  logLine,
  logStamp,
  parseEpisodeNumber,
  runCommand,
} from './runtime.mjs'
import { runOrBlock } from './retry-collect.mjs'
import { blockRun, emitAlert, missingAlert, sendPostcloseAlert, writeWitness } from './witness-alert.mjs'
import { wednesdayIntakeAndRaw } from './wednesday-raw.mjs'
import { writeProducerCoworkHandoffReceipt } from '../cowork-handoff-receipt-store.mjs'

/** @typedef {import('./runtime.mjs').PostCloseContext} PostCloseContext */

/**
 * @param {PostCloseContext} ctx
 * @param {Record<string, any> | null | undefined} stepResult
 */
function extractImapRejectReason(ctx, stepResult) {
  if (
    stepResult?.imap_reject
    && stepResult.imap_reject.episode === ctx.activeEpisode
    && stepResult.imap_reject.date === ctx.today
    && /^[a-z0-9-]+$/u.test(stepResult.imap_reject.reason)
  ) {
    return stepResult.imap_reject.reason
  }
  return ''
}

/** @param {Record<string, any> | null | undefined} stepResult */
function extractMopsSystemicIds(stepResult) {
  if (typeof stepResult?.mops_systemic_stock_ids === 'string' && stepResult.mops_systemic_stock_ids) {
    return stepResult.mops_systemic_stock_ids
  }
  return ''
}

/** @param {PostCloseContext} ctx */
export async function prepareCowork(ctx) {
  const epNum = parseEpisodeNumber(ctx.activeEpisode)
  if (!Number.isFinite(epNum) || epNum < 53) return 0

  const deadlineMs = (Math.floor(Date.now() / 1000) + ctx.retryUntil - ctx.elapsedSeconds() - 2) * 1000
  const prepareRes = await runCommand(
    ctx.targetNodeBin,
    ['tools/run-cowork-handoff.mjs', '--episode', ctx.activeEpisode, '--phase', 'research', '--mode', 'prepare'],
    {
      ctx,
      cwd: ctx.podcastDir,
      env: {
        ...ctx.env,
        JCV_MOPS_RESUME_ON_DEADLINE: String(ctx.mopsResume),
        JCV_MOPS_DEADLINE_MS: String(deadlineMs),
      },
      logPath: ctx.logPath,
      useStepResultFile: true,
    },
  )
  const prepareRc = prepareRes.rc
  if (prepareRc !== 0 && !prepareRes.stepResult) {
    logLine(ctx, `POSTCLOSE_RESULT_MISSING phase=cowork-prepare exit=${prepareRc}`)
  }
  const imapRejectReason = extractImapRejectReason(ctx, prepareRes.stepResult)
  if (imapRejectReason) {
    logLine(ctx, `${logStamp(new Date(), ctx.env)} IMAP_CANDIDATE_REJECTED ${ctx.activeEpisode} reason=${imapRejectReason}`)
    await missingAlert(ctx, 'industry-map-rejected', imapRejectReason)
  }
  if (prepareRc === 75) {
    if (imapRejectReason) {
      logLine(ctx, `${logStamp(new Date(), ctx.env)} IMAP_NOT_YET ${ctx.activeEpisode} 當日產業地圖已發布但被退件（reason=${imapRejectReason}）；下個 tick 重試`)
    } else {
      logLine(ctx, `${logStamp(new Date(), ctx.env)} IMAP_NOT_YET ${ctx.activeEpisode}；下個 tick 重試`)
    }
    return 0
  }

  let checkRc = -1
  if (prepareRc === 0) {
    const checkRes = await runCommand(
      ctx.targetNodeBin,
      ['tools/check-cowork-brief.mjs', '--episode', ctx.activeEpisode, '--phase', 'research', '--check'],
      { ctx, cwd: ctx.podcastDir, env: ctx.env, logPath: ctx.logPath },
    )
    checkRc = checkRes.rc
  }

  const receiptRc = writeProducerCoworkHandoffReceipt({
    targetPath: path.join(ctx.logDir, 'cowork-handoff-latest.json'),
    episode: ctx.activeEpisode,
    prepareExitCode: prepareRc,
    checkExitCode: checkRc,
    runId: ctx.runId,
    onErrorLine: (line) => { logLine(ctx, line) },
  })
  if (receiptRc !== 0) {
    if (ctx.partialResearch) {
      await emitAlert(ctx, `Cowork 交接收據寫入失敗：${ctx.activeEpisode} exit=${receiptRc}；本輪是 PARTIAL_RESEARCH_ONLY，錄音／發布未就緒，PARTIAL witness 保留`)
    } else {
      await emitAlert(ctx, `Cowork 交接收據寫入失敗：${ctx.activeEpisode} exit=${receiptRc}；原錄音 witness 保留`)
    }
    return receiptRc
  }

  if (prepareRc !== 0 || checkRc !== 0) {
    if (prepareRc !== 0) {
      const mopsIds = extractMopsSystemicIds(prepareRes.stepResult)
      if (mopsIds) {
        await missingAlert(ctx, 'cowork-prepare', 'MOPS_SYSTEMIC_UNAVAILABLE', mopsIds)
      } else {
        await missingAlert(ctx, 'cowork-prepare', `EXIT_${prepareRc}`)
      }
    } else {
      await missingAlert(ctx, 'cowork-check', `EXIT_${checkRc}`)
    }
    if (ctx.partialResearch) {
      await emitAlert(ctx, `研究交接未完成：${ctx.activeEpisode} prepare=${prepareRc} check=${checkRc}；本輪是 PARTIAL_RESEARCH_ONLY（只交研究），錄音／發布未就緒，請看 cowork-handoff-latest.json`)
    } else {
      await emitAlert(ctx, `研究交接未完成：${ctx.activeEpisode} prepare=${prepareRc} check=${checkRc}；錄音 READY 保留，請看 cowork-handoff-latest.json`)
    }
    return prepareRc !== 0 ? prepareRc : checkRc
  }
  return 0
}

/**
 * @param {PostCloseContext} ctx
 * @param {string} skipCode
 */
export async function partialResearchHandoff(ctx, skipCode) {
  ctx.recordingRc = -1
  ctx.releaseRc = -1
  ctx.evaluationRc = -1

  let airDate
  try {
    const registry = JSON.parse(fs.readFileSync(path.join(ctx.podcastDir, 'episode-registry.json'), 'utf8'))
    airDate = registry.episodes[ctx.activeEpisode].air_date
    if (!airDate) throw new Error('missing air_date')
  } catch {
    await blockRun(ctx, 'partial-research', 1, 'PARTIAL：讀不到 registry air_date')
  }

  const partial = {
    schema: 'post-close-partial-research/v1',
    episode: ctx.activeEpisode,
    air_date: airDate,
    run_id: ctx.runId,
    skipped: [skipCode],
    missing_sections: [
      '上集公開預告母體（previous-window published-calls）：上集開獎、計分、勝率與事件判定未執行',
      '研究財報輸入（候選財報）：若本輪未成檔，不得引用財報數字',
    ],
    recording_ready: false,
    release_ready: false,
    publish_ready: false,
  }
  writeWitness(ctx, {
    status: 'PARTIAL_RESEARCH_ONLY',
    phase: 'research-only',
    exitCode: 0,
    message: `PARTIAL_RESEARCH_ONLY ${skipCode}：reveal／definition-lock／adjudication／recording／release／evaluation 未執行；只交研究，非錄音／發布就緒`,
    alert: true,
    partial,
  })
  logLine(ctx, `${logStamp(new Date(), ctx.env)} PARTIAL_RESEARCH_ONLY ${skipCode}：開始研究交接（recording／release 未跑）`)
  ctx.partialResearch = true
  const handoffRc = await prepareCowork(ctx)
  logLine(ctx, `${logStamp(new Date(), ctx.env)} post-close trigger 結束 exit=${handoffRc}（PARTIAL 研究交接；錄音／發布未就緒）`)
  throw new PostCloseExit(handoffRc)
}

/** @param {PostCloseContext} ctx */
async function evaluateStrategy(ctx) {
  const evalRes = await runCommand(
    ctx.targetNodeBin,
    ['tools/strategy-evaluation-loop.mjs', '--as-of', ctx.today],
    { ctx, cwd: ctx.podcastDir, env: ctx.env, logPath: ctx.logPath },
  )
  ctx.evaluationRc = evalRes.rc
  if (ctx.evaluationRc !== 0) {
    // Only a later handoff failure may acknowledge the round's alert.
    await sendPostcloseAlert(ctx, `${ctx.today} 策略成績沒算成（結束碼 ${ctx.evaluationRc}），交稿不受影響`)
  }
}

/** @param {PostCloseContext} ctx */
export async function rawFirstHandoff(ctx) {
  const epNum = parseEpisodeNumber(ctx.activeEpisode)
  if (ctx.dow !== 5) {
    await wednesdayIntakeAndRaw(ctx)
  } else if (Number.isFinite(epNum) && epNum >= 54) {
    const defLockPath = path.join(ctx.podcastDir, ctx.activeEpisode, 'definition-lock.json')
    const adjPath = path.join(ctx.podcastDir, ctx.activeEpisode, 'reveal-adjudication.json')
    // Match baseline `[ -e "$defLockPath" ]` and `[ ! -e "$adjPath" ]` (follow valid symlink; dangling = absent).
    const revealMode = existsFollow(defLockPath) ? '--check' : '--write'
    if (revealMode === '--write' && !existsFollow(adjPath)) {
      const revealRes = await runCommand(
        ctx.targetNodeBin,
        ['tools/prepare-reveal-inputs.mjs', '--episode', ctx.activeEpisode, '--source', 'previous-window', '--price-start', ctx.lastFri, revealMode],
        { ctx, cwd: ctx.podcastDir, env: ctx.env, logPath: ctx.logPath, useStepResultFile: true },
      )
      if (revealRes.rc !== 0 && !revealRes.stepResult) {
        logLine(ctx, `POSTCLOSE_RESULT_MISSING phase=reveal-inputs-prepare exit=${revealRes.rc}`)
      }
      const isZeroPreviousWindow = revealRes.stepResult?.reveal_previous_window_missing === true
      if (revealRes.rc !== 0 && isZeroPreviousWindow) {
        await partialResearchHandoff(ctx, 'REVEAL_PREVIOUS_WINDOW_SOURCE_MISSING')
      } else if (revealRes.rc !== 0) {
        await blockRun(ctx, 'reveal-inputs-prepare', revealRes.rc, '上集開獎輸入初始化／來源核對失敗')
      }
    } else {
      await runOrBlock(
        ctx,
        'reveal-inputs-prepare',
        '上集開獎輸入初始化／來源核對失敗',
        ['tools/prepare-reveal-inputs.mjs', '--episode', ctx.activeEpisode, '--source', 'previous-window', '--price-start', ctx.lastFri, revealMode],
      )
    }
    await runOrBlock(
      ctx,
      'definition-lock-check',
      '上集計分母體／觀察窗驗證失敗',
      ['tools/check-definition-lock.mjs', ctx.activeEpisode],
    )
    if (!existsFollow(adjPath)) {
      await runOrBlock(
        ctx,
        'reveal-adjudication-init',
        '上集開獎契約初始化失敗',
        ['tools/init-reveal-adjudication.mjs', ctx.activeEpisode],
      )
    }
  }

  const dryRes = await runCommand(
    ctx.targetNodeBin,
    ['tools/run-slot.mjs', '--episode', 'auto', '--lane', 'recording', '--dry-run', '--week', ctx.monday, '--baseline', ctx.lastFri, '--end', ctx.today],
    { ctx, cwd: ctx.podcastDir, env: ctx.env, logPath: ctx.logPath },
  )
  if (dryRes.rc !== 0) {
    await blockRun(ctx, 'recording-dry-run', dryRes.rc, `run-slot recording dry-run 失敗（exit ${dryRes.rc}）`)
  }

  const recRes = await runCommand(
    ctx.targetNodeBin,
    ['tools/run-slot.mjs', '--episode', 'auto', '--lane', 'recording', '--week', ctx.monday, '--baseline', ctx.lastFri, '--end', ctx.today],
    { ctx, cwd: ctx.podcastDir, env: ctx.env, logPath: ctx.logPath },
  )
  ctx.recordingRc = recRes.rc
  if (ctx.recordingRc !== 0 && ctx.recordingRc !== 3) {
    await blockRun(ctx, 'recording-producer', ctx.recordingRc, `run-slot recording lane 未完成（exit ${ctx.recordingRc}）；release/evaluation 未執行`)
  }

  await evaluateStrategy(ctx)
  ctx.releaseRc = -1

  writeWitness(ctx, {
    status: 'RECORDING_DATA_READY_RELEASE_BLOCKED',
    phase: 'release-best-effort',
    exitCode: 0,
    message: `${ctx.recordingReadyMessage}；raw-first 交接：release lane 與 HTML/JPG 出圖刻意未執行（release_lane_exit_code=-1），strategy evaluation exit ${ctx.evaluationRc}`,
    alert: false,
  })
  logLine(ctx, `${logStamp(new Date(), ctx.env)} 原料驗證完成，開始 Cowork 交接（raw-first，release 未跑）`)
  const handoffRc = await prepareCowork(ctx)
  logLine(ctx, `${logStamp(new Date(), ctx.env)} post-close trigger 結束 exit=${handoffRc}（raw-first 交接，Cowork 稿件另驗）`)
  throw new PostCloseExit(handoffRc)
}

/** @param {PostCloseContext} ctx */
export async function legacyReleaseFirstHandoff(ctx) {
  const dryRes = await runCommand(
    ctx.targetNodeBin,
    ['tools/run-slot.mjs', '--episode', 'auto', '--lane', 'recording', '--dry-run', '--week', ctx.monday, '--baseline', ctx.lastFri, '--end', ctx.today],
    { ctx, cwd: ctx.podcastDir, env: ctx.env, logPath: ctx.logPath },
  )
  if (dryRes.rc !== 0) {
    await blockRun(ctx, 'recording-dry-run', dryRes.rc, `run-slot recording dry-run 失敗（exit ${dryRes.rc}）`)
  }

  const recRes = await runCommand(
    ctx.targetNodeBin,
    ['tools/run-slot.mjs', '--episode', 'auto', '--lane', 'recording', '--week', ctx.monday, '--baseline', ctx.lastFri, '--end', ctx.today],
    { ctx, cwd: ctx.podcastDir, env: ctx.env, logPath: ctx.logPath },
  )
  ctx.recordingRc = recRes.rc
  if (ctx.recordingRc !== 0 && ctx.recordingRc !== 3) {
    await blockRun(ctx, 'recording-producer', ctx.recordingRc, `run-slot recording lane 未完成（exit ${ctx.recordingRc}）；release/evaluation 未執行`)
  }

  const relDryRes = await runCommand(
    ctx.targetNodeBin,
    ['tools/run-slot.mjs', '--episode', 'auto', '--lane', 'release', '--dry-run', '--week', ctx.monday, '--baseline', ctx.lastFri, '--end', ctx.today],
    { ctx, cwd: ctx.podcastDir, env: ctx.env, logPath: ctx.logPath },
  )
  if (relDryRes.rc === 0) {
    const relRes = await runCommand(
      ctx.targetNodeBin,
      ['tools/run-slot.mjs', '--episode', 'auto', '--lane', 'release', '--week', ctx.monday, '--baseline', ctx.lastFri, '--end', ctx.today],
      { ctx, cwd: ctx.podcastDir, env: ctx.env, logPath: ctx.logPath },
    )
    ctx.releaseRc = relRes.rc
  } else {
    ctx.releaseRc = ctx.releaseSkippedAfterDryRunRc
    logLine(ctx, `${logStamp(new Date(), ctx.env)} release actual 已跳過：dry-run exit=${relDryRes.rc} sentinel=${ctx.releaseRc}`)
  }

  await evaluateStrategy(ctx)

  logLine(ctx, `${logStamp(new Date(), ctx.env)} post-close trigger 結束 exit=0`)
  if (relDryRes.rc !== 0 || (ctx.releaseRc !== 0 && ctx.releaseRc !== 3) || ctx.evaluationRc !== 0) {
    writeWitness(ctx, {
      status: 'RECORDING_DATA_READY_RELEASE_BLOCKED',
      phase: 'release-best-effort',
      exitCode: 0,
      message: `${ctx.recordingReadyMessage}；release dry-run exit ${relDryRes.rc}、release actual exit ${ctx.releaseRc}（${ctx.releaseRc}=${ctx.releaseSkippedAfterDryRunRc} 時代表 dry-run 紅後未執行）、strategy evaluation exit ${ctx.evaluationRc}`,
      alert: false,
    })
  } else {
    writeWitness(ctx, {
      status: 'READY',
      phase: 'complete',
      exitCode: 0,
      message: `${ctx.recordingReadyMessage}；release producer 完成，strategy evaluation exit 0`,
      alert: false,
    })
  }
  const handoffRc = await prepareCowork(ctx)
  throw new PostCloseExit(handoffRc)
}
