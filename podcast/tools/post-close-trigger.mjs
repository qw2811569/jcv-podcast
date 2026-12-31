#!/usr/bin/env node
// 盤後自動觸發總管（由 post-close-trigger.sh 監護薄殼在前景啟動，取得 OS advisory lock 後執行）。
// 階段拆分在 tools/lib/post-close/*.mjs；本檔只負責串起流程。
// 整輪彙總警報 spool 與 EXIT trap 留在 post-close-trigger.sh。
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  PostCloseExit,
  createContext,
  logLine,
  parseEpisodeNumber,
} from './lib/post-close/runtime.mjs'
import {
  checkWeekday,
  initializeProductionEpisode,
  logStartupBanner,
  logTransportAndFingerprints,
  resolveDateWindow,
  syncPublishedRegistry,
  validateNodeRuntime,
  verifyActiveEpisodeAndBudget,
} from './lib/post-close/preflight.mjs'
import { maybeRunTMinus1Lane } from './lib/post-close/t-minus-1.mjs'
import { resolveRawFirstMode, runReadOnlyRetry } from './lib/post-close/retry-mode.mjs'
import { runFridayIntake } from './lib/post-close/friday-intake.mjs'
import { legacyReleaseFirstHandoff, prepareCowork, rawFirstHandoff } from './lib/post-close/handoff.mjs'
import { writeWitness } from './lib/post-close/witness-alert.mjs'

const DEFAULT_PODCAST_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const DEFAULT_NODE_BIN = '/Users/chenkuichen/.nvm/versions/node/v24.13.1/bin/node'

export async function runPostCloseTrigger({
  podcastDir = DEFAULT_PODCAST_DIR,
  targetNodeBin = DEFAULT_NODE_BIN,
  env = process.env,
  now = new Date(),
  pid = process.pid,
} = {}) {
  const ctx = createContext({ podcastDir, targetNodeBin, env, now, pid })

  let exitCode = 0
  try {
    logStartupBanner(ctx)
    await validateNodeRuntime(ctx)
    checkWeekday(ctx)
    await logTransportAndFingerprints(ctx)
    await resolveDateWindow(ctx)
    await syncPublishedRegistry(ctx)
    await initializeProductionEpisode(ctx)

    // T-1 lane (Tue/Thu) exits via PostCloseExit when applicable.
    await maybeRunTMinus1Lane(ctx)

    await verifyActiveEpisodeAndBudget(ctx)

    const epNum = parseEpisodeNumber(ctx.activeEpisode)
    if (Number.isFinite(epNum) && epNum >= 53) {
      await resolveRawFirstMode(ctx)
    }

    if (ctx.rawFirstMode !== 'first-delivery') {
      await runReadOnlyRetry(ctx, { prepareCowork })
    }

    await runFridayIntake(ctx, {
      onResumeRawFirst: rawFirstHandoff,
      onPrepareCowork: prepareCowork,
    })

    writeWitness(ctx, {
      status: 'RUNNING',
      phase: 'preflight',
      exitCode: 0,
      message: 'Node runtime、active episode 與 Friday intake window 驗證完成',
      alert: false,
    })

    if (Number.isFinite(epNum) && epNum >= 53) {
      await rawFirstHandoff(ctx)
    } else {
      await legacyReleaseFirstHandoff(ctx)
    }
  } catch (error) {
    if (error instanceof PostCloseExit) {
      exitCode = error.exitCode
    } else {
      exitCode = 1
      const detail = error instanceof Error ? (error.stack ?? error.message) : String(error)
      try {
        logLine(ctx, `POST_CLOSE_UNHANDLED_ERROR ${detail}`)
      } catch {
        // Ignore logging failure.
      }
      process.stderr.write(`${detail}\n`)
    }
  }

  return exitCode
}

const isMain = Boolean(
  process.argv[1]
  && (() => {
    try {
      return fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))
    } catch {
      return path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
    }
  })(),
)
if (isMain) {
  if (process.argv[2] === '--self-check') {
    process.stdout.write('POSTCLOSE_JS_OK\n')
    process.exitCode = 0
  } else {
    const targetNodeBin = process.argv[2] || DEFAULT_NODE_BIN
    const code = await runPostCloseTrigger({
      podcastDir: DEFAULT_PODCAST_DIR,
      targetNodeBin,
      env: process.env,
    })
    process.exitCode = code
  }
}
