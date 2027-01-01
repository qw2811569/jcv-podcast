#!/usr/bin/env node
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import test from 'node:test'

import { updateTpexLedger } from './build-corporate-action-ledger.mjs'
import { rocSlash, ymd } from './lib/market-fetch.mjs'
import { sha256 } from './lib/sha256.mjs'
import { tpexLedgerPaths } from './lib/tpex-corporate-actions.mjs'
import { sendOpsAlert } from './send-ops-alert.mjs'

const FIELDS = ['除權息日期', '代號', '現金股利', '每仟股無償配股', '現金增資股數', '現金增資認購價', '原股東認購股數', '按持股比例仟股認購']
const exRow = ({ date, code = '9999', cash = '0', stockPerK = '0', subShares = '0', subPrice = '0', origShares = '0', perKSub = '0' }) =>
  [rocSlash(date), code, cash, stockPerK, subShares, subPrice, origShares, perKSub]
const makeExDailyQ = (start, end, rows) => ({
  stat: 'ok',
  date: `${ymd(start)}~${ymd(end)}`,
  tables: [{ fields: FIELDS, totalCount: rows.length, data: rows }],
})
const writeJson = (p, v) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, `${JSON.stringify(v, null, 2)}\n`, 'utf8') }
const tmpDir = (t, prefix) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  return dir
}
const makeFetcher = (handler) => async (url) => {
  const u = new URL(url)
  const start = u.searchParams.get('startDate').replaceAll('/', '-')
  const end = u.searchParams.get('endDate').replaceAll('/', '-')
  const body = await handler(start, end)
  return { json: body, raw_sha256: sha256(JSON.stringify(body)) }
}

test('35 天定案規則：已滿 35 天舊月不重問，未滿 35 天與當月同日再跑仍會問，底表不動', async (t) => {
  const dir = tmpDir(t, 'tpex-m-settle-')
  const { basePath, livePath } = tpexLedgerPaths(dir)
  writeJson(basePath, {
    windows: [
      { from: '2026-07-01', to: '2026-07-31', source: 'exDailyQ', as_of: '2026-09-04', source_sha256: 'a'.repeat(64), row_count: 0 },
      { from: '2026-08-01', to: '2026-08-31', source: 'exDailyQ', as_of: '2026-10-04', source_sha256: 'b'.repeat(64), row_count: 0 },
    ],
    events: {},
    covered_from: '2026-07-01',
    covered_to: '2026-08-31',
    gaps: [],
  })
  const baseBefore = fs.readFileSync(basePath, 'utf8')
  const queried = []
  const fetcher = makeFetcher((s, e) => { queried.push(`${s}~${e}`); return makeExDailyQ(s, e, []) })
  const r1 = await updateTpexLedger({ podcastDir: dir, now: new Date('2026-10-05T18:30:00+08:00'), fetcher, alert: async () => ({ action: 'disabled' }) })
  assert.equal(r1.ok, true)
  // 7 月 as_of 2026-09-04 >= 2026-07-31 + 35d -> 跳過；8 月 as_of 2026-10-04 < 2026-10-05 -> 重問；9 月、10 月必問
  assert.deepEqual(queried, ['2026-08-01~2026-08-31', '2026-09-01~2026-09-30', '2026-10-01~2026-10-05'])
  // 同日再跑：沒有「今天問過就跳過」，9 月與 10 月仍會再問；8 月已滿 35 天不再問
  queried.length = 0
  const r2 = await updateTpexLedger({ podcastDir: dir, now: new Date('2026-10-05T20:10:00+08:00'), fetcher, alert: async () => ({ action: 'disabled' }) })
  assert.equal(r2.ok, true)
  assert.deepEqual(queried, ['2026-09-01~2026-09-30', '2026-10-01~2026-10-05'])
  assert.equal(fs.readFileSync(basePath, 'utf8'), baseBefore)
  const live = JSON.parse(fs.readFileSync(livePath, 'utf8'))
  assert.equal(live.covered_to, '2026-10-05')
})

test('某月失敗：該月不動且裁切舊跨月窗，其他月照換、回失敗；下次再跑自動補回', async (t) => {
  const dir = tmpDir(t, 'tpex-m-fail-')
  const { basePath, livePath } = tpexLedgerPaths(dir)
  writeJson(basePath, {
    windows: [{ from: '2026-08-01', to: '2026-09-30', source: 'legacy' }],
    events: {
      '9999': [{ date: '2026-08-10', cash: 1, stock_ratio: 0, sub_ratio: 0, sub_price: 0 }],
      '9998': [{ date: '2026-09-10', cash: 2, stock_ratio: 0, sub_ratio: 0, sub_price: 0 }],
    },
    covered_from: '2026-08-01',
    covered_to: '2026-09-30',
    gaps: [],
  })
  const r1 = await updateTpexLedger({
    podcastDir: dir,
    now: new Date('2026-10-05T18:30:00+08:00'),
    fetcher: makeFetcher((s, e) => {
      if (s === '2026-08-01') throw new Error('network down')
      if (s === '2026-09-01') return makeExDailyQ(s, e, [exRow({ date: '2026-09-10', code: '9998', cash: '2' })])
      return makeExDailyQ(s, e, [exRow({ date: '2026-10-02', code: '9997', cash: '3' })])
    }),
    alert: async () => ({ action: 'disabled' }),
  })
  assert.equal(r1.ok, false)
  assert.equal(r1.failedChunks.length, 1)
  assert.equal(r1.failedChunks[0].from, '2026-08-01')
  const live1 = JSON.parse(fs.readFileSync(livePath, 'utf8'))
  assert.equal(live1.events['9999'][0].cash, 1)
  assert.equal(live1.events['9997'][0].cash, 3)

  // CLI 沒抓全時結束碼非 0
  const cli = spawnSync(process.execPath, [path.join(import.meta.dirname, 'build-corporate-action-ledger.mjs'), '--update', '--podcast-dir', dir, '--now', '2026-10-05T20:10:00+08:00'], {
    env: { ...process.env, PODCAST_OFFICIAL_OFFLINE: '1' },
    encoding: 'utf8',
  })
  assert.notEqual(cli.status, 0)

  // 下次 8 月恢復：自動補回
  const r2 = await updateTpexLedger({
    podcastDir: dir,
    now: new Date('2026-10-06T18:30:00+08:00'),
    fetcher: makeFetcher((s, e) => {
      if (s === '2026-08-01') return makeExDailyQ(s, e, [exRow({ date: '2026-08-10', code: '9999', cash: '1' })])
      if (s === '2026-09-01') return makeExDailyQ(s, e, [exRow({ date: '2026-09-10', code: '9998', cash: '2' })])
      return makeExDailyQ(s, e, [exRow({ date: '2026-10-02', code: '9997', cash: '3' })])
    }),
    alert: async () => ({ action: 'disabled' }),
  })
  assert.equal(r2.ok, true)
  const live2 = JSON.parse(fs.readFileSync(livePath, 'utf8'))
  assert.ok(live2.windows.some((w) => w.from === '2026-08-01' && w.to === '2026-08-31' && w.source === 'exDailyQ'))
})

test('讀不懂→下週恢復成別的數字：1 筆修訂、1 則彙整通知；失敗保留未通知下次重送；官方移除記 after:null', async (t) => {
  const dir = tmpDir(t, 'tpex-m-rev-')
  const { basePath, livePath } = tpexLedgerPaths(dir)
  writeJson(basePath, {
    windows: [{ from: '2026-08-01', to: '2026-08-10', source: 'legacy' }],
    events: {
      '9999': [{ date: '2026-08-03', cash: 11.68780816, stock_ratio: 0, sub_ratio: 0, sub_price: 0 }],
      '9998': [{ date: '2026-08-05', cash: 2, stock_ratio: 0, sub_ratio: 0, sub_price: 0 }],
    },
    covered_from: '2026-08-01',
    covered_to: '2026-08-10',
    gaps: [],
  })
  const alerts = []
  const alertFn = (action) => async (payload) => { alerts.push(payload); return { action } }

  // 第 1 週：9999 現金股利讀不懂（註4）、9998 正常 → 9999 進 excluded 且保留 last，0 筆修訂
  const r1 = await updateTpexLedger({
    podcastDir: dir,
    now: new Date('2026-08-14T18:30:00+08:00'),
    fetcher: makeFetcher((s, e) => makeExDailyQ(s, e, [
      exRow({ date: '2026-08-03', code: '9999', cash: '註4' }),
      exRow({ date: '2026-08-05', code: '9998', cash: '2' }),
    ])),
    alert: alertFn('notified'),
  })
  assert.equal(r1.ok, true)
  const d1 = JSON.parse(fs.readFileSync(livePath, 'utf8'))
  assert.equal(d1.events['9999'], undefined)
  assert.equal(d1.excluded[0].stock_id, '9999')
  assert.equal(d1.excluded[0].last.cash, 11.68780816)
  assert.equal(d1.revisions.length, 0)
  assert.equal(alerts.length, 0)

  // 第 2 週：9999 恢復成 11.66059068；通知暫時 disabled → 寫入 1 筆修訂（notified: false）
  await updateTpexLedger({
    podcastDir: dir,
    now: new Date('2026-08-21T18:30:00+08:00'),
    fetcher: makeFetcher((s, e) => makeExDailyQ(s, e, [
      exRow({ date: '2026-08-03', code: '9999', cash: '11.66059068' }),
      exRow({ date: '2026-08-05', code: '9998', cash: '2' }),
    ])),
    alert: alertFn('disabled'),
  })
  const d2 = JSON.parse(fs.readFileSync(livePath, 'utf8'))
  assert.equal(d2.excluded.length, 0)
  assert.equal(d2.events['9999'][0].cash, 11.66059068)
  assert.equal(d2.revisions.length, 1)
  assert.equal(d2.revisions[0].before.cash, 11.68780816)
  assert.equal(d2.revisions[0].after.cash, 11.66059068)
  assert.equal(d2.revisions[0].notified, false)

  // 第 3 週：送達成功 → notified 變 true；9998 被官方移除 → 新增 after:null 修訂並一次彙整
  alerts.length = 0
  await updateTpexLedger({
    podcastDir: dir,
    now: new Date('2026-08-28T18:30:00+08:00'),
    fetcher: makeFetcher((s, e) => makeExDailyQ(s, e, [
      exRow({ date: '2026-08-03', code: '9999', cash: '11.66059068' }),
    ])),
    alert: alertFn('notified'),
  })
  assert.equal(alerts.length, 2)
  assert.match(alerts[0].body, /9999.*11\.68780816→11\.66059068/u)
  assert.match(alerts[1].body, /9998.*官方移除/u)
  const d3 = JSON.parse(fs.readFileSync(livePath, 'utf8'))
  assert.equal(d3.revisions.length, 2)
  assert.equal(d3.revisions[1].after, null)
  assert.equal(d3.revisions.every((r) => r.notified === true), true)

  // 第 4 週：不再重複通知
  alerts.length = 0
  await updateTpexLedger({
    podcastDir: dir,
    now: new Date('2026-09-04T18:30:00+08:00'),
    fetcher: makeFetcher((s, e) => makeExDailyQ(s, e, s === '2026-08-01' ? [exRow({ date: '2026-08-03', code: '9999', cash: '11.66059068' })] : [])),
    alert: alertFn('notified'),
  })
  assert.equal(alerts.length, 0)
})

test('日期讀不懂→進 excluded 且不誤報移除；下週補回就解除', async (t) => {
  const dir = tmpDir(t, 'tpex-m-date-')
  const { basePath, livePath } = tpexLedgerPaths(dir)
  writeJson(basePath, {
    windows: [{ from: '2026-08-01', to: '2026-08-10', source: 'legacy' }],
    events: { '9999': [{ date: '2026-08-03', cash: 5, stock_ratio: 0, sub_ratio: 0, sub_price: 0 }] },
    covered_from: '2026-08-01',
    covered_to: '2026-08-10',
    gaps: [],
  })
  await updateTpexLedger({
    podcastDir: dir,
    now: new Date('2026-08-14T18:30:00+08:00'),
    fetcher: makeFetcher((s, e) => makeExDailyQ(s, e, [['BADDATE', '9999', '5', '0', '0', '0', '0', '0']])),
    alert: async () => ({ action: 'notified' }),
  })
  const d1 = JSON.parse(fs.readFileSync(livePath, 'utf8'))
  assert.equal(d1.excluded[0].date, null)
  assert.equal(d1.excluded[0].from, '2026-08-01')
  assert.equal(d1.excluded[0].to, '2026-08-31')
  assert.equal(d1.revisions.length, 0)

  await updateTpexLedger({
    podcastDir: dir,
    now: new Date('2026-08-21T18:30:00+08:00'),
    fetcher: makeFetcher((s, e) => makeExDailyQ(s, e, [exRow({ date: '2026-08-03', code: '9999', cash: '5' })])),
    alert: async () => ({ action: 'notified' }),
  })
  const d2 = JSON.parse(fs.readFileSync(livePath, 'utf8'))
  assert.equal(d2.excluded.length, 0)
  assert.equal(d2.events['9999'][0].cash, 5)
  assert.equal(d2.revisions.length, 0)
})

test('真的寫檔函式 atomicWriteJson 換名前被砍：舊檔還在且暫存檔已清理', async (t) => {
  const dir = tmpDir(t, 'tpex-m-crash-')
  const { basePath, livePath } = tpexLedgerPaths(dir)
  writeJson(basePath, { windows: [{ from: '2026-08-01', to: '2026-08-05', source: 'legacy' }], events: {}, covered_from: '2026-08-01', covered_to: '2026-08-05', gaps: [] })
  writeJson(livePath, { windows: [{ from: '2026-08-01', to: '2026-08-05', source: 'exDailyQ' }], events: { '9999': [{ date: '2026-08-03', cash: 1, stock_ratio: 0, sub_ratio: 0, sub_price: 0 }] }, covered_from: '2026-08-01', covered_to: '2026-08-05', gaps: [] })
  const orig = fs.readFileSync(livePath, 'utf8')
  let sawTemp = false
  t.mock.method(fs, 'renameSync', (from) => {
    sawTemp = fs.existsSync(from)
    throw new Error('SIMULATED_CRASH_BEFORE_RENAME')
  })
  await assert.rejects(
    () => updateTpexLedger({
      podcastDir: dir,
      now: new Date('2026-08-14T18:30:00+08:00'),
      fetcher: makeFetcher((s, e) => makeExDailyQ(s, e, [exRow({ date: '2026-08-03', code: '9999', cash: '2' })])),
      alert: async () => ({ action: 'disabled' }),
    }),
    /SIMULATED_CRASH_BEFORE_RENAME/u,
  )
  assert.equal(sawTemp, true)
  assert.equal(fs.readFileSync(livePath, 'utf8'), orig)
  assert.deepEqual(fs.readdirSync(path.dirname(livePath)).filter((n) => n.includes('.tmp-')), [])
})

test('假時鐘 11/05 底表→每週五重播（抽掉一週＋休市空月）到 12/31 18:30 補齊全集', async (t) => {
  const dir = tmpDir(t, 'tpex-m-replay-')
  const { basePath, livePath } = tpexLedgerPaths(dir)
  writeJson(basePath, { windows: [{ from: '2026-10-01', to: '2026-11-05', source: 'legacy' }], events: {}, covered_from: '2026-10-01', covered_to: '2026-11-05', gaps: [] })
  const truth = [
    { date: '2026-11-06', code: '9999', cash: '1' },
    { date: '2026-11-20', code: '9998', cash: '2' },
    { date: '2026-12-18', code: '9997', cash: '3' },
    { date: '2026-12-31', code: '9999', cash: '4' },
  ]
  const fetcher = makeFetcher((s, e) => makeExDailyQ(s, e, truth.filter((ev) => ev.date >= s && ev.date <= e).map(exRow)))
  for (const d of ['2026-11-06', '2026-11-13', /* skip 11-20 */ '2026-11-27', '2026-12-04', '2026-12-11', '2026-12-18', '2026-12-25', '2026-12-31']) {
    const r = await updateTpexLedger({ podcastDir: dir, now: new Date(`${d}T18:30:00+08:00`), fetcher, alert: async () => ({ action: 'disabled' }) })
    assert.equal(r.ok, true, `${d}: ${JSON.stringify(r.failedChunks)}`)
  }
  const live = JSON.parse(fs.readFileSync(livePath, 'utf8'))
  assert.equal(live.covered_to, '2026-12-31')
  assert.deepEqual(
    Object.entries(live.events).flatMap(([c, list]) => list.map((e) => `${c}:${e.date}:${e.cash}`)).sort(),
    ['9997:2026-12-18:3', '9998:2026-11-20:2', '9999:2026-11-06:1', '9999:2026-12-31:4'],
  )
})

test('非四碼代號（如六碼假代號 00999B）：官方無或有該列皆逐字保留、無修訂、無通知', async (t) => {
  const dir = tmpDir(t, 'tpex-m-non4-')
  const { basePath, livePath } = tpexLedgerPaths(dir)
  const etfEvent = { date: '2026-08-12', cash: 0.45, stock_ratio: 0, sub_ratio: 0, sub_price: 0, kind: '除息', source: 'legacy' }
  const etfExcluded = { stock_id: '00999B', date: '2026-08-20', field: '現金股利', reason: 'legacy note', from: '2026-08-01', to: '2026-08-31', last: null }
  writeJson(basePath, {
    windows: [{ from: '2026-08-01', to: '2026-08-20', source: 'legacy' }],
    events: {
      '00999B': [etfEvent],
      '9999': [{ date: '2026-08-03', cash: 2, stock_ratio: 0, sub_ratio: 0, sub_price: 0 }],
    },
    excluded: [etfExcluded],
    covered_from: '2026-08-01',
    covered_to: '2026-08-20',
    gaps: [],
  })
  const alerts = []
  const alertFn = async (p) => { alerts.push(p); return { action: 'notified' } }

  // 1) 官方回應沒有 00999B
  const r1 = await updateTpexLedger({
    podcastDir: dir,
    now: new Date('2026-08-21T18:30:00+08:00'),
    fetcher: makeFetcher((s, e) => makeExDailyQ(s, e, [exRow({ date: '2026-08-03', code: '9999', cash: '2' })])),
    alert: alertFn,
  })
  assert.equal(r1.ok, true)
  const d1 = JSON.parse(fs.readFileSync(livePath, 'utf8'))
  assert.deepEqual(d1.events['00999B'], [etfEvent])
  assert.deepEqual(d1.excluded, [etfExcluded])
  assert.deepEqual(d1.revisions, [])
  assert.equal(alerts.length, 0)

  // 2) 官方回應有 00999B 且數字不同：仍逐字保留、無修訂、無通知
  const r2 = await updateTpexLedger({
    podcastDir: dir,
    now: new Date('2026-08-28T18:30:00+08:00'),
    fetcher: makeFetcher((s, e) => makeExDailyQ(s, e, [
      exRow({ date: '2026-08-03', code: '9999', cash: '2' }),
      exRow({ date: '2026-08-12', code: '00999B', cash: '9.99' }),
    ])),
    alert: alertFn,
  })
  assert.equal(r2.ok, true)
  const d2 = JSON.parse(fs.readFileSync(livePath, 'utf8'))
  assert.deepEqual(d2.events['00999B'], [etfEvent])
  assert.deepEqual(d2.excluded, [etfExcluded])
  assert.deepEqual(d2.revisions, [])
  assert.equal(alerts.length, 0)
})

test('B1 官方回空表或少 3 筆以上先不換；少 2 筆照換並記修訂；閏年 2028-02 正確算到 2/29', async (t) => {
  const dir = tmpDir(t, 'tpex-m-drop-')
  const { basePath, livePath } = tpexLedgerPaths(dir)
  const makeEvents = (n) => ({
    '9999': Array.from({ length: n }, (_, i) => ({ date: `2026-08-${String(i + 1).padStart(2, '0')}`, cash: i + 1, stock_ratio: 0, sub_ratio: 0, sub_price: 0 })),
  })
  writeJson(basePath, { windows: [{ from: '2026-08-01', to: '2026-08-31', source: 'legacy' }], events: makeEvents(6), covered_from: '2026-08-01', covered_to: '2026-08-31', gaps: [] })

  // 1) 回空表（stat ok、0 列）→ 整月不動、不記 window、failedChunks 有原因
  const rEmpty = await updateTpexLedger({
    podcastDir: dir,
    now: new Date('2026-08-31T18:30:00+08:00'),
    fetcher: makeFetcher((s, e) => makeExDailyQ(s, e, [])),
    alert: async () => ({ action: 'disabled' }),
  })
  assert.equal(rEmpty.ok, false)
  assert.match(rEmpty.failedChunks[0].error, /官方這次少了 6 筆，先不換/u)
  assert.equal(fs.existsSync(livePath), false)

  // 2) 剛好少 3 筆 → 整月不動、不記 window
  const r3 = await updateTpexLedger({
    podcastDir: dir,
    now: new Date('2026-08-31T20:10:00+08:00'),
    fetcher: makeFetcher((s, e) => makeExDailyQ(s, e, [1, 2, 3].map((i) => exRow({ date: `2026-08-0${i}`, cash: String(i) })))),
    alert: async () => ({ action: 'disabled' }),
  })
  assert.equal(r3.ok, false)
  assert.match(r3.failedChunks[0].error, /官方這次少了 3 筆，先不換/u)
  assert.equal(fs.existsSync(livePath), false)

  // 2b) 混合壞日期：6 筆回 3 筆好的＋1 筆日期讀不懂 → 不抵銷，照樣算少 3 筆不換
  const rBadMix = await updateTpexLedger({
    podcastDir: dir,
    now: new Date('2026-08-31T20:20:00+08:00'),
    fetcher: makeFetcher((s, e) => makeExDailyQ(s, e, [
      ...[1, 2, 3].map((i) => exRow({ date: `2026-08-0${i}`, cash: String(i) })),
      ['BADDATE', '9999', '4', '0', '0', '0', '0', '0'],
    ])),
    alert: async () => ({ action: 'disabled' }),
  })
  assert.equal(rBadMix.ok, false)
  assert.match(rBadMix.failedChunks[0].error, /官方這次少了 3 筆，先不換/u)
  assert.equal(fs.existsSync(livePath), false)

  // 3) 剛好少 2 筆 → 照換並記 2 筆 after:null 修訂
  const r2 = await updateTpexLedger({
    podcastDir: dir,
    now: new Date('2026-08-31T21:10:00+08:00'),
    fetcher: makeFetcher((s, e) => makeExDailyQ(s, e, [1, 2, 3, 4].map((i) => exRow({ date: `2026-08-0${i}`, cash: String(i) })))),
    alert: async () => ({ action: 'disabled' }),
  })
  assert.equal(r2.ok, true)
  const live = JSON.parse(fs.readFileSync(livePath, 'utf8'))
  assert.equal(live.events['9999'].length, 4)
  assert.equal(live.revisions.filter((r) => r.after === null).length, 2)

  // 4) 閏年 2028-02 使用 addCalendarDays 正確查 2028-02-01~2028-02-29
  const leapDir = tmpDir(t, 'tpex-m-leap-')
  const leapPaths = tpexLedgerPaths(leapDir)
  writeJson(leapPaths.basePath, { windows: [{ from: '2028-02-01', to: '2028-02-28', source: 'legacy' }], events: {}, covered_from: '2028-02-01', covered_to: '2028-02-28', gaps: [] })
  const queried = []
  await updateTpexLedger({
    podcastDir: leapDir,
    now: new Date('2028-03-01T18:30:00+08:00'),
    fetcher: makeFetcher((s, e) => { queried.push(`${s}~${e}`); return makeExDailyQ(s, e, []) }),
    alert: async () => ({ action: 'disabled' }),
  })
  assert.equal(queried[0], '2028-02-01~2028-02-29')
})

test('M1 並行寫入偵測：別人剛寫過 live 就不覆蓋', async (t) => {
  const dir = tmpDir(t, 'tpex-m-cas-')
  const { basePath, livePath } = tpexLedgerPaths(dir)
  writeJson(basePath, { windows: [{ from: '2026-08-01', to: '2026-08-05', source: 'legacy' }], events: { '9999': [{ date: '2026-08-03', cash: 1, stock_ratio: 0, sub_ratio: 0, sub_price: 0 }] }, covered_from: '2026-08-01', covered_to: '2026-08-05', gaps: [] })
  const writerBDoc = { windows: [{ from: '2026-08-01', to: '2026-08-31', source: 'exDailyQ' }], events: { '9999': [{ date: '2026-08-03', cash: 2, stock_ratio: 0, sub_ratio: 0, sub_price: 0 }] }, revisions: [{ stock_id: '9999', date: '2026-08-03', before: { cash: 1, stock_ratio: 0, sub_ratio: 0, sub_price: 0 }, after: { cash: 2, stock_ratio: 0, sub_ratio: 0, sub_price: 0 }, notified: true }], covered_from: '2026-08-01', covered_to: '2026-08-31', gaps: [] }
  await assert.rejects(
    () => updateTpexLedger({
      podcastDir: dir,
      now: new Date('2026-08-14T18:30:00+08:00'),
      fetcher: makeFetcher((s, e) => { writeJson(livePath, writerBDoc); return makeExDailyQ(s, e, [exRow({ date: '2026-08-03', cash: '1' })]) }),
      alert: async () => ({ action: 'disabled' }),
    }),
    /別的程式剛寫過，這次不寫/u,
  )
  assert.deepEqual(JSON.parse(fs.readFileSync(livePath, 'utf8')), writerBDoc)
})

test('M2/M1 依發現時間分批＋once:true：18:30 送達寫檔失敗、20:10 新增修訂，9999 只收一次且 9998 另發一次', async (t) => {
  const dir = tmpDir(t, 'tpex-m-alert-once-')
  const { basePath, livePath } = tpexLedgerPaths(dir)
  writeJson(path.join(dir, 'data/production-notify/telegram-channel.json'), { enabled: true, env_file: '/abs/.env.local' })
  writeJson(basePath, {
    windows: [{ from: '2026-08-01', to: '2026-08-10', source: 'legacy' }],
    events: {
      '9999': [{ date: '2026-08-03', cash: 1, stock_ratio: 0, sub_ratio: 0, sub_price: 0 }],
      '9998': [{ date: '2026-08-04', cash: 1, stock_ratio: 0, sub_ratio: 0, sub_price: 0 }],
    },
    covered_from: '2026-08-01',
    covered_to: '2026-08-10',
    gaps: [],
  })
  const sentBodies = []
  const realAlert = (opts) => sendOpsAlert({ ...opts, transport: async (msg) => { sentBodies.push(msg.body); return { outcome: 'sent', channel: 'telegram' } } })
  const origRename = fs.renameSync
  let liveRenames = 0
  t.mock.method(fs, 'renameSync', (from, to) => {
    if (to === livePath && ++liveRenames === 2) throw new Error('SIMULATED_SECOND_WRITE_FAIL')
    return origRename(from, to)
  })
  const r1 = await updateTpexLedger({
    podcastDir: dir,
    now: new Date('2026-08-14T18:30:00+08:00'),
    env: {},
    fetcher: makeFetcher((s, e) => makeExDailyQ(s, e, [exRow({ date: '2026-08-03', code: '9999', cash: '2' }), exRow({ date: '2026-08-04', code: '9998', cash: '1' })])),
    alert: realAlert,
  })
  assert.equal(r1.ok, false)
  assert.match(r1.alertSaveError, /SIMULATED_SECOND_WRITE_FAIL/u)
  assert.equal(r1.revisionsPending, 1)
  assert.equal(sentBodies.length, 1)
  assert.equal(JSON.parse(fs.readFileSync(livePath, 'utf8')).revisions[0].notified, false)

  // 超過 1 小時再跑且多一筆 9998：9999 那批因同內文+once:true 回 deduped 不重送，9998 另批只送一次
  const r2 = await updateTpexLedger({
    podcastDir: dir,
    now: new Date('2026-08-14T20:10:00+08:00'),
    env: {},
    fetcher: makeFetcher((s, e) => makeExDailyQ(s, e, [exRow({ date: '2026-08-03', code: '9999', cash: '2' }), exRow({ date: '2026-08-04', code: '9998', cash: '2' })])),
    alert: realAlert,
  })
  assert.equal(r2.ok, true)
  assert.equal(r2.revisionsPending, 0)
  assert.equal(sentBodies.length, 2)
  assert.equal(sentBodies.filter((b) => b.includes('9999')).length, 1)
  assert.equal(sentBodies.filter((b) => b.includes('9998')).length, 1)
  assert.equal(JSON.parse(fs.readFileSync(livePath, 'utf8')).revisions.every((r) => r.notified === true), true)
})

test('小 4 修訂超過 20 筆只列前 20 筆並提示看 live 檔 revisions', async (t) => {
  const dir = tmpDir(t, 'tpex-m-cap20-')
  const { basePath } = tpexLedgerPaths(dir)
  const events = Object.fromEntries(Array.from({ length: 25 }, (_, i) => [String(9000 + i), [{ date: '2026-08-03', cash: 1, stock_ratio: 0, sub_ratio: 0, sub_price: 0 }]]))
  writeJson(basePath, { windows: [{ from: '2026-08-01', to: '2026-08-10', source: 'legacy' }], events, covered_from: '2026-08-01', covered_to: '2026-08-10', gaps: [] })
  const alerts = []
  const r = await updateTpexLedger({
    podcastDir: dir,
    now: new Date('2026-08-14T18:30:00+08:00'),
    fetcher: makeFetcher((s, e) => makeExDailyQ(s, e, Array.from({ length: 25 }, (_, i) => exRow({ date: '2026-08-03', code: String(9000 + i), cash: '2' })))),
    alert: async (p) => { alerts.push(p); return { action: 'notified' } },
  })
  assert.equal(r.ok, true)
  assert.equal(alerts.length, 1)
  const lines = alerts[0].body.split('\n')
  assert.equal(lines.length, 22)
  assert.match(lines[0], /^發現時間：2026-08-14 18:30:00$/u)
  assert.equal(lines[21], '還有 5 筆，看 live 檔的 revisions')
})

test('R4 B1 現金 1→2、2→1、1→2 三批：通知內文帶發現時間（台北時間到秒），實送 3 則不誤去重', async (t) => {
  const dir = tmpDir(t, 'tpex-m-r4-b1-')
  const { basePath, livePath } = tpexLedgerPaths(dir)
  writeJson(path.join(dir, 'data/production-notify/telegram-channel.json'), { enabled: true, env_file: '/abs/.env.local' })
  writeJson(basePath, {
    windows: [{ from: '2026-08-01', to: '2026-08-10', source: 'legacy' }],
    events: { '9999': [{ date: '2026-08-03', cash: 1, stock_ratio: 0, sub_ratio: 0, sub_price: 0 }] },
    covered_from: '2026-08-01',
    covered_to: '2026-08-10',
    gaps: [],
  })
  const sentBodies = []
  const realAlert = (opts) => sendOpsAlert({ ...opts, transport: async (msg) => { sentBodies.push(msg.body); return { outcome: 'sent', channel: 'telegram' } } })
  for (const [iso, cash] of [['2026-08-14T18:30:00+08:00', '2'], ['2026-08-14T20:10:00+08:00', '1'], ['2026-08-14T21:10:00+08:00', '2']]) {
    const r = await updateTpexLedger({
      podcastDir: dir,
      now: new Date(iso),
      env: {},
      fetcher: makeFetcher((s, e) => makeExDailyQ(s, e, [exRow({ date: '2026-08-03', code: '9999', cash })])),
      alert: realAlert,
    })
    assert.equal(r.ok, true)
    assert.equal(r.revisionsPending, 0)
  }
  assert.equal(sentBodies.length, 3)
  assert.match(sentBodies[0], /發現時間：2026-08-14 18:30:00/u)
  assert.match(sentBodies[1], /發現時間：2026-08-14 20:10:00/u)
  assert.match(sentBodies[2], /發現時間：2026-08-14 21:10:00/u)
  assert.equal(JSON.parse(fs.readFileSync(livePath, 'utf8')).revisions.every((r) => r.notified === true), true)
})

test('R5 B1 官方壞逗號 "1,2" 進 excluded 不寫入帳本；"1,234.5" 正常讀入；小 3 容差 2.4e-9 不算修訂', async (t) => {
  const dir = tmpDir(t, 'tpex-m-r5-b1-')
  const { basePath, livePath } = tpexLedgerPaths(dir)
  writeJson(basePath, { windows: [], events: {}, covered_from: null, covered_to: null, gaps: [] })
  const r = await updateTpexLedger({
    podcastDir: dir,
    now: new Date('2027-01-08T18:30:00+08:00'),
    fetcher: makeFetcher((s, e) => makeExDailyQ(s, e, [
      exRow({ date: '2027-01-05', code: '9999', cash: '1,2' }),
      exRow({ date: '2027-01-06', code: '9998', cash: '2' }),
      exRow({ date: '2027-01-07', code: '9997', cash: '1,234.5' }),
    ])),
    alert: async () => ({ action: 'disabled' }),
  })
  assert.equal(r.ok, true)
  const live = JSON.parse(fs.readFileSync(livePath, 'utf8'))
  assert.equal(live.events['9999'], undefined)
  assert.equal(live.excluded.length, 1)
  assert.equal(live.excluded[0].stock_id, '9999')
  assert.equal(live.excluded[0].field, '現金股利')
  assert.equal(live.events['9998'][0].cash, 2)
  assert.equal(live.events['9997'][0].cash, 1234.5)

  // 小 3：差 2.4e-9 (<= 1e-8) 不算修訂、不通知；差 0.027 才記修訂與通知
  const tolDir = tmpDir(t, 'tpex-m-r5-tol-')
  const tolPaths = tpexLedgerPaths(tolDir)
  writeJson(tolPaths.basePath, {
    windows: [{ from: '2026-08-01', to: '2026-08-10', source: 'legacy' }],
    events: { '9999': [{ date: '2026-08-03', cash: 11.68780816, stock_ratio: 0, sub_ratio: 0, sub_price: 0 }] },
    covered_from: '2026-08-01',
    covered_to: '2026-08-10',
    gaps: [],
  })
  const alerts = []
  const alertFn = async (p) => { alerts.push(p); return { action: 'notified' } }
  await updateTpexLedger({
    podcastDir: tolDir,
    now: new Date('2026-08-14T18:30:00+08:00'),
    fetcher: makeFetcher((s, e) => makeExDailyQ(s, e, [exRow({ date: '2026-08-03', code: '9999', cash: '11.6878081624' })])),
    alert: alertFn,
  })
  assert.equal(JSON.parse(fs.readFileSync(tolPaths.livePath, 'utf8')).revisions.length, 0)
  assert.equal(alerts.length, 0)

  await updateTpexLedger({
    podcastDir: tolDir,
    now: new Date('2026-08-21T18:30:00+08:00'),
    fetcher: makeFetcher((s, e) => makeExDailyQ(s, e, [exRow({ date: '2026-08-03', code: '9999', cash: '11.66059068' })])),
    alert: alertFn,
  })
  assert.equal(JSON.parse(fs.readFileSync(tolPaths.livePath, 'utf8')).revisions.length, 1)
  assert.equal(alerts.length, 1)
})

test('Stack1 重 1：六筆舊事件回同六筆（前三筆 cash="1,2"、後三筆正常）→ 前三筆進 excluded 舊值失效，後三筆照換；真少三筆照舊拒換', async (t) => {
  const dir = tmpDir(t, 'tpex-m-stack1-m1-')
  const { basePath, livePath } = tpexLedgerPaths(dir)
  writeJson(basePath, {
    windows: [{ from: '2026-08-01', to: '2026-08-31', source: 'legacy' }],
    events: {
      '9999': Array.from({ length: 6 }, (_, i) => ({ date: `2026-08-0${i + 1}`, cash: i + 1, stock_ratio: 0, sub_ratio: 0, sub_price: 0 })),
    },
    covered_from: '2026-08-01',
    covered_to: '2026-08-31',
    gaps: [],
  })

  // 1) 官方真的少回三筆 → 照舊整月拒換
  const rMissing = await updateTpexLedger({
    podcastDir: dir,
    now: new Date('2026-08-31T18:30:00+08:00'),
    fetcher: makeFetcher((s, e) => makeExDailyQ(s, e, [4, 5, 6].map((i) => exRow({ date: `2026-08-0${i}`, cash: String(i) })))),
    alert: async () => ({ action: 'disabled' }),
  })
  assert.equal(rMissing.ok, false)
  assert.match(rMissing.failedChunks[0].error, /官方這次少了 3 筆，先不換/u)
  assert.equal(fs.existsSync(livePath), false)

  // 2) 官方回同六筆，前三筆壞數字 "1,2"、後三筆正常 → 不整月拒換；前三筆進 excluded 且舊值失效，後三筆照換
  const rBad3 = await updateTpexLedger({
    podcastDir: dir,
    now: new Date('2026-08-31T20:10:00+08:00'),
    fetcher: makeFetcher((s, e) => makeExDailyQ(s, e, [
      ...[1, 2, 3].map((i) => exRow({ date: `2026-08-0${i}`, cash: '1,2' })),
      ...[4, 5, 6].map((i) => exRow({ date: `2026-08-0${i}`, cash: String(i) })),
    ])),
    alert: async () => ({ action: 'disabled' }),
  })
  assert.equal(rBad3.ok, true)
  const live = JSON.parse(fs.readFileSync(livePath, 'utf8'))
  assert.deepEqual(live.events['9999'].map((e) => [e.date, e.cash]), [['2026-08-04', 4], ['2026-08-05', 5], ['2026-08-06', 6]])
  assert.deepEqual(live.excluded.map((x) => [x.stock_id, x.date, x.field]).sort(), [
    ['9999', '2026-08-01', '現金股利'],
    ['9999', '2026-08-02', '現金股利'],
    ['9999', '2026-08-03', '現金股利'],
  ])
})

test('Stack1 小 2：修訂通知沒送成時印 stderr「修訂通知沒送出，下次再送」並回 notify_pending: true，ok 維持 true', async (t) => {
  const dir = tmpDir(t, 'tpex-m-stack1-s2-')
  const { basePath } = tpexLedgerPaths(dir)
  writeJson(basePath, {
    windows: [{ from: '2026-08-01', to: '2026-08-10', source: 'legacy' }],
    events: { '9999': [{ date: '2026-08-03', cash: 1, stock_ratio: 0, sub_ratio: 0, sub_price: 0 }] },
    covered_from: '2026-08-01',
    covered_to: '2026-08-10',
    gaps: [],
  })
  const stderrLines = []
  t.mock.method(console, 'error', (...args) => stderrLines.push(args.join(' ')))
  const r1 = await updateTpexLedger({
    podcastDir: dir,
    now: new Date('2026-08-14T18:30:00+08:00'),
    fetcher: makeFetcher((s, e) => makeExDailyQ(s, e, [exRow({ date: '2026-08-03', code: '9999', cash: '2' })])),
    alert: async () => ({ action: 'send_failed', error: 'NETWORK_ERROR' }),
  })
  assert.equal(r1.ok, true)
  assert.equal(r1.notify_pending, true)
  assert.equal(r1.revisionsPending, 1)
  assert.ok(stderrLines.includes('修訂通知沒送出，下次再送'))
  stderrLines.length = 0
  const r2 = await updateTpexLedger({
    podcastDir: dir,
    now: new Date('2026-08-14T20:10:00+08:00'),
    fetcher: makeFetcher((s, e) => makeExDailyQ(s, e, [exRow({ date: '2026-08-03', code: '9999', cash: '2' })])),
    alert: async () => { throw new Error('boom') },
  })
  assert.equal(r2.ok, true)
  assert.equal(r2.notify_pending, true)
  assert.equal(r2.revisionsPending, 1)
  assert.ok(stderrLines.includes('修訂通知沒送出，下次再送'))
})

test('Stack2 重 1：首次就讀不懂的三筆（last:null）下次官方回空表仍算少 3 筆不換；變好後照換清掉 excluded', async (t) => {
  const dir = tmpDir(t, 'tpex-m-stack2-m1-')
  const { basePath, livePath } = tpexLedgerPaths(dir)
  writeJson(basePath, { windows: [], events: {}, covered_from: null, covered_to: null, gaps: [] })

  // 18:30：三筆首次就讀不懂（last:null）
  const r1 = await updateTpexLedger({
    podcastDir: dir,
    now: new Date('2027-01-08T18:30:00+08:00'),
    fetcher: makeFetcher((s, e) => makeExDailyQ(s, e, ['9999', '9998', '9997'].map((code) => exRow({ date: '2027-01-06', code, cash: '1,2' })))),
    alert: async () => ({ action: 'disabled' }),
  })
  assert.equal(r1.ok, true)
  const d1 = JSON.parse(fs.readFileSync(livePath, 'utf8'))
  assert.equal(d1.excluded.length, 3)
  assert.equal(d1.excluded.every((x) => x.last === null), true)
  assert.deepEqual(d1.events, {})

  // 20:10 情況 A：官方回空表 → 仍算少 3 筆，整月不換、excluded 三筆還在
  const rEmpty = await updateTpexLedger({
    podcastDir: dir,
    now: new Date('2027-01-08T20:10:00+08:00'),
    fetcher: makeFetcher((s, e) => makeExDailyQ(s, e, [])),
    alert: async () => ({ action: 'disabled' }),
  })
  assert.equal(rEmpty.ok, false)
  assert.match(rEmpty.failedChunks[0].error, /官方這次少了 3 筆，先不換/u)
  assert.equal(JSON.parse(fs.readFileSync(livePath, 'utf8')).excluded.length, 3)

  // 20:10 情況 B：三筆都變好 → 照換、excluded 清掉
  const rFixed = await updateTpexLedger({
    podcastDir: dir,
    now: new Date('2027-01-08T20:10:00+08:00'),
    fetcher: makeFetcher((s, e) => makeExDailyQ(s, e, [['9999', '1'], ['9998', '2'], ['9997', '3']].map(([code, cash]) => exRow({ date: '2027-01-06', code, cash })))),
    alert: async () => ({ action: 'disabled' }),
  })
  assert.equal(rFixed.ok, true)
  const d3 = JSON.parse(fs.readFileSync(livePath, 'utf8'))
  assert.deepEqual(d3.excluded, [])
  assert.equal(d3.events['9999'][0].cash, 1)
  assert.equal(d3.events['9998'][0].cash, 2)
  assert.equal(d3.events['9997'][0].cash, 3)
})
