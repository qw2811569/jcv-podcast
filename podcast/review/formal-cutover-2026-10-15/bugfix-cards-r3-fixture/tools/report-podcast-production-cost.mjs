#!/usr/bin/env node
// Read existing job receipts only. Missing historical usage is unknown, never zero.
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const LANES = [
  ['author', 'author-jobs'],
  ['delivery', 'delivery-jobs'],
  ['cards', 'card-jobs'],
]
// EP55–57 were written before all three producers persisted usage history.
// Re-running them later cannot retroactively recover earlier paid calls.
const FIRST_COMPLETE_TELEMETRY_EPISODE = 58

function receipt(root, directory, episode) {
  const file = path.join(root, 'data', directory, episode, 'latest.json')
  try { return JSON.parse(fs.readFileSync(file, 'utf8')) }
  catch (error) { if (error.code === 'ENOENT') return null; throw error }
}

function normalizedCalls(lane, state) {
  const history = Array.isArray(state?.model_usage_history) ? state.model_usage_history : []
  return history.map(entry => {
    const usage = entry.usage ?? null
    const duration = lane === 'author' ? usage?.duration_ms : entry.duration_ms
    return {
      label: entry.label ?? (entry.phase ? `author-${entry.phase}` : 'unknown'),
      attempt: entry.attempt ?? null,
      usage_status: String(entry.usage_status ?? usage?.status ?? (usage ? 'RECORDED' : 'UNAVAILABLE')).toUpperCase(),
      duration_ms: Number.isFinite(duration) ? duration : null,
      cost_usd: Number.isFinite(usage?.total_cost_usd) ? usage.total_cost_usd : null,
      provider: lane === 'author' ? 'claude' : usage?.source?.startsWith('codex') ? 'codex' : usage?.source?.startsWith('claude') ? 'claude' : 'unknown',
      prompt_tokens_including_cache: Number.isFinite(usage?.prompt_tokens_including_cache) ? usage.prompt_tokens_including_cache : null,
      output_tokens: Number.isFinite(usage?.output_tokens) ? usage.output_tokens : null,
      total_tokens: Number.isFinite(usage?.total_tokens) ? usage.total_tokens : null,
    }
  })
}

export function productionCost(root, episode) {
  if (!/^ep\d+$/u.test(episode)) throw Error('EPISODE_INVALID')
  const scopedReceipt = receipt(root, 'research-card-jobs', episode)
  const scopedExists = scopedReceipt || ['owner.json','friday-release.jsonl'].some(name=>fs.existsSync(path.join(root,'data/research-card-jobs',episode,name)))
  const fullExists=fs.existsSync(path.join(root,`data/card-jobs/${episode}/full-episode/research-import.json`))
  const activeLanes = [...(scopedExists ? [...LANES, ['research_cards', 'research-card-jobs']] : LANES),...(fullExists ? [['remaining_cards', `card-jobs/${episode}/full-episode/..`]] : [])]
  const lanes = Object.fromEntries(activeLanes.map(([name, directory]) => {
    const state = name==='remaining_cards' ? receipt(root,`card-jobs/${episode}`,'full-episode') : receipt(root, directory, episode)
    const calls = normalizedCalls(name, state)
    const started = calls.filter(call => call.usage_status !== 'NOT_STARTED')
    const priced = started.filter(call => call.cost_usd !== null)
    const priorAttempts = state?.attempts ?? state?.attempt ?? 0
    const attemptNumbers = calls.map(call => call.attempt).filter(Number.isInteger)
    let inheritedAttempts = 0
    let invalidInheritance = false
    if (name === 'research_cards' && (state?.inherited_attempts || state?.legacy_accounting_ref)) {
      try {
        const rel = `data/card-jobs/${episode}/latest.json`
        const ref = state.legacy_accounting_ref
        const raw = fs.readFileSync(path.join(root,rel)), legacy = JSON.parse(raw)
        invalidInheritance = ref?.path !== rel || ref.sha256 !== crypto.createHash('sha256').update(raw).digest('hex')
          || !Number.isInteger(state.inherited_attempts) || state.inherited_attempts < 0
          || state.inherited_attempts !== (legacy.attempts ?? 0)
          || !Array.isArray(legacy.model_usage_history) || legacy.model_usage_history.some(call=>call.usage_status !== 'not_started')
        if (!invalidInheritance) inheritedAttempts = state.inherited_attempts
      } catch { invalidInheritance = true }
    }
    if(name==='remaining_cards') {
      try {
        const file=path.join(root,`data/card-jobs/${episode}/full-episode/research-import.json`),content=fs.readFileSync(file),imported=JSON.parse(content)
        invalidInheritance=state?.research_import_sha256!==crypto.createHash('sha256').update(content).digest('hex')||imported.attempts!==state?.inherited_attempts||imported.receipt.sha256!==crypto.createHash('sha256').update(fs.readFileSync(path.join(root,imported.receipt.path))).digest('hex')
        if(!invalidInheritance)inheritedAttempts=state.inherited_attempts
      }catch{invalidInheritance=true}
    }
    const historyGap = priorAttempts > inheritedAttempts && (calls.length === 0
      || (attemptNumbers.length > 0 && Math.min(...attemptNumbers) > inheritedAttempts + 1))
    return [name, {
      status: state?.status ?? 'NO_RECEIPT',
      // Producer carries this flag across revisions and repair cycles. An
      // array with only new calls cannot prove earlier attempts were free.
      legacy_unmeasured: state !== null && (Number(episode.slice(2)) < FIRST_COMPLETE_TELEMETRY_EPISODE
        || state.model_usage_history_incomplete === true || !Array.isArray(state.model_usage_history) && priorAttempts > 0
        || historyGap || invalidInheritance),
      in_flight_unmeasured: Boolean(state?.pending_model_launch || state?.active_child || (name === 'author' && state?.child && !state.child.finished_at)),
      started_model_calls: started.length,
      missing_usage_calls: started.filter(call => call.usage_status !== 'RECORDED').length,
      known_model_duration_ms: started.reduce((sum, call) => sum + (call.duration_ms ?? 0), 0),
      duration_missing_calls: started.filter(call => call.duration_ms === null).length,
      known_cost_usd: priced.length ? Number(priced.reduce((sum, call) => sum + call.cost_usd, 0).toFixed(6)) : null,
      calls,
    }]
  }))
  const calls = Object.values(lanes).flatMap(lane => lane.calls)
  // attempt+label is not unique: Code repair resets attempt numbering, while
  // every entry in history represents a real invocation and must be kept.
  const startedCalls = calls.filter(call => call.usage_status !== 'NOT_STARTED')
  const pricedCalls = startedCalls.filter(call => call.cost_usd !== null)
  const knownCost = pricedCalls.reduce((sum, call) => sum + call.cost_usd, 0)
  return {
    schema_version: 'podcast-production-cost/v1', episode,
    note: '作者的模型時間來自 Claude CLI，互審／圖卡來自 parent 牆鐘；總和不是錄音 critical path。Codex token 無美元定價，缺 usage 或舊收據不當成零成本。',
    lanes,
    measured_model_calls: startedCalls.length,
    not_started_calls: calls.length - startedCalls.length,
    missing_usage_calls: startedCalls.filter(call => call.usage_status !== 'RECORDED').length,
    legacy_unmeasured_lanes: Object.entries(lanes).filter(([, lane]) => lane.legacy_unmeasured).map(([name]) => name),
    in_flight_unmeasured_lanes: Object.entries(lanes).filter(([, lane]) => lane.in_flight_unmeasured).map(([name]) => name),
    unpriced_calls: startedCalls.length - pricedCalls.length,
    known_cost_usd: pricedCalls.length ? Number(knownCost.toFixed(6)) : null,
    total_cost_usd: startedCalls.every(call => call.cost_usd !== null) && Object.values(lanes).every(lane => !lane.legacy_unmeasured && !lane.in_flight_unmeasured && lane.status !== 'NO_RECEIPT')
      ? Number(knownCost.toFixed(6)) : null,
    known_model_duration_ms: startedCalls.reduce((sum, call) => sum + (call.duration_ms ?? 0), 0),
    duration_missing_calls: startedCalls.filter(call => call.duration_ms === null).length,
    known_tokens: {
      claude_prompt_including_cache: startedCalls.filter(call => call.provider === 'claude').reduce((sum, call) => sum + (call.prompt_tokens_including_cache ?? 0), 0),
      claude_output: startedCalls.filter(call => call.provider === 'claude').reduce((sum, call) => sum + (call.output_tokens ?? 0), 0),
      codex_total: startedCalls.filter(call => call.provider === 'codex').reduce((sum, call) => sum + (call.total_tokens ?? 0), 0),
    },
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const episode = process.argv[2]
  if (!episode || process.argv.length !== 3) {
    console.error('Usage: node tools/report-podcast-production-cost.mjs ep<N>')
    process.exitCode = 2
  } else {
    try { console.log(JSON.stringify(productionCost(ROOT, episode), null, 2)) }
    catch (error) { console.error(error.message); process.exitCode = 1 }
  }
}
