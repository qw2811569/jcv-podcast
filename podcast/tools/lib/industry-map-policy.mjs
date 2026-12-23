import fs from 'node:fs'

export const DEFAULT_POLICY_URL = new URL('./industry-map-policy.json', import.meta.url)
const ALLOWED_KEYS = new Set(['schema', 'deferAfterTaipei'])
const LEGACY_KEYS = new Set(['expectedJudgmentSha256', 'expectedRubricSha256'])
const TIME_HHMM = /^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/u

export function parseIndustryMapPolicy(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('IMAP_INVALID_POLICY')
  }
  for (const key of Object.keys(raw)) {
    if (LEGACY_KEYS.has(key)) throw new Error(`IMAP_POLICY_LEGACY_FIELD_FORBIDDEN:${key}`)
    if (!ALLOWED_KEYS.has(key)) throw new Error(`IMAP_POLICY_UNKNOWN_FIELD:${key}`)
  }
  if (raw.schema !== 'imap.podcast-policy/v1') {
    throw new Error('IMAP_INVALID_POLICY')
  }
  if (typeof raw.deferAfterTaipei !== 'string' || !TIME_HHMM.test(raw.deferAfterTaipei)) {
    throw new Error('IMAP_INVALID_POLICY')
  }
  return { schema: raw.schema, deferAfterTaipei: raw.deferAfterTaipei }
}

export function loadIndustryMapPolicy(policyPath = DEFAULT_POLICY_URL) {
  let parsed
  try {
    parsed = JSON.parse(fs.readFileSync(policyPath, 'utf8'))
  } catch {
    throw new Error('IMAP_INVALID_POLICY')
  }
  return parseIndustryMapPolicy(parsed)
}
