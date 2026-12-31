import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { evaluateParity, WHITESPACE_COUNTEREXAMPLES } from './check-predicate-parity.mjs'
import { isOrdinaryShare } from './lib/ordinary-share.mjs'

const CORE_CASES = [
  { code: '2330', company: { industry_code: '24' }, expect: true, why: '上市普通股' },
  { code: '6488', company: { industry_code: '24' }, expect: true, why: '上櫃普通股' },
  { code: '1402', company: { industry_code: '01' }, expect: true, why: '上市普通股' },
  { code: '2317', company: { industry_code: '25' }, expect: true, why: '上市普通股' },
  { code: '9103', company: { industry_code: '91' }, expect: false, why: '存託憑證 DR' },
  { code: '9105', company: { industry_code: '91' }, expect: false, why: '存託憑證 DR' },
  { code: '9136', company: { industry_code: '91' }, expect: false, why: '存託憑證 DR' },
  { code: '00878', company: null, expect: false, why: 'ETF 代號' },
  { code: '9998', company: null, expect: false, why: '四碼但不在官方 master' },
]

test('JS ordinary-share.mjs 與真實 scan_biaotai.py is_ordinary_share 逐案一致（含空白反例）', () => {
  const result = evaluateParity({
    cases: [...CORE_CASES, ...WHITESPACE_COUNTEREXAMPLES],
  })
  assert.equal(result.ok, true, JSON.stringify(result, null, 2))
  assert.deepEqual(result.diffs, [])
  assert.deepEqual(result.probeFails, [])
})

test('舊版 JS 對 stockId 做 .trim() 時，空白反例必須抓到不一致並判紅', () => {
  const legacyTrimJs = (stockId, company) => isOrdinaryShare(String(stockId ?? '').trim(), company)
  const result = evaluateParity({
    cases: [...CORE_CASES, ...WHITESPACE_COUNTEREXAMPLES],
    jsPredicate: legacyTrimJs,
  })
  assert.equal(result.ok, false, '必須抓到 JS .trim() vs Python fullmatch 差異')
  assert.ok(result.diffs.some((d) => d.code === ' 2330 ' && d.js === true && d.py === false))
  assert.ok(result.diffs.some((d) => d.code === '2330 ' && d.js === true && d.py === false))
  assert.ok(result.diffs.some((d) => d.code === '2330\n' && d.js === true && d.py === false))
})

test('Python scanner 判定漂移時 parity 必須判紅（證明真的載入指定檔案而非內嵌複本）', (t) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jp110-parity-'))
  t.after(() => fs.rmSync(tmpDir, { recursive: true, force: true }))
  const fakeScanner = path.join(tmpDir, 'scan_biaotai.py')
  fs.writeFileSync(
    fakeScanner,
    'def is_ordinary_share(stock_id, company):\n    return False if stock_id == "2330" else False\n',
    'utf8',
  )
  const result = evaluateParity({
    cases: CORE_CASES,
    scannerPath: fakeScanner,
  })
  assert.equal(result.ok, false, '假 scanner 與 JS 不一致時必須判紅')
  assert.ok(result.diffs.some((d) => d.code === '2330' && d.js === true && d.py === false))
})
