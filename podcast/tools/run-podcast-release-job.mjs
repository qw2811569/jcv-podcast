#!/usr/bin/env node
// 週五晚間補齊 release 原料；不進錄音 lane、不重抓已凍結的研究 brief。
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { inspectResearchMainlinePreflight, verifiedMainlineForEpisode } from './lib/research-mainline-preflight.mjs'
import { APP_ROUTE, readFridayReleaseRoute } from './lib/friday-release-route.mjs'
import { prepareResearchMainlineCalendar, appReleaseCalendarReceipt } from './prepare-research-mainline-calendar.mjs'
import { auditAppCardLedgers } from './audit-app-card-ledgers.mjs'
import { withProductionLock } from './lib/production-lock.mjs'
import { notifyLaneResult } from './lib/production-notify.mjs'
import { confirmedDualMarketClosure } from './lib/market-closure.mjs'

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)))

function taipeiParts(now) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit',
    weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(now).filter(part => part.type !== 'literal').map(part => [part.type, part.value]))
  return { date: `${parts.year}-${parts.month}-${parts.day}`, weekday: parts.weekday,
    minuteOfDay: Number(parts.hour) * 60 + Number(parts.minute) }
}

export function planRelease({ registry, now = new Date(), mainline = null, route = null }) {
  const local = taipeiParts(now)
  const episode = registry?.active_episode
  const entry = registry?.episodes?.[episode]
  if (!/^ep[1-9][0-9]*$/.test(episode ?? '') || !entry) return { status: 'BLOCKED', reason: 'active episode 不合法' }
  if (local.weekday === 'Fri' && local.minuteOfDay >= 20 * 60
    && (entry.slot_type !== 'fri' || entry.air_date !== local.date
      || !['planned', 'in_production', 'published'].includes(entry.status))) {
    return { status: 'FRIDAY_TARGET_MISMATCH', episode, local_date: local.date,
      air_date: entry.air_date, error: 'Friday release window has no exact active Friday episode' }
  }
  const fridayWindow = local.weekday === 'Fri' && local.date === entry.air_date && local.minuteOfDay >= 20 * 60
  const airDateMs = /^\d{4}-\d{2}-\d{2}$/u.test(entry.air_date ?? '')
    ? Date.parse(`${entry.air_date}T00:00:00Z`) : NaN
  const saturdayDate = Number.isFinite(airDateMs)
    ? new Date(airDateMs + 86_400_000).toISOString().slice(0, 10) : null
  const app = route?.route === APP_ROUTE && route.episode === episode && route.air_date === entry.air_date
  const verifiedMainline = verifiedMainlineForEpisode(mainline, episode)
  const saturdayRecovery = local.weekday === 'Sat' && local.date === saturdayDate
    && local.minuteOfDay < 2 * 60 && (app || (mainline?.episode === episode && verifiedMainline))
  if ((!fridayWindow && !saturdayRecovery) || entry.slot_type !== 'fri'
    || !['planned', 'in_production', 'published'].includes(entry.status)) {
    return { status: 'NOT_DUE', episode, local_date: local.date }
  }
  const friday = new Date(`${entry.air_date}T00:00:00Z`)
  if (friday.getUTCDay() !== 5) return { status: 'BLOCKED', reason: 'registry 的 Friday air_date 星期不符' }
  // Q1 cannot be finalized without a verified same-episode issuance or a
  // registered process terminal. Waiting is a clean retry, not a failed scan:
  // repeated scans would append false policy revisions while the mainline is late.
  if (fridayWindow && !app && !verifiedMainline) {
    if (mainline?.status === 'NOT_DUE') {
      return { status: 'NOT_DUE', episode, air_date: entry.air_date, mainline_status: 'NOT_DUE',
        next_action: '研究主線尚未到發行時間（v4 週五 21:10 後才到期）；release 等待下一個五分鐘 tick。' }
    }
    return { status: 'WAITING_MAINLINE', episode,
      air_date: entry.air_date, mainline_status: mainline?.status ?? 'UNAVAILABLE',
      next_action: '研究主線尚無本集已驗發行或正式終局；release 不重掃、不改 policy ledger。主線有自己的通知，下一個五分鐘 tick 再核對。' }
  }
  const shift = days => new Date(friday.getTime() + days * 86_400_000).toISOString().slice(0, 10)
  // 週報酬基期必須是有收盤價的交易日。上週五若是兩市場官方公告的休市日（例：2026-09-25 中秋），
  // 改用同一張已驗休市表上的最後完整交易日；不在表上的日子照原值交給掃描器，休市就中止，不猜。
  // week 只當法人窗邊界，週一休市不影響。
  const scheduledBaseline = shift(-7)
  const baselineClosure = confirmedDualMarketClosure(scheduledBaseline)
  const baseline = baselineClosure?.last_complete_session ?? scheduledBaseline
  return { status: 'DUE', episode, air_date: entry.air_date, week: shift(-4), baseline, end: entry.air_date,
    ...(baselineClosure ? { baseline_scheduled: scheduledBaseline, baseline_closure: baselineClosure.reason } : {}),
    ...(app ? { route: APP_ROUTE } : {}),
    ...(saturdayRecovery ? { recovery: app ? 'APP_RAW' : 'VERIFIED_MAINLINE' } : {}) }
}

export function inspectRelease({ root = ROOT, now = new Date(),
  inspectMainline = inspectResearchMainlinePreflight } = {}) {
  const registry = JSON.parse(fs.readFileSync(path.join(root, 'episode-registry.json'), 'utf8'))
  const targetCheck = planRelease({ registry, now })
  if (targetCheck.status === 'FRIDAY_TARGET_MISMATCH') return targetCheck
  const local = taipeiParts(now)
  const entry = registry.episodes?.[registry.active_episode]
  const isFridayReleaseWindow = local.weekday === 'Fri' && local.date === entry?.air_date
    && local.minuteOfDay >= 20 * 60
  const isSaturdayRecoveryWindow = local.weekday === 'Sat' && local.minuteOfDay < 2 * 60
    && entry?.slot_type === 'fri'
  const route = entry?.slot_type === 'fri'
    ? readFridayReleaseRoute({ podcastDir: root, episode: registry.active_episode, registry,
      required: isFridayReleaseWindow || isSaturdayRecoveryWindow }) : null
  const mainline = (isFridayReleaseWindow || isSaturdayRecoveryWindow) && route?.route !== APP_ROUTE
    ? inspectMainline({ podcastDir: root, now }) : null
  return planRelease({ registry, now, mainline, route })
}

export function runRelease({ root = ROOT, now = new Date(), runner = spawnSync,
  inspectMainline = inspectResearchMainlinePreflight } = {}) {
  const plan = inspectRelease({ root, now, inspectMainline })
  if (plan.status !== 'DUE') return plan
  if (plan.route === APP_ROUTE) {
    // 盤後差分缺件不取消 app 掃描。只標在本輪結果，不改寫事前宣告與原始掃描的 SHA。
    const delta = `${plan.episode}/editorial-intake.postclose-delta.json`
    if (!fs.existsSync(path.join(root, delta)) && !fs.existsSync(path.join(root, plan.episode, 'editorial-intake.late-start.json'))) {
      plan.missing_inputs = [delta]
    }
    try { appReleaseCalendarReceipt(root, plan.episode) }
    catch (error) { return { ...plan, status: 'WAITING_CALENDAR', error: error.message } }
  }
  const base = [path.join(root, 'tools/run-slot.mjs'), '--episode', plan.episode,
    '--lane', 'release', '--week', plan.week, '--baseline', plan.baseline, '--end', plan.end]
  const dry = runner(process.execPath, [...base, '--dry-run'], { cwd: root, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 })
  if (dry.error || dry.status !== 0) return { ...plan, status: 'BLOCKED', phase: 'dry-run',
    exit_code: dry.status ?? 1, error: dry.error?.message ?? dry.stderr ?? '' }
  // run-slot deliberately returns 3 for REVIEW_REQUIRED: the data lane ran,
  // but editorial/card review still remains. This is not a source failure.
  const actual = runner(process.execPath, base, { cwd: root, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 })
  return { ...plan, status: actual.error || actual.status !== 3 ? 'BLOCKED' : 'RELEASE_RAN',
    phase: 'release', exit_code: actual.status ?? 1,
    output: actual.stdout ?? '', error: actual.error?.message ?? actual.stderr ?? '' }
}

export function inspectFridayReleasePreflight({ root = ROOT, now = new Date() } = {}) {
  const local = taipeiParts(now)
  if (local.weekday !== 'Fri' || local.minuteOfDay < 18 * 60) return { status: 'NOT_DUE' }
  const registry = JSON.parse(fs.readFileSync(path.join(root, 'episode-registry.json'), 'utf8'))
  const episode = registry.active_episode, row = registry.episodes?.[episode]
  if (!row || row.slot_type !== 'fri' || row.air_date !== local.date
    || !['planned', 'in_production', 'published'].includes(row.status)) {
    return { episode, status: 'FRIDAY_TARGET_MISMATCH', error: 'Friday active episode/date/status mismatch',
      next_action: 'Code 核對 registry exact Friday 集號與日期；不要自動改已錄／已發布狀態。' }
  }
  try { readFridayReleaseRoute({ podcastDir: root, episode, registry }) }
  catch (error) { return { episode, status: 'FRIDAY_ROUTE_NOT_READY', error: error.message,
    next_action: 'Code 查 postclose producer 的事前 route 宣告；不得於 release 後補造或改寫。' } }
  if (local.minuteOfDay >= 19 * 60) {
    try { appReleaseCalendarReceipt(root, episode) }
    catch (error) { return { episode, status: 'FRIDAY_CALENDAR_NOT_READY',
      error: `週五 20:00 release 前官方日曆仍缺失或無效：${error.message}`,
      next_action: 'Code 在 20:00 前核對當集 TWSE 休市表；16:30–19:30 每半小時至多取源一次，不猜交易日。' } }
  }
  return { episode, status: 'READY' }
}

// Read-only audit and source transport never hold the writer's production lock.
// Only notification dedup uses that lock; withProductionLock releases in finally.
export async function runReleaseTick({ root = ROOT, now = new Date(), calendar = prepareResearchMainlineCalendar,
  audit = auditAppCardLedgers, notify = notifyLaneResult, release = runRelease, lock = withProductionLock,
  preflight = inspectFridayReleasePreflight } = {}) {
  const lockedNotify = async args => {
    try {
      const receipt = await lock(root, () => notify({ ...args, now }))
      return receipt.busy ? { action: 'busy', holder: receipt.holder } : receipt.value
    } catch (error) { return { action: 'notify_error', error: error.message } }
  }
  let routeCheck
  try { routeCheck = preflight({ root, now }) }
  catch (error) { routeCheck = { status: 'FRIDAY_PREFLIGHT_ERROR', error: error.message } }
  if (!['READY', 'NOT_DUE'].includes(routeCheck.status))
    await lockedNotify({ podcastDir: root, lane: 'release-preflight', result: routeCheck })
  let prepared
  try { prepared = await calendar({ podcastDir: root, now, write: true }) }
  catch (error) { prepared = { status: 'SOURCE_UNAVAILABLE', error: error.message } }
  if (!['READY', 'WRITTEN', 'NOT_DUE', 'NOT_APPLICABLE'].includes(prepared.status))
    await lockedNotify({ podcastDir: root, lane: 'calendar', result: prepared })
  let audited
  try { audited = await audit({ podcastDir: root, now, notify: lockedNotify }) }
  catch (error) {
    audited = { status: 'AUDIT_FAILED', error: error.message }
    await lockedNotify({ podcastDir: root, lane: 'cards', result: { status: 'WORKER_ERROR', error: error.message } })
  }
  const result = await release({ root, now })
  return { ...result, preflight: routeCheck, calendar: prepared, card_audit: audited }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const check = process.argv.includes('--check')
    const result = check
      ? inspectRelease()
      : await runReleaseTick()
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`)
    if (result.status === 'BLOCKED') process.exitCode = 1
  } catch (error) {
    process.stderr.write(`RELEASE_BLOCKED ${error.message}\n`)
    process.exitCode = 1
  }
}
