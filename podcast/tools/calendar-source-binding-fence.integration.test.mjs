import test from 'node:test'
import assert from 'node:assert/strict'
import { withFreshCalendarBinding } from './lib/calendar-source-binding.mjs'

test('C02-S2-unbranded binding reaches no protected effect', () => {
  let effects = 0
  assert.throws(() => withFreshCalendarBinding({}, () => { effects += 1 }), /NOT_VERIFIED/u)
  assert.equal(effects, 0)
})
