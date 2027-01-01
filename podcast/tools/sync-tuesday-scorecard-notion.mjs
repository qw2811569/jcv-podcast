#!/usr/bin/env node
// sync-tuesday-scorecard-notion.mjs — JP-65：把 U1 週二對帳單批次寫進「本週週三那一集」Notion 節目頁最底下。
//
// 本人 2026-11-21 裁示的第二個程式寫入例外（第一個是 JP-58 逐字稿頁尾）：只在頁尾維護本程式
// 自己一段有起訖標記的區塊；Claude app、逐字稿或任何人寫的塊都不改、不刪、不搬。
// - 憑證沿用 JP-58 loadNotionHeaders（NOTION_TOKEN 或 ~/.codex/config.toml 的 Notion MCP header），本檔不另解析憑證。
// - JP-68（本人 2026-11-21 裁示）：在「主題與內容」資料庫找本集頁，標題 EP.NN｜ 開頭（精確）或近似寫法
//   （EP.NN|、EP NN、補零、全形…）都算「已有」：恰好一頁沿用、兩頁以上停；零頁才建一頁只有標題
//   `EP.NN｜（週二程式預建，待寫稿）` 的空白頁（只帶 parent＋title），讀回後再寫頁底那段。週三 Claude app 找到這頁接著寫。
//   建過的頁記在本機預建紀錄，查詢慢半拍也不會建第二頁；集數判定不出或來源互相矛盾就不建。
// - 內容相同不寫；內容變了只換本程式那段；寫後整頁讀回，逐檔拼回比 sha256。
// - 失敗在同一頁最底下寫一行錯誤原文（同一錯誤不重複寫）；頁上已有逐字稿時不寫，避免擾動逐字稿頁尾。
// - HTTP 邊界只放行：讀、查該資料庫、在該資料庫建「這一集這一個標題」的頁（body 逐字吻合）、在本頁最底下追加、
//   刪除本次判定屬於本程式那段的塊。
//
// 用法：
//   node tools/sync-tuesday-scorecard-notion.mjs --batch-dir /abs/out/2026-11-24 \
//     --config ~/.codex/config.toml --out-dir /abs/run-dir --precreated-dir /abs/precreated-pages [--dry-run]
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadNotionHeaders, maskSecrets, PAGE_ERROR_LINE_PREFIX, pageTitle, POSTRECORD_DATABASE } from './sync-transcript-to-notion.mjs'
import { tuesdayCodes } from './prepare-tuesday-scorecard.mjs'
import { isIsoDate, NO_TRADING_WEEK_COPY, SCORECARD_NO_TRADING_WEEK } from './lib/scorecard-window.mjs'

const API_BASE = 'https://api.notion.com/v1'
export const SECTION_START = '〔週二對帳單·程式區塊·開始〕'
export const SECTION_END = '〔週二對帳單·程式區塊·結束〕'
export const ERROR_LINE_PREFIX = '週二對帳單未寫入'
export const PRECREATED_TITLE_SUFFIX = '（週二程式預建，待寫稿）'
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
  TUESDAY_EPISODE_CONFLICT: '集數來源互相矛盾，不建頁也不寫',
  TUESDAY_EPISODE_UNCONFIRMED: '集數無法交叉核對，不建頁',
  WEDNESDAY_PAGE_AMBIGUOUS: '同一集有不只一個節目頁（含近似標題），不猜',
  PAGE_RESOLVE_FAILED: '找週三節目頁失敗',
  WEDNESDAY_PAGE_CREATE_FAILED: '週三節目頁建立失敗',
  WEDNESDAY_PAGE_CREATE_READBACK_MISMATCH: '週三節目頁建好後讀回的位置或標題不符',
  PRECREATED_PAGE_GONE: '本程式預建的頁已被刪除或丟進垃圾桶，不重建',
  PRECREATED_PAGE_MISMATCH: '本程式預建的頁已不在該資料庫或標題已不是本集，不重建',
  PRECREATED_DIR_REQUIRED: '建頁前要有本機預建紀錄目錄',
  PRECREATED_CREATE_UNRESOLVED: '上次建頁結果不確定或另一輪正在建，查詢也看不到頁，不再建',
  PRECREATED_RECORD_FAILED: '本機預建紀錄寫入失敗',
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
  const receiptNominal = receipt.window?.nominal_tuesday ?? receipt.window?.end
  const dataEnd = receipt.window?.end ?? date
  if (receipt.status === SCORECARD_NO_TRADING_WEEK) {
    if (receiptNominal !== date) {
      return {
        dir, date, dataEnd, episode: receipt.episode, status: SCORECARD_NO_TRADING_WEEK,
        reason: receipt.reason ?? NO_TRADING_WEEK_COPY, files: [],
        missing: [`收據標稱週二 ${receiptNominal} 與目錄日期 ${date} 不符`], roster: null,
        episodeCheck: { receipt: receipt.episode, data_json: null, unconfirmed: ['收據標稱週二與目錄日期不符'], conflict: null },
      }
    }
    return {
      dir, date, dataEnd, episode: receipt.episode, status: SCORECARD_NO_TRADING_WEEK,
      reason: receipt.reason ?? NO_TRADING_WEEK_COPY, files: [], missing: [], roster: null,
      episodeCheck: { receipt: receipt.episode, data_json: null, unconfirmed: [], conflict: null },
    }
  }
  const missing = []
  if (receipt.status !== 'TUESDAY_DATA_READY') missing.push(`收據狀態不是 TUESDAY_DATA_READY（${receipt.status}）`)
  if (receiptNominal !== date) missing.push(`收據標稱週二 ${receiptNominal} 與目錄日期 ${date} 不符`)
  if (!isIsoDate(dataEnd)) missing.push(`收據資料期末 ${dataEnd} 不是有效日期`)
  const expected = SUFFIXES.map((suffix) => `weekly-scorecard-${dataEnd}-${suffix}`)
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
  let dataEpisode = null
  const data = files.find((file) => file.name === expected[0])
  if (!data) {
    missing.push('缺完整 JSON，CSV 不能單獨當資料齊全', '九檔名單無法核對（缺完整 JSON）')
  } else {
    try {
      const parsed = JSON.parse(data.text)
      dataEpisode = typeof parsed?.episode === 'string' ? parsed.episode : null
      roster = parsed.rows.map((row) => ({ code: String(row.code), name: String(row.name ?? '') }))
    } catch {
      missing.push('完整 JSON 無法解析，九檔名單無法核對')
    }
  }
  // JP-68 集數：唯一來源是 U1 收據 episode（U1 由 registry 的 active 週三集決定）；完整 JSON 的 episode 是交叉核對。
  // 兩者不同＝矛盾（整個停）；收據沒就緒、期末日不對、完整 JSON 缺或被改＝確認不了（有頁照寫，不建頁）。
  const upper = receipt.episode.toUpperCase()
  const unconfirmed = []
  if (receipt.status !== 'TUESDAY_DATA_READY') unconfirmed.push('收據狀態不是 TUESDAY_DATA_READY')
  if (receiptNominal !== date) unconfirmed.push('收據標稱週二與目錄日期不符')
  if (!isIsoDate(dataEnd)) unconfirmed.push('收據資料期末不是有效日期')
  if (!data || declared.find((item) => item?.name === expected[0])?.sha256 !== data.sha256) unconfirmed.push('完整 JSON 缺或與收據指紋不符')
  if (dataEpisode === null) unconfirmed.push('完整 JSON 沒有可核對的集數')
  const episodeCheck = { receipt: receipt.episode, data_json: dataEpisode, unconfirmed,
    conflict: dataEpisode !== null && dataEpisode !== upper ? `收據集數 ${upper} 與完整 JSON 集數 ${dataEpisode} 不同` : null }
  if (roster) {
    for (const code of tuesdayCodes) if (!roster.some((row) => row.code === code)) missing.push(`九檔缺 ${code}`)
    for (const row of roster) if (!tuesdayCodes.includes(row.code)) missing.push(`九檔外多出 ${row.code}`)
  }
  return { dir, date, dataEnd, episode: receipt.episode, files, missing, roster, episodeCheck }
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
  const dataEnd = batch.dataEnd ?? batch.date
  const blocks = [
    paragraph(`${SECTION_START}${episode} 資料期末 ${dataEnd}`),
    heading('heading_2', `週二對帳單（程式自動寫入，資料期末 ${dataEnd}，未經人工核對）`),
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
  blocks.push(paragraph(`${SECTION_END}${episode} 資料期末 ${dataEnd} content_sha256=${contentSha256}`))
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

// JP-68 建頁 body：只有 parent（該資料庫）與標題，不帶其他屬性、icon、正文。
export function precreateBody(titleProperty, episode) {
  return { parent: { database_id: POSTRECORD_DATABASE },
    properties: { [titleProperty]: { title: [{ type: 'text', text: { content: `${exactPrefix(episode)}${PRECREATED_TITLE_SUFFIX}` } }] } } }
}

// HTTP 邊界：讀；查該資料庫；建頁只放行與 create（precreateBody）逐字相同的 body；在本頁最底下追加（不准帶 after
// 插隊）；刪除本次判定屬於本程式那段的塊。改標題、改屬性、刪頁、建到別處一律擋。
export function guardedRequest(request, pageId, deletable = new Set(), create = null) {
  const pageChildren = pageId ? `/blocks/${encodeURIComponent(pageId)}/children` : null
  return (headers, method, endpoint, body) => {
    const allowed = method === 'GET' ||
      (method === 'POST' && endpoint === `/databases/${POSTRECORD_DATABASE}/query`) ||
      (method === 'POST' && endpoint === '/pages' && create !== null && orderedJson(body) === orderedJson(create)) ||
      (pageChildren !== null && method === 'PATCH' && endpoint === pageChildren && Array.isArray(body?.children) &&
        Object.keys(body).join() === 'children') ||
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

// JP-68 標題規則。精確：以 `EP.NN｜` 開頭（半形點、全形直線、集數不補零）。近似：NFKC 正規化後（全形字母、
// 全形標點轉半形），開頭可有空白或括號，EP 不分大小寫，接最多一個分隔符（. : # - _ 。 ・ · 或空白），集數可補零，
// 後面不接數字（EP.741、EP.7 都不是 EP.74）。精確與近似都算「已有」。
const exactPrefix = (episode) => `EP.${episode.slice(2)}｜`
const EP_TITLE = /^[\s【「〔\[(]*EP\s*[.:#\-_。・·]?\s*0*([1-9]\d*)(?!\d)/iu
export function titleEpisode(title) {
  const match = EP_TITLE.exec(String(title ?? '').normalize('NFKC'))
  return match ? Number(match[1]) : null
}
export function classifyTitle(title, episode) {
  if (String(title ?? '').startsWith(exactPrefix(episode))) return 'exact'
  return titleEpisode(title) === Number(episode.slice(2)) ? 'near' : null
}
const sameDatabase = (id) => typeof id === 'string' && id.replaceAll('-', '') === POSTRECORD_DATABASE.replaceAll('-', '')
const PAGE_ID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u
const alive = (page) => !page?.archived && !page?.in_trash

// 找本集頁；零頁才建。預建紀錄（<precreatedDir>/<episode>.json）在建頁一回應就寫，查詢沒看到頁但紀錄在時不再建。
async function resolveWednesdayPage({ request, headers, batch, precreatedDir, dryRun, now }) {
  const { episode } = batch
  const reads = guardedRequest(request, null)
  const database = await reads(headers, 'GET', `/databases/${POSTRECORD_DATABASE}`)
  const titleProperties = Object.entries(database.properties ?? {}).filter(([, value]) => value.type === 'title')
  if (titleProperties.length !== 1) throw coded('PAGE_RESOLVE_FAILED', 'POSTRECORD_DATABASE_TITLE_INVALID')
  const matches = []
  let newest = 0
  const cursors = new Set()
  let cursor
  do {
    const page = await reads(headers, 'POST', `/databases/${POSTRECORD_DATABASE}/query`,
      { page_size: 100, ...(cursor ? { start_cursor: cursor } : {}) })
    for (const candidate of page.results ?? []) {
      if (candidate.parent?.type !== 'database_id' || !sameDatabase(candidate.parent.database_id)) {
        throw coded('PAGE_RESOLVE_FAILED', 'POSTRECORD_PAGE_PARENT_MISMATCH')
      }
      if (!alive(candidate)) continue
      const title = pageTitle(candidate)
      newest = Math.max(newest, titleEpisode(title) ?? 0)
      const match = classifyTitle(title, episode)
      if (match) matches.push({ page_id: candidate.id, page_title: title, title_match: match })
    }
    if (!page.has_more) break
    cursor = page.next_cursor
    if (!cursor || cursors.has(cursor)) throw coded('PAGE_RESOLVE_FAILED', 'POSTRECORD_QUERY_CURSOR_INVALID')
    cursors.add(cursor)
  } while (true)
  const checkId = (found) => {
    if (!PAGE_ID.test(found.page_id)) throw coded('PAGE_RESOLVE_FAILED', 'POSTRECORD_PAGE_ID_INVALID')
    return found
  }
  if (matches.length > 1) {
    throw coded('WEDNESDAY_PAGE_AMBIGUOUS', `本集頁 ${matches.length} 個：${matches.map((item) => `${item.page_title}（${item.page_id}）`).join('、')}`)
  }
  if (matches.length === 1) return { ...checkId(matches[0]), status: 'EXISTING' }

  // 本機預建紀錄 <precreatedDir>/<episode>.json：送建頁前先以 wx 寫 state=pending（同時當兩輪之間的互斥），
  // 建成後原子換成 state=created＋page_id。Notion 有 4xx 回應＝確定沒建，才刪掉 pending 讓下一輪重試；
  // 網路錯、5xx、回應沒有合法 id＝不確定，pending 留著，之後查詢看不到頁就停、不再建，等人確認（不靠下一輪查詢）。
  const markerFile = precreatedDir ? path.join(precreatedDir, `${episode}.json`) : null
  if (markerFile && fs.existsSync(markerFile)) {
    const marker = JSON.parse(readRegular(markerFile).toString('utf8'))
    if (!marker.page_id) {
      throw coded('PRECREATED_CREATE_UNRESOLVED', `上次建頁結果不確定或另一輪正在建（${marker.state ?? '無狀態'}，${marker.started_at ?? ''}），` +
        `查詢也看不到本集頁；到 Notion 確認沒有這頁後刪掉 ${markerFile} 再跑`)
    }
    let page = null
    try {
      page = await reads(headers, 'GET', `/pages/${encodeURIComponent(marker.page_id)}`)
    } catch (error) {
      if (!/HTTP 404/u.test(error.message)) throw coded('PAGE_RESOLVE_FAILED', error.message)
    }
    if (!page || !alive(page)) throw coded('PRECREATED_PAGE_GONE', `預建頁 ${marker.page_id} 已不在；紀錄 ${markerFile}`)
    const title = pageTitle(page)
    if (page.parent?.type !== 'database_id' || !sameDatabase(page.parent.database_id) || !classifyTitle(title, episode)) {
      throw coded('PRECREATED_PAGE_MISMATCH', `預建頁 ${marker.page_id} 位置或標題已不符：${title}`)
    }
    return { ...checkId({ page_id: page.id, page_title: title, title_match: classifyTitle(title, episode) }),
      status: 'EXISTING', via: 'precreated_record' }
  }

  if (batch.episodeCheck.unconfirmed.length) throw coded('TUESDAY_EPISODE_UNCONFIRMED', batch.episodeCheck.unconfirmed.join('；'))
  const number = Number(episode.slice(2))
  if (newest > number) throw coded('TUESDAY_EPISODE_CONFLICT', `資料庫已有 EP.${newest}，比收據的 EP.${number} 新`)
  if (!markerFile) throw coded('PRECREATED_DIR_REQUIRED')
  const body = precreateBody(titleProperties[0][0], episode)
  const expectedTitle = body.properties[titleProperties[0][0]].title[0].text.content
  if (dryRun) return { status: 'WOULD_CREATE', page_title: expectedTitle }
  const record = { schema: 'tuesday-precreated-page/v1', episode, title: expectedTitle, database_id: POSTRECORD_DATABASE,
    batch_date: batch.date }
  fs.mkdirSync(precreatedDir, { recursive: true, mode: 0o700 })
  try {
    fs.writeFileSync(markerFile, `${JSON.stringify({ ...record, state: 'pending', started_at: now().toISOString() }, null, 2)}\n`,
      { flag: 'wx', mode: 0o600 })
  } catch (error) {
    if (error.code === 'EEXIST') throw coded('PRECREATED_CREATE_UNRESOLVED', `另一輪正在建本集頁；紀錄 ${markerFile}`)
    throw coded('PRECREATED_RECORD_FAILED', `建頁前寫本機紀錄失敗，沒有送建頁：${error.message}`)
  }
  let reply
  try {
    reply = await guardedRequest(request, null, new Set(), body)(headers, 'POST', '/pages', structuredClone(body))
  } catch (error) {
    const definite = /HTTP 4\d\d/u.test(error.message)
    if (definite) fs.rmSync(markerFile, { force: true })
    throw Object.assign(coded('WEDNESDAY_PAGE_CREATE_FAILED', error.message), { unknownWrite: !definite })
  }
  if (!PAGE_ID.test(reply?.id ?? '')) {
    throw Object.assign(coded('WEDNESDAY_PAGE_CREATE_FAILED', `建頁回應沒有合法頁 id：${reply?.id}`), { unknownWrite: true })
  }
  try {
    const temporary = `${markerFile}.${process.pid}.tmp`
    fs.writeFileSync(temporary, `${JSON.stringify({ ...record, state: 'created', page_id: reply.id, created_at: now().toISOString() },
      null, 2)}\n`, { flag: 'wx', mode: 0o600 })
    fs.renameSync(temporary, markerFile)
  } catch (error) {
    // 頁已建好；pending 紀錄留著，下一輪查詢找到這頁就沿用，查不到也不會再建。
    throw Object.assign(coded('PRECREATED_RECORD_FAILED', `頁 ${reply.id} 已建好，但本機紀錄沒更新：${error.message}`), { pageId: reply.id })
  }
  const readback = await reads(headers, 'GET', `/pages/${encodeURIComponent(reply.id)}`)
  if (readback?.id !== reply.id || !alive(readback) || readback.parent?.type !== 'database_id' ||
      !sameDatabase(readback.parent.database_id) || pageTitle(readback) !== expectedTitle) {
    throw Object.assign(coded('WEDNESDAY_PAGE_CREATE_READBACK_MISMATCH',
      `建頁讀回不符：parent=${readback?.parent?.database_id} title=${pageTitle(readback ?? {})}`), { pageId: reply.id })
  }
  return { page_id: reply.id, page_title: expectedTitle, title_match: 'exact', status: 'CREATED' }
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
    const label = `${ERROR_LINE_PREFIX}（${batch.episode.toUpperCase()} 資料期末 ${batch.dataEnd ?? batch.date}）`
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

export async function syncTuesdayScorecard({ batchDir, config, outDir, precreatedDir, dryRun = false, request = notionHttp,
  now = () => new Date() }) {
  const failure = (base, code, error, extra = {}) => ({ ...base, ok: false, status: 'FAILED', error_code: code,
    reason: REASONS[code] ?? REASONS.NOTION_WRITE_FAILED, error_original: maskSecrets(error?.message ?? error), ...extra })
  let batch
  try {
    batch = readBatch(batchDir)
  } catch (error) {
    return failure({ episode: null, date: path.basename(path.resolve(batchDir)), missing: [] }, error.code ?? 'TUESDAY_RECEIPT_MISSING', error)
  }
  if (batch.status === SCORECARD_NO_TRADING_WEEK) {
    if (batch.missing.length) {
      return failure({ episode: batch.episode, date: batch.date, missing: batch.missing }, 'TUESDAY_RECEIPT_MISSING', batch.missing.join('；'))
    }
    return {
      ok: true,
      status: SCORECARD_NO_TRADING_WEEK,
      episode: batch.episode,
      date: batch.date,
      reason: batch.reason,
      notion_writes: 0,
      missing: [],
      files: [],
    }
  }
  const section = buildSection(batch)
  const base = { episode: batch.episode, date: batch.date, ...(batch.dataEnd && batch.dataEnd !== batch.date ? { data_end: batch.dataEnd } : {}), content_sha256: section.contentSha256, missing: batch.missing,
    episode_check: batch.episodeCheck,
    files: batch.files.map((file) => ({ name: file.name, sha256: file.sha256, bytes: file.bytes.length })) }
  if (batch.episodeCheck.conflict) return failure(base, 'TUESDAY_EPISODE_CONFLICT', batch.episodeCheck.conflict)
  let headers
  let binding
  try {
    headers = loadNotionHeaders(config).headers
    binding = await resolveWednesdayPage({ request, headers, batch, precreatedDir, dryRun, now })
  } catch (error) {
    const code = error.code && REASONS[error.code] ? error.code : 'PAGE_RESOLVE_FAILED'
    const created = ['WEDNESDAY_PAGE_CREATE_FAILED', 'WEDNESDAY_PAGE_CREATE_READBACK_MISMATCH'].includes(code) ||
      (code === 'PRECREATED_RECORD_FAILED' && Boolean(error.pageId))
    const page = { status: created ? 'CREATE_FAILED' : 'RESOLVE_FAILED', error_code: code,
      error_original: maskSecrets(error.message), unknown_write: Boolean(error.unknownWrite), ...(error.pageId ? { page_id: error.pageId } : {}) }
    return failure(base, code, error, { error_line: { status: 'SKIPPED_NO_PAGE' }, page })
  }
  if (binding.status === 'WOULD_CREATE') {
    return { ...base, ok: true, status: 'DRY_RUN', plan: 'create_page_then_append', notion_writes: 0, page_title: binding.page_title,
      page: { status: 'WOULD_CREATE' } }
  }
  const pageId = binding.page_id
  const located = { ...base, page_id: pageId, page_title: binding.page_title,
    page: { status: binding.status, title_match: binding.title_match, page_id: pageId, ...(binding.via ? { via: binding.via } : {}) } }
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
    else if (['--batch-dir', '--config', '--out-dir', '--precreated-dir'].includes(flag) && argv[index + 1]) options[flag.slice(2)] = argv[++index]
    else throw new Error(`TUESDAY_NOTION_ARGS_INVALID: ${flag}`)
  }
  for (const key of ['batch-dir', 'config', 'out-dir', 'precreated-dir']) {
    if (!options[key] || !path.isAbsolute(options[key])) throw new Error(`TUESDAY_NOTION_ARGS_INVALID: --${key} 要給絕對路徑`)
  }
  fs.mkdirSync(options['out-dir'], { recursive: true, mode: 0o700 })
  // 結果檔在 Notion 寫完後才建；重用舊目錄要在動 Notion 之前就擋下。
  if (fs.existsSync(path.join(options['out-dir'], 'result.json'))) throw new Error('TUESDAY_NOTION_OUT_DIR_REUSED: --out-dir 已有 result.json')
  const result = await syncTuesdayScorecard({ batchDir: options['batch-dir'], config: options.config,
    outDir: options['out-dir'], precreatedDir: options['precreated-dir'], dryRun: options.dryRun })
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
