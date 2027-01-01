import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync, spawnSync } from 'node:child_process'
import { declareFridayReleaseRoute, readFridayReleaseRoute, appRawReceipts, sha, validateRoute } from './friday-release-route.mjs'
import { inspectRelease, runRelease, runReleaseTick } from '../run-podcast-release-job.mjs'
import { appReleaseCalendarReceipt, prepareResearchMainlineCalendar } from '../prepare-research-mainline-calendar.mjs'
import { reconcileResearchMainlineDeadline } from './research-mainline-deadline.mjs'
import { auditAppCardLedgers } from '../audit-app-card-ledgers.mjs'
import { inspectFridayReleasePreflight } from '../run-podcast-release-job.mjs'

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
  const sourceRepo = path.resolve(import.meta.dirname, '../../..')
  const calendarPath = execFileSync('git', ['ls-tree', '-r', '--name-only', 'HEAD', 'podcast'], { cwd: sourceRepo, encoding: 'utf8' })
    .split('\n').find(p => /research-mainline-trading-calendar-2026-/.test(p))
  f.put('podcast/ep70/research-mainline-trading-calendar-2026-11-06.json', execFileSync('git', ['show', `HEAD:${calendarPath}`], { cwd: sourceRepo }).toString())
  for (const now of [friday, saturday]) {
    const calls = []
    const result = runRelease({ root: f.root, now, inspectMainline: () => assert.fail('app must not wait for legacy writer'),
      runner: (_file, args) => { calls.push(args); return { status: args.includes('--dry-run') ? 0 : 3 } } })
    assert.equal(result.status, 'RELEASE_RAN'); assert.equal(result.route, route.route); assert.equal(calls.length, 2)
    assert.deepEqual(result.missing_inputs, ['ep70/editorial-intake.postclose-delta.json'])
  }
  assert.equal(inspectRelease({ root: f.root, now: new Date('2026-11-06T18:00:00Z') }).status, 'NOT_DUE')
  f.put('.podcast-local.json', { unrelatedOption: 'changed', recordingNotionWriter: 'claude-app' })
  assert.equal(readFridayReleaseRoute({ podcastDir: f.root, episode: 'ep70' }).route, 'app-owner-ruled')
  f.put('.podcast-local.json', { recordingNotionWriter: 'legacy' })
  assert.throws(() => readFridayReleaseRoute({ podcastDir: f.root, episode: 'ep70' }), /CONFIGURATION_DRIFT/)
})

test('G15: declaration is append-only, exact registry/date/config bound; late, mixed and symlink routes refuse', async t => {
  for (const mode of ['late', 'already-scanned', 'symlink', 'mixed']) await t.test(mode, st => {
    const f = fixture(st)
    if (mode === 'already-scanned') f.put('podcast/ep70/biaotai-scan.json', {})
    if (mode === 'symlink') { fs.rmdirSync(path.join(f.root, 'ep70')); fs.symlinkSync(f.repo, path.join(f.root, 'ep70')) }
    if (mode === 'mixed') { declareFridayReleaseRoute({ podcastDir: f.root, now: before }); f.registry.episodes.ep70.air_date = '2026-11-13'; f.put('podcast/episode-registry.json', f.registry) }
    // 12/4 HA 裁決：宣告時限改為播出日（台北）23:59:59 前（嚴格小於）；late 改用 23:59:59 整。
    assert.throws(() => declareFridayReleaseRoute({ podcastDir: f.root, now: mode === 'late' ? new Date('2026-11-06T15:59:59Z') : before }), /ROUTE_/)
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

test('G15: audit runs outside writer lock; calendar/audit exceptions get independent notices and never eat release', async t => {
  const order = []
  const args = { root: '/isolated', now: before, calendar: async () => { order.push('calendar'); return { status: 'NOT_DUE' } },
    lock: async (_root, fn) => { order.push('locked'); const value = await fn(); order.push('unlock'); return { value } },
    audit: async () => { order.push('audit'); return { status: 'AUDITED' } }, release: () => { order.push('release'); return { status: 'NOT_DUE' } } }
  assert.equal((await runReleaseTick(args)).status, 'NOT_DUE')
  assert.deepEqual(order, ['calendar', 'audit', 'release'])
  const notices = []
  assert.equal((await runReleaseTick({ ...args, calendar: async () => { throw Error('synthetic calendar transport failure') },
    audit: async () => { throw Error('synthetic audit failure') }, notify: async ({ lane }) => notices.push(lane),
    release: () => ({ status: 'RELEASE_RAN' }) })).status, 'RELEASE_RAN')
  assert.deepEqual(notices, ['calendar', 'cards'])
})

test('G15: only preflight statuses outside READY/NOT_DUE notify under lock before calendar, audit and release', async t => {
  for (const status of ['READY', 'NOT_DUE', 'FRIDAY_ROUTE_NOT_READY']) await t.test(status, async () => {
    const order = [], preflight = { status }
    let locked = false
    const unlocked = lane => { assert.equal(locked, false); order.push(lane) }
    const result = await runReleaseTick({ root: '/isolated', now: before,
      preflight: ({ root, now }) => {
        assert.equal(root, '/isolated'); assert.equal(now, before)
        unlocked('preflight'); return preflight
      },
      lock: async (root, work) => {
        assert.equal(root, '/isolated'); assert.equal(locked, false)
        order.push('locked'); locked = true
        try { return { value: await work() } }
        finally { locked = false; order.push('unlock') }
      },
      notify: async args => {
        assert.equal(locked, true)
        assert.deepEqual(args, { podcastDir: '/isolated', lane: 'release-preflight', result: preflight, now: before })
        order.push('notify')
      },
      calendar: async () => { unlocked('calendar'); return { status: 'NOT_DUE' } },
      audit: async () => { unlocked('audit'); return { status: 'AUDITED' } },
      release: () => { unlocked('release'); return { status: 'RELEASE_RAN' } } })
    assert.equal(result.status, 'RELEASE_RAN'); assert.equal(result.preflight, preflight)
    assert.equal(locked, false)
    assert.deepEqual(order, status === 'FRIDAY_ROUTE_NOT_READY'
      ? ['preflight', 'locked', 'notify', 'unlock', 'calendar', 'audit', 'release']
      : ['preflight', 'calendar', 'audit', 'release'])
  })
})

test('G15: only recent owner/app debts are inspected; legacy and older episodes never spawn checks', async t => {
  const f = fixture(t)
  f.registry.episodes.ep68 = { episode: 68, air_date: '2026-10-30', slot_type: 'fri', status: 'published' }; f.put('podcast/episode-registry.json', f.registry)
  f.registry.episodes.ep69 = { episode: 69, air_date: '2026-11-04', slot_type: 'wed', status: 'published' }
  f.put('podcast/episode-registry.json', f.registry)
  f.put('podcast/ep68/published-calls.json', { source: 'owner-ruled-card' })
  f.put('podcast/ep69/published-calls.json', { source: 'owner-ruled-card' })
  declareFridayReleaseRoute({ podcastDir: f.root, now: before })
  const notified = []
  const result = await auditAppCardLedgers({ podcastDir: f.root, now: friday,
    inspect: async ({ episode }) => ({ episode, status: 'RELEASE_BLOCKED', error: 'synthetic missing original' }),
    notify: async args => { notified.push(args.result.episode) } })
  assert.equal(result.model_calls, 0); assert.deepEqual(notified, ['ep69', 'ep70'])
  f.put('podcast/ep69/published-calls.json', { source: 'legacy' })
  const legacy = await auditAppCardLedgers({ podcastDir: f.root, now: friday,
    inspect: async ({ episode }) => { assert.equal(episode, 'ep70'); return { status: 'NOT_DUE' } } })
  assert.equal(legacy.results.length, 1)
})

test('G15: calendar retries reserve Thu19 and seven Friday half-hours once each; no late or Saturday catch-up', async t => {
  const f = fixture(t); let calls = 0
  const request = async () => { calls++; throw Error('synthetic unavailable official transport') }
  const times = ['2026-11-05T11:00:00Z','2026-11-05T11:05:00Z','2026-11-05T15:55:00Z']
  for (let minute = 16 * 60 + 30; minute < 20 * 60; minute += 5) {
    times.push(`2026-11-06T${String(Math.floor(minute / 60) - 8).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}:00Z`)
  }
  times.push('2026-11-06T12:00:00Z', '2026-11-06T15:55:00Z', '2026-11-06T16:10:00Z')
  for (const day of times) {
    const result = await prepareResearchMainlineCalendar({ podcastDir: f.root, now: new Date(day), write: true, request })
    assert.ok(['SOURCE_UNAVAILABLE','NOT_DUE'].includes(result.status))
  }
  assert.equal(calls, 8)
  const attempts = fs.readdirSync(path.join(f.root, 'data/research-mainline-calendar/ep70-2026-11-06'))
  assert.equal(attempts.length, 8)
  assert.ok(attempts.includes('2026-11-06-1930.json'))
  declareFridayReleaseRoute({ podcastDir: f.root, now: before })
  assert.equal(runRelease({ root: f.root, now: friday, runner: () => assert.fail('missing calendar waits, not a failed scanner') }).status, 'WAITING_CALENDAR')
})

test('G15: missing calendar warns at Friday 19:00 before release; valid calendar clears the alert', async t => {
  const f = fixture(t)
  declareFridayReleaseRoute({ podcastDir: f.root, now: before })
  const at = new Date('2026-11-06T11:00:00Z')
  assert.equal(inspectFridayReleasePreflight({ root: f.root, now: new Date('2026-11-06T10:59:00Z') }).status, 'READY')
  const notices = []
  const result = await runReleaseTick({ root: f.root, now: at,
    calendar: async () => ({ status: 'NOT_DUE' }), audit: async () => ({ status: 'AUDITED' }),
    release: () => ({ status: 'NOT_DUE' }), lock: async (_root, work) => ({ value: await work() }),
    notify: args => notices.push(args) })
  assert.equal(result.status, 'NOT_DUE')
  assert.equal(result.preflight.status, 'FRIDAY_CALENDAR_NOT_READY')
  assert.equal(notices.length, 1)
  assert.equal(notices[0].lane, 'release-preflight')
  assert.match(notices[0].result.error, /20:00/)
  const calendar = fs.readFileSync(new URL('../fixtures/research-mainline/twse-holiday-schedule-2026.json', import.meta.url))
  f.put('podcast/ep70/research-mainline-trading-calendar-2026-11-06.json', calendar.toString())
  assert.equal(inspectFridayReleasePreflight({ root: f.root, now: at }).status, 'READY')
  f.put('podcast/ep70/research-mainline-trading-calendar-2026-11-06.json', {})
  assert.equal(inspectFridayReleasePreflight({ root: f.root, now: at }).status, 'FRIDAY_CALENDAR_NOT_READY')
})

test('G15: 18:00 preflight warns on missing route or wrong active Friday; release never silently NOT_DUE', async t => {
  const f = fixture(t), early = new Date('2026-11-06T10:00:00Z')
  assert.equal(inspectFridayReleasePreflight({ root: f.root, now: new Date('2026-11-06T09:59:00Z') }).status, 'NOT_DUE')
  assert.equal(inspectFridayReleasePreflight({ root: f.root, now: early }).status, 'FRIDAY_ROUTE_NOT_READY')
  const notices = []
  await runReleaseTick({ root: f.root, now: early, calendar: async () => ({ status: 'NOT_DUE' }),
    audit: async () => ({ status: 'AUDITED' }), notify: async value => notices.push(value),
    release: () => ({ status: 'NOT_DUE' }) })
  assert.equal(notices.length, 1); assert.equal(notices[0].lane, 'release-preflight')
  assert.equal(notices[0].result.status, 'FRIDAY_ROUTE_NOT_READY')
  declareFridayReleaseRoute({ podcastDir: f.root, now: before })
  assert.equal(inspectFridayReleasePreflight({ root: f.root, now: early }).status, 'READY')
  f.registry.episodes.ep70.air_date = '2026-10-30'; f.put('podcast/episode-registry.json', f.registry)
  assert.equal(inspectFridayReleasePreflight({ root: f.root, now: early }).status, 'FRIDAY_TARGET_MISMATCH')
  assert.equal(inspectRelease({ root: f.root, now: friday }).status, 'FRIDAY_TARGET_MISMATCH')
})

test('G15: real production lock is held only by notice and is removed even when transport throws', async t => {
  const f = fixture(t), lockPath = path.join(f.root, 'data/.production-tick.lock')
  const result = await runReleaseTick({ root: f.root, now: before, calendar: async () => ({ status: 'READY' }),
    audit: async ({ notify }) => {
      assert.equal(fs.existsSync(lockPath), false)
      await notify({ podcastDir: f.root, lane: 'cards', result: { status: 'WORKER_ERROR' } })
      assert.equal(fs.existsSync(lockPath), false)
      return { status: 'AUDITED' }
    }, notify: async () => { assert.equal(fs.existsSync(lockPath), true); throw Error('synthetic notice transport failure') },
    release: () => ({ status: 'RELEASE_RAN' }) })
  assert.equal(result.status, 'RELEASE_RAN'); assert.equal(fs.existsSync(lockPath), false)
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

test('G15: real release subprocess crosses app CLI dry-run, plan, success and scanner failure', async t => {
  const f = fixture(t)
  f.registry.schema_version = 1
  Object.assign(f.registry.episodes.ep70, { weekday: 'fri', previous_published_episode: 'ep69', exception: null })
  f.put('podcast/episode-registry.json', f.registry)
  f.put('podcast/tools/episode-types.json', fs.readFileSync(path.resolve(import.meta.dirname, '../episode-types.json'), 'utf8'))
  declareFridayReleaseRoute({ podcastDir: f.root, now: before })
  const sourceRepo = path.resolve(import.meta.dirname, '../../..')
  const name = execFileSync('git', ['ls-tree', '-r', '--name-only', 'HEAD', 'podcast'], { cwd: sourceRepo, encoding: 'utf8' })
    .split('\n').find(p => /research-mainline-trading-calendar-2026-/.test(p))
  assert.ok(name)
  const raw = execFileSync('git', ['show', `HEAD:${name}`], { cwd: sourceRepo })
  await prepareResearchMainlineCalendar({ podcastDir: f.root, now: before, write: true,
    request: async () => ({ ok: true, headers: { get: () => 'application/json' }, arrayBuffer: async () => raw }) })
  // Only the raw producer is synthetic here. Both release subprocesses run the
  // actual run-slot CLI/main; the real Python main has its own transport test.
  f.put('podcast/tools/scan_biaotai.py', `import hashlib,json,pathlib,sys
r=pathlib.Path('ep70')
if pathlib.Path('scanner-fails').exists(): raise SystemExit(7)
def pin(name):
 b=(r/name).read_bytes(); return {'path':'ep70/'+name,'sha256':hashlib.sha256(b).hexdigest(),'bytes':len(b)}
route=pin('friday-release-route.json'); calendar=pin('research-mainline-trading-calendar-2026-11-06.json')
scan={'schema':'biaotai-app-raw/v1','authority':'raw_material_only','episode':70,'selection_slot_date':'2026-11-06','route_ref':route,'calendar_ref':calendar,'evidence':[{'synthetic_fixture':True}],'validation':{'official_date_gate':'PASS','dual_market_price':'PASS','dual_market_institutional':'PASS'}}
(r/'biaotai-raw-scan.json').write_text(json.dumps(scan))
(r/'biaotai-raw-scan.complete.json').write_text(json.dumps({'schema':'biaotai-app-raw-complete/v1','episode':'ep70','scan_ref':pin('biaotai-raw-scan.json'),'route_ref':route,'calendar_ref':calendar}))
`)
  const cli = path.resolve(import.meta.dirname, '../run-slot.mjs')
  const base = [cli, '--podcast-dir', f.root, '--episode', 'ep70', '--lane', 'release', '--week', '2026-11-02', '--baseline', '2026-10-30', '--end', '2026-11-06']
  for (const mode of ['--dry-run', '--plan']) {
    const child = spawnSync(process.execPath, [...base, mode], { encoding: 'utf8' })
    assert.equal(child.status, 0, child.stderr)
    assert.match(child.stdout, mode === '--plan' ? /status=PLAN/ : /status=DRY_RUN/)
    assert.doesNotMatch(child.stdout + child.stderr, /undefined|reading 'length'/)
    assert.equal(fs.existsSync(path.join(f.root, 'ep70/biaotai-raw-scan.json')), false)
  }
  const env = { ...process.env }
  env.PODCAST_PYTHON_BIN ??= execFileSync('python3', ['-c', 'import sys; print(sys.executable)'], { encoding: 'utf8' }).trim()
  const runner = (binary, args, opts) => spawnSync(binary, [cli, ...args.slice(1), '--podcast-dir', f.root], { ...opts, env })
  const good = runRelease({ root: f.root, now: friday, runner,
    inspectMainline: () => assert.fail('app cannot read legacy mainline') })
  assert.equal(good.status, 'RELEASE_RAN', JSON.stringify(good)); assert.equal(good.exit_code, 3)
  assert.match(good.output, /status=REVIEW_REQUIRED/); assert.match(good.output, /RAW_MATERIAL_READY/)
  f.put('podcast/scanner-fails', 'synthetic producer failure')
  const bad = runRelease({ root: f.root, now: saturday, runner })
  assert.equal(bad.phase, 'release'); assert.equal(bad.status, 'BLOCKED'); assert.equal(bad.exit_code, 1)
  assert.match(bad.error, /BLOCKED app-raw-scan:.*exit 7/)
  assert.doesNotMatch(bad.error, /reading 'length'/)
  const assertion = spawnSync(process.execPath, [...base, '--assert-slot', 'wed', '--dry-run'], { encoding: 'utf8' })
  assert.equal(assertion.status, 2); assert.match(assertion.stderr, /assertion 不得覆蓋 canonical registry/)
})

test('EP78 HA 12/4：宣告時限為播出日（台北）23:59:59 前，嚴格小於；只認播出日當天的真 declared_at', async t => {
  const legal = ['2026-11-06T12:00:00Z', '2026-11-06T15:59:58.999Z', '2026-11-06T12:16:00Z']  // 20:00、23:59:58.999、20:16 台北
  for (const at of legal) await t.test(`ok ${at}`, st => {
    const f = fixture(st)
    const route = declareFridayReleaseRoute({ podcastDir: f.root, now: new Date(at) })
    assert.equal(route.declared_at, new Date(at).toISOString())
    assert.deepEqual(readFridayReleaseRoute({ podcastDir: f.root, episode: 'ep70' }), route)
  })
  for (const at of ['2026-11-06T15:59:59Z', '2026-11-06T16:00:00Z', '2026-11-07T00:00:00Z']) await t.test(`late ${at}`, st => {
    const f = fixture(st)
    assert.throws(() => declareFridayReleaseRoute({ podcastDir: f.root, now: new Date(at) }), /FRIDAY_ROUTE_(BINDING_INVALID|NOT_EXACT_DAY)/)
    assert.equal(fs.existsSync(path.join(f.root, 'ep70/friday-release-route.json')), false)
  })
  await t.test('讀回：檔內 declared_at 在 23:59:59、前一天、UTC 同日晚 8 小時（台北隔日）都拒', st => {
    const f = fixture(st)
    const route = declareFridayReleaseRoute({ podcastDir: f.root, now: new Date('2026-11-06T12:00:00Z') })
    for (const bad of ['2026-11-06T15:59:59.000Z', '2026-11-05T15:59:59.999Z', '2026-11-06T23:59:00Z']) {
      assert.throws(() => validateRoute({ ...route, declared_at: bad }, { episode: 'ep70', entry: f.registry.episodes.ep70 }), /FRIDAY_ROUTE_BINDING_INVALID/)
    }
    assert.equal(validateRoute({ ...route, declared_at: '2026-11-05T16:00:00.000Z' }, { episode: 'ep70', entry: f.registry.episodes.ep70 }).declared_at, '2026-11-05T16:00:00.000Z')
  })
  await t.test('scan 後宣告仍 DECLARATION_TOO_LATE；既有 route 不重選', st => {
    const f = fixture(st)
    f.put('podcast/ep70/biaotai-scan.json', {})
    assert.throws(() => declareFridayReleaseRoute({ podcastDir: f.root, now: new Date('2026-11-06T13:00:00Z') }), /DECLARATION_TOO_LATE/)
    const g = fixture(st)
    const first = declareFridayReleaseRoute({ podcastDir: g.root, now: new Date('2026-11-06T12:30:00Z') })
    assert.deepEqual(declareFridayReleaseRoute({ podcastDir: g.root, now: new Date('2026-11-06T15:00:00Z') }), first)
  })
})

test('JP-59 依播出日分帳，歷史集的研究帳及所有集的已掃描圖卡仍禁止事後宣告', t => {
  for (const [episode, date, file] of [
    [82, '2026-12-18', 'research-mainline-shadow-issuance.json'],
    [84, '2026-12-18', 'research-mainline-shadow-settlement.json'],
    [84, '2026-12-25', 'biaotai-raw-scan.json'],
    [86, '2027-01-01', 'published-calls.json'],
  ]) {
    const f = fixture(t)
    const ep = 'ep' + episode
    f.put('podcast/episode-registry.json', { active_episode: ep,
      episodes: { [ep]: { episode, air_date: date, slot_type: 'fri' } } })
    f.put(`podcast/${ep}/${file}`, {})
    assert.throws(() => declareFridayReleaseRoute({ podcastDir: f.root, now: new Date(date) }), /DECLARATION_TOO_LATE/)
  }
})
