#!/usr/bin/env node

import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const workspaceRoot = path.resolve(here, '../../../../../..')

function invariant(condition, message) {
  if (!condition) throw new Error(message)
}

function sha256(filePath) {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex')
}

function readJson(name) {
  return JSON.parse(fs.readFileSync(path.join(here, name), 'utf8'))
}

function readJsonl(name) {
  return fs.readFileSync(path.join(here, name), 'utf8').trim().split('\n').filter(Boolean).map(JSON.parse)
}

function readJsonlGzip(name) {
  return zlib.gunzipSync(fs.readFileSync(path.join(here, name))).toString('utf8').trim().split('\n').filter(Boolean).map(JSON.parse)
}

function dateLabel(date) {
  invariant(/^\d{4}-\d{2}-\d{2}$/.test(date), `invalid ISO date ${date}`)
  const parsed = new Date(`${date}T00:00:00Z`)
  invariant(!Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date, `invalid date ${date}`)
  return `${date}(${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][parsed.getUTCDay()]})`
}

function shiftPeriod(period, amount) {
  const [year, month] = period.split('-').map(Number)
  const parsed = new Date(Date.UTC(year, month - 1 + amount, 1))
  return `${parsed.getUTCFullYear()}-${String(parsed.getUTCMonth() + 1).padStart(2, '0')}`
}

function round(value, digits = 4) {
  return Number(value.toFixed(digits))
}

function median(values) {
  const sorted = values.filter(Number.isFinite).sort((left, right) => left - right)
  invariant(sorted.length > 0, 'median received empty input')
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
}

function closeEnough(actual, expected, tolerance = 0.0002) {
  return Number.isFinite(actual) && Number.isFinite(expected) && Math.abs(actual - expected) <= tolerance
}

function recomputeCell(events, outcomeKey) {
  const byDate = new Map()
  for (const event of events) {
    if (!byDate.has(event.checkpoint_date)) byDate.set(event.checkpoint_date, [])
    byDate.get(event.checkpoint_date).push(event.outcomes[outcomeKey])
  }
  const dateValues = [...byDate.values()].map(median)
  return {
    n_dates: dateValues.length,
    n_obs: events.length,
    median: round(median(dateValues)),
    positive_rate: round(100 * dateValues.filter((value) => value > 0).length / dateValues.length, 1),
  }
}

function recomputeIncrement(events, signalId, outcomeKey) {
  const byDate = new Map()
  for (const event of events) {
    if (!event.signals.pre20_excess_positive) continue
    if (!byDate.has(event.checkpoint_date)) byDate.set(event.checkpoint_date, { positive: [], nonpositive: [] })
    byDate.get(event.checkpoint_date)[event.signals[signalId] ? 'positive' : 'nonpositive'].push(event.outcomes[outcomeKey])
  }
  const differences = []
  let nPositive = 0
  let nNonpositive = 0
  for (const cells of byDate.values()) {
    if (!cells.positive.length || !cells.nonpositive.length) continue
    nPositive += cells.positive.length
    nNonpositive += cells.nonpositive.length
    differences.push(median(cells.positive) - median(cells.nonpositive))
  }
  return {
    n_dates: differences.length,
    n_positive: nPositive,
    n_nonpositive: nNonpositive,
    median: round(median(differences)),
    positive_rate: round(100 * differences.filter((value) => value > 0).length / differences.length, 1),
  }
}

const specPath = path.join(here, 'spec.json')
const spec = readJson('spec.json')
const specSha256 = sha256(specPath)
const summary = readJson('summary.json')
const manifest = readJson('run-manifest.json')
const inputLedger = readJsonl('input-ledger.jsonl')
const eligible = readJsonlGzip('eligible-events.jsonl.gz')
const exclusions = readJsonlGzip('exclusions.jsonl.gz')
const taiexArtifact = readJson('taiex-total-return.json')

invariant(summary.spec_sha256 === specSha256, 'summary spec hash mismatch')
invariant(manifest.spec_sha256 === specSha256, 'manifest spec hash mismatch')
invariant(spec.status === 'predeclared-before-v2-recomputation-after-v1-method-audit', 'spec status drift')
invariant(spec.schema_version === 2, 'expected v2 spec')
invariant(summary.supersedes_spec_sha256 === spec.supersedes.spec_sha256, 'superseded spec hash mismatch')
invariant(sha256(path.join(here, 'v1-superseded', 'spec.json')) === spec.supersedes.spec_sha256, 'archived v1 spec hash mismatch')
const v1Manifest = readJson(path.join('v1-superseded', 'run-manifest.json'))
invariant(v1Manifest.spec_sha256 === spec.supersedes.spec_sha256, 'archived v1 manifest spec hash mismatch')
for (const artifact of v1Manifest.artifacts) {
  const filePath = path.join(here, 'v1-superseded', artifact.file)
  invariant(fs.existsSync(filePath), `archived v1 artifact missing: ${artifact.file}`)
  invariant(sha256(filePath) === artifact.sha256, `archived v1 artifact SHA mismatch: ${artifact.file}`)
  invariant(fs.statSync(filePath).size === artifact.bytes, `archived v1 artifact byte count mismatch: ${artifact.file}`)
}
invariant(taiexArtifact.spec_sha256 === specSha256, 'TAIEX artifact spec hash mismatch')
invariant(taiexArtifact.dataset === 'TaiwanStockTotalReturnIndex' && taiexArtifact.data_id === 'TAIEX', 'TAIEX artifact identity mismatch')
const taiexDates = taiexArtifact.rows.map((row) => row.date)
const taiexIndex = new Map(taiexDates.map((date, index) => [date, index]))
const taiexPrice = new Map(taiexArtifact.rows.map((row) => [row.date, row.price]))
invariant(new Set(taiexDates).size === taiexDates.length, 'TAIEX artifact duplicate dates')

for (const artifact of manifest.artifacts) {
  const filePath = path.join(here, artifact.file)
  invariant(fs.existsSync(filePath), `manifest artifact missing: ${artifact.file}`)
  invariant(sha256(filePath) === artifact.sha256, `manifest SHA mismatch: ${artifact.file}`)
  invariant(fs.statSync(filePath).size === artifact.bytes, `manifest byte count mismatch: ${artifact.file}`)
}

const expectedDatasetCounts = {
  TaiwanStockTotalReturnIndex: 1,
  TaiwanStockMonthRevenue: 58,
  TaiwanStockPriceAdj: summary.data_contract.full_market_price_snapshots,
}
for (const [dataset, expected] of Object.entries(expectedDatasetCounts)) {
  const rows = inputLedger.filter((row) => row.dataset === dataset)
  invariant(rows.length === expected, `${dataset} ledger count ${rows.length} != ${expected}`)
}
const inputKeys = new Set()
for (const row of inputLedger) {
  invariant(row.spec_sha256 === specSha256, 'input ledger spec hash mismatch')
  invariant(row.start_date_label === dateLabel(row.start_date), `bad start date label ${row.start_date}`)
  invariant(row.end_date_label === dateLabel(row.end_date), `bad end date label ${row.end_date}`)
  const key = `${row.dataset}|${row.data_id || ''}|${row.start_date}|${row.end_date}`
  invariant(!inputKeys.has(key), `duplicate input query ${key}`)
  inputKeys.add(key)
  if (row.dataset === 'TaiwanStockPriceAdj') {
    invariant(row.raw_rows >= 1000, `truncated price snapshot ${row.start_date}`)
    invariant(row.normalized_four_digit_rows >= 500, `thin price snapshot ${row.start_date}`)
  }
  if (row.dataset === 'TaiwanStockMonthRevenue') {
    invariant(row.raw_rows >= row.normalized_four_digit_rows, `revenue raw/normalized count mismatch ${row.start_date}`)
    invariant(row.normalized_four_digit_rows >= 1000, `thin revenue snapshot ${row.start_date}`)
  }
}
const revenueInputRows = inputLedger.filter((row) => row.dataset === 'TaiwanStockMonthRevenue').sort((left, right) => left.start_date.localeCompare(right.start_date))
for (let index = 1; index < revenueInputRows.length; index += 1) {
  invariant(revenueInputRows[index].normalized_four_digit_rows >= revenueInputRows[index - 1].normalized_four_digit_rows * 0.8, `revenue snapshot count fell more than 20% at ${revenueInputRows[index].start_date}`)
}

invariant(inputLedger.length === Object.values(expectedDatasetCounts).reduce((sum, value) => sum + value, 0), 'input ledger total mismatch')
invariant(eligible.length === summary.sample.eligible_event_horizon_rows, 'eligible event-horizon count mismatch')
invariant(exclusions.length === summary.sample.excluded_event_horizon_rows, 'exclusion event-horizon count mismatch')
invariant(summary.sample.event_horizon_candidate_rows === eligible.length + exclusions.length, 'event-horizon reconciliation mismatch')
invariant(summary.checkpoint_reconciliation.length === 43, 'expected 43 revenue periods')
for (const horizon of [5, 20, 60]) {
  invariant(summary.checkpoint_reconciliation.every((row) => row.horizons[horizon].reconciles), `a ${horizon}-session checkpoint does not reconcile`)
  invariant(summary.checkpoint_reconciliation.reduce((sum, row) => sum + row.horizons[horizon].eligible, 0) === summary.sample.horizon_counts[horizon].eligible, `${horizon}-session eligible sum mismatch`)
  invariant(summary.checkpoint_reconciliation.reduce((sum, row) => sum + row.horizons[horizon].excluded, 0) === summary.sample.horizon_counts[horizon].excluded, `${horizon}-session exclusion sum mismatch`)
  invariant(summary.sample.horizon_counts[horizon].candidates === summary.sample.horizon_counts[horizon].eligible + summary.sample.horizon_counts[horizon].excluded, `${horizon}-session horizon count mismatch`)
}

const seen = new Set()
const checkpointDates = new Set()
for (const event of eligible) {
  invariant(event.spec_sha256 === specSha256, 'eligible spec hash mismatch')
  invariant([5, 20, 60].includes(event.horizon_sessions), 'invalid event horizon')
  const key = `${event.stock_id}|${event.revenue_period}|${event.horizon_sessions}`
  invariant(!seen.has(key), `duplicate eligible key ${key}`)
  seen.add(key)
  invariant(/^\d{4}$/.test(event.stock_id), `invalid stock id ${event.stock_id}`)
  invariant(event.revenue_month_price_end_date.startsWith(event.revenue_period), `pre20 end leaks beyond revenue month ${key}`)
  invariant(event.pre20_start_date < event.revenue_month_price_end_date, `invalid pre20 ordering ${key}`)
  invariant(taiexIndex.get(event.revenue_month_price_end_date) - taiexIndex.get(event.pre20_start_date) === 20, `pre20 is not exactly 20 TAIEX sessions ${key}`)
  const anchor = `${shiftPeriod(event.revenue_period, 1)}-10`
  invariant(event.checkpoint_date > anchor, `checkpoint is not strictly after day 10 ${key}`)
  invariant(event.checkpoint_date_label === dateLabel(event.checkpoint_date), `bad checkpoint label ${key}`)
  invariant(event.endpoint_date_label === dateLabel(event.endpoint_date), `bad endpoint label ${key}`)
  invariant(event.endpoint_date > event.checkpoint_date, `endpoint not after checkpoint ${key}`)
  invariant(taiexIndex.get(event.endpoint_date) - taiexIndex.get(event.checkpoint_date) === event.horizon_sessions, `endpoint is not exactly H TAIEX sessions ${key}`)
  invariant(event.revenue_snapshot_date_label === dateLabel(event.revenue_snapshot_date), `bad snapshot label ${key}`)
  invariant(typeof event.signals.pre20_excess_positive === 'boolean', `missing price signal ${key}`)
  invariant(typeof event.signals.revenue_yoy_acceleration_1m_positive === 'boolean', `missing 1M signal ${key}`)
  invariant(typeof event.signals.revenue_yoy_acceleration_3m_ma_positive === 'boolean', `missing 3M signal ${key}`)
  const horizon = event.horizon_sessions
  for (const field of [
    `stock_return_pct_${horizon}`,
    `taiex_total_return_pct_${horizon}`,
    `eligible_cross_section_median_return_pct_${horizon}`,
    `taiex_excess_return_pct_${horizon}`,
    `taiex_mfe_excess_pct_${horizon}`,
    `taiex_mae_excess_pct_${horizon}`,
    `cross_section_excess_return_pct_${horizon}`,
    `cross_section_mfe_excess_pct_${horizon}`,
    `cross_section_mae_excess_pct_${horizon}`,
  ]) invariant(Number.isFinite(event.outcomes[field]), `missing ${field} for ${key}`)
  const recomputedTaiexReturn = round(100 * (taiexPrice.get(event.endpoint_date) / taiexPrice.get(event.checkpoint_date) - 1))
  invariant(closeEnough(event.outcomes[`taiex_total_return_pct_${horizon}`], recomputedTaiexReturn), `TAIEX terminal return mismatch ${key}`)
  invariant(closeEnough(event.outcomes[`taiex_excess_return_pct_${horizon}`], event.outcomes[`stock_return_pct_${horizon}`] - event.outcomes[`taiex_total_return_pct_${horizon}`]), `TAIEX excess mismatch ${key}`)
  invariant(closeEnough(event.outcomes[`cross_section_excess_return_pct_${horizon}`], event.outcomes[`stock_return_pct_${horizon}`] - event.outcomes[`eligible_cross_section_median_return_pct_${horizon}`]), `cross-section excess mismatch ${key}`)
  checkpointDates.add(event.checkpoint_date)
}

for (const row of exclusions) {
  invariant(row.spec_sha256 === specSha256, 'exclusion spec hash mismatch')
  invariant([5, 20, 60].includes(row.horizon_sessions), 'invalid exclusion horizon')
  const key = `${row.stock_id}|${row.revenue_period}|${row.horizon_sessions}`
  invariant(!seen.has(key), `eligible/exclusion overlap ${key}`)
  seen.add(key)
  invariant(Array.isArray(row.reason_codes) && row.reason_codes.length > 0, `blank exclusion reason ${key}`)
}

invariant(seen.size === summary.sample.event_horizon_candidate_rows, 'unique candidate event-horizon key count mismatch')
invariant(checkpointDates.size === summary.sample.unique_checkpoint_dates_any_horizon, 'checkpoint-date count mismatch')
invariant(summary.sample.unique_eligible_stocks_any_horizon === new Set(eligible.map((row) => row.stock_id)).size, 'unique eligible stock count mismatch')
invariant(summary.status.method_status === 'GO-DESCRIPTIVE-ONLY', 'unexpected method status')
invariant(summary.status.thesis_status === 'NOT-EVALUATED-AS-BINARY-TRADING-THESIS', 'unexpected thesis status')

for (const signal of ['revenue_yoy_acceleration_1m_positive', 'revenue_yoy_acceleration_3m_ma_positive']) {
  for (const split of ['all', 'calibration', 'holdout', 'year_2023', 'year_2024', 'year_2025', 'year_2026']) {
    invariant(summary.result_families[signal]?.[split], `missing result family ${signal}/${split}`)
    invariant(summary.receipt_increment[signal]?.[split], `missing receipt increment ${signal}/${split}`)
    for (const benchmark of ['taiex_total_return', 'eligible_cross_section_median']) {
      for (const horizon of [5, 20, 60]) {
        const cells = summary.result_families[signal][split][benchmark][horizon]
        invariant(Object.keys(cells).length === 4, `quadrant count mismatch ${signal}/${split}/${benchmark}/${horizon}`)
        const increment = summary.receipt_increment[signal][split][benchmark][horizon]
        invariant(Number.isInteger(increment.n_dates) && increment.n_dates >= 0, 'invalid increment n_dates')
      }
    }
  }
}

const holdout = eligible.filter((event) => event.split === 'holdout')
for (const signal of ['revenue_yoy_acceleration_1m_positive', 'revenue_yoy_acceleration_3m_ma_positive']) {
  for (const horizon of [5, 20, 60]) {
    const horizonEvents = holdout.filter((event) => event.horizon_sessions === horizon)
    const quadrants = {
      'price-positive__receipt-positive': horizonEvents.filter((event) => event.signals.pre20_excess_positive && event.signals[signal]),
      'price-positive__receipt-nonpositive': horizonEvents.filter((event) => event.signals.pre20_excess_positive && !event.signals[signal]),
      'price-nonpositive__receipt-positive': horizonEvents.filter((event) => !event.signals.pre20_excess_positive && event.signals[signal]),
      'price-nonpositive__receipt-nonpositive': horizonEvents.filter((event) => !event.signals.pre20_excess_positive && !event.signals[signal]),
    }
    invariant(Object.values(quadrants).reduce((sum, rows) => sum + rows.length, 0) === horizonEvents.length, `quadrant partition mismatch ${signal}/${horizon}`)
    for (const [benchmark, outcomePrefix] of [['taiex_total_return', 'taiex'], ['eligible_cross_section_median', 'cross_section']]) {
      const outcomeKey = `${outcomePrefix}_excess_return_pct_${horizon}`
      for (const [quadrantId, rows] of Object.entries(quadrants)) {
        const recomputed = recomputeCell(rows, outcomeKey)
        const reported = summary.result_families[signal].holdout[benchmark][horizon][quadrantId]
        invariant(reported.n_dates === recomputed.n_dates && reported.n_obs === recomputed.n_obs, `cell count mismatch ${signal}/${benchmark}/${horizon}/${quadrantId}`)
        invariant(closeEnough(reported.date_cluster_median_pct, recomputed.median), `cell median mismatch ${signal}/${benchmark}/${horizon}/${quadrantId}`)
        invariant(closeEnough(reported.date_cluster_positive_rate_pct, recomputed.positive_rate), `cell hit mismatch ${signal}/${benchmark}/${horizon}/${quadrantId}`)
      }
      const increment = recomputeIncrement(horizonEvents, signal, outcomeKey)
      const reportedIncrement = summary.receipt_increment[signal].holdout[benchmark][horizon]
      invariant(reportedIncrement.n_dates === increment.n_dates, `increment n_dates mismatch ${signal}/${benchmark}/${horizon}`)
      invariant(reportedIncrement.n_obs_receipt_positive === increment.n_positive, `increment positive n mismatch ${signal}/${benchmark}/${horizon}`)
      invariant(reportedIncrement.n_obs_receipt_nonpositive === increment.n_nonpositive, `increment nonpositive n mismatch ${signal}/${benchmark}/${horizon}`)
      invariant(closeEnough(reportedIncrement.paired_date_median_difference_pct, increment.median), `increment median mismatch ${signal}/${benchmark}/${horizon}`)
      invariant(closeEnough(reportedIncrement.paired_date_positive_rate_pct, increment.positive_rate), `increment hit mismatch ${signal}/${benchmark}/${horizon}`)
    }
    const taiexIncrement = summary.receipt_increment[signal].holdout.taiex_total_return[horizon]
    const crossIncrement = summary.receipt_increment[signal].holdout.eligible_cross_section_median[horizon]
    invariant(closeEnough(taiexIncrement.paired_date_median_difference_pct, crossIncrement.paired_date_median_difference_pct), `paired benchmark algebra drift ${signal}/${horizon}`)
  }
}

const forbiddenKeys = []
function scanKeys(value, prefix = '') {
  if (Array.isArray(value)) return value.forEach((item, index) => scanKeys(item, `${prefix}[${index}]`))
  if (!value || typeof value !== 'object') return
  for (const [key, child] of Object.entries(value)) {
    if (/p[_-]?value|significant|causal_effect/i.test(key)) forbiddenKeys.push(`${prefix}.${key}`)
    scanKeys(child, `${prefix}.${key}`)
  }
}
scanKeys(summary)
invariant(forbiddenKeys.length === 0, `forbidden inferential keys: ${forbiddenKeys.join(', ')}`)
invariant(!JSON.stringify(summary).includes('bootstrap_interval'), 'v2 summary must not publish simple bootstrap intervals')

const publicText = fs.readFileSync(path.join(here, 'public-conclusions.md'), 'utf8')
invariant(publicText.includes(specSha256), 'public conclusions omit spec hash')
invariant(publicText.includes('NOT-EVALUATED-AS-BINARY-TRADING-THESIS'), 'public conclusions omit thesis status')
invariant(publicText.includes('單月 YoY') && publicText.includes('3M YoY'), 'public conclusions do not report both signals')
invariant(publicText.includes('5 sessions') && publicText.includes('20 sessions') && publicText.includes('60 sessions'), 'public conclusions do not report all horizons')
invariant(publicText.includes('v1-superseded') && publicText.includes(spec.supersedes.spec_sha256), 'public conclusions omit v1 correction trail')
invariant(publicText.includes('互相重疊') && publicText.includes('不發布'), 'public conclusions omit serial-overlap limitation')

const report = {
  status: 'PASS',
  verified_on: '2026-09-02',
  verified_on_label: dateLabel('2026-09-02'),
  spec_sha256: specSha256,
  input_ledger_rows: inputLedger.length,
  event_horizon_candidate_rows: seen.size,
  eligible_event_horizon_rows: eligible.length,
  excluded_event_horizon_rows: exclusions.length,
  unique_checkpoint_dates_any_horizon: checkpointDates.size,
  horizon_counts: summary.sample.horizon_counts,
  method_status: summary.status.method_status,
  thesis_status: summary.status.thesis_status,
}
const reportDir = path.join(workspaceRoot, '.tmp', 'industry-map-monthly-revenue-cohort')
fs.mkdirSync(reportDir, { recursive: true })
fs.writeFileSync(path.join(reportDir, 'verify-report.json'), `${JSON.stringify(report, null, 2)}\n`)
process.stdout.write(`${JSON.stringify(report, null, 2)}\n`)
