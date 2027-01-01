import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import test from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'

import {
  getOfficialEmptyMeansZeroFields,
  getOfficialNumberPatterns,
  parseOfficialNumber,
  parseTwseSignedPoints,
} from './strict-number.mjs'
import { colIndex } from './market-fetch.mjs'

test('parseOfficialNumber：真的 0 與合法數字原樣解析', () => {
  assert.equal(parseOfficialNumber(0, { table: 'TWSE BFI82U', field: '買進金額' }), 0)
  assert.equal(parseOfficialNumber('0', { table: 'TWSE BFI82U', field: '買進金額' }), 0)
  assert.equal(parseOfficialNumber('0.00', { table: 'TPEx tpex_exright_prepost', field: 'CashDividend' }), 0)
  assert.equal(parseOfficialNumber('0.00000000', { table: 'TPEx tpex_exright_prepost', field: 'StockDividendRatio' }), 0)
  assert.equal(parseOfficialNumber('1,234,567', { table: 'TWSE FMTQIK', field: '成交金額' }), 1234567)
  assert.equal(parseOfficialNumber('-12.5', { table: 'TWSE BFI82U', field: '買賣差額' }), -12.5)
  assert.equal(parseOfficialNumber('0 元／股', { table: 'TWSE TWT49UDetail', field: '(每股配發現金股利)除息', allowUnitSuffix: true }), 0)
  assert.equal(parseOfficialNumber('1,217 元／股', { table: 'TWSE TWT49UDetail', field: '每股認購金額', allowUnitSuffix: true }), 1217)
  assert.equal(parseOfficialNumber('98.92674000 股', { table: 'TWSE TWT49UDetail', field: '按股東持股比例每千股認購', allowUnitSuffix: true }), 98.92674)
  assert.equal(parseOfficialNumber(0, { table: 'weekly-scorecard.weekly', field: 'cash_dividend_per_share', strictNumericType: true }), 0)
})

test('parseOfficialNumber：白名單欄位留空／undefined 回 0，且每筆都有理由', () => {
  const entries = Object.entries(getOfficialEmptyMeansZeroFields())
  assert.ok(entries.length >= 6)
  for (const [key, spec] of entries) {
    assert.ok(typeof spec.reason === 'string' && spec.reason.trim().length > 0, `${key} 缺理由`)
  }
  assert.equal(parseOfficialNumber('', { table: 'TPEx tpex_exright_prepost', field: 'StockDividendRatio' }), 0)
  assert.equal(parseOfficialNumber('   ', { table: 'TPEx tpex_exright_prepost', field: 'SubscriptionRatioToNewSharesIssued' }), 0)
  assert.equal(parseOfficialNumber('', { table: 'TWSE TWT49UDetail', field: 'A. 按普通股股東持股比例每千股無償配股', allowUnitSuffix: true }), 0)
  assert.equal(parseOfficialNumber(undefined, { table: 'sector-board/v1.corporate_actions', field: 'stock_dividend_ratio', strictNumericType: true }), 0)
  assert.equal(parseOfficialNumber(undefined, { table: 'corporate_action_event', field: 'subscription_price', strictNumericType: true }), 0)
  // m1：官方原表的列缺欄（undefined）必須報錯，不可再當成合法留空
  assert.throws(
    () => parseOfficialNumber(undefined, { table: 'TPEx tpex_exright_prepost', field: 'StockDividendRatio' }),
    /TPEx tpex_exright_prepost.*StockDividendRatio.*undefined/,
  )
  assert.throws(
    () => parseOfficialNumber(undefined, { table: 'TPEx tpex_exright_prepost', field: 'SubscriptionPricePerShare' }),
    /TPEx tpex_exright_prepost.*SubscriptionPricePerShare.*undefined/,
  )
  assert.throws(
    () => parseOfficialNumber(undefined, { table: 'TWSE TWT49UDetail', field: '每股認購金額', allowUnitSuffix: true }),
    /TWSE TWT49UDetail.*每股認購金額.*undefined/,
  )
})

test('getOfficialEmptyMeansZeroFields 與 getOfficialNumberPatterns：與共用 JSON 完全一致且不含 \\d', () => {
  const sharedPath = fileURLToPath(new URL('../../data/official-empty-means-zero-fields.json', import.meta.url))
  const shared = JSON.parse(fs.readFileSync(sharedPath, 'utf8'))
  assert.equal(shared.schema_version, 1)
  assert.deepEqual(getOfficialEmptyMeansZeroFields(), shared.fields)
  assert.ok(shared.number_patterns && typeof shared.number_patterns === 'object')
  assert.equal(typeof shared.number_patterns.plain, 'string')
  assert.equal(typeof shared.number_patterns.with_unit, 'string')
  assert.ok(!shared.number_patterns.plain.includes('\\d'), 'plain regex 須用 [0-9] 不用 \\d')
  assert.ok(!shared.number_patterns.with_unit.includes('\\d'), 'with_unit regex 須用 [0-9] 不用 \\d')
  const patterns = getOfficialNumberPatterns()
  assert.equal(patterns.plain.source, shared.number_patterns.plain)
  assert.equal(patterns.with_unit.source, shared.number_patterns.with_unit)
})

test('parseOfficialNumber：全形數字一律拒絕', () => {
  assert.throws(
    () => parseOfficialNumber('１２.５', { table: 'TWSE T86', field: '外資' }),
    /TWSE T86.*外資/,
  )
  assert.throws(
    () => parseOfficialNumber('１２.５ 元／股', { table: 'TWSE TWT49UDetail', field: '每股認購金額', allowUnitSuffix: true }),
    /TWSE TWT49UDetail.*每股認購金額/,
  )
  assert.throws(
    () => parseOfficialNumber('１,２３４', { table: 'TWSE FMTQIK', field: '成交金額' }),
    /TWSE FMTQIK.*成交金額/,
  )
})

test('parseOfficialNumber：白名單欄位碰到 null／--／註4／尚未公告 仍必須報錯', () => {
  for (const bad of [null, '--', '---', '尚未公告', '註4', 'N/A', true, false, NaN, Infinity, -Infinity]) {
    assert.throws(
      () => parseOfficialNumber(bad, { table: 'TPEx tpex_exright_prepost', field: 'StockDividendRatio' }),
      /TPEx tpex_exright_prepost.*StockDividendRatio/,
    )
  }
  // allowUnitSuffix 絕不可從「註4」抓出 4
  assert.throws(
    () => parseOfficialNumber('註4', { table: 'TWSE TWT49UDetail', field: '每股認購金額', allowUnitSuffix: true }),
    /TWSE TWT49UDetail.*每股認購金額.*"註4"/,
  )
  // strictNumericType 對字串「""」「"0"」「"--"」一律報錯
  for (const bad of ['', '0', '--', null]) {
    assert.throws(
      () => parseOfficialNumber(bad, { table: 'sector-board/v1.corporate_actions', field: 'stock_dividend_ratio', strictNumericType: true }),
      /sector-board\/v1\.corporate_actions.*stock_dividend_ratio/,
    )
  }
})

test('parseOfficialNumber：未列白名單的欄位碰到空字串／--／null／文字必報表名、欄名與原值', () => {
  for (const bad of ['', '   ', '--', '---', null, undefined, '尚未公告', '註4', true, NaN, {}]) {
    assert.throws(
      () => parseOfficialNumber(bad, { table: 'TWSE BFI82U', field: '買進金額' }),
      (error) => {
        assert.match(error.message, /表「TWSE BFI82U」/)
        assert.match(error.message, /欄「買進金額」/)
        return true
      },
    )
  }
  assert.throws(
    () => parseOfficialNumber('--', { table: 'TPEx tpex_exright_prepost', field: 'CashDividend' }),
    /表「TPEx tpex_exright_prepost」欄「CashDividend」.*"--"/,
  )
  assert.throws(
    () => parseOfficialNumber('', { table: 'TPEx tpex_exright_prepost', field: 'CashDividend' }),
    /表「TPEx tpex_exright_prepost」欄「CashDividend」.*""/,
  )
})

test('parseOfficialNumber：缺 table 或 field 直接拒絕', () => {
  assert.throws(() => parseOfficialNumber(1, {}), /非空的 table 與 field/)
  assert.throws(() => parseOfficialNumber(1, { table: 'T', field: '' }), /非空的 table 與 field/)
})

test('colIndex：只收去空白後的完全相同欄名，禁部分字串比對', () => {
  assert.equal(colIndex(['昨收盤價', '收盤價'], '收盤價'), 1)
  assert.equal(colIndex(['收盤價', '昨收盤價'], '收盤價'), 0)
  assert.equal(colIndex([' 收盤　價 ', '昨收盤價'], '收盤價'), 0)
  assert.throws(
    () => colIndex(['昨收盤價', '開盤價'], '收盤價'),
    /欄名找不到：收盤價/,
  )
  assert.throws(
    () => colIndex(['成交金額(元)', '成交股數'], '成交金額'),
    /欄名找不到：成交金額/,
  )
  assert.equal(colIndex(['成交金額(元)', '成交股數'], '成交金額', '成交金額(元)'), 0)
})

test('parseTwseSignedPoints：認得合法 HTML／符號，認不得一律報錯不落正數', () => {
  assert.equal(parseTwseSignedPoints(12.5, "<p style ='color:red'>+</p>"), 12.5)
  assert.equal(parseTwseSignedPoints(12.5, "<p style ='color:green'>-</p>"), -12.5)
  assert.equal(parseTwseSignedPoints(10, 'red'), 10)
  assert.equal(parseTwseSignedPoints(10, 'green'), -10)
  assert.equal(parseTwseSignedPoints(10, '+'), 10)
  assert.equal(parseTwseSignedPoints(10, '-'), -10)
  assert.equal(parseTwseSignedPoints(0, ''), 0)
  for (const bad of ['X', '?', '--', '+-', "<p style='color:green'>+</p>", "<p style='color:red'>-</p>", '', null, undefined]) {
    assert.throws(
      () => parseTwseSignedPoints(10, bad),
      /TWSE MI_INDEX.*漲跌\(\+\/-\).*無法辨識/,
    )
  }
})

test('JP-120 懶載入：缺共用白名單與數字規則 JSON 時，純數字函式照常能用，解析字串或查白名單才停並寫出檔名；缺 number_patterns 也必停', (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'strict-number-lazy-'))
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }))
  const libDir = path.join(tmp, 'tools', 'lib')
  fs.mkdirSync(libDir, { recursive: true })
  const src = fileURLToPath(new URL('./strict-number.mjs', import.meta.url))
  const dst = path.join(libDir, 'strict-number.mjs')
  fs.copyFileSync(src, dst)
  const script = `
    import assert from 'node:assert/strict'
    const mod = await import(${JSON.stringify(pathToFileURL(dst).href)})
    assert.equal(mod.strictFinite(12.5), 12.5)
    assert.equal(mod.strictPositive(3), 3)
    assert.equal(mod.parseTwseSignedPoints(5, '+'), 5)
    assert.equal(mod.parseOfficialNumber(12.5, { table: 'T', field: 'F' }), 12.5)
    assert.throws(() => mod.parseOfficialNumber('12.5', { table: 'T', field: 'F' }), /official-empty-means-zero-fields\\.json/)
    assert.throws(() => mod.parseOfficialNumber('', { table: 'TPEx tpex_exright_prepost', field: 'StockDividendRatio' }), /official-empty-means-zero-fields\\.json/)
    assert.throws(() => mod.parseOfficialNumber(undefined, { table: 'corporate_action_event', field: 'cash_dividend', strictNumericType: true }), /official-empty-means-zero-fields\\.json/)
    assert.throws(() => mod.getOfficialNumberPatterns(), /official-empty-means-zero-fields\\.json/)
    assert.throws(() => mod.getOfficialEmptyMeansZeroFields(), /official-empty-means-zero-fields\\.json/)
  `
  const res = spawnSync(process.execPath, ['--input-type=module', '-e', script], { encoding: 'utf8' })
  assert.equal(res.status, 0, `${res.stdout}${res.stderr}`)

  // 缺 number_patterns 時必須停
  const dataDir = path.join(tmp, 'data')
  fs.mkdirSync(dataDir, { recursive: true })
  const sharedPath = fileURLToPath(new URL('../../data/official-empty-means-zero-fields.json', import.meta.url))
  const broken = JSON.parse(fs.readFileSync(sharedPath, 'utf8'))
  delete broken.number_patterns
  fs.writeFileSync(path.join(dataDir, 'official-empty-means-zero-fields.json'), JSON.stringify(broken))
  const scriptBroken = `
    import assert from 'node:assert/strict'
    const mod = await import(${JSON.stringify(pathToFileURL(dst).href)})
    assert.throws(() => mod.getOfficialNumberPatterns(), /number_patterns/)
    assert.throws(() => mod.parseOfficialNumber('12.5', { table: 'T', field: 'F' }), /number_patterns/)
  `
  const resBroken = spawnSync(process.execPath, ['--input-type=module', '-e', scriptBroken], { encoding: 'utf8' })
  assert.equal(resBroken.status, 0, `${resBroken.stdout}${resBroken.stderr}`)
})
