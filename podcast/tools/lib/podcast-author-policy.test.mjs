import assert from 'node:assert/strict'
import test from 'node:test'

import { podcastAuthorRole, podcastAuthorRoute } from './podcast-author-policy.mjs'

test('2026-10-28 起 Wed/Fri 選 native route，舊 enum 仍相容', () => {
  assert.equal(podcastAuthorRoute({ slot_type: 'wed', air_date: '2026-10-27' }), 'legacy')
  assert.equal(podcastAuthorRoute({ slot_type: 'wed', air_date: '2026-10-28' }), 'native')
  assert.equal(podcastAuthorRoute({ slot_type: 'fri', air_date: '2026-10-30' }), 'native')
  assert.equal(podcastAuthorRole({ slot_type: 'wed', air_date: '2026-10-28' }), 'claude-code')
})
