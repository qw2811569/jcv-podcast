// Read-only retry classification & execution (EP53+) for post-close-trigger.mjs.
// Runs before any witness write or collector so existing latest.json bytes
// bound by Cowork brief SHA-256 are never clobbered.
import fs from 'node:fs'
import path from 'node:path'
import {
  PostCloseExit,
  existsFollow,
  existsOrSymlink,
  isRegularFileFollow,
  isSymlink,
  logLine,
  logStamp,
  runCommand,
} from './runtime.mjs'
import { runOrBlockRetry } from './retry-collect.mjs'
import { blockRetry } from './witness-alert.mjs'
import { recheckWedCanonicals } from './wednesday-raw.mjs'
import { isNoTradingWeekEpisode, NO_TRADING_WEEK_COPY } from '../scorecard-window.mjs'

/** @typedef {import('./runtime.mjs').PostCloseContext} PostCloseContext */

/** @param {PostCloseContext} ctx */
export async function resolveRawFirstMode(ctx) {
  const briefPath = path.join(ctx.podcastDir, ctx.activeEpisode, 'cowork/brief.research.json')
  const stagedDir = path.join(ctx.podcastDir, ctx.activeEpisode, 'cowork/staged')
  const stagedResearchPack = path.join(stagedDir, 'research-pack.md')

  // Match baseline `[ -L "$brief_path" ] || { [ -e "$brief_path" ] && [ ! -f "$brief_path" ]; }`
  if (isSymlink(briefPath) || (existsFollow(briefPath) && !isRegularFileFollow(briefPath))) {
    await blockRetry(ctx, 'cowork-brief-path', 4, 'research brief 路徑不是一般檔案；保留現況，不補建或覆寫')
  }

  // Match baseline `[ ! -f "$LATEST_RECEIPT" ]` (follows valid symlink)
  if (!isRegularFileFollow(ctx.latestReceipt)) {
    if (existsOrSymlink(stagedDir)) {
      await blockRetry(ctx, 'cowork-witness-missing', 4, '已有 staged 但 witness 缺失；保留交付版本，先核對來源')
    }
    if (isRegularFileFollow(briefPath)) {
      await blockRetry(ctx, 'cowork-witness-missing', 4, '已存在 research brief 但 witness 缺失；保留交付版本，先核對來源')
    }
    logLine(ctx, `${logStamp(new Date(), ctx.env)} RAW_FIRST_MODE=first-delivery reason=no-witness`)
    return
  }

  const witnessRes = await runCommand(
    ctx.targetNodeBin,
    ['tools/check-post-close-witness.mjs', '--check', '--episode', ctx.activeEpisode],
    { ctx, cwd: ctx.podcastDir, env: ctx.env, logPath: ctx.logPath },
  )
  if (witnessRes.rc !== 0) {
    if (isRegularFileFollow(briefPath)) {
      const partialRes = await runCommand(
        ctx.targetNodeBin,
        ['tools/check-post-close-witness.mjs', '--check', '--allow-partial-research', '--episode', ctx.activeEpisode],
        { ctx, cwd: ctx.podcastDir, env: ctx.env, logPath: ctx.logPath },
      )
      if (partialRes.rc === 0) {
        ctx.rawFirstMode = 'delivered'
        ctx.rawFirstPartialResearch = true
        logLine(
          ctx,
          `${logStamp(new Date(), ctx.env)} RAW_FIRST_MODE=delivered episode=${ctx.activeEpisode} partial_research=1 reason=partial-research-witness-passed-checker（只交研究，非錄音／發布就緒）`,
        )
        return
      }
    }
    if (existsOrSymlink(stagedDir)) {
      await blockRetry(ctx, 'cowork-witness-drift', witnessRes.rc, '已有 staged 但 witness 不合法；不得改寫已交接來源')
    }
    if (isRegularFileFollow(briefPath)) {
      await blockRetry(ctx, 'cowork-witness-drift', witnessRes.rc, '已存在 research brief 但 witness 不合法；不得改寫已交接來源')
    }
    logLine(ctx, `${logStamp(new Date(), ctx.env)} RAW_FIRST_MODE=first-delivery reason=witness-checker-exit-${witnessRes.rc}`)
    return
  }

  let resolved
  try {
    if (isRegularFileFollow(briefPath)) {
      resolved = 'delivered'
    } else {
      let staged = false
      if (isRegularFileFollow(stagedResearchPack)) {
        try {
          staged = fs.readFileSync(stagedResearchPack, 'utf8').trim() !== ''
        } catch {
          staged = true
        }
      }
      resolved = staged ? 'consumed-drift' : 'handoff-retry'
    }
  } catch {
    await blockRetry(ctx, 'raw-first-mode', 2, '重試分類失敗：無法判讀 brief／staged 路徑；保留 witness 原 bytes')
    return
  }
  ctx.rawFirstMode = resolved
  logLine(ctx, `${logStamp(new Date(), ctx.env)} RAW_FIRST_MODE=${ctx.rawFirstMode} episode=${ctx.activeEpisode} reason=current-witness-passed-checker`)
}

/**
 * @param {PostCloseContext} ctx
 * @param {{ prepareCowork: (ctx: PostCloseContext) => Promise<number> }} deps
 */
export async function runReadOnlyRetry(ctx, { prepareCowork }) {
  if (ctx.rawFirstMode === 'delivered') {
    const registry = JSON.parse(fs.readFileSync(path.join(ctx.podcastDir, 'episode-registry.json'), 'utf8'))
    if (registry?.episodes?.[ctx.activeEpisode]?.status === 'published') {
      logLine(ctx, `${logStamp(new Date(), ctx.env)} RETRY_NOOP ${ctx.activeEpisode}：這集已上架，不用再做`)
      throw new PostCloseExit(0)
    }
  }
  if (ctx.rawFirstMode === 'consumed-drift') {
    await blockRetry(
      ctx,
      'cowork-staged-consumed',
      4,
      `${ctx.activeEpisode} 已有主筆 staged 產出但 research brief 缺失；重跑 prepare 會換掉已使用的來源。已保留 witness 原 bytes，請核對 brief 與 staged 產出`,
    )
  }

  const epDir = path.join(ctx.podcastDir, ctx.activeEpisode)
  const lateStartPath = path.join(epDir, 'editorial-intake.late-start.json')
  if (isRegularFileFollow(lateStartPath)) {
    for (const provenance of ['editorial-intake.preclose.json', 'editorial-intake.postclose-delta.json']) {
      if (existsOrSymlink(path.join(epDir, provenance))) {
        await blockRetry(
          ctx,
          'editorial-intake-provenance-conflict',
          2,
          `${ctx.activeEpisode} late-start 不得與 preclose／postclose 同集並存；停止以免混用候選底`,
        )
      }
    }
    await runOrBlockRetry(
      ctx,
      'editorial-intake-late-start-check',
      'late-start editorial intake checker 未通過',
      ['tools/check-editorial-intake.mjs', 'auto', '--phase', 'late-start'],
    )
  } else {
    await runOrBlockRetry(
      ctx,
      'editorial-intake-preclose-check',
      'preclose editorial intake checker 未通過',
      ['tools/check-editorial-intake.mjs', 'auto', '--phase', 'preclose'],
    )
    await runOrBlockRetry(
      ctx,
      'editorial-intake-postclose-check',
      'postclose editorial intake checker 未通過',
      ['tools/check-editorial-intake.mjs', 'auto', '--phase', 'postclose'],
    )
  }

  if (ctx.dow !== 5) {
    await recheckWedCanonicals(ctx, runOrBlockRetry, { isRetry: true })
    if (isNoTradingWeekEpisode(ctx.podcastDir, ctx.activeEpisode, { allowWindowFallback: true })) {
      logLine(ctx, `${logStamp(new Date(), ctx.env)} SKIP weekly-scorecard retry verify：${ctx.activeEpisode} ${NO_TRADING_WEEK_COPY}`)
    } else {
      await runOrBlockRetry(
        ctx,
        'weekly-scorecard-data-only-verify',
        '每週對帳單 --data-only 驗證未通過',
        ['tools/verify-weekly-scorecard.mjs', '--episode', ctx.activeEpisode, '--data-only'],
      )
    }
  }

  if (ctx.rawFirstMode === 'delivered') {
    await runOrBlockRetry(
      ctx,
      'cowork-brief-recheck',
      '已存在的 research brief 與 current 來源漂移；未重建 brief、未改 witness',
      ['tools/check-cowork-brief.mjs', '--episode', ctx.activeEpisode, '--phase', 'research', '--check', '--allow-late-preview'],
    )
    if (ctx.rawFirstPartialResearch) {
      logLine(ctx, `${logStamp(new Date(), ctx.env)} RETRY_NOOP ${ctx.activeEpisode}：PARTIAL_RESEARCH_ONLY（只交研究，非錄音／發布就緒）唯讀重驗全過；未重抓、未改 witness、未重跑 prepare`)
    } else {
      logLine(ctx, `${logStamp(new Date(), ctx.env)} RETRY_NOOP ${ctx.activeEpisode}：唯讀重驗全過；未重抓、未改 witness、未重跑 prepare`)
    }
    throw new PostCloseExit(0)
  }

  logLine(ctx, `${logStamp(new Date(), ctx.env)} RETRY_HANDOFF ${ctx.activeEpisode}：原料唯讀重驗通過，補跑 Cowork 交接；未重抓、未改 witness`)
  const handoffRc = await prepareCowork(ctx)
  throw new PostCloseExit(handoffRc)
}
