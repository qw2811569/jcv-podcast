// 不計平手命中率（R02 正本）：只負責共用公式，母體篩選與顯示取位由各呼叫端決定。

/**
 * @param {{ hit: number, miss: number, pending?: number }} counts
 * @returns {{ hit: number, denom: number, pending: number }}
 */
function validateHitRateCounts({ hit, miss, pending = 0 }) {
  for (const [name, value] of /** @type {const} */ ([['hit', hit], ['miss', miss], ['pending', pending]])) {
    if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) {
      throw new RangeError(`hitRateExcludingTies.${name} 必須是非負整數：${String(value)}`)
    }
  }
  return { hit, denom: hit + miss, pending }
}

/**
 * 計算不計平手命中率百分比（先乘後除，避免 23/80*100 浮點誤差）：(hit * 100) / (hit + miss)。
 * 只要 pending > 0 或已判定數 (hit + miss) === 0，回傳 null（禁止用缺料縮分母）。
 * @param {{ hit: number, miss: number, pending?: number }} counts
 * @returns {number | null}
 */
export function hitRateExcludingTies(counts) {
  const { hit, denom, pending } = validateHitRateCounts(counts)
  if (pending > 0 || denom === 0) return null
  return (hit * 100) / denom
}

/**
 * 計算不計平手命中比例（0–1 小數，供既有雜湊釘住之 hit_share／hit_rate_excluding_ties 使用）：hit / (hit + miss)。
 * @param {{ hit: number, miss: number, pending?: number }} counts
 * @returns {number | null}
 */
export function hitShareExcludingTies(counts) {
  const { hit, denom, pending } = validateHitRateCounts(counts)
  if (pending > 0 || denom === 0) return null
  return hit / denom
}
