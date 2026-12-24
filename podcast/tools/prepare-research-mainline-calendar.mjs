#!/usr/bin/env node
// Fetch only the TWSE holidaySchedule raw bytes for the current Friday cohort.
// OpenAPI rolls to next year every November, so the bytes are collected per year
// the selection date and its next week need (lib/twse-holiday-calendar.mjs).
// This is source preparation, not a STOCK/CASH decision or a calendar ruling.
import fs from 'node:fs'
import path from 'node:path'
import { createHash, randomUUID } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { fileURLToPath } from 'node:url'
import { APP_ROUTE, hasIndependentMainline, ROUTE_EFFECTIVE_DATE, readFridayReleaseRoute, regularBytes } from './lib/friday-release-route.mjs'
import { recordingNotionWriter } from './lib/workspace-roots.mjs'
import { jobPaths, inspectResearchMainlineJob } from './lib/research-mainline-inspect.mjs'
import { parseResearchMainlineTradingCalendar, researchMainlineCalendarYears, RESEARCH_MAINLINE_V2_CALENDAR_CONTRACT } from './lib/research-mainline-strategy.mjs'
import { ARCHIVED_TWSE_HOLIDAY_SCHEDULES, collectHolidaySchedules } from './lib/twse-holiday-calendar.mjs'
import { notifyLaneResult } from './lib/production-notify.mjs'

const ROOT = path.resolve(import.meta.dirname, '..')
const SOURCE = RESEARCH_MAINLINE_V2_CALENDAR_CONTRACT.source
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
function taipei(now) {
  const values = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Taipei',
    year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(now).filter(part => part.type !== 'literal').map(part => [part.type, part.value]))
  return { date: `${values.year}-${values.month}-${values.day}`, weekday: values.weekday,
    minute: Number(values.hour) * 60 + Number(values.minute) }
}

function nextDate(value) {
  const date = new Date(`${value}T00:00:00Z`)
  if (!Number.isFinite(date.getTime())) throw Error(`invalid date: ${value}`)
  date.setUTCDate(date.getUTCDate() + 1)
  return date.toISOString().slice(0, 10)
}

function safeFile(root, relative) {
  if (typeof relative !== 'string' || path.isAbsolute(relative) || relative.split('/').includes('..')) throw Error('calendar path escaped podcast root')
  let current = root
  for (const part of relative.split('/')) {
    current = path.join(current, part)
    if (fs.existsSync(current) && fs.lstatSync(current).isSymbolicLink()) throw Error(`calendar path is symlink: ${relative}`)
  }
  return current
}

function inspectBytes(bytes, selectionDate) {
  if (!bytes.length || bytes.length > 256_000) throw Error(`TWSE calendar bytes out of bounds: ${bytes.length}`)
  const calendar = parseResearchMainlineTradingCalendar(bytes)
  const years = researchMainlineCalendarYears(selectionDate)
  if (!isDeepStrictEqual(calendar.years, years)) throw Error(`TWSE calendar year ${calendar.years.join('、')} != selection year ${years.join('、')}`)
  return { sha256: sha(bytes), bytes: bytes.length, years }
}

function registryStillTargets(root, episode, selectionDate) {
  try {
    const registry = JSON.parse(fs.readFileSync(safeFile(root, 'episode-registry.json'), 'utf8'))
    const row = registry.episodes?.[episode]
    return registry.active_episode === episode && row?.slot_type === 'fri' && row.air_date === selectionDate
  } catch { return false }
}

export async function prepareResearchMainlineCalendar({ podcastDir = ROOT, episode = null, now = new Date(), write = false,
  manualBackfill = false, request = globalThis.fetch, archive = ARCHIVED_TWSE_HOLIDAY_SCHEDULES } = {}) {
  const local = taipei(now)
  // Fetch source bytes after Thursday close if the exact Friday episode exists.
  // Selection, model calls and issuance remain Friday-only in the writer.
  const earlySourceWindow = local.weekday === 'Thu' && local.minute >= 19 * 60
  const fridaySourceWindow = local.weekday === 'Fri' && local.minute >= 16 * 60 + 30
  if (!manualBackfill && !earlySourceWindow && !fridaySourceWindow) return { status: 'NOT_DUE' }
  if (manualBackfill && local.weekday !== 'Fri') return { status: 'INPUT_BLOCKED', error: '--manual-backfill 只准在當集週五補抓當集官方日曆' }
  const root = fs.realpathSync(podcastDir)
  const registry = JSON.parse(regularBytes(root, 'episode-registry.json'))
  const target = episode ?? registry.active_episode, row = registry.episodes?.[target]
  // 分帳後日曆是兩邊共用的原件，任一方缺件或已結案都不能阻擋另一方取表。
  const shared = hasIndependentMainline(row)
  const app = !shared && row?.slot_type === 'fri' && row.air_date >= ROUTE_EFFECTIVE_DATE
    && (readFridayReleaseRoute({ podcastDir: root, episode: target, registry, required: false })?.route === APP_ROUTE
      || recordingNotionWriter(root) === 'claude-app')
  const gate = shared || app ? { episode: target, context: { v2: true, row, paths: jobPaths(target, row.air_date) } }
    : inspectResearchMainlineJob({ podcastDir: root, episode, now })
  if (['ALREADY_ISSUED', 'ALREADY_TERMINAL'].includes(gate.status)) return { status: 'NOT_APPLICABLE', episode: gate.episode, reason: gate.status }
  const ctx = gate.context
  if (!ctx) return { status: 'INPUT_BLOCKED', episode: gate.episode, errors: gate.blockers }
  if (!ctx.v2) return { status: 'NOT_APPLICABLE', episode: gate.episode, reason: 'v1 does not pin calendar' }
  const relative = ctx.paths.calendar
  const file = safeFile(root, relative)
  const base = { episode: gate.episode, selection_date: ctx.row.air_date, path: relative, source: SOURCE }
  if (!registryStillTargets(root, gate.episode, ctx.row.air_date)) return { ...base, status: 'INPUT_BLOCKED', error: 'registry active episode or Friday date changed' }
  if (fs.existsSync(file)) {
    try { return { ...base, status: 'READY', ...inspectBytes(fs.readFileSync(file), ctx.row.air_date), source_state: 'existing' } }
    catch (error) { return { ...base, status: 'SOURCE_INVALID', error: error.message } }
  }
  if (local.date !== ctx.row.air_date
    && !(earlySourceWindow && nextDate(local.date) === ctx.row.air_date)) {
    return { ...base, status: 'INPUT_BLOCKED', error: 'registry Friday is neither today nor the exact next day; refusing stale episode calendar' }
  }
  if (!write) return { ...base, status: 'MISSING' }
  if (typeof request !== 'function') return { ...base, status: 'SOURCE_UNAVAILABLE', error: 'fetch unavailable' }
  // At most one round per fixed source slot, including after process restart:
  // OpenAPI once, plus the official per-year endpoint once for each year OpenAPI no longer serves.
  // Reserve before I/O; a crash spends this slot instead of hammering TWSE.
  // Minor 4: --manual-backfill may bypass the 20:00 window cutoff for the current active Friday only.
  if (!manualBackfill && fridaySourceWindow && local.minute >= 20 * 60)
    return { ...base, status: 'NOT_DUE', reason: 'CALENDAR_RETRY_WINDOW_CLOSED' }
  // Thu has one slot; Friday has seven half-hour slots, 16:30..19:30.
  // No catch-up burst: only the current slot may be reserved by this tick.
  const slotMinute = Math.floor(local.minute / 30) * 30
  const slot = manualBackfill
    ? `manual-${now.getTime()}`
    : earlySourceWindow
      ? '1900'
      : `${String(Math.floor(slotMinute / 60)).padStart(2, '0')}${String(slotMinute % 60).padStart(2, '0')}`
  const attemptRelative = `data/research-mainline-calendar/${gate.episode}-${ctx.row.air_date}/${local.date}-${slot}.json`
  const attempt = safeFile(root, attemptRelative)
  fs.mkdirSync(path.dirname(attempt), { recursive: true })
  safeFile(root, attemptRelative)
  try {
    fs.writeFileSync(attempt, JSON.stringify({ episode: gate.episode, selection_date: ctx.row.air_date,
      source: SOURCE, slot: `${local.date}T${slot}`, attempted_at: now.toISOString() }) + '\n', { flag: 'wx' })
  } catch (error) {
    if (error.code === 'EEXIST') return { ...base, status: 'NOT_DUE', reason: 'CALENDAR_RETRY_SLOT_USED', slot }
    throw error
  }
  const fetchOriginal = async url => {
    const response = await request(url, { redirect: 'error', signal: AbortSignal.timeout(15_000) })
    if (!response.ok) throw Error(`TWSE HTTP ${response.status}`)
    if (!/\bapplication\/json\b/iu.test(response.headers?.get('content-type') ?? '')) throw Error('TWSE content-type is not application/json')
    return Buffer.from(await response.arrayBuffer())
  }
  let bytes, proof
  try {
    const collected = await collectHolidaySchedules({ years: researchMainlineCalendarYears(ctx.row.air_date), fetchOriginal, archive })
    bytes = collected.bytes
    proof = { ...inspectBytes(bytes, ctx.row.air_date), sources: collected.sources }
  } catch (error) { return { ...base, status: 'SOURCE_UNAVAILABLE', error: error.message } }
  if (!registryStillTargets(root, gate.episode, ctx.row.air_date)) {
    return { ...base, status: 'SOURCE_RACE_BLOCKED', error: 'registry active episode or Friday date changed during fetch' }
  }
  const temp = `${file}.${randomUUID()}.tmp`
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true })
    safeFile(root, relative) // reject a symlink introduced while creating the exact episode directory
    fs.writeFileSync(temp, bytes, { flag: 'wx' })
    fs.linkSync(temp, file) // create-only: a concurrent writer cannot be overwritten
    const actual = fs.readFileSync(file)
    if (!actual.equals(bytes)) throw Error('calendar readback bytes differ')
    return { ...base, status: 'WRITTEN', ...proof, source_state: proof.sources.map(row => row.source_state).join('+') }
  } catch (error) {
    if (error.code === 'EEXIST') {
      try {
        const existing = fs.readFileSync(file)
        if (existing.equals(bytes)) return { ...base, status: 'READY', ...proof, source_state: 'concurrent_identical' }
      } catch {}
    }
    return { ...base, status: 'SOURCE_RACE_BLOCKED', error: error.message }
  } finally {
    try { fs.unlinkSync(temp) } catch (error) { if (error.code !== 'ENOENT') throw error }
  }
}

export function appReleaseCalendarReceipt(podcastDir, episode) {
  const registry = JSON.parse(regularBytes(podcastDir, 'episode-registry.json'))
  const row = registry.episodes?.[episode]
  if (row?.slot_type !== 'fri') throw Error('APP_CALENDAR_EPISODE_INVALID')
  const relative = jobPaths(episode, row.air_date).calendar
  const raw = regularBytes(podcastDir, relative)
  const proof = inspectBytes(raw, row.air_date)
  return { path: relative, sha256: proof.sha256, bytes: proof.bytes }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const args = process.argv.slice(2)
    const write = args.includes('--write')
    const manualBackfill = args.includes('--manual-backfill')
    if (args.some(arg => !['--write', '--check', '--manual-backfill'].includes(arg))
      || (write && args.includes('--check'))
      || (manualBackfill && !write)) {
      throw Error('usage: prepare-research-mainline-calendar.mjs --check | --write [--manual-backfill]')
    }
    const result = await prepareResearchMainlineCalendar({ write, manualBackfill })
    console.log(JSON.stringify(result))
    if (!['READY', 'WRITTEN', 'NOT_DUE', 'NOT_APPLICABLE'].includes(result.status)) {
      if (write) {
        const notified = await notifyLaneResult({ podcastDir: ROOT, lane: 'calendar',
          result: { episode: result.episode ?? null, status: result.status,
            error: `TWSE 休市表 ${result.status}：${result.error ?? result.errors?.map(x => x.message).join('；') ?? result.path ?? '原因未提供'}`,
            next_action: 'Code 查當集官方日曆來源與原檔；不能猜交易日，也不能把缺日曆當成主動 CASH。' },
          episodeHint: result.episode ?? null })
        console.log(JSON.stringify({ lane: 'mainline-calendar-notify', ...notified }))
      }
      process.exitCode = 1
    }
  } catch (error) {
    console.error(`MAINLINE_CALENDAR_BLOCKED ${error.message}`)
    if (process.argv.includes('--write')) {
      try {
        const notified = await notifyLaneResult({ podcastDir: ROOT, lane: 'calendar',
          result: { status: 'SOURCE_INVALID', error: `TWSE 休市表處理例外：${error.message}`,
            next_action: 'Code 查日曆原檔、路徑與寫入錯誤；不得推定交易日。' } })
        console.log(JSON.stringify({ lane: 'mainline-calendar-notify', ...notified }))
      } catch (notifyError) { console.error(`MAINLINE_CALENDAR_NOTIFY_FAILED ${notifyError.message}`) }
    }
    process.exitCode = 2
  }
}
