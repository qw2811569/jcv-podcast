#!/usr/bin/env node
/**
 * 自動產生「偷偷埋伏」選股料（6-選股料-*）。只整理官方公開資料，不選股、不排名、不推薦、不叫模型。
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { sha256, ymd } from './lib/market-fetch.mjs'
import { rule, SHARED_RULES } from './lib/shared-rules.mjs'
import { defaultFetcher, saveBytes, UA } from './lib/ambush-data/fetch.mjs'
import {
  addIsoDays,
  compareCodePoint,
  encodeFormBody,
  fileMtimeIso,
  formatTaipeiIso,
  isoWeekday,
  latestQuarterFor,
  parseIsoDateParts,
  parseRocYm,
  pyJsonDumps,
  taipeiDateIso,
  taipeiDateTimeMs,
  validateIsoDate,
} from './lib/ambush-data/format.mjs'
import {
  checkFlowCoverage,
  firstRowDate,
  isRecord,
  latestRowDate,
  parseJsonUtf8,
  parseMopsConfHtml,
  parseMopsIncHtml,
  parseTpexDisposalRows,
  parseTpexInsti,
  parseTpexQuotes,
  parseTwseExDone,
  parseTwseHolidays,
  parseTwseMiIndex,
  parseTwsePunishDate,
  parseTwsePunishRows,
  parseTwseT86,
  twseDateField,
  validMopsIncHtml,
  verifyMopsConfPeriod,
  verifyMopsIncPeriod,
} from './lib/ambush-data/parsers.mjs'
import { assembleOutputs, markSourceFailed, Q_LABEL } from './lib/ambush-data/tables.mjs'

/**
 * @typedef {import('./lib/ambush-data/fetch.mjs').FetcherFn} FetcherFn
 * @typedef {import('./lib/ambush-data/parsers.mjs').QuoteEntry} QuoteEntry
 * @typedef {import('./lib/ambush-data/parsers.mjs').FlowEntry} FlowEntry
 * @typedef {import('./lib/ambush-data/parsers.mjs').IncEntry} IncEntry
 * @typedef {import('./lib/ambush-data/parsers.mjs').DisposalRow} DisposalRow
 * @typedef {import('./lib/ambush-data/tables.mjs').SourceRecord} SourceRecord
 * @typedef {import('./lib/ambush-data/tables.mjs').FileMeta} FileMeta
 * @typedef {[SourceRecord, Buffer | null]} ReplayPair
 * @typedef {{
 *   firstDir: string,
 *   firstMeta: { files: Record<string, FileMeta> },
 *   holidayEntries: ReplayPair[],
 *   byField: Map<string, ReplayPair>,
 *   t86Raw: Buffer,
 *   t86FetchedAt: string,
 * }} ReplayState
 */

const HERE = path.dirname(fileURLToPath(import.meta.url))
const TWSE_HOLIDAY_OPENAPI = rule('twse.holiday_openapi_url')
const TWSE_HOLIDAY_YEAR = rule('twse.holiday_year_url_template')
const AMBUSH_DATA_SCHEMA = rule('versions.ambush_data')
const STOCK_4_RE = /^[1-9]\d{3}$/u

/** @type {Map<number, { filePath: string, sha256: string }>} */
const ARCHIVED_HOLIDAYS = new Map()
const archivedRules = /** @type {Record<string, unknown>} */ (SHARED_RULES.twse.archived_holidays)
for (const yrStr of Object.keys(archivedRules)) {
  ARCHIVED_HOLIDAYS.set(Number(yrStr), {
    filePath: path.resolve(HERE, rule(`twse.archived_holidays.${yrStr}.relative_path`)),
    sha256: rule(`twse.archived_holidays.${yrStr}.sha256`),
  })
}

export const TWSE_MI_INDEX = 'https://www.twse.com.tw/rwd/zh/afterTrading/MI_INDEX?response=json&date={ymd}&type=ALLBUT0999'
export const TPEX_QUOTES = 'https://www.tpex.org.tw/www/zh-tw/afterTrading/dailyQuotes?response=json&date={y_m_d}'
export const TWSE_T86 = 'https://www.twse.com.tw/rwd/zh/fund/T86?response=json&date={ymd}&selectType=ALLBUT0999'
export const TPEX_INSTI = 'https://www.tpex.org.tw/www/zh-tw/insti/dailyTrade?type=Daily&sect=EW&date={y_m_d}&response=json'
export const TWSE_ROSTER = 'https://openapi.twse.com.tw/v1/opendata/t187ap03_L'
export const TPEX_ROSTER = 'https://www.tpex.org.tw/openapi/v1/mopsfin_t187ap03_O'
export const TWSE_REV = 'https://openapi.twse.com.tw/v1/opendata/t187ap05_L'
export const TPEX_REV = 'https://www.tpex.org.tw/openapi/v1/mopsfin_t187ap05_O'
export const TWSE_EX_DONE = 'https://www.twse.com.tw/rwd/zh/exRight/TWT49U?response=json&startDate={s}&endDate={e}'
export const TWSE_EX_NEXT = 'https://www.twse.com.tw/rwd/zh/exRight/TWT48U?response=json'
export const TWSE_EX_NEXT_SRC = 'https://www.twse.com.tw/zh/announcement/ex-right/twt48u.html'
export const TPEX_EX = 'https://www.tpex.org.tw/openapi/v1/tpex_exright_prepost'
export const TWSE_MTG = 'https://openapi.twse.com.tw/v1/opendata/t187ap41_L'
export const TPEX_MTG = 'https://www.tpex.org.tw/openapi/v1/t187ap41_O'
export const TWSE_NEWS = 'https://openapi.twse.com.tw/v1/opendata/t187ap04_L'
export const TPEX_NEWS = 'https://www.tpex.org.tw/openapi/v1/mopsfin_t187ap04_O'
export const TWSE_PUNISH = 'https://www.twse.com.tw/rwd/zh/announcement/punish?response=json'
export const TPEX_DISPOSAL = 'https://www.tpex.org.tw/openapi/v1/tpex_disposal_information'
export const MOPS_CONF_URL = 'https://mopsov.twse.com.tw/mops/web/ajax_t100sb02_1'
export const MOPS_CONF_SRC = 'https://mopsov.twse.com.tw/mops/web/t100sb02_1'
export const MOPS_INC_URL = 'https://mopsov.twse.com.tw/mops/web/ajax_t163sb04'
export const MOPS_INC_SRC = 'https://mopsov.twse.com.tw/mops/web/t163sb04'

const OUTPUT_URLS = {
  twseExNextSrc: TWSE_EX_NEXT_SRC,
  tpexEx: TPEX_EX,
  twseMtg: TWSE_MTG,
  tpexMtg: TPEX_MTG,
  twseNews: TWSE_NEWS,
  tpexNews: TPEX_NEWS,
}

/**
 * @param {unknown} err
 * @returns {string}
 */
function errMsg(err) {
  return err instanceof Error ? err.message : String(err)
}

/**
 * @param {number} sec
 * @returns {Promise<void>}
 */
function defaultSleep(sec) {
  return new Promise((resolve) => {
    setTimeout(() => resolve(), Math.max(0, sec * 1000))
  })
}

/**
 * @returns {number}
 */
function defaultNowMono() {
  return Number(process.hrtime.bigint()) / 1e9
}

/**
 * @returns {Date}
 */
function defaultNowTaipei() {
  return new Date()
}

/**
 * @param {string} p
 * @returns {boolean}
 */
function isRegularFile(p) {
  try {
    return fs.statSync(p).isFile()
  } catch {
    return false
  }
}

/**
 * @param {string} isoDate
 * @param {Set<string>} closedDates
 * @returns {boolean}
 */
export function isTradingDay(isoDate, closedDates) {
  return isoWeekday(isoDate) < 5 && !closedDates.has(isoDate)
}

/**
 * @param {string} airDateStr
 * @param {Set<string>} closedDates
 */
export function computeDates(airDateStr, closedDates) {
  validateIsoDate(airDateStr)
  if (isoWeekday(airDateStr) !== 4) {
    throw new Error(`--air-date 必須是星期五：${airDateStr}`)
  }
  const monday = addIsoDays(airDateStr, -4)
  /** @type {string[]} */
  const weekDays = []
  for (let i = 0; i <= 4; i += 1) {
    const cur = addIsoDays(monday, i)
    if (isTradingDay(cur, closedDates)) {
      weekDays.push(cur)
    }
  }

  /**
   * @param {string} dayEx
   * @returns {string}
   */
  const prevBefore = (dayEx) => {
    let probe = addIsoDays(dayEx, -1)
    for (let i = 0; i < 30; i += 1) {
      if (isTradingDay(probe, closedDates)) return probe
      probe = addIsoDays(probe, -1)
    }
    throw new Error(`找不到 ${dayEx} 之前的交易日`)
  }

  const lastClose = weekDays.length
    ? (weekDays[weekDays.length - 1] ?? '')
    : prevBefore(monday)
  const prevClose = weekDays.length
    ? prevBefore(monday)
    : prevBefore(addIsoDays(lastClose, -isoWeekday(lastClose)))

  const nextMon = addIsoDays(airDateStr, 3)
  const nextFri = addIsoDays(airDateStr, 7)
  /** @type {string[]} */
  const windowDays = []
  for (let i = 0; i <= 4; i += 1) {
    const cur = addIsoDays(nextMon, i)
    if (isTradingDay(cur, closedDates)) {
      windowDays.push(cur)
    }
  }

  return {
    prev_close_date: prevClose,
    last_close_date: lastClose,
    prev_trading_of_last: prevBefore(lastClose),
    settle_end_date: prevBefore(addIsoDays(nextFri, 1)),
    week_days: weekDays,
    window_days: windowDays,
  }
}

/**
 * Load and SHA-verify first-version manifest and raw files for refetch replay.
 * @param {string} firstDir
 * @param {string} cacheRoot
 * @param {readonly string[] | null} [holidayFiles]
 */
function loadV1Sources(firstDir, cacheRoot, holidayFiles = null) {
  const metaPath = path.join(firstDir, '6-選股料-0-資料說明.json')
  const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'))
  if (!isRecord(meta) || meta.schema !== AMBUSH_DATA_SCHEMA) {
    throw new Error(`第一版資料說明 schema 不是 ${AMBUSH_DATA_SCHEMA}`)
  }
  if (!isRecord(meta.files) || !Array.isArray(meta.sources)) {
    throw new Error('第一版資料說明缺少 files 或 sources')
  }

  const rawDir = path.join(firstDir, '.raw-run')
  /** @type {Map<string, string>} */
  const archMap = new Map()
  for (const e of ARCHIVED_HOLIDAYS.values()) {
    archMap.set(path.basename(e.filePath), e.filePath)
  }
  /** @type {Map<string, string>} */
  const hfMap = new Map()
  for (const h of holidayFiles ?? []) {
    hfMap.set(path.basename(h), h)
  }

  /** @type {ReplayPair[]} */
  const holidayEntries = []
  /** @type {Map<string, ReplayPair>} */
  const byField = new Map()

  for (const src of meta.sources) {
    const field = isRecord(src) && typeof src['欄位'] === 'string' && src['欄位']
      ? src['欄位']
      : null
    if (!field) {
      throw new Error('第一版 sources 條目格式不符')
    }
    const isHol = field.startsWith('官方休市表')
    const rname = typeof src['原始檔'] === 'string' ? src['原始檔'] : ''
    const expSha = String(src.sha256 ?? '').toLowerCase()

    /** @type {ReplayPair} */
    let pair
    if (src['狀態'] === 'failed' && !rname && !expSha) {
      pair = [{ ...src }, null]
    } else {
      if (!rname || !expSha) {
        throw new Error(`第一版來源缺少原始檔或 sha256：${field}`)
      }
      /** @type {string[]} */
      const cands = []
      if (src['狀態'] === 'cached') {
        cands.push(path.join(cacheRoot, rname))
        if (isHol) {
          const archP = archMap.get(rname)
          if (archP) cands.push(archP)
          if (field === '官方休市表（指定檔）' && typeof src['網址'] === 'string' && src['網址']) {
            cands.push(src['網址'])
          }
          const hfP = hfMap.get(rname)
          if (hfP) cands.push(hfP)
        }
      }
      cands.push(path.join(rawDir, rname))

      const found = cands.find(isRegularFile) ?? null
      if (!found) {
        throw new Error(`找不到第一版原始檔：${field}（${rname}）`)
      }
      const raw = fs.readFileSync(found)
      if (sha256(raw) !== expSha) {
        throw new Error(`第一版原始檔 SHA 不符：${field}（${rname}）`)
      }
      pair = [{ ...src }, src['狀態'] === 'failed' ? null : raw]
    }

    if (isHol) {
      holidayEntries.push(pair)
    } else if (byField.has(field)) {
      throw new Error(`第一版來源欄位重複：${field}`)
    } else {
      byField.set(field, pair)
    }
  }

  return {
    meta: {
      schema: String(meta.schema),
      last_close_date: String(meta.last_close_date ?? ''),
      files: /** @type {Record<string, FileMeta>} */ (meta.files),
      sources: /** @type {SourceRecord[]} */ (meta.sources),
    },
    holidayEntries,
    byField,
  }
}

/**
 * @param {{
 *   airDate: string,
 *   outDir: string,
 *   rawDir?: string | null,
 *   cacheDir?: string | null,
 *   holidayFiles?: readonly string[] | null,
 *   episode?: string | null,
 *   feedNumber?: number,
 *   deadlineSeconds?: number,
 *   spacing?: number,
 *   mopsSpacing?: number,
 *   timeout?: number,
 *   mopsTimeout?: number,
 *   fetcher?: FetcherFn | null,
 *   sleep?: ((sec: number) => Promise<void> | void) | null,
 *   nowMono?: (() => number) | null,
 *   nowTaipei?: (() => Date) | null,
 *   _replay?: ReplayState | null,
 * }} opts
 * @returns {Promise<Record<string, unknown>>}
 */
export async function buildAmbushData(opts) {
  const {
    airDate,
    outDir,
    rawDir = null,
    cacheDir = null,
    holidayFiles = null,
    episode = null,
    feedNumber = 1,
    deadlineSeconds = 0.0,
    spacing = 3.0,
    mopsSpacing = 8.0,
    timeout = 30.0,
    mopsTimeout = 90.0,
    fetcher = null,
    sleep = null,
    nowMono = null,
    nowTaipei = null,
    _replay = null,
  } = opts

  const fetchFn = fetcher ?? defaultFetcher
  const sleeper = sleep ?? defaultSleep
  const mono = nowMono ?? defaultNowMono
  const clock = nowTaipei ?? defaultNowTaipei

  const out = outDir
  const rawRoot = rawDir ? rawDir : path.join(out, '.raw-run')
  const cacheRoot = cacheDir ? cacheDir : rawRoot
  fs.mkdirSync(rawRoot, { recursive: true })
  fs.mkdirSync(cacheRoot, { recursive: true })

  const deadline = deadlineSeconds && deadlineSeconds > 0 ? mono() + deadlineSeconds : null
  /** @type {[number | null, number | null]} */
  const lastHttp = [null, null]
  /** @type {SourceRecord[]} */
  const sources = []
  const tsNow = () => formatTaipeiIso(clock())
  const overDeadline = () => deadline !== null && mono() >= deadline

  /**
   * @param {string} field
   * @param {string} url
   * @param {string} dataDate
   * @param {string} status
   * @param {{ fetchedAt?: string | null, rawName?: string | null, digest?: string | null, reason?: string | null, count?: number | null }} [extra]
   */
  const record = (field, url, dataDate, status, extra = {}) => {
    /** @type {SourceRecord} */
    const item = {
      '欄位': field,
      '網址': url,
      '資料日': dataDate,
      '抓取時間': extra.fetchedAt ?? tsNow(),
      '狀態': status,
    }
    if (extra.rawName) item['原始檔'] = extra.rawName
    if (extra.digest) item.sha256 = extra.digest
    if (extra.reason) item['原因'] = extra.reason
    if (extra.count !== undefined && extra.count !== null) item['筆數'] = extra.count
    sources.push(item)
  }

  /**
   * @template T
   * @param {() => Promise<T>} fn
   * @param {number} [retries]
   * @returns {Promise<T>}
   */
  const fetchRequiredWithRetry = async (fn, retries = 2) => {
    /** @type {unknown} */
    let lastErr = null
    for (let attempt = 0; attempt <= retries; attempt += 1) {
      if (attempt > 0) {
        const gap = spacing > 0 ? Math.min(spacing, 5.0) : 0.0
        if (gap > 0) {
          if (deadline !== null && mono() + gap >= deadline) break
          await sleeper(gap)
        }
      }
      try {
        return await fn()
      } catch (err) {
        lastErr = err
      }
    }
    throw lastErr
  }

  /**
   * @param {string} url
   * @param {{ kind?: 'std' | 'mops', data?: Buffer | null, headers?: Record<string, string> | null, reqTimeout?: number | null }} [reqOpts]
   * @returns {Promise<Buffer>}
   */
  const doFetch = async (url, { kind = 'std', data = null, headers = null, reqTimeout = null } = {}) => {
    const slot = kind === 'mops' ? 1 : 0
    const gap = kind === 'mops' ? mopsSpacing : spacing
    const prevT = lastHttp[slot]
    if (prevT !== null && gap > 0) {
      const wait = gap - (mono() - prevT)
      if (wait > 0) {
        if (deadline !== null && mono() + wait >= deadline) {
          throw new Error('超過時限未抓')
        }
        await sleeper(wait)
      }
    }
    lastHttp[slot] = mono()

    let effTimeout = reqTimeout ?? timeout
    if (deadline !== null) {
      const rem = deadline - mono()
      if (rem <= 0) {
        throw new Error('超過時限未抓')
      }
      effTimeout = Math.min(effTimeout, rem)
    }
    const hdrs = headers !== null ? headers : { 'User-Agent': UA }
    return Buffer.from(await fetchFn(url, { data, headers: hdrs, timeout: effTimeout }))
  }

  // 1. 休市表與日期計算
  validateIsoDate(airDate)
  if (isoWeekday(airDate) !== 4) {
    throw new Error(`--air-date 必須是星期五：${airDate}`)
  }

  /** @type {Set<number>} */
  const neededYearSet = new Set()
  for (let delta = -21; delta < 15; delta += 1) {
    neededYearSet.add(parseIsoDateParts(addIsoDays(airDate, delta)).year)
  }
  const neededYears = Array.from(neededYearSet).sort((a, b) => a - b)
  /** @type {Set<number>} */
  const coveredYears = new Set()
  /** @type {Set<string>} */
  const closedDates = new Set()

  /**
   * @param {string} field
   * @param {boolean} [required]
   * @returns {Buffer | null}
   */
  const replayGet = (field, required = false) => {
    if (!_replay) return null
    const pair = _replay.byField.get(field)
    if (!pair || (required && pair[1] === null)) {
      throw new Error(`第一版缺少原始檔或紀錄：${field}`)
    }
    sources.push({ ...pair[0] })
    return pair[1]
  }

  /**
   * @param {Buffer} raw
   * @param {string} label
   * @param {string} url
   * @param {string} status
   * @param {string | null} [rawName]
   * @param {string | null} [fetchedAt]
   * @returns {Set<number>}
   */
  const addHolidayBytes = (raw, label, url, status, rawName = null, fetchedAt = null) => {
    const { years, closed } = parseTwseHolidays(raw)
    for (const y of years) coveredYears.add(y)
    for (const c of closed) closedDates.add(c)
    const dataDate = Array.from(years).sort((a, b) => a - b).join('、')
    record(label, url, dataDate, status, { fetchedAt, rawName, digest: sha256(raw) })
    return years
  }

  if (_replay) {
    for (const [entry, raw] of _replay.holidayEntries) {
      if (raw !== null) {
        const { years, closed } = parseTwseHolidays(raw)
        for (const y of years) coveredYears.add(y)
        for (const c of closed) closedDates.add(c)
      }
      sources.push({ ...entry })
    }
  } else {
    for (const hf of holidayFiles ?? []) {
      addHolidayBytes(
        fs.readFileSync(hf),
        '官方休市表（指定檔）',
        hf,
        'cached',
        path.basename(hf),
        fileMtimeIso(hf),
      )
    }
    for (const yr of neededYears) {
      if (coveredYears.has(yr)) continue
      const arch = ARCHIVED_HOLIDAYS.get(yr)
      if (arch && isRegularFile(arch.filePath)) {
        const raw = fs.readFileSync(arch.filePath)
        if (sha256(raw) === arch.sha256) {
          addHolidayBytes(
            raw,
            `官方休市表（${yr} 封存）`,
            TWSE_HOLIDAY_OPENAPI,
            'cached',
            path.basename(arch.filePath),
            fileMtimeIso(arch.filePath),
          )
          continue
        }
      }
      const cached = path.join(cacheRoot, `holidaySchedule-${yr}.json`)
      if (isRegularFile(cached)) {
        try {
          const yrs = addHolidayBytes(
            fs.readFileSync(cached),
            `官方休市表（${yr} 快取）`,
            TWSE_HOLIDAY_YEAR.replace('{year}', String(yr)),
            'cached',
            path.basename(cached),
            fileMtimeIso(cached),
          )
          if (yrs.has(yr)) continue
        } catch {
          // ignore unreadable cache
        }
      }
    }

    const missingYears = neededYears.filter((yr) => !coveredYears.has(yr))
    if (missingYears.length > 0) {
      try {
        const raw = await doFetch(TWSE_HOLIDAY_OPENAPI)
        saveBytes(path.join(rawRoot, 'holidaySchedule-openapi.json'), raw)
        const yrs = addHolidayBytes(
          raw,
          '官方休市表（OpenAPI）',
          TWSE_HOLIDAY_OPENAPI,
          'ok',
          'holidaySchedule-openapi.json',
        )
        for (const yr of yrs) {
          saveBytes(path.join(cacheRoot, `holidaySchedule-${yr}.json`), raw)
        }
      } catch (err) {
        record('官方休市表（OpenAPI）', TWSE_HOLIDAY_OPENAPI, missingYears.join('、'), 'failed', {
          reason: errMsg(err),
        })
      }

      for (const yr of neededYears) {
        if (coveredYears.has(yr)) continue
        const url = TWSE_HOLIDAY_YEAR.replace('{year}', String(yr))
        try {
          const raw = await doFetch(url)
          const name = `holidaySchedule-${yr}.json`
          saveBytes(path.join(rawRoot, name), raw)
          const { years, closed } = parseTwseHolidays(raw)
          if (!years.has(yr)) {
            const got = Array.from(years).sort((a, b) => a - b).join(', ')
            throw new Error(`官方休市表年度不符：回 [${got}]，要 ${yr}`)
          }
          for (const y of years) coveredYears.add(y)
          for (const c of closed) closedDates.add(c)
          record(`官方休市表（${yr} 年度）`, url, String(yr), 'ok', {
            rawName: name,
            digest: sha256(raw),
          })
          saveBytes(path.join(cacheRoot, name), raw)
        } catch (err) {
          record(`官方休市表（${yr} 年度）`, url, String(yr), 'failed', {
            reason: errMsg(err),
          })
        }
      }
    }
  }

  const stillMissing = neededYears.filter((yr) => !coveredYears.has(yr))
  if (stillMissing.length > 0) {
    throw new Error(`缺官方休市表年度，不得外推：[${stillMissing.join(', ')}]`)
  }

  const dates = computeDates(airDate, closedDates)
  const d0 = dates.prev_close_date
  const d1 = dates.last_close_date
  const settleEndDate = dates.settle_end_date
  const weekDays = dates.week_days
  const windowDays = dates.window_days
  const windowSet = new Set(windowDays)

  // 2. 必備：兩天兩市場收盤
  /** @type {Map<string, Map<string, QuoteEntry>>} */
  const quotes = new Map()
  /** @type {Map<string, Set<string>>} */
  const miCodes = new Map()
  /** @type {Map<string, Set<string>>} */
  const qCodes = new Map()

  for (const d of [d0, d1]) {
    /** @type {Map<string, QuoteEntry>} */
    let miMap
    /** @type {Map<string, QuoteEntry>} */
    let qMap
    if (_replay) {
      const miRaw = replayGet(`上市收盤 ${d}`, true)
      const qRaw = replayGet(`上櫃收盤 ${d}`, true)
      if (!miRaw || !qRaw) {
        throw new Error(`第一版缺少收盤原檔：${d}`)
      }
      miMap = parseTwseMiIndex(miRaw, d)
      qMap = parseTpexQuotes(qRaw, d)
    } else {
      const miUrl = TWSE_MI_INDEX.replace('{ymd}', ymd(d))
      const miName = `mi-${d}.json`
      const qUrl = TPEX_QUOTES.replace('{y_m_d}', d.replaceAll('-', '/'))
      const qName = `q-${d}.json`

      const miRes = await fetchRequiredWithRetry(async () => {
        const r = await doFetch(miUrl)
        saveBytes(path.join(rawRoot, miName), r)
        return { r, map: parseTwseMiIndex(r, d) }
      }, 2)
      miMap = miRes.map
      record(`上市收盤 ${d}`, miUrl, d, 'ok', { rawName: miName, digest: sha256(miRes.r) })

      const qRes = await fetchRequiredWithRetry(async () => {
        const r = await doFetch(qUrl)
        saveBytes(path.join(rawRoot, qName), r)
        return { r, map: parseTpexQuotes(r, d) }
      }, 2)
      qMap = qRes.map
      record(`上櫃收盤 ${d}`, qUrl, d, 'ok', { rawName: qName, digest: sha256(qRes.r) })
    }
    miCodes.set(d, new Set(miMap.keys()))
    qCodes.set(d, new Set(qMap.keys()))
    quotes.set(d, new Map([...miMap, ...qMap]))
  }
  const q0 = quotes.get(d0) ?? new Map()
  const q1 = quotes.get(d1) ?? new Map()

  // 3. 可選來源
  /**
   * @param {string} field
   * @param {string} url
   * @param {string} dataDate
   * @param {string} rawName
   * @param {(obj: unknown) => string | null} [dateEx]
   * @returns {Promise<unknown>}
   */
  const optJson = async (field, url, dataDate, rawName, dateEx = undefined) => {
    if (_replay) {
      const raw = replayGet(field)
      return raw === null ? null : parseJsonUtf8(raw)
    }
    if (overDeadline()) {
      record(field, url, dataDate, 'failed', { reason: '超過時限未抓' })
      return null
    }
    try {
      const raw = await doFetch(url)
      saveBytes(path.join(rawRoot, rawName), raw)
      const obj = parseJsonUtf8(raw)
      const gotDate = dateEx ? dateEx(obj) : null
      let cnt = /** @type {number | null} */ (null)
      if (Array.isArray(obj)) {
        cnt = obj.length
      } else if (isRecord(obj) && Array.isArray(obj.data)) {
        cnt = obj.data.length
      }
      record(field, url, gotDate ?? dataDate, gotDate ? 'ok' : 'ok_未核日期', {
        rawName,
        digest: sha256(raw),
        count: cnt,
      })
      return obj
    } catch (err) {
      record(field, url, dataDate, 'failed', { reason: errMsg(err) })
      return null
    }
  }

  // 3a. 公司名冊
  /** @type {Map<string, [string, '上市' | '上櫃']>} */
  const co = new Map()
  /**
   * @param {string} field
   * @param {unknown} data
   * @param {'上市' | '上櫃'} mk
   * @param {string} ck
   * @param {string} nk
   */
  const loadRoster = (field, data, mk, ck, nk) => {
    if (!Array.isArray(data)) return
    try {
      /** @type {Array<[string, [string, '上市' | '上櫃']]>} */
      const parsed = []
      for (const x of data) {
        if (!isRecord(x) || !Object.hasOwn(x, ck) || !Object.hasOwn(x, nk)) {
          throw new Error(`缺少 ${ck} 或 ${nk}`)
        }
        parsed.push([String(x[ck]).trim(), [String(x[nk]).trim(), mk]])
      }
      for (const [k, v] of parsed) {
        co.set(k, v)
      }
    } catch (err) {
      markSourceFailed(sources, field, `解析失敗：${errMsg(err)}`)
    }
  }
  const coL = await optJson('上市公司名冊', TWSE_ROSTER, d1, 'co-l.json', (o) => firstRowDate(o, '出表日期'))
  loadRoster('上市公司名冊', coL, '上市', '公司代號', '公司簡稱')
  const coO = await optJson('上櫃公司名冊', TPEX_ROSTER, d1, 'co-o.json', (o) => firstRowDate(o, 'Date'))
  loadRoster('上櫃公司名冊', coO, '上櫃', 'SecuritiesCompanyCode', 'CompanyAbbreviation')

  // 3a2. 筆數涵蓋率門檻
  /** @type {Set<string>} */
  const twseRoster = new Set()
  /** @type {Set<string>} */
  const tpexRoster = new Set()
  for (const [c, [, mk]] of co) {
    if (!STOCK_4_RE.test(c)) continue
    if (mk === '上市') twseRoster.add(c)
    else tpexRoster.add(c)
  }
  /** @type {Array<[string, Set<string>, Map<string, Set<string>>]>} */
  const covSpecs = [
    ['上市', twseRoster, miCodes],
    ['上櫃', tpexRoster, qCodes],
  ]
  for (const [mkName, roster, byDay] of covSpecs) {
    if (roster.size < 100) continue
    for (const d of [d0, d1]) {
      const daySet = byDay.get(d) ?? new Set()
      let hit = 0
      for (const c of roster) {
        if (daySet.has(c)) hit += 1
      }
      if (hit * 100 < roster.size * 90) {
        throw new Error(`${mkName}收盤 ${d} 對到名冊比例過低（${hit}/${roster.size}，低於 90%）`)
      }
    }
  }

  // 3b. 月營收與產業
  /** @type {Map<string, Record<string, unknown>>} */
  const rev = new Map()
  /** @type {[number, number] | null} */
  let revYm = null
  /** @type {Array<[string, string, string]>} */
  const revSpecs = [
    ['上市產業、月營收', TWSE_REV, 'rev-l.json'],
    ['上櫃產業、月營收', TPEX_REV, 'rev-o.json'],
  ]
  for (const [field, url, rawName] of revSpecs) {
    const data = await optJson(field, url, d1.slice(0, 7), rawName, (o) => firstRowDate(o, '資料年月', { ym: true }))
    if (!Array.isArray(data)) continue
    try {
      /** @type {Array<[string, Record<string, unknown>]>} */
      const parsed = []
      /** @type {[number, number] | null} */
      let ymLocal = null
      for (const x of data) {
        if (!isRecord(x)) throw new Error('月營收列非物件')
        const code = String(x['公司代號'] ?? '').trim()
        if (code) {
          parsed.push([code, x])
          if (ymLocal === null && x['資料年月']) {
            ymLocal = parseRocYm(x['資料年月'])
          }
        }
      }
      for (const [k, v] of parsed) {
        rev.set(k, v)
      }
      if (revYm === null && ymLocal !== null) {
        revYm = ymLocal
      }
    } catch (err) {
      markSourceFailed(sources, field, `解析失敗：${errMsg(err)}`)
    }
  }

  // 3c. 三大法人
  /** @type {Map<string, Map<string, FlowEntry>>} */
  const twseFl = new Map()
  /** @type {Map<string, Map<string, FlowEntry>>} */
  const tpexFl = new Map()
  /** @type {Set<string>} */
  const twseOkDays = new Set()
  /** @type {Set<string>} */
  const tpexOkDays = new Set()

  /**
   * @param {'上市' | '上櫃'} mk
   * @param {string} d
   * @param {string} url
   * @param {string} rawName
   * @param {(r: Buffer, dy: string) => Map<string, FlowEntry>} parser
   * @param {Set<string>} roster
   * @param {Map<string, Map<string, FlowEntry>>} store
   * @param {Set<string>} okDays
   * @param {boolean} isLast
   */
  const fetchFlowDay = async (mk, d, url, rawName, parser, roster, store, okDays, isLast) => {
    const field = `${mk}三大法人 ${d}`
    if (_replay) {
      const raw = mk === '上市' && isLast ? _replay.t86Raw : replayGet(field)
      if (raw !== null) {
        const parsed = parser(raw, d)
        checkFlowCoverage(mk, d, parsed, roster)
        store.set(d, parsed)
        okDays.add(d)
        if (mk === '上市' && isLast) {
          saveBytes(path.join(rawRoot, rawName), raw)
          record(field, url, d, 'ok', {
            fetchedAt: _replay.t86FetchedAt,
            rawName,
            digest: sha256(raw),
          })
        }
      }
      return
    }
    if (overDeadline()) {
      record(field, url, d, 'failed', { reason: '超過時限未抓' })
      return
    }

    /** @type {Buffer | null} */
    let raw = null
    let status = 'ok'
    /** @type {string | null} */
    let fetchedAt = null
    if (!isLast) {
      const cf = path.join(cacheRoot, rawName)
      if (isRegularFile(cf)) {
        try {
          const cand = fs.readFileSync(cf)
          const parsed = parser(cand, d)
          checkFlowCoverage(mk, d, parsed, roster)
          store.set(d, parsed)
          okDays.add(d)
          raw = cand
          status = 'cached'
          fetchedAt = fileMtimeIso(cf)
        } catch {
          raw = null
        }
      }
    }
    if (raw === null) {
      try {
        raw = await doFetch(url)
        saveBytes(path.join(rawRoot, rawName), raw)
        const parsed = parser(raw, d)
        checkFlowCoverage(mk, d, parsed, roster)
        store.set(d, parsed)
        okDays.add(d)
        if (!isLast) {
          saveBytes(path.join(cacheRoot, rawName), raw)
        }
      } catch (err) {
        record(field, url, d, 'failed', { reason: errMsg(err) })
        raw = null
      }
    }
    if (raw !== null) {
      record(field, url, d, status, {
        fetchedAt,
        rawName,
        digest: sha256(raw),
      })
    }
  }

  for (const d of weekDays) {
    const isLast = d === d1
    await fetchFlowDay(
      '上市',
      d,
      TWSE_T86.replace('{ymd}', ymd(d)),
      `t86-${d}.json`,
      parseTwseT86,
      twseRoster,
      twseFl,
      twseOkDays,
      isLast,
    )
    await fetchFlowDay(
      '上櫃',
      d,
      TPEX_INSTI.replace('{y_m_d}', d.replaceAll('-', '/')),
      `id-${d}.json`,
      parseTpexInsti,
      tpexRoster,
      tpexFl,
      tpexOkDays,
      isLast,
    )
  }
  const twseFlowComplete = weekDays.length > 0 && weekDays.every((d) => twseOkDays.has(d))
  const tpexFlowComplete = weekDays.length > 0 && weekDays.every((d) => tpexOkDays.has(d))
  const institutionalComplete = twseFlowComplete && tpexFlowComplete

  // 3d. 本週與下週除權息
  /** @type {Map<string, string>} */
  let exw = new Map()
  /** @type {Set<string>} */
  const ev = new Set()
  /** @type {Array<[string, string, string, string, string, string]>} */
  const evTuples = []
  let exwLFailed = false
  const d0Next = addIsoDays(d0, 1)
  const expS = ymd(d0Next)
  const expE = ymd(d1)
  const exwUrl = TWSE_EX_DONE.replace('{s}', expS).replace('{e}', expE)
  const exwRange = `${d0Next}~${d1}`

  if (_replay) {
    const raw = replayGet('上市本週除權息')
    exwLFailed = raw === null
    if (raw !== null) {
      exw = parseTwseExDone(raw, expS, expE, d0, d1, { replay: true })
    }
  } else if (overDeadline()) {
    exwLFailed = true
    record('上市本週除權息', exwUrl, exwRange, 'failed', {
      reason: '超過時限未抓；這週除權息沒抓到，漲跌可能沒有還原',
    })
  } else {
    try {
      const raw = await doFetch(exwUrl)
      saveBytes(path.join(rawRoot, 'exw-l.json'), raw)
      exw = parseTwseExDone(raw, expS, expE, d0, d1)
      record('上市本週除權息', exwUrl, exwRange, 'ok', {
        rawName: 'exw-l.json',
        digest: sha256(raw),
      })
    } catch (err) {
      exwLFailed = true
      record('上市本週除權息', exwUrl, exwRange, 'failed', {
        reason: `${errMsg(err)}；這週除權息沒抓到，漲跌可能沒有還原`,
      })
    }
  }

  const exL = await optJson('上市除權息預告', TWSE_EX_NEXT, d1, 'ex-l.json', twseDateField)
  const exO = await optJson(
    '上櫃除權息預告',
    TPEX_EX,
    d1,
    'ex-o.json',
    (o) => firstRowDate(o, 'Date') ?? firstRowDate(o, '出表日期'),
  )

  // 3e. 法說會
  /** @type {Map<string, [number, number]>} */
  const confMonthMap = new Map()
  for (const d of windowDays) {
    const p = parseIsoDateParts(d)
    confMonthMap.set(`${p.year}-${String(p.month).padStart(2, '0')}`, [p.year, p.month])
  }
  const mopsHeaders = {
    'User-Agent': UA,
    Referer: MOPS_CONF_SRC,
    'Content-Type': 'application/x-www-form-urlencoded',
  }
  /**
   * @param {readonly [string, string, string, string, string, string][]} list
   */
  const addEvs = (list) => {
    for (const t of list) {
      const k = t.join('\0')
      if (!ev.has(k)) {
        ev.add(k)
        evTuples.push(t)
      }
    }
  }
  const sortedConfMonths = Array.from(confMonthMap.entries()).sort((a, b) =>
    compareCodePoint(a[0], b[0]),
  )
  for (const [, [cy, cm]] of sortedConfMonths) {
    const rocY = cy - 1911
    const cmStr = String(cm).padStart(2, '0')
    for (const mkCode of ['sii', 'otc']) {
      const field = `${mkCode === 'sii' ? '上市' : '上櫃'}法說會 ${cy}-${cmStr}`
      const rawName = `mops-${mkCode}-${cy}${cmStr}.html`
      if (_replay) {
        const raw = replayGet(field)
        if (raw !== null) {
          addEvs(parseMopsConfHtml(raw, windowSet, MOPS_CONF_SRC))
        }
        continue
      }
      if (overDeadline()) {
        record(field, MOPS_CONF_SRC, `${cy}-${cmStr}`, 'failed', { reason: '超過時限未抓' })
        continue
      }
      try {
        const body = encodeFormBody({
          encodeURIComponent: 1,
          step: 1,
          firstin: 1,
          off: 1,
          TYPEK: mkCode,
          year: rocY,
          month: cmStr,
        })
        const raw = await doFetch(MOPS_CONF_URL, {
          kind: 'mops',
          data: body,
          headers: mopsHeaders,
          reqTimeout: mopsTimeout,
        })
        saveBytes(path.join(rawRoot, rawName), raw)
        const confStatus = verifyMopsConfPeriod(raw, rocY, cm)
        const confEvs = parseMopsConfHtml(raw, windowSet, MOPS_CONF_SRC)
        addEvs(confEvs)
        record(field, MOPS_CONF_SRC, `${cy}-${cmStr}`, confStatus, {
          rawName,
          digest: sha256(raw),
          count: confEvs.length,
        })
      } catch (err) {
        record(field, MOPS_CONF_SRC, `${cy}-${cmStr}`, 'failed', { reason: errMsg(err) })
      }
    }
  }

  // 3f–3g. 股東會、重大公告
  const mtgL = await optJson('上市股東會', TWSE_MTG, d1, 'mtg-l.json', (o) => firstRowDate(o, '出表日期'))
  const mtgO = await optJson('上櫃股東會', TPEX_MTG, d1, 'mtg-o.json', (o) => firstRowDate(o, '出表日期'))
  const newsL = await optJson('上市重大公告', TWSE_NEWS, d1, 'news-l.json', (o) => firstRowDate(o, '發言日期'))
  const newsO = await optJson('上櫃重大公告', TPEX_NEWS, d1, 'news-o.json', (o) => firstRowDate(o, '發言日期'))

  // 3g2. 處置股票
  /** @type {DisposalRow[]} */
  let disposalRows = []
  /** @type {string[]} */
  const disposalMissing = []
  const fetchDay = taipeiDateIso(clock())
  const punishMin = dates.prev_trading_of_last
  const punishMax = fetchDay >= d1 ? fetchDay : airDate
  /** @type {string | null} */
  let twsePunishDate = null
  let twsePunishHasUpdate = false
  /** @type {string | null} */
  let tpexDispDate = null

  const punishL = await optJson(
    '上市處置股票',
    TWSE_PUNISH,
    d1,
    'punish-l.json',
    (o) => parseTwsePunishDate(o, punishMin, punishMax, fetchDay)[0],
  )
  if (punishL === null) {
    const rsn = _replay ? String(_replay.byField.get('上市處置股票')?.[0]['原因'] ?? '') : ''
    disposalMissing.push(
      rsn.startsWith('解析失敗：')
        ? `上市處置股票（缺件：${rsn.slice(5)}）`
        : '上市處置股票（缺件）',
    )
  } else {
    const rAt = _replay ? String(_replay.byField.get('上市處置股票')?.[0]['抓取時間'] ?? '') : ''
    const pDay = _replay && rAt.length >= 10 ? rAt.slice(0, 10) : fetchDay
    const maxP = pDay > punishMax ? pDay : punishMax
    ;[twsePunishDate, twsePunishHasUpdate] = parseTwsePunishDate(punishL, punishMin, maxP, pDay)
    if (windowDays.length) {
      try {
        disposalRows.push(
          ...parseTwsePunishRows(punishL, windowDays[0] ?? '', windowDays[windowDays.length - 1] ?? ''),
        )
      } catch (err) {
        markSourceFailed(sources, '上市處置股票', `解析失敗：${errMsg(err)}`)
        disposalMissing.push(`上市處置股票（缺件：${errMsg(err)}）`)
        twsePunishDate = null
        twsePunishHasUpdate = false
      }
    }
    if (!_replay && twsePunishDate && !twsePunishHasUpdate) {
      for (let i = sources.length - 1; i >= 0; i -= 1) {
        const item = sources[i]
        if (item && item['欄位'] === '上市處置股票') {
          /** @type {SourceRecord} */
          const rebuilt = {}
          for (const [k, v] of Object.entries(item)) {
            rebuilt[k] = v
            if (k === '資料日') {
              rebuilt['資料日說明'] = '查詢日（官網未寫更新日）'
            }
          }
          sources[i] = rebuilt
          break
        }
      }
    }
  }

  const disposalO = await optJson(
    '上櫃處置股票',
    TPEX_DISPOSAL,
    d1,
    'disposal-o.json',
    (o) => latestRowDate(o, 'Date'),
  )
  if (disposalO === null) {
    const rsn = _replay ? String(_replay.byField.get('上櫃處置股票')?.[0]['原因'] ?? '') : ''
    disposalMissing.push(
      rsn.startsWith('解析失敗：')
        ? `上櫃處置股票（缺件：${rsn.slice(5)}）`
        : '上櫃處置股票（缺件）',
    )
  } else {
    tpexDispDate = latestRowDate(disposalO, 'Date')
    if (windowDays.length) {
      try {
        disposalRows.push(
          ...parseTpexDisposalRows(disposalO, windowDays[0] ?? '', windowDays[windowDays.length - 1] ?? ''),
        )
      } catch (err) {
        markSourceFailed(sources, '上櫃處置股票', `解析失敗：${errMsg(err)}`)
        disposalMissing.push(`上櫃處置股票（缺件：${errMsg(err)}）`)
        tpexDispDate = null
      }
    }
  }

  if (disposalRows.length) {
    /** @type {Map<string, DisposalRow>} */
    const dedup = new Map()
    for (const dr of disposalRows) {
      const dk = `${dr.code}|${dr.market}`
      const prev = dedup.get(dk)
      if (!prev || dr.end > prev.end || (dr.end === prev.end && dr.start > prev.start)) {
        dedup.set(dk, dr)
      }
    }
    disposalRows = Array.from(dedup.values()).sort((a, b) => compareCodePoint(a.code, b.code))
  }

  // 3h. 季損益彙總表
  const [curY, curQ] = latestQuarterFor(d1)
  /** @type {Array<[number, number]>} */
  const neededPeriods = curQ > 1
    ? [[curY, curQ], [curY - 1, curQ], [curY, curQ - 1], [curY - 1, curQ - 1]]
    : [[curY, curQ], [curY - 1, curQ]]
  /** @type {Map<string, IncEntry>} */
  const inc = new Map()
  const incHeaders = {
    'User-Agent': UA,
    Referer: MOPS_INC_SRC,
    'Content-Type': 'application/x-www-form-urlencoded',
  }

  for (const [py, pq] of neededPeriods) {
    const rocY = py - 1911
    const qLabel = Q_LABEL[pq] ?? ''
    for (const mkCode of ['sii', 'otc']) {
      const field = `${mkCode === 'sii' ? '上市' : '上櫃'}季損益 ${py}Q${pq}`
      const rawName = `inc-${mkCode}-${rocY}Q${pq}.html`
      if (_replay) {
        const raw = replayGet(field)
        if (raw !== null) {
          for (const [c, v] of parseMopsIncHtml(raw)) {
            inc.set(`${c}|${py}|${pq}`, v)
          }
        }
        continue
      }

      const cfile = path.join(cacheRoot, rawName)
      /**
       * @param {string} status
       * @param {string | null} fallbackErr
       * @returns {boolean}
       */
      const loadCache = (status, fallbackErr) => {
        if (!isRegularFile(cfile)) return false
        try {
          const raw = fs.readFileSync(cfile)
          if (!validMopsIncHtml(raw)) return false
          verifyMopsIncPeriod(raw, rocY, pq)
          const parsed = parseMopsIncHtml(raw)
          for (const [c, v] of parsed) {
            inc.set(`${c}|${py}|${pq}`, v)
          }
          if (fallbackErr !== null) {
            saveBytes(path.join(rawRoot, rawName), raw)
          }
          const at = fileMtimeIso(cfile)
          record(field, MOPS_INC_SRC, `${py}${qLabel}`, status, {
            fetchedAt: at,
            rawName,
            digest: sha256(raw),
            count: parsed.size,
            reason: fallbackErr !== null ? `重抓失敗，改用 ${at} 快取：${fallbackErr}` : null,
          })
          return true
        } catch {
          return false
        }
      }

      if ((py !== curY || pq !== curQ) && loadCache('cached', null)) {
        continue
      }
      if (overDeadline()) {
        if (!loadCache('cached_fallback', '超過時限未抓')) {
          record(field, MOPS_INC_SRC, `${py}${qLabel}`, 'failed', { reason: '超過時限未抓' })
        }
        continue
      }
      try {
        const body = encodeFormBody({
          encodeURIComponent: 1,
          step: 1,
          firstin: 1,
          off: 1,
          isQuery: 'Y',
          TYPEK: mkCode,
          year: rocY,
          season: String(pq).padStart(2, '0'),
        })
        const raw = await doFetch(MOPS_INC_URL, {
          kind: 'mops',
          data: body,
          headers: incHeaders,
          reqTimeout: mopsTimeout,
        })
        if (!validMopsIncHtml(raw)) {
          throw new Error(`MOPS 季損益回傳列數不足：${rawName}`)
        }
        const incStatus = verifyMopsIncPeriod(raw, rocY, pq)
        saveBytes(path.join(rawRoot, rawName), raw)
        saveBytes(cfile, raw)
        const parsed = parseMopsIncHtml(raw)
        for (const [c, v] of parsed) {
          inc.set(`${c}|${py}|${pq}`, v)
        }
        record(field, MOPS_INC_SRC, `${py}${qLabel}`, incStatus, {
          rawName,
          digest: sha256(raw),
          count: parsed.size,
        })
      } catch (err) {
        const m = errMsg(err)
        if (!loadCache('cached_fallback', m)) {
          record(field, MOPS_INC_SRC, `${py}${qLabel}`, 'failed', { reason: m })
        }
      }
    }
  }

  return assembleOutputs({
    out,
    airDate,
    d0,
    d1,
    settleEndDate,
    weekDays,
    windowDays,
    windowSet,
    episode,
    feedNumber,
    fetchDay,
    tsNow,
    q0,
    q1,
    co,
    rev,
    revYm,
    twseFl,
    tpexFl,
    twseOkDays,
    tpexOkDays,
    twseFlowComplete,
    tpexFlowComplete,
    institutionalComplete,
    exw,
    exwLFailed,
    exL,
    exO,
    ev,
    evTuples,
    mtgL,
    mtgO,
    newsL,
    newsO,
    inc,
    curY,
    curQ,
    disposalRows,
    disposalMissing,
    twsePunishDate,
    twsePunishHasUpdate,
    tpexDispDate,
    punishL,
    sources,
    urls: OUTPUT_URLS,
    replay: _replay
      ? {
          firstDir: _replay.firstDir,
          firstMeta: _replay.firstMeta,
          t86FetchedAt: _replay.t86FetchedAt,
        }
      : null,
  })
}

/**
 * Recompute from verified first-version raw files while polling only today's TWSE T86.
 * @param {{
 *   firstDir: string,
 *   outDir: string,
 *   airDate?: string | null,
 *   cacheDir?: string | null,
 *   holidayFiles?: readonly string[] | null,
 *   episode?: string | null,
 *   timeout?: number,
 *   fetcher?: FetcherFn | null,
 *   sleep?: ((sec: number) => Promise<void> | void) | null,
 *   nowTaipei?: (() => Date) | null,
 *   poll?: boolean,
 *   pollInterval?: number,
 * }} opts
 * @returns {Promise<Record<string, unknown> | null>}
 */
export async function refetchAmbushData(opts) {
  const {
    firstDir,
    outDir,
    cacheDir = null,
    holidayFiles = null,
    timeout = 30.0,
    fetcher = null,
    sleep = null,
    nowTaipei = null,
    poll = true,
    pollInterval = 120.0,
  } = opts
  let airDate = opts.airDate ?? null
  let episode = opts.episode ?? null

  const fetchFn = fetcher ?? defaultFetcher
  const sleeper = sleep ?? defaultSleep
  const clock = nowTaipei ?? defaultNowTaipei

  if (
    fs.existsSync(firstDir) &&
    fs.existsSync(outDir) &&
    fs.realpathSync(firstDir) === fs.realpathSync(outDir)
  ) {
    throw new Error('--out 不可以與 --refetch-from 相同')
  }

  const cacheRoot = cacheDir ? cacheDir : path.join(firstDir, '.raw-run')
  const loaded = loadV1Sources(firstDir, cacheRoot, holidayFiles)
  const d1 = loaded.meta.last_close_date
  const guideP = path.join(firstDir, '6-選股料-0-先看說明.md')
  if ((!airDate || !episode) && isRegularFile(guideP)) {
    const head = fs.readFileSync(guideP, 'utf8').split(/\r?\n/u, 1)[0] ?? ''
    if (!airDate) {
      airDate = /播出日 (\d{4}-\d{2}-\d{2})/u.exec(head)?.[1] ?? null
    }
    if (!episode) {
      const m = /^# ([A-Za-z]+\d+) 選股料（/u.exec(head)
      if (m?.[1]) episode = m[1].toLowerCase()
    }
  }
  const effAir = airDate ?? d1

  const coPair = loaded.byField.get('上市公司名冊')
  /** @type {Set<string>} */
  const twseRoster = new Set()
  if (coPair?.[1]) {
    const parsedCo = parseJsonUtf8(coPair[1])
    if (Array.isArray(parsedCo)) {
      for (const x of parsedCo) {
        if (!isRecord(x)) continue
        const c = String(x['公司代號'] ?? '').trim()
        if (STOCK_4_RE.test(c)) twseRoster.add(c)
      }
    }
  }

  const t1617 = taipeiDateTimeMs(d1, 16, 17)
  const t1631 = taipeiDateTimeMs(d1, 16, 31)
  const t1645 = taipeiDateTimeMs(d1, 16, 45)
  const nowMs = clock().getTime()
  if (poll && nowMs > t1645) {
    const payload = {
      status: 'SKIPPED',
      air_date: effAir,
      last_close_date: d1,
      attempts: 0,
      reason: 'after_1645',
    }
    process.stderr.write(`${pyJsonDumps(payload, null)}\n`)
    return null
  }

  const singleShot = !poll || nowMs > t1631
  /** @type {number[]} */
  let targets
  if (singleShot) {
    targets = [nowMs]
  } else if (pollInterval <= 0) {
    throw new Error('poll_interval 必須大於 0')
  } else {
    /** @type {number[]} */
    const grid = []
    for (let cur = t1617; cur <= t1631; cur += pollInterval * 1000) {
      grid.push(cur)
    }
    targets = nowMs > t1617 ? [nowMs, ...grid.filter((t) => t > nowMs)] : grid
  }

  const t86Url = TWSE_T86.replace('{ymd}', ymd(d1))
  /** @type {Buffer | null} */
  let t86Raw = null
  /** @type {string | null} */
  let t86At = null
  let attempts = 0
  let lastErr = ''

  for (const target of targets) {
    const waitS = poll ? (target - clock().getTime()) / 1000 : 0.0
    if (waitS > 0) await sleeper(waitS)
    if (poll && clock().getTime() > (singleShot ? t1645 : t1631 + 30_000)) break
    attempts += 1
    try {
      const cand = Buffer.from(
        await fetchFn(t86Url, { data: null, headers: { 'User-Agent': UA }, timeout }),
      )
      checkFlowCoverage('上市', d1, parseTwseT86(cand, d1), twseRoster)
      t86Raw = cand
      t86At = formatTaipeiIso(clock())
      break
    } catch (err) {
      lastErr = errMsg(err)
    }
  }

  if (!t86Raw || !t86At) {
    const payload = {
      status: 'NOT_READY',
      air_date: effAir,
      last_close_date: d1,
      attempts,
      reason: lastErr,
    }
    process.stderr.write(`${pyJsonDumps(payload, null)}\n`)
    return null
  }

  return buildAmbushData({
    airDate: effAir,
    outDir,
    cacheDir: cacheRoot,
    holidayFiles,
    episode,
    feedNumber: 1,
    fetcher,
    sleep: sleeper,
    nowTaipei: clock,
    _replay: {
      firstDir,
      firstMeta: loaded.meta,
      holidayEntries: loaded.holidayEntries,
      byField: loaded.byField,
      t86Raw,
      t86FetchedAt: t86At,
    },
  })
}

/**
 * @param {readonly string[]} argv
 */
export function parseCliArgs(argv) {
  /** @type {{
   *   airDate: string,
   *   out: string,
   *   refetchFrom: string | null,
   *   rawDir: string | null,
   *   cacheDir: string | null,
   *   holidays: string[],
   *   episode: string | null,
   *   feedNumber: number,
   *   deadlineSeconds: number,
   *   spacing: number,
   *   mopsSpacing: number,
   *   timeout: number,
   *   mopsTimeout: number,
   * }} */
  const out = {
    airDate: '',
    out: '',
    refetchFrom: null,
    rawDir: null,
    cacheDir: null,
    holidays: [],
    episode: null,
    feedNumber: 1,
    deadlineSeconds: 0.0,
    spacing: 3.0,
    mopsSpacing: 8.0,
    timeout: 30.0,
    mopsTimeout: 90.0,
  }

  /**
   * @param {number} i
   * @param {string} flag
   * @returns {string}
   */
  const need = (i, flag) => {
    const v = argv[i]
    if (v === undefined) throw new Error(`argument ${flag}: expected one argument`)
    return v
  }

  /**
   * @param {string} raw
   * @param {string} flag
   * @returns {number}
   */
  const flt = (raw, flag) => {
    const n = Number(raw)
    if (!raw.trim() || !Number.isFinite(n)) {
      throw new Error(`argument ${flag}: invalid float value: ${raw}`)
    }
    return n
  }

  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i] ?? ''
    if (a === '--air-date') out.airDate = need(++i, a)
    else if (a === '--out') out.out = need(++i, a)
    else if (a === '--refetch-from') out.refetchFrom = need(++i, a)
    else if (a === '--raw-dir') out.rawDir = need(++i, a)
    else if (a === '--cache-dir') out.cacheDir = need(++i, a)
    else if (a === '--holidays') out.holidays.push(need(++i, a))
    else if (a === '--episode') out.episode = need(++i, a)
    else if (a === '--feed-number') {
      const n = Number(need(++i, a))
      if (n !== 1 && n !== 2) {
        throw new Error(`argument --feed-number: invalid choice: ${n} (choose from 1, 2)`)
      }
      out.feedNumber = n
    } else if (a === '--deadline-seconds') out.deadlineSeconds = flt(need(++i, a), a)
    else if (a === '--spacing') out.spacing = flt(need(++i, a), a)
    else if (a === '--mops-spacing') out.mopsSpacing = flt(need(++i, a), a)
    else if (a === '--timeout') out.timeout = flt(need(++i, a), a)
    else if (a === '--mops-timeout') out.mopsTimeout = flt(need(++i, a), a)
    else throw new Error(`unrecognized arguments: ${a}`)
  }

  if (!out.airDate) throw new Error('the following arguments are required: --air-date')
  if (!out.out) throw new Error('the following arguments are required: --out')
  return out
}

/**
 * @param {readonly string[]} [argv]
 * @returns {Promise<number>}
 */
export async function main(argv = process.argv.slice(2)) {
  /** @type {ReturnType<typeof parseCliArgs>} */
  let args
  /** @type {Record<string, unknown> | null} */
  let manifest
  try {
    args = parseCliArgs(argv)
    if (args.refetchFrom) {
      manifest = await refetchAmbushData({
        firstDir: args.refetchFrom,
        outDir: args.out,
        airDate: args.airDate,
        cacheDir: args.cacheDir,
        holidayFiles: args.holidays,
        episode: args.episode,
        timeout: args.timeout,
      })
    } else {
      manifest = await buildAmbushData({
        airDate: args.airDate,
        outDir: args.out,
        rawDir: args.rawDir,
        cacheDir: args.cacheDir,
        holidayFiles: args.holidays,
        episode: args.episode,
        feedNumber: args.feedNumber,
        deadlineSeconds: args.deadlineSeconds,
        spacing: args.spacing,
        mopsSpacing: args.mopsSpacing,
        timeout: args.timeout,
        mopsTimeout: args.mopsTimeout,
      })
    }
    if (manifest === null) return 0
  } catch (err) {
    process.stderr.write(`STOPPED: ${errMsg(err)}\n`)
    return 2
  }

  /** @type {Record<string, number>} */
  const files = {}
  const manifestFiles = /** @type {Record<string, FileMeta>} */ (manifest.files)
  for (const [k, v] of Object.entries(manifestFiles)) {
    files[k] = v.rows
  }
  const summary = {
    status: 'OK',
    prev_close_date: manifest.prev_close_date,
    last_close_date: manifest.last_close_date,
    institutional_complete: manifest.institutional_complete,
    files,
  }
  process.stdout.write(`${pyJsonDumps(summary, null)}\n`)
  return 0
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = await main()
}
