import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { after, test } from 'node:test'

import { ingest } from './build-corporate-action-ledger.mjs'
import { adjustedTotalReturnPct, colIndex, podcastDir } from './lib/market-fetch.mjs'
import { fieldIndex, parseCorporateActionRequests } from './lib/strategy-evaluation.mjs'
import { parseTpexDay } from './collect-reveal-scan.mjs'
import { parseTwseDetailNumber } from './lib/strict-number.mjs'
import { resolveWednesdayMarketProjection } from './lib/wednesday-market-projection.mjs'
import { projectionFixture, sha, writeJson } from './testlib/wednesday-projection-fixture.mjs'
import { archiveOfficialDocument } from './lib/official-capital-events.mjs'
import { scorecardVerifierFixture } from './testlib/workspace-fixture.mjs'

const TOOLS = path.join(podcastDir, 'tools')

test('build-corporate-action-ledger：讀不懂的股利／認購欄報錯，合法空欄與 0 放行', () => {
  const emptyLedger = () => ({ windows: [], events: {} })

  // 正常純現金股利，且白名單欄（配股率／認購率／認購價）留空 → 放行並記 0
  const okLedger = emptyLedger()
  const okRes = ingest(okLedger, [{
    ExRrightsExDividendDate: '1150820',
    SecuritiesCompanyCode: '9999',
    CashDividend: '2.50',
    StockDividendRatio: '',
    SubscriptionRatioToNewSharesIssued: '',
    SubscriptionPricePerShare: '',
    ExRrightsExDividend: '除息',
  }], 'fixture')
  assert.equal(okRes.added, 1)
  assert.deepEqual(okLedger.events['9999'][0], {
    date: '2026-08-20',
    cash: 2.5,
    stock_ratio: 0,
    sub_ratio: 0,
    sub_price: 0,
    kind: '除息',
    source: 'fixture',
  })

  // 真的 0 放行（不會新增事件）
  assert.equal(ingest(emptyLedger(), [{
    ExRrightsExDividendDate: '1150820',
    SecuritiesCompanyCode: '9999',
    CashDividend: '0',
    StockDividendRatio: '0',
    SubscriptionRatioToNewSharesIssued: '0',
    SubscriptionPricePerShare: '0',
  }], 'fixture').added, 0)

  // 反例：'--'、''（未列白名單 CashDividend）、null、'尚未公告'、'註4'
  for (const [field, bad, re] of [
    ['CashDividend', '--', /CashDividend.*"--"/],
    ['CashDividend', '', /CashDividend.*""/],
    ['CashDividend', null, /CashDividend.*null/],
    ['CashDividend', '尚未公告', /CashDividend.*"尚未公告"/],
    ['StockDividendRatio', '--', /StockDividendRatio.*"--"/],
    ['SubscriptionRatioToNewSharesIssued', null, /SubscriptionRatioToNewSharesIssued.*null/],
    ['SubscriptionPricePerShare', '註4', /SubscriptionPricePerShare.*"註4"/],
  ]) {
    const row = {
      ExRrightsExDividendDate: '1150820',
      SecuritiesCompanyCode: '9999',
      CashDividend: '0',
      StockDividendRatio: '0',
      SubscriptionRatioToNewSharesIssued: '0',
      SubscriptionPricePerShare: '0',
      [field]: bad,
    }
    assert.throws(() => ingest(emptyLedger(), [row], 'fixture'), re)
  }

  // 反例：認購率 > 0 但認購價留空
  assert.throws(() => ingest(emptyLedger(), [{
    ExRrightsExDividendDate: '1150820',
    SecuritiesCompanyCode: '9999',
    CashDividend: '0',
    StockDividendRatio: '0',
    SubscriptionRatioToNewSharesIssued: '0.1',
    SubscriptionPricePerShare: '',
  }], 'fixture'), /subscription_price.*認購率 > 0/)

  // Blocker 1：混合 TPEx 原始檔（非普通股「尚未公告」＋未來日「註4」＋當期合法純現金股利）
  const mixedLedger = emptyLedger()
  const mixedRes = ingest(mixedLedger, [
    { ExRrightsExDividendDate: '1150818', SecuritiesCompanyCode: '0050B', CashDividend: '尚未公告', StockDividendRatio: '0', SubscriptionRatioToNewSharesIssued: '0', SubscriptionPricePerShare: '0' },
    { ExRrightsExDividendDate: '1150825', SecuritiesCompanyCode: '9998', CashDividend: '0', StockDividendRatio: '0', SubscriptionRatioToNewSharesIssued: '0.1', SubscriptionPricePerShare: '註4' },
    { ExRrightsExDividendDate: '1150819', SecuritiesCompanyCode: '9999', CashDividend: '2.5', StockDividendRatio: '', SubscriptionRatioToNewSharesIssued: '', SubscriptionPricePerShare: '' },
  ], 'fixture', { asOf: '2026-08-21' })
  assert.equal(mixedRes.added, 1)
  assert.equal(mixedRes.skippedFuture, 1)
  assert.deepEqual(mixedRes.window, { from: '2026-08-19', to: '2026-08-19', source: 'fixture', as_of: '2026-08-21', row_count: 3 })
  assert.throws(() => ingest(emptyLedger(), [
    { ExRrightsExDividendDate: '1150819', SecuritiesCompanyCode: '9998', CashDividend: '0', StockDividendRatio: '0', SubscriptionRatioToNewSharesIssued: '0.1', SubscriptionPricePerShare: '註4' },
  ], 'fixture', { asOf: '2026-08-21' }), /SubscriptionPricePerShare.*"註4"/)

  // m1：TPEx 原表缺欄（undefined）必須報錯，且日期不得進入覆蓋窗
  const missingKeyLedger = emptyLedger()
  assert.throws(() => ingest(missingKeyLedger, [
    { ExRrightsExDividendDate: '1150819', SecuritiesCompanyCode: '9999', CashDividend: '2.5' },
  ], 'fixture', { asOf: '2026-08-21' }), /StockDividendRatio.*undefined/)
  assert.deepEqual(missingKeyLedger.windows, [])
})

test('R2 M2／R3 M1／涵蓋期證明：build-corporate-action-ledger --seed 逐檔 @YYYY-MM-DD、衝突不覆寫、全零不算補上、--status 揭露', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jp109-seed-batch-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const ledgerPath = path.join(dir, 'ledger.json')
  const seedA = path.join(dir, 'snap-a.json')
  const seedB = path.join(dir, 'snap-b.json')
  const seedAllZero = path.join(dir, 'snap-zero.json')
  const seedSameFile = path.join(dir, 'snap-same.json')
  const seedFuture = path.join(dir, 'snap-future.json')
  const seedGapA = path.join(dir, 'snap-gap-a.json')
  const seedGapB = path.join(dir, 'snap-gap-b.json')
  const seedNegCash = path.join(dir, 'snap-neg-cash.json')
  const runCli = (argv) => spawnSync(process.execPath, [path.join(TOOLS, 'build-corporate-action-ledger.mjs'), ...argv], { encoding: 'utf8' })
  const shaFile = (p) => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex')
  const initialLedger = JSON.stringify({ windows: [], events: {} }, null, 2) + '\n'

  fs.writeFileSync(seedA, JSON.stringify([
    { ExRrightsExDividendDate: '1150819', SecuritiesCompanyCode: '9999', CashDividend: '0', StockDividendRatio: '0', SubscriptionRatioToNewSharesIssued: '0.1', SubscriptionPricePerShare: '註4', ExRrightsExDividend: '除權' },
  ]))
  fs.writeFileSync(seedB, JSON.stringify([
    { ExRrightsExDividendDate: '1150819', SecuritiesCompanyCode: '9999', CashDividend: '0', StockDividendRatio: '0', SubscriptionRatioToNewSharesIssued: '0.1', SubscriptionPricePerShare: '25.5', ExRrightsExDividend: '除權' },
  ]))
  fs.writeFileSync(seedAllZero, JSON.stringify([
    { ExRrightsExDividendDate: '1150819', SecuritiesCompanyCode: '9999', CashDividend: '0', StockDividendRatio: '0', SubscriptionRatioToNewSharesIssued: '0', SubscriptionPricePerShare: '0' },
  ]))
  fs.writeFileSync(seedSameFile, JSON.stringify([
    { ExRrightsExDividendDate: '1150819', SecuritiesCompanyCode: '9999', CashDividend: '0', StockDividendRatio: '0', SubscriptionRatioToNewSharesIssued: '0.1', SubscriptionPricePerShare: '註4' },
    { ExRrightsExDividendDate: '1150819', SecuritiesCompanyCode: '9999', CashDividend: '0', StockDividendRatio: '0', SubscriptionRatioToNewSharesIssued: '0.1', SubscriptionPricePerShare: '25.5' },
  ]))

  // 1. 多檔正序與反序：先有註4、後有別檔完整正數 → exit 0 且寫進正數，正反序事件完全相同
  fs.writeFileSync(ledgerPath, initialLedger)
  const fwdRes = runCli(['--seed', `${seedA}@2026-08-21`, `${seedB}@2026-08-25`, '--ledger', ledgerPath])
  assert.equal(fwdRes.status, 0, `${fwdRes.stdout}${fwdRes.stderr}`)
  const fwdSaved = JSON.parse(fs.readFileSync(ledgerPath, 'utf8'))
  assert.equal(fwdSaved.events['9999'][0].sub_price, 25.5)

  fs.writeFileSync(ledgerPath, initialLedger)
  const revRes = runCli(['--seed', `${seedB}@2026-08-25`, `${seedA}@2026-08-21`, '--ledger', ledgerPath])
  assert.equal(revRes.status, 0, `${revRes.stdout}${revRes.stderr}`)
  const revSaved = JSON.parse(fs.readFileSync(ledgerPath, 'utf8'))
  assert.deepEqual(revSaved.events, fwdSaved.events)

  // 2. 同檔有完整正數且讀得懂欄位相同 → 可補上
  fs.writeFileSync(ledgerPath, initialLedger)
  const sameRes = runCli(['--seed', `${seedSameFile}@2026-08-21`, '--ledger', ledgerPath])
  assert.equal(sameRes.status, 0, `${sameRes.stdout}${sameRes.stderr}`)
  assert.equal(JSON.parse(fs.readFileSync(ledgerPath, 'utf8')).events['9999'][0].sub_price, 25.5)

  // 3. 註4 + 同股同日全零列 → exit 1、帳本 SHA 不變
  fs.writeFileSync(ledgerPath, initialLedger)
  const beforeZeroSha = shaFile(ledgerPath)
  const zeroRes = runCli(['--seed', `${seedA}@2026-08-21`, `${seedAllZero}@2026-08-22`, '--ledger', ledgerPath])
  assert.equal(zeroRes.status, 1, `${zeroRes.stdout}${zeroRes.stderr}`)
  assert.match(zeroRes.stderr, /snap-a\.json.*9999.*2026-08-19.*SubscriptionPricePerShare.*"註4"/)
  assert.equal(shaFile(ledgerPath), beforeZeroSha)

  // 4. 既有帳本錯誤 0 + 新檔正數 → exit 1、不覆寫、帳本 SHA 不變、stderr 列衝突
  const invalidLedger = JSON.stringify({
    windows: [{ from: '2026-08-01', to: '2026-08-20', source: 'old-unproven' }],
    events: {
      9999: [{ date: '2026-08-19', cash: 0, stock_ratio: 0, sub_ratio: 0.1, sub_price: 0, kind: '除權', source: 'old' }],
    },
  }, null, 2) + '\n'
  fs.writeFileSync(ledgerPath, invalidLedger)
  const beforeInvalidSha = shaFile(ledgerPath)
  const conflictRes = runCli(['--seed', `${seedB}@2026-08-25`, '--ledger', ledgerPath])
  assert.equal(conflictRes.status, 1, `${conflictRes.stdout}${conflictRes.stderr}`)
  assert.match(conflictRes.stderr, /衝突/)
  assert.match(conflictRes.stderr, /9999.*2026-08-19/)
  assert.match(conflictRes.stderr, /snap-b\.json/)
  assert.equal(shaFile(ledgerPath), beforeInvalidSha)

  // 5. --status 標出無資料證明的舊 window 與既有不合法事件
  const statusRes = runCli(['--status', '--ledger', ledgerPath])
  assert.equal(statusRes.status, 0, `${statusRes.stdout}${statusRes.stderr}`)
  assert.match(statusRes.stdout, /只有起訖日，沒有資料證明/)
  assert.match(statusRes.stdout, /帳本既有數值不合法事件：1 筆/)
  assert.match(statusRes.stdout, /9999 2026-08-19/)

  // 6. R3 m2：CashDividend="-2.5" + SubscriptionPricePerShare="25.5" → 待補清單須標 CashDividend 與 "-2.5"
  fs.writeFileSync(ledgerPath, initialLedger)
  fs.writeFileSync(seedNegCash, JSON.stringify([
    { ExRrightsExDividendDate: '1150819', SecuritiesCompanyCode: '9998', CashDividend: '-2.5', StockDividendRatio: '0', SubscriptionRatioToNewSharesIssued: '0.1', SubscriptionPricePerShare: '25.5' },
  ]))
  const negRes = runCli(['--seed', `${seedNegCash}@2026-08-21`, '--ledger', ledgerPath])
  assert.equal(negRes.status, 1)
  assert.match(negRes.stderr, /欄位：CashDividend｜原字："-2\.5"/)

  // 7. 參數防呆：缺 @YYYY-MM-DD、無效日期、未來日期、廢棄 --as-of → exit 2、帳本 SHA 不變
  fs.writeFileSync(ledgerPath, initialLedger)
  const beforeBadArgSha = shaFile(ledgerPath)
  for (const badArgs of [
    ['--seed', seedB, '--ledger', ledgerPath],
    ['--seed', `${seedB}@2026-02-30`, '--ledger', ledgerPath],
    ['--seed', `${seedB}@2099-01-01`, '--ledger', ledgerPath],
    ['--seed', `${seedB}@2026-08-25`, '--as-of', '2026-08-25', '--ledger', ledgerPath],
  ]) {
    const r = runCli(badArgs)
    assert.equal(r.status, 2, `預期 exit 2：${badArgs.join(' ')}`)
    assert.equal(shaFile(ledgerPath), beforeBadArgSha)
  }

  // 8. 單一快照含未來事件 → window.to 不超過抓取日，並帶 as_of / source_sha256 / row_count
  fs.writeFileSync(seedFuture, JSON.stringify([
    { ExRrightsExDividendDate: '1150819', SecuritiesCompanyCode: '9999', CashDividend: '1', StockDividendRatio: '0', SubscriptionRatioToNewSharesIssued: '0', SubscriptionPricePerShare: '0' },
    { ExRrightsExDividendDate: '1150910', SecuritiesCompanyCode: '9998', CashDividend: '0', StockDividendRatio: '0', SubscriptionRatioToNewSharesIssued: '0.1', SubscriptionPricePerShare: '註4' },
  ]))
  const futRes = runCli(['--seed', `${seedFuture}@2026-08-21`, '--ledger', ledgerPath])
  assert.equal(futRes.status, 0, `${futRes.stdout}${futRes.stderr}`)
  const futLedger = JSON.parse(fs.readFileSync(ledgerPath, 'utf8'))
  assert.equal(futLedger.windows[0].to, '2026-08-19')
  assert.equal(futLedger.windows[0].as_of, '2026-08-21')
  assert.equal(futLedger.windows[0].source_sha256, shaFile(seedFuture))
  assert.equal(futLedger.windows[0].row_count, 2)

  // 9. 兩檔不同抓取日、中間空一段 → gaps 列出缺口
  fs.writeFileSync(ledgerPath, initialLedger)
  fs.writeFileSync(seedGapA, JSON.stringify([
    { ExRrightsExDividendDate: '1150805', SecuritiesCompanyCode: '9999', CashDividend: '1', StockDividendRatio: '0', SubscriptionRatioToNewSharesIssued: '0', SubscriptionPricePerShare: '0' },
  ]))
  fs.writeFileSync(seedGapB, JSON.stringify([
    { ExRrightsExDividendDate: '1150820', SecuritiesCompanyCode: '9998', CashDividend: '2', StockDividendRatio: '0', SubscriptionRatioToNewSharesIssued: '0', SubscriptionPricePerShare: '0' },
  ]))
  const gapRes = runCli(['--seed', `${seedGapA}@2026-08-06`, `${seedGapB}@2026-08-21`, '--ledger', ledgerPath])
  assert.equal(gapRes.status, 0, `${gapRes.stdout}${gapRes.stderr}`)
  const gapLedger = JSON.parse(fs.readFileSync(ledgerPath, 'utf8'))
  assert.equal(gapLedger.gaps.length, 1)
  assert.deepEqual(gapLedger.gaps[0], { from: '2026-08-06', to: '2026-08-20' })

  // 10. R4 m4：一筆待補＋另一支股票完整事件 → 仍須整批取消（exit 1、帳本 SHA 不變）
  fs.writeFileSync(ledgerPath, initialLedger)
  const beforeOtherSha = shaFile(ledgerPath)
  const seedBadOnly = path.join(dir, 'snap-bad.json')
  const seedOtherValid = path.join(dir, 'snap-other.json')
  fs.writeFileSync(seedBadOnly, JSON.stringify([
    { ExRrightsExDividendDate: '1150819', SecuritiesCompanyCode: '9999', CashDividend: '0', StockDividendRatio: '0', SubscriptionRatioToNewSharesIssued: '0.1', SubscriptionPricePerShare: '註4' },
  ]))
  fs.writeFileSync(seedOtherValid, JSON.stringify([
    { ExRrightsExDividendDate: '1150820', SecuritiesCompanyCode: '9998', CashDividend: '1.5', StockDividendRatio: '0', SubscriptionRatioToNewSharesIssued: '0', SubscriptionPricePerShare: '0' },
  ]))
  const failOtherRes = runCli(['--seed', `${seedBadOnly}@2026-08-21`, `${seedOtherValid}@2026-08-21`, '--ledger', ledgerPath])
  assert.equal(failOtherRes.status, 1, `${failOtherRes.stdout}${failOtherRes.stderr}`)
  assert.match(failOtherRes.stderr, /snap-bad\.json.*9999.*2026-08-19.*SubscriptionPricePerShare.*"註4"/)
  assert.equal(shaFile(ledgerPath), beforeOtherSha)

  // 11. R4 m1：新抓的先處理（兩順序結果相同），且只有真的留在帳本裡的那筆能解除待補
  const seedDiff = path.join(dir, 'snap-diff.json')
  fs.writeFileSync(seedDiff, JSON.stringify([
    { ExRrightsExDividendDate: '1150819', SecuritiesCompanyCode: '9999', CashDividend: '0', StockDividendRatio: '0', SubscriptionRatioToNewSharesIssued: '0.2', SubscriptionPricePerShare: '50' },
  ]))
  // 0.1/25.5 較新 → 兩種順序都留 0.1/25.5 並通過
  for (const order of [
    [`${seedDiff}@2026-08-21`, `${seedA}@2026-08-22`, `${seedB}@2026-08-25`],
    [`${seedB}@2026-08-25`, `${seedA}@2026-08-22`, `${seedDiff}@2026-08-21`],
  ]) {
    fs.writeFileSync(ledgerPath, initialLedger)
    const r = runCli(['--seed', ...order, '--ledger', ledgerPath])
    assert.equal(r.status, 0, `${r.stdout}${r.stderr}`)
    const saved = JSON.parse(fs.readFileSync(ledgerPath, 'utf8'))
    assert.equal(saved.events['9999'][0].sub_ratio, 0.1)
    assert.equal(saved.events['9999'][0].sub_price, 25.5)
  }
  // 0.2/50 較新 → 被略過的舊 0.1/25.5 不得解除 註4(0.1)，兩順序皆 exit 1 且帳本 SHA 不變
  for (const order of [
    [`${seedDiff}@2026-08-25`, `${seedA}@2026-08-22`, `${seedB}@2026-08-21`],
    [`${seedB}@2026-08-21`, `${seedA}@2026-08-22`, `${seedDiff}@2026-08-25`],
  ]) {
    fs.writeFileSync(ledgerPath, initialLedger)
    const beforeSha = shaFile(ledgerPath)
    const r = runCli(['--seed', ...order, '--ledger', ledgerPath])
    assert.equal(r.status, 1, `${r.stdout}${r.stderr}`)
    assert.match(r.stderr, /9999.*2026-08-19.*SubscriptionPricePerShare.*"註4"/)
    assert.equal(shaFile(ledgerPath), beforeSha)
  }

  // 12. R4 m1（既有合法事件官方事後更正）：不改帳本、印出提醒、exit 0
  const seedRevised = path.join(dir, 'snap-revised.json')
  fs.writeFileSync(seedRevised, JSON.stringify([
    { ExRrightsExDividendDate: '1150803', SecuritiesCompanyCode: '9999', CashDividend: '11.66', StockDividendRatio: '0', SubscriptionRatioToNewSharesIssued: '0', SubscriptionPricePerShare: '0' },
  ]))
  const existingValidLedger = JSON.stringify({
    windows: [{ from: '2026-08-01', to: '2026-08-05', source: 'old' }],
    events: {
      9999: [{ date: '2026-08-03', cash: 11.68, stock_ratio: 0, sub_ratio: 0, sub_price: 0, kind: '除息', source: 'old' }],
    },
  }, null, 2) + '\n'
  fs.writeFileSync(ledgerPath, existingValidLedger)
  const revNoticeRes = runCli(['--seed', `${seedRevised}@2026-08-21`, '--ledger', ledgerPath])
  assert.equal(revNoticeRes.status, 0, `${revNoticeRes.stdout}${revNoticeRes.stderr}`)
  assert.match(revNoticeRes.stdout, /官方後來更正，帳本沒有改/)
  assert.match(revNoticeRes.stdout, /9999.*2026-08-03/)
  assert.match(revNoticeRes.stdout, /snap-revised\.json/)
  assert.equal(JSON.parse(fs.readFileSync(ledgerPath, 'utf8')).events['9999'][0].cash, 11.68)

  // 13. R5 m1-2：同批另有衝突時，官方後來更正清單仍必須印到 stderr，exit 1 且帳本 SHA 不變
  const seedRevAndConflict = path.join(dir, 'snap-rev-conflict.json')
  fs.writeFileSync(seedRevAndConflict, JSON.stringify([
    { ExRrightsExDividendDate: '1150803', SecuritiesCompanyCode: '9999', CashDividend: '11.66', StockDividendRatio: '0', SubscriptionRatioToNewSharesIssued: '0', SubscriptionPricePerShare: '0' },
    { ExRrightsExDividendDate: '1150819', SecuritiesCompanyCode: '9998', CashDividend: '0', StockDividendRatio: '0', SubscriptionRatioToNewSharesIssued: '0.1', SubscriptionPricePerShare: '25.5' },
  ]))
  const revConflictLedger = JSON.stringify({
    windows: [{ from: '2026-08-01', to: '2026-08-20', source: 'old' }],
    events: {
      9999: [{ date: '2026-08-03', cash: 11.68, stock_ratio: 0, sub_ratio: 0, sub_price: 0, kind: '除息', source: 'old' }],
      9998: [{ date: '2026-08-19', cash: 0, stock_ratio: 0, sub_ratio: 0.1, sub_price: 0, kind: '除權', source: 'old' }],
    },
  }, null, 2) + '\n'
  fs.writeFileSync(ledgerPath, revConflictLedger)
  const beforeRevConflictSha = shaFile(ledgerPath)
  const revConflictRes = runCli(['--seed', `${seedRevAndConflict}@2026-08-21`, '--ledger', ledgerPath])
  assert.equal(revConflictRes.status, 1, `${revConflictRes.stdout}${revConflictRes.stderr}`)
  assert.match(revConflictRes.stderr, /官方後來更正，帳本沒有改/)
  assert.match(revConflictRes.stderr, /9999.*2026-08-03/)
  assert.match(revConflictRes.stderr, /衝突/)
  assert.match(revConflictRes.stderr, /9998.*2026-08-19/)
  assert.equal(shaFile(ledgerPath), beforeRevConflictSha)

  // 14. R4 m2：重複 --seed 或 --ledger → exit 2、帳本 SHA 不變
  fs.writeFileSync(ledgerPath, initialLedger)
  const beforeDupSha = shaFile(ledgerPath)
  const dupSeedRes = runCli(['--seed', `${seedB}@2026-08-21`, '--seed', `${seedGapA}@2026-08-22`, '--ledger', ledgerPath])
  assert.equal(dupSeedRes.status, 2)
  assert.match(dupSeedRes.stderr, /同一個 --seed 後面可以接多個檔/)
  assert.equal(shaFile(ledgerPath), beforeDupSha)
  const dupLedgerRes = runCli(['--seed', `${seedB}@2026-08-21`, '--ledger', ledgerPath, '--ledger', ledgerPath])
  assert.equal(dupLedgerRes.status, 2)
  assert.match(dupLedgerRes.stderr, /--ledger 不可重複出現/)
  assert.equal(shaFile(ledgerPath), beforeDupSha)
})

test('check-ep-return-basis：sector-board/v1 股利欄碰到 null／""／"--" 必 BLOCK', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jp109-return-basis-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const run = (action) => {
    const scan = path.join(dir, 'scan.json')
    fs.writeFileSync(scan, JSON.stringify({
      schema_version: 'sector-board/v1',
      window: {
        baseline_date: '2026-08-14',
        as_of: '2026-08-21',
        session_dates: ['2026-08-17', '2026-08-18', '2026-08-19', '2026-08-20', '2026-08-21'],
      },
      source_evidence: [],
      rows: [{
        security: { stock_id: '9999', name: '假股甲', market: 'twse' },
        measures: {
          eligible: true,
          start_close: 100,
          end_close: 102,
          published_return_pct: 2,
          debug_raw_return_pct: 2,
          return_status: 'ok',
          corporate_actions: [action],
        },
      }],
    }))
    return spawnSync(process.execPath, [path.join(TOOLS, 'check-ep-return-basis.mjs'), '--scan', scan], { encoding: 'utf8' })
  }

  for (const [field, bad] of [
    ['cash_dividend', '--'],
    ['cash_dividend', ''],
    ['cash_dividend', null],
    ['stock_dividend_ratio', '--'],
    ['stock_dividend_ratio', ''],
    ['stock_dividend_ratio', null],
    ['subscription_ratio', '--'],
    ['subscription_ratio', ''],
    ['subscription_ratio', null],
  ]) {
    const action = { cash_dividend: 0, stock_dividend_ratio: 0, subscription_ratio: 0, [field]: bad }
    const res = run(action)
    assert.equal(res.status, 2, `${field}=${JSON.stringify(bad)} 應該 BLOCK：${res.stdout}${res.stderr}`)
    assert.match(`${res.stdout}${res.stderr}`, new RegExp(`sector-board/v1\\.corporate_actions.*${field}`))
  }

  // 合法純現金股利（白名單欄 undefined）應放行
  const dirOk = fs.mkdtempSync(path.join(os.tmpdir(), 'jp109-return-basis-ok-'))
  t.after(() => fs.rmSync(dirOk, { recursive: true, force: true }))
  const okScan = path.join(dirOk, 'scan.json')
  fs.writeFileSync(okScan, JSON.stringify({
    schema_version: 'sector-board/v1',
    window: {
      baseline_date: '2026-08-14',
      as_of: '2026-08-21',
      session_dates: ['2026-08-17', '2026-08-18', '2026-08-19', '2026-08-20', '2026-08-21'],
    },
    source_evidence: [],
    rows: [{
      security: { stock_id: '9999', name: '假股甲', market: 'twse' },
      measures: {
        eligible: true,
        start_close: 100,
        end_close: 102,
        published_return_pct: 4,
        debug_raw_return_pct: 2,
        return_status: 'ok',
        corporate_actions: [{ cash_dividend: 2 }],
      },
    }],
  }))
  const ok = spawnSync(process.execPath, [path.join(TOOLS, 'check-ep-return-basis.mjs'), '--scan', okScan], { encoding: 'utf8' })
  assert.equal(ok.status, 0, `${ok.stdout}${ok.stderr}`)
})

test('verify-weekly-scorecard：cash_dividend_per_share／stock_dividend_ratio 讀不懂必 FAIL', (t) => {
  const consumer = scorecardVerifierFixture(after)
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jp109-scorecard-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const archive = (id, payload) => archiveOfficialDocument({
    id, url: `fixture://${id}`, body: JSON.stringify(payload), fetchedAt: '2026-09-09 18:00:00',
  })
  const makeData = (patch) => {
    const weekly = {
      close_start: 100, close_end: 102,
      cash_dividend_per_share: 0, stock_dividend_ratio: 0,
      published_return_pct: 2, debug_raw_return_pct: 2, display_return_pct: 2, events: [],
      ...patch,
    }
    return {
      schema_version: 2,
      official_source_documents: [
        archive('twse_twt49u', { fields: ['資料日期', '股票代號', '股票名稱', '除權息前收盤價', '除權息參考價', '權值+息值', '權/息'], data: [['115年08月05日', '9997', '填充', '200.00', '190.00', '10.000000', '息']] }),
        archive('tpex_exdailyq', { tables: [{ fields: ['除權息日期', '代號', '名稱', '除權息前收盤價', '除權息參考價', '權值', '息值', '權值+息值', '權/息', '現金股利', '每仟股無償配股', '現金增資股數'], data: [] }] }),
        archive('twse_t187ap45_L', []),
        archive('twse_t187ap03_L', [{ '出表日期': '1150908', '公司代號': '9999', '普通股每股面額': '新台幣 10.0000元' }]),
      ],
      official_capital_event_scan: { twse_url: 'fixture://twse_twt49u', tpex_url: 'fixture://tpex_exdailyq', scanned_from: '2026-08-01', scanned_to: '2026-09-09', official_row_count: 1, universe_events: [] },
      episode: 'EP49',
      window: { week_start: '2026-09-02', end: '2026-09-09', week_start_label: '2026-09-02（星期三）', end_label: '2026-09-09（星期三）' },
      universe: { count: 1, version: 'fixture-v0', codes: ['9999'] },
      rows: [{
        code: '9999', name: '假股甲', status: 'hold', status_label: '續抱', discipline_marker: '追蹤',
        start_date: '2026-08-01', official_crosscheck: { status: 'match' },
        cumulative: { close_start: 100, close_end: 110, cash_dividend_per_share: 0, stock_dividend_ratio: 0, published_return_pct: 10, debug_raw_return_pct: 10, display_return_pct: 10, events: [] },
        weekly,
      }],
    }
  }
  const runCase = (patch) => {
    const data = makeData(patch)
    fs.writeFileSync(path.join(dir, 'weekly-scorecard-2026-09-09-data.json'), JSON.stringify(data))
    fs.writeFileSync(path.join(dir, 'weekly-scorecard-2026-09-09-data.csv'), 'code,name,cumulative_published_return_pct,weekly_published_return_pct,status,status_label,discipline_marker,week_start\n9999,假股甲,10.00,2.00,hold,續抱,追蹤,2026-09-02\n')
    return spawnSync(process.execPath, [consumer.verifier, '--episode', 'ep49', '--artifact-dir', dir, '--data-only'], {
      cwd: consumer.podcast, encoding: 'utf8', env: consumer.env,
    })
  }

  for (const [field, bad] of [
    ['cash_dividend_per_share', '--'],
    ['cash_dividend_per_share', ''],
    ['cash_dividend_per_share', null],
    ['stock_dividend_ratio', '--'],
    ['stock_dividend_ratio', ''],
    ['stock_dividend_ratio', null],
  ]) {
    const res = runCase({ [field]: bad })
    assert.notEqual(res.status, 0, `${field}=${JSON.stringify(bad)} 應該失敗`)
    assert.match(`${res.stdout}${res.stderr}`, new RegExp(`weekly-scorecard\\.weekly.*${field}`))
  }

  const ok = runCase({ cash_dividend_per_share: 0, stock_dividend_ratio: 0 })
  assert.equal(ok.status, 0, `${ok.stdout}${ok.stderr}`)
})

test('lib/strategy-evaluation：窗內讀不懂報錯，窗外官方佔位符不誤擋，欄名對調照樣過', () => {
  const mkTpex = (rows) => [{ request: { dataset: 'TPEX_EXRIGHT_PREPOST' }, request_sha256: 'a'.repeat(64), pinned: { value: rows } }]
  // 窗外 ETF「尚未公告」＋未來日「註4」不影響正常交易日
  const normal = parseCorporateActionRequests(mkTpex([
    { SecuritiesCompanyCode: '0050B', ExRrightsExDividendDate: '1150818', CashDividend: '尚未公告', StockDividendRatio: '0', SubscriptionRatioToNewSharesIssued: '0', SubscriptionPricePerShare: '0' },
    { SecuritiesCompanyCode: '9998', ExRrightsExDividendDate: '1150825', CashDividend: '0', StockDividendRatio: '0', SubscriptionRatioToNewSharesIssued: '0.1', SubscriptionPricePerShare: '註4' },
    { SecuritiesCompanyCode: '9999', ExRrightsExDividendDate: '1150818', CashDividend: '2.5', StockDividendRatio: '', SubscriptionRatioToNewSharesIssued: '', SubscriptionPricePerShare: '' },
  ]), '2026-08-14', '2026-08-21')
  assert.equal(normal.length, 1)
  assert.equal(normal[0].cash_dividend, 2.5)
  assert.equal(normal[0].stock_dividend_ratio, 0)

  // 窗內普通股讀不懂值必報錯
  for (const [field, bad] of [
    ['CashDividend', '--'],
    ['CashDividend', ''],
    ['CashDividend', null],
    ['SubscriptionPricePerShare', '註4'],
  ]) {
    assert.throws(() => parseCorporateActionRequests(mkTpex([{
      SecuritiesCompanyCode: '9999', ExRrightsExDividendDate: '1150818',
      CashDividend: '0', StockDividendRatio: '0', SubscriptionRatioToNewSharesIssued: '0', SubscriptionPricePerShare: '0',
      [field]: bad,
    }]), '2026-08-14', '2026-08-21'), new RegExp(`TPEx tpex_exright_prepost.*${field}`))
  }

  // TWSE TWT49UDetail 讀不懂必報錯
  assert.throws(() => parseCorporateActionRequests([
    {
      request: { dataset: 'TWSE_TWT49U_DETAIL', stock_id: '9999', event_date: '2026-08-18' },
      request_sha256: 'b'.repeat(64),
      pinned: { value: { fields: ['(每股配發現金股利)除息', 'A. 按普通股股東持股比例每千股無償配股', '按股東持股比例每千股認購', '每股認購金額'], data: [['--', '0', '0', '0']] } },
    },
  ], '2026-08-14', '2026-08-21'), /TWSE TWT49UDetail.*每股配發現金股利/)
})

test('lib/market-fetch：loadOfficialCorporateActions 窗內壞值必報錯，窗外佔位符不擋', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'jp109-market-fetch-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const libDir = path.join(root, 'tools/lib')
  const dataDir = path.join(root, 'data')
  const cacheDir = path.join(root, '.cache/official')
  fs.mkdirSync(libDir, { recursive: true })
  fs.mkdirSync(dataDir, { recursive: true })
  fs.mkdirSync(cacheDir, { recursive: true })
  for (const name of ['market-fetch.mjs', 'tpex-corporate-actions.mjs', 'calendar-date.mjs', 'sha256.mjs', 'strict-number.mjs', 'official-vm-transport.mjs', 'postclose-step-result.mjs']) {
    fs.copyFileSync(path.join(TOOLS, 'lib', name), path.join(libDir, name))
  }
  fs.copyFileSync(path.join(podcastDir, 'data/official-empty-means-zero-fields.json'), path.join(dataDir, 'official-empty-means-zero-fields.json'))
  const setCache = (key, body) => fs.writeFileSync(path.join(cacheDir, `${key}.json`), JSON.stringify(body))
  const runLoad = () => spawnSync(process.execPath, [
    '--input-type=module',
    '-e',
    "import { loadOfficialCorporateActions } from './tools/lib/market-fetch.mjs'; await loadOfficialCorporateActions('2099-01-01', '2099-01-08'); console.log('OK')",
  ], {
    cwd: root,
    env: { ...process.env, PODCAST_OFFICIAL_OFFLINE: '1' },
    encoding: 'utf8',
  })

  // 窗內 TWSE 讀不懂值必報錯
  setCache('twse_exright_20990101_20990108', {
    stat: 'OK',
    fields: ['資料日期', '股票代號', '權值+息值', '權/息', '詳細資料'],
    data: [['188年01月05日', '9999', '--', '息', '']],
  })
  setCache('tpex_exright_prepost', [])
  const twseBad = runLoad()
  assert.notEqual(twseBad.status, 0)
  assert.match(`${twseBad.stdout}${twseBad.stderr}`, /TWSE TWT49U.*權值\+息值.*"--"/)

  // 窗內 TPEx 讀不懂值必報錯
  setCache('twse_exright_20990101_20990108', { stat: '很抱歉，沒有符合條件的資料!' })
  for (const bad of ['--', '', null]) {
    setCache('tpex_exright_prepost', [{
      SecuritiesCompanyCode: '9999', ExRrightsExDividendDate: '1880105',
      CashDividend: bad, StockDividendRatio: '0', SubscriptionRatioToNewSharesIssued: '0', SubscriptionPricePerShare: '0',
    }])
    const res = runLoad()
    assert.notEqual(res.status, 0)
    assert.match(`${res.stdout}${res.stderr}`, /TPEx tpex_exright_prepost.*CashDividend/)
  }

  // 窗外 ETF「尚未公告」＋未來日「註4」不影響正常交易日
  setCache('tpex_exright_prepost', [
    { SecuritiesCompanyCode: '0050B', ExRrightsExDividendDate: '1880105', CashDividend: '尚未公告', StockDividendRatio: '0', SubscriptionRatioToNewSharesIssued: '0', SubscriptionPricePerShare: '0' },
    { SecuritiesCompanyCode: '9998', ExRrightsExDividendDate: '1880120', CashDividend: '0', StockDividendRatio: '0', SubscriptionRatioToNewSharesIssued: '0.1', SubscriptionPricePerShare: '註4' },
    { SecuritiesCompanyCode: '9999', ExRrightsExDividendDate: '1880105', CashDividend: '2.5', StockDividendRatio: '', SubscriptionRatioToNewSharesIssued: '', SubscriptionPricePerShare: '' },
  ])
  const ok = runLoad()
  assert.equal(ok.status, 0, `${ok.stdout}${ok.stderr}`)
  assert.match(ok.stdout, /OK/)

  // 帳本內 9999 列在 excluded、9998 正常：不整批停，9999 進 excluded.tpex 且 9998 照常回傳
  setCache('tpex_exright_prepost', [])
  fs.mkdirSync(path.join(root, 'data'), { recursive: true })
  fs.writeFileSync(path.join(root, 'data/tpex-corporate-actions.json'), JSON.stringify({
    windows: [{ from: '2099-01-01', to: '2099-01-08', source: 'base' }],
    events: {
      '9998': [{ date: '2099-01-06', cash: 2, stock_ratio: 0, sub_ratio: 0, sub_price: 0, kind: '除息', source: 'base' }],
    },
    excluded: [
      { stock_id: '9999', date: '2099-01-05', field: '現金增資認購價', reason: '認購率 > 0 但認購價無效：0', from: '2099-01-01', to: '2099-01-31', last: null },
    ],
    covered_from: '2099-01-01',
    covered_to: '2099-01-08',
    gaps: [],
  }))
  const partialRes = spawnSync(process.execPath, [
    '--input-type=module',
    '-e',
    "import { loadOfficialCorporateActions } from './tools/lib/market-fetch.mjs'; const r = await loadOfficialCorporateActions('2099-01-01', '2099-01-08'); console.log(JSON.stringify({ has9999: r.events.tpex.has('9999'), ex9999: r.excluded.tpex.has('9999'), ev9998: r.events.tpex.get('9998')?.[0]?.cash_dividend ?? null }))",
  ], {
    cwd: root,
    env: { ...process.env, PODCAST_OFFICIAL_OFFLINE: '1' },
    encoding: 'utf8',
  })
  assert.equal(partialRes.status, 0, `${partialRes.stdout}${partialRes.stderr}`)
  assert.deepEqual(JSON.parse(partialRes.stdout.trim()), { has9999: false, ex9999: true, ev9998: 2 })
})

test('check-market-pack：flow_primary 欄值讀不懂、breadth 桶讀不懂、昨收盤價＋收盤價欄序對調', (t) => {
  const f = projectionFixture(t, { trend: false })
  // 1. 合法包先驗證 PASS
  const check = () => spawnSync(process.execPath, [path.join(f.root, 'tools/check-market-pack.mjs'), '--pack', f.marketFile], { encoding: 'utf8' })
  const baseRes = check()
  assert.equal(baseRes.status, 0, `${baseRes.stdout}${baseRes.stderr}`)

  // 2. breadth 五桶之一改成 null / "" / "--" 必 BLOCK（不能變 0 假綠）
  for (const bad of [null, '', '--']) {
    const pack = JSON.parse(fs.readFileSync(f.marketFile, 'utf8'))
    pack.rows[0].breadth.no_comparison = bad
    writeJson(f.marketFile, pack)
    const res = check()
    assert.notEqual(res.status, 0)
    assert.match(`${res.stdout}${res.stderr}`, /market-pack\.breadth.*no_comparison/)
  }

  // 3. flow_primary 原始表欄值變成 "--" / "" / null，且欄序對調時仍正確報表名欄名
  const basePack = JSON.parse(fs.readFileSync(f.marketFile, 'utf8'))
  const ev = basePack.source_evidence.find((e) => e.endpoint === 'TWSE BFI82U')
  for (const bad of ['--', '', null]) {
    const rawPayload = {
      date: ev.returned_date,
      fields: ['買進金額', '賣出金額', '買賣差額', '單位名稱'], // 欄序對調
      data: [[bad, 500, 500, '外資及陸資(不含外資自營商)']],
    }
    const bytes = Buffer.from(JSON.stringify(rawPayload))
    const hash = sha(bytes)
    fs.writeFileSync(path.join(f.root, 'data/raw', `${hash}.json`), bytes)
    const pack = JSON.parse(fs.readFileSync(f.marketFile, 'utf8'))
    pack.rows[0].breadth.no_comparison = 0
    pack.source_evidence.find((e) => e.source_id === ev.source_id).raw_sha256 = hash
    writeJson(f.marketFile, pack)
    const res = check()
    assert.notEqual(res.status, 0)
    assert.match(`${res.stdout}${res.stderr}`, /TWSE BFI82U.*買進金額/)
  }
})

test('lib/wednesday-market-projection：quotes_end turnover 讀不懂必報錯（且不吞成 0）', (t) => {
  const f = projectionFixture(t)
  // 確認 colIndex 遇到昨收盤價＋收盤價時，不管順序都拿「收盤價」
  assert.equal(colIndex(['昨收盤價', '收盤價'], '收盤價', '收盤'), 1)
  assert.equal(colIndex(['收盤價', '昨收盤價'], '收盤價', '收盤'), 0)

  const board = JSON.parse(fs.readFileSync(f.boardFile, 'utf8'))
  const endEv = board.source_evidence.find((e) => e.role === 'quotes_end' && e.market === 'twse')
  const rawPath = path.join(f.root, 'data/raw', `${endEv.raw_sha256}.json`)
  for (const bad of ['--', '', null]) {
    const raw = JSON.parse(fs.readFileSync(rawPath, 'utf8'))
    const tbl = raw.tables.find((x) => Array.isArray(x.fields) && x.fields.includes('證券代號'))
    const tIdx = tbl.fields.indexOf('成交金額')
    tbl.data[0][tIdx] = bad
    const bytes = Buffer.from(JSON.stringify(raw))
    const hash = sha(bytes)
    fs.writeFileSync(path.join(f.root, 'data/raw', `${hash}.json`), bytes)
    const nextBoard = JSON.parse(fs.readFileSync(f.boardFile, 'utf8'))
    nextBoard.source_evidence.find((e) => e.source_id === endEv.source_id).raw_sha256 = hash
    nextBoard.rows[0].measures.turnover_ntd = 0
    writeJson(f.boardFile, nextBoard)
    const res = resolveWednesdayMarketProjection({ contract: f.contract, podcastDir: f.root })
    assert.notEqual(res.status, 'PASS')
    assert.match(res.issues.join('\n'), /twse quotes_end.*成交金額/)
  }
})

test('collect-market-pack：BFI82U／TPEx insti／FMTQIK／highlight／dailyQuotes 讀不懂必失敗，欄序對調放行', (t) => {
  const runCollector = (mutate) => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'jp109-collect-'))
    t.after(() => fs.rmSync(root, { recursive: true, force: true }))
    const podcast = path.join(root, 'podcast')
    const toolsDir = path.join(podcast, 'tools')
    const libDir = path.join(toolsDir, 'lib')
    const dataDir = path.join(podcast, 'data')
    const cacheDir = path.join(podcast, '.cache/official')
    fs.mkdirSync(libDir, { recursive: true })
    fs.mkdirSync(dataDir, { recursive: true })
    fs.mkdirSync(cacheDir, { recursive: true })
    fs.copyFileSync(path.join(TOOLS, 'collect-market-pack.mjs'), path.join(toolsDir, 'collect-market-pack.mjs'))
    for (const name of fs.readdirSync(path.join(TOOLS, 'lib')).filter((x) => /\.(?:mjs|json)$/u.test(x) && !x.endsWith('.test.mjs'))) {
      fs.copyFileSync(path.join(TOOLS, 'lib', name), path.join(libDir, name))
    }
    fs.copyFileSync(path.join(podcastDir, 'data/ordinary-share-rule.json'), path.join(dataDir, 'ordinary-share-rule.json'))
    fs.copyFileSync(path.join(podcastDir, 'data/official-empty-means-zero-fields.json'), path.join(dataDir, 'official-empty-means-zero-fields.json'))
    const cache = (name, val) => fs.writeFileSync(path.join(cacheDir, `${name}.json`), JSON.stringify(val))
    const d = '20260817'
    const roc = '115/08/17'
    const t86Fields = ['證券代號', '外陸資買進股數(不含外資自營商)', '外陸資賣出股數(不含外資自營商)', '外資自營商買進股數', '外資自營商賣出股數', '投信買進股數', '投信賣出股數', '自營商買進股數(自行買賣)', '自營商賣出股數(自行買賣)', '自營商買進股數(避險)', '自營商賣出股數(避險)']
    const tpexDetailFields = ['代號', '名稱', ...Array(7).fill(['買進股數', '賣出股數', '買賣超股數']).flat(), '三大法人買賣超股數合計']
    const files = {
      tpex_master: [{ SecuritiesCompanyCode: '9996', SecuritiesIndustryCode: '01' }],
      [`mi_${d}`]: {
        stat: 'OK',
        tables: [
          { title: '價格指數(臺灣證券交易所)', fields: ['指數', '收盤指數', '漲跌(+/-)', '漲跌點數'], data: [['發行量加權股價指數', '25000', '+', '10']] },
          { title: '漲跌證券數合計', fields: ['類型', '股票'], data: [['上漲(漲停)', '1(0)'], ['下跌(跌停)', '0(0)'], ['持平', '0'], ['未成交', '0'], ['無比價', '0']] },
          { title: '每日收盤行情', fields: ['證券代號', '昨收盤價', '收盤價', '成交股數', '成交金額'], data: [['9996', '99', '100', '100', '10000']] },
        ],
      },
      [`fmtqik_${d}`]: { stat: 'OK', fields: ['日期', '成交金額', '發行量加權股價指數'], data: [[roc, '1000000', '25000']] },
      [`bfi_${d}`]: { stat: 'OK', date: d, fields: ['賣出金額', '單位名稱', '買進金額', '買賣差額'], data: [['500', '外資及陸資(不含外資自營商)', '1000', '500']] },
      [`t86_${d}`]: { stat: 'OK', fields: t86Fields, data: [['9996', '10', '4', '1', '1', '3', '1', '2', '1', '1', '1']] },
      [`tpex_hl_${d}`]: { tables: [{ fields: ['上櫃家數', '上漲家數', '下跌家數', '平盤家數', '未成交(含暫停交易)家數', '收市指數', '指數漲跌', '本日總成交值(佰萬元)', '漲停家數', '跌停家數'], data: [['1', '1', '0', '0', '0', '250', '1', '10', '0', '0']] }] },
      [`tpex_q_${d}`]: { tables: [{ fields: ['代號', '昨收盤價', '收盤', '漲跌', '成交股數', '成交金額'], data: [['9996', '99', '100', '1', '100', '10000']] }] },
      [`tpex_index_${d}`]: { tables: [{ title: '日成交量值指數', fields: ['日期', '櫃買指數'], data: [[roc, '250']] }] },
      [`tpex_insti_${d}`]: { date: d, tables: [{ fields: ['賣出金額', '買進金額', '單位名稱', '買賣超(元)'], data: [['500', '1000', '外資及陸資(不含自營商)', '500']] }] },
      [`tpex_detail_${d}`]: { tables: [{ title: '三大法人買賣明細', fields: tpexDetailFields, data: [['9996', '測試', '10', '4', '6', '1', '1', '0', '11', '5', '6', '3', '1', '2', '2', '1', '1', '1', '1', '0', '3', '2', '1', '9']] }] },
    }
    if (mutate) mutate(files, d, roc)
    for (const [k, v] of Object.entries(files)) cache(k, v)
    return spawnSync(process.execPath, [path.join(toolsDir, 'collect-market-pack.mjs'), '--episode', 'ep85', '--sessions', '2026-08-17', '--baseline', '2026-08-14', '--out', path.join(podcast, 'ep85')], {
      cwd: podcast, env: { ...process.env, PODCAST_OFFICIAL_OFFLINE: '1' }, encoding: 'utf8',
    })
  }

  // 正常純現金股利（T86 欄序對調 + 昨收盤價與收盤價並存 + BFI/TPEx insti 欄序對調）→ 必須成功
  const ok = runCollector()
  assert.equal(ok.status, 0, `${ok.stdout}${ok.stderr}`)

  // 各處讀不懂的值必失敗並指明表名與欄名
  const cases = [
    [(f, d) => { f[`mi_${d}`].tables[0].data[0][3] = '--' }, /TWSE MI_INDEX.*漲跌點數/],
    [(f, d) => { f[`mi_${d}`].tables[0].data[0][3] = '' }, /TWSE MI_INDEX.*漲跌點數/],
    [(f, d) => { f[`mi_${d}`].tables[0].data[0][3] = null }, /TWSE MI_INDEX.*漲跌點數/],
    [(f, d) => { f[`mi_${d}`].tables[0].data[0][3] = '註4' }, /TWSE MI_INDEX.*漲跌點數/],
    [(f, d) => { f[`mi_${d}`].tables[0].data[0][2] = 'X' }, /TWSE MI_INDEX.*漲跌\(\+\/-\).*無法辨識/],
    [(f, d) => { f[`mi_${d}`].tables[0].data[0][2] = '' }, /TWSE MI_INDEX.*漲跌\(\+\/-\).*無法辨識/],
    [(f, d) => { f[`bfi_${d}`].data[0][2] = '--' }, /TWSE BFI82U.*買進金額/],
    [(f, d) => { f[`bfi_${d}`].data[0][2] = '' }, /TWSE BFI82U.*買進金額/],
    [(f, d) => { f[`bfi_${d}`].data[0][2] = null }, /TWSE BFI82U.*買進金額/],
    [(f, d) => { delete f[`bfi_${d}`].fields }, /缺 fields 表頭/],
    [(f, d) => { f[`t86_${d}`].data[0][1] = '--' }, /TWSE T86.*外陸資買進股數/],
    // Minor 1：T86 證券代號移到末欄，且買進股數為 '--' → 仍必須報錯，不可 matched_rows=0
    [(f, d) => {
      const t = f[`t86_${d}`]
      t.fields = [...t.fields.slice(1), t.fields[0]]
      t.data = [[...t.data[0].slice(1), t.data[0][0]]]
      t.data[0][0] = '--'
    }, /TWSE T86.*外陸資買進股數/],
    [(f, d) => { f[`fmtqik_${d}`].data[0][1] = '--' }, /TWSE FMTQIK.*成交金額/],
    [(f, d) => { f[`tpex_hl_${d}`].tables[0].data[0][7] = null }, /TPEx highlight.*本日總成交值/],
    [(f, d) => { f[`tpex_hl_${d}`].tables[0].data[0][6] = '--' }, /TPEx highlight.*指數漲跌/],
    [(f, d) => { f[`tpex_q_${d}`].tables[0].data[0][4] = '--' }, /TPEx dailyQuotes.*成交股數/],
    [(f, d) => { f[`tpex_insti_${d}`].tables[0].data[0][1] = '' }, /TPEx insti\/summary.*買進金額/],
    [(f, d) => { delete f[`tpex_insti_${d}`].tables[0].fields }, /缺 fields 表頭/],
  ]
  for (const [mut, re] of cases) {
    const res = runCollector(mut)
    assert.notEqual(res.status, 0, `應失敗：${re}`)
    assert.match(`${res.stdout}${res.stderr}`, re)
  }
  // R2 m3：check-market-pack 正式 raw 缺指數列／缺 TPEx 指數漲跌欄／認不得符號一律報錯
  const fIdx = projectionFixture(t, { trend: false })
  const checkIdx = () => spawnSync(process.execPath, [path.join(fIdx.root, 'tools/check-market-pack.mjs'), '--pack', fIdx.marketFile], { encoding: 'utf8' })
  const writeRaw = (market, payload) => {
    const pack = JSON.parse(fs.readFileSync(fIdx.marketFile, 'utf8'))
    const ev = pack.source_evidence.find((e) => e.market === market && e.role === 'index_primary')
    const bytes = Buffer.from(JSON.stringify(payload))
    const hash = sha(bytes)
    fs.writeFileSync(path.join(fIdx.root, 'data/raw', `${hash}.json`), bytes)
    ev.raw_sha256 = hash
    writeJson(fIdx.marketFile, pack)
  }
  writeRaw('twse', { tables: [{ title: '價格指數(臺灣證券交易所)', fields: ['指數', '收盤指數', '漲跌(+/-)', '漲跌點數'], data: [['發行量加權股價指數', '25000', 'X', '10']] }] })
  assert.match(`${checkIdx().stdout}${checkIdx().stderr}`, /漲跌\(\+\/-\).*無法辨識/)
  writeRaw('twse', { tables: [{ title: '價格指數(臺灣證券交易所)', fields: ['指數', '收盤指數', '漲跌(+/-)', '漲跌點數'], data: [] }] })
  assert.match(`${checkIdx().stdout}${checkIdx().stderr}`, /缺 TWSE 價格指數／發行量加權股價指數列/)
  writeRaw('tpex', { tables: [{ fields: ['收市指數'], data: [['250']] }] })
  assert.match(`${checkIdx().stdout}${checkIdx().stderr}`, /欄名找不到：指數漲跌/)
  // R3 m4：正式原表整個沒有 tables 也必須報錯
  writeRaw('twse', { date: '20261014', market: 'twse', role: 'index_primary' })
  assert.notEqual(checkIdx().status, 0)
  assert.match(`${checkIdx().stdout}${checkIdx().stderr}`, /缺 TWSE 價格指數/)
  writeRaw('tpex', { date: '20261014', market: 'tpex', role: 'index_primary' })
  assert.notEqual(checkIdx().status, 0)
  assert.match(`${checkIdx().stdout}${checkIdx().stderr}`, /缺 TPEx highlight/)
  // R4 m3：原件整份為 JSON falsy 值（null / false / 0 / ""）仍必須報錯
  for (const falsyPayload of [null, false, 0, '']) {
    writeRaw('twse', falsyPayload)
    const rTwse = checkIdx()
    assert.notEqual(rTwse.status, 0, `TWSE falsy ${JSON.stringify(falsyPayload)} 應失敗`)
    assert.match(`${rTwse.stdout}${rTwse.stderr}`, /缺 TWSE 價格指數/)
    writeRaw('tpex', falsyPayload)
    const rTpex = checkIdx()
    assert.notEqual(rTpex.status, 0, `TPEx falsy ${JSON.stringify(falsyPayload)} 應失敗`)
    assert.match(`${rTpex.stdout}${rTpex.stderr}`, /缺 TPEx highlight/)
  }
})

test('R1 綜合回歸：Major 1（缺欄／現增認購價）、Major 2（跨流程合法空欄）、Major 4（對帳單事件 null／close_end null）、Major 5（weekly scan）、Minor 2（TPEx 收盤價）', async (t) => {
  // Major 1 + R2 m1：TWT49UDetail 缺欄與短列皆必丟錯；認購率 > 0 但認購價留空或 0 必丟錯
  assert.throws(() => parseTwseDetailNumber({}, '每股認購金額'), /缺欄或資料列短缺「每股認購金額」/)
  assert.throws(() => parseTwseDetailNumber({ 每股認購金額: undefined }, '每股認購金額'), /缺欄或資料列短缺「每股認購金額」/)
  assert.throws(() => adjustedTotalReturnPct(100, 100, [{ date: '2026-08-18', subscription_ratio: 0.1, subscription_price: 0 }]), /subscription_price.*認購率 > 0/)
  assert.throws(() => parseCorporateActionRequests([{
    request: { dataset: 'TWSE_TWT49U_DETAIL', stock_id: '9999', event_date: '2026-08-18' },
    request_sha256: 'a'.repeat(64),
    pinned: { value: { fields: ['(每股配發現金股利)除息', 'A. 按普通股股東持股比例每千股無償配股', '按股東持股比例每千股認購', '每股認購金額'], data: [['0', '0', '100 股', '']] } },
  }], '2026-08-14', '2026-08-21'), /subscription_price.*認購率 > 0/)
  assert.throws(() => parseCorporateActionRequests([{
    request: { dataset: 'TWSE_TWT49U_DETAIL', stock_id: '9999', event_date: '2026-08-18' },
    request_sha256: 'b'.repeat(64),
    pinned: { value: { fields: ['(每股配發現金股利)除息', 'A. 按普通股股東持股比例每千股無償配股', '按股東持股比例每千股認購', '每股認購金額'], data: [['0', '0']] } },
  }], '2026-08-14', '2026-08-21'), /缺欄或資料列短缺「按股東持股比例每千股認購」/)

  // Major 2：同一份純現金股利空欄 TPEx 列跨 check-ma20-coverage 與 collect-reveal-scan 皆放行
  const { collectCorporateActions } = await import('./collect-reveal-scan.mjs')
  const cashOnlyTpex = [{
    SecuritiesCompanyCode: '9998',
    ExRrightsExDividendDate: '1150728',
    CashDividend: '2.5',
    StockDividendRatio: '',
    SubscriptionRatioToNewSharesIssued: '',
    SubscriptionPricePerShare: '',
  }]
  const revRes = await collectCorporateActions({
    priceWindow: { start: '2026-07-27', end: '2026-07-28' },
    codes: ['9998'],
    fetcher: async (url) => ({
      json: url.includes('TWT49U?') ? { stat: '很抱歉，沒有符合條件的資料!' } : [{ SecuritiesCompanyCode: '9998', ExRrightsExDividendDate: '1150727', CashDividend: '0', StockDividendRatio: '0', SubscriptionRatioToNewSharesIssued: '0', SubscriptionPricePerShare: '0' }, ...cashOnlyTpex],
      raw_sha256: '7'.repeat(64),
    }),
  })
  assert.equal(revRes.actions.length, 1)
  assert.equal(revRes.actions[0].cash_dividend, 2.5)
  assert.equal(revRes.actions[0].stock_dividend_ratio, 0)

  const crypto = await import('node:crypto')
  const maDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jp109-ma20-'))
  t.after(() => fs.rmSync(maDir, { recursive: true, force: true }))
  const shaFile = (p) => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex')
  const twseP = path.join(maDir, 'twse.json')
  const tpexP = path.join(maDir, 'tpex.json')
  const ledP = path.join(maDir, 'ledger.json')
  const scanP = path.join(maDir, 'scan.json')
  fs.writeFileSync(twseP, JSON.stringify({ stat: '很抱歉，沒有符合條件的資料!', strDate: '20260727', endDate: '20260728', data: [] }))
  fs.writeFileSync(tpexP, JSON.stringify(cashOnlyTpex))
  fs.writeFileSync(ledP, JSON.stringify({ covered_from: '2026-07-27', covered_to: '2026-07-28', gaps: [], windows: [{ from: '2026-07-27', to: '2026-07-28', source: 'fixture' }], events: {} }))
  fs.writeFileSync(scanP, JSON.stringify({
    metadata: { corporate_action_coverage: { requested_from: '2026-07-27', requested_to: '2026-07-28', tpex_live_from: '2026-07-28', tpex_live_to: '2026-07-28', tpex_ledger_from: '2026-07-27', tpex_ledger_to: '2026-07-28' } },
    sources: [
      { source: 'TWSE historical ex-right/ex-dividend', url: 'https://www.twse.com.tw/rwd/zh/exRight/TWT49U?startDate=20260727&endDate=20260728&response=json', cache: twseP, sha256: shaFile(twseP) },
      { source: 'TPEx ex-right/ex-dividend', url: 'https://www.tpex.org.tw/openapi/v1/tpex_exright_prepost', cache: tpexP, sha256: shaFile(tpexP) },
    ],
    rows: [{ stock_id: '9998', name: '假股乙', market: '上櫃', price: { ma20: 100, end_close: 101, ma20_adjust_verified: true, ma20_dates: ['2026-07-27(Mon)', '2026-07-28(Tue)'], ma20_dividends_in_window: [{ date: '2026-07-28', cash: 2.5 }] } }],
  }))
  const maRes = spawnSync(process.execPath, [path.join(TOOLS, 'check-ma20-coverage.mjs'), 'ep99', '--scan', scanP, '--calendar', ledP], { encoding: 'utf8' })
  assert.equal(maRes.status, 0, `${maRes.stdout}${maRes.stderr}`)
  assert.match(maRes.stdout, /PASS:/)

  // Major 4：verify-weekly-scorecard event.stock_dividend_ratio=null 與 close_end=null 必 FAIL
  const consumer = scorecardVerifierFixture(after)
  const scDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jp109-sc-m4-'))
  t.after(() => fs.rmSync(scDir, { recursive: true, force: true }))
  const archive = (id, payload) => archiveOfficialDocument({ id, url: `fixture://${id}`, body: JSON.stringify(payload), fetchedAt: '2026-09-09 18:00:00' })
  const runSc = (mutate) => {
    const data = {
      schema_version: 2,
      official_source_documents: [
        archive('twse_twt49u', { fields: ['資料日期', '股票代號', '股票名稱', '除權息前收盤價', '除權息參考價', '權值+息值', '權/息'], data: [['115年08月05日', '9997', '填充', '200.00', '190.00', '10.000000', '息']] }),
        archive('tpex_exdailyq', { tables: [{ fields: ['除權息日期', '代號', '名稱', '除權息前收盤價', '除權息參考價', '權值', '息值', '權值+息值', '權/息', '現金股利', '每仟股無償配股', '現金增資股數'], data: [] }] }),
        archive('twse_t187ap45_L', []),
        archive('twse_t187ap03_L', [{ '出表日期': '1150908', '公司代號': '9999', '普通股每股面額': '新台幣 10.0000元' }]),
      ],
      official_capital_event_scan: { twse_url: 'fixture://twse_twt49u', tpex_url: 'fixture://tpex_exdailyq', scanned_from: '2026-08-01', scanned_to: '2026-09-09', official_row_count: 1, universe_events: [] },
      episode: 'EP49',
      window: { week_start: '2026-09-02', end: '2026-09-09', week_start_label: '2026-09-02（星期三）', end_label: '2026-09-09（星期三）' },
      universe: { count: 1, version: 'fixture-v0', codes: ['9999'] },
      rows: [{
        code: '9999', name: '假股甲', status: 'hold', status_label: '續抱', discipline_marker: '追蹤',
        start_date: '2026-08-01', official_crosscheck: { status: 'match' },
        cumulative: { close_start: 100, close_end: 110, cash_dividend_per_share: 0, stock_dividend_ratio: 0, published_return_pct: 10, debug_raw_return_pct: 10, display_return_pct: 10, events: [] },
        weekly: { close_start: 100, close_end: 102, cash_dividend_per_share: 0, stock_dividend_ratio: 0, published_return_pct: 2, debug_raw_return_pct: 2, display_return_pct: 2, events: [] },
      }],
    }
    mutate(data)
    fs.writeFileSync(path.join(scDir, 'weekly-scorecard-2026-09-09-data.json'), JSON.stringify(data))
    fs.writeFileSync(path.join(scDir, 'weekly-scorecard-2026-09-09-data.csv'), `code,name,cumulative_published_return_pct,weekly_published_return_pct,status,status_label,discipline_marker,week_start\n9999,假股甲,${data.rows[0].cumulative.display_return_pct.toFixed(2)},${data.rows[0].weekly.display_return_pct.toFixed(2)},hold,續抱,追蹤,2026-09-02\n`)
    return spawnSync(process.execPath, [consumer.verifier, '--episode', 'ep49', '--artifact-dir', scDir, '--data-only'], { cwd: consumer.podcast, encoding: 'utf8', env: consumer.env })
  }
  const evNull = runSc((d) => {
    d.official_source_documents[0] = archive('twse_twt49u', {
      fields: ['資料日期', '股票代號', '股票名稱', '除權息前收盤價', '除權息參考價', '權值+息值', '權/息'],
      data: [
        ['115年08月05日', '9997', '填充', '200.00', '190.00', '10.000000', '息'],
        ['115年09月04日', '9999', '假股甲', '100.00', '98.00', '2.000000', '息'],
      ],
    })
    d.official_capital_event_scan.official_row_count = 2
    d.official_capital_event_scan.universe_events = [{ code: '9999', event_date: '2026-09-04', kind: '息', dataset: 'TWSE TWT49U 除權除息計算結果表官方抽核' }]
    d.rows[0].cumulative.events = [{
      date: '2026-09-04', date_label: '2026-09-04（星期五）', type_label: '除息',
      cash_dividend_per_share: 2, stock_dividend_ratio: 0,
      official_prior_close: 100, official_reference_price: 98, official_rights_and_dividend_value: 2, official_event_kind: '息',
      amount_source: 'TWSE TWT49U 除權除息計算結果表官方抽核',
    }]
    d.rows[0].cumulative.cash_dividend_per_share = 2
    d.rows[0].cumulative.published_return_pct = 12
    d.rows[0].cumulative.display_return_pct = 12
    d.rows[0].weekly.events = [{
      date: '2026-09-04', date_label: '2026-09-04（星期五）', type_label: '除息',
      cash_dividend_per_share: 2, stock_dividend_ratio: null,
      official_prior_close: 100, official_reference_price: 98, official_rights_and_dividend_value: 2, official_event_kind: '息',
      amount_source: 'TWSE TWT49U 除權除息計算結果表官方抽核',
    }]
    d.rows[0].weekly.cash_dividend_per_share = 2
    d.rows[0].weekly.published_return_pct = 4
    d.rows[0].weekly.display_return_pct = 4
  })
  assert.notEqual(evNull.status, 0)
  assert.match(`${evNull.stdout}${evNull.stderr}`, /weekly-scorecard\.weekly\.events.*stock_dividend_ratio/)

  const endNull = runSc((d) => {
    d.rows[0].weekly.close_end = null
    d.rows[0].weekly.published_return_pct = -100
    d.rows[0].weekly.debug_raw_return_pct = -100
    d.rows[0].weekly.display_return_pct = -100
  })
  assert.notEqual(endNull.status, 0)
  assert.match(`${endNull.stdout}${endNull.stderr}`, /weekly-scorecard\.weekly.*close_end/)

  // Major 5：check-ep-return-basis --mode weekly 的一般 scan 不得把 stock_dividend_ratio="--" 當 0
  const wkDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jp109-wk-m5-'))
  t.after(() => fs.rmSync(wkDir, { recursive: true, force: true }))
  for (const bad of ['--', '', null]) {
    const p = path.join(wkDir, 'weekly.json')
    fs.writeFileSync(p, JSON.stringify({
      rows: [{
        id: '9999', name: '假股甲',
        published_return_pct: 4, debug_raw_return_pct: 2,
        return_basis: 'total_return_adjusted', return_status: 'ok',
        corporate_action_flag: true, corporate_action_types: ['cash_dividend'],
        adjustment_method: 'event_total_return',
        cash_dividend_per_share: 2, stock_dividend_ratio: bad,
        close_start: 100, close_end: 102,
        resolved_end: '2026-08-21', trading_days_used: 5, source_trace: [],
      }],
    }))
    const res = spawnSync(process.execPath, [path.join(TOOLS, 'check-ep-return-basis.mjs'), '--scan', p, '--mode', 'weekly'], { encoding: 'utf8' })
    assert.equal(res.status, 2, `weekly scan stock_dividend_ratio=${JSON.stringify(bad)} 應該 BLOCK`)
    assert.match(`${res.stdout}${res.stderr}`, /return-basis-scan.*stock_dividend_ratio/)
  }

  // R2 m2：close_end=null、published_return_pct=null 必 BLOCK；subscription_ratio=null 正常放行
  const runWeekly = (override) => {
    const p = path.join(wkDir, 'weekly-m2.json')
    fs.writeFileSync(p, JSON.stringify({
      rows: [{
        id: '9999', name: '假股甲',
        published_return_pct: 4, debug_raw_return_pct: 2,
        return_basis: 'total_return_adjusted', return_status: 'ok',
        corporate_action_flag: true, corporate_action_types: ['cash_dividend'],
        adjustment_method: 'event_total_return',
        cash_dividend_per_share: 2, stock_dividend_ratio: 0, subscription_ratio: null,
        close_start: 100, close_end: 102,
        resolved_end: '2026-08-21', trading_days_used: 5, source_trace: [],
        ...override,
      }],
    }))
    return spawnSync(process.execPath, [path.join(TOOLS, 'check-ep-return-basis.mjs'), '--scan', p, '--mode', 'weekly'], { encoding: 'utf8' })
  }
  const subNullOk = runWeekly({})
  assert.equal(subNullOk.status, 0, `${subNullOk.stdout}${subNullOk.stderr}`)
  const wkEndNull = runWeekly({ close_end: null })
  assert.equal(wkEndNull.status, 2)
  assert.match(`${wkEndNull.stdout}${wkEndNull.stderr}`, /close_end.*不得跳過還原公式驗算/)
  const wkPubNull = runWeekly({ published_return_pct: null })
  assert.equal(wkPubNull.status, 2)
  assert.match(`${wkPubNull.stdout}${wkPubNull.stderr}`, /published_return_pct.*不得跳過還原公式驗算/)
  // R3 m3：無公司行動、含現增、多事件列的非法端點與報酬也必須 BLOCK；blocked 列維持 BLOCK
  for (const override of [
    { corporate_action_flag: false, corporate_action_types: [], adjustment_method: 'none', return_basis: 'raw_no_action', close_end: null },
    { corporate_action_flag: false, corporate_action_types: [], adjustment_method: 'none', return_basis: 'raw_no_action', published_return_pct: null },
    { corporate_action_types: ['subscription'], subscription_ratio: 0.1, close_end: null },
    { corporate_action_types: ['cash_dividend', 'stock_dividend'], close_end: '--' },
  ]) {
    const r = runWeekly(override)
    assert.equal(r.status, 2, `預期 BLOCK：${JSON.stringify(override)}`)
  }
  const blockedRow = runWeekly({ return_status: 'blocked', close_end: null, published_return_pct: null })
  assert.equal(blockedRow.status, 2)
  assert.match(`${blockedRow.stdout}${blockedRow.stderr}`, /return_status=blocked/)

  // Minor 2 + R2 m4：parseTpexDay 與 strategy-evaluation fieldIndex 只收完整欄名
  const tpexOk = parseTpexDay({ date: '20260821', stat: 'ok', tables: [{ title: '上櫃股票行情', fields: ['代號', '名稱', '收盤價'], data: [['9998', '假股乙', '500']] }] }, '2026-08-21')
  assert.equal(tpexOk.quotes['9998'].close, 500)
  assert.throws(() => parseTpexDay({ date: '20260821', stat: 'ok', tables: [{ title: '上櫃股票行情', fields: ['代號', '名稱', '昨收盤價'], data: [['9998', '假股乙', '500']] }] }, '2026-08-21'), /欄名找不到：收盤/)
  assert.throws(() => fieldIndex(['昨收盤價', '開盤價'], ['收盤', '收盤價'], 'TPEX_DAILY_QUOTES'), /TPEX_DAILY_QUOTES 欄名找不到：收盤\/收盤價/)
  assert.equal(fieldIndex(['昨收盤價', '收盤價'], ['收盤', '收盤價'], 'TPEX_DAILY_QUOTES'), 1)
})
