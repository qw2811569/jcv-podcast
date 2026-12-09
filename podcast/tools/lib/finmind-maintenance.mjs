import http from 'node:http'
import https from 'node:https'

// Recording-day and quota policy belong to the research gate.
export const FINMIND_MAINTENANCE = 'FINMIND_MAINTENANCE'
export const FINMIND_MAINTENANCE_EXIT = 75
const MAINTENANCE_MESSAGE = `${FINMIND_MAINTENANCE}：FinMind 維護中（台北週日 00:00 至 07:00），未送出這次請求。`
const taipei = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Asia/Taipei', weekday: 'short', hour: '2-digit', hourCycle: 'h23',
})

export function inFinMindMaintenance(now = new Date()) {
  const parts = taipei.formatToParts(now)
  return parts.find(p => p.type === 'weekday').value === 'Sun' &&
    Number(parts.find(p => p.type === 'hour').value) < 7
}

export class FinMindMaintenanceError extends Error {
  constructor() {
    super(MAINTENANCE_MESSAGE)
    this.code = FINMIND_MAINTENANCE
  }
}

export function assertFinMindAvailable(now) {
  if (inFinMindMaintenance(now)) throw new FinMindMaintenanceError()
}

// Only use this for an identified FinMind child command; 75 alone is not a receipt.
export function childFinMindMaintenance(status, stderr) {
  return status === FINMIND_MAINTENANCE_EXIT &&
    String(stderr ?? '').split('\n').some(line => line.startsWith(FINMIND_MAINTENANCE + '：'))
}

// A fresh socket may wait for DNS/TCP/TLS after request() returns. Do not call
// end(), write() or flushHeaders() until it is connected and the clock is checked.
// Agent reuse and automatic redirects are intentionally disabled.
export function requestFinMindOnce(url, { method = 'GET', headers, body, signal, timeoutMs, beforeSend = assertFinMindAvailable } = {}) {
  const destination = new URL(url)
  return new Promise((resolve, reject) => {
    let req, timer, settled = false
    const fail = (error = new Error('HTTP_UNKNOWN')) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      reject(error)
      req?.destroy()
    }
    try {
      // Apply caller headers only in the send callback. In particular, passing
      // Expect at construction can make Node flush the header without end().
      req = (destination.protocol === 'https:' ? https : http).request(destination, { method, agent: false, signal }, response => {
        const chunks = []
        let size = 0
        response.on('data', chunk => {
          size += chunk.length
          if (size > 32 * 1024 * 1024) fail()
          else chunks.push(chunk)
        })
        response.on('error', () => fail())
        response.on('aborted', () => fail())
        response.on('end', () => {
          if (settled) return
          settled = true
          clearTimeout(timer)
          resolve({ status: response.statusCode, headers: response.headers, body: Buffer.concat(chunks) })
        })
      })
      timer = setTimeout(() => fail(), timeoutMs)
      req.once('error', () => fail())
      req.once('socket', socket => {
        function send() {
          if (settled || req.destroyed || socket.destroyed || signal?.aborted) return fail()
          try {
            for (const [name, value] of Object.entries(headers ?? {})) req.setHeader(name, value)
            beforeSend()
            req.end(body)
          } catch (error) { fail(error) }
        }
        if (socket.encrypted) socket.once('secureConnect', send)
        else if (socket.connecting) socket.once('connect', send)
        else send()
      })
    } catch { fail() }
  })
}

// Fetch-like response for the production collectors, which do not use the
// research quota. No redirect response can cause a second request.
export async function fetchFinMindOnce(url, { headers, signal } = {}) {
  assertFinMindAvailable()
  const result = await requestFinMindOnce(url, { headers: { 'accept-encoding': 'identity', ...headers }, signal, timeoutMs: 60_000 })
  if ([301, 302, 303, 307, 308].includes(result.status)) throw new Error('FINMIND_REDIRECT_FORBIDDEN')
  return new Response([204, 205, 304].includes(result.status) ? null : result.body, { status: result.status, headers: result.headers })
}
