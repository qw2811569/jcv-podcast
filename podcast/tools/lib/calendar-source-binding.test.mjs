import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { calendarBindingFixture } from '../testlib/calendar-source-binding-fixture.mjs'
import { readCalendarSourceBinding, readEpisodeCalendarPin, refreshCalendarSourceBinding, isVerifiedCalendarSourceBinding, withFreshCalendarSourceLeaf } from './calendar-source-binding.mjs'

test('binding verifies exact descriptor, private brand, refresh, pin and synchronous leaf', () => {
  const f = calendarBindingFixture()
  const args = { root: f.root, bindingPath: f.bindingRef.path, expectedBindingSha256: f.bindingRef.sha256, demandRange: f.demandRange, cutoff: f.cutoff }
  const handle = readCalendarSourceBinding(args)
  assert.equal(isVerifiedCalendarSourceBinding(handle), true)
  assert.equal(isVerifiedCalendarSourceBinding({ ...handle }), false)
  assert.equal(refreshCalendarSourceBinding(handle).view_generation, f.viewRef.sha256)
  assert.equal(readEpisodeCalendarPin({ root: f.root, episode: 'ep60', required: true, demandRange: f.demandRange, cutoff: f.cutoff }).binding_ref.bytes, f.bindingRef.bytes)
  let effects = 0; withFreshCalendarSourceLeaf(handle, fresh => { assert.equal(isVerifiedCalendarSourceBinding(fresh), true); effects++ })
  assert.equal(effects, 1)
  fs.writeFileSync(`${f.root}/${f.sourceRef.path}`, 'foreign\n')
  assert.throws(() => withFreshCalendarSourceLeaf(handle, () => effects++), /CALENDAR_REF_DRIFT/)
  assert.equal(effects, 1)
})

test('optional means only an absent pin; malformed and wrong triples remain critical', () => {
  const f = calendarBindingFixture()
  assert.equal(readEpisodeCalendarPin({ root: f.root, episode: 'ep61', required: false, demandRange: f.demandRange, cutoff: f.cutoff }), null)
  assert.throws(() => readEpisodeCalendarPin({ root: f.root, episode: 'ep61', required: true, demandRange: f.demandRange, cutoff: f.cutoff }), /CALENDAR_PIN_REQUIRED/)
  fs.writeFileSync(`${f.root}/ep60/calendar-source-pin.json`, '{}')
  assert.throws(() => readEpisodeCalendarPin({ root: f.root, episode: 'ep60', required: false, demandRange: f.demandRange, cutoff: f.cutoff }), /CALENDAR_PIN_INVALID/)
})
