import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { isolatedEnvironment, verifyLauncherFixture } from '../test-isolated-runtime.mjs'

// Test inputs only. Production root selection stays in workspace-roots.mjs.
export function workspaceFixture(cleanup) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'podcast-workspace-test-'))
  cleanup(() => fs.rmSync(base, { recursive: true, force: true }))
  const workspace = path.join(base, 'workspace')
  const home = path.join(base, 'home')
  const envFile = path.join(base, 'empty.env')
  for (const dir of [workspace, home]) fs.mkdirSync(dir)
  fs.writeFileSync(envFile, '')
  const write = (relative, bytes) => {
    const target = path.join(workspace, relative)
    fs.mkdirSync(path.dirname(target), { recursive: true })
    fs.writeFileSync(target, bytes)
    return target
  }
  const env = isolatedEnvironment({ home, workspace, envFile, guardBin: path.dirname(process.execPath) })
  return { base, workspace, env, write }
}

// Imports that capture a default root need the override before evaluation.
// Restore it immediately; fixture functions/children receive explicit roots.
export async function importWithWorkspace(url, workspace) {
  const previous = process.env.PODCAST_WORKSPACE_ROOT
  process.env.PODCAST_WORKSPACE_ROOT = workspace
  try { return await import(url) }
  finally {
    if (previous === undefined) delete process.env.PODCAST_WORKSPACE_ROOT
    else process.env.PODCAST_WORKSPACE_ROOT = previous
  }
}

export function installLauncherFixture(f) {
  const { files } = verifyLauncherFixture(path.resolve(import.meta.dirname, '../../..'))
  for (const file of files) f.write(file.path, file.bytes)
}

// Exact verifier closure, real source bytes, no historical episode copies.
const VERIFIER_FILES = [
  'verify-weekly-scorecard.mjs', 'lib/workspace-roots.mjs',
  'lib/episode-artifacts.mjs', 'lib/calendar-date.mjs', 'lib/sha256.mjs', 'lib/market-closure.mjs',
  'lib/emergency-closures.mjs', 'lib/emergency-closures.json',
  'lib/scorecard-window.mjs', 'lib/scorecard-render.mjs',
  'lib/scorecard-sources.mjs', 'lib/official-capital-events.mjs',
  'lib/correction-display-decisions.mjs', 'lib/strict-number.mjs',
]
export function scorecardVerifierFixture(cleanup) {
  const f = workspaceFixture(cleanup)
  const repo = path.join(f.base, 'consumer')
  const podcast = path.join(repo, 'podcast')
  for (const name of VERIFIER_FILES) {
    const target = path.join(podcast, 'tools', name)
    fs.mkdirSync(path.dirname(target), { recursive: true })
    fs.copyFileSync(path.join(import.meta.dirname, '..', name), target)
  }
  const sharedEmptyTarget = path.join(podcast, 'data', 'official-empty-means-zero-fields.json')
  fs.mkdirSync(path.dirname(sharedEmptyTarget), { recursive: true })
  fs.copyFileSync(path.join(import.meta.dirname, '../../data/official-empty-means-zero-fields.json'), sharedEmptyTarget)
  for (const ep of ['ep49', 'ep51', 'ep52', 'ep53']) fs.mkdirSync(path.join(podcast, ep))
  const config = path.join(repo, '.podcast-local.json')
  fs.writeFileSync(config, JSON.stringify({ workspaceRoot: f.workspace }))
  const universe = f.write('docs/podcast/tracking-universe.md',
    'universe_version: fixture-live-v1\n| 1 | 2330 | 台積電 |\n| 2 | 2454 | 聯發科 |\n')
  // Exercise the config path by default, regardless of outer host overrides.
  const env = { ...f.env }
  delete env.PODCAST_WORKSPACE_ROOT
  return { ...f, env, config, universe, podcast, verifier: path.join(podcast, 'tools/verify-weekly-scorecard.mjs') }
}
