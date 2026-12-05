// Research transport compatibility API. FinMind is always sent by the gate.
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { gateCommand } from './finmind-research-gate.mjs'
import { assertResearchFinMindAllowed, isFinMindUrl, ResearchFinMindBlockedError } from './finmind-research-calendar.mjs'
import { FINMIND_MAINTENANCE, inFinMindMaintenance } from './finmind-maintenance.mjs'
export { RECORDING_WEEKDAYS, isFinMindUrl, assertResearchFinMindAllowed, ResearchFinMindBlockedError } from './finmind-research-calendar.mjs'

const root = fileURLToPath(new URL('../../../', import.meta.url))
const runId = crypto.randomUUID()
export function researchFetchFor(entryUrl) {
  const file = fileURLToPath(entryUrl), entry = `P3:${path.relative(root, file).split(path.sep).join('/')}`
  const sourceSha256 = crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')
  const retries = new Map()
  return async (input, init = {}, fetchImpl = globalThis.fetch) => {
    const request = input instanceof Request ? input : null
    const url = String(request?.url || input)
    if (!isFinMindUrl(url)) return researchFetch(input, init, fetchImpl)
    const planned = new Date()
    if (inFinMindMaintenance(planned)) assertResearchFinMindAllowed(planned)
    const headers = new Headers(init.headers || request?.headers)
    const body = init.body ?? (request?.body ? await request.clone().arrayBuffer() : undefined)
    const key = `${init.method || request?.method || 'GET'}:${url}`
    const retry = retries.get(key) || 0
    retries.set(key, retry + 1)
    let result
    try {
      result = await gateCommand('send', {
        entry, sourceSha256,
        runId, attemptId: crypto.randomUUID(), retry,
        url, method: init.method || request?.method || 'GET', headers: Object.fromEntries(headers),
        bodyBase64: body === undefined ? undefined : Buffer.from(body instanceof URLSearchParams ? body.toString() : body).toString('base64'),
      }, { signal: init.signal || request?.signal })
    } catch (error) {
      // Do not rewind if another call has already reserved a later ordinal.
      if (error.reasonCode === FINMIND_MAINTENANCE && retries.get(key) === retry + 1) retries.set(key, retry)
      throw error
    }
    return new Response([204,205].includes(result.status) ? null : Buffer.from(result.bodyBase64, 'base64'), { status: result.status, headers: result.headers })
  }
}
const defaultFinMindFetch = researchFetchFor(import.meta.url)
export async function researchFetch(input, init = {}, fetchImpl = globalThis.fetch) {
  if (isFinMindUrl(input)) return defaultFinMindFetch(input, init, fetchImpl)
  try {
    const response = await fetchImpl(input, { ...init, redirect: init.redirect === 'manual' ? 'manual' : 'error' })
    if ([301, 302, 303, 307, 308].includes(response.status)) throw new ResearchFinMindBlockedError(`HTTP_${response.status} 研究 transport 禁止自動 redirect；離線核對來源`)
    return response
  } catch (error) {
    if (error?.cause?.message === 'unexpected redirect') throw new ResearchFinMindBlockedError('研究 transport 禁止自動 redirect；離線核對來源')
    throw error
  }
}
