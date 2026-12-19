// JP-37／#207（2026-12-18 裁示）：原件驗齊、純金額超限的 TWSE 列一律採 BFI82U，逐欄警示、不擋 postclose。
// 2026-12-16 是 EP82 postclose 真的停線的那一列。fixture 只有大盤彙總，來源原件 SHA256：
//   BFI82U 9fd8c2dae35c9e4f7e7f47d7c7b3fd1dbd5a000c860cb6082ca37ef8dc9603fc
//   FMTQIK 34d6c5a184860b919eaee920d1c8fbb58f53cf49f96991582f332c88d9fb745a
//   T86 b52ec5f60578e0ad4ec537b3329c8935ec5b9f2a94d73f9b26bf1e595a753262（壓成一列，十欄估算逐元相同）
//   MI_INDEX ba0b6e62d2c6df35e46615055c76f0dc88dfb39a42c2ffd33a2f953ba5a585d5（只留加權指數）
// 詳見 fixtures/jp37-twse-20261216/SOURCE.md。
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import test from 'node:test'

import { buildPack, loadParts, loadParts20261216, setBfiLeg } from './testlib/jp104-twse-flow-fixture.mjs'

const CHECKER = path.join(import.meta.dirname, 'check-market-pack.mjs')
const LEGS = [
  ['investment_trust.buy', 36_747_188_250, 35_996_494_200],
  ['dealer_hedge.buy', 6_647_345_249, 45_942_193_945],
  ['dealer_hedge.sell', 2_560_902_614, 45_012_523_174],
]

function runChecker(t, pack, args = ['--profile', 'recording']) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jp37-207-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const file = path.join(dir, 'pack.json')
  const audit = path.join(dir, 'audit.json')
  fs.writeFileSync(file, JSON.stringify(pack))
  const child = spawnSync(process.execPath, [CHECKER, '--pack', file, '--audit-out', audit, ...args], {
    cwd: path.resolve(import.meta.dirname, '..'), encoding: 'utf8',
  })
  return { status: child.status, output: child.stdout + child.stderr, audit: JSON.parse(fs.readFileSync(audit, 'utf8')) }
}

const pack1216 = (t, mutate = () => {}) => {
  const parts = loadParts20261216()
  mutate(parts)
  return buildPack(t, parts, { mode: 'recording' })
}
const adjudicate = (pack, scope) => {
  pack.validation.overall = 'ADJUDICATED'
  pack.validation.adjudication = { by: 'jp37-synthetic-owner', at: '2026-12-19 12:20:00', reason: '合成測試：人工裁決', scope }
  return pack
}

test('12/16 真實輸入：三筆 soft 改成採 BFI82U 的警示，hard 仍 0，checker 放行', (t) => {
  const result = runChecker(t, pack1216(t))
  assert.equal(result.status, 0, result.output)
  assert.equal(result.audit.status, 'PASS_WITH_TWSE_FLOW_ESTIMATE_WARNING')
  assert.deepEqual(result.audit.hard_conflicts, [])
  assert.deepEqual(result.audit.soft_conflicts, [])
  assert.equal(result.audit.twse_flow_dual_source_consistent, false)
  // 順序照 checker 的十欄順序，所以只比集合。
  const got = new Map(result.audit.flow_estimate_warnings.map((w) => [w.actor_leg, w]))
  assert.equal(got.size, 3)
  for (const [leg, bfi, t86] of LEGS) {
    const warning = got.get(leg)
    assert.deepEqual(
      [warning.date, warning.market, warning.bfi_ntd, warning.adopted_ntd, warning.adopted_source, warning.t86_vwap_ntd, warning.basis],
      ['2026-12-16', 'twse', bfi, bfi, 'TWSE BFI82U', t86, 'twse_flow_bfi_adopted_unbracketed'],
    )
    assert.equal(warning.evidence.price_bracket_checked, false)
    assert.equal(Object.hasOwn(warning.evidence, 'price_bracket'), false)
  }
})

test('12/16 警示文字不宣稱雙源一致或算術相容', (t) => {
  const result = runChecker(t, pack1216(t))
  for (const warning of result.audit.flow_estimate_warnings) {
    assert.match(warning.reason, /金額採 BFI82U，T86 只作交叉參考；不是雙源一致/)
    assert.doesNotMatch(warning.reason, /(?<!不宣稱)算術相容|(?<!不是)雙源一致/)
  }
  const block = result.output.slice(result.output.indexOf('⚠ TWSE 法人金額警示 3 項'))
  assert.ok(block.startsWith('⚠ TWSE 法人金額警示 3 項'), result.output)
  assert.doesNotMatch(block, /(?<!不宣稱)算術相容|(?<!不是|稱「法人數字已)雙源一致/)
})

test('12/16 加上指數硬衝突：照擋 DATA_CONFLICT_HARD，人工裁決也不能放行', (t) => {
  const broken = (parts) => { parts.twseRow.index_close += 1 }
  for (const pack of [
    pack1216(t, broken),
    adjudicate(pack1216(t, broken), LEGS.map(([leg]) => `2026-12-16 twse ${leg}`)),
  ]) {
    const result = runChecker(t, pack)
    assert.equal(result.status, 2, result.output)
    assert.equal(result.audit.status, 'DATA_CONFLICT_HARD')
    assert.equal(result.audit.passed, false)
    assert.ok(result.audit.hard_conflicts.length >= 1)
  }
})

test('既有人工裁決路徑不變：scope 已點名的三筆仍列為已裁決衝突，PASS_ADJUDICATED、不改寫成警示', (t) => {
  const result = runChecker(t, adjudicate(pack1216(t), LEGS.map(([leg]) => `2026-12-16 twse ${leg}`)))
  assert.equal(result.status, 0, result.output)
  assert.equal(result.audit.status, 'PASS_ADJUDICATED')
  assert.equal(result.audit.soft_conflicts.length, 3)
  assert.deepEqual(result.audit.flow_estimate_warnings, [])
  assert.equal(result.audit.adjudication.by, 'jp37-synthetic-owner')
})

test('EP78 量級（避險兩腿）與混腿都不擋：投信、外資同日超限一起採 BFI', (t) => {
  const parts = loadParts()
  setBfiLeg(parts, 'dealer_hedge', 'buy', 4_328_000_000)
  setBfiLeg(parts, 'dealer_hedge', 'sell', 2_995_000_000)
  setBfiLeg(parts, 'investment_trust', 'buy', 20_000_000_000)
  setBfiLeg(parts, 'foreign_ex_dealer', 'sell', 400_000_000_000)
  const result = runChecker(t, buildPack(t, parts), [])
  assert.equal(result.status, 0, result.output)
  assert.deepEqual(new Set(result.audit.flow_estimate_warnings.map((w) => w.actor_leg)), new Set([
    'dealer_hedge.buy', 'dealer_hedge.sell', 'investment_trust.buy', 'foreign_ex_dealer.sell', 'dealer_proprietary.sell',
  ]))
})

// ---- 界線：下面四種不是「原件驗齊的 BFI 對 T86 金額差」，照舊擋，只能走人工裁決 ----

const blocked = (result, pattern) => {
  assert.equal(result.status, 2, result.output)
  assert.equal(result.audit.status, 'DATA_CONFLICT')
  assert.equal(result.audit.passed, false)
  assert.match(result.audit.soft_conflicts.join('\n'), pattern)
}

test('界線 1：T86 原件驗不齊（日期不是本列）→ 照舊擋；人工裁決可放行', (t) => {
  const broken = (parts) => { parts.t86.date = '20261215' }
  const result = runChecker(t, pack1216(t, broken))
  blocked(result, /未驗齊/)
  assert.deepEqual(result.audit.flow_estimate_warnings, [])
  const ruled = runChecker(t, adjudicate(pack1216(t, broken), ['2026-12-16 twse flow_cross']))
  assert.equal(ruled.status, 0, ruled.output)
  assert.equal(ruled.audit.status, 'PASS_ADJUDICATED')
})

test('界線 1：MI_INDEX 行情表本身壞掉（重複代號、非法價、兩張同型表、欄名重複）→ 照舊擋，不採 BFI', (t) => {
  const quoteTable = (parts) => parts.mi.tables.find((table) => table.fields.includes('證券代號'))
  const at = (table, name) => table.fields.indexOf(name)
  const setPrices = (high, low) => (parts) => {
    const table = quoteTable(parts)
    table.data[0][at(table, '最高價')] = high
    table.data[0][at(table, '最低價')] = low
  }
  const cases = {
    重複代號: (parts) => { const table = quoteTable(parts); table.data.push([...table.data[0]]) },
    最高價低於最低價: setPrices('1', '2'),
    只有一端缺值: setPrices('--', '1'),
    兩張同型表: (parts) => { parts.mi.tables.push(structuredClone(quoteTable(parts))) },
    欄名重複: (parts) => { const table = quoteTable(parts); table.fields.push('最高價'); for (const row of table.data) row.push('1') },
  }
  for (const [name, broken] of Object.entries(cases)) {
    const result = runChecker(t, pack1216(t, broken))
    assert.equal(result.status, 2, `${name}\n${result.output}`)
    assert.equal(result.audit.status, 'DATA_CONFLICT', name)
    assert.deepEqual(result.audit.flow_estimate_warnings, [], name)
  }
  // 兩端都是官方「--」（只有零股成交）是合法缺值，不擋。
  const legal = runChecker(t, pack1216(t, setPrices('--', '--')))
  assert.equal(legal.status, 0, legal.output)
})

test('界線 2：TPEx 超限 → 照舊擋，同一份 pack 的 TWSE 警示不會把它帶過', (t) => {
  const pack = buildPack(t, loadParts20261216(), {
    mode: 'recording', tpexWitnessMethod: 'fixture_vwap', tpexVwapLegs: { 'foreign_ex_dealer.buy': 10_000_000_000 },
  })
  const result = runChecker(t, pack)
  blocked(result, /2026-12-16 tpex foreign_ex_dealer\.buy/)
  assert.equal(result.audit.flow_estimate_warnings.length, 3)
})

test('界線 3：published 卻買賣全 0 → 照舊擋', (t) => {
  blocked(runChecker(t, buildPack(t, loadParts20261216(), { mode: 'recording', tpexZeroActor: 'investment_trust' })),
    /tpex investment_trust/)
})

test('界線 4：母體未命中超過 0.5% → 照舊擋', (t) => {
  const pack = pack1216(t)
  const row = pack.rows.find((item) => item.market === 'tpex')
  row.breadth.unmatched_master_codes = ['TEST']
  blocked(runChecker(t, pack), /未命中/)
})
