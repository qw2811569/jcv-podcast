// Writer-picks verifier driver, ambush-data preparer, card reminder checker,
// writer-readable result reporter, crash-safe v4 issuer, and Telegram notifier.
// Parsing & the 6 verification checks are delegated to JP-90's Python tool
// (ambush-picks-v1.0.2.py with --全套); market/data prep is delegated to build-ambush-data.mjs.
// ZERO model, launcher, or research-mainline-job imports.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { addCalendarDays as sharedAddCalendarDays } from './calendar-date.mjs'
import {
  CANONICAL_RESEARCH_MAINLINE_INDEX,
  RESEARCH_MAINLINE_ISSUANCE_CONTRACT_V4,
  RESEARCH_MAINLINE_STRATEGY_ID,
  RESEARCH_MAINLINE_POLICY_CONTRACT_V4,
  RESEARCH_MAINLINE_V4_PICKER_CHANNELS,
  fourWeekReviewDebt,
  isResearchMainlineTradingDay,
  normalizeResearchMainlineEpisode,
  parseResearchMainlineTradingCalendar,
  researchMainlineWeekFriday,
  researchMainlineWeekMonday,
  researchMainlineWeekday,
  resolveResearchMainlineExecutionWindow,
  validateResearchMainlineDate,
  validateResearchMainlineIndex,
  validateResearchMainlineIssuance,
} from './research-mainline-strategy.mjs'
import {
  expectedResearchMainlinePolicyEntry,
  loadMainlineCorrections,
  loadResearchMainlinePolicyLineage,
} from './research-mainline-lineage.mjs'
import { SETTLEMENT_LOCK, WRITER_PICKS_ROOT, jobPaths } from './research-mainline-inspect.mjs'
import {
  resolveLastTradingDayInWeek,
  resolveNextWeekTradingDays,
} from './research-mainline-calendar.mjs'
import { readArchivedHolidaySchedule } from './twse-holiday-calendar.mjs'
import { checkProposedMainlineIndex, checkResearchMainlineStrategyState } from '../check-research-mainline-strategy.mjs'
import { sendOpsAlert } from '../send-ops-alert.mjs'
import { rule, SHARED_RULES } from './shared-rules.mjs'
import { sha256 } from './sha256.mjs'

// Single string literals so deploy/check-runtime-closure.py can resolve them cleanly.
export const DEFAULT_AMBUSH_CHECKER_REL = 'app-tools/ambush-picks/ambush-picks-v1.0.3.py'
export const DEFAULT_AMBUSH_DATA_BUILDER_REL = 'tools/build-ambush-data.mjs'
export const AMBUSH_DATA_DIR_REL = 'data/ambush-data'
export const AMBUSH_RESULTS_DIR_REL = 'data/ambush-results'

export function verifierToolCopyRel(episode, selectionDate) {
  return `${episode}/research-mainline-verifier-tool-${selectionDate}.py`
}

const ROUND_NAMES = ['broadcast-script.md', 'title-and-description.md', 'candidate-review.md']
const STOCK_CODE_RE = /^\d{4,6}[A-Z]?$/u
const REQUIRED_DATA_KEYS = ['market', 'events', 'financials']
const SUCCESS_STATUSES = new Set(['NOT_DUE', 'VERIFIED_OK', 'ISSUED', 'ALREADY_ISSUED'])
const RETRYABLE_ISSUE_STATUSES = new Set(['LOCKED', 'DATA_UNAVAILABLE', 'EXCEPTION', 'ISSUANCE_FAILED'])
const CHECKER_SELF_EXPLAINING_CODES = new Set(['COUNT', 'POOL', 'IDENTITY', 'PRICE', 'CATALYST', 'CONSISTENCY'])
const FINANCIALS_UNVERIFIED_NOTE = '財報沒核對：官方來源沒抓到'

const sha = raw => createHash('sha256').update(raw).digest('hex')
const jsonBytes = value => Buffer.from(`${JSON.stringify(value, null, 2)}\n`, 'utf8')

export function taipeiParts(now = new Date()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit',
    weekday: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  }).formatToParts(now).filter(part => part.type !== 'literal').map(part => [part.type, part.value]))
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    weekday: parts.weekday,
    minute: Number(parts.hour) * 60 + Number(parts.minute),
    hm: `${parts.hour}:${parts.minute}`,
    iso: `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}+08:00`,
  }
}

export function writerPicksScheduleAction(now = new Date()) {
  const local = taipeiParts(now)
  if (local.weekday !== 'Fri') return { action: 'NOT_DUE', local }
  if (local.minute >= 18 * 60 && local.minute < 21 * 60 + 5) return { action: 'VERIFY', local }
  if (local.minute >= 21 * 60 + 5 && local.minute <= 23 * 60 + 59) return { action: 'ISSUE', local }
  return { action: 'NOT_DUE', local }
}

function contained(root, rel) {
  if (typeof rel !== 'string' || !rel || path.isAbsolute(rel) || rel.includes('\\') || rel.split('/').includes('..')) {
    throw new Error(`path must be podcast-relative POSIX: ${rel}`)
  }
  const resolved = path.resolve(root, rel)
  let current = root
  for (const part of path.relative(root, resolved).split(path.sep)) {
    current = path.join(current, part)
    if (fs.existsSync(current) && fs.lstatSync(current).isSymbolicLink()) {
      throw new Error(`symlink rejected: ${rel}`)
    }
  }
  return resolved
}

function toPodcastRel(root, maybeAbs) {
  const abs = path.resolve(root, maybeAbs)
  const rel = path.relative(root, abs)
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new Error(`工具路徑必須位於 podcast 目錄內才能釘雜湊：${maybeAbs}`)
  }
  return rel.split(path.sep).join('/')
}

function readRegular(root, rel) {
  const file = contained(root, rel)
  if (!fs.existsSync(file) || !fs.statSync(file).isFile()) return null
  return fs.readFileSync(file)
}

function atomicWrite(file, raw) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const tmp = `${file}.${process.pid}.${randomUUID()}.tmp`
  fs.writeFileSync(tmp, raw, { flag: 'wx', mode: 0o644 })
  fs.renameSync(tmp, file)
}

function addCalendarDays(iso, days) {
  return sharedAddCalendarDays(validateResearchMainlineDate(iso), days)
}

export function formatMdCloseLabel(iso) {
  const [, m, d] = validateResearchMainlineDate(iso).split('-')
  return `${Number(m)}/${Number(d)} 收盤`
}

function calendarForYear(year, calendar, priorYearCalendar) {
  if (calendar?.years?.includes(year)) return calendar
  if (priorYearCalendar?.years?.includes(year)) return priorYearCalendar
  const archived = readArchivedHolidaySchedule(year)
  if (archived) return parseResearchMainlineTradingCalendar(archived.bytes)
  const archivedMap = /** @type {Record<string, unknown>} */ (SHARED_RULES.twse?.archived_holidays ?? {})
  const yearKey = String(year)
  if (Object.hasOwn(archivedMap, yearKey)) {
    const filePath = path.resolve(import.meta.dirname, '..', rule(`twse.archived_holidays.${yearKey}.relative_path`))
    const expectedSha = rule(`twse.archived_holidays.${yearKey}.sha256`)
    const bytes = fs.readFileSync(filePath)
    if (sha256(bytes) !== expectedSha) {
      throw new Error(`封存的 ${year} 年 TWSE 休市表 SHA 不符`)
    }
    return parseResearchMainlineTradingCalendar(bytes)
  }
  const err = new Error(`交易日曆未涵蓋 ${year} 年，且沒有封存的同年度官方休市表`)
  err.code = 'CALENDAR_YEAR_NOT_COVERED'
  throw err
}

export function resolveFormatCheckCalendarDates({ podcastDir, episode, selectionDate, priorYearCalendar = null }) {
  validateResearchMainlineDate(selectionDate, 'selectionDate')
  let calendar = null
  if (podcastDir && episode) {
    try {
      const root = fs.realpathSync(podcastDir)
      const calPath = jobPaths(episode, selectionDate).calendar
      const raw = readRegular(root, calPath)
      if (raw) calendar = parseResearchMainlineTradingCalendar(raw)
    } catch {
      calendar = null
    }
  }
  if (!calendar) {
    calendar = calendarForYear(Number(selectionDate.slice(0, 4)), null, priorYearCalendar)
  }
  const closeDates = resolveWriterCloseDates({ selectionDate, calendar, priorYearCalendar })
  const windowDays = resolveNextWeekTradingDays({
    selectionDate,
    getCalendarForYear: year => calendarForYear(year, calendar, priorYearCalendar),
  })
  return { ...closeDates, window_days: windowDays }
}

function lastTradingDayInWeek(weekDate, calendar, priorYearCalendar) {
  return resolveLastTradingDayInWeek({
    weekDate,
    getCalendarForYear: year => calendarForYear(year, calendar, priorYearCalendar),
  })
}

export function resolveWriterCloseDates({ selectionDate, calendar, priorYearCalendar = null }) {
  validateResearchMainlineDate(selectionDate, 'selectionDate')
  const currentCloseDate = lastTradingDayInWeek(selectionDate, calendar, priorYearCalendar)
  const priorCloseDate = lastTradingDayInWeek(addCalendarDays(selectionDate, -7), calendar, priorYearCalendar)
  return {
    prior_close_date: priorCloseDate,
    current_close_date: currentCloseDate,
    prior_close_label: formatMdCloseLabel(priorCloseDate),
    current_close_label: formatMdCloseLabel(currentCloseDate),
  }
}

// ---------------------------------------------------------------- drive-received loader

const STRICT_ISO_MS_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?(?:Z|[+-]\d{2}:\d{2})$/u

// Real delivery receipts use 6-digit fractional seconds + "+00:00" (e.g.
// "2026-12-18T08:56:40.529187+00:00"). Normalize to standard JS ISO-8601 (ms + Z)
// without relaxing isoTimestamp() in research-mainline-strategy.mjs.
export function normalizeReceiptTimestamp(value) {
  if (typeof value !== 'string' || !value.trim()) return null
  const ms = Date.parse(value)
  if (!Number.isFinite(ms)) return null
  return new Date(ms).toISOString()
}

export function isStrictIsoTimestamp(value) {
  return typeof value === 'string' && STRICT_ISO_MS_RE.test(value) && Number.isFinite(Date.parse(value))
}

function verifyRoundFileFromDir(root, roundRel, receipt, name) {
  const entries = (receipt.files ?? []).filter(f => f?.name === name)
  if (entries.length !== 1) {
    return { ok: false, error: `缺或重複 ${name}` }
  }
  const row = entries[0]
  const fileRel = `${roundRel}/${name}`
  let raw
  try { raw = readRegular(root, fileRel) } catch (error) {
    return { ok: false, error: `的 ${name} 無法讀取：${error.message}` }
  }
  if (!raw || raw.length !== row.bytes || sha(raw) !== row.sha256) {
    return { ok: false, error: `的 ${name} 大小或 SHA-256 與 receipt.json 不符` }
  }
  return {
    ok: true,
    raw,
    abs: contained(root, fileRel),
    ref: { path: fileRel, sha256: row.sha256, bytes: row.bytes },
  }
}

export function loadDriveRoundReview(receivedRoot, episode, revision) {
  if (!/^ep[1-9]\d*$/u.test(episode ?? '') || !Number.isSafeInteger(revision) || revision < 0) {
    return { ok: false, status: 'INVALID_IDENTITY', revision: revision ?? null, message: '集數或輪次無效' }
  }
  let root
  try { root = fs.realpathSync(receivedRoot) } catch {
    return { ok: false, status: 'RECEIPT_MISSING', revision, message: '收件目錄不存在' }
  }
  const roundRel = `${episode}/r${revision}`
  let receiptRaw
  try { receiptRaw = readRegular(root, `${roundRel}/receipt.json`) } catch {
    return { ok: false, status: 'RECEIPT_INVALID', revision, message: 'receipt.json 無法安全讀取' }
  }
  if (!receiptRaw) {
    return { ok: false, status: 'RECEIPT_MISSING', revision, message: 'receipt.json 不存在' }
  }
  let receipt
  try { receipt = JSON.parse(receiptRaw.toString('utf8')) } catch {
    return { ok: false, status: 'RECEIPT_INVALID', revision, message: 'receipt.json 不是合法 JSON' }
  }
  if (receipt?.episode !== episode || receipt?.revision !== revision || !Array.isArray(receipt?.files)) {
    return { ok: false, status: 'RECEIPT_INVALID', revision, message: 'receipt.json 身分不符' }
  }
  if (receipt.files.length === 0) {
    return { ok: false, status: 'RECEIPT_EMPTY', revision, receipt }
  }
  if (!receipt.files.some(f => f?.name === 'candidate-review.md')) {
    return { ok: false, status: 'REVIEW_NOT_PRESENT', revision, receipt }
  }
  const checked = verifyRoundFileFromDir(root, roundRel, receipt, 'candidate-review.md')
  if (!checked.ok) {
    return { ok: false, status: 'REVIEW_INVALID', revision, message: checked.error }
  }
  return {
    ok: true,
    status: 'OK',
    revision,
    review_abs: checked.abs,
    review_sha256: checked.ref.sha256,
    review_bytes: checked.ref.bytes,
    receipt,
  }
}

export function loadDriveRound(podcastDir, episode, requestedRevision = null) {
  const root = fs.realpathSync(podcastDir)
  const relBase = `data/drive-received/${episode}`
  const baseDir = contained(root, relBase)
  if (!fs.existsSync(baseDir) || !fs.statSync(baseDir).isDirectory()) {
    return {
      ok: false,
      status: 'NO_DRAFT_RECEIVED',
      code: 'NO_DRAFT_RECEIVED',
      message: `${episode.toUpperCase()} 尚未收到任何交稿輪次（${relBase} 不存在）`,
    }
  }
  const rounds = fs.readdirSync(baseDir, { withFileTypes: true })
    .flatMap(entry => {
      const m = /^r(0|[1-9]\d*)$/u.exec(entry.name)
      if (!m || entry.isSymbolicLink() || !entry.isDirectory()) return []
      return [{ name: entry.name, revision: Number(m[1]) }]
    })
    .sort((a, b) => b.revision - a.revision)
  if (!rounds.length) {
    return {
      ok: false,
      status: 'NO_DRAFT_RECEIVED',
      code: 'NO_DRAFT_RECEIVED',
      message: `${episode.toUpperCase()} 尚未收到任何交稿輪次（${relBase} 內沒有 r<K>）`,
    }
  }
  const latestRevision = rounds[0].revision
  // When requestedRevision is null (Friday formal issuance), strictly inspect
  // the highest-numbered round and never substitute an older round.
  // Backfill callers may explicitly request an earlier complete round rK.
  const target = requestedRevision === null
    ? rounds[0]
    : rounds.find(entry => entry.revision === requestedRevision)
  if (!target) {
    return {
      ok: false,
      status: 'ROUND_INCOMPLETE',
      code: 'ROUND_INCOMPLETE',
      revision: requestedRevision,
      latest_revision: latestRevision,
      message: `找不到指定輪次 r${requestedRevision}（最新為 r${latestRevision}）`,
    }
  }
  const roundLabel = requestedRevision === null ? `最新輪次 ${target.name}` : `指定輪次 ${target.name}`
  const fallbackNote = requestedRevision === null ? '，不用舊輪代替' : ''
  const roundRel = `${relBase}/${target.name}`
  const receiptRel = `${roundRel}/receipt.json`
  let receiptRaw
  try {
    receiptRaw = readRegular(root, receiptRel)
  } catch (error) {
    return {
      ok: false,
      status: 'ROUND_INCOMPLETE',
      code: 'ROUND_INCOMPLETE',
      revision: target.revision,
      latest_revision: latestRevision,
      message: `${roundLabel} 收據不安全或無法讀取${fallbackNote}：${error.message}`,
    }
  }
  if (!receiptRaw) {
    return {
      ok: false,
      status: 'ROUND_INCOMPLETE',
      code: 'ROUND_INCOMPLETE',
      revision: target.revision,
      latest_revision: latestRevision,
      message: `${roundLabel} 缺 receipt.json${fallbackNote}`,
    }
  }
  let receipt
  try { receipt = JSON.parse(receiptRaw.toString('utf8')) } catch {
    return {
      ok: false,
      status: 'ROUND_INCOMPLETE',
      code: 'ROUND_INCOMPLETE',
      revision: target.revision,
      latest_revision: latestRevision,
      message: `${roundLabel} receipt.json 不是合法 JSON${fallbackNote}`,
    }
  }
  if (receipt.episode !== episode || receipt.revision !== target.revision || receipt.complete !== true) {
    return {
      ok: false,
      status: 'ROUND_INCOMPLETE',
      code: 'ROUND_INCOMPLETE',
      revision: target.revision,
      latest_revision: latestRevision,
      message: `${roundLabel} 尚未收齊（complete=${receipt.complete}，已收 ${(receipt.files ?? []).length}/3 檔）${fallbackNote}`,
    }
  }
  const normalizedReceivedAt = normalizeReceiptTimestamp(receipt.at)
  if (!normalizedReceivedAt) {
    return {
      ok: false,
      status: 'ROUND_INCOMPLETE',
      code: 'ROUND_INCOMPLETE',
      revision: target.revision,
      latest_revision: latestRevision,
      message: `${roundLabel} receipt.json 缺有效收到時間 at`,
    }
  }
  const files = {}
  const refs = {}
  for (const name of ROUND_NAMES) {
    const checked = verifyRoundFileFromDir(root, roundRel, receipt, name)
    if (!checked.ok) {
      return {
        ok: false,
        status: 'ROUND_INCOMPLETE',
        code: 'ROUND_INCOMPLETE',
        revision: target.revision,
        latest_revision: latestRevision,
        message: `${roundLabel} ${checked.error}${fallbackNote}`,
      }
    }
    files[name] = checked.raw
    refs[name] = checked.ref
  }
  return {
    ok: true,
    revision: target.revision,
    latest_revision: latestRevision,
    round_name: target.name,
    round_rel: roundRel,
    received_at: normalizedReceivedAt,
    received_at_raw: receipt.at,
    receipt,
    receipt_ref: { path: receiptRel, sha256: sha(receiptRaw), bytes: receiptRaw.length },
    files,
    refs,
  }
}

export function loadLatestDriveRound(podcastDir, episode) {
  return loadDriveRound(podcastDir, episode, null)
}

// ---------------------------------------------------------------- ambush-data prep (JP-90)

function listRegularFilesRecursive(absDir, relBase) {
  const out = []
  if (!fs.existsSync(absDir) || !fs.statSync(absDir).isDirectory()) return out
  const entries = fs.readdirSync(absDir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))
  for (const entry of entries) {
    // Minor 9: Pin verified raw close originals inside .raw-run/; skip other dotfiles.
    if (entry.name.startsWith('.') && !(entry.isDirectory() && entry.name === '.raw-run')) continue
    if (entry.isSymbolicLink()) continue
    const abs = path.join(absDir, entry.name)
    const rel = `${relBase}/${entry.name}`
    if (entry.isDirectory()) {
      out.push(...listRegularFilesRecursive(abs, rel))
    } else if (entry.isFile()) {
      const raw = fs.readFileSync(abs)
      out.push({ path: rel, sha256: sha(raw), bytes: raw.length })
    }
  }
  return out
}

const DEFAULT_DRIVE_FEED_RUNS_SUBPATH = '.local/state/jcv-podcast/drive-feed/runs'
const UPLOAD_DIR_RE = /^drive-api-upload(?:-\d{8}T\d{6}\d*Z)?(?:-retry)?$/u
const AMBUSH_VERSION_LABELS = { 'feed-1': '第一版', 'feed-1-refetch': '補抓版', 'feed-2': '晚上版', self_built: '正式機自己重產的' }
const AMBUSH_KIND_RANK = { 'feed-2': 3, 'feed-1-refetch': 2, 'feed-1': 1 }

function resolveDriveFeedRunsDir(env = process.env) {
  if (typeof env?.PODCAST_DRIVE_FEED_RUNS === 'string' && env.PODCAST_DRIVE_FEED_RUNS.trim()) {
    return path.resolve(env.PODCAST_DRIVE_FEED_RUNS.trim())
  }
  const home = (typeof env?.HOME === 'string' && env.HOME.trim()) ? env.HOME.trim() : os.homedir()
  return path.join(home, DEFAULT_DRIVE_FEED_RUNS_SUBPATH)
}

function parseAmbushRunDirName(name, airDate) {
  const prefix = `${airDate}-ambush-feed-`
  if (!name.startsWith(prefix)) return null
  const tail = name.slice(prefix.length)
  let m = /^1(?:-(?<stamp>\d{8}T\d{6}\d*Z))?$/u.exec(tail)
  if (m) return { kind: 'feed-1', parentFeed1Name: null, stamp: m.groups?.stamp ?? '' }
  m = /^1(?:-(?<baseStamp>\d{8}T\d{6}\d*Z))?-refetch(?:-(?<stamp>\d{8}T\d{6}\d*Z))?$/u.exec(tail)
  if (m) {
    const parentFeed1Name = m.groups?.baseStamp ? `${prefix}1-${m.groups.baseStamp}` : `${prefix}1`
    return { kind: 'feed-1-refetch', parentFeed1Name, stamp: m.groups?.stamp ?? '' }
  }
  m = /^2(?:-(?<stamp>\d{8}T\d{6}\d*Z))?$/u.exec(tail)
  if (m) return { kind: 'feed-2', parentFeed1Name: null, stamp: m.groups?.stamp ?? '' }
  return null
}

function hasDoneUploadReceipt(runDirAbs) {
  let entries
  try { entries = fs.readdirSync(runDirAbs, { withFileTypes: true }) } catch { return false }
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.isSymbolicLink() || !UPLOAD_DIR_RE.test(entry.name)) continue
    const receiptAbs = path.join(runDirAbs, entry.name, 'upload-receipt.json')
    try {
      if (!fs.existsSync(receiptAbs) || fs.lstatSync(receiptAbs).isSymbolicLink() || !fs.statSync(receiptAbs).isFile()) continue
      const parsed = JSON.parse(fs.readFileSync(receiptAbs, 'utf8'))
      if (parsed && typeof parsed === 'object' && parsed.status === 'DONE') return true
    } catch { /* ignore unreadable receipt */ }
  }
  return false
}

export function discoverDeliveredAmbushRuns(runsDir, airDate, closeDate) {
  let entries
  try { entries = fs.readdirSync(runsDir, { withFileTypes: true }) } catch { return [] }
  const feed1RawDirs = new Map()
  const candidates = []
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.isSymbolicLink()) continue
    const parsedName = parseAmbushRunDirName(entry.name, airDate)
    if (!parsedName) continue
    const dirAbs = path.join(runsDir, entry.name)
    if (parsedName.kind === 'feed-1') {
      const rawDir = path.join(dirAbs, '.raw-run')
      if (fs.existsSync(rawDir) && fs.statSync(rawDir).isDirectory()) feed1RawDirs.set(entry.name, rawDir)
    }
    if (!hasDoneUploadReceipt(dirAbs)) continue
    const manifestPath = path.join(dirAbs, '6-選股料-0-資料說明.json')
    let manifestRaw
    let manifest
    try {
      if (!fs.existsSync(manifestPath) || fs.lstatSync(manifestPath).isSymbolicLink() || !fs.statSync(manifestPath).isFile()) continue
      manifestRaw = fs.readFileSync(manifestPath)
      manifest = JSON.parse(manifestRaw.toString('utf8').replace(/^\uFEFF/u, ''))
    } catch { continue }
    if (!manifest || manifest.schema !== 'ambush-data/v1' || manifest.last_close_date !== closeDate) continue
    const parsedMs = typeof manifest.generated_at === 'string' ? Date.parse(manifest.generated_at) : Number.NaN
    candidates.push({
      dirName: entry.name,
      dirAbs,
      ...parsedName,
      manifest,
      manifestSha256: sha(manifestRaw),
      generatedAtMs: Number.isFinite(parsedMs) ? parsedMs : Number.NEGATIVE_INFINITY,
      rawRunFallbackDirs: [],
    })
  }
  for (const cand of candidates) {
    if (cand.kind !== 'feed-1-refetch') continue
    const ordered = []
    if (cand.parentFeed1Name && feed1RawDirs.has(cand.parentFeed1Name)) ordered.push(feed1RawDirs.get(cand.parentFeed1Name))
    for (const [name, rawDir] of [...feed1RawDirs.entries()].sort((a, b) => b[0].localeCompare(a[0]))) {
      if (name !== cand.parentFeed1Name) ordered.push(rawDir)
    }
    cand.rawRunFallbackDirs = ordered
  }
  return candidates.sort((a, b) =>
    (b.generatedAtMs - a.generatedAtMs)
    || ((AMBUSH_KIND_RANK[b.kind] ?? 0) - (AMBUSH_KIND_RANK[a.kind] ?? 0))
    || b.stamp.localeCompare(a.stamp)
    || b.dirName.localeCompare(a.dirName))
}

function formatAmbushSourceInfo(kind, manifest, manifestSha256, { checkedCount = null, runName = null } = {}) {
  const versionLabel = AMBUSH_VERSION_LABELS[kind] ?? '正式機自己重產的'
  const sha12 = String(manifestSha256 ?? '').slice(0, 12)
  const generatedAt = typeof manifest?.generated_at === 'string' ? manifest.generated_at : null
  const generatedMs = generatedAt ? Date.parse(generatedAt) : Number.NaN
  const generatedHm = (kind !== 'self_built' && Number.isFinite(generatedMs)) ? taipeiParts(new Date(generatedMs)).hm : null
  let label = kind === 'self_built'
    ? `正式機自己重產的，說明檔 ${sha12}`
    : (generatedHm ? `${versionLabel}（${generatedHm}），說明檔 ${sha12}` : `${versionLabel}，說明檔 ${sha12}`)
  if (checkedCount != null) label += `（跟發出去的 ${checkedCount} 份都對過）`
  return {
    kind,
    version_label: versionLabel,
    generated_at: generatedAt,
    generated_hm: generatedHm,
    manifest_sha256: manifestSha256 ?? null,
    manifest_sha12: sha12,
    checked_count: checkedCount,
    run_name: runName,
    label,
  }
}

export function verifyAmbushDataManifest(dataAbs, dataRel, options = {}) {
  const rawRunFallbackDirs = Array.isArray(options?.rawRunFallbackDirs) ? options.rawRunFallbackDirs : []
  const manifestPath = path.join(dataAbs, '6-選股料-0-資料說明.json')
  if (!fs.existsSync(manifestPath) || fs.lstatSync(manifestPath).isSymbolicLink() || !fs.statSync(manifestPath).isFile()) {
    return { ok: false, files: [], missing: ['6-選股料-0-資料說明.json'], failed_financials: [], financials_complete: false, reason: '缺少 6-選股料-0-資料說明.json' }
  }
  let manifestRaw
  let manifest
  try {
    manifestRaw = fs.readFileSync(manifestPath)
    manifest = JSON.parse(manifestRaw.toString('utf8').replace(/^\uFEFF/u, ''))
  } catch (error) {
    return { ok: false, files: [], missing: ['6-選股料-0-資料說明.json'], failed_financials: [], financials_complete: false, reason: `資料說明檔 JSON 無效：${error.message}` }
  }
  const manifestSha256 = sha(manifestRaw)
  if (!manifest || manifest.schema !== 'ambush-data/v1' || !manifest.files || typeof manifest.files !== 'object') {
    return { ok: false, files: [], missing: ['6-選股料-0-資料說明.json'], failed_financials: [], financials_complete: false, reason: '資料說明檔 schema 不是 ambush-data/v1 或缺 files' }
  }
  const missing = []
  for (const key of REQUIRED_DATA_KEYS) {
    const entry = manifest.files[key]
    if (!entry?.name || typeof entry.sha256 !== 'string') {
      missing.push(key)
      continue
    }
    if (path.basename(entry.name) !== entry.name) {
      return { ok: false, files: [], missing: [entry.name], failed_financials: [], financials_complete: false, reason: `資料說明檔檔名不合法：${entry.name}` }
    }
    const fileAbs = path.join(dataAbs, entry.name)
    if (!fs.existsSync(fileAbs) || fs.lstatSync(fileAbs).isSymbolicLink() || !fs.statSync(fileAbs).isFile()) {
      missing.push(entry.name)
      continue
    }
    const actualSha = sha(fs.readFileSync(fileAbs))
    if (actualSha !== entry.sha256.toLowerCase()) {
      return { ok: false, files: [], missing: [], failed_financials: [], financials_complete: false, reason: `${entry.name} SHA-256 不符（實際 ${actualSha.slice(0, 12)}，說明 ${entry.sha256.slice(0, 12)}）` }
    }
  }
  if (missing.length) {
    return { ok: false, files: [], missing, failed_financials: [], financials_complete: false, reason: `缺少必要選股料檔案：${missing.join('、')}` }
  }
  // Optional news file: if present on disk, its SHA must match manifest.
  const newsEntry = manifest.files.news
  if (newsEntry?.name && typeof newsEntry.sha256 === 'string' && path.basename(newsEntry.name) === newsEntry.name) {
    const newsAbs = path.join(dataAbs, newsEntry.name)
    if (fs.existsSync(newsAbs)) {
      if (fs.lstatSync(newsAbs).isSymbolicLink() || !fs.statSync(newsAbs).isFile()) {
        return { ok: false, files: [], missing: [], failed_financials: [], financials_complete: false, reason: `${newsEntry.name} 不是安全一般檔案` }
      }
      const actualSha = sha(fs.readFileSync(newsAbs))
      if (actualSha !== newsEntry.sha256.toLowerCase()) {
        return { ok: false, files: [], missing: [], failed_financials: [], financials_complete: false, reason: `${newsEntry.name} SHA-256 不符` }
      }
    }
  }
  // Minor 9: Verify close-price raw originals referenced by manifest.sources exist in .raw-run/ and match SHA-256.
  const supplementedRaw = []
  const sources = Array.isArray(manifest.sources) ? manifest.sources : []
  for (const src of sources) {
    const label = String(src?.['欄位'] ?? '')
    const rawName = src?.['原始檔']
    const expectedSha = src?.sha256
    if ((label.startsWith('上市收盤') || label.startsWith('上櫃收盤')) && src?.['狀態'] !== 'failed' && rawName && typeof expectedSha === 'string') {
      if (path.basename(String(rawName)) !== String(rawName)) {
        return { ok: false, files: [], missing: [], failed_financials: [], financials_complete: false, reason: `收盤原檔名稱不合法：${rawName}` }
      }
      const wantSha = expectedSha.toLowerCase()
      const rawAbs = path.join(dataAbs, '.raw-run', String(rawName))
      if (fs.existsSync(rawAbs) && !fs.lstatSync(rawAbs).isSymbolicLink() && fs.statSync(rawAbs).isFile()) {
        const actualSha = sha(fs.readFileSync(rawAbs))
        if (actualSha !== wantSha) {
          return { ok: false, files: [], missing: [], failed_financials: [], financials_complete: false, reason: `收盤原檔 .raw-run/${rawName} SHA-256 不符` }
        }
        continue
      }
      let matched = null
      let sawMismatch = false
      for (const fbDir of rawRunFallbackDirs) {
        const fbAbs = path.join(fbDir, String(rawName))
        if (!fs.existsSync(fbAbs) || fs.lstatSync(fbAbs).isSymbolicLink() || !fs.statSync(fbAbs).isFile()) continue
        const fbRaw = fs.readFileSync(fbAbs)
        const actualSha = sha(fbRaw)
        if (actualSha === wantSha) {
          matched = { name: String(rawName), srcAbs: fbAbs, sha256: actualSha, bytes: fbRaw.length }
          break
        }
        sawMismatch = true
      }
      if (matched) {
        supplementedRaw.push(matched)
        continue
      }
      if (sawMismatch) {
        return { ok: false, files: [], missing: [], failed_financials: [], financials_complete: false, reason: `收盤原檔 .raw-run/${rawName} SHA-256 不符` }
      }
      return { ok: false, files: [], missing: [`.raw-run/${rawName}`], failed_financials: [], financials_complete: false, reason: `缺少收盤原檔：.raw-run/${rawName}` }
    }
  }
  // Major 2: Failed quarterly income or monthly revenue means financials are NOT complete.
  const failedFinancials = sources.filter(src => src?.['狀態'] === 'failed' && /季損益|月營收/u.test(String(src?.['欄位'] ?? '')))
  const files = listRegularFilesRecursive(dataAbs, dataRel)
  return {
    ok: true,
    files,
    manifest,
    manifest_sha256: manifestSha256,
    supplemented_raw: supplementedRaw,
    missing: [],
    failed_financials: failedFinancials,
    financials_complete: failedFinancials.length === 0,
    reason: null,
  }
}

function isAmbushDataDatePinned(root, closeDate) {
  const prefix = `${AMBUSH_DATA_DIR_REL}/${closeDate}/`
  const indexRaw = readRegular(root, CANONICAL_RESEARCH_MAINLINE_INDEX)
  if (!indexRaw) return null
  let index
  try { index = JSON.parse(indexRaw.toString('utf8')) } catch { return null }
  const refs = [
    ...(Array.isArray(index.entries) ? index.entries.map(e => e?.issuance_ref) : []),
    ...(Array.isArray(index.owner_corrections) ? index.owner_corrections.map(c => c?.issuance_ref) : []),
  ].filter(r => r?.path)
  for (const ref of refs) {
    try {
      const raw = readRegular(root, ref.path)
      if (!raw) continue
      const iss = JSON.parse(raw.toString('utf8'))
      if ((iss?.source_refs ?? []).some(s => s?.role === 'AMBUSH_DATA' && String(s.path ?? '').startsWith(prefix))) {
        return ref.path
      }
    } catch { /* ignore unreadable unrelated files */ }
  }
  return null
}

function cleanupStaleReplacingDirs(parentAbs, closeDate) {
  if (!fs.existsSync(parentAbs)) return
  const pattern = new RegExp(`^\\.replacing-${closeDate}-\\d+-\\d+$`, 'u')
  const staleBefore = Date.now() - 60 * 60 * 1000
  for (const name of fs.readdirSync(parentAbs)) {
    if (!pattern.test(name)) continue
    const staleAbs = path.join(parentAbs, name)
    try {
      const st = fs.lstatSync(staleAbs)
      if (!st.isSymbolicLink() && st.isDirectory() && st.mtimeMs < staleBefore) {
        fs.rmSync(staleAbs, { recursive: true, force: true })
      }
    } catch { /* ignore cleanup race */ }
  }
}

function safeSwapAmbushDir(root, parentAbs, closeDate, tmpAbs, dataAbs) {
  let backupAbs = null
  if (fs.existsSync(dataAbs)) {
    backupAbs = contained(root, `${AMBUSH_DATA_DIR_REL}/.replacing-${closeDate}-${process.pid}-${Date.now()}`)
    fs.renameSync(dataAbs, backupAbs)
  }
  try {
    fs.renameSync(tmpAbs, dataAbs)
  } catch (swapError) {
    if (backupAbs && fs.existsSync(backupAbs) && !fs.existsSync(dataAbs)) {
      fs.renameSync(backupAbs, dataAbs)
    }
    throw swapError
  }
  if (backupAbs && fs.existsSync(backupAbs)) {
    fs.rmSync(backupAbs, { recursive: true, force: true })
  }
  cleanupStaleReplacingDirs(parentAbs, closeDate)
}

function ambushCopyPlan(sourceAbs, checkedManifest) {
  const byRel = new Map()
  const add = (rel, srcAbs) => {
    if (byRel.has(rel)) return
    if (fs.existsSync(srcAbs) && !fs.lstatSync(srcAbs).isSymbolicLink() && fs.statSync(srcAbs).isFile()) {
      byRel.set(rel, srcAbs)
    }
  }
  add('6-選股料-0-資料說明.json', path.join(sourceAbs, '6-選股料-0-資料說明.json'))
  add('6-選股料-0-先看說明.md', path.join(sourceAbs, '6-選股料-0-先看說明.md'))
  for (const meta of Object.values(checkedManifest.manifest.files ?? {})) {
    if (meta?.name && path.basename(String(meta.name)) === String(meta.name)) {
      add(String(meta.name), path.join(sourceAbs, String(meta.name)))
    }
  }
  const rawDirAbs = path.join(sourceAbs, '.raw-run')
  if (fs.existsSync(rawDirAbs) && fs.statSync(rawDirAbs).isDirectory()) {
    for (const entry of fs.readdirSync(rawDirAbs, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      if (entry.isFile() && !entry.isSymbolicLink()) add(`.raw-run/${entry.name}`, path.join(rawDirAbs, entry.name))
    }
  }
  for (const item of checkedManifest.supplemented_raw ?? []) {
    add(`.raw-run/${item.name}`, item.srcAbs)
  }
  return [...byRel.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([rel, srcAbs]) => ({ rel, srcAbs }))
}

function previewAmbushFiles(plan, dataRel) {
  return plan.map(({ rel, srcAbs }) => {
    const raw = fs.readFileSync(srcAbs)
    return { path: `${dataRel}/${rel}`, sha256: sha(raw), bytes: raw.length }
  })
}

function ambushSourceSidecarAbs(root, episode, closeDate) {
  return contained(root, `${WRITER_PICKS_ROOT}/${episode}/ambush-data-source-${closeDate}.json`)
}

function recordAmbushDataSource(root, episode, closeDate, dataSource) {
  if (!episode || !closeDate || !dataSource?.manifest_sha256) return
  try {
    const file = ambushSourceSidecarAbs(root, episode, closeDate)
    const prev = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {}
    const bySha = (prev?.by_manifest_sha && typeof prev.by_manifest_sha === 'object') ? { ...prev.by_manifest_sha } : {}
    bySha[dataSource.manifest_sha256] = {
      kind: dataSource.kind,
      run_name: dataSource.run_name ?? null,
      generated_at: dataSource.generated_at ?? null,
      manifest_sha256: dataSource.manifest_sha256,
    }
    atomicWrite(file, jsonBytes({ close_date: closeDate, latest_sha256: dataSource.manifest_sha256, by_manifest_sha: bySha }))
  } catch { /* best-effort attribution record */ }
}

function lookupAmbushDataSource(root, episode, closeDate, manifest, manifestSha256) {
  if (!episode || !closeDate || !manifestSha256) return null
  try {
    const file = ambushSourceSidecarAbs(root, episode, closeDate)
    if (!fs.existsSync(file)) return null
    const data = JSON.parse(fs.readFileSync(file, 'utf8'))
    const entry = data?.by_manifest_sha?.[manifestSha256]
    if (!entry?.kind) return null
    return formatAmbushSourceInfo(entry.kind, manifest ?? { generated_at: entry.generated_at }, manifestSha256, { runName: entry.run_name ?? null })
  } catch { return null }
}

function installDeliveredAmbushRun({ root, episode, closeDate, candidate, checkedManifest, dataRel, dataAbs, parentAbs, readyAbs, plan }) {
  const existingCheck = fs.existsSync(dataAbs) ? verifyAmbushDataManifest(dataAbs, dataRel) : null
  if (existingCheck?.ok && existingCheck.manifest_sha256 === checkedManifest.manifest_sha256) {
    const sameFiles = plan.every(({ rel, srcAbs }) => {
      const dstAbs = path.join(dataAbs, rel)
      return fs.existsSync(dstAbs) && sha(fs.readFileSync(dstAbs)) === sha(fs.readFileSync(srcAbs))
    })
    if (sameFiles) {
      cleanupStaleReplacingDirs(parentAbs, closeDate)
      return {
        ok: true, dir_rel: dataRel, dir_abs: dataAbs, files: existingCheck.files, reused: true,
        financials_degraded: !existingCheck.financials_complete, failed_financials: existingCheck.failed_financials,
        manifest: existingCheck.manifest, manifest_sha256: existingCheck.manifest_sha256,
      }
    }
  }
  const pinnedBy = isAmbushDataDatePinned(root, closeDate)
  if (pinnedBy) {
    return { ok: false, status: 'DATA_UNAVAILABLE', code: 'DATA_UNAVAILABLE', message: `料抓不到、沒核對（${dataRel}/ 已被既有發行檔 ${pinnedBy} 釘住，禁止重產或覆寫；請人工還原原檔）` }
  }
  const tmpAbs = contained(root, `${AMBUSH_DATA_DIR_REL}/.building-${closeDate}-${process.pid}`)
  fs.mkdirSync(parentAbs, { recursive: true })
  if (fs.existsSync(tmpAbs)) fs.rmSync(tmpAbs, { recursive: true, force: true })
  fs.mkdirSync(tmpAbs, { recursive: true })
  try {
    for (const { rel, srcAbs } of plan) {
      const dstAbs = path.join(tmpAbs, rel)
      fs.mkdirSync(path.dirname(dstAbs), { recursive: true })
      fs.copyFileSync(srcAbs, dstAbs)
    }
    const stagedCheck = verifyAmbushDataManifest(tmpAbs, dataRel)
    if (!stagedCheck.ok) {
      return { ok: false, status: 'DATA_UNAVAILABLE', code: 'DATA_UNAVAILABLE', message: `料抓不到、沒核對（複製發出去的選股料 ${candidate.dirName} 後未通過說明檔檢查：${stagedCheck.reason}）` }
    }
    const pinnedAfter = isAmbushDataDatePinned(root, closeDate)
    if (pinnedAfter) {
      return { ok: false, status: 'DATA_UNAVAILABLE', code: 'DATA_UNAVAILABLE', message: `料抓不到、沒核對（${dataRel}/ 已被既有發行檔 ${pinnedAfter} 釘住，禁止重產或覆寫；已捨棄暫存檔）` }
    }
    safeSwapAmbushDir(root, parentAbs, closeDate, tmpAbs, dataAbs)
    if (stagedCheck.financials_complete) {
      atomicWrite(readyAbs, jsonBytes({ close_date: closeDate, built_at: new Date().toISOString(), files: stagedCheck.files, issued_run: candidate.dirName, financials_complete: true }))
    } else if (fs.existsSync(readyAbs)) {
      fs.rmSync(readyAbs, { force: true })
    }
    return {
      ok: true, dir_rel: dataRel, dir_abs: dataAbs, files: stagedCheck.files, reused: false,
      financials_degraded: !stagedCheck.financials_complete, failed_financials: stagedCheck.failed_financials,
      manifest: stagedCheck.manifest, manifest_sha256: stagedCheck.manifest_sha256,
    }
  } finally {
    if (fs.existsSync(tmpAbs)) {
      try { fs.rmSync(tmpAbs, { recursive: true, force: true }) } catch { /* best-effort cleanup */ }
    }
  }
}

export function ensureAmbushData({
  podcastDir,
  episode,
  selectionDate = null,
  closeDate,
  calendarAbs = null,
  dataBuilderPath = null,
  nodeBin = process.execPath,
  env = process.env,
}) {
  const root = fs.realpathSync(podcastDir)
  const parentAbs = contained(root, AMBUSH_DATA_DIR_REL)
  const dataRel = `${AMBUSH_DATA_DIR_REL}/${closeDate}`
  const dataAbs = contained(root, dataRel)
  const readyRel = `${WRITER_PICKS_ROOT}/${episode}/ambush-data-ready-${closeDate}.json`
  const readyAbs = contained(root, readyRel)

  // Minor 4: Clean up abandoned .building-YYYY-MM-DD-<pid> dirs older than 1 hour.
  if (fs.existsSync(parentAbs)) {
    const staleBefore = Date.now() - 60 * 60 * 1000
    for (const name of fs.readdirSync(parentAbs)) {
      if (!/^\.building-\d{4}-\d{2}-\d{2}-\d+$/u.test(name)) continue
      const staleAbs = path.join(parentAbs, name)
      try {
        const st = fs.lstatSync(staleAbs)
        if (!st.isSymbolicLink() && st.isDirectory() && st.mtimeMs < staleBefore) {
          fs.rmSync(staleAbs, { recursive: true, force: true })
        }
      } catch { /* ignore cleanup race */ }
    }
  }

  // m1 + Major 2 + Review 4 N3: Reuse existing folder ONLY when manifest SHA-256 passes AND financials are complete.
  // Also clean up stale .replacing-<closeDate>-* dirs (>1h) only once the live folder is verified intact.
  const pinnedBy = isAmbushDataDatePinned(root, closeDate)
  if (fs.existsSync(dataAbs)) {
    const checked = verifyAmbushDataManifest(dataAbs, dataRel)
    if (checked.ok) {
      cleanupStaleReplacingDirs(parentAbs, closeDate)
    }
    if (checked.ok && (checked.financials_complete || pinnedBy)) {
      if (checked.financials_complete && !fs.existsSync(readyAbs)) {
        atomicWrite(readyAbs, jsonBytes({ close_date: closeDate, built_at: new Date().toISOString(), files: checked.files, reused_existing: true, financials_complete: true }))
      }
      return {
        ok: true, dir_rel: dataRel, dir_abs: dataAbs, files: checked.files, reused: true,
        financials_degraded: !checked.financials_complete, failed_financials: checked.failed_financials,
        manifest: checked.manifest, manifest_sha256: checked.manifest_sha256,
      }
    }
  }

  // M3: Never regenerate or overwrite an ambush-data date already pinned by an issuance.
  if (pinnedBy) {
    return {
      ok: false,
      status: 'DATA_UNAVAILABLE',
      code: 'DATA_UNAVAILABLE',
      message: `料抓不到、沒核對（${dataRel}/ 已被既有發行檔 ${pinnedBy} 釘住，禁止重產或覆寫；請人工還原原檔）`,
    }
  }

  const builderInput = dataBuilderPath ?? env.PODCAST_AMBUSH_DATA_BUILDER ?? DEFAULT_AMBUSH_DATA_BUILDER_REL
  let builderAbs
  try {
    builderAbs = path.isAbsolute(builderInput) ? builderInput : contained(root, builderInput)
  } catch (error) {
    return {
      ok: false,
      status: 'DATA_UNAVAILABLE',
      code: 'DATA_UNAVAILABLE',
      message: `料抓不到、沒核對（資料產生程式路徑無效：${error.message}）`,
    }
  }
  if (!fs.existsSync(builderAbs) || !fs.statSync(builderAbs).isFile()) {
    return {
      ok: false,
      status: 'DATA_UNAVAILABLE',
      code: 'DATA_UNAVAILABLE',
      message: `料抓不到、沒核對（找不到選股料產生程式 ${builderInput}，這不是寫稿端寫錯）`,
    }
  }

  const airDate = selectionDate ?? closeDate
  const cacheDirAbs = contained(root, `${WRITER_PICKS_ROOT}/ambush-cache`)
  const tmpRel = `${AMBUSH_DATA_DIR_REL}/.building-${closeDate}-${process.pid}`
  const tmpAbs = contained(root, tmpRel)
  fs.mkdirSync(parentAbs, { recursive: true })
  fs.mkdirSync(cacheDirAbs, { recursive: true })
  if (fs.existsSync(tmpAbs)) fs.rmSync(tmpAbs, { recursive: true, force: true })
  fs.mkdirSync(tmpAbs, { recursive: true })

  try {
    const builderArgs = [
      builderAbs,
      '--air-date', airDate,
      '--out', tmpAbs,
      '--episode', episode.toUpperCase(),
      '--cache-dir', cacheDirAbs,
      '--deadline-seconds', '300',
      ...(calendarAbs ? ['--holidays', calendarAbs] : []),
    ]
    const run = spawnSync(nodeBin, builderArgs, {
      cwd: root,
      encoding: 'utf8',
      maxBuffer: 16 * 1024 * 1024,
      timeout: 8 * 60_000,
      env: { ...env, NODE_USE_ENV_PROXY: '1' },
    })
    if (run.error || run.signal || run.status !== 0) {
      const detail = (run.error?.message ?? run.stderr ?? run.stdout ?? '').trim().slice(0, 400)
      return {
        ok: false,
        status: 'DATA_UNAVAILABLE',
        code: 'DATA_UNAVAILABLE',
        message: `料抓不到、沒核對（build-ambush-data 失敗，exit=${run.status ?? run.signal ?? 'error'}：${detail || '無輸出'}；這不是寫稿端寫錯）`,
      }
    }
    const builtCheck = verifyAmbushDataManifest(tmpAbs, dataRel)
    if (!builtCheck.ok) {
      return {
        ok: false,
        status: 'DATA_UNAVAILABLE',
        code: 'DATA_UNAVAILABLE',
        message: `料抓不到、沒核對（${dataRel} 產生後未通過說明檔雜湊檢查：${builtCheck.reason}；這不是寫稿端寫錯）`,
      }
    }

    // Minor 4: Re-check pinning right before swapping temp dir into place.
    const pinnedAfter = isAmbushDataDatePinned(root, closeDate)
    if (pinnedAfter) {
      return {
        ok: false,
        status: 'DATA_UNAVAILABLE',
        code: 'DATA_UNAVAILABLE',
        message: `料抓不到、沒核對（${dataRel}/ 已被既有發行檔 ${pinnedAfter} 釘住，禁止重產或覆寫；已捨棄暫存檔）`,
      }
    }

    // Safe swap: rename existing unpinned dir aside first, restore if swap fails, delete after success.
    safeSwapAmbushDir(root, parentAbs, closeDate, tmpAbs, dataAbs)

    if (builtCheck.financials_complete) {
      atomicWrite(readyAbs, jsonBytes({ close_date: closeDate, built_at: new Date().toISOString(), files: builtCheck.files, financials_complete: true }))
    } else if (fs.existsSync(readyAbs)) {
      fs.rmSync(readyAbs, { force: true })
    }
    return {
      ok: true,
      dir_rel: dataRel,
      dir_abs: dataAbs,
      files: builtCheck.files,
      reused: false,
      financials_degraded: !builtCheck.financials_complete,
      failed_financials: builtCheck.failed_financials,
      manifest: builtCheck.manifest,
      manifest_sha256: builtCheck.manifest_sha256,
    }
  } finally {
    if (fs.existsSync(tmpAbs)) {
      try { fs.rmSync(tmpAbs, { recursive: true, force: true }) } catch { /* best-effort cleanup */ }
    }
  }
}

// ---------------------------------------------------------------- python checker (JP-90)

function normalizeMarket(raw) {
  const v = String(raw ?? '').trim()
  if (v === '上市' || v === 'TWSE') return 'TWSE'
  if (v === '上櫃' || v === 'TPEx') return 'TPEx'
  return v
}

function normalizeDeepDived(raw) {
  if (typeof raw === 'boolean') return raw
  const v = String(raw ?? '').trim()
  return ['是', '有', '✓', '✔', 'V', 'v', 'true', 'YES', 'Yes', 'yes'].includes(v)
}

function normalizePriceLane(raw) {
  const v = String(raw ?? '').trim()
  if (v === '反轉' || v === 'REVERSAL') return 'REVERSAL'
  if (v === '安靜' || v === 'QUIET') return 'QUIET'
  return v
}

function parseOptionalNumber(raw) {
  if (raw == null) return null
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null
  const text = String(raw).trim().replace(/[,，\s%％]/gu, '').replace(/[−－]/gu, '-').replace(/＋/gu, '+')
  if (!text) return null
  const num = Number(text)
  return Number.isFinite(num) ? num : null
}

function parseRequiredNumber(raw, field) {
  const num = parseOptionalNumber(raw)
  if (num === null) {
    throw new Error(`Python checker record.${field} 必須是有限數字，實際為「${raw ?? ''}」`)
  }
  return num
}

export function mapCheckerRecordToParsed(record) {
  if (!record || typeof record !== 'object') {
    throw new Error('Python checker 回傳缺少 record 物件')
  }
  const result = String(record.result ?? '').trim()
  const decision = result === '選股' ? 'STOCK' : result === '空手' ? 'CASH' : null
  if (!decision) {
    throw new Error(`Python checker record.result 必須是「選股」或「空手」，實際為「${result}」`)
  }
  const ownerOkAt = record.owner_ok_at == null ? null : String(record.owner_ok_at).trim()
  const ownerApproved = Boolean(ownerOkAt && ownerOkAt !== '還沒')
  const candidatePool = (Array.isArray(record.pool) ? record.pool : []).map(row => ({
    stock_id: String(row.code ?? '').trim(),
    name: String(row.name ?? '').trim(),
    market: normalizeMarket(row.market),
    discovery_source: String(row.route ?? '').trim(),
    deep_dived: normalizeDeepDived(row.fully_researched),
    prior_week_return_pct: parseOptionalNumber(row.week_change_pct),
    decision_reason: String(row.reason ?? '').trim(),
  }))
  const picks = (Array.isArray(record.picks) ? record.picks : []).map((pick, idx) => ({
    section: `入選 ${idx + 1}`,
    stock_id: String(pick.code ?? '').trim(),
    name: String(pick.name ?? '').trim(),
    market: normalizeMarket(pick.market),
    prior_close_date: String(pick.prev_close_date ?? '').trim(),
    prior_close: parseRequiredNumber(pick.prev_close, `picks[${idx}].prev_close`),
    current_close_date: String(pick.last_close_date ?? '').trim(),
    current_close: parseRequiredNumber(pick.last_close, `picks[${idx}].last_close`),
    prior_week_return_pct: parseRequiredNumber(pick.week_change_pct, `picks[${idx}].week_change_pct`),
    price_lane: normalizePriceLane(pick.price_lane),
    price_lane_label: String(pick.price_lane ?? '').trim(),
    selection_reason: String(pick.reason ?? '').trim(),
    current_period_metrics: String(pick.latest_quarter ?? '').trim(),
    prior_period_metrics: String(pick.same_quarter_last_year ?? '').trim(),
    next_week_catalyst: String(pick.catalyst ?? '').trim(),
    catalyst_date: String(pick.catalyst_date ?? '').trim(),
    catalyst_source_url: String(pick.catalyst_url ?? '').trim(),
    peer_comparison: String(pick.peer_comparison ?? '').trim(),
    invalidation: String(pick.invalidation ?? '').trim(),
  }))
  return {
    decision,
    picker_channel: String(record.picked_by ?? '').trim(),
    picker_model: String(record.model ?? '').trim(),
    owner_approved: ownerApproved,
    owner_approved_at: ownerApproved ? ownerOkAt : '還沒',
    cash_reason: String(record.cash_reason ?? '').trim(),
    candidate_pool: candidatePool,
    picks,
  }
}

export function validatePickerIdentity(pickedBy, model) {
  const who = String(pickedBy ?? '').trim()
  const mod = String(model ?? '').trim()
  if (RESEARCH_MAINLINE_V4_PICKER_CHANNELS.includes(who) && Boolean(mod)) return null
  const rawGot = !who && !mod ? '（空白）' : !mod ? who : `${who}，${mod}`
  return {
    code: 'FORMAT',
    field: '誰選的',
    got: rawGot,
    expected: '寫稿對話，模型名 或 排程任務，模型名',
    written: rawGot,
    official: '寫稿對話，模型名 或 排程任務，模型名',
    message: '欄位「誰選的」必須填「寫稿對話」或「排程任務」並附上模型名（例如：寫稿對話，claude-sonnet）',
  }
}

function normalizeAmbushError(err) {
  const code = String(err?.code ?? 'FORMAT')
  const field = String(err?.field ?? '未知欄位')
  const got = String(err?.got ?? err?.written ?? '—')
  const expected = String(err?.expected ?? err?.official ?? '—')
  return {
    code,
    field,
    got,
    expected,
    written: got,
    official: expected,
    message: err?.message ?? `${code}｜${field}：寫了「${got}」，應該「${expected}」`,
  }
}

export function normalizeAmbushFieldKey(field) {
  let key = String(field ?? '').trim()
  key = key.replace(/^偷偷埋伏\./u, '')
  key = key.replace(/^入選\s+(\d+)\./u, '入選$1.')
  return key
}

function ambushIssuePriority(err) {
  const got = String(err?.got ?? err?.written ?? '')
  if (/^(?:缺欄|缺段|沒有表格)/u.test(got)) return 3
  if (/^重複/u.test(got)) return 2
  if (got === '空白') return 1
  return 2
}

export function classifyAmbushErrors(errors) {
  const list = Array.isArray(errors) ? errors.map(normalizeAmbushError) : []
  const zeroSec = list.find(e => e.code === 'FORMAT' && e.field === '## 偷偷埋伏' && /^找到\s*0\s*段/u.test(e.got))
  if (zeroSec) return { kind: 'missing_section', count: 1, issues: [zeroSec] }
  const dupSec = list.find(e => e.code === 'FORMAT' && e.field === '## 偷偷埋伏' && /^找到\s*[2-9]\d*\s*段/u.test(e.got))
  if (dupSec) return { kind: 'duplicate_section', count: 1, issues: [dupSec] }
  /** @type {Map<string, ReturnType<typeof normalizeAmbushError>>} */
  const deduped = new Map()
  for (const item of list) {
    const key = normalizeAmbushFieldKey(item.field)
    const prev = deduped.get(key)
    if (!prev || ambushIssuePriority(item) > ambushIssuePriority(prev)) {
      deduped.set(key, item)
    }
  }
  const issues = [...deduped.values()]
  return { kind: issues.length ? 'field_issues' : 'ok', count: issues.length, issues }
}

const FORMAT_ONLY_ALERT_CODES = new Set(['FORMAT', 'COUNT', 'POOL'])

function isPureFormatClassification(classification) {
  if (!classification) return false
  if (classification.kind === 'missing_section' || classification.kind === 'duplicate_section') return true
  return classification.issues.length > 0 && classification.issues.every(item => FORMAT_ONLY_ALERT_CODES.has(item.code))
}

export function runAmbushFormatChecker({
  podcastDir,
  reviewAbs,
  prevCloseDate,
  lastCloseDate,
  windowDays = [],
  checkerToolPath = null,
  pythonBin = 'python3',
  env = process.env,
}) {
  let root
  let toolAbs
  try {
    root = fs.realpathSync(podcastDir)
    const toolInput = checkerToolPath ?? env.PODCAST_AMBUSH_CHECKER_TOOL ?? DEFAULT_AMBUSH_CHECKER_REL
    const toolRel = toPodcastRel(root, toolInput)
    toolAbs = contained(root, toolRel)
  } catch {
    return { ok: false, status: 'TOOL_ERROR', error_kind: 'TOOL_PATH_INVALID' }
  }
  if (!fs.existsSync(toolAbs) || !fs.statSync(toolAbs).isFile()) {
    return { ok: false, status: 'TOOL_ERROR', error_kind: 'TOOL_MISSING' }
  }
  const args = [
    '-I', toolAbs, '格式',
    '--review', reviewAbs,
    '--prev-close-date', prevCloseDate,
    '--last-close-date', lastCloseDate,
    ...(windowDays.length ? ['--window-days', windowDays.join(',')] : []),
    '--json',
  ]
  const run = spawnSync(pythonBin, args, {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 4 * 1024 * 1024,
    timeout: 30_000,
    env: { ...env, PYTHONDONTWRITEBYTECODE: '1' },
  })
  if (run.error || run.signal || run.status === null) {
    return { ok: false, status: 'TOOL_ERROR', error_kind: run.signal ? 'TOOL_TIMEOUT' : 'TOOL_SPAWN_ERROR' }
  }
  if (run.status === 2) {
    return { ok: false, status: 'TOOL_ERROR', error_kind: 'TOOL_EXIT_2' }
  }
  let payload
  try {
    payload = JSON.parse(String(run.stdout ?? '').trim())
  } catch {
    return { ok: false, status: 'TOOL_ERROR', error_kind: 'TOOL_BAD_JSON' }
  }
  if (!payload || typeof payload !== 'object' || !Array.isArray(payload.errors) || typeof payload.ok !== 'boolean') {
    return { ok: false, status: 'TOOL_ERROR', error_kind: 'TOOL_BAD_PAYLOAD' }
  }
  const rawErrors = payload.errors.map(normalizeAmbushError)
  const initialCls = classifyAmbushErrors(rawErrors)
  if (initialCls.kind !== 'missing_section' && initialCls.kind !== 'duplicate_section') {
    const pickerErr = validatePickerIdentity(payload.record?.picked_by, payload.record?.model)
    if (pickerErr) {
      const idx = rawErrors.findIndex(e => normalizeAmbushFieldKey(e.field) === '誰選的')
      if (idx >= 0) rawErrors[idx] = pickerErr
      else rawErrors.push(pickerErr)
    }
  }
  const classification = classifyAmbushErrors(rawErrors)
  if (run.status !== 0 && classification.kind === 'ok') {
    return { ok: false, status: 'TOOL_ERROR', error_kind: 'TOOL_EXIT_MISMATCH' }
  }
  return {
    ok: classification.kind === 'ok',
    status: classification.kind === 'ok' ? 'FORMAT_OK' : 'FORMAT_FAILED',
    classification,
    errors: classification.issues,
    record: payload.record ?? null,
  }
}

export function inspectPublishedAmbushLedger({
  podcastDir,
  episode,
  checker = checkResearchMainlineStrategyState,
}) {
  let root
  try {
    root = fs.realpathSync(podcastDir)
  } catch {
    return { status: 'LEDGER_INVALID', error_kind: 'ROOT_UNAVAILABLE' }
  }
  let targetEpisode
  try {
    targetEpisode = normalizeResearchMainlineEpisode(episode ?? '')
  } catch {
    return { status: 'LEDGER_INVALID', error_kind: 'EPISODE_INVALID' }
  }
  let index
  try {
    const rawIndex = readRegular(root, CANONICAL_RESEARCH_MAINLINE_INDEX)
    if (!rawIndex) return { status: 'LEDGER_INVALID', error_kind: 'INDEX_MISSING' }
    index = validateResearchMainlineIndex(JSON.parse(rawIndex.toString('utf8')))
  } catch {
    return { status: 'LEDGER_INVALID', error_kind: 'INDEX_INVALID' }
  }
  try {
    const existingJournalRaw = readRegular(root, `${WRITER_PICKS_ROOT}/${targetEpisode}/commit-journal.json`)
    if (existingJournalRaw) {
      let phase = 'CORRUPT'
      try { phase = JSON.parse(existingJournalRaw.toString('utf8')).phase } catch { /* keep CORRUPT */ }
      if (!['COMMITTED', 'ROLLED_BACK'].includes(phase)) {
        return { status: 'RECOVERY_REQUIRED', journal_phase: phase }
      }
    }
  } catch {
    return { status: 'LEDGER_INVALID', error_kind: 'JOURNAL_INVALID' }
  }
  const existingEntry = index.entries.find(e => e.episode === targetEpisode)
  if (existingEntry?.issuance_ref) {
    try {
      checker(root, targetEpisode)
      return { status: 'ISSUED', via: 'entry', issuance_ref: existingEntry.issuance_ref, entry: existingEntry }
    } catch (error) {
      return { status: 'LEDGER_INVALID', error_kind: 'ISSUANCE_INVALID', message: error?.message ?? 'ISSUANCE_INVALID' }
    }
  }
  const corrections = Array.isArray(index.owner_corrections) ? index.owner_corrections : []
  let latestCorrection = null
  for (const row of corrections) {
    if (row?.episode === targetEpisode && row?.issuance_ref) latestCorrection = row
  }
  if (latestCorrection) {
    try {
      checker(root, targetEpisode)
      return {
        status: 'ISSUED',
        via: 'owner_correction',
        issuance_ref: latestCorrection.issuance_ref,
        entry: existingEntry ?? null,
        correction: latestCorrection,
      }
    } catch (error) {
      return { status: 'LEDGER_INVALID', error_kind: 'OWNER_CORRECTION_INVALID', message: error?.message ?? 'OWNER_CORRECTION_INVALID' }
    }
  }
  return { status: 'NOT_ISSUED', entry: existingEntry ?? null }
}

export function runAmbushPicksChecker({
  podcastDir,
  dataDirAbs,
  reviewAbs,
  scriptAbs,
  checkerToolPath = null,
  allowFinancialFallback = false,
  pythonBin = 'python3',
  env = process.env,
}) {
  const root = fs.realpathSync(podcastDir)
  const toolInput = checkerToolPath ?? env.PODCAST_AMBUSH_CHECKER_TOOL ?? DEFAULT_AMBUSH_CHECKER_REL
  let toolAbs
  let toolRel
  try {
    toolRel = toPodcastRel(root, toolInput)
    toolAbs = contained(root, toolRel)
  } catch (error) {
    return {
      ok: false,
      status: 'DATA_UNAVAILABLE',
      code: 'DATA_UNAVAILABLE',
      errors: [{ code: 'DATA_UNAVAILABLE', field: '核對工具', got: String(toolInput), expected: 'podcast 目錄內的 Python 核對工具', message: error.message }],
      unverified: [],
    }
  }
  if (!fs.existsSync(toolAbs) || !fs.statSync(toolAbs).isFile()) {
    return {
      ok: false,
      status: 'DATA_UNAVAILABLE',
      code: 'DATA_UNAVAILABLE',
      errors: [{ code: 'DATA_UNAVAILABLE', field: '核對工具', got: toolRel, expected: DEFAULT_AMBUSH_CHECKER_REL, message: `料抓不到、沒核對（找不到核對工具 ${toolRel}，這不是寫稿端寫錯）` }],
      unverified: [],
    }
  }
  const toolBytes = fs.readFileSync(toolAbs)
  const toolRef = { role: 'VERIFIER_TOOL', path: toolRel, sha256: sha(toolBytes) }

  // Major 2: When official financials failed even after refetch, copy manifest +
  // market + events (+ optional news) into a temp directory WITHOUT financials CSV
  // and invoke ambush-picks-v1.0.2.py without --全套 so it marks financials unverified.
  let effectiveDataDirAbs = dataDirAbs
  let fallbackTmpDir = null
  let fallbackMarketName = null
  let fallbackEventsName = null
  if (allowFinancialFallback) {
    const manifestPath = path.join(dataDirAbs, '6-選股料-0-資料說明.json')
    let manifest
    try {
      manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8').replace(/^\uFEFF/u, ''))
    } catch (error) {
      return {
        ok: false,
        status: 'DATA_UNAVAILABLE',
        code: 'DATA_UNAVAILABLE',
        tool_ref: toolRef,
        errors: [{ code: 'DATA_UNAVAILABLE', field: '選股料說明檔', got: '無法讀取', expected: '合法 JSON', message: `料抓不到、沒核對（${error.message}）` }],
        unverified: [],
      }
    }
    const marketMeta = manifest?.files?.market
    const eventsMeta = manifest?.files?.events
    if (!marketMeta?.name || !eventsMeta?.name) {
      return {
        ok: false,
        status: 'DATA_UNAVAILABLE',
        code: 'DATA_UNAVAILABLE',
        tool_ref: toolRef,
        errors: [{ code: 'DATA_UNAVAILABLE', field: '市場／事件料檔', got: '缺少檔名', expected: 'market 與 events 都必須存在', message: '料抓不到、沒核對（缺市場檔或事件檔，即使財報降級也不放行）' }],
        unverified: [],
      }
    }
    fallbackMarketName = String(marketMeta.name)
    fallbackEventsName = String(eventsMeta.name)
    const marketAbs = path.join(dataDirAbs, fallbackMarketName)
    const eventsAbs = path.join(dataDirAbs, fallbackEventsName)
    if (!fs.existsSync(marketAbs) || !fs.statSync(marketAbs).isFile() || !fs.existsSync(eventsAbs) || !fs.statSync(eventsAbs).isFile()) {
      return {
        ok: false,
        status: 'DATA_UNAVAILABLE',
        code: 'DATA_UNAVAILABLE',
        tool_ref: toolRef,
        errors: [{ code: 'DATA_UNAVAILABLE', field: '市場／事件料檔', got: '缺檔', expected: `${fallbackMarketName} 與 ${fallbackEventsName}`, message: '料抓不到、沒核對（市場檔或事件檔缺檔，這不是寫稿端寫錯）' }],
        unverified: [],
      }
    }
    fallbackTmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jp89-nofin-'))
    fs.copyFileSync(manifestPath, path.join(fallbackTmpDir, '6-選股料-0-資料說明.json'))
    fs.copyFileSync(marketAbs, path.join(fallbackTmpDir, fallbackMarketName))
    fs.copyFileSync(eventsAbs, path.join(fallbackTmpDir, fallbackEventsName))
    const newsMeta = manifest?.files?.news
    if (newsMeta?.name && path.basename(String(newsMeta.name)) === String(newsMeta.name)) {
      const newsAbs = path.join(dataDirAbs, String(newsMeta.name))
      if (fs.existsSync(newsAbs) && fs.statSync(newsAbs).isFile()) {
        fs.copyFileSync(newsAbs, path.join(fallbackTmpDir, String(newsMeta.name)))
      }
    }
    effectiveDataDirAbs = fallbackTmpDir
  }

  let run
  try {
    const args = [
      '-I', toolAbs, '檢查',
      '--data', effectiveDataDirAbs,
      '--review', reviewAbs,
      '--script', scriptAbs,
      ...(allowFinancialFallback ? [] : ['--全套']),
      '--json',
    ]
    run = spawnSync(pythonBin, args, {
      cwd: root,
      encoding: 'utf8',
      maxBuffer: 16 * 1024 * 1024,
      timeout: 60_000,
      env: { ...env, PYTHONDONTWRITEBYTECODE: '1' },
    })
  } finally {
    if (fallbackTmpDir) fs.rmSync(fallbackTmpDir, { recursive: true, force: true })
  }
  if (run.error || run.signal || run.status === null) {
    const reason = run.error?.message ?? `signal=${run.signal ?? 'unknown'}`
    return {
      ok: false,
      status: 'DATA_UNAVAILABLE',
      code: 'DATA_UNAVAILABLE',
      tool_ref: toolRef,
      errors: [{ code: 'DATA_UNAVAILABLE', field: '核對工具執行', got: reason, expected: 'exit 0 或 1 的 JSON 輸出', message: `料或檔案讀不了、沒核對：${reason}` }],
      unverified: [],
    }
  }
  if (run.status === 2) {
    const detail = (run.stderr || run.stdout || '').trim().slice(0, 400)
    return {
      ok: false,
      status: 'DATA_UNAVAILABLE',
      code: 'DATA_UNAVAILABLE',
      tool_ref: toolRef,
      errors: [{ code: 'DATA_UNAVAILABLE', field: '選股料或稿件檔案', got: detail || 'exit 2', expected: '可讀取的選股料與交稿檔案', message: `料或檔案讀不了、沒核對（這不是寫稿端寫錯）：${detail || 'exit 2'}` }],
      unverified: [],
    }
  }
  let payload
  try {
    payload = JSON.parse(String(run.stdout ?? '').trim())
  } catch {
    return {
      ok: false,
      status: 'DATA_UNAVAILABLE',
      code: 'DATA_UNAVAILABLE',
      tool_ref: toolRef,
      errors: [{ code: 'DATA_UNAVAILABLE', field: '核對工具輸出', got: String(run.stdout ?? '').trim().slice(0, 200) || '（空白）', expected: '合法 JSON', message: `料或檔案讀不了、沒核對（核對工具未回傳合法 JSON，exit=${run.status}）` }],
      unverified: [],
    }
  }
  const unverified = Array.isArray(payload.unverified) ? payload.unverified.map(x => String(x)) : []
  const errors = (Array.isArray(payload.errors) ? payload.errors : []).map(err => ({
    code: String(err.code ?? 'FORMAT'),
    field: String(err.field ?? '未知欄位'),
    got: String(err.got ?? '—'),
    expected: String(err.expected ?? '—'),
    written: String(err.got ?? '—'),
    official: String(err.expected ?? '—'),
    message: `${err.code ?? 'FORMAT'}｜${err.field ?? '未知欄位'}：寫了「${err.got ?? '—'}」，應該「${err.expected ?? '—'}」`,
  }))
  // m2: ANY non-zero exit code MUST fail, even if stdout contains ok:true.
  if (run.status !== 0 || payload.ok !== true) {
    if (!errors.length) {
      errors.push({
        code: 'FORMAT',
        field: '核對結果',
        got: `exit=${run.status}, ok=${payload.ok}`,
        expected: 'exit=0, ok=true',
        written: `exit=${run.status}, ok=${payload.ok}`,
        official: 'exit=0, ok=true',
        message: `核對未過（exit=${run.status}，ok=${payload.ok}）`,
      })
    }
    return { ok: false, status: 'VERIFY_FAILED', code: 'VERIFY_FAILED', tool_ref: toolRef, errors, unverified, record: payload.record ?? null }
  }
  // v1.0.1 full-data / self-reported guards (fix-3-tool.md section 4 + Major 2 financial fallback)
  if (Object.hasOwn(payload, 'full_data') && payload.full_data !== true) {
    const missingItems = Array.isArray(payload.missing) ? payload.missing.map(String) : []
    const blockedByRequired = !allowFinancialFallback
      || missingItems.some(name => name === fallbackMarketName || name === fallbackEventsName)
    if (blockedByRequired) {
      const missingList = missingItems.length ? missingItems.join('、') : '未知'
      return {
        ok: false,
        status: 'DATA_UNAVAILABLE',
        code: 'DATA_UNAVAILABLE',
        tool_ref: toolRef,
        errors: [{
          code: 'DATA_UNAVAILABLE',
          field: '全套選股料',
          got: `full_data=${payload.full_data}（缺：${missingList}）`,
          expected: allowFinancialFallback ? '市場檔與事件檔必須齊全' : 'full_data=true（正式機一律需全套料）',
          written: `缺：${missingList}`,
          official: allowFinancialFallback ? '市場檔與事件檔齊全' : '全套選股料齊全',
          message: `選股料不齊（缺：${missingList}），正式機不放行`,
        }],
        unverified,
      }
    }
  }
  if (Array.isArray(payload.self_reported) && payload.self_reported.length > 0) {
    const priceSelfReported = allowFinancialFallback
      ? unverified.some(item => /^PRICE:.*(?:收盤是你自己填的|代號不在料裡)/u.test(item))
      : true
    if (priceSelfReported) {
      const selfList = payload.self_reported.join('、')
      return {
        ok: false,
        status: 'DATA_UNAVAILABLE',
        code: 'DATA_UNAVAILABLE',
        tool_ref: toolRef,
        errors: [{
          code: 'DATA_UNAVAILABLE',
          field: '自填未核對代號',
          got: selfList,
          expected: '無自填代號（正式機必須全部對官方料）',
          written: selfList,
          official: '官方料核對完成',
          message: `含自填未核對代號（${selfList}），正式機不發行`,
        }],
        unverified,
      }
    }
  }
  const mergedUnverified = allowFinancialFallback && !unverified.includes(FINANCIALS_UNVERIFIED_NOTE)
    ? [FINANCIALS_UNVERIFIED_NOTE, ...unverified]
    : unverified
  let parsed
  try {
    parsed = mapCheckerRecordToParsed(payload.record)
  } catch (error) {
    return {
      ok: false,
      status: 'DATA_UNAVAILABLE',
      code: 'DATA_UNAVAILABLE',
      tool_ref: toolRef,
      errors: [{ code: 'DATA_UNAVAILABLE', field: '核對工具 record', got: error.message, expected: '完整 record JSON', message: `核對工具 record 格式無法使用：${error.message}` }],
      unverified,
    }
  }
  const pickerErr = validatePickerIdentity(parsed.picker_channel, parsed.picker_model)
  if (pickerErr) {
    return {
      ok: false,
      status: 'VERIFY_FAILED',
      code: 'VERIFY_FAILED',
      tool_ref: toolRef,
      errors: [pickerErr],
      unverified,
      record: payload.record,
    }
  }
  return {
    ok: true,
    status: 'VERIFIED_OK',
    tool_ref: toolRef,
    tool_bytes: toolBytes,
    data_meta: payload.data ?? null,
    errors: [],
    unverified: mergedUnverified,
    record: payload.record,
    parsed,
  }
}

// ---------------------------------------------------------------- card reminder (never blocks)

function extractCodesFromCardItem(item) {
  const codes = []
  if (typeof item === 'string') {
    for (const m of item.matchAll(/\b(\d{4,6}[A-Z]?)\b/gu)) codes.push(m[1])
    return codes
  }
  if (!item || typeof item !== 'object') return codes
  for (const key of ['code', 'stock_id', 'id']) {
    if (item[key] != null && STOCK_CODE_RE.test(String(item[key]).trim())) {
      codes.push(String(item[key]).trim())
    }
  }
  for (const key of ['codes', 'stocks', 'items', 'list']) {
    if (Array.isArray(item[key])) {
      for (const child of item[key]) codes.push(...extractCodesFromCardItem(child))
    }
  }
  return codes
}

function scriptRoundMatches(cardRound, revision) {
  if (cardRound == null) return false
  if (typeof cardRound === 'number') return cardRound === revision
  const text = String(cardRound).trim()
  return text === `r${revision}` || text === String(revision)
}

function cardItemText(item) {
  if (typeof item === 'string') return item
  if (!item || typeof item !== 'object') return ''
  if (typeof item.text === 'string') return item.text
  if (Array.isArray(item.text)) return item.text.map(String).join('\n')
  return ''
}

function collectAmbushCardTexts(series) {
  const texts = []
  const legacyCodes = []
  const pushIfAmbush = (text) => {
    if (text && text.includes('偷偷埋伏')) texts.push(text)
  }
  if (Array.isArray(series)) {
    for (const s of series) {
      if (Array.isArray(s?.data?.next)) {
        for (const item of s.data.next) {
          if (!String(item?.pos ?? '').includes('偷偷埋伏')) continue
          const codes = extractCodesFromCardItem(item)
          legacyCodes.push(...codes)
          const rawText = [item?.pos, item?.text, item?.note, ...codes].filter(Boolean).join(' ')
          pushIfAmbush(rawText || '偷偷埋伏')
        }
      }
      if (Array.isArray(s?.cards)) {
        for (const c of s.cards) pushIfAmbush(cardItemText(c))
      }
    }
  } else if (series && typeof series === 'object') {
    for (const s of Object.values(series)) {
      if (!Array.isArray(s?.cards)) continue
      for (const c of s.cards) pushIfAmbush(cardItemText(c))
    }
  }
  return { texts, legacyCodes }
}

export function inspectReceivedCardsForRound(podcastDir, episode, revision, expectedStockIds = null) {
  try {
    const root = fs.realpathSync(podcastDir)
    const cardsBaseRel = `data/drive-received/${episode}/cards`
    const cardsBase = contained(root, cardsBaseRel)
    if (!fs.existsSync(cardsBase) || !fs.statSync(cardsBase).isDirectory()) {
      return { present: false, matchedRound: false, ambushCodes: [], reminder: '尚未收到圖卡 card-data.json，只提醒不擋' }
    }
    const dirs = fs.readdirSync(cardsBase, { withFileTypes: true })
      .flatMap(entry => {
        const m = /^r(0|[1-9]\d*)$/u.exec(entry.name)
        if (!m || entry.isSymbolicLink() || !entry.isDirectory()) return []
        return [{ name: entry.name, revision: Number(m[1]) }]
      })
      .sort((a, b) => b.revision - a.revision)
    for (const dir of dirs) {
      let receiptRaw
      try { receiptRaw = readRegular(root, `${cardsBaseRel}/${dir.name}/receipt.json`) } catch { continue }
      if (!receiptRaw) continue
      let receipt
      try { receipt = JSON.parse(receiptRaw.toString('utf8')) } catch { continue }
      if (!receipt || typeof receipt !== 'object' || receipt.complete !== true) continue
      const cardRow = (Array.isArray(receipt.files) ? receipt.files : []).find(f => f?.name === 'card-data.json')
      if (!cardRow) continue
      let cardRaw
      try { cardRaw = readRegular(root, `${cardsBaseRel}/${dir.name}/card-data.json`) } catch {
        return { present: true, matchedRound: false, ambushCodes: [], reminder: `圖卡 ${dir.name}/card-data.json 讀檔不安全，只提醒不擋` }
      }
      if (!cardRaw || cardRaw.length !== cardRow.bytes || sha(cardRaw) !== cardRow.sha256) continue
      let cardData
      try { cardData = JSON.parse(cardRaw.toString('utf8')) } catch {
        return { present: true, matchedRound: false, ambushCodes: [], reminder: `圖卡 ${dir.name}/card-data.json 格式損壞，只提醒不擋` }
      }
      if (!cardData || typeof cardData !== 'object' || Array.isArray(cardData)) {
        return { present: true, matchedRound: false, ambushCodes: [], reminder: `圖卡 ${dir.name}/card-data.json 內容不是物件，只提醒不擋` }
      }
      const hasScriptRound = cardData.scriptRound != null
      if (hasScriptRound && !scriptRoundMatches(cardData.scriptRound, revision)) {
        return {
          present: true,
          matchedRound: false,
          cardRevision: dir.revision,
          scriptRound: cardData.scriptRound,
          ambushCodes: [],
          reminder: `圖卡 ${dir.name} 的 scriptRound=${cardData.scriptRound} 與本輪 r${revision} 不同，只提醒不擋`,
        }
      }
      const { texts, legacyCodes } = collectAmbushCardTexts(cardData.series)
      if (!texts.length) {
        return {
          present: true,
          matchedRound: true,
          cardRevision: dir.revision,
          scriptRound: cardData.scriptRound ?? null,
          ambushCodes: [],
          reminder: '圖卡還沒有偷偷埋伏那一格，只提醒不擋',
        }
      }
      const joinedText = texts.join('\n')
      const matchedCodes = [...joinedText.matchAll(/(?<![0-9A-Za-z])(\d{4,6}[A-Z]?)(?![0-9A-Za-z])/gu)].map(m => m[1])
      const ambushCodes = [...new Set([...legacyCodes, ...matchedCodes])].sort()
      let reminder = null
      if (Array.isArray(expectedStockIds)) {
        if (expectedStockIds.length === 0) {
          if (!/空手|沒挑/u.test(joinedText)) {
            reminder = '本週空手，但圖卡偷偷埋伏那一格沒寫「空手」或「沒挑」，只提醒不擋'
          }
        } else {
          const selected = [...new Set(expectedStockIds.map(String))]
          const missing = selected.filter(code => !new RegExp(`(?<![0-9A-Za-z])${code}(?![0-9A-Za-z])`, 'u').test(joinedText))
          if (missing.length) {
            reminder = `圖卡上沒看到入選的 ${missing.join('、')}，只提醒不擋`
          }
        }
      }
      return {
        present: true,
        matchedRound: true,
        cardRevision: dir.revision,
        scriptRound: cardData.scriptRound ?? null,
        ambushCodes,
        reminder,
      }
    }
    return { present: false, matchedRound: false, ambushCodes: [], reminder: '尚未收到完整的圖卡 card-data.json，只提醒不擋' }
  } catch (error) {
    return { present: false, matchedRound: false, ambushCodes: [], reminder: `圖卡檢查讀檔異常（${error.message}），只提醒不擋` }
  }
}

// ---------------------------------------------------------------- verify pipeline

export async function verifyWriterPicks({
  podcastDir,
  episode: inputEpisode = null,
  now = new Date(),
  priorYearCalendar = null,
  checkerToolPath = null,
  dataBuilderPath = null,
  nodeBin = process.execPath,
  pythonBin = 'python3',
  env = process.env,
}) {
  const root = fs.realpathSync(podcastDir)
  const registry = JSON.parse(readRegular(root, 'episode-registry.json').toString('utf8'))
  const episode = normalizeResearchMainlineEpisode(inputEpisode ?? registry.active_episode ?? '')
  const regRow = registry.episodes?.[episode]
  if (!regRow || regRow.slot_type !== 'fri' || researchMainlineWeekday(regRow.air_date) !== 'Fri') {
    return {
      ok: false,
      status: 'REGISTRY_BLOCKED',
      episode,
      errors: [{ code: 'REGISTRY_BLOCKED', field: 'episode-registry.json', got: episode, expected: 'fri slot', written: episode, official: 'fri slot', message: `registry 沒有 ${episode} 的合法週五 slot` }],
      unverified: [],
      reminders: [],
    }
  }
  const selectionDate = regRow.air_date
  const paths = jobPaths(episode, selectionDate)

  const indexRaw = readRegular(root, CANONICAL_RESEARCH_MAINLINE_INDEX)
  const index = validateResearchMainlineIndex(JSON.parse(indexRaw.toString('utf8')))
  const lineage = loadResearchMainlinePolicyLineage({ podcastDir: root, activeRef: index.active_policy_ref })
  const effective = expectedResearchMainlinePolicyEntry(lineage, { episode, selection_date: selectionDate })
  if (effective.policy.contract_version !== RESEARCH_MAINLINE_POLICY_CONTRACT_V4) {
    return {
      ok: false,
      status: 'POLICY_NOT_V4',
      episode,
      selection_date: selectionDate,
      errors: [{ code: 'POLICY_NOT_V4', field: 'active_policy_ref', got: effective.ref.version, expected: 'research-mainline-shadow-v4', written: effective.ref.version, official: 'research-mainline-shadow-v4', message: `${episode} 生效的是 ${effective.ref.version}，不是 v4（程式端規則尚未切換，這不是寫稿端寫錯）` }],
      unverified: [],
      reminders: [],
    }
  }
  // Minor 6: Validate the entire existing ledger read-only during 18:30/20:10 verify
  // so broken historical rows are caught before 21:10.
  try {
    loadMainlineCorrections(root, index)
    const existingEps = [...new Set(index.entries.map(e => e.episode))]
    for (const ep of existingEps) {
      checkProposedMainlineIndex(root, ep, index)
    }
  } catch (error) {
    return {
      ok: false,
      status: 'LEDGER_INVALID',
      episode,
      selection_date: selectionDate,
      errors: [{ code: 'LEDGER_INVALID', field: '正式帳本檢查', got: '帳檔異常', expected: '完整通過 checker', written: '帳檔異常', official: '完整通過 checker', message: `正式帳本驗不過，已停止（程式端的事，不是寫稿端寫錯）：${error.message}` }],
      unverified: [],
      reminders: [],
    }
  }

  const calendarRaw = readRegular(root, paths.calendar)
  if (!calendarRaw) {
    return {
      ok: false,
      status: 'CALENDAR_EVIDENCE_REQUIRED',
      episode,
      selection_date: selectionDate,
      errors: [{ code: 'CALENDAR_EVIDENCE_REQUIRED', field: paths.calendar, got: '缺檔', expected: 'TWSE 官方休市表', written: '缺檔', official: 'TWSE 官方休市表', message: `缺交易日曆 ${paths.calendar}` }],
      unverified: [],
      reminders: [],
    }
  }
  const calendar = parseResearchMainlineTradingCalendar(calendarRaw)
  const rawExecution = resolveResearchMainlineExecutionWindow({
    selectionDate,
    entryTiming: 'FIRST_TRADING_DAY_OPEN',
    exitRule: effective.policy.calendar_contract.exit_rule,
    calendar,
  })
  const execution = {
    entry_date: rawExecution.entry_date,
    entry_timing: 'FIRST_TRADING_DAY_OPEN',
    exit_date: rawExecution.exit_date,
    skipped_closed_dates: rawExecution.skipped_closed_dates,
    friday_close_entry_allowed: false,
  }
  const closeDates = resolveWriterCloseDates({ selectionDate, calendar, priorYearCalendar })

  const round = loadLatestDriveRound(root, episode)
  if (!round.ok) {
    return {
      ok: false,
      status: round.status,
      episode,
      selection_date: selectionDate,
      revision: round.revision ?? null,
      execution,
      close_dates: closeDates,
      errors: [{ code: round.code, field: '交稿輪次', got: round.revision != null ? `r${round.revision} 不完整` : '無交稿', expected: '最新輪次三檔齊全（不用舊輪代替）', written: round.revision != null ? `r${round.revision} 不完整` : '無交稿', official: '最新輪次三檔齊全（不用舊輪代替）', message: round.message }],
      unverified: [],
      reminders: [],
    }
  }

  const reviewAbs = contained(root, round.refs['candidate-review.md'].path)
  const scriptAbs = contained(root, round.refs['broadcast-script.md'].path)
  const toolCopyRel = verifierToolCopyRel(episode, selectionDate)
  const parentAbs = contained(root, AMBUSH_DATA_DIR_REL)
  const dataRel = `${AMBUSH_DATA_DIR_REL}/${closeDates.current_close_date}`
  const dataAbs = contained(root, dataRel)
  const readyAbs = contained(root, `${WRITER_PICKS_ROOT}/${episode}/ambush-data-ready-${closeDates.current_close_date}.json`)

  const evaluateCandidate = ({ dataDirAbs, dataPayload, previewFiles, financialsDegraded }) => {
    const checked = runAmbushPicksChecker({
      podcastDir: root,
      dataDirAbs,
      reviewAbs,
      scriptAbs,
      checkerToolPath,
      allowFinancialFallback: Boolean(financialsDegraded),
      pythonBin,
      env,
    })
    if (!checked.ok) {
      return {
        ok: false, status: checked.status, episode, selection_date: selectionDate, revision: round.revision,
        execution, close_dates: closeDates, round, data: dataPayload, tool_ref: checked.tool_ref ?? null,
        errors: checked.errors, unverified: checked.unverified, reminders: [],
      }
    }
    if (checked.data_meta?.last_close_date && checked.data_meta.last_close_date !== closeDates.current_close_date) {
      return {
        ok: false, status: 'DATA_UNAVAILABLE', episode, selection_date: selectionDate, revision: round.revision,
        execution, close_dates: closeDates, round, data: dataPayload, tool_ref: checked.tool_ref,
        errors: [{
          code: 'DATA_UNAVAILABLE', field: `選股料 ${closeDates.current_close_date}`,
          got: checked.data_meta.last_close_date, expected: closeDates.current_close_date,
          written: checked.data_meta.last_close_date, official: closeDates.current_close_date,
          message: `料日期不符、沒核對（料是 ${checked.data_meta.last_close_date}，應為 ${closeDates.current_close_date}；這不是寫稿端寫錯）`,
        }],
        unverified: [], reminders: [],
      }
    }
    const parsed = checked.parsed
    const previewSourceRefs = [
      { role: 'CANDIDATE_REVIEW', path: round.refs['candidate-review.md'].path, sha256: round.refs['candidate-review.md'].sha256 },
      { role: 'BROADCAST_SCRIPT', path: round.refs['broadcast-script.md'].path, sha256: round.refs['broadcast-script.md'].sha256 },
      { role: 'DELIVERY_RECEIPT', path: round.receipt_ref.path, sha256: round.receipt_ref.sha256 },
      { role: 'CALENDAR', path: paths.calendar, sha256: calendar.sha256 },
      { role: 'VERIFIER_TOOL', path: toolCopyRel, sha256: checked.tool_ref.sha256 },
      ...previewFiles.map(file => ({ role: 'AMBUSH_DATA', path: file.path, sha256: file.sha256 })),
    ]
    const previewSequence = index.entries.filter(e => e.cohort_kind === 'WEEKLY').length + 1
    const previewParsed = parsed.owner_approved ? parsed : { ...parsed, owner_approved_at: `${selectionDate} 00:00` }
    const unverifiedNotes = financialsDegraded ? [FINANCIALS_UNVERIFIED_NOTE] : []
    try {
      const previewIssuance = buildV4Issuance({
        episode, sequence: previewSequence, selectionDate, issuedAt: `${selectionDate}T21:10:00+08:00`,
        policyRef: effective.ref, execution, parsed: previewParsed, revision: round.revision,
        receivedAt: round.received_at, issuedAtInferred: false, verifierToolSha256: checked.tool_ref.sha256,
        sourceRefs: previewSourceRefs, unverifiedNotes,
      })
      validateResearchMainlineIssuance(previewIssuance, { policy: effective.policy, calendar })
    } catch (error) {
      return {
        ok: false, status: 'VERIFY_FAILED', episode, selection_date: selectionDate, revision: round.revision,
        execution, close_dates: closeDates, round, data: dataPayload, tool_ref: checked.tool_ref,
        errors: [{
          code: 'FORMAT', field: '發行檔規則驗證', got: '未通過 v4 發行檢查', expected: error.message,
          written: '未通過 v4 發行檢查', official: error.message, message: `發行檔規則驗證未過：${error.message}`,
        }],
        unverified: checked.unverified, reminders: [],
      }
    }
    return { ok: true, checked, parsed, unverifiedNotes }
  }

  const finishVerified = (evaluated, dataPayload, dataSource) => {
    const expectedStockIds = evaluated.parsed.picks.map(p => p.stock_id)
    const cardCheck = inspectReceivedCardsForRound(root, episode, round.revision, expectedStockIds)
    const reminders = cardCheck.reminder ? [cardCheck.reminder] : []
    return {
      ok: true, status: 'VERIFIED_OK', episode, selection_date: selectionDate, revision: round.revision,
      execution, close_dates: closeDates, effective, calendar, index, index_raw: indexRaw, paths, round,
      data: dataPayload, data_source: dataSource, tool_ref: evaluated.checked.tool_ref, tool_bytes: evaluated.checked.tool_bytes,
      parsed: evaluated.parsed, card_check: cardCheck, errors: [], unverified: evaluated.checked.unverified,
      unverified_notes: evaluated.unverifiedNotes, reminders,
      warnings: fourWeekReviewDebt(index, index.entries.filter(e => e.cohort_kind === 'WEEKLY').length + 1).warnings,
    }
  }

  let triedCount = 0
  let newestFailure = null
  let hasCompleteVerifyFailure = false
  let completePassing = null
  let degradedPassing = null
  if (!isAmbushDataDatePinned(root, closeDates.current_close_date)) {
    const candidates = discoverDeliveredAmbushRuns(resolveDriveFeedRunsDir(env), selectionDate, closeDates.current_close_date)
    for (const candidate of candidates) {
      const candCheck = verifyAmbushDataManifest(candidate.dirAbs, dataRel, { rawRunFallbackDirs: candidate.rawRunFallbackDirs })
      if (!candCheck.ok) continue
      const plan = ambushCopyPlan(candidate.dirAbs, candCheck)
      const previewFiles = previewAmbushFiles(plan, dataRel)
      const evaluated = evaluateCandidate({
        dataDirAbs: candidate.dirAbs,
        dataPayload: { dir_rel: dataRel, dir_abs: candidate.dirAbs, files: previewFiles, financials_degraded: !candCheck.financials_complete },
        previewFiles,
        financialsDegraded: !candCheck.financials_complete,
      })
      triedCount += 1
      if (evaluated.ok) {
        if (candCheck.financials_complete) {
          if (!evaluated.checked.unverified?.length) {
            completePassing = { candidate, candCheck, plan, evaluated }
            break
          }
          if (!completePassing) completePassing = { candidate, candCheck, plan, evaluated }
        } else if (!degradedPassing) {
          degradedPassing = { candidate, candCheck, plan, evaluated }
        }
        continue
      }
      if (candCheck.financials_complete && evaluated.status === 'VERIFY_FAILED') hasCompleteVerifyFailure = true
      if (!newestFailure) newestFailure = { evaluated, candidate, candCheck }
    }
    const winner = completePassing ?? (!hasCompleteVerifyFailure ? degradedPassing : null)
    if (winner) {
      const { candidate, candCheck, plan, evaluated } = winner
      const installed = installDeliveredAmbushRun({
        root, episode, closeDate: closeDates.current_close_date, candidate, checkedManifest: candCheck,
        dataRel, dataAbs, parentAbs, readyAbs, plan,
      })
      if (!installed.ok) {
        return {
          ok: false, status: 'DATA_UNAVAILABLE', episode, selection_date: selectionDate, revision: round.revision,
          execution, close_dates: closeDates, round,
          errors: [{ code: 'DATA_UNAVAILABLE', field: `選股料 ${closeDates.current_close_date}`, got: '—', expected: '完整選股料', written: '—', official: '料抓不到、沒核對', message: installed.message }],
          unverified: [], reminders: [],
        }
      }
      const dataSource = formatAmbushSourceInfo(candidate.kind, installed.manifest, installed.manifest_sha256, { runName: candidate.dirName })
      recordAmbushDataSource(root, episode, closeDates.current_close_date, dataSource)
      return finishVerified(evaluated, installed, dataSource)
    }
    if (triedCount > 0 && newestFailure) {
      const dataSource = formatAmbushSourceInfo(
        newestFailure.candidate.kind,
        newestFailure.candCheck.manifest,
        newestFailure.candCheck.manifest_sha256,
        { checkedCount: triedCount, runName: newestFailure.candidate.dirName },
      )
      return { ...newestFailure.evaluated, data_source: dataSource }
    }
  }

  const data = ensureAmbushData({
    podcastDir: root,
    episode,
    selectionDate,
    closeDate: closeDates.current_close_date,
    calendarAbs: contained(root, paths.calendar),
    dataBuilderPath,
    nodeBin,
    env,
  })
  if (!data.ok) {
    return {
      ok: false,
      status: 'DATA_UNAVAILABLE',
      episode,
      selection_date: selectionDate,
      revision: round.revision,
      execution,
      close_dates: closeDates,
      round,
      errors: [{ code: 'DATA_UNAVAILABLE', field: `選股料 ${closeDates.current_close_date}`, got: '—', expected: '完整選股料', written: '—', official: '料抓不到、沒核對', message: data.message }],
      unverified: [],
      reminders: [],
    }
  }
  const savedSource = data.reused ? lookupAmbushDataSource(root, episode, closeDates.current_close_date, data.manifest, data.manifest_sha256) : null
  const dataSource = savedSource ?? formatAmbushSourceInfo('self_built', data.manifest, data.manifest_sha256)
  if (!savedSource) recordAmbushDataSource(root, episode, closeDates.current_close_date, dataSource)
  const evaluated = evaluateCandidate({
    dataDirAbs: data.dir_abs,
    dataPayload: data,
    previewFiles: data.files,
    financialsDegraded: Boolean(data.financials_degraded),
  })
  if (!evaluated.ok) return { ...evaluated, data_source: dataSource }
  return finishVerified(evaluated, data, dataSource)
}

// ---------------------------------------------------------------- commit issuance

export function buildV4Issuance({
  episode,
  sequence,
  selectionDate,
  issuedAt,
  policyRef,
  execution,
  parsed,
  revision,
  receivedAt,
  issuedAtInferred = false,
  verifierToolSha256 = null,
  sourceRefs,
  unverifiedNotes = [],
}) {
  const calls = parsed.decision === 'CASH'
    ? [{ kind: 'CASH', reason: parsed.cash_reason }]
    : parsed.picks.map(pick => ({
      kind: 'STOCK',
      stock_id: pick.stock_id,
      name: pick.name,
      market: pick.market,
      editorial_label: 'AMBUSH',
      prior_close_date: pick.prior_close_date,
      prior_close: pick.prior_close,
      current_close_date: pick.current_close_date,
      current_close: pick.current_close,
      prior_week_return_pct: pick.prior_week_return_pct,
      price_lane: pick.price_lane,
      selection_reason: pick.selection_reason,
      current_period_metrics: pick.current_period_metrics,
      prior_period_metrics: pick.prior_period_metrics,
      next_week_catalyst: pick.next_week_catalyst,
      catalyst_date: pick.catalyst_date,
      catalyst_source_url: pick.catalyst_source_url,
      peer_comparison: pick.peer_comparison,
      invalidation: pick.invalidation,
    }))
  return {
    contract_version: RESEARCH_MAINLINE_ISSUANCE_CONTRACT_V4,
    strategy_id: RESEARCH_MAINLINE_STRATEGY_ID,
    episode,
    cohort_kind: 'WEEKLY',
    sequence,
    status: 'FROZEN',
    selection_date: selectionDate,
    issued_at: issuedAt,
    evidence_as_of: selectionDate,
    policy_ref: policyRef,
    selection_provenance: {
      picker_channel: parsed.picker_channel,
      picker_model: parsed.picker_model,
      owner_approved_at: parsed.owner_approved_at,
      revision,
      received_at: receivedAt,
      issued_at_inferred: issuedAtInferred,
      verifier_tool_sha256: verifierToolSha256,
    },
    candidate_pool: parsed.candidate_pool.map(row => ({
      stock_id: row.stock_id,
      name: row.name,
      market: row.market,
      discovery_source: row.discovery_source,
      deep_dived: row.deep_dived,
      prior_week_return_pct: row.prior_week_return_pct,
      decision_reason: row.decision_reason,
    })),
    execution: {
      entry_date: execution.entry_date,
      entry_timing: 'FIRST_TRADING_DAY_OPEN',
      exit_date: execution.exit_date,
      skipped_closed_dates: execution.skipped_closed_dates,
      friday_close_entry_allowed: false,
    },
    calls,
    source_refs: sourceRefs,
    ...(Array.isArray(unverifiedNotes) && unverifiedNotes.length ? { unverified_notes: unverifiedNotes } : {}),
  }
}

function acceptPriorSettlements(root, currentIndex, rawLatest) {
  try {
    const next = validateResearchMainlineIndex(JSON.parse(rawLatest.toString('utf8')))
    const expected = structuredClone(currentIndex)
    const sequence = expected.entries.filter(e => e.cohort_kind === 'WEEKLY').length + 1
    const { unsettledEpisodes } = fourWeekReviewDebt(expected, sequence)
    let settled
    for (const [i, entry] of expected.entries.entries()) {
      const ref = next.entries[i]?.settlement_ref
      if (!ref || !entry.issuance_ref || !unsettledEpisodes.has(entry.episode)) continue
      if (ref.path !== `${entry.episode}/research-mainline-shadow-settlement.json`) return null
      entry.settlement_ref = ref
      settled = entry.episode
    }
    if (!settled || !jsonBytes(expected).equals(rawLatest)) return null
    checkProposedMainlineIndex(root, settled, next)
    return next
  } catch {
    return null
  }
}

export function commitWriterPicksIssuance({
  podcastDir,
  verified,
  now = new Date(),
  clock = null,
  checker = checkResearchMainlineStrategyState,
}) {
  const root = fs.realpathSync(podcastDir)
  const { episode, selection_date: selectionDate, paths, round, parsed, data, tool_ref: toolRef, tool_bytes: toolBytes, calendar, effective, execution, unverified_notes: unverifiedNotes = [] } = verified
  const journalPath = contained(root, paths.writer_picks_journal)
  const issuancePath = contained(root, paths.issuance)
  const indexPath = contained(root, CANONICAL_RESEARCH_MAINLINE_INDEX)

  const currentIndexRaw = readRegular(root, CANONICAL_RESEARCH_MAINLINE_INDEX)
  const currentIndex = validateResearchMainlineIndex(JSON.parse(currentIndexRaw.toString('utf8')))
  const existingEntry = currentIndex.entries.find(e => e.episode === episode)
  const existingJournalRaw = readRegular(root, paths.writer_picks_journal)

  if (existingJournalRaw) {
    let existingJournal
    try { existingJournal = JSON.parse(existingJournalRaw.toString('utf8')) } catch {
      return { status: 'RECOVERY_REQUIRED', episode, journal_phase: 'CORRUPT', message: `${paths.writer_picks_journal} 無法解析` }
    }
    if (!['COMMITTED', 'ROLLED_BACK'].includes(existingJournal.phase)) {
      return {
        status: 'RECOVERY_REQUIRED',
        episode,
        journal_phase: existingJournal.phase ?? 'UNKNOWN',
        journal_path: paths.writer_picks_journal,
        message: `前次發行中斷於 phase=${existingJournal.phase ?? 'UNKNOWN'}；請人工核對 ${paths.writer_picks_journal}，不會寫第二份`,
      }
    }
    if (existingJournal.phase === 'COMMITTED' && existingEntry?.issuance_ref) {
      checker(root, episode)
      return { status: 'ALREADY_ISSUED', episode, issuance_ref: existingEntry.issuance_ref, written: false }
    }
  }
  if (existingEntry) {
    if (existingEntry.issuance_ref) {
      checker(root, episode)
      return { status: 'ALREADY_ISSUED', episode, issuance_ref: existingEntry.issuance_ref, written: false }
    }
    return { status: 'ALREADY_TERMINAL', episode, settlement_ref: existingEntry.settlement_ref, written: false }
  }
  if (fs.existsSync(issuancePath)) {
    return {
      status: 'RECOVERY_REQUIRED',
      episode,
      journal_phase: 'ORPHAN_ISSUANCE',
      message: `${paths.issuance} 已存在但未登記 index；不會寫第二份`,
    }
  }

  const lock = contained(root, SETTLEMENT_LOCK)
  try { fs.mkdirSync(lock) } catch (error) {
    if (error.code === 'EEXIST') {
      return { status: 'LOCKED', episode, message: `${SETTLEMENT_LOCK} 被其他結算或發行程序持有；不搶鎖` }
    }
    throw error
  }

  // Minor 8: Re-read the clock right after acquiring the lock so long data builds
  // cannot slip past midnight while recording an earlier timestamp.
  const commitNow = clock ? clock() : now
  const local = taipeiParts(commitNow)
  let baseIndexRaw = currentIndexRaw
  let baseIndex = currentIndex
  let journal = null
  let wroteToolCopy = false
  let toolCopyAbs = null
  let wroteIssuance = false
  let wroteIndex = false
  let issuanceRaw = null
  let updatedIndexRaw = null

  try {
    const latestIndexRaw = fs.readFileSync(indexPath)
    if (!latestIndexRaw.equals(currentIndexRaw)) {
      const accepted = acceptPriorSettlements(root, currentIndex, latestIndexRaw)
      if (!accepted) {
        return { status: 'SOURCE_DRIFT', episode, message: '發行準備期間 index 發生非結算變動；拒絕覆寫' }
      }
      baseIndexRaw = latestIndexRaw
      baseIndex = accepted
    }
    if (baseIndex.entries.some(e => e.episode === episode)) {
      return { status: 'ALREADY_ISSUED', episode, issuance_ref: baseIndex.entries.find(e => e.episode === episode).issuance_ref, written: false }
    }
    if (local.date !== selectionDate) {
      return { status: 'DEADLINE_PASSED', episode, message: `已超過 ${selectionDate} 台北截止日，不得發行` }
    }

    // M3: Copy the exact verifier tool into this episode's folder and pin the copy.
    const toolCopyRel = verifierToolCopyRel(episode, selectionDate)
    toolCopyAbs = contained(root, toolCopyRel)
    const copyBytes = toolBytes ?? readRegular(root, toolRef.path)
    if (!copyBytes || sha(copyBytes) !== toolRef.sha256) {
      throw new Error(`核對工具複本 bytes 與 SHA 不符：${toolRef.path}`)
    }
    fs.mkdirSync(path.dirname(toolCopyAbs), { recursive: true })
    if (fs.existsSync(toolCopyAbs)) {
      if (!fs.readFileSync(toolCopyAbs).equals(copyBytes)) {
        throw new Error(`既有 ${toolCopyRel} 與本次工具複本不一致；拒絕覆寫`)
      }
    } else {
      fs.writeFileSync(toolCopyAbs, copyBytes, { flag: 'wx', mode: 0o644 })
      wroteToolCopy = true
    }

    const sourceRefs = [
      { role: 'CANDIDATE_REVIEW', path: round.refs['candidate-review.md'].path, sha256: round.refs['candidate-review.md'].sha256 },
      { role: 'BROADCAST_SCRIPT', path: round.refs['broadcast-script.md'].path, sha256: round.refs['broadcast-script.md'].sha256 },
      { role: 'DELIVERY_RECEIPT', path: round.receipt_ref.path, sha256: round.receipt_ref.sha256 },
      { role: 'CALENDAR', path: paths.calendar, sha256: calendar.sha256 },
      { role: 'VERIFIER_TOOL', path: toolCopyRel, sha256: toolRef.sha256 },
      ...data.files.map(file => ({ role: 'AMBUSH_DATA', path: file.path, sha256: file.sha256 })),
    ]

    const sequence = baseIndex.entries.filter(e => e.cohort_kind === 'WEEKLY').length + 1
    const issuance = buildV4Issuance({
      episode,
      sequence,
      selectionDate,
      issuedAt: local.iso,
      policyRef: effective.ref,
      execution: {
        entry_date: execution.entry_date,
        entry_timing: 'FIRST_TRADING_DAY_OPEN',
        exit_date: execution.exit_date,
        skipped_closed_dates: execution.skipped_closed_dates,
        friday_close_entry_allowed: false,
      },
      parsed,
      revision: round.revision,
      receivedAt: round.received_at,
      issuedAtInferred: false,
      verifierToolSha256: toolRef.sha256,
      sourceRefs,
      unverifiedNotes,
    })
    validateResearchMainlineIssuance(issuance, { policy: effective.policy, calendar })
    issuanceRaw = jsonBytes(issuance)
    const issuanceRef = { path: paths.issuance, sha256: sha(issuanceRaw) }

    const updatedIndex = structuredClone(baseIndex)
    updatedIndex.entries.push({
      episode,
      cohort_kind: 'WEEKLY',
      sequence,
      selection_date: selectionDate,
      issuance_ref: issuanceRef,
      settlement_ref: null,
    })
    validateResearchMainlineIndex(updatedIndex, { previous: baseIndex })
    updatedIndexRaw = jsonBytes(updatedIndex)

    journal = {
      phase: 'PREPARED',
      at: commitNow.toISOString(),
      episode,
      revision: round.revision,
      issuance_path: paths.issuance,
      issuance_sha256: issuanceRef.sha256,
      index_before_sha256: sha(baseIndexRaw),
      index_after_sha256: sha(updatedIndexRaw),
    }
    fs.mkdirSync(path.dirname(journalPath), { recursive: true })
    if (existingJournalRaw) {
      fs.renameSync(journalPath, contained(root, `${paths.writer_picks_dir}/commit-journal-rolled-back-${sha(existingJournalRaw).slice(0, 12)}.json`))
    }
    fs.writeFileSync(journalPath, jsonBytes(journal), { flag: 'wx', mode: 0o644 })

    fs.mkdirSync(path.dirname(issuancePath), { recursive: true })
    fs.writeFileSync(issuancePath, issuanceRaw, { flag: 'wx', mode: 0o644 })
    wroteIssuance = true
    journal.phase = 'ISSUANCE_WRITTEN'
    atomicWrite(journalPath, jsonBytes(journal))

    if (!fs.readFileSync(indexPath).equals(baseIndexRaw)) {
      throw new Error('stale index after issuance write')
    }
    atomicWrite(indexPath, updatedIndexRaw)
    wroteIndex = true
    journal.phase = 'INDEX_WRITTEN'
    atomicWrite(journalPath, jsonBytes(journal))

    checker(root, episode)
    if (!fs.readFileSync(issuancePath).equals(issuanceRaw) || !fs.readFileSync(indexPath).equals(updatedIndexRaw)) {
      throw new Error('read-back bytes differ')
    }
    journal.phase = 'COMMITTED'
    atomicWrite(journalPath, jsonBytes(journal))

    return {
      status: 'ISSUED',
      episode,
      revision: round.revision,
      issuance_ref: issuanceRef,
      index_sha256: sha(updatedIndexRaw),
      written: true,
    }
  } catch (error) {
    const notes = []
    if (wroteIndex && updatedIndexRaw && fs.readFileSync(indexPath).equals(updatedIndexRaw)) {
      atomicWrite(indexPath, baseIndexRaw)
      notes.push('index restored')
    }
    if (wroteIssuance && issuanceRaw && fs.existsSync(issuancePath) && fs.readFileSync(issuancePath).equals(issuanceRaw)) {
      fs.unlinkSync(issuancePath)
      notes.push('issuance removed')
    }
    if (wroteToolCopy && toolCopyAbs && fs.existsSync(toolCopyAbs)) {
      fs.unlinkSync(toolCopyAbs)
      notes.push('tool copy removed')
    }
    const clean = fs.readFileSync(indexPath).equals(baseIndexRaw) && !fs.existsSync(issuancePath)
    if (journal && fs.existsSync(journalPath)) {
      Object.assign(journal, { phase: clean ? 'ROLLED_BACK' : 'RECOVERY_REQUIRED', error: error.message, notes })
      atomicWrite(journalPath, jsonBytes(journal))
    }
    return {
      status: clean ? 'ISSUANCE_FAILED' : 'RECOVERY_REQUIRED',
      episode,
      message: `發行失敗：${error.message}（${notes.join('、') || 'nothing undone'}）`,
    }
  } finally {
    fs.rmdirSync(lock)
  }
}

// ---------------------------------------------------------------- writer-readable result file

function isMissingAmbushSectionResult(result) {
  if (!['VERIFY_FAILED', 'FORMAT_FAILED'].includes(result?.status) || !Array.isArray(result.errors)) return false
  return classifyAmbushErrors(result.errors).kind === 'missing_section'
}

export function isDuplicateAmbushSectionResult(result) {
  if (!['VERIFY_FAILED', 'FORMAT_FAILED'].includes(result?.status) || !Array.isArray(result.errors)) return false
  return classifyAmbushErrors(result.errors).kind === 'duplicate_section'
}

const ALERT_BODY_MAX_CHARS = 3400
const UNISSUED_AFTER_PUBLISH_LINE = '這集已上架，正式帳本尚無本集偷偷埋伏發行紀錄，請確認核對與入帳結果。'
const UNISSUED_LEDGER_MARKER = '正式帳本尚無本集偷偷埋伏發行紀錄'
const ISSUE_LEDGER_RECORD_ACTIONS = new Set(['notified', 'deduped', 'sent', 'suppressed_duplicate'])

export function ambushIssueKey(err) {
  const code = String(err?.code ?? 'FORMAT')
  return `${code}::${normalizeAmbushFieldKey(err?.field)}`
}

export function ambushNotifiedIssuesPath(podcastDir, episode, revision) {
  const root = fs.realpathSync(podcastDir)
  return contained(root, `data/production-notify/ambush-issues/${episode}/r${revision}.json`)
}

export function readNotifiedAmbushIssueKeys(podcastDir, episode, revision) {
  try {
    const filePath = ambushNotifiedIssuesPath(podcastDir, episode, revision)
    if (!fs.existsSync(filePath) || fs.lstatSync(filePath).isSymbolicLink()) return new Set()
    const doc = JSON.parse(fs.readFileSync(filePath, 'utf8'))
    if (!Array.isArray(doc?.keys)) return new Set()
    return new Set(doc.keys.filter(k => typeof k === 'string'))
  } catch {
    return new Set()
  }
}

export function recordNotifiedAmbushIssueKeys(podcastDir, episode, revision, issues, now = new Date()) {
  if (!Array.isArray(issues) || !issues.length) return
  const filePath = ambushNotifiedIssuesPath(podcastDir, episode, revision)
  const merged = readNotifiedAmbushIssueKeys(podcastDir, episode, revision)
  for (const err of issues) {
    merged.add(ambushIssueKey(err))
  }
  atomicWrite(filePath, jsonBytes({
    schema: 'ambush-notified-issues/v1',
    episode,
    revision,
    keys: [...merged].sort(),
    updated_at: now.toISOString(),
  }))
}

export function filterUnnotifiedAmbushIssues(issues, notifiedKeys) {
  if (!Array.isArray(issues)) return []
  if (!notifiedKeys || notifiedKeys.size === 0) return issues
  return issues.filter(err => !notifiedKeys.has(ambushIssueKey(err)))
}

export function formatGroupedAmbushIssues(issues) {
  const list = Array.isArray(issues) ? issues.map(normalizeAmbushError) : []
  /** @type {Array<{ code: string, groupKind: string | null, subField: string | null, indices: number[], label: string, got: string, expected: string, extraCause: string }>} */
  const groups = []
  /** @type {Map<string, number>} */
  const byGroupKey = new Map()
  for (const err of list) {
    const normField = normalizeAmbushFieldKey(err.field)
    const extraCause = err.message && (!CHECKER_SELF_EXPLAINING_CODES.has(err.code) && err.code !== 'FORMAT' || err.got === '—')
      ? `｜原因：${err.message}`
      : ''
    let groupKind = null
    let idx = null
    let subField = null
    const poolMatch = /^候選池\[(\d+)\]\.(.+)$/u.exec(normField)
    const pickMatch = poolMatch ? null : /^入選(\d+)\.(.+)$/u.exec(normField)
    if (poolMatch) {
      groupKind = 'pool'
      idx = Number(poolMatch[1])
      subField = poolMatch[2]
    } else if (pickMatch) {
      groupKind = 'pick'
      idx = Number(pickMatch[1])
      subField = pickMatch[2]
    }
    if (groupKind && Number.isInteger(idx) && subField) {
      const gKey = JSON.stringify([err.code, groupKind, subField, err.got, err.expected, extraCause])
      const existingPos = byGroupKey.get(gKey)
      if (existingPos !== undefined) {
        const entry = groups[existingPos]
        if (!entry.indices.includes(idx)) entry.indices.push(idx)
        continue
      }
      byGroupKey.set(gKey, groups.length)
      groups.push({
        code: err.code,
        groupKind,
        subField,
        indices: [idx],
        label: err.field,
        got: err.got,
        expected: err.expected,
        extraCause,
      })
    } else {
      groups.push({
        code: err.code,
        groupKind: null,
        subField: null,
        indices: [],
        label: err.field,
        got: err.got,
        expected: err.expected,
        extraCause,
      })
    }
  }
  return groups.map((item, i) => {
    let label = item.label
    if (item.groupKind && item.indices.length > 1) {
      const sorted = [...item.indices].sort((a, b) => a - b)
      const prefix = item.groupKind === 'pool'
        ? `候選池第 ${sorted.join('、')} 檔`
        : `入選第 ${sorted.join('、')} 檔`
      label = `${prefix}．${item.subField}`
    }
    return `${i + 1}. [${item.code}] ${label}：寫了「${item.got}」，應該「${item.expected}」${item.extraCause}`
  })
}

function joinBoundedAlertBody(headLines, issueLines, tailLines) {
  const head = headLines.filter(Boolean)
  const tail = tailLines.filter(Boolean)
  const fixedLen = [...head, ...tail].join('\n').length
  /** @type {string[]} */
  const kept = []
  let used = fixedLen
  for (let i = 0; i < issueLines.length; i += 1) {
    const line = issueLines[i]
    const remaining = issueLines.length - i - 1
    const suffixReserve = remaining > 0 ? 16 : 0
    if (used + line.length + 1 + suffixReserve > ALERT_BODY_MAX_CHARS) {
      kept.push(`……另有 ${issueLines.length - i} 項略`)
      break
    }
    kept.push(line)
    used += line.length + 1
  }
  return [...head, ...kept, ...tail].join('\n')
}

export function formatAmbushFormatAlert({
  episode,
  revision = null,
  classification,
  afterDeadline = false,
  afterPublish = false,
  reviewMissing = false,
  unissuedAfterPublish = false,
  issuedAfterPublish = false,
  manualRerunCommand = null,
}) {
  const ep = String(episode ?? '').toUpperCase() || '未知集數'
  const roundTag = revision != null ? ` r${revision}` : ''
  const deadlineLine = afterDeadline
    ? '已過 21:00，請補交並人工處理。'
    : '21:00 前補交新的一輪。'
  const kind = classification?.kind ?? 'ok'
  const issues = classification?.issues ?? []
  const count = classification?.count ?? issues.length

  if (afterPublish) {
    const revLabel = revision != null ? `r${revision}` : '新一輪'
    const issueTag = reviewMissing
      ? ''
      : kind === 'missing_section'
        ? '（沒交「偷偷埋伏」這一段）'
        : kind === 'duplicate_section'
          ? '（偷偷埋伏段落重複）'
          : kind === 'field_issues'
            ? `（偷偷埋伏差 ${count} 欄）`
            : ''
    const title = `韭菜之聲｜${ep} 已上架後收到新一輪 ${revLabel}${issueTag}`
    const headLines = [
      `已收到 ${ep} ${revLabel} 原稿。`,
      '這集已上架，不會換掉已播出內容（候選稿未交付）。',
    ]
    /** @type {string[]} */
    let issueLines = []
    if (reviewMissing) {
      issueLines = ['審查稿還沒到，格式還沒查。']
    } else if (kind === 'missing_section') {
      issueLines = ['candidate-review.md 找不到「## 偷偷埋伏」。']
    } else if (kind === 'duplicate_section') {
      issueLines = [`${issues[0]?.got ?? '找到多段'}「## 偷偷埋伏」，請只留 1 段。`]
    } else if (kind === 'field_issues') {
      issueLines = formatGroupedAmbushIssues(issues)
    }
    const tailLines = [
      ...(!reviewMissing && kind !== 'ok' ? [deadlineLine] : []),
      ...(unissuedAfterPublish ? [`${UNISSUED_LEDGER_MARKER}，請確認核對與入帳結果。`] : []),
      ...(issuedAfterPublish ? ['正式帳本已入帳並鎖定不改帳，請人工確認是否需要更正。'] : []),
    ]
    return { title, body: joinBoundedAlertBody(headLines, issueLines, tailLines) }
  }

  if (kind === 'missing_section') {
    const title = `韭菜之聲｜${ep}${roundTag} 沒交「偷偷埋伏」這一段`
    const tailLines = [
      '本週空手也要交這一段，寫明結果和空手原因。',
      deadlineLine,
      ...(unissuedAfterPublish ? [UNISSUED_AFTER_PUBLISH_LINE] : []),
      ...(afterDeadline && manualRerunCommand ? [`${ep}｜人工重跑：${manualRerunCommand}`] : []),
    ]
    return { title, body: joinBoundedAlertBody(['candidate-review.md 找不到「## 偷偷埋伏」。'], [], tailLines) }
  }
  if (kind === 'duplicate_section') {
    const title = `韭菜之聲｜${ep}${roundTag} 偷偷埋伏有交，段落重複`
    const tailLines = [
      deadlineLine,
      ...(unissuedAfterPublish ? [UNISSUED_AFTER_PUBLISH_LINE] : []),
      ...(afterDeadline && manualRerunCommand ? [`${ep}｜人工重跑：${manualRerunCommand}`] : []),
    ]
    return { title, body: joinBoundedAlertBody([`${issues[0]?.got ?? '找到多段'}「## 偷偷埋伏」，請只留 1 段。`], [], tailLines) }
  }
  const title = `韭菜之聲｜${ep}${roundTag} 偷偷埋伏有交，差 ${count} 欄`
  const issueLines = formatGroupedAmbushIssues(issues)
  const tailLines = [
    '目前只查格式，選股內容尚未核對。',
    deadlineLine,
    ...(unissuedAfterPublish ? [UNISSUED_AFTER_PUBLISH_LINE] : []),
    ...(afterDeadline && manualRerunCommand ? [`${ep}｜人工重跑：${manualRerunCommand}`] : []),
  ]
  return { title, body: joinBoundedAlertBody([], issueLines, tailLines) }
}

export function formatAmbushResultMarkdown(result, now = new Date()) {
  const local = taipeiParts(now)
  const ep = String(result.episode ?? '').toUpperCase() || '未知集數'
  const roundLabel = result.revision != null ? `r${result.revision}` : '尚未收到'
  const modeLabel = result.early_manual_issue
    ? '人工提早入帳（21:05 前）'
    : (result.mode === 'issue' ? '發行入帳（21:05 後）' : '核對（不發行）')
  let outcomeLabel = '沒過'
  let ledgerLabel = '未入帳'
  if (result.status === 'ISSUED') {
    outcomeLabel = '過了'
    ledgerLabel = result.early_manual_issue
      ? `已發行入帳（人工提早入帳，${result.issuance_ref?.path ?? 'issuance.json'}）`
      : `已發行入帳（${result.issuance_ref?.path ?? 'issuance.json'}）`
  } else if (result.status === 'ALREADY_ISSUED') {
    outcomeLabel = '過了'
    ledgerLabel = `先前已發行入帳（${result.issuance_ref?.path ?? 'issuance.json'}）`
  } else if (result.status === 'VERIFIED_OK') {
    outcomeLabel = result.owner_approved === false ? '過了，但「本人說好」還是「還沒」' : '過了'
    ledgerLabel = result.owner_approved === false
      ? '還沒入帳（目前為核對時段，且「本人說好」仍是「還沒」；請本人說好後補時間重交，21:05 後才會入帳）'
      : '還沒入帳（核對通過，21:05 後會自動發行）'
  } else if (result.status === 'OWNER_APPROVAL_PENDING') {
    outcomeLabel = '核對過了，但「本人說好」還是「還沒」'
    ledgerLabel = '未入帳（已到 21:05 後發行時段，因「本人說好」仍是「還沒」，程式不會自動入帳；請本人確認後補上「本人說好：YYYY-MM-DD HH:MM」並重交新一輪）'
  } else if (isMissingAmbushSectionResult(result)) {
    outcomeLabel = '沒交「偷偷埋伏」這一段'
    ledgerLabel = '未入帳（這輪 candidate-review.md 沒有「## 偷偷埋伏」段落；即使本週決定空手，仍須寫這一段並填「結果：空手」與空手原因）'
  } else if (isDuplicateAmbushSectionResult(result)) {
    outcomeLabel = '有交「偷偷埋伏」，段落重複'
    ledgerLabel = '未入帳（這輪 candidate-review.md 有多段「## 偷偷埋伏」，請只留 1 段）'
  } else if (result.status === 'VERIFY_FAILED' && result.errors?.length) {
    const cls = classifyAmbushErrors(result.errors)
    outcomeLabel = `有交「偷偷埋伏」，差 ${cls.count} 欄`
    ledgerLabel = '未入帳（這輪格式或核對未過，詳見問題明細）'
  } else if (result.status === 'DATA_UNAVAILABLE') {
    outcomeLabel = '料抓不到、沒核對'
    ledgerLabel = '未入帳（這不是寫稿端寫錯，程式問題）'
  } else if (result.status === 'POLICY_NOT_V4') {
    outcomeLabel = '程式端規則尚未切到 v4（沒核對）'
    ledgerLabel = '未入帳（程式端尚未切換規則，這不是寫稿端寫錯）'
  } else if (result.status === 'LEDGER_INVALID') {
    outcomeLabel = '正式帳本驗不過（已停止）'
    ledgerLabel = '未入帳（程式端的事，不是寫稿端寫錯）'
  } else if (result.status === 'OUTER_TIMEOUT' || result.status === 'OUTER_KILLED' || result.status === 'OUTER_FAILURE') {
    outcomeLabel = result.status === 'OUTER_TIMEOUT' ? '程式執行逾時（沒跑完）' : result.status === 'OUTER_KILLED' ? '程式被中止（沒跑完）' : '程式執行失敗（沒跑完）'
    ledgerLabel = result.message ?? '未入帳（程式端的事，不是寫稿端寫錯）'
  } else if (result.status === 'NO_DRAFT_RECEIVED') {
    outcomeLabel = '還沒交稿'
    ledgerLabel = '未入帳'
  } else if (result.status === 'ROUND_INCOMPLETE') {
    outcomeLabel = '最新輪次沒收齊'
    ledgerLabel = '未入帳（不用舊輪代替）'
  } else if (result.status === 'BEFORE_ISSUE_SLOT') {
    outcomeLabel = '還沒到入帳時間（21:05），現在只能核對'
    ledgerLabel = '未入帳（21:05 之前只做核對）'
  } else if (result.status === 'LOCKED') {
    outcomeLabel = '發行鎖被占用'
    ledgerLabel = result.message ?? '結算／發行鎖被其他程序持有；不搶鎖，請確認無程序後手動清鎖'
  } else if (result.status === 'SOURCE_DRIFT') {
    outcomeLabel = '帳本在發行途中被變動'
    ledgerLabel = result.message ?? '發行準備期間 index 發生非結算變動，拒絕覆寫'
  } else if (result.status === 'DEADLINE_PASSED') {
    outcomeLabel = '已過週五截止時間'
    ledgerLabel = result.message ?? '已過當集台北 23:59 截止日，不得發行'
  } else if (result.status === 'ALREADY_TERMINAL') {
    outcomeLabel = '本集已終局結案'
    ledgerLabel = result.message ?? '本集已有終局結算（如漏發），不再發行'
  } else if (result.status === 'EXCEPTION') {
    outcomeLabel = '程式發生例外'
    ledgerLabel = result.message ?? '執行途中發生未預期錯誤，未入帳'
  } else if (result.status === 'RECOVERY_REQUIRED' || result.status === 'ISSUANCE_FAILED') {
    outcomeLabel = '發行出錯'
    ledgerLabel = result.message ?? result.status
  }

  const lines = [
    `# ${ep} 偷偷埋伏核對結果`,
    '',
    `- 檢查時間：${local.date} ${local.hm}（台北）`,
    `- 輪次：${roundLabel}`,
    ...(result.data_source?.label ? [`- 核對用料：${result.data_source.label}`] : []),
    `- 模式：${modeLabel}`,
    `- 結果：${outcomeLabel}`,
    `- 入帳狀態：${ledgerLabel}`,
    '',
  ]

  if (result.errors?.length) {
    lines.push('## 問題明細', '')
    for (const err of result.errors) {
      const code = err.code ?? 'FORMAT'
      const field = err.field ?? '未知欄位'
      const got = err.got ?? err.written ?? '—'
      const expected = err.expected ?? err.official ?? '—'
      const extraCause = err.message && (!CHECKER_SELF_EXPLAINING_CODES.has(code) || got === '—')
        ? `｜原因：${err.message}`
        : ''
      lines.push(`- [${code}] 欄位「${field}」：寫了「${got}」／應該「${expected}」${extraCause}`)
    }
    lines.push('')
  } else if (result.status === 'OWNER_APPROVAL_PENDING') {
    lines.push('## 待處理', '', '- 核對已通過，但欄位「本人說好」寫了「還沒」，21:05 後不會自動入帳；請本人確認後填入時間（YYYY-MM-DD HH:MM）並重交新一輪。', '')
  } else if (!SUCCESS_STATUSES.has(result.status)) {
    lines.push('## 問題明細', '', `- [${result.status}] ${result.message ?? '請人工檢查狀態與日誌'}`, '')
  } else {
    lines.push('## 問題明細', '', '- 無', '')
  }

  if (result.unverified?.length) {
    lines.push('## 未核對項目', '')
    for (const item of result.unverified) {
      lines.push(`- ${item}`)
    }
    lines.push('')
  }

  if (result.reminders?.length) {
    lines.push('## 圖卡提醒（不擋）', '')
    for (const r of result.reminders) {
      lines.push(`- ${r}`)
    }
    lines.push('')
  }

  if (result.manual_rerun_command || result.status === 'RECOVERY_REQUIRED' || result.status === 'LOCKED') {
    lines.push('## 人工處理步驟', '')
    if (result.status === 'LOCKED') {
      lines.push('- 先確認沒有 settle-research-mainline 或 writer-picks 程序正在執行，核對 index SHA 與備份一致後，再手動移除 `podcast/data/strategy-evaluation/.process-settlement-lock`。')
    } else if (result.status === 'RECOVERY_REQUIRED') {
      lines.push('- 先查看 `commit-journal.json` 的 `phase` 與該集 `research-mainline-shadow-issuance.json` 是否存在，核對 index 與備份後再決定是否人工補登或清殘留；不要直接重覆寫帳。')
    }
    if (result.manual_rerun_command) {
      lines.push(`- 人工重跑指令：\`${result.manual_rerun_command}\``)
    }
    lines.push('')
  }

  return `${lines.join('\n')}`
}

export function writeAmbushResultReport(podcastDir, result, now = new Date()) {
  if (!result?.episode) return null
  const root = fs.realpathSync(podcastDir)
  const rel = `${AMBUSH_RESULTS_DIR_REL}/${result.episode}.md`
  const abs = contained(root, rel)
  atomicWrite(abs, Buffer.from(formatAmbushResultMarkdown(result, now), 'utf8'))
  return rel
}

// ---------------------------------------------------------------- notifications

export function formatWriterPicksAlert(result, now = null) {
  const ep = String(result.episode ?? '').toUpperCase() || '未知集數'
  const roundTag = result.revision != null ? ` r${result.revision}` : ''
  const afterDeadline = now ? taipeiParts(now).minute >= 21 * 60 : false
  if (result.status === 'VERIFY_FAILED' && result.errors?.length) {
    const cls = classifyAmbushErrors(result.errors)
    if (isPureFormatClassification(cls) && !result.unverified?.length) {
      return formatAmbushFormatAlert({
        episode: result.episode,
        revision: result.revision,
        classification: cls,
        afterDeadline,
        manualRerunCommand: afterDeadline ? (result.manual_rerun_command ?? null) : null,
      })
    }
  }
  const issueLines = []
  const tailLines = []
  if (result.errors?.length) {
    issueLines.push(...formatGroupedAmbushIssues(result.errors))
  } else if (result.status === 'OWNER_APPROVAL_PENDING') {
    issueLines.push(`${ep}${roundTag}｜本人說好｜寫了：還沒｜應該：本人確認時間（21:10 核對已過但未入帳，請本人確認後補時間重交）`)
  } else if (result.status === 'VERIFIED_OK' && result.owner_approved === false) {
    issueLines.push(`${ep}${roundTag}｜本人說好｜寫了：還沒｜應該：21:10 前請本人確認並補時間重交，否則不會自動入帳`)
  } else if (result.status === 'ALREADY_ISSUED' && result.post_issue_revision != null) {
    issueLines.push(`${ep}｜已入帳（r${result.revision ?? '?'}）後又收到新一輪 r${result.post_issue_revision}｜已鎖定不改帳，請人工確認是否需要更正`)
  } else if (!SUCCESS_STATUSES.has(result.status)) {
    issueLines.push(`${ep}${roundTag}｜狀態：${result.status}｜原因：${result.message ?? '請人工檢查狀態與日誌'}`)
  }
  if (result.unverified?.length) {
    for (const item of result.unverified) {
      tailLines.push(`${ep}${roundTag}｜未核對項目｜${item}`)
    }
  }
  if (!issueLines.length && !tailLines.length) return null
  if (result.manual_rerun_command) {
    tailLines.push(`${ep}｜人工重跑：${result.manual_rerun_command}`)
  }
  if (result.data_source?.label) {
    tailLines.push(`${ep}${roundTag}｜核對用料：${result.data_source.label}`)
  }
  const verifyCls = result.status === 'VERIFY_FAILED' && result.errors?.length ? classifyAmbushErrors(result.errors) : null
  const title = result.status === 'DATA_UNAVAILABLE'
    ? `韭菜之聲｜${ep} 偷偷埋伏料抓不到（沒核對）`
    : result.status === 'POLICY_NOT_V4'
      ? `韭菜之聲｜${ep} 程式端規則尚未切到 v4（不是寫稿端錯）`
      : result.status === 'LEDGER_INVALID'
        ? `韭菜之聲｜${ep} 正式帳本驗不過（程式端異常）`
        : ['OUTER_TIMEOUT', 'OUTER_KILLED', 'OUTER_FAILURE'].includes(result.status)
          ? `韭菜之聲｜${ep} 偷偷埋伏執行中斷（程式端異常）`
          : result.status === 'OWNER_APPROVAL_PENDING'
            ? `韭菜之聲｜${ep} 偷偷埋伏核對過了，但還沒說好（未入帳）`
            : result.status === 'VERIFIED_OK' && result.owner_approved === false
              ? `韭菜之聲｜${ep} 偷偷埋伏核對過了，提醒補「本人說好」`
              : result.status === 'ALREADY_ISSUED' && result.post_issue_revision != null
                ? `韭菜之聲｜${ep} 已入帳後又收到新一輪 r${result.post_issue_revision}`
                : isMissingAmbushSectionResult(result)
                  ? `韭菜之聲｜${ep}${roundTag} 沒交「偷偷埋伏」這一段`
                  : isDuplicateAmbushSectionResult(result)
                    ? `韭菜之聲｜${ep}${roundTag} 偷偷埋伏有交，段落重複`
                    : verifyCls && verifyCls.kind === 'field_issues'
                      ? `韭菜之聲｜${ep}${roundTag} 偷偷埋伏有交，差 ${verifyCls.count} 欄`
                      : SUCCESS_STATUSES.has(result.status)
                        ? `韭菜之聲｜${ep} 偷偷埋伏未核對項目提醒`
                        : `韭菜之聲｜${ep} 偷偷埋伏異常（${result.status}）`
  return { title, body: joinBoundedAlertBody([], issueLines, tailLines) }
}

// Minor 2: Notify errors must never trigger the outer catch or rewrite a committed result report.
async function safeNotify(notify, payload) {
  try {
    return await notify(payload)
  } catch (error) {
    return { action: 'notify_failed', error: error?.message ?? String(error) }
  }
}

// ---------------------------------------------------------------- main entry

export async function runWriterPicks(options = {}) {
  const {
    podcastDir = path.resolve(import.meta.dirname, '../..'),
    mode = 'scheduled',
    episode = null,
    beforeSlot = false,
    now: inputNow = null,
    clock = null,
    priorYearCalendar = null,
    checkerToolPath = null,
    dataBuilderPath = null,
    pythonBin = 'python3',
    transport = null,
    env = process.env,
    notify = sendOpsAlert,
    checker = checkResearchMainlineStrategyState,
    retryIntervalMs = 5 * 60_000,
    sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms)),
  } = options
  const nowExplicit = Object.hasOwn(options, 'now') && inputNow != null
  const initialNow = nowExplicit ? (inputNow instanceof Date ? inputNow : new Date(inputNow)) : (clock ? clock() : new Date())
  const getNow = () => (clock ? clock() : (nowExplicit ? initialNow : new Date()))
  const root = fs.realpathSync(podcastDir)
  const initialLocal = taipeiParts(initialNow)
  let effectiveMode = mode
  if (mode === 'scheduled') {
    const decision = writerPicksScheduleAction(initialNow)
    if (decision.action === 'NOT_DUE') {
      return { status: 'NOT_DUE', mode, action: 'NOT_DUE', model_calls: 0, notified: null, result_report: null }
    }
    effectiveMode = decision.action === 'ISSUE' ? 'issue' : 'verify'
  }
  const retryUntilMinute = Object.hasOwn(options, 'retryUntilMinute')
    ? options.retryUntilMinute
    : ((mode === 'scheduled' && effectiveMode === 'issue') ? (21 * 60 + 45) : null)

  async function runAttempt(attemptNow) {
    const attemptLocal = taipeiParts(attemptNow)
    let targetEpisode = episode ?? null
    try {
      const registry = JSON.parse(readRegular(root, 'episode-registry.json').toString('utf8'))
      targetEpisode = normalizeResearchMainlineEpisode(episode ?? registry.active_episode ?? '')
      const regRow = registry.episodes?.[targetEpisode]
      if (mode === 'scheduled' && !episode) {
        if (!regRow || regRow.slot_type !== 'fri' || regRow.air_date !== attemptLocal.date) {
          return {
            status: 'REGISTRY_BLOCKED',
            episode: targetEpisode,
            mode: effectiveMode,
            model_calls: 0,
            errors: [{
              code: 'REGISTRY_BLOCKED',
              field: 'episode-registry.json',
              got: `${targetEpisode} (${regRow?.air_date ?? '無日期'}/${regRow?.slot_type ?? '無型別'})`,
              expected: `${attemptLocal.date} 的週五集`,
              written: `${targetEpisode} (${regRow?.air_date ?? '無日期'}/${regRow?.slot_type ?? '無型別'})`,
              official: `${attemptLocal.date} 的週五集`,
              message: `排程日 ${attemptLocal.date} 與 registry active 集 ${targetEpisode} (${regRow?.air_date ?? '缺'}/${regRow?.slot_type ?? '缺'}) 不符`,
            }],
            unverified: [],
            reminders: [],
          }
        }
      }
      const ledgerState = inspectPublishedAmbushLedger({ podcastDir: root, episode: targetEpisode, checker })
      if (ledgerState.status === 'RECOVERY_REQUIRED') {
        return {
          status: 'RECOVERY_REQUIRED',
          episode: targetEpisode,
          mode: effectiveMode,
          journal_phase: ledgerState.journal_phase,
          model_calls: 0,
          message: `前次發行中斷於 phase=${ledgerState.journal_phase}；請人工核對，不會寫第二份`,
        }
      }
      if (ledgerState.status === 'LEDGER_INVALID') {
        return {
          status: 'LEDGER_INVALID',
          episode: targetEpisode,
          mode: effectiveMode,
          model_calls: 0,
          message: ledgerState.message ?? `正式帳本驗不過（${ledgerState.error_kind ?? 'LEDGER_INVALID'}）`,
          errors: [],
          unverified: [],
          reminders: [],
        }
      }
      if (ledgerState.status === 'ISSUED') {
        let issuedRevision = null
        let issuedDataSource = null
        try {
          const rawIssued = readRegular(root, ledgerState.issuance_ref.path)
          if (rawIssued) {
            const issObj = JSON.parse(rawIssued.toString('utf8'))
            const rev = issObj?.selection_provenance?.revision
            if (Number.isInteger(rev) && rev >= 0) issuedRevision = rev
            const manifestRef = (issObj?.source_refs ?? []).find(r => r?.role === 'AMBUSH_DATA' && path.posix.basename(String(r.path ?? '')) === '6-選股料-0-資料說明.json')
            if (manifestRef?.path && manifestRef?.sha256) {
              const closeDate = path.posix.basename(path.posix.dirname(manifestRef.path))
              let manifestObj = null
              try {
                const rawM = readRegular(root, manifestRef.path)
                if (rawM) manifestObj = JSON.parse(rawM.toString('utf8').replace(/^\uFEFF/u, ''))
              } catch { /* fallback to sidecar generated_at */ }
              issuedDataSource = lookupAmbushDataSource(root, targetEpisode, closeDate, manifestObj, manifestRef.sha256)
            }
          }
        } catch { /* keep null if unreadable */ }
        // m4: Check if a newer round arrived after issuance; remind without altering the ledger.
        const reminders = []
        let postIssueRevision = null
        try {
          const latest = loadLatestDriveRound(root, targetEpisode)
          if (latest.revision != null && issuedRevision != null && latest.revision > issuedRevision) {
            postIssueRevision = latest.revision
            reminders.push(`已入帳（r${issuedRevision}）後又收到新一輪 r${latest.revision}，已鎖定不改帳，請人工確認。`)
          }
        } catch { /* best-effort reminder */ }
        return {
          status: 'ALREADY_ISSUED',
          episode: targetEpisode,
          revision: issuedRevision,
          post_issue_revision: postIssueRevision,
          mode: effectiveMode,
          ...(ledgerState.via ? { via: ledgerState.via } : {}),
          ...(issuedDataSource ? { data_source: issuedDataSource } : {}),
          issuance_ref: ledgerState.issuance_ref,
          reminders,
          model_calls: 0,
          written: false,
          _alert_if_post_issue: postIssueRevision != null,
        }
      }

      // Review 4 N4: Check already-issued BEFORE rejecting pre-21:05 manual --issue.
      let earlyManualIssue = false
      if (mode === 'issue') {
        const isBeforeIssueSlot = Boolean(regRow?.air_date) && (
          attemptLocal.date < regRow.air_date
          || (attemptLocal.date === regRow.air_date && attemptLocal.minute < 21 * 60 + 5)
        )
        if (isBeforeIssueSlot && !beforeSlot) {
          return {
            status: 'BEFORE_ISSUE_SLOT',
            episode: targetEpisode,
            mode: 'issue',
            model_calls: 0,
            message: '還沒到入帳時間（21:05），現在只能核對',
            errors: [{
              code: 'BEFORE_ISSUE_SLOT',
              field: '執行時段',
              got: `${attemptLocal.date} ${attemptLocal.hm}`,
              expected: `${regRow.air_date} 21:05 之後`,
              written: `${attemptLocal.date} ${attemptLocal.hm}`,
              official: `${regRow.air_date} 21:05 之後`,
              message: '還沒到入帳時間（21:05），現在只能核對',
            }],
            unverified: [],
            reminders: [],
          }
        }
        earlyManualIssue = Boolean(beforeSlot && isBeforeIssueSlot)
      }

      const verified = await verifyWriterPicks({
        podcastDir: root,
        episode: targetEpisode,
        now: attemptNow,
        priorYearCalendar,
        checkerToolPath,
        dataBuilderPath,
        pythonBin,
        env,
      })
      if (!verified.ok) {
        return {
          status: verified.status,
          episode: verified.episode,
          revision: verified.revision ?? null,
          mode: effectiveMode,
          ...(verified.data_source ? { data_source: verified.data_source } : {}),
          model_calls: 0,
          errors: verified.errors,
          unverified: verified.unverified ?? [],
          reminders: verified.reminders ?? [],
        }
      }

      if (effectiveMode === 'verify') {
        // m3: Remind at 20:10 if owner approval is still 還沒 (18:30 stays silent).
        const shouldRemindOwner = verified.parsed.owner_approved === false && attemptLocal.minute >= 20 * 60
        return {
          status: 'VERIFIED_OK',
          episode: verified.episode,
          revision: verified.revision,
          mode: effectiveMode,
          ...(verified.data_source ? { data_source: verified.data_source } : {}),
          model_calls: 0,
          owner_approved: verified.parsed.owner_approved,
          execution: verified.execution,
          close_dates: verified.close_dates,
          unverified: verified.unverified,
          reminders: verified.reminders,
          _should_alert: Boolean(verified.unverified?.length || shouldRemindOwner),
        }
      }

      if (!verified.parsed.owner_approved) {
        return {
          status: 'OWNER_APPROVAL_PENDING',
          episode: verified.episode,
          revision: verified.revision,
          mode: effectiveMode,
          ...(verified.data_source ? { data_source: verified.data_source } : {}),
          model_calls: 0,
          unverified: verified.unverified,
          reminders: verified.reminders,
          message: '本人說好為「還沒」，核對已過但不發行。',
        }
      }

      const committed = commitWriterPicksIssuance({ podcastDir: root, verified, now: getNow(), clock: getNow, checker })
      return {
        ...committed,
        revision: verified.revision,
        mode: effectiveMode,
        ...(verified.data_source ? { data_source: verified.data_source } : {}),
        ...(earlyManualIssue ? { early_manual_issue: true } : {}),
        model_calls: 0,
        execution: verified.execution,
        close_dates: verified.close_dates,
        unverified: verified.unverified,
        reminders: verified.reminders,
        _should_alert: Boolean(!SUCCESS_STATUSES.has(committed.status) || verified.unverified?.length),
      }
    } catch (error) {
      // M2: Uncaught exceptions must overwrite any stale "過了" result report and alert!
      return {
        status: 'EXCEPTION',
        episode: targetEpisode ?? 'unknown',
        mode: effectiveMode,
        model_calls: 0,
        message: error?.message ?? String(error),
        errors: [],
        unverified: [],
        reminders: [],
      }
    }
  }

  // Minor 3: On 21:10 scheduled issue runs, retry retryable failures every 5 minutes up to 21:45.
  let attempts = 0
  let finalResult = null
  const intervalMinutes = Math.max(1, Math.ceil(retryIntervalMs / 60_000))
  while (true) {
    attempts += 1
    finalResult = await runAttempt(getNow())
    if (
      effectiveMode !== 'issue'
      || retryUntilMinute === null
      || !RETRYABLE_ISSUE_STATUSES.has(finalResult.status)
    ) break
    const curMin = taipeiParts(getNow()).minute
    if (curMin + intervalMinutes > retryUntilMinute) break
    await sleep(retryIntervalMs)
  }

  const shouldAlert = finalResult.status === 'ALREADY_ISSUED'
    ? Boolean(finalResult._alert_if_post_issue)
    : finalResult.status === 'VERIFIED_OK' || finalResult.status === 'ISSUED'
      ? Boolean(finalResult._should_alert)
      : true
  const out = { ...finalResult, attempts }
  delete out._alert_if_post_issue
  delete out._should_alert
  const reportNow = getNow()
  const reportLocal = taipeiParts(reportNow)
  if (
    !SUCCESS_STATUSES.has(out.status)
    && out.episode
    && /^ep[1-9]\d*$/u.test(out.episode)
    && (
      effectiveMode === 'issue'
      || out.status === 'RECOVERY_REQUIRED'
      || out.status === 'LOCKED'
      || out.status === 'DATA_UNAVAILABLE'
      || out.status === 'EXCEPTION'
      || out.status === 'BEFORE_ISSUE_SLOT'
    )
  ) {
    const rerunFlag = reportLocal.minute >= 21 * 60 + 5 ? '--issue' : '--verify'
    out.manual_rerun_command = `node podcast/tools/run-research-mainline-writer-picks.mjs ${rerunFlag} --episode ${out.episode}`
  }

  let resultReport = null
  try {
    if (out.episode && /^ep[1-9]\d*$/u.test(out.episode)) {
      resultReport = writeAmbushResultReport(root, out, reportNow)
    }
  } catch { /* best-effort report */ }
  let alert = null
  /** @type {any[]} */
  let newlyReportedIssues = []
  if (shouldAlert) {
    if (effectiveMode === 'verify' && out.status === 'VERIFY_FAILED' && Array.isArray(out.errors) && out.errors.length > 0 && out.revision != null && out.episode && /^ep[1-9]\d*$/u.test(out.episode)) {
      const fullCls = classifyAmbushErrors(out.errors)
      const notifiedKeys = readNotifiedAmbushIssueKeys(root, out.episode, out.revision)
      const unseenIssues = filterUnnotifiedAmbushIssues(fullCls.issues, notifiedKeys)
      if (unseenIssues.length > 0 || out.unverified?.length) {
        newlyReportedIssues = unseenIssues
        alert = formatWriterPicksAlert({ ...out, errors: unseenIssues }, reportNow)
      }
    } else {
      alert = formatWriterPicksAlert(out, reportNow)
    }
  }
  const notified = alert ? await safeNotify(notify, { podcastDir: root, ...alert, env, now: reportNow, transport, once: true }) : null
  if (notified && newlyReportedIssues.length > 0 && ISSUE_LEDGER_RECORD_ACTIONS.has(notified.action)) {
    try {
      recordNotifiedAmbushIssueKeys(root, out.episode, out.revision, newlyReportedIssues, reportNow)
    } catch { /* best-effort ledger update */ }
  }
  return { ...out, result_report: resultReport, notified }
}
