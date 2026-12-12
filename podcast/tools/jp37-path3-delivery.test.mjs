import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

import { deliverDriveCandidate } from './lib/drive-candidate-delivery.mjs'

const sha = (buf) => crypto.createHash('sha256').update(buf).digest('hex')

test('C-P3-05: 稿件含無效 UTF-8 位元組時保留原件交付、標 ERROR 並發非阻斷告警', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'jp37-p3-deliv-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const podcastDir = path.join(root, 'podcast')
  const input = path.join(root, 'received')
  const candidateRoot = path.join(root, 'candidates')
  fs.mkdirSync(podcastDir)
  fs.mkdirSync(input)
  fs.mkdirSync(candidateRoot)

  // Invalid UTF-8 bytes (Big5/broken continuation bytes 0xFF 0xFE 0xA4 0x40)
  const invalidScriptBytes = Buffer.from([0x23, 0x20, 0xff, 0xfe, 0xa4, 0x40, 0x0a])
  const titleBytes = Buffer.from('# Title\nValid utf-8\n', 'utf8')
  const reviewBytes = Buffer.from('# Review\nOk\n', 'utf8')

  const files = [
    { name: 'broadcast-script.md', buf: invalidScriptBytes, driveId: 'id-script-1' },
    { name: 'title-and-description.md', buf: titleBytes, driveId: 'id-title-1' },
    { name: 'candidate-review.md', buf: reviewBytes, driveId: 'id-review-1' },
  ].map(({ name, buf, driveId }) => {
    const file = path.join(input, name)
    fs.writeFileSync(file, buf)
    return { name, path: file, sha256: sha(buf), bytes: buf.length, driveId }
  })

  const receipt = {
    schema: 'drive-candidate-receive/v1',
    episode: 'ep67',
    revision: 2,
    complete: true,
    files,
    warnings: [],
  }
  const receiptPath = path.join(input, 'receipt.json')
  fs.writeFileSync(receiptPath, JSON.stringify(receipt))
  const selection = {
    episode: 'ep67',
    selection_reason: 'LATEST_COMPLETE',
    selected_revision: 2,
    latest_seen_revision: 2,
    latest_complete_revision: 2,
    revisions: [{ revision: 2, receipt: receiptPath, complete: true }],
  }
  const identity = { episode: 'ep67', entry: { air_date: '2026-10-28', status: 'in_production' } }

  const alerts = []
  const result = await deliverDriveCandidate({
    receipt,
    receiptPath,
    selection,
    episode: 'ep67',
    revision: 2,
    podcastDir,
    candidateRoot,
    readIdentity: async () => structuredClone(identity),
    notify: async (payload) => {
      alerts.push(payload)
      throw new Error('TELEGRAM_UNAVAILABLE')
    },
  })

  assert.equal(result.status, 'DELIVERED')
  assert.equal(result.diagnostics.checks[0].status, 'ERROR')
  assert.ok(result.warnings.includes('CANDIDATE_DIAGNOSTICS_ERROR'))
  assert.equal(alerts.length, 1)
  assert.match(alerts[0].body, /跳過 1 項、共 2 項/u)
  assert.match(alerts[0].body, /broadcast-script\.md\(INVALID_UTF8\)/u)
  assert.deepEqual(fs.readFileSync(path.join(candidateRoot, 'ep67', 'r2', 'broadcast-script.md')), invalidScriptBytes)
})
