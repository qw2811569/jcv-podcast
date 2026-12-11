import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

import { buildSession, keptOutOfInbox, sha } from './prepare-drive-session.mjs'
import { buildCardMaterials, planCardMaterials } from './lib/drive-session/card-materials.mjs'

function makeFileRow(filePath, content) {
  const raw = Buffer.isBuffer(content) ? content : Buffer.from(typeof content === 'string' ? content : JSON.stringify(content))
  return { path: filePath, bytes: raw.length, sha256: sha(raw), base64: raw.toString('base64') }
}

function makeFriSnapshot() {
  const entry = { episode: 80, air_date: '2026-12-11', slot_type: 'fri', status: 'in_production' }
  const registry = {
    active_episode: 'ep80',
    episodes: {
      ep80: entry,
      ep78: { episode: 78, air_date: '2026-12-04', slot_type: 'fri', status: 'published' },
    },
  }
  const researchPdf = makeFileRow('ep80/editorial-intake-sources/research/REPORT.PDF', '%PDF-1.4\n%%EOF')
  const filesMap = new Map([
    ['episode-registry.json', makeFileRow('episode-registry.json', registry)],
    ['ep80/editorial-intake-sources/research/REPORT.PDF', researchPdf],
    ['ep80/cowork/brief.research.json', makeFileRow('ep80/cowork/brief.research.json', {
      episode: 'ep80',
      air_date: '2026-12-11',
      slot_type: 'fri',
      phase: 'research',
      required_inputs: [
        { role: 'report_pdf', path: researchPdf.path, bytes: researchPdf.bytes, sha256: researchPdf.sha256 },
      ],
    })],
    ['ep80/weekly-scorecard-delivery.json', makeFileRow('ep80/weekly-scorecard-delivery.json', '{corrupt-scorecard')],
    ['ep80/weekly-scorecard-2026-12-11-data.CSV', makeFileRow('ep80/weekly-scorecard-2026-12-11-data.CSV', 'code\n2330\n')],
    ['ep80/reveal-daily.json', makeFileRow('ep80/reveal-daily.json', '{corrupt-reveal')],
    ['ep80/calendar.json', makeFileRow('ep80/calendar.json', {
      events: [null, { local_date: '2026-12-14' }],
    })],
    ['ep80/每週台股大小事/calendar.json', makeFileRow('ep80/每週台股大小事/calendar.json', '{corrupt-cal')],
    ['ep78/published-calls.json', makeFileRow('ep78/published-calls.json', { episode: 'ep78' })],
    ['ep78/frozen-calls.json', makeFileRow('ep78/frozen-calls.json', { episode: 'ep78' })],
    ['ep78/forecast-contracts.json', makeFileRow('ep78/forecast-contracts.json', { episode: 'ep78' })],
    ['ep78/每週台股大小事/card-data.json', makeFileRow('ep78/每週台股大小事/card-data.json', { episode: 'ep78' })],
    ['ep80/deliverables.json', makeFileRow('ep80/deliverables.json', { episode: 'EP80', slot: 'fri', artifacts: { card: '每週台股大小事/EP80-card.HTML' } })],
    ['ep80/每週台股大小事/card-data.json', makeFileRow('ep80/每週台股大小事/card-data.json', { ok: true })],
    ['ep80/每週台股大小事/EP80-card.HTML', makeFileRow('ep80/每週台股大小事/EP80-card.HTML', '<html><body>hi</body></html>')],
    ['ep80/每週台股大小事/EXTRA.PNG', makeFileRow('ep80/每週台股大小事/EXTRA.PNG', Buffer.from([0x89, 0x50, 0x4e, 0x47]))],
    ['vendor/fonts/SOURCE.json', makeFileRow('vendor/fonts/SOURCE.json', '{corrupt-fonts-source')],
  ])
  return {
    episode: 'ep80',
    active_episode: 'ep80',
    registry_entry: entry,
    at_utc: '2026-12-11T08:00:00Z',
    identity: { host: 'Mac-mini' },
    files: [...filesMap.values()],
  }
}

test('A-P4-06 & A-P4-07: prepare-drive-session 支援大寫副檔名與選用/行事曆 JSON 損毀與 null 事件', (t) => {
  assert.equal(keptOutOfInbox('ep80/每週台股大小事/CARD.PNG'), true)
  assert.equal(keptOutOfInbox('ep80/每週台股大小事/PAGE.HTML'), true)
  assert.equal(keptOutOfInbox('ep80/editorial-intake-sources/research/REPORT.PDF'), false)

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jp37-p4-sess-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const out = path.join(dir, 'out')
  const snap = makeFriSnapshot()

  const result = buildSession({ snapshot: snap, out, dataAsOf: '2026-12-11', dryrun: true })
  assert.equal(result.status, 'DRYRUN_INCOMPLETE')
  const manifest = JSON.parse(fs.readFileSync(result.manifest, 'utf8'))
  const pdfEntry = manifest.files.find((f) => f.source.endsWith('REPORT.PDF'))
  assert.equal(pdfEntry.mime_type, 'application/pdf')
  assert.ok(!manifest.files.some((f) => f.source.endsWith('.HTML') || f.source.endsWith('.PNG')))
  assert.ok(result.gaps.some((g) => g.includes('calendar.json: invalid JSON')))
  assert.ok(result.gaps.some((g) => g.includes('weekly-scorecard-delivery.json')))

  // B gate: episode-registry.json or brief.research.json corrupt or BOM (Batch 2!) STILL throws
  const bomSnap = makeFriSnapshot()
  bomSnap.files[0] = makeFileRow('episode-registry.json', '\uFEFF' + Buffer.from(bomSnap.files[0].base64, 'base64').toString('utf8'))
  assert.throws(() => buildSession({ snapshot: bomSnap, out: path.join(dir, 'out-bom'), dataAsOf: '2026-12-11', dryrun: true }))

  const badBriefSnap = makeFriSnapshot()
  const idx = badBriefSnap.files.findIndex((f) => f.path === 'ep80/cowork/brief.research.json')
  badBriefSnap.files[idx] = makeFileRow('ep80/cowork/brief.research.json', '{corrupt-brief')
  assert.throws(() => buildSession({ snapshot: badBriefSnap, out: path.join(dir, 'out-brief'), dataAsOf: '2026-12-11', dryrun: true }))
})

test('A-P4-08 & A-P4-09: card-materials 支援大寫 EP80／副檔名與損毀輔助 JSON 隔離', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jp37-p4-cards-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))

  const snap = makeFriSnapshot()
  // Also make deliverables.json corrupt in a copy to test A-P4-09 isolation
  const idx = snap.files.findIndex((f) => f.path === 'ep80/deliverables.json')
  snap.files[idx] = makeFileRow('ep80/deliverables.json', '{corrupt-deliverables')

  const plan = planCardMaterials({ snapshot: snap, episode: 'ep80', slot: 'fri' })
  assert.ok(plan.gaps.some((g) => g.includes('ep80/deliverables.json: invalid JSON')))
  assert.ok(plan.gaps.some((g) => g.includes('vendor/fonts/SOURCE.json: invalid JSON')))

  const built = buildCardMaterials({ snapshot: snap, episode: 'ep80', slot: 'fri', out: path.join(dir, 'cards-out') })
  const manifest = JSON.parse(fs.readFileSync(built.manifest, 'utf8'))
  const cardData = manifest.files.find((f) => f.source === 'ep80/每週台股大小事/card-data.json')
  assert.equal(cardData.mime_type, 'application/json')

  // Valid uppercase EP80 deliverables works without CARD_DELIVERABLES_IDENTITY_MISMATCH
  const upperSnap = makeFriSnapshot()
  const upperPlan = planCardMaterials({ snapshot: upperSnap, episode: 'ep80', slot: 'fri' })
  assert.equal(upperPlan.gaps.some((g) => g.includes('deliverables.json: invalid JSON')), false)
})
