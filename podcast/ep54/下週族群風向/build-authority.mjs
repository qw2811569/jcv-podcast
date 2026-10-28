// EP54-only pure projection. Reads finalized sources; never runs a producer or writes a ledger.
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { RESEARCH_MAINLINE_SETTLEMENT_THRESHOLD } from '../../tools/lib/research-mainline-settlement-profile.mjs'
import { canonicalSha256 } from '../../tools/preflight-new-call.mjs'
import { validateFormalScannerProvenance } from '../../tools/lib/biaotai-formal-provenance.mjs'
import { deriveQ4Disclosure } from '../../tools/lib/biaotai-disclosure.mjs'
import { bothMarketsAdvancingSharePct, HYBRID_QUADRANT_SELECTION_CONTRACT, validateHybridQuadrantSelection } from '../../tools/lib/hybrid-quadrant-selection.mjs'

const ensure = (ok, message) => { if (!ok) throw new Error(`EP54 authority: ${message}`) }
export const fileSha = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')
export const jsonBytes = (value) => `${JSON.stringify(value, null, 2)}\n`
export const bytesSha = (value) => crypto.createHash('sha256').update(value).digest('hex')
const PINNED_POLICY = '06d1f33bd761c854af6c5febac93d8a9b881f6bf9744ddbd05e2a39528f38e83'
const PINNED_ISSUANCE = '90d324deca0f355cc0394e7c06ca7f4c2efe22dee267b592fcd8c0f1cee26333'
const PINNED_REVEAL = {
  "verdicts.computed.json": "bbc436e16c6575feeeecb28f59736228260e73d6dc4d27338d4eca7e18c27eb4",
  "scoring-population.json": "122b245639e05a6a7f2f190d162f06bc85a9e19f135295a58b38897ffedd54ef",
  "definition-lock.json": "455cc0e4831c72ae0b12f457434abf850604a83c45ae76003982c4610e17c91c"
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
  ensure(digest('research-mainline-shadow-issuance.json') === PINNED_ISSUANCE, 'Q1 research issuance bytes 漂移')
  ensure(issuance.episode === 'ep54' && issuance.status === 'FROZEN' && issuance.calls.length === 1 && issuance.calls[0].kind === 'STOCK' && issuance.calls[0].stock_id === '3017', 'Q1 issuance mismatch')
  ensure(Number(scan.metadata?.episode) === 54 && scan.metadata.market_as_of_date === '2026-09-11' && scan.metadata.selection_slot_date === '2026-09-11', 'scanner episode/as-of 漂移')
  ensure(scan.selection_policy_hash === PINNED_POLICY && scan.selection_policy?.policy_version === 'a3-sector-first-r1-2026-08-23', 'A3 policy 漂移')
  for (const key of ['official_date_gate', 'dual_market_price', 'dual_market_institutional', 'issued_common_shares_gate']) ensure(scan.validation?.[key] === 'PASS', `${key} 非 PASS`)
  ensure(receipt.gate === 'PASS' && isDeepStrictEqual(scan.selection_preflight, receipt), 'final receipt 非 PASS 或內外不同')
  ensure(finalization.episode === 'ep54' && finalization.scan_sha256 === digest('biaotai-scan.json') && finalization.receipt_sha256 === digest('selection-preflight.json') && finalization.first_pass_sha256 === digest('selection-first-pass.json'), 'finalization 未 exact pin sources')

  // Current official profile sources; no replay evidence is fabricated.
  const witness = scan.company_profile_replay ?? null
  ensure(scan.validation.company_profile_source_mode === 'live_exact_as_of', 'company profile 必須為當日 official source')
  ensure(first.validation.company_profile_source_mode === 'live_exact_as_of', 'first-pass company profile mode mismatch')
  const asOf = '2026-09-11'
  const predictionStart = issuance.execution.entry_date
  const predictionEnd = '2026-09-18'
  ensure(predictionStart === '2026-09-14', '下週執行窗漂移')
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
  const q1 = issuance.calls.filter(call => call.kind === 'STOCK').map(call => {
    const proof = evidence.get(call.stock_id)
    ensure(proof?.name === call.name, 'Q1 missing official evidence')
    ensure(Math.abs(proof.metrics.adjusted_return_pct - call.prior_week_return_pct) < 0.00001, 'Q1 return differs from source')
    return { stock_id: call.stock_id, name: call.name, market: proof.market, industry: proof.industry, status: '埋伏', quadrant: 1, sourceArray: 'research-mainline-shadow-issuance.calls', foreign_lots: proof.metrics.foreign_lots, trust_lots: proof.metrics.trust_lots, adjusted_return_pct: proof.metrics.adjusted_return_pct, evidence: proof, researchCall: call }
  })
  selected.unshift(...q1)
  ensure(new Set(selected.map((row) => row.stock_id)).size === selected.length, '正式四格重複股')
  const counts = [q1.length, ...[2, 3, 4].map((quadrant) => selected.filter((row) => row.quadrant === quadrant).length)]
  const authority = {
    contract_version: HYBRID_QUADRANT_SELECTION_CONTRACT,
    copy_bindings: {
      cover_kicker: { metric: 'both_markets_advancing_share_pct', value: bothMarketsAdvancingSharePct(market, { episode: 54, asOf }) },
      cover_non_q1_count: { metric: 'hybrid_roster_non_q1_count', value: selected.length - q1.length },
      cover_q1_count: { metric: 'hybrid_roster_q1_count', value: q1.length },
    },
    q1: { lane: 'research_mainline', capacity: 2, stock_ids: q1.map(row => row.stock_id), cash_slots: 2 - q1.length, issuance_ref: { path: 'ep54/research-mainline-shadow-issuance.json', sha256: PINNED_ISSUANCE }, policy_ref: issuance.policy_ref },
    q2_q4: { lane: 'formal_scanner', stock_ids_by_quadrant: Object.fromEntries([2, 3, 4].map((q) => [`q${q}`, selected.filter((row) => row.quadrant === q).map((row) => row.stock_id)])), finalization_ref: { path: 'ep54/selection-finalization.json', sha256: digest('selection-finalization.json') } },
  }
  if (existingFrozen) ensure(existingFrozen.episode === 'EP54' && isDeepStrictEqual(existingFrozen.hybrid_selection_authority, authority), '既有 EP54 frozen authority 不同；不可由 renderer 靜默覆寫')
  const profileRef = lock.scoring_population.source_contract_snapshot
  const populationRef = lock.scoring_population.source_published_snapshot
  for (const ref of [profileRef, populationRef]) ensure(fileSha(path.join(podcastDir, ref.path)) === ref.sha256, '前集 authority bytes 漂移')
  const priorContracts = JSON.parse(fs.readFileSync(path.join(podcastDir, profileRef.path), 'utf8'))
  const profiles = { 1: 'research-mainline-shadow-v1.ambush@1', 2: 'quadrants-v2.q2-no-chase@2', 3: 'quadrants-v2.q3-flow-out@1', 4: 'quadrants-v2.q4-divergence-avoid@3' }
  const snapshots = Object.fromEntries(Object.values(profiles).filter(id => id !== profiles[1]).map((id) => {
    ensure(priorContracts.profile_snapshots[id], `缺原 profile ${id}`)
    return [id, structuredClone(priorContracts.profile_snapshots[id])]
  }))
  snapshots[profiles[1]] = { direction: 'research_mainline_settlement', metric: 'monday_open_to_friday_close_return_pct', threshold: structuredClone(RESEARCH_MAINLINE_SETTLEMENT_THRESHOLD), tie_policy: 'research_mainline_policy', large_hit_policy: 'none', policy_ref: issuance.policy_ref, issuance_ref: authority.q1.issuance_ref }
  const stance = { 1: '值得埋伏', 2: '已發動 · 追高別上', 3: '流出要避', 4: '看戲別當佈局' }
  const sourceStatus = (row) => {
    if (row.quadrant === 1) return 'research_mainline_ambush'
    if (row.status.includes('衰退')) return 'continuation_decay'
    if (row.status.includes('流出要避')) return 'flow_out_avoid'
    if (row.status.includes('看戲別當佈局')) return 'divergence_watch_only'
    if (row.status.includes('新訊號')) return 'new_signal'
    if (row.status.includes('續訊號')) return 'continuation'
    throw new Error(`${row.stock_id} unknown source status: ${row.status}`)
  }
  const contracts = {
    schema_version: 'forecast-contracts-v2', episode: 'EP54', issued_at: issuedAt, parent_population: 'published-calls.json',
    note: '本次新發行保留原 Q2–Q4 開獎尺；Q1 採本輪研究 issuance；次週週一開盤至週五收盤結算。製作時間為真實出卡時間。',
    reveal_profile_source: profileRef, reveal_population_source: populationRef,
    window: { start: predictionStart, end: predictionEnd }, benchmark: 'profile_specific: research Q1 Monday-open absolute return band; Q2-Q3 excess return; Q4 absolute total-return band',
    evaluation_order: ['data_pending', 'invalidation', 'threshold', 'large_hit_upgrade'],
    large_hit_rule: 'hit 且 |excess| >= 10pp → 公開 verdict 由「中」升「大中」；profile none 不適用',
    profile_snapshots: snapshots,
    selection_policy: { lane: 'hybrid_research_q1_scanner_q234', hybrid_selection_authority: authority, policy_snapshot: scan.selection_policy, selection_snapshot_sha256: scan.selection_snapshot_sha256, selected_prefix_preflight: { path: 'ep54/selection-preflight.json', sha256: digest('selection-preflight.json'), gate: receipt.gate, as_of_date: receipt.as_of_date }, finalization: authority.q2_q4.finalization_ref, q2_entry_policy: scan.q2_entry_policy, q2_entry_baseline: scan.q2_entry_baseline, q2_entry_review_eligible: scan.metadata.q2_entry_review_eligible },
    post_result_adjudication: null,
    contracts: selected.map((row) => ({ call_id: `EP54-${row.stock_id}`, contract_profile: profiles[row.quadrant], stance: stance[row.quadrant], selection_snapshot: row.quadrant === 1 ? { nomination_source: 'research_mainline', price_lane: row.researchCall.price_lane, prior_week_return_pct: row.researchCall.prior_week_return_pct, chips_role: 'risk_only', chips_nomination_authority: false } : row.quadrant === 2 ? { entry_class: row.evidence.gates.quadrant_1_2.entry_class, rule_id: row.evidence.gates.quadrant_1_2.q2_entry_gate.rule_id, passed: true, raw_return_pct: row.evidence.metrics.raw_return_pct } : row.quadrant === 3 ? { ...scan.quadrant_semantics.q3, excess_pct_points_at_issue: row.evidence.metrics.excess_pct_points } : null })),
    reveal_episode: 'EP56',
  }
  const frozen = {
    episode: 'EP54', issued: issuedAt, status: 'FROZEN — 尚未對外發布',
    note: `四格依序 ${counts.join('／')} 檔；Q1 exact bind research issuance；Q2–Q4 exact bind final scanner。卡③與卡④同名單，卡③不重複計分。`,
    hybrid_selection_authority: authority,
    roster_source: { path: 'ep54/biaotai-scan.json', sha256: digest('biaotai-scan.json'), mapping: { main_ranking: 'legacy_q1_not_public', expressed_ranking: 'q2', flow_out_ranking: 'q3', divergence_ranking: 'q4' }, selection_policy: scan.selection_policy, quadrant_semantics: scan.quadrant_semantics },
    price_anchor_date: asOf, reveal_episode: 'EP56', groups: selected.map((row) => row.name),
    calls: selected.map((row) => ({ call_id: `EP54-${row.stock_id}`, group: row.name, unit: 'stock', named_constituents: [`${row.stock_id} ${row.name}`], direction: stance[row.quadrant], window: { start: predictionStart, end: predictionEnd }, contract_profile: profiles[row.quadrant], source_status: row.status, source_status_code: sourceStatus(row), issuance_qualifiers: sourceStatus(row) === 'continuation_decay' ? ['buy_flow_decay_below_50pct'] : [], threshold: { profile_ref: `forecast-contracts.json profile_snapshots[${profiles[row.quadrant]}]` }, benchmark: row.quadrant === 1 ? '週一開盤至週五收盤個股還原總報酬' : row.quadrant === 4 ? '個股還原總報酬，不扣大盤' : 'TAIEX 發行量加權股價報酬指數（TWSE MI_INDEX type=IND）', signals: [{ family: '外資', stance: `${row.foreign_lots} 張（五日加總）`, source: 'biaotai-scan.json evidence.metrics' }, { family: '投信', stance: `${row.trust_lots} 張（五日加總）`, source: '同上' }, { family: '價格', stance: `${row.adjusted_return_pct}%（含除權息）`, source: 'biaotai-scan.json evidence.price' }], invalidation_policy: '只依事前 contract_profile 與固定窗口開獎，不依後見敘事改尺。', spoken_evidence: 'ep54/下週族群風向/EP54-下週族群風向.html#quadrant-ranking' })),
  }
  const disclosure = deriveQ4Disclosure(podcastDir, { asOf, beforeEpisode: 'EP54' })
  const h = disclosure.historical_record
  disclosure.card_copy = `④ 歷史 ${h.opened_count} 筆：${h.hit_count} 中、${h.tie_count} 平手、${h.miss_count} 失準。`
  const generated = Object.fromEntries(['market-pack.json', 'verdicts.computed.json', 'scoring-population.json', 'biaotai-scan.json', 'selection-first-pass.json', 'selection-preflight.json', 'selection-finalization.json', 'research-mainline-shadow-issuance.json'].map((name) => [name, digest(name)]))
  generated['research-mainline-shadow-policy-v1.json'] = issuance.policy_ref.sha256
  generated['frozen-calls.json'] = bytesSha(jsonBytes(frozen))
  generated['forecast-contracts.json'] = bytesSha(jsonBytes(contracts))
  const position = { 1: '① 埋伏股', 2: '② 已發動', 3: '③ 雙賣風險', 4: '④ 法人分歧' }
  const verdictMap = new Map(verdicts.results.map((row) => [row.code, row]))
  const cardData = {
    schema_version: 1, episode: 'EP54', friday_carousel_variant: 'core4', generated_from: generated, hybrid_selection_authority: authority,
    dates: { issued_at: issuedAt, price_start: '2026-09-04', actual_start: '2026-09-07', as_of: asOf, prediction_start: predictionStart, prediction_end: predictionEnd },
    score: { counts: verdicts.strip, baseline_counts: verdicts.baseline_strip, population_count: scoring.items.length, hit_count: verdicts.strip.大中 + verdicts.strip.中, tie_count: verdicts.strip.平手, scored_denominator: scoring.items.filter(item => item.verdict !== '資料待補').length, hit_rate_pct: verdicts.hit_rate_pct, baseline_hit_rate_pct: verdicts.baseline_hit_rate_pct, items: scoring.items.map((item) => ({ ...item, return_basis: verdictMap.get(item.stock.split(' ')[0]).return_basis })) },
    ranking: selected.map((row) => ({ code: row.stock_id, name: row.name, quadrant: row.quadrant, source_array: row.sourceArray, status: row.status, market: row.market, industry: row.industry, foreign_lots: row.foreign_lots, trust_lots: row.trust_lots, adjusted_return_pct: row.adjusted_return_pct, q2_entry_class: row.quadrant === 2 ? row.evidence.gates.quadrant_1_2.entry_class : null })),
    matrix: selected.map((row) => ({ code: row.stock_id, name: row.name, quadrant: row.quadrant, source_array: row.sourceArray, status: position[row.quadrant], source_status: row.status, q1_shadow: false, scored: false, included_in_card4_ranking: true })),
    empty_quadrants: counts.flatMap((count, index) => count ? [] : [index + 1]), q4_disclosure: disclosure,
    company_profile_provenance: { source_mode: scan.validation.company_profile_source_mode, witness_sha256: witness ? canonicalSha256(witness) : null, witness: structuredClone(witness), note: '當日官方公司基本資料；公開卡標明價格與籌碼截至日。' },
  }
  validateHybridQuadrantSelection({ podcastDir, episodeDir, cardData, scan, finalization })
  return { scan, first, receipt, finalization, scoring, verdicts, market, selected, counts, cardData, frozen, contracts, disclosure, sourceHashes: generated }
}

export function verifyPromotedAuthority(episodeDir) {
  return validateFormalScannerProvenance({ episodeDir, cardDataPath: path.join(episodeDir, '下週族群風向/card-data.json') })
}
