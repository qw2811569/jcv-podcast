import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import { readResumeAuthority, consumeResumeAuthority } from './author-resume-authority.mjs'

test('授權採 exact bytes SHA，嚴格欄位與有限有效期；ID 收據以 wx 不可覆寫', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'resume-authority-'))
  t.after(() => fs.rmSync(root, { force: true, recursive: true }))
  const file = path.join(root, 'authority.json')
  const value = {
    schema_version: 'podcast-author-resume/v1', authorization_id: crypto.randomUUID(), episode: 'ep70',
    owner_authorization: '本人本次授權 ep70 補寫一次。', scope: 'writing-once',
    authorized_at: '2026-10-16T19:00:00+08:00', expires_at: '2026-10-16T20:00:00+08:00',
    expected_state_sha256: crypto.createHash('sha256').update('state bytes').digest('hex'),
    expected_transaction_sha256: crypto.createHash('sha256').update('marker bytes').digest('hex'),
  }
  const load = (patch = {}) => {
    fs.writeFileSync(file, JSON.stringify({ ...value, ...patch }))
    const sha256 = crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')
    return readResumeAuthority({ root, file, sha256, episode: 'ep70', now: new Date('2026-10-16T19:30:00+08:00') })
  }
  for (const patch of [
    { scope: 'research-and-writing' }, { authorization_id: '../escape' },
    { authorized_at: '2026-10-16' }, { authorized_at: '2026-10-16T19:59:00+08:00' },
    { expires_at: '2026-10-16T22:00:00+08:00' }, { skip_gate: true },
    { expected_state_sha256: null }, { expected_transaction_sha256: 'x' },
  ]) assert.throws(() => load(patch), /AUTHOR_RESUME_/u)
  const authority = load()
  assert.throws(() => consumeResumeAuthority({ root, authority, originalState: 'different bytes', originalTransaction: 'marker bytes' }), /STATE_SHA/u)
  const relative = consumeResumeAuthority({ root, authority, originalState: 'state bytes', originalTransaction: 'marker bytes' })
  const receipt = fs.readFileSync(path.join(root, relative), 'utf8')
  assert.equal(JSON.parse(receipt).authority.owner_authorization, value.owner_authorization)
  assert.throws(() => consumeResumeAuthority({ root, authority, originalState: 'different', originalTransaction: 'different' }), /AUTHOR_RESUME_REPLAY/u)
  assert.equal(fs.readFileSync(path.join(root, relative), 'utf8'), receipt)
})

test('R1：授權不接受 Date.parse 會自動正規化的不存在日期', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'resume-time-'))
  t.after(() => fs.rmSync(root, { force: true, recursive: true }))
  const file = path.join(root, 'authority.json')
  const value = {
    schema_version: 'podcast-author-resume/v1', authorization_id: crypto.randomUUID(), episode: 'ep70',
    owner_authorization: '本人本次授權 ep70 補寫一次。', scope: 'writing-once',
    authorized_at: '2026-02-30T19:00:00Z', expires_at: '2026-02-30T20:00:00Z',
    expected_state_sha256: 'a'.repeat(64), expected_transaction_sha256: 'b'.repeat(64),
  }
  fs.writeFileSync(file, JSON.stringify(value))
  const sha256 = crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')
  assert.throws(() => readResumeAuthority({ root, file, sha256, episode: 'ep70', now: new Date('2026-03-02T19:30:00Z') }), /INVALID_TIME/u)
})
