import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { deliveryInputs, fingerprint, safeFile, consumedSource, inspectDeliveryEvidence, deliveryEvidencePorts, digest } from './delivery-evidence-read.mjs'
import { SUPPORT, COPIES } from './delivery-proposal-files.mjs'

function rootFor(t) {
  // Explicit owned scratch only; never fall back to cwd or a shared /tmp root.
  const parent = process.env.A05_TEST_DATA
  assert.ok(parent && path.isAbsolute(parent), 'A05_TEST_DATA must name an owned absolute scratch root')
  const root = fs.mkdtempSync(path.join(parent, 'a05-read-'))
  assert.ok(fs.realpathSync(root).startsWith(fs.realpathSync(parent) + path.sep))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  return root
}
function write(root, rel, value) {
  const file = path.join(root, rel); fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, typeof value === 'string' ? value : JSON.stringify(value))
}
function inputsFixture(root) {
  for (const phase of ['research', 'writing']) write(root, `ep55/cowork/brief.${phase}.json`, {
    required_inputs: [{ path: 'source.md', role: 'generic' }],
    optional_inputs: [{ path: 'optional.md', consumable: true }, { path: 'not-consumed.md', consumable: false }],
  })
  write(root, 'source.md', 'fake source'); write(root, 'optional.md', 'fake optional')
  write(root, 'ep55/cowork/review.md', '```cowork-self-review\nsynthetic self-review\n```\n')
}
const valueOrError = fn => { try { return { value: fn() } } catch (e) { return { error: { name: e.name, message: e.message } } } }

function acceptedFixture(root) {
  const ep = 'ep55'
  inputsFixture(root)
  write(root, 'tools/episode-types.json', { schema_version: 1, types: { wed: {
    id: 'wed', expected_weekday: 'wed',
    segment_roles: [1, 2, 3].map(n => ({ n, role_id: `fake${n}`, heading_lint_any_of: [`fake${n}`], note: 'synthetic only' })),
    required_artifact_roles: ['fake'], prohibited_artifact_roles: [],
    producer_artifacts: [{ id: 'fake', lane: 'release', canonical_files: ['fake.json'] }],
    manifest_artifacts: { fake: '{episode}/fake.json' }, dynamic_manifest_artifacts: {},
  } } })
  write(root, 'episode-registry.json', { schema_version: 1, active_episode: ep, episodes: { [ep]: {
    episode: 55, air_date: '2026-08-26', weekday: 'wed', slot_type: 'wed',
    previous_published_episode: 'ep54', status: 'in_production', exception: null,
  } } })
  const proposal = {}
  for (const name of [...SUPPORT, ...Object.keys(COPIES)]) {
    write(root, `${ep}/${name}`, `synthetic ${name}`)
    write(root, `${ep}/proposal/${name}`, `synthetic ${name}`)
    proposal[name] = { source: `${ep}/proposal/${name}`, after: fingerprint(root, `${ep}/${name}`), before: 'existing' }
  }
  const inputs = deliveryInputs(root, ep); delete inputs[`${ep}/cowork/review.md`]
  const subject = digest({ inputs, proposal })
  const reviews = [`${ep}/review-a.json`, `${ep}/review-b.json`]
  for (const file of reviews) write(root, file, { verdict: 'ACCEPT', subject_sha256: subject, issues: [],
    reason: 'synthetic mechanical acceptance only; not a real model review or authentication' })
  const accepted = { proposal, subject, reviews, review_mode: 'post-writing-mutual-review',
    model_steps: ['claude-review', 'codex-review', 'claude-final-review'].map((label, i) => ({ label, code: 0,
      started_at: `2026-08-01T00:0${i}:00Z`, finished_at: `2026-08-01T00:0${i}:30Z` })) }
  write(root, `data/delivery-jobs/${ep}/latest.json`, { schema_version: 'podcast-delivery/v1', episode: ep,
    accepted, accepted_sha256: digest(accepted), input_sha256: digest(inputs) })
  return ep
}

export function registerReadTests(golden, legacy) {
  test('synthetic accepted receipt and legacy lazy ABI match exact donor', t => {
    const root = rootFor(t), ep = acceptedFixture(root)
    const opts = { marketProjection: () => ({ status: 'NOT_APPLICABLE', issues: [] }) }
    const got = inspectDeliveryEvidence(root, ep, opts)
    assert.equal(got.ok, true)
    if (golden) assert.deepEqual(got, golden.inspectDeliveryEvidence(root, ep, opts))
    if (legacy) {
      for (const options of [undefined, {}, { marketProjection: undefined }, opts, { marketProjection: null }, { marketProjection: false }, null]) {
        assert.deepEqual(valueOrError(() => legacy(root, ep, options)),
          valueOrError(() => golden.inspectDeliveryEvidence(root, ep, options)))
      }
      assert.match(legacy(root, ep, { marketProjection: null }).issues[0], /marketProjection is not a function/)
      fs.unlinkSync(path.join(root, `data/delivery-jobs/${ep}/latest.json`))
      assert.equal(legacy(root, ep, { marketProjection: null }), null)
      assert.equal(golden.inspectDeliveryEvidence(root, ep, { marketProjection: null }), null)
    }
  })
  test('strict missing/null/nonfunction callback throws before any application IO', () => {
    const old = fs.existsSync; let calls = 0
    fs.existsSync = () => { calls++; throw Error('UNEXPECTED_IO') }
    try {
      for (const value of [undefined, null, 0, false, {}]) {
        assert.throws(() => inspectDeliveryEvidence('/never-read', 'ep55', { marketProjection: value }), /DELIVERY_MARKET_PROJECTION_REQUIRED/)
      }
      assert.equal(calls, 0)
      assert.doesNotThrow(() => deliveryEvidencePorts(null))
      assert.equal(calls, 0)
    } finally { fs.existsSync = old }
  })
  test('regular reads and missing file use the same positively readable root', t => {
    const root = rootFor(t); inputsFixture(root)
    assert.match(fingerprint(root, 'source.md'), /^[a-f0-9]{64}$/)
    assert.equal(fingerprint(root, 'missing.md'), null)
    const before = fs.readFileSync(path.join(root, 'source.md'))
    const got = deliveryInputs(root, 'ep55')
    assert.ok(got['optional.md']); assert.equal(Object.hasOwn(got, 'not-consumed.md'), false)
    assert.match(got.$cowork_self_review, /^[a-f0-9]{64}$/)
    if (golden) assert.deepEqual(got, golden.deliveryInputs(root, 'ep55'))
    assert.deepEqual(fs.readFileSync(path.join(root, 'source.md')), before)
  })
  test('safeFile traversal/absolute and fingerprint directory errors preserve original strings', t => {
    const root = rootFor(t); inputsFixture(root)
    for (const rel of ['../x', '/absolute', 'x/../y', 'ep55/cowork']) {
      const got = valueOrError(() => fingerprint(root, rel)); assert.ok(got.error)
      if (golden) assert.deepEqual(got, valueOrError(() => golden.fingerprint(root, rel)))
    }
    assert.equal(safeFile(root, 'source.md'), path.join(root, 'source.md'))
  })
  if (process.env.A05_SYMLINK_ROOT) test('prebuilt owned symlink/dangling/root-symlink retain donor behavior and limitations', () => {
    const root = process.env.A05_SYMLINK_ROOT
    assert.ok(fs.realpathSync(root).startsWith(fs.realpathSync(process.env.A05_TEST_DATA) + path.sep))
    assert.ok(fingerprint(root, 'source.md'))
    assert.throws(() => fingerprint(root, 'link.md'), /DELIVERY_SYMLINK/)
    if (golden) assert.deepEqual(valueOrError(() => fingerprint(root, 'link.md')), valueOrError(() => golden.fingerprint(root, 'link.md')))
    // Existing existsSync-before-lstat weakness is documented, not silently fixed.
    assert.equal(fingerprint(root, 'dangling'), null)
    if (golden) assert.equal(golden.fingerprint(root, 'dangling'), null)
    const linkRoot = path.join(root, 'root-link')
    assert.equal(fingerprint(linkRoot, 'source.md'), fingerprint(root, 'source.md'))
    if (golden) assert.equal(fingerprint(linkRoot, 'source.md'), golden.fingerprint(linkRoot, 'source.md'))
  })
  if (process.env.A05_DENIED_FILE) test('permission-denied existsSync/read throw, not trusted missing evidence', t => {
    const root = rootFor(t); inputsFixture(root)
    assert.ok(fingerprint(root, 'source.md'))
    assert.throws(() => fs.existsSync(process.env.A05_DENIED_FILE), { code: 'ERR_ACCESS_DENIED' })
    assert.throws(() => fs.readFileSync(process.env.A05_DENIED_FILE), { code: 'ERR_ACCESS_DENIED' })
  })
  test('method binding must retain exact path/hash/bytes', () => {
    const item = { role: 'voice_profile', path: 'voice.md', sha256: 'a', bytes: 1 }
    const methods = new Map([['voice_profile', { source_path: 'voice.md', sha256: 'a', bytes: 1, snapshot_path: 'snapshot.bin' }]])
    assert.equal(consumedSource(item, methods), 'snapshot.bin')
    for (const patch of [{ path: 'other' }, { sha256: 'b' }, { bytes: 2 }]) {
      assert.throws(() => consumedSource({ ...item, ...patch }, methods), /DELIVERY_METHOD_BRIEF_DRIFT/)
    }
    if (golden) assert.equal(consumedSource(item, methods), golden.consumedSource(item, methods))
  })
  test('invalid receipt stays failed and absence is positively distinguished', t => {
    const root = rootFor(t), ep = 'ep55', file = `data/delivery-jobs/${ep}/latest.json`
    write(root, file, { invalid: 'synthetic only' })
    const opts = { marketProjection: () => ({ status: 'NOT_APPLICABLE', issues: [] }) }
    assert.equal(inspectDeliveryEvidence(root, ep, opts).ok, false)
    if (golden) assert.deepEqual(inspectDeliveryEvidence(root, ep, opts), golden.inspectDeliveryEvidence(root, ep, opts))
    if (legacy) {
      assert.deepEqual(legacy(root, ep, opts), golden.inspectDeliveryEvidence(root, ep, opts))
      assert.throws(() => legacy(root, ep, null), TypeError)
    }
    fs.unlinkSync(path.join(root, file))
    assert.equal(inspectDeliveryEvidence(root, ep, opts), null)
    if (golden) assert.equal(golden.inspectDeliveryEvidence(root, ep, opts), null)
    if (legacy) assert.equal(legacy(root, ep, { marketProjection: null }), null)
  })
}
// The generic glob does not authorize these IO profiles. No implicit scratch,
// skip, or passing placeholder: cases are unregistered without an owned root.
if (process.env.A05_TEST_DRIVER !== 'external' && process.env.A05_TEST_DATA) registerReadTests()
