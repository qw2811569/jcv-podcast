import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { deliverSelectedResponse, completeSelectionNotion } from './ep65-selection-delivery.mjs'

const subject = 'a'.repeat(64)
const selected = () => ({ ok: true, status: 200, selection: { contentSha: subject }, adoption: { status: 'ADOPTED' } })

test('只有可信本人確認且採用完成才接既有正式頁同步', async () => {
  let calls = 0
  const complete = async ({ expectedSubjectSha }) => { calls++; assert.equal(expectedSubjectSha, subject); return { status: 'DELIVERED', url: 'https://www.notion.so/selected' } }
  for (const patch of [{ trustedBridge: false }, { operation: 'propose_selection' }, { result: { ...selected(), adoption: { status: 'NOT_ADOPTED' } } }, { result: { ...selected(), ok: false } }]) {
    const input = { root: '/unused', operation: 'confirm_selection', trustedBridge: true, result: selected(), complete, ...patch }
    assert.deepEqual(await deliverSelectedResponse(input), input.result)
  }
  assert.equal(calls, 0)
  const result = await deliverSelectedResponse({ root: '/unused', operation: 'confirm_selection', trustedBridge: true, result: selected(), complete })
  assert.equal(calls, 1); assert.equal(result.notion.status, 'DELIVERED')
})

test('同步失敗保留已採用事實，明示正式頁未完成', async () => {
  const result = await deliverSelectedResponse({ root: '/unused', operation: 'confirm_selection', trustedBridge: true, result: selected(), complete: async () => { throw Error('NOTION_EXISTING_PAGE_REVIEW_REQUIRED') } })
  assert.equal(result.adoption.status, 'ADOPTED'); assert.equal(result.notion.status, 'FAILED')
  assert.equal(result.notion.reason, 'NOTION_EXISTING_PAGE_REVIEW_REQUIRED')
})

test('未配writer不開Notion；已配時釘選定subject交原writer', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ep65-selected-writer-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  fs.mkdirSync(path.join(root, 'data/ep65-flow'), { recursive: true })
  const file = path.join(root, 'data/ep65-flow/config.json')
  fs.writeFileSync(file, JSON.stringify({ writer: null }))
  let calls = 0
  const sync = async options => {
    calls++; assert.equal(options.target, 'selected'); assert.equal(options.expectedSubjectSha, subject)
    assert.equal(options.maintenanceReference, 'owner-ep65')
    return { applied: true, receipts: [{ subjectSha: subject, url: 'https://www.notion.so/selected', readbackSha: 'b'.repeat(64), readbackAt: '2026-10-21T10:00:00Z' }] }
  }
  assert.equal((await completeSelectionNotion({ root, expectedSubjectSha: subject, sync })).status, 'NOT_SYNCED')
  assert.equal(calls, 0)
  fs.writeFileSync(file, JSON.stringify({ writer: { enabled: true, hostname: os.hostname(), maintenanceReference: 'owner-ep65' } }))
  assert.equal((await completeSelectionNotion({ root, expectedSubjectSha: subject, sync })).status, 'DELIVERED')
  assert.equal(calls, 1)
})

test('原writer回覆必須是當版完整讀回，不能拿其他subject或外部網址冒完成', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ep65-selected-writer-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  fs.mkdirSync(path.join(root, 'data/ep65-flow'), { recursive: true })
  fs.writeFileSync(path.join(root, 'data/ep65-flow/config.json'), JSON.stringify({ writer: { enabled: true, hostname: os.hostname(), maintenanceReference: 'owner-ep65' } }))
  for (const patch of [{ subjectSha: 'c'.repeat(64) }, { url: 'https://unrelated.example/' }, { readbackSha: null }]) {
    await assert.rejects(completeSelectionNotion({ root, expectedSubjectSha: subject, sync: async () => ({ applied: true, receipts: [{ subjectSha: subject, url: 'https://www.notion.so/selected', readbackSha: 'b'.repeat(64), ...patch }] }) }), /NOTION_DELIVERY_READBACK_INVALID/)
  }
})
