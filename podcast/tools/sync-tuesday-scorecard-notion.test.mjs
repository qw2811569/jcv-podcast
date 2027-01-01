// JP-65：週二對帳單寫進週三節目 Notion 頁最底下。全部用 fake Notion，不連網。
import test from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import {
  ERROR_LINE_PREFIX, SECTION_END, SECTION_START, buildSection, classifyTitle, guardedRequest, precreateBody, readBatch, reconstructFiles,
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

function makeBatch(root, { date = '2026-11-24', end = date, nominalTuesday = date, episode = 'ep74', rows = NINE, blob = 'x', omit = [], csvExtra = '',
  dataEpisode = episode.toUpperCase(), status = 'TUESDAY_DATA_READY' } = {}) {
  const dir = path.join(root, 'out', date)
  fs.mkdirSync(dir, { recursive: true })
  if (status === 'NO_TRADING_WEEK') {
    const receipt = {
      schema_version: 'tuesday-scorecard-ready/v1',
      status: 'NO_TRADING_WEEK',
      episode,
      reason: '本週沒有交易日，沒有新的對帳單',
      window: { nominal_tuesday: nominalTuesday, week_start: end, end },
      delivery: 'not_attempted',
      render: 'not_required',
      outputs: [],
    }
    fs.writeFileSync(path.join(dir, 'tuesday-scorecard-ready.json'), `${JSON.stringify(receipt, null, 2)}\n`)
    return dir
  }
  const prefix = `weekly-scorecard-${end}`
  const data = { episode: dataEpisode, window: { nominal_tuesday: nominalTuesday, week_start: '2026-11-17', end },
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
    window: { nominal_tuesday: nominalTuesday, week_start: '2026-11-17', end }, delivery: 'not_attempted', render: 'not_required', outputs }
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
// JP-68：另模擬整庫查詢（不帶 filter、可分頁）、垃圾桶、建頁與讀頁；hideFromQuery 模擬查詢索引慢半拍，
// onCreate 可改掉 Notion 實際存下的頁（模擬讀回不符）。
function fakeNotion({ pages = [{ id: PAGE_ID, title: 'EP.74｜一週跌掉一成七', blocks: appContent() }], fail, queryPageSize = 100,
  hideFromQuery = new Set(), onCreate, dropCreateResponse = false, hideCreated = false } = {}) {
  const calls = []
  let next = 1
  let nextPage = 1
  const byId = new Map(pages.map((page) => [page.id, page]))
  const pageObject = (page) => ({ object: 'page', id: page.id, archived: Boolean(page.trashed), in_trash: Boolean(page.trashed),
    parent: { type: 'database_id', database_id: page.parent ?? POSTRECORD_DATABASE },
    properties: { 名稱: { id: 'title', type: 'title', title: [{ plain_text: page.title }] } } })
  const request = async (headers, method, endpoint, body) => {
    assert.match(headers.Authorization, /^Bearer /u)
    calls.push({ method, endpoint, body })
    const failure = fail?.(method, endpoint, body, calls)
    if (failure) throw new Error(failure)
    const [pathname, query = ''] = endpoint.split('?')
    if (method === 'GET' && pathname === '/users/me') return { object: 'user', id: BOT, type: 'bot' }
    if (method === 'GET' && pathname === `/databases/${POSTRECORD_DATABASE}`) return { properties: { 名稱: { id: 'title', type: 'title' } } }
    if (method === 'POST' && pathname === `/databases/${POSTRECORD_DATABASE}/query`) {
      const prefix = body.filter?.title?.starts_with
      // 真的 Notion 查資料庫不會回已進垃圾桶的頁，也不會回別的資料庫的頁。
      const visible = pages.filter((page) => !page.trashed && !hideFromQuery.has(page.id) &&
        (page.parent ?? POSTRECORD_DATABASE) === POSTRECORD_DATABASE && (!prefix || page.title.startsWith(prefix)))
      const start = Number(body.start_cursor || 0)
      const size = Math.min(body.page_size ?? 100, queryPageSize)
      return { results: visible.slice(start, start + size).map(pageObject), has_more: start + size < visible.length,
        next_cursor: start + size < visible.length ? String(start + size) : null }
    }
    if (method === 'POST' && pathname === '/pages') {
      const id = `00000000-0000-4000-8000-${String(nextPage++).padStart(12, '0')}`
      const page = { id, title: body.properties.名稱.title.map((run) => run.text.content).join(''),
        parent: body.parent.database_id, blocks: [] }
      onCreate?.(page)
      pages.push(page)
      byId.set(id, page)
      if (hideCreated) hideFromQuery.add(id)
      // Notion 其實建好了，但回應在路上丟了。
      if (dropCreateResponse) throw new Error('POST /pages -> fetch failed (ECONNRESET)')
      return pageObject(page)
    }
    let match = pathname.match(/^\/pages\/([^/]+)$/u)
    if (method === 'GET' && match) {
      const page = byId.get(decodeURIComponent(match[1]))
      if (!page) throw new Error(`GET ${endpoint} -> HTTP 404: object_not_found: Could not find page`)
      return pageObject(page)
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
  precreatedDir: path.join(batchDir, '..', '..', 'precreated'), request: notion.request,
  now: () => new Date('2026-11-24T10:35:00Z'), ...extra })
const creates = (notion) => notion.calls.filter((call) => call.method === 'POST' && call.endpoint === '/pages')
const episodePages = (notion, prefix = 'EP.74') => notion.pages.filter((page) => !page.trashed && page.title.startsWith(prefix))
const EP73 = '41741c31-5276-8169-8ba1-edce53a55c8c'
const PRECREATED_TITLE = 'EP.74｜（週二程式預建，待寫稿）'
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

test('JP-68 零頁：先建只有標題的空白頁（只帶 parent＋title），讀回後寫頁底段；別集頁不動', async (t) => {
  const root = tmp(t)
  const batchDir = makeBatch(root)
  const notion = fakeNotion({ pages: [{ id: EP73, title: 'EP.73｜上週那集', blocks: appContent() }] })
  const result = await run(batchDir, notion, { outDir: path.join(root, 'run1') })
  assert.equal(result.ok, true, JSON.stringify(result))
  assert.equal(result.status, 'WRITTEN')
  assert.equal(result.page.status, 'CREATED')
  assert.equal(creates(notion).length, 1)
  assert.deepEqual(creates(notion)[0].body, { parent: { database_id: POSTRECORD_DATABASE },
    properties: { 名稱: { title: [{ type: 'text', text: { content: PRECREATED_TITLE } }] } } })
  const created = episodePages(notion)
  assert.equal(created.length, 1)
  assert.equal(result.page_id, created[0].id)
  assert.equal(result.page_title, PRECREATED_TITLE)
  assert.ok(notion.calls.some((call) => call.method === 'GET' && call.endpoint === `/pages/${created[0].id}`), '建頁後要讀回')
  assert.ok(texts(created[0].blocks)[0].startsWith(`${SECTION_START}EP74`), '新頁正文只有對帳單段')
  assert.equal(texts(created[0].blocks).at(-1).startsWith(SECTION_END), true)
  assert.deepEqual(texts(notion.pages[0].blocks), texts(appContent()), 'EP73 頁完全沒被碰')
  const targets = notion.mutations().map((call) => `${call.method} ${call.endpoint}`)
  assert.ok(targets.every((target) => target === 'POST /pages' || target === `PATCH /blocks/${created[0].id}/children`), targets.join('\n'))
  const marker = JSON.parse(fs.readFileSync(path.join(root, 'precreated', 'ep74.json'), 'utf8'))
  assert.equal(marker.page_id, created[0].id)
})

test('JP-68 重跑多次只一頁：第二、三次找到預建頁沿用，不再建', async (t) => {
  const root = tmp(t)
  const batchDir = makeBatch(root)
  const notion = fakeNotion({ pages: [] })
  const statuses = []
  for (const name of ['run1', 'run2', 'run3']) statuses.push((await run(batchDir, notion, { outDir: path.join(root, name) })).status)
  assert.deepEqual(statuses, ['WRITTEN', 'ALREADY_DONE', 'ALREADY_DONE'])
  assert.equal(creates(notion).length, 1)
  assert.equal(episodePages(notion).length, 1)
})

test('JP-68 查詢慢半拍看不到剛建的頁：靠本機預建紀錄沿用，不建第二頁；預建頁被丟進垃圾桶就停、不重建', async (t) => {
  const root = tmp(t)
  const batchDir = makeBatch(root)
  const first = fakeNotion({ pages: [] })
  await run(batchDir, first, { outDir: path.join(root, 'run1') })
  const createdId = episodePages(first)[0].id
  const lagging = fakeNotion({ pages: first.pages, hideFromQuery: new Set([createdId]) })
  const again = await run(batchDir, lagging, { outDir: path.join(root, 'run2') })
  assert.equal(again.status, 'ALREADY_DONE', JSON.stringify(again))
  assert.equal(again.page_id, createdId)
  assert.equal(creates(lagging).length, 0)
  first.pages.find((page) => page.id === createdId).trashed = true
  const trashed = fakeNotion({ pages: first.pages })
  const stopped = await run(batchDir, trashed, { outDir: path.join(root, 'run3') })
  assert.equal(stopped.ok, false)
  assert.equal(stopped.error_code, 'PRECREATED_PAGE_GONE')
  assert.equal(trashed.mutations().length, 0)
})

test('JP-68 一頁沿用、兩頁就停：同集兩頁不建不寫', async (t) => {
  const root = tmp(t)
  const batchDir = makeBatch(root)
  const one = fakeNotion()
  const used = await run(batchDir, one, { outDir: path.join(root, 'run1') })
  assert.equal(used.page.status, 'EXISTING')
  assert.equal(used.page.title_match, 'exact')
  assert.equal(creates(one).length, 0)
  const two = fakeNotion({ pages: [{ id: PAGE_ID, title: 'EP.74｜甲', blocks: appContent() },
    { id: '41b41c31-5276-81cd-92db-fd71088b8d2e', title: 'EP.74｜乙', blocks: appContent() }] })
  const stopped = await run(batchDir, two, { outDir: path.join(root, 'run2') })
  assert.equal(stopped.ok, false)
  assert.equal(stopped.error_code, 'WEDNESDAY_PAGE_AMBIGUOUS')
  assert.equal(stopped.page.status, 'RESOLVE_FAILED')
  assert.equal(two.mutations().length, 0)
})

test('JP-68 近似標題當作已有：半形直線、空白、小寫、全形、補零、括號都不建新頁；EP.741／EP.7 不算', async (t) => {
  const root = tmp(t)
  const batchDir = makeBatch(root)
  for (const title of ['EP.74|半形直線', 'EP 74 空白', 'ep74｜小寫', 'ＥＰ．７４｜全形', 'EP.074｜補零', '【EP.74】括號', 'EP#74 井號', 'EP：74｜冒號']) {
    const notion = fakeNotion({ pages: [{ id: PAGE_ID, title, blocks: appContent() }] })
    const result = await run(batchDir, notion, { outDir: path.join(root, `near-${crypto.randomUUID()}`) })
    assert.equal(result.ok, true, `${title}：${JSON.stringify(result)}`)
    assert.equal(result.page.status, 'EXISTING', title)
    assert.equal(result.page.title_match, 'near', title)
    assert.equal(creates(notion).length, 0, title)
  }
  const mixed = fakeNotion({ pages: [{ id: PAGE_ID, title: 'EP.74｜正式', blocks: appContent() },
    { id: '41b41c31-5276-81cd-92db-fd71088b8d2e', title: 'EP74 草稿', blocks: appContent() }] })
  const ambiguous = await run(batchDir, mixed, { outDir: path.join(root, 'mixed') })
  assert.equal(ambiguous.error_code, 'WEDNESDAY_PAGE_AMBIGUOUS', '精確＋近似合計兩頁也要停')
  assert.equal(mixed.mutations().length, 0)
  const unrelated = fakeNotion({ pages: [{ id: PAGE_ID, title: 'EP.73｜上週', blocks: [] },
    { id: '41b41c31-5276-81cd-92db-fd71088b8d2e', title: 'EP.7｜很早的一集', blocks: [] }, { id: EP73, title: '談 EP74 的想法', blocks: [] }] })
  const created = await run(batchDir, unrelated, { outDir: path.join(root, 'unrelated') })
  assert.equal(created.page.status, 'CREATED', JSON.stringify(created))
  assert.equal(classifyTitle('EP.74｜x', 'ep74'), 'exact')
  assert.equal(classifyTitle('EP.74|x', 'ep74'), 'near')
  for (const title of ['EP.741｜別集', 'EP.7｜', 'EP.73｜', '談 EP74', 'EPISODE 74', '']) assert.equal(classifyTitle(title, 'ep74'), null, title)
  const later = fakeNotion({ pages: [{ id: PAGE_ID, title: 'EP.741｜別集', blocks: [] }] })
  const guarded = await run(batchDir, later, { outDir: path.join(root, 'later'), precreatedDir: path.join(root, 'precreated-later') })
  assert.equal(guarded.error_code, 'TUESDAY_EPISODE_CONFLICT', 'EP.741 不算本集；但它比 EP.74 新，所以也不建')
  assert.equal(later.mutations().length, 0)
})

test('JP-68 建頁成功但寫段失敗：留錯誤行；重跑找到這頁不重建、接著補寫', async (t) => {
  const root = tmp(t)
  const batchDir = makeBatch(root)
  let broken = true
  const notion = fakeNotion({ pages: [], fail: (method, endpoint, body) => broken && method === 'PATCH' &&
    body.children.length > 1 ? 'PATCH /blocks/x/children -> HTTP 502: bad gateway' : null })
  const first = await run(batchDir, notion, { outDir: path.join(root, 'run1') })
  assert.equal(first.ok, false)
  assert.equal(first.page.status, 'CREATED')
  assert.equal(first.error_line.status, 'WRITTEN')
  assert.match(first.error_original, /HTTP 502: bad gateway/u)
  broken = false
  const second = await run(batchDir, notion, { outDir: path.join(root, 'run2') })
  assert.equal(second.status, 'WRITTEN', JSON.stringify(second))
  assert.equal(second.page.status, 'EXISTING')
  assert.equal(creates(notion).length, 1)
  assert.equal(episodePages(notion).length, 1)
  assert.equal(texts(episodePages(notion)[0].blocks)[0].startsWith(ERROR_LINE_PREFIX), true)
})

test('JP-68 建頁 API 回錯：錯誤原文進結果（頁不存在，不寫錯誤行），不做其他寫入；之後重跑會建', async (t) => {
  const root = tmp(t)
  const batchDir = makeBatch(root)
  let denied = true
  const original = 'POST /pages -> HTTP 403: restricted_resource: Insufficient permissions for this endpoint.'
  const notion = fakeNotion({ pages: [], fail: (method, endpoint) => denied && method === 'POST' && endpoint === '/pages' ? original : null })
  const result = await run(batchDir, notion, { outDir: path.join(root, 'run1') })
  assert.equal(result.ok, false)
  assert.equal(result.error_code, 'WEDNESDAY_PAGE_CREATE_FAILED')
  assert.equal(result.reason, '週三節目頁建立失敗')
  assert.equal(result.error_original, original)
  assert.equal(result.page.status, 'CREATE_FAILED')
  assert.equal(result.page.error_original, original)
  assert.equal(result.error_line.status, 'SKIPPED_NO_PAGE')
  assert.equal(notion.mutations().length, 1, '只有那一次失敗的建頁')
  assert.equal(fs.existsSync(path.join(root, 'precreated', 'ep74.json')), false)
  denied = false
  const retry = await run(batchDir, notion, { outDir: path.join(root, 'run2') })
  assert.equal(retry.status, 'WRITTEN')
  assert.equal(episodePages(notion).length, 1)
})

test('JP-68 Codex 重現：建頁回應遺失＋查詢看不到新頁，重跑不再送建頁；頁看得到後沿用補寫', async (t) => {
  const root = tmp(t)
  const batchDir = makeBatch(root)
  const lost = fakeNotion({ pages: [], dropCreateResponse: true, hideCreated: true })
  const first = await run(batchDir, lost, { outDir: path.join(root, 'run1') })
  assert.equal(first.error_code, 'WEDNESDAY_PAGE_CREATE_FAILED')
  assert.equal(first.page.unknown_write, true)
  assert.equal(JSON.parse(fs.readFileSync(path.join(root, 'precreated', 'ep74.json'), 'utf8')).state, 'pending')
  const stillHidden = fakeNotion({ pages: lost.pages, hideFromQuery: new Set(lost.pages.map((page) => page.id)) })
  const second = await run(batchDir, stillHidden, { outDir: path.join(root, 'run2') })
  assert.equal(second.error_code, 'PRECREATED_CREATE_UNRESOLVED')
  assert.equal(second.error_line.status, 'SKIPPED_NO_PAGE')
  assert.equal(creates(stillHidden).length, 0, '結果不確定時不再送建頁')
  assert.equal(stillHidden.mutations().length, 0)
  const visible = fakeNotion({ pages: lost.pages })
  const third = await run(batchDir, visible, { outDir: path.join(root, 'run3') })
  assert.equal(third.status, 'WRITTEN', JSON.stringify(third))
  assert.equal(creates(visible).length, 0)
  assert.equal(episodePages(visible).length, 1, '全程只有一頁')
})

test('JP-68 兩輪重疊：另一輪的建頁中紀錄還在、查不到頁時不建、不寫', async (t) => {
  const root = tmp(t)
  const batchDir = makeBatch(root)
  fs.mkdirSync(path.join(root, 'precreated'))
  fs.writeFileSync(path.join(root, 'precreated', 'ep74.json'), JSON.stringify({ schema: 'tuesday-precreated-page/v1', episode: 'ep74',
    state: 'pending', started_at: '2026-11-24T09:30:00.000Z' }))
  const notion = fakeNotion({ pages: [] })
  const result = await run(batchDir, notion, { outDir: path.join(root, 'run') })
  assert.equal(result.error_code, 'PRECREATED_CREATE_UNRESOLVED')
  assert.match(result.error_original, /ep74\.json/u)
  assert.equal(notion.mutations().length, 0)
})

test('JP-68 頁建好但本機紀錄寫不進去：記成建頁階段失敗並帶頁 id；重跑查到這頁沿用，不建第二頁', async (t) => {
  if (process.getuid?.() === 0) return t.skip('root 不受目錄權限限制')
  const root = tmp(t)
  const batchDir = makeBatch(root)
  const dir = path.join(root, 'precreated')
  const notion = fakeNotion({ pages: [], onCreate: () => fs.chmodSync(dir, 0o500) })
  t.after(() => { if (fs.existsSync(dir)) fs.chmodSync(dir, 0o700) })
  const first = await run(batchDir, notion, { outDir: path.join(root, 'run1') })
  fs.chmodSync(dir, 0o700)
  assert.equal(first.error_code, 'PRECREATED_RECORD_FAILED')
  assert.equal(first.page.status, 'CREATE_FAILED')
  assert.equal(first.page.page_id, episodePages(notion)[0].id)
  const second = await run(batchDir, notion, { outDir: path.join(root, 'run2') })
  assert.equal(second.status, 'WRITTEN', JSON.stringify(second))
  assert.equal(creates(notion).length, 1)
})

test('JP-68 建頁讀回不符（parent 不是該資料庫）：不寫段；重跑靠預建紀錄停下，不建第二頁', async (t) => {
  const root = tmp(t)
  const batchDir = makeBatch(root)
  const notion = fakeNotion({ pages: [], onCreate: (page) => { page.parent = '99999999-5276-80b9-aacb-dec0a438b0a8' } })
  const result = await run(batchDir, notion, { outDir: path.join(root, 'run1') })
  assert.equal(result.ok, false)
  assert.equal(result.error_code, 'WEDNESDAY_PAGE_CREATE_READBACK_MISMATCH')
  assert.equal(notion.calls.filter((call) => call.method === 'PATCH').length, 0)
  const again = await run(batchDir, notion, { outDir: path.join(root, 'run2') })
  assert.equal(again.error_code, 'PRECREATED_PAGE_MISMATCH')
  assert.equal(creates(notion).length, 1)
})

test('JP-68 集數判定不出或互相矛盾：不建頁', async (t) => {
  const root = tmp(t)
  const bad = makeBatch(path.join(root, 'bad'))
  const receiptFile = path.join(bad, 'tuesday-scorecard-ready.json')
  fs.writeFileSync(receiptFile, JSON.stringify({ ...JSON.parse(fs.readFileSync(receiptFile, 'utf8')), episode: 'EP74' }))
  const n1 = fakeNotion({ pages: [] })
  assert.equal((await run(bad, n1, { outDir: path.join(root, 'r1') })).error_code, 'TUESDAY_RECEIPT_EPISODE_INVALID')
  assert.equal(n1.calls.length, 0)

  const conflict = makeBatch(path.join(root, 'conflict'), { dataEpisode: 'EP73' })
  const n2 = fakeNotion({ pages: [] })
  const r2 = await run(conflict, n2, { outDir: path.join(root, 'r2') })
  assert.equal(r2.error_code, 'TUESDAY_EPISODE_CONFLICT')
  assert.equal(n2.calls.length, 0, '收據與資料集數不同：不連 Notion')

  const noData = makeBatch(path.join(root, 'nodata'), { omit: ['data.json'] })
  const n3 = fakeNotion({ pages: [] })
  const r3 = await run(noData, n3, { outDir: path.join(root, 'r3') })
  assert.equal(r3.error_code, 'TUESDAY_EPISODE_UNCONFIRMED')
  assert.equal(r3.page.status, 'RESOLVE_FAILED')
  assert.equal(n3.mutations().length, 0)
  const n3b = fakeNotion()
  assert.equal((await run(noData, n3b, { outDir: path.join(root, 'r3b') })).status, 'WRITTEN', '頁已存在時照 JP-65 寫入並列缺件')

  const newer = makeBatch(path.join(root, 'newer'))
  const n4 = fakeNotion({ pages: [{ id: EP73, title: 'EP.76｜比收據還新的一集', blocks: [] }] })
  const r4 = await run(newer, n4, { outDir: path.join(root, 'r4') })
  assert.equal(r4.error_code, 'TUESDAY_EPISODE_CONFLICT')
  assert.match(r4.error_original, /EP\.76/u)
  assert.equal(n4.mutations().length, 0)
})

test('JP-68 資料庫查詢分頁：第二頁以後的同集頁也看得到', async (t) => {
  const root = tmp(t)
  const batchDir = makeBatch(root)
  const filler = Array.from({ length: 5 }, (_, index) => ({ id: `41b41c31-5276-81cd-92db-00000000000${index}`, title: `EP.${60 + index}｜舊集`, blocks: [] }))
  const notion = fakeNotion({ pages: [...filler, { id: PAGE_ID, title: 'EP74 草稿', blocks: appContent() }], queryPageSize: 2 })
  const result = await run(batchDir, notion, { outDir: path.join(root, 'run') })
  assert.equal(result.page.status, 'EXISTING', JSON.stringify(result))
  assert.equal(creates(notion).length, 0)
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
  const empty = fakeNotion({ pages: [] })
  const planned = await run(makeBatch(path.join(root, 'empty')), empty, { dryRun: true })
  assert.equal(planned.plan, 'create_page_then_append')
  assert.equal(empty.mutations().length, 0)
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

test('JP-68 HTTP 邊界只多放行「在這個資料庫建這一頁」：改標題、改屬性、刪頁、建到別處、多帶內容都擋', async () => {
  const seen = []
  const create = precreateBody('名稱', 'ep74')
  const guarded = guardedRequest(async (...args) => { seen.push(args); return {} }, null, new Set(), create)
  const h = { Authorization: 'Bearer x' }
  await guarded(h, 'GET', `/databases/${POSTRECORD_DATABASE}`)
  await guarded(h, 'POST', `/databases/${POSTRECORD_DATABASE}/query`, { page_size: 100 })
  await guarded(h, 'POST', '/pages', structuredClone(create))
  const forbidden = [
    ['POST', '/pages', { ...structuredClone(create), children: [{ type: 'paragraph' }] }],
    ['POST', '/pages', { ...structuredClone(create), icon: { emoji: '📝' } }],
    ['POST', '/pages', { parent: { database_id: '99999999-5276-80b9-aacb-dec0a438b0a8' }, properties: create.properties }],
    ['POST', '/pages', { parent: create.parent, properties: { 名稱: { title: [{ type: 'text', text: { content: 'EP.75｜（週二程式預建，待寫稿）' } }] } } }],
    ['POST', '/pages', { parent: create.parent, properties: { ...create.properties, 狀態: { select: { name: '待寫' } } } }],
    ['PATCH', `/pages/${PAGE_ID}`, { properties: create.properties }],
    ['PATCH', `/pages/${PAGE_ID}`, { archived: true }],
    ['DELETE', `/blocks/${PAGE_ID}`, undefined],
    ['POST', '/databases/99999999-5276-80b9-aacb-dec0a438b0a8/query', {}],
    ['PATCH', `/blocks/${PAGE_ID}/children`, { children: [] }],
  ]
  for (const [method, endpoint, body] of forbidden) {
    await assert.rejects(guarded(h, method, endpoint, body), /TUESDAY_NOTION_WRITE_FORBIDDEN/u, `${method} ${endpoint}`)
  }
  assert.equal(seen.length, 3)
  const noCreate = guardedRequest(async () => ({}), PAGE_ID)
  await assert.rejects(noCreate(h, 'POST', '/pages', structuredClone(create)), /TUESDAY_NOTION_WRITE_FORBIDDEN/u, '寫段階段不准建頁')
  assert.deepEqual(create, { parent: { database_id: POSTRECORD_DATABASE },
    properties: { 名稱: { title: [{ type: 'text', text: { content: PRECREATED_TITLE } }] } } })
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

test('平常週批次：result 不多出 data_end 欄位', async (t) => {
  const root = tmp(t)
  const batchDir = makeBatch(root)
  const notion = fakeNotion({ pages: [{ id: PAGE_ID, title: 'EP.74｜測試平常週', blocks: appContent() }] })
  const result = await run(batchDir, notion, { outDir: path.join(root, 'run-normal') })
  assert.equal(result.ok, true, JSON.stringify(result))
  assert.equal(Object.hasOwn(result, 'data_end'), false)
})

test('CLI 重用已有 result.json 的 --out-dir：動 Notion 之前就擋下', (t) => {
  const root = tmp(t)
  const out = path.join(root, 'run')
  fs.mkdirSync(out)
  fs.writeFileSync(path.join(out, 'result.json'), '{}\n')
  const child = spawnSync(process.execPath, [new URL('./sync-tuesday-scorecard-notion.mjs', import.meta.url).pathname,
    '--batch-dir', makeBatch(root), '--config', '/nonexistent/config.toml', '--out-dir', out,
    '--precreated-dir', path.join(root, 'precreated')], { encoding: 'utf8', env: { PATH: process.env.PATH } })
  assert.equal(child.status, 1)
  assert.match(child.stderr, /TUESDAY_NOTION_OUT_DIR_REUSED/u)
  assert.equal(fs.readFileSync(path.join(out, 'result.json'), 'utf8'), '{}\n')
})

test('休市週二批次：目錄比對 nominal_tuesday（2027-02-02），檔名與段落期末用 window.end（2027-02-01）', async (t) => {
  const root = tmp(t)
  const batchDir = makeBatch(root, { date: '2027-02-02', nominalTuesday: '2027-02-02', end: '2027-02-01', episode: 'ep93' })
  const batch = readBatch(batchDir)
  assert.deepEqual(batch.missing, [])
  assert.equal(batch.dataEnd, '2027-02-01')
  const section = buildSection(batch)
  const startText = section.blocks[0].paragraph.rich_text.map((r) => r.text.content).join('')
  assert.match(startText, /EP93 資料期末 2027-02-01/)
  const notion = fakeNotion({ pages: [{ id: PAGE_ID, title: 'EP.93｜測試週二休市', blocks: appContent() }] })
  const result = await run(batchDir, notion, { outDir: path.join(root, 'run-closed') })
  assert.equal(result.ok, true, JSON.stringify(result))
  assert.equal(result.status, 'WRITTEN')
  assert.equal(result.data_end, '2027-02-01')
})

test('NO_TRADING_WEEK 批次：不呼叫 Notion API、不建頁也不寫頁', async (t) => {
  const root = tmp(t)
  const batchDir = makeBatch(root, { date: '2027-02-09', nominalTuesday: '2027-02-09', end: '2027-02-01', episode: 'ep95', status: 'NO_TRADING_WEEK' })
  const notion = fakeNotion({ pages: [] })
  const result = await run(batchDir, notion, { outDir: path.join(root, 'run-no-trade') })
  assert.equal(result.ok, true)
  assert.equal(result.status, 'NO_TRADING_WEEK')
  assert.equal(result.notion_writes, 0)
  assert.equal(notion.calls.length, 0)
})
