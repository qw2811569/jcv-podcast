/**
 * 嚴格驗 ISO 日期字串（YYYY-MM-DD）是否為有效日曆日期。
 * @param {unknown} value
 * @returns {value is string}
 */
export function isValidIsoDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/u.test(value)) return false
  const [year, month, day] = value.split('-').map(Number)
  const parsed = new Date(Date.UTC(year, month - 1, day, 12))
  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
  )
}

/**
 * 嚴格驗 ISO 日期字串（YYYY-MM-DD）後以 UTC 正午加減日曆天數。
 * @param {string} value
 * @param {string} label
 * @returns {string}
 */
function assertIsoDate(value, label) {
  if (!isValidIsoDate(value)) {
    throw new Error(`${label} 必須是有效 YYYY-MM-DD，實為 ${JSON.stringify(value)}`)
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
  return parsed.toISOString().slice(0, 10)
}
