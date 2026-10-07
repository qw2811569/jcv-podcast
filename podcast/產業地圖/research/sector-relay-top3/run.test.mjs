import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'
import {
  publishableScopes,
  withheldScopes,
  assertScopeEvidence,
  rowsInGroup,
  statusCounts,
  auditGroup,
  pairedStats,
  enrichRow,
  seriesCoverage,
  sourceDigest,
  buildReceipt,
  buildResult,
  publishedMeta,
  renderReport,
  main,
} from './run.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))

// --------------------------------------------------------------- fixtures

function row(overrides = {}) {
  return {
    scope: 'tpex',
    strategy: 'leader',
    horizon: 60,
    checkpoint: 0,
    session_index: 60,
    slice: 'pre_2025',
    nonoverlap_anchor: true,
    decision_date: '2023-01-03',
    decision_date_label: '2023-01-03(Tue)',
    entry_date: '2023-01-04',
    entry_date_label: '2023-01-04(Wed)',
    end_date: '2023-04-17',
    end_date_label: '2023-04-17(Mon)',
    selected_id: 'tpex:21',
    selected_name: '半導體',
    selected_signal_return_pct: 10,
    action: 'start',
    cash_reason: null,
    regime: { trend: 'up', vol: 'high' },
    regime_detail: {},
    pool_n: 20,
    pool_ids: ['tpex:21', 'tpex:22', 'tpex:23'],
    top3_k: 3,
    signal_top3: ['tpex:21', 'tpex:22', 'tpex:23'],
    signal_top3_detail: [{ id: 'tpex:21', signal_return_pct: 10 }, { id: 'tpex:22', signal_return_pct: 8 }, { id: 'tpex:23', signal_return_pct: 6 }],
    future_top3: ['tpex:21', 'tpex:22', 'tpex:23'],
    future_top3_detail: [{ id: 'tpex:21', return_pct: 5 }, { id: 'tpex:22', return_pct: 4 }, { id: 'tpex:23', return_pct: 3 }],
    rank: 1,
    hit: true,
    status: 'settled',
    return_pct: 5,
    benchmark_return_pct: 2,
    excess_pp: 3,
    max_adverse_pct: -1,
    max_drawdown_pct: -1,
    path_complete: true,
    top3_coverage: 1,
    top3_coverage_hits: 3,
    top3_any_hit: true,
    random_single_pick_top3_rate: 0.15,
    ...overrides,
  }
}

const pendingRow = extra => row({
  status: 'pending',
  rank: null,
  hit: null,
  end_date: null,
  end_date_label: null,
  future_top3: null,
  future_top3_detail: null,
  return_pct: null,
  benchmark_return_pct: null,
  excess_pp: null,
  top3_coverage: null,
  top3_coverage_hits: null,
  top3_any_hit: null,
  ...extra,
})

const unresolvedRow = extra => row({
  status: 'unresolved',
  rank: null,
  hit: null,
  future_top3: null,
  future_top3_detail: null,
  top3_coverage: null,
  top3_coverage_hits: null,
  top3_any_hit: null,
  ...extra,
})

const cashRow = extra => row({
  status: 'cash',
  action: 'cash',
  cash_reason: 'no_positive_momentum',
  selected_id: null,
  selected_name: null,
  selected_signal_return_pct: null,
  rank: null,
  hit: null,
  return_pct: null,
  excess_pp: null,
  max_adverse_pct: null,
  max_drawdown_pct: null,
  path_complete: false,
  ...extra,
})

function group(overrides = {}) {
  return {
    scope: 'tpex',
    strategy: 'leader',
    horizon: 60,
    slice: 'all',
    view: 'all_updates',
    n: 1,
    settled: 1,
    pending: 0,
    unresolved: 0,
    cash: 0,
    hits: 1,
    hit_rate: 1,
    random_single_pick_top3_rate: 0.15,
    mean_top3_coverage: 1,
    regime: { trend: [], trend_vol: [] },
    ...overrides,
  }
}

// --------------------------------------------------------------- scope gating

test('只有上櫃可用時，twse 與 pooled 都不得發布', () => {
  assert.deepEqual(publishableScopes(['tpex']), ['tpex'])
  assert.deepEqual(publishableScopes(['twse']), ['twse'])
  assert.deepEqual(publishableScopes(['twse', 'tpex', 'pooled']), ['twse', 'tpex', 'pooled'])
  // pooled needs two real markets: with one market its buckets are that market's buckets.
  assert.deepEqual(publishableScopes(['tpex', 'pooled']), ['tpex'])
  assert.throws(() => publishableScopes([]), /NO_AVAILABLE_SCOPE/)
  assert.throws(() => publishableScopes(['pooled']), /NO_MARKET_SCOPE/)

  const withheld = withheldScopes(['tpex'], ['tpex'])
  assert.deepEqual(withheld.map(entry => entry.scope), ['twse', 'pooled'])
  assert.match(withheld.find(entry => entry.scope === 'pooled').reason, /等於該市場本身/)
})

test('缺料市場的空池不得當成空手結果發布', () => {
  const rows = [row(), row({ scope: 'twse', pool_n: 0, ...cashRow({ scope: 'twse', cash_reason: 'empty_pool' }) })]
  assert.doesNotThrow(() => assertScopeEvidence(rows, ['tpex']))
  assert.throws(() => assertScopeEvidence(rows, ['tpex', 'twse']), /MISSING_DATA_PRESENTED_AS_CASH/)
  assert.throws(() => assertScopeEvidence(rows, ['pooled']), /SCOPE_WITHOUT_ROWS/)
  assert.throws(() => assertScopeEvidence([row({ scope: 'twse', pool_n: 0, cash_reason: null })], ['twse']), /SCOPE_WITHOUT_POOL/)
})

// --------------------------------------------------------------- denominators

test('pending 不是未命中：命中率分母只有 settled', () => {
  const rows = [row(), ...Array.from({ length: 9 }, () => pendingRow())]
  const honest = group({ n: 10, settled: 1, pending: 9, hits: 1, hit_rate: 1 })
  assert.equal(auditGroup(honest, rows).hit_rate, 1)
  assert.deepEqual(statusCounts(rows), { settled: 1, pending: 9, unresolved: 0, cash: 0 })

  // hits / n instead of hits / settled
  const inflatedDenominator = group({ n: 10, settled: 1, pending: 9, hits: 1, hit_rate: 0.1 })
  assert.throws(() => auditGroup(inflatedDenominator, rows), /HIT_RATE_DENOMINATOR/)

  // a pending row that carries a verdict is a pending row counted as hit or miss
  assert.throws(() => auditGroup(honest, [row(), ...Array.from({ length: 9 }, () => pendingRow({ hit: false }))]), /UNSETTLED_WITH_VERDICT/)
  assert.throws(() => auditGroup(group({ n: 1, settled: 1, hits: 0, hit_rate: 0 }), [row({ hit: null })]), /SETTLED_WITHOUT_VERDICT/)
})

test('刪掉 unresolved 會把分母做小，gate 必須擋下', () => {
  const rows = [row(), unresolvedRow()]
  const honest = group({ n: 2, settled: 1, unresolved: 1, hits: 1, hit_rate: 1 })
  assert.equal(auditGroup(honest, rows).hit_rate, 1)
  assert.equal(rows[1].pool_n, 20, 'unresolved 不縮母體')

  // consumer drops the unresolved row
  assert.throws(() => auditGroup(honest, rows.filter(entry => entry.status !== 'unresolved')), /GROUP_ROW_COUNT/)
  // summary re-labels the unresolved row as settled-but-missed
  assert.throws(() => auditGroup(group({ n: 2, settled: 2, unresolved: 0, hits: 1, hit_rate: 0.5 }), rows), /GROUP_STATUS_MISMATCH \S+ settled engine=2 recount=1/)
  // summary quietly forgets it exists
  assert.throws(() => auditGroup(group({ n: 1, settled: 1, unresolved: 0, hits: 1, hit_rate: 1 }), rows), /GROUP_ROW_COUNT/)

  // the view filter itself must carry unresolved rows through: dropping them here is the
  // same denominator shrink one layer earlier, and live data with zero unresolved rows
  // would never expose it.
  const selector = { scope: 'tpex', strategy: 'leader', horizon: 60, slice: 'all', view: 'all_updates' }
  assert.equal(rowsInGroup(rows, selector).length, 2)
  assert.deepEqual(rowsInGroup(rows, selector).map(entry => entry.status), ['settled', 'unresolved'])
  assert.equal(rowsInGroup(rows, { ...selector, view: 'nonoverlap_anchors' }).filter(entry => entry.status === 'unresolved').length, 1)
  assert.equal(rowsInGroup([pendingRow(), cashRow(), unresolvedRow()], selector).length, 3)
})

test('視角過濾與引擎一致：handoffs 只含 start/switch，anchors 只含 anchor', () => {
  const rows = [
    row({ action: 'start', nonoverlap_anchor: true, slice: 'pre_2025' }),
    row({ action: 'continue', nonoverlap_anchor: false, slice: 'validation_2025_on' }),
    row({ action: 'switch', nonoverlap_anchor: false, slice: 'validation_2025_on' }),
    row({ action: 'cash', nonoverlap_anchor: true, slice: 'validation_2025_on' }),
    row({ horizon: 20 }),
    row({ scope: 'twse' }),
  ]
  const base = { scope: 'tpex', strategy: 'leader', horizon: 60, slice: 'all', view: 'all_updates' }
  assert.equal(rowsInGroup(rows, base).length, 4)
  assert.deepEqual(rowsInGroup(rows, { ...base, view: 'handoffs_only' }).map(entry => entry.action), ['start', 'switch'])
  assert.equal(rowsInGroup(rows, { ...base, view: 'nonoverlap_anchors' }).length, 2)
  assert.equal(rowsInGroup(rows, { ...base, slice: 'validation_2025_on' }).length, 3)
  assert.equal(rowsInGroup(rows, { ...base, horizon: 20 }).length, 1)
})

test('C1：空手列有大盤值但沒有部位報酬，不得混進同一個平均', () => {
  const rows = [row({ return_pct: 10, benchmark_return_pct: 4, excess_pp: 6 }), cashRow({ benchmark_return_pct: 100 })]
  const stats = pairedStats(rows)
  assert.equal(stats.return_n, 1)
  assert.equal(stats.excess_n, stats.return_n)
  assert.equal(stats.mean_return_pct, 10)
  assert.equal(stats.mean_benchmark_return_pct, 4, '配對分母是 1 列，不是含空手的 2 列（否則會變 52）')
  assert.equal(stats.mean_excess_pp, 6)
  assert.equal(stats.benchmark_rows_n, 2)
  assert.equal(stats.unpaired_benchmark_rows, 1)
  // the identity only holds because both sides use the same rows
  assert.ok(Math.abs(stats.mean_return_pct - stats.mean_benchmark_return_pct - stats.mean_excess_pp) < 1e-9)

  const empty = pairedStats([cashRow({ benchmark_return_pct: 100 })])
  assert.equal(empty.return_n, 0)
  assert.equal(empty.mean_benchmark_return_pct, null)
  assert.equal(empty.unpaired_benchmark_rows, 1)
})

test('短序列要分清楚是新增類股還是抓取缺口', () => {
  const dates = ['2023-01-03', '2023-01-04', '2023-01-05']
  const coverage = seriesCoverage({
    dates,
    series: [
      { id: 'tpex:21', name: '全覆蓋', values: { '2023-01-03': 1, '2023-01-04': 1, '2023-01-05': 1 } },
      { id: 'tpex:22', name: '新增類股', values: { '2023-01-04': 1, '2023-01-05': 1 } },
      { id: 'tpex:23', name: '中間缺一天', values: { '2023-01-03': 1, '2023-01-05': 1 } },
    ],
  })
  assert.deepEqual(coverage.map(entry => entry.id), ['tpex:22', 'tpex:23'], '全覆蓋的不列，其餘都要列')
  assert.equal(coverage[0].contiguous, true)
  assert.equal(coverage[0].first_label, '2023-01-04(Wed)')
  assert.equal(coverage[1].contiguous, false, '區間內缺一天不得被說成新增類股')
  assert.equal(coverage[1].sessions, 2)
  assert.equal(coverage[1].calendar_sessions, 3)
})

// --------------------------------------------------------------- receipt

test('原件 hash 少一份就換一個 digest', () => {
  const records = [
    { file: 'tpex-2023-01.json.gz', sha256_raw: 'aa', bytes_raw: 1 },
    { file: 'twse-2023-01-03.json.gz', sha256_raw: 'bb', bytes_raw: 2 },
  ]
  // expected is built here from the literal contract, not read back from the implementation
  const expected = crypto.createHash('sha256')
    .update(Buffer.from('tpex-2023-01.json.gz aa 1\ntwse-2023-01-03.json.gz bb 2\n', 'utf8'))
    .digest('hex')
  assert.deepEqual(sourceDigest(records), { n: 2, digest: expected })
  assert.notEqual(sourceDigest(records.slice(0, 1)).digest, expected)
  assert.notEqual(sourceDigest([records[0], { ...records[1], sha256_raw: 'bX' }]).digest, expected)
  assert.notEqual(sourceDigest([records[0], { ...records[1], bytes_raw: 3 }]).digest, expected)
  // order must not change the digest, duplicates and half-filled records must
  assert.equal(sourceDigest([records[1], records[0]]).digest, expected)
  assert.throws(() => sourceDigest([records[0], records[0]]), /DUPLICATE_SOURCE_RECORD/)
  assert.throws(() => sourceDigest([{ file: 'x', sha256_raw: 'aa' }]), /INCOMPLETE_SOURCE_RECORD/)
  assert.throws(() => sourceDigest([]), /NO_SOURCE_RECORDS/)
})

test('收據缺任何一份 code 或 artifact hash 就拒發', () => {
  const result = { study_id: 's', conclusion_status: 'GO-DESCRIPTIVE-ONLY', six_chain_target_gate: 'NOT_VALIDATED', published_scopes: ['tpex'], withheld_scopes: [], rows_n: 1, checkpoints: { n: 1 } }
  const input = { manifest_sha256: 'm', manifest: { records: [{ file: 'a', sha256_raw: 'aa', bytes_raw: 1 }] } }
  const codeHashes = Object.fromEntries(['spec.json', 'contract.mjs', 'contract.test.mjs', 'collect.mjs', 'collect.test.mjs', 'input.mjs', 'input.test.mjs', 'engine.mjs', 'engine.test.mjs', 'run.mjs', 'run.test.mjs', 'execution-notes.md'].map(name => [name, 'x']))
  const artifactHashes = { 'official-summary.json': 'a', 'official-rows.jsonl.gz': 'b', 'official-report.md': 'c' }
  const environment = { node: 'v0' }
  assert.equal(buildReceipt({ result, input, codeHashes, artifactHashes, environment }).inputs.source_packets_n, 1)
  assert.throws(() => buildReceipt({ result, input, codeHashes, artifactHashes: { 'official-summary.json': 'a' }, environment }), /ARTIFACT_HASH_MISSING/)
  const { 'engine.mjs': _dropped, ...missingCode } = codeHashes
  assert.throws(() => buildReceipt({ result, input, codeHashes: missingCode, artifactHashes, environment }), /CODE_HASH_MISSING engine\.mjs/)
})

// --------------------------------------------------------------- published meta

test('meta.rows 是已發布列數，被裁掉的列改用自己的欄位', () => {
  const meta = publishedMeta({
    meta: { schema_version: 1, rows: 540, checkpoints: 45 },
    publishedRowsN: 180,
    published: ['tpex'],
    withheld: [{ scope: 'twse' }, { scope: 'pooled' }],
    availableScopes: ['tpex'],
    sourceGapsN: 1090,
  })
  assert.equal(meta.rows, 180)
  assert.equal(meta.evaluated_rows_before_scope_filter, 540)
  assert.deepEqual(meta.published_scopes, ['tpex'])
  assert.deepEqual(meta.withheld_scopes, ['twse', 'pooled'])
  assert.deepEqual(meta.source_coverage_status, {
    available_scopes: ['tpex'],
    markets_available: ['tpex'],
    markets_declared: ['twse', 'tpex'],
    source_gaps_n: 1090,
    status: 'PARTIAL_SOURCE_COVERAGE',
  })
  assert.equal(meta.checkpoints, 45, '其餘 evaluator 欄位原樣保留')
  // a published count above the evaluated count means the caller wired the two backwards
  assert.throws(() => publishedMeta({ meta: { rows: 100 }, publishedRowsN: 180, published: ['tpex'], withheld: [], availableScopes: ['tpex'], sourceGapsN: 0 }), /EVALUATED_ROWS_BELOW_PUBLISHED/)
  assert.throws(() => publishedMeta({ meta: { rows: 540 }, publishedRowsN: null, published: ['tpex'], withheld: [], availableScopes: ['tpex'], sourceGapsN: 0 }), /PUBLISHED_ROWS_N_INVALID/)
  assert.equal(publishedMeta({ meta: { rows: 180 }, publishedRowsN: 180, published: ['twse', 'tpex', 'pooled'], withheld: [], availableScopes: ['twse', 'tpex', 'pooled'], sourceGapsN: 0 }).source_coverage_status.status, 'FULL_SOURCE_COVERAGE')
})

// --------------------------------------------------------------- report rendering

test('報告只驗證上櫃單一範圍：三範圍與上市單獨輸入必須拒發', () => {
  for (const published_scopes of [['twse', 'tpex', 'pooled'], ['twse'], ['tpex', 'pooled'], ['tpex', 'tpex'], [], null, undefined]) {
    assert.throws(() => renderReport({ published_scopes }), /REPORT_SCOPE_NOT_IMPLEMENTED/)
  }
})

const section = (report, from, to) => {
  const start = report.indexOf(from)
  const end = to ? report.indexOf(to) : report.length
  assert.ok(start >= 0 && end > start, `section ${from} not found`)
  return report.slice(start, end)
}

// --------------------------------------------------------------- live run

const outRoots = []
function run() {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'relay-out-'))
  outRoots.push(directory)
  return main({ outputDirectory: directory })
}

test.after(() => {
  for (const directory of outRoots) fs.rmSync(directory, { recursive: true, force: true })
})

// Lazy: a defect in the live path must fail the live tests, not crash module load and
// mask which assertion actually binds.
let cachedLive = null
const live = () => (cachedLive ??= run())

test('真資料：只發布 available_scopes 允許的範圍', () => {
  assert.deepEqual(live().result.available_scopes, ['tpex'])
  assert.deepEqual(live().result.published_scopes, ['tpex'])
  assert.deepEqual(live().result.withheld_scopes.map(entry => entry.scope), ['twse', 'pooled'])
  assert.ok(live().result.rows.every(entry => entry.scope === 'tpex'))
  assert.ok(live().result.groups.every(entry => entry.scope === 'tpex'))
  assert.ok(live().result.rows.every(entry => entry.cash_reason !== 'empty_pool'), '缺資料不得呈現為空手')
  // rendered witness: no table row belongs to a withheld scope
  assert.doesNotMatch(live().report, /^\| (twse|pooled) \|/m)
  assert.match(live().report, /^\| tpex \|/m)
})

test('真資料：報告的 60 日主表與 20 日診斷表不能互換', () => {
  const marked = structuredClone(live().result)
  for (const entry of marked.groups) {
    entry.hit_rate = entry.horizon === 60 ? 0.909 : 0.101
    entry.paired.mean_return_pct = entry.horizon === 60 ? 60.6 : 20.2
  }
  const report = renderReport(marked)
  const primary = section(report, '## 4.', '## 5.')
  const diagnostic = section(report, '## 5.', '## 6.')
  assert.match(primary, /90\.9%/)
  assert.match(primary, /60\.60%/)
  assert.doesNotMatch(primary, /10\.1%/)
  assert.doesNotMatch(primary, /20\.20%/)
  assert.match(diagnostic, /10\.1%/)
  assert.match(diagnostic, /20\.20%/)
  assert.doesNotMatch(diagnostic, /90\.9%/)
  assert.doesNotMatch(diagnostic, /60\.60%/)
  // the temporal-slice table labels its own horizon on every line
  const slices = section(report, '## 6.', '## 7.')
  const sliceLines = slices.split('\n').filter(entry => entry.startsWith('| tpex |'))
  // both label and value must move: a table that prints one horizon's numbers under the other
  // horizon's label is caught by the value check, one that relabels everything by the count check
  assert.equal(sliceLines.filter(line => line.includes('| 60 日 |')).length, 4)
  assert.equal(sliceLines.filter(line => line.includes('| 20 日 |')).length, 4)
  for (const line of sliceLines) {
    assert.match(line, line.includes('| 60 日 |') ? /90\.9%/ : /10\.1%/)
  }
})

test('真資料：狀態四分與命中率分母逐組對得起來', () => {
  for (const entry of live().result.groups) {
    assert.equal(entry.settled + entry.pending + entry.unresolved + entry.cash, entry.n)
    if (entry.settled) assert.ok(Math.abs(entry.hit_rate - entry.hits / entry.settled) < 1e-6)
    else assert.equal(entry.hit_rate, null)
    assert.equal(entry.paired.return_n, entry.paired.excess_n)
    assert.ok(entry.paired.benchmark_rows_n >= entry.paired.return_n)
    assert.ok(!Object.hasOwn(entry, 'confidence_interval') && !Object.hasOwn(entry, 'p_value'))
  }
  // the one group where the engine's benchmark mean and the paired benchmark mean must differ
  const withCash = live().result.groups.find(entry => entry.cash > 0 && entry.paired.return_n > 0)
  assert.ok(withCash, '需要至少一組含空手列才能證明配對修正有作用')
  assert.notEqual(withCash.paired.mean_benchmark_return_pct, withCash.mean_benchmark_return_pct)
})

test('真資料：報告的誠實邊界逐句在場', () => {
  assert.match(live().report, /GO-DESCRIPTIVE-ONLY/)
  assert.match(live().report, /NOT_VALIDATED/)
  assert.match(live().report, /user_target_validated=false/)
  assert.match(live().report, /89 \/ 1179 個交易日（7\.5%）/)
  // same-source consistency, not an independent second observation (Round 5 G1 ruling)
  assert.match(live().report, /官方原件與供應商轉載的一致性核對（同源）/)
  assert.match(live().report, /不是兩次獨立的經濟觀測/)
  assert.match(live().report, /連這層同源核對都沒有/)
  assert.doesNotMatch(live().report, /大盤基準第二來源交叉比對/)
  assert.match(live().report, /不是股票策略勝率/)
  assert.match(live().report, /沒有信賴區間、沒有 p 值/)
  assert.match(live().report, /最新一筆決策日是 2026-08-27\(Thu\)，不是資料截止日 2026-09-08\(Tue\)/)
  assert.match(live().report, /來源缺口 1090 筆/)
  assert.match(live().report, /沒有繞過/)
  assert.match(live().report, /語意/)
  assert.match(live().report, /六條細產業鏈/)
  // "sparse" is an arbitrary display flag in the engine summary; it must not appear as a finding
  assert.doesNotMatch(live().report, /sparse/i)
  // no confidence interval or significance claim anywhere
  assert.doesNotMatch(live().report, /信賴區間為|p\s*[<=]\s*0\.|顯著性檢定結果|統計顯著/)
  // every calendar date printed in the report carries its western year and weekday
  const bare = live().report.match(/\d{4}-\d{2}-\d{2}(?!\()/g)
  assert.deepEqual(bare, null, `報告仍有沒帶星期的日期：${bare && bare.join(',')}`)
})

test('真資料：rows 檔留下每期完整的未來前三名單', () => {
  const file = path.join(live().outputDirectory, 'official-rows.jsonl.gz')
  const lines = zlib.gunzipSync(fs.readFileSync(file)).toString('utf8').trim().split('\n')
  assert.equal(lines.length, live().result.rows_n)
  const rows = lines.map(line => JSON.parse(line))
  const settled = rows.filter(entry => entry.status === 'settled')
  assert.ok(settled.length > 0)
  for (const entry of settled) {
    assert.equal(entry.future_top3.length, entry.top3_k)
    assert.equal(entry.future_top3_names.length, entry.top3_k)
    assert.ok(entry.future_top3_names.every(name => typeof name === 'string' && name.length > 0 && !name.includes(':')))
    assert.equal(entry.future_top3_detail.length, entry.top3_k)
    assert.ok(entry.future_top3_detail.every(detail => typeof detail.name === 'string' && detail.return_pct != null))
    assert.equal(entry.pool_ids.length, entry.pool_n)
  }
  assert.ok(rows.filter(entry => entry.status === 'pending').every(entry => entry.future_top3 === null))
  assert.deepEqual(enrichRow(row(), new Map([['tpex:21', '半導體']])).future_top3_names, ['半導體', 'tpex:22', 'tpex:23'])
})

test('真資料：收據綁住 149 份原件、全部程式碼與三個產出物', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(here, 'data', 'manifest.json'), 'utf8'))
  const receipt = live().receipt
  assert.equal(receipt.inputs.source_packets_n, manifest.records.length)
  assert.equal(receipt.inputs.source_packets.length, manifest.records.length)
  assert.equal(receipt.inputs.source_packets_digest, sourceDigest(manifest.records.map(record => ({ file: record.file, sha256_raw: record.sha256_raw, bytes_raw: record.bytes_raw }))).digest)
  assert.equal(receipt.inputs.manifest_sha256, crypto.createHash('sha256').update(fs.readFileSync(path.join(here, 'data', 'manifest.json'))).digest('hex'))
  for (const name of ['spec.json', 'engine.mjs', 'input.mjs', 'run.mjs', 'run.test.mjs']) {
    assert.equal(receipt.inputs.code[name], crypto.createHash('sha256').update(fs.readFileSync(path.join(here, name))).digest('hex'), name)
  }
  for (const name of ['official-summary.json', 'official-rows.jsonl.gz', 'official-report.md']) {
    assert.equal(receipt.outputs[name], crypto.createHash('sha256').update(fs.readFileSync(path.join(live().outputDirectory, name))).digest('hex'), name)
  }
  assert.match(receipt.provenance_caveat, /不是「規則在看到結果前已對外登錄」/)
  assert.ok(receipt.environment.node.startsWith('v'))
})

test('真資料：換一個乾淨輸出根目錄重跑，三個產出物逐位元相同', () => {
  const second = run()
  for (const name of ['official-summary.json', 'official-rows.jsonl.gz', 'official-report.md']) {
    const first = fs.readFileSync(path.join(live().outputDirectory, name))
    const again = fs.readFileSync(path.join(second.outputDirectory, name))
    assert.ok(first.equals(again), `${name} 不是決定性的`)
  }
  assert.deepEqual(second.receipt.outputs, live().receipt.outputs)
  assert.deepEqual(second.receipt.inputs, live().receipt.inputs)
})


// --------------------------------------------------------------- contract + write ordering

const HASHED = ['spec.json', 'contract.mjs', 'contract.test.mjs', 'collect.mjs', 'collect.test.mjs', 'input.mjs', 'input.test.mjs', 'engine.mjs', 'engine.test.mjs', 'run.mjs', 'run.test.mjs', 'execution-notes.md']

// A throwaway code root holding only the files main() reads by path. The engine and input
// modules still come from the real static imports, so this only varies spec.json and the
// presence of hashed files.
function codeRoot({ spec, omit = [] } = {}) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'relay-code-'))
  outRoots.push(directory)
  for (const name of HASHED) {
    if (omit.includes(name)) continue
    fs.copyFileSync(path.join(here, name), path.join(directory, name))
  }
  if (spec) fs.writeFileSync(path.join(directory, 'spec.json'), `${JSON.stringify(spec, null, 2)}\n`)
  return directory
}

function freshOut() {
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'relay-fresh-'))
  outRoots.push(parent)
  return path.join(parent, 'results')
}

const realSpec = () => JSON.parse(fs.readFileSync(path.join(here, 'spec.json'), 'utf8'))

test('真資料：spec 與引擎常數不符時，執行在讀資料後立刻停住', () => {
  const data = path.join(here, 'data')
  // the declaration the engine actually implements still runs
  assert.doesNotThrow(() => main({ directory: codeRoot(), dataDirectory: data, outputDirectory: freshOut() }))
  for (const [key, value] of Object.entries({
    checkpoint_step_sessions: 10,
    signal_sessions: 30,
    primary_horizon_sessions: 20,
    diagnostic_horizon_sessions: 60,
    user_target_validated: true,
    study_id: 'renamed-study',
  })) {
    const directory = codeRoot({ spec: { ...realSpec(), [key]: value } })
    assert.throws(
      () => main({ directory, dataDirectory: data, outputDirectory: freshOut() }),
      /SPEC_ENGINE_MISMATCH/,
      key,
    )
  }
  // a spec whose declared window no longer matches the archived source must not be hashed either
  const shifted = codeRoot({ spec: { ...realSpec(), end_date: '2026-09-07' } })
  assert.throws(() => main({ directory: shifted, dataDirectory: data, outputDirectory: freshOut() }), /SPEC_SOURCE_DATE_MISMATCH/)
  const moved = codeRoot({ spec: { ...realSpec(), evaluation_start: '2023-01-07' } })
  assert.throws(() => main({ directory: moved, dataDirectory: data, outputDirectory: freshOut() }), /SPEC_EVALUATION_DATE_MISSING/)
})

test('buildResult 自己就擋契約漂移，不靠 main 先攔一次', () => {
  const spec = realSpec()
  // stubs only reach the assertions after the contract check; a contract check placed any later
  // than the first statement fails here with a TypeError instead of the contract error
  const stub = { input: { dates: [], series: [], available_scopes: ['tpex'] }, evaluation: {} }
  for (const [key, value] of Object.entries({ signal_sessions: 30, primary_horizon_sessions: 20, user_target_validated: true })) {
    assert.throws(() => buildResult({ ...stub, spec: { ...spec, [key]: value } }), /SPEC_ENGINE_MISMATCH/, key)
  }
  assert.throws(() => buildResult({ ...stub, spec }), /SPEC_SOURCE_DATE_MISMATCH/, '空日曆也要走契約而不是先炸別的錯')
})

test('真資料：任一被雜湊檔案缺席時，一個位元組都不寫出去', () => {
  const data = path.join(here, 'data')
  for (const name of ['execution-notes.md', 'contract.mjs', 'collect.test.mjs']) {
    const directory = codeRoot({ omit: [name] })
    const outDir = freshOut()
    assert.throws(() => main({ directory, dataDirectory: data, outputDirectory: outDir }), /ENOENT|CODE_HASH_MISSING/, name)
    // pre-fix this directory held official-summary.json / rows / report with no receipt
    assert.equal(fs.existsSync(outDir), false, `${name} 缺席時仍留下了未附收據的產物`)
  }
  // control: with every hashed file present the same fresh directory does get all four files
  const okOut = freshOut()
  main({ directory: codeRoot(), dataDirectory: data, outputDirectory: okOut })
  assert.deepEqual(fs.readdirSync(okOut).sort(), ['official-receipt.json', 'official-report.md', 'official-rows.jsonl.gz', 'official-summary.json'])
})

test('真資料：收據綁住 contract 與執行釐清檔，不只綁引擎', () => {
  const receipt = live().receipt
  assert.deepEqual(Object.keys(receipt.inputs.code).sort(), [...HASHED].sort())
  for (const name of ['contract.mjs', 'contract.test.mjs', 'collect.test.mjs', 'execution-notes.md']) {
    assert.equal(receipt.inputs.code[name], crypto.createHash('sha256').update(fs.readFileSync(path.join(here, name))).digest('hex'), name)
  }
})

test('真資料：summary 的 meta 不再是第二個錯誤的列數答案', () => {
  const summary = JSON.parse(fs.readFileSync(path.join(live().outputDirectory, 'official-summary.json'), 'utf8'))
  assert.equal(summary.rows_n, 180)
  assert.equal(summary.meta.rows, summary.rows_n)
  assert.equal(summary.meta.evaluated_rows_before_scope_filter, 540)
  assert.deepEqual(summary.meta.published_scopes, ['tpex'])
  assert.deepEqual(summary.meta.withheld_scopes, ['twse', 'pooled'])
  assert.equal(summary.meta.source_coverage_status.status, 'PARTIAL_SOURCE_COVERAGE')
  assert.deepEqual(summary.meta.source_coverage_status.markets_available, ['tpex'])
  assert.equal(summary.meta.source_coverage_status.source_gaps_n, summary.data.source_gaps_n)
  // the rows file is the ground truth for the count meta now claims
  const lines = zlib.gunzipSync(fs.readFileSync(path.join(live().outputDirectory, 'official-rows.jsonl.gz'))).toString('utf8').trim().split('\n')
  assert.equal(lines.length, summary.meta.rows)
})

test('真資料：未驗證的邊界句只說已查範圍，不推論全世界', () => {
  const report = live().report
  assert.match(report, /本次已取得來源尚缺可核實的歷史細分類/)
  assert.match(report, /已查範圍內無符合原定 60 日全市場前三且已成熟的事前封存樣本/)
  assert.doesNotMatch(report, /歷史上沒有 point-in-time/)
  assert.doesNotMatch(report, /本輪沒有任何事前封存/)
  assert.doesNotMatch(report, /沒有事前封存、帶時戳的主張，因此/)
})
