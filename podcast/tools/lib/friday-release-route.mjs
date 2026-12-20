// G15: declare the producer route before scanning; absence is never an app opt-in.
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { fileURLToPath } from 'node:url'
import { recordingNotionWriter } from './workspace-roots.mjs'
import { FRIDAY_PROCESS_TERMINAL_STATUSES } from './research-mainline-statuses.mjs'

export const ROUTE_SCHEMA = 'friday-release-route/v1'
export const ROUTE_EFFECTIVE_DATE = '2026-11-06'
export const APP_ROUTE = 'app-owner-ruled'
export const sha = raw => createHash('sha256').update(raw).digest('hex')
function routeConfiguration(podcastDir) {
  regularBytes(path.resolve(podcastDir, '..'), '.podcast-local.json')
  return { recordingNotionWriter: recordingNotionWriter(podcastDir) }
}
export function routePath(episode) {
  if (!/^ep[1-9]\d*$/u.test(episode ?? '')) throw Error('FRIDAY_ROUTE_EPISODE_INVALID')
  return `${episode}/friday-release-route.json`
}
export function regularBytes(root, relative) {
  if (typeof relative !== 'string' || path.isAbsolute(relative) || /[\\\x00-\x1f]/u.test(relative)
    || relative.split('/').some(p => !p || p === '.' || p === '..')) throw Error('FRIDAY_ROUTE_PATH_INVALID')
  let current = root
  for (const part of relative.split('/')) {
    current = path.join(current, part)
    if (fs.lstatSync(current).isSymbolicLink()) throw Error('FRIDAY_ROUTE_SYMLINK')
  }
  if (!fs.statSync(current).isFile()) throw Error('FRIDAY_ROUTE_NOT_FILE')
  return fs.readFileSync(current)
}
export function validateRoute(value, { episode, entry }) {
  const day = new Date(`${entry?.air_date}T00:00:00Z`)
  if (value?.schema !== ROUTE_SCHEMA || value.episode !== episode || entry?.episode !== Number(episode.slice(2))
    || entry.slot_type !== 'fri' || entry.status === 'cancelled' || !Number.isFinite(+day)
    || day.toISOString().slice(0, 10) !== entry.air_date || day.getUTCDay() !== 5
    || value.air_date !== entry.air_date || value.air_date < ROUTE_EFFECTIVE_DATE
    || !['legacy-mainline', APP_ROUTE].includes(value.route)
    || value.adoption !== 'R075/G15-2026-11-02' || value.producer !== 'post-close-trigger'
    || value.configuration_scope !== 'route-fields/v1'
    || !isDeepStrictEqual(value.registry_identity, { episode: entry.episode, air_date: entry.air_date, slot_type: entry.slot_type })
    || !/^[a-f0-9]{64}$/u.test(value.configuration_sha256 ?? '')
    || !Number.isFinite(Date.parse(value.declared_at))
    || Date.parse(value.declared_at) >= Date.parse(`${entry.air_date}T20:00:00+08:00`)) throw Error('FRIDAY_ROUTE_BINDING_INVALID')
  return value
}
export function readFridayReleaseRoute({ podcastDir, episode, registry = null, required = true }) {
  registry ??= JSON.parse(regularBytes(podcastDir, 'episode-registry.json'))
  const entry = registry.episodes?.[episode]
  const relative = routePath(episode)
  // Historical cohorts retain their original authority and raw files.
  if (!fs.existsSync(path.join(podcastDir, relative))) {
    if (required && entry?.slot_type === 'fri' && entry.air_date >= ROUTE_EFFECTIVE_DATE) throw Error('FRIDAY_ROUTE_MISSING')
    return null
  }
  const value = validateRoute(JSON.parse(regularBytes(podcastDir, relative)), { episode, entry })
  const config = routeConfiguration(podcastDir)
  if (sha(JSON.stringify(config)) !== value.configuration_sha256
    || (recordingNotionWriter(podcastDir) === 'claude-app' ? APP_ROUTE : 'legacy-mainline') !== value.route) throw Error('FRIDAY_ROUTE_CONFIGURATION_DRIFT')
  return value
}
export function declareFridayReleaseRoute({ podcastDir, now = new Date() }) {
  const registry = JSON.parse(regularBytes(podcastDir, 'episode-registry.json'))
  const episode = registry.active_episode, entry = registry.episodes?.[episode]
  if (entry?.slot_type !== 'fri' || entry.air_date < ROUTE_EFFECTIVE_DATE) return { status: 'NOT_APPLICABLE' }
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
  if (today !== entry.air_date) throw Error('FRIDAY_ROUTE_NOT_EXACT_DAY')
  const relative = routePath(episode)
  const config = routeConfiguration(podcastDir)
  const route = recordingNotionWriter(podcastDir) === 'claude-app' ? APP_ROUTE : 'legacy-mainline'
  const existing = readFridayReleaseRoute({ podcastDir, episode, registry, required: false })
  if (existing) {
    if (existing.route !== route || existing.configuration_sha256 !== sha(JSON.stringify(config))) throw Error('FRIDAY_ROUTE_CONFIGURATION_DRIFT')
    return existing
  }
  // A new declaration cannot relabel an already finalized legacy decision.
  for (const name of ['biaotai-scan.json', 'biaotai-raw-scan.json', 'biaotai-raw-scan.complete.json', 'selection-finalization.json',
    'published-calls.json', 'research-mainline-shadow-issuance.json', 'research-mainline-shadow-settlement.json']) {
    if (fs.existsSync(path.join(podcastDir, episode, name))) throw Error('FRIDAY_ROUTE_DECLARATION_TOO_LATE')
  }
  const value = validateRoute({ schema: ROUTE_SCHEMA, episode, air_date: entry.air_date, route,
    adoption: 'R075/G15-2026-11-02', producer: 'post-close-trigger', declared_at: now.toISOString(),
    registry_identity: { episode: entry.episode, air_date: entry.air_date, slot_type: entry.slot_type },
    configuration_scope: 'route-fields/v1', configuration_sha256: sha(JSON.stringify(config)) }, { episode, entry })
  // postclose already owns the producer flock; create-only also protects direct callers.
  if (!isDeepStrictEqual(JSON.parse(regularBytes(podcastDir, 'episode-registry.json')), registry)) throw Error('FRIDAY_ROUTE_REGISTRY_DRIFT')
  if (fs.lstatSync(path.join(podcastDir, episode)).isSymbolicLink()) throw Error('FRIDAY_ROUTE_SYMLINK')
  fs.writeFileSync(path.join(podcastDir, relative), JSON.stringify(value, null, 2) + '\n', { flag: 'wx' })
  return readFridayReleaseRoute({ podcastDir, episode, registry })
}
export const MAINLINE_ISSUANCE = 'research-mainline-shadow-issuance.json'
export const MAINLINE_SETTLEMENT = 'research-mainline-shadow-settlement.json'
export const MAINLINE_GAP = '研究主線名單未發行'

// Project the producer's frozen decision only. Its research references are not new feed inputs.
export function mainlineReceipt(episode, airDate, read) {
  for (const name of [MAINLINE_ISSUANCE, MAINLINE_SETTLEMENT]) {
    const relative = `${episode}/${name}`
    let raw, value
    try {
      raw = read(relative)
      if (raw == null) continue
      value = JSON.parse(raw)
    } catch {
      // Withhold this decision only. Never fall back to a settlement for a broken issuance.
      return null
    }
    if (value?.episode !== episode) return null
    if (name === MAINLINE_ISSUANCE) {
      const calls = value.calls
      if (value.status !== 'FROZEN' || value.selection_date !== airDate || !Array.isArray(calls)
        || !calls.length || !(calls.every(call => call?.kind === 'STOCK') || (calls.length === 1 && calls[0]?.kind === 'CASH'))) {
        return null
      }
    } else if (value.issuance_ref !== null || !FRIDAY_PROCESS_TERMINAL_STATUSES.includes(value.status)) return null
    return { path: relative, sha256: sha(raw), bytes: raw.length }
  }
  return null
}

export function appRawReceipts({ podcastDir, episode, registry = null }) {
  const route = readFridayReleaseRoute({ podcastDir, episode, registry })
  if (route?.route !== APP_ROUTE) return []
  const pin = relative => { const raw = regularBytes(podcastDir, relative); return { path: relative, sha256: sha(raw), bytes: raw.length } }
  const routeRef = pin(routePath(episode)), scanPath = `${episode}/biaotai-raw-scan.json`
  const scanRef = pin(scanPath), scan = JSON.parse(regularBytes(podcastDir, scanPath))
  if (scan.schema !== 'biaotai-app-raw/v1' || scan.episode !== Number(episode.slice(2))
    || scan.selection_slot_date !== route.air_date || scan.route_ref?.path !== routeRef.path
    || scan.route_ref.sha256 !== routeRef.sha256 || scan.route_ref.bytes !== routeRef.bytes
    || scan.validation?.official_date_gate !== 'PASS' || scan.validation?.dual_market_price !== 'PASS'
    || scan.validation?.dual_market_institutional !== 'PASS' || !scan.evidence?.length
    || scan.authority !== 'raw_material_only') throw Error('FRIDAY_RAW_SCAN_BINDING_INVALID')
  const calendarRef = pin(`${episode}/research-mainline-trading-calendar-${route.air_date}.json`)
  if (!isDeepStrictEqual(scan.calendar_ref, calendarRef)) throw Error('FRIDAY_RAW_CALENDAR_BINDING_INVALID')
  const completionRef = pin(`${episode}/biaotai-raw-scan.complete.json`)
  const completion = JSON.parse(regularBytes(podcastDir, completionRef.path))
  if (completion.schema !== 'biaotai-app-raw-complete/v1' || completion.episode !== episode
    || !isDeepStrictEqual(completion.scan_ref, scanRef) || !isDeepStrictEqual(completion.route_ref, routeRef)
    || !isDeepStrictEqual(completion.calendar_ref, calendarRef)) throw Error('FRIDAY_RAW_COMPLETION_BINDING_INVALID')
  const pins = [routeRef, scanRef, calendarRef, completionRef]
  const result = mainlineReceipt(episode, route.air_date, relative =>
    fs.lstatSync(path.join(podcastDir, relative), { throwIfNoEntry: false }) && regularBytes(podcastDir, relative))
  if (!result) return pins
  if (result.path.endsWith(MAINLINE_ISSUANCE)) {
    const journal = `data/mainline-jobs/${episode}/commit-journal.json`
    try {
      if (fs.lstatSync(path.join(podcastDir, journal), { throwIfNoEntry: false })) {
        const commit = JSON.parse(regularBytes(podcastDir, journal))
        if (commit?.phase !== 'COMMITTED' || commit.issuance_path !== result.path || commit.issuance_sha256 !== result.sha256) return pins
      }
    } catch {
      return pins
    }
  }
  return [...pins, result]
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const root = path.resolve(import.meta.dirname, '../..')
    const args = process.argv.slice(2)
    if (args.length === 1 && args[0] === '--declare') console.log(JSON.stringify(declareFridayReleaseRoute({ podcastDir: root })))
    else if (args.length === 2 && args[0] === '--raw-check') console.log(JSON.stringify(appRawReceipts({ podcastDir: root, episode: args[1] })))
    else if (args.length === 2 && args[0] === '--check') console.log(JSON.stringify(readFridayReleaseRoute({ podcastDir: root, episode: args[1] })))
    else throw Error('usage: friday-release-route.mjs --declare | --check epN')
  } catch (error) { console.error(error.message); process.exitCode = 1 }
}
