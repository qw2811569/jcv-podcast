// JP-109: macOS platform wiring for the five shared lanes, Drive 07 and outbound gates.
// Synthetic config/manifest only; no network, Drive, Notion or notification is reached.
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { verifyLaneGate, runTemporaryLane, MAC_MANIFEST } from './run-temporary-vm-lane.mjs'
import { outboundSlotGate, readHostSleepNs } from './lib/outbound-slot-gate.mjs'
import { telegramTransport } from './lib/telegram-transport.mjs'
import { supportsOfficialRelay, fetchViaOfficialRelay, officialRelayDisabled } from './lib/official-vm-transport.mjs'
import { runDriveCandidateCli } from './run-drive-candidate-delivery.mjs'

const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
const mac = { platform: 'darwin', arch: 'arm64', hostname: 'Mac-mini.local' }

function macRepo(t, { config = {}, lane = 'recording-preflight', script = "console.log('ok')" } = {}) {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'jp109-rt-'))
  t.after(() => fs.rmSync(repo, { recursive: true, force: true }))
  const podcastDir = path.join(repo, 'podcast')
  fs.mkdirSync(path.join(podcastDir, 'tools'), { recursive: true }); fs.mkdirSync(path.join(repo, 'deploy'))
  const entry = { 'recording-preflight': 'podcast-recording-preflight.mjs', release: 'podcast-release-trigger.sh' }[lane]
  fs.writeFileSync(path.join(podcastDir, 'tools', entry), script)
  const local = { mode: 'production-macmini', writerHost: 'Mac-mini', recordingNotionWriter: 'claude-app', enabledLanes: [lane], ...config }
  fs.writeFileSync(path.join(repo, '.podcast-local.json'), JSON.stringify(local))
  fs.writeFileSync(path.join(repo, MAC_MANIFEST), JSON.stringify({ schema: 'podcast-vm-runtime/v1', files: [{ path: `podcast/tools/${entry}`, sha256: hash(script) }] }))
  const env = { PODCAST_VM_CONFIG_SHA256: hash(fs.readFileSync(path.join(repo, '.podcast-local.json'))),
    PODCAST_VM_MANIFEST_SHA256: hash(fs.readFileSync(path.join(repo, MAC_MANIFEST))) }
  return { repo, podcastDir, env }
}

test('production-macmini gate: darwin/arm64 writer, Claude-only Notion pin, sealed macOS manifest and config pin', t => {
  const { podcastDir, env } = macRepo(t)
  const gate = verifyLaneGate({ lane: 'recording-preflight', podcastDir, expectedMode: 'production-macmini', env, ...mac })
  assert.equal(gate.ok, true); assert.equal(gate.mode, 'production-macmini')
  assert.throws(() => verifyLaneGate({ lane: 'recording-preflight', podcastDir, expectedMode: 'production-macmini', env, ...mac, platform: 'linux' }), /PLATFORM_MISMATCH/)
  assert.throws(() => verifyLaneGate({ lane: 'recording-preflight', podcastDir, expectedMode: 'production-macmini', env, ...mac, arch: 'x64' }), /PLATFORM_MISMATCH/)
  assert.throws(() => verifyLaneGate({ lane: 'recording-preflight', podcastDir, expectedMode: 'production-macmini', env, ...mac, hostname: 'jcv-dev' }), /WRITER_HOST_MISMATCH/)
  assert.throws(() => verifyLaneGate({ lane: 'recording-preflight', podcastDir, expectedMode: 'production-vm', env, ...mac }), /MODE_MISMATCH/)
  assert.throws(() => verifyLaneGate({ lane: 'recording-preflight', podcastDir, expectedMode: 'production-macmini', env: { ...env, PODCAST_VM_MANIFEST_SHA256: undefined }, ...mac }), /MANIFEST_PIN_REQUIRED/)
  assert.throws(() => verifyLaneGate({ lane: 'recording-preflight', podcastDir, expectedMode: 'production-macmini', env: { ...env, PODCAST_VM_CONFIG_SHA256: '0'.repeat(64) }, ...mac }), /CONFIG_PIN_MISMATCH/)
  const other = macRepo(t, { config: { recordingNotionWriter: 'program' } })
  assert.throws(() => verifyLaneGate({ lane: 'recording-preflight', podcastDir: other.podcastDir, expectedMode: 'production-macmini', env: other.env, ...mac }), /NOTION_WRITER_PIN_REQUIRED/)
})

test('runner: real child gets macOS env (relay disabled); slept or overrun scheduled slot never starts', async t => {
  const out = path.join(os.tmpdir(), `jp109-env-${process.pid}.json`)
  t.after(() => fs.rmSync(out, { force: true }))
  const { podcastDir, env } = macRepo(t, { script: `import fs from 'node:fs'; fs.writeFileSync(${JSON.stringify(out)}, JSON.stringify({ mode: process.env.PODCAST_RUNTIME_MODE, relay: process.env.PODCAST_OFFICIAL_RELAY, desktop: process.env.PODCAST_DISABLE_DESKTOP_ALERT }))` })
  const okGate = () => ({ ok: true })
  const result = await runTemporaryLane({ lane: 'recording-preflight', podcastDir, expectedMode: 'production-macmini', env, ...mac, slotGate: okGate })
  assert.equal(result.status, 'COMMAND_COMPLETED')
  assert.deepEqual(JSON.parse(fs.readFileSync(out, 'utf8')), { mode: 'production-macmini', relay: 'disabled', desktop: '1' })
  fs.rmSync(out)
  const closed = await runTemporaryLane({ lane: 'recording-preflight', podcastDir, expectedMode: 'production-macmini', env, ...mac, slotGate: () => ({ ok: false, reason: 'HOST_SLEPT_SINCE_SLOT' }) })
  assert.deepEqual(closed, { lane: 'recording-preflight', status: 'SLOT_GATE_CLOSED', reason: 'HOST_SLEPT_SINCE_SLOT', exit_code: 0 })
  assert.equal(fs.existsSync(out), false)
})

test('outbound slot gate: manual and non-mac runs pass; scheduled run refuses after sleep, deadline or missing baseline', () => {
  const base = { PODCAST_RUNTIME_MODE: 'production-macmini', PODCAST_SCHEDULER_SLOT: '2026-12-02T15:05:00+08:00',
    PODCAST_OUTBOUND_NOT_AFTER: '2026-12-02T07:35:00.000Z', PODCAST_SCHEDULER_SLEEP_BASELINE_NS: '1000' }
  const now = Date.parse('2026-12-02T07:10:00Z')
  assert.equal(outboundSlotGate({ env: {}, now }).ok, true)
  assert.equal(outboundSlotGate({ env: { PODCAST_RUNTIME_MODE: 'production-macmini' }, now }).scope, 'manual')
  assert.deepEqual(outboundSlotGate({ env: base, now, readSleepNs: () => 1000n }), { ok: true, scope: 'scheduled' })
  assert.equal(outboundSlotGate({ env: base, now, readSleepNs: () => 1000n + 60_000_000n }).reason, 'HOST_SLEPT_SINCE_SLOT')
  assert.equal(outboundSlotGate({ env: base, now: Date.parse('2026-12-02T07:36:00Z'), readSleepNs: () => 1000n }).reason, 'WINDOW_CLOSED')
  assert.equal(outboundSlotGate({ env: { ...base, PODCAST_SCHEDULER_SLEEP_BASELINE_NS: '' }, now }).reason, 'SLEEP_BASELINE_MISSING')
  assert.equal(outboundSlotGate({ env: base, now, readSleepNs: () => null }).reason, 'SLEEP_CLOCK_UNAVAILABLE')
  assert.equal(typeof readHostSleepNs({ env: { PODCAST_PYTHON_BIN: fs.existsSync('/usr/bin/python3') ? '/usr/bin/python3' : 'python3' } }), 'bigint')
})

test('telegram transport: a closed gate returns known-not-sent without calling the network seam', async () => {
  let calls = 0
  const fetchImpl = async () => { calls += 1; return { status: 200, json: async () => ({ ok: true }) } }
  const send = telegramTransport({ credentials: { token: 'synthetic', chat: '1' }, fetchImpl, outboundGate: () => ({ ok: false, reason: 'HOST_SLEPT_SINCE_SLOT' }) })
  assert.deepEqual(await send({ title: 't', body: 'b' }), { outcome: 'failed', channel: 'telegram', error: 'OUTBOUND_GATE_HOST_SLEPT_SINCE_SLOT' })
  assert.equal(calls, 0)
  const open = telegramTransport({ credentials: { token: 'synthetic', chat: '1' }, fetchImpl, outboundGate: () => ({ ok: true }) })
  assert.equal((await open({ title: 't', body: 'b' })).outcome, 'sent')
  assert.equal(calls, 1)
})

test('VM relay is off on the Mac writer: collectors only see direct transport', async () => {
  const url = 'https://www.tpex.org.tw/openapi/v1/tpex_mainboard_daily_close_quotes'
  assert.equal(supportsOfficialRelay(url, { env: {} }), true)
  assert.equal(supportsOfficialRelay(url, { env: { PODCAST_OFFICIAL_RELAY: 'disabled' } }), false)
  assert.equal(supportsOfficialRelay(url, { env: { PODCAST_RUNTIME_MODE: 'production-macmini' } }), false)
  assert.equal(officialRelayDisabled({ PODCAST_RUNTIME_MODE: 'production-macmini' }), true)
  const saved = process.env.PODCAST_OFFICIAL_RELAY
  process.env.PODCAST_OFFICIAL_RELAY = 'disabled'
  try {
    let ran = false
    await assert.rejects(fetchViaOfficialRelay(url, { run: async () => { ran = true; return { stdout: '{}' } } }), /relay disabled/)
    assert.equal(ran, false)
  } finally { if (saved === undefined) delete process.env.PODCAST_OFFICIAL_RELAY; else process.env.PODCAST_OFFICIAL_RELAY = saved }
})

test('Drive 07 macOS contract: offline identity; wrong host, platform or contract location stops before any delivery', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'jp109-07-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const podcastDir = path.join(root, 'podcast'); fs.mkdirSync(podcastDir, { recursive: true }); fs.mkdirSync(path.join(root, 'deploy'))
  const contract = { schema: 'drive-candidate-runtime/v1', profile: 'acceptance', platform: 'darwin-arm64', host: 'Mac-mini',
    identity: { host: 'Mac-mini', platform: 'darwin', machine: 'arm64' }, podcast_dir: podcastDir, candidate_root: path.join(podcastDir, 'data/drive-candidates') }
  const file = path.join(root, 'deploy/drive-candidate-runtime.macmini.json')
  fs.writeFileSync(file, JSON.stringify(contract))
  const argv = ['--runtime-contract', file, '--receipt', path.join(root, 'missing-receipt.json'), '--candidate-root', contract.candidate_root,
    '--episode', 'ep67', '--revision', '2', '--selection', path.join(root, 'missing-selection.json')]
  const good = async () => ({ host: 'Mac-mini', platform: 'darwin', machine: 'arm64' })
  // Identity passes, then the (absent) receipt is read: proves identity is checked first and offline.
  await assert.rejects(runDriveCandidateCli({ argv, readMacIdentity: good }), error => error.code === 'ENOENT' || /CANDIDATE_/u.test(error.message))
  await assert.rejects(runDriveCandidateCli({ argv, readMacIdentity: async () => ({ host: 'jcv-dev', platform: 'darwin', machine: 'arm64' }) }), /FORMAL_HOST_REQUIRED/)
  await assert.rejects(runDriveCandidateCli({ argv, readMacIdentity: async () => ({ host: 'Mac-mini', platform: 'linux', machine: 'x64' }) }), /FORMAL_HOST_REQUIRED/)
  const elsewhere = path.join(root, 'contract-copy.json'); fs.writeFileSync(elsewhere, JSON.stringify(contract))
  await assert.rejects(runDriveCandidateCli({ argv: argv.with(1, elsewhere), readMacIdentity: good }), /FORMAL_RUNTIME_CONTRACT_INVALID/)
  fs.writeFileSync(file, JSON.stringify({ ...contract, identity: { ...contract.identity, machine: 'x86_64' } }))
  await assert.rejects(runDriveCandidateCli({ argv, readMacIdentity: good }), /FORMAL_RUNTIME_CONTRACT_INVALID/)
})
