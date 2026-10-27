#!/usr/bin/env node
// 私有CLI邊界：只有P2既有SSO/Origin/CSRF驗過的server可設此env；不是body認證。
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { handleRequest, main as operator } from './ep65-flow.mjs'
import { deliverSelectedResponse } from './ep65-selection-delivery.mjs'

export async function adapter({ root, raw, trustedBridge = false }) {
  try {
    if (Buffer.byteLength(raw) > 1024 * 1024) throw Error('REQUEST_TOO_LARGE')
    const request = JSON.parse(raw)
    if (request?.version !== 1 || request.episode !== 65 || typeof request.operation !== 'string') throw Error('FLOW_REQUEST_INVALID')
    if (request.operation === 'snapshot') return operator(['status', '--root', root])
    const result = await handleRequest({ root, request, trustedActor: trustedBridge && typeof request.actor === 'string' && request.actor.trim() ? request.actor : null })
    return deliverSelectedResponse({ root, operation: request.operation, result, trustedBridge })
  } catch (error) { return { ok: false, status: 422, error: error.message } }
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    if (process.argv.length !== 4 || process.argv[2] !== '--root') throw Error('Usage: ep65-flow-adapter.mjs --root PODCAST_ROOT')
    const chunks = []; let total = 0
    for await (const chunk of process.stdin) { total += chunk.length; if (total > 1024 * 1024) throw Error('REQUEST_TOO_LARGE'); chunks.push(chunk) }
    const input = Buffer.concat(chunks); const raw = input.toString('utf8')
    if (!Buffer.from(raw).equals(input)) throw Error('REQUEST_INVALID_UTF8')
    const result = await adapter({ root: process.argv[3], raw, trustedBridge: process.env.EP65_FLOW_TRUSTED_BRIDGE === '1' })
    console.log(JSON.stringify(result)); if (!result.ok) process.exitCode = 2
  } catch (error) { console.log(JSON.stringify({ ok: false, status: 422, error: error.message })); process.exitCode = 2 }
}
