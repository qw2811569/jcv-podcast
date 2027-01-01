// Preflight checks for post-close-trigger.mjs:
// startup banner, Node runtime >=22 validation, weekend guard, source SHA-256
// logging, date window computation, RSS registry sync, episode initialization,
// active episode date gate, and retry budget calculation.
import fs from 'node:fs'
import path from 'node:path'
import { resolvePinnedPython } from '../pinned-python.mjs'
import {
  PostCloseExit,
  assertParentAlive,
  computeWeekWindow,
  isExecutable,
  isValidIsoDate,
  logLine,
  logStamp,
  runQuiet,
  sha256File,
  taipeiParts,
  zonedParts,
  resolveEffectiveTimeZone,
} from './runtime.mjs'
import { blockRun, emitAlert, writeWitness } from './witness-alert.mjs'

/** @typedef {import('./runtime.mjs').PostCloseContext} PostCloseContext */

/** @param {PostCloseContext} ctx */
export function logStartupBanner(ctx) {
  if (ctx.env.JCV_POSTCLOSE_BANNER_WRITTEN === '1') return
  logLine(ctx, '==============================================')
  logLine(ctx, `${logStamp(new Date(), ctx.env)} post-close trigger 啟動 run_id=${ctx.runId}`)
}

/** @param {PostCloseContext} ctx */
export async function validateNodeRuntime(ctx) {
  if (ctx.env.JCV_POSTCLOSE_NODE_VERSION) {
    ctx.nodeVersion = ctx.env.JCV_POSTCLOSE_NODE_VERSION
    return
  }
  if (!isExecutable(ctx.targetNodeBin)) {
    await blockRun(ctx, 'node-runtime', 127, `NODE_RUNTIME_MISSING: ${ctx.targetNodeBin} 不存在或不可執行`)
  }
  const res = await runQuiet(ctx.targetNodeBin, ['--version'], { ctx, env: ctx.env })
  ctx.nodeVersion = res.combined.replace(/\r?\n$/u, '')
  if (res.rc !== 0) {
    await blockRun(ctx, 'node-runtime', 2, `NODE_RUNTIME_INVALID: ${ctx.targetNodeBin} --version exit ${res.rc}`)
  }
  const majorText = ctx.nodeVersion.replace(/^v/u, '').split('.')[0]
  if (!majorText || !/^\d+$/u.test(majorText)) {
    await blockRun(ctx, 'node-runtime', 2, `NODE_RUNTIME_INVALID: 無法解析 ${ctx.nodeVersion}（需要 Node >=22）`)
  }
  if (Number(majorText) < 22) {
    await blockRun(ctx, 'node-runtime', 2, `NODE_RUNTIME_INVALID: ${ctx.nodeVersion}（需要 Node >=22）`)
  }
}

/** @param {PostCloseContext} ctx */
export function checkWeekday(ctx) {
  const defaultDow = zonedParts(new Date(), resolveEffectiveTimeZone(ctx.env)).isoWeekday
  ctx.dow = Number(ctx.env.PODCAST_TEST_DOW || defaultDow)
  if (ctx.dow > 5) {
    logLine(ctx, `${logStamp(new Date(), ctx.env)} 週末，不跑`)
    writeWitness(ctx, {
      status: 'SKIPPED',
      phase: 'calendar',
      exitCode: 0,
      message: '週末，不跑 producer',
      alert: false,
    })
    throw new PostCloseExit(0)
  }
}

/** @param {PostCloseContext} ctx */
export async function logTransportAndFingerprints(ctx) {
  try {
    process.chdir(ctx.podcastDir)
    ctx.env = { ...ctx.env, PWD: process.cwd() }
  } catch {
    await blockRun(ctx, 'working-directory', 1, `無法進入 ${ctx.podcastDir}`)
  }
  logLine(ctx, `${logStamp(new Date(), ctx.env)} OFFICIAL_TRANSPORT=${ctx.env.PODCAST_OFFICIAL_TRANSPORT || 'direct-first-with-vm-fallback'}`)
  for (const rel of ['tools/lib/market-fetch.mjs', 'tools/lib/official-vm-transport.mjs', 'tools/post-close-trigger.sh']) {
    const abs = path.join(ctx.podcastDir, rel)
    try {
      if (fs.statSync(abs).isFile()) {
        logLine(ctx, `${sha256File(abs)}  ${rel}`)
      }
    } catch {
      // Missing optional source file; skip.
    }
  }
}

/** @param {PostCloseContext} ctx */
export async function resolveDateWindow(ctx) {
  const todayDefault = zonedParts(new Date(), resolveEffectiveTimeZone(ctx.env)).isoDate
  ctx.today = ctx.env.PODCAST_TEST_TODAY || todayDefault
  if (!isValidIsoDate(ctx.today)) {
    await blockRun(ctx, 'date-window', 2, `日期窗計算失敗：TODAY=${ctx.today}`)
    return
  }
  const todayRes = await runQuiet(
    ctx.targetNodeBin,
    ['tools/resolve-market-baseline.mjs', ctx.today],
    { ctx, cwd: ctx.podcastDir, env: ctx.env, mergeOutput: false },
  )
  if (todayRes.stderr) logLine(ctx, todayRes.stderr.replace(/\n$/u, ''))
  const marketAsOf = todayRes.stdout.replace(/\r?\n$/u, '')
  if (todayRes.rc !== 0 || !marketAsOf) {
    await blockRun(ctx, 'date-window', 2, `無法由雙市場休市表解析當日最後交易日：TODAY=${ctx.today}`)
    return
  }
  ctx.marketAsOf = marketAsOf

  let window
  try {
    window = computeWeekWindow(ctx.marketAsOf)
  } catch {
    await blockRun(ctx, 'date-window', 2, `日期窗計算失敗：MARKET_AS_OF=${ctx.marketAsOf}`)
    return
  }
  ctx.monday = window.monday
  ctx.lastFri = window.lastFriday

  const res = await runQuiet(
    ctx.targetNodeBin,
    ['tools/resolve-market-baseline.mjs', ctx.lastFri],
    { ctx, cwd: ctx.podcastDir, env: ctx.env, mergeOutput: false },
  )
  if (res.stderr) logLine(ctx, res.stderr.replace(/\n$/u, ''))
  const resolved = res.stdout.replace(/\r?\n$/u, '')
  if (res.rc !== 0 || !resolved) {
    await blockRun(ctx, 'date-window', 2, `無法由雙市場休市表解析行情基期：候選=${ctx.lastFri}`)
  }
  ctx.lastFri = resolved
}

/**
 * @param {PostCloseContext} ctx
 * @param {string} markerPath
 * @param {string} message
 */
function appendRssWarnToSpoolAndMark(ctx, markerPath, message) {
  assertParentAlive(ctx)
  const spoolPath = ctx.env.JCV_ROUND_ALERT_SPOOL
  if (!spoolPath) return
  try {
    const entry = {
      path_label: 'postclose rss-last-good',
      episode: '',
      items: [],
      title: '韭菜之聲｜postclose RSS 存檔失敗',
      body: message,
    }
    const fd = fs.openSync(
      spoolPath,
      fs.constants.O_WRONLY | fs.constants.O_APPEND | fs.constants.O_CREAT | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK,
      0o600,
    )
    try {
      if (!fs.fstatSync(fd).isFile()) throw new Error('SPOOL_NOT_REGULAR_FILE')
      fs.writeSync(fd, `${JSON.stringify(entry)}\n`)
    } finally {
      fs.closeSync(fd)
    }
    try {
      const mfd = fs.openSync(markerPath, fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_EXCL | fs.constants.O_NOFOLLOW, 0o600)
      fs.closeSync(mfd)
    } catch (error) {
      if (/** @type {NodeJS.ErrnoException} */ (error)?.code !== 'EEXIST') throw error
    }
  } catch (error) {
    if (error instanceof PostCloseExit) throw error
    logLine(ctx, String(/** @type {any} */ (error)?.message ?? error))
  }
}

/** @param {PostCloseContext} ctx */
export async function syncPublishedRegistry(ctx) {
  if (ctx.env.PODCAST_TEST_TODAY && !ctx.env.PODCAST_FIRSTORY_RSS_FILE) return
  const args = ['tools/sync-published-registry.py', '--write']
  if (ctx.env.PODCAST_FIRSTORY_RSS_FILE) {
    args.push('--rss-file', ctx.env.PODCAST_FIRSTORY_RSS_FILE)
  }
  const pythonBin = resolvePinnedPython({ podcastDir: ctx.podcastDir, env: ctx.env })
  const res = await runQuiet(pythonBin, args, { ctx, cwd: ctx.podcastDir, env: ctx.env, mergeOutput: true })
  const output = res.combined.replace(/\n$/u, '')
  logLine(ctx, `${logStamp(new Date(), ctx.env)} PUBLISHED_REGISTRY_SYNC rc=${res.rc} ${output}`)
  if (res.rc !== 0) {
    await emitAlert(
      ctx,
      `Firstory RSS 上架對帳失敗（rc=${res.rc}）；registry 未改、照常收料。週五若卡在「上一個 Friday 尚未證明已上架」，先重跑 tools/sync-published-registry.py --write。${output.slice(0, 200)}`,
    )
  }
  const warnLine = output.split(/\r?\n/u).find((line) => line.includes('PUBLISHED_REGISTRY_LAST_GOOD_WARN'))
  if (warnLine) {
    const markerPath = path.join(ctx.logDir, `rss-last-good-warn-${ctx.today}.notified`)
    let markerExists = false
    try {
      fs.lstatSync(markerPath)
      markerExists = true
    } catch {
      markerExists = false
    }
    if (!markerExists) {
      const msg = `Firstory RSS 存檔失敗（${ctx.today}）；不影響本輪對帳，請檢查磁碟或權限。${warnLine.slice(0, 180)}`
      await emitAlert(ctx, msg)
      appendRssWarnToSpoolAndMark(ctx, markerPath, msg)
    }
  }
}

/** @param {PostCloseContext} ctx */
export async function initializeProductionEpisode(ctx) {
  const res = await runQuiet(
    ctx.targetNodeBin,
    ['tools/ensure-production-episode.mjs', '--today', ctx.today, '--write'],
    { ctx, cwd: ctx.podcastDir, env: ctx.env, mergeOutput: true },
  )
  const output = res.combined.replace(/\n$/u, '')
  logLine(ctx, output)
  if (res.rc !== 0) {
    await blockRun(ctx, 'episode-initialization', res.rc, '下一集初始化失敗；未啟動 collector，請核對集數／日期')
  }
  if (output.includes('INITIALIZED_PREVIOUS_UNFINISHED')) {
    await emitAlert(ctx, '已初始化下一集；前集仍未確認發布，原狀態保留。請核對前集發布與後製，不阻擋本次收料。')
  }
}

/** @param {PostCloseContext} ctx */
export function computeRetryBudget(ctx) {
  try {
    const stamp = ctx.env.PODCAST_TEST_NOW || ctx.startedAt
    const parsed = new Date(stamp)
    if (Number.isNaN(parsed.getTime())) throw new Error('invalid date')
    const startSec = parsed.getTime() / 1000
    const mod = ((startSec % 600) + 600) % 600
    const retryUntil = 600 - Math.trunc(mod) - 90
    const mopsResume = taipeiParts(parsed).hour < 18 ? 1 : 0
    ctx.retryUntil = retryUntil
    ctx.mopsResume = mopsResume
  } catch {
    ctx.retryUntil = 0
    ctx.mopsResume = 0
  }
}

/** @param {PostCloseContext} ctx */
export async function verifyActiveEpisodeAndBudget(ctx) {
  const res = await runQuiet(
    ctx.targetNodeBin,
    ['tools/check-active-episode-date.mjs', '--today', ctx.today],
    { ctx, cwd: ctx.podcastDir, env: ctx.env, mergeOutput: true },
  )
  if (res.combined) logLine(ctx, res.combined.replace(/\n$/u, ''))
  if (res.rc !== 0) {
    await blockRun(
      ctx,
      'episode-registry',
      res.rc,
      `active episode 與 TODAY=${ctx.today} 不一致；拒絕用 --episode auto 重跑舊集`,
    )
  }
  const registry = JSON.parse(fs.readFileSync(path.join(ctx.podcastDir, 'episode-registry.json'), 'utf8'))
  ctx.activeEpisode = registry.active_episode
  computeRetryBudget(ctx)
}
