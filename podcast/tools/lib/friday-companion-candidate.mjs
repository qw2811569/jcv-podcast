// A private final layout is review material, never editorial approval or formal delivery.
import crypto from 'node:crypto'
import { resolveFridayCardGeneration } from './friday-card-generation.mjs'
import { isDeepStrictEqual } from 'node:util'
import { buildWeeklyTaiwanWatch, serializeJson, assertWeeklyTaiwanWatchEpisode, seriesProfile } from './weekly-taiwan-watch.mjs'
import { renderWeeklyTaiwanWatchHtml } from './weekly-taiwan-watch-render.mjs'
const sha = value => crypto.createHash('sha256').update(value).digest('hex')
export function planFridayCompanionCandidate({ episode, airDate, role, input, podcastDir }) {
  if (!/^ep[1-9]\d*$/u.test(episode ?? '') || !['weekly_taiwan_watch','weekly_event_review'].includes(role)) throw Error('FRIDAY_CANDIDATE_ROLE')
  const date = new Date(`${airDate}T12:00:00Z`)
  if (!/^\d{4}-\d{2}-\d{2}$/u.test(airDate ?? '') || !Number.isFinite(date.getTime()) || date.toISOString().slice(0,10) !== airDate || date.getUTCDay() !== 5 || airDate < '2026-10-23') throw Error('FRIDAY_CANDIDATE_DATE')
  for(const name of ['feed','calendar','editorial']) {
    let parsed;try { parsed=JSON.parse(input[`${name}Raw`]) } catch { throw Error('FRIDAY_CANDIDATE_RAW') }
    if(!isDeepStrictEqual(parsed,input[name]))throw Error('FRIDAY_CANDIDATE_RAW')
  }
  assertWeeklyTaiwanWatchEpisode(input, episode.toUpperCase())
  if ((input.editorial.scope_id ?? 'weekly_taiwan_watch') !== role) throw Error('FRIDAY_CANDIDATE_ROLE')
  if (input.editorial.review.status !== 'pending' || input.editorial.review.approved_at !== null || input.editorial.review.reviewers.length !== 0) throw Error('FRIDAY_CANDIDATE_PENDING_REQUIRED')
  if (input.feed.export.coverage !== 'configured') throw Error('FRIDAY_CANDIDATE_COVERAGE')
  const weekStart = new Date(`${airDate}T12:00:00Z`), weekEnd = new Date(weekStart)
  weekStart.setUTCDate(weekStart.getUTCDate() + (role === 'weekly_taiwan_watch' ? 3 : -4))
  weekEnd.setUTCDate(weekEnd.getUTCDate() + (role === 'weekly_taiwan_watch' ? 9 : 0))
  if (input.calendar.window.start < weekStart.toISOString().slice(0,10) || input.calendar.window.end > weekEnd.toISOString().slice(0,10)) throw Error('FRIDAY_CANDIDATE_WINDOW')
  const data = buildWeeklyTaiwanWatch(input, { requireApproval: false })
  const source_sha256 = { feed: sha(input.feedRaw), calendar: sha(input.calendarRaw), editorial: sha(input.editorialRaw) }
  const source_digest = sha(JSON.stringify({ episode, air_date: airDate, role, source_sha256 }))
  // The original renderer chooses final typography and source labels. The outer
  // private namespace and explicit marker carry pending status, not public pixels.
  const html = renderWeeklyTaiwanWatchHtml(data, { reviewStatus: 'approved' })
    .replace('<meta name="editorial-sha256"', '<meta name="reviewed-editorial-sha256"')
    .replace('<html ', '<html data-formal="false" data-review-candidate="true" ')
  const directory = podcastDir ? resolveFridayCardGeneration(podcastDir, episode, role).evidenceDirectory : `data/friday-card-scopes/${episode}/${role}`
  return { schema_version: 'friday-companion-review-candidate/v1', episode, air_date: airDate, role,
    formal: false, review_status: 'pending', source_sha256, source_digest,
    directory: `${directory}/candidates/${source_digest}`,
    profile: seriesProfile(role), data, card_data: serializeJson(data), html }
}
