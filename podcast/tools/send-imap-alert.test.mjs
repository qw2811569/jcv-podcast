import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn, spawnSync } from 'node:child_process'
import https from 'node:https'
import { EventEmitter } from 'node:events'
import { Readable } from 'node:stream'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { TELEGRAM_MAX_TEXT_LENGTH } from './lib/telegram-transport.mjs'
import { sendImapAlert, checkImapAlert, runImapAlertCli, IMAP_STATE_REL, MAX_TEXT_LENGTH, PREFIX } from './send-imap-alert.mjs'

const TOKEN = '123456:SECRET-TOKEN-VALUE'
const CHAT = '-998877665544'
const at = minutes => new Date(Date.parse('2026-10-13T08:00:00.000Z') + minutes * 60_000)
function fixture(t) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'imap-alert-')))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const flag = path.join(root, 'data/production-notify/telegram-channel.json')
  fs.mkdirSync(path.dirname(flag), { recursive: true })
  const envFile = path.join(root, 'private.env')
  fs.writeFileSync(envFile, `TELEGRAM_BOT_TOKEN=${TOKEN}\nTELEGRAM_CHAT_ID=${CHAT}\n`, { mode: 0o600 })
  fs.writeFileSync(flag, JSON.stringify({ enabled: true, env_file: envFile }))
  const calls = []
  const transport = async message => { calls.push(message); return { outcome: 'sent' } }
  const send = (eventId, extra = {}) => sendImapAlert({ podcastDir: root, env: {}, eventId, text: '早版到期未完成', now: at(0), transport, ...extra })
  return { root, flag, envFile, calls, send, dir: path.join(root, IMAP_STATE_REL) }
}
const ledger = f => fs.readFileSync(path.join(f.dir, 'events.jsonl'), 'utf8')

test('成功使用固定純文字前綴；同 eventId 永久去重，內容修改也不重送；收據不留原文或憑證', async t => {
  const f = fixture(t)
  assert.equal((await f.send('early:2026-10-13')).status, 'sent')
  const before = ledger(f)
  const next = await f.send('early:2026-10-13', { text: '改過內容', now: at(2000) })
  assert.equal(next.status, 'deduped')
  assert.equal(next.prior_status, 'sent')
  assert.equal(f.calls.length, 1)
  assert.deepEqual(f.calls[0], { title: PREFIX, body: '早版到期未完成' })
  assert.equal(ledger(f), before, '重複不新增紀錄')
  for (const sensitive of [TOKEN, CHAT, '早版到期未完成', 'early:2026-10-13']) assert.ok(!before.includes(sensitive))
  assert.equal(fs.statSync(path.join(f.dir, 'events.jsonl')).mode & 0o777, 0o600)
  assert.equal(fs.statSync(f.dir).mode & 0o777, 0o700)
})

test('全域 rolling 一小時 6 次，rate_limited 記錄但不消耗 eventId；滿一小時可重試', async t => {
  const f = fixture(t)
  for (let i = 0; i < 6; i++) assert.equal((await f.send(`e:${i}`)).status, 'sent')
  const limited = await f.send('e:6')
  assert.equal(limited.status, 'rate_limited')
  assert.equal(limited.retry_after_seconds, 3600)
  assert.match(ledger(f), /rate_limited/)
  assert.equal((await f.send('e:6', { now: at(60) })).status, 'sent')
  assert.equal(f.calls.length, 7)
})

test('rolling 24 小時 30 次，跨台北午夜不重置', async t => {
  const f = fixture(t)
  for (let i = 0; i < 30; i++) assert.equal((await f.send(`d:${i}`, { now: at(Math.floor(i / 6) * 61) })).status, 'sent')
  assert.equal((await f.send('d:30', { now: at(600) })).status, 'rate_limited')
  assert.equal((await f.send('d:30', { now: at(1440) })).status, 'sent')
})

test('dry-run 驗輸入與去重，不讀 credentials、不建目錄、不傳送、不消耗額度', async t => {
  const f = fixture(t)
  fs.unlinkSync(f.envFile)
  const result = await f.send('dry:1', { dryRun: true })
  assert.equal(result.status, 'dry_run')
  assert.ok(!fs.existsSync(f.dir))
  assert.equal(f.calls.length, 0)
  fs.writeFileSync(f.envFile, `TELEGRAM_BOT_TOKEN=${TOKEN}\nTELEGRAM_CHAT_ID=${CHAT}\n`)
  await f.send('dry:1')
  const before = ledger(f)
  assert.equal((await f.send('dry:1', { dryRun: true })).status, 'deduped')
  assert.equal(ledger(f), before)
})

test('check 唯讀確認 env_file 可用，忽略 caller 傳入的 Telegram credentials', t => {
  const f = fixture(t)
  assert.equal(checkImapAlert({ podcastDir: f.root, env: {} }).available, true)
  fs.unlinkSync(f.envFile)
  const result = checkImapAlert({ podcastDir: f.root, env: { TELEGRAM_BOT_TOKEN: TOKEN, TELEGRAM_CHAT_ID: CHAT } })
  assert.equal(result.available, false)
  assert.equal(result.status, 'error')
  assert.ok(!fs.existsSync(f.dir))
  assert.ok(!JSON.stringify(result).includes(TOKEN))
})

test('absent / disabled / 停用開關不傳送；invalid config / 缺 credential 回 error', async t => {
  const f = fixture(t)
  fs.unlinkSync(f.flag)
  assert.equal((await f.send('absent')).status, 'disabled')
  fs.writeFileSync(f.flag, JSON.stringify({ enabled: false }))
  assert.equal((await f.send('off')).status, 'disabled')
  fs.writeFileSync(f.flag, '{broken')
  assert.equal((await f.send('bad')).status, 'error')
  assert.equal((await f.send('off-env', { env: { PODCAST_DISABLE_TELEGRAM_ALERT: '1' } })).status, 'disabled')
  fs.writeFileSync(f.flag, JSON.stringify({ enabled: true, env_file: f.envFile }))
  fs.unlinkSync(f.envFile)
  assert.equal((await f.send('no-creds')).status, 'error')
  assert.equal(f.calls.length, 0)
  assert.ok(!fs.existsSync(f.dir))
})

test('拒絕空白、過長、控制字元、bidi、非字串文字及不合法 eventId', async t => {
  const f = fixture(t)
  for (const text of ['', '  \n ', 'x'.repeat(MAX_TEXT_LENGTH + 1), 'a\0b', 'a\x1bb', 'a\u202eb', {}, '\ud800']) {
    assert.equal((await f.send('valid', { text })).status, 'error')
  }
  for (const eventId of ['', '../x', 'x\ny', 'x'.repeat(161), {}]) assert.equal((await f.send(eventId)).status, 'error')
  assert.equal((await f.send('length', { text: 'x'.repeat(MAX_TEXT_LENGTH) })).status, 'sent')
  assert.equal(`${f.calls[0].title}\n${f.calls[0].body}`.length, TELEGRAM_MAX_TEXT_LENGTH)
  assert.equal((await f.send('literal', { text: '<b>literal</b> *plain*' })).status, 'sent', '沒有 parse_mode，markup 只作字面文字')
})

test('文字包含原 credentials 拒絕傳送；eventId 與 transport error 不原樣輸出', async t => {
  const f = fixture(t)
  for (const text of [TOKEN, CHAT]) assert.equal((await f.send('secret', { text })).status, 'error')
  const result = await f.send(TOKEN, { transport: async () => { throw Error(`${TOKEN} ${CHAT}`) } })
  assert.equal(result.status, 'error')
  assert.equal(result.error, 'TRANSPORT_THREW')
  for (const value of [TOKEN, CHAT]) assert.ok(!`${JSON.stringify(result)}${ledger(f)}`.includes(value))
})

test('失敗或 ack 不確定事件不重試；認領先寫並 fsync，再叫 transport', async t => {
  const f = fixture(t)
  const first = await f.send('network', { transport: async () => {
    assert.match(ledger(f), /"status":"claimed"/)
    return { outcome: 'failed', error: `URL:${TOKEN}` }
  } })
  assert.equal(first.status, 'error')
  assert.equal(first.error, 'TRANSPORT_ERROR')
  const again = await f.send('network')
  assert.equal(again.status, 'deduped')
  assert.equal(again.prior_status, 'error')
  assert.equal(f.calls.length, 0)
})

test('claim 後中斷的 eventId 去重；壞帳本／未完成 JSON／時鐘倒退 fail closed', async t => {
  const f = fixture(t)
  await f.send('crash')
  const file = path.join(f.dir, 'events.jsonl')
  const claimLine = ledger(f).split('\n')[0] + '\n'
  fs.writeFileSync(file, claimLine)
  assert.equal((await f.send('crash')).prior_status, 'claimed')
  assert.equal((await f.send('future', { now: at(-1) })).error, 'CLOCK_ROLLBACK')
  for (const text of ['{broken', '{}\n', claimLine.slice(0, -1)]) {
    fs.writeFileSync(file, text)
    assert.equal((await f.send('corrupt')).error, 'STATE_INVALID')
  }
})

test('不同事件並行共享同一把鎖，busy 回可重試 error，不雙送', async t => {
  const f = fixture(t)
  let release
  const wait = new Promise(resolve => { release = resolve })
  const first = f.send('parallel:1', { transport: async () => { await wait; return { outcome: 'sent' } } })
  const second = await f.send('parallel:2')
  assert.equal(second.status, 'error')
  assert.equal(second.error, 'BUSY')
  release()
  assert.equal((await first).status, 'sent')
  assert.equal((await f.send('parallel:2')).status, 'sent')
})

test('拒絕 state dir 與 ledger symlink，不改其目標', async t => {
  const f = fixture(t)
  const target = path.join(f.root, 'other')
  fs.mkdirSync(target)
  fs.symlinkSync(target, f.dir)
  assert.equal((await f.send('symlink')).status, 'error')
  assert.deepEqual(fs.readdirSync(target), [])
  fs.unlinkSync(f.dir)
  fs.mkdirSync(f.dir)
  const secret = path.join(f.root, 'untouched')
  fs.writeFileSync(secret, 'original')
  fs.symlinkSync(secret, path.join(f.dir, 'events.jsonl'))
  assert.equal((await f.send('symlink-file')).status, 'error')
  assert.equal(fs.readFileSync(secret, 'utf8'), 'original')
})

test('CLI text-file 與 stdin，嚴格 flags，exit code 和安全 JSON', async t => {
  const f = fixture(t)
  const textFile = path.join(f.root, 'message.txt')
  fs.writeFileSync(textFile, '恢復正常')
  const run = argv => runImapAlertCli(argv, { podcastDir: f.root, env: {}, transport: async () => ({ outcome: 'sent' }), now: at(0), stdin: Buffer.from('stdin 本文') })
  assert.equal((await run(['--event-id', 'cli:file', '--text-file', textFile])).exitCode, 0)
  assert.equal((await run(['--event-id', 'cli:stdin', '--stdin', '--dry-run'])).result.status, 'dry_run')
  assert.equal((await run(['--check'])).exitCode, 0)
  for (const argv of [[], ['--text', TOKEN], ['--check', '--event-id', 'x'], ['--event-id', 'x', '--stdin', '--text-file', textFile], ['--event-id', 'x', '--stdin', '--stdin'], ['--event-id', 'x', '--text-file', '/no/such/file']]) {
    const r = await run(argv)
    assert.equal(r.exitCode, 2)
    assert.equal(r.result.status, 'error')
    assert.ok(!JSON.stringify(r).includes(TOKEN))
  }
  const invalid = await runImapAlertCli(['--event-id', 'binary', '--stdin'], { podcastDir: f.root, stdin: Buffer.from([0xff]), env: {} })
  assert.equal(invalid.exitCode, 2)
})

test('真正 CLI 從外部 cwd 執行，未知參數 JSON error exit 2，stderr 不漏輸入', () => {
  const script = fileURLToPath(new URL('./send-imap-alert.mjs', import.meta.url))
  const r = spawnSync(process.execPath, [script, '--unknown', TOKEN], { cwd: os.tmpdir(), encoding: 'utf8' })
  assert.equal(r.status, 2)
  assert.equal(JSON.parse(r.stdout).status, 'error')
  assert.equal(r.stderr, '')
  assert.ok(!r.stdout.includes(TOKEN))
})

test('預設 Telegram transport 經 fake HTTPS 使用 P3 env_file，未指定 parse_mode，不連網', async t => {
  const f = fixture(t)
  const original = https.request
  const seen = []
  t.after(() => { https.request = original })
  https.request = (url, options, response) => {
    const req = new EventEmitter()
    req.end = body => {
      seen.push({ url: String(url), body: JSON.parse(body) })
      setImmediate(() => {
        const res = Readable.from([Buffer.from('{"ok":true}')])
        res.statusCode = 200
        response(res)
      })
    }
    return req
  }
  const r = await f.send('real-path', { transport: null, text: 'x'.repeat(MAX_TEXT_LENGTH), env: { TELEGRAM_BOT_TOKEN: 'WRONG', TELEGRAM_CHAT_ID: 'WRONG' } })
  assert.equal(r.status, 'sent')
  assert.equal(seen.length, 1)
  assert.ok(seen[0].url.includes(TOKEN))
  assert.equal(seen[0].body.chat_id, CHAT)
  assert.equal(seen[0].body.text.length, TELEGRAM_MAX_TEXT_LENGTH)
  assert.ok(seen[0].body.text.startsWith(PREFIX + '\n'))
  assert.equal(seen[0].body.parse_mode, undefined)
})

test('連續失敗也消耗全域額度，防止短時間重試風暴', async t => {
  const f = fixture(t)
  const transport = async () => ({ outcome: 'failed', error: 'NETWORK_ERROR' })
  for (let i = 0; i < 6; i++) assert.equal((await f.send(`failure:${i}`, { transport })).status, 'error')
  assert.equal((await f.send('failure:6', { transport })).status, 'rate_limited')
})

test('跨程序鎖持有者 SIGKILL 後 kernel 釋锁；已 claim 事件不再送，其他事件可送', async t => {
  const f = fixture(t)
  const moduleUrl = new URL('./send-imap-alert.mjs', import.meta.url).href
  const child = spawn(process.execPath, ['--input-type=module', '-e', `
    import { sendImapAlert } from ${JSON.stringify(moduleUrl)};
    await sendImapAlert({ podcastDir: ${JSON.stringify(f.root)}, env: {}, eventId: 'killed', text: '到期',
      now: new Date('2026-10-13T08:00:00.000Z'), transport: async () => {
        console.log('CLAIMED'); await new Promise(() => { setInterval(() => {}, 1000) });
      } });
  `], { stdio: ['ignore', 'pipe', 'pipe'] })
  t.after(() => child.kill('SIGKILL'))
  const closed = new Promise(resolve => child.once('close', resolve))
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error('CHILD_TIMEOUT')), 30_000)
    child.once('error', error => { clearTimeout(timer); reject(error) })
    child.stdout.once('data', data => { clearTimeout(timer); assert.match(String(data), /CLAIMED/); resolve() })
    child.once('exit', () => { clearTimeout(timer); reject(Error('CHILD_EARLY_EXIT')) })
  })
  assert.equal((await f.send('other')).error, 'BUSY')
  child.kill('SIGKILL')
  await closed
  const duplicate = await f.send('killed')
  assert.equal(duplicate.status, 'deduped')
  assert.equal(duplicate.prior_status, 'claimed')
  assert.equal((await f.send('other')).status, 'sent')
  assert.equal(f.calls.length, 1)
})
