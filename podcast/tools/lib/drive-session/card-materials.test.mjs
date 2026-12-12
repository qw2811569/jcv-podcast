import test from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { planCardMaterials, buildCardMaterials, FONT_FAMILIES, isFormalIdentity, assertOutsideFormalRuntime, MAC_FORMAL_ROOT, MAC_FORMAL_RUNTIME } from './card-materials.mjs'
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
    add(s, `${ep}/draft.md`, 'candidate, not adopted proof')
    add(s, `${ep}/recording-binding.json`, { episode: ep })
    if (slot === 'fri') {
      for (const name of ['published-calls', 'frozen-calls', 'forecast-contracts', 'selection-finalization', 'scoring-population', 'biaotai-scan', 'reveal-scan-contract', 'reveal-daily', 'verdicts.computed', 'event-forward-register', 'event-review-verdicts', 'research-mainline-shadow-settlement']) add(s, `${ep}/${name}.json`, { episode: ep })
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
  add(s, 'holdings-disclosure-ledger.json', { events: [] })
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
test('missing numeric registry field is an inventory gap without guessing a predecessor; contradictory identity still stops', () => {
  const s = fixture()
  const registry = JSON.parse(Buffer.from(s.files.find(r => r.path === 'episode-registry.json').base64, 'base64'))
  delete registry.episodes.ep68.episode
  add(s, 'episode-registry.json', registry)
  const p = planCardMaterials({ snapshot: s })
  assert.equal(p.complete, false)
  assert.equal(p.previous_same_type, null)
  assert.ok(p.gaps.some(gap => gap.includes('missing episode number')))
  assert.ok(p.files.some(row => row.template_source === 'repo-standard'))
  registry.episodes.ep68.episode = 70
  add(s, 'episode-registry.json', registry)
  assert.throws(() => planCardMaterials({ snapshot: s }), /CARD_REGISTRY_IDENTITY_INVALID/)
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
    const source = fixture()
    const rawImage = source.files.find(row => row.path.endsWith('.png'))
    rawImage.readback = { host: 'jcv-dev', path: '/home/chenkuichen/app/jcv-podcast/podcast/' + rawImage.path,
      sha256: rawImage.sha256, validation: 'formal-readonly-original-bytes; no external verification' }
    const result = buildCardMaterials({ snapshot: source, out })
    const m = JSON.parse(fs.readFileSync(result.manifest))
    assert.equal(m.complete, true); assert.ok(m.files.every(f => f.publish_last === false && f.folder_path.startsWith('card-materials/ep68/')))
    assert.equal(result.manifest, path.join(out, 'card-materials/ep68/originals/card-materials-manifest.json'))
    const image = m.files.find(f => f.source === rawImage.path); assert.ok(image)
    assert.deepEqual(image.readback, rawImage.readback)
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


test('registry slot_type must match the actual air_date weekday', () => {
  for (const slot of ['wed', 'fri']) {
    const s = fixture(slot), r = JSON.parse(Buffer.from(s.files[0].base64, 'base64'))
    r.episodes[s.episode].air_date = slot === 'fri' ? '2026-10-28' : '2026-10-30'
    add(s, 'episode-registry.json', r)
    assert.throws(() => planCardMaterials({ snapshot: s }), /CARD_REGISTRY_IDENTITY_INVALID/)
  }
})
test('matching font SHA cannot substitute for OFL license text and copyright', () => {
  for (const text of ['Copyright Authors only', 'SIL OPEN FONT LICENSE Version 1.1']) {
    const s = fixture(), license = 'Gloock-OFL.txt'
    add(s, 'vendor/fonts/' + license, text)
    const catalog = JSON.parse(Buffer.from(s.files.find(f => f.path === 'vendor/fonts/SOURCE.json').base64, 'base64'))
    catalog.files.find(f => f.file === license).sha256 = sha(Buffer.from(text))
    add(s, 'vendor/fonts/SOURCE.json', catalog)
    const p = planCardMaterials({ snapshot: s })
    assert.equal(p.complete, false)
    assert.ok(p.gaps.includes('Gloock: OFL copyright/license not verified; family omitted'))
    assert.ok(!p.files.some(f => f.path === 'vendor/fonts/Gloock-Regular.ttf'))
  }
})
test('slot authority originals are required without any JSON reference to them (review 1)', () => {
  for (const [slot, names] of [
    ['fri', ['ep68/selection-finalization.json', 'ep68/forecast-contracts.json', 'ep68/research-mainline-shadow-settlement.json']],
    ['wed', ['holdings-disclosure-ledger.json', 'ep67/sector-board.json', 'ep67/weekly-scorecard-2026-10-28-data.json']],
  ]) for (const name of names) {
    const s = fixture(slot); s.files = s.files.filter(f => f.path !== name)
    const p = planCardMaterials({ snapshot: s })
    assert.equal(p.complete, false, name)
    assert.ok(p.gaps.some(g => g.includes(name)), name)
  }
})
test('wording always requires recording-binding even when a draft or broadcast script exists (review 2)', () => {
  for (const slot of ['wed', 'fri']) {
    const s = fixture(slot)
    s.files = s.files.filter(f => f.path !== `${s.episode}/recording-binding.json`)
    add(s, `${s.episode}/broadcast-script.md`, 'not proof of adoption')
    const p = planCardMaterials({ snapshot: s })
    assert.equal(p.complete, false)
    assert.ok(p.gaps.some(g => g.includes(`${s.episode}/recording-binding.json`)))
  }
})
test('repo fallback excludes every partial prior HTML/image, including exact bound references (review 3)', () => {
  for (const slot of ['wed', 'fri']) {
    const s = fixture(slot), prior = slot === 'fri' ? 'ep66' : 'ep65'
    const directory = slot === 'fri' ? '下週族群風向' : '每週對帳單'
    const role = slot === 'fri' ? 'friday_carousel' : 'weekly_scorecard'
    const html = s.files.find(f => f.path.startsWith(`${prior}/${directory}/`) && f.path.endsWith('.html'))
    add(s, `${prior}/${directory}/other.html`, '<html>partial alternate</html>')
    add(s, `${s.episode}/partial-ref.json`, { path: `${prior}/${directory}/other.html`, sha256: sha(Buffer.from('<html>partial alternate</html>')) })
    const partial = s.files.find(f => f.path === `${s.episode}/partial-ref.json`)
    add(s, `${s.episode}/recording-binding.json`, { path: partial.path, sha256: partial.sha256 })
    add(s, `${prior}/deliverables.json`, { artifacts: { [role]: { path: `${directory}/missing.png` } },
      source: { path: html.path, sha256: html.sha256 } })
    const p = planCardMaterials({ snapshot: s })
    const requirement = p.requirements.find(r => r.role === role)
    assert.equal(requirement.template_source, 'repo-standard')
    assert.equal(requirement.html, null); assert.deepEqual(requirement.images, [])
    assert.ok(!p.files.some(f => f.path.startsWith(`${prior}/${directory}/`) && /\.(html|png|jpe?g)$/u.test(f.path)))
    assert.equal(p.complete, true, JSON.stringify(p.gaps))
  }
})
test('prior contracts and their dependencies retain prior_episode_reference in local packet (review 4)', () => {
  const s = fixture(), raw = Buffer.from('prior notes')
  add(s, 'ep66/prior.txt', raw)
  add(s, 'ep66/published-calls.json', { path: 'ep66/prior.txt', sha256: sha(raw) })
  const bound = s.files.find(f => f.path === 'ep66/forecast-contracts.json')
  add(s, 'ep68/selection-finalization.json', { path: bound.path, sha256: bound.sha256 })
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'prior-reference-'))
  try {
    const m = JSON.parse(fs.readFileSync(buildCardMaterials({ snapshot: s, out: path.join(parent, 'out') }).manifest))
    for (const name of ['published-calls.json', 'forecast-contracts.json', 'event-forward-register.json', 'prior.txt']) {
      const row = m.files.find(f => f.source === 'ep66/' + name)
      assert.equal(row.kind, 'prior_episode_reference')
      assert.ok(row.folder_path.includes('/originals/ep66'))
      assert.ok(!row.folder_path.includes('/originals/ep68'))
    }
  } finally { fs.rmSync(parent, { recursive: true, force: true }) }
})
test('unresolved episode and ledger refs are gaps regardless of extension; resolved raw refs retain bytes (review 5)', () => {
  for (const name of ['ep68/input.yaml', 'ep68/input.txt', 'ep68/script.py', 'ep66/input.custom', 'holdings-disclosure-ledger.json']) {
    const s = fixture(); s.files = s.files.filter(f => f.path !== name)
    add(s, 'ep68/selection-finalization.json', { path: name, sha256: sha(Buffer.from('{}')) })
    let p = planCardMaterials({ snapshot: s })
    assert.equal(p.complete, false, name)
    assert.ok(p.gaps.some(g => g.includes(name)), name)
    assert.ok(!p.reference_notes.some(r => r.path === name), name)
    add(s, name, '{}'); p = planCardMaterials({ snapshot: s })
    assert.ok(p.files.some(f => f.path === name && f.sha256 === sha(Buffer.from('{}'))))
  }
})
test('HTML portability warns for CSS url, img src, link href and CSS imports (review 6)', () => {
  const s = fixture()
  add(s, 'ep66/每週台股大小事/EP66-每週台股大小事.html', `<style>
    @font-face { src: url('file:///home/fonts/font.ttf') }
    @import "/mnt/data/local.css";
    @import url(/home/local.css);
    @IMPORT 'file:///tmp/import.css';
    </style><IMG SRC="file:///tmp/local.png?secret=omit"><img src='/mnt/data/local.png'>
    <link rel="stylesheet" href="/home/local.css"><LINK HREF='file:///etc/local.css'>`)
  const p = planCardMaterials({ snapshot: s })
  for (const value of ['file:///home/fonts/font.ttf', '/mnt/data/local.css', '/home/local.css',
    'file:///tmp/import.css', 'file:///tmp/local.png', '/mnt/data/local.png', 'file:///etc/local.css']) {
    assert.ok(p.resource_warnings.some(w => w.endsWith(value)), value)
  }
  assert.ok(p.resource_warnings.every(w => !w.includes('secret=')))
})
test('repo fallback ignores injected Git environment and explicitly disables replacements (review 7)', () => {
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'card-hostile-git-'))
  try {
    const s = fixture('wed')
    s.files = s.files.filter(f => !(f.path.startsWith('ep65/') && /\.(html|jpg)$/u.test(f.path)))
    const snapshot = path.join(parent, 'snapshot.json'); fs.writeFileSync(snapshot, JSON.stringify(s))
    const source = fileURLToPath(new URL('./card-materials.mjs', import.meta.url))
    const code = `import {planCardMaterials} from ${JSON.stringify(new URL('./card-materials.mjs', import.meta.url).href)}; import fs from 'node:fs'; console.log(JSON.stringify(planCardMaterials({snapshot:JSON.parse(fs.readFileSync(process.argv[1]))})))`
    const output = execFileSync(process.execPath, ['--input-type=module', '-e', code, snapshot], {
      cwd: path.dirname(source), env: { ...process.env, GIT_DIR: parent, GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'alias.show', GIT_CONFIG_VALUE_0: '!exit 88' },
      maxBuffer: 4 * 1024 * 1024,
    })
    assert.equal(JSON.parse(output).complete, true)
    assert.match(fs.readFileSync(source, 'utf8'), /['"]--no-replace-objects['"]/u)
  } finally { fs.rmSync(parent, { recursive: true, force: true }) }
})

test('G15: app raw packet carries independent completion pins; altered raw bytes and missing marker cannot pass', () => {
  const s = fixture('fri')
  const registry = JSON.parse(Buffer.from(s.files.find(r => r.path === 'episode-registry.json').base64, 'base64'))
  registry.episodes.ep68.air_date = '2026-11-06'
  add(s, 'episode-registry.json', registry)
  s.files = s.files.filter(r => r.path !== 'ep68/published-calls.json')
  const pin = p => { const row = s.files.find(r => r.path === p); return { path: p, sha256: row.sha256, bytes: row.bytes } }
  add(s, 'ep68/friday-release-route.json', { schema: 'friday-release-route/v1', route: 'app-owner-ruled', episode: 'ep68',
    air_date: '2026-11-06', producer: 'post-close-trigger', adoption: 'R075/G15-2026-11-02', declared_at: '2026-11-06T08:30:00Z',
    configuration_scope: 'route-fields/v1', configuration_sha256: 'a'.repeat(64),
    registry_identity: { episode: 68, air_date: '2026-11-06', slot_type: 'fri' } })
  add(s, 'ep68/research-mainline-trading-calendar-2026-11-06.json', { synthetic_calendar: true })
  const raw = { schema: 'biaotai-app-raw/v1', authority: 'raw_material_only', episode: 68, selection_slot_date: '2026-11-06',
    route_ref: pin('ep68/friday-release-route.json'), calendar_ref: pin('ep68/research-mainline-trading-calendar-2026-11-06.json'),
    validation: { official_date_gate: 'PASS' }, evidence: [{ synthetic: true }] }
  add(s, 'ep68/biaotai-raw-scan.json', raw)
  add(s, 'ep68/biaotai-raw-scan.complete.json', { schema: 'biaotai-app-raw-complete/v1', episode: 'ep68',
    scan_ref: pin('ep68/biaotai-raw-scan.json'), route_ref: raw.route_ref, calendar_ref: raw.calendar_ref })
  const plan = planCardMaterials({ snapshot: s })
  assert.ok(plan.files.some(r => r.path === 'ep68/biaotai-raw-scan.complete.json'))
  assert.ok(plan.gaps.some(g => g.includes('ep68/published-calls.json')), 'unissued owner ledger stays a real gap')
  assert.doesNotMatch(plan.gaps.join('\n'), /ep68\/(?:selection-finalization|research-mainline-shadow-settlement)\.json/)
  add(s, 'ep68/biaotai-raw-scan.json', { ...raw, evidence: [{ corrupted: 999 }] })
  assert.throws(() => planCardMaterials({ snapshot: s }), /COMPLETION_BINDING_INVALID/)
  add(s, 'ep68/biaotai-raw-scan.json', raw)
  s.files = s.files.filter(r => r.path !== 'ep68/biaotai-raw-scan.complete.json')
  assert.ok(planCardMaterials({ snapshot: s }).gaps.some(g => g.includes('biaotai-raw-scan.complete.json')))
})

test('Mac formal identity binds only the exact pinned SSD clone root and a volume identity', () => {
  assert.equal(MAC_FORMAL_RUNTIME, '/Volumes/JCV-Projects/runtime/jcv-podcast')
  assert.equal(MAC_FORMAL_ROOT, MAC_FORMAL_RUNTIME + '/podcast')
  const identity = root => ({ kind: 'mac-local/v1', host_uuid_sha256: 'a'.repeat(64), volume_uuid_sha256: 'b'.repeat(64), root })
  assert.equal(isFormalIdentity(identity(MAC_FORMAL_ROOT), true), true)
  for (const root of ['/Users/chenkuichen/app/jcv-podcast/podcast', '/Volumes/JCV-Projects/app/jcv-podcast/podcast',
    MAC_FORMAL_RUNTIME, MAC_FORMAL_ROOT + '/', MAC_FORMAL_ROOT + '/../podcast', 'Volumes/JCV-Projects/runtime/jcv-podcast/podcast',
    '/Volumes/JCV-Projects/runtime/jcv-podcast/podcast-old', '/tmp/fixture' + MAC_FORMAL_ROOT])
    assert.equal(isFormalIdentity(identity(root), true), false, root)
  assert.equal(isFormalIdentity({ ...identity(MAC_FORMAL_ROOT), host_uuid_sha256: 'x' }, true), false)
  const { volume_uuid_sha256, ...noVolume } = identity(MAC_FORMAL_ROOT)
  assert.equal(isFormalIdentity(noVolume, true), false)
  // Test seam only through the import API; the fixture root is accepted solely when passed explicitly.
  assert.equal(isFormalIdentity(identity('/tmp/fixture' + MAC_FORMAL_ROOT), true, { formalRoot: '/tmp/fixture' + MAC_FORMAL_ROOT }), true)
})

test('cards refuse an output inside a formal clone before creating it', () => {
  assert.throws(() => buildCardMaterials({ snapshot: {}, out: MAC_FORMAL_RUNTIME + '/podcast/cards' }), /FORMAL_OUTPUT_INSIDE_RUNTIME/u)
  assert.equal(assertOutsideFormalRuntime(path.join(os.tmpdir(), 'x', 'cards')), path.join(fs.realpathSync(os.tmpdir()), 'x', 'cards'))
})

// JP-41: an extension compares lower-cased; the name, date and path stay as they are.
const scorecardStem = s => `ep67/weekly-scorecard-${JSON.parse(Buffer.from(s.files.find(r => r.path === 'episode-registry.json').base64, 'base64')).episodes.ep67.air_date}-data`
const dropScorecard = s => { s.files = s.files.filter(row => !row.path.startsWith(scorecardStem(s))) }
test('JP-41 upper-case extensions: .CSV scorecard, .Png/.HTML template and .JSON series original keep their names and get lower-case MIME', () => {
  const s = fixture('wed'); dropScorecard(s)
  add(s, scorecardStem(s) + '.CSV', 'code\n2330\n')
  // The prior series shipped with upper-case extensions.
  s.files = s.files.filter(row => !row.path.startsWith('ep65/每週對帳單/'))
  add(s, 'ep65/每週對帳單/EP65-每週對帳單-2026-10-21.HTML', '<html>standard</html>')
  add(s, 'ep65/每週對帳單/EP65-每週對帳單-2026-10-21.Png', Buffer.from([137, 80, 78, 71]))
  add(s, 'ep67/每週對帳單/scan.JSON', { ok: true })
  const p = planCardMaterials({ snapshot: s })
  assert.equal(p.complete, true, JSON.stringify(p.gaps))
  const paths = p.files.map(f => f.path)
  for (const name of [scorecardStem(s) + '.CSV', 'ep65/每週對帳單/EP65-每週對帳單-2026-10-21.HTML', 'ep65/每週對帳單/EP65-每週對帳單-2026-10-21.Png', 'ep67/每週對帳單/scan.JSON']) assert.ok(paths.includes(name), name)
  assert.equal(p.requirements.find(r => r.role === 'weekly_scorecard').template_source, 'previous-same-type')
  const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'jp41-cards-')), 'cards')
  try {
    const built = buildCardMaterials({ snapshot: s, out })
    const manifest = JSON.parse(fs.readFileSync(built.manifest, 'utf8'))
    const mime = Object.fromEntries(manifest.files.map(f => [f.source, f.mime_type]))
    assert.equal(mime[scorecardStem(s) + '.CSV'], 'text/csv')
    assert.equal(mime['ep65/每週對帳單/EP65-每週對帳單-2026-10-21.Png'], 'image/png')
    assert.equal(mime['ep65/每週對帳單/EP65-每週對帳單-2026-10-21.HTML'], 'text/html')
    assert.equal(mime['ep67/每週對帳單/scan.JSON'], 'application/json')
    assert.ok(manifest.files.some(f => f.file_name === 'EP65-每週對帳單-2026-10-21.Png'))
  } finally { fs.rmSync(path.dirname(out), { recursive: true, force: true }) }
})
test('JP-41 a lower-case original is the authority over a .JSON variant, and stays strictly parsed', () => {
  const s = fixture('wed'); dropScorecard(s)
  add(s, scorecardStem(s) + '.JSON', { valid: true })
  add(s, scorecardStem(s) + '.json', { lower: true })
  let p = planCardMaterials({ snapshot: s })
  assert.ok(p.files.some(f => f.path === scorecardStem(s) + '.json'))
  assert.ok(!p.files.some(f => f.path === scorecardStem(s) + '.JSON'))
  // A broken lower-case original is not covered up by a valid upper-case one (snapshot order either way).
  for (const order of ['upper-first', 'lower-first']) {
    const t = fixture('wed'); dropScorecard(t)
    const broken = () => { const raw = Buffer.from('{broken'); t.files.push({ path: scorecardStem(t) + '.json', bytes: raw.length, sha256: sha(raw), base64: raw.toString('base64') }) }
    if (order === 'lower-first') broken()
    add(t, scorecardStem(t) + '.JSON', { valid: true })
    if (order === 'upper-first') broken()
    assert.throws(() => planCardMaterials({ snapshot: t }), SyntaxError, order)
  }
  // Same for series originals in the episode folder.
  const u = fixture('wed')
  add(u, 'ep67/每週對帳單/scan.json', { lower: true }); add(u, 'ep67/每週對帳單/scan.JSON', { upper: true })
  p = planCardMaterials({ snapshot: u })
  assert.ok(p.files.some(f => f.path === 'ep67/每週對帳單/scan.json'))
  assert.ok(!p.files.some(f => f.path === 'ep67/每週對帳單/scan.JSON'))
})
test('JP-41 two case variants with no lower-case original are a gap; neither is taken', () => {
  const s = fixture('wed'); dropScorecard(s)
  add(s, scorecardStem(s) + '.JSON', { a: 1 }); add(s, scorecardStem(s) + '.Json', { b: 2 })
  add(s, 'ep67/每週對帳單/scan.CSV', 'a\n'); add(s, 'ep67/每週對帳單/scan.Csv', 'b\n')
  const p = planCardMaterials({ snapshot: s })
  assert.equal(p.complete, false)
  assert.ok(p.gaps.includes(scorecardStem(s) + '.json: several extension-case variants, none taken'), JSON.stringify(p.gaps))
  assert.ok(p.gaps.includes('ep67/每週對帳單/scan.csv: several extension-case variants, none taken'), JSON.stringify(p.gaps))
  assert.ok(p.gaps.includes(`${scorecardStem(s).replace('-data', '')}-data.json|csv: missing original`), JSON.stringify(p.gaps))
  assert.ok(!p.files.some(f => /scan\.csv$/iu.test(f.path) || f.path.startsWith(scorecardStem(s))))
})
test('JP-41 a card JSON referencing a presentation (any case) never selects it; it is noted NOT_TRANSPORTED', () => {
  const s = fixture('wed')
  const deck = Buffer.from('PK deck')
  add(s, 'ep67/research/法說會.PPTX', deck)
  add(s, 'ep67/sector-board.json', { episode: 'ep67', sources: [{ path: 'ep67/research/法說會.PPTX', sha256: sha(deck) }, { path: 'ep67/research/old.ppt', sha256: 'a'.repeat(64) }] })
  const p = planCardMaterials({ snapshot: s })
  assert.equal(p.complete, true, JSON.stringify(p.gaps))
  assert.ok(!p.files.some(f => /\.pptx?$/iu.test(f.path)))
  assert.deepEqual(p.reference_notes.filter(n => n.reason.startsWith('NOT_TRANSPORTED')).map(n => n.path).sort(), ['ep67/research/old.ppt', 'ep67/research/法說會.PPTX'])
})
test('JP-41 fixed-name authority files are found as their one .JSON variant when the lower-case original is absent, still strictly parsed', () => {
  const rename = (s, from, to) => { const row = s.files.find(f => f.path === from); assert.ok(row, from); row.path = to }
  const s = fixture('wed')
  rename(s, 'ep67/deliverables.json', 'ep67/deliverables.JSON')
  rename(s, 'ep67/weekly-scorecard-delivery.json', 'ep67/weekly-scorecard-delivery.JSON')
  const p = planCardMaterials({ snapshot: s })
  assert.equal(p.complete, true, JSON.stringify(p.gaps))
  const paths = p.files.map(f => f.path)
  for (const name of ['ep67/deliverables.JSON', 'ep67/weekly-scorecard-delivery.JSON']) assert.ok(paths.includes(name), name)
  assert.ok(!p.gaps.some(g => /deliverables|window\.end/u.test(g)), JSON.stringify(p.gaps))
  // Strict JSON is unchanged: a broken variant throws, never falls back.
  s.files.find(f => f.path === 'ep67/weekly-scorecard-delivery.JSON').base64 = Buffer.from('{').toString('base64')
  const row = s.files.find(f => f.path === 'ep67/weekly-scorecard-delivery.JSON')
  row.bytes = 1; row.sha256 = crypto.createHash('sha256').update('{').digest('hex')
  assert.throws(() => planCardMaterials({ snapshot: s }), SyntaxError)
})
