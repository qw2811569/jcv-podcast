/**
 * 嚴格驗 ISO 日期字串（YYYY-MM-DD）後以 UTC 正午加減日曆天數。
 * @param {string} value
 * @param {string} label
 * @returns {string}
 */
export function assertIsoDate(value, label) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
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
  return parsed.toISOString().slice(0, 10)
}

export function isValidIsoDate(value) {
  if (typeof value !== 'string') return false
  try { assertIsoDate(value, '日期'); return true } catch { return false }
}

/**
 * 計算 iso 所在 ISO 週的週一與前一週週五。
 * @param {string} iso
 * @returns {{ monday: string, lastFriday: string }}
 */
export function computeWeekWindow(iso) {
  assertIsoDate(iso, '日期')
  const parsed = new Date(`${iso}T00:00:00Z`)
  const pythonWeekday = (parsed.getUTCDay() + 6) % 7 // Mon=0 ... Sun=6
  const monday = addCalendarDays(iso, -pythonWeekday)
  const lastFriday = addCalendarDays(monday, -3)
  return { monday, lastFriday }
}
