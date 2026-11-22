import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import { recordingProjection, readbackDigest } from './lib/notion-recording-delivery.mjs'
import { runStagedRecordingSync, resyncSubject } from './lib/staged-recording-sync.mjs'
const sha = x => crypto.createHash('sha256').update(x).digest('hex')
const encode = x => JSON.stringify(x, null, 2) + '\n'
function fixture(t, count = 3, changedTitle = false, oldHeading = false) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'notion-resync-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const write = (name, value) => { const file = path.join(root, name); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, typeof value === 'string' ? value : encode(value)); return file }
  const read = name => JSON.parse(fs.readFileSync(path.join(root, name), 'utf8'))
  write('episode-registry.json', { active_episode: 'ep64', episodes: { ep64: { status: 'in_production', slot_type: 'fri' } } })
  const title = '## 推薦標題\nEP.64｜測試\n## 節目描述\n摘要'
  const oldScript = oldHeading ? '## 舊稿。' : '舊稿。'
  const old = recordingProjection(oldScript, title)
  const freshScript = Array.from({ length: count }, (_, i) => `新稿第${i}段。`).join('\n')
  const newTitle = changedTitle ? title.replace('EP.64｜測試', 'EP.64｜新版標題') : title
  const fresh = recordingProjection(freshScript, newTitle)
  write('ep64/cowork/staged/broadcast-script.md', freshScript)
  write('ep64/cowork/staged/title-and-description.md', newTitle)
  write('old-script.md', oldScript); write('old-title.md', title)
  let blocks = old.blocks.map((b, i) => ({ id: `b${i}`, type: b.type, has_children: false, [b.type]: b.text === null ? {} : { rich_text: [{ type: 'text', text: { content: b.text, link: null } }], ...(b.type === 'paragraph' ? { icon: null, color: 'default' } : {}) } }))
  const page = { id: 'page1', parent: { database_id: 'db1' }, properties: { Name: { type: 'title', title: [{ type: 'text', text: { content: old.title } }] }, Status: { type: 'status', status: { name: '草稿' } } } }
  const receipt = { episode: 'ep64', status: 'DELIVERED', page_id: 'page1', parent_id: 'db1', page_url: 'https://notion.so/page1', projection_sha256: old.sha256, layout_version: 2, paragraphs: old.paragraphs, managed_ids: blocks.map(b => b.id), readback_sha256: readbackDigest(blocks), readback_at: '2026-10-16T00:00:00Z' }
  const receiptName = 'ep64/cowork/staged-notion-sync.json'
  write(receiptName, receipt)
  const ref = (name, content) => { write(name, content); return { path: name, sha256: sha(fs.readFileSync(path.join(root, name))) } }
  const request = { schema_version: 'notion-recording-resync/v1', episode: 'ep64', page_id: 'page1', expected_receipt_sha256: sha(encode(receipt)), expected_projection_sha256: old.sha256,
    old_sources: { script: { path: 'old-script.md', sha256: sha(oldScript) }, title: { path: 'old-title.md', sha256: sha(title) } },
    new_sources: { script_sha256: sha(freshScript), title_sha256: sha(newTitle), projection_sha256: fresh.sha256 } }
  const subject = resyncSubject(request)
  request.review = ref('review.json', { schema_version: 'notion-recording-resync-review/v1', episode: 'ep64', subject_sha256: subject, verdict: 'ACCEPT', reviewer: 'codex', reviewed_at: '2026-10-16T00:00:00Z', reason: '已核對新版全文', evidence: ref('review-original.md', '新版全文審閱，ACCEPT。') })
  request.authorization = ref('authorization.json', { schema_version: 'notion-recording-resync-authorization/v1', episode: 'ep64', subject_sha256: subject, authorized_by: 'owner', explicit_authorization: true, authorized_at: '2026-10-16T00:00:00Z', instruction: '本人明確授權重同步本集既有草稿頁', evidence: ref('owner-original.md', '本人：請重同步這版到原草稿頁。') })
  const requestPath = write('request.json', request)
  const state = { writes: 0, opens: 0, lost: null, before: null, nextId: 100, fetches: 0 }
  const client = { close() {}, async call(name, a) {
    if (name === 'API_retrieve_a_page') return structuredClone(page)
    if (name === 'API_get_block_children') {
      state.fetches++
      const start = Number(a.start_cursor ?? 0), results = blocks.slice(start, start + 2)
      return { results: structuredClone(results), has_more: start + 2 < blocks.length, next_cursor: start + 2 < blocks.length ? String(start + 2) : null }
    }
    state.before?.(name, a)
    state.writes++
    if (name === 'API_delete_a_block') blocks = blocks.filter(b => b.id !== a.block_id)
    else if (name === 'API_patch_block_children') blocks.push(...a.children.map(b => ({ ...b, ...(b.type === 'paragraph' ? { paragraph: { ...b.paragraph, icon: null, color: 'default' } } : {}), id: `new${state.nextId++}`, has_children: false })))
    else if (name === 'API_patch_page') {
      for (const [k, v] of Object.entries(a.properties)) page.properties[k] = { ...page.properties[k], ...v, title: v.title.map(r => ({ ...r, type: 'text', plain_text: r.text.content, href: null, annotations: { bold: false, italic: false, strikethrough: false, underline: false, code: false, color: 'default' } })) }
    }
    else assert.fail(`unexpected write ${name}`)
    if (state.lost === name) { state.lost = null; throw Error('response lost') }
    return {}
  } }
  const run = (resync = true) => runStagedRecordingSync({ podcastDir: root, episode: 'ep64', resyncRequestPath: resync ? requestPath : null, openClient: async () => { state.opens++; return client } })
  return { root, write, read, request, requestPath, run, state, page, receipt, receiptName, fresh, blocks: () => blocks }
}
test('controlled resync preserves old receipt/blocks/source history, reads all pages, and retries without writes', async t => {
  const f = fixture(t, 105)
  const result = await f.run()
  assert.equal(result.status, 'DELIVERED'); assert.equal(result.projection_sha256, f.fresh.sha256)
  assert.equal(readbackDigest(f.blocks()), result.readback_sha256)
  assert.deepEqual(result.paragraphs, f.fresh.paragraphs)
  const history = f.read(result.resync_history + '/snapshot.json')
  assert.deepEqual(JSON.parse(history.receipt_raw), f.receipt)
  assert.equal(history.blocks.length, f.receipt.managed_ids.length)
  assert.equal(history.old_sources.script, '舊稿。')
  const writes = f.state.writes
  await f.run(); assert.equal(f.state.writes, writes)
})
test('changed source default path still blocks before opening Notion', async t => {
  const f = fixture(t)
  await assert.rejects(f.run(false), /SOURCE_CHANGED_REVIEW_REQUIRED/)
  assert.equal(f.state.opens, 0)
})
test('lost delete and append responses resume without duplicate blocks', async t => {
  for (const operation of ['API_delete_a_block', 'API_patch_block_children']) {
    const f = fixture(t, 85); f.state.lost = operation
    await assert.rejects(f.run(), /response lost/)
    assert.deepEqual(f.read(f.receiptName), f.receipt, '舊 receipt 保留到最終讀回完成')
    const result = await f.run()
    assert.equal(result.status, 'DELIVERED'); assert.deepEqual(result.paragraphs, f.fresh.paragraphs)
    assert.equal(new Set(result.managed_ids).size, result.managed_ids.length)
  }
})
test('old receipt/source, new source, current review and explicit owner authorization must all match', async t => {
  for (const change of [
    f => { f.request.expected_receipt_sha256 = 'a'.repeat(64) },
    f => { f.write('old-script.md', '別版') },
    f => { f.write('ep64/cowork/staged/broadcast-script.md', '漂移') },
    f => { f.write('review.json', { verdict: 'ACCEPT' }) },
    f => { delete f.request.authorization },
    f => { f.write('owner-original.md', '被改動') },
  ]) {
    const f = fixture(t); change(f); f.write('request.json', f.request)
    await assert.rejects(f.run()); assert.equal(f.state.writes, 0); assert.equal(f.state.opens, 0)
  }
})
test('recorded/published markers and existing production/session guards stop before client opens', async t => {
  for (const marker of ['ep64/recording-binding.json', 'ep64/cowork/recording-completed.json', 'data/.production-tick.lock', 'ep64/cowork/.session-lock/owner', 'published']) {
    const f = fixture(t)
    if (marker === 'published') f.write('episode-registry.json', { episodes: { ep64: { status: 'published' } } })
    else f.write(marker, 'preserve')
    await assert.rejects(f.run()); assert.equal(f.state.opens, 0); assert.equal(f.state.writes, 0)
    if (marker !== 'published') assert.equal(fs.readFileSync(path.join(f.root, marker), 'utf8'), 'preserve')
  }
})
test('external edits, unknown blocks, formatting, wrong parent and non-draft status fail closed', async t => {
  for (const change of [
    f => { f.blocks()[0].paragraph.rich_text[0].text.content = '本人手改' },
    f => { f.blocks().push({ id: 'unknown', type: 'image', image: {} }) },
    f => { f.blocks()[0].paragraph.rich_text[0].annotations = { bold: true } },
    f => { f.blocks()[0].paragraph.color = 'red' },
    f => { f.page.parent.database_id = 'wrong' },
    f => { f.page.properties.Status.status.name = '已錄' },
    f => { delete f.page.properties.Status },
  ]) {
    const f = fixture(t); change(f)
    await assert.rejects(f.run()); assert.equal(f.state.writes, 0)
    assert.deepEqual(f.read(f.receiptName), f.receipt)
  }
})
test('partial transaction drift is preserved and cannot be accepted as a new baseline', async t => {
  const f = fixture(t); f.state.lost = 'API_delete_a_block'
  await assert.rejects(f.run(), /response lost/)
  f.blocks()[0].divider = { color: 'red' }
  f.blocks()[0].has_children = true
  const writes = f.state.writes
  await assert.rejects(f.run()); assert.equal(f.state.writes, writes)
})

test('title update reconciles actual Notion rich text defaults and a lost response', async t => {
  const f = fixture(t, 3, true); f.state.lost = 'API_patch_page'
  await assert.rejects(f.run(), /response lost/)
  const writes = f.state.writes
  const result = await f.run()
  assert.equal(result.status, 'DELIVERED')
  assert.equal(f.page.properties.Name.title[0].plain_text, f.fresh.title)
  assert.equal(f.state.writes, writes)
})
test('normal heading is_toggleable=false is supported, toggle headings are rejected', async t => {
  const good = fixture(t, 3, false, true)
  good.blocks().find(b => b.type === 'heading_2').heading_2.is_toggleable = false
  assert.equal((await good.run()).status, 'DELIVERED')
  const f = fixture(t)
  f.blocks()[0].type = 'heading_2'
  f.blocks()[0].heading_2 = { ...f.blocks()[0].paragraph, is_toggleable: true }
  delete f.blocks()[0].paragraph
  await assert.rejects(f.run()); assert.equal(f.state.writes, 0)
})

test('crash after final readback before receipt rename resumes using the old receipt', async t => {
  const f = fixture(t)
  const rename = fs.renameSync
  let injected = false
  fs.renameSync = (from, to) => {
    if (!injected && to === path.join(f.root, f.receiptName)) { injected = true; throw Error('receipt commit crash') }
    return rename(from, to)
  }
  try { await assert.rejects(f.run(), /receipt commit crash/) } finally { fs.renameSync = rename }
  assert.deepEqual(f.read(f.receiptName), f.receipt)
  const writes = f.state.writes
  assert.equal((await f.run()).status, 'DELIVERED')
  assert.equal(f.state.writes, writes)
})
test('drift between durable intent and write aborts before remote mutation', async t => {
  const f = fixture(t)
  const rename = fs.renameSync
  let injected = false
  fs.renameSync = (from, to) => {
    const result = rename(from, to)
    if (!injected && to.endsWith('/transaction.json') && f.read(path.relative(f.root, to)).pending) {
      injected = true; f.blocks()[0].paragraph.rich_text[0].text.content = '本人改了'
    }
    return result
  }
  try { await assert.rejects(f.run(), /DRIFT/) } finally { fs.renameSync = rename }
  assert.equal(f.state.writes, 0)
})

test('F1 snapshot interrupted mid-write never exposes a truncated immutable snapshot', async t => {
  const f = fixture(t), open = fs.openSync, write = fs.writeFileSync, fds = new Map()
  let injected = false
  fs.openSync = (file, ...args) => { const fd = open(file, ...args); fds.set(fd, String(file)); return fd }
  fs.writeFileSync = (target, data, ...args) => {
    if (!injected && typeof target === 'number' && /\/snapshot\.json(?:\.|$)/u.test(fds.get(target) ?? '')) {
      injected = true; write(target, String(data).slice(0, 50)); throw Error('snapshot write crash')
    }
    return write(target, data, ...args)
  }
  try { await assert.rejects(f.run(), /snapshot write crash/) } finally { fs.openSync = open; fs.writeFileSync = write }
  assert.equal(f.state.writes, 0)
  assert.equal((await f.run()).status, 'DELIVERED')
})
test('F4 completed retry interrupted before receipt commit keeps the original DELIVERED receipt stable', async t => {
  const f = fixture(t), first = await f.run(), rename = fs.renameSync
  let injected = false
  fs.renameSync = (from, to) => {
    if (!injected && to === path.join(f.root, f.receiptName)) { injected = true; throw Error('retry receipt crash') }
    return rename(from, to)
  }
  try { await assert.rejects(f.run(), /retry receipt crash/) } finally { fs.renameSync = rename }
  const result = await f.run()
  assert.deepEqual(result, first)
})
test('F3 computed page properties may change after our writes; ordinary owner properties still protect the page', async t => {
  const f = fixture(t)
  f.page.properties['Last edited'] = { type: 'last_edited_time', last_edited_time: '2026-10-16T00:00:00Z' }
  f.page.properties['計算'] = { type: 'formula', formula: { type: 'number', number: 0 } }
  f.page.properties['分類'] = { type: 'select', select: { name: '週五' } }
  f.state.before = () => {
    f.page.properties['Last edited'].last_edited_time = '2026-10-16T00:01:00Z'
    f.page.properties['計算'].formula.number++
  }
  assert.equal((await f.run()).status, 'DELIVERED')
})
test('F7 snapshot-before-journal crash recovers despite changing transport metadata', async t => {
  const f = fixture(t), rename = fs.renameSync
  let injected = false, request = 0
  Object.defineProperty(f.page, 'request_id', { enumerable: true, get: () => `req-${request++}` })
  fs.renameSync = (from, to) => {
    if (!injected && to.endsWith('/transaction.json')) { injected = true; throw Error('before journal crash') }
    return rename(from, to)
  }
  try { await assert.rejects(f.run(), /before journal crash/) } finally { fs.renameSync = rename }
  assert.equal((await f.run()).status, 'DELIVERED')
})
function rebind(f) {
  const subject = resyncSubject(f.request)
  for (const kind of ['review', 'authorization']) {
    const value = f.read(f.request[kind].path); value.subject_sha256 = subject
    f.write(f.request[kind].path, value)
    f.request[kind].sha256 = sha(encode(value))
  }
  f.write('request.json', f.request)
}
test('F5 exact-byte source revision with identical public projection preserves all block IDs and performs zero writes', async t => {
  const f = fixture(t)
  const script = '舊稿。\n<!-- 內部註解改版 -->'
  f.write('ep64/cowork/staged/broadcast-script.md', script)
  f.request.new_sources.script_sha256 = sha(script)
  f.request.new_sources.projection_sha256 = f.receipt.projection_sha256
  rebind(f)
  const result = await f.run()
  assert.equal(f.state.writes, 0)
  assert.deepEqual(result.managed_ids, f.receipt.managed_ids)
  assert.equal(result.source_version.script_sha256, sha(script))
})
test('F6 request path through a root symlink alias is canonicalized safely', async t => {
  const f = fixture(t), alias = f.root + '-alias'
  fs.symlinkSync(f.root, alias); t.after(() => fs.unlinkSync(alias))
  const result = await runStagedRecordingSync({ podcastDir: f.root, episode: 'ep64', resyncRequestPath: path.join(alias, 'request.json'), openClient: async () => {
    throw Error('CLIENT_CAN_OPEN_AFTER_VALIDATION')
  } }).then(() => null, error => error)
  assert.match(result.message, /CLIENT_CAN_OPEN_AFTER_VALIDATION/)
})
test('review/owner credentials with refreshed file hashes still require ACCEPT, exact subject and explicit owner approval', async t => {
  for (const [kind, field, value] of [['review', 'verdict', 'REJECT'], ['review', 'subject_sha256', 'a'.repeat(64)], ['authorization', 'explicit_authorization', false]]) {
    const f = fixture(t), record = f.read(f.request[kind].path)
    record[field] = value; f.write(f.request[kind].path, record)
    f.request[kind].sha256 = sha(encode(record)); f.write('request.json', f.request)
    await assert.rejects(f.run(), /CREDENTIAL/)
    assert.equal(f.state.opens, 0)
  }
})

test('R2 N1 real Notion paragraph icon:null is an empty default; non-null icons stay protected', async t => {
  const f = fixture(t)
  for (const b of f.blocks()) if (b.type === 'paragraph') b.paragraph.icon = null
  const before = f.state.before
  f.state.before = (...args) => {
    before?.(...args)
    for (const b of f.blocks()) if (b.type === 'paragraph') b.paragraph.icon = null
  }
  assert.equal((await f.run()).status, 'DELIVERED')
  const edited = fixture(t)
  edited.blocks()[0].paragraph.icon = { type: 'emoji', emoji: '👤' }
  await assert.rejects(edited.run(), /FORMATTING_DRIFT/)
  assert.equal(edited.state.writes, 0)
})
test('R2 N2 actual 製作狀態 select accepts explicit 草稿; null and recorded states never qualify', async t => {
  const f = fixture(t)
  delete f.page.properties.Status
  f.page.properties.製作狀態 = { type: 'select', select: { name: '草稿' } }
  assert.equal((await f.run()).status, 'DELIVERED')
  for (const name of [null, '待錄音', '已錄', '已發布']) {
    const stopped = fixture(t)
    delete stopped.page.properties.Status
    stopped.page.properties.製作狀態 = { type: 'select', select: name === null ? null : { name } }
    await assert.rejects(stopped.run(), /DRAFT_STATUS_REQUIRED/)
    assert.equal(stopped.state.writes, 0)
  }
})
test('R2 N2 typed status has priority, and conflicting lifecycle fields still fail closed', async t => {
  const f = fixture(t)
  f.page.properties.製作狀態 = { type: 'select', select: { name: '草稿' } }
  assert.equal((await f.run()).status, 'DELIVERED')
  const conflict = fixture(t)
  conflict.page.properties.製作狀態 = { type: 'select', select: { name: '已錄' } }
  await assert.rejects(conflict.run(), /DRAFT_STATUS_REQUIRED/)
  assert.equal(conflict.state.writes, 0)
})
