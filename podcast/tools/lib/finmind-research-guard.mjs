// B2: research only. Production collectors do not import this transport.
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'

export const RECORDING_WEEKDAYS = Object.freeze(['Wed', 'Fri'])
const registryFile = fileURLToPath(new URL('../../episode-registry.json', import.meta.url))
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value)

export class ResearchFinMindBlockedError extends Error {
  constructor(reason) {
    super(`RESEARCH_FINMIND_BLOCKED: ${reason}；改用既有 cache／pin 原件，不重試上游。`)
    this.name = 'ResearchFinMindBlockedError'
    this.code = 'RESEARCH_FINMIND_BLOCKED'
    this.noRetry = true
    this.retryable = false
  }
}
export function isFinMindUrl(input) {
  const host = new URL(typeof input === 'string' || input instanceof URL ? input : input.url).hostname.toLowerCase().replace(/\.+$/, '')
  return host === 'finmindtrade.com' || host.endsWith('.finmindtrade.com')
}
function registryDates() {
  let raw, registry
  try { raw = fs.readFileSync(registryFile, 'utf8') }
  catch { throw new ResearchFinMindBlockedError('episode-registry.json 無法讀取') }
  try { registry = JSON.parse(raw) }
  catch { throw new ResearchFinMindBlockedError('episode-registry.json JSON 解析失敗') }
  if (!object(registry) || registry.schema_version !== 1 || !object(registry.episodes) || !Object.keys(registry.episodes).length ||
      typeof registry.active_episode !== 'string' || !Object.hasOwn(registry.episodes, registry.active_episode)) {
    throw new ResearchFinMindBlockedError('episode-registry.json schema 不符')
  }
  return Object.entries(registry.episodes).map(([key, episode]) => {
    const value = episode?.air_date
    const date = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00Z`) : null
    if (!object(episode) || !Number.isSafeInteger(episode.episode) || episode.episode < 1 || key !== `ep${episode.episode}` ||
        !date || !Number.isFinite(+date) || date.toISOString().slice(0, 10) !== value) {
      throw new ResearchFinMindBlockedError('episode-registry.json episode／air_date schema 不符')
    }
    return value
  })
}
export function assertResearchFinMindAllowed() {
  // Re-read both registry and clock immediately before each send, including retries.
  const dates = registryDates()
  const now = new Date()
  if (!Number.isFinite(+now)) throw new ResearchFinMindBlockedError('時鐘無效')
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short',
  }).formatToParts(now).map(p => [p.type, p.value]))
  const date = `${parts.year}-${parts.month}-${parts.day}`
  if (RECORDING_WEEKDAYS.includes(parts.weekday) || dates.includes(date)) {
    throw new ResearchFinMindBlockedError(`錄音日 ${date}(${parts.weekday}) Asia/Taipei 00:00–24:00`)
  }
}
export async function researchFetch(input, init = {}, fetchImpl = globalThis.fetch) {
  if (isFinMindUrl(input)) assertResearchFinMindAllowed()
  // Never let a follow-up request bypass the per-send check (including other providers → FinMind).
  try {
    const response = await fetchImpl(input, { ...init, redirect: init.redirect === 'manual' ? 'manual' : 'error' })
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      throw new ResearchFinMindBlockedError(`HTTP_${response.status} 研究 transport 禁止自動 redirect；離線核對來源`)
    }
    return response
  } catch (error) {
    if (error?.cause?.message === 'unexpected redirect') {
      throw new ResearchFinMindBlockedError('研究 transport 禁止自動 redirect；離線核對來源')
    }
    throw error
  }
}
