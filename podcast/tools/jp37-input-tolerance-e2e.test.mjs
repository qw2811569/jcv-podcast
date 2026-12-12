import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

import { twseEventRows } from './collect-reveal-scan.mjs'
import { prepareRevealInputs } from './prepare-reveal-inputs.mjs'
import { deliverDriveCandidate } from './lib/drive-candidate-delivery.mjs'
import { emitRoundSkipAlert } from './lib/input-tolerance.mjs'

const sha = (buf) => crypto.createHash('sha256').update(buf).digest('hex')

function makeTemp(t, prefix = 'jp37-e2e-') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  return dir
}

function writeRaw(root, rel, content) {
  const p = path.join(root, rel)
  fs.mkdirSync(path.dirname(p), { recursive: true })
  const buf = Buffer.isBuffer(content) ? content : Buffer.from(typeof content === 'string' ? content : JSON.stringify(content))
  fs.writeFileSync(p, buf)
  return { path: rel, sha256: sha(buf), bytes: buf.length, base64: buf.toString('base64') }
}

test('E2E Path 1 (EP78 fixture): 跳過非本集壞列；舊週損毀檔案與核心 B-class 門照舊阻斷', async (t) => {
  // Non-target row with invalid reason/date skips; target row with invalid data still throws
  const skipped = []
  const response = {
    stat: 'OK',
    title: '股票減資恢復買賣參考價格',
    strDate: '20250821',
    endDate: '20260821',
    fields: ['恢復買賣日期', '股票代號'],
    data: [
      ['待定', '9999'],
      ['115年08月19日', '2330'],
    ],
  }
  const rows = twseEventRows(
    response,
    'TWSE TWTAUU',
    new Set(['2330']),
    { start: '2025-08-21', end: '2026-08-21' },
    { responseWindow: { start: '2025-08-21', end: '2026-08-21' }, requireBindableBody: true, skipped },
  )
  assert.equal(skipped.length, 1)
  assert.equal(skipped[0].stock_id, '9999')
  assert.equal(rows[0][1], '2330')

  // B-gate: target stock with unparseable date in twseEventRows still throws
  assert.throws(
    () => twseEventRows(
      { ...response, data: [['待定', '2330']] },
      'TWSE TWTAUU',
      new Set(['2330']),
      { start: '2025-08-21', end: '2026-08-21' },
      { responseWindow: { start: '2025-08-21', end: '2026-08-21' }, requireBindableBody: true, skipped: [] },
    ),
    /恢復買賣日期無法解析/u,
  )

  // prepareRevealInputs skips older corrupt Friday while preserving newest 2 Fridays, fails closed on newest
  const root = makeTemp(t)
  writeRaw(root, 'tools/episode-types.json', fs.readFileSync(path.join(import.meta.dirname, 'episode-types.json')))
  const cardSha = writeRaw(root, 'ep78/card.html', '<html><body>card</body></html>').sha256
  writeRaw(root, 'ep74/published-calls.json', '{corrupt-older-friday')
  writeRaw(root, 'ep76/published-calls.json', { episode: 'EP76', window: { start: '2026-11-23', end: '2026-11-27' }, calls: [] })
  writeRaw(root, 'ep78/published-calls.json', {
    episode: 'EP78',
    forecast_role_policy: 'quadrants-v2',
    window: { start: '2026-12-07', end: '2026-12-11' },
    card_source: 'ep78/card.html',
    card_sha256: cardSha,
    source: 'owner-ruled-card',
    calls: [{ code: '2330', call_id: 'EP78-2330', scored: true }],
  })
  writeRaw(root, 'ep78/forecast-contracts.json', {
    episode: 'EP78',
    parent_population: 'published-calls.json',
    window: { start: '2026-12-07', end: '2026-12-11' },
    evaluation_order: ['data_pending', 'invalidation', 'threshold', 'large_hit_upgrade'],
    benchmark: 'TAIEX',
    profile_snapshots: { default: { id: 'default' } },
    contracts: [{ call_id: 'EP78-2330', contract_profile: 'default' }],
  })
  writeRaw(root, 'episode-registry.json', {
    schema_version: 1,
    active_episode: 'ep80',
    episodes: {
      ep74: { episode: 74, air_date: '2026-11-20', weekday: 'fri', slot_type: 'fri', previous_published_episode: 'ep73', status: 'published', exception: null },
      ep76: { episode: 76, air_date: '2026-11-27', weekday: 'fri', slot_type: 'fri', previous_published_episode: 'ep74', status: 'published', exception: null },
      ep78: { episode: 78, air_date: '2026-12-04', weekday: 'fri', slot_type: 'fri', previous_published_episode: 'ep76', status: 'published', exception: null },
      ep80: { episode: 80, air_date: '2026-12-11', weekday: 'fri', slot_type: 'fri', previous_published_episode: 'ep78', status: 'in_production', exception: null },
    },
  })

  // C-P1-01 已依 RULING-4 拿出範圍：第三近及更早的週五壞檔照原版停，不跳過。
  assert.throws(
    () => prepareRevealInputs({ podcastDir: root, episodeArg: 'ep80', sourceArg: 'previous-window', priceStart: '2026-12-04' }),
    /JSON/iu,
  )

  writeRaw(root, 'ep78/published-calls.json', '{corrupt-newest-friday')
  assert.throws(
    () => prepareRevealInputs({ podcastDir: root, episodeArg: 'ep80', sourceArg: 'previous-window', priceStart: '2026-12-04' }),
    /JSON/iu,
  )
})

test('E2E Path 3: UTF-8 壞字元告警＋非阻斷與 B-class 收據漂移拒收', async (t) => {
  // Path 3 delivery + C-P3-05 + non-blocking alert
  const root = makeTemp(t)
  writeRaw(root, 'tools/episode-types.json', fs.readFileSync(path.join(import.meta.dirname, 'episode-types.json')))
  const podcastDir = path.join(root, 'podcast')
  const input = path.join(root, 'received')
  const candidateRoot = path.join(root, 'candidates')
  fs.mkdirSync(podcastDir)
  fs.mkdirSync(input)
  fs.mkdirSync(candidateRoot)
  const badUtf8 = Buffer.from([0x23, 0x20, 0xff, 0xfe, 0x0a])
  const okUtf8 = Buffer.from('# OK\n', 'utf8')
  const files = [
    { name: 'broadcast-script.md', buf: badUtf8, driveId: 'id-1' },
    { name: 'title-and-description.md', buf: okUtf8, driveId: 'id-2' },
    { name: 'candidate-review.md', buf: okUtf8, driveId: 'id-3' },
  ].map(({ name, buf, driveId }) => {
    const p = path.join(input, name)
    fs.writeFileSync(p, buf)
    return { name, path: p, sha256: sha(buf), bytes: buf.length, driveId }
  })
  const receipt = { schema: 'drive-candidate-receive/v1', episode: 'ep77', revision: 1, complete: true, files, warnings: [] }
  const receiptPath = path.join(input, 'receipt.json')
  fs.writeFileSync(receiptPath, JSON.stringify(receipt))
  const selection = {
    episode: 'ep77', selection_reason: 'LATEST_COMPLETE', selected_revision: 1,
    latest_seen_revision: 1, latest_complete_revision: 1,
    revisions: [{ revision: 1, receipt: receiptPath, complete: true }],
  }
  const delivAlerts = []
  const delivRes = await deliverDriveCandidate({
    receipt,
    receiptPath,
    selection,
    episode: 'ep77',
    revision: 1,
    podcastDir,
    candidateRoot,
    readIdentity: async () => ({ episode: 'ep77', entry: { air_date: '2026-12-02', status: 'in_production' } }),
    notify: async (m) => { delivAlerts.push(m); throw new Error('ALERT_DOWN') },
  })
  assert.equal(delivRes.status, 'DELIVERED')
  assert.equal(delivRes.diagnostics.checks[0].status, 'ERROR')
  assert.equal(delivAlerts.length, 1)

  // Path 3 B-gate: tampering receipt bytes still rejected
  fs.writeFileSync(receiptPath, JSON.stringify({ ...receipt, episode: 'ep78' }))
  await assert.rejects(
    deliverDriveCandidate({
      receipt,
      receiptPath,
      selection,
      episode: 'ep77',
      revision: 1,
      podcastDir,
      candidateRoot,
      readIdentity: async () => ({ episode: 'ep77', entry: { air_date: '2026-12-02', status: 'in_production' } }),
    }),
    /CANDIDATE_RECEIPT_DRIFT/u,
  )

  // Direct emitRoundSkipAlert resilience
  const alertRes = await emitRoundSkipAlert({
    podcastDir,
    pathLabel: 'e2e',
    episode: 'ep80',
    skippedCount: 1,
    totalCount: 3,
    items: ['item1'],
    notify: async () => { throw new Error('OFFLINE') },
  })
  assert.equal(alertRes.ok, false)
  assert.match(alertRes.body, /跳過 1 項、共 3 項/u)
})
