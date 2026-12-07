// P3 issue #206（週三 12/9 路徑）：R059 送審 market pack 含 TWSE 自營商避險兩腿超限時，
// 真 check-market-pack（不換 stub）產 audit → 週三市場投影 market_check → brief guardrail／schema。
// 資料界線：12/7 TWSE 列的 BFI82U／T86／MI_INDEX 是 11/23 官方原件**改日期**、BFI 避險兩腿改值的測試資料
// （testlib/issue206-dealer-hedge-fixture.mjs）；指數、TPEx、族群榜是 projectionFixture 合成資料。不是 12/7 正式原件。
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import Ajv from 'ajv'

import { makeBriefPayload } from './build-cowork-brief.mjs'
import { resolveWednesdayMarketProjection } from './lib/wednesday-market-projection.mjs'
import { projectionFixture, writeJson } from './testlib/wednesday-projection-fixture.mjs'
import { hedgeParts, LOG_SHAPED_BFI, relabelTwseRawDate } from './testlib/issue206-dealer-hedge-fixture.mjs'
import { setBfiLeg } from './testlib/jp104-twse-flow-fixture.mjs'

const TOOLS = import.meta.dirname
const AIR = '2026-12-09'
const SESSION = '2026-12-07'
const HEDGE = 'TWSE_DEALER_HEDGE_FLOW_DIVERGENCE'

function wednesdayFixture(t, parts) {
  const f = projectionFixture(t, { airDate: AIR, baseline: '2026-12-04', sessions: [SESSION, '2026-12-08', AIR] })
  fs.copyFileSync(path.join(TOOLS, '../data/flow-tolerance-calibration.json'), path.join(f.root, 'data/flow-tolerance-calibration.json'))
  const raw = (value) => {
    const bytes = Buffer.from(JSON.stringify(value))
    const hash = crypto.createHash('sha256').update(bytes).digest('hex')
    fs.writeFileSync(path.join(f.root, 'data/raw', `${hash}.json`), bytes)
    return hash
  }
  const quotes = raw(parts.mi)
  const detail = raw(parts.t86)
  const witness = {
    date: SESSION, market: 'twse', method: parts.witness.method,
    input_raw_sha256: { quotes, institutional_detail: detail },
    coverage: parts.witness.coverage, vwap_legs: parts.witness.vwap_legs,
  }
  const { pack } = f
  const row = pack.rows.find((item) => item.date === SESSION && item.market === 'twse')
  row.institutional_flows = parts.twseRow.institutional_flows
  for (const evidence of pack.source_evidence.filter((item) => item.returned_date === SESSION && item.market === 'twse')) {
    if (evidence.role === 'index_primary') {
      // collector 讓同列 index_primary 與 witness 行情輸入共用同一份 MI_INDEX（#206 R1 major 3 綁定）。
      evidence.endpoint = 'TWSE MI_INDEX 價格指數'
      evidence.raw_sha256 = quotes
    } else if (evidence.role === 'flow_primary') {
      evidence.endpoint = 'TWSE BFI82U'
      evidence.raw_sha256 = raw(parts.bfi)
    } else if (evidence.role === 'flow_cross') {
      evidence.endpoint = 'derived: TWSE T86 shares × MI_INDEX security VWAP'
      evidence.raw_sha256 = raw(witness)
      evidence.selector = { method: witness.method, input_raw_sha256: witness.input_raw_sha256 }
    }
  }
  writeJson(f.marketFile, pack)
  return f
}

const produce = (f) => resolveWednesdayMarketProjection({ podcastDir: f.root, contract: f.contract, persistMarketCheckAudit: true })

test('週三 12/9：避險兩腿超限 → 真 checker audit → 投影 market_check 兩筆警示 → brief guardrail 與 schema', (t) => {
  const f = wednesdayFixture(t, relabelTwseRawDate(hedgeParts(), SESSION))
  // 驗收路徑（無 producer 授權）不落檔：缺 audit 只報錯。
  const verifyOnly = resolveWednesdayMarketProjection({ podcastDir: f.root, contract: f.contract })
  assert.match(verifyOnly.issues.join('\n'), /check-audit\.json 缺檔/)
  const value = produce(f)
  assert.equal(value.status, 'READY', value.issues?.join('\n'))
  assert.equal(value.market_check.twse_flow_dual_source_consistent, false)
  assert.deepEqual(value.market_check.flow_estimate_warnings.map((w) => [w.code, w.date, w.actor_leg, w.adopted_source, w.adopted_ntd, w.check_status]), [
    [HEDGE, SESSION, 'dealer_hedge.buy', 'TWSE BFI82U', LOG_SHAPED_BFI.buy, 'PASS_WITH_TWSE_FLOW_ESTIMATE_WARNING'],
    [HEDGE, SESSION, 'dealer_hedge.sell', 'TWSE BFI82U', LOG_SHAPED_BFI.sell, 'PASS_WITH_TWSE_FLOW_ESTIMATE_WARNING'],
  ])
  const auditSource = value.sources.find((source) => source.role === 'market_pack_check_audit')
  assert.equal(auditSource.path, 'ep63/market-pack.check-audit.json')
  const audit = JSON.parse(fs.readFileSync(path.join(f.root, auditSource.path), 'utf8'))
  assert.equal(audit.pack.sha256, value.sources[0].sha256)
  for (const warning of value.market_check.flow_estimate_warnings) {
    assert.deepEqual(warning.check_audit, { path: auditSource.path, sha256: auditSource.sha256 })
    assert.equal(warning.evidence.cause_verified, false)
    assert.equal(warning.evidence.price_bracket.used_as_condition, false)
    assert.match(warning.sources.flow_primary.raw_sha256, /^[a-f0-9]{64}$/)
  }

  const brief = makeBriefPayload(f.contract, 'research', [], {}, [], null, null, false, null, value, null, [])
  assert.deepEqual(brief.wednesday_market_projection.market_check, value.market_check)
  const lines = brief.guardrails.source_policy.filter((line) => line.startsWith(`#206 ${HEDGE}：${SESSION} twse dealer_hedge.`))
  assert.equal(lines.length, 2)
  for (const line of lines) {
    assert.match(line, /差額原因未查明/)
    assert.doesNotMatch(line, /算術相容/)
  }

  const schema = JSON.parse(fs.readFileSync(path.join(TOOLS, 'cowork-brief.schema.json'), 'utf8'))
  const validate = new Ajv({ allErrors: true, strict: false }).compile({ ...schema.properties.wednesday_market_projection, definitions: schema.definitions })
  assert.equal(validate(value), true, JSON.stringify(validate.errors))
  // schema 也擋把避險代碼掛到其他腿。
  const forged = structuredClone(value)
  forged.market_check.flow_estimate_warnings[0].actor_leg = 'investment_trust.buy'
  assert.equal(validate(forged), false)

  // 已綁同一份投影重驗一致；audit 換 bytes 即漂移。
  assert.equal(resolveWednesdayMarketProjection({ podcastDir: f.root, contract: f.contract, boundProjection: value }).status, 'READY')
  fs.appendFileSync(path.join(f.root, auditSource.path), '\n')
  assert.equal(resolveWednesdayMarketProjection({ podcastDir: f.root, contract: f.contract, boundProjection: value }).status, 'BLOCKED')
})

test('週三 12/9：避險兩腿＋其他腿超限 → 真 checker 擋，投影 BLOCKED、不落 audit', (t) => {
  const parts = relabelTwseRawDate(hedgeParts(), SESSION)
  setBfiLeg(parts, 'investment_trust', 'buy', 26_000_000_000)
  const f = wednesdayFixture(t, parts)
  const value = produce(f)
  assert.equal(value.status, 'BLOCKED')
  assert.match(value.issues.join('\n'), /check-market-pack\.mjs 未通過（2）[\s\S]*investment_trust\.buy[\s\S]*DATA_CONFLICT/)
  assert.equal(fs.existsSync(path.join(f.root, 'ep63/market-pack.check-audit.json')), false)
})

// ---- #206 R1 major 5：full 與 recording 兩份同窗 pack 的同日同腿 BFI 互斥時不得同時給兩個採用值 ----

function addRecordingPack(t, f, parts) {
  const raw = (value) => {
    const bytes = Buffer.from(JSON.stringify(value))
    const hash = crypto.createHash('sha256').update(bytes).digest('hex')
    fs.writeFileSync(path.join(f.root, 'data/raw', `${hash}.json`), bytes)
    return hash
  }
  const pack = structuredClone(JSON.parse(fs.readFileSync(f.marketFile, 'utf8')))
  pack.extensions.recording_freshness = { price_as_of: AIR, institutional_as_of: AIR, is_fallback: false, fallback_reason: null }
  const row = pack.rows.find((item) => item.date === SESSION && item.market === 'twse')
  row.institutional_flows = parts.twseRow.institutional_flows
  pack.source_evidence.find((item) => item.returned_date === SESSION && item.market === 'twse' && item.role === 'flow_primary').raw_sha256 = raw(parts.bfi)
  writeJson(path.join(f.root, f.contract.episodeArg, 'recording-market-pack.json'), pack)
}

test('R1 M5：market-pack 與 recording-market-pack 的 12/7 避險買 BFI 不同（43.28 vs 93.28 億）→ 投影 BLOCKED，兩份 audit 保留', (t) => {
  const f = wednesdayFixture(t, relabelTwseRawDate(hedgeParts(), SESSION))
  addRecordingPack(t, f, relabelTwseRawDate(hedgeParts({ buy: 9_328_000_000 }), SESSION))
  const value = produce(f)
  assert.equal(value.status, 'BLOCKED')
  assert.match(value.issues.join('\n'), /full 與 recording 的 2026-12-07 twse dealer_hedge\.buy BFI 金額不同（4328000000 vs 9328000000）/)
  for (const name of ['market-pack.check-audit.json', 'recording-market-pack.check-audit.json']) {
    assert.ok(fs.existsSync(path.join(f.root, 'ep63', name)), `${name} 應保留供對帳`)
  }
})

test('R1 M5 正件：兩份 pack 同值 → READY；brief 採用指示只對應選定 pack，不重複', (t) => {
  const f = wednesdayFixture(t, relabelTwseRawDate(hedgeParts(), SESSION))
  addRecordingPack(t, f, relabelTwseRawDate(hedgeParts(), SESSION))
  const value = produce(f)
  assert.equal(value.status, 'READY', value.issues?.join('\n'))
  assert.equal(value.market_check.flow_estimate_warnings.length, 4)
  const brief = makeBriefPayload(f.contract, 'research', [], {}, [], null, null, false, null, value, null, [])
  const lines = brief.guardrails.source_policy.filter((line) => line.startsWith(`#206 ${HEDGE}：`))
  assert.equal(lines.length, 2)
  assert.equal(value.sources[0].path, 'ep63/market-pack.json')
})
