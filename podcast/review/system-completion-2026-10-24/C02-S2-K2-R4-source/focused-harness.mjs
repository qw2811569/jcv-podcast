import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import {
  CalendarSourceBindingError,
  consumeCalendarSourceBindingLeaf,
  prepareCalendarSourceBinding,
  readCalendarSourceBinding,
} from '../../../tools/lib/calendar-source-binding.mjs'
import { makeCalendarSourceBindingFixture } from '../../../tools/testlib/calendar-source-binding-fixture.mjs'

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..')
const digest = raw => createHash('sha256').update(raw).digest('hex')
const ref = (root, rel) => { const raw = fs.readFileSync(path.join(root, rel)); return { path: rel, bytes: raw.length, sha256: digest(raw) } }
const writeJson = (root, rel, value) => { const raw = Buffer.from(`${JSON.stringify(value, null, 2)}\n`); fs.writeFileSync(path.join(root, rel), raw); return { path: rel, bytes: raw.length, sha256: digest(raw) } }
const clock = () => new Date('2026-10-24T06:30:00Z')
const records = []
const record = (name, actual) => records.push({ name, ...actual })
const typed = (name, effect, code, { cause = true, identity = null } = {}) => {
  let caught
  try { effect() } catch (error) { caught = error }
  assert.ok(caught instanceof CalendarSourceBindingError, `${name}: typed`)
  assert.equal(caught.code, code, `${name}: code`)
  assert.equal(caught.critical, true, `${name}: critical`)
  if (cause) assert.ok(caught.cause instanceof Error, `${name}: cause`)
  if (identity) assert.equal(caught, identity, `${name}: identity`)
  record(name, { code: caught.code, critical: caught.critical, cause: caught.cause?.constructor.name ?? null, identity: identity ? caught === identity : null })
}
const madeFixture = () => {
  const fixture = makeCalendarSourceBindingFixture(repo)
  const made = prepareCalendarSourceBinding({ podcastDir: fixture.root, requestPath: fixture.requestPath, expectedSha256: fixture.expectedSha256, write: true, clock })
  return { fixture, made }
}

{
  const { fixture: f, made } = madeFixture()
  try {
    const handle = readCalendarSourceBinding({ podcastDir: f.root, bindingRef: made.descriptor.binding_ref, episode: 'ep68' })
    const authorities = handle.data.policy.lineage.slice(0, 2).map(row => row.authority_ref)
    assert.deepEqual(authorities.map(item => item.path), [
      'data/strategy-evaluation/research-mainline-shadow-v3-amendment-authority-2026-09-26.json',
      'data/strategy-evaluation/research-mainline-shadow-v2-amendment-authority-2026-09-25.json',
    ])
    assert.equal(handle.data.policy.lineage[2].authority_ref, null)
    assert.equal(handle.data.policy.lineage[2].authority, null)
    for (const authority of authorities) {
      const raw = fs.readFileSync(path.join(f.root, authority.path))
      assert.equal(authority.bytes, raw.length)
      assert.equal(authority.sha256, digest(raw))
    }
    record('SC01 producer/read authority triples', { authority_refs: authorities, base_null: true })
    let callbacks = 0
    consumeCalendarSourceBindingLeaf({ podcastDir: f.root, handle, effect: fresh => { callbacks++; assert.notEqual(fresh, handle); return 'ok' } })
    assert.equal(callbacks, 1)
    record('normal leaf', { callbacks })

    const sentinel = Object.assign(new Error('caller EEXIST sentinel'), { code: 'EEXIST' })
    assert.throws(() => consumeCalendarSourceBindingLeaf({ podcastDir: f.root, handle, effect: () => { throw sentinel } }), error => error === sentinel)
    record('caller EEXIST sentinel', { identity: true, code: sentinel.code })

    const prior = new CalendarSourceBindingError('CALLER_TYPED', 'caller typed')
    typed('caller typed sentinel', () => consumeCalendarSourceBindingLeaf({ podcastDir: f.root, handle, effect: () => { throw prior } }), 'CALLER_TYPED', { cause: false, identity: prior })

    const lock = path.join(f.root, 'data/calendar-source-bundles.lock')
    const foreign = Buffer.from('foreign-lock\n')
    fs.writeFileSync(lock, foreign, { flag: 'wx' })
    let busyCallbacks = 0
    typed('foreign lock BUSY', () => consumeCalendarSourceBindingLeaf({ podcastDir: f.root, handle, effect: () => { busyCallbacks++ } }), 'BUSY')
    assert.equal(busyCallbacks, 0)
    assert.deepEqual(fs.readFileSync(lock), foreign)
    record('foreign lock preservation', { callbacks: busyCallbacks, bytes_unchanged: true })
  } finally { f.cleanup() }
}

{
  const { fixture: f, made } = madeFixture()
  try {
    fs.unlinkSync(path.join(f.root, f.request.inputs.twse_text.path))
    typed('source missing', () => readCalendarSourceBinding({ podcastDir: f.root, bindingRef: made.descriptor.binding_ref, episode: 'ep68' }), 'REF_MISSING')
  } finally { f.cleanup() }
}

{
  const { fixture: f } = madeFixture()
  try {
    fs.writeFileSync(path.join(f.root, 'data/calendar-source-bindings/ep68/intent.json'), '{')
    typed('same-intent JSON', () => prepareCalendarSourceBinding({ podcastDir: f.root, requestPath: f.requestPath, expectedSha256: f.expectedSha256, write: true, clock }), 'JSON_INVALID')
  } finally { f.cleanup() }
}

{
  const { fixture: f, made } = madeFixture()
  try {
    const base = 'data/calendar-source-bindings/ep68'
    const request = JSON.parse(fs.readFileSync(path.join(f.root, f.requestPath)))
    request.inputs.annual = f.request.inputs.tpex_raw
    const requestRef = writeJson(f.root, f.requestPath, request)
    const view = JSON.parse(fs.readFileSync(path.join(f.root, `${base}/year-view.json`)))
    view.annual_ref = request.inputs.annual
    const viewRef = writeJson(f.root, `${base}/year-view.json`, view)
    const binding = JSON.parse(fs.readFileSync(path.join(f.root, `${base}/binding.json`)))
    binding.view_ref = viewRef
    const bindingRef = writeJson(f.root, `${base}/binding.json`, binding)
    const intent = JSON.parse(fs.readFileSync(path.join(f.root, `${base}/intent.json`)))
    intent.request_sha256 = requestRef.sha256; intent.binding_ref = bindingRef
    writeJson(f.root, `${base}/intent.json`, intent)
    const pin = JSON.parse(fs.readFileSync(path.join(f.root, `${base}/pin.json`)))
    pin.binding_ref = bindingRef; pin.view_generation = viewRef.sha256
    writeJson(f.root, `${base}/pin.json`, pin)
    typed('annual parser', () => readCalendarSourceBinding({ podcastDir: f.root, bindingRef, episode: 'ep68' }), 'ANNUAL_INVALID')
    assert.notDeepEqual(bindingRef, made.descriptor.binding_ref)
  } finally { f.cleanup() }
}

{
  const { fixture: f, made } = madeFixture()
  try {
    fs.unlinkSync(path.join(f.root, 'data/strategy-evaluation/research-mainline-shadow-policy-v2.json'))
    typed('policy lineage', () => readCalendarSourceBinding({ podcastDir: f.root, bindingRef: made.descriptor.binding_ref, episode: 'ep68' }), 'POLICY_INVALID')
  } finally { f.cleanup() }
}

{
  const { fixture: f, made } = madeFixture()
  try {
    typed('invalid date', () => readCalendarSourceBinding({ podcastDir: f.root, bindingRef: made.descriptor.binding_ref, episode: 'ep68', requiredRange: { from: '2026-13-01', through: '2026-11-06' } }), 'DATE_INVALID', { cause: false })
  } finally { f.cleanup() }
}

process.stdout.write(`${JSON.stringify({ schema: 'k2-r4-source-focused-harness/v1', node: process.version, cases: records }, null, 2)}\n`)
