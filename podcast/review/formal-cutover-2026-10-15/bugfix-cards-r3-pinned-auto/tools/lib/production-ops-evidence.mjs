import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

const LIMIT = 1024 * 1024
const sha = value => crypto.createHash('sha256').update(value).digest('hex')
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const isSha = value => typeof value === 'string' && /^[a-f0-9]{64}$/u.test(value)
const statuses = new Set([
  'SELF_REVIEWED_DRAFT', 'REPAIR_REQUIRED', 'REVIEW_REQUIRED', 'READY', 'RECORDED_PROTECTED',
  'PRESENT_UNVERIFIED', 'CARDS_VERIFIED', 'ALREADY_VERIFIED', 'DELIVERED',
  'WRITING_REVIEW_REQUIRED', 'OWNER_INPUT_REQUIRED', 'CODE_ACTION_REQUIRED', 'INPUT_BLOCKED',
  'WAITING_WRITING_INPUT', 'WAITING_RAW_DATA', 'FALLBACK_DRAFT_WRITTEN', 'FALLBACK_CHECK_FAILED',
  'PENDING', 'CREATING', 'APPENDING', 'BLOCKED', 'FAILED', 'PASS', 'UNKNOWN',
])
const failure = reason => ({ ok: false, reason })

export function validateOpsRoot(root) {
  if (typeof root !== 'string' || !path.isAbsolute(root) || /[\\\u0000-\u001f\u007f]/u.test(root)) return false
  const parts = root.split('/').slice(1)
  if (parts.at(-1) === '') parts.pop()
  if (parts.some(part => !part || part === '.' || part === '..')) return false
  try {
    let current = path.parse(root).root
    const first = fs.lstatSync(current)
    if (first.isSymbolicLink() || !first.isDirectory()) return false
    for (const part of parts) {
      current = path.join(current, part)
      const stat = fs.lstatSync(current)
      if (stat.isSymbolicLink() || !stat.isDirectory()) return false
    }
    return true
  } catch { return false }
}

export function readOpsFile(root, relative) {
  if (!validateOpsRoot(root) || typeof relative !== 'string' || !relative
    || path.isAbsolute(relative) || /[\\\u0000-\u001f\u007f]/u.test(relative)
    || relative.split('/').some(part => !part || part === '.' || part === '..')) return failure('UNSAFE_PATH')
  let descriptor
  try {
    let current = root
    const parts = relative.split('/')
    for (const [index, part] of parts.entries()) {
      current = path.join(current, part)
      const stat = fs.lstatSync(current)
      if (stat.isSymbolicLink() || (index < parts.length - 1 ? !stat.isDirectory() : !stat.isFile())) {
        return failure('UNSAFE_PATH')
      }
      if (index === parts.length - 1 && stat.size > LIMIT) return failure('LIMIT')
    }
    descriptor = fs.openSync(current, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK)
    const stat = fs.fstatSync(descriptor)
    if (!stat.isFile()) return failure('UNSAFE_PATH')
    if (stat.size > LIMIT) return failure('LIMIT')
    // Bounded reads also reject a file that grows after the size check.
    const storage = Buffer.alloc(LIMIT + 1)
    let bytes = 0
    while (bytes < storage.length) {
      const count = fs.readSync(descriptor, storage, bytes, storage.length - bytes, null)
      if (!count) break
      bytes += count
    }
    if (bytes > LIMIT) return failure('LIMIT')
    const raw = Buffer.from(storage.subarray(0, bytes))
    return { ok: true, raw, source: { path: relative, sha256: sha(raw), bytes } }
  } catch (error) {
    if (error?.code === 'ENOENT') return failure('MISSING')
    if (['ELOOP', 'ENOTDIR'].includes(error?.code)) return failure('UNSAFE_PATH')
    return failure('READ_ERROR')
  } finally {
    if (descriptor !== undefined) {
      try { fs.closeSync(descriptor) } catch { /* No raw filesystem diagnostics escape. */ }
    }
  }
}

export function readOpsJson(root, relative) {
  const result = readOpsFile(root, relative)
  if (!result.ok) return result
  try {
    const value = JSON.parse(result.raw.toString('utf8'))
    if (!object(value)) return failure('INVALID_JSON')
    return { ...result, value }
  } catch { return failure('INVALID_JSON') }
}

// Strict calendar validation before Date.parse: it otherwise normalizes February 30.
export function opsTime(value) {
  if (typeof value !== 'string') return null
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,9}))?(Z|[+-]\d{2}:\d{2})$/u.exec(value)
  if (!match) return null
  const [, y, m, d, h, minute, second, , zone] = match
  const year = Number(y)
  const month = Number(m)
  const days = [31, year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
  if (month < 1 || month > 12 || Number(d) < 1 || Number(d) > days[month - 1]
    || Number(h) > 23 || Number(minute) > 59 || Number(second) > 59
    || (zone !== 'Z' && (Number(zone.slice(1, 3)) > 23 || Number(zone.slice(4)) > 59))) return null
  const time = Date.parse(value)
  return Number.isFinite(time) ? time : null
}

export function receiptView(root, relative, episode, schema, now, maxAgeMs) {
  const result = readOpsJson(root, relative)
  const base = { state: 'UNKNOWN', freshness: 'UNKNOWN' }
  if (!result.ok) return { ...base, reason: result.reason }
  base.source = result.source
  const value = result.value
  const legacy = !Object.hasOwn(value, 'schema_version') && !Object.hasOwn(value, 'schema')
  if ((schema === null ? !legacy : value.schema_version !== schema) || value.episode !== episode) {
    return { ...base, reason: 'SCHEMA_OR_EPISODE_MISMATCH' }
  }
  base.declared_status = typeof value.status === 'string' && statuses.has(value.status) ? value.status : 'UNKNOWN'
  base.declared_subject_sha256 = isSha(value.subject_sha256) ? value.subject_sha256 : null
  base.declared_input_sha256 = isSha(value.input_sha256) ? value.input_sha256 : null
  base.digest_binding = 'DECLARED_ONLY_NOT_RECOMPUTED'
  if (typeof value.status !== 'string'
    || ['subject_sha256', 'input_sha256'].some(key => Object.hasOwn(value, key) && !isSha(value[key]))) {
    return { ...base, reason: 'INVALID_RECEIPT_SHAPE' }
  }
  if (!statuses.has(value.status)) return { ...base, reason: 'UNRECOGNIZED_DECLARED_STATUS' }
  const produced = value.checked_at ?? value.finished_at ?? value.completed_at
  if (produced === null || produced === undefined) return { ...base, produced_at: null, reason: 'PRODUCER_TIME_UNAVAILABLE' }
  const time = opsTime(produced)
  if (time === null) return { ...base, produced_at: null, reason: 'INVALID_PROVIDER_TIME' }
  base.produced_at = produced
  if (!(now instanceof Date) || !Number.isFinite(now.getTime()) || !Number.isSafeInteger(maxAgeMs) || maxAgeMs <= 0) {
    return { ...base, reason: 'INVALID_OBSERVATION_ARGUMENTS' }
  }
  if (time > now.getTime()) return { ...base, reason: 'FUTURE_PROVIDER_TIME' }
  if (now.getTime() - time > maxAgeMs) return { ...base, state: 'STALE', freshness: 'STALE', reason: 'EXPIRED' }
  return { ...base, freshness: 'FRESH', reason: 'PRODUCER_VERSION_NOT_VERIFIED' }
}
