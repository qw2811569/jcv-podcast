// Shared error formatter for ambush-picks format checks, formal alerts, and result reports.
/** @typedef {{ code: string, field: string, got: string, expected: string, message?: string, summary?: string }} FormatError */
const MAX_LINE_CHARS = 300
// Exact error codes emitted by ambush-picks-v1.0.3.py in format-check (格式) mode.
export const FORMAT_CHECK_ERROR_CODES = new Set(['FORMAT', 'COUNT', 'POOL', 'CATALYST'])
/** @param {any} e @returns {FormatError} */ export const normErr = e => ({ code: String(e?.code ?? 'FORMAT'), field: String(e?.field ?? '未知欄位'), got: String(e?.got ?? e?.written ?? '—'), expected: String(e?.expected ?? e?.official ?? '—'), ...(e?.message ? { message: String(e.message) } : {}) })
/** @param {string} s */ export const truncLine = s => { const cs = Array.from(s); return cs.length > MAX_LINE_CHARS ? `${cs.slice(0, MAX_LINE_CHARS - 1).join('')}…` : s }

/**
 * Each detail costs one newline after the header plus the full line.
 * @param {string[]} lines
 * @param {{ maxLines?: number, maxChars: number }} limits
 */
export function fitLines(lines, { maxLines = Infinity, maxChars }) {
  /** @type {string[]} */
  const kept = []
  let used = 0
  for (const line of lines) {
    const cost = line.length + 1
    if (kept.length >= maxLines || used + cost > maxChars) break
    kept.push(line)
    used += cost
  }
  return { kept, omitted: lines.length - kept.length }
}

/** @param {unknown} errors @returns {number | null} */
export function ambushSectionCount(errors) {
  if (!Array.isArray(errors)) return null
  for (const err of errors) {
    if (String(err?.code ?? '') !== 'FORMAT' || String(err?.field ?? '') !== '## 偷偷埋伏') continue
    const m = /^找到\s*(\d+)\s*段/u.exec(String(err?.got ?? err?.written ?? ''))
    if (m) return Number(m[1])
  }
  return null
}

/** @param {any[]} rawErrors @returns {{ errors: FormatError[], allFormat: boolean, sectionError: 'missing' | 'duplicate' | null }} */
export function organizeAmbushErrors(rawErrors) {
  const list = rawErrors.map(normErr)
  const secCount = ambushSectionCount(list)
  if (secCount === 0) {
    const summary = '找不到「## 偷偷埋伏」這一段（空手也要交）'
    return { errors: [{ code: 'FORMAT', field: '## 偷偷埋伏', got: `找到 ${secCount} 段`, expected: summary, summary }], allFormat: true, sectionError: 'missing' }
  }
  if (secCount !== null && secCount >= 2) {
    const got = `找到 ${secCount} 段`
    const summary = `${got}「## 偷偷埋伏」，請只留 1 段`
    return { errors: [{ code: 'FORMAT', field: '## 偷偷埋伏', got, expected: summary, summary }], allFormat: true, sectionError: 'duplicate' }
  }
  return { errors: list, allFormat: list.length > 0 && list.every(e => FORMAT_CHECK_ERROR_CODES.has(e.code)), sectionError: null }
}
