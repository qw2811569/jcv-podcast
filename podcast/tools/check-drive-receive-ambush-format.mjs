#!/usr/bin/env node
// 收件當下檢查「偷偷埋伏」格式（週五集）與已上架後新輪／未入帳通知。
// 只讀收件原件、登記簿與正式帳本；不交付候選稿、不寫正式帳、不呼模型。
// 所有通知判斷與已送紀錄統一交由 lib/ambush-notice.mjs 處理，本檔只快取格式檢查結果。
import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import {
  inspectPublishedAmbushLedger,
  loadDriveRoundReview,
  resolveFormatCheckCalendarDates,
  runAmbushFormatChecker,
} from './lib/research-mainline-writer-picks.mjs'
import { buildUnissuedAlert, emitAmbushNotice } from './lib/ambush-notice.mjs'
import { checkResearchMainlineStrategyState } from './check-research-mainline-strategy.mjs'
import { sendOpsAlert } from './send-ops-alert.mjs'

export { buildUnissuedAlert }

const CLI_ERROR_CODES = new Set(['ARGUMENTS_REQUIRED', 'INVALID_REVISION', 'INVALID_NOW'])

function cacheFilePath(stateRoot, episode, revision) {
  return path.join(stateRoot, 'ambush-format', episode, `r${revision}.json`)
}

function readJsonSafe(filePath) {
  try {
    if (!fs.existsSync(filePath) || fs.lstatSync(filePath).isSymbolicLink()) return null
    return JSON.parse(fs.readFileSync(filePath, 'utf8'))
  } catch {
    return null
  }
}

function atomicWriteCache(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true, mode: 0o700 })
  const tmp = `${filePath}.${process.pid}.${randomUUID()}.tmp`
  fs.writeFileSync(tmp, `${JSON.stringify(value, null, 2)}\n`, { flag: 'wx', mode: 0o600 })
  fs.renameSync(tmp, filePath)
}

/**
 * @param {{
 *   podcastDir: string,
 *   receivedRoot: string,
 *   stateRoot: string,
 *   episode: string,
 *   revision: number,
 *   now?: Date,
 *   afterPublish?: boolean,
 *   checkUnissued?: boolean,
 *   priorYearCalendar?: any,
 *   checkerToolPath?: string | null,
 *   pythonBin?: string,
 *   env?: NodeJS.ProcessEnv,
 *   notify?: typeof sendOpsAlert,
 *   transport?: any,
 *   checker?: typeof checkResearchMainlineStrategyState,
 * }} options
 */
export async function checkDriveReceiveAmbushFormat({
  podcastDir,
  receivedRoot,
  stateRoot,
  episode,
  revision,
  now = new Date(),
  afterPublish = false,
  checkUnissued = false,
  priorYearCalendar = null,
  checkerToolPath = null,
  pythonBin = 'python3',
  env = process.env,
  notify = sendOpsAlert,
  transport = null,
  checker = checkResearchMainlineStrategyState,
}) {
  const registry = readJsonSafe(path.join(podcastDir, 'episode-registry.json'))
  const entry = registry?.episodes?.[episode]
  const isFriday = entry?.slot_type === 'fri'
  const isPublished = afterPublish || checkUnissued || entry?.status === 'published'

  // 非週五集：只有在「已上架後又收到新輪」才發一則通知，不查偷偷埋伏格式。
  if (!isFriday) {
    if (!afterPublish) return { status: 'NOT_FRIDAY', episode, revision }
    const notice = await emitAmbushNotice({
      podcastDir, episode, revision, slot: 'receive', now,
      afterPublish: true, isPublished: true,
      classification: { kind: 'ok', count: 0, issues: [] },
      env, notify, transport,
    })
    return {
      status: notice.delivered ? 'RECEIVED_AFTER_PUBLISH_NOTIFIED' : 'ALREADY_NOTIFIED',
      episode,
      revision,
      notification_action: notice.action,
    }
  }

  const review = loadDriveRoundReview(receivedRoot, episode, revision)
  if (!review.ok && review.status === 'RECEIPT_EMPTY') {
    return { status: 'RECEIPT_EMPTY', episode, revision }
  }

  const ledger = checkUnissued ? inspectPublishedAmbushLedger({ podcastDir, episode, checker }) : null

  if (!review.ok && review.status === 'REVIEW_NOT_PRESENT') {
    if (!afterPublish) return { status: 'REVIEW_NOT_PRESENT', episode, revision }
    const notice = await emitAmbushNotice({
      podcastDir, episode, revision, slot: 'receive', now,
      afterPublish: true, isPublished, reviewMissing: true,
      classification: { kind: 'ok', count: 0, issues: [] },
      ledger, env, notify, transport,
    })
    return {
      status: 'REVIEW_NOT_PRESENT',
      episode,
      revision,
      after_publish: true,
      notification_action: notice.action,
      ...(ledger ? { ledger_status: ledger.status } : {}),
    }
  }

  if (!review.ok) {
    const notice = await emitAmbushNotice({
      podcastDir, episode, revision, slot: 'receive', now,
      afterPublish, isPublished, toolError: true, ledger,
      env, notify, transport,
    })
    return {
      status: 'TOOL_ERROR',
      episode,
      revision,
      error_kind: review.status,
      notification_action: notice.action,
      ...(ledger ? { ledger_status: ledger.status } : {}),
    }
  }

  // 純格式檢查結果快取：只決定要不要重跑 Python 工具，不存「通知發過沒」。
  const cachePath = cacheFilePath(stateRoot, episode, revision)
  const cached = readJsonSafe(cachePath)
  const cacheHit = Boolean(
    cached
    && cached.episode === episode
    && cached.revision === revision
    && cached.review_sha256 === review.review_sha256
    && (cached.check_status === 'FORMAT_OK' || cached.check_status === 'FORMAT_ERROR')
    && cached.classification
  )

  let checkStatus
  let classification
  if (cacheHit) {
    checkStatus = cached.check_status
    classification = cached.classification
  } else {
    const selectionDate = entry?.air_date
    let dates
    try {
      dates = resolveFormatCheckCalendarDates({ podcastDir, episode, selectionDate, priorYearCalendar })
    } catch {
      const notice = await emitAmbushNotice({
        podcastDir, episode, revision, slot: 'receive', now,
        afterPublish, isPublished, toolError: true, ledger,
        env, notify, transport,
      })
      return {
        status: 'TOOL_ERROR',
        episode,
        revision,
        error_kind: 'CALENDAR_ERROR',
        notification_action: notice.action,
        ...(ledger ? { ledger_status: ledger.status } : {}),
      }
    }

    const checked = runAmbushFormatChecker({
      podcastDir,
      reviewAbs: review.review_abs,
      prevCloseDate: dates.prior_close_date,
      lastCloseDate: dates.current_close_date,
      windowDays: dates.window_days,
      checkerToolPath,
      pythonBin,
      env,
    })
    if (checked.status === 'TOOL_ERROR') {
      const notice = await emitAmbushNotice({
        podcastDir, episode, revision, slot: 'receive', now,
        afterPublish, isPublished, toolError: true, ledger,
        env, notify, transport,
      })
      return {
        status: 'TOOL_ERROR',
        episode,
        revision,
        error_kind: checked.error_kind,
        notification_action: notice.action,
        ...(ledger ? { ledger_status: ledger.status } : {}),
      }
    }

    classification = checked.classification
    checkStatus = checked.ok ? 'FORMAT_OK' : 'FORMAT_ERROR'
    atomicWriteCache(cachePath, {
      schema: 'ambush-format-cache/v1',
      episode,
      revision,
      review_sha256: review.review_sha256,
      check_status: checkStatus,
      classification_kind: classification.kind,
      issues_count: classification.count,
      classification,
      checked_at: now.toISOString(),
    })
  }

  const notice = await emitAmbushNotice({
    podcastDir, episode, revision, slot: 'receive', now,
    afterPublish, isPublished, classification, ledger,
    env, notify, transport,
  })
  return {
    status: checkStatus,
    episode,
    revision,
    ...(cacheHit ? { cached: true } : {}),
    classification_kind: classification.kind,
    issues_count: classification.count,
    notification_action: notice.action,
    ...(ledger ? { ledger_status: ledger.status } : {}),
  }
}

function parseCliArgs(argv) {
  const { values } = parseArgs({
    args: argv,
    strict: true,
    allowPositionals: false,
    options: {
      'podcast-dir': { type: 'string' },
      'received-root': { type: 'string' },
      'state-root': { type: 'string' },
      episode: { type: 'string' },
      revision: { type: 'string' },
      now: { type: 'string' },
      'after-publish': { type: 'boolean', default: false },
      'check-unissued': { type: 'boolean', default: false },
      'checker-tool': { type: 'string' },
    },
  })
  if (!values['podcast-dir'] || !values['received-root'] || !values['state-root'] || !values.episode || values.revision == null) {
    throw new Error('ARGUMENTS_REQUIRED')
  }
  const revision = Number(values.revision)
  if (!Number.isSafeInteger(revision) || revision < 0) throw new Error('INVALID_REVISION')
  const now = values.now ? new Date(values.now) : new Date()
  if (Number.isNaN(now.getTime())) throw new Error('INVALID_NOW')
  return {
    podcastDir: path.resolve(values['podcast-dir']),
    receivedRoot: path.resolve(values['received-root']),
    stateRoot: path.resolve(values['state-root']),
    episode: values.episode,
    revision,
    now,
    afterPublish: Boolean(values['after-publish']),
    checkUnissued: Boolean(values['check-unissued']),
    checkerToolPath: values['checker-tool'] ?? null,
  }
}

const invokedDirectly = (() => {
  try { return Boolean(process.argv[1]) && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url)) }
  catch { return false }
})()
if (invokedDirectly) {
  try {
    const args = parseCliArgs(process.argv.slice(2))
    const result = await checkDriveReceiveAmbushFormat(args)
    process.stdout.write(`${JSON.stringify(result)}\n`)
  } catch (error) {
    const code = CLI_ERROR_CODES.has(error?.message) ? error.message : 'CLI_ERROR'
    process.stderr.write(`AMBUSH_FORMAT_CLI_ERROR ${code}\n`)
    process.exitCode = 1
  }
}
