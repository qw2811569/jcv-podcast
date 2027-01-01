import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { sendOpsAlert } from './send-ops-alert.mjs'
import { TLS_CERT_HINT } from './lib/tls-alert-hint.mjs'
import { formatWriterPicksAlert } from './lib/research-mainline-writer-picks.mjs'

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
  const notifyDir = path.join(root, 'data/production-notify')
  fs.mkdirSync(notifyDir, { recursive: true })
  fs.writeFileSync(path.join(notifyDir, 'telegram-channel.json'), JSON.stringify({ enabled: true, env_file: '/unused.env' }))
  return root
}

async function sendAndCapture(podcastDir, title, body, { env = {}, now = new Date('2027-01-02T06:00:00Z') } = {}) {
  /** @type {Array<{ title: string, body: string }>} */
  const calls = []
  const res = await sendOpsAlert({
    podcastDir,
    title,
    body,
    env,
    now,
    transport: async (msg) => { calls.push(msg); return { outcome: 'sent', channel: 'telegram' } },
  })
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
    assert.equal(cert.calls[0].body.split('\n')[0], TLS_CERT_HINT, `${label} cert hint line 1`)

    const timeout = await sendAndCapture(dir, title, timeoutBody)
    assert.equal(timeout.calls[0].body.includes(TLS_CERT_HINT), false, `${label} timeout must not hint`)

    // Drive 的逾時和 DNS 會留下同一個安全代碼，分開測以免觸發去重。
    const dns = await sendAndCapture(makeAlertFixture(t), title, dnsBody)
    assert.equal(dns.calls[0].body.includes(TLS_CERT_HINT), false, `${label} dns must not hint`)
  }
})

test('sendOpsAlert：憑證提示不改去重鍵，也不重複加第二行', async (t) => {
  const dir = makeAlertFixture(t)
  const title = 'Drive 收稿停止'
  const body = '2027-01-02 discover CERTIFICATE_VERIFY_FAILED'
  const expectedKey = crypto.createHash('sha256').update(`${title}\n${body}`).digest('hex').slice(0, 16)

  const first = await sendAndCapture(dir, title, body)
  assert.deepEqual([first.res.action, first.res.key], ['notified', expectedKey])
  assert.equal(first.calls[0].body, `${TLS_CERT_HINT}\n${body}`)

  const second = await sendAndCapture(dir, title, body, { now: new Date('2027-01-02T06:10:00Z') })
  assert.deepEqual([second.res.action, second.res.key], ['deduped', expectedKey])
  assert.equal(second.calls.length, 0)

  const already = `${TLS_CERT_HINT}\n${body}\n(retry)`
  const third = await sendAndCapture(dir, title, already, { now: new Date('2027-01-02T06:20:00Z') })
  assert.equal(third.calls[0].body.split(TLS_CERT_HINT).length - 1, 1)
})
