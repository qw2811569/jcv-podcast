import test from 'node:test'
import assert from 'node:assert/strict'
import { verifyForwardCalendarSource } from './lib/calendar-source-binding.mjs'

test('C02-S2-forward source rejects G-null before reading any financial input', () => {
  assert.throws(() => verifyForwardCalendarSource({ root: process.cwd(), episode: 'ep68', calendarSource: { profile: 'TWSE_CALENDAR_YEAR_VIEW_KNOWN_EXCEPTIONS/v1', view_generation: null } }), /FORWARD_CALENDAR_SOURCE_INVALID/u)
})
