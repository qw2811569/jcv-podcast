import fs from 'node:fs'
import { fileURLToPath } from 'node:url'

/**
 * @typedef {Readonly<{ relative_path: string, sha256: string }>} ArchivedHolidayEntry
 * @typedef {Readonly<{
 *   no_data_status: string,
 *   holiday_openapi_url: string,
 *   holiday_year_url_template: string,
 *   holiday_years_schema: string,
 *   holiday_trading_name_pattern: string,
 *   holiday_closed_text_pattern: string,
 *   archived_holidays: Readonly<{ '2026': ArchivedHolidayEntry, '2027': ArchivedHolidayEntry }>,
 * }>} TwseRules
 * @typedef {Readonly<{
 *   biaotai_rule_a2: string,
 *   biaotai_rule_a3: string,
 *   selection_policy_a2: string,
 *   selection_policy_a3: string,
 *   selected_prefix_preflight: string,
 *   selected_prefix_union_preflight: string,
 *   episode_slot_contract: string,
 *   market_calendar_contract: string,
 *   q1_latent_profile_id: string,
 *   q2_entry_policy: string,
 *   q2_publication_provenance: string,
 *   r065_policy_version: string,
 *   r065_policy_sha256: string,
 *   q1_daily_one_side_buy: string,
 *   q1_sector_confirmation: string,
 *   editorial_intake_postclose: string,
 *   biaotai_app_raw: string,
 *   biaotai_app_raw_complete: string,
 *   sector_board: string,
 *   ambush_data: string,
 *   drive_candidate_runtime: string,
 *   drive_card_materials: string,
 *   drive_card_receive: string,
 *   ig_independent_visual_read: string,
 *   ig_live_fetch: string,
 *   vm_runtime_manifest: string,
 * }>} VersionRules
 * @typedef {Readonly<{ schema: 'jcv-podcast-shared-rules/v1', twse: TwseRules, versions: VersionRules }>} SharedRules
 */

export const SHARED_RULES_PATH = fileURLToPath(new URL('../../data/shared-rules.json', import.meta.url))
const EXPECTED_SCHEMA = 'jcv-podcast-shared-rules/v1'
const SHA256_RE = /^[0-9a-f]{64}$/u
const TWSE_STRING_KEYS = Object.freeze([
  'no_data_status',
  'holiday_openapi_url',
  'holiday_year_url_template',
  'holiday_years_schema',
  'holiday_trading_name_pattern',
  'holiday_closed_text_pattern',
])
const ARCHIVED_YEARS = Object.freeze(['2026', '2027'])
const VERSION_KEYS = Object.freeze([
  'biaotai_rule_a2',
  'biaotai_rule_a3',
  'selection_policy_a2',
  'selection_policy_a3',
  'selected_prefix_preflight',
  'selected_prefix_union_preflight',
  'episode_slot_contract',
  'market_calendar_contract',
  'q1_latent_profile_id',
  'q2_entry_policy',
  'q2_publication_provenance',
  'r065_policy_version',
  'r065_policy_sha256',
  'q1_daily_one_side_buy',
  'q1_sector_confirmation',
  'editorial_intake_postclose',
  'biaotai_app_raw',
  'biaotai_app_raw_complete',
  'sector_board',
  'ambush_data',
  'drive_candidate_runtime',
  'drive_card_materials',
  'drive_card_receive',
  'ig_independent_visual_read',
  'ig_live_fetch',
  'vm_runtime_manifest',
])

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

/**
 * @param {Record<string, unknown>} obj
 * @param {string} key
 * @param {string} fieldPath
 * @param {string} filePath
 * @returns {string}
 */
function requireNonEmptyString(obj, key, fieldPath, filePath) {
  if (!Object.hasOwn(obj, key)) {
    throw new Error(`${filePath}: 缺欄位 ${fieldPath}`)
  }
  const value = obj[key]
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error(`${filePath}: 欄位 ${fieldPath} 必須是非空字串`)
  }
  return value
}

/**
 * @param {Record<string, unknown>} obj
 * @param {string} key
 * @param {string} fieldPath
 * @param {string} filePath
 * @returns {string}
 */
function requireSha256(obj, key, fieldPath, filePath) {
  const value = requireNonEmptyString(obj, key, fieldPath, filePath)
  if (!SHA256_RE.test(value)) {
    throw new Error(`${filePath}: 欄位 ${fieldPath} 必須是 64 位小寫 hex SHA-256`)
  }
  return value
}

/**
 * @param {string} pattern
 * @param {string} fieldPath
 * @param {string} filePath
 */
function assertRegex(pattern, fieldPath, filePath) {
  try {
    new RegExp(pattern, 'u')
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    throw new Error(`${filePath}: 欄位 ${fieldPath} 不是合法正規表示式（${msg}）`)
  }
}

/**
 * @param {string} [filePath]
 * @returns {SharedRules}
 */
export function loadSharedRules(filePath = SHARED_RULES_PATH) {
  /** @type {string} */
  let raw
  try {
    raw = fs.readFileSync(filePath, 'utf8')
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    throw new Error(`${filePath}: 無法讀取共用規則檔（${msg}）`)
  }

  /** @type {unknown} */
  let parsed
  try {
    parsed = JSON.parse(raw)
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    throw new Error(`${filePath}: 共用規則檔不是合法 JSON（${msg}）`)
  }

  if (!isPlainObject(parsed)) {
    throw new Error(`${filePath}: 頂層必須是 JSON 物件`)
  }
  const schema = requireNonEmptyString(parsed, 'schema', 'schema', filePath)
  if (schema !== EXPECTED_SCHEMA) {
    throw new Error(`${filePath}: 欄位 schema 必須是 ${EXPECTED_SCHEMA}，實為 ${schema}`)
  }

  if (!Object.hasOwn(parsed, 'twse') || !isPlainObject(parsed.twse)) {
    throw new Error(`${filePath}: 欄位 twse 缺失或不是 JSON 物件`)
  }
  const twseRaw = parsed.twse
  /** @type {Record<string, string>} */
  const twseStrings = {}
  for (const key of TWSE_STRING_KEYS) {
    twseStrings[key] = requireNonEmptyString(twseRaw, key, `twse.${key}`, filePath)
  }
  if (!twseStrings.holiday_year_url_template.includes('{year}')) {
    throw new Error(`${filePath}: 欄位 twse.holiday_year_url_template 必須包含 {year}`)
  }
  assertRegex(twseStrings.holiday_trading_name_pattern, 'twse.holiday_trading_name_pattern', filePath)
  assertRegex(twseStrings.holiday_closed_text_pattern, 'twse.holiday_closed_text_pattern', filePath)

  if (!Object.hasOwn(twseRaw, 'archived_holidays') || !isPlainObject(twseRaw.archived_holidays)) {
    throw new Error(`${filePath}: 欄位 twse.archived_holidays 缺失或不是 JSON 物件`)
  }
  const archivedRaw = twseRaw.archived_holidays
  /** @type {Record<string, ArchivedHolidayEntry>} */
  const archivedEntries = {}
  for (const year of ARCHIVED_YEARS) {
    const entryPath = `twse.archived_holidays.${year}`
    if (!Object.hasOwn(archivedRaw, year) || !isPlainObject(archivedRaw[year])) {
      throw new Error(`${filePath}: 欄位 ${entryPath} 缺失或不是 JSON 物件`)
    }
    const entry = archivedRaw[year]
    archivedEntries[year] = Object.freeze({
      relative_path: requireNonEmptyString(entry, 'relative_path', `${entryPath}.relative_path`, filePath),
      sha256: requireSha256(entry, 'sha256', `${entryPath}.sha256`, filePath),
    })
  }
  for (const year of Object.keys(archivedRaw)) {
    if (Object.hasOwn(archivedEntries, year)) continue
    const entryPath = `twse.archived_holidays.${year}`
    const entry = archivedRaw[year]
    if (!isPlainObject(entry)) {
      throw new Error(`${filePath}: 欄位 ${entryPath} 必須是 JSON 物件`)
    }
    archivedEntries[year] = Object.freeze({
      relative_path: requireNonEmptyString(entry, 'relative_path', `${entryPath}.relative_path`, filePath),
      sha256: requireSha256(entry, 'sha256', `${entryPath}.sha256`, filePath),
    })
  }

  if (!Object.hasOwn(parsed, 'versions') || !isPlainObject(parsed.versions)) {
    throw new Error(`${filePath}: 欄位 versions 缺失或不是 JSON 物件`)
  }
  const versionsRaw = parsed.versions
  /** @type {Record<string, string>} */
  const versions = {}
  for (const key of VERSION_KEYS) {
    versions[key] = requireNonEmptyString(versionsRaw, key, `versions.${key}`, filePath)
  }
  requireSha256(versionsRaw, 'r065_policy_sha256', 'versions.r065_policy_sha256', filePath)

  const twse = Object.freeze({
    no_data_status: twseStrings.no_data_status,
    holiday_openapi_url: twseStrings.holiday_openapi_url,
    holiday_year_url_template: twseStrings.holiday_year_url_template,
    holiday_years_schema: twseStrings.holiday_years_schema,
    holiday_trading_name_pattern: twseStrings.holiday_trading_name_pattern,
    holiday_closed_text_pattern: twseStrings.holiday_closed_text_pattern,
    archived_holidays: Object.freeze({
      '2026': archivedEntries['2026'],
      '2027': archivedEntries['2027'],
      ...archivedEntries,
    }),
  })
  const frozenVersions = Object.freeze({
    biaotai_rule_a2: versions.biaotai_rule_a2,
    biaotai_rule_a3: versions.biaotai_rule_a3,
    selection_policy_a2: versions.selection_policy_a2,
    selection_policy_a3: versions.selection_policy_a3,
    selected_prefix_preflight: versions.selected_prefix_preflight,
    selected_prefix_union_preflight: versions.selected_prefix_union_preflight,
    episode_slot_contract: versions.episode_slot_contract,
    market_calendar_contract: versions.market_calendar_contract,
    q1_latent_profile_id: versions.q1_latent_profile_id,
    q2_entry_policy: versions.q2_entry_policy,
    q2_publication_provenance: versions.q2_publication_provenance,
    r065_policy_version: versions.r065_policy_version,
    r065_policy_sha256: versions.r065_policy_sha256,
    q1_daily_one_side_buy: versions.q1_daily_one_side_buy,
    q1_sector_confirmation: versions.q1_sector_confirmation,
    editorial_intake_postclose: versions.editorial_intake_postclose,
    biaotai_app_raw: versions.biaotai_app_raw,
    biaotai_app_raw_complete: versions.biaotai_app_raw_complete,
    sector_board: versions.sector_board,
    ambush_data: versions.ambush_data,
    drive_candidate_runtime: versions.drive_candidate_runtime,
    drive_card_materials: versions.drive_card_materials,
    drive_card_receive: versions.drive_card_receive,
    ig_independent_visual_read: versions.ig_independent_visual_read,
    ig_live_fetch: versions.ig_live_fetch,
    vm_runtime_manifest: versions.vm_runtime_manifest,
  })

  return Object.freeze({
    schema: EXPECTED_SCHEMA,
    twse,
    versions: frozenVersions,
  })
}

export const SHARED_RULES = loadSharedRules()
