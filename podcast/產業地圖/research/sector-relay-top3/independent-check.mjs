#!/usr/bin/env node
// Codex independent audit. Read-only: no fetch, writes, or engine math helpers.
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import crypto from 'node:crypto'
import assert from 'node:assert/strict'
import {fileURLToPath} from 'node:url'
import {loadInput} from './input.mjs'
import {evaluate} from './engine.mjs'
import {currentContext} from './current-context.mjs'

export function isNonoverlapAnchor(checkpoint, horizon, stride = 20) {
  return checkpoint % Math.ceil(horizon / stride) === 0
}

export function verifyContextArtifact({artifactPath, context, sourceManifestSha256, sourceDirectory}) {
  if (!fs.existsSync(artifactPath)) throw Error(`CURRENT_CONTEXT_ARTIFACT_MISSING ${artifactPath}`)
  const {provenance, ...payload} = JSON.parse(fs.readFileSync(artifactPath))
  assert.deepEqual(payload, context, 'stored current context payload')
  assert.equal(provenance.source_manifest_sha256, sourceManifestSha256)
  for (const [file, hash] of Object.entries(provenance.files)) {
    assert.equal(crypto.createHash('sha256').update(fs.readFileSync(path.join(sourceDirectory, file))).digest('hex'), hash, `stored provenance/${file}`)
  }
}

const here = path.dirname(fileURLToPath(import.meta.url))
// Importing the fixture helpers never reads production artifacts or runs the oracle.
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
const directory = path.join(here, 'data')
const input = loadInput(directory)
const spec = JSON.parse(fs.readFileSync(path.join(here, 'spec.json')))
assert.equal(spec.signal_sessions, 60)
assert.equal(spec.checkpoint_step_sessions, 20)
assert.equal(spec.primary_horizon_sessions, 60)
const actual = evaluate({...input, evaluationStart: spec.evaluation_start})
const manifest = JSON.parse(fs.readFileSync(path.join(directory, 'manifest.json')))
const packet = file => JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(directory, file))))
const provider = packet(manifest.records.find(r => r.file.startsWith('calendar-')).file).data
const dates = provider.map(r => r.date).sort()
const benchmark = new Map(provider.map(r => [r.date, Number(r.price)]))
const names = new Map(input.series.filter(s => s.market === 'tpex').map(s => [s.id, s.name]))
// Only share identity labels with input, never normalized levels or return math.
const rawIds = new Map(input.series.filter(s => s.market === 'tpex').flatMap(s => s.raw_names.map(n => [n, s.id])))
const levels = new Map([...names.keys()].map(id => [id, new Map()]))
const calendarSet = new Set(dates)
for (const record of manifest.records.filter(r => r.file.startsWith('tpex-'))) {
  const table = packet(record.file).tables.find(t => t.title === '上櫃各產業類報酬指數')
  for (const row of table.data) {
    const roc = String(row[0])
    const date = `${Number(roc.slice(0, 3)) + 1911}-${roc.slice(3, 5)}-${roc.slice(5, 7)}`
    if (!calendarSet.has(date)) continue
    for (let column = 1; column < row.length; column++) {
      const id = rawIds.get(table.fields[column])
      if (!id) continue
      const value = Number(String(row[column]).replaceAll(',', ''))
      if (!(value > 0) || !Number.isFinite(value)) continue
      assert(!levels.get(id).has(date), `duplicate raw ${id}/${date}`)
      levels.get(id).set(date, value)
    }
  }
}
let positions = 0
for (const s of input.series.filter(s => s.market === 'tpex')) for (const date of dates) {
  assert.equal(s.values[date], levels.get(s.id).get(date), `input ${s.id}/${date}`)
  positions++
}

const average = values => values.length ? values.reduce((a, b) => a + b, 0) / values.length : null
const midpoint = values => {
  const sorted = [...values].sort((a, b) => a - b), n = sorted.length
  return !n ? null : n % 2 ? sorted[(n - 1) / 2] : (sorted[n / 2 - 1] + sorted[n / 2]) / 2
}
const descending = (a, b) => b.r - a.r || a.id.localeCompare(b.id)
const close = (a, b, context, tolerance = 0.0000011) => {
  if (b == null) assert.equal(a, null, context)
  else assert(Number.isFinite(a) && Math.abs(a - b) < tolerance, `${context}: ${a} vs ${b}`)
}
const volatility = t => {
  const changes = []
  for (let d = t - 19; d <= t; d++) changes.push(Math.log(benchmark.get(dates[d]) / benchmark.get(dates[d - 1])))
  const center = average(changes)
  return Math.sqrt(changes.reduce((sum, x) => sum + (x - center) ** 2, 0) / 19)
}
const rows = [], held = {leader: null, sticky: null}
let ordinal = 0
for (let t = dates.findIndex(d => d >= spec.evaluation_start); t < dates.length; t += 20, ordinal++) {
  assert(t >= 272, 'audit needs full trend/volatility warmup')
  const pool = [...levels].filter(([, values]) => dates.slice(t - 60, t + 1).every(d => values.has(d)))
  assert(pool.length >= 3, 'audit requires at least three actual sectors')
  const signal = pool.map(([id, values]) => ({id, r: values.get(dates[t]) / values.get(dates[t - 60]) - 1})).sort(descending)
  const signalTop3 = signal.slice(0, 3).map(s => s.id), entry = t + 1, end = entry + 60
  const future = end < dates.length ? pool.map(([id, values]) => {
    assert(values.has(dates[entry]) && values.has(dates[end]), 'actual-data endpoint gap needs separate unresolved audit')
    return {id, r: values.get(dates[end]) / values.get(dates[entry]) - 1}
  }).sort(descending) : null
  const trendMean = average(dates.slice(t - 119, t + 1).map(d => benchmark.get(d)))
  const volNow = volatility(t), volBase = midpoint(Array.from({length: 252}, (_, i) => volatility(t - 252 + i)))
  const regime = {trend: benchmark.get(dates[t]) >= trendMean ? 'up' : 'down', vol: volNow > volBase ? 'high' : 'low'}
  for (const strategy of ['leader', 'sticky']) {
    const old = held[strategy]
    const id = strategy === 'leader' ? signal[0].id : signalTop3.includes(old) && signal.find(s => s.id === old)?.r > 0 ? old : signal.find(s => s.r > 0)?.id ?? null
    const action = id == null ? 'cash' : old == null ? 'start' : old === id ? 'continue' : 'switch'
    held[strategy] = id
    const rank = id && future ? future.findIndex(s => s.id === id) + 1 : null
    const ret = id && future ? (levels.get(id).get(dates[end]) / levels.get(id).get(dates[entry]) - 1) * 100 : null
    const benchmarkReturn = future ? (benchmark.get(dates[end]) / benchmark.get(dates[entry]) - 1) * 100 : null
    let worst = null, drawdown = null
    if (id && future) {
      const values = levels.get(id), first = values.get(dates[entry])
      let peak = first
      worst = 0; drawdown = 0
      for (const date of dates.slice(entry, end + 1)) {
        assert(values.has(date), 'actual-data path gap needs separate path audit')
        const value = values.get(date)
        peak = Math.max(peak, value)
        worst = Math.min(worst, (value / first - 1) * 100)
        drawdown = Math.min(drawdown, (value / peak - 1) * 100)
      }
    }
    const row = {strategy, checkpoint: ordinal, decision_date: dates[t], entry_date: dates[entry] ?? null, end_date: dates[end] ?? null,
      selected_id: id, selected_name: names.get(id) ?? null, action, pool_n: pool.length,
      signal_top3: signalTop3, future_top3: future?.slice(0, 3).map(s => s.id) ?? null, rank, hit: rank == null ? null : rank <= 3,
      status: id == null ? 'cash' : future ? 'settled' : 'pending', return_pct: ret, benchmark_return_pct: benchmarkReturn,
      excess_pp: ret == null ? null : ret - benchmarkReturn, max_adverse_pct: worst, max_drawdown_pct: drawdown, regime}
    rows.push(row)
    const engine = actual.rows.find(r => r.scope === 'tpex' && r.strategy === strategy && r.checkpoint === ordinal && r.horizon === 60)
    const decimals = ['return_pct', 'benchmark_return_pct', 'excess_pp', 'max_adverse_pct', 'max_drawdown_pct']
    for (const [key, value] of Object.entries(row)) {
      if (decimals.includes(key)) close(engine[key], value, `${ordinal}/${strategy}/${key}`, 0.00000051)
      else assert.deepEqual(engine[key], value, `${ordinal}/${strategy}/${key}`)
    }
    close(engine.regime_detail.trend_reference_mean, trendMean, 'trendMean', 1e-9)
    close(engine.regime_detail.volatility, volNow, 'volatility', 1e-12)
    close(engine.regime_detail.volatility_reference_median, volBase, 'volatility baseline', 1e-12)
    for (const [index, s] of signal.slice(0, 3).entries()) close(engine.signal_top3_detail[index].signal_return_pct, s.r * 100, 'signalTop3')
    for (const [index, s] of (future ?? []).slice(0, 3).entries()) close(engine.future_top3_detail[index].return_pct, s.r * 100, 'futureTop3')
  }
}

const summaries = []
for (const strategy of ['leader', 'sticky']) for (const slice of ['all', 'validation_2025_on']) for (const view of ['all_updates', 'handoffs_only', 'nonoverlap_anchors']) {
  const group = rows.filter(r => r.strategy === strategy && (slice === 'all' || r.decision_date >= '2025-01-01') &&
    (view === 'all_updates' || view === 'handoffs_only' && ['start', 'switch'].includes(r.action) || view === 'nonoverlap_anchors' && isNonoverlapAnchor(r.checkpoint, 60)))
  const settled = group.filter(r => r.status === 'settled')
  const result = {strategy, slice, view, n: group.length, settled: settled.length, hits: settled.filter(r => r.hit).length,
    cash: group.filter(r => r.status === 'cash').length, pending: group.filter(r => r.status === 'pending').length,
    hit_rate: average(settled.map(r => Number(r.hit))), mean_return_pct: average(settled.map(r => r.return_pct)),
    median_return_pct: midpoint(settled.map(r => r.return_pct)), mean_excess_pp: average(settled.map(r => r.excess_pp)),
    median_excess_pp: midpoint(settled.map(r => r.excess_pp))}
  const engine = actual.summary.find(r => r.scope === 'tpex' && r.strategy === strategy && r.slice === slice && r.view === view && r.horizon === 60)
  for (const [key, value] of Object.entries(result)) {
    if (typeof value === 'string') assert.equal(engine[key], value)
    else close(engine[key], value, `summary/${strategy}/${slice}/${view}/${key}`)
  }
  summaries.push(result)
}
const dateLabel = date => `${date}(${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date(`${date}T00:00:00Z`).getUTCDay()]})`
// Current cutoff context is a regime match, never a restarted trading decision.
const cutoff = dates.length - 1
const cutoffMean = average(dates.slice(cutoff - 119, cutoff + 1).map(d => benchmark.get(d)))
const cutoffVol = volatility(cutoff)
const cutoffVolBaseline = midpoint(Array.from({length: 252}, (_, i) => volatility(cutoff - 252 + i)))
const cutoffRegime = {trend: benchmark.get(dates[cutoff]) >= cutoffMean ? 'up' : 'down', vol: cutoffVol > cutoffVolBaseline ? 'high' : 'low'}
const context = currentContext(input, spec)
assert.deepEqual(context.regime, cutoffRegime)
assert.equal(context.as_of, dates[cutoff])
assert.equal(context.last_scheduled_decision, dateLabel(rows.at(-1).decision_date))
close(context.regime_detail.trend_reference_mean, cutoffMean, 'cutoff trend mean', 1e-9)
close(context.regime_detail.volatility, cutoffVol, 'cutoff volatility', 1e-12)
close(context.regime_detail.volatility_reference_median, cutoffVolBaseline, 'cutoff volatility baseline', 1e-12)
assert(!/"(?:selected_id|selected_name|action|signal_top3)"\s*:/.test(JSON.stringify(context)), 'context must not export restarted selections')
let contextCellsChecked = 0
for (const cell of context.cells) {
  assert.equal(cell.scope, 'tpex', 'this oracle only validates actual TPEx context')
  assert([20, 60].includes(cell.horizon))
  const eligible = rows.filter(r => r.strategy === cell.strategy && (cell.slice === 'all' || r.decision_date >= '2025-01-01') &&
    r.regime.trend === cutoffRegime.trend && r.regime.vol === cutoffRegime.vol &&
    (cell.view === 'all_updates' || cell.view === 'handoffs_only' && ['start', 'switch'].includes(r.action) || cell.view === 'nonoverlap_anchors' && isNonoverlapAnchor(r.checkpoint, cell.horizon)))
  // Horizon-specific endpoints are independently rebuilt; 60D outcomes never gate 20D.
  const outcomes = eligible.map(row => {
    const t = dates.indexOf(row.decision_date), entry = t + 1, end = entry + cell.horizon
    if (row.selected_id == null) return {status: 'cash', hit: null}
    if (end >= dates.length) return {status: 'pending', hit: null}
    const pool = [...levels].filter(([, values]) => dates.slice(t - 60, t + 1).every(d => values.has(d)))
    assert(pool.every(([, values]) => values.has(dates[entry]) && values.has(dates[end])), 'context actual endpoint gap')
    const rank = pool.map(([id, values]) => ({id, r: values.get(dates[end]) / values.get(dates[entry]) - 1})).sort(descending)
    return {status: 'settled', hit: rank.findIndex(r => r.id === row.selected_id) < 3}
  })
  const settled = outcomes.filter(r => r.status === 'settled'), hits = settled.filter(r => r.hit).length
  const expected = {known: true, n: outcomes.length, settled: settled.length, hits, hit_rate: settled.length ? hits / settled.length : null,
    pending: outcomes.filter(r => r.status === 'pending').length, unresolved: 0, cash: outcomes.filter(r => r.status === 'cash').length}
  for (const [key, value] of Object.entries(expected)) assert.deepEqual(cell[key], value, `context/${cell.strategy}/${cell.horizon}/${cell.slice}/${cell.view}/${key}`)
  contextCellsChecked++
}
assert.equal(contextCellsChecked, 24)
const storedContextPath = path.join(here, 'results/current-context.json')
verifyContextArtifact({artifactPath: storedContextPath, context, sourceManifestSha256: input.manifest_sha256, sourceDirectory: here})
console.log(JSON.stringify({result: 'PASS-TPEx-60D-MATH-ONLY', normalized_positions_checked: positions, primary_rows_checked: rows.length,
  checkpoints_checked: ordinal, summary_groups_checked: summaries.length, available_scopes: input.available_scopes,
  first: dateLabel(dates[0]), cutoff: dateLabel(dates.at(-1)), latest_checkpoint: dateLabel(rows.at(-1).decision_date),
  cutoff_regime: cutoffRegime, cutoff_regime_detail: {benchmark_close: benchmark.get(dates[cutoff]), trend_mean: cutoffMean, volatility: cutoffVol, volatility_baseline: cutoffVolBaseline}, context_cells_checked: contextCellsChecked,
  limits: 'Not full-market or six-chain validation. Nonoverlap is not independence. No transaction costs or live portfolio returns.'}, null, 2))
console.table(summaries)
console.table(context.cells.filter(r => r.horizon === 60).map(({strategy, slice, view, n, settled, hits, cash, pending}) => ({strategy, slice, view, n, settled, hits, cash, pending})))
for (const file of ['spec.json', 'input.mjs', 'engine.mjs', 'data/manifest.json', 'current-context.mjs', 'current-context.test.mjs', 'results/current-context.json', 'independent-check.mjs']) {
  console.log(crypto.createHash('sha256').update(fs.readFileSync(path.join(here, file))).digest('hex'), file)
}
}
