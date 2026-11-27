// twse-flow-estimate-basis.mjs — TWSE 法人金額「BFI82U 原值 vs T86 股數×日 VWAP 估算」的口徑見證
//
// 為什麼要這支（JP-104，2026-11-23 EP76 postclose 停線）：
//   BFI82U 是證交所以**逐筆成交金額**加總的三大法人買賣金額；T86 只給逐檔**股數**。
//   collector 把 T86 股數乘上 MI_INDEX 當日逐檔 VWAP（成交金額／成交股數）得到第二源估算。
//   這個估算假設「法人成交均價＝全市場當日均價」，大波動日（台達電 864–990 元這種日內振幅）
//   法人實際成交價可以合法地偏離 VWAP，於是單一 actor×leg 會超過 60 日校準容忍，
//   但 BFI 本身並沒有錯。
//
//   這支不放寬門檻，而是給 checker 一個**可重算的硬見證**，分辨「估算口徑誤差」與「資料錯」：
//     每一檔真實成交價必落在該檔當日最低價～最高價之間，所以
//       Σ(T86 股數 × 最低價) ≤ 真實金額 ≤ Σ(T86 股數 × 最高價)
//     BFI 原值若落在這個區間內，T86 股數與 BFI 金額在算術上是相容的，差異只來自 VWAP 假設；
//     落在區間外才是兩源真的對不上（日期／欄位／單位／涵蓋錯）。
//   區間、估算都只用 pack 已凍結的 content-addressed raw 重算，不回 endpoint 重抓。
//
// 涵蓋範圍：BFI82U、T86、MI_INDEX 的官方 notes 皆為「含一般、零股、盤後定價、鉅額，不含拍賣、標購」，
// 三表同口徑。鉅額／零股成交價理論上可能略出當日一般交易的高低價；那種情況區間判定會失敗、
// 退回原本的 DATA_CONFLICT 阻擋（fail closed），不會誤放。
import { colIndex, num } from './market-fetch.mjs'

export const TWSE_FLOW_ESTIMATE_METHOD = 'detail_shares_x_daily_security_vwap'
export const TWSE_FLOW_PRIMARY_ENDPOINT = 'TWSE BFI82U'
export const TWSE_FLOW_ESTIMATE_WARNING_CODE = 'TWSE_FLOW_ESTIMATE_BASIS_DIVERGENCE'
// editorial intake receipt 的 validation 標籤後綴；check-market-pack audit status 同名。
export const TWSE_FLOW_ESTIMATE_WARNING_SUFFIX = '_WITH_TWSE_FLOW_ESTIMATE_WARNING'
export const TWSE_FLOW_ESTIMATE_WARNING_STATUS = 'PASS_WITH_TWSE_FLOW_ESTIMATE_WARNING'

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
      buy: colIndex(fields, '買進金額'),
      sell: colIndex(fields, '賣出金額'),
      net: colIndex(fields, '買賣差額'),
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
 * 用凍結的 T86（股數）與 MI_INDEX（逐檔行情）重算每個 actor×leg 的
 *   estimate_ntd：股數 × 日 VWAP（與 collector 同順序、同算法，四捨五入到元）
 *   lower_ntd／upper_ntd：股數 × 當日最低價／最高價
 *   unmatched_shares：該 leg 有股數、卻找不到逐檔 VWAP 的股數
 *   bracket_missing_shares：有 VWAP 但最高／最低價不可判讀的股數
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
      acc[`${actor}.${leg}`] = { estimate: 0, lower: 0, upper: 0, unmatched_shares: 0, bracket_missing_shares: 0, rows: 0 }
    }
  }
  for (const row of detailRows) {
    const price = prices.get(String(row[codeIdx]).trim())
    for (const [actor, [buyIdx, sellIdx]] of Object.entries(legIdx)) {
      for (const [leg, index] of [['buy', buyIdx], ['sell', sellIdx]]) {
        const target = acc[`${actor}.${leg}`]
        const shares = num(row[index]) ?? 0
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
    contributing_rows: value.rows,
  }]))
  return { ok: errors.length === 0, errors, legs }
}

/**
 * 單一超限 actor×leg 是否可確認為「BFI／T86 估算口徑差異」。全部條件成立才 eligible；
 * 任何一條不成立就回 eligible=false 與具名理由，呼叫端維持原 DATA_CONFLICT。
 */
export function classifyTwseFlowEstimateExceedance({
  date,
  actorLeg,
  bfiValue,
  witnessEstimate,
  flowPrimaryEndpoint,
  flowCrossMethod,
  bfiRaw,
  quotesRaw,
  detailRaw,
}) {
  const reasons = []
  if (flowPrimaryEndpoint !== TWSE_FLOW_PRIMARY_ENDPOINT) {
    reasons.push(`flow_primary endpoint 是「${String(flowPrimaryEndpoint)}」，不是 ${TWSE_FLOW_PRIMARY_ENDPOINT}`)
  }
  if (flowCrossMethod !== TWSE_FLOW_ESTIMATE_METHOD) {
    reasons.push(`flow_cross method 是「${String(flowCrossMethod)}」，不是 ${TWSE_FLOW_ESTIMATE_METHOD}`)
  }
  const bfi = verifyBfiOfficialRaw(bfiRaw, date)
  reasons.push(...bfi.errors)
  const [actor, leg] = String(actorLeg).split('.')
  if (bfi.legs[actor] && bfi.legs[actor][leg] !== bfiValue) {
    reasons.push(`BFI82U raw ${actorLeg}=${bfi.legs[actor][leg]} ≠ pack 採用值 ${bfiValue}`)
  }
  const basis = twseFlowEstimateBasis({ quotesRaw, detailRaw, expectedDate: date })
  reasons.push(...basis.errors)
  const witness = basis.legs[actorLeg]
  if (basis.ok && !witness) reasons.push(`T86 沒有 ${actorLeg} 欄`)
  if (witness) {
    if (Math.abs(witness.estimate_ntd - witnessEstimate) > 1) {
      reasons.push(`由凍結 T86×MI_INDEX 重算 ${actorLeg}=${witness.estimate_ntd}，與 flow_cross witness ${witnessEstimate} 不同口徑`)
    }
    if (witness.unmatched_shares !== 0) {
      reasons.push(`${actorLeg} 有 ${witness.unmatched_shares} 股找不到逐檔行情，涵蓋不完整`)
    }
    if (witness.bracket_missing_shares !== 0) {
      reasons.push(`${actorLeg} 有 ${witness.bracket_missing_shares} 股缺最高／最低價，無法建立價格區間`)
    }
    if (!(witness.lower_ntd <= bfiValue && bfiValue <= witness.upper_ntd)) {
      reasons.push(`BFI ${bfiValue} 不在 T86 股數×當日最低～最高價區間 [${witness.lower_ntd}, ${witness.upper_ntd}]`)
    }
  }
  return {
    eligible: reasons.length === 0,
    reasons,
    evidence: witness
      ? {
          bfi_raw_identity: bfi.ok ? 'PASS' : 'FAIL',
          recomputed_estimate_ntd: witness.estimate_ntd,
          unmatched_shares: witness.unmatched_shares,
          bracket_missing_shares: witness.bracket_missing_shares,
          contributing_rows: witness.contributing_rows,
          price_bracket: {
            lower_ntd: witness.lower_ntd,
            upper_ntd: witness.upper_ntd,
            basis: 'T86 股數 × MI_INDEX 當日最低價／最高價',
          },
        }
      : { bfi_raw_identity: bfi.ok ? 'PASS' : 'FAIL' },
  }
}
