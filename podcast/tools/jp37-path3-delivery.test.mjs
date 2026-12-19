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

// 一份最小的交付輸入；contents 是三份稿件的 bytes。
function deliveryFixture(t, { revision = 2, contents }) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'jp37-p3-deliv-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const [podcastDir, input, candidateRoot] = ['podcast', 'received', 'candidates'].map((name) => path.join(root, name))
  for (const dir of [podcastDir, input, candidateRoot]) fs.mkdirSync(dir)
  const files = ['broadcast-script.md', 'title-and-description.md', 'candidate-review.md'].map((name, index) => {
    const file = path.join(input, name)
    fs.writeFileSync(file, contents[index])
    return { name, path: file, sha256: sha(contents[index]), bytes: contents[index].length, driveId: `id-${index}` }
  })
  const receipt = { schema: 'drive-candidate-receive/v1', episode: 'ep67', revision, complete: true, files, warnings: [] }
  const receiptPath = path.join(input, 'receipt.json')
  fs.writeFileSync(receiptPath, JSON.stringify(receipt))
  const selection = {
    episode: 'ep67', selection_reason: 'LATEST_COMPLETE', selected_revision: revision,
    latest_seen_revision: revision, latest_complete_revision: revision,
    revisions: [{ revision, receipt: receiptPath, complete: true }],
  }
  const target = path.join(candidateRoot, 'ep67', `r${revision}`)
  const deliver = (notify) => deliverDriveCandidate({
    receipt, receiptPath, selection, episode: 'ep67', revision, podcastDir, candidateRoot, notify,
    readIdentity: async () => ({ episode: 'ep67', entry: { air_date: '2026-10-28', status: 'in_production' } }),
  })
  return { target, deliver }
}
const BAD = Buffer.from([0x23, 0x20, 0xff, 0xfe, 0x0a])
const OK = Buffer.from('# OK\n')

test('C-P3-05：兩份稿都壞時兩份都列，ERROR 與告警都寫 2 項', async (t) => {
  const alerts = []
  const result = await deliveryFixture(t, { contents: [BAD, BAD, OK] }).deliver(async (payload) => { alerts.push(payload) })
  assert.equal(result.status, 'DELIVERED')
  assert.match(result.diagnostics.checks[0].reason, /broadcast-script\.md、title-and-description\.md/)
  assert.match(alerts[0].body, /跳過 2 項、共 2 項.*broadcast-script\.md\(INVALID_UTF8\)、title-and-description\.md\(INVALID_UTF8\)/u)
})

test('M8：不同修訂輪的同名壞稿內容不同，不會被當成同一則去重', async (t) => {
  const bodies = []
  for (const revision of [2, 3]) {
    await deliveryFixture(t, { revision, contents: [BAD, OK, OK] }).deliver(async (payload) => { bodies.push(`${payload.title}\n${payload.body}`) })
  }
  assert.match(bodies[0], /ep67 r2/)
  assert.match(bodies[1], /ep67 r3/)
  assert.notEqual(bodies[0], bodies[1])
})

test('M8：已交付但摘要沒記成，下一輪會再試一次；delivery-state.json 不變', async (t) => {
  const fixture = deliveryFixture(t, { contents: [BAD, OK, OK] })
  const state = () => fs.readFileSync(path.join(fixture.target, 'delivery-state.json'), 'utf8')
  const record = path.join(fixture.target, 'skip-alert-unsent.json')
  assert.equal((await fixture.deliver(async () => { throw new Error('SPOOL_DOWN') })).status, 'DELIVERED')
  const before = state()
  assert.deepEqual(JSON.parse(fs.readFileSync(record, 'utf8')), ['broadcast-script.md'])
  const alerts = []
  const notify = async (payload) => { alerts.push(payload) }
  for (let round = 0; round < 2; round += 1) assert.equal((await fixture.deliver(notify)).status, 'DELIVERED')
  assert.equal(alerts.length, 1) // 記成之後就不再重報
  assert.equal(fs.existsSync(record), false)
  assert.equal(state(), before)
})
