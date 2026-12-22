#!/usr/bin/env node
// Trusted tests run in this repo with its dependencies. Only the pinned launcher
// fixture becomes the external workspace. This is environment isolation, not an
// OS/network sandbox; the author test must supply its own fake HOME CLI.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { performance } from 'node:perf_hooks'
import { fileURLToPath } from 'node:url'

export const DEFAULT_REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
export const FIXTURE_DIR = 'podcast/tools/fixtures/launcher-snapshot'
export const MANIFEST_PIN = Object.freeze({
  bytes: 1551,
  sha256: 'b1752c9ca0beb61ff37016493faeb0e9d9164617286aceac25b7f7c2c4fcd951',
})
export const LAUNCHER_FILES = Object.freeze([
  'scripts/launch-claude.sh',
  'scripts/launch-preflight.sh',
  'scripts/redact-secrets-stream.sh',
  'scripts/ai-git-identity.sh',
  'scripts/lib/compose-agent-brief.sh',
  'scripts/lib/model-handoff-identity.sh',
  'scripts/lib/agent-data-integrity-preamble.md',
])
export const FIXED_EXTRA_TESTS = Object.freeze([
  'podcast/tools/lib/production-notify-lanes.test.mjs',
  'podcast/tools/lib/production-notify-telegram.test.mjs',
  'podcast/tools/podcast-recording-preflight.test.mjs',
  'podcast/tools/test-isolated-runtime.test.mjs',
])
export const WITH_WORKSPACE_TESTS = Object.freeze([
  'podcast/tools/run-podcast-author-job.test.mjs',
  'podcast/tools/run-research-mainline-job.test.mjs',
])
export const DEFAULT_TIMEOUT_MS = 600_000
export const MAX_TIMEOUT_MS = 1_800_000
const fail = code => { throw new Error(`ISOLATED_RUNTIME_${code}`) }
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value)

function relativePath(value) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)*$/u.test(value)
    || path.posix.isAbsolute(value) || path.win32.isAbsolute(value)
    || value.split('/').some(part => part === '.' || part === '..')) fail('INVALID_PATH')
  return value
}

function absolutePath(value) {
  if (typeof value !== 'string' || !value || !path.isAbsolute(value)
    || value.includes('\0') || value.split(path.sep).includes('..')) fail('ABSOLUTE_PATH_REQUIRED')
  return value
}

// Check every ancestor, including the supplied root. Do not follow symlinks.
function checkedAbsolute(target, directory = false) {
  absolutePath(target)
  const parts = target.slice(path.parse(target).root.length).split(path.sep).filter(Boolean)
  let current = path.parse(target).root
  for (const [index, part] of parts.entries()) {
    current = path.join(current, part)
    const stat = fs.lstatSync(current)
    if (stat.isSymbolicLink()) fail('SYMLINK')
    if (index < parts.length - 1 || directory) {
      if (!stat.isDirectory()) fail('NOT_DIRECTORY')
    } else if (!stat.isFile()) fail('NOT_FILE')
  }
  return target
}

function checkedPath(root, relative) {
  absolutePath(root)
  relativePath(relative)
  return checkedAbsolute(path.resolve(root, relative))
}

export function verifyLauncherFixture(repoRoot = DEFAULT_REPO_ROOT) {
  const manifestBytes = fs.readFileSync(checkedPath(repoRoot, `${FIXTURE_DIR}/source-pins.json`))
  let manifest
  try { manifest = JSON.parse(manifestBytes.toString('utf8')) } catch { fail('MANIFEST_JSON') }
  if (!object(manifest) || manifest.schema_version !== 'readonly-launcher-fixture/v1') fail('MANIFEST_SCHEMA')
  if (Object.keys(manifest).sort().join(',') !== 'files,schema_version,scope,source_workspace'
    || typeof manifest.source_workspace !== 'string' || typeof manifest.scope !== 'string'
    || !Array.isArray(manifest.files) || manifest.files.length !== LAUNCHER_FILES.length) fail('MANIFEST_SHAPE')
  const seen = new Set()
  for (const row of manifest.files) {
    if (!object(row) || Object.keys(row).sort().join(',') !== 'bytes,path,sha256') fail('MANIFEST_SHAPE')
    relativePath(row.path)
    if (!LAUNCHER_FILES.includes(row.path) || seen.has(row.path)) fail('MANIFEST_FILES')
    seen.add(row.path)
    if (!Number.isSafeInteger(row.bytes) || row.bytes <= 0 || typeof row.sha256 !== 'string'
      || !/^[a-f0-9]{64}$/u.test(row.sha256)) fail('MANIFEST_PIN')
  }
  // Anchor the manifest itself: editing a script AND its declared hash is drift.
  if (manifestBytes.length !== MANIFEST_PIN.bytes || sha(manifestBytes) !== MANIFEST_PIN.sha256) fail('MANIFEST_DRIFT')
  const files = manifest.files.map(row => {
    const bytes = fs.readFileSync(checkedPath(repoRoot, `${FIXTURE_DIR}/${row.path}`))
    if (bytes.length !== row.bytes || sha(bytes) !== row.sha256) fail('FIXTURE_DRIFT')
    return { path: row.path, bytes }
  })
  return { manifestBytes, files }
}

export function parseCoreCommand(command, repoRoot = DEFAULT_REPO_ROOT) {
  if (typeof command !== 'string' || !/^node[ \t]+--test[ \t]+[^\r\n]+$/u.test(command)) fail('CORE_COMMAND')
  const tokens = command.trim().split(/[ \t]+/u)
  if (tokens[0] !== 'node' || tokens[1] !== '--test') fail('CORE_COMMAND')
  let testTimeoutFlag = null
  let startIndex = 2
  if (tokens[2]?.startsWith('--test-timeout=')) {
    const match = /^--test-timeout=([1-9]\d*)$/u.exec(tokens[2])
    const ms = match ? Number(match[1]) : NaN
    if (!Number.isSafeInteger(ms) || ms < 1 || ms > MAX_TIMEOUT_MS) fail('CORE_COMMAND')
    testTimeoutFlag = tokens[2]
    startIndex = 3
  }
  if (tokens.length <= startIndex) fail('CORE_COMMAND')
  const selection = tokens.slice(startIndex).map(relative => {
    relativePath(relative)
    if (!relative.startsWith('podcast/tools/') || !relative.endsWith('.test.mjs')) fail('TEST_PATH')
    checkedPath(repoRoot, relative)
    return relative
  })
  return { selection, testTimeoutFlag }
}

export function parseCoreSelection(command, repoRoot = DEFAULT_REPO_ROOT) {
  return parseCoreCommand(command, repoRoot).selection
}

function loadRuntimePlan(repoRoot = DEFAULT_REPO_ROOT) {
  const pkg = JSON.parse(fs.readFileSync(checkedPath(repoRoot, 'package.json'), 'utf8'))
  const { selection: core, testTimeoutFlag } = parseCoreCommand(pkg.scripts?.['test:podcast-runtime'], repoRoot)
  // No discovery, globbing, role matching, or optional suites. Check every exact
  // addition even if it is already in the core, then preserve order and dedupe.
  const extras = parseCoreSelection(`node --test ${FIXED_EXTRA_TESTS.join(' ')}`, repoRoot)
  return { selection: [...new Set([...core, ...extras])], testTimeoutFlag }
}

export function runtimeSelection(repoRoot = DEFAULT_REPO_ROOT) {
  return loadRuntimePlan(repoRoot).selection
}

export function runtimeGroups(selection) {
  if (WITH_WORKSPACE_TESTS.some(file => !selection.includes(file))) fail('GROUP_SELECTION')
  return [
    { withWorkspace: true, selection: selection.filter(file => WITH_WORKSPACE_TESTS.includes(file)) },
    { withWorkspace: false, selection: selection.filter(file => !WITH_WORKSPACE_TESTS.includes(file)) },
  ]
}

export function isolatedEnvironment({ home, workspace, envFile, guardBin, withWorkspace = true, env = process.env }) {
  const childEnv = {
    PATH: [...new Set([absolutePath(guardBin), path.dirname(process.execPath), '/usr/bin', '/bin'])].join(path.delimiter),
    HOME: absolutePath(home),
    PODCAST_DISABLE_DESKTOP_ALERT: '1',
    PODCAST_DISABLE_TELEGRAM_ALERT: '1',
  }
  if (withWorkspace) {
    childEnv.PODCAST_WORKSPACE_ROOT = absolutePath(workspace)
    childEnv.PODCAST_ENV_FILE = absolutePath(envFile)
  }
  // Never merge the outer environment: no API/provider/route/JCV/handoff keys,
  // NODE_OPTIONS, BASH_ENV, or outer PATH can enter the child. For the other
  // group both workspace keys are absent, so each fixture owns its local config.
  for (const key of ['LANG', 'TZ']) if (typeof env[key] === 'string') childEnv[key] = env[key]
  return childEnv
}

function childExitCode(result) {
  if (!object(result)) fail('CHILD_RESULT')
  if (result.error) {
    if (result.error.code === 'ETIMEDOUT') return 124
    fail('CHILD_ERROR')
  }
  if (result.signal) return Math.min(255, 128 + (os.constants.signals[result.signal] || 1))
  if (!Number.isInteger(result.status) || result.status < 0 || result.status > 255) fail('CHILD_STATUS')
  return result.status
}

function cleanChildGroup(result, kill) {
  if (!object(result)) return
  const hasPid = Number.isSafeInteger(result.pid) && result.pid > 1
  // spawnSync cannot expose a PID when it throws before returning. A timeout
  // without a PID cannot establish group cleanup and must never report success.
  if (!hasPid) {
    if (result.error?.code === 'ETIMEDOUT' || result.signal) fail('GROUP_PID')
    return
  }
  try {
    if (kill(-result.pid, 'SIGKILL') === false) fail('GROUP_CLEANUP_FAILED')
  } catch (error) {
    // ESRCH means the group has already exited; all other failures are explicit.
    if (error?.code !== 'ESRCH') fail('GROUP_CLEANUP_FAILED')
  }
}

export function runIsolatedRuntime({
  repoRoot = DEFAULT_REPO_ROOT, runner = spawnSync, kill = process.kill.bind(process), env = process.env,
  tempParent = os.tmpdir(), timeoutMs = DEFAULT_TIMEOUT_MS, now = () => performance.now(),
} = {}) {
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > MAX_TIMEOUT_MS) fail('TIMEOUT')
  if (typeof runner !== 'function' || typeof kill !== 'function' || typeof now !== 'function') fail('CALLBACK')
  if (process.platform === 'win32') fail('PROCESS_GROUP_UNSUPPORTED')
  absolutePath(repoRoot)
  checkedAbsolute(tempParent, true)
  const fixture = verifyLauncherFixture(repoRoot)
  const { selection, testTimeoutFlag } = loadRuntimePlan(repoRoot)
  const groups = runtimeGroups(selection)
  // One monotonic budget includes setup, both children and group cleanup.
  const start = now()
  if (!Number.isFinite(start)) fail('CLOCK')
  const deadline = start + timeoutMs
  // Validate everything before creating anything or starting a child.
  const tempRoot = fs.mkdtempSync(path.join(tempParent, 'podcast-runtime-isolated-'))
  try {
    const home = path.join(tempRoot, 'home')
    const workspace = path.join(tempRoot, 'workspace')
    const envFile = path.join(tempRoot, 'empty.env')
    const guardBin = path.join(tempRoot, 'guard-bin')
    fs.mkdirSync(home, { mode: 0o700 })
    fs.mkdirSync(workspace, { mode: 0o700 })
    fs.mkdirSync(guardBin, { mode: 0o700 })
    fs.writeFileSync(envFile, '', { mode: 0o600, flag: 'wx' })
    // A wrapper-supplied fake HOME native CLI may precede these guards. Without
    // that explicit fixture, never fall through to a CLI beside Node or in PATH.
    for (const cli of ['claude', 'codex', 'gemini']) {
      fs.writeFileSync(path.join(guardBin, cli), '#!/bin/sh\nprintf "%s\\n" "ISOLATED_RUNTIME_CLI_DENIED" >&2\nexit 127\n',
        { mode: 0o555, flag: 'wx' })
    }
    for (const file of fixture.files) {
      const destination = path.join(workspace, file.path)
      fs.mkdirSync(path.dirname(destination), { recursive: true })
      // Copy verified in-memory bytes, not a second read of mutable sources.
      fs.writeFileSync(destination, file.bytes, { flag: 'wx', mode: file.path.endsWith('.sh') ? 0o555 : 0o444 })
    }
    fs.writeFileSync(path.join(workspace, 'source-pins.json'), fixture.manifestBytes, { flag: 'wx', mode: 0o444 })
    let exitCode = 0, firstFailure, previous = start
    for (const group of groups) {
      const current = now()
      if (!Number.isFinite(current) || current < previous) fail('CLOCK')
      previous = current
      const remaining = Math.floor(deadline - current)
      if (remaining < 1) {
        // Not starting a remaining group is a timeout failure, never a skip PASS.
        exitCode = 124
        break
      }
      try {
        const result = runner(process.execPath, ['--test', ...(testTimeoutFlag ? [testTimeoutFlag] : []), ...group.selection], {
          cwd: repoRoot, env: isolatedEnvironment({ home, workspace, envFile, guardBin, withWorkspace: group.withWorkspace, env }),
          stdio: 'inherit', shell: false, detached: true,
          timeout: remaining, killSignal: 'SIGKILL',
        })
        // A killed leader may leave descendants. Also remove any same-group
        // descendants after a normal exit. This cannot reach processes that setsid.
        cleanChildGroup(result, kill)
        const code = childExitCode(result)
        if (code !== 0 && exitCode === 0) exitCode = code
      } catch (error) {
        // Continue the other group within the same budget, but never turn a
        // thrown spawn/cleanup/status failure (even a falsy thrown value) green.
        firstFailure ??= { error }
      }
    }
    const finished = now()
    if (!Number.isFinite(finished) || finished < previous) fail('CLOCK')
    if (finished >= deadline) exitCode = 124
    if (firstFailure) throw firstFailure.error
    return { exitCode, selection, groups }
  } finally {
    fs.rmSync(tempRoot, { recursive: true, force: true })
  }
}

export function main({ argv = process.argv.slice(2), stderr = process.stderr, ...options } = {}) {
  try {
    if (argv.length) fail('ARGUMENTS')
    return runIsolatedRuntime(options).exitCode
  } catch (error) {
    // Do not echo arbitrary child exceptions, package contents, or environment.
    const code = /^ISOLATED_RUNTIME_[A-Z_]+$/u.test(error?.message ?? '') ? error.message : 'ISOLATED_RUNTIME_FAILED'
    stderr.write(`${code}\n`)
    return 1
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main()
}
