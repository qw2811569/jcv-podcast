#!/usr/bin/env node
// Consumer for the official sector total-return relay baseline.
// Reads loadInput() + spec.json, runs the engine, and writes the four result artifacts.
// Deterministic: no clock, no network, no external package. Same inputs -> byte-identical
// official-summary.json / official-rows.jsonl.gz / official-report.md.
// Rule provenance: .tmp/strategy-evidence-20260908/implementation-plan.md Round 3 contract,
// Round 4 sign-off, Round 5 root rulings on F1-F7 / C1 (paired denominators) / C2 (non-independence).

import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { loadInput } from './input.mjs'
import { evaluate } from './engine.mjs'
import { assertContract } from './contract.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))

const ALL_SCOPES = ['twse', 'tpex', 'pooled']
const MARKETS = ['twse', 'tpex']
const STRATEGIES = ['leader', 'sticky']
const VIEWS = ['all_updates', 'handoffs_only', 'nonoverlap_anchors']
const HANDOFF_ACTIONS = ['start', 'switch']
const PRIMARY_HORIZON = 60
const DIAGNOSTIC_HORIZON = 20
const HASHED_FILES = ['spec.json', 'contract.mjs', 'contract.test.mjs', 'collect.mjs', 'collect.test.mjs', 'input.mjs', 'input.test.mjs', 'engine.mjs', 'engine.test.mjs', 'run.mjs', 'run.test.mjs', 'execution-notes.md']
const ARTIFACTS = ['official-summary.json', 'official-rows.jsonl.gz', 'official-report.md']

const SCOPE_LABEL = { twse: '上市大類（TWSE）', tpex: '上櫃大類（TPEx）', pooled: '雙市場桶（pooled）' }
const VIEW_LABEL = {
  all_updates: '全部更新',
  handoffs_only: '新主線與接棒事件',
  nonoverlap_anchors: '非重疊評分窗',
}
const STRATEGY_LABEL = { leader: 'leader（純動能榜首）', sticky: 'sticky（前三內續抱）' }

export const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex')

// ---------------------------------------------------------------- scope gating

// pooled is a distinct result only when more than one market is actually present.
// With a single market its buckets are literally that market's buckets under another name,
// so publishing it would be the same 45 checkpoints counted twice.
export function publishableScopes(availableScopes) {
  if (!Array.isArray(availableScopes) || !availableScopes.length) throw Error('NO_AVAILABLE_SCOPE')
  const markets = MARKETS.filter(market => availableScopes.includes(market))
  if (!markets.length) throw Error('NO_MARKET_SCOPE')
  const scopes = [...markets]
  if (markets.length > 1 && availableScopes.includes('pooled')) scopes.push('pooled')
  return scopes
}

export function withheldScopes(availableScopes, published) {
  return ALL_SCOPES.filter(scope => !published.includes(scope)).map(scope => ({
    scope,
    scope_label: SCOPE_LABEL[scope],
    reason: scope === 'pooled' && !availableScopes.includes('pooled')
      ? '只有一個市場可用時，pooled 的桶集合等於該市場本身，不是第三組獨立結果'
      : '來源缺該市場的原始日報，input.available_scopes 未列入',
  }))
}

// A published scope must carry actual measured pools. An all-empty pool would surface as a
// long run of "cash" rows that read like a flat strategy result; missing data is not a decision.
export function assertScopeEvidence(rows, scopes) {
  for (const scope of scopes) {
    const scopeRows = rows.filter(row => row.scope === scope)
    if (!scopeRows.length) throw Error(`SCOPE_WITHOUT_ROWS ${scope}`)
    if (!scopeRows.some(row => row.pool_n > 0)) throw Error(`SCOPE_WITHOUT_POOL ${scope}`)
    const emptyPoolCash = scopeRows.filter(row => row.cash_reason === 'empty_pool')
    if (emptyPoolCash.length) throw Error(`MISSING_DATA_PRESENTED_AS_CASH ${scope} ${emptyPoolCash.length}`)
  }
}

// ---------------------------------------------------------------- group accounting

// Independent re-derivation of each summary group's membership. It must agree with the engine,
// otherwise one of the two is silently filtering rows.
export function rowsInGroup(rows, { scope, strategy, horizon, slice, view }) {
  return rows.filter(row =>
    row.scope === scope &&
    row.strategy === strategy &&
    row.horizon === horizon &&
    (slice === 'all' || row.slice === slice) &&
    (view === 'all_updates' ? true : view === 'handoffs_only' ? HANDOFF_ACTIONS.includes(row.action) : row.nonoverlap_anchor === true))
}

export function statusCounts(groupRows) {
  const counts = { settled: 0, pending: 0, unresolved: 0, cash: 0 }
  for (const row of groupRows) {
    if (!Object.hasOwn(counts, row.status)) throw Error(`UNKNOWN_STATUS ${row.status}`)
    counts[row.status] += 1
  }
  return counts
}

// hit_rate denominator is settled only. pending (window not finished) and unresolved (a pool
// member has no level at an endpoint) are neither hits nor misses and must never be folded in.
export function auditGroup(group, groupRows) {
  const key = `${group.scope}|${group.strategy}|${group.horizon}|${group.slice}|${group.view}`
  if (groupRows.length !== group.n) throw Error(`GROUP_ROW_COUNT ${key} engine=${group.n} recount=${groupRows.length}`)
  const counts = statusCounts(groupRows)
  for (const status of ['settled', 'pending', 'unresolved', 'cash']) {
    if (counts[status] !== group[status]) throw Error(`GROUP_STATUS_MISMATCH ${key} ${status} engine=${group[status]} recount=${counts[status]}`)
  }
  const total = counts.settled + counts.pending + counts.unresolved + counts.cash
  if (total !== group.n) throw Error(`STATUS_PARTITION ${key} ${total} !== ${group.n}`)
  const settledRows = groupRows.filter(row => row.status === 'settled')
  const hits = settledRows.filter(row => row.hit === true).length
  if (hits !== group.hits) throw Error(`GROUP_HITS_MISMATCH ${key} engine=${group.hits} recount=${hits}`)
  if (settledRows.some(row => row.hit == null)) throw Error(`SETTLED_WITHOUT_VERDICT ${key}`)
  if (groupRows.some(row => row.status !== 'settled' && row.hit != null)) throw Error(`UNSETTLED_WITH_VERDICT ${key}`)
  const expectedRate = counts.settled ? hits / counts.settled : null
  if (expectedRate == null ? group.hit_rate != null : Math.abs(group.hit_rate - expectedRate) > 1e-6) {
    throw Error(`HIT_RATE_DENOMINATOR ${key} engine=${group.hit_rate} settled-only=${expectedRate}`)
  }
  return { counts, hits, hit_rate: expectedRate }
}

const mean = values => (values.length ? values.reduce((total, value) => total + value, 0) / values.length : null)

function median(values) {
  if (!values.length) return null
  const sorted = [...values].sort((left, right) => left - right)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
}

const round = (value, digits = 6) => (value == null || !Number.isFinite(value) ? null : Number(value.toFixed(digits)))

// C1: the engine's mean_benchmark_return_pct averages every row that has a benchmark value,
// including cash rows that carry no position return. Subtracting the two engine means mixes
// denominators. Everything published here is paired: the same rows on both sides.
export function pairedStats(groupRows) {
  const paired = groupRows.filter(row => row.return_pct != null && row.benchmark_return_pct != null)
  const benchmarkOnly = groupRows.filter(row => row.benchmark_return_pct != null && row.return_pct == null)
  const returns = paired.map(row => row.return_pct)
  const benchmarks = paired.map(row => row.benchmark_return_pct)
  const excess = paired.map(row => row.return_pct - row.benchmark_return_pct)
  const stats = {
    return_n: paired.length,
    excess_n: paired.length,
    benchmark_rows_n: paired.length + benchmarkOnly.length,
    unpaired_benchmark_rows: benchmarkOnly.length,
    mean_return_pct: round(mean(returns)),
    median_return_pct: round(median(returns)),
    mean_benchmark_return_pct: round(mean(benchmarks)),
    median_benchmark_return_pct: round(median(benchmarks)),
    mean_excess_pp: round(mean(excess)),
    median_excess_pp: round(median(excess)),
  }
  if (stats.return_n) {
    const identity = stats.mean_return_pct - stats.mean_benchmark_return_pct - stats.mean_excess_pp
    if (Math.abs(identity) > 1e-4) throw Error(`UNPAIRED_MEANS ${identity}`)
  }
  return stats
}

// ---------------------------------------------------------------- result assembly

function poolProfile(rows, scope) {
  const perCheckpoint = new Map()
  for (const row of rows) {
    if (row.scope !== scope) continue
    perCheckpoint.set(row.checkpoint, row.pool_n)
  }
  const sizes = [...perCheckpoint.values()]
  return {
    scope,
    checkpoints: sizes.length,
    pool_n_min: sizes.length ? Math.min(...sizes) : null,
    pool_n_max: sizes.length ? Math.max(...sizes) : null,
    pool_n_first: sizes.length ? sizes[0] : null,
    pool_n_last: sizes.length ? sizes.at(-1) : null,
    distinct_pool_n: [...new Set(sizes)].sort((left, right) => left - right),
  }
}

export function enrichRow(row, nameById) {
  const named = ids => (ids == null ? null : ids.map(id => nameById.get(id) ?? id))
  const detail = entries => (entries == null ? null : entries.map(entry => ({ ...entry, name: nameById.get(entry.id) ?? null })))
  return {
    ...row,
    selected_name: row.selected_id == null ? null : nameById.get(row.selected_id) ?? row.selected_name,
    signal_top3_names: named(row.signal_top3),
    signal_top3_detail: detail(row.signal_top3_detail),
    future_top3_names: named(row.future_top3),
    future_top3_detail: detail(row.future_top3_detail),
  }
}

// evaluation.meta counts every scope the engine walked, including the ones scope gating
// withholds. Shipping it unchanged makes meta a second, wrong answer to "how many rows are in
// this file" (540 walked vs the 180 actually published), so the published count owns the
// `rows` key and the pre-filter count gets its own name.
export function publishedMeta({ meta, publishedRowsN, published, withheld, availableScopes, sourceGapsN }) {
  if (!Number.isInteger(publishedRowsN) || publishedRowsN < 0) throw Error('PUBLISHED_ROWS_N_INVALID')
  if (!Number.isInteger(meta.rows) || meta.rows < publishedRowsN) throw Error('EVALUATED_ROWS_BELOW_PUBLISHED')
  return {
    ...meta,
    rows: publishedRowsN,
    evaluated_rows_before_scope_filter: meta.rows,
    published_scopes: published,
    withheld_scopes: withheld.map(entry => entry.scope),
    source_coverage_status: {
      available_scopes: availableScopes,
      markets_available: MARKETS.filter(market => availableScopes.includes(market)),
      markets_declared: MARKETS,
      source_gaps_n: sourceGapsN,
      status: withheld.length ? 'PARTIAL_SOURCE_COVERAGE' : 'FULL_SOURCE_COVERAGE',
    },
  }
}

export function buildResult({ input, evaluation, spec }) {
  // The declaration must not drift from the hard-coded engine rules on the way to a receipt.
  assertContract(spec, input)
  const availableScopes = input.available_scopes
  const published = publishableScopes(availableScopes)
  const withheld = withheldScopes(availableScopes, published)
  const rows = evaluation.rows.filter(row => published.includes(row.scope))
  assertScopeEvidence(rows, published)

  const nameById = new Map(input.series.map(series => [series.id, series.name]))
  const enriched = rows.map(row => enrichRow(row, nameById))

  const groups = evaluation.summary
    .filter(group => published.includes(group.scope))
    .map(group => {
      const groupRows = rowsInGroup(rows, group)
      const audit = auditGroup(group, groupRows)
      return { ...group, hit_rate: round(audit.hit_rate), paired: pairedStats(groupRows) }
    })
  if (!groups.length) throw Error('NO_PUBLISHED_GROUP')

  const latest = evaluation.latest && {
    ...evaluation.latest,
    scopes: evaluation.latest.scopes
      .filter(scope => published.includes(scope.scope))
      .map(scope => ({
        ...scope,
        signal_top3_names: scope.signal_top3.map(id => nameById.get(id) ?? id),
        signal_top3_detail: scope.signal_top3_detail.map(entry => ({ ...entry, name: nameById.get(entry.id) ?? null })),
        strategies: scope.strategies.map(strategy => ({ ...strategy, selected_name: strategy.selected_id == null ? null : nameById.get(strategy.selected_id) ?? strategy.selected_name })),
      })),
  }

  const checkpoints = [...new Set(rows.map(row => row.checkpoint))].sort((left, right) => left - right)
  const byCheckpoint = new Map(rows.map(row => [row.checkpoint, row]))
  const gaps = input.source_gaps ?? []
  const gapsByMarket = {}
  for (const gap of gaps) gapsByMarket[gap.market] = (gapsByMarket[gap.market] ?? 0) + 1
  const gapReasons = [...new Set(gaps.map(gap => gap.reason))].sort()

  return {
    schema_version: 1,
    study_id: spec.study_id,
    spec_status: spec.status,
    conclusion_status: evaluation.meta.conclusion_status,
    six_chain_target_gate: evaluation.meta.six_chain_target_gate,
    user_target: spec.user_target,
    user_target_validated: spec.user_target_validated === true,
    baseline_scope: spec.baseline_scope,
    published_scopes: published,
    withheld_scopes: withheld,
    available_scopes: availableScopes,
    data: {
      calendar_sessions: input.dates.length,
      calendar_start_label: dateLabelOf(input.dates[0]),
      calendar_end_label: dateLabelOf(input.dates.at(-1)),
      series_n: input.series.length,
      series: input.series.map(series => ({ id: series.id, name: series.name, market: series.market })),
      series_coverage: seriesCoverage(input),
      source_packets: input.manifest.records.length,
      source_gaps_n: gaps.length,
      source_gaps_by_market: gapsByMarket,
      source_gap_reasons: gapReasons,
      audit_cells: input.audit.length,
      audit_by_series: auditBySeries(input.audit),
      benchmark_cross_check: input.benchmark_cross_check,
    },
    checkpoints: {
      n: checkpoints.length,
      step_sessions: evaluation.meta.checkpoint_stride_sessions,
      first_label: checkpoints.length ? byCheckpoint.get(checkpoints[0]).decision_date_label : null,
      last_label: checkpoints.length ? byCheckpoint.get(checkpoints.at(-1)).decision_date_label : null,
      last_is_as_of_calendar_end: checkpoints.length
        ? byCheckpoint.get(checkpoints.at(-1)).decision_date === input.dates.at(-1)
        : null,
      nonoverlap_anchor_counts: Object.fromEntries(evaluation.meta.horizons.map(horizon => [
        `h${horizon}`,
        new Set(rows.filter(row => row.horizon === horizon && row.nonoverlap_anchor).map(row => row.checkpoint)).size,
      ])),
    },
    pools: published.map(scope => poolProfile(rows, scope)),
    groups,
    latest,
    meta: publishedMeta({
      meta: evaluation.meta,
      publishedRowsN: enriched.length,
      published,
      withheld,
      availableScopes,
      sourceGapsN: gaps.length,
    }),
    rows_n: enriched.length,
    rows: enriched,
  }
}

// A series shorter than the calendar is either a late listing or a fetch hole. The report has to
// show which, because a short series silently changes pool_n and never appears in the audit list
// (audit only records cells that were present but unreadable).
export function seriesCoverage(input) {
  const total = input.dates.length
  return input.series
    .map(series => {
      const days = Object.keys(series.values).sort()
      return {
        id: series.id,
        name: series.name,
        sessions: days.length,
        calendar_sessions: total,
        covers_full_calendar: days.length === total,
        first_label: days.length ? dateLabelOf(days[0]) : null,
        last_label: days.length ? dateLabelOf(days.at(-1)) : null,
        contiguous: days.length === input.dates.filter(date => date >= days[0] && date <= days.at(-1)).length,
      }
    })
    .filter(entry => !entry.covers_full_calendar)
}

function auditBySeries(audit) {
  const counts = {}
  for (const entry of audit) {
    const key = `${entry.market}:${entry.name}`
    counts[key] = (counts[key] ?? 0) + 1
  }
  return counts
}

function dateLabelOf(value) {
  const parsed = new Date(`${value}T00:00:00Z`)
  return `${value}(${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][parsed.getUTCDay()]})`
}

// ---------------------------------------------------------------- report

const dash = '—'
const fmtPct = (value, digits = 2) => (value == null ? dash : `${value.toFixed(digits)}%`)
const fmtPp = value => (value == null ? dash : `${value >= 0 ? '+' : ''}${value.toFixed(2)} pp`)
const fmtRate = value => (value == null ? dash : `${(value * 100).toFixed(1)}%`)
const fmtNum = value => (value == null ? dash : String(value))

function groupOf(groups, selector) {
  const found = groups.find(group =>
    group.scope === selector.scope &&
    group.strategy === selector.strategy &&
    group.horizon === selector.horizon &&
    group.slice === selector.slice &&
    group.view === selector.view)
  if (!found) throw Error(`GROUP_NOT_FOUND ${JSON.stringify(selector)}`)
  if (found.horizon !== selector.horizon) throw Error(`GROUP_HORIZON_MISMATCH ${found.horizon} !== ${selector.horizon}`)
  return found
}

function outcomeTable(result, scope, horizon, slice) {
  const header = [
    '| 範圍 | 視角 | 策略 | n | settled | pending | unresolved | cash | 命中 | 命中率(settled) | 隨機3/N | 配對n | 平均報酬 | 平均大盤 | 平均超額 | 中位超額 | 前三覆蓋 |',
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |',
  ]
  const lines = []
  for (const view of VIEWS) {
    for (const strategy of STRATEGIES) {
      const group = groupOf(result.groups, { scope, strategy, horizon, slice, view })
      if (group.horizon !== horizon || group.view !== view || group.slice !== slice) throw Error(`OUTCOME_TABLE_MISMATCH ${group.horizon}/${group.view}/${group.slice}`)
      lines.push(`| ${group.scope} | ${VIEW_LABEL[view]} | ${strategy} | ${group.n} | ${group.settled} | ${group.pending} | ${group.unresolved} | ${group.cash} | ${group.hits} | ${fmtRate(group.hit_rate)} | ${fmtRate(group.random_single_pick_top3_rate)} | ${group.paired.return_n} | ${fmtPct(group.paired.mean_return_pct)} | ${fmtPct(group.paired.mean_benchmark_return_pct)} | ${fmtPp(group.paired.mean_excess_pp)} | ${fmtPp(group.paired.median_excess_pp)} | ${fmtRate(group.mean_top3_coverage)} |`)
    }
  }
  return [...header, ...lines].join('\n')
}

function sliceTable(result, scope) {
  const header = [
    '| 範圍 | 評分窗 | 策略 | 時間切分 | n | settled | 命中 | 命中率(settled) | 配對n | 平均報酬 | 平均大盤 | 平均超額 |',
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |',
  ]
  const lines = []
  for (const horizon of [PRIMARY_HORIZON, DIAGNOSTIC_HORIZON]) {
    for (const strategy of STRATEGIES) {
      for (const slice of ['all', 'validation_2025_on']) {
        const group = groupOf(result.groups, { scope, strategy, horizon, slice, view: 'all_updates' })
        // The label comes from the loop, the numbers from the group: a mismatch is a swapped horizon.
        if (group.horizon !== horizon) throw Error(`SLICE_HORIZON_MISMATCH ${group.horizon} !== ${horizon}`)
        const label = slice === 'all' ? '全期' : '2025 起（後段，回溯非盲測）'
        lines.push(`| ${group.scope} | ${horizon} 日 | ${strategy} | ${label} | ${group.n} | ${group.settled} | ${group.hits} | ${fmtRate(group.hit_rate)} | ${group.paired.return_n} | ${fmtPct(group.paired.mean_return_pct)} | ${fmtPct(group.paired.mean_benchmark_return_pct)} | ${fmtPp(group.paired.mean_excess_pp)} |`)
      }
    }
  }
  return [...header, ...lines].join('\n')
}

function regimeTables(result, scope) {
  const parts = []
  for (const kind of ['trend', 'trend_vol']) {
    const header = [
      `| 範圍 | 策略 | ${kind === 'trend' ? '單軸趨勢' : '2×2 趨勢×波動'} | n | settled | 命中 | 命中率(settled) |`,
      '| --- | --- | --- | --- | --- | --- | --- |',
    ]
    const lines = []
    for (const strategy of STRATEGIES) {
      const group = groupOf(result.groups, { scope, strategy, horizon: PRIMARY_HORIZON, slice: 'all', view: 'all_updates' })
      for (const cell of group.regime[kind]) {
        // "up|high" would otherwise be read as a column separator by the markdown table.
        lines.push(`| ${group.scope} | ${strategy} | ${cell.label.replace('|', ' × ')} | ${cell.n} | ${cell.settled} | ${cell.hits} | ${fmtRate(cell.hit_rate)} |`)
      }
    }
    parts.push([...header, ...lines].join('\n'))
  }
  return parts
}

function checkpointTable(result, scope, strategy) {
  const header = [
    '| 範圍 | # | 決策日 | 進場日 | 期末日 | 動作 | 選中 | 訊號報酬 | 狀態 | 名次 | 前三 | 報酬 | 大盤 | 超額 | 最大逆風 | 期末前三名單 |',
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |',
  ]
  const lines = result.rows
    .filter(row => row.scope === scope && row.strategy === strategy && row.horizon === PRIMARY_HORIZON)
    .map(row => `| ${row.scope} | ${row.checkpoint} | ${row.decision_date_label} | ${row.entry_date_label ?? dash} | ${row.end_date_label ?? dash} | ${row.action} | ${row.selected_name ?? dash}${row.selected_id ? ` (${row.selected_id})` : ''} | ${fmtPct(row.selected_signal_return_pct)} | ${row.status} | ${fmtNum(row.rank)} | ${row.hit == null ? dash : row.hit ? '是' : '否'} | ${fmtPct(row.return_pct)} | ${fmtPct(row.benchmark_return_pct)} | ${fmtPp(row.excess_pp)} | ${fmtPct(row.max_adverse_pct)} | ${row.future_top3_names ? row.future_top3_names.join('、') : dash} |`)
  return [...header, ...lines].join('\n')
}

function latestBlock(result) {
  if (!result.latest) return '（無 checkpoint）'
  const lines = [`最新 checkpoint #${result.latest.checkpoint}：決策日 **${result.latest.decision_date_label}**，趨勢 ${result.latest.regime.trend ?? dash}、波動 ${result.latest.regime.vol ?? dash}。`]
  for (const scope of result.latest.scopes) {
    lines.push('')
    lines.push(`- ${SCOPE_LABEL[scope.scope]}：pool_n=${scope.pool_n}，訊號前三 ${scope.signal_top3_detail.map(entry => `${entry.name}（${entry.id}，${fmtPct(entry.signal_return_pct)}）`).join('、')}`)
    for (const strategy of scope.strategies) {
      const horizons = strategy.horizons.map(horizon => `H=${horizon.horizon} ${horizon.status}（進場 ${horizon.entry_date_label ?? dash}，期末 ${horizon.end_date_label ?? dash}）`).join('；')
      lines.push(`  - ${strategy.strategy}：${strategy.action} → ${strategy.selected_name ?? '空手'}${strategy.selected_id ? `（${strategy.selected_id}）` : ''}${strategy.cash_reason ? `，理由 ${strategy.cash_reason}` : ''}。${horizons}`)
    }
  }
  return lines.join('\n')
}

export function renderReport(result) {
  // Tables and narrative below are verified for TPEx only. Do not silently omit
  // additional scopes if upstream evidence later makes TWSE or pooled available.
  if (!Array.isArray(result.published_scopes) || result.published_scopes.length !== 1 || result.published_scopes[0] !== 'tpex') {
    throw Error('REPORT_SCOPE_NOT_IMPLEMENTED')
  }
  const [scope] = result.published_scopes
  const primary = groupOf(result.groups, { scope, strategy: 'leader', horizon: PRIMARY_HORIZON, slice: 'all', view: 'all_updates' })
  const pool = result.pools.find(entry => entry.scope === scope)
  const cross = result.data.benchmark_cross_check
  const crossShare = cross.total_sessions ? (cross.n / cross.total_sessions) * 100 : null
  const [trendTable, trendVolTable] = regimeTables(result, scope)

  return `# 官方大類接棒 baseline 結果報告

研究代號：\`${result.study_id}\`。結論型態：**${result.conclusion_status}**。使用者六鏈全市場命題 gate：**${result.six_chain_target_gate}**。

> 本報告只交付 **${result.published_scopes.map(entry => SCOPE_LABEL[entry]).join('、')}** 的接棒 baseline。使用者原命題「${result.user_target}」**未驗證**（\`user_target_validated=${result.user_target_validated}\`），下面任何數字都不得被讀成該命題的成績。

## 1. 這份報告回答得了什麼、回答不了什麼

回答得了：官方上櫃大類報酬指數之間，「用前 60 個交易日動能挑出的族群，之後 60 個交易日期末是否落在同一池的前三」有多常發生，以及它相對大盤報酬指數的位置。

回答不了：

- **細產業（六條教材鏈）**。本次已取得來源尚缺可核實的歷史細分類，用今天的分類回測過去等於用後來才貼上的標籤選股。gate 維持 \`${result.six_chain_target_gate}\`。
- **語意／產業邏輯是否增加價值**。已查範圍內無符合原定 60 日全市場前三且已成熟的事前封存樣本可評分，因此完全未測。
- **交易成績**。這裡沒有成本、沒有部位規模、沒有 NAV。「命中率」是「選中的族群指數期末排進前三」的比率，**不是股票策略勝率、不是報酬勝率**。

## 2. 範圍與缺料（先講限制再看數字）

- 可用範圍：\`${result.available_scopes.join('、')}\`；實際發布：\`${result.published_scopes.join('、')}\`。
- 未發布範圍：
${result.withheld_scopes.map(entry => `  - \`${entry.scope}\`（${entry.scope_label}）：${entry.reason}`).join('\n')}
- 來源缺口 ${result.data.source_gaps_n} 筆${Object.entries(result.data.source_gaps_by_market).map(([market, count]) => `（${market} ${count} 筆）`).join('')}，原因：${result.data.source_gap_reasons.join('、')}。官方 TWSE 日報在本輪被安全機制擋下後即停止抓取，**沒有繞過**。
- 共同交易日曆 ${result.data.calendar_sessions} 個交易日，${result.data.calendar_start_label} ~ ${result.data.calendar_end_label}。
- 原件封包 ${result.data.source_packets} 份，逐份 SHA-256 記在 \`official-receipt.json\`。
- 壞格（可讀但不是有效指數值）${result.data.audit_cells} 筆${result.data.audit_cells ? `：${JSON.stringify(result.data.audit_by_series)}` : '——本輪來源實測沒有壞格'}。
- 官方原件與供應商轉載的一致性核對（同源）：**${cross.n} / ${cross.total_sessions} 個交易日（${crossShare == null ? dash : crossShare.toFixed(1)}%）**，最大差 ${cross.max_difference}。供應商的報酬指數轉載自同一份交易所原件，數值相同只排除取錯日期、取錯指標、版本不同與傳輸損毀，**不是兩次獨立的經濟觀測**。其餘 ${cross.total_sessions - cross.n} 個交易日**連這層同源核對都沒有**，一律不得寫成「基準已交叉驗證」。核對區間 ${cross.first ? dateLabelOf(cross.first.date) : dash} ~ ${cross.last ? dateLabelOf(cross.last.date) : dash}。
- 母體大小（pool_n）：${pool.pool_n_min} ~ ${pool.pool_n_max}，第一個 checkpoint ${pool.pool_n_first}、最後一個 ${pool.pool_n_last}；出現過的值 ${pool.distinct_pool_n.join('、')}。母體是動態的：新類要滿 61 筆連續指數值才進池，停編者不縮分母。
- 指數序列 ${result.data.series_n} 條，其中 ${result.data.series_n - result.data.series_coverage.length} 條涵蓋整份日曆。未涵蓋整份日曆者：
${result.data.series_coverage.length ? result.data.series_coverage.map(entry => `  - ${entry.name}（${entry.id}）${entry.sessions} / ${entry.calendar_sessions} 個交易日，${entry.first_label} ~ ${entry.last_label}，區間內${entry.contiguous ? '連續無缺口（＝新增類股，不是抓取缺料）' : '**有缺口**，需先查來源再讀下面的數字'}`).join('\n') : '  - 無'}

## 3. checkpoint 與時間軸

- 共 ${result.checkpoints.n} 個 checkpoint，每 ${result.checkpoints.step_sessions} 個交易日一筆，${result.checkpoints.first_label} ~ ${result.checkpoints.last_label}。
- **最新一筆決策日是 ${result.checkpoints.last_label}，不是資料截止日 ${result.data.calendar_end_label}。** 兩者差在 checkpoint 落點，別把報告讀成「截至資料最後一天的判斷」。
- 非重疊評分窗（anchor）數：H=60 → ${result.checkpoints.nonoverlap_anchor_counts.h60} 筆（每第三個 checkpoint）；H=20 → ${result.checkpoints.nonoverlap_anchor_counts.h20} 筆（checkpoint 間距 20 個交易日、H=20 窗只共用邊界點，本來就不共享任何一段報酬區間）。

## 4. 主結果：60 個交易日評分窗（全期）

${outcomeTable(result, scope, PRIMARY_HORIZON, 'all')}

「隨機3/N」是每期 \`top3_k / pool_n\` 的平均，代表「隨機押一個族群，期末落在前三」的機械對照值。**它是對照刻度，不是顯著性檢定**；本報告不做任何信賴區間或 p 值。

三個視角互相不獨立：\`全部更新\` 相鄰 checkpoint 的 60 日評分窗互相重疊（間距 20 個交易日 vs 60 日窗），\`新主線與接棒事件\` 是它的子集。只有 \`非重疊評分窗\` 的各筆之間不共享報酬區間，**但仍不是獨立樣本**——同一市場、鄰近期間的環境高度相關，族群成分之間也有共同的經濟暴露。

## 5. 診斷用：20 個交易日評分窗（全期）

${outcomeTable(result, scope, DIAGNOSTIC_HORIZON, 'all')}

20 日只看早期表態，**不得拿來取代 60 日主窗的結論**，也不得事後擇優。

## 6. 時間切分：全期 vs 2025 起

${sliceTable(result, scope)}

規則是在看過本輪結果之前寫進 \`spec.json\` 的，但整份研究是**回溯**執行：規則沒有在 2023 年就對外登錄，因此 2025 起的後段只能稱 temporal validation slice，**不是模型沒看過未來的盲測**。

## 7. 環境分層（描述性，逐格列 n）

單軸趨勢（大盤報酬指數收盤 vs 截至當期 120 筆均值）：

${trendTable}

2×2 趨勢×波動（波動＝當期 20 日 log-return 樣本標準差 vs 先前 252 筆 20 日波動中位數，中位數不含當期）：

${trendVolTable}

每格直接列 n 與 settled，本報告不設任何「樣本足夠」的門檻旗標，也不從任何一格導出結論；格內筆數少到只有個位數時，命中率就是幾筆的比值，不要當成該環境的性質。

## 8. 現況

${latestBlock(result)}

## 9. 逐 checkpoint 明細（H=${PRIMARY_HORIZON}，可追查）

leader：

${checkpointTable(result, scope, 'leader')}

sticky：

${checkpointTable(result, scope, 'sticky')}

完整每期未來前三名單（含 20 日窗、含 pool 全名單）在 \`official-rows.jsonl.gz\`，每列一筆 \`scope × checkpoint × strategy × horizon\`。

## 10. 分母誠實（C1）

引擎的 \`mean_benchmark_return_pct\` 涵蓋所有有大盤值的列，**包含空手列**；而 \`mean_return_pct\` 只涵蓋有部位報酬的列。兩者分母不同，**相減沒有意義**。本報告所有「平均報酬 / 平均大盤 / 平均超額」欄都取自 \`paired\` 區塊：同一批列同時提供兩邊的值，\`return_n = excess_n\`。各組的未配對大盤列數（空手但仍給大盤值）記在 \`official-summary.json\` 的 \`groups[].paired.unpaired_benchmark_rows\`。

## 11. 統計誠實（C2）

- \`pending\`（評分窗還沒走完）與 \`unresolved\`（池中有成員在端點沒有指數值）**既不是命中也不是未命中**，一律不進命中率分母；分母只有 \`settled\`。四種狀態相加恆等於 n，這條有 gate 擋著。
- \`unresolved\` 不縮母體：停編或缺值的成員照樣留在 \`pool_n\` 裡。刪掉它們會讓分母變小、命中率虛高。
- 重疊窗不做 IID 推論：全報告沒有信賴區間、沒有 p 值、沒有顯著性宣稱。

## 12. 尚未驗證（明確列出，不含糊）

1. **六條細產業鏈**：本次已取得來源尚缺可核實的歷史細分類，本輪連測都沒測。gate = \`${result.six_chain_target_gate}\`。
2. **語意／產業邏輯策略**：已查範圍內無符合原定 60 日全市場前三且已成熟的事前封存樣本，因此「語意增益」完全未測；今天重讀舊新聞只能算歷史重建。
3. **上市（TWSE）大類**：原始日報缺 ${result.data.source_gaps_by_market.twse ?? 0} 天，跑不出來。
4. **雙市場 pooled**：只有單一市場可用時，它不是第三組獨立結果。
5. **交易可行性**：沒有成本、沒有流動性、沒有可交易標的映射、沒有 NAV。
6. **母體正當性的外部條件**：父子類重疊、成分股重疊、指數編製規則變動，本引擎看不到；它只吃指數序列。

## 13. 可重跑

\`\`\`
node run.mjs
\`\`\`

無網路、無時鐘、無外部套件。相同輸入產生逐位元相同的 \`official-summary.json\` / \`official-rows.jsonl.gz\` / \`official-report.md\`。輸入與輸出的 SHA-256 全部記在 \`official-receipt.json\`；那份收據證明的是「這些輸出由這些輸入產生」，**不是「規則在看到結果之前就已對外登錄」**——本研究是回溯描述性研究。

規則全文見 \`official-summary.json\` 的 \`meta.rules\`；規格契約見 \`spec.json\`（SHA 記在收據）。
`
}

// ---------------------------------------------------------------- receipt

export function sourceDigest(records) {
  if (!Array.isArray(records) || !records.length) throw Error('NO_SOURCE_RECORDS')
  const lines = records.map(record => {
    if (!record.file || typeof record.sha256_raw !== 'string' || !Number.isInteger(record.bytes_raw)) {
      throw Error(`INCOMPLETE_SOURCE_RECORD ${record.file ?? '(no file)'}`)
    }
    return `${record.file} ${record.sha256_raw} ${record.bytes_raw}`
  })
  const sorted = [...lines].sort()
  if (new Set(records.map(record => record.file)).size !== records.length) throw Error('DUPLICATE_SOURCE_RECORD')
  return { n: records.length, digest: sha(Buffer.from(`${sorted.join('\n')}\n`, 'utf8')) }
}

export function buildReceipt({ result, input, codeHashes, artifactHashes, environment }) {
  const sources = sourceDigest(input.manifest.records)
  if (sources.n !== input.manifest.records.length) throw Error('SOURCE_COUNT_MISMATCH')
  for (const name of ARTIFACTS) if (!artifactHashes[name]) throw Error(`ARTIFACT_HASH_MISSING ${name}`)
  for (const name of HASHED_FILES) if (!codeHashes[name]) throw Error(`CODE_HASH_MISSING ${name}`)
  return {
    schema_version: 1,
    study_id: result.study_id,
    conclusion_status: result.conclusion_status,
    six_chain_target_gate: result.six_chain_target_gate,
    provenance_caveat: '執行時計算的 hash 證明「這些輸出由這些輸入產生」，不是「規則在看到結果前已對外登錄」。本研究為回溯描述性研究。',
    inputs: {
      manifest_sha256: input.manifest_sha256,
      source_packets_n: sources.n,
      source_packets_digest: sources.digest,
      source_packets: input.manifest.records.map(record => ({ file: record.file, sha256_raw: record.sha256_raw, bytes_raw: record.bytes_raw })),
      code: codeHashes,
    },
    outputs: artifactHashes,
    published_scopes: result.published_scopes,
    withheld_scopes: result.withheld_scopes.map(entry => entry.scope),
    rows_n: result.rows_n,
    checkpoints_n: result.checkpoints.n,
    environment,
  }
}

// ---------------------------------------------------------------- CLI

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'))
}

export function main({ directory = here, dataDirectory, outputDirectory } = {}) {
  const dataDir = dataDirectory ?? path.join(directory, 'data')
  const outDir = outputDirectory ?? path.join(directory, 'results')
  const spec = readJson(path.join(directory, 'spec.json'))
  const input = loadInput(dataDir)
  assertContract(spec, input)
  const evaluation = evaluate({
    dates: input.dates,
    benchmark: input.benchmark,
    series: input.series,
    evaluationStart: spec.evaluation_start,
  })
  const result = buildResult({ input, evaluation, spec })
  const report = renderReport(result)

  const { rows, ...summary } = result
  const summaryBytes = Buffer.from(`${JSON.stringify(summary, null, 2)}\n`, 'utf8')
  const rowsBytes = zlib.gzipSync(Buffer.from(`${rows.map(row => JSON.stringify(row)).join('\n')}\n`, 'utf8'), { level: 9 })
  const reportBytes = Buffer.from(report, 'utf8')

  // Hash every source file and build the receipt BEFORE any write. A missing hashed file used
  // to throw after the three artifacts had already landed, leaving a fresh half-written result
  // set on disk with no receipt attesting to it.
  const codeHashes = Object.fromEntries(HASHED_FILES.map(name => [name, sha(fs.readFileSync(path.join(directory, name)))]))
  const artifactHashes = {
    'official-summary.json': sha(summaryBytes),
    'official-rows.jsonl.gz': sha(rowsBytes),
    'official-report.md': sha(reportBytes),
  }
  const receipt = buildReceipt({
    result,
    input,
    codeHashes,
    artifactHashes,
    environment: { node: process.version, platform: process.platform, arch: process.arch },
  })
  const receiptBytes = Buffer.from(`${JSON.stringify(receipt, null, 2)}\n`, 'utf8')

  fs.mkdirSync(outDir, { recursive: true })
  fs.writeFileSync(path.join(outDir, 'official-summary.json'), summaryBytes)
  fs.writeFileSync(path.join(outDir, 'official-rows.jsonl.gz'), rowsBytes)
  fs.writeFileSync(path.join(outDir, 'official-report.md'), reportBytes)
  fs.writeFileSync(path.join(outDir, 'official-receipt.json'), receiptBytes)
  return { result, report, receipt, outputDirectory: outDir }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2)
  const flag = name => {
    const index = args.indexOf(name)
    return index >= 0 ? args[index + 1] : undefined
  }
  const { result, receipt, outputDirectory } = main({ dataDirectory: flag('--data'), outputDirectory: flag('--out') })
  process.stdout.write([
    `published_scopes ${result.published_scopes.join(',')}`,
    `checkpoints ${result.checkpoints.n} (${result.checkpoints.first_label} ~ ${result.checkpoints.last_label})`,
    `rows ${result.rows_n}`,
    `conclusion ${result.conclusion_status} / six_chain ${result.six_chain_target_gate}`,
    `sources ${receipt.inputs.source_packets_n} packets digest ${receipt.inputs.source_packets_digest.slice(0, 16)}`,
    `out ${outputDirectory}`,
    '',
  ].join('\n'))
}
