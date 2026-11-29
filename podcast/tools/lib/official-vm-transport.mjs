import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import crypto from 'node:crypto'
import os from 'node:os'

const execute = promisify(execFile)
// Transport only: the VM fetches the same public official URL. Date/schema/raw
// checks remain on the producer. Never relay credentials or arbitrary hosts.
// JP-109: the Mac mini writer has no jcv-dev relay host (GCP retired). The runner and the
// launchd scheduler set PODCAST_OFFICIAL_RELAY=disabled / PODCAST_RUNTIME_MODE=production-macmini;
// collectors then go direct and keep their existing missing-data handling.
export function officialRelayDisabled(env = process.env) {
  return env.PODCAST_OFFICIAL_RELAY === 'disabled' || env.PODCAST_RUNTIME_MODE === 'production-macmini'
}

export function supportsOfficialRelay(value, { env = process.env } = {}) {
  if (officialRelayDisabled(env)) return false
  try {
    const u = new URL(value)
    return u.protocol === 'https:' && u.hostname === 'www.tpex.org.tw'
      && !u.username && !u.password && !u.port && !u.hash
      && (/^\/openapi\/v1\/[A-Za-z0-9_]+$/.test(u.pathname)
        || /^\/www\/zh-tw\/(afterTrading|insti)\/[A-Za-z0-9]+$/.test(u.pathname))
  } catch { return false }
}

export async function fetchViaOfficialRelay(url, { run = execute, hostname = os.hostname() } = {}) {
  if (officialRelayDisabled()) throw new Error('Official relay disabled on this writer host')
  if (!supportsOfficialRelay(url)) throw new Error('Official relay URL is outside the public TPEx allowlist')
  const encoded = Buffer.from(url).toString('base64')
  const code = `(async()=>{const url=Buffer.from('${encoded}','base64').toString();const r=await fetch(url,{headers:{'User-Agent':'Mozilla/5.0 (podcast-market-collector; official-data)'},signal:AbortSignal.timeout(90000),redirect:'error'});if(!r.ok)throw Error('HTTP '+r.status);const body=await r.text();JSON.parse(body);process.stdout.write(JSON.stringify({url,body,fetched_at:new Date().toISOString()}))})().catch(e=>{process.stderr.write(e.message);process.exitCode=1})`
  // URL travels base64 inside a fixed remote command; no caller shell fragments.
  const command = `node -e '${code.replaceAll("'", "'\\''")}'`
  // The formal producer already runs on the relay host; SSH to itself adds an
  // unrelated host-key dependency to public official data collection.
  const local = hostname.split('.')[0] === 'jcv-dev'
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
