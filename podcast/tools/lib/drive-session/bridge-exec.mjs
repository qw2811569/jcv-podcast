import fs from 'node:fs'
import crypto from 'node:crypto'
import dns from 'node:dns/promises'
import { fileURLToPath } from 'node:url'
import { loadBridgeDependencies, redactBridgeDiagnostic } from './bridge-local-config.mjs'
if (process.platform === 'darwin') throw Error('LEGACY_CLOUD_FEED_DISABLED_ON_MAC')
try {
const directory = new URL('.', import.meta.url)
const read = name => fs.readFileSync(new URL(name, directory), 'utf8')
const { WebSocket, values } = loadBridgeDependencies(fileURLToPath(new URL('../../../', import.meta.url)))
let base = values.AGENT_BRIDGE_REMOTE_URL.replace(/\/$/, '')
const prefix = values.AGENT_BRIDGE_REMOTE_PREFIX || '/agent-bridge'
if (!base.endsWith(prefix)) base += prefix
let parsed
try { parsed = new URL(base) } catch { throw Error('invalid production URL') }
if (parsed.username || parsed.password || parsed.search || parsed.hash || parsed.protocol !== 'https:') throw Error('invalid production URL')
const ips = await dns.lookup(parsed.hostname, { all: true })
if (!ips.some(x => x.address === '34.80.207.76')) throw Error('target IP mismatch')
const label = process.argv[2]
const source = read(process.argv[3])
const outputPath = new URL(`${label}.json`, directory)
const wrapper = `import base64,sys\nrc=0\ntry:\n exec(compile(base64.b64decode("${Buffer.from(source).toString('base64')}"),"<sealed-maintenance>","exec"))\nexcept SystemExit as e:\n rc=e.code if isinstance(e.code,int) else 1\nexcept Exception:\n import traceback;traceback.print_exc();rc=1\nprint("\\n__JCV_MAINT_EXIT__",rc,flush=True)\nsys.exit(rc)`
// The live production terminal uses a shell to join args; quote one argument explicitly.
const shellQuote = value => "'" + value.replaceAll("'", "'\\'" + "'") + "'"
const receiptPath = new URL(`${label}-transport.json`, directory)
const name = `codex-p3-env-${label}-${crypto.randomUUID().slice(0, 8)}`
const token = values.AGENT_BRIDGE_REMOTE_TOKEN
const pin = values.AGENT_BRIDGE_REMOTE_PIN || values.AGENT_BRIDGE_DASHBOARD_PIN
if (!pin) throw Error('no locally configured production dashboard login')
const login = await fetch(base + '/dashboard/login', { method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pin }) })
const cookie = login.headers.get('set-cookie')?.split(';')[0]
if (!cookie || ![200, 302, 303].includes(login.status)) throw Error(`dashboard login failed ${login.status}`)
const ws = new WebSocket(base.replace(/^https:/, 'wss:') + '/', { headers: { Authorization: `Bearer ${token}`, Cookie: cookie }, maxPayload: 1024 * 1024 * 1024 })
let sessionId, output = '', closed = false, oversized = false
const pending = []
function event(msg) {
  if (!sessionId) { pending.push(msg); return }
  if (msg.sessionId !== sessionId) return
  if (msg.type === 'terminal:data') { output += msg.data; if (Buffer.byteLength(output) > 18 * 1024 * 1024) { oversized = true; output = ''; ws.close() } }
  if (msg.type === 'session:close') closed = true
}
ws.on('message', raw => { try { event(JSON.parse(raw.toString())) } catch {} })
await new Promise((resolve, reject) => { ws.once('open', resolve); ws.once('error', reject) })
try {
  const response = await fetch(base + '/api/terminal/create', {
    method: 'POST', headers: { Authorization: `Bearer ${token}`, Cookie: cookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, command: '/usr/bin/sudo', args: ['-n', '/usr/bin/python3', '-c', shellQuote(wrapper)], confirm: 'I-ACK-TERMINAL' }),
  })
  const result = await response.json()
  if (!response.ok || !result.ok) throw Error(`terminal request failed ${response.status}`)
  sessionId = result.sessionId
  for (const msg of pending) event(msg)
  const deadline = Date.now() + 180000
  while (!closed) {
    if (oversized) throw Error('BRIDGE_OUTPUT_BYTES_LIMIT')
    if (Date.now() > deadline) throw Error(`terminal completion timeout: ${sessionId}`)
    await new Promise(resolve => setTimeout(resolve, 300))
  }
  const exitMatch = output.match(/\n__JCV_MAINT_EXIT__ (\d+)\s*$/)
  if (!exitMatch) throw Error(`no external exit witness: ${sessionId}`)
  const exitCode = Number(exitMatch[1])
  output = output.slice(0, exitMatch.index).trim() + '\n'
  if (exitCode !== 0) output = redactBridgeDiagnostic(output, [token, values.AGENT_BRIDGE_REMOTE_PIN,
    values.AGENT_BRIDGE_DASHBOARD_PIN, cookie, cookie.slice(cookie.indexOf('=') + 1)])
  fs.writeFileSync(outputPath, output, { mode: 0o600 })
  const receipt = { at: new Date().toISOString(), base, name, sessionId, sourceSha256: crypto.createHash('sha256').update(source).digest('hex'), closedObserved: true, exitCode, outputBytes: Buffer.byteLength(output), tokenPrinted: false, pinPrinted: false, cookiePrinted: false, dashboardLoginStatus: login.status, method: 'existing authenticated production Bridge operator terminal; no model dispatch, no credential copying' }
  fs.writeFileSync(receiptPath, JSON.stringify(receipt, null, 2) + '\n')
  console.log(JSON.stringify(receipt))
} finally { ws.close() }
} catch (error) {
  // Do not emit native URL/HTTP/config/WS error objects or remote response bodies.
  const message = String(error?.message ?? '')
  const safe = /^(?:(?:dashboard login|terminal request) failed [1-5]\d\d|Unexpected server response: [1-5]\d\d|invalid production URL|target IP mismatch|no locally configured production dashboard login|BRIDGE_OUTPUT_BYTES_LIMIT)$/u
  const code = [error?.code, error?.cause?.code].find(value => /^(?:ENOTFOUND|EAI_AGAIN|ETIMEDOUT|ECONNREFUSED|ECONNRESET|CERT_HAS_EXPIRED)$/u.test(value))
  console.error(safe.test(message) ? message : `BRIDGE_OPERATOR_FAILED${code ? ': ' + code : ''}`)
  process.exitCode = 1
}
