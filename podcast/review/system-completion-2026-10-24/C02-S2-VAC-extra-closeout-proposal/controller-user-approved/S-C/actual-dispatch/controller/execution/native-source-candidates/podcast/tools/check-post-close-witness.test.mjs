import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import test from 'node:test'
import { prepareCalendarSourceBinding } from './lib/calendar-source-binding.mjs'
import { makeCalendarSourceBindingFixture } from './testlib/calendar-source-binding-fixture.mjs'

const CHECKER = path.join(import.meta.dirname, 'check-post-close-witness.mjs')

function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`)
}

function allowedWitness(overrides = {}) {
  return {
    schema_version: 'post-close-operational-witness/v1',
    run_id: '20260902T070103Z-57804',
    started_at: '2026-09-02T07:01:03Z',
    updated_at: '2026-09-02T07:03:08.485076Z',
    status: 'RECORDING_DATA_READY_RELEASE_BLOCKED',
    phase: 'release-best-effort',
    exit_code: 0,
    episode: 'auto',
    node_path: '/fixture/node',
    node_version: 'v24.13.1',
    recording_lane_exit_code: 3,
    release_lane_exit_code: 1,
    strategy_evaluation_exit_code: 0,
    message: '錄音資料已就緒；release producer 未完成',
    log_path: '/fixture/post-close.log',
    ...overrides,
  }
}

function makeFixture(t, overrides = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'post-close-witness-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  writeJson(path.join(root, 'episode-registry.json'), {
    schema_version: 1,
    active_episode: 'ep51',
    episodes: {
      ep51: {
        episode: 51,
        air_date: '2026-09-02',
        weekday: 'wed',
        slot_type: 'wed',
        previous_published_episode: 'ep50',
        status: 'in_production',
        exception: null,
      },
    },
  })
  writeJson(path.join(root, '.tmp/post-close/latest.json'), allowedWitness(overrides))
  return root
}

function check(root, episode = 'ep51') {
  return spawnSync(process.execPath, [
    CHECKER,
    '--episode', episode,
    '--check',
    '--podcast-dir', root,
  ], { encoding: 'utf8' })
}

test('current allowed blocked-release witness 代表錄音資料已就緒，可供研究 brief 使用', (t) => {
  const child = check(makeFixture(t))
  assert.equal(child.status, 0, `${child.stdout}${child.stderr}`)
  assert.match(
    child.stdout,
    /POST_CLOSE_WITNESS_PASS ep51 air_date=2026-09-02 status=RECORDING_DATA_READY_RELEASE_BLOCKED recording_lane_exit_code=3/u,
  )
})

test('negative：status 必須 exact enum，不能被含 READY 的惡意字串騙過', (t) => {
  const child = check(makeFixture(t, {
    status: 'NOT_READY_BUT_CONTAINS_READY',
    phase: 'complete',
  }))
  assert.equal(child.status, 1)
  assert.match(child.stderr, /POST_CLOSE_WITNESS_BLOCKED status 只能是 READY 或 RECORDING_DATA_READY_RELEASE_BLOCKED/u)
})

test('negative：started_at 換算 Asia\/Taipei 後必須等於 active air_date', (t) => {
  const child = check(makeFixture(t, { started_at: '2026-09-01T15:59:59Z' }))
  assert.equal(child.status, 1)
  assert.match(
    child.stderr,
    /POST_CLOSE_WITNESS_BLOCKED started_at Asia\/Taipei 日期漂移：active air_date=2026-09-02 witness=2026-09-01/u,
  )
})

test('negative：recording lane 只有 0 或 3 表示錄音資料已就緒', (t) => {
  const child = check(makeFixture(t, { recording_lane_exit_code: 9 }))
  assert.equal(child.status, 1)
  assert.match(child.stderr, /POST_CLOSE_WITNESS_BLOCKED recording_lane_exit_code 只能是 0 或 3/u)
})

test('negative：overall exit_code 非 0 即使 status 寫 READY 也 BLOCK', (t) => {
  const child = check(makeFixture(t, {
    status: 'READY',
    phase: 'complete',
    exit_code: 1,
    recording_lane_exit_code: 0,
  }))
  assert.equal(child.status, 1)
  assert.match(child.stderr, /POST_CLOSE_WITNESS_BLOCKED exit_code 必須是 0/u)
})

test('negative：schema_version、未知欄位或 status-phase 語意不合即 BLOCK', (t) => {
  let child = check(makeFixture(t, { schema_version: 'post-close-operational-witness/v0' }))
  assert.equal(child.status, 1)
  assert.match(child.stderr, /POST_CLOSE_WITNESS_BLOCKED schema_version/u)

  child = check(makeFixture(t, { ready_hint: 'READY' }))
  assert.equal(child.status, 1)
  assert.match(child.stderr, /POST_CLOSE_WITNESS_BLOCKED witness schema 有未知欄位：ready_hint/u)

  child = check(makeFixture(t, { status: 'READY', phase: 'release-best-effort' }))
  assert.equal(child.status, 1)
  assert.match(child.stderr, /POST_CLOSE_WITNESS_BLOCKED status=READY 時 phase 必須是 complete/u)
})

test('negative：CLI episode 必須等於 registry active_episode', (t) => {
  const child = check(makeFixture(t), 'ep52')
  assert.equal(child.status, 1)
  assert.match(child.stderr, /POST_CLOSE_WITNESS_BLOCKED 只允許 active_episode：requested=ep52 active=ep51/u)
})

function boundFixture(t) {
  const fixture = makeCalendarSourceBindingFixture(path.resolve(import.meta.dirname, '../..'))
  t.after(fixture.cleanup)
  const made = prepareCalendarSourceBinding({
    podcastDir: fixture.root,
    requestPath: fixture.requestPath,
    expectedSha256: fixture.expectedSha256,
    write: true,
    clock: () => new Date('2026-10-24T06:30:00Z'),
  })
  return { fixture, descriptor: made.descriptor }
}

function writerPayload(overrides = {}) {
  return Buffer.from(`${JSON.stringify(allowedWitness({
    run_id: '20261024T063000Z-1234',
    started_at: '2026-10-30T07:30:00Z',
    updated_at: '2026-10-30T07:30:01Z',
    status: 'RUNNING', phase: 'preflight', exit_code: 0,
    recording_lane_exit_code: -1, release_lane_exit_code: -1,
    strategy_evaluation_exit_code: -1,
    ...overrides,
  }), null, 2)}\n`)
}

function writeBound(root, descriptor, payload, alert = 0) {
  return spawnSync(process.execPath, [CHECKER,
    '--write-witness', 'post-close', '--alert', String(alert),
    '--podcast-root', root, '--calendar-source-episode', 'ep68',
    '--selection-date', '2026-10-30', '--calendar-source-json', JSON.stringify(descriptor),
  ], { input: payload, encoding: 'utf8' })
}

test('bound writer publishes raw bytes to each fixed target with an own calendar companion', (t) => {
  const { fixture, descriptor } = boundFixture(t)
  const payload = writerPayload()
  const child = writeBound(fixture.root, descriptor, payload)
  assert.equal(child.status, 0, child.stderr)
  for (const relative of [
    '.tmp/post-close/runs/20261024T063000Z-1234.json',
    '.tmp/post-close/latest.json',
  ]) {
    assert.deepEqual(fs.readFileSync(path.join(fixture.root, relative)), payload)
    const companion = JSON.parse(fs.readFileSync(path.join(fixture.root, `${relative}.calendar-source.json`)))
    assert.equal(companion.artifact_ref.path, relative)
    assert.equal(companion.artifact_ref.bytes, payload.length)
    assert.equal(companion.binding_ref.sha256, descriptor.binding_ref.sha256)
    assert.equal(companion.episode, 'ep68')
    assert.equal(companion.date, '2026-10-30')
  }
})

test('bound writer source drift is critical and causes zero next-target mutation', (t) => {
  const { fixture, descriptor } = boundFixture(t)
  fs.appendFileSync(path.join(fixture.root, fixture.request.inputs.twse_text.path), 'drift')
  const child = writeBound(fixture.root, descriptor, writerPayload())
  assert.equal(child.status, 2)
  assert.match(child.stderr, /code=REF_DRIFT critical=true/u)
  assert.equal(fs.existsSync(path.join(fixture.root, '.tmp/post-close/latest.json')), false)
  assert.equal(fs.existsSync(path.join(fixture.root, '.tmp/post-close/runs/20261024T063000Z-1234.json')), false)
})

test('bound writer rejects duplicate JSON authority and non-literal alert without writes', (t) => {
  const { fixture, descriptor } = boundFixture(t)
  const duplicate = Buffer.from(writerPayload().toString().replace('"status": "RUNNING",', '"status": "RUNNING",\n  "status": "READY",'))
  const child = writeBound(fixture.root, descriptor, duplicate)
  assert.equal(child.status, 1)
  assert.match(child.stderr, /重複 key：status/u)
  assert.equal(fs.existsSync(path.join(fixture.root, '.tmp/post-close/latest.json')), false)
  const coerced = spawnSync(process.execPath, [CHECKER,
    '--write-witness', 'post-close', '--alert', '1.0',
    '--podcast-root', fixture.root, '--calendar-source-episode', 'ep68',
    '--selection-date', '2026-10-30', '--calendar-source-json', JSON.stringify(descriptor),
  ], { input: writerPayload(), encoding: 'utf8' })
  assert.equal(coerced.status, 1)
  assert.match(coerced.stderr, /字面 0 或 1/u)
})

test('bound writer uses fatal UTF-8 decoding while accepting a literal replacement character', (t) => {
  const { fixture, descriptor } = boundFixture(t)
  const invalid = writeBound(fixture.root, descriptor, Buffer.from([0xc3, 0x28]))
  assert.equal(invalid.status, 1)
  assert.match(invalid.stderr, /必須是有效 UTF-8/u)

  const payload = writerPayload({ message: '合法文字：\uFFFD' })
  const accepted = writeBound(fixture.root, descriptor, payload)
  assert.equal(accepted.status, 0, accepted.stderr)
  assert.deepEqual(fs.readFileSync(path.join(fixture.root, '.tmp/post-close/latest.json')), payload)
})

test('READY writer rejects a recording exit code that its reader cannot consume', (t) => {
  const { fixture, descriptor } = boundFixture(t)
  const child = writeBound(fixture.root, descriptor, writerPayload({ status: 'READY', phase: 'complete' }))
  assert.equal(child.status, 1)
  assert.match(child.stderr, /READY phase\/exit\/recording 語意不合法/u)
  assert.equal(fs.existsSync(path.join(fixture.root, '.tmp/post-close/latest.json')), false)
})

test('bound writer publishes the checked final companion triple and passes the bound ready reader', (t) => {
  const { fixture, descriptor } = boundFixture(t)
  const payload = writerPayload({ status: 'READY', phase: 'complete', recording_lane_exit_code: 0 })
  const child = writeBound(fixture.root, descriptor, payload)
  assert.equal(child.status, 0, child.stderr)
  const relative = '.tmp/post-close/latest.json'
  const companion = JSON.parse(fs.readFileSync(path.join(fixture.root, `${relative}.calendar-source.json`)))
  assert.equal(companion.artifact_ref.path, relative)
  assert.equal(companion.artifact_ref.bytes, payload.length)
  const checked = spawnSync(process.execPath, [CHECKER, '--check', '--episode', 'ep68', '--podcast-dir', fixture.root,
    '--podcast-root', fixture.root, '--calendar-source-episode', 'ep68', '--selection-date', '2026-10-30',
    '--calendar-source-json', JSON.stringify(descriptor)], { encoding: 'utf8' })
  assert.equal(checked.status, 0, checked.stderr)
  assert.match(checked.stdout, /POST_CLOSE_WITNESS_PASS ep68/u)
})
