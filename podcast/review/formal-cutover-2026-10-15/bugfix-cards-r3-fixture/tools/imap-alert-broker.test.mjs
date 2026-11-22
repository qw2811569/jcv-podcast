import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import net from 'node:net'
import test from 'node:test'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { startImapAlertBroker } from './serve-imap-alert.mjs'
import { requestImapAlert } from './lib/imap-alert-client.mjs'

const TOKEN = '123456:SECRET-TOKEN-VALUE'
const CHAT = '-998877665544'
async function fixture(t) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'imap-broker-')))
  const socketFile = path.join(root, 'broker.sock')
  const configDir = path.join(root, 'data/production-notify')
  fs.mkdirSync(configDir, { recursive: true })
  const envFile = path.join(root, 'p3-private.env')
  fs.writeFileSync(envFile, `TELEGRAM_BOT_TOKEN=${TOKEN}\nTELEGRAM_CHAT_ID=${CHAT}\n`, { mode: 0o600 })
  fs.writeFileSync(path.join(configDir, 'telegram-channel.json'), JSON.stringify({ enabled: true, env_file: envFile }))
  const calls = []
  const broker = await startImapAlertBroker({ socketFile, podcastDir: root, env: {}, transport: async msg => { calls.push(msg); return { outcome: 'sent' } } })
  t.after(async () => { await broker.close(); fs.rmSync(root, { recursive: true, force: true }) })
  return { root, socketFile, calls }
}
test('socket 0660；P4 client 不取得 creds；check / dry-run 唯讀，兩個 sender 共用去重', async t => {
  const f = await fixture(t)
  assert.equal(fs.statSync(f.socketFile).mode & 0o777, 0o660)
  const rpc = payload => requestImapAlert({ socketFile: f.socketFile, payload })
  assert.equal((await rpc({ action: 'check' })).status, 'ready')
  assert.equal((await rpc({ action: 'dry_run', event_id: 'early:2026-10-13', text: '到期' })).status, 'dry_run')
  assert.ok(!fs.existsSync(path.join(f.root, 'data/imap-alerts')))
  const result = await rpc({ action: 'send', event_id: 'early:2026-10-13', text: '到期' })
  assert.equal(result.status, 'sent')
  assert.equal((await rpc({ action: 'send', event_id: 'early:2026-10-13', text: '到期' })).status, 'deduped')
  assert.equal(f.calls.length, 1)
  for (const secret of [TOKEN, CHAT]) assert.ok(!JSON.stringify(result).includes(secret))
})
test('RPC 不允許修改 root / transport / env / credentials；oversized 及 malformed request 不送', async t => {
  const f = await fixture(t)
  for (const payload of [null, { action: 'check', env: { TELEGRAM_BOT_TOKEN: TOKEN } }, { action: 'send', event_id: 'x', text: 't', podcastDir: '/' }, { action: 'send', event_id: 'x', text: 'x'.repeat(20_000) }, { action: 'unexpected' }]) {
    assert.equal((await requestImapAlert({ socketFile: f.socketFile, payload })).status, 'error')
  }
  assert.equal(f.calls.length, 0)
})
test('兩個獨立 CLI 子程序從外部 cwd 同事件去重，透過 broker 的假 transport', async t => {
  const f = await fixture(t)
  const cli = fileURLToPath(new URL('./send-imap-alert.mjs', import.meta.url))
  const run = () => new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [cli, '--socket', f.socketFile, '--event-id', 'process:1', '--stdin'], { cwd: os.tmpdir(), env: { PATH: process.env.PATH }, stdio: ['pipe', 'pipe', 'pipe'] })
    let stdout = '', stderr = ''
    child.stdout.on('data', data => { stdout += data })
    child.stderr.on('data', data => { stderr += data })
    child.on('error', reject)
    child.on('close', code => resolve({ code, result: JSON.parse(stdout), stderr }))
    child.stdin.end('恢復')
  })
  const results = await Promise.all([run(), run()])
  assert.deepEqual(results.map(r => r.result.status).sort(), ['deduped', 'sent'])
  assert.ok(results.every(r => r.code === 0 && r.stderr === ''))
  assert.equal(f.calls.length, 1)
})
test('client 對斷線／無 socket／逾時／惡意回傳均只回安全種類', async t => {
  const f = await fixture(t)
  assert.equal((await requestImapAlert({ socketFile: path.join(f.root, 'missing.sock'), payload: { action: 'check' } })).error, 'BROKER_UNAVAILABLE')
  for (const reply of [JSON.stringify({ status: 'error', error: TOKEN }), JSON.stringify({ status: 'sent', token: TOKEN }), 'not-json']) {
    const socketFile = path.join(f.root, `malicious-${Math.random()}.sock`)
    const server = net.createServer(socket => { socket.on('error', () => {}); socket.on('data', () => socket.end(reply + '\n')) })
    await new Promise(resolve => server.listen(socketFile, resolve))
    const result = await requestImapAlert({ socketFile, payload: { action: 'check' } })
    assert.equal(result.status, 'error')
    assert.ok(!JSON.stringify(result).includes(TOKEN))
    await new Promise(resolve => server.close(resolve))
  }
  const socketFile = path.join(f.root, 'timeout.sock')
  const server = net.createServer(socket => { socket.on('error', () => {}); socket.resume() })
  await new Promise(resolve => server.listen(socketFile, resolve))
  assert.equal((await requestImapAlert({ socketFile, payload: { action: 'check' }, timeoutMs: 20 })).error, 'BROKER_TIMEOUT')
  await new Promise(resolve => server.close(resolve))
})
test('broker 遇到既有 socket/path 停止，不刪原件；相對 socket path 拒絕', async t => {
  const f = await fixture(t)
  await assert.rejects(startImapAlertBroker({ socketFile: f.socketFile, podcastDir: f.root }))
  assert.equal((await requestImapAlert({ socketFile: f.socketFile, payload: { action: 'check' } })).status, 'ready')
  await assert.rejects(startImapAlertBroker({ socketFile: 'relative.sock', podcastDir: f.root }))
})
