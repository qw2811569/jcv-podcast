import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const CLI = fileURLToPath(new URL('./podcast-ops-status.mjs', import.meta.url))
const NOW = '2026-10-10T12:00:00.000Z'
const SECRET = 'SECRET_SENTINEL'
const hash = raw => crypto.createHash('sha256').update(raw).digest('hex')
function fixture(t) {
  const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'a05-cli-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  return root
}
function put(root, rel, value) {
  fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true })
  fs.writeFileSync(path.join(root, rel), value)
}
function snapshot(root) {
  const rows = []
  function visit(rel) {
    for (const name of fs.readdirSync(path.join(root, rel)).sort()) {
      const file = path.posix.join(rel, name)
      const stat = fs.lstatSync(path.join(root, file))
      if (stat.isSymbolicLink()) rows.push([file, 'symlink', fs.readlinkSync(path.join(root, file))])
      else if (stat.isDirectory()) { rows.push([file, 'directory']); visit(file) }
      else { const raw = fs.readFileSync(path.join(root, file)); rows.push([file, raw.length, hash(raw), raw.toString('base64')]) }
    }
  }
  visit('')
  return rows
}
function child(root, argv) {
  return spawnSync(process.execPath, argv, {
    cwd: root, env: { HOME: root, TMPDIR: root, LANG: 'C.UTF-8' },
    encoding: 'utf8', timeout: 15000, maxBuffer: 1024 * 1024,
  })
}
function run(root, args) { return child(root, [CLI, ...args]) }
function base(root) { return ['--podcast-dir', root, '--episode', 'ep63', '--now', NOW] }
function succeeded(result) {
  assert.equal(result.error, undefined)
  assert.equal(result.signal, null)
  assert.equal(result.status, 0)
  assert.equal(result.stderr, '')
  return JSON.parse(result.stdout)
}
function failed(result) {
  assert.equal(result.error, undefined)
  assert.equal(result.signal, null)
  assert.notEqual(result.status, 0)
  assert.equal(result.stdout, '')
  assert.equal(result.stderr, 'OPS_ARGUMENTS\n')
  assert.ok(!result.stderr.includes(SECRET))
}

test('--help is read-only display documentation, not a recording acceptance', t => {
  const root = fixture(t)
  const before = snapshot(root)
  const help = succeeded(run(root, ['--help']))
  assert.equal(help.read_only, true)
  assert.equal(help.ready, false)
  assert.equal(help.exit_0_means, 'DISPLAY_SUCCEEDED_NOT_RECORDING_GATE_PASS')
  assert.match(help.usage, /--podcast-dir absoluteDir --episode epN/)
  assert.deepEqual(snapshot(root), before)
})

test('CLI empty and synthetic evidence roots display UNKNOWN with exit 0 and zero writes', t => {
  const root = fixture(t)
  const emptyBefore = snapshot(root)
  const empty = succeeded(run(root, base(root)))
  assert.equal(empty.ready, false)
  assert.equal(empty.recording_gate.state, 'NOT_EVALUATED')
  assert.equal(empty.script.author.reason, 'MISSING')
  assert.equal(empty.public_rss.reason, 'RSS_NOT_CHECKED')
  assert.equal(empty.mobile_received.state, 'UNKNOWN')
  assert.equal(empty.principal_ack.state, 'UNKNOWN')
  assert.deepEqual(snapshot(root), emptyBefore)
  put(root, 'data/author-jobs/ep63/latest.json', JSON.stringify({
    schema_version: 'podcast-author/v1', episode: 'ep63', status: 'READY', checked_at: '2026-10-10T11:59:00Z',
    body: SECRET, url: `https://api.telegram.org/bot${SECRET}/sendMessage`, error: SECRET,
  }))
  put(root, 'data/production-notify/state.json', JSON.stringify({ 'delivery:ep63': {
    key: 'delivery:ep63', episode: 'ep63', episode_resolved: true, signature: hash('fake-only'),
    outcome: 'sent', channel: 'telegram', at: '2026-10-10T11:59:00Z', ack: true, mobile: true, body: SECRET,
  } }))
  put(root, 'data/production-notify/telegram-channel.json', JSON.stringify({ env_file: path.join(root, 'fake-secret.env') }))
  put(root, 'fake-secret.env', `fixture-only TOKEN=${SECRET}`)
  const before = snapshot(root)
  const deadline = '2026-10-10T22:13:14.1200+08:00'
  const result = run(root, [...base(root), '--max-age-ms', '3600000', '--deadline', deadline])
  const p = succeeded(result)
  assert.equal(p.ready, false)
  assert.equal(p.recording_gate.state, 'NOT_EVALUATED')
  assert.equal(p.observed_at, NOW)
  assert.equal(p.script.author.state, 'UNKNOWN')
  assert.equal(p.script.author.reason, 'PRODUCER_VERSION_NOT_VERIFIED')
  assert.equal(p.notification_transport.records[0].state, 'REPORTED_SENT_UNBOUND')
  assert.equal(p.mobile_received.state, 'UNKNOWN')
  assert.equal(p.principal_ack.state, 'UNKNOWN')
  assert.equal(p.deadline.declared_at, deadline)
  assert.equal(p.deadline.state, 'UNKNOWN')
  assert.ok(!result.stdout.includes(SECRET))
  const again = succeeded(run(root, [...base(root), '--max-age-ms', '3600000', '--deadline', deadline]))
  assert.deepEqual(again, p)
  assert.deepEqual(snapshot(root), before)
})

test('CLI rejects missing, duplicate, unknown, numeric/time/path arguments without echoing secrets', t => {
  const root = fixture(t)
  fs.mkdirSync(path.join(root, 'plain'))
  fs.symlinkSync(root, path.join(root, 'linked-root'))
  const before = snapshot(root)
  const cases = [
    [], ['--podcast-dir', root], ['--episode', 'ep63'], ['--podcast-dir'],
    ['--help', SECRET], [...base(root), '--episode', 'ep62'],
    [...base(root), '--podcast-dir', root], [...base(root), '--now', NOW],
    [...base(root), '--max-age-ms', '100', '--max-age-ms', '200'],
    [...base(root), '--deadline', NOW, '--deadline', NOW],
    [...base(root), `--unknown-${SECRET}`, SECRET], [...base(root), SECRET],
    ['--podcast-dir', root, '--episode', ''], ['--podcast-dir', root, '--episode', `ep63/${SECRET}`],
    ['--podcast-dir', root, '--episode', '../ep63'], ['--podcast-dir', root, '--episode', 'ep0'],
    ['--podcast-dir', root, '--episode', 'ep063'], ['--podcast-dir', root, '--episode', 'ep9007199254740992'],
    ['--podcast-dir', 'relative', '--episode', 'ep63'],
    ['--podcast-dir', `${root}/plain/../plain`, '--episode', 'ep63'],
    ['--podcast-dir', path.join(root, 'linked-root'), '--episode', 'ep63'],
    ['--podcast-dir', path.join(root, 'linked-root/plain'), '--episode', 'ep63'],
    ['--podcast-dir', `${root}/no-such-${SECRET}`, '--episode', 'ep63'],
    ...['NaN', 'Infinity', '-1', '0', '1.5', '1e3', '9007199254740992', SECRET].map(v => [...base(root), '--max-age-ms', v]),
    ...['garbage', SECRET, '2026-02-30T12:00:00Z', '2026-10-10T12:00:00'].map(v => ['--podcast-dir', root, '--episode', 'ep63', '--now', v]),
    ...['garbage', SECRET, '2026-02-30T12:00:00Z', '2026-10-10T12:00:00'].map(v => [...base(root), '--deadline', v]),
  ]
  for (const args of cases) failed(run(root, args))
  assert.deepEqual(snapshot(root), before)
})

// A fresh child instruments all listed imports, not just a cached helper import.
// ESM source loading is allowed; application data reads, mutations, transport,
// subprocess calls and import-time stdout/stderr are recorded independently.
const IMPORT_GUARD = String.raw`
import fs from 'node:fs';
import child from 'node:child_process';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import tls from 'node:tls';
import { syncBuiltinESMExports } from 'node:module';
const events = { reads: [], writes: [], network: [], spawn: [], output: [] };
const undo = [];
const sourceFD = new Set();
// 模組載入器把靜態 import 的 JSON 當原始碼讀（傳的是 URL）；只認這一份，程式自己用路徑讀檔照樣算。
const source = value => typeof value === 'string' && value.endsWith('.mjs') || value instanceof URL && (value.pathname.endsWith('.mjs') || value.pathname.endsWith('/lib/emergency-closures.json'));
function patch(object, method, make) {
  if (typeof object[method] !== 'function') return;
  const original = object[method]; undo.push(() => { object[method] = original });
  object[method] = make(original);
}
function block(bucket, name) { return () => { events[bucket].push(name); throw Error('guarded import side effect') } }
for (const name of ['readFileSync', 'readdirSync', 'statSync', 'lstatSync', 'realpathSync', 'accessSync']) {
  patch(fs, name, original => (file, ...args) => {
    if (!source(file)) events.reads.push(name);
    return original(file, ...args);
  });
}
patch(fs, 'openSync', original => (file, flags, ...args) => {
  const write = typeof flags === 'string' ? /[wa+]/u.test(flags) : flags & (fs.constants.O_WRONLY | fs.constants.O_RDWR | fs.constants.O_CREAT | fs.constants.O_TRUNC | fs.constants.O_APPEND);
  if (write) return block('writes', 'openSync')();
  if (!source(file)) events.reads.push('openSync');
  const fd = original(file, flags, ...args); if (source(file)) sourceFD.add(fd); return fd;
});
patch(fs, 'readSync', original => (fd, ...args) => { if (!sourceFD.has(fd)) events.reads.push('readSync'); return original(fd, ...args) });
patch(fs, 'closeSync', original => (fd, ...args) => { sourceFD.delete(fd); return original(fd, ...args) });
const writes = ['writeFile', 'writeFileSync', 'write', 'writeSync', 'appendFile', 'appendFileSync', 'rename', 'renameSync', 'rm', 'rmSync', 'mkdir', 'mkdirSync', 'unlink', 'unlinkSync', 'rmdir', 'rmdirSync', 'truncate', 'truncateSync', 'ftruncate', 'ftruncateSync', 'copyFile', 'copyFileSync', 'cp', 'cpSync', 'link', 'linkSync', 'symlink', 'symlinkSync', 'chmod', 'chmodSync', 'chown', 'chownSync', 'utimes', 'utimesSync', 'createWriteStream'];
for (const name of writes) patch(fs, name, () => block('writes', name));
for (const name of ['readFile', 'open', 'readdir', 'stat', 'lstat', 'realpath', 'access']) patch(fs.promises, name, original => (file, ...args) => { if (!source(file)) events.reads.push('promises.' + name); return original(file, ...args) });
for (const name of ['writeFile', 'appendFile', 'rename', 'rm', 'mkdir', 'unlink', 'rmdir', 'truncate', 'copyFile', 'cp', 'link', 'symlink', 'chmod', 'chown', 'utimes']) patch(fs.promises, name, () => block('writes', 'promises.' + name));
for (const name of ['spawn', 'spawnSync', 'exec', 'execSync', 'execFile', 'execFileSync', 'fork']) patch(child, name, () => block('spawn', name));
for (const [object, names] of [[http, ['request', 'get']], [https, ['request', 'get']], [net, ['connect', 'createConnection']], [tls, ['connect']]]) for (const name of names) patch(object, name, () => block('network', name));
patch(globalThis, 'fetch', () => block('network', 'fetch'));
for (const [name, stream] of [['stdout', process.stdout], ['stderr', process.stderr]]) patch(stream, 'write', () => value => { events.output.push(name + ':' + String(value)); return true });
syncBuiltinESMExports();
let importError = null;
try { for (const url of JSON.parse(process.argv[1])) await import(url) } catch (error) { importError = error.name }
finally { for (const restore of undo.reverse()) restore(); syncBuiltinESMExports() }
process.stdout.write(JSON.stringify({ events, importError }));
`

test('fresh import guards CLI, projection and helpers: zero application I/O, output, spawn or network', t => {
  const root = fixture(t)
  put(root, 'fake-secret.env', SECRET)
  const before = snapshot(root)
  const urls = [
    './lib/production-ops-evidence.mjs', './lib/production-ops-projection.mjs',
    './lib/notion-recording-delivery.mjs', './lib/transcript-authority.mjs', './podcast-ops-status.mjs',
  ].map(rel => new URL(rel, import.meta.url).href)
  const result = child(root, ['--input-type=module', '-e', IMPORT_GUARD, JSON.stringify(urls)])
  const report = succeeded(result)
  assert.equal(report.importError, null)
  assert.deepEqual(report.events, { reads: [], writes: [], network: [], spawn: [], output: [] })
  assert.deepEqual(snapshot(root), before)
})
