#!/usr/bin/env node
// 收件當下檢查「偷偷埋伏」格式（週五集）與已上架後新輪／未入帳通知。
// 只讀收件原件、登記簿與正式帳本；不交付候選稿、不寫正式帳、不呼模型。
import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import {
  filterUnnotifiedAmbushIssues,
  formatAmbushFormatAlert,
  formatGroupedAmbushIssues,
  inspectPublishedAmbushLedger,
  loadDriveRoundReview,
  readNotifiedAmbushIssueKeys,
  recordNotifiedAmbushIssueKeys,
  resolveFormatCheckCalendarDates,
  runAmbushFormatChecker,
  taipeiParts,
} from './lib/research-mainline-writer-picks.mjs'
import { checkResearchMainlineStrategyState } from './check-research-mainline-strategy.mjs'
import { sendOpsAlert } from './send-ops-alert.mjs'

const SENT_OR_SKIPPED_ACTIONS = new Set(['notified', 'deduped', 'disabled', 'no_channel'])
const RECORDED_NOTIFY_ACTIONS = new Set(['notified', 'deduped', 'sent', 'suppressed_duplicate'])
const UNISSUED_MARKER = '正式帳本尚無本集偷偷埋伏發行紀錄'

function alertHasUnissuedNotice(alert) {
  return typeof alert?.body === 'string' && alert.body.includes(UNISSUED_MARKER)
}

function stateFilePath(stateRoot, episode, revision) {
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

function atomicWriteState(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true, mode: 0o700 })
  const tmp = `${filePath}.${process.pid}.${randomUUID()}.tmp`
  fs.writeFileSync(tmp, `${JSON.stringify(value, null, 2)}\n`, { flag: 'wx', mode: 0o600 })
  fs.renameSync(tmp, filePath)
}

function buildToolErrorAlert(episode, revision) {
  const ep = String(episode ?? '').toUpperCase() || '未知集數'
  return {
    title: `韭菜之聲｜${ep} r${revision} 偷偷埋伏格式檢查失敗`,
    body: '稿件已收到，格式尚未檢查。請 t11 檢查核對工具。',
  }
}

export function buildUnissuedAlert({ episode, revision, classification, ledger }) {
  const ep = String(episode ?? '').toUpperCase() || '未知集數'
  if (ledger?.status === 'LEDGER_INVALID' || ledger?.status === 'RECOVERY_REQUIRED') {
    return {
      title: `韭菜之聲｜${ep} 正式帳本驗不過（程式端異常）`,
      body: `已收到 r${revision}，但正式帳本狀態異常（${ledger.status}），請 t11 檢查。`,
    }
  }
  const kind = classification?.kind ?? 'ok'
  const lines = [`已收到 r${revision}。${UNISSUED_MARKER}，請確認核對與入帳結果。`]
  if (kind === 'missing_section') {
    lines.push('這輪 candidate-review.md 找不到「## 偷偷埋伏」。')
  } else if (kind === 'duplicate_section') {
    lines.push(`這輪 ${classification.issues?.[0]?.got ?? '找到多段'}「## 偷偷埋伏」，請只留 1 段。`)
  } else if (kind === 'field_issues') {
    lines.push(`這輪格式差 ${classification.count} 欄：`)
    lines.push(...formatGroupedAmbushIssues(classification.issues ?? []))
  }
  return {
    title: `韭菜之聲｜${ep} 已上架，偷偷埋伏尚未入帳`,
    body: lines.join('\n'),
  }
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
  const send = async alert => {
    try {
      const res = await notify({ podcastDir, title: alert.title, body: alert.body, env, now, transport, once: true })
      return typeof res?.action === 'string' ? res.action : 'send_failed'
    } catch {
      return 'send_failed'
    }
  }

  const registry = readJsonSafe(path.join(podcastDir, 'episode-registry.json'))
  const entry = registry?.episodes?.[episode]
  const isFriday = entry?.slot_type === 'fri'
  const statePath = stateFilePath(stateRoot, episode, revision)
  const prior = readJsonSafe(statePath)
  const afterPublishAlreadyNotified = prior?.after_publish === true && SENT_OR_SKIPPED_ACTIONS.has(prior.notification_action)

  // 非週五集：只有在「已上架後又收到新輪」才發一則通知，不查偷偷埋伏格式。
  if (!isFriday) {
    if (!afterPublish) return { status: 'NOT_FRIDAY', episode, revision }
    if (afterPublishAlreadyNotified) {
      return { status: 'ALREADY_NOTIFIED', episode, revision, after_publish: true }
    }
    const alert = prior?.after_publish === true && prior.alert
      ? prior.alert
      : formatAmbushFormatAlert({ episode, revision, classification: { kind: 'ok', count: 0, issues: [] }, afterPublish: true })
    const action = await send(alert)
    atomicWriteState(statePath, {
      schema: 'ambush-format-check/v1',
      episode,
      revision,
      review_sha256: null,
      after_publish: true,
      check_status: 'NOT_FRIDAY',
      classification_kind: 'ok',
      issues_count: 0,
      alert,
      notification_action: action,
      checked_at: now.toISOString(),
    })
    return { status: 'RECEIVED_AFTER_PUBLISH_NOTIFIED', episode, revision, notification_action: action }
  }

  const review = loadDriveRoundReview(receivedRoot, episode, revision)
  if (!review.ok && review.status === 'RECEIPT_EMPTY') {
    return { status: 'RECEIPT_EMPTY', episode, revision }
  }
  if (!review.ok && review.status === 'REVIEW_NOT_PRESENT') {
    if (!afterPublish) return { status: 'REVIEW_NOT_PRESENT', episode, revision }
    if (afterPublishAlreadyNotified) {
      return { status: 'ALREADY_NOTIFIED', episode, revision, after_publish: true }
    }
    const ledger = checkUnissued ? inspectPublishedAmbushLedger({ podcastDir, episode, checker }) : null
    const alert = prior?.after_publish === true && prior.review_sha256 === null && prior.alert
      ? prior.alert
      : formatAmbushFormatAlert({
        episode,
        revision,
        classification: { kind: 'ok', count: 0, issues: [] },
        afterPublish: true,
        reviewMissing: true,
        unissuedAfterPublish: ledger?.status === 'NOT_ISSUED',
        issuedAfterPublish: ledger?.status === 'ISSUED',
      })
    const action = await send(alert)
    const unissuedAlertAction = ledger?.status === 'NOT_ISSUED' && alertHasUnissuedNotice(alert)
      ? action
      : (ledger?.status === 'ISSUED' ? 'not_needed' : null)
    atomicWriteState(statePath, {
      schema: 'ambush-format-check/v1',
      episode,
      revision,
      review_sha256: null,
      after_publish: true,
      check_status: 'REVIEW_NOT_PRESENT',
      classification_kind: 'ok',
      issues_count: 0,
      alert,
      notification_action: action,
      ...(unissuedAlertAction !== null ? { unissued_alert_action: unissuedAlertAction } : {}),
      checked_at: now.toISOString(),
    })
    return { status: 'REVIEW_NOT_PRESENT', episode, revision, after_publish: true, notification_action: action }
  }

  if (!review.ok) {
    const alert = buildToolErrorAlert(episode, revision)
    const alreadySent = (prior?.check_status === 'TOOL_ERROR' && SENT_OR_SKIPPED_ACTIONS.has(prior.notification_action))
      || (afterPublish && afterPublishAlreadyNotified)
    const action = alreadySent ? prior.notification_action : await send(alert)
    atomicWriteState(statePath, {
      schema: 'ambush-format-check/v1',
      episode,
      revision,
      review_sha256: null,
      after_publish: afterPublish,
      check_status: 'TOOL_ERROR',
      classification_kind: 'tool_error',
      issues_count: 0,
      alert: afterPublish && afterPublishAlreadyNotified ? prior.alert : alert,
      notification_action: action,
      checked_at: now.toISOString(),
    })
    return { status: 'TOOL_ERROR', episode, revision, error_kind: review.status, notification_action: action }
  }

  const sameReview = prior && prior.episode === episode && prior.revision === revision && prior.review_sha256 === review.review_sha256
  const formatAlreadyDone = sameReview && (prior.check_status === 'FORMAT_OK' || prior.check_status === 'FORMAT_ERROR')

  // 若前次已查完且只是通知失敗，只補送原通知，不重跑 Python 工具（A12）。
  if (formatAlreadyDone && Boolean(prior.after_publish) === afterPublish && prior.notification_action === 'send_failed' && prior.alert) {
    const action = await send(prior.alert)
    if (RECORDED_NOTIFY_ACTIONS.has(action) && prior.classification?.issues?.length) {
      try { recordNotifiedAmbushIssueKeys(podcastDir, episode, revision, prior.classification.issues, now) } catch { /* best-effort */ }
    }
    const unissuedAlertAction = prior.unissued_alert_action === 'send_failed' && alertHasUnissuedNotice(prior.alert)
      ? action
      : prior.unissued_alert_action
    atomicWriteState(statePath, {
      ...prior,
      notification_action: action,
      ...(unissuedAlertAction !== undefined ? { unissued_alert_action: unissuedAlertAction } : {}),
      retried_at: now.toISOString(),
    })
    return { status: prior.check_status, episode, revision, retried_alert: true, notification_action: action }
  }

  // 若前次已查完、已通知（或無需通知），不再重跑格式工具；只在需要補查「已上架但未入帳」時查帳本。
  if (formatAlreadyDone && Boolean(prior.after_publish) === afterPublish
    && (prior.check_status === 'FORMAT_OK' && !afterPublish || SENT_OR_SKIPPED_ACTIONS.has(prior.notification_action))) {
    if (checkUnissued && !afterPublish && !SENT_OR_SKIPPED_ACTIONS.has(prior.unissued_alert_action) && prior.unissued_alert_action !== 'not_needed') {
      const ledger = inspectPublishedAmbushLedger({ podcastDir, episode, checker })
      if (ledger.status === 'ISSUED') {
        atomicWriteState(statePath, { ...prior, unissued_alert_action: 'not_needed' })
        return { status: prior.check_status, episode, revision, cached: true, ledger_status: ledger.status }
      }
      const alert = buildUnissuedAlert({
        episode,
        revision,
        classification: prior.classification ?? { kind: prior.classification_kind ?? 'ok', count: prior.issues_count ?? 0, issues: [] },
        ledger,
      })
      const action = await send(alert)
      atomicWriteState(statePath, { ...prior, unissued_alert_action: action })
      return { status: prior.check_status, episode, revision, cached: true, ledger_status: ledger.status, unissued_alert_action: action }
    }
    return { status: prior.check_status, episode, revision, cached: true }
  }

  const selectionDate = entry?.air_date
  /** @type {{ prior_close_date: string, current_close_date: string, window_days: string[] } | null} */
  let dates = null
  try {
    dates = resolveFormatCheckCalendarDates({ podcastDir, episode, selectionDate, priorYearCalendar })
  } catch {
    const alert = buildToolErrorAlert(episode, revision)
    const alreadySent = (sameReview && prior?.check_status === 'TOOL_ERROR' && SENT_OR_SKIPPED_ACTIONS.has(prior.notification_action))
      || (afterPublish && afterPublishAlreadyNotified)
    const action = alreadySent ? prior.notification_action : await send(alert)
    atomicWriteState(statePath, {
      schema: 'ambush-format-check/v1',
      episode,
      revision,
      review_sha256: review.review_sha256,
      after_publish: afterPublish,
      check_status: 'TOOL_ERROR',
      classification_kind: 'calendar_error',
      issues_count: 0,
      alert: afterPublish && afterPublishAlreadyNotified ? prior.alert : alert,
      notification_action: action,
      checked_at: now.toISOString(),
    })
    return { status: 'TOOL_ERROR', episode, revision, error_kind: 'CALENDAR_ERROR', notification_action: action }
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
    const alert = buildToolErrorAlert(episode, revision)
    const alreadySent = (sameReview && prior?.check_status === 'TOOL_ERROR' && SENT_OR_SKIPPED_ACTIONS.has(prior.notification_action))
      || (afterPublish && afterPublishAlreadyNotified)
    const action = alreadySent ? prior.notification_action : await send(alert)
    atomicWriteState(statePath, {
      schema: 'ambush-format-check/v1',
      episode,
      revision,
      review_sha256: review.review_sha256,
      after_publish: afterPublish,
      check_status: 'TOOL_ERROR',
      classification_kind: 'tool_error',
      issues_count: 0,
      alert: afterPublish && afterPublishAlreadyNotified ? prior.alert : alert,
      notification_action: action,
      checked_at: now.toISOString(),
    })
    return { status: 'TOOL_ERROR', episode, revision, error_kind: checked.error_kind, notification_action: action }
  }

  const ledger = checkUnissued ? inspectPublishedAmbushLedger({ podcastDir, episode, checker }) : null
  const afterDeadline = taipeiParts(now).minute >= 21 * 60
  const classification = checked.classification
  const checkStatus = checked.ok ? 'FORMAT_OK' : 'FORMAT_ERROR'

  // Major #2: 上架後同一輪只發一則。若先前的無審查稿通知已送出，這次補查格式只記結果，不再發第二則。
  if (afterPublish && afterPublishAlreadyNotified) {
    atomicWriteState(statePath, {
      ...prior,
      schema: 'ambush-format-check/v1',
      episode,
      revision,
      review_sha256: review.review_sha256,
      after_publish: true,
      check_status: checkStatus,
      classification_kind: classification.kind,
      issues_count: classification.count,
      classification,
      checked_at: now.toISOString(),
    })
    return {
      status: checkStatus,
      episode,
      revision,
      classification_kind: classification.kind,
      issues_count: classification.count,
      notification_action: 'already_notified_after_publish',
      after_publish: true,
      ...(ledger ? { ledger_status: ledger.status } : {}),
    }
  }

  /** @type {{ title: string, body: string } | null} */
  let alert = null
  let notificationAction = 'not_needed'
  let unissuedAlertAction = ledger?.status === 'ISSUED' ? 'not_needed' : null

  if (afterPublish) {
    alert = formatAmbushFormatAlert({
      episode,
      revision,
      classification,
      afterDeadline,
      afterPublish: true,
      unissuedAfterPublish: ledger?.status === 'NOT_ISSUED',
      issuedAfterPublish: ledger?.status === 'ISSUED',
    })
    notificationAction = await send(alert)
    if (RECORDED_NOTIFY_ACTIONS.has(notificationAction) && classification.issues?.length) {
      try { recordNotifiedAmbushIssueKeys(podcastDir, episode, revision, classification.issues, now) } catch { /* best-effort */ }
    }
    if (ledger?.status === 'NOT_ISSUED' && alertHasUnissuedNotice(alert)) {
      unissuedAlertAction = notificationAction
    }
    if (ledger && (ledger.status === 'LEDGER_INVALID' || ledger.status === 'RECOVERY_REQUIRED')) {
      unissuedAlertAction = await send(buildUnissuedAlert({ episode, revision, classification, ledger }))
    }
  } else if (!checked.ok) {
    const notifiedKeys = readNotifiedAmbushIssueKeys(podcastDir, episode, revision)
    const unseenIssues = filterUnnotifiedAmbushIssues(classification.issues, notifiedKeys)
    if (unseenIssues.length > 0) {
      const unseenClassification = (classification.kind === 'missing_section' || classification.kind === 'duplicate_section')
        ? classification
        : { kind: 'field_issues', count: unseenIssues.length, issues: unseenIssues }
      alert = formatAmbushFormatAlert({
        episode,
        revision,
        classification: unseenClassification,
        afterDeadline,
        afterPublish: false,
        unissuedAfterPublish: ledger?.status === 'NOT_ISSUED',
      })
      notificationAction = await send(alert)
      if (RECORDED_NOTIFY_ACTIONS.has(notificationAction)) {
        try { recordNotifiedAmbushIssueKeys(podcastDir, episode, revision, unseenIssues, now) } catch { /* best-effort */ }
      }
      if (ledger?.status === 'NOT_ISSUED' && alertHasUnissuedNotice(alert)) {
        unissuedAlertAction = notificationAction
      }
    } else {
      notificationAction = 'deduped'
      if (ledger?.status === 'NOT_ISSUED') {
        const uAlert = buildUnissuedAlert({ episode, revision, classification, ledger })
        unissuedAlertAction = await send(uAlert)
      }
    }
    if (ledger && (ledger.status === 'LEDGER_INVALID' || ledger.status === 'RECOVERY_REQUIRED')) {
      unissuedAlertAction = await send(buildUnissuedAlert({ episode, revision, classification, ledger }))
    }
  } else if (ledger && ledger.status !== 'ISSUED') {
    const uAlert = buildUnissuedAlert({ episode, revision, classification, ledger })
    unissuedAlertAction = await send(uAlert)
  }

  atomicWriteState(statePath, {
    schema: 'ambush-format-check/v1',
    episode,
    revision,
    review_sha256: review.review_sha256,
    after_publish: afterPublish,
    check_status: checkStatus,
    classification_kind: classification.kind,
    issues_count: classification.count,
    classification,
    alert,
    notification_action: notificationAction,
    ...(unissuedAlertAction !== null ? { unissued_alert_action: unissuedAlertAction } : {}),
    checked_at: now.toISOString(),
  })
  return {
    status: checkStatus,
    episode,
    revision,
    classification_kind: classification.kind,
    issues_count: classification.count,
    notification_action: notificationAction,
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
    process.stderr.write(`AMBUSH_FORMAT_CLI_ERROR ${error?.name ?? 'Error'}\n`)
    process.exitCode = 1
  }
}
