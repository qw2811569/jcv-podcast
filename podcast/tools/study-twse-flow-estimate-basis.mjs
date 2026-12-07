#!/usr/bin/env node
// study-twse-flow-estimate-basis.mjs — JP-104 的可重跑樣本研究（唯讀官方公開端點，不寫正式資料）
//
// 回答兩個問題，作為 check-market-pack 降級規則的樣本依據：
//   1. 現行 60 日校準容忍（data/flow-tolerance-calibration.json）在最近 N 個交易日
//      會讓哪些 TWSE actor×leg 超限？單欄還是多欄？
//   2. 「BFI 原值落在 T86 股數 × 當日最低～最高價區間」這條見證，在真實資料上是否恆成立？
//      若真實資料也常落在區間外，這條見證就不能拿來分辨口徑差異與資料錯。
//
// 不改容忍檔、不寫 data/raw、不碰任何集數。官方 response 只快取在 --cache-dir（預設 repo 外）。
//
// 用法：
//   node tools/study-twse-flow-estimate-basis.mjs --end 2026-11-26 --days 60 \
//     --cache-dir ~/.cache/jp104/twse --out /tmp/study.json
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {
  classifyTwseFlowEstimateRow,
  TWSE_FLOW_CROSS_ENDPOINT,
  flowGrossLegTolerance,
  twseFlowEstimateBasis,
  verifyBfiOfficialRaw,
  TWSE_FLOW_ESTIMATE_METHOD,
} from './lib/twse-flow-estimate-basis.mjs'

const STUDY_INPUTS = Object.freeze({ quotes: 'a'.repeat(64), institutional_detail: 'b'.repeat(64) })

const podcastDir = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..')
const arg = (name, fallback = null) => {
  const index = process.argv.indexOf(name)
  return index === -1 ? fallback : process.argv[index + 1]
}
const end = arg('--end')
const days = Number(arg('--days', '60'))
const cacheDir = path.resolve(arg('--cache-dir', path.join(os.homedir(), '.cache', 'jcv-podcast-twse-study')))
const out = arg('--out')
const offline = process.argv.includes('--offline')
if (!/^\d{4}-\d{2}-\d{2}$/.test(String(end)) || !Number.isInteger(days) || days < 1 || !out) {
  console.error('用法：--end YYYY-MM-DD --days N --out <json> [--cache-dir <dir>] [--offline]')
  process.exit(2)
}
const calibration = JSON.parse(fs.readFileSync(path.join(podcastDir, 'data/flow-tolerance-calibration.json'), 'utf8'))
fs.mkdirSync(cacheDir, { recursive: true })

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
async function official(url, key) {
  const file = path.join(cacheDir, key)
  if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8'))
  if (offline) return { _missing: key }
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': 'Mozilla/5.0 (jcv-podcast JP-104 read-only study)' },
        signal: AbortSignal.timeout(120_000),
      })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const text = await res.text()
      const json = JSON.parse(text)
      fs.writeFileSync(file, text)
      await sleep(2_500) // 官方站禮貌間隔
      return json
    } catch (error) {
      if (attempt === 3) return { _error: String(error.message).slice(0, 160) }
      await sleep(5_000 * attempt)
    }
  }
  return null
}

const ymd = (date) => date.toISOString().slice(0, 10).replaceAll('-', '')
const rows = []
const skipped = []
let probe = new Date(`${end}T00:00:00Z`)
let scanned = 0
while (rows.length < days && scanned < days * 3) {
  scanned += 1
  const iso = probe.toISOString().slice(0, 10)
  const weekday = probe.getUTCDay()
  probe = new Date(probe.getTime() - 86_400_000)
  if (weekday === 0 || weekday === 6) continue
  const key = ymd(new Date(`${iso}T00:00:00Z`))
  const bfi = await official(`https://www.twse.com.tw/rwd/zh/fund/BFI82U?dayDate=${key}&type=day&response=json`, `bfi_${key}.json`)
  if (bfi?.stat !== 'OK' || !bfi?.data?.length) {
    skipped.push({ date: iso, why: bfi?._error ?? bfi?._missing ?? `BFI stat=${bfi?.stat}` })
    continue
  }
  const t86 = await official(`https://www.twse.com.tw/rwd/zh/fund/T86?date=${key}&selectType=ALLBUT0999&response=json`, `t86_${key}.json`)
  const mi = await official(`https://www.twse.com.tw/rwd/zh/afterTrading/MI_INDEX?date=${key}&type=ALL&response=json`, `mi_${key}.json`)
  const bfiCheck = verifyBfiOfficialRaw(bfi, iso)
  const basis = twseFlowEstimateBasis({ quotesRaw: mi, detailRaw: t86, expectedDate: iso })
  if (!bfiCheck.ok || !basis.ok) {
    skipped.push({ date: iso, why: [...bfiCheck.errors, ...basis.errors, ...(basis.hard_errors ?? [])].join('；') })
    continue
  }
  const legs = []
  for (const [key2, witness] of Object.entries(basis.legs)) {
    const [actor, leg] = key2.split('.')
    const bfiValue = bfiCheck.legs[actor][leg]
    const floor = calibration.per_actor_leg?.[key2]?.floor ?? null
    const tolerance = floor === null ? null : flowGrossLegTolerance(floor, bfiValue, witness.estimate_ntd)
    const diff = witness.estimate_ntd - bfiValue
    legs.push({
      actor_leg: key2,
      bfi_ntd: bfiValue,
      t86_vwap_ntd: witness.estimate_ntd,
      diff_ntd: diff,
      relative_diff_pct: bfiValue ? Math.round((diff / bfiValue) * 1e6) / 1e4 : null,
      tolerance_ntd: tolerance === null ? null : Math.round(tolerance),
      exceeded: tolerance !== null && Math.abs(diff) > tolerance,
      price_bracket: [witness.lower_ntd, witness.upper_ntd],
      bfi_in_bracket: witness.lower_ntd <= bfiValue && bfiValue <= witness.upper_ntd,
      unmatched_shares: witness.unmatched_shares,
      bracket_missing_shares: witness.bracket_missing_shares,
    })
  }
  const exceeded = legs.filter((leg) => leg.exceeded)
  const classified = exceeded.length === 1
    ? classifyTwseFlowEstimateRow({
        date: iso,
        flowPrimaryEndpoint: 'TWSE BFI82U',
        flowCrossMethod: TWSE_FLOW_ESTIMATE_METHOD,
        bfiRaw: bfi,
        quotesRaw: mi,
        detailRaw: t86,
        // 研究腳本沒有 collector witness：以同一份重算值當 witness，pack 欄以 BFI 原件當 pack row。
        witnessLegs: Object.fromEntries(Object.entries(basis.legs).map(([key2, value]) => [key2, value.estimate_ntd])),
        packFlows: Object.fromEntries(Object.entries(bfiCheck.legs).map(([actor, value]) => [actor, { buy_ntd: value.buy, sell_ntd: value.sell }])),
        floorOf: (key2) => calibration.per_actor_leg?.[key2]?.floor ?? null,
        checkerExceeded: exceeded.map((leg) => leg.actor_leg),
        // 研究腳本直接讀同一份記憶體原件，沒有 pack 收據；#206 的來源綁定以研究用佔位 SHA 表示「同一份」。
        sourceBinding: {
          flowCrossEndpoint: TWSE_FLOW_CROSS_ENDPOINT, witnessDate: iso, witnessMarket: 'twse', witnessMethod: TWSE_FLOW_ESTIMATE_METHOD,
          witnessInputs: STUDY_INPUTS, selector: { method: TWSE_FLOW_ESTIMATE_METHOD, input_raw_sha256: STUDY_INPUTS }, indexPrimarySha: STUDY_INPUTS.quotes,
        },
      })
    : null
  rows.push({
    date: iso,
    exceeded: exceeded.map((leg) => leg.actor_leg),
    outcome_current: exceeded.length ? 'DATA_CONFLICT' : 'PASS',
    outcome_jp104: !exceeded.length
      ? 'PASS'
      : classified?.eligible ? 'PASS_WITH_TWSE_FLOW_ESTIMATE_WARNING' : 'DATA_CONFLICT',
    jp104_block_reasons: classified && !classified.eligible ? classified.reasons : (exceeded.length > 1 ? ['多個 actor×leg 同日超限，不降級'] : []),
    legs,
  })
  console.log(`${iso} 超限 ${exceeded.map((leg) => leg.actor_leg).join(',') || '-'}｜區間外 ${legs.filter((leg) => !leg.bfi_in_bracket).map((leg) => leg.actor_leg).join(',') || '-'}`)
}

const allLegs = rows.flatMap((row) => row.legs.map((leg) => ({ date: row.date, ...leg })))
const nonZero = allLegs.filter((leg) => leg.bfi_ntd !== 0 || leg.t86_vwap_ntd !== 0)
const byLeg = {}
for (const leg of allLegs) {
  const entry = (byLeg[leg.actor_leg] ??= { n: 0, exceeded: 0, outside_bracket: 0, max_abs_relative_pct: 0 })
  entry.n += 1
  if (leg.exceeded) entry.exceeded += 1
  if (!leg.bfi_in_bracket) entry.outside_bracket += 1
  if (leg.relative_diff_pct !== null) entry.max_abs_relative_pct = Math.max(entry.max_abs_relative_pct, Math.abs(leg.relative_diff_pct))
}
const report = {
  schema_version: 'twse-flow-estimate-basis-study/v1',
  generated_by: 'podcast/tools/study-twse-flow-estimate-basis.mjs',
  window: { from: rows.at(-1)?.date ?? null, to: rows[0]?.date ?? null, requested_days: days, sample_days: rows.length },
  endpoints: ['TWSE BFI82U', 'TWSE T86 ALLBUT0999', 'TWSE MI_INDEX type=ALL'],
  calibration: { calibrated_at: calibration.calibrated_at, window: calibration.window, sample_days: calibration.sample_days },
  summary: {
    leg_observations: allLegs.length,
    nonzero_leg_observations: nonZero.length,
    bfi_outside_bracket: allLegs.filter((leg) => !leg.bfi_in_bracket).length,
    days_current_data_conflict: rows.filter((row) => row.outcome_current === 'DATA_CONFLICT').length,
    days_single_leg_exceed: rows.filter((row) => row.exceeded.length === 1).length,
    days_multi_leg_exceed: rows.filter((row) => row.exceeded.length > 1).length,
    days_jp104_warning: rows.filter((row) => row.outcome_jp104 === 'PASS_WITH_TWSE_FLOW_ESTIMATE_WARNING').length,
    days_jp104_still_blocked: rows.filter((row) => row.outcome_jp104 === 'DATA_CONFLICT').length,
    by_actor_leg: byLeg,
  },
  skipped,
  days: rows,
}
fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true })
fs.writeFileSync(out, `${JSON.stringify(report, null, 2)}\n`)
console.log(JSON.stringify(report.summary, null, 2))
console.log(`→ ${out}`)
