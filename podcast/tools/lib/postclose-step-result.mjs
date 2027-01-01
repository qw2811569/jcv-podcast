// Structured step-result channel for post-close-trigger.mjs.
// Producers and checkers write structured failure/source/rejection metadata here
// when JCV_POSTCLOSE_RESULT_FILE is set, replacing log-text scraping for retries.
// Existing stdout/stderr lines are kept unchanged for byte-for-byte log parity.
import fs from 'node:fs'
import path from 'node:path'

export const POSTCLOSE_RESULT_FILE_ENV = 'JCV_POSTCLOSE_RESULT_FILE'
export const POSTCLOSE_RESULT_SCHEMA = 'postclose-step-result/v1'
const VALID_SOURCES = new Set(['MARKET', 'SECTOR', 'MOPS'])

/**
 * @param {unknown} value
 * @returns {value is Record<string, any>}
 */
function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

/**
 * @param {{ emitter?: string, code?: string, date?: string } | null | undefined} a
 * @param {{ emitter?: string, code?: string, date?: string } | null | undefined} b
 */
function sameFailure(a, b) {
  return a?.emitter === b?.emitter && a?.code === b?.code && (a?.date ?? null) === (b?.date ?? null)
}

/**
 * @param {unknown} parsed
 * @returns {parsed is {
 *   schema: string,
 *   failures: Array<{ emitter: string, code: string, date?: string }>,
 *   sources: string[],
 *   imap_reject?: { episode: string, date: string, reason: string },
 *   mops_systemic_stock_ids?: string,
 *   mainline_issuance_drift?: boolean,
 *   reveal_previous_window_missing?: boolean,
 *   rss_last_good_warn?: string,
 *   both_markets_no_data?: boolean,
 * }}
 */
export function isValidStepResult(parsed) {
  if (!isPlainObject(parsed)) return false
  if (parsed.schema !== POSTCLOSE_RESULT_SCHEMA) return false
  if (!Array.isArray(parsed.failures) || !Array.isArray(parsed.sources)) return false
  for (const failure of parsed.failures) {
    if (!isPlainObject(failure)) return false
    if (typeof failure.emitter !== 'string' || !failure.emitter) return false
    if (typeof failure.code !== 'string' || !failure.code) return false
    if (failure.date !== undefined && typeof failure.date !== 'string') return false
  }
  for (const source of parsed.sources) {
    if (typeof source !== 'string' || !VALID_SOURCES.has(source)) return false
  }
  if (parsed.imap_reject !== undefined) {
    if (!isPlainObject(parsed.imap_reject)) return false
    if (typeof parsed.imap_reject.episode !== 'string') return false
    if (typeof parsed.imap_reject.date !== 'string') return false
    if (typeof parsed.imap_reject.reason !== 'string') return false
  }
  if (parsed.mops_systemic_stock_ids !== undefined && typeof parsed.mops_systemic_stock_ids !== 'string') {
    return false
  }
  if (parsed.mainline_issuance_drift !== undefined && typeof parsed.mainline_issuance_drift !== 'boolean') {
    return false
  }
  if (parsed.reveal_previous_window_missing !== undefined && typeof parsed.reveal_previous_window_missing !== 'boolean') {
    return false
  }
  if (parsed.rss_last_good_warn !== undefined && typeof parsed.rss_last_good_warn !== 'string') {
    return false
  }
  if (parsed.both_markets_no_data !== undefined && typeof parsed.both_markets_no_data !== 'boolean') {
    return false
  }
  return true
}

/**
 * @param {string | null | undefined} filePath
 */
export function readPostcloseStepResult(filePath) {
  if (!filePath || typeof filePath !== 'string') return null
  try {
    const stat = fs.lstatSync(filePath)
    if (!stat.isFile() || stat.isSymbolicLink()) return null
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'))
    if (!isValidStepResult(parsed)) return null
    return parsed
  } catch {
    return null
  }
}

/**
 * @param {Record<string, any> | null | undefined} patch
 * @param {NodeJS.ProcessEnv} [env]
 */
export function recordPostcloseStepResult(patch, env = process.env) {
  const filePath = env?.[POSTCLOSE_RESULT_FILE_ENV]
  if (!filePath || typeof filePath !== 'string') return false
  let tmp = ''
  try {
    const existing = readPostcloseStepResult(filePath) ?? {
      schema: POSTCLOSE_RESULT_SCHEMA,
      failures: [],
      sources: [],
    }
    /** @type {{
     *   schema: string,
     *   failures: Array<{ emitter: string, code: string, date?: string }>,
     *   sources: string[],
     *   imap_reject?: { episode: string, date: string, reason: string },
     *   mops_systemic_stock_ids?: string,
     *   mainline_issuance_drift?: boolean,
     *   reveal_previous_window_missing?: boolean,
     *   rss_last_good_warn?: string,
     *   both_markets_no_data?: boolean,
     * }} */
    const next = {
      ...existing,
      schema: POSTCLOSE_RESULT_SCHEMA,
      failures: [...existing.failures],
      sources: [...existing.sources],
    }
    if (Array.isArray(patch?.failures)) {
      for (const failure of patch.failures) {
        if (!isPlainObject(failure) || !failure.emitter || !failure.code) continue
        const normalized = {
          emitter: String(failure.emitter),
          code: String(failure.code),
          ...(failure.date ? { date: String(failure.date) } : {}),
        }
        if (!next.failures.some((item) => sameFailure(item, normalized))) {
          next.failures.push(normalized)
        }
      }
    }
    if (Array.isArray(patch?.sources)) {
      for (const source of patch.sources) {
        const value = String(source ?? '')
        if (VALID_SOURCES.has(value) && !next.sources.includes(value)) next.sources.push(value)
      }
    }
    if (isPlainObject(patch?.imap_reject)) {
      next.imap_reject = {
        episode: String(patch.imap_reject.episode ?? ''),
        date: String(patch.imap_reject.date ?? ''),
        reason: String(patch.imap_reject.reason ?? ''),
      }
    }
    if (typeof patch?.mops_systemic_stock_ids === 'string' && patch.mops_systemic_stock_ids) {
      next.mops_systemic_stock_ids = patch.mops_systemic_stock_ids
    }
    if (patch?.mainline_issuance_drift === true) {
      next.mainline_issuance_drift = true
    }
    if (patch?.reveal_previous_window_missing === true) {
      next.reveal_previous_window_missing = true
    }
    if (typeof patch?.rss_last_good_warn === 'string' && patch.rss_last_good_warn) {
      next.rss_last_good_warn = patch.rss_last_good_warn
    }
    if (patch?.both_markets_no_data === true) {
      next.both_markets_no_data = true
    }

    const dir = path.dirname(filePath)
    fs.mkdirSync(dir, { recursive: true })
    tmp = `${filePath}.tmp-${process.pid}-${process.hrtime.bigint()}`
    fs.writeFileSync(tmp, `${JSON.stringify(next)}\n`, { mode: 0o600 })
    fs.renameSync(tmp, filePath)
    return true
  } catch (error) {
    if (tmp) {
      try { fs.rmSync(tmp, { force: true }) } catch {}
    }
    try {
      process.stderr.write(`POSTCLOSE_RESULT_WRITE_FAILED ${/** @type {any} */ (error)?.message ?? error}\n`)
    } catch {}
    // Invalidate any pre-existing empty init file so the orchestrator never mistakes
    // a failed update for "no failure classification".
    try {
      fs.unlinkSync(filePath)
    } catch {
      try { fs.truncateSync(filePath, 0) } catch {}
    }
    return false
  }
}
