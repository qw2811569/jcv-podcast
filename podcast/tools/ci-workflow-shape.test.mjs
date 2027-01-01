// P3 split-repo contract. The fast hosted/self-hosted lane is deliberately a
// subset; full Node/Python and tracked-state commands remain separate gates.
import assert from 'node:assert/strict'
import { readFileSync, existsSync, readdirSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import os from 'node:os'
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const readWorkflow = () => readFileSync(path.join(repoRoot, '.github/workflows/podcast-ci.yml'), 'utf8')
const pkg = JSON.parse(readFileSync(path.join(repoRoot, 'package.json'), 'utf8'))
const ALWAYS = "if: ${{ !cancelled() && steps.scope.outputs.full_fast == 'true' }}"
// Explicit witnesses for every existing fast gate, not a list derived from the
// workflow under test. A removed command must fail even when its step survives.
const requiredFast = [
  'python3 podcast/tools/check-desktop-writer-sources.py',
  'python3 podcast/tools/check-desktop-writer-sources.test.py',
  'python3 podcast/skills/research-reports/common/scripts/test_offline_render.py',
  'python3 podcast/skills/research-reports/test_package.py',
  'python3 podcast/tools/dev-channel-tools.test.py',
  'python3 podcast/tools/dev-channel-weekly.test.py',
  'python3 podcast/tools/verify-drive-binary.test.py',
  'python3 podcast/tools/build-ambush-data-holidays.test.py',
  'python3 podcast/tools/build-ambush-data.test.py JP125PythonCutoverTest',
  'node --test podcast/tools/research-mainline-writer-picks.test.mjs',
  'npm run -s test:ci',
  'node scripts/ci/typecheck/run-typecheck.mjs',
  'node --test podcast/tools/check-predicate-parity.test.mjs',
  'python3 scripts/ci/check_python_compile.py --target 3.9',
  'python3 scripts/ci/check_python_compile.py --target 3.14',
  'test_backtest_biaotai_q34 test_biaotai_issued_shares_mutation',
  'test_drive_receive_runtime',
  'test_scan_biaotai_quadrants test_scan_biaotai_returns',
  'python3 podcast/tools/runtime-manifest.test.py',
  'python3 deploy/cd/test_release.py -v',
  'python3 deploy/prod-controller/test_controller.py',
  'python3 podcast/tools/postrecord-drive.test.py',
  'podcast/tools/lib/friday-release-route.test.mjs podcast/tools/lib/drive-session/card-materials.test.mjs',
  'python3 -m unittest discover -s podcast/tests -p test_g15_app_raw.py',
  'python3 podcast/tools/formal-reader.test.py',
  'podcast/tools/owner-ruled-card.test.mjs podcast/tools/mark-published.test.mjs',
  "--test-name-pattern='R075' podcast/tools/freeze-published-calls.test.mjs",
  "--test-name-pattern='Claude app writer|invalid recording writer'",
  'podcast/tools/run-podcast-author-job.test.mjs',
  'podcast/tools/run-podcast-delivery-job.test.mjs',
  'podcast/tools/drive-candidate-delivery.test.mjs podcast/tools/drive-candidate-diagnostics.test.mjs',
  'podcast/tools/diagnose-emergency-candidate.test.mjs podcast/tools/check-emergency-recording-ready.test.mjs',
  'podcast/tools/lib/official-vm-transport.test.mjs podcast/tools/official-transport-integration.test.mjs',
  'node --test podcast/tools/drive-session.test.mjs',
  'python3 podcast/tools/wait-drive-session.test.py',
  'python3 podcast/tools/receive-drive-drafts.test.py',
  'python3 podcast/tools/discover-drive-deliveries.test.py',
  'python3 podcast/tools/drive-cycle.test.py',
  'python3 podcast/tools/drive-batch-receipt.test.py',
  'python3 podcast/tools/install-drive-feed.test.py',
  'node --test podcast/tools/jp37-path1-input-tolerance.test.mjs podcast/tools/jp37-path3-delivery.test.mjs podcast/tools/jp37-input-tolerance-e2e.test.mjs',
  'python3 podcast/tools/jp37-path1-sync-registry.test.py',
  'python3 podcast/tools/jp37-path3-input-tolerance.test.py',
  "python3 -m unittest discover -s scripts/ci -p 'test_*.py'",
  'python3 scripts/ci/run_test_inventory.py check',
  'podcast/tools/ci-workflow-shape.test.mjs podcast/tools/dependency-contract.test.mjs',
  'podcast/tools/lib/previous-friday.test.mjs',
  'podcast/tools/test-isolated-runtime.test.mjs',
  'podcast/tools/export-scorecard-source.test.mjs',
  'podcast/tools/lane-health-watch.test.mjs',
  'node --test podcast/tools/check-market-pack-twse-flow-estimate.test.mjs',
  'podcast/tools/jp104-postclose-twse-flow-warning.test.mjs',
  'podcast/tools/jp104-wednesday-projection-warning.test.mjs',
  'podcast/tools/jp37-207-twse-bfi-adopted.test.mjs',
  'node --test --test-name-pattern="JP-104" podcast/tools/build-cowork-brief.test.mjs',
  'node --test podcast/tools/jp32-brief-source-policy-dedupe.test.mjs',
  'node --test --test-name-pattern="JP-32" podcast/tools/build-cowork-brief.test.mjs',
  'node --test --test-name-pattern="必要輸入缺檔" podcast/tools/check-cowork-brief.test.mjs',
  'node --test --test-name-pattern="JP-31" podcast/tools/prepare-industry-map-week.test.mjs',
]

function job(src, name) {
  const match = src.match(new RegExp(`^  ${name}:\\n([\\s\\S]*?)(?=^  [\\w-]+:\\n|$(?![\\s\\S]))`, 'm'))
  assert.ok(match, `找不到 ${name} job`)
  return match[1]
}
function steps(src) {
  return src.split(/\n(?= {6}- )/u).slice(1)
}
function assertGate(block, label) {
  const conditions = block.split('\n').filter(line => /^\s*(?:-\s*)?if:/u.test(line)).map(line => line.trim().replace(/^-\s*/u, ''))
  assert.deepEqual(conditions, [ALWAYS], `${label} 必須在前 gate 紅燈後照跑`)
  assert.doesNotMatch(block, /continue-on-error/u, `${label} 不得降級`)
}
function assertFast(src) {
  const fast = job(src, 'fast')
  assert.doesNotMatch(fast.split('    steps:')[0], /continue-on-error/mu)
  for (const command of requiredFast) {
    const block = steps(fast).find(step => step.includes(command))
    assert.ok(block, `fast 少了 ${command}`)
    assertGate(block, command)
  }
}
function assertTriggers(src) {
  const pr = src.match(/^  pull_request:\n([\s\S]*?)(?=^  \w|^[a-z]|$(?![\s\S]))/m)?.[1]
  assert.ok(pr, '缺 pull_request 觸發')
  assert.doesNotMatch(pr, /^\s*branches(?:-ignore)?:/mu, 'stacked PR 不得過濾 base')
  assert.doesNotMatch(pr, /paths(?:-ignore)?:/u, '文件 PR 仍須回報 fast 語法檢查')
  for (const event of ['synchronize', 'labeled', 'ready_for_review']) assert.ok(pr.includes(event), event)
}

function assertFastPython39Runner(src) {
  const fast = job(src, 'fast')
  if (/python-version:\s*['"]?3\.9['"]?\b/u.test(fast)) {
    const header = fast.split('    steps:')[0]
    const runsOn = header.match(/^    runs-on:.*$/mu)?.[0] ?? ''
    assert.ok(runsOn, 'fast 缺少 runs-on 設定')
    assert.doesNotMatch(runsOn, /\bubuntu-latest\b/u, 'fast 使用 Python 3.9 時不得使用 ubuntu-latest（26.04 無 3.9 建置）')
    assert.match(runsOn, /\bubuntu-24\.04\b/u, 'fast 使用 Python 3.9 時須釘住 ubuntu-24.04')
  }
}

test('CI 存在：P3 workflow 是 podcast-ci.yml', () => assert.doesNotThrow(readWorkflow))
test('fast 使用 Python 3.9 時不得用 ubuntu-latest，須釘住 ubuntu-24.04', () => {
  const src = readWorkflow()
  assertFastPython39Runner(src)
  assert.throws(() => assertFastPython39Runner(src.replace("'ubuntu-24.04'", "'ubuntu-latest'")))
})
for (const name of ['fast', 'tests-rest', 'tests-local', 'app-python313']) {
  test(`${name} 保留 20 分鐘，容納自架 runner 共用 CPU 與冷啟動安裝`, () => {
    const header = job(readWorkflow(), name).split('    steps:')[0]
    assert.match(header, /^    timeout-minutes: 20$/mu, `${name} 時限須為 20 分鐘，不能退回 hosted 時代的 6 分鐘`)
  })
}
test('pull_request 包含 release/stacked PR，契約檔及依賴變動必觸發', () => {
  const src = readWorkflow()
  assertTriggers(src)
  assert.throws(() => assertTriggers(src.replace('  pull_request:\n', '  pull_request:\n    branches: [main]\n')))
})
test('fast 的每個 required gate 都在且不降級；前 gate 失敗不跳過後 gate', () => {
  const src = readWorkflow()
  assertFast(src)
  for (const command of requiredFast) assert.throws(() => assertFast(src.replaceAll(command, 'REMOVED_GATE')), command)
  assert.throws(() => assertFast(src.replace(ALWAYS, 'if: false')))
  assert.throws(() => assertFast(src.replace(ALWAYS, `${ALWAYS}\n        continue-on-error: true`)))
})
test('fast 保留非零覆蓋 witness 與完整的 fast/full 區分', () => {
  const src = job(readWorkflow(), 'fast')
  assert.ok(src.includes('測試檔數量不得為零'))
  assert.doesNotMatch(src, /run: npm test\b/u)
  const fastFiles = pkg.scripts['test:ci'].trim().split(/\s+/u).slice(2)
  assert.ok(fastFiles.length > 0)
  for (const file of fastFiles) assert.ok(existsSync(path.join(repoRoot, file)), file)
  assert.ok(pkg.scripts.test.includes('npm run test:node'))
  assert.ok(pkg.scripts.test.includes('npm run test:python'))
  assert.match(pkg.scripts['test:node'], /podcast\/tools\/lib\/\*\.test\.mjs podcast\/tools\/\*\.test\.mjs/u)
  assert.match(pkg.scripts['test:python'], /unittest discover -s podcast\/tests/u)
  assert.ok(readdirSync(path.join(repoRoot, 'podcast/tools')).filter(file => file.endsWith('.test.mjs')).length > fastFiles.length)
})
test('P3 tracked-state commands 保留；不把舊 verify:research 指令移植到拆分後 P3', () => {
  for (const [script, command] of [
    ['check:strategy-issuance-registration', 'node podcast/tools/check-strategy-issuance-registration.mjs'],
    ['check:research-mainline-strategy', 'node podcast/tools/check-research-mainline-strategy.mjs --all'],
  ]) {
    assert.equal(pkg.scripts[script], command)
    assert.ok(existsSync(path.join(repoRoot, command.split(' ')[1])))
  }
  assert.ok(existsSync(path.join(repoRoot, 'podcast/產業地圖/research/sector-relay-top3/verify-research.mjs')))
})
test('tests-rest 與 tests-local 與 fast 平行跑完整測試名單並安裝必要相依', () => {
  const src = readWorkflow()
  const rest = job(src, 'tests-rest')
  const local = job(src, 'tests-local')
  for (const [name, block, runCmd] of [
    ['tests-rest', rest, 'python3 scripts/ci/run_test_inventory.py run rest ${{ matrix.shard }} 2'],
    ['tests-local', local, 'python3 scripts/ci/run_test_inventory.py run local 1 1'],
  ]) {
    const header = block.split('    steps:')[0]
    assert.doesNotMatch(header, /^\s*needs:/mu, `${name} 不得等待 fast`)
    assert.doesNotMatch(block, /continue-on-error/u, `${name} 不得降級`)
    assert.ok(block.includes('npm ci --ignore-scripts --no-audit --no-fund'), `${name} 缺 npm ci`)
    assert.ok(block.includes('playwright install chromium'), `${name} 缺 Chromium`)
    assert.ok(block.includes('ffmpeg') && block.includes('zsh') && block.includes('python3-pil'), `${name} 缺 ffmpeg/zsh/python3-pil`)
    assert.ok(block.includes("/usr/bin/python3 -c 'import PIL'"), `${name} 缺 PIL 檢查`)
    assert.ok(block.includes(runCmd), `${name} 缺 ${runCmd}`)
  }
  assert.match(rest.split('    steps:')[0], /shard:\s*\[1,\s*2\]/u)
  assert.match(rest.split('    steps:')[0], /name:.*merge-syntax-rest-\{0\}.*matrix\.shard/u)
  assert.match(local.split('    steps:')[0], /name:.*merge-syntax-local/u)
})

test('Python 3.13 app gate 保留相依與原有三份離線測試，fast 紅燈後仍驗', () => {
  const app = job(readWorkflow(), 'app-python313')
  assert.match(app, /needs: fast/u)
  assert.match(app, /python-version: '3\.13'/u)
  assert.ok(app.split('    steps:')[0].includes("if: ${{ !cancelled() && needs.fast.outputs.run_heavy == 'true' }}"))
  for (const file of ['dev-channel-tools.test.py', 'dev-channel-weekly.test.py', 'verify-drive-binary.test.py', 'build-ambush-data-holidays.test.py']) {
    assert.ok(app.includes(`python3 podcast/tools/${file}`))
  }
  assert.ok(app.includes('node --test podcast/tools/research-mainline-writer-picks.test.mjs'))
})

test('非零覆蓋 command 真執行：空集合、漏檔必紅，有測試檔才通過', t => {
  const command = readWorkflow().match(/node -e "([^"\n]*測試檔數量不得為零[^"\n]*)"/u)?.[1]
  assert.ok(command, '找不到實際覆蓋 command')
  const root = mkdtempSync(path.join(os.tmpdir(), 'ci-nonzero-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  writeFileSync(path.join(root, 'real.test.mjs'), '// counted fixture')
  for (const [script, expected] of [['node --test', 1], ['node --test missing.test.mjs', 1], ['node --test real.test.mjs', 0]]) {
    writeFileSync(path.join(root, 'package.json'), JSON.stringify({ scripts: { 'test:ci': script } }))
    const result = spawnSync(process.execPath, ['-e', command], { cwd: root, encoding: 'utf8', timeout: 10_000 })
    assert.equal(result.status, expected, result.stderr)
  }
})

// This guard runs inside the existing lane suite in the always-run test:ci step.
test('runtime source policy guard is loaded by fast CI and isolated core', () => {
  const parent = 'podcast/tools/run-temporary-vm-lane.test.mjs'
  for (const name of ['test:ci', 'test:podcast-runtime']) {
    assert.ok(pkg.scripts[name].trim().split(/\s+/u).slice(2).includes(parent), name)
  }
  assert.match(readFileSync(path.join(repoRoot, parent), 'utf8'), /^import '\.\/runtime-source-policy\.test\.mjs'$/mu)
})
