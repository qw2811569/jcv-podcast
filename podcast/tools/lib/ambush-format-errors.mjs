// Shared error organizer for ambush-picks format checks, formal alerts, and result reports.
/** @typedef {{ code: string, field: string, got: string, expected: string, message?: string }} FormatError */
const MAX_LINE_CHARS = 300
// Exact error codes emitted by ambush-picks-v1.0.3.py in format-check (格式) mode.
export const FORMAT_CHECK_ERROR_CODES = new Set(['FORMAT', 'COUNT', 'POOL', 'CATALYST'])
/** @param {unknown} f */ export const normField = f => String(f ?? '').trim().replace(/^偷偷埋伏\./u, '').replace(/^入選\s+(\d+)\./u, '入選$1.')
/** @param {any} e @returns {FormatError} */ export const normErr = e => ({ code: String(e?.code ?? 'FORMAT'), field: String(e?.field ?? '未知欄位'), got: String(e?.got ?? e?.written ?? '—'), expected: String(e?.expected ?? e?.official ?? '—'), ...(e?.message ? { message: String(e.message) } : {}) })
/** @param {string} s */ export const truncLine = s => { const cs = Array.from(s); return cs.length > MAX_LINE_CHARS ? `${cs.slice(0, MAX_LINE_CHARS - 1).join('')}…` : s }
/** @param {string} g */ const isMissing = g => /^(?:缺欄|缺段|沒有表格)/u.test(g)
/** @param {string} g */ const isBlank = g => g === '空白' || g === '（空白）'

/** @param {unknown} errors */
export function isMissingAmbushSectionErrors(errors) {
  return Array.isArray(errors) && errors.some(err => String(err?.code ?? '') === 'FORMAT'
    && String(err?.field ?? '') === '## 偷偷埋伏' && /^找到\s*0\s*段/u.test(String(err?.got ?? err?.written ?? '')))
}

/** @param {any[]} rawErrors @returns {{ errors: FormatError[], total: number, allFormat: boolean }} */
export function organizeAmbushErrors(rawErrors) {
  const list = rawErrors.map(normErr)
  /** @type {Map<string, FormatError[]>} */
  const byKey = new Map()
  const missingFields = new Set(list.filter(e => e.code === 'FORMAT' && isMissing(e.got)).map(e => normField(e.field)))
  for (const item of list) {
    if (isBlank(item.got) && missingFields.has(normField(item.field))) continue
    const k = `${item.code}::${normField(item.field)}::${item.expected}`
    const prevs = byKey.get(k) ?? []
    if (prevs.some(p => p.got === item.got || (isBlank(p.got) && isBlank(item.got)))) continue
    if (isBlank(item.got) && prevs.some(p => isMissing(p.got))) continue
    byKey.set(k, isMissing(item.got) ? [...prevs.filter(p => !isBlank(p.got)), item] : [...prevs, item])
  }
  const errors = [...byKey.values()].flat()
  return { errors, total: errors.length, allFormat: errors.length > 0 && errors.every(e => FORMAT_CHECK_ERROR_CODES.has(e.code)) }
}

/** @param {any[]} rawErrors @returns {{ total: number, lines: Array<{ text: string, n: number }> }} */
export function groupErrors(rawErrors) {
  const list = rawErrors.map(normErr)
  if (isMissingAmbushSectionErrors(list)) return { total: 1, lines: [{ text: truncLine('1. 找不到「## 偷偷埋伏」這一段（空手也要交）'), n: 1 }] }
  const dup = list.find(e => e.code === 'FORMAT' && e.field === '## 偷偷埋伏' && /^找到\s*[2-9]\d*\s*段/u.test(e.got))
  if (dup) return { total: 1, lines: [{ text: truncLine(`1. ${dup.got}「## 偷偷埋伏」，請只留 1 段`), n: 1 }] }
  const { errors: unique } = organizeAmbushErrors(list)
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
  return { total: unique.length, lines: groups.map((g, i) => ({
    text: truncLine(`${i + 1}. [${g.code}] ${g.kind && g.idxs.length > 1 ? `${g.kind}第 ${g.idxs.sort((a, b) => a - b).join('、')} 檔．${g.sub}` : g.label}：寫了「${g.got}」，應該「${g.expected}」`),
    n: g.kind ? g.idxs.length : 1,
  })) }
}
