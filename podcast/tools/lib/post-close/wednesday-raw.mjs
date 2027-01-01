// Wednesday EP53+ intake & canonical raw producers/checkers for post-close-trigger.mjs.
import fs from 'node:fs'
import path from 'node:path'
import { existsOrSymlink, isRegularFileFollow, isValidIsoDate, logLine, logStamp } from './runtime.mjs'
import { collectPostclose, runOrBlock } from './retry-collect.mjs'
import { blockRetry, blockRun } from './witness-alert.mjs'
import { scorecardDataFiles } from '../episode-artifacts.mjs'
import { isNoTradingWeekEpisode, NO_TRADING_WEEK_COPY } from '../scorecard-window.mjs'

/**
 * @typedef {import('./runtime.mjs').PostCloseContext} PostCloseContext
 * @typedef {import('./witness-alert.mjs').BlockDeps} BlockDeps
 * @typedef {(ctx: PostCloseContext, phase: string, label: string, args: string[], deps?: BlockDeps) => Promise<void>} StepRunner
 */

/** @param {PostCloseContext} ctx */
export function wedMarketPackFile(ctx) {
  const epDir = path.join(ctx.podcastDir, ctx.activeEpisode)
  if (isRegularFileFollow(path.join(epDir, 'market-pack.json'))) {
    return 'market-pack.json'
  }
  if (isRegularFileFollow(path.join(epDir, 'recording-market-pack.json'))) {
    return 'recording-market-pack.json'
  }
  return 'market-pack.json'
}

/**
 * @param {string} packPath
 * @param {string} today
 */
export function wedRecordingFallbackOk(packPath, today) {
  let pack
  try {
    pack = JSON.parse(fs.readFileSync(packPath, 'utf8'))
  } catch (error) {
    return { ok: false, message: `${packPath} 讀不到：${/** @type {any} */ (error)?.message ?? error}` }
  }
  const fresh = pack?.extensions?.recording_freshness ?? {}
  const problems = []
  if (pack?.as_of !== today || fresh?.price_as_of !== today) {
    problems.push(`price_as_of=${fresh?.price_as_of ?? 'None'} as_of=${pack?.as_of ?? 'None'} 不是今天 ${today}`)
  }
  if (fresh?.is_fallback !== true) {
    problems.push('recording_freshness.is_fallback 不是 true')
  }
  const institutional = fresh?.institutional_as_of
  const todayOk = isValidIsoDate(today)
  const instOk = isValidIsoDate(institutional)
  if (!todayOk || !instOk || !(institutional < today)) {
    problems.push(`institutional_as_of=${institutional ?? 'None'} 不是早於 ${today} 的有效 ISO 日期`)
  }
  if (problems.length) {
    return { ok: false, message: problems.join('；') }
  }
  return { ok: true, message: `price_as_of=${today} institutional_as_of=${institutional}` }
}

/** @returns {BlockDeps} */
function independentDeps() {
  return {
    onIndependentWedMarketSector: (subCtx, opts) => wednesdayMarketAndSector(subCtx, opts),
    onIndependentWedScorecard: (subCtx) => wednesdayScorecard(subCtx),
  }
}

/**
 * @param {PostCloseContext} ctx
 * @param {StepRunner} runner
 * @param {{ isRetry?: boolean }} [options]
 */
export async function recheckWedMarketPack(ctx, runner, { isRetry = false } = {}) {
  const packFile = wedMarketPackFile(ctx)
  const deps = isRetry ? undefined : independentDeps()
  if (packFile === 'recording-market-pack.json') {
    await runner(
      ctx,
      'market-pack-check',
      'recording market pack canonical checker 未通過',
      ['tools/check-market-pack.mjs', '--pack', `${ctx.activeEpisode}/${packFile}`, '--profile', 'recording'],
      deps,
    )
    const check = wedRecordingFallbackOk(path.join(ctx.podcastDir, ctx.activeEpisode, packFile), ctx.marketAsOf || ctx.today)
    if (!check.ok) {
      const message = `recording market pack 不是今天的法人 fallback：${check.message}`
      if (isRetry) {
        await blockRetry(ctx, 'market-pack-check', 2, `${message}；已保留既有 post-close witness bytes`)
      }
      await blockRun(ctx, 'market-pack-check', 2, message, independentDeps())
    }
    logLine(ctx, `${logStamp(new Date(), ctx.env)} MARKET_PACK_INSTITUTIONAL_FALLBACK ${ctx.activeEpisode} ${check.message}；市場錨＝${packFile}，稿內法人只能算到 institutional_as_of`)
  } else {
    await runner(
      ctx,
      'market-pack-check',
      'market pack canonical checker 未通過',
      ['tools/check-market-pack.mjs', '--pack', `${ctx.activeEpisode}/market-pack.json`],
      deps,
    )
  }
}

/**
 * @param {PostCloseContext} ctx
 * @param {StepRunner} runner
 * @param {{ isRetry?: boolean }} [options]
 */
export async function recheckWedSectorBoard(ctx, runner, { isRetry = false } = {}) {
  const packFile = wedMarketPackFile(ctx)
  const deps = isRetry ? undefined : independentDeps()
  await runner(
    ctx,
    'sector-board-check',
    '族群榜 canonical checker 未通過',
    ['tools/check-sector-board.mjs', '--scan', `${ctx.activeEpisode}/sector-board.json`, '--market-pack', `${ctx.activeEpisode}/${packFile}`],
    deps,
  )
}

/**
 * @param {PostCloseContext} ctx
 * @param {StepRunner} runner
 * @param {{ isRetry?: boolean }} [options]
 */
export async function recheckWedCanonicals(ctx, runner, options = {}) {
  await recheckWedMarketPack(ctx, runner, options)
  await recheckWedSectorBoard(ctx, runner, options)
}

/** @param {PostCloseContext} ctx */
export async function collectWedMarketPack(ctx) {
  const deps = independentDeps()
  const rc = await collectPostclose(ctx, 'market-pack-collect', [
    'tools/collect-market-pack.mjs', '--episode', ctx.activeEpisode, '--week', ctx.monday, '--baseline', ctx.lastFri,
  ])
  if (rc === 0) {
    await runOrBlock(
      ctx,
      'market-pack-draft-check',
      'market pack draft checker 未通過',
      ['tools/check-market-pack.mjs', '--pack', `${ctx.activeEpisode}/market-pack.draft.json`],
      deps,
    )
    await runOrBlock(
      ctx,
      'market-pack-promote',
      'market pack 升格失敗',
      ['tools/promote-draft.mjs', ctx.activeEpisode, 'market-pack'],
      deps,
    )
    return
  }
  if (ctx.collectKind !== 'T86_NOT_PUBLISHED') {
    await blockRun(ctx, 'market-pack-collect', rc, `market pack 收集失敗（exit ${rc}）`, deps)
  }
  ctx.recordingFallback = true
  logLine(ctx, `${logStamp(new Date(), ctx.env)} MARKET_PACK_T86_FALLBACK ${ctx.activeEpisode}：canonical 唯一缺件是 ${ctx.today} TWSE T86 個股法人尚未發布；依 2026-12-09 本人裁示改收 recording pack（價格／廣度到 ${ctx.today}，法人停在前一完整交易日）`)
  await runOrBlock(
    ctx,
    'market-pack-collect',
    'recording market pack 收集失敗',
    ['tools/collect-market-pack.mjs', '--episode', ctx.activeEpisode, '--week', ctx.monday, '--baseline', ctx.lastFri, '--recording'],
    deps,
  )
  await runOrBlock(
    ctx,
    'market-pack-draft-check',
    'recording market pack draft checker 未通過',
    ['tools/check-market-pack.mjs', '--pack', `${ctx.activeEpisode}/recording-market-pack.draft.json`, '--profile', 'recording'],
    deps,
  )
  const check = wedRecordingFallbackOk(path.join(ctx.podcastDir, ctx.activeEpisode, 'recording-market-pack.draft.json'), ctx.marketAsOf || ctx.today)
  if (!check.ok) {
    await blockRun(ctx, 'market-pack-draft-check', 2, `recording market pack 不是今天的法人 fallback，不升格：${check.message}`, deps)
  }
  await runOrBlock(
    ctx,
    'market-pack-promote',
    'recording market pack 升格失敗',
    ['tools/promote-draft.mjs', ctx.activeEpisode, 'recording-market-pack'],
    deps,
  )
}

/**
 * @param {PostCloseContext} ctx
 * @param {{ marketOnly?: boolean }} [options]
 */
export async function wednesdayMarketAndSector(ctx, { marketOnly = false } = {}) {
  const deps = independentDeps()
  const epDir = path.join(ctx.podcastDir, ctx.activeEpisode)
  if (isRegularFileFollow(path.join(epDir, 'market-pack.json'))) {
    logLine(ctx, `${logStamp(new Date(), ctx.env)} SKIP collect/promote market-pack：canonical 已存在，不重抓、不覆寫已交接的 bytes；下面仍重驗`)
  } else if (isRegularFileFollow(path.join(epDir, 'recording-market-pack.json'))) {
    logLine(ctx, `${logStamp(new Date(), ctx.env)} SKIP collect/promote market-pack：本集已升格 recording-market-pack.json（法人層停在前一完整交易日）；T86 晚到也不補建 market-pack.json、不覆寫已交接的 bytes；下面仍重驗`)
  } else {
    await collectWedMarketPack(ctx)
  }

  await recheckWedMarketPack(ctx, runOrBlock)
  if (marketOnly) return

  const marketPackFile = wedMarketPackFile(ctx)
  if (isRegularFileFollow(path.join(epDir, 'sector-board.json'))) {
    logLine(ctx, `${logStamp(new Date(), ctx.env)} SKIP collect/promote sector-board：canonical 已存在，不重抓、不覆寫已交接的 bytes；下面仍重驗`)
  } else {
    const collectArgs = [
      'tools/collect-sector-board.mjs', '--episode', ctx.activeEpisode, '--baseline', ctx.lastFri, '--end', ctx.marketAsOf || ctx.today,
      ...(marketPackFile === 'recording-market-pack.json' ? ['--market-pack', `${ctx.activeEpisode}/${marketPackFile}`] : []),
    ]
    await runOrBlock(ctx, 'sector-board-collect', '族群榜收集失敗', collectArgs, deps)
    await runOrBlock(
      ctx,
      'sector-board-draft-check',
      '族群榜 draft checker 未通過',
      ['tools/check-sector-board.mjs', '--scan', `${ctx.activeEpisode}/sector-board.draft.json`, '--market-pack', `${ctx.activeEpisode}/${marketPackFile}`],
      deps,
    )
    await runOrBlock(
      ctx,
      'sector-board-promote',
      '族群榜升格失敗',
      ['tools/promote-draft.mjs', ctx.activeEpisode, 'sector-board'],
      deps,
    )
  }

  await recheckWedSectorBoard(ctx, runOrBlock)
}

/** @param {PostCloseContext} ctx */
export async function wednesdayScorecard(ctx) {
  const deps = independentDeps()
  const epDir = path.join(ctx.podcastDir, ctx.activeEpisode)
  const scorecardJson = scorecardDataFiles(epDir)[0]?.name ?? ''
  if (!scorecardJson && isNoTradingWeekEpisode(ctx.podcastDir, ctx.activeEpisode)) {
    logLine(ctx, `${logStamp(new Date(), ctx.env)} SKIP weekly-scorecard：${ctx.activeEpisode} ${NO_TRADING_WEEK_COPY}`)
    return
  }
  if (!scorecardJson && isNoTradingWeekEpisode(ctx.podcastDir, ctx.activeEpisode, { allowWindowFallback: true })) {
    await runOrBlock(
      ctx,
      'weekly-scorecard-no-trading-receipt',
      '每週對帳單無交易週收據補寫失敗',
      ['tools/run-weekly-scorecard.mjs', '--episode', ctx.activeEpisode, '--prepare'],
      deps,
    )
    logLine(ctx, `${logStamp(new Date(), ctx.env)} SKIP weekly-scorecard verify：${ctx.activeEpisode} ${NO_TRADING_WEEK_COPY}（已補寫無交易週收據）`)
    return
  }
  if (scorecardJson) {
    logLine(ctx, `${logStamp(new Date(), ctx.env)} SKIP collect-weekly-scorecard：已有 ${scorecardJson}，只重驗不重建`)
  } else {
    await runOrBlock(
      ctx,
      'weekly-scorecard-collect',
      '每週對帳單資料收集失敗',
      ['tools/collect-weekly-scorecard.mjs', '--episode', ctx.activeEpisode],
      deps,
    )
    const afterMatches = scorecardDataFiles(epDir)
    if (!afterMatches.length && isNoTradingWeekEpisode(ctx.podcastDir, ctx.activeEpisode, { allowWindowFallback: true })) {
      logLine(ctx, `${logStamp(new Date(), ctx.env)} SKIP weekly-scorecard verify：${ctx.activeEpisode} ${NO_TRADING_WEEK_COPY}`)
      return
    }
  }
  await runOrBlock(
    ctx,
    'weekly-scorecard-data-only-verify',
    '每週對帳單 --data-only 驗證未通過',
    ['tools/verify-weekly-scorecard.mjs', '--episode', ctx.activeEpisode, '--data-only'],
    deps,
  )
}

/** @param {PostCloseContext} ctx */
export async function wednesdayIntakeAndRaw(ctx) {
  const deps = independentDeps()
  const epDir = path.join(ctx.podcastDir, ctx.activeEpisode)
  const preclosePath = path.join(epDir, 'editorial-intake.preclose.json')
  const postclosePath = path.join(epDir, 'editorial-intake.postclose-delta.json')
  const lateStartPath = path.join(epDir, 'editorial-intake.late-start.json')

  if (isRegularFileFollow(lateStartPath)) {
    if (existsOrSymlink(preclosePath) || existsOrSymlink(postclosePath)) {
      await blockRun(
        ctx,
        'editorial-intake-provenance-conflict',
        2,
        `${ctx.activeEpisode} late-start 不得與 preclose／postclose 同集並存；停止以免混用候選底`,
        deps,
      )
    }
    await runOrBlock(
      ctx,
      'editorial-intake-late-start-check',
      'late-start editorial intake checker 未通過',
      ['tools/check-editorial-intake.mjs', 'auto', '--phase', 'late-start'],
      deps,
    )
    ctx.recordingReadyMessage = '錄音資料與 late-start editorial intake 已就緒（無 preclose→postclose 差分）'
    logLine(ctx, `${logStamp(new Date(), ctx.env)} SKIP preclose/postclose：${ctx.activeEpisode} 使用已驗 late-start 候選底；後續 canonical market／sector／scorecard 照常驗收`)
  } else if (!isRegularFileFollow(preclosePath)) {
    await blockRun(
      ctx,
      'editorial-intake-preclose-missing',
      2,
      `${ctx.activeEpisode} 缺 preclose 與 late-start 候選底；週三不得憑空建立 postclose delta`,
      deps,
    )
  } else {
    await runOrBlock(
      ctx,
      'editorial-intake-preclose-check',
      'preclose editorial intake checker 未通過',
      ['tools/check-editorial-intake.mjs', 'auto', '--phase', 'preclose'],
      deps,
    )
    await runOrBlock(
      ctx,
      'editorial-intake-postclose-collect',
      'postclose editorial intake 建立失敗；未宣稱 READY',
      ['tools/collect-editorial-intake.mjs', '--episode', 'auto', '--phase', 'postclose', '--week', ctx.monday, '--baseline', ctx.lastFri],
      deps,
    )
    await runOrBlock(
      ctx,
      'editorial-intake-postclose-check',
      'postclose editorial intake checker 未通過；未宣稱 READY',
      ['tools/check-editorial-intake.mjs', 'auto', '--phase', 'postclose'],
      deps,
    )
    ctx.recordingReadyMessage = '錄音資料與 postclose editorial intake 已就緒'
  }

  await wednesdayMarketAndSector(ctx)
  await wednesdayScorecard(ctx)
}
