// Development relay transport. Secrets come only from the operator's environment.
// Uses the established Bridge terminal protocol, with a fixed P3 exchange endpoint.
import crypto from 'node:crypto'
import dns from 'node:dns/promises'
import { createRequire } from 'node:module'
import { bridgeTerminal } from './drive-session/bridge-transport.mjs'
const require = createRequire(import.meta.url)
const { WebSocket } = require('ws')

export function remoteSource(request) {
  if (!['list','receipt','deliver'].includes(request.action)) throw Error('EXCHANGE_ACTION')
  const data = Buffer.from(JSON.stringify(request)).toString('base64')
  return `import base64,importlib.util,json,sys\nsys.dont_write_bytecode=True\ns=importlib.util.spec_from_file_location('p3_exchange','/home/chenkuichen/app/jcv-podcast/podcast/tools/postrecord-correction-inbox.py')\nm=importlib.util.module_from_spec(s);s.loader.exec_module(m)\nm.verify_host()\nr=m.exchange(m.ROOT,json.loads(base64.b64decode('${data}')))\nprint(json.dumps(r))\nprint('__P3_EXCHANGE_COMPLETE__')`
}
export async function callBridge(request, env = process.env, dependencies = {}) {
  const lookup = dependencies.lookup || dns.lookup
  let base = env.AGENT_BRIDGE_REMOTE_URL?.replace(/\/$/u, '')
  const prefix = env.AGENT_BRIDGE_REMOTE_PREFIX || '/agent-bridge'
  if (!base) throw Error('BRIDGE_ENV_REQUIRED')
  if (!base.endsWith(prefix)) base += prefix
  const parsed = new URL(base)
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.search || parsed.hash) throw Error('BRIDGE_URL')
  const ips = await lookup(parsed.hostname, { all: true })
  if (!ips.length || !ips.every(ip => ip.address === '34.80.207.76')) throw Error('BRIDGE_TARGET_IP')
  const token = env.AGENT_BRIDGE_REMOTE_TOKEN
  const pin = env.AGENT_BRIDGE_REMOTE_PIN || env.AGENT_BRIDGE_DASHBOARD_PIN
  if (!token || !pin) throw Error('BRIDGE_ENV_REQUIRED')
  const source = remoteSource(request)
  const quote = value=>"'"+value.replaceAll("'","'\\''")+"'"
  const { output } = await bridgeTerminal({ base, token, pin,
    name:'p3-correction-'+crypto.randomUUID(), command:'/usr/bin/python3',
    args:['-c',quote(source)], maxOutputBytes:20*1024*1024 }, { WebSocket, ...dependencies })
  if (!output.trimEnd().endsWith('__P3_EXCHANGE_COMPLETE__')) throw Error('BRIDGE_NO_WITNESS')
  // Parse the final JSON line only; terminal banners/echo cannot count as a receipt.
  const lines=output.trimEnd().split(/\r?\n/u)
  return JSON.parse(lines.at(-2))
}
if (process.argv[1] && import.meta.url === new URL(process.argv[1],'file:').href) {
  try {
    let input=''
    for await (const chunk of process.stdin) { input+=chunk; if (Buffer.byteLength(input)>2*1024*1024) throw Error('BRIDGE_INPUT_SIZE') }
    process.stdout.write(JSON.stringify(await callBridge(JSON.parse(input)))+'\n')
  } catch { console.error('BRIDGE_RESULT_UNKNOWN');process.exitCode=2 }
}
