// Shared boundary guard runs in fast CI and isolated core via this selected suite.
import './runtime-source-policy.test.mjs'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { runTemporaryLane, verifyRuntime, reportStartupFailure, lanes, verifyLaneGate, startupFailureAction } from './run-temporary-vm-lane.mjs'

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
  await assert.rejects(runTemporaryLane({ podcastDir, lane: 'release', now }), /LANE_DISABLED/)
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

// Formal runtime (2026-10-09 handoff): no date gate, but only the configured writer host may produce,
// and that host pins its own config SHA (the repo manifest carries the development config).
test('production-vm mode runs on the writer host only, with its own config pin', async t => {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'podcast-vm-prod-'))
  t.after(() => fs.rmSync(repo, { recursive: true, force: true }))
  const podcastDir = path.join(repo, 'podcast')
  fs.mkdirSync(path.join(podcastDir, 'tools'), { recursive: true })
  fs.mkdirSync(path.join(repo, 'deploy'))
  const marker = path.join(repo, 'child-fired')
  const source = `import fs from 'node:fs'; fs.writeFileSync(${JSON.stringify(marker)}, 'real-child');`
  fs.writeFileSync(path.join(podcastDir, 'tools/podcast-recording-preflight.mjs'), source)
  const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
  const writeConfig = config => { fs.writeFileSync(path.join(repo, '.podcast-local.json'), JSON.stringify(config)); return hash(fs.readFileSync(path.join(repo, '.podcast-local.json'))) }
  const configSha = writeConfig({ mode: 'production-vm', writerHost: 'Mac-mini', enabledLanes: ['recording-preflight', 'mainline-weekly'] })
  const manifestBytes = JSON.stringify({ schema: 'podcast-vm-runtime/v1', configuration_sha256: 'd'.repeat(64),
    files: [{ path: 'podcast/tools/podcast-recording-preflight.mjs', sha256: hash(source) }] })
  fs.writeFileSync(path.join(repo, 'deploy/vm-runtime-manifest.json'), manifestBytes)
  const env = { PODCAST_VM_MANIFEST_SHA256: hash(manifestBytes), PODCAST_VM_CONFIG_SHA256: configSha }
  const now = new Date('2026-10-13T18:30:00+08:00')
  const run = (options = {}) => runTemporaryLane({ podcastDir, lane: 'recording-preflight', now, hostname: 'Mac-mini.local', env, expectedMode: 'production-vm', ...options })
  const result = await run()
  assert.equal(result.status, 'COMMAND_COMPLETED')
  assert.equal(fs.readFileSync(marker, 'utf8'), 'real-child')
  fs.rmSync(marker)
  await assert.rejects(run({ hostname: 'jcv-code-dev.asia-east1-b.c.example.internal' }), /VM_RUNTIME_WRITER_HOST_MISMATCH/)
  await assert.rejects(run({ hostname: 'jcv-dev' }), /VM_RUNTIME_WRITER_HOST_MISMATCH/)
  await assert.rejects(run({ env: { PODCAST_VM_MANIFEST_SHA256: env.PODCAST_VM_MANIFEST_SHA256 } }), /VM_RUNTIME_CONFIG_PIN/)
  await assert.rejects(run({ env: { ...env, PODCAST_VM_CONFIG_SHA256: 'e'.repeat(64) } }), /VM_RUNTIME_CONFIG_PIN/)
  await assert.rejects(run({ env: { PODCAST_VM_CONFIG_SHA256: configSha } }), /VM_RUNTIME_MANIFEST_PIN/)
  fs.writeFileSync(path.join(podcastDir, 'tools/run-research-mainline-weekly.mjs'), 'process.exitCode = 78')
  const blocked = await run({ lane: 'mainline-weekly' })
  assert.equal(blocked.status, 'COMMAND_FAILED')
  assert.equal(blocked.diagnostic, 'BLOCKED')
  const receipt = path.join(podcastDir, 'data/vm-runtime/mainline-weekly/latest.json')
  assert.deepEqual(JSON.parse(fs.readFileSync(receipt)), blocked)
  const hostless = writeConfig({ mode: 'production-vm', enabledLanes: ['recording-preflight'] })
  await assert.rejects(run({ env: { ...env, PODCAST_VM_CONFIG_SHA256: hostless } }), /VM_RUNTIME_WRITER_HOST/)
  assert.equal(fs.existsSync(marker), false, 'no producer starts when any gate fails')
})

test('mainline-weekly is a Mac-only lane with a candidate LaunchAgent', () => {
  assert.deepEqual(lanes['mainline-weekly'], ['run-research-mainline-weekly.mjs'])
  const deploy = path.resolve(import.meta.dirname, '../../deploy')
  assert.ok(fs.statSync(path.join(deploy, 'mainline-weekly/local.jcv.podcast.mainline-weekly.plist')).isFile())
  assert.equal(fs.existsSync(path.join(deploy, 'systemd-user/jcv-podcast-today-mainline-weekly.timer')), false)
})

test('formal systemd units cover every VM lane, point each timer at its own service and never self-expire', () => {
  const vmLanes = Object.keys(lanes).filter(lane => lane !== 'mainline-weekly')
  const dir = path.join(import.meta.dirname, '../../deploy/systemd-user-formal')
  const names = fs.readdirSync(dir).sort()
  assert.deepEqual(names, ['jcv-podcast@.service', 'jcv-podcast-lane-health.service', 'jcv-podcast-lane-health.timer', 'jcv-podcast-drive-receive.service', 'jcv-podcast-drive-receive.timer', 'jcv-podcast-postrecord.service', 'jcv-podcast-postrecord.timer', 'jcv-podcast-transcript-drive.service', 'jcv-podcast-transcript-drive.timer', ...vmLanes.map(lane => `jcv-podcast-${lane}.timer`)].sort())
  const service = fs.readFileSync(path.join(dir, 'jcv-podcast@.service'), 'utf8')
  assert.match(service, /ExecStart=\S+\/node \S+\/podcast\/tools\/run-temporary-vm-lane\.mjs --mode production-vm %i/u)
  for (const lane of vmLanes) {
    const timer = fs.readFileSync(path.join(dir, `jcv-podcast-${lane}.timer`), 'utf8')
    assert.match(timer, new RegExp(`^Unit=jcv-podcast@${lane}\\.service$`, 'mu'), lane)
    assert.match(timer, /^(OnCalendar|OnUnitActiveSec)=/mu, lane)
    assert.doesNotMatch(timer, /today|20\d\d-\d\d-\d\d/u, `${lane} 不得綁臨時日期`)
  }
  const receiveTimer = fs.readFileSync(path.join(dir, 'jcv-podcast-drive-receive.timer'), 'utf8')
  assert.match(receiveTimer, /^Unit=jcv-podcast-drive-receive\.service$/mu)
  assert.match(receiveTimer, /^OnCalendar=/mu)
  assert.doesNotMatch(receiveTimer, /today|20\d\d-\d\d-\d\d/u)
  const postrecordTimer = fs.readFileSync(path.join(dir, 'jcv-podcast-postrecord.timer'), 'utf8')
  assert.match(postrecordTimer, /^Unit=jcv-podcast-postrecord\.service$/mu)
  assert.match(postrecordTimer, /^Persistent=false$/mu)
  const postrecordService = fs.readFileSync(path.join(dir, 'jcv-podcast-postrecord.service'), 'utf8')
  assert.match(postrecordService, /ExecStart=\/usr\/bin\/python3 \S+\/run-postrecord-transcript\.py --tick/u)
  for (const directive of ['Type=oneshot', 'TimeoutStartSec=7500', 'KillMode=control-group', 'Nice=10', 'CPUQuota=400%', 'MemoryMax=8G']) {
    assert.ok(postrecordService.split('\n').includes(directive), directive)
  }
  assert.equal(names.some(name => name.includes('expire')), false)
})

test('daily Drive transcript unit is separate, pinned to 06:00 Taipei and disabled by default', () => {
  const dir = path.join(import.meta.dirname, '../../deploy/systemd-user-formal')
  const timer = fs.readFileSync(path.join(dir, 'jcv-podcast-transcript-drive.timer'), 'utf8')
  assert.match(timer, /^Unit=jcv-podcast-transcript-drive\.service$/mu)
  assert.match(timer, /^OnCalendar=\*-\*-\* 06:00:00 Asia\/Taipei$/mu)
  assert.match(timer, /^Persistent=false$/mu)
  const service = fs.readFileSync(path.join(dir, 'jcv-podcast-transcript-drive.service'), 'utf8')
  assert.match(service, /ExecStart=\/usr\/bin\/python3 \S+\/run-postrecord-drive\.py --tick/u)
  for (const directive of ['Type=oneshot', 'TimeoutStartSec=21600', 'KillMode=control-group', 'CPUQuota=400%', 'MemoryMax=8G']) {
    assert.ok(service.split('\n').includes(directive), directive)
  }
  const config = JSON.parse(fs.readFileSync(path.join(dir, '../postrecord-drive.example.json'), 'utf8')).postrecord_drive
  assert.equal(config.enabled, false)
  assert.equal(config.first_auto_episode, 71)
  assert.equal(config.cache_folder_id, '1ltyzc0kflbXpT1b-7QyjGjf63-IfLfUQ')
})

// Codex formal-runner review: the unit states the mode it expects, a non-writer host refuses before
// any pin check and stays silent (no alert, no receipt over that host's own state).
test('unit mode must match the config; non-writer hosts refuse first and silently; gate check spawns nothing', async t => {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'podcast-vm-mode-'))
  t.after(() => fs.rmSync(repo, { recursive: true, force: true }))
  const podcastDir = path.join(repo, 'podcast')
  fs.mkdirSync(path.join(podcastDir, 'tools'), { recursive: true })
  fs.mkdirSync(path.join(repo, 'deploy'))
  const marker = path.join(repo, 'child-fired')
  const source = `import fs from 'node:fs'; fs.writeFileSync(${JSON.stringify(marker)}, 'real-child');`
  fs.writeFileSync(path.join(podcastDir, 'tools/podcast-recording-preflight.mjs'), source)
  const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
  const writeConfig = config => { fs.writeFileSync(path.join(repo, '.podcast-local.json'), JSON.stringify(config)); return hash(fs.readFileSync(path.join(repo, '.podcast-local.json'))) }
  const temporarySha = writeConfig({ mode: 'temporary-development-vm', temporaryRuntimeDate: '2026-10-13', enabledLanes: ['recording-preflight'] })
  const manifestBytes = JSON.stringify({ schema: 'podcast-vm-runtime/v1', configuration_sha256: temporarySha,
    files: [{ path: 'podcast/tools/podcast-recording-preflight.mjs', sha256: hash(source) }] })
  fs.writeFileSync(path.join(repo, 'deploy/vm-runtime-manifest.json'), manifestBytes)
  const now = new Date('2026-10-13T18:30:00+08:00')
  const host = 'Mac-mini.local'
  // A formal unit on a host still carrying a temporary config must not fall back to the temporary path.
  await assert.rejects(runTemporaryLane({ podcastDir, lane: 'recording-preflight', now, hostname: host, env: {}, expectedMode: 'production-vm' }), /VM_RUNTIME_MODE_MISMATCH/)
  const productionSha = writeConfig({ mode: 'production-vm', writerHost: 'Mac-mini', enabledLanes: ['recording-preflight'] })
  // A temporary unit must not run a production config either.
  await assert.rejects(runTemporaryLane({ podcastDir, lane: 'recording-preflight', now, hostname: host, env: {} }), /VM_RUNTIME_MODE_MISMATCH/)
  // Wrong host is refused before (and regardless of) the pins.
  await assert.rejects(runTemporaryLane({ podcastDir, lane: 'recording-preflight', now, hostname: 'jcv-dev', env: {}, expectedMode: 'production-vm' }), /VM_RUNTIME_WRITER_HOST_MISMATCH/)
  await assert.rejects(runTemporaryLane({ podcastDir, lane: 'recording-preflight', now, hostname: 'jcv-code-dev.x', env: {}, expectedMode: 'production-vm' }), /VM_RUNTIME_WRITER_HOST_MISMATCH/)
  assert.equal(startupFailureAction(Error('VM_RUNTIME_WRITER_HOST_MISMATCH')), 'silent')
  assert.equal(startupFailureAction(Error('VM_RUNTIME_MODE_MISMATCH')), 'silent')
  assert.equal(startupFailureAction(Error('VM_RUNTIME_MANIFEST_PIN_MISMATCH')), 'report')
  // Read-only acceptance gate: same checks as a launch, never starts the producer.
  const env = { PODCAST_VM_MANIFEST_SHA256: hash(manifestBytes), PODCAST_VM_CONFIG_SHA256: productionSha }
  const gate = verifyLaneGate({ podcastDir, lane: 'recording-preflight', hostname: host, env, expectedMode: 'production-vm', now })
  assert.deepEqual([gate.ok, gate.mode, gate.writer_host, gate.manifest_sha256], [true, 'production-vm', 'Mac-mini', hash(manifestBytes)])
  assert.equal(fs.existsSync(marker), false)
  assert.equal(fs.existsSync(path.join(podcastDir, 'data/vm-runtime')), false, 'a gate check writes no receipt')
})

test('G7: remaining lane commands and install sources exclude all retired schedules', () => {
  assert.deepEqual(Object.keys(lanes), ['postclose', 'release', 'mainline-weekly', 'mainline-deadline', 'biaotai-preview', 'recording-preflight'])
  const root = path.resolve(import.meta.dirname, '../..')
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'deploy/vm-runtime-manifest.json')))
  const config = JSON.parse(fs.readFileSync(path.join(root, 'deploy/podcast-local.production.example.json')))
  const expire = fs.readFileSync(path.join(root, 'deploy/systemd-user/jcv-podcast-today-expire.service'), 'utf8')
  for (const lane of ['author', 'recording-refresh', 'recording-deadline']) {
    assert.equal(config.enabledLanes.includes(lane), false)
    assert.equal(expire.includes(`jcv-podcast-today-${lane}.timer`), false)
    for (const [dir, prefix] of [['systemd-user-formal', 'jcv-podcast-'], ['systemd-user', 'jcv-podcast-today-']]) {
      for (const suffix of ['timer', 'service']) {
        const rel = `deploy/${dir}/${prefix}${lane}.${suffix}`
        assert.equal(fs.existsSync(path.join(root, rel)), false, rel)
        assert.equal(manifest.files.some(row => row.path === rel), false, rel)
      }
    }
    assert.equal(fs.existsSync(path.join(import.meta.dirname, `com.jiucai.podcast.${lane}.plist`)), false)
  }
  for (const name of ['podcast-friday-author-trigger.sh', 'podcast-recording-deadline.mjs', 'refresh-recording-market-pack.mjs', 'check-recording-refresh-scheduler.mjs']) {
    const rel = `podcast/tools/${name}`
    assert.equal(fs.existsSync(path.join(root, rel)), false, rel)
    assert.equal(manifest.files.some(row => row.path === rel), false, rel)
  }
})

test('G7: retired service instances fail before config access, producer launch or runtime writes', async t => {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'retired-podcast-lanes-'))
  t.after(() => fs.rmSync(repo, { recursive: true, force: true }))
  const podcastDir = path.join(repo, 'podcast')
  for (const lane of ['author', 'recording-refresh', 'recording-deadline']) {
    assert.throws(() => verifyLaneGate({ lane, podcastDir }), /VM_RUNTIME_UNKNOWN_LANE/)
    await assert.rejects(runTemporaryLane({ lane, podcastDir, notify: () => assert.fail('retired lane must not notify') }), /VM_RUNTIME_UNKNOWN_LANE/)
  }
  assert.deepEqual(fs.readdirSync(repo), [])
})

// CD probes the local.jcv.podcast.* jobs. The audit also registers the
// separately versioned jcv-podcast-* jobs, even with no receipts or logs.
function retainedLaunchAgents(root) {
  return JSON.parse(execFileSync('python3', ['-I', '-B', '-c', `
import json, runpy, tempfile
from pathlib import Path

labels = list(runpy.run_path('deploy/cd/release.py')['LAUNCHD_LANE_JOBS'])
# A candidate is documented before installation. CD requires its jobs to be loaded.
for key in ${JSON.stringify(Object.keys(lanes))}:
    label = 'local.jcv.podcast.' + key
    if label not in labels and (Path('deploy') / key / (label + '.plist')).is_file():
        labels.append(label)
check = runpy.run_path('podcast/tools/prod-check.py')
with tempfile.TemporaryDirectory() as tmp:
    empty = Path(tmp)
    audit = check['Audit'](empty, empty, empty, check['timestamp']('2026-01-02T00:00:00+08:00'))
    audit.run(empty / 'registry.json')
lanes = {label.removeprefix('local.jcv.podcast.') for label in labels}
standalone = ['jcv-podcast-' + key for key in audit.lanes if key not in lanes]
print(json.dumps([label + '.plist' for label in [*labels, *standalone]]))
`], { cwd: root, encoding: 'utf8' }))
}

function checkRestoreSchedules(restore, expected) {
  const retired = /\b(?:author|recording-refresh|recording-deadline)\b/i
  const commandOrTable = /^ {4}|\t|\||\b(?:systemctl|launchctl|node|bash|sh)\b|--(?:verify-only|lane)/
  const listed = []
  let section = ''
  let fenced = false
  for (const line of restore.split(/\r?\n/)) {
    if (/^\s*(?:```|~~~)/.test(line)) fenced = !fenced
    if (!fenced && /^ {0,3}#{1,2}\s/.test(line)) section = line.trim()
    // Only historical prose may mention retired jobs, never a command or table.
    const history = /^## 舊 VM 時代（已停用[，）]/.test(section)
    const inlineCommand = [...line.matchAll(/`([^`]+)`/g)].some(([, code]) => /\s/.test(code) && retired.test(code))
    if (!history || fenced || inlineCommand || commandOrTable.test(line)) assert.doesNotMatch(line, retired)
    if (fenced || !/^## launchd\b/i.test(section) || !line.includes('|')) continue
    const cell = line.trim().replace(/^\|/, '').split('|')[0].trim()
    if (cell === 'LaunchAgent 檔名' || /^:?-+:?$/.test(cell)) continue
    listed.push(cell.replace(/^`(.*)`$/, '$1'))
  }
  assert.deepEqual(listed.sort(), expected.toSorted())
}

test('G7: restore tables match retained LaunchAgents and exclude retired schedules', () => {
  const root = path.resolve(import.meta.dirname, '../..')
  const restore = fs.readFileSync(path.join(root, 'docs/ops/RESTORE.md'), 'utf8')
  checkRestoreSchedules(restore, retainedLaunchAgents(root))
})

test('G7: restore rejects missing, extra or duplicate jobs and retired instructions', () => {
  const row = '| `example.plist` | job |'
  const history = '## 舊 VM 時代（已停用，僅供查歷史）'
  const check = text => checkRestoreSchedules('## launchd 排程與日誌\n' + text, ['example.plist'])
  check([row, history, '舊 `author`、`recording-refresh` 已停用'].join('\n'))
  for (const text of [
    '', row + '\n' + row, row + '\n| unexpected.plist | job |',
    row + '\n' + history + '\n| `local.jcv.podcast.author.plist` | job |',
    row + '\n' + history + '\n`./run recording-refresh`',
    'systemctl --user enable jcv-podcast-today-author.timer\n' + row,
    row + '\n' + history + '\nlaunchctl start local.jcv.podcast.recording-refresh',
    row + '\n' + history + '\n## 復原\n--verify-only recording-deadline'
  ]) {
    assert.throws(() => check(text), assert.AssertionError)
  }
})

test('G15: retired cards/mainline-preflight have no unit, plist, manifest or dispatch install source', async t => {
  const repo = path.resolve(import.meta.dirname, '../..')
  const manifest = JSON.parse(fs.readFileSync(path.join(repo, 'deploy/vm-runtime-manifest.json')))
  const config = JSON.parse(fs.readFileSync(path.join(repo, 'deploy/podcast-local.production.example.json')))
  const expire = fs.readFileSync(path.join(repo, 'deploy/systemd-user/jcv-podcast-today-expire.service'), 'utf8')
  for (const lane of ['cards', 'mainline-preflight']) {
    assert.equal(Object.hasOwn(lanes, lane), false)
    assert.equal(config.enabledLanes.includes(lane), false)
    assert.equal(expire.includes(`jcv-podcast-today-${lane}.timer`), false)
    for (const [dir, prefix] of [['systemd-user-formal', 'jcv-podcast-'], ['systemd-user', 'jcv-podcast-today-']]) {
      const relative = `deploy/${dir}/${prefix}${lane}.timer`
      assert.equal(fs.existsSync(path.join(repo, relative)), false)
      assert.equal(manifest.files.some(row => row.path === relative), false)
    }
    assert.equal(fs.existsSync(path.join(import.meta.dirname, `com.jiucai.podcast.${lane}.plist`)), false)
    await assert.rejects(runTemporaryLane({ lane, podcastDir: '/nonexistent-g15-no-config', notify: () => assert.fail('retired path') }), /UNKNOWN_LANE/)
  }
  for (const name of ['podcast-card-trigger.sh', 'podcast-mainline-preflight-trigger.sh']) assert.equal(manifest.files.some(row => row.path === 'podcast/tools/' + name), false)
})

test('JP-131 verifyRuntime ignores missing/created/updated tpex-corporate-actions.live.json but rejects tampered base', t => {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'podcast-vm-tpex-live-'))
  t.after(() => fs.rmSync(repo, { recursive: true, force: true }))
  const dataDir = path.join(repo, 'podcast/data')
  fs.mkdirSync(dataDir, { recursive: true })
  fs.mkdirSync(path.join(repo, 'deploy'), { recursive: true })
  const basePath = path.join(dataDir, 'tpex-corporate-actions.json')
  const livePath = path.join(dataDir, 'tpex-corporate-actions.live.json')
  const baseBytes = JSON.stringify({ windows: [], events: {} })
  fs.writeFileSync(basePath, baseBytes)
  const cfgPath = path.join(repo, '.podcast-local.json')
  fs.writeFileSync(cfgPath, JSON.stringify({ mode: 'temporary-development-vm', temporaryRuntimeDate: '2026-10-07', enabledLanes: ['mainline-weekly'] }))
  const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
  fs.writeFileSync(path.join(repo, 'deploy/vm-runtime-manifest.json'), JSON.stringify({
    schema: 'podcast-vm-runtime/v1',
    configuration_sha256: hash(fs.readFileSync(cfgPath)),
    files: [{ path: 'podcast/data/tpex-corporate-actions.json', sha256: hash(baseBytes) }],
  }))
  // 1) live absent
  assert.ok(verifyRuntime(repo))
  // 2) live created
  fs.writeFileSync(livePath, JSON.stringify({ windows: [], events: { '9999': [] } }))
  assert.ok(verifyRuntime(repo))
  // 3) live updated
  fs.writeFileSync(livePath, JSON.stringify({ windows: [{ from: '2026-11-01', to: '2026-11-06', source: 'exDailyQ' }], events: {} }))
  assert.ok(verifyRuntime(repo))
  // 4) base tampered -> must fail
  fs.writeFileSync(basePath, JSON.stringify({ windows: [], events: { '9999': [] } }))
  assert.throws(() => verifyRuntime(repo), /VM_RUNTIME_SOURCE_CHANGED podcast\/data\/tpex-corporate-actions\.json/)
})
