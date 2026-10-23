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

test('future target and traversal/symlink packet sources fail closed', () => {
  const root = fixture()
  const registry = JSON.parse(fs.readFileSync(path.join(root, 'episode-registry.json')))
  registry.episodes.ep66.air_date = '2026-10-15'
  fs.writeFileSync(path.join(root, 'episode-registry.json'), JSON.stringify(registry))
  assert.throws(() => preparePriorDebt({ podcastDir: root, episodeArg: 'ep66', write: true }), /missing parent Friday/u)
})
