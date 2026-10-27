// C08-U27-WEB-NORMAL-1 直接測試：預設關閉的 web normal staging。
//
// Fixture 誠實標示：LOCAL SYNTHETIC，不是 native web、不是正式集數。
//   - 下方「fixture builders」逐字複製自 build-cowork-brief.test.mjs（accepted base 4007cca，
//     L33–44、46–73、75–127、195–271、355–566、601–617、744–760、854–925、2027–2047、2249–2293），
//     只把工具路徑改成 lib/ 的相對位置；它們產生的是上游 raw producer（post-close、materials、
//     news、intake）的合成輸出。
//   - 其後一律走真 producer／consumer：buildCoworkBrief＋writeCoworkBrief（prepare 的 brief 步驟）、
//     共用 freezeResearchSources（主筆 job 同一段凍結）、freezeBoundMethods、checkCoworkBrief、
//     checkCoworkStaged、inspectCoworkHandoff、checkStagedContent、mergeReviewMarkdown。
//   - genuineEpisode('fri') 沿用原 stubVerifier 與無效兩事件 fixture，只作「stub／無效 pair 不得過」的負例；
//     helper 現在只用預設真 checker，不接受注入。週五正例另由 genuineFridayCli 建：真 selection producer
//     CLI → 真 research brief／checker → 真 writing prepare CLI（含原 promote）→ 真 checker。
//   - B1：額度 authority 只由 helper 的 controller 入口 provisionWebNormalAuthority 建立。測試先把 fixture 的
//     docs/self-media 做成 LOCAL SYNTHETIC 本地 git repo（git init＋origin=qw2811569/jcv-podcast，無網路、無 commit），
//     讓 podcast root 成為直接的 R/podcast；固定 A 落在 fixture workspace 內。這不是帳號／native／formal 環境。
//   - B3：v1 legacy reservation 只以本地合成的 v1 形狀原件證明「不認證、不遷移、不再 reserve」，不宣稱歷史來源可驗。
//   - 研究包與 raw3 文字是本地合成主筆輸出，只為走真 checker，不代表任何真集內容。
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn, spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import test from 'node:test'

import { seasonWeeks, writeSeason } from '../testlib/industry-season-fixture.mjs'
import { buildCoworkBrief, writeCoworkBrief } from '../build-cowork-brief.mjs'
import { checkCoworkBrief } from '../check-cowork-brief.mjs'
import { checkEditorialIntake } from '../check-editorial-intake.mjs'
import { checkCoworkStaged } from '../check-cowork-staged.mjs'
import { deferIndustryMap } from './industry-map-binding.mjs'
import { validateCoworkSelfReview } from './cowork-editorial-review.mjs'
import { FRIDAY_EVENT_FILES, promoteFridayEvents } from '../promote-friday-events.mjs'
import { freezeResearchSources, sourceFreezeRelative } from './podcast-source-freeze.mjs'
import {
  CANONICAL_BINDING_WAITING, NATIVE_DEPENDENCIES, RAW3_FILES, WEB_NORMAL_ENABLED_BY_DEFAULT, WebSessionError,
  classifyNativeEvidence, exportWebNormalPacket, inspectWebNormalSource, normalSubject, planCanonicalCutover,
  provisionWebNormalAuthority, readNormalLineage, resolveFixedAuthorityRoot, resolveStagingRoot, stageWebNormalRaw3,
} from './podcast-web-session.mjs'
import { buildCoworkHandoffPlan } from '../run-cowork-handoff.mjs'

const TOOLS = path.resolve(import.meta.dirname, '..')
const TRACKING_SYNC = path.join(TOOLS, 'sync-tracking-universe.mjs')
const EPISODE_TYPES = path.join(TOOLS, 'episode-types.json')
// 本檔同時匯出 genuine fixture 給 podcast-source-freeze.test.mjs；只有自己是入口時才註冊測試，
// 避免被 import 時整組重跑。
const IS_ENTRY = path.resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)
const it = IS_ENTRY ? test : () => {}

// ---- fixture builders（verbatim copy，見檔頭）----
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

function writePostCloseWitness(root, airDate) {
  writeJson(path.join(root, '.tmp/post-close/latest.json'), {
    schema_version: 'post-close-operational-witness/v1',
    run_id: `${airDate.replaceAll('-', '')}T070103Z-fixture`,
    started_at: `${airDate}T07:01:03Z`,
    updated_at: `${airDate}T07:03:08Z`,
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

function makePodcastRoot(t, prefix) {
  const workspace = fs.mkdtempSync(path.join(os.tmpdir(), prefix))
  t.after(() => fs.rmSync(workspace, { recursive: true, force: true }))
  const root = path.join(workspace, 'docs/self-media/podcast')
  fs.mkdirSync(root, { recursive: true })
  writeJson(path.join(path.dirname(root), '.podcast-local.json'), { workspaceRoot: workspace })
  return root
}

function writeTrackingSnapshot(root) {
  writeJson(path.join(path.dirname(root), '.podcast-local.json'), { workspaceRoot: path.resolve(root, '../../..') })
  writeText(path.resolve(root, '../../podcast/tracking-universe.md'), `---
universe_version: 2026-07-27.002
last_updated: 2026-09-02T15:00:00+08:00
content_hash: ${'a'.repeat(64)}
---

# Tracking Universe

| # | 代碼 | 名稱 |
| --- | --- | --- |
| 1 | 3037 | 欣興 |`)
  const child = spawnSync(process.execPath, [
    TRACKING_SYNC,
    '--write',
    '--podcast-dir', root,
  ], { encoding: 'utf8' })
  assert.equal(child.status, 0, `${child.stdout}${child.stderr}`)
}

function baseDocs(root) {
  fs.mkdirSync(path.join(root, 'tools'), { recursive: true })
  fs.copyFileSync(EPISODE_TYPES, path.join(root, 'tools', 'episode-types.json'))
  writeText(path.join(root, 'episode-workflow.md'), 'current three segment workflow')
  writeText(path.join(root, 'editorial-method.md'), 'current editorial method\n\n### 未來股價：前瞻獲利、同期間同業與近一年倍數\n\nFixture 前瞻獲利、同期間同業與近一年倍數。\n')
  writeText(path.join(root, 'audience-and-tone.md'), 'audience contract')
  writeText(path.join(root, 'voice-profile-奎叔.md'), 'voice contract')
  writeText(path.join(root, 'review/error-ledger.jsonl'), '{"status":"open"}')
  writeText(path.join(root, 'decisions/owner-rulings.jsonl'), '{"id":"R001","owner_words_verbatim":true,"owner_words":"fixture ruling"}')
  for (const [, file] of METHOD_CANONICAL_FILES) writeText(path.join(root, file), `fixture ${file}`)
  for (const [, file] of VOICE_CALIBRATION_FILES) writeText(path.join(root, file), `fixture ${file}`)
}

// EP55 起補綁的方法規範原件；role 與檔名要跟 build-cowork-brief.mjs 的 METHOD_CANONICAL_INPUTS
// 一致，但這裡刻意寫死一份而不 import：import 過來就變成「拿被測值當 expected」，
// builder 少綁一份、role 拼錯都會跟著一起綠。
const METHOD_CANONICAL_FILES = [
  ['cowork_workflow', 'cowork-workflow.md'],
  ['production_guideline', 'production-guideline.md'],
  ['ep_planning_checklist', 'ep-planning-checklist.md'],
  ['episode_playbook', 'EPISODE-PLAYBOOK.md'],
  ['card_format_system', 'card-format-system.md'],
  ['short_video_tagging', 'short-video-tagging.md'],
  ['handoff_gate', 'handoff-gate.md'],
]

// EP55 起補綁的口吻校準原件；同樣刻意寫死而不 import，理由與 METHOD_CANONICAL_FILES 相同：
// import 過來就變成拿被測值當 expected，builder 少綁一份或 role 拼錯會跟著一起綠。
const VOICE_CALIBRATION_FILES = [
  ['voice_lexicon', 'voice-lexicon-奎叔.md'],
  ['pre_write_transcript_review', 'pre-write-transcript-review.md'],
]

function sourceReceipt(root, relative, value) {
  const file = path.join(root, ...relative.split('/'))
  if (typeof value === 'string') writeText(file, value)
  else writeJson(file, value)
  return { path: relative, sha256: sha256File(file) }
}

function writeEditorialIntakePreclose(root, {
  episodeArg,
  episode,
  airDate,
  airDateLabel,
  slotType,
  marketAsOf,
  completedSessions,
}) {
  const sourceRoot = `${episodeArg}/editorial-intake-sources/preclose`
  const sources = {
    market: sourceReceipt(root, `${sourceRoot}/market-pack.provisional.json`, { as_of: marketAsOf }),
    sector: sourceReceipt(root, `${sourceRoot}/sector-board.preclose.json`, { rows: 1900 }),
    sii: sourceReceipt(root, `${sourceRoot}/mops-conferences-sii-202609.json`, { market: 'sii' }),
    otc: sourceReceipt(root, `${sourceRoot}/mops-conferences-otc-202609.json`, { market: 'otc' }),
    tracking: sourceReceipt(root, `${sourceRoot}/tracking-universe.snapshot.md`, '| 3037 | 欣興 |'),
  }
  writeJson(path.join(root, episodeArg, 'editorial-intake.preclose.json'), {
    schema_version: 'editorial-intake/preclose-v1',
    episode: `EP${episode}`,
    phase: 'preclose',
    air_date: airDateLabel,
    slot_type: slotType,
    captured_at: `${airDate}T09:10:00+08:00`,
    market_close_deadline: `${airDate}T13:30:00+08:00`,
    data_cutoff: {
      market_as_of: marketAsOf,
      completed_sessions: completedSessions,
      close_dependent_fields: [`${airDate} closing prices`],
    },
    source_receipts: [
      { id: 'provisional_market_pack', role: 'market_context', ...sources.market },
      { id: 'preclose_sector_board', role: 'full_market_candidate_scan', ...sources.sector },
      {
        id: 'mops_conferences_1',
        role: 'investor_conference_roster_and_decks',
        market: 'sii',
        ...sources.sii,
      },
      {
        id: 'mops_conferences_2',
        role: 'investor_conference_roster_and_decks',
        market: 'otc',
        ...sources.otc,
      },
      { id: 'tracking_universe', role: 'standing_watchlist', ...sources.tracking },
    ],
    prior_context: [],
    market_candidates: { top: [], bottom: [], eligible_count: 1900 },
    investor_conferences: [],
    tracking_universe: [{ stock_id: '3037', name: '欣興' }],
    candidate_union: [{
      stock_id: '3037',
      name: '欣興',
      origins: ['tracking_universe'],
      snapshot: {},
    }],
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

function makeWedFixture(t, { slotMismatch = false } = {}) {
  const root = makePodcastRoot(t, 'cowork-brief-wed-')
  baseDocs(root)
  writeTrackingSnapshot(root)
  writePostCloseWitness(root, '2026-09-09')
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
        slot_type: slotMismatch ? 'fri' : 'wed',
        previous_published_episode: 'ep50',
        status: 'in_production',
        exception: null,
      },
    },
  })
  writeText(path.join(root, 'ep50/EP50.txt'), 'actual published transcript')
  writeEditorialIntakePreclose(root, {
    episodeArg: 'ep51',
    episode: 51,
    airDate: '2026-09-09',
    airDateLabel: '2026-09-09(Wed)',
    slotType: slotMismatch ? 'fri' : 'wed',
    marketAsOf: '2026-09-08(Tue)',
    completedSessions: ['2026-09-07(Mon)', '2026-09-08(Tue)'],
  })
  writeJson(path.join(root, 'ep51/market-pack.json'), { episode: 51, as_of: '2026-09-09' })
  writeJson(path.join(root, 'ep51/sector-board.json'), { episode: 51, as_of: '2026-09-09' })
  writeJson(path.join(root, 'ep51/weekly-scorecard-2026-09-08-data.json'), { episode: 51 })
  writeText(path.join(root, 'ep51/holdings-source.md'), '南電與宏捷科實際持倉')
  writeJson(path.join(root, 'ep51/audience-brief.json'), { episode: 51 })
  writeText(path.join(root, 'ep51/cowork/staged/research-pack.md'), 'staged research')
  writeText(path.join(root, 'data/cowork-daily/2026-09-09.md'), '<!-- as_of: 2026-09-09 -->\n# 台股盤後分析 2026-09-09（三）\n\ndaily close analysis')
  const chainPath = path.join(root, '產業地圖/data/chains/ai-server.json')
  writeJson(chainPath, { id: 'ai-server', title: 'AI 伺服器' })
  writeIndustryCurriculum(root)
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
  return {
    root,
    episodeArg: 'ep51',
    daily: 'data/cowork-daily/2026-09-09.md',
  }
}

// 25 週課表 + 估值原件：週三 brief 要讓 Cowork 看到「這一週在整季的哪一格」與可讀／停用的估值格。
// W02 故意排成沒有 chain 檔的支線週，用來證明 chain-less 週次也能走完整條供料。
function writeIndustryCurriculum(root, overrides = {}) {
  // 完整檢查會從 overview.json 讀「哪些鏈是 reviewed」，缺檔就整條紅；fixture 要備齊。
  writeJson(path.join(root, '產業地圖/data/overview.json'), { chain_files: ['ai-server.json', 'hbm.json'] })
  writeJson(path.join(root, '產業地圖/data/chains/hbm.json'), { id: 'hbm', title: 'HBM' })
  // 25 週完整課表：消費端跑的是完整檢查（25 週、連續週三、與 roadmap 逐格相符、停用格逐家點名），
  // 沒有「寬鬆測試選項」能把正式 gate 關掉，所以 fixture 也要遵同一份契約。
  // W02 故意排成沒有 chain 檔的支線週，用來證明 chain-less 週次也能走完整條供料。
  writeSeason(root, {
    companies: [
      {
        ticker: '2317',
        name: '鴻海',
        chains: ['ai-server'],
        status: 'ready',
        pending_reason: null,
        metrics: {
          PE: { status: 'ready', current: 16.88 },
          PB: { status: 'ready', current: 1.88 },
          // 真資料裡 2317 的 PS 就是這個狀態：公司層 ready，單一把尺停用。
          PS: { status: 'share-count-disagreement', current: null, pending_reason: '股數口徑待對帳，P/S 暫不畫位置。' },
        },
      },
      {
        ticker: '6669',
        name: '緯穎',
        chains: ['ai-server'],
        status: 'corporate-action-basis-unverified',
        pending_reason: '減資基準待查。',
        metrics: {},
      },
      {
        ticker: '3081',
        name: '聯亞',
        chains: ['optical-interconnect'],
        status: 'ready',
        pending_reason: null,
        metrics: {
          PE: { status: 'ready', current: 42.1 },
          PB: { status: 'ready', current: 5.2 },
          PS: { status: 'ready', current: 6.7 },
        },
      },
    ],
    weeks: seasonWeeks({
      1: {
        chain_id: 'ai-server',
        topic_id: 'ai-server',
        topic_label: 'AI 伺服器（1/1）',
        subtitle: '誰在付錢、交付什麼',
        purpose: 'first_pass',
        valuation_focus: '2317',
        valuation_scope: ['ai-server'],
        valuation_gap: '緯穎 6669 三尺全停。',
        ...overrides,
      },
      2: {
        topic_id: 'optical-interconnect',
        topic_label: '光通訊／矽光子（支線 1/1）',
        subtitle: '沒有教材的支線',
        purpose: 'practicum',
        valuation_focus: '3081',
        valuation_scope: ['optical-interconnect'],
        valuation_gap: '本支線沒有 chain 檔。',
      },
    }),
  })
}

function writeEditorialIntakePostclose(root, episodeArg = 'ep52') {
  const relative = `${episodeArg}/editorial-intake.preclose.json`
  const base = JSON.parse(fs.readFileSync(path.join(root, relative)))
  const airDate = base.air_date.slice(0, 10)
  const preclose = { path: relative, sha256: sha256File(path.join(root, relative)) }
  const sourceRoot = `${episodeArg}/editorial-intake-sources/postclose`
  const rows = ['twse', 'tpex'].map((market) => ({
    date: base.air_date, market, index_close: 100, index_change_pts: 1,
    turnover_ntd: 1000, advancing: 2, declining: 1, institutional_net_ntd: null,
  }))
  const sources = [
    { id: 'current_market_pack', role: 'closing_market_delta', ...sourceReceipt(root, `${sourceRoot}/market-pack.postclose.json`, { as_of: airDate, rows }) },
    { id: 'current_sector_board', role: 'closing_candidate_delta', ...sourceReceipt(root, `${sourceRoot}/sector-board.postclose.json`, { rows: 1900 }) },
    ...['sii', 'otc'].map((market, index) => ({
      id: `mops_conferences_${index + 1}`, role: 'closing_conference_and_deck_delta', market,
      ...sourceReceipt(root, `${sourceRoot}/mops-conferences-${market}-202609.json`, { market }),
    })),
  ]
  writeJson(path.join(root, episodeArg, 'editorial-intake.postclose-delta.json'), {
    schema_version: 'editorial-intake/postclose-delta-v1', episode: base.episode, phase: 'postclose_delta',
    air_date: base.air_date, built_at: `${airDate}T18:47:37+08:00`, preclose,
    current_source_receipts: sources,
    market_delta: { before_as_of: base.data_cutoff.market_as_of, after_as_of: base.air_date, new_sessions: [base.air_date], rows },
    candidate_delta: { top_entered: [], top_exited: [], bottom_entered: [], bottom_exited: [], changed_returns: [] },
    conference_delta: {
      mops_ir_as_of: `${airDate}T18:47:37+08:00`,
      mainline_relevance: { basis: 'preclose_cross_signal_candidates', source: preclose, stock_ids: [] },
      pending_after_snapshot: [], added_events: [], removed_events: [], presentation_added: [],
    },
    required_rechecks: ['MOPS_IR_AFTER_SNAPSHOT_MANUAL_RECHECK：fixture snapshot 之後需重驗'],
  })
  assert.equal(checkEditorialIntake({ podcastDir: root, episodeArg, phase: 'postclose' }).status, 'PASS')
}

// 用同一個已過日期檢查的週三小 fixture，專測 EP53 起的責任切換。
function makeCodeFirstWedFixture(t, episodeNumber = 53) {
  const fixture = makeWedFixture(t)
  const root = fixture.root
  const episodeArg = `ep${episodeNumber}`
  fs.renameSync(path.join(root, 'ep51'), path.join(root, episodeArg))
  const files = [path.join(root, episodeArg)]
  while (files.length) {
    const file = files.pop()
    if (fs.statSync(file).isDirectory()) files.push(...fs.readdirSync(file).map((name) => path.join(file, name)))
    else fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replaceAll('ep51', episodeArg).replaceAll('EP51', episodeArg.toUpperCase()))
  }
  const registry = JSON.parse(fs.readFileSync(path.join(root, 'episode-registry.json')))
  registry.active_episode = episodeArg
  registry.episodes[episodeArg] = { ...registry.episodes.ep51, episode: episodeNumber }
  delete registry.episodes.ep51
  writeJson(path.join(root, 'episode-registry.json'), registry)
  const statePath = path.join(root, 'data/industry-map-series-state.json')
  fs.writeFileSync(statePath, fs.readFileSync(statePath, 'utf8').replaceAll('ep51', episodeArg))
  fs.unlinkSync(path.join(root, episodeArg, 'audience-brief.json'))
  writeEditorialIntakePostclose(root, episodeArg)
  writeNewsFixture(root, episodeArg, '2026-09-09', '2026-09-08')
  writeRelayResearchFixture(root)
  if (episodeNumber >= 55) writeSharedFixture(root, episodeArg, registry.episodes[episodeArg].air_date)
  if (episodeNumber >= 63) deferIndustryMap({ podcastDir: root, episode: episodeArg, expectedDate: registry.episodes[episodeArg].air_date, reason: 'isolated-fixture' })
  return { ...fixture, episodeArg }
}

function writeSharedFixture(root, episodeArg, asOf) {
  const core = { as_of: asOf, sources: [], records: [], gaps: ['隔離測試，不是正式研究。'] }
  writeJson(path.join(root, episodeArg, 'cowork/shared-research.json'), {
    schema_version: 'shared-research/v1', ...core,
    source_sha: crypto.createHash('sha256').update(JSON.stringify(core)).digest('hex'),
  })
}

const RELAY_RESEARCH_PATH = '產業地圖/research/sector-relay-top3'
const RELAY_RESEARCH_FILES = ['README.md', 'results/six-chain-report.md', 'results/fundamental-context.md', 'data-quality-findings.md']

function writeRelayResearchFixture(root) {
  fs.appendFileSync(path.join(root, 'editorial-method.md'), '\n### 週三產業接棒研究：當季機會決定選題\n\nFixture 當季機會優先，研究與持倉、評分窗分開。\n')
  const artifacts = {}
  for (const relative of RELAY_RESEARCH_FILES) {
    const file = path.join(root, RELAY_RESEARCH_PATH, relative)
    writeText(file, `fixture ${relative}: exploratory; NOT_VALIDATED; no current market claim`)
    artifacts[relative] = { sha256: sha256File(file), bytes: fs.statSync(file).size }
  }
  writeJson(path.join(root, RELAY_RESEARCH_PATH, 'results/verification-receipt.json'), {
    status: 'PASS', valid: true, checked_on: '2026-09-09(Wed)',
    primary_horizon_sessions: 60, diagnostic_horizon_sessions: 20,
    six_chain_full_market_validated: false, semantic_gain_validated: false, artifacts,
  })
}

// retrieved_at 與 as_of_date 是兩件事：T−1 收的新聞，as_of 仍是錄音日。
// brief 會擋「retrieved_at 在未來」，所以 fixture 不能拿錄音日當取得時刻。
function writeNewsFixture(root, episodeArg, asOfDate, retrievedAtDate = asOfDate) {
  const bytes = Buffer.from('<rss><channel></channel></rss>\n')
  const sha256 = crypto.createHash('sha256').update(bytes).digest('hex')
  const relative = `data/raw/${sha256}.txt`
  writeText(path.join(root, relative), bytes.toString().trim())
  const value = {
    version: 'research-news/v1', episode: episodeArg, as_of_date: asOfDate,
    retrieved_at: `${retrievedAtDate}T07:10:00Z`, retro_collected: false,
    coverage: [{ status: 'no-results', kept_count: 0 }], articles: [], quarantine: [], gaps: [], complete: true,
    source_receipts: [{ path: relative, sha256, bytes: bytes.length, source_url: 'https://feeds.feedburner.com/rsscna/finance', fetched_at: `${retrievedAtDate}T07:10:00Z` }],
  }
  writeJson(path.join(root, episodeArg, 'editorial-intake-sources/research/research-news.json'), value)
  return value
}


function makeFriFixture(t) {
  const root = makePodcastRoot(t, 'cowork-brief-fri-')
  baseDocs(root)
  writePostCloseWitness(root, '2026-09-04')
  writeJson(path.join(root, 'episode-registry.json'), {
    schema_version: 1,
    active_episode: 'ep52',
    episodes: {
      ep51: {
        episode: 51,
        air_date: '2026-09-02',
        weekday: 'wed',
        slot_type: 'wed',
        previous_published_episode: 'ep50',
        status: 'published',
        exception: null,
      },
      ep52: {
        episode: 52,
        air_date: '2026-09-04',
        weekday: 'fri',
        slot_type: 'fri',
        previous_published_episode: 'ep51',
        status: 'in_production',
        exception: null,
      },
    },
  })
  writeText(path.join(root, 'ep51/EP51.txt'), 'actual Wednesday transcript')
  writeEditorialIntakePreclose(root, {
    episodeArg: 'ep52',
    episode: 52,
    airDate: '2026-09-04',
    airDateLabel: '2026-09-04(Fri)',
    slotType: 'fri',
    marketAsOf: '2026-09-03(Thu)',
    completedSessions: [
      '2026-08-31(Mon)', '2026-09-01(Tue)', '2026-09-02(Wed)', '2026-09-03(Thu)',
    ],
  })
  writeEditorialIntakePostclose(root)
  writeJson(path.join(root, 'ep52/market-pack.json'), { episode: 52, as_of: '2026-09-04' })
  writeJson(path.join(root, 'ep52/biaotai-scan.json'), { episode: 'EP52', evidence: [] })
  writeJson(path.join(root, 'ep52/reveal-scan-contract.json'), { episode: 'ep52' })
  writeJson(path.join(root, 'ep52/reveal-daily.json'), { episode: 'ep52' })
  writeJson(path.join(root, 'ep52/verdicts.computed.json'), {
    episode: 'ep52',
    parent_population: 'ep50/published-calls.json',
    source_contracts: 'ep50/forecast-contracts.json',
    results: [{ call_id: 'EP50-3374', issuance_profile: 'q2', profile: 'q2' }],
  })
  writeJson(path.join(root, 'ep50/frozen-calls.json'), {
    episode: 'ep50', calls: [{ call_id: 'EP50-3374', contract_profile: 'q2' }],
  })
  writeJson(path.join(root, 'ep50/published-calls.json'), {
    episode: 'ep50', calls: [{ call_id: 'EP50-3374', code: '3374', scored: true }],
  })
  writeJson(path.join(root, 'ep50/forecast-contracts.json'), {
    episode: 'EP50', parent_population: 'published-calls.json',
    contracts: [{ call_id: 'EP50-3374', contract_profile: 'q2' }],
    profile_snapshots: { q2: { direction: 'two_stage_no_chase' } },
  })
  writeJson(path.join(root, 'ep52/event-review-verdicts.json'), { episode: 'ep52' })
  writeJson(path.join(root, 'ep52/event-forward-register.json'), { episode: 'ep52' })
  writeText(path.join(root, 'ep52/holdings-source.md'), 'Friday holdings')
  writeText(path.join(root, 'data/cowork-daily/2026-09-04.md'), '<!-- as_of: 2026-09-04 -->\n# 台股盤後分析 2026-09-04（五）\n\nFriday daily close analysis')
  return {
    root,
    episodeArg: 'ep52',
    daily: 'data/cowork-daily/2026-09-04.md',
  }
}

const SELECTION_VALIDATION_REPORT = 'selection-validation-report.json'

function writeSelectionValidationReport(fixture, value = {}) {
  const relative = `${fixture.episodeArg}/${SELECTION_VALIDATION_REPORT}`
  writeJson(path.join(fixture.root, relative), {
    schema_version: 'selection-validation-report/v1',
    episode: fixture.episodeArg,
    ...value,
  })
  return relative
}

function stubVerifier(paths, { report, shaOverrides = {} } = {}) {
  return ({ podcastDir, episodeArg }) => ({
    report: report ?? { episode: episodeArg },
    sourceRefs: paths.map((relative) => ({
      path: relative,
      sha256: shaOverrides[relative] ?? sha256File(path.join(podcastDir, relative)),
    })),
  })
}

function promoteFridayFixtureToEp54(fixture) {
  return promoteFridayFixture(fixture, 54)
}

function promoteFridayFixture(fixture, episodeNumber) {
  const episodeArg = `ep${episodeNumber}`
  const upper = episodeArg.toUpperCase()
  const root = fixture.root
  const intakeRelative = 'editorial-intake.preclose.json'
  const shaBefore = sha256File(path.join(root, 'ep52', intakeRelative))
  fs.renameSync(path.join(root, 'ep52'), path.join(root, episodeArg))
  const files = []
  const stack = [path.join(root, episodeArg)]
  while (stack.length) {
    const dir = stack.pop()
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) { stack.push(full); continue }
      files.push(full)
      const before = fs.readFileSync(full, 'utf8')
      const after = before.replaceAll('ep52', episodeArg).replaceAll('EP52', upper)
        .replaceAll('"episode": 52', `"episode": ${episodeNumber}`)
      if (after !== before) fs.writeFileSync(full, after)
    }
  }
  // 改了 preclose 的 bytes，postclose 裡釘住它的 sha 就得跟著重算 —
  // 這正是 intake 契約要擋的漂移，晉升 fixture 不該順手把它繞過去。
  const shaAfter = sha256File(path.join(root, episodeArg, intakeRelative))
  assert.notEqual(shaAfter, shaBefore)
  for (const full of files) {
    const before = fs.readFileSync(full, 'utf8')
    const after = before.replaceAll(shaBefore, shaAfter)
    if (after !== before) fs.writeFileSync(full, after)
  }
  const registryPath = path.join(root, 'episode-registry.json')
  const registry = JSON.parse(fs.readFileSync(registryPath, 'utf8'))
  registry.active_episode = episodeArg
  registry.episodes[episodeArg] = { ...registry.episodes.ep52, episode: episodeNumber }
  delete registry.episodes.ep52
  writeJson(registryPath, registry)
  writeNewsFixture(root, episodeArg, '2026-09-04')
  if (episodeNumber >= 55) writeSharedFixture(root, episodeArg, registry.episodes[episodeArg].air_date)
  if (episodeNumber >= 63) deferIndustryMap({ podcastDir: root, episode: episodeArg, expectedDate: registry.episodes[episodeArg].air_date, reason: 'isolated-fixture' })
  return { ...fixture, episodeArg }
}

// ---- genuine episode pipeline（local synthetic raw → 真 producer／consumer）----

const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex')

// 與 author job safeFile／fingerprint 同語意的最小版本：逐層拒 symlink，ENOENT 才是 null。
function authorSafeFile(root, relative) {
  let target = root
  for (const part of relative.split('/')) {
    target = path.join(target, part)
    let stats
    try { stats = fs.lstatSync(target) } catch (error) { if (error.code === 'ENOENT') continue; throw error }
    if (stats.isSymbolicLink()) throw Error(`AUTHOR_SYMLINK ${relative}`)
  }
  return target
}
function authorFingerprint(root, relative) {
  const file = authorSafeFile(root, relative)
  try { if (!fs.lstatSync(file).isFile()) throw Error(`AUTHOR_EXPECTED_FILE ${relative}`) } catch (error) { if (error.code === 'ENOENT') return null; throw error }
  return sha(fs.readFileSync(file))
}

export function researchStagedMarkdown(brief) {
  return [`# ${brief.episode.toUpperCase()} 研究包（local synthetic）`, '',
    ...brief.output_contract.required_sections.flatMap(section => [`## ${section}`, '', `${section} 的研究內容。`, ''])].join('\n')
}

// stopAt：raw → research-brief → frozen → research → writing（預設走完）。freeze:false 只用來
// 證明 staging 遇缺凍結時等待、不替 active 原料補凍結（EP58+ 的真 checker 本身就會先擋）。
export function genuineEpisode(t, slot, { stopAt = 'writing', episodeNumber = 58, freeze = true } = {}) {
  const order = ['raw', 'research-brief', 'frozen', 'research', 'writing']
  const reach = step => order.indexOf(step) <= order.indexOf(stopAt)
  let fixture
  if (slot === 'wed') {
    fixture = makeCodeFirstWedFixture(t, episodeNumber)
    fs.copyFileSync(path.join(TOOLS, '../course-transfer-current.md'), path.join(fixture.root, 'course-transfer-current.md'))
  } else {
    fixture = promoteFridayFixture(makeFriFixture(t), episodeNumber)
    writeSelectionValidationReport(fixture)
  }
  const root = fs.realpathSync(fixture.root)
  const ep = fixture.episodeArg
  const registry = JSON.parse(fs.readFileSync(path.join(root, 'episode-registry.json'), 'utf8'))
  const entry = registry.episodes[ep]
  const verifier = slot === 'fri' ? { verifySelectionValidation: stubVerifier([`${ep}/biaotai-scan.json`]) } : {}
  const briefChecker = options => checkCoworkBrief({ ...options, ...verifier })
  const stagedChecker = options => checkCoworkStaged({ ...options, briefChecker })
  const now = new Date(`${entry.air_date}T17:00:00+08:00`)
  const f = { root, ep, number: episodeNumber, slot, entry, now, verifier, briefChecker, stagedChecker, receipts: {} }
  if (!reach('research-brief')) return f
  const research = buildCoworkBrief({ podcastDir: root, episodeArg: ep, phase: 'research', ...verifier })
  writeCoworkBrief({ podcastDir: root, brief: research })
  const researchCheck = briefChecker({ podcastDir: root, episodeArg: ep, phase: 'research' })
  assert.equal(researchCheck.ok, true, researchCheck.errors.join('\n'))
  f.researchBrief = research
  if (!reach('frozen')) return f
  const steps = []
  if (freeze) {
  const frozen = freezeResearchSources({ root, episode: ep, entry, windowId: '16:30', attempt: 1,
    sourceFreezeFile: authorSafeFile(root, sourceFreezeRelative(ep)), safeFile: authorSafeFile, fingerprint: authorFingerprint,
    record: (label, value) => steps.push({ label, ...value }) })
  assert.equal(frozen, true)
  }
  f.freezeSteps = steps
  if (!reach('research')) return f
  fs.mkdirSync(path.join(root, ep, 'cowork/staged'), { recursive: true })
  fs.writeFileSync(path.join(root, ep, 'cowork/staged/research-pack.md'), researchStagedMarkdown(research))
  if (slot === 'fri') {
    for (const name of FRIDAY_EVENT_FILES) fs.copyFileSync(path.join(root, ep, name), path.join(root, ep, 'cowork/staged', name))
  }
  const stagedResearch = stagedChecker({ podcastDir: root, episodeArg: ep, phase: 'research' })
  assert.equal(stagedResearch.ok, true, stagedResearch.errors?.join('\n'))
  if (!reach('writing')) return f
  const writing = buildCoworkBrief({ podcastDir: root, episodeArg: ep, phase: 'writing', ...verifier })
  writeCoworkBrief({ podcastDir: root, brief: writing })
  const writingCheck = briefChecker({ podcastDir: root, episodeArg: ep, phase: 'writing' })
  assert.equal(writingCheck.ok, true, writingCheck.errors.join('\n'))
  f.writingBrief = writing
  return f
}

const SCRIPTS = {
  wed: '# 第一段 大盤週報\n大家好，歡迎收聽韭菜之聲，我是奎叔。本週大盤先看量能，再看族群。\n\n# 第二段 追蹤名單\n每週對帳單先講欣興這一檔的進度。\n\n# 第三段 持倉\n這週持倉沒有動作。\n',
  fri: '# 第一段 大盤週報\n大家好，歡迎收聽韭菜之聲，我是奎叔。本週大盤先看量能。\n\n# 第二段 開獎與預判\n上週開獎先講三三七四。\n\n# 第三段 持倉\n這週持倉沒有動作。\n',
}

// 合成主筆交件：自審四問／anchor／lessons／reviewed_at／findings 由「主筆」寫，sources 留給程式代算。
export function authorRaw3(f, { scriptSuffix = '', review = {}, prose = '稿錄回看：上集直接進盤。採用理由：本地 fixture。缺件：無。' } = {}) {
  const script = `${SCRIPTS[f.slot].trimEnd()}${scriptSuffix}\n`
  const selfReview = {
    reviewed_at: `${f.entry.air_date}T08:00:00Z`,
    answers: Object.fromEntries(['promise', 'sequence', 'listener', 'delivery'].map(key => [key, { answer: `${key} 主筆短答`, anchor: '大家好' }])),
    lessons: { applied: [], next_check: '下次驗開場鉤子' }, blocking_findings: [], ...review,
  }
  return {
    'broadcast-script.md': script,
    'title-and-description.md': `## 推薦標題\nEP.${f.number}｜本地測試標題\n\n## 節目描述\n觀察市場。\n`,
    'candidate-review.md': `# 主筆自審\n\n${prose}\n\n\`\`\`cowork-self-review\n${JSON.stringify(selfReview, null, 2)}\n\`\`\`\n`,
  }
}

function stagingRoot(t, prefix = 'c08-staging-') {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), prefix)))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  return dir
}

function treeHash(root) {
  const out = {}
  const walk = dir => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const full = path.join(dir, entry.name)
      const rel = path.relative(root, full)
      if (entry.isSymbolicLink()) out[rel] = `symlink:${fs.readlinkSync(full)}`
      else if (entry.isDirectory()) { out[`${rel}/`] = 'dir'; walk(full) }
      else out[rel] = sha(fs.readFileSync(full))
    }
  }
  walk(root)
  return out
}

// helper 只用預設真 checker；不再傳 f.briefChecker／f.stagedChecker（注入會被拒）。
function stage(f, out, extra = {}) {
  const common = { enabled: true, podcastDir: f.root, outputRoot: out, now: f.now }
  return {
    exportPacket: (more = {}) => exportWebNormalPacket({ ...common, ...extra, ...more }),
    submit: (packetId, raw3, more = {}) => stageWebNormalRaw3({ ...common, ...extra, packetId, raw3, ...more }),
  }
}

// LOCAL SYNTHETIC repo layout：P=f.root 的父目錄 R 變成本地 git repo（origin 只寫設定，不連網）。
const FIXTURE_ORIGIN = 'https://github.com/qw2811569/jcv-podcast.git'
function git(cwd, args) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')))
  const child = spawnSync('git', ['-C', cwd, ...args], { encoding: 'utf8', env })
  assert.equal(child.status, 0, `git ${args.join(' ')}: ${child.stderr}`)
  return child.stdout.trim()
}
function repoLayout(f, { origin = FIXTURE_ORIGIN } = {}) {
  const repo = path.dirname(f.root)
  if (!fs.existsSync(path.join(repo, '.git'))) {
    git(repo, ['init', '-q'])
    git(repo, ['remote', 'add', 'origin', origin])
  }
  return repo
}
// 測試內獨立推算固定 A（不 import helper 的算法當 expected）。
const expectedAuthority = root => path.join(path.dirname(path.dirname(root)), '.jcv-podcast-state', 'web-normal-authorities',
  sha(Buffer.from(root, 'utf8')))
// 經 helper 的 controller provision 入口建立；每個 P 只有一個 A，不能以重新 provision 換新額度。
function provisionAuthority(t, f, { approvedBy = 'local-synthetic-fixture-owner', approvedAt = '2026-09-01T00:00:00Z' } = {}) {
  repoLayout(f)
  const result = provisionWebNormalAuthority({ podcastDir: f.root, approvedBy, approvedAt })
  assert.equal(result.status, 'AUTHORITY_PROVISIONED', JSON.stringify(result))
  assert.equal(result.root, expectedAuthority(f.root))
  f.authority = result.root
  return result.root
}

const lineageDir = (authority, f) => path.join(authority, f.ep, 'normal-lineage', normalSubject({ episode: f.ep, airDate: f.entry.air_date, slotType: f.slot }).id)
const reservationFiles = (authority, f) => {
  const dir = path.join(lineageDir(authority, f), 'reservations')
  return fs.existsSync(dir) ? fs.readdirSync(dir).sort() : []
}
const lineageOf = f => readNormalLineage({ podcastDir: f.root, episode: f.ep, airDate: f.entry.air_date, slotType: f.slot })

// ---- tests ----

it('預設關閉：未明示 enabled 不寫任何檔；tick／inbox／author 不 import 本 helper', t => {
  assert.equal(WEB_NORMAL_ENABLED_BY_DEFAULT, false)
  const out = stagingRoot(t)
  assert.deepEqual(exportWebNormalPacket({ podcastDir: '/nonexistent', outputRoot: out }), { status: 'DISABLED_BY_DEFAULT', writes: 0 })
  assert.deepEqual(stageWebNormalRaw3({ podcastDir: '/nonexistent', outputRoot: out, enabled: 'yes' }), { status: 'DISABLED_BY_DEFAULT', writes: 0 })
  assert.deepEqual(fs.readdirSync(out), [])
  for (const file of ['run-podcast-production-tick.mjs', 'run-podcast-inbox-job.mjs', 'run-podcast-author-job.mjs', 'run-cowork-handoff.mjs']) {
    assert.equal(fs.readFileSync(path.join(TOOLS, file), 'utf8').includes('podcast-web-session'), false, file)
  }
})

it('週三 EP58 真 producer→freeze→checker：packet 原件 SHA／bytes readback，r0 候選、同意圖 NOOP、exact-parent r1、r2 拒絕', t => {
  const f = genuineEpisode(t, 'wed')
  const out = stagingRoot(t)
  provisionAuthority(t, f)
  const before = treeHash(f.root)
  const run = stage(f, out)
  const packet = run.exportPacket()
  assert.equal(packet.status, 'PACKET_STAGED', JSON.stringify(packet))
  const manifest = JSON.parse(fs.readFileSync(packet.manifest_path, 'utf8'))
  assert.equal(manifest.core.episode, 'ep58'); assert.equal(manifest.core.slot_type, 'wed')
  assert.deepEqual(manifest.core.research_stage.map(item => item.path), ['ep58/cowork/staged/research-pack.md'])
  assert.ok(manifest.core.method_manifest.inputs.length >= 16)
  assert.equal(manifest.core.writing_brief.sha256, sha(fs.readFileSync(path.join(f.root, 'ep58/cowork/brief.writing.json'))))
  for (const item of manifest.files) {
    const original = fs.readFileSync(path.join(f.root, item.path))
    const copy = fs.readFileSync(path.join(path.dirname(packet.manifest_path), item.packet_path))
    assert.ok(copy.equals(original), item.path)
    assert.equal(sha(copy), item.sha256); assert.equal(copy.length, item.bytes)
  }
  assert.deepEqual(manifest.native, NATIVE_DEPENDENCIES)
  assert.equal(Object.values(manifest.claims).some(Boolean), false)
  assert.equal(run.exportPacket().packet_id, packet.packet_id, '同來源同 packet，不另開')

  const r0 = authorRaw3(f)
  const first = run.submit(packet.packet_id, r0, { requestId: '20260909T090000Z-webnormal01' })
  assert.equal(first.status, 'CANDIDATE_STAGED_FOR_REVIEW', JSON.stringify(first))
  assert.equal(first.revision, 0); assert.equal(first.budget_consumed, true)
  assert.equal(first.receipt.canonical_binding, CANONICAL_BINDING_WAITING)
  assert.equal(Object.values(first.receipt.claims).some(Boolean), false)
  assert.equal(first.authority_root, f.authority)
  assert.equal(fs.existsSync(path.join(out, 'ep58/normal-lineage')), false, 'output root 只放 packet 副本，不是 budget namespace')
  const revDir = path.join(f.authority, 'ep58/normal-lineage', first.subject_id, 'revisions/r0')
  for (const name of RAW3_FILES) assert.ok(fs.readFileSync(path.join(revDir, 'raw', name)).equals(Buffer.from(r0[name], 'utf8')), name)
  const merged = fs.readFileSync(path.join(revDir, 'derived/review.merged.md'), 'utf8')
  const validated = validateCoworkSelfReview({ reviewText: merged, episode: 'ep58', now: f.now, sources: {
    research: fs.readFileSync(path.join(f.root, 'ep58/cowork/staged/research-pack.md'), 'utf8'), script: r0['broadcast-script.md'], title: r0['title-and-description.md'] } })
  assert.equal(validated.ok, true, validated.errors.join('\n'))
  assert.equal(validated.review.answers.promise.answer, 'promise 主筆短答', '主筆答案原樣保留')
  const envelope = JSON.parse(fs.readFileSync(path.join(revDir, 'derived/envelope.json'), 'utf8'))
  assert.equal(envelope.schema_version, 'cowork-inbox/1'); assert.equal(envelope.phase, 'writing')
  assert.equal(envelope.brief_sha256, manifest.core.writing_brief.sha256)
  assert.equal(envelope.files['broadcast-script.md'], r0['broadcast-script.md'])
  assert.equal(fs.existsSync(path.join(f.root, 'ep58/cowork/inbox')), false, '不投 live inbox')

  const retry = run.submit(packet.packet_id, r0, { requestId: '20260909T090500Z-otherid999' })
  assert.equal(retry.status, 'NOOP_SAME_INTENT'); assert.equal(retry.budget_consumed, false)
  const r1 = authorRaw3(f, { scriptSuffix: '\n修訂：補一句量能脈絡。' })
  assert.equal(run.submit(packet.packet_id, r1).status, 'REJECTED_WRONG_PARENT')
  assert.equal(run.submit(packet.packet_id, r1, { parentDigest: '0'.repeat(64) }).status, 'REJECTED_STALE_PARENT')
  const second = run.submit(packet.packet_id, r1, { parentDigest: first.raw3_digest, requestId: '20260909T091000Z-webnormal02' })
  assert.equal(second.status, 'CANDIDATE_STAGED_FOR_REVIEW', JSON.stringify(second)); assert.equal(second.revision, 1)
  assert.equal(second.receipt.parent_digest, first.raw3_digest)
  assert.equal(second.receipt.budget.remaining_revisions, 0)
  assert.equal(run.submit(packet.packet_id, r1, { parentDigest: first.raw3_digest, requestId: '20260909T091500Z-again' }).status, 'NOOP_SAME_INTENT')
  assert.equal(run.submit(packet.packet_id, r0, { requestId: '20260909T092000Z-newid' }).status, 'NOOP_SAME_INTENT', '舊 r0 重送仍是 NOOP')
  const r2 = authorRaw3(f, { scriptSuffix: '\n第三版。' })
  for (const parentDigest of [second.raw3_digest, first.raw3_digest, null]) {
    const denied = run.submit(packet.packet_id, r2, { parentDigest, requestId: '20260909T093000Z-brandnew' })
    assert.equal(denied.status, 'REJECTED_REVISION_CAP'); assert.equal(denied.budget_consumed, false)
  }
  const lineage = lineageOf(f)
  assert.equal(lineage.status, 'LINEAGE_READ')
  assert.deepEqual(lineage.reservations.map(item => item.revision), [0, 1])
  assert.deepEqual(lineage.receipts.map(item => item.revision), [0, 1])
  assert.deepEqual(lineage.journal.map(item => item.event), ['RESERVED', 'CANDIDATE_STAGED', 'NOOP_SAME_INTENT', 'RESERVED', 'CANDIDATE_STAGED', 'NOOP_SAME_INTENT', 'NOOP_SAME_INTENT'])
  assert.deepEqual(reservationFiles(f.authority, f), ['r0.json', 'r1.json'])
  assert.deepEqual(treeHash(f.root), before, 'podcast root 前後逐檔 hash 不變')
  console.log(`C08_WED_GENUINE_PASS ${JSON.stringify({ packet_id: packet.packet_id, files: manifest.files.length, r0: first.raw3_digest, r1: second.raw3_digest, subject: first.subject_id })}`)
})

it('週五 stub fixture 不是正例：stubVerifier 報告與無效兩事件只得 WAITING／GAP，注入 checker 被拒，零寫入', t => {
  // 原候選這組曾以 stubVerifier＋{episode} 事件檔產 r0（Pi B4 指出的受限重現）；R1 起 helper 只走真 checker。
  const f = genuineEpisode(t, 'fri')
  const out = stagingRoot(t)
  provisionAuthority(t, f)
  const before = treeHash(f.root)
  const real = stage(f, out).exportPacket()
  assert.notEqual(real.status, 'PACKET_STAGED', JSON.stringify(real))
  assert.equal(real.writes, 0)
  for (const key of ['briefChecker', 'stagedChecker', 'inspect', 'verifySelectionValidation']) {
    const injected = stage(f, out).exportPacket({ [key]: key === 'inspect' ? f.inspect ?? (() => ({})) : f.briefChecker })
    assert.equal(injected.status, 'OVERRIDE_REFUSED', key); assert.equal(injected.writes, 0)
    assert.equal(stage(f, out).submit('0'.repeat(64), authorRaw3(f), { [key]: f.briefChecker }).status, 'OVERRIDE_REFUSED', key)
  }
  // 兩事件 fixture 本身也過不了原 promote 合同（唯讀，write:false）。
  assert.throws(() => promoteFridayEvents({ podcastDir: f.root, episodeArg: f.ep, write: false }), /內容不過驗|不得|必須/u)
  assert.deepEqual(fs.readdirSync(out), []); assert.deepEqual(reservationFiles(f.authority, f), [])
  assert.deepEqual(treeHash(f.root), before)
})

it('研究／凍結未齊即具名 WAITING：不先凍結 active 原料，寫稿三原件不能代替研究', t => {
  const out = stagingRoot(t)
  const briefOnly = genuineEpisode(t, 'wed', { stopAt: 'research-brief' })
  const waitingFreeze = inspectWebNormalSource({ podcastDir: briefOnly.root, now: briefOnly.now })
  assert.equal(waitingFreeze.status, 'WAITING_RESEARCH', '研究尚未交件時先等研究')
  // EP55（無方法快照）真 checker 不要求 freeze：staging 仍只回 WAITING_SOURCE_FREEZE，不建立 freeze。
  const noFreeze = genuineEpisode(t, 'wed', { episodeNumber: 55, freeze: false })
  const missing = stage(noFreeze, out).exportPacket()
  assert.equal(missing.status, 'WAITING_SOURCE_FREEZE', JSON.stringify(missing)); assert.equal(missing.writes, 0)
  assert.equal(fs.existsSync(path.join(noFreeze.root, 'ep55/cowork/source-freeze.json')), false)
  // EP58 freeze 遺失：真 checker 先擋（方法快照綁不到 freeze），staging 只回等待，也不補凍結。
  const lost = genuineEpisode(t, 'wed')
  fs.renameSync(path.join(lost.root, 'ep58/cowork/source-freeze.json'), path.join(lost.root, 'ep58/source-freeze.moved'))
  const lostResult = stage(lost, out).exportPacket()
  assert.ok(['WAITING_SOURCE', 'WAITING_SOURCE_FREEZE'].includes(lostResult.status), JSON.stringify(lostResult))
  assert.equal(fs.existsSync(path.join(lost.root, 'ep58/cowork/source-freeze.json')), false)
  const research = genuineEpisode(t, 'wed', { stopAt: 'research' })
  assert.equal(stage(research, out).exportPacket().status, 'WAITING_WRITING_PREPARE')
  assert.equal(stage(research, out).submit('0'.repeat(64), authorRaw3(research)).status, 'WAITING_WRITING_PREPARE')
  // 週五缺件／不同版見 genuineFridayCli 負例（真 producer 正例上逐項破壞）。
  assert.deepEqual(fs.readdirSync(out), [])
})

it('來源 fail closed：method snapshot／brief／required input 竄改、packet 副本竄改、舊 packet 均不消耗額度', t => {
  const f = genuineEpisode(t, 'wed')
  const out = stagingRoot(t)
  provisionAuthority(t, f)
  const run = stage(f, out)
  const packet = run.exportPacket()
  const manifest = JSON.parse(fs.readFileSync(packet.manifest_path, 'utf8'))
  // packet 副本被改：readback 擋下。
  const copyItem = manifest.files.find(item => item.path.endsWith('market-pack.json'))
  const copyPath = path.join(path.dirname(packet.manifest_path), copyItem.packet_path)
  const original = fs.readFileSync(copyPath)
  fs.chmodSync(copyPath, 0o600); fs.appendFileSync(copyPath, 'tamper')
  assert.equal(run.submit(packet.packet_id, authorRaw3(f)).status, 'PACKET_READBACK_MISMATCH')
  fs.writeFileSync(copyPath, original)
  // method snapshot bin 被改。
  const bin = manifest.core.method_manifest.inputs[0].path
  const binBytes = fs.readFileSync(path.join(f.root, bin))
  fs.chmodSync(path.join(f.root, bin), 0o600); fs.appendFileSync(path.join(f.root, bin), 'x')
  const method = run.submit(packet.packet_id, authorRaw3(f))
  assert.notEqual(method.status, 'CANDIDATE_STAGED_FOR_REVIEW'); assert.equal(method.budget_consumed ?? false, false)
  fs.writeFileSync(path.join(f.root, bin), binBytes)
  // 真 required input 漂移：真 checker 判 brief 綁定失效，或 readback drift，皆不 READY。
  const market = path.join(f.root, 'ep58/market-pack.json')
  const marketBytes = fs.readFileSync(market)
  fs.appendFileSync(market, '\n')
  const drift = run.submit(packet.packet_id, authorRaw3(f))
  assert.notEqual(drift.status, 'CANDIDATE_STAGED_FOR_REVIEW')
  fs.writeFileSync(market, marketBytes)
  // 另一版來源（新 packet）存在時，舊 packet 不能用。
  const freezeFile = path.join(f.root, 'ep58/cowork/source-freeze.json')
  const freezeBytes = fs.readFileSync(freezeFile)
  fs.writeFileSync(freezeFile, `${JSON.stringify({ ...JSON.parse(freezeBytes), brief_research_sha256: '0'.repeat(64) })}\n`)
  const freezeDrift = run.submit(packet.packet_id, authorRaw3(f))
  assert.ok(['WAITING_SOURCE', 'SOURCE_FREEZE_DRIFT'].includes(freezeDrift.status), JSON.stringify(freezeDrift))
  fs.writeFileSync(freezeFile, freezeBytes)
  assert.equal(run.submit('f'.repeat(64), authorRaw3(f)).status, 'PACKET_NOT_FOUND')
  assert.deepEqual(reservationFiles(f.authority, f), [])
  assert.equal(run.submit(packet.packet_id, authorRaw3(f)).status, 'CANDIDATE_STAGED_FOR_REVIEW', '還原後同一 packet 才可用')
})

it('raw3／自審 fail closed：缺件、BOM、fence 非唯一、缺主筆欄、SHA 不符、anchor 編造、blocking finding、未來時間、缺散文', t => {
  const f = genuineEpisode(t, 'wed')
  const out = stagingRoot(t)
  provisionAuthority(t, f)
  const run = stage(f, out)
  const { packet_id: id } = run.exportPacket()
  const good = authorRaw3(f)
  const cases = [
    ['RAW3_FILE_SET', (() => { const { 'candidate-review.md': _drop, ...rest } = good; return rest })()],
    ['RAW3_FILE_SET', { ...good, 'review.md': 'x' }],
    ['RAW3_CONTENT', { ...good, 'broadcast-script.md': `﻿${good['broadcast-script.md']}` }],
    ['RAW3_CONTENT', { ...good, 'title-and-description.md': '   ' }],
    ['SELF_REVIEW_FENCE', { ...good, 'candidate-review.md': `${good['candidate-review.md']}\n${good['candidate-review.md']}` }],
    ['SELF_REVIEW_FENCE', { ...good, 'candidate-review.md': '只有散文' }],
    ['SELF_REVIEW_AUTHOR_FIELD_MISSING', authorRaw3(f, { review: { answers: undefined } })],
    ['SELF_REVIEW_INTEGRITY_MISMATCH', authorRaw3(f, { review: { sources: { script: { sha256: '0'.repeat(64) } } } })],
    ['SELF_REVIEW_INTEGRITY_MISMATCH', authorRaw3(f, { review: { episode: 'ep57' } })],
    ['SELF_REVIEW_PROSE_MISSING', authorRaw3(f, { prose: '' })],
    ['REJECTED_PREFLIGHT', authorRaw3(f, { review: { answers: Object.fromEntries(['promise', 'sequence', 'listener', 'delivery'].map(key => [key, { answer: 'x', anchor: '稿中不存在的句子' }])) } })],
    ['REJECTED_PREFLIGHT', authorRaw3(f, { review: { blocking_findings: ['結構未修'] } })],
    ['REJECTED_PREFLIGHT', authorRaw3(f, { review: { reviewed_at: '2099-01-01T00:00:00Z' } })],
    ['REJECTED_PREFLIGHT', { ...good, 'broadcast-script.md': '# 只有一段\n大家好。\n' }],
    ['GAP_VOICE_REVISION_UNSUPPORTED', authorRaw3(f, { review: { voice_revision: { baseline_path: 'ep58/cowork/x.md', baseline_sha256: '0'.repeat(64) } } })],
  ]
  for (const [expected, raw3] of cases) {
    const result = run.submit(id, JSON.parse(JSON.stringify(raw3)))
    assert.equal(result.status, expected, `${expected}: ${JSON.stringify(result.errors)}`)
    assert.equal(result.budget_consumed, false)
  }
  assert.deepEqual(reservationFiles(f.authority, f), [], '無效輸入不能鑄額度')
  assert.equal(run.submit(id, good).revision, 0)
})

it('output root 隔離：相對、不存在、symlink、alias、與 podcast root／repo 重疊都拒絕', t => {
  const f = genuineEpisode(t, 'wed', { stopAt: 'raw' })
  const out = stagingRoot(t)
  const expect = (outputRoot, code) => assert.throws(() => resolveStagingRoot({ outputRoot, podcastDir: f.root }),
    error => error instanceof WebSessionError && error.code === code, `${outputRoot} → ${code}`)
  expect('relative/out', 'STAGING_ROOT_NOT_ABSOLUTE')
  expect(`${out}/../x`, 'STAGING_ROOT_NOT_ABSOLUTE')
  expect(path.join(out, 'missing'), 'STAGING_ROOT_MISSING')
  fs.mkdirSync(path.join(out, 'real'))
  fs.symlinkSync(path.join(out, 'real'), path.join(out, 'alias'))
  expect(path.join(out, 'alias'), 'STAGING_ROOT_SYMLINK')
  fs.mkdirSync(path.join(out, 'real/inner'))
  expect(path.join(out, 'alias/inner'), 'STAGING_ROOT_SYMLINK')
  fs.mkdirSync(path.join(f.root, 'ep58/staging-out'), { recursive: true })
  expect(path.join(f.root, 'ep58/staging-out'), 'STAGING_ROOT_OVERLAPS_PROTECTED')
  expect(path.dirname(f.root), 'STAGING_ROOT_OVERLAPS_PROTECTED')
  expect(TOOLS, 'STAGING_ROOT_INSIDE_REPOSITORY')
  assert.throws(() => resolveStagingRoot({ outputRoot: path.join(out, 'real'), podcastDir: f.root, protectedRoots: [out] }),
    error => error.code === 'STAGING_ROOT_OVERLAPS_PROTECTED')
  fs.mkdirSync(path.join(out, 'other-repo/.git'), { recursive: true })
  fs.mkdirSync(path.join(out, 'other-repo/out'))
  expect(path.join(out, 'other-repo/out'), 'STAGING_ROOT_INSIDE_REPOSITORY')
  assert.equal(resolveStagingRoot({ outputRoot: path.join(out, 'real'), podcastDir: f.root }), path.join(out, 'real'))
})

it('crash 注入：reservation／raw3／derived／receipt 邊界中斷後以同一原件精確續接，不重買額度；換內容與外來改動 fail closed', t => {
  // B1：同一 P 只有一個固定 A，每個中斷點各用一份 fixture（不能以重新 provision 換新額度）。
  for (const point of ['reserved', 'raw:title-and-description.md', 'derived', 'receipt']) {
    const f = genuineEpisode(t, 'wed')
    const out = stagingRoot(t, `c08-crash-${point.replace(/\W/gu, '')}-`)
    const authority = provisionAuthority(t, f)
    const runner = stage(f, out)
    const { packet_id: id } = runner.exportPacket()
    const r0 = authorRaw3(f)
    assert.throws(() => runner.submit(id, r0, { faults: at => { if (at === point) throw Error(`CRASH_${point}`) } }), new RegExp(`CRASH_${point}`, 'u'))
    assert.deepEqual(reservationFiles(authority, f), ['r0.json'], `${point} 後保留 reservation`)
    const other = runner.submit(id, authorRaw3(f, { scriptSuffix: '\n換內容。' }))
    if (point === 'receipt') assert.equal(other.status, 'REJECTED_WRONG_PARENT')
    else assert.equal(other.status, 'RESERVATION_INCOMPLETE_RESUME_REQUIRED')
    // 同 bytes 但錯 parent 也不能續接（B2）。
    assert.equal(runner.submit(id, r0, { parentDigest: '0'.repeat(64) }).status, 'REJECTED_WRONG_PARENT')
    // 換一個 output root（只有 packet 副本）續接：仍是同一 authority reservation，不另開。
    const otherOut = stagingRoot(t)
    const moved = stage(f, otherOut)
    assert.equal(moved.exportPacket().packet_id, id)
    const resumed = moved.submit(id, r0, { requestId: '20260909T100000Z-resume01' })
    if (point === 'receipt') assert.equal(resumed.status, 'NOOP_SAME_INTENT')
    else { assert.equal(resumed.status, 'CANDIDATE_STAGED_FOR_REVIEW'); assert.equal(resumed.resumed, true); assert.equal(resumed.budget_consumed, false) }
    assert.equal(resumed.revision, 0)
    assert.deepEqual(reservationFiles(authority, f), ['r0.json'])
  }
  // 外來改動：已存 raw 被改、reservation 被改，都保留現場並拒絕。
  const f = genuineEpisode(t, 'wed')
  const out = stagingRoot(t)
  const authority = provisionAuthority(t, f)
  const runner = stage(f, out)
  const { packet_id: id } = runner.exportPacket()
  const r0 = authorRaw3(f)
  const staged = runner.submit(id, r0)
  const rawFile = path.join(authority, 'ep58/normal-lineage', staged.subject_id, 'revisions/r0/raw/broadcast-script.md')
  fs.chmodSync(rawFile, 0o600); fs.appendFileSync(rawFile, 'foreign')
  const mutated = fs.readFileSync(rawFile)
  assert.equal(runner.submit(id, r0).status, 'RAW3_READBACK_MISMATCH')
  assert.ok(fs.readFileSync(rawFile).equals(mutated), '外來改動原樣保留')
  fs.writeFileSync(rawFile, Buffer.from(r0['broadcast-script.md'], 'utf8'))
  const reservationFile = path.join(authority, 'ep58/normal-lineage', staged.subject_id, 'reservations/r0.json')
  const reservation = JSON.parse(fs.readFileSync(reservationFile, 'utf8'))
  fs.chmodSync(reservationFile, 0o600)
  fs.writeFileSync(reservationFile, JSON.stringify({ ...reservation, subject_key: 'normal-author:ep99:x:wed' }))
  assert.equal(runner.submit(id, authorRaw3(f, { scriptSuffix: '\nr1' }), { parentDigest: staged.raw3_digest }).status, 'LINEAGE_RESERVATION_INVALID_PRESERVED')
  fs.writeFileSync(reservationFile, `${JSON.stringify(reservation, null, 2)}\n`)
  fs.writeFileSync(path.join(path.dirname(reservationFile), 'r2.json'), '{}')
  assert.equal(runner.submit(id, r0).status, 'LINEAGE_FOREIGN_ENTRY_PRESERVED')
})

it('競收：同一 reservation 只有一個贏家（in-process 插隊與兩個真 process 同時送）', async t => {
  const f = genuineEpisode(t, 'wed')
  const out = stagingRoot(t)
  const firstAuthority = provisionAuthority(t, f)
  const run = stage(f, out)
  const { packet_id: id } = run.exportPacket()
  const a = authorRaw3(f, { scriptSuffix: '\nA 版。' })
  const b = authorRaw3(f, { scriptSuffix: '\nB 版。' })
  let inner
  const outer = run.submit(id, a, { faults: at => { if (at === 'before-reserve' && !inner) inner = run.submit(id, b) } })
  assert.equal(inner.status, 'CANDIDATE_STAGED_FOR_REVIEW')
  assert.equal(outer.status, 'RACE_LOST_PRESERVED'); assert.equal(outer.budget_consumed, false)
  assert.deepEqual(reservationFiles(firstAuthority, f), ['r0.json'])

  // 兩個真 process 各用不同 output root（各自 packet 副本）競收同一 authority：只能有一個 reservation。
  // 另一份 fixture（另一 P、另一固定 A），不在已用 authority 上重新 provision。
  const g = genuineEpisode(t, 'wed')
  const authority = provisionAuthority(t, g)
  const out2 = stagingRoot(t)
  const out3 = stagingRoot(t)
  const run2 = stage(g, out2)
  assert.equal(stage(g, out3).exportPacket().status, 'PACKET_STAGED')
  const { packet_id: id2 } = run2.exportPacket()
  const scratch = stagingRoot(t, 'c08-race-driver-')
  const driver = path.join(scratch, 'driver.mjs')
  fs.writeFileSync(driver, `import fs from 'node:fs'
import { stageWebNormalRaw3 } from ${JSON.stringify(path.join(import.meta.dirname, 'podcast-web-session.mjs'))}
const args = JSON.parse(process.argv[2])
const result = stageWebNormalRaw3({ ...args, enabled: true, now: new Date(args.now), faults: at => {
  if (at !== 'before-reserve') return
  fs.writeFileSync(args.ready, '')
  while (!fs.existsSync(args.go)) {}
} })
process.stdout.write(JSON.stringify({ status: result.status, revision: result.revision ?? null }))
`)
  const go = path.join(scratch, 'go')
  const children = [a, b].map((raw3, index) => {
    const ready = path.join(scratch, `ready-${index}`)
    const child = spawn(process.execPath, [driver, JSON.stringify({ podcastDir: g.root, outputRoot: index ? out3 : out2, packetId: id2, raw3, now: g.now.toISOString(), ready, go })], { stdio: ['ignore', 'pipe', 'pipe'] })
    let stdout = '', stderr = ''
    child.stdout.on('data', chunk => { stdout += chunk }); child.stderr.on('data', chunk => { stderr += chunk })
    return { ready, done: new Promise(resolve => child.on('close', code => resolve({ code, stdout, stderr }))) }
  })
  const deadline = Date.now() + 120_000
  while (!children.every(child => fs.existsSync(child.ready))) {
    assert.ok(Date.now() < deadline, 'race children never reached reservation')
    await new Promise(resolve => setTimeout(resolve, 20))
  }
  fs.writeFileSync(go, '')
  const results = await Promise.all(children.map(child => child.done))
  for (const result of results) assert.equal(result.code, 0, result.stderr)
  const statuses = results.map(result => JSON.parse(result.stdout).status).sort()
  assert.deepEqual(statuses, ['CANDIDATE_STAGED_FOR_REVIEW', 'RACE_LOST_PRESERVED'])
  assert.deepEqual(reservationFiles(authority, g), ['r0.json'])
  for (const root of [out2, out3]) assert.equal(fs.existsSync(path.join(root, 'ep58/normal-lineage')), false)
  console.log(`C08_RACE_PASS ${JSON.stringify(statuses)}`)
})

it('既有保護不因 staging 繞過：錄完（無音檔）、錄音綁定、inbox／author 交易（含 dangling）、guard BUSY、跨日', t => {
  const f = genuineEpisode(t, 'wed')
  const out = stagingRoot(t)
  provisionAuthority(t, f)
  const run = stage(f, out)
  const { packet_id: id } = run.exportPacket()
  const before = treeHash(f.root)
  const cowork = path.join(f.root, 'ep58/cowork')
  const check = (setup, expected, cleanup) => {
    setup()
    const result = run.submit(id, authorRaw3(f))
    assert.equal(result.status, expected, JSON.stringify(result))
    assert.equal(result.writes, 0)
    cleanup()
  }
  const completed = path.join(cowork, 'recording-completed.json')
  check(() => fs.writeFileSync(completed, JSON.stringify({ schema_version: 'host-recording-completed/v1', episode: 'ep58', air_date: f.entry.air_date,
    source: 'direct-user-message', owner_words: '錄完了', observed_at: `${f.entry.air_date}T08:30:00Z` })), 'RECORDED_PROTECTED', () => fs.unlinkSync(completed))
  check(() => fs.writeFileSync(completed, '{broken'), 'RECORDING_STATE_BLOCKED', () => fs.unlinkSync(completed))
  const binding = path.join(f.root, 'ep58/recording-binding.json')
  check(() => fs.writeFileSync(binding, '{}'), 'RECORDED_PROTECTED', () => fs.unlinkSync(binding))
  const inboxMarker = path.join(cowork, 'inbox-transaction.json')
  check(() => fs.symlinkSync(path.join(cowork, 'missing-target'), inboxMarker), 'INBOX_TRANSACTION_BLOCKED', () => fs.unlinkSync(inboxMarker))
  const authorMarker = path.join(cowork, 'author-transaction.json')
  check(() => fs.symlinkSync(path.join(cowork, 'missing-target'), authorMarker), 'AUTHOR_TRANSACTION_BLOCKED', () => fs.unlinkSync(authorMarker))
  check(() => fs.writeFileSync(authorMarker, 'unreadable'), 'AUTHOR_TRANSACTION_BLOCKED', () => fs.unlinkSync(authorMarker))
  const lock = path.join(cowork, '.session-lock')
  check(() => fs.mkdirSync(lock), 'GUARD_BUSY', () => fs.rmdirSync(lock))
  assert.equal(stageWebNormalRaw3({ enabled: true, podcastDir: f.root, outputRoot: out, packetId: id, raw3: authorRaw3(f),
    now: new Date('2026-09-10T17:00:00+08:00') }).status, 'SKIPPED')
  assert.deepEqual(treeHash(f.root), before)
  assert.deepEqual(reservationFiles(f.authority, f), [])
})

it('身分與分流：actor／replay 拒收，非 EP65 comparison 回 GAP，EP65 不由 staging 初始化或採用', t => {
  const f = genuineEpisode(t, 'wed')
  const out = stagingRoot(t)
  provisionAuthority(t, f)
  const run = stage(f, out)
  const { packet_id: id } = run.exportPacket()
  assert.equal(run.submit(id, authorRaw3(f), { actor: 'code' }).status, 'ACTOR_OVERRIDE_REFUSED')
  assert.equal(run.submit(id, authorRaw3(f), { actor: 'cowork' }).status, 'ACTOR_OVERRIDE_REFUSED')
  assert.equal(run.submit(id, authorRaw3(f), { replay: true }).status, 'REPLAY_REFUSED')
  assert.equal(run.submit(id, authorRaw3(f), { mode: 'comparison' }).status, 'GAP_COMPARISON_UNSUPPORTED')
  assert.equal(run.exportPacket({ mode: 'comparison' }).status, 'GAP_COMPARISON_UNSUPPORTED')
  assert.deepEqual(reservationFiles(f.authority, f), [])
  const ep65 = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'c08-ep65-')))
  t.after(() => fs.rmSync(ep65, { recursive: true, force: true }))
  fs.mkdirSync(path.join(ep65, 'tools'))
  fs.copyFileSync(EPISODE_TYPES, path.join(ep65, 'tools/episode-types.json'))
  fs.writeFileSync(path.join(ep65, 'episode-registry.json'), JSON.stringify({ schema_version: 1, active_episode: 'ep65', episodes: {
    ep65: { episode: 65, air_date: '2026-10-21', weekday: 'wed', slot_type: 'wed', status: 'in_production', previous_published_episode: 'ep64', exception: null } } }))
  const before = treeHash(ep65)
  const gap = exportWebNormalPacket({ enabled: true, podcastDir: ep65, outputRoot: out, now: new Date('2026-10-21T17:00:00+08:00') })
  assert.equal(gap.status, 'GAP_EP65_ORIGINAL_COMPARISON_ROUTE_ONLY')
  assert.deepEqual(treeHash(ep65), before)
})

it('切換規劃：固定 authority 共同 0→1 上限、缺 binding 具名 WAITING；漏列 root 不隱藏、舊式 per-root counter 即拒絕', t => {
  const f = genuineEpisode(t, 'wed')
  const out = stagingRoot(t)
  const lineageArgs = { podcastDir: f.root, episode: 'ep58', airDate: f.entry.air_date, slotType: 'wed' }
  assert.equal(planCanonicalCutover({ stagingRoots: [out], ...lineageArgs }).status, 'AUTHORITY_REPO_INVALID', '非 R/podcast repo layout 不選址')
  repoLayout(f)
  assert.equal(planCanonicalCutover({ stagingRoots: [out], ...lineageArgs }).status, 'WAITING_WEB_NORMAL_AUTHORITY_BINDING')
  provisionAuthority(t, f)
  assert.equal(planCanonicalCutover({ ...lineageArgs }).status, 'WAITING_CANDIDATE_LINEAGE')
  const run = stage(f, out)
  const { packet_id: id } = run.exportPacket()
  const r0 = run.submit(id, authorRaw3(f))
  const plan = planCanonicalCutover({ stagingRoots: [out], ...lineageArgs })
  assert.equal(plan.status, CANONICAL_BINDING_WAITING)
  assert.equal(plan.canonical_consumer_enabled, false)
  assert.equal(plan.authority_root, f.authority)
  assert.deepEqual(plan.shared_cap, { max_revision: 1, reserved_through: 0, remaining_revisions: 1 })
  assert.equal(plan.reservation_digests[0].raw3_digest, r0.raw3_digest)
  assert.equal(plan.receipt_sha256[0].sha256, sha(fs.readFileSync(path.join(lineageDir(f.authority, f), 'revisions/r0/receipt.json'))))
  assert.equal(Object.values(plan.claims).some(Boolean), false)
  // 另一 output root 拿同一份 raw 重送：同 authority NOOP，不是第二個 counter；不列任何 root 仍看見同一 cap。
  const copy = stagingRoot(t)
  const second = stage(f, copy)
  assert.equal(second.submit(second.exportPacket().packet_id, authorRaw3(f)).status, 'NOOP_SAME_INTENT')
  for (const roots of [[out, copy], [copy], []]) assert.deepEqual(planCanonicalCutover({ stagingRoots: roots, ...lineageArgs }).shared_cap, plan.shared_cap)
  // 舊式（R1 前）把 lineage 放在 output root 內 = 第二個 counter；列出即拒絕。
  fs.mkdirSync(path.join(copy, 'ep58/normal-lineage'), { recursive: true })
  assert.equal(planCanonicalCutover({ stagingRoots: [out, copy], ...lineageArgs }).status, 'REJECTED_SECOND_COUNTER')
})

it('subject 只由 episode＋date＋slot 決定（跨 slot packet 互用見 genuineFridayCli 正例）', () => {
  const a = normalSubject({ episode: 'ep58', airDate: '2026-09-09', slotType: 'wed' })
  const b = normalSubject({ episode: 'ep58', airDate: '2026-09-04', slotType: 'fri' })
  assert.notEqual(a.id, b.id)
  assert.equal(a.key, 'normal-author:ep58:2026-09-09:wed')
})

it('D1–D3 native 依賴只回 WAITING：Artifact、GitHub sync、CLI fixture、actor code、replay 都不升格', () => {
  const result = classifyNativeEvidence(['artifact_demo', 'github_sync', 'cli_fixture', 'actor_code', 'replay', { kind: 'session_url' }])
  assert.equal(result.D1, 'WAITING_PRIVATE_DRIVE_IDENTITY')
  assert.equal(result.D2, 'WAITING_WEB_SOURCE_READ')
  assert.equal(result.D3, 'WAITING_RAW3_TRANSPORT')
  assert.equal(result.canonical_success, false)
  assert.equal(result.evidence.every(item => item.accepted === false), true)
})

// ---- R1：Pi REJECT B1–B4 同點回歸（全部帶有效同一 binding 才走到真 reservation／NOOP／readback／plan）----

it('R1-B1 無固定 binding：export／stage 在任何寫入前 WAITING；caller 另指 authority、不符 binding、overlap 全拒且零寫入', t => {
  const f = genuineEpisode(t, 'wed')
  const out = stagingRoot(t)
  repoLayout(f)
  const before = treeHash(f.root)
  const run = stage(f, out)
  for (const result of [run.exportPacket(), run.submit('0'.repeat(64), authorRaw3(f))]) {
    assert.equal(result.status, 'WAITING_WEB_NORMAL_AUTHORITY_BINDING', JSON.stringify(result)); assert.equal(result.writes, 0)
  }
  assert.equal(fs.existsSync(expectedAuthority(f.root)), false, 'consumer 不建 A')
  assert.equal(lineageOf(f).status, 'WAITING_WEB_NORMAL_AUTHORITY_BINDING')
  assert.deepEqual(fs.readdirSync(out), [])
  assert.deepEqual(treeHash(f.root), before, '缺 binding 不替 caller 建立 binding／anchor')
  // caller 自選 counter root（舊式 outputRoot 或明示 authorityRoot）一律拒收。
  const chosen = stagingRoot(t)
  for (const more of [{ authorityRoot: chosen }, { stagingRoot: chosen }, { stateBase: chosen }, { repoRoot: chosen }]) {
    assert.equal(run.exportPacket(more).status, 'OVERRIDE_REFUSED'); assert.equal(run.submit('0'.repeat(64), authorRaw3(f), more).status, 'OVERRIDE_REFUSED')
  }
  const authority = provisionAuthority(t, f)
  const bindingFile = path.join(f.root, 'web-normal-authority-binding.json')
  const good = fs.readFileSync(bindingFile)
  const anchorFile = path.join(authority, 'authority.json')
  const anchor = fs.readFileSync(anchorFile)
  const invalid = []
  const mutateBinding = change => { const v = JSON.parse(good); change(v); fs.writeFileSync(bindingFile, JSON.stringify(v)) }
  mutateBinding(v => { v.authority_root = chosen })                                                     // 指向固定 A 以外
  const moved = run.exportPacket()
  assert.equal(moved.status, 'AUTHORITY_MIGRATION_REQUIRED', JSON.stringify(moved)); assert.equal(moved.writes, 0)
  mutateBinding(v => { v.canonical_consumer_enabled = true }); invalid.push(run.exportPacket())
  mutateBinding(v => { v.podcast_root = '/elsewhere' }); invalid.push(run.exportPacket())
  fs.writeFileSync(bindingFile, good)
  fs.writeFileSync(anchorFile, JSON.stringify({ ...JSON.parse(anchor), binding_id: '0'.repeat(64) })); invalid.push(run.exportPacket())
  fs.writeFileSync(anchorFile, anchor)
  invalid.push(stage(f, authority).exportPacket())                                                       // output root = authority
  fs.mkdirSync(path.join(authority, 'nested')); invalid.push(stage(f, path.join(authority, 'nested')).exportPacket())
  for (const result of invalid) { assert.equal(result.status, 'AUTHORITY_BINDING_INVALID', JSON.stringify(result)); assert.equal(result.writes, 0) }
  assert.deepEqual(fs.readdirSync(out), []); assert.deepEqual(fs.readdirSync(authority).sort(), ['authority.json', 'nested'])
  assert.equal(run.exportPacket().status, 'PACKET_STAGED', '原 binding 還原後才可用')
})

it('R1-B1 有效 binding：A root 用完 r0＋r1 後，B root／新 ID／新 session／新 packet 版本／新內容都不能新 r0；plan 漏列 root 仍見同一 cap', t => {
  const f = genuineEpisode(t, 'wed')
  provisionAuthority(t, f)
  const a = stagingRoot(t), b = stagingRoot(t)
  const runA = stage(f, a), runB = stage(f, b)
  const pa = runA.exportPacket(), pb = runB.exportPacket()
  assert.equal(pa.packet_id, pb.packet_id, '同來源同 packet id；packet 只是副本')
  const a0 = runA.submit(pa.packet_id, authorRaw3(f), { requestId: 'r1-a0' })
  const a1 = runA.submit(pa.packet_id, authorRaw3(f, { scriptSuffix: '\n唯一 r1。' }), { parentDigest: a0.raw3_digest, requestId: 'r1-a1' })
  assert.equal(a0.revision, 0); assert.equal(a1.revision, 1)
  const attempts = [
    runB.submit(pb.packet_id, authorRaw3(f, { scriptSuffix: '\n不同內容新 ID 新 root。' }), { requestId: 'r1-new-session-root' }),
    runB.submit(pb.packet_id, authorRaw3(f, { scriptSuffix: '\n帶 r1 parent。' }), { parentDigest: a1.raw3_digest, requestId: 'r1-b-parent' }),
    runB.submit(pb.packet_id, authorRaw3(f, { scriptSuffix: '\n帶 r0 parent。' }), { parentDigest: a0.raw3_digest }),
  ]
  for (const result of attempts) { assert.equal(result.status, 'REJECTED_REVISION_CAP', JSON.stringify(result)); assert.equal(result.budget_consumed, false) }
  // 改 packet／source 版本：同 subject 仍在同 authority，不重開。
  const research = path.join(f.root, 'ep58/cowork/staged/research-pack.md')
  const original = fs.readFileSync(research)
  fs.appendFileSync(research, '\n新版研究。\n')
  const newVersion = runB.exportPacket()
  assert.notEqual(newVersion.status, 'PACKET_STAGED', '改研究後須重跑 writing prepare；不得換版重買')
  fs.writeFileSync(research, original)
  // 同 bytes 從 B root 重送：exact parent 下 NOOP，不另計。
  assert.equal(runB.submit(pb.packet_id, authorRaw3(f), { requestId: 'r1-b-retry' }).status, 'NOOP_SAME_INTENT')
  assert.equal(runB.submit(pb.packet_id, authorRaw3(f, { scriptSuffix: '\n唯一 r1。' }), { parentDigest: a0.raw3_digest, requestId: 'r1-b-retry1' }).status, 'NOOP_SAME_INTENT')
  for (const root of [a, b]) assert.equal(fs.existsSync(path.join(root, 'ep58/normal-lineage')), false)
  assert.deepEqual(reservationFiles(f.authority, f), ['r0.json', 'r1.json'])
  const args = { podcastDir: f.root, episode: f.ep, airDate: f.entry.air_date, slotType: f.slot }
  for (const roots of [[a, b], [b], []]) {
    const plan = planCanonicalCutover({ stagingRoots: roots, ...args })
    assert.equal(plan.status, CANONICAL_BINDING_WAITING); assert.deepEqual(plan.shared_cap, { max_revision: 1, reserved_through: 1, remaining_revisions: 0 })
  }
  console.log(`C08_R1_B1_PASS ${JSON.stringify({ authority: f.authority, attempts: attempts.map(x => x.status), reservations: reservationFiles(f.authority, f) })}`)
})

it('R1-B1 跨 root 兩個真 process 同時送不同內容：同一 authority 只有一個 r0 reservation', async t => {
  const scene = { retain: false, cleanupConfirmed: false, rootLaunchHalt: false, wrappedAfterHooks: 0, paths: [] }
  // Only this case delegates helper teardown; no other case/helper is changed.
  const scopedT = new Proxy(t, { get(target, key) {
    if (key === 'after') return (callback, options) => {
      const hook = ++scene.wrappedAfterHooks
      return target.after(async (...args) => {
        if (scene.retain) { console.error(`C08_R1_RETAINED_AFTER_HOOK ${JSON.stringify({ hook, ...scene })}`); return }
        return callback(...args)
      }, options)
    }
    const value = Reflect.get(target, key, target)
    return typeof value === 'function' ? value.bind(target) : value
  } })
  const f = genuineEpisode(scopedT, 'wed')
  const authority = provisionAuthority(scopedT, f)
  const roots = [stagingRoot(scopedT), stagingRoot(scopedT)]
  const id = stage(f, roots[0]).exportPacket().packet_id
  assert.equal(stage(f, roots[1]).exportPacket().packet_id, id)
  const scratch = stagingRoot(scopedT, 'c08-r1-race-')
  const driver = path.join(scratch, 'driver.mjs')
  const proofParent = process.env.PODCAST_NATIVE_PROOF_ROOT || os.tmpdir()
  fs.mkdirSync(proofParent, { recursive: true })
  const proofRoot = fs.mkdtempSync(path.join(proofParent, 'web-cross-root-race-'))
  scene.paths = [path.resolve(f.root, '../../..'), f.root, authority, ...roots, scratch, proofRoot]
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
  const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
  const sourcePins = () => [fileURLToPath(import.meta.url), path.join(import.meta.dirname, 'podcast-web-session.mjs')].map(file => {
    const bytes = fs.readFileSync(file)
    return { path: file, bytes: bytes.length, sha256: sha(bytes) }
  })
  const beforePins = sourcePins()
  const detail = error => ({ name: error?.name ?? typeof error, code: error?.code ?? null, message: String(error?.message ?? error), stack: error?.stack ?? null, cause: error?.cause ? detail(error.cause) : null })
  const harness = (code, message) => Object.assign(new Error(message), { code, harness: true })
  // Passive /proc reads never poll()/waitpid() or reap on behalf of the subject.
  const procRead = (file, deadline) => {
    const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK)
    try {
      const chunks = []; let size = 0
      if (!fs.fstatSync(fd).isFile()) throw harness('HARNESS_PROC_KIND', file)
      while (true) {
        if (performance.now() >= deadline) throw harness('HARNESS_PROC_DEADLINE', file)
        const chunk = Buffer.alloc(4096), n = fs.readSync(fd, chunk, 0, chunk.length, null)
        if (performance.now() >= deadline) throw harness('HARNESS_PROC_DEADLINE', file)
        if (!n) break
        size += n; if (size > 65_536) throw harness('HARNESS_PROC_LIMIT', file)
        chunks.push(chunk.subarray(0, n))
      }
      return Buffer.concat(chunks)
    } finally { fs.closeSync(fd) }
  }
  const identity = (pid, deadline = performance.now() + 1_000) => {
    try {
      const readStat = () => {
        const raw = procRead(`/proc/${pid}/stat`, deadline).toString('utf8')
        const fields = raw.slice(raw.lastIndexOf(')') + 2).trim().split(/\s+/)
        if (Number(raw.slice(0, raw.indexOf(' '))) !== pid || !/^\d+$/.test(fields[19] ?? '')) throw harness('HARNESS_PROC_SHAPE', raw)
        return { pid, stat: raw, state: fields[0], ppid: Number(fields[1]), pgid: Number(fields[2]), sid: Number(fields[3]), start_ticks: fields[19] }
      }
      const first = readStat(), cmdline = procRead(`/proc/${pid}/cmdline`, deadline), last = readStat()
      if (first.start_ticks !== last.start_ticks) return { pid, presence: 'UNKNOWN', unknown: 'identity changed while reading', first, last }
      const argv = cmdline.toString('utf8').split('\0'); if (argv.at(-1) === '') argv.pop()
      return { ...last, presence: 'PRESENT', argv, cmdline_base64: cmdline.toString('base64') }
    } catch (error) {
      const absent = error.code === 'ENOENT' || error.code === 'ESRCH'
      return { pid, presence: absent ? 'ABSENT' : 'UNKNOWN', missing: absent, error: detail(error) }
    }
  }
  function raceDriver() {
    const args = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'))
    const emit = record => process.stdout.write(`WEB_RACE_CHILD ${JSON.stringify({ ...record, pid: process.pid, utc: new Date().toISOString() })}\n`)
    const errorData = (error, seen = new Set()) => {
      if (error === null || typeof error !== 'object') return typeof error === 'function' ? String(error) : error
      if (seen.has(error)) return { circular: true }
      seen.add(error)
      return Object.fromEntries(Object.getOwnPropertyNames(error).map(key => [key, errorData(error[key], seen)]))
    }
    const stat = fs.readFileSync(`/proc/${process.pid}/stat`, 'utf8')
    const start_ticks = stat.slice(stat.lastIndexOf(')') + 2).trim().split(/\s+/)[19]
    let ok = false
    emit({ event: 'CHILD_STARTED', start_ticks, argv: process.argv })
    try {
      const result = stageWebNormalRaw3({ ...args.input, enabled: true, now: new Date(args.input.now), faults: at => {
        if (at !== 'before-reserve') return
        const ready = { event: 'BARRIER_READY', stage: at, pid: process.pid, start_ticks, argv: process.argv, utc: new Date().toISOString() }
        fs.writeFileSync(`${args.ready}.writing`, JSON.stringify(ready), { flag: 'wx' })
        fs.renameSync(`${args.ready}.writing`, args.ready)
        emit(ready)
        const until = performance.now() + 125_000, sleeper = new Int32Array(new SharedArrayBuffer(4))
        while (true) {
          if (fs.existsSync(args.abort)) throw Object.assign(new Error('parent aborted race barrier'), { code: 'HARNESS_BARRIER_ABORT' })
          if (fs.existsSync(args.go)) break
          if (performance.now() >= until) throw Object.assign(new Error('race barrier control deadline'), { code: 'HARNESS_BARRIER_DEADLINE' })
          Atomics.wait(sleeper, 0, 0, 10)
        }
        emit({ event: 'BARRIER_RELEASED', start_ticks })
      } })
      emit({ event: 'CHILD_RESULT', result })
      ok = true
    } catch (error) {
      process.exitCode = 1
      process.stderr.write(`${String(error?.stack ?? error)}\n`)
      emit({ event: 'CHILD_ERROR', webSessionError: error instanceof WebSessionError, error: errorData(error) })
    } finally { emit({ event: 'CHILD_FINISHED', ok, exitCode: process.exitCode ?? 0, start_ticks }) }
  }
  fs.writeFileSync(driver, `import fs from 'node:fs'\nimport { stageWebNormalRaw3, WebSessionError } from ${JSON.stringify(path.join(import.meta.dirname, 'podcast-web-session.mjs'))}\n(${raceDriver.toString()})()\n`)
  const go = path.join(scratch, 'go')
  const abort = path.join(scratch, 'abort'), children = [], secondary = []
  let primary = null, release = null, results = null
  const records = row => Buffer.concat(row.stdout).toString('utf8').trimEnd().split('\n').filter(line => line.startsWith('WEB_RACE_CHILD ')).map(line => JSON.parse(line.slice('WEB_RACE_CHILD '.length)))
  const untilClosed = async ms => {
    const deadline = performance.now() + ms
    while (children.some(row => row.child && !row.close) && performance.now() < deadline) await sleep(20)
    return children.every(row => !row.child || row.close)
  }
  const matches = (row, current) => current.presence === 'PRESENT' && current.start_ticks === row.initial?.start_ticks && current.ppid === process.pid && current.pgid === row.pid && current.sid === row.pid && JSON.stringify(current.argv) === JSON.stringify(row.argv)
  const groupCensus = (row, deadline = performance.now() + 1_000) => {
    const members = [], unknown = [], absent = []
    if (!row.pid) return { status: 'NOT_LAUNCHED', members }
    let directory
    try { directory = fs.opendirSync('/proc', { bufferSize: 32 }) } catch (error) { return { status: 'UNKNOWN', members, unknown: [{ scope: '/proc', error: detail(error) }], absent } }
    let checked = 0
    try { while (true) {
      if (performance.now() >= deadline) { unknown.push({ scope: '/proc', reason: 'census deadline reached' }); break }
      let entry
      try { entry = directory.readSync() } catch (error) { unknown.push({ scope: '/proc', error: detail(error) }); break }
      if (!entry) break
      const name = entry.name
      if (!/^\d+$/.test(name)) continue
      if (++checked > 8192 || performance.now() >= deadline) { unknown.push({ scope: '/proc', reason: 'census bound reached' }); break }
      let raw
      try { raw = procRead(`/proc/${name}/stat`, deadline).toString('utf8') } catch (error) {
        if (error.code === 'ENOENT' || error.code === 'ESRCH') absent.push({ pid: Number(name), code: error.code })
        else unknown.push({ pid: Number(name), error: detail(error) })
        continue
      }
      const fields = raw.slice(raw.lastIndexOf(')') + 2).trim().split(/\s+/)
      if (Number(raw.slice(0, raw.indexOf(' '))) !== Number(name) || !/^\d+$/.test(fields[19] ?? '')) { unknown.push({ pid: Number(name), reason: 'malformed stat', raw }); continue }
      if (Number(fields[2]) === row.pid && Number(fields[3]) === row.pid) {
        const current = identity(Number(name), deadline)
        if (current.presence === 'PRESENT') members.push(current)
        else if (current.presence === 'ABSENT') absent.push(current)
        else unknown.push(current)
      }
    } } finally { try { directory.closeSync() } catch (error) { unknown.push({ scope: '/proc', error: detail(error) }) } }
    return { status: unknown.length ? 'UNKNOWN' : 'OBSERVED', utc: new Date().toISOString(), checked, members, unknown, absent }
  }
  const saveProof = phase => {
    const target = path.join(proofRoot, phase), inventory = [], evidenceErrors = [], exclusions = []
    const limits = { memberBytes: 8_388_608, totalBytes: 24_000_000, members: 2048, depth: 24, dataMs: 2000, footerMs: 500 }
    const started = performance.now(), deadline = started + limits.dataMs, footerDeadline = deadline + limits.footerMs
    const budget = { bytes: 0, members: 0 }
    const checkDeadline = (until = deadline) => { if (performance.now() >= until) throw harness('HARNESS_EVIDENCE_DEADLINE', phase) }
    fs.mkdirSync(target, { mode: 0o700 })
    const attempt = fn => { try { return fn() } catch (error) { evidenceErrors.push(detail(error)); return null } }
    const save = (relative, bytes, footer = false) => {
      const until = footer ? footerDeadline : deadline
      checkDeadline(until)
      const file = path.join(target, relative); fs.mkdirSync(path.dirname(file), { recursive: true })
      const fd = fs.openSync(file, fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_EXCL | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK, 0o600)
      try {
        const st = fs.fstatSync(fd); if (!st.isFile() || st.nlink !== 1) throw harness('HARNESS_EVIDENCE_OUTPUT_KIND', relative)
        let position = 0
        while (position < bytes.length) {
          checkDeadline(until)
          const n = fs.writeSync(fd, bytes, position, Math.min(65_536, bytes.length - position))
          if (!n) throw harness('HARNESS_EVIDENCE_SHORT_WRITE', relative)
          position += n
        }
        checkDeadline(until)
      } finally { fs.closeSync(fd) }
      inventory.push({ path: relative, bytes: bytes.length, sha256: sha(bytes) })
    }
    const coldTree = (root, relative) => {
      const chain = [], directoryFlags = fs.constants.O_RDONLY | fs.constants.O_DIRECTORY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK
      const generation = st => Object.fromEntries(['dev', 'ino', 'mode', 'nlink', 'size', 'mtimeNs', 'ctimeNs'].map(key => [key, String(st[key])]))
      const same = (a, b) => JSON.stringify(generation(a)) === JSON.stringify(generation(b))
      const via = (fd, name) => `/proc/self/fd/${fd}/${name}`
      const exclude = (member, error, st = null) => {
        exclusions.push({ path: member, status: 'INCOMPLETE_NOT_READ', generation: st ? generation(st) : null, error: detail(error) })
        evidenceErrors.push(detail(error))
      }
      const verifyChain = () => {
        checkDeadline()
        for (const [index, entry] of chain.entries()) {
          const held = fs.fstatSync(entry.fd, { bigint: true })
          const named = fs.lstatSync(index ? via(chain[index - 1].fd, entry.name) : '/', { bigint: true })
          if (!held.isDirectory() || !named.isDirectory() || !same(entry.opened, held) || !same(held, named)) throw harness('HARNESS_EVIDENCE_ANCESTOR_DRIFT', entry.name)
        }
      }
      const openDirectory = name => {
        verifyChain()
        if (chain.length >= 128) throw harness('HARNESS_EVIDENCE_ANCESTOR_LIMIT', name)
        const file = chain.length ? via(chain.at(-1).fd, name) : '/'
        const named = fs.lstatSync(file, { bigint: true })
        if (!named.isDirectory()) throw harness('HARNESS_EVIDENCE_DIRECTORY_KIND', file)
        const fd = fs.openSync(file, directoryFlags)
        try {
          const opened = fs.fstatSync(fd, { bigint: true }), after = fs.lstatSync(file, { bigint: true })
          if (!opened.isDirectory() || !same(named, opened) || !same(opened, after)) throw harness('HARNESS_EVIDENCE_DIRECTORY_DRIFT', file)
          chain.push({ fd, name, opened })
        } catch (error) { fs.closeSync(fd); throw error }
      }
      const walk = (dest, depth) => {
        verifyChain()
        if (depth > limits.depth) throw harness('HARNESS_EVIDENCE_DEPTH_LIMIT', dest)
        const parent = chain.at(-1), directory = fs.opendirSync(`/proc/self/fd/${parent.fd}`, { bufferSize: 32 })
        // Stream bounded entries; do not materialize/sort an unbounded directory.
        try { while (true) {
          checkDeadline()
          verifyChain()
          const entry = directory.readSync(); if (!entry) break
          const name = entry.name
          if (++budget.members > limits.members) throw harness('HARNESS_EVIDENCE_MEMBER_LIMIT', dest)
          const member = `${dest}/${name}`
          if (depth + 1 > limits.depth) throw harness('HARNESS_EVIDENCE_DEPTH_LIMIT', member)
          if (!name || name === '.' || name === '..' || /[\\/\x00-\x1f\x7f]/.test(name)) { exclude(member, harness('HARNESS_EVIDENCE_NAME', member)); continue }
          const file = via(parent.fd, name)
          let named
          try {
            verifyChain(); named = fs.lstatSync(file, { bigint: true })
            if (named.isDirectory()) {
              openDirectory(name)
              try { walk(member, depth + 1) } finally { try { fs.closeSync(chain.pop().fd) } catch (error) { exclude(member, error) } }
              verifyChain()
              continue
            }
            if (!named.isFile() || named.nlink !== 1n) throw harness('HARNESS_EVIDENCE_UNSAFE_KIND_OR_ALIAS', member)
            if (named.size > BigInt(limits.memberBytes) || budget.bytes + Number(named.size) > limits.totalBytes) throw harness('HARNESS_EVIDENCE_BYTE_LIMIT', member)
            const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK)
            let bytes, before, after
            try {
              before = fs.fstatSync(fd, { bigint: true })
              if (!before.isFile() || before.nlink !== 1n || !same(named, before) || !same(before, fs.lstatSync(file, { bigint: true }))) throw harness('HARNESS_EVIDENCE_FILE_GENERATION', member)
              const chunks = []; let position = 0
              while (position < Number(before.size)) {
                checkDeadline()
                const chunk = Buffer.alloc(Math.min(65_536, Number(before.size) - position))
                const n = fs.readSync(fd, chunk, 0, chunk.length, position)
                if (!n) throw harness('HARNESS_EVIDENCE_SHORT_READ', member)
                position += n; budget.bytes += n; chunks.push(chunk.subarray(0, n))
                if (budget.bytes > limits.totalBytes) throw harness('HARNESS_EVIDENCE_BYTE_LIMIT', member)
              }
              checkDeadline()
              bytes = Buffer.concat(chunks); after = fs.fstatSync(fd, { bigint: true })
              if (!same(before, after) || !same(after, fs.lstatSync(file, { bigint: true }))) throw harness('HARNESS_EVIDENCE_FILE_DRIFT', member)
              verifyChain()
              save(member, bytes)
              if (!same(after, fs.fstatSync(fd, { bigint: true })) || !same(after, fs.lstatSync(file, { bigint: true }))) throw harness('HARNESS_EVIDENCE_FILE_DRIFT', member)
              verifyChain()
              inventory.at(-1).source_generation = generation(after)
            } finally { try { fs.closeSync(fd) } catch (error) { exclude(member, error) } }
          } catch (error) {
            exclude(member, error, named)
            if (performance.now() >= deadline || budget.members >= limits.members || budget.bytes >= limits.totalBytes) throw error
          }
        } } finally { try { directory.closeSync() } catch (error) { exclude(dest, error) } }
        verifyChain()
      }
      try {
        openDirectory('')
        for (const name of path.resolve(root).split('/').filter(Boolean)) openDirectory(name)
        walk(relative, 0)
      } catch (error) { exclude(relative, error); throw error } finally {
        while (chain.length) { try { fs.closeSync(chain.pop().fd) } catch (error) { exclude(relative, error) } }
      }
    }
    // Attempt every complete stream before any fallible proc/tree metadata read.
    for (const row of children) for (const name of ['stdout', 'stderr']) attempt(() => save(`child-${row.index}/${name}.bin`, Buffer.concat(row[name])))
    const rows = children.map(row => {
      const current = row.pid ? identity(row.pid, deadline) : null, census = attempt(() => groupCensus(row, deadline))
      if (current?.presence === 'UNKNOWN' || census?.status === 'UNKNOWN') evidenceErrors.push(detail(harness('HARNESS_PROC_UNKNOWN', String(row.pid))))
      return { index: row.index, pid: row.pid, argv: row.argv, outputRoot: row.outputRoot, raw3_sha256: row.raw3_sha256, initial: row.initial, current, groupCensus: census, ready: row.readyValue ?? null, readyObserved: row.readyObserved ?? null, exit: row.exit ?? null, close: row.close ?? null, streamEnd: row.streamEnd, errors: row.errors, signals: row.signals, cleanup: row.cleanup ?? null }
    })
    attempt(() => coldTree(scratch, 'scratch')); attempt(() => coldTree(authority, 'authority'))
    const receipt = { schema: 'web-cross-root-race-recovery/v1', phase, utc: new Date().toISOString(), proofRoot, status: evidenceErrors.length ? 'INCOMPLETE' : 'CAPTURED', limits, budget, elapsedMs: performance.now() - started, scene, primary: primary ? detail(primary) : null, secondary, evidenceErrors, exclusions, beforePins, afterPins: attempt(() => { checkDeadline(); return sourcePins() }), roots, packetId: id, release, children: rows, reservations: attempt(() => { checkDeadline(); return reservationFiles(authority, f) }) }
    receipt.status = evidenceErrors.length ? 'INCOMPLETE' : 'CAPTURED'
    attempt(() => save('receipt.json', Buffer.from(`${JSON.stringify(receipt, null, 2)}\n`), true))
    attempt(() => save('inventory.json', Buffer.from(`${JSON.stringify({ status: evidenceErrors.length ? 'INCOMPLETE' : 'CAPTURED', files: inventory, exclusions, evidenceErrors }, null, 2)}\n`), true))
    console.log(`C08_R1_CROSS_ROOT_RACE_PROOF ${JSON.stringify({ phase, proofRoot, files: inventory.length })}`)
    if (evidenceErrors.length) throw harness('HARNESS_EVIDENCE_INCOMPLETE', JSON.stringify(evidenceErrors))
  }
  const note = error => {
    if (!primary) primary = error; else secondary.push(detail(error))
    console.error(`C08_R1_CROSS_ROOT_RACE_CLEANUP_OR_EVIDENCE_ERROR ${JSON.stringify(detail(error))}`)
  }
  try {
    for (const [index, outputRoot] of roots.entries()) {
      const ready = path.join(scratch, `ready-${index}.json`), inputPath = path.join(scratch, `input-${index}.json`)
      const input = { podcastDir: f.root, outputRoot, packetId: id, raw3: authorRaw3(f, { scriptSuffix: `\n跨 root ${index}。` }), now: f.now.toISOString() }
      fs.writeFileSync(inputPath, JSON.stringify({ input, ready, go, abort }), { flag: 'wx' })
      const row = { index, ready, outputRoot, raw3_sha256: sha(Buffer.from(JSON.stringify(input.raw3))), argv: [process.execPath, driver, inputPath], stdout: [], stderr: [], streamEnd: {}, errors: [], signals: [] }
      children.push(row) // Track before any subsequent fallible observation/setup.
      scene.retain = true // Registered helper after-hooks must not erase unresolved children or evidence.
      const child = row.child = spawn(process.execPath, row.argv.slice(1), { detached: true, stdio: ['ignore', 'pipe', 'pipe'] })
      row.pid = child.pid ?? null
      for (const name of ['stdout', 'stderr']) {
        child[name].on('data', chunk => row[name].push(Buffer.from(chunk)))
        child[name].on('end', () => { row.streamEnd[name] = true })
        child[name].on('error', error => row.errors.push({ stream: name, ...detail(error) }))
      }
      child.once('error', error => row.errors.push({ stream: 'process', ...detail(error) }))
      child.once('exit', (code, signal) => { row.exit = { code, signal, utc: new Date().toISOString() } })
      child.once('close', (code, signal) => { row.close = { code, signal, utc: new Date().toISOString() } })
      row.initial = row.pid ? identity(row.pid) : null
    }
    assert.notEqual(roots[0], roots[1]); assert.notEqual(children[0].raw3_sha256, children[1].raw3_sha256)
    const deadline = performance.now() + 120_000
    while (true) {
      if (children.some(row => row.exit || row.close || row.errors.length)) {
        await untilClosed(2_000)
        throw harness('HARNESS_EARLY_CHILD_EXIT', `child exited before both true before-reserve barriers; full result at ${proofRoot}`)
      }
      for (const row of children) if (!row.readyValue && fs.existsSync(row.ready)) {
        row.readyValue = JSON.parse(fs.readFileSync(row.ready, 'utf8')); row.readyObserved = identity(row.pid)
        assert.equal(row.readyValue.stage, 'before-reserve'); assert.equal(row.readyValue.pid, row.pid)
        assert.equal(row.readyValue.start_ticks, row.readyObserved.start_ticks)
        assert.deepEqual(row.readyValue.argv, row.argv)
        assert.ok(matches(row, row.readyObserved), 'READY must match the actual launched OS identity')
      }
      if (children.every(row => row.readyValue)) break
      if (performance.now() >= deadline) throw harness('HARNESS_READY_DEADLINE', `race children never reached reservation; full result at ${proofRoot}`)
      await sleep(20)
    }
    release = { utc: new Date().toISOString(), identities: children.map(row => identity(row.pid)), reservations: reservationFiles(authority, f) }
    assert.deepEqual(release.reservations, [], 'both actual before-reserve barriers precede any reservation')
    assert.notEqual(children[0].pid, children[1].pid)
    for (const [index, row] of children.entries()) {
      assert.ok(matches(row, release.identities[index]), 'both true barrier processes must still be alive before one common release')
      assert.notEqual(release.identities[index].state, 'Z')
    }
    fs.writeFileSync(go, '', { flag: 'wx' })
    if (!await untilClosed(60_000)) throw harness('HARNESS_RESULT_DEADLINE', `race child did not close both stdio pipes; full result at ${proofRoot}`)
    results = children.map(row => {
      assert.equal(row.exit?.code, 0, Buffer.concat(row.stderr).toString('utf8')); assert.equal(row.exit?.signal, null)
      assert.equal(row.close.code, 0); assert.equal(row.close.signal, null)
      assert.deepEqual(row.streamEnd, { stdout: true, stderr: true }); assert.deepEqual(row.errors, [])
      const actual = records(row), result = actual.filter(record => record.event === 'CHILD_RESULT')
      const started = actual.filter(record => record.event === 'CHILD_STARTED')
      assert.equal(started.length, 1); assert.equal(started[0].pid, row.pid); assert.equal(started[0].start_ticks, row.initial.start_ticks); assert.deepEqual(started[0].argv, row.argv)
      assert.equal(result.length, 1); assert.equal(actual.filter(record => record.event === 'BARRIER_READY').length, 1)
      assert.equal(actual.filter(record => record.event === 'BARRIER_RELEASED').length, 1)
      const lastLine = Buffer.concat(row.stdout).toString('utf8').trimEnd().split('\n').at(-1)
      assert.equal(lastLine, `WEB_RACE_CHILD ${JSON.stringify(actual.at(-1))}`)
      assert.equal(actual.at(-1).event, 'CHILD_FINISHED'); assert.equal(actual.at(-1).ok, true); assert.equal(actual.at(-1).exitCode, 0)
      assert.equal(actual.at(-1).pid, row.pid); assert.equal(actual.at(-1).start_ticks, row.initial.start_ticks)
      return result[0].result
    })
    assert.deepEqual(results.map(result => result.status).sort(), ['CANDIDATE_STAGED_FOR_REVIEW', 'RACE_LOST_PRESERVED'])
    assert.deepEqual(reservationFiles(authority, f), ['r0.json'])
    assert.deepEqual(sourcePins(), beforePins)
  } catch (error) { primary = error } finally {
    // Preserve the first error and full pre-cleanup state before releasing/killing anything.
    try { saveProof('before-cleanup') } catch (error) { if (!primary) primary = error; else note(error) }
    try {
      try { fs.writeFileSync(abort, '', { flag: 'wx' }) } catch (error) { note(error) }
      await untilClosed(1_000)
      for (const signal of ['SIGTERM', 'SIGKILL']) {
        for (const row of children) if (row.child && !row.close) {
          const current = identity(row.pid)
          if (!matches(row, current)) { note(harness('HARNESS_CLEANUP_IDENTITY_UNKNOWN', JSON.stringify(current))); continue }
          const action = { signal, utc: new Date().toISOString(), identity: current }; row.signals.push(action)
          try { process.kill(-row.pid, signal); action.sent = true } catch (error) { action.error = detail(error); if (error.code !== 'ESRCH') note(error) }
        }
        if (await untilClosed(2_000)) break
      }
      for (const row of children) {
        if (!row.child) { row.cleanup = { confirmed: true, status: 'NOT_LAUNCHED' }; continue }
        const current = row.pid ? identity(row.pid) : null
        let census
        try { census = groupCensus(row) } catch (error) { note(error) }
        const directReaped = !row.pid ? Boolean(row.close) : Boolean(row.exit && row.close)
        const absent = !row.pid || current?.presence === 'ABSENT'
        const censusKnownEmpty = !row.pid || (census?.status === 'OBSERVED' && census.members.length === 0 && census.unknown.length === 0)
        const streamsClosed = row.streamEnd.stdout === true && row.streamEnd.stderr === true
        row.cleanup = { confirmed: directReaped && absent && censusKnownEmpty && streamsClosed, directReaped, absent, censusKnownEmpty, streamsClosed, identity: current, census }
        if (!row.cleanup.confirmed) {
          note(harness('HARNESS_CLEANUP_INCOMPLETE', `unreaped/unclosed child ${row.pid}; no cleanup claim`))
        }
      }
    } catch (error) { if (!primary) primary = error; else note(error) }
    scene.cleanupConfirmed = children.every(row => row.cleanup?.confirmed === true)
    scene.retain = Boolean(primary) || !scene.cleanupConfirmed
    scene.rootLaunchHalt = scene.retain
    try { saveProof('after-cleanup') } catch (error) { if (!primary) primary = error; else note(error) }
    scene.retain = Boolean(primary) || !scene.cleanupConfirmed
    scene.rootLaunchHalt = scene.retain
    if (scene.rootLaunchHalt) {
      const halt = { schema: 'web-race-root-launch-halt/v1', status: 'STOP_ROOT_SUBSEQUENT_LAUNCHES', utc: new Date().toISOString(), scene, proofRoot, primary: primary ? detail(primary) : null, secondary, children: children.map(row => ({ pid: row.pid, argv: row.argv, initial: row.initial, exit: row.exit ?? null, close: row.close ?? null, cleanup: row.cleanup ?? { confirmed: false, status: 'UNKNOWN' } })), rule: 'Retain all scene paths and wrapped after-hooks; Root must inspect real cause/ownership before any further launch. No destroy/unref completion substitute.' }
      try {
        const fd = fs.openSync(path.join(proofRoot, 'root-launch-halt.json'), fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_EXCL | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK, 0o600)
        try {
          const st = fs.fstatSync(fd); if (!st.isFile() || st.nlink !== 1) throw harness('HARNESS_HALT_KIND', proofRoot)
          const bytes = Buffer.from(`${JSON.stringify(halt, null, 2)}\n`), until = performance.now() + 500
          let position = 0
          while (position < bytes.length) {
            if (performance.now() >= until) throw harness('HARNESS_HALT_DEADLINE', proofRoot)
            const n = fs.writeSync(fd, bytes, position, Math.min(65_536, bytes.length - position))
            if (!n) throw harness('HARNESS_HALT_SHORT_WRITE', proofRoot)
            position += n
          }
        } finally { fs.closeSync(fd) }
      } catch (error) { note(error) }
      console.error(`C08_R1_ROOT_LAUNCH_HALT ${JSON.stringify(halt)}`)
    }
  }
  if (primary) throw primary
  assert.deepEqual(secondary, [], `cleanup/evidence incomplete; see ${proofRoot}`)
  console.log(`C08_R1_CROSS_ROOT_RACE_PASS ${JSON.stringify({ results, reservations: reservationFiles(authority, f), proofRoot })}`)
})

it('R1-B2 同 bytes 重送仍核 exact parent：r0/null、r1/exact-parent 換 ID 才 NOOP；錯／null／舊 parent 拒絕且不改原件；r2 拒絕', t => {
  const f = genuineEpisode(t, 'wed')
  const authority = provisionAuthority(t, f)
  const out = stagingRoot(t)
  const run = stage(f, out)
  const { packet_id: id } = run.exportPacket()
  const r0raw = authorRaw3(f), r1raw = authorRaw3(f, { scriptSuffix: '\n修訂一次。' })
  const r0 = run.submit(id, r0raw)
  const snapshot = () => treeHash(authority)
  let before = snapshot()
  for (const parentDigest of ['0'.repeat(64), r0.raw3_digest]) {
    const denied = run.submit(id, r0raw, { parentDigest, requestId: 'r0-non-null-parent' })
    assert.equal(denied.status, 'REJECTED_WRONG_PARENT', JSON.stringify(denied))
  }
  assert.deepEqual(snapshot(), before, '拒絕不寫 journal／reservation／raw')
  assert.equal(run.submit(id, r0raw, { requestId: 'r0-new-id' }).status, 'NOOP_SAME_INTENT')
  const r1 = run.submit(id, r1raw, { parentDigest: r0.raw3_digest })
  assert.equal(r1.revision, 1)
  before = snapshot()
  const wrong = [null, '0'.repeat(64), r1.raw3_digest].map(parentDigest => run.submit(id, r1raw, { parentDigest, requestId: 'r1-wrong-parent' }))
  assert.deepEqual(wrong.map(x => x.status), ['REJECTED_WRONG_PARENT', 'REJECTED_STALE_PARENT', 'REJECTED_STALE_PARENT'])
  assert.deepEqual(snapshot(), before)
  assert.equal(run.submit(id, r1raw, { parentDigest: r0.raw3_digest, requestId: 'r1-new-id' }).status, 'NOOP_SAME_INTENT')
  assert.equal(run.submit(id, authorRaw3(f, { scriptSuffix: '\n第三次。' }), { parentDigest: r1.raw3_digest }).status, 'REJECTED_REVISION_CAP')
  assert.deepEqual(reservationFiles(authority, f), ['r0.json', 'r1.json'])
  console.log(`C08_R1_B2_PASS ${JSON.stringify({ wrong: wrong.map(x => x.status) })}`)
})

it('R1-B3 完成後 subject／reservation／raw／derived／receipt 任一漂移：retry、r1 前置、readback、plan 全 fail closed 且保全原 bytes；未改版仍 NOOP', t => {
  const mutations = [
    ['pi-envelope-script', 'revisions/r0/derived/envelope.json', v => { v.files['broadcast-script.md'] = 'FOREIGN MUTATION' }],
    ['pi-receipt-reservation-sha', 'revisions/r0/receipt.json', v => { v.reservation_sha256 = '0'.repeat(64) }],
    ['pi-subject-cap', 'subject.json', v => { v.cap.max_revision = 99 }],
    ['missing-derived', 'revisions/r0/derived/review.merged.md', null],
    ['merged-drift', 'revisions/r0/derived/review.merged.md', 'append'],
    ['receipt-parent', 'revisions/r0/receipt.json', v => { v.parent_digest = '0'.repeat(64) }],
    ['receipt-packet', 'revisions/r0/receipt.json', v => { v.packet_id = 'f'.repeat(64) }],
    ['receipt-subject', 'revisions/r0/receipt.json', v => { v.subject_key = 'normal-author:ep99:x:wed' }],
    ['receipt-cap', 'revisions/r0/receipt.json', v => { v.budget.remaining_revisions = 99 }],
    ['missing-receipt-after-complete', 'revisions/r0/receipt.json', null],
    ['receipt-rehashed-envelope', 'revisions/r0/derived/envelope.json', 'rehash'],
  ]
  const rows = []
  for (const [name, relative, change] of mutations) {
    // B1：每個 mutation 一份 fixture（一個 P、一個固定 A）。
    const f = genuineEpisode(t, 'wed')
    const r1raw = authorRaw3(f, { scriptSuffix: '\n修訂。' })
    const authority = provisionAuthority(t, f)
    const out = stagingRoot(t)
    const run = stage(f, out)
    const { packet_id: id } = run.exportPacket()
    const r0 = run.submit(id, authorRaw3(f))
    assert.equal(r0.status, 'CANDIDATE_STAGED_FOR_REVIEW')
    assert.equal(run.submit(id, authorRaw3(f), { requestId: `${name}-clean` }).status, 'NOOP_SAME_INTENT', '未改版 NOOP')
    const dir = lineageDir(authority, f)
    const file = path.join(dir, relative)
    if (change === null) fs.renameSync(file, path.join(authority, `${name}.moved`))
    else if (change === 'append') fs.appendFileSync(file, 'drift')
    else if (change === 'rehash') {
      // 外來者同時改 envelope 並重算 receipt hash：receipt 仍綁不到原 raw3，不能被當有效。
      const envelope = JSON.parse(fs.readFileSync(file)); envelope.files['broadcast-script.md'] = 'FOREIGN'
      const bytes = Buffer.from(`${JSON.stringify(envelope, null, 2)}\n`); fs.writeFileSync(file, bytes)
      const receiptFile = path.join(dir, 'revisions/r0/receipt.json')
      const receipt = JSON.parse(fs.readFileSync(receiptFile)); receipt.envelope_sha256 = sha(bytes)
      fs.writeFileSync(receiptFile, `${JSON.stringify(receipt, null, 2)}\n`)
    } else { const v = JSON.parse(fs.readFileSync(file)); change(v); fs.writeFileSync(file, JSON.stringify(v)) }
    const preserved = treeHash(authority)
    const retry = run.submit(id, authorRaw3(f), { requestId: `${name}-retry` })
    const r1 = run.submit(id, r1raw, { parentDigest: r0.raw3_digest, requestId: `${name}-r1` })
    let readback
    try { readback = lineageOf(f).status } catch (error) { readback = error.code }
    const plan = planCanonicalCutover({ podcastDir: f.root, episode: f.ep, airDate: f.entry.air_date, slotType: f.slot }).status
    rows.push({ name, retry: retry.status, r1: r1.status, readback, plan })
    for (const status of [retry.status, r1.status, readback, plan]) {
      assert.ok(!['NOOP_SAME_INTENT', 'CANDIDATE_STAGED_FOR_REVIEW', 'LINEAGE_READ', CANONICAL_BINDING_WAITING].includes(status), `${name}: ${status}`)
    }
    assert.equal(retry.budget_consumed, false); assert.equal(r1.budget_consumed, false)
    assert.deepEqual(treeHash(authority), preserved, `${name}: 原 bytes 保全、不重寫、不補 partial`)
    assert.deepEqual(reservationFiles(authority, f), ['r0.json'])
  }
  console.log(`C08_R1_B3_PASS ${JSON.stringify(rows)}`)
})

it('R1-B3 合法 partial（真 child SIGKILL 於 reservation 後）與完成後 foreign mutation 分開：精確續接一次、截斷 reservation 保全並阻擋', t => {
  const f = genuineEpisode(t, 'wed')
  const authority = provisionAuthority(t, f)
  const out = stagingRoot(t)
  const { packet_id: id } = stage(f, out).exportPacket()
  const scratch = stagingRoot(t, 'c08-r1-kill-')
  const driver = path.join(scratch, 'kill.mjs')
  fs.writeFileSync(driver, `import { stageWebNormalRaw3 } from ${JSON.stringify(path.join(import.meta.dirname, 'podcast-web-session.mjs'))}
const args = JSON.parse(process.argv[2])
stageWebNormalRaw3({ ...args, enabled: true, now: new Date(args.now), faults: at => { if (at === 'reserved') process.kill(process.pid, 'SIGKILL') } })
`)
  const argv = [driver, JSON.stringify({ podcastDir: f.root, outputRoot: out, packetId: id, raw3: authorRaw3(f), now: f.now.toISOString(), requestId: 'r1-kill' })]
  const killed = spawnSync(process.execPath, argv, { encoding: 'utf8' })
  assert.equal(killed.signal, 'SIGKILL', killed.stderr)
  assert.deepEqual(reservationFiles(authority, f), ['r0.json'])
  const otherRoot = stagingRoot(t)
  const run = stage(f, otherRoot)
  assert.equal(run.exportPacket().packet_id, id)
  assert.equal(run.submit(id, authorRaw3(f, { scriptSuffix: '\n不能重買。' })).status, 'RESERVATION_INCOMPLETE_RESUME_REQUIRED')
  const resumed = run.submit(id, authorRaw3(f), { requestId: 'r1-reconnect' })
  assert.equal(resumed.status, 'CANDIDATE_STAGED_FOR_REVIEW'); assert.equal(resumed.resumed, true); assert.equal(resumed.budget_consumed, false)
  assert.equal(run.submit(id, authorRaw3(f)).status, 'NOOP_SAME_INTENT')
  const reservation = path.join(lineageDir(authority, f), 'reservations/r0.json')
  fs.writeFileSync(reservation, '{')
  assert.equal(run.submit(id, authorRaw3(f)).status, 'LINEAGE_UNREADABLE_PRESERVED')
  assert.equal(fs.readFileSync(reservation, 'utf8'), '{')
  console.log(`C08_R1_KILL_PASS ${JSON.stringify({ status: killed.status, signal: killed.signal, stdout: killed.stdout, stderr: killed.stderr, resumed: resumed.status })}`)
})

// ---- R1-B4：真 selection producer → 真 research brief／checker → 真 writing prepare CLI（原 promote）→ 真 checker ----
//
// LOCAL SYNTHETIC 週五 EP58（2026-09-04）。上游 raw 由 makeFriFixture＋promoteFridayFixture 產（同 genuineEpisode），
// 但 Pi 指出原 fixture 缺 policy 原件且兩事件有 8 個 schema／date／status／source_register 錯誤；這裡另補：
//   - policy：唯讀複製 repo 的 data/strategy-evaluation/warning-confirmation-shadow-policy-v1.json（不改內容）。
//   - 選股驗證歷史 ep40–ep56（週五 2026-07-03…08-28）：結構照 selection-validation.test.mjs fixture，只改日期鏈；
//     ep58 verdicts.computed.json 的 parent 改為 ep56（Friday brief 與 producer 讀同一份）。
//   - registry 補 ep56 published Friday（EP58 起事件 checker 認最近 Friday），ep56 forward register 為上一週原件。
//   - 兩事件 staged：結構照 promote-friday-events.test.mjs 的合法 pair；canonical 不預先存在，由 writing prepare 升格。
// 產出不經 stubVerifier／checker 注入；CLI 以真 child process 執行並保留 argv／stdout／stderr／exit。
const REPO_PODCAST = path.resolve(TOOLS, '..')
const SELECTION_POLICY = 'data/strategy-evaluation/warning-confirmation-shadow-policy-v1.json'
const WRITING_PREPARE_TOOLS = ['check-cowork-staged.mjs', 'script-vs-delivery.py', 'promote-friday-events.mjs', 'build-cowork-brief.mjs']

function dayLabel(date) {
  return `${date}(${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date(`${date}T00:00:00Z`).getUTCDay()]})`
}
function plusDays(date, days) {
  const value = new Date(`${date}T00:00:00Z`); value.setUTCDate(value.getUTCDate() + days); return value.toISOString().slice(0, 10)
}

function writeSelectionHistory(root) {
  writeJson(path.join(root, SELECTION_POLICY), JSON.parse(fs.readFileSync(path.join(REPO_PODCAST, SELECTION_POLICY), 'utf8')))
  for (let i = 0; i < 9; i += 1) {
    const n = 40 + i * 2, end = plusDays('2026-07-03', i * 7), baseline = plusDays(end, -7), start = plusDays(end, -4)
    writeJson(path.join(root, `ep${n}/biaotai-scan.json`), {
      metadata: { episode: n, week_start: dayLabel(start), week_end: dayLabel(end), price_start: dayLabel(baseline), trading_days: [0, 1, 2, 3, 4].map(k => dayLabel(plusDays(start, k))), rule_version: 'fixture-rule-v1' },
      evidence: [
        { stock_id: '1234', name: '甲', market: '上市', price: { raw_return_pct: -1, adjusted_return_pct: -1, corporate_actions: [] }, metrics: { foreign_lots: -1, trust_lots: -2, excess_pct_points: -2 }, benchmark: { name: '加權價指數 FMTQIK' }, gates: { liquidity_at_least_50m: true, close_at_least_5: true, corporate_action_verified: true } },
        { stock_id: '5678', name: '乙', market: '上櫃', price: { raw_return_pct: 1, adjusted_return_pct: 1, corporate_actions: [] }, metrics: { foreign_lots: 1, trust_lots: -2, excess_pct_points: 2 }, benchmark: { name: '櫃買價指數 tradingIndex' }, gates: { liquidity_at_least_50m: true, close_at_least_5: true, corporate_action_verified: true } },
      ],
    })
    const calls = [{ call_id: `EP${n}-1234`, code: '1234', name: '甲', quadrant: 3, scored: true }, { call_id: `EP${n}-5678`, code: '5678', name: '乙', quadrant: 4, scored: true }]
    writeJson(path.join(root, `ep${n}/published-calls.json`), { episode: `EP${n}`, window: { start: plusDays(end, 3), end: plusDays(end, 7) }, published_at: null, calls })
    writeJson(path.join(root, `ep${n}/frozen-calls.json`), { episode: `ep${n}`, calls: calls.map(call => ({ call_id: call.call_id, contract_profile: call.quadrant === 3 ? 'q3@1' : 'q4@1' })) })
    writeJson(path.join(root, `ep${n}/forecast-contracts.json`), { episode: `EP${n}`, parent_population: 'published-calls.json',
      profile_snapshots: { 'q3@1': { threshold: { metric: 'excess_return_vs_taiex_total_return_pp' } }, 'q4@1': { threshold: { metric: 'absolute_return' } } },
      contracts: [{ call_id: `EP${n}-1234`, contract_profile: 'q3@1' }, { call_id: `EP${n}-5678`, contract_profile: 'q4@1' }] })
    writeJson(path.join(root, `ep${n + 2}/verdicts.computed.json`), {
      episode: `ep${n + 2}`, parent_population: `ep${n}/published-calls.json`, source_contracts: `ep${n}/forecast-contracts.json`, results: [
        { call_id: `EP${n}-1234`, code: '1234', quadrant: 3, issuance_profile: 'q3@1', baseline_verdict: '中', verdict: '中' },
        { call_id: `EP${n}-5678`, code: '5678', quadrant: 4, issuance_profile: 'q4@1', baseline_verdict: '失準', verdict: '平手' },
      ] })
    writeJson(path.join(root, `ep${n}/reveal-scan-contract.json`), { episode: `ep${n}`, meta: { resolved_end: end, observation_window: { start, end }, price_window: { start: baseline, end } } })
  }
  writeJson(path.join(root, 'ep58/reveal-scan-contract.json'), { episode: 'ep58',
    meta: { resolved_end: '2026-09-04', observation_window: { start: '2026-08-31', end: '2026-09-04' }, price_window: { start: '2026-08-28', end: '2026-09-04' } } })
}

function eventSources(asOf) {
  return [
    { kind: 'official', title: '官方結果', url: 'https://official.example/result', as_of: asOf },
    { kind: 'news', title: '第二源交叉核對', url: 'https://news.example/report', as_of: asOf },
  ]
}
const PRIOR_EVENT_STANCE = '這件事若超過市場預期，資金才會往下一層受惠者移動。'
function fridayEventPair(sourceSha, { updatedView = '這題先不改答案，下一個驗證點是受惠公司的營收表現能否續增。' } = {}) {
  return {
    review: { schema_version: 'friday-event-review/v3', episode: 'ep58', air_date: '2026-09-04', status: 'recording_ready',
      source_register: { path: 'ep56/event-forward-register.json', sha256: sourceSha },
      events: [{ event_id: 'next-week-test-event', source_event_id: 'next-week-test-event', outcome: '兌現', stance: '維持',
        linked_call_id: 'call-next-week-test', date: '2026-08-31', prior_view: PRIOR_EVENT_STANCE,
        observed_result: '事件公布後，官方結果已經超過原先設定的市場門檻。',
        taiwan_market_implication: '台股資金因此往下一層受惠者移動，主角排序已改變。',
        updated_view: updatedView, source: eventSources('2026-09-04'), checkpoint: '2026-09-04', broadcast: true }] },
    forward: { schema_version: 'friday-event-forward/v1', episode: 'ep58', air_date: '2026-09-04', status: 'recording_ready',
      events: [{ event_id: 'tsmc-august-sales-test', stance: '八月營收若低於七月，先降低先進製程向設備擴散的預期。', linked_call_id: null,
        date: '2026-09-10', source: eventSources('2026-09-04'), checkpoint: '2026-09-10', broadcast: true }] },
  }
}

function runCli(argv, cwd) {
  const child = spawnSync(process.execPath, argv, { cwd, encoding: 'utf8' })
  return { argv: [process.execPath, ...argv], status: child.status, signal: child.signal, stdout: child.stdout, stderr: child.stderr }
}

export function genuineFridayCli(t, { stopAt = 'writing' } = {}) {
  const fixture = promoteFridayFixture(makeFriFixture(t), 58)
  const root = fs.realpathSync(fixture.root)
  const ep = 'ep58'
  const registry = JSON.parse(fs.readFileSync(path.join(root, 'episode-registry.json'), 'utf8'))
  registry.episodes.ep56 = { episode: 56, air_date: '2026-08-28', weekday: 'fri', slot_type: 'fri', previous_published_episode: 'ep55', status: 'published', exception: null }
  writeJson(path.join(root, 'episode-registry.json'), registry)
  const entry = registry.episodes[ep]
  // 原 fixture 的 canonical 兩事件（僅 {episode}）不是研究產出；真流程 canonical 只由 writing prepare 升格。
  for (const name of FRIDAY_EVENT_FILES) fs.unlinkSync(path.join(root, ep, name))
  writeSelectionHistory(root)
  writeJson(path.join(root, 'ep56/event-forward-register.json'), { schema_version: 'friday-event-forward/v1', episode: 'ep56', air_date: '2026-08-28', status: 'recording_ready',
    events: [{ event_id: 'next-week-test-event', stance: PRIOR_EVENT_STANCE, linked_call_id: 'call-next-week-test', date: '2026-08-31', source: eventSources('2026-08-28'), checkpoint: '2026-08-31', broadcast: true }] })
  const f = { root, ep, number: 58, slot: 'fri', entry, now: new Date(`${entry.air_date}T17:00:00+08:00`), cli: {} }
  // 1. 真 selection producer CLI（research prepare 在 builder 前跑的同一步）。
  f.cli.selection = runCli([path.join(TOOLS, 'selection-validation.mjs'), '--episode', ep, '--write', '--podcast-dir', root], root)
  assert.equal(f.cli.selection.status, 0, `${f.cli.selection.stdout}${f.cli.selection.stderr}`)
  // 2. 真 research brief（預設 verifier）＋真 checker；凍結沿用主筆 job 同一段 freezeResearchSources。
  const research = buildCoworkBrief({ podcastDir: root, episodeArg: ep, phase: 'research' })
  writeCoworkBrief({ podcastDir: root, brief: research })
  const researchCheck = checkCoworkBrief({ podcastDir: root, episodeArg: ep, phase: 'research' })
  assert.equal(researchCheck.ok, true, researchCheck.errors.join('\n'))
  const frozen = freezeResearchSources({ root, episode: ep, entry, windowId: '16:30', attempt: 1,
    sourceFreezeFile: authorSafeFile(root, sourceFreezeRelative(ep)), safeFile: authorSafeFile, fingerprint: authorFingerprint, record: () => {} })
  assert.equal(frozen, true)
  if (stopAt === 'frozen') return f
  // 3. 主筆研究三件（本地合成）：research-pack＋合法兩事件 staged。
  fs.mkdirSync(path.join(root, ep, 'cowork/staged'), { recursive: true })
  fs.writeFileSync(path.join(root, ep, 'cowork/staged/research-pack.md'), researchStagedMarkdown(research))
  const pair = fridayEventPair(sha(fs.readFileSync(path.join(root, 'ep56/event-forward-register.json'))))
  writeJson(path.join(root, ep, 'cowork/staged', FRIDAY_EVENT_FILES[0]), pair.review)
  writeJson(path.join(root, ep, 'cowork/staged', FRIDAY_EVENT_FILES[1]), pair.forward)
  const stagedResearch = checkCoworkStaged({ podcastDir: root, episodeArg: ep, phase: 'research' })
  assert.equal(stagedResearch.ok, true, stagedResearch.errors?.join('\n'))
  if (stopAt === 'research') return f
  // 4. 真 writing prepare CLI：executor 執行 <podcast-dir>/tools/<step>，這裡把同名原始碼 symlink 進 fixture
  //    （不改 step、不換 runner）；plan 本身也讀回確認含 promote-friday-events。
  for (const tool of WRITING_PREPARE_TOOLS) fs.symlinkSync(path.join(TOOLS, tool), path.join(root, 'tools', tool))
  f.plan = buildCoworkHandoffPlan({ registry, episodeArg: ep, phase: 'writing', mode: 'prepare' })
  f.cli.writingPrepare = runCli([path.join(TOOLS, 'run-cowork-handoff.mjs'), '--episode', ep, '--phase', 'writing', '--mode', 'prepare', '--podcast-dir', root], root)
  assert.equal(f.cli.writingPrepare.status, 0, `${f.cli.writingPrepare.stdout}${f.cli.writingPrepare.stderr}`)
  // 5. 真 checker：writing brief 與 handoff 狀態。
  const writingCheck = checkCoworkBrief({ podcastDir: root, episodeArg: ep, phase: 'writing' })
  assert.equal(writingCheck.ok, true, writingCheck.errors.join('\n'))
  return f
}

it('R1-B4 真週五正例：selection producer→writing prepare CLI（promote）→真 checker 後才有 packet／r0；週三一件路徑不回歸、跨 slot packet 不互用', t => {
  const f = genuineFridayCli(t)
  assert.ok(f.plan.steps.some(step => step.tool === 'promote-friday-events.mjs'))
  assert.match(f.cli.writingPrepare.stdout, /FRIDAY_EVENTS_PROMOTE_PASS ep58 state=promoted/u)
  assert.match(f.cli.writingPrepare.stdout, /COWORK_HANDOFF_PREPARE_PASS ep58 phase=writing/u)
  for (const name of FRIDAY_EVENT_FILES) {
    assert.equal(promoteFridayEvents({ podcastDir: f.root, episodeArg: f.ep, write: false }).state, 'idempotent', name)
  }
  provisionAuthority(t, f)
  const out = stagingRoot(t)
  const before = treeHash(f.root)
  const run = stage(f, out)
  const packet = run.exportPacket()
  assert.equal(packet.status, 'PACKET_STAGED', JSON.stringify(packet))
  const manifest = JSON.parse(fs.readFileSync(packet.manifest_path, 'utf8'))
  assert.deepEqual(manifest.core.research_stage.map(item => path.basename(item.path)), ['research-pack.md', ...FRIDAY_EVENT_FILES])
  assert.equal(manifest.core.friday_events.promotion_state, 'idempotent')
  const writingBrief = JSON.parse(fs.readFileSync(path.join(f.root, 'ep58/cowork/brief.writing.json'), 'utf8'))
  for (const item of manifest.core.friday_events.canonical) {
    const bound = writingBrief.required_inputs.find(input => input.role === item.role)
    assert.deepEqual([bound.path, bound.sha256, bound.bytes], [item.path, item.sha256, item.bytes])
  }
  assert.ok(manifest.core.sources.some(item => item.role === 'selection_validation_report'))
  const result = run.submit(packet.packet_id, authorRaw3(f))
  assert.equal(result.status, 'CANDIDATE_STAGED_FOR_REVIEW', JSON.stringify(result))
  assert.equal(result.revision, 0)
  assert.deepEqual(treeHash(f.root), before)
  // 週三 packet 不能拿來交週五（同 ep58 目錄、不同來源版本）。
  const wed = genuineEpisode(t, 'wed')
  provisionAuthority(t, wed)
  const wedPacket = stage(wed, out).exportPacket()
  assert.equal(wedPacket.status, 'PACKET_STAGED')
  assert.equal(run.submit(wedPacket.packet_id, authorRaw3(f)).status, 'STALE_PACKET')
  console.log(`C08_R1_B4_FRI_GENUINE_PASS ${JSON.stringify({ packet_id: packet.packet_id, files: manifest.files.length, r0: result.raw3_digest,
    selection_cli: { argv: f.cli.selection.argv, status: f.cli.selection.status, stdout: f.cli.selection.stdout, stderr: f.cli.selection.stderr },
    writing_prepare_cli: { argv: f.cli.writingPrepare.argv, status: f.cli.writingPrepare.status, stdout: f.cli.writingPrepare.stdout, stderr: f.cli.writingPrepare.stderr } })}`)
})

it('R1-B4 週五負例在 packet／reservation 前拒絕：缺件、staged≠canonical、直接 build brief 綁無效 pair（schema／date／roster／source_register）、canonical 換版未重跑 prepare、未跑 prepare', t => {
  const rows = []
  const attempt = (name, f, expectStatuses = null) => {
    provisionAuthority(t, f)
    const out = stagingRoot(t)
    const run = stage(f, out)
    const exported = run.exportPacket()
    const submitted = run.submit('0'.repeat(64), authorRaw3(f))
    rows.push({ name, export: exported.status, submit: submitted.status, errors: (exported.errors ?? []).slice(0, 2) })
    for (const result of [exported, submitted]) {
      assert.notEqual(result.status, 'PACKET_STAGED', name); assert.notEqual(result.status, 'CANDIDATE_STAGED_FOR_REVIEW', name)
      assert.equal(result.writes, 0, `${name} ${JSON.stringify(result)}`)
    }
    if (expectStatuses) assert.ok(expectStatuses.includes(exported.status), `${name}: ${exported.status} ${JSON.stringify(exported.errors)}`)
    assert.deepEqual(fs.readdirSync(out), [], name); assert.deepEqual(fs.readdirSync(f.authority), ['authority.json'], name)
  }
  const stagedPath = (f, index) => path.join(f.root, f.ep, 'cowork/staged', FRIDAY_EVENT_FILES[index])
  const canonicalPath = (f, index) => path.join(f.root, f.ep, FRIDAY_EVENT_FILES[index])
  const sourceSha = f => sha(fs.readFileSync(path.join(f.root, 'ep56/event-forward-register.json')))
  // 未跑 writing prepare：canonical 尚未升格。
  attempt('no-writing-prepare', genuineFridayCli(t, { stopAt: 'research' }), ['WAITING_WRITING_PREPARE'])
  for (const index of [0, 1]) {
    const f = genuineFridayCli(t)
    fs.unlinkSync(stagedPath(f, index))
    attempt(`missing-staged-${FRIDAY_EVENT_FILES[index]}`, f)
  }
  // 兩件各自合法、但 staged 是另一版（未升格的修改）：原 promote 判 drift。
  for (const index of [0, 1]) {
    const f = genuineFridayCli(t)
    const other = fridayEventPair(sourceSha(f), { updatedView: '這題先不改答案，下一個驗證點改看受惠公司的毛利率能否回升。' })
    if (index === 1) other.forward.events[0].stance = '八月營收若低於七月，先降低先進製程向封測擴散的預期。'
    writeJson(stagedPath(f, index), index ? other.forward : other.review)
    attempt(`staged-differs-${FRIDAY_EVENT_FILES[index]}`, f, ['SOURCE_GAP_FRIDAY_EVENT_CONTRACT'])
  }
  // staged＝canonical 都換成無效 pair，再直接 build／write writing brief（繞過 CLI promote）：brief 綁定一致，
  // 但原 promote 合同不過；helper 必須在 packet 前擋下，不能因「有 writing brief」就算 prepare 已驗。
  const invalid = {
    schema: pair => { pair.review.schema_version = 'friday-event-review/v0' },
    date: pair => { pair.forward.air_date = '2026-09-11' },
    roster: pair => { pair.review.events[0].source_event_id = 'not-in-prior-register' },
    source_register: pair => { pair.review.source_register.sha256 = '0'.repeat(64) },
  }
  for (const [name, change] of Object.entries(invalid)) {
    const f = genuineFridayCli(t)
    const pair = fridayEventPair(sourceSha(f)); change(pair)
    for (const index of [0, 1]) for (const file of [stagedPath(f, index), canonicalPath(f, index)]) writeJson(file, index ? pair.forward : pair.review)
    let direct
    try { writeCoworkBrief({ podcastDir: f.root, brief: buildCoworkBrief({ podcastDir: f.root, episodeArg: f.ep, phase: 'writing' }) }); direct = 'WRITTEN' }
    catch (error) { direct = `BUILDER_BLOCKED ${error.message.slice(0, 120)}` }
    attempt(`direct-brief-invalid-${name}(${direct.split(' ')[0]})`, f, direct === 'WRITTEN' ? ['SOURCE_GAP_FRIDAY_EVENT_CONTRACT'] : null)
  }
  // canonical＋staged 一起換成另一份合法 pair，但 writing brief 仍綁舊 canonical bytes。
  const f = genuineFridayCli(t)
  const other = fridayEventPair(sourceSha(f), { updatedView: '這題先不改答案，下一個驗證點改看受惠公司的毛利率能否回升。' })
  for (const index of [0, 1]) for (const file of [stagedPath(f, index), canonicalPath(f, index)]) writeJson(file, index ? other.forward : other.review)
  attempt('canonical-rebound-without-prepare', f)
  console.log(`C08_R1_B4_NEGATIVES ${JSON.stringify(rows)}`)
})

// ---- 本人核准窄票 C08 B1／B3：固定選址＋受控 provision；immutable revision context＋唯一生成器 ----
//
// 全部走真 exported consumer（export／stage／readback／plan）與 controller provision；不注入 checker／runner。
// fixture 是 LOCAL SYNTHETIC 本地 repo layout，不是帳號／native／formal 環境。

const lineageArgsOf = f => ({ podcastDir: f.root, episode: f.ep, airDate: f.entry.air_date, slotType: f.slot })
const readbackStatus = f => { try { return lineageOf(f).status } catch (error) { return error.code } }
const planStatus = f => planCanonicalCutover(lineageArgsOf(f)).status
const ACCEPTING = ['NOOP_SAME_INTENT', 'CANDIDATE_STAGED_FOR_REVIEW', 'LINEAGE_READ', CANONICAL_BINDING_WAITING]
// 攻擊者自述的 v2 binding＋anchor：指向另一個 authority root，binding_id 與 anchor 自洽（測試內獨立計算）。
function forgeSelfDeclaredBinding(f, otherRoot) {
  const repo = path.dirname(f.root)
  const fields = { schema: 'podcast-web-normal-authority-binding/v2', podcast_root: f.root, repo_root: repo, repo_identity: 'qw2811569/jcv-podcast',
    authority_root: otherRoot, approved_by: 'self-declared', approved_at: '2026-10-01T00:00:00Z' }
  const bindingId = sha(Buffer.from(JSON.stringify(fields), 'utf8'))
  fs.writeFileSync(path.join(otherRoot, 'authority.json'), `${JSON.stringify({ schema: 'podcast-web-normal-authority/v2', binding_id: bindingId, podcast_root: f.root, authority_root: otherRoot }, null, 2)}\n`)
  fs.writeFileSync(path.join(f.root, 'web-normal-authority-binding.json'), `${JSON.stringify({ schema: fields.schema, binding_id: bindingId,
    podcast_root: f.root, repo_root: repo, repo_identity: fields.repo_identity, authority_root: otherRoot, approved_by: fields.approved_by,
    approved_at: fields.approved_at, scope: 'web normal staging budget authority; canonical consumer not enabled', canonical_consumer_enabled: false }, null, 2)}\n`)
}

it('B1 固定選址：A 只由 P 推出；非 R/podcast、無 .git、.git symlink、外層 repo、origin 不符都拒；override 不收', t => {
  const f = genuineEpisode(t, 'wed', { stopAt: 'raw' })
  const code = podcastDir => { try { resolveFixedAuthorityRoot({ podcastDir }); return 'OK' } catch (error) { return error.code } }
  assert.equal(code(f.root), 'AUTHORITY_REPO_INVALID', 'R 尚無 .git')
  const repo = path.dirname(f.root)
  // 外層才有 .git（R 自己沒有）：不得向上另找 repo。
  const outer = path.dirname(repo)
  git(outer, ['init', '-q']); git(outer, ['remote', 'add', 'origin', FIXTURE_ORIGIN])
  assert.equal(code(f.root), 'AUTHORITY_REPO_INVALID')
  fs.rmSync(path.join(outer, '.git'), { recursive: true, force: true })
  fs.symlinkSync(path.join(outer, 'nowhere'), path.join(repo, '.git'))
  assert.equal(code(f.root), 'AUTHORITY_REPO_INVALID', '.git symlink')
  fs.unlinkSync(path.join(repo, '.git'))
  repoLayout(f, { origin: 'https://github.com/someone-else/jcv-podcast.git' })
  assert.equal(code(f.root), 'AUTHORITY_REPO_IDENTITY_MISMATCH')
  git(repo, ['remote', 'set-url', 'origin', 'https://example.com/qw2811569/jcv-podcast.git'])
  assert.equal(code(f.root), 'AUTHORITY_REPO_IDENTITY_MISMATCH', '非 github.com host')
  for (const url of ['git@github.com:qw2811569/jcv-podcast.git', 'ssh://git@github.com/qw2811569/jcv-podcast', 'https://github.com/qw2811569/jcv-podcast/']) {
    git(repo, ['remote', 'set-url', 'origin', url])
    assert.equal(code(f.root), 'OK', url)
  }
  const location = resolveFixedAuthorityRoot({ podcastDir: f.root })
  assert.deepEqual(location, { podcast_root: f.root, repo_root: repo, repo_identity: 'qw2811569/jcv-podcast', authority_root: expectedAuthority(f.root) })
  // 同一 P 不論以何種字面路徑（含 symlink 別名進入）都算出同一 A；環境變數不參與。
  const alias = path.join(stagingRoot(t), 'alias-podcast')
  fs.symlinkSync(f.root, alias)
  assert.equal(resolveFixedAuthorityRoot({ podcastDir: alias }).authority_root, location.authority_root)
  const saved = process.env.GIT_DIR
  process.env.GIT_DIR = path.join(outer, 'spoof.git')
  try { assert.equal(resolveFixedAuthorityRoot({ podcastDir: f.root }).authority_root, location.authority_root) }
  finally { if (saved === undefined) delete process.env.GIT_DIR; else process.env.GIT_DIR = saved }
  // 非直接 R/podcast：P 名稱不是 podcast。
  const wrong = path.join(repo, 'notpodcast'); fs.mkdirSync(wrong)
  assert.equal(code(wrong), 'AUTHORITY_LAYOUT_INVALID')
  // provision 不接受任何可選 A／state base。
  for (const key of ['authorityRoot', 'stateBase', 'stagingRoot', 'repoRoot']) {
    const refused = provisionWebNormalAuthority({ podcastDir: f.root, approvedBy: 'x', approvedAt: '2026-09-01T00:00:00Z', [key]: stagingRoot(t) })
    assert.equal(refused.status, 'PROVISION_OPTION_REFUSED', key); assert.equal(refused.writes, 0)
  }
  assert.equal(fs.existsSync(location.authority_root), false)
  console.log(`C08_B1_LAYOUT_PASS ${JSON.stringify(location)}`)
})

it('B1 provision：一次發佈、同設定只重讀、衝突／partial／非空未知 A／既有他處 binding 都具名拒絕且不建空 A', t => {
  const rows = []
  // 正常 provision 與同設定重讀。
  const f = genuineEpisode(t, 'wed')
  const authority = provisionAuthority(t, f)
  const snapshot = () => ({ a: treeHash(authority), binding: sha(fs.readFileSync(path.join(f.root, 'web-normal-authority-binding.json'))) })
  const before = snapshot()
  const again = provisionWebNormalAuthority({ podcastDir: f.root, approvedBy: 'local-synthetic-fixture-owner', approvedAt: '2026-09-01T00:00:00Z' })
  assert.equal(again.status, 'AUTHORITY_ALREADY_PROVISIONED'); assert.equal(again.writes, 0); assert.equal(again.root, authority)
  const conflict = provisionWebNormalAuthority({ podcastDir: f.root, approvedBy: 'someone-else', approvedAt: '2026-09-02T00:00:00Z' })
  assert.equal(conflict.status, 'AUTHORITY_PROVISION_CONFLICT'); assert.equal(conflict.writes, 0)
  assert.deepEqual(snapshot(), before)
  rows.push({ name: 'idempotent', status: again.status }, { name: 'conflict', status: conflict.status })
  // binding 被移走後重新 provision 不能重置：A 已有 anchor → partial，不覆寫、不刪。
  const bindingFile = path.join(f.root, 'web-normal-authority-binding.json')
  const bindingBytes = fs.readFileSync(bindingFile)
  fs.renameSync(bindingFile, path.join(path.dirname(f.root), 'binding.moved'))
  for (const status of [stage(f, stagingRoot(t)).exportPacket().status, readbackStatus(f), planStatus(f)]) assert.equal(status, 'AUTHORITY_PARTIAL_INITIALIZATION')
  const reprovision = provisionWebNormalAuthority({ podcastDir: f.root, approvedBy: 'fresh', approvedAt: '2026-09-03T00:00:00Z' })
  assert.equal(reprovision.status, 'AUTHORITY_PARTIAL_INITIALIZATION'); assert.equal(fs.existsSync(bindingFile), false)
  assert.deepEqual(treeHash(authority), before.a)
  fs.writeFileSync(bindingFile, bindingBytes)
  rows.push({ name: 'binding-removed-reprovision', status: reprovision.status })
  // partial：anchor 發佈後中斷（faults），consumer 與重跑 provision 都 fail closed。
  const p = genuineEpisode(t, 'wed')
  repoLayout(p)
  assert.throws(() => provisionWebNormalAuthority({ podcastDir: p.root, approvedBy: 'x', approvedAt: '2026-09-01T00:00:00Z',
    faults: at => { if (at === 'anchor') throw Error('CRASH_AFTER_ANCHOR') } }), /CRASH_AFTER_ANCHOR/u)
  const partialA = expectedAuthority(p.root)
  const partialTree = treeHash(partialA)
  for (const status of [stage(p, stagingRoot(t)).exportPacket().status, stage(p, stagingRoot(t)).submit('0'.repeat(64), authorRaw3(p)).status, readbackStatus(p), planStatus(p)]) {
    assert.equal(status, 'AUTHORITY_PARTIAL_INITIALIZATION')
  }
  assert.equal(provisionWebNormalAuthority({ podcastDir: p.root, approvedBy: 'x', approvedAt: '2026-09-01T00:00:00Z' }).status, 'AUTHORITY_PARTIAL_INITIALIZATION')
  assert.deepEqual(treeHash(partialA), partialTree); assert.equal(fs.existsSync(path.join(p.root, 'web-normal-authority-binding.json')), false)
  rows.push({ name: 'partial-after-anchor', status: 'AUTHORITY_PARTIAL_INITIALIZATION' })
  // 非空未知 A。
  const u = genuineEpisode(t, 'wed', { stopAt: 'raw' })
  repoLayout(u)
  fs.mkdirSync(expectedAuthority(u.root), { recursive: true }); fs.writeFileSync(path.join(expectedAuthority(u.root), 'unknown.txt'), 'old')
  const unknown = provisionWebNormalAuthority({ podcastDir: u.root, approvedBy: 'x', approvedAt: '2026-09-01T00:00:00Z' })
  assert.equal(unknown.status, 'AUTHORITY_ROOT_NOT_EMPTY_UNKNOWN'); assert.deepEqual(fs.readdirSync(expectedAuthority(u.root)), ['unknown.txt'])
  rows.push({ name: 'unknown-nonempty', status: unknown.status })
  // 既有 binding 指向已用／未知的另一 authority（v1 或 v2 自述）：MIGRATION_REQUIRED，不建空 A、不跟隨。
  for (const legacy of [true, false]) {
    const m = genuineEpisode(t, 'wed')
    repoLayout(m)
    const old = stagingRoot(t, 'c08-old-authority-')
    if (legacy) {
      fs.writeFileSync(path.join(m.root, 'web-normal-authority-binding.json'), `${JSON.stringify({ schema: 'podcast-web-normal-authority-binding/v1', binding_id: '0'.repeat(64),
        podcast_root: m.root, authority_root: old, approved_by: 'legacy', approved_at: '2026-09-01T00:00:00Z', scope: 'legacy v1 shape', canonical_consumer_enabled: false }, null, 2)}\n`)
      fs.writeFileSync(path.join(old, 'authority.json'), '{"schema":"podcast-web-normal-authority/v1"}\n')
    } else forgeSelfDeclaredBinding(m, old)
    const oldTree = treeHash(old)
    const migration = provisionWebNormalAuthority({ podcastDir: m.root, approvedBy: 'x', approvedAt: '2026-09-01T00:00:00Z' })
    assert.equal(migration.status, 'AUTHORITY_MIGRATION_REQUIRED'); assert.equal(migration.writes, 0)
    for (const status of [stage(m, stagingRoot(t)).exportPacket().status, readbackStatus(m), planStatus(m)]) assert.equal(status, 'AUTHORITY_MIGRATION_REQUIRED')
    assert.equal(fs.existsSync(expectedAuthority(m.root)), false, '不建空 A'); assert.equal(fs.existsSync(path.join(path.dirname(path.dirname(m.root)), '.jcv-podcast-state')), false)
    assert.deepEqual(treeHash(old), oldTree, '舊 authority 原件不動')
    rows.push({ name: legacy ? 'existing-v1-binding' : 'existing-other-v2-binding', status: migration.status })
  }
  console.log(`C08_B1_PROVISION_PASS ${JSON.stringify(rows)}`)
})

it('B1 provision 兩個真 process 競跑：恰一個 PROVISIONED，另一個具名不寫，結果可被 consumer 綁定', async t => {
  const f = genuineEpisode(t, 'wed')
  repoLayout(f)
  const scratch = stagingRoot(t, 'c08-provision-race-')
  const driver = path.join(scratch, 'provision.mjs')
  fs.writeFileSync(driver, `import fs from 'node:fs'
import { provisionWebNormalAuthority } from ${JSON.stringify(path.join(import.meta.dirname, 'podcast-web-session.mjs'))}
const args = JSON.parse(process.argv[2])
fs.writeFileSync(args.ready, '')
while (!fs.existsSync(args.go)) {}
const result = provisionWebNormalAuthority({ podcastDir: args.podcastDir, approvedBy: args.approvedBy, approvedAt: '2026-09-01T00:00:00Z' })
process.stdout.write(JSON.stringify({ status: result.status, writes: result.writes }))
`)
  const go = path.join(scratch, 'go')
  const children = ['owner-a', 'owner-b'].map((approvedBy, index) => {
    const ready = path.join(scratch, `ready-${index}`)
    const child = spawn(process.execPath, [driver, JSON.stringify({ podcastDir: f.root, approvedBy, ready, go })], { stdio: ['ignore', 'pipe', 'pipe'] })
    let stdout = '', stderr = ''
    child.stdout.on('data', chunk => { stdout += chunk }); child.stderr.on('data', chunk => { stderr += chunk })
    return { ready, done: new Promise(resolve => child.on('close', code => resolve({ code, stdout, stderr }))) }
  })
  const deadline = Date.now() + 120_000
  while (!children.every(child => fs.existsSync(child.ready))) { assert.ok(Date.now() < deadline); await new Promise(resolve => setTimeout(resolve, 20)) }
  fs.writeFileSync(go, '')
  const results = await Promise.all(children.map(child => child.done))
  for (const result of results) assert.equal(result.code, 0, result.stderr)
  const statuses = results.map(result => JSON.parse(result.stdout))
  assert.equal(statuses.filter(item => item.status === 'AUTHORITY_PROVISIONED').length, 1, JSON.stringify(statuses))
  const loser = statuses.find(item => item.status !== 'AUTHORITY_PROVISIONED')
  assert.ok(['AUTHORITY_PROVISION_RACE_LOST', 'AUTHORITY_PARTIAL_INITIALIZATION', 'AUTHORITY_PROVISION_CONFLICT'].includes(loser.status), JSON.stringify(loser))
  // 輸家不覆寫：最終 binding 與 anchor 互綁、consumer 可用；A 只有 anchor。
  assert.deepEqual(fs.readdirSync(expectedAuthority(f.root)), ['authority.json'])
  f.authority = expectedAuthority(f.root)
  const out = stagingRoot(t)
  const packet = stage(f, out).exportPacket()
  assert.equal(packet.status, 'PACKET_STAGED', JSON.stringify(packet))
  assert.equal(stage(f, out).submit(packet.packet_id, authorRaw3(f)).revision, 0)
  console.log(`C08_B1_PROVISION_RACE_PASS ${JSON.stringify(statuses)}`)
})

it('B1 同點攻擊：同 P 用盡 r0／r1 後換自述 binding＋anchor＋authority，stage／readback／plan 全拒且無新 reservation；另一合法 subject 正常 r0', t => {
  const f = genuineEpisode(t, 'wed')
  const authority = provisionAuthority(t, f)
  const a = stagingRoot(t), b = stagingRoot(t)
  const runA = stage(f, a)
  const { packet_id: id } = runA.exportPacket()
  const r0 = runA.submit(id, authorRaw3(f), { requestId: 'b1-r0' })
  const r1 = runA.submit(id, authorRaw3(f, { scriptSuffix: '\n唯一 r1。' }), { parentDigest: r0.raw3_digest, requestId: 'b1-r1' })
  assert.deepEqual([r0.revision, r1.revision], [0, 1])
  const bindingFile = path.join(f.root, 'web-normal-authority-binding.json')
  const goodBinding = fs.readFileSync(bindingFile)
  const usedTree = treeHash(authority)
  const rows = []
  // 原攻擊：binding＋anchor 一起換到另一個 root（自洽），想拿到新 r0。
  const other = stagingRoot(t, 'c08-swapped-authority-')
  forgeSelfDeclaredBinding(f, other)
  const swapped = {
    export: stage(f, b).exportPacket().status,
    stage_new_r0: stage(f, b).submit(id, authorRaw3(f, { scriptSuffix: '\n換 authority 後新 r0。' }), { requestId: 'b1-swap' }).status,
    readback: readbackStatus(f), plan: planStatus(f),
  }
  rows.push({ name: 'swap-binding-anchor-authority', ...swapped })
  for (const status of Object.values(swapped)) assert.equal(status, 'AUTHORITY_MIGRATION_REQUIRED', JSON.stringify(swapped))
  assert.deepEqual(fs.readdirSync(other), ['authority.json'], '另一 root 沒有 reservation')
  // 變體：binding 改指固定 A 但換 binding_id（重新自述 approved_*）＋改寫 anchor：A 內既有 lineage 綁舊 binding_id → fail closed。
  const fields = { schema: 'podcast-web-normal-authority-binding/v2', podcast_root: f.root, repo_root: path.dirname(f.root), repo_identity: 'qw2811569/jcv-podcast',
    authority_root: authority, approved_by: 'self-declared', approved_at: '2026-10-01T00:00:00Z' }
  const forgedId = sha(Buffer.from(JSON.stringify(fields), 'utf8'))
  const anchorFile = path.join(authority, 'authority.json')
  const goodAnchor = fs.readFileSync(anchorFile)
  fs.writeFileSync(bindingFile, `${JSON.stringify({ schema: fields.schema, binding_id: forgedId, podcast_root: f.root, repo_root: fields.repo_root, repo_identity: fields.repo_identity,
    authority_root: authority, approved_by: fields.approved_by, approved_at: fields.approved_at, scope: 'web normal staging budget authority; canonical consumer not enabled', canonical_consumer_enabled: false }, null, 2)}\n`)
  fs.writeFileSync(anchorFile, `${JSON.stringify({ schema: 'podcast-web-normal-authority/v2', binding_id: forgedId, podcast_root: f.root, authority_root: authority }, null, 2)}\n`)
  const rebound = {
    stage_new_r0: stage(f, b).submit(id, authorRaw3(f, { scriptSuffix: '\n換 binding_id 後新 r0。' })).status,
    readback: readbackStatus(f), plan: planStatus(f),
  }
  rows.push({ name: 'same-A-new-binding-id', ...rebound })
  for (const status of Object.values(rebound)) assert.ok(!ACCEPTING.includes(status) && status !== 'WAITING_CANDIDATE_LINEAGE', JSON.stringify(rebound))
  fs.writeFileSync(anchorFile, goodAnchor); fs.writeFileSync(bindingFile, goodBinding)
  assert.deepEqual(treeHash(authority), usedTree, '已用 authority 原件不動')
  assert.deepEqual(reservationFiles(authority, f), ['r0.json', 'r1.json'])
  // 還原後：同一 cap 仍在，換 output／ID／packet 不重置。
  assert.equal(stage(f, b).exportPacket().packet_id, id)
  assert.equal(stage(f, b).submit(id, authorRaw3(f, { scriptSuffix: '\n還原後第三版。' }), { parentDigest: r1.raw3_digest }).status, 'REJECTED_REVISION_CAP')
  assert.deepEqual(planCanonicalCutover(lineageArgsOf(f)).shared_cap, { max_revision: 1, reserved_through: 1, remaining_revisions: 0 })
  // 另一合法 provision 的 subject（另一 P）：自己的固定 A，正常 r0。
  const g = genuineEpisode(t, 'wed')
  const otherAuthority = provisionAuthority(t, g)
  assert.notEqual(otherAuthority, authority)
  const gRun = stage(g, stagingRoot(t))
  const g0 = gRun.submit(gRun.exportPacket().packet_id, authorRaw3(g))
  assert.equal(g0.status, 'CANDIDATE_STAGED_FOR_REVIEW', JSON.stringify(g0)); assert.equal(g0.revision, 0); assert.equal(g0.authority_root, otherAuthority)
  console.log(`C08_B1_SWAP_PASS ${JSON.stringify({ rows, other_subject_r0: g0.status })}`)
})

// 完成後 derived／context 攻擊：每例一份 fixture；r0（及需要時 r1）完成後施加，四出口全拒、原 bytes 保全。
const B3_ATTACKS = {
  // d22 同型：merged 散文被改後重算 receipt.merged_review_sha256。
  'd22-merged-prose-receipt-rehash': ({ dir, rehash }) => {
    const file = path.join(dir, 'revisions/r0/derived/review.merged.md')
    const text = fs.readFileSync(file, 'utf8').replace('採用理由：本地 fixture。', '採用理由：外來改寫的散文。')
    fs.writeFileSync(file, text); rehash('merged_review_sha256', file)
  },
  // d24 同型：envelope.self_review 四問答案被改後重算 receipt.envelope_sha256；raw3 不動。
  'd24-envelope-self-review-receipt-rehash': ({ dir, rehash }) => {
    const file = path.join(dir, 'revisions/r0/derived/envelope.json')
    const envelope = JSON.parse(fs.readFileSync(file, 'utf8')); envelope.self_review.answers.promise.answer = '外來改寫的答案'
    fs.writeFileSync(file, `${JSON.stringify(envelope, null, 2)}\n`); rehash('envelope_sha256', file)
  },
  'envelope-review-append-receipt-rehash': ({ dir, rehash }) => {
    const file = path.join(dir, 'revisions/r0/derived/envelope.json')
    const envelope = JSON.parse(fs.readFileSync(file, 'utf8')); envelope.review_append = `${envelope.review_append}\n外來補一句。`
    fs.writeFileSync(file, `${JSON.stringify(envelope, null, 2)}\n`); rehash('envelope_sha256', file)
  },
  'envelope-prior-adopted-receipt-rehash': ({ dir, rehash }) => {
    const file = path.join(dir, 'revisions/r0/derived/envelope.json')
    const envelope = JSON.parse(fs.readFileSync(file, 'utf8')); envelope.prior_adopted['broadcast-script.md'] = 'a'.repeat(64)
    fs.writeFileSync(file, `${JSON.stringify(envelope, null, 2)}\n`); rehash('envelope_sha256', file)
  },
  'merged-observed-at-receipt-rehash': ({ dir, rehash, reservation }) => {
    const file = path.join(dir, 'revisions/r0/derived/review.merged.md')
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(reservation.observed_at, '2026-09-09T00:00:00.000Z')); rehash('merged_review_sha256', file)
  },
  'context-prior-adopted-in-place': ({ dir, reservation }) => {
    const file = path.join(dir, 'contexts', `${reservation.context_digest}.json`)
    const context = JSON.parse(fs.readFileSync(file, 'utf8')); context.prior_adopted['broadcast-script.md'] = 'b'.repeat(64)
    fs.chmodSync(file, 0o600); fs.writeFileSync(file, `${JSON.stringify(context, null, 2)}\n`)
  },
  'context-missing': ({ dir, reservation }) => {
    fs.renameSync(path.join(dir, 'contexts', `${reservation.context_digest}.json`), path.join(dir, '..', 'context.moved'))
  },
  'context-research-blob': ({ dir, context }) => {
    const file = path.join(dir, 'blobs', context.research.sha256); fs.chmodSync(file, 0o600); fs.appendFileSync(file, '外來研究')
  },
  // 重 hash 整條：改 context 的 merge base 指到另一份 blob、重新命名、改 reservation.context_digest、重算 receipt。
  'context-merge-base-rehashed-chain': ({ dir, context, rewriteChain }) => {
    const fake = Buffer.from('# 外來 review 基底\n', 'utf8')
    fs.writeFileSync(path.join(dir, 'blobs', sha(fake)), fake)
    rewriteChain({ ...context, merge_base: { path: context.merge_base.path, sha256: sha(fake), bytes: fake.length } })
  },
  // packet core 被改（少一份 source）後整條重 hash：core 不再自證 packet_id。
  'context-core-packet-rehashed-chain': ({ context, rewriteChain }) => {
    rewriteChain({ ...context, core: { ...context.core, sources: context.core.sources.slice(1) } })
  },
  'context-writing-brief-rehashed-chain': ({ context, rewriteChain }) => {
    rewriteChain({ ...context, writing_brief: { ...context.writing_brief, sha256: 'd'.repeat(64) } })
  },
  'context-research-receipt-rehashed-chain': ({ context, rewriteChain }) => {
    rewriteChain({ ...context, research: { ...context.research, bytes: context.research.bytes + 1 } })
  },
  'raw3-script-mutated': ({ dir }) => {
    const file = path.join(dir, 'revisions/r0/raw/broadcast-script.md'); fs.chmodSync(file, 0o600); fs.appendFileSync(file, '外來')
  },
  'reservation-context-digest-swapped': ({ dir, reservation }) => {
    const file = path.join(dir, 'reservations/r0.json'); fs.chmodSync(file, 0o600)
    fs.writeFileSync(file, `${JSON.stringify({ ...reservation, context_digest: 'e'.repeat(64) }, null, 2)}\n`)
  },
}

function applyB3Attack(f, name) {
  const dir = lineageDir(f.authority, f)
  const reservation = JSON.parse(fs.readFileSync(path.join(dir, 'reservations/r0.json'), 'utf8'))
  const context = JSON.parse(fs.readFileSync(path.join(dir, 'contexts', `${reservation.context_digest}.json`), 'utf8'))
  const receiptFile = path.join(dir, 'revisions/r0/receipt.json')
  const rewriteReceipt = change => {
    const receipt = JSON.parse(fs.readFileSync(receiptFile, 'utf8')); change(receipt)
    fs.chmodSync(receiptFile, 0o600); fs.writeFileSync(receiptFile, `${JSON.stringify(receipt, null, 2)}\n`)
  }
  const rehash = (key, file) => rewriteReceipt(receipt => { receipt[key] = sha(fs.readFileSync(file)) })
  const rewriteChain = forged => {
    const bytes = Buffer.from(`${JSON.stringify(forged, null, 2)}\n`, 'utf8')
    fs.writeFileSync(path.join(dir, 'contexts', `${sha(bytes)}.json`), bytes)
    const reservationFile = path.join(dir, 'reservations/r0.json')
    const nextReservation = Buffer.from(`${JSON.stringify({ ...reservation, context_digest: sha(bytes) }, null, 2)}\n`, 'utf8')
    fs.chmodSync(reservationFile, 0o600); fs.writeFileSync(reservationFile, nextReservation)
    rewriteReceipt(receipt => { receipt.context_digest = sha(bytes); receipt.reservation_sha256 = sha(nextReservation) })
  }
  for (const sub of ['derived', 'raw']) for (const file of fs.readdirSync(path.join(dir, 'revisions/r0', sub))) fs.chmodSync(path.join(dir, 'revisions/r0', sub, file), 0o600)
  B3_ATTACKS[name]({ dir, reservation, context, rehash, rewriteChain })
}

it('B3 同點攻擊矩陣：d22／d24 同型 foreign 變更＋receipt 重 hash 與 context／raw3／source／merge-base／priorAdopted／packet tamper，retry／r1／readback／plan 四出口全拒且保全', t => {
  const rows = []
  for (const name of Object.keys(B3_ATTACKS)) {
    const f = genuineEpisode(t, 'wed')
    const authority = provisionAuthority(t, f)
    const run = stage(f, stagingRoot(t))
    const { packet_id: id } = run.exportPacket()
    const r0 = run.submit(id, authorRaw3(f), { requestId: `${name}-r0` })
    assert.equal(r0.status, 'CANDIDATE_STAGED_FOR_REVIEW', JSON.stringify(r0))
    // 攻擊前：同版 pristine 讀回與 NOOP 都通過（不是全面禁用）。
    assert.equal(readbackStatus(f), 'LINEAGE_READ'); assert.equal(planStatus(f), CANONICAL_BINDING_WAITING)
    assert.equal(run.submit(id, authorRaw3(f), { requestId: `${name}-clean` }).status, 'NOOP_SAME_INTENT')
    applyB3Attack(f, name)
    const preserved = treeHash(authority)
    const exits = {
      retry: run.submit(id, authorRaw3(f), { requestId: `${name}-retry` }),
      r1: run.submit(id, authorRaw3(f, { scriptSuffix: '\n攻擊後 r1。' }), { parentDigest: r0.raw3_digest, requestId: `${name}-r1` }),
    }
    const row = { name, retry: exits.retry.status, r1: exits.r1.status, readback: readbackStatus(f), plan: planStatus(f) }
    rows.push(row)
    for (const status of [row.retry, row.r1, row.readback, row.plan]) assert.ok(!ACCEPTING.includes(status), `${name}: ${JSON.stringify(row)}`)
    assert.equal(exits.retry.budget_consumed, false); assert.equal(exits.r1.budget_consumed, false)
    assert.deepEqual(treeHash(authority), preserved, `${name}: foreign bytes／舊額度不動`)
    assert.deepEqual(reservationFiles(authority, f), ['r0.json'])
  }
  console.log(`C08_B3_ATTACK_MATRIX ${JSON.stringify(rows)}`)
})

it('B3 新版 pristine r0／r1：跨 process、跨 output、重建 current source 後按歷史 context 讀回；derived 由 context 精確重建', t => {
  const f = genuineEpisode(t, 'wed')
  const authority = provisionAuthority(t, f)
  const outs = [stagingRoot(t), stagingRoot(t)]
  const packetId = stage(f, outs[0]).exportPacket().packet_id
  assert.equal(stage(f, outs[1]).exportPacket().packet_id, packetId)
  const scratch = stagingRoot(t, 'c08-b3-proc-')
  const driver = path.join(scratch, 'stage.mjs')
  fs.writeFileSync(driver, `import { stageWebNormalRaw3 } from ${JSON.stringify(path.join(import.meta.dirname, 'podcast-web-session.mjs'))}
const args = JSON.parse(process.argv[2])
const result = stageWebNormalRaw3({ ...args, enabled: true, now: new Date(args.now) })
process.stdout.write(JSON.stringify({ status: result.status, revision: result.revision ?? null, raw3_digest: result.raw3_digest ?? null, context_digest: result.context_digest ?? null }))
`)
  const child = args => {
    const result = spawnSync(process.execPath, [driver, JSON.stringify(args)], { encoding: 'utf8' })
    assert.equal(result.status, 0, result.stderr)
    return JSON.parse(result.stdout)
  }
  const r0raw = authorRaw3(f), r1raw = authorRaw3(f, { scriptSuffix: '\n新版 r1：補一句量能脈絡。' })
  const r0 = child({ podcastDir: f.root, outputRoot: outs[0], packetId, raw3: r0raw, now: f.now.toISOString(), requestId: 'b3-proc-r0' })
  assert.equal(r0.status, 'CANDIDATE_STAGED_FOR_REVIEW', JSON.stringify(r0))
  const r1 = child({ podcastDir: f.root, outputRoot: outs[1], packetId, raw3: r1raw, parentDigest: r0.raw3_digest, now: new Date(f.now.getTime() + 600_000).toISOString(), requestId: 'b3-proc-r1' })
  assert.equal(r1.status, 'CANDIDATE_STAGED_FOR_REVIEW', JSON.stringify(r1)); assert.equal(r1.revision, 1)
  // 跨 output 同 bytes exact-parent 重送仍 NOOP（B2）。
  assert.equal(child({ podcastDir: f.root, outputRoot: outs[0], packetId, raw3: r1raw, parentDigest: r0.raw3_digest, now: f.now.toISOString(), requestId: 'b3-proc-r1-again' }).status, 'NOOP_SAME_INTENT')
  assert.equal(child({ podcastDir: f.root, outputRoot: outs[1], packetId, raw3: r0raw, now: f.now.toISOString(), requestId: 'b3-proc-r0-again' }).status, 'NOOP_SAME_INTENT')
  const dir = lineageDir(authority, f)
  const historicalResearch = fs.readFileSync(path.join(f.root, 'ep58/cowork/staged/research-pack.md'))
  // 重建 current source：research／review.md／staged 稿都換掉，歷史 context 仍可驗、讀回仍是 LINEAGE_READ。
  fs.writeFileSync(path.join(f.root, 'ep58/cowork/staged/research-pack.md'), `${historicalResearch}\n重建後的新研究。\n`)
  fs.writeFileSync(path.join(f.root, 'ep58/cowork/review.md'), '# 重建後 review\n')
  fs.writeFileSync(path.join(f.root, 'ep58/cowork/staged/broadcast-script.md'), '重建後 staged 稿\n')
  const lineage = lineageOf(f)
  assert.equal(lineage.status, 'LINEAGE_READ')
  assert.deepEqual(lineage.reservations.map(item => item.revision), [0, 1])
  assert.deepEqual(lineage.receipts.map(item => item.context_digest), lineage.reservations.map(item => item.context_digest))
  assert.equal(planStatus(f), CANONICAL_BINDING_WAITING)
  for (const reservation of lineage.reservations) {
    const context = JSON.parse(fs.readFileSync(path.join(dir, 'contexts', `${reservation.context_digest}.json`), 'utf8'))
    assert.equal(context.schema, 'podcast-web-normal-revision-context/v2')
    assert.equal(context.packet_id, packetId); assert.equal(context.research.sha256, sha(historicalResearch))
    assert.ok(fs.readFileSync(path.join(dir, 'blobs', context.research.sha256)).equals(historicalResearch), '歷史 research exact bytes')
    assert.deepEqual(context.merge_base, { path: 'ep58/cowork/review.md', absent: true }, '當時 merge base 明確 absence')
    assert.deepEqual(context.prior_adopted, { 'broadcast-script.md': null, 'title-and-description.md': null })
    const envelope = JSON.parse(fs.readFileSync(path.join(dir, `revisions/r${reservation.revision}/derived/envelope.json`), 'utf8'))
    assert.deepEqual(envelope.prior_adopted, context.prior_adopted); assert.equal(envelope.brief_sha256, context.writing_brief.sha256)
    assert.equal(envelope.request_id, reservation.reserving_request_id)
    const merged = fs.readFileSync(path.join(dir, `revisions/r${reservation.revision}/derived/review.merged.md`), 'utf8')
    assert.ok(merged.includes(reservation.observed_at), '合併時間是 reservation 自己的 observed_at')
    const validated = validateCoworkSelfReview({ reviewText: merged, episode: 'ep58', now: new Date(f.now.getTime() + 3_600_000), sources: {
      research: historicalResearch.toString('utf8'), script: (reservation.revision ? r1raw : r0raw)['broadcast-script.md'], title: r0raw['title-and-description.md'] } })
    assert.equal(validated.ok, true, validated.errors.join('\n'))
  }
  // 現行來源已重建：舊 packet 不能再用於新 revision，cap 仍是同一個。
  assert.notEqual(stage(f, outs[0]).exportPacket().packet_id, packetId)
  assert.deepEqual(reservationFiles(authority, f), ['r0.json', 'r1.json'])
  console.log(`C08_B3_PRISTINE_PASS ${JSON.stringify({ r0, r1, contexts: lineage.reservations.map(item => item.context_digest) })}`)
})

it('B3 勝者續接：同 bytes 輸家以勝者 reservation 的時間／request／context 生成；SIGKILL-after-reservation 精確續接不另買', t => {
  const f = genuineEpisode(t, 'wed')
  const authority = provisionAuthority(t, f)
  const run = stage(f, stagingRoot(t))
  const { packet_id: id } = run.exportPacket()
  const raw = authorRaw3(f)
  const winnerNow = new Date(f.now.getTime() - 3_600_000)
  const reviewFile = path.join(f.root, 'ep58/cowork/review.md')
  let inner
  // 輸家（outer）已擷取自己的 context；hook 內 review.md 換版，勝者（inner）以新 context reserve 後 crash。
  const outer = run.submit(id, raw, { requestId: 'b3-loser', faults: at => {
    if (at !== 'before-reserve' || inner) return
    fs.writeFileSync(reviewFile, '# EP58 研究與寫稿協作紀錄\n\n勝者當時的 review 基底。\n')
    try { run.submit(id, raw, { requestId: 'b3-winner', now: winnerNow, faults: point => { if (point === 'reserved') throw Error('WINNER_CRASH') } }) }
    catch (error) { inner = error.message }
  } })
  assert.match(inner, /WINNER_CRASH/u)
  assert.equal(outer.status, 'CANDIDATE_STAGED_FOR_REVIEW', JSON.stringify(outer)); assert.equal(outer.resumed, true); assert.equal(outer.budget_consumed, false)
  const dir = lineageDir(authority, f)
  const reservation = JSON.parse(fs.readFileSync(path.join(dir, 'reservations/r0.json'), 'utf8'))
  assert.equal(reservation.reserving_request_id, 'b3-winner'); assert.equal(reservation.observed_at, winnerNow.toISOString())
  const envelope = JSON.parse(fs.readFileSync(path.join(dir, 'revisions/r0/derived/envelope.json'), 'utf8'))
  assert.equal(envelope.request_id, 'b3-winner', '不沿用輸家 request')
  const merged = fs.readFileSync(path.join(dir, 'revisions/r0/derived/review.merged.md'), 'utf8')
  assert.ok(merged.includes(winnerNow.toISOString()), '不沿用輸家 observed_at')
  assert.ok(merged.includes('勝者當時的 review 基底。'), '用勝者 context 的 merge base，不是輸家擷取的版本')
  assert.equal(outer.context_digest, reservation.context_digest)
  assert.equal(fs.readdirSync(path.join(dir, 'contexts')).length, 2, '輸家 orphan context 保留、不被引用')
  assert.equal(readbackStatus(f), 'LINEAGE_READ')
  // 勝者完成後再送同 bytes：第二 NOOP 仍經同一驗證器。
  assert.equal(run.submit(id, raw, { requestId: 'b3-after' }).status, 'NOOP_SAME_INTENT')

  // SIGKILL-after-reservation：child 被殺於 reservation 後，另一 output 以不同 now 續接，仍用 child 的時間／context。
  const g = genuineEpisode(t, 'wed')
  const gAuthority = provisionAuthority(t, g)
  const out = stagingRoot(t)
  const { packet_id: gid } = stage(g, out).exportPacket()
  const resumeOut = stagingRoot(t)
  assert.equal(stage(g, resumeOut).exportPacket().packet_id, gid, '續接 output 先保留同一歷史 packet')
  const scratch = stagingRoot(t, 'c08-b3-kill-')
  const driver = path.join(scratch, 'kill.mjs')
  fs.writeFileSync(driver, `import { stageWebNormalRaw3 } from ${JSON.stringify(path.join(import.meta.dirname, 'podcast-web-session.mjs'))}
const args = JSON.parse(process.argv[2])
stageWebNormalRaw3({ ...args, enabled: true, now: new Date(args.now), faults: at => { if (at === 'reserved') process.kill(process.pid, 'SIGKILL') } })
`)
  const killedNow = new Date(g.now.getTime() - 1_800_000).toISOString()
  const killed = spawnSync(process.execPath, [driver, JSON.stringify({ podcastDir: g.root, outputRoot: out, packetId: gid, raw3: authorRaw3(g), now: killedNow, requestId: 'b3-killed' })], { encoding: 'utf8' })
  assert.equal(killed.signal, 'SIGKILL', killed.stderr)
  const gDir = lineageDir(gAuthority, g)
  const before = fs.readFileSync(path.join(gDir, 'reservations/r0.json'))
  const historicalContext = JSON.parse(fs.readFileSync(path.join(gDir, 'contexts', `${JSON.parse(before).context_digest}.json`), 'utf8'))
  const historicalBrief = fs.readFileSync(path.join(gDir, 'blobs', historicalContext.writing_brief.sha256))
  fs.appendFileSync(path.join(g.root, 'ep58/cowork/staged/research-pack.md'), '\n晚到合法研究，不得污染歷史 revision。\n')
  const rebuiltBrief = buildCoworkBrief({ podcastDir: g.root, episodeArg: g.ep, phase: 'writing' })
  writeCoworkBrief({ podcastDir: g.root, brief: rebuiltBrief })
  assert.equal(checkCoworkBrief({ podcastDir: g.root, episodeArg: g.ep, phase: 'writing' }).ok, true)
  fs.writeFileSync(path.join(g.root, 'ep58/cowork/review.md'), '# 晚到 review，不是 winner merge base\n')
  const resumer = stage(g, resumeOut)
  const newPacket = resumer.exportPacket()
  assert.notEqual(newPacket.packet_id, gid)
  assert.equal(resumer.submit(newPacket.packet_id, authorRaw3(g), { requestId: 'b3-current-packet-before-resume' }).status, 'REJECTED_PACKET_MISMATCH')
  assert.equal(resumer.submit(gid, authorRaw3(g, { scriptSuffix: '\n不能重買。' })).status, 'RESERVATION_INCOMPLETE_RESUME_REQUIRED')
  const resumed = resumer.submit(gid, authorRaw3(g), { requestId: 'b3-resumer' })
  assert.equal(resumed.status, 'CANDIDATE_STAGED_FOR_REVIEW'); assert.equal(resumed.resumed, true); assert.equal(resumed.budget_consumed, false)
  assert.equal(resumer.submit(newPacket.packet_id, authorRaw3(g), { requestId: 'b3-current-packet' }).status, 'STALE_PACKET')
  assert.ok(fs.readFileSync(path.join(gDir, 'reservations/r0.json')).equals(before))
  assert.ok(fs.readFileSync(path.join(gDir, 'blobs', historicalContext.writing_brief.sha256)).equals(historicalBrief))
  const gEnvelope = JSON.parse(fs.readFileSync(path.join(gDir, 'revisions/r0/derived/envelope.json'), 'utf8'))
  assert.equal(gEnvelope.request_id, 'b3-killed')
  assert.ok(fs.readFileSync(path.join(gDir, 'revisions/r0/derived/review.merged.md'), 'utf8').includes(killedNow))
  assert.deepEqual(reservationFiles(gAuthority, g), ['r0.json'])
  assert.equal(readbackStatus(g), 'LINEAGE_READ')
  console.log(`C08_B3_WINNER_RESUME_PASS ${JSON.stringify({ outer: outer.status, inner, killed: killed.signal, resumed: resumed.status, request: gEnvelope.request_id })}`)
})

it('B3 legacy v1：無可認證 context 的 v1 reservation 回 LEGACY_REVISION_CONTEXT_UNAVAILABLE，保留原 cap／bytes，不再 reserve／NOOP／LINEAGE_READ', t => {
  const f = genuineEpisode(t, 'wed')
  const authority = provisionAuthority(t, f)
  const run = stage(f, stagingRoot(t))
  const { packet_id: id } = run.exportPacket()
  // LOCAL SYNTHETIC v1 形狀原件（R1 前 schema，無 context_digest）；只證明「不認證、不遷移」，不宣稱可驗。
  const subject = normalSubject({ episode: f.ep, airDate: f.entry.air_date, slotType: f.slot })
  const dir = lineageDir(authority, f)
  fs.mkdirSync(path.join(dir, 'reservations'), { recursive: true })
  const raw = authorRaw3(f)
  const meta = RAW3_FILES.map(name => ({ name, sha256: sha(Buffer.from(raw[name], 'utf8')), bytes: Buffer.byteLength(raw[name]) }))
  const legacy = { schema: 'podcast-web-normal-staging/v1', subject_id: subject.id, subject_key: subject.key, authority_binding_id: '0'.repeat(64), revision: 0,
    parent_digest: null, raw3_digest: sha(Buffer.from(JSON.stringify(meta.map(item => [item.name, item.sha256, item.bytes])), 'utf8')), raw3: meta,
    packet_id: id, observed_at: f.now.toISOString(), reserving_request_id: 'legacy-v1' }
  fs.writeFileSync(path.join(dir, 'reservations/r0.json'), `${JSON.stringify(legacy, null, 2)}\n`)
  const before = treeHash(authority)
  const statuses = {
    same_bytes: run.submit(id, raw).status,
    new_r1: run.submit(id, authorRaw3(f, { scriptSuffix: '\nr1' }), { parentDigest: legacy.raw3_digest }).status,
    readback: readbackStatus(f),
  }
  const plan = planCanonicalCutover(lineageArgsOf(f))
  for (const status of [...Object.values(statuses), plan.status]) assert.equal(status, 'LEGACY_REVISION_CONTEXT_UNAVAILABLE', JSON.stringify(statuses))
  assert.deepEqual(plan.shared_cap, { max_revision: 1, reserved_through: 0, remaining_revisions: 1 }, '原 cap 照列，不重設')
  assert.deepEqual(lineageOf(f).reservations.map(item => item.reserving_request_id), ['legacy-v1'])
  assert.deepEqual(treeHash(authority), before, '不改寫、不遷移、不追加 journal')
  console.log(`C08_B3_LEGACY_PASS ${JSON.stringify({ ...statuses, plan: plan.status, shared_cap: plan.shared_cap })}`)
})
