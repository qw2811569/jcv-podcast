#!/usr/bin/env node
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

import { readTpexLedger, selectTpexEvents, tpexLedgerPaths } from './tpex-corporate-actions.mjs'

const writeJson = (filePath, value) => {
  fs.mkdirSync(path.dirname(filePath), { recursive: true })
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8')
}

test('readTpexLedger：兩檔皆無回 null；只有底表讀底表；live 存在只讀 live 不合併', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tpex-thin-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const { basePath, livePath } = tpexLedgerPaths(dir)

  assert.equal(readTpexLedger({ podcastDir: dir }).ledger, null)

  writeJson(basePath, { events: { '9999': [{ date: '2026-08-03', cash: 2, stock_ratio: 0, sub_ratio: 0, sub_price: 0 }] } })
  const rBase = readTpexLedger({ podcastDir: dir })
  assert.equal(rBase.hasLive, false)
  assert.equal(rBase.sourcePath, basePath)
  assert.equal(rBase.ledger.events['9999'][0].cash, 2)

  writeJson(livePath, { events: { '9998': [{ date: '2026-08-10', cash: 3, stock_ratio: 0, sub_ratio: 0, sub_price: 0 }] }, excluded: [] })
  const rLive = readTpexLedger({ podcastDir: dir })
  assert.equal(rLive.hasLive, true)
  assert.equal(rLive.sourcePath, livePath)
  assert.equal(rLive.ledger.events['9999'], undefined)
  assert.equal(rLive.ledger.events['9998'][0].cash, 3)
})

test('readTpexLedger：live JSON 壞掉、缺 events 或 excluded 不是 array 一律報錯指明檔名，不退回底表', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tpex-thin-bad-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const { basePath, livePath } = tpexLedgerPaths(dir)
  writeJson(basePath, { events: { '9999': [] } })

  fs.mkdirSync(path.dirname(livePath), { recursive: true })
  fs.writeFileSync(livePath, '{"events":', 'utf8')
  assert.throws(() => readTpexLedger({ podcastDir: dir }), /JSON.*tpex-corporate-actions\.live\.json/iu)

  writeJson(livePath, { windows: [] })
  assert.throws(() => readTpexLedger({ podcastDir: dir }), /events.*tpex-corporate-actions\.live\.json/iu)

  writeJson(livePath, { events: {}, excluded: {} })
  assert.throws(() => readTpexLedger({ podcastDir: dir }), /excluded.*tpex-corporate-actions\.live\.json/iu)
})

test('selectTpexEvents：有日期／無日期 excluded 重疊判斷與 ignoreKeys 覆蓋', () => {
  const ledger = {
    events: {
      '9999': [{ date: '2026-08-10', cash: 2, stock_ratio: 0, sub_ratio: 0, sub_price: 0 }],
      '9998': [{ date: '2026-08-12', cash: 3, stock_ratio: 0, sub_ratio: 0, sub_price: 0 }],
      '9997': [{ date: '2026-08-14', cash: 4, stock_ratio: 0, sub_ratio: 0, sub_price: 0 }],
      '9996': [{ date: '2026-08-16', cash: 5, stock_ratio: 0, sub_ratio: 0, sub_price: 0 }],
      '9995': [{ date: '2026-08-18', cash: 6, stock_ratio: 0, sub_ratio: 0, sub_price: 0 }],
    },
    excluded: [
      { stock_id: '9998', date: '2026-08-11', field: 'cash', reason: 'bad', from: '2026-08-01', to: '2026-08-31', last: null },
      { stock_id: '9997', date: '2026-07-10', field: 'cash', reason: 'out', from: '2026-07-01', to: '2026-07-31', last: null },
      { stock_id: '9996', date: null, field: '除權息日期', reason: 'bad date', from: '2026-08-01', to: '2026-08-31', last: null },
      { stock_id: '9995', date: null, field: '除權息日期', reason: 'other month', from: '2026-07-01', to: '2026-07-31', last: null },
    ],
  }
  const sel = selectTpexEvents(ledger, { start: '2026-08-01', end: '2026-08-21', includeStart: true })
  assert.deepEqual([...sel.excludedCodes].sort(), ['9996', '9998'])
  assert.deepEqual([...sel.events.keys()].sort(), ['9995', '9997', '9999'])

  const withIgnore = selectTpexEvents(ledger, {
    start: '2026-08-01', end: '2026-08-21', includeStart: true, ignoreKeys: new Set(['9998:2026-08-11']),
  })
  assert.deepEqual([...withIgnore.excludedCodes].sort(), ['9996'])
  assert.equal(withIgnore.events.get('9998')[0].cash, 3)
})
