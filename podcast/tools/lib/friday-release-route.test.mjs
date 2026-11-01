import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { declareFridayReleaseRoute, readFridayReleaseRoute, appRawReceipts, sha } from './friday-release-route.mjs'
import { inspectRelease, runRelease, runReleaseTick } from '../run-podcast-release-job.mjs'
import { appReleaseCalendarReceipt, prepareResearchMainlineCalendar } from '../prepare-research-mainline-calendar.mjs'
import { reconcileResearchMainlineDeadline } from './research-mainline-deadline.mjs'
import { auditAppCardLedgers } from '../audit-app-card-ledgers.mjs'

export function fixture(t) {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'g15-route-')), root = path.join(repo, 'podcast')
  t.after(() => fs.rmSync(repo, { recursive: true, force: true }))
  fs.mkdirSync(path.join(root, 'ep70'), { recursive: true })
  const put = (name, value) => { const file = path.join(repo, name); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, typeof value === 'string' ? value : JSON.stringify(value)) }
  const registry = { active_episode: 'ep70', episodes: { ep70: { episode: 70, air_date: '2026-11-06', slot_type: 'fri', status: 'in_production' } } }
  put('podcast/episode-registry.json', registry)
  put('.podcast-local.json', { recordingNotionWriter: 'claude-app' })
  return { repo, root, put, registry }
}
const before = new Date('2026-11-06T08:30:00Z'), friday = new Date('2026-11-06T12:30:00Z'), saturday = new Date('2026-11-06T16:10:00Z')

test('G15: predeclared app Friday and Saturday run raw release without legacy issuance or model', t => {
  const f = fixture(t)
  assert.throws(() => inspectRelease({ root: f.root, now: friday }), /ROUTE_MISSING/)
  const route = declareFridayReleaseRoute({ podcastDir: f.root, now: before })
  assert.equal(route.route, 'app-owner-ruled')
  assert.deepEqual(declareFridayReleaseRoute({ podcastDir: f.root, now: friday }), route)
  for (const now of [friday, saturday]) {
    const calls = []
    const result = runRelease({ root: f.root, now, inspectMainline: () => assert.fail('app must not wait for legacy writer'),
      runner: (_file, args) => { calls.push(args); return { status: args.includes('--dry-run') ? 0 : 3 } } })
    assert.equal(result.status, 'RELEASE_RAN'); assert.equal(result.route, route.route); assert.equal(calls.length, 2)
  }
  assert.equal(inspectRelease({ root: f.root, now: new Date('2026-11-06T18:00:00Z') }).status, 'NOT_DUE')
  f.put('.podcast-local.json', { recordingNotionWriter: 'legacy' })
  assert.throws(() => readFridayReleaseRoute({ podcastDir: f.root, episode: 'ep70' }), /CONFIGURATION_DRIFT/)
})

test('G15: declaration is append-only, exact registry/date/config bound; late, mixed and symlink routes refuse', async t => {
  for (const mode of ['late', 'already-scanned', 'symlink', 'mixed']) await t.test(mode, st => {
    const f = fixture(st)
    if (mode === 'already-scanned') f.put('podcast/ep70/biaotai-scan.json', {})
    if (mode === 'symlink') { fs.rmdirSync(path.join(f.root, 'ep70')); fs.symlinkSync(f.repo, path.join(f.root, 'ep70')) }
    if (mode === 'mixed') { declareFridayReleaseRoute({ podcastDir: f.root, now: before }); f.registry.episodes.ep70.air_date = '2026-11-13'; f.put('podcast/episode-registry.json', f.registry) }
    assert.throws(() => declareFridayReleaseRoute({ podcastDir: f.root, now: mode === 'late' ? friday : before }), /ROUTE_/)
  })
})

test('G15: official calendar successor fetches in original legal Thursday/Friday window without legacy index; Saturday never refetches', async t => {
  const f = fixture(t)
  // Real parser / exact raw official fixture, with transport isolated only.
  let raw
  // Use a repository-pinned official original, not invented holidays.
  const { execFileSync } = await import('node:child_process')
  const refs = execFileSync('git', ['ls-tree', '-r', '--name-only', 'HEAD', 'podcast'], { cwd: path.resolve(import.meta.dirname, '../../..'), encoding: 'utf8' }).split('\n')
  const name = refs.find(p => /research-mainline-trading-calendar-2026-/.test(p))
  assert.ok(name)
  raw = execFileSync('git', ['show', `HEAD:${name}`], { cwd: path.resolve(import.meta.dirname, '../../..') })
  let requests = 0
  const request = async () => { requests++; return { ok: true, headers: { get: () => 'application/json' }, arrayBuffer: async () => raw } }
  assert.equal((await prepareResearchMainlineCalendar({ podcastDir: f.root, now: new Date('2026-11-05T11:00:00Z'), write: true, request })).status, 'WRITTEN')
  assert.equal((await prepareResearchMainlineCalendar({ podcastDir: f.root, now: before, write: true, request })).status, 'READY')
  assert.equal((await prepareResearchMainlineCalendar({ podcastDir: f.root, now: saturday, write: true, request })).status, 'NOT_DUE')
  assert.equal(requests, 1)
  assert.equal(appReleaseCalendarReceipt(f.root, 'ep70').sha256, sha(raw))
  f.put('podcast/ep70/research-mainline-trading-calendar-2026-11-06.json', {})
  assert.throws(() => appReleaseCalendarReceipt(f.root, 'ep70'))
})

test('G15: raw receipts pin route, calendar, same episode, source gates and SHA; corruption refuses', t => {
  const f = fixture(t); declareFridayReleaseRoute({ podcastDir: f.root, now: before })
  const pin = name => { const raw = fs.readFileSync(path.join(f.root, name)); return { path: name, sha256: sha(raw), bytes: raw.length } }
  f.put('podcast/ep70/research-mainline-trading-calendar-2026-11-06.json', { fixture: true })
  const scan = { schema: 'biaotai-app-raw/v1', authority: 'raw_material_only', episode: 70, selection_slot_date: '2026-11-06',
    route_ref: pin('ep70/friday-release-route.json'), calendar_ref: pin('ep70/research-mainline-trading-calendar-2026-11-06.json'),
    evidence: [{ synthetic_fixture: true }], validation: { official_date_gate: 'PASS', dual_market_price: 'PASS', dual_market_institutional: 'PASS' } }
  f.put('podcast/ep70/biaotai-raw-scan.json', scan)
  f.put('podcast/ep70/biaotai-raw-scan.complete.json', { schema: 'biaotai-app-raw-complete/v1', episode: 'ep70',
    scan_ref: pin('ep70/biaotai-raw-scan.json'), route_ref: scan.route_ref, calendar_ref: scan.calendar_ref })
  assert.equal(appRawReceipts({ podcastDir: f.root, episode: 'ep70' }).length, 4)
  for (const change of [s => s.episode = 68, s => s.route_ref.sha256 = '0'.repeat(64), s => s.validation.official_date_gate = 'FAIL', s => s.calendar_ref.bytes++, s => s.evidence.push({ corruption: true })]) {
    const bad = structuredClone(scan); change(bad); f.put('podcast/ep70/biaotai-raw-scan.json', bad)
    assert.throws(() => appRawReceipts({ podcastDir: f.root, episode: 'ep70' }), /BINDING_INVALID/)
  }
})

test('G15: mechanical audit runs before NOT_DUE, under production lock, and calendar failure blocks release', async t => {
  const order = []
  const args = { root: '/isolated', calendar: async () => { order.push('calendar'); return { status: 'NOT_DUE' } },
    lock: async (_root, fn) => { order.push('locked'); const value = await fn(); order.push('unlock'); return { value } },
    audit: async () => { order.push('audit'); return { status: 'AUDITED' } }, release: () => { order.push('release'); return { status: 'NOT_DUE' } } }
  assert.equal((await runReleaseTick(args)).status, 'NOT_DUE')
  assert.deepEqual(order, ['calendar', 'locked', 'audit', 'unlock', 'release'])
  assert.equal((await runReleaseTick({ ...args, calendar: async () => ({ status: 'SOURCE_UNAVAILABLE' }),
    notify: async () => {}, release: () => assert.fail('calendar gap blocks raw release') })).status, 'BLOCKED')
})

test('G15: current and prior card debts keep owners, notify via existing lane; audit never manufactures', async t => {
  const f = fixture(t)
  f.registry.episodes.ep68 = { episode: 68, air_date: '2026-10-30', slot_type: 'fri', status: 'published' }; f.put('podcast/episode-registry.json', f.registry)
  const notified = []
  const result = await auditAppCardLedgers({ podcastDir: f.root, now: friday,
    inspect: async ({ episode }) => ({ episode, status: 'RELEASE_BLOCKED', error: 'synthetic missing original' }),
    notify: async args => { notified.push(args.result.episode) } })
  assert.equal(result.model_calls, 0); assert.deepEqual(notified, ['ep68', 'ep70'])
})

test('G15: delegated future week never records legacy MISSED; historical unresolved cohort stays visible', async t => {
  const f = fixture(t); declareFridayReleaseRoute({ podcastDir: f.root, now: before })
  const index = { contract_version: 'research-mainline-shadow-index-v1', strategy_id: 'research-mainline-shadow-v1',
    active_policy_ref: { path: 'data/strategy-evaluation/research-mainline-shadow-policy-v2.json', version: 'research-mainline-shadow-v2', sha256: 'a'.repeat(64) },
    entries: [{ episode: 'ep68', cohort_kind: 'WEEKLY', sequence: 1, selection_date: '2026-10-30', issuance_ref: null,
      settlement_ref: { path: 'ep68/research-mainline-shadow-settlement.json', sha256: 'a'.repeat(64) } }], reviews: [] }
  f.put('podcast/data/strategy-evaluation/research-mainline-shadow-index.json', index)
  const result = await reconcileResearchMainlineDeadline({ podcastDir: f.root, now: saturday,
    record: () => assert.fail('delegation cannot be written as MISSED') })
  assert.equal(result.status, 'APP_DELEGATED')
  index.entries[0].selection_date = '2026-10-23'
  f.put('podcast/data/strategy-evaluation/research-mainline-shadow-index.json', index)
  f.registry.episodes.ep68 = { episode: 68, air_date: '2026-10-30', slot_type: 'fri', status: 'published' }
  f.put('podcast/episode-registry.json', f.registry)
  const unresolved = await reconcileResearchMainlineDeadline({ podcastDir: f.root, now: saturday,
    record: () => assert.fail('old unregistered week needs original owner') })
  assert.equal(unresolved.status, 'INPUT_BLOCKED'); assert.equal(unresolved.episode, 'ep68')
})

test('G15: app handoff plan uses declared route and never manufactures legacy selection validation issuance', async t => {
  const { buildCoworkHandoffPlan } = await import('../run-cowork-handoff.mjs')
  const f = fixture(t)
  const args = { podcastDir: f.root, registry: f.registry, episodeArg: 'ep70', phase: 'research', mode: 'prepare' }
  assert.throws(() => buildCoworkHandoffPlan(args), /ROUTE_MISSING/)
  declareFridayReleaseRoute({ podcastDir: f.root, now: before })
  const plan = buildCoworkHandoffPlan(args)
  assert.equal(plan.steps.some(step => step.tool === 'selection-validation.mjs'), false)
  assert.equal(plan.steps.some(step => step.tool === 'build-cowork-brief.mjs'), true)
})

test('G15: same route selects app raw source receipts instead of legacy brief issuance validation', async t => {
  const { resolveSelectionValidation } = await import('../build-cowork-brief.mjs')
  const f = fixture(t), contract = { slotType: 'fri', episodeArg: 'ep70', episode: 70 }
  assert.throws(() => resolveSelectionValidation(f.root, contract), /selection validation report/)
  declareFridayReleaseRoute({ podcastDir: f.root, now: before })
  assert.equal(resolveSelectionValidation(f.root, contract, () => assert.fail('app cannot run legacy issuance validator')), null)
})
