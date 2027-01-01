import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

import { adjustedTotalReturnPct } from './lib/market-fetch.mjs'
import { adjustedReturn } from './lib/strategy-evaluation.mjs'
import { calculateReturn } from './collect-weekly-scorecard.mjs'
import { reconstructRightsValue, resolveOfficialCapitalEvent } from './lib/official-capital-events.mjs'
import { parseOfficialNumber, validateCorporateActionNumbers } from './lib/strict-number.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const SCANNER_PY = path.join(HERE, 'scan_biaotai.py')

function runPythonScanner(script, payload) {
  const res = spawnSync('python3', ['-B', '-c', script], {
    input: JSON.stringify(payload),
    encoding: 'utf8',
    env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' },
  })
  return res
}

function pyAdjustedTotalReturn(startClose, endClose, events) {
  const script = [
    'import importlib.util, json, sys',
    `spec = importlib.util.spec_from_file_location("scan_biaotai", ${JSON.stringify(SCANNER_PY)})`,
    'mod = importlib.util.module_from_spec(spec)',
    'spec.loader.exec_module(mod)',
    'data = json.load(sys.stdin)',
    'try:',
    '    out = mod.adjusted_total_return_pct(data["start"], data["end"], data["events"])',
    '    print(json.dumps({"ok": True, "value": out}))',
    'except Exception as exc:',
    '    print(json.dumps({"ok": False, "error": str(exc)}))',
  ].join('\n')
  const res = runPythonScanner(script, { start: startClose, end: endClose, events })
  assert.equal(res.status, 0, `${res.stdout}\n${res.stderr}`)
  return JSON.parse(res.stdout)
}

function pyParseExDailyQ(body, startIso, endIso) {
  const script = [
    'import datetime, importlib.util, json, sys',
    `spec = importlib.util.spec_from_file_location("scan_biaotai", ${JSON.stringify(SCANNER_PY)})`,
    'mod = importlib.util.module_from_spec(spec)',
    'spec.loader.exec_module(mod)',
    'data = json.load(sys.stdin)',
    'ev, skipped = mod.parse_tpex_exdailyq_actions(data["body"], datetime.date.fromisoformat(data["start"]), datetime.date.fromisoformat(data["end"]))',
    'print(json.dumps({"events": ev, "skipped": skipped}, ensure_ascii=False))',
  ].join('\n')
  const res = runPythonScanner(script, { body, start: startIso, end: endIso })
  assert.equal(res.status, 0, `${res.stdout}\n${res.stderr}`)
  return JSON.parse(res.stdout)
}

const assertClose = (actual, expected, msg) => {
  assert.ok(Math.abs(actual - expected) <= 1e-6, `${msg}: actual=${actual} expected=${expected}`)
}

const EXDAILYQ_FIELDS = [
  '除權息日期', '代號', '名稱', '除權息前收盤價', '除權息參考價', '權值', '息值', '權值+息值',
  '權/息', '漲停價', '跌停價', '開始交易基準價', '減除股利參考價', '現金股利', '每仟股無償配股',
  '現金增資股數', '現金增資認購價', '公開承銷股數', '員工認購股數', '原股東認購股數', '按持股比例仟股認購',
]

test('四份含息報酬公式：無事件、純除息、純除權、除權息合併與多事件序列到小數第 6 位一致', () => {
  const cases = [
    { name: '無事件', start: 100, end: 108.5, events: [] },
    {
      name: '純除息',
      start: 100,
      end: 96,
      events: [{ date: '2026-08-18', cash_dividend: 2.5, stock_dividend_ratio: 0, subscription_ratio: 0, subscription_price: 0 }],
    },
    {
      name: '純除權',
      start: 100,
      end: 92,
      events: [{ date: '2026-08-18', cash_dividend: 0, stock_dividend_ratio: 0.1, subscription_ratio: 0, subscription_price: 0 }],
    },
    {
      name: '除權息合併',
      start: 120,
      end: 105,
      events: [{ date: '2026-08-19', cash_dividend: 3.2, stock_dividend_ratio: 0.15, subscription_ratio: 0, subscription_price: 0 }],
    },
    {
      name: '無現增（認購率 0、認購價 0）',
      start: 100,
      end: 103,
      events: [{ date: '2026-08-18', cash_dividend: 0, stock_dividend_ratio: 0, subscription_ratio: 0, subscription_price: 0 }],
    },
    {
      name: '同窗多事件依日期序',
      start: 100,
      end: 80,
      events: [
        { date: '2026-08-20', cash_dividend: 1.0, stock_dividend_ratio: 0.2, subscription_ratio: 0, subscription_price: 0 },
        { date: '2026-08-17', cash_dividend: 2.0, stock_dividend_ratio: 0.1, subscription_ratio: 0, subscription_price: 0 },
      ],
    },
  ]

  for (const tc of cases) {
    const pyRes = pyAdjustedTotalReturn(tc.start, tc.end, tc.events)
    assert.equal(pyRes.ok, true, `${tc.name} Python 應成功`)
    const marketFetchVal = adjustedTotalReturnPct(tc.start, tc.end, tc.events)
    const strategyEvalVal = adjustedReturn(tc.start, tc.end, tc.events)
    const scorecardEvents = tc.events.map((e) => ({
      date: e.date,
      cash_dividend_per_share: e.cash_dividend,
      stock_dividend_ratio: e.stock_dividend_ratio,
    }))
    const scorecardVal = calculateReturn(tc.start, tc.end, scorecardEvents).published_return_pct

    assertClose(marketFetchVal, pyRes.value, `${tc.name} market-fetch vs scan_biaotai`)
    assertClose(strategyEvalVal, pyRes.value, `${tc.name} strategy-evaluation vs scan_biaotai`)
    assertClose(scorecardVal, pyRes.value, `${tc.name} collect-weekly-scorecard vs scan_biaotai`)
  }
})

test('現金增資（認購價≠前收盤，認購率含員工＋公開承銷＋原股東全部新股）：三份與官方權值驗算一致，週榜路徑照設計停下', () => {
  // 假股甲 9999：全部新股 20,000,000、原股東 16,000,000（員工＋公開承銷 4,000,000）、原股東每仟股認購 127.41952760
  const subShares = 20_000_000
  const origShares = 16_000_000
  const perKSub = 127.41952760
  const totalSubRatio = (perKSub / 1000) * subShares / origShares
  const origOnlyRatio = perKSub / 1000
  const priorClose = 100.0
  const subPrice = 65.0 // 刻意不等於前收盤 100，確保全部新股口徑與僅算原股東口徑可區分
  const endClose = 92.0

  // 用官方除權息參考價公式反驗權值到小數第 6 位
  const rebuilt = reconstructRightsValue({
    priorClose,
    cash: 0,
    stockRatio: 0,
    subscriptionRatio: totalSubRatio,
    subscriptionPrice: subPrice,
  })
  const expectedRef = Number(rebuilt.reference_price.toFixed(6))
  const expectedRights = Number(rebuilt.rights_and_dividend_value.toFixed(6))
  const wrongOrigOnly = reconstructRightsValue({
    priorClose,
    cash: 0,
    stockRatio: 0,
    subscriptionRatio: origOnlyRatio,
    subscriptionPrice: subPrice,
  })
  assert.ok(Math.abs(rebuilt.rights_and_dividend_value - wrongOrigOnly.rights_and_dividend_value) > 0.5)

  const exDailyBody = {
    stat: 'ok',
    date: '20260801~20260831',
    tables: [{
      title: '',
      totalCount: 1,
      fields: EXDAILYQ_FIELDS,
      data: [[
        '115/08/18', '9999', '假股甲', String(priorClose), String(expectedRef),
        String(expectedRights), '0', String(expectedRights), '除權',
        '105', '85', String(expectedRef), String(expectedRef), '0', '0',
        String(subShares), String(subPrice), '2000000', '2000000', String(origShares), String(perKSub),
      ]],
    }],
  }
  const parsed = pyParseExDailyQ(exDailyBody, '2026-08-01', '2026-08-31')
  const pyEv = parsed.events['9999'][0]
  assertClose(pyEv.subscription_ratio, totalSubRatio, 'scan_biaotai 認購率須包含員工＋公開承銷＋原股東全部新股')
  assert.ok(Math.abs(pyEv.subscription_ratio - origOnlyRatio) > 0.03)

  const event = {
    date: '2026-08-18',
    cash_dividend: pyEv.cash_dividend,
    stock_dividend_ratio: pyEv.stock_dividend_ratio,
    subscription_ratio: pyEv.subscription_ratio,
    subscription_price: pyEv.subscription_price,
  }
  const pyRes = pyAdjustedTotalReturn(priorClose, endClose, [event])
  assert.equal(pyRes.ok, true)
  const marketFetchVal = adjustedTotalReturnPct(priorClose, endClose, [event])
  const strategyEvalVal = adjustedReturn(priorClose, endClose, [event])
  const wrongVal = adjustedTotalReturnPct(priorClose, endClose, [{ ...event, subscription_ratio: origOnlyRatio }])

  assertClose(marketFetchVal, pyRes.value, '現增 market-fetch vs scan_biaotai')
  assertClose(strategyEvalVal, pyRes.value, '現增 strategy-evaluation vs scan_biaotai')
  assert.ok(Math.abs(pyRes.value - wrongVal) > 0.5, '測試必須區分出全部新股 vs 只算原股東')

  // 預期設計差別（不算不一致）：collect-weekly-scorecard 路徑碰到現金增資會先停下來要人處理
  assert.throws(
    () => resolveOfficialCapitalEvent({
      official: {
        code: '9999',
        event_date: '2026-08-18',
        kind: '除權',
        prior_close: priorClose,
        reference_price: expectedRef,
        rights_and_dividend_value: expectedRights,
        cash_official: 0,
        stock_ratio_official: 0,
        subscription_shares_official: subShares,
        dataset: 'TPEx exDailyQ',
      },
    }),
    /官方列有現金增資.*本管線不模型化現增，需人工處理/,
  )
})

test('該停的都要停：認購率 > 0 且認購價為 0、負數、null、空字串、--、註3，三份全部拒絕', () => {
  const badEvents = [
    { name: '認購率>0 認購價=0', event: { date: '2026-08-18', cash_dividend: 0, stock_dividend_ratio: 0, subscription_ratio: 0.1, subscription_price: 0 } },
    { name: '認購率空白', event: { date: '2026-08-18', cash_dividend: 0, stock_dividend_ratio: 0, subscription_ratio: '', subscription_price: 0 } },
    { name: '認購價為負', event: { date: '2026-08-18', cash_dividend: 0, stock_dividend_ratio: 0, subscription_ratio: 0.1, subscription_price: -10 } },
    { name: '現金股利為負', event: { date: '2026-08-18', cash_dividend: -1, stock_dividend_ratio: 0, subscription_ratio: 0, subscription_price: 0 } },
    { name: '認購價為 null', event: { date: '2026-08-18', cash_dividend: 0, stock_dividend_ratio: 0, subscription_ratio: 0.1, subscription_price: null } },
    { name: '認購價為空字串', event: { date: '2026-08-18', cash_dividend: 0, stock_dividend_ratio: 0, subscription_ratio: 0.1, subscription_price: '' } },
    { name: '認購價為 --', event: { date: '2026-08-18', cash_dividend: 0, stock_dividend_ratio: 0, subscription_ratio: 0.1, subscription_price: '--' } },
    { name: '認購價為 註3', event: { date: '2026-08-18', cash_dividend: 0, stock_dividend_ratio: 0, subscription_ratio: 0.1, subscription_price: '註3' } },
    { name: '現金股利為 註3', event: { date: '2026-08-18', cash_dividend: '註3', stock_dividend_ratio: 0, subscription_ratio: 0, subscription_price: 0 } },
  ]
  for (const tc of badEvents) {
    const pyRes = pyAdjustedTotalReturn(100, 95, [tc.event])
    assert.equal(pyRes.ok, false, `${tc.name}: scan_biaotai.py 必須停止，不可算出 ${pyRes.value}`)
    assert.throws(() => adjustedTotalReturnPct(100, 95, [tc.event]), `${tc.name}: market-fetch.mjs 必須停止`)
    assert.throws(() => adjustedReturn(100, 95, [tc.event]), `${tc.name}: strategy-evaluation.mjs 必須停止`)
  }
})

test('JP-120 R7：JS 與 Python 認購率／認購價驗證與全形數字解析對同一組案例結果一致', () => {
  const cases = [
    { name: '認購率 0.1 認購價 0', ok: false, event: { cash_dividend: 0, stock_dividend_ratio: 0, subscription_ratio: 0.1, subscription_price: 0 } },
    { name: '認購率 0 認購價 0', ok: true, event: { cash_dividend: 0, stock_dividend_ratio: 0, subscription_ratio: 0, subscription_price: 0 } },
    { name: '認購率空白', ok: false, event: { cash_dividend: 0, stock_dividend_ratio: 0, subscription_ratio: '', subscription_price: 0 } },
    { name: '認購率 0.1 認購價 65', ok: true, event: { cash_dividend: 0, stock_dividend_ratio: 0, subscription_ratio: 0.1, subscription_price: 65 } },
    { name: '認購率 0.1 認購價 -1', ok: false, event: { cash_dividend: 0, stock_dividend_ratio: 0, subscription_ratio: 0.1, subscription_price: -1 } },
    { name: '認購率全形字串', ok: false, event: { cash_dividend: 0, stock_dividend_ratio: 0, subscription_ratio: '０.１', subscription_price: 65 } },
  ]
  const pyScript = [
    'import importlib.util, json, sys',
    `spec = importlib.util.spec_from_file_location("scan_biaotai", ${JSON.stringify(SCANNER_PY)})`,
    'mod = importlib.util.module_from_spec(spec)',
    'spec.loader.exec_module(mod)',
    'payload = json.load(sys.stdin)',
    'val_results = []',
    'for ev in payload["events"]:',
    '    try:',
    '        c, s, sr, sp = mod._validate_corporate_action_event(ev, table="corporate_action_event", strict_numeric_type=True, allow_missing_keys=False)',
    '        val_results.append({"ok": True, "values": [c, s, sr, sp]})',
    '    except Exception as exc:',
    '        val_results.append({"ok": False, "error": str(exc)})',
    'num_results = []',
    'for item in payload["numbers"]:',
    '    try:',
    '        v = mod._parse_official_number(item["value"], table="T", field="F", allow_unit_suffix=item["unit"])',
    '        num_results.append({"ok": True, "value": v})',
    '    except Exception as exc:',
    '        num_results.append({"ok": False, "error": str(exc)})',
    'print(json.dumps({"val": val_results, "num": num_results}, ensure_ascii=False))',
  ].join('\n')
  const numbers = [
    { name: '全形小數', value: '１２.５', unit: false },
    { name: '全形帶單位', value: '１２.５ 元／股', unit: true },
  ]
  const res = runPythonScanner(pyScript, { events: cases.map((c) => c.event), numbers })
  assert.equal(res.status, 0, `${res.stdout}\n${res.stderr}`)
  const pyOut = JSON.parse(res.stdout)

  for (let i = 0; i < cases.length; i += 1) {
    const tc = cases[i]
    let jsOk = true
    let jsValues = null
    try {
      const out = validateCorporateActionNumbers(tc.event, { table: 'corporate_action_event' })
      jsValues = [out.cash_dividend, out.stock_dividend_ratio, out.subscription_ratio, out.subscription_price]
    } catch {
      jsOk = false
    }
    assert.equal(jsOk, tc.ok, `${tc.name} JS ok`)
    assert.equal(pyOut.val[i].ok, tc.ok, `${tc.name} Python ok`)
    if (tc.ok) {
      assert.deepEqual(jsValues, pyOut.val[i].values, `${tc.name} JS 與 Python 結果須相等`)
    }
  }

  for (let i = 0; i < numbers.length; i += 1) {
    const nc = numbers[i]
    assert.throws(
      () => parseOfficialNumber(nc.value, { table: 'T', field: 'F', allowUnitSuffix: nc.unit }),
      `${nc.name}: JS 必須拒絕全形數字`,
    )
    assert.equal(pyOut.num[i].ok, false, `${nc.name}: Python 必須拒絕全形數字（得到 ${pyOut.num[i].value}）`)
  }
})

test('JP-120 小1：透過 symlink 執行 collect-weekly-scorecard.mjs 必須真的執行（缺參數時非零結束）', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'scorecard-symlink-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const link = path.join(dir, 'collect-weekly-scorecard-link.mjs')
  fs.symlinkSync(path.join(HERE, 'collect-weekly-scorecard.mjs'), link)
  const res = spawnSync(process.execPath, [link], { encoding: 'utf8' })
  assert.notEqual(res.status, 0, `symlink 執行不得靜默 exit 0（stdout=${res.stdout} stderr=${res.stderr}）`)
})
