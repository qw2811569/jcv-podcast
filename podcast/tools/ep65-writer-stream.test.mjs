// SYNTHETIC local fixtures only. One process, no product writes or import overlay.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import { withEp65WriterLock } from './ep65-writer-lock.mjs'
const native = Object.fromEntries(['opendirSync', 'readdirSync', 'lstatSync', 'readlinkSync'].map(k => [k, fs[k]]))
const evidence = fs.mkdtempSync(path.join(os.tmpdir(), 'r33-stream-SYNTHETIC-'))
const sha = b => crypto.createHash('sha256').update(b).digest('hex')
let serial = 0
console.log('SYNTHETIC_EVIDENCE', evidence)
async function fixture() {
  const root = path.join(evidence, String(++serial)), base = path.join(root, 'data/ep65-flow')
  fs.mkdirSync(base, { recursive: true })
  const options = { root, base, recoveryIdentity: () => ({ syntheticRequest: 'exact' }) }
  await withEp65WriterLock(options, () => 'seed')
  return { options, lock: path.join(base, '.writer') }
}
function snapshot(f) {
  return Object.fromEntries(native.readdirSync(f.lock).sort().map(n => {
    const p = path.join(f.lock, n), s = native.lstatSync(p)
    return [n, { ino: s.ino, mode: s.mode, uid: s.uid, gid: s.gid, sha256: sha(fs.readFileSync(p)) }]
  }))
}
function fixtureDescriptors(f) {
  return native.readdirSync('/proc/self/fd').flatMap(n => {
    try { return native.readlinkSync(`/proc/self/fd/${n}`).startsWith(f.options.root) ? [n] : [] }
    catch (e) { if (e.code === 'ENOENT') return []; throw e }
  })
}
for (const kind of ['opendir-EACCES', 'iteration-EIO', 'close-postrelease-EIO', 'done-EACCES', 'done-EIO']) {
  test(`${kind}: reject without callback/receipts, release descriptors and retry same lock`, async () => {
    const f = await fixture(), before = snapshot(f), inode = fs.statSync(f.lock).ino
    const injected = Object.assign(Error(`SYNTHETIC_${kind}`), { code: kind.endsWith('EACCES') ? 'EACCES' : 'EIO' })
    let callbacks = 0, identities = 0, opens = 0, reads = 0, closes = 0, hits = 0
    f.options.recoveryIdentity = () => { identities++; return { syntheticRequest: 'exact' } }
    assert.deepEqual(fixtureDescriptors(f), [])
    try {
      fs.opendirSync = (p, opts) => {
        assert.equal(p, f.lock); assert.deepEqual(opts, { bufferSize: 32 }); opens++
        if (kind === 'opendir-EACCES') { hits++; throw injected }
        const dir = native.opendirSync(p, opts)
        return {
          readSync() {
            if (kind === 'iteration-EIO' && ++reads === 2) { hits++; throw injected }
            return dir.readSync()
          },
          closeSync() {
            closes++; dir.closeSync()
            // Model close reporting an error after releasing its native handle.
            // This does not claim recovery from an OS handle that cannot be closed.
            if (kind === 'close-postrelease-EIO') { hits++; throw injected }
          }
        }
      }
      fs.lstatSync = (p, ...args) => {
        if (kind.startsWith('done-') && typeof p === 'string' && p.startsWith(f.lock + path.sep) && p.endsWith('.done.json')) {
          hits++; throw injected
        }
        return native.lstatSync(p, ...args)
      }
      await assert.rejects(withEp65WriterLock(f.options, () => { callbacks++ }), e => e === injected)
    } finally {
      fs.opendirSync = native.opendirSync; fs.lstatSync = native.lstatSync
    }
    assert.equal(hits, 1); assert.equal(opens, 1)
    assert.equal(closes, kind === 'opendir-EACCES' ? 0 : 1)
    assert.equal(callbacks, 0); assert.equal(identities, 0)
    assert.deepEqual(snapshot(f), before); assert.deepEqual(fixtureDescriptors(f), [])
    assert.equal(await withEp65WriterLock(f.options, () => ++callbacks), 1)
    assert.equal(identities, 1); assert.equal(fs.statSync(f.lock).ino, inode)
    const after = snapshot(f)
    assert.equal(Object.keys(after).length, Object.keys(before).length + 2)
    for (const [name, receipt] of Object.entries(before)) assert.deepEqual(after[name], receipt)
    assert.deepEqual(fixtureDescriptors(f), [])
    console.log('CHECK', JSON.stringify({ kind, callbacksBeforeRetry: 0, identitiesBeforeRetry: 0, newReceiptsBeforeRetry: 0, opens, closes, descriptorsReleased: true, sameLockRetry: true }))
  })
}
test('singleton: real candidate uses only buffer32 stream, consumes every entry and closes before callback', async () => {
  const f = await fixture(), before = snapshot(f), seen = []
  let opens = 0, closes = 0, reads = 0, forbidden = 0, callbacks = 0
  try {
    fs.readdirSync = () => { forbidden++; throw Error('SYNTHETIC_READDIR_FORBIDDEN') }
    fs.opendirSync = (p, opts) => {
      assert.equal(p, f.lock); assert.deepEqual(opts, { bufferSize: 32 }); opens++
      const dir = native.opendirSync(p, opts)
      return {
        readSync() { reads++; const entry = dir.readSync(); if (entry) seen.push(entry.name); return entry },
        closeSync() { closes++; return dir.closeSync() }
      }
    }
    assert.equal(await withEp65WriterLock(f.options, () => {
      callbacks++; assert.equal(closes, 1); assert.deepEqual(seen.slice().sort(), Object.keys(before).sort())
      return 'stream-only'
    }), 'stream-only')
  } finally {
    fs.readdirSync = native.readdirSync; fs.opendirSync = native.opendirSync
  }
  assert.equal(opens, 1); assert.equal(closes, 1); assert.equal(reads, 4)
  assert.equal(forbidden, 0); assert.equal(callbacks, 1); assert.deepEqual(fixtureDescriptors(f), [])
  const after = snapshot(f)
  assert.equal(Object.keys(after).length, Object.keys(before).length + 2)
  for (const [name, receipt] of Object.entries(before)) assert.deepEqual(after[name], receipt)
  console.log('CHECK', JSON.stringify({ kind: 'singleton-stream-only', bufferSize: 32, opens, reads, closes, forbiddenReaddirCalls: forbidden, auditedOriginalEntries: seen.length, descriptorsReleased: true }))
})
