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
  const controller = new AbortController()
  let timedOut = false
  /** @type {ReturnType<typeof setTimeout> | null} */
  let timer = null

  const clearIdleTimer = () => {
    if (timer !== null) {
      clearTimeout(timer)
      timer = null
    }
  }
  const resetIdleTimer = () => {
    clearIdleTimer()
    timer = setTimeout(() => {
      timedOut = true
      controller.abort()
    }, timeoutMs)
  }

  /** @type {RequestInit} */
  const init = {
    method: data !== null ? 'POST' : 'GET',
    headers: headers !== null ? headers : { 'User-Agent': UA },
    signal: controller.signal,
  }
  if (data !== null) {
    init.body = typeof data === 'string' ? data : new Uint8Array(data)
  }

  resetIdleTimer()
  try {
    const res = await fetch(url, init)
    resetIdleTimer()

    if (!res.ok) {
      if (res.body) {
        try {
          await res.body.cancel()
        } catch {
          // ignore body cancel errors
        }
      }
      throw new Error(`HTTP Error ${res.status}: ${res.statusText}`)
    }

    if (!res.body) {
      return Buffer.alloc(0)
    }

    const reader = res.body.getReader()
    /** @type {Buffer[]} */
    const chunks = []
    try {
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        resetIdleTimer()
        if (value) {
          chunks.push(Buffer.from(value))
        }
      }
    } finally {
      reader.releaseLock()
    }
    return Buffer.concat(chunks)
  } catch (err) {
    if (timedOut) {
      throw new Error(`timed out after ${timeout}s without data`, { cause: err })
    }
    const e = /** @type {{ message?: unknown, cause?: { code?: unknown, message?: unknown } }} */ (err ?? {})
    const causeMsg = e.cause ? [e.cause.code, e.cause.message].filter(Boolean).join(' ') : ''
    const baseMsg = String(e.message ?? err)
    throw new Error(causeMsg ? `${baseMsg}: ${causeMsg}` : baseMsg, { cause: err })
  } finally {
    clearIdleTimer()
  }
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
