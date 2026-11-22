import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { resolveWorkspaceRoot, resolveEnvFile } from './workspace-roots.mjs'

test('standalone roots are explicit and independent of checkout depth', t => {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'podcast-roots-'))
  t.after(() => fs.rmSync(repo, { recursive: true, force: true }))
  const podcastDir = path.join(repo, 'podcast')
  fs.mkdirSync(podcastDir)
  const workspace = path.join(repo, 'external-workspace')
  const envFile = path.join(workspace, '.env.local')
  fs.writeFileSync(path.join(repo, '.podcast-local.json'), JSON.stringify({ workspaceRoot: workspace, envFile }))
  assert.equal(resolveWorkspaceRoot(podcastDir, { env: {} }), workspace)
  assert.equal(resolveEnvFile(podcastDir, { env: {} }), envFile)
  assert.equal(resolveWorkspaceRoot(podcastDir, { env: { PODCAST_WORKSPACE_ROOT: '/explicit' } }), '/explicit')
  assert.equal(resolveEnvFile(podcastDir, { env: { PODCAST_ENV_FILE: '/local-env' } }), '/local-env')
  assert.throws(() => resolveWorkspaceRoot(podcastDir, { env: { PODCAST_WORKSPACE_ROOT: '../bad' } }), /INVALID_WORKSPACE_ROOT/)
  fs.writeFileSync(path.join(repo, '.podcast-local.json'), '{invalid')
  assert.throws(() => resolveWorkspaceRoot(podcastDir, { env: {} }))
})

test('unconfigured dependency root fails before a wrong launcher is selected', t => {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'podcast-roots-'))
  t.after(() => fs.rmSync(repo, { recursive: true, force: true }))
  assert.throws(() => resolveWorkspaceRoot(path.join(repo, 'podcast'), { env: {} }), /WORKSPACE_ROOT_UNSET/)
  assert.equal(resolveEnvFile(path.join(repo, 'podcast'), { env: {} }), path.join(repo, '.env.local'))
})
