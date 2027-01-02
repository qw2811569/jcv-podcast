import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { telegramTransport } from './lib/telegram-transport.mjs'
import { runRecordingPreflightCli } from './podcast-recording-preflight.mjs'
import { sendOpsAlert } from './send-ops-alert.mjs'
import { tlsCertHint } from './lib/tls-alert-hint.mjs'
import { formatWriterPicksAlert } from './lib/research-mainline-writer-picks.mjs'

const TLS_CERT_HINT = '這是憑證問題，不是官方沒出檔：官方換了憑證，鎖死的憑證清單要更新（請 t8 做新的工具資料夾 -ca2）'
const TOOLS_DIR = path.dirname(fileURLToPath(import.meta.url))
const PYTHON_BIN = process.env.PODCAST_PYTHON_BIN || 'python3'

function runPy(code, args = []) {
  const run = spawnSync(PYTHON_BIN, ['-B', '-c', code, ...args], {
    encoding: 'utf8',
    timeout: 30_000,
    env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' },
  })
  assert.equal(run.status, 0, `python failed (${run.status}):\n${run.stdout}\n${run.stderr}`)
  return JSON.parse(run.stdout.trim())
}

function makeAlertFixture(t) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'jp132-tls-alert-')))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const podcastDir = path.join(root, 'podcast')
  const notifyDir = path.join(podcastDir, 'data/production-notify')
  fs.mkdirSync(notifyDir, { recursive: true })
  fs.writeFileSync(path.join(notifyDir, 'telegram-channel.json'), JSON.stringify({ enabled: true, env_file: '/unused.env' }))
  return podcastDir
}

function captureTelegram() {
  /** @type {string[]} */
  const calls = []
  const transport = telegramTransport({
    credentials: { token: 'fixture', chat: 'fixture' },
    fetchImpl: async (_url, request) => {
      calls.push(JSON.parse(request.body).text)
      return { status: 200, json: async () => ({ ok: true }) }
    },
  })
  return { calls, transport }
}

async function sendAndCapture(podcastDir, title, body, { env = {}, now = new Date('2027-01-02T06:00:00Z') } = {}) {
  const { calls, transport } = captureTelegram()
  const res = await sendOpsAlert({ podcastDir, title, body, env, now, transport })
  return { res, calls }
}

const PY_DRIVE_CASE = `
import datetime, importlib.util, json, socket, ssl, sys, tempfile, urllib.error
from pathlib import Path
from unittest import mock

tools = Path(sys.argv[1])
def load(name, p):
    spec = importlib.util.spec_from_file_location(name, p)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod

api = load('u', tools / 'lib/drive_api_uploader.py')
tick = load('t', tools / 'run-drive-receive-tick.py')
Reader = load('r', tools / 'lib/drive-api-reader.py').DriveApiReader
reader = Reader.__new__(Reader)
reader.api = api

class Clock(datetime.datetime):
    @classmethod
    def now(cls, tz=None):
        return cls(2027, 1, 2, 8, tzinfo=tz)

def make_err(kind):
    if kind == 'cert':
        return urllib.error.URLError(ssl.SSLCertVerificationError(1, 'certificate verify failed: Missing Subject Key Identifier'))
    if kind == 'timeout':
        return TimeoutError('timed out')
    return socket.gaierror(-2, 'Name or service not known')

out = {}
for kind in ('cert', 'timeout', 'dns'):
    h = api.Http(timeout=1)
    class Boom:
        def open(self, req, timeout=None): raise make_err(kind)
    h.opener = Boom()
    auth = api.Auth(dict(token_uri=api.GOOGLE_TOKEN_URI, client_id='id', client_secret='fake', refresh_token='fake'), h)
    drive = api.DriveApi(auth, h, read_retries=0)
    for mode in ('refresh', 'read'):
        if mode == 'read':
            auth.access_token, auth.expires_at = 'fake', float('inf')
        try:
            reader._call(drive._read, 'https://example.test/files')
        except ValueError as ve:
            reason = tick.stop_reason(ve)
            with tempfile.TemporaryDirectory() as tmp, mock.patch.object(tick.datetime, 'datetime', Clock), mock.patch.object(tick.subprocess, 'run') as send:
                send.return_value.stdout = b'{"action":"notified"}'
                contract = {'window': {'timezone': 'Asia/Taipei'}, 'podcast_dir': str(Path(tmp).resolve()), 'node_binary': 'node'}
                tick.notify_stop(contract, {'stage': 'discover', 'reason': reason}, '')
                title, body = send.call_args.args[0][-2:]
            out[kind + '_' + mode] = {'reason': reason, 'probe': tick.probe_reason(ve), 'title': title, 'body': body}
print(json.dumps(out))
`

const PY_AMBUSH_CASE = `
import contextlib, importlib.util, io, json, socket, ssl, sys, tempfile, urllib.error
from pathlib import Path
from unittest import mock

tools = Path(sys.argv[1])
spec = importlib.util.spec_from_file_location('b', tools / 'build-ambush-data.py')
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)

def make_err(kind):
    if kind == 'cert':
        return urllib.error.URLError(ssl.SSLCertVerificationError(1, 'certificate verify failed: Missing Subject Key Identifier'))
    if kind == 'timeout':
        return TimeoutError('timed out')
    return socket.gaierror(-2, 'Name or service not known')

out = {}
for kind in ('cert', 'timeout', 'dns'):
    with tempfile.TemporaryDirectory() as tmp:
        buf = io.StringIO()
        with (
            mock.patch.object(mod.urllib.request, 'urlopen', side_effect=make_err(kind)),
            mock.patch.object(mod.time, 'sleep'),
            contextlib.redirect_stderr(buf),
        ):
            rc = mod.main(['--air-date', '2027-01-08', '--out', tmp + '/out', '--cache-dir', tmp + '/cache', '--spacing', '0'])
        out[kind] = {'rc': rc, 'stderr': buf.getvalue().strip()}
print(json.dumps(out))
`

const PY_BIAOTAI_CASE = `
import importlib.util, json, socket, ssl, subprocess, sys, tempfile, urllib.error
from pathlib import Path
from unittest import mock

tools = Path(sys.argv[1])
spec = importlib.util.spec_from_file_location('s', tools / 'scan_biaotai.py')
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)

def make_err(kind):
    if kind == 'cert':
        return urllib.error.URLError(ssl.SSLCertVerificationError(1, 'certificate verify failed: Missing Subject Key Identifier'))
    if kind == 'timeout':
        return TimeoutError('timed out')
    return socket.gaierror(-2, 'Name or service not known')

out = {}
for kind in ('cert', 'timeout', 'dns'):
    with tempfile.TemporaryDirectory() as tmp:
        fetcher = mod.OfficialFetcher(Path(tmp))
        with (
            mock.patch.object(mod.urllib.request, 'urlopen', side_effect=make_err(kind)),
            mock.patch.object(mod.subprocess, 'run', side_effect=subprocess.CalledProcessError(60, ['curl'])),
            mock.patch.object(mod.time, 'sleep'),
        ):
            try:
                fetcher.json('TWSE MI_INDEX', 'https://example.test/mi', 'mi.json')
            except mod.DataAbort as exc:
                out[kind] = 'ABORT: ' + str(exc)
print(json.dumps(out))
`

const PY_PUBLIC_CTX_CASE = `
import importlib.util, json, socket, ssl, sys, tempfile, urllib.error
from pathlib import Path

tools = Path(sys.argv[1])
spec = importlib.util.spec_from_file_location('p', tools / 'public-release-context.py')
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)

def make_err(kind):
    if kind == 'cert':
        return urllib.error.URLError(ssl.SSLCertVerificationError(1, 'certificate verify failed: Missing Subject Key Identifier'))
    if kind == 'timeout':
        return TimeoutError('timed out')
    return socket.gaierror(-2, 'Name or service not known')

out = {}
with tempfile.TemporaryDirectory() as tmp:
    pod = Path(tmp)
    (pod / 'episode-registry.json').write_text(json.dumps({'episodes': {'ep86': {'air_date': '2027-01-08'}}}), encoding='utf-8')
    for kind in ('cert', 'timeout', 'dns'):
        def boom(_url, k=kind): raise make_err(k)
        ctx = mod.build_context(pod, 'ep86', fetcher=boom)
        out[kind] = ctx['podcast']['error']
print(json.dumps(out))
`

test('四個正式根連網入口：憑證失敗通知第一行帶 -ca2 提示，一般斷網（逾時／DNS）不帶', async (t) => {
  const drive = runPy(PY_DRIVE_CASE, [TOOLS_DIR])
  for (const cert of [drive.cert_refresh, drive.cert_read]) {
    assert.equal(cert.reason, 'CERTIFICATE_VERIFY_FAILED')
    assert.equal(cert.probe, cert.reason)
    assert.equal(cert.body, '2027-01-02 discover CERTIFICATE_VERIFY_FAILED')
  }

  const ambush = runPy(PY_AMBUSH_CASE, [TOOLS_DIR])
  assert.equal(ambush.cert.rc, 2)
  assert.match(ambush.cert.stderr, /certificate[_ ]verify[_ ]failed|sslcertverificationerror/i)

  const biaotai = runPy(PY_BIAOTAI_CASE, [TOOLS_DIR])
  assert.match(biaotai.cert, /CERTIFICATE_VERIFY_FAILED/i)

  const pubCtx = runPy(PY_PUBLIC_CTX_CASE, [TOOLS_DIR])
  assert.match(pubCtx.cert, /certificate[_ ]verify[_ ]failed|sslcertverificationerror/i)

  const ambushCertAlert = formatWriterPicksAlert({ status: 'DATA_UNAVAILABLE', episode: 'ep86', message: ambush.cert.stderr })
  const ambushTimeoutAlert = formatWriterPicksAlert({ status: 'DATA_UNAVAILABLE', episode: 'ep86', message: ambush.timeout.stderr })
  const ambushDnsAlert = formatWriterPicksAlert({ status: 'DATA_UNAVAILABLE', episode: 'ep86', message: ambush.dns.stderr })

  const entries = [
    ['drive-refresh', drive.cert_refresh.title, drive.cert_refresh.body, drive.timeout_refresh.body, drive.dns_refresh.body],
    ['drive-read', drive.cert_read.title, drive.cert_read.body, drive.timeout_read.body, drive.dns_read.body],
    ['ambush', ambushCertAlert.title, ambushCertAlert.body, ambushTimeoutAlert.body, ambushDnsAlert.body],
    ['biaotai', '誰先表態掃描失敗', biaotai.cert, biaotai.timeout, biaotai.dns],
    ['public-context', '公開回看失敗', pubCtx.cert, pubCtx.timeout, pubCtx.dns],
  ]

  for (const [label, title, certBody, timeoutBody, dnsBody] of entries) {
    const dir = makeAlertFixture(t)
    const disabled = await sendAndCapture(dir, title, certBody, { env: { PODCAST_DISABLE_TELEGRAM_ALERT: '1' } })
    assert.equal(disabled.res.action, 'disabled', `${label} disabled`)
    assert.equal(disabled.calls.length, 0)

    const cert = await sendAndCapture(dir, title, certBody)
    assert.equal(cert.res.action, 'notified', `${label} cert notified`)
    assert.equal(cert.calls[0].split('\n')[0], TLS_CERT_HINT, `${label} cert hint line 1`)

    const timeout = await sendAndCapture(dir, title, timeoutBody)
    assert.equal(timeout.calls[0].includes(TLS_CERT_HINT), false, `${label} timeout must not hint`)

    // Drive 的逾時和 DNS 會留下同一個安全代碼，分開測以免觸發去重。
    const dns = await sendAndCapture(makeAlertFixture(t), title, dnsBody)
    assert.equal(dns.calls[0].includes(TLS_CERT_HINT), false, `${label} dns must not hint`)
  }
})

test('sendOpsAlert：憑證提示不改去重鍵，也不重複加第二行', async (t) => {
  const dir = makeAlertFixture(t)
  const title = 'Drive 收稿停止'
  const body = '2027-01-02 discover CERTIFICATE_VERIFY_FAILED'
  const expectedKey = crypto.createHash('sha256').update(`${title}\n${body}`).digest('hex').slice(0, 16)

  const first = await sendAndCapture(dir, title, body)
  assert.deepEqual([first.res.action, first.res.key], ['notified', expectedKey])
  assert.equal(first.calls[0], `${TLS_CERT_HINT}\n${title}\n${body}`)

  const second = await sendAndCapture(dir, title, body, { now: new Date('2027-01-02T06:10:00Z') })
  assert.deepEqual([second.res.action, second.res.key], ['deduped', expectedKey])
  assert.equal(second.calls.length, 0)

  const already = `${TLS_CERT_HINT}\n${body}\n(retry)`
  const third = await sendAndCapture(dir, title, already, { now: new Date('2027-01-02T06:20:00Z') })
  assert.equal(third.calls[0].split(TLS_CERT_HINT).length - 1, 1)
  assert.equal(third.calls[0].split('\n')[0], TLS_CERT_HINT)
  const titleOnly = await sendAndCapture(dir, 'sslCertVerificationError', 'failed')
  assert.equal(titleOnly.calls[0], `${TLS_CERT_HINT}\nsslCertVerificationError\nfailed`)
})

function timerFixture(t) {
  const podcastDir = makeAlertFixture(t)
  const { calls, transport } = captureTelegram()
  const logs = [], runs = [], reminders = []
  const run = (result, { at = '2027-01-06T09:30:00+08:00', argv = [], env = {} } = {}) =>
    runRecordingPreflightCli({
      podcastDir, now: new Date(at), argv, log: line => logs.push(line),
      notify: async ({ result }) => {
        reminders.push(result.status)
        return { action: 'fake' }
      },
      env: { PODCAST_PYTHON_BIN: process.execPath, ...env },
      tlsTransport: transport,
      runTls: (binary, args, opts) => {
        runs.push({ binary, args, opts })
        return result
      },
    })
  return { run, calls, logs, runs, podcastDir, reminders }
}

test('定時錄前每次查一次，憑證通知首行、網域、台北日去重、停用與原檢查結果', async t => {
  const { run, calls, logs, runs } = timerFixture(t)
  const failures = ['a.test｜不通｜SSLCertVerificationError: bad', 'b.test｜不通｜CERTIFICATE_VERIFY_FAILED']
  const cert = { status: 2, stdout: [...failures, 'c.test｜不通｜TimeoutError', 'd.test｜通｜ok'].join('\n') }
  await run(cert, { env: { PODCAST_DISABLE_TELEGRAM_ALERT: '1' } })
  await run(cert, { argv: ['--no-notify'] })
  assert.deepEqual(calls, [])
  const code = await run(cert)
  assert.equal(calls.length, 1)
  assert.equal(calls[0].split('\n')[0], TLS_CERT_HINT)
  assert.match(calls[0], /a\.test/u)
  assert.match(calls[0], /b\.test/u)
  assert.doesNotMatch(calls[0], /[cd]\.test/u)
  assert.equal(runs[0].binary, process.execPath)
  assert.deepEqual(runs[0].args.slice(0, 2), ['-I', '-B'])
  assert.equal(path.basename(runs[0].args[2]), 'check-pinned-python-tls.py')
  assert.equal(runs[0].args.at(-1), 'formal-root')
  assert.equal(runs[0].opts.timeout, 60_000)
  assert.equal(await run({ status: 0, stdout: 'a.test｜通｜ok' }), code)
  assert.match(logs.at(-1), /notify: fake|NOT_DUE/u)
  await run({ ...cert, stdout: failures.reverse().join('\n') }, { at: '2027-01-06T12:30:00+08:00' })
  assert.equal(calls.length, 1)
  await run(cert, { at: '2027-01-07T20:00:00+08:00' })
  assert.equal(calls.length, 2)
  assert.equal(runs.length, 6)
})

test('只有網路失敗或逾時留紀錄，啟動失敗與設定錯獨立通知，收件不做握手', async t => {
  const { run, calls, logs, runs } = timerFixture(t)
  for (const result of [
    { status: 1, stdout: 'offline.test｜不通｜TimeoutError' },
    { status: null, error: { code: 'ETIMEDOUT' } },
  ]) {
    logs.length = 0
    await run(result)
    assert.match(logs[0], /TLS.*連不上/u)
    assert.deepEqual(calls, [])
  }
  for (const result of [
    { status: null, error: { code: 'ENOENT' } },
    { status: 2, stdout: '', stderr: 'cannot open file' },
    { status: 2, stdout: 'TLS_ENV｜不通｜cafile 缺失' },
    { status: 1, stdout: '', stderr: 'Traceback' },
  ]) {
    const other = timerFixture(t)
    assert.notEqual(await other.run(result), 0)
    assert.match(other.calls[0], /^憑證檢查沒跑起來/u)
    assert.doesNotMatch(other.calls[0], /-ca2/u)
  }
  await run(null, { env: { PODCAST_PYTHON_BIN: '/missing/test-python' } })
  assert.match(calls[0], /^憑證檢查沒跑起來/u)
  await assert.rejects(run(null, { argv: ['--received'] }), /PREFLIGHT/u)
  assert.equal(runs.length, 2)
})

test('已收稿的定時提醒仍實際啟動指定程式一次，憑證通知不覆蓋提醒', async t => {
  const podcastDir = makeAlertFixture(t)
  const bin = path.join(podcastDir, 'test-python')
  const marker = path.join(podcastDir, 'arguments')
  fs.writeFileSync(bin, `#!/bin/sh
printf '%s\\n' "$@" >> "${marker}"
printf 'offline.test｜不通｜SSLCertVerificationError: untrusted\\n'
exit 2
`, { mode: 0o700 })
  fs.writeFileSync(path.join(podcastDir, '..', '.podcast-local.json'), JSON.stringify({ recordingNotionWriter: 'claude-app' }))
  const revision = path.join(podcastDir, 'data/drive-candidates/ep86/r0')
  fs.mkdirSync(revision, { recursive: true })
  fs.writeFileSync(path.join(revision, 'delivery-state.json'), JSON.stringify({ status: 'DELIVERED', complete: true }))
  fs.writeFileSync(path.join(podcastDir, 'episode-registry.json'),
    JSON.stringify({ active_episode: 'ep86', episodes: { ep86: { episode: 86, air_date: '2027-01-06', slot_type: 'wed' } } }))
  const { calls, transport } = captureTelegram()
  const logs = []
  await runRecordingPreflightCli({
    argv: [], podcastDir, now: new Date('2027-01-06T12:30:00+08:00'),
    env: { PODCAST_PYTHON_BIN: bin }, tlsTransport: transport,
    notify: async () => ({ action: 'fake' }), log: line => logs.push(line),
  })
  assert.deepEqual(fs.readFileSync(marker, 'utf8').trim().split('\n'),
    ['-I', '-B', path.join(TOOLS_DIR, 'check-pinned-python-tls.py'), 'formal-root'])
  assert.deepEqual(calls, [`${TLS_CERT_HINT}\noffline.test`])
  assert.match(logs.at(-1), /REMINDER/u)
  const code = await runRecordingPreflightCli({
    argv: ['--no-notify'], podcastDir, now: new Date('2027-01-06T12:30:00+08:00'),
    env: { PODCAST_PYTHON_BIN: '/missing/python' }, log: line => logs.push(line),
  })
  assert.match(logs.at(-1), /REMINDER/u)
  assert.notEqual(code, 0)
})

test('週五尚未收稿，Python 缺失與設定損壞仍保留 NOT_DUE，但排程失敗', async t => {
  const at = '2027-01-08T09:30:00+08:00'
  const { run, calls, logs, runs, podcastDir, reminders } = timerFixture(t)
  fs.writeFileSync(path.join(podcastDir, '..', '.podcast-local.json'), JSON.stringify({ recordingNotionWriter: 'claude-app' }))
  fs.writeFileSync(path.join(podcastDir, 'episode-registry.json'),
    JSON.stringify({ active_episode: 'ep87', episodes: { ep87: { episode: 87, air_date: '2027-01-08', slot_type: 'fri' } } }))
  const missing = { PODCAST_PYTHON_BIN: '/missing/python' }
  assert.notEqual(await run(null, { at, env: missing }), 0)
  assert.equal(calls.length, 1)
  assert.match(calls[0], /^憑證檢查沒跑起來\nPINNED_PYTHON_MISSING/u)
  assert.equal(JSON.parse(logs.at(-1)).status, 'NOT_DUE')
  assert.notEqual(await run(null, { at, env: missing, argv: ['--no-notify'] }), 0)
  assert.equal(runs.length, 0)
  for (const result of [
    { status: 1, stdout: 'offline.test｜不通｜TimeoutError' },
    { status: null, error: { code: 'ETIMEDOUT' } },
  ]) assert.equal(await run(result, { at }), 0)
  assert.equal(calls.length, 1)
  assert.deepEqual(reminders, [])
  assert.notEqual(await run(null, { at: '2027-01-08T18:52:00+08:00', env: missing }), 0)
  assert.deepEqual(reminders, ['CODE_ACTION_REQUIRED'])
  assert.equal(calls.length, 1)
  const read = fs.readFileSync
  t.mock.method(fs, 'readFileSync', (file, ...args) =>
    String(file).endsWith('/lib/pinned-python.json') ? '{}' : read(file, ...args))
  assert.notEqual(await run({ status: 0, stdout: 'a.test｜通｜ok' }, { at }), 0)
  assert.equal(calls.length, 2)
  assert.match(calls[1], /^憑證檢查沒跑起來/u)
  assert.equal(JSON.parse(logs.at(-1)).status, 'NOT_DUE')
  assert.equal(runs.length, 2)
})

test('同一份設定移除一個憑證字串時，Python 與 JS 一起停止命中', async t => {
  const dir = makeAlertFixture(t)
  const config = JSON.parse(fs.readFileSync(path.join(TOOLS_DIR, 'lib/pinned-python.json'), 'utf8'))
  const file = path.join(dir, 'pinned-python.json')
  for (const name of ['pinned_python.py', 'tls-alert-hint.mjs']) {
    fs.copyFileSync(path.join(TOOLS_DIR, 'lib', name), path.join(dir, name))
  }
  const hint = (await import(path.join(dir, 'tls-alert-hint.mjs'))).tlsCertHint
  const message = 'test: Certificate Verify Failed'
  assert.equal(tlsCertHint(message), TLS_CERT_HINT)
  for (const expected of [true, false]) {
    if (!expected) config.tls_cert_markers = config.tls_cert_markers.filter(word => word.toLowerCase() !== 'certificate verify failed')
    fs.writeFileSync(file, JSON.stringify(config))
    assert.equal(hint(message), expected ? TLS_CERT_HINT : '')
    assert.equal(runPy(`
import json, runpy, sys
check = runpy.run_path(sys.argv[1])['certificate_verification_failed']
print(json.dumps(check(RuntimeError(sys.argv[2]))))
`, [path.join(dir, 'pinned_python.py'), message]), expected)
  }
})

test('憑證清單不存在、JSON 壞、缺欄位或空陣列時仍送出普通通知', async t => {
  const read = fs.readFileSync
  for (const contents of [null, '{', '{}', '{"tls_cert_markers":[]}']) {
    const podcastDir = makeAlertFixture(t)
    const mockRead = t.mock.method(fs, 'readFileSync', (file, ...args) => {
      if (!String(file).endsWith('/lib/pinned-python.json')) return read(file, ...args)
      if (contents === null) throw Object.assign(new Error('missing'), { code: 'ENOENT' })
      return contents
    })
    try {
      const { res, calls } = await sendAndCapture(podcastDir, '錄前缺件', '尚未收到稿件')
      assert.equal(res.action, 'notified')
      assert.deepEqual(calls, ['憑證檢查沒跑起來\n錄前缺件\n尚未收到稿件'])
    } finally {
      mockRead.mock.restore()
    }
  }
})
