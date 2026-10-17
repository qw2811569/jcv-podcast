import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { recordAudienceBriefRevision, verifyAudienceBriefRevision, audienceBriefRevisionFiles } from './audience-brief-revision.mjs'
import { voiceDefenseCandidates } from './voice-defense-candidates.mjs'
import { reviewerContext } from '../run-podcast-delivery-job.mjs'
import { lineDiff, factTokens, renderRevisionDiff } from './revision-diff.mjs'

const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
const digest = value => sha(JSON.stringify(value))
const REASON = 'fixture review accepted for isolated test only, no editorial claim.'

// Mirrors what runDeliveryJob persists in state.accepted at ACCEPT time.
function fixture(t, ep = 'ep58') {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'audience-revision-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const write = (p, value) => {
    fs.mkdirSync(path.dirname(path.join(root, p)), { recursive: true })
    fs.writeFileSync(path.join(root, p), typeof value === 'string' ? value : JSON.stringify(value))
  }
  const job = `data/delivery-jobs/${ep}`
  write('episode-registry.json', { schema_version: 1, episodes: { [ep]: { episode: Number(ep.slice(2)), slot_type: 'wed', air_date: '2026-10-14' } } })
  const original = '{"brief":"promoted"}'
  write(`${ep}/cowork/audience-brief-promotion.json`, {
    schema_version: 'audience-brief-promotion/v1', episode: ep, promoted_at: '2026-10-14T08:00:00Z',
    staged: { path: `${ep}/cowork/staged/audience-brief.json`, sha256: sha(original), bytes: original.length },
    canonical: { path: `${ep}/audience-brief.json`, sha256: sha(original), bytes: original.length },
  })
  const build = (revised, { stepsEnd = '2026-10-14T09:30:00Z', inputsExtra = {}, codexFacts = null, briefExtraInputs = [] } = {}) => {
    write(`${ep}/audience-brief.json`, revised)
    const script = '# 第一段\n大家好。\n# 第二段\n每週對帳單。'
    const briefText = phase => JSON.stringify({ episode: ep, phase, task: `${phase} task`,
      required_inputs: [{ role: 'market_pack', path: `${ep}/market-pack.json`, sha256: 'a'.repeat(64), bytes: 10 }, ...briefExtraInputs] })
    for (const phase of ['research', 'writing']) write(`${ep}/cowork/brief.${phase}.json`, briefText(phase))
    const scriptPath = `${job}/round-1/snapshot/broadcast-script.md`
    write(scriptPath, script)
    const voicePath = `${job}/round-1/voice-candidates.json`
    write(voicePath, { schema_version: 'voice-defense-candidates/v1', script_sha256: sha(script), candidates: voiceDefenseCandidates(script) })
    const voiceSha = sha(fs.readFileSync(path.join(root, voicePath)))
    const inputs = { [`${ep}/cowork/staged/broadcast-script.md`]: sha(script), [`${ep}/cowork/staged/research-pack.md`]: sha('research snapshot'),
      [`${ep}/cowork/staged/title-and-description.md`]: sha('title snapshot'),
      [`${ep}/cowork/brief.research.json`]: sha(briefText('research')), [`${ep}/cowork/brief.writing.json`]: sha(briefText('writing')),
      $cowork_self_review: digest(['ok']), ...(typeof inputsExtra === 'function' ? inputsExtra() : inputsExtra) }
    // Full delivery proposal: seven support files and three canonical copies.
    const proposal = Object.fromEntries(['research-claude.md', 'research-codex.md', 'editorial-debate.md', 'editorial-thesis.md',
      'rundown.md', 'script-focus-contract.json', 'research.md', 'draft.md', 'title-and-description.md']
      .map(name => [name, { source: `${ep}/${name}`, before: sha(name), after: sha(name) }]))
    proposal['audience-brief.json'] = { source: `${ep}/audience-brief.json`, before: sha(revised), after: sha(revised) }
    proposal['draft.md'] = { source: `${ep}/cowork/staged/broadcast-script.md`, before: null, after: sha(script) }
    proposal['research.md'] = { source: `${ep}/cowork/staged/research-pack.md`, before: null, after: sha('research snapshot') }
    proposal['title-and-description.md'] = { source: `${ep}/cowork/staged/title-and-description.md`, before: null, after: sha('title snapshot') }
    const subject = digest({ inputs, proposal })
    const review = { verdict: 'ACCEPT', subject_sha256: subject, issues: [], reason: REASON, ...(codexFacts ? { changed_facts_verified: codexFacts } : {}),
      ...(Number(ep.slice(2)) >= 59 ? { voice_defense_audit: { script_sha256: sha(script), candidates_sha256: voiceSha,
        dispositions: Object.fromEntries(voiceDefenseCandidates(script).map(row => [row.id, 'KEEP'])) } } : {}) }
    write(`${job}/codex-review-1.json`, review)
    write(`${job}/claude-final-1.json`, review)
    const researchPath = `${job}/round-1/snapshot/research-pack.md`
    const titlePath = `${job}/round-1/snapshot/title-and-description.md`
    write(researchPath, 'research snapshot')
    write(titlePath, 'title snapshot')
    const contextPath = `${job}/round-1/review-context.json`
    const memoPath = `${job}/claude-review-1.md`
    write(memoPath, 'independent Claude memo')
    const contextBytes = JSON.stringify(reviewerContext(root, ep, inputs))
    write(contextPath, contextBytes)
    const accepted = { subject, proposal, reviews: [`${job}/codex-review-1.json`, `${job}/claude-final-1.json`],
      snapshot: { [scriptPath]: sha(script), [researchPath]: sha('research snapshot'), [titlePath]: sha('title snapshot') },
      voice_candidates: { path: voicePath, sha256: voiceSha },
      reviewer_context: { path: contextPath, sha256: sha(contextBytes) },
      review_mode: 'post-writing-mutual-review', claude_memo: memoPath, review_scope: { mode: 'full', reason: 'fixture first round' },
      review_roles: { author: 'claude-code', claude: 'same-model-second-read', codex: 'cross-model-independent-review' },
      model_steps: [
        { label: 'claude-review', code: 0, started_at: '2026-10-14T09:00:00Z', finished_at: '2026-10-14T09:10:00Z' },
        { label: 'codex-review', code: 0, started_at: '2026-10-14T09:10:00Z', finished_at: '2026-10-14T09:20:00Z' },
        { label: 'claude-final-review', code: 0, started_at: '2026-10-14T09:20:00Z', finished_at: stepsEnd },
      ] }
    return { accepted, inputs }
  }
  const state = { prepared: null }
  const record = ({ revised = '{"brief":"revised by delivery review"}', at = '2026-10-14T10:00:00Z', mutate = x => x, stepsEnd, attempt = 1,
    inputsExtra = {}, codexFacts = null, briefExtraInputs = [], rounds = [] } = {}) => {
    const { accepted, inputs } = build(revised, { stepsEnd, inputsExtra, codexFacts, briefExtraInputs })
    const final = mutate(accepted)
    return recordAudienceBriefRevision({ root, ep, airDate: '2026-10-14', accepted: final, acceptedSha256: digest(final), inputs,
      attempt, clock: () => new Date(at), prepared: state.prepared, onPrepared: ref => { state.prepared = ref }, rounds })
  }
  const verify = () => verifyAudienceBriefRevision(root, ep, { airDate: '2026-10-14' })
  const pointer = () => JSON.parse(fs.readFileSync(path.join(root, ep, 'cowork/audience-brief-revision.json'), 'utf8'))
  const recordJson = () => JSON.parse(fs.readFileSync(path.join(root, pointer().path), 'utf8'))
  return { root, ep, write, record, verify, pointer, recordJson, state }
}

test('送審採用與升格不同的受眾簡報時，當下寫不可變收據並可離線驗證', t => {
  const f = fixture(t)
  assert.ok(f.record())
  const result = f.verify()
  assert.equal(result.ok, true, result.issues?.join('\n'))
  assert.equal(result.recordedAt, '2026-10-14T10:00:00.000Z')
})

test('EP59 起收據重用 delivery 完整簽名契約（含口吻帳本）', t => {
  const f = fixture(t, 'ep59')
  f.record()
  assert.equal(f.verify().ok, true, f.verify().issues?.join('\n'))
  const voice = f.recordJson().acceptance.voice_candidates_snapshot.path
  fs.chmodSync(path.join(f.root, voice), 0o600)
  fs.writeFileSync(path.join(f.root, voice), '{}')
  assert.equal(f.verify().ok, false)
})

test('採用的就是升格原版時不寫收據', t => {
  const f = fixture(t)
  assert.equal(f.record({ revised: '{"brief":"promoted"}' }), null)
  assert.equal(f.verify().ok, false)
})

test('同一版重跑不重寫、不衝突，時間保留第一次', t => {
  const f = fixture(t)
  const first = f.record()
  assert.deepEqual(f.record({ at: '2026-10-14T11:00:00Z' }), first)
  assert.equal(f.verify().recordedAt, '2026-10-14T10:00:00.000Z')
})

test('審查完成時間晚於記錄時間就不寫', t => {
  const f = fixture(t)
  assert.throws(() => f.record({ stepsEnd: '2026-10-14T10:30:00Z' }), /AUDIENCE_REVISION_TIME_ORDER/u)
})

test('同一份審查原文列兩次不能冒充雙方', t => {
  const f = fixture(t)
  assert.throws(() => f.record({ mutate: accepted => ({ ...accepted, reviews: [accepted.reviews[0], accepted.reviews[0]] }) }),
    /AUDIENCE_REVISION_REVIEW_INVALID/u)
})

test('受眾簡報採用後再改一個 byte 就不認', t => {
  const f = fixture(t)
  f.record()
  fs.appendFileSync(path.join(f.root, f.ep, 'audience-brief.json'), ' ')
  assert.equal(f.verify().ok, false)
})

test('證據閉包含所有快照；任一快照被改都不認', t => {
  const f = fixture(t)
  f.record()
  const files = audienceBriefRevisionFiles(f.root, f.ep)
  const record = f.recordJson()
  for (const p of [record.audience.snapshot.path, record.acceptance.accepted_snapshot.path, ...record.acceptance.reviews.map(r => r.path)]) {
    assert.ok(files.includes(p), p)
  }
  const review = record.acceptance.reviews[1].path
  fs.chmodSync(path.join(f.root, review), 0o600)
  fs.writeFileSync(path.join(f.root, review), '{}')
  assert.equal(f.verify().ok, false)
})

test('別集的收據指標不認', t => {
  const f = fixture(t)
  f.record()
  const pointerFile = path.join(f.root, f.ep, 'cowork/audience-brief-revision.json')
  fs.writeFileSync(pointerFile, JSON.stringify({ ...f.pointer(), episode: 'ep99' }))
  assert.equal(f.verify().ok, false)
})

test('第二次修訂保留上一份收據並遞迴驗證來源鏈；指向無關檔就不認', t => {
  const f = fixture(t)
  const first = f.record()
  f.record({ revised: '{"brief":"revised twice"}', at: '2026-10-14T12:00:00Z' })
  const result = f.verify()
  assert.equal(result.ok, true, result.issues?.join('\n'))
  const second = f.recordJson()
  assert.deepEqual(second.previous_revision, { path: first.path, sha256: first.sha256 })
  for (const p of audienceBriefRevisionFiles(f.root, f.ep)) assert.ok(fs.existsSync(path.join(f.root, p)), p)
  assert.ok(audienceBriefRevisionFiles(f.root, f.ep).includes(first.path))
  // Forge: previous points at an unrelated file under the same directory with a matching SHA.
  const unrelated = `${f.ep}/cowork/audience-brief-revisions/unrelated.json`
  f.write(unrelated, { schema_version: 'audience-brief-revision/v1', episode: 'ep99' })
  const forged = { ...second, previous_revision: { path: unrelated, sha256: sha(fs.readFileSync(path.join(f.root, unrelated))) } }
  const forgedPath = `${path.dirname(f.pointer().path)}/forged-record.json`
  f.write(forgedPath, `${JSON.stringify(forged, null, 2)}\n`)
  fs.writeFileSync(path.join(f.root, f.ep, 'cowork/audience-brief-revision.json'),
    JSON.stringify({ ...f.pointer(), path: forgedPath, sha256: sha(fs.readFileSync(path.join(f.root, forgedPath))) }))
  assert.equal(f.verify().ok, false)
})

test('收據路徑經過 symlink 或逃出本集目錄就不認', t => {
  const f = fixture(t)
  f.record()
  const dir = path.join(f.root, f.ep, 'cowork/audience-brief-revisions')
  const moved = `${dir}-real`
  fs.renameSync(dir, moved)
  fs.symlinkSync(moved, dir)
  assert.equal(f.verify().ok, false)
  fs.rmSync(dir)
  fs.renameSync(moved, dir)
  assert.equal(f.verify().ok, true)
  fs.writeFileSync(path.join(f.root, f.ep, 'cowork/audience-brief-revision.json'), JSON.stringify({ ...f.pointer(), path: `${f.ep}/cowork/audience-brief-revisions/../../../etc/passwd` }))
  assert.equal(f.verify().ok, false)
})

test('被引用的當輪原件（稿、研究包、標題快照、互審讀入契約與其兩份 brief、Claude 初讀）都封存並驗證', t => {
  const f = fixture(t)
  f.record()
  const record = f.recordJson()
  const sources = record.acceptance.inputs_snapshots.map(item => item.source_path).sort()
  assert.deepEqual(sources, [`${f.ep}/cowork/brief.research.json`, `${f.ep}/cowork/brief.writing.json`,
    `data/delivery-jobs/${f.ep}/claude-review-1.md`, `data/delivery-jobs/${f.ep}/round-1/review-context.json`,
    `data/delivery-jobs/${f.ep}/round-1/snapshot/broadcast-script.md`, `data/delivery-jobs/${f.ep}/round-1/snapshot/research-pack.md`,
    `data/delivery-jobs/${f.ep}/round-1/snapshot/title-and-description.md`].sort())
  for (const item of record.acceptance.inputs_snapshots) assert.ok(audienceBriefRevisionFiles(f.root, f.ep).includes(item.path), item.path)
  const research = record.acceptance.inputs_snapshots.find(item => item.source_path.endsWith('research-pack.md')).path
  fs.chmodSync(path.join(f.root, research), 0o600)
  fs.writeFileSync(path.join(f.root, research), 'changed')
  assert.equal(f.verify().ok, false)
})

test('審查角色依 delivery 檔名核對，Codex 原文冒充 Claude 最後確認不認', t => {
  const f = fixture(t)
  assert.throws(() => f.record({ mutate: accepted => {
    const copy = `data/delivery-jobs/${f.ep}/codex-review-2.json`
    fs.copyFileSync(path.join(f.root, accepted.reviews[0]), path.join(f.root, copy))
    return { ...accepted, reviews: [accepted.reviews[0], copy] }
  } }), /AUDIENCE_REVISION_REVIEW_INVALID/u)
})

test('同版重跑前完整重驗：快照被改就不回舊收據', t => {
  const f = fixture(t)
  f.record()
  const review = f.recordJson().acceptance.reviews[0].path
  fs.chmodSync(path.join(f.root, review), 0o600)
  fs.writeFileSync(path.join(f.root, review), '{}')
  assert.throws(() => f.record(), /AUDIENCE_REVISION/u)
})

test('寫 record 前先把預期 SHA 與時間交給 delivery 保存；中斷後重跑重建同一份', t => {
  const f = fixture(t)
  // Simulate: onPrepared persisted, then crash before the record was created.
  const first = f.record()
  const prepared = f.state.prepared
  assert.equal(prepared.sha256, first.sha256)
  assert.equal(prepared.recorded_at, '2026-10-14T10:00:00.000Z')
  const recordFile = path.join(f.root, first.path)
  fs.chmodSync(recordFile, 0o600)
  fs.rmSync(recordFile)
  fs.rmSync(path.join(f.root, f.ep, 'cowork/audience-brief-revision.json'))
  const again = f.record({ at: '2026-10-14T11:00:00Z' })
  assert.deepEqual(again, first, '用保存的時間重建出同一份 bytes')
})

test('沒有預期紀錄的孤兒 record（例如被改過時間）不會被重新認領', t => {
  const f = fixture(t)
  const first = f.record()
  const recordFile = path.join(f.root, first.path)
  const forged = JSON.parse(fs.readFileSync(recordFile, 'utf8'))
  forged.recorded_at = '2026-10-14T23:59:00.000Z'
  fs.chmodSync(recordFile, 0o600)
  fs.writeFileSync(recordFile, `${JSON.stringify(forged, null, 2)}\n`)
  fs.rmSync(path.join(f.root, f.ep, 'cowork/audience-brief-revision.json'))
  f.state.prepared = null
  assert.throws(() => f.record(), /AUDIENCE_REVISION_ORPHAN/u)
})



test('accepted 缺角色紀錄、三件快照、Claude 初讀、或審查輪次不一致，一律不寫', t => {
  for (const [label, mutate] of [
    ['no roles', accepted => { const { review_roles, ...rest } = accepted; return rest }],
    ['wrong roles', accepted => ({ ...accepted, review_roles: { author: 'claude-code', claude: 'x', codex: 'y' } })],
    ['one snapshot', accepted => ({ ...accepted, snapshot: Object.fromEntries(Object.entries(accepted.snapshot).slice(0, 1)) })],
    ['no memo', accepted => { const { claude_memo, ...rest } = accepted; return rest }],
    ['memo other round', accepted => ({ ...accepted, claude_memo: accepted.claude_memo.replace('claude-review-1', 'claude-review-2') })],
    ['review other round', accepted => {
      const other = accepted.reviews[1].replace('claude-final-1', 'claude-final-2')
      return { ...accepted, reviews: [accepted.reviews[0], other] }
    }],
  ]) {
    const f = fixture(t)
    f.write(`data/delivery-jobs/${f.ep}/claude-review-2.md`, 'other round memo')
    f.write(`data/delivery-jobs/${f.ep}/claude-final-2.json`, '{}')
    assert.throws(() => f.record({ mutate }), /AUDIENCE_REVISION_REVIEW_INVALID/u, label)
  }
})

test('互審讀入契約內容不是本集時不寫', t => {
  const f = fixture(t)
  assert.throws(() => f.record({ mutate: accepted => {
    fs.writeFileSync(path.join(f.root, accepted.reviewer_context.path), JSON.stringify({ schema_version: 'podcast-review-context/v1', episode: 'ep99' }))
    return { ...accepted, reviewer_context: { ...accepted.reviewer_context, sha256: sha(fs.readFileSync(path.join(f.root, accepted.reviewer_context.path))) } }
  } }), /AUDIENCE_REVISION_REVIEW_INVALID/u)
})

test('提案檔案集合不完整、Claude 初讀不是被採用的那份、審查輪次與收據不同，都不寫', t => {
  for (const [label, mutate, attempt, message] of [
    ['partial proposal', accepted => ({ ...accepted, proposal: { 'audience-brief.json': accepted.proposal['audience-brief.json'] } }), 1, /提案檔案集合/u],
    ['memo not adopted', accepted => ({ ...accepted, proposal: { ...accepted.proposal,
      'research-claude.md': { source: 'x', before: null, after: sha('something else') } } }), 1, /Claude 初讀原文不是被採用/u],
    ['round differs from attempt', accepted => accepted, 2, /審查輪次與收據/u],
  ]) {
    const f = fixture(t)
    assert.throws(() => f.record({ mutate, attempt }), message, label)
  }
})


test('單位更正與送審修訂不在同一條來源鏈：有更正收據時不寫修訂收據', t => {
  const f = fixture(t)
  f.write(`${f.ep}/cowork/audience-brief-correction.json`, { schema_version: 'audience-brief-correction/v1', episode: f.ep })
  assert.throws(() => f.record(), /AUDIENCE_REVISION_CORRECTION_UNSUPPORTED/u)
})

test('互審讀入契約要列出與被審 inputs 相同的兩份 brief', t => {
  const f = fixture(t)
  assert.throws(() => f.record({ mutate: accepted => {
    const file = path.join(f.root, accepted.reviewer_context.path)
    const context = JSON.parse(fs.readFileSync(file, 'utf8'))
    context.briefs[0].sha256 = 'a'.repeat(64)
    fs.writeFileSync(file, JSON.stringify(context))
    return { ...accepted, reviewer_context: { ...accepted.reviewer_context, sha256: sha(fs.readFileSync(file)) } }
  } }), /互審讀入契約/u)
})

test('三件快照必須就是雙方採用的版本，換掉研究包快照就不認', t => {
  const f = fixture(t)
  assert.throws(() => f.record({ mutate: accepted => {
    const research = Object.keys(accepted.snapshot).find(file => file.endsWith('/research-pack.md'))
    fs.writeFileSync(path.join(f.root, research), 'another research version')
    return { ...accepted, snapshot: { ...accepted.snapshot, [research]: sha('another research version') } }
  } }), /快照不是雙方採用的版本/u)
})

test('角色組合必須符合本集主筆身分，換成另一組合法角色也不認', t => {
  const f = fixture(t)
  assert.throws(() => f.record({ mutate: accepted => ({ ...accepted,
    review_roles: { author: 'cowork', claude: 'second-session-review', codex: 'cross-model-independent-review' } }) }), /本集主筆身分/u)
})

test('互審讀入契約的語意內容（contract、來源索引）要能由封存的兩份 brief 重建', t => {
  for (const [label, edit] of [
    ['contract', context => { context.briefs[0].contract.task = 'something else' }],
    ['source index', context => { context.source_index = [] }],
    ['input count', context => { context.briefs[1].required_inputs_count = 9 }],
  ]) {
    const f = fixture(t)
    assert.throws(() => f.record({ mutate: accepted => {
      const file = path.join(f.root, accepted.reviewer_context.path)
      const context = JSON.parse(fs.readFileSync(file, 'utf8'))
      edit(context)
      fs.writeFileSync(file, JSON.stringify(context))
      return { ...accepted, reviewer_context: { ...accepted.reviewer_context, sha256: sha(fs.readFileSync(file)) } }
    } }), /互審讀入契約/u, label)
  }
})

test('審查範圍不合法、或 diff 審查的改動事實沒逐一驗證，都不寫', t => {
  for (const [label, scope] of [
    ['bad mode', { mode: 'partial' }],
    ['diff without facts proof', { mode: 'diff', diff: null, diff_sha256: null, facts: ['3,700 億'] }],
  ]) {
    const f = fixture(t)
    assert.throws(() => f.record({ mutate: accepted => ({ ...accepted, review_scope: scope }) }), /審查範圍|改動事實/u, label)
  }
})

test('來源索引路徑轉向要有方法快照依據；偽造轉向或重複條目都不認', t => {
  for (const [label, edit] of [
    ['forged redirect', context => { context.source_index[0] = { ...context.source_index[0], source_path: context.source_index[0].path, path: 'elsewhere.json' } }],
    ['duplicate entry', context => { context.source_index.unshift({ ...context.source_index[0], phases: ['writing'] }) }],
  ]) {
    const f = fixture(t)
    assert.throws(() => f.record({ mutate: accepted => {
      const file = path.join(f.root, accepted.reviewer_context.path)
      const context = JSON.parse(fs.readFileSync(file, 'utf8'))
      edit(context)
      fs.writeFileSync(file, JSON.stringify(context))
      return { ...accepted, reviewer_context: { ...accepted.reviewer_context, sha256: sha(fs.readFileSync(file)) } }
    } }), /互審讀入契約/u, label)
  }
})

test('有方法快照時，依 delivery 實際產生的轉向重建來源索引並通過；方法快照紀錄不合法就不認', t => {
  const methodText = '# editorial method snapshot'
  const methodInput = { role: 'editorial_method', path: 'editorial-method.md', sha256: sha(methodText), bytes: Buffer.byteLength(methodText), producer_lane: 'none' }
  const setup = (f, mutateManifest = m => m) => () => {
    const research = fs.readFileSync(path.join(f.root, f.ep, 'cowork/brief.research.json'))
    const snapshotPath = `${f.ep}/cowork/method-snapshots/${methodInput.sha256}.bin`
    f.write(snapshotPath, methodText)
    const manifest = mutateManifest({ schema_version: 'podcast-bound-method-snapshots/v1', episode: f.ep, brief_sha256: sha(research),
      inputs: [{ role: 'editorial_method', source_path: 'editorial-method.md', sha256: methodInput.sha256, bytes: methodInput.bytes, snapshot_path: snapshotPath }] })
    f.write(`${f.ep}/cowork/method-snapshots/manifest.json`, JSON.stringify(manifest))
    f.write(`${f.ep}/cowork/source-freeze.json`, { schema_version: 'podcast-source-freeze/v1', episode: f.ep, brief_research_sha256: sha(research) })
    return { [`${f.ep}/cowork/method-snapshots/manifest.json`]: sha(fs.readFileSync(path.join(f.root, f.ep, 'cowork/method-snapshots/manifest.json'))) }
  }
  const good = fixture(t)
  good.record({ briefExtraInputs: [methodInput], inputsExtra: setup(good) })
  assert.equal(good.verify().ok, true, good.verify().issues?.join('\n'))
  const context = JSON.parse(fs.readFileSync(path.join(good.root, good.recordJson().acceptance.inputs_snapshots.find(i => i.source_path.endsWith('review-context.json')).path), 'utf8'))
  assert.ok(context.source_index.some(entry => entry.source_path === 'editorial-method.md'), 'producer 的 context 有轉向')
  assert.ok(audienceBriefRevisionFiles(good.root, good.ep).includes(`${good.ep}/cowork/method-snapshots/${methodInput.sha256}.bin`), '方法原件進證據閉包')
  const bad = fixture(t)
  // A manifest the producer could never accept (extra unbound role): reviewerContext itself refuses to build.
  assert.throws(() => bad.record({ briefExtraInputs: [methodInput], inputsExtra: setup(bad, m => ({ ...m, brief_sha256: 'b'.repeat(64) })) }))
})

test('Claude 單方 diff 審查也要有 diff 依據；基準必須是真的被退回那一輪；diff 文字要能重建', t => {
  const f0 = fixture(t)
  assert.throws(() => f0.record({ mutate: accepted => ({ ...accepted, review_scope: { mode: 'full', claude_mode: 'diff', baseline_round: 0 } }) }), /審查範圍|差異依據/u)
})

test('diff 審查：基準輪次紀錄、diff 文字與改動事實都要能由封存原件重建', t => {
  const setup = f => {
    const baselineDir = `data/delivery-jobs/${f.ep}/round-0`
    f.write(`${baselineDir}/snapshot/broadcast-script.md`, '# 第一段\n大家好，舊數字 12%。\n# 第二段\n每週對帳單。')
    f.write(`${baselineDir}/snapshot/title-and-description.md`, 'title snapshot')
    const read = p => fs.readFileSync(path.join(f.root, p), 'utf8')
    const rejectPath = `${baselineDir}/reviews/codex-review-1.json`
    const snapshot = Object.fromEntries(['broadcast-script.md', 'title-and-description.md'].map(name => [`${baselineDir}/snapshot/${name}`, sha(read(`${baselineDir}/snapshot/${name}`))]))
    // The rejecting reviewer copied this round's snapshot fingerprint from its prompt.
    f.write(rejectPath, { verdict: 'REJECT', subject_sha256: 'c'.repeat(64), issues: ['舊數字錯誤'], snapshot_sha256: digest(snapshot), reason: 'fixture rejection of the baseline round for isolated test.' })
    const entry = { round: 0, attempt: 1, dir: baselineDir, verdict: 'REJECT', issues: ['舊數字錯誤'], snapshot,
      archived_reviews: { [rejectPath]: sha(read(rejectPath)) } }
    entry.record_sha256 = digest(entry)
    const scopeFor = (accepted, overrides = {}) => {
      const adopted = name => read(Object.keys(accepted.snapshot).find(file => file.endsWith(`/snapshot/${name}`)))
      const rendered = renderRevisionDiff({ ep: f.ep, baseline: entry,
        oldTexts: { 'broadcast-script.md': read(`${baselineDir}/snapshot/broadcast-script.md`), 'title-and-description.md': read(`${baselineDir}/snapshot/title-and-description.md`) },
        newTexts: { 'broadcast-script.md': adopted('broadcast-script.md'), 'title-and-description.md': adopted('title-and-description.md') } })
      const diffPath = `data/delivery-jobs/${f.ep}/round-1/revision-diff.md`
      f.write(diffPath, overrides.diffText ?? rendered.text)
      for (const review of accepted.reviews) {
        const file = path.join(f.root, review)
        fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(fs.readFileSync(file, 'utf8')),
          ...(overrides.noEvidence ? {} : { changed_facts_verified: rendered.facts.map(token => ({ token, evidence: '研究包第一段' })) }) }))
      }
      return { mode: 'diff', baseline_round: 0, baseline_issues: entry.issues, diff: diffPath,
        diff_sha256: sha(fs.readFileSync(path.join(f.root, diffPath))), facts: overrides.facts ?? rendered.facts }
    }
    return { entry, scopeFor }
  }
  const good = fixture(t)
  const g = setup(good)
  good.record({ rounds: [g.entry], mutate: accepted => ({ ...accepted, review_scope: g.scopeFor(accepted) }) })
  assert.equal(good.verify().ok, true, good.verify().issues?.join('\n'))
  const closure = audienceBriefRevisionFiles(good.root, good.ep)
  assert.ok(good.recordJson().acceptance.baseline_reviews.every(item => closure.includes(item.path)), '退稿原文快照進證據閉包')
  for (const [label, overrides, rounds, pattern] of [
    ['facts removed', { facts: [] }, null, /改動事實/u],
    ['arbitrary diff text', { diffText: 'diff text' }, null, /diff/u],
    ['missing Codex evidence', { noEvidence: true }, null, /沒有逐一驗證/u],
    ['fake baseline record', {}, entry => [{ ...entry, issues: [] }], /基準/u],
    // Internally consistent but never rejected: no REJECT witness, record hash recomputed.
    ['no rejection witness', {}, entry => { const { record_sha256, ...rest } = entry; const forged = { ...rest, archived_reviews: {} }; return [{ ...forged, record_sha256: digest(forged) }] }, /基準/u],
    ['witness issues differ', {}, entry => {
      const { record_sha256, ...rest } = entry
      const forged = { ...rest, issues: ['自填退稿理由'] }
      return [{ ...forged, record_sha256: digest(forged) }]
    }, /基準/u],
  ]) {
    const f = fixture(t)
    const x = setup(f)
    assert.throws(() => f.record({ rounds: rounds ? rounds(x.entry) : [x.entry], mutate: accepted => ({ ...accepted, review_scope: x.scopeFor(accepted, overrides) }) }), pattern, label)
  }
})

// R3 consumer：先用 legacy 取得原本會接受的真雙簽收據，再以同份brief啟policy重驗。
// 所有accepted/context/reviews快照仍保持原bytes，測試checkpoint gate自身而非SHA拒絕。
test('R3 revision consumer 不得僅憑雙簽接受休市checkpoint，legacy仍保留', async t => {
  const f = fixture(t)
  const text = '{"next_public_checkpoint":"2026-10-26(Mon) 台股收盤觀察外資買賣超"}'
  f.record({ revised: text })
  assert.equal(f.verify().ok, true, '無policy的歷史修訂保持原契約')
  const { CHECKPOINT_RULE, loadCheckpointCalendar } = await import('./trading-checkpoint.mjs')
  const relative = `${f.ep}/research-mainline-trading-calendar-2026-10-14.json`
  f.write(relative, fs.readFileSync(path.join(import.meta.dirname, '../fixtures/research-mainline/twse-holiday-schedule-2026.json'), 'utf8'))
  const { ref } = loadCheckpointCalendar({ podcastDir: f.root, episodeArg: f.ep, airDate: '2026-10-14' })
  f.write(`${f.ep}/cowork/brief.research.json`, { required_inputs: [{ path: ref.path, sha256: ref.sha256 }],
    guardrails: { source_policy: [CHECKPOINT_RULE, `checkpoint CALENDAR 原件：${JSON.stringify(ref)}；原件`] } })
  // 完整episode contract由既有檔案提供，不能讓record.air_date代替authority。
  f.write('tools/episode-types.json', fs.readFileSync(path.join(import.meta.dirname, '../episode-types.json'), 'utf8'))
  f.write('episode-registry.json', { schema_version: 1, active_episode: f.ep, episodes: { [f.ep]: {
    episode: 58, slot_type: 'wed', air_date: '2026-10-14', weekday: 'wed', status: 'in_production', previous_published_episode: 'ep57', exception: null,
  } } })
  const result = f.verify()
  assert.equal(result.ok, false)
  assert.match(result.issues.join('\n'), /checkpoint.*2026-10-26\(Mon\)/su)
})
