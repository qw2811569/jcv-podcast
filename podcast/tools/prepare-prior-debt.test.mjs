import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

import { preparePriorDebt, readBoundPriorDebt, renderPriorDebt } from './prepare-prior-debt.mjs'

const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
const repoPodcast = path.resolve(import.meta.dirname, '..')

function fixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'prior-debt-'))
  fs.cpSync(path.join(repoPodcast, 'review/ep66-recording-2026-10-23'), path.join(root, 'review/ep66-recording-2026-10-23'), { recursive: true })
  fs.writeFileSync(path.join(root, 'episode-registry.json'), JSON.stringify({ active_episode: 'ep66', episodes: {
    ep64: { episode: 64, air_date: '2026-10-16', slot_type: 'fri', status: 'published' },
    ep65: { episode: 65, air_date: '2026-10-21', slot_type: 'wed', status: 'published' },
    ep66: { episode: 66, air_date: '2026-10-23', slot_type: 'fri', status: 'in_production' },
  } }))
  return root
}

function installCanonical(root, transform = value => value) {
  const packetRoot = path.join(root, 'review/ep66-recording-2026-10-23/packet')
  const manifest = JSON.parse(fs.readFileSync(path.join(packetRoot, 'source-manifest.json')))
  for (const name of ['published-calls.json', 'frozen-calls.json', 'forecast-contracts.json']) {
    const row = manifest.files.find(item => item.path === `ep64/${name}`)
    assert.ok(row, `missing fixture row ep64/${name}`)
    const packetPath = row.packet_path.replace(/^podcast\//u, '')
    const value = JSON.parse(fs.readFileSync(path.join(root, packetPath)))
    const target = path.join(root, 'ep64', name)
    fs.mkdirSync(path.dirname(target), { recursive: true })
    fs.writeFileSync(target, JSON.stringify(transform(value, name)))
  }
}

test('packet producer keeps five stock calls, separate CASH, manual file, and is idempotent', () => {
  const root = fixture(), dir = path.join(root, 'review/ep66-recording-2026-10-23')
  fs.writeFileSync(path.join(dir, 'prior-debt.md'), 'manual owner text\n')
  const first = preparePriorDebt({ podcastDir: root, episodeArg: 'ep66', phase: 'research', write: true })
  assert.equal(first.status, 'WRITTEN')
  assert.deepEqual(first.value.calls.map(call => call.call_id), ['EP64-6278', 'EP64-8210', 'EP64-3131', 'EP64-6526', 'EP64-8112'])
  assert.ok(first.value.cash)
  assert.equal(first.value.assertions.actual, null)
  assert.equal(first.value.assertions.hit_rate, null)
  assert.equal(fs.readFileSync(path.join(dir, 'prior-debt.md'), 'utf8'), 'manual owner text\n')
  const mtime = fs.statSync(path.join(root, first.path)).mtimeMs
  const second = preparePriorDebt({ podcastDir: root, episodeArg: 'ep66', phase: 'research', write: true })
  assert.equal(second.status, 'UNCHANGED')
  assert.equal(fs.statSync(path.join(root, first.path)).mtimeMs, mtime)
  assert.equal(preparePriorDebt({ podcastDir: root, episodeArg: 'ep66', phase: 'writing' }).status, 'UNCHANGED')
})

test('bound reader rejects deletion/duplication and raw SHA drift', () => {
  const root = fixture()
  const made = preparePriorDebt({ podcastDir: root, episodeArg: 'ep66', phase: 'research', write: true })
  const target = path.join(root, made.path)
  const original = fs.readFileSync(target, 'utf8')
  const deletedValue = structuredClone(made.value)
  deletedValue.calls.pop()
  const deleted = renderPriorDebt(deletedValue)
  fs.writeFileSync(target, deleted)
  assert.throws(() => readBoundPriorDebt(root, { path: made.path, bytes: Buffer.byteLength(deleted), sha256: sha(deleted), episode: 'ep66', air_date: '2026-10-23' }), /projection semantic drift/u)
  fs.writeFileSync(target, original)
  const changed = original.replace('"call_id": "EP64-8210"', '"call_id": "EP64-6278"')
  fs.writeFileSync(target, changed)
  assert.throws(() => readBoundPriorDebt(root, { path: made.path, bytes: Buffer.byteLength(changed), sha256: sha(changed), episode: 'ep66', air_date: '2026-10-23' }), /call population invalid/u)
  fs.writeFileSync(target, original)
  fs.appendFileSync(path.join(root, 'review/ep66-recording-2026-10-23/packet/sources/formal-native/ep64/published-calls.json'), ' ')
  assert.throws(() => readBoundPriorDebt(root, { path: made.path, bytes: Buffer.byteLength(original), sha256: sha(original), episode: 'ep66', air_date: '2026-10-23' }), /manifest\/source drift/u)
})

test('canonical-empty producer and bound reader freeze the same version comparison', () => {
  const root = fixture()
  installCanonical(root, value => {
    if (value.calls) value.calls = []
    if (value.contracts) value.contracts = []
    return value
  })
  const made = preparePriorDebt({ podcastDir: root, episodeArg: 'ep66', phase: 'research', write: true })
  assert.equal(made.value.calls.length, 5)
  assert.ok(made.value.cash)
  assert.deepEqual(made.value.version_comparison.canonical.populations, { published: [], frozen: [], contracts: [] })
  assert.equal(made.value.version_comparison.historical.populations.frozen.length, 5)
  assert.match(made.value.version_comparison.reason, /\(0 vs 5\)/u)
  const input = { path: made.path, bytes: made.bytes, sha256: made.sha256, episode: 'ep66', air_date: '2026-10-23' }
  assert.deepEqual(readBoundPriorDebt(root, input), made.value)
})

test('canonical disclosure-only population is frozen and readable without erasing packet duties', () => {
  const root = fixture()
  installCanonical(root, (value, name) => {
    if (value.calls) value.calls = name === 'published-calls.json' ? [{ call_id: 'EP64-DISCLOSURE', name: '風險揭露', scored: false }] : []
    if (value.contracts) value.contracts = []
    return value
  })
  const made = preparePriorDebt({ podcastDir: root, episodeArg: 'ep66', phase: 'research', write: true })
  assert.equal(made.value.calls.length, 5)
  assert.deepEqual(made.value.version_comparison.canonical.populations.published, ['EP64-DISCLOSURE'])
  assert.match(made.value.version_comparison.reason, /disclosure\/population differs/u)
  const input = { path: made.path, bytes: made.bytes, sha256: made.sha256, episode: 'ep66', air_date: '2026-10-23' }
  assert.equal(readBoundPriorDebt(root, input).calls.length, 5)
})

test('comparison metadata, receipts, and source bytes remain exact fail-closed inputs', () => {
  const root = fixture()
  installCanonical(root, value => {
    if (value.calls) value.calls = []
    if (value.contracts) value.contracts = []
    return value
  })
  const made = preparePriorDebt({ podcastDir: root, episodeArg: 'ep66', phase: 'research', write: true })
  const altered = structuredClone(made.value)
  altered.version_comparison.canonical.populations.frozen.push('INVENTED')
  const text = renderPriorDebt(altered)
  fs.writeFileSync(path.join(root, made.path), text)
  assert.throws(() => readBoundPriorDebt(root, { path: made.path, bytes: Buffer.byteLength(text), sha256: sha(text), episode: 'ep66', air_date: '2026-10-23' }), /projection semantic drift/u)

  fs.writeFileSync(path.join(root, made.path), renderPriorDebt(made.value))
  fs.appendFileSync(path.join(root, 'ep64/frozen-calls.json'), ' ')
  assert.throws(() => readBoundPriorDebt(root, { path: made.path, bytes: made.bytes, sha256: made.sha256, episode: 'ep66', air_date: '2026-10-23' }), /manifest\/source drift/u)
})

test('a malformed canonical comparison source is rejected rather than classified as a version gap', () => {
  const root = fixture()
  installCanonical(root, (value, name) => {
    if (value.calls) value.calls = []
    if (value.contracts) value.contracts = []
    if (name === 'frozen-calls.json') value.episode = 'EP63'
    return value
  })
  assert.throws(() => preparePriorDebt({ podcastDir: root, episodeArg: 'ep66', phase: 'research', write: true }), /parent source episode mismatch/u)
})

test('packet-only research binding ignores canonical and optional actual arriving during writing', () => {
  const root = fixture()
  const made = preparePriorDebt({ podcastDir: root, episodeArg: 'ep66', phase: 'research', write: true })
  const before = fs.readFileSync(path.join(root, made.path))
  installCanonical(root)
  fs.writeFileSync(path.join(root, 'ep64/actual-transcript.json'), JSON.stringify({ invented: true }))
  const writing = preparePriorDebt({ podcastDir: root, episodeArg: 'ep66', phase: 'writing' })
  assert.equal(writing.status, 'UNCHANGED')
  assert.equal(writing.value.assertions.actual, null)
  assert.deepEqual(fs.readFileSync(path.join(root, made.path)), before)
})

test('future target and traversal/symlink packet sources fail closed', () => {
  const root = fixture()
  const registry = JSON.parse(fs.readFileSync(path.join(root, 'episode-registry.json')))
  registry.episodes.ep66.air_date = '2026-10-15'
  fs.writeFileSync(path.join(root, 'episode-registry.json'), JSON.stringify(registry))
  assert.throws(() => preparePriorDebt({ podcastDir: root, episodeArg: 'ep66', write: true }), /missing parent Friday/u)
})
