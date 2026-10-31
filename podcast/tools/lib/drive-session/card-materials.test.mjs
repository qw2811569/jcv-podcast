import test from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { planCardMaterials, buildCardMaterials, FONT_FAMILIES } from './card-materials.mjs'
const sha = raw => crypto.createHash('sha256').update(raw).digest('hex')
function add(s, name, value) {
  const raw = Buffer.isBuffer(value) ? value : Buffer.from(typeof value === 'string' ? value : JSON.stringify(value))
  s.files = s.files.filter(row => row.path !== name)
  s.files.push({ path: name, bytes: raw.length, sha256: sha(raw), base64: raw.toString('base64') })
}
function fixture(slot = 'fri') {
  const s = { identity: { 'instance/name': 'jcv-dev', 'project/project-id': 'jcv-dev-joyce-20260605' }, at_utc: '2026-10-31T12:00:00Z', files: [], gaps: [] }
  const episodes = slot === 'fri' ? {
    ep66: { episode: 66, air_date: '2026-10-23', slot_type: slot, status: 'published' },
    ep68: { episode: 68, air_date: '2026-10-30', slot_type: slot, status: 'in_production' },
  } : {
    ep65: { episode: 65, air_date: '2026-10-21', slot_type: slot, status: 'published' },
    ep67: { episode: 67, air_date: '2026-10-28', slot_type: slot, status: 'in_production' },
  }
  s.episode = slot === 'fri' ? 'ep68' : 'ep67'
  const prior = slot === 'fri' ? 'ep66' : 'ep65'
  add(s, 'episode-registry.json', { active_episode: s.episode, episodes })
  for (const ep of [s.episode, prior]) {
    add(s, `${ep}/deliverables.json`, { episode: Number(ep.slice(2)), artifacts: {} })
    add(s, `${ep}/draft.md`, 'adopted candidate, not published proof')
    if (slot === 'fri') {
      for (const name of ['published-calls', 'frozen-calls', 'forecast-contracts', 'selection-finalization', 'scoring-population', 'biaotai-scan', 'reveal-scan-contract', 'reveal-daily', 'verdicts.computed', 'event-forward-register', 'event-review-verdicts']) add(s, `${ep}/${name}.json`, { episode: ep })
      for (const series of ['每週台股大小事', '上週大小事開獎', '下週族群風向']) {
        add(s, `${ep}/${series}/card-data.json`, { episode: ep })
        if (ep === prior) {
          add(s, `${ep}/${series}/${ep.toUpperCase()}-${series}.html`, '<html>standard</html>')
          for (let n = 1; n <= 4; n++) add(s, `${ep}/${series}/${ep.toUpperCase()}-${series}-0${n}-role.png`, Buffer.from([137, 80, 78, 71, n]))
        }
      }
    } else {
      add(s, `${ep}/weekly-scorecard-delivery.json`, { episode: ep, window: { end: episodes[ep].air_date } })
      add(s, `${ep}/weekly-scorecard-${episodes[ep].air_date}-data.json`, { episode: ep })
      add(s, `${ep}/sector-board.json`, { episode: ep })
      for (const series of ['每週對帳單', '本週族群榜']) if (ep === prior) {
        const stem = `${ep}/${series}/${ep.toUpperCase()}-${series}-${episodes[ep].air_date}`
        add(s, stem + '.html', '<html>standard</html>'); add(s, stem + '.jpg', Buffer.from([255, 216, 255]))
      }
    }
  }
  const catalog = []
  for (const family of FONT_FAMILIES) for (const name of [...family.fonts, family.license]) {
    const raw = Buffer.from(name.endsWith('.txt') ? 'Copyright Authors\nSIL OPEN FONT LICENSE Version 1.1\nredistributed' : `fixture font ${name}`)
    add(s, 'vendor/fonts/' + name, raw); catalog.push({ file: name, sha256: sha(raw) })
  }
  add(s, 'vendor/fonts/SOURCE.json', { files: catalog })
  return s
}
test('Friday contains three prior templates, every full image, fonts/licenses and current authority originals', () => {
  const s = fixture(); const p = planCardMaterials({ snapshot: s })
  assert.equal(p.complete, true, JSON.stringify(p.gaps))
  assert.equal(p.previous_same_type, 'ep66'); assert.equal(p.series.length, 3)
  assert.equal(p.files.filter(f => f.kind === 'template' && f.path.endsWith('.png')).length, 12)
  assert.ok(p.files.some(f => f.path === 'ep68/forecast-contracts.json'))
  for (const f of p.files) assert.equal(f.sha256, sha(Buffer.from(f.base64, 'base64')))
})
test('Wednesday requires exactly scorecard and sector board, never Friday contracts', () => {
  const p = planCardMaterials({ snapshot: fixture('wed') })
  assert.equal(p.complete, true, JSON.stringify(p.gaps)); assert.equal(p.series.length, 2)
  assert.equal(p.previous_same_type, 'ep65'); assert.ok(!p.files.some(f => /forecast-contracts/.test(f.path)))
})
test('registry weekday beats episode parity and requested wrong slot is rejected', () => {
  assert.throws(() => planCardMaterials({ snapshot: fixture(), slot: 'wed' }), /SLOT_MISMATCH/)
})
test('missing current data remains a gap; repo fallback never takes an older episode template', () => {
  const s = fixture(); s.files = s.files.filter(f => f.path !== 'ep66/每週台股大小事/EP66-每週台股大小事.html' && f.path !== 'ep68/frozen-calls.json')
  add(s, 'ep64/每週台股大小事/EP64-每週台股大小事.html', 'older')
  const p = planCardMaterials({ snapshot: s })
  assert.equal(p.complete, false); assert.ok(p.gaps.some(g => g.includes('ep68/frozen-calls.json')))
  assert.equal(p.requirements[0].template_source, 'repo-standard')
  assert.ok(!p.files.some(f => f.path.startsWith('ep64/')))
})
test('missing declared historical image switches the whole series to repo standard', () => {
  const s = fixture(); add(s, 'ep66/deliverables.json', { artifacts: { friday_carousel: { evidence: '下週族群風向/EP66-evidence.png' } } })
  const p = planCardMaterials({ snapshot: s }); assert.equal(p.complete, true, JSON.stringify(p.gaps))
  assert.equal(p.requirements.find(r => r.role === 'friday_carousel').template_source, 'repo-standard')
})
test('unlicensed or changed fonts are omitted and make the packet incomplete', () => {
  for (const name of ['vendor/fonts/Gloock-OFL.txt', 'vendor/fonts/Gloock-Regular.ttf']) {
    const s = fixture(); add(s, name, 'changed')
    const p = planCardMaterials({ snapshot: s }); assert.equal(p.complete, false)
    assert.ok(!p.files.some(f => f.path === 'vendor/fonts/Gloock-Regular.ttf'))
  }
})
test('reject mismatched SHA, duplicate paths, unsafe paths, and nonformal identity', () => {
  for (const mutate of [s => { s.files[0].sha256 = '0'.repeat(64) }, s => s.files.push(s.files[0]), s => add(s, '../secret.json', {}), s => { s.identity['instance/name'] = 'jcv-code-dev' }]) {
    const s = fixture(); mutate(s); assert.throws(() => planCardMaterials({ snapshot: s }))
  }
})
test('same-day ambiguous predecessor is rejected and unpublished predecessor is not skipped', () => {
  const s = fixture(); const r = JSON.parse(Buffer.from(s.files[0].base64, 'base64'))
  r.episodes.ep64 = { ...r.episodes.ep66, episode: 64 }; add(s, 'episode-registry.json', r)
  assert.throws(() => planCardMaterials({ snapshot: s }), /AMBIGUOUS/)
  delete r.episodes.ep64; r.episodes.ep66.status = 'in_production'; add(s, 'episode-registry.json', r)
  assert.ok(planCardMaterials({ snapshot: s }).gaps.some(g => g.includes('PREDECESSOR_NOT_PUBLISHED')))
})
test('bound JSON dependencies retain bytes and report missing references or drift', () => {
  const s = fixture(); const raw = Buffer.from('{"roster":[]}')
  add(s, 'ep68/source-roster.json', raw)
  add(s, 'ep68/selection-finalization.json', { path: 'ep68/source-roster.json', sha256: sha(raw), bytes: raw.length })
  assert.ok(planCardMaterials({ snapshot: s }).files.some(f => f.path === 'ep68/source-roster.json'))
  add(s, 'ep68/source-roster.json', '{}')
  assert.throws(() => planCardMaterials({ snapshot: s }), /REFERENCE_BINDING_MISMATCH/)
})
test('build writes exact bytes, relative folders and MIME, never publishes packet or overwrites an attempt', () => {
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'card-materials-')); const out = path.join(parent, 'out')
  try {
    const result = buildCardMaterials({ snapshot: fixture(), out })
    const m = JSON.parse(fs.readFileSync(result.manifest))
    assert.equal(m.complete, true); assert.ok(m.files.every(f => f.publish_last === false && f.folder_path.startsWith('card-materials/ep68/')))
    const image = m.files.find(f => f.mime_type === 'image/png'); assert.ok(image)
    for (const row of m.files) assert.equal(sha(fs.readFileSync(row.local_path)), row.sha256)
    assert.equal(m.files.find(f => f.file_name.endsWith('.ttf')).mime_type, 'font/ttf')
    assert.ok(!m.files.some(f => f.file_name === 'session-packet.json'))
    assert.throws(() => buildCardMaterials({ snapshot: fixture(), out }), /OUTPUT_EXISTS/)
  } finally { fs.rmSync(parent, { recursive: true, force: true }) }
})

test('window_end expands from each episode delivery before selecting declared originals', () => {
  const s = fixture('wed')
  add(s, 'ep65/deliverables.json', { artifacts: { weekly_scorecard: '每週對帳單/EP65-每週對帳單-{window_end}.jpg' } })
  const p = planCardMaterials({ snapshot: s })
  assert.equal(p.complete, true, JSON.stringify(p.gaps))
  assert.ok(!p.gaps.some(g => g.includes('{window_end}')))
  assert.ok(p.files.some(f => f.path.endsWith('EP65-每週對帳單-2026-10-21.jpg')))
})
test('repo standard replaces absent prior HTML/images with pinned renderer bytes but retains missing data', () => {
  for (const slot of ['wed', 'fri']) {
    const s = fixture(slot), prior = slot === 'wed' ? 'ep65' : 'ep66'
    s.files = s.files.filter(f => !(f.path.startsWith(prior + '/') && /\.(html|png|jpg)$/u.test(f.path)))
    const p = planCardMaterials({ snapshot: s })
    assert.equal(p.complete, true, JSON.stringify(p.gaps))
    assert.ok(p.requirements.every(r => r.template_source === 'repo-standard' && r.git_commit.length === 40))
    for (const r of p.requirements) for (const f of r.renderer_files) {
      const row = p.files.find(row => row.path === f.path)
      assert.ok(row); assert.equal(row.sha256, f.sha256)
    }
    if (slot === 'fri') {
      s.files = s.files.filter(f => f.path !== 'ep68/forecast-contracts.json')
      assert.ok(planCardMaterials({ snapshot: s }).gaps.some(g => g.includes('ep68/forecast-contracts.json')))
    }
  }
})
test('unregistered target yields explicit missing identity and data with no invented air date', () => {
  const s = fixture('wed'); delete s.episode
  const p = planCardMaterials({ snapshot: s, episode: 'ep69', slot: 'wed' })
  assert.equal(p.complete, false); assert.equal(p.air_date, null); assert.equal(p.previous_same_type, null)
  assert.ok(p.gaps.includes('episode-registry.json: target ep69 is not registered'))
  assert.equal(p.requirements.length, 2)
  assert.ok(p.requirements.every(r => r.template_source === 'repo-standard'))
})
test('card materials prior-Friday ambiguity is invariant under registry row order', () => {
  const s = fixture(), r = JSON.parse(Buffer.from(s.files[0].base64, 'base64'))
  r.episodes.ep64 = { ...r.episodes.ep66, episode: 64 }
  for (const entries of [r.episodes, Object.fromEntries(Object.entries(r.episodes).reverse())]) {
    add(s, 'episode-registry.json', { ...r, episodes: entries })
    assert.throws(() => planCardMaterials({ snapshot: s }), /PREDECESSOR_AMBIGUOUS/)
  }
})


test('Wednesday predecessor ambiguity rejects both registry orders and never silently skips unpublished data', () => {
  const s = fixture('wed'), r = JSON.parse(Buffer.from(s.files[0].base64, 'base64'))
  r.episodes.ep63 = { ...r.episodes.ep65, episode: 63 }
  for (const entries of [r.episodes, Object.fromEntries(Object.entries(r.episodes).reverse())]) {
    add(s, 'episode-registry.json', { ...r, episodes: entries })
    assert.throws(() => planCardMaterials({ snapshot: s }), /PREDECESSOR_AMBIGUOUS/)
  }
  delete r.episodes.ep63; r.episodes.ep65.status = 'in_production'
  add(s, 'episode-registry.json', r)
  assert.ok(planCardMaterials({ snapshot: s }).gaps.includes('PREDECESSOR_NOT_PUBLISHED: ep65'))
})
test('missing window is reported at its authority, never as a literal placeholder file', () => {
  const s = fixture('wed')
  add(s, 'ep65/deliverables.json', { artifacts: { weekly_scorecard: '每週對帳單/EP65-每週對帳單-{window_end}.jpg' } })
  add(s, 'ep65/weekly-scorecard-delivery.json', { episode: 'ep65' })
  const p = planCardMaterials({ snapshot: s })
  assert.equal(p.complete, false)
  assert.ok(p.gaps.includes('ep65/weekly-scorecard-delivery.json: missing valid window.end for declared template'))
  assert.ok(!p.gaps.some(g => g.includes('{window_end}')))
})

test('local build carries repo-standard renderer provenance, MIME and byte-exact source files', () => {
  const s = fixture('wed')
  s.files = s.files.filter(f => !(f.path.startsWith('ep65/') && /\.(html|jpg)$/u.test(f.path)))
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'repo-standard-build-'))
  try {
    const result = buildCardMaterials({ snapshot: s, out: path.join(parent, 'out') })
    const manifest = JSON.parse(fs.readFileSync(result.manifest))
    assert.equal(result.external_writes, 0); assert.equal(manifest.complete, true)
    const files = manifest.files.filter(f => f.template_source === 'repo-standard')
    assert.ok(files.length > 1)
    for (const row of files) {
      assert.equal(row.mime_type, row.file_name.endsWith('.mjs') ? 'text/javascript' : 'application/json')
      assert.equal(sha(fs.readFileSync(row.local_path)), row.sha256)
      assert.match(row.git_commit, /^[a-f0-9]{40}$/u)
    }
  } finally { fs.rmSync(parent, { recursive: true, force: true }) }
})
