// JP-104：TWSE 法人金額 BFI82U／T86 VWAP 估算差異的同口徑正負測試。
// 2026-11-23 自營商自行買賣賣出：BFI 139.49 億 vs T86 VWAP 140.97 億，差 1.48 億 > 容忍 1.41 億。
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import test from 'node:test'

import { buildPack, DATE, loadParts, setBfiLeg } from './testlib/jp104-twse-flow-fixture.mjs'

const CHECKER = path.join(import.meta.dirname, 'check-market-pack.mjs')
const OLD_STOP = /dealer_proprietary\.sell：BFI 139\.49 億 vs T86 VWAP 140\.97 億，差 1\.48 億 > 該 actor×leg 容忍 1\.41 億/

function runChecker(t, pack, args = []) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'jp104-pack-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const file = path.join(root, 'pack.json')
  const audit = path.join(root, 'audit.json')
  fs.writeFileSync(file, `${JSON.stringify(pack, null, 2)}\n`)
  const child = spawnSync(process.execPath, [CHECKER, '--pack', file, '--audit-out', audit, ...args], {
    cwd: path.resolve(import.meta.dirname, '..'),
    encoding: 'utf8',
  })
  return {
    ...child,
    output: `${child.stdout}\n${child.stderr}`,
    audit: fs.existsSync(audit) ? JSON.parse(fs.readFileSync(audit, 'utf8')) : null,
  }
}

test('11/23 舊口徑重現：沒有凍結 T86／MI_INDEX 輸入可驗時，維持原 DATA_CONFLICT STOP', (t) => {
  const result = runChecker(t, buildPack(t, loadParts(), { witnessMode: 'legacy' }))
  assert.equal(result.status, 2, result.output)
  assert.match(result.output, OLD_STOP)
  assert.match(result.output, /DATA_CONFLICT: 兩源對不上，預設阻擋/)
  assert.equal(result.audit.status, 'DATA_CONFLICT')
  assert.deepEqual(result.audit.flow_estimate_warnings, [])
})

test('11/23 新版：確認為估算口徑差異 → 採 BFI、留可機讀警示、exit 0', (t) => {
  const result = runChecker(t, buildPack(t, loadParts()))
  assert.equal(result.status, 0, result.output)
  assert.doesNotMatch(result.output, /DATA_CONFLICT/)
  assert.match(result.output, /TWSE_FLOW_ESTIMATE_BASIS_DIVERGENCE 2026-11-23 twse dealer_proprietary\.sell/)
  assert.match(result.output, /PASS_WITH_TWSE_FLOW_ESTIMATE_WARNING warnings=1/)
  const { audit } = result
  assert.equal(audit.status, 'PASS_WITH_TWSE_FLOW_ESTIMATE_WARNING')
  assert.equal(audit.passed, true)
  assert.equal(audit.twse_flow_dual_source_consistent, false)
  assert.equal(audit.flow_estimate_warnings.length, 1)
  const [warning] = audit.flow_estimate_warnings
  assert.deepEqual({
    code: warning.code,
    date: warning.date,
    market: warning.market,
    actor_leg: warning.actor_leg,
    bfi_ntd: warning.bfi_ntd,
    t86_vwap_ntd: warning.t86_vwap_ntd,
    diff_ntd: warning.diff_ntd,
    tolerance_ntd: warning.tolerance_ntd,
    calibrated_floor_ntd: warning.calibrated_floor_ntd,
    adopted_source: warning.adopted_source,
    adopted_ntd: warning.adopted_ntd,
  }, {
    code: 'TWSE_FLOW_ESTIMATE_BASIS_DIVERGENCE',
    date: DATE,
    market: 'twse',
    actor_leg: 'dealer_proprietary.sell',
    bfi_ntd: 13_948_846_743,
    t86_vwap_ntd: 14_096_973_319,
    diff_ntd: 148_126_576,
    tolerance_ntd: 140_969_733,
    calibrated_floor_ntd: 125_101_508,
    adopted_source: 'TWSE BFI82U',
    adopted_ntd: 13_948_846_743,
  })
  assert.equal(warning.evidence.bfi_raw_identity, 'PASS')
  assert.equal(warning.evidence.recomputed_estimate_ntd, 14_096_973_319)
  assert.equal(warning.evidence.unmatched_shares, 0)
  assert.deepEqual(
    [warning.evidence.price_bracket.lower_ntd, warning.evidence.price_bracket.upper_ntd],
    [13_438_356_228, 14_713_242_461],
  )
  assert.match(warning.sources.flow_primary.raw_sha256, /^[a-f0-9]{64}$/)
  assert.equal(warning.sources.flow_cross.method, 'detail_shares_x_daily_security_vwap')
  assert.ok(warning.reason.includes('不是完全雙源一致'))
})

test('11/23 recording profile（postclose 用的 profile）同樣只降級該欄', (t) => {
  const result = runChecker(t, buildPack(t, loadParts(), { mode: 'recording' }), ['--profile', 'recording'])
  assert.equal(result.status, 0, result.output)
  assert.equal(result.audit.status, 'PASS_WITH_TWSE_FLOW_ESTIMATE_WARNING')
  assert.equal(result.audit.profile, 'recording')
})

test('正常一致：BFI 落在容忍內 → 一般 PASS，沒有警示、TWSE 雙源一致', (t) => {
  const parts = loadParts()
  setBfiLeg(parts, 'dealer_proprietary', 'sell', 14_096_973_319)
  const result = runChecker(t, buildPack(t, parts))
  assert.equal(result.status, 0, result.output)
  assert.doesNotMatch(result.output, /TWSE_FLOW_ESTIMATE_BASIS_DIVERGENCE/)
  assert.equal(result.audit.status, 'PASS_LIMITED_CROSSCHECK')
  assert.equal(result.audit.twse_flow_dual_source_consistent, true)
  assert.deepEqual(result.audit.flow_estimate_warnings, [])
})

// JP-37／#207（2026-12-18 裁示）：原件驗齊的純金額超限改採 BFI82U＋警示；區間外就不准寫「算術相容」。
test('BFI 金額落在 T86 股數×當日高低價區間外 → 採 BFI 並警示，不宣稱算術相容', (t) => {
  const parts = loadParts()
  setBfiLeg(parts, 'dealer_proprietary', 'sell', 13_000_000_000)
  const result = runChecker(t, buildPack(t, parts))
  assert.equal(result.status, 0, result.output)
  assert.match(result.output, /dealer_proprietary\.sell：BFI 130\.00 億 vs T86 VWAP 140\.97 億/)
  assert.equal(result.audit.status, 'PASS_WITH_TWSE_FLOW_ESTIMATE_WARNING')
  const [warning] = result.audit.flow_estimate_warnings
  assert.deepEqual([warning.actor_leg, warning.adopted_ntd, warning.basis], ['dealer_proprietary.sell', 13_000_000_000, 'twse_flow_bfi_adopted_unbracketed'])
  assert.equal(Object.hasOwn(warning.evidence, 'price_bracket'), false)
  assert.doesNotMatch(result.output, /(?<!不宣稱)算術相容/)
})

test('官方資料錯：BFI 原件不是 stat=OK → 不降級', (t) => {
  const parts = loadParts()
  parts.bfi.stat = '很抱歉，沒有符合條件的資料!'
  const result = runChecker(t, buildPack(t, parts))
  assert.equal(result.status, 2, result.output)
  assert.match(result.output, /BFI82U stat=很抱歉/)
  assert.match(result.output, OLD_STOP)
})

test('日期錯：T86 原件日期不是該列日期 → 不降級', (t) => {
  const parts = loadParts()
  parts.t86.date = '20261124'
  const result = runChecker(t, buildPack(t, parts))
  assert.equal(result.status, 2, result.output)
  assert.match(result.output, /T86 payload date 2026-11-24 ≠ 2026-11-23/)
  assert.match(result.output, OLD_STOP)
})

test('涵蓋不完整：T86 有找不到逐檔行情的股數 → 不降級', (t) => {
  const parts = loadParts()
  const extra = parts.t86.fields.map(() => '0')
  extra[0] = '9999'
  extra[1] = '不存在'
  extra[parts.t86.fields.indexOf('自營商賣出股數(自行買賣)')] = '1,000'
  parts.t86.data.push(extra)
  const result = runChecker(t, buildPack(t, parts))
  assert.equal(result.status, 2, result.output)
  assert.match(result.output, /dealer_proprietary\.sell 有 1000 股找不到逐檔行情/)
})

test('官方資料缺：flow_cross 的凍結 T86 原件不見 → 契約錯誤，不得當 0 或降級', (t) => {
  const parts = loadParts()
  // 讓這份 T86 的 content hash 獨一無二；data/raw 若剛好有真 collector 凍過的同一份，刪 fixture 也刪不掉。
  parts.t86.jp104_missing_case = true
  const pack = buildPack(t, parts)
  const flowCross = pack.source_evidence.find((item) => item.role === 'flow_cross' && item.market === 'twse')
  const witnessFile = path.resolve(import.meta.dirname, '../.tmp-fixtures/raw', `${flowCross.raw_sha256}.json`)
  const witness = JSON.parse(fs.readFileSync(witnessFile, 'utf8'))
  const t86File = path.resolve(import.meta.dirname, '../.tmp-fixtures/raw', `${witness.input_raw_sha256.institutional_detail}.json`)
  const backup = fs.readFileSync(t86File)
  fs.rmSync(t86File)
  t.after(() => fs.writeFileSync(t86File, backup))
  const result = runChecker(t, pack)
  assert.equal(result.status, 1, result.output)
  assert.match(result.output, /institutional_detail：找不到凍結 raw/)
  assert.equal(result.audit.status, 'FAIL')
})

test('同列兩個 actor×leg 超限 → 兩欄都採 BFI 並警示，都不宣稱算術相容（JP-37／#207）', (t) => {
  const parts = loadParts()
  setBfiLeg(parts, 'investment_trust', 'buy', 26_000_000_000)
  const result = runChecker(t, buildPack(t, parts))
  assert.equal(result.status, 0, result.output)
  assert.match(result.output, /dealer_proprietary\.sell：BFI 139\.49 億 vs T86 VWAP 140\.97 億/)
  assert.match(result.output, /investment_trust\.buy：BFI 260\.00 億/)
  assert.equal(result.audit.flow_estimate_warnings.length, 2)
  for (const warning of result.audit.flow_estimate_warnings) assert.equal(warning.evidence.price_bracket_checked, false)
})

test('硬衝突：指數雙源不符時，即使法人差異可降級也不放行', (t) => {
  const parts = loadParts()
  parts.twseRow.index_close += 1
  const result = runChecker(t, buildPack(t, parts))
  assert.equal(result.status, 2, result.output)
  assert.match(result.output, /DATA_CONFLICT（硬）/)
  assert.equal(result.audit.status, 'DATA_CONFLICT_HARD')
})

test('其他衝突：同列另有 published 全 0 的可裁決衝突時仍擋', (t) => {
  const parts = loadParts()
  const result = runChecker(t, (() => {
    const pack = buildPack(t, parts)
    const tpex = pack.rows.find((row) => row.market === 'tpex')
    tpex.institutional_flows.investment_trust = { buy_ntd: 0, sell_ntd: 0, net_ntd: 0, data_status: 'published' }
    return pack
  })())
  assert.notEqual(result.status, 0, result.output)
  assert.equal(result.audit.passed, false)
})

test('TPEx 不受影響：TPEx 列超限照舊阻擋，不套 TWSE 降級', (t) => {
  const parts = loadParts()
  const pack = buildPack(t, parts, {
    tpexWitnessMethod: 'fixture_vwap',
    tpexVwapLegs: { 'foreign_ex_dealer.buy': 10_000_000_000 },
  })
  const result = runChecker(t, pack)
  assert.equal(result.status, 2, result.output)
  assert.match(result.output, /2026-11-23 tpex foreign_ex_dealer\.buy/)
  assert.equal(result.audit.status, 'DATA_CONFLICT')
})

test('witness 被換口徑：重算 T86×VWAP 與 witness 不同 → 不降級', (t) => {
  const parts = loadParts()
  parts.witness.vwap_legs['dealer_proprietary.sell'] += 50_000_000
  const result = runChecker(t, buildPack(t, parts))
  assert.equal(result.status, 2, result.output)
  assert.match(result.output, /與 flow_cross witness .* 不同口徑/)
})

// ---- 第 2 輪（首審 major 1、3）：降級前必須驗齊十欄並從原件重算全列 ----

test('不完整 witness：兩欄超限、第二欄從 witness 拿掉 → 仍 DATA_CONFLICT，不能只算剩下的一欄', (t) => {
  const parts = loadParts()
  setBfiLeg(parts, 'investment_trust', 'buy', 26_000_000_000)
  delete parts.witness.vwap_legs['investment_trust.buy']
  const result = runChecker(t, buildPack(t, parts))
  assert.equal(result.status, 2, result.output)
  assert.match(result.output, OLD_STOP)
  assert.match(result.output, /flow_cross witness 缺 investment_trust\.buy/)
  assert.equal(result.audit.status, 'DATA_CONFLICT')
  assert.deepEqual(result.audit.flow_estimate_warnings, [])
})

test('不完整 witness：只有一欄超限，但 witness 缺其他欄 → 不降級', (t) => {
  const parts = loadParts()
  delete parts.witness.vwap_legs['foreign_dealer.sell']
  const result = runChecker(t, buildPack(t, parts))
  assert.equal(result.status, 2, result.output)
  assert.match(result.output, /flow_cross witness 缺 foreign_dealer\.sell/)
})

test('witness 另一欄被改成與 BFI 相同（遮掉第二個超限）→ 原件重算抓到，不降級', (t) => {
  const parts = loadParts()
  setBfiLeg(parts, 'investment_trust', 'buy', 26_000_000_000)
  parts.witness.vwap_legs['investment_trust.buy'] = 26_000_000_000
  const result = runChecker(t, buildPack(t, parts))
  assert.equal(result.status, 2, result.output)
  assert.match(result.output, /重算 investment_trust\.buy=27234291339，與 flow_cross witness 26000000000 不同口徑/)
  assert.equal(result.audit.status, 'DATA_CONFLICT')
})

test('T86 股數缺值：未超限欄有空白股數格 → 不能當 0，不降級', (t) => {
  const parts = loadParts()
  const column = parts.t86.fields.indexOf('外資自營商買進股數')
  const row = parts.t86.data.find((item) => item[column] === '0')
  row[column] = ''
  const result = runChecker(t, buildPack(t, parts))
  assert.equal(result.status, 2, result.output)
  assert.match(result.output, /foreign_dealer\.buy 有 1 格 T86 股數缺值或不是非負整數，不能當 0/)
  assert.deepEqual(result.audit.flow_estimate_warnings, [])
})

test('完整十欄重算的證據寫進 audit', (t) => {
  const result = runChecker(t, buildPack(t, loadParts()))
  assert.equal(result.status, 0, result.output)
  const [warning] = result.audit.flow_estimate_warnings
  assert.deepEqual(warning.evidence.full_row_recompute, {
    actor_legs_checked: 10,
    exceeded_actor_legs: ['dealer_proprietary.sell'],
    witness_max_abs_diff_ntd: 0,
    invalid_share_cells: 0,
    unmatched_shares: 0,
  })
  assert.match(warning.reason, /差異原因未經證實/)
  assert.match(warning.reason, /ALLBUT0999/)
})

test('合法人工裁決與 TWSE 估算警示並存 → exit 0、PASS_ADJUDICATED、警示照留', (t) => {
  const pack = buildPack(t, loadParts(), { tpexZeroActor: 'investment_trust' })
  pack.validation.overall = 'ADJUDICATED'
  pack.validation.adjudication = {
    by: 'jp104-synthetic-owner',
    at: '2026-11-27 18:30:00',
    reason: '合成測試：TPEx 投信全 0 經人工確認',
    scope: ['2026-11-23 tpex investment_trust'],
  }
  const result = runChecker(t, pack)
  assert.equal(result.status, 0, result.output)
  assert.equal(result.audit.status, 'PASS_ADJUDICATED')
  assert.equal(result.audit.twse_flow_dual_source_consistent, false)
  assert.equal(result.audit.flow_estimate_warnings.length, 1)
  assert.ok(result.audit.soft_conflicts.length >= 1)
  assert.equal(result.audit.adjudication.by, 'jp104-synthetic-owner')
})

// ---- 第 3 輪（二審 major 1）：正式 TWSE 每列先驗齊十欄與原件，再由重算判超限 ----

test('witness 漏掉唯一實際超限欄（其餘都在容忍內）→ 不得一般 PASS', (t) => {
  const parts = loadParts()
  setBfiLeg(parts, 'dealer_proprietary', 'sell', 13_000_000_000)
  delete parts.witness.vwap_legs['dealer_proprietary.sell']
  const result = runChecker(t, buildPack(t, parts))
  assert.equal(result.status, 2, result.output)
  assert.match(result.output, /witness 十欄／凍結原件未驗齊/)
  assert.match(result.output, /flow_cross witness 缺 dealer_proprietary\.sell/)
  assert.equal(result.audit.status, 'DATA_CONFLICT')
  assert.deepEqual(result.audit.flow_estimate_warnings, [])
})

test('T86 股數缺值但 witness 全在容忍內 → 不得一般 PASS', (t) => {
  const parts = loadParts()
  setBfiLeg(parts, 'dealer_proprietary', 'sell', 14_096_973_319)
  const column = parts.t86.fields.indexOf('外資自營商買進股數')
  parts.t86.data.find((item) => item[column] === '0')[column] = ''
  const result = runChecker(t, buildPack(t, parts))
  assert.equal(result.status, 2, result.output)
  assert.match(result.output, /foreign_dealer\.buy 有 1 格 T86 股數缺值或不是非負整數，不能當 0/)
  assert.equal(result.audit.status, 'DATA_CONFLICT')
})

test('驗不齊屬可裁決衝突：既有合法人工裁決仍可放行（PASS_ADJUDICATED、無警示）', (t) => {
  const parts = loadParts()
  setBfiLeg(parts, 'dealer_proprietary', 'sell', 14_096_973_319)
  const column = parts.t86.fields.indexOf('外資自營商買進股數')
  parts.t86.data.find((item) => item[column] === '0')[column] = ''
  const pack = buildPack(t, parts)
  pack.validation.overall = 'ADJUDICATED'
  pack.validation.adjudication = {
    by: 'jp104-synthetic-owner', at: '2026-11-27 18:30:00',
    reason: '合成測試：T86 空白格經人工確認', scope: ['2026-11-23 twse flow_cross'],
  }
  const result = runChecker(t, pack)
  assert.equal(result.status, 0, result.output)
  assert.equal(result.audit.status, 'PASS_ADJUDICATED')
  assert.deepEqual(result.audit.flow_estimate_warnings, [])
})

test('stdout 不把區間相容說成原因已證實；差額與容忍和入庫原件重算一致', (t) => {
  const result = runChecker(t, buildPack(t, loadParts()))
  assert.equal(result.status, 0, result.output)
  assert.doesNotMatch(result.output, /已確認為/)
  assert.match(result.output, /算術相容；差異原因未經證實/)
  const [warning] = result.audit.flow_estimate_warnings
  assert.equal(warning.diff_ntd, 148_126_576)
  assert.equal(warning.tolerance_ntd, Math.round(140_969_733.19))
})

// ---- 第 4 輪（三審 major 3）：門檻精度兩端一致，核取整邊界 ----
// BFI = 估算 + 142,393,670 → 門檻 = 1% × BFI = 142,393,669.89；差額 142,393,670 只超出 0.11 元。
// 四捨五入會把門檻記成 142,393,670（= 差額），下游 `>` 判不超限；floor 記 142,393,669 才與 checker 等價。
const EDGE_EST = 14_096_973_319
const EDGE_OVER_BFI = EDGE_EST + 142_393_670
const EDGE_UNDER_BFI = EDGE_EST + 142_393_669

test('門檻邊界（超出 0.11 元）：checker 降級，audit tolerance_ntd 取 floor，整數比較與 checker 同結論', async (t) => {
  const { exceedsFlowTolerance, flowToleranceWholeNtd } = await import('./lib/twse-flow-estimate-basis.mjs')
  const parts = loadParts()
  setBfiLeg(parts, 'dealer_proprietary', 'sell', EDGE_OVER_BFI)
  const result = runChecker(t, buildPack(t, parts))
  assert.equal(result.status, 0, result.output)
  const [warning] = result.audit.flow_estimate_warnings
  assert.equal(warning.diff_ntd, -142_393_670)
  assert.ok(Math.abs(warning.tolerance_exact_ntd - 142_393_669.89) < 1e-6)
  assert.equal(warning.tolerance_ntd, 142_393_669)
  assert.notEqual(warning.tolerance_ntd, Math.round(warning.tolerance_exact_ntd))
  assert.equal(exceedsFlowTolerance(warning.diff_ntd, warning.tolerance_exact_ntd), true)
  assert.equal(exceedsFlowTolerance(warning.diff_ntd, warning.tolerance_ntd), true)
  // 等價性：整數差額對任意門檻，floor 後的判定與原始門檻相同。
  for (const tolerance of [100, 100.01, 100.5, 100.99, 142_393_669.89]) {
    for (const diff of [99, 100, 101, -101, 142_393_669, 142_393_670]) {
      assert.equal(exceedsFlowTolerance(diff, flowToleranceWholeNtd(tolerance)), exceedsFlowTolerance(diff, tolerance), `${diff} vs ${tolerance}`)
    }
  }
})

test('門檻邊界（差 0.12 元未達）：一般 PASS，沒有警示', (t) => {
  const parts = loadParts()
  setBfiLeg(parts, 'dealer_proprietary', 'sell', EDGE_UNDER_BFI)
  const result = runChecker(t, buildPack(t, parts))
  assert.equal(result.status, 0, result.output)
  assert.deepEqual(result.audit.flow_estimate_warnings, [])
  assert.equal(result.audit.twse_flow_dual_source_consistent, true)
})
