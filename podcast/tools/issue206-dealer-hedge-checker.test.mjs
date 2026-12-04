// P3 issue #206：TWSE 自營商避險買／賣腿 BFI82U vs T86×VWAP 超限 → 每腿警示、金額採 BFI、不擋 brief。
// 資料界線見 testlib/issue206-dealer-hedge-fixture.mjs：T86／MI_INDEX／FMTQIK 是 11/23 官方原件，
// BFI82U 避險兩腿金額是測試改值（12/1 日誌量級），不是 12/1–12/4 正式原件。
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import test from 'node:test'

import { buildPack, loadParts, RAW_DIR, setBfiLeg, writeRaw } from './testlib/jp104-twse-flow-fixture.mjs'
import { HEDGE_EST, HEDGE_FLOOR, hedgeParts, LOG_SHAPED_BFI } from './testlib/issue206-dealer-hedge-fixture.mjs'
import { classifyTwseDealerHedgeRow, isAllowedTwseFlowWarning } from './lib/twse-flow-estimate-basis.mjs'

const CHECKER = path.join(import.meta.dirname, 'check-market-pack.mjs')
const HEDGE = 'TWSE_DEALER_HEDGE_FLOW_DIVERGENCE'

function runChecker(t, pack, args = []) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'i206-pack-'))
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

const quoteTable = (parts) => parts.mi.tables.find((item) => item.fields?.includes('證券代號') && item.fields.includes('成交股數'))
const quoteRow = (parts, code) => quoteTable(parts).data.find((row) => String(row[0]).trim() === code)
const col = (parts, name) => quoteTable(parts).fields.indexOf(name)
// 硬錯：exit 1、FAIL、不出任何警示（不可裁決）。
const failed = (result, pattern) => {
  assert.equal(result.status, 1, result.output)
  assert.equal(result.audit.status, 'FAIL', result.output)
  assert.equal(result.audit.passed, false)
  assert.deepEqual(result.audit.flow_estimate_warnings, [])
  assert.doesNotMatch(result.output, /TWSE_DEALER_HEDGE_FLOW_DIVERGENCE 2026|TWSE_FLOW_ESTIMATE_BASIS_DIVERGENCE 2026/)
  if (pattern) assert.match(result.output, pattern)
}
const tpexAdjudicated = (pack, scope = ['2026-11-23 tpex investment_trust']) => {
  pack.validation.overall = 'ADJUDICATED'
  pack.validation.adjudication = { by: 'issue206-synthetic-owner', at: '2026-12-04 18:30:00', reason: '合成測試：TPEx 投信全 0 經人工確認', scope }
  return pack
}

const blocked = (result, status = 'DATA_CONFLICT') => {
  assert.notEqual(result.status, 0, result.output)
  assert.equal(result.audit.status, status, result.output)
  assert.equal(result.audit.passed, false)
  assert.deepEqual(result.audit.flow_estimate_warnings, [])
}

test('兩腿同超（12/1 形狀）：每腿一筆警示、金額採 BFI、exit 0；不偽稱區間相容或原因已查明', (t) => {
  const result = runChecker(t, buildPack(t, hedgeParts()))
  assert.equal(result.status, 0, result.output)
  const { audit } = result
  assert.equal(audit.status, 'PASS_WITH_TWSE_FLOW_ESTIMATE_WARNING')
  assert.equal(audit.passed, true)
  assert.equal(audit.twse_flow_dual_source_consistent, false)
  assert.deepEqual(audit.soft_conflicts, [])
  assert.deepEqual(audit.flow_estimate_warnings.map((w) => [w.code, w.date, w.market, w.actor_leg, w.bfi_ntd, w.t86_vwap_ntd, w.diff_ntd, w.tolerance_ntd, w.adopted_source, w.adopted_ntd]), [
    [HEDGE, '2026-11-23', 'twse', 'dealer_hedge.buy', LOG_SHAPED_BFI.buy, HEDGE_EST.buy, HEDGE_EST.buy - LOG_SHAPED_BFI.buy, HEDGE_FLOOR.buy, 'TWSE BFI82U', LOG_SHAPED_BFI.buy],
    [HEDGE, '2026-11-23', 'twse', 'dealer_hedge.sell', LOG_SHAPED_BFI.sell, HEDGE_EST.sell, HEDGE_EST.sell - LOG_SHAPED_BFI.sell, HEDGE_FLOOR.sell, 'TWSE BFI82U', LOG_SHAPED_BFI.sell],
  ])
  for (const warning of audit.flow_estimate_warnings) {
    assert.match(warning.sources.flow_primary.raw_sha256, /^[a-f0-9]{64}$/)
    assert.equal(warning.sources.flow_primary.endpoint, 'TWSE BFI82U')
    assert.match(warning.sources.flow_cross.input_raw_sha256.quotes, /^[a-f0-9]{64}$/)
    assert.match(warning.sources.flow_cross.input_raw_sha256.institutional_detail, /^[a-f0-9]{64}$/)
    assert.deepEqual(warning.evidence.full_row_recompute.exceeded_actor_legs, ['dealer_hedge.buy', 'dealer_hedge.sell'])
    assert.equal(warning.evidence.full_row_recompute.witness_max_abs_diff_ntd, 0)
    assert.equal(warning.evidence.cause_verified, false)
    assert.equal(warning.evidence.price_bracket.used_as_condition, false)
    // 不得替雙腿超限捏造 BFI within bounds：12/1 形狀的 BFI 低於區間下界。
    assert.equal(warning.evidence.price_bracket.bfi_within, false)
    assert.ok(warning.bfi_ntd < warning.evidence.price_bracket.lower_ntd)
    assert.match(warning.reason, /差額原因未查明/)
    assert.match(warning.reason, /不作為相容證明/)
    assert.match(warning.reason, /不構成同意錄音或發布/)
    assert.doesNotMatch(warning.reason, /算術相容|已確認|已查明|(?<!不是)雙源一致/)
  }
  // 11/23 原件裡 00707R 只有零股成交（官方高低價為「--」）：買腿照實記 100 股缺區間，不當非法價格。
  assert.equal(audit.flow_estimate_warnings[0].evidence.bracket_missing_shares, 100)
  assert.match(result.output, /TWSE 自營商避險腿金額警示 2 項/)
  assert.match(result.output, /TWSE_DEALER_HEDGE_FLOW_DIVERGENCE 2026-11-23 twse dealer_hedge\.buy：BFI 43\.28 億 vs T86 VWAP 464\.25 億/)
  assert.doesNotMatch(result.output, /DATA_CONFLICT|TWSE 法人金額估算口徑警示/)
  // pack 法人金額是 BFI 原值，沒有換成 T86。
  assert.match(result.output, /採用 BFI 4328000000/)
})

test('recording profile（postclose 用）同樣放行並帶兩筆警示', (t) => {
  const result = runChecker(t, buildPack(t, hedgeParts(), { mode: 'recording' }), ['--profile', 'recording'])
  assert.equal(result.status, 0, result.output)
  assert.equal(result.audit.profile, 'recording')
  assert.equal(result.audit.flow_estimate_warnings.length, 2)
})

test('單腿超限（只有賣腿）：一筆避險警示', (t) => {
  const result = runChecker(t, buildPack(t, hedgeParts({ buy: null })))
  assert.equal(result.status, 0, result.output)
  assert.deepEqual(result.audit.flow_estimate_warnings.map((w) => [w.code, w.actor_leg]), [[HEDGE, 'dealer_hedge.sell']])
  assert.deepEqual(result.audit.flow_estimate_warnings[0].evidence.full_row_recompute.exceeded_actor_legs, ['dealer_hedge.sell'])
})

test('單腿超限（只有買腿）：一筆避險警示；區間不完整時只在 BFI 低於已知下界才判「不在」', (t) => {
  const result = runChecker(t, buildPack(t, hedgeParts({ sell: null })))
  assert.equal(result.status, 0, result.output)
  const [warning] = result.audit.flow_estimate_warnings
  assert.deepEqual([warning.code, warning.actor_leg], [HEDGE, 'dealer_hedge.buy'])
  assert.equal(warning.evidence.bracket_missing_shares, 100)
  assert.equal(warning.evidence.price_bracket.bfi_within, false)
  // BFI 高於已知上界、且區間缺 100 股：不能判定，記 null，不寫成相容。
  const high = runChecker(t, buildPack(t, hedgeParts({ buy: HEDGE_EST.buy + HEDGE_FLOOR.buy + 1, sell: null })))
  assert.equal(high.status, 0, high.output)
  assert.equal(high.audit.flow_estimate_warnings[0].evidence.price_bracket.bfi_within, null)
  assert.match(high.audit.flow_estimate_warnings[0].reason, /區間不完整，無法判定/)
})

test('等於門檻：不超限、不出警示；超出 1 元才出警示', (t) => {
  const equal = runChecker(t, buildPack(t, hedgeParts({ buy: HEDGE_EST.buy - HEDGE_FLOOR.buy, sell: null })))
  assert.equal(equal.status, 0, equal.output)
  assert.deepEqual(equal.audit.flow_estimate_warnings, [])
  assert.equal(equal.audit.twse_flow_dual_source_consistent, true)
  const over = runChecker(t, buildPack(t, hedgeParts({ buy: HEDGE_EST.buy - HEDGE_FLOOR.buy - 1, sell: null })))
  assert.equal(over.status, 0, over.output)
  assert.deepEqual(over.audit.flow_estimate_warnings.map((w) => [w.actor_leg, w.diff_ntd, w.tolerance_ntd]), [['dealer_hedge.buy', HEDGE_FLOOR.buy + 1, HEDGE_FLOOR.buy]])
})

test('不足門檻：兩腿都在容忍內 → 一般 PASS，沒有警示', (t) => {
  const result = runChecker(t, buildPack(t, hedgeParts({ buy: HEDGE_EST.buy - HEDGE_FLOOR.buy + 1, sell: HEDGE_EST.sell + HEDGE_FLOOR.sell - 1 })))
  assert.equal(result.status, 0, result.output)
  assert.deepEqual(result.audit.flow_estimate_warnings, [])
  assert.equal(result.audit.status, 'PASS_LIMITED_CROSSCHECK')
})

test('混入其他腿：避險兩腿＋投信買超限 → 整列擋，不放行避險腿', (t) => {
  const parts = hedgeParts()
  setBfiLeg(parts, 'investment_trust', 'buy', 26_000_000_000)
  const result = runChecker(t, buildPack(t, parts))
  blocked(result)
  assert.match(result.output, /3 個 actor×leg 同日超限/)
  assert.match(result.output, /不符合自營商避險腿警示條件（#206）.*混有自營商避險以外的 actor×leg（investment_trust\.buy）/)
  assert.match(result.output, /dealer_hedge\.buy：BFI 43\.28 億/)
})

test('混入 JP-104 可單獨降級的腿：避險兩腿＋11/23 dealer_proprietary.sell → 整列擋（JP-104 只認單欄）', (t) => {
  const result = runChecker(t, buildPack(t, hedgeParts({ keepJp104: true })))
  blocked(result)
  assert.match(result.output, /dealer_proprietary\.sell：BFI 139\.49 億 vs T86 VWAP 140\.97 億/)
  assert.match(result.output, /混有自營商避險以外的 actor×leg（dealer_proprietary\.sell）/)
})

test('JP-104 既有單欄例外不變：11/23 原樣仍是 TWSE_FLOW_ESTIMATE_BASIS_DIVERGENCE', (t) => {
  const result = runChecker(t, buildPack(t, loadParts()))
  assert.equal(result.status, 0, result.output)
  assert.deepEqual(result.audit.flow_estimate_warnings.map((w) => [w.code, w.actor_leg]), [['TWSE_FLOW_ESTIMATE_BASIS_DIVERGENCE', 'dealer_proprietary.sell']])
})

test('其他 actor 單欄超限且區間外：仍擋，不套避險規則', (t) => {
  const parts = hedgeParts({ buy: null, sell: null })
  // 260 億會落在投信買的價格區間內（JP-104 可降級）；改 200 億讓它在區間外。
  setBfiLeg(parts, 'investment_trust', 'buy', 20_000_000_000)
  const result = runChecker(t, buildPack(t, parts))
  blocked(result)
  assert.match(result.output, /不在 T86 股數×當日最低～最高價區間/)
  assert.doesNotMatch(result.output, /#206/)
})

test('官方欄位錯：BFI82U 欄名不符 → 原件未驗齊，擋', (t) => {
  const parts = hedgeParts()
  parts.bfi.fields[1] = '買進股數'
  const result = runChecker(t, buildPack(t, parts))
  // 既有 parser 在欄名不符時直接中止（不寫 audit）；重點是不放行、不出警示。
  assert.notEqual(result.status, 0, result.output)
  assert.doesNotMatch(result.output, /PASS|TWSE_DEALER_HEDGE_FLOW_DIVERGENCE/)
  assert.ok(result.audit === null || (result.audit.passed === false && result.audit.flow_estimate_warnings.length === 0))
})

test('官方日期錯：T86 原件日期不是該列日期 → 擋', (t) => {
  const parts = hedgeParts()
  parts.t86.date = '20261124'
  failed(runChecker(t, buildPack(t, parts)), /T86 payload date 2026-11-24 ≠ 2026-11-23/)
})

test('官方日期錯：BFI82U 原件日期不是該列日期 → 契約錯，擋', (t) => {
  const parts = hedgeParts()
  parts.bfi.date = '20261124'
  const result = runChecker(t, buildPack(t, parts))
  assert.equal(result.status, 1, result.output)
  assert.equal(result.audit.status, 'FAIL')
  assert.deepEqual(result.audit.flow_estimate_warnings, [])
})

test('官方算術錯：BFI82U 避險 buy−sell≠net → 擋', (t) => {
  const parts = hedgeParts()
  const row = parts.bfi.data.find((item) => item[0] === '自營商(避險)')
  row[3] = '1'
  const result = runChecker(t, buildPack(t, parts))
  assert.notEqual(result.status, 0, result.output)
  assert.deepEqual(result.audit.flow_estimate_warnings, [])
})

test('缺行情：T86 有避險股數的代號在 MI_INDEX 找不到 → 涵蓋不完整，擋', (t) => {
  const parts = hedgeParts()
  const column = parts.t86.fields.indexOf('自營商買進股數(避險)')
  const code = String(parts.t86.data.find((row) => Number(String(row[column]).replaceAll(',', '')) > 0)[0]).trim()
  const table = parts.mi.tables.find((item) => item.fields?.includes('證券代號') && item.fields.includes('成交股數'))
  table.data = table.data.filter((row) => String(row[0]).trim() !== code)
  const result = runChecker(t, buildPack(t, parts))
  blocked(result)
  assert.match(result.output, /找不到逐檔行情，涵蓋不完整/)
})

test('缺行情原件：flow_cross 的凍結 MI_INDEX raw 不見 → 契約錯，擋', (t) => {
  const pack = buildPack(t, hedgeParts())
  const cross = pack.source_evidence.find((item) => item.market === 'twse' && item.role === 'flow_cross')
  const witness = JSON.parse(fs.readFileSync(path.join(RAW_DIR, `${cross.raw_sha256}.json`), 'utf8'))
  witness.input_raw_sha256.quotes = 'f'.repeat(64)
  cross.raw_sha256 = writeRaw(t, witness)
  cross.selector.input_raw_sha256.quotes = 'f'.repeat(64)
  const result = runChecker(t, pack)
  assert.notEqual(result.status, 0, result.output)
  assert.equal(result.audit.passed, false)
  assert.deepEqual(result.audit.flow_estimate_warnings, [])
})

test('重算不成立：witness 與原件重算不同口徑 → 擋', (t) => {
  const parts = hedgeParts()
  parts.witness.vwap_legs['dealer_hedge.sell'] = 3_000_000_000
  const result = runChecker(t, buildPack(t, parts))
  blocked(result)
  assert.match(result.output, /重算 dealer_hedge\.sell=62041775992，與 flow_cross witness 3000000000 不同口徑/)
})

test('收據 SHA 漂移：BFI82U evidence 指向不存在的 raw → 契約錯，擋', (t) => {
  const pack = buildPack(t, hedgeParts())
  pack.source_evidence.find((item) => item.market === 'twse' && item.role === 'flow_primary').raw_sha256 = 'e'.repeat(64)
  const result = runChecker(t, pack)
  assert.equal(result.status, 1, result.output)
  assert.equal(result.audit.status, 'FAIL')
})

test('非法數量：T86 避險股數為負 → 不能當 0，擋', (t) => {
  const parts = hedgeParts()
  const column = parts.t86.fields.indexOf('自營商賣出股數(避險)')
  parts.t86.data.find((row) => Number(String(row[column]).replaceAll(',', '')) > 0)[column] = '-1,000'
  const result = runChecker(t, buildPack(t, parts))
  blocked(result)
  assert.match(result.output, /dealer_hedge\.sell 有 1 格 T86 股數缺值或不是非負整數/)
})

test('非法價格：避險股數對應的行情最高價低於最低價 → 硬錯 FAIL，不出警示', (t) => {
  const parts = hedgeParts()
  const column = parts.t86.fields.indexOf('自營商買進股數(避險)')
  const code = String(parts.t86.data.find((row) => Number(String(row[column]).replaceAll(',', '')) > 0)[0]).trim()
  const table = quoteTable(parts)
  const quote = table.data.find((row) => String(row[0]).trim() === code)
  const [hi, lo] = [table.fields.indexOf('最高價'), table.fields.indexOf('最低價')]
  ;[quote[hi], quote[lo]] = [quote[lo], quote[hi]]
  if (quote[hi] === quote[lo]) quote[hi] = '0.01'
  failed(runChecker(t, buildPack(t, parts)), /最高價「[^」]*」／最低價「[^」]*」非法/)
})

test('硬指數錯：指數雙源不符 → DATA_CONFLICT_HARD，避險警示也不放行', (t) => {
  const parts = hedgeParts()
  parts.twseRow.index_close += 1
  const result = runChecker(t, buildPack(t, parts))
  assert.equal(result.status, 2, result.output)
  assert.equal(result.audit.status, 'DATA_CONFLICT_HARD')
  assert.equal(result.audit.passed, false)
})

test('TPEx 不改：TPEx 列超限照舊阻擋', (t) => {
  const pack = buildPack(t, hedgeParts(), { tpexWitnessMethod: 'fixture_vwap', tpexVwapLegs: { 'dealer_hedge.buy': 20_000_000_000 } })
  const result = runChecker(t, pack)
  assert.equal(result.status, 2, result.output)
  assert.match(result.output, /2026-11-23 tpex dealer_hedge\.buy/)
  assert.equal(result.audit.status, 'DATA_CONFLICT')
})

test('非正式方法（legacy witness）：避險兩腿超限照舊擋，不套 #206', (t) => {
  const result = runChecker(t, buildPack(t, hedgeParts(), { witnessMode: 'legacy' }))
  blocked(result)
})

test('合法人工裁決並存：TPEx 已裁決＋TWSE 避險兩腿 → PASS_ADJUDICATED，警示照留', (t) => {
  const pack = buildPack(t, hedgeParts(), { tpexZeroActor: 'investment_trust' })
  pack.validation.overall = 'ADJUDICATED'
  pack.validation.adjudication = {
    by: 'issue206-synthetic-owner', at: '2026-12-04 18:30:00',
    reason: '合成測試：TPEx 投信全 0 經人工確認', scope: ['2026-11-23 tpex investment_trust'],
  }
  const result = runChecker(t, pack)
  assert.equal(result.status, 0, result.output)
  assert.equal(result.audit.status, 'PASS_ADJUDICATED')
  assert.equal(result.audit.flow_estimate_warnings.length, 2)
})

test('classifier 單元：row 未驗齊、空超限、未知代碼組合都不放行', () => {
  assert.equal(classifyTwseDealerHedgeRow({ ok: false }).eligible, false)
  assert.equal(classifyTwseDealerHedgeRow({ ok: true, exceeded: [], legs: {} }).eligible, false)
  assert.equal(isAllowedTwseFlowWarning(HEDGE, 'dealer_hedge.buy'), true)
  assert.equal(isAllowedTwseFlowWarning(HEDGE, 'dealer_proprietary.sell'), false)
  assert.equal(isAllowedTwseFlowWarning('TWSE_FLOW_ESTIMATE_BASIS_DIVERGENCE', 'dealer_proprietary.sell'), true)
  assert.equal(isAllowedTwseFlowWarning('ADJUDICATED', 'dealer_hedge.buy'), false)
})

// ---- R1（review-r1.md）反例：每項在舊 head 0604e25a 放行（exit 0、兩筆警示），新版必須擋。----

test('R1 M1：00707R 最高價 0、最低價 -- → 非法價格硬錯（舊版當缺區間放行）', (t) => {
  const parts = hedgeParts()
  const quote = quoteRow(parts, '00707R')
  quote[col(parts, '最高價')] = '0'
  quote[col(parts, '最低價')] = '--'
  failed(runChecker(t, buildPack(t, parts)), /00707R 最高價「0」／最低價「--」非法/)
})

test('R1 M1：00707R 最高價 --、最低價 -1 → 非法價格硬錯', (t) => {
  const parts = hedgeParts()
  const quote = quoteRow(parts, '00707R')
  quote[col(parts, '最高價')] = '--'
  quote[col(parts, '最低價')] = '-1'
  failed(runChecker(t, buildPack(t, parts)), /00707R 最高價「--」／最低價「-1」非法/)
})

test('R1 M1：一端「--」另一端正數、或空字串 → 不是官方缺值，硬錯', (t) => {
  for (const [hi, lo] of [['30.5', '--'], ['', '']]) {
    const parts = hedgeParts()
    const quote = quoteRow(parts, '00707R')
    quote[col(parts, '最高價')] = hi
    quote[col(parts, '最低價')] = lo
    failed(runChecker(t, buildPack(t, parts)), /00707R 最高價.*非法/)
  }
})

test('R1 M1：行情列截短（缺高低價欄）→ 缺欄硬錯，不當官方缺值', (t) => {
  const parts = hedgeParts()
  const quote = quoteRow(parts, '00707R')
  quote.length = col(parts, '最高價')
  failed(runChecker(t, buildPack(t, parts)), /MI_INDEX 00707R 列有 \d+ 欄，表頭 16 欄/)
})

test('R1 M1：同代號重複，後一筆乾淨行情蓋掉前一筆非法價 → 重複代號硬錯', (t) => {
  const parts = hedgeParts()
  const quote = quoteRow(parts, '00707R')
  const clean = [...quote]
  quote[col(parts, '最高價')] = '0'
  quote[col(parts, '最低價')] = '5'
  clean[col(parts, '最高價')] = '32.5'
  clean[col(parts, '最低價')] = '31.9'
  quoteTable(parts).data.push(clean)
  failed(runChecker(t, buildPack(t, parts)), /MI_INDEX 代號 00707R 重複出現/)
})

test('R1 M1：成交股數與金額同比例改成小數（VWAP 不變）→ 量值硬錯', (t) => {
  const parts = hedgeParts()
  const column = parts.t86.fields.indexOf('自營商買進股數(避險)')
  const code = String(parts.t86.data.find((row) => Number(String(row[column]).replaceAll(',', '')) > 0)[0]).trim()
  const quote = quoteRow(parts, code)
  const shares = Number(String(quote[col(parts, '成交股數')]).replaceAll(',', ''))
  const value = Number(String(quote[col(parts, '成交金額')]).replaceAll(',', ''))
  quote[col(parts, '成交股數')] = String(shares / 4)
  quote[col(parts, '成交金額')] = String(value / 4)
  if (Number.isInteger(shares / 4) && Number.isInteger(value / 4)) {
    quote[col(parts, '成交股數')] = `${shares}.5`
    quote[col(parts, '成交金額')] = `${value}.5`
  }
  failed(runChecker(t, buildPack(t, parts)), /成交股數「[^」]*」／成交金額「[^」]*」不是非負整數/)
})

test('R1 M1：JP-104 單欄可降級的列，另一檔行情非法 → 硬錯先於 JP-104 分支，不出 JP-104 警示', (t) => {
  const parts = loadParts()
  const quote = quoteRow(parts, '00707R')
  quote[col(parts, '最高價')] = '0'
  quote[col(parts, '最低價')] = '--'
  failed(runChecker(t, buildPack(t, parts)), /00707R 最高價「0」／最低價「--」非法/)
})

test('R1 M1 正件：兩端都是官方「--」（只有零股成交）仍是缺區間，不擋', (t) => {
  const result = runChecker(t, buildPack(t, hedgeParts()))
  assert.equal(result.status, 0, result.output)
  assert.equal(result.audit.flow_estimate_warnings[0].evidence.bracket_missing_shares, 100)
  // R1 minor 1：缺區間時不印完整上界、audit 不給 upper_ntd。
  assert.match(result.output, /價格區間不完整（100 股官方未列高低價）：已知下界 447\.61 億，上界未知（BFI 低於已知下界）/)
  assert.doesNotMatch(result.output, /\[447\.61, 479\.87\]/)
  const bracket = result.audit.flow_estimate_warnings[0].evidence.price_bracket
  assert.deepEqual([bracket.upper_ntd, bracket.complete, bracket.known_part_upper_ntd > 0], [null, false, true])
  assert.equal(result.audit.flow_estimate_warnings[1].evidence.price_bracket.complete, true)
})

const rewriteWitness = (t, pack, mutate) => {
  const cross = pack.source_evidence.find((item) => item.market === 'twse' && item.role === 'flow_cross')
  const witness = JSON.parse(fs.readFileSync(path.join(RAW_DIR, `${cross.raw_sha256}.json`), 'utf8'))
  mutate(witness, cross)
  cross.raw_sha256 = writeRaw(t, witness)
  return pack
}

test('R1 M3：flow_cross endpoint 被改 → 來源綁定硬錯', (t) => {
  const pack = buildPack(t, hedgeParts())
  pack.source_evidence.find((item) => item.market === 'twse' && item.role === 'flow_cross').endpoint = 'derived: something else'
  failed(runChecker(t, pack), /flow_cross endpoint 是「derived: something else」/)
})

test('R1 M3：只改 pack selector 的行情 SHA → 收據與 witness 不同，硬錯', (t) => {
  const pack = buildPack(t, hedgeParts())
  pack.source_evidence.find((item) => item.market === 'twse' && item.role === 'flow_cross').selector.input_raw_sha256.quotes = 'c'.repeat(64)
  failed(runChecker(t, pack), /selector 的 method／input_raw_sha256 與 witness 不同/)
})

test('R1 M3：witness 移除 date 與 market → 硬錯', (t) => {
  const pack = rewriteWitness(t, buildPack(t, hedgeParts()), (witness) => { delete witness.date; delete witness.market })
  failed(runChecker(t, pack), /flow_cross witness date 是「undefined」[\s\S]*witness market 是「undefined」/)
})

test('R1 M3：index_primary 指向同日另一份含非法價的 MI_INDEX、witness 留乾淨行情 → 綁不回同列 MI_INDEX，硬錯', (t) => {
  const parts = hedgeParts()
  const pack = buildPack(t, parts)
  const dirty = structuredClone(parts.mi)
  const table = dirty.tables.find((item) => item.fields?.includes('證券代號') && item.fields.includes('成交股數'))
  const quote = table.data.find((row) => String(row[0]).trim() === '00707R')
  quote[table.fields.indexOf('最高價')] = '0'
  pack.source_evidence.find((item) => item.market === 'twse' && item.role === 'index_primary').raw_sha256 = writeRaw(t, dirty)
  failed(runChecker(t, pack), /flow_cross 行情輸入 .* 不是同列 index_primary 的 MI_INDEX/)
})

test('R1 M2：TPEx 裁決（scope 只點 TPEx）＋TWSE T86 日期錯 → 錯交易日硬錯 FAIL（舊版 PASS_ADJUDICATED）', (t) => {
  const parts = hedgeParts()
  parts.t86.date = '20261124'
  failed(runChecker(t, tpexAdjudicated(buildPack(t, parts, { tpexZeroActor: 'investment_trust' }))), /T86 payload date 2026-11-24 ≠ 2026-11-23/)
})

test('R1 M2：TPEx 裁決＋TWSE 非法行情 → 硬錯 FAIL，裁決不可涵蓋', (t) => {
  const parts = hedgeParts()
  const quote = quoteRow(parts, '00707R')
  quote[col(parts, '最高價')] = '0'
  failed(runChecker(t, tpexAdjudicated(buildPack(t, parts, { tpexZeroActor: 'investment_trust' }))), /非法/)
})

test('R1 M2：TPEx 裁決＋避險兩腿＋投信買也超限 → 三項 TWSE 衝突未點名，擋', (t) => {
  const parts = hedgeParts()
  setBfiLeg(parts, 'investment_trust', 'buy', 26_000_000_000)
  const result = runChecker(t, tpexAdjudicated(buildPack(t, parts, { tpexZeroActor: 'investment_trust' })))
  assert.equal(result.status, 2, result.output)
  assert.equal(result.audit.status, 'DATA_CONFLICT')
  assert.deepEqual(result.audit.unadjudicated_conflicts.map((item) => item.accepted_scopes[0]).sort(), [
    '2026-11-23 twse dealer_hedge.buy', '2026-11-23 twse dealer_hedge.sell', '2026-11-23 twse investment_trust.buy',
  ])
})

test('R1 M2 正件：scope 逐項點名 TWSE 三腿與 TPEx → PASS_ADJUDICATED（不出避險警示，混腿不是 #206 警示）', (t) => {
  const parts = hedgeParts()
  setBfiLeg(parts, 'investment_trust', 'buy', 26_000_000_000)
  const result = runChecker(t, tpexAdjudicated(buildPack(t, parts, { tpexZeroActor: 'investment_trust' }), [
    '2026-11-23 tpex investment_trust', '2026-11-23 twse dealer_hedge.buy', '2026-11-23 twse dealer_hedge.sell', '2026-11-23 twse investment_trust.buy',
  ]))
  assert.equal(result.status, 0, result.output)
  assert.equal(result.audit.status, 'PASS_ADJUDICATED')
  assert.deepEqual(result.audit.flow_estimate_warnings, [])
  assert.deepEqual(result.audit.unadjudicated_conflicts, [])
})

test('R1 M2：scope 少點一腿 → 仍擋', (t) => {
  const parts = hedgeParts()
  setBfiLeg(parts, 'investment_trust', 'buy', 26_000_000_000)
  const result = runChecker(t, tpexAdjudicated(buildPack(t, parts, { tpexZeroActor: 'investment_trust' }), [
    '2026-11-23 tpex investment_trust', '2026-11-23 twse dealer_hedge.buy', '2026-11-23 twse dealer_hedge.sell',
  ]))
  assert.equal(result.status, 2, result.output)
  assert.deepEqual(result.audit.unadjudicated_conflicts.map((item) => item.accepted_scopes[0]), ['2026-11-23 twse investment_trust.buy'])
})

// ---- R2（review-r2.md）反例：每項在 R2 head 73f7d74a 放行，新版必須擋。----

test('R2 M1：MI_INDEX 表頭插入重複的最高價／最低價欄（第一組 --/--、原欄 0/--）→ 欄位不唯一硬錯', (t) => {
  const parts = hedgeParts()
  const table = quoteTable(parts)
  const [hi, lo] = [table.fields.indexOf('最高價'), table.fields.indexOf('最低價')]
  table.fields.splice(0, 0, '最高價', '最低價')
  for (const row of table.data) {
    const code = String(row[0]).trim()
    const extra = code === '00707R' ? ['--', '--'] : [row[hi], row[lo]]
    if (code === '00707R') row[hi] = '0'
    row.splice(0, 0, ...extra)
  }
  // 代號欄被擠到第 3 欄：checker 須先因表頭重複擋下，而不是取第一組高低價。
  failed(runChecker(t, buildPack(t, parts)), /MI_INDEX 行情表頭欄位不唯一或缺：最低價、最高價/)
})

test('R2 M1：最高價寫成 309 位的 9（Number 變 Infinity）、最低價 1 → 非有限正數，硬錯', (t) => {
  const parts = hedgeParts()
  const quote = quoteRow(parts, '00707R')
  quote[col(parts, '最高價')] = '9'.repeat(309)
  quote[col(parts, '最低價')] = '1'
  failed(runChecker(t, buildPack(t, parts)), /00707R 最高價「9+」／最低價「1」非法/)
})

test('R2 M2：TPEx 裁決＋整列 twse flow_cross scope、未逐腿點名 → 避險兩腿＋投信買超限仍擋', (t) => {
  const parts = hedgeParts()
  setBfiLeg(parts, 'investment_trust', 'buy', 26_000_000_000)
  const result = runChecker(t, tpexAdjudicated(buildPack(t, parts, { tpexZeroActor: 'investment_trust' }), [
    '2026-11-23 tpex investment_trust', '2026-11-23 twse flow_cross',
  ]))
  assert.equal(result.status, 2, result.output)
  assert.equal(result.audit.status, 'DATA_CONFLICT')
  assert.deepEqual(result.audit.unadjudicated_conflicts.map((item) => item.accepted_scopes).sort(), [
    ['2026-11-23 twse dealer_hedge.buy'], ['2026-11-23 twse dealer_hedge.sell'], ['2026-11-23 twse investment_trust.buy'],
  ])
})

test('R2 M2：T86 錯日＋scope 點名 twse flow_cross 與各腿 → 仍是不可裁決硬錯', (t) => {
  const parts = hedgeParts()
  parts.t86.date = '20261124'
  failed(runChecker(t, tpexAdjudicated(buildPack(t, parts, { tpexZeroActor: 'investment_trust' }), [
    '2026-11-23 tpex investment_trust', '2026-11-23 twse flow_cross', '2026-11-23 twse dealer_hedge.buy', '2026-11-23 twse dealer_hedge.sell',
  ])), /T86 payload date 2026-11-24 ≠ 2026-11-23/)
})

test('R2 M2：MI_INDEX 錯日、BFI82U 錯日 → 硬錯 FAIL', (t) => {
  for (const key of ['mi', 'bfi']) {
    const parts = hedgeParts()
    parts[key].date = '20261124'
    failed(runChecker(t, buildPack(t, parts)), /payload date|raw 日期 2026-11-24/)
  }
})

test('R2 M3：正式收據保留 selector／SHA，只從 witness 拿掉 method＋00707R 0/--＋TPEx 裁決 → 硬錯 FAIL（不走 legacy）', (t) => {
  const parts = hedgeParts()
  const quote = quoteRow(parts, '00707R')
  quote[col(parts, '最高價')] = '0'
  quote[col(parts, '最低價')] = '--'
  const pack = rewriteWitness(t, buildPack(t, parts, { tpexZeroActor: 'investment_trust' }), (witness) => { delete witness.method })
  failed(runChecker(t, tpexAdjudicated(pack)), /witness method 卻是「undefined」[\s\S]*不得改走 legacy 比較/)
})

test('R2 M3：只拿掉 witness method（行情合法、無裁決）→ 硬錯 FAIL', (t) => {
  const pack = rewriteWitness(t, buildPack(t, hedgeParts()), (witness) => { delete witness.method })
  failed(runChecker(t, pack), /不得改走 legacy 比較/)
})

test('R2 舊正常路：legacy witness（無 selector、無凍結輸入）照舊逐欄比，避險兩腿超限 DATA_CONFLICT', (t) => {
  const result = runChecker(t, buildPack(t, hedgeParts(), { witnessMode: 'legacy' }))
  assert.equal(result.status, 2, result.output)
  assert.equal(result.audit.status, 'DATA_CONFLICT')
  assert.doesNotMatch(result.output, /不得改走 legacy/)
})

test('R2 M3：拿掉 selector 也拿掉 witness method（仍有凍結輸入 SHA）→ 硬錯 FAIL', (t) => {
  const pack = rewriteWitness(t, buildPack(t, hedgeParts()), (witness, cross) => { delete witness.method; delete cross.selector })
  failed(runChecker(t, pack), /不得改走 legacy 比較/)
})

// ---- R3（review-r3.md）反例：在 R3 head 2d7055f9 放行，新版必須擋。----

test('R3 M1：最高價 308 位的 9（本身有限）× 股數溢位成 Infinity → 硬錯，不得 upper_ntd:null 又 complete:true', (t) => {
  const parts = hedgeParts()
  const column = parts.t86.fields.indexOf('自營商買進股數(避險)')
  const code = String(parts.t86.data.find((row) => Number(String(row[column]).replaceAll(',', '')) > 0)[0]).trim()
  const quote = quoteRow(parts, code)
  quote[col(parts, '最高價')] = '9'.repeat(308)
  quote[col(parts, '最低價')] = '1'
  failed(runChecker(t, buildPack(t, parts)), /重算不是有限數/)
})

test('R3 M1：MI_INDEX 另有第二張同型逐檔行情表（00707R 0/--）→ 行情表不唯一硬錯', (t) => {
  const parts = hedgeParts()
  const second = structuredClone(quoteTable(parts))
  const quote = second.data.find((row) => String(row[0]).trim() === '00707R')
  quote[second.fields.indexOf('最高價')] = '0'
  quote[second.fields.indexOf('最低價')] = '--'
  parts.mi.tables.push(second)
  failed(runChecker(t, buildPack(t, parts)), /MI_INDEX 有 2 張逐檔行情表/)
})

test('R3 M2：正式 endpoint＋凍結 SHA、拿掉 selector、method=null、00707R 0/--、T86 次日、TPEx 裁決 → 硬錯 FAIL（不走 legacy）', (t) => {
  const parts = hedgeParts()
  const quote = quoteRow(parts, '00707R')
  quote[col(parts, '最高價')] = '0'
  quote[col(parts, '最低價')] = '--'
  parts.t86.date = '20261124'
  const pack = rewriteWitness(t, buildPack(t, parts, { tpexZeroActor: 'investment_trust' }), (witness, cross) => { witness.method = null; delete cross.selector })
  failed(runChecker(t, tpexAdjudicated(pack)), /witness method 卻是「null」[\s\S]*selector/)
})

test('R3 M2：正式 endpoint、無 selector 無凍結 SHA、legacy method → 仍是正式標記，硬錯', (t) => {
  const pack = rewriteWitness(t, buildPack(t, hedgeParts()), (witness, cross) => {
    witness.method = 'legacy_normalized_fixture'
    delete witness.input_raw_sha256
    delete cross.selector
  })
  failed(runChecker(t, pack), /不得改走 legacy 比較/)
})

test('R3 M2：正式 method 但 witness 錯日（selector 一致）→ 硬錯', (t) => {
  const pack = rewriteWitness(t, buildPack(t, hedgeParts()), (witness) => { witness.date = '2026-11-24' })
  assert.notEqual(runChecker(t, pack).status, 0)
  failed(runChecker(t, pack))
})

test('R3 正件：合法單腿買、單腿賣、雙腿 → 1／1／2 筆避險警示並採 BFI', (t) => {
  for (const [opts, legs] of [[{ sell: null }, ['dealer_hedge.buy']], [{ buy: null }, ['dealer_hedge.sell']], [{}, ['dealer_hedge.buy', 'dealer_hedge.sell']]]) {
    const result = runChecker(t, buildPack(t, hedgeParts(opts)))
    assert.equal(result.status, 0, result.output)
    assert.deepEqual(result.audit.flow_estimate_warnings.map((w) => [w.code, w.actor_leg, w.adopted_ntd === w.bfi_ntd]), legs.map((leg) => [HEDGE, leg, true]))
    for (const w of result.audit.flow_estimate_warnings) {
      const b = w.evidence.price_bracket
      assert.ok(Number.isFinite(b.lower_ntd) && (b.complete ? Number.isFinite(b.upper_ntd) : b.upper_ntd === null))
    }
  }
})

test('R3 真正舊 legacy（非正式 endpoint、無 selector、無凍結輸入）照舊逐欄比 → DATA_CONFLICT', (t) => {
  const result = runChecker(t, buildPack(t, hedgeParts(), { witnessMode: 'legacy' }))
  assert.equal(result.status, 2, result.output)
  assert.equal(result.audit.status, 'DATA_CONFLICT')
  assert.doesNotMatch(result.output, /不得改走 legacy|原件硬錯/)
})
