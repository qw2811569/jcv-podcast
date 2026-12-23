// JP-32（EP79 2026-12-09 實況）：週三 code-first 研究 brief 同時從 postclose intake 的 market pack
// receipt（check audit 掛在 editorial-intake-sources/postclose/）與 R059 市場投影的 market_check
// （check audit 掛在 ep79/market-pack.check-audit.json）拿到同一批 TWSE 估算口徑警示。兩邊直接串接，
// 同一句 JP-104 guardrail 進 source_policy 兩次，schema uniqueItems 擋下：
//   COWORK_BRIEF_BLOCKED schema /guardrails/source_policy must NOT have duplicate items (items ## 12 and 8 are identical)
// 本檔用真 schema 驗 guardrails：修前重複失敗，修後通過、保序保留第一次出現，警示證據欄不動。
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import Ajv from 'ajv'

import { makeBriefPayload } from './build-cowork-brief.mjs'
import { projectionFixture } from './testlib/wednesday-projection-fixture.mjs'

const TOOLS = import.meta.dirname
const BASELINE = [{ path: 'ep63/broadcast-script.md', state: 'absent' }]
const TOLERANCE = { buy: 12_248_448_274, sell: 12_578_964_977 }
const AMOUNTS = {
  '2026-12-07': { buy: [2_383_913_240, 26_377_444_719], sell: [4_503_433_044, 38_787_728_591] },
  '2026-12-08': { buy: [2_905_742_994, 19_686_421_795], sell: [2_089_908_767, 25_653_911_450] },
  '2026-12-09': { buy: [1_700_206_573, 15_834_916_024], sell: [2_554_285_751, 24_846_065_069] },
}

function warning(date, leg, auditPath) {
  const [adopted, t86] = AMOUNTS[date][leg]
  return {
    code: 'TWSE_FLOW_ESTIMATE_BASIS_DIVERGENCE',
    date,
    market: 'twse',
    actor_leg: `dealer_hedge.${leg}`,
    adopted_source: 'TWSE BFI82U',
    adopted_ntd: adopted,
    bfi_ntd: adopted,
    t86_vwap_ntd: t86,
    diff_ntd: t86 - adopted,
    tolerance_ntd: TOLERANCE[leg],
    check_audit_path: auditPath,
  }
}

// EP79：postclose pack 只到 12-08（4 筆），canonical market-pack 到 12-09（6 筆）；前 4 筆數字完全相同。
function ep79Warnings() {
  const postclose = ['2026-12-07', '2026-12-08'].flatMap((date) => ['buy', 'sell'].map((leg) =>
    warning(date, leg, 'ep79/editorial-intake-sources/postclose/market-pack.postclose.check-audit.json')))
  const canonical = ['2026-12-07', '2026-12-08', '2026-12-09'].flatMap((date) => ['buy', 'sell'].map((leg) =>
    warning(date, leg, 'ep79/market-pack.check-audit.json')))
  return { postclose, canonical }
}

function guardrailsValidator() {
  const schema = JSON.parse(fs.readFileSync(path.join(TOOLS, 'cowork-brief.schema.json'), 'utf8'))
  return new Ajv({ allErrors: true, strict: false })
    .compile({ ...schema.properties.guardrails, definitions: schema.definitions })
}

function ep79Payload(t) {
  const f = projectionFixture(t)
  const { postclose, canonical } = ep79Warnings()
  const projection = { status: 'READY', market_check: { flow_estimate_warnings: canonical } }
  return {
    brief: makeBriefPayload(f.contract, 'research', [], {}, BASELINE, null, null, false, null, projection, null, postclose),
    postclose,
  }
}

test('EP79：intake 與市場投影帶同一批 TWSE 警示 → source_policy 去重後通過 schema uniqueItems', (t) => {
  const { brief, postclose } = ep79Payload(t)
  const validate = guardrailsValidator()
  assert.equal(validate(brief.guardrails), true, JSON.stringify(validate.errors))

  const policy = brief.guardrails.source_policy
  assert.equal(new Set(policy).size, policy.length, 'source_policy 不得有重複條目')
  const jp104 = policy.filter((line) => line.startsWith('JP-104 TWSE_FLOW_ESTIMATE_BASIS_DIVERGENCE：'))
  // 三天 × buy/sell 各一句；保序、保留第一次出現（intake 先、投影獨有的 12-09 接在後面）。
  assert.deepEqual(jp104.map((line) => line.slice(0, 80).match(/(\d{4}-\d{2}-\d{2}) twse (dealer_hedge\.\w+)/u).slice(1).join(' ')), [
    '2026-12-07 dealer_hedge.buy', '2026-12-07 dealer_hedge.sell',
    '2026-12-08 dealer_hedge.buy', '2026-12-08 dealer_hedge.sell',
    '2026-12-09 dealer_hedge.buy', '2026-12-09 dealer_hedge.sell',
  ])
  assert.match(jp104[3], /2026-12-08 twse dealer_hedge\.sell 法人金額採 TWSE BFI82U 2089908767 元/u)
  // 去重只在 guardrail 文字；警示證據（各自的 check audit 路徑）原樣保留。
  assert.deepEqual(brief.market_check_warnings, postclose)
  assert.equal(brief.wednesday_market_projection.market_check.flow_estimate_warnings.length, 6)
})

test('同日同腿但數字不同的警示不是重複，兩句都保留給寫稿端看', (t) => {
  const f = projectionFixture(t)
  const intake = [warning('2026-12-08', 'sell', 'ep79/editorial-intake-sources/postclose/a.json')]
  const drifted = { ...warning('2026-12-08', 'sell', 'ep79/market-pack.check-audit.json'), adopted_ntd: 2_089_908_768 }
  const brief = makeBriefPayload(f.contract, 'research', [], {}, BASELINE, null, null, false, null,
    { status: 'READY', market_check: { flow_estimate_warnings: [drifted] } }, null, intake)
  const jp104 = brief.guardrails.source_policy.filter((line) => line.startsWith('JP-104 '))
  assert.equal(jp104.length, 2)
  assert.equal(guardrailsValidator()(brief.guardrails), true)
})

test('既有結構不變量：research 兩處 required_sections 本來就無重複（uniqueItems），本票未改其產生方式', (t) => {
  const { brief } = ep79Payload(t)
  for (const sections of [brief.task.required_sections, brief.output_contract.required_sections]) {
    assert.equal(new Set(sections).size, sections.length)
  }
})
