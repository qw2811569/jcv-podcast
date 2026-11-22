import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { prepareIndustryMap, withIndustryMapLock } from '../prepare-industry-map.mjs'
import { industryMapEnabled, deferIndustryMap, resolveIndustryMapBinding } from './industry-map-binding.mjs'
import { syntheticImapPacket, syntheticImapReader } from '../testlib/industry-map-packet-fixture.mjs'

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'imap-binding-'))
  t.after(() => fs.rmSync(root, { force: true, recursive: true }))
  const contract = { episode: 63, episodeArg: 'ep63', slotType: 'wed', registry: { air_date: '2026-10-14' } }
  const options = { podcastDir: root, contract }
  const prepare = { podcastDir: root, episode: 'ep63', mode: 'freeze', expectedDate: '2026-10-14', reader: syntheticImapReader() }
  return { root, options, prepare }
}

test('registry 集數、slot、實際星期共同控制啟用範圍', () => {
  const c = { episode: 63, slotType: 'wed', registry: { air_date: '2026-10-14' } }
  assert.equal(industryMapEnabled(c), true)
  for (const value of [{ ...c, episode: 61 }, { ...c, slotType: 'fri' }, { ...c, registry: { air_date: '2026-10-16' } }]) assert.equal(industryMapEnabled(value), false)
})

test('read-only 不建 consumed；writer 與 importer 共鎖，已有 marker 不抓新版', t => {
  const f = fixture(t), receipt = prepareIndustryMap(f.prepare)
  assert.equal(receipt.plan.report, 'ready')
  const b = resolveIndustryMapBinding(f.options)
  assert.equal(fs.existsSync(path.join(f.root, 'ep63/cowork/industry-map-consumed.json')), false)
  withIndustryMapLock(f.root, () => {
    assert.throws(() => resolveIndustryMapBinding(f.options), /IMAP_IMPORT_LOCKED/)
    assert.throws(() => prepareIndustryMap(f.prepare), /IMAP_IMPORT_LOCKED/)
  })
  assert.deepEqual(resolveIndustryMapBinding({ ...f.options, consume: true }), b)
  const repeat = prepareIndustryMap({ ...f.prepare, reader: () => assert.fail('已消費不抓新版') })
  assert.equal(repeat.packetSha256, b.packetSha256)
  assert.deepEqual(resolveIndustryMapBinding(f.options), b)
})

for (const mutation of ['missing-receipt', 'date', 'status', 'sha', 'schema', 'missing-marker', 'receipt-drift']) test(`拒絕失效 freeze binding：${mutation}`, t => {
  const f = fixture(t), receipt = prepareIndustryMap(f.prepare)
  const file = path.join(f.root, receipt.receiptPath)
  if (mutation === 'receipt-drift') {
    resolveIndustryMapBinding({ ...f.options, consume: true })
    fs.appendFileSync(file, '\n')
  } else if (mutation === 'missing-marker') {
    fs.writeFileSync(path.join(f.root, 'ep63/cowork/brief.research.json'), '{}')
  } else if (mutation === 'missing-receipt') fs.unlinkSync(file)
  else if (mutation === 'sha' || mutation === 'schema') {
    const packetFile = path.join(f.root, 'ep63/cowork/industry-map-packet.json')
    if (mutation === 'sha') fs.appendFileSync(packetFile, '\n')
    else fs.writeFileSync(packetFile, '{}')
  } else {
    const d = JSON.parse(fs.readFileSync(file))
    if (mutation === 'date') d.expectedMarketTradeDate = '2026-10-13'
    if (mutation === 'status') d.candidate.status = 'stale'
    fs.writeFileSync(file, JSON.stringify(d))
  }
  assert.throws(() => resolveIndustryMapBinding(f.options), /IMAP_BINDING_/)
})

test('沒有合格 packet 明報延後，不讀 cache，已延後不接 late packet', t => {
  const f = fixture(t)
  assert.throws(() => resolveIndustryMapBinding(f.options), /FREEZE_OR_DEFERRAL_MISSING/)
  deferIndustryMap({ podcastDir: f.root, episode: 'ep63', expectedDate: '2026-10-14', reason: 'fixture' })
  const b = resolveIndustryMapBinding({ ...f.options, consume: true })
  assert.equal(b.state, 'deferred')
  const result = prepareIndustryMap({ ...f.prepare, reader: () => assert.fail('延後後不得偷抓補缺') })
  assert.equal(result.plan.reason, 'consumed-without-frozen')
  fs.writeFileSync(path.join(f.root, 'ep63/cowork/industry-map-packet.json'), JSON.stringify(syntheticImapPacket()))
  assert.throws(() => resolveIndustryMapBinding(f.options), /DEFERRED_EDITION_CHANGED/)
})

for (const protection of ['recording-binding.json', 'cowork/recording-completed.json', 'published', 'recorded']) test(`importer 零 reader 呼叫保護 ${protection}`, t => {
  const f = fixture(t)
  if (protection.includes('.json')) {
    const file = path.join(f.root, 'ep63', protection)
    fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, '{}')
  } else fs.writeFileSync(path.join(f.root, 'episode-registry.json'), JSON.stringify({ episodes: { ep63: { status: protection } } }))
  assert.throws(() => prepareIndustryMap({ ...f.prepare, reader: () => assert.fail('不可取件') }), /IMAP_RECORDED_PROTECTED/)
})

test('critical-early scope 不另封鎖；status 仍要求 normal/OK 且同 release，拒絕未知狀態', t => {
  const f = fixture(t)
  const reader = syntheticImapReader()
  const early = command => {
    const r = reader(command)
    if (command.startsWith('release ')) r.stdout = Buffer.from(JSON.stringify({ ...JSON.parse(r.stdout), scope: 'critical-early' }))
    return r
  }
  assert.equal(prepareIndustryMap({ ...f.prepare, reader: early }).plan.report, 'ready')
  const rejected = fixture(t)
  assert.equal(prepareIndustryMap({ ...rejected.prepare, reader: syntheticImapReader(undefined, { status: 'earlyWaiting' }) }).plan.reason, 'status-unknown')
})
