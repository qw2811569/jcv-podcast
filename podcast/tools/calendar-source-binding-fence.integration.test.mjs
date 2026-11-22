import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { calendarBindingFixture } from './testlib/calendar-source-binding-fixture.mjs'
import { readCalendarSourceBinding, withFreshCalendarSourceLeaf } from './lib/calendar-source-binding.mjs'

test('same physical source bank lock is BUSY and retry performs a full fresh read', () => {
  const f = calendarBindingFixture(); const handle = readCalendarSourceBinding({ root: f.root, bindingPath: f.bindingRef.path, expectedBindingSha256: f.bindingRef.sha256, demandRange: f.demandRange, cutoff: f.cutoff })
  fs.mkdirSync(`${f.root}/data/calendar-source-bundles.lock`)
  assert.throws(() => withFreshCalendarSourceLeaf(handle, () => assert.fail('effect')), /CALENDAR_SOURCE_BUSY/)
  fs.rmdirSync(`${f.root}/data/calendar-source-bundles.lock`)
  let count = 0; withFreshCalendarSourceLeaf(handle, () => count++); assert.equal(count, 1)
})
