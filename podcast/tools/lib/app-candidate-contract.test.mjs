import test from 'node:test'
import assert from 'node:assert/strict'
import {
  APP_CANDIDATE_SCHEMA, APP_CANDIDATE_GATES, appCandidateSha256 as sha,
  appPackageCandidateIdentity, freezeAppCandidate, planAppCandidatePromotion,
  projectNotionCandidate, validateNotionSnapshot, validateNotionDoubleRead,
} from './app-candidate-contract.mjs'

const author = { id: 'claude-app', provider: 'anthropic', session_id: 'app-session' }
const codex = { id: 'codex-reviewer', provider: 'openai', session_id: 'codex-session' }
const second = { id: 'claude-second', provider: 'anthropic', session_id: 'second-session' }
const time = '2026-10-20T12:00:00Z'
const clone = value => structuredClone(value)
function base() {
  const sourceFiles = { 'sources/research.md': '已驗來源 123 元；數字不得無依據改動。' }
  const identity = {
    episode: 'ep65', slot: 'wed', package_id: sha('package'), package_revision: '1',
    manifest_sha256: sha('manifest'), package_consumable: true, dry_run: false,
    skill: { id: 'jiucai-podcast-app', version: '1.0.0', sha256: sha('skill') },
    sources: Object.entries(sourceFiles).map(([rel, bytes]) => ({ rel, sha256: sha(bytes), bytes: Buffer.byteLength(bytes) })),
  }
  const currentFiles = { 'broadcast-script.md': '市場觀察。\n\n', 'title-and-description.md': '本週觀察。\n\n' }
  const candidate = freezeAppCandidate({ identity, files: currentFiles, author, last_editor: author })
  return qualify({ candidate, currentFiles, sourceFiles })
}
function receipt(candidate, role, actor) {
  const raw_text = [
    `APP_CANDIDATE_SUBJECT_SHA256: ${candidate.subject_sha256}`,
    `APP_CANDIDATE_SOURCE_SHA256: ${candidate.source_sha256}`,
    `APP_CANDIDATE_ROLE: ${role}`, 'APP_CANDIDATE_VERDICT: ACCEPT',
    `APP_CANDIDATE_ACTOR_ID: ${actor.id}`, `APP_CANDIDATE_PROVIDER: ${actor.provider}`,
    `APP_CANDIDATE_SESSION_ID: ${actor.session_id}`,
    '測試 fixture，沒有呼叫真實模型；僅驗證資料契約。',
  ].join('\n')
  return { raw_text, raw_sha256: sha(raw_text), subject_sha256: candidate.subject_sha256,
    source_sha256: candidate.source_sha256, candidate_revision: candidate.candidate_revision,
    actor, verdict: 'ACCEPT', exit_code: 0, receipt_id: `fixture-${role}`, completed_at: time }
}
function qualify({ candidate, currentFiles, sourceFiles }) {
  const evidence = Object.fromEntries(['self_review', 'independent_review', 'second_read', ...APP_CANDIDATE_GATES].map(role => [role, receipt(candidate, role, role === 'independent_review' ? codex : role === 'second_read' ? second : author)]))
  evidence.owner_approval = { decision: 'APPROVE', subject_sha256: candidate.subject_sha256,
    candidate_revision: candidate.candidate_revision, owner_id: 'owner', raw_text: 'fixture owner approval', raw_sha256: sha('fixture owner approval'), approved_at: time }
  const expected = { identity: clone(candidate.identity), package_consumable: true,
    owner_id: 'owner', registry_sha256: sha('registry'), canonical_base_sha256: sha('canonical'),
    ...(candidate.notion ? { notion_page_id: candidate.notion.page_id } : {}) }
  const runtime = { registry: { episode: 'ep65', slot: 'wed', sha256: expected.registry_sha256 },
    canonical_sha256: expected.canonical_base_sha256, recording_binding: null,
    production_lock: { held: true, kind: 'production-tick', episode: 'ep65', writer_count: 1, holder: 'consumer', receipt_sha256: sha('lock') },
    consumer: { schema_version: APP_CANDIDATE_SCHEMA, app_provenance_supported: true, author_policy_supported: true, implementation_sha256: sha('fixture-consumer') } }
  return { candidate, currentFiles, sourceFiles, expected, evidence, runtime }
}
function denied(input, code) {
  const result = planAppCandidatePromotion(input)
  assert.equal(result.ok, false)
  assert.equal(result.status, 'BLOCKED')
  assert.ok(result.errors.includes(code), JSON.stringify(result.errors))
  assert.deepEqual(result.operations, [])
  return result
}
const textBlock = (id, type, text, has_children = false) => ({ object: 'block', id, type, has_children,
  [type]: { rich_text: [{ type: 'text', text: { content: text } }] } })
const list = (parent_id, start_cursor, results, next_cursor = null) => ({ parent_id, start_cursor,
  raw_json: JSON.stringify({ object: 'list', results: results.map(block => ({ ...block, parent: parent_id === 'exact-candidate-page' ? { type: 'page_id', page_id: parent_id } : { type: 'block_id', block_id: parent_id } })), has_more: next_cursor !== null, next_cursor }) })
function notionRead(start = '2026-10-20T10:00:00Z', end = '2026-10-20T10:00:01Z') {
  const page = JSON.stringify({ object: 'page', id: 'exact-candidate-page', last_edited_time: '2026-10-20T09:00:00Z', properties: { candidate: 'ep65-v1' } })
  return { page_id: 'exact-candidate-page', read_started_at: start, read_completed_at: end,
    page_before_raw_json: page, page_after_raw_json: page,
    children: [
      list('exact-candidate-page', null, [textBlock('h1', 'heading_1', 'broadcast-script.md'), textBlock('p1', 'paragraph', '市場觀察。', true)], 'cursor-2'),
      list('p1', null, [textBlock('nested', 'bulleted_list_item', '已驗來源。')]),
      list('exact-candidate-page', 'cursor-2', [textBlock('h2', 'heading_1', 'title-and-description.md'), textBlock('p2', 'paragraph', '本週觀察。')]),
    ] }
}
function notionPair() { return [notionRead(), notionRead('2026-10-20T10:00:02Z', '2026-10-20T10:00:03Z')] }
function changeBlock(read, id, update) {
  for (const entry of read.children) {
    const json = JSON.parse(entry.raw_json)
    const block = json.results.find(item => item.id === id)
    if (block) update(block)
    entry.raw_json = JSON.stringify(json)
  }
}

test('完整 fixture 只產未執行 plan，輸入不被修改', () => {
  const input = base()
  const before = clone(input)
  const result = planAppCandidatePromotion(input)
  assert.equal(result.ok, true)
  assert.equal(result.status, 'PLAN_READY_NOT_APPLIED')
  assert.deepEqual(result.operations, [])
  assert.equal(result.plan.action, 'request-existing-controlled-consumer')
  assert.deepEqual(input, before)
})

test('exporter 原始 manifest bytes 與 generation 正確配接，乾跑包永遠不採用', () => {
  const input = base()
  const manifest = { schema: 'jcv-app-package/1', episode: 'ep65', slot: 'wed', generation: 2,
    consumable: false, dry_run: true, skill: input.candidate.identity.skill,
    files: input.candidate.identity.sources.map(({ rel, ...rest }) => ({ path: rel, ...rest })) }
  const bytes = JSON.stringify(manifest)
  const identity = appPackageCandidateIdentity({ manifest, manifest_bytes: bytes, package_id: sha(bytes) })
  assert.equal(identity.package_revision, '2')
  assert.equal(identity.manifest_sha256, identity.package_id)
  assert.throws(() => appPackageCandidateIdentity({ manifest, manifest_bytes: `${bytes}\n`, package_id: sha(bytes) }), /PACKAGE_ID_BYTES_MISMATCH/u)
  input.candidate = freezeAppCandidate({ identity, files: input.currentFiles, author, last_editor: author })
  const fixture = qualify(input)
  // 即使外部錯把 expected 設為可消費，candidate 綁定的乾跑事實仍會拒絕。
  denied(fixture, 'PACKAGE_NOT_CONSUMABLE')
  const expectedDry = base()
  expectedDry.expected.package_consumable = false
  denied(expectedDry, 'PACKAGE_NOT_CONSUMABLE')
})

test('錯集、舊包、舊revision、Skill漂移與來源SHA不符逐項拒絕', () => {
  for (const mutate of [
    identity => { identity.episode = 'ep64' },
    identity => { identity.package_id = sha('old-package') },
    identity => { identity.package_revision = '2' },
    identity => { identity.skill.version = '0.9.0' },
    identity => { identity.skill.sha256 = sha('other-skill') },
    identity => { identity.sources[0].sha256 = sha('old-source') },
  ]) {
    const input = base()
    mutate(input.expected.identity)
    denied(input, 'IDENTITY_MISMATCH')
  }
})

test('稿件改一字需新 revision；舊自審、review 與 owner approval 一起失效', () => {
  const input = base()
  input.currentFiles['broadcast-script.md'] = '市場預測。\n\n'
  denied(input, 'CANDIDATE_FILES_CHANGED')
  const next = freezeAppCandidate({ identity: input.candidate.identity, files: input.currentFiles, author, last_editor: author })
  assert.notEqual(next.candidate_revision, input.candidate.candidate_revision)
  input.candidate = next
  const result = denied(input, 'EVIDENCE_SELF_REVIEW_STALE')
  assert.ok(result.errors.includes('EVIDENCE_INDEPENDENT_REVIEW_STALE'))
  assert.ok(result.errors.includes('OWNER_APPROVAL_MISSING_OR_STALE'))
})

test('路徑穿越、非白名單與缺來源拒絕', () => {
  const input = base()
  assert.throws(() => freezeAppCandidate({ identity: input.candidate.identity, files: { ...input.currentFiles, '../draft.md': 'unsafe' }, author, last_editor: author }), /FILES_NOT_EXACT_ALLOWLIST/u)
  const identity = clone(input.candidate.identity)
  identity.sources[0].rel = '../source.md'
  assert.throws(() => freezeAppCandidate({ identity, files: input.currentFiles, author, last_editor: author }), /INVALID_SOURCE_PATH/u)
  delete input.sourceFiles['sources/research.md']
  denied(input, 'SOURCE_MISSING_OR_CHANGED:sources/research.md')
})

test('來源或單位／可播數字檢查未通過，不因其他 fixture 簽 ACCEPT 放行', () => {
  for (const role of ['source_ledger', 'facts_and_numbers', 'valuations', 'fixed_units', 'event_windows']) {
    const input = base()
    input.evidence[role].verdict = 'REJECT'
    input.evidence[role].exit_code = 1
    denied(input, `EVIDENCE_${role.toUpperCase()}_NOT_ACCEPTED`)
  }
})

test('原文遺失、被改、沒有當版簽認，以及 actor 被換名拒絕', () => {
  const missing = base()
  missing.evidence.independent_review.raw_text = ''
  denied(missing, 'EVIDENCE_INDEPENDENT_REVIEW_RAW_MISSING_OR_CHANGED')
  const changed = base()
  changed.evidence.independent_review.raw_text += '新增一句'
  denied(changed, 'EVIDENCE_INDEPENDENT_REVIEW_RAW_MISSING_OR_CHANGED')
  const forged = base()
  forged.evidence.independent_review.raw_text = '摘要說已接受'
  forged.evidence.independent_review.raw_sha256 = sha('摘要說已接受')
  denied(forged, 'EVIDENCE_INDEPENDENT_REVIEW_RAW_BINDING_MISSING')
  const actor = base()
  actor.evidence.independent_review.actor.id = 'renamed-reviewer'
  denied(actor, 'EVIDENCE_INDEPENDENT_REVIEW_RAW_BINDING_MISSING')
})

test('最後修改者重做自審；同模型不能充跨模型反證；第二讀須另一session', () => {
  const self = base()
  self.evidence.self_review = receipt(self.candidate, 'self_review', second)
  denied(self, 'SELF_REVIEW_NOT_LAST_EDITOR')
  const cross = base()
  cross.evidence.independent_review = receipt(cross.candidate, 'independent_review', second)
  denied(cross, 'REVIEW_NOT_CROSS_MODEL')
  const duplicate = base()
  duplicate.evidence.second_read = receipt(duplicate.candidate, 'second_read', author)
  denied(duplicate, 'SECOND_READ_NOT_SEPARATE_SESSION')
})

test('錄音 binding 存在或未知，registry切集、canonical漂移、多writer與不支援consumer都阻擋', () => {
  for (const [code, mutate] of [
    ['RECORDING_BINDING_PRESENT', input => { input.runtime.recording_binding = { recorded: false, sha256: sha('binding-exists') } }],
    ['RECORDING_BINDING_UNKNOWN', input => { delete input.runtime.recording_binding }],
    ['REGISTRY_CHANGED_OR_UNKNOWN', input => { input.runtime.registry.episode = 'ep66' }],
    ['CANONICAL_DRIFT_OR_UNKNOWN', input => { input.runtime.canonical_sha256 = sha('changed') }],
    ['SINGLE_WRITER_LOCK_NOT_PROVEN', input => { input.runtime.production_lock.writer_count = 2 }],
    ['CONSUMER_UNSUPPORTED', input => { delete input.runtime.consumer }],
  ]) {
    const input = base()
    mutate(input)
    denied(input, code)
  }
})

test('Notion完整讀取含跨頁、nested與raw／投影各自SHA', () => {
  const reads = notionPair()
  const snapshot = validateNotionSnapshot(reads[0], 'exact-candidate-page')
  assert.equal(snapshot.ok, true)
  assert.deepEqual(snapshot.block_ids, ['h1', 'p1', 'nested', 'h2', 'p2'])
  assert.notEqual(snapshot.raw_sha256, snapshot.content_sha256)
  assert.equal(validateNotionDoubleRead(reads, 'exact-candidate-page').ok, true)
  const projection = projectNotionCandidate(reads[1], 'exact-candidate-page')
  assert.equal(projection.files['broadcast-script.md'], '市場觀察。\n\n- 已驗來源。\n\n')
  assert.notEqual(projection.files_sha256, projection.notion_content_sha256)
})

test('Notion錯頁、漏分頁、漏nested、重複block、孤兒讀取與synced block拒絕', () => {
  const wrong = notionRead()
  assert.equal(validateNotionSnapshot(wrong, 'other-page').ok, false)
  const missing = notionRead()
  missing.children.pop()
  assert.ok(validateNotionSnapshot(missing, missing.page_id).errors.includes('NOTION_MISSING_OR_DUPLICATE_PAGE'))
  const nested = notionRead()
  nested.children.splice(1, 1)
  assert.equal(validateNotionSnapshot(nested, nested.page_id).ok, false)
  const duplicate = notionRead()
  changeBlock(duplicate, 'p2', block => { block.id = 'p1' })
  assert.equal(validateNotionSnapshot(duplicate, duplicate.page_id).ok, false)
  const orphan = notionRead()
  orphan.children.push(list('other-parent', null, []))
  assert.ok(validateNotionSnapshot(orphan, orphan.page_id).errors.includes('NOTION_ORPHAN_CHILD_READ'))
  const synced = notionRead()
  changeBlock(synced, 'nested', block => { block.type = 'synced_block'; block.synced_block = {} })
  assert.equal(validateNotionSnapshot(synced, synced.page_id).ok, false)
})

test('Notion頁讀中競爭與兩次nested文字改動都拒絕', () => {
  const read = notionRead()
  read.page_after_raw_json = read.page_after_raw_json.replace('09:00:00', '09:00:01')
  assert.ok(validateNotionSnapshot(read, read.page_id).errors.includes('NOTION_EDIT_DURING_READ'))
  const reads = notionPair()
  changeBlock(reads[1], 'nested', block => { block.bulleted_list_item.rich_text[0].text.content = '改一字。' })
  assert.ok(validateNotionDoubleRead(reads, reads[0].page_id).errors.includes('NOTION_EDIT_CONFLICT'))
})

test('Notion凍結後再編輯，不覆蓋 canonical，只回 BLOCKED plan', () => {
  const input = base()
  const reads = notionPair()
  input.currentFiles = projectNotionCandidate(reads[1], reads[1].page_id).files
  input.candidate = freezeAppCandidate({ identity: input.candidate.identity, files: input.currentFiles, author, last_editor: author, notion_reads: reads, notion_page_id: reads[0].page_id })
  const fixture = qualify(input)
  fixture.currentNotionReads = clone(reads)
  assert.equal(planAppCandidatePromotion(fixture).ok, true)
  for (const read of fixture.currentNotionReads) changeBlock(read, 'nested', block => { block.bulleted_list_item.rich_text[0].text.content = '競爭編輯。' })
  denied(fixture, 'NOTION_CHANGED_SINCE_FREEZE')
})

test('Notion稿件投影必須真同版；無法安全投影的格式不默默遺漏', () => {
  const input = base()
  const reads = notionPair()
  assert.throws(() => freezeAppCandidate({ identity: input.candidate.identity, files: input.currentFiles, author, last_editor: author, notion_reads: reads, notion_page_id: reads[0].page_id }), /NOTION_PROJECTION_FILES_MISMATCH/u)
  changeBlock(reads[0], 'nested', block => { block.bulleted_list_item.rich_text[0].annotations = { bold: true } })
  assert.throws(() => projectNotionCandidate(reads[0], reads[0].page_id), /NOTION_PROJECTION_UNSUPPORTED_FORMATTING/u)
})

test('畸形 intake、null evidence/runtime 都回 BLOCKED，不拋 runner 例外', () => {
  for (const input of [undefined, null, [], {}, { candidate: { schema_version: APP_CANDIDATE_SCHEMA } },
    { ...base(), evidence: null }, { ...base(), runtime: null }, { ...base(), candidate: { ...base().candidate, identity: null } }]) {
    const result = planAppCandidatePromotion(input)
    assert.equal(result.ok, false)
    assert.equal(result.status, 'BLOCKED')
    assert.deepEqual(result.operations, [])
  }
})
