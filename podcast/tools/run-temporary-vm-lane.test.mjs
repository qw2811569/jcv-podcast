import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { runTemporaryLane, verifyRuntime, reportStartupFailure } from './run-temporary-vm-lane.mjs'

test('real child leaves terminal receipt; tampered source and expired date cannot launch', async t => {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'podcast-vm-'))
  t.after(() => fs.rmSync(repo, { recursive: true, force: true }))
  const podcastDir = path.join(repo, 'podcast')
  fs.mkdirSync(path.join(podcastDir, 'tools'), { recursive: true })
  fs.mkdirSync(path.join(repo, 'deploy'))
  const script = path.join(podcastDir, 'tools/podcast-recording-preflight.mjs')
  const marker = path.join(repo, 'child-fired')
  const source = `import fs from 'node:fs'; fs.writeFileSync(${JSON.stringify(marker)}, 'real-child');`
  fs.writeFileSync(script, source)
  fs.writeFileSync(path.join(repo, '.podcast-local.json'), JSON.stringify({ mode: 'temporary-development-vm', temporaryRuntimeDate: '2026-10-07', enabledLanes: ['recording-preflight'] }))
  const manifest = path.join(repo, 'deploy/vm-runtime-manifest.json')
  const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
  const configSha = hash(fs.readFileSync(path.join(repo, '.podcast-local.json')))
  fs.writeFileSync(manifest, JSON.stringify({ schema: 'podcast-vm-runtime/v1', configuration_sha256: configSha, files: [{ path: 'podcast/tools/podcast-recording-preflight.mjs', sha256: hash(source) }] }))
  const now = new Date('2026-10-07T12:30:00+08:00')
  assert.ok(verifyRuntime(repo))
  const result = await runTemporaryLane({ podcastDir, lane: 'recording-preflight', now })
  assert.equal(result.status, 'COMMAND_COMPLETED')
  assert.equal(fs.readFileSync(marker, 'utf8'), 'real-child')
  const receipt = JSON.parse(fs.readFileSync(path.join(podcastDir, 'data/vm-runtime/recording-preflight/latest.json')))
  assert.equal(receipt.exit_code, 0)
  fs.rmSync(marker)
  assert.equal((await runTemporaryLane({ podcastDir, lane: 'recording-preflight', now: new Date('2026-10-08T00:00:00+08:00') })).status, 'TEMPORARY_RUNTIME_EXPIRED')
  assert.equal(fs.existsSync(marker), false)
  await assert.rejects(runTemporaryLane({ podcastDir, lane: 'cards', now }), /LANE_DISABLED/)
  fs.appendFileSync(script, '\nprocess.exit(0)')
  await assert.rejects(runTemporaryLane({ podcastDir, lane: 'recording-preflight', now }), /VM_RUNTIME_SOURCE_CHANGED/)
  assert.equal(fs.existsSync(marker), false)
  await assert.rejects(runTemporaryLane({ podcastDir, lane: '../bad', now }), /UNKNOWN_LANE/)
})

test('startup failure replaces stale success and alerts before any producer starts', async t => {
  const podcastDir = fs.mkdtempSync(path.join(os.tmpdir(), 'podcast-startup-'))
  t.after(() => fs.rmSync(podcastDir, { recursive: true, force: true }))
  const dir = path.join(podcastDir, 'data/vm-runtime/postclose')
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(path.join(dir, 'latest.json'), '{"status":"COMMAND_COMPLETED"}')
  let calls = 0
  const result = await reportStartupFailure({ podcastDir, lane: 'postclose', notify: async () => { calls++; return { action: 'notified' } } })
  assert.equal(calls, 1)
  assert.equal(result.status, 'START_FAILED')
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'latest.json'))).status, 'START_FAILED')
  assert.equal(result.notification.action, 'notified')
})

test('all recording lanes alert on startup failures; terminal failure does not claim startup', async t => {
  const podcastDir = fs.mkdtempSync(path.join(os.tmpdir(), 'podcast-startup-'))
  t.after(() => fs.rmSync(podcastDir, { recursive: true, force: true }))
  let calls = 0
  const result = await reportStartupFailure({ podcastDir, lane: 'recording-preflight', phase: 'terminal-receipt', notify: async () => { calls++; return { action: 'notified' } } })
  assert.equal(calls, 1)
  assert.equal(result.status, 'TERMINAL_RECEIPT_FAILED')
})
