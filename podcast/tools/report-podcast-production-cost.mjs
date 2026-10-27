#!/usr/bin/env node
// Read existing job receipts only. Missing usage is unknown, never zero.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { object, nonnegative, readCostReceipt, sourceRef, publicSource, sourceIssues, issue, timing,
  mainlineProjection, appBProjection } from './lib/production-cost-evidence.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const LANES = [['author', 'author-jobs'], ['delivery', 'delivery-jobs'], ['cards', 'card-jobs']]
const FIRST_COMPLETE_TELEMETRY_EPISODE = 58
const sum = values => values.reduce((total, value) => total + value, 0)
const cost = calls => { const priced = calls.filter(call => call.cost_usd !== null); return priced.length ? Number(sum(priced.map(call => call.cost_usd)).toFixed(6)) : null }

function normalizedCalls(lane, source, issues) {
  const history = source.value?.model_usage_history
  if (history != null && !Array.isArray(history)) { issues.push(issue(source, '/model_usage_history', 'USAGE_HISTORY_SHAPE_INVALID')); return [] }
  return (history ?? []).flatMap((entry, index) => {
    const pointer = `/model_usage_history/${index}`
    if (!object(entry)) { issues.push(issue(source, pointer, 'USAGE_ENTRY_SHAPE_INVALID')); return [] }
    if (entry.usage_status != null && typeof entry.usage_status !== 'string') issues.push(issue(source, `${pointer}/usage_status`, 'USAGE_STATUS_INVALID'))
    let usage = entry.usage ?? null
    if (usage !== null && !object(usage)) { issues.push(issue(source, `${pointer}/usage`, 'USAGE_SHAPE_INVALID')); usage = null }
    const durationField = lane === 'author' ? `${pointer}/usage/duration_ms` : `${pointer}/duration_ms`
    const duration = lane === 'author' ? usage?.duration_ms : entry.duration_ms
    const number = (value, field) => {
      if (value == null) return null
      if (nonnegative(value)) return value
      issues.push(issue(source, field, 'USAGE_NUMBER_INVALID')); return null
    }
    return [{
      label: typeof entry.label === 'string' ? entry.label : entry.phase ? `author-${entry.phase}` : 'unknown', attempt: entry.attempt ?? null,
      usage_status: String(entry.usage_status ?? usage?.status ?? (usage ? 'RECORDED' : 'UNAVAILABLE')).toUpperCase(),
      duration_ms: number(duration, durationField), duration_basis: lane === 'author' ? 'provider_model' : 'parent_model_attempt',
      cost_usd: number(usage?.total_cost_usd, `${pointer}/usage/total_cost_usd`),
      provider: lane === 'author' ? 'claude' : typeof usage?.source === 'string' && usage.source.startsWith('codex') ? 'codex' : typeof usage?.source === 'string' && usage.source.startsWith('claude') ? 'claude' : 'unknown',
      prompt_tokens_including_cache: number(usage?.prompt_tokens_including_cache, `${pointer}/usage/prompt_tokens_including_cache`),
      output_tokens: number(usage?.output_tokens, `${pointer}/usage/output_tokens`), total_tokens: number(usage?.total_tokens, `${pointer}/usage/total_tokens`),
      evidence: sourceRef(source, pointer), field_evidence: { duration_ms: sourceRef(source, durationField), cost_usd: sourceRef(source, `${pointer}/usage/total_cost_usd`) },
    }]
  })
}

// Budget attempts are rounds, not calls: a round may have several reviewers,
// repair may reuse its number, and verified imports own an inherited prefix.
function attemptCoverage(source, declared, inherited, attemptNumbers) {
  const observed = [...new Set(attemptNumbers.filter(n => Number.isSafeInteger(n) && n > 0))].sort((a, b) => a - b)
  const ceiling = Math.max(Number.isSafeInteger(declared) && declared >= 0 ? declared : 0, observed.at(-1) ?? 0)
  const missing = []
  let next = inherited + 1
  for (const n of observed) {
    if (n < next) continue
    if (n > next) missing.push({ first: next, last: n - 1 })
    next = n + 1
  }
  if (next <= ceiling) missing.push({ first: next, last: ceiling })
  return { declared_attempts: declared, verified_inherited_attempts: inherited, observed_attempt_numbers: observed,
    missing_attempt_ranges: missing, basis: 'budget_attempt_presence_not_history_row_count_or_native_calls',
    evidence: { declared_attempts: sourceRef(source, source.value?.attempts != null ? '/attempts' : '/attempt'),
      history: sourceRef(source, '/model_usage_history'), inherited_attempts: sourceRef(source, '/inherited_attempts') } }
}

function jobProjection(root, episode, name, relative) {
  const source = readCostReceipt(root, relative), state = source.value
  const issues = sourceIssues(source), sources = [source]
  const wrongEpisode = state?.episode != null && state.episode !== episode
  if (wrongEpisode) issues.push(issue(source, '/episode', 'RECEIPT_EPISODE_MISMATCH'))
  if (state?.status != null && typeof state.status !== 'string') issues.push(issue(source, '/status', 'JOB_STATUS_SHAPE_INVALID'))
  const calls = wrongEpisode ? [] : normalizedCalls(name, source, issues)
  const priorAttempts = state?.attempts ?? state?.attempt ?? 0
  if (!Number.isSafeInteger(priorAttempts) || priorAttempts < 0) issues.push(issue(source, state?.attempts != null ? '/attempts' : '/attempt', 'ATTEMPT_COUNT_INVALID'))
  const attemptNumbers = calls.map(call => call.attempt).filter(Number.isInteger)
  let inheritedAttempts = 0, invalidInheritance = false
  if (name === 'research_cards' && (state?.inherited_attempts || state?.legacy_accounting_ref)) {
    const legacy = readCostReceipt(root, `data/card-jobs/${episode}/latest.json`); sources.push(legacy)
    const ref = state.legacy_accounting_ref
    invalidInheritance = ref?.path !== legacy.path || ref.sha256 !== legacy.sha256 || legacy.status !== 'RECORDED'
      || !Number.isInteger(state.inherited_attempts) || state.inherited_attempts < 0 || state.inherited_attempts !== (legacy.value?.attempts ?? 0)
      || !Array.isArray(legacy.value?.model_usage_history) || legacy.value.model_usage_history.some(call => call?.usage_status !== 'not_started')
    if (!invalidInheritance) inheritedAttempts = state.inherited_attempts
  }
  if (name === 'remaining_cards') {
    const imported = readCostReceipt(root, `data/card-jobs/${episode}/full-episode/research-import.json`); sources.push(imported)
    const ref = imported.value?.receipt
    const original = readCostReceipt(root, ref?.path); sources.push(original)
    invalidInheritance = imported.status !== 'RECORDED' || original.status !== 'RECORDED' || state?.research_import_sha256 !== imported.sha256
      || imported.value.attempts !== state?.inherited_attempts || ref.sha256 !== original.sha256
    if (!invalidInheritance) inheritedAttempts = state.inherited_attempts
  }
  if (invalidInheritance) issues.push(issue(source, '/inherited_attempts', 'INHERITANCE_UNVERIFIED'))
  const coverage = attemptCoverage(source, priorAttempts, inheritedAttempts, attemptNumbers)
  const historyGap = coverage.missing_attempt_ranges.length > 0
  if (historyGap) issues.push(issue(source, '/model_usage_history', 'ATTEMPT_HISTORY_GAP',
    '宣告或歷史觀測的 budget attempt 有缺洞；核對原 producer 累積 history／rounds，不能用多筆同輪呼叫或未核實繼承補洞。'))
  if (priorAttempts < inheritedAttempts) issues.push(issue(source, '/attempts', 'ATTEMPT_COUNT_BELOW_INHERITED'))
  const legacy = state !== null && (Number(episode.slice(2)) < FIRST_COMPLETE_TELEMETRY_EPISODE || state.model_usage_history_incomplete === true
    || !Array.isArray(state.model_usage_history) && priorAttempts > 0 || historyGap || invalidInheritance)
  const inFlight = Boolean(state?.pending_model_launch || state?.active_child || (name === 'author' && state?.child && !state.child.finished_at))
  return { applicable: true, status: issues.length ? 'PARTIAL_RECEIPT' : state?.status ?? (state ? 'STATUS_NOT_RECORDED' : 'NO_RECEIPT'),
    sources: sources.map(publicSource), issues, calls, attempt_coverage: coverage, legacy_unmeasured: legacy, in_flight_unmeasured: inFlight,
    usage_complete: source.status === 'RECORDED' && !issues.length && !legacy && !inFlight,
    model_call_count_status: source.status === 'RECORDED' && !issues.length && !legacy ? 'RECORDED_HISTORY' : 'PARTIAL_OR_UNKNOWN',
    timing: timing(source, state), gaps: source.status === 'MISSING' ? [{ code: 'JOB_RECEIPT_MISSING', ...sourceRef(source), next_evidence: '取得此 lane 的原 producer latest.json；缺件不當成零成本。' }] : [] }
}

function summarizeLane(projection) {
  const started = projection.calls.filter(call => call.usage_status !== 'NOT_STARTED')
  return { ...projection, started_model_calls: started.length,
    missing_usage_calls: started.filter(call => call.usage_status !== 'RECORDED').length,
    known_model_duration_ms: sum(started.map(call => call.duration_ms ?? 0)),
    known_provider_model_duration_ms: sum(started.filter(call => call.duration_basis === 'provider_model').map(call => call.duration_ms ?? 0)),
    known_parent_model_attempt_duration_ms: sum(started.filter(call => call.duration_basis === 'parent_model_attempt').map(call => call.duration_ms ?? 0)),
    duration_missing_calls: started.filter(call => call.duration_ms === null).length, known_cost_usd: cost(started) }
}

export function productionCost(root, episode) {
  if (!/^ep\d+$/u.test(episode)) throw Error('EPISODE_INVALID')
  root = fs.realpathSync(root)
  const registry = readCostReceipt(root, 'episode-registry.json')
  const lanes = Object.fromEntries(LANES.map(([name, directory]) => [name, summarizeLane(jobProjection(root, episode, name, `data/${directory}/${episode}/latest.json`))]))
  const scoped = `data/research-card-jobs/${episode}`
  if (['latest.json', 'owner.json', 'friday-release.jsonl'].some(file => fs.existsSync(path.join(root, scoped, file)))) lanes.research_cards = summarizeLane(jobProjection(root, episode, 'research_cards', `${scoped}/latest.json`))
  if (fs.existsSync(path.join(root, `data/card-jobs/${episode}/full-episode/research-import.json`))) lanes.remaining_cards = summarizeLane(jobProjection(root, episode, 'remaining_cards', `data/card-jobs/${episode}/full-episode/latest.json`))
  lanes.research_mainline = summarizeLane(mainlineProjection(root, episode, registry.value))
  lanes.app_B = summarizeLane(appBProjection(root, episode))
  const calls = Object.values(lanes).flatMap(lane => lane.calls)
  // Each cumulative latest history/stage attempt is read once. attempt+label is
  // not an invocation ID: repairs can reuse numbering; retain distinct entries.
  const started = calls.filter(call => call.usage_status !== 'NOT_STARTED'), priced = started.filter(call => call.cost_usd !== null)
  const relevant = Object.entries(lanes).filter(([, lane]) => lane.applicable)
  const allComplete = relevant.every(([, lane]) => lane.usage_complete && lane.issues.length === 0) && started.every(call => call.cost_usd !== null)
  return { schema_version: 'podcast-production-cost/v1', coverage_version: 2, episode,
    note: '已記錄的模型觀測時間總和不是 pipeline wall-time；provider 模型時間、parent attempt 時間、app 傳輸、等待各自列示。主線 state 與 app intake 未保存原生 usage，未知費用不記零；不把平行時間相加當交件時間。',
    lanes, applicability_source: publicSource(registry), measured_model_calls: started.length,
    measured_model_calls_basis: 'persisted_job_history_and_mainline_attempts_not_native_billable_calls', not_started_calls: calls.length - started.length,
    missing_usage_calls: started.filter(call => call.usage_status !== 'RECORDED').length,
    unknown_model_call_count_lanes: relevant.filter(([, lane]) => lane.model_call_count_status !== 'RECORDED_HISTORY').map(([name]) => name),
    legacy_unmeasured_lanes: relevant.filter(([, lane]) => lane.legacy_unmeasured).map(([name]) => name),
    in_flight_unmeasured_lanes: relevant.filter(([, lane]) => lane.in_flight_unmeasured).map(([name]) => name),
    incomplete_usage_lanes: relevant.filter(([, lane]) => !lane.usage_complete).map(([name]) => name),
    unpriced_calls: started.length - priced.length, known_cost_usd: cost(started),
    total_cost_usd: allComplete ? Number(sum(priced.map(call => call.cost_usd)).toFixed(6)) : null,
    known_model_duration_ms: sum(started.map(call => call.duration_ms ?? 0)),
    known_provider_model_duration_ms: sum(started.filter(call => call.duration_basis === 'provider_model').map(call => call.duration_ms ?? 0)),
    known_parent_model_attempt_duration_ms: sum(started.filter(call => call.duration_basis === 'parent_model_attempt').map(call => call.duration_ms ?? 0)),
    pipeline_wall_duration_ms: null, waiting_duration_ms: null, native_app_model_duration_ms: null,
    duration_missing_calls: started.filter(call => call.duration_ms === null).length,
    known_tokens: { claude_prompt_including_cache: sum(started.filter(call => call.provider === 'claude').map(call => call.prompt_tokens_including_cache ?? 0)),
      claude_output: sum(started.filter(call => call.provider === 'claude').map(call => call.output_tokens ?? 0)),
      codex_total: sum(started.filter(call => call.provider === 'codex').map(call => call.total_tokens ?? 0)) },
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const episode = process.argv[2]
  if (!episode || process.argv.length !== 3) {
    console.error('Usage: node tools/report-podcast-production-cost.mjs ep<N>'); process.exitCode = 2
  } else {
    try { console.log(JSON.stringify(productionCost(ROOT, episode), null, 2)) }
    catch (error) { console.error(error.message); process.exitCode = 1 }
  }
}
