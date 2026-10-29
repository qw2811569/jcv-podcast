import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { syncDriveCandidateNotion } from './lib/drive-candidate-notion.mjs'
import { recordingProjection, readbackDigest } from './lib/notion-recording-delivery.mjs'

const title = '## 推薦標題\nEP.69｜候選稿\n## 節目描述\n本週觀察。'
const text = b => b.type === 'divider' ? null : b[b.type].rich_text.map(r => r.text?.content ?? r.plain_text).join('')
const block = (type, content, id) => ({ object: 'block', id, type, has_children: false,
  [type]: type === 'divider' ? {} : { rich_text: [{ type: 'text', text: { content } }] } })

// External Notion boundary only. Tail fixtures are deliberate offline shapes;
// the historical receipts do not contain a native F14 block snapshot.
function notion() {
  const s = { blocks: [], page: null, saved: null, writes: [], next: 0, lose: null, beforeWrite: null }
  const client = { async call(name, a) {
    if (name === 'API_post_search') return { results: [], has_more: false }
    if (name === 'API_retrieve_a_database') return { properties: { 名稱: { type: 'title' } } }
    if (name === 'API_retrieve_a_page') return structuredClone(s.page)
    if (name === 'API_get_block_children') {
      const start = a.start_cursor ? Number(a.start_cursor) : 0
      const end = Math.min(start + 3, s.blocks.length)
      return { results: structuredClone(s.blocks.slice(start, end)), has_more: end < s.blocks.length,
        next_cursor: end < s.blocks.length ? String(end) : null }
    }
    if (s.beforeWrite) await s.beforeWrite(name, a)
    s.writes.push({ name, args: structuredClone(a) })
    if (s.lose === `before:${name}`) { s.lose = null; throw Error('response lost before apply') }
    if (name === 'API_post_page') {
      s.page = { id: 'page-69', url: 'https://notion.so/page-69', parent: a.parent,
        properties: { 名稱: { type: 'title', title: a.properties.名稱.title.map(r => ({ type: 'text', ...r })) } } }
    } else if (name === 'API_patch_block_children') {
      const at = a.after ? s.blocks.findIndex(b => b.id === a.after) + 1 : s.blocks.length
      assert.ok(!a.after || at > 0)
      s.blocks.splice(at, 0, ...a.children.map(b => ({ ...structuredClone(b), id: `managed-${s.next++}`, has_children: false })))
    } else if (name === 'API_delete_a_block') {
      const i = s.blocks.findIndex(b => b.id === a.block_id); assert.ok(i >= 0); s.blocks.splice(i, 1)
    } else if (name === 'API_patch_page') {
      Object.assign(s.page.properties, Object.fromEntries(Object.entries(a.properties).map(([k, v]) => [k, { type: 'title', ...v }])))
    } else assert.fail(`unexpected external operation ${name}`)
    if (s.lose === name) { s.lose = null; throw Error('response lost after apply') }
    return structuredClone(name === 'API_post_page' ? s.page : { results: [] })
  } }
  const run = (revision = 0, script = '# 開場\n大家好。', titleText = title) => syncDriveCandidateNotion({
    client, episode: 'ep69', revision, script, titleText, prior: s.saved,
    save: async value => { s.saved = structuredClone(value) },
  })
  return { s, client, run }
}

test('author-marked non-spoken reference tail stays out of the reader page', async () => {
  const f = notion()
  const script = '# 開場\n大家好。\n<!-- 以下為來源對照，不念 -->\n## 來源對照（不念）\n僅供查核的原始連結。'
  const raw = Buffer.from(script)
  const receipt = await f.run(0, raw)
  assert.deepEqual(f.s.blocks.map(text), ['本週觀察。', null, '開場', '大家好。'])
  assert.equal(raw.toString(), script, 'source bytes remain exact')
  assert.equal(receipt.revision, 0)
})

test('managed_revision_keeps_tail_and_replay_writes_zero', async () => {
  const f = notion()
  const r0 = await f.run()
  const tail = [block('heading_2', '本人補充', 'owner-tail'),
    { id: 'card-image', type: 'image', has_children: false, image: { type: 'external', external: { url: 'https://example.test/card.png' } } },
    { id: 'card-gallery', type: 'child_page', has_children: true, child_page: { title: '圖卡' } }]
  f.s.blocks.push(...structuredClone(tail))
  const title1 = title.replace('候選稿', '修訂版')
  const script1 = '# 第一段\n新版開場。\n## 第二段\n新版觀察。\n新增段落。'
  const r1 = await f.run(1, script1, title1)
  assert.equal(r1.page_id, r0.page_id)
  assert.equal(r1.revision, 1)
  assert.deepEqual(f.s.blocks.slice(-3), tail, 'opaque tail IDs and full payload bytes stay exact')
  const p1 = recordingProjection(script1, title1)
  assert.deepEqual(f.s.blocks.slice(0, -3).map(b => ({ type: b.type, text: text(b) })), p1.blocks)
  assert.deepEqual(r1.managed_ids, f.s.blocks.slice(0, -3).map(b => b.id))
  assert.equal(r1.readback_sha256, readbackDigest(f.s.blocks.slice(0, -3)))
  const writes = f.s.writes.length
  assert.equal((await f.run(1, script1, title1)).revision, 1)
  assert.equal((await f.run(0)).revision, 1, 'old revision never rolls back')
  assert.equal(f.s.writes.length, writes)
  const short = await f.run(2, '縮短稿。', title1)
  assert.equal(short.page_id, r0.page_id)
  assert.deepEqual(f.s.blocks.slice(0, -3).map(text), ['本週觀察。', null, '縮短稿。'])
  assert.deepEqual(f.s.blocks.slice(-3), tail)
})

test('owner edits and same-revision source changes conflict with zero mutations', async () => {
  const changes = {
    formatting: s => { s.blocks[0].paragraph.rich_text[0].annotations = { bold: true } },
    text: s => { s.blocks[0].paragraph.rich_text[0].text.content = '本人改稿。' },
    type: s => { const b = s.blocks[0]; b.heading_3 = b.paragraph; delete b.paragraph; b.type = 'heading_3' },
    nested: s => { s.blocks[0].has_children = true },
    removed: s => { s.blocks.splice(0, 1) },
    inserted: s => { s.blocks.splice(1, 0, block('paragraph', '本人插入', 'owner-insert')) },
    title: s => { s.page.properties.名稱.title[0].text.content = 'EP.69｜本人標題' },
    archived: s => { s.page.archived = true },
    status: s => { s.page.properties.狀態 = { type: 'status', status: { name: '已錄音' } } },
  }
  for (const [name, change] of Object.entries(changes)) {
    const f = notion(); await f.run(); change(f.s)
    const before = structuredClone(f.s.blocks), writes = f.s.writes.length
    await assert.rejects(f.run(1, '下一版。'), /CONFLICT/u, name)
    assert.equal(f.s.writes.length, writes, name)
    assert.deepEqual(f.s.blocks, before, name)
  }
  const f = notion(); await f.run()
  const writes = f.s.writes.length
  await assert.rejects(f.run(0, '同輪換稿。'), /CONFLICT_SAME_REVISION/u)
  assert.equal(f.s.writes.length, writes)
})

const fixtureRoot = process.env.P3_MANAGED_NOTION_FIXTURE_ROOT
test('real EP67 F3 bytes project to historical F4 paragraphs without the non-spoken tail', { skip: !fixtureRoot && 'set P3_MANAGED_NOTION_FIXTURE_ROOT to pinned F3/F4 originals' }, async () => {
  const read = name => fs.readFileSync(path.join(fixtureRoot, name))
  const script = read('broadcast-script.md'), titleText = read('title-and-description.md')
  const historical = JSON.parse(read('notion-delivery-state.json'))
  const sha = bytes => createHash('sha256').update(bytes).digest('hex')
  assert.equal(sha(script), '28cf7dfcd45df9344402661c59b9bb1789171d18157fc0e9560287c14de3e190')
  assert.equal(sha(titleText), '00047dc84bb06f4ea2bdf5cf2d6b425ebb14e911f781bea801159f8bb958a251')
  assert.equal(sha(read('notion-delivery-state.json')), '710881489a6a366348d92ecfb8c5fa75aa9931f05132ad83a841596d37ddf55c')
  const f = notion()
  const result = await syncDriveCandidateNotion({ client: f.client, episode: 'ep67', revision: 0, script, titleText,
    save: async value => { f.s.saved = structuredClone(value) } })
  assert.deepEqual(result.paragraphs, historical.paragraphs)
  assert.equal(result.projection_sha256, historical.projection_sha256)
  assert.deepEqual(result.source_version, historical.source_version)
  assert.equal(result.readback_sha256, historical.readback_sha256)
  assert.deepEqual(read('broadcast-script.md'), script)
  // Reconstruct only the historical managed region from F4; this is not F14.
  f.s.page.id = historical.page_id
  f.s.blocks.forEach((b, i) => { b.id = historical.managed_ids[i] })
  const writes = f.s.writes.length
  const adopted = await syncDriveCandidateNotion({ client: f.client, episode: 'ep67', revision: 0, script, titleText,
    prior: historical, save: async value => { f.s.saved = structuredClone(value) } })
  assert.equal(adopted.page_id, historical.page_id)
  assert.equal(adopted.revision, 0)
  assert.equal(f.s.writes.length, writes, 'exact legacy baseline is readback-only')
})

test('lost revision responses reconcile durable intent without duplicate mutations; unknown before-apply stops', async () => {
  for (const operation of ['API_patch_block_children', 'API_delete_a_block', 'API_patch_page']) {
    const f = notion(); await f.run()
    f.s.blocks.push(block('paragraph', '本人尾區', 'owner-tail'))
    f.s.lose = operation
    const script = '新版正文。', title1 = title.replace('候選稿', '新標題')
    await assert.rejects(f.run(1, script, title1), /response lost/u)
    assert.equal(f.s.saved.status, 'REVISING', 'persist the mutation intent before external writes')
    const applied = f.s.writes.filter(w => w.name === operation).length
    const done = await f.run(1, script, title1)
    assert.equal(done.status, 'DELIVERED')
    assert.equal(done.revision, 1)
    assert.equal(f.s.blocks.at(-1).id, 'owner-tail')
    if (operation !== 'API_delete_a_block') assert.equal(f.s.writes.filter(w => w.name === operation).length, applied)
    else assert.equal(new Set(f.s.writes.filter(w => w.name === operation).map(w => w.args.block_id)).size,
      f.s.writes.filter(w => w.name === operation).length, 'each managed ID archived at most once')
    const writes = f.s.writes.length
    await f.run(1, script, title1)
    assert.equal(f.s.writes.length, writes)
  }
  const f = notion(); await f.run(); f.s.lose = 'before:API_patch_block_children'
  await assert.rejects(f.run(1, '新版。'), /response lost/u)
  const writes = f.s.writes.length
  await assert.rejects(f.run(1, '新版。'), /STOPPED_UNKNOWN_MUTATION/u)
  assert.equal(f.s.writes.length, writes, 'a before-looking snapshot cannot prove an unknown request never committed')
})

test('drift after intent persistence and before API mutation conflicts without overwriting owner content', async () => {
  const f = notion(); await f.run()
  const writes = f.s.writes.length
  await assert.rejects(syncDriveCandidateNotion({ client: f.client, episode: 'ep69', revision: 1, script: '新版。', titleText: title,
    prior: f.s.saved, save: async state => {
      f.s.saved = structuredClone(state)
      if (state.revision_intent?.pending) f.s.blocks[0].paragraph.rich_text[0].text.content = '本人即時修改。'
    } }), /CONFLICT/u)
  assert.equal(f.s.writes.length, writes)
  assert.equal(text(f.s.blocks[0]), '本人即時修改。')
})

test('a long revision preserves every typed block and the opaque tail across all readback pages', async () => {
  const f = notion(); await f.run()
  const tail = block('paragraph', '本人尾區', 'owner-tail')
  f.s.blocks.push(structuredClone(tail))
  const script = Array.from({ length: 90 }, (_, i) => `第 ${i + 1} 段。`).join('\n')
  const result = await f.run(1, script)
  assert.equal(result.managed_ids.length, 92)
  assert.deepEqual(f.s.blocks.slice(0, -1).map(text), ['本週觀察。', null,
    ...Array.from({ length: 90 }, (_, i) => `第 ${i + 1} 段。`)])
  assert.deepEqual(f.s.blocks.at(-1), tail)
  const writes = f.s.writes.length
  await f.run(1, script)
  assert.equal(f.s.writes.length, writes)
})

test('incomplete pagination cannot authorize revision writes', async () => {
  const f = notion(); await f.run()
  const call = f.client.call
  f.client.call = async (name, args) => name === 'API_get_block_children'
    ? { results: f.s.blocks.slice(0, 1), has_more: true, next_cursor: null } : call(name, args)
  const writes = f.s.writes.length
  await assert.rejects(f.run(1, '新版。'), /INCOMPLETE_FETCH/u)
  assert.equal(f.s.writes.length, writes)
})

test('episode mismatch and invalid revision stop before external mutation', async () => {
  const f = notion()
  await assert.rejects(f.run(-1), /IDENTITY_INVALID/u)
  await assert.rejects(f.run(0, '正文。', title.replace('EP.69', 'EP.70')), /IDENTITY_MISMATCH/u)
  assert.equal(f.s.writes.length, 0)
})
