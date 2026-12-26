import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import test from 'node:test'

import { seasonWeeks, writeSeason } from './testlib/industry-season-fixture.mjs'
import { compareReceipts, latePreviewOnly } from './check-cowork-brief.mjs'
import { selectTranscript } from './lib/transcript-authority.mjs'
import { declareFridayReleaseRoute } from './lib/friday-release-route.mjs'
import { newPreviewGeneration, publishPreviewGeneration } from './lib/biaotai-preview-complete.mjs'

const BUILDER = path.join(import.meta.dirname, 'build-cowork-brief.mjs')
const CHECKER = path.join(import.meta.dirname, 'check-cowork-brief.mjs')
const TRACKING_SYNC = path.join(import.meta.dirname, 'sync-tracking-universe.mjs')
const EPISODE_TYPES = path.join(import.meta.dirname, 'episode-types.json')

test('週五 brief 只容忍前一集週三發布狀態變更，仍擋日期或收據身分漂移', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cowork-registry-status-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const file = path.join(root, 'episode-registry.json')
  const registry = { schema_version: 1, active_episode: 'ep60', episodes: {
    ep59: { episode: 59, slot_type: 'wed', air_date: '2026-09-30', status: 'in_production' },
    ep60: { episode: 60, slot_type: 'fri', air_date: '2026-10-02', status: 'in_production' },
  } }
  const save = () => fs.writeFileSync(file, `${JSON.stringify(registry, null, 2)}\n`)
  const receipt = () => { const bytes = fs.readFileSync(file); return { role: 'episode_registry',
    path: 'episode-registry.json', bytes: bytes.length,
    sha256: crypto.createHash('sha256').update(bytes).digest('hex'), producer_lane: 'none' } }
  save()
  const actual = { required_inputs: [receipt()] }
  registry.episodes.ep59.status = 'published'
  save()
  const expected = { required_inputs: [receipt()] }
  const options = { podcastDir: root, episodeArg: 'ep60' }
  assert.deepEqual(compareReceipts(actual, expected, options), [])
  registry.episodes.ep59.air_date = '2026-09-29'
  save()
  assert.match(compareReceipts(actual, { required_inputs: [receipt()] }, options).join(' '), /SHA 漂移 role=episode_registry/u)
  registry.episodes.ep59.air_date = '2026-09-30'
  registry.episodes.ep60.air_date = '2026-10-09'
  save()
  assert.match(compareReceipts(actual, { required_inputs: [receipt()] }, options).join(' '), /SHA 漂移 role=episode_registry/u)
})

function writeText(file, value = 'fixture') {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, `${value}\n`)
}

function writeJson(file, value) {
  writeText(file, JSON.stringify(value, null, 2))
}

function sha256File(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')
}

function sourceReceipt(root, relative, value) {
  const file = path.join(root, ...relative.split('/'))
  if (typeof value === 'string') writeText(file, value)
  else writeJson(file, value)
  return { path: relative, sha256: sha256File(file) }
}

function writeEditorialIntake(root) {
  const sourceRoot = 'ep51/editorial-intake-sources/preclose'
  const sources = {
    market: sourceReceipt(root, `${sourceRoot}/market-pack.provisional.json`, { as_of: '2026-09-08' }),
    sector: sourceReceipt(root, `${sourceRoot}/sector-board.preclose.json`, { rows: 1900 }),
    sii: sourceReceipt(root, `${sourceRoot}/mops-conferences-sii-202609.json`, { market: 'sii' }),
    otc: sourceReceipt(root, `${sourceRoot}/mops-conferences-otc-202609.json`, { market: 'otc' }),
    tracking: sourceReceipt(root, `${sourceRoot}/tracking-universe.snapshot.md`, '| 3037 | 欣興 |'),
  }
  writeJson(path.join(root, 'ep51/editorial-intake.preclose.json'), {
    schema_version: 'editorial-intake/preclose-v1',
    episode: 'EP51',
    phase: 'preclose',
    air_date: '2026-09-09(Wed)',
    slot_type: 'wed',
    captured_at: '2026-09-09T09:10:00+08:00',
    market_close_deadline: '2026-09-09T13:30:00+08:00',
    data_cutoff: {
      market_as_of: '2026-09-08(Tue)',
      completed_sessions: ['2026-09-07(Mon)', '2026-09-08(Tue)'],
      close_dependent_fields: ['2026-09-09 closing prices'],
    },
    source_receipts: [
      { id: 'provisional_market_pack', role: 'market_context', ...sources.market },
      { id: 'preclose_sector_board', role: 'full_market_candidate_scan', ...sources.sector },
      { id: 'mops_conferences_1', role: 'investor_conference_roster_and_decks', market: 'sii', ...sources.sii },
      { id: 'mops_conferences_2', role: 'investor_conference_roster_and_decks', market: 'otc', ...sources.otc },
      { id: 'tracking_universe', role: 'standing_watchlist', ...sources.tracking },
    ],
    prior_context: [],
    market_candidates: { top: [], bottom: [], eligible_count: 1900 },
    investor_conferences: [],
    tracking_universe: [{ stock_id: '3037', name: '欣興' }],
    candidate_union: [{ stock_id: '3037', name: '欣興', origins: ['tracking_universe'], snapshot: {} }],
    coverage: {
      twse_ordinary_count: 1100,
      tpex_ordinary_count: 800,
      eligible_market_candidates: 1900,
      ranked_top_count: 0,
      ranked_bottom_count: 0,
      investor_conference_count: 0,
      tracking_stock_count: 1,
      candidate_union_count: 1,
      mops_markets: [],
    },
  })
}

function writePostCloseWitness(root) {
  writeJson(path.join(root, '.tmp/post-close/latest.json'), {
    schema_version: 'post-close-operational-witness/v1',
    run_id: '20260902T070103Z-fixture',
    started_at: '2026-09-09T07:01:03Z',
    updated_at: '2026-09-09T07:03:08Z',
    status: 'RECORDING_DATA_READY_RELEASE_BLOCKED',
    phase: 'release-best-effort',
    exit_code: 0,
    episode: 'auto',
    node_path: '/fixture/node',
    node_version: 'v24.13.1',
    recording_lane_exit_code: 3,
    release_lane_exit_code: 1,
    strategy_evaluation_exit_code: 0,
    message: '錄音資料已就緒；release producer 未完成',
    log_path: '/fixture/post-close.log',
  })
}

function makeFixture(t) {
  const workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'cowork-brief-check-'))
  t.after(() => fs.rmSync(workspace, { recursive: true, force: true }))
  const root = path.join(workspace, 'docs/self-media/podcast')
  fs.mkdirSync(root, { recursive: true })
  writeJson(path.join(path.dirname(root), '.podcast-local.json'), { workspaceRoot: workspace })
  fs.mkdirSync(path.join(root, 'tools'), { recursive: true })
  fs.copyFileSync(EPISODE_TYPES, path.join(root, 'tools/episode-types.json'))
  writePostCloseWitness(root)
  writeJson(path.join(root, 'episode-registry.json'), {
    schema_version: 1,
    active_episode: 'ep51',
    episodes: {
      ep50: {
        episode: 50,
        air_date: '2026-09-04',
        weekday: 'fri',
        slot_type: 'fri',
        previous_published_episode: 'ep49',
        status: 'published',
        exception: null,
      },
      ep51: {
        episode: 51,
        air_date: '2026-09-09',
        weekday: 'wed',
        slot_type: 'wed',
        previous_published_episode: 'ep50',
        status: 'in_production',
        exception: null,
      },
    },
  })
  writeText(path.join(root, 'episode-workflow.md'), 'three segment workflow')
  writeText(path.join(root, 'editorial-method.md'), 'research method')
  writeEditorialIntake(root)
  writeJson(path.join(root, 'ep51/market-pack.json'), { episode: 51, as_of: '2026-09-09' })
  writeJson(path.join(root, 'ep51/sector-board.json'), { episode: 51, as_of: '2026-09-09' })
  writeJson(path.join(root, 'ep51/weekly-scorecard-2026-09-08-data.json'), { episode: 51 })
  writeText(path.join(root, 'ep51/holdings-source.md'), 'actual holdings')
  writeText(path.join(root, 'ep50/EP50.txt'), 'actual transcript')
  writeText(path.join(root, 'data/cowork-daily/2026-09-09.md'), '<!-- as_of: 2026-09-09 -->\n# 台股盤後分析 2026-09-09（三）\n\ndaily analysis')
  writeText(path.resolve(root, '../../podcast/tracking-universe.md'), `---
universe_version: 2026-07-27.002
last_updated: 2026-09-09T15:00:00+08:00
content_hash: ${'a'.repeat(64)}
---

# Tracking Universe`)
  const synced = spawnSync(process.execPath, [
    TRACKING_SYNC,
    '--write',
    '--podcast-dir', root,
  ], { encoding: 'utf8' })
  assert.equal(synced.status, 0, `${synced.stdout}${synced.stderr}`)
  const chainPath = path.join(root, '產業地圖/data/chains/ai-server.json')
  writeJson(chainPath, { id: 'ai-server' })
  // 25 週完整課表：brief 的消費端跑完整檢查，fixture 要遵同一份契約，不能只寫本週那一格。
  writeJson(path.join(root, '產業地圖/data/overview.json'), { chain_files: ['ai-server.json'] })
  writeSeason(root, {
    companies: [
      { ticker: '2317', name: '鴻海', chains: ['ai-server'], status: 'ready', metrics: { PE: { status: 'ready' }, PB: { status: 'ready' }, PS: { status: 'ready' } } },
      { ticker: '6669', name: '緯穎', chains: ['ai-server'], status: 'corporate-action-basis-unverified', metrics: {} },
    ],
    weeks: seasonWeeks({
      1: {
        episode: 'ep51',
        chain_id: 'ai-server',
        topic_id: 'ai-server',
        topic_label: 'AI 伺服器（1/1）',
        subtitle: '一櫃裡的 board、system、rack',
        purpose: 'first_pass',
        valuation_focus: '2317',
        valuation_scope: ['ai-server'],
        valuation_gap: '緯穎 6669 三尺全停。',
      },
    }),
  })
  writeJson(path.join(root, 'data/industry-map-series-state.json'), {
    schema_version: 'industry-map-series/v1',
    episodes: [
      {
        episode: 'ep51',
        air_date: '2026-09-09',
        chain_id: 'ai-server',
        purpose: 'first_pass',
        stage: 'prepared',
        chain_ref: {
          role: 'chain',
          path: '產業地圖/data/chains/ai-server.json',
          sha256: sha256File(chainPath),
        },
      },
    ],
  })
  const fixture = {
    root,
    episodeArg: 'ep51',
    daily: 'data/cowork-daily/2026-09-09.md',
  }
  const built = spawnSync(process.execPath, [
    BUILDER,
    '--episode', fixture.episodeArg,
    '--phase', 'research',
    '--daily-analysis', fixture.daily,
    '--write',
    '--podcast-dir', fixture.root,
  ], { encoding: 'utf8' })
  assert.equal(built.status, 0, `${built.stdout}${built.stderr}`)
  return fixture
}

function check(fixture, { daily = true } = {}) {
  const args = [
    CHECKER,
    '--episode', fixture.episodeArg,
    '--phase', 'research',
    '--check',
    '--podcast-dir', fixture.root,
  ]
  if (daily) args.push('--daily-analysis', fixture.daily)
  return spawnSync(process.execPath, args, { encoding: 'utf8' })
}

test('current brief 通過 schema、registry 與所有 receipt readback；daily path 由 air_date 自證', (t) => {
  const fixture = makeFixture(t)
  const child = check(fixture, { daily: false })
  assert.equal(child.status, 0, `${child.stdout}${child.stderr}`)
  assert.match(child.stdout, /COWORK_BRIEF_PASS ep51 phase=research inputs=22/u)
})

test('negative：required input SHA／bytes 漂移即 BLOCK', (t) => {
  const fixture = makeFixture(t)
  fs.appendFileSync(path.join(fixture.root, 'ep51/market-pack.json'), '\nDRIFT\n')
  const child = check(fixture)
  assert.equal(child.status, 1)
  assert.match(child.stderr, /COWORK_BRIEF_BLOCKED bytes 漂移 role=market_pack/u)
  assert.match(child.stderr, /COWORK_BRIEF_BLOCKED SHA 漂移 role=market_pack/u)
})

test('negative：brief 建立後必要輸入缺檔即 BLOCK', (t) => {
  const fixture = makeFixture(t)
  fs.unlinkSync(path.join(fixture.root, 'ep51/holdings-source.md'))
  const child = check(fixture)
  assert.equal(child.status, 1)
  assert.match(child.stderr, /COWORK_BRIEF_BLOCKED holdings_source 缺檔/u)
})

test('negative：brief 內 slot/air_date 不得覆蓋 registry 唯一值', (t) => {
  const fixture = makeFixture(t)
  const briefPath = path.join(fixture.root, 'ep51/cowork/brief.research.json')
  const brief = JSON.parse(fs.readFileSync(briefPath, 'utf8'))
  brief.slot_type = 'fri'
  brief.air_date = '2026-09-04'
  brief.input_dispositions = {
    daily_analysis: brief.input_dispositions.daily_analysis,
    recording_market_pack: {
      role: 'recording_market_pack',
      path: 'ep51/recording-market-pack.json',
      requirement: 'conditional',
      state: 'unbound',
      producer_lane: 'release',
      consumable: false,
      reason: 'immutable_snapshot_not_bound',
    },
    market_pack: {
      role: 'market_pack',
      path: 'ep51/market-pack.json',
      requirement: 'deferred_release',
      state: 'deferred',
      producer_lane: 'release',
      consumable: false,
    },
    biaotai_scan: {
      role: 'biaotai_scan',
      path: 'ep51/biaotai-scan.json',
      requirement: 'deferred_release',
      state: 'deferred',
      producer_lane: 'release',
      consumable: false,
    },
  }
  writeJson(briefPath, brief)
  const child = check(fixture)
  assert.equal(child.status, 1)
  assert.match(child.stderr, /slot_type 與 current registry.*不一致/u)
  assert.match(child.stderr, /air_date 與 current registry.*不一致/u)
})

test('negative：research brief 偷帶 audience／voice input 即 BLOCK', (t) => {
  const fixture = makeFixture(t)
  const briefPath = path.join(fixture.root, 'ep51/cowork/brief.research.json')
  const brief = JSON.parse(fs.readFileSync(briefPath, 'utf8'))
  brief.required_inputs.push({
    role: 'voice_profile',
    path: 'voice-profile-奎叔.md',
    sha256: '0'.repeat(64),
    bytes: 1,
    producer_lane: 'none',
  })
  writeJson(briefPath, brief)
  const child = check(fixture)
  assert.equal(child.status, 1)
  assert.match(child.stderr, /research phase 禁止 audience／voice inputs：voice_profile/u)
  assert.match(child.stderr, /未授權 role=voice_profile/u)
})

test('W3 negative：forbidden canonical 新增、改寫或刪除都使 baseline BLOCK', (t) => {
  const fixture = makeFixture(t)
  const draftPath = path.join(fixture.root, 'ep51/draft.md')

  writeText(draftPath, 'Cowork 越權新增 canonical')
  let child = check(fixture)
  assert.equal(child.status, 1)
  assert.match(child.stderr, /forbidden path baseline 漂移.*ep51\/draft\.md.*baseline=absent current=present/u)

  const rebuilt = spawnSync(process.execPath, [
    BUILDER,
    '--episode', fixture.episodeArg,
    '--phase', 'research',
    '--daily-analysis', fixture.daily,
    '--write',
    '--podcast-dir', fixture.root,
  ], { encoding: 'utf8' })
  assert.equal(rebuilt.status, 0, `${rebuilt.stdout}${rebuilt.stderr}`)
  const brief = JSON.parse(fs.readFileSync(
    path.join(fixture.root, 'ep51/cowork/brief.research.json'),
    'utf8',
  ))
  const draftBaseline = brief.guardrails.forbidden_path_baseline.find((item) => item.path === 'ep51/draft.md')
  assert.equal(draftBaseline.state, 'present')
  assert.match(draftBaseline.sha256, /^[a-f0-9]{64}$/u)
  assert.ok(draftBaseline.bytes > 0)

  writeText(draftPath, 'Cowork 越權改寫 canonical')
  child = check(fixture)
  assert.equal(child.status, 1)
  assert.match(child.stderr, /forbidden path baseline SHA 漂移.*ep51\/draft\.md/u)

  assert.equal(rebuilt.status, 0)
  fs.unlinkSync(draftPath)
  child = check(fixture)
  assert.equal(child.status, 1)
  assert.match(child.stderr, /forbidden path baseline 漂移.*ep51\/draft\.md.*baseline=present current=absent/u)
})

// ---- producer 歸屬與 witness 摘要必須有牙 ----
// 兩個欄位若只被寫進 brief 卻沒被比對，就是宣告而不是 gate；
// 下面四支分別驗「竄改會紅」與「省略會紅」，缺一邊就會變成 silent optional。

function readBrief(fixture) {
  const briefPath = path.join(fixture.root, 'ep51/cowork/brief.research.json')
  return { briefPath, brief: JSON.parse(fs.readFileSync(briefPath, 'utf8')) }
}

test('negative：required input 的 producer_lane 被改寫即 BLOCK', (t) => {
  const fixture = makeFixture(t)
  const { briefPath, brief } = readBrief(fixture)
  brief.required_inputs.find((receipt) => receipt.role === 'market_pack').producer_lane = 'none'
  writeJson(briefPath, brief)
  const child = check(fixture)
  assert.equal(child.status, 1)
  assert.match(
    child.stderr,
    /producer_lane 漂移 role=market_pack expected=release actual=none/u,
  )
})

test('negative：required input 省略 producer_lane 即 schema BLOCK', (t) => {
  const fixture = makeFixture(t)
  const { briefPath, brief } = readBrief(fixture)
  delete brief.required_inputs.find((receipt) => receipt.role === 'market_pack').producer_lane
  writeJson(briefPath, brief)
  const child = check(fixture)
  assert.equal(child.status, 1)
  assert.match(child.stderr, /schema \/required_inputs\/\d+ must have required property 'producer_lane'/u)
})

test('negative：post_close_witness 摘要被改寫即 BLOCK', (t) => {
  const fixture = makeFixture(t)
  const { briefPath, brief } = readBrief(fixture)
  brief.post_close_witness.release_lane_exit_code = 0
  writeJson(briefPath, brief)
  const child = check(fixture)
  assert.equal(child.status, 1)
  assert.match(child.stderr, /post_close_witness 與 current registry.*不一致/u)
})

test('negative：brief 省略 post_close_witness 即 schema BLOCK', (t) => {
  const fixture = makeFixture(t)
  const { briefPath, brief } = readBrief(fixture)
  delete brief.post_close_witness
  writeJson(briefPath, brief)
  const child = check(fixture)
  assert.equal(child.status, 1)
  assert.match(child.stderr, /schema \/ must have required property 'post_close_witness'/u)
})

test('negative：普通 witness 模式不得夾帶 recording_resume 或用 null 取代 witness', (t) => {
  const fixture = makeFixture(t)
  const { briefPath, brief } = readBrief(fixture)
  brief.recording_resume = {
    original_started_at: '2026-09-09T07:01:03Z',
    original_completed_at: '2026-09-09T07:03:08Z',
    recording_data_status: 'READY', release_data_status: 'BLOCKED',
    validated_at: new Date().toISOString(),
  }
  writeJson(briefPath, brief)
  let child = check(fixture)
  assert.equal(child.status, 1)
  assert.match(child.stderr, /schema .*must NOT be valid/u)
  delete brief.recording_resume
  brief.post_close_witness = null
  writeJson(briefPath, brief)
  child = check(fixture)
  assert.equal(child.status, 1)
  assert.match(child.stderr, /schema .*required property 'recording_resume'/u)
})

// EP62 2026-10-09：週五早版在寫稿 brief 之後才完成。只差早版從 absent 變 present 時，可由主筆 job 重跑
// writing prepare 綁早版；同時還有別的差異、早版從有變沒有、或不是寫稿 brief，一律照舊擋。
test('寫稿 brief 只差早版晚到才算 late preview；夾帶其他差異或方向相反都不算', () => {
  const absent = { role: 'biaotai_preview', state: 'absent', consumable: false, reason: 'not_present_at_prepare' }
  const present = { role: 'biaotai_preview', state: 'present', consumable: true, sha256: 'a'.repeat(64) }
  const brief = (preview, extra = {}) => ({ phase: 'writing', required_inputs: [{ role: 'x', sha256: 'b'.repeat(64) }],
    input_dispositions: { daily_analysis: { state: 'absent' }, biaotai_preview: preview }, ...extra })
  assert.equal(latePreviewOnly(brief(absent), brief(present)), true)
  assert.equal(latePreviewOnly(brief(absent, { required_inputs: [] }), brief(present)), false)
  assert.equal(latePreviewOnly(brief(present), brief(absent)), false)
  assert.equal(latePreviewOnly(brief(absent), brief(absent)), false)
  assert.equal(latePreviewOnly({ ...brief(absent), phase: 'research' }, { ...brief(present), phase: 'research' }), false)
})

// ── JP-93 補一處：週五研究 brief 重驗允許 --allow-late-preview ───────────────
function makeLatePreviewFridayFixture(t, { withPreview = false, incompletePreview = false } = {}) {
  const workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'cowork-late-preview-fri-'))
  t.after(() => fs.rmSync(workspace, { recursive: true, force: true }))
  const root = path.join(workspace, 'docs/self-media/podcast')
  const episodeArg = 'ep962'
  const airDate = '2026-11-13'
  fs.mkdirSync(path.join(root, 'tools'), { recursive: true })
  writeJson(path.join(path.dirname(root), '.podcast-local.json'), {
    workspaceRoot: workspace,
    recordingNotionWriter: 'claude-app',
  })
  fs.copyFileSync(EPISODE_TYPES, path.join(root, 'tools/episode-types.json'))

  for (const doc of [
    'episode-workflow.md',
    'audience-and-tone.md',
    'voice-profile-奎叔.md',
    'cowork-workflow.md',
    'production-guideline.md',
    'ep-planning-checklist.md',
    'EPISODE-PLAYBOOK.md',
    'card-format-system.md',
    'short-video-tagging.md',
    'handoff-gate.md',
    'voice-lexicon-奎叔.md',
    'pre-write-transcript-review.md',
  ]) {
    writeText(path.join(root, doc), `fixture ${doc}`)
  }
  writeText(
    path.join(root, 'editorial-method.md'),
    'current editorial method\n\n### 未來股價：前瞻獲利、同期間同業與近一年倍數\n\nFixture 前瞻獲利、同期間同業與近一年倍數。\n',
  )
  writeText(path.join(root, 'review/error-ledger.jsonl'), '{"status":"open"}')
  writeText(path.join(root, 'decisions/owner-rulings.jsonl'), '{"id":"R001","owner_words_verbatim":true,"owner_words":"fixture ruling"}')
  writeJson(path.join(root, 'holdings-disclosure-ledger.json'), { states: ['持倉', '已下車'], events: [] })
  writeText(path.join(root, `${episodeArg}/holdings-source.md`), 'fixture holdings')

  writeJson(path.join(root, 'episode-registry.json'), {
    schema_version: 1,
    active_episode: episodeArg,
    episodes: {
      ep960: {
        episode: 960,
        air_date: '2026-11-06',
        weekday: 'fri',
        slot_type: 'fri',
        previous_published_episode: 'ep959',
        status: 'published',
        exception: null,
      },
      ep961: {
        episode: 961,
        air_date: '2026-11-11',
        weekday: 'wed',
        slot_type: 'wed',
        previous_published_episode: 'ep960',
        status: 'published',
        exception: null,
      },
      [episodeArg]: {
        episode: 962,
        air_date: airDate,
        weekday: 'fri',
        slot_type: 'fri',
        previous_published_episode: 'ep961',
        status: 'in_production',
        exception: null,
      },
    },
  })
  declareFridayReleaseRoute({ podcastDir: root, now: new Date(`${airDate}T15:30:00+08:00`) })
  writeText(path.join(root, 'ep961/EP961.txt'), 'fixture prior wed transcript')
  selectTranscript({
    podcastDir: root,
    episode: 'ep961',
    path: 'ep961/EP961.txt',
    sha256: sha256File(path.join(root, 'ep961/EP961.txt')),
    reason: 'fixture selected transcript',
    selectedBy: 'test',
  })

  const preSourceRoot = `${episodeArg}/editorial-intake-sources/preclose`
  const preSources = [
    { id: 'provisional_market_pack', role: 'market_context', ...sourceReceipt(root, `${preSourceRoot}/market-pack.provisional.json`, { as_of: '2026-11-12' }) },
    { id: 'preclose_sector_board', role: 'full_market_candidate_scan', ...sourceReceipt(root, `${preSourceRoot}/sector-board.preclose.json`, { rows: 1900 }) },
    { id: 'mops_conferences_1', role: 'investor_conference_roster_and_decks', market: 'sii', ...sourceReceipt(root, `${preSourceRoot}/mops-conferences-sii-202611.json`, { market: 'sii' }) },
    { id: 'mops_conferences_2', role: 'investor_conference_roster_and_decks', market: 'otc', ...sourceReceipt(root, `${preSourceRoot}/mops-conferences-otc-202611.json`, { market: 'otc' }) },
    { id: 'tracking_universe', role: 'standing_watchlist', ...sourceReceipt(root, `${preSourceRoot}/tracking-universe.snapshot.md`, '| 9999 | 測試九號 |') },
  ]
  const preclosePath = path.join(root, `${episodeArg}/editorial-intake.preclose.json`)
  writeJson(preclosePath, {
    schema_version: 'editorial-intake/preclose-v1',
    episode: 'EP962',
    phase: 'preclose',
    air_date: `${airDate}(Fri)`,
    slot_type: 'fri',
    captured_at: `${airDate}T09:10:00+08:00`,
    market_close_deadline: `${airDate}T13:30:00+08:00`,
    data_cutoff: {
      market_as_of: '2026-11-12(Thu)',
      completed_sessions: ['2026-11-09(Mon)', '2026-11-10(Tue)', '2026-11-11(Wed)', '2026-11-12(Thu)'],
      close_dependent_fields: [`${airDate} closing prices`],
    },
    source_receipts: preSources,
    prior_context: [],
    market_candidates: { top: [], bottom: [], eligible_count: 1900 },
    investor_conferences: [],
    tracking_universe: [{ stock_id: '9999', name: '測試九號' }],
    candidate_union: [{ stock_id: '9999', name: '測試九號', origins: ['tracking_universe'], snapshot: {} }],
    coverage: {
      twse_ordinary_count: 1100,
      tpex_ordinary_count: 800,
      eligible_market_candidates: 1900,
      ranked_top_count: 0,
      ranked_bottom_count: 0,
      investor_conference_count: 0,
      tracking_stock_count: 1,
      candidate_union_count: 1,
      mops_markets: [],
    },
  })
  const precloseRef = { path: `${episodeArg}/editorial-intake.preclose.json`, sha256: sha256File(preclosePath) }
  const postSourceRoot = `${episodeArg}/editorial-intake-sources/postclose`
  const postRows = ['twse', 'tpex'].map((market) => ({
    date: `${airDate}(Fri)`,
    market,
    index_close: 100,
    index_change_pts: 1,
    turnover_ntd: 1000,
    advancing: 2,
    declining: 1,
    institutional_net_ntd: null,
  }))
  const postSources = [
    { id: 'current_market_pack', role: 'closing_market_delta', ...sourceReceipt(root, `${postSourceRoot}/market-pack.postclose.json`, { as_of: airDate, rows: postRows }) },
    { id: 'current_sector_board', role: 'closing_candidate_delta', ...sourceReceipt(root, `${postSourceRoot}/sector-board.postclose.json`, { rows: 1900 }) },
    ...['sii', 'otc'].map((market, index) => ({
      id: `mops_conferences_${index + 1}`,
      role: 'closing_conference_and_deck_delta',
      market,
      ...sourceReceipt(root, `${postSourceRoot}/mops-conferences-${market}-202611.json`, { market }),
    })),
  ]
  writeJson(path.join(root, `${episodeArg}/editorial-intake.postclose-delta.json`), {
    schema_version: 'editorial-intake/postclose-delta-v1',
    episode: 'EP962',
    phase: 'postclose_delta',
    air_date: `${airDate}(Fri)`,
    built_at: `${airDate}T16:00:00+08:00`,
    preclose: precloseRef,
    current_source_receipts: postSources,
    market_delta: { before_as_of: '2026-11-12(Thu)', after_as_of: `${airDate}(Fri)`, new_sessions: [`${airDate}(Fri)`], rows: postRows },
    candidate_delta: { top_entered: [], top_exited: [], bottom_entered: [], bottom_exited: [], changed_returns: [] },
    conference_delta: {
      mops_ir_as_of: `${airDate}T16:00:00+08:00`,
      mainline_relevance: { basis: 'preclose_cross_signal_candidates', source: precloseRef, stock_ids: [] },
      pending_after_snapshot: [],
      added_events: [],
      removed_events: [],
      presentation_added: [],
    },
    required_rechecks: ['MOPS_IR_AFTER_SNAPSHOT_MANUAL_RECHECK：fixture snapshot 之後需重驗'],
  })

  const runId = '20261113T070300Z-fixture'
  writeJson(path.join(root, '.tmp/post-close/latest.json'), {
    schema_version: 'post-close-operational-witness/v1',
    run_id: runId,
    started_at: `${airDate}T07:03:00Z`,
    updated_at: `${airDate}T07:03:30Z`,
    status: 'PARTIAL_RESEARCH_ONLY',
    phase: 'research-only',
    exit_code: 0,
    episode: 'auto',
    node_path: '/fixture/node',
    node_version: 'v24.13.1',
    recording_lane_exit_code: -1,
    release_lane_exit_code: -1,
    strategy_evaluation_exit_code: -1,
    message: 'PARTIAL_RESEARCH_ONLY REVEAL_PREVIOUS_WINDOW_SOURCE_MISSING',
    log_path: '/fixture/post-close.log',
    partial: {
      schema: 'post-close-partial-research/v1',
      episode: episodeArg,
      air_date: airDate,
      run_id: runId,
      skipped: ['REVEAL_PREVIOUS_WINDOW_SOURCE_MISSING'],
      missing_sections: ['上集公開預告母體（previous-window published-calls）'],
      recording_ready: false,
      release_ready: false,
      publish_ready: false,
    },
  })

  const rawBytes = Buffer.from('<rss><channel></channel></rss>\n')
  const rawSha = crypto.createHash('sha256').update(rawBytes).digest('hex')
  const rawRel = `data/raw/${rawSha}.txt`
  writeText(path.join(root, rawRel), rawBytes.toString().trim())
  writeJson(path.join(root, `${episodeArg}/editorial-intake-sources/research/research-news.json`), {
    version: 'research-news/v1',
    episode: episodeArg,
    as_of_date: airDate,
    retrieved_at: `${airDate}T07:10:00Z`,
    retro_collected: false,
    coverage: [{ status: 'no-results', kept_count: 0 }],
    articles: [],
    quarantine: [],
    gaps: [],
    complete: true,
    source_receipts: [{
      path: rawRel,
      sha256: rawSha,
      bytes: rawBytes.length,
      source_url: 'https://feeds.feedburner.com/rsscna/finance',
      fetched_at: `${airDate}T07:10:00Z`,
    }],
  })
  const sharedCore = { as_of: airDate, sources: [], records: [], gaps: ['隔離測試，不是正式研究。'] }
  writeJson(path.join(root, `${episodeArg}/cowork/shared-research.json`), {
    schema_version: 'shared-research/v1',
    ...sharedCore,
    source_sha: crypto.createHash('sha256').update(JSON.stringify(sharedCore)).digest('hex'),
  })

  const daily = `data/cowork-daily/${airDate}.md`
  writeText(path.join(root, daily), `<!-- as_of: ${airDate} -->\n# 台股盤後分析 ${airDate}（五）\n\ndaily analysis`)

  const addCompletePreview = (label = '測試九號 9999') => {
    const gen = newPreviewGeneration(root, episodeArg)
    fs.writeFileSync(path.join(gen.dir, 'biaotai-scan.json'), '{"main_ranking":[]}\n')
    fs.writeFileSync(path.join(gen.dir, 'biaotai-scan.md'), `| ${label} | 測試訊號 |\n`)
    assert.equal(publishPreviewGeneration(root, episodeArg, gen.id), true)
    return gen
  }

  if (withPreview || incompletePreview) {
    const gen = addCompletePreview()
    if (incompletePreview) {
      fs.writeFileSync(path.join(gen.dir, 'biaotai-scan.md'), '| 測試九號 9999 | 標記後被改 |\n')
    }
  }

  const built = spawnSync(process.execPath, [
    BUILDER,
    '--episode', episodeArg,
    '--phase', 'research',
    '--daily-analysis', daily,
    '--write',
    '--podcast-dir', root,
  ], { encoding: 'utf8' })
  assert.equal(built.status, 0, `${built.stdout}${built.stderr}`)

  return { root, episodeArg, daily, addCompletePreview }
}

function checkLatePreview(fixture, { phase = 'research', allowLatePreview = false } = {}) {
  const args = [
    CHECKER,
    '--episode', fixture.episodeArg,
    '--phase', phase,
    '--check',
    '--podcast-dir', fixture.root,
    ...(allowLatePreview ? ['--allow-late-preview'] : []),
  ]
  return spawnSync(process.execPath, args, { encoding: 'utf8' })
}

test('JP-93：週五研究 brief 建好後才產出預覽 → 不給參數擋，給 --allow-late-preview 過且印 late_preview=1', (t) => {
  const fixture = makeLatePreviewFridayFixture(t)
  const beforePreview = checkLatePreview(fixture, { allowLatePreview: true })
  assert.equal(beforePreview.status, 0, `${beforePreview.stdout}${beforePreview.stderr}`)
  assert.doesNotMatch(beforePreview.stdout, /late_preview=1/u)

  fixture.addCompletePreview()
  const withoutFlag = checkLatePreview(fixture, { allowLatePreview: false })
  assert.equal(withoutFlag.status, 1, `${withoutFlag.stdout}${withoutFlag.stderr}`)
  assert.match(withoutFlag.stderr, /input_dispositions 與 current registry/u)

  const withFlag = checkLatePreview(fixture, { allowLatePreview: true })
  assert.equal(withFlag.status, 0, `${withFlag.stdout}${withFlag.stderr}`)
  assert.match(
    withFlag.stdout,
    /^COWORK_BRIEF_PASS ep962 phase=research inputs=\d+ path=ep962\/cowork\/brief\.research\.json late_preview=1$/m,
  )
})

test('JP-93 negative：給 --allow-late-preview 但同時改了另一個必要來源 → 照舊擋', (t) => {
  const fixture = makeLatePreviewFridayFixture(t)
  fixture.addCompletePreview()
  fs.appendFileSync(path.join(fixture.root, 'review/error-ledger.jsonl'), '{"status":"tampered"}\n')
  const child = checkLatePreview(fixture, { allowLatePreview: true })
  assert.equal(child.status, 1, `${child.stdout}${child.stderr}`)
  assert.match(child.stderr, /COWORK_BRIEF_BLOCKED/u)
})

test('JP-93 negative：給 --allow-late-preview 但 brief 記的是 present、現在不見了 → 照舊擋', (t) => {
  const fixture = makeLatePreviewFridayFixture(t, { withPreview: true })
  fs.rmSync(path.join(fixture.root, `${fixture.episodeArg}/biaotai-preview`), { recursive: true, force: true })
  const child = checkLatePreview(fixture, { allowLatePreview: true })
  assert.equal(child.status, 1, `${child.stdout}${child.stderr}`)
  assert.match(child.stderr, /input_dispositions 與 current registry/u)
})

test('JP-93 negative：給 --allow-late-preview 但原 reason 是 incomplete_preview_generation → 照舊擋', (t) => {
  const fixture = makeLatePreviewFridayFixture(t, { incompletePreview: true })
  fixture.addCompletePreview('測試九號 9999 補產')
  const child = checkLatePreview(fixture, { allowLatePreview: true })
  assert.equal(child.status, 1, `${child.stdout}${child.stderr}`)
  assert.match(child.stderr, /input_dispositions 與 current registry/u)
})

test('JP-93 negative：--phase writing 搭 --allow-late-preview → exit 2', (t) => {
  const fixture = makeLatePreviewFridayFixture(t)
  const child = checkLatePreview(fixture, { phase: 'writing', allowLatePreview: true })
  assert.equal(child.status, 2, `${child.stdout}${child.stderr}`)
  assert.match(child.stderr, /--allow-late-preview 只允許與 --phase research 併用/u)
})
