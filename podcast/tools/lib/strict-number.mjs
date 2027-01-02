// 金融數值的嚴格解析：**先驗型別，再談有限性**。
//
// 為什麼要一支共用的：`Number(null) === 0`、`Number('') === 0`、`Number(true) === 1`、
// `Number(' 3 ') === 3`——全部是有限數，於是 `Number.isFinite(Number(v))` 對
// null／空字串／布林一律回 true。缺值就這樣偽裝成一個合法的 0。
//
// 2026-08-21 這個 repo 一天之內被同一個形狀打穿三次：
//   1. check-ep-return-basis 的 `Number(cash) || 0` 讓「配息卻沒還原」與公式抽驗兩道同時失效
//   2. 我修 (1) 時寫的 benchmark 檢查用 `Number.isFinite(Number(b[k]))`，
//      `start_value: null` 照樣過，然後 `s0 > 0` 不成立 → benchmarkReturnPct 留 null
//      → **每一列的 excess 重算整段被跳過**，checker EXIT 0 PASS（Codex R3 C-R3-P0-1）
//   3. 同一天寫的 atomProblems 用 `Number(atom.value)`，`value: null` 被當成有限的 0
//      → 缺門檻的 kill-switch 在發卡 gate 假綠（C-R3-P1-1）
//
// 也就是：**修這個 bug 的人自己又寫了兩次**。所以它必須是一支共用函式，不是每處各寫一遍。

import fs from 'node:fs'
import { fileURLToPath } from 'node:url'

const EMPTY_MEANS_ZERO_PATH = fileURLToPath(new URL('../../data/official-empty-means-zero-fields.json', import.meta.url))

/** @type {{ fields: Readonly<Record<string, Readonly<EmptyMeansZeroSpec>>>, patterns: Readonly<{ plain: RegExp, with_unit: RegExp }> } | null} */
let cachedOfficialNumberRules = null

/**
 * 懶載入共用白名單與數字格式 JSON（讀一次記住）：只用純數字函式（不碰空白＝0 白名單或字串數字格式）的呼叫端
 * 不得因缺少這份 JSON 而無法 import；真正查白名單或解析字串數字的那一刻缺檔或格式錯照舊停。
 * @returns {{ fields: Readonly<Record<string, Readonly<EmptyMeansZeroSpec>>>, patterns: Readonly<{ plain: RegExp, with_unit: RegExp }> }}
 */
function loadOfficialNumberRules() {
  if (cachedOfficialNumberRules !== null) return cachedOfficialNumberRules
  const parsed = JSON.parse(fs.readFileSync(EMPTY_MEANS_ZERO_PATH, 'utf8'))
  if (parsed?.schema_version !== 1 || !parsed.fields || typeof parsed.fields !== 'object' || Array.isArray(parsed.fields)) {
    throw new Error(`空白代表 0 白名單格式不合法：${EMPTY_MEANS_ZERO_PATH}`)
  }
  const entries = Object.entries(parsed.fields)
  if (entries.length === 0) {
    throw new Error(`空白代表 0 白名單不得為空：${EMPTY_MEANS_ZERO_PATH}`)
  }
  const rawPatterns = parsed.number_patterns
  if (
    !rawPatterns || typeof rawPatterns !== 'object' || Array.isArray(rawPatterns)
    || typeof rawPatterns.plain !== 'string' || !rawPatterns.plain.trim()
    || typeof rawPatterns.with_unit !== 'string' || !rawPatterns.with_unit.trim()
  ) {
    throw new Error(`數字格式規則 number_patterns 不合法：${EMPTY_MEANS_ZERO_PATH}`)
  }
  /** @type {RegExp} */
  let plain
  /** @type {RegExp} */
  let withUnit
  try {
    plain = new RegExp(rawPatterns.plain, 'u')
    withUnit = new RegExp(rawPatterns.with_unit, 'u')
  } catch (err) {
    throw new Error(`數字格式規則 number_patterns 無法編譯（${EMPTY_MEANS_ZERO_PATH}）：${err instanceof Error ? err.message : String(err)}`)
  }
  /** @type {Record<string, Readonly<EmptyMeansZeroSpec>>} */
  const frozen = {}
  for (const [key, spec] of entries) {
    if (
      !spec || typeof spec !== 'object'
      || typeof spec.allowBlankString !== 'boolean'
      || typeof spec.allowUndefined !== 'boolean'
      || typeof spec.reason !== 'string' || !spec.reason.trim()
    ) {
      throw new Error(`空白代表 0 白名單條目不合法：${key}`)
    }
    frozen[key] = Object.freeze({
      allowBlankString: spec.allowBlankString,
      allowUndefined: spec.allowUndefined,
      reason: spec.reason,
    })
  }
  cachedOfficialNumberRules = Object.freeze({
    fields: Object.freeze(frozen),
    patterns: Object.freeze({ plain, with_unit: withUnit }),
  })
  return cachedOfficialNumberRules
}

/**
 * 懶載入共用白名單 fields。
 * @returns {Readonly<Record<string, Readonly<EmptyMeansZeroSpec>>>}
 */
export function getOfficialEmptyMeansZeroFields() {
  return loadOfficialNumberRules().fields
}

/**
 * 懶載入共用數字格式正本（plain／with_unit，皆來自 JSON）。
 * @returns {Readonly<{ plain: RegExp, with_unit: RegExp }>}
 */
export function getOfficialNumberPatterns() {
  return loadOfficialNumberRules().patterns
}

/** 只接受真正的 number 型別且有限；null／''／boolean／numeric string 一律回 null。
 * @param {unknown} value
 * @returns {number | null}
 */
export const strictFinite = (value) =>
  (typeof value === 'number' && Number.isFinite(value) ? value : null)

/** strictFinite 再加正數限制（價格、指數點位這種不可能 <= 0 的欄位）。
 * @param {unknown} value
 * @returns {number | null}
 */
export const strictPositive = (value) => {
  const n = strictFinite(value)
  return n !== null && n > 0 ? n : null
}

/** 正整數（交易日數、min_days 這種計數欄位）。
 * @param {unknown} value
 * @returns {number | null}
 */
export const strictPositiveInt = (value) =>
  (typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : null)

/** 給錯誤訊息用：把值印成看得出型別的樣子（`null` 與 `"null"` 要分得出來）。
 * @param {unknown} value
 * @returns {string}
 */
export const describeValue = (value) =>
  `${JSON.stringify(value) ?? String(value)}（${value === null ? 'null' : typeof value}）`

export class StrictNumberParseError extends Error {
  /**
   * @param {string} message
   * @param {{ field?: string, internalField?: string, rawValue?: unknown }} [meta]
   */
  constructor(message, { field, internalField, rawValue } = {}) {
    super(message)
    this.name = 'StrictNumberParseError'
    if (field !== undefined) this.field = field
    if (internalField !== undefined) this.internalField = internalField
    if (rawValue !== undefined) this.rawValue = rawValue
  }
}

/**
 * @typedef {{ allowBlankString: boolean, allowUndefined: boolean, reason: string }} EmptyMeansZeroSpec
 * @typedef {StrictNumberParseError} ParseNumberError
 * @typedef {'cash_dividend' | 'stock_dividend_ratio' | 'subscription_ratio' | 'subscription_price'} CorporateActionNumberField
 * @typedef {{ cash_dividend: number, stock_dividend_ratio: number, subscription_ratio: number, subscription_price: number }} CorporateActionNumbers
 */

/**
 * 嚴格解析官方表或結構化財經數值，明確區分三種情況：
 *   1. 真的是 0 或合法數字 → 回傳數值。
 *   2. `getOfficialEmptyMeansZeroFields()` 白名單明列的「官方規定留空＝沒有」欄位 → 回傳 0。
 *   3. 其他任何讀不懂的值（含 `null`、`"--"`、`"尚未公告"`、`"註4"`、未列白名單的空字串）
 *      → 丟出含表名、欄名與原始值的 Error。
 * @param {unknown} rawValue
 * @param {{ table?: string, field?: string, allowUnitSuffix?: boolean, strictNumericType?: boolean }} [options]
 * @returns {number}
 */
export function parseOfficialNumber(
  rawValue,
  { table, field, allowUnitSuffix = false, strictNumericType = false } = {},
) {
  if (typeof table !== 'string' || !table.trim() || typeof field !== 'string' || !field.trim()) {
    throw new Error('parseOfficialNumber 需要非空的 table 與 field')
  }
  /** @returns {never} */
  const throwUnreadable = () => {
    throw new StrictNumberParseError(
      `表「${table}」欄「${field}」數值無法解析：${describeValue(rawValue)}`,
      { field, rawValue },
    )
  }
  if (rawValue === null || typeof rawValue === 'boolean') return throwUnreadable()
  if (typeof rawValue === 'number') {
    return Number.isFinite(rawValue) ? rawValue : throwUnreadable()
  }
  const specKey = `${table}.${field}`
  if (rawValue === undefined) {
    const whitelist = getOfficialEmptyMeansZeroFields()
    const spec = Object.hasOwn(whitelist, specKey) ? whitelist[specKey] : undefined
    return spec?.allowUndefined ? 0 : throwUnreadable()
  }
  if (typeof rawValue === 'string') {
    if (strictNumericType) return throwUnreadable()
    const trimmed = rawValue.trim()
    if (trimmed === '') {
      const whitelist = getOfficialEmptyMeansZeroFields()
      const spec = Object.hasOwn(whitelist, specKey) ? whitelist[specKey] : undefined
      return spec?.allowBlankString ? 0 : throwUnreadable()
    }
    const patterns = getOfficialNumberPatterns()
    const pattern = allowUnitSuffix ? patterns.with_unit : patterns.plain
    const match = trimmed.match(pattern)
    if (!match) return throwUnreadable()
    const parsed = Number(match[1].replaceAll(',', ''))
    return Number.isFinite(parsed) ? parsed : throwUnreadable()
  }
  return throwUnreadable()
}

/**
 * 解析 TWSE TWT49UDetail 欄位：區分「缺欄／表頭改版」與「合法留空」。
 * 欄位不存在時一律丟錯，不得退回 0。
 * @param {Record<string, unknown> | null | undefined} detailMap
 * @param {string} field
 * @param {{ table?: string }} [options]
 * @returns {number}
 */
export function parseTwseDetailNumber(detailMap, field, { table = 'TWSE TWT49UDetail' } = {}) {
  if (!detailMap || typeof detailMap !== 'object' || !Object.hasOwn(detailMap, field) || detailMap[field] === undefined) {
    throw new Error(`表「${table}」缺欄或資料列短缺「${field}」（不得以缺欄補 0）`)
  }
  const value = parseOfficialNumber(detailMap[field], { table, field, allowUnitSuffix: true })
  if (value < 0) {
    throw new Error(`表「${table}」欄「${field}」數值不得為負：${describeValue(detailMap[field])}`)
  }
  return value
}

/**
 * 嚴格解析 TWSE MI_INDEX「漲跌(+/-)」符號欄並套用至漲跌點數：
 * 認不得的符號（含 X、?、--、顏色與符號衝突、非平盤的空字串、非字串）一律報錯，
 * 不准落回正數。
 * @param {number} pts
 * @param {unknown} rawSign
 * @param {{ table?: string, field?: string }} [options]
 * @returns {number}
 */
export function parseTwseSignedPoints(pts, rawSign, { table = 'TWSE MI_INDEX', field = '漲跌(+/-)' } = {}) {
  if (typeof rawSign !== 'string') {
    throw new Error(`表「${table}」欄「${field}」漲跌符號無法辨識：${describeValue(rawSign)}`)
  }
  const trimmed = rawSign.trim()
  const lower = trimmed.toLowerCase()
  const text = rawSign.replace(/<[^>]*>/g, '').trim()
  if ((text === '+' && !/color\s*:\s*green/i.test(rawSign)) || lower === 'red') {
    return Math.abs(pts)
  }
  if ((text === '-' && !/color\s*:\s*red/i.test(rawSign)) || lower === 'green') {
    return -Math.abs(pts)
  }
  if (text === '' && pts === 0) {
    return 0
  }
  throw new Error(`表「${table}」欄「${field}」漲跌符號無法辨識：${describeValue(rawSign)}`)
}

/**
 * 共用公司行動數值驗證（TWSE／TPEx／帳本讀取／報酬計算）：
 *   - 四個欄位都必須是 >= 0 的有限數。
 *   - 認購率 > 0 時，認購價必須 > 0，禁止以空白或 0 冒充免費認購。
 * @param {Partial<Record<CorporateActionNumberField, unknown>> | null | undefined} event
 * @param {{ table?: string, rawValues?: Partial<Record<CorporateActionNumberField, unknown>>, fieldNames?: Partial<Record<CorporateActionNumberField, string>> }} [options]
 * @returns {CorporateActionNumbers}
 */
export function validateCorporateActionNumbers(event, { table, rawValues = {}, fieldNames = {} } = {}) {
  if (typeof table !== 'string' || !table.trim()) {
    throw new Error('validateCorporateActionNumbers 需要非空的 table')
  }
  /** @type {readonly CorporateActionNumberField[]} */
  const fields = ['cash_dividend', 'stock_dividend_ratio', 'subscription_ratio', 'subscription_price']
  /** @type {CorporateActionNumbers} */
  const out = {
    cash_dividend: 0,
    stock_dividend_ratio: 0,
    subscription_ratio: 0,
    subscription_price: 0,
  }
  for (const field of fields) {
    const value = strictFinite(event?.[field])
    if (value === null || value < 0) {
      const shown = Object.hasOwn(rawValues, field) ? rawValues[field] : event?.[field]
      throw new StrictNumberParseError(
        `表「${table}」欄「${field}」數值必須是非負有限數：${describeValue(shown)}`,
        { field: fieldNames[field] ?? field, internalField: field, rawValue: shown },
      )
    }
    out[field] = value
  }
  if (out.subscription_ratio > 0 && !(out.subscription_price > 0)) {
    const shown = Object.hasOwn(rawValues, 'subscription_price') ? rawValues.subscription_price : event?.subscription_price
    throw new StrictNumberParseError(
      `表「${table}」欄「subscription_price」認購率 > 0 但認購價無效：${describeValue(shown)}`,
      { field: fieldNames.subscription_price ?? 'subscription_price', internalField: 'subscription_price', rawValue: shown },
    )
  }
  return out
}

/**
 * JS 每千股換算以這裡為準。Python 掃描直接讀官方欄位，無須啟動 Node。
 * 每千股配股／認購股數換算為每股比率（÷ 1000）。
 * 僅接受非負有限數，拒絕 null／空字串／字串／負數。
 * @param {unknown} perThousandShares
 * @param {{ table?: string, field?: string }} [options]
 * @returns {number}
 */
export function perThousandToRatio(perThousandShares, { table = 'per_thousand_ratio', field = 'per_thousand_shares' } = {}) {
  const value = strictFinite(perThousandShares)
  if (value === null || value < 0) {
    throw new StrictNumberParseError(
      `表「${table}」欄「${field}」每千股股數必須是非負有限數：${describeValue(perThousandShares)}`,
      { field, rawValue: perThousandShares },
    )
  }
  return value / 1000
}

export const TWSE_DETAIL_FIELDS = Object.freeze({
  cash: '(每股配發現金股利)除息',
  stockPerThousand: 'A. 按普通股股東持股比例每千股無償配股',
  subscriptionPerThousand: '按股東持股比例每千股認購',
  subscriptionPrice: '每股認購金額',
})

/**
 * 解析並驗證 TWSE TWT49UDetail 單筆公司行動明細（R08 正本）。
 * @param {Record<string, unknown> | null | undefined} detailMap
 * @param {{ table?: string }} [options]
 * @returns {CorporateActionNumbers}
 */
export function parseTwseDetailCorporateAction(detailMap, { table = 'TWSE TWT49UDetail' } = {}) {
  const cash = parseTwseDetailNumber(detailMap, TWSE_DETAIL_FIELDS.cash, { table })
  const stockRatio = perThousandToRatio(
    parseTwseDetailNumber(detailMap, TWSE_DETAIL_FIELDS.stockPerThousand, { table }),
    { table, field: TWSE_DETAIL_FIELDS.stockPerThousand },
  )
  // JS 上市明細認購率以這裡為準。scan_biaotai.py 在 Python 端直接解析同一欄。
  const subscriptionRatio = perThousandToRatio(
    parseTwseDetailNumber(detailMap, TWSE_DETAIL_FIELDS.subscriptionPerThousand, { table }),
    { table, field: TWSE_DETAIL_FIELDS.subscriptionPerThousand },
  )
  const subscriptionPrice = parseTwseDetailNumber(detailMap, TWSE_DETAIL_FIELDS.subscriptionPrice, { table })
  return validateCorporateActionNumbers(
    {
      cash_dividend: cash,
      stock_dividend_ratio: stockRatio,
      subscription_ratio: subscriptionRatio,
      subscription_price: subscriptionPrice,
    },
    { table, rawValues: { subscription_price: detailMap?.[TWSE_DETAIL_FIELDS.subscriptionPrice] } },
  )
}
