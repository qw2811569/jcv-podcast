// Thin shared TPEx ledger reader: pick live.json if present (fail loudly on error), else base.json.
import fs from 'node:fs'
import path from 'node:path'

export const TPEX_LEDGER_BASE_REL = 'data/tpex-corporate-actions.json'
export const TPEX_LEDGER_LIVE_REL = 'data/tpex-corporate-actions.live.json'
/** @param {unknown} v @returns {boolean} */
const isIso = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/u.test(v)

/** @param {string} podcastDir */
export const tpexLedgerPaths = (podcastDir) => ({
  basePath: path.join(podcastDir, TPEX_LEDGER_BASE_REL),
  livePath: path.join(podcastDir, TPEX_LEDGER_LIVE_REL),
})

/** @param {{ podcastDir?: string, basePath?: string, livePath?: string | null, includeLive?: boolean }} [opts] */
export function readTpexLedger({ podcastDir, basePath: customBase, livePath: customLive, includeLive = true } = {}) {
  const defaults = podcastDir ? tpexLedgerPaths(podcastDir) : null
  const basePath = customBase ?? defaults?.basePath
  if (!basePath) throw new Error('readTpexLedger 需要 podcastDir 或 basePath')
  const livePath = includeLive ? (customLive === undefined ? (defaults?.livePath ?? null) : customLive) : null
  const hasBase = fs.existsSync(basePath)
  const chosen = (livePath && fs.existsSync(livePath)) ? livePath : (hasBase ? basePath : null)
  if (!chosen) return { ledger: null, sourcePath: null, hasLive: false, hasBase }
  let doc
  try { doc = JSON.parse(fs.readFileSync(chosen, 'utf8')) } catch (error) {
    throw new Error(`TPEx ledger JSON 解析失敗（${chosen}）：${error instanceof Error ? error.message : String(error)}`)
  }
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)
    || !Object.hasOwn(doc, 'events') || !doc.events || typeof doc.events !== 'object' || Array.isArray(doc.events)) {
    throw new Error(`TPEx ledger 結構不合法或缺少 events（${chosen}）`)
  }
  if (doc.excluded !== undefined && !Array.isArray(doc.excluded)) throw new Error(`TPEx ledger excluded 必須是 array（${chosen}）`)
  return { ledger: doc, sourcePath: chosen, hasLive: chosen === livePath, hasBase }
}

/** @param {any} ledger @param {{ start?: string | null, end?: string | null, includeStart?: boolean, ignoreKeys?: Set<string> | null }} [opts] */
export function selectTpexEvents(ledger, { start = null, end = null, includeStart = false, ignoreKeys = null } = {}) {
  /** @param {string} d */
  const inWin = (d) => (!start || (includeStart ? d >= start : d > start)) && (!end || d <= end)
  /** @param {string} from @param {string} to */
  const overlapsWin = (from, to) => (!isIso(from) || !isIso(to)) ? true
    : ((!start || (includeStart ? to >= start : to > start)) && (!end || from <= end))
  /** @type {any[]} */
  const excluded = []
  /** @type {Set<string>} */
  const excludedCodes = new Set()
  for (const item of ledger?.excluded ?? []) {
    if (!item || typeof item !== 'object' || !item.stock_id) continue
    if (isIso(item.date)) {
      if (!inWin(item.date) || ignoreKeys?.has(`${item.stock_id}:${item.date}`)) continue
    } else if (!overlapsWin(item.from, item.to)) continue
    excluded.push(item)
    excludedCodes.add(item.stock_id)
  }
  /** @type {Map<string, any[]>} */
  const events = new Map()
  for (const [stockId, list] of Object.entries(ledger?.events ?? {})) {
    if (excludedCodes.has(stockId) || !Array.isArray(list)) continue
    const picked = list.filter((ev) => ev && isIso(ev.date) && inWin(ev.date) && !ignoreKeys?.has(`${stockId}:${ev.date}`))
    if (picked.length) events.set(stockId, picked.sort((a, b) => a.date.localeCompare(b.date)))
  }
  return { events, excluded, excludedCodes }
}
