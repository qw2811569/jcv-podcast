// P3 issue #206 測試共用：TWSE 自營商避險買／賣腿 BFI82U vs T86×VWAP 金額超限。
//
// 資料來源界線（不得當正式原件引用）：
//   - 底稿是 JP-104 的 2026-11-23 官方原件 fixture（tools/fixtures/jp104-twse-20261123/SOURCE.md）。
//     T86、MI_INDEX、FMTQIK 一律原樣；T86×VWAP 估算與價格區間由 checker 從這些原件重算。
//   - **BFI82U 的 dealer_hedge 買／賣金額是測試改值**（setBfiLeg 同步改 raw 與 pack row，identity／合計仍成立）。
//     預設值取 12/1 EP78 postclose 日誌顯示的量級（BFI 43.28 億／29.95 億），只為重現「兩腿同超、BFI 在區間外」
//     的形狀；12/1–12/4 的正式 BFI82U／T86 原件沒有讀取、也沒有放進 repo。
//   - dealer_proprietary.sell 先改成 T86 重算值，讓 JP-104 那一欄回到容忍內，避免混入。
//   - relabelTwseRawDate 只改原件的 date 欄，供週三 12/9 投影測試；改過日期的 payload 是測試資料，不是官方回應。
import { loadParts, setBfiLeg } from './jp104-twse-flow-fixture.mjs'

// 由 11/23 原件 T86×MI_INDEX 重算（= flow-cross-witness.json）。
export const HEDGE_EST = Object.freeze({ buy: 46_424_512_951, sell: 62_041_775_992 })
// data/flow-tolerance-calibration.json 的 floor；這兩腿 1% × max(兩值) 都小於 floor，門檻 = floor。
export const HEDGE_FLOOR = Object.freeze({ buy: 12_248_448_274, sell: 12_578_964_977 })
export const LOG_SHAPED_BFI = Object.freeze({ buy: 4_328_000_000, sell: 2_995_000_000 })
const JP104_LEG_EST = 14_096_973_319

/** buy／sell 給 BFI 測試值；undefined 表示維持在 T86 重算值（容忍內）。keepJp104=true 時保留 11/23 dealer_proprietary.sell 原超限。 */
export function hedgeParts({ buy = LOG_SHAPED_BFI.buy, sell = LOG_SHAPED_BFI.sell, keepJp104 = false } = {}) {
  const parts = loadParts()
  if (!keepJp104) setBfiLeg(parts, 'dealer_proprietary', 'sell', JP104_LEG_EST)
  setBfiLeg(parts, 'dealer_hedge', 'buy', buy ?? HEDGE_EST.buy)
  setBfiLeg(parts, 'dealer_hedge', 'sell', sell ?? HEDGE_EST.sell)
  return parts
}

/** 測試資料：把 BFI82U／T86／MI_INDEX 的 payload date 改成 isoDate（YYYY-MM-DD），pack row 日期也一起改。 */
export function relabelTwseRawDate(parts, isoDate) {
  const compact = isoDate.replaceAll('-', '')
  for (const raw of [parts.bfi, parts.t86, parts.mi]) raw.date = compact
  parts.twseRow.date = isoDate
  return parts
}
