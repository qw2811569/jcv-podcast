#!/usr/bin/env node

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
const bootstrapSeed = 20260902
const bootstrapResamples = 2000
const horizons = [...spec.calendar_contract.forward_horizons_sessions]
const maxHorizon = Math.max(...horizons)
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

function percentile(values, probability) {
  const usable = values.filter(Number.isFinite).sort((left, right) => left - right)
  if (!usable.length) return null
  const index = (usable.length - 1) * probability
  const lower = Math.floor(index)
  const upper = Math.ceil(index)
  if (lower === upper) return usable[lower]
  return usable[lower] + (usable[upper] - usable[lower]) * (index - lower)
}

function mulberry32(seed) {
  let state = seed >>> 0
  return () => {
    state += 0x6D2B79F5
    let value = state
    value = Math.imul(value ^ (value >>> 15), value | 1)
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61)
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}

function seedFor(label) {
  const digest = crypto.createHash('sha256').update(label).digest()
  return bootstrapSeed ^ digest.readUInt32BE(0)
}

function bootstrapMedianInterval(values, label) {
  const usable = values.filter(Number.isFinite)
  if (!usable.length) return { low_pct: null, high_pct: null, resamples: bootstrapResamples }
  const random = mulberry32(seedFor(label))
  const medians = []
  for (let iteration = 0; iteration < bootstrapResamples; iteration += 1) {
    const sample = []
    for (let index = 0; index < usable.length; index += 1) {
      sample.push(usable[Math.floor(random() * usable.length)])
    }
    medians.push(median(sample))
  }
  return {
    low_pct: round(percentile(medians, 0.025)),
    high_pct: round(percentile(medians, 0.975)),
    resamples: bootstrapResamples,
  }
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
      const response = await fetch(url, { headers, signal: AbortSignal.timeout(30000) })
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

function summarizeCell(events, benchmarkId, horizon, label) {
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
    date_cluster_bootstrap_interval_pct: bootstrapMedianInterval(dateValues, label),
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

function summarizeReceiptIncrement(events, signalId, benchmarkId, horizon, label) {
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
    nObsPositive += cells.positive.length
    nObsNonpositive += cells.nonpositive.length
    if (!cells.positive.length || !cells.nonpositive.length) continue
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
    paired_date_bootstrap_interval_pct: bootstrapMedianInterval(differences, label),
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
  const holdout20 = signalIds.map((signalId) => summary.receipt_increment[signalId].holdout.taiex_total_return['20'])
  const adequate = holdout20.every((row) => row.n_dates >= 12)
  const medians = holdout20.map((row) => row.paired_date_median_difference_pct)
  const intervals = holdout20.map((row) => row.paired_date_bootstrap_interval_pct)
  const stablePositive = adequate
    && medians.every((value) => Number.isFinite(value) && value > 0)
    && intervals.every((range) => Number.isFinite(range.low_pct) && range.low_pct > 0)
  return {
    method_status: 'GO-DESCRIPTIVE-ONLY',
    thesis_status: stablePositive ? 'DESCRIPTIVE-POSITIVE-ACROSS-BOTH-SIGNALS' : 'NO-STABLE-INCREMENTAL-RECEIPT-EDGE-DEMONSTRATED',
    holdout_20d_paired_dates_adequate: adequate,
    decision_rule: 'A stable positive label requires both predeclared signals to have at least 12 paired holdout checkpoint dates, positive median receipt increment, and a descriptive bootstrap interval wholly above zero. This is not a significance test.',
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
  for (const snapshot of revenueSnapshots) {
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
    const reasons = []
    if (monthEndIndex < 20) reasons.push('benchmark_pre20_unavailable')
    if (checkpointIndex < 0) reasons.push('benchmark_checkpoint_unavailable')
    if (checkpointIndex >= 0 && checkpointIndex + maxHorizon >= benchmarkDates.length) {
      reasons.push('benchmark_forward60_unavailable')
    }
    const plan = {
      period,
      calendar_month_end: monthEnd,
      calendar_month_end_label: dateLabel(monthEnd),
      checkpoint_anchor: anchor,
      checkpoint_anchor_label: dateLabel(anchor),
      global_exclusion_reasons: reasons,
    }
    if (!reasons.length) {
      plan.pre_dates = benchmarkDates.slice(monthEndIndex - 20, monthEndIndex + 1)
      plan.checkpoint_index = checkpointIndex
      plan.checkpoint_date = benchmarkDates[checkpointIndex]
      plan.checkpoint_date_label = dateLabel(plan.checkpoint_date)
      plan.forward_dates = benchmarkDates.slice(checkpointIndex, checkpointIndex + maxHorizon + 1)
      for (const date of [...plan.pre_dates, ...plan.forward_dates]) neededPriceDates.add(date)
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
    const exclusionReasonCounts = {}
    let eligibleCount = 0
    for (const stockId of candidates) {
      const reasons = [...plan.global_exclusion_reasons]
      const revenues = revenueByStock.get(stockId) || new Map()
      const yoy = []
      for (let lag = 0; lag <= 3; lag += 1) {
        const currentPeriod = shiftPeriod(plan.period, -lag)
        const priorYearPeriod = shiftPeriod(currentPeriod, -12)
        const currentRevenue = revenues.get(currentPeriod)
        const priorYearRevenue = revenues.get(priorYearPeriod)
        if (!Number.isFinite(currentRevenue)) reasons.push(`missing_revenue_${currentPeriod}`)
        if (!Number.isFinite(priorYearRevenue) || priorYearRevenue <= 0) reasons.push(`invalid_yoy_denominator_${priorYearPeriod}`)
        yoy.push(Number.isFinite(currentRevenue) && Number.isFinite(priorYearRevenue) && priorYearRevenue > 0
          ? currentRevenue / priorYearRevenue - 1
          : null)
      }

      let prices = null
      if (!plan.global_exclusion_reasons.length) {
        const requiredDates = [...plan.pre_dates, ...plan.forward_dates]
        const missingDates = requiredDates.filter((date) => !pricesByDate.get(date)?.has(stockId))
        if (missingDates.length) reasons.push('incomplete_common_calendar_price_window')
        else {
          prices = {
            pre: plan.pre_dates.map((date) => pricesByDate.get(date).get(stockId)),
            forward: plan.forward_dates.map((date) => pricesByDate.get(date).get(stockId)),
          }
        }
      }

      const uniqueReasons = [...new Set(reasons)]
      if (uniqueReasons.length) {
        for (const reason of uniqueReasons) exclusionReasonCounts[reason] = (exclusionReasonCounts[reason] || 0) + 1
        exclusions.push({
          spec_sha256: specSha256,
          stock_id: stockId,
          revenue_period: plan.period,
          checkpoint_date: plan.checkpoint_date || null,
          checkpoint_date_label: plan.checkpoint_date_label || null,
          reason_codes: uniqueReasons,
        })
        continue
      }

      const benchmarkPreStart = benchmarkByDate.get(plan.pre_dates[0])
      const benchmarkPreEnd = benchmarkByDate.get(plan.pre_dates.at(-1))
      const stockPreReturn = totalReturn(prices.pre[0], prices.pre.at(-1))
      const benchmarkPreReturn = totalReturn(benchmarkPreStart, benchmarkPreEnd)
      const pre20Excess = stockPreReturn - benchmarkPreReturn
      const oneMonthAcceleration = (yoy[0] - yoy[1]) * 100
      const threeMonthCurrent = (yoy[0] + yoy[1] + yoy[2]) / 3
      const threeMonthPrior = (yoy[1] + yoy[2] + yoy[3]) / 3
      const threeMonthAcceleration = (threeMonthCurrent - threeMonthPrior) * 100
      const benchmarkStart = benchmarkByDate.get(plan.forward_dates[0])
      const stockPathPct = prices.forward.map((close) => toPct(totalReturn(prices.forward[0], close)))
      const benchmarkPathPct = plan.forward_dates.map((date) => toPct(totalReturn(benchmarkStart, benchmarkByDate.get(date))))
      eligibleEvents.push({
        spec_sha256: specSha256,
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
        _stock_path_pct: stockPathPct,
        _benchmark_path_pct: benchmarkPathPct,
      })
      eligibleCount += 1
    }
    checkpointReconciliation.push({
      revenue_period: plan.period,
      checkpoint_date: plan.checkpoint_date || null,
      checkpoint_date_label: plan.checkpoint_date_label || null,
      candidate_four_digit_revenue_rows: candidates.length,
      eligible_rows: eligibleCount,
      excluded_rows: candidates.length - eligibleCount,
      exclusion_reason_counts: exclusionReasonCounts,
      reconciles: eligibleCount + (candidates.length - eligibleCount) === candidates.length,
    })
  }

  const eventsByCheckpoint = new Map()
  for (const event of eligibleEvents) {
    if (!eventsByCheckpoint.has(event.checkpoint_date)) eventsByCheckpoint.set(event.checkpoint_date, [])
    eventsByCheckpoint.get(event.checkpoint_date).push(event)
  }
  for (const rows of eventsByCheckpoint.values()) {
    const crossSectionPath = Array.from({ length: maxHorizon + 1 }, (_, offset) => median(rows.map((row) => row._stock_path_pct[offset])))
    for (const event of rows) {
      event.outcomes = {}
      const taiexExcessPath = event._stock_path_pct.map((value, offset) => value - event._benchmark_path_pct[offset])
      const crossExcessPath = event._stock_path_pct.map((value, offset) => value - crossSectionPath[offset])
      for (const horizon of horizons) {
        event.outcomes[`stock_return_pct_${horizon}`] = round(event._stock_path_pct[horizon])
        event.outcomes[`taiex_total_return_pct_${horizon}`] = round(event._benchmark_path_pct[horizon])
        event.outcomes[`eligible_cross_section_median_return_pct_${horizon}`] = round(crossSectionPath[horizon])
        event.outcomes[`taiex_excess_return_pct_${horizon}`] = round(taiexExcessPath[horizon])
        event.outcomes[`taiex_mfe_excess_pct_${horizon}`] = round(Math.max(...taiexExcessPath.slice(1, horizon + 1)))
        event.outcomes[`taiex_mae_excess_pct_${horizon}`] = round(Math.min(...taiexExcessPath.slice(1, horizon + 1)))
        event.outcomes[`cross_section_excess_return_pct_${horizon}`] = round(crossExcessPath[horizon])
        event.outcomes[`cross_section_mfe_excess_pct_${horizon}`] = round(Math.max(...crossExcessPath.slice(1, horizon + 1)))
        event.outcomes[`cross_section_mae_excess_pct_${horizon}`] = round(Math.min(...crossExcessPath.slice(1, horizon + 1)))
      }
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
          resultFamilies[signalId][splitId][benchmarkId][horizon] = {}
          for (const quadrantId of quadrants) {
            const cellEvents = splitEvents.filter((event) => quadrant(
              event.signals.pre20_excess_positive,
              event.signals[signalId],
            ) === quadrantId)
            resultFamilies[signalId][splitId][benchmarkId][horizon][quadrantId] = summarizeCell(
              cellEvents,
              benchmarkId,
              horizon,
              `${signalId}|${splitId}|${benchmarkId}|${horizon}|${quadrantId}`,
            )
          }
          receiptIncrement[signalId][splitId][benchmarkId][horizon] = summarizeReceiptIncrement(
            splitEvents,
            signalId,
            benchmarkId,
            horizon,
            `increment|${signalId}|${splitId}|${benchmarkId}|${horizon}`,
          )
        }
      }
    }
  }

  const eligibilityReconciles = checkpointReconciliation.every((row) => row.reconciles)
  if (!eligibilityReconciles) throw new Error('checkpoint eligibility reconciliation failed')
  const datasetCoverage = datasetNames.map((dataset) => ({
    dataset,
    ledger_rows: inputLedger.filter((row) => row.dataset === dataset).length,
  }))

  const eligiblePath = path.join(here, 'eligible-events.jsonl.gz')
  const exclusionsPath = path.join(here, 'exclusions.jsonl.gz')
  const inputLedgerPath = path.join(here, 'input-ledger.jsonl')
  writeJsonlGzip(eligiblePath, eligibleEvents)
  writeJsonlGzip(exclusionsPath, exclusions)
  fs.writeFileSync(inputLedgerPath, inputLedger.map((row) => JSON.stringify(row)).join('\n') + '\n')
  const ledgerArtifacts = {
    eligible_events: { file: path.basename(eligiblePath), rows: eligibleEvents.length, ...fileDigest(eligiblePath) },
    exclusions: { file: path.basename(exclusionsPath), rows: exclusions.length, ...fileDigest(exclusionsPath) },
    input_ledger: { file: path.basename(inputLedgerPath), rows: inputLedger.length, ...fileDigest(inputLedgerPath) },
  }

  const summary = {
    schema_version: 1,
    study_id: spec.study_id,
    spec_sha256: specSha256,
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
      candidate_stock_periods: checkpointReconciliation.reduce((sum, row) => sum + row.candidate_four_digit_revenue_rows, 0),
      eligible_stock_periods: eligibleEvents.length,
      excluded_stock_periods: exclusions.length,
      unique_eligible_stocks: new Set(eligibleEvents.map((event) => event.stock_id)).size,
      unique_checkpoint_dates: eventsByCheckpoint.size,
      repeated_observation_warning: 'Stock-month observations are clustered within checkpoint dates and repeated across stocks; n_obs is not an independent-bet count.',
    },
    checkpoint_reconciliation: checkpointReconciliation,
    result_families: resultFamilies,
    receipt_increment: receiptIncrement,
    ledger_artifacts: ledgerArtifacts,
    method_limits: [
      'FinMind is the sole normalized data provider in this run; dataset names and input hashes are preserved for reproducibility.',
      'The day-10 checkpoint is a uniform legal-reporting checkpoint, not each company’s exact release timestamp.',
      'No transaction costs, slippage, liquidity filters, sector controls, size controls, or overlapping-position constraints are modeled.',
      'Adjusted stock prices and a TAIEX total-return index reduce but do not eliminate corporate-action or data-vendor normalization risk.',
      'The current run tests monthly revenue as an incremental receipt after pre-month-end momentum; it does not test orders, margins, utilization, or product-mix receipts.',
      'The 20- and 60-session outcomes overlap across adjacent monthly checkpoints. The date bootstrap clusters stocks within checkpoint but does not remove serial overlap across checkpoints, so its descriptive interval may understate uncertainty.',
    ],
  }
  summary.status = statusFromResults(summary)

  const summaryPath = path.join(here, 'summary.json')
  writeJson(summaryPath, summary)

  const publicPath = path.join(here, 'public-conclusions.md')
  const h20One = summary.receipt_increment.revenue_yoy_acceleration_1m_positive.holdout.taiex_total_return['20']
  const h20Three = summary.receipt_increment.revenue_yoy_acceleration_3m_ma_positive.holdout.taiex_total_return['20']
  const alignedOne = summary.result_families.revenue_yoy_acceleration_1m_positive.holdout.taiex_total_return['20']['price-positive__receipt-positive']
  const alignedThree = summary.result_families.revenue_yoy_acceleration_3m_ma_positive.holdout.taiex_total_return['20']['price-positive__receipt-positive']
  const publicText = `# 廣母體月營收波段壓力測試\n\n` +
    `- Spec SHA-256: \`${specSha256}\`\n` +
    `- 資料截止：${asOfLabel}\n` +
    `- 方法狀態：${summary.status.method_status}\n` +
    `- 命題狀態：${summary.status.thesis_status}\n\n` +
    `## 可公開\n\n` +
    `1. 月份是檢查收據的時間，不是買點。這個測試把動能截止在營收月份最後交易日，等次月 10 日之後第一個共同交易日收盤才開始計算後續路徑。\n` +
    `2. 2025 年以後的 holdout，1M 營收加速度搭配正動能的 20-session 對 TAIEX 日期群聚中位數為 ${alignedOne.date_cluster_median_pct}%，正值日期比率 ${alignedOne.date_cluster_positive_rate_pct}%（${alignedOne.n_dates} 個 checkpoint、${alignedOne.n_obs} 筆 stock-month）。\n` +
    `3. 同一批正動能股票裡，1M 正收據相對非正收據的 20-session 配對日期中位差為 ${h20One.paired_date_median_difference_pct}%（描述性 bootstrap 區間 ${h20One.paired_date_bootstrap_interval_pct.low_pct}% 到 ${h20One.paired_date_bootstrap_interval_pct.high_pct}%；${h20One.n_dates} 個可配對 checkpoint）。\n` +
    `4. 3M MA 版本的正動能＋正收據 20-session 日期群聚中位數為 ${alignedThree.date_cluster_median_pct}%，正值日期比率 ${alignedThree.date_cluster_positive_rate_pct}%；其正收據相對非正收據配對中位差為 ${h20Three.paired_date_median_difference_pct}%（區間 ${h20Three.paired_date_bootstrap_interval_pct.low_pct}% 到 ${h20Three.paired_date_bootstrap_interval_pct.high_pct}%）。兩版都必須一起看，不能只挑較漂亮者。\n` +
    `5. 因此公開判讀依命題狀態而定：${summary.status.thesis_status === 'NO-STABLE-INCREMENTAL-RECEIPT-EDGE-DEMONSTRATED' ? '這份歷史資料不足以證明「單一月營收轉強」能穩定替既有動能增加 20-session 超額報酬；營收只能當 checkpoint，仍須產品組合、毛利率、訂單／出貨與同層廣度接力。' : '兩種事前定義的營收訊號都呈現描述性正向增量，但仍只足以把月營收當升級 checkpoint，不能單獨變成買點。'}\n\n` +
    `## 不可公開成這樣\n\n` +
    `- 「歷史證明月營收公布後會漲」：本研究沒有因果設計。\n` +
    `- 「${eligibleEvents.length} 筆就是 ${eligibleEvents.length} 次獨立交易」：股票在同一 checkpoint 高度群聚，且同一股票跨月重複。\n` +
    `- 「這是可直接交易的回測」：未計交易成本、流動性、重疊持倉與真實公告時刻。\n` +
    `- 「1M 或 3M 哪個漂亮就用哪個」：兩個版本都是事前指定的主結果。\n`
  fs.writeFileSync(publicPath, publicText)

  const artifactPaths = [
    specPath,
    path.join(here, 'run.mjs'),
    path.join(here, 'verify.mjs'),
    path.join(here, 'README.md'),
    inputLedgerPath,
    eligiblePath,
    exclusionsPath,
    summaryPath,
    publicPath,
  ]
  const manifest = {
    schema_version: 1,
    study_id: spec.study_id,
    spec_sha256: specSha256,
    created_on: '2026-09-02',
    created_on_label: dateLabel('2026-09-02'),
    artifacts: artifactPaths.map((filePath) => ({ file: path.basename(filePath), ...fileDigest(filePath) })),
  }
  const manifestPath = path.join(here, 'run-manifest.json')
  writeJson(manifestPath, manifest)
  process.stdout.write(`${JSON.stringify({
    method_status: summary.status.method_status,
    thesis_status: summary.status.thesis_status,
    spec_sha256: specSha256,
    eligible_stock_periods: eligibleEvents.length,
    excluded_stock_periods: exclusions.length,
    unique_eligible_stocks: summary.sample.unique_eligible_stocks,
    unique_checkpoint_dates: summary.sample.unique_checkpoint_dates,
    artifacts: { summary: fileDigest(summaryPath), manifest: fileDigest(manifestPath) },
  }, null, 2)}\n`)
}

main().catch((error) => {
  process.stderr.write(`[NO-GO] ${error?.stack || error}\n`)
  process.exitCode = 1
})
