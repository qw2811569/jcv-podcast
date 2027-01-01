#!/usr/bin/env node
// Pure stateless ambush-picks format checker for receive-time inspection.
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { sha256 } from './lib/sha256.mjs'
import { isValidIsoDate } from './lib/calendar-date.mjs'
import { rule } from './lib/shared-rules.mjs'
import { parseResearchMainlineTradingCalendar, resolveResearchMainlineNextWeekTradingDays } from './lib/research-mainline-strategy.mjs'
import { DEFAULT_AMBUSH_CHECKER_REL, isMissingAmbushSectionResult, resolveWriterCloseDates, validateWriterPickerAttribution } from './lib/research-mainline-writer-picks.mjs'
import { verifyDriveReceiptFile } from './lib/research-mainline-lineage.mjs'
import { jobPaths } from './lib/research-mainline-inspect.mjs'

/** @typedef {{ code: string, field: string, got: string, expected: string }} FormatError */
/** @typedef {{ status: 'FORMAT_OK', count: 0, message: '' } | { status: 'FORMAT_ERROR', count: number, message: string } | { status: 'TOOL_ERROR', error_code: string }} CheckResult */

const TOOLS_DIR = path.dirname(fileURLToPath(import.meta.url))
const MAX_LINES = 12, MAX_LINE_CHARS = 300, MAX_BODY_CHARS = 3400
const CLI_ERROR_CODES = new Set(['ARGUMENTS_REQUIRED', 'INVALID_REVISION', 'INVALID_DATE'])
/** @param {unknown} f */ const normField = f => String(f ?? '').trim().replace(/^偷偷埋伏\./u, '').replace(/^入選\s+(\d+)\./u, '入選$1.')
/** @param {any} e @returns {FormatError} */ const normErr = e => ({ code: String(e?.code ?? 'FORMAT'), field: String(e?.field ?? '未知欄位'), got: String(e?.got ?? '—'), expected: String(e?.expected ?? '—') })
/** @param {string} s */ const truncLine = s => { const cs = Array.from(s); return cs.length > MAX_LINE_CHARS ? `${cs.slice(0, MAX_LINE_CHARS - 1).join('')}…` : s }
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

/** @param {FormatError[]} rawErrors @returns {{ total: number, lines: Array<{ text: string, n: number }> }} */
function groupErrors(rawErrors) {
  const list = rawErrors.map(normErr)
  if (isMissingAmbushSectionResult({ status: 'VERIFY_FAILED', errors: list })) return { total: 1, lines: [{ text: truncLine('1. 找不到「## 偷偷埋伏」這一段（空手也要交）'), n: 1 }] }
  const dup = list.find(e => e.code === 'FORMAT' && e.field === '## 偷偷埋伏' && /^找到\s*[2-9]\d*\s*段/u.test(e.got))
  if (dup) return { total: 1, lines: [{ text: truncLine(`1. ${dup.got}「## 偷偷埋伏」，請只留 1 段`), n: 1 }] }
  /** @type {Map<string, FormatError[]>} */
  const byKey = new Map()
  /** @param {string} g */
  const isMissing = g => /^(?:缺欄|缺段|沒有表格)/u.test(g)
  const missingFields = new Set(list.filter(e => e.code === 'FORMAT' && isMissing(e.got)).map(e => normField(e.field)))
  for (const item of list) {
    if (item.got === '空白' && missingFields.has(normField(item.field))) continue
    const k = `${item.code}::${normField(item.field)}::${item.expected}`
    const prevs = byKey.get(k) ?? []
    if (prevs.some(p => p.got === item.got)) continue
    if (item.got === '空白' && prevs.some(p => isMissing(p.got))) continue
    const next = isMissing(item.got) ? [...prevs.filter(p => p.got !== '空白'), item] : [...prevs, item]
    byKey.set(k, next)
  }
  const unique = [...byKey.values()].flat()
  /** @type {Array<FormatError & { kind: string | null, sub?: string, idxs: number[], label: string }>} */
  const groups = []
  /** @type {Map<string, number>} */
  const idxMap = new Map()
  for (const e of unique) {
    const m = /^(候選池)\[(\d+)\]\.(.+)$/u.exec(normField(e.field)) ?? /^(入選)(\d+)\.(.+)$/u.exec(normField(e.field))
    if (!m) { groups.push({ ...e, kind: null, idxs: [], label: e.field }); continue }
    const gk = JSON.stringify([e.code, m[1], m[3], e.got, e.expected]), hit = idxMap.get(gk)
    if (hit !== undefined) { if (!groups[hit].idxs.includes(Number(m[2]))) groups[hit].idxs.push(Number(m[2])) }
    else { idxMap.set(gk, groups.length); groups.push({ ...e, kind: m[1], sub: m[3], idxs: [Number(m[2])], label: e.field }) }
  }
  return { total: unique.length, lines: groups.map((g, i) => ({
    text: truncLine(`${i + 1}. [${g.code}] ${g.kind && g.idxs.length > 1 ? `${g.kind}第 ${g.idxs.sort((a, b) => a - b).join('、')} 檔．${g.sub}` : g.label}：寫了「${g.got}」，應該「${g.expected}」`),
    n: g.kind ? g.idxs.length : 1,
  })) }
}

/** @param {{ podcastDir: string, receivedRoot: string, episode: string, revision: number, selectionDate: string, checkerToolPath?: string | null, pythonBin?: string, env?: NodeJS.ProcessEnv }} opts @returns {CheckResult} */
export function checkRoundAmbushFormat({ podcastDir, receivedRoot, episode, revision, selectionDate, checkerToolPath = null, pythonBin = 'python3', env = process.env }) {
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
  const run = spawnSync(pythonBin, ['-I', path.resolve(root, toolRel), '格式', '--review', path.join(recRoot, roundRel, 'candidate-review.md'), '--prev-close-date', dates.prior_close_date, '--last-close-date', dates.current_close_date, '--window-days', dates.windowDays.join(','), '--json'], { cwd: root, encoding: 'utf8', maxBuffer: 4 * 1024 * 1024, timeout: 30_000, env: { ...env, PYTHONDONTWRITEBYTECODE: '1' } })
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
  const { total, lines } = groupErrors(errs)
  const header = `第 ${revision} 輪偷偷埋伏有 ${total} 處格式要改，不改會入不了帳`
  /** @type {string[]} */
  const kept = []
  const lenLimit = MAX_BODY_CHARS - header.length - 32
  let used = 0, omitted = 0
  for (const line of lines) {
    if (kept.length >= MAX_LINES || (kept.length > 0 && used + line.text.length + 1 > lenLimit)) { omitted += line.n; continue }
    kept.push(line.text); used += line.text.length + 1
  }
  return { status: 'FORMAT_ERROR', count: total, message: [header, ...kept, ...(omitted > 0 ? [`另外還有 ${omitted} 處`] : [])].join('\n') }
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
