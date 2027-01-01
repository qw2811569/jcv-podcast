// Friday intake window, route declaration, late-start check, and postclose
// snapshot collection/resume for post-close-trigger.mjs.
import fs from 'node:fs'
import path from 'node:path'
import {
  PostCloseExit,
  existsOrSymlink,
  isRegularFileFollow,
  isValidIsoDate,
  logLine,
  logStamp,
  parseEpisodeNumber,
  runCommand,
  runQuiet,
  taipeiParts,
} from './runtime.mjs'
import { collectPostclose, runOrBlock } from './retry-collect.mjs'
import { blockRun, deferRun } from './witness-alert.mjs'

/** @typedef {import('./runtime.mjs').PostCloseContext} PostCloseContext */

/** @param {Date} date */
function formatTaipeiSeconds(date) {
  const p = taipeiParts(date)
  return `${p.isoDate}T${p.hmsStr}+08:00`
}

/** @param {unknown} isoText */
function hasTimezoneOffset(isoText) {
  return /(?:Z|[+-]\d{2}:?\d{2})$/iu.test(String(isoText ?? '').trim())
}

/** @param {PostCloseContext} ctx */
export async function declareFridayRoute(ctx) {
  if (ctx.dow === 5 && ctx.today > '2026-11-05') {
    await runOrBlock(
      ctx,
      'friday-route-declare',
      '週五 producer route 身分／事前宣告失敗',
      ['tools/lib/friday-release-route.mjs', '--declare'],
    )
  }
}

/**
 * @param {PostCloseContext} ctx
 * @param {string} closureLastComplete
 */
export function evaluateFridayPostcloseWindow(ctx, closureLastComplete) {
  try {
    const registry = JSON.parse(fs.readFileSync(path.join(ctx.podcastDir, 'episode-registry.json'), 'utf8'))
    const episodeArg = registry.active_episode
    const entry = registry.episodes[episodeArg]
    const airDate = entry.air_date
    if (!isValidIsoDate(airDate)) throw new Error(`air_date 無效：${airDate}`)
    if (entry.slot_type !== 'fri') {
      throw new Error(`active episode slot 必須是 fri，收到 ${entry.slot_type}`)
    }
    const testNow = ctx.env.PODCAST_TEST_NOW || ''
    let nowDate
    if (testNow) {
      if (!hasTimezoneOffset(testNow)) throw new Error('now 必須含時區')
      nowDate = new Date(testNow)
      if (Number.isNaN(nowDate.getTime())) throw new Error(`Invalid isoformat string: '${testNow}'`)
    } else {
      nowDate = new Date()
    }
    const nowTaipei = taipeiParts(nowDate)
    if (nowTaipei.isoDate !== airDate) {
      throw new Error(`now Asia/Taipei 日期 ${nowTaipei.isoDate} 與 air_date ${airDate} 不一致`)
    }
    if (closureLastComplete) {
      if (!isValidIsoDate(closureLastComplete)) throw new Error(`Invalid isoformat string: '${closureLastComplete}'`)
      if (closureLastComplete >= airDate) {
        throw new Error('休市日最後完整交易日必須早於 air_date')
      }
    }
    const notBeforeIso = `${airDate}T${closureLastComplete ? '00:00:00' : '15:30:00'}+08:00`
    const notBeforeMs = Date.parse(notBeforeIso)
    const nowText = formatTaipeiSeconds(nowDate)
    if (nowDate.getTime() < notBeforeMs) {
      return {
        rc: 3,
        episode: episodeArg,
        output: `POST_CLOSE_INTAKE_DEFERRED episode=${episodeArg} now=${nowText} not_before=${notBeforeIso} reason=${closureLastComplete ? 'confirmed_market_closure' : 'friday_floor_15:30'}`,
      }
    }
    const retryMs = Date.parse(`${airDate}T17:30:00+08:00`)
    const retry = nowDate.getTime() >= retryMs
    const canonical = path.join(ctx.podcastDir, episodeArg, 'editorial-intake.postclose-delta.json')
    const canonicalExists = isRegularFileFollow(canonical)
    return {
      rc: 0,
      episode: episodeArg,
      canonicalExists,
      output: `POST_CLOSE_INTAKE_WINDOW_READY episode=${episodeArg} now=${nowText} not_before=${notBeforeIso} attempt=${retry ? 'retry' : 'first'} canonical_exists=${canonicalExists ? 'true' : 'false'}`,
    }
  } catch (error) {
    return {
      rc: 2,
      episode: '',
      canonicalExists: false,
      output: `POST_CLOSE_INTAKE_WINDOW_BLOCKED ${/** @type {any} */ (error)?.message ?? error}`,
    }
  }
}

/**
 * @param {PostCloseContext} ctx
 * @param {{
 *   onResumeRawFirst: (ctx: PostCloseContext) => Promise<void>,
 *   onPrepareCowork: (ctx: PostCloseContext) => Promise<number>,
 * }} deps
 */
export async function runFridayIntake(ctx, { onResumeRawFirst, onPrepareCowork }) {
  if (ctx.dow !== 5) return
  const epDir = path.join(ctx.podcastDir, ctx.activeEpisode)
  const lateStartPath = path.join(epDir, 'editorial-intake.late-start.json')

  if (isRegularFileFollow(lateStartPath)) {
    for (const provenance of ['editorial-intake.preclose.json', 'editorial-intake.postclose-delta.json']) {
      if (existsOrSymlink(path.join(epDir, provenance))) {
        await blockRun(
          ctx,
          'editorial-intake-provenance-conflict',
          2,
          `${ctx.activeEpisode} late-start 不得與 preclose／postclose 同集並存；停止以免混用候選底`,
        )
      }
    }
    await declareFridayRoute(ctx)
    await runOrBlock(
      ctx,
      'editorial-intake-late-start-check',
      'late-start editorial intake checker 未通過',
      ['tools/check-editorial-intake.mjs', 'auto', '--phase', 'late-start'],
    )
    ctx.recordingReadyMessage = '錄音資料與 late-start editorial intake 已就緒（無 preclose→postclose 差分）'
    logLine(ctx, `${logStamp(new Date(), ctx.env)} SKIP preclose/postclose：${ctx.activeEpisode} 週五使用已驗 late-start 候選底`)
    return
  }

  const precloseRes = await runCommand(
    ctx.targetNodeBin,
    ['tools/check-editorial-intake.mjs', 'auto', '--phase', 'preclose'],
    { ctx, cwd: ctx.podcastDir, env: ctx.env, logPath: ctx.logPath },
  )
  let resolvedToday = ctx.marketAsOf
  if (!resolvedToday) {
    const resolvedTodayRes = await runQuiet(
      ctx.targetNodeBin,
      ['tools/resolve-market-baseline.mjs', ctx.today],
      { ctx, cwd: ctx.podcastDir, env: ctx.env, mergeOutput: false },
    )
    if (resolvedTodayRes.stderr) logLine(ctx, resolvedTodayRes.stderr.replace(/\n$/u, ''))
    resolvedToday = resolvedTodayRes.stdout.replace(/\r?\n$/u, '')
    if (resolvedTodayRes.rc !== 0 || !resolvedToday) {
      await blockRun(ctx, 'date-window', 2, `無法由休市表解析週五交易日：${ctx.today}`)
    }
  }
  const closureLastComplete = resolvedToday !== ctx.today ? resolvedToday : ''

  const win = evaluateFridayPostcloseWindow(ctx, closureLastComplete)
  logLine(ctx, win.output)
  if (win.rc === 0) {
    await declareFridayRoute(ctx)
  }
  if (precloseRes.rc !== 0) {
    await blockRun(
      ctx,
      'editorial-intake-preclose-check',
      precloseRes.rc,
      `preclose editorial intake checker 未通過（exit ${precloseRes.rc}）；不得建立 new-only postclose snapshot`,
    )
  }
  if (win.rc === 3) {
    deferRun(ctx, 'editorial-intake-postclose-not-before', win.output)
  }
  if (win.rc !== 0) {
    await blockRun(ctx, 'editorial-intake-postclose-window', win.rc, win.output)
  }

  if (win.canonicalExists) {
    ctx.activeEpisode = win.episode
    const postCheckRes = await runCommand(
      ctx.targetNodeBin,
      ['tools/check-editorial-intake.mjs', 'auto', '--phase', 'postclose'],
      { ctx, cwd: ctx.podcastDir, env: ctx.env, logPath: ctx.logPath },
    )
    if (postCheckRes.rc !== 0) {
      await blockRun(
        ctx,
        'editorial-intake-postclose-check',
        postCheckRes.rc,
        `已凍結 postclose editorial intake checker 未通過（exit ${postCheckRes.rc}）；未宣稱 READY`,
      )
    }
    const witnessCheckRes = await runCommand(
      ctx.targetNodeBin,
      ['tools/check-post-close-witness.mjs', '--check', '--episode', ctx.activeEpisode],
      { ctx, cwd: ctx.podcastDir, env: ctx.env, logPath: ctx.logPath },
    )
    if (witnessCheckRes.rc !== 0) {
      const epNum = parseEpisodeNumber(ctx.activeEpisode)
      const briefPath = path.join(ctx.podcastDir, ctx.activeEpisode, 'cowork/brief.research.json')
      const stagedPath = path.join(ctx.podcastDir, ctx.activeEpisode, 'cowork/staged')
      if (
        Number.isFinite(epNum) && epNum >= 53
        && ctx.rawFirstMode === 'first-delivery'
        && !existsOrSymlink(briefPath)
        && !existsOrSymlink(stagedPath)
      ) {
        logLine(ctx, `${logStamp(new Date(), ctx.env)} RESUME_AFTER_RAW ${ctx.activeEpisode}：原料已驗、不重收；續跑 recording/evaluation/交接，未宣稱 READY`)
        ctx.recordingReadyMessage = '錄音資料與已凍結 postclose editorial intake 已就緒'
        await onResumeRawFirst(ctx)
        return
      }
      await blockRun(
        ctx,
        'post-close-ready-witness',
        witnessCheckRes.rc,
        `15:30 canonical 已存在，但錄音 READY witness 缺失或不合法（exit ${witnessCheckRes.rc}）；17:30 不得靜默跳過`,
      )
    }
    logLine(ctx, `${logStamp(new Date(), ctx.env)} 17:30 retry SKIP：15:30 canonical 與 READY witness 已通過 checker；保留 witness bytes，不補寫 as-of 後 IR`)
    const handoffRc = await onPrepareCowork(ctx)
    throw new PostCloseExit(handoffRc)
  }

  const collectRc = await collectPostclose(ctx, 'editorial-intake-postclose-collect', [
    'tools/collect-editorial-intake.mjs', '--episode', 'auto', '--phase', 'postclose', '--week', ctx.monday, '--baseline', ctx.lastFri,
  ])
  if (collectRc !== 0) {
    await blockRun(
      ctx,
      'editorial-intake-postclose-collect',
      collectRc,
      `postclose editorial intake 建立失敗（exit ${collectRc}）；未宣稱 READY`,
    )
  }

  const postCheckRes = await runCommand(
    ctx.targetNodeBin,
    ['tools/check-editorial-intake.mjs', 'auto', '--phase', 'postclose'],
    { ctx, cwd: ctx.podcastDir, env: ctx.env, logPath: ctx.logPath },
  )
  if (postCheckRes.rc !== 0) {
    await blockRun(
      ctx,
      'editorial-intake-postclose-check',
      postCheckRes.rc,
      `postclose editorial intake checker 未通過（exit ${postCheckRes.rc}）；未宣稱 READY`,
    )
  }
  ctx.recordingReadyMessage = '錄音資料與 postclose editorial intake 已就緒'
}
