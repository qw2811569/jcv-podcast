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

const specPath = path.join(here, 'spec.json')
const spec = readJson('spec.json')
const specSha256 = sha256(specPath)
const summary = readJson('summary.json')
const manifest = readJson('run-manifest.json')
const inputLedger = readJsonl('input-ledger.jsonl')
const eligible = readJsonlGzip('eligible-events.jsonl.gz')
const exclusions = readJsonlGzip('exclusions.jsonl.gz')

invariant(summary.spec_sha256 === specSha256, 'summary spec hash mismatch')
invariant(manifest.spec_sha256 === specSha256, 'manifest spec hash mismatch')
invariant(spec.status === 'predeclared-before-data-fetch', 'spec status drift')

for (const artifact of manifest.artifacts) {
  const filePath = path.join(here, artifact.file)
  invariant(fs.existsSync(filePath), `manifest artifact missing: ${artifact.file}`)
  invariant(sha256(filePath) === artifact.sha256, `manifest SHA mismatch: ${artifact.file}`)
  invariant(fs.statSync(filePath).size === artifact.bytes, `manifest byte count mismatch: ${artifact.file}`)
}

invariant(inputLedger.length === 932, `expected 932 input ledger rows; got ${inputLedger.length}`)
const expectedDatasetCounts = {
  TaiwanStockTotalReturnIndex: 1,
  TaiwanStockMonthRevenue: 58,
  TaiwanStockPriceAdj: 873,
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
}

invariant(eligible.length === summary.sample.eligible_stock_periods, 'eligible count mismatch')
invariant(exclusions.length === summary.sample.excluded_stock_periods, 'exclusion count mismatch')
invariant(summary.sample.candidate_stock_periods === eligible.length + exclusions.length, 'candidate reconciliation mismatch')
invariant(summary.checkpoint_reconciliation.length === 43, 'expected 43 revenue periods')
invariant(summary.checkpoint_reconciliation.every((row) => row.reconciles), 'a checkpoint does not reconcile')
invariant(summary.checkpoint_reconciliation.reduce((sum, row) => sum + row.eligible_rows, 0) === eligible.length, 'checkpoint eligible sum mismatch')
invariant(summary.checkpoint_reconciliation.reduce((sum, row) => sum + row.excluded_rows, 0) === exclusions.length, 'checkpoint exclusion sum mismatch')

const seen = new Set()
const checkpointDates = new Set()
for (const event of eligible) {
  invariant(event.spec_sha256 === specSha256, 'eligible spec hash mismatch')
  const key = `${event.stock_id}|${event.revenue_period}`
  invariant(!seen.has(key), `duplicate eligible key ${key}`)
  seen.add(key)
  invariant(/^\d{4}$/.test(event.stock_id), `invalid stock id ${event.stock_id}`)
  invariant(event.revenue_month_price_end_date.startsWith(event.revenue_period), `pre20 end leaks beyond revenue month ${key}`)
  invariant(event.pre20_start_date < event.revenue_month_price_end_date, `invalid pre20 ordering ${key}`)
  const anchor = `${shiftPeriod(event.revenue_period, 1)}-10`
  invariant(event.checkpoint_date > anchor, `checkpoint is not strictly after day 10 ${key}`)
  invariant(event.checkpoint_date_label === dateLabel(event.checkpoint_date), `bad checkpoint label ${key}`)
  invariant(event.revenue_snapshot_date_label === dateLabel(event.revenue_snapshot_date), `bad snapshot label ${key}`)
  invariant(typeof event.signals.pre20_excess_positive === 'boolean', `missing price signal ${key}`)
  invariant(typeof event.signals.revenue_yoy_acceleration_1m_positive === 'boolean', `missing 1M signal ${key}`)
  invariant(typeof event.signals.revenue_yoy_acceleration_3m_ma_positive === 'boolean', `missing 3M signal ${key}`)
  for (const horizon of [5, 20, 60]) {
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
  }
  checkpointDates.add(event.checkpoint_date)
}

for (const row of exclusions) {
  invariant(row.spec_sha256 === specSha256, 'exclusion spec hash mismatch')
  const key = `${row.stock_id}|${row.revenue_period}`
  invariant(!seen.has(key), `eligible/exclusion overlap ${key}`)
  seen.add(key)
  invariant(Array.isArray(row.reason_codes) && row.reason_codes.length > 0, `blank exclusion reason ${key}`)
}

invariant(seen.size === summary.sample.candidate_stock_periods, 'unique candidate key count mismatch')
invariant(checkpointDates.size === summary.sample.unique_checkpoint_dates, 'checkpoint-date count mismatch')
invariant(summary.sample.unique_eligible_stocks === new Set(eligible.map((row) => row.stock_id)).size, 'unique eligible stock count mismatch')
invariant(summary.status.method_status === 'GO-DESCRIPTIVE-ONLY', 'unexpected method status')
invariant(summary.status.thesis_status === 'NO-STABLE-INCREMENTAL-RECEIPT-EDGE-DEMONSTRATED', 'unexpected thesis status')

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

const publicText = fs.readFileSync(path.join(here, 'public-conclusions.md'), 'utf8')
invariant(publicText.includes(specSha256), 'public conclusions omit spec hash')
invariant(publicText.includes('NO-STABLE-INCREMENTAL-RECEIPT-EDGE-DEMONSTRATED'), 'public conclusions omit thesis status')
invariant(publicText.includes('1M') && publicText.includes('3M'), 'public conclusions do not report both signals')

const report = {
  status: 'PASS',
  verified_on: '2026-09-02',
  verified_on_label: dateLabel('2026-09-02'),
  spec_sha256: specSha256,
  input_ledger_rows: inputLedger.length,
  candidate_stock_periods: seen.size,
  eligible_stock_periods: eligible.length,
  excluded_stock_periods: exclusions.length,
  unique_checkpoint_dates: checkpointDates.size,
  method_status: summary.status.method_status,
  thesis_status: summary.status.thesis_status,
}
const reportDir = path.join(workspaceRoot, '.tmp', 'industry-map-monthly-revenue-cohort')
fs.mkdirSync(reportDir, { recursive: true })
fs.writeFileSync(path.join(reportDir, 'verify-report.json'), `${JSON.stringify(report, null, 2)}\n`)
process.stdout.write(`${JSON.stringify(report, null, 2)}\n`)

