import assert from 'node:assert/strict'
import test from 'node:test'

import { SPEC, dateLabel, evaluate } from './engine.mjs'

const SESSIONS = 400
const START_INDEX = 300

function weekdays(count, start = '2021-11-01') {
  const out = []
  const cursor = new Date(`${start}T00:00:00Z`)
  while (out.length < count) {
    const day = cursor.getUTCDay()
    if (day !== 0 && day !== 6) out.push(cursor.toISOString().slice(0, 10))
    cursor.setUTCDate(cursor.getUTCDate() + 1)
  }
  return out
}

function levelsFromRates(count, rateAt, base = 100) {
  const levels = [base]
  for (let index = 1; index < count; index++) levels.push(levels[index - 1] * (1 + rateAt(index)))
  return levels
}

function flatLevels(count, overrides = {}, base = 100) {
  const levels = new Array(count).fill(base)
  for (const [index, value] of Object.entries(overrides)) levels[Number(index)] = value
  return levels
}

function seriesOf(id, dates, levels, { name, holes = [] } = {}) {
  const skipped = new Set(holes)
  const values = {}
  dates.forEach((date, index) => {
    if (!skipped.has(index)) values[date] = levels[index]
  })
  return { id, name: name || id, market: id.split(':')[0], values }
}

function mapOf(dates, levels) {
  const values = {}
  dates.forEach((date, index) => {
    values[date] = levels[index]
  })
  return values
}

const DATES = weekdays(SESSIONS)
const EVALUATION_START = DATES[START_INDEX]
const BENCHMARK_LEVELS = levelsFromRates(SESSIONS, index => (index % 7 === 0 ? -0.004 : 0.0015), 10000)
const BENCHMARK = mapOf(DATES, BENCHMARK_LEVELS)

const BASE_RATES = {
  'twse:a': 0.004,
  'twse:b': 0.003,
  'twse:c': 0.002,
  'twse:d': -0.001,
  'tpex:x': 0.0035,
  'tpex:y': 0.0005,
}

function baseLevels() {
  return Object.fromEntries(Object.entries(BASE_RATES).map(([id, rate]) => [id, levelsFromRates(SESSIONS, () => rate)]))
}

function run(levelMap, holesById = {}, options = {}) {
  const series = Object.entries(levelMap).map(([id, levels]) => seriesOf(id, DATES, levels, { holes: holesById[id] || [] }))
  return evaluate({ dates: DATES, benchmark: BENCHMARK, series, evaluationStart: EVALUATION_START, ...options })
}

function one(rows, criteria) {
  const found = rows.filter(row => Object.entries(criteria).every(([key, value]) => row[key] === value))
  assert.equal(found.length, 1, `expected exactly one row for ${JSON.stringify(criteria)}, got ${found.length}`)
  return found[0]
}

function sequence(rows, criteria, field) {
  return rows
    .filter(row => Object.entries(criteria).every(([key, value]) => row[key] === value))
    .sort((left, right) => left.checkpoint - right.checkpoint)
    .map(row => row[field])
}

test('checkpoint layout: every 20 sessions from evaluationStart, settled until the forward window runs off the calendar', () => {
  const result = run(baseLevels())
  assert.deepEqual(sequence(result.rows, { scope: 'twse', strategy: 'leader', horizon: 60 }, 'session_index'), [300, 320, 340, 360, 380])
  assert.deepEqual(sequence(result.rows, { scope: 'twse', strategy: 'leader', horizon: 60 }, 'status'),
    ['settled', 'settled', 'pending', 'pending', 'pending'])
  assert.deepEqual(sequence(result.rows, { scope: 'twse', strategy: 'leader', horizon: 20 }, 'status'),
    ['settled', 'settled', 'settled', 'settled', 'pending'])
  assert.equal(result.meta.checkpoints, 5)
  assert.equal(result.rows.length, 5 * 3 * 2 * 2)
})

test('date labels carry the full year and weekday alongside the machine date', () => {
  const result = run(baseLevels())
  const row = one(result.rows, { scope: 'twse', strategy: 'leader', horizon: 20, checkpoint: 0 })
  assert.equal(row.decision_date_label, dateLabel(DATES[300]))
  assert.match(row.decision_date_label, /^\d{4}-\d{2}-\d{2}\((Sun|Mon|Tue|Wed|Thu|Fri|Sat)\)$/)
  assert.equal(row.entry_date, DATES[301])
  assert.equal(row.end_date, DATES[321])
})

test('entry is the close of t+1, so the decision-day-to-entry move is never scored', () => {
  const levels = baseLevels()
  levels['twse:a'] = levelsFromRates(SESSIONS, index => (index === 301 ? 0.5 : 0.004))
  const result = run(levels)
  const row = one(result.rows, { scope: 'twse', strategy: 'leader', horizon: 20, checkpoint: 0 })

  assert.equal(row.selected_id, 'twse:a')
  // The engineered +50% lands on the t -> t+1 step and must be excluded entirely.
  assert.equal(Math.round((levels['twse:a'][301] / levels['twse:a'][300] - 1) * 100), 50)
  const expected = (1.004 ** 20 - 1) * 100
  assert.ok(Math.abs(row.return_pct - expected) < 1e-6, `${row.return_pct} vs ${expected}`)
  assert.ok(row.return_pct < 10)
})

test('signal window starts exactly at t-60: index 240 moves the ranking, index 239 does not', () => {
  const base = run(baseLevels())
  assert.equal(one(base.rows, { scope: 'twse', strategy: 'leader', horizon: 20, checkpoint: 0 }).selected_id, 'twse:a')

  const insideWindow = baseLevels()
  insideWindow['twse:d'][240] /= 5
  assert.equal(one(run(insideWindow).rows, { scope: 'twse', strategy: 'leader', horizon: 20, checkpoint: 0 }).selected_id, 'twse:d')

  const outsideWindow = baseLevels()
  outsideWindow['twse:d'][239] /= 5
  assert.equal(one(run(outsideWindow).rows, { scope: 'twse', strategy: 'leader', horizon: 20, checkpoint: 0 }).selected_id, 'twse:a')
})

test('signal is invariant to every value after the decision date, while the outcome is not', () => {
  const base = run(baseLevels())
  const flipped = baseLevels()
  for (const [id, levels] of Object.entries(flipped)) {
    const boost = { 'twse:d': 1.02, 'twse:c': 1.015, 'twse:b': 1.01 }[id] || 0.99
    for (let index = START_INDEX + 1; index < SESSIONS; index++) levels[index] *= boost ** (index - START_INDEX)
  }
  const mutated = run(flipped)

  for (const scope of SPEC.SCOPES) {
    for (const strategy of SPEC.STRATEGIES) {
      const before = one(base.rows, { scope, strategy, horizon: 20, checkpoint: 0 })
      const after = one(mutated.rows, { scope, strategy, horizon: 20, checkpoint: 0 })
      assert.deepEqual(after.pool_ids, before.pool_ids)
      assert.deepEqual(after.signal_top3, before.signal_top3)
      assert.equal(after.selected_id, before.selected_id)
      assert.equal(after.action, before.action)
    }
  }

  // The mutation has to actually bite, otherwise the invariance above is vacuous.
  const beforeOutcome = one(base.rows, { scope: 'twse', strategy: 'leader', horizon: 20, checkpoint: 0 })
  const afterOutcome = one(mutated.rows, { scope: 'twse', strategy: 'leader', horizon: 20, checkpoint: 0 })
  assert.notDeepEqual(afterOutcome.future_top3, beforeOutcome.future_top3)
  assert.equal(beforeOutcome.rank, 1)
  assert.equal(beforeOutcome.hit, true)
  assert.equal(afterOutcome.rank, 4)
  assert.equal(afterOutcome.hit, false)
})

test('a missing 60-session endpoint does not pollute the 20-session result', () => {
  const clean = run(baseLevels())
  assert.equal(one(clean.rows, { scope: 'twse', strategy: 'leader', horizon: 60, checkpoint: 0 }).status, 'settled')

  const holed = run(baseLevels(), { 'twse:c': [361] })
  const short = one(holed.rows, { scope: 'twse', strategy: 'leader', horizon: 20, checkpoint: 0 })
  const long = one(holed.rows, { scope: 'twse', strategy: 'leader', horizon: 60, checkpoint: 0 })

  assert.equal(short.status, 'settled')
  assert.equal(short.hit, true)
  assert.equal(short.rank, 1)
  assert.equal(long.status, 'unresolved')
  assert.equal(long.rank, null)
  assert.equal(long.hit, null)
  assert.equal(long.future_top3, null)
})

test('a member that stops publishing keeps its place in the denominator', () => {
  const stopped = run(baseLevels(), { 'twse:d': Array.from({ length: 50 }, (unused, offset) => 350 + offset) })
  const short = one(stopped.rows, { scope: 'twse', strategy: 'leader', horizon: 20, checkpoint: 0 })
  const long = one(stopped.rows, { scope: 'twse', strategy: 'leader', horizon: 60, checkpoint: 0 })

  assert.equal(short.pool_n, 4)
  assert.equal(long.pool_n, 4)
  assert.ok(long.pool_ids.includes('twse:d'))
  assert.equal(short.status, 'settled')
  assert.equal(long.status, 'unresolved')
  assert.equal(long.hit, null)
  assert.equal(one(run(baseLevels()).rows, { scope: 'twse', strategy: 'leader', horizon: 60, checkpoint: 0 }).status, 'settled')
})

test('an incomplete path stops the path metrics only; the endpoint result survives', () => {
  const levels = baseLevels()
  levels['twse:a'] = levelsFromRates(SESSIONS, index => (index % 5 === 0 ? -0.02 : 0.012))

  const complete = one(run(levels).rows, { scope: 'twse', strategy: 'leader', horizon: 20, checkpoint: 0 })
  assert.equal(complete.selected_id, 'twse:a')
  assert.equal(complete.path_complete, true)
  assert.ok(complete.max_drawdown_pct < 0)
  assert.ok(complete.max_adverse_pct <= 0)

  const gapped = one(run(levels, { 'twse:a': [310] }).rows, { scope: 'twse', strategy: 'leader', horizon: 20, checkpoint: 0 })
  assert.equal(gapped.status, 'settled')
  assert.equal(gapped.selected_id, 'twse:a')
  assert.ok(gapped.return_pct != null)
  assert.ok(gapped.benchmark_return_pct != null)
  assert.equal(gapped.path_complete, false)
  assert.equal(gapped.max_drawdown_pct, null)
  assert.equal(gapped.max_adverse_pct, null)
})

test('start / continue / switch / cash and the restart after cash', () => {
  // Only levels[t] and levels[t-60] drive the signal, so the ladder is set point by point.
  const levelMap = {
    'twse:s1': flatLevels(SESSIONS, { 300: 130, 320: 140, 340: 110, 360: 123.5, 380: 182 }),
    'twse:s2': flatLevels(SESSIONS, { 300: 120, 320: 150, 340: 150, 360: 112.8, 380: 180 }),
    'twse:s3': flatLevels(SESSIONS, { 300: 115, 320: 120, 340: 160, 360: 106.95, 380: 138 }),
    'twse:s4': flatLevels(SESSIONS, { 300: 110, 320: 110, 340: 140, 360: 101.2, 380: 121 }),
    'twse:s5': flatLevels(SESSIONS, { 300: 105, 320: 105, 340: 105, 360: 95.55, 380: 110.25 }),
  }
  const result = run(levelMap)

  assert.deepEqual(sequence(result.rows, { scope: 'twse', strategy: 'leader', horizon: 20 }, 'selected_id'),
    ['twse:s1', 'twse:s2', 'twse:s3', 'twse:s1', 'twse:s1'])
  assert.deepEqual(sequence(result.rows, { scope: 'twse', strategy: 'leader', horizon: 20 }, 'action'),
    ['start', 'switch', 'switch', 'switch', 'continue'])

  // Sticky holds a rank-2 line while the leader rotates, drops it once it leaves the top 3,
  // goes to cash when nothing has positive momentum, and starts fresh afterwards.
  assert.deepEqual(sequence(result.rows, { scope: 'twse', strategy: 'sticky', horizon: 20 }, 'selected_id'),
    ['twse:s1', 'twse:s1', 'twse:s3', null, 'twse:s1'])
  assert.deepEqual(sequence(result.rows, { scope: 'twse', strategy: 'sticky', horizon: 20 }, 'action'),
    ['start', 'continue', 'switch', 'cash', 'start'])

  const held = one(result.rows, { scope: 'twse', strategy: 'sticky', horizon: 20, checkpoint: 1 })
  assert.equal(held.signal_top3[0], 'twse:s2')
  assert.equal(held.signal_top3[1], 'twse:s1')

  const cash = one(result.rows, { scope: 'twse', strategy: 'sticky', horizon: 20, checkpoint: 3 })
  assert.equal(cash.status, 'cash')
  assert.equal(cash.cash_reason, 'no_positive_momentum')
  assert.equal(cash.return_pct, null)
  assert.equal(cash.excess_pp, null)
  assert.equal(cash.rank, null)
  assert.equal(cash.hit, null)
  assert.ok(cash.benchmark_return_pct != null)
  assert.equal(cash.pool_n, 5)
})

test('the selection chain is horizon independent; the horizon only moves the scoring window', () => {
  const result = run(baseLevels())
  for (const scope of SPEC.SCOPES) {
    for (const strategy of SPEC.STRATEGIES) {
      assert.deepEqual(
        sequence(result.rows, { scope, strategy, horizon: 20 }, 'selected_id'),
        sequence(result.rows, { scope, strategy, horizon: 60 }, 'selected_id'))
      assert.deepEqual(
        sequence(result.rows, { scope, strategy, horizon: 20 }, 'action'),
        sequence(result.rows, { scope, strategy, horizon: 60 }, 'action'))
    }
  }
})

test('non-overlap anchors: every third checkpoint at H=60, every checkpoint at H=20', () => {
  const result = run(baseLevels())
  assert.deepEqual(sequence(result.rows, { scope: 'twse', strategy: 'leader', horizon: 60 }, 'nonoverlap_anchor'),
    [true, false, false, true, false])
  assert.deepEqual(sequence(result.rows, { scope: 'twse', strategy: 'leader', horizon: 20 }, 'nonoverlap_anchor'),
    [true, true, true, true, true])
})

test('pooled keeps the same sector name in two markets as two buckets', () => {
  const levels = {
    'twse:semi': levelsFromRates(SESSIONS, () => 0.004),
    'tpex:semi': levelsFromRates(SESSIONS, () => 0.003),
  }
  const series = Object.entries(levels).map(([id, values]) => seriesOf(id, DATES, values, { name: '半導體' }))
  const result = evaluate({ dates: DATES, benchmark: BENCHMARK, series, evaluationStart: EVALUATION_START })

  const pooled = one(result.rows, { scope: 'pooled', strategy: 'leader', horizon: 20, checkpoint: 0 })
  assert.equal(pooled.pool_n, 2)
  assert.deepEqual([...pooled.pool_ids].sort(), ['tpex:semi', 'twse:semi'])
  assert.equal(one(result.rows, { scope: 'twse', strategy: 'leader', horizon: 20, checkpoint: 0 }).pool_n, 1)
  assert.equal(one(result.rows, { scope: 'tpex', strategy: 'leader', horizon: 20, checkpoint: 0 }).pool_n, 1)
})

test('top3 coverage is a property of the pool, not of the strategy', () => {
  const result = run(baseLevels())
  for (const row of result.rows) {
    const twin = one(result.rows, {
      scope: row.scope,
      horizon: row.horizon,
      checkpoint: row.checkpoint,
      strategy: row.strategy === 'leader' ? 'sticky' : 'leader',
    })
    assert.equal(twin.top3_coverage, row.top3_coverage)
    assert.equal(twin.top3_coverage_hits, row.top3_coverage_hits)
    assert.equal(twin.top3_any_hit, row.top3_any_hit)
    assert.deepEqual(twin.future_top3, row.future_top3)
  }
})

test('the random single-pick baseline is reported per checkpoint from the live pool size', () => {
  const result = run(baseLevels())
  assert.equal(one(result.rows, { scope: 'twse', strategy: 'leader', horizon: 20, checkpoint: 0 }).random_single_pick_top3_rate, 0.75)
  assert.equal(one(result.rows, { scope: 'pooled', strategy: 'leader', horizon: 20, checkpoint: 0 }).random_single_pick_top3_rate, 0.5)
  assert.equal(one(result.rows, { scope: 'tpex', strategy: 'leader', horizon: 20, checkpoint: 0 }).random_single_pick_top3_rate, 1)
})

test('malformed input is rejected instead of being coerced or dropped', () => {
  const good = Object.entries(baseLevels()).map(([id, levels]) => seriesOf(id, DATES, levels))
  const call = overrides => () => evaluate({ dates: DATES, benchmark: BENCHMARK, series: good, evaluationStart: EVALUATION_START, ...overrides })

  assert.throws(call({ dates: [...DATES.slice(0, 10), DATES[9]] }), /UNSORTED_DATE|DUPLICATE_DATE/)
  assert.throws(call({ dates: [DATES[5], DATES[3]] }), /UNSORTED_DATE/)
  assert.throws(call({ dates: ['2023-02-30', ...DATES] }), /INVALID_DATE/)
  assert.throws(call({ series: [...good, good[0]] }), /DUPLICATE_SERIES_ID/)
  assert.throws(call({ benchmark: mapOf(DATES.slice(0, 200), BENCHMARK_LEVELS) }), /BENCHMARK_GAP/)
  assert.throws(call({ series: [{ ...good[0], market: 'tpex' }] }), /ID_MARKET_MISMATCH/)
  assert.throws(call({ series: [{ ...good[0], id: 'other:a', market: 'other' }] }), /INVALID_MARKET/)

  for (const bad of [0, -1, Number.NaN, Number.POSITIVE_INFINITY, '123']) {
    const broken = { ...good[0], values: { ...good[0].values, [DATES[250]]: bad } }
    assert.throws(call({ series: [broken, ...good.slice(1)] }), /INVALID_LEVEL/, `expected rejection of ${String(bad)}`)
  }
})

test('an explicit null level counts as "nothing published", not as an error', () => {
  const good = Object.entries(baseLevels()).map(([id, levels]) => seriesOf(id, DATES, levels))
  const withNull = { ...good[0], values: { ...good[0].values, [DATES[250]]: null } }
  const result = evaluate({ dates: DATES, benchmark: BENCHMARK, series: [withNull, ...good.slice(1)], evaluationStart: EVALUATION_START })
  const row = one(result.rows, { scope: 'twse', strategy: 'leader', horizon: 20, checkpoint: 0 })

  assert.equal(row.pool_n, 3)
  assert.ok(!row.pool_ids.includes('twse:a'))
  assert.equal(row.selected_id, 'twse:b')
})

test('no series, short history and an unreachable start all exit as counted rows rather than throwing', () => {
  const empty = evaluate({ dates: DATES, benchmark: BENCHMARK, series: [], evaluationStart: EVALUATION_START })
  assert.ok(empty.rows.length > 0)
  for (const row of empty.rows) {
    assert.equal(row.pool_n, 0)
    assert.equal(row.action, 'cash')
    assert.equal(row.status, 'cash')
    assert.equal(row.cash_reason, 'empty_pool')
  }

  const shortDates = DATES.slice(0, 40)
  const shortSeries = [seriesOf('twse:a', shortDates, levelsFromRates(40, () => 0.004))]
  const shortRun = evaluate({
    dates: shortDates,
    benchmark: mapOf(shortDates, BENCHMARK_LEVELS.slice(0, 40)),
    series: shortSeries,
    evaluationStart: shortDates[0],
  })
  assert.ok(shortRun.rows.length > 0)
  assert.equal(shortRun.rows[0].cash_reason, 'insufficient_warmup')
  assert.equal(shortRun.meta.diagnostics.warmup_short_checkpoints, 2)

  const unreachable = run(baseLevels(), {}, { evaluationStart: '2099-01-01' })
  assert.equal(unreachable.rows.length, 0)
  assert.equal(unreachable.latest, null)
  assert.equal(unreachable.meta.diagnostics.evaluation_start_found, false)
  assert.equal(unreachable.summary.length, 3 * 2 * 2 * 2 * 3)
  assert.ok(unreachable.summary.every(group => group.n === 0 && group.hit_rate === null))
})

test('summary counts partition the rows and the hit rate matches the settled rows', () => {
  const result = run(baseLevels())
  assert.equal(result.summary.length, 3 * 2 * 2 * 2 * 3)

  for (const group of result.summary) {
    assert.equal(group.settled + group.pending + group.unresolved + group.cash, group.n, JSON.stringify(group).slice(0, 160))
    assert.ok(group.hits <= group.settled)
    assert.equal(group.hit_rate, group.settled ? Number((group.hits / group.settled).toFixed(6)) : null)
    assert.equal(group.sparse, group.settled < SPEC.SPARSE_SETTLED_BELOW)
    assert.equal(group.regime.trend.reduce((total, cell) => total + cell.n, 0), group.n)
    assert.equal(group.regime.trend_vol.reduce((total, cell) => total + cell.n, 0), group.n)
    assert.equal(group.regime.trend.reduce((total, cell) => total + cell.hits, 0), group.hits)
  }

  const allUpdates = result.summary.find(group =>
    group.scope === 'twse' && group.strategy === 'leader' && group.horizon === 20 && group.slice === 'all' && group.view === 'all_updates')
  const handoffs = result.summary.find(group =>
    group.scope === 'twse' && group.strategy === 'leader' && group.horizon === 20 && group.slice === 'all' && group.view === 'handoffs_only')
  assert.equal(allUpdates.n, 5)
  assert.equal(handoffs.n, 1)
})

test('the validation slice only holds decisions dated 2025 or later', () => {
  const result = run(baseLevels())
  const validation = result.rows.filter(row => row.slice === 'validation_2025_on')
  assert.ok(validation.every(row => row.decision_date >= SPEC.VALIDATION_SLICE_FROM))
  assert.ok(result.rows.filter(row => row.slice === 'pre_2025').every(row => row.decision_date < SPEC.VALIDATION_SLICE_FROM))

  for (const group of result.summary.filter(group => group.slice === 'validation_2025_on')) {
    const paired = result.summary.find(other =>
      other.scope === group.scope && other.strategy === group.strategy && other.horizon === group.horizon
      && other.view === group.view && other.slice === 'all')
    assert.ok(group.n <= paired.n)
  }
})

test('regime is read only from data available at t, and an unknown regime is counted rather than dropped', () => {
  const dated = run(baseLevels())
  const row = one(dated.rows, { scope: 'twse', strategy: 'leader', horizon: 20, checkpoint: 0 })
  assert.ok(['up', 'down'].includes(row.regime.trend))
  assert.ok(['high', 'low'].includes(row.regime.vol))

  const shortDates = DATES.slice(0, 200)
  const shortRun = evaluate({
    dates: shortDates,
    benchmark: mapOf(shortDates, BENCHMARK_LEVELS.slice(0, 200)),
    series: [seriesOf('twse:a', shortDates, levelsFromRates(200, () => 0.004))],
    evaluationStart: shortDates[100],
  })
  const early = one(shortRun.rows, { scope: 'twse', strategy: 'leader', horizon: 20, checkpoint: 0 })
  assert.equal(early.regime.trend, null)
  assert.equal(early.regime.vol, null)
  assert.equal(early.pool_n, 1)

  const group = shortRun.summary.find(item =>
    item.scope === 'twse' && item.strategy === 'leader' && item.horizon === 20 && item.slice === 'all' && item.view === 'all_updates')
  assert.ok(group.regime.trend.find(cell => cell.label === 'unknown').n > 0)
  assert.equal(group.regime.trend.reduce((total, cell) => total + cell.n, 0), group.n)
})

test('latest mirrors the most recent checkpoint for every scope and strategy', () => {
  const result = run(baseLevels())
  assert.equal(result.latest.checkpoint, 4)
  assert.equal(result.latest.decision_date, DATES[380])
  assert.deepEqual(result.latest.scopes.map(scope => scope.scope), SPEC.SCOPES)

  for (const scope of result.latest.scopes) {
    for (const strategy of scope.strategies) {
      const row = one(result.rows, { scope: scope.scope, strategy: strategy.strategy, horizon: 20, checkpoint: 4 })
      assert.equal(strategy.selected_id, row.selected_id)
      assert.equal(strategy.action, row.action)
      assert.deepEqual(scope.signal_top3, row.signal_top3)
      assert.deepEqual(strategy.horizons.map(item => item.horizon), SPEC.HORIZONS)
    }
  }
})

test('the excess is the position return minus the benchmark over the identical window', () => {
  const result = run(baseLevels())
  for (const row of result.rows.filter(item => item.return_pct != null)) {
    assert.ok(Math.abs(row.excess_pp - (row.return_pct - row.benchmark_return_pct)) < 2e-6)
    const entry = BENCHMARK_LEVELS[DATES.indexOf(row.entry_date)]
    const end = BENCHMARK_LEVELS[DATES.indexOf(row.end_date)]
    assert.ok(Math.abs(row.benchmark_return_pct - (end / entry - 1) * 100) < 1e-6)
  }
})

test('meta publishes the contract that produced the rows', () => {
  const result = run(baseLevels())
  assert.equal(result.meta.conclusion_status, 'GO-DESCRIPTIVE-ONLY')
  assert.equal(result.meta.six_chain_target_gate, 'NOT_VALIDATED')
  assert.equal(result.meta.signal_sessions, 60)
  assert.equal(result.meta.checkpoint_stride_sessions, 20)
  assert.deepEqual(result.meta.horizons, [20, 60])
  assert.match(result.meta.rules.statistics, /no IID confidence interval/)
  assert.match(result.meta.rules.unresolved, /pool_n unchanged/)
})

test('exact ties are broken by ascending id, in the signal ranking and in the outcome ranking', () => {
  const identical = levelsFromRates(SESSIONS, () => 0.004)
  const result = run({
    'twse:m': [...identical],
    'twse:z': [...identical],
    'twse:q': levelsFromRates(SESSIONS, () => 0.001),
  })
  const row = one(result.rows, { scope: 'twse', strategy: 'leader', horizon: 20, checkpoint: 0 })

  assert.equal(row.signal_top3_detail[0].signal_return_pct, row.signal_top3_detail[1].signal_return_pct)
  assert.deepEqual(row.signal_top3, ['twse:m', 'twse:z', 'twse:q'])
  assert.equal(row.selected_id, 'twse:m')
  assert.equal(row.rank, 1)
  assert.deepEqual(row.future_top3, ['twse:m', 'twse:z', 'twse:q'])
  assert.equal(row.future_top3_detail[0].return_pct, row.future_top3_detail[1].return_pct)
})

test('the regime thresholds are the 120 closes through t and the 252 volatility windows strictly before t', () => {
  const result = run(baseLevels())
  const row = one(result.rows, { scope: 'twse', strategy: 'leader', horizon: 20, checkpoint: 0 })
  const index = START_INDEX

  const trendWindow = BENCHMARK_LEVELS.slice(index - 119, index + 1)
  assert.equal(trendWindow.length, 120)
  const trendMean = trendWindow.reduce((total, value) => total + value, 0) / trendWindow.length
  assert.equal(row.regime_detail.trend_reference_n, 120)
  assert.ok(Math.abs(row.regime_detail.trend_reference_mean - trendMean) < 1e-9)
  assert.equal(row.regime.trend, BENCHMARK_LEVELS[index] >= trendMean ? 'up' : 'down')

  const logReturns = BENCHMARK_LEVELS.map((level, position) => (position ? Math.log(level / BENCHMARK_LEVELS[position - 1]) : null))
  const volatilityAt = position => {
    const window = logReturns.slice(position - 19, position + 1)
    const average = window.reduce((total, value) => total + value, 0) / window.length
    return Math.sqrt(window.reduce((total, value) => total + (value - average) ** 2, 0) / (window.length - 1))
  }
  const reference = []
  for (let cursor = index - 252; cursor < index; cursor++) reference.push(volatilityAt(cursor))
  assert.equal(reference.length, 252)
  assert.equal(row.regime_detail.volatility_reference_n, 252)

  const sorted = [...reference].sort((left, right) => left - right)
  const expectedMedian = (sorted[125] + sorted[126]) / 2
  assert.ok(Math.abs(row.regime_detail.volatility_reference_median - expectedMedian) < 1e-9)
  assert.ok(Math.abs(row.regime_detail.volatility - volatilityAt(index)) < 1e-9)
  assert.equal(row.regime.vol, volatilityAt(index) > expectedMedian ? 'high' : 'low')
})
