import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import RULES from './shared-rules.json' with { type: 'json' }

export const SHARED_RULES_PATH = fileURLToPath(new URL('./shared-rules.json', import.meta.url))
/** @type {Record<string, any>} */
export const SHARED_RULES = RULES

/**
 * @param {string} [filePath]
 * @returns {Record<string, any>}
 */
export function loadSharedRules(filePath = SHARED_RULES_PATH) {
  let raw
  try { raw = fs.readFileSync(filePath, 'utf8') }
  catch (err) { throw new Error(`${filePath}: 無法讀取共用規則檔（${err instanceof Error ? err.message : String(err)}）`) }
  let parsed
  try { parsed = JSON.parse(raw) }
  catch (err) { throw new Error(`${filePath}: 共用規則檔不是合法 JSON（${err instanceof Error ? err.message : String(err)}）`) }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error(`${filePath}: 頂層必須是 JSON 物件`)
  return parsed
}

/**
 * @param {string} keyPath
 * @param {Record<string, any>} [rules]
 * @param {string} [filePath]
 * @returns {string}
 */
export function rule(keyPath, rules = SHARED_RULES, filePath = SHARED_RULES_PATH) {
  let cur = /** @type {any} */ (rules)
  for (const part of keyPath.split('.')) {
    if (!cur || typeof cur !== 'object' || Array.isArray(cur) || !Object.hasOwn(cur, part)) {
      throw new Error(`${filePath}: 缺欄位 ${keyPath}`)
    }
    cur = cur[part]
  }
  if (typeof cur !== 'string' || !cur.trim()) throw new Error(`${filePath}: 欄位 ${keyPath} 必須是非空字串`)
  return cur
}
