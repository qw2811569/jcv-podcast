#!/usr/bin/env node
// sync-tuesday-scorecard-notion.mjs — JP-65：把 U1 週二對帳單批次寫進「本週週三那一集」Notion 節目頁最底下。
//
// 本人 2026-11-21 裁示的第二個程式寫入例外（第一個是 JP-58 逐字稿頁尾）：只在頁尾維護本程式
// 自己一段有起訖標記的區塊；Claude app、逐字稿或任何人寫的塊都不改、不刪、不搬。
// - 找頁沿用 JP-58 resolvePostrecordPage（「主題與內容」資料庫、標題 EP.NN｜ 開頭、恰好一頁），
//   憑證也由它讀（NOTION_TOKEN 或 ~/.codex/config.toml 的 Notion MCP header），本檔不另解析憑證。
// - 找不到頁不建頁、不改寫到別集；回報「週三節目頁尚未建立」，之後可再跑一次補寫。
// - 內容相同不寫；內容變了只換本程式那段；寫後整頁讀回，逐檔拼回比 sha256。
// - 失敗在同一頁最底下寫一行錯誤原文（同一錯誤不重複寫）；頁上已有逐字稿時不寫，避免擾動逐字稿頁尾。
// - HTTP 邊界只放行：讀、在本頁最底下追加、刪除本次判定屬於本程式那段的塊。
//
// 用法：
//   node tools/sync-tuesday-scorecard-notion.mjs --batch-dir /abs/out/2026-11-24 \
//     --config ~/.codex/config.toml --out-dir /abs/run-dir [--dry-run]
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { maskSecrets, PAGE_ERROR_LINE_PREFIX, resolvePostrecordPage } from './sync-transcript-to-notion.mjs'
import { tuesdayCodes } from './prepare-tuesday-scorecard.mjs'

const API_BASE = 'https://api.notion.com/v1'
export const SECTION_START = '〔週二對帳單·程式區塊·開始〕'
export const SECTION_END = '〔週二對帳單·程式區塊·結束〕'
export const ERROR_LINE_PREFIX = '週二對帳單未寫入'
const FILE_HEADING_PREFIX = '檔案 '
const RECEIPT = 'tuesday-scorecard-ready.json'
const SUFFIXES = ['data.json', 'data.csv', 'cumulative-scan.json', 'weekly-scan.json', 'cumulative-events.json',
  'weekly-events.json', 'capital-events.json']
const MAX_TEXT = 1999
const PIECES_PER_CODE_BLOCK = 25
const MAX_REQUEST_BYTES = 400_000
const MUTATION_INTERVAL_MS = 375
const OWN_TYPES = new Set(['paragraph', 'heading_2', 'heading_3', 'code'])
const REASONS = {
  TUESDAY_BATCH_DIR_INVALID: '批次目錄名稱不是週二日期',
  TUESDAY_RECEIPT_MISSING: '缺週二資料收據，不知道是哪一集',
  TUESDAY_RECEIPT_EPISODE_INVALID: '週二資料收據的集數不合法',
  WEDNESDAY_PAGE_NOT_CREATED: '週三節目頁尚未建立',
  WEDNESDAY_PAGE_AMBIGUOUS: '同一集有不只一個節目頁，不猜',
  PAGE_RESOLVE_FAILED: '找週三節目頁失敗',
  TRANSCRIPT_ALREADY_ON_PAGE: '頁上已有逐字稿，週二對帳單不插隊',
  CONTENT_AFTER_SECTION: '本程式那段後面已有別的內容（例如逐字稿），不替換',
  SECTION_FOREIGN_BLOCK: '本程式那段裡有不是本程式帳號建立的塊（例如複製來的或別人寫的），不替換',
  SECTION_OTHER_EPISODE: '頁上的週二對帳單段是別集或別週的，不替換',
  SECTION_INCOMPLETE: '上次寫到一半的區塊後面混進別人的內容，不清理',
  SECTION_MARKERS_INVALID: '本程式區塊的起訖標記不完整或重複',
  OUT_DIR_REQUIRED: '替換前要有本機目錄放刪除備份',
  TUESDAY_READBACK_MISMATCH: '寫入後讀回內容與本機檔案不符',
  TUESDAY_NOTION_WRITE_FORBIDDEN: '程式想做本票不准的 Notion 寫入',
  NOTION_WRITE_FAILED: 'Notion 寫入失敗',
}

const sha256 = (value) => crypto.createHash('sha256').update(value).digest('hex')
const coded = (code, message = code) => Object.assign(new Error(message), { code })
const runText = (item) => item?.plain_text ?? item?.text?.content ?? ''
const blockText = (block) => (block?.[block.type]?.rich_text ?? []).map(runText).join('')
const orderedJson = (value) => JSON.stringify(value, (_, item) => item && typeof item === 'object' && !Array.isArray(item)
  ? Object.fromEntries(Object.keys(item).sort().map((key) => [key, item[key]])) : item)

function readRegular(file) {
  const stat = fs.lstatSync(file)
  if (!stat.isFile() || stat.isSymbolicLink()) throw new Error(`不是一般檔案：${file}`)
  return fs.readFileSync(file)
}

// U1 批次 → 要寫的檔案與缺件清單（JP-53 契約：七個資料檔＋收據，九檔名單，JSON 是完整原件）。
export function readBatch(batchDir) {
  const dir = path.resolve(batchDir)
  const date = path.basename(dir)
  if (!/^\d{4}-\d{2}-\d{2}$/u.test(date)) throw coded('TUESDAY_BATCH_DIR_INVALID', `批次目錄要是 <out-dir>/<週二日期>：${dir}`)
  let receiptBytes
  let receipt
  try {
    receiptBytes = readRegular(path.join(dir, RECEIPT))
    receipt = JSON.parse(receiptBytes.toString('utf8'))
  } catch {
    throw coded('TUESDAY_RECEIPT_MISSING', `缺 ${RECEIPT} 或不是合法 JSON：${dir}`)
  }
  if (!/^ep[1-9]\d*$/u.test(receipt?.episode ?? '')) throw coded('TUESDAY_RECEIPT_EPISODE_INVALID')
  const missing = []
  if (receipt.status !== 'TUESDAY_DATA_READY') missing.push(`收據狀態不是 TUESDAY_DATA_READY（${receipt.status}）`)
  if (receipt.window?.end !== date) missing.push(`收據資料期末 ${receipt.window?.end} 與目錄日期 ${date} 不符`)
  const expected = SUFFIXES.map((suffix) => `weekly-scorecard-${date}-${suffix}`)
  const declared = Array.isArray(receipt.outputs) ? receipt.outputs : []
  if (orderedJson(declared.map((item) => item?.name)) !== orderedJson(expected)) missing.push('收據檔案清單與 U1 契約不符')
  const files = []
  const add = (name, bytes) => {
    const text = bytes.toString('utf8')
    const textual = Buffer.from(text, 'utf8').equals(bytes)
    if (!textual) missing.push(`${name}（不是 UTF-8 文字，未寫內容）`)
    files.push({ name, bytes, text, textual, sha256: sha256(bytes) })
  }
  for (const name of expected) {
    let bytes
    try {
      bytes = readRegular(path.join(dir, name))
    } catch {
      missing.push(`${name}（缺檔）`)
      continue
    }
    if (declared.find((item) => item?.name === name)?.sha256 !== sha256(bytes)) missing.push(`${name}（sha256 與收據不符）`)
    add(name, bytes)
  }
  add(RECEIPT, receiptBytes)
  let roster = null
  const data = files.find((file) => file.name === expected[0])
  if (!data) {
    missing.push('缺完整 JSON，CSV 不能單獨當資料齊全', '九檔名單無法核對（缺完整 JSON）')
  } else {
    try {
      roster = JSON.parse(data.text).rows.map((row) => ({ code: String(row.code), name: String(row.name ?? '') }))
    } catch {
      missing.push('完整 JSON 無法解析，九檔名單無法核對')
    }
  }
  if (roster) {
    for (const code of tuesdayCodes) if (!roster.some((row) => row.code === code)) missing.push(`九檔缺 ${code}`)
    for (const row of roster) if (!tuesdayCodes.includes(row.code)) missing.push(`九檔外多出 ${row.code}`)
  }
  return { dir, date, episode: receipt.episode, files, missing, roster }
}

function chunkText(text) {
  const pieces = []
  for (let start = 0; start < text.length;) {
    let end = Math.min(start + MAX_TEXT, text.length)
    const last = text.charCodeAt(end - 1)
    if (end < text.length && last >= 0xd800 && last <= 0xdbff) end -= 1
    pieces.push(text.slice(start, end))
    start = end
  }
  return pieces
}

const textRuns = (content) => chunkText(content).map((piece) => ({ type: 'text', text: { content: piece } }))
const paragraph = (content) => ({ object: 'block', type: 'paragraph', paragraph: { rich_text: textRuns(content) } })
const heading = (type, content) => ({ object: 'block', type, [type]: { rich_text: textRuns(content) } })

function descriptor(block) {
  return { type: block.type, text: blockText(block), ...(block.type === 'code' ? { language: block.code.language } : {}) }
}

// 同一批檔案永遠產生同一段；結束標記帶整段內容指紋，供冪等比對。
export function buildSection(batch) {
  const episode = batch.episode.toUpperCase()
  const blocks = [
    paragraph(`${SECTION_START}${episode} 資料期末 ${batch.date}`),
    heading('heading_2', `週二對帳單（程式自動寫入，資料期末 ${batch.date}，未經人工核對）`),
    paragraph(batch.roster
      ? `九檔：${tuesdayCodes.map((code) => { const row = batch.roster.find((item) => item.code === code); return row ? `${code} ${row.name}` : `${code}（缺）` }).join('、')}`
      : '九檔：無法核對（缺完整 JSON）'),
    paragraph(batch.missing.length ? `缺件：${batch.missing.join('；')}` : '缺件：無'),
    paragraph(`檔案清單（${batch.files.length} 檔，各檔 sha256）：`),
    ...batch.files.map((file) => paragraph(`${file.name}｜sha256 ${file.sha256}｜${file.bytes.length} bytes`)),
  ]
  for (const file of batch.files.filter((item) => item.textual)) {
    blocks.push(heading('heading_3', `${FILE_HEADING_PREFIX}${file.name}`))
    const pieces = chunkText(file.text)
    const language = file.name.endsWith('.json') ? 'json' : 'plain text'
    for (let offset = 0; offset === 0 || offset < pieces.length; offset += PIECES_PER_CODE_BLOCK) {
      blocks.push({ object: 'block', type: 'code', code: { language,
        rich_text: pieces.slice(offset, offset + PIECES_PER_CODE_BLOCK).map((piece) => ({ type: 'text', text: { content: piece } })) } })
    }
  }
  const contentSha256 = sha256(orderedJson(blocks.map(descriptor)))
  blocks.push(paragraph(`${SECTION_END}${episode} 資料期末 ${batch.date} content_sha256=${contentSha256}`))
  for (const block of blocks) {
    if (Buffer.byteLength(JSON.stringify(block)) > MAX_REQUEST_BYTES) throw coded('TUESDAY_BLOCK_TOO_LARGE')
  }
  return { blocks, contentSha256 }
}

// 讀回時用：每個「檔案 <名稱>」標題後面接的 code block 拼起來就是原檔內容。
export function reconstructFiles(blocks) {
  const files = new Map()
  let current = null
  for (const block of blocks) {
    const text = blockText(block)
    if (block.type === 'heading_3' && text.startsWith(FILE_HEADING_PREFIX)) {
      current = text.slice(FILE_HEADING_PREFIX.length)
      files.set(current, '')
    } else if (block.type === 'code' && current) {
      files.set(current, files.get(current) + text)
    } else {
      current = null
    }
  }
  return files
}

let lastMutationAt = 0
async function notionHttp(headers, method, endpoint, body, attempt = 0) {
  if (method !== 'GET') {
    const waitMs = Math.max(0, MUTATION_INTERVAL_MS - (Date.now() - lastMutationAt))
    if (waitMs) await new Promise((resolve) => setTimeout(resolve, waitMs))
    lastMutationAt = Date.now()
  }
  let response
  try {
    response = await fetch(`${API_BASE}${endpoint}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) })
  } catch (error) {
    throw new Error(`${method} ${endpoint} -> ${error.message}${error.cause?.code ? ` (${error.cause.code})` : ''}`)
  }
  const raw = await response.text()
  let payload
  try {
    payload = raw ? JSON.parse(raw) : {}
  } catch {
    payload = { message: raw.slice(0, 500) }
  }
  if (response.status === 429 && attempt < 5) {
    const seconds = Number(response.headers.get('retry-after'))
    await new Promise((resolve) => setTimeout(resolve, Number.isFinite(seconds) ? Math.max(1000, seconds * 1000) : 1500 * (attempt + 1)))
    return notionHttp(headers, method, endpoint, body, attempt + 1)
  }
  if (!response.ok) {
    throw new Error(`${method} ${endpoint} -> HTTP ${response.status}: ${payload.code ? `${payload.code}: ` : ''}${payload.message || 'unknown error'}`)
  }
  return payload
}

// HTTP 邊界：讀；在本頁最底下追加（不准帶 after 插隊）；刪除本次判定屬於本程式那段的塊。其他一律擋。
export function guardedRequest(request, pageId, deletable = new Set()) {
  const pageChildren = `/blocks/${encodeURIComponent(pageId)}/children`
  return (headers, method, endpoint, body) => {
    const allowed = method === 'GET' ||
      (method === 'PATCH' && endpoint === pageChildren && Array.isArray(body?.children) && Object.keys(body).join() === 'children') ||
      (method === 'DELETE' && /^\/blocks\/[^/?]+$/u.test(endpoint) && deletable.has(decodeURIComponent(endpoint.slice(8))))
    if (!allowed) return Promise.reject(coded('TUESDAY_NOTION_WRITE_FORBIDDEN', `TUESDAY_NOTION_WRITE_FORBIDDEN: ${method} ${endpoint}`))
    return request(headers, method, endpoint, body)
  }
}

async function listChildren(request, headers, pageId) {
  const blocks = []
  let cursor
  do {
    const params = new URLSearchParams({ page_size: '100' })
    if (cursor) params.set('start_cursor', cursor)
    const page = await request(headers, 'GET', `/blocks/${encodeURIComponent(pageId)}/children?${params}`)
    blocks.push(...(page.results ?? []))
    cursor = page.has_more ? page.next_cursor : null
  } while (cursor)
  return blocks
}

const startsWith = (block, prefix) => block.type === 'paragraph' && blockText(block).startsWith(prefix)
const isOwnErrorLine = (block) => startsWith(block, ERROR_LINE_PREFIX)
const ownShape = (block) => OWN_TYPES.has(block.type) && !block.has_children
const author = (block) => block.created_by?.id ?? null
function transcriptOnPage(blocks) {
  return blocks.some((block) => (/^heading_[1-3]$/u.test(block.type) && /逐字稿/u.test(blockText(block))) ||
    startsWith(block, PAGE_ERROR_LINE_PREFIX))
}

// 決定這次要做什麼：append（頁上還沒有）、done（內容相同）、replace（只換自己那段）；其餘情況拒絕。
// 「自己那段」要同時符合：起訖標記之間、型別是段落／標題／code、沒有子塊、每一塊都由本程式這把憑證的帳號
// （GET /users/me）建立，而且開始標記是這一集這一週；複製來的段或別集的段都不碰。
function planSection(blocks, section, selfId) {
  const starts = blocks.flatMap((block, index) => startsWith(block, SECTION_START) ? [index] : [])
  const ends = blocks.flatMap((block, index) => startsWith(block, SECTION_END) ? [index] : [])
  const ids = (list) => list.map((block) => block.id)
  if (!starts.length && !ends.length) {
    if (transcriptOnPage(blocks)) throw coded('TRANSCRIPT_ALREADY_ON_PAGE')
    return { action: 'append', remove: [], prefixIds: ids(blocks) }
  }
  const mine = (block) => ownShape(block) && Boolean(selfId) && author(block) === selfId
  const sameWeek = (index) => blockText(blocks[index]) === blockText(section.blocks[0])
  if (starts.length === 1 && ends.length === 1 && starts[0] < ends[0]) {
    const own = blocks.slice(starts[0], ends[0] + 1)
    if (orderedJson(own.map(descriptor)) === orderedJson(section.blocks.map(descriptor))) return { action: 'done', own }
    if (!sameWeek(starts[0])) throw coded('SECTION_OTHER_EPISODE')
    if (!own.every(mine)) throw coded('SECTION_FOREIGN_BLOCK')
    const after = blocks.slice(ends[0] + 1)
    if (!after.every((block) => isOwnErrorLine(block) && author(block) === selfId)) throw coded('CONTENT_AFTER_SECTION')
    return { action: 'replace', remove: own, prefixIds: ids(blocks).filter((id) => !ids(own).includes(id)) }
  }
  if (starts.length === 1 && !ends.length) {
    const partial = blocks.slice(starts[0])
    if (!sameWeek(starts[0])) throw coded('SECTION_OTHER_EPISODE')
    if (transcriptOnPage(partial) || !partial.every(mine)) throw coded('SECTION_INCOMPLETE')
    return { action: 'replace', remove: partial, prefixIds: ids(blocks.slice(0, starts[0])) }
  }
  throw coded('SECTION_MARKERS_INVALID')
}

function verifyFiles(own, batch) {
  const rebuilt = reconstructFiles(own)
  for (const file of batch.files.filter((item) => item.textual)) {
    if (!rebuilt.has(file.name) || sha256(rebuilt.get(file.name)) !== file.sha256) {
      throw coded('TUESDAY_READBACK_MISMATCH', `TUESDAY_READBACK_MISMATCH: ${file.name} 讀回 sha256 不符`)
    }
  }
  return rebuilt.size
}

function verifyReadback(after, plan, section, batch) {
  const count = section.blocks.length
  const tail = after.slice(-count)
  if (after.length < count || orderedJson(after.slice(0, -count).map((block) => block.id)) !== orderedJson(plan.prefixIds) ||
      orderedJson(tail.map(descriptor)) !== orderedJson(section.blocks.map(descriptor))) {
    throw coded('TUESDAY_READBACK_MISMATCH', 'TUESDAY_READBACK_MISMATCH: 頁尾讀回的區塊、順序或前面內容與預期不符')
  }
  return verifyFiles(tail, batch)
}

function batches(blocks) {
  const groups = []
  let current = []
  let bytes = 0
  for (const block of blocks) {
    const size = Buffer.byteLength(JSON.stringify(block))
    if (current.length && (current.length === 100 || bytes + size > MAX_REQUEST_BYTES)) {
      groups.push(current)
      current = []
      bytes = 0
    }
    current.push(block)
    bytes += size
  }
  if (current.length) groups.push(current)
  return groups
}

function taipeiStamp(at) {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hour12: false }).format(at)
}

// 失敗回寫：頁面最底下追加恰好一個 paragraph「週二對帳單未寫入（EPNN 資料期末 …）時間：錯誤原文」。
async function writeErrorLine({ request, headers, pageId, batch, original, at }) {
  try {
    const before = await listChildren(request, headers, pageId)
    if (transcriptOnPage(before)) return { status: 'SKIPPED_TRANSCRIPT_ON_PAGE' }
    const label = `${ERROR_LINE_PREFIX}（${batch.episode.toUpperCase()} 資料期末 ${batch.date}）`
    const text = Array.from(`${label}${taipeiStamp(at)}：${original || '（沒有收到錯誤原文）'}`).slice(0, MAX_TEXT).join('')
    const key = (value) => value.replace(/^(.*?）)\d{4}-\d{2}-\d{2} \d{2}:\d{2}：/u, '$1')
    const last = before.at(-1)
    if (last && isOwnErrorLine(last) && key(blockText(last)) === key(text)) return { status: 'SKIPPED_DUPLICATE', block_id: last.id }
    const reply = await guardedRequest(request, pageId)(headers, 'PATCH', `/blocks/${encodeURIComponent(pageId)}/children`,
      { children: [paragraph(text)] })
    const createdId = reply?.results?.[0]?.id
    const after = await listChildren(request, headers, pageId)
    if (!createdId || after.at(-1)?.id !== createdId || blockText(after.at(-1)) !== text ||
        orderedJson(after.slice(0, -1).map((block) => block.id)) !== orderedJson(before.map((block) => block.id))) {
      throw coded('TUESDAY_ERROR_LINE_READBACK_MISMATCH')
    }
    return { status: 'WRITTEN', block_id: createdId, text }
  } catch (error) {
    return { status: 'FAILED', error: maskSecrets(error.message) }
  }
}

export async function syncTuesdayScorecard({ batchDir, config, outDir, dryRun = false, request = notionHttp, now = () => new Date() }) {
  const failure = (base, code, error, extra = {}) => ({ ...base, ok: false, status: 'FAILED', error_code: code,
    reason: REASONS[code] ?? REASONS.NOTION_WRITE_FAILED, error_original: maskSecrets(error?.message ?? error), ...extra })
  let batch
  try {
    batch = readBatch(batchDir)
  } catch (error) {
    return failure({ episode: null, date: path.basename(path.resolve(batchDir)), missing: [] }, error.code ?? 'TUESDAY_RECEIPT_MISSING', error)
  }
  const section = buildSection(batch)
  const base = { episode: batch.episode, date: batch.date, content_sha256: section.contentSha256, missing: batch.missing,
    files: batch.files.map((file) => ({ name: file.name, sha256: file.sha256, bytes: file.bytes.length })) }
  let headers
  let binding
  try {
    binding = await resolvePostrecordPage({ episode: batch.episode, config,
      request: (captured, ...rest) => { headers = captured; return request(captured, ...rest) } })
  } catch (error) {
    const matches = /POSTRECORD_PAGE_MATCHES_(\d+)/u.exec(error.message)?.[1]
    const code = matches === '0' ? 'WEDNESDAY_PAGE_NOT_CREATED' : matches ? 'WEDNESDAY_PAGE_AMBIGUOUS' : 'PAGE_RESOLVE_FAILED'
    return failure(base, code, error, { error_line: { status: 'SKIPPED_NO_PAGE' } })
  }
  const pageId = binding.page_id
  const located = { ...base, page_id: pageId, page_title: binding.page_title }
  try {
    const self = await request(headers, 'GET', '/users/me')
    const before = await listChildren(request, headers, pageId)
    const plan = planSection(before, section, self?.id)
    if (dryRun) return { ...located, ok: true, status: 'DRY_RUN', plan: plan.action, notion_writes: 0, blocks_before: before.length }
    if (plan.action === 'done') {
      return { ...located, ok: true, status: 'ALREADY_DONE', readback: { files_verified: verifyFiles(plan.own, batch), blocks: before.length } }
    }
    const guarded = guardedRequest(request, pageId, new Set(plan.remove.map((block) => block.id)))
    if (plan.remove.length) {
      if (!outDir) throw coded('OUT_DIR_REQUIRED')
      fs.mkdirSync(outDir, { recursive: true })
      fs.writeFileSync(path.join(outDir, 'removed-section-blocks.json'), `${JSON.stringify({ schema: 'tuesday-scorecard-removed/v1',
        page_id: pageId, removed_at: now().toISOString(), blocks: plan.remove }, null, 2)}\n`, { flag: 'wx', mode: 0o600 })
      // 由下往上刪、開始標記最後刪：中途斷掉時留下「有開始沒結束」，下次可安全續清。
      for (const block of [...plan.remove].reverse()) await guarded(headers, 'DELETE', `/blocks/${encodeURIComponent(block.id)}`)
    }
    for (const group of batches(section.blocks)) {
      await guarded(headers, 'PATCH', `/blocks/${encodeURIComponent(pageId)}/children`, { children: group })
    }
    const after = await listChildren(request, headers, pageId)
    const filesVerified = verifyReadback(after, plan, section, batch)
    return { ...located, ok: true, status: plan.action === 'append' ? 'WRITTEN' : 'REPLACED',
      removed_blocks: plan.remove.length, readback: { files_verified: filesVerified, section_blocks: section.blocks.length,
        blocks_before: before.length, blocks_after: after.length, readback_at: now().toISOString() } }
  } catch (error) {
    const original = maskSecrets(error.message)
    // JP-66：只讀試跑一律不寫 Notion，判斷失敗也不寫錯誤行。
    const errorLine = dryRun ? { status: 'SKIPPED_DRY_RUN' } : await writeErrorLine({ request, headers, pageId, batch, original, at: now() })
    return failure(located, error.code ?? 'NOTION_WRITE_FAILED', error, { error_line: errorLine })
  }
}

async function main(argv) {
  const options = { dryRun: false }
  for (let index = 0; index < argv.length; index += 1) {
    const flag = argv[index]
    if (flag === '--dry-run') options.dryRun = true
    else if (['--batch-dir', '--config', '--out-dir'].includes(flag) && argv[index + 1]) options[flag.slice(2)] = argv[++index]
    else throw new Error(`TUESDAY_NOTION_ARGS_INVALID: ${flag}`)
  }
  for (const key of ['batch-dir', 'config', 'out-dir']) {
    if (!options[key] || !path.isAbsolute(options[key])) throw new Error(`TUESDAY_NOTION_ARGS_INVALID: --${key} 要給絕對路徑`)
  }
  fs.mkdirSync(options['out-dir'], { recursive: true, mode: 0o700 })
  // 結果檔在 Notion 寫完後才建；重用舊目錄要在動 Notion 之前就擋下。
  if (fs.existsSync(path.join(options['out-dir'], 'result.json'))) throw new Error('TUESDAY_NOTION_OUT_DIR_REUSED: --out-dir 已有 result.json')
  const result = await syncTuesdayScorecard({ batchDir: options['batch-dir'], config: options.config,
    outDir: options['out-dir'], dryRun: options.dryRun })
  fs.writeFileSync(path.join(options['out-dir'], 'result.json'), `${JSON.stringify(result, null, 2)}\n`, { flag: 'wx', mode: 0o600 })
  console.log(JSON.stringify({ ok: result.ok, status: result.status, episode: result.episode, date: result.date,
    page_id: result.page_id ?? null, error_code: result.error_code ?? null, missing: result.missing.length }))
  return result.ok ? 0 : 2
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then((code) => { process.exitCode = code }, (error) => {
    console.error(maskSecrets(error.message))
    process.exitCode = 1
  })
}
