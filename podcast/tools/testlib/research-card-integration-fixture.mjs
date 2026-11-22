import { confirmedDualMarketClosure } from '../lib/market-closure.mjs'
import { canonicalSha256 } from '../preflight-new-call.mjs'
import { POLICY_PATH, dateLabel, writeSelectionValidationReport } from '../selection-validation.mjs'
// Synthetic integration inputs; construction adapted from the existing brief fixture.
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import test from 'node:test'

import { seasonWeeks, writeSeason } from './industry-season-fixture.mjs'
import {
  buildCoworkBrief,
  writeCoworkBrief,
  resolveIndustryInputs,
  resolvePriorActualTranscript,
  researchVoiceRoleLeaks,
  researchBriefBinds,
  VALUATION_V1_STATIONS_FILE,
} from '../build-cowork-brief.mjs'
import { checkCoworkBrief } from '../check-cowork-brief.mjs'
import { checkEditorialIntake } from '../check-editorial-intake.mjs'
import { resolveMaterialCandidates } from '../prepare-cowork-materials.mjs'
import { checkCoworkStaged } from '../check-cowork-staged.mjs'
import { inspectCoworkHandoff } from '../run-cowork-handoff.mjs'
import { freezeBoundMethods } from '../lib/bound-method-snapshots.mjs'
import { authorContext } from '../lib/podcast-author-context.mjs'
import { selectTranscript } from '../lib/transcript-authority.mjs'

const TOOL = path.join(path.resolve(import.meta.dirname, '..'), 'build-cowork-brief.mjs')
const STAGED_CHECKER = path.join(path.resolve(import.meta.dirname, '..'), 'check-cowork-staged.mjs')
const TRACKING_SYNC = path.join(path.resolve(import.meta.dirname, '..'), 'sync-tracking-universe.mjs')
const EPISODE_TYPES = path.join(path.resolve(import.meta.dirname, '..'), 'episode-types.json')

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
universe_version: 2026-08-24.002
last_updated: 2026-09-30T15:00:00+08:00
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

function writeEditorialIntakePostclose(root, episodeArg = 'ep60') {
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
export function researchFridayFixture(t) {
  const root = makePodcastRoot(t, 'cowork-brief-fri-')
  const core = {as_of:'2026-10-02',sources:[],records:[],gaps:['合成fixture；無正式研究']}
  writeJson(path.join(root,'ep60/cowork/shared-research.json'),{schema_version:'shared-research/v1',...core,source_sha:crypto.createHash('sha256').update(JSON.stringify(core)).digest('hex')})
  writeTrackingSnapshot(root)
  baseDocs(root)
  writePostCloseWitness(root, '2026-10-02')
  writeJson(path.join(root, 'episode-registry.json'), {
    schema_version: 1,
    active_episode: 'ep60',
    episodes: {
      ep59: {
        episode: 59,
        air_date: '2026-09-30',
        weekday: 'wed',
        slot_type: 'wed',
        previous_published_episode: 'ep58',
        status: 'published',
        exception: null,
      },
      ep60: {
        episode: 60,
        air_date: '2026-10-02',
        weekday: 'fri',
        slot_type: 'fri',
        previous_published_episode: 'ep59',
        status: 'in_production',
        exception: null,
      },
    },
  })
  writeText(path.join(root, 'ep59/EP59.txt'), 'actual Wednesday transcript')
  writeEditorialIntakePreclose(root, {
    episodeArg: 'ep60',
    episode: 60,
    airDate: '2026-10-02',
    airDateLabel: '2026-10-02(Fri)',
    slotType: 'fri',
    marketAsOf: '2026-10-01(Thu)',
    completedSessions: [
      '2026-09-28(Mon)', '2026-09-29(Tue)', '2026-09-30(Wed)', '2026-10-01(Thu)',
    ],
  })
  writeEditorialIntakePostclose(root)
  writeJson(path.join(root, 'ep60/market-pack.json'), { episode: 60, as_of: '2026-10-02' })
  writeJson(path.join(root, 'ep60/biaotai-scan.json'), { episode: 'EP60', evidence: [] })
  writeJson(path.join(root, 'ep60/reveal-scan-contract.json'), { episode: 'ep60' })
  writeJson(path.join(root, 'ep60/reveal-daily.json'), { episode: 'ep60' })
  writeJson(path.join(root, 'ep60/verdicts.computed.json'), {
    episode: 'ep60',
    parent_population: 'ep58/published-calls.json',
    source_contracts: 'ep58/forecast-contracts.json',
    results: [{ call_id: 'EP58-3374', issuance_profile: 'q2', profile: 'q2' }],
  })
  writeJson(path.join(root, 'ep58/frozen-calls.json'), {
    episode: 'ep58', calls: [{ call_id: 'EP58-3374', contract_profile: 'q2' }],
  })
  writeJson(path.join(root, 'ep58/published-calls.json'), {
    episode: 'ep58', calls: [{ call_id: 'EP58-3374', code: '3374', scored: true }],
  })
  writeJson(path.join(root, 'ep58/forecast-contracts.json'), {
    episode: 'EP58', parent_population: 'published-calls.json',
    contracts: [{ call_id: 'EP58-3374', contract_profile: 'q2' }],
    profile_snapshots: { q2: { direction: 'two_stage_no_chase' } },
  })
  writeJson(path.join(root, 'ep60/event-review-verdicts.json'), { episode: 'ep60' })
  writeJson(path.join(root, 'ep60/event-forward-register.json'), { episode: 'ep60' })
  writeText(path.join(root, 'ep60/holdings-source.md'), 'Friday holdings')
  writeText(path.join(root, 'data/cowork-daily/2026-10-02.md'), '<!-- as_of: 2026-10-02 -->\n# 台股盤後分析 2026-10-02（五）\n\nFriday daily close analysis')
  writeNewsFixture(root,'ep60','2026-10-02')
  seedSelection(root)
  seedMainline(root)
  return {
    root,
    episodeArg: 'ep60',
    daily: 'data/cowork-daily/2026-10-02.md',
  }
}

function seedSelection(root) {
 const ROOT=path.resolve(import.meta.dirname,'../..')
 const write=(root,rel,v)=>writeJson(path.join(root,rel),v)
 const read=(root,rel)=>JSON.parse(fs.readFileSync(path.join(root,rel),'utf8'))
  write(root, POLICY_PATH, read(ROOT, POLICY_PATH))
  const fridays = Array.from({length:10},(_,i)=>{const d=new Date('2026-07-24T00:00:00Z');d.setUTCDate(d.getUTCDate()+7*i);return d.toISOString().slice(0,10)})
  const plus = (d, days) => { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + days); return x.toISOString().slice(0, 10) }
  for (const [i, end] of fridays.entries()) {
    const n = 40 + i * 2, start = plus(end, -4); let baseline=plus(end,-7); while(confirmedDualMarketClosure(baseline))baseline=plus(baseline,-1); const sessions=[0,1,2,3,4].map(k=>plus(start,k)).filter(d=>!confirmedDualMarketClosure(d)); const observations=[0,1,2,3,4].map(k=>({date:plus(start,k),status:confirmedDualMarketClosure(plus(start,k))?'CLOSED':'COMPLETE',twse_source_sha256:'a'.repeat(64),tpex_source_sha256:'b'.repeat(64)}));const payload={contract_version:'dual-market-session-calendar-v1',selection_slot_date:end,market_as_of_date:sessions.at(-1),observations};const market_calendar={...payload,snapshot_sha256:canonicalSha256(payload)}
    const scan = {
      metadata: { episode: n, week_start: dateLabel(start), week_end: dateLabel(end), price_start: dateLabel(baseline), trading_days:sessions.map(dateLabel), rule_version: 'fixture-rule-v1' },
      market_calendar,
      evidence: [
        { stock_id: '1234', name: '甲', market: '上市', price: { raw_return_pct: -1, adjusted_return_pct: -1, corporate_actions: [] }, metrics: { foreign_lots: -1, trust_lots: -2, excess_pct_points: -2 }, benchmark: { name: '加權價指數 FMTQIK' }, gates: { liquidity_at_least_50m: true, close_at_least_5: true, corporate_action_verified: true } },
        { stock_id: '5678', name: '乙', market: '上櫃', price: { raw_return_pct: 1, adjusted_return_pct: 1, corporate_actions: [] }, metrics: { foreign_lots: 1, trust_lots: -2, excess_pct_points: 2 }, benchmark: { name: '櫃買價指數 tradingIndex' }, gates: { liquidity_at_least_50m: true, close_at_least_5: true, corporate_action_verified: true } },
      ],
    }
    write(root, `ep${n}/biaotai-scan.json`, scan)
    write(root, `ep${n}/published-calls.json`, { episode: `EP${n}`, window: { start: confirmedDualMarketClosure(plus(end,3))?plus(end,4):plus(end,3), end: confirmedDualMarketClosure(plus(end,7))?plus(end,6):plus(end,7) }, published_at: null,
      calls: [{ call_id: `EP${n}-1234`, code: '1234', name: '甲', quadrant: 3, scored: true }, { call_id: `EP${n}-5678`, code: '5678', name: '乙', quadrant: 4, scored: true }] })
    write(root, `ep${n}/forecast-contracts.json`, { episode: `EP${n}`,parent_population:'published-calls.json', profile_snapshots: { 'q3@1': { threshold: { metric: 'excess_return_vs_taiex_total_return_pp' } }, 'q4@1': { threshold: { metric: 'absolute_return' } } }, contracts: [{ call_id: `EP${n}-1234`, contract_profile: 'q3@1' }, { call_id: `EP${n}-5678`, contract_profile: 'q4@1' }] })
    write(root, `ep${n}/frozen-calls.json`,{episode:`EP${n}`,calls:read(root,`ep${n}/forecast-contracts.json`).contracts})
    write(root, `ep${n + 2}/verdicts.computed.json`, { parent_population: `ep${n}/published-calls.json`, source_contracts:`ep${n}/forecast-contracts.json`, results: [
      { call_id: `EP${n}-1234`, code: '1234', quadrant: 3, issuance_profile: 'q3@1', baseline_verdict: '中', verdict: '中' },
      { call_id: `EP${n}-5678`, code: '5678', quadrant: 4, issuance_profile: 'q4@1', baseline_verdict: '失準', verdict: '平手' },
    ] })
    write(root, `ep${n}/reveal-scan-contract.json`, { meta: { resolved_end:sessions.at(-1), observation_window:{start:sessions[0],end:sessions.at(-1)}, price_window: { start: baseline, end } } })
  }
  write(root, 'ep54/reveal-scan-contract.json', { meta: { resolved_end: '2026-09-11', observation_window: { start: '2026-09-07', end: '2026-09-11' }, price_window: { start: '2026-09-04', end: '2026-09-11' } } })

 const current=read(root,'ep58/biaotai-scan.json')
 const dates=['2026-09-28','2026-09-29','2026-09-30','2026-10-01','2026-10-02']
 const payload={contract_version:'dual-market-session-calendar-v1',selection_slot_date:'2026-10-02',market_as_of_date:'2026-10-02',observations:dates.map(date=>({date,status:confirmedDualMarketClosure(date)?'CLOSED':'COMPLETE',twse_source_sha256:'a'.repeat(64),tpex_source_sha256:'b'.repeat(64)}))}
 current.metadata={...current.metadata,episode:60,week_start:dateLabel('2026-09-28'),week_end:dateLabel('2026-10-02'),price_start:dateLabel('2026-09-24'),trading_days:dates.filter(d=>!confirmedDualMarketClosure(d)).map(dateLabel)}
 current.market_calendar={...payload,snapshot_sha256:canonicalSha256(payload)}
 write(root,'ep60/biaotai-scan.json',current)
 write(root,'ep60/reveal-scan-contract.json',{meta:{resolved_end:'2026-10-02',observation_window:{start:'2026-09-29',end:'2026-10-02'},price_window:{start:'2026-09-24',end:'2026-10-02'}}})
 writeSelectionValidationReport({podcastDir:root,episodeArg:'ep60',now:new Date('2026-10-02T21:00:00+08:00')})
}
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
function seedMainline(root) {
 const source=path.resolve(import.meta.dirname,'../..'),dir='data/strategy-evaluation'
 for(const name of fs.readdirSync(path.join(source,dir)).filter(n=>/^research-mainline-shadow-(?:policy-v\d|v[23]-amendment-authority)/u.test(n))) {
  fs.mkdirSync(path.join(root,dir),{recursive:true});fs.copyFileSync(path.join(source,dir,name),path.join(root,dir,name))
 }
 const policy={path:`${dir}/research-mainline-shadow-policy-v3.json`,version:'research-mainline-shadow-v3',sha256:sha256File(path.join(root,dir,'research-mainline-shadow-policy-v3.json'))}
 const settlement='ep60/research-mainline-shadow-settlement.json'
 writeJson(path.join(root,settlement),{contract_version:'research-mainline-shadow-settlement-v1',strategy_id:'research-mainline-shadow-v1',episode:'ep60',cohort_kind:'WEEKLY',sequence:1,settled_at:'2026-10-03T00:01:00+08:00',issuance_ref:null,price_evidence_ref:null,status:'MISSED_ISSUANCE',window:null,results:[],reason:'合成離線fixture：未發行；不追認CASH',source_refs:[]})
 writeJson(path.join(root,dir,'research-mainline-shadow-index.json'),{contract_version:'research-mainline-shadow-index-v1',strategy_id:'research-mainline-shadow-v1',active_policy_ref:policy,entries:[{episode:'ep60',cohort_kind:'WEEKLY',sequence:1,selection_date:'2026-10-02',issuance_ref:null,settlement_ref:{path:settlement,sha256:sha256File(path.join(root,settlement))}}],reviews:[]})
 const calendar='ep60/research-mainline-trading-calendar-2026-10-02.json'
 fs.copyFileSync(path.join(source,'tools/fixtures/research-mainline/twse-holiday-schedule-2026.json'),path.join(root,calendar))
 const scanPath=path.join(root,'ep60/biaotai-scan.json'),scan=JSON.parse(fs.readFileSync(scanPath))
 scan.main_ranking=[];scan.expressed_ranking=[];scan.flow_out_ranking=[{stock_id:'1234'}];scan.divergence_ranking=[{stock_id:'5678'}]
 scan.selection_preflight={gate:'PASS',source_hashes:{market_calendar:scan.market_calendar.snapshot_sha256}}
 writeJson(scanPath,scan);writeJson(path.join(root,'ep60/selection-preflight.json'),scan.selection_preflight);writeJson(path.join(root,'ep60/selection-first-pass.json'),{synthetic:'no Q1 nomination'})
 writeJson(path.join(root,'ep60/selection-finalization.json'),{contract_version:'selected-prefix-finalization-v1',episode:'ep60',selection_slot_date:'2026-10-02',scan_sha256:sha256File(scanPath),receipt_sha256:sha256File(path.join(root,'ep60/selection-preflight.json')),first_pass_sha256:sha256File(path.join(root,'ep60/selection-first-pass.json'))})
 writeJson(path.join(root,'ep60/market-pack.json'),{schema_version:'market-pack/v1',episode:60,as_of:'2026-10-02',session_dates:['2026-09-29','2026-09-30','2026-10-01','2026-10-02'],rows:['twse','tpex'].map(market=>({date:'2026-10-02',market,breadth:{scope:'ordinary_share',advancing:400,universe_count:800}}))})
}
