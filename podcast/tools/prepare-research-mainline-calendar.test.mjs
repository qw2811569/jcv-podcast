import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createHash } from 'node:crypto'

import { prepareResearchMainlineCalendar } from './prepare-research-mainline-calendar.mjs'

const REAL = path.resolve(import.meta.dirname, '..')
const EVAL = 'data/strategy-evaluation'
const CALENDAR = 'ep60/research-mainline-trading-calendar-2026-10-02.json'
const RAW = fs.readFileSync(path.join(REAL, 'ep58/下週族群風向/twse-holiday-schedule.json'))
const hash = value => createHash('sha256').update(value).digest('hex')
const NOW = new Date('2026-10-02T17:00:00+08:00')

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'calendar-refresh-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const copy = (from, to = from) => {
    fs.mkdirSync(path.dirname(path.join(root, to)), { recursive: true })
    fs.copyFileSync(path.join(REAL, from), path.join(root, to))
  }
  for (const name of ['research-mainline-shadow-policy-v1.json', 'research-mainline-shadow-policy-v2.json',
    'research-mainline-shadow-policy-v3.json', 'research-mainline-shadow-v2-amendment-authority-2026-09-25.json',
    'research-mainline-shadow-v3-amendment-authority-2026-09-26.json', 'research-mainline-shadow-index.json']) copy(`${EVAL}/${name}`)
  const indexPath = path.join(root, EVAL, 'research-mainline-shadow-index.json')
  const index = JSON.parse(fs.readFileSync(indexPath))
  index.entries = index.entries.filter(entry => entry.cohort_kind !== 'WEEKLY' || entry.sequence <= 4)
  index.reviews = []
  fs.writeFileSync(indexPath, JSON.stringify(index, null, 2))
  fs.writeFileSync(path.join(root, 'episode-registry.json'), JSON.stringify({ active_episode: 'ep60', episodes: { ep60: { slot_type: 'fri', air_date: '2026-10-02' } } }))
  fs.mkdirSync(path.join(root, 'ep60'), { recursive: true })
  fs.writeFileSync(path.join(root, CALENDAR), RAW)
  return { root, write(relative, bytes) { const file = path.join(root, relative); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, bytes) } }
}

function officialControl(overrides = {}) {
  return { source_type: 'TWSE_HOLIDAY_SCHEDULE_REFRESH', revision: 'twse-refetch-2026-10-23T08:00:00Z',
    reason: 'external conflict requires official annual source revalidation', expected_current_sha256: hash(RAW), ...overrides }
}

function notice() {
  return { source_type: 'EXTERNAL_MARKET_CLOSURE_NOTICE', source_url: 'https://stock.landbank.com.tw/example',
    retrieved_at: '2026-10-23T01:00:00Z', sha256: 'a'.repeat(64), affected_date: '2026-10-23', markets: ['TWSE', 'TAIFEX'] }
}

function refreshedRaw() {
  const rows = JSON.parse(RAW)
  rows.push({ Name: '因颱風休市', Date: '1151023', Weekday: '五', Description: '全日休市' })
  return Buffer.from(JSON.stringify(rows))
}

const response = bytes => new Response(bytes, { status: 200, headers: { 'content-type': 'application/json; charset=utf-8' } })
const consumedBrief = () => ({ schema_version: 'cowork-brief/v1', episode: 'ep60',
  required_inputs: [{ role: 'calendar', path: CALENDAR, sha256: hash(RAW) }] })

test('外部公告只能形成衝突，不合成 TWSE raw，原 bytes 保持不變', async t => {
  const f = fixture(t)
  const result = await prepareResearchMainlineCalendar({ podcastDir: f.root, episode: 'ep60', now: NOW, write: true,
    sourceControl: notice(), request: async () => { throw Error('must not fetch') } })
  assert.equal(result.status, 'SOURCE_CONFLICT_UNSUPPORTED')
  assert.equal(result.conflict.affected_date, '2026-10-23')
  assert.deepEqual(fs.readFileSync(path.join(f.root, CALENDAR)), RAW)
})

test('具名 official revision 對未消費集做 CAS refresh、保存舊原件，重跑 exact no-op', async t => {
  const f = fixture(t)
  const next = refreshedRaw()
  let calls = 0
  const options = { podcastDir: f.root, episode: 'ep60', now: NOW, write: true, sourceControl: officialControl(),
    request: async () => { calls += 1; return response(next) } }
  const first = await prepareResearchMainlineCalendar(options)
  assert.equal(first.status, 'REFRESHED')
  assert.equal(first.previous_sha256, hash(RAW))
  assert.deepEqual(fs.readFileSync(path.join(f.root, first.history_path)), RAW)
  assert.deepEqual(fs.readFileSync(path.join(f.root, CALENDAR)), next)
  const second = await prepareResearchMainlineCalendar({ ...options,
    sourceControl: officialControl({ expected_current_sha256: hash(next) }) })
  assert.equal(second.status, 'READY')
  assert.equal(second.source_state, 'refresh_identical')
  assert.equal(calls, 2)
})

test('真檔案中的 brief/issuance SHA pin 擋 refresh，不呼叫來源、不改 bytes', async t => {
  for (const pin of ['ep60/cowork/brief.research.json', 'ep60/research-mainline-shadow-issuance.json']) {
    await t.test(pin, async t2 => {
      const f = fixture(t2)
      f.write(pin, JSON.stringify(pin.endsWith('brief.research.json') ? consumedBrief() : {
        contract_version: 'research-mainline-shadow-issuance-v3', episode: 'ep60', source_refs: [{ role: 'CALENDAR', path: CALENDAR, sha256: hash(RAW) }],
      }))
      let calls = 0
      const result = await prepareResearchMainlineCalendar({ podcastDir: f.root, episode: 'ep60', now: NOW, write: true,
        sourceControl: officialControl(), request: async () => { calls++; return response(refreshedRaw()) } })
      assert.equal(result.status, 'CONSUMED_PIN_BLOCKED')
      assert.equal(calls, 0)
      assert.deepEqual(fs.readFileSync(path.join(f.root, CALENDAR)), RAW)
    })
  }
})

test('fetch 期間新增 consumed pin 或改 registry 都 fail closed，不覆寫', async t => {
  for (const race of ['pin', 'registry']) {
    await t.test(race, async t2 => {
      const f = fixture(t2)
      const result = await prepareResearchMainlineCalendar({ podcastDir: f.root, episode: 'ep60', now: NOW, write: true,
        sourceControl: officialControl(), request: async () => {
          if (race === 'pin') f.write('ep60/cowork/brief.research.json', JSON.stringify(consumedBrief()))
          else f.write('episode-registry.json', JSON.stringify({ active_episode: 'ep61', episodes: { ep60: { slot_type: 'fri', air_date: '2026-10-02' } } }))
          return response(refreshedRaw())
        } })
      assert.equal(result.status, 'SOURCE_RACE_BLOCKED')
      assert.deepEqual(fs.readFileSync(path.join(f.root, CALENDAR)), RAW)
    })
  }
})

test('不可達、redirect、錯 content-type/year/損毀皆不假 READY 且不覆寫', async t => {
  const cases = [
    async () => { throw Error('offline') },
    async () => ({ ok: true, redirected: true, headers: new Headers({ 'content-type': 'application/json' }), arrayBuffer: async () => RAW }),
    async () => new Response(RAW, { status: 200, headers: { 'content-type': 'text/html' } }),
    async () => response(Buffer.from(JSON.stringify([{ Name: '放假', Date: '1140101', Weekday: '三', Description: '' }]))),
    async () => response(Buffer.from('{broken')),
  ]
  for (const request of cases) {
    const f = fixture(t)
    const result = await prepareResearchMainlineCalendar({ podcastDir: f.root, episode: 'ep60', now: NOW, write: true,
      sourceControl: officialControl(), request })
    assert.equal(result.status, 'SOURCE_UNAVAILABLE')
    assert.deepEqual(fs.readFileSync(path.join(f.root, CALENDAR)), RAW)
  }
})

test('symlink calendar path 與不完整 control 皆拒絕', async t => {
  const f = fixture(t)
  fs.unlinkSync(path.join(f.root, CALENDAR))
  fs.symlinkSync(path.join(REAL, 'ep58/下週族群風向/twse-holiday-schedule.json'), path.join(f.root, CALENDAR))
  await assert.rejects(() => prepareResearchMainlineCalendar({ podcastDir: f.root, episode: 'ep60', now: NOW, write: true,
    sourceControl: officialControl(), request: async () => response(refreshedRaw()) }), /symlink/u)

  const clean = fixture(t)
  const invalid = await prepareResearchMainlineCalendar({ podcastDir: clean.root, episode: 'ep60', now: NOW, write: true,
    sourceControl: { source_type: 'TWSE_HOLIDAY_SCHEDULE_REFRESH' }, request: async () => response(refreshedRaw()) })
  assert.equal(invalid.status, 'SOURCE_INVALID')
  assert.deepEqual(fs.readFileSync(path.join(clean.root, CALENDAR)), RAW)
})

test('缺日曆也先驗休市衝突／control；拒絕前零 fetch、零寫入', async t => {
  for (const [control, expected] of [
    [{ ...notice(), affected_date: '2026-10-02' }, 'SOURCE_CONFLICT_UNSUPPORTED'],
    [{ source_type: 'TWSE_HOLIDAY_SCHEDULE_REFRESH' }, 'SOURCE_INVALID'],
    [officialControl(), 'SOURCE_INVALID'],
  ]) {
    const f = fixture(t)
    fs.unlinkSync(path.join(f.root, CALENDAR))
    const before = fs.readdirSync(path.join(f.root, 'ep60'))
    let calls = 0
    const result = await prepareResearchMainlineCalendar({ podcastDir: f.root, episode: 'ep60', now: NOW, write: true,
      sourceControl: control, request: async () => { calls++; return response(RAW) } })
    assert.equal(result.status, expected)
    assert.equal(calls, 0)
    assert.equal(fs.existsSync(path.join(f.root, CALENDAR)), false)
    assert.deepEqual(fs.readdirSync(path.join(f.root, 'ep60')), before)
    assert.equal(fs.existsSync(path.join(f.root, 'data/mainline-jobs')), false)
  }
})

test('state／brief／receipt 損毀、未知 shape 或已有 consumer 歷史，都不能證明未消費', async t => {
  for (const [relative, value, expected] of [
    ['data/mainline-jobs/ep60/state.json', '{broken-job-state', 'CONSUMPTION_STATE_UNPROVEN'],
    ['data/mainline-jobs/ep60/state.json', JSON.stringify({ contract_version: 'unknown' }), 'CONSUMPTION_STATE_UNPROVEN'],
    ['data/mainline-jobs/ep60/state.json', JSON.stringify({ contract_version: 'research-mainline-job-state-v0', window_key: null, stages: {}, runs: [] }), 'CONSUMED_PIN_BLOCKED'],
    ['ep60/cowork/brief.research.json', '{broken-brief', 'CONSUMPTION_STATE_UNPROVEN'],
    ['ep60/cowork/brief.research.json', JSON.stringify({ required_inputs: [] }), 'CONSUMPTION_STATE_UNPROVEN'],
    ['ep60/cowork/brief.research.json', JSON.stringify({ schema_version: 'cowork-brief/v1', episode: 'ep60', required_inputs: [] }), 'CONSUMED_PIN_BLOCKED'],
    ['ep60/production-run-receipt.json', '{broken-receipt', 'CONSUMPTION_STATE_UNPROVEN'],
    ['ep60/production-run-receipt.json', JSON.stringify({ unrecognized: true }), 'CONSUMPTION_STATE_UNPROVEN'],
    ['data/mainline-jobs/ep60/unknown-state.json', JSON.stringify({ unrecognized: true }), 'CONSUMPTION_STATE_UNPROVEN'],
  ]) {
    const f = fixture(t)
    f.write(relative, value)
    let calls = 0
    const result = await prepareResearchMainlineCalendar({ podcastDir: f.root, episode: 'ep60', now: NOW, write: true,
      sourceControl: officialControl(), request: async () => { calls++; return response(refreshedRaw()) } })
    assert.equal(result.status, expected, relative)
    assert.equal(calls, 0, relative)
    assert.deepEqual(fs.readFileSync(path.join(f.root, CALENDAR)), RAW, relative)
    assert.equal(fs.readFileSync(path.join(f.root, relative), 'utf8'), value, '原 state／receipt／brief 不可刪改')
    assert.equal(fs.existsSync(path.join(f.root, 'ep60/.calendar-source-history')), false)
  }
})
