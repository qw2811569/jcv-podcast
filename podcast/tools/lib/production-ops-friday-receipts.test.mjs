import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { projectOpsStatus } from './production-ops-projection.mjs'
import { classifyLaneResult, tickExitCode, notifyLaneResult } from './production-notify.mjs'
import { runFridayCardsJob } from '../run-friday-cards-job.mjs'
import { runCardJob } from '../run-podcast-card-job.mjs'
import { FRIDAY_CARD_ROLES } from './friday-cards-policy.mjs'

// Private filesystem fixtures; scope workers below are explicit stubs, never
// content/review, formal production, transport or mobile acceptance evidence.
const NOW = new Date('2026-10-23T20:00:00+08:00') // 2026-10-23(Fri)
const CURRENT = 'data/friday-card-jobs/ep66/latest.json'
const OLD = 'data/card-jobs/ep66/latest.json'
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const put = (root, rel, value) => {
  fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true })
  fs.writeFileSync(path.join(root, rel), typeof value === 'string' ? value : JSON.stringify(value))
}
const row = () => ({ episode: 66, air_date: '2026-10-23', weekday: 'fri', slot_type: 'fri',
  status: 'in_production', previous_published_episode: 'ep64', exception: null })
const registry = entry => ({ schema_version: 1, active_episode: 'ep66', episodes: { ep66: entry } })
const group = role => ({ role, status: 'CARDS_VERIFIED', formal: true, verified: true })
const receipt = () => ({ schema_version: 'friday-cards-job/v1', episode: 'ep66', air_date: '2026-10-23',
  observed_at: '2026-10-23T20:00:00+08:00', status: 'CARDS_VERIFIED', formal: true,
  groups: FRIDAY_CARD_ROLES.map(group), last_attempt_at: {}, next_retry_at: null })
const legacy = () => ({ episode: 'ep66', status: 'CARDS_VERIFIED', checked_at: '2026-10-23T20:00:00+08:00' })
function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ops-friday-reader-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  put(root, 'episode-registry.json', registry(row()))
  put(root, OLD, legacy()) // A tempting old success must never mask a bad current result.
  return root
}
function snapshot(root) {
  const rows = []
  const walk = rel => {
    for (const name of fs.readdirSync(path.join(root, rel)).sort()) {
      const target = path.posix.join(rel, name), file = path.join(root, target), st = fs.lstatSync(file)
      if (st.isSymbolicLink()) rows.push([target, 'symlink', fs.readlinkSync(file)])
      else if (st.isDirectory()) { rows.push([target, 'directory']); walk(target) }
      else rows.push([target, sha(fs.readFileSync(file)), st.size, st.mode, st.mtimeMs])
    }
  }
  walk('')
  return rows
}
function project(root) {
  const before = snapshot(root)
  const view = projectOpsStatus({ podcastDir: root, episode: 'ep66', now: NOW })
  assert.deepEqual(snapshot(root), before, 'reader zero writes, including locks and directory creation')
  assert.equal(view.ready, false)
  assert.equal(view.recording_gate.state, 'NOT_EVALUATED')
  assert.equal(view.mobile_received.state, 'UNKNOWN')
  return view.cards
}
function assertDeclaration(cards, status = 'CARDS_VERIFIED') {
  assert.equal(cards.source?.path, CURRENT)
  assert.equal(cards.declared_status, status)
  assert.equal(cards.state, 'UNKNOWN')
  assert.equal(cards.freshness, 'FRESH')
  assert.equal(cards.produced_at, '2026-10-23T20:00:00+08:00')
  assert.equal(cards.reason, 'FRIDAY_SCOPE_AUTHORITY_NOT_VERIFIED')
  assert.deepEqual(cards.groups.map(g => [g.role, g.declared_status]), FRIDAY_CARD_ROLES.map(role => [role, status === 'CARDS_VERIFIED' ? 'CARDS_VERIFIED' : 'WAITING_CARD_INPUT']))
}

test('2026-10-23(Fri): real coordinator with worker stubs persists the source; projection stays read-only/unknown', async t => {
  const root = fixture(t), finished = new Set()
  put(root, 'tools/episode-types.json', fs.readFileSync(new URL('../episode-types.json', import.meta.url), 'utf8'))
  const workerStub = {
    inspect: async ({ role }) => ({ friday_scope_api: 'friday-card-scope/v1', role,
      status: finished.has(role) ? 'CARDS_VERIFIED' : 'WAITING_CARD_INPUT', formal: finished.has(role), verified: finished.has(role), missing: [] }),
    run: async ({ role }) => { finished.add(role); return { friday_scope_api: 'friday-card-scope/v1', ...group(role) } },
  }
  const result = await runFridayCardsJob({ podcastDir: root, episodeArg: 'ep66', now: NOW, worker: workerStub })
  assert.equal(result.schema_version, 'friday-cards-job/v1')
  assert.equal(result.status, 'CARDS_VERIFIED')
  assert.equal(finished.size, 3)
  assertDeclaration(project(root))
  assert.equal(project(root).source.sha256, sha(fs.readFileSync(path.join(root, CURRENT))))
  // The real coordinator result by itself lacks ordinary inventory. Do not
  // create a new notification completion authority from formal/groups.
  const event = classifyLaneResult('cards', result)
  assert.equal(event.kind, 'blocked')
  assert.match(event.next, /data\/friday-card-jobs\/ep66\/latest\.json/u)
  const ordinaryShape = classifyLaneResult('cards', inventory(result))
  assert.equal(ordinaryShape.kind, 'done', 'real coordinator plus existing ordinary inventory requirements')
  assert.match(ordinaryShape.next, /data\/friday-card-jobs\/ep66\/latest\.json/u)
})

test('2026-10-23(Fri): ordinary runCardJob check preserves the future schema and fixed receipt guidance', async t => {
  const root = fixture(t)
  put(root, 'tools/episode-types.json', fs.readFileSync(new URL('../episode-types.json', import.meta.url), 'utf8'))
  const before = snapshot(root)
  const result = await runCardJob({ podcastDir: root, workspaceRoot: root, episodeArg: 'ep66', now: NOW, check: true })
  assert.equal(result.schema_version, 'friday-cards-job/v1')
  assert.deepEqual(result.groups.map(g => g.role), FRIDAY_CARD_ROLES)
  assert.deepEqual(snapshot(root), before)
  const event = classifyLaneResult('cards', result)
  assert.notEqual(event.kind, 'done')
  assert.match(event.next, /data\/friday-card-jobs\/ep66\/latest\.json/u)
  assert.match(event.next, /data\/research-card-jobs\/ep66/u)
  for (const role of FRIDAY_CARD_ROLES.slice(1)) assert.ok(event.next.includes(`data/friday-card-scopes/ep66/${role}`))
})

for (const status of ['CARDS_VERIFIED', 'WAITING_CARD_INPUT', 'DEADLINE_MISSED', 'WORKER_BUSY', 'NOT_DUE', 'NOT_APPLICABLE']) {
  test(`2026-10-23(Fri): coordinator ${status} is a declaration, never READY`, t => {
    const root = fixture(t), value = receipt()
    value.status = status
    put(root, CURRENT, value)
    const cards = project(root)
    assert.equal(cards.source?.path, CURRENT)
    assert.equal(cards.declared_status, status)
    assert.equal(cards.state, 'UNKNOWN')
    assert.equal(cards.freshness, 'FRESH')
  })
}

for (const [label, patch] of [
  ['2026-10-16(Fri) legacy', { air_date: '2026-10-16' }],
  ['2026-10-21(Wed) Wednesday', { air_date: '2026-10-21', weekday: 'wed', slot_type: 'wed' }],
]) test(`${label}: retains legacy receipt route`, t => {
  const root = fixture(t)
  put(root, 'episode-registry.json', registry({ ...row(), ...patch }))
  put(root, CURRENT, receipt())
  fs.mkdirSync(path.join(root, 'data/card-jobs/ep66/copy-versions'))
  assert.equal(project(root).source.path, OLD)
})

for (const [label, mutate] of [
  ['bad schema', r => { r.schema_version = 2 }],
  ['wrong episode', r => { r.episodes.ep66.episode = 67 }],
  ['impossible date', r => { r.episodes.ep66.air_date = '2026-02-30' }],
  ['unknown slot', r => { r.episodes.ep66.slot_type = 'SECRET_UNKNOWN' }],
  ['weekday mismatch', r => { r.episodes.ep66.weekday = 'wed' }],
  ['unknown status', r => { r.episodes.ep66.status = 'SECRET_UNKNOWN' }],
  ['missing previous', r => { delete r.episodes.ep66.previous_published_episode }],
  ['missing active row', r => { r.active_episode = 'ep99' }],
]) test(`2026-10-23(Fri): invalid registry ${label} cannot fall back to old success`, t => {
  const root = fixture(t), value = registry(row()); mutate(value)
  put(root, 'episode-registry.json', value); put(root, CURRENT, receipt())
  const cards = project(root)
  assert.equal(cards.state, 'UNKNOWN')
  assert.equal(cards.declared_status, undefined)
  assert.notEqual(cards.source?.path, OLD)
  assert.ok(!JSON.stringify(cards).includes('SECRET_UNKNOWN'))
})

for (const [label, prepare] of [
  ['missing', () => {}],
  ['bad JSON', root => put(root, CURRENT, '{bad')],
  ['oversize', root => put(root, CURRENT, ' '.repeat(1024 * 1024 + 1))],
  ['symlink file', root => { put(root, 'target.json', receipt()); fs.mkdirSync(path.dirname(path.join(root, CURRENT)), { recursive: true }); fs.symlinkSync(path.join(root, 'target.json'), path.join(root, CURRENT)) }],
  ['symlink directory', root => { put(root, 'target/latest.json', receipt()); fs.mkdirSync(path.join(root, 'data/friday-card-jobs'), { recursive: true }); fs.symlinkSync(path.join(root, 'target'), path.join(root, 'data/friday-card-jobs/ep66')) }],
]) test(`2026-10-23(Fri): ${label} current receipt never falls back`, t => {
  const root = fixture(t); prepare(root)
  const cards = project(root)
  assert.equal(cards.state, 'UNKNOWN')
  assert.notEqual(cards.source?.path, OLD)
  assert.equal(cards.declared_status, undefined)
})

for (const [label, mutate, reason] of [
  ['schema', r => { r.schema_version = 'other/v1' }, 'SCHEMA_OR_EPISODE_MISMATCH'],
  ['episode', r => { r.episode = 'ep67' }, 'SCHEMA_OR_EPISODE_MISMATCH'],
  ['air date', r => { r.air_date = '2026-10-30' }, 'FRIDAY_RECEIPT_DATE_MISMATCH'],
  ['unknown status', r => { r.status = 'SECRET_UNKNOWN' }, 'UNRECOGNIZED_DECLARED_STATUS'],
  ['missing scope', r => { r.groups.pop() }, 'INVALID_FRIDAY_GROUPS'],
  ['duplicate scope', r => { r.groups[2] = r.groups[0] }, 'INVALID_FRIDAY_GROUPS'],
  ['extra scope', r => { r.groups.push(group('other')) }, 'INVALID_FRIDAY_GROUPS'],
  ['unknown scope status', r => { r.groups[0].status = 'SECRET_UNKNOWN' }, 'UNRECOGNIZED_GROUP_STATUS'],
  ['bad observed time', r => { r.observed_at = '2026-02-30T20:00:00+08:00' }, 'INVALID_PROVIDER_TIME'],
  ['missing observed time', r => { delete r.observed_at }, 'PRODUCER_TIME_UNAVAILABLE'],
  ['future observed time 2026-10-23(Fri)', r => { r.observed_at = '2026-10-23T20:00:01+08:00' }, 'FUTURE_PROVIDER_TIME'],
]) test(`2026-10-23(Fri): rejects receipt ${label}`, t => {
  const root = fixture(t), value = receipt(); mutate(value); put(root, CURRENT, value)
  const cards = project(root)
  assert.equal(cards.state, 'UNKNOWN'); assert.equal(cards.reason, reason)
  assert.equal(cards.source?.path, CURRENT)
  assert.ok(!JSON.stringify(cards).includes('SECRET_UNKNOWN'))
})

test('2026-10-23(Fri): observed_at TTL, not file mtime or legacy checked_at', t => {
  const root = fixture(t), value = receipt()
  value.observed_at = '2026-10-23T18:59:59+08:00'; value.checked_at = NOW.toISOString()
  put(root, CURRENT, value)
  const cards = project(root)
  assert.equal(cards.state, 'STALE'); assert.equal(cards.reason, 'EXPIRED')
  assert.equal(cards.produced_at, value.observed_at)
})

for (const marker of ['friday-copy-amendments.jsonl', 'copy-versions', 'current-generation.json']) {
  test(`2026-10-23(Fri): unverified copy/lifecycle ${marker} cannot downgrade to old success`, t => {
    const root = fixture(t); put(root, CURRENT, receipt())
    if (marker === 'copy-versions') fs.mkdirSync(path.join(root, 'data/card-jobs/ep66', marker))
    else put(root, `data/card-jobs/ep66/${marker}`, '{unknown')
    const cards = project(root)
    assert.equal(cards.state, 'UNKNOWN')
    assert.equal(cards.declared_status, undefined)
    assert.equal(cards.reason, 'COPY_LIFECYCLE_NOT_EVALUATED')
  })
}

// This is the ordinary consumer's existing inventory shape, not a new producer
// schema: runCardJob spreads the real coordinator and adds these fields.
const inventory = value => ({ ...value, slot_type: 'fri', exception: null,
  expected_roles: [...FRIDAY_CARD_ROLES], sets: FRIDAY_CARD_ROLES.map(role => ({ role,
    status: 'PRESENT_UNVERIFIED', images: 4, required_images: 4, missing: [], input_missing: [] })) })
test('2026-10-23(Fri): existing ordinary completion shape gets fixed guidance, caller paths ignored', () => {
  const result = inventory(receipt())
  result.receipt_path = '/SECRET_CALLER'; result.next_action = '/SECRET_CALLER'
  const event = classifyLaneResult('cards', result)
  assert.equal(event.kind, 'done')
  assert.match(event.next, /data\/friday-card-jobs\/ep66\/latest\.json/u)
  assert.ok(!event.next.includes('SECRET_CALLER'))
})
for (const patch of [{ schema_version: 'other/v1' }, { schema: 'other/v1' },
  { groups: [] }, { air_date: '2026-10-21' }, { slot_type: 'wed' }]) {
  test(`2026-10-23(Fri): invalid future notification shape ${JSON.stringify(patch)} cannot gain completion`, () => {
    const event = classifyLaneResult('cards', { ...inventory(receipt()), ...patch })
    assert.notEqual(event?.kind, 'done')
  })
}
test('2026-10-16(Fri): legacy notification keeps the old receipt guidance', () => {
  const value = inventory({ episode: 'ep66', status: 'CARDS_VERIFIED', air_date: '2026-10-16' })
  const event = classifyLaneResult('cards', value)
  assert.equal(event.kind, 'done')
  assert.match(event.next, /data\/card-jobs\/ep66\/latest\.json/u)
})

for (const [name, prepare] of [
  ['unknown research owner', root => put(root, 'data/research-card-jobs/ep66/owner.json', { schema_version: 'unknown' })],
  ['research receipt without owner', root => put(root, 'data/research-card-jobs/ep66/latest.json', {})],
]) test(`2026-10-23(Fri): ${name} cannot be interpreted as no copy amendment`, t => {
  const root = fixture(t); put(root, CURRENT, receipt()); prepare(root)
  assert.equal(project(root).reason, 'COPY_LIFECYCLE_NOT_EVALUATED')
})
test('2026-10-23(Fri): fixed valid research ownership permits the declaration reader', t => {
  const root = fixture(t); put(root, CURRENT, receipt())
  put(root, 'data/research-card-jobs/ep66/owner.json', { schema_version: 'research-card-owner/v1', episode: 'ep66', role: 'friday_carousel', lane: 'research-card' })
  assertDeclaration(project(root))
})
test('2026-10-23(Fri): unknown future group claims cannot complete through notification', () => {
  const value = inventory(receipt()); value.groups[0].formal = false
  assert.equal(classifyLaneResult('cards', value).kind, 'blocked')
})

// R43 review regression: the real pre-window producer returns no groups.
// Fake transport is private; a correct ignored transition never invokes it.
test('2026-10-22(Thu)/2026-10-23(Fri): real ordinary NOT_DUE stays silent and tick succeeds', async t => {
  for (const [label, iso] of [['2026-10-22(Thu)', '2026-10-22T20:00:00+08:00'], ['2026-10-23(Fri)', '2026-10-23T15:29:59+08:00']]) {
    const root = fixture(t)
    put(root, 'tools/episode-types.json', fs.readFileSync(new URL('../episode-types.json', import.meta.url), 'utf8'))
    const now = new Date(iso), before = snapshot(root)
    const result = await runCardJob({ podcastDir: root, workspaceRoot: root, episodeArg: 'ep66', now })
    assert.equal(result.schema_version, 'friday-cards-job/v1', label)
    assert.equal(result.status, 'NOT_DUE', label)
    assert.deepEqual(result.groups, [], label)
    assert.equal(classifyLaneResult('cards', result), null, label)
    assert.equal(tickExitCode({ cards: result }, {}), 0, label)
    const calls = []
    const notified = await notifyLaneResult({ podcastDir: root, lane: 'cards', result, now,
      transport: async message => { calls.push(message); return { outcome: 'sent', channel: 'private-test-fake' } }, secondaries: [] })
    assert.equal(notified.action, 'ignored', label)
    assert.equal(calls.length, 0, label)
    assert.deepEqual(snapshot(root), before, label + ': ignored transition is read-only')
  }
})

test('2026-10-23(Fri): non-notifying card transitions keep their existing null/exit-zero behavior', () => {
  for (const status of ['NOT_DUE', 'NOT_APPLICABLE', 'RUNNING', 'REVIEWING', 'WORKER_BUSY']) {
    const result = { schema_version: 'friday-cards-job/v1', episode: 'ep66', air_date: '2026-10-23', status, groups: [] }
    assert.equal(classifyLaneResult('cards', result), null, status)
    assert.equal(tickExitCode({ cards: result }, {}), 0, status)
  }
})

test('2026-10-23(Fri): ordinary producer reaches all real scope input checks and ignores an old success', async t => {
  const root = fixture(t)
  put(root, 'tools/episode-types.json', fs.readFileSync(new URL('../episode-types.json', import.meta.url), 'utf8'))
  put(root, CURRENT, receipt())
  const result = await runCardJob({ podcastDir: root, workspaceRoot: root, episodeArg: 'ep66', now: NOW, clock: () => NOW,
    runner: async () => assert.fail('unsealed research must never reach a model or subprocess') })
  assert.equal(result.status, 'WAITING_CARD_INPUT')
  assert.equal(result.formal, false)
  assert.deepEqual(result.groups.map(g => [g.role, g.status]), FRIDAY_CARD_ROLES.map(role => [role, 'CONTENT_PENDING']))
  assert.ok(result.groups.every(g => g.missing.length > 0 && g.owner === 'research-producer'))
  const stored = JSON.parse(fs.readFileSync(path.join(root, CURRENT)))
  assert.deepEqual(Object.keys(stored.last_attempt_at), FRIDAY_CARD_ROLES, 'all three real scope producer exits are reachable')
  assert.equal(stored.formal, false, 'old coordinator and legacy success cannot stand in for current scope evidence')
  assert.equal(classifyLaneResult('cards', result).kind, 'blocked')
  for (const iso of ['2026-10-23T22:00:00+08:00', '2026-10-24T10:00:00+08:00']) {
    const now = new Date(iso), before = snapshot(root)
    const overdue = await runCardJob({ podcastDir: root, workspaceRoot: root, episodeArg: 'ep66', now, clock: () => now,
      runner: async () => assert.fail('deadline must not open production') })
    assert.equal(overdue.status, 'REPAIR_REQUIRED')
    assert.equal(overdue.friday_cards_status, 'DEADLINE_MISSED')
    assert.equal(overdue.next_retry_at, null)
    assert.equal(overdue.formal, false)
    assert.deepEqual(snapshot(root), before, 'deadline and next-day source inspections write no state')
  }
})
