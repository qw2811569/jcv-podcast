import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { loadBridgeDependencies } from './bridge-local-config.mjs'

test('Bridge loads ws and credentials only from explicit local configuration', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bridge-local-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const podcast = path.join(root, 'project/podcast')
  fs.mkdirSync(podcast, { recursive: true })
  const workspace = path.join(root, 'external workspace')
  const ws = path.join(workspace, 'node_modules/ws')
  fs.mkdirSync(ws, { recursive: true })
  fs.writeFileSync(path.join(ws, 'index.js'), 'module.exports = class FixtureSocket {}')
  const envFile = path.join(root, 'fixture.env')
  fs.writeFileSync(envFile, 'AGENT_BRIDGE_REMOTE_URL="https://fixture.invalid"\r\nAGENT_BRIDGE_REMOTE_PREFIX=\'/fixture\'\r\nIGNORED=value\r\n')
  fs.writeFileSync(path.join(root, 'project/.podcast-local.json'), JSON.stringify({ workspaceRoot: workspace, envFile }))
  const deps = loadBridgeDependencies(podcast, { env: {} })
  assert.equal(deps.WebSocket.name, 'FixtureSocket')
  assert.deepEqual(deps.values, { AGENT_BRIDGE_REMOTE_URL: 'https://fixture.invalid', AGENT_BRIDGE_REMOTE_PREFIX: '/fixture' })
  assert.throws(() => loadBridgeDependencies(podcast, { env: { PODCAST_WORKSPACE_ROOT: path.join(root, 'missing') } }), { code: 'MODULE_NOT_FOUND' })
  assert.throws(() => loadBridgeDependencies(podcast, { env: { PODCAST_ENV_FILE: path.join(root, 'missing.env') } }), /ENOENT/u)
  fs.unlinkSync(path.join(root, 'project/.podcast-local.json'))
  assert.throws(() => loadBridgeDependencies(podcast, { env: {} }), /PODCAST_WORKSPACE_ROOT_UNSET/u)
  assert.equal(loadBridgeDependencies(podcast, { env: { PODCAST_WORKSPACE_ROOT: workspace, PODCAST_ENV_FILE: envFile } }).WebSocket, deps.WebSocket)
})
