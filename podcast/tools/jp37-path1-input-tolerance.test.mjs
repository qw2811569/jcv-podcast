import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

import {
  tpexSuspensionRows,
  twseEventRows,
  validateTpexCorporateActionCoverage,
} from './collect-reveal-scan.mjs'
import {
  parseTpexExRights,
  parseTwseExRights,
} from './lib/official-capital-events.mjs'
import { TELEGRAM_MAX_TEXT_LENGTH } from './lib/telegram-transport.mjs'
import { parseTpexExDailyQ } from './lib/weekly-scorecard-dividend.mjs'
import { findTwseDetailRequests } from './lib/strategy-evaluation-loop.mjs'
import { parseCorporateActionRequests } from './lib/strategy-evaluation.mjs'
import { spawnSync } from 'node:child_process'
import { emitRoundSkipAlert, flushRoundAlertSpool, composeRoundAlert, ROUND_ALERT_SPOOL_ENV } from './lib/input-tolerance.mjs'

const TARGET_CODES = ['2330', '2454']
const WINDOW = { start: '2026-08-14', end: '2026-08-21' }

test('A-P1-01：TPEx 除權息快照中非本集壞日期列跳過；本集或代號無法辨識照舊停', () => {
  const skipped = []
  const dates = validateTpexCorporateActionCoverage(
    [
      { SecuritiesCompanyCode: '2330', ExRrightsExDividendDate: '1150812' },
      { SecuritiesCompanyCode: '9999', ExRrightsExDividendDate: '未定' },
    ],
    WINDOW,
    'TPEx tpex_exright_prepost',
    { codeSet: new Set(TARGET_CODES), skipped },
  )
  assert.deepEqual(dates, ['2026-08-12'])
  assert.equal(skipped.length, 1)
  assert.equal(skipped[0].stock_id, '9999')
  assert.equal(skipped[0].reason, 'INVALID_TPEX_DATE')

  // B 類 negative：本集標的壞日期照舊停
  assert.throws(
    () => validateTpexCorporateActionCoverage(
      [{ SecuritiesCompanyCode: '2330', ExRrightsExDividendDate: '未定' }],
      WINDOW,
      'TPEx tpex_exright_prepost',
      { codeSet: new Set(TARGET_CODES), skipped: [] },
    ),
    /日期無法解析/,
  )
  // B 類 negative：代號讀不出來照舊停
  assert.throws(
    () => validateTpexCorporateActionCoverage(
      [
        { SecuritiesCompanyCode: '2330', ExRrightsExDividendDate: '1150812' },
        { SecuritiesCompanyCode: '', ExRrightsExDividendDate: 'bad' },
      ],
      WINDOW,
      'TPEx tpex_exright_prepost',
      { codeSet: new Set(TARGET_CODES), skipped: [] },
    ),
    /日期無法解析/,
  )
})

test('A-P1-02／B-P1-21：tpexSuspensionRows 非本集壞日跳過；本集停復牌日 未定／-- 照原版停', () => {
  const skipped = []
  const rows = tpexSuspensionRows(
    [
      // 本集正常停牌、復牌日空白 -> 照原版視為有效且不在窗內
      { SecuritiesCompanyCode: '2330', DateOfSuspendedTrading: '1140102', DateOfResumedTrading: '' },
      // 非本集壞日期 -> 跳過並記錄
      { SecuritiesCompanyCode: '9999', DateOfSuspendedTrading: '1140102', DateOfResumedTrading: 'N/A' },
      { SecuritiesCompanyCode: '9998', DateOfSuspendedTrading: '', DateOfResumedTrading: '未定' },
    ],
    TARGET_CODES,
    WINDOW,
    { skipped },
  )
  assert.deepEqual(rows, [])
  assert.deepEqual(skipped.map((x) => x.stock_id), ['9999', '9998'])

  // 只核可復牌日：非本集列的停牌日壞掉、或兩格全空，混在有效列裡也照原版停。
  for (const [row, pattern] of [
    [{ SecuritiesCompanyCode: '9999', DateOfSuspendedTrading: '--', DateOfResumedTrading: '1150818' }, /9999 停牌日無法解析/],
    [{ SecuritiesCompanyCode: '9999', DateOfSuspendedTrading: '', DateOfResumedTrading: '' }, /9999 停／復牌日全空/],
  ]) {
    assert.throws(() => tpexSuspensionRows([
      { SecuritiesCompanyCode: '2330', DateOfSuspendedTrading: '1140102', DateOfResumedTrading: '' }, row,
    ], TARGET_CODES, WINDOW, { skipped: [] }), pattern)
  }

  // B-P1-21：本集標的窗前停牌、復牌日為 未定 或 -- 時，舊版報日期解析錯誤，現在也要停。
  for (const resumed of ['未定', '--', '---', 'N/A']) {
    assert.throws(
      () => tpexSuspensionRows(
        [{ SecuritiesCompanyCode: '2330', DateOfSuspendedTrading: '1140102', DateOfResumedTrading: resumed }],
        TARGET_CODES,
        WINDOW,
        { skipped: [] },
      ),
      /復牌日無法解析/,
      `本集復牌日 ${resumed} 必須停`,
    )
  }
  assert.throws(
    () => tpexSuspensionRows(
      [{ SecuritiesCompanyCode: '2330', DateOfSuspendedTrading: '--', DateOfResumedTrading: '' }],
      TARGET_CODES,
      WINDOW,
      { skipped: [] },
    ),
    /停牌日無法解析/,
  )
  // 沒給 skipped（直接呼叫）時，非本集壞列也照原版停。
  assert.throws(
    () => tpexSuspensionRows(
      [{ SecuritiesCompanyCode: '9999', DateOfSuspendedTrading: '--', DateOfResumedTrading: '' }],
      TARGET_CODES,
      WINDOW,
    ),
    /停牌日無法解析/,
  )
  // 本集雙空仍停
  assert.throws(
    () => tpexSuspensionRows(
      [{ SecuritiesCompanyCode: '2330', DateOfSuspendedTrading: '', DateOfResumedTrading: '' }],
      TARGET_CODES,
      WINDOW,
      { skipped: [] },
    ),
    /停／復牌日全空/,
  )
  // 代號空白照舊停
  assert.throws(
    () => tpexSuspensionRows(
      [{ SecuritiesCompanyCode: '   ', DateOfSuspendedTrading: '1150818', DateOfResumedTrading: '' }],
      TARGET_CODES,
      WINDOW,
      { skipped: [] },
    ),
    /SecuritiesCompanyCode 空白/,
  )
})

test('A-P1-03：twseEventRows 傳入 skipped 時跳過非本集壞日期列；本集與無代號仍停', () => {
  const skipped = []
  const response = {
    stat: 'OK',
    title: '股票減資恢復買賣參考價格',
    strDate: '20250821',
    endDate: '20260821',
    fields: ['恢復買賣日期', '股票代號'],
    data: [
      ['115年08月19日', '2330'],
      ['待定', '9999'],
    ],
  }
  const rows = twseEventRows(response, 'TWSE TWTAUU', TARGET_CODES, WINDOW, {
    responseWindow: { start: '2025-08-21', end: '2026-08-21' },
    requireBindableBody: true,
    skipped,
  })
  assert.equal(rows.length, 1)
  assert.equal(rows[0][1], '2330')
  assert.equal(skipped.length, 1)
  assert.equal(skipped[0].stock_id, '9999')

  // B 類 negative：本集壞日照舊停；非本集日期合法但超窗照舊停；未傳 skipped 也保留原嚴格行為
  assert.throws(
    () => twseEventRows({ ...response, data: [['114年08月20日', '9999']] }, 'TWSE TWTAUU', TARGET_CODES, WINDOW, {
      responseWindow: { start: '2025-08-21', end: '2026-08-21' },
      requireBindableBody: true,
      skipped: [],
    }),
    /不在 coverage/,
  )
  assert.throws(
    () => twseEventRows({ ...response, data: [['待定', '2330']] }, 'TWSE TWTAUU', TARGET_CODES, WINDOW, {
      responseWindow: { start: '2025-08-21', end: '2026-08-21' },
      requireBindableBody: true,
      skipped: [],
    }),
    /恢復買賣日期無法解析/,
  )
  assert.throws(
    () => twseEventRows({ ...response, data: [['115年08月19日', 'bad!']] }, 'TWSE TWTAUU', TARGET_CODES, WINDOW, {
      responseWindow: { start: '2025-08-21', end: '2026-08-21' },
      requireBindableBody: true,
      skipped: [],
    }),
    /股票代號不合法/,
  )
})

test('A-P1-02／03：整份來源每一列都壞（全是非本集）時照原版停，不當成零件事件', () => {
  assert.throws(
    () => tpexSuspensionRows(
      [{ SecuritiesCompanyCode: '9999', DateOfSuspendedTrading: '1140102', DateOfResumedTrading: '未定' }],
      TARGET_CODES, WINDOW, { skipped: [] },
    ),
    /全部 1 列復牌日都無法解析/,
  )
  const response = {
    stat: 'OK', title: '股票減資恢復買賣參考價格', strDate: '20250821', endDate: '20260821',
    fields: ['恢復買賣日期', '股票代號'],
    data: [['待定', '9999'], ['--', '9998']],
  }
  for (const requireData of [false, true]) {
    assert.throws(
      () => twseEventRows(response, 'TWSE TWTAUU', TARGET_CODES, WINDOW, {
        responseWindow: { start: '2025-08-21', end: '2026-08-21' }, requireBindableBody: true, requireData, skipped: [],
      }),
      /全部 2 列日期都無法解析/,
    )
  }
  // 部分壞、部分好：只跳過壞的。
  const skipped = []
  const rows = twseEventRows({ ...response, data: [['待定', '9999'], ['115年08月19日', '2330']] }, 'TWSE TWTAUU', TARGET_CODES, WINDOW, {
    responseWindow: { start: '2025-08-21', end: '2026-08-21' }, requireBindableBody: true, skipped,
  })
  assert.equal(rows.length, 1)
  assert.equal(skipped.length, 1)
})

test('A-P1-04：非陣列列照原版處理，不新增停止條件', () => {
  const body = {
    fields: ['資料日期', '股票代號', '股票名稱', '除權息前收盤價', '除權息參考價', '權值+息值', '權/息'],
    data: ['footer', ['115年08月18日', '2330', '台積電', '100', '98', '2', '息']],
  }
  const events = parseTwseExRights(body, { sourceUrl: 'twse://TWT49U', targetCodes: TARGET_CODES, skipped: [] })
  assert.deepEqual(events.map((e) => e.code), ['2330'])
})

test('A-P1-04：official-capital-events 與 weekly-scorecard-dividend 跳過非追蹤股壞列，追蹤股壞列仍停', () => {
  const skipped = []
  const twseBody = {
    fields: ['資料日期', '股票代號', '股票名稱', '除權息前收盤價', '除權息參考價', '權值+息值', '權/息'],
    data: [
      ['115年08月18日', '2330', '台積電', '100', '98', '2', '息'],
      ['bad-date', '9999', '無關股', '', '', '', '息'],
      ['115年08月18日', '9998', '無關股2', 'N/A', '50', '1', '息'],
    ],
  }
  const twseEvents = parseTwseExRights(twseBody, { sourceUrl: 'twse://TWT49U', targetCodes: TARGET_CODES, skipped })
  assert.equal(twseEvents.length, 1)
  assert.equal(twseEvents[0].code, '2330')
  assert.equal(skipped.length, 2)

  const tpexBody = {
    tables: [{
      fields: ['除權息日期', '代號', '名稱', '權/息', '除權息前收盤價', '除權息參考價', '權值+息值', '現金股利', '每仟股無償配股', '現金增資股數'],
      data: [
        ['115/08/18', '2454', '目標上櫃', '息', '80', '78', '2', '2', '0', '0'],
        ['115/08/18', '8888', '壞數字股', '息', 'bad', '10', '1', '1', '0', '0'],
      ],
    }],
  }
  const tpexEvents = parseTpexExRights(tpexBody, { sourceUrl: 'tpex://exDailyQ', targetCodes: TARGET_CODES, skipped })
  assert.equal(tpexEvents.length, 1)
  assert.equal(tpexEvents[0].code, '2454')
  assert.equal(skipped.length, 3)

  const divSkipped = []
  const divRows = parseTpexExDailyQ({
    tables: [{
      fields: ['除權息日期', '代號', '權/息', '現金股利'],
      data: [
        ['115/08/18', '2454', '息', '2.5'],
        ['bad', '7777', '息', '1.0'],
      ],
    }],
  }, { targetCodes: TARGET_CODES, skipped: divSkipped })
  assert.equal(divRows.length, 1)
  assert.equal(divSkipped.length, 1)

  // B 類 negative：目標追蹤股壞資料照舊丟錯
  assert.throws(
    () => parseTwseExRights({ ...twseBody, data: [['bad', '2330', '台積電', '100', '98', '2', '息']] }, { targetCodes: TARGET_CODES }),
    /資料日期無法解析/,
  )
  assert.throws(
    () => parseTpexExDailyQ({ tables: [{ fields: ['除權息日期', '代號', '權/息', '現金股利'], data: [['115/08/18', '2454', '息', 'bad']] }] }, { targetCodes: TARGET_CODES }),
    /現金股利無法解析/,
  )
})

test('A-P1-04：單一來源的個股列全壞就停，不能被另一市的有效列蓋掉；合法空表照舊', () => {
  const twse = (data) => ({ fields: ['資料日期', '股票代號', '股票名稱', '除權息前收盤價', '除權息參考價', '權值+息值', '權/息'], data })
  const tpex = (data) => ({ tables: [{ fields: ['除權息日期', '代號', '名稱', '權/息', '除權息前收盤價', '除權息參考價', '權值+息值', '現金股利', '每仟股無償配股', '現金增資股數'], data }] })
  const options = { targetCodes: TARGET_CODES, skipped: [] }
  assert.throws(() => parseTwseExRights(twse([['115年08月18日', '9999', '無關股', '--', '50', '1', '息']]), options), /TWSE TWT49U 全部 1 列/)
  assert.throws(() => parseTpexExRights(tpex([['115/08/18', '8888', '無關股', '息', '--', '10', '1', '1', '0', '0']]), options), /TPEx exDailyQ 全部 1 列/)
  // verifier 重播不帶 skipped，也要停。
  assert.throws(() => parseTwseExRights(twse([['bad', '9999', '無關股', '1', '50', '1', '息']]), { targetCodes: TARGET_CODES }), /全部 1 列/)
  assert.deepEqual(parseTwseExRights(twse([]), options), [])
  assert.deepEqual(parseTpexExRights(tpex([]), options), [])
})

test('A-P1-05：strategy-evaluation 僅保留／驗證 union 名單除權細節，非名單壞 detail 跳過；名單內或無代號仍停', () => {
  const skippedDetails = []
  const payload = {
    fields: ['資料日期', '股票代號', '權/息', '詳細資料'],
    data: [
      ['115年08月18日', '2330', '權', '2330,20260818'],
      ['115年08月18日', '9999', '權', 'broken_key'],
      ['115年08月18日', '9998', '權', '9998,20260818'],
    ],
  }
  const requests = findTwseDetailRequests(payload, '2026-08-14', '2026-08-21', {
    targetCodes: TARGET_CODES,
    skipped: skippedDetails,
  })
  // 合法的非名單明細照原版保留請求；只有壞 key 的非名單列跳過。
  assert.deepEqual(requests.map((r) => r.stockId), ['2330', '9998'])
  assert.equal(skippedDetails.length, 1)
  assert.equal(skippedDetails[0].stock_id, '9999')

  // 重播時只有「原始 key 就壞掉」的非 union 列可以沒有 detail。
  const replay = (key, extra = []) => [
    {
      request: { dataset: 'TWSE_TWT49U_DETAIL', stock_id: '2330', event_date: '2026-08-18' },
      request_sha256: 'a'.repeat(64),
      pinned: {
        value: {
          fields: ['(每股配發現金股利)除息', 'A. 按普通股股東持股比例每千股無償配股', '按股東持股比例每千股認購', '每股認購金額'],
          data: [['1', '100', '0', '0']],
        },
      },
    },
    ...extra,
    {
      request: { dataset: 'TWSE_TWT49U' },
      request_sha256: 'c'.repeat(64),
      pinned: {
        value: {
          fields: ['資料日期', '股票代號', '權值+息值', '權/息', '詳細資料'],
          data: [
            ['115年08月18日', '2330', '0', '權', '2330,20260818'],
            ['115年08月18日', '9999', '0', '權', key],
          ],
        },
      },
    },
  ]
  const parse = (records, skipped = []) => parseCorporateActionRequests(records, '2026-08-14', '2026-08-21', { targetCodes: TARGET_CODES, skipped })
  const skippedParse = []
  const events = parse(replay('broken_key'), skippedParse)
  assert.deepEqual(events.map((event) => event.stock_id), ['2330'])
  // 同一股同一事件只計一次，跟收集端一致。
  assert.deepEqual(skippedParse.map((row) => [row.stock_id, row.reason]), [['9999', 'INVALID_NON_TARGET_DETAIL_KEY']])

  // key 合法卻沒有 detail 收據：收據缺漏，非 union 也照原版停。
  assert.throws(() => parse(replay('9999,20260819')), /9999:2026-08-18 缺 detail request/)
  // 官方 detail 回空照原版停，舊版封存的 INCOMPLETE（CORPORATE_ACTION_UNVERIFIED）重播才會一致。
  assert.throws(() => parse(replay('9999,20260818', [{
    request: { dataset: 'TWSE_TWT49U_DETAIL', stock_id: '9999', event_date: '2026-08-18' },
    request_sha256: 'b'.repeat(64),
    pinned: { value: { fields: [], data: [] } },
  }])), /TWSE_TWT49U_DETAIL 9999 無資料/)

  // B 類 negative：union 內壞 key／缺 detail 仍停
  assert.throws(
    () => findTwseDetailRequests({ ...payload, data: [['115年08月18日', '2330', '權', 'broken']] }, '2026-08-14', '2026-08-21', { targetCodes: TARGET_CODES }),
    /detail key 不合法/,
  )
  // 非四碼代號列照原版略過（不新增停止條件）
  assert.deepEqual(
    findTwseDetailRequests({ ...payload, data: [['115年08月18日', 'invalid!', '權', 'x,y']] }, '2026-08-14', '2026-08-21', { targetCodes: TARGET_CODES }),
    [],
  )
})

test('emitRoundSkipAlert 失敗絕不阻斷主流程且內含計數', async () => {
  const res = await emitRoundSkipAlert({
    podcastDir: os.tmpdir(),
    pathLabel: 'postclose',
    episode: 'ep80',
    skippedCount: 2,
    totalCount: 5,
    items: [{ stock_id: '9999', reason: 'BAD_DATE' }],
    notify: async () => { throw new Error('network down') },
  })
  assert.equal(res.ok, false)
  assert.match(res.body, /跳過 2 項、共 5 項/)
})

test('M8：同一次盤後執行多個步驟都有跳過時，只發一則通知', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jp37-m8-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const spool = path.join(dir, 'round-alerts.jsonl')
  const env = { ...process.env, [ROUND_ALERT_SPOOL_ENV]: spool }
  const sentDirect = []

  // 步驟 1、2：Node 端兩支 collector（例如對帳單、開獎行情）各記一筆，不直接送。
  for (const label of ['postclose collect-weekly-scorecard', 'postclose collect-reveal-scan']) {
    const res = await emitRoundSkipAlert({
      podcastDir: dir, pathLabel: label, episode: 'ep80', skippedCount: 1, totalCount: 4,
      items: [{ stock_id: '9999', reason: 'BAD_DATE' }], env,
    })
    assert.equal(res.spooled, true)
  }
  // 步驟 3：Python 的 RSS 對帳也寫進同一個 spool。
  const py = spawnSync('python3', ['-c', `
import importlib.util, sys
spec = importlib.util.spec_from_file_location('spr', sys.argv[1])
m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
m.emit_skip_alert(sys.argv[2], [{'episode': 'ep79', 'reason': 'NO_PUBDATE'}], 2)
`, path.join(import.meta.dirname, 'sync-published-registry.py'), dir], { env, encoding: 'utf8' })
  assert.equal(py.status, 0, py.stderr)
  assert.equal(fs.readFileSync(spool, 'utf8').trim().split('\n').length, 3)

  const flushed = await flushRoundAlertSpool({
    spoolPath: spool, runLabel: 'postclose', podcastDir: dir, env,
    notify: async (msg) => { sentDirect.push(msg); return { action: 'notified' } },
  })
  assert.equal(flushed.sent, 1)
  assert.equal(sentDirect.length, 1)
  assert.match(sentDirect[0].body, /共 3 個步驟有跳過項目/)
  assert.match(sentDirect[0].body, /collect-weekly-scorecard/)
  assert.match(sentDirect[0].body, /collect-reveal-scan/)
  assert.match(sentDirect[0].body, /sync-published-registry/)
  assert.equal(sentDirect[0].env[ROUND_ALERT_SPOOL_ENV], undefined)
  assert.equal(fs.existsSync(spool), false)

  // 沒有任何步驟跳過：0 則。
  const empty = await flushRoundAlertSpool({
    spoolPath: spool, runLabel: 'postclose', podcastDir: dir, env,
    notify: async (msg) => { sentDirect.push(msg) },
  })
  assert.equal(empty.sent, 0)
  assert.equal(sentDirect.length, 1)
})

test('M8：盤後入口設好本輪 spool 並在結束時合併送出', () => {
  const trigger = fs.readFileSync(path.join(import.meta.dirname, 'post-close-trigger.sh'), 'utf8')
  assert.match(trigger, /^export JCV_ROUND_ALERT_SPOOL$/m)
  assert.match(trigger, /^JCV_ROUND_ALERT_SPOOL="\$\(mktemp "\$LOG_DIR\/round-alerts-\$RUN_ID\.XXXXXX"\)"/m)
  assert.match(trigger, /--pending "\$ROUND_ALERT_PENDING"/)
  assert.match(trigger, /^trap flush_round_alerts EXIT$/m)
  assert.match(trigger, /tools\/flush-round-alerts\.mjs" --spool "\$spool"/)
  assert.match(trigger, /^ROUND_ALERT_FLUSH_SECONDS=60$/m)
  // spool 要在任何會發通知的步驟之前設好（本輪交由 post-close-trigger.mjs 執行所有步驟）。
  const spoolAt = trigger.indexOf('export JCV_ROUND_ALERT_SPOOL')
  assert.ok(spoolAt >= 0 && spoolAt < trigger.indexOf('tools/post-close-trigger.mjs'), 'tools/post-close-trigger.mjs')
})

test('M8：送失敗的內容留到下一次執行，一起送出；成功後才清掉', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jp37-m8-pending-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const spool = path.join(dir, 'spool.jsonl')
  const pending = path.join(dir, 'pending.jsonl')
  const env = { ...process.env, [ROUND_ALERT_SPOOL_ENV]: spool }
  await emitRoundSkipAlert({ podcastDir: dir, pathLabel: 'step-a', episode: 'ep80', skippedCount: 1, totalCount: 3, items: ['x'], env })
  const failed = await flushRoundAlertSpool({ spoolPath: spool, pendingPath: pending, runLabel: 'postclose', podcastDir: dir, env,
    notify: async () => ({ action: 'send_failed' }) })
  assert.equal(failed.retry_pending, true)
  assert.equal(fs.existsSync(spool), false)
  assert.equal(fs.readFileSync(pending, 'utf8').trim().split('\n').length, 1)

  const sent = []
  await emitRoundSkipAlert({ podcastDir: dir, pathLabel: 'step-b', episode: 'ep80', skippedCount: 2, totalCount: 5, items: ['y'], env })
  const ok = await flushRoundAlertSpool({ spoolPath: spool, pendingPath: pending, runLabel: 'postclose', podcastDir: dir, env,
    notify: async (msg) => { sent.push(msg); return { action: 'notified' } } })
  assert.equal(ok.retry_pending, false)
  assert.equal(sent.length, 1)
  assert.match(sent[0].body, /step-a（ep80）：跳過 1 項、共 3 項/)
  assert.match(sent[0].body, /step-b（ep80）：跳過 2 項、共 5 項/)
  assert.equal(fs.existsSync(pending), false)
})

test('M8：明細很長時，每個步驟的總結行都還在，只省略明細', () => {
  const entries = [
    { path_label: 'postclose sync-published-registry', episode: '', skipped: 1, total: 2, items: ['ep79(' + 'R'.repeat(3500) + ')'], body: 'x' },
    { path_label: 'postclose collect-reveal-scan', episode: 'ep80', skipped: 1, total: 900, items: ['9999(BAD)'], body: 'y' },
  ]
  const { body } = composeRoundAlert({ runLabel: 'postclose', entries })
  assert.ok(body.length <= 3200, String(body.length))
  assert.match(body, /1\. postclose sync-published-registry：跳過 1 項、共 2 項/)
  assert.match(body, /2\. postclose collect-reveal-scan（ep80）：跳過 1 項、共 900 項/)
})

test('M8：spool 若是 FIFO，寫入立刻失敗不卡住，也不改走直接送', { skip: process.platform === 'win32' }, async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jp37-m8-fifo-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const fifo = path.join(dir, 'spool.jsonl')
  const made = spawnSync('mkfifo', [fifo])
  if (made.status !== 0) return t.skip('mkfifo unavailable')
  const started = Date.now()
  const res = await emitRoundSkipAlert({ podcastDir: dir, pathLabel: 'x', episode: 'ep80', skippedCount: 1, totalCount: 2,
    env: { ...process.env, [ROUND_ALERT_SPOOL_ENV]: fifo } })
  assert.equal(res.ok, false)
  assert.equal(res.error, 'OPS_ALERT_SPOOL_ERROR')
  assert.ok(Date.now() - started < 2000)
  const flushed = await flushRoundAlertSpool({ spoolPath: fifo, runLabel: 'postclose', podcastDir: dir,
    notify: async () => { throw new Error('must not send') } })
  assert.equal(flushed.steps, 1) // 有嘗試送一則「摘要無法解讀」的提醒，而不是卡住
  assert.equal(flushed.sent, 0)
})

test('M8：沒有真的送到就不清掉，也不回報已送；送到一半被中斷時內容已在 pending', async (t) => {
  for (const action of ['claimed_elsewhere', 'no_channel', 'config_invalid', 'send_failed', undefined]) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jp37-m8-unsettled-'))
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
    const spool = path.join(dir, 'spool.jsonl')
    const pending = path.join(dir, 'pending.jsonl')
    const env = { ...process.env, [ROUND_ALERT_SPOOL_ENV]: spool }
    await emitRoundSkipAlert({ podcastDir: dir, pathLabel: 'step-a', episode: 'ep80', skippedCount: 1, totalCount: 3, items: ['x'], env })
    let savedBeforeSend = false
    const result = await flushRoundAlertSpool({ spoolPath: spool, pendingPath: pending, runLabel: 'postclose', podcastDir: dir, env,
      notify: async () => { savedBeforeSend = fs.readFileSync(pending, 'utf8').includes('step-a'); return action && { action } } })
    assert.equal(savedBeforeSend, true, String(action))
    assert.equal(result.sent, 0, String(action))
    assert.equal(result.retry_pending, true, String(action))
    assert.match(fs.readFileSync(pending, 'utf8'), /step-a/, String(action))
  }
})

test('M8：pending 與 spool 有同一行（上次中斷留下）時只送一次', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jp37-m8-dup-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const spool = path.join(dir, 'spool.jsonl')
  const pending = path.join(dir, 'pending.jsonl')
  const line = `${JSON.stringify({ path_label: 'step-a', episode: 'ep80', skipped: 1, total: 3, items: [], body: 'x' })}\n`
  fs.writeFileSync(spool, line)
  fs.writeFileSync(pending, line + line)
  const sent = []
  await flushRoundAlertSpool({ spoolPath: spool, pendingPath: pending, runLabel: 'postclose', podcastDir: dir,
    notify: async (msg) => { sent.push(msg); return { action: 'deduped' } } })
  assert.equal(sent[0].body.match(/step-a/g).length, 1)
  assert.equal(fs.existsSync(spool) || fs.existsSync(pending), false)
})

test('M8：累積 50 則舊摘要時整則仍在 Telegram 上限內，本輪每一步的計數都在', () => {
  const entry = (label, index) => ({ path_label: `${label}-${index}-${'長'.repeat(40)}`, episode: `ep80 r${index}`, skipped: 2, total: 9, items: ['明細'.repeat(40)], body: 'x' })
  const entries = [0, 1, 2, 3, 4].map((index) => entry('本輪步驟', index))
  const carried = Array.from({ length: 45 }, (_, index) => entry('舊摘要', index))
  const { title, body } = composeRoundAlert({ runLabel: 'postclose', entries, carried })
  assert.ok(`${title}\n${body}`.length < TELEGRAM_MAX_TEXT_LENGTH, String(body.length))
  for (const index of [0, 1, 2, 3, 4]) assert.match(body, new RegExp(`本輪步驟-${index}-長+（ep80 r${index}）：跳過 2 項、共 9 項`))
  assert.match(body, /先前未送出的舊摘要 45 則（合計跳過 90 項）/)
  // 本輪步驟本身就多到放不下時，剩下的併成一行合計，不會無聲消失。
  const many = composeRoundAlert({ runLabel: 'postclose', entries: Array.from({ length: 50 }, (_, index) => entry('本輪步驟', index)) })
  assert.ok(`${many.title}\n${many.body}`.length < TELEGRAM_MAX_TEXT_LENGTH)
  const listed = many.body.match(/跳過 2 項、共 9 項/g).length
  assert.match(many.body, new RegExp(`其餘 ${50 - listed} 個步驟合計跳過 ${(50 - listed) * 2} 項`))
})

test('M8：盤後 trap 在 flush 卡住或啟動失敗時限時結束、保留原 exit code，內容併進 pending', (t) => {
  const trigger = fs.readFileSync(path.join(import.meta.dirname, 'post-close-trigger.sh'), 'utf8')
  const fn = trigger.slice(trigger.indexOf('flush_round_alerts() {'), trigger.indexOf('trap flush_round_alerts EXIT'))
  for (const [name, node] of [['卡住', '#!/bin/bash\nexec sleep 30\n'], ['失敗', '#!/bin/bash\nexit 3\n']]) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jp37-m8-trap-'))
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
    fs.writeFileSync(path.join(dir, 'node'), node, { mode: 0o755 })
    fs.writeFileSync(path.join(dir, 'spool'), '{"body":"new"}\n')
    fs.writeFileSync(path.join(dir, 'pending'), '{"body":"old"}\n')
    const started = Date.now()
    const child = spawnSync('/bin/bash', ['-c', `set -uo pipefail
JCV_ROUND_ALERT_SPOOL="$1/spool"; ROUND_ALERT_PENDING="$1/pending"; LOG="$1/log"; NODE_BIN="$1/node"; PODCAST_DIR="$1"
ROUND_ALERT_FLUSH_SECONDS=1
${fn}
trap flush_round_alerts EXIT
exit 7`, 'trap-test', dir], { encoding: 'utf8', timeout: 20_000 })
    assert.equal(child.status, 7, name + child.stderr)
    assert.ok(Date.now() - started < 10_000, name)
    assert.equal(fs.readFileSync(path.join(dir, 'pending'), 'utf8'), '{"body":"old"}\n{"body":"new"}\n', name)
    assert.equal(fs.existsSync(path.join(dir, 'spool')), false, name)
  }
})
