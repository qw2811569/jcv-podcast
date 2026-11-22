// Notification-only projection of existing authorities. Completed fields match
// run-cowork-handoff::inspectCoworkHandoff; binding receipts match bind-recording.
// Current audio/script/card hashes belong to --verify, not the historical fact
// that recording occurred. This classifier never returns recording READY.
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const sha = value => typeof value === 'string' && /^[a-f0-9]{64}$/iu.test(value)
const relative = value => typeof value === 'string' && value.length > 0 && !value.startsWith('/') && !value.includes('\\') && value.split('/').every(p=>p && p!=='.' && p!=='..')
const stamp = value => typeof value !== 'string' ? NaN : Date.parse(/(?:[zZ]|[+-]\d\d:?\d\d)$/u.test(value) ? value : `${value.replace(' ','T')}+08:00`)
export function classifyRecordingState({ episode, entry, completed, binding, now = new Date() }) {
  if (entry?.status === 'published') return { state:'PUBLISHED', authority:'registry' }
  if (entry?.status === 'recorded') return { state:'RECORDED_PROTECTED', authority:'registry' }
  if (!['planned','in_production'].includes(entry?.status) || !/^ep[1-9][0-9]*$/u.test(episode ?? '') || !/^\d{4}-\d{2}-\d{2}$/u.test(entry?.air_date ?? '')) return { state:'RECORDING_STATE_BLOCKED' }
  const c = completed?.value
  if (completed?.kind === 'regular' && object(c) && c.schema_version === 'host-recording-completed/v1'
    && c.episode === episode && c.air_date === entry.air_date && c.source === 'direct-user-message'
    && typeof c.owner_words === 'string' && c.owner_words.trim() && Number.isFinite(Date.parse(c.observed_at))
    && Date.parse(c.observed_at) <= +now) return { state:'RECORDED_PROTECTED', authority:'host-recording-completed/v1' }
  const b = binding?.value
  if (binding?.kind === 'regular' && object(b) && typeof b.episode === 'string' && b.episode.toLowerCase() === episode
    && Number.isFinite(stamp(b.bound_at)) && stamp(b.bound_at) <= +now
    && (b.air_date === undefined || b.air_date === entry.air_date)
    && object(b.audio) && relative(b.audio.rel) && b.audio.rel.startsWith(`${episode}/`)
    && sha(b.audio.sha256) && Number.isSafeInteger(b.audio.bytes) && b.audio.bytes > 0
    && (b.audio.duration_seconds === null || (Number.isFinite(b.audio.duration_seconds) && b.audio.duration_seconds >= 0))
    && Array.isArray(b.targets)
    && (b.post_record_adaptations === undefined || Array.isArray(b.post_record_adaptations))
    && (b.post_record_text_corrections === undefined || Array.isArray(b.post_record_text_corrections))
    && new Set(b.targets.map(t=>t?.rel)).size === b.targets.length
    && b.targets.every(t=>object(t) && ['text','card_html','card_image'].includes(t.kind) && relative(t.rel)
      && sha(t.sha256) && Number.isSafeInteger(t.bytes) && t.bytes >= 0)) return { state:'RECORDED_PROTECTED', authority:'recording-binding' }
  if (completed || binding) return { state:'RECORDING_STATE_BLOCKED' }
  return { state:'NOT_RECORDED' }
}
