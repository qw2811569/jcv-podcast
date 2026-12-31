// twse-flow-estimate-basis.mjs — TWSE 法人金額「BFI82U 原值 vs T86 股數×日 VWAP 估算」的口徑見證
//
// 為什麼要這支（JP-104，2026-11-23 EP76 postclose 停線）：
//   BFI82U 是證交所以**逐筆成交金額**加總的三大法人買賣金額；T86 只給逐檔**股數**。
//   collector 把 T86 股數乘上 MI_INDEX 當日逐檔 VWAP（成交金額／成交股數）得到第二源估算。
//   這個估算假設「法人成交均價＝全市場當日均價」，大波動日（台達電 864–990 元這種日內振幅）
//   法人實際成交價可以合法地偏離 VWAP，於是單一 actor×leg 會超過 60 日校準容忍，
//   但 BFI 本身並沒有錯。
//
//   這支不放寬門檻，而是給 checker 一個**可重算的必要條件**，排除明顯的資料錯：
//     每一檔真實成交價必落在該檔當日最低價～最高價之間，所以
//       Σ(T86 股數 × 最低價) ≤ 真實金額 ≤ Σ(T86 股數 × 最高價)
//     BFI 原值落在這個區間內，只代表 BFI 金額與 T86 股數在算術上「相容」；
//     落在區間外才確定兩源真的對不上（日期／欄位／單位／涵蓋錯）。
//   證據界線（JP-104 首審 minor）：區間相容**不能**還原自營商逐筆成交價，也不能單靠區間
//   排除 T86 `ALLBUT0999` 與 BFI82U 的標的涵蓋差異。因此警示只寫「相容、差異與 VWAP 估算
//   口徑一致」，不寫成「已證實差異原因」；金額採 BFI 是依官方原件的日期、欄位與算術成立。
//   區間、估算都只用 pack 已凍結的 content-addressed raw 重算，不回 endpoint 重抓。
//
// 涵蓋範圍：BFI82U 與 MI_INDEX 的官方 notes 為「含一般、零股、盤後定價、鉅額，不含拍賣、標購」；
// T86 以 ALLBUT0999 抓取，逐檔清單是否與 BFI 加總母體完全相同，官方未逐檔公布，本模組不宣稱已證明。
// 鉅額／零股成交價理論上可能略出當日一般交易的高低價；那種情況區間判定會失敗、
// 退回原本的 DATA_CONFLICT 阻擋（fail closed），不會誤放。
import { colIndex, num } from './market-fetch.mjs'

export const TWSE_FLOW_ESTIMATE_METHOD = 'detail_shares_x_daily_security_vwap'
export const TWSE_FLOW_PRIMARY_ENDPOINT = 'TWSE BFI82U'
export const TWSE_FLOW_ESTIMATE_WARNING_CODE = 'TWSE_FLOW_ESTIMATE_BASIS_DIVERGENCE'
// editorial intake receipt 的 validation 標籤後綴；check-market-pack audit status 同名。
export const TWSE_FLOW_ESTIMATE_WARNING_SUFFIX = '_WITH_TWSE_FLOW_ESTIMATE_WARNING'
export const TWSE_FLOW_ESTIMATE_WARNING_STATUS = 'PASS_WITH_TWSE_FLOW_ESTIMATE_WARNING'
// 同一份 pack 另有合法人工裁決（validation.overall=ADJUDICATED）時，checker 的總狀態是
// PASS_ADJUDICATED，但 TWSE 估算口徑警示照樣存在、照樣要往下游帶（JP-104 首審 major 3）。
export const TWSE_FLOW_ESTIMATE_ADJUDICATED_STATUS = 'PASS_ADJUDICATED'
export const TWSE_FLOW_ESTIMATE_WARNING_PASS_STATUSES = Object.freeze([
  TWSE_FLOW_ESTIMATE_WARNING_STATUS,
  TWSE_FLOW_ESTIMATE_ADJUDICATED_STATUS,
])

// 與 collect-market-pack.mjs vwapLegWitness 的 TWSE 分支同一組欄名、同一順序。
export const TWSE_T86_LEG_FIELDS = Object.freeze({
  foreign_ex_dealer: ['外陸資買進股數(不含外資自營商)', '外陸資賣出股數(不含外資自營商)'],
  foreign_dealer: ['外資自營商買進股數', '外資自營商賣出股數'],
  investment_trust: ['投信買進股數', '投信賣出股數'],
  dealer_proprietary: ['自營商買進股數(自行買賣)', '自營商賣出股數(自行買賣)'],
  dealer_hedge: ['自營商買進股數(避險)', '自營商賣出股數(避險)'],
})

const BFI_ACTOR_RULES = [
  [/^自營商\(自行買賣\)$/, 'dealer_proprietary'],
  [/^自營商\(避險\)$/, 'dealer_hedge'],
  [/^投信$/, 'investment_trust'],
  [/^外資及陸資\(不含外資自營商\)$/, 'foreign_ex_dealer'],
  [/^外資自營商$/, 'foreign_dealer'],
  [/^合計$/, 'three_major_total'],
]
// 官方註記：外資自營商已計入自營商，不納入合計。
const BFI_TOTAL_MEMBERS = ['foreign_ex_dealer', 'investment_trust', 'dealer_proprietary', 'dealer_hedge']

// data/flow-tolerance-calibration.json 的 _formula：max(per actor×leg floor, 1% × max(|兩邊|))。
// checker 與樣本研究共用，避免兩處各寫一份公式。
export const flowGrossLegTolerance = (floor, bfi, estimate) =>
  Math.max(floor, 0.01 * Math.max(Math.abs(bfi), Math.abs(estimate)))

// JP-104 三審 major 3：audit／receipt 的 tolerance_ntd 必須讓下游用整數比較得到與 checker 相同的結論。
// 兩值都是整數元，差額 d 是整數；對任意實數門檻 t：d > t ⇔ d > floor(t)。
// 所以記 floor(t)（不是四捨五入），intake 的 `|diff_ntd| > tolerance_ntd` 與 checker 的 `|d| > t` 逐筆等價。
export const flowToleranceWholeNtd = (tolerance) => Math.floor(tolerance)
export const exceedsFlowTolerance = (diffNtd, tolerance) => Math.abs(diffNtd) > tolerance

export const rawDateToIso = (rawDate) => {
  const s = String(rawDate ?? '').trim()
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s
  if (/^\d{8}$/.test(s)) return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`
  return null
}

const exactInteger = (value) => {
  const n = num(value)
  return Number.isSafeInteger(n) ? n : null
}

/**
 * BFI82U 官方 raw 自身的完整性：日期、stat、六個 actor 各一列、每列 buy−sell=net（1 元精度）、
 * 合計＝四成員加總。回傳 { ok, errors, legs }。不信任 pack row，只讀 raw。
 */
export function verifyBfiOfficialRaw(raw, expectedDate) {
  const errors = []
  if (raw?.stat !== 'OK') errors.push(`BFI82U stat=${String(raw?.stat)}，不是 OK`)
  const date = rawDateToIso(raw?.date)
  if (date !== expectedDate) errors.push(`BFI82U payload date ${String(date)} ≠ ${expectedDate}`)
  const fields = Array.isArray(raw?.fields) ? raw.fields : null
  const data = Array.isArray(raw?.data) ? raw.data : null
  if (!fields || !data) {
    errors.push('BFI82U raw 缺 fields／data')
    return { ok: false, errors, legs: {} }
  }
  let idx
  try {
    idx = {
      name: colIndex(fields, '單位名稱'),
      buy: colIndex(fields, '買進金額', '買進金額(元)'),
      sell: colIndex(fields, '賣出金額', '賣出金額(元)'),
      net: colIndex(fields, '買賣差額', '買賣超(元)'),
    }
  } catch (error) {
    errors.push(`BFI82U 欄名不符：${error.message}`)
    return { ok: false, errors, legs: {} }
  }
  const legs = {}
  for (const row of data) {
    const name = String(row[idx.name] ?? '').replace(/\s|　/g, '')
    const actor = BFI_ACTOR_RULES.find(([rule]) => rule.test(name))?.[1]
    if (!actor) {
      errors.push(`BFI82U 有未知單位「${name}」`)
      continue
    }
    if (legs[actor]) {
      errors.push(`BFI82U 單位「${name}」重複`)
      continue
    }
    const buy = exactInteger(row[idx.buy])
    const sell = exactInteger(row[idx.sell])
    const net = exactInteger(row[idx.net])
    if (buy === null || sell === null || net === null) {
      errors.push(`BFI82U ${actor} 金額不是整數元`)
      continue
    }
    if (buy < 0 || sell < 0) errors.push(`BFI82U ${actor} 買賣金額為負`)
    if (buy - sell !== net) errors.push(`BFI82U ${actor} buy ${buy} − sell ${sell} ≠ net ${net}`)
    legs[actor] = { buy, sell, net }
  }
  const missing = BFI_ACTOR_RULES.map(([, actor]) => actor).filter((actor) => !legs[actor])
  if (missing.length) errors.push(`BFI82U 缺單位：${missing.join('、')}`)
  if (!missing.length) {
    for (const key of ['buy', 'sell', 'net']) {
      const sum = BFI_TOTAL_MEMBERS.reduce((total, actor) => total + legs[actor][key], 0)
      if (sum !== legs.three_major_total[key]) {
        errors.push(`BFI82U 合計.${key} ${legs.three_major_total[key]} ≠ 四成員加總 ${sum}`)
      }
    }
  }
  return { ok: errors.length === 0, errors, legs }
}

function twseQuoteTable(quotesRaw) {
  return (quotesRaw?.tables ?? []).find((table) =>
    Array.isArray(table.fields)
    && table.fields.includes('證券代號')
    && table.fields.includes('成交股數')
    && table.fields.includes('成交金額'))
}

/**
 * MI_INDEX 逐檔行情表自身的缺陷：同型表不只一張、必要欄名重複、同代號重複、最高／最低價不合法。
 * 官方以兩端都是「--」表示沒有整股成交價，這是合法缺值，不算缺陷。
 * 只供「超限仍採 BFI」放行前核對；不併入 errors，所以沒超限的列與 JP-104 單欄路徑的判定不變。
 */
function twseQuoteDefects(quotesRaw) {
  const clean = (field) => String(field).replace(/\s|　/g, '')
  const tables = (quotesRaw?.tables ?? []).filter((table) => Array.isArray(table?.fields)
    && ['證券代號', '成交股數', '成交金額'].every((name) => table.fields.map(clean).includes(name)))
  if (tables.length !== 1) return [`MI_INDEX 有 ${tables.length} 張逐檔行情表，不能決定採哪一張`]
  const fields = tables[0].fields.map(clean)
  const repeated = ['證券代號', '成交股數', '成交金額', '最高價', '最低價'].filter((name) => fields.filter((field) => field === name).length !== 1)
  if (repeated.length) return [`MI_INDEX 欄位 ${repeated.join('、')} 不唯一`]
  const [codeAt, highAt, lowAt] = ['證券代號', '最高價', '最低價'].map((name) => fields.indexOf(name))
  const seen = new Set()
  let duplicated = 0
  let illegal = 0
  for (const row of tables[0].data ?? []) {
    const code = String(row[codeAt]).trim()
    if (seen.has(code)) duplicated += 1
    seen.add(code)
    const cells = [row[highAt], row[lowAt]].map((cell) => String(cell ?? '').trim())
    if (cells.every((cell) => cell === '--')) continue
    const [high, low] = cells.map((cell) => (cell ? Number(cell.replaceAll(',', '')) : NaN))
    if (!(Number.isFinite(high) && low > 0 && high >= low)) illegal += 1
  }
  return [
    ...(duplicated ? [`MI_INDEX 有 ${duplicated} 列證券代號重複`] : []),
    ...(illegal ? [`MI_INDEX 有 ${illegal} 列最高／最低價不合法`] : []),
  ]
}

/**
 * 用凍結的 T86（股數）與 MI_INDEX（逐檔行情）重算每個 actor×leg 的
 *   estimate_ntd：股數 × 日 VWAP（與 collector 同順序、同算法，四捨五入到元）
 *   lower_ntd／upper_ntd：股數 × 當日最低價／最高價
 *   unmatched_shares：該 leg 有股數、卻找不到逐檔 VWAP 的股數
 *   bracket_missing_shares：有 VWAP 但最高／最低價不可判讀的股數
 *   invalid_share_cells：T86 股數欄缺值、非整數或為負的格數（不得當 0）
 */
export function twseFlowEstimateBasis({ quotesRaw, detailRaw, expectedDate }) {
  const errors = []
  if (quotesRaw?.stat !== 'OK') errors.push(`MI_INDEX stat=${String(quotesRaw?.stat)}，不是 OK`)
  if (rawDateToIso(quotesRaw?.date) !== expectedDate) {
    errors.push(`MI_INDEX payload date ${String(rawDateToIso(quotesRaw?.date))} ≠ ${expectedDate}`)
  }
  if (detailRaw?.stat !== 'OK') errors.push(`T86 stat=${String(detailRaw?.stat)}，不是 OK`)
  if (rawDateToIso(detailRaw?.date) !== expectedDate) {
    errors.push(`T86 payload date ${String(rawDateToIso(detailRaw?.date))} ≠ ${expectedDate}`)
  }
  const quoteTable = twseQuoteTable(quotesRaw)
  const detailFields = Array.isArray(detailRaw?.fields) ? detailRaw.fields : null
  const detailRows = Array.isArray(detailRaw?.data) ? detailRaw.data : null
  if (!quoteTable?.data?.length) errors.push('MI_INDEX 缺逐檔收盤行情表')
  if (!detailFields || !detailRows?.length) errors.push('T86 缺 fields／data')
  if (!quoteTable?.data?.length || !detailFields || !detailRows?.length) {
    return { ok: false, errors, legs: {} }
  }

  let qi
  let codeIdx
  let legIdx
  try {
    qi = {
      code: colIndex(quoteTable.fields, '證券代號'),
      shares: colIndex(quoteTable.fields, '成交股數'),
      value: colIndex(quoteTable.fields, '成交金額'),
      low: colIndex(quoteTable.fields, '最低價'),
      high: colIndex(quoteTable.fields, '最高價'),
    }
    codeIdx = colIndex(detailFields, '證券代號')
    legIdx = Object.fromEntries(Object.entries(TWSE_T86_LEG_FIELDS).map(([actor, [buyName, sellName]]) => [
      actor, [colIndex(detailFields, buyName), colIndex(detailFields, sellName)],
    ]))
  } catch (error) {
    errors.push(`欄名不符：${error.message}`)
    return { ok: false, errors, legs: {} }
  }

  const prices = new Map()
  for (const row of quoteTable.data) {
    const shares = num(row[qi.shares])
    const value = num(row[qi.value])
    if (!(shares > 0 && value > 0)) continue
    const low = num(row[qi.low])
    const high = num(row[qi.high])
    prices.set(String(row[qi.code]).trim(), {
      vwap: value / shares,
      low: low > 0 && high >= low ? low : null,
      high: low > 0 && high >= low ? high : null,
    })
  }

  const acc = {}
  for (const actor of Object.keys(legIdx)) {
    for (const leg of ['buy', 'sell']) {
      acc[`${actor}.${leg}`] = {
        estimate: 0, lower: 0, upper: 0, unmatched_shares: 0, bracket_missing_shares: 0, invalid_share_cells: 0, rows: 0,
      }
    }
  }
  for (const row of detailRows) {
    const price = prices.get(String(row[codeIdx]).trim())
    for (const [actor, [buyIdx, sellIdx]] of Object.entries(legIdx)) {
      for (const [leg, index] of [['buy', buyIdx], ['sell', sellIdx]]) {
        const target = acc[`${actor}.${leg}`]
        const parsed = num(row[index])
        // 缺值、非整數或負股數都不能當 0 吞掉；記下來，由降級判定 fail closed。
        // 估算仍照 collector 的 `?? 0` 累加，才能逐位比對 witness。
        if (!(Number.isSafeInteger(parsed) && parsed >= 0)) target.invalid_share_cells += 1
        const shares = parsed ?? 0
        if (!price) {
          if (shares) target.unmatched_shares += shares
          continue
        }
        // collector 對每一列都做 `+= shares × vwap`（含 0 股），這裡保持同一累加順序，
        // 讓浮點結果逐位相同，checker 才能要求重算值與 witness 一致。
        target.estimate += shares * price.vwap
        if (!shares) continue
        target.rows += 1
        if (price.low === null) {
          target.bracket_missing_shares += shares
          continue
        }
        target.lower += shares * price.low
        target.upper += shares * price.high
      }
    }
  }
  const legs = Object.fromEntries(Object.entries(acc).map(([key, value]) => [key, {
    estimate_ntd: Math.round(value.estimate),
    lower_ntd: Math.floor(value.lower),
    upper_ntd: Math.ceil(value.upper),
    unmatched_shares: value.unmatched_shares,
    bracket_missing_shares: value.bracket_missing_shares,
    invalid_share_cells: value.invalid_share_cells,
    contributing_rows: value.rows,
  }]))
  return { ok: errors.length === 0, errors, legs }
}

export const TWSE_FLOW_ACTOR_LEGS = Object.freeze(Object.keys(TWSE_T86_LEG_FIELDS)
  .flatMap((actor) => ['buy', 'sell'].map((leg) => `${actor}.${leg}`)))

/**
 * 正式 TWSE 交叉驗（flow_cross 方法＝detail_shares_x_daily_security_vwap）的整列核對。
 * JP-104 第 3 輪：checker 不再先用 witness 數超限欄；每一列都先過這一關，再以這裡的
 * 重算結果判定超限欄（首審／二審 major 1）。
 *   1. witness 恰好是十個 actor×leg、值都是數字。
 *   2. BFI82U 原件自身 identity 成立；pack row 十欄都等於原件。
 *   3. 從凍結 T86×MI_INDEX 重算全部十欄：每欄與 witness 差 ≤ 1 元、涵蓋完整、
 *      T86 股數格沒有缺值或非整數、校準 floor 都在。
 * 全部成立才 ok；exceeded 是用「BFI 原件值 vs 原件重算估算」與校準容忍判出的超限欄。
 * ok=false 時呼叫端不得用 witness 自行判 PASS。
 */
export function verifyTwseFlowRow({
  date,
  flowPrimaryEndpoint,
  flowCrossMethod,
  bfiRaw,
  quotesRaw,
  detailRaw,
  witnessLegs,
  packFlows,
  floorOf,
}) {
  const reasons = []
  if (flowPrimaryEndpoint !== TWSE_FLOW_PRIMARY_ENDPOINT) {
    reasons.push(`flow_primary endpoint 是「${String(flowPrimaryEndpoint)}」，不是 ${TWSE_FLOW_PRIMARY_ENDPOINT}`)
  }
  if (flowCrossMethod !== TWSE_FLOW_ESTIMATE_METHOD) {
    reasons.push(`flow_cross method 是「${String(flowCrossMethod)}」，不是 ${TWSE_FLOW_ESTIMATE_METHOD}`)
  }
  const witnessKeys = witnessLegs && typeof witnessLegs === 'object' ? Object.keys(witnessLegs).sort() : []
  const missingWitness = TWSE_FLOW_ACTOR_LEGS.filter((key) => !witnessKeys.includes(key))
  const extraWitness = witnessKeys.filter((key) => !TWSE_FLOW_ACTOR_LEGS.includes(key))
  if (missingWitness.length) reasons.push(`flow_cross witness 缺 ${missingWitness.join('、')}，十欄未齊不能判定交叉驗`)
  if (extraWitness.length) reasons.push(`flow_cross witness 有未知欄 ${extraWitness.join('、')}`)

  const bfi = verifyBfiOfficialRaw(bfiRaw, date)
  reasons.push(...bfi.errors)
  const basis = twseFlowEstimateBasis({ quotesRaw, detailRaw, expectedDate: date })
  reasons.push(...basis.errors)

  const legs = {}
  const exceeded = []
  if (bfi.ok && basis.ok) {
    for (const key of TWSE_FLOW_ACTOR_LEGS) {
      const [actor, leg] = key.split('.')
      const official = bfi.legs[actor]?.[leg]
      const packed = packFlows?.[actor]?.[`${leg}_ntd`]
      const witness = witnessLegs?.[key]
      const recomputed = basis.legs[key]
      const floor = floorOf(key)
      if (packed !== official) reasons.push(`pack ${key}=${String(packed)} ≠ BFI82U 原件 ${official}`)
      if (!recomputed) {
        reasons.push(`T86 沒有 ${key} 欄`)
        continue
      }
      if (recomputed.invalid_share_cells !== 0) {
        reasons.push(`${key} 有 ${recomputed.invalid_share_cells} 格 T86 股數缺值或不是非負整數，不能當 0`)
      }
      if (recomputed.unmatched_shares !== 0) {
        reasons.push(`${key} 有 ${recomputed.unmatched_shares} 股找不到逐檔行情，涵蓋不完整`)
      }
      if (witness !== undefined && typeof witness !== 'number') {
        reasons.push(`flow_cross witness ${key} 不是數字`)
      } else if (typeof witness === 'number' && Math.abs(recomputed.estimate_ntd - witness) > 1) {
        reasons.push(`由凍結 T86×MI_INDEX 重算 ${key}=${recomputed.estimate_ntd}，與 flow_cross witness ${witness} 不同口徑`)
      }
      if (typeof floor !== 'number') {
        reasons.push(`校準檔沒有 ${key} 的 floor`)
        continue
      }
      const tolerance = flowGrossLegTolerance(floor, official, recomputed.estimate_ntd)
      legs[key] = { official, recomputed, witness, floor, tolerance }
      if (exceedsFlowTolerance(official - recomputed.estimate_ntd, tolerance)) exceeded.push(key)
    }
  }
  return { ok: reasons.length === 0, reasons, legs, exceeded, quote_defects: twseQuoteDefects(quotesRaw) }
}

/**
 * 在 verifyTwseFlowRow 通過的前提下，判斷是否為可降級的「單欄 BFI／T86 估算口徑差異」：
 * 原件重算後剛好一欄超限，該欄沒有缺高低價的股數，且 BFI 落在 T86 股數×當日最低～最高價區間。
 * 這只證明兩源算術相容，不證明差異原因（見檔頭證據界線）。
 */
export function classifyTwseFlowEstimateRow(input) {
  const row = verifyTwseFlowRow(input)
  const reasons = [...row.reasons]
  let actorLeg = null
  if (row.ok) {
    if (row.exceeded.length !== 1) {
      reasons.push(`由原件重算有 ${row.exceeded.length} 欄超限（${row.exceeded.join('、') || '無'}），不是單欄估算口徑差異`)
    } else {
      actorLeg = row.exceeded[0]
    }
  }
  const target = actorLeg ? row.legs[actorLeg] : null
  if (target) {
    if (target.recomputed.bracket_missing_shares !== 0) {
      reasons.push(`${actorLeg} 有 ${target.recomputed.bracket_missing_shares} 股缺最高／最低價，無法建立價格區間`)
    }
    if (!(target.recomputed.lower_ntd <= target.official && target.official <= target.recomputed.upper_ntd)) {
      reasons.push(`BFI ${target.official} 不在 T86 股數×當日最低～最高價區間 [${target.recomputed.lower_ntd}, ${target.recomputed.upper_ntd}]`)
    }
  }
  return {
    eligible: reasons.length === 0,
    row,
    reasons,
    actor_leg: actorLeg,
    target,
    evidence: target
      ? {
          bfi_raw_identity: 'PASS',
          full_row_recompute: {
            actor_legs_checked: TWSE_FLOW_ACTOR_LEGS.length,
            exceeded_actor_legs: row.exceeded,
            witness_max_abs_diff_ntd: Math.max(...TWSE_FLOW_ACTOR_LEGS.map((key) =>
              Math.abs(row.legs[key].recomputed.estimate_ntd - row.legs[key].witness))),
            invalid_share_cells: 0,
            unmatched_shares: 0,
          },
          recomputed_estimate_ntd: target.recomputed.estimate_ntd,
          unmatched_shares: target.recomputed.unmatched_shares,
          bracket_missing_shares: target.recomputed.bracket_missing_shares,
          contributing_rows: target.recomputed.contributing_rows,
          price_bracket: {
            lower_ntd: target.recomputed.lower_ntd,
            upper_ntd: target.recomputed.upper_ntd,
            basis: 'T86 股數 × MI_INDEX 當日最低價／最高價',
          },
        }
      : { bfi_raw_identity: row.ok ? 'PASS' : 'UNVERIFIED' },
  }
}
