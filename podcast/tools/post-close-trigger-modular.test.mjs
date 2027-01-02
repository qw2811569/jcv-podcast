import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn, spawnSync } from 'node:child_process'
import test from 'node:test'

import { POSTCLOSE_RESULT_FILE_ENV, recordPostcloseStepResult, readPostcloseStepResult } from './lib/postclose-step-result.mjs'
import { classifyStepFailure, extractStepSource } from './lib/post-close/retry-collect.mjs'
import { computeWeekWindow, createContext, isValidIsoDate, logStamp, utcIsoNow, utcIsoSeconds, PostCloseExit } from './lib/post-close/runtime.mjs'
import { wedRecordingFallbackOk } from './lib/post-close/wednesday-raw.mjs'
import { evaluateFridayPostcloseWindow } from './lib/post-close/friday-intake.mjs'
import { blockRun, emitAlert, writePrecloseReceipt, writeWitness } from './lib/post-close/witness-alert.mjs'

test('structured step-result file records, merges, and drives retry classification without log markers', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'postclose-step-res-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const filePath = path.join(dir, 'result.json')
  const env = { [POSTCLOSE_RESULT_FILE_ENV]: filePath }

  assert.equal(recordPostcloseStepResult({ failures: [{ emitter: 'MARKET_PACK_FAILURE', code: 'TPEX_NOT_PUBLISHED', date: '2026-12-23' }] }, env), true)
  assert.equal(recordPostcloseStepResult({ sources: ['MARKET'] }, env), true)
  const parsed = readPostcloseStepResult(filePath)
  assert.equal(parsed.schema, 'postclose-step-result/v1')
  assert.equal(parsed.failures.length, 1)
  assert.deepEqual(parsed.sources, ['MARKET'])

  // Missing or corrupt step result returns missingResult: true and never falls back to text.
  assert.deepEqual(
    classifyStepFailure({
      phase: 'editorial-intake-postclose-collect',
      rc: 1,
      today: '2026-12-23',
      stepResult: null,
    }),
    { kind: 'COLLECT_FAILED_EXIT_1', retry: false, missingResult: true },
  )

  // Step result drives classification directly.
  const classified = classifyStepFailure({
    phase: 'editorial-intake-postclose-collect',
    rc: 1,
    today: '2026-12-23',
    stepResult: parsed,
  })
  assert.deepEqual(classified, { kind: 'TPEX_NOT_PUBLISHED', retry: true, missingResult: false })

  // Sector-board rejects TPEX_NOT_PUBLISHED retry.
  assert.deepEqual(
    classifyStepFailure({
      phase: 'sector-board-collect',
      rc: 1,
      today: '2026-12-23',
      stepResult: parsed,
    }),
    { kind: 'COLLECT_FAILED_EXIT_1', retry: false, missingResult: false },
  )

  // Multiple distinct failures fail closed without retry.
  recordPostcloseStepResult({ failures: [{ emitter: 'POSTCLOSE_FAILURE', code: 'TIMEOUT' }] }, env)
  assert.deepEqual(
    classifyStepFailure({
      phase: 'market-pack-collect',
      rc: 1,
      today: '2026-12-23',
      stepResult: readPostcloseStepResult(filePath),
    }),
    { kind: 'COLLECT_FAILED_EXIT_1', retry: false, missingResult: false },
  )

  assert.equal(extractStepSource({ stepResult: { sources: ['MOPS'] } }), 'MOPS')
  assert.equal(extractStepSource({ stepResult: null }), '')
})

test('pure JS date/timestamp/window helpers match legacy Python/macOS contracts', () => {
  assert.equal(utcIsoNow(new Date('2026-12-18T10:00:05.000Z')), '2026-12-18T10:00:05Z')
  assert.equal(utcIsoNow(new Date('2026-12-18T10:00:05.250Z')), '2026-12-18T10:00:05.250000Z')
  assert.equal(utcIsoSeconds(new Date('2026-12-18T10:00:05.250Z')), '2026-12-18T10:00:05Z')
  assert.equal(logStamp(new Date('2026-12-18T10:00:05Z'), { TZ: 'Asia/Taipei', LANG: 'zh_TW.UTF-8' }), '2026-12-18(五) 18:00:05 CST')
  assert.equal(logStamp(new Date('2026-12-18T10:00:05Z'), { TZ: 'Asia/Taipei', LANG: 'C' }), '2026-12-18(Fri) 18:00:05 CST')
  assert.deepEqual(computeWeekWindow('2026-12-23'), { monday: '2026-12-21', lastFriday: '2026-12-18' })
  assert.deepEqual(computeWeekWindow('2026-12-25'), { monday: '2026-12-21', lastFriday: '2026-12-18' })
  assert.equal(isValidIsoDate('2026-12-23'), true)
  assert.equal(isValidIsoDate('2026-02-30'), false)
  assert.equal(isValidIsoDate('20260908'), false)
  assert.equal(isValidIsoDate(''), false)
})

test('live utcIsoNow, witness updated_at, and preclose checked_at emit 6-digit microseconds; REPLAY_EPOCH whole seconds omit fraction', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'postclose-micros-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))

  const samples = Array.from({ length: 5 }, () => utcIsoNow())
  for (const s of samples) {
    assert.match(s, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{6})?Z$/u)
    assert.doesNotMatch(s, /\.\d{1,5}Z$/u)
  }
  assert.equal(samples.some((s) => /\.\d{6}Z$/u.test(s)), true)

  const ctx = createContext({
    podcastDir: dir,
    targetNodeBin: process.execPath,
    env: {},
    now: new Date('2026-12-31T18:18:33.808Z'),
    pid: 12345,
  })
  assert.equal(ctx.startedAt, '2026-12-31T18:18:33Z')
  ctx.activeEpisode = 'ep86'
  ctx.today = '2026-12-31'

  writeWitness(ctx, { status: 'SKIPPED', phase: 'calendar', exitCode: 0, message: '週末，不跑 producer', alert: true })
  for (const receiptPath of [ctx.latestReceipt, ctx.runReceipt, path.join(ctx.alertsDir, `${ctx.runId}.json`)]) {
    const receipt = JSON.parse(fs.readFileSync(receiptPath, 'utf8'))
    assert.equal(receipt.started_at, '2026-12-31T18:18:33Z')
    assert.match(receipt.updated_at, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/u)
    assert.doesNotMatch(receipt.updated_at, /\.\d{3}Z$/u)
  }

  writePrecloseReceipt(ctx, { collectRc: 0, checkRc: 0, disposition: 'ran' })
  const preclose = JSON.parse(fs.readFileSync(path.join(ctx.logDir, 'preclose-latest.json'), 'utf8'))
  assert.match(preclose.checked_at, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/u)
  assert.doesNotMatch(preclose.checked_at, /\.\d{3}Z$/u)

  const RealDate = globalThis.Date
  const prevReplayEpoch = process.env.REPLAY_EPOCH
  const fixedMs = Date.parse('2026-12-25T09:00:05.000Z')
  process.env.REPLAY_EPOCH = String(fixedMs / 1000)
  globalThis.Date = class extends RealDate {
    constructor(...args) { super(...(args.length ? args : [fixedMs])) }
    static now() { return fixedMs }
  }
  try {
    assert.equal(utcIsoNow(), '2026-12-25T09:00:05Z')
  } finally {
    globalThis.Date = RealDate
    if (prevReplayEpoch === undefined) delete process.env.REPLAY_EPOCH
    else process.env.REPLAY_EPOCH = prevReplayEpoch
  }
})

test('independent Wednesday raw verification runs in isolated subcontext without leaking mutations', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'postclose-subctx-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const logDir = path.join(dir, '.tmp', 'post-close')
  fs.mkdirSync(path.join(logDir, 'runs'), { recursive: true })
  fs.mkdirSync(path.join(logDir, 'alerts'), { recursive: true })
  const ctx = {
    podcastDir: dir,
    logDir,
    runsDir: path.join(logDir, 'runs'),
    alertsDir: path.join(logDir, 'alerts'),
    runId: 'test-subctx',
    startedAt: '2026-12-23T07:01:00Z',
    logPath: path.join(logDir, '2026-12-23.log'),
    runReceipt: path.join(logDir, 'runs', 'test-subctx.json'),
    latestReceipt: path.join(logDir, 'latest.json'),
    targetNodeBin: process.execPath,
    nodeVersion: process.version,
    recordingRc: -1,
    releaseRc: -1,
    evaluationRc: -1,
    env: { PODCAST_DISABLE_DESKTOP_ALERT: '1', PODCAST_DISABLE_TELEGRAM_ALERT: '1' },
    activeEpisode: 'ep83',
    dow: 3,
    today: '2026-12-23',
    collectKind: 'TIMEOUT',
    lastStepSource: 'MOPS',
    missingBody: '',
    independentRaw: false,
    recordingFallback: false,
  }
  await assert.rejects(
    () => blockRun(ctx, 'editorial-intake-postclose-collect', 1, 'main collect failed', {
      onIndependentWedMarketSector: async (subCtx) => {
        subCtx.collectKind = 'MUTATED_BY_SUB'
        subCtx.recordingFallback = true
        subCtx.missingBody = 'SUB_MISSING_BODY'
        throw new PostCloseExit(7)
      },
      onIndependentWedScorecard: async (subCtx) => {
        assert.equal(subCtx.independentRaw, true)
        assert.equal(subCtx.recordingFallback, false)
        return 0
      },
    }),
    (err) => err instanceof PostCloseExit && err.exitCode === 1,
  )
  assert.equal(ctx.collectKind, 'TIMEOUT')
  assert.equal(ctx.recordingFallback, false)
  const witness = JSON.parse(fs.readFileSync(ctx.latestReceipt, 'utf8'))
  assert.match(witness.message, /行情與族群獨立驗收 exit=7/u)
  assert.match(witness.message, /對帳單獨立驗收 exit=0/u)
  assert.doesNotMatch(witness.message, /SUB_MISSING_BODY/u)
})

test('pure JS wedRecordingFallbackOk and Friday postclose window validators enforce strict rules', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'postclose-validators-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const packPath = path.join(dir, 'recording-market-pack.json')
  fs.writeFileSync(packPath, JSON.stringify({
    as_of: '2026-12-23',
    extensions: { recording_freshness: { price_as_of: '2026-12-23', institutional_as_of: '2026-12-22', is_fallback: true } },
  }))
  assert.equal(wedRecordingFallbackOk(packPath, '2026-12-23').ok, true)
  fs.writeFileSync(packPath, JSON.stringify({
    as_of: '2026-12-23',
    extensions: { recording_freshness: { price_as_of: '2026-12-23', institutional_as_of: '2026-02-30', is_fallback: true } },
  }))
  assert.equal(wedRecordingFallbackOk(packPath, '2026-12-23').ok, false)

  fs.writeFileSync(path.join(dir, 'episode-registry.json'), JSON.stringify({
    active_episode: 'ep84',
    episodes: { ep84: { episode: 84, air_date: '2026-12-25', slot_type: 'fri' } },
  }))
  const closed = evaluateFridayPostcloseWindow({ podcastDir: dir, env: { PODCAST_TEST_NOW: '2026-12-25T10:00:00+08:00' } }, '2026-12-24')
  assert.equal(closed.rc, 0)
  assert.match(closed.output, /not_before=2026-12-25T00:00:00\+08:00/u)
  const deferred = evaluateFridayPostcloseWindow({ podcastDir: dir, env: { PODCAST_TEST_NOW: '2026-12-25T15:29:59+08:00' } }, '')
  assert.equal(deferred.rc, 3)
  assert.match(deferred.output, /reason=friday_floor_15:30/u)
  const naive = evaluateFridayPostcloseWindow({ podcastDir: dir, env: { PODCAST_TEST_NOW: '2026-12-25T16:00:00' } }, '')
  assert.equal(naive.rc, 2)
  assert.match(naive.output, /now 必須含時區/u)
})

test('pure shell guard: Node missing writes BLOCKED witness and self-alert with no Node/Python in PATH', (t) => {
  const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'postclose-shell-missing-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const tools = path.join(root, 'tools')
  fs.mkdirSync(tools, { recursive: true })
  fs.copyFileSync(path.join(import.meta.dirname, 'post-close-trigger.sh'), path.join(tools, 'post-close-trigger.sh'))
  const osascript = path.join(root, 'fake-osascript.sh')
  fs.writeFileSync(osascript, '#!/bin/bash\nprintf "%s\\n" "$*" >> desktop-alerts\n', { mode: 0o755 })
  const missingNode = path.join(root, 'no-such-node')

  const res = spawnSync('/bin/bash', [path.join(tools, 'post-close-trigger.sh'), missingNode], {
    cwd: root,
    encoding: 'utf8',
    env: {
      PATH: '/usr/bin:/bin',
      HOME: root,
      PODCAST_DISABLE_DESKTOP_ALERT: '0',
      PODCAST_OSASCRIPT_BIN: osascript,
    },
  })
  assert.equal(res.status, 127, `${res.stdout}${res.stderr}`)
  const latest = JSON.parse(fs.readFileSync(path.join(root, '.tmp/post-close/latest.json'), 'utf8'))
  assert.equal(latest.schema_version, 'post-close-operational-witness/v1')
  assert.equal(latest.status, 'BLOCKED')
  assert.equal(latest.phase, 'node-runtime')
  assert.equal(latest.exit_code, 127)
  assert.equal(latest.node_path, missingNode)
  assert.equal(latest.node_version, 'unavailable')
  assert.match(latest.message, /NODE_RUNTIME_MISSING/u)
  const runReceipt = JSON.parse(fs.readFileSync(path.join(root, '.tmp/post-close/runs', `${latest.run_id}.json`), 'utf8'))
  const alertReceipt = JSON.parse(fs.readFileSync(path.join(root, '.tmp/post-close/alerts', `${latest.run_id}.json`), 'utf8'))
  assert.deepEqual(runReceipt, latest)
  assert.deepEqual(alertReceipt, latest)
  const log = fs.readFileSync(latest.log_path, 'utf8')
  assert.match(log, /ALERT NODE_RUNTIME_MISSING/u)
  assert.equal(fs.readFileSync(path.join(root, 'desktop-alerts'), 'utf8').trim().split('\n').length, 1)
})

test('pure shell guard: Node too old writes BLOCKED witness and self-alert without running JS', (t) => {
  const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'postclose-shell-oldnode-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const tools = path.join(root, 'tools')
  fs.mkdirSync(tools, { recursive: true })
  fs.copyFileSync(path.join(import.meta.dirname, 'post-close-trigger.sh'), path.join(tools, 'post-close-trigger.sh'))
  const osascript = path.join(root, 'fake-osascript.sh')
  fs.writeFileSync(osascript, '#!/bin/bash\nprintf "%s\\n" "$*" >> desktop-alerts\n', { mode: 0o755 })
  const oldNode = path.join(root, 'old-node')
  fs.writeFileSync(oldNode, '#!/bin/bash\nif [ "$1" = "--version" ]; then echo v15.7.0; exit 0; fi\ntouch invoked\nexit 0\n', { mode: 0o755 })

  const res = spawnSync('/bin/bash', [path.join(tools, 'post-close-trigger.sh'), oldNode], {
    cwd: root,
    encoding: 'utf8',
    env: {
      PATH: '/usr/bin:/bin',
      HOME: root,
      PODCAST_DISABLE_DESKTOP_ALERT: '0',
      PODCAST_OSASCRIPT_BIN: osascript,
    },
  })
  assert.equal(res.status, 2, `${res.stdout}${res.stderr}`)
  assert.equal(fs.existsSync(path.join(root, 'invoked')), false)
  const latest = JSON.parse(fs.readFileSync(path.join(root, '.tmp/post-close/latest.json'), 'utf8'))
  assert.equal(latest.schema_version, 'post-close-operational-witness/v1')
  assert.equal(latest.status, 'BLOCKED')
  assert.equal(latest.phase, 'node-runtime')
  assert.equal(latest.exit_code, 2)
  assert.equal(latest.node_path, oldNode)
  assert.equal(latest.node_version, 'v15.7.0')
  assert.match(latest.message, /NODE_RUNTIME_INVALID.*Node >=22/u)
  const runReceipt = JSON.parse(fs.readFileSync(path.join(root, '.tmp/post-close/runs', `${latest.run_id}.json`), 'utf8'))
  const alertReceipt = JSON.parse(fs.readFileSync(path.join(root, '.tmp/post-close/alerts', `${latest.run_id}.json`), 'utf8'))
  assert.deepEqual(runReceipt, latest)
  assert.deepEqual(alertReceipt, latest)
  const log = fs.readFileSync(latest.log_path, 'utf8')
  assert.match(log, /ALERT NODE_RUNTIME_INVALID/u)
  assert.equal(fs.readFileSync(path.join(root, 'desktop-alerts'), 'utf8').trim().split('\n').length, 1)
})

test('non-trading weekend and SIGKILL mid-run recovery via thin shell wrapper', async (t) => {
  const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'postclose-faults-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const tools = path.join(root, 'tools')
  fs.mkdirSync(path.join(tools, 'lib'), { recursive: true })
  fs.copyFileSync(path.join(import.meta.dirname, 'post-close-trigger.sh'), path.join(tools, 'post-close-trigger.sh'))
  fs.copyFileSync(path.join(import.meta.dirname, 'post-close-trigger.mjs'), path.join(tools, 'post-close-trigger.mjs'))
  fs.copyFileSync(path.join(import.meta.dirname, 'lib', 'postclose-step-result.mjs'), path.join(tools, 'lib', 'postclose-step-result.mjs'))
  fs.copyFileSync(path.join(import.meta.dirname, 'lib', 'cowork-handoff-receipt-store.mjs'), path.join(tools, 'lib', 'cowork-handoff-receipt-store.mjs'))
  fs.copyFileSync(path.join(import.meta.dirname, 'lib', 'calendar-date.mjs'), path.join(tools, 'lib', 'calendar-date.mjs'))
  fs.copyFileSync(path.join(import.meta.dirname, 'lib', 'episode-artifacts.mjs'), path.join(tools, 'lib', 'episode-artifacts.mjs'))
  fs.copyFileSync(path.join(import.meta.dirname, 'lib', 'sha256.mjs'), path.join(tools, 'lib', 'sha256.mjs'))
  fs.copyFileSync(path.join(import.meta.dirname, 'lib', 'runtime-flock.mjs'), path.join(tools, 'lib', 'runtime-flock.mjs'))
  fs.copyFileSync(path.join(import.meta.dirname, 'lib', 'market-closure.mjs'), path.join(tools, 'lib', 'market-closure.mjs'))
  fs.copyFileSync(path.join(import.meta.dirname, 'lib', 'scorecard-window.mjs'), path.join(tools, 'lib', 'scorecard-window.mjs'))
  fs.copyFileSync(path.join(import.meta.dirname, 'lib', 'emergency-closures.mjs'), path.join(tools, 'lib', 'emergency-closures.mjs'))
  fs.copyFileSync(path.join(import.meta.dirname, 'lib', 'emergency-closures.json'), path.join(tools, 'lib', 'emergency-closures.json'))
  fs.cpSync(path.join(import.meta.dirname, 'lib', 'post-close'), path.join(tools, 'lib', 'post-close'), { recursive: true })
  for (const file of ['pinned-python.mjs', 'pinned-python.json']) {
    fs.copyFileSync(path.join(import.meta.dirname, 'lib', file), path.join(tools, 'lib', file))
  }

  // Weekend non-trading day exits 0 with SKIPPED witness
  const weekend = spawnSync('/bin/bash', [path.join(tools, 'post-close-trigger.sh'), process.execPath], {
    cwd: root,
    encoding: 'utf8',
    env: { ...process.env, PODCAST_TEST_DOW: '6', PODCAST_DISABLE_DESKTOP_ALERT: '1', PODCAST_DISABLE_TELEGRAM_ALERT: '1' },
  })
  assert.equal(weekend.status, 0, weekend.stderr)
  const witness = JSON.parse(fs.readFileSync(path.join(root, '.tmp/post-close/latest.json'), 'utf8'))
  assert.equal(witness.status, 'SKIPPED')
  assert.match(witness.updated_at, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{6})?Z$/u)
  assert.doesNotMatch(witness.updated_at, /\.\d{3}Z$/u)

  // Mid-run SIGKILL releases OS lock so subsequent run succeeds
  fs.writeFileSync(path.join(root, 'episode-registry.json'), JSON.stringify({
    active_episode: 'ep53',
    episodes: { ep53: { episode: 53, air_date: '2026-09-09', slot_type: 'wed', status: 'in_production' } },
  }))
  fs.mkdirSync(path.join(root, 'ep53'), { recursive: true })
  fs.writeFileSync(path.join(root, 'ep53/editorial-intake.preclose.json'), '{}\n')
  const fakeNode = path.join(root, 'hang-node.sh')
  fs.writeFileSync(fakeNode, `#!/bin/bash
if [ "$1" = "--version" ]; then echo v24.13.1; exit 0; fi
if [[ "$1" == *resolve-market-baseline.mjs ]]; then echo "$2"; exit 0; fi
if [[ "$1" == *check-post-close-witness.mjs ]]; then exit 1; fi
if [[ "$1" == *collect-editorial-intake.mjs ]]; then touch "${root}/started"; sleep 30; fi
exit 0
`, { mode: 0o755 })
  const child = spawn('/bin/bash', [path.join(tools, 'post-close-trigger.sh'), fakeNode], {
    cwd: root,
    detached: true,
    env: { ...process.env, PODCAST_TEST_DOW: '3', PODCAST_TEST_TODAY: '2026-09-09', PODCAST_TEST_NOW: '2026-09-09T15:01:00+08:00', PODCAST_DISABLE_DESKTOP_ALERT: '1', PODCAST_DISABLE_TELEGRAM_ALERT: '1' },
  })
  t.after(() => { try { process.kill(-child.pid, 'SIGKILL') } catch {} })
  const startedDeadline = Date.now() + 5000
  while (!fs.existsSync(path.join(root, 'started')) && Date.now() < startedDeadline) {
    await new Promise((r) => setTimeout(r, 20))
  }
  assert.equal(fs.existsSync(path.join(root, 'started')), true)
  process.kill(-child.pid, 'SIGKILL')
  await new Promise((resolve) => child.once('close', resolve))

  // Next run after SIGKILL must NOT report POST_CLOSE_BUSY
  const after = spawnSync('/bin/bash', [path.join(tools, 'post-close-trigger.sh'), process.execPath], {
    cwd: root,
    encoding: 'utf8',
    env: { ...process.env, PODCAST_TEST_DOW: '7', PODCAST_DISABLE_DESKTOP_ALERT: '1', PODCAST_DISABLE_TELEGRAM_ALERT: '1' },
  })
  assert.equal(after.status, 0, after.stderr)
  assert.doesNotMatch(after.stderr, /POST_CLOSE_BUSY/u)
})

test('missing or corrupt step-result file never falls back to text scraping, logs POSTCLOSE_RESULT_MISSING, and write failure emits stderr', (t) => {
  const setup = (suffix, { episode = 54, airDate = '2026-12-04', slot = 'fri', dow = '5', now = '2026-12-04T15:30:00+08:00', fakeBody }) => {
    const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), `postclose-nores-${suffix}-`))
    t.after(() => fs.rmSync(root, { recursive: true, force: true }))
    const tools = path.join(root, 'tools')
    fs.mkdirSync(path.join(tools, 'lib'), { recursive: true })
    fs.copyFileSync(path.join(import.meta.dirname, 'post-close-trigger.sh'), path.join(tools, 'post-close-trigger.sh'))
    fs.copyFileSync(path.join(import.meta.dirname, 'post-close-trigger.mjs'), path.join(tools, 'post-close-trigger.mjs'))
    fs.copyFileSync(path.join(import.meta.dirname, 'lib', 'postclose-step-result.mjs'), path.join(tools, 'lib', 'postclose-step-result.mjs'))
    fs.copyFileSync(path.join(import.meta.dirname, 'lib', 'cowork-handoff-receipt-store.mjs'), path.join(tools, 'lib', 'cowork-handoff-receipt-store.mjs'))
    fs.copyFileSync(path.join(import.meta.dirname, 'lib', 'calendar-date.mjs'), path.join(tools, 'lib', 'calendar-date.mjs'))
    fs.copyFileSync(path.join(import.meta.dirname, 'lib', 'sha256.mjs'), path.join(tools, 'lib', 'sha256.mjs'))
    fs.copyFileSync(path.join(import.meta.dirname, 'lib', 'runtime-flock.mjs'), path.join(tools, 'lib', 'runtime-flock.mjs'))
    fs.cpSync(path.join(import.meta.dirname, 'lib', 'post-close'), path.join(tools, 'lib', 'post-close'), { recursive: true })
    for (const file of ['pinned-python.mjs', 'pinned-python.json']) {
      fs.copyFileSync(path.join(import.meta.dirname, 'lib', file), path.join(tools, 'lib', file))
    }
    fs.copyFileSync(path.join(import.meta.dirname, 'resolve-market-baseline.mjs'), path.join(tools, 'resolve-market-baseline.mjs'))
    fs.copyFileSync(path.join(import.meta.dirname, 'lib', 'market-closure.mjs'), path.join(tools, 'lib', 'market-closure.mjs'))
    fs.copyFileSync(path.join(import.meta.dirname, 'lib', 'episode-artifacts.mjs'), path.join(tools, 'lib', 'episode-artifacts.mjs'))
    fs.copyFileSync(path.join(import.meta.dirname, 'lib', 'scorecard-window.mjs'), path.join(tools, 'lib', 'scorecard-window.mjs'))
    fs.copyFileSync(path.join(import.meta.dirname, 'lib', 'emergency-closures.mjs'), path.join(tools, 'lib', 'emergency-closures.mjs'))
    fs.copyFileSync(path.join(import.meta.dirname, 'lib', 'emergency-closures.json'), path.join(tools, 'lib', 'emergency-closures.json'))
    const ep = `ep${episode}`
    fs.mkdirSync(path.join(root, ep), { recursive: true })
    fs.writeFileSync(path.join(root, 'episode-registry.json'), `${JSON.stringify({
      active_episode: ep,
      episodes: { [ep]: { episode, air_date: airDate, slot_type: slot, status: 'in_production' } },
    }, null, 2)}\n`)
    fs.writeFileSync(path.join(root, ep, 'editorial-intake.preclose.json'), '{}\n')
    const fakeNode = path.join(root, 'fake-node.sh')
    fs.writeFileSync(fakeNode, `#!/bin/bash
if [ "$1" = "--version" ]; then echo v24.13.1; exit 0; fi
case "$1" in
  *resolve-market-baseline.mjs) exec "${process.execPath}" "$@" ;;
  *check-post-close-witness.mjs) exit 1 ;;
  *friday-release-route.mjs) echo '{}' > ${ep}/friday-release-route.json; exit 0 ;;
esac
${fakeBody}
exit 0
`, { mode: 0o755 })
    const res = spawnSync('/bin/bash', [path.join(tools, 'post-close-trigger.sh'), fakeNode], {
      cwd: root,
      encoding: 'utf8',
      env: {
        ...process.env,
        PODCAST_TEST_DOW: dow,
        PODCAST_TEST_TODAY: airDate,
        PODCAST_TEST_NOW: now,
        PODCAST_DISABLE_DESKTOP_ALERT: '1',
        PODCAST_DISABLE_TELEGRAM_ALERT: '1',
      },
    })
    const witness = JSON.parse(fs.readFileSync(path.join(root, '.tmp/post-close/latest.json'), 'utf8'))
    const log = fs.readFileSync(witness.log_path, 'utf8')
    const attempts = fs.existsSync(path.join(root, 'attempts'))
      ? fs.readFileSync(path.join(root, 'attempts'), 'utf8').trim().split('\n').length
      : 0
    return { res, witness, log, attempts }
  }

  // 1) Missing result file during collect: no retry, BLOCKED (not PENDING_OFFICIAL_DATA), logs POSTCLOSE_RESULT_MISSING.
  const missing = setup('missing', {
    fakeBody: `if [[ "$1" == *collect-editorial-intake.mjs ]]; then echo try >> attempts; echo 'MARKET_PACK_FAILURE TPEX_NOT_PUBLISHED 2026-12-04' >&2; exit 1; fi`,
  })
  assert.equal(missing.res.status, 1)
  assert.equal(missing.attempts, 1)
  assert.equal(missing.witness.status, 'BLOCKED')
  assert.match(missing.log, /POSTCLOSE_RESULT_MISSING phase=editorial-intake-postclose-collect exit=1/u)
  assert.match(missing.log, /ALERT /u)

  // 2) Corrupt JSON result file during collect: no retry, BLOCKED, logs POSTCLOSE_RESULT_MISSING.
  const corrupt = setup('corrupt', {
    fakeBody: `if [[ "$1" == *collect-editorial-intake.mjs ]]; then echo try >> attempts; [ -n "\${JCV_POSTCLOSE_RESULT_FILE:-}" ] && printf '{corrupt' > "$JCV_POSTCLOSE_RESULT_FILE"; echo 'POSTCLOSE_FAILURE TIMEOUT' >&2; exit 1; fi`,
  })
  assert.equal(corrupt.res.status, 1)
  assert.equal(corrupt.attempts, 1)
  assert.equal(corrupt.witness.status, 'BLOCKED')
  assert.match(corrupt.log, /POSTCLOSE_RESULT_MISSING phase=editorial-intake-postclose-collect exit=1/u)

  // 3) Missing result file on Friday prepare-reveal-inputs: BLOCKED (not PARTIAL_RESEARCH_ONLY), logs POSTCLOSE_RESULT_MISSING.
  const revealMissing = setup('reveal', {
    fakeBody: `if [[ "$1" == *prepare-reveal-inputs.mjs ]]; then echo 'previous-window 必須exact一集，找到 0：無任何已發布前集' >&2; exit 1; fi`,
  })
  assert.equal(revealMissing.res.status, 1)
  assert.equal(revealMissing.witness.status, 'BLOCKED')
  assert.equal(revealMissing.witness.phase, 'reveal-inputs-prepare')
  assert.match(revealMissing.log, /POSTCLOSE_RESULT_MISSING phase=reveal-inputs-prepare exit=1/u)

  // 4) Unwritable result file path logs POSTCLOSE_RESULT_WRITE_FAILED to stderr and returns false.
  const badDir = fs.mkdtempSync(path.join(os.tmpdir(), 'postclose-badres-'))
  t.after(() => fs.rmSync(badDir, { recursive: true, force: true }))
  const stderrChunks = []
  const origWrite = process.stderr.write.bind(process.stderr)
  process.stderr.write = (chunk) => { stderrChunks.push(String(chunk)); return true }
  let wrote
  try {
    wrote = recordPostcloseStepResult({ sources: ['MARKET'] }, { [POSTCLOSE_RESULT_FILE_ENV]: path.join(badDir, 'not-a-file\0bad') })
  } finally {
    process.stderr.write = origWrite
  }
  assert.equal(wrote, false)
  assert.match(stderrChunks.join(''), /POSTCLOSE_RESULT_WRITE_FAILED /u)
})

function copyTriggerBundle(root) {
  const tools = path.join(root, 'tools')
  fs.mkdirSync(path.join(tools, 'lib'), { recursive: true })
  fs.copyFileSync(path.join(import.meta.dirname, 'post-close-trigger.sh'), path.join(tools, 'post-close-trigger.sh'))
  fs.copyFileSync(path.join(import.meta.dirname, 'post-close-trigger.mjs'), path.join(tools, 'post-close-trigger.mjs'))
  fs.copyFileSync(path.join(import.meta.dirname, 'lib', 'postclose-step-result.mjs'), path.join(tools, 'lib', 'postclose-step-result.mjs'))
  fs.cpSync(path.join(import.meta.dirname, 'lib', 'post-close'), path.join(tools, 'lib', 'post-close'), { recursive: true })
  for (const file of ['pinned-python.mjs', 'pinned-python.json']) {
    fs.copyFileSync(path.join(import.meta.dirname, 'lib', file), path.join(tools, 'lib', file))
  }
  fs.copyFileSync(path.join(import.meta.dirname, 'resolve-market-baseline.mjs'), path.join(tools, 'resolve-market-baseline.mjs'))
  fs.copyFileSync(path.join(import.meta.dirname, 'lib', 'market-closure.mjs'), path.join(tools, 'lib', 'market-closure.mjs'))
  fs.copyFileSync(path.join(import.meta.dirname, 'lib', 'scorecard-window.mjs'), path.join(tools, 'lib', 'scorecard-window.mjs'))
  fs.copyFileSync(path.join(import.meta.dirname, 'lib', 'emergency-closures.mjs'), path.join(tools, 'lib', 'emergency-closures.mjs'))
  fs.copyFileSync(path.join(import.meta.dirname, 'lib', 'emergency-closures.json'), path.join(tools, 'lib', 'emergency-closures.json'))
  fs.copyFileSync(path.join(import.meta.dirname, 'lib', 'cowork-handoff-receipt-store.mjs'), path.join(tools, 'lib', 'cowork-handoff-receipt-store.mjs'))
  fs.copyFileSync(path.join(import.meta.dirname, 'lib', 'calendar-date.mjs'), path.join(tools, 'lib', 'calendar-date.mjs'))
  fs.copyFileSync(path.join(import.meta.dirname, 'lib', 'episode-artifacts.mjs'), path.join(tools, 'lib', 'episode-artifacts.mjs'))
  fs.copyFileSync(path.join(import.meta.dirname, 'lib', 'sha256.mjs'), path.join(tools, 'lib', 'sha256.mjs'))
  fs.copyFileSync(path.join(import.meta.dirname, 'lib', 'runtime-flock.mjs'), path.join(tools, 'lib', 'runtime-flock.mjs'))
  return tools
}

test('M1: Node passing --version but dying on JS startup triggers guardian shell BLOCKED receipt (date-window, exit 2) and alert', (t) => {
  const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'postclose-m1-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const tools = copyTriggerBundle(root)
  const fakeNodeDir = path.join(root, 'fake-bin')
  fs.mkdirSync(fakeNodeDir, { recursive: true })
  const fakeNode = path.join(fakeNodeDir, 'node')
  fs.writeFileSync(fakeNode, '#!/bin/bash\nif [ "$1" = "--version" ]; then echo v24.13.1; exit 0; fi\necho "boom on js load" >&2\nexit 42\n', { mode: 0o755 })
  const osascript = path.join(root, 'fake-osascript.sh')
  fs.writeFileSync(osascript, '#!/bin/bash\nprintf "%s\\n" "$*" >> desktop-alerts\n', { mode: 0o755 })

  const res = spawnSync('/bin/bash', [path.join(tools, 'post-close-trigger.sh'), fakeNode], {
    cwd: root,
    encoding: 'utf8',
    env: {
      PATH: '/usr/bin:/bin',
      HOME: root,
      PODCAST_DISABLE_DESKTOP_ALERT: '0',
      PODCAST_OSASCRIPT_BIN: osascript,
    },
  })
  assert.equal(res.status, 2, `${res.stdout}${res.stderr}`)
  const latest = JSON.parse(fs.readFileSync(path.join(root, '.tmp/post-close/latest.json'), 'utf8'))
  assert.equal(latest.status, 'BLOCKED')
  assert.equal(latest.phase, 'date-window')
  assert.equal(latest.exit_code, 2)
  assert.match(latest.message, /NODE_RUNTIME_JS_FAILED.*exit 42/u)
  assert.equal(fs.existsSync(path.join(root, '.tmp/post-close/alerts', `${latest.run_id}.json`)), true)
  assert.match(fs.readFileSync(latest.log_path, 'utf8'), /ALERT NODE_RUNTIME_JS_FAILED/u)

  // Self-check returning 0 with wrong/empty stdout must also BLOCK (date-window, exit 2).
  const wrongRoot = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'postclose-m1-wrong-'))
  t.after(() => fs.rmSync(wrongRoot, { recursive: true, force: true }))
  const wTools = copyTriggerBundle(wrongRoot)
  const wrongNodeDir = path.join(wrongRoot, 'fake-bin')
  fs.mkdirSync(wrongNodeDir, { recursive: true })
  const wrongNode = path.join(wrongNodeDir, 'node')
  fs.writeFileSync(wrongNode, '#!/bin/bash\nif [ "$1" = "--version" ]; then echo v24.13.1; exit 0; fi\nif [ "$2" = "--self-check" ]; then echo WRONG_OUTPUT; exit 0; fi\nexit 0\n', { mode: 0o755 })
  const wRes = spawnSync('/bin/bash', [path.join(wTools, 'post-close-trigger.sh'), wrongNode], {
    cwd: wrongRoot,
    encoding: 'utf8',
    env: {
      PATH: '/usr/bin:/bin',
      HOME: wrongRoot,
      PODCAST_DISABLE_DESKTOP_ALERT: '1',
      PODCAST_DISABLE_TELEGRAM_ALERT: '1',
    },
  })
  assert.equal(wRes.status, 2, `${wRes.stdout}${wRes.stderr}`)
  const wLatest = JSON.parse(fs.readFileSync(path.join(wrongRoot, '.tmp/post-close/latest.json'), 'utf8'))
  assert.equal(wLatest.status, 'BLOCKED')
  assert.equal(wLatest.phase, 'date-window')
  assert.equal(wLatest.exit_code, 2)
  assert.match(wLatest.message, /NODE_RUNTIME_JS_FAILED/u)

  // B1/M4: unwritable steps/ (injected AFTER shell cleanup) with healthy JS run must preserve original exit code AND original witness raw bytes, leaving NO .started file.
  const roRoot = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'postclose-b1-nostarted-'))
  t.after(() => {
    try { fs.chmodSync(path.join(roRoot, '.tmp/post-close/steps'), 0o755) } catch {}
    fs.rmSync(roRoot, { recursive: true, force: true })
  })
  const roTools = copyTriggerBundle(roRoot)
  const roSteps = path.join(roRoot, '.tmp/post-close/steps')
  fs.mkdirSync(roSteps, { recursive: true })
  const preExistingWitnessBytes = Buffer.from('{"schema_version":"post-close-operational-witness/v1","status":"READY","sentinel":"b1-preserve-exact-bytes"}\n')
  fs.writeFileSync(path.join(roRoot, '.tmp/post-close/latest.json'), preExistingWitnessBytes)
  fs.writeFileSync(path.join(roRoot, 'episode-registry.json'), JSON.stringify({
    active_episode: 'ep86',
    episodes: { ep86: { episode: 86, air_date: '2027-01-01', slot_type: 'fri', status: 'in_production' } },
  }))
  fs.mkdirSync(path.join(roRoot, 'ep86'), { recursive: true })
  fs.writeFileSync(path.join(roRoot, 'ep86/editorial-intake.preclose.json'), '{}\n')
  const roFakeNode = path.join(roRoot, 'ro-node.sh')
  fs.writeFileSync(roFakeNode, `#!/bin/bash
if [ "$1" = "--version" ]; then echo v24.13.1; exit 0; fi
if [[ "$1" == *resolve-market-baseline.mjs ]]; then
  chmod 555 "${roSteps}"
  echo 2026-12-25
  exit 0
fi
exit 0
`, { mode: 0o755 })
  const roRes = spawnSync('/bin/bash', [path.join(roTools, 'post-close-trigger.sh'), roFakeNode], {
    cwd: roRoot,
    encoding: 'utf8',
    env: {
      PATH: `${path.dirname(process.execPath)}:/usr/bin:/bin`,
      HOME: roRoot,
      TZ: 'Asia/Taipei',
      PODCAST_TEST_DOW: '4',
      PODCAST_TEST_TODAY: '2026-12-31',
      PODCAST_DISABLE_DESKTOP_ALERT: '1',
      PODCAST_DISABLE_TELEGRAM_ALERT: '1',
    },
  })
  assert.equal(roRes.status, 0, `${roRes.stdout}${roRes.stderr}`)
  assert.equal(fs.statSync(roSteps).mode & 0o777, 0o555)
  assert.equal(fs.readFileSync(path.join(roRoot, '.tmp/post-close/latest.json')).equals(preExistingWitnessBytes), true)
  // No .started file left behind in steps/.
  assert.deepEqual(fs.readdirSync(roSteps).filter((n) => n.endsWith('.started')), [])
  // Self-check output must NOT leak into today's log.
  const roLogName = fs.readdirSync(path.join(roRoot, '.tmp/post-close')).find((n) => n.endsWith('.log'))
  assert.ok(roLogName, 'expected log file in .tmp/post-close')
  assert.doesNotMatch(fs.readFileSync(path.join(roRoot, '.tmp/post-close', roLogName), 'utf8'), /POSTCLOSE_JS_OK/u)

  // Symlink invocation of post-close-trigger.mjs must still execute (realpathSync isMain check).
  const symBase = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'postclose-symmain-'))
  t.after(() => fs.rmSync(symBase, { recursive: true, force: true }))
  const realDir = path.join(symBase, 'real')
  fs.mkdirSync(realDir, { recursive: true })
  const realTools = copyTriggerBundle(realDir)
  const linkDir = path.join(symBase, 'link')
  fs.symlinkSync(realDir, linkDir)
  const symRes = spawnSync(process.execPath, [path.join(linkDir, 'tools/post-close-trigger.mjs'), process.execPath], {
    cwd: linkDir,
    encoding: 'utf8',
    env: {
      PATH: `${path.dirname(process.execPath)}:/usr/bin:/bin`,
      HOME: realDir,
      PODCAST_TEST_DOW: '6',
      PODCAST_DISABLE_DESKTOP_ALERT: '1',
      PODCAST_DISABLE_TELEGRAM_ALERT: '1',
    },
  })
  assert.equal(symRes.status, 0, `${symRes.stdout}${symRes.stderr}`)
  const symWitness = JSON.parse(fs.readFileSync(path.join(realDir, '.tmp/post-close/latest.json'), 'utf8'))
  assert.equal(symWitness.status, 'SKIPPED')
  assert.equal(fs.existsSync(realTools), true)
})

test('M1 parent-death: writeWitness, writePrecloseReceipt, and runCommand finish abort with 143 when guardian shell died', async (t) => {
  const dir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'postclose-m1-ppid-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const ctx = createContext({ podcastDir: dir, targetNodeBin: process.execPath, env: {} })
  ctx.parentPid = 99999999
  ctx.activeEpisode = 'ep86'
  ctx.today = '2026-12-31'

  assert.throws(
    () => writeWitness(ctx, { status: 'READY', phase: 'complete', exitCode: 0, message: 'should not write' }),
    (err) => err instanceof PostCloseExit && err.exitCode === 143,
  )
  assert.equal(fs.existsSync(ctx.latestReceipt), false)
  assert.throws(
    () => writePrecloseReceipt(ctx, { collectRc: 0, checkRc: 0, disposition: 'ran' }),
    (err) => err instanceof PostCloseExit && err.exitCode === 143,
  )
  assert.equal(fs.existsSync(path.join(ctx.logDir, 'preclose-latest.json')), false)

  const { runCommand } = await import('./lib/post-close/runtime.mjs')
  // Minor 5: change parentPid mid-flight during the SAME runCommand call so only the finish() check catches it.
  const midDeathCtx = createContext({ podcastDir: dir, targetNodeBin: process.execPath, env: {} })
  midDeathCtx.parentPid = process.ppid
  const enteredFile = path.join(dir, 'mid-death-entered')
  const releaseFile = path.join(dir, 'mid-death-release')
  const childScript = `
    import fs from 'node:fs';
    fs.writeFileSync(${JSON.stringify(enteredFile)}, '1');
    const deadline = Date.now() + 5000;
    const timer = setInterval(() => {
      if (fs.existsSync(${JSON.stringify(releaseFile)}) || Date.now() >= deadline) {
        clearInterval(timer);
        process.exit(0);
      }
    }, 10);
  `
  const runPromise = runCommand(process.execPath, ['--input-type=module', '-e', childScript], {
    ctx: midDeathCtx,
    cwd: dir,
    env: {},
  })
  const enteredDeadline = Date.now() + 5000
  while (!fs.existsSync(enteredFile) && Date.now() < enteredDeadline) {
    await new Promise((r) => setTimeout(r, 10))
  }
  assert.equal(fs.existsSync(enteredFile), true)
  midDeathCtx.parentPid = process.ppid + 1000000
  fs.writeFileSync(releaseFile, '1')
  await assert.rejects(
    () => runPromise,
    (err) => err instanceof PostCloseExit && err.exitCode === 143,
  )

  // Minor 3: parent dying between runs/ and latest.json stops subsequent receipt writes.
  const splitCtx = createContext({ podcastDir: dir, targetNodeBin: process.execPath, env: {} })
  splitCtx.activeEpisode = 'ep86'
  splitCtx.today = '2026-12-31'
  Object.defineProperty(splitCtx, 'parentPid', {
    get() {
      return fs.existsSync(splitCtx.runReceipt) ? 99999999 : process.ppid
    },
  })
  assert.throws(
    () => writeWitness(splitCtx, { status: 'READY', phase: 'complete', exitCode: 0, message: 'split', alert: true }),
    (err) => err instanceof PostCloseExit && err.exitCode === 143,
  )
  assert.equal(fs.existsSync(splitCtx.runReceipt), true)
  assert.equal(fs.existsSync(splitCtx.latestReceipt), false)

  // Minor 2: emitAlert lets PostCloseExit propagate instead of swallowing it.
  const alertCtx = createContext({ podcastDir: dir, targetNodeBin: process.execPath, env: { PODCAST_DISABLE_DESKTOP_ALERT: '0' } })
  alertCtx.parentPid = 99999999
  await assert.rejects(
    () => emitAlert(alertCtx, 'parent died'),
    (err) => err instanceof PostCloseExit && err.exitCode === 143,
  )
})

test('M2: SIGTERM terminates guardian shell with signal SIGTERM, flushes spool once, and run-temporary-vm-lane records signal SIGTERM', async (t) => {
  const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'postclose-m2-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const tools = copyTriggerBundle(root)
  fs.writeFileSync(path.join(root, 'episode-registry.json'), JSON.stringify({
    active_episode: 'ep53',
    episodes: { ep53: { episode: 53, air_date: '2026-09-09', slot_type: 'wed', status: 'in_production' } },
  }))
  fs.mkdirSync(path.join(root, 'ep53'), { recursive: true })
  fs.writeFileSync(path.join(root, 'ep53/editorial-intake.preclose.json'), '{}\n')
  const fakeNode = path.join(root, 'spool-hang.sh')
  fs.writeFileSync(fakeNode, `#!/bin/bash
if [ "$1" = "--version" ]; then echo v24.13.1; exit 0; fi
if [[ "$1" == *flush-round-alerts.mjs ]]; then exit 3; fi
if [[ "$1" == *resolve-market-baseline.mjs ]]; then echo "$2"; exit 0; fi
if [[ "$1" == *check-post-close-witness.mjs ]]; then exit 1; fi
if [[ "$1" == *collect-editorial-intake.mjs ]]; then
  echo '{"body":"skip-from-m2"}' >> "$JCV_ROUND_ALERT_SPOOL"
  touch "${root}/spool-ready"
  sleep 30
fi
exit 0
`, { mode: 0o755 })

  const child = spawn('/bin/bash', [path.join(tools, 'post-close-trigger.sh'), fakeNode], {
    cwd: root,
    env: {
      PATH: `${path.dirname(process.execPath)}:/usr/bin:/bin`,
      HOME: root,
      PODCAST_TEST_DOW: '3',
      PODCAST_TEST_TODAY: '2026-09-09',
      PODCAST_TEST_NOW: '2026-09-09T15:01:00+08:00',
      PODCAST_DISABLE_DESKTOP_ALERT: '1',
      PODCAST_DISABLE_TELEGRAM_ALERT: '1',
    },
  })
  t.after(() => { try { process.kill(child.pid, 'SIGKILL') } catch {} })
  const deadline = Date.now() + 8000
  while (!fs.existsSync(path.join(root, 'spool-ready')) && Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 20))
  }
  assert.equal(fs.existsSync(path.join(root, 'spool-ready')), true)
  child.kill('SIGTERM')
  const termResult = await new Promise((resolve) => child.once('close', (code, signal) => resolve({ code, signal })))
  assert.equal(termResult.code, null)
  assert.equal(termResult.signal, 'SIGTERM')
  const pendingPath = path.join(root, '.tmp/post-close/round-alerts-pending.jsonl')
  assert.equal(fs.readFileSync(pendingPath, 'utf8'), '{"body":"skip-from-m2"}\n')
  const leftover = fs.readdirSync(path.join(root, '.tmp/post-close')).filter((n) => n.startsWith('round-alerts-') && n !== 'round-alerts-pending.jsonl')
  assert.deepEqual(leftover, [])

  // Also verify via run-temporary-vm-lane.mjs wrapper that SIGTERM records signal: 'SIGTERM'.
  const crypto = await import('node:crypto')
  const vmRepo = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'postclose-m2-vm-'))
  t.after(() => fs.rmSync(vmRepo, { recursive: true, force: true }))
  const vmPod = path.join(vmRepo, 'podcast')
  const vmTools = copyTriggerBundle(vmPod)
  fs.mkdirSync(path.join(vmRepo, 'deploy'), { recursive: true })
  fs.writeFileSync(path.join(vmPod, 'episode-registry.json'), JSON.stringify({
    active_episode: 'ep53',
    episodes: { ep53: { episode: 53, air_date: '2026-09-09', slot_type: 'wed', status: 'in_production' } },
  }))
  fs.mkdirSync(path.join(vmPod, 'ep53'), { recursive: true })
  fs.writeFileSync(path.join(vmPod, 'ep53/editorial-intake.preclose.json'), '{}\n')
  fs.writeFileSync(path.join(vmTools, 'check-active-episode-date.mjs'), `import fs from 'node:fs'; fs.writeFileSync(${JSON.stringify(path.join(vmPod, 'vm-entered'))}, String(process.env.JCV_POSTCLOSE_PARENT_PID || '')); const timer = setTimeout(() => {}, 30000); process.on('SIGTERM', () => { clearTimeout(timer); process.exit(143); });\n`)
  fs.writeFileSync(path.join(vmTools, 'ensure-production-episode.mjs'), 'process.exit(0);\n')
  const files = []
  const addFile = (rel) => {
    const abs = path.join(vmRepo, rel)
    files.push({ path: rel, sha256: crypto.createHash('sha256').update(fs.readFileSync(abs)).digest('hex') })
  }
  for (const name of ['post-close-trigger.sh', 'post-close-trigger.mjs', 'resolve-market-baseline.mjs', 'check-active-episode-date.mjs', 'ensure-production-episode.mjs', 'lib/market-closure.mjs', 'lib/emergency-closures.mjs', 'lib/emergency-closures.json', 'lib/calendar-date.mjs', 'lib/postclose-step-result.mjs', 'lib/pinned-python.mjs', 'lib/pinned-python.json', 'lib/cowork-handoff-receipt-store.mjs', 'lib/runtime-flock.mjs']) {
    addFile(`podcast/tools/${name}`)
  }
  for (const name of fs.readdirSync(path.join(vmTools, 'lib/post-close'))) {
    addFile(`podcast/tools/lib/post-close/${name}`)
  }
  const shortHost = os.hostname().split('.')[0]
  const cfgPath = path.join(vmRepo, '.podcast-local.json')
  fs.writeFileSync(cfgPath, JSON.stringify({
    mode: 'production-vm',
    writerHost: shortHost,
    enabledLanes: ['postclose'],
    recordingNotionWriter: 'claude-app',
  }))
  const cfgSha = crypto.createHash('sha256').update(fs.readFileSync(cfgPath)).digest('hex')
  const manifestPath = path.join(vmRepo, 'deploy/vm-runtime-manifest.json')
  fs.writeFileSync(manifestPath, JSON.stringify({ schema: 'podcast-vm-runtime/v1', configuration_sha256: cfgSha, files }))
  const manifestSha = crypto.createHash('sha256').update(fs.readFileSync(manifestPath)).digest('hex')
  // M1 / M2: verify via run-temporary-vm-lane.mjs inside an isolated Node child process whose real
  // process.env holds the fixed weekday/alert guards and whose real clock is forced to Saturday 2027-01-02.
  const { pathToFileURL } = await import('node:url')
  const saturdayClockPath = path.join(vmRepo, 'saturday-clock.mjs')
  fs.writeFileSync(saturdayClockPath, `const RealDate = globalThis.Date
const SAT_MS = Date.parse('2027-01-02T07:05:00Z') // Saturday 2027-01-02 15:05 Asia/Taipei
class SaturdayDate extends RealDate {
  constructor(...args) {
    if (args.length === 0) super(SAT_MS)
    else super(...args)
  }
  static now() { return SAT_MS }
}
globalThis.Date = SaturdayDate
`)
  const vmRecordOut = path.join(vmRepo, 'vm-record.json')
  const runVmWrapperPath = path.join(vmRepo, 'run-vm-wrapper.mjs')
  const laneModuleUrl = pathToFileURL(path.join(import.meta.dirname, 'run-temporary-vm-lane.mjs')).href
  fs.writeFileSync(runVmWrapperPath, `import fs from 'node:fs'
import { runTemporaryLane } from ${JSON.stringify(laneModuleUrl)}
const record = await runTemporaryLane({
  lane: 'postclose',
  podcastDir: process.env.VM_POD_DIR,
  expectedMode: 'production-vm',
  notify: async () => ({ action: 'suppressed' }),
})
fs.writeFileSync(process.env.VM_RECORD_OUT, JSON.stringify(record))
`)
  const vmChild = spawn(process.execPath, ['--import', pathToFileURL(saturdayClockPath).href, runVmWrapperPath], {
    cwd: vmRepo,
    env: {
      PATH: `${path.dirname(process.execPath)}:/usr/bin:/bin`,
      HOME: vmRepo,
      TZ: 'Asia/Taipei',
      NODE_OPTIONS: `--import=${pathToFileURL(saturdayClockPath).href}`,
      VM_POD_DIR: vmPod,
      VM_RECORD_OUT: vmRecordOut,
      PODCAST_VM_MANIFEST_SHA256: manifestSha,
      PODCAST_VM_CONFIG_SHA256: cfgSha,
      PODCAST_TEST_DOW: '3',
      PODCAST_TEST_TODAY: '2026-09-09',
      PODCAST_TEST_NOW: '2026-09-09T15:01:00+08:00',
      PODCAST_DISABLE_DESKTOP_ALERT: '1',
      PODCAST_DISABLE_TELEGRAM_ALERT: '1',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let vmStderr = ''
  vmChild.stderr.on('data', (chunk) => { vmStderr += chunk })
  t.after(() => { try { process.kill(vmChild.pid, 'SIGKILL') } catch {} })
  const vmClosePromise = new Promise((resolve) => vmChild.once('close', (code, signal) => resolve({ code, signal })))
  const vmDeadline = Date.now() + 8000
  while (!fs.existsSync(path.join(vmPod, 'vm-entered')) && Date.now() < vmDeadline) {
    await new Promise((r) => setTimeout(r, 20))
  }
  assert.equal(fs.existsSync(path.join(vmPod, 'vm-entered')), true, vmStderr)
  const shPid = Number(fs.readFileSync(path.join(vmPod, 'vm-entered'), 'utf8').trim())
  assert.ok(shPid > 0, `expected trigger pid from JCV_POSTCLOSE_PARENT_PID, got ${shPid}`)
  process.kill(shPid, 'SIGTERM')
  const vmClose = await vmClosePromise
  assert.equal(vmClose.code, 0, vmStderr)
  const vmRecord = JSON.parse(fs.readFileSync(vmRecordOut, 'utf8'))
  assert.equal(vmRecord.signal, 'SIGTERM')
  assert.equal(vmRecord.exit_code, 128)
})

test('B2: failed step-result update invalidates stale empty init file so orchestrator logs POSTCLOSE_RESULT_MISSING', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'postclose-b2-stale-'))
  t.after(() => { try { fs.chmodSync(dir, 0o755) } catch {}; fs.rmSync(dir, { recursive: true, force: true }) })
  const filePath = path.join(dir, 'result.json')
  const env = { [POSTCLOSE_RESULT_FILE_ENV]: filePath }
  assert.equal(recordPostcloseStepResult({}, env), true)
  assert.deepEqual(readPostcloseStepResult(filePath), { schema: 'postclose-step-result/v1', failures: [], sources: [] })
  // Make parent dir read-only (simulating ENOSPC/EACCES on atomic rename) while file exists.
  fs.chmodSync(dir, 0o555)
  const stderrChunks = []
  const origWrite = process.stderr.write.bind(process.stderr)
  process.stderr.write = (chunk) => { stderrChunks.push(String(chunk)); return true }
  let wrote
  try {
    wrote = recordPostcloseStepResult({ failures: [{ emitter: 'MARKET_PACK_FAILURE', code: 'T86_NOT_PUBLISHED', date: '2026-12-23' }] }, env)
  } finally {
    process.stderr.write = origWrite
  }
  assert.equal(wrote, false)
  assert.match(stderrChunks.join(''), /POSTCLOSE_RESULT_WRITE_FAILED /u)
  // Stale empty init file was truncated to 0 bytes (or unlinked) -> readPostcloseStepResult returns null.
  assert.equal(readPostcloseStepResult(filePath), null)
  const classified = classifyStepFailure({
    phase: 'market-pack-collect',
    rc: 1,
    today: '2026-12-23',
    stepResult: readPostcloseStepResult(filePath),
  })
  assert.equal(classified.missingResult, true)
})

test('B2: unwritable .tmp/post-close/steps/ never throws unhandled exception during collect', async (t) => {
  const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'postclose-b2-steps-'))
  t.after(() => {
    try { fs.chmodSync(path.join(root, '.tmp/post-close/steps'), 0o755) } catch {}
    fs.rmSync(root, { recursive: true, force: true })
  })
  const stepsDir = path.join(root, '.tmp/post-close/steps')
  fs.mkdirSync(stepsDir, { recursive: true })
  const ctx = createContext({ podcastDir: root, targetNodeBin: process.execPath, env: {} })
  // Remove dir and put a regular file at stepsDir so mkdirSync throws EEXIST/ENOTDIR.
  fs.rmSync(stepsDir, { recursive: true, force: true })
  fs.writeFileSync(stepsDir, 'not-a-dir')
  const { runCommand } = await import('./lib/post-close/runtime.mjs')
  const res = await runCommand(process.execPath, ['-e', 'process.exit(1)'], {
    ctx,
    cwd: root,
    env: {},
    logPath: ctx.logPath,
    useStepResultFile: true,
  })
  assert.equal(res.rc, 1)
  assert.equal(res.stepResult, null)
  assert.match(fs.readFileSync(ctx.logPath, 'utf8'), /POSTCLOSE_RESULT_DIR_FAILED/u)
})

test('B3: non-fatal receipt write failures preserve handoff, preclose alerts/exit code, and weekend exit 0', (t) => {
  // 1) Only alerts/ is read-only during Friday PARTIAL_RESEARCH_ONLY -> runs/ + latest.json written AND prepareCowork runs.
  const partialRoot = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'postclose-b3-partial-'))
  t.after(() => {
    try { fs.chmodSync(path.join(partialRoot, '.tmp/post-close/alerts'), 0o755) } catch {}
    fs.rmSync(partialRoot, { recursive: true, force: true })
  })
  const pTools = copyTriggerBundle(partialRoot)
  fs.writeFileSync(path.join(partialRoot, 'episode-registry.json'), JSON.stringify({
    active_episode: 'ep84',
    episodes: { ep84: { episode: 84, air_date: '2026-12-25', slot_type: 'fri', status: 'in_production' } },
  }))
  fs.mkdirSync(path.join(partialRoot, 'ep84'), { recursive: true })
  fs.writeFileSync(path.join(partialRoot, 'ep84/editorial-intake.preclose.json'), '{}\n')
  fs.mkdirSync(path.join(partialRoot, '.tmp/post-close/alerts'), { recursive: true })
  fs.chmodSync(path.join(partialRoot, '.tmp/post-close/alerts'), 0o555)
  const pFake = path.join(partialRoot, 'fake-node.sh')
  fs.writeFileSync(pFake, `#!/bin/bash
if [ "$1" = "--version" ]; then echo v24.13.1; exit 0; fi
case "$1" in
  *resolve-market-baseline.mjs) exec "${process.execPath}" "$@" ;;
  *check-post-close-witness.mjs) exit 1 ;;
  *friday-release-route.mjs) echo '{}' > ep84/friday-release-route.json; exit 0 ;;
  *prepare-reveal-inputs.mjs)
    [ -n "\${JCV_POSTCLOSE_RESULT_FILE:-}" ] && printf '%s\n' '{"schema":"postclose-step-result/v1","failures":[],"sources":[],"reveal_previous_window_missing":true}' > "$JCV_POSTCLOSE_RESULT_FILE"
    exit 1 ;;
  *run-cowork-handoff.mjs)
    touch "${partialRoot}/handoff-ran"
    [ -n "\${JCV_POSTCLOSE_RESULT_FILE:-}" ] && printf '%s\n' '{"schema":"postclose-step-result/v1","failures":[],"sources":[]}' > "$JCV_POSTCLOSE_RESULT_FILE"
    exit 0 ;;
esac
exit 0
`, { mode: 0o755 })
  const pRes = spawnSync('/bin/bash', [path.join(pTools, 'post-close-trigger.sh'), pFake], {
    cwd: partialRoot,
    encoding: 'utf8',
    env: {
      PATH: `${path.dirname(process.execPath)}:/usr/bin:/bin`,
      HOME: partialRoot,
      PODCAST_TEST_DOW: '5',
      PODCAST_TEST_TODAY: '2026-12-25',
      PODCAST_TEST_NOW: '2026-12-25T16:00:00+08:00',
      PODCAST_DISABLE_DESKTOP_ALERT: '1',
      PODCAST_DISABLE_TELEGRAM_ALERT: '1',
    },
  })
  assert.equal(pRes.status, 0, `${pRes.stdout}${pRes.stderr}`)
  assert.equal(fs.existsSync(path.join(partialRoot, 'handoff-ran')), true)
  const latest = JSON.parse(fs.readFileSync(path.join(partialRoot, '.tmp/post-close/latest.json'), 'utf8'))
  assert.equal(latest.status, 'PARTIAL_RESEARCH_ONLY')
  assert.equal(fs.existsSync(path.join(partialRoot, '.tmp/post-close/runs', `${latest.run_id}.json`)), true)
  assert.match(fs.readFileSync(latest.log_path, 'utf8'), /WRITE_WITNESS_FAILED/u)

  // 2) preclose-latest.json unwritable (replaced by directory) -> still emits collector alert and preserves exit code 7.
  const t1Root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'postclose-b3-preclose-'))
  t.after(() => fs.rmSync(t1Root, { recursive: true, force: true }))
  const t1Tools = copyTriggerBundle(t1Root)
  fs.writeFileSync(path.join(t1Root, 'episode-registry.json'), JSON.stringify({
    active_episode: 'ep86',
    episodes: { ep86: { episode: 86, air_date: '2027-01-01', slot_type: 'fri', status: 'in_production' } },
  }))
  fs.mkdirSync(path.join(t1Root, '.tmp/post-close/preclose-latest.json'), { recursive: true })
  const t1Fake = path.join(t1Root, 'fake-node.sh')
  fs.writeFileSync(t1Fake, `#!/bin/bash
if [ "$1" = "--version" ]; then echo v24.13.1; exit 0; fi
case "$1" in
  *resolve-market-baseline.mjs) exec "${process.execPath}" "$@" ;;
  *collect-editorial-intake.mjs) exit 7 ;;
esac
exit 0
`, { mode: 0o755 })
  const t1Res = spawnSync('/bin/bash', [path.join(t1Tools, 'post-close-trigger.sh'), t1Fake], {
    cwd: t1Root,
    encoding: 'utf8',
    env: {
      PATH: `${path.dirname(process.execPath)}:/usr/bin:/bin`,
      HOME: t1Root,
      PODCAST_TEST_DOW: '4',
      PODCAST_TEST_TODAY: '2026-12-31',
      PODCAST_DISABLE_DESKTOP_ALERT: '1',
      PODCAST_DISABLE_TELEGRAM_ALERT: '1',
    },
  })
  assert.equal(t1Res.status, 7, `${t1Res.stdout}${t1Res.stderr}`)
  const t1Log = fs.readFileSync(path.join(t1Root, '.tmp/post-close', fs.readdirSync(path.join(t1Root, '.tmp/post-close')).find((n) => n.endsWith('.log'))), 'utf8')
  assert.match(t1Log, /WRITE_PRECLOSE_RECEIPT_FAILED/u)
  assert.match(t1Log, /ALERT T-1 preclose lane 未完成：ep86 collect=7/u)

  // 3) Weekend witness unwritable -> still exits 0.
  const wkRoot = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'postclose-b3-weekend-'))
  t.after(() => fs.rmSync(wkRoot, { recursive: true, force: true }))
  const wkTools = copyTriggerBundle(wkRoot)
  fs.mkdirSync(path.join(wkRoot, '.tmp/post-close/latest.json'), { recursive: true })
  const wkRes = spawnSync('/bin/bash', [path.join(wkTools, 'post-close-trigger.sh'), process.execPath], {
    cwd: wkRoot,
    encoding: 'utf8',
    env: {
      PATH: `${path.dirname(process.execPath)}:/usr/bin:/bin`,
      HOME: wkRoot,
      PODCAST_TEST_DOW: '6',
      PODCAST_DISABLE_DESKTOP_ALERT: '1',
      PODCAST_DISABLE_TELEGRAM_ALERT: '1',
    },
  })
  assert.equal(wkRes.status, 0, wkRes.stderr)
})

test('M3 & Minor 1: both receipt and log unwritable preserves T-1 exit 7 + alert attempt and weekend exit 0; deadline-child spawn failure exits 1', (t) => {
  // M3 (1): T-1 lane with BOTH preclose-latest.json AND log file unwritable (directories) still attempts desktop alert and exits 7.
  const t1Root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'postclose-m3-t1-'))
  t.after(() => fs.rmSync(t1Root, { recursive: true, force: true }))
  const t1Tools = copyTriggerBundle(t1Root)
  fs.writeFileSync(path.join(t1Root, 'episode-registry.json'), JSON.stringify({
    active_episode: 'ep86',
    episodes: { ep86: { episode: 86, air_date: '2027-01-01', slot_type: 'fri', status: 'in_production' } },
  }))
  fs.mkdirSync(path.join(t1Root, '.tmp/post-close/preclose-latest.json'), { recursive: true })
  // Replace today's log file path with a directory so appendFileSync fails with EISDIR.
  const todayStr = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
  fs.mkdirSync(path.join(t1Root, '.tmp/post-close', `${todayStr}.log`), { recursive: true })
  const osascript = path.join(t1Root, 'fake-osascript.sh')
  fs.writeFileSync(osascript, '#!/bin/bash\nprintf "%s\\n" "$*" >> desktop-alerts\n', { mode: 0o755 })
  const t1Fake = path.join(t1Root, 'fake-node.sh')
  fs.writeFileSync(t1Fake, `#!/bin/bash
if [ "$1" = "--version" ]; then echo v24.13.1; exit 0; fi
case "$1" in
  *resolve-market-baseline.mjs) exec "${process.execPath}" "$@" ;;
  *collect-editorial-intake.mjs) exit 7 ;;
esac
exit 0
`, { mode: 0o755 })
  const t1Res = spawnSync('/bin/bash', [path.join(t1Tools, 'post-close-trigger.sh'), t1Fake], {
    cwd: t1Root,
    encoding: 'utf8',
    env: {
      PATH: `${path.dirname(process.execPath)}:/usr/bin:/bin`,
      HOME: t1Root,
      TZ: 'Asia/Taipei',
      PODCAST_TEST_DOW: '4',
      PODCAST_TEST_TODAY: '2026-12-31',
      PODCAST_DISABLE_DESKTOP_ALERT: '0',
      PODCAST_DISABLE_TELEGRAM_ALERT: '1',
      PODCAST_OSASCRIPT_BIN: osascript,
    },
  })
  assert.equal(t1Res.status, 7, `${t1Res.stdout}${t1Res.stderr}`)
  assert.equal(fs.existsSync(path.join(t1Root, 'desktop-alerts')), true)

  // M3 (2): Weekend with BOTH latest.json AND log file unwritable still exits 0.
  const wkRoot = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'postclose-m3-wk-'))
  t.after(() => fs.rmSync(wkRoot, { recursive: true, force: true }))
  const wkTools = copyTriggerBundle(wkRoot)
  fs.mkdirSync(path.join(wkRoot, '.tmp/post-close/latest.json'), { recursive: true })
  fs.mkdirSync(path.join(wkRoot, '.tmp/post-close', `${todayStr}.log`), { recursive: true })
  const wkRes = spawnSync('/bin/bash', [path.join(wkTools, 'post-close-trigger.sh'), process.execPath], {
    cwd: wkRoot,
    encoding: 'utf8',
    env: {
      PATH: `${path.dirname(process.execPath)}:/usr/bin:/bin`,
      HOME: wkRoot,
      TZ: 'Asia/Taipei',
      PODCAST_TEST_DOW: '6',
      PODCAST_DISABLE_DESKTOP_ALERT: '1',
      PODCAST_DISABLE_TELEGRAM_ALERT: '1',
    },
  })
  assert.equal(wkRes.status, 0, `${wkRes.stdout}${wkRes.stderr}`)

  // Minor 1: deadline-child.mjs exits 1 (not 127) when target executable does not exist.
  const dcRes = spawnSync(process.execPath, [
    path.join(import.meta.dirname, 'lib/post-close/deadline-child.mjs'),
    '5',
    '/nonexistent/binary/jp111-missing',
  ], { encoding: 'utf8' })
  assert.equal(dcRes.status, 1)
})

test('Minors 1/2/4/7: merged output ordering, empty locale (Fri), symlink semantics, strict result validation & multi-source', async (t) => {
  // Minor 1: interleaved stdout + stderr + multi-byte Chinese preserves order and UTF-8 integrity.
  const { runQuiet } = await import('./lib/post-close/runtime.mjs')
  const orderRes = await runQuiet(
    process.execPath,
    ['-e', 'const fs=require("fs");fs.writeSync(2,"W1中文\\n");fs.writeSync(1,"O1台灣\\n");fs.writeSync(2,"W2測試\\n");fs.writeSync(1,"O2結束\\n");'],
    { env: process.env, mergeOutput: true },
  )
  assert.equal(orderRes.rc, 0)
  assert.equal(orderRes.combined, 'W1中文\nO1台灣\nW2測試\nO2結束\n')
  assert.doesNotMatch(orderRes.combined, /\uFFFD/u)

  // Minor 2: empty locale (launchd) formats English weekday (Fri), zh formats (五).
  assert.equal(logStamp(new Date('2026-12-18T10:00:05Z'), { TZ: 'Asia/Taipei' }), '2026-12-18(Fri) 18:00:05 CST')
  assert.equal(logStamp(new Date('2026-12-18T10:00:05Z'), { TZ: 'Asia/Taipei', LANG: 'zh_TW.UTF-8' }), '2026-12-18(五) 18:00:05 CST')

  // Minor 4: valid symlinks followed for [ -f ], dangling symlink NOT treated as existing for [ -e ].
  const { isRegularFileFollow, existsFollow } = await import('./lib/post-close/runtime.mjs')
  const symDir = fs.mkdtempSync(path.join(os.tmpdir(), 'postclose-sym-'))
  t.after(() => fs.rmSync(symDir, { recursive: true, force: true }))
  const realFile = path.join(symDir, 'real.json')
  fs.writeFileSync(realFile, '{}')
  const validLink = path.join(symDir, 'valid-link.json')
  fs.symlinkSync(realFile, validLink)
  const danglingLink = path.join(symDir, 'dangling-link.json')
  fs.symlinkSync(path.join(symDir, 'missing.json'), danglingLink)
  assert.equal(isRegularFileFollow(validLink), true)
  assert.equal(isRegularFileFollow(danglingLink), false)
  assert.equal(existsFollow(validLink), true)
  assert.equal(existsFollow(danglingLink), false)

  // Minor 7: malformed result files return null without throwing; multi-source returns ''.
  const badResFile = path.join(symDir, 'bad-res.json')
  for (const payload of [
    { schema: 'postclose-step-result/v1', failures: [null], sources: [] },
    { schema: 'postclose-step-result/v1', failures: [{ emitter: 123, code: 'X' }], sources: [] },
    { schema: 'postclose-step-result/v1', failures: [], sources: ['UNKNOWN'] },
    { schema: 'postclose-step-result/v1', failures: [], sources: [null] },
    { schema: 'postclose-step-result/v1', failures: [], sources: [], imap_reject: { episode: 'ep80' } },
  ]) {
    fs.writeFileSync(badResFile, JSON.stringify(payload))
    assert.equal(readPostcloseStepResult(badResFile), null)
  }
  assert.deepEqual(
    classifyStepFailure({ phase: 'market-pack-collect', rc: 1, today: '2026-12-23', stepResult: readPostcloseStepResult(badResFile) }),
    { kind: 'COLLECT_FAILED_EXIT_1', retry: false, missingResult: true },
  )
  assert.equal(extractStepSource({ stepResult: { sources: ['MOPS', 'SECTOR'] } }), '')
  assert.equal(extractStepSource({ stepResult: { sources: ['MARKET', 'MOPS'] } }), '')
  assert.equal(extractStepSource({ stepResult: { sources: ['SECTOR'] } }), 'SECTOR')
})

test('review-5 minor 1: non-Error plain object { message: "plain" } preserves legacy message text', (t) => {
  const dir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'postclose-plain-err-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const ctx = createContext({ podcastDir: dir, targetNodeBin: process.execPath, env: {} })
  ctx.activeEpisode = 'ep86'
  ctx.today = '2026-12-31'

  const origReadFileSync = fs.readFileSync
  fs.readFileSync = () => { throw { message: 'plain' } }
  try {
    assert.equal(evaluateFridayPostcloseWindow(ctx, '').output, 'POST_CLOSE_INTAKE_WINDOW_BLOCKED plain')
    assert.equal(wedRecordingFallbackOk('/tmp/nonexistent-pack.json', '2026-12-23').message, '/tmp/nonexistent-pack.json 讀不到：plain')
  } finally {
    fs.readFileSync = origReadFileSync
  }

  const origWriteFileSync = fs.writeFileSync
  const stderrChunks = []
  const origWrite = process.stderr.write.bind(process.stderr)
  fs.writeFileSync = (filePath, ...rest) => {
    if (String(filePath) === ctx.logPath) return origWriteFileSync(filePath, ...rest)
    throw { message: 'plain' }
  }
  process.stderr.write = (chunk) => { stderrChunks.push(String(chunk)); return true }
  try {
    assert.equal(writeWitness(ctx, { status: 'READY', phase: 'complete', exitCode: 0, message: 'msg' }), false)
    assert.equal(recordPostcloseStepResult({ sources: ['MARKET'] }, { [POSTCLOSE_RESULT_FILE_ENV]: path.join(dir, 'result.json') }), false)
  } finally {
    fs.writeFileSync = origWriteFileSync
    process.stderr.write = origWrite
  }
  const log = fs.readFileSync(ctx.logPath, 'utf8')
  assert.match(log, /WRITE_WITNESS_FAILED plain/u)
  assert.doesNotMatch(log, /\[object Object\]/u)
  const stderrText = stderrChunks.join('')
  assert.match(stderrText, /POSTCLOSE_RESULT_WRITE_FAILED plain/u)
  assert.doesNotMatch(stderrText, /\[object Object\]/u)
})
