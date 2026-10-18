// Linux local-process lock: Python acquires flock on Node's shared open file
// description, then exits. Node retains that descriptor for the entire callback.
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { spawnSync } from 'node:child_process'
const fail = code => { throw Object.assign(Error(code), { status: 409 }) }
const sha = b => crypto.createHash('sha256').update(b).digest('hex')
const sort = v => Array.isArray(v) ? v.map(sort) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, sort(v[k])])) : v
const canonical = v => `${JSON.stringify(sort(v))}\n`
const pin = s => ({ dev: s.dev, ino: s.ino, uid: s.uid, gid: s.gid, mode: s.mode })
function directory(p) {
  let current = path.parse(p).root
  for (const part of p.slice(current.length).split(path.sep)) {
    current = path.join(current, part)
    const s = fs.lstatSync(current)
    if (!s.isDirectory() || s.isSymbolicLink()) fail('FLOW_WRITER_DIRECTORY_UNSAFE')
  }
  const s = fs.lstatSync(p)
  if (s.uid !== process.getuid()) fail('FLOW_WRITER_OWNER_CHANGED')
  return s
}
function read(p) {
  const s = fs.lstatSync(p)
  if (!s.isFile() || s.isSymbolicLink() || s.nlink !== 1 || s.uid !== process.getuid() || s.gid !== process.getgid() || (s.mode & 0o777) !== 0o600 || s.size > 1024 * 1024) fail('FLOW_WRITER_RECEIPT_UNSAFE')
  const fd = fs.openSync(p, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW)
  try {
    if (JSON.stringify(pin(fs.fstatSync(fd))) !== JSON.stringify(pin(s))) fail('FLOW_WRITER_RECEIPT_CHANGED')
    return fs.readFileSync(fd)
  } finally { fs.closeSync(fd) }
}
function append(p, value, dirfd) {
  const fd = fs.openSync(p, fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_EXCL | fs.constants.O_NOFOLLOW, 0o600)
  try { fs.writeFileSync(fd, canonical(value)); fs.fsyncSync(fd) } finally { fs.closeSync(fd) }
  fs.fsyncSync(dirfd)
}
export async function withEp65WriterLock({ root, base, recoveryIdentity = null }, fn) {
  const rootStat = directory(root), baseStat = directory(base), lock = path.join(base, '.writer')
  let created = false
  try { fs.mkdirSync(lock, { mode: 0o700 }); created = true } catch (e) { if (e.code !== 'EEXIST') throw e }
  const lockStat = directory(lock)
  if (!created && !fs.existsSync(path.join(lock, 'protocol.json'))) fail('FLOW_BUSY_NO_LOCK_STEAL')
  if ((lockStat.mode & 0o777) !== 0o700 || lockStat.gid !== process.getgid()) fail('FLOW_WRITER_OWNER_CHANGED')
  const fd = fs.openSync(lock, fs.constants.O_RDONLY | fs.constants.O_DIRECTORY | fs.constants.O_NOFOLLOW)
  const verify = () => {
    for (const [p, expected] of [[root, rootStat], [base, baseStat], [lock, lockStat]]) {
      if (JSON.stringify(pin(directory(p))) !== JSON.stringify(pin(expected))) fail('FLOW_WRITER_DIRECTORY_CHANGED')
    }
    if (JSON.stringify(pin(fs.fstatSync(fd))) !== JSON.stringify(pin(lockStat))) fail('FLOW_WRITER_DIRECTORY_CHANGED')
  }
  try {
    // fd 3 is a dup of the same open file description: helper exit cannot
    // release Node's lock; Node hard kill closes the last live descriptor.
    const r = spawnSync('python3', ['-I', '-c', 'import fcntl\nfcntl.flock(3, fcntl.LOCK_EX | fcntl.LOCK_NB)'], { stdio: ['ignore', 'ignore', 'pipe', fd], timeout: 10000 })
    if (r.error || r.signal || r.status !== 0) fail('FLOW_BUSY_NO_LOCK_STEAL')
    verify()
    const protocol = { schema: 'ep65-writer-kernel/1', root, rootIdentity: pin(rootStat), baseIdentity: pin(baseStat), lockIdentity: pin(lockStat), uid: process.getuid(), gid: process.getgid() }
    const marker = path.join(lock, 'protocol.json')
    if (created) append(marker, protocol, fd)
    else if (!fs.existsSync(marker)) fail('FLOW_BUSY_NO_LOCK_STEAL') // Legacy owner cannot be invented.
    if (!read(marker).equals(Buffer.from(canonical(protocol)))) fail('FLOW_WRITER_PROTOCOL_CHANGED')
    const pending = []
    // Stream the audit while holding the same kernel lock. Retain all receipts;
    // memory holds a bounded directory batch and at most one pending owner.
    const receipts = fs.opendirSync(lock, { bufferSize: 32 })
    try {
      for (let entry; (entry = receipts.readSync()) !== null;) {
        const name = entry.name
        if (name === 'protocol.json') continue
        if (!/^[a-f0-9]{32}\.(owner|done)\.json$/u.test(name)) fail('FLOW_WRITER_RECEIPTS_INVALID')
        if (name.endsWith('.done.json')) {
          if (!fs.existsSync(path.join(lock, name.replace('.done.', '.owner.')))) fail('FLOW_WRITER_RECEIPTS_INVALID')
          continue
        }
        const owner = read(path.join(lock, name)), done = name.replace('.owner.', '.done.')
        let completion
        try { completion = read(path.join(lock, done)) } catch (e) {
          if (e.code !== 'ENOENT') throw e
          pending.push({ name, bytes: owner })
          if (pending.length > 1) fail('FLOW_WRITER_RECEIPTS_INVALID')
          continue
        }
        if (!completion.equals(Buffer.from(canonical({ ownerSha: sha(owner) })))) fail('FLOW_WRITER_COMPLETION_CHANGED')
      }
    } finally {
      receipts.closeSync()
    }
    // Only explicitly connected register/capture/receive callers are recoverable.
    const request = recoveryIdentity ? recoveryIdentity() : null
    // Bind the complete canonical identity without storing an unbounded request in the receipt.
    const identity = { ...protocol, request: request ? { sha256: sha(canonical(request)) } : null }
    let owner
    if (pending.length) {
      owner = pending[0]
      if (!request || !owner.bytes.equals(Buffer.from(canonical(identity)))) fail('FLOW_WRITER_OWNER_OR_REQUEST_CHANGED')
    } else {
      owner = { name: `${crypto.randomBytes(16).toString('hex')}.owner.json`, bytes: Buffer.from(canonical(identity)) }
      append(path.join(lock, owner.name), identity, fd)
    }
    verify()
    try { return await fn() } finally {
      verify()
      if (!read(path.join(lock, owner.name)).equals(owner.bytes)) fail('FLOW_WRITER_OWNER_OR_REQUEST_CHANGED')
      append(path.join(lock, owner.name.replace('.owner.', '.done.')), { ownerSha: sha(owner.bytes) }, fd)
    }
  } finally { fs.closeSync(fd) }
}
