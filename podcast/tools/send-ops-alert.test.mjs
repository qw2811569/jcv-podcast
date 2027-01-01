import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import test from 'node:test'
import { spawnSync } from 'node:child_process'

import { spawn } from 'node:child_process'
import { OPS_RESEND_MS, OPS_STATE_REL, sendOpsAlert } from './send-ops-alert.mjs'

const TOKEN = '123456:SECRET-TOKEN-VALUE'
function fixture(t, flag = { enabled: true, env_file: '/abs/.env.local' }) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ops-alert-')))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const dir = path.join(root, 'data/production-notify')
  fs.mkdirSync(dir, { recursive: true })
  if (flag) fs.writeFileSync(path.join(dir, 'telegram-channel.json'), JSON.stringify(flag))
  return root
}
const recorder = (outcome = 'sent', error) => {
  const calls = []
  return { calls, transport: async message => { calls.push(message); return { outcome, channel: 'telegram', ...(error ? { error } : {}) } } }
}
const at = minutes => new Date(Date.parse('2026-10-02T08:00:00.000Z') + minutes * 60_000)

test('JP-137 憑證通知第一行提示更新，保留原文和去重', async t => {
  const tg = recorder()
  const body = '放料停止 CERTIFICATE_VERIFY_FAILED'
  const args = { podcastDir: fixture(t), env: {}, title: '放料', body, now: at(0), transport: tg.transport }
  assert.equal((await sendOpsAlert(args)).action, 'notified')
  assert.equal((await sendOpsAlert(args)).action, 'deduped')
  assert.equal(tg.calls.length, 1)
  const [hint, title] = tg.calls[0].title.split('\n')
  assert.match(hint, /憑證.*-ca2/u)
  assert.equal(title, args.title)
  assert.equal(tg.calls[0].body, body)
})

test('JP-137 清單缺失或無效時照送原文，修復後仍按原文去重', async t => {
  const root = fixture(t)
  const tools = path.join(root, 'tools')
  fs.mkdirSync(path.join(tools, 'lib'), { recursive: true })
  for (const file of ['send-ops-alert.mjs', 'lib/telegram-transport.mjs', 'lib/telegram-channel-config.mjs', 'lib/tls-alert-hint.mjs'])
    fs.copyFileSync(path.join(import.meta.dirname, file), path.join(tools, file))
  const { sendOpsAlert: send } = await import(pathToFileURL(path.join(tools, 'send-ops-alert.mjs')).href)
  const tg = recorder()
  const args = { podcastDir: root, env: {}, title: '放料', body: '原通知', now: at(0), transport: tg.transport }
  const config = path.join(tools, 'lib/pinned-python.json')
  assert.equal((await send(args)).action, 'notified')
  fs.writeFileSync(config, '{}')
  assert.equal((await send({ ...args, body: '另一則' })).action, 'notified')
  assert.deepEqual(tg.calls, ['原通知', '另一則'].map(body => ({ title: '憑證檢查沒跑起來\n放料', body })))
  fs.writeFileSync(config, JSON.stringify({ tls_cert_markers: ['fixture-cert'] }))
  assert.equal((await send(args)).action, 'deduped')
  assert.equal((await send({ ...args, body: 'FIXTURE-CERT' })).action, 'notified')
  assert.match(tg.calls[2].title.split('\n')[0], /憑證.*-ca2/u)
})

test('sendOpsAlert：停用、沒旗標、enabled:false 安靜不送；旗標存在卻壞掉（env_file 相對、JSON 壞、enabled 不是布林）回 config_invalid 帶種類', async (t) => {
  const tg = recorder()
  const args = { title: 'T', body: 'B', transport: tg.transport }
  assert.equal((await sendOpsAlert({ podcastDir: fixture(t), env: { PODCAST_DISABLE_TELEGRAM_ALERT: '1' }, ...args })).action, 'disabled')
  assert.equal((await sendOpsAlert({ podcastDir: fixture(t, null), env: {}, ...args })).action, 'no_channel')
  assert.equal((await sendOpsAlert({ podcastDir: fixture(t, { enabled: false, env_file: '/abs' }), env: {}, ...args })).action, 'no_channel')
  const invalid = async flag => { const r = await sendOpsAlert({ podcastDir: fixture(t, flag), env: {}, ...args }); return [r.action, r.reason] }
  assert.deepEqual(await invalid({ enabled: true, env_file: '.env.local' }), ['config_invalid', 'env_file'])
  assert.deepEqual(await invalid({ enabled: 'yes', env_file: '/abs' }), ['config_invalid', 'enabled'])
  const broken = fixture(t, null)
  fs.writeFileSync(path.join(broken, 'data/production-notify/telegram-channel.json'), '{bad-json')
  assert.deepEqual(await sendOpsAlert({ podcastDir: broken, env: {}, ...args }).then(r => [r.action, r.reason]), ['config_invalid', 'json'])
  assert.equal(tg.calls.length, 0)
})

test('sendOpsAlert：同一則送成後一小時內不重送，滿一小時再提醒；不同內文是不同則', async (t) => {
  const root = fixture(t)
  const tg = recorder()
  const send = (minutes, body = 'production tick 結束碼 3') => sendOpsAlert({ podcastDir: root, env: {}, title: '韭菜之聲｜製作待修', body, now: at(minutes), transport: tg.transport })
  assert.equal(OPS_RESEND_MS, 60 * 60_000)
  assert.deepEqual([(await send(0)).action, (await send(10)).action, (await send(59)).action], ['notified', 'deduped', 'deduped'])
  assert.equal((await send(60)).action, 'notified', '問題持續就每小時提醒一次')
  assert.equal((await send(61, 'production tick 結束碼 1')).action, 'notified')
  assert.equal(tg.calls.length, 3)
})

test('sendOpsAlert：送失敗只記白名單錯誤、不寫 token，下一輪重試；傳輸丟例外也接住', async (t) => {
  const root = fixture(t)
  const leaky = recorder('failed', `boom https://api.telegram.org/bot${TOKEN}/x`)
  const first = await sendOpsAlert({ podcastDir: root, env: {}, title: 'T', body: 'B', now: at(0), transport: leaky.transport })
  assert.deepEqual([first.action, first.error], ['send_failed', 'TRANSPORT_ERROR_UNLISTED'])
  const known = await sendOpsAlert({ podcastDir: root, env: {}, title: 'T', body: 'B', now: at(1), transport: recorder('failed', 'NETWORK_ERROR').transport })
  assert.deepEqual([known.action, known.error], ['send_failed', 'NETWORK_ERROR'], '失敗不算送過，下一輪照送')
  const thrown = await sendOpsAlert({ podcastDir: root, env: {}, title: 'T', body: 'B', now: at(2), transport: async () => { throw Error(TOKEN) } })
  assert.equal(thrown.error, 'TRANSPORT_THREW')
  const dir = path.join(root, 'data/production-notify')
  const files = [path.join(dir, 'log.jsonl'), ...fs.readdirSync(path.join(root, OPS_STATE_REL)).filter(n => n.endsWith('.json')).map(n => path.join(root, OPS_STATE_REL, n))]
  assert.ok(files.length >= 2)
  for (const file of files) assert.equal(fs.readFileSync(file, 'utf8').includes(TOKEN), false, file)
})

test('sendOpsAlert：狀態檔壞掉就當沒送過（寧可多提醒一次）', async (t) => {
  const root = fixture(t)
  const tg = recorder()
  await sendOpsAlert({ podcastDir: root, env: {}, title: 'T', body: 'B', now: at(0), transport: recorder('failed', 'NETWORK_ERROR').transport })
  const [stateName] = fs.readdirSync(path.join(root, OPS_STATE_REL)).filter(n => n.endsWith('.json'))
  fs.writeFileSync(path.join(root, OPS_STATE_REL, stateName), '{broken')
  assert.equal((await sendOpsAlert({ podcastDir: root, env: {}, title: 'T', body: 'B', now: at(0), transport: tg.transport })).action, 'notified')
  assert.equal(tg.calls.length, 1)
})

test('G15: retained release trigger sends a transport alert on failure and preserves child exit', t => {
  const root = fixture(t), tools = path.join(root, 'tools')
  fs.mkdirSync(path.join(tools, 'lib'), { recursive: true })
  for (const name of ['podcast-release-trigger.sh', 'send-ops-alert.mjs', 'lib/platform-runtime.sh', 'lib/telegram-channel-config.mjs', 'lib/tls-alert-hint.mjs', 'lib/pinned-python.json'])
    fs.copyFileSync(path.join(import.meta.dirname, name), path.join(tools, name))
  const sent = path.join(root, 'sent.jsonl')
  fs.writeFileSync(path.join(tools, 'lib/telegram-transport.mjs'), `import fs from 'node:fs'
export function readTelegramCredentials() { return { token: 'fixture', chat: 'fixture' } }
export function telegramTransport() { return async message => { fs.appendFileSync(${JSON.stringify(sent)}, JSON.stringify(message)+'\\n'); return { outcome: 'sent' } } }
`)
  fs.mkdirSync(path.join(root, 'data/production-notify'), { recursive: true })
  fs.writeFileSync(path.join(root, 'data/production-notify/telegram-channel.json'), JSON.stringify({ enabled: true, env_file: path.join(root, 'empty.env') }))
  const run = code => {
    fs.writeFileSync(path.join(tools, 'run-podcast-release-job.mjs'), `process.exit(${code})`)
    return spawnSync('/bin/bash', [path.join(tools, 'podcast-release-trigger.sh')], { encoding: 'utf8',
      env: { HOME: os.homedir(), PATH: '/usr/bin:/bin', PODCAST_NODE_BIN: process.execPath, PODCAST_DISABLE_DESKTOP_ALERT: '1' } })
  }
  assert.equal(run(0).status, 0); assert.equal(fs.existsSync(sent), false)
  const blocked = run(1); assert.equal(blocked.status, 1, blocked.stderr)
  assert.match(fs.readFileSync(sent, 'utf8'), /圖卡上游待修/)
})

// 兩個獨立 node 程序同時呼叫 sendOpsAlert（假 transport 慢 400ms），由本程序讀結果。
function racers(root, jobs) {
  const driver = path.join(root, 'race-driver.mjs')
  fs.writeFileSync(driver, `import fs from 'node:fs'
import { sendOpsAlert } from ${JSON.stringify(new URL('./send-ops-alert.mjs', import.meta.url).href)}
const [root, body, out] = process.argv.slice(2)
const result = await sendOpsAlert({ podcastDir: root, env: {}, title: 'T', body, transport: async message => {
  fs.appendFileSync(out, JSON.stringify(message) + '\\n'); await new Promise(r => setTimeout(r, 400)); return { outcome: 'sent' } } })
console.log(JSON.stringify(result))
`)
  const out = path.join(root, 'sent.jsonl')
  return Promise.all(jobs.map(body => new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [driver, root, body, out], { stdio: ['ignore', 'pipe', 'pipe'] })
    let text = ''; child.stdout.on('data', c => { text += c })
    child.on('close', code => code === 0 ? resolve(JSON.parse(text.trim()).action) : reject(Error(`child ${code}`)))
  }))).then(actions => ({ actions, sent: fs.existsSync(out) ? fs.readFileSync(out, 'utf8').trim().split('\n').length : 0 }))
}

test('兩個獨立程序同時送同一則：只送一次，另一個回 claimed_elsewhere', async (t) => {
  const root = fixture(t)
  const { actions, sent } = await racers(root, ['same', 'same'])
  assert.equal(sent, 1)
  assert.deepEqual(actions.sort(), ['claimed_elsewhere', 'notified'])
})

test('兩個獨立程序同時送不同則：兩則都送、兩個狀態檔都在（不互相覆蓋）', async (t) => {
  const root = fixture(t)
  const { actions, sent } = await racers(root, ['one', 'two'])
  assert.deepEqual([actions, sent], [['notified', 'notified'], 2])
  assert.equal(fs.readdirSync(path.join(root, OPS_STATE_REL)).filter(n => n.endsWith('.json')).length, 2)
  const again = await Promise.all(['one', 'two'].map(body => sendOpsAlert({ podcastDir: root, env: {}, title: 'T', body, transport: recorder().transport })))
  assert.deepEqual(again.map(r => r.action), ['deduped', 'deduped'], '鎖都有放掉：之後同則照常去重，不是 claimed_elsewhere')
})

test('認領：別的程序送到一半時跳過；那個程序被 kill -9 後立刻可以接手（核心放鎖，不必等過期）', async (t) => {
  const root = fixture(t)
  const driver = path.join(root, 'hang-driver.mjs')
  const marker = path.join(root, 'sending.txt')
  fs.writeFileSync(driver, `import fs from 'node:fs'
import { sendOpsAlert } from ${JSON.stringify(new URL('./send-ops-alert.mjs', import.meta.url).href)}
await sendOpsAlert({ podcastDir: process.argv[2], env: {}, title: 'T', body: 'B', transport: async () => { fs.writeFileSync(process.argv[3], 'x'); await new Promise(resolve => setTimeout(resolve, 60_000)) } })
`)
  // 送到一半要靠計時器卡住：只等一個永不 resolve 的 promise，node 沒有待辦事項會直接結束、鎖也跟著放掉。
  const child = spawn(process.execPath, [driver, root, marker], { stdio: 'ignore' })
  t.after(() => { try { child.kill('SIGKILL') } catch {} })
  const deadline = Date.now() + 5000
  while (!fs.existsSync(marker)) { assert.ok(Date.now() < deadline, '另一個程序已拿到鎖、送到一半'); await new Promise(r => setTimeout(r, 20)) }
  const tg = recorder()
  const send = () => sendOpsAlert({ podcastDir: root, env: {}, title: 'T', body: 'B', transport: tg.transport })
  assert.equal((await send()).action, 'claimed_elsewhere')
  const exited = new Promise(resolve => child.once('exit', resolve))
  child.kill('SIGKILL')
  await exited
  assert.equal((await send()).action, 'notified', '持有者死了，鎖立刻放掉')
  assert.equal(tg.calls.length, 1)
})

test('認領：只有忙碌碼算別人在送；鎖拿不到的其他情況一律丟錯（CLI 會在 stderr 留錯誤種類），不默默吞掉警示', async (t) => {
  const root = fixture(t)
  const dir = path.join(root, OPS_STATE_REL)
  fs.mkdirSync(dir, { recursive: true })
  const { createHash } = await import('node:crypto')
  const key = createHash('sha256').update('T\nB').digest('hex').slice(0, 16)
  const tg = recorder()
  const send = lockRun => sendOpsAlert({ podcastDir: root, env: {}, title: 'T', body: 'B', transport: tg.transport, lockRun })
  const busy = process.platform === 'darwin' ? 75 : 1
  assert.equal((await send(() => ({ status: busy }))).action, 'claimed_elsewhere', '只有忙碌碼算別人在送')
  await assert.rejects(send(() => ({ status: 64 })), error => error.message === 'OPS_ALERT_LOCK_FAILED' && error.code === 'EXIT_64')
  await assert.rejects(send(() => ({ status: null, error: Object.assign(Error('spawn'), { code: 'ENOENT' }) })), error => error.code === 'ENOENT')
  assert.equal(tg.calls.length, 0, '拿不到鎖就不送，也不寫狀態')
  fs.rmSync(path.join(dir, `${key}.lock`), { force: true })
  fs.mkdirSync(path.join(dir, `${key}.lock`))
  await assert.rejects(send(undefined), /EISDIR/u, '鎖檔路徑被佔成目錄：開檔就失敗')
})

test('程序外見證：送不出去、狀態目錄不可寫，stderr 留安全錯誤種類，CLI 結束碼仍是 0', (t) => {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ops-alert-cli-')))
  t.after(() => { try { fs.chmodSync(path.join(root, OPS_STATE_REL), 0o755) } catch {} fs.rmSync(root, { recursive: true, force: true }) })
  const tools = path.join(root, 'tools'); fs.mkdirSync(path.join(tools, 'lib'), { recursive: true })
  fs.copyFileSync(path.join(import.meta.dirname, 'send-ops-alert.mjs'), path.join(tools, 'send-ops-alert.mjs'))
  fs.copyFileSync(path.join(import.meta.dirname, 'lib', 'telegram-channel-config.mjs'), path.join(tools, 'lib', 'telegram-channel-config.mjs'))
  fs.copyFileSync(path.join(import.meta.dirname, 'lib', 'tls-alert-hint.mjs'), path.join(tools, 'lib', 'tls-alert-hint.mjs'))
  fs.copyFileSync(path.join(import.meta.dirname, 'lib', 'pinned-python.json'), path.join(tools, 'lib', 'pinned-python.json'))
  fs.copyFileSync(path.join(import.meta.dirname, 'lib', 'telegram-transport.mjs'), path.join(tools, 'lib', 'telegram-transport.mjs'))
  const dir = path.join(root, 'data/production-notify'); fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(path.join(dir, 'telegram-channel.json'), JSON.stringify({ enabled: true, env_file: path.join(root, 'missing.env') }))
  const cli = () => spawnSync(process.execPath, [path.join(tools, 'send-ops-alert.mjs'), 'T', 'B'], { encoding: 'utf8', env: { HOME: os.homedir(), PATH: '/usr/bin:/bin' } })
  const noCreds = cli()
  assert.deepEqual([noCreds.status, noCreds.stderr.trim()], [0, 'OPS_ALERT_SEND_FAILED TELEGRAM_CREDENTIALS_MISSING'], '憑證讀不到：不連網、記失敗')
  fs.mkdirSync(path.join(root, OPS_STATE_REL), { recursive: true })
  fs.chmodSync(path.join(root, OPS_STATE_REL), 0o555)
  const readOnly = cli()
  assert.equal(readOnly.status, 0)
  assert.match(readOnly.stderr.trim(), /^OPS_ALERT_FAILED Error:EACCES$/u)
})

// 程序外見證（雙通道則數）：整包 tools 複製到暫存 podcast 目錄，放殘鎖；預檢換成直接成功的空殼；
// lib/telegram-transport.mjs 換成寫檔的假模組（具名 ops 通知與 shell 通用警示共用）；跑真的 trigger 兩輪。
test('CLI 經 symlink 路徑呼叫照樣執行（macOS 的 /var、/tmp 都是 symlink）：旗標壞掉照樣在 stderr 留種類', (t) => {
  const root = fixture(t, null)
  fs.writeFileSync(path.join(root, 'data/production-notify/telegram-channel.json'), '{bad-json')
  const tools = path.join(root, 'tools')
  fs.mkdirSync(path.join(tools, 'lib'), { recursive: true })
  for (const file of ['send-ops-alert.mjs', 'lib/telegram-transport.mjs', 'lib/telegram-channel-config.mjs', 'lib/tls-alert-hint.mjs', 'lib/pinned-python.json']) fs.copyFileSync(path.join(import.meta.dirname, file), path.join(tools, file))
  const link = `${root}-link`
  fs.symlinkSync(root, link)
  t.after(() => fs.rmSync(link, { force: true }))
  const r = spawnSync(process.execPath, [path.join(link, 'tools', 'send-ops-alert.mjs'), 'T', 'B'], { encoding: 'utf8', env: { HOME: os.homedir(), PATH: '/usr/bin:/bin' } })
  assert.deepEqual([r.status, JSON.parse(r.stdout.trim()).action, r.stderr.trim()], [0, 'config_invalid', 'OPS_ALERT_CONFIG_INVALID json'])
})

test('JP-67 同日同集同原因送成才去重，跨小時不重送，其他事件各自送', async t => {
  const podcastDir = fixture(t)
  const tg = recorder()
  const args = { podcastDir, env: {}, title: '週五放料 STOPPED', once: true, transport: tg.transport }
  const send = (body, minutes, options) => sendOpsAlert({ ...args, body, now: at(minutes), ...options })
  const incident = '2026-12-04 ep78 鎖忙'
  assert.equal((await send(incident, 0, { transport: recorder('failed').transport })).action, 'send_failed')
  assert.equal((await send(incident, 1)).action, 'notified')
  assert.equal((await send(incident, 90)).action, 'deduped')
  for (const other of ['2026-12-04 ep78 名單重驗跟發行時不一致', '2026-12-04 ep80 鎖忙', '2026-12-11 ep78 鎖忙']) {
    assert.equal((await send(other, 91)).action, 'notified')
  }
  assert.equal(tg.calls.length, 4)
})

test('EP86 起週五研究主線漂移不再等待 17:20 窗也不發警報', t => {
  const fakeHome = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ops-alert-ep86-')))
  t.after(() => fs.rmSync(fakeHome, { recursive: true, force: true }))
  const script = path.join(import.meta.dirname, 'send-ops-alert.mjs')
  for (const nowIso of ['2027-01-01T16:00:00+08:00', '2027-01-01T17:35:00+08:00']) {
    const r = spawnSync(process.execPath, [script, '--friday-mainline-drift', '2027-01-01', 'ep86'], {
      encoding: 'utf8',
      env: { HOME: fakeHome, PATH: '/usr/bin:/bin', PODCAST_TEST_NOW: nowIso, PODCAST_DISABLE_TELEGRAM_ALERT: '1' },
    })
    assert.equal(r.status, 0, r.stderr)
    assert.equal(r.stderr.trim(), '')
  }
  assert.equal(fs.existsSync(path.join(fakeHome, '.local/state/jcv-podcast/drive-feed/runs')), false)
})
