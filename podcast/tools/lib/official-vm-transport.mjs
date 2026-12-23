import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import crypto from 'node:crypto'
import os from 'node:os'

const execute = promisify(execFile)
// Transport only: the VM fetches the same public official URL. Date/schema/raw
// checks remain on the producer. Never relay credentials or arbitrary hosts.
export function supportsOfficialRelay(value) {
  try {
    const u = new URL(value)
    return u.protocol === 'https:' && u.hostname === 'www.tpex.org.tw'
      && !u.username && !u.password && !u.port && !u.hash
      && (/^\/openapi\/v1\/[A-Za-z0-9_]+$/.test(u.pathname)
        || /^\/www\/zh-tw\/(afterTrading|insti)\/[A-Za-z0-9]+$/.test(u.pathname))
  } catch { return false }
}

// JP-24: the SSH relay host (jcv-dev, old GCP) is retired. Off the relay host, the SSH
// fallback is off unless PODCAST_OFFICIAL_RELAY_SSH=1; callers then stay on direct fetch.
export const OFFICIAL_RELAY_SSH_ENV = 'PODCAST_OFFICIAL_RELAY_SSH'
const relayHostLocal = hostname => hostname.split('.')[0] === 'jcv-dev'
export function officialRelayEnabled({ hostname = os.hostname(), env = process.env } = {}) {
  return relayHostLocal(hostname) || env[OFFICIAL_RELAY_SSH_ENV] === '1'
}

export async function fetchViaOfficialRelay(url, { run = execute, hostname = os.hostname(), env = process.env } = {}) {
  if (!supportsOfficialRelay(url)) throw new Error('Official relay URL is outside the public TPEx allowlist')
  if (!officialRelayEnabled({ hostname, env })) throw new Error('OFFICIAL_RELAY_SSH_DISABLED')
  const encoded = Buffer.from(url).toString('base64')
  const code = `(async()=>{const url=Buffer.from('${encoded}','base64').toString();const r=await fetch(url,{headers:{'User-Agent':'Mozilla/5.0 (podcast-market-collector; official-data)'},signal:AbortSignal.timeout(90000),redirect:'error'});if(!r.ok)throw Error('HTTP '+r.status);const body=await r.text();JSON.parse(body);process.stdout.write(JSON.stringify({url,body,fetched_at:new Date().toISOString()}))})().catch(e=>{process.stderr.write(e.message);process.exitCode=1})`
  // URL travels base64 inside a fixed remote command; no caller shell fragments.
  const command = `node -e '${code.replaceAll("'", "'\\''")}'`
  // The formal producer already runs on the relay host; SSH to itself adds an
  // unrelated host-key dependency to public official data collection.
  const local = relayHostLocal(hostname)
  const executable = local ? process.execPath : '/usr/bin/ssh'
  const args = local ? ['-e', code] : ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=10', 'jcv-dev', command]
  const { stdout } = await run(executable, args, {
    timeout: 105000, maxBuffer: 32 * 1024 * 1024, encoding: 'utf8',
  })
  const envelope = JSON.parse(stdout)
  if (envelope.url !== url || typeof envelope.body !== 'string' || !Number.isFinite(Date.parse(envelope.fetched_at))) {
    throw new Error('Official relay response envelope mismatch')
  }
  const json = JSON.parse(envelope.body)
  if (!json || typeof json !== 'object') throw new Error('Official relay response must be JSON object/array')
  return { json, provenance: { transport: local ? 'local:jcv-dev' : 'ssh:jcv-dev', official_url: url,
    fetched_at: envelope.fetched_at, bytes: Buffer.byteLength(envelope.body),
    response_sha256: crypto.createHash('sha256').update(envelope.body).digest('hex') } }
}
