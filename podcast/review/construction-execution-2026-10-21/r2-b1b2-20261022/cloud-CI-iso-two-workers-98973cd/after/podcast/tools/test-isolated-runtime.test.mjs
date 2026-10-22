import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import test from 'node:test'
import {
  DEFAULT_REPO_ROOT, FIXTURE_DIR, MANIFEST_PIN, LAUNCHER_FILES, FIXED_EXTRA_TESTS,
  WITH_WORKSPACE_TESTS, DEFAULT_TIMEOUT_MS, MAX_TIMEOUT_MS, verifyLauncherFixture, isolatedEnvironment,
  parseCoreSelection, runtimeSelection, runtimeGroups, runIsolatedRuntime, main,
} from './test-isolated-runtime.mjs'

import {createHistoryFixture, historicalBytes, verifyHistoryFixture, verifyWarningHistory} from './fixtures/ep62-history/index.mjs'

const originalCommand = JSON.parse(fs.readFileSync(path.join(DEFAULT_REPO_ROOT, 'package.json'), 'utf8'))
  .scripts['test:podcast-runtime']
const originalCore = originalCommand.trim().split(/\s+/u).slice(2)
// Independent, complete expectations: changes to the package must not silently
// shrink the core, and changes to the helper must not silently shrink either group.
const expectedCore = [
  'podcast/tools/compute-verdicts.test.mjs',
  'podcast/tools/build-cowork-brief.test.mjs',
  'podcast/tools/check-ep-deliverables.test.mjs',
  'podcast/tools/check-cowork-brief.test.mjs',
  'podcast/tools/run-cowork-handoff.test.mjs',
  'podcast/tools/check-cowork-staged.test.mjs',
  'podcast/tools/run-podcast-delivery-job.test.mjs',
  'podcast/tools/cowork-session-guard.test.mjs',
  'podcast/tools/run-podcast-author-job.test.mjs',
  'podcast/tools/run-podcast-inbox-job.test.mjs',
  'podcast/tools/lib/weekly-taiwan-watch.test.mjs',
  'podcast/tools/check-weekly-taiwan-watch.test.mjs',
  'podcast/tools/run-podcast-card-job.test.mjs',
  'podcast/tools/lib/card-registry-source.test.mjs',
  'podcast/tools/lib/friday-carousel-presentation.test.mjs',
  'podcast/tools/render-friday-carousel-draft.test.mjs',
  'podcast/tools/prepare-friday-release.test.mjs',
  'podcast/tools/run-podcast-production-tick.test.mjs',
  'podcast/tools/podcast-card-trigger.test.mjs',
  'podcast/tools/podcast-friday-drill.test.mjs',
  'podcast/tools/run-slot.test.mjs',
  'podcast/tools/strategy-evaluation-loop.test.mjs',
  'podcast/tools/research-mainline-strategy.test.mjs',
  'podcast/tools/research-mainline-v3-last-trading-day.test.mjs',
  'podcast/tools/run-research-mainline-job.test.mjs',
  'podcast/tools/lib/research-mainline-preflight.test.mjs',
  'podcast/tools/run-podcast-release-job.test.mjs',
  'podcast/tools/friday-selection-authority.test.mjs',
  'podcast/tools/record-research-mainline-missed.test.mjs',
  'podcast/tools/report-podcast-production-cost.test.mjs',
  'podcast/tools/check-friday-events.test.mjs',
  'podcast/tools/sync-published-registry.test.mjs',
  'podcast/tools/forecast-contract-qualifiers.test.mjs',
  'podcast/tools/industry-q4-binding.test.mjs',
  'podcast/tools/post-close-trigger.test.mjs',
  'podcast/tools/wednesday-sector-board.test.mjs',
  'podcast/tools/wednesday-market-projection.test.mjs',
  'podcast/tools/notion-recording-delivery.test.mjs',
  'podcast/tools/amend-friday-copy.test.mjs',
  'podcast/tools/ep62-reselection.test.mjs',
  'podcast/tools/ep62-copy-cleanup.test.mjs',
  'podcast/tools/lib/biaotai-seat-policy.test.mjs',
  'podcast/tools/biaotai-legacy-comparison.test.mjs',
  'podcast/tools/preflight-new-call.test.mjs',
  'podcast/tools/lib/biaotai-scanner-history.test.mjs',
  'podcast/tools/lib/biaotai-formal-provenance.test.mjs',
  'podcast/tools/lib/industry-map-import-plan.test.mjs',
  'podcast/tools/prepare-industry-map.test.mjs',
  'podcast/tools/lib/industry-map-binding.test.mjs',
  'podcast/tools/send-imap-alert.test.mjs',
  'podcast/tools/imap-alert-broker.test.mjs',
  'podcast/tools/lib/industry-map-recording.test.mjs',
  'podcast/tools/check-recording-ready.test.mjs',
  'podcast/tools/lib/runtime-result.test.mjs',
  'podcast/tools/lib/recording-state.test.mjs',
  'podcast/tools/runtime-health-integration.test.mjs',
  'podcast/tools/lib/production-notify-telegram.test.mjs',
  'podcast/tools/run-temporary-vm-lane.test.mjs',
  'podcast/tools/lib/author-resume-authority.test.mjs',
  'podcast/tools/lib/production-lock.test.mjs',
  'podcast/tools/sync-staged-recording-notion.test.mjs',
  'podcast/tools/lane-health-watch.test.mjs',
]
const expectedExtras = [
  'podcast/tools/lib/production-notify-lanes.test.mjs',
  'podcast/tools/lib/production-notify-telegram.test.mjs',
  'podcast/tools/podcast-recording-preflight.test.mjs',
  'podcast/tools/podcast-recording-deadline.test.mjs',
  'podcast/tools/test-isolated-runtime.test.mjs',
]
const expectedWith = [
  'podcast/tools/run-podcast-author-job.test.mjs',
  'podcast/tools/run-research-mainline-job.test.mjs',
  'podcast/tools/podcast-recording-deadline.test.mjs',
]
const expectedAll = [...new Set([...expectedCore, ...expectedExtras])]
const expectedWithout = expectedAll.filter(file => !expectedWith.includes(file))
const telegramDecoys = [
  'podcast/tools/lib/telegram-transport.test.mjs',
  'podcast/tools/lib/telegram.test.mjs',
  'podcast/tools/lib/production-notify-telegram-extra.test.mjs',
  'podcast/tools/telegram-alert.test.mjs',
]
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
const FAKE_PID = 424242

function fixture(t) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'isolated-runner-test-')))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const repoRoot = path.join(root, 'repo')
  const tempParent = path.join(root, 'scratch')
  fs.mkdirSync(tempParent)
  const write = (relative, bytes) => {
    const target = path.join(repoRoot, relative)
    fs.mkdirSync(path.dirname(target), { recursive: true })
    fs.writeFileSync(target, bytes)
  }
  for (const relative of ['source-pins.json', ...LAUNCHER_FILES]) {
    write(`${FIXTURE_DIR}/${relative}`, fs.readFileSync(path.join(DEFAULT_REPO_ROOT, FIXTURE_DIR, relative)))
  }
  // Exact real names, plus multiple Telegram candidates. None are executed.
  for (const relative of new Set([...originalCore, ...expectedCore, ...expectedExtras, ...telegramDecoys])) {
    write(relative, '// placeholder: injected child only\n')
  }
  const command = value => write('package.json', JSON.stringify({ scripts: { 'test:podcast-runtime': value } }))
  command(originalCommand)
  const manifestPath = path.join(repoRoot, FIXTURE_DIR, 'source-pins.json')
  const mutateManifest = mutate => {
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
    mutate(manifest)
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`)
  }
  // Every runner callback uses fake results/PIDs. No unit test calls process.kill.
  // A fixed clock makes exact timeout assertions deterministic; budget tests
  // explicitly inject advancing clocks instead.
  const options = { repoRoot, tempParent, now: () => 0, kill: () => assert.fail('inject a fake group killer') }
  return { root, repoRoot, tempParent, write, command, manifestPath, mutateManifest, options }
}

function rejectedBeforeChild(f, expected) {
  let calls = 0
  assert.throws(() => runIsolatedRuntime({ ...f.options, runner: () => { calls++; return { status: 0 } } }), expected)
  assert.equal(calls, 0)
  assert.deepEqual(fs.readdirSync(f.tempParent), [])
}

function assertClean(f, tempRoot) {
  assert.ok(tempRoot)
  assert.equal(fs.existsSync(tempRoot), false)
  assert.deepEqual(fs.readdirSync(f.tempParent), [])
}

function envOptions(overrides = {}) {
  return { home: '/tmp/home', workspace: '/tmp/workspace', envFile: '/tmp/empty.env',
    guardBin: '/tmp/guard-bin', env: {}, ...overrides }
}

function advancingClock(values) {
  let calls = 0
  return () => {
    assert.ok(calls < values.length, 'unexpected extra clock read')
    return values[calls++]
  }
}

test('固定五項真檔名，不以 Telegram 候選探索；原 core53 與九項新增完整保留', t => {
  const f = fixture(t)
  assert.equal(originalCore.length, 62)
  assert.deepEqual(originalCore, expectedCore)
  assert.deepEqual(FIXED_EXTRA_TESTS, expectedExtras)
  assert.deepEqual(runtimeSelection(f.repoRoot), expectedAll)
  for (const decoy of telegramDecoys) assert.equal(runtimeSelection(f.repoRoot).includes(decoy), false)
})

test('兩組 exact membership、union=66、disjoint；分組不是 skip', t => {
  const f = fixture(t)
  assert.deepEqual(WITH_WORKSPACE_TESTS, expectedWith)
  const groups = runtimeGroups(runtimeSelection(f.repoRoot))
  assert.deepEqual(groups, [
    { withWorkspace: true, selection: expectedWith },
    { withWorkspace: false, selection: expectedWithout },
  ])
  assert.equal(groups[0].selection.length, 3)
  assert.equal(groups[1].selection.length, 63)
  const union = groups.flatMap(group => group.selection)
  assert.equal(union.length, 66)
  assert.equal(new Set(union).size, 66)
  assert.deepEqual([...union].sort(), [...expectedAll].sort())
  assert.equal(groups[0].selection.some(file => groups[1].selection.includes(file)), false)
})

for (const relative of expectedWith) {
  test(`WITH 成員 ${relative} 不在 core 時先驗拒絕、不略過`, t => {
    if (expectedExtras.includes(relative)) return // extras always adds deadline; missing-file case is below
    const f = fixture(t)
    f.command(`node --test ${originalCore.filter(file => file !== relative).join(' ')}`)
    rejectedBeforeChild(f, /GROUP_SELECTION/u)
  })
}

test('isolated browser lookup uses the dependency-local cache regardless of outer HOME or browser path', () => {
  const env = isolatedEnvironment({ home: '/isolated-home', workspace: '/isolated-workspace',
    envFile: '/isolated.env', guardBin: '/isolated-bin',
    env: { HOME: '/live-home', PLAYWRIGHT_BROWSERS_PATH: '/live-browser', OPENAI_API_KEY: 'do-not-forward' } })
  assert.equal(env.PLAYWRIGHT_BROWSERS_PATH, '0')
  assert.equal(env.HOME, '/isolated-home')
  assert.equal(JSON.stringify(env).includes('/live-'), false)
  assert.equal(Object.hasOwn(env, 'OPENAI_API_KEY'), false)
})

test('原 core 順序保留、五項去重；兩次 child 各自嚴格環境隔離', t => {
  const f = fixture(t)
  f.command(`${originalCommand} ${originalCore[0]} ${expectedExtras[1]} ${expectedExtras[0]}`)
  const expected = [...new Set([...originalCore, expectedExtras[1], expectedExtras[0], ...expectedExtras])]
  assert.deepEqual(runtimeSelection(f.repoRoot), expected)
  const env = {
    LANG: 'C.UTF-8', TZ: 'Asia/Taipei', PATH: '/live-provider/bin', HOME: '/real-home',
    NODE_OPTIONS: '--require secret.mjs', NODE_PATH: '/live-modules',
    ANTHROPIC_API_KEY: 'sensitive-value', OPENAI_API_KEY: 'sensitive-value',
    TELEGRAM_BOT_TOKEN: 'sensitive-value', TELEGRAM_CHAT_ID: 'sensitive-value',
    AGENT_BRIDGE_REMOTE_URL: 'sensitive-value', AGENT_BRIDGE_REMOTE_TOKEN: 'sensitive-value',
    MODEL_HANDOFF_IDENTITY_FD: '3', MODEL_HANDOFF_WORKSPACE_ROOT: '/real-workspace',
    CLAUDE_MODEL: 'live-model', CLAUDE_LOCAL_OUTPUT_FORMAT: 'json',
    JCV_SHARED_CONTEXT_ROOT: '/real-shared-context', JCV_ROUTE: 'live-route',
    PODCAST_ENV_FILE: '/real-env', PODCAST_WORKSPACE_ROOT: '/real-workspace',
    PODCAST_DISABLE_DESKTOP_ALERT: '0', PODCAST_DISABLE_TELEGRAM_ALERT: '0',
    BASH_ENV: '/real-init', TMPDIR: '/real-runtime', PLAYWRIGHT_BROWSERS_PATH: '/real-browser',
  }
  const before = { ...env }
  let tempRoot, calls = 0
  const kills = []
  const result = runIsolatedRuntime({ ...f.options, env,
    kill: (pid, signal) => { kills.push([pid, signal]); return true },
    runner: (file, argv, options) => {
      const withWorkspace = calls++ === 0
      const thisRoot = path.dirname(options.env.HOME)
      if (tempRoot) assert.equal(thisRoot, tempRoot)
      tempRoot = thisRoot
      assert.equal(file, process.execPath)
      // Literal, not a shared constant: both groups must really ask for two workers.
      assert.deepEqual(argv, ['--test', '--test-concurrency=2', ...expected.filter(file => expectedWith.includes(file) === withWorkspace)])
      assert.equal(options.cwd, f.repoRoot)
      assert.equal(options.stdio, 'inherit', '兩組原 fail output 必須保留')
      assert.equal(options.shell, false)
      assert.equal(options.detached, true)
      assert.equal(options.timeout, DEFAULT_TIMEOUT_MS)
      assert.equal(options.killSignal, 'SIGKILL')
      assert.deepEqual(Object.keys(options.env).sort(), [
        'HOME', 'LANG', 'PATH', 'PLAYWRIGHT_BROWSERS_PATH', 'PODCAST_DISABLE_DESKTOP_ALERT', 'PODCAST_DISABLE_TELEGRAM_ALERT', 'TZ',
        ...(withWorkspace ? ['PODCAST_ENV_FILE', 'PODCAST_WORKSPACE_ROOT'] : []),
      ].sort())
      assert.equal(options.env.LANG, env.LANG)
      assert.equal(options.env.TZ, env.TZ)
      assert.equal(options.env.PLAYWRIGHT_BROWSERS_PATH, '0')
      const guardBin = path.join(tempRoot, 'guard-bin')
      assert.equal(options.env.PATH, [...new Set([guardBin, path.dirname(process.execPath), '/usr/bin', '/bin'])].join(path.delimiter))
      assert.equal(options.env.PODCAST_DISABLE_DESKTOP_ALERT, '1')
      assert.equal(options.env.PODCAST_DISABLE_TELEGRAM_ALERT, '1')
      assert.equal(JSON.stringify(options.env).includes('sensitive-value'), false)
      assert.ok(path.isAbsolute(options.env.HOME))
      assert.ok(options.env.HOME.startsWith(`${tempRoot}${path.sep}`))
      assert.deepEqual(fs.readdirSync(options.env.HOME), [])
      for (const cli of ['claude', 'codex', 'gemini']) {
        const target = path.join(guardBin, cli)
        assert.equal(fs.lstatSync(target).isSymbolicLink(), false)
        assert.ok(fs.statSync(target).mode & 0o111)
        assert.match(fs.readFileSync(target, 'utf8'), /exit 127/u)
      }
      const workspace = path.join(tempRoot, 'workspace')
      if (withWorkspace) {
        assert.equal(options.env.PODCAST_WORKSPACE_ROOT, workspace)
        assert.equal(options.env.PODCAST_ENV_FILE, path.join(tempRoot, 'empty.env'))
        for (const key of ['PODCAST_WORKSPACE_ROOT', 'PODCAST_ENV_FILE']) {
          assert.ok(path.isAbsolute(options.env[key]))
          assert.ok(options.env[key].startsWith(`${tempRoot}${path.sep}`))
        }
        assert.equal(fs.readFileSync(options.env.PODCAST_ENV_FILE, 'utf8'), '')
      } else {
        for (const key of ['PODCAST_WORKSPACE_ROOT', 'PODCAST_ENV_FILE']) {
          assert.equal(Object.hasOwn(options.env, key), false, '必須完全沒有 key，不是空字串')
        }
        for (const cowork of ['podcast/tools/check-cowork-brief.test.mjs',
          'podcast/tools/run-cowork-handoff.test.mjs', 'podcast/tools/check-cowork-staged.test.mjs']) {
          assert.ok(argv.includes(cowork), 'cowork fixtures 留在沒有全域 workspace 的組')
        }
      }
      assert.equal(fs.existsSync(path.join(workspace, '.env.local')), false)
      assert.equal(fs.existsSync(path.join(workspace, '.podcast-local.json')), false)
      assert.equal(fs.existsSync(path.join(workspace, 'scripts/ai-status.sh')), false)
      assert.deepEqual(fs.readdirSync(workspace).sort(), ['scripts', 'source-pins.json'])
      const manifestBytes = fs.readFileSync(path.join(workspace, 'source-pins.json'))
      assert.equal(manifestBytes.length, MANIFEST_PIN.bytes)
      assert.equal(hash(manifestBytes), MANIFEST_PIN.sha256)
      const manifest = JSON.parse(manifestBytes)
      assert.equal(manifest.files.length, 7)
      for (const row of manifest.files) {
        const bytes = fs.readFileSync(path.join(workspace, row.path))
        assert.equal(bytes.length, row.bytes)
        assert.equal(hash(bytes), row.sha256)
        assert.deepEqual(bytes, fs.readFileSync(path.join(f.repoRoot, FIXTURE_DIR, row.path)))
        assert.equal(fs.lstatSync(path.join(workspace, row.path)).isSymbolicLink(), false)
      }
      return { pid: FAKE_PID + calls, status: 0, signal: null }
    },
  })
  assert.equal(calls, 2)
  assert.deepEqual(kills, [[-(FAKE_PID + 1), 'SIGKILL'], [-(FAKE_PID + 2), 'SIGKILL']])
  assert.equal(result.exitCode, 0)
  assert.deepEqual(result.selection, expected)
  assert.deepEqual(result.groups, runtimeGroups(expected))
  assertClean(f, tempRoot)
  assert.deepEqual(env, before, '不得修改 parent env')
})

test('missing fake HOME CLI 被 guard 拒絕，不能執行其他 PATH 無害 sentinel；fake native JSON/text 可優先', t => {
  const f = fixture(t)
  const sentinelBin = path.join(f.root, 'sentinel-bin')
  const marker = path.join(f.root, 'sentinel-called')
  fs.mkdirSync(sentinelBin)
  for (const cli of ['claude', 'codex', 'gemini']) {
    // This fallback is deliberately harmless; it would create only a test marker.
    fs.writeFileSync(path.join(sentinelBin, cli), '#!/bin/sh\n: > "$SENTINEL_MARKER"\nexit 0\n', { mode: 0o755 })
  }
  let calls = 0, tempRoot
  const result = runIsolatedRuntime({ ...f.options, kill: () => true,
    runner: (_file, _argv, options) => {
      calls++
      tempRoot = path.dirname(options.env.HOME)
      const [guard, ...fallback] = options.env.PATH.split(path.delimiter)
      const childEnv = { ...options.env, SENTINEL_MARKER: marker,
        PATH: [guard, sentinelBin, ...fallback].join(path.delimiter) }
      for (const cli of ['claude', 'codex', 'gemini']) {
        const denied = spawnSync('/bin/sh', ['-c', cli], { env: childEnv, encoding: 'utf8', timeout: 5000 })
        assert.equal(denied.error, undefined)
        assert.equal(denied.status, 127)
        assert.match(denied.stderr, /ISOLATED_RUNTIME_CLI_DENIED/u)
        assert.equal(denied.stdout, '')
        assert.equal(fs.existsSync(marker), false)
      }
      // Match the native CLI precedence used by the pinned wrapper. This tests
      // PATH behavior only; the existing author suite exercises the real wrapper.
      const nativeBin = path.join(options.env.HOME, '.local/bin')
      fs.mkdirSync(nativeBin, { recursive: true })
      const fakeCli = path.join(nativeBin, 'claude')
      fs.writeFileSync(fakeCli, '#!/bin/sh\ncase "$1" in\njson) printf \'{"result":"fake native"}\\n\' ;;\ntext) printf \'fake native text\\n\' ;;\n*) exit 2 ;;\nesac\n', { mode: 0o755 })
      for (const [format, output] of [['json', '{"result":"fake native"}\n'], ['text', 'fake native text\n']]) {
        const native = spawnSync('/bin/sh', ['-c', `claude ${format}`], {
          env: { ...childEnv, PATH: `${nativeBin}${path.delimiter}${childEnv.PATH}` }, encoding: 'utf8', timeout: 5000,
        })
        assert.equal(native.error, undefined)
        assert.equal(native.status, 0)
        assert.equal(native.stdout, output)
        assert.equal(native.stderr, '')
        assert.equal(fs.existsSync(marker), false)
      }
      fs.rmSync(path.join(options.env.HOME, '.local'), { recursive: true })
      return { pid: FAKE_PID, status: 0 }
    },
  })
  assert.equal(calls, 2)
  assert.equal(result.exitCode, 0)
  assertClean(f, tempRoot)
})

test('readonly fixture manifest 與七份原件可重驗', t => {
  const f = fixture(t)
  const verified = verifyLauncherFixture(f.repoRoot)
  assert.equal(verified.files.length, 7)
  assert.deepEqual(verified.files.map(file => file.path), LAUNCHER_FILES)
  assert.equal(verified.manifestBytes.length, MANIFEST_PIN.bytes)
  assert.equal(hash(verified.manifestBytes), MANIFEST_PIN.sha256)
  assert.equal(fs.existsSync(path.join(f.repoRoot, 'scripts')), false)
})

for (const key of ['home', 'workspace', 'envFile', 'guardBin']) {
  for (const value of ['', undefined, 'relative/path', '/tmp/../live', '/tmp/\0bad']) {
    test(`child env ${key} ${JSON.stringify(value)} 拒絕`, () => {
      assert.throws(() => isolatedEnvironment(envOptions({ [key]: value })), /ABSOLUTE_PATH_REQUIRED/u)
    })
  }
}

test('child env 沒有 LANG/TZ 時不補 outer keys', () => {
  assert.deepEqual(Object.keys(isolatedEnvironment(envOptions({
    env: { LANG: 42, TZ: undefined, JCV_ANYTHING: 'secret' },
  }))).sort(), [
    'HOME', 'PATH', 'PLAYWRIGHT_BROWSERS_PATH', 'PODCAST_DISABLE_DESKTOP_ALERT', 'PODCAST_DISABLE_TELEGRAM_ALERT',
    'PODCAST_ENV_FILE', 'PODCAST_WORKSPACE_ROOT',
  ].sort())
})

test('WITHOUT env 即使 outer 兩 workspace key 有值仍完全沒有兩 key', () => {
  const childEnv = isolatedEnvironment(envOptions({ withWorkspace: false, workspace: undefined, envFile: undefined,
    env: { PODCAST_WORKSPACE_ROOT: '/real-workspace', PODCAST_ENV_FILE: '/real-env', HOME: '/real-home',
      API_KEY: 'secret', NODE_OPTIONS: '--require secret', MODEL_HANDOFF_IDENTITY_FD: '3', JCV_ROUTE: 'secret' },
  }))
  assert.deepEqual(Object.keys(childEnv).sort(), [
    'HOME', 'PATH', 'PLAYWRIGHT_BROWSERS_PATH', 'PODCAST_DISABLE_DESKTOP_ALERT', 'PODCAST_DISABLE_TELEGRAM_ALERT',
  ].sort())
  assert.equal(Object.hasOwn(childEnv, 'PODCAST_WORKSPACE_ROOT'), false)
  assert.equal(Object.hasOwn(childEnv, 'PODCAST_ENV_FILE'), false)
  assert.equal(childEnv.HOME, '/tmp/home')
})

for (const [label, childResult, expected] of [
  ['nonzero', { status: 7, signal: null }, 7],
  ['signal overrides zero', { status: 0, signal: 'SIGTERM' }, 143],
  ['unknown signal', { status: null, signal: 'UNKNOWN' }, 129],
  ['timeout overrides zero', { status: 0, error: { code: 'ETIMEDOUT' } }, 124],
]) {
  for (const failedGroup of [0, 1]) {
    test(`${label} group ${failedGroup} 不吞成綠、另一組仍跑、清 group 及 temp`, t => {
      const f = fixture(t)
      let tempRoot, calls = 0
      const kills = []
      const result = runIsolatedRuntime({ ...f.options,
        kill: (pid, signal) => { kills.push([pid, signal]); return true },
        runner: (_file, _argv, options) => {
          tempRoot = path.dirname(options.env.HOME)
          assert.equal(options.detached, true)
          return { pid: FAKE_PID, ...(calls++ === failedGroup ? childResult : { status: 0 }) }
        },
      })
      assert.equal(calls, 2)
      assert.equal(result.exitCode, expected)
      assert.notEqual(result.exitCode, 0)
      assert.deepEqual(kills, [[-FAKE_PID, 'SIGKILL'], [-FAKE_PID, 'SIGKILL']])
      assertClean(f, tempRoot)
    })
  }
}

test('timeout group 已不存在 ESRCH 可接受，仍 exit 124', t => {
  const f = fixture(t)
  let tempRoot, calls = 0
  const result = runIsolatedRuntime({ ...f.options,
    runner: (_file, _argv, options) => {
      tempRoot = path.dirname(options.env.HOME)
      return { pid: FAKE_PID, error: { code: 'ETIMEDOUT' }, status: 0 }
    },
    kill: (pid, signal) => {
      calls++
      assert.equal(pid, -FAKE_PID)
      assert.equal(signal, 'SIGKILL')
      throw Object.assign(new Error('already gone'), { code: 'ESRCH' })
    },
  })
  assert.equal(result.exitCode, 124)
  assert.equal(calls, 2)
  assertClean(f, tempRoot)
})

for (const [label, killer] of [
  ['EPERM', () => { throw Object.assign(new Error('private-kill-value'), { code: 'EPERM' }) }],
  ['throw', () => { throw new Error('private-kill-value') }],
  ['false', () => false],
]) {
  test(`group kill ${label} 不聲稱清乾淨、其他組仍跑、main 非零且清 temp`, t => {
    const f = fixture(t)
    let tempRoot, output = '', calls = 0, runs = 0
    const code = main({ ...f.options, argv: [], stderr: { write: text => { output += text } },
      runner: (_file, _argv, options) => {
        runs++
        tempRoot = path.dirname(options.env.HOME)
        return { pid: FAKE_PID, status: 0, error: { code: 'ETIMEDOUT' } }
      },
      kill: (pid, signal) => {
        calls++
        assert.equal(pid, -FAKE_PID)
        assert.equal(signal, 'SIGKILL')
        return killer()
      },
    })
    assert.equal(code, 1)
    assert.equal(calls, 2)
    assert.equal(runs, 2)
    assert.equal(output, 'ISOLATED_RUNTIME_GROUP_CLEANUP_FAILED\n')
    assertClean(f, tempRoot)
  })
}

for (const pid of [undefined, 0, 1, -FAKE_PID, 1.5, NaN]) {
  test(`timeout 不安全 pid ${pid} 不呼叫 kill、不吞綠`, t => {
    const f = fixture(t)
    let tempRoot, calls = 0
    assert.throws(() => runIsolatedRuntime({ ...f.options,
      runner: (_file, _argv, options) => {
        calls++
        tempRoot = path.dirname(options.env.HOME)
        return { pid, status: 0, error: { code: 'ETIMEDOUT' } }
      },
    }), /GROUP_PID/u)
    assert.equal(calls, 2)
    assertClean(f, tempRoot)
  })
}

for (const [label, invoke, issue] of [
  ['throw', () => { throw new Error('private-env-value') }, /private-env-value/u],
  ['spawn error', () => ({ status: 0, error: { code: 'ENOENT', message: 'private-env-value' } }), /CHILD_ERROR/u],
  ['null status', () => ({ status: null, signal: null }), /CHILD_STATUS/u],
  ['missing result', () => undefined, /CHILD_RESULT/u],
  ['out-of-range status', () => ({ status: 256 }), /CHILD_STATUS/u],
]) {
  for (const failedGroup of [0, 1]) {
    test(`${label} group ${failedGroup} 拒絕、其他組仍跑且 finally 清理`, t => {
      const f = fixture(t)
      let tempRoot, calls = 0
      assert.throws(() => runIsolatedRuntime({ ...f.options, runner: (_file, _argv, options) => {
        tempRoot = path.dirname(options.env.HOME)
        return calls++ === failedGroup ? invoke() : { status: 0 }
      } }), issue)
      assert.equal(calls, 2)
      assertClean(f, tempRoot)
    })
  }
}

for (const [label, command] of [
  ['wrong executable', 'python --test podcast/tools/example.test.mjs'],
  ['missing node test', 'node podcast/tools/example.test.mjs'],
  ['empty selection', 'node --test'],
  ['additional flag', `${originalCommand} --test-only`],
  ['flag before test', 'node --watch --test podcast/tools/example.test.mjs'],
  ['shell separator', `${originalCommand}; echo green`],
  ['shell expansion', `${originalCommand} $(echo green)`],
  ['glob', 'node --test podcast/tools/*.test.mjs'],
  ['absolute path', 'node --test /podcast/tools/example.test.mjs'],
  ['Windows absolute', 'node --test C:/podcast/tools/example.test.mjs'],
  ['traversal', 'node --test podcast/tools/../tools/example.test.mjs'],
  ['outside test tree', 'node --test other/example.test.mjs'],
  ['not a test', 'node --test podcast/tools/example.mjs'],
  ['newline', `${originalCommand}\nnode --version`],
  ['missing file', `${originalCommand} podcast/tools/not-present.test.mjs`],
]) {
  test(`core ${label} 在 spawn 前拒絕`, t => {
    const f = fixture(t)
    f.command(command)
    rejectedBeforeChild(f)
  })
}

test('parser 接受純 node --test argv；不自行加入 flag', t => {
  const f = fixture(t)
  assert.deepEqual(parseCoreSelection(originalCommand, f.repoRoot), originalCore)
})

for (const relative of expectedCore) {
  test(`core 缺 ${relative} 不縮 scope、spawn 前拒絕`, t => {
    const f = fixture(t)
    fs.unlinkSync(path.join(f.repoRoot, relative))
    rejectedBeforeChild(f, /ENOENT/u)
  })
}

for (const relative of expectedExtras) {
  test(`明列附加 ${relative} 缺檔，即使仍有 Telegram 候選也在 spawn 前拒絕`, t => {
    const f = fixture(t)
    fs.unlinkSync(path.join(f.repoRoot, relative))
    rejectedBeforeChild(f, /ENOENT/u)
  })
}

for (const relative of LAUNCHER_FILES) {
  for (const mode of ['bytes', 'sha']) {
    test(`launcher ${relative} ${mode} drift 在 spawn 前拒絕`, t => {
      const f = fixture(t)
      const target = path.join(f.repoRoot, FIXTURE_DIR, relative)
      const bytes = fs.readFileSync(target)
      if (mode === 'bytes') fs.appendFileSync(target, '\n')
      else { bytes[0] ^= 1; fs.writeFileSync(target, bytes) }
      rejectedBeforeChild(f, /FIXTURE_DRIFT/u)
    })
  }
  test(`launcher ${relative} 缺檔在 spawn 前拒絕`, t => {
    const f = fixture(t)
    fs.unlinkSync(path.join(f.repoRoot, FIXTURE_DIR, relative))
    rejectedBeforeChild(f, /ENOENT/u)
  })
}

test('同改 script 與 manifest 宣告 SHA 仍被 manifest anchor 擋下', t => {
  const f = fixture(t)
  const target = path.join(f.repoRoot, FIXTURE_DIR, LAUNCHER_FILES[0])
  fs.appendFileSync(target, '\n')
  const bytes = fs.readFileSync(target)
  f.mutateManifest(manifest => { manifest.files[0].sha256 = hash(bytes); manifest.files[0].bytes = bytes.length })
  rejectedBeforeChild(f, /MANIFEST_DRIFT/u)
})

test('manifest 僅 bytes 漂移也不接受', t => {
  const f = fixture(t)
  fs.appendFileSync(f.manifestPath, ' ')
  rejectedBeforeChild(f, /MANIFEST_DRIFT/u)
})

for (const [label, mutate, issue] of [
  ['unknown schema', manifest => { manifest.schema_version = 'readonly-launcher-fixture/v2' }, /MANIFEST_SCHEMA/u],
  ['unknown field', manifest => { manifest.install = true }, /MANIFEST_SHAPE/u],
  ['missing script', manifest => { manifest.files.pop() }, /MANIFEST_SHAPE/u],
  ['duplicate script', manifest => { manifest.files[1] = manifest.files[0] }, /MANIFEST_FILES/u],
  ['unknown script', manifest => { manifest.files[0].path = 'scripts/live-provider.sh' }, /MANIFEST_FILES/u],
  ['invalid bytes', manifest => { manifest.files[0].bytes = -1 }, /MANIFEST_PIN/u],
  ['invalid hash', manifest => { manifest.files[0].sha256 = 'not-a-hash' }, /MANIFEST_PIN/u],
  ['unknown row field', manifest => { manifest.files[0].mode = 'executable' }, /MANIFEST_SHAPE/u],
]) {
  test(`manifest ${label} 在 spawn 前拒絕`, t => {
    const f = fixture(t)
    f.mutateManifest(mutate)
    rejectedBeforeChild(f, issue)
  })
}

for (const illegal of ['/scripts/launch-claude.sh', '../scripts/launch-claude.sh',
  'scripts/../launch-claude.sh', 'scripts/./launch-claude.sh', 'C:/launch-claude.sh',
  'scripts\\launch-claude.sh', 'scripts/launch-claude.sh;echo', 'scripts//launch-claude.sh']) {
  test(`manifest 非法 path ${JSON.stringify(illegal)} 在 spawn 前拒絕`, t => {
    const f = fixture(t)
    f.mutateManifest(manifest => { manifest.files[0].path = illegal })
    rejectedBeforeChild(f, /INVALID_PATH/u)
  })
}

test('manifest malformed JSON 在 spawn 前拒絕', t => {
  const f = fixture(t)
  fs.writeFileSync(f.manifestPath, '{')
  rejectedBeforeChild(f, /MANIFEST_JSON/u)
})

test('package malformed JSON 在 spawn 前拒絕', t => {
  const f = fixture(t)
  f.write('package.json', '{')
  rejectedBeforeChild(f, SyntaxError)
})

for (const relative of ['package.json', `${FIXTURE_DIR}/source-pins.json`,
  ...LAUNCHER_FILES.map(file => `${FIXTURE_DIR}/${file}`), originalCore[0], ...expectedExtras]) {
  test(`symlink file ${relative} 在 spawn 前拒絕`, t => {
    const f = fixture(t)
    const target = path.join(f.repoRoot, relative)
    const outside = path.join(f.root, 'outside-file')
    fs.renameSync(target, outside)
    fs.symlinkSync(outside, target)
    rejectedBeforeChild(f, /SYMLINK/u)
  })
}

for (const relative of [`${FIXTURE_DIR}/scripts/lib`, FIXTURE_DIR, 'podcast/tools/lib']) {
  test(`symlink ancestor ${relative} 在 spawn 前拒絕`, t => {
    const f = fixture(t)
    const target = path.join(f.repoRoot, relative)
    const outside = path.join(f.root, 'outside-directory')
    fs.renameSync(target, outside)
    fs.symlinkSync(outside, target, 'dir')
    rejectedBeforeChild(f, /SYMLINK/u)
  })
}

test('repoRoot symlink 不 fallback 真 workspace', t => {
  const f = fixture(t)
  const link = path.join(f.root, 'repo-link')
  fs.symlinkSync(f.repoRoot, link, 'dir')
  rejectedBeforeChild({ ...f, options: { ...f.options, repoRoot: link } }, /SYMLINK/u)
})

test('tempParent symlink 不建立 temp', t => {
  const f = fixture(t)
  const link = path.join(f.root, 'scratch-link')
  fs.symlinkSync(f.tempParent, link, 'dir')
  rejectedBeforeChild({ ...f, options: { ...f.options, tempParent: link } }, /SYMLINK/u)
})

for (const timeoutMs of [0, -1, Infinity, NaN, 1.5, MAX_TIMEOUT_MS + 1]) {
  test(`非法 timeout ${timeoutMs} 在 spawn 前拒絕`, t => {
    const f = fixture(t)
    rejectedBeforeChild({ ...f, options: { ...f.options, timeoutMs } }, /TIMEOUT/u)
  })
}

test('有限 timeout 傳兩組 child；main 將 child 非零碼交給 npm', t => {
  const f = fixture(t)
  let calls = 0
  const stderr = { write: () => assert.fail('child 原輸出應使用 inherit，不由 main 改寫') }
  const code = main({ ...f.options, argv: [], stderr, timeoutMs: 1234, runner: (_file, _argv, options) => {
    calls++
    assert.equal(options.timeout, 1234)
    return { status: 23 }
  } })
  assert.equal(code, 23)
  assert.equal(calls, 2)
  assert.deepEqual(fs.readdirSync(f.tempParent), [])
})

test('單一 timeout 預算扣除 setup/首組/cleanup，第二組不能重拿全額', t => {
  const f = fixture(t)
  const timeouts = [], kills = []
  let tempRoot
  const result = runIsolatedRuntime({ ...f.options, timeoutMs: 1000,
    now: advancingClock([100, 110, 710, 900]),
    kill: (pid, signal) => { kills.push([pid, signal]); return true },
    runner: (_file, _argv, options) => {
      tempRoot = path.dirname(options.env.HOME)
      timeouts.push(options.timeout)
      return { pid: FAKE_PID, status: timeouts.length === 1 ? 9 : 0 }
    },
  })
  assert.deepEqual(timeouts, [990, 390])
  assert.equal(result.exitCode, 9)
  assert.equal(kills.length, 2)
  assertClean(f, tempRoot)
})

test('首組耗完 deadline，不啟動第二組且整批 timeout，finally 清 temp', t => {
  const f = fixture(t)
  let calls = 0, tempRoot
  const result = runIsolatedRuntime({ ...f.options, timeoutMs: 1000,
    now: advancingClock([0, 0, 1000, 1000]), kill: () => true,
    runner: (_file, _argv, options) => {
      calls++
      tempRoot = path.dirname(options.env.HOME)
      assert.equal(options.timeout, 1000)
      return { pid: FAKE_PID, status: 0 }
    },
  })
  assert.equal(calls, 1)
  assert.equal(result.exitCode, 124)
  assertClean(f, tempRoot)
})

test('兩組都返回 zero 但總 deadline 已耗完，不能假綠', t => {
  const f = fixture(t)
  let calls = 0, tempRoot
  const result = runIsolatedRuntime({ ...f.options, timeoutMs: 1000,
    now: advancingClock([0, 0, 500, 1000]), runner: (_file, _argv, options) => {
      calls++
      tempRoot = path.dirname(options.env.HOME)
      return { status: 0 }
    },
  })
  assert.equal(calls, 2)
  assert.equal(result.exitCode, 124)
  assertClean(f, tempRoot)
})

test('throw 後期限耗完仍 main 非零，不因第二組沒跑而假綠', t => {
  const f = fixture(t)
  let calls = 0, output = '', tempRoot
  const code = main({ ...f.options, argv: [], timeoutMs: 1000,
    now: advancingClock([0, 0, 1000, 1000]), stderr: { write: text => { output += text } },
    runner: (_file, _argv, options) => {
      calls++
      tempRoot = path.dirname(options.env.HOME)
      throw new Error('private-env-value')
    },
  })
  assert.equal(calls, 1)
  assert.equal(code, 1)
  assert.equal(output, 'ISOLATED_RUNTIME_FAILED\n')
  assertClean(f, tempRoot)
})

for (const values of [[NaN], [0, Infinity], [0, -1], [0, 0, -1], [0, 0, 0, NaN]]) {
  test(`無效/倒退 clock ${JSON.stringify(values)} 不吞綠並清 temp`, t => {
    const f = fixture(t)
    assert.throws(() => runIsolatedRuntime({ ...f.options, now: advancingClock(values),
      runner: () => ({ status: 0 }),
    }), /CLOCK/u)
    assert.deepEqual(fs.readdirSync(f.tempParent), [])
  })
}

test('main timeout 保留 124、兩組皆清理', t => {
  const f = fixture(t)
  let kills = 0, calls = 0
  assert.equal(main({ ...f.options, argv: [], stderr: { write: () => assert.fail('不改寫 child 輸出') },
    runner: () => { calls++; return { pid: FAKE_PID, status: 0, error: { code: 'ETIMEDOUT' } } },
    kill: (pid, signal) => {
      kills++
      assert.equal(pid, -FAKE_PID)
      assert.equal(signal, 'SIGKILL')
      return true
    },
  }), 124)
  assert.equal(kills, 2)
  assert.equal(calls, 2)
  assert.deepEqual(fs.readdirSync(f.tempParent), [])
})

test('main throw 非零且 stderr 不印 child 私密例外', t => {
  const f = fixture(t)
  let output = '', tempRoot, calls = 0
  const code = main({ ...f.options, argv: [], stderr: { write: text => { output += text } },
    runner: (_file, _argv, options) => {
      calls++
      tempRoot = path.dirname(options.env.HOME)
      throw new Error('private-env-value')
    },
  })
  assert.equal(code, 1)
  assert.equal(calls, 2)
  assert.equal(output, 'ISOLATED_RUNTIME_FAILED\n')
  assertClean(f, tempRoot)
})

test('main 未知參數不能啟動 child', t => {
  const f = fixture(t)
  let calls = 0
  assert.equal(main({ ...f.options, argv: ['--flow-test'], stderr: { write: () => {} },
    runner: () => { calls++; return { status: 0 } },
  }), 1)
  assert.equal(calls, 0)
  assert.deepEqual(fs.readdirSync(f.tempParent), [])
})

test('import 無 workspace env 仍零副作用，不建 temp、不執行 child', async () => {
  const previous = process.env.PODCAST_WORKSPACE_ROOT
  const mkdtemp = fs.mkdtempSync
  const keysBefore = Object.keys(process.env).sort()
  delete process.env.PODCAST_WORKSPACE_ROOT
  fs.mkdtempSync = () => assert.fail('import 不得建 temp')
  try {
    const imported = await import('./test-isolated-runtime.mjs?import-purity')
    assert.equal(typeof imported.runIsolatedRuntime, 'function')
    assert.equal(process.env.PODCAST_WORKSPACE_ROOT, undefined)
  } finally {
    fs.mkdtempSync = mkdtemp
    if (previous !== undefined) process.env.PODCAST_WORKSPACE_ROOT = previous
    else delete process.env.PODCAST_WORKSPACE_ROOT
  }
  assert.deepEqual(Object.keys(process.env).sort(), keysBefore)
})

// Real historical bytes are test inputs, never canonical episode writes.
test('historical replay verifies pinned originals and materializes only a private root', t => {
  const {manifest,files} = verifyHistoryFixture()
  assert.equal(manifest.files.length, 121)
  assert.equal(files.get('ep62/biaotai-scan.json').length, 14389437)
  assert.equal(hash(files.get('ep62/biaotai-scan.json')), '07792caf8655783aa76e4e4c7c747269cf1b4e18cbb94b16fb8305d8328c5379')
  assert.equal(hash(files.get('baseline/biaotai-formal-provenance.mjs')), '2fd08502845bbe45b33a103d4648e6fb723561dcf2c070694db4c5b48dda9ace')
  const root = createHistoryFixture(t)
  assert.notEqual(root, path.join(DEFAULT_REPO_ROOT, 'podcast'))
  for (const [relative,bytes] of files) assert.deepEqual(fs.readFileSync(path.join(root,relative)), bytes)
  const copy = historicalBytes('ep62/forecast-contracts.json'), before = hash(copy)
  copy[0] ^= 1
  assert.equal(hash(historicalBytes('ep62/forecast-contracts.json')), before)
  assert.equal(fs.existsSync(path.join(root,'data/card-jobs/ep62/friday-reselections.jsonl')), false)
})

for (const kind of ['manifest', 'archive', 'warning', 'reuse', 'symlink']) {
  test(`historical replay ${kind} drift rejects before materialization`, t => {
    const f = fixture(t), fixtureDir = path.join(f.root,'history')
    fs.mkdirSync(fixtureDir)
    for (const name of ['source-pins.json','bytes.json.gz','warning-history.json.gz']) {
      fs.copyFileSync(path.join(DEFAULT_REPO_ROOT,'podcast/tools/fixtures/ep62-history',name),path.join(fixtureDir,name))
    }
    let sourceRepo = DEFAULT_REPO_ROOT
    if (kind === 'manifest') fs.appendFileSync(path.join(fixtureDir,'source-pins.json'),' ')
    if (kind === 'archive') {
      const file=path.join(fixtureDir,'bytes.json.gz'), bytes=fs.readFileSync(file)
      bytes[0]^=1; fs.writeFileSync(file,bytes)
    }
    if (kind === 'warning') fs.appendFileSync(path.join(fixtureDir,'warning-history.json.gz'),' ')
    if (kind === 'symlink') {
      fs.unlinkSync(path.join(fixtureDir,'bytes.json.gz'))
      fs.symlinkSync(path.join(DEFAULT_REPO_ROOT,'podcast/tools/fixtures/ep62-history/bytes.json.gz'),path.join(fixtureDir,'bytes.json.gz'))
    }
    if (kind === 'reuse') {
      sourceRepo=path.join(f.root,'wrong-repo'); fs.mkdirSync(sourceRepo)
      const manifest=JSON.parse(fs.readFileSync(path.join(fixtureDir,'source-pins.json')))
      for (const row of manifest.files.filter(row=>row.reuse)) {
        const dest=path.join(sourceRepo,row.reuse);fs.mkdirSync(path.dirname(dest),{recursive:true})
        fs.copyFileSync(path.join(DEFAULT_REPO_ROOT,row.reuse),dest)
      }
      const reused=manifest.files.find(row=>row.reuse).reuse
      fs.appendFileSync(path.join(sourceRepo,reused),' ')
    }
    assert.throws(()=>(kind==='warning'?verifyWarningHistory:verifyHistoryFixture)({fixtureDir,sourceRepo}),/HISTORY_(MANIFEST_DRIFT|ARCHIVE_DRIFT|BYTES_DRIFT|SYMLINK)/u)
  })
}
