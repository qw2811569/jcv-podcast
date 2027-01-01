/**
 * HTTP fetcher and raw-file writer for build-ambush-data.mjs.
 */
import fs from 'node:fs'
import path from 'node:path'

export const UA = 'Mozilla/5.0'

/**
 * @typedef {{ data?: Buffer | Uint8Array | string | null, headers?: Record<string, string> | null, timeout?: number }} FetchOptions
 * @typedef {(url: string, opts?: FetchOptions) => Promise<Buffer> | Buffer} FetcherFn
 */

/**
 * @param {string} url
 * @param {FetchOptions} [opts]
 * @returns {Promise<Buffer>}
 */
export async function defaultFetcher(url, { data = null, headers = null, timeout = 30.0 } = {}) {
  const timeoutMs = Math.max(1, Math.round(timeout * 1000))
  /** @type {RequestInit} */
  const init = {
    method: data !== null ? 'POST' : 'GET',
    headers: headers !== null ? headers : { 'User-Agent': UA },
    signal: AbortSignal.timeout(timeoutMs),
  }
  if (data !== null) {
    init.body = typeof data === 'string' ? data : new Uint8Array(data)
  }

  /** @type {Response} */
  let res
  try {
    res = await fetch(url, init)
  } catch (err) {
    const e = /** @type {{ message?: unknown, cause?: { code?: unknown, message?: unknown } }} */ (err ?? {})
    const causeMsg = e.cause ? [e.cause.code, e.cause.message].filter(Boolean).join(' ') : ''
    const baseMsg = String(e.message ?? err)
    throw new Error(causeMsg ? `${baseMsg}: ${causeMsg}` : baseMsg, { cause: err })
  }

  if (!res.ok) {
    throw new Error(`HTTP Error ${res.status}: ${res.statusText}`)
  }
  return Buffer.from(await res.arrayBuffer())
}

/**
 * @param {string} filePath
 * @param {Buffer | Uint8Array} raw
 * @returns {void}
 */
export function saveBytes(filePath, raw) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true })
  fs.writeFileSync(filePath, raw)
}
