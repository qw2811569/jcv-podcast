// All receipts and crashes here are SYNTHETIC local fixtures; no P3 runtime.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import { withEp65WriterLock } from './ep65-writer-lock.mjs'
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
const evidence = fs.mkdtempSync(path.join(os.tmpdir(), 'ledger-r32-cap-SYNTHETIC-'))
console.log('SYNTHETIC_EVIDENCE', evidence)
let serial = 0
async function fixture(pairs = 1) {
  const root = path.join(evidence, String(++serial)), base = path.join(root, 'data/ep65-flow')
  fs.mkdirSync(base, { recursive: true })
  const options = { root, base, recoveryIdentity: () => ({ request: 'same-request' }) }
  await withEp65WriterLock(options, () => 'seed')
  const lock = path.join(base, '.writer'), names = fs.readdirSync(lock)
  const ownerName = names.find(n => n.endsWith('.owner.json'))
  const ownerBytes = fs.readFileSync(path.join(lock, ownerName))
  const doneBytes = fs.readFileSync(path.join(lock, ownerName.replace('.owner.', '.done.')))
  // Clone valid bytes, not thousands of real callbacks; preserve that distinction.
  for (let i = 1; i < pairs; i++) {
    const id = crypto.randomBytes(16).toString('hex')
    fs.writeFileSync(path.join(lock, `${id}.owner.json`), ownerBytes, { mode: 0o600, flag: 'wx' })
    fs.writeFileSync(path.join(lock, `${id}.done.json`), doneBytes, { mode: 0o600, flag: 'wx' })
  }
  return { options, lock, ownerName, ownerBytes, doneBytes }
}
function snapshot(f) {
  const result = { directory: fs.statSync(f.lock).ino, files: {} }
  for (const name of fs.readdirSync(f.lock)) {
    const p = path.join(f.lock, name), s = fs.lstatSync(p)
    result.files[name] = { ino: s.ino, mode: s.mode, uid: s.uid, gid: s.gid, sha: s.isSymbolicLink() ? fs.readlinkSync(p) : sha(fs.readFileSync(p)) }
  }
  return result
}
function preserved(f, before, added) {
  const after = snapshot(f)
  assert.equal(after.directory, before.directory)
  for (const [name, value] of Object.entries(before.files)) assert.deepEqual(after.files[name], value, name)
  assert.equal(Object.keys(after.files).length, Object.keys(before.files).length + added)
}
test('2048 completed pairs permit two further real callbacks, retaining every original and lock inode', async () => {
  const f = await fixture(2048), before = snapshot(f)
  let called = 0
  for (let i = 0; i < 2; i++) assert.equal(await withEp65WriterLock(f.options, () => ++called), i + 1)
  assert.equal(called, 2)
  preserved(f, before, 4)
})
test('already-over-limit legacy directory and 4096 pairs remain usable without migration', async () => {
  for (const pairs of [2049, 4096]) {
    const f = await fixture(pairs), before = snapshot(f)
    assert.equal(await withEp65WriterLock(f.options, () => 'resumed'), 'resumed')
    preserved(f, before, 2)
  }
})
test('pending exact request above former cap completes its original pair without new owner', async () => {
  const f = await fixture(2049), name = `${crypto.randomBytes(16).toString('hex')}.owner.json`
  fs.writeFileSync(path.join(f.lock, name), f.ownerBytes, { mode: 0o600, flag: 'wx' })
  const before = snapshot(f)
  assert.equal(await withEp65WriterLock(f.options, () => 'recovered'), 'recovered')
  preserved(f, before, 1)
  assert.equal(sha(fs.readFileSync(path.join(f.lock, name.replace('.owner.', '.done.')))), sha(f.doneBytes))
})
for (const kind of ['unknown-name', 'orphan-done', 'bad-completion', 'symlink-owner', 'symlink-done', 'hardlink-owner', 'hardlink-done', 'two-pending', 'request-drift']) {
  test(`reject ${kind} before callback and retain all input bytes`, async () => {
    const f = await fixture(), owner = path.join(f.lock, f.ownerName), done = owner.replace('.owner.', '.done.')
    const id = crypto.randomBytes(16).toString('hex')
    if (kind === 'unknown-name') fs.writeFileSync(path.join(f.lock, 'unattributed.tmp'), 'do not adopt', { mode: 0o600 })
    if (kind === 'orphan-done') fs.writeFileSync(path.join(f.lock, `${id}.done.json`), f.doneBytes, { mode: 0o600 })
    if (kind === 'bad-completion') fs.writeFileSync(done, '{"ownerSha":"wrong"}\n')
    if (kind.startsWith('symlink-')) {
      const target = kind.endsWith('owner') ? owner : done, outside = path.join(f.options.root, 'synthetic-receipt')
      fs.renameSync(target, outside); fs.symlinkSync(outside, target)
    }
    if (kind.startsWith('hardlink-')) fs.linkSync(kind.endsWith('owner') ? owner : done, path.join(f.options.root, 'synthetic-alias'))
    if (kind === 'two-pending' || kind === 'request-drift') {
      for (let i = 0; i < (kind === 'two-pending' ? 2 : 1); i++) fs.writeFileSync(path.join(f.lock, `${crypto.randomBytes(16).toString('hex')}.owner.json`), f.ownerBytes, { mode: 0o600 })
    }
    if (kind === 'request-drift') f.options.recoveryIdentity = () => ({ request: 'different' })
    const before = snapshot(f); let called = false
    await assert.rejects(withEp65WriterLock(f.options, () => { called = true }), e => e.status === 409)
    assert.equal(called, false); preserved(f, before, 0)
  })
}
test('over-limit live callback excludes second writer, and exception releases the kernel descriptor', async () => {
  const f = await fixture(2049), before = snapshot(f)
  let unlock, entered, secondCalled = false
  const ready = new Promise(resolve => { entered = resolve })
  const blocked = new Promise(resolve => { unlock = resolve })
  const first = withEp65WriterLock(f.options, async () => { entered(); await blocked; throw Error('SYNTHETIC_CALLBACK_FAILURE') })
  // Attach rejection immediately; this is a controlled callback failure.
  const failure = assert.rejects(first, /SYNTHETIC_CALLBACK_FAILURE/)
  await ready
  try {
    await assert.rejects(withEp65WriterLock(f.options, () => { secondCalled = true }), /FLOW_BUSY_NO_LOCK_STEAL/)
  } finally { unlock() }
  await failure; assert.equal(secondCalled, false)
  assert.equal(await withEp65WriterLock(f.options, () => 'after-failure'), 'after-failure')
  preserved(f, before, 4)
})
