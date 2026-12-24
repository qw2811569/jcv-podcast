// Writer-picks verifier driver, ambush-data preparer, card reminder checker,
// writer-readable result reporter, crash-safe v4 issuer, and Telegram notifier.
// Parsing & the 6 verification checks are delegated to JP-90's Python tool
// (ambush-picks-v1.0.1.py with --全套); market/data prep is delegated to build-ambush-data.py.
// ZERO model, launcher, or research-mainline-job imports.
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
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
  loadResearchMainlinePolicyLineage,
} from './research-mainline-lineage.mjs'
import { SETTLEMENT_LOCK, WRITER_PICKS_ROOT, jobPaths } from './research-mainline-inspect.mjs'
import { confirmedDualMarketClosure } from './market-closure.mjs'
import { readArchivedHolidaySchedule } from './twse-holiday-calendar.mjs'
import { checkProposedMainlineIndex, checkResearchMainlineStrategyState } from '../check-research-mainline-strategy.mjs'
import { sendOpsAlert } from '../send-ops-alert.mjs'

// Single string literals so deploy/check-runtime-closure.py can resolve them cleanly.
export const DEFAULT_AMBUSH_CHECKER_REL = 'app-tools/ambush-picks/ambush-picks-v1.0.1.py'
export const DEFAULT_AMBUSH_DATA_BUILDER_REL = 'tools/build-ambush-data.py'
export const AMBUSH_DATA_DIR_REL = 'data/ambush-data'
export const AMBUSH_RESULTS_DIR_REL = 'data/ambush-results'

export function verifierToolCopyRel(episode, selectionDate) {
  return `${episode}/research-mainline-verifier-tool-${selectionDate}.py`
}

const ROUND_NAMES = ['broadcast-script.md', 'title-and-description.md', 'candidate-review.md']
const STOCK_CODE_RE = /^\d{4,6}[A-Z]?$/u
const REQUIRED_DATA_KEYS = ['market', 'events', 'financials']
const SUCCESS_STATUSES = new Set(['NOT_DUE', 'VERIFIED_OK', 'ISSUED', 'ALREADY_ISSUED'])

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
  const d = new Date(`${validateResearchMainlineDate(iso)}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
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
  const err = new Error(`交易日曆未涵蓋 ${year} 年，且沒有封存的同年度官方休市表`)
  err.code = 'CALENDAR_YEAR_NOT_COVERED'
  throw err
}

function lastTradingDayInWeek(weekDate, calendar, priorYearCalendar) {
  const monday = researchMainlineWeekMonday(weekDate)
  for (let offset = 4; offset >= 0; offset -= 1) {
    const day = addCalendarDays(monday, offset)
    const year = Number(day.slice(0, 4))
    const cal = calendarForYear(year, calendar, priorYearCalendar)
    if (isResearchMainlineTradingDay(cal, day) && !confirmedDualMarketClosure(day)) return day
  }
  const friday = researchMainlineWeekFriday(weekDate)
  throw new Error(`${monday}–${friday} 整週休市，找不到最後交易日`)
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
    const entries = (receipt.files ?? []).filter(f => f?.name === name)
    if (entries.length !== 1) {
      return {
        ok: false,
        status: 'ROUND_INCOMPLETE',
        code: 'ROUND_INCOMPLETE',
        revision: target.revision,
        latest_revision: latestRevision,
        message: `${roundLabel} 缺或重複 ${name}${fallbackNote}`,
      }
    }
    const row = entries[0]
    const fileRel = `${roundRel}/${name}`
    let raw
    try { raw = readRegular(root, fileRel) } catch (error) {
      return {
        ok: false,
        status: 'ROUND_INCOMPLETE',
        code: 'ROUND_INCOMPLETE',
        revision: target.revision,
        latest_revision: latestRevision,
        message: `${roundLabel} 的 ${name} 無法讀取${fallbackNote}：${error.message}`,
      }
    }
    if (!raw || raw.length !== row.bytes || sha(raw) !== row.sha256) {
      return {
        ok: false,
        status: 'ROUND_INCOMPLETE',
        code: 'ROUND_INCOMPLETE',
        revision: target.revision,
        latest_revision: latestRevision,
        message: `${roundLabel} 的 ${name} 大小或 SHA-256 與 receipt.json 不符${fallbackNote}`,
      }
    }
    files[name] = raw
    refs[name] = { path: fileRel, sha256: row.sha256, bytes: row.bytes }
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
    if (entry.name.startsWith('.')) continue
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

export function verifyAmbushDataManifest(dataAbs, dataRel) {
  const manifestPath = path.join(dataAbs, '6-選股料-0-資料說明.json')
  if (!fs.existsSync(manifestPath) || fs.lstatSync(manifestPath).isSymbolicLink() || !fs.statSync(manifestPath).isFile()) {
    return { ok: false, files: [], missing: ['6-選股料-0-資料說明.json'], reason: '缺少 6-選股料-0-資料說明.json' }
  }
  let manifest
  try {
    manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8').replace(/^\uFEFF/u, ''))
  } catch (error) {
    return { ok: false, files: [], missing: ['6-選股料-0-資料說明.json'], reason: `資料說明檔 JSON 無效：${error.message}` }
  }
  if (!manifest || manifest.schema !== 'ambush-data/v1' || !manifest.files || typeof manifest.files !== 'object') {
    return { ok: false, files: [], missing: ['6-選股料-0-資料說明.json'], reason: '資料說明檔 schema 不是 ambush-data/v1 或缺 files' }
  }
  const missing = []
  for (const key of REQUIRED_DATA_KEYS) {
    const entry = manifest.files[key]
    if (!entry?.name || typeof entry.sha256 !== 'string') {
      missing.push(key)
      continue
    }
    if (path.basename(entry.name) !== entry.name) {
      return { ok: false, files: [], missing: [entry.name], reason: `資料說明檔檔名不合法：${entry.name}` }
    }
    const fileAbs = path.join(dataAbs, entry.name)
    if (!fs.existsSync(fileAbs) || fs.lstatSync(fileAbs).isSymbolicLink() || !fs.statSync(fileAbs).isFile()) {
      missing.push(entry.name)
      continue
    }
    const actualSha = sha(fs.readFileSync(fileAbs))
    if (actualSha !== entry.sha256.toLowerCase()) {
      return { ok: false, files: [], missing: [], reason: `${entry.name} SHA-256 不符（實際 ${actualSha.slice(0, 12)}，說明 ${entry.sha256.slice(0, 12)}）` }
    }
  }
  if (missing.length) {
    return { ok: false, files: [], missing, reason: `缺少必要選股料檔案：${missing.join('、')}` }
  }
  // Optional news file: if present on disk, its SHA must match manifest.
  const newsEntry = manifest.files.news
  if (newsEntry?.name && typeof newsEntry.sha256 === 'string' && path.basename(newsEntry.name) === newsEntry.name) {
    const newsAbs = path.join(dataAbs, newsEntry.name)
    if (fs.existsSync(newsAbs)) {
      if (fs.lstatSync(newsAbs).isSymbolicLink() || !fs.statSync(newsAbs).isFile()) {
        return { ok: false, files: [], missing: [], reason: `${newsEntry.name} 不是安全一般檔案` }
      }
      const actualSha = sha(fs.readFileSync(newsAbs))
      if (actualSha !== newsEntry.sha256.toLowerCase()) {
        return { ok: false, files: [], missing: [], reason: `${newsEntry.name} SHA-256 不符` }
      }
    }
  }
  const files = listRegularFilesRecursive(dataAbs, dataRel)
  return { ok: true, files, manifest, missing: [], reason: null }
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

export function ensureAmbushData({
  podcastDir,
  episode,
  selectionDate = null,
  closeDate,
  calendarAbs = null,
  dataBuilderPath = null,
  pythonBin = 'python3',
  env = process.env,
}) {
  const root = fs.realpathSync(podcastDir)
  const dataRel = `${AMBUSH_DATA_DIR_REL}/${closeDate}`
  const dataAbs = contained(root, dataRel)
  const readyRel = `${WRITER_PICKS_ROOT}/${episode}/ambush-data-ready-${closeDate}.json`
  const readyAbs = contained(root, readyRel)

  // m1: Reuse existing folder ONLY when manifest SHA-256 verification passes.
  if (fs.existsSync(dataAbs)) {
    const checked = verifyAmbushDataManifest(dataAbs, dataRel)
    if (checked.ok) {
      if (!fs.existsSync(readyAbs)) {
        atomicWrite(readyAbs, jsonBytes({ close_date: closeDate, built_at: new Date().toISOString(), files: checked.files, reused_existing: true }))
      }
      return { ok: true, dir_rel: dataRel, dir_abs: dataAbs, files: checked.files, reused: true }
    }
  }

  // M3: Never regenerate or overwrite an ambush-data date already pinned by an issuance.
  const pinnedBy = isAmbushDataDatePinned(root, closeDate)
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
  fs.mkdirSync(dataAbs, { recursive: true })
  fs.mkdirSync(cacheDirAbs, { recursive: true })
  const builderArgs = [
    '-I', builderAbs,
    '--air-date', airDate,
    '--out', dataAbs,
    '--episode', episode.toUpperCase(),
    '--cache-dir', cacheDirAbs,
    ...(calendarAbs ? ['--holidays', calendarAbs] : []),
  ]
  const run = spawnSync(pythonBin, builderArgs, {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
    timeout: 10 * 60_000,
    env: { ...env, PYTHONDONTWRITEBYTECODE: '1' },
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
  const builtCheck = verifyAmbushDataManifest(dataAbs, dataRel)
  if (!builtCheck.ok) {
    return {
      ok: false,
      status: 'DATA_UNAVAILABLE',
      code: 'DATA_UNAVAILABLE',
      message: `料抓不到、沒核對（${dataRel} 產生後未通過說明檔雜湊檢查：${builtCheck.reason}；這不是寫稿端寫錯）`,
    }
  }
  atomicWrite(readyAbs, jsonBytes({ close_date: closeDate, built_at: new Date().toISOString(), files: builtCheck.files }))
  return { ok: true, dir_rel: dataRel, dir_abs: dataAbs, files: builtCheck.files, reused: false }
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

export function runAmbushPicksChecker({
  podcastDir,
  dataDirAbs,
  reviewAbs,
  scriptAbs,
  checkerToolPath = null,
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

  const args = [
    '-I', toolAbs, '檢查',
    '--data', dataDirAbs,
    '--review', reviewAbs,
    '--script', scriptAbs,
    '--全套',
    '--json',
  ]
  const run = spawnSync(pythonBin, args, {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
    timeout: 60_000,
    env: { ...env, PYTHONDONTWRITEBYTECODE: '1' },
  })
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
  // v1.0.1 full-data / self-reported guards (fix-3-tool.md section 4)
  if (Object.hasOwn(payload, 'full_data') && payload.full_data !== true) {
    const missingList = Array.isArray(payload.missing) && payload.missing.length ? payload.missing.join('、') : '未知'
    return {
      ok: false,
      status: 'DATA_UNAVAILABLE',
      code: 'DATA_UNAVAILABLE',
      tool_ref: toolRef,
      errors: [{
        code: 'DATA_UNAVAILABLE',
        field: '全套選股料',
        got: `full_data=${payload.full_data}（缺：${missingList}）`,
        expected: 'full_data=true（正式機一律需全套料）',
        written: `缺：${missingList}`,
        official: '全套選股料齊全',
        message: `選股料不齊（缺：${missingList}），正式機不放行`,
      }],
      unverified,
    }
  }
  if (Array.isArray(payload.self_reported) && payload.self_reported.length > 0) {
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
  if (!RESEARCH_MAINLINE_V4_PICKER_CHANNELS.includes(parsed.picker_channel) || !parsed.picker_model) {
    const rawGot = !parsed.picker_channel && !parsed.picker_model
      ? '（空白）'
      : !parsed.picker_model
        ? parsed.picker_channel
        : `${parsed.picker_channel}，${parsed.picker_model}`
    return {
      ok: false,
      status: 'VERIFY_FAILED',
      code: 'VERIFY_FAILED',
      tool_ref: toolRef,
      errors: [{
        code: 'FORMAT',
        field: '誰選的',
        got: rawGot,
        expected: '寫稿對話，模型名 或 排程任務，模型名',
        written: rawGot,
        official: '寫稿對話，模型名 或 排程任務，模型名',
        message: '欄位「誰選的」必須填「寫稿對話」或「排程任務」並附上模型名（例如：寫稿對話，claude-sonnet）',
      }],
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
    unverified,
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
      if (!scriptRoundMatches(cardData.scriptRound, revision)) {
        return {
          present: true,
          matchedRound: false,
          cardRevision: dir.revision,
          scriptRound: cardData.scriptRound ?? null,
          ambushCodes: [],
          reminder: `圖卡 ${dir.name} 的 scriptRound=${cardData.scriptRound ?? '缺'} 與本輪 r${revision} 不同，只提醒不擋`,
        }
      }
      const series = Array.isArray(cardData.series) ? cardData.series : []
      const whofirst = series.find(s => s?.key === 'whofirst')
      const nextRows = Array.isArray(whofirst?.data?.next) ? whofirst.data.next : []
      const ambushCodes = [...new Set(
        nextRows
          .filter(item => {
            const pos = String(item?.pos ?? '').trim()
            return pos === '偷偷埋伏' || pos.includes('偷偷埋伏')
          })
          .flatMap(extractCodesFromCardItem),
      )].sort()
      let reminder = null
      if (Array.isArray(expectedStockIds)) {
        const selectedSorted = [...new Set(expectedStockIds.map(String))].sort()
        if (JSON.stringify(ambushCodes) !== JSON.stringify(selectedSorted)) {
          reminder = `圖卡 ${dir.name}（scriptRound=${cardData.scriptRound}）偷偷埋伏代號「${ambushCodes.join('、') || '空'}」與本輪入選「${selectedSorted.join('、') || '空'}」不一致，只提醒不擋`
        }
      }
      return {
        present: true,
        matchedRound: true,
        cardRevision: dir.revision,
        scriptRound: cardData.scriptRound,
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
      errors: [{ code: 'POLICY_NOT_V4', field: 'active_policy_ref', got: effective.ref.version, expected: 'research-mainline-shadow-v4', written: effective.ref.version, official: 'research-mainline-shadow-v4', message: `${episode} 生效的是 ${effective.ref.version}，不是 v4` }],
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

  const data = ensureAmbushData({
    podcastDir: root,
    episode,
    selectionDate,
    closeDate: closeDates.current_close_date,
    calendarAbs: contained(root, paths.calendar),
    dataBuilderPath,
    pythonBin,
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

  const reviewAbs = contained(root, round.refs['candidate-review.md'].path)
  const scriptAbs = contained(root, round.refs['broadcast-script.md'].path)
  const checked = runAmbushPicksChecker({
    podcastDir: root,
    dataDirAbs: data.dir_abs,
    reviewAbs,
    scriptAbs,
    checkerToolPath,
    pythonBin,
    env,
  })
  if (!checked.ok) {
    return {
      ok: false,
      status: checked.status,
      episode,
      selection_date: selectionDate,
      revision: round.revision,
      execution,
      close_dates: closeDates,
      round,
      data,
      tool_ref: checked.tool_ref ?? null,
      errors: checked.errors,
      unverified: checked.unverified,
      reminders: [],
    }
  }
  if (checked.data_meta?.last_close_date && checked.data_meta.last_close_date !== closeDates.current_close_date) {
    return {
      ok: false,
      status: 'DATA_UNAVAILABLE',
      episode,
      selection_date: selectionDate,
      revision: round.revision,
      execution,
      close_dates: closeDates,
      round,
      data,
      tool_ref: checked.tool_ref,
      errors: [{
        code: 'DATA_UNAVAILABLE',
        field: `選股料 ${closeDates.current_close_date}`,
        got: checked.data_meta.last_close_date,
        expected: closeDates.current_close_date,
        written: checked.data_meta.last_close_date,
        official: closeDates.current_close_date,
        message: `料日期不符、沒核對（料是 ${checked.data_meta.last_close_date}，應為 ${closeDates.current_close_date}；這不是寫稿端寫錯）`,
      }],
      unverified: [],
      reminders: [],
    }
  }

  const parsed = checked.parsed
  // M1: Dry-build the exact candidate v4 issuance during 18:30 / 20:10 verify so
  // nothing that passes verify can unexpectedly fail validateResearchMainlineIssuance at 21:10.
  const toolCopyRel = verifierToolCopyRel(episode, selectionDate)
  const previewSourceRefs = [
    { role: 'CANDIDATE_REVIEW', path: round.refs['candidate-review.md'].path, sha256: round.refs['candidate-review.md'].sha256 },
    { role: 'BROADCAST_SCRIPT', path: round.refs['broadcast-script.md'].path, sha256: round.refs['broadcast-script.md'].sha256 },
    { role: 'DELIVERY_RECEIPT', path: round.receipt_ref.path, sha256: round.receipt_ref.sha256 },
    { role: 'CALENDAR', path: paths.calendar, sha256: calendar.sha256 },
    { role: 'VERIFIER_TOOL', path: toolCopyRel, sha256: checked.tool_ref.sha256 },
    ...data.files.map(file => ({ role: 'AMBUSH_DATA', path: file.path, sha256: file.sha256 })),
  ]
  const previewSequence = index.entries.filter(e => e.cohort_kind === 'WEEKLY').length + 1
  const previewParsed = parsed.owner_approved
    ? parsed
    : { ...parsed, owner_approved_at: `${selectionDate} 00:00` }
  try {
    const previewIssuance = buildV4Issuance({
      episode,
      sequence: previewSequence,
      selectionDate,
      issuedAt: `${selectionDate}T21:10:00+08:00`,
      policyRef: effective.ref,
      execution,
      parsed: previewParsed,
      revision: round.revision,
      receivedAt: round.received_at,
      issuedAtInferred: false,
      verifierToolSha256: checked.tool_ref.sha256,
      sourceRefs: previewSourceRefs,
    })
    validateResearchMainlineIssuance(previewIssuance, { policy: effective.policy, calendar })
  } catch (error) {
    return {
      ok: false,
      status: 'VERIFY_FAILED',
      episode,
      selection_date: selectionDate,
      revision: round.revision,
      execution,
      close_dates: closeDates,
      round,
      data,
      tool_ref: checked.tool_ref,
      errors: [{
        code: 'FORMAT',
        field: '發行檔規則驗證',
        got: '未通過 v4 發行檢查',
        expected: error.message,
        written: '未通過 v4 發行檢查',
        official: error.message,
        message: `發行檔規則驗證未過：${error.message}`,
      }],
      unverified: checked.unverified,
      reminders: [],
    }
  }

  const expectedStockIds = parsed.picks.map(p => p.stock_id)
  const cardCheck = inspectReceivedCardsForRound(root, episode, round.revision, expectedStockIds)
  const reminders = cardCheck.reminder ? [cardCheck.reminder] : []

  return {
    ok: true,
    status: 'VERIFIED_OK',
    episode,
    selection_date: selectionDate,
    revision: round.revision,
    execution,
    close_dates: closeDates,
    effective,
    calendar,
    index,
    index_raw: indexRaw,
    paths,
    round,
    data,
    tool_ref: checked.tool_ref,
    tool_bytes: checked.tool_bytes,
    parsed,
    card_check: cardCheck,
    errors: [],
    unverified: checked.unverified,
    reminders,
    warnings: fourWeekReviewDebt(index, index.entries.filter(e => e.cohort_kind === 'WEEKLY').length + 1).warnings,
  }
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
  checker = checkResearchMainlineStrategyState,
}) {
  const root = fs.realpathSync(podcastDir)
  const { episode, selection_date: selectionDate, paths, round, parsed, data, tool_ref: toolRef, tool_bytes: toolBytes, calendar, effective, execution } = verified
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

  const local = taipeiParts(now)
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
      at: now.toISOString(),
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
  if (result?.status !== 'VERIFY_FAILED' || !Array.isArray(result.errors)) return false
  return result.errors.some(err => {
    if (String(err?.code ?? '') !== 'FORMAT') return false
    const field = String(err.field ?? '')
    const got = String(err.got ?? err.written ?? '')
    if (field === '## 偷偷埋伏' && /^找到\s*0\s*段/u.test(got)) return true
    const text = `${field} ${got} ${err.expected ?? err.official ?? ''}`
    return /偷偷埋伏/u.test(text) && /沒|缺|找不|無|missing/iu.test(text)
  })
}

export function formatAmbushResultMarkdown(result, now = new Date()) {
  const local = taipeiParts(now)
  const ep = String(result.episode ?? '').toUpperCase() || '未知集數'
  const roundLabel = result.revision != null ? `r${result.revision}` : '尚未收到'
  const modeLabel = result.mode === 'issue' ? '發行入帳（21:05 後）' : '核對（不發行）'
  let outcomeLabel = '沒過'
  let ledgerLabel = '未入帳'
  if (result.status === 'ISSUED') {
    outcomeLabel = '過了'
    ledgerLabel = `已發行入帳（${result.issuance_ref?.path ?? 'issuance.json'}）`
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
  } else if (result.status === 'DATA_UNAVAILABLE') {
    outcomeLabel = '料抓不到、沒核對'
    ledgerLabel = '未入帳（這不是寫稿端寫錯，程式問題）'
  } else if (result.status === 'NO_DRAFT_RECEIVED') {
    outcomeLabel = '還沒交稿'
    ledgerLabel = '未入帳'
  } else if (result.status === 'ROUND_INCOMPLETE') {
    outcomeLabel = '最新輪次沒收齊'
    ledgerLabel = '未入帳（不用舊輪代替）'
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
      lines.push(`- [${code}] 欄位「${field}」：寫了「${got}」／應該「${expected}」`)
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

export function formatWriterPicksAlert(result) {
  const ep = String(result.episode ?? '').toUpperCase() || '未知集數'
  const roundTag = result.revision != null ? ` r${result.revision}` : ''
  const lines = []
  if (result.errors?.length) {
    for (const err of result.errors) {
      const code = err.code ?? 'FORMAT'
      const field = err.field ?? code
      const got = err.got ?? err.written ?? '—'
      const expected = err.expected ?? err.official ?? '—'
      lines.push(`${ep}${roundTag}｜[${code}] ${field}｜寫了：${got}｜應該：${expected}`)
    }
  } else if (result.status === 'OWNER_APPROVAL_PENDING') {
    lines.push(`${ep}${roundTag}｜本人說好｜寫了：還沒｜應該：本人確認時間（21:10 核對已過但未入帳，請本人確認後補時間重交）`)
  } else if (result.status === 'VERIFIED_OK' && result.owner_approved === false) {
    lines.push(`${ep}${roundTag}｜本人說好｜寫了：還沒｜應該：21:10 前請本人確認並補時間重交，否則不會自動入帳`)
  } else if (result.status === 'ALREADY_ISSUED' && result.post_issue_revision != null) {
    lines.push(`${ep}｜已入帳（r${result.revision ?? '?'}）後又收到新一輪 r${result.post_issue_revision}｜已鎖定不改帳，請人工確認是否需要更正`)
  } else if (!SUCCESS_STATUSES.has(result.status)) {
    lines.push(`${ep}${roundTag}｜狀態：${result.status}｜原因：${result.message ?? '請人工檢查狀態與日誌'}`)
  }
  if (result.unverified?.length) {
    for (const item of result.unverified) {
      lines.push(`${ep}${roundTag}｜未核對項目｜${item}`)
    }
  }
  if (!lines.length) return null
  const title = result.status === 'DATA_UNAVAILABLE'
    ? `韭菜之聲｜${ep} 偷偷埋伏料抓不到（沒核對）`
    : result.status === 'OWNER_APPROVAL_PENDING'
      ? `韭菜之聲｜${ep} 偷偷埋伏核對過了，但還沒說好（未入帳）`
      : result.status === 'VERIFIED_OK' && result.owner_approved === false
        ? `韭菜之聲｜${ep} 偷偷埋伏核對過了，提醒補「本人說好」`
        : result.status === 'ALREADY_ISSUED' && result.post_issue_revision != null
          ? `韭菜之聲｜${ep} 已入帳後又收到新一輪 r${result.post_issue_revision}`
          : isMissingAmbushSectionResult(result)
            ? `韭菜之聲｜${ep} 沒交「偷偷埋伏」這一段`
            : SUCCESS_STATUSES.has(result.status)
              ? `韭菜之聲｜${ep} 偷偷埋伏未核對項目提醒`
              : `韭菜之聲｜${ep} 偷偷埋伏異常（${result.status}）`
  return { title, body: lines.join('\n') }
}

// ---------------------------------------------------------------- main entry

export async function runWriterPicks({
  podcastDir = path.resolve(import.meta.dirname, '../..'),
  mode = 'scheduled',
  episode = null,
  now = new Date(),
  priorYearCalendar = null,
  checkerToolPath = null,
  dataBuilderPath = null,
  pythonBin = 'python3',
  transport = null,
  env = process.env,
  notify = sendOpsAlert,
  checker = checkResearchMainlineStrategyState,
} = {}) {
  const root = fs.realpathSync(podcastDir)
  const local = taipeiParts(now)
  let effectiveMode = mode
  if (mode === 'scheduled') {
    const decision = writerPicksScheduleAction(now)
    if (decision.action === 'NOT_DUE') {
      return { status: 'NOT_DUE', mode, action: 'NOT_DUE', model_calls: 0, notified: null, result_report: null }
    }
    effectiveMode = decision.action === 'ISSUE' ? 'issue' : 'verify'
  }

  let targetEpisode = episode ?? null
  try {
    const registry = JSON.parse(readRegular(root, 'episode-registry.json').toString('utf8'))
    targetEpisode = normalizeResearchMainlineEpisode(episode ?? registry.active_episode ?? '')
    if (mode === 'scheduled' && !episode) {
      const regRow = registry.episodes?.[targetEpisode]
      if (!regRow || regRow.slot_type !== 'fri' || regRow.air_date !== local.date) {
        const blocked = {
          status: 'REGISTRY_BLOCKED',
          episode: targetEpisode,
          mode: effectiveMode,
          model_calls: 0,
          errors: [{
            code: 'REGISTRY_BLOCKED',
            field: 'episode-registry.json',
            got: `${targetEpisode} (${regRow?.air_date ?? '無日期'}/${regRow?.slot_type ?? '無型別'})`,
            expected: `${local.date} 的週五集`,
            written: `${targetEpisode} (${regRow?.air_date ?? '無日期'}/${regRow?.slot_type ?? '無型別'})`,
            official: `${local.date} 的週五集`,
            message: `排程日 ${local.date} 與 registry active 集 ${targetEpisode} (${regRow?.air_date ?? '缺'}/${regRow?.slot_type ?? '缺'}) 不符`,
          }],
          unverified: [],
          reminders: [],
        }
        const resultReport = writeAmbushResultReport(root, blocked, now)
        const alert = formatWriterPicksAlert(blocked)
        const notified = alert ? await notify({ podcastDir: root, ...alert, env, now, transport, once: true }) : null
        return { ...blocked, result_report: resultReport, notified }
      }
    }
    const index = validateResearchMainlineIndex(JSON.parse(readRegular(root, CANONICAL_RESEARCH_MAINLINE_INDEX).toString('utf8')))
    const existingJournalRaw = readRegular(root, `${WRITER_PICKS_ROOT}/${targetEpisode}/commit-journal.json`)
    const existingEntry = index.entries.find(e => e.episode === targetEpisode)
    if (existingJournalRaw) {
      let phase = 'CORRUPT'
      try { phase = JSON.parse(existingJournalRaw.toString('utf8')).phase } catch { /* keep CORRUPT */ }
      if (!['COMMITTED', 'ROLLED_BACK'].includes(phase)) {
        const recovery = {
          status: 'RECOVERY_REQUIRED',
          episode: targetEpisode,
          mode: effectiveMode,
          journal_phase: phase,
          model_calls: 0,
          message: `前次發行中斷於 phase=${phase}；請人工核對，不會寫第二份`,
        }
        const resultReport = writeAmbushResultReport(root, recovery, now)
        const alert = formatWriterPicksAlert(recovery)
        const notified = alert ? await notify({ podcastDir: root, ...alert, env, now, transport, once: true }) : null
        return { ...recovery, result_report: resultReport, notified }
      }
    }
    if (existingEntry?.issuance_ref) {
      checker(root, targetEpisode)
      let issuedRevision = null
      try {
        const rawIssued = readRegular(root, existingEntry.issuance_ref.path)
        if (rawIssued) {
          const rev = JSON.parse(rawIssued.toString('utf8'))?.selection_provenance?.revision
          if (Number.isInteger(rev) && rev >= 0) issuedRevision = rev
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
      const already = {
        status: 'ALREADY_ISSUED',
        episode: targetEpisode,
        revision: issuedRevision,
        post_issue_revision: postIssueRevision,
        mode: effectiveMode,
        issuance_ref: existingEntry.issuance_ref,
        reminders,
        model_calls: 0,
        written: false,
      }
      const resultReport = writeAmbushResultReport(root, already, now)
      const alert = postIssueRevision != null ? formatWriterPicksAlert(already) : null
      const notified = alert ? await notify({ podcastDir: root, ...alert, env, now, transport, once: true }) : null
      return { ...already, result_report: resultReport, notified }
    }

    const verified = await verifyWriterPicks({
      podcastDir: root,
      episode: targetEpisode,
      now,
      priorYearCalendar,
      checkerToolPath,
      dataBuilderPath,
      pythonBin,
      env,
    })
    if (!verified.ok) {
      const out = {
        status: verified.status,
        episode: verified.episode,
        revision: verified.revision ?? null,
        mode: effectiveMode,
        model_calls: 0,
        errors: verified.errors,
        unverified: verified.unverified ?? [],
        reminders: verified.reminders ?? [],
      }
      const resultReport = writeAmbushResultReport(root, out, now)
      const alert = formatWriterPicksAlert(out)
      const notified = alert ? await notify({ podcastDir: root, ...alert, env, now, transport, once: true }) : null
      return { ...out, result_report: resultReport, notified }
    }

    if (effectiveMode === 'verify') {
      const out = {
        status: 'VERIFIED_OK',
        episode: verified.episode,
        revision: verified.revision,
        mode: effectiveMode,
        model_calls: 0,
        owner_approved: verified.parsed.owner_approved,
        execution: verified.execution,
        close_dates: verified.close_dates,
        unverified: verified.unverified,
        reminders: verified.reminders,
      }
      const resultReport = writeAmbushResultReport(root, out, now)
      // m3: Remind at 20:10 if owner approval is still 還沒 (18:30 stays silent).
      const shouldRemindOwner = verified.parsed.owner_approved === false && local.minute >= 20 * 60
      const alert = (verified.unverified?.length || shouldRemindOwner) ? formatWriterPicksAlert(out) : null
      const notified = alert ? await notify({ podcastDir: root, ...alert, env, now, transport, once: true }) : null
      return { ...out, result_report: resultReport, notified }
    }

    if (!verified.parsed.owner_approved) {
      const pending = {
        status: 'OWNER_APPROVAL_PENDING',
        episode: verified.episode,
        revision: verified.revision,
        mode: effectiveMode,
        model_calls: 0,
        unverified: verified.unverified,
        reminders: verified.reminders,
        message: '本人說好為「還沒」，核對已過但不發行。',
      }
      const resultReport = writeAmbushResultReport(root, pending, now)
      const alert = formatWriterPicksAlert(pending)
      const notified = alert ? await notify({ podcastDir: root, ...alert, env, now, transport, once: true }) : null
      return { ...pending, result_report: resultReport, notified }
    }

    const committed = commitWriterPicksIssuance({ podcastDir: root, verified, now, checker })
    const out = {
      ...committed,
      revision: verified.revision,
      mode: effectiveMode,
      model_calls: 0,
      execution: verified.execution,
      close_dates: verified.close_dates,
      unverified: verified.unverified,
      reminders: verified.reminders,
    }
    const resultReport = writeAmbushResultReport(root, out, now)
    let alert = null
    if (!SUCCESS_STATUSES.has(committed.status)) {
      alert = formatWriterPicksAlert(out)
    } else if (verified.unverified?.length) {
      alert = formatWriterPicksAlert(out)
    }
    const notified = alert ? await notify({ podcastDir: root, ...alert, env, now, transport, once: true }) : null
    return { ...out, result_report: resultReport, notified }
  } catch (error) {
    // M2: Uncaught exceptions must overwrite any stale "過了" result report and alert!
    const failed = {
      status: 'EXCEPTION',
      episode: targetEpisode ?? 'unknown',
      mode: effectiveMode,
      model_calls: 0,
      message: error?.message ?? String(error),
      errors: [],
      unverified: [],
      reminders: [],
    }
    let resultReport = null
    try {
      if (targetEpisode && /^ep[1-9]\d*$/u.test(targetEpisode)) {
        resultReport = writeAmbushResultReport(root, failed, now)
      }
    } catch { /* best-effort report */ }
    let notified = null
    try {
      const alert = formatWriterPicksAlert(failed)
      notified = alert ? await notify({ podcastDir: root, ...alert, env, now, transport, once: true }) : null
    } catch { /* best-effort notify */ }
    return { ...failed, result_report: resultReport, notified }
  }
}
