// EP78 HA 12/4：PARTIAL_RESEARCH_ONLY 輪不發佈共享研究、告警不誤報錄音可用（測試資料，不碰正式設定或 publisher）。
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { buildCoworkHandoffPlan, partialWitnessOnDisk } from './run-cowork-handoff.mjs'
import { prepareCoworkMaterials } from './prepare-cowork-materials.mjs'

function root(t, status) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ep78-partial-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  if (status) {
    fs.mkdirSync(path.join(dir, '.tmp/post-close'), { recursive: true })
    fs.writeFileSync(path.join(dir, '.tmp/post-close/latest.json'), JSON.stringify({ status }))
  }
  return dir
}
const registry = { active_episode: 'ep79', episodes: { ep79: { episode: 79, air_date: '2026-12-09', slot_type: 'wed', status: 'in_production' } } }
const sharedStep = (plan) => plan.steps.find((step) => step.tool === 'prepare-shared-research.mjs')

test('PARTIAL witness → 共享研究只 --write，不排 --publish', (t) => {
  const dir = root(t, 'PARTIAL_RESEARCH_ONLY')
  assert.equal(partialWitnessOnDisk(dir), true)
  const plan = buildCoworkHandoffPlan({ registry, podcastDir: dir, episodeArg: 'ep79', phase: 'research', mode: 'prepare' })
  assert.deepEqual(sharedStep(plan).args, ['--episode', 'ep79', '--write'])
})

test('READY／RECORDING_DATA_READY_RELEASE_BLOCKED witness 與無 podcastDir → 照舊 --publish', (t) => {
  for (const status of ['READY', 'RECORDING_DATA_READY_RELEASE_BLOCKED']) {
    const dir = root(t, status)
    assert.equal(partialWitnessOnDisk(dir), false)
    const plan = buildCoworkHandoffPlan({ registry, podcastDir: dir, episodeArg: 'ep79', phase: 'research', mode: 'prepare' })
    assert.deepEqual(sharedStep(plan).args, ['--episode', 'ep79', '--write', '--publish'])
  }
  assert.equal(partialWitnessOnDisk(null), false)
  assert.deepEqual(sharedStep(buildCoworkHandoffPlan({ registry, podcastDir: null, episodeArg: 'ep79', phase: 'research', mode: 'prepare' })).args, ['--episode', 'ep79', '--write', '--publish'])
})

test('post-close-trigger：PARTIAL 輪的研究交接失敗告警不寫「錄音 READY 保留」，READY 路徑文案不變', () => {
  const script = fs.readFileSync(path.join(import.meta.dirname, 'lib/post-close/handoff.mjs'), 'utf8')
  const partialLines = script.split('\n').filter((line) => line.includes('PARTIAL_RESEARCH_ONLY') && line.includes('emitAlert'))
  assert.equal(partialLines.length, 2)
  for (const line of partialLines) {
    assert.match(line, /錄音／發布未就緒/)
    assert.doesNotMatch(line, /錄音 READY 保留|原錄音 witness 保留/)
  }
  assert.match(script, /ctx\.partialResearch = true\n\s*const handoffRc = await prepareCowork\(ctx\)/)
  assert.match(script, /錄音 READY 保留，請看 cowork-handoff-latest\.json/) // 既有 READY 路徑文案保留
})

import {
  partialResearchSections,
  PARTIAL_REVEAL_SECTION,
  PARTIAL_LEDGER_SECTION,
  HOLDINGS_PENDING_POLICY,
} from './build-cowork-brief.mjs'
const HOLDINGS_SECTION = '持倉事實、進出場條件與研究主題的界線'
const FRI = ['資料截點、來源台帳與互相矛盾的證據', '上次公開主張逐條開獎、原始尺度、結果與錯誤分類', 'frozen calls、verdicts、error ledger 之間的一致性與待回收債務', HOLDINGS_SECTION]
const PARTIAL = { status: 'PARTIAL_RESEARCH_ONLY', skipped: ['REVEAL_PREVIOUS_WINDOW_SOURCE_MISSING'] }
test('PARTIAL 研究必交章節：母體缺件改缺件說明；持倉與 JP-32 HOLDINGS_PENDING_POLICY 章節名對齊', () => {
  assert.ok(HOLDINGS_PENDING_POLICY.includes(`〈${HOLDINGS_SECTION}〉`))
  const rewritten = partialResearchSections(FRI, { slotType: 'fri' }, PARTIAL)
  assert.deepEqual(rewritten, [FRI[0], PARTIAL_REVEAL_SECTION, PARTIAL_LEDGER_SECTION, HOLDINGS_SECTION])
  assert.ok(!rewritten.some((section) => /逐條開獎|一致性與待回收債務/u.test(section)))
  // 正常 Friday（READY／RRB）、其他 skip、週三：原樣。
  for (const witness of [{ status: 'READY' }, { status: 'RECORDING_DATA_READY_RELEASE_BLOCKED' }, { status: 'PARTIAL_RESEARCH_ONLY', skipped: ['OTHER'] }, null]) {
    assert.deepEqual(partialResearchSections(FRI, { slotType: 'fri' }, witness), FRI)
  }
  assert.deepEqual(partialResearchSections(FRI, { slotType: 'wed' }, PARTIAL), FRI)
})

function materialsFixture(t, { status = 'PARTIAL_RESEARCH_ONLY', rootDir = null } = {}) {
  const dir = rootDir ?? fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'ep78-mat-'))
  if (!rootDir) t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const writeJson = (rel, value) => {
    const file = path.join(dir, rel)
    fs.mkdirSync(path.dirname(file), { recursive: true })
    const raw = JSON.stringify(value)
    fs.writeFileSync(file, raw)
    return { path: rel, sha256: crypto.createHash('sha256').update(raw).digest('hex'), bytes: Buffer.byteLength(raw) }
  }
  writeJson('episode-registry.json', {
    active_episode: 'ep52',
    episodes: { ep52: { episode: 52, air_date: '2026-09-04', weekday: 'fri', slot_type: 'fri', status: 'in_production' } },
  })
  const preRef = writeJson('ep52/editorial-intake.preclose.json', {
    air_date: '2026-09-04(Fri)',
    tracking_universe: [{ stock_id: '2330' }],
  })
  writeJson('holdings-disclosure-ledger.json', { states: ['持倉', '已下車'], events: [] })
  const runId = '20260904T070103Z-partial'
  writeJson('.tmp/post-close/latest.json', status === 'PARTIAL_RESEARCH_ONLY'
    ? {
      schema_version: 'post-close-operational-witness/v1',
      run_id: runId,
      started_at: '2026-09-04T07:01:03Z',
      updated_at: '2026-09-04T07:03:08Z',
      status: 'PARTIAL_RESEARCH_ONLY',
      phase: 'research-only',
      exit_code: 0,
      episode: 'auto',
      node_path: '/fixture/node',
      node_version: 'v24.13.1',
      recording_lane_exit_code: -1,
      release_lane_exit_code: -1,
      strategy_evaluation_exit_code: -1,
      message: 'PARTIAL_RESEARCH_ONLY',
      log_path: '/fixture/post-close.log',
      partial: {
        schema: 'post-close-partial-research/v1',
        episode: 'ep52',
        air_date: '2026-09-04',
        run_id: runId,
        skipped: ['REVEAL_PREVIOUS_WINDOW_SOURCE_MISSING'],
        missing_sections: ['上集公開預告母體'],
        recording_ready: false,
        release_ready: false,
        publish_ready: false,
      },
    }
    : {
      schema_version: 'post-close-operational-witness/v1',
      run_id: runId,
      started_at: '2026-09-04T07:01:03Z',
      updated_at: '2026-09-04T07:03:08Z',
      status: 'READY',
      phase: 'complete',
      exit_code: 0,
      episode: 'auto',
      node_path: '/fixture/node',
      node_version: 'v24.13.1',
      recording_lane_exit_code: 0,
      release_lane_exit_code: 0,
      strategy_evaluation_exit_code: 0,
      message: 'READY',
      log_path: '/fixture/post-close.log',
    })
  return { dir, writeJson, preRef }
}

test('prepareCoworkMaterials PARTIAL：傳輸耗盡且尚無候選財報時放行並具名 financialGap', async (t) => {
  const { dir } = materialsFixture(t, { status: 'PARTIAL_RESEARCH_ONLY' })
  const out = await prepareCoworkMaterials({
    podcastRoot: dir,
    episodeArg: 'ep52',
    collect: async () => { throw new Error('JSON transport exhausted') },
    collectNews: async () => ({ skipped: true }),
  })
  assert.equal(out.manifest, null)
  assert.equal(out.manifestPath, null)
  assert.equal(out.financialGap?.code, 'CANDIDATE_FINANCIALS_UNAVAILABLE_PARTIAL')
  assert.match(out.financialGap?.reason ?? '', /JSON transport exhausted/u)
})

test('prepareCoworkMaterials PARTIAL negative：READY witness、非傳輸耗盡錯、已有財報檔或 replay 皆照舊拒收', async (t) => {
  const noopNews = async () => ({ skipped: true })

  // 1) READY witness 不得放行傳輸耗盡
  const ready = materialsFixture(t, { status: 'READY' })
  await assert.rejects(
    () => prepareCoworkMaterials({
      podcastRoot: ready.dir, episodeArg: 'ep52',
      collect: async () => { throw new Error('JSON transport exhausted') },
      collectNews: noopNews,
    }),
    /JSON transport exhausted/u,
  )

  // 2) PARTIAL 但為其他錯誤，不得當作缺件放行
  const otherErr = materialsFixture(t, { status: 'PARTIAL_RESEARCH_ONLY' })
  await assert.rejects(
    () => prepareCoworkMaterials({
      podcastRoot: otherErr.dir, episodeArg: 'ep52',
      collect: async () => { throw new Error('unexpected schema error') },
      collectNews: noopNews,
    }),
    /unexpected schema error/u,
  )

  // 3) PARTIAL 但已存在 candidate-financials.json，不得忽略錯誤
  const existing = materialsFixture(t, { status: 'PARTIAL_RESEARCH_ONLY' })
  existing.writeJson('ep52/editorial-intake-sources/research/candidate-financials.json', { existing: true })
  await assert.rejects(
    () => prepareCoworkMaterials({
      podcastRoot: existing.dir, episodeArg: 'ep52',
      collect: async () => { throw new Error('JSON transport exhausted') },
      collectNews: noopNews,
    }),
    /JSON transport exhausted/u,
  )

  // 4) replay 模式即使帶 PARTIAL witness 也照舊擋
  const baseTmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'ep78-replay-'))
  t.after(() => fs.rmSync(baseTmp, { recursive: true, force: true }))
  const replayRoot = path.join(baseTmp, '.tmp/friday-replay-ep78/docs/self-media/podcast')
  fs.mkdirSync(replayRoot, { recursive: true })
  const replayFx = materialsFixture(t, { status: 'PARTIAL_RESEARCH_ONLY', rootDir: replayRoot })
  const postRef = replayFx.writeJson('ep52/editorial-intake.postclose-delta.json', {
    air_date: '2026-09-04(Fri)',
    built_at: '2026-09-05T01:00:00Z',
  })
  replayFx.writeJson('replay-receipt.json', {
    schema_version: 'isolated-replay-receipt/1',
    mode: 'isolated-replay',
    source_episode: 'ep52',
    air_date: '2026-09-04',
    historical_as_of: '2026-09-04',
    replay_built_at: '2026-09-07T02:00:00Z',
    operator: 'test',
    reason: 'ep78 replay negative',
    source_preclose: replayFx.preRef,
    refetched_postclose: postRef,
  })
  await assert.rejects(
    () => prepareCoworkMaterials({
      podcastRoot: replayRoot, episodeArg: 'ep52', replay: true,
      collect: async () => { throw new Error('JSON transport exhausted') },
      collectNews: noopNews,
    }),
    /JSON transport exhausted/u,
  )
})
