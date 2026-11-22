// This receipt records an operator's explicit owner authorization; it cannot
// authenticate the human speaker. The operator must preserve the real quote.
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'

const SHA = /^[a-f0-9]{64}$/u
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/u
const TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?(?:Z|[+-]\d{2}:\d{2})$/u
const KEYS = ['schema_version', 'authorization_id', 'episode', 'owner_authorization', 'authorized_at',
  'expires_at', 'scope', 'expected_state_sha256', 'expected_transaction_sha256'].sort()
const fail = reason => { throw new Error(`AUTHOR_RESUME_${reason}`) }
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex')

function local(root, file) {
  if (typeof file !== 'string' || !file) fail('AUTHORITY_INVALID_PATH')
  const absolute = path.resolve(root, file)
  const relative = path.relative(root, absolute)
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) fail('AUTHORITY_INVALID_PATH')
  let cursor = root
  for (const part of relative.split(path.sep)) {
    cursor = path.join(cursor, part)
    try { if (fs.lstatSync(cursor).isSymbolicLink()) fail('AUTHORITY_INVALID_SYMLINK') }
    catch (error) { if (error.code !== 'ENOENT') throw error }
  }
  return absolute
}

function receiptPath(root, id) {
  return local(root, `data/author-resume-authorities/${id}.json`)
}

function grantKey(value) {
  const quote = value.owner_authorization.normalize('NFC').trim().replace(/\s+/gu, ' ')
  return sha([value.episode, quote, new Date(value.authorized_at).toISOString()].join('\0'))
}

function grantPath(root, value) {
  return local(root, `data/author-resume-authorities/grants/${grantKey(value)}.json`)
}

function validTimestamp(value) {
  if (typeof value !== 'string' || !TIME.test(value) || !Number.isFinite(Date.parse(value))) return false
  // Date.parse normalizes 2026-02-30 to March. Validate the written local
  // calendar components independently instead of accepting that correction.
  const day = new Date(`${value.slice(0, 10)}T00:00:00Z`)
  return Number.isFinite(day.getTime()) && day.toISOString().slice(0, 10) === value.slice(0, 10) &&
    Number(value.slice(11, 13)) < 24 && Number(value.slice(14, 16)) < 60 && Number(value.slice(17, 19)) < 60
}

export function assertResumeTime(value, now) {
  const start = Date.parse(value.authorized_at), end = Date.parse(value.expires_at)
  if (!validTimestamp(value.authorized_at) || !validTimestamp(value.expires_at) || !Number.isFinite(start) ||
      !Number.isFinite(end) || end <= start || end - start > 2 * 60 * 60_000) fail('AUTHORITY_INVALID_TIME')
  if (!(now instanceof Date) || !Number.isFinite(now.getTime())) fail('AUTHORITY_INVALID_NOW')
  if (now.getTime() < start) fail('AUTHORITY_INVALID_FUTURE')
  if (now.getTime() >= end) fail('AUTHORITY_EXPIRED')
}

export function readResumeAuthority({ root, file, sha256, episode, now }) {
  if (!SHA.test(sha256 ?? '') || typeof file !== 'string') fail('AUTHORITY_INVALID_PIN')
  const target = local(root, file)
  if (!fs.lstatSync(target).isFile()) fail('AUTHORITY_INVALID_FILE')
  const bytes = fs.readFileSync(target)
  if (sha(bytes) !== sha256) fail('AUTHORITY_SHA_DRIFT')
  let value
  try { value = JSON.parse(bytes) } catch { fail('AUTHORITY_INVALID_JSON') }
  if (!value || Array.isArray(value) || JSON.stringify(Object.keys(value).sort()) !== JSON.stringify(KEYS) ||
      value.schema_version !== 'podcast-author-resume/v1' || !UUID.test(value.authorization_id) ||
      value.scope !== 'writing-once' || typeof value.owner_authorization !== 'string' ||
      !value.owner_authorization.trim() || value.owner_authorization.length > 16000 ||
      !SHA.test(value.expected_state_sha256) || !SHA.test(value.expected_transaction_sha256)) fail('AUTHORITY_INVALID')
  if (value.episode !== episode) fail('EPISODE_MISMATCH')
  assertResumeTime(value, now)
  if (fs.existsSync(receiptPath(root, value.authorization_id)) || fs.existsSync(grantPath(root, value))) fail('REPLAY')
  return { value, sha256, file: target, original_bytes_base64: bytes.toString('base64') }
}

// Never replace a consumed ID, including when prepare/model/checker later fails.
// Exact original state/transaction bytes live in this durable receipt before
// the author is permitted to change its state or invoke any child.
export function consumeResumeAuthority({ root, authority, originalState, originalTransaction }) {
  const file = receiptPath(root, authority.value.authorization_id)
  if (fs.existsSync(file)) fail('REPLAY')
  if (sha(originalState) !== authority.value.expected_state_sha256) fail('STATE_SHA_DRIFT')
  if (sha(originalTransaction) !== authority.value.expected_transaction_sha256) fail('TRANSACTION_SHA_DRIFT')
  const grant = grantPath(root, authority.value)
  const body = JSON.stringify({
    schema_version: 'podcast-author-resume-consumption/v1', status: 'CONSUMED',
    authority: authority.value, authority_sha256: authority.sha256, grant_sha256: grantKey(authority.value),
    original_authority_base64: authority.original_bytes_base64,
    consumed_at: new Date().toISOString(), original_state: originalState, original_transaction: originalTransaction,
    original_state_sha256: sha(originalState), original_transaction_sha256: sha(originalTransaction),
  }, null, 2) + '\n'
  const writeOnce = target => {
    fs.mkdirSync(path.dirname(target), { recursive: true })
    let fd
    try { fd = fs.openSync(target, 'wx', 0o600) }
    catch (error) { if (error.code === 'EEXIST') fail('REPLAY'); throw error }
    try { fs.writeFileSync(fd, body); fs.fsyncSync(fd) } finally { fs.closeSync(fd) }
    const dir = fs.openSync(path.dirname(target), 'r')
    try { fs.fsyncSync(dir) } finally { fs.closeSync(dir) }
  }
  // Consume the actual grant as well as the transport ID. A fresh UUID, new
  // expected SHAs or an extended expiry cannot replay the same owner decision.
  writeOnce(grant)
  writeOnce(file)
  return path.relative(root, file).split(path.sep).join('/')
}
