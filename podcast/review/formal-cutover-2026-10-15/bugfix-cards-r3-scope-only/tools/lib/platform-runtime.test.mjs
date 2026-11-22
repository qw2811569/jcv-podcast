// Linux 暫時運行的程序外見證：真 statfs、真 flock、真 bash trigger＋假 Node。不送任何真通知。
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn, spawnSync } from 'node:child_process'
import { setTimeout as delay } from 'node:timers/promises'
import { probeReleaseProducerLock, scratchTempDir } from './platform-runtime.mjs'
import { diskSpaceSnapshot } from './podcast-disk-space.mjs'

const TOOLS = path.resolve(import.meta.dirname, '..')
const linux = process.platform === 'linux'
const NO_ALERT_ENV = { PODCAST_DISABLE_DESKTOP_ALERT: '1', PODCAST_DISABLE_TELEGRAM_ALERT: '1' }

function tempRoot(t, prefix) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), prefix)))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  return root
}

// 用另一個真程序握住 flock，直到 release 檔出現；回傳時鎖已確定拿到。
async function holdLock(t, lock) {
  const ready = `${lock}.held`
  const child = spawn('/usr/bin/flock', ['-n', lock, '/bin/sh', '-c', `touch '${ready}'; while [ ! -e '${lock}.release' ]; do sleep 0.05; done`],
    { stdio: 'ignore', detached: true })
  const done = new Promise(resolve => child.on('close', resolve))
  // holder 一定在暫存目錄刪掉之前收掉：失敗路徑直接 kill 整個 group，不靠寫 release 檔。
  const stop = async () => { try { fs.writeFileSync(`${lock}.release`, '') } catch { try { process.kill(-child.pid, 'SIGKILL') } catch {} } await done }
  t.after(stop)
  for (let i = 0; i < 200 && !fs.existsSync(ready); i++) await delay(10)
  assert.ok(fs.existsSync(ready), 'holder 沒拿到鎖')
  return stop
}

test('暫存區：Mac 照舊量 /private/tmp；Linux 量 os.tmpdir() 的真實掛載點且 statfs 成功', { skip: !linux }, () => {
  assert.equal(scratchTempDir('darwin'), '/private/tmp')
  assert.equal(scratchTempDir('linux', () => '/var/tmp/x/'), '/var/tmp/x')
  const legacy = diskSpaceSnapshot(['/private/tmp'], 1)
  assert.equal(legacy.ok, false, '舊寫死路徑在 Linux 必須仍是 statfs 失敗（證明修前會 WAITING_DISK_SPACE）')
  const fixed = diskSpaceSnapshot([scratchTempDir()], 1)
  assert.equal(fixed.ok, true, JSON.stringify(fixed))
})

test('release producer 鎖：沒鎖檔＝free，且探測不建檔', t => {
  const root = tempRoot(t, 'probe-absent-')
  assert.deepEqual(probeReleaseProducerLock(root), { state: 'free', reason: 'LOCK_FILE_ABSENT' })
  assert.equal(fs.existsSync(path.join(root, '.tmp/post-close/producer.lock')), false)
})

test('release producer 鎖：真 flock free／held／holder 結束後 free；inode、大小、mtime 不變', { skip: !linux }, async t => {
  const root = tempRoot(t, 'probe-flock-')
  const dir = path.join(root, '.tmp/post-close'); fs.mkdirSync(dir, { recursive: true })
  const lock = path.join(dir, 'producer.lock'); fs.writeFileSync(lock, 'keep\n')
  const past = new Date('2026-10-01T00:00:00Z'); fs.utimesSync(lock, past, past)
  const before = fs.statSync(lock)
  assert.equal(probeReleaseProducerLock(root).state, 'free')
  const release = await holdLock(t, lock)
  assert.deepEqual(probeReleaseProducerLock(root), { state: 'held', reason: 'FLOCK_HELD' })
  await release()
  assert.equal(probeReleaseProducerLock(root).state, 'free')
  const after = fs.statSync(lock)
  assert.deepEqual([after.ino, after.size, after.mtimeMs], [before.ino, before.size, before.mtimeMs])
  // 探測放掉後，真 producer 仍拿得到鎖（探測沒有殘留持有）。
  assert.equal(spawnSync('/usr/bin/flock', ['-n', lock, '/bin/true']).status, 0)
})

test('release producer 鎖：看不清一律 unknown（symlink、目錄、flock 不存在、flock 其他結束碼）', { skip: !linux }, t => {
  const root = tempRoot(t, 'probe-unknown-')
  const dir = path.join(root, '.tmp/post-close'); fs.mkdirSync(dir, { recursive: true })
  const lock = path.join(dir, 'producer.lock')
  fs.symlinkSync(path.join(root, 'elsewhere'), lock)
  assert.equal(probeReleaseProducerLock(root).state, 'unknown')
  fs.unlinkSync(lock); fs.mkdirSync(lock)
  assert.equal(probeReleaseProducerLock(root).state, 'unknown')
  fs.rmdirSync(lock); fs.writeFileSync(lock, '')
  assert.deepEqual(probeReleaseProducerLock(root, { flockBin: path.join(root, 'no-such-flock') }), { state: 'unknown', reason: 'FLOCK_ENOENT' })
  assert.deepEqual(probeReleaseProducerLock(root, { flockBin: '/bin/false' }), { state: 'unknown', reason: 'FLOCK_EXIT_1' })
  // Mac 分支：lockf 的忙碌碼 75＝held，其他非零＝unknown（兩者對 card job 都是忙）。
  const fake = status => () => ({ status })
  assert.equal(probeReleaseProducerLock(root, { platform: 'darwin', runner: fake(0) }).state, 'free')
  assert.equal(probeReleaseProducerLock(root, { platform: 'darwin', runner: fake(75) }).state, 'held')
  assert.equal(probeReleaseProducerLock(root, { platform: 'darwin', runner: fake(71) }).state, 'unknown')
})

function triggerFixture(t, prefix, names) {
  const root = tempRoot(t, prefix)
  fs.mkdirSync(path.join(root, 'tools/lib'), { recursive: true })
  for (const name of names) fs.copyFileSync(path.join(TOOLS, name), path.join(root, 'tools', name))
  fs.copyFileSync(path.join(TOOLS, 'lib/platform-runtime.sh'), path.join(root, 'tools/lib/platform-runtime.sh'))
  return root
}

// 假 Node：-e／--input-type 交給真 Node（receipt parser 要真跑），其他依腳本名回應並記錄 PATH 與參數。
function fakeNode(root, body) {
  const file = path.join(root, 'bin', 'node')
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, `#!/bin/bash
case "$1" in -e|--input-type=module) exec "${process.execPath}" "$@" ;; esac
printf '%s|%s\\n' "$(basename "$1")" "$PATH" >> "${root}/calls.txt"
${body}
exit 0
`, { mode: 0o755 })
  return file
}
const calls = root => fs.existsSync(path.join(root, 'calls.txt')) ? fs.readFileSync(path.join(root, 'calls.txt'), 'utf8').trim().split('\n') : []

test('Linux trigger：沒給 Node 且 PATH／HOME 都找不到時明確 PODCAST_NODE_MISSING 127，不跑任何 lane', { skip: !linux }, t => {
  for (const [name, args] of [['podcast-card-trigger.sh', []], ['podcast-mainline-preflight-trigger.sh', []], ['podcast-release-trigger.sh', []], ['podcast-friday-author-trigger.sh', []]]) {
    const root = triggerFixture(t, 'node-missing-', [name])
    const r = spawnSync('/bin/bash', [path.join(root, 'tools', name), ...args],
      { encoding: 'utf8', env: { HOME: root, PATH: '/usr/bin:/bin', ...NO_ALERT_ENV } })
    assert.equal(r.status, 127, `${name}: ${r.stderr}`)
    assert.match(r.stderr, /PODCAST_NODE_MISSING/u, name)
  }
})

test('Linux trigger：PATH＝Node 目錄＋~/.local/bin＋主機 PATH，沒有任何 /Users 或 /opt/homebrew', { skip: !linux }, t => {
  const root = triggerFixture(t, 'path-', ['podcast-release-trigger.sh'])
  const node = fakeNode(root, '')
  const r = spawnSync('/bin/bash', [path.join(root, 'tools/podcast-release-trigger.sh')],
    { encoding: 'utf8', env: { HOME: root, PATH: '/usr/local/bin:/usr/bin:/bin', PODCAST_NODE_BIN: node, ...NO_ALERT_ENV } })
  assert.equal(r.status, 0, r.stderr)
  const [entry] = calls(root)
  assert.equal(entry, `run-podcast-release-job.mjs|${path.dirname(node)}:${root}/.local/bin:/usr/local/bin:/usr/bin:/bin`)
  assert.doesNotMatch(entry, /\/Users\/|\/opt\/homebrew/u)
})

test('Linux release trigger：真 flock 持有時 RELEASE_PRODUCER_BUSY 且不跑 job；失敗時 Telegram 送不到要在 stderr 留痕', { skip: !linux }, async t => {
  const root = triggerFixture(t, 'release-', ['podcast-release-trigger.sh'])
  const node = fakeNode(root, `case "$1" in
  *run-podcast-release-job.mjs) exit "\${FAKE_RELEASE_RC:-0}" ;;
  *send-ops-alert.mjs) printf '{"action":"%s"}\\n' "\${FAKE_ALERT_ACTION}"; exit 0 ;;
esac`)
  const run = (extra = {}) => spawnSync('/bin/bash', [path.join(root, 'tools/podcast-release-trigger.sh')],
    { encoding: 'utf8', env: { HOME: root, PATH: '/usr/bin:/bin', PODCAST_NODE_BIN: node, PODCAST_DISABLE_DESKTOP_ALERT: '1', ...extra } })
  fs.mkdirSync(path.join(root, '.tmp/post-close'), { recursive: true })
  const release = await holdLock(t, path.join(root, '.tmp/post-close/producer.lock'))
  const busy = run()
  assert.equal(busy.status, 1)
  assert.match(busy.stdout, /RELEASE_PRODUCER_BUSY/u)
  assert.deepEqual(calls(root), [])
  await release()
  const failed = run({ FAKE_RELEASE_RC: '5', FAKE_ALERT_ACTION: 'send_failed' })
  assert.equal(failed.status, 5, '告警不得改掉 job 結束碼')
  assert.match(failed.stderr, /OPS_ALERT_NOT_DELIVERED action=send_failed rc=0/u)
  assert.deepEqual(calls(root).map(x => x.split('|')[0]), ['run-podcast-release-job.mjs', 'send-ops-alert.mjs'])
  const notified = run({ FAKE_RELEASE_RC: '5', FAKE_ALERT_ACTION: 'notified' })
  assert.equal(notified.status, 5)
  assert.doesNotMatch(notified.stderr, /OPS_ALERT_NOT_DELIVERED/u)
  const noChannel = run({ FAKE_RELEASE_RC: '5', FAKE_ALERT_ACTION: 'no_channel' })
  assert.match(noChannel.stderr, /OPS_ALERT_NOT_DELIVERED action=no_channel/u, 'Linux 沒桌面通知，沒通道也要可見')
})

test('Linux author trigger：terminal receipt 由真 Node 解析；壞 receipt＝AUTHOR_HANDOFF_INVALID_RECEIPT 2；交付忙＝0', { skip: !linux }, t => {
  const root = triggerFixture(t, 'author-', ['podcast-friday-author-trigger.sh'])
  const node = fakeNode(root, `case "$1" in
  *run-podcast-author-job.mjs) printf '%s\\n' "\${FAKE_AUTHOR_OUT}"; exit 0 ;;
  *run-podcast-delivery-job.mjs) exit 75 ;;
esac`)
  const run = out => spawnSync('/bin/bash', [path.join(root, 'tools/podcast-friday-author-trigger.sh'), node],
    { encoding: 'utf8', env: { HOME: root, PATH: '/usr/bin:/bin', FAKE_AUTHOR_OUT: out, ...NO_ALERT_ENV } })
  const bad = run('not-json')
  assert.equal(bad.status, 2)
  assert.match(bad.stderr, /AUTHOR_HANDOFF_INVALID_RECEIPT/u)
  const busy = run('{"status":"SELF_REVIEWED_DRAFT"}')
  assert.equal(busy.status, 0, busy.stderr)
  assert.match(busy.stdout, /AUTHOR_HANDOFF_PRODUCTION_BUSY/u)
  const waiting = run('{"status":"WAITING_DISK_SPACE"}')
  assert.equal(waiting.status, 0)
  assert.deepEqual(calls(root).map(x => x.split('|')[0]),
    ['run-podcast-author-job.mjs', 'run-podcast-author-job.mjs', 'run-podcast-delivery-job.mjs', 'run-podcast-author-job.mjs'])
})

test('card job 的 releaseProducerBusy 在 Linux 真 flock 持有時回忙（修前 non-darwin 一律 false＝fail-open）', { skip: !linux }, async t => {
  const { releaseProducerBusy } = await import('../run-podcast-card-job.mjs')
  const root = tempRoot(t, 'card-busy-')
  const dir = path.join(root, '.tmp/post-close'); fs.mkdirSync(dir, { recursive: true })
  const lock = path.join(dir, 'producer.lock'); fs.writeFileSync(lock, '')
  assert.equal(releaseProducerBusy(root), false)
  const release = await holdLock(t, lock)
  assert.equal(releaseProducerBusy(root), true)
  await release()
  assert.equal(releaseProducerBusy(root), false)
  assert.equal(releaseProducerBusy(root, () => ({ status: 2 })), true, 'flock 其他結束碼＝看不清＝忙')
})
