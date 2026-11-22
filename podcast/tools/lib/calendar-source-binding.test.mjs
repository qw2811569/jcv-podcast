import test from 'node:test'
import assert from 'node:assert/strict'
import { canonicalCalendarJson, compareCalendarInstants, YEAR_VIEW_PROFILE } from './calendar-source-binding.mjs'

test('C02-S2-canonical calendar objects hash independent of insertion order', () => {
  assert.deepEqual(canonicalCalendarJson({ z: 1, a: { d: 2, c: 3 } }), canonicalCalendarJson({ a: { c: 3, d: 2 }, z: 1 }))
  assert.equal(YEAR_VIEW_PROFILE, 'TWSE_CALENDAR_YEAR_VIEW_KNOWN_EXCEPTIONS/v1')
})

test('C02-S2-microsecond availability is not rounded down to milliseconds', () => {
  assert.equal(compareCalendarInstants('2026-10-24T01:55:00.844666+00:00', '2026-10-24T01:55:00.844667+00:00'), -1)
  assert.equal(compareCalendarInstants('2026-10-24T01:55:00.844668+00:00', '2026-10-24T01:55:00.844667+00:00'), 1)
})
