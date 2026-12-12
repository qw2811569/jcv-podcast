import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { buildSession, keptOutOfInbox } from './prepare-drive-session.mjs'
import { MAC_FORMAL_ROOT, MAC_LOCAL_SOURCE, planCardMaterials, buildCardMaterials } from './lib/drive-session/card-materials.mjs'
import { sendOpsAlert, OPS_STATE_REL } from './send-ops-alert.mjs'
import { chunkPlan } from './read-drive-formal-inputs.mjs'

const sha = raw => crypto.createHash('sha256').update(raw).digest('hex')

function makeSnapshot({ episode = 'ep80', airDate = '2026-12-11', slot = 'fri', extras = {} } = {}) {
  const entry = { episode: Number(episode.slice(2)), air_date: airDate, slot_type: slot, status: 'in_production', previous_published_episode: 'ep78' }
  const reg = {
    active_episode: episode,
    episodes: {
      [episode]: entry,
      ep78: { episode: 78, air_date: '2026-12-04', slot_type: 'fri', status: 'published' },
      ep79: { episode: 79, air_date: '2026-12-09', slot_type: 'wed', status: 'published' },
    },
  }
  const reqRaw = Buffer.from(JSON.stringify({ ok: 1 }) + '\n')
  const files = {
    'episode-registry.json': Buffer.from(JSON.stringify(reg, null, 2) + '\n'),
    [`${episode}/research/REPORT.PDF`]: Buffer.from('%PDF-1.4\n'),
    [`${episode}/weekly-scorecard-delivery.json`]: Buffer.from(JSON.stringify({ episode, window: { end: airDate } })),
    [`${episode}/weekly-scorecard-${airDate}-data.CSV`]: Buffer.from('code\n2330\n'),
    [`${episode}/cowork/brief.research.json`]: Buffer.from(JSON.stringify({
      episode, air_date: airDate, slot_type: slot, phase: 'research', data_as_of: airDate,
      required_inputs: [
        { path: `${episode}/research/REPORT.PDF`, bytes: Buffer.byteLength('%PDF-1.4\n'), sha256: sha(Buffer.from('%PDF-1.4\n')) },
        { path: `${episode}/slides/DECK.PPTX`, bytes: 99, sha256: 'c'.repeat(64) },
      ],
    })),
    'ep78/published-calls.json': Buffer.from(JSON.stringify({ episode: 'EP78', source: 'legacy' })),
    'ep78/frozen-calls.json': Buffer.from(JSON.stringify({ episode: 'ep78' })),
    'ep78/forecast-contracts.json': Buffer.from(JSON.stringify({ episode: 'ep78' })),
    'ep78/event-forward-register.json': Buffer.from(JSON.stringify({ events: [] })),
    'ep78/每週台股大小事/card-data.json': Buffer.from(JSON.stringify({ episode: 'ep78' })),
    [`${episode}/下週族群風向/card-data.json`]: Buffer.from(JSON.stringify({ episode })),
    ...extras,
  }
  void reqRaw
  return {
    episode,
    active_episode: episode,
    registry_entry: entry,
    at_utc: `${airDate}T08:00:00Z`,
    identity: { kind: MAC_LOCAL_SOURCE, host_uuid_sha256: 'a'.repeat(64), volume_uuid_sha256: 'b'.repeat(64), root: MAC_FORMAL_ROOT },
    files: Object.entries(files).map(([p, raw]) => ({
      path: p,
      bytes: raw.length,
      sha256: sha(raw),
      base64: raw.toString('base64'),
      readback: { host: MAC_LOCAL_SOURCE, path: `${MAC_FORMAL_ROOT}/${p}`, sha256: sha(raw) },
    })),
    gaps: [`${episode}/slides/DECK.PPTX:unsupported_format`],
    card_gaps: [],
  }
}

test('A-P4-06 & C-P4-01: uppercase extensions route cleanly, MIME matches uploader lower() contract, and PPTX in required_inputs stays non-blocking gap', t => {
  for (const upper of ['ep80/card.PNG', 'ep80/card.HTML', 'ep80/font.TTF']) assert.equal(keptOutOfInbox(upper), true)
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'jp38-sess-'))
  t.after(() => fs.rmSync(out, { recursive: true, force: true }))
  const snap = makeSnapshot()
  const res = buildSession({ snapshot: snap, out: path.join(out, 'pkt'), dataAsOf: '2026-12-11', macLocal: true })
  assert.equal(res.core_ready, true)
  assert.equal(res.status, 'READY_PARTIAL')
  assert.ok(res.gaps.includes('ep80/slides/DECK.PPTX:unsupported_format'))
  const manifest = JSON.parse(fs.readFileSync(res.manifest, 'utf8'))
  const pdfRow = manifest.files.find(r => r.source === 'ep80/research/REPORT.PDF')
  const csvRow = manifest.files.find(r => r.source === 'ep80/weekly-scorecard-2026-12-11-data.CSV')
  assert.equal(pdfRow.mime_type, 'application/pdf')
  assert.equal(csvRow.mime_type, 'text/csv')
})

test('A-P4-07: corrupt optional JSON and null calendar events isolate into gaps while core registry/brief stay strict', t => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'jp38-opt-'))
  t.after(() => fs.rmSync(out, { recursive: true, force: true }))
  const snap = makeSnapshot({
    extras: {
      'ep80/reveal-daily.json': Buffer.from('{bad-json'),
      'ep80/calendar.json': Buffer.from(JSON.stringify({ events: [null, { local_date: '2026-12-14' }] })),
    },
  })
  const res = buildSession({ snapshot: snap, out: path.join(out, 'pkt'), dataAsOf: '2026-12-11', macLocal: true })
  assert.equal(res.core_ready, true)
  assert.ok(res.other_gaps.includes('ep80/reveal-daily.json: invalid JSON'))

  // B-class: corrupt brief.research.json still throws
  const badBrief = makeSnapshot({ extras: { 'ep80/cowork/brief.research.json': Buffer.from('{bad-brief') } })
  assert.throws(() => buildSession({ snapshot: badBrief, out: path.join(out, 'bad-brief'), dataAsOf: '2026-12-11', macLocal: true }))
})

test('A-P4-08 & A-P4-09: card-materials accepts EP80/uppercase extensions/-THUMB and isolates corrupt auxiliary JSONs', t => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'jp38-card-'))
  t.after(() => fs.rmSync(out, { recursive: true, force: true }))
  const snap = makeSnapshot({
    extras: {
      'ep80/deliverables.json': Buffer.from(JSON.stringify({ episode: 'EP80', slot: 'fri', artifacts: { weekly_taiwan_watch: { html: '每週台股大小事/EP80-MAIN.HTML' } } })),
      'ep78/deliverables.json': Buffer.from(JSON.stringify({
        episode: 'EP78',
        slot: 'fri',
        artifacts: { weekly_taiwan_watch: { html: '每週台股大小事/EP78-MAIN.HTML', images: ['每週台股大小事/EP78-01.PNG', '每週台股大小事/EP78-02.PNG', '每週台股大小事/EP78-03.PNG', '每週台股大小事/EP78-04.PNG'] } },
      })),
      'ep78/每週台股大小事/EP78-MAIN.HTML': Buffer.from('<html></html>'),
      'ep78/每週台股大小事/EP78-01.PNG': Buffer.from([137, 80, 78, 71]),
      'ep78/每週台股大小事/EP78-02.PNG': Buffer.from([137, 80, 78, 71]),
      'ep78/每週台股大小事/EP78-03.PNG': Buffer.from([137, 80, 78, 71]),
      'ep78/每週台股大小事/EP78-04.PNG': Buffer.from([137, 80, 78, 71]),
      'ep78/每週台股大小事/EP78-THUMB.PNG': Buffer.from('thumb'),
      'ep80/weekly-scorecard-delivery.json': Buffer.from('{bad-scorecard'),
      'vendor/fonts/SOURCE.json': Buffer.from('{bad-source'),
    },
  })
  const built = buildCardMaterials({ snapshot: snap, episode: 'ep80', slot: 'fri', out: path.join(out, 'cards') })
  const manifest = JSON.parse(fs.readFileSync(built.manifest, 'utf8'))
  const htmlRow = manifest.files.find(r => r.source === 'ep78/每週台股大小事/EP78-MAIN.HTML')
  const pngRow = manifest.files.find(r => r.source === 'ep78/每週台股大小事/EP78-01.PNG')
  assert.equal(htmlRow.mime_type, 'text/html')
  assert.equal(pngRow.mime_type, 'image/png')
  assert.ok(!manifest.files.some(r => r.source.includes('THUMB')))
  assert.ok(manifest.gaps.includes('ep80/weekly-scorecard-delivery.json: invalid JSON'))
  assert.ok(manifest.gaps.includes('vendor/fonts/SOURCE.json: invalid JSON'))

  // B-class: corrupt episode-registry.json still throws
  const badReg = makeSnapshot({ extras: { 'episode-registry.json': Buffer.from('{bad-reg') } })
  assert.throws(() => planCardMaterials({ snapshot: badReg, episode: 'ep80', slot: 'fri' }))
})

test('Option 1 isolation: sendOpsAlert configDir stays read-only while podcastDir holds ops-alert state', async t => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'jp38-alert-'))
  t.after(() => fs.rmSync(base, { recursive: true, force: true }))
  const cfg = path.join(base, 'cfg')
  const state = path.join(base, 'state')
  fs.mkdirSync(path.join(cfg, 'data/production-notify'), { recursive: true })
  fs.mkdirSync(state, { recursive: true })
  fs.writeFileSync(path.join(cfg, 'data/production-notify/telegram-channel.json'), JSON.stringify({ enabled: true, env_file: '/abs/fake.env' }))
  const sent = []
  const res = await sendOpsAlert({
    podcastDir: state,
    configDir: cfg,
    title: 'T',
    body: 'B',
    env: {},
    now: new Date('2026-12-12T04:00:00Z'),
    transport: async msg => { sent.push(msg); return { outcome: 'sent', channel: 'telegram' } },
  })
  assert.equal(res.action, 'notified')
  assert.equal(sent.length, 1)
  assert.equal(fs.existsSync(path.join(cfg, OPS_STATE_REL)), false)
  assert.equal(fs.existsSync(path.join(state, OPS_STATE_REL)), true)
})

test('Capacity limits (352 MiB chunkPlan boundaries -1/==/+1) & 80% warning propagation in prepare-drive-session', t => {
  const digest = 'd'.repeat(64)
  const makeRows = tailBytes => [
    ...Array.from({ length: 10 }, (_, i) => ({ path: `ep80/part-${i}.bin`, bytes: 32 * 1024 * 1024, sha256: digest })),
    { path: 'ep80/part-10.bin', bytes: 31 * 1024 * 1024, sha256: digest },
    { path: 'ep80/tail.bin', bytes: tailBytes, sha256: digest },
  ]
  assert.ok(chunkPlan(makeRows(1024 * 1024 - 1)).length > 0)
  assert.ok(chunkPlan(makeRows(1024 * 1024)).length > 0)
  assert.throws(() => chunkPlan(makeRows(1024 * 1024 + 1)), /SOURCE_PLAN_TOTAL_LIMIT: ep80\/tail\.bin \(352\.0\/352 MiB\)/u)

  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'jp38-warn-'))
  t.after(() => fs.rmSync(out, { recursive: true, force: true }))
  const snap = makeSnapshot()
  snap.gaps = []
  snap.transport_usage = {
    research_bytes: 210 * 1024 * 1024,
    research_limit_bytes: 256 * 1024 * 1024,
    card_bytes: 85 * 1024 * 1024,
    card_limit_bytes: 96 * 1024 * 1024,
    total_bytes: 295 * 1024 * 1024,
    total_limit_bytes: 352 * 1024 * 1024,
    research_warning: true,
    card_warning: true,
    total_warning: true,
  }
  const res = buildSession({ snapshot: snap, out: path.join(out, 'pkt'), dataAsOf: '2026-12-11', macLocal: true })
  assert.equal(res.core_ready, true)
  assert.ok(['READY', 'READY_PARTIAL'].includes(res.status))
  assert.ok(res.warnings.some(w => w.includes('傳輸量 210／256 MiB')))
  assert.ok(res.warnings.some(w => w.includes('圖卡傳輸量 85／96 MiB')))
  assert.equal(res.transport_usage.research_bytes, 210 * 1024 * 1024)
})
