// Development relay transport. Secrets come only from the operator's environment.
// Uses the established Bridge terminal protocol, with a fixed P3 exchange endpoint.
import crypto from 'node:crypto'
import dns from 'node:dns/promises'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const { WebSocket } = require('ws')

export function remoteSource(request) {
  if (!['list','receipt','deliver'].includes(request.action)) throw Error('EXCHANGE_ACTION')
  const data = Buffer.from(JSON.stringify(request)).toString('base64')
  return `import base64,importlib.util,json,sys\nsys.dont_write_bytecode=True\ns=importlib.util.spec_from_file_location('p3_exchange','/home/chenkuichen/app/jcv-podcast/podcast/tools/postrecord-correction-inbox.py')\nm=importlib.util.module_from_spec(s);s.loader.exec_module(m)\nm.verify_host()\nr=m.exchange(m.ROOT,json.loads(base64.b64decode('${data}')))\nprint(json.dumps(r))\nprint('__P3_EXCHANGE_COMPLETE__')`
}
export async function callBridge(request, env = process.env, dependencies = {}) {
  const fetcher = dependencies.fetch || fetch
  const lookup = dependencies.lookup || dns.lookup
  const Socket = dependencies.WebSocket || WebSocket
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
  const login = await fetcher(base + '/dashboard/login', { method:'POST',redirect:'manual',signal:AbortSignal.timeout(15000),
    headers:{'Content-Type':'application/json'},body:JSON.stringify({pin}) })
  const cookie = login.headers.get('set-cookie')?.split(';')[0]
  if (!cookie || ![200,302,303].includes(login.status)) throw Error('BRIDGE_LOGIN_FAILED')
  const ws = new Socket(base.replace(/^https:/u,'wss:')+'/',{headers:{Authorization:`Bearer ${token}`,Cookie:cookie},maxPayload:24*1024*1024})
  let sessionId, output='', closed=false, oversized=false, transportError=false
  const pending=[]
  function event(message) {
    if (!sessionId) { if (pending.length < 1000) pending.push(message); return }
    if (message.sessionId !== sessionId) return
    if (message.type === 'terminal:data') {
      output+=message.data
      if (Buffer.byteLength(output)>20*1024*1024) { oversized=true;output='';ws.close() }
    }
    if (message.type === 'session:close') closed=true
  }
  ws.on('message', raw=>{ try { event(JSON.parse(raw.toString())) } catch {} })
  ws.on('error',()=>{transportError=true})
  ws.on('close',()=>{ if (!closed) transportError=true })
  const timer=setTimeout(()=>ws.terminate(),200000)
  try {
    await new Promise((resolve,reject)=>{ws.once('open',resolve);ws.once('error',reject);ws.once('close',()=>reject(Error('BRIDGE_CLOSED')))})
    const source = remoteSource(request)
    const quote = value=>"'"+value.replaceAll("'","'\\''")+"'"
    const response = await fetcher(base+'/api/terminal/create',{method:'POST',signal:AbortSignal.timeout(20000),
      headers:{Authorization:`Bearer ${token}`,Cookie:cookie,'Content-Type':'application/json'},
      body:JSON.stringify({name:'p3-correction-'+crypto.randomUUID(),command:'/usr/bin/python3',
        args:['-c',quote(source)],confirm:'I-ACK-TERMINAL'})})
    const result=await response.json()
    if (!response.ok || !result.ok || !result.sessionId) throw Error('BRIDGE_TERMINAL_UNKNOWN')
    sessionId=result.sessionId
    for (const message of pending) event(message)
    const end=Date.now()+180000
    while (!closed) {
      if (oversized || transportError || Date.now()>end) throw Error('BRIDGE_RESULT_UNKNOWN')
      await new Promise(resolve=>setTimeout(resolve,100))
    }
    if (!output.trimEnd().endsWith('__P3_EXCHANGE_COMPLETE__')) throw Error('BRIDGE_NO_WITNESS')
    // Parse the final JSON line only; terminal banners/echo cannot count as a receipt.
    const lines=output.trimEnd().split(/\r?\n/u)
    return JSON.parse(lines.at(-2))
  } finally { clearTimeout(timer);ws.close() }
}
if (process.argv[1] && import.meta.url === new URL(process.argv[1],'file:').href) {
  try {
    let input=''
    for await (const chunk of process.stdin) { input+=chunk; if (Buffer.byteLength(input)>2*1024*1024) throw Error('BRIDGE_INPUT_SIZE') }
    process.stdout.write(JSON.stringify(await callBridge(JSON.parse(input)))+'\n')
  } catch { console.error('BRIDGE_RESULT_UNKNOWN');process.exitCode=2 }
}
