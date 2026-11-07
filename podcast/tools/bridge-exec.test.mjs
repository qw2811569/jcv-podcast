import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { createRequire } from 'node:module'
import { execFileSync } from 'node:child_process'
import { bridgeTerminal } from './lib/drive-session/bridge-transport.mjs'

// Use the already-installed Playwright ws bundle; no host credentials or Bridge.
const require = createRequire(import.meta.url)
const { ws: WebSocket, wsServer: WebSocketServer } = require(path.join(path.dirname(require.resolve('playwright-core/package.json')), 'lib/utilsBundle.js'))
const bridge = fs.readFileSync(new URL('./lib/drive-session/bridge-exec.mjs', import.meta.url), 'utf8')

test('101 MiB initial snapshot exceeds the old limit; actual Bridge client receives session:close with the new limit', { timeout: 30000 }, async () => {
  const initial = JSON.stringify({ type: 'sessions:snapshot', data: 'x'.repeat(101 * 1024 * 1024) })
  const server = new WebSocketServer({ host: '127.0.0.1', port: 0 })
  await new Promise(resolve => server.once('listening', resolve))
  const url = `ws://127.0.0.1:${server.address().port}`
  server.on('connection', socket => {
    socket.on('error', () => {})
    socket.send(initial, error => {
      if (error || socket.readyState !== WebSocket.OPEN) return
      socket.send(JSON.stringify({ type: 'terminal:data', sessionId: 'local-test', data: 'original\n__JCV_MAINT_EXIT__ 0\n' }))
      socket.send(JSON.stringify({ type: 'session:close', sessionId: 'local-test' }))
    })
  })
  try {
    const old = new WebSocket(url)
    const error = await new Promise(resolve => old.once('error', resolve))
    assert.equal(error.code, 'WS_ERR_UNSUPPORTED_MESSAGE_LENGTH')
    old.terminate()

    const written = new Map()
    let options
    class LocalSocket extends WebSocket {
      constructor(_url, supplied) { super(url, supplied); options = supplied }
    }
    // Execute the whole shipped client, replacing only I/O dependencies. Its
    // constructor, initial-message queue, event filtering and receipt stay real.
    const code = bridge.replace(/^import .*\n/gmu, '').replace("const directory = new URL('.', import.meta.url)", "const directory = new URL('file:///isolated/')")
    await vm.runInNewContext(`(async () => { ${code}\n})()`, {
      URL, Buffer, WebSocket: LocalSocket, setTimeout,
      bridgeTerminal: options => bridgeTerminal(options, {
        WebSocket: LocalSocket,
        fetch: async request => String(request).endsWith('/dashboard/login')
          ? { status: 200, headers: new Map([['set-cookie', 'fixture=local']]) }
          : { ok: true, json: async () => ({ ok: true, sessionId: 'local-test' }) },
      }),
      process: { argv: ['node', 'bridge-exec', 'local', 'reader.py'] },
      crypto: { randomUUID: () => 'local-id', createHash: require('node:crypto').createHash },
      dns: { lookup: async () => [{ address: '34.80.207.76' }] },
      fs: {
        readFileSync: file => String(file).endsWith('.env.local')
          ? 'AGENT_BRIDGE_REMOTE_URL=https://bridge.invalid\nAGENT_BRIDGE_REMOTE_TOKEN=fixture\nAGENT_BRIDGE_REMOTE_PIN=fixture'
          : 'print("original")',
        writeFileSync: (file, raw) => written.set(String(file), raw),
      },
      fetch: async request => String(request).endsWith('/dashboard/login')
        ? { status: 200, headers: new Map([['set-cookie', 'fixture=local']]) }
        : { ok: true, json: async () => ({ ok: true, sessionId: 'local-test' }) },
      console: { log() {} },
    })
    assert.equal(options.maxPayload, 1024 * 1024 * 1024)
    const receipt = JSON.parse(written.get('file:///isolated/local-transport.json'))
    assert.equal(receipt.closedObserved, true)
    assert.equal(receipt.exitCode, 0)
    assert.equal(written.get('file:///isolated/local.json'), 'original\n')
  } finally {
    for (const socket of server.clients) socket.terminate()
    await new Promise(resolve => server.close(resolve))
  }
})

test('feed retains Bridge heap; mirror and weekly keep original memory limits', () => {
  for (const name of ['drive-feed', 'blocked-data-mirror', 'weekly-market']) {
    const source = fs.readFileSync(new URL(`../../deploy/systemd-user/jcv-podcast-${name}.service`, import.meta.url), 'utf8')
    const command = source.split('\n').find(line => line.startsWith('ExecStart='))
    const option = command.match(/\bNODE_OPTIONS=(\S+)/u)?.[1]
    if (name !== 'drive-feed') {
      assert.equal(option, undefined)
      assert.match(source, /^MemoryHigh=1G$/mu)
      assert.match(source, /^MemoryMax=2G$/mu)
      continue
    }
    assert.equal(option, '--max-old-space-size=3072', name)
    const heap = Number(execFileSync('/usr/bin/env', ['-i', `NODE_OPTIONS=${option}`, process.execPath, '-p', 'require("node:v8").getHeapStatistics().heap_size_limit'], { encoding: 'utf8' }))
    assert.ok(heap >= 3072 * 1024 * 1024, name)
    assert.match(source, /^MemoryHigh=3G$/mu)
    assert.match(source, /^MemoryMax=4G$/mu)
  }
})
