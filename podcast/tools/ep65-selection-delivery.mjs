import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { syncNotion } from './ep65-flow.mjs'

const HASH = /^[a-f0-9]{64}$/u
const errorCode = error => /^[A-Z][A-Z0-9_]+$/u.test(error?.message ?? '') ? error.message : 'NOTION_DELIVERY_FAILED_CHECK_LOCAL_RECEIPT'

function writerConfig(root) {
  const file = path.join(path.resolve(root), 'data/ep65-flow/config.json')
  for (let node = file; ; node = path.dirname(node)) {
    if (fs.lstatSync(node).isSymbolicLink()) throw Error('NOTION_DELIVERY_CONFIG_INVALID')
    if (node === path.dirname(node)) break
  }
  const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK)
  try {
    const stat = fs.fstatSync(fd)
    if (!stat.isFile() || stat.size > 65536) throw Error('NOTION_DELIVERY_CONFIG_INVALID')
    const raw = fs.readFileSync(fd)
    if (raw.length > 65536) throw Error('NOTION_DELIVERY_CONFIG_INVALID')
    try { return JSON.parse(raw) } catch { throw Error('NOTION_DELIVERY_CONFIG_INVALID') }
  } finally { fs.closeSync(fd) }
}

export function notionPageUrl(value) {
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && !url.username && !url.password && !url.port
      && ['notion.so', 'www.notion.so', 'app.notion.com', 'www.notion.com'].includes(url.hostname)
  } catch { return false }
}

export async function completeSelectionNotion({ root, expectedSubjectSha, sync = syncNotion }) {
  if (!HASH.test(expectedSubjectSha ?? '')) throw Error('NOTION_DELIVERY_SUBJECT_INVALID')
  const config = writerConfig(root)
  const reference = config.writer?.maintenanceReference ?? config.consumer?.maintenanceReference
  if (config.writer?.enabled !== true || config.writer.hostname !== os.hostname() || typeof reference !== 'string' || !reference.trim()) {
    return { status: 'NOT_SYNCED', reason: 'NOTION_WRITER_NOT_CONFIGURED' }
  }
  const result = await sync({ root, target: 'selected', maintenanceReference: reference, expectedSubjectSha,
    clientFactory: async () => { const { openNotionClient } = await import('./lib/notion-stdio-client.mjs'); return openNotionClient() } })
  const receipt = result?.receipts?.[0]
  if (result?.applied !== true || result.receipts.length !== 1 || receipt.subjectSha !== expectedSubjectSha
      || !HASH.test(receipt.readbackSha ?? '') || !notionPageUrl(receipt.url)) throw Error('NOTION_DELIVERY_READBACK_INVALID')
  return { status: 'DELIVERED', subjectSha: receipt.subjectSha, url: receipt.url,
    readbackSha: receipt.readbackSha, readbackAt: receipt.readbackAt }
}

// handleRequest has returned and released its flow lock before this phase starts.
export async function deliverSelectedResponse({ root, operation, result, trustedBridge, complete = completeSelectionNotion }) {
  if (trustedBridge !== true || operation !== 'confirm_selection' || result?.ok !== true || result.adoption?.status !== 'ADOPTED') return result
  try {
    const notion = await complete({ root, expectedSubjectSha: result.selection?.contentSha })
    return { ...result, notion }
  } catch (error) {
    return { ...result, notion: { status: 'FAILED', reason: errorCode(error) } }
  }
}
