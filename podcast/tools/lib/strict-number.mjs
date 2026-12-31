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

/**
 * @typedef {{ allowBlankString: boolean, allowUndefined: boolean, reason: string }} EmptyMeansZeroSpec
 * @typedef {Error & { field?: string, internalField?: string, rawValue?: unknown }} ParseNumberError
 * @typedef {'cash_dividend' | 'stock_dividend_ratio' | 'subscription_ratio' | 'subscription_price'} CorporateActionNumberField
 * @typedef {{ cash_dividend: number, stock_dividend_ratio: number, subscription_ratio: number, subscription_price: number }} CorporateActionNumbers
 */

/**
 * 官方規格明確定義「留空代表沒有（即 0）」的欄位白名單。
 * 未列在此表的欄位碰到空字串或 undefined，一律報錯，禁止靠預設值補成 0。
 * 即使列在此表，碰到 `null`、`"--"`、`"尚未公告"`、`"註4"` 等仍一律報錯。
 * @type {Readonly<Record<string, Readonly<EmptyMeansZeroSpec>>>}
 */
export const OFFICIAL_EMPTY_MEANS_ZERO_FIELDS = Object.freeze({
  'TPEx tpex_exright_prepost.StockDividendRatio': Object.freeze({
    allowBlankString: true,
    allowUndefined: false,
    reason: 'TPEx 除權息表純除息／純現增時，配股率欄留空代表 0（缺欄／undefined 仍必報錯）',
  }),
  'TPEx tpex_exright_prepost.SubscriptionRatioToNewSharesIssued': Object.freeze({
    allowBlankString: true,
    allowUndefined: false,
    reason: 'TPEx 除權息表無現金增資時，認購率欄留空代表 0（缺欄／undefined 仍必報錯）',
  }),
  'TPEx tpex_exright_prepost.SubscriptionPricePerShare': Object.freeze({
    allowBlankString: true,
    allowUndefined: false,
    reason: 'TPEx 除權息表無現金增資時，認購價欄留空代表 0（缺欄／undefined 仍必報錯）',
  }),
  'TWSE TWT49UDetail.A. 按普通股股東持股比例每千股無償配股': Object.freeze({
    allowBlankString: true,
    allowUndefined: false,
    reason: 'TWSE 除權明細純現增時，無償配股欄留空代表 0（缺欄／undefined 仍必報錯）',
  }),
  'TWSE TWT49UDetail.按股東持股比例每千股認購': Object.freeze({
    allowBlankString: true,
    allowUndefined: false,
    reason: 'TWSE 除權明細無現金增資時，認購股數欄留空代表 0（缺欄／undefined 仍必報錯）',
  }),
  'TWSE TWT49UDetail.每股認購金額': Object.freeze({
    allowBlankString: true,
    allowUndefined: false,
    reason: 'TWSE 除權明細無現金增資時，每股認購金額欄留空代表 0（缺欄／undefined 仍必報錯）',
  }),
  'sector-board/v1.corporate_actions.stock_dividend_ratio': Object.freeze({
    allowBlankString: false,
    allowUndefined: true,
    reason: '純現金股利事件物件未帶 stock_dividend_ratio（undefined）代表 0',
  }),
  'sector-board/v1.corporate_actions.subscription_ratio': Object.freeze({
    allowBlankString: false,
    allowUndefined: true,
    reason: '無現金增資事件物件未帶 subscription_ratio（undefined）代表 0',
  }),
  'corporate_action_event.cash_dividend': Object.freeze({
    allowBlankString: false,
    allowUndefined: true,
    reason: '內部公司行動物件省略未發生項（undefined）代表 0',
  }),
  'corporate_action_event.stock_dividend_ratio': Object.freeze({
    allowBlankString: false,
    allowUndefined: true,
    reason: '內部公司行動物件省略未發生項（undefined）代表 0',
  }),
  'corporate_action_event.subscription_ratio': Object.freeze({
    allowBlankString: false,
    allowUndefined: true,
    reason: '內部公司行動物件省略未發生項（undefined）代表 0',
  }),
  'corporate_action_event.subscription_price': Object.freeze({
    allowBlankString: false,
    allowUndefined: true,
    reason: '內部公司行動物件省略未發生項（undefined）代表 0',
  }),
  'return-basis-scan.cash_dividend_per_share': Object.freeze({
    allowBlankString: false,
    allowUndefined: true,
    reason: '一般報酬掃描未申報現金股利時省略欄位（undefined）代表 0；明確帶空字串、null 或不可解析文字仍必擋',
  }),
  'return-basis-scan.stock_dividend_ratio': Object.freeze({
    allowBlankString: false,
    allowUndefined: true,
    reason: '一般報酬掃描未申報配股率時省略欄位（undefined）代表 0；明確帶空字串、null 或不可解析文字仍必擋',
  }),
})

const STRICT_PLAIN_NUMBER_RE = /^([+-]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?)$/u
const STRICT_UNIT_NUMBER_RE = /^([+-]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?)(?:\s*(?:元[／/]股|股))?$/u

/**
 * 嚴格解析官方表或結構化財經數值，明確區分三種情況：
 *   1. 真的是 0 或合法數字 → 回傳數值。
 *   2. `OFFICIAL_EMPTY_MEANS_ZERO_FIELDS` 白名單明列的「官方規定留空＝沒有」欄位 → 回傳 0。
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
    /** @type {ParseNumberError} */
    const error = new Error(`表「${table}」欄「${field}」數值無法解析：${describeValue(rawValue)}`)
    error.field = field
    error.rawValue = rawValue
    throw error
  }
  if (rawValue === null || typeof rawValue === 'boolean') return throwUnreadable()
  if (typeof rawValue === 'number') {
    return Number.isFinite(rawValue) ? rawValue : throwUnreadable()
  }
  const specKey = `${table}.${field}`
  const spec = Object.hasOwn(OFFICIAL_EMPTY_MEANS_ZERO_FIELDS, specKey)
    ? OFFICIAL_EMPTY_MEANS_ZERO_FIELDS[specKey]
    : undefined
  if (rawValue === undefined) {
    return spec?.allowUndefined ? 0 : throwUnreadable()
  }
  if (typeof rawValue === 'string') {
    if (strictNumericType) return throwUnreadable()
    const trimmed = rawValue.trim()
    if (trimmed === '') {
      return spec?.allowBlankString ? 0 : throwUnreadable()
    }
    const pattern = allowUnitSuffix ? STRICT_UNIT_NUMBER_RE : STRICT_PLAIN_NUMBER_RE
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
      /** @type {ParseNumberError} */
      const error = new Error(`表「${table}」欄「${field}」數值必須是非負有限數：${describeValue(shown)}`)
      error.field = fieldNames[field] ?? field
      error.internalField = field
      error.rawValue = shown
      throw error
    }
    out[field] = value
  }
  if (out.subscription_ratio > 0 && !(out.subscription_price > 0)) {
    const shown = Object.hasOwn(rawValues, 'subscription_price') ? rawValues.subscription_price : event?.subscription_price
    /** @type {ParseNumberError} */
    const error = new Error(`表「${table}」欄「subscription_price」認購率 > 0 但認購價無效：${describeValue(shown)}`)
    error.field = fieldNames.subscription_price ?? 'subscription_price'
    error.internalField = 'subscription_price'
    error.rawValue = shown
    throw error
  }
  return out
}
