// Pure evaluator for the official sector total-return relay study (TWSE / TPEx / pooled).
// No I/O, no network, no clock: every output is a deterministic function of the arguments.
// Rule provenance: .tmp/strategy-evidence-20260908/implementation-plan.md Round 3 contract + Round 4 sign-off.

const SIGNAL_SESSIONS = 60
const CHECKPOINT_STRIDE = 20
const HORIZONS = [20, 60]
const SCOPES = ['twse', 'tpex', 'pooled']
const STRATEGIES = ['leader', 'sticky']
const TOP_K = 3
const TREND_SESSIONS = 120
const VOLATILITY_SESSIONS = 20
const VOLATILITY_REFERENCE_SESSIONS = 252
const VALIDATION_SLICE_FROM = '2025-01-01'
const SPARSE_SETTLED_BELOW = 10
const SLICES = ['all', 'validation_2025_on']
const VIEWS = ['all_updates', 'handoffs_only', 'nonoverlap_anchors']
const HANDOFF_ACTIONS = ['start', 'switch']
const WEEKDAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

export function assertIsoDate(value, context) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw Error(`INVALID_DATE ${context} ${String(value)}`)
  const parsed = new Date(`${value}T00:00:00Z`)
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) throw Error(`INVALID_DATE ${context} ${value}`)
  return parsed
}

export function dateLabel(value) {
  return `${value}(${WEEKDAY_NAMES[assertIsoDate(value, 'label').getUTCDay()]})`
}

// Absent / null / undefined means "the exchange published nothing that session".
// Anything else that is not a finite positive number is a data defect and must not be coerced.
function readLevel(value, context) {
  if (value === undefined || value === null) return null
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) throw Error(`INVALID_LEVEL ${context} ${String(value)}`)
  return value
}

const round = (value, digits = 6) => (value == null || !Number.isFinite(value) ? null : Number(value.toFixed(digits)))

function mean(values) {
  return values.length ? values.reduce((total, value) => total + value, 0) / values.length : null
}

function median(values) {
  if (!values.length) return null
  const sorted = [...values].sort((left, right) => left - right)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
}

// Descending by value, strict lexicographic id tie-break (disclosed ordinal policy).
function rankBy(entries) {
  return [...entries].sort((left, right) => right.value - left.value || (left.id < right.id ? -1 : left.id > right.id ? 1 : 0))
}

function normalise({ dates, benchmark, series, evaluationStart }) {
  if (!Array.isArray(dates)) throw Error('INVALID_CALENDAR dates must be an array')
  const seenDates = new Set()
  dates.forEach((date, index) => {
    assertIsoDate(date, `dates[${index}]`)
    if (seenDates.has(date)) throw Error(`DUPLICATE_DATE ${date}`)
    seenDates.add(date)
    if (index && date <= dates[index - 1]) throw Error(`UNSORTED_DATE ${dates[index - 1]} -> ${date}`)
  })

  if (!benchmark || typeof benchmark !== 'object' || Array.isArray(benchmark)) throw Error('INVALID_BENCHMARK')
  for (const [date, value] of Object.entries(benchmark)) {
    assertIsoDate(date, 'benchmark key')
    if (readLevel(value, `benchmark ${date}`) == null) throw Error(`BENCHMARK_NULL ${date}`)
  }
  const benchmarkLevels = dates.map(date => {
    if (!Object.hasOwn(benchmark, date)) throw Error(`BENCHMARK_GAP ${dateLabel(date)}`)
    return benchmark[date]
  })

  if (!Array.isArray(series)) throw Error('INVALID_SERIES series must be an array')
  const seenIds = new Set()
  const members = series.map((entry, index) => {
    if (!entry || typeof entry !== 'object') throw Error(`INVALID_SERIES_ENTRY at ${index}`)
    const { id, name, market, values } = entry
    if (typeof id !== 'string' || !id) throw Error(`INVALID_SERIES_ID at ${index}`)
    if (seenIds.has(id)) throw Error(`DUPLICATE_SERIES_ID ${id}`)
    seenIds.add(id)
    if (market !== 'twse' && market !== 'tpex') throw Error(`INVALID_MARKET ${id} ${String(market)}`)
    if (!id.startsWith(`${market}:`)) throw Error(`ID_MARKET_MISMATCH ${id} declares market ${market}`)
    if (!values || typeof values !== 'object' || Array.isArray(values)) throw Error(`INVALID_SERIES_VALUES ${id}`)
    for (const [date, value] of Object.entries(values)) {
      assertIsoDate(date, `${id} key`)
      readLevel(value, `${id} ${date}`)
    }
    return {
      id,
      name: typeof name === 'string' && name ? name : id,
      market,
      levels: dates.map(date => (Object.hasOwn(values, date) ? readLevel(values[date], `${id} ${date}`) : null)),
    }
  })

  assertIsoDate(evaluationStart, 'evaluationStart')
  const firstIndex = dates.findIndex(date => date >= evaluationStart)
  return { dates, benchmarkLevels, members, firstIndex, evaluationStart }
}

export function evaluate({ dates, benchmark, series, evaluationStart = '2023-01-03' } = {}) {
  const state = normalise({ dates, benchmark, series, evaluationStart })
  const { benchmarkLevels, members, firstIndex } = state
  const calendar = state.dates
  const lastIndex = calendar.length - 1

  const logReturns = benchmarkLevels.map((level, index) => (index ? Math.log(level / benchmarkLevels[index - 1]) : null))
  const volatilityCache = new Map()

  function volatilityAt(index) {
    if (index < VOLATILITY_SESSIONS) return null
    if (volatilityCache.has(index)) return volatilityCache.get(index)
    const window = logReturns.slice(index - VOLATILITY_SESSIONS + 1, index + 1)
    const average = mean(window)
    const variance = window.reduce((total, value) => total + (value - average) ** 2, 0) / (window.length - 1)
    const deviation = Math.sqrt(variance)
    volatilityCache.set(index, deviation)
    return deviation
  }

  function trendAt(index) {
    if (index < TREND_SESSIONS - 1) return { trend: null, reference_mean: null, reference_n: 0 }
    let total = 0
    for (let cursor = index - TREND_SESSIONS + 1; cursor <= index; cursor++) total += benchmarkLevels[cursor]
    const average = total / TREND_SESSIONS
    return { trend: benchmarkLevels[index] >= average ? 'up' : 'down', reference_mean: average, reference_n: TREND_SESSIONS }
  }

  // Reference median is strictly the 252 twenty-session vols before t; t itself is excluded.
  function volatilityRegimeAt(index) {
    const absent = { vol: null, volatility: null, reference_median: null, reference_n: 0 }
    if (index < VOLATILITY_REFERENCE_SESSIONS + VOLATILITY_SESSIONS) return absent
    const current = volatilityAt(index)
    if (current == null) return absent
    const reference = []
    for (let cursor = index - VOLATILITY_REFERENCE_SESSIONS; cursor < index; cursor++) {
      const value = volatilityAt(cursor)
      if (value == null) return absent
      reference.push(value)
    }
    const middle = median(reference)
    return { vol: current > middle ? 'high' : 'low', volatility: current, reference_median: middle, reference_n: reference.length }
  }

  const scopeMembers = {
    twse: members.filter(member => member.market === 'twse'),
    tpex: members.filter(member => member.market === 'tpex'),
    pooled: members,
  }

  // Eligible at t only with a complete 61-point window (60 returns) ending at t.
  // Missing future values never remove a member from the denominator.
  function poolAt(scope, index) {
    if (index < SIGNAL_SESSIONS) return []
    return scopeMembers[scope].filter(member => {
      for (let cursor = index - SIGNAL_SESSIONS; cursor <= index; cursor++) if (member.levels[cursor] == null) return false
      return true
    })
  }

  function forwardOutcome(pool, entryIndex, endIndex) {
    if (!pool.length) return { status: 'empty', ranking: null }
    if (endIndex > lastIndex) return { status: 'pending', ranking: null }
    const entries = []
    for (const member of pool) {
      const entryLevel = member.levels[entryIndex]
      const endLevel = member.levels[endIndex]
      if (entryLevel == null || endLevel == null) return { status: 'unresolved', ranking: null }
      entries.push({ id: member.id, value: endLevel / entryLevel - 1 })
    }
    return { status: 'settled', ranking: rankBy(entries) }
  }

  function pathMetrics(member, entryIndex, endIndex) {
    const absent = { max_adverse_pct: null, max_drawdown_pct: null, path_complete: false }
    if (!member || endIndex > lastIndex) return absent
    const entryLevel = member.levels[entryIndex]
    if (entryLevel == null) return absent
    let worst = 0
    let drawdown = 0
    let peak = entryLevel
    for (let cursor = entryIndex; cursor <= endIndex; cursor++) {
      const level = member.levels[cursor]
      if (level == null) return absent
      if (level > peak) peak = level
      const excursion = level / entryLevel - 1
      if (excursion < worst) worst = excursion
      const fromPeak = level / peak - 1
      if (fromPeak < drawdown) drawdown = fromPeak
    }
    return { max_adverse_pct: round(worst * 100), max_drawdown_pct: round(drawdown * 100), path_complete: true }
  }

  const checkpointIndexes = []
  if (firstIndex >= 0) for (let index = firstIndex; index <= lastIndex; index += CHECKPOINT_STRIDE) checkpointIndexes.push(index)

  const previousSelection = new Map()
  for (const scope of SCOPES) for (const strategy of STRATEGIES) previousSelection.set(`${scope}|${strategy}`, null)

  const rows = []

  checkpointIndexes.forEach((index, ordinal) => {
    const decisionDate = calendar[index]
    const entryIndex = index + 1
    const trend = trendAt(index)
    const volatility = volatilityRegimeAt(index)
    const regime = { trend: trend.trend, vol: volatility.vol }
    const regimeDetail = {
      benchmark_close: benchmarkLevels[index],
      trend_reference_mean: round(trend.reference_mean, 12),
      trend_reference_n: trend.reference_n,
      volatility: round(volatility.volatility, 12),
      volatility_reference_median: round(volatility.reference_median, 12),
      volatility_reference_n: volatility.reference_n,
    }
    const slice = decisionDate >= VALIDATION_SLICE_FROM ? 'validation_2025_on' : 'pre_2025'

    for (const scope of SCOPES) {
      const pool = poolAt(scope, index)
      const poolIds = pool.map(member => member.id)
      const topK = Math.min(TOP_K, pool.length)
      const signalRanking = rankBy(pool.map(member => ({ id: member.id, value: member.levels[index] / member.levels[index - SIGNAL_SESSIONS] - 1 })))
      const signalById = new Map(signalRanking.map(entry => [entry.id, entry.value]))
      const signalTop3 = signalRanking.slice(0, topK).map(entry => entry.id)
      const memberById = new Map(pool.map(member => [member.id, member]))
      const forwards = new Map(HORIZONS.map(horizon => [horizon, forwardOutcome(pool, entryIndex, entryIndex + horizon)]))

      for (const strategy of STRATEGIES) {
        const stateKey = `${scope}|${strategy}`
        const previousId = previousSelection.get(stateKey)
        let selectedId = null
        let cashReason = null

        if (index < SIGNAL_SESSIONS) {
          cashReason = 'insufficient_warmup'
        } else if (!pool.length) {
          cashReason = 'empty_pool'
        } else if (strategy === 'leader') {
          selectedId = signalRanking[0].id
        } else {
          const heldStillQualifies = previousId != null && signalTop3.includes(previousId) && signalById.get(previousId) > 0
          if (heldStillQualifies) {
            selectedId = previousId
          } else {
            const positive = signalRanking.find(entry => entry.value > 0)
            if (positive) selectedId = positive.id
            else cashReason = 'no_positive_momentum'
          }
        }

        const action = selectedId == null ? 'cash' : previousId == null ? 'start' : selectedId === previousId ? 'continue' : 'switch'
        previousSelection.set(stateKey, selectedId)

        for (const horizon of HORIZONS) {
          const endIndex = entryIndex + horizon
          const forward = forwards.get(horizon)
          const settled = forward.status === 'settled'
          const futureTop3 = settled ? forward.ranking.slice(0, topK).map(entry => entry.id) : null
          const coverageHits = futureTop3 ? signalTop3.filter(id => futureTop3.includes(id)).length : null
          const rank = settled && selectedId != null ? forward.ranking.findIndex(entry => entry.id === selectedId) + 1 : null
          const selectedMember = selectedId == null ? null : memberById.get(selectedId)

          const windowInRange = endIndex <= lastIndex
          const entryLevel = selectedMember ? selectedMember.levels[entryIndex] : null
          const endLevel = selectedMember && windowInRange ? selectedMember.levels[endIndex] : null
          const returnPct = entryLevel != null && endLevel != null ? (endLevel / entryLevel - 1) * 100 : null
          const benchmarkReturnPct = windowInRange ? (benchmarkLevels[endIndex] / benchmarkLevels[entryIndex] - 1) * 100 : null
          const path = pathMetrics(selectedMember, entryIndex, endIndex)

          rows.push({
            scope,
            strategy,
            horizon,
            checkpoint: ordinal,
            session_index: index,
            slice,
            nonoverlap_anchor: ordinal % Math.ceil(horizon / CHECKPOINT_STRIDE) === 0,
            decision_date: decisionDate,
            decision_date_label: dateLabel(decisionDate),
            entry_date: entryIndex <= lastIndex ? calendar[entryIndex] : null,
            entry_date_label: entryIndex <= lastIndex ? dateLabel(calendar[entryIndex]) : null,
            end_date: windowInRange ? calendar[endIndex] : null,
            end_date_label: windowInRange ? dateLabel(calendar[endIndex]) : null,
            selected_id: selectedId,
            selected_name: selectedMember ? selectedMember.name : null,
            selected_signal_return_pct: selectedId == null ? null : round(signalById.get(selectedId) * 100),
            action,
            cash_reason: cashReason,
            regime: { trend: regime.trend, vol: regime.vol },
            regime_detail: regimeDetail,
            pool_n: pool.length,
            pool_ids: poolIds,
            top3_k: topK,
            signal_top3: signalTop3,
            signal_top3_detail: signalRanking.slice(0, topK).map(entry => ({ id: entry.id, signal_return_pct: round(entry.value * 100) })),
            future_top3: futureTop3,
            future_top3_detail: settled ? forward.ranking.slice(0, topK).map(entry => ({ id: entry.id, return_pct: round(entry.value * 100) })) : null,
            rank,
            hit: rank == null ? null : rank <= topK,
            status: selectedId == null || forward.status === 'empty' ? 'cash' : forward.status,
            return_pct: round(returnPct),
            benchmark_return_pct: round(benchmarkReturnPct),
            excess_pp: returnPct != null && benchmarkReturnPct != null ? round(returnPct - benchmarkReturnPct) : null,
            max_adverse_pct: path.max_adverse_pct,
            max_drawdown_pct: path.max_drawdown_pct,
            path_complete: path.path_complete,
            top3_coverage: coverageHits == null || !topK ? null : round(coverageHits / topK),
            top3_coverage_hits: coverageHits,
            top3_any_hit: coverageHits == null ? null : coverageHits > 0,
            random_single_pick_top3_rate: pool.length ? round(topK / pool.length) : null,
          })
        }
      }
    }
  })

  return {
    rows,
    summary: summarise(rows),
    latest: buildLatest(rows),
    meta: buildMeta(state, checkpointIndexes, rows),
  }
}

function inView(row, view) {
  if (view === 'all_updates') return true
  if (view === 'handoffs_only') return HANDOFF_ACTIONS.includes(row.action)
  return row.nonoverlap_anchor
}

function inSlice(row, slice) {
  return slice === 'all' || row.slice === slice
}

function regimeCell(label, groupRows) {
  const settled = groupRows.filter(row => row.status === 'settled')
  const hits = settled.filter(row => row.hit === true).length
  return {
    label,
    n: groupRows.length,
    settled: settled.length,
    hits,
    hit_rate: settled.length ? round(hits / settled.length) : null,
    sparse: settled.length < SPARSE_SETTLED_BELOW,
  }
}

function summarise(rows) {
  const groups = []
  for (const scope of SCOPES) {
    for (const strategy of STRATEGIES) {
      for (const horizon of HORIZONS) {
        for (const slice of SLICES) {
          for (const view of VIEWS) {
            const groupRows = rows.filter(row =>
              row.scope === scope && row.strategy === strategy && row.horizon === horizon && inSlice(row, slice) && inView(row, view))
            const settled = groupRows.filter(row => row.status === 'settled')
            const hits = settled.filter(row => row.hit === true).length
            const returns = groupRows.map(row => row.return_pct).filter(value => value != null)
            const excess = groupRows.map(row => row.excess_pp).filter(value => value != null)
            const benchmarks = groupRows.map(row => row.benchmark_return_pct).filter(value => value != null)
            const coverage = groupRows.map(row => row.top3_coverage).filter(value => value != null)
            const randomRates = settled.map(row => row.random_single_pick_top3_rate).filter(value => value != null)

            const trendBuckets = ['up', 'down', 'unknown'].map(label =>
              regimeCell(label, groupRows.filter(row => (row.regime.trend ?? 'unknown') === label)))
            const trendVolBuckets = []
            for (const trend of ['up', 'down']) {
              for (const vol of ['high', 'low']) {
                trendVolBuckets.push(regimeCell(`${trend}|${vol}`, groupRows.filter(row => row.regime.trend === trend && row.regime.vol === vol)))
              }
            }
            trendVolBuckets.push(regimeCell('unknown', groupRows.filter(row => row.regime.trend == null || row.regime.vol == null)))

            groups.push({
              scope,
              strategy,
              horizon,
              slice,
              view,
              n: groupRows.length,
              settled: settled.length,
              pending: groupRows.filter(row => row.status === 'pending').length,
              unresolved: groupRows.filter(row => row.status === 'unresolved').length,
              cash: groupRows.filter(row => row.status === 'cash').length,
              hits,
              hit_rate: settled.length ? round(hits / settled.length) : null,
              random_single_pick_top3_rate: round(mean(randomRates)),
              return_n: returns.length,
              mean_return_pct: round(mean(returns)),
              median_return_pct: round(median(returns)),
              mean_benchmark_return_pct: round(mean(benchmarks)),
              mean_excess_pp: round(mean(excess)),
              median_excess_pp: round(median(excess)),
              mean_top3_coverage: round(mean(coverage)),
              sparse: settled.length < SPARSE_SETTLED_BELOW,
              regime: { trend: trendBuckets, trend_vol: trendVolBuckets },
            })
          }
        }
      }
    }
  }
  return groups
}

function buildLatest(rows) {
  if (!rows.length) return null
  const ordinal = Math.max(...rows.map(row => row.checkpoint))
  const current = rows.filter(row => row.checkpoint === ordinal)
  const [head] = current
  return {
    checkpoint: ordinal,
    decision_date: head.decision_date,
    decision_date_label: head.decision_date_label,
    regime: head.regime,
    scopes: SCOPES.map(scope => {
      const scopeRows = current.filter(row => row.scope === scope)
      const [first] = scopeRows
      return {
        scope,
        pool_n: first.pool_n,
        pool_ids: first.pool_ids,
        signal_top3: first.signal_top3,
        signal_top3_detail: first.signal_top3_detail,
        strategies: STRATEGIES.map(strategy => {
          const strategyRows = scopeRows.filter(row => row.strategy === strategy)
          const [lead] = strategyRows
          return {
            strategy,
            selected_id: lead.selected_id,
            selected_name: lead.selected_name,
            action: lead.action,
            cash_reason: lead.cash_reason,
            horizons: strategyRows.map(row => ({
              horizon: row.horizon,
              status: row.status,
              entry_date: row.entry_date,
              entry_date_label: row.entry_date_label,
              end_date: row.end_date,
              end_date_label: row.end_date_label,
              rank: row.rank,
              hit: row.hit,
              return_pct: row.return_pct,
              benchmark_return_pct: row.benchmark_return_pct,
              excess_pp: row.excess_pp,
            })),
          }
        }),
      }
    }),
  }
}

function buildMeta(state, checkpointIndexes, rows) {
  const { dates, members, firstIndex, evaluationStart } = state
  return {
    schema_version: 1,
    conclusion_status: 'GO-DESCRIPTIVE-ONLY',
    six_chain_target_gate: 'NOT_VALIDATED',
    signal_sessions: SIGNAL_SESSIONS,
    checkpoint_stride_sessions: CHECKPOINT_STRIDE,
    horizons: HORIZONS,
    top_k: TOP_K,
    trend_sessions: TREND_SESSIONS,
    volatility_sessions: VOLATILITY_SESSIONS,
    volatility_reference_sessions: VOLATILITY_REFERENCE_SESSIONS,
    sparse_settled_below: SPARSE_SETTLED_BELOW,
    validation_slice_from: VALIDATION_SLICE_FROM,
    evaluation_start: evaluationStart,
    calendar_sessions: dates.length,
    calendar_start: dates.length ? dates[0] : null,
    calendar_start_label: dates.length ? dateLabel(dates[0]) : null,
    calendar_end: dates.length ? dates.at(-1) : null,
    calendar_end_label: dates.length ? dateLabel(dates.at(-1)) : null,
    series_n: members.length,
    checkpoints: checkpointIndexes.length,
    rows: rows.length,
    first_checkpoint: checkpointIndexes.length ? dateLabel(dates[checkpointIndexes[0]]) : null,
    diagnostics: {
      evaluation_start_found: firstIndex >= 0,
      warmup_short_checkpoints: checkpointIndexes.filter(index => index < SIGNAL_SESSIONS).length,
      series_absent: members.length === 0,
    },
    rules: {
      pool_eligibility: 'complete 61 levels (60 returns) ending at t; missing future values never shrink the pool',
      signal: '60-session total return ending at t, descending, ties broken by ascending id (strict ordinal)',
      entry: 'close of t+1; the t -> t+1 return is never part of any measured outcome',
      exit: 'close of t+1+H; signal window [t-60, t] and outcome window [t+1, t+1+H] share no return interval',
      unresolved: 'if any pool member lacks a level at t+1 or t+1+H the whole ranking for that horizon is unknown; rank/hit/future_top3 null, pool_n unchanged',
      path_metrics: 'null when the selected path has a gap; endpoint metrics are still reported',
      horizons_independent: 'a missing 60-session endpoint never invalidates the 20-session row',
      nonoverlap_anchor: 'checkpoint ordinal % ceil(horizon / 20) === 0; for H=60 this is checkpoints 0, 3, 6...; for H=20 every checkpoint is already non-overlapping',
      trend_regime: 'benchmark close at t >= mean of the 120 closes ending at t (inclusive of t)',
      volatility_regime: 'sample std of the 20 daily log returns ending at t vs the median of the 252 preceding 20-session vols (t excluded)',
      cash: 'cash rows carry no position: return_pct and excess_pp are null, benchmark_return_pct is still reported for context',
      statistics: 'overlapping outcome windows; no IID confidence interval or p-value is produced anywhere',
      out_of_scope: 'this module never validates the population itself: parent/child index overlap, constituent overlap and point-in-time classification are the collector spec responsibility',
    },
  }
}

export const SPEC = {
  SIGNAL_SESSIONS,
  CHECKPOINT_STRIDE,
  HORIZONS,
  SCOPES,
  STRATEGIES,
  TOP_K,
  TREND_SESSIONS,
  VOLATILITY_SESSIONS,
  VOLATILITY_REFERENCE_SESSIONS,
  VALIDATION_SLICE_FROM,
  SPARSE_SETTLED_BELOW,
  SLICES,
  VIEWS,
}
