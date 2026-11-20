// JP-65：週二對帳單寫進週三節目 Notion 頁最底下。全部用 fake Notion，不連網。
import test from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import {
  ERROR_LINE_PREFIX, SECTION_END, SECTION_START, buildSection, guardedRequest, readBatch, reconstructFiles,
  syncTuesdayScorecard,
} from './sync-tuesday-scorecard-notion.mjs'
import { inspectTranscriptTail, PAGE_ERROR_LINE_PREFIX, POSTRECORD_DATABASE } from './sync-transcript-to-notion.mjs'

process.env.NOTION_TOKEN = 'fake-token-for-offline-tests'
const sha = (value) => crypto.createHash('sha256').update(value).digest('hex')
const NINE = [['3037', '欣興'], ['3711', '日月光投控'], ['8046', '南電'], ['3189', '景碩'], ['3231', '緯創'],
  ['6669', '緯穎'], ['2356', '英業達'], ['2376', '技嘉'], ['8086', '宏捷科']]
const SUFFIXES = ['data.json', 'data.csv', 'cumulative-scan.json', 'weekly-scan.json', 'cumulative-events.json',
  'weekly-events.json', 'capital-events.json']
const BOT = 'bot-prod-integration'
const APP = 'bot-claude-app'
const PAGE_ID = '41b41c31-5276-81cd-92db-fd71088b8d2d'
const TRANSCRIPT_HEADING = '逐字稿（未校對 · 正式上架音檔，非錄音母帶 · 含 0 支短影音標記 · ASR 初稿未聽校）'

function tmp(t) {
  const dir = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'jp65-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  return dir
}

function makeBatch(root, { date = '2026-11-24', episode = 'ep74', rows = NINE, blob = 'x', omit = [], csvExtra = '' } = {}) {
  const dir = path.join(root, 'out', date)
  fs.mkdirSync(dir, { recursive: true })
  const prefix = `weekly-scorecard-${date}`
  const data = { episode: episode.toUpperCase(), window: { week_start: '2026-11-17', end: date },
    rows: rows.map(([code, name]) => ({ code, name })), blob }
  const contents = {
    'data.json': `${JSON.stringify(data, null, 2)}\n`,
    'data.csv': `"code","name"\n${rows.map(([code, name]) => `"${code}","${name}"`).join('\n')}\n${csvExtra}`,
    'cumulative-scan.json': '{"scan":"cumulative"}\n', 'weekly-scan.json': '{"scan":"weekly"}\n',
    'cumulative-events.json': '[]\n', 'weekly-events.json': '[]\n', 'capital-events.json': '[]\n',
  }
  const outputs = []
  for (const suffix of SUFFIXES) {
    const name = `${prefix}-${suffix}`
    outputs.push({ name, sha256: sha(contents[suffix]) })
    if (!omit.includes(suffix)) fs.writeFileSync(path.join(dir, name), contents[suffix])
  }
  const receipt = { schema_version: 'tuesday-scorecard-ready/v1', status: 'TUESDAY_DATA_READY', episode,
    window: { week_start: '2026-11-17', end: date }, delivery: 'not_attempted', render: 'not_required', outputs }
  fs.writeFileSync(path.join(dir, 'tuesday-scorecard-ready.json'), `${JSON.stringify(receipt, null, 2)}\n`)
  return dir
}

function richText(content) {
  return [{ type: 'text', text: { content }, plain_text: content, annotations: {} }]
}

function block(id, type, text, createdBy = APP, extra = {}) {
  return { object: 'block', id, type, [type]: { rich_text: richText(text), ...extra }, has_children: false,
    archived: false, created_by: { object: 'user', id: createdBy } }
}

function appContent() {
  return [block('app-1', 'paragraph', '節目描述：本集談載板'), block('app-2', 'divider', ''),
    block('app-3', 'heading_1', '第一段 大盤週報'), block('app-4', 'paragraph', '口播稿內容……')]
}

// 只模擬本程式與 JP-58 會用到的 Notion REST 端點。
function fakeNotion({ pages = [{ id: PAGE_ID, title: 'EP.74｜一週跌掉一成七', blocks: appContent() }], fail } = {}) {
  const calls = []
  let next = 1
  const byId = new Map(pages.map((page) => [page.id, page]))
  const request = async (headers, method, endpoint, body) => {
    assert.match(headers.Authorization, /^Bearer /u)
    calls.push({ method, endpoint, body })
    const failure = fail?.(method, endpoint, body, calls)
    if (failure) throw new Error(failure)
    const [pathname, query = ''] = endpoint.split('?')
    if (method === 'GET' && pathname === '/users/me') return { object: 'user', id: BOT, type: 'bot' }
    if (method === 'GET' && pathname === `/databases/${POSTRECORD_DATABASE}`) return { properties: { 名稱: { type: 'title' } } }
    if (method === 'POST' && pathname === `/databases/${POSTRECORD_DATABASE}/query`) {
      const prefix = body.filter.title.starts_with
      return { results: pages.filter((page) => page.title.startsWith(prefix)).map((page) => ({ id: page.id, archived: false,
        parent: { type: 'database_id', database_id: POSTRECORD_DATABASE }, properties: { 名稱: { type: 'title', title: [{ plain_text: page.title }] } } })),
      has_more: false }
    }
    let match = pathname.match(/^\/pages\/([^/]+)$/u)
    if (method === 'GET' && match) {
      const page = byId.get(decodeURIComponent(match[1]))
      if (!page) throw new Error(`GET ${endpoint} -> HTTP 404: object_not_found: Could not find page`)
      return { id: page.id, properties: { 名稱: { type: 'title', title: [{ plain_text: page.title }] } } }
    }
    match = pathname.match(/^\/blocks\/([^/]+)\/children$/u)
    if (match) {
      const page = byId.get(decodeURIComponent(match[1]))
      if (!page) throw new Error(`${method} ${endpoint} -> HTTP 404: object_not_found`)
      if (method === 'GET') {
        const start = Number(new URLSearchParams(query).get('start_cursor') || 0)
        const slice = page.blocks.slice(start, start + 100)
        return { results: structuredClone(slice), has_more: start + 100 < page.blocks.length,
          next_cursor: start + 100 < page.blocks.length ? String(start + 100) : null }
      }
      if (method === 'PATCH') {
        assert.ok(body.children.length <= 100, 'Notion 每次最多 100 塊')
        assert.ok(Buffer.byteLength(JSON.stringify(body)) <= 500_000, 'Notion 每次請求 500KB 上限')
        const created = body.children.map((child) => {
          const value = structuredClone(child)
          for (const item of value[value.type].rich_text ?? []) {
            assert.ok(item.text.content.length <= 2000, 'Notion 單段 2000 字上限')
            item.plain_text = item.text.content
          }
          assert.ok((value[value.type].rich_text ?? []).length <= 100, 'Notion 每塊 rich_text 最多 100 段')
          return { ...value, id: `new-${next++}`, has_children: false, archived: false, created_by: { object: 'user', id: BOT } }
        })
        page.blocks.push(...created)
        return { results: structuredClone(created) }
      }
    }
    match = pathname.match(/^\/blocks\/([^/]+)$/u)
    if (method === 'DELETE' && match) {
      for (const page of pages) {
        const index = page.blocks.findIndex((item) => item.id === decodeURIComponent(match[1]))
        if (index >= 0) return { ...page.blocks.splice(index, 1)[0], archived: true }
      }
      throw new Error(`DELETE ${endpoint} -> HTTP 404: object_not_found`)
    }
    throw new Error(`fake 不支援 ${method} ${endpoint}`)
  }
  return { request, calls, pages, mutations: () => calls.filter((call) => call.method !== 'GET' && !call.endpoint.endsWith('/query')) }
}

const run = (batchDir, notion, extra = {}) => syncTuesdayScorecard({ batchDir, config: '/nonexistent/config.toml',
  request: notion.request, now: () => new Date('2026-11-24T10:35:00Z'), ...extra })
const texts = (blocks) => blocks.map((item) => (item[item.type]?.rich_text ?? []).map((run) => run.plain_text).join(''))

test('正例：頁尾追加本程式專屬一段，讀回逐檔 sha256 相同，原頁內容不動', async (t) => {
  const root = tmp(t)
  const batchDir = makeBatch(root)
  const notion = fakeNotion()
  const before = structuredClone(notion.pages[0].blocks)
  const result = await run(batchDir, notion, { outDir: path.join(root, 'run') })
  assert.equal(result.ok, true, JSON.stringify(result))
  assert.equal(result.status, 'WRITTEN')
  assert.equal(result.page_id, PAGE_ID)
  assert.deepEqual(result.missing, [])
  const blocks = notion.pages[0].blocks
  assert.deepEqual(blocks.slice(0, before.length), before, 'Claude app 寫的內容一個 byte 都不能變')
  const section = blocks.slice(before.length)
  const lines = texts(section)
  assert.ok(lines[0].startsWith(SECTION_START))
  assert.equal(lines[1], '週二對帳單（程式自動寫入，資料期末 2026-11-24，未經人工核對）')
  assert.equal(section[1].type, 'heading_2')
  assert.ok(lines.at(-1).startsWith(SECTION_END))
  assert.ok(lines.some((line) => line.startsWith('九檔：3037 欣興、3711 日月光投控')), lines.join('\n'))
  assert.ok(lines.includes('缺件：無'))
  for (const file of fs.readdirSync(batchDir)) {
    assert.ok(lines.some((line) => line.includes(file) && line.includes(sha(fs.readFileSync(path.join(batchDir, file))))), file)
  }
  const rebuilt = reconstructFiles(section)
  assert.equal(rebuilt.size, 8, '七個資料檔＋收據')
  for (const [name, content] of rebuilt) assert.equal(sha(content), sha(fs.readFileSync(path.join(batchDir, name))), name)
  assert.equal(result.readback.files_verified, 8)
  assert.ok(section.every((item) => !/逐字稿/u.test(texts([item])[0]) || item.type === 'code'), '標題不得含「逐字稿」，免得逐字稿程式誤判')
  const tail = await inspectTranscriptTail({ pageId: PAGE_ID, titlePrefix: 'EP.74｜', config: '/nonexistent', request: notion.request })
  assert.equal(tail.state, 'none', 'JP-58 仍判定這頁沒有逐字稿')
  assert.ok(notion.mutations().every((call) => call.method === 'PATCH' && call.endpoint === `/blocks/${PAGE_ID}/children` &&
    Object.keys(call.body).join() === 'children'), '只准在頁尾追加')
})

test('重跑冪等：內容相同不寫任何東西', async (t) => {
  const root = tmp(t)
  const batchDir = makeBatch(root)
  const notion = fakeNotion()
  await run(batchDir, notion, { outDir: path.join(root, 'run1') })
  const snapshot = structuredClone(notion.pages[0].blocks)
  const writes = notion.mutations().length
  const again = await run(batchDir, notion, { outDir: path.join(root, 'run2') })
  assert.equal(again.ok, true)
  assert.equal(again.status, 'ALREADY_DONE')
  assert.equal(notion.mutations().length, writes, '第二次 0 次寫入')
  assert.deepEqual(notion.pages[0].blocks, snapshot)
})

test('內容變了只替換本程式那段；app 內容與順序不動，刪除只碰自己的塊並留備份', async (t) => {
  const root = tmp(t)
  const batchDir = makeBatch(root)
  const notion = fakeNotion()
  await run(batchDir, notion, { outDir: path.join(root, 'run1') })
  const oldIds = notion.pages[0].blocks.slice(4).map((item) => item.id)
  const changed = makeBatch(path.join(root, 'v2'), { csvExtra: '"note","補一列"\n' })
  const result = await run(changed, notion, { outDir: path.join(root, 'run2') })
  assert.equal(result.status, 'REPLACED', JSON.stringify(result))
  const blocks = notion.pages[0].blocks
  assert.deepEqual(blocks.slice(0, 4), appContent())
  const deletes = notion.mutations().filter((call) => call.method === 'DELETE').map((call) => decodeURIComponent(call.endpoint.split('/')[2]))
  assert.deepEqual([...deletes].sort(), [...oldIds].sort())
  assert.equal(texts(blocks).filter((line) => line.startsWith(SECTION_START)).length, 1)
  for (const [name, content] of reconstructFiles(blocks.slice(4))) assert.equal(sha(content), sha(fs.readFileSync(path.join(changed, name))))
  const backup = JSON.parse(fs.readFileSync(path.join(root, 'run2', 'removed-section-blocks.json'), 'utf8'))
  assert.deepEqual(backup.blocks.map((item) => item.id), oldIds)
})

test('頁上已有逐字稿段與 app 內容：同內容重跑不動；內容變了也不替換、不寫錯誤行', async (t) => {
  const root = tmp(t)
  const batchDir = makeBatch(root)
  const notion = fakeNotion()
  await run(batchDir, notion, { outDir: path.join(root, 'run1') })
  // JP-58 之後把逐字稿接在最底下：順序是 app → 週二對帳單 → 逐字稿。
  notion.pages[0].blocks.push(block('tr-1', 'heading_1', TRANSCRIPT_HEADING, BOT), block('tr-2', 'paragraph', '[00:00] 大家好', BOT))
  const tail = await inspectTranscriptTail({ pageId: PAGE_ID, titlePrefix: 'EP.74｜', config: '/nonexistent', request: notion.request })
  assert.equal(tail.state, 'unproofread', '週二對帳單段不會讓 JP-58 誤判')
  const snapshot = structuredClone(notion.pages[0].blocks)
  const writes = notion.mutations().length
  const same = await run(batchDir, notion, { outDir: path.join(root, 'run2') })
  assert.equal(same.status, 'ALREADY_DONE')
  const changed = makeBatch(path.join(root, 'v2'), { csvExtra: '"note","晚到的更正"\n' })
  const refused = await run(changed, notion, { outDir: path.join(root, 'run3') })
  assert.equal(refused.ok, false)
  assert.equal(refused.error_code, 'CONTENT_AFTER_SECTION')
  assert.equal(refused.error_line.status, 'SKIPPED_TRANSCRIPT_ON_PAGE')
  assert.equal(notion.mutations().length, writes)
  assert.deepEqual(notion.pages[0].blocks, snapshot)
})

test('頁上已有逐字稿但還沒有週二對帳單：不插隊、不寫', async (t) => {
  const root = tmp(t)
  const notion = fakeNotion({ pages: [{ id: PAGE_ID, title: 'EP.74｜x', blocks: [...appContent(),
    block('tr-1', 'heading_1', TRANSCRIPT_HEADING, BOT), block('tr-2', 'paragraph', `${PAGE_ERROR_LINE_PREFIX} 舊錯誤`, BOT)] }] })
  const result = await run(makeBatch(root), notion, { outDir: path.join(root, 'run') })
  assert.equal(result.error_code, 'TRANSCRIPT_ALREADY_ON_PAGE')
  assert.equal(notion.mutations().length, 0)
})

test('超長檔案切段：每段不超過 Notion 上限、多次請求，讀回拼回 sha256 相同', async (t) => {
  const root = tmp(t)
  const unit = '漲跌ABC"\\😀\n'
  const batchDir = makeBatch(root, { blob: unit.repeat(40_000) })
  const notion = fakeNotion()
  const result = await run(batchDir, notion, { outDir: path.join(root, 'run') })
  assert.equal(result.ok, true, JSON.stringify(result))
  const section = notion.pages[0].blocks.slice(4)
  const codes = section.filter((item) => item.type === 'code')
  assert.ok(codes.length > 8, `大檔要切成多個 code block：${codes.length}`)
  for (const item of codes) {
    for (const run of item.code.rich_text) {
      assert.ok(run.text.content.length <= 1999)
      const last = run.text.content.charCodeAt(run.text.content.length - 1)
      assert.ok(!(last >= 0xd800 && last <= 0xdbff), '不切開 emoji 的代理對')
    }
  }
  assert.ok(notion.mutations().length >= 2, '超過單次請求上限要分批')
  const name = 'weekly-scorecard-2026-11-24-data.json'
  assert.equal(sha(reconstructFiles(section).get(name)), sha(fs.readFileSync(path.join(batchDir, name))))
})

test('週三節目頁還沒建：記 failed 與原因，不建頁、不寫別集；之後頁建好再跑就補寫', async (t) => {
  const root = tmp(t)
  const batchDir = makeBatch(root)
  const notion = fakeNotion({ pages: [{ id: '41741c31-5276-8169-8ba1-edce53a55c8c', title: 'EP.73｜上週那集', blocks: appContent() }] })
  const result = await run(batchDir, notion, { outDir: path.join(root, 'run1') })
  assert.equal(result.ok, false)
  assert.equal(result.error_code, 'WEDNESDAY_PAGE_NOT_CREATED')
  assert.equal(result.reason, '週三節目頁尚未建立')
  assert.match(result.error_original, /POSTRECORD_PAGE_MATCHES_0/u)
  assert.equal(result.error_line.status, 'SKIPPED_NO_PAGE')
  assert.equal(notion.mutations().length, 0)
  notion.pages.push({ id: PAGE_ID, title: 'EP.74｜週三才建的頁', blocks: appContent() })
  // fake 的 byId 只認建構時的頁，補一頁要重建。
  const later = fakeNotion({ pages: notion.pages })
  const retry = await run(batchDir, later, { outDir: path.join(root, 'run2') })
  assert.equal(retry.status, 'WRITTEN')
  assert.deepEqual(texts(notion.pages[0].blocks), texts(appContent()), 'EP73 頁完全沒被碰')
})

test('Notion 回錯：在同一頁最底下寫一行錯誤原文；同一錯誤再跑不重複寫', async (t) => {
  const root = tmp(t)
  const batchDir = makeBatch(root)
  const original = 'PATCH /blocks/x/children -> HTTP 400: validation_error: body.children[3].code.rich_text[0].text.content.length should be ≤ `2000`'
  let appendCount = 0
  const notion = fakeNotion({ fail: (method, endpoint, body) => {
    if (method === 'PATCH' && body.children.length > 1) { appendCount++; return original }
    return null
  } })
  const result = await run(batchDir, notion, { outDir: path.join(root, 'run1') })
  assert.equal(result.ok, false)
  assert.equal(result.error_original, original)
  assert.equal(result.error_line.status, 'WRITTEN')
  const last = notion.pages[0].blocks.at(-1)
  assert.equal(last.type, 'paragraph')
  const line = texts([last])[0]
  assert.ok(line.startsWith(`${ERROR_LINE_PREFIX}（EP74 資料期末 2026-11-24）`), line)
  assert.ok(line.endsWith(`：${original}`), line)
  assert.ok(!line.startsWith(PAGE_ERROR_LINE_PREFIX))
  assert.deepEqual(notion.pages[0].blocks.slice(0, 4), appContent())
  const again = await run(batchDir, notion, { outDir: path.join(root, 'run2') })
  assert.equal(again.error_line.status, 'SKIPPED_DUPLICATE')
  assert.equal(notion.pages[0].blocks.filter((item) => texts([item])[0].startsWith(ERROR_LINE_PREFIX)).length, 1)
  assert.ok(appendCount >= 2)
})

test('錯誤原文裡的 token 會遮掉；錯誤行本身也寫不進去時照實回報 FAILED', async (t) => {
  const root = tmp(t)
  const notion = fakeNotion({ fail: (method) => method === 'PATCH' ? 'PATCH x -> HTTP 401: unauthorized: Bearer secret_abcdefghijkl invalid' : null })
  const result = await run(makeBatch(root), notion, { outDir: path.join(root, 'run') })
  assert.equal(result.ok, false)
  assert.doesNotMatch(result.error_original, /secret_abcdefghijkl/u)
  assert.equal(result.error_line.status, 'FAILED')
  assert.equal(notion.pages[0].blocks.length, 4)
})

test('九檔缺件與缺檔：照 U1 契約列缺件清單，仍把現有檔案寫上去', async (t) => {
  const root = tmp(t)
  const batchDir = makeBatch(root, { rows: NINE.slice(0, 8), omit: ['capital-events.json'] })
  const notion = fakeNotion()
  const result = await run(batchDir, notion, { outDir: path.join(root, 'run') })
  assert.equal(result.ok, true, JSON.stringify(result))
  assert.ok(result.missing.includes('九檔缺 8086'), result.missing.join('；'))
  assert.ok(result.missing.includes('weekly-scorecard-2026-11-24-capital-events.json（缺檔）'))
  const lines = texts(notion.pages[0].blocks)
  assert.ok(lines.some((line) => line.startsWith('缺件：') && line.includes('九檔缺 8086')))
  assert.equal(reconstructFiles(notion.pages[0].blocks.slice(4)).size, 7)
})

test('缺完整 JSON、收據 sha 不符都列進缺件', async (t) => {
  const root = tmp(t)
  const batchDir = makeBatch(root, { omit: ['data.json'] })
  fs.appendFileSync(path.join(batchDir, 'weekly-scorecard-2026-11-24-weekly-scan.json'), ' ')
  const batch = readBatch(batchDir)
  assert.ok(batch.missing.includes('weekly-scorecard-2026-11-24-data.json（缺檔）'))
  assert.ok(batch.missing.includes('缺完整 JSON，CSV 不能單獨當資料齊全'))
  assert.ok(batch.missing.includes('weekly-scorecard-2026-11-24-weekly-scan.json（sha256 與收據不符）'))
  assert.ok(batch.missing.includes('九檔名單無法核對（缺完整 JSON）'))
})

test('沒有收據就不知道是哪一集：不連 Notion，直接回報', async (t) => {
  const root = tmp(t)
  const batchDir = makeBatch(root)
  fs.rmSync(path.join(batchDir, 'tuesday-scorecard-ready.json'))
  const notion = fakeNotion()
  const result = await run(batchDir, notion, { outDir: path.join(root, 'run') })
  assert.equal(result.ok, false)
  assert.equal(result.error_code, 'TUESDAY_RECEIPT_MISSING')
  assert.equal(notion.calls.length, 0)
})

test('上次寫到一半中斷（有開始沒結束）：只清自己建的塊後重寫；混進別人的塊就停', async (t) => {
  const root = tmp(t)
  const batchDir = makeBatch(root)
  const partial = [block('p-1', 'paragraph', `${SECTION_START}EP74 資料期末 2026-11-24`, BOT),
    block('p-2', 'heading_2', '週二對帳單（程式自動寫入，資料期末 2026-11-24，未經人工核對）', BOT)]
  const notion = fakeNotion({ pages: [{ id: PAGE_ID, title: 'EP.74｜x', blocks: [...appContent(), ...structuredClone(partial)] }] })
  const result = await run(batchDir, notion, { outDir: path.join(root, 'run') })
  assert.equal(result.status, 'REPLACED', JSON.stringify(result))
  assert.deepEqual(notion.pages[0].blocks.slice(0, 4), appContent())
  assert.equal(texts(notion.pages[0].blocks).filter((line) => line.startsWith(SECTION_START)).length, 1)

  const mixed = fakeNotion({ pages: [{ id: PAGE_ID, title: 'EP.74｜x', blocks: [...appContent(), ...structuredClone(partial),
    block('app-9', 'paragraph', '本人後來補的一句', APP)] }] })
  const refused = await run(batchDir, mixed, { outDir: path.join(root, 'run2') })
  assert.equal(refused.error_code, 'SECTION_INCOMPLETE')
  assert.equal(mixed.mutations().filter((call) => call.method === 'DELETE').length, 0)
})

test('只讀試跑：印出計畫，不寫任何東西', async (t) => {
  const root = tmp(t)
  const notion = fakeNotion()
  const result = await run(makeBatch(root), notion, { dryRun: true })
  assert.equal(result.status, 'DRY_RUN')
  assert.equal(result.plan, 'append')
  assert.equal(notion.mutations().length, 0)
})

test('JP-66：只讀試跑判斷失敗（別人的段）也不在頁底寫錯誤行', async (t) => {
  const root = tmp(t)
  const notion = fakeNotion()
  await run(makeBatch(root), notion, { outDir: path.join(root, 'run1') })
  const copied = notion.pages[0].blocks.map((item) => item.id.startsWith('new-') ? { ...structuredClone(item), id: `copy-${item.id}`, created_by: { object: 'user', id: 'person-1' } } : item)
  const human = fakeNotion({ pages: [{ id: PAGE_ID, title: 'EP.74｜x', blocks: copied }] })
  const result = await run(makeBatch(path.join(root, 'v2'), { csvExtra: '"note","x"\n' }), human, { dryRun: true })
  assert.equal(result.ok, false)
  assert.equal(result.error_code, 'SECTION_FOREIGN_BLOCK')
  assert.equal(result.page_id, PAGE_ID)
  assert.equal(result.error_line.status, 'SKIPPED_DRY_RUN')
  assert.equal(human.mutations().length, 0)
})

test('HTTP 邊界只放行：讀、在本頁最底下追加、刪除本程式自己那段的塊', async () => {
  const seen = []
  const guarded = guardedRequest(async (...args) => { seen.push(args); return {} }, PAGE_ID, new Set(['own-1']))
  const h = { Authorization: 'Bearer x' }
  await guarded(h, 'GET', `/blocks/${PAGE_ID}/children?page_size=100`)
  await guarded(h, 'PATCH', `/blocks/${PAGE_ID}/children`, { children: [] })
  await guarded(h, 'DELETE', '/blocks/own-1')
  await assert.rejects(guarded(h, 'DELETE', '/blocks/app-1'), /TUESDAY_NOTION_WRITE_FORBIDDEN/u)
  await assert.rejects(guarded(h, 'PATCH', '/blocks/app-1', { archived: true }), /TUESDAY_NOTION_WRITE_FORBIDDEN/u)
  await assert.rejects(guarded(h, 'PATCH', `/blocks/${PAGE_ID}/children`, { children: [], after: 'app-1' }), /TUESDAY_NOTION_WRITE_FORBIDDEN/u)
  await assert.rejects(guarded(h, 'PATCH', '/blocks/other-page/children', { children: [] }), /TUESDAY_NOTION_WRITE_FORBIDDEN/u)
  await assert.rejects(guarded(h, 'POST', '/pages', {}), /TUESDAY_NOTION_WRITE_FORBIDDEN/u)
  assert.equal(seen.length, 3)
})

test('區塊內容穩定：同一批檔案每次產生的段落完全相同', (t) => {
  const root = tmp(t)
  const batchDir = makeBatch(root)
  const first = buildSection(readBatch(batchDir))
  const second = buildSection(readBatch(batchDir))
  assert.equal(first.contentSha256, second.contentSha256)
  assert.deepEqual(first.blocks, second.blocks)
  assert.ok(first.blocks.every((item) => !['heading_1', 'heading_2', 'heading_3'].includes(item.type) ||
    !/逐字稿/u.test(item[item.type].rich_text.map((run) => run.text.content).join(''))))
})

test('複製來的段（建立者不是本程式帳號）或別集別週的段：不替換、不刪', async (t) => {
  const root = tmp(t)
  const batchDir = makeBatch(root)
  const notion = fakeNotion()
  await run(batchDir, notion, { outDir: path.join(root, 'run1') })
  const copied = notion.pages[0].blocks.map((item) => item.id.startsWith('new-') ? { ...structuredClone(item), id: `copy-${item.id}`, created_by: { object: 'user', id: 'person-1' } } : item)
  const human = fakeNotion({ pages: [{ id: PAGE_ID, title: 'EP.74｜x', blocks: copied }] })
  const changed = makeBatch(path.join(root, 'v2'), { csvExtra: '"note","x"\n' })
  const refused = await run(changed, human, { outDir: path.join(root, 'run2') })
  assert.equal(refused.error_code, 'SECTION_FOREIGN_BLOCK')
  assert.equal(human.mutations().filter((call) => call.method === 'DELETE').length, 0)

  const lastWeek = makeBatch(path.join(root, 'old'), { date: '2026-11-17', episode: 'ep73' })
  const stale = fakeNotion()
  await run(lastWeek, fakeNotion({ pages: [{ id: PAGE_ID, title: 'EP.73｜x', blocks: stale.pages[0].blocks }] }), { outDir: path.join(root, 'run3') })
  const other = await run(batchDir, fakeNotion({ pages: [{ id: PAGE_ID, title: 'EP.74｜x', blocks: stale.pages[0].blocks }] }), { outDir: path.join(root, 'run4') })
  assert.equal(other.error_code, 'SECTION_OTHER_EPISODE')
  assert.ok(texts(stale.pages[0].blocks).some((line) => line.startsWith(`${SECTION_START}EP73`)), '上週那段原封不動')
})

test('CLI 重用已有 result.json 的 --out-dir：動 Notion 之前就擋下', (t) => {
  const root = tmp(t)
  const out = path.join(root, 'run')
  fs.mkdirSync(out)
  fs.writeFileSync(path.join(out, 'result.json'), '{}\n')
  const child = spawnSync(process.execPath, [new URL('./sync-tuesday-scorecard-notion.mjs', import.meta.url).pathname,
    '--batch-dir', makeBatch(root), '--config', '/nonexistent/config.toml', '--out-dir', out], { encoding: 'utf8', env: { PATH: process.env.PATH } })
  assert.equal(child.status, 1)
  assert.match(child.stderr, /TUESDAY_NOTION_OUT_DIR_REUSED/u)
  assert.equal(fs.readFileSync(path.join(out, 'result.json'), 'utf8'), '{}\n')
})
