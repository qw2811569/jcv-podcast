#!/usr/bin/env node
// Pure stateless ambush-picks format checker for receive-time inspection.
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { TELEGRAM_MAX_TEXT_LENGTH } from './lib/telegram-transport.mjs'
import { sha256 } from './lib/sha256.mjs'
import { isValidIsoDate } from './lib/calendar-date.mjs'
import { rule } from './lib/shared-rules.mjs'
import { parseResearchMainlineTradingCalendar, resolveResearchMainlineNextWeekTradingDays } from './lib/research-mainline-strategy.mjs'
import { DEFAULT_AMBUSH_CHECKER_REL, resolveWriterCloseDates, validateWriterPickerAttribution } from './lib/research-mainline-writer-picks.mjs'
import { fitLines, normErr, organizeAmbushErrors, truncLine } from './lib/ambush-format-errors.mjs'
import { verifyDriveReceiptFile } from './lib/research-mainline-lineage.mjs'
import { jobPaths } from './lib/research-mainline-inspect.mjs'
import { resolvePinnedPython } from './lib/pinned-python.mjs'

/** @typedef {import('./lib/ambush-format-errors.mjs').FormatError} FormatError */
/** @typedef {{ status: 'FORMAT_OK', count: 0, message: '' } | { status: 'FORMAT_ERROR', count: number, message: string } | { status: 'TOOL_ERROR', error_code: string }} CheckResult */

const TOOLS_DIR = path.dirname(fileURLToPath(import.meta.url))
const MAX_LINES = 12
// 收件流程還會加上標題、狀態、截止提醒與檢查時間，沿用原本的預留字數。
const MAX_BODY_CHARS = TELEGRAM_MAX_TEXT_LENGTH - 500
const CLI_ERROR_CODES = new Set(['ARGUMENTS_REQUIRED', 'INVALID_REVISION', 'INVALID_DATE'])
/** @param {string} root @param {string} rel @returns {Buffer | null} */
const readRegular = (root, rel) => { const full = path.resolve(root, rel); return (full === root || full.startsWith(`${root}${path.sep}`)) && fs.existsSync(full) && fs.realpathSync(full) === full && fs.statSync(full).isFile() ? fs.readFileSync(full) : null }
/** @param {number} year @param {any} baseCal */
const loadCal = (year, baseCal) => {
  if (baseCal?.years?.includes(year)) return baseCal
  const bytes = readRegular(TOOLS_DIR, rule(`twse.archived_holidays.${year}.relative_path`))
  if (!bytes || sha256(bytes) !== rule(`twse.archived_holidays.${year}.sha256`)) throw new Error('CALENDAR_ERROR')
  const parsed = parseResearchMainlineTradingCalendar(bytes)
  if (!parsed.years.includes(year)) throw new Error('CALENDAR_ERROR')
  return parsed
}

/** @param {{ podcastDir: string, receivedRoot: string, episode: string, revision: number, selectionDate: string, checkerToolPath?: string | null, pythonBin?: string | null, env?: NodeJS.ProcessEnv }} opts @returns {CheckResult} */
export function checkRoundAmbushFormat({ podcastDir, receivedRoot, episode, revision, selectionDate, checkerToolPath = null, pythonBin = null, env = process.env }) {
  const root = fs.realpathSync(podcastDir), recRoot = fs.realpathSync(receivedRoot), roundRel = `${episode}/r${revision}`
  const receiptRaw = readRegular(recRoot, `${roundRel}/receipt.json`)
  /** @type {any} */ const receipt = receiptRaw ? (() => { try { return JSON.parse(receiptRaw.toString('utf8')) } catch { return null } })() : null
  const verified = receipt?.episode === episode && receipt?.revision === revision
    ? verifyDriveReceiptFile({ root: recRoot, roundRel, receipt, name: 'candidate-review.md', readFile: readRegular })
    : null
  if (!verified?.ok) return { status: 'TOOL_ERROR', error_code: 'REVIEW_INVALID' }
  let dates
  try {
    const selYear = Number(selectionDate.slice(0, 4)), calRaw = readRegular(root, jobPaths(episode, selectionDate).calendar)
    const cal = calRaw ? parseResearchMainlineTradingCalendar(calRaw) : loadCal(selYear, null)
    const priorYearCalendar = cal.years.includes(selYear - 1) ? null : (() => { try { return loadCal(selYear - 1, cal) } catch { return null } })()
    dates = { ...resolveWriterCloseDates({ selectionDate, calendar: cal, priorYearCalendar }), windowDays: resolveResearchMainlineNextWeekTradingDays({ selectionDate, calendar: cal, calendarForYear: (/** @type {number} */ y) => loadCal(y, cal) }).tradingDates }
  } catch { return { status: 'TOOL_ERROR', error_code: 'CALENDAR_ERROR' } }
  const toolRel = checkerToolPath ?? DEFAULT_AMBUSH_CHECKER_REL
  if (!readRegular(root, toolRel)) return { status: 'TOOL_ERROR', error_code: 'TOOL_MISSING' }
  let python
  // 這裡不另外通知：收件那支會把 TOOL_ERROR 寫進通知。
  try { python = resolvePinnedPython({ pythonBin, env, podcastDir: root, notify: false }) } catch { return { status: 'TOOL_ERROR', error_code: 'PINNED_PYTHON_MISSING' } }
  const run = spawnSync(python, ['-I', path.resolve(root, toolRel), '格式', '--review', path.join(recRoot, roundRel, 'candidate-review.md'), '--prev-close-date', dates.prior_close_date, '--last-close-date', dates.current_close_date, '--window-days', dates.windowDays.join(','), '--json'], { cwd: root, encoding: 'utf8', maxBuffer: 4 * 1024 * 1024, timeout: 30_000, env: { ...env, PYTHONDONTWRITEBYTECODE: '1' } })
  if (run.error || run.signal || run.status === null) return { status: 'TOOL_ERROR', error_code: run.signal ? 'TOOL_TIMEOUT' : 'TOOL_SPAWN_ERROR' }
  if (run.status !== 0 && run.status !== 1) return { status: 'TOOL_ERROR', error_code: 'TOOL_EXIT_MISMATCH' }
  /** @type {any} */ let payload
  try { payload = JSON.parse(String(run.stdout ?? '').trim()) } catch { return { status: 'TOOL_ERROR', error_code: 'TOOL_BAD_JSON' } }
  if (!payload || typeof payload !== 'object' || !Array.isArray(payload.errors) || typeof payload.ok !== 'boolean') return { status: 'TOOL_ERROR', error_code: 'TOOL_BAD_PAYLOAD' }
  if ((run.status === 0 && (!payload.ok || payload.errors.length > 0)) || (run.status === 1 && (payload.ok || payload.errors.length === 0))) return { status: 'TOOL_ERROR', error_code: 'TOOL_EXIT_MISMATCH' }
  /** @type {FormatError[]} */
  const errs = payload.errors.map(normErr)
  const pickerErr = !errs.some(e => e.code === 'FORMAT' && e.field === '## 偷偷埋伏') ? validateWriterPickerAttribution(payload.record?.picked_by, payload.record?.model) : null
  if (pickerErr) errs.push(normErr(pickerErr))
  if (!errs.length) return { status: 'FORMAT_OK', count: 0, message: '' }
  const { errors, sectionError } = organizeAmbushErrors(errs)
  const lines = sectionError
    ? [truncLine(`1. ${errors[0].summary}`)]
    : errors.map((e, i) => truncLine(`${i + 1}. [${e.code}] ${e.field}：寫了「${e.got}」，應該「${e.expected}」`))
  const header = `第 ${revision} 輪偷偷埋伏有格式要改，不改會入不了帳`
  const { kept, omitted } = fitLines(lines, {
    maxLines: MAX_LINES,
    maxChars: MAX_BODY_CHARS - header.length - 32,
  })
  return { status: 'FORMAT_ERROR', count: lines.length, message: [header, ...kept, ...(omitted > 0 ? [`另外還有 ${omitted} 條沒列`] : [])].join('\n') }
}

if ((() => { try { return Boolean(process.argv[1]) && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url)) } catch { return false } })()) {
  try {
    const { values } = parseArgs({ args: process.argv.slice(2), strict: true, allowPositionals: false, options: {
      'podcast-dir': { type: 'string' }, 'received-root': { type: 'string' }, episode: { type: 'string' },
      revision: { type: 'string' }, 'air-date': { type: 'string' }, 'checker-tool': { type: 'string' },
    } })
    if (!values['podcast-dir'] || !values['received-root'] || !values.episode || values.revision == null || !values['air-date']) throw new Error('ARGUMENTS_REQUIRED')
    const revision = Number(values.revision)
    if (!Number.isSafeInteger(revision) || revision < 0) throw new Error('INVALID_REVISION')
    if (!isValidIsoDate(values['air-date'])) throw new Error('INVALID_DATE')
    process.stdout.write(`${JSON.stringify(checkRoundAmbushFormat({ podcastDir: path.resolve(values['podcast-dir']), receivedRoot: path.resolve(values['received-root']), episode: values.episode, revision, selectionDate: values['air-date'], checkerToolPath: values['checker-tool'] ?? null }))}\n`)
  } catch (error) {
    const msg = error instanceof Error ? error.message : ''
    process.stderr.write(`AMBUSH_FORMAT_CLI_ERROR ${CLI_ERROR_CODES.has(msg) ? msg : 'CLI_ERROR'}\n`)
    process.exitCode = 1
  }
}
