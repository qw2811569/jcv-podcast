#!/usr/bin/env node
// Loader + reporter for the six-chain teaching-basket exploratory study.
// Importing this module has no side effects: nothing is read, computed or written until a
// function is called. Root's fundamental-context.mjs consumes loadStudy() and the rows file.
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { evaluate } from './engine.mjs'
import { loadInput } from './input.mjs'
import {
  assertSixChainContract, buildBuckets, buildCheckpoints, dateLabel, evaluateSixChain, resolveUniverse,
} from './six-chain-engine.mjs'

// Absolute, derived from this file. A relative default would let cwd decide which copy is read.
const HERE = path.dirname(fileURLToPath(import.meta.url))
const CHAIN_DIR = path.resolve(HERE, '../../data/chains')
const CODE_FILES = ['six-chain-engine.mjs', 'six-chain-run.mjs', 'six-chain-spec.json', 'engine.mjs', 'input.mjs']

export const sha256 = bytes => crypto.createHash('sha256').update(bytes).digest('hex')

function readGzipJson(file, expectedSha) {
  const raw = zlib.gunzipSync(fs.readFileSync(file))
  const actual = sha256(raw)
  if (expectedSha && actual !== expectedSha) throw Error(`SHA_MISMATCH ${path.basename(file)} expected ${expectedSha} got ${actual}`)
  return { json: JSON.parse(raw), sha256: actual }
}

function readProbe(dir, name) {
  const meta = JSON.parse(fs.readFileSync(path.join(dir, 'classification-probe', `${name}.meta.json`)))
  const { json, sha256: digest } = readGzipJson(path.join(dir, 'classification-probe', `${name}.json.gz`), meta.sha256)
  if (json.status !== 200 || !Array.isArray(json.data)) throw Error(`PROBE_BAD_PAYLOAD ${name}`)
  if (json.data.length !== meta.rows) throw Error(`PROBE_ROW_COUNT ${name} ${json.data.length} != ${meta.rows}`)
  return { rows: json.data, meta, sha256: digest }
}

export function loadTeachingBaskets(spec, chainDir = CHAIN_DIR) {
  const baskets = []
  for (const declared of spec.teaching_baskets.included) {
    const file = path.join(chainDir, `${declared.basket_id}.json`)
    const chain = JSON.parse(fs.readFileSync(file))
    if (chain.as_of !== spec.teaching_baskets.as_of) throw Error(`CHAIN_AS_OF_DRIFT ${declared.basket_id} ${chain.as_of}`)
    // Only competition.members[].ticker. Never regex four-digit codes out of the whole file:
    // source dates and cross-role codes live in the same document.
    const members = chain.competition?.members
    if (!Array.isArray(members)) throw Error(`CHAIN_MEMBERS_MISSING ${declared.basket_id}`)
    const taiwan = members.map(member => String(member.ticker)).filter(ticker => /^\d{4}$/.test(ticker))
    if (taiwan.join(',') !== declared.members.join(',')) throw Error(`CHAIN_MEMBER_DRIFT ${declared.basket_id} ${taiwan.join(',')} != ${declared.members.join(',')}`)
    baskets.push({ basket_id: declared.basket_id, title: chain.title ?? declared.basket_id, members: taiwan, source_file: path.relative(HERE, file), source_sha256: sha256(fs.readFileSync(file)) })
  }
  // Proxy-only chains must stay out; a silent re-entry would put 2330 alone into the ranking.
  for (const excluded of spec.teaching_baskets.excluded) {
    if (baskets.some(basket => basket.basket_id === excluded.basket_id)) throw Error(`PROXY_ONLY_CHAIN_RANKED ${excluded.basket_id}`)
  }
  return baskets
}

// Completeness gate, not a point-in-time proof. The three sampled range pulls are re-hashed
// against their own meta and against the batch receipt, then every close and volume is re-read
// against the packets the study will actually price from. Agreement here says the per-day
// packets and the per-stock range pull describe the same bytes. It says nothing about the other
// 2,105 securities, about the provider vintage, or about what was knowable in 2023.
export function verifySampledBatch(dataDir, snapshotManifestBytes, prices) {
  const dir = path.join(dataDir, 'batch-check')
  const receipt = JSON.parse(fs.readFileSync(path.join(dir, 'receipt.json')))
  const manifestSha = sha256(snapshotManifestBytes)
  if (receipt.snapshot_manifest_sha256 !== manifestSha) throw Error(`BATCH_CHECK_MANIFEST_DRIFT ${receipt.snapshot_manifest_sha256} != ${manifestSha}`)
  const dates = Object.keys(prices).sort()
  if (receipt.snapshots !== dates.length) throw Error(`BATCH_CHECK_SNAPSHOT_COUNT ${receipt.snapshots} != ${dates.length}`)
  if (!Array.isArray(receipt.results) || !receipt.results.length) throw Error('BATCH_CHECK_EMPTY')
  const stocks = []
  for (const result of receipt.results) {
    const id = String(result.stock_id)
    const meta = JSON.parse(fs.readFileSync(path.join(dir, `${id}.meta.json`)))
    if (meta.sha256_raw !== result.source_sha256) throw Error(`BATCH_CHECK_META_DRIFT ${id} ${meta.sha256_raw} != ${result.source_sha256}`)
    const { json, sha256: digest } = readGzipJson(path.join(dir, `${id}.json.gz`), meta.sha256_raw)
    if (json.status !== 200 || !Array.isArray(json.data)) throw Error(`BATCH_CHECK_BAD_PAYLOAD ${id}`)
    const series = new Map()
    for (const row of json.data) {
      if (String(row.stock_id) !== id) throw Error(`BATCH_CHECK_ID_DRIFT ${id} ${row.stock_id}`)
      if (series.has(row.date)) throw Error(`BATCH_CHECK_DUPLICATE_DATE ${id} ${row.date}`)
      series.set(row.date, row)
    }
    let checked = 0
    for (const date of dates) {
      const packet = prices[date][id]
      const range = series.get(date)
      if (!packet || !range) throw Error(`BATCH_CHECK_ENDPOINT_ABSENT ${id} ${date}`)
      if (packet.close !== range.close) throw Error(`BATCH_CHECK_CLOSE_MISMATCH ${id} ${date} ${packet.close} != ${range.close}`)
      if (packet.volume !== range.Trading_Volume) throw Error(`BATCH_CHECK_VOLUME_MISMATCH ${id} ${date} ${packet.volume} != ${range.Trading_Volume}`)
      checked += 1
    }
    if (checked !== result.checked_endpoints) throw Error(`BATCH_CHECK_ENDPOINT_COUNT ${id} ${checked} != ${result.checked_endpoints}`)
    stocks.push({ stock_id: id, file: path.join('data/batch-check', `${id}.json.gz`), sha256_raw: digest, rows: json.data.length, checked_endpoints: checked, discrepancies: 0, fetched_at: meta.fetched_at })
  }
  return {
    status: 'RECOMPUTED_SAMPLED_ENDPOINTS_AGREE',
    gate: 'integrity',
    snapshot_manifest_sha256: manifestSha,
    provider_vintage_id: null,
    checked_endpoints_total: stocks.reduce((total, stock) => total + stock.checked_endpoints, 0),
    stocks,
    scope: '三檔抽樣序列與被計價封包逐點一致。這是完整性 gate，不是 PIT 證明、不證明全體證券、不證明供應商 vintage。',
  }
}

export function loadStudy({ dir = HERE, dataDir = path.join(HERE, 'data'), chainDir = CHAIN_DIR } = {}) {
  const specPath = path.join(dir, 'six-chain-spec.json')
  const specBytes = fs.readFileSync(specPath)
  const specSha = sha256(specBytes)
  const frozen = fs.readFileSync(path.join(dir, 'six-chain-spec.sha256'), 'utf8').trim().split(/\s+/)[0]
  if (frozen !== specSha) throw Error(`SPEC_SHA_MISMATCH frozen ${frozen} got ${specSha}`)
  const spec = JSON.parse(specBytes)
  assertSixChainContract(spec)

  const baselineManifest = JSON.parse(fs.readFileSync(path.join(dataDir, 'manifest.json')))
  const calendar = baselineManifest.calendar_dates
  const snapshotManifestBytes = fs.readFileSync(path.join(dataDir, 'stock-snapshots-manifest.json'))
  const snapshots = JSON.parse(snapshotManifestBytes)
  if (snapshots.calendar_sha256 !== sha256(JSON.stringify(calendar))) throw Error('CALENDAR_SHA_MISMATCH between baseline manifest and price snapshots')
  if (snapshots.cutoff !== spec.calendar.cutoff) throw Error(`CUTOFF_MISMATCH ${snapshots.cutoff}`)
  if (snapshots.complete !== true) throw Error('SNAPSHOT_MANIFEST_INCOMPLETE')
  if (snapshots.records.length !== spec.price_source.snapshot_dates) throw Error(`SNAPSHOT_COUNT ${snapshots.records.length}`)

  const checkpoints = buildCheckpoints(calendar, spec)

  // Exactly the dates the study can reach. An orphan packet or a missing one both stop the run.
  const requiredDates = new Set()
  for (const checkpoint of checkpoints) {
    requiredDates.add(checkpoint.signal_start_date)
    requiredDates.add(checkpoint.signal_date)
    for (const date of [checkpoint.entry_date, ...Object.values(checkpoint.end_dates)]) if (date) requiredDates.add(date)
  }
  const snapshotDates = new Set(snapshots.records.map(record => record.date))
  const missing = [...requiredDates].filter(date => !snapshotDates.has(date)).sort()
  const orphan = [...snapshotDates].filter(date => !requiredDates.has(date)).sort()
  if (missing.length) throw Error(`SNAPSHOT_DATES_MISSING ${missing.join(',')}`)
  if (orphan.length) throw Error(`SNAPSHOT_DATES_ORPHAN ${orphan.join(',')}`)

  const prices = {}
  const priceSources = []
  let priceRowCount = 0
  for (const record of snapshots.records) {
    const file = path.join(dataDir, record.file)
    const { json } = readGzipJson(file, record.sha256_raw)
    if (json.status !== 200 || !Array.isArray(json.data)) throw Error(`PRICE_BAD_PAYLOAD ${record.file}`)
    if (json.data.length !== record.row_count) throw Error(`PRICE_ROW_COUNT ${record.file}`)
    const day = {}
    for (const row of json.data) {
      if (row.date !== record.date) throw Error(`PRICE_DATE_DRIFT ${record.file} ${row.date}`)
      if (Object.hasOwn(day, row.stock_id)) throw Error(`PRICE_DUPLICATE_ID ${record.file} ${row.stock_id}`)
      day[row.stock_id] = { close: row.close, volume: row.Trading_Volume }
    }
    prices[record.date] = day
    priceRowCount += json.data.length
    priceSources.push({ date: record.date, date_label: record.date_label, file: record.file, sha256_raw: record.sha256_raw, rows: record.row_count, fetched_at: record.fetched_at })
  }

  // Runs before any outcome: a packet that disagrees with the sampled range pull stops the study.
  const sampledBatch = verifySampledBatch(dataDir, snapshotManifestBytes, prices)

  const stockInfo = readProbe(dataDir, 'query-2')
  const chainTaxonomy = readProbe(dataDir, 'query-0')
  const { universe, rejected, non_iso_date_values } = resolveUniverse(stockInfo.rows, spec)
  const buckets = buildBuckets(chainTaxonomy.rows, universe)
  if (buckets.length !== spec.comparator_taxonomy.declared_bucket_count) throw Error(`BUCKET_COUNT_DRIFT ${buckets.length}`)
  const teaching = loadTeachingBaskets(spec, chainDir)

  // Technical regime comes from the frozen baseline engine, unmodified, so the two studies
  // cannot drift apart. Baseline calls the axis `vol`; the six-chain rows call it `volatility`.
  const baselineInput = loadInput(dataDir)
  const baseline = evaluate({ ...baselineInput, evaluationStart: spec.calendar.evaluation_start })
  const regimeByDate = {}
  for (const row of baseline.rows) regimeByDate[row.decision_date] = { trend: row.regime.trend, volatility: row.regime.vol }
  for (const checkpoint of checkpoints) {
    if (!regimeByDate[checkpoint.decision_date]) throw Error(`REGIME_MISSING ${checkpoint.decision_date}`)
  }
  if (baseline.meta.checkpoints !== checkpoints.length) throw Error(`BASELINE_CHECKPOINT_DRIFT ${baseline.meta.checkpoints} != ${checkpoints.length}`)

  return {
    spec,
    spec_sha256: specSha,
    // Absolute paths, kept so the receipt can re-read exactly the files this run executed.
    paths: { dir, dataDir, chainDir, code: HERE },
    calendar,
    checkpoints,
    baskets: buckets,
    teaching,
    prices,
    universe,
    universe_rejected: rejected,
    universe_non_iso_date_values: non_iso_date_values,
    regimeByDate,
    sources: {
      spec: { file: 'six-chain-spec.json', sha256: specSha },
      baseline_calendar: { file: 'data/manifest.json', calendar_sha256: snapshots.calendar_sha256, sessions: calendar.length },
      stock_info: { file: 'data/classification-probe/query-2.json.gz', sha256: stockInfo.sha256, rows: stockInfo.rows.length, fetched_at: stockInfo.meta.fetched_at },
      industry_chain: { file: 'data/classification-probe/query-0.json.gz', sha256: chainTaxonomy.sha256, rows: chainTaxonomy.rows.length, fetched_at: chainTaxonomy.meta.fetched_at },
      prices: { dataset: snapshots.dataset, snapshots: priceSources.length, rows: priceRowCount, provider_vintage_id: null, files: priceSources },
      sampled_batch_check: sampledBatch,
      chains: teaching.map(basket => ({ basket_id: basket.basket_id, file: basket.source_file, sha256: basket.source_sha256 })),
      code: Object.fromEntries(CODE_FILES.map(file => [file, sha256(fs.readFileSync(path.join(HERE, file)))])),
    },
  }
}

export function runStudy(study) {
  return evaluateSixChain({
    spec: study.spec,
    calendar: study.calendar,
    checkpoints: study.checkpoints,
    prices: study.prices,
    universe: study.universe,
    buckets: study.baskets,
    teaching: study.teaching,
    regimeByDate: study.regimeByDate,
  })
}

export function rowsToJsonl(rows) {
  return rows.map(row => JSON.stringify(row)).join('\n') + '\n'
}

// Every artefact the receipt vouches for is hashed from the bytes that will be written, and the
// spec, the code and the dates are re-read at receipt time. A run that edited a rule file between
// loadStudy() and writeResults() is refused instead of being signed with the load-time hashes.
export function buildReceipt(study, results, artefacts) {
  if (!artefacts || typeof artefacts !== 'object') throw Error('RECEIPT_ARTEFACTS_REQUIRED')
  for (const name of ['results/six-chain-rows.jsonl', 'results/six-chain-summary.json', 'results/six-chain-report.md']) {
    if (typeof artefacts[name] !== 'string') throw Error(`RECEIPT_ARTEFACT_MISSING ${name}`)
  }

  const specBytes = fs.readFileSync(path.join(study.paths.dir, 'six-chain-spec.json'))
  const specSha = sha256(specBytes)
  if (specSha !== study.spec_sha256) throw Error(`RECEIPT_SPEC_DRIFT ${study.spec_sha256} -> ${specSha}`)
  const spec = JSON.parse(specBytes)
  assertSixChainContract(spec)
  for (const [file, digest] of Object.entries(study.sources.code)) {
    const actual = sha256(fs.readFileSync(path.join(study.paths.code, file)))
    if (actual !== digest) throw Error(`RECEIPT_CODE_DRIFT ${file} ${digest} -> ${actual}`)
  }

  const dates = [
    ['cutoff', results.meta.cutoff_label, dateLabel(spec.calendar.cutoff)],
    ['last_decision', results.meta.last_decision_label, dateLabel(spec.calendar.expected_last_decision_date)],
    ['first_decision', results.meta.first_decision_label, dateLabel(spec.calendar.evaluation_start)],
  ]
  for (const [key, actual, expected] of dates) if (actual !== expected) throw Error(`RECEIPT_DATE_DRIFT ${key} ${actual} != ${expected}`)

  // The rules the engine actually ran, hashed. A silently reworded rule changes this digest and
  // stops matching a receipt archived under the old wording.
  const ruleDigest = sha256(JSON.stringify(results.meta.rules))
  if (results.meta.study_id !== spec.study_id) throw Error(`RECEIPT_RULE_DRIFT study_id ${results.meta.study_id}`)
  if (results.meta.conclusion_class !== spec.conclusion_class) throw Error(`RECEIPT_RULE_DRIFT conclusion_class ${results.meta.conclusion_class}`)
  if (results.meta.min_bucket_members !== spec.comparator_taxonomy.min_eligible_members) throw Error('RECEIPT_RULE_DRIFT min_bucket_members')
  if (results.meta.weighting !== spec.weighting.primary) throw Error('RECEIPT_RULE_DRIFT weighting')

  return {
    schema_version: 2,
    study_id: study.spec.study_id,
    conclusion_class: study.spec.conclusion_class,
    pit_claimed: false,
    user_target_validated: false,
    spec_frozen_before_outcomes: true,
    spec_sha256: study.spec_sha256,
    rule_digest_sha256: ruleDigest,
    rules: results.meta.rules,
    sources: study.sources,
    outputs: Object.fromEntries(Object.entries({
      'results/six-chain-rows.jsonl': { rows: results.basket_rows.length },
      'results/six-chain-summary.json': { rows: results.selection_rows.length, groups: results.summary.baskets.length, selection_views: results.summary.selection_views.length },
      'results/six-chain-report.md': {},
    }).map(([name, extra]) => [name, { sha256: sha256(artefacts[name]), bytes: Buffer.byteLength(artefacts[name]), ...extra }])),
    universe: {
      accepted: study.universe.size,
      rejected_unknown_identity: study.universe_rejected.unknown_identity.length,
      rejected_unknown_identity_conflicting_type: study.universe_rejected.unknown_identity_conflicting_type.length,
      rejected_excluded_category: study.universe_rejected.excluded_category.length,
      rejected_excluded_type: study.universe_rejected.excluded_type.length,
      non_iso_date_values: study.universe_non_iso_date_values,
      observation_meaning: 'latest valid-calendar row per stock_id. A stale last observation does not prove the listing still exists, and the population does not prove complete delisting coverage.',
      exclusion_rule: 'every same-day industry_category is tested against the exclusion list; the longest name is a display label only.',
    },
    determinism: 'Rerunning with the same inputs reproduces every file byte-for-byte except generated_at.',
    limitations: [
      'Restated 2026 classification, not point-in-time. Comparator buckets overlap and are not the same granularity.',
      'The population is the fetch-day surviving/restated set of latest valid observations. It neither proves continued listing nor covers delistings.',
      'Eligibility verifies only the two signal-side dates (t-60 and t); the 59 sessions between them are not checked.',
      'Teaching baskets hold 2-3 stocks against comparators of at least 5. Size and granularity differ; concentration can move a rank in either direction.',
      'Sampled endpoint agreement on 2330/2383/1519 is an integrity gate. It does not certify the provider vintage or all securities.',
      'No significance claim, no confidence interval, no cost-inclusive performance.',
    ],
    generated_at: new Date().toISOString(),
  }
}

const percent = value => (value == null ? 'n/a' : `${value.toFixed(2)}%`)
const ratio = value => (value == null ? 'n/a' : value.toFixed(3))
const strategyName = strategy => (strategy === 'leader' ? '純動能榜首' : '前二續抱')
const viewName = view => ({ all: '全部更新', new_or_switch: '建立／換棒', nonoverlap_anchors: '非重疊窗' })[view] ?? view

export function renderReport(study, results) {
  const { summary, meta, checkpoints } = results
  const batch = study.sources.sampled_batch_check
  const primary = summary.baskets.filter(group => group.horizon_sessions === 60 && group.view === 'all')
  const diagnostic = summary.baskets.filter(group => group.horizon_sessions === 20 && group.view === 'all')
  const anchors = summary.baskets.filter(group => group.horizon_sessions === 60 && group.view === 'nonoverlap_anchors')
  const bucketRange = counts => `${Math.min(...counts)}–${Math.max(...counts)}`
  const selfExcluded = Math.max(...results.basket_rows.map(row => row.comparator_self_excluded))
  const line = group => `| ${group.basket_id} | ${group.n} | ${group.status_counts.confirmed_hit} | ${group.status_counts.confirmed_miss} | ${group.status_counts.ambiguous} | ${group.status_counts.unresolved} | ${group.status_counts.pending} | ${group.status_counts.ineligible} | ${percent(group.mean_return_pct)} | ${percent(group.median_return_pct)} | ${ratio(group.hit_rate_low)}–${ratio(group.hit_rate_high)} |`
  const header = '| 籃 | 列數 | confirmed_hit | confirmed_miss | ambiguous | unresolved | pending | ineligible | 平均報酬 | 中位報酬 | 保守命中率區間 |\n| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | :---: |'

  return `# 六鏈教材台股樣本 — 探索性重述分類結果

結論等級：**${meta.conclusion_class}**。使用者目標「六鏈在相似環境下未來 60 日全市場前三」**未驗證**（\`user_target_validated: false\`），本檔任何數字都不是它的證據。

資料截點 ${meta.cutoff_label}；決策點 ${meta.first_decision_label} 至 ${meta.last_decision_label}，共 ${meta.checkpoints} 個，步長 20 個交易日。截點本身不是決策點，不重設續抱狀態。

## 這份結果在測什麼、不在測什麼

- **在測**：四個教材台股樣本籃（等權、成員在決策日凍結、t+1 收盤進場），在**這批來源分類籃**（\`TaiwanStockIndustryChain\` 的 industry／sub_industry，${meta.taxonomy_bucket_count} 個桶）之中的相對位置。
- **不在測**：全市場真實前三。分類取自 2026 年抓取的快照（觀察日全部 ≥2025-03-30），套回 2023-2026 的歷史窗，是**重述**不是 point-in-time。
- **不在測**：六鏈語意接棒策略。本輪的兩條選擇規則是這一輪才事前固定的研究對照，節目過去沒有執行過。
- **排除**：\`hbm\`（0 檔台股）與 \`two-nanometer\`（僅 2330 一檔）標 proxy-only，不排名、不進接棒選項、不進任何分子或分母。

## 規模與粒度差（必讀，否則下面的名次會被誤讀）

教材籃只有 2-3 檔（\`advanced-packaging\` 只有 2330／3711 兩檔，且橫跨晶圓製造與封測兩個角色）；comparator 桶至少 5 檔。**兩邊的規模與粒度不同口徑，集中度可能往任一方向影響名次，不能當成同口徑勝負。** 小籃不必然比大籃分散——等權籃的報酬離散度由成員相關性與個股風險決定，成員少只是移除了平均化的機會，不保證離散度較大。本輪沒有量測兩邊的離散度，所以不對方向下結論。

comparator 桶彼此不互斥：同一檔股票可同時屬於多個桶。逐 checkpoint 的桶數（原始 ${meta.taxonomy_bucket_count} → 至少 5 檔可用 → 凍結集合去重後）為 ${bucketRange(checkpoints.map(cp => cp.min_members_bucket_count))} → ${bucketRange(checkpoints.map(cp => cp.deduped_bucket_count))}。四個教材籃彼此不互為 comparator。

**自我排除規則本輪一次都沒觸發**（實測 comparator_self_excluded 最大值 = ${selfExcluded}）。原因是結構性的：comparator 桶至少 5 檔，教材籃只有 2-3 檔，凍結集合不可能完全相同。這條規則有寫、有測試（見 \`six-chain-engine.test.mjs\` 的同名案例），但在這個組態下沒有作用——不要把它當成本輪結果的保護。

## 60 交易日主評分（全部 checkpoint）

${header}
${primary.map(line).join('\n')}

保守命中率區間：下界只算 \`confirmed_hit\`，上界另計入 \`ambiguous\` 與 \`unresolved\`。分母是**全部成熟且 eligible 的列**，未決樣本沒有被丟掉。這是描述性位置命中，**不是獲利勝率**。

## 20 交易日診斷（不取代 60 日結論）

${header}
${diagnostic.map(line).join('\n')}

## 非重疊 60 日窗（checkpoint 0, 3, 6…）

${header}
${anchors.map(line).join('\n')}

非重疊只是不共享報酬區間，**不等於統計獨立**：共同市場因子仍在，跨桶成員仍重複。

## 事前固定的選擇對照

| 規則 | 期窗 | 列數 | 空手 | 換棒 | 平均報酬 | 中位報酬 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
${summary.selection.map(group => `| ${strategyName(group.strategy)} | ${group.horizon_sessions} 日 | ${group.n} | ${group.cash} | ${group.switches} | ${percent(group.mean_return_pct)} | ${percent(group.median_return_pct)} |`).join('\n')}

空手列報酬記 \`null\` 不記 0，不計入命中側。空手原因分開記：\`no_positive_momentum\`（動能非正）與 \`insufficient_eligible_baskets\`（資料不足）——資料不足不是負動能空手。**不宣稱每期必有換棒**，換棒次數照實列於上表。

### 選擇規則的前三命中（三個視角 × 兩個期窗，全列不挑）

上表只有報酬，看不出「選到的那一籃有沒有進前三」。下表補命中分母。**分母 \`eligible\` 只算成熟且真的有持籃的列**：空手列沒有名次可對錯，未到期列還沒有結果，兩者各自留數不折進 0 報酬勝場。

| 規則 | 期窗 | 視角 | 列數 | confirmed_hit | confirmed_miss | ambiguous | unresolved | pending | 空手 | eligible 分母 | 保守命中率區間 | 報酬列數 | 平均報酬 |
| --- | ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | :---: | ---: | ---: |
${summary.selection_views.map(group => `| ${strategyName(group.strategy)} | ${group.horizon_sessions} 日 | ${viewName(group.view)} | ${group.n} | ${group.confirmed_hit} | ${group.confirmed_miss} | ${group.ambiguous} | ${group.unresolved} | ${group.pending} | ${group.cash} | ${group.eligible_denominator} | ${ratio(group.hit_rate_low)}–${ratio(group.hit_rate_high)} | ${group.return_n} | ${percent(group.mean_return_pct)} |`).join('\n')}

「建立／換棒」與「非重疊」都是**同一次續抱模擬的切片**：只過濾已經算好的決策列，不會用切片重跑續抱狀態機，所以 \`continue\` 列帶的主線和完整跑法帶的是同一條。非重疊切片仍不等於統計獨立。

## 誠實邊界

1. 母體是抓取日 \`TaiwanStockInfo\` 每個代號的**最新有效觀察列**（${meta.universe_stock_count} 檔四碼普通股，排除 ETF／存託憑證／創新板／興櫃）。**最後觀察日不是上市或下市日**：本輪有 ${meta.universe_stale_observation_count} 檔的最新觀察早於抓取日 ${meta.universe_fetch_day_label}，它們留在母體內。這個母體**不證明個股仍存續，也不證明下市覆蓋完整**。不是 PIT 母體。
   排除清單比對的是 latest same-day 的**每一個** \`industry_category\`，任一命中就排除；最長字串只是 display label，不是已解析的階層葉節點，沒有任何計算讀它。
2. eligibility 只驗訊號窗兩個端點（t-60 與 t）的正還原價與訊號日正成交量；中間 59 個交易日的連續性沒有驗，因為本研究只封存 93 個日期。這比 baseline 的 61 點完整窗寬鬆。
3. \`TaiwanStockPriceAdj\` 是 vintage-dependent 還原序列，\`provider_vintage_id\` 為 null，抓取時點混合。本輪在計算任何 outcome 之前重新核對三檔抽樣原件：${batch.stocks.map(stock => stock.stock_id).join('／')} 各 ${batch.stocks[0].checked_endpoints} 個端點、合計 ${batch.checked_endpoints_total} 點，收盤價與成交量與被計價封包逐點相同，原件 sha256 同時對上各自 meta 與 batch receipt，snapshot manifest 雜湊也對上。**這是完整性 gate，不是 PIT 證明**：它不證明其餘 ${meta.universe_stock_count - batch.stocks.length} 檔、不證明供應商 vintage、不證明當年可得值。
4. 排名是**保守界**不是最緊可達區間：某 comparator 已知 4 檔各 +100%、剩 1 檔缺價時，即使該股 -100% 整籃仍至少 +60%，但本輪仍當任意 unknown 處理，界因此偏寬。
5. eligibility 只驗兩個端點，所以「訊號窗中間停牌很久」的個股不會被擋下來。本輪沒有量測這種情形發生幾次。
6. 沒有做任何顯著性檢定、信賴區間、因果宣稱、成本後 NAV。正負結果照實呈現，兩者都不是原策略的確證或否證。
7. 供給瓶頸與市場原先預期尚未形成覆蓋各決策時點、可核當時可得性的完整來源，匹配記 UNKNOWN。另有11筆歷史事件作研究原料，未混進本輪訊號。
`
}

export function buildArtefacts(study, results) {
  return {
    'results/six-chain-rows.jsonl': rowsToJsonl(results.basket_rows),
    'results/six-chain-summary.json': JSON.stringify({
      meta: results.meta, summary: results.summary, selection_rows: results.selection_rows, checkpoints: results.checkpoints,
    }, null, 2) + '\n',
    'results/six-chain-report.md': renderReport(study, results),
  }
}

export function writeResults(study, results, outDir = path.join(HERE, 'results')) {
  fs.mkdirSync(outDir, { recursive: true })
  // The receipt hashes the exact strings written below, so no artefact can be signed by
  // description while different bytes land on disk.
  const artefacts = buildArtefacts(study, results)
  const receipt = buildReceipt(study, results, artefacts)
  // mtime 0 keeps the gzip byte-identical across reruns.
  fs.writeFileSync(path.join(outDir, 'six-chain-rows.jsonl.gz'), zlib.gzipSync(Buffer.from(artefacts['results/six-chain-rows.jsonl']), { level: 9, mtime: 0 }))
  fs.writeFileSync(path.join(outDir, 'six-chain-summary.json'), artefacts['results/six-chain-summary.json'])
  fs.writeFileSync(path.join(outDir, 'six-chain-report.md'), artefacts['results/six-chain-report.md'])
  fs.writeFileSync(path.join(outDir, 'six-chain-receipt.json'), JSON.stringify(receipt, null, 2) + '\n')
  for (const [name, file] of [['results/six-chain-summary.json', 'six-chain-summary.json'], ['results/six-chain-report.md', 'six-chain-report.md']]) {
    const written = sha256(fs.readFileSync(path.join(outDir, file)))
    if (written !== receipt.outputs[name].sha256) throw Error(`RECEIPT_OUTPUT_DRIFT ${name} ${written} != ${receipt.outputs[name].sha256}`)
  }
  return { rows_sha256: receipt.outputs['results/six-chain-rows.jsonl'].sha256, rows: results.basket_rows.length }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const study = loadStudy()
  const results = runStudy(study)
  const written = writeResults(study, results)
  console.log(JSON.stringify({
    study_id: results.meta.study_id,
    checkpoints: results.meta.checkpoints,
    basket_rows: results.meta.basket_rows,
    expected_basket_rows: results.meta.expected_basket_rows,
    last_decision: results.meta.last_decision_label,
    cutoff: results.meta.cutoff_label,
    universe: results.meta.universe_stock_count,
    buckets: results.meta.taxonomy_bucket_count,
    rows_sha256: written.rows_sha256,
    user_target_validated: false,
    pit_claimed: false,
  }, null, 2))
}
