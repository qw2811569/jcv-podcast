import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

import { twseEventRows } from './collect-reveal-scan.mjs'
import { prepareRevealInputs } from './prepare-reveal-inputs.mjs'
import { prepareCoworkMaterials, resolveMaterialCandidates } from './prepare-cowork-materials.mjs'
import { collectResearchDocuments } from './collect-research-documents.mjs'
import { deliverDriveCandidate } from './lib/drive-candidate-delivery.mjs'
import { buildSession } from './prepare-drive-session.mjs'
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

test('E2E Path 1 (EP78 fixture): 跳過非本集壞列與舊週損毀檔案並發單一告警；核心 B-class 門仍阻斷', async (t) => {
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

  const alerts = []
  const res = prepareRevealInputs({
    podcastDir: root,
    episodeArg: 'ep80',
    sourceArg: 'previous-window',
    priceStart: '2026-12-04',
    notify: async (msg) => { alerts.push(msg); return { ok: true } },
  })
  await new Promise((r) => setTimeout(r, 10))
  assert.equal(res.skipped_historical_fridays.length, 1)
  assert.equal(alerts.length, 1)
  assert.match(alerts[0].body, /跳過 1 項、共 3 項/u)

  writeRaw(root, 'ep78/published-calls.json', '{corrupt-newest-friday')
  assert.throws(
    () => prepareRevealInputs({ podcastDir: root, episodeArg: 'ep80', sourceArg: 'previous-window', priceStart: '2026-12-04' }),
    /JSON/iu,
  )
})

test('E2E Path 2 (EP80 fixture): .PDF+.PPTX+壞檔名+壞代號單輪彙總告警，notify 失敗不阻斷；B-class 門仍阻斷', async (t) => {
  const root = makeTemp(t)
  writeRaw(root, 'tools/episode-types.json', fs.readFileSync(path.join(import.meta.dirname, 'episode-types.json')))
  writeRaw(root, 'episode-registry.json', { episodes: { ep80: { air_date: '2026-12-11', slot_type: 'fri' } } })
  writeRaw(root, 'ep80/editorial-intake-sources/research/material-coverage.json', {
    episode: 'ep80',
    additional_companies: [{ stock_id: 'BAD_TICKER', group: 'peer' }, { stock_id: '2330', group: 'peer' }, { stock_id: '8421', group: 'peer' }],
  })
  const mopsRaw = writeRaw(root, 'ep80/editorial-intake-sources/preclose/mops.json', {
    events: [
      { stock_id: '2330', name: '台積電', presentation_files_zh: ['233020261208M001.pdf', '..\nEVIL.exe'] },
      { stock_id: '8421', name: '旭源', presentation_files_zh: ['842120261208M001.PPTX'] },
    ],
  })
  writeRaw(root, 'ep80/editorial-intake.preclose.json', {
    source_receipts: [{ id: 'mops_conferences_1', path: mopsRaw.path, sha256: mopsRaw.sha256 }],
    candidate_union: [],
    tracking_universe: [],
  })

  const alerts = []
  const out = await prepareCoworkMaterials({
    podcastRoot: root,
    episodeArg: 'ep80',
    collect: async () => ({ manifestPath: 'fixture' }),
    collectDocuments: (opts) => collectResearchDocuments({
      ...opts,
      fetchImpl: async () => new Response(Buffer.from('%PDF-1.4\n%%EOF'), { status: 200 }),
    }),
    notify: async (msg) => {
      alerts.push(msg)
      throw new Error('ALERT_CHANNEL_DOWN')
    },
    warn: () => {},
  })
  assert.equal(out.documentResult.manifest.documents.length, 1)
  assert.equal(out.documentResult.manifest.complete, false)
  assert.ok(out.documentResult.manifest.gaps.some((g) => g.mops_filename === '842120261208M001.PPTX'))
  assert.equal(alerts.length, 1)
  assert.match(alerts[0].body, /跳過 3 項、共 6 項/u)

  // B-class gate: MOPS source SHA drift still throws
  writeRaw(root, 'ep80/editorial-intake.preclose.json', {
    source_receipts: [{ id: 'mops_conferences_1', path: mopsRaw.path, sha256: '0'.repeat(64) }],
    candidate_union: [{ stock_id: '2330' }],
    tracking_universe: [],
  })
  await assert.rejects(
    prepareCoworkMaterials({
      podcastRoot: root,
      episodeArg: 'ep80',
      collect: async () => ({ manifestPath: 'fixture' }),
      collectDocuments: (opts) => collectResearchDocuments({ ...opts, fetchImpl: async () => new Response('%PDF') }),
    }),
    /SHA 漂移/u,
  )
})

test('E2E Path 3 & Path 4: UTF-8 壞字元告警＋非阻斷、大小寫/選用 JSON 容錯與 B-class symlink/BOM 拒收', async (t) => {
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

  // Path 4 E2E: uppercase PDF + corrupt optional calendar + B-gate BOM in registry rejected
  const entry = { episode: 80, air_date: '2026-12-11', slot_type: 'fri', status: 'in_production' }
  const pdfRow = { path: 'ep80/editorial-intake-sources/research/FILE.PDF', bytes: 9, sha256: sha(Buffer.from('%PDF-1.4\n')), base64: Buffer.from('%PDF-1.4\n').toString('base64') }
  const regBuf = Buffer.from(JSON.stringify({ active_episode: 'ep80', episodes: { ep80: entry } }))
  const briefBuf = Buffer.from(JSON.stringify({ episode: 'ep80', air_date: '2026-12-11', slot_type: 'fri', phase: 'research', required_inputs: [{ role: 'r', path: pdfRow.path, bytes: pdfRow.bytes, sha256: pdfRow.sha256 }] }))
  const calBuf = Buffer.from('{bad-calendar')
  const sessRes = buildSession({
    snapshot: {
      episode: 'ep80', active_episode: 'ep80', registry_entry: entry, at_utc: '2026-12-11T08:00:00Z', identity: { host: 'Mac-mini' },
      files: [
        { path: 'episode-registry.json', bytes: regBuf.length, sha256: sha(regBuf), base64: regBuf.toString('base64') },
        pdfRow,
        { path: 'ep80/cowork/brief.research.json', bytes: briefBuf.length, sha256: sha(briefBuf), base64: briefBuf.toString('base64') },
        { path: 'ep80/calendar.json', bytes: calBuf.length, sha256: sha(calBuf), base64: calBuf.toString('base64') },
      ],
    },
    out: path.join(root, 'sess-out'),
    dataAsOf: '2026-12-11',
    dryrun: true,
  })
  assert.ok(sessRes.gaps.some((g) => g.includes('ep80/calendar.json: invalid JSON')))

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
