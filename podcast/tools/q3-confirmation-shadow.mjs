#!/usr/bin/env node
// R063: independent prospective Q3 experiment. No public calls or live state writes.
import { resolveEP62ResearchSources } from './lib/friday-copy-amendment.mjs'
import { auditPublicSeatPolicy, R065_POLICY_VERSION } from './lib/biaotai-seat-policy.mjs'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { isDeepStrictEqual } from 'node:util'
import { addCalendarDays } from './lib/calendar-date.mjs'
import { dateLabel, validateScanTradingSessions } from './selection-validation.mjs'
import { parseCmp, cmpHolds } from './lib/threshold-grammar.mjs'
import { collectRevealScan, validateRevealScanContract } from './collect-reveal-scan.mjs'
import { parseResearchMainlineTradingCalendar, isResearchMainlineTradingDay } from './lib/research-mainline-strategy.mjs'
import { hitShareExcludingTies } from './lib/hit-rate.mjs'

export const POLICY_PATH = 'data/strategy-evaluation/q3-confirmation-shadow-policy-v1.json'
export const INDEX_PATH = 'data/strategy-evaluation/q3-confirmation-shadow-index.jsonl'
export const LIVE_AMENDMENTS_PATH = 'data/strategy-evaluation/q3-confirmation-shadow-live-amendments.jsonl'
export const LEDGER_PATH = 'data/strategy-evaluation/q3-confirmation-shadow-ledger.jsonl'
const ROOT = path.resolve(import.meta.dirname, '..')
const ID = 'q3-confirmation-refill-shadow-v1'
const POLICY_SHA256 = 'e2215fa4dc756df276d49715e8cba42c8559d8b8b9222732084fb5adec0a5d0a'
const PROFILE = 'quadrants-v2.q3-flow-out@1'
const ARMS = ['live', 'A', 'B', 'C']
const finite = x => typeof x === 'number' && Number.isFinite(x)
const sha = raw => crypto.createHash('sha256').update(raw).digest('hex')
const bytes = value => `${JSON.stringify(value, null, 2)}\n`
const fail = message => { throw Error(`q3 shadow: ${message}`) }
const equal = (a, b, message) => { if (!isDeepStrictEqual(a, b)) fail(message) }
const bare = value => dateLabel(value).slice(0, 10)
const addDays = (value, days) => addCalendarDays(bare(value), days)
const stamp = now => { const d = new Date(now); if (!Number.isFinite(d.getTime())) fail('invalid clock'); return d }
const episode = value => { if (!/^ep[1-9]\d*$/.test(value ?? '')) fail('invalid episode'); return Number(value.slice(2)) }
const issuancePath = ep => `${ep}/q3-confirmation-shadow-issuance.json`
const settlementPath = ep => `${ep}/q3-confirmation-shadow-settlement.json`
const outcomePath = ep => `${ep}/q3-confirmation-shadow-outcome.json`
const populationPath = ep => `${ep}/q3-confirmation-shadow-population.json`
const rawManifestPath = ep => `${ep}/q3-confirmation-shadow-raw-manifest.json`

function localPath(root, rel, output = false) {
  if (typeof rel !== 'string' || path.isAbsolute(rel) || rel.includes('\\') || rel.split('/').some(x => !x || x === '.' || x === '..')) fail(`unsafe path ${rel}`)
  let cursor = fs.realpathSync(root)
  for (const part of rel.split('/')) {
    cursor = path.join(cursor, part)
    try { if (fs.lstatSync(cursor).isSymbolicLink()) fail(`symlink ${rel}`) } catch (error) {
      if (error.code !== 'ENOENT') throw error
      if (!output) fail(`missing ${rel}`)
    }
  }
  return cursor
}
function exists(root, rel) {
  // lstat also detects dangling symlinks, which must fail rather than become output paths.
  try { fs.lstatSync(path.join(root, rel)); localPath(root, rel); return true } catch (error) { if (error.code === 'ENOENT') return false; throw error }
}
function read(root, rel) { return JSON.parse(fs.readFileSync(localPath(root, rel), 'utf8')) }
function ref(root, rel) { return { path: rel, sha256: sha(fs.readFileSync(localPath(root, rel))) } }
function verifyRef(root, source) { equal(ref(root, source.path), source, `source SHA drift ${source.path}`) }
function writeOnce(root, rel, value) {
  const file = localPath(root, rel, true); fs.mkdirSync(path.dirname(file), { recursive: true })
  const temporary = `${file}.tmp-${process.pid}-${crypto.randomBytes(6).toString('hex')}`
  const fd = fs.openSync(temporary, 'wx', 0o600)
  try {
    fs.writeFileSync(fd, bytes(value)); fs.fsyncSync(fd)
    try { fs.linkSync(temporary, file) } catch (error) {
      if (error.code !== 'EEXIST') throw error
      equal(read(root, rel), value, `immutable record conflict ${rel}`)
    }
  } finally { fs.closeSync(fd); fs.unlinkSync(temporary) }
}
function logRows(root, rel) {
  if (!exists(root, rel)) return []
  const raw = fs.readFileSync(localPath(root, rel), 'utf8')
  if (raw && !raw.endsWith('\n')) fail(`truncated append-only log ${rel}`)
  const unique = new Map()
  for (const line of raw.split('\n').filter(Boolean)) {
    const row = JSON.parse(line)
    if (row.experiment_id !== ID || !/^ep[1-9]\d*$/.test(row.episode)) fail(`log identity ${rel}`)
    if (unique.has(row.episode)) equal(unique.get(row.episode), row, `conflicting duplicate ${rel}`)
    unique.set(row.episode, row)
  }
  // Identical entries from concurrent retries are harmless; conflicting entries always fail.
  return [...unique.values()]
}
function appendRef(root, rel, ep, source) {
  const row = { experiment_id: ID, episode: ep, ref: source }
  const previous = logRows(root, rel).find(x => x.episode === ep)
  if (previous) { equal(previous, row, `append-only index drift ${ep}`); return }
  const file = localPath(root, rel, true); fs.mkdirSync(path.dirname(file), { recursive: true })
  const fd = fs.openSync(file, 'a', 0o600)
  try { fs.writeSync(fd, JSON.stringify(row) + '\n'); fs.fsyncSync(fd) } finally { fs.closeSync(fd) }
}

function policy(root) {
  if (ref(root, POLICY_PATH).sha256 !== POLICY_SHA256) fail('policy version bytes drift; use a new version/experiment')
  const p = read(root, POLICY_PATH)
  if (p.schema_version !== 'q3-confirmation-shadow-policy/v1' || p.experiment_id !== ID
    || p.version !== 'q3-confirmation-shadow-v1-2026-10-11' || p.owner_ruling !== 'R063'
    || p.effective_episode !== 'ep62' || p.capacity !== 2 || p.live_policy_version !== 'q34-r6-2026-08-09'
    || p.parameter_search !== 'forbidden' || p.freeze?.retroactive !== false
    || p.promotion?.automatic !== false || p.promotion.minimum_complete_weeks !== 8
    || p.promotion.review_by_complete_week !== 12 || p.scoring?.profile !== PROFILE) fail('policy contract drift')
  equal(p.scoring.utility, { hit: 1, miss: -1, tie: 0 }, 'policy utility drift')
  return p
}
function unique(rows, key, label) {
  if (!Array.isArray(rows)) fail(`${label} missing array`)
  const map = new Map()
  for (const row of rows) {
    const id = String(row?.[key] ?? '')
    if (!/^[1-9]\d{3}$/.test(id) || map.has(id)) fail(`${label} invalid/duplicate code ${id}`)
    map.set(id, row)
  }
  return map
}
function condition(row, arm) {
  const a = finite(row.adjusted_return_pct) && row.adjusted_return_pct <= 0
    && finite(row.excess_pct_points) && row.excess_pct_points <= 0
  const b = finite(row.prior_excess_pct_points) && row.prior_excess_pct_points >= 0
  return arm === 'A' ? a : arm === 'B' ? b : a && b
}
export function selectArms(pool, live) {
  const byCode = unique(pool, 'code', 'pool'); unique(live, 'code', 'live')
  if (pool.length < 2 || live.length !== 2 || live.some(row => !byCode.has(row.code))) fail('pool/live must have two eligible seats')
  if (pool.some((row, i) => !Number.isInteger(row.original_rank) || row.original_rank < 1 || (i && row.original_rank <= pool[i - 1].original_rank))) fail('original pool rank order')
  const arms = { live: live.map(row => ({ ...byCode.get(row.code), condition_failed: false, selection_reason: 'live' })) }
  for (const arm of ARMS.slice(1)) {
    const picked = live.filter(row => condition(byCode.get(row.code), arm)).map(row => ({ ...byCode.get(row.code), condition_failed: false, selection_reason: 'retained_live' }))
    for (const pass of [true, false]) {
      for (const row of pool) {
        if (picked.length === 2) break
        if (condition(row, arm) !== pass || picked.some(x => x.code === row.code)) continue
        picked.push({ ...row, condition_failed: !pass, selection_reason: pass ? 'refill' : 'failed_condition_fill' })
      }
    }
    arms[arm] = picked
  }
  return arms
}
function liveProjection(calls, contracts, ep) {
  if (calls.episode?.toLowerCase() !== ep || contracts.episode?.toLowerCase() !== ep) fail('live episode identity')
  const rows = calls.calls.filter(x => x.quadrant === 3 && x.scored === true)
  unique(rows, 'code', 'live Q3')
  if (rows.length !== 2) fail('live Q3 must contain two seats')
  const profile = contracts.profile_snapshots?.[PROFILE]
  if (profile?.direction !== 'underperform' || profile.threshold?.metric !== 'excess_return_vs_taiex_total_return_pp') fail('unsupported live Q3 profile')
  if (profile.tie_policy === 'none' || (profile.large_hit_policy != null && profile.large_hit_policy !== 'none')) fail('unsupported live Q3 profile policy')
  equal(profile.threshold, { metric: 'excess_return_vs_taiex_total_return_pp', hit: 'excess < -2', partial: '-2 <= excess <= +2', miss: 'excess > +2' }, 'live Q3 threshold drift')
  const projected = rows.map(row => {
    const matching = contracts.contracts.filter(c => c.call_id === row.call_id)
    if (matching.length !== 1 || matching[0].contract_profile !== PROFILE || (matching[0].overrides && Object.keys(matching[0].overrides).length)) fail('unsupported live contract/override')
    if (row.call_id !== `${ep.toUpperCase()}-${row.code}`) fail('live call identity')
    return { code: String(row.code), name: row.name, call_id: row.call_id, quadrant: 3, contract: matching[0] }
  })
  const window = { start: dateLabel(calls.window?.start), end: dateLabel(calls.window?.end) }
  equal(window, { start: dateLabel(contracts.window?.start), end: dateLabel(contracts.window?.end) }, 'live window drift')
  const match = String(contracts.large_hit_rule ?? '').match(/>=\s*(\d+(?:\.\d+)?)\s*pp/)
  return { window, profile, large_hit_pp: match ? Number(match[1]) : 10, calls: projected }
}
export function validateObservationWindow(selectionDate, window, calendarBytes) {
  const calendar = parseResearchMainlineTradingCalendar(calendarBytes)
  const sessions = []
  for (let date = addDays(selectionDate, 3); date <= addDays(selectionDate, 7); date = addDays(date, 1)) {
    if (isResearchMainlineTradingDay(calendar, date)) sessions.push(date)
  }
  if (!sessions.length || bare(window.start) !== sessions[0] || bare(window.end) !== sessions.at(-1)) fail('live window not first/last official next-week trading session')
  return sessions
}
function buildProjection(root, ep, view = null) {
  const original = rel => view?.reselection.original_files[rel] ?? rel
  const sourceRead = rel => read(root, original(rel))
  const sourceRef = rel => ({ path: rel, sha256: ref(root, original(rel)).sha256 })
  const n = episode(ep); const p = policy(root)
  if (n < episode(p.effective_episode)) fail('episode before effective policy')
  const registry = sourceRead('episode-registry.json').episodes
  const slot = registry?.[ep]
  if (slot?.slot_type !== 'fri' || dateLabel(slot.air_date).slice(-5) !== '(Fri)') fail('episode must be Friday registry slot')
  const priorDate = addDays(slot.air_date, -7)
  const previous = Object.entries(registry).filter(([, s]) => s.slot_type === 'fri' && s.air_date === priorDate)
  if (previous.length !== 1) fail('missing/ambiguous previous Friday registry slot')
  const prevEp = previous[0][0], scan = sourceRead(`${ep}/biaotai-scan.json`), prev = sourceRead(`${prevEp}/biaotai-scan.json`)
  const sessions = validateScanTradingSessions(scan, n); validateScanTradingSessions(prev, episode(prevEp))
  if (bare(scan.metadata.week_end) !== slot.air_date || bare(prev.metadata.week_end) !== priorDate) fail('previous Friday/selection scan date drift')
  const r065 = n >= 64 && scan.metadata.policy_version === R065_POLICY_VERSION
  if (r065) { const audit = auditPublicSeatPolicy(scan, { podcastDir: root }); if (audit.errors.length) fail(audit.errors.join(';')) }
  if ((!r065 && scan.metadata.policy_version !== p.live_policy_version) || scan.selection_preflight?.gate !== 'PASS') fail('live policy/preflight gate drift')
  const final = sourceRead(`${ep}/selection-finalization.json`)
  if (final.episode !== ep || final.scan_sha256 !== sourceRef(`${ep}/biaotai-scan.json`).sha256
    || final.receipt_sha256 !== sourceRef(`${ep}/selection-preflight.json`).sha256
    || final.first_pass_sha256 !== sourceRef(`${ep}/selection-first-pass.json`).sha256) fail('frozen scan finalization SHA drift')
  const raw = scan.quadrant_34_raw_rankings?.flow_out
  unique(raw, 'stock_id', 'raw Q3 pool')
  const evidence = unique(scan.evidence, 'stock_id', 'scan evidence'), previousEvidence = unique(prev.evidence, 'stock_id', 'previous evidence')
  const cooled = new Set(scan.same_quadrant_cooldown.filter(row => row.quadrant === 3).map(row => row.stock_id))
  const eligible = raw.filter(row => row.public_eligibility === 'eligible' && !cooled.has(row.stock_id))
  equal(eligible.map(row => row.stock_id), r065 ? scan.legacy_seat_rankings.q3 : scan.provisional_rankings.q3, 'eligibility/cooldown pool drift')
  const pool = eligible.map(row => {
    const e = evidence.get(row.stock_id), previousRow = previousEvidence.get(row.stock_id)
    if (!e || e.name !== row.name || e.market !== row.market || e.gates?.quadrant_3_flow_out?.trigger !== true) fail(`pool evidence identity ${row.stock_id}`)
    const metric = key => finite(e.metrics?.[key]) ? e.metrics[key] : null
    return { code: row.stock_id, name: row.name, market: row.market, original_rank: row.original_rank,
      adjusted_return_pct: metric('adjusted_return_pct'), excess_pct_points: metric('excess_pct_points'),
      prior_excess_pct_points: finite(previousRow?.metrics?.excess_pct_points) && previousRow.market === e.market ? previousRow.metrics.excess_pct_points : null }
  })
  const calls = sourceRead(`${ep}/published-calls.json`), contracts = sourceRead(`${ep}/forecast-contracts.json`)
  const live = liveProjection(calls, contracts, ep)
  equal(live.calls.map(row => row.code), scan.flow_out_ranking.map(row => row.stock_id), 'live roster/scan drift')
  const calendarRel = `${ep}/research-mainline-trading-calendar-${slot.air_date}.json`
  validateObservationWindow(slot.air_date, live.window, fs.readFileSync(localPath(root, original(calendarRel))))
  const arms = selectArms(pool, live.calls)
  const outcomeCalls = [...new Map(ARMS.flatMap(arm => arms[arm]).map(row => [row.code, { code: row.code, name: row.name, market: row.market, scored: true }])).values()]
  const outcomeLock = { episode: ep.toUpperCase(), scoring_population: { codes: outcomeCalls.map(row => row.code),
    source_published_snapshot: { path: populationPath(ep), sha256: sha(bytes({ calls: outcomeCalls })) } },
    evaluation_window: { start: bare(live.window.start), end: bare(live.window.end) },
    price_window: { start_rule: 'previous_trading_session(evaluation_window.start)', start_expected: sessions.at(-1), end: bare(live.window.end) } }
  const refs = [POLICY_PATH, `${ep}/biaotai-scan.json`, `${prevEp}/biaotai-scan.json`, `${ep}/selection-finalization.json`, `${ep}/selection-preflight.json`, `${ep}/selection-first-pass.json`, calendarRel].map(rel => sourceRef(rel))
  return { experiment_id: ID, episode: ep, owner_ruling: p.owner_ruling, policy_version: p.version,
    selection_date: dateLabel(slot.air_date), previous_episode: prevEp, previous_selection_date: dateLabel(priorDate),
    previous_scan_preflight_gate: prev.selection_preflight?.gate ?? null,
    window: live.window, price_baseline: dateLabel(sessions.at(-1)), source_refs: refs, live_projection: live,
    pool, arms, outcome_calls: outcomeCalls, outcome_lock: outcomeLock }
}
function verifyIssuance(root, ep) {
  const view = resolveEP62ResearchSources(root, ep)
  const record = read(root, issuancePath(ep))
  if (record.schema_version !== 'q3-confirmation-shadow-issuance/v1' || record.status !== 'FROZEN') fail('issuance schema/status')
  const frozenAt = stamp(record.issued_at)
  if (frozenAt >= new Date(`${bare(record.window.start)}T09:00:00+08:00`)) fail('MISSED_ISSUANCE frozen timing')
  for (const source of record.source_refs) {
    const rel = view?.reselection.original_files[source.path] ?? source.path
    equal(ref(root, rel).sha256, source.sha256, `source SHA drift ${source.path}`)
  }
  const { schema_version, status, issued_at, live_source_observed_sha256, live_contract_source_observed_sha256, implementation_refs, ...projection } = record
  if (!Array.isArray(implementation_refs) || implementation_refs.length !== 4 || implementation_refs.some(r => !/^[0-9a-f]{64}$/.test(r.sha256))) fail('implementation audit refs')
  equal(projection, buildProjection(root, ep, view), `issuance projection drift ${ep}`)
  verifyRef(root, record.outcome_lock.scoring_population.source_published_snapshot)
  return record
}
function liveComparison(root, ep, { append = false } = {}) {
  const view = resolveEP62ResearchSources(root, ep)
  if (!view) return null
  const entry = view.reselection
  if (append && !view.promotion) fail('live annotation requires completed R066 promotion')
  const original = read(root, entry.original_files[issuancePath(ep)])
  const note = { schema_version: 'q3-confirmation-shadow-live-amendment/v1', experiment_id: ID, episode: ep,
    ruling: 'R066', registered_at: entry.frozen_at, entry_sha256: entry.sha256,
    promotion_sha256: view.promotion?.sha256 ?? null,
    experiment_live_codes: original.arms.live.map(c => c.code),
    current_public_live_codes: view.snapshot.calls.filter(c => c.quadrant === 3).map(c => c.code),
    paired_comparator: 'original_frozen_experiment_live',
    explanation: 'arms.live and paired_utility_delta replay the original frozen experiment (4979/2449); current public Q3 (4979/6488) is disclosed separately, never substituted.',
    original_issuance_ref: ref(root, entry.original_files[issuancePath(ep)]),
    original_population_ref: ref(root, entry.original_files[populationPath(ep)]) }
  equal(note.experiment_live_codes, ['4979', '2449'], 'original EP62 Q3 comparator drift')
  equal(note.current_public_live_codes, ['4979', '6488'], 'R066 public EP62 Q3 drift')
  const existing = exists(root, LIVE_AMENDMENTS_PATH) ? fs.readFileSync(localPath(root, LIVE_AMENDMENTS_PATH), 'utf8') : ''
  if (existing && !existing.endsWith('\n')) fail('truncated live amendment log')
  const rows = existing.split('\n').filter(Boolean).map(JSON.parse)
  for (const row of rows) equal(row, note, 'live amendment log drift')
  if (append && !rows.length) {
    const file = localPath(root, LIVE_AMENDMENTS_PATH, true); fs.mkdirSync(path.dirname(file), { recursive: true })
    const fd = fs.openSync(file, 'a', 0o600)
    try { fs.writeSync(fd, JSON.stringify(note) + '\n'); fs.fsyncSync(fd) } finally { fs.closeSync(fd) }
  }
  return note
}
export function annotateShadowLive({ podcastDir = ROOT, episodeArg }) {
  verifyIssuance(podcastDir, episodeArg)
  return { status: 'ANNOTATED', live_comparison: liveComparison(podcastDir, episodeArg, { append: true }) }
}
export function issueShadow({ podcastDir = ROOT, episodeArg, now = null }) {
  const clock = () => stamp(now ?? new Date())
  episode(episodeArg); clock()
  if (exists(podcastDir, issuancePath(episodeArg))) {
    const record = verifyIssuance(podcastDir, episodeArg)
    appendRef(podcastDir, INDEX_PATH, episodeArg, ref(podcastDir, issuancePath(episodeArg)))
    return { status: 'VERIFIED', issuance: record, live_comparison: liveComparison(podcastDir, episodeArg, { append: true }) }
  }
  if (resolveEP62ResearchSources(podcastDir, episodeArg)) fail('registered R066 requires the preserved original shadow issuance; cannot reissue')
  const projection = buildProjection(podcastDir, episodeArg)
  const deadline = new Date(`${bare(projection.window.start)}T09:00:00+08:00`)
  if (clock() >= deadline) fail('MISSED_ISSUANCE: first issue must precede outcome window')
  equal(buildProjection(podcastDir, episodeArg), projection, 'source changed during issuance preparation')
  const recordedAt = clock()
  if (recordedAt >= deadline) fail('MISSED_ISSUANCE: deadline crossed during preparation')
  const record = { schema_version: 'q3-confirmation-shadow-issuance/v1', status: 'FROZEN', issued_at: recordedAt.toISOString(),
    live_source_observed_sha256: ref(podcastDir, `${episodeArg}/published-calls.json`).sha256,
    live_contract_source_observed_sha256: ref(podcastDir, `${episodeArg}/forecast-contracts.json`).sha256,
    implementation_refs: ['tools/q3-confirmation-shadow.mjs', 'tools/lib/threshold-grammar.mjs', 'tools/collect-reveal-scan.mjs', 'tools/selection-validation.mjs'].map(rel => ref(ROOT, rel)), ...projection }
  writeOnce(podcastDir, populationPath(episodeArg), { calls: projection.outcome_calls })
  writeOnce(podcastDir, issuancePath(episodeArg), record)
  appendRef(podcastDir, INDEX_PATH, episodeArg, ref(podcastDir, issuancePath(episodeArg)))
  return { status: 'ISSUED', issuance: record }
}

export function scoreQ3(row, profile, largeHitPP) {
  if (row?.return_status !== 'ok' || row.return_basis !== 'total_return_adjusted' || !finite(row.adj_pct) || !finite(row.excess_pp_vs_taiex_total_return)) fail('unresolved or invalid total-return outcome')
  const threshold = profile.threshold, excess = row.excess_pp_vs_taiex_total_return
  const comparisons = ['hit', 'partial', 'miss'].map(key => parseCmp(threshold[key]))
  if (comparisons.some(x => !x)) fail('invalid formal Q3 threshold')
  let verdict = cmpHolds(comparisons[0], excess) ? '中' : cmpHolds(comparisons[1], excess) ? '平手' : cmpHolds(comparisons[2], excess) ? '失準' : null
  if (!verdict) fail('Q3 threshold gap')
  if (verdict === '中' && profile.large_hit_policy !== 'none' && Math.abs(excess) >= largeHitPP) verdict = '大中'
  return { verdict, utility: verdict === '失準' ? -1 : verdict === '平手' ? 0 : 1,
    excess_pp: excess, individual_total_return_adjusted_pct: row.adj_pct, miss_magnitude_pp: verdict === '失準' ? excess : null }
}
const verifyRawOutcome = (root, issuance, outcome) => validateRevealScanContract(outcome, issuance.outcome_lock, { podcastDir: root })
function grade(root, issuance, outcome, rawVerifier) {
  validateRevealScanContract(outcome, issuance.outcome_lock)
  rawVerifier(root, issuance, outcome)
  const rows = unique(outcome.rows, 'id', 'outcome')
  for (const call of issuance.outcome_calls) {
    if (rows.get(call.code)?.name !== call.name || rows.get(call.code)?.market !== call.market) fail('outcome identity drift')
  }
  return Object.fromEntries(ARMS.map(arm => {
    const results = issuance.arms[arm].map(call => ({ code: call.code, name: call.name, condition_failed: call.condition_failed,
      ...scoreQ3(rows.get(call.code), issuance.live_projection.profile, issuance.live_projection.large_hit_pp) }))
    const misses = results.filter(row => row.verdict === '失準').map(row => row.miss_magnitude_pp)
    return [arm, { results, utility: results.reduce((sum, row) => sum + row.utility, 0),
      hits: results.filter(row => ['中', '大中'].includes(row.verdict)).length,
      misses: misses.length, ties: results.filter(row => row.verdict === '平手').length,
      max_miss_magnitude_pp: misses.length ? Math.max(...misses) : null }]
  }))
}
async function collectOutcome(root, issuance) {
  const parent = localPath(root, '.cache/q3-shadow', true); fs.mkdirSync(parent, { recursive: true })
  const temporary = fs.mkdtempSync(path.join(parent, '.q3-outcome-'))
  try {
    const source = populationPath(issuance.episode)
    writeOnce(temporary, source, { calls: issuance.outcome_calls })
    const lock = { ...issuance.outcome_lock, scoring_population: { ...issuance.outcome_lock.scoring_population, source_published_snapshot: ref(temporary, source) } }
    writeOnce(temporary, `${issuance.episode}/definition-lock.json`, lock)
    return await collectRevealScan({ episodeArg: issuance.episode, podcastDir: temporary })
  } finally { fs.rmSync(temporary, { recursive: true, force: true }) }
}
function rawManifest(root, issuance, outcome) {
  const hashes = new Set()
  const visit = value => {
    if (!value || typeof value !== 'object') return
    for (const [key, child] of Object.entries(value)) {
      if (['raw_sha256', 'twse_source_sha256', 'tpex_source_sha256'].includes(key)) {
        for (const hash of Array.isArray(child) ? child : [child]) {
          if (!/^[0-9a-f]{64}$/.test(hash)) fail('invalid raw manifest SHA')
          hashes.add(hash)
        }
      } else visit(child)
    }
  }
  visit(outcome)
  return { schema_version: 'q3-confirmation-shadow-raw-manifest/v1', experiment_id: ID, episode: issuance.episode,
    outcome_ref: ref(root, outcomePath(issuance.episode)),
    files: [...hashes].sort().map(hash => ({ path: `data/raw/${hash}.json`, sha256: hash })),
    preservation: 'PROTECT_FROM_CLEANUP; local raw required for every report; no durable backup claimed' }
}
function verifySettlement(root, issuance, rawVerifier) {
  const result = read(root, settlementPath(issuance.episode))
  if (result.schema_version !== 'q3-confirmation-shadow-settlement/v1' || result.status !== 'SETTLED' || result.experiment_id !== ID || result.episode !== issuance.episode) fail('settlement identity')
  equal(result.issuance_ref, ref(root, issuancePath(issuance.episode)), 'settlement issuance SHA drift')
  equal(result.outcome_ref, ref(root, outcomePath(issuance.episode)), 'settlement outcome SHA drift')
  equal(result.raw_manifest_ref, ref(root, rawManifestPath(issuance.episode)), 'raw manifest SHA drift')
  equal(read(root, rawManifestPath(issuance.episode)), rawManifest(root, issuance, read(root, outcomePath(issuance.episode))), 'raw manifest projection drift')
  if (stamp(result.settled_at) < new Date(`${bare(issuance.window.end)}T13:30:00+08:00`)) fail('settlement before due')
  equal(result.arms, grade(root, issuance, read(root, outcomePath(issuance.episode)), rawVerifier), 'settlement score drift')
  const comparison = liveComparison(root, issuance.episode)
  if (comparison || result.live_comparison != null) equal(result.live_comparison, comparison, 'settlement comparator drift')
  return result
}
export async function settleShadow({ podcastDir = ROOT, episodeArg, now = null, collector = collectOutcome, rawVerifier = verifyRawOutcome }) {
  const clock = () => stamp(now ?? new Date())
  episode(episodeArg)
  const issuance = verifyIssuance(podcastDir, episodeArg)
  const indexed = logRows(podcastDir, INDEX_PATH).find(row => row.episode === episodeArg)
  if (!indexed) fail('issuance not registered; rerun issue to recover original index')
  equal(indexed.ref, ref(podcastDir, issuancePath(episodeArg)), 'issuance index SHA drift')
  if (clock() < new Date(`${bare(issuance.window.end)}T13:30:00+08:00`)) return { status: 'NOT_DUE', episode: episodeArg, due_after: `${issuance.window.end} 13:30 Asia/Taipei`, live_comparison: liveComparison(podcastDir, episodeArg) }
  if (exists(podcastDir, settlementPath(episodeArg))) {
    const settlement = verifySettlement(podcastDir, issuance, rawVerifier)
    appendRef(podcastDir, LEDGER_PATH, episodeArg, ref(podcastDir, settlementPath(episodeArg)))
    return { status: 'VERIFIED', settlement, live_comparison: liveComparison(podcastDir, episodeArg, { append: true }) }
  }
  const outcome = exists(podcastDir, outcomePath(episodeArg)) ? read(podcastDir, outcomePath(episodeArg)) : await collector(podcastDir, issuance)
  const arms = grade(podcastDir, issuance, outcome, rawVerifier)
  equal(verifyIssuance(podcastDir, episodeArg), issuance, 'issuance changed during outcome collection')
  // Validate everything before the first immutable outcome or settlement write.
  writeOnce(podcastDir, outcomePath(episodeArg), outcome)
  writeOnce(podcastDir, rawManifestPath(episodeArg), rawManifest(podcastDir, issuance, outcome))
  const settlement = { schema_version: 'q3-confirmation-shadow-settlement/v1', experiment_id: ID, episode: episodeArg,
    status: 'SETTLED', settled_at: clock().toISOString(), issuance_ref: ref(podcastDir, issuancePath(episodeArg)),
    outcome_ref: ref(podcastDir, outcomePath(episodeArg)), raw_manifest_ref: ref(podcastDir, rawManifestPath(episodeArg)), arms,
    live_comparison: liveComparison(podcastDir, episodeArg, { append: true }) }
  writeOnce(podcastDir, settlementPath(episodeArg), settlement)
  appendRef(podcastDir, LEDGER_PATH, episodeArg, ref(podcastDir, settlementPath(episodeArg)))
  return { status: 'SETTLED', settlement, live_comparison: settlement.live_comparison }
}
/** @param {any[]} settlements */
export function summarizeShadowArms(settlements) {
  return Object.fromEntries(ARMS.map(arm => {
    const results = settlements.flatMap(s => s.arms[arm].results), misses = results.filter(r => r.verdict === '失準')
    const hits = results.filter(r => ['中', '大中'].includes(r.verdict)).length
    const utility = results.reduce((sum, r) => sum + r.utility, 0)
    return [arm, { seats: results.length, hits, misses: misses.length, ties: results.length - hits - misses.length,
      utility, hit_rate_excluding_ties: hitShareExcludingTies({ hit: hits, miss: misses.length }),
      max_miss_magnitude_pp: misses.length ? Math.max(...misses.map(r => r.miss_magnitude_pp)) : null,
      condition_failed_seats: results.filter(r => r.condition_failed).length,
      paired_utility_delta: settlements.reduce((sum, s) => sum + s.arms[arm].utility - s.arms.live.utility, 0) }]
  }))
}
export function reportShadow({ podcastDir = ROOT, now = new Date(), rawVerifier = verifyRawOutcome } = {}) {
  const p = policy(podcastDir), index = logRows(podcastDir, INDEX_PATH), ledger = logRows(podcastDir, LEDGER_PATH)
  const issuances = new Map(index.map(row => {
    equal(row.ref.path, issuancePath(row.episode), 'index path drift'); verifyRef(podcastDir, row.ref)
    return [row.episode, verifyIssuance(podcastDir, row.episode)]
  }))
  const settlements = ledger.map(row => {
    const issuance = issuances.get(row.episode)
    if (!issuance) fail(`orphan settlement ${row.episode}`)
    equal(row.ref.path, settlementPath(row.episode), 'ledger path drift'); verifyRef(podcastDir, row.ref)
    return verifySettlement(podcastDir, issuance, rawVerifier)
  })
  const arms = summarizeShadowArms(settlements)
  const reviewReady = Object.fromEntries(ARMS.slice(1).map(arm => [arm,
    settlements.length >= p.promotion.minimum_complete_weeks && arms[arm].paired_utility_delta > 0
      && (arms[arm].max_miss_magnitude_pp ?? 0) <= (arms.live.max_miss_magnitude_pp ?? 0)]))
  const calendarWeeks = Object.entries(read(podcastDir, 'episode-registry.json').episodes)
    .filter(([ep, slot]) => slot.slot_type === 'fri' && episode(ep) >= episode(p.effective_episode) && bare(slot.air_date) <= stamp(now).toLocaleDateString('en-CA', { timeZone: 'Asia/Taipei' }))
    .sort((a, b) => a[1].air_date.localeCompare(b[1].air_date))
    .map(([ep, slot]) => {
      const registered = issuances.has(ep), issued = exists(podcastDir, issuancePath(ep)), settled = exists(podcastDir, settlementPath(ep))
      const window = registered ? issuances.get(ep).window : { start: dateLabel(addDays(slot.air_date, 3)), end: dateLabel(addDays(slot.air_date, 7)) }
      const missed = stamp(now) >= new Date(`${bare(window.start)}T09:00:00+08:00`)
      return { episode: ep, selection_date: dateLabel(slot.air_date), window_complete: stamp(now) >= new Date(`${bare(window.end)}T13:30:00+08:00`),
        status: !registered ? (issued ? 'ORPHAN_ISSUANCE' : missed ? 'MISSED_ISSUANCE' : 'REGISTRATION_PENDING')
          : !ledger.some(s => s.episode === ep) ? (settled ? 'ORPHAN_SETTLEMENT' : 'PENDING_SETTLEMENT') : 'SETTLED' }
    })
  return { schema_version: 'q3-confirmation-shadow-report/v1', experiment_id: ID,
    live_comparisons: [...issuances.keys()].map(ep => liveComparison(podcastDir, ep)).filter(Boolean),
    paired_comparator: 'original_frozen_experiment_live', calendar_weeks: calendarWeeks, review_due: settlements.length >= p.promotion.review_by_complete_week,
    registered_weeks: index.length, complete_weeks: settlements.length, pending_episodes: index.filter(row => !ledger.some(s => s.episode === row.episode)).map(row => row.episode),
    arms, weekly_pairs: settlements.map(s => ({ episode: s.episode, utility: Object.fromEntries(ARMS.map(a => [a, s.arms[a].utility])) })),
    promotion: { automatic: false, review_ready: reviewReady, review_window: '8–12 complete prospective weeks',
      required: p.promotion.required, disposition: 'DO_NOT_PROMOTE' },
    evidence_boundary: 'registered/settled shadow only; no card, publication, live-policy or deployment acceptance' }
}
export async function main(argv = process.argv.slice(2)) {
  try {
    const [command, ...args] = argv
    if (!['issue', 'settle', 'annotate-live', 'report'].includes(command) || (command === 'report' ? args.length !== 0 : args.length !== 2 || args[0] !== '--episode')) fail('usage: issue|settle|annotate-live --episode ep<N>; report')
    const result = command === 'annotate-live' ? annotateShadowLive({ episodeArg: args[1] }) : command === 'issue' ? issueShadow({ episodeArg: args[1] })
      : command === 'settle' ? await settleShadow({ episodeArg: args[1] }) : reportShadow()
    console.log(JSON.stringify(result, null, 2)); return 0
  } catch (error) {
    console.error(`SHADOW_FAILED: ${error.message}; live release must continue independently.`); return 2
  }
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = await main()
