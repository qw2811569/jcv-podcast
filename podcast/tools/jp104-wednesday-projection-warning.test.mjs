// JP-104 首審 major 2（週三路徑）：canonical market pack 以 TWSE 估算口徑警示放行時，
// R059 市場投影必須把警示帶進 brief，不能只留「checker exit 0」。
// 本檔是投影層的防禦單元測試：checker 換成回放 audit 的 stub，用來構造 audit 與 pack 不符、狀態矛盾、
// 缺檔等反例。正常流程的整合證據（真 checker 對送審 pack 產 audit → 真 builder → Drive 收件）
// 在 build-cowork-brief.test.mjs「JP-104 週三」。
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import test from 'node:test'
import Ajv from 'ajv'

import { makeBriefPayload } from './build-cowork-brief.mjs'
import { resolveWednesdayMarketProjection } from './lib/wednesday-market-projection.mjs'
import { projectionFixture } from './testlib/wednesday-projection-fixture.mjs'
import { buildPack, loadParts } from './testlib/jp104-twse-flow-fixture.mjs'

const TOOLS = import.meta.dirname

function realWarningAudit(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jp104-wed-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const packFile = path.join(dir, 'pack.json')
  const auditFile = path.join(dir, 'audit.json')
  fs.writeFileSync(packFile, JSON.stringify(buildPack(t, loadParts())))
  const child = spawnSync(process.execPath, [path.join(TOOLS, 'check-market-pack.mjs'), '--pack', packFile, '--audit-out', auditFile], {
    cwd: path.resolve(TOOLS, '..'), encoding: 'utf8',
  })
  assert.equal(child.status, 0, child.stdout + child.stderr)
  const audit = JSON.parse(fs.readFileSync(auditFile, 'utf8'))
  assert.equal(audit.status, 'PASS_WITH_TWSE_FLOW_ESTIMATE_WARNING')
  return audit
}

// 回放 audit 的 checker stub：pack SHA 以實際 --pack bytes 重算，可選擇改壞某欄做負例。
function installReplayChecker(f, audit, override = {}) {
  fs.writeFileSync(path.join(f.root, 'tools/check-market-pack.mjs'), [
    "import crypto from 'node:crypto'",
    "import fs from 'node:fs'",
    'const arg = (name) => process.argv[process.argv.indexOf(name) + 1]',
    "const bytes = fs.readFileSync(arg('--pack'))",
    `const audit = ${JSON.stringify(audit)}`,
    "audit.pack = { ...audit.pack, sha256: crypto.createHash('sha256').update(bytes).digest('hex') }",
    `Object.assign(audit, ${JSON.stringify(override)})`,
    "if (process.argv.includes('--audit-out')) fs.writeFileSync(arg('--audit-out'), JSON.stringify(audit))",
    'process.exit(0)',
  ].join('\n'))
}

const resolve = (f) => resolveWednesdayMarketProjection({ podcastDir: f.root, contract: f.contract })
const produce = (f) => resolveWednesdayMarketProjection({ podcastDir: f.root, contract: f.contract, persistMarketCheckAudit: true })

test('週三：正常 pack 投影不加 market_check（既有已綁 brief 的投影 bytes 不變）', (t) => {
  const f = projectionFixture(t)
  const value = resolve(f)
  assert.equal(value.status, 'READY', value.issues?.join('\n'))
  assert.equal(Object.hasOwn(value, 'market_check'), false)
  assert.equal(value.sources.some((source) => source.role.endsWith('_check_audit')), false)
  assert.equal(fs.existsSync(path.join(f.root, 'ep63/market-pack.check-audit.json')), false)
})

test('週三：TWSE 估算口徑警示帶進投影 market_check，且符合 brief schema', (t) => {
  const audit = realWarningAudit(t)
  const f = projectionFixture(t)
  installReplayChecker(f, audit)
  // 驗收路徑不落檔：缺 audit 只報錯。
  assert.match(resolve(f).issues.join('\n'), /check-audit\.json 缺檔/)
  assert.equal(fs.existsSync(path.join(f.root, 'ep63/market-pack.check-audit.json')), false)
  const value = produce(f)
  assert.equal(value.status, 'READY', value.issues?.join('\n'))
  assert.equal(value.market_check.twse_flow_dual_source_consistent, false)
  const [warning] = value.market_check.flow_estimate_warnings
  assert.equal(warning.actor_leg, 'dealer_proprietary.sell')
  assert.equal(warning.adopted_ntd, 13_948_846_743)
  assert.equal(warning.check_status, 'PASS_WITH_TWSE_FLOW_ESTIMATE_WARNING')
  assert.deepEqual(warning.market_pack, { role: 'market_pack', path: value.sources[0].path, sha256: value.sources[0].sha256 })
  assert.deepEqual(warning.evidence, audit.flow_estimate_warnings[0].evidence)
  // audit 原件落在同集、列為投影來源（brief 會把它當 required_input）。
  const auditSource = value.sources.find((source) => source.role === 'market_pack_check_audit')
  assert.equal(auditSource.path, 'ep63/market-pack.check-audit.json')
  assert.deepEqual(warning.check_audit, { path: auditSource.path, sha256: auditSource.sha256 })
  // brief 帶整份投影（含 market_check），並把警示寫進寫稿端看得到的 guardrail。
  const brief = makeBriefPayload(f.contract, 'research', [], {}, [], null, null, false, null, value, null, [])
  assert.deepEqual(brief.wednesday_market_projection.market_check, value.market_check)
  assert.equal(Object.hasOwn(brief, 'market_check_warnings'), false)
  assert.ok(brief.guardrails.source_policy.some((line) => line.startsWith('JP-104 TWSE_FLOW_ESTIMATE_BASIS_DIVERGENCE：2026-11-23 twse dealer_proprietary.sell')))
  // 已綁同一份投影時重驗一致；警示若消失（換 checker 結果）就是投影漂移。
  assert.equal(resolveWednesdayMarketProjection({ podcastDir: f.root, contract: f.contract, boundProjection: value }).status, 'READY')
  fs.copyFileSync(path.join(TOOLS, 'check-market-pack.mjs'), path.join(f.root, 'tools/check-market-pack.mjs'))
  assert.match(resolveWednesdayMarketProjection({ podcastDir: f.root, contract: f.contract, boundProjection: value }).issues.join('\n'), /已綁第一段市場投影漂移/)

  const schema = JSON.parse(fs.readFileSync(path.join(TOOLS, 'cowork-brief.schema.json'), 'utf8'))
  const validate = new Ajv({ allErrors: true, strict: false }).compile(schema.properties.wednesday_market_projection.properties.market_check
    ? { ...schema.properties.wednesday_market_projection, definitions: schema.definitions }
    : { not: {} })
  assert.equal(validate(value), true, JSON.stringify(validate.errors))
})

test('週三：audit 與 pack 不符或警示狀態矛盾 → BLOCKED，不洗成一般通過', (t) => {
  const audit = realWarningAudit(t)
  for (const override of [
    { pack: { sha256: '0'.repeat(64) } },
    { status: 'PASS' },
    { twse_flow_dual_source_consistent: true },
    { passed: false },
  ]) {
    const f = projectionFixture(t)
    installReplayChecker(f, audit, override)
    const value = produce(f)
    assert.equal(value.status, 'BLOCKED', JSON.stringify(override))
    assert.match(value.issues.join('\n'), /check-market-pack audit/)
  }
})
