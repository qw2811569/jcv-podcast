import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { fileURLToPath } from 'node:url'
import {
  assertSixChainContract, basketReturn, buildBuckets, buildCheckpoints, classifyRank, conservativeHitRate,
  eligibilityAt, evaluateSixChain, isValidIsoDate, pickDisplayCategory, rankBounds, resolveUniverse,
} from './six-chain-engine.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const readProbeRows = name => JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(HERE, 'data/classification-probe', `${name}.json.gz`)))).data

// ---------- fixtures ----------

function makeSpec(overrides = {}) {
  return {
    study_id: 'six-chain-teaching-basket-exploratory-v1',
    user_target_validated: false,
    pit_claimed: false,
    conclusion_class: 'EXPLORATORY_RESTATED_CLASSIFICATION',
    calendar: { checkpoint_step_sessions: 20, evaluation_start: 'C060', expected_checkpoints: 2, expected_last_decision_date: 'C080', cutoff: 'C142' },
    windows: { signal_sessions: 60, primary_horizon_sessions: 60, diagnostic_horizon_sessions: 20 },
    comparator_taxonomy: { min_eligible_members: 5, declared_bucket_count: 2 },
    weighting: { primary: 'equal_weight', cap_rule: null },
    universe: { id_pattern: '^\\d{4}$', allowed_types: ['twse', 'tpex'], excluded_industry_categories: ['ETF', '存託憑證', '創新板股票'] },
    teaching_baskets: {
      as_of: '2026-09-01',
      included: [{ basket_id: 'a', members: [] }, { basket_id: 'b', members: [] }, { basket_id: 'c', members: [] }, { basket_id: 'd', members: [] }],
      excluded: [{ basket_id: 'hbm', reason: '0 TW' }],
    },
    ...overrides,
  }
}

// Synthetic calendar with sortable ISO dates: 2023-01-01 + n days is not a trading calendar,
// but the engine only requires strictly increasing valid ISO dates.
function makeCalendar(n) {
  const out = []
  for (let index = 0; index < n; index++) {
    const day = new Date(Date.UTC(2023, 0, 1) + index * 86400000)
    out.push(day.toISOString().slice(0, 10))
  }
  return out
}

// 143 sessions: checkpoints at index 60, 80, 100, 120, 140.
// 80 + 1 + 60 = 141 <= 142, so ordinals 0-1 mature at H=60 and 2-4 stay pending.
const CAL = makeCalendar(143)
const specForCal = () => makeSpec({
  calendar: { checkpoint_step_sessions: 20, evaluation_start: CAL[60], expected_checkpoints: 5, expected_last_decision_date: CAL[140], cutoff: CAL[142] },
})

// Selection is decided entirely on the signal side, so a 100-session calendar with exactly two
// checkpoints is enough — and it keeps every checkpoint's dates disjoint. On the 143-session
// calendar checkpoint 3's signal start IS checkpoint 0's signal date, so writing prices per
// checkpoint would silently overwrite the earlier checkpoint's own signal.
const CAL_SHORT = makeCalendar(100)
const specShort = () => makeSpec({
  calendar: { checkpoint_step_sessions: 20, evaluation_start: CAL_SHORT[60], expected_checkpoints: 2, expected_last_decision_date: CAL_SHORT[80], cutoff: CAL_SHORT[99] },
})

function priceTable(spec, calendar, closes) {
  const checkpoints = buildCheckpoints(calendar, spec)
  const dates = new Set()
  for (const checkpoint of checkpoints) {
    dates.add(checkpoint.signal_start_date)
    dates.add(checkpoint.signal_date)
    for (const date of [checkpoint.entry_date, ...Object.values(checkpoint.end_dates)]) if (date) dates.add(date)
  }
  const prices = {}
  for (const date of dates) {
    prices[date] = {}
    for (const [id, value] of Object.entries(closes)) {
      if (value === null) continue
      prices[date][id] = { close: typeof value === 'function' ? value(date) : value, volume: 1000 }
    }
  }
  return { checkpoints, prices }
}

// ---------- contract ----------

test('contract rejects every drifted rule the spec could quietly restate', () => {
  assert.equal(assertSixChainContract(makeSpec()), true)
  const drifts = [
    { study_id: 'something-else' },
    { user_target_validated: true },
    { pit_claimed: true },
    { calendar: { ...makeSpec().calendar, checkpoint_step_sessions: 10 } },
    { windows: { signal_sessions: 30, primary_horizon_sessions: 60, diagnostic_horizon_sessions: 20 } },
    { windows: { signal_sessions: 60, primary_horizon_sessions: 40, diagnostic_horizon_sessions: 20 } },
    { comparator_taxonomy: { min_eligible_members: 3, declared_bucket_count: 2 } },
    { weighting: { primary: 'cap_weight', cap_rule: 0.2 } },
    { weighting: { primary: 'equal_weight', cap_rule: 0.2 } },
  ]
  for (const drift of drifts) {
    assert.throws(() => assertSixChainContract(makeSpec(drift)), /SPEC_ENGINE_MISMATCH/, JSON.stringify(drift))
  }
  const spec = makeSpec()
  spec.teaching_baskets = { ...spec.teaching_baskets, included: spec.teaching_baskets.included.slice(0, 3) }
  assert.throws(() => assertSixChainContract(spec), /teaching_baskets.included/)
})

// ---------- universe ----------

test("the literal string 'None' never wins the latest-date comparison", () => {
  const rows = [
    { stock_id: '1101', industry_category: '水泥工業', stock_name: '台泥', type: 'twse', date: '2020-06-03' },
    { stock_id: '1101', industry_category: '水泥工業', stock_name: '台泥', type: 'twse', date: 'None' },
    { stock_id: '1102', industry_category: '水泥工業', stock_name: '亞泥', type: 'twse', date: 'None' },
  ]
  const { universe, rejected, non_iso_date_values } = resolveUniverse(rows, makeSpec())
  assert.equal(universe.get('1101').observed_on, '2020-06-03')
  assert.deepEqual(rejected.unknown_identity, ['1102'], 'a stock with only None rows is unknown, not guessed')
  assert.deepEqual(non_iso_date_values, ['None'])
})

test('DR, ETF, innovation board and emerging rows are excluded; ordinary shares survive', () => {
  const rows = [
    { stock_id: '2330', industry_category: '半導體業', stock_name: '台積電', type: 'twse', date: '2026-09-09' },
    { stock_id: '9103', industry_category: '存託憑證', stock_name: '美德醫療-DR', type: 'twse', date: '2026-09-09' },
    { stock_id: '0050', industry_category: 'ETF', stock_name: '元大台灣50', type: 'twse', date: '2026-09-09' },
    { stock_id: '6869', industry_category: '創新板股票', stock_name: '雲豹能源-創', type: 'twse', date: '2026-09-09' },
    { stock_id: '7777', industry_category: '半導體業', stock_name: '興櫃股', type: 'emerging', date: '2026-09-09' },
    { stock_id: '00940', industry_category: 'ETF', stock_name: '五碼ETF', type: 'twse', date: '2026-09-09' },
  ]
  const { universe, rejected } = resolveUniverse(rows, makeSpec())
  assert.deepEqual([...universe.keys()], ['2330'])
  assert.deepEqual(rejected.excluded_category.sort(), ['0050', '6869', '9103'])
  assert.deepEqual(rejected.excluded_type, ['7777'])
  assert.equal(universe.has('00940'), false, 'five-digit ids never enter the four-digit universe')
})

test('same-day parent and child categories are one hierarchy, not a reclassification', () => {
  const rows = [
    { stock_id: '2330', industry_category: '電子工業', stock_name: '台積電', type: 'twse', date: '2026-09-09' },
    { stock_id: '2330', industry_category: '半導體業', stock_name: '台積電', type: 'twse', date: '2026-09-09' },
  ]
  const { universe } = resolveUniverse(rows, makeSpec())
  assert.deepEqual(universe.get('2330').industry_categories_same_day, ['半導體業', '電子工業'])
  assert.equal(universe.get('2330').industry_category_display, '半導體業')
})

test('the longest same-day name is a display label, not a resolved hierarchy leaf', () => {
  // 1707 is the live counterexample: the longest string is the broad parent group.
  const rows = readProbeRows('query-2').filter(row => String(row.stock_id) === '1707')
  const { universe } = resolveUniverse(rows, makeSpec())
  const entry = universe.get('1707')
  assert.deepEqual(entry.industry_categories_same_day, ['化學生技醫療', '生技醫療業'])
  assert.equal(entry.industry_category_display, '化學生技醫療', 'the longer name here is the parent, so this field cannot be called a leaf')
  assert.equal(pickDisplayCategory(['生技醫療業', '化學生技醫療']), '化學生技醫療')
  // Nothing downstream may read it: buckets come from query-0, keyed by industry|sub_industry.
  const buckets = buildBuckets([{ stock_id: '1707', industry: '製藥', sub_industry: '保健食品' }], universe)
  assert.deepEqual(buckets.map(bucket => bucket.bucket_id), ['製藥|保健食品'])
})

test('a same-day exclusion hit beats a longer sibling name: the ten innovation-board leaks', () => {
  // Raw counterexample from the archived original, not a synthetic row. Ranking the longest
  // category and testing only that one let these ten into the population.
  const leaked = ['2432', '4195', '6534', '6645', '6924', '6949', '6955', '7631', '7803', '7827']
  const rows = readProbeRows('query-2')
  const spec = makeSpec({ universe: { id_pattern: '^\\d{4}$', allowed_types: ['twse', 'tpex'], excluded_industry_categories: ['ETF', '存託憑證', 'ETN', '受益證券', '債券', '創新板股票', '創新版股票'] } })
  const { universe, rejected } = resolveUniverse(rows, spec)

  const sameDay2432 = rows.filter(row => String(row.stock_id) === '2432' && row.date === '2026-09-09')
  assert.deepEqual([...new Set(sameDay2432.map(row => row.industry_category))].sort(), ['創新板股票', '電子工業', '電腦及週邊設備業'])
  assert.ok('電腦及週邊設備業'.length > '創新板股票'.length, 'the excluded category really is the shorter name here')

  for (const id of leaked) {
    assert.equal(universe.has(id), false, `${id} carries 創新板股票 on its latest observation and must be excluded`)
    assert.ok(rejected.excluded_category.includes(id), `${id} must be counted as an excluded category, not silently dropped`)
  }
  // Calibrating the other side: an ordinary share with a long name is still accepted.
  assert.equal(universe.has('2330'), true)
})

test('a same-day type conflict leaves the identity unknown instead of picking a venue', () => {
  const rows = [
    { stock_id: '1234', industry_category: '半導體業', stock_name: '衝突股', type: 'twse', date: '2026-09-09' },
    { stock_id: '1234', industry_category: '電子工業', stock_name: '衝突股', type: 'tpex', date: '2026-09-09' },
    { stock_id: '1235', industry_category: '半導體業', stock_name: '單一市場', type: 'twse', date: '2026-09-09' },
  ]
  const { universe, rejected } = resolveUniverse(rows, makeSpec())
  assert.deepEqual([...universe.keys()], ['1235'])
  assert.deepEqual(rejected.unknown_identity_conflicting_type, ['1234'])
  assert.deepEqual(rejected.unknown_identity, [], 'a conflict is counted separately from "no dated row at all"')
  assert.deepEqual(rejected.excluded_type, [], 'a conflict is not a type exclusion: neither venue was chosen')
})

test('a date that matches the pattern but is not a day never wins the latest comparison', () => {
  assert.equal(isValidIsoDate('2026-02-30'), false)
  assert.equal(isValidIsoDate('2026-13-01'), false)
  assert.equal(isValidIsoDate('2026-09-09'), true)
  const rows = [
    { stock_id: '1101', industry_category: '水泥工業', stock_name: '台泥', type: 'twse', date: '2020-06-03' },
    { stock_id: '1101', industry_category: '創新板股票', stock_name: '台泥', type: 'twse', date: '2026-02-30' },
  ]
  const { universe, non_iso_date_values } = resolveUniverse(rows, makeSpec())
  assert.equal(universe.get('1101').observed_on, '2020-06-03', 'an impossible day cannot become the latest observation')
  assert.deepEqual(non_iso_date_values, ['2026-02-30'])
})

test('buildBuckets keeps only universe members and is stable', () => {
  const universe = new Map([['1111', {}], ['2222', {}]])
  const buckets = buildBuckets([
    { stock_id: '2222', industry: '半導體', sub_industry: '晶圓製造' },
    { stock_id: '1111', industry: '半導體', sub_industry: '晶圓製造' },
    { stock_id: '9999', industry: '半導體', sub_industry: '晶圓製造' },
  ], universe)
  assert.equal(buckets.length, 1)
  assert.deepEqual(buckets[0].members, ['1111', '2222'])
})

// ---------- calendar ----------

test('the data cutoff is a snapshot and can never become a checkpoint', () => {
  const spec = specForCal()
  const checkpoints = buildCheckpoints(CAL, spec)
  assert.equal(checkpoints.length, 5)
  assert.equal(checkpoints.at(-1).decision_date, CAL[140])
  assert.ok(!checkpoints.some(checkpoint => checkpoint.decision_date === spec.calendar.cutoff))
  assert.throws(() => buildCheckpoints(CAL, makeSpec({ calendar: { ...spec.calendar, expected_checkpoints: 6 } })), /CHECKPOINT_COUNT_DRIFT/)
  assert.throws(() => buildCheckpoints(CAL, makeSpec({ calendar: { ...spec.calendar, expected_last_decision_date: CAL[100] } })), /LAST_DECISION_DRIFT/)
  assert.throws(() => buildCheckpoints(CAL, makeSpec({ calendar: { ...spec.calendar, cutoff: CAL[140] } })), /CUTOFF_USED_AS_CHECKPOINT/)
})

test('signal and outcome windows share no return interval', () => {
  const checkpoints = buildCheckpoints(CAL, specForCal())
  const [first] = checkpoints
  assert.equal(CAL.indexOf(first.signal_date) - CAL.indexOf(first.signal_start_date), 60)
  assert.equal(CAL.indexOf(first.entry_date), CAL.indexOf(first.signal_date) + 1)
  assert.equal(CAL.indexOf(first.end_dates[60]), CAL.indexOf(first.entry_date) + 60)
  assert.deepEqual(checkpoints.map(cp => cp.nonoverlap_anchor[60]), [true, false, false, true, false])
  assert.deepEqual(checkpoints.map(cp => cp.nonoverlap_anchor[20]), [true, true, true, true, true])
})

// ---------- eligibility ----------

test('eligibility reads only the signal side; a missing future price never removes a member', () => {
  const spec = specForCal()
  const { checkpoints, prices } = priceTable(spec, CAL, { 1111: 100 })
  const [checkpoint] = checkpoints
  assert.equal(eligibilityAt(checkpoint, '1111', prices).eligible, true)
  delete prices[checkpoint.end_dates[60]]['1111']
  assert.equal(eligibilityAt(checkpoint, '1111', prices).eligible, true, 'future gap must not touch signal-side eligibility')
  delete prices[checkpoint.signal_start_date]['1111']
  assert.deepEqual(eligibilityAt(checkpoint, '1111', prices), { eligible: false, reason: 'no_signal_start_price', signal_return: null })
})

test('zero trading volume at the signal date is ineligible', () => {
  const spec = specForCal()
  const { checkpoints, prices } = priceTable(spec, CAL, { 1111: 100 })
  prices[checkpoints[0].signal_date]['1111'].volume = 0
  assert.equal(eligibilityAt(checkpoints[0], '1111', prices).reason, 'zero_signal_volume')
})

test('a non-positive close is a data defect and stops the run instead of being skipped', () => {
  const spec = specForCal()
  const { checkpoints, prices } = priceTable(spec, CAL, { 1111: 100 })
  prices[checkpoints[0].signal_date]['1111'].close = 0
  assert.throws(() => eligibilityAt(checkpoints[0], '1111', prices), /PRICE_DEFECT/)
})

// ---------- basket return ----------

test('a basket with one missing endpoint is unresolved and is never shrunk to the survivors', () => {
  const spec = specForCal()
  const { checkpoints, prices } = priceTable(spec, CAL, { 1111: 100, 2222: 100 })
  const [checkpoint] = checkpoints
  prices[checkpoint.end_dates[60]]['1111'] = { close: 200, volume: 1 }
  prices[checkpoint.end_dates[60]]['2222'] = { close: 150, volume: 1 }
  const both = basketReturn(['1111', '2222'], checkpoint.entry_date, checkpoint.end_dates[60], prices)
  assert.equal(both.known, true)
  assert.equal(Math.round(both.mean_return_pct), 75, 'equal weight mean of +100% and +50%')
  delete prices[checkpoint.end_dates[60]]['1111']
  const gap = basketReturn(['1111', '2222'], checkpoint.entry_date, checkpoint.end_dates[60], prices)
  assert.deepEqual({ known: gap.known, reason: gap.reason, missing: gap.missing, value: gap.mean_return_pct }, { known: false, reason: 'missing_endpoint', missing: ['1111'], value: null })
})

// ---------- ranking ----------

test('an equal return is not a better return, and unknowns only widen the upper bound', () => {
  const comparators = [
    { known: true, mean_return_pct: 10 },
    { known: true, mean_return_pct: 5 },
    { known: true, mean_return_pct: 5 },
    { known: false, mean_return_pct: null },
    { known: false, mean_return_pct: null },
  ]
  const bounds = rankBounds(5, comparators)
  assert.deepEqual(bounds, { rank_lower: 2, rank_upper: 4, comparator_count: 5, comparator_known_count: 3, comparator_unknown_count: 2 })
  assert.equal(rankBounds(10.0000001, comparators).rank_lower, 1)
  assert.equal(rankBounds(9.9999999, comparators).rank_lower, 2)
})

test('confirmed hit and miss need the whole bound on one side of three', () => {
  assert.equal(classifyRank({ rank_lower: 1, rank_upper: 3 }), 'confirmed_hit')
  assert.equal(classifyRank({ rank_lower: 4, rank_upper: 9 }), 'confirmed_miss')
  assert.equal(classifyRank({ rank_lower: 3, rank_upper: 4 }), 'ambiguous')
  assert.equal(classifyRank({ rank_lower: 1, rank_upper: 4 }), 'ambiguous')
})

test('the conservative interval keeps ambiguous and unresolved instead of dropping them', () => {
  const rows = [
    { status: 'confirmed_hit', eligible: true }, { status: 'confirmed_miss', eligible: true },
    { status: 'ambiguous', eligible: true }, { status: 'unresolved', eligible: true },
    { status: 'pending', eligible: true }, { status: 'ineligible', eligible: false },
  ]
  const interval = conservativeHitRate(rows)
  assert.equal(interval.mature_eligible_denominator, 4)
  assert.equal(interval.mature_including_ineligible_denominator, 5)
  assert.equal(interval.hit_rate_low, 0.25)
  assert.equal(interval.hit_rate_high, 0.75, 'ambiguous and unresolved sit in the upper bound, not in the bin')
})

// ---------- integration on synthetic data ----------

function runSynthetic({ closes, teaching, buckets, universeIds }) {
  const spec = specForCal()
  const { checkpoints, prices } = priceTable(spec, CAL, closes)
  const universe = new Map((universeIds ?? Object.keys(closes)).map(id => [id, { id }]))
  return {
    prices,
    checkpoints,
    results: evaluateSixChain({
      spec, calendar: CAL, checkpoints, prices, universe, buckets, teaching,
      regimeByDate: Object.fromEntries(checkpoints.map(cp => [cp.decision_date, { trend: 'up', volatility: 'low' }])),
    }),
  }
}

const flatCloses = ids => Object.fromEntries(ids.map(id => [id, 100]))

test('dedup happens after eligibility, so two buckets that collapse to one set get one seat', () => {
  // R4-A reproduction: {A..E,X} and {A..E,Y}; X and Y are both ineligible at the signal.
  const ids = ['1001', '1002', '1003', '1004', '1005', '1006', '1007', '2001', '2002', '2003', '2004', '2005']
  const closes = flatCloses(ids)
  const buckets = [
    { bucket_id: 'chain|left', members: ['1001', '1002', '1003', '1004', '1005', '1006'] },
    { bucket_id: 'chain|right', members: ['1001', '1002', '1003', '1004', '1005', '1007'] },
    { bucket_id: 'other|only', members: ['2001', '2002', '2003', '2004', '2005'] },
  ]
  const teaching = [{ basket_id: 'a', members: ['2001'] }, { basket_id: 'b', members: ['2002'] }, { basket_id: 'c', members: ['2003'] }, { basket_id: 'd', members: ['2004'] }]
  const withX = runSynthetic({ closes, teaching, buckets })
  assert.equal(withX.results.checkpoints[0].deduped_bucket_count, 3, 'X and Y eligible: three distinct sets')

  // Make X and Y ineligible by removing their signal-start price.
  const spec = specForCal()
  const table = priceTable(spec, CAL, closes)
  for (const checkpoint of table.checkpoints) {
    delete table.prices[checkpoint.signal_start_date]['1006']
    delete table.prices[checkpoint.signal_start_date]['1007']
  }
  const universe = new Map(ids.map(id => [id, { id }]))
  const collapsed = evaluateSixChain({
    spec, calendar: CAL, checkpoints: table.checkpoints, prices: table.prices, universe, buckets, teaching,
    regimeByDate: Object.fromEntries(table.checkpoints.map(cp => [cp.decision_date, { trend: 'up', volatility: 'low' }])),
  })
  assert.equal(collapsed.checkpoints[0].min_members_bucket_count, 3)
  assert.equal(collapsed.checkpoints[0].deduped_bucket_count, 2, 'left and right froze to the same five stocks: one seat, not two')
})

test('an identical comparator is dropped but a merely overlapping one stays', () => {
  const ids = ['1001', '1002', '1003', '1004', '1005', '1006']
  const closes = flatCloses(ids)
  const buckets = [
    { bucket_id: 'same|set', members: ['1001', '1002', '1003', '1004', '1005'] },
    { bucket_id: 'overlap|set', members: ['1001', '1002', '1003', '1004', '1006'] },
  ]
  const teaching = [
    { basket_id: 'twin', members: ['1001', '1002', '1003', '1004', '1005'] },
    { basket_id: 'b', members: ['1001'] }, { basket_id: 'c', members: ['1002'] }, { basket_id: 'd', members: ['1003'] },
  ]
  const { results } = runSynthetic({ closes, teaching, buckets })
  const twin = results.basket_rows.find(row => row.basket_id === 'twin' && row.horizon_sessions === 60 && row.status !== 'pending')
  const other = results.basket_rows.find(row => row.basket_id === 'b' && row.horizon_sessions === 60 && row.status !== 'pending')
  assert.equal(twin.comparator_self_excluded, 1)
  assert.equal(twin.comparator_count, 1, 'only the byte-identical frozen set is removed')
  assert.equal(other.comparator_self_excluded, 0)
  assert.equal(other.comparator_count, 2)
})

test('an ineligible member makes the whole teaching basket ineligible, not a smaller winner set', () => {
  const ids = ['1001', '1002', '1003', '1004', '1005', '3001', '3002']
  const closes = flatCloses(ids)
  const spec = specForCal()
  const table = priceTable(spec, CAL, closes)
  for (const checkpoint of table.checkpoints) delete table.prices[checkpoint.signal_date]['3002']
  const teaching = [
    { basket_id: 'a', members: ['3001', '3002'] }, { basket_id: 'b', members: ['1001'] },
    { basket_id: 'c', members: ['1002'] }, { basket_id: 'd', members: ['1003'] },
  ]
  const results = evaluateSixChain({
    spec, calendar: CAL, checkpoints: table.checkpoints, prices: table.prices,
    universe: new Map(ids.map(id => [id, { id }])),
    buckets: [{ bucket_id: 'x|y', members: ['1001', '1002', '1003', '1004', '1005'] }],
    teaching,
    regimeByDate: Object.fromEntries(table.checkpoints.map(cp => [cp.decision_date, { trend: 'up', volatility: 'low' }])),
  })
  const rows = results.basket_rows.filter(row => row.basket_id === 'a')
  assert.ok(rows.every(row => row.status === 'ineligible'))
  assert.ok(rows.every(row => row.mean_return_pct === null && row.rank_lower === null))
  assert.deepEqual(rows[0].ineligible_members, [{ id: '3002', reason: 'no_signal_price' }])
  assert.deepEqual(rows[0].frozen_members, [], 'never freeze the surviving subset')
})

test('horizons are independent: a missing 60-session endpoint leaves the 20-session row resolved', () => {
  const ids = ['1001', '1002', '1003', '1004', '1005', '4001']
  const closes = flatCloses(ids)
  const spec = specForCal()
  const table = priceTable(spec, CAL, closes)
  const [checkpoint] = table.checkpoints
  delete table.prices[checkpoint.end_dates[60]]['4001']
  const results = evaluateSixChain({
    spec, calendar: CAL, checkpoints: table.checkpoints, prices: table.prices,
    universe: new Map(ids.map(id => [id, { id }])),
    buckets: [{ bucket_id: 'x|y', members: ['1001', '1002', '1003', '1004', '1005'] }],
    teaching: [{ basket_id: 'a', members: ['4001'] }, { basket_id: 'b', members: ['1001'] }, { basket_id: 'c', members: ['1002'] }, { basket_id: 'd', members: ['1003'] }],
    regimeByDate: Object.fromEntries(table.checkpoints.map(cp => [cp.decision_date, { trend: 'up', volatility: 'low' }])),
  })
  const rows = results.basket_rows.filter(row => row.basket_id === 'a' && row.checkpoint === 0)
  assert.equal(rows.find(row => row.horizon_sessions === 60).status, 'unresolved')
  assert.notEqual(rows.find(row => row.horizon_sessions === 20).status, 'unresolved')
})

test('cash is not a zero-return win and data starvation is not negative momentum', () => {
  const ids = ['1001', '1002', '1003', '1004', '1005', '5001', '5002', '5003', '5004']
  // Every teaching stock falls from the signal start to the signal date: momentum is negative.
  const closes = { ...flatCloses(['1001', '1002', '1003', '1004', '1005']) }
  const spec = specShort()
  const table = priceTable(spec, CAL_SHORT, closes)
  for (const checkpoint of table.checkpoints) {
    for (const id of ['5001', '5002', '5003', '5004']) {
      table.prices[checkpoint.signal_start_date][id] = { close: 200, volume: 1 }
      table.prices[checkpoint.signal_date][id] = { close: 100, volume: 1 }
      if (checkpoint.entry_date) table.prices[checkpoint.entry_date][id] = { close: 100, volume: 1 }
      for (const date of Object.values(checkpoint.end_dates)) if (date) table.prices[date][id] = { close: 100, volume: 1 }
    }
  }
  const common = {
    spec, calendar: CAL_SHORT, checkpoints: table.checkpoints, prices: table.prices,
    universe: new Map(ids.map(id => [id, { id }])),
    buckets: [{ bucket_id: 'x|y', members: ['1001', '1002', '1003', '1004', '1005'] }],
    regimeByDate: Object.fromEntries(table.checkpoints.map(cp => [cp.decision_date, { trend: 'up', volatility: 'low' }])),
  }
  const negative = evaluateSixChain({
    ...common,
    teaching: [{ basket_id: 'a', members: ['5001'] }, { basket_id: 'b', members: ['5002'] }, { basket_id: 'c', members: ['5003'] }, { basket_id: 'd', members: ['5004'] }],
  })
  for (const row of negative.selection_rows) {
    assert.equal(row.selected_basket_id, null)
    assert.equal(row.cash_reason, 'no_positive_momentum')
    assert.equal(row.outcomes[20].mean_return_pct, null, 'cash carries no position and no zero return')
    assert.equal(row.outcomes[20].status, 'cash')
  }

  // Now make every teaching stock ineligible: the reason must change, not stay 'no momentum'.
  const starved = { ...table.prices }
  for (const checkpoint of table.checkpoints) for (const id of ['5001', '5002', '5003', '5004']) delete starved[checkpoint.signal_date][id]
  const empty = evaluateSixChain({
    ...common, prices: starved,
    teaching: [{ basket_id: 'a', members: ['5001'] }, { basket_id: 'b', members: ['5002'] }, { basket_id: 'c', members: ['5003'] }, { basket_id: 'd', members: ['5004'] }],
  })
  for (const row of empty.selection_rows) assert.equal(row.cash_reason, 'insufficient_eligible_baskets')
})

test('sticky holds while the mainline stays in the top two and switches when it drops to third', () => {
  const spec = specShort()
  const ids = ['1001', '1002', '1003', '1004', '1005', '6001', '6002', '6003', '6004']
  const table = priceTable(spec, CAL_SHORT, flatCloses(['1001', '1002', '1003', '1004', '1005']))
  // Ordinal 0 ranks a > b > c > d. At ordinal 1 a drops to third and must be dropped.
  const signalByOrdinal = [
    { 6001: 140, 6002: 130, 6003: 120, 6004: 110 },
    { 6001: 120, 6002: 150, 6003: 140, 6004: 110 },
  ]
  for (const checkpoint of table.checkpoints) {
    for (const id of ['6001', '6002', '6003', '6004']) {
      table.prices[checkpoint.signal_start_date][id] = { close: 100, volume: 1 }
      table.prices[checkpoint.signal_date][id] = { close: signalByOrdinal[checkpoint.ordinal][id], volume: 1 }
      for (const date of [checkpoint.entry_date, ...Object.values(checkpoint.end_dates)]) if (date) table.prices[date][id] = { close: 100, volume: 1 }
    }
  }
  const results = evaluateSixChain({
    spec, calendar: CAL_SHORT, checkpoints: table.checkpoints, prices: table.prices,
    universe: new Map(ids.map(id => [id, { id }])),
    buckets: [{ bucket_id: 'x|y', members: ['1001', '1002', '1003', '1004', '1005'] }],
    teaching: [{ basket_id: 'a', members: ['6001'] }, { basket_id: 'b', members: ['6002'] }, { basket_id: 'c', members: ['6003'] }, { basket_id: 'd', members: ['6004'] }],
    regimeByDate: Object.fromEntries(table.checkpoints.map(cp => [cp.decision_date, { trend: 'up', volatility: 'low' }])),
  })
  const sticky = results.selection_rows.filter(row => row.strategy === 'sticky')
  const leader = results.selection_rows.filter(row => row.strategy === 'leader')
  assert.deepEqual(leader.map(row => row.selected_basket_id), ['a', 'b'])
  assert.deepEqual(sticky.map(row => row.selected_basket_id), ['a', 'b'], 'a fell to third, so sticky must switch')
  assert.deepEqual(sticky.map(row => row.action), ['start', 'switch'])

  // Same setup, but a only slips to second: sticky must hold instead of chasing the new leader.
  const holdTable = priceTable(spec, CAL_SHORT, flatCloses(['1001', '1002', '1003', '1004', '1005']))
  const holdSignals = [{ 6001: 140, 6002: 130, 6003: 120, 6004: 110 }, { 6001: 140, 6002: 150, 6003: 120, 6004: 110 }]
  for (const checkpoint of holdTable.checkpoints) {
    for (const id of ['6001', '6002', '6003', '6004']) {
      holdTable.prices[checkpoint.signal_start_date][id] = { close: 100, volume: 1 }
      holdTable.prices[checkpoint.signal_date][id] = { close: holdSignals[checkpoint.ordinal][id], volume: 1 }
      for (const date of [checkpoint.entry_date, ...Object.values(checkpoint.end_dates)]) if (date) holdTable.prices[date][id] = { close: 100, volume: 1 }
    }
  }
  const holdResults = evaluateSixChain({
    spec, calendar: CAL_SHORT, checkpoints: holdTable.checkpoints, prices: holdTable.prices,
    universe: new Map(ids.map(id => [id, { id }])),
    buckets: [{ bucket_id: 'x|y', members: ['1001', '1002', '1003', '1004', '1005'] }],
    teaching: [{ basket_id: 'a', members: ['6001'] }, { basket_id: 'b', members: ['6002'] }, { basket_id: 'c', members: ['6003'] }, { basket_id: 'd', members: ['6004'] }],
    regimeByDate: Object.fromEntries(holdTable.checkpoints.map(cp => [cp.decision_date, { trend: 'up', volatility: 'low' }])),
  })
  const held = holdResults.selection_rows.filter(row => row.strategy === 'sticky')
  const chased = holdResults.selection_rows.filter(row => row.strategy === 'leader')
  assert.deepEqual(chased.map(row => row.selected_basket_id), ['a', 'b'], 'leader always chases the new top')
  assert.deepEqual(held.map(row => row.selected_basket_id), ['a', 'a'], 'second place with positive momentum is held')
  assert.deepEqual(held.map(row => row.action), ['start', 'continue'])
})

test('selection views are slices of one sticky run, and cash is outside the denominator', () => {
  const spec = specShort()
  const ids = ['1001', '1002', '1003', '1004', '1005', '6001', '6002', '6003', '6004']
  const table = priceTable(spec, CAL_SHORT, flatCloses(['1001', '1002', '1003', '1004', '1005']))
  // Ordinal 0 starts on a; at ordinal 1 a falls to third so sticky switches to b.
  const signalByOrdinal = [
    { 6001: 140, 6002: 130, 6003: 120, 6004: 110 },
    { 6001: 120, 6002: 150, 6003: 140, 6004: 110 },
  ]
  for (const checkpoint of table.checkpoints) {
    for (const id of ['6001', '6002', '6003', '6004']) {
      table.prices[checkpoint.signal_start_date][id] = { close: 100, volume: 1 }
      table.prices[checkpoint.signal_date][id] = { close: signalByOrdinal[checkpoint.ordinal][id], volume: 1 }
      for (const date of [checkpoint.entry_date, ...Object.values(checkpoint.end_dates)]) if (date) table.prices[date][id] = { close: 100, volume: 1 }
    }
  }
  const results = evaluateSixChain({
    spec, calendar: CAL_SHORT, checkpoints: table.checkpoints, prices: table.prices,
    universe: new Map(ids.map(id => [id, { id }])),
    buckets: [{ bucket_id: 'x|y', members: ['1001', '1002', '1003', '1004', '1005'] }],
    teaching: [{ basket_id: 'a', members: ['6001'] }, { basket_id: 'b', members: ['6002'] }, { basket_id: 'c', members: ['6003'] }, { basket_id: 'd', members: ['6004'] }],
    regimeByDate: Object.fromEntries(table.checkpoints.map(cp => [cp.decision_date, { trend: 'up', volatility: 'low' }])),
  })
  const views = results.summary.selection_views
  assert.deepEqual([...new Set(views.map(view => view.view))].sort(), ['all', 'new_or_switch', 'nonoverlap_anchors'])
  assert.equal(views.length, 2 * 2 * 3, 'two strategies x two horizons x three views, none dropped')
  for (const horizon of [20, 60]) {
    const all = views.find(view => view.strategy === 'sticky' && view.horizon_sessions === horizon && view.view === 'all')
    const slice = views.find(view => view.strategy === 'sticky' && view.horizon_sessions === horizon && view.view === 'new_or_switch')
    const sticky = results.selection_rows.filter(row => row.strategy === 'sticky')
    assert.equal(all.n, sticky.length)
    // The slice is a filter over the same rows: start + switch, and the actions are unchanged.
    assert.equal(slice.n, sticky.filter(row => row.action === 'start' || row.action === 'switch').length)
    assert.equal(slice.starts + slice.switches, slice.n)
    assert.equal(slice.continues, 0)
    for (const field of ['confirmed_hit', 'confirmed_miss', 'ambiguous', 'unresolved', 'pending']) {
      assert.ok(slice[field] <= all[field], `${field} in a slice can never exceed the full view`)
    }
  }
  // Horizon 20 anchors every checkpoint, so its non-overlap view is the whole sample by
  // construction. Pinning it stops the two rows being read as independent evidence.
  for (const strategy of ['leader', 'sticky']) {
    const all20 = views.find(view => view.strategy === strategy && view.horizon_sessions === 20 && view.view === 'all')
    const anchors20 = views.find(view => view.strategy === strategy && view.horizon_sessions === 20 && view.view === 'nonoverlap_anchors')
    assert.deepEqual(anchors20.n, all20.n)
  }

  // All-cash configuration: cash rows carry no return and never enter the hit denominator.
  const cashTable = priceTable(spec, CAL_SHORT, flatCloses(['1001', '1002', '1003', '1004', '1005']))
  for (const checkpoint of cashTable.checkpoints) {
    for (const id of ['6001', '6002', '6003', '6004']) {
      cashTable.prices[checkpoint.signal_start_date][id] = { close: 200, volume: 1 }
      cashTable.prices[checkpoint.signal_date][id] = { close: 100, volume: 1 }
      for (const date of [checkpoint.entry_date, ...Object.values(checkpoint.end_dates)]) if (date) cashTable.prices[date][id] = { close: 100, volume: 1 }
    }
  }
  const cashResults = evaluateSixChain({
    spec, calendar: CAL_SHORT, checkpoints: cashTable.checkpoints, prices: cashTable.prices,
    universe: new Map(ids.map(id => [id, { id }])),
    buckets: [{ bucket_id: 'x|y', members: ['1001', '1002', '1003', '1004', '1005'] }],
    teaching: [{ basket_id: 'a', members: ['6001'] }, { basket_id: 'b', members: ['6002'] }, { basket_id: 'c', members: ['6003'] }, { basket_id: 'd', members: ['6004'] }],
    regimeByDate: Object.fromEntries(cashTable.checkpoints.map(cp => [cp.decision_date, { trend: 'up', volatility: 'low' }])),
  })
  for (const view of cashResults.summary.selection_views) {
    assert.equal(view.cash, view.n, 'every row is cash in this configuration')
    assert.equal(view.eligible_denominator, 0, 'cash has no rank to be right or wrong about')
    assert.equal(view.hit_rate_low, null)
    assert.equal(view.hit_rate_high, null)
    assert.equal(view.return_n, 0)
    assert.equal(view.mean_return_pct, null, 'cash must not be averaged in as a zero return')
    assert.equal(view.cash_reasons.no_positive_momentum, view.n)
  }
})

test('the excluded proxy-only chains never appear in any row', () => {
  const ids = ['1001', '1002', '1003', '1004', '1005', '7001', '7002', '7003', '7004']
  const { results } = runSynthetic({
    closes: flatCloses(ids),
    buckets: [{ bucket_id: 'x|y', members: ['1001', '1002', '1003', '1004', '1005'] }],
    teaching: [{ basket_id: 'a', members: ['7001'] }, { basket_id: 'b', members: ['7002'] }, { basket_id: 'c', members: ['7003'] }, { basket_id: 'd', members: ['7004'] }],
  })
  const ids2 = new Set(results.basket_rows.map(row => row.basket_id))
  assert.equal(ids2.has('hbm'), false)
  assert.equal(ids2.has('two-nanometer'), false)
  assert.equal(results.meta.basket_rows, results.meta.expected_basket_rows)
  assert.equal(results.meta.pit_claimed, false)
  assert.equal(results.meta.user_target_validated, false)
})
