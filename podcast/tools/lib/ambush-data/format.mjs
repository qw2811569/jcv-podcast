/**
 * Formatting, code-point sorting, CSV/JSON serialization, Taipei time, and ROC date helpers.
 */
import fs from 'node:fs'
import { NO } from './decimal.mjs'

const TAIPEI_OFFSET_MS = 8 * 3600_000
const WEEKDAY_ZH = '一二三四五六日'

/**
 * Unicode code-point comparison matching Python str ordering (never localeCompare).
 * @param {string} a
 * @param {string} b
 * @returns {number}
 */
export function compareCodePoint(a, b) {
  let i = 0
  let j = 0
  while (i < a.length && j < b.length) {
    const ca = a.codePointAt(i) ?? 0
    const cb = b.codePointAt(j) ?? 0
    if (ca !== cb) return ca < cb ? -1 : 1
    i += ca > 0xffff ? 2 : 1
    j += cb > 0xffff ? 2 : 1
  }
  if (i < a.length) return 1
  if (j < b.length) return -1
  return 0
}

/**
 * @param {readonly string[]} a
 * @param {readonly string[]} b
 * @returns {number}
 */
export function compareTuple(a, b) {
  const len = Math.min(a.length, b.length)
  for (let i = 0; i < len; i += 1) {
    const c = compareCodePoint(a[i] ?? '', b[i] ?? '')
    if (c !== 0) return c
  }
  return a.length - b.length
}

/**
 * @param {unknown} val
 * @returns {string}
 */
function csvCell(val) {
  const s = val === null || val === undefined ? '' : String(val)
  if (s.includes(',') || s.includes('"') || s.includes('\r') || s.includes('\n')) {
    return `"${s.replaceAll('"', '""')}"`
  }
  return s
}

/**
 * UTF-8 BOM + CRLF CSV matching Python csv.writer default excel dialect.
 * @param {readonly unknown[]} header
 * @param {readonly (readonly unknown[])[]} rows
 * @returns {Buffer}
 */
export function serializeCsv(header, rows) {
  const lines = [header.map(csvCell).join(',')]
  for (const row of rows) {
    lines.push(row.map(csvCell).join(','))
  }
  return Buffer.from(`\uFEFF${lines.join('\r\n')}\r\n`, 'utf8')
}

/**
 * @param {string} s
 * @returns {string}
 */
function pyJsonString(s) {
  let out = '"'
  for (let i = 0; i < s.length; i += 1) {
    const ch = s.charCodeAt(i)
    if (ch === 0x22) out += '\\"'
    else if (ch === 0x5c) out += '\\\\'
    else if (ch === 0x08) out += '\\b'
    else if (ch === 0x0c) out += '\\f'
    else if (ch === 0x0a) out += '\\n'
    else if (ch === 0x0d) out += '\\r'
    else if (ch === 0x09) out += '\\t'
    else if (ch < 0x20) out += `\\u${ch.toString(16).padStart(4, '0')}`
    else out += s[i]
  }
  return `${out}"`
}

/**
 * Byte-identical Python json.dumps(value, ensure_ascii=False, indent=indent).
 * @param {unknown} value
 * @param {number | null} [indent]
 * @param {number} [level]
 * @returns {string}
 */
export function pyJsonDumps(value, indent = null, level = 0) {
  if (value === null || value === undefined) return 'null'
  if (typeof value === 'boolean') return value ? 'true' : 'false'
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return String(value)
    return Object.is(value, -0) ? '-0' : String(value)
  }
  if (typeof value === 'string') return pyJsonString(value)

  if (Array.isArray(value)) {
    if (value.length === 0) return '[]'
    if (indent === null) {
      return `[${value.map((x) => pyJsonDumps(x, null, 0)).join(', ')}]`
    }
    const pad = ' '.repeat(indent * (level + 1))
    const closePad = ' '.repeat(indent * level)
    const items = value.map((x) => `${pad}${pyJsonDumps(x, indent, level + 1)}`)
    return `[\n${items.join(',\n')}\n${closePad}]`
  }

  if (typeof value === 'object') {
    const rec = /** @type {Record<string, unknown>} */ (value)
    const keys = Object.keys(rec).filter((k) => rec[k] !== undefined)
    if (keys.length === 0) return '{}'
    if (indent === null) {
      return `{${keys.map((k) => `${pyJsonString(k)}: ${pyJsonDumps(rec[k], null, 0)}`).join(', ')}}`
    }
    const pad = ' '.repeat(indent * (level + 1))
    const closePad = ' '.repeat(indent * level)
    const entries = keys.map((k) => `${pad}${pyJsonString(k)}: ${pyJsonDumps(rec[k], indent, level + 1)}`)
    return `{\n${entries.join(',\n')}\n${closePad}}`
  }

  return 'null'
}

/**
 * Fixed UTC+8 ISO string truncating sub-seconds like Python strftime('%S').
 * @param {Date | number} dateOrMs
 * @returns {string}
 */
export function formatTaipeiIso(dateOrMs) {
  const ms = typeof dateOrMs === 'number' ? dateOrMs : dateOrMs.getTime()
  const d = new Date(Math.floor(ms / 1000) * 1000 + TAIPEI_OFFSET_MS)
  const pad = (/** @type {number} */ n, w = 2) => String(n).padStart(w, '0')
  return `${pad(d.getUTCFullYear(), 4)}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}+08:00`
}

/**
 * @param {Date | number} dateOrMs
 * @returns {string}
 */
export function taipeiDateIso(dateOrMs) {
  return formatTaipeiIso(dateOrMs).slice(0, 10)
}

/**
 * @param {string} isoDate
 * @param {number} hh
 * @param {number} mm
 * @param {number} [ss]
 * @returns {number}
 */
export function taipeiDateTimeMs(isoDate, hh, mm, ss = 0) {
  const { year, month, day } = parseIsoDateParts(isoDate)
  return Date.UTC(year, month - 1, day, hh - 8, mm, ss)
}

/**
 * @param {string} filePath
 * @returns {string}
 */
export function fileMtimeIso(filePath) {
  return formatTaipeiIso(fs.statSync(filePath).mtimeMs)
}

/**
 * @param {string} iso
 * @returns {{ year: number, month: number, day: number }}
 */
export function parseIsoDateParts(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/u.exec(iso)
  if (!m) {
    throw new Error(`Invalid isoformat string: '${iso}'`)
  }
  const year = Number(m[1])
  const month = Number(m[2])
  const day = Number(m[3])
  const check = new Date(Date.UTC(year, month - 1, day))
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() + 1 !== month ||
    check.getUTCDate() !== day
  ) {
    throw new Error(`Invalid calendar date: '${iso}'`)
  }
  return { year, month, day }
}

/**
 * @param {string} iso
 * @returns {string}
 */
export function validateIsoDate(iso) {
  parseIsoDateParts(iso)
  return iso
}

/**
 * @param {string} iso
 * @param {number} days
 * @returns {string}
 */
export function addIsoDays(iso, days) {
  const { year, month, day } = parseIsoDateParts(iso)
  const d = new Date(Date.UTC(year, month - 1, day + days))
  const y = String(d.getUTCFullYear()).padStart(4, '0')
  const m = String(d.getUTCMonth() + 1).padStart(2, '0')
  const dd = String(d.getUTCDate()).padStart(2, '0')
  return `${y}-${m}-${dd}`
}

/**
 * Weekday matching Python date.weekday(): 0=Mon .. 4=Fri .. 6=Sun.
 * @param {string} iso
 * @returns {number}
 */
export function isoWeekday(iso) {
  const { year, month, day } = parseIsoDateParts(iso)
  return (new Date(Date.UTC(year, month - 1, day)).getUTCDay() + 6) % 7
}

/**
 * @param {string} iso
 * @returns {string}
 */
export function mdDate(iso) {
  return `${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}`
}

/**
 * @param {string} iso
 * @returns {string}
 */
export function wdLabel(iso) {
  return `${iso}（${WEEKDAY_ZH[isoWeekday(iso)] ?? ''}）`
}

/**
 * @param {string} iso
 * @returns {string}
 */
export function wdShort(iso) {
  const p = parseIsoDateParts(iso)
  return `${p.month}/${p.day}（${WEEKDAY_ZH[isoWeekday(iso)] ?? ''}）`
}

/**
 * @param {readonly string[]} days
 * @returns {string}
 */
export function fmtDaySpan(days) {
  if (days.length === 0) return NO
  if (days.length === 1) return mdDate(days[0] ?? '')
  return `${mdDate(days[0] ?? '')} 到 ${mdDate(days[days.length - 1] ?? '')}`
}

/**
 * @param {string} lastCloseDate
 * @returns {[number, number]}
 */
export function latestQuarterFor(lastCloseDate) {
  const { year, month, day } = parseIsoDateParts(lastCloseDate)
  if (month > 11 || (month === 11 && day >= 15)) return [year, 3]
  if (month > 8 || (month === 8 && day >= 15)) return [year, 2]
  if (month > 5 || (month === 5 && day >= 16)) return [year, 1]
  return month >= 4 ? [year - 1, 4] : [year - 1, 3]
}

/**
 * @param {string} isoDate
 * @returns {[number, number]}
 */
export function prevCalendarMonth(isoDate) {
  const { year, month } = parseIsoDateParts(isoDate)
  return month === 1 ? [year - 1, 12] : [year, month - 1]
}

/**
 * @param {unknown} val
 * @returns {string | null}
 */
export function parseRocDate(val) {
  const s = (val !== null && val !== undefined ? String(val) : '').trim()
  let m = /^(\d{4})[-/](\d{2})[-/](\d{2})$/u.exec(s)
  if (m) {
    return `${m[1]}-${m[2]}-${m[3]}`
  }
  m = /(\d{3})(\d{2})(\d{2})/u.exec(s)
  if (m && !/\d{3}\D+\d{2}\D+\d{2}/u.test(s)) {
    return `${String(Number(m[1]) + 1911).padStart(4, '0')}-${m[2]}-${m[3]}`
  }
  m = /(\d{2,3})\D+(\d{1,2})\D+(\d{1,2})/u.exec(s)
  if (m) {
    const year = String(Number(m[1]) + 1911).padStart(4, '0')
    const month = String(Number(m[2])).padStart(2, '0')
    const day = String(Number(m[3])).padStart(2, '0')
    return `${year}-${month}-${day}`
  }
  return null
}

/**
 * @param {unknown} val
 * @returns {[number, number] | null}
 */
export function parseRocYm(val) {
  const s = (val !== null && val !== undefined ? String(val) : '').replace(/\s+/gu, '')
  let m = /^(\d{2,3})(\d{2})$/u.exec(s)
  if (m) return [Number(m[1]) + 1911, Number(m[2])]
  m = /^(\d{2,3})\D+(\d{1,2})$/u.exec(s)
  if (m) return [Number(m[1]) + 1911, Number(m[2])]
  m = /^(\d{4})\D?(\d{2})$/u.exec(s)
  return m ? [Number(m[1]), Number(m[2])] : null
}

/**
 * @param {unknown} val
 * @returns {string}
 */
export function cleanWs(val) {
  const raw = val !== null && val !== undefined ? String(val) : ''
  return raw.replace(/\s+/gu, ' ').trim()
}

/**
 * Slice by Unicode code points (matching Python `s[:maxLen]`).
 * @param {string} str
 * @param {number} maxLen
 * @returns {string}
 */
export function sliceCodePoints(str, maxLen) {
  if (str.length <= maxLen) return str
  return Array.from(str).slice(0, maxLen).join('')
}

/**
 * @param {Record<string, string | number>} params
 * @returns {Buffer}
 */
export function encodeFormBody(params) {
  const sp = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) {
    sp.append(k, String(v))
  }
  return Buffer.from(sp.toString(), 'utf8')
}
