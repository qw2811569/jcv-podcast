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
//   - 週五 selection validation 與既有 brief 測試相同使用 stubVerifier；週五兩事件檔的語意驗證屬
//     原 promote／inbox 路徑，本檔只 readback bytes 與 brief 綁定（具名限制，不冒充已驗）。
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
import { FRIDAY_EVENT_FILES } from '../promote-friday-events.mjs'
import { freezeResearchSources, sourceFreezeRelative } from './podcast-source-freeze.mjs'
import {
  CANONICAL_BINDING_WAITING, NATIVE_DEPENDENCIES, RAW3_FILES, WEB_NORMAL_ENABLED_BY_DEFAULT, WebSessionError,
  classifyNativeEvidence, exportWebNormalPacket, inspectWebNormalSource, normalSubject, planCanonicalCutover,
  readNormalLineage, resolveStagingRoot, stageWebNormalRaw3,
} from './podcast-web-session.mjs'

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

function stage(f, out, extra = {}) {
  const common = { enabled: true, podcastDir: f.root, outputRoot: out, now: f.now, briefChecker: f.briefChecker, stagedChecker: f.stagedChecker }
  return {
    exportPacket: (more = {}) => exportWebNormalPacket({ ...common, ...extra, ...more }),
    submit: (packetId, raw3, more = {}) => stageWebNormalRaw3({ ...common, ...extra, packetId, raw3, ...more }),
  }
}

const reservationFiles = (out, f) => {
  const dir = path.join(out, f.ep, 'normal-lineage', normalSubject({ episode: f.ep, airDate: f.entry.air_date, slotType: f.slot }).id, 'reservations')
  return fs.existsSync(dir) ? fs.readdirSync(dir).sort() : []
}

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
  const revDir = path.join(out, 'ep58/normal-lineage', first.subject_id, 'revisions/r0')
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
  const lineage = readNormalLineage({ stagingRoot: out, episode: 'ep58', airDate: f.entry.air_date, slotType: 'wed' })
  assert.deepEqual(lineage.reservations.map(item => item.revision), [0, 1])
  assert.deepEqual(lineage.receipts.map(item => item.revision), [0, 1])
  assert.deepEqual(lineage.journal.map(item => item.event), ['RESERVED', 'CANDIDATE_STAGED', 'NOOP_SAME_INTENT', 'RESERVED', 'CANDIDATE_STAGED', 'NOOP_SAME_INTENT', 'NOOP_SAME_INTENT'])
  assert.deepEqual(reservationFiles(out, f), ['r0.json', 'r1.json'])
  assert.deepEqual(treeHash(f.root), before, 'podcast root 前後逐檔 hash 不變')
  console.log(`C08_WED_GENUINE_PASS ${JSON.stringify({ packet_id: packet.packet_id, files: manifest.files.length, r0: first.raw3_digest, r1: second.raw3_digest, subject: first.subject_id })}`)
})

it('週五 EP58：研究階段三件（research-pack＋兩事件 JSON）入 packet，真 checker 後產 r0 候選', t => {
  const f = genuineEpisode(t, 'fri')
  const out = stagingRoot(t)
  const before = treeHash(f.root)
  const run = stage(f, out)
  const packet = run.exportPacket()
  assert.equal(packet.status, 'PACKET_STAGED', JSON.stringify(packet))
  const manifest = JSON.parse(fs.readFileSync(packet.manifest_path, 'utf8'))
  assert.deepEqual(manifest.core.research_stage.map(item => path.basename(item.path)), ['research-pack.md', ...FRIDAY_EVENT_FILES])
  const roles = new Set(manifest.core.sources.map(item => item.role))
  for (const role of ['staged_research_pack', 'event_review_verdicts', 'event_forward_register']) assert.ok(roles.has(role), role)
  const result = run.submit(packet.packet_id, authorRaw3(f))
  assert.equal(result.status, 'CANDIDATE_STAGED_FOR_REVIEW', JSON.stringify(result))
  assert.deepEqual(treeHash(f.root), before)
  console.log(`C08_FRI_GENUINE_PASS ${JSON.stringify({ packet_id: packet.packet_id, files: manifest.files.length, r0: result.raw3_digest })}`)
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
  const fri = genuineEpisode(t, 'fri')
  fs.unlinkSync(path.join(fri.root, 'ep58/cowork/staged', FRIDAY_EVENT_FILES[1]))
  const friMissing = stage(fri, out).exportPacket()
  assert.equal(friMissing.status, 'WAITING_RESEARCH'); assert.match(friMissing.errors.join(' '), /event-forward-register/u)
  assert.deepEqual(fs.readdirSync(out), [])
})

it('來源 fail closed：method snapshot／brief／required input 竄改、packet 副本竄改、舊 packet 均不消耗額度', t => {
  const f = genuineEpisode(t, 'wed')
  const out = stagingRoot(t)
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
  assert.deepEqual(reservationFiles(out, f), [])
  assert.equal(run.submit(packet.packet_id, authorRaw3(f)).status, 'CANDIDATE_STAGED_FOR_REVIEW', '還原後同一 packet 才可用')
})

it('raw3／自審 fail closed：缺件、BOM、fence 非唯一、缺主筆欄、SHA 不符、anchor 編造、blocking finding、未來時間、缺散文', t => {
  const f = genuineEpisode(t, 'wed')
  const out = stagingRoot(t)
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
  assert.deepEqual(reservationFiles(out, f), [], '無效輸入不能鑄額度')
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
  const f = genuineEpisode(t, 'wed')
  for (const point of ['reserved', 'raw:title-and-description.md', 'derived', 'receipt']) {
    const out = stagingRoot(t, `c08-crash-${point.replace(/\W/gu, '')}-`)
    const runner = stage(f, out)
    const { packet_id: id } = runner.exportPacket()
    const r0 = authorRaw3(f)
    assert.throws(() => runner.submit(id, r0, { faults: at => { if (at === point) throw Error(`CRASH_${point}`) } }), new RegExp(`CRASH_${point}`, 'u'))
    assert.deepEqual(reservationFiles(out, f), ['r0.json'], `${point} 後保留 reservation`)
    const other = runner.submit(id, authorRaw3(f, { scriptSuffix: '\n換內容。' }))
    if (point === 'receipt') assert.equal(other.status, 'REJECTED_WRONG_PARENT')
    else assert.equal(other.status, 'RESERVATION_INCOMPLETE_RESUME_REQUIRED')
    const resumed = runner.submit(id, r0, { requestId: '20260909T100000Z-resume01' })
    if (point === 'receipt') assert.equal(resumed.status, 'NOOP_SAME_INTENT')
    else { assert.equal(resumed.status, 'CANDIDATE_STAGED_FOR_REVIEW'); assert.equal(resumed.resumed, true); assert.equal(resumed.budget_consumed, false) }
    assert.equal(resumed.revision, 0)
    assert.deepEqual(reservationFiles(out, f), ['r0.json'])
  }
  // 外來改動：已存 raw 被改、reservation 被改，都保留現場並拒絕。
  const out = stagingRoot(t)
  const runner = stage(f, out)
  const { packet_id: id } = runner.exportPacket()
  const r0 = authorRaw3(f)
  const staged = runner.submit(id, r0)
  const rawFile = path.join(out, 'ep58/normal-lineage', staged.subject_id, 'revisions/r0/raw/broadcast-script.md')
  fs.chmodSync(rawFile, 0o600); fs.appendFileSync(rawFile, 'foreign')
  const mutated = fs.readFileSync(rawFile)
  assert.equal(runner.submit(id, r0).status, 'RAW3_READBACK_MISMATCH')
  assert.ok(fs.readFileSync(rawFile).equals(mutated), '外來改動原樣保留')
  const reservationFile = path.join(out, 'ep58/normal-lineage', staged.subject_id, 'reservations/r0.json')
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
  const run = stage(f, out)
  const { packet_id: id } = run.exportPacket()
  const a = authorRaw3(f, { scriptSuffix: '\nA 版。' })
  const b = authorRaw3(f, { scriptSuffix: '\nB 版。' })
  let inner
  const outer = run.submit(id, a, { faults: at => { if (at === 'before-reserve' && !inner) inner = run.submit(id, b) } })
  assert.equal(inner.status, 'CANDIDATE_STAGED_FOR_REVIEW')
  assert.equal(outer.status, 'RACE_LOST_PRESERVED'); assert.equal(outer.budget_consumed, false)
  assert.deepEqual(reservationFiles(out, f), ['r0.json'])

  const out2 = stagingRoot(t)
  const run2 = stage(f, out2)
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
    const child = spawn(process.execPath, [driver, JSON.stringify({ podcastDir: f.root, outputRoot: out2, packetId: id2, raw3, now: f.now.toISOString(), ready, go })], { stdio: ['ignore', 'pipe', 'pipe'] })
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
  assert.deepEqual(reservationFiles(out2, f), ['r0.json'])
  console.log(`C08_RACE_PASS ${JSON.stringify(statuses)}`)
})

it('既有保護不因 staging 繞過：錄完（無音檔）、錄音綁定、inbox／author 交易（含 dangling）、guard BUSY、跨日', t => {
  const f = genuineEpisode(t, 'wed')
  const out = stagingRoot(t)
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
    now: new Date('2026-09-10T17:00:00+08:00'), briefChecker: f.briefChecker, stagedChecker: f.stagedChecker }).status, 'SKIPPED')
  assert.deepEqual(treeHash(f.root), before)
  assert.deepEqual(reservationFiles(out, f), [])
})

it('身分與分流：actor／replay 拒收，非 EP65 comparison 回 GAP，EP65 不由 staging 初始化或採用', t => {
  const f = genuineEpisode(t, 'wed')
  const out = stagingRoot(t)
  const run = stage(f, out)
  const { packet_id: id } = run.exportPacket()
  assert.equal(run.submit(id, authorRaw3(f), { actor: 'code' }).status, 'ACTOR_OVERRIDE_REFUSED')
  assert.equal(run.submit(id, authorRaw3(f), { actor: 'cowork' }).status, 'ACTOR_OVERRIDE_REFUSED')
  assert.equal(run.submit(id, authorRaw3(f), { replay: true }).status, 'REPLAY_REFUSED')
  assert.equal(run.submit(id, authorRaw3(f), { mode: 'comparison' }).status, 'GAP_COMPARISON_UNSUPPORTED')
  assert.equal(run.exportPacket({ mode: 'comparison' }).status, 'GAP_COMPARISON_UNSUPPORTED')
  assert.deepEqual(reservationFiles(out, f), [])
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

it('切換規劃：同 lineage 共同 0→1 上限、缺 binding 具名 WAITING；複製 raw 另起 counter 即拒絕', t => {
  const f = genuineEpisode(t, 'wed')
  const out = stagingRoot(t)
  const run = stage(f, out)
  const { packet_id: id } = run.exportPacket()
  const r0 = run.submit(id, authorRaw3(f))
  const lineageArgs = { episode: 'ep58', airDate: f.entry.air_date, slotType: 'wed' }
  const plan = planCanonicalCutover({ stagingRoots: [out], ...lineageArgs })
  assert.equal(plan.status, CANONICAL_BINDING_WAITING)
  assert.equal(plan.canonical_consumer_enabled, false)
  assert.deepEqual(plan.shared_cap, { max_revision: 1, reserved_through: 0, remaining_revisions: 1 })
  assert.equal(plan.reservation_digests[0].raw3_digest, r0.raw3_digest)
  assert.equal(Object.values(plan.claims).some(Boolean), false)
  // 另一 staging root 拿同一份 raw 重送 = 第二個 counter；規劃必須拒絕而不是加總或擇一。
  const copy = stagingRoot(t)
  const second = stage(f, copy)
  second.submit(second.exportPacket().packet_id, authorRaw3(f))
  const rejected = planCanonicalCutover({ stagingRoots: [out, copy], ...lineageArgs })
  assert.equal(rejected.status, 'REJECTED_SECOND_COUNTER')
  assert.equal(planCanonicalCutover({ stagingRoots: [stagingRoot(t)], ...lineageArgs }).status, 'WAITING_CANDIDATE_LINEAGE')
})

it('跨集／跨 slot 的 packet 不能互用；subject 只由 episode＋date＋slot 決定', t => {
  const wed = genuineEpisode(t, 'wed')
  const fri = genuineEpisode(t, 'fri')
  const out = stagingRoot(t)
  const wedPacket = stage(wed, out).exportPacket()
  const friResult = stage(fri, out).submit(wedPacket.packet_id, authorRaw3(fri))
  assert.equal(friResult.status, 'STALE_PACKET')
  const a = normalSubject({ episode: 'ep58', airDate: wed.entry.air_date, slotType: 'wed' })
  const b = normalSubject({ episode: 'ep58', airDate: fri.entry.air_date, slotType: 'fri' })
  assert.notEqual(a.id, b.id)
  assert.equal(a.key, `normal-author:ep58:${wed.entry.air_date}:wed`)
})

it('D1–D3 native 依賴只回 WAITING：Artifact、GitHub sync、CLI fixture、actor code、replay 都不升格', () => {
  const result = classifyNativeEvidence(['artifact_demo', 'github_sync', 'cli_fixture', 'actor_code', 'replay', { kind: 'session_url' }])
  assert.equal(result.D1, 'WAITING_PRIVATE_DRIVE_IDENTITY')
  assert.equal(result.D2, 'WAITING_WEB_SOURCE_READ')
  assert.equal(result.D3, 'WAITING_RAW3_TRANSPORT')
  assert.equal(result.canonical_success, false)
  assert.equal(result.evidence.every(item => item.accepted === false), true)
})
