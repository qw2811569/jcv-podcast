// Shared error organizer for ambush-picks format checks, formal alerts, and result reports.
/** @typedef {{ code: string, field: string, got: string, expected: string, message?: string, summary?: string }} FormatError */
const MAX_LINE_CHARS = 300
// Exact error codes emitted by ambush-picks-v1.0.3.py in format-check (格式) mode.
export const FORMAT_CHECK_ERROR_CODES = new Set(['FORMAT', 'COUNT', 'POOL', 'CATALYST'])
/** @param {unknown} f */ export const normField = f => String(f ?? '').trim().replace(/^偷偷埋伏\./u, '').replace(/^入選\s+(\d+)\./u, '入選$1.')
/** @param {any} e @returns {FormatError} */ export const normErr = e => ({ code: String(e?.code ?? 'FORMAT'), field: String(e?.field ?? '未知欄位'), got: String(e?.got ?? e?.written ?? '—'), expected: String(e?.expected ?? e?.official ?? '—'), ...(e?.message ? { message: String(e.message) } : {}) })
/** @param {string} s */ export const truncLine = s => { const cs = Array.from(s); return cs.length > MAX_LINE_CHARS ? `${cs.slice(0, MAX_LINE_CHARS - 1).join('')}…` : s }

/** @param {unknown} errors */
export function isMissingAmbushSectionErrors(errors) {
  return Array.isArray(errors) && errors.some(err => String(err?.code ?? '') === 'FORMAT'
    && String(err?.field ?? '') === '## 偷偷埋伏' && /^找到\s*0\s*段/u.test(String(err?.got ?? err?.written ?? '')))
}

/** @param {any[]} rawErrors @returns {{ errors: FormatError[], total: number, allFormat: boolean, sectionError: 'missing' | 'duplicate' | null }} */
export function organizeAmbushErrors(rawErrors) {
  const list = rawErrors.map(normErr)
  if (isMissingAmbushSectionErrors(list)) {
    const first = list.find(e => e.code === 'FORMAT' && e.field === '## 偷偷埋伏' && /^找到\s*0\s*段/u.test(e.got)) ?? list[0]
    const summary = '找不到「## 偷偷埋伏」這一段（空手也要交）'
    return { errors: [{ ...first, expected: summary, summary }], total: 1, allFormat: true, sectionError: 'missing' }
  }
  const dup = list.find(e => e.code === 'FORMAT' && e.field === '## 偷偷埋伏' && /^找到\s*[2-9]\d*\s*段/u.test(e.got))
  if (dup) {
    const summary = `${dup.got}「## 偷偷埋伏」，請只留 1 段`
    return { errors: [{ ...dup, expected: summary, summary }], total: 1, allFormat: true, sectionError: 'duplicate' }
  }
  /** @type {Map<string, { item: FormatError, exps: string[] }>} */
  const byField = new Map()
  for (const item of list) {
    const key = normField(item.field)
    const entry = byField.get(key)
    if (!entry) { byField.set(key, { item: { ...item }, exps: [item.expected] }); continue }
    if (!entry.exps.includes(item.expected)) {
      entry.exps.push(item.expected)
      entry.item.expected = entry.exps.join('；也要 ')
    }
  }
  const errors = [...byField.values()].map(v => v.item)
  return { errors, total: errors.length, allFormat: list.length > 0 && list.every(e => FORMAT_CHECK_ERROR_CODES.has(e.code)), sectionError: null }
}

/** @param {any[]} rawErrors @returns {{ total: number, lines: Array<{ text: string, n: number }> }} */
export function groupErrors(rawErrors) {
  const { errors: unique, total, sectionError } = organizeAmbushErrors(rawErrors)
  if (sectionError) return { total: 1, lines: [{ text: truncLine(`1. ${unique[0].summary}`), n: 1 }] }
  /** @type {Array<FormatError & { kind: string | null, sub?: string, idxs: number[], label: string }>} */
  const groups = []
  /** @type {Map<string, number>} */
  const idxMap = new Map()
  for (const e of unique) {
    const m = /^(候選池)\[(\d+)\]\.(.+)$/u.exec(normField(e.field)) ?? /^(入選)(\d+)\.(.+)$/u.exec(normField(e.field))
    if (!m) { groups.push({ ...e, kind: null, idxs: [], label: e.field }); continue }
    const gk = JSON.stringify([e.code, m[1], m[3], e.got, e.expected]), hit = idxMap.get(gk)
    if (hit !== undefined) { if (!groups[hit].idxs.includes(Number(m[2]))) groups[hit].idxs.push(Number(m[2])) }
    else { idxMap.set(gk, groups.length); groups.push({ ...e, kind: m[1], sub: m[3], idxs: [Number(m[2])], label: e.field }) }
  }
  return { total, lines: groups.map((g, i) => ({
    text: truncLine(`${i + 1}. [${g.code}] ${g.kind && g.idxs.length > 1 ? `${g.kind}第 ${g.idxs.sort((a, b) => a - b).join('、')} 檔．${g.sub}` : g.label}：寫了「${g.got}」，應該「${g.expected}」`),
    n: g.kind ? g.idxs.length : 1,
  })) }
}
