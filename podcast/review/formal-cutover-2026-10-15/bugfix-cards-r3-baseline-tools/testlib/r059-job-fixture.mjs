import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import Ajv from 'ajv'
import { projectionFixture, seedProjectionIntake, sha, writeJson } from './wednesday-projection-fixture.mjs'
import { resolveWednesdayMarketProjection } from '../lib/wednesday-market-projection.mjs'
import { deliverySubject } from '../run-podcast-delivery-job.mjs'
import { checkRecordingReady } from '../check-recording-ready.mjs'
import { currentCanonicalRefs, readCanonicalAudienceVersion } from '../lib/audience-tone-contract.mjs'
import { audienceBriefFromValues, CANONICAL_METHOD_DOCS } from './audience-brief-fixture.mjs'

const TOOLS = path.resolve(import.meta.dirname, '..')
const substantive = '隔離 fixture 原件，不表示真實研究或模型簽字。產業傳導、同層比較、資金替代、反證條件與驗證時間。'.repeat(16)
export const digest = value => sha(JSON.stringify(value))
export const readJson = file => JSON.parse(fs.readFileSync(file, 'utf8'))

// 真 EP62 雙 brief schema、resolver、pack／board／raw／intake checker 與 recording gate。
// 外部 reviewer／Notion、上游 author inspector／writer guard，以及卡面 QA 均隔離。
// 不宣稱 builder 全領域、模型語意、真圖片或遠端 Notion 已驗收。
export function r059JobFixture(t, { fallback = false } = {}) {
  const f = projectionFixture(t, { episode: 62, fallback })
  const { root, contract } = f, ep = contract.episodeArg, job = `data/delivery-jobs/${ep}`
  const write = (rel, value) => {
    const file = path.join(root, rel)
    fs.mkdirSync(path.dirname(file), { recursive: true })
    if (typeof value === 'string') fs.writeFileSync(file, value)
    else writeJson(file, value)
  }
  const resolve = () => resolveWednesdayMarketProjection({ podcastDir: root, contract })
  const projection = resolve()
  assert.equal(projection.status, 'READY', projection.issues.join('\n'))
  assert.equal(projection.mode, fallback ? 'recording_air_date' : 'full_air_date')
  for (const [rel, value] of Object.entries(CANONICAL_METHOD_DOCS)) write(rel, value)
  const audience = audienceBriefFromValues({ episode_label: 'EP62',
    audience_version: readCanonicalAudienceVersion(root, 62), canonical_refs: currentCanonicalRefs(root, 62),
    carousel_scopes: ['每週對帳單', '本週族群榜'] }, { episode: ep, checkpoint: '2026-10-14(Wed) 隔離測試驗證點' })
  const script = f.script.replace('每週對帳單先對帳。', '每週對帳單先對帳。\n<!-- script-focus:topic=focus role=main-thesis -->\n內容焦點先講下一個驗證點。')
    .replace('今天沒有交易。', '隔離測試持倉段落。')
  write(`${ep}/cowork/staged/research-pack.md`, substantive)
  write(`${ep}/cowork/staged/broadcast-script.md`, script)
  write(`${ep}/cowork/staged/title-and-description.md`, '## 推薦標題\nEP.62｜隔離測試\n## 節目描述\n觀察市場。\n非投資建議。')
  write(`${ep}/cowork/staged/audience-brief.json`, audience)
  write(`${ep}/audience-brief.json`, audience)
  const audienceBytes = fs.readFileSync(path.join(root, ep, 'audience-brief.json'))
  const ref = rel => ({ path: rel, sha256: sha(fs.readFileSync(path.join(root, rel))), bytes: fs.statSync(path.join(root, rel)).size })
  write(`${ep}/cowork/audience-brief-promotion.json`, { schema_version: 'audience-brief-promotion/v1', episode: ep,
    promoted_at: '2026-10-14T06:00:00Z',
    staged: { ...ref(`${ep}/cowork/staged/audience-brief.json`) },
    canonical: { path: `${ep}/audience-brief.json`, sha256: sha(audienceBytes), bytes: audienceBytes.length },
    producer: { lane: 'run-podcast-author-job', phase: 'research', attempt: 1 },
    gates: { recording_markers: 'absent', research_brief_check: { before: 'PASS', after: 'PASS' } } })
  const intake = seedProjectionIntake(f)
  const requiredInputs = [...projection.sources, ...projection.raw_sources].map(source => ({ ...source, producer_lane: 'recording' }))
  const validate = new Ajv({ allErrors: true, strict: false }).compile(readJson(path.join(TOOLS, 'cowork-brief.schema.json')))
  const sections = ['大盤週報', '追蹤名單', '持倉動作']
  for (const phase of ['research', 'writing']) {
    const brief = { schema_version: 'cowork-brief/v1', episode: ep, episode_number: 62, phase, slot_type: 'wed',
      air_date: contract.registry.air_date,
      post_close_witness: { status: 'READY', recording_lane_exit_code: 0, release_lane_exit_code: 0 },
      canonical_contract: { priority: 'episode-types.json', segment_count: 3,
        segments: contract.type.segment_roles.map(({ n, role_id, note }) => ({ n, role_id, note })) },
      task: { owner: 'claude-code', goal: '隔離 job fixture', required_sections: sections, responsibility_boundary: '測試用原件，不是正式製作。' },
      guardrails: { obsolete_template_policy: '三段 canonical', staged_output_only: true, canonical_write_policy: 'forbidden',
        forbidden_paths: [`${ep}/fixture-forbidden`], forbidden_path_baseline: [{ path: `${ep}/fixture-forbidden`, state: 'absent' }],
        source_policy: ['只讀同版原件', '保留完整年份與星期', '不得刷新已綁投影', '不得冒稱正式模型審查'] },
      required_inputs: requiredInputs,
      input_dispositions: { daily_analysis: { role: 'daily_analysis', path: 'data/cowork-daily/2026-10-14.md',
        requirement: 'optional', state: 'absent', producer_lane: 'none', consumable: false, reason: 'not_present_at_prepare' } },
      output_contract: { staged_path: `${ep}/cowork/staged/${phase === 'research' ? 'research-pack' : 'broadcast-script'}.md`,
        ...(phase === 'writing' ? { title_and_description_path: `${ep}/cowork/staged/title-and-description.md` } : {}),
        format: 'markdown', direct_canonical_write: false, required_sections: sections, handoff: '測試用 staged 交付' },
      wednesday_market_projection: projection }
    assert.equal(validate(brief), true, JSON.stringify(validate.errors))
    write(`${ep}/cowork/brief.${phase}.json`, brief)
  }
  write(`${ep}/cowork/review.md`, 'Synthetic self-review fixture; author inspector is isolated.\n')
  fs.copyFileSync(path.join(TOOLS, 'check-editorial-intake.mjs'), path.join(root, 'tools/check-editorial-intake.mjs'))
  for (const name of ['prepare-industry-map-week.mjs', 'lint-deliverable.mjs']) write(`tools/${name}`, 'console.log("PASS unrelated fixture stub")\n')
  const activity = { models: 0, gates: [], acquisitions: 0, releases: 0, notionOpens: 0, remoteWrites: 0, remoteCalls: [] }
  const hooks = { beforeAdoption: null, afterRecordingGate: null, duringNotion: null }
  const sign = (attempt, prompt) => {
    const ledgerPath = `${job}/round-${attempt}/voice-candidates.json`, ledger = readJson(path.join(root, ledgerPath))
    // Like a real reviewer, copy the review-scope fingerprint from the prompt.
    const scoped = /"review_scope_sha256":"([a-f0-9]{64})"/u.exec(fs.readFileSync(prompt, 'utf8'))?.[1]
    return { verdict: 'ACCEPT', subject_sha256: deliverySubject(root, ep, attempt), issues: [], ...(scoped ? { review_scope_sha256: scoped } : {}),
      reason: 'Synthetic mechanical acceptance only; no real models or editorial review. '.repeat(2),
      voice_defense_audit: { script_sha256: ledger.script_sha256, candidates_sha256: sha(fs.readFileSync(path.join(root, ledgerPath))),
        dispositions: Object.fromEntries(ledger.candidates.map(row => [row.id, 'KEEP'])) } }
  }
  const runner = async (file, args, options) => {
    if (file !== '/bin/bash') {
      assert.equal(path.basename(args[0]), 'check-recording-ready.mjs')
      const result = checkRecordingReady({ podcastDir: root, episodeArg: ep })
      activity.gates.push(result)
      fs.appendFileSync(options.log, `${JSON.stringify(result)}\n`)
      if (result.status === 'READY') hooks.afterRecordingGate?.()
      return { code: result.exitCode }
    }
    activity.models++
    const attempt = readJson(path.join(root, job, 'latest.json')).attempts, name = path.basename(args.at(-1))
    if (name === `claude-${attempt}.md`) write(`${job}/claude-review-${attempt}.md`, substantive)
    else if (name === `codex-${attempt}.md`) {
      for (const name of ['research-codex.md', 'editorial-debate.md', 'editorial-thesis.md', 'rundown.md']) write(`${job}/proposal-${attempt}/${name}`, substantive)
      write(`${job}/proposal-${attempt}/script-focus-contract.json`, { schema_version: 'script-focus/v1', episode: ep,
        draft_sha256: sha(script), counted_sets: [], counted_set_exemptions: [],
        topics: [{ id: 'focus', labels: ['內容焦點'], roles: [{ id: 'main-thesis', required: true, new_information_any_of: ['下一個驗證點'] }] }] })
      write(`${job}/codex-review-${attempt}.json`, sign(attempt, args.at(-1)))
    } else if (name === `confirm-${attempt}.md`) write(`${job}/claude-final-${attempt}.json`, sign(attempt, args.at(-1)))
    else assert.fail(`unexpected launcher ${name}`)
    return { code: 0 }
  }
  let page = null, blocks = []
  const client = { close() {}, async call(name, args) {
    activity.remoteCalls.push(name)
    if (name === 'API_post_search') return { results: page ? [page] : [], has_more: false }
    if (name === 'API_retrieve_a_database') return { properties: { 名稱: { type: 'title' } } }
    if (name === 'API_post_page') {
      activity.remoteWrites++
      page = { id: 'fixture-page', url: 'https://notion.so/fixture-page', parent: args.parent, properties: { 名稱: { type: 'title', ...args.properties.名稱 } } }
      return page
    }
    if (name === 'API_retrieve_a_page') return page
    if (name === 'API_get_block_children') return { results: structuredClone(blocks), has_more: false }
    if (name === 'API_patch_block_children') {
      activity.remoteWrites++
      blocks.push(...args.children.map((block, i) => ({ ...block, id: `fixture-block-${blocks.length + i}` })))
      hooks.duringNotion?.()
      return { results: [] }
    }
    assert.fail(`unexpected Notion operation ${name}`)
  } }
  const options = { podcastDir: root, workspaceRoot: root, now: new Date('2026-10-14T17:00:00+08:00'), runner,
    inspect: () => ({ state: 'SELF_REVIEWED_DRAFT' }),
    acquire: () => {
      activity.acquisitions++
      if (activity.acquisitions === 2) hooks.beforeAdoption?.()
      return { token: 'fixture-guard' }
    },
    release: ({ token }) => { assert.equal(token, 'fixture-guard'); activity.releases++ }, reconcile: () => {},
    notionClient: async () => { activity.notionOpens++; return client } }
  // 對照來源的同日 full pack：價格／廣度不變，但 mode 與新增法人原件改變。
  // donor 的真 checker 原件一併複製；不改 recording pack、board 或任何舊 brief。
  const arriveFullPack = () => {
    assert.equal(fallback, true)
    const donor = projectionFixture(t, { episode: 62 })
    fs.copyFileSync(f.marketFile, path.join(donor.root, ep, 'recording-market-pack.json'))
    fs.cpSync(path.join(root, 'data/raw'), path.join(donor.root, 'data/raw'), { recursive: true })
    const unbound = resolveWednesdayMarketProjection({ podcastDir: donor.root, contract: donor.contract })
    assert.equal(unbound.status, 'READY', unbound.issues.join('\n'))
    assert.equal(unbound.mode, 'full_air_date', 'new sources are independently valid; only the consumed binding is stale')
    fs.cpSync(path.join(donor.root, 'data/raw'), path.join(root, 'data/raw'), { recursive: true })
    fs.copyFileSync(donor.marketFile, path.join(root, ep, 'market-pack.json'))
  }
  return { ...f, ...intake, ep, job, script, projection, write, resolve, options, activity, hooks, arriveFullPack,
    state: () => readJson(path.join(root, job, 'latest.json')) }
}

export function deliveryOriginals(f) {
  const state = f.state(), accepted = state.accepted
  assert.ok(accepted, 'must capture a real runDeliveryJob acceptance')
  const files = [`${f.ep}/cowork/brief.research.json`, `${f.ep}/cowork/brief.writing.json`,
    ...accepted.reviews, accepted.claude_memo, accepted.reviewer_context.path, ...Object.keys(accepted.snapshot), accepted.voice_candidates.path,
    ...state.rounds.flatMap(round => Object.keys(round.archived_reviews ?? {}))]
  assert.equal(state.rounds.at(-1).verdict, 'ACCEPT')
  assert.equal(Object.keys(state.rounds.at(-1).archived_reviews).length, 3, 'Claude memo and both decisions must be archived')
  return { accepted: Buffer.from(JSON.stringify(accepted)), acceptedSha256: state.accepted_sha256,
    selfReviewPrefix: fs.readFileSync(path.join(f.root, f.ep, 'cowork/review.md')),
    files: new Map(files.map(rel => [rel, fs.readFileSync(path.join(f.root, rel))])) }
}

export function assertDeliveryOriginals(f, originals) {
  assert.deepEqual(Buffer.from(JSON.stringify(f.state().accepted)), originals.accepted, 'accepted bytes must survive')
  assert.equal(f.state().accepted_sha256, originals.acceptedSha256)
  assert.deepEqual(fs.readFileSync(path.join(f.root, f.ep, 'cowork/review.md')).subarray(0, originals.selfReviewPrefix.length),
    originals.selfReviewPrefix, 'delivery feedback may append but must preserve the original self-review bytes')
  for (const [rel, bytes] of originals.files) assert.deepEqual(fs.readFileSync(path.join(f.root, rel)), bytes, rel)
}
