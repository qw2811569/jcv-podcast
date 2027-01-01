import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import {
  HOST_PLIST_SYSTEM_PYTHON_EXCEPTIONS,
  SYSTEM_PYTHON_EXCEPTIONS,
  checkPinnedPython,
} from './check-pinned-python.mjs'
import {
  readPinnedPython,
  resolvePinnedPython,
} from './lib/pinned-python.mjs'

const PINNED_PYTHON_PATH = readPinnedPython()

const TOOLS_DIR = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = path.resolve(TOOLS_DIR, '../..')

function makeTempDir(t, prefix) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  return dir
}

function seedMinimalRepo(root, pinnedPath = PINNED_PYTHON_PATH) {
  const libDir = path.join(root, 'podcast/tools/lib')
  const deployDir = path.join(root, 'deploy')
  fs.mkdirSync(libDir, { recursive: true })
  fs.mkdirSync(deployDir, { recursive: true })
  fs.writeFileSync(
    path.join(libDir, 'pinned-python.json'),
    `${JSON.stringify({
      schema: 'jcv-podcast-pinned-python/v1',
      pinned_python: pinnedPath,
      env_override: 'PODCAST_PYTHON_BIN',
    }, null, 2)}\n`,
  )
}

test('真實 repo 通過 checkPinnedPython', () => {
  const result = checkPinnedPython({ repoRoot: REPO_ROOT })
  assert.equal(result.ok, true, result.violations.join('\n'))
  assert.deepEqual(result.violations, [])
})

test('鎖定路徑只能寫在 pinned-python.json 一處，第二處出現就紅', (t) => {
  const root = makeTempDir(t, 'jp132-single-source-')
  seedMinimalRepo(root)
  const dup = path.join(root, 'podcast/tools/extra.mjs')
  fs.writeFileSync(dup, `export const PY = '${PINNED_PYTHON_PATH}'\n`)
  const res = checkPinnedPython({ repoRoot: root })
  assert.equal(res.ok, false)
  assert.ok(res.violations.some((v) => v.includes('DUPLICATE_PINNED_PATH') && v.includes('podcast/tools/extra.mjs')), res.violations.join('\n'))
})

test('正式排程、設定、腳本、程式出現 Homebrew python 就亮紅（PATH 保留供非 Python 工具不誤報）', (t) => {
  const root = makeTempDir(t, 'jp132-homebrew-')
  seedMinimalRepo(root)
  const plistDir = makeTempDir(t, 'jp132-plists-')
  const hostCfg = path.join(root, 'host-config.json')
  const laneSh = path.join(root, 'jcv-podcast-lane.sh')

  fs.writeFileSync(path.join(root, 'podcast/tools/bad.mjs'), "spawnSync('/opt/homebrew/bin/python3', ['x.py'])\n")
  fs.writeFileSync(path.join(root, 'podcast/tools/bad.py'), "cmd = ['/opt/homebrew/opt/python@3.14/bin/python3.14', 'x.py']\n")
  fs.writeFileSync(path.join(root, 'podcast/tools/bad.sh'), '/opt/homebrew/bin/python3 x.py\n')
  fs.writeFileSync(path.join(root, 'podcast/tools/ok-path.sh'), 'export PATH="/opt/homebrew/bin:/usr/bin:/bin"\n')
  fs.writeFileSync(path.join(root, 'deploy/bad.json'), '{"python_binary":"/usr/local/bin/python3"}\n')
  fs.writeFileSync(path.join(plistDir, 'local.jcv.podcast.test.plist'), '<plist><dict><array><string>/opt/homebrew/bin/python3</string></array></dict></plist>\n')
  fs.writeFileSync(hostCfg, '{"python_binary":"/opt/homebrew/bin/python3"}\n')
  fs.writeFileSync(laneSh, '#!/bin/bash\n/opt/homebrew/bin/python3 run.py\n')

  const res = checkPinnedPython({
    repoRoot: root,
    plistDir,
    hostConfigPath: hostCfg,
    laneScriptPath: laneSh,
  })
  assert.equal(res.ok, false)
  for (const label of ['bad.mjs', 'bad.py', 'bad.sh', 'bad.json', 'local.jcv.podcast.test.plist', 'host-config.json', 'jcv-podcast-lane.sh']) {
    assert.ok(res.violations.some((v) => v.includes(label)), `expected violation for ${label}, got:\n${res.violations.join('\n')}`)
  }
  assert.equal(res.violations.some((v) => v.includes('ok-path.sh')), false, res.violations.join('\n'))
})

test('正式程式與 plist 出現裸 python3 呼叫就亮紅', (t) => {
  const root = makeTempDir(t, 'jp132-bare-')
  seedMinimalRepo(root)
  const plistDir = makeTempDir(t, 'jp132-bare-plists-')

  fs.writeFileSync(path.join(root, 'podcast/tools/bare.mjs'), "spawnSync('python3', ['x.py'])\n")
  fs.writeFileSync(path.join(root, 'podcast/tools/bare-opt.mjs'), "export function f({ pythonBin = 'python3' } = {}) { return pythonBin }\n")
  fs.writeFileSync(path.join(root, 'podcast/tools/bare.py'), "subprocess.run(['python3', 'x.py'])\n")
  fs.writeFileSync(path.join(plistDir, 'local.jcv.podcast.bare.plist'), '<plist><dict><array><string>python3</string></array></dict></plist>\n')

  const res = checkPinnedPython({ repoRoot: root, plistDir })
  assert.equal(res.ok, false)
  for (const label of ['bare.mjs', 'bare-opt.mjs', 'bare.py', 'local.jcv.podcast.bare.plist']) {
    assert.ok(res.violations.some((v) => v.includes(label)), `expected violation for ${label}, got:\n${res.violations.join('\n')}`)
  }
})

test('系統 /usr/bin/python3 例外清單有原因才放行，未登記的 plist 或設定檔會亮紅', (t) => {
  for (const [key, meta] of Object.entries(HOST_PLIST_SYSTEM_PYTHON_EXCEPTIONS)) {
    assert.ok(typeof meta.reason === 'string' && meta.reason.trim().length > 0, `${key} 缺例外原因`)
  }
  for (const [key, meta] of Object.entries(SYSTEM_PYTHON_EXCEPTIONS)) {
    assert.ok(typeof meta.reason === 'string' && meta.reason.trim().length > 0, `${key} 缺例外原因`)
  }
  assert.ok('com.jiucai.mac-disk-watch.plist' in HOST_PLIST_SYSTEM_PYTHON_EXCEPTIONS)
  assert.ok('local.jcv.prod-watch-deadman.plist' in HOST_PLIST_SYSTEM_PYTHON_EXCEPTIONS)
  assert.ok('deploy/cd.json' in SYSTEM_PYTHON_EXCEPTIONS)

  const root = makeTempDir(t, 'jp132-sys-exc-')
  seedMinimalRepo(root)
  const plistDir = makeTempDir(t, 'jp132-sys-plists-')

  fs.writeFileSync(path.join(root, 'deploy/cd.json'), '["/usr/bin/python3", "-I", "-B"]\n')
  fs.writeFileSync(path.join(plistDir, 'com.jiucai.mac-disk-watch.plist'), '<plist><string>/usr/bin/python3</string></plist>\n')
  fs.writeFileSync(path.join(plistDir, 'local.jcv.prod-watch-deadman.plist'), '<plist><string>/usr/bin/python3</string></plist>\n')

  const okRes = checkPinnedPython({ repoRoot: root, plistDir })
  assert.equal(okRes.ok, true, okRes.violations.join('\n'))

  fs.writeFileSync(path.join(plistDir, 'local.jcv.podcast.unlisted.plist'), '<plist><string>/usr/bin/python3</string></plist>\n')
  fs.writeFileSync(path.join(root, 'deploy/unlisted.json'), '{"python":"/usr/bin/python3"}\n')

  const badRes = checkPinnedPython({ repoRoot: root, plistDir })
  assert.equal(badRes.ok, false)
  assert.ok(badRes.violations.some((v) => v.includes('local.jcv.podcast.unlisted.plist')), badRes.violations.join('\n'))
  assert.ok(badRes.violations.some((v) => v.includes('deploy/unlisted.json')), badRes.violations.join('\n'))
})

test('resolvePinnedPython 找不到鎖定 Python 就停並通知，不退回 Homebrew 或 PATH', (t) => {
  const scratch = makeTempDir(t, 'jp132-resolve-')
  const fakeMissing = path.join(scratch, 'does-not-exist-python3.14')
  const fakeExec = path.join(scratch, 'fake-python')
  fs.writeFileSync(fakeExec, '#!/bin/sh\nexit 0\n', { mode: 0o755 })

  const alerts = []
  const chunks = []
  const stderr = { write: (s) => chunks.push(String(s)) }

  assert.throws(
    () => resolvePinnedPython({
      pythonBin: fakeMissing,
      env: {},
      podcastDir: scratch,
      notify: (payload) => alerts.push(payload),
      stderr,
    }),
    (err) => err.code === 'PINNED_PYTHON_MISSING' && err.message.includes(fakeMissing),
  )
  assert.equal(alerts.length, 1)
  assert.ok(alerts[0].body.includes('不退回 Homebrew'))
  assert.ok(chunks.join('').includes('PINNED_PYTHON_MISSING'))

  // Also works with PODCAST_DISABLE_TELEGRAM_ALERT=1 and without it (no telegram config in scratch).
  for (const disableFlag of ['1', undefined]) {
    const env = disableFlag === undefined ? {} : { PODCAST_DISABLE_TELEGRAM_ALERT: disableFlag }
    const gotAlerts = []
    assert.throws(
      () => resolvePinnedPython({
        pythonBin: fakeMissing,
        env,
        podcastDir: scratch,
        notify: (payload) => gotAlerts.push(payload),
        stderr: { write: () => {} },
      }),
      (err) => err.code === 'PINNED_PYTHON_MISSING',
    )
    assert.equal(gotAlerts.length, 1)
  }

  // Env override works when executable, and fails closed when missing.
  assert.equal(resolvePinnedPython({ env: { PODCAST_PYTHON_BIN: fakeExec }, podcastDir: scratch, notify: false }), fakeExec)
  assert.throws(
    () => resolvePinnedPython({ env: { PODCAST_PYTHON_BIN: fakeMissing }, podcastDir: scratch, notify: false, stderr: { write: () => {} } }),
    (err) => err.code === 'PINNED_PYTHON_MISSING',
  )
})

test('主機 plist 掃描只看 podcast 排程，忽略其他專案排程', (t) => {
  const root = makeTempDir(t, 'jp132-scope-repo-')
  seedMinimalRepo(root)
  const plistDir = makeTempDir(t, 'jp132-scope-plists-')

  // Other projects must be ignored even if they reference Homebrew or system Python.
  for (const name of ['com.jcv.live-edit.sync.plist', 'com.q002.worker.plist', 'local.jcv.other.plist', 'tw.jcv.helper.plist']) {
    fs.writeFileSync(path.join(plistDir, name), '<plist><string>/opt/homebrew/bin/python3</string></plist>\n')
  }
  const okRes = checkPinnedPython({ repoRoot: root, plistDir })
  assert.equal(okRes.ok, true, okRes.violations.join('\n'))

  // Podcast plists are scanned.
  for (const name of ['jcv-podcast-drive-feed.plist', 'com.jcv.podcast.test.plist', 'local.jcv.podcast.test.plist', 'com.jiucai.podcast.test.plist']) {
    fs.writeFileSync(path.join(plistDir, name), '<plist><string>/opt/homebrew/bin/python3</string></plist>\n')
  }
  const badRes = checkPinnedPython({ repoRoot: root, plistDir })
  assert.equal(badRes.ok, false)
  for (const name of ['jcv-podcast-drive-feed.plist', 'com.jcv.podcast.test.plist', 'local.jcv.podcast.test.plist', 'com.jiucai.podcast.test.plist']) {
    assert.ok(badRes.violations.some((v) => v.includes(name)), `expected ${name} in:\n${badRes.violations.join('\n')}`)
  }
  for (const name of ['com.jcv.live-edit.sync.plist', 'com.q002.worker.plist', 'local.jcv.other.plist', 'tw.jcv.helper.plist']) {
    assert.equal(badRes.violations.some((v) => v.includes(name)), false, `unexpected ${name} in:\n${badRes.violations.join('\n')}`)
  }
})

test('外部 plist 與主機設定寫鎖定路徑不報重複，路徑不一致才報錯', (t) => {
  const root = makeTempDir(t, 'jp132-ext-match-')
  seedMinimalRepo(root)
  const plistDir = makeTempDir(t, 'jp132-ext-plists-')
  const hostCfg = path.join(root, 'host-config.json')
  const wrongVersion = '/Volumes/JCV-Projects/runtime/_toolchains/python-3.13.9/bin/python3.13'

  fs.writeFileSync(path.join(plistDir, 'jcv-podcast-drive-feed.plist'), `<plist><string>${PINNED_PYTHON_PATH}</string></plist>\n`)
  fs.writeFileSync(hostCfg, JSON.stringify({ python_binary: PINNED_PYTHON_PATH }))
  const okRes = checkPinnedPython({ repoRoot: root, plistDir, hostConfigPath: hostCfg })
  assert.equal(okRes.ok, true, okRes.violations.join('\n'))

  fs.writeFileSync(path.join(plistDir, 'jcv-podcast-weekly-market.plist'), `<plist><string>${wrongVersion}</string></plist>\n`)
  fs.writeFileSync(hostCfg, JSON.stringify({ python_binary: wrongVersion }))
  const badRes = checkPinnedPython({ repoRoot: root, plistDir, hostConfigPath: hostCfg })
  assert.equal(badRes.ok, false)
  assert.ok(
    badRes.violations.some((v) => v.includes('MISMATCHED_PINNED_PYTHON') && v.includes('jcv-podcast-weekly-market.plist')),
    badRes.violations.join('\n'),
  )
  assert.ok(
    badRes.violations.some((v) => v.includes('MISMATCHED_PINNED_PYTHON') && v.includes('host-config.json')),
    badRes.violations.join('\n'),
  )
})

test('lane script 保留 PATH 裡的 /opt/homebrew/bin 不算錯，叫 python3 或 Homebrew python 才亮紅', (t) => {
  const root = makeTempDir(t, 'jp132-lane-')
  seedMinimalRepo(root)
  const laneSh = path.join(root, 'jcv-podcast-lane.sh')

  fs.writeFileSync(
    laneSh,
    [
      '#!/bin/bash',
      'export PATH="/opt/homebrew/bin:/usr/bin:/bin"',
      'PINNED_PY="$("$NODE_BIN" -e "console.log(require(\\"$ROOT/podcast/tools/lib/pinned-python.json\\").pinned_python)")"',
      '"$PINNED_PY" run.py',
      '',
    ].join('\n'),
  )
  const okRes = checkPinnedPython({ repoRoot: root, laneScriptPath: laneSh })
  assert.equal(okRes.ok, true, okRes.violations.join('\n'))

  fs.writeFileSync(laneSh, '#!/bin/bash\nexport PATH="/opt/homebrew/bin:/usr/bin:/bin"\npython3 run.py\n')
  const bareRes = checkPinnedPython({ repoRoot: root, laneScriptPath: laneSh })
  assert.equal(bareRes.ok, false)
  assert.ok(bareRes.violations.some((v) => v.includes('BARE_PYTHON') && v.includes('jcv-podcast-lane.sh')), bareRes.violations.join('\n'))

  fs.writeFileSync(laneSh, '#!/bin/bash\nexport PATH="/opt/homebrew/bin:/usr/bin:/bin"\n/opt/homebrew/bin/python3 run.py\n')
  const brewRes = checkPinnedPython({ repoRoot: root, laneScriptPath: laneSh })
  assert.equal(brewRes.ok, false)
  assert.ok(brewRes.violations.some((v) => v.includes('HOMEBREW_PYTHON') && v.includes('jcv-podcast-lane.sh')), brewRes.violations.join('\n'))
})

test('共用案例：JS resolvePinnedPython 與 Python 行為完全一致（不去空白、不補全）', (t) => {
  const scratch = makeTempDir(t, 'jp132-cases-')
  const fakeExec = path.join(scratch, 'fake-python3.14')
  const fakeMissing = path.join(scratch, 'no-such-python3.14')
  const fakeNonExec = path.join(scratch, 'non-exec-python')
  fs.writeFileSync(fakeExec, '#!/bin/sh\nexit 0\n', { mode: 0o755 })
  fs.writeFileSync(fakeNonExec, '#!/bin/sh\nexit 0\n', { mode: 0o644 })

  const sub = (s) => s
    .replaceAll('<EXEC>', fakeExec)
    .replaceAll('<MISSING>', fakeMissing)
    .replaceAll('<NONEXEC>', fakeNonExec)

  const cases = JSON.parse(fs.readFileSync(path.join(TOOLS_DIR, 'lib/pinned-python-cases.json'), 'utf8'))
  for (const c of cases) {
    const cfgPath = path.join(scratch, `cfg-${c.name}.json`)
    fs.writeFileSync(cfgPath, JSON.stringify({ pinned_python: sub(c.pinned_python) }))
    const env = Object.fromEntries(Object.entries(c.env || {}).map(([k, v]) => [k, sub(v)]))
    if (c.expect_ok) {
      assert.equal(
        resolvePinnedPython({ configPath: cfgPath, env, notify: false }),
        sub(c.expect_path),
        `case ${c.name}`,
      )
    } else {
      assert.throws(
        () => resolvePinnedPython({ configPath: cfgPath, env, notify: false, stderr: { write: () => {} } }),
        (err) => err.code === c.expect_code,
        `case ${c.name}`,
      )
    }
  }
})

test('主機路徑有指定卻不存在時必亮紅，不得安靜回 ok', (t) => {
  const root = makeTempDir(t, 'jp132-missing-host-')
  seedMinimalRepo(root)
  const missingDir = path.join(root, 'no-such-plists')
  const missingCfg = path.join(root, 'no-such-host-config.json')
  const missingLane = path.join(root, 'no-such-lane.sh')

  const res = checkPinnedPython({
    repoRoot: root,
    plistDir: missingDir,
    hostConfigPath: missingCfg,
    laneScriptPath: missingLane,
  })
  assert.equal(res.ok, false)
  for (const flag of ['--plist-dir', '--host-config', '--lane-script']) {
    assert.ok(
      res.violations.some((v) => v.includes('MISSING_HOST_PATH') && v.includes(flag)),
      `expected MISSING_HOST_PATH for ${flag}, got:\n${res.violations.join('\n')}`,
    )
  }
})

test('牙齒測試：還原四支已修程式為裸 python3 時 checkPinnedPython 全部抓到', (t) => {
  const root = makeTempDir(t, 'jp132-teeth-')
  seedMinimalRepo(root)
  fs.mkdirSync(path.join(root, 'podcast/tools/lib'), { recursive: true })
  fs.writeFileSync(path.join(root, 'podcast/tools/lib/post-transcript-voice.mjs'), "spawnSync('python3', ['x.py'])\n")
  fs.writeFileSync(path.join(root, 'podcast/tools/run-podcast-author-job.mjs'), "spawnSync('python3', ['y.py'])\n")
  fs.writeFileSync(path.join(root, 'podcast/tools/run-cowork-handoff.mjs'), "const bin = flag ? 'python3' : process.execPath\n")
  fs.writeFileSync(path.join(root, 'podcast/tools/check-card-source-alignment.mjs'), "execFileSync(\n  'python3',\n  ['-c', py],\n)\n")

  const res = checkPinnedPython({ repoRoot: root })
  assert.equal(res.ok, false)
  for (const rel of [
    'podcast/tools/lib/post-transcript-voice.mjs',
    'podcast/tools/run-podcast-author-job.mjs',
    'podcast/tools/run-cowork-handoff.mjs',
    'podcast/tools/check-card-source-alignment.mjs',
  ]) {
    assert.ok(
      res.violations.some((v) => v.includes('BARE_PYTHON') && v.includes(rel)),
      `expected BARE_PYTHON for ${rel}, got:\n${res.violations.join('\n')}`,
    )
  }
})

test('pinned-python.mjs 直接執行 CLI：有效印路徑通知0次、失敗通知1次且有覆寫時不讀設定檔', (t) => {
  const scratch = makeTempDir(t, 'jp132-cli-')
  const fakePodcast = path.join(scratch, 'podcast')
  const fakeLib = path.join(fakePodcast, 'tools/lib')
  const fakeExec = path.join(scratch, 'fake-python3.14')
  const fakeMissing = path.join(scratch, 'no-such-python3.14')
  const alertLog = path.join(scratch, 'alerts.jsonl')
  fs.mkdirSync(fakeLib, { recursive: true })
  fs.writeFileSync(fakeExec, '#!/bin/sh\nexit 0\n', { mode: 0o755 })
  const cli = path.join(fakeLib, 'pinned-python.mjs')
  fs.copyFileSync(path.join(TOOLS_DIR, 'lib/pinned-python.mjs'), cli)
  const cfgPath = path.join(fakeLib, 'pinned-python.json')
  fs.writeFileSync(cfgPath, JSON.stringify({ pinned_python: fakeMissing }) + '\n')
  fs.writeFileSync(
    path.join(fakePodcast, 'tools/send-ops-alert.mjs'),
    `import fs from 'node:fs'\nfs.appendFileSync(${JSON.stringify(alertLog)}, JSON.stringify(process.argv.slice(2)) + '\\n')\n`,
  )

  const readAlerts = () => (fs.existsSync(alertLog) ? fs.readFileSync(alertLog, 'utf8').trim().split('\n').filter(Boolean) : [])
  const baseEnv = { ...process.env }
  delete baseEnv.PODCAST_PYTHON_BIN
  delete baseEnv.PODCAST_DISABLE_TELEGRAM_ALERT

  const runCli = (extraEnv = {}) => spawnSync(process.execPath, [cli], {
    encoding: 'utf8',
    env: { ...baseEnv, ...extraEnv },
  })

  // 成功：通知 0 次
  const ok = runCli({ PODCAST_PYTHON_BIN: fakeExec })
  assert.equal(ok.status, 0, ok.stderr)
  assert.equal(ok.stdout, `${fakeExec}\n`)
  assert.equal(readAlerts().length, 0)

  // 失敗 A：PODCAST_PYTHON_BIN="" -> 通知 1 次
  const emptyRes = runCli({ PODCAST_PYTHON_BIN: '' })
  assert.equal(emptyRes.status, 1)
  assert.match(emptyRes.stderr, /PINNED_PYTHON_MISSING/)
  assert.equal(readAlerts().length, 1)

  // 失敗 B：未設 env，讀到不存在的鎖定路徑 -> 通知 1 次
  const missingRes = runCli()
  assert.equal(missingRes.status, 1)
  assert.match(missingRes.stderr, /PINNED_PYTHON_MISSING/)
  assert.equal(readAlerts().length, 2)

  // 刪掉 pinned-python.json 驗證懶讀：有 env 仍成功（0 次新通知）；沒 env 則停（+1 次通知）
  fs.unlinkSync(cfgPath)
  const okNoCfg = runCli({ PODCAST_PYTHON_BIN: fakeExec })
  assert.equal(okNoCfg.status, 0, okNoCfg.stderr)
  assert.equal(okNoCfg.stdout, `${fakeExec}\n`)
  assert.equal(readAlerts().length, 2)

  const failNoCfg = runCli()
  assert.equal(failNoCfg.status, 1)
  assert.match(failNoCfg.stderr, /PINNED_PYTHON_MISSING/)
  assert.equal(readAlerts().length, 3)
})

test('正式程式禁止關閉或放寬 TLS 憑證檢查（四種寫法全抓到，正向檢查不誤報）', (t) => {
  const root = makeTempDir(t, 'jp132-tls-guard-')
  seedMinimalRepo(root)
  const cases = [
    ['cert_none.py', 'ctx.verify_mode = ssl.CERT_NONE\n'],
    ['unverified.py', 'ctx = ssl._create_unverified_context()\n'],
    ['no_hostname.py', 'ctx.check_hostname = False\n'],
    ['clear_strict.py', 'ctx.verify_flags &= ~ssl.VERIFY_X509_STRICT\n'],
  ]
  for (const [name, code] of cases) fs.writeFileSync(path.join(root, 'podcast/tools', name), code)
  fs.writeFileSync(path.join(root, 'podcast/tools/strict_ok.py'), 'ok = bool(ctx.verify_flags & ssl.VERIFY_X509_STRICT)\n')

  const res = checkPinnedPython({ repoRoot: root })
  assert.equal(res.ok, false)
  for (const [name] of cases) {
    assert.ok(res.violations.some((v) => v.includes('TLS_WEAKENED') && v.includes(name)), `${name}: ${res.violations.join('\n')}`)
  }
  assert.equal(res.violations.some((v) => v.includes('strict_ok.py')), false, res.violations.join('\n'))
})
