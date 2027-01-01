/**
 * 嚴格驗 ISO 日期字串（YYYY-MM-DD）後以 UTC 正午加減日曆天數。
 * @param {string} value
 * @param {string} label
 * @returns {string}
 */
function assertIsoDate(value, label) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value ?? ''))) {
    throw new Error(`${label} 必須是 YYYY-MM-DD，實為 ${JSON.stringify(value)}`)
  }
  const [year, month, day] = value.split('-').map(Number)
  const parsed = new Date(Date.UTC(year, month - 1, day, 12))
  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day
  ) {
    throw new Error(`${label} 不是有效日期：${value}`)
  }
  return value
}

/**
 * @param {string} iso
 * @param {number} days
 * @returns {string}
 */
export function addCalendarDays(iso, days) {
  assertIsoDate(iso, '日期')
  const [year, month, day] = iso.split('-').map(Number)
  const parsed = new Date(Date.UTC(year, month - 1, day, 12))
  parsed.setUTCDate(parsed.getUTCDate() + days)
  return [
    String(parsed.getUTCFullYear()).padStart(4, '0'),
    String(parsed.getUTCMonth() + 1).padStart(2, '0'),
    String(parsed.getUTCDate()).padStart(2, '0'),
  ].join('-')
}
