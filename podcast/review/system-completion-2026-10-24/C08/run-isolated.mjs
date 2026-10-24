// C08 evidence driver: runs ONLY the three owned direct tests through the existing
// isolated-runtime routing instead of the full core selection. Same split as
// runtimeGroups(): files in WITH_WORKSPACE_TESTS (the author test with its pinned
// launcher fixture) get PODCAST_WORKSPACE_ROOT; every other file runs without the
// workspace keys so each fixture owns its local .podcast-local.json.
// No network/model/credentials; fake claude/codex/gemini CLIs deny.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
const [targetRoot, ...tests] = process.argv.slice(2)
if (!targetRoot || !tests.length) throw Error('usage: run-isolated.mjs <repo> <test files...>')
const { DEFAULT_REPO_ROOT: ignoredDefault, WITH_WORKSPACE_TESTS, verifyLauncherFixture, isolatedEnvironment } = await import(
  new URL('podcast/tools/test-isolated-runtime.mjs', new URL(`file://${path.resolve(targetRoot)}/`)).href)
const DEFAULT_REPO_ROOT = path.resolve(targetRoot)

const fixture = verifyLauncherFixture(DEFAULT_REPO_ROOT)
const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'c08-author-isolated-'))
let exitCode = 0
try {
  const home = path.join(tempRoot, 'home'), workspace = path.join(tempRoot, 'workspace')
  const envFile = path.join(tempRoot, 'empty.env'), guardBin = path.join(tempRoot, 'guard-bin')
  for (const dir of [home, workspace, guardBin]) fs.mkdirSync(dir, { mode: 0o700 })
  fs.writeFileSync(envFile, '', { mode: 0o600, flag: 'wx' })
  for (const cli of ['claude', 'codex', 'gemini']) {
    fs.writeFileSync(path.join(guardBin, cli), '#!/bin/sh\nprintf "%s\\n" "ISOLATED_RUNTIME_CLI_DENIED" >&2\nexit 127\n', { mode: 0o555, flag: 'wx' })
  }
  for (const file of fixture.files) {
    const destination = path.join(workspace, file.path)
    fs.mkdirSync(path.dirname(destination), { recursive: true })
    fs.writeFileSync(destination, file.bytes, { flag: 'wx', mode: file.path.endsWith('.sh') ? 0o555 : 0o444 })
  }
  fs.writeFileSync(path.join(workspace, 'source-pins.json'), fixture.manifestBytes, { flag: 'wx', mode: 0o444 })
  const groups = [
    { withWorkspace: true, selection: tests.filter(file => WITH_WORKSPACE_TESTS.includes(file)) },
    { withWorkspace: false, selection: tests.filter(file => !WITH_WORKSPACE_TESTS.includes(file)) },
  ]
  for (const group of groups) {
    if (!group.selection.length) continue
    process.stdout.write(`# C08_GROUP withWorkspace=${group.withWorkspace} files=${group.selection.join(',')}\n`)
    const result = spawnSync(process.execPath, ['--test', ...group.selection], {
      cwd: DEFAULT_REPO_ROOT, env: isolatedEnvironment({ home, workspace, envFile, guardBin, withWorkspace: group.withWorkspace }), stdio: 'inherit',
    })
    const code = result.status ?? 1
    process.stdout.write(`# C08_GROUP_EXIT withWorkspace=${group.withWorkspace} exit=${code}\n`)
    if (code !== 0 && exitCode === 0) exitCode = code
  }
} finally { fs.rmSync(tempRoot, { recursive: true, force: true }) }
process.exitCode = exitCode
