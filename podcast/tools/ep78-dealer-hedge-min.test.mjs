// EP78 最小修法（12/4 HA 裁定）開發證據：只改 check-market-pack.mjs。
// 資料：JP-104 的 11/23 官方原件 fixture；BFI82U 避險兩腿為測試改值（12/1 量級），不是正式原件。
// 真實 12/1–12/4 pack 的 baseline red／candidate green 證據在 tools/briefs/jcv-podcast-ep78-minimal-20261204/work/。
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import test from 'node:test'
import { buildPack, loadParts, setBfiLeg } from './testlib/jp104-twse-flow-fixture.mjs'

const CHECKER = path.join(import.meta.dirname, 'check-market-pack.mjs')
function run(t, pack) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ep78min-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  fs.writeFileSync(path.join(dir, 'p.json'), JSON.stringify(pack))
  const child = spawnSync(process.execPath, [CHECKER, '--pack', path.join(dir, 'p.json'), '--audit-out', path.join(dir, 'a.json')], { cwd: path.resolve(import.meta.dirname, '..'), encoding: 'utf8' })
  return { ...child, output: child.stdout + child.stderr, audit: JSON.parse(fs.readFileSync(path.join(dir, 'a.json'), 'utf8')) }
}
const hedge = (extra = () => {}) => {
  const parts = loadParts()
  setBfiLeg(parts, 'dealer_proprietary', 'sell', 14_096_973_319)
  setBfiLeg(parts, 'dealer_hedge', 'buy', 4_328_000_000)
  setBfiLeg(parts, 'dealer_hedge', 'sell', 2_995_000_000)
  extra(parts)
  return parts
}

test('避險兩腿超限 → 兩筆警示、採 BFI 原件值、不宣稱區間／相容', (t) => {
  const r = run(t, buildPack(t, hedge()))
  assert.equal(r.status, 0, r.output)
  assert.equal(r.audit.status, 'PASS_WITH_TWSE_FLOW_ESTIMATE_WARNING')
  assert.deepEqual(r.audit.flow_estimate_warnings.map((w) => [w.actor_leg, w.adopted_ntd, w.bfi_ntd, w.date, w.basis]), [
    ['dealer_hedge.buy', 4_328_000_000, 4_328_000_000, '2026-11-23', 'dealer_hedge_bfi_adopted_unbracketed'],
    ['dealer_hedge.sell', 2_995_000_000, 2_995_000_000, '2026-11-23', 'dealer_hedge_bfi_adopted_unbracketed'],
  ])
  for (const w of r.audit.flow_estimate_warnings) {
    assert.equal(w.evidence.price_bracket_checked, false)
    assert.equal(Object.hasOwn(w.evidence, 'price_bracket'), false)
    assert.ok([w.bfi_ntd, w.t86_vwap_ntd, w.diff_ntd, w.tolerance_ntd].every(Number.isSafeInteger))
    assert.doesNotMatch(w.reason, /(?<!不宣稱)算術相容|(?<!不是)雙源一致/)
  }
  assert.match(r.output, /TWSE 自營商避險腿金額警示 2 項/)
  assert.doesNotMatch(r.output, /價格區間 \[/)
})

test('指數雙源衝突 → DATA_CONFLICT_HARD，不放行', (t) => {
  const r = run(t, buildPack(t, hedge((parts) => { parts.twseRow.index_close += 1 })))
  assert.equal(r.status, 2, r.output)
  assert.equal(r.audit.status, 'DATA_CONFLICT_HARD')
  assert.equal(r.audit.passed, false)
})

test('混入其他 actor 超限 → 三欄都採 BFI 並警示（JP-37／#207 裁示，原本會擋）', (t) => {
  const r = run(t, buildPack(t, hedge((parts) => setBfiLeg(parts, 'investment_trust', 'buy', 20_000_000_000))))
  assert.equal(r.status, 0, r.output)
  assert.equal(r.audit.status, 'PASS_WITH_TWSE_FLOW_ESTIMATE_WARNING')
  assert.deepEqual(r.audit.flow_estimate_warnings.map((w) => w.basis), Array(3).fill('twse_flow_bfi_adopted_unbracketed'))
})

test('T86 錯日（原件驗不齊）→ 照舊擋，不出避險警示', (t) => {
  const r = run(t, buildPack(t, hedge((parts) => { parts.t86.date = '20261124' })))
  assert.notEqual(r.status, 0, r.output)
  assert.deepEqual(r.audit.flow_estimate_warnings, [])
})

test('JP-104 原合法單欄路不變', (t) => {
  const r = run(t, buildPack(t, loadParts()))
  assert.equal(r.status, 0, r.output)
  assert.deepEqual(r.audit.flow_estimate_warnings.map((w) => [w.actor_leg, Boolean(w.evidence.price_bracket)]), [['dealer_proprietary.sell', true]])
})

test('EP78 B3：保留 selector／凍結 SHA，只拿掉 witness method 並把避險估算填成 BFI → 契約錯 FAIL，不判雙源一致', async (t) => {
  const { RAW_DIR, writeRaw } = await import('./testlib/jp104-twse-flow-fixture.mjs')
  const pack = buildPack(t, hedge())
  const cross = pack.source_evidence.find((item) => item.market === 'twse' && item.role === 'flow_cross')
  const witness = JSON.parse(fs.readFileSync(path.join(RAW_DIR, `${cross.raw_sha256}.json`), 'utf8'))
  delete witness.method
  witness.vwap_legs['dealer_hedge.buy'] = 4_328_000_000
  witness.vwap_legs['dealer_hedge.sell'] = 2_995_000_000
  cross.raw_sha256 = writeRaw(t, witness)
  const r = run(t, pack)
  assert.equal(r.status, 1, r.output)
  assert.equal(r.audit.status, 'FAIL')
  assert.equal(r.audit.twse_flow_dual_source_consistent, false)
  assert.match(r.output, /不得改走 legacy 比較/)
})

test('EP78 B3：真正 legacy（明寫非正式 method、無 selector／凍結輸入）照舊逐欄比', (t) => {
  const r = run(t, buildPack(t, hedge(), { witnessMode: 'legacy' }))
  assert.equal(r.status, 2, r.output)
  assert.equal(r.audit.status, 'DATA_CONFLICT')
})
