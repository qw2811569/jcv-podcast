import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import * as replay from './replay-friday-cards.mjs'

const fixture = JSON.parse(fs.readFileSync(replay.defaultFixture, 'utf8'))
const copy = () => structuredClone(fixture)

test('historical observations preserve six failed previews and Sunday blocked status', () => {
  const result = replay.replayHistory(fixture)
  assert.equal(result.preview_failed_attempts, 6)
  assert.equal(result.events.at(-1).status, 'CARDS_BLOCKED')
  assert.equal(result.latest_observed_at, '2026-10-18(Sun) 02:09:02 +0800')
  assert.equal(result.formal_completion_observed, false)
  assert.equal(result.deadline_22_completion, 'NOT_PROVEN')
  assert.equal(result.review_duration_estimated, false)
  assert.equal(result.historical_21_alert, 'NO_RECEIPT_IN_CAPTURE_BEFORE_21_COVERAGE_UNKNOWN')
})

test('complete preview remains distinct from absent formal inputs and author transaction', () => {
  const snapshot = replay.replayHistory(fixture).events.find(e => e.kind === 'preview_snapshot')
  assert.equal(snapshot.at, '2026-10-16(Fri) 19:28:35 +0800')
  assert.equal(snapshot.generated_at, '2026-10-16(Fri) 19:04:46 +0800')
  assert.equal(snapshot.formal, false)
  assert.equal(snapshot.author_transaction_present, true)
  assert(snapshot.formal_inputs_missing.includes('ep64/下週族群風向/card-data.json'))
  assert.equal(snapshot.formal_inputs_missing.includes('ep64/draft.md'), false)
  assert.equal(snapshot.formal_inputs_missing.some(p => p.includes('recording')), false)
})

test('historical Telegram timeout and recording alert are separate observations', () => {
  const notifications = replay.replayHistory(fixture).events.filter(e => e.kind === 'notification')
  const cards = notifications.find(e => e.lane === 'cards')
  assert.equal(cards.outcome, 'failed')
  assert.equal(cards.error, 'TIMEOUT')
  assert.equal(cards.failed_sends, 6)
  const deadline = notifications.find(e => e.lane === 'deadline')
  assert.equal(deadline.outcome, 'sent')
  assert.equal(deadline.semantics, 'transport_accepted_not_read')
})

test('latest alias cannot silently increase execution counts', () => {
  const input = copy()
  const index = input.events.findIndex(e => e.kind === 'execution')
  const alias = structuredClone(input.events[index])
  alias.id += '-latest-alias'
  input.events.splice(index + 1, 0, alias)
  assert.throws(() => replay.replayHistory(input), /Duplicate execution receipt/u)
})

test('wrong year, wrong weekday and impossible dates fail closed', () => {
  for (const at of ['2025-10-16(Fri) 21:00:00 +0800', '2026-10-16(Sun) 21:00:00 +0800', '2026-02-30(Mon) 21:00:00 +0800']) {
    assert.throws(() => replay.parseTimelineTime(at))
  }
  assert.equal(replay.formatTaipei('2026-10-16T13:00:00Z'), '2026-10-16(Fri) 21:00:00 +0800')
})

test('fabricated receipt time, table classification and final readiness are rejected', () => {
  const changed = copy()
  changed.events[0].at = '2026-10-16(Fri) 15:32:59 +0800'
  assert.throws(() => replay.replayHistory(changed), /mismatch/u)
  const closeout = copy()
  closeout.events.at(-1).evidence[0].value.formal = true
  assert.throws(() => replay.replayHistory(closeout), /closeout/u)
  const receipt = copy()
  receipt.events.find(e => e.kind === 'execution').evidence[0].value.record.exit_code = 0
  assert.throws(() => replay.replayHistory(receipt), /mismatch/u)
})

test('source verifier checks exact bytes, pointers and lines; rejects drift and path escape', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'friday-replay-evidence-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const bytes = '{"a/b":{"~x":false}}\n'
  fs.writeFileSync(path.join(root, 'source.json'), bytes)
  const evidence = { source: 'source.json', sha256: crypto.createHash('sha256').update(bytes).digest('hex'), pointer: '/a~1b/~0x', value: false }
  const input = { events: [{ id: 'proof', evidence: [evidence] }] }
  assert.deepEqual(replay.verifySources(input, root), { files: 1, anchors: 1, status: 'EXACT_SHA_AND_ANCHORS' })
  evidence.value = true
  assert.throws(() => replay.verifySources(input, root), /anchor mismatch/u)
  evidence.value = false
  fs.appendFileSync(path.join(root, 'source.json'), '\n')
  assert.throws(() => replay.verifySources(input, root), /SHA mismatch/u)
  evidence.source = '../source.json'
  assert.throws(() => replay.verifySources(input, root), /escapes/u)
})

test('actual coordinator/watchdog warns at 21:00, retries failure and dedupes; 22:00 stays incomplete', async () => {
  assert.equal(typeof replay.replayWatchdog, 'function')
  const result = await replay.replayWatchdog(fixture)
  assert.equal(result.scope, 'COUNTERFACTUAL_FUTURE_POLICY_WITH_CAPTURED_PENDING_INPUTS')
  assert.equal(result.original_date_policy_status, 'NOT_DUE')
  assert.equal(result.source_observed_at, '2026-10-16(Fri) 19:28:35 +0800')
  const [early, warning, retry, deduped, final, finalDeduped] = result.frames
  assert.equal(early.status, 'NOT_DUE')
  assert.equal(early.alerts.length, 0)
  assert.equal(warning.at, '2026-10-23(Fri) 21:00:00 +0800')
  assert.equal(warning.alerts[0].outcome, 'SIMULATED_FAILURE')
  assert.equal(retry.alerts[0].outcome, 'SIMULATED_TRANSPORT_ACCEPTED')
  assert.equal(retry.alerts[0].attempts, 2)
  assert.equal(deduped.alerts[0].action, 'deduped')
  assert.equal(final.at, '2026-10-23(Fri) 22:00:00 +0800')
  assert.equal(final.status, 'CARDS_INCOMPLETE')
  assert.equal(final.alerts.length, 2)
  assert.equal(final.alerts[1].checkpoint, '22:00')
  assert.equal(finalDeduped.alerts.every(a => a.action === 'deduped'), true)
  assert.equal(result.simulated_transport_attempts.length, 3)
  for (const message of result.simulated_transport_attempts) {
    assert.match(message.body, /2026-10-23\(Fri\)/u)
    assert.match(message.body, /步驟：/u)
    assert.match(message.body, /owner：/u)
    assert.match(message.body, /selection-preflight.json/u)
  }
  assert.deepEqual(result.inspected_roles.sort(), ['friday_carousel', 'weekly_event_review', 'weekly_taiwan_watch'])
  assert.equal(result.producer_calls, 0)
  assert.equal(result.model_calls, 0)
  assert.equal(result.market_calls, 0)
  assert.equal(result.network_calls, 0)
  assert.equal(result.telegram_delivered, false)
  assert.equal(result.formal_completion_observed, false)
  assert.equal(result.deadline_22_completion, 'NOT_PROVEN')
})
