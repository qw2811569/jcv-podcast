// Supplemental unit-fixture transport. End-to-end tests use a parent HTTP server.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import http from 'node:http'
import { EventEmitter } from 'node:events'
import { gateCommand } from '../lib/finmind-research-gate.mjs'
const root = path.resolve(import.meta.dirname, '../../..')
export async function setupResearchGate(t) {
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'gate-unit-')), dir = path.join(parent, 'state')
  const previous = process.env.JCV_FINMIND_RESEARCH_STATE
  process.env.JCV_FINMIND_RESEARCH_STATE = dir
  t.after(() => { if (previous === undefined) delete process.env.JCV_FINMIND_RESEARCH_STATE; else process.env.JCV_FINMIND_RESEARCH_STATE = previous })
  t.after(() => fs.rmSync(parent, { recursive: true, force: true }))
  const entries = ['podcast/tools/lib/finmind-research-guard.mjs', 'podcast/tools/prepare-ep62-reselection.mjs', 'podcast/產業地圖/research/sector-relay-top3/stock-snapshots.mjs', 'podcast/產業地圖/research/sector-relay-top3/fundamental-snapshots.mjs'].map(entry => ({ entry: 'P3:' + entry, sourcePath: path.join(root,entry), sourceSha256: crypto.createHash('sha256').update(fs.readFileSync(path.join(root, entry))).digest('hex') }))
  await gateCommand('init', { pool: 'synthetic-unit', entries, testReceiver: 'http://127.0.0.1:1' }, { stateDir: dir })
  await gateCommand('activate', { operator: 'test', reason: 'synthetic unit fixture', approval: 'consensus.md:R13:B_trial', expiry: new Date(Date.now() + 86400000).toISOString() }, { stateDir: dir })
}
export function fakeGateHttp(t, fetchImpl) {
  t.mock.method(http, 'request', (url, options, callback) => {
    const req = new EventEmitter()
    req.destroy = () => {}
    req.end = () => {
      queueMicrotask(async () => {
        try {
          const response = await fetchImpl(String(url), { ...options, headers: { ...options.headers, Authorization: options.headers.authorization } })
          const res = new EventEmitter(); res.statusCode = response.status
          res.headers = Object.fromEntries(response.headers)
          callback(res)
          res.emit('data', Buffer.from(await response.arrayBuffer())); res.emit('end')
        } catch { req.emit('error', new Error('synthetic transport error')) }
      })
    }
    return req
  })
  return fetchImpl
}
