/**
 * Official-data parsers reusing market-fetch.mjs and research-mainline-strategy.mjs.
 */
import { colIndex, TWSE_NO_DATA_STATUS, ymd } from '../market-fetch.mjs'
import { parseResearchMainlineTradingCalendar } from '../research-mainline-strategy.mjs'
import { dec, decAbs, decAdd, decCmp, decFromInt, decSub, NO } from './decimal.mjs'
import { cleanWs, parseIsoDateParts, parseRocDate, parseRocYm } from './format.mjs'

/**
 * @typedef {import('./decimal.mjs').Dec} Dec
 * @typedef {[string, Dec | null, '上市' | '上櫃']} QuoteEntry
 * @typedef {[Dec, Dec, Dec, Dec]} FlowEntry
 * @typedef {[Dec | null, Dec | null, Dec | null, boolean]} IncEntry
 * @typedef {{ code: string, name: string, market: '上市' | '上櫃', start: string, end: string, interval: string }} DisposalRow
 */

const ONE_DEC = decFromInt(1)
const CODE_4_RE = /^\d{4}$/u
const STOCK_4_RE = /^[1-9]\d{3}$/u
/** @type {Record<string, number>} */
const ZH_DIGIT = {
  零: 0,
  一: 1,
  二: 2,
  三: 3,
  四: 4,
  五: 5,
  六: 6,
  七: 7,
  八: 8,
  九: 9,
}

/**
 * @param {unknown} v
 * @returns {v is Record<string, unknown>}
 */
export function isRecord(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v)
}

const UTF8_STRICT = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })

/**
 * @param {Buffer | Uint8Array} raw
 * @returns {unknown}
 */
export function parseJsonUtf8(raw) {
  return JSON.parse(UTF8_STRICT.decode(raw))
}

/**
 * Format string or null like Python `%r` (`'...'` or `None`).
 * @param {unknown} v
 * @returns {string}
 */
function pyRepr(v) {
  if (v === null || v === undefined) return 'None'
  const s = String(v)
  if (s.includes("'") && !s.includes('"')) {
    return `"${s}"`
  }
  return `'${s.replaceAll('\\', '\\\\').replaceAll("'", "\\'")}'`
}

/**
 * Delegate TWSE holiday table parsing to the canonical JS calendar parser.
 * @param {Buffer | Uint8Array} raw
 * @returns {{ years: Set<number>, closed: Set<string> }}
 */
export function parseTwseHolidays(raw) {
  UTF8_STRICT.decode(raw)
  const cal = parseResearchMainlineTradingCalendar(raw)
  return {
    years: new Set(cal.years),
    closed: new Set(cal.closed_dates),
  }
}

/**
 * @param {Buffer} raw
 * @param {string} expectedDate
 * @returns {Map<string, QuoteEntry>}
 */
export function parseTwseMiIndex(raw, expectedDate) {
  const b = parseJsonUtf8(raw)
  if (!isRecord(b)) throw new Error('上市收盤格式非物件')
  if (b.date !== ymd(expectedDate)) {
    throw new Error(`上市收盤日期不符：回 ${pyRepr(b.date)}，要 ${expectedDate}`)
  }
  const tables = Array.isArray(b.tables) ? b.tables : []
  const t = tables.find((x) => isRecord(x) && String(x.title ?? '').includes('每日收盤行情'))
  if (!isRecord(t) || !Array.isArray(t.fields) || !Array.isArray(t.data)) {
    throw new Error('上市收盤找不到「每日收盤行情」表')
  }
  const fields = t.fields.map(String)
  const iCode = colIndex(fields, '證券代號')
  const iName = colIndex(fields, '證券名稱')
  const iClose = colIndex(fields, '收盤價')
  const minLen = Math.max(iCode, iName, iClose) + 1

  /** @type {Map<string, QuoteEntry>} */
  const out = new Map()
  for (const r of t.data) {
    if (!Array.isArray(r) || r.length < minLen) {
      throw new Error(`上市收盤資料列格式或欄數不合：${expectedDate}`)
    }
    out.set(String(r[iCode] ?? '').trim(), [
      String(r[iName] ?? '').trim(),
      dec(r[iClose]),
      '上市',
    ])
  }
  if (out.size === 0) {
    throw new Error(`上市收盤是空的：${expectedDate}`)
  }
  return out
}

/**
 * @param {Buffer} raw
 * @param {string} expectedDate
 * @returns {Map<string, QuoteEntry>}
 */
export function parseTpexQuotes(raw, expectedDate) {
  const b = parseJsonUtf8(raw)
  if (!isRecord(b)) throw new Error('上櫃收盤格式非物件')
  if (b.date !== ymd(expectedDate)) {
    throw new Error(`上櫃收盤日期不符：回 ${pyRepr(b.date)}，要 ${expectedDate}`)
  }
  const tables = Array.isArray(b.tables) ? b.tables : []
  const t = tables.find((x) => isRecord(x) && String(x.title ?? '').includes('上櫃股票行情'))
  if (!isRecord(t) || !Array.isArray(t.fields) || !Array.isArray(t.data)) {
    throw new Error('上櫃收盤找不到「上櫃股票行情」表')
  }
  const fields = t.fields.map((x) => String(x).trim())
  const iCode = colIndex(fields, '代號')
  const iName = colIndex(fields, '名稱')
  const iClose = colIndex(fields, '收盤')
  const minLen = Math.max(iCode, iName, iClose) + 1

  /** @type {Map<string, QuoteEntry>} */
  const out = new Map()
  for (const r of t.data) {
    if (!Array.isArray(r) || r.length < minLen) {
      throw new Error(`上櫃收盤資料列格式或欄數不合：${expectedDate}`)
    }
    out.set(String(r[iCode] ?? '').trim(), [
      String(r[iName] ?? '').trim(),
      dec(r[iClose]),
      '上櫃',
    ])
  }
  if (out.size === 0) {
    throw new Error(`上櫃收盤是空的：${expectedDate}`)
  }
  return out
}

/**
 * @param {Buffer} raw
 * @param {string} expectedDate
 * @returns {Map<string, FlowEntry>}
 */
export function parseTwseT86(raw, expectedDate) {
  const b = parseJsonUtf8(raw)
  if (!isRecord(b)) throw new Error('T86 格式非物件')
  if (b.stat !== undefined && b.stat !== null && b.stat !== 'OK') {
    throw new Error(`T86 尚未公布或回傳 ${pyRepr(b.stat)}`)
  }
  if (b.date !== ymd(expectedDate)) {
    throw new Error(`T86 日期不符：回 ${pyRepr(b.date)}，要 ${expectedDate}`)
  }
  const rows = b.data
  if (!Array.isArray(rows) || rows.length === 0) {
    throw new Error(`T86 資料是空的：${expectedDate}`)
  }
  const fields = Array.isArray(b.fields) ? b.fields.map(String) : []
  const iF1 = colIndex(fields, '外陸資買賣超股數(不含外資自營商)')
  const iF2 = colIndex(fields, '外資自營商買賣超股數')
  const iT = colIndex(fields, '投信買賣超股數')
  const iD = colIndex(fields, '自營商買賣超股數')
  const iTot = colIndex(fields, '三大法人買賣超股數')
  const minLen = Math.max(0, iF1, iF2, iT, iD, iTot) + 1

  /** @type {Map<string, FlowEntry>} */
  const out = new Map()
  for (const r of rows) {
    if (!Array.isArray(r) || r.length < minLen) {
      throw new Error(`T86 資料列格式或欄數不合：${expectedDate}`)
    }
    const f1 = dec(r[iF1])
    const f2 = dec(r[iF2])
    const tr = dec(r[iT])
    const dl = dec(r[iD])
    const tot = dec(r[iTot])
    if (!f1 || !f2 || !tr || !dl || !tot) continue
    const fr = decAdd(f1, f2)
    const sumDiff = decAbs(decSub(decAdd(decAdd(fr, tr), dl), tot))
    if (decCmp(sumDiff, ONE_DEC) > 0) {
      throw new Error(`T86 三大法人加總不合：${String(r[0])} ${expectedDate}`)
    }
    out.set(String(r[0] ?? '').trim(), [fr, tr, dl, tot])
  }
  if (out.size === 0) {
    throw new Error(`T86 無有效列：${expectedDate}`)
  }
  return out
}

/**
 * @param {Buffer} raw
 * @param {string} expectedDate
 * @returns {Map<string, FlowEntry>}
 */
export function parseTpexInsti(raw, expectedDate) {
  const b = parseJsonUtf8(raw)
  if (!isRecord(b)) throw new Error('上櫃法人格式非物件')
  if (b.date !== ymd(expectedDate)) {
    throw new Error(`上櫃法人日期不符：回 ${pyRepr(b.date)}，要 ${expectedDate}`)
  }
  const t = Array.isArray(b.tables) ? b.tables[0] : null
  if (!isRecord(t)) {
    throw new Error(`上櫃法人無表格：${expectedDate}`)
  }
  const fields = Array.isArray(t.fields) ? t.fields : []
  const rows = t.data
  if (fields.length !== 24 || !String(fields[23] ?? '').startsWith('三大法人')) {
    throw new Error(`上櫃法人欄位格式改變：${fields.length} 欄`)
  }
  if (!Array.isArray(rows) || rows.length === 0) {
    throw new Error(`上櫃法人資料是空的：${expectedDate}`)
  }

  /** @type {Map<string, FlowEntry>} */
  const out = new Map()
  for (const r of rows) {
    if (!Array.isArray(r) || r.length < 24) {
      throw new Error(`上櫃法人資料列格式或欄數不合：${expectedDate}`)
    }
    const fr = dec(r[10])
    const tr = dec(r[13])
    const dl = dec(r[22])
    const tot = dec(r[23])
    if (!fr || !tr || !dl || !tot) continue
    const sumDiff = decAbs(decSub(decAdd(decAdd(fr, tr), dl), tot))
    if (decCmp(sumDiff, ONE_DEC) > 0) {
      throw new Error(`上櫃法人三大法人加總不合：${String(r[0])} ${expectedDate}`)
    }
    out.set(String(r[0] ?? '').trim(), [fr, tr, dl, tot])
  }
  if (out.size === 0) {
    throw new Error(`上櫃法人無有效列：${expectedDate}`)
  }
  return out
}

/**
 * @param {string} mkName
 * @param {string} day
 * @param {Map<string, FlowEntry>} parsedMap
 * @param {Set<string>} roster
 * @returns {void}
 */
export function checkFlowCoverage(mkName, day, parsedMap, roster) {
  if (roster.size < 100) return
  let hit = 0
  for (const c of roster) {
    if (parsedMap.has(c)) hit += 1
  }
  if (hit * 100 < roster.size * 60) {
    throw new Error(`${mkName}三大法人 ${day} 對到名冊比例過低（${hit}/${roster.size}，低於 60%）`)
  }
}

/**
 * @param {Buffer} raw
 * @param {string} expS
 * @param {string} expE
 * @param {string} d0
 * @param {string} d1
 * @param {{ replay?: boolean }} [opts]
 * @returns {Map<string, string>}
 */
export function parseTwseExDone(raw, expS, expE, d0, d1, { replay = false } = {}) {
  const obj = parseJsonUtf8(raw)
  /** @type {Map<string, string>} */
  const exw = new Map()
  if (replay) {
    const data = isRecord(obj) && Array.isArray(obj.data) ? obj.data : []
    for (const r of data) {
      if (!Array.isArray(r)) throw new Error('TWT49U 資料列非陣列')
      if (r.length <= 1) continue
      const d = parseRocDate(r[0])
      if (d && d > d0 && d <= d1) {
        exw.set(String(r[1] ?? '').trim(), d)
      }
    }
    return exw
  }
  if (!isRecord(obj)) throw new Error('TWT49U 格式非物件')
  const stat = obj.stat
  const noData = stat === TWSE_NO_DATA_STATUS
  if (stat !== 'OK' && !noData) {
    throw new Error(`TWT49U stat=${pyRepr(stat ?? null)}`)
  }
  if (noData && obj.data !== undefined && (!Array.isArray(obj.data) || obj.data.length !== 0)) {
    throw new Error('TWT49U stat=NO_DATA 卻有 data 或格式不合法')
  }
  const params = isRecord(obj.params) ? obj.params : {}
  const gotS = String(obj.strDate || obj.startDate || params.strDate || params.startDate || '').replace(/\D/gu, '')
  const gotE = String(obj.endDate || params.endDate || '').replace(/\D/gu, '')
  const hasRange = ['strDate', 'startDate', 'endDate'].some(
    (k) => Object.hasOwn(obj, k) || Object.hasOwn(params, k),
  )
  if (!(noData && !hasRange) && (gotS !== expS || gotE !== expE)) {
    throw new Error(`上市本週除權息日期範圍不符（回 ${gotS || '無'}~${gotE || '無'}，要 ${expS}~${expE}）`)
  }
  if (!noData) {
    const fields = obj.fields
    if (
      !Array.isArray(fields)
      || fields.length < 2
      || fields[0] !== '資料日期'
      || fields[1] !== '股票代號'
      || !Array.isArray(obj.data)
    ) {
      throw new Error('TWT49U stat=OK 但 fields/data 不合法')
    }
    for (const r of obj.data) {
      if (!Array.isArray(r)) throw new Error('TWT49U 資料列非陣列')
      if (r.length <= 1) continue
      const d = parseRocDate(r[0])
      if (d && d > d0 && d <= d1) {
        exw.set(String(r[1] ?? '').trim(), d)
      }
    }
  }
  return exw
}

/**
 * @param {string} html
 * @param {(raw: string) => string} norm
 * @returns {string[][]}
 */
function extractHtmlRows(html, norm) {
  /** @type {string[][]} */
  const rows = []
  const rowRe = /<tr[^>]*>([\s\S]*?)<\/tr>/gu
  /** @type {RegExpExecArray | null} */
  let rm
  while ((rm = rowRe.exec(html)) !== null) {
    const cellRe = /<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gu
    /** @type {string[]} */
    const cells = []
    /** @type {RegExpExecArray | null} */
    let cm
    while ((cm = cellRe.exec(rm[1] ?? '')) !== null) {
      cells.push(norm(cm[1] ?? ''))
    }
    rows.push(cells)
  }
  return rows
}

/**
 * @param {Buffer} raw
 * @returns {boolean}
 */
export function validMopsIncHtml(raw) {
  const text = raw.toString('utf8')
  const trs = text.match(/<tr/gu)
  return (trs !== null && trs.length >= 500) || (text.includes('公司代號') && text.includes('營業收入'))
}

/**
 * @param {Buffer} raw
 * @returns {Map<string, IncEntry>}
 */
export function parseMopsIncHtml(raw) {
  /** @type {string[] | null} */
  let head = null
  /** @type {Map<string, IncEntry>} */
  const out = new Map()
  const norm = (/** @type {string} */ z) => z.replace(/<[^>]+>/gu, '').replace(/\s+|&nbsp;/gu, '')
  for (const cells of extractHtmlRows(raw.toString('utf8'), norm)) {
    if (cells.length > 0 && cells[0] === '公司代號') {
      head = cells
      continue
    }
    const code = cells[0] ?? ''
    if (!head || cells.length !== head.length || !CODE_4_RE.test(code)) continue
    const h = head
    /**
     * @param {readonly string[]} keys
     * @returns {Dec | null}
     */
    const pick = (keys) => {
      for (const k of keys) {
        const idx = h.indexOf(k)
        if (idx !== -1) {
          const v = dec(cells[idx])
          if (v !== null) return v
        }
      }
      return null
    }
    const hasMargin =
      h.includes('營業收入') &&
      (h.includes('營業毛利（毛損）') || h.includes('營業毛利（毛損）淨額'))
    out.set(code, [
      pick(['營業收入', '淨收益', '收益', '收入']),
      pick(['營業毛利（毛損）淨額', '營業毛利（毛損）']),
      pick(['營業利益（損失）', '營業利益']),
      hasMargin,
    ])
  }
  return out
}

/**
 * @param {Buffer} raw
 * @param {number} rocY
 * @param {number} cm
 * @returns {'ok' | 'ok_未核日期'}
 */
export function verifyMopsConfPeriod(raw, rocY, cm) {
  const text = raw.toString('utf8')
  const hasHdr =
    text.includes('公司代號') ||
    text.includes('召開法人說明會') ||
    /<td[^>]*>\s*\d{4}\s*<\/td>/u.test(text)
  if (!hasHdr && !text.includes('查無資料') && !text.includes('無符合條件')) {
    throw new Error('法說會頁缺少表頭且非查無資料（可能被擋流量）')
  }
  const ymHits = Array.from(text.matchAll(/(\d{2,3})\s*年\s*(\d{1,2})\s*月/gu)).map(
    (m) => /** @type {[number, number]} */ ([Number(m[1]), Number(m[2])]),
  )
  if (ymHits.length > 0) {
    if (!ymHits.some(([y, mo]) => y === rocY && mo === cm)) {
      throw new Error(`法說會月份不符：回 (${ymHits[0]?.[0]}, ${ymHits[0]?.[1]})，要 ${rocY}年${cm}月`)
    }
    return 'ok'
  }
  const rowDates = (text.match(/\d{2,3}\/\d{2}\/\d{2}/gu) ?? [])
    .map(parseRocDate)
    .filter((d) => d !== null)
  if (rowDates.length > 0) {
    const expPrefix = `${String(rocY + 1911).padStart(4, '0')}-${String(cm).padStart(2, '0')}-`
    if (!rowDates.some((d) => d.startsWith(expPrefix))) {
      throw new Error(`法說會內容日期不在 ${rocY}年${cm}月`)
    }
    return 'ok'
  }
  return 'ok_未核日期'
}

/**
 * @param {Buffer} raw
 * @param {number} rocY
 * @param {number} pq
 * @returns {'ok' | 'ok_未核日期'}
 */
export function verifyMopsIncPeriod(raw, rocY, pq) {
  /** @type {Record<string, number>} */
  const qMap = { 一: 1, 二: 2, 三: 3, 四: 4, 1: 1, 2: 2, 3: 3, 4: 4 }
  /** @type {Array<[number, number]>} */
  const hits = []
  for (const m of raw.toString('utf8').matchAll(/(\d{2,3})\s*年\s*第\s*([0-9一二三四]{1,2})\s*季/gu)) {
    const qs = m[2] ?? ''
    const qv = Object.hasOwn(qMap, qs)
      ? qMap[qs]
      : (/^\d+$/u.test(qs) ? Number(qs) : undefined)
    if (qv !== undefined) {
      hits.push([Number(m[1]), qv])
    }
  }
  if (hits.length > 0) {
    if (!hits.some(([y, q]) => y === rocY && q === pq)) {
      throw new Error(`季損益期別不符：回 (${hits[0]?.[0]}, ${hits[0]?.[1]})，要 ${rocY}年第${pq}季`)
    }
    return 'ok'
  }
  return 'ok_未核日期'
}

/**
 * @param {unknown} obj
 * @param {string} key
 * @param {{ ym?: boolean }} [opts]
 * @returns {string | null}
 */
export function firstRowDate(obj, key, { ym = false } = {}) {
  if (!Array.isArray(obj) || obj.length === 0 || !isRecord(obj[0])) return null
  if (!ym) return parseRocDate(obj[0][key])
  const got = parseRocYm(obj[0][key])
  return got ? `${got[0]}-${String(got[1]).padStart(2, '0')}` : null
}

/**
 * @param {unknown} obj
 * @returns {string | null}
 */
export function twseDateField(obj) {
  if (!isRecord(obj)) return null
  const rawV = String(obj.date ?? '').trim()
  if (/^\d{8}$/u.test(rawV)) {
    return `${rawV.slice(0, 4)}-${rawV.slice(4, 6)}-${rawV.slice(6, 8)}`
  }
  return parseRocDate(rawV)
}

/**
 * @param {unknown} obj
 * @param {string} key
 * @returns {string | null}
 */
export function latestRowDate(obj, key) {
  if (!Array.isArray(obj)) return null
  /** @type {string | null} */
  let maxDate = null
  for (const r of obj) {
    if (!isRecord(r) || !r[key]) continue
    const d = parseRocDate(r[key])
    if (d && (maxDate === null || d > maxDate)) {
      maxDate = d
    }
  }
  return maxDate
}

/**
 * @param {Buffer} raw
 * @param {Set<string>} windowSet
 * @param {string} mopsConfSrc
 * @returns {Array<[string, string, string, string, string, string]>}
 */
export function parseMopsConfHtml(raw, windowSet, mopsConfSrc) {
  /** @type {Set<string>} */
  const seen = new Set()
  /** @type {Array<[string, string, string, string, string, string]>} */
  const out = []
  const norm = (/** @type {string} */ z) => cleanWs(z.replace(/<[^>]+>|&nbsp;/gu, ' '))
  for (const cells of extractHtmlRows(raw.toString('utf8'), norm)) {
    const code = cells[0] ?? ''
    if (cells.length < 6 || !CODE_4_RE.test(code)) continue
    const dates = (cells[2] ?? '').match(/\d{2,3}\/\d{2}\/\d{2}/gu) ?? []
    const hit = dates.map(parseRocDate).find((d) => d !== null && windowSet.has(d)) ?? null
    if (hit !== null) {
      /** @type {[string, string, string, string, string, string]} */
      const tuple = [hit, code, '法說會', cells[3] ?? '', cells[5] ?? '', mopsConfSrc]
      const k = tuple.join('\0')
      if (!seen.has(k)) {
        seen.add(k)
        out.push(tuple)
      }
    }
  }
  return out
}

/**
 * @param {string} raw
 * @returns {number | null}
 */
function zhOrInt(raw) {
  const s = raw.trim()
  if (/^\d+$/u.test(s)) return Number(s)
  if (s === '廿') return 20
  if (s.includes('十')) {
    const idx = s.indexOf('十')
    const left = s.slice(0, idx)
    const right = s.slice(idx + 1)
    const tens = left ? (ZH_DIGIT[left] ?? 1) : 1
    const ones = right ? (ZH_DIGIT[right] ?? 0) : 0
    return tens * 10 + ones
  }
  if (s.startsWith('廿')) {
    return 20 + (ZH_DIGIT[s.slice(1)] ?? 0)
  }
  return Object.hasOwn(ZH_DIGIT, s) ? (ZH_DIGIT[s] ?? null) : null
}

/**
 * @param {unknown} text
 * @returns {[string | null, string | null]}
 */
export function parseDisposalPeriod(text) {
  const raw = text !== null && text !== undefined ? String(text) : ''
  const parts = raw.trim().split(/\s*[～~至]\s*/u)
  if (parts.length < 2) return [null, null]
  return [
    parseRocDate((parts[0] ?? '').trim()),
    parseRocDate((parts[1] ?? '').trim()),
  ]
}

/**
 * @param {unknown} text
 * @returns {string}
 */
export function extractMatchInterval(text) {
  const raw = text !== null && text !== undefined ? String(text) : ''
  const m = /約每\s*([0-9一二三四五六七八九十廿]+)\s*分鐘/u.exec(raw)
  const val = m ? zhOrInt(m[1] ?? '') : null
  return val !== null ? `約每 ${val} 分鐘` : NO
}

/**
 * @param {string} code
 * @param {string} name
 * @param {string} [extra]
 * @returns {boolean}
 */
export function isNonStockSecurity(code, name, extra = '') {
  if (!STOCK_4_RE.test(code.trim())) return true
  const blob = `${name} ${extra}`
  return ['轉換公司債', '交換公司債', '認購', '認售', '權證'].some((k) => blob.includes(k))
}

/**
 * @param {unknown} obj
 * @param {string} minDate
 * @param {string} maxDate
 * @param {string | null} [fetchDay]
 * @returns {[string, boolean]}
 */
export function parseTwsePunishDate(obj, minDate, maxDate, fetchDay = null) {
  if (!isRecord(obj)) throw new Error('上市處置格式非物件')
  const title = String(obj.title ?? '')
  if (!title.includes('公布處置有價證券資訊')) {
    throw new Error('上市處置標題缺少「公布處置有價證券資訊」')
  }
  if (title.includes('資訊更新日期')) {
    const m = /資訊更新日期[：:]\s*([0-9/-]+)/u.exec(title)
    if (!m) throw new Error('上市處置「資訊更新日期」格式不符')
    const got = parseRocDate(m[1])
    if (!got || got < minDate || got > maxDate) {
      throw new Error(`上市處置更新日期不符：回 ${pyRepr(got)}，可接受 ${minDate} 到 ${maxDate}`)
    }
    return [got, true]
  }

  const openCnt = title.match(/[(\uff08]/gu)?.length ?? 0
  const closeCnt = title.match(/[)\uff09]/gu)?.length ?? 0
  const parens = Array.from(title.matchAll(/\(([^()]*)\)|（([^（）]*)）/gu))
  if (openCnt === 0 && closeCnt === 0) {
    throw new Error('上市處置標題缺少「資訊更新日期」，且無日期範圍括號')
  }
  if (openCnt !== 1 || closeCnt !== 1 || parens.length !== 1) {
    throw new Error('上市處置標題缺少「資訊更新日期」，且括號格式異常')
  }

  const inner = ((parens[0]?.[1] || parens[0]?.[2]) ?? '').trim()
  const rm = /^(\d{2,3}[/-]\d{1,2}[/-]\d{1,2}|\d{4}[/-]\d{2}[/-]\d{2})\s*[至~～]\s*(\d{2,3}[/-]\d{1,2}[/-]\d{1,2}|\d{4}[/-]\d{2}[/-]\d{2})$/u.exec(inner)
  if (!rm) {
    throw new Error(`上市處置標題缺少「資訊更新日期」，且括號範圍格式不符：${pyRepr(inner)}`)
  }
  const sIso = parseRocDate(rm[1])
  const eIso = parseRocDate(rm[2])
  let ok = false
  if (sIso && eIso) {
    try {
      parseIsoDateParts(sIso)
      parseIsoDateParts(eIso)
      ok = eIso >= sIso
    } catch {
      ok = false
    }
  }
  if (!ok || !sIso) {
    throw new Error(`上市處置標題缺少「資訊更新日期」，且括號日期範圍無效：${pyRepr(inner)}`)
  }
  if (!fetchDay || sIso !== fetchDay) {
    throw new Error(`上市處置標題缺少「資訊更新日期」，括號起日不符抓取當天：回 ${pyRepr(sIso)}，要 ${pyRepr(fetchDay)}`)
  }
  return [sIso, false]
}

/**
 * @param {unknown} obj
 * @param {string} ws
 * @param {string} we
 * @returns {DisposalRow[]}
 */
export function parseTwsePunishRows(obj, ws, we) {
  if (!isRecord(obj)) throw new Error('上市處置格式非物件')
  const fields = obj.fields ?? []
  const data = obj.data ?? []
  if (!Array.isArray(fields) || !Array.isArray(data)) {
    throw new Error('上市處置缺少 fields/data')
  }
  const fn = fields.map(String)
  const missing = ['證券代號', '證券名稱', '處置起迄時間', '處置內容'].filter((k) => !fn.includes(k))
  if (missing.length > 0) {
    throw new Error(`上市處置缺少必要欄位：${missing.sort().join('、')}`)
  }
  const iCode = fn.indexOf('證券代號')
  const iName = fn.indexOf('證券名稱')
  const iCond = fn.indexOf('處置條件')
  const iPeriod = fn.indexOf('處置起迄時間')
  const iContent = fn.indexOf('處置內容')

  /** @type {DisposalRow[]} */
  const out = []
  let readable = 0
  for (const r of data) {
    if (!Array.isArray(r) || r.length !== fn.length) continue
    const code = String(r[iCode] ?? '').trim()
    const name = String(r[iName] ?? '').trim()
    const [s, e] = parseDisposalPeriod(r[iPeriod])
    if (code && s && e) readable += 1
    const cond = iCond >= 0 ? String(r[iCond] ?? '') : ''
    if (isNonStockSecurity(code, name, cond) || !s || !e || s > we || e < ws) continue
    out.push({
      code,
      name,
      market: '上市',
      start: s,
      end: e,
      interval: extractMatchInterval(r[iContent]),
    })
  }
  if (data.length > 0 && readable === 0) {
    throw new Error('上市處置有資料但無任何可讀列')
  }
  return out
}

/**
 * @param {unknown} obj
 * @param {string} ws
 * @param {string} we
 * @returns {DisposalRow[]}
 */
export function parseTpexDisposalRows(obj, ws, we) {
  if (!Array.isArray(obj)) throw new Error('上櫃處置格式非陣列')
  const reqKeys = ['SecuritiesCompanyCode', 'CompanyName', 'DispositionPeriod', 'DisposalCondition']

  /** @type {DisposalRow[]} */
  const out = []
  let readable = 0
  for (const r of obj) {
    if (!isRecord(r) || !reqKeys.every((k) => Object.hasOwn(r, k))) continue
    const code = String(r.SecuritiesCompanyCode ?? '').trim()
    const name = String(r.CompanyName ?? '').trim()
    const [s, e] = parseDisposalPeriod(r.DispositionPeriod)
    if (code && s && e) readable += 1
    if (isNonStockSecurity(code, name, String(r.DispositionReasons ?? '')) || !s || !e || s > we || e < ws) {
      continue
    }
    out.push({
      code,
      name,
      market: '上櫃',
      start: s,
      end: e,
      interval: extractMatchInterval(r.DisposalCondition),
    })
  }
  if (obj.length > 0 && readable === 0) {
    throw new Error('上櫃處置有資料但無任何可讀列')
  }
  return out
}
