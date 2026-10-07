// EP52-only pure projection. Reads finalized sources; never runs a producer or writes a ledger.
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { canonicalSha256 } from '../../tools/preflight-new-call.mjs'
import { validateFormalScannerProvenance } from '../../tools/lib/biaotai-formal-provenance.mjs'
import { deriveQ4Disclosure } from '../../tools/lib/biaotai-disclosure.mjs'
import { bothMarketsAdvancingSharePct, HYBRID_QUADRANT_SELECTION_CONTRACT, validateHybridQuadrantSelection } from '../../tools/lib/hybrid-quadrant-selection.mjs'

const ensure = (ok, message) => { if (!ok) throw new Error(`EP52 authority: ${message}`) }
export const fileSha = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')
export const jsonBytes = (value) => `${JSON.stringify(value, null, 2)}\n`
export const bytesSha = (value) => crypto.createHash('sha256').update(value).digest('hex')
const PINNED_INTAKE = 'e177561ab1cb5d71fd2c1a9f87ec44575de1f78d87a39fb399caba431566a524'
const PINNED_POLICY = '06d1f33bd761c854af6c5febac93d8a9b881f6bf9744ddbd05e2a39528f38e83'
const PINNED_CASH = 'd3568fca55a34fa3234a5714bd5908d1d402c3c46f5cb4914d0a5c0bd536f329'
const PINNED_REVEAL = {
  'verdicts.computed.json': '9bfa94b480eb59964b5cc4871349f0edc62d1664fafb8317f870190e3f6ae704',
  'scoring-population.json': '3764d11deb551a2182f19f1e49a7b5f9c4444823146977ae5fbbbfa853e66289',
  'definition-lock.json': 'bed7aed20e2238a42ef6d1f37dc3feefcb03b8aa5c01fb8cf6aac9394c36a3c9',
}

export function buildAuthority(episodeDir) {
  const podcastDir = path.dirname(episodeDir)
  const read = (name) => JSON.parse(fs.readFileSync(path.join(episodeDir, name), 'utf8'))
  const digest = (name) => fileSha(path.join(episodeDir, name))
  const scan = read('biaotai-scan.json')
  const first = read('selection-first-pass.json')
  const receipt = read('selection-preflight.json')
  const finalization = read('selection-finalization.json')
  const market = read('market-pack.json')
  const issuance = read('research-mainline-shadow-issuance.json')
  const scoring = read('scoring-population.json')
  const verdicts = read('verdicts.computed.json')
  const lock = read('definition-lock.json')
  for (const [name, expected] of Object.entries(PINNED_REVEAL)) ensure(digest(name) === expected, `原開獎 ${name} bytes 漂移`)
  ensure(digest('research-mainline-shadow-issuance.json') === PINNED_CASH, '原 Q1 CASH issuance bytes 漂移')
  ensure(issuance.episode === 'ep52' && issuance.status === 'FROZEN' && issuance.calls.length === 1 && issuance.calls[0].kind === 'CASH', '原 CASH 不可替換')
  ensure(Number(scan.metadata?.episode) === 52 && scan.metadata.market_as_of_date === '2026-09-04' && scan.metadata.selection_slot_date === '2026-09-04', 'scanner episode/as-of 漂移')
  ensure(scan.selection_policy_hash === PINNED_POLICY && scan.selection_policy?.policy_version === 'a3-sector-first-r1-2026-08-23', 'A3 policy 漂移')
  for (const key of ['official_date_gate', 'dual_market_price', 'dual_market_institutional', 'issued_common_shares_gate']) ensure(scan.validation?.[key] === 'PASS', `${key} 非 PASS`)
  ensure(receipt.gate === 'PASS' && isDeepStrictEqual(scan.selection_preflight, receipt), 'final receipt 非 PASS 或內外不同')
  ensure(finalization.episode === 'ep52' && finalization.scan_sha256 === digest('biaotai-scan.json') && finalization.receipt_sha256 === digest('selection-preflight.json') && finalization.first_pass_sha256 === digest('selection-first-pass.json'), 'finalization 未 exact pin sources')

  // This renderer accepts the one audited original-observation replay, not any lagged live master.
  const witness = scan.company_profile_replay
  ensure(scan.validation.company_profile_source_mode === 'replay_pinned_intake' && witness?.mode === 'replay_pinned_intake', '預期已核准的原始觀测 replay')
  ensure(witness.claims_live_same_day_source === false && witness.intake?.sha256 === PINNED_INTAKE, 'replay 來源或口徑漂移')
  ensure(digest('editorial-intake.postclose-delta.json') === PINNED_INTAKE, '原 intake bytes 漂移')
  ensure(witness.sources?.twse_master?.reporting_date === '2026-09-03' && witness.sources?.tpex_master?.reporting_date === '2026-09-04', '原 master 出表日被改寫')
  for (const source of Object.values(witness.sources ?? {})) {
    ensure(source.observed_at === '2026-09-04 18:47:25', '原觀測時間被改寫')
    ensure(fileSha(path.resolve(podcastDir, source.raw_path)) === source.raw_sha256, '回放 raw bytes 漂移')
  }
  const stable = (value) => {
    const copy = structuredClone(value)
    delete copy.replayed_at
    return copy
  }
  ensure(isDeepStrictEqual(stable(witness), stable(first.company_profile_replay)), 'first/final replay witness 不同')

  const asOf = '2026-09-04'
  const predictionStart = issuance.execution.entry_date
  const predictionEnd = '2026-09-11'
  ensure(predictionStart === '2026-09-07', '下週執行窗漂移')
  const existingFrozenPath = path.join(episodeDir, 'frozen-calls.json')
  const existingFrozen = fs.existsSync(existingFrozenPath) ? read('frozen-calls.json') : null
  // A typography rerender must not silently move the original issue timestamp.
  const issuedAt = existingFrozen?.issued ?? new Date().toISOString()
  ensure(Number.isFinite(Date.parse(issuedAt)) && Date.parse(issuedAt) < Date.parse(`${predictionStart}T09:00:00+08:00`), '新發行必須凍於次週開盤前，禁止回填時間')
  const evidence = new Map(scan.evidence.map((row) => [String(row.stock_id), row]))
  const laneArrays = { q1: 'main_ranking', q2: 'expressed_ranking', q3: 'flow_out_ranking', q4: 'divergence_ranking' }
  for (const [lane, field] of Object.entries(laneArrays)) {
    const rows = scan[field]
    const resolved = receipt.quadrants?.[lane]
    ensure(Array.isArray(rows) && rows.length <= 2 && resolved?.gate === 'PASS', `${lane} 未 finalize`)
    ensure(isDeepStrictEqual(rows.map((row) => row.stock_id), resolved.selected_stock_ids), `${lane} scan/receipt 不同序`)
  }
  const selected = Object.entries(laneArrays).filter(([lane]) => lane !== 'q1').flatMap(([lane, sourceArray]) => scan[sourceArray].map((row) => {
    const proof = evidence.get(String(row.stock_id))
    ensure(proof?.name === row.name, `${row.stock_id} 缺 evidence 或名稱不同`)
    for (const key of ['foreign_lots', 'trust_lots', 'adjusted_return_pct']) ensure(Math.abs(Number(row[key]) - Number(proof.metrics[key])) < 0.0001, `${row.stock_id} ${key} 漂移`)
    const quadrant = Number(lane.slice(1))
    if (quadrant === 2) ensure(proof.gates?.quadrant_1_2?.q2_entry_gate_pass === true && proof.gates.quadrant_1_2.authoritative_price_stage_gate_pass === true, `${row.stock_id} Q2 gate 非 PASS`)
    return { ...row, stock_id: String(row.stock_id), quadrant, sourceArray, evidence: proof }
  }))
  ensure(new Set(selected.map((row) => row.stock_id)).size === selected.length, '正式四格重複股')
  const counts = [0, ...[2, 3, 4].map((quadrant) => selected.filter((row) => row.quadrant === quadrant).length)]
  const authority = {
    contract_version: HYBRID_QUADRANT_SELECTION_CONTRACT,
    copy_bindings: {
      cover_kicker: { metric: 'both_markets_advancing_share_pct', value: bothMarketsAdvancingSharePct(market, { episode: 52, asOf }) },
      cover_non_q1_count: { metric: 'hybrid_roster_non_q1_count', value: selected.length },
      cover_q1_count: { metric: 'hybrid_roster_q1_count', value: 0 },
    },
    q1: { lane: 'research_mainline', capacity: 2, stock_ids: [], cash_slots: 2, issuance_ref: { path: 'ep52/research-mainline-shadow-issuance.json', sha256: PINNED_CASH }, policy_ref: issuance.policy_ref },
    q2_q4: { lane: 'formal_scanner', stock_ids_by_quadrant: Object.fromEntries([2, 3, 4].map((q) => [`q${q}`, selected.filter((row) => row.quadrant === q).map((row) => row.stock_id)])), finalization_ref: { path: 'ep52/selection-finalization.json', sha256: digest('selection-finalization.json') } },
  }
  if (existingFrozen) ensure(existingFrozen.episode === 'EP52' && isDeepStrictEqual(existingFrozen.hybrid_selection_authority, authority), '既有 EP52 frozen authority 不同；不可由 renderer 靜默覆寫')
  const profileRef = lock.scoring_population.source_contract_snapshot
  const populationRef = lock.scoring_population.source_published_snapshot
  for (const ref of [profileRef, populationRef]) ensure(fileSha(path.join(podcastDir, ref.path)) === ref.sha256, '前集 authority bytes 漂移')
  const priorContracts = JSON.parse(fs.readFileSync(path.join(podcastDir, profileRef.path), 'utf8'))
  const profiles = { 2: 'quadrants-v2.q2-no-chase@2', 3: 'quadrants-v2.q3-flow-out@1', 4: 'quadrants-v2.q4-divergence-avoid@3' }
  const snapshots = Object.fromEntries(Object.values(profiles).map((id) => {
    ensure(priorContracts.profile_snapshots[id], `缺原 profile ${id}`)
    return [id, structuredClone(priorContracts.profile_snapshots[id])]
  }))
  const stance = { 2: '已發動 · 追高別上', 3: '流出要避', 4: '看戲別當佈局' }
  const sourceStatus = (row) => {
    if (row.status.includes('衰退')) return 'continuation_decay'
    if (row.status.includes('流出要避')) return 'flow_out_avoid'
    if (row.status.includes('看戲別當佈局')) return 'divergence_watch_only'
    if (row.status.includes('新訊號')) return 'new_signal'
    if (row.status.includes('續訊號')) return 'continuation'
    throw new Error(`${row.stock_id} unknown source status: ${row.status}`)
  }
  const contracts = {
    schema_version: 'forecast-contracts-v2', episode: 'EP52', issued_at: issuedAt, parent_population: 'published-calls.json',
    note: '本次新發行保留原 Q2–Q4 開獎尺；Q1 依既有研究 issuance 留空。2026-09-06 補作，資料截至 2026-09-04，沒有回填成週五已發行。',
    reveal_profile_source: profileRef, reveal_population_source: populationRef,
    window: { start: predictionStart, end: predictionEnd }, benchmark: 'profile_specific: Q2-Q3 excess return; Q4 absolute total-return band',
    evaluation_order: ['data_pending', 'invalidation', 'threshold', 'large_hit_upgrade'],
    large_hit_rule: 'hit 且 |excess| >= 10pp → 公開 verdict 由「中」升「大中」；profile none 不適用',
    profile_snapshots: snapshots,
    selection_policy: { lane: 'hybrid_research_q1_scanner_q234', hybrid_selection_authority: authority, policy_snapshot: scan.selection_policy, selection_snapshot_sha256: scan.selection_snapshot_sha256, selected_prefix_preflight: { path: 'ep52/selection-preflight.json', sha256: digest('selection-preflight.json'), gate: receipt.gate, as_of_date: receipt.as_of_date }, finalization: authority.q2_q4.finalization_ref, q2_entry_policy: scan.q2_entry_policy, q2_entry_baseline: scan.q2_entry_baseline, q2_entry_review_eligible: scan.metadata.q2_entry_review_eligible },
    post_result_adjudication: null,
    contracts: selected.map((row) => ({ call_id: `EP52-${row.stock_id}`, contract_profile: profiles[row.quadrant], stance: stance[row.quadrant], selection_snapshot: row.quadrant === 2 ? { entry_class: row.evidence.gates.quadrant_1_2.entry_class, rule_id: row.evidence.gates.quadrant_1_2.q2_entry_gate.rule_id, passed: true, raw_return_pct: row.evidence.metrics.raw_return_pct } : row.quadrant === 3 ? { ...scan.quadrant_semantics.q3, excess_pct_points_at_issue: row.evidence.metrics.excess_pct_points } : null })),
    reveal_episode: 'EP54',
  }
  const frozen = {
    episode: 'EP52', issued: issuedAt, status: 'FROZEN — 尚未對外發布',
    note: `四格依序 ${counts.join('／')} 檔；Q1 exact bind 原 CASH issuance；Q2–Q4 exact bind final scanner。卡③與卡④同名單，卡③不重複計分。`,
    hybrid_selection_authority: authority,
    roster_source: { path: 'ep52/biaotai-scan.json', sha256: digest('biaotai-scan.json'), mapping: { main_ranking: 'legacy_q1_not_public', expressed_ranking: 'q2', flow_out_ranking: 'q3', divergence_ranking: 'q4' }, selection_policy: scan.selection_policy, quadrant_semantics: scan.quadrant_semantics },
    price_anchor_date: asOf, reveal_episode: 'EP54', groups: selected.map((row) => row.name),
    calls: selected.map((row) => ({ call_id: `EP52-${row.stock_id}`, group: row.name, unit: 'stock', named_constituents: [`${row.stock_id} ${row.name}`], direction: stance[row.quadrant], window: { start: predictionStart, end: predictionEnd }, contract_profile: profiles[row.quadrant], source_status: row.status, source_status_code: sourceStatus(row), issuance_qualifiers: sourceStatus(row) === 'continuation_decay' ? ['buy_flow_decay_below_50pct'] : [], threshold: { profile_ref: `forecast-contracts.json profile_snapshots[${profiles[row.quadrant]}]` }, benchmark: row.quadrant === 4 ? '個股還原總報酬，不扣大盤' : 'TAIEX 發行量加權股價報酬指數（TWSE MI_INDEX type=IND）', signals: [{ family: '外資', stance: `${row.foreign_lots} 張（五日加總）`, source: 'biaotai-scan.json evidence.metrics' }, { family: '投信', stance: `${row.trust_lots} 張（五日加總）`, source: '同上' }, { family: '價格', stance: `${row.adjusted_return_pct}%（含除權息）`, source: 'biaotai-scan.json evidence.price' }], invalidation_policy: '只依事前 contract_profile 與固定窗口開獎，不依後見敘事改尺。', spoken_evidence: 'ep52/下週族群風向/EP52-下週族群風向.html#quadrant-ranking' })),
  }
  const disclosure = deriveQ4Disclosure(podcastDir, { asOf, beforeEpisode: 'EP52' })
  const h = disclosure.historical_record
  disclosure.card_copy = `④ 歷史 ${h.opened_count} 筆：${h.hit_count} 中、${h.tie_count} 平手、${h.miss_count} 失準。`
  const generated = Object.fromEntries(['market-pack.json', 'verdicts.computed.json', 'scoring-population.json', 'biaotai-scan.json', 'selection-first-pass.json', 'selection-preflight.json', 'selection-finalization.json', 'research-mainline-shadow-issuance.json'].map((name) => [name, digest(name)]))
  generated['research-mainline-shadow-policy-v1.json'] = issuance.policy_ref.sha256
  generated['frozen-calls.json'] = bytesSha(jsonBytes(frozen))
  generated['forecast-contracts.json'] = bytesSha(jsonBytes(contracts))
  const position = { 2: '② 已發動', 3: '③ 雙賣風險', 4: '④ 法人分歧' }
  const verdictMap = new Map(verdicts.results.map((row) => [row.code, row]))
  const cardData = {
    schema_version: 1, episode: 'EP52', friday_carousel_variant: 'core4', generated_from: generated, hybrid_selection_authority: authority,
    dates: { issued_at: issuedAt, price_start: '2026-08-28', actual_start: '2026-08-31', as_of: asOf, prediction_start: predictionStart, prediction_end: predictionEnd },
    score: { counts: verdicts.strip, baseline_counts: verdicts.baseline_strip, population_count: scoring.items.length, hit_count: verdicts.strip.大中 + verdicts.strip.中, tie_count: verdicts.strip.平手, scored_denominator: 7, hit_rate_pct: verdicts.hit_rate_pct, baseline_hit_rate_pct: verdicts.baseline_hit_rate_pct, items: scoring.items.map((item) => ({ ...item, return_basis: verdictMap.get(item.stock.split(' ')[0]).return_basis })) },
    ranking: selected.map((row) => ({ code: row.stock_id, name: row.name, quadrant: row.quadrant, source_array: row.sourceArray, status: row.status, market: row.market, industry: row.industry, foreign_lots: row.foreign_lots, trust_lots: row.trust_lots, adjusted_return_pct: row.adjusted_return_pct, q2_entry_class: row.quadrant === 2 ? row.evidence.gates.quadrant_1_2.entry_class : null })),
    matrix: selected.map((row) => ({ code: row.stock_id, name: row.name, quadrant: row.quadrant, source_array: row.sourceArray, status: position[row.quadrant], source_status: row.status, q1_shadow: false, scored: false, included_in_card4_ranking: true })),
    empty_quadrants: counts.flatMap((count, index) => count ? [] : [index + 1]), q4_disclosure: disclosure,
    company_profile_provenance: { source_mode: scan.validation.company_profile_source_mode, witness_sha256: canonicalSha256(witness), witness: structuredClone(witness), note: '內部 provenance：原 reporting/observed/replayed 時間分開保存；公開卡只標價格與籌碼截至日。' },
  }
  validateHybridQuadrantSelection({ podcastDir, episodeDir, cardData, scan, finalization })
  return { scan, first, receipt, finalization, scoring, verdicts, market, selected, counts, cardData, frozen, contracts, disclosure, sourceHashes: generated }
}

export function verifyPromotedAuthority(episodeDir) {
  return validateFormalScannerProvenance({ episodeDir, cardDataPath: path.join(episodeDir, '下週族群風向/card-data.json') })
}
