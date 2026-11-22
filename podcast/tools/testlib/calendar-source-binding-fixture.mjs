import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { writeImmutableJson, CALENDAR_SOURCE_PROFILE, CALENDAR_BINDING_CONTRACT, EPISODE_PIN_CONTRACT } from '../lib/calendar-source-binding.mjs'

const sha = bytes => createHash('sha256').update(bytes).digest('hex')
export function calendarBindingFixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'calendar-binding-'))
  fs.mkdirSync(path.join(root, 'ep60'), { recursive: true })
  const raw = Buffer.from('official\n'); fs.writeFileSync(path.join(root, 'official.txt'), raw)
  const sourceRef = { path: 'official.txt', bytes: raw.length, sha256: sha(raw) }
  const viewRef = writeImmutableJson({ root, relative: 'data/calendar-source-bundles/view.json', value: {
    schema_version: 'closure-bundle/v3', profile: CALENDAR_SOURCE_PROFILE, year: 2026,
    scope: { from: '2026-01-01', to: '2026-12-31' }, source_as_of: '2026-10-24T01:58:52.525577+00:00',
    inventory: 'EXPLICIT_KNOWN_FACTS_NOT_FUTURE_COMPLETENESS', required_refs: [sourceRef], exceptions: [{ date: '2026-10-23', scope: 'FULL_DAY', issuers: ['twse', 'tpex'] }],
  } })
  const bindingRef = writeImmutableJson({ root, relative: 'ep60/calendar-binding.json', value: {
    schema_version: CALENDAR_BINDING_CONTRACT, profile: CALENDAR_SOURCE_PROFILE, view_ref: viewRef,
    range: { from: '2026-10-26', to: '2026-11-06' }, bound_at: '2026-10-24T02:00:00.000000+00:00',
  } })
  writeImmutableJson({ root, relative: 'ep60/calendar-source-pin.json', value: {
    schema_version: EPISODE_PIN_CONTRACT, episode: 'ep60', profile: CALENDAR_SOURCE_PROFILE, binding_ref: bindingRef,
  } })
  return { root, sourceRef, viewRef, bindingRef, demandRange: { from: '2026-10-30', to: '2026-11-06' }, cutoff: '2026-10-24T03:00:00.000000+00:00' }
}
