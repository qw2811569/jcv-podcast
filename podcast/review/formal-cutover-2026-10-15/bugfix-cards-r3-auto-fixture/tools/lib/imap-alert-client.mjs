// P4 的唯讀 socket client：沒有 credentials reader，沒有 token／recipient API。
import net from 'node:net'
import path from 'node:path'

export const MAX_RPC_BYTES = 16 * 1024
const ERRORS = new Set(['EVENT_ID_INVALID', 'TEXT_INVALID', 'TIME_INVALID', 'CONFIG_INVALID', 'CREDENTIALS_UNAVAILABLE',
  'TEXT_CONTAINS_CREDENTIAL', 'BUSY', 'STATE_INVALID', 'CLOCK_ROLLBACK', 'TRANSPORT_THREW', 'TRANSPORT_ERROR',
  'TELEGRAM_CREDENTIALS_MISSING', 'TIMEOUT', 'NETWORK_ERROR', 'REQUEST_INVALID', 'BROKER_BUSY'])
const fail = error => ({ status: 'error', error })

// 不把 socket 的任意 JSON 轉印給呼叫者，只有既定欄位與值可離開 client。
function safeResponse(raw) {
  let result
  try { result = JSON.parse(raw) } catch { return fail('BROKER_RESPONSE_INVALID') }
  const allowed = ['status', 'error', 'event_key', 'prior_status', 'semantics', 'retry_after_seconds', 'dry_run', 'available', 'hourly_limit', 'daily_limit', 'max_text_length']
  if (!result || typeof result !== 'object' || Object.keys(result).some(key => !allowed.includes(key)) ||
      !['sent', 'deduped', 'rate_limited', 'disabled', 'error', 'dry_run', 'ready'].includes(result.status)) return fail('BROKER_RESPONSE_INVALID')
  if (result.error != null && !(ERRORS.has(result.error) || /^HTTP_\d{3}_OK_(?:true|false)$/u.test(result.error))) return fail('BROKER_RESPONSE_INVALID')
  if (result.event_key !== undefined && !/^[a-f0-9]{64}$/u.test(result.event_key)) return fail('BROKER_RESPONSE_INVALID')
  if (result.prior_status !== undefined && !['claimed', 'sent', 'error'].includes(result.prior_status)) return fail('BROKER_RESPONSE_INVALID')
  if (result.semantics !== undefined && !['no_new_send', 'transport_accepted_not_read', 'configuration_only_no_network'].includes(result.semantics)) return fail('BROKER_RESPONSE_INVALID')
  for (const key of ['dry_run', 'available']) if (result[key] !== undefined && typeof result[key] !== 'boolean') return fail('BROKER_RESPONSE_INVALID')
  for (const key of ['retry_after_seconds', 'hourly_limit', 'daily_limit', 'max_text_length']) {
    if (result[key] !== undefined && (!Number.isSafeInteger(result[key]) || result[key] < 0 || result[key] > 86400)) return fail('BROKER_RESPONSE_INVALID')
  }
  return result
}

export async function requestImapAlert({ socketFile, payload, timeoutMs = 15_000 } = {}) {
  if (typeof socketFile !== 'string' || !path.isAbsolute(socketFile)) return fail('BROKER_UNAVAILABLE')
  let request
  try { request = Buffer.from(JSON.stringify(payload) + '\n') } catch { return fail('REQUEST_INVALID') }
  if (request.length > MAX_RPC_BYTES) return fail('REQUEST_INVALID')
  return new Promise(resolve => {
    const socket = net.createConnection(socketFile)
    const chunks = []
    let size = 0, done = false
    const finish = result => {
      if (done) return
      done = true
      clearTimeout(timer)
      socket.destroy()
      resolve(result)
    }
    const timer = setTimeout(() => finish(fail('BROKER_TIMEOUT')), timeoutMs)
    socket.on('connect', () => socket.write(request))
    socket.on('error', () => finish(fail('BROKER_UNAVAILABLE')))
    socket.on('end', () => finish(fail('BROKER_RESPONSE_INVALID')))
    socket.on('close', () => finish(fail('BROKER_UNAVAILABLE')))
    socket.on('data', chunk => {
      size += chunk.length
      if (size > 4096) return finish(fail('BROKER_RESPONSE_INVALID'))
      chunks.push(chunk)
      const bytes = Buffer.concat(chunks)
      const newline = bytes.indexOf(10)
      if (newline < 0) return
      if (newline !== bytes.length - 1) return finish(fail('BROKER_RESPONSE_INVALID'))
      try { finish(safeResponse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, newline)))) }
      catch { finish(fail('BROKER_RESPONSE_INVALID')) }
    })
  })
}
