import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

import { authorContext } from './podcast-author-context.mjs'
import { writeEventRuntimeScope } from './event-runtime-scope.mjs'

const writeJson = (root, relative, value) => {
  const target = path.join(root, relative)
  fs.mkdirSync(path.dirname(target), { recursive: true })
  fs.writeFileSync(target, `${JSON.stringify(value, null, 2)}\n`)
}

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'event-runtime-context-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  writeJson(root, 'episode-registry.json', { episodes: {
    ep60: { episode: 60, air_date: '2026-10-02', slot_type: 'fri', status: 'published' },
    ep61: { episode: 61, air_date: '2026-10-07', slot_type: 'wed', status: 'in_production' },
  } })
  const event = (event_id, date) => ({ broadcast: true, checkpoint: date, date, event_id,
    linked_call_id: null, source: [{ kind: 'official', url: `https://example.test/${event_id}` }], stance: `原句 ${event_id}` })
  writeJson(root, 'ep60/event-forward-register.json', {
    schema_version: 'friday-event-forward/v1', episode: 'ep60', air_date: '2026-10-02',
    events: [event('overdue', '2026-10-06'), event('due', '2026-10-07'), event('future', '2026-10-08'), event('unknown', null)],
  })
  const receipt = writeEventRuntimeScope({ podcastRoot: root, episodeArg: 'ep61', researchCutoff: '2026-10-07', marketAsOf: '2026-10-06' })
  return { root, receipt }
}

test('author context projects the exact brief-bound event runtime semantics', t => {
  const f = fixture(t)
  writeJson(f.root, 'ep61/cowork/brief.research.json', {
    episode: 'ep61', phase: 'research', required_inputs: [{ ...f.receipt, producer_lane: 'none' }],
  })
  const context = authorContext(f.root, 'ep61', 'research')
  assert.deepEqual(context.event_runtime_scope.events.map(row => row.temporal_state),
    ['overdue_unresolved', 'due', 'future', 'unknown'])
  assert.equal(context.event_runtime_scope.events[0].stance, '原句 overdue')
  assert.equal(context.event_runtime_scope.events[0].source_register.episode, 'ep60')
  assert.equal(context.event_runtime_scope.research_cutoff, '2026-10-07')
  assert.equal(context.event_runtime_scope.market_as_of, '2026-10-06')
  assert.equal(context.event_runtime_scope.source_scope.unknown_event_coverage, false)
  assert.match(context.event_runtime_scope.coverage_disclaimer, /不代表 AI 已採用/u)
})

test('legacy unbound context stays null, while a bound source drift is rejected', t => {
  const f = fixture(t)
  writeJson(f.root, 'ep61/cowork/brief.writing.json', { episode: 'ep61', phase: 'writing', required_inputs: [] })
  assert.equal(authorContext(f.root, 'ep61', 'writing').event_runtime_scope, null)
  writeJson(f.root, 'ep61/cowork/brief.research.json', {
    episode: 'ep61', phase: 'research', required_inputs: [{ ...f.receipt, producer_lane: 'none' }],
  })
  fs.appendFileSync(path.join(f.root, f.receipt.path), ' ')
  assert.throws(() => authorContext(f.root, 'ep61', 'research'), /EVENT_SCOPE_SOURCE_DRIFT/u)
})
