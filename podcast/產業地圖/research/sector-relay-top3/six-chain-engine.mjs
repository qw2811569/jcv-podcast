// Pure evaluator for the six-chain teaching-basket exploratory study.
// No I/O, no network, no clock: every output is a deterministic function of the arguments.
// Rule provenance: six-chain-review.md R3 (Codex) + R4 A-D (third party) + Root sign-off + R5 (Claude).
// This module never claims point-in-time membership. See six-chain-spec.json prohibited_claims.

const SIGNAL_SESSIONS = 60
const CHECKPOINT_STRIDE = 20
const HORIZONS = [20, 60]
const TOP_K = 3
const MIN_BUCKET_MEMBERS = 5
const STICKY_KEEP_RANK = 2
const STRATEGIES = ['leader', 'sticky']
const WEEKDAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

// Shape alone is not a date: '2026-02-30' and '2023-13-01' match the pattern and are not days.
// resolveUniverse ranks provider dates, so an impossible date must never win a max comparison.
export function isValidIsoDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const parsed = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
}

export function assertIsoDate(value, context) {
  if (!isValidIsoDate(value)) throw Error(`INVALID_DATE ${context} ${String(value)}`)
  return new Date(`${value}T00:00:00Z`)
}

// Every emitted date carries the full four-digit year and the weekday. Never abbreviate to MM-DD.
export function dateLabel(value) {
  return `${value}(${WEEKDAY_NAMES[assertIsoDate(value, 'label').getUTCDay()]})`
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

// The engine holds the rules; the spec only declares them. A spec that disagrees is rejected
// instead of being hashed while the old hard-coded numbers keep running.
export function assertSixChainContract(spec) {
  if (!spec || typeof spec !== 'object' || Array.isArray(spec)) throw Error('SPEC_REQUIRED')
  if (spec.study_id !== 'six-chain-teaching-basket-exploratory-v1') throw Error('SPEC_ENGINE_MISMATCH study_id')
  if (spec.user_target_validated !== false) throw Error('SPEC_ENGINE_MISMATCH user_target_validated')
  if (spec.pit_claimed !== false) throw Error('SPEC_ENGINE_MISMATCH pit_claimed')
  const fixed = [
    ['calendar.checkpoint_step_sessions', spec.calendar?.checkpoint_step_sessions, CHECKPOINT_STRIDE],
    ['windows.signal_sessions', spec.windows?.signal_sessions, SIGNAL_SESSIONS],
    ['windows.primary_horizon_sessions', spec.windows?.primary_horizon_sessions, 60],
    ['windows.diagnostic_horizon_sessions', spec.windows?.diagnostic_horizon_sessions, 20],
    ['comparator_taxonomy.min_eligible_members', spec.comparator_taxonomy?.min_eligible_members, MIN_BUCKET_MEMBERS],
    ['weighting.primary', spec.weighting?.primary, 'equal_weight'],
    ['weighting.cap_rule', spec.weighting?.cap_rule, null],
  ]
  for (const [key, actual, expected] of fixed) if (actual !== expected) throw Error(`SPEC_ENGINE_MISMATCH ${key}`)
  const teaching = spec.teaching_baskets?.included
  if (!Array.isArray(teaching) || teaching.length !== 4) throw Error('SPEC_ENGINE_MISMATCH teaching_baskets.included')
  return true
}

// TaiwanStockInfo keeps superseded rows and also emits the literal string 'None' as a date.
// Picking the lexicographic maximum would select 'None'; only real calendar days may win.
//
// Exclusion is a membership test over EVERY same-day category, never a name-length contest.
// Raw counterexample (query-2, observed 2026-09-09): 2432 carries
// ['創新板股票', '電子工業', '電腦及週邊設備業'] on the same day. Excluding only the longest
// name let 2432 4195 6534 6645 6924 6949 6955 7631 7803 7827 into the population.
export function resolveUniverse(rows, spec) {
  if (!Array.isArray(rows)) throw Error('UNIVERSE_ROWS_REQUIRED')
  const idPattern = new RegExp(spec.universe.id_pattern)
  const allowedTypes = new Set(spec.universe.allowed_types)
  const excludedCategories = new Set(spec.universe.excluded_industry_categories)
  const byId = new Map()
  const nonIsoDates = new Set()
  for (const row of rows) {
    const id = String(row.stock_id)
    if (!idPattern.test(id)) continue
    const isIso = isValidIsoDate(row.date)
    if (!isIso) nonIsoDates.add(String(row.date))
    const bucket = byId.get(id) ?? { id, isoRows: [] }
    if (isIso) bucket.isoRows.push(row)
    byId.set(id, bucket)
  }
  const universe = new Map()
  const rejected = { unknown_identity: [], unknown_identity_conflicting_type: [], excluded_category: [], excluded_type: [] }
  for (const [id, bucket] of [...byId.entries()].sort(([left], [right]) => (left < right ? -1 : 1))) {
    if (!bucket.isoRows.length) { rejected.unknown_identity.push(id); continue }
    const latestDate = bucket.isoRows.reduce((best, row) => (row.date > best ? row.date : best), bucket.isoRows[0].date)
    const sameDay = bucket.isoRows.filter(row => row.date === latestDate)
    const categories = [...new Set(sameDay.map(row => String(row.industry_category)))].sort()
    const types = [...new Set(sameDay.map(row => String(row.type)))].sort()
    // Same-day rows that disagree about the market give no resolved identity. Guessing one
    // would silently pick a listing venue for a security the source cannot place.
    if (types.length > 1) { rejected.unknown_identity_conflicting_type.push(id); continue }
    const excludedHits = categories.filter(category => excludedCategories.has(category))
    if (excludedHits.length) { rejected.excluded_category.push(id); continue }
    if (!allowedTypes.has(types[0])) { rejected.excluded_type.push(id); continue }
    const head = sameDay.find(row => String(row.industry_category) === pickDisplayCategory(categories)) ?? sameDay[0]
    universe.set(id, {
      id,
      name: String(head.stock_name ?? id),
      type: types[0],
      // Display only. See pickDisplayCategory: this is not a resolved hierarchy leaf.
      industry_category_display: pickDisplayCategory(categories),
      industry_categories_same_day: categories,
      observed_on: latestDate,
      superseded_rows: bucket.isoRows.length - sameDay.length,
    })
  }
  return { universe, rejected, non_iso_date_values: [...nonIsoDates].sort() }
}

// Deterministic display label, NOT a verified hierarchy leaf. The longest name is sometimes the
// parent: 1707 carries ['化學生技醫療', '生技醫療業'] and the longer string is the broad group.
// Nothing in the study may branch on this value; comparator buckets come from query-0.
export function pickDisplayCategory(categories) {
  return [...categories].sort((left, right) => right.length - left.length || (left < right ? -1 : 1))[0]
}

export function buildBuckets(chainRows, universe) {
  if (!Array.isArray(chainRows)) throw Error('CHAIN_ROWS_REQUIRED')
  const byKey = new Map()
  for (const row of chainRows) {
    const id = String(row.stock_id)
    const bucketId = `${row.industry}|${row.sub_industry}`
    const bucket = byKey.get(bucketId) ?? { bucket_id: bucketId, industry: row.industry, sub_industry: row.sub_industry, members: new Set() }
    if (universe.has(id)) bucket.members.add(id)
    byKey.set(bucketId, bucket)
  }
  return [...byKey.values()]
    .map(bucket => ({ ...bucket, members: [...bucket.members].sort() }))
    .sort((left, right) => (left.bucket_id < right.bucket_id ? -1 : 1))
}

export function buildCheckpoints(calendar, spec) {
  if (!Array.isArray(calendar) || !calendar.length) throw Error('CALENDAR_REQUIRED')
  calendar.forEach((date, index) => {
    assertIsoDate(date, `calendar[${index}]`)
    if (index && date <= calendar[index - 1]) throw Error(`UNSORTED_DATE ${calendar[index - 1]} -> ${date}`)
  })
  const evaluationStart = spec.calendar.evaluation_start
  const firstIndex = calendar.indexOf(evaluationStart)
  if (firstIndex < 0) throw Error(`EVALUATION_START_MISSING ${evaluationStart}`)
  if (firstIndex < SIGNAL_SESSIONS) throw Error('EVALUATION_START_BEFORE_WARMUP')
  const lastIndex = calendar.length - 1
  const checkpoints = []
  for (let index = firstIndex; index <= lastIndex; index += CHECKPOINT_STRIDE) {
    const ordinal = checkpoints.length
    const entryIndex = index + 1
    checkpoints.push({
      ordinal,
      session_index: index,
      signal_start_date: calendar[index - SIGNAL_SESSIONS],
      signal_date: calendar[index],
      decision_date: calendar[index],
      entry_date: entryIndex <= lastIndex ? calendar[entryIndex] : null,
      end_dates: Object.fromEntries(HORIZONS.map(horizon => [horizon, entryIndex + horizon <= lastIndex ? calendar[entryIndex + horizon] : null])),
      nonoverlap_anchor: Object.fromEntries(HORIZONS.map(horizon => [horizon, ordinal % Math.ceil(horizon / CHECKPOINT_STRIDE) === 0])),
    })
  }
  // The data cutoff is a snapshot, never a decision. A drifting calendar must fail loudly here.
  if (checkpoints.length !== spec.calendar.expected_checkpoints) throw Error(`CHECKPOINT_COUNT_DRIFT ${checkpoints.length}`)
  if (checkpoints.at(-1).decision_date !== spec.calendar.expected_last_decision_date) throw Error(`LAST_DECISION_DRIFT ${checkpoints.at(-1).decision_date}`)
  if (checkpoints.some(cp => cp.decision_date === spec.calendar.cutoff)) throw Error('CUTOFF_USED_AS_CHECKPOINT')
  return checkpoints
}

function readQuote(prices, date, id) {
  if (date == null) return null
  const day = prices[date]
  if (!day) throw Error(`PRICE_DATE_ABSENT ${date}`)
  const quote = day[id]
  if (quote === undefined) return null
  const { close, volume } = quote
  // 0 unusable closes were observed across all 93 snapshots; a non-positive close here is a
  // defect in a new packet, not a missing listing. Fail closed instead of silently skipping.
  if (typeof close !== 'number' || !Number.isFinite(close) || close <= 0) throw Error(`PRICE_DEFECT ${date} ${id} ${String(close)}`)
  if (typeof volume !== 'number' || !Number.isFinite(volume) || volume < 0) throw Error(`VOLUME_DEFECT ${date} ${id} ${String(volume)}`)
  return { close, volume }
}

// Signal-side only. A missing future price never removes a member here.
export function eligibilityAt(checkpoint, id, prices) {
  const start = readQuote(prices, checkpoint.signal_start_date, id)
  const signal = readQuote(prices, checkpoint.signal_date, id)
  if (!start) return { eligible: false, reason: 'no_signal_start_price', signal_return: null }
  if (!signal) return { eligible: false, reason: 'no_signal_price', signal_return: null }
  if (!(signal.volume > 0)) return { eligible: false, reason: 'zero_signal_volume', signal_return: null }
  return { eligible: true, reason: null, signal_return: signal.close / start.close - 1 }
}

export function memberSetKey(ids) {
  return [...ids].sort().join(',')
}

// Equal weight, buy and hold, members frozen at the decision. Any missing endpoint makes the
// whole basket unknown; the set is never shrunk to the survivors.
export function basketReturn(members, entryDate, endDate, prices) {
  if (!members.length) return { known: false, reason: 'empty_basket', mean_return_pct: null, missing: [] }
  if (entryDate == null || endDate == null) return { known: false, reason: 'window_immature', mean_return_pct: null, missing: [] }
  const returns = []
  const missing = []
  for (const id of members) {
    const entry = readQuote(prices, entryDate, id)
    const end = readQuote(prices, endDate, id)
    if (!entry || !end) { missing.push(id); continue }
    returns.push(end.close / entry.close - 1)
  }
  if (missing.length) return { known: false, reason: 'missing_endpoint', mean_return_pct: null, missing }
  return { known: true, reason: null, mean_return_pct: mean(returns) * 100, missing: [] }
}

// Conservative bounds, not a tight reachable interval: an unknown comparator is treated as
// arbitrary even when its known members already pin it above or below the target.
export function rankBounds(targetReturnPct, comparators) {
  const known = comparators.filter(entry => entry.known)
  const unknown = comparators.length - known.length
  const strictlyBetter = known.filter(entry => entry.mean_return_pct > targetReturnPct).length
  const lower = 1 + strictlyBetter
  return { rank_lower: lower, rank_upper: lower + unknown, comparator_count: comparators.length, comparator_known_count: known.length, comparator_unknown_count: unknown }
}

export function classifyRank(bounds) {
  if (bounds.rank_upper <= TOP_K) return 'confirmed_hit'
  if (bounds.rank_lower > TOP_K) return 'confirmed_miss'
  return 'ambiguous'
}

function comparatorsForCheckpoint(buckets, checkpoint, prices, eligibleCache) {
  const raw = []
  for (const bucket of buckets) {
    const eligible = bucket.members.filter(id => eligibleCache.get(id).eligible)
    if (eligible.length < MIN_BUCKET_MEMBERS) continue
    raw.push({ bucket_id: bucket.bucket_id, members: eligible, key: memberSetKey(eligible) })
  }
  // Dedup on the post-eligibility frozen set, not on the 2026 raw taxonomy.
  const byKey = new Map()
  for (const entry of raw) {
    const existing = byKey.get(entry.key)
    if (existing) existing.aliases.push(entry.bucket_id)
    else byKey.set(entry.key, { key: entry.key, bucket_id: entry.bucket_id, members: entry.members, aliases: [entry.bucket_id] })
  }
  return { raw_bucket_count: buckets.length, min_members_bucket_count: raw.length, deduped: [...byKey.values()].sort((left, right) => (left.key < right.key ? -1 : 1)) }
}

export function evaluateSixChain({ spec, calendar, checkpoints, prices, universe, buckets, teaching, regimeByDate = {} } = {}) {
  assertSixChainContract(spec)
  if (!Array.isArray(checkpoints) || !checkpoints.length) throw Error('CHECKPOINTS_REQUIRED')
  if (!Array.isArray(teaching) || !teaching.length) throw Error('TEACHING_BASKETS_REQUIRED')

  const basketRows = []
  const selectionRows = []
  const checkpointMeta = []
  const held = new Map(STRATEGIES.map(strategy => [strategy, null]))

  for (const checkpoint of checkpoints) {
    const involved = new Set(buckets.flatMap(bucket => bucket.members))
    for (const basket of teaching) for (const id of basket.members) involved.add(id)
    const eligibleCache = new Map([...involved].map(id => [id, universe.has(id) ? eligibilityAt(checkpoint, id, prices) : { eligible: false, reason: 'not_in_universe', signal_return: null }]))
    const { raw_bucket_count, min_members_bucket_count, deduped } = comparatorsForCheckpoint(buckets, checkpoint, prices, eligibleCache)
    const regime = regimeByDate[checkpoint.decision_date] ?? { trend: null, volatility: null }

    const comparatorReturns = new Map()
    for (const horizon of HORIZONS) {
      comparatorReturns.set(horizon, deduped.map(entry => ({
        key: entry.key,
        ...basketReturn(entry.members, checkpoint.entry_date, checkpoint.end_dates[horizon], prices),
      })))
    }

    const teachingState = []
    for (const basket of teaching) {
      const memberStates = basket.members.map(id => ({ id, ...eligibleCache.get(id) }))
      const eligible = memberStates.every(state => state.eligible)
      const frozen = eligible ? [...basket.members].sort() : []
      const key = eligible ? memberSetKey(frozen) : null
      const signalReturn = eligible ? mean(memberStates.map(state => state.signal_return)) : null
      teachingState.push({ basket, memberStates, eligible, frozen, key, signal_return_pct: eligible ? signalReturn * 100 : null })
    }

    for (const state of teachingState) {
      for (const horizon of HORIZONS) {
        const endDate = checkpoint.end_dates[horizon]
        const row = {
          checkpoint: checkpoint.ordinal,
          session_index: checkpoint.session_index,
          horizon_sessions: horizon,
          nonoverlap_anchor: checkpoint.nonoverlap_anchor[horizon],
          basket_id: state.basket.basket_id,
          members: state.basket.members,
          frozen_members: state.frozen,
          eligible: state.eligible,
          ineligible_members: state.memberStates.filter(member => !member.eligible).map(member => ({ id: member.id, reason: member.reason })),
          signal_start_date: checkpoint.signal_start_date,
          signal_start_date_label: dateLabel(checkpoint.signal_start_date),
          signal_date: checkpoint.signal_date,
          signal_date_label: dateLabel(checkpoint.signal_date),
          entry_date: checkpoint.entry_date,
          entry_date_label: checkpoint.entry_date ? dateLabel(checkpoint.entry_date) : null,
          end_date: endDate,
          end_date_label: endDate ? dateLabel(endDate) : null,
          signal_return_pct: round(state.signal_return_pct),
          technical_regime: { trend: regime.trend, volatility: regime.volatility },
          status: null,
          unresolved_reason: null,
          mean_return_pct: null,
          rank_lower: null,
          rank_upper: null,
          comparator_count: 0,
          comparator_known_count: 0,
          comparator_unknown_count: 0,
          comparator_self_excluded: 0,
          raw_bucket_count,
          min_members_bucket_count,
          deduped_bucket_count: deduped.length,
        }

        if (!state.eligible) {
          row.status = 'ineligible'
        } else if (endDate == null) {
          row.status = 'pending'
        } else {
          const own = basketReturn(state.frozen, checkpoint.entry_date, endDate, prices)
          // Only a comparator with the identical frozen set is removed. Partial overlap stays in.
          const pool = comparatorReturns.get(horizon).filter(entry => entry.key !== state.key)
          row.comparator_self_excluded = comparatorReturns.get(horizon).length - pool.length
          if (!own.known) {
            row.status = 'unresolved'
            row.unresolved_reason = own.reason
            row.missing_members = own.missing
            row.comparator_count = pool.length
            row.comparator_known_count = pool.filter(entry => entry.known).length
            row.comparator_unknown_count = pool.length - row.comparator_known_count
          } else {
            const bounds = rankBounds(own.mean_return_pct, pool)
            row.mean_return_pct = round(own.mean_return_pct)
            Object.assign(row, bounds)
            row.status = classifyRank(bounds)
          }
        }
        basketRows.push(row)
      }
    }

    // Selection is a pre-registered research comparator over the four teaching baskets only.
    const ranked = teachingState.filter(state => state.eligible).sort((left, right) =>
      right.signal_return_pct - left.signal_return_pct || (left.basket.basket_id < right.basket.basket_id ? -1 : 1))
    const positive = ranked.filter(state => state.signal_return_pct > 0)
    for (const strategy of STRATEGIES) {
      const previous = held.get(strategy)
      let selected = null
      let cashReason = null
      if (!ranked.length) {
        cashReason = 'insufficient_eligible_baskets'
      } else if (strategy === 'leader') {
        if (positive.length) selected = positive[0].basket.basket_id
        else cashReason = 'no_positive_momentum'
      } else {
        const keepIndex = ranked.findIndex(state => state.basket.basket_id === previous)
        const keeps = previous != null && keepIndex >= 0 && keepIndex < STICKY_KEEP_RANK && ranked[keepIndex].signal_return_pct > 0
        if (keeps) selected = previous
        else if (positive.length) selected = positive[0].basket.basket_id
        else cashReason = 'no_positive_momentum'
      }
      const action = selected == null ? 'cash' : previous == null ? 'start' : selected === previous ? 'continue' : 'switch'
      held.set(strategy, selected)
      const selectedState = ranked.find(state => state.basket.basket_id === selected) ?? null
      selectionRows.push({
        checkpoint: checkpoint.ordinal,
        strategy,
        signal_date: checkpoint.signal_date,
        signal_date_label: dateLabel(checkpoint.signal_date),
        entry_date: checkpoint.entry_date,
        entry_date_label: checkpoint.entry_date ? dateLabel(checkpoint.entry_date) : null,
        selected_basket_id: selected,
        previous_basket_id: previous,
        action,
        cash_reason: cashReason,
        selected_signal_return_pct: selectedState ? round(selectedState.signal_return_pct) : null,
        eligible_basket_count: ranked.length,
        positive_basket_count: positive.length,
        technical_regime: { trend: regime.trend, volatility: regime.volatility },
        outcomes: Object.fromEntries(HORIZONS.map(horizon => {
          const row = basketRows.find(candidate => candidate.checkpoint === checkpoint.ordinal && candidate.horizon_sessions === horizon && candidate.basket_id === selected)
          return [horizon, row ? { status: row.status, mean_return_pct: row.mean_return_pct, rank_lower: row.rank_lower, rank_upper: row.rank_upper } : { status: 'cash', mean_return_pct: null, rank_lower: null, rank_upper: null }]
        })),
        nonoverlap_anchor: checkpoint.nonoverlap_anchor,
      })
    }

    checkpointMeta.push({
      checkpoint: checkpoint.ordinal,
      signal_date_label: dateLabel(checkpoint.signal_date),
      entry_date_label: checkpoint.entry_date ? dateLabel(checkpoint.entry_date) : null,
      technical_regime: { trend: regime.trend, volatility: regime.volatility },
      raw_bucket_count,
      min_members_bucket_count,
      deduped_bucket_count: deduped.length,
      eligible_stock_count: [...eligibleCache.values()].filter(entry => entry.eligible).length,
      universe_stock_count: universe.size,
    })
  }

  return { basket_rows: basketRows, selection_rows: selectionRows, checkpoints: checkpointMeta, summary: summarise(basketRows, selectionRows), meta: buildMeta(spec, checkpoints, basketRows, universe, buckets, teaching) }
}

const STATUSES = ['ineligible', 'pending', 'unresolved', 'confirmed_hit', 'confirmed_miss', 'ambiguous']

function statusCounts(rows) {
  return Object.fromEntries(STATUSES.map(status => [status, rows.filter(row => row.status === status).length]))
}

// Conservative interval over every mature eligible row. Ambiguous and unresolved rows live in
// the upper bound; they are never dropped to make the rate look tighter.
export function conservativeHitRate(rows) {
  const mature = rows.filter(row => row.status !== 'pending' && row.eligible)
  const counts = statusCounts(rows)
  const denominator = mature.length
  const low = counts.confirmed_hit
  const high = counts.confirmed_hit + counts.ambiguous + counts.unresolved
  return {
    mature_eligible_denominator: denominator,
    mature_including_ineligible_denominator: rows.filter(row => row.status !== 'pending').length,
    confirmed_hit: counts.confirmed_hit,
    confirmed_miss: counts.confirmed_miss,
    ambiguous: counts.ambiguous,
    unresolved: counts.unresolved,
    hit_rate_low: denominator ? round(low / denominator) : null,
    hit_rate_high: denominator ? round(high / denominator) : null,
    interval_note: 'lower bound counts only confirmed_hit; upper bound also counts ambiguous and unresolved. No significance claim.',
  }
}

function summarise(basketRows, selectionRows) {
  const groups = []
  const basketIds = [...new Set(basketRows.map(row => row.basket_id))].sort()
  for (const basketId of basketIds) {
    for (const horizon of HORIZONS) {
      for (const view of ['all', 'nonoverlap_anchors']) {
        const rows = basketRows.filter(row => row.basket_id === basketId && row.horizon_sessions === horizon && (view === 'all' || row.nonoverlap_anchor))
        const returns = rows.map(row => row.mean_return_pct).filter(value => value != null)
        groups.push({
          basket_id: basketId,
          horizon_sessions: horizon,
          view,
          n: rows.length,
          status_counts: statusCounts(rows),
          return_n: returns.length,
          mean_return_pct: round(mean(returns)),
          median_return_pct: round(median(returns)),
          ...conservativeHitRate(rows),
        })
      }
    }
  }
  const selection = []
  const selectionViews = []
  for (const strategy of STRATEGIES) {
    const strategyRows = selectionRows.filter(row => row.strategy === strategy)
    // Views are slices of the one sticky run above. Filtering never re-runs the state machine,
    // so the mainline carried into a 'continue' row is the same one the full run carried.
    for (const horizon of HORIZONS) {
      for (const [view, include] of Object.entries(SELECTION_VIEWS)) {
        const rows = strategyRows.filter(row => include(row, horizon))
        selectionViews.push({ strategy, horizon_sessions: horizon, view, ...selectionOutcomeStats(rows, horizon) })
      }
    }
  }
  for (const strategy of STRATEGIES) {
    const rows = selectionRows.filter(row => row.strategy === strategy)
    for (const horizon of HORIZONS) {
      const outcomes = rows.map(row => row.outcomes[horizon])
      const returns = outcomes.map(outcome => outcome.mean_return_pct).filter(value => value != null)
      selection.push({
        strategy,
        horizon_sessions: horizon,
        n: rows.length,
        cash: rows.filter(row => row.selected_basket_id == null).length,
        cash_reasons: Object.fromEntries(['no_positive_momentum', 'insufficient_eligible_baskets'].map(reason => [reason, rows.filter(row => row.cash_reason === reason).length])),
        switches: rows.filter(row => row.action === 'switch').length,
        starts: rows.filter(row => row.action === 'start').length,
        continues: rows.filter(row => row.action === 'continue').length,
        status_counts: Object.fromEntries([...STATUSES, 'cash'].map(status => [status, outcomes.filter(outcome => outcome.status === status).length])),
        return_n: returns.length,
        mean_return_pct: round(mean(returns)),
        median_return_pct: round(median(returns)),
      })
    }
  }
  return { baskets: groups, selection, selection_views: selectionViews }
}

// The three views the brief asks for. Each is a filter over the already-computed selection rows.
export const SELECTION_VIEWS = {
  all: () => true,
  new_or_switch: row => row.action === 'start' || row.action === 'switch',
  nonoverlap_anchors: (row, horizon) => row.nonoverlap_anchor[horizon] === true,
}

// Hit counts for a selection slice. The denominator is mature rows that actually held a basket:
// a cash row has no rank to be right or wrong about, and a pending row has no outcome yet.
// Both stay visible as their own counts instead of being folded into 0-return wins.
function selectionOutcomeStats(rows, horizon) {
  const outcomes = rows.map(row => ({ ...row.outcomes[horizon], cash: row.selected_basket_id == null }))
  const count = status => outcomes.filter(outcome => outcome.status === status).length
  const cash = outcomes.filter(outcome => outcome.cash).length
  const eligibleDenominator = outcomes.filter(outcome => !outcome.cash && outcome.status !== 'pending').length
  const confirmedHit = count('confirmed_hit')
  const upper = confirmedHit + count('ambiguous') + count('unresolved')
  const returns = outcomes.map(outcome => outcome.mean_return_pct).filter(value => value != null)
  return {
    n: rows.length,
    confirmed_hit: confirmedHit,
    confirmed_miss: count('confirmed_miss'),
    ambiguous: count('ambiguous'),
    unresolved: count('unresolved'),
    pending: count('pending'),
    ineligible: count('ineligible'),
    cash,
    cash_reasons: Object.fromEntries(['no_positive_momentum', 'insufficient_eligible_baskets']
      .map(reason => [reason, rows.filter(row => row.cash_reason === reason).length])),
    eligible_denominator: eligibleDenominator,
    hit_rate_low: eligibleDenominator ? round(confirmedHit / eligibleDenominator) : null,
    hit_rate_high: eligibleDenominator ? round(upper / eligibleDenominator) : null,
    return_n: returns.length,
    mean_return_pct: round(mean(returns)),
    median_return_pct: round(median(returns)),
    switches: rows.filter(row => row.action === 'switch').length,
    starts: rows.filter(row => row.action === 'start').length,
    continues: rows.filter(row => row.action === 'continue').length,
    slice_note: 'view is a filter over the single sticky run; the state machine is never re-run per view',
  }
}

function buildMeta(spec, checkpoints, basketRows, universe, buckets, teaching) {
  const observations = [...universe.values()].map(entry => entry.observed_on)
  // The provider's own fetch day is the newest observation present, not a wall clock reading.
  const fetchDay = observations.length ? observations.reduce((best, date) => (date > best ? date : best), observations[0]) : null
  return {
    schema_version: 1,
    study_id: spec.study_id,
    conclusion_class: spec.conclusion_class,
    pit_claimed: false,
    user_target_validated: false,
    signal_sessions: SIGNAL_SESSIONS,
    checkpoint_stride_sessions: CHECKPOINT_STRIDE,
    horizons: HORIZONS,
    top_k: TOP_K,
    min_bucket_members: MIN_BUCKET_MEMBERS,
    weighting: 'equal_weight',
    checkpoints: checkpoints.length,
    first_decision_label: dateLabel(checkpoints[0].decision_date),
    last_decision_label: dateLabel(checkpoints.at(-1).decision_date),
    cutoff_label: dateLabel(spec.calendar.cutoff),
    cutoff_is_checkpoint: false,
    universe_stock_count: universe.size,
    universe_fetch_day: fetchDay,
    universe_fetch_day_label: fetchDay ? dateLabel(fetchDay) : null,
    universe_stale_observation_count: observations.filter(date => date !== fetchDay).length,
    taxonomy_bucket_count: buckets.length,
    teaching_basket_count: teaching.length,
    teaching_baskets_excluded: spec.teaching_baskets.excluded.map(entry => ({ basket_id: entry.basket_id, reason: entry.reason })),
    basket_rows: basketRows.length,
    expected_basket_rows: teaching.length * checkpoints.length * HORIZONS.length,
    rules: {
      universe_exclusion: '排除清單比對 latest same-day 的每一個 industry_category；任一命中就排除，不用字串長度挑一個代表',
      universe_display_category: '最長字串只是 display label，不是已解析的階層葉節點（1707 的最長字串是上層「化學生技醫療」）；沒有任何計算讀它',
      universe_identity: '無有效日曆 ISO 日期列、或 latest same-day 的 type 互相衝突 → 身分 unknown、排除、單獨列數',
      universe_observation: 'latest ISO 列是「最新有效觀察」；它不證明存續、不證明下市日、不證明下市覆蓋完整',
      eligibility: '訊號日 t 與 t-60 皆有正還原收盤價、t 有正成交量；未來端點缺失不影響 eligibility',
      eligibility_limit: '只驗 t-60 與 t 兩點，未驗中間 59 個交易日連續性（只封存 93 個日期）',
      dedup: 'eligibility 之後的凍結成員集合排序後作 key；相同集合視為同一籃，保留 aliases',
      self_exclusion: '只排除凍結集合完全相同的 comparator，部分重疊者保留',
      rank_bounds: 'lower = 1 + 已知嚴格勝出數；upper = lower + 未知數；等值不算超越；此為保守界非最緊界',
      unresolved: '凍結成員任一缺 entry 或 end 價 → 整籃 unresolved，不縮集合',
      cash: 'cash 報酬記 null 不記 0',
      statistics: '重疊窗、跨桶重複成員、非 PIT 分類；不產生任何信賴區間或 p 值',
      out_of_scope: '本模組不驗證母體本身的歷史完整性，也不驗證分類的 point-in-time 正確性',
    },
  }
}

export const SIX_CHAIN_SPEC = { SIGNAL_SESSIONS, CHECKPOINT_STRIDE, HORIZONS, TOP_K, MIN_BUCKET_MEMBERS, STICKY_KEEP_RANK, STRATEGIES, STATUSES }
