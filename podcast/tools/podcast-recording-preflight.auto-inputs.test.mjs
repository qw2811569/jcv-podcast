import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { inspectRecordingPreflight } from './podcast-recording-preflight.mjs'

const acrossMidnight = new Date('2026-11-11T16:34:55Z') // 台北 11/12（四）00:34，目標集是 11/13（五）
const afterDue = new Date('2026-11-13T10:52:00Z') // 台北 11/13（五）18:52，正式排程第一次

// EP71 r5 shape from the archived r4-precheck.json; content and private IDs removed.
const template = JSON.parse(fs.readFileSync(new URL('./fixtures/recording-preflight/ep71-r5-delivery-state.json', import.meta.url)))
const sha = raw => crypto.createHash('sha256').update(raw).digest('hex')

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'preflight-auto-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const podcastDir = path.join(root, 'podcast')
  fs.mkdirSync(podcastDir)
  fs.writeFileSync(path.join(podcastDir, 'episode-registry.json'), JSON.stringify({ episodes: {
    ep71: { air_date: '2026-11-11', slot_type: 'wed' },
    ep72: { air_date: '2026-11-13', slot_type: 'fri' },
  } }))
  const config = { recordingNotionWriter: 'claude-app', recordingPreflight: {} }
  const saveConfig = () => fs.writeFileSync(path.join(root, '.podcast-local.json'), JSON.stringify(config))
  saveConfig()
  const candidate = (revision, { episode = 'ep72', complete = true, status = 'DELIVERED' } = {}) => {
    const dir = path.join(podcastDir, 'data/drive-candidates', episode, `r${revision}`)
    fs.mkdirSync(dir, { recursive: true })
    const state = structuredClone(template)
    Object.assign(state, { episode, revision, complete, status, candidate_path: dir })
    state.recording_handoff.state_path = path.join(dir, 'delivery-state.json')
    for (const [name, row] of Object.entries(state.sources)) {
      const raw = Buffer.from(`Synthetic offline ${episode} r${revision} ${name}; no episode content.\n`)
      fs.writeFileSync(path.join(dir, name), raw)
      Object.assign(row, { sha256: sha(raw), bytes: raw.length })
    }
    state.signature = sha(JSON.stringify([episode, revision, state.sources]))
    Object.assign(state.diagnostics.source_version, { episode, revision,
      script_sha256: state.sources['broadcast-script.md'].sha256,
      title_sha256: state.sources['title-and-description.md'].sha256 })
    const receipt = Buffer.from(JSON.stringify({ episode, revision, complete,
      files: Object.entries(state.sources).map(([name, row]) => ({ name, ...row, path: path.join(dir, name) })) }))
    state.received_receipt = { rel: `receipt-${sha(receipt)}.json`, sha256: sha(receipt), bytes: receipt.length }
    fs.writeFileSync(path.join(dir, state.received_receipt.rel), receipt)
    const file = state.recording_handoff.state_path
    const save = () => fs.writeFileSync(file, JSON.stringify(state))
    save()
    return { dir, file, state, save }
  }
  const owner = (episode = 'ep72', status = 'CONFIRMED') => {
    const dir = path.join(podcastDir, episode)
    fs.mkdirSync(dir, { recursive: true })
    const source = path.join(dir, 'owner-original.txt'), file = path.join(dir, 'owner-dependency.json')
    fs.writeFileSync(source, 'Synthetic offline confirmation; not an owner statement.')
    const receipt = { schema: 'recording-owner-dependency/v1', episode,
      air_date: episode === 'ep72' ? '2026-11-13' : '2026-11-11', status,
      source: { path: source, sha256: sha(fs.readFileSync(source)) },
      ...(status === 'MISSING' ? { question: 'Synthetic explicit owner question' } : {}) }
    const save = () => fs.writeFileSync(file, JSON.stringify(receipt))
    save()
    return { file, source, receipt, save }
  }
  const inspect = (now = afterDue) => inspectRecordingPreflight({ podcastDir, now, freeBytes: 50 * 1024 ** 3 })
  return { root, podcastDir, config, saveConfig, candidate, owner, inspect }
}

function candidateOnly(result, revision) {
  assert.equal(result.episode, 'ep72')
  assert.equal(result.app.candidate, 'CANDIDATE_ONLY')
  assert.equal(result.app.revision, revision)
  assert.equal(result.app.canonical_gate, 'NOT_RUN')
  assert.equal(result.status, 'READY')
  assert.deepEqual(result.code_issues, [])
  assert.match(result.notes.join('\n'), /不代表可錄/u, 'finding a candidate never grants recording readiness')
}

test('EP72 auto selects r3 over r1 numerically, with no per-episode config', t => {
  const f = fixture(t); f.candidate(1); f.candidate(3); f.owner()
  const result = f.inspect()
  candidateOnly(result, 3)
  t.diagnostic(JSON.stringify({ scenario: 'EP72 r1 + r3', status: result.status, app: result.app }))
  f.candidate(10)
  candidateOnly(f.inspect(), 10)
})

test('EP71 config is ignored across midnight; EP72 candidate and owner evidence are read-only', t => {
  const f = fixture(t), old = f.candidate(5, { episode: 'ep71' }), oldOwner = f.owner('ep71')
  f.candidate(1); const latest = f.candidate(3), owner = f.owner()
  Object.assign(f.config.recordingPreflight, { candidateStatePath: old.file, ownerDependencyPath: oldOwner.file }); f.saveConfig()
  const before = [old.file, oldOwner.file, latest.file, owner.file, path.join(f.root, '.podcast-local.json')].map(file => [file, fs.readFileSync(file)])
  const result = f.inspect(acrossMidnight)
  candidateOnly(result, 3)
  t.diagnostic(JSON.stringify({ scenario: 'EP71 config -> EP72', status: result.status, app: result.app, notes: result.notes }))
  assert.equal(result.status, 'READY', '候選已完整收件就 READY，不看時點')
  assert.equal(result.app.owner_dependency, 'CONFIRMED')
  assert.equal(result.app.owner_evidence.path, owner.file)
  assert.deepEqual(result.owner_asks, [])
  for (const key of ['candidateStatePath', 'ownerDependencyPath']) assert.match(result.notes.join('\n'), new RegExp(`${key}.*config 指別集已忽略`, 'u'))
  for (const [file, raw] of before) assert.deepEqual(fs.readFileSync(file), raw)
})

test('same-episode override is honored and still reports stale rounds', t => {
  const f = fixture(t), older = f.candidate(1); f.owner()
  f.config.recordingPreflight.candidateStatePath = older.file; f.saveConfig()
  candidateOnly(f.inspect(), 1)
  f.candidate(3)
  const result = f.inspect()
  assert.equal(result.app.candidate, 'STALE_CANDIDATE')
  assert.equal(result.app.revision, 1)
  assert.equal(result.app.newer_revision, 3)
})

test('newer partial or pending rounds do not supersede a complete candidate', t => {
  const f = fixture(t); f.candidate(1); f.candidate(3); f.owner()
  f.candidate(4, { complete: false }); f.candidate(5, { status: 'PENDING' })
  candidateOnly(f.inspect(), 3)
})

test('deleted EP71 override paths still fall back to EP72 originals', t => {
  const f = fixture(t); f.candidate(3); f.owner()
  Object.assign(f.config.recordingPreflight, {
    candidateStatePath: path.join(f.podcastDir, 'data/drive-candidates/ep71/r5/delivery-state.json'),
    ownerDependencyPath: path.join(f.podcastDir, 'ep71/owner-dependency.json'),
  }); f.saveConfig()
  candidateOnly(f.inspect(), 3)
  assert.equal(f.inspect().app.owner_dependency, 'CONFIRMED')
})

test('invalid same-episode override is rejected instead of silently using auto candidates', t => {
  const f = fixture(t), override = f.candidate(1); f.owner()
  f.candidate(3)
  fs.appendFileSync(path.join(override.dir, 'broadcast-script.md'), 'drift')
  f.config.recordingPreflight.candidateStatePath = override.file; f.saveConfig()
  assert.equal(f.inspect().app.candidate, 'UNKNOWN')
})

for (const kind of ['missing', 'partial', 'pending', 'SHA', 'bytes', 'cross-episode', 'revision', 'review', 'unknown-complete', 'escape']) {
  test(`auto candidate ${kind} never passes or falls back to an older complete round`, t => {
    const f = fixture(t); f.owner()
    if (kind !== 'missing') {
      if (!['partial', 'pending'].includes(kind)) f.candidate(1)
      const c = f.candidate(3, { complete: kind !== 'partial', status: kind === 'pending' ? 'PENDING' : 'DELIVERED' })
      if (kind === 'SHA') fs.appendFileSync(path.join(c.dir, 'broadcast-script.md'), 'drift')
      if (kind === 'bytes') c.state.sources['broadcast-script.md'].bytes += 1
      if (kind === 'cross-episode') c.state.episode = 'ep71'
      if (kind === 'revision') c.state.revision = 2
      if (kind === 'review') fs.unlinkSync(path.join(c.dir, 'candidate-review.md'))
      if (kind === 'unknown-complete') delete c.state.complete
      if (kind === 'escape') {
        const file = path.join(c.dir, 'broadcast-script.md'), outside = path.join(f.root, 'outside.md')
        fs.renameSync(file, outside); fs.symlinkSync(outside, file)
      }
      c.save()
    }
    const result = f.inspect()
    t.diagnostic(JSON.stringify({ scenario: kind, candidate: result.app.candidate, status: result.status }))
    assert.equal(result.app.candidate, 'UNKNOWN')
    assert.equal(result.status, 'CODE_ACTION_REQUIRED')
    assert.equal(result.app.canonical_gate, 'NOT_RUN')
  })
}

test('missing target owner receipt stays UNKNOWN as information only: no owner question, no block, creates nothing', t => {
  const f = fixture(t); f.candidate(3)
  f.config.recordingPreflight.ownerDependencyPath = f.owner('ep71').file; f.saveConfig()
  const result = f.inspect()
  candidateOnly(result, 3)
  t.diagnostic(JSON.stringify({ scenario: 'owner receipt missing', owner_dependency: result.app.owner_dependency, status: result.status, owner_asks: result.owner_asks }))
  assert.equal(result.app.owner_dependency, 'UNKNOWN')
  assert.equal(result.status, 'READY')
  assert.deepEqual(result.owner_asks, [])
  assert.match(result.notes.join('\n'), /沒有本人依賴收據/u)
  assert.equal(fs.existsSync(path.join(f.podcastDir, 'ep72')), false)
})

test('same-episode owner override and explicit MISSING question remain authoritative', t => {
  const f = fixture(t); f.candidate(3)
  const owner = f.owner('ep72', 'MISSING'), override = path.join(f.root, 'custom-owner.json')
  fs.renameSync(owner.file, override); fs.renameSync(owner.source, path.join(f.root, 'owner-original.txt'))
  owner.receipt.source.path = path.join(f.root, 'owner-original.txt')
  fs.writeFileSync(override, JSON.stringify(owner.receipt))
  f.owner()
  f.config.recordingPreflight.ownerDependencyPath = override; f.saveConfig()
  assert.deepEqual(f.inspect().owner_asks, ['Synthetic explicit owner question'])
})

for (const kind of ['source-drift', 'source-missing', 'air-date', 'cross-episode', 'schema']) {
  test(`auto owner ${kind} stays UNKNOWN without trusting invalid evidence`, t => {
    const f = fixture(t); f.candidate(3); const owner = f.owner()
    if (kind === 'source-drift') fs.appendFileSync(owner.source, 'drift')
    if (kind === 'source-missing') fs.unlinkSync(owner.source)
    if (kind === 'air-date') owner.receipt.air_date = '2026-11-11'
    if (kind === 'cross-episode') owner.receipt.episode = 'ep71'
    if (kind === 'schema') owner.receipt.schema = 'unknown'
    owner.save()
    const result = f.inspect()
    assert.equal(result.app.owner_dependency, 'UNKNOWN')
    assert.equal(result.status, 'CODE_ACTION_REQUIRED')
    assert.deepEqual(result.owner_asks, [])
  })
}
