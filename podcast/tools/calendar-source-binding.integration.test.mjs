import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { prepareForwardCalendarSource } from './prepare-research-mainline-calendar.mjs'
import { CALENDAR_SOURCE_PROFILE, readEpisodeCalendarPin } from './lib/calendar-source-binding.mjs'

const sha = bytes => createHash('sha256').update(bytes).digest('hex')
function input() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'calendar-producer-')); fs.mkdirSync(`${root}/ep60`, { recursive: true })
  const source = Buffer.from('official source\n'); fs.writeFileSync(`${root}/source`, source)
  const manifest = { profile: CALENDAR_SOURCE_PROFILE, episode: 'ep60', selection_date: '2026-10-30',
    view: { schema_version: 'closure-bundle/v3', profile: CALENDAR_SOURCE_PROFILE, year: 2026, scope: { from: '2026-01-01', to: '2026-12-31' }, source_as_of: '2026-10-24T01:58:52.525577+00:00', inventory: 'EXPLICIT_KNOWN_FACTS_NOT_FUTURE_COMPLETENESS', required_refs: [{ path: 'source', bytes: source.length, sha256: sha(source) }], exceptions: [{ date: '2026-10-23', scope: 'FULL_DAY', issuers: ['twse', 'tpex'] }] },
    range: { from: '2026-10-26', to: '2026-11-06' }, demand_range: { from: '2026-10-30', to: '2026-11-06' }, bound_at: '2026-10-24T02:00:00.000000+00:00', cutoff: '2026-10-24T03:00:00.000000+00:00', binding_path: 'ep60/calendar-binding.json' }
  const bytes = Buffer.from(JSON.stringify(manifest)); fs.writeFileSync(`${root}/manifest.json`, bytes)
  return { root, manifest, hash: sha(bytes) }
}
test('normal producer creates G then B then fixed episode pin and reruns idempotently', () => {
  const f = input(); const args = { root: f.root, episode: 'ep60', selectionDate: '2026-10-30', manifestPath: 'manifest.json', expectedManifestSha256: f.hash, write: true }
  const result = prepareForwardCalendarSource(args); assert.equal(result.status, 'WRITTEN')
  const handle = readEpisodeCalendarPin({ root: f.root, episode: 'ep60', required: true, demandRange: f.manifest.demand_range, cutoff: f.manifest.cutoff })
  assert.equal(handle.view_generation, result.view_ref.sha256)
  assert.equal(prepareForwardCalendarSource(args).binding_ref.sha256, result.binding_ref.sha256)
})

test('foreign ref drift stops the next producer effect', () => {
  const f = input(); fs.writeFileSync(`${f.root}/source`, 'foreign source\n')
  assert.throws(() => prepareForwardCalendarSource({ root: f.root, episode: 'ep60', selectionDate: '2026-10-30', manifestPath: 'manifest.json', expectedManifestSha256: f.hash, write: true }), /CALENDAR_REF_DRIFT/)
  assert.equal(fs.existsSync(`${f.root}/ep60/calendar-binding.json`), false)
})
