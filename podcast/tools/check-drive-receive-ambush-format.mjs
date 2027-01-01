#!/usr/bin/env node
// Pure stateless ambush-picks format checker for receive-time inspection.
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { sha256 } from './lib/sha256.mjs'
import { isValidIsoDate } from './lib/calendar-date.mjs'
import { readArchivedHolidaySchedule } from './lib/twse-holiday-calendar.mjs'
import { RESEARCH_MAINLINE_V4_PICKER_CHANNELS, parseResearchMainlineTradingCalendar, resolveResearchMainlineNextWeekTradingDays } from './lib/research-mainline-strategy.mjs'
import { DEFAULT_AMBUSH_CHECKER_REL, resolveWriterCloseDates } from './lib/research-mainline-writer-picks.mjs'
import { jobPaths } from './lib/research-mainline-inspect.mjs'
const MAX_LINES = 12, MAX_BODY_CHARS = 3400, CLI_ERROR_CODES = new Set(['ARGUMENTS_REQUIRED', 'INVALID_REVISION', 'INVALID_DATE'])
const normField = f => String(f ?? '').trim().replace(/^偷偷埋伏\./u, '').replace(/^入選\s+(\d+)\./u, '入選$1.')
const normErr = e => ({ code: String(e?.code ?? 'FORMAT'), field: String(e?.field ?? '未知欄位'), got: String(e?.got ?? '—'), expected: String(e?.expected ?? '—') })
const readRegular = (root, rel) => { const full = path.resolve(root, rel); return (full === root || full.startsWith(`${root}${path.sep}`)) && fs.existsSync(full) && fs.realpathSync(full) === full && fs.statSync(full).isFile() ? fs.readFileSync(full) : null }
const loadCal = (year, baseCal) => {
  if (baseCal?.years?.includes(year)) return baseCal
  const archived = readArchivedHolidaySchedule(year)
  if (!archived) throw new Error('CALENDAR_ERROR')
  return parseResearchMainlineTradingCalendar(archived.bytes)
}

function groupErrors(rawErrors) {
  const list = rawErrors.map(normErr)
  const zero = list.find(e => e.code === 'FORMAT' && e.field === '## 偷偷埋伏' && /^找到\s*0\s*段/u.test(e.got))
  if (zero) return { total: 1, lines: [{ text: '1. 找不到「## 偷偷埋伏」這一段（空手也要交）', n: 1 }] }
  const dup = list.find(e => e.code === 'FORMAT' && e.field === '## 偷偷埋伏' && /^找到\s*[2-9]\d*\s*段/u.test(e.got))
  if (dup) return { total: 1, lines: [{ text: `1. ${dup.got}「## 偷偷埋伏」，請只留 1 段`, n: 1 }] }
  const byKey = new Map(), prio = g => /^(?:缺欄|缺段|沒有表格)/u.test(g) ? 3 : g === '空白' ? 1 : 2
  for (const item of list) {
    const k = `${item.code}::${normField(item.field)}`, prev = byKey.get(k)
    if (!prev || prio(item.got) > prio(prev.got)) byKey.set(k, item)
  }
  const unique = [...byKey.values()], groups = [], idxMap = new Map()
  for (const e of unique) {
    const m = /^(候選池)\[(\d+)\]\.(.+)$/u.exec(normField(e.field)) ?? /^(入選)(\d+)\.(.+)$/u.exec(normField(e.field))
    if (!m) { groups.push({ ...e, kind: null, idxs: [], label: e.field }); continue }
    const gk = JSON.stringify([e.code, m[1], m[3], e.got, e.expected])
    if (idxMap.has(gk)) {
      const g = groups[idxMap.get(gk)]
      if (!g.idxs.includes(Number(m[2]))) g.idxs.push(Number(m[2]))
    } else { idxMap.set(gk, groups.length); groups.push({ ...e, kind: m[1], sub: m[3], idxs: [Number(m[2])], label: e.field }) }
  }
  return { total: unique.length, lines: groups.map((g, i) => ({
    text: `${i + 1}. [${g.code}] ${g.kind && g.idxs.length > 1 ? `${g.kind}第 ${g.idxs.sort((a, b) => a - b).join('、')} 檔．${g.sub}` : g.label}：寫了「${g.got}」，應該「${g.expected}」`,
    n: g.kind ? g.idxs.length : 1,
  })) }
}

export function checkRoundAmbushFormat({ podcastDir, receivedRoot, episode, revision, selectionDate, checkerToolPath = null, pythonBin = 'python3', env = process.env }) {
  const root = fs.realpathSync(podcastDir), recRoot = fs.realpathSync(receivedRoot), roundRel = `${episode}/r${revision}`
  const receiptRaw = readRegular(recRoot, `${roundRel}/receipt.json`)
  const receipt = receiptRaw ? (() => { try { return JSON.parse(receiptRaw.toString('utf8')) } catch { return null } })() : null
  const row = receipt?.episode === episode && receipt?.revision === revision ? (receipt.files ?? []).find(f => f?.name === 'candidate-review.md') : null
  const reviewRaw = row ? readRegular(recRoot, `${roundRel}/candidate-review.md`) : null
  if (!reviewRaw || reviewRaw.length !== row.bytes || sha256(reviewRaw) !== row.sha256) return { status: 'TOOL_ERROR', error_code: 'REVIEW_INVALID' }
  let dates
  try {
    const calRaw = readRegular(root, jobPaths(episode, selectionDate).calendar)
    const cal = calRaw ? parseResearchMainlineTradingCalendar(calRaw) : loadCal(Number(selectionDate.slice(0, 4)), null)
    dates = { ...resolveWriterCloseDates({ selectionDate, calendar: cal }), windowDays: resolveResearchMainlineNextWeekTradingDays({ selectionDate, calendar: cal, calendarForYear: y => loadCal(y, cal) }).tradingDates }
  } catch { return { status: 'TOOL_ERROR', error_code: 'CALENDAR_ERROR' } }
  const toolRel = checkerToolPath ?? DEFAULT_AMBUSH_CHECKER_REL
  if (!readRegular(root, toolRel)) return { status: 'TOOL_ERROR', error_code: 'TOOL_MISSING' }
  const run = spawnSync(pythonBin, ['-I', path.resolve(root, toolRel), '格式', '--review', path.join(recRoot, roundRel, 'candidate-review.md'), '--prev-close-date', dates.prior_close_date, '--last-close-date', dates.current_close_date, '--window-days', dates.windowDays.join(','), '--json'], { cwd: root, encoding: 'utf8', maxBuffer: 4 * 1024 * 1024, timeout: 30_000, env: { ...env, PYTHONDONTWRITEBYTECODE: '1' } })
  if (run.error || run.signal || run.status === null) return { status: 'TOOL_ERROR', error_code: run.signal ? 'TOOL_TIMEOUT' : 'TOOL_SPAWN_ERROR' }
  if (run.status === 2) return { status: 'TOOL_ERROR', error_code: 'TOOL_EXIT_2' }
  let payload
  try { payload = JSON.parse(String(run.stdout ?? '').trim()) } catch { return { status: 'TOOL_ERROR', error_code: 'TOOL_BAD_JSON' } }
  if (!payload || typeof payload !== 'object' || !Array.isArray(payload.errors) || typeof payload.ok !== 'boolean') return { status: 'TOOL_ERROR', error_code: 'TOOL_BAD_PAYLOAD' }
  const errs = payload.errors.map(normErr)
  const who = String(payload.record?.picked_by ?? '').trim(), model = String(payload.record?.model ?? '').trim()
  if (!errs.some(e => e.code === 'FORMAT' && e.field === '## 偷偷埋伏') && !(RESEARCH_MAINLINE_V4_PICKER_CHANNELS.includes(who) && model)) {
    errs.push({ code: 'FORMAT', field: '誰選的', got: !who && !model ? '（空白）' : !model ? who : `${who}，${model}`, expected: '寫稿對話，模型名 或 排程任務，模型名' })
  }
  if (!errs.length) return run.status === 0 ? { status: 'FORMAT_OK', count: 0, message: '' } : { status: 'TOOL_ERROR', error_code: 'TOOL_EXIT_MISMATCH' }
  const { total, lines } = groupErrors(errs), header = `第 ${revision} 輪偷偷埋伏有 ${total} 處格式要改，不改會入不了帳`, kept = [], lenLimit = MAX_BODY_CHARS - header.length - 32
  let used = 0, omitted = 0
  for (const line of lines) {
    if (kept.length >= MAX_LINES || (kept.length > 0 && used + line.text.length + 1 > lenLimit)) { omitted += line.n; continue }
    kept.push(line.text); used += line.text.length + 1
  }
  return { status: 'FORMAT_ERROR', count: total, message: [header, ...kept, ...(omitted > 0 ? [`另外還有 ${omitted} 處`] : [])].join('\n') }
}

if ((() => { try { return Boolean(process.argv[1]) && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url)) } catch { return false } })()) {
  try {
    const { values } = parseArgs({ args: process.argv.slice(2), strict: true, allowPositionals: false, options: Object.fromEntries(['podcast-dir', 'received-root', 'episode', 'revision', 'air-date', 'checker-tool'].map(k => [k, { type: 'string' }])) })
    if (!values['podcast-dir'] || !values['received-root'] || !values.episode || values.revision == null || !values['air-date']) throw new Error('ARGUMENTS_REQUIRED')
    const revision = Number(values.revision)
    if (!Number.isSafeInteger(revision) || revision < 0) throw new Error('INVALID_REVISION')
    if (!isValidIsoDate(values['air-date'])) throw new Error('INVALID_DATE')
    process.stdout.write(`${JSON.stringify(checkRoundAmbushFormat({ podcastDir: path.resolve(values['podcast-dir']), receivedRoot: path.resolve(values['received-root']), episode: values.episode, revision, selectionDate: values['air-date'], checkerToolPath: values['checker-tool'] ?? null }))}\n`)
  } catch (error) {
    process.stderr.write(`AMBUSH_FORMAT_CLI_ERROR ${CLI_ERROR_CODES.has(error?.message) ? error.message : 'CLI_ERROR'}\n`)
    process.exitCode = 1
  }
}
