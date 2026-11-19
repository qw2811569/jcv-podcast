import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import { spawnSync } from 'node:child_process'
import test from 'node:test'

// Embedded shapes derived from versioned raw R3/R4 receipts (response-samples/v1).
// Only response shape is reused; state, IDs and fault injection remain fixture-owned.
const liveResponseSamplesV1 = {
  "sample_version": 1,
  "api_version": "2022-06-28",
  "paragraph": {
    "icon": null
  },
  "archived_children_error": {
    "object": "error",
    "status": 404,
    "code": "object_not_found",
    "message": "Could not find block with ID: 3ef41c31-5276-8105-ae2c-f2c69d8c1c3d. Make sure the relevant pages and databases are shared with your integration \"claude max\".",
    "additional_data": {
      "integration_id": "36f41c31-5276-81cb-9fd0-0027bbe8105e"
    },
    "request_id": "c06ae997-f0e1-4a29-8b05-a2534064c6ac"
  }
}

const toolsDir = import.meta.dirname
const pageId = '00000000-0000-0000-0000-000000000060'
const otherPageId = '00000000-0000-0000-0000-000000000059'
const heading = '逐字稿（正式上架音檔，非錄音母帶 · 含 0 支短影音標記 · ASR 初稿未聽校）'
const canonical = `# ${heading}\n\n[00:00] 本人原話\n[00:02] 第二句\n`
const hash = (value) => crypto.createHash('sha256').update(value).digest('hex')
const read = (file) => JSON.parse(fs.readFileSync(file, 'utf8'))
const write = (file, value) => fs.writeFileSync(file, JSON.stringify(value))
const block = (type, text, id) => ({ object: 'block', id, type, has_children: false,
  [type]: type === 'divider' ? {} : { rich_text: [{ type: 'text', text: { content: text, link: null },
    plain_text: text, annotations: { strikethrough: false } }], color: 'default' } })
const prefix = () => [block('paragraph', '原稿，保留本人手改', 'original'),
  block('heading_2', '持倉動作', 'original-heading'), block('paragraph', '原稿收尾', 'original-last')]

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'notion-append-test-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  fs.mkdirSync(path.join(root, 'tools/lib'), { recursive: true })
  const runner = path.join(root, 'tools/sync-transcript-to-notion.mjs')
  fs.copyFileSync(process.env.SYNC_RUNNER || path.join(toolsDir, 'sync-transcript-to-notion.mjs'), runner)
  fs.copyFileSync(path.join(toolsDir, 'lib/transcript-reading-heading.mjs'), path.join(root, 'tools/lib/transcript-reading-heading.mjs'))
  const live = path.join(root, 'live.json')
  const calls = path.join(root, 'calls.json')
  const source = path.join(root, 'canonical.md')
  const out = path.join(root, 'out')
  const snapshot = path.join(out, 'notion-append-prefix.json')
  write(live, { blocks: prefix(), childTrees: {}, controls: {} })
  write(calls, [])
  fs.writeFileSync(source, canonical)
  const preloader = path.join(root, 'fake-api.mjs')
  fs.writeFileSync(preloader, `import fs from 'node:fs';
const live=${JSON.stringify(live)}, calls=${JSON.stringify(calls)}, pageId=${JSON.stringify(pageId)};
const samples=${JSON.stringify(liveResponseSamplesV1)};
let childReads=0;
globalThis.fetch=async (url, options) => {
  const u=new URL(url), method=options.method;
  const state=JSON.parse(fs.readFileSync(live));
  const log=JSON.parse(fs.readFileSync(calls));
  const body=options.body ? JSON.parse(options.body) : null;
  log.push({method,path:u.pathname,body}); fs.writeFileSync(calls,JSON.stringify(log));
  let payload;
  if (method!=='GET') {
    state.mutationCount=(state.mutationCount || 0)+1;
    if (state.controls.crashBeforeAt===state.mutationCount) { delete state.controls.crashBeforeAt; fs.writeFileSync(live,JSON.stringify(state)); process.exit(94); }
  }
  const parent=u.pathname.split('/')[3];
  if (method==='GET' && u.pathname.includes('/pages/')) {
    payload={id:parent,properties:{Name:{type:'title',title:[{plain_text:state.controls.pageTitle || 'EP.60｜fixture'}]}}};
  } else if (method==='GET' && u.pathname.endsWith('/children')) {
    const root=(state.allBlocks || state.blocks).find(b=>b.id===parent);
    if (parent!==pageId && (root?.archived || state.controls.unarchiveChildren404===parent)) {
      const payload={...samples.archived_children_error, message:samples.archived_children_error.message.replace(/3ef41c31-5276-8105-ae2c-f2c69d8c1c3d/g,parent)};
      return new Response(JSON.stringify(payload),{status:payload.status});
    }
    if (parent===pageId) {
      childReads++;
      if (childReads===2 && state.controls.freshPrefixChange) {
        state.blocks[0].paragraph.rich_text[0].text.content+='改';
        state.blocks[0].paragraph.rich_text[0].plain_text+='改';
      }
      if (childReads===2 && state.controls.freshUnknownTail) state.blocks.push({id:'unknown',type:'divider',divider:{},has_children:false});
    }
    payload={results:parent===pageId ? state.blocks : (state.childTrees[parent] || []),has_more:false};
  } else if (method==='PATCH' && u.pathname.endsWith('/children')) {
    const created=body.children.map((b,i)=>({...b,id:'created-'+state.blocks.length+'-'+i,has_children:false}));
    if (state.controls.failAppendBefore) { delete state.controls.failAppendBefore; fs.writeFileSync(live,JSON.stringify(state)); process.exit(91); }
    const target=created.find(b=>b.type==='paragraph');
    if (target && state.controls.liveIconNull) Object.assign(target.paragraph,samples.paragraph);
    if (target && state.controls.targetPayload) {
      Object.assign(target.paragraph,state.controls.targetPayload);
      if (state.controls.removeIcon) delete target.paragraph.icon;
    }
    const insertion=body.after ? state.blocks.findIndex(b=>b.id===body.after)+1 : state.blocks.length;
    state.blocks.splice(state.controls.wrongAfter ? state.blocks.length : insertion,0,...created);
    if (state.controls.partialAppend) { state.blocks.splice(insertion+1,created.length-1); delete state.controls.partialAppend; }
    if (state.allBlocks) state.allBlocks=state.blocks;
    if (state.controls.failAppendAfter) { delete state.controls.failAppendAfter; fs.writeFileSync(live,JSON.stringify(state)); process.exit(91); }
    if (state.controls.pendingFormatChange) state.blocks.at(insertion).heading_1.is_toggleable=true;
    if (state.controls.corruptReadback) {
      const last=state.blocks.at(-1); last.paragraph.rich_text[0].text.content+='改';
    }
    if (state.controls.mutatePrefixAfterAppend) state.blocks[0].paragraph.rich_text[0].text.content+='改';
    payload={results:created};
  } else if (method==='PATCH' && body?.archived!==undefined) {
    if (state.controls.failArchiveBefore) { delete state.controls.failArchiveBefore; fs.writeFileSync(live,JSON.stringify(state)); process.exit(92); }
    state.allBlocks ||= state.blocks;
    const target=state.allBlocks.find(b=>b.id===parent);
    if (!target) throw Error('UNKNOWN_BLOCK '+parent);
    target.archived=body.archived;
    if (!body.archived && target.has_children && state.controls.children404AfterUnarchive) state.controls.unarchiveChildren404=parent;
    if (!body.archived && target.has_children && state.controls.childChangedAfterUnarchive) {
      state.childTrees[parent][0].paragraph.rich_text[0].text.content+='改';
    }
    if (!body.archived && target.has_children && state.controls.deepChildren404AfterUnarchive) state.controls.unarchiveChildren404='tail-child';
    if (!body.archived && target.has_children && state.controls.deepChildChangedAfterUnarchive) state.childTrees['tail-child'][0].paragraph.rich_text[0].text.content+='改';
    state.blocks=state.allBlocks.filter(b=>!b.archived);
    payload=target;
    if (state.controls.failArchiveAfter) { delete state.controls.failArchiveAfter; fs.writeFileSync(live,JSON.stringify(state)); process.exit(92); }
    if (state.controls.failUnarchiveAfter && !body.archived) { delete state.controls.failUnarchiveAfter; fs.writeFileSync(live,JSON.stringify(state)); process.exit(93); }
    if (state.controls.failChildrenUnarchiveAfter && !body.archived && target.has_children) { delete state.controls.failChildrenUnarchiveAfter; fs.writeFileSync(live,JSON.stringify(state)); process.exit(93); }
  } else if (method==='GET' && u.pathname.includes('/blocks/')) {
    payload=(state.allBlocks || state.blocks).find(b=>b.id===parent);
    if (!payload) throw Error('BLOCK_MISSING '+parent);
  } else { throw Error('UNEXPECTED_REQUEST '+method+' '+u.pathname); }
  fs.writeFileSync(live,JSON.stringify(state));
  if (method!=='GET' && state.controls.crashAfterAt===state.mutationCount) { delete state.controls.crashAfterAt; fs.writeFileSync(live,JSON.stringify(state)); process.exit(95); }
  return new Response(JSON.stringify(payload),{status:200});
};\n`)
  const run = (extra = []) => spawnSync(process.execPath, ['--import', preloader, runner,
    '--page-id', pageId, '--transcript', source, '--out-dir', out, '--expect-title-prefix', 'EP.60｜', ...extra], {
    encoding: 'utf8', env: { ...process.env, NOTION_TOKEN: 'SYNTHETIC_TEST_ONLY', OPENAPI_MCP_HEADERS: '' },
  })
  return { root, runner, source, live, calls, out, snapshot, run }
}

function check(f) {
  const result = f.run(['--append-only'])
  assert.equal(result.status, 0, result.stderr)
  return hash(fs.readFileSync(f.snapshot))
}
const apply = (f, snapshotHash) => f.run(['--append-only', '--apply', '--prefix-snapshot', f.snapshot,
  '--expect-prefix-snapshot-sha256', snapshotHash])
const mutateLive = (f, mutate) => { const state = read(f.live); mutate(state); write(f.live, state) }
const mutations = (f) => read(f.calls).filter((call) => call.method !== 'GET')
const resetCalls = (f) => write(f.calls, [])
function blocked(f, result, error) {
  assert.equal(mutations(f).length, 0, '被阻擋的 apply 不得送 mutation API')
  assert.notEqual(result.status, 0, result.stdout)
  assert.match(result.stderr, error)
}

test('append-only 真 CLI：無節目描述，check 零寫入、apply 保留原稿、收據 byte 一致', (t) => {
  const f = fixture(t), snapshotHash = check(f)
  assert.equal(mutations(f).length, 0)
  const plan = read(path.join(f.out, 'notion-append-only-check-summary.json'))
  assert.equal(plan.preserved_blocks, 3)
  assert.equal(plan.append_blocks, 2)
  assert.deepEqual(plan.append_type_counts, { heading_1: 1, paragraph: 1 })
  assert.equal(plan.delete_blocks, 0)
  const result = apply(f, snapshotHash)
  assert.equal(result.status, 0, result.stderr)
  const actual = read(f.live).blocks
  assert.deepEqual(actual.slice(0, 3), prefix())
  assert.equal(actual.length, 5)
  assert.equal(actual[3].type, 'heading_1')
  assert.equal(actual[3].heading_1.rich_text[0].text.content, heading)
  assert.equal(actual[4].paragraph.rich_text.map((r) => r.text.content).join(''), '[00:00] 本人原話\n[00:02] 第二句')
  assert.equal(fs.readFileSync(path.join(f.out, 'notion-append-after.txt'), 'utf8'), canonical)
  const receipt = read(path.join(f.out, 'notion-append-only-summary.json'))
  assert.equal(receipt.readback_sha256, hash(canonical))
  assert.ok(Number.isFinite(Date.parse(receipt.readback_at)))
  assert.deepEqual(receipt.created_block_ids, actual.slice(3).map((b) => b.id))
  assert.equal(hash(fs.readFileSync(f.snapshot)), snapshotHash)
  assert.equal(mutations(f).length, 1)
  assert.equal(fs.existsSync(path.join(f.root, 'data/notion-sync-state.json')), false)
})

test('相同逐字稿冪等：apply 重跑、新 check 都零寫入', (t) => {
  const f = fixture(t), snapshotHash = check(f)
  assert.equal(apply(f, snapshotHash).status, 0)
  resetCalls(f)
  assert.equal(apply(f, snapshotHash).status, 0)
  assert.equal(check(f), snapshotHash)
  assert.equal(mutations(f).length, 0)
  assert.equal(read(path.join(f.out, 'notion-append-only-summary.json')).append_blocks, 0)
})

for (const [name, mutate] of [
  ['前綴改一字', (state) => { state.blocks[0].paragraph.rich_text[0].text.content += '改' }],
  ['前綴少一塊', (state) => { state.blocks.splice(1, 1) }],
  ['前綴順序交換', (state) => { [state.blocks[0], state.blocks[1]] = [state.blocks[1], state.blocks[0]] }],
  ['前綴格式更動', (state) => { state.blocks[0].paragraph.color = 'red' }],
]) {
  test(`mutation：${name}即停，零 mutation`, (t) => {
    const f = fixture(t), snapshotHash = check(f)
    mutateLive(f, mutate)
    resetCalls(f)
    blocked(f, apply(f, snapshotHash), /APPEND_PREFIX_CHANGED/u)
    assert.equal(hash(fs.readFileSync(f.snapshot)), snapshotHash)
  })
}

test('mutation：前綴巢狀內容改一字也停', (t) => {
  const f = fixture(t)
  mutateLive(f, (state) => { state.blocks[0].has_children = true; state.childTrees.original = [block('paragraph', '子原稿', 'child')] })
  const snapshotHash = check(f)
  mutateLive(f, (state) => { state.childTrees.original[0].paragraph.rich_text[0].text.content += '改' })
  resetCalls(f)
  blocked(f, apply(f, snapshotHash), /APPEND_PREFIX_CHANGED/u)
})

test('mutation：頁尾已有不同逐字稿，check/apply 皆停', (t) => {
  const f = fixture(t), snapshotHash = check(f)
  mutateLive(f, (state) => { state.blocks.push(block('heading_1', heading, 'old-heading'), block('paragraph', '[00:00] 不同內容', 'old-body')) })
  resetCalls(f)
  blocked(f, f.run(['--append-only']), /APPEND_DIFFERENT_TRANSCRIPT/u)
  blocked(f, apply(f, snapshotHash), /APPEND_DIFFERENT_TRANSCRIPT/u)
})

test('mutation：未知頁尾停；不把新段落偷收為前綴', (t) => {
  const f = fixture(t), snapshotHash = check(f)
  mutateLive(f, (state) => state.blocks.push(block('paragraph', '未知頁尾', 'unknown')))
  resetCalls(f)
  blocked(f, apply(f, snapshotHash), /APPEND_UNKNOWN_TAIL/u)
})

test('mutation：快照 hash 不符，零寫入', (t) => {
  const f = fixture(t)
  check(f); resetCalls(f)
  blocked(f, apply(f, '0'.repeat(64)), /APPEND_SNAPSHOT_HASH_MISMATCH/u)
})

test('mutation：apply 沒 check／沒有 hash 不准寫', (t) => {
  const f = fixture(t)
  blocked(f, apply(f, '0'.repeat(64)), /APPEND_SNAPSHOT_MISSING/u)
  blocked(f, f.run(['--append-only', '--apply']), /必須帶 --expect-prefix-snapshot-sha256/u)
})

test('mutation：快照換 page／canonical，即使附新 hash 也停', (t) => {
  const f = fixture(t)
  check(f)
  const snapshot = read(f.snapshot)
  snapshot.page_id = otherPageId; write(f.snapshot, snapshot)
  blocked(f, apply(f, hash(fs.readFileSync(f.snapshot))), /APPEND_SNAPSHOT_INVALID/u)
  snapshot.page_id = pageId; write(f.snapshot, snapshot)
  fs.writeFileSync(f.source, canonical.replace('本人原話', '新稿'))
  blocked(f, apply(f, hash(fs.readFileSync(f.snapshot))), /APPEND_SNAPSHOT_INVALID/u)
})

for (const [control, error] of [['freshPrefixChange', /APPEND_PREFIX_CHANGED/u], ['freshUnknownTail', /APPEND_UNKNOWN_TAIL/u]]) {
  test(`mutation：寫前 fresh fetch 偵測 ${control}`, (t) => {
    const f = fixture(t), snapshotHash = check(f)
    mutateLive(f, (state) => { state.controls[control] = true })
    resetCalls(f)
    blocked(f, apply(f, snapshotHash), error)
  })
}

for (const control of ['corruptReadback', 'mutatePrefixAfterAppend']) {
  test(`mutation：${control} 寫後失敗保留現場，零 delete/archive`, (t) => {
    const f = fixture(t), snapshotHash = check(f)
    mutateLive(f, (state) => { state.controls[control] = true })
    resetCalls(f)
    const result = apply(f, snapshotHash)
    assert.notEqual(result.status, 0)
    assert.equal(mutations(f).length, 1)
    assert.ok(mutations(f).every((call) => call.path.endsWith('/children') && call.body.children))
    const failure = read(path.join(f.out, 'notion-append-only-failure.json'))
    assert.equal(failure.delete_blocks, 0)
    assert.equal(failure.archive_blocks, 0)
    assert.ok(failure.readback_at)
    assert.equal(fs.existsSync(path.join(f.out, 'notion-append-sync-state.json')), false)
  })
}

for (const [action, injected] of [
  ['archive', 'await patchArchived(auth.headers, fresh.blocks[0].id, true)'],
  ['DELETE', "await notionRequest(auth.headers, 'DELETE', `/blocks/${fresh.blocks[0].id}`)"],
]) test(`mutation：故意接上 ${action} 路徑，HTTP 邊界拒絕`, (t) => {
  const f = fixture(t), snapshotHash = check(f)
  const original = fs.readFileSync(f.runner, 'utf8')
  assert.ok(original.includes("    if (fresh.state === 'append') {"))
  fs.writeFileSync(f.runner, original.replace("    if (fresh.state === 'append') {",
    `    ${injected}\n    if (fresh.state === 'append') {`))
  resetCalls(f)
  blocked(f, apply(f, snapshotHash), /APPEND_ONLY_DELETE_FORBIDDEN/u)
  assert.deepEqual(read(f.live).blocks, prefix())
})

test('原取代模式保持無節目描述即拒絕，未 opt-in 不使用快照', (t) => {
  const f = fixture(t)
  blocked(f, f.run(), /找到 0 個「節目描述」/u)
  assert.equal(fs.existsSync(f.snapshot), false)
})

function revisionFixture(t) {
  const f = fixture(t)
  f.canonical = canonical + Array.from({ length: 8 }, (_, i) => `[00:${String(i + 3).padStart(2, '0')}] 測試原話${i}`).join('\n') + '\n'
  fs.writeFileSync(f.source, f.canonical)
  f.srt = path.join(f.root, 'history.srt')
  f.raw = path.join(f.root, 'source.txt')
  fs.writeFileSync(f.srt, '1\n00:00:00,000 --> 00:00:02,000\n本人原話\n\n2\n00:00:02,000 --> 00:00:04,000\n第二句\n')
  fs.writeFileSync(f.raw, f.canonical.split('\n').slice(2).join('\n'))
  f.old = [block('heading_1', '逐字稿（真集錄音 · 2026-10-02 轉錄 · 含 0 支短影音標記 · ASR 機器初稿）', 'old-heading'),
    block('paragraph', '[00:00] 本人原話〔ASR·待確認〕', 'old-first'), block('paragraph', '[00:02] 第二句', 'old-last')]
  mutateLive(f, (state) => { state.blocks.push(...f.old) })
  const run = f.run
  f.revise = (extra = []) => run(['--append-transcript-revision', '--source-transcript', f.raw, '--history-asr-srt', f.srt, ...extra])
  f.snapshot = path.join(f.out, 'notion-revision-prefix.json')
  f.check = () => {
    const result = f.revise(['--negative-test'])
    assert.equal(result.status, 0, result.stderr)
    const plan = read(path.join(f.out, 'notion-revision-check-summary.json'))
    f.snapshotHash = plan.prefix_snapshot_sha256; f.tailHash = plan.live_tail_sha256
    return plan
  }
  f.apply = (extra = []) => f.revise(['--apply', '--expect-prefix-snapshot-sha256', f.snapshotHash,
    '--expect-live-tail-sha256', f.tailHash, ...extra])
  return f
}

function archivedChildrenFixture(t, { deep = false } = {}) {
  const f = revisionFixture(t)
  mutateLive(f, s => {
    s.blocks.at(-1).has_children = true
    s.childTrees['old-last'] = [block('paragraph', '[00:02] 第二句', 'tail-child')]
    s.blocks.at(-1).paragraph.rich_text[0].text.content = '[00:00] 本人原話〔ASR·待確認〕'
    s.blocks.at(-1).paragraph.rich_text[0].plain_text = '[00:00] 本人原話〔ASR·待確認〕'
    s.blocks.splice(4, 1)
    s.controls.liveIconNull = true
    if (deep) {
      s.childTrees['old-last'][0].has_children = true
      s.childTrees['tail-child'] = [block('paragraph', '[00:04] 深層第三句', 'deep-child')]
    }
  })
  if (deep) fs.appendFileSync(f.srt, '\n3\n00:00:04,000 --> 00:00:05,000\n深層第三句\n')
  f.check()
  return f
}

test('revision R5 samples：archived children 404 樣本可重現；前進 complete 不讀封存子樹', (t) => {
  const f = archivedChildrenFixture(t)
  const result = f.apply(); assert.equal(result.status, 0, result.stderr)
  const calls = read(f.calls)
  const archived = calls.findIndex(c => c.body?.archived === true && c.path.endsWith('/old-last'))
  assert.ok(archived > 0)
  assert.ok(!calls.slice(archived + 1).some(c => c.path.endsWith('/old-last/children')))
  const journal = read(path.join(f.out, 'notion-revision-journal.json'))
  assert.equal(journal.phase, 'complete')
  assert.deepEqual(journal.children_unverifiable_while_archived, ['old-last'])
  assert.equal(journal.snapshot_sha256, hash(fs.readFileSync(f.snapshot)))
  assert.equal(journal.tail_sha256, read(path.join(f.out, 'notion-revision-tail-backup.json')).sha256)
  const response = spawnSync(process.execPath, ['--import', path.join(f.root, 'fake-api.mjs'), '--input-type=module', '-e',
    `const r=await fetch('https://api.notion.com/v1/blocks/old-last/children',{method:'GET'});console.log(JSON.stringify({status:r.status,data:await r.json()}))`], { encoding: 'utf8' })
  assert.equal(response.status, 0, response.stderr)
  const receipt = JSON.parse(response.stdout)
  assert.equal(receipt.status, 404)
  assert.deepEqual(Object.keys(receipt.data), Object.keys(liveResponseSamplesV1.archived_children_error))
  assert.equal(receipt.data.code, 'object_not_found')
})

test('revision R5 samples：archive 遠端成功回應遺失，resume 完成且不讀封存子樹', (t) => {
  const f = archivedChildrenFixture(t)
  mutateLive(f, s => { s.controls.crashAfterAt = 3 })
  assert.notEqual(f.apply().status, 0)
  assert.equal(read(path.join(f.out, 'notion-revision-journal.json')).pending_archive.id, 'old-last')
  resetCalls(f)
  const result = f.apply(['--resume']); assert.equal(result.status, 0, result.stderr)
  assert.equal(mutations(f).length, 0)
  assert.ok(!read(f.calls).some(c => c.path.endsWith('/old-last/children')))
  assert.equal(read(path.join(f.out, 'notion-revision-journal.json')).phase, 'complete')
})

test('revision R5 samples：complete 後 rollback，unarchive 之後才讀子樹且備份相等', (t) => {
  const f = archivedChildrenFixture(t)
  assert.equal(f.apply().status, 0)
  const children = read(f.live).childTrees['old-last']
  resetCalls(f)
  const result = f.apply(['--rollback']); assert.equal(result.status, 0, result.stderr)
  const calls = read(f.calls), unarchive = calls.findIndex(c => c.body?.archived === false && c.path.endsWith('/old-last'))
  const childGets = calls.map((c, i) => c.path.endsWith('/old-last/children') ? i : -1).filter(i => i >= 0)
  assert.ok(unarchive >= 0 && childGets.length > 0 && childGets.every(i => i > unarchive))
  assert.deepEqual(read(f.live).childTrees['old-last'], children)
  assert.deepEqual(read(path.join(f.out, 'notion-revision-journal.json')).children_unverifiable_while_archived, [])
  assert.equal(read(path.join(f.out, 'notion-revision-journal.json')).phase, 'rolled-back')
})

for (const [name, control, error] of [
  ['404', 'children404AfterUnarchive', /HTTP 404/u],
  ['子區塊內容不同', 'childChangedAfterUnarchive', /REVISION_TAIL_CHANGED/u],
]) test(`revision R5 samples：unarchive 後${name}必停，保留新稿且不補 append`, (t) => {
  const f = archivedChildrenFixture(t)
  assert.equal(f.apply().status, 0)
  const sidecar = fs.readFileSync(path.join(f.root, 'data/notion-sync-state.json'))
  mutateLive(f, s => { s.controls[control] = true }); resetCalls(f)
  const result = f.apply(['--rollback'])
  assert.notEqual(result.status, 0, result.stdout); assert.match(result.stderr, error)
  assert.ok(mutations(f).length > 0)
  assert.ok(mutations(f).every(c => c.body?.archived === false), '只還原 root，失敗後不可封存新稿或補 append')
  assert.equal(read(path.join(f.out, 'notion-revision-journal.json')).phase, 'rollback')
  assert.deepEqual(fs.readFileSync(path.join(f.root, 'data/notion-sync-state.json')), sidecar)
  assert.ok(read(f.live).blocks.some(b => b.id.startsWith('created-')))
})

for (const [name, mutate] of [
  ['payload', b => { b.paragraph.color = 'red' }],
  ['type', b => { b.type = 'heading_3'; b.heading_3 = b.paragraph }],
  ['has_children', b => { b.has_children = false }],
]) test(`revision R5 samples：封存 root ${name} 漂移 resume／rollback 零寫入必停`, (t) => {
  const f = archivedChildrenFixture(t); assert.equal(f.apply().status, 0)
  mutateLive(f, s => { mutate(s.allBlocks.find(b => b.id === 'old-last')) })
  for (const action of ['--resume', '--rollback']) {
    resetCalls(f); blocked(f, f.apply([action]), /REVISION_TAIL_CHANGED/u)
  }
})

test('revision R5 samples：封存窗口子區塊漂移無法先驗，unarchive 後必停且新稿保留', (t) => {
  const f = archivedChildrenFixture(t); assert.equal(f.apply().status, 0)
  mutateLive(f, s => { s.childTrees['old-last'][0].paragraph.rich_text[0].text.content += '外部改動' })
  resetCalls(f)
  assert.equal(f.apply(['--resume']).status, 0, '封存窗口不能宣稱已核對子樹')
  assert.equal(mutations(f).length, 0)
  resetCalls(f)
  const result = f.apply(['--rollback'])
  assert.notEqual(result.status, 0); assert.match(result.stderr, /REVISION_TAIL_CHANGED/u)
  assert.ok(mutations(f).every(c => c.body.archived === false))
  assert.ok(read(f.live).blocks.some(b => b.id.startsWith('created-')))
})

test('revision R5 samples：封存期遞迴備份 snapshot 被竄改，resume／rollback hash 必停', (t) => {
  const f = archivedChildrenFixture(t); assert.equal(f.apply().status, 0)
  const snapshot = read(f.snapshot)
  snapshot.tail_trees.at(-1).children[0].paragraph.rich_text[0].text.content += '改'
  write(f.snapshot, snapshot)
  for (const action of ['--resume', '--rollback']) {
    resetCalls(f); blocked(f, f.apply([action]), /REVISION_SNAPSHOT_HASH_MISMATCH/u)
  }
})

for (const [name, control, error] of [
  ['404', 'deepChildren404AfterUnarchive', /HTTP 404/u],
  ['漂移', 'deepChildChangedAfterUnarchive', /REVISION_TAIL_CHANGED/u],
]) test(`revision R5 samples：unarchive 後深層子區塊${name}必停`, (t) => {
  const f = archivedChildrenFixture(t, { deep: true }); assert.equal(f.apply().status, 0)
  mutateLive(f, s => { s.controls[control] = true }); resetCalls(f)
  const result = f.apply(['--rollback'])
  assert.notEqual(result.status, 0); assert.match(result.stderr, error)
  assert.ok(read(f.calls).some(c => c.path.endsWith('/tail-child/children')))
  assert.ok(mutations(f).every(c => c.body.archived === false))
})

for (const changed of [false, true]) test(`revision R5 samples：unarchive 成功但驗證前中斷，續回滾${changed ? '漂移必停' : '重新遞迴核對'}`, (t) => {
  const f = archivedChildrenFixture(t); assert.equal(f.apply().status, 0)
  mutateLive(f, s => { s.controls.failChildrenUnarchiveAfter = true })
  assert.notEqual(f.apply(['--rollback']).status, 0)
  assert.deepEqual(read(path.join(f.out, 'notion-revision-journal.json')).pending_archive, { id: 'old-last', archived: false })
  if (changed) mutateLive(f, s => { s.childTrees['old-last'][0].paragraph.rich_text[0].text.content += '改' })
  resetCalls(f)
  const result = f.apply(['--rollback'])
  assert.ok(read(f.calls).some(c => c.path.endsWith('/old-last/children')))
  if (changed) blocked(f, result, /REVISION_TAIL_CHANGED/u)
  else { assert.equal(result.status, 0, result.stderr); assert.equal(read(path.join(f.out, 'notion-revision-journal.json')).phase, 'rolled-back') }
})

test('revision CLI：新版型成功、前綴 bytes 不變、先 append 再 archive、負向 fixture', (t) => {
  const f = revisionFixture(t), plan = f.check()
  assert.equal(mutations(f).length, 0)
  assert.equal(plan.prefix_blocks, 3); assert.equal(plan.tail_recursive_blocks, 3)
  assert.deepEqual(plan.classification_counts, { asr: 1, projection: 0, both: 1, unclassified: 0 })
  const result = f.apply(['--negative-test'])
  assert.equal(result.status, 0, result.stderr)
  assert.deepEqual(read(f.live).blocks.slice(0, 3), prefix())
  assert.equal(fs.readFileSync(path.join(f.out, 'notion-revision-after.txt'), 'utf8'), f.canonical)
  const calls = mutations(f)
  assert.equal(calls[0].body.after, 'original-last')
  assert.ok(calls.slice(1).every((call) => call.body.archived === true))
  assert.equal(hash(fs.readFileSync(f.snapshot)), f.snapshotHash)
  assert.equal(read(path.join(f.root, 'data/notion-sync-state.json'))[pageId].mode, 'append-transcript-revision')
  resetCalls(f)
  assert.equal(f.apply(['--resume']).status, 0)
  assert.equal(mutations(f).length, 0)
})

for (const [name, mutate, error] of [
  ['前綴改字', s => { s.blocks[0].paragraph.rich_text[0].text.content += '改' }, /REVISION_PREFIX_CHANGED/u],
  ['tail 改字', s => { s.blocks.at(-1).paragraph.rich_text[0].text.content += '改' }, /REVISION_TAIL_CHANGED/u],
  ['前綴順序', s => { [s.blocks[0], s.blocks[1]] = [s.blocks[1], s.blocks[0]] }, /REVISION_PREFIX_CHANGED/u],
  ['移動 after block', s => { s.blocks.push(s.blocks.splice(2, 1)[0]) }, /REVISION_PREFIX_CHANGED/u],
  ['標題漂移', s => { s.controls.pageTitle = 'EP.60｜changed' }, /REVISION_PAGE_MISMATCH/u],
]) test(`revision：${name}雙 CAS 停且零 mutation`, (t) => {
  const f = revisionFixture(t); f.check(); mutateLive(f, mutate); resetCalls(f)
  blocked(f, f.apply(), error)
})

for (const [name, mutate] of [
  ['第二個 heading', s => { s.blocks.push(block('heading_1', heading, 'second-heading')) }],
  ['未知內容', s => { s.blocks.push(block('divider', '', 'unknown')) }],
  ['歷史人工改字', s => { s.blocks.at(-1).paragraph.rich_text[0].text.content += '改'; s.blocks.at(-1).paragraph.rich_text[0].plain_text += '改' }],
  ['重複已知行', s => { s.blocks.push(block('paragraph', '[00:00] 本人原話〔ASR·待確認〕', 'duplicate')) }],
]) test(`revision：${name}check 分類有原文且停`, (t) => {
  const f = revisionFixture(t); mutateLive(f, mutate)
  blocked(f, f.revise(), /REVISION_HISTORY_UNCLASSIFIED/u)
  const report = read(path.join(f.out, 'notion-revision-history-classification.json'))
  assert.equal(report.eligible, false)
  assert.ok(report.rows.length)
})

test('revision：tail 與前綴子區塊備份/hash 遞迴；子區塊改字停止', (t) => {
  const f = revisionFixture(t)
  mutateLive(f, s => {
    s.blocks[0].has_children = true; s.childTrees.original = [block('paragraph', '子原稿', 'prefix-child')]
    s.blocks.at(-1).has_children = true
    s.blocks.at(-1).paragraph.rich_text[0].text.content = '[00:00] 本人原話〔ASR·待確認〕'
    s.blocks.at(-1).paragraph.rich_text[0].plain_text = '[00:00] 本人原話〔ASR·待確認〕'
    s.blocks.splice(4, 1)
    s.childTrees['old-last'] = [block('paragraph', '[00:02] 第二句', 'tail-child')]
  })
  const plan = f.check()
  assert.equal(plan.tail_recursive_blocks, 3); assert.equal(plan.prefix_recursive_blocks, 4)
  assert.equal(read(path.join(f.out, 'notion-revision-tail-backup.json')).trees.at(-1).children[0].id, 'tail-child')
  mutateLive(f, s => { s.childTrees['old-last'][0].paragraph.rich_text[0].text.content += '改' })
  resetCalls(f); blocked(f, f.apply(), /REVISION_TAIL_CHANGED/u)
})

test('revision：tail 含子區塊成功，archive 僅操作 root；回滾保留 children', (t) => {
  const f = revisionFixture(t)
  mutateLive(f, s => {
    s.blocks.at(-1).has_children = true
    s.childTrees['old-last'] = [block('paragraph', '[00:02] 第二句', 'tail-child')]
    s.blocks.at(-1).paragraph.rich_text[0].text.content = '[00:00] 本人原話〔ASR·待確認〕'
    s.blocks.at(-1).paragraph.rich_text[0].plain_text = '[00:00] 本人原話〔ASR·待確認〕'
    s.blocks.splice(4, 1)
  })
  f.check(); assert.equal(f.apply().status, 0)
  assert.ok(mutations(f).every(c => !c.path.endsWith('/tail-child')))
  assert.equal(f.apply(['--rollback']).status, 0)
  assert.equal(read(f.live).childTrees['old-last'][0].id, 'tail-child')
})

test('revision：tail hash／snapshot hash 錯誤、缺雙 CAS，零寫入', (t) => {
  const f = revisionFixture(t); f.check(); resetCalls(f)
  blocked(f, f.apply(['--expect-live-tail-sha256', '0'.repeat(64)]), /REVISION_TAIL_CAS_MISMATCH/u)
  blocked(f, f.apply(['--expect-prefix-snapshot-sha256', '0'.repeat(64)]), /REVISION_SNAPSHOT_HASH_MISMATCH/u)
  blocked(f, f.revise(['--apply']), /REVISION_DUAL_CAS_REQUIRED/u)
})

for (const failure of ['failAppendBefore', 'failAppendAfter', 'failArchiveBefore', 'failArchiveAfter']) {
  for (const recovery of ['--resume', '--rollback']) test(`revision：${failure}實際 child process 中斷後 ${recovery}`, (t) => {
    const f = revisionFixture(t); f.check()
    mutateLive(f, s => { s.controls[failure] = true })
    assert.notEqual(f.apply().status, 0)
    assert.equal(fs.existsSync(path.join(f.out, 'notion-revision-journal.json')), true)
    const result = f.apply([recovery])
    assert.equal(result.status, 0, result.stderr)
    const actual = read(f.live).blocks
    assert.deepEqual(actual.slice(0, 3), prefix())
    if (recovery === '--rollback') assert.deepEqual(actual.map(b => b.id), [...prefix(), ...f.old].map(b => b.id))
    else assert.equal(fs.readFileSync(path.join(f.out, 'notion-revision-after.txt'), 'utf8'), f.canonical)
  })
}

test('revision：rollback unarchive 中斷仍可續回滾', (t) => {
  const f = revisionFixture(t); f.check(); assert.equal(f.apply().status, 0)
  mutateLive(f, s => { s.controls.failUnarchiveAfter = true })
  assert.notEqual(f.apply(['--rollback']).status, 0)
  const result = f.apply(['--rollback']); assert.equal(result.status, 0, result.stderr)
  assert.deepEqual(read(f.live).blocks.map(b => b.id), [...prefix(), ...f.old].map(b => b.id))
})

for (const control of ['wrongAfter', 'partialAppend', 'mutatePrefixAfterAppend']) test(`revision：${control} interim 停，舊 tail 全保留`, (t) => {
  const f = revisionFixture(t); f.check(); mutateLive(f, s => { s.controls[control] = true })
  const result = f.apply(); assert.notEqual(result.status, 0)
  assert.ok(mutations(f).every(c => c.path.endsWith('/children')))
  assert.ok(f.old.every(old => read(f.live).blocks.some(b => b.id === old.id)))
})

test('revision：rollback 不封存他人已改的新稿', (t) => {
  const f = revisionFixture(t); f.check(); assert.equal(f.apply().status, 0)
  mutateLive(f, s => { s.blocks.at(-1).paragraph.rich_text[0].text.content += '改' })
  resetCalls(f); blocked(f, f.apply(['--rollback']), /REVISION_TAIL_CHANGED/u)
})

test('revision：resume 來源改一字停止', (t) => {
  const f = revisionFixture(t); f.check()
  mutateLive(f, s => { s.controls.failAppendAfter = true }); assert.notEqual(f.apply().status, 0)
  fs.appendFileSync(f.srt, '\n')
  resetCalls(f); blocked(f, f.apply(['--resume']), /REVISION_SNAPSHOT_INVALID/u)
})

test('legacy EP41 description/divider check：仍走原有已同步路徑', (t) => {
  const f = fixture(t)
  mutateLive(f, s => {
    s.controls.pageTitle = 'EP.41｜legacy'
    s.blocks = [block('heading_2', '節目描述', 'description'), block('paragraph', '介紹', 'intro'), block('divider', '', 'divider'),
      block('heading_1', heading, 'synced-heading'), block('paragraph', '[00:00] 本人原話\n[00:02] 第二句', 'synced-body')]
  })
  const result = f.run(['--expect-title-prefix', 'EP.41｜'])
  assert.equal(result.status, 0, result.stderr)
  assert.equal(mutations(f).length, 0)
  assert.equal(fs.existsSync(path.join(f.out, 'notion-revision-prefix.json')), false)
  assert.match(result.stdout, /already-synced|synced/u)
})

test('revision：超過 100 blocks 分批插入，第二批 after 指向首批最後新 block', (t) => {
  const f = revisionFixture(t)
  const lines = ['[00:00] 本人原話', '[00:02] 第二句', ...Array.from({ length: 103 }, (_, i) => {
    const seconds = i + 3
    return `[${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}] ${'長'.repeat(1940)}${i}`
  })]
  f.canonical = `# ${heading}\n\n${lines.join('\n')}\n`
  fs.writeFileSync(f.source, f.canonical); fs.writeFileSync(f.raw, lines.join('\n') + '\n')
  f.check()
  const result = f.apply(); assert.equal(result.status, 0, result.stderr)
  const appends = mutations(f).filter(c => c.body.children)
  assert.equal(appends.length, 2); assert.equal(appends[0].body.children.length, 100)
  assert.equal(appends[1].body.after, read(path.join(f.out, 'notion-revision-journal.json')).created[99].id)
  assert.equal(fs.readFileSync(path.join(f.out, 'notion-revision-after.txt'), 'utf8'), f.canonical)
})

for (const control of ['crashBeforeAt', 'crashAfterAt']) {
  for (const position of [2, 3, 4]) test(`revision：${control}=${position} 每個 archive 邊界中斷後 resume`, (t) => {
    const f = revisionFixture(t); f.check(); mutateLive(f, s => { s.controls[control] = position })
    assert.notEqual(f.apply().status, 0)
    const result = f.apply(['--resume']); assert.equal(result.status, 0, result.stderr)
    assert.equal(fs.readFileSync(path.join(f.out, 'notion-revision-after.txt'), 'utf8'), f.canonical)
  })
}

for (const position of [5, 6, 7, 8, 9]) test(`revision：rollback mutation #${position} 回應遺失後仍能恢復`, (t) => {
  const f = revisionFixture(t); f.check(); assert.equal(f.apply().status, 0)
  mutateLive(f, s => { s.controls.crashAfterAt = position })
  assert.notEqual(f.apply(['--rollback']).status, 0)
  const result = f.apply(['--rollback']); assert.equal(result.status, 0, result.stderr)
  assert.deepEqual(read(f.live).blocks.map(b => b.id), [...prefix(), ...f.old].map(b => b.id))
})

test('revision：前綴子區塊漂移，零寫入', (t) => {
  const f = revisionFixture(t)
  mutateLive(f, s => { s.blocks[0].has_children = true; s.childTrees.original = [block('paragraph', '子原稿', 'prefix-child')] })
  f.check(); mutateLive(f, s => { s.childTrees.original[0].paragraph.rich_text[0].text.content += '改' })
  resetCalls(f); blocked(f, f.apply(), /REVISION_PREFIX_CHANGED/u)
})

test('revision：中斷後他人封存舊稿不冒充 journal 進度', (t) => {
  const f = revisionFixture(t); f.check(); mutateLive(f, s => { s.controls.failAppendAfter = true })
  assert.notEqual(f.apply().status, 0)
  mutateLive(f, s => {
    s.allBlocks = s.blocks; s.allBlocks.find(b => b.id === 'old-last').archived = true
    s.blocks = s.allBlocks.filter(b => !b.archived)
  })
  resetCalls(f); blocked(f, f.apply(['--resume']), /REVISION_UNEXPECTED_MISSING/u)
})

test('revision：journal 偽造 created prefix ID，recover 零寫入', (t) => {
  const f = revisionFixture(t); f.check(); mutateLive(f, s => { s.controls.failAppendAfter = true })
  assert.notEqual(f.apply().status, 0)
  const file = path.join(f.out, 'notion-revision-journal.json'), journal = read(file)
  journal.created = [block('heading_1', heading, 'original')]; journal.pending_append = null
  write(file, journal); resetCalls(f)
  blocked(f, f.apply(['--rollback']), /REVISION_JOURNAL_INVALID/u)
})


test('revision：pending append 格式改動不能因文字相同而放行', (t) => {
  const f = revisionFixture(t); f.check(); mutateLive(f, s => { s.controls.pendingFormatChange = true })
  const result = f.apply(); assert.notEqual(result.status, 0)
  assert.match(result.stderr, /REVISION_PENDING_PAYLOAD_CHANGED/u)
  assert.ok(mutations(f).every(c => c.path.endsWith('/children')))
})

function threeLineHistory(f) {
  fs.writeFileSync(f.srt, '1\n00:00:00,000 --> 00:00:02,000\n本人原話\n\n2\n00:00:02,000 --> 00:00:03,000\n第二句\n\n3\n00:00:03,000 --> 00:00:04,000\n測試原話0\n')
  mutateLive(f, s => { s.blocks.push(block('paragraph', '[00:03] 測試原話0', 'old-third')) })
}
for (const [name, mutate] of [
  ['刪中間一句', s => { s.blocks.splice(5, 1) }],
  ['刪一整個 block', s => { s.blocks[4] = block('paragraph', '[00:00] 本人原話〔ASR·待確認〕\n[00:02] 第二句', 'combined'); s.blocks.splice(5, 1); s.blocks.splice(4, 1) }],
  ['刪尾段', s => { s.blocks.pop() }],
  ['多一行', s => { s.blocks.push(block('paragraph', '[00:03] 測試原話0', 'extra-line')) }],
  ['兩行對調', s => { [s.blocks[4], s.blocks[5]] = [s.blocks[5], s.blocks[4]] }],
]) test(`revision N1：${name}完整來源 gate 停`, (t) => {
  const f = revisionFixture(t); threeLineHistory(f); mutateLive(f, mutate)
  blocked(f, f.revise(), /REVISION_HISTORY_UNCLASSIFIED/u)
  const report = read(path.join(f.out, 'notion-revision-history-classification.json'))
  assert.equal(report.eligible, false)
  assert.ok(report.sources.every(source => !source.complete_match && source.first_mismatch.position > 0))
  assert.ok(report.sources.every(source => Object.hasOwn(source.first_mismatch, 'live_raw') && Object.hasOwn(source.first_mismatch, 'source_raw')))
})
test('revision N1：完整舊稿過，terminal newline 不成為額外來源行', (t) => {
  const f = revisionFixture(t); threeLineHistory(f); f.check()
  const report = read(path.join(f.out, 'notion-revision-history-classification.json'))
  assert.deepEqual(report.matched_sources, ['asr'])
  assert.equal(report.sources[0].source_lines, 3)
  assert.equal(report.sources[0].first_mismatch, null)
})
test('revision N1：兩個各自不完整的來源不得拼接放行', (t) => {
  const f = revisionFixture(t); threeLineHistory(f)
  fs.writeFileSync(f.source, f.canonical.replace('第二句', '新版第二句'))
  fs.writeFileSync(f.raw, f.canonical.split('\n').slice(2).join('\n').replace('第二句', '新版第二句'))
  mutateLive(f, s => { s.blocks[5] = block('paragraph', '[00:02] 新版第二句', 'old-last') })
  blocked(f, f.revise(), /REVISION_HISTORY_UNCLASSIFIED/u)
  const report = read(path.join(f.out, 'notion-revision-history-classification.json'))
  assert.equal(report.counts.unclassified, 0, '每行可在不同來源命中，仍不能代表完整來源')
  assert.deepEqual(report.matched_sources, [])
})
test('revision N1：ASR 標記只准剝一個，未知空段不忽略', (t) => {
  const f = revisionFixture(t)
  mutateLive(f, s => { s.blocks[4] = block('paragraph', '[00:00] 本人原話〔ASR·待確認〕〔ASR·待確認〕', 'old-first') })
  blocked(f, f.revise(), /REVISION_HISTORY_UNCLASSIFIED/u)
  const g = revisionFixture(t)
  mutateLive(g, s => { s.blocks.push(block('paragraph', '', 'empty-extra')) })
  blocked(g, g.revise(), /REVISION_HISTORY_UNCLASSIFIED/u)
})

function buildHistoryFixture(t) {
  const f = revisionFixture(t)
  const git = (args, input) => {
    const r = spawnSync('git', ['-C', f.root, ...args], { input, encoding: 'utf8', env: { ...process.env,
      GIT_AUTHOR_NAME: 'fixture', GIT_AUTHOR_EMAIL: 'fixture@example.invalid', GIT_COMMITTER_NAME: 'fixture', GIT_COMMITTER_EMAIL: 'fixture@example.invalid' } })
    assert.equal(r.status, 0, r.stderr); return r.stdout.trim()
  }
  git(['init', '--quiet'])
  const table = { global: [['假', '短'], ['假長字', '中間'], ['甲乙', '乙丙'], ['乙丙', '丙丁']], ep60: [['中間', '結果']] }
  f.blob = git(['hash-object', '-w', '--stdin'], JSON.stringify(table))
  const tree = git(['mktree'], `100644 blob ${f.blob}\tfixes.json\n`)
  // Synthetic commit object in an isolated temp repository; no project commit/ref is touched.
  f.commit = git(['commit-tree', tree], 'synthetic history fixture\n')
  fs.writeFileSync(path.join(f.root, 'fixes.json'), JSON.stringify({ global: [['假長字', '工作樹不同']] }))
  fs.writeFileSync(f.srt, '1\n00:00:00,000 --> 00:00:02,000\n假長字\n\n2\n00:00:02,000 --> 00:00:04,000\n甲乙\n')
  mutateLive(f, s => { s.blocks[4] = block('paragraph', '[00:00] 結果〔ASR·待確認〕', 'old-first'); s.blocks[5] = block('paragraph', '[00:02] 丙丁', 'old-last') })
  f.historyArgs = ['--history-build-fixes', `${f.commit}:fixes.json`, '--history-build-stages', 'global,ep60', '--expect-history-build-blob-sha', f.blob]
  return f
}
test('revision N2：git blob 重建、階段順序／長字優先／同長穩定連鎖、snapshot 綁出處', (t) => {
  const f = buildHistoryFixture(t)
  const r = f.revise(f.historyArgs); assert.equal(r.status, 0, r.stderr)
  const report = read(path.join(f.out, 'notion-revision-history-classification.json'))
  assert.deepEqual(report.matched_sources, ['history_build'])
  const binding = read(f.snapshot).source_hashes.history_build
  assert.equal(binding.commit, f.commit); assert.equal(binding.blob_sha, f.blob)
  assert.deepEqual(binding.stages, ['global', 'ep60'])
  assert.equal(binding.srt_sha256, hash(fs.readFileSync(f.srt)))
  assert.match(binding.algorithm, /staged-stable-longest/u)
  f.snapshotHash = hash(fs.readFileSync(f.snapshot)); f.tailHash = read(f.snapshot).tail_sha256
  const applied = f.apply(f.historyArgs); assert.equal(applied.status, 0, applied.stderr)
})
test('revision N2：重建只有一行不同也停，不套工作樹 fixes', (t) => {
  const f = buildHistoryFixture(t)
  mutateLive(f, s => { s.blocks[5] = block('paragraph', '[00:02] 丙丁改', 'old-last') })
  blocked(f, f.revise(f.historyArgs), /REVISION_HISTORY_UNCLASSIFIED/u)
  const report = read(path.join(f.out, 'notion-revision-history-classification.json'))
  assert.equal(report.sources.find(s => s.name === 'history_build').first_mismatch.position, 2)
})
test('revision N2：blob SHA 不符停止，取 blob／stage 失敗不 fallback', (t) => {
  const f = buildHistoryFixture(t)
  blocked(f, f.revise([...f.historyArgs, '--expect-history-build-blob-sha', '0'.repeat(40)]), /REVISION_BUILD_BLOB_SHA_MISMATCH/u)
  assert.equal(read(f.calls).length, 0, '出處壞掉前不抓 live')
  blocked(f, f.revise([...f.historyArgs, '--history-build-fixes', `${f.commit}:missing.json`]), /REVISION_BUILD_GIT_FAILED/u)
  blocked(f, f.revise([...f.historyArgs, '--history-build-stages', 'missing']), /REVISION_BUILD_STAGE_INVALID/u)
})

function nextRevision(f, suffix = '2') {
  const next = path.join(f.root, `canonical-${suffix}.md`)
  const content = f.canonical.replace('第二句', `第二句第${suffix}版`)
  const raw = path.join(f.root, `source-${suffix}.txt`)
  fs.writeFileSync(next, content); fs.writeFileSync(raw, content.split('\n').slice(2).join('\n'))
  const out = path.join(f.root, `out-${suffix}`)
  const args = ['--history-previous-sync', '--transcript', next, '--source-transcript', raw, '--out-dir', out]
  const checkResult = () => f.revise(args)
  const applyResult = (extra = []) => {
    const snapshot = path.join(out, 'notion-revision-prefix.json')
    return f.revise([...args, '--apply', '--expect-prefix-snapshot-sha256', hash(fs.readFileSync(snapshot)), '--expect-live-tail-sha256', read(snapshot).tail_sha256, ...extra])
  }
  return { next, raw, content, out, args, checkResult, applyResult }
}
test('revision N3：complete 寫持久紀錄，換投影後第二次 check/apply 過、resume 與 rollback 還原出處', (t) => {
  const f = revisionFixture(t); f.check(); const applied = f.apply(); assert.equal(applied.status, 0, applied.stderr)
  const stateFile = path.join(f.root, 'data/notion-sync-state.json'), first = read(stateFile)[pageId]
  assert.equal(first.mode, 'append-transcript-revision'); assert.equal(first.page_id, pageId)
  assert.equal(first.source_canonical_path, f.source); assert.equal(first.canonical_path, path.join(fs.realpathSync(f.root), 'data/notion-sync-canonical', pageId, `${first.canonical_sha256}.md`)); assert.equal(fs.readFileSync(first.canonical_path, 'utf8'), f.canonical); assert.equal(first.canonical_sha256, hash(fs.readFileSync(f.source)))
  assert.equal(first.readback_sha256, first.canonical_sha256)
  assert.equal(first.live_tail_sha256, read(path.join(f.out, 'notion-revision-summary.json')).after_tail_sha256)
  assert.equal(first.snapshot_sha256, hash(fs.readFileSync(f.snapshot))); assert.equal(first.out_dir, f.out)
  assert.deepEqual(first.created_ids, read(f.live).blocks.slice(3).map(b => b.id))
  assert.ok(!Number.isNaN(Date.parse(first.synced_at)))
  const n = nextRevision(f); resetCalls(f)
  const checked = n.checkResult(); assert.equal(checked.status, 0, checked.stderr); assert.equal(mutations(f).length, 0)
  const report = read(path.join(n.out, 'notion-revision-history-classification.json'))
  assert.equal(report.previous_sync_tail_hash_match, true); assert.deepEqual(report.matched_sources, ['previous_sync'])
  const second = n.applyResult(); assert.equal(second.status, 0, second.stderr)
  assert.equal(read(stateFile)[pageId].source_canonical_path, n.next)
  resetCalls(f); assert.equal(n.applyResult(['--resume']).status, 0); assert.equal(mutations(f).length, 0)
  const rollback = n.applyResult(['--rollback']); assert.equal(rollback.status, 0, rollback.stderr)
  assert.deepEqual(read(stateFile)[pageId], first)
})
for (const [name, mutate] of [
  ['live 一字', s => { const b = s.blocks.at(-1); b.paragraph.rich_text[0].text.content += '改'; b.paragraph.rich_text[0].plain_text += '改' }],
  ['live 格式', s => { s.blocks.at(-1).paragraph.rich_text[0].annotations.bold = true }],
  ['live 換 ID', s => { s.blocks.at(-1).id += '-changed' }],
]) test(`revision N3：第二次 ${name} 改動 hash 停`, (t) => {
  const f = revisionFixture(t); f.check(); assert.equal(f.apply().status, 0)
  mutateLive(f, mutate); const n = nextRevision(f); resetCalls(f)
  blocked(f, n.checkResult(), /REVISION_PREVIOUS_SYNC_TAIL_CHANGED/u)
})
test('revision N3：紀錄 canonical 檔被換停；缺紀錄不得用其他來源頂替', (t) => {
  const f = revisionFixture(t); f.check(); assert.equal(f.apply().status, 0)
  fs.appendFileSync(read(path.join(f.root, 'data/notion-sync-state.json'))[pageId].canonical_path, '[00:15] 檔案被換\n')
  const n = nextRevision(f); resetCalls(f)
  blocked(f, n.checkResult(), /REVISION_PREVIOUS_CANONICAL_SHA_MISMATCH/u)
  fs.unlinkSync(path.join(f.root, 'data/notion-sync-state.json'))
  blocked(f, n.checkResult(), /REVISION_PREVIOUS_SYNC_INVALID/u)
})
test('revision N3：sidecar 壞掉／他頁紀錄保留／他人改同頁不准覆蓋或回滾', (t) => {
  const f = revisionFixture(t), stateFile = path.join(f.root, 'data/notion-sync-state.json')
  fs.mkdirSync(path.dirname(stateFile), { recursive: true }); write(stateFile, { [otherPageId]: { untouched: true } })
  f.check(); assert.equal(f.apply().status, 0)
  assert.deepEqual(read(stateFile)[otherPageId], { untouched: true })
  const all = read(stateFile); all[pageId].synced_at = 'externally changed'; write(stateFile, all); resetCalls(f)
  blocked(f, f.apply(['--rollback']), /REVISION_SYNC_STATE_CHANGED/u)
  fs.writeFileSync(stateFile, '{broken')
  blocked(f, f.apply(['--resume']), /REVISION_SYNC_STATE_INVALID/u)
  assert.equal(fs.readFileSync(stateFile, 'utf8'), '{broken')
})
test('revision N3：sidecar 寫入前／後實際 child 中斷，journal 可辨識完成與續跑', (t) => {
  for (const when of ['before', 'after']) {
    const f = revisionFixture(t); f.check()
    const loader = path.join(f.root, `crash-state-${when}.mjs`)
    fs.writeFileSync(loader, `import fs from 'node:fs';\nconst rename=fs.renameSync; fs.renameSync=(from,to)=>{ if(String(to).endsWith('/data/notion-sync-state.json')) { ${when === 'before' ? 'process.exit(96);' : 'rename(from,to); process.exit(97);'} } return rename(from,to); };\n`)
    const crashed = f.apply(['--config', 'unused']) // fake API auth bypass still applies
    assert.equal(crashed.status, 0, crashed.stderr)
    // Return to baseline and start another complete operation with --import crash shim.
    assert.equal(f.apply(['--rollback']).status, 0)
    const n = path.join(f.root, `crash-out-${when}`)
    const checked = f.revise(['--out-dir', n]); assert.equal(checked.status, 0, checked.stderr)
    const snapshot = path.join(n, 'notion-revision-prefix.json')
    const args = ['--append-transcript-revision', '--source-transcript', f.raw, '--history-asr-srt', f.srt,
      '--out-dir', n, '--apply', '--expect-prefix-snapshot-sha256', hash(fs.readFileSync(snapshot)), '--expect-live-tail-sha256', read(snapshot).tail_sha256]
    const r = spawnSync(process.execPath, ['--import', path.join(f.root, 'fake-api.mjs'), '--import', loader, f.runner,
      '--page-id', pageId, '--transcript', f.source, '--expect-title-prefix', 'EP.60｜', ...args], {
      encoding: 'utf8', env: { ...process.env, NOTION_TOKEN: 'SYNTHETIC_TEST_ONLY', OPENAPI_MCP_HEADERS: '' } })
    assert.equal(r.status, when === 'before' ? 96 : 97, r.stderr)
    assert.ok(read(path.join(n, 'notion-revision-journal.json')).completed_sync_state)
    const resumed = f.revise([...args, '--resume']); assert.equal(resumed.status, 0, resumed.stderr)
    assert.equal(read(path.join(f.root, 'data/notion-sync-state.json'))[pageId].snapshot_sha256, hash(fs.readFileSync(snapshot)))
  }
})

test('revision N2：取得 blob bytes 的自算 Git SHA 不符也停', (t) => {
  const f = buildHistoryFixture(t)
  const shim = path.join(f.root, 'bad-git-hash.mjs')
  fs.writeFileSync(shim, `import cp from 'node:child_process'; import {syncBuiltinESMExports} from 'node:module';
const original=cp.spawnSync; cp.spawnSync=(command,args,options)=>{ const r=original(command,args,options);
if(command==='git' && args.includes('hash-object')) return {...r,stdout:Buffer.from('0000000000000000000000000000000000000000\\n')}; return r; }; syncBuiltinESMExports();\n`)
  const r = spawnSync(process.execPath, ['--import', path.join(f.root, 'fake-api.mjs'), '--import', shim, f.runner,
    '--page-id', pageId, '--transcript', f.source, '--out-dir', f.out, '--expect-title-prefix', 'EP.60｜',
    '--append-transcript-revision', '--source-transcript', f.raw, '--history-asr-srt', f.srt, ...f.historyArgs], {
    encoding: 'utf8', env: { ...process.env, NOTION_TOKEN: 'SYNTHETIC_TEST_ONLY', OPENAPI_MCP_HEADERS: '' } })
  blocked(f, r, /REVISION_BUILD_BLOB_SHA_MISMATCH/u)
  assert.equal(read(f.calls).length, 0)
})
test('revision N3：第二輪 check 後舊 canonical／sidecar 漂移，apply 零寫入', (t) => {
  const f = revisionFixture(t); f.check(); assert.equal(f.apply().status, 0)
  const n = nextRevision(f); assert.equal(n.checkResult().status, 0); resetCalls(f)
  const copy = read(path.join(f.root, 'data/notion-sync-state.json'))[pageId].canonical_path
  const original = fs.readFileSync(copy)
  fs.appendFileSync(copy, '變動\n')
  blocked(f, n.applyResult(), /REVISION_PREVIOUS_CANONICAL_SHA_MISMATCH/u)
  fs.writeFileSync(copy, original)
  const stateFile = path.join(f.root, 'data/notion-sync-state.json'), all = read(stateFile)
  all[pageId].out_dir += '-external'; write(stateFile, all)
  blocked(f, n.applyResult(), /REVISION_SYNC_STATE_CHANGED/u)
})

test('revision N3：complete 不接受被換回 prior；rolled-back 不接受 completed 或 resume', (t) => {
  const f = revisionFixture(t); f.check(); assert.equal(f.apply().status, 0)
  const stateFile = path.join(f.root, 'data/notion-sync-state.json'), completed = read(stateFile)
  write(stateFile, {}); resetCalls(f)
  blocked(f, f.apply(['--resume']), /REVISION_SYNC_STATE_CHANGED/u)
  write(stateFile, completed); assert.equal(f.apply(['--rollback']).status, 0)
  resetCalls(f); blocked(f, f.apply(['--resume']), /REVISION_ROLLBACK_IN_PROGRESS/u)
  write(stateFile, completed)
  blocked(f, f.apply(['--rollback']), /REVISION_SYNC_STATE_CHANGED/u)
})
test('revision N3：rollback sidecar 還原前／後中斷，持久 intent 可續回滾', (t) => {
  for (const when of ['before', 'after']) {
    const f = revisionFixture(t); f.check(); assert.equal(f.apply().status, 0)
    const loader = path.join(f.root, `crash-restore-${when}.mjs`)
    fs.writeFileSync(loader, `import fs from 'node:fs';\nconst rename=fs.renameSync; fs.renameSync=(from,to)=>{ if(String(to).endsWith('/data/notion-sync-state.json')) { ${when === 'before' ? 'process.exit(98);' : 'rename(from,to); process.exit(99);'} } return rename(from,to); };\n`)
    const r = spawnSync(process.execPath, ['--import', path.join(f.root, 'fake-api.mjs'), '--import', loader, f.runner,
      '--page-id', pageId, '--transcript', f.source, '--out-dir', f.out, '--expect-title-prefix', 'EP.60｜',
      '--append-transcript-revision', '--source-transcript', f.raw, '--history-asr-srt', f.srt, '--apply', '--rollback',
      '--expect-prefix-snapshot-sha256', f.snapshotHash, '--expect-live-tail-sha256', f.tailHash], {
      encoding: 'utf8', env: { ...process.env, NOTION_TOKEN: 'SYNTHETIC_TEST_ONLY', OPENAPI_MCP_HEADERS: '' } })
    assert.equal(r.status, when === 'before' ? 98 : 99, r.stderr)
    assert.equal(read(path.join(f.out, 'notion-revision-journal.json')).pending_sync_restore, true)
    const recovered = f.apply(['--rollback']); assert.equal(recovered.status, 0, recovered.stderr)
    assert.equal(read(path.join(f.root, 'data/notion-sync-state.json'))[pageId], undefined)
    assert.deepEqual(read(f.live).blocks.map(b => b.id), [...prefix(), ...f.old].map(b => b.id))
  }
})


test('revision N4：完成後原地覆寫工作檔，第二次改版 check/apply 過且舊副本保留', (t) => {
  const f = revisionFixture(t); f.check(); assert.equal(f.apply().status, 0)
  const first = read(path.join(f.root, 'data/notion-sync-state.json'))[pageId]
  const n = nextRevision(f)
  fs.writeFileSync(f.source, n.content)
  const args = n.args.map(value => value === n.next ? f.source : value)
  resetCalls(f)
  const checked = f.revise(args); assert.equal(checked.status, 0, checked.stderr)
  assert.equal(mutations(f).length, 0)
  const snapshot = path.join(n.out, 'notion-revision-prefix.json')
  const applied = f.revise([...args, '--apply', '--expect-prefix-snapshot-sha256', hash(fs.readFileSync(snapshot)),
    '--expect-live-tail-sha256', read(snapshot).tail_sha256])
  assert.equal(applied.status, 0, applied.stderr)
  assert.equal(fs.readFileSync(first.canonical_path, 'utf8'), f.canonical)
  const second = read(path.join(f.root, 'data/notion-sync-state.json'))[pageId]
  assert.equal(second.source_canonical_path, f.source); assert.notEqual(second.canonical_path, first.canonical_path)
})
for (const kind of ['changed', 'missing']) test(`revision N4：副本 ${kind} check/resume/rollback 停且零寫入`, (t) => {
  const f = revisionFixture(t); f.check(); assert.equal(f.apply().status, 0)
  const copy = read(path.join(f.root, 'data/notion-sync-state.json'))[pageId].canonical_path
  if (kind === 'changed') fs.writeFileSync(copy, fs.readFileSync(copy, 'utf8').replace('含 0 支', '含 1 支')); else fs.unlinkSync(copy)
  const error = kind === 'changed' ? /REVISION_PREVIOUS_CANONICAL_SHA_MISMATCH/u : /REVISION_PREVIOUS_CANONICAL_MISSING/u
  const n = nextRevision(f); resetCalls(f)
  blocked(f, n.checkResult(), error)
  blocked(f, f.apply(['--resume']), error)
  blocked(f, f.apply(['--rollback']), error)
})
for (const when of ['before', 'after']) test(`revision N4：completion 副本寫入 ${when} 真實中斷可 resume`, (t) => {
  const f = revisionFixture(t); f.check()
  const loader = path.join(f.root, `crash-copy-${when}.mjs`)
  fs.writeFileSync(loader, `import fs from 'node:fs';
const open=fs.openSync, close=fs.closeSync; let copyFd;
fs.openSync=(file,flags,...rest)=>{if(String(file).includes('/notion-sync-canonical/') && flags==='wx'){${when === 'before' ? 'process.exit(94);' : 'copyFd=open(file,flags,...rest); return copyFd;'}}return open(file,flags,...rest);};
fs.closeSync=(fd)=>{const r=close(fd); if(fd===copyFd)process.exit(95);return r;};
`)
  const r = spawnSync(process.execPath, ['--import', path.join(f.root, 'fake-api.mjs'), '--import', loader, f.runner,
    '--page-id', pageId, '--transcript', f.source, '--out-dir', f.out, '--expect-title-prefix', 'EP.60｜',
    '--append-transcript-revision', '--source-transcript', f.raw, '--history-asr-srt', f.srt, '--apply',
    '--expect-prefix-snapshot-sha256', f.snapshotHash, '--expect-live-tail-sha256', f.tailHash], {
    encoding: 'utf8', env: { ...process.env, NOTION_TOKEN: 'SYNTHETIC_TEST_ONLY', OPENAPI_MCP_HEADERS: '' } })
  assert.equal(r.status, when === 'before' ? 94 : 95, r.stderr)
  const journal = read(path.join(f.out, 'notion-revision-journal.json'))
  assert.equal(journal.phase, 'completion'); assert.ok(journal.completed_sync_state)
  assert.equal(fs.existsSync(journal.completed_sync_state.canonical_path), when === 'after')
  resetCalls(f)
  const resumed = f.apply(['--resume']); assert.equal(resumed.status, 0, resumed.stderr)
  assert.equal(mutations(f).length, 0)
  const completed = read(path.join(f.root, 'data/notion-sync-state.json'))[pageId]
  assert.equal(fs.readFileSync(completed.canonical_path, 'utf8'), f.canonical)
  assert.equal(read(path.join(f.out, 'notion-revision-journal.json')).phase, 'complete')
})

// R3 live append returned paragraph.icon=null; absent/null must be equivalent only here.
test('revision R4 icon：live 形狀 icon:null 真 CLI 完成，舊 root 全封存', (t) => {
  const f = revisionFixture(t)
  mutateLive(f, s => { s.controls.liveIconNull = true })
  f.check(); resetCalls(f)
  const result = f.apply()
  assert.equal(result.status, 0, result.stderr)
  assert.equal(read(path.join(f.out, 'notion-revision-journal.json')).phase, 'complete')
  assert.deepEqual(read(f.live).blocks.slice(0, 3), prefix())
  assert.equal(read(f.live).blocks.at(-1).paragraph.icon, null)
  assert.equal(mutations(f).filter(c => c.body.archived === true).length, f.old.length)
})

const iconA = { type: 'emoji', emoji: '📝' }
const iconB = { type: 'emoji', emoji: '📌' }
for (const [name, expected, actual, removeIcon] of [
  ['無→有', undefined, { icon: iconA }, false],
  ['有→無', iconA, { icon: null }, false],
  ['有→缺省', iconA, { icon: null }, true],
  ['icon A→B', iconA, { icon: iconB }, false],
  ['其他欄位漂移', undefined, { icon: null, color: 'red' }, false],
  ['其他 null 欄位', undefined, { icon: null, future_field: null }, false],
]) test(`revision R4 icon：${name} 真 CLI 停於 archive 前`, (t) => {
  const f = revisionFixture(t)
  if (expected !== undefined) {
    const source = fs.readFileSync(f.runner, 'utf8')
    const anchor = '  const headers = loadNotionHeaders(options.config).headers\n  const file = (name) =>'
    assert.equal(source.split(anchor).length, 2)
    fs.writeFileSync(f.runner, source.replace(anchor,
      `  expectedBlocks.find(b => b.type === 'paragraph').paragraph.icon = ${JSON.stringify(expected)}\n${anchor}`))
  }
  mutateLive(f, s => { s.controls.targetPayload = actual; s.controls.removeIcon = removeIcon })
  f.check(); resetCalls(f)
  const result = f.apply()
  assert.notEqual(result.status, 0, result.stdout)
  assert.match(result.stderr, /REVISION_PENDING_PAYLOAD_CHANGED/u)
  assert.equal(mutations(f).length, 1, '只送 append，禁止 archive 任一舊稿')
  assert.ok(f.old.every(old => read(f.live).blocks.some(b => b.id === old.id)))
})

test('revision R4 icon：heading_3 null 邊界；heading_1 與其他 null 欄位維持精確', () => {
  const source = fs.readFileSync(process.env.SYNC_RUNNER || path.join(toolsDir, 'sync-transcript-to-notion.mjs'), 'utf8')
  const match = source.match(/function revisionTargetProjection\(block\) \{[\s\S]*?\n\}/u)
  assert.ok(match)
  const project = new Function(`${match[0]}; return revisionTargetProjection`)()
  for (const type of ['paragraph', 'heading_3']) {
    const absent = block(type, '目標內容', 'target')
    const nullable = structuredClone(absent); nullable[type].icon = null
    assert.deepEqual(project(nullable), project(absent))
    for (const icon of [iconA, iconB]) {
      const actual = structuredClone(nullable); actual[type].icon = icon
      assert.notDeepEqual(project(actual), project(absent))
    }
    const a = structuredClone(absent), b = structuredClone(absent)
    a[type].icon = iconA; b[type].icon = iconB
    assert.notDeepEqual(project(a), project(b))
    b[type].icon = { ...iconA, future_field: null }
    assert.notDeepEqual(project(a), project(b), '非 null icon 每一欄仍比較')
  }
  const h1 = block('heading_1', '目標內容', 'target'), h1Null = structuredClone(h1)
  h1Null.heading_1.icon = null
  assert.notDeepEqual(project(h1Null), project(h1))
})

// 2026-10-10 EP60／EP61：Notion 尾段是我們自己由上一版閱讀投影同步的（EP60 含補回空窗、EP61 含插播廣告標示），
// asr／history_build 都認不出；用出處可驗、SHA 綁定的上一版閱讀稿當完整單一來源，一句不同仍停。
// Codex 審查：任意檔案不能當來源（否則可把擷取下來的手改尾段洗成「已知」），出處只認同頁同步回執或 git commit blob。
function historyCanonicalFixture(t) {
  const f = revisionFixture(t)
  mutateLive(f, s => {
    s.blocks[4] = block('paragraph', '[00:00] [插播廣告（非主持人口播）] 舊版第一句', 'old-first')
    s.blocks[5] = block('paragraph', '[00:02] 舊版第二句', 'old-last')
  })
  f.previousText = '# 逐字稿（正式上架音檔，非錄音母帶 · 含 0 支短影音標記 · ASR 初稿未聽校）\n\n[00:00] [插播廣告（非主持人口播）] 舊版第一句\n[00:02] 舊版第二句\n'
  f.previous = path.join(f.root, 'previous.notion.md')
  fs.writeFileSync(f.previous, f.previousText)
  f.previousSha = hash(Buffer.from(f.previousText))
  f.receipt = path.join(f.root, 'notion-append-sync-state.json')
  fs.writeFileSync(f.receipt, JSON.stringify({ [pageId]: { mode: 'append-only', page_id: pageId, canonical_path: f.previous,
    canonical_sha256: f.previousSha, mutation_performed: true } }))
  f.historyArgs = ['--history-canonical', f.previous, '--history-canonical-receipt', f.receipt, '--expect-history-canonical-sha256', f.previousSha]
  return f
}
test('revision history-canonical：同頁回執證明出處、尾段整段相同才放行，快照綁出處', (t) => {
  const f = historyCanonicalFixture(t)
  const r = f.revise(f.historyArgs); assert.equal(r.status, 0, r.stderr)
  const report = read(path.join(f.out, 'notion-revision-history-classification.json'))
  assert.deepEqual(report.matched_sources, ['history_canonical'])
  const binding = read(f.snapshot).source_hashes.history_canonical
  assert.equal(binding.kind, 'receipt'); assert.equal(binding.sha256, f.previousSha)
  assert.equal(binding.receipt_sha256, hash(fs.readFileSync(f.receipt)))
  f.snapshotHash = hash(fs.readFileSync(f.snapshot)); f.tailHash = read(f.snapshot).tail_sha256
  const applied = f.apply(f.historyArgs); assert.equal(applied.status, 0, applied.stderr)
})
test('revision history-canonical：尾段一句被改就停；check 後上一版檔被換也停', (t) => {
  const f = historyCanonicalFixture(t)
  mutateLive(f, s => { s.blocks[5] = block('paragraph', '[00:02] 舊版第二句（本人手改）', 'old-last') })
  blocked(f, f.revise(f.historyArgs), /REVISION_HISTORY_UNCLASSIFIED/u)
  const g = historyCanonicalFixture(t)
  assert.equal(g.revise(g.historyArgs).status, 0)
  g.snapshotHash = hash(fs.readFileSync(g.snapshot)); g.tailHash = read(g.snapshot).tail_sha256
  fs.appendFileSync(g.previous, '[00:04] 偷加一句\n')
  blocked(g, g.apply(g.historyArgs), /REVISION_HISTORY_CANONICAL_(SHA_MISMATCH|PROVENANCE)/u)
})
test('revision history-canonical：沒有出處、他頁回執、回執 SHA 或預期 SHA 不符，一律零寫入拒絕', (t) => {
  const f = historyCanonicalFixture(t)
  // 把手改尾段擷取成合法投影檔：沒有回執就不能當來源。
  blocked(f, f.revise(['--history-canonical', f.previous, '--expect-history-canonical-sha256', f.previousSha]), /REVISION_HISTORY_CANONICAL_PROVENANCE_REQUIRED/u)
  blocked(f, f.revise(['--history-canonical', f.previous, '--history-canonical-receipt', f.receipt]), /REVISION_HISTORY_CANONICAL_PROVENANCE_REQUIRED/u)
  fs.writeFileSync(f.receipt, JSON.stringify({ other: { mode: 'append-only', page_id: 'other', canonical_sha256: f.previousSha, mutation_performed: true } }))
  blocked(f, f.revise(f.historyArgs), /REVISION_HISTORY_CANONICAL_PROVENANCE/u)
  fs.writeFileSync(f.receipt, JSON.stringify({ [pageId]: { mode: 'append-only', page_id: pageId, canonical_sha256: 'a'.repeat(64), mutation_performed: true } }))
  blocked(f, f.revise(f.historyArgs), /REVISION_HISTORY_CANONICAL_PROVENANCE/u)
  const g = historyCanonicalFixture(t)
  blocked(g, g.revise(['--history-canonical', g.previous, '--history-canonical-receipt', g.receipt, '--expect-history-canonical-sha256', 'b'.repeat(64)]), /REVISION_HISTORY_CANONICAL_SHA_MISMATCH/u)
})
test('revision history-canonical：git commit blob 可當出處；舊版快照缺欄位仍可 apply', (t) => {
  const f = historyCanonicalFixture(t)
  const git = (args, input) => {
    const r = spawnSync('git', ['-C', f.root, ...args], { input, encoding: 'utf8', env: { ...process.env,
      GIT_AUTHOR_NAME: 'fixture', GIT_AUTHOR_EMAIL: 'fixture@example.invalid', GIT_COMMITTER_NAME: 'fixture', GIT_COMMITTER_EMAIL: 'fixture@example.invalid' } })
    assert.equal(r.status, 0, r.stderr); return r.stdout.trim()
  }
  git(['init', '--quiet'])
  const blob = git(['hash-object', '-w', '--stdin'], f.previousText)
  const tree = git(['mktree'], `100644 blob ${blob}\tprevious.notion.md\n`)
  const commit = git(['commit-tree', tree], 'synthetic previous projection\n')
  const args = ['--history-canonical', `${commit}:previous.notion.md`, '--expect-history-canonical-sha256', f.previousSha]
  const r = f.revise(args); assert.equal(r.status, 0, r.stderr)
  assert.equal(read(f.snapshot).source_hashes.history_canonical.kind, 'git')
  // 舊程式寫的快照沒有 history_canonical 欄位：不帶新選項時要視同 null 而照常 apply。
  const g = revisionFixture(t); g.check()
  const snap = read(g.snapshot); delete snap.source_hashes.history_canonical
  fs.chmodSync(g.snapshot, 0o600); fs.writeFileSync(g.snapshot, `${JSON.stringify(snap, null, 2)}\n`)
  g.snapshotHash = hash(fs.readFileSync(g.snapshot))
  const applied = g.apply(); assert.equal(applied.status, 0, applied.stderr)
})
// Codex R2：完成寫入會改寫 data/notion-sync-state.json，本次 out-dir 也會被寫；拿它們當回執會讓 resume／rollback 永久卡住。
test('revision history-canonical：本次會被改寫的 sync-state 或 out-dir 內檔案不能當回執', (t) => {
  const f = historyCanonicalFixture(t)
  const inOut = path.join(f.out, 'receipt-copy.json')
  fs.mkdirSync(f.out, { recursive: true }); fs.copyFileSync(f.receipt, inOut)
  blocked(f, f.revise(['--history-canonical', f.previous, '--history-canonical-receipt', inOut, '--expect-history-canonical-sha256', f.previousSha]), /REVISION_HISTORY_CANONICAL_RECEIPT_MUTABLE/u)
  const syncState = path.join(f.root, 'data/notion-sync-state.json')
  fs.mkdirSync(path.dirname(syncState), { recursive: true }); fs.copyFileSync(f.receipt, syncState)
  blocked(f, f.revise(['--history-canonical', f.previous, '--history-canonical-receipt', syncState, '--expect-history-canonical-sha256', f.previousSha]), /REVISION_HISTORY_CANONICAL_RECEIPT_MUTABLE/u)
})
// Codex R3：out-dir 內的 symlink 會在 summary rename 時被取代；宣告路徑、父目錄實路徑＋檔名、完整實路徑都要查。
test('revision history-canonical：out-dir 內指向外部回執的 symlink 也不能當回執，且不動到兩者', (t) => {
  const f = historyCanonicalFixture(t)
  fs.mkdirSync(f.out, { recursive: true })
  const link = path.join(f.out, 'notion-revision-summary.json')
  fs.symlinkSync(f.receipt, link)
  const before = fs.readFileSync(f.receipt)
  blocked(f, f.revise(['--history-canonical', f.previous, '--history-canonical-receipt', link, '--expect-history-canonical-sha256', f.previousSha]), /REVISION_HISTORY_CANONICAL_RECEIPT_MUTABLE/u)
  assert.ok(fs.lstatSync(link).isSymbolicLink()); assert.deepEqual(fs.readFileSync(f.receipt), before)
})
// 舊版程式寫的 snapshot／journal 沒有 history_canonical 欄位：升級後 partial resume 與 complete rollback 都要照常。
function legacyStrip(f) {
  const snap = read(f.snapshot); delete snap.source_hashes.history_canonical
  fs.chmodSync(f.snapshot, 0o600); fs.writeFileSync(f.snapshot, `${JSON.stringify(snap, null, 2)}\n`)
  f.snapshotHash = hash(fs.readFileSync(f.snapshot))
  const journalPath = path.join(f.out, 'notion-revision-journal.json')
  const journal = read(journalPath); delete journal.source_hashes.history_canonical
  if (Object.hasOwn(journal, 'snapshot_sha256')) journal.snapshot_sha256 = f.snapshotHash
  if (journal.completed_sync_state) journal.completed_sync_state.snapshot_sha256 = f.snapshotHash
  fs.writeFileSync(journalPath, `${JSON.stringify(journal, null, 2)}\n`)
  // 舊版完成時寫入的 sync-state 也綁同一份（舊）snapshot SHA。
  const statePath = path.join(f.root, 'data/notion-sync-state.json')
  if (fs.existsSync(statePath)) {
    const state = read(statePath)
    if (state[pageId]?.snapshot_sha256) { state[pageId].snapshot_sha256 = f.snapshotHash; fs.writeFileSync(statePath, `${JSON.stringify(state, null, 2)}\n`) }
  }
}
test('revision 升級：舊版 partial journal（append 已生效、回應遺失）新版 resume 完成，snapshot bytes 不變', (t) => {
  const f = revisionFixture(t); f.check()
  mutateLive(f, s => { s.controls.failAppendAfter = true }); assert.notEqual(f.apply().status, 0)
  legacyStrip(f); const snapBytes = fs.readFileSync(f.snapshot)
  resetCalls(f); const r = f.apply(['--resume']); assert.equal(r.status, 0, r.stderr)
  assert.deepEqual(fs.readFileSync(f.snapshot), snapBytes)
  assert.equal(fs.readFileSync(path.join(f.out, 'notion-revision-after.txt'), 'utf8'), f.canonical)
})
test('revision 升級：舊版 complete 後新版 rollback，原 block 順序還原、snapshot bytes 不變', (t) => {
  const f = revisionFixture(t); f.check(); assert.equal(f.apply().status, 0)
  legacyStrip(f); const snapBytes = fs.readFileSync(f.snapshot)
  resetCalls(f); const r = f.apply(['--rollback']); assert.equal(r.status, 0, r.stderr)
  const live = read(f.live).blocks.filter(b => !b.archived)
  assert.deepEqual(live.slice(-3).map(b => b.id), ['old-heading', 'old-first', 'old-last'])
  assert.deepEqual(fs.readFileSync(f.snapshot), snapBytes)
})

test('append-only: prefix changes during a multi-batch append, second PATCH is refused', (t) => {
  const f = fixture(t)
  fs.writeFileSync(f.source, `# ${heading}\n\n` + Array.from({ length: 104 }, (_, i) => `[00:00] 第${i}句本人原話。\n` + '字'.repeat(1900)).join('\n\n') + '\n')
  const snapshotHash = check(f)
  assert.ok(read(path.join(f.out, 'notion-append-only-check-summary.json')).append_blocks > 100)
  mutateLive(f, state => { state.controls.mutatePrefixAfterAppend = true })
  const result = apply(f, snapshotHash)
  assert.notEqual(result.status, 0)
  assert.match(result.stderr, /APPEND_PREFIX_CHANGED/u)
  assert.equal(mutations(f).length, 1)
  const applied = read(f.live).blocks
  assert.equal(applied.length, 103, 'keep first batch and all original blocks; never delete partial append')
  assert.ok(applied[0].paragraph.rich_text[0].text.content.includes('改'))
})

// --- JP-58（本人 2026-11-19）：未校對稿直接放並標明；既有逐字稿保留；失敗回寫一行 ---
const unproofreadHeading = '逐字稿（未校對 · 正式上架音檔，非錄音母帶 · 含 0 支短影音標記 · ASR 初稿未聽校）'
const unproofreadCanonical = `# ${unproofreadHeading}\n\n[00:00] 本人原話\n[00:02] 第二句\n`

test('JP-58 未校對稿：heading 開頭標明「未校對」原樣寫入頁尾並全文讀回', (t) => {
  const f = fixture(t)
  fs.writeFileSync(f.source, unproofreadCanonical)
  const snapshotHash = check(f)
  const result = apply(f, snapshotHash)
  assert.equal(result.status, 0, result.stderr)
  const actual = read(f.live).blocks
  assert.deepEqual(actual.slice(0, 3), prefix())
  assert.equal(actual[3].heading_1.rich_text[0].text.content, unproofreadHeading)
  assert.ok(actual[3].heading_1.rich_text[0].text.content.startsWith('逐字稿（未校對'))
  assert.equal(fs.readFileSync(path.join(f.out, 'notion-append-after.txt'), 'utf8'), unproofreadCanonical)
  resetCalls(f)
  assert.equal(check(f), snapshotHash)
  assert.equal(read(path.join(f.out, 'notion-append-only-check-summary.json')).live_state, 'synced')
  assert.equal(mutations(f).length, 0)
})

test('JP-58 冪等：頁尾已有不含「未校對」的逐字稿（EP70 校對版形狀）→ existing，零寫入，apply 拒絕', (t) => {
  const f = fixture(t)
  fs.writeFileSync(f.source, unproofreadCanonical)
  mutateLive(f, (state) => { state.blocks.push(block('heading_1', heading, 'proofread-heading'), block('paragraph', '[00:03] 校對過的稿', 'proofread-body')) })
  const snapshotHash = check(f)
  const plan = read(path.join(f.out, 'notion-append-only-check-summary.json'))
  assert.equal(plan.live_state, 'existing')
  assert.equal(plan.append_blocks, 0)
  assert.equal(plan.existing_transcript_blocks, 2)
  resetCalls(f)
  blocked(f, apply(f, snapshotHash), /APPEND_EXISTING_TRANSCRIPT_KEPT/u)
  assert.equal(read(f.live).blocks.length, 5)
})

test('JP-58 冪等：頁尾已有不同的未校對稿 → 仍停，不取代', (t) => {
  const f = fixture(t)
  fs.writeFileSync(f.source, unproofreadCanonical)
  mutateLive(f, (state) => { state.blocks.push(block('heading_1', unproofreadHeading, 'old'), block('paragraph', '[00:00] 不同內容', 'old-body')) })
  resetCalls(f)
  blocked(f, f.run(['--append-only']), /APPEND_DIFFERENT_TRANSCRIPT/u)
})

test('JP-58 校對版 canonical 照舊：既有不同逐字稿仍停（不被 existing 規則放寬）', (t) => {
  const f = fixture(t)
  mutateLive(f, (state) => { state.blocks.push(block('heading_1', heading, 'old'), block('paragraph', '[00:00] 不同內容', 'old-body')) })
  resetCalls(f)
  blocked(f, f.run(['--append-only']), /APPEND_DIFFERENT_TRANSCRIPT/u)
})

function fakeNotion({ blocks = prefix(), title = 'EP.70｜測試頁', failPatch = null } = {}) {
  const state = { blocks: structuredClone(blocks), calls: [] }
  const request = async (_headers, method, endpoint, body) => {
    state.calls.push({ method, endpoint, body })
    if (method === 'GET' && endpoint.startsWith('/pages/')) return { properties: { Name: { type: 'title', title: [{ plain_text: title }] } } }
    if (method === 'GET' && endpoint.includes('/children')) return { results: state.blocks, has_more: false }
    if (method === 'PATCH' && endpoint.endsWith('/children')) {
      if (failPatch) throw new Error(failPatch)
      const created = body.children.map((child, i) => ({ ...structuredClone(child), id: `note-${state.blocks.length}-${i}`, has_children: false }))
      for (const child of created) child.paragraph.rich_text = child.paragraph.rich_text.map((run) => ({ ...run, plain_text: run.text.content }))
      state.blocks.push(...created)
      return { results: created }
    }
    throw new Error(`UNEXPECTED ${method} ${endpoint}`)
  }
  return { state, request }
}

async function syncModule(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'notion-jp58-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  fs.mkdirSync(path.join(root, 'lib'))
  fs.copyFileSync(path.join(toolsDir, 'sync-transcript-to-notion.mjs'), path.join(root, 'sync.mjs'))
  fs.copyFileSync(path.join(toolsDir, 'lib/transcript-reading-heading.mjs'), path.join(root, 'lib/transcript-reading-heading.mjs'))
  const config = path.join(root, 'notion.toml')
  fs.writeFileSync(config, '[mcp_servers.notion.env]\nOPENAPI_MCP_HEADERS = \'{"Authorization":"Bearer SYNTHETIC_TEST_ONLY"}\'\n')
  return { mod: await import(path.join(root, 'sync.mjs')), config }
}
const exactPage = '41041c31-5276-8102-9079-c8544de18a94'

test('JP-58 頁尾判斷：none／existing（校對版）／unproofread；只讀', async (t) => {
  const { mod, config } = await syncModule(t)
  const cases = [
    [prefix(), 'none'],
    [[...prefix(), block('heading_1', heading, 'h')], 'existing'],
    [[...prefix(), block('heading_2', '逐字稿（含短影音標示）', 'legacy')], 'existing'],
    [[...prefix(), block('heading_1', unproofreadHeading, 'u')], 'unproofread'],
    [[...prefix(), block('heading_1', heading, 'a'), block('heading_1', heading, 'b')], 'existing'],
    [[block('heading_1', 'EP.30 口播逐字稿', 'script'), ...prefix()], 'unknown'],
    [[...prefix(), block('heading_1', heading, 'p'), block('heading_1', unproofreadHeading, 'u')], 'unknown'],
    [[...prefix(), block('heading_3', '逐字稿草稿', 'x')], 'unknown'],
  ]
  for (const [blocks, expected] of cases) {
    const notion = fakeNotion({ blocks })
    const tail = await mod.inspectTranscriptTail({ pageId: exactPage, titlePrefix: 'EP.70｜', config, request: notion.request })
    assert.equal(tail.state, expected)
    assert.equal(notion.state.calls.filter((c) => c.method !== 'GET').length, 0)
  }
  await assert.rejects(mod.inspectTranscriptTail({ pageId: exactPage, titlePrefix: 'EP.71｜', config, request: fakeNotion().request }), /POSTRECORD_TITLE_MISMATCH/u)
})

test('JP-58 失敗回寫：最底下恰好一行、帶錯誤原文、遮蔽 token、前面 block 一個不動', async (t) => {
  const { mod, config } = await syncModule(t)
  const notion = fakeNotion()
  const before = structuredClone(notion.state.blocks)
  const raw = 'GET /blocks/x/children -> HTTP 401: API token is invalid. Authorization: Bearer ntn_SYNTHETIC0123456789\nsecond line'
  const receipt = await mod.appendPageErrorLine({ pageId: exactPage, titlePrefix: 'EP.70｜', config, rawError: raw,
    at: new Date('2026-11-20T02:30:00Z'), request: notion.request })
  assert.deepEqual(notion.state.blocks.slice(0, -1), before)
  const last = notion.state.blocks.at(-1)
  assert.equal(last.type, 'paragraph')
  const text = last.paragraph.rich_text.map((r) => r.text.content).join('')
  assert.equal(text, receipt.text)
  assert.ok(text.startsWith('逐字稿未寫入（未校對稿） 2026-11-20 10:30：GET /blocks/x/children -> HTTP 401: API token is invalid.'), text)
  assert.doesNotMatch(text, /ntn_SYNTHETIC|\n/u)
  assert.equal(notion.state.calls.filter((c) => c.method === 'PATCH').length, 1)
  assert.equal(notion.state.calls.find((c) => c.method === 'PATCH').body.children.length, 1)
  const tail = await mod.inspectTranscriptTail({ pageId: exactPage, titlePrefix: 'EP.70｜', config, request: notion.request })
  assert.equal(tail.error_lines, 1)
  assert.equal(tail.state, 'none')
})

test('JP-58 失敗回寫本身失敗：一次就停、不重試、錯誤往外丟', async (t) => {
  const { mod, config } = await syncModule(t)
  const notion = fakeNotion({ failPatch: 'PATCH /blocks/x/children -> HTTP 503: Service Unavailable' })
  await assert.rejects(mod.appendPageErrorLine({ pageId: exactPage, titlePrefix: 'EP.70｜', config, rawError: 'x', request: notion.request }), /HTTP 503/u)
  assert.equal(notion.state.calls.filter((c) => c.method === 'PATCH').length, 1)
})

test('JP-58 失敗行落在快照前綴之後：之後的追加接在它後面，前綴與失敗行都不動', (t) => {
  const f = fixture(t)
  fs.writeFileSync(f.source, unproofreadCanonical)
  const snapshotHash = check(f)
  mutateLive(f, (state) => { state.blocks.push(block('paragraph', '逐字稿未寫入（未校對稿） 2026-11-21 08:30：HTTP 503', 'note')) })
  resetCalls(f)
  const result = apply(f, snapshotHash)
  assert.equal(result.status, 0, result.stderr)
  const actual = read(f.live).blocks
  assert.deepEqual(actual.slice(0, 3), prefix())
  assert.equal(actual[3].id, 'note')
  assert.equal(actual[4].heading_1.rich_text[0].text.content, unproofreadHeading)
  assert.equal(fs.readFileSync(path.join(f.out, 'notion-append-after.txt'), 'utf8'), unproofreadCanonical)
  assert.equal(mutations(f).length, 1)
  resetCalls(f)
  assert.equal(check(f), snapshotHash)
  assert.equal(read(path.join(f.out, 'notion-append-only-check-summary.json')).live_state, 'synced')
})
