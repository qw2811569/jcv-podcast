#!/usr/bin/env node

import { researchFetchFor, ResearchFinMindBlockedError } from '../../../tools/lib/finmind-research-guard.mjs'
const researchFetch = researchFetchFor(import.meta.url)
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const workspaceRoot = path.resolve(here, '../../../../../..')
const cacheRoot = path.join(workspaceRoot, '.tmp', 'industry-map-monthly-revenue-cohort', 'cache')
const specPath = path.join(here, 'spec.json')
const specBytes = fs.readFileSync(specPath)
const spec = JSON.parse(specBytes.toString('utf8'))
const specSha256 = sha256Bytes(specBytes)
const token = String(process.env.FINMIND_TOKEN || '').trim()
const apiBase = 'https://api.finmindtrade.com/api/v4/data'
const asOf = '2026-09-01'
const asOfLabel = dateLabel(asOf)
const horizons = [...spec.calendar_contract.forward_horizons_sessions]
const signalIds = [
  'revenue_yoy_acceleration_1m_positive',
  'revenue_yoy_acceleration_3m_ma_positive',
]
const benchmarkIds = ['taiex_total_return', 'eligible_cross_section_median']
const datasetNames = [
  'TaiwanStockMonthRevenue',
  'TaiwanStockPriceAdj',
  'TaiwanStockTotalReturnIndex',
]

if (!token) throw new Error('FINMIND_TOKEN is missing; refusing unauthenticated broad-cohort run')
fs.mkdirSync(cacheRoot, { recursive: true })

for (const dataset of datasetNames) process.stderr.write(`[dataset] ${dataset}\n`)
process.stderr.write(`[spec] sha256=${specSha256}\n`)

function sha256Bytes(value) {
  return crypto.createHash('sha256').update(value).digest('hex')
}

function sha256Json(value) {
  return sha256Bytes(Buffer.from(JSON.stringify(value)))
}

function stableQueryKey(query) {
  return sha256Json({
    dataset: query.dataset,
    data_id: query.data_id || null,
    start_date: query.start_date,
    end_date: query.end_date,
  })
}

function finite(value) {
  const number = Number(value)
  return Number.isFinite(number) ? number : null
}

function round(value, digits = 4) {
  return value == null || !Number.isFinite(value) ? null : Number(value.toFixed(digits))
}

function median(values) {
  const usable = values.filter(Number.isFinite).sort((left, right) => left - right)
  if (!usable.length) return null
  const middle = Math.floor(usable.length / 2)
  return usable.length % 2 ? usable[middle] : (usable[middle - 1] + usable[middle]) / 2
}

function parseIsoDate(date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error(`invalid ISO date: ${date}`)
  const parsed = new Date(`${date}T00:00:00Z`)
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) {
    throw new Error(`invalid calendar date: ${date}`)
  }
  return parsed
}

function dateLabel(date) {
  const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
  return `${date}(${weekdays[parseIsoDate(date).getUTCDay()]})`
}

function periodParts(period) {
  const match = /^(\d{4})-(\d{2})$/.exec(period)
  if (!match) throw new Error(`invalid period: ${period}`)
  return { year: Number(match[1]), month: Number(match[2]) }
}

function periodFromParts(year, month) {
  const parsed = new Date(Date.UTC(year, month - 1, 1))
  return `${parsed.getUTCFullYear()}-${String(parsed.getUTCMonth() + 1).padStart(2, '0')}`
}

function shiftPeriod(period, amount) {
  const { year, month } = periodParts(period)
  return periodFromParts(year, month + amount)
}

function snapshotDateForPeriod(period) {
  return `${shiftPeriod(period, 1)}-01`
}

function calendarMonthEnd(period) {
  const { year, month } = periodParts(period)
  return new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10)
}

function checkpointAnchor(period) {
  return `${shiftPeriod(period, 1)}-10`
}

function periodRange(start, end) {
  const periods = []
  for (let period = start; period <= end; period = shiftPeriod(period, 1)) periods.push(period)
  return periods
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function fetchFinMind(query) {
  const cacheKey = stableQueryKey(query)
  const cachePath = path.join(cacheRoot, `${cacheKey}.json.gz`)
  if (fs.existsSync(cachePath)) {
    const cached = JSON.parse(zlib.gunzipSync(fs.readFileSync(cachePath)).toString('utf8'))
    if (stableQueryKey(cached.query) !== cacheKey) throw new Error(`cache query mismatch: ${cachePath}`)
    return { ...cached, cache_hit: true, cache_path: cachePath }
  }

  const url = new URL(apiBase)
  url.searchParams.set('dataset', query.dataset)
  if (query.data_id) url.searchParams.set('data_id', query.data_id)
  url.searchParams.set('start_date', query.start_date)
  url.searchParams.set('end_date', query.end_date)
  const headers = {
    Authorization: `Bearer ${token}`,
    'User-Agent': 'industry-map-research/1.0',
  }

  let lastError = null
  for (let attempt = 1; attempt <= 5; attempt += 1) {
    try {
      const response = await researchFetch(url, { headers, signal: AbortSignal.timeout(30000) })
      const payload = await response.json()
      if (!response.ok || Number(payload?.status) !== 200 || String(payload?.msg || '') !== 'success') {
        const error = new Error(`FinMind ${query.dataset} failed: HTTP ${response.status}; payload status ${payload?.status ?? 'missing'}; msg ${String(payload?.msg || '').slice(0, 120)}`)
        error.retryable = response.status === 429 || response.status >= 500 || Number(payload?.status) === 402
        throw error
      }
      if (!Array.isArray(payload.data)) throw new Error(`FinMind ${query.dataset} non-array data payload`)
      const record = {
        query,
        payload_keys: Object.keys(payload).sort(),
        fetched_at: new Date().toISOString(),
        data: payload.data,
      }
      const encoded = zlib.gzipSync(Buffer.from(JSON.stringify(record)), { level: 9 })
      const temporary = `${cachePath}.${process.pid}.tmp`
      fs.writeFileSync(temporary, encoded)
      fs.renameSync(temporary, cachePath)
      return { ...record, cache_hit: false, cache_path: cachePath }
    } catch (error) {
      lastError = error
      if (error instanceof ResearchFinMindBlockedError) throw error
      if (!error?.retryable || attempt === 5) break
      await sleep(500 * attempt)
    }
  }
  throw lastError
}

async function mapLimit(items, concurrency, worker) {
  const results = new Array(items.length)
  let cursor = 0
  async function runWorker() {
    while (true) {
      const index = cursor
      cursor += 1
      if (index >= items.length) return
      results[index] = await worker(items[index], index)
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, () => runWorker()))
  return results
}

function validatePayloadKeys(record, dataset) {
  const expected = ['data', 'msg', 'status']
  if (JSON.stringify(record.payload_keys) !== JSON.stringify(expected)) {
    throw new Error(`${dataset} unexpected payload keys: ${record.payload_keys.join(',')}`)
  }
}

function normalizeRevenueSnapshot(record, expectedDate, expectedPeriod) {
  validatePayloadKeys(record, 'TaiwanStockMonthRevenue')
  const rows = []
  const seen = new Set()
  for (const row of record.data) {
    if (String(row?.date || '') !== expectedDate) {
      throw new Error(`TaiwanStockMonthRevenue date mismatch for ${expectedDate}`)
    }
    const rowPeriod = `${Number(row?.revenue_year)}-${String(Number(row?.revenue_month)).padStart(2, '0')}`
    if (rowPeriod !== expectedPeriod) {
      throw new Error(`TaiwanStockMonthRevenue period mismatch: expected ${expectedPeriod}; got ${rowPeriod}`)
    }
    const stockId = String(row?.stock_id || '').trim()
    if (!/^\d{4}$/.test(stockId)) continue
    if (seen.has(stockId)) throw new Error(`duplicate revenue stock_id ${stockId} at ${expectedDate}`)
    seen.add(stockId)
    const revenue = finite(row?.revenue)
    rows.push({ stock_id: stockId, period: rowPeriod, revenue })
  }
  if (rows.length < 1000) throw new Error(`revenue snapshot ${expectedDate} has fewer than 1,000 four-digit rows`)
  return rows
}

function normalizePriceSnapshot(record, expectedDate) {
  validatePayloadKeys(record, 'TaiwanStockPriceAdj')
  if (record.data.length < 1000) throw new Error(`price snapshot ${expectedDate} has fewer than 1,000 rows`)
  const allIds = new Set()
  const fourDigit = new Map()
  for (const row of record.data) {
    if (String(row?.date || '') !== expectedDate) throw new Error(`price date mismatch for ${expectedDate}`)
    const stockId = String(row?.stock_id || '').trim()
    if (!stockId) throw new Error(`blank stock_id in price snapshot ${expectedDate}`)
    if (allIds.has(stockId)) throw new Error(`duplicate price stock_id ${stockId} at ${expectedDate}`)
    allIds.add(stockId)
    if (!/^\d{4}$/.test(stockId)) continue
    const close = finite(row?.close)
    if (close != null && close > 0) fourDigit.set(stockId, close)
  }
  if (fourDigit.size < 500) throw new Error(`price snapshot ${expectedDate} has fewer than 500 valid four-digit rows`)
  return { rows_total: record.data.length, four_digit_closes: fourDigit }
}

function totalReturn(start, end) {
  if (![start, end].every((value) => Number.isFinite(value) && value > 0)) return null
  return end / start - 1
}

function toPct(value) {
  return value == null ? null : round(value * 100)
}

function quadrant(pricePositive, receiptPositive) {
  return `${pricePositive ? 'price-positive' : 'price-nonpositive'}__${receiptPositive ? 'receipt-positive' : 'receipt-nonpositive'}`
}

function splitForDate(date) {
  return Number(date.slice(0, 4)) <= 2024 ? 'calibration' : 'holdout'
}

function outcomeKey(benchmarkId, horizon, metric = 'terminal') {
  const prefix = benchmarkId === 'taiex_total_return' ? 'taiex' : 'cross_section'
  if (metric === 'terminal') return `${prefix}_excess_return_pct_${horizon}`
  return `${prefix}_${metric}_excess_pct_${horizon}`
}

function summarizeCell(events, benchmarkId, horizon) {
  const terminalKey = outcomeKey(benchmarkId, horizon)
  const mfeKey = outcomeKey(benchmarkId, horizon, 'mfe')
  const maeKey = outcomeKey(benchmarkId, horizon, 'mae')
  const byDate = new Map()
  for (const event of events) {
    const value = event.outcomes[terminalKey]
    if (!Number.isFinite(value)) continue
    if (!byDate.has(event.checkpoint_date)) byDate.set(event.checkpoint_date, [])
    byDate.get(event.checkpoint_date).push(event)
  }
  const dateRows = [...byDate.entries()].map(([checkpoint, rows]) => ({
    checkpoint,
    terminal: median(rows.map((row) => row.outcomes[terminalKey])),
    mfe: median(rows.map((row) => row.outcomes[mfeKey])),
    mae: median(rows.map((row) => row.outcomes[maeKey])),
    n_obs: rows.length,
  }))
  const dateValues = dateRows.map((row) => row.terminal)
  const observationValues = events.map((event) => event.outcomes[terminalKey]).filter(Number.isFinite)
  return {
    n_dates: dateRows.length,
    n_obs: observationValues.length,
    date_cluster_median_pct: round(median(dateValues)),
    date_cluster_positive_rate_pct: dateValues.length
      ? round(100 * dateValues.filter((value) => value > 0).length / dateValues.length, 1)
      : null,
    date_cluster_median_mfe_pct: round(median(dateRows.map((row) => row.mfe))),
    date_cluster_median_mae_pct: round(median(dateRows.map((row) => row.mae))),
    observation_level_audit: {
      median_pct: round(median(observationValues)),
      positive_rate_pct: observationValues.length
        ? round(100 * observationValues.filter((value) => value > 0).length / observationValues.length, 1)
        : null,
    },
  }
}

function summarizeReceiptIncrement(events, signalId, benchmarkId, horizon) {
  const terminalKey = outcomeKey(benchmarkId, horizon)
  const byDate = new Map()
  for (const event of events) {
    if (!event.signals.pre20_excess_positive) continue
    const receiptPositive = event.signals[signalId]
    const value = event.outcomes[terminalKey]
    if (!Number.isFinite(value)) continue
    if (!byDate.has(event.checkpoint_date)) byDate.set(event.checkpoint_date, { positive: [], nonpositive: [] })
    byDate.get(event.checkpoint_date)[receiptPositive ? 'positive' : 'nonpositive'].push(value)
  }
  const paired = []
  let nObsPositive = 0
  let nObsNonpositive = 0
  for (const [checkpoint, cells] of byDate) {
    if (!cells.positive.length || !cells.nonpositive.length) continue
    nObsPositive += cells.positive.length
    nObsNonpositive += cells.nonpositive.length
    paired.push({
      checkpoint,
      positive_median_pct: median(cells.positive),
      nonpositive_median_pct: median(cells.nonpositive),
      difference_pct: median(cells.positive) - median(cells.nonpositive),
    })
  }
  const differences = paired.map((row) => row.difference_pct)
  return {
    comparison: 'within the price-positive cell: receipt-positive date median minus receipt-nonpositive date median',
    n_dates: paired.length,
    n_obs_receipt_positive: nObsPositive,
    n_obs_receipt_nonpositive: nObsNonpositive,
    paired_date_median_difference_pct: round(median(differences)),
    paired_date_positive_rate_pct: differences.length
      ? round(100 * differences.filter((value) => value > 0).length / differences.length, 1)
      : null,
  }
}

function writeJson(filePath, value) {
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`)
}

function writeJsonlGzip(filePath, rows) {
  const body = rows.map((row) => JSON.stringify(row)).join('\n') + (rows.length ? '\n' : '')
  fs.writeFileSync(filePath, zlib.gzipSync(Buffer.from(body), { level: 9 }))
}

function fileDigest(filePath) {
  const bytes = fs.readFileSync(filePath)
  return { sha256: sha256Bytes(bytes), bytes: bytes.length }
}

function statusFromResults(summary) {
  return {
    method_status: 'GO-DESCRIPTIVE-ONLY',
    thesis_status: 'NOT-EVALUATED-AS-BINARY-TRADING-THESIS',
    decision_rule: 'V2 reports all predeclared signals and horizons descriptively. It does not use a horizon, sample-size cutoff, or resampling interval as a thesis pass/fail gate.',
  }
}

async function main() {
  const inputLedger = []
  const revenuePeriods = periodRange(spec.sample_contract.revenue_period_start, spec.sample_contract.revenue_period_end)
  const rawRevenuePeriods = periodRange(shiftPeriod(spec.sample_contract.revenue_period_start, -15), spec.sample_contract.revenue_period_end)

  process.stderr.write(`[fetch] TaiwanStockTotalReturnIndex TAIEX through ${asOfLabel}\n`)
  const benchmarkQuery = {
    dataset: 'TaiwanStockTotalReturnIndex',
    data_id: 'TAIEX',
    start_date: '2022-11-01',
    end_date: asOf,
  }
  const benchmarkRecord = await fetchFinMind(benchmarkQuery)
  validatePayloadKeys(benchmarkRecord, benchmarkQuery.dataset)
  const benchmarkRows = benchmarkRecord.data
    .map((row) => ({ date: String(row?.date || ''), price: finite(row?.price), stock_id: String(row?.stock_id || '') }))
    .filter((row) => row.stock_id === 'TAIEX' && /^\d{4}-\d{2}-\d{2}$/.test(row.date) && row.price != null && row.price > 0)
    .sort((left, right) => left.date.localeCompare(right.date))
  if (!benchmarkRows.length || benchmarkRows.at(-1).date !== asOf) {
    throw new Error(`TAIEX total-return as-of gate failed: expected ${asOf}; got ${benchmarkRows.at(-1)?.date || 'empty'}`)
  }
  if (new Set(benchmarkRows.map((row) => row.date)).size !== benchmarkRows.length) {
    throw new Error('TAIEX total-return series contains duplicate dates')
  }
  inputLedger.push({
    spec_sha256: specSha256,
    dataset: benchmarkQuery.dataset,
    data_id: benchmarkQuery.data_id,
    start_date: benchmarkQuery.start_date,
    start_date_label: dateLabel(benchmarkQuery.start_date),
    end_date: benchmarkQuery.end_date,
    end_date_label: dateLabel(benchmarkQuery.end_date),
    normalized_rows: benchmarkRows.length,
    normalized_sha256: sha256Json(benchmarkRows),
  })
  const benchmarkDates = benchmarkRows.map((row) => row.date)
  const benchmarkByDate = new Map(benchmarkRows.map((row) => [row.date, row.price]))

  process.stderr.write(`[fetch] TaiwanStockMonthRevenue ${rawRevenuePeriods.length} full-market snapshots\n`)
  const revenueSnapshots = await mapLimit(rawRevenuePeriods, 4, async (period, index) => {
    const snapshotDate = snapshotDateForPeriod(period)
    const query = {
      dataset: 'TaiwanStockMonthRevenue',
      data_id: null,
      start_date: snapshotDate,
      end_date: snapshotDate,
    }
    const record = await fetchFinMind(query)
    const rows = normalizeRevenueSnapshot(record, snapshotDate, period)
    if ((index + 1) % 12 === 0 || index + 1 === rawRevenuePeriods.length) {
      process.stderr.write(`[fetch] revenue ${index + 1}/${rawRevenuePeriods.length}\n`)
    }
    return { period, snapshotDate, rows, record }
  })
  const revenueByStock = new Map()
  const stocksByPeriod = new Map()
  for (let snapshotIndex = 0; snapshotIndex < revenueSnapshots.length; snapshotIndex += 1) {
    const snapshot = revenueSnapshots[snapshotIndex]
    const previousSnapshot = revenueSnapshots[snapshotIndex - 1]
    if (previousSnapshot && snapshot.rows.length < previousSnapshot.rows.length * 0.8) {
      throw new Error(`revenue snapshot row count fell more than 20%: ${previousSnapshot.period}=${previousSnapshot.rows.length}; ${snapshot.period}=${snapshot.rows.length}`)
    }
    stocksByPeriod.set(snapshot.period, snapshot.rows.map((row) => row.stock_id))
    for (const row of snapshot.rows) {
      if (!revenueByStock.has(row.stock_id)) revenueByStock.set(row.stock_id, new Map())
      revenueByStock.get(row.stock_id).set(row.period, row.revenue)
    }
    inputLedger.push({
      spec_sha256: specSha256,
      dataset: 'TaiwanStockMonthRevenue',
      data_id: null,
      start_date: snapshot.snapshotDate,
      start_date_label: dateLabel(snapshot.snapshotDate),
      end_date: snapshot.snapshotDate,
      end_date_label: dateLabel(snapshot.snapshotDate),
      represented_revenue_period: snapshot.period,
      raw_rows: snapshot.record.data.length,
      normalized_four_digit_rows: snapshot.rows.length,
      normalized_sha256: sha256Json(snapshot.rows),
    })
  }

  const periodPlans = []
  const neededPriceDates = new Set()
  for (const period of revenuePeriods) {
    const monthEnd = calendarMonthEnd(period)
    const monthEndIndex = benchmarkDates.findLastIndex((date) => date <= monthEnd)
    const anchor = checkpointAnchor(period)
    const checkpointIndex = benchmarkDates.findIndex((date) => date > anchor)
    const commonReasons = []
    if (monthEndIndex < 20) commonReasons.push('benchmark_pre20_unavailable')
    if (checkpointIndex < 0) commonReasons.push('benchmark_checkpoint_unavailable')
    const plan = {
      period,
      calendar_month_end: monthEnd,
      calendar_month_end_label: dateLabel(monthEnd),
      checkpoint_anchor: anchor,
      checkpoint_anchor_label: dateLabel(anchor),
      common_exclusion_reasons: commonReasons,
      horizon_exclusion_reasons: {},
      forward_dates_by_horizon: {},
    }
    if (!commonReasons.length) {
      plan.pre_dates = benchmarkDates.slice(monthEndIndex - 20, monthEndIndex + 1)
      plan.checkpoint_index = checkpointIndex
      plan.checkpoint_date = benchmarkDates[checkpointIndex]
      plan.checkpoint_date_label = dateLabel(plan.checkpoint_date)
      for (const date of plan.pre_dates) neededPriceDates.add(date)
    }
    for (const horizon of horizons) {
      const reasons = [...commonReasons]
      if (!commonReasons.length && checkpointIndex + horizon >= benchmarkDates.length) {
        reasons.push(`benchmark_forward${horizon}_unavailable`)
      }
      plan.horizon_exclusion_reasons[horizon] = reasons
      if (!reasons.length) {
        const forwardDates = benchmarkDates.slice(checkpointIndex, checkpointIndex + horizon + 1)
        plan.forward_dates_by_horizon[horizon] = forwardDates
        for (const date of forwardDates) neededPriceDates.add(date)
      }
    }
    periodPlans.push(plan)
  }

  const priceDates = [...neededPriceDates].sort()
  process.stderr.write(`[fetch] TaiwanStockPriceAdj ${priceDates.length} full-market single-date snapshots\n`)
  let completedPriceDates = 0
  const priceSnapshotsArray = await mapLimit(priceDates, 6, async (date) => {
    const query = {
      dataset: 'TaiwanStockPriceAdj',
      data_id: null,
      start_date: date,
      end_date: date,
    }
    const record = await fetchFinMind(query)
    const normalized = normalizePriceSnapshot(record, date)
    completedPriceDates += 1
    if (completedPriceDates % 25 === 0 || completedPriceDates === priceDates.length) {
      process.stderr.write(`[fetch] price ${completedPriceDates}/${priceDates.length}\n`)
    }
    inputLedger.push({
      spec_sha256: specSha256,
      dataset: 'TaiwanStockPriceAdj',
      data_id: null,
      start_date: date,
      start_date_label: dateLabel(date),
      end_date: date,
      end_date_label: dateLabel(date),
      raw_rows: normalized.rows_total,
      normalized_four_digit_rows: normalized.four_digit_closes.size,
      normalized_sha256: sha256Json([...normalized.four_digit_closes]),
    })
    return [date, normalized.four_digit_closes]
  })
  const pricesByDate = new Map(priceSnapshotsArray)

  const eligibleEvents = []
  const exclusions = []
  const checkpointReconciliation = []
  for (const plan of periodPlans) {
    const candidates = [...new Set(stocksByPeriod.get(plan.period) || [])].sort()
    const horizonStats = Object.fromEntries(horizons.map((horizon) => [horizon, {
      candidates: candidates.length,
      eligible: 0,
      excluded: 0,
      exclusion_reason_counts: {},
    }]))
    for (const stockId of candidates) {
      const baseReasons = [...plan.common_exclusion_reasons]
      const revenues = revenueByStock.get(stockId) || new Map()
      const yoy = []
      for (let lag = 0; lag <= 3; lag += 1) {
        const currentPeriod = shiftPeriod(plan.period, -lag)
        const priorYearPeriod = shiftPeriod(currentPeriod, -12)
        const currentRevenue = revenues.get(currentPeriod)
        const priorYearRevenue = revenues.get(priorYearPeriod)
        if (!Number.isFinite(currentRevenue)) baseReasons.push(`missing_revenue_${currentPeriod}`)
        if (!Number.isFinite(priorYearRevenue) || priorYearRevenue <= 0) baseReasons.push(`invalid_yoy_denominator_${priorYearPeriod}`)
        yoy.push(Number.isFinite(currentRevenue) && Number.isFinite(priorYearRevenue) && priorYearRevenue > 0
          ? currentRevenue / priorYearRevenue - 1
          : null)
      }

      let prePrices = null
      if (!plan.common_exclusion_reasons.length) {
        const missingPreDates = plan.pre_dates.filter((date) => !pricesByDate.get(date)?.has(stockId))
        if (missingPreDates.length) baseReasons.push('incomplete_common_calendar_pre20_window')
        else prePrices = plan.pre_dates.map((date) => pricesByDate.get(date).get(stockId))
      }

      const baseUniqueReasons = [...new Set(baseReasons)]
      let commonFields = null
      if (!baseUniqueReasons.length) {
        const benchmarkPreStart = benchmarkByDate.get(plan.pre_dates[0])
        const benchmarkPreEnd = benchmarkByDate.get(plan.pre_dates.at(-1))
        const stockPreReturn = totalReturn(prePrices[0], prePrices.at(-1))
        const benchmarkPreReturn = totalReturn(benchmarkPreStart, benchmarkPreEnd)
        const pre20Excess = stockPreReturn - benchmarkPreReturn
        const oneMonthAcceleration = (yoy[0] - yoy[1]) * 100
        const threeMonthCurrent = (yoy[0] + yoy[1] + yoy[2]) / 3
        const threeMonthPrior = (yoy[1] + yoy[2] + yoy[3]) / 3
        const threeMonthAcceleration = (threeMonthCurrent - threeMonthPrior) * 100
        commonFields = {
          spec_sha256: specSha256,
          supersedes_spec_sha256: spec.supersedes.spec_sha256,
          stock_id: stockId,
          revenue_period: plan.period,
          revenue_snapshot_date: snapshotDateForPeriod(plan.period),
          revenue_snapshot_date_label: dateLabel(snapshotDateForPeriod(plan.period)),
          revenue_month_price_end_date: plan.pre_dates.at(-1),
          revenue_month_price_end_date_label: dateLabel(plan.pre_dates.at(-1)),
          pre20_start_date: plan.pre_dates[0],
          pre20_start_date_label: dateLabel(plan.pre_dates[0]),
          checkpoint_date: plan.checkpoint_date,
          checkpoint_date_label: plan.checkpoint_date_label,
          split: splitForDate(plan.checkpoint_date),
          checkpoint_year: Number(plan.checkpoint_date.slice(0, 4)),
          signals: {
            pre20_stock_return_pct: toPct(stockPreReturn),
            pre20_taiex_total_return_pct: toPct(benchmarkPreReturn),
            pre20_excess_return_pct: toPct(pre20Excess),
            pre20_excess_positive: pre20Excess > 0,
            revenue_yoy_pct: toPct(yoy[0]),
            prior_month_revenue_yoy_pct: toPct(yoy[1]),
            revenue_yoy_acceleration_1m_pp: round(oneMonthAcceleration),
            revenue_yoy_acceleration_1m_positive: oneMonthAcceleration > 0,
            revenue_yoy_3m_ma_pct: toPct(threeMonthCurrent),
            prior_revenue_yoy_3m_ma_pct: toPct(threeMonthPrior),
            revenue_yoy_acceleration_3m_ma_pp: round(threeMonthAcceleration),
            revenue_yoy_acceleration_3m_ma_positive: threeMonthAcceleration > 0,
          },
        }
      }

      for (const horizon of horizons) {
        const reasons = [...baseUniqueReasons, ...plan.horizon_exclusion_reasons[horizon]]
        let forwardPrices = null
        const forwardDates = plan.forward_dates_by_horizon[horizon]
        if (!reasons.length) {
          const missingForwardDates = forwardDates.filter((date) => !pricesByDate.get(date)?.has(stockId))
          if (missingForwardDates.length) reasons.push(`incomplete_common_calendar_forward${horizon}_window`)
          else forwardPrices = forwardDates.map((date) => pricesByDate.get(date).get(stockId))
        }
        const uniqueReasons = [...new Set(reasons)]
        if (uniqueReasons.length) {
          horizonStats[horizon].excluded += 1
          for (const reason of uniqueReasons) {
            horizonStats[horizon].exclusion_reason_counts[reason] = (horizonStats[horizon].exclusion_reason_counts[reason] || 0) + 1
          }
          exclusions.push({
            spec_sha256: specSha256,
            supersedes_spec_sha256: spec.supersedes.spec_sha256,
            stock_id: stockId,
            revenue_period: plan.period,
            horizon_sessions: horizon,
            checkpoint_date: plan.checkpoint_date || null,
            checkpoint_date_label: plan.checkpoint_date_label || null,
            reason_codes: uniqueReasons,
          })
          continue
        }

        const benchmarkStart = benchmarkByDate.get(forwardDates[0])
        const stockPathPct = forwardPrices.map((close) => toPct(totalReturn(forwardPrices[0], close)))
        const benchmarkPathPct = forwardDates.map((date) => toPct(totalReturn(benchmarkStart, benchmarkByDate.get(date))))
        eligibleEvents.push({
          ...commonFields,
          horizon_sessions: horizon,
          endpoint_date: forwardDates[horizon],
          endpoint_date_label: dateLabel(forwardDates[horizon]),
          _stock_path_pct: stockPathPct,
          _benchmark_path_pct: benchmarkPathPct,
        })
        horizonStats[horizon].eligible += 1
      }
    }
    checkpointReconciliation.push({
      revenue_period: plan.period,
      checkpoint_date: plan.checkpoint_date || null,
      checkpoint_date_label: plan.checkpoint_date_label || null,
      candidate_four_digit_revenue_rows: candidates.length,
      horizons: Object.fromEntries(horizons.map((horizon) => [horizon, {
        ...horizonStats[horizon],
        reconciles: horizonStats[horizon].eligible + horizonStats[horizon].excluded === candidates.length,
      }])),
    })
  }

  const eventsByCheckpointHorizon = new Map()
  for (const event of eligibleEvents) {
    const key = `${event.checkpoint_date}|${event.horizon_sessions}`
    if (!eventsByCheckpointHorizon.has(key)) eventsByCheckpointHorizon.set(key, [])
    eventsByCheckpointHorizon.get(key).push(event)
  }
  for (const rows of eventsByCheckpointHorizon.values()) {
    const horizon = rows[0].horizon_sessions
    const crossSectionPath = Array.from({ length: horizon + 1 }, (_, offset) => median(rows.map((row) => row._stock_path_pct[offset])))
    for (const event of rows) {
      event.outcomes = {}
      const taiexExcessPath = event._stock_path_pct.map((value, offset) => value - event._benchmark_path_pct[offset])
      const crossExcessPath = event._stock_path_pct.map((value, offset) => value - crossSectionPath[offset])
      event.outcomes[`stock_return_pct_${horizon}`] = round(event._stock_path_pct[horizon])
      event.outcomes[`taiex_total_return_pct_${horizon}`] = round(event._benchmark_path_pct[horizon])
      event.outcomes[`eligible_cross_section_median_return_pct_${horizon}`] = round(crossSectionPath[horizon])
      event.outcomes[`taiex_excess_return_pct_${horizon}`] = round(taiexExcessPath[horizon])
      event.outcomes[`taiex_mfe_excess_pct_${horizon}`] = round(Math.max(...taiexExcessPath.slice(1, horizon + 1)))
      event.outcomes[`taiex_mae_excess_pct_${horizon}`] = round(Math.min(...taiexExcessPath.slice(1, horizon + 1)))
      event.outcomes[`cross_section_excess_return_pct_${horizon}`] = round(crossExcessPath[horizon])
      event.outcomes[`cross_section_mfe_excess_pct_${horizon}`] = round(Math.max(...crossExcessPath.slice(1, horizon + 1)))
      event.outcomes[`cross_section_mae_excess_pct_${horizon}`] = round(Math.min(...crossExcessPath.slice(1, horizon + 1)))
      delete event._stock_path_pct
      delete event._benchmark_path_pct
    }
  }

  const years = [...new Set(eligibleEvents.map((event) => event.checkpoint_year))].sort()
  const splitFilters = {
    all: () => true,
    calibration: (event) => event.split === 'calibration',
    holdout: (event) => event.split === 'holdout',
    ...Object.fromEntries(years.map((year) => [`year_${year}`, (event) => event.checkpoint_year === year])),
  }
  const quadrants = [
    'price-positive__receipt-positive',
    'price-positive__receipt-nonpositive',
    'price-nonpositive__receipt-positive',
    'price-nonpositive__receipt-nonpositive',
  ]
  const resultFamilies = {}
  const receiptIncrement = {}
  for (const signalId of signalIds) {
    resultFamilies[signalId] = {}
    receiptIncrement[signalId] = {}
    for (const [splitId, splitFilter] of Object.entries(splitFilters)) {
      const splitEvents = eligibleEvents.filter(splitFilter)
      resultFamilies[signalId][splitId] = {}
      receiptIncrement[signalId][splitId] = {}
      for (const benchmarkId of benchmarkIds) {
        resultFamilies[signalId][splitId][benchmarkId] = {}
        receiptIncrement[signalId][splitId][benchmarkId] = {}
        for (const horizon of horizons) {
          const horizonEvents = splitEvents.filter((event) => event.horizon_sessions === horizon)
          resultFamilies[signalId][splitId][benchmarkId][horizon] = {}
          for (const quadrantId of quadrants) {
            const cellEvents = horizonEvents.filter((event) => quadrant(
              event.signals.pre20_excess_positive,
              event.signals[signalId],
            ) === quadrantId)
            resultFamilies[signalId][splitId][benchmarkId][horizon][quadrantId] = summarizeCell(
              cellEvents,
              benchmarkId,
              horizon,
            )
          }
          receiptIncrement[signalId][splitId][benchmarkId][horizon] = summarizeReceiptIncrement(
            horizonEvents,
            signalId,
            benchmarkId,
            horizon,
          )
        }
      }
    }
  }

  const eligibilityReconciles = checkpointReconciliation.every((row) => horizons.every((horizon) => row.horizons[horizon].reconciles))
  if (!eligibilityReconciles) throw new Error('checkpoint eligibility reconciliation failed')
  const datasetCoverage = datasetNames.map((dataset) => ({
    dataset,
    ledger_rows: inputLedger.filter((row) => row.dataset === dataset).length,
  }))

  const eligiblePath = path.join(here, 'eligible-events.jsonl.gz')
  const exclusionsPath = path.join(here, 'exclusions.jsonl.gz')
  const inputLedgerPath = path.join(here, 'input-ledger.jsonl')
  const benchmarkArtifactPath = path.join(here, 'taiex-total-return.json')
  inputLedger.sort((left, right) => [left.dataset, left.data_id || '', left.start_date, left.end_date].join('|')
    .localeCompare([right.dataset, right.data_id || '', right.start_date, right.end_date].join('|')))
  writeJsonlGzip(eligiblePath, eligibleEvents)
  writeJsonlGzip(exclusionsPath, exclusions)
  fs.writeFileSync(inputLedgerPath, inputLedger.map((row) => JSON.stringify(row)).join('\n') + '\n')
  writeJson(benchmarkArtifactPath, {
    schema_version: 1,
    spec_sha256: specSha256,
    dataset: 'TaiwanStockTotalReturnIndex',
    data_id: 'TAIEX',
    rows: benchmarkRows,
  })
  const ledgerArtifacts = {
    eligible_events: { file: path.basename(eligiblePath), rows: eligibleEvents.length, ...fileDigest(eligiblePath) },
    exclusions: { file: path.basename(exclusionsPath), rows: exclusions.length, ...fileDigest(exclusionsPath) },
    input_ledger: { file: path.basename(inputLedgerPath), rows: inputLedger.length, ...fileDigest(inputLedgerPath) },
    taiex_total_return: { file: path.basename(benchmarkArtifactPath), rows: benchmarkRows.length, ...fileDigest(benchmarkArtifactPath) },
  }
  const horizonCounts = Object.fromEntries(horizons.map((horizon) => {
    const horizonEvents = eligibleEvents.filter((event) => event.horizon_sessions === horizon)
    const eligiblePeriods = horizonEvents.map((event) => event.revenue_period).sort()
    return [horizon, {
      candidates: checkpointReconciliation.reduce((sum, row) => sum + row.horizons[horizon].candidates, 0),
      eligible: horizonEvents.length,
      excluded: exclusions.filter((row) => row.horizon_sessions === horizon).length,
      unique_eligible_stocks: new Set(horizonEvents.map((event) => event.stock_id)).size,
      unique_checkpoint_dates: new Set(horizonEvents.map((event) => event.checkpoint_date)).size,
      effective_first_revenue_period: eligiblePeriods[0] || null,
      effective_last_revenue_period: eligiblePeriods.at(-1) || null,
    }]
  }))
  const uniqueCandidateStockPeriods = checkpointReconciliation.reduce((sum, row) => sum + row.candidate_four_digit_revenue_rows, 0)
  const uniqueCheckpointDates = new Set(eligibleEvents.map((event) => event.checkpoint_date)).size

  const summary = {
    schema_version: 2,
    study_id: spec.study_id,
    spec_sha256: specSha256,
    supersedes_spec_sha256: spec.supersedes.spec_sha256,
    created_on: '2026-09-02',
    created_on_label: dateLabel('2026-09-02'),
    as_of: asOf,
    as_of_label: asOfLabel,
    study_type: spec.study_type,
    publication_scope: 'descriptive historical stress test only; no causality, p-values, significance, or executable return claim',
    datasets: datasetCoverage,
    data_contract: {
      benchmark_dataset: 'TaiwanStockTotalReturnIndex',
      benchmark_data_id: 'TAIEX',
      stock_price_dataset: 'TaiwanStockPriceAdj',
      monthly_revenue_dataset: 'TaiwanStockMonthRevenue',
      full_market_price_snapshots: priceDates.length,
      revenue_snapshots: revenueSnapshots.length,
      benchmark_first_date: benchmarkRows[0].date,
      benchmark_first_date_label: dateLabel(benchmarkRows[0].date),
      benchmark_last_date: benchmarkRows.at(-1).date,
      benchmark_last_date_label: dateLabel(benchmarkRows.at(-1).date),
    },
    sample: {
      revenue_period_start: spec.sample_contract.revenue_period_start,
      revenue_period_end: spec.sample_contract.revenue_period_end,
      unique_candidate_stock_periods: uniqueCandidateStockPeriods,
      event_horizon_candidate_rows: uniqueCandidateStockPeriods * horizons.length,
      eligible_event_horizon_rows: eligibleEvents.length,
      excluded_event_horizon_rows: exclusions.length,
      unique_eligible_stocks_any_horizon: new Set(eligibleEvents.map((event) => event.stock_id)).size,
      unique_checkpoint_dates_any_horizon: uniqueCheckpointDates,
      horizon_counts: horizonCounts,
      repeated_observation_warning: 'Stock-month observations are clustered within checkpoint dates and repeated across stocks; n_obs is not an independent-bet count.',
    },
    checkpoint_reconciliation: checkpointReconciliation,
    result_families: resultFamilies,
    receipt_increment: receiptIncrement,
    ledger_artifacts: ledgerArtifacts,
    method_limits: [
      'FinMind is the sole normalized data provider in this run; its current historical records may include later corrections and are not release-vintage snapshots. Dataset names and input hashes are preserved for reproducibility.',
      'The day-10 checkpoint is a uniform legal-reporting checkpoint, not each company’s exact release timestamp.',
      'No transaction costs, slippage, liquidity filters, sector controls, size controls, or overlapping-position constraints are modeled.',
      'Adjusted stock prices and a TAIEX total-return index reduce but do not eliminate corporate-action or data-vendor normalization risk.',
      'The current run tests monthly revenue as an incremental receipt after pre-month-end momentum; it does not test orders, margins, utilization, or product-mix receipts.',
      'The 20- and 60-session outcomes overlap across adjacent monthly checkpoints. V2 does not publish an i.i.d. date-bootstrap interval because it would not remove that serial dependence.',
      'Each horizon uses a separate complete-case cohort. A missing 60-session path never removes an otherwise complete 5- or 20-session observation.',
      'The eligible cross-section median is a second scale for absolute cell outcomes. It is not an independent robustness check for the within-date paired receipt increment, because subtracting the same checkpoint median cancels algebraically between the two receipt cells.',
    ],
  }
  summary.status = statusFromResults(summary)

  const summaryPath = path.join(here, 'summary.json')
  writeJson(summaryPath, summary)

  const publicPath = path.join(here, 'public-conclusions.md')
  const incrementText = (signalId) => horizons.map((horizon) => {
    const row = summary.receipt_increment[signalId].holdout.taiex_total_return[horizon]
    const sign = row.paired_date_median_difference_pct >= 0 ? '+' : ''
    return `${horizon} sessions ${sign}${row.paired_date_median_difference_pct}pp／正值日期 ${row.paired_date_positive_rate_pct}%／${row.n_dates} 個 checkpoint（正收據 ${row.n_obs_receipt_positive} 筆、非正收據 ${row.n_obs_receipt_nonpositive} 筆）`
  }).join('；')
  const cross20One = summary.result_families.revenue_yoy_acceleration_1m_positive.holdout.eligible_cross_section_median['20']['price-positive__receipt-positive']
  const cross20Three = summary.result_families.revenue_yoy_acceleration_3m_ma_positive.holdout.eligible_cross_section_median['20']['price-positive__receipt-positive']
  const publicText = `# 廣母體月營收波段壓力測試\n\n` +
    `- Spec SHA-256: \`${specSha256}\`\n` +
    `- Superseded v1 spec SHA-256: \`${spec.supersedes.spec_sha256}\`\n` +
    `- 資料截止：${asOfLabel}\n` +
    `- 方法狀態：${summary.status.method_status}\n` +
    `- 命題狀態：${summary.status.thesis_status}\n\n` +
    `v1 曾先要求 60-session 路徑完整才讓樣本進 5／20-session 統計，獨立審查判定那會用較長未來存續性篩掉短窗。v2 已改為每個 horizon 各自做 complete-case eligibility；訊號、checkpoint、benchmark 與統計單位都沒有因績效調整。v1 全套留在 \`v1-superseded/\`。\n\n` +
    `## 可公開\n\n` +
    `1. 月份是檢查收據的時間，不是買點。這個測試把動能截止在營收月份最後交易日，等次月 10 日之後第一個共同交易日收盤才開始計算後續路徑。\n` +
    `2. 2025 年以後的 holdout，在各 horizon 自己完整的「月結前相對動能為正」樣本中，單月 YoY 正收據相對非正收據的日期配對中位差為：${incrementText('revenue_yoy_acceleration_1m_positive')}。\n` +
    `3. 3M YoY 平均版為：${incrementText('revenue_yoy_acceleration_3m_ma_positive')}。兩個版本與三個 horizon 都是共同主結果，不能只挑較漂亮的一格。\n` +
    `4. 但「正動能＋正收據」相對同 checkpoint 全體 eligible 股票中位數的 20-session 日期中位數，單月版仍是 ${cross20One.date_cluster_median_pct}%（正值日期 ${cross20One.date_cluster_positive_rate_pct}%），3M 版是 ${cross20Three.date_cluster_median_pct}%（正值日期 ${cross20Three.date_cluster_positive_rate_pct}%）。所以小幅配對差不等於整組已取得市場優勢；橫斷面尺只用來看絕對 cell，也不是配對差的獨立驗證。\n` +
    `5. 這些數字描述的是歷史條件差，不是月營收的因果效果，也不是可直接執行的交易優勢。相鄰月份的 20／60-session 路徑互相重疊，所以 v2 不發布會低估序列相依的簡單 bootstrap 區間。\n` +
    `6. 因此，單一月營收在本歷史樣本只呈現小幅方向差，仍不足以單獨授權進場或加碼；產品組合、毛利率、訂單／出貨與同層廣度要繼續接力。\n\n` +
    `## 不可公開成這樣\n\n` +
    `- 「歷史證明月營收公布後會漲」：本研究沒有因果設計。\n` +
    `- 「${eligibleEvents.length} 筆 event-horizon 就是 ${eligibleEvents.length} 次獨立交易」：股票在同一 checkpoint 高度群聚、同一股票跨月重複，且不同 horizon 也不是不同交易。\n` +
    `- 「這是可直接交易的回測」：未計交易成本、流動性、重疊持倉與真實公告時刻。\n` +
    `- 「1M 或 3M 哪個漂亮就用哪個」：兩個版本都是事前指定的主結果。\n`
  fs.writeFileSync(publicPath, publicText)

  const artifactPaths = [
    specPath,
    path.join(here, 'run.mjs'),
    path.join(here, 'verify.mjs'),
    path.join(here, 'README.md'),
    inputLedgerPath,
    benchmarkArtifactPath,
    eligiblePath,
    exclusionsPath,
    summaryPath,
    publicPath,
    path.join(here, 'v1-superseded', 'spec.json'),
    path.join(here, 'v1-superseded', 'summary.json'),
    path.join(here, 'v1-superseded', 'run-manifest.json'),
  ]
  const manifest = {
    schema_version: 1,
    study_id: spec.study_id,
    spec_sha256: specSha256,
    created_on: '2026-09-02',
    created_on_label: dateLabel('2026-09-02'),
    artifacts: artifactPaths.map((filePath) => ({ file: path.relative(here, filePath), ...fileDigest(filePath) })),
  }
  const manifestPath = path.join(here, 'run-manifest.json')
  writeJson(manifestPath, manifest)
  process.stdout.write(`${JSON.stringify({
    method_status: summary.status.method_status,
    thesis_status: summary.status.thesis_status,
    spec_sha256: specSha256,
    eligible_event_horizon_rows: eligibleEvents.length,
    excluded_event_horizon_rows: exclusions.length,
    unique_eligible_stocks_any_horizon: summary.sample.unique_eligible_stocks_any_horizon,
    horizon_counts: summary.sample.horizon_counts,
    artifacts: { summary: fileDigest(summaryPath), manifest: fileDigest(manifestPath) },
  }, null, 2)}\n`)
}

main().catch((error) => {
  process.stderr.write(`[NO-GO] ${error?.stack || error}\n`)
  process.exitCode = 1
})
