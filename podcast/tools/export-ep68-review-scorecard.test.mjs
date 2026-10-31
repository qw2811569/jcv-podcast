import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { exportEp68ReviewScorecard } from './export-ep68-review-scorecard.mjs'
import { verifyScorecardSource } from './export-scorecard-source.mjs'

const sha = bytes => createHash('sha256').update(bytes).digest('hex')
function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ep68-review-scorecard-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const review = path.join(root, 'podcast/review/ep68-recording-2026-10-30/ep68')
  const put = (relative, value) => {
    const file = path.join(root, relative)
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, Buffer.isBuffer(value) || typeof value === 'string' ? value : JSON.stringify(value))
    return file
  }
  const script = put('podcast/review/drive-writing/ep68/script.md', '## 下禮拜的排序\n現金，台光電')
  const card = put('podcast/review/ep68-recording-2026-10-30/ep68/下週族群風向/EP68-下週族群風向.html', '<html>EP68 4979 華星光</html>')
  const png = put('podcast/review/ep68-recording-2026-10-30/ep68/下週族群風向/card.png', 'PNG fixture')
  const zip = path.join(review, 'cards.zip')
  const packed = spawnSync('python3', ['-c', 'import sys,zipfile; z=zipfile.ZipFile(sys.argv[1],"w"); z.write(sys.argv[2],"下週族群風向/EP68-下週族群風向.html"); z.write(sys.argv[3],"下週族群風向/card.png"); z.close()', zip, card, png])
  assert.equal(packed.status, 0, String(packed.stderr))
  const scan = { episode: 'EP68', source_scan_sha256: 'a'.repeat(64), selected_prefix_preflight_gate: 'PENDING',
    expressed_ranking: [], flow_out_ranking: [{ stock_id: '4979', market: '上櫃', quadrant: 3, status: '流出要避' }], divergence_ranking: [] }
  const scanFile = put('podcast/review/ep68-recording-2026-10-30/ep68/calls/scan-roster.json', scan)
  put('podcast/review/ep68-recording-2026-10-30/ep68/calls/editorial-order.json', {
    episode: 'EP68', source: 'podcast/review/drive-writing/ep68/script.md §下禮拜的排序', source_sha256: sha(fs.readFileSync(script)),
    calls: [{ rank: 1, group: '現金' }, { rank: 2, group: '台光電' }], window: { start: '2026-11-02', end: '2026-11-06' } })
  put('podcast/review/ep68-recording-2026-10-30/ep68/calls/frozen-calls.json', { episode: 'EP68',
    roster_source: { path: 'calls/scan-roster.json', sha256: sha(fs.readFileSync(scanFile)), source_scan_sha256: scan.source_scan_sha256 },
    window: { start: '2026-11-02', end: '2026-11-06' }, calls: [{ call_id: 'EP68-4979', code: '4979', quadrant: 3, window: { start: '2026-11-02', end: '2026-11-06' }, source_status: '流出要避', source_array: 'flow_out_ranking' }] })
  put('podcast/review/ep68-recording-2026-10-30/ep68/calls/published-calls.json', { episode: 'EP68', publication_state: 'UNPUBLISHED_REVIEW_CANDIDATE', published_at: null, published_urls: [], issued_at: null,
    forecast_role_policy: 'quadrants-v2', window: { start: '2026-11-02', end: '2026-11-06' },
    card_source: 'review/ep68-recording-2026-10-30/ep68/下週族群風向/EP68-下週族群風向.html', card_html_sha256: sha(fs.readFileSync(card)),
    calls: [{ call_id: 'EP68-4979', code: '4979', name: '華星光', quadrant: 3, slot: '雙賣，流出要避', source_status: '流出要避', scored: true }] })
  put('podcast/review/ep68-recording-2026-10-30/ep68/下週族群風向/card-data.json', { episode: 'EP68', scan_sha256: scan.source_scan_sha256,
    editorial_order: ['現金', '台光電'], roster: [{ stock_id: '4979', market: '上櫃', quadrant: 3, status: '流出要避' }],
    files: [{ path: '下週族群風向/card.png', bytes: fs.statSync(png).size, sha256: sha(fs.readFileSync(png)) }] })
  return { root, review, zip, out: path.join(root, 'package'), put }
}

test('EP68 review candidate uses the scorecard producer and passes its verifier without publishing', t => {
  const f = fixture(t)
  const result = exportEp68ReviewScorecard({ repoRoot: f.root, reviewDir: f.review, zipPath: f.zip, out: f.out })
  assert.equal(result.status, 'EXPORTED')
  const manifest = JSON.parse(fs.readFileSync(path.join(f.out, 'scorecard-source.json')))
  assert.equal(manifest.publication_state, 'UNPROVEN')
  assert.equal(Object.hasOwn(manifest, 'calls'), false)
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(f.out, 'sources/ep68/published-calls.json'))).calls.map(c => [c.code, c.slot]), [['4979', '雙賣，流出要避']])
  const formal = path.join(f.root, 'empty-formal')
  fs.mkdirSync(formal)
  assert.equal(verifyScorecardSource({ packageDir: f.out, formalPodcastDir: formal }).status, 'VERIFIED_FOR_CONTROLLED_INSTALL')
  assert.equal(fs.existsSync(path.join(f.root, 'podcast/ep68')), false)
})

test('EP68 review source drift or publication claim blocks before a package exists', t => {
  const f = fixture(t)
  const published = path.join(f.review, 'calls/published-calls.json')
  const candidate = JSON.parse(fs.readFileSync(published))
  candidate.published_at = '2026-10-31T00:00:00+08:00'
  fs.writeFileSync(published, JSON.stringify(candidate))
  assert.throws(() => exportEp68ReviewScorecard({ repoRoot: f.root, reviewDir: f.review, zipPath: f.zip, out: f.out }), /UNPUBLISHED_REVIEW_CANDIDATE/u)
  assert.equal(fs.existsSync(f.out), false)
})

test('EP68 candidate refuses a valid ZIP from another card version', t => {
  const f = fixture(t)
  fs.writeFileSync(f.zip, Buffer.from('UEsDBBQAAAgAALamXl3TyEZICwAAAAsAAAAbAAAA5LiL6YCx5peP576k6aKo5ZCRL2NhcmQucG5nUE5HIGZpeHR1cmVQSwECFAMUAAAIAAC2pl5d08hGSAsAAAALAAAAGwAAAAAAAAAAAAAAgAEAAAAA5LiL6YCx5peP576k6aKo5ZCRL2NhcmQucG5nUEsFBgAAAAABAAEASQAAAEQAAAAAAA==', 'base64'))
  assert.throws(() => exportEp68ReviewScorecard({ repoRoot: f.root, reviewDir: f.review, zipPath: f.zip, out: f.out }), /REVIEW_ZIP_CARD_MISMATCH/u)
  assert.equal(fs.existsSync(f.out), false)
})
