// Shared error organizer for ambush-picks format checks, formal alerts, and result reports.
/** @typedef {{ code: string, field: string, got: string, expected: string, message?: string, summary?: string }} FormatError */
const MAX_LINE_CHARS = 300
// Exact error codes emitted by ambush-picks-v1.0.3.py in format-check (格式) mode.
export const FORMAT_CHECK_ERROR_CODES = new Set(['FORMAT', 'COUNT', 'POOL', 'CATALYST'])
/** @param {unknown} f */ export const normField = f => String(f ?? '').trim().replace(/^偷偷埋伏\./u, '').replace(/^入選\s+(\d+)\./u, '入選$1.')
/** @param {any} e @returns {FormatError} */ export const normErr = e => ({ code: String(e?.code ?? 'FORMAT'), field: String(e?.field ?? '未知欄位'), got: String(e?.got ?? e?.written ?? '—'), expected: String(e?.expected ?? e?.official ?? '—'), ...(e?.message ? { message: String(e.message) } : {}) })
/** @param {string} s */ export const truncLine = s => { const cs = Array.from(s); return cs.length > MAX_LINE_CHARS ? `${cs.slice(0, MAX_LINE_CHARS - 1).join('')}…` : s }
/** @param {string} g */ const normGot = g => (g === '空白' || g === '（空白）' || g === '缺欄' ? '' : g)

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

/** @param {unknown} errors */
export const isMissingAmbushSectionErrors = errors => ambushSectionCount(errors) === 0

/** @param {any[]} rawErrors @returns {{ errors: FormatError[], total: number, allFormat: boolean, sectionError: 'missing' | 'duplicate' | null }} */
export function organizeAmbushErrors(rawErrors) {
  const list = rawErrors.map(normErr)
  const secCount = ambushSectionCount(list)
  if (secCount === 0) {
    const summary = '找不到「## 偷偷埋伏」這一段（空手也要交）'
    return { errors: [{ code: 'FORMAT', field: '## 偷偷埋伏', got: `找到 ${secCount} 段`, expected: summary, summary }], total: 1, allFormat: true, sectionError: 'missing' }
  }
  if (secCount !== null && secCount >= 2) {
    const got = `找到 ${secCount} 段`
    const summary = `${got}「## 偷偷埋伏」，請只留 1 段`
    return { errors: [{ code: 'FORMAT', field: '## 偷偷埋伏', got, expected: summary, summary }], total: 1, allFormat: true, sectionError: 'duplicate' }
  }
  /** @type {Array<{ item: FormatError, key: string, seen: Set<string>, exps: string[] }>} */
  const entries = []
  for (const item of list) {
    const key = `${normField(item.field)}\0${normGot(item.got)}`
    const sig = `${item.code}\0${item.expected}`
    const target = entries.find(e => e.key === key && !e.seen.has(sig))
    if (!target) { entries.push({ item: { ...item }, key, seen: new Set([sig]), exps: [item.expected] }); continue }
    target.seen.add(sig)
    if (!target.exps.includes(item.expected)) {
      target.exps.push(item.expected)
      target.item.expected = target.exps.join('；也要 ')
    }
  }
  const errors = entries.map(e => e.item)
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
