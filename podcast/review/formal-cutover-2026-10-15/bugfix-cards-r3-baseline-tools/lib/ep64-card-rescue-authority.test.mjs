import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'

async function api() {
  try { return await import('./ep64-card-rescue-authority.mjs') }
  catch (error) { if (error.code === 'ERR_MODULE_NOT_FOUND') assert.fail('缺少 EP64 card-only safety boundary'); throw error }
}
function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ep64-card-rescue-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  return root
}
const binding = () => ({ episode: 'ep64', airDate: '2026-10-16',
  stateSha: '0f30cfc040bc9725501dcda0183bb8b942e344ffe8d2eea51aaa2f5f237c4b8e',
  transactionSha: '872d84ffb32aedeeab679a2fa265aa6bdfbd9dcb823a90184e29b336a90c4172',
  previewGeneration: 'g1792148664384-896380-defec415',
  previewJsonSha: 'd2dd75bd87fd49f862d3c08c59b14b8f6082586654be2012a70060e32885d71c',
  previewMdSha: '943770deeaa31ba8e6bf328ee502a2f920fdc74133a30dda3fbf6177eb201ab7',
  expectedScriptSha: 'a'.repeat(64), scriptSha: 'a'.repeat(64), now: new Date('2026-10-17T12:00:00+08:00') })

test('wrong identity, pinned bytes or staged script cannot authorize the rescue', async () => {
  const { validateEp64Binding } = await api()
  for (const [key, value] of Object.entries({ episode: 'ep66', airDate: '2026-10-23',
    stateSha: 'b'.repeat(64), transactionSha: 'b'.repeat(64), previewGeneration: 'other',
    previewJsonSha: 'b'.repeat(64), previewMdSha: 'b'.repeat(64), scriptSha: 'b'.repeat(64), expectedScriptSha: '' })) {
    assert.throws(() => validateEp64Binding({ ...binding(), [key]: value }), /EP64_RESCUE/)
  }
  assert.doesNotThrow(() => validateEp64Binding(binding()))
})
test('weekend exception expires at the actual Taipei Sunday end, with no invalid clock', async () => {
  const { validateEp64Binding } = await api()
  for (const now of [new Date('2026-10-16T19:59:59+08:00'), new Date('2026-10-19T00:00:00+08:00'), new Date('invalid')]) {
    assert.throws(() => validateEp64Binding({ ...binding(), now }), /EP64_RESCUE/)
  }
  assert.doesNotThrow(() => validateEp64Binding({ ...binding(), now: new Date('2026-10-18T23:59:59.999+08:00') }))
})
test('reservation is append-once and failed first attempt remains consumed', async t => {
  const { reserveRescue } = await api()
  const root = fixture(t)
  const receipt = reserveRescue(root, { authorization: '19:4x', status: 'RESERVED' })
  const original = fs.readFileSync(receipt)
  assert.throws(() => reserveRescue(root, { status: 'RESERVED' }), /EEXIST/)
  assert.deepEqual(fs.readFileSync(receipt), original)
})
test('producer flock stays held across awaits and is released only on completion', async t => {
  const { withProducerFlock } = await api()
  const root = fixture(t)
  const lock = path.join(root, '.tmp/post-close/producer.lock')
  const probe = () => spawnSync('/usr/bin/flock', ['-n', '-E', '75', lock, '/usr/bin/true']).status
  await withProducerFlock(root, async () => {
    assert.equal(probe(), 75)
    await new Promise(resolve => setTimeout(resolve, 15))
    assert.equal(probe(), 75)
  })
  assert.equal(probe(), 0)
  const fd = fs.openSync(lock, 'a')
  spawnSync('/usr/bin/flock', ['-n', '3'], { stdio: ['ignore', 'ignore', 'ignore', fd] })
  try { await assert.rejects(withProducerFlock(root, async () => assert.fail('busy producer executed')), /PRODUCER_BUSY/) }
  finally { fs.closeSync(fd) }
})
test('producer lock symlink is rejected without touching its target', async t => {
  const { withProducerFlock } = await api()
  const root = fixture(t)
  const target = path.join(root, 'protected')
  fs.writeFileSync(target, 'original')
  fs.mkdirSync(path.join(root, '.tmp/post-close'), { recursive: true })
  fs.symlinkSync(target, path.join(root, '.tmp/post-close/producer.lock'))
  await assert.rejects(withProducerFlock(root, async () => {}), /EP64_RESCUE/)
  assert.equal(fs.readFileSync(target, 'utf8'), 'original')
})
test('each child stops on protected edit, addition, removal or symlink change', async t => {
  const { treeSnapshot, assertAllowedChanges, auditedChild } = await api()
  const root = fixture(t)
  const file = path.join(root, 'draft.md')
  fs.writeFileSync(file, 'original')
  const before = treeSnapshot(root)
  fs.writeFileSync(file, 'changed')
  assert.throws(() => assertAllowedChanges(before, treeSnapshot(root), () => false), /draft.md/)
  fs.unlinkSync(file)
  assert.throws(() => assertAllowedChanges(before, treeSnapshot(root), () => false), /draft.md/)
  fs.writeFileSync(file, 'original')
  fs.symlinkSync('draft.md', path.join(root, 'alias'))
  assert.throws(() => assertAllowedChanges(before, treeSnapshot(root), () => false), /alias/)
  fs.unlinkSync(path.join(root, 'alias'))
  await assert.rejects(auditedChild(root, () => false, async () => {
    fs.writeFileSync(file, 'forbidden child edit')
    throw Error('child failed too')
  }), /EP64_RESCUE_PROTECTED_DRIFT.*draft.md/)
  assert.equal(fs.readFileSync(file, 'utf8'), 'forbidden child edit', 'failure evidence must not be rolled back')
})
test('an allowlisted output cannot be replaced by a symlink into protected staged data', async t => {
  const { treeSnapshot, assertAllowedChanges } = await api()
  const root = fixture(t)
  const before = treeSnapshot(root)
  fs.symlinkSync('/tmp', path.join(root, 'output'))
  assert.throws(() => assertAllowedChanges(before, treeSnapshot(root), () => true), /EP64_RESCUE.*SYMLINK/)
})
test('missing or mismatched production pins never mint a capability or start a child', async t => {
  const { withEp64CardAuthority } = await api()
  const root = fixture(t)
  fs.mkdirSync(path.join(root, 'ep64/cowork/staged'), { recursive: true })
  fs.mkdirSync(path.join(root, 'data/author-jobs/ep64'), { recursive: true })
  fs.writeFileSync(path.join(root, 'episode-registry.json'), JSON.stringify({ active_episode: 'ep64', episodes: {
    ep64: { status: 'in_production', slot_type: 'fri', air_date: '2026-10-16' },
  } }))
  fs.writeFileSync(path.join(root, 'data/author-jobs/ep64/latest.json'), '{}')
  await assert.rejects(withEp64CardAuthority(root, 'a'.repeat(64), async () => assert.fail('unbound child ran')))
  assert.equal(fs.existsSync(path.join(root, 'data/ep64-card-rescue/reservation.json')), false)
  assert.equal(fs.readFileSync(path.join(root, 'data/author-jobs/ep64/latest.json'), 'utf8'), '{}')
  assert.equal(fs.existsSync(path.join(root, 'data/.production-tick.lock')), false)
  assert.equal(fs.existsSync(path.join(root, 'ep64/cowork/.session-lock')), false)
})

test('an existing card worker lock is never reconciled or removed by the rescue', async t => {
  const { assertEp64Idle } = await api()
  const root = fixture(t)
  const lock = path.join(root, 'data/card-jobs/ep64/.worker-lock')
  fs.mkdirSync(lock, { recursive: true })
  fs.writeFileSync(path.join(lock, 'owner.json'), '{"pid":999999999,"started_at":"2026-10-16T00:00:00Z"}')
  assert.throws(() => assertEp64Idle(root), /EP64_RESCUE.*WORKER_LOCK/)
  assert.equal(fs.existsSync(path.join(lock, 'owner.json')), true)
})
test('malformed active_child PGID is busy, never permission to start a new worker', async t => {
  const { assertEp64Idle } = await api()
  const root = fixture(t)
  const job = path.join(root, 'data/author-jobs/ep64')
  fs.mkdirSync(job, { recursive: true })
  fs.writeFileSync(path.join(job, 'latest.json'), '{"active_child":{"pgid":"unknown"}}')
  assert.throws(() => assertEp64Idle(root), /EP64_RESCUE_ACTIVE_CHILD/)
})

test('an external existing alias is refused before any child can mutate its target', t => {
  const root = fixture(t), outside = fs.mkdtempSync(path.join(os.tmpdir(), 'ep64-outside-'))
  t.after(() => fs.rmSync(outside, { recursive: true, force: true }))
  fs.writeFileSync(path.join(outside, 'draft.md'), 'original')
  fs.symlinkSync(outside, path.join(root, 'existing-alias'))
  return api().then(({ treeSnapshot }) => assert.throws(() => treeSnapshot(root), /EXTERNAL_SYMLINK/))
})
test('data parent alias cannot receive a production lock before authority rejection', async t => {
  const root = fixture(t), outside = fs.mkdtempSync(path.join(os.tmpdir(), 'ep64-lock-outside-'))
  t.after(() => fs.rmSync(outside, { recursive: true, force: true }))
  fs.symlinkSync(outside, path.join(root, 'data'))
  const original = fs.openSync
  let written = false
  fs.openSync = function(file, ...args) {
    if (String(file).endsWith('/data/.production-tick.lock')) written = true
    return original.call(this, file, ...args)
  }
  try {
    const { withEp64CardAuthority } = await api()
    await assert.rejects(withEp64CardAuthority(root, 'a'.repeat(64), async () => assert.fail('minted')))
  } finally { fs.openSync = original }
  assert.equal(written, false)
})
