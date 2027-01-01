// T-1 preclose lane (Tuesday / Thursday) for post-close-trigger.mjs.
// Collects/checks editorial-intake.preclose.json (and Tuesday weekly scorecard)
// without writing T-day latest.json witness.
import fs from 'node:fs'
import path from 'node:path'
import {
  PostCloseExit,
  addIsoDays,
  isRegularFileFollow,
  isValidIsoDate,
  logLine,
  logStamp,
  parseEpisodeNumber,
  runCommand,
  runQuiet,
} from './runtime.mjs'
import { EMERGENCY_CLOSURE_HINT, blockRun, desktopAlertMessage, emitAlert, writePrecloseReceipt } from './witness-alert.mjs'
import { isNoTradingWeekReceipt, NO_TRADING_WEEK_COPY, readWeeklyScorecardDelivery } from '../scorecard-window.mjs'

/** @typedef {import('./runtime.mjs').PostCloseContext} PostCloseContext */

/** @param {PostCloseContext} ctx */
async function prepareWeeklyScorecard(ctx) {
  const res = await runCommand(
    ctx.targetNodeBin,
    ['tools/run-weekly-scorecard.mjs', '--episode', ctx.activeEpisode, '--prepare'],
    { ctx, cwd: ctx.podcastDir, env: ctx.env, logPath: ctx.logPath },
  )
  if (res.rc !== 0) {
    await emitAlert(
      ctx,
      `每週對帳單需處理：${ctx.activeEpisode} exit=${res.rc}；請看 每週對帳單.html 與 .tmp/weekly-scorecard/last-attempt.json`,
    )
  } else if (isNoTradingWeekReceipt(readWeeklyScorecardDelivery(path.join(ctx.podcastDir, ctx.activeEpisode)), { episode: ctx.activeEpisode })) {
    logLine(ctx, `${logStamp(new Date(), ctx.env)} 每週對帳單無交易週：${ctx.activeEpisode}（${NO_TRADING_WEEK_COPY}）；固定入口 每週對帳單.html`)
  } else {
    logLine(ctx, `${logStamp(new Date(), ctx.env)} 每週對帳單完成：${ctx.activeEpisode}；固定入口 每週對帳單.html`)
    if (ctx.env.PODCAST_DISABLE_DESKTOP_ALERT !== '1' && (process.platform === 'darwin' || ctx.env.PODCAST_OSASCRIPT_BIN)) {
      const osascript = ctx.env.PODCAST_OSASCRIPT_BIN || '/usr/bin/osascript'
      await runQuiet(osascript, [
        '-e', 'display notification "每週對帳單圖片已備妥，請看 podcast／每週對帳單.html" with title "韭菜之聲"',
      ], { ctx, env: ctx.env }).catch((error) => { if (error instanceof PostCloseExit) throw error })
    }
  }
  return res.rc
}

/** @param {PostCloseContext} ctx */
export async function maybeRunTMinus1Lane(ctx) {
  if (ctx.dow !== 2 && ctx.dow !== 4) return false

  let episodeArg
  let airDate
  let tomorrow
  let applicable
  try {
    const registry = JSON.parse(fs.readFileSync(path.join(ctx.podcastDir, 'episode-registry.json'), 'utf8'))
    episodeArg = registry.active_episode
    const entry = registry.episodes[episodeArg]
    airDate = entry.air_date
    if (!isValidIsoDate(airDate)) throw new Error(`Invalid air_date: ${airDate}`)
    tomorrow = addIsoDays(ctx.today, 1)
    const number = parseEpisodeNumber(episodeArg)
    if (!Number.isFinite(number)) throw new Error(`Invalid episode: ${episodeArg}`)
    applicable = airDate === tomorrow && number >= 53
  } catch {
    await blockRun(ctx, 'preclose-lane-window', 2, `T-1 preclose lane 判定失敗：TODAY=${ctx.today}`)
  }

  logLine(
    ctx,
    `${applicable ? 'T_MINUS_1_PRECLOSE' : 'T_MINUS_1_NOT_APPLICABLE'} episode=${episodeArg} air_date=${airDate} tomorrow=${tomorrow}`,
  )
  if (!applicable) return false

  ctx.activeEpisode = episodeArg
  const epNum = parseEpisodeNumber(ctx.activeEpisode)
  if (ctx.dow === 2 && epNum >= 59) {
    const q4 = await runCommand(
      ctx.targetNodeBin,
      ['tools/check-industry-q4-due.mjs', '--episode', ctx.activeEpisode, '--today', ctx.today],
      { ctx, cwd: ctx.podcastDir, env: ctx.env, logPath: ctx.logPath },
    )
    if (q4.rc !== 0) {
      await emitAlert(
        ctx,
        `T-1 產業地圖 W04 到期未完成：${ctx.activeEpisode} check=${q4.rc}；請看本輪 log 的 W04_RECHECK_BLOCKED；出卡與盤前收料照常`,
        `W04 到期未完成：${ctx.activeEpisode}，請看本輪盤後紀錄`,
      )
    }
  }

  let scorecardRc = 0
  if (ctx.dow === 2) {
    scorecardRc = await prepareWeeklyScorecard(ctx)
  }

  const preclosePath = path.join(ctx.podcastDir, ctx.activeEpisode, 'editorial-intake.preclose.json')
  let disposition = 'ran'
  let collectRc = 0
  let collectBothMarketsNoData = false
  if (isRegularFileFollow(preclosePath)) {
    disposition = 'skipped-existing'
    logLine(ctx, `${logStamp(new Date(), ctx.env)} SKIP collect preclose：${ctx.activeEpisode} 盤前底已凍結，只重驗不重收`)
  } else {
    const collectRes = await runCommand(
      ctx.targetNodeBin,
      ['tools/collect-editorial-intake.mjs', '--episode', 'auto', '--phase', 'preclose', '--week', ctx.monday, '--baseline', ctx.lastFri],
      {
        ctx,
        cwd: ctx.podcastDir,
        env: ctx.env,
        logPath: ctx.logPath,
        useStepResultFile: true,
      },
    )
    collectRc = collectRes.rc
    collectBothMarketsNoData = collectRes.stepResult?.both_markets_no_data === true
  }

  let checkRc = -1
  if (collectRc === 0) {
    const checkRes = await runCommand(
      ctx.targetNodeBin,
      ['tools/check-editorial-intake.mjs', 'auto', '--phase', 'preclose'],
      { ctx, cwd: ctx.podcastDir, env: ctx.env, logPath: ctx.logPath },
    )
    checkRc = checkRes.rc
  }

  writePrecloseReceipt(ctx, { collectRc, checkRc, disposition })
  if (collectRc !== 0) {
    const hint = collectBothMarketsNoData ? EMERGENCY_CLOSURE_HINT : ''
    await emitAlert(
      ctx,
      `T-1 preclose lane 未完成：${ctx.activeEpisode} collect=${collectRc}；未寫 T 日 witness${hint}`,
      desktopAlertMessage(collectBothMarketsNoData),
    )
    throw new PostCloseExit(collectRc)
  }
  if (checkRc !== 0) {
    await emitAlert(ctx, `T-1 preclose lane 未完成：${ctx.activeEpisode} check=${checkRc}；未寫 T 日 witness`)
    throw new PostCloseExit(checkRc)
  }
  logLine(ctx, `${logStamp(new Date(), ctx.env)} T-1 preclose lane 完成：${ctx.activeEpisode}；未跑 recording/release，未寫 T 日 witness`)
  throw new PostCloseExit(scorecardRc)
}
