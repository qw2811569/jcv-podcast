// Sidecar transport guard for the pinned v9 client. No credential discovery here.
import { realpathSync } from 'node:fs'
import { request as httpsRequest } from 'node:https'
import { fileURLToPath, pathToFileURL } from 'node:url'

const direct = process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)
const args = process.argv.slice(2)
const pageId = direct ? args[2] : args[args.indexOf('--page-id') + 1]
const allowAppend = !direct && args.includes('--append-only') && args.includes('--apply')
const fetch = globalThis.fetch
let attempted = false

globalThis.fetch = async (input, init = {}) => {
  const url = new URL(input)
  if (url.origin !== 'https://api.notion.com') throw Error('JP101_NON_NOTION_REQUEST')
  if (init.method === 'GET' || (direct && init.method === 'POST' &&
      url.pathname === '/v1/databases/2f241c31-5276-80b9-aacb-dec0a438b0a8/query')) {
    return fetch(input, { ...init, redirect: 'error' })
  }
  if (!allowAppend || attempted || init.method !== 'PATCH' ||
      url.pathname !== `/v1/blocks/${pageId}/children`) {
    throw Error('JP101_MUTATION_NOT_ALLOWED')
  }
  attempted = true
  return new Promise((resolve, reject) => {
    // Core HTTPS sends one request. Fetch can retry 421 internally, even with redirects disabled.
    const req = httpsRequest(url, { method: 'PATCH', agent: false, headers: {
      ...init.headers, 'content-length': Buffer.byteLength(init.body),
    } }, (res) => {
      res.on('error', reject)
      if (res.statusCode === 429) {
        res.destroy()
        reject(Error('JP101_APPEND_RATE_LIMITED_NO_REPLAY'))
        return
      }
      // v9 only consumes text() and ok/status except on 429 (intercepted above).
      resolve({ ok: res.statusCode >= 200 && res.statusCode < 300, status: res.statusCode, text: async () => {
        const chunks = []
        let total = 0
        for await (const chunk of res) {
          total += chunk.length
          if (total > 4 * 1024 * 1024) throw Error('JP101_APPEND_RESPONSE_TOO_LARGE')
          chunks.push(chunk)
        }
        return Buffer.concat(chunks).toString('utf8')
      } })
    })
    req.on('error', reject)
    req.end(init.body)
  })
}

if (direct) {
  const [writer, episode, , titlePrefix, config] = args
  try {
    const { resolvePostrecordPage, inspectTranscriptTail } = await import(pathToFileURL(writer))
    const match = await resolvePostrecordPage({ episode, config })
    if (match.page_id !== pageId || match.title_prefix !== titlePrefix) throw Error('PAGE_BINDING_MISMATCH')
    const tail = await inspectTranscriptTail({ pageId, titlePrefix, config })
    if (tail.page_title !== match.page_title) throw Error('PAGE_TITLE_CHANGED')
    console.log(JSON.stringify({ page_id: pageId, state: tail.state, total_blocks: tail.total_blocks,
      error_lines: tail.error_lines, notion_writes: 0 }))
    if (tail.state === 'unknown') process.exitCode = 2
  } catch (error) {
    console.error(/^(?:POSTRECORD_\w+|PAGE_BINDING_MISMATCH|PAGE_TITLE_CHANGED)$/u.test(error.message) ?
      error.message : 'JP101_STOP NOTION_TAIL_LOOKUP')
    process.exitCode = 2
  }
}
