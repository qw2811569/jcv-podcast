#!/usr/bin/env node

import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import test from 'node:test'
import { testPythonBin } from './testlib/python-bin.mjs'
import { openRuntimeFlock } from './lib/runtime-flock.mjs'
import { RECEIPT_LOCK_DIRNAME } from './lib/cowork-handoff-receipt-store.mjs'
import { rocSlash } from './lib/market-fetch.mjs'

const triggerSource = path.join(import.meta.dirname, 'post-close-trigger.sh')
const plistSource = path.join(import.meta.dirname, 'com.jiucai.podcast.postclose.plist')
const activeEpisodeCheckSource = path.join(import.meta.dirname, 'check-active-episode-date.mjs')
const episodeContractSource = path.join(import.meta.dirname, 'lib', 'episode-contract.mjs')
const episodeTypesSource = path.join(import.meta.dirname, 'episode-types.json')
const handoffReceiptWriterSource = path.join(import.meta.dirname, 'lib', 'cowork-handoff-receipt-store.mjs')
const marketClosureSource = path.join(import.meta.dirname, 'lib', 'market-closure.mjs')
const emergencyClosuresSource = path.join(import.meta.dirname, 'lib', 'emergency-closures.json')
const resolveMarketBaselineSource = path.join(import.meta.dirname, 'resolve-market-baseline.mjs')

function writeStepResultShell(payload = {}) {
  const json = JSON.stringify({ schema: 'postclose-step-result/v1', failures: [], sources: [], ...payload })
  return `[ -n "\${JCV_POSTCLOSE_RESULT_FILE:-}" ] && printf '%s\\n' '${json.replace(/'/gu, "'\\''")}' > "$JCV_POSTCLOSE_RESULT_FILE"`
}

function stepResultPayloadForMarker(marker) {
  const m = /^(MARKET_PACK_FAILURE|SECTOR_BOARD_FAILURE|POSTCLOSE_FAILURE) (\S+)(?: (\S+))?$/u.exec(String(marker ?? ''))
  if (!m) return {}
  return { failures: [{ emitter: m[1], code: m[2], ...(m[3] ? { date: m[3] } : {}) }] }
}

// 建 fixture 目錄與跑 trigger 拆成兩步：週三補跑格（16:00／17:30）的整個論點就是
// 「同一棵樹、同一支腳本、不同時間再跑一次」，所以「跑」要能脫離「建」獨立呼叫。
// makeFixture 仍是原本的一次建、一次跑，既有測試零變動。
function setupFixtureDir(t, {
  today = '2026-08-26',
  conferences = [],
  postcloseCanonical = null,
  existingWitness = null,
  registryEntry = {},
  existingArtifacts = {},
  existingFiles = {},
  existingSymlinks = {},
  preclose = true,
} = {}) {
  const podcastDir = fs.mkdtempSync(path.join(os.tmpdir(), 'post-close-trigger-'))
  t.after(() => fs.rmSync(podcastDir, { recursive: true, force: true }))
  const toolsDir = path.join(podcastDir, 'tools')
  fs.mkdirSync(path.join(toolsDir, 'lib'), { recursive: true })
  fs.copyFileSync(triggerSource, path.join(toolsDir, 'post-close-trigger.sh'))
  fs.copyFileSync(path.join(import.meta.dirname, 'post-close-trigger.mjs'), path.join(toolsDir, 'post-close-trigger.mjs'))
  fs.copyFileSync(path.join(import.meta.dirname, 'lib', 'postclose-step-result.mjs'), path.join(toolsDir, 'lib', 'postclose-step-result.mjs'))
  fs.cpSync(path.join(import.meta.dirname, 'lib', 'post-close'), path.join(toolsDir, 'lib', 'post-close'), { recursive: true })
  for (const file of ['pinned-python.mjs', 'pinned-python.json']) {
    fs.copyFileSync(path.join(import.meta.dirname, 'lib', file), path.join(toolsDir, 'lib', file))
  }
  fs.copyFileSync(activeEpisodeCheckSource, path.join(toolsDir, 'check-active-episode-date.mjs'))
  fs.copyFileSync(episodeContractSource, path.join(toolsDir, 'lib', 'episode-contract.mjs'))
  fs.copyFileSync(marketClosureSource, path.join(toolsDir, 'lib', 'market-closure.mjs'))
  fs.copyFileSync(path.join(import.meta.dirname, 'lib', 'episode-artifacts.mjs'), path.join(toolsDir, 'lib', 'episode-artifacts.mjs'))
  fs.copyFileSync(path.join(import.meta.dirname, 'lib', 'scorecard-window.mjs'), path.join(toolsDir, 'lib', 'scorecard-window.mjs'))
  fs.copyFileSync(path.join(import.meta.dirname, 'lib', 'emergency-closures.mjs'), path.join(toolsDir, 'lib', 'emergency-closures.mjs'))
  fs.copyFileSync(emergencyClosuresSource, path.join(toolsDir, 'lib', 'emergency-closures.json'))
  fs.copyFileSync(resolveMarketBaselineSource, path.join(toolsDir, 'resolve-market-baseline.mjs'))
  fs.copyFileSync(episodeTypesSource, path.join(toolsDir, 'episode-types.json'))
  fs.copyFileSync(handoffReceiptWriterSource, path.join(toolsDir, 'lib', 'cowork-handoff-receipt-store.mjs'))
  fs.copyFileSync(path.join(import.meta.dirname, 'lib', 'calendar-date.mjs'), path.join(toolsDir, 'lib', 'calendar-date.mjs'))
  fs.copyFileSync(path.join(import.meta.dirname, 'lib', 'sha256.mjs'), path.join(toolsDir, 'lib', 'sha256.mjs'))
  fs.copyFileSync(path.join(import.meta.dirname, 'lib', 'runtime-flock.mjs'), path.join(toolsDir, 'lib', 'runtime-flock.mjs'))
  for (const name of ['ensure-production-episode.mjs', 'rollover-episode-registry.mjs', 'sync-published-registry.py']) {
    fs.copyFileSync(path.join(import.meta.dirname, name), path.join(toolsDir, name))
  }
  fs.writeFileSync(path.join(toolsDir, 'run-slot.mjs'), '// fake runner path\n')
  fs.writeFileSync(path.join(toolsDir, 'strategy-evaluation-loop.mjs'), '// fake evaluator path\n')
  fs.writeFileSync(path.join(podcastDir, 'episode-registry.json'), `${JSON.stringify({
    schema_version: 1,
    active_episode: `ep${registryEntry.episode ?? 49}`,
    episodes: {
      [`ep${registryEntry.episode ?? 49}`]: {
        episode: 49,
        air_date: '2026-08-26',
        weekday: 'wed',
        slot_type: 'wed',
        previous_published_episode: 'ep48',
        status: 'in_production',
        exception: null,
        ...registryEntry,
      },
    },
  }, null, 2)}\n`)
  const episodeArg = `ep${registryEntry.episode ?? 49}`
  fs.mkdirSync(path.join(podcastDir, episodeArg), { recursive: true })
  const preclosePath = path.join(podcastDir, episodeArg, 'editorial-intake.preclose.json')
  let precloseBytesBefore = null
  if (preclose) {
    precloseBytesBefore = `${JSON.stringify({
      episode: episodeArg.toUpperCase(),
      air_date: `${today}(${registryEntry.weekday === 'fri' ? 'Fri' : 'Wed'})`,
      investor_conferences: conferences,
    }, null, 2)}\n`
    fs.writeFileSync(preclosePath, precloseBytesBefore)
  }
  for (const [name, body] of Object.entries(existingArtifacts)) {
    fs.writeFileSync(path.join(podcastDir, episodeArg, name), body)
  }
  // podcastDir-relative，含巢狀路徑（cowork/brief.research.json、cowork/staged/…）。
  for (const [relative, body] of Object.entries(existingFiles)) {
    const target = path.join(podcastDir, relative)
    fs.mkdirSync(path.dirname(target), { recursive: true })
    fs.writeFileSync(target, body)
  }
  for (const [relative, linkTarget] of Object.entries(existingSymlinks)) {
    const target = path.join(podcastDir, relative)
    fs.mkdirSync(path.dirname(target), { recursive: true })
    fs.symlinkSync(linkTarget, target)
  }
  if (postcloseCanonical !== null) {
    fs.writeFileSync(
      path.join(podcastDir, episodeArg, 'editorial-intake.postclose-delta.json'),
      `${JSON.stringify(postcloseCanonical, null, 2)}\n`,
    )
  }
  const witnessPath = path.join(podcastDir, '.tmp', 'post-close', 'latest.json')
  let witnessBytesBefore = null
  if (existingWitness !== null) {
    fs.mkdirSync(path.dirname(witnessPath), { recursive: true })
    witnessBytesBefore = `${JSON.stringify(existingWitness, null, 2)}\n`
    fs.writeFileSync(witnessPath, witnessBytesBefore)
  }
  return { podcastDir, toolsDir, episodeArg, preclosePath, precloseBytesBefore, witnessPath, witnessBytesBefore }
}

function runTrigger(fixture, fakeNodeBody, {
  today = '2026-08-26',
  dow = '3',
  now = `${today}T17:30:00+08:00`,
  env = {},
} = {}) {
  const { podcastDir, toolsDir, preclosePath, witnessPath, precloseBytesBefore, witnessBytesBefore } = fixture
  const fakeNode = path.join(podcastDir, 'fake-node.sh')
  const delegatedBody = fakeNodeBody.replace(
    /^#!\/bin\/bash\n/,
    `#!/bin/bash\ncase "$1" in\n  *check-active-episode-date.mjs|*ensure-production-episode.mjs|*resolve-market-baseline.mjs) exec "${process.execPath}" "$@" ;;\nesac\n`,
  )
  fs.writeFileSync(fakeNode, delegatedBody, { mode: 0o755 })
  const childEnv = {
    ...process.env,
    PODCAST_PYTHON_BIN: testPythonBin,
    JCV_POSTCLOSE_ALERT_FD: '3',
    PODCAST_TEST_DOW: dow,
    PODCAST_TEST_TODAY: today,
    PODCAST_TEST_NOW: now,
    PODCAST_DISABLE_DESKTOP_ALERT: '1',
    PODCAST_DISABLE_TELEGRAM_ALERT: '1',
    ...env,
  }
  for (const [key, value] of Object.entries(env)) {
    if (value === undefined) delete childEnv[key]
  }
  const child = spawnSync(
    '/bin/bash',
    [path.join(toolsDir, 'post-close-trigger.sh'), fakeNode],
    {
      cwd: podcastDir,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe', 'pipe'],
      env: childEnv,
    },
  )
  const witnessBytesAfter = fs.existsSync(witnessPath) ? fs.readFileSync(witnessPath, 'utf8') : null
  const witness = witnessBytesAfter === null ? null : JSON.parse(witnessBytesAfter)
  const alertsDir = path.join(podcastDir, '.tmp', 'post-close', 'alerts')
  const alerts = fs.existsSync(alertsDir) ? fs.readdirSync(alertsDir).filter((name) => name.endsWith('.json')) : []
  const preclosePathAfter = fs.existsSync(preclosePath) ? fs.readFileSync(preclosePath, 'utf8') : null
  const precloseReceiptPath = path.join(podcastDir, '.tmp', 'post-close', 'preclose-latest.json')
  const precloseReceipt = fs.existsSync(precloseReceiptPath)
    ? JSON.parse(fs.readFileSync(precloseReceiptPath, 'utf8'))
    : null
  const lines = (name) => {
    const file = path.join(podcastDir, name)
    return fs.existsSync(file) ? fs.readFileSync(file, 'utf8').trim().split('\n') : []
  }
  const read = (name) => {
    const file = path.join(podcastDir, name)
    return fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null
  }
  // log 檔名用的是真實日期（STAMP），不是 PODCAST_TEST_TODAY，所以不能寫死。
  const logDir = path.join(podcastDir, '.tmp', 'post-close')
  const logText = () => (fs.existsSync(logDir) ? fs.readdirSync(logDir) : [])
    .filter((name) => name.endsWith('.log'))
    .map((name) => fs.readFileSync(path.join(logDir, name), 'utf8'))
    .join('\n')
  return {
    podcastDir, child, witness, witnessBytesBefore, witnessBytesAfter, alerts,
    preclose: { bytesBefore: precloseBytesBefore, bytesAfter: preclosePathAfter, receipt: precloseReceipt },
    lines, read, logText,
  }
}

function makeFixture(t, fakeNodeBody, options = {}) {
  return runTrigger(setupFixtureDir(t, options), fakeNodeBody, options)
}

// 當集有效 witness 的形狀。fake node 會把 check-post-close-witness 判成通過，
// 所以這裡的內容只要能被讀成 JSON、且 bytes 可比對即可。
const CURRENT_WITNESS = Object.freeze({
  schema_version: 'post-close-operational-witness/v1',
  status: 'RECORDING_DATA_READY_RELEASE_BLOCKED',
  phase: 'release-best-effort',
  run_id: 'fixture-run',
})
const DELIVERED_RECEIPT = (episode) => `${JSON.stringify({
  schema_version: 'post-close-cowork-handoff/v1',
  episode,
  status: 'RESEARCH_INPUT_READY',
  prepare_exit_code: 0,
  check_exit_code: 0,
  cowork_execution_verified: false,
}, null, 2)}\n`
const BLOCKED_RECEIPT = (episode) => `${JSON.stringify({
  schema_version: 'post-close-cowork-handoff/v1',
  episode,
  status: 'BLOCKED',
  prepare_exit_code: 9,
  check_exit_code: -1,
  cowork_execution_verified: false,
}, null, 2)}\n`

function fridayOptions() {
  return {
    today: '2026-09-04',
    dow: '5',
    now: '2026-09-04T15:30:00+08:00',
    conferences: [{
      stock_id: '2851',
      name: '中再保',
      start_date: '2026-09-04',
      end_date: '2026-09-04',
      time: '16:00',
    }],
    registryEntry: {
      episode: 52,
      air_date: '2026-09-04',
      weekday: 'fri',
      slot_type: 'fri',
      previous_published_episode: 'ep51',
    },
  }
}

const WEDNESDAY_EP53 = {
  today: '2026-09-09', dow: '3', now: '2026-09-09T15:01:00+08:00',
  registryEntry: { episode: 53, air_date: '2026-09-09', weekday: 'wed', slot_type: 'wed', previous_published_episode: 'ep52' },
}

// fake node 把每一次呼叫記進 invocations，並在交接當下把 witness 複製一份出來——
// 「交接後 witness 沒被改寫」這種動態宣稱只能從被測程序**外面**取證，
// 讀 shell 原始碼看不出來。
const RAW_FIRST_FAKE_NODE = (handoffExit, checkExit, extra = '') => `#!/bin/bash
if [ "$1" = "--version" ]; then echo v24.13.1; exit 0; fi
printf '%s\\n' "$*" >> invocations
${extra}
if [[ "$1" == *run-cowork-handoff.mjs ]]; then
  cp .tmp/post-close/latest.json witness-at-handoff.json
  exit ${handoffExit}
fi
if [[ "$1" == *check-cowork-brief.mjs ]]; then exit ${checkExit}; fi
exit 0
`

const digest = (value) => crypto.createHash('sha256').update(value).digest('hex')

for (const [handoffExit, checkExit] of [[0, 0], [9, -1], [0, 8]]) {
  test(`EP53 週三 raw-first：原料→witness→交接，release／出圖不跑；prepare=${handoffExit}/check=${checkExit} 不改錄音結果`, t => {
    const f = makeFixture(t, RAW_FIRST_FAKE_NODE(handoffExit, checkExit), WEDNESDAY_EP53)
    assert.equal(f.child.status, handoffExit || checkExit, f.child.stderr)

    // 順序與參數逐一釘住：只斷言「有出現某字串」抓不到把 checker 排到 producer 前面這種錯。
    assert.deepEqual(f.lines('invocations'), [
      'tools/check-editorial-intake.mjs auto --phase preclose',
      'tools/collect-editorial-intake.mjs --episode auto --phase postclose --week 2026-09-07 --baseline 2026-09-04',
      'tools/check-editorial-intake.mjs auto --phase postclose',
      'tools/collect-market-pack.mjs --episode ep53 --week 2026-09-07 --baseline 2026-09-04',
      'tools/check-market-pack.mjs --pack ep53/market-pack.draft.json',
      'tools/promote-draft.mjs ep53 market-pack',
      // 升格後先驗市場錨 canonical 本體，通過才收集／升格族群榜。
      'tools/check-market-pack.mjs --pack ep53/market-pack.json',
      'tools/collect-sector-board.mjs --episode ep53 --baseline 2026-09-04 --end 2026-09-09',
      'tools/check-sector-board.mjs --scan ep53/sector-board.draft.json --market-pack ep53/market-pack.json',
      'tools/promote-draft.mjs ep53 sector-board',
      'tools/check-sector-board.mjs --scan ep53/sector-board.json --market-pack ep53/market-pack.json',
      'tools/collect-weekly-scorecard.mjs --episode ep53',
      'tools/verify-weekly-scorecard.mjs --episode ep53 --data-only',
      'tools/run-slot.mjs --episode auto --lane recording --dry-run --week 2026-09-07 --baseline 2026-09-04 --end 2026-09-09',
      'tools/run-slot.mjs --episode auto --lane recording --week 2026-09-07 --baseline 2026-09-04 --end 2026-09-09',
      'tools/strategy-evaluation-loop.mjs --as-of 2026-09-09',
      'tools/run-cowork-handoff.mjs --episode ep53 --phase research --mode prepare',
      ...(handoffExit === 0 ? ['tools/check-cowork-brief.mjs --episode ep53 --phase research --check'] : []),
    ])

    assert.equal(f.witness.status, 'RECORDING_DATA_READY_RELEASE_BLOCKED')
    assert.equal(f.witness.phase, 'release-best-effort')
    assert.equal(f.witness.exit_code, 0)
    assert.equal(f.witness.recording_lane_exit_code, 0)
    assert.equal(f.witness.release_lane_exit_code, -1)
    assert.equal(f.witness.strategy_evaluation_exit_code, 0)
    assert.match(f.witness.message, /release lane 與 HTML\/JPG 出圖刻意未執行/u)
    // 交接失敗只走 emit_alert（log + 桌面通知）並記在 cowork-handoff-latest.json；
    // 盤後 alert receipt 專屬於「原料沒就緒」，不該被交接結果污染。
    assert.deepEqual(f.alerts, [])

    const receipt = JSON.parse(fs.readFileSync(path.join(f.podcastDir, '.tmp/post-close/cowork-handoff-latest.json'), 'utf8'))
    assert.equal(receipt.episode, 'ep53')
    assert.equal(receipt.status, handoffExit === 0 && checkExit === 0 ? 'RESEARCH_INPUT_READY' : 'BLOCKED')
    assert.equal(receipt.cowork_execution_verified, false)
    assert.equal(receipt.prepare_exit_code, handoffExit)
    assert.equal(receipt.check_exit_code, checkExit)
  })
}

test('EP53 週三 raw-first：renderer 一次都沒被呼叫，release lane 也沒有', t => {
  const f = makeFixture(t, RAW_FIRST_FAKE_NODE(0, 0), WEDNESDAY_EP53)
  assert.equal(f.child.status, 0, f.child.stderr)
  const calls = f.lines('invocations').join('\n')
  assert.doesNotMatch(calls, /gen-weekly-scorecard\.mjs/u)
  assert.doesNotMatch(calls, /--lane release/u)
  assert.doesNotMatch(calls, /--lane all/u)
  // 對帳單只以 --data-only 驗過，沒有任何一次是 full 模式。
  const scorecardVerifies = f.lines('invocations').filter((line) => line.includes('verify-weekly-scorecard.mjs'))
  assert.equal(scorecardVerifies.length, 1)
  assert.ok(scorecardVerifies[0].endsWith('--data-only'), scorecardVerifies[0])
})

test('EP53 週三 raw-first：交接後 witness bytes 不再變動（brief 綁的 SHA 不會當場失效）', t => {
  const f = makeFixture(t, RAW_FIRST_FAKE_NODE(0, 0), WEDNESDAY_EP53)
  assert.equal(f.child.status, 0, f.child.stderr)
  const atHandoff = fs.readFileSync(path.join(f.podcastDir, 'witness-at-handoff.json'), 'utf8')
  assert.equal(digest(atHandoff), digest(f.witnessBytesAfter))
})

test('EP53 週三 raw-first negative：原料 checker 紅就停在原地，不寫 READY、不交接', t => {
  const f = makeFixture(t, `#!/bin/bash
if [ "$1" = "--version" ]; then echo v24.13.1; exit 0; fi
printf '%s\\n' "$*" >> invocations
case "$1" in
  *verify-weekly-scorecard.mjs) exit 5 ;;
  *) exit 0 ;;
esac
`, WEDNESDAY_EP53)
  assert.equal(f.child.status, 5, `${f.child.stdout}${f.child.stderr}`)
  assert.equal(f.witness.status, 'BLOCKED')
  assert.equal(f.witness.phase, 'weekly-scorecard-data-only-verify')
  assert.equal(f.witness.exit_code, 5)
  assert.equal(f.alerts.length, 1)
  const calls = f.lines('invocations').join('\n')
  assert.match(calls, /verify-weekly-scorecard\.mjs --episode ep53 --data-only/u)
  assert.doesNotMatch(calls, /run-slot\.mjs/u)
  assert.doesNotMatch(calls, /strategy-evaluation-loop\.mjs/u)
  assert.doesNotMatch(calls, /run-cowork-handoff\.mjs/u)
  assert.equal(fs.existsSync(path.join(f.podcastDir, '.tmp/post-close/cowork-handoff-latest.json')), false)
})

test('EP53 週三 raw-first negative：沒有盤前底就 fail closed，不憑空建 postclose delta', t => {
  const f = makeFixture(t, RAW_FIRST_FAKE_NODE(0, 0), { ...WEDNESDAY_EP53, preclose: false })
  assert.equal(f.child.status, 2, `${f.child.stdout}${f.child.stderr}`)
  assert.equal(f.witness.status, 'BLOCKED')
  assert.equal(f.witness.phase, 'editorial-intake-preclose-missing')
  assert.match(f.witness.message, /缺 preclose 與 late-start 候選底/u)
  assert.equal(f.alerts.length, 1)
  assert.deepEqual(f.lines('invocations'), [])
})

test('EP59 週三 raw-first：已驗 late-start 取代 preclose/postclose，canonical market／sector／scorecard 仍照常跑', t => {
  const lateStartBytes = '{"schema_version":"editorial-intake/late-start-v1","episode":"EP59","phase":"late-start"}\n'
  const options = {
    today: '2026-09-30', dow: '3', now: '2026-09-30T16:00:00+08:00', preclose: false,
    registryEntry: { episode: 59, air_date: '2026-09-30', weekday: 'wed', slot_type: 'wed', previous_published_episode: 'ep58' },
    existingFiles: { 'ep59/editorial-intake.late-start.json': lateStartBytes },
  }
  const f = makeFixture(t, RAW_FIRST_FAKE_NODE(0, 0), options)
  assert.equal(f.child.status, 0, `${f.child.stdout}${f.child.stderr}`)

  const calls = f.lines('invocations')
  assert.ok(calls.includes('tools/check-editorial-intake.mjs auto --phase late-start'))
  assert.doesNotMatch(calls.join('\n'), /editorial-intake\.(?:preclose|postclose-delta)|--phase (?:preclose|postclose)/u)
  for (const expected of [
    'tools/collect-market-pack.mjs --episode ep59 --week 2026-09-28 --baseline 2026-09-24',
    'tools/collect-sector-board.mjs --episode ep59 --baseline 2026-09-24 --end 2026-09-30',
    'tools/collect-weekly-scorecard.mjs --episode ep59',
    'tools/verify-weekly-scorecard.mjs --episode ep59 --data-only',
  ]) assert.ok(calls.includes(expected), expected)
  assert.equal(f.read('ep59/editorial-intake.late-start.json'), lateStartBytes)
  assert.equal(f.read('ep59/editorial-intake.postclose-delta.json'), null)
  assert.match(f.witness.message, /late-start editorial intake 已就緒/u)
})

for (const [label, options] of [
  ['preclose', { preclose: true }],
  ['postclose', { preclose: false, postcloseCanonical: { schema_version: 'fixture' } }],
]) {
  test(`EP59 late-start negative：與 ${label} 同時存在時停止，不混用候選底`, t => {
    const f = makeFixture(t, RAW_FIRST_FAKE_NODE(0, 0), {
      today: '2026-09-30', dow: '3', now: '2026-09-30T16:00:00+08:00',
      registryEntry: { episode: 59, air_date: '2026-09-30', weekday: 'wed', slot_type: 'wed', previous_published_episode: 'ep58' },
      existingFiles: { 'ep59/editorial-intake.late-start.json': '{"phase":"late-start"}\n' },
      ...options,
    })
    assert.equal(f.child.status, 2, `${f.child.stdout}${f.child.stderr}`)
    assert.equal(f.witness.phase, 'editorial-intake-provenance-conflict')
    assert.doesNotMatch(f.lines('invocations').join('\n'), /check-editorial-intake|collect-market-pack|collect-sector-board|collect-weekly-scorecard/u)
  })
}

// EP59 2026-09-30：首次交付已走 late-start，但 17:00／17:30／18:00 的重試仍硬驗 preclose，
// 三格都 ENOENT；上游 W04 解除後沒有排程能接手建 brief。重試必須走同一個 provenance 分支。
const EP59_LATE_START_RETRY = {
  today: '2026-09-30', dow: '3', now: '2026-09-30T17:00:00+08:00', preclose: false,
  registryEntry: { episode: 59, air_date: '2026-09-30', weekday: 'wed', slot_type: 'wed', previous_published_episode: 'ep58' },
  existingWitness: CURRENT_WITNESS,
}
test('EP59 重試：late-start 集補跑交接只驗 late-start，不再因 preclose ENOENT 空轉；仍不重抓、不改 witness', t => {
  const f = makeFixture(t, RETRY_FAKE_NODE('if [[ "$*" == *"--phase preclose"* ]]; then echo "preclose ENOENT" >&2; exit 1; fi'), {
    ...EP59_LATE_START_RETRY,
    existingFiles: {
      '.tmp/post-close/cowork-handoff-latest.json': BLOCKED_RECEIPT('ep59'),
      'ep59/editorial-intake.late-start.json': '{"phase":"late-start"}\n',
    },
  })
  assert.equal(f.child.status, 0, `${f.child.stdout}${f.child.stderr}`)
  assert.deepEqual(f.lines('invocations'), [
    'tools/check-post-close-witness.mjs --check --episode ep59',
    'tools/check-editorial-intake.mjs auto --phase late-start',
    'tools/check-market-pack.mjs --pack ep59/market-pack.json',
    'tools/check-sector-board.mjs --scan ep59/sector-board.json --market-pack ep59/market-pack.json',
    'tools/verify-weekly-scorecard.mjs --episode ep59 --data-only',
    'tools/run-cowork-handoff.mjs --episode ep59 --phase research --mode prepare',
    'tools/check-cowork-brief.mjs --episode ep59 --phase research --check',
  ])
  assert.equal(f.witnessBytesAfter, f.witnessBytesBefore)
  assert.match(f.logText(), /RETRY_HANDOFF ep59/u)
  assert.doesNotMatch(f.logText(), /RETRY_BLOCKED/u)
})

test('EP59 重試 negative：late-start 與 preclose 並存時停下，不混用候選底、不補跑交接', t => {
  const f = makeFixture(t, RETRY_FAKE_NODE(), {
    ...EP59_LATE_START_RETRY,
    preclose: true,
    existingFiles: {
      '.tmp/post-close/cowork-handoff-latest.json': BLOCKED_RECEIPT('ep59'),
      'ep59/editorial-intake.late-start.json': '{"phase":"late-start"}\n',
    },
  })
  assert.equal(f.child.status, 2, `${f.child.stdout}${f.child.stderr}`)
  assert.equal(f.witnessBytesAfter, f.witnessBytesBefore)
  assert.doesNotMatch(f.lines('invocations').join('\n'), /check-editorial-intake|run-cowork-handoff/u)
  assert.match(f.logText(), /RETRY_BLOCKED episode=ep59 mode=handoff-retry phase=editorial-intake-provenance-conflict exit=2/u)
})

// 「不重抓」這種動態宣稱不能只讀 shell 判斷：讓每一支 collector 一旦被叫到就
// 真的把 canonical 蓋掉，bytes 相等才是它沒被叫到的外部證據。
const EXISTING_CANONICALS = {
  'market-pack.json': '{"fixture":"market-pack"}\n',
  'sector-board.json': '{"fixture":"sector-board"}\n',
  'weekly-scorecard-2026-09-09-data.json': '{"fixture":"scorecard"}\n',
}
const CLOBBERING_COLLECTORS = `
if [[ "$1" == *collect-market-pack.mjs ]]; then echo '{"clobbered":"market-pack"}' > ep53/market-pack.json; exit 0; fi
if [[ "$1" == *collect-sector-board.mjs ]]; then echo '{"clobbered":"sector-board"}' > ep53/sector-board.json; exit 0; fi
if [[ "$1" == *collect-weekly-scorecard.mjs ]]; then echo '{"clobbered":"scorecard"}' > ep53/weekly-scorecard-2026-09-09-data.json; exit 0; fi
if [[ "$1" == *promote-draft.mjs ]]; then echo '{"clobbered":"promote"}' > "ep53/$3.json"; exit 0; fi
`

test('EP53 週三 raw-first：canonical 已存在就跳過重抓，但 checker 一次都不准省', t => {
  const f = makeFixture(t, RAW_FIRST_FAKE_NODE(0, 0).replace(
    /^printf .*$/mu,
    (line) => `${line}${CLOBBERING_COLLECTORS}`,
  ), { ...WEDNESDAY_EP53, existingArtifacts: EXISTING_CANONICALS })
  assert.equal(f.child.status, 0, f.child.stderr)
  assert.deepEqual(f.lines('invocations'), [
    'tools/check-editorial-intake.mjs auto --phase preclose',
    'tools/collect-editorial-intake.mjs --episode auto --phase postclose --week 2026-09-07 --baseline 2026-09-04',
    'tools/check-editorial-intake.mjs auto --phase postclose',
    // 這兩行就是 Codex adversarial fixture 打穿的那個洞：舊寫法只要檔案在，
    // 連 checker 都不會出現在這張清單裡。
    'tools/check-market-pack.mjs --pack ep53/market-pack.json',
    'tools/check-sector-board.mjs --scan ep53/sector-board.json --market-pack ep53/market-pack.json',
    'tools/verify-weekly-scorecard.mjs --episode ep53 --data-only',
    'tools/run-slot.mjs --episode auto --lane recording --dry-run --week 2026-09-07 --baseline 2026-09-04 --end 2026-09-09',
    'tools/run-slot.mjs --episode auto --lane recording --week 2026-09-07 --baseline 2026-09-04 --end 2026-09-09',
    'tools/strategy-evaluation-loop.mjs --as-of 2026-09-09',
    'tools/run-cowork-handoff.mjs --episode ep53 --phase research --mode prepare',
    'tools/check-cowork-brief.mjs --episode ep53 --phase research --check',
  ])
  for (const [name, bytes] of Object.entries(EXISTING_CANONICALS)) {
    assert.equal(f.read(`ep53/${name}`), bytes, `${name} bytes 被動過`)
  }
})

test('EP53 週三 raw-first negative：既有 canonical 壞掉時 BLOCK，不得交接', t => {
  const f = makeFixture(t, `#!/bin/bash
if [ "$1" = "--version" ]; then echo v24.13.1; exit 0; fi
printf '%s\\n' "$*" >> invocations
if [[ "$1" == *check-market-pack.mjs ]]; then exit 7; fi
exit 0
`, { ...WEDNESDAY_EP53, existingArtifacts: EXISTING_CANONICALS })
  assert.equal(f.child.status, 7, `${f.child.stdout}${f.child.stderr}`)
  assert.equal(f.witness.status, 'BLOCKED')
  assert.equal(f.witness.phase, 'market-pack-check')
  const calls = f.lines('invocations').join('\n')
  assert.doesNotMatch(calls, /run-slot\.mjs/u)
  assert.doesNotMatch(calls, /run-cowork-handoff\.mjs/u)
  assert.equal(f.read('.tmp/post-close/cowork-handoff-latest.json'), null)
})


// ---- 已成功交付後的重試（原地重跑 trigger）----
// Codex adversarial fixture 打穿的原始破口：EP53 已有 READY witness、market-pack 與
// sector-board 被故意弄壞，再跑一次 trigger 得到 exit 0、handoffCalled=true、
// 兩個 canonical checker 一次都沒叫、witness 被整份覆寫。下面每一條都對著那個現場。

const RETRY_FAKE_NODE = (overrides = '') => `#!/bin/bash
if [ "$1" = "--version" ]; then echo v24.13.1; exit 0; fi
printf '%s\\n' "$*" >> invocations
${overrides}
exit 0
`

const DELIVERED_EP53 = {
  ...WEDNESDAY_EP53,
  existingArtifacts: EXISTING_CANONICALS,
  existingWitness: CURRENT_WITNESS,
  existingFiles: {
    '.tmp/post-close/cowork-handoff-latest.json': DELIVERED_RECEIPT('ep53'),
    'ep53/cowork/brief.research.json': '{"fixture":"brief"}\n',
  },
}

test('重試：當集已成功交付時只唯讀重驗，不重抓、不重跑 recording、不碰 witness', t => {
  const f = makeFixture(t, RETRY_FAKE_NODE(), DELIVERED_EP53)
  assert.equal(f.child.status, 0, `${f.child.stdout}${f.child.stderr}`)
  assert.deepEqual(f.lines('invocations'), [
    'tools/check-post-close-witness.mjs --check --episode ep53',
    'tools/check-editorial-intake.mjs auto --phase preclose',
    'tools/check-editorial-intake.mjs auto --phase postclose',
    'tools/check-market-pack.mjs --pack ep53/market-pack.json',
    'tools/check-sector-board.mjs --scan ep53/sector-board.json --market-pack ep53/market-pack.json',
    'tools/verify-weekly-scorecard.mjs --episode ep53 --data-only',
    'tools/check-cowork-brief.mjs --episode ep53 --phase research --check --allow-late-preview',
  ])
  // witness bytes 逐 byte 相同：連 RUNNING 過場都沒寫進去。
  assert.equal(f.witnessBytesAfter, f.witnessBytesBefore)
  assert.equal(digest(f.witnessBytesAfter), digest(f.witnessBytesBefore))
  assert.deepEqual(f.alerts, [])
  // 交接收據沒被重寫成新 run_id：prepare 一次都沒跑。
  assert.equal(f.read('.tmp/post-close/cowork-handoff-latest.json'), DELIVERED_RECEIPT('ep53'))
  assert.match(f.logText(), /RETRY_NOOP ep53/u)
})

test('JP-124 補一輪：已上架且 delivered 安靜結束（不重驗、不通知）；缺 brief 或未上架照舊', t => {
  for (const [label, tgEnv] of [['tg-disabled', { PODCAST_DISABLE_TELEGRAM_ALERT: '1' }], ['tg-enabled', { PODCAST_DISABLE_TELEGRAM_ALERT: undefined }]]) {
    // 1) published + delivered -> exit 0, no re-checks, no alert, witness preserved
    const pub = makeFixture(t, RETRY_FAKE_NODE(), {
      ...DELIVERED_EP53,
      env: tgEnv,
      registryEntry: { ...DELIVERED_EP53.registryEntry, status: 'published' },
    })
    assert.equal(pub.child.status, 0, `${label} pub: ${pub.child.stdout}${pub.child.stderr}`)
    assert.deepEqual(pub.lines('invocations'), ['tools/check-post-close-witness.mjs --check --episode ep53'], label)
    assert.equal(pub.witnessBytesAfter, pub.witnessBytesBefore, label)
    assert.deepEqual(pub.alerts, [], label)
    assert.match(pub.logText(), /RETRY_NOOP ep53：這集已上架，不用再做/u, label)

    // 2) published + not delivered (no brief) -> runs normal path, never skips as already published
    const undel = makeFixture(t, RETRY_FAKE_NODE(), {
      ...WEDNESDAY_EP53,
      env: tgEnv,
      existingArtifacts: EXISTING_CANONICALS,
      existingWitness: CURRENT_WITNESS,
      registryEntry: { ...WEDNESDAY_EP53.registryEntry, status: 'published' },
    })
    assert.doesNotMatch(undel.logText(), /這集已上架，不用再做/u, label)
    assert.ok(undel.lines('invocations').some(line => line.includes('check-editorial-intake.mjs')), label)

    // 3) in_production + delivered -> runs full normal re-checks
    const active = makeFixture(t, RETRY_FAKE_NODE(), { ...DELIVERED_EP53, env: tgEnv })
    assert.equal(active.child.status, 0, `${label} active: ${active.child.stdout}${active.child.stderr}`)
    assert.doesNotMatch(active.logText(), /這集已上架，不用再做/u, label)
    assert.ok(active.lines('invocations').some(line => line.includes('check-cowork-brief.mjs')), label)
  }
})

test('重試 negative：已交接的 brief 與 current 來源漂移時 BLOCK，且保留舊 witness bytes', t => {
  const f = makeFixture(t, RETRY_FAKE_NODE(
    'if [[ "$1" == *check-cowork-brief.mjs ]]; then exit 6; fi',
  ), DELIVERED_EP53)
  assert.equal(f.child.status, 6, `${f.child.stdout}${f.child.stderr}`)
  assert.equal(f.witnessBytesAfter, f.witnessBytesBefore)
  // BLOCK 不是靜默 prepare：run-cowork-handoff 一次都沒出現。
  assert.doesNotMatch(f.lines('invocations').join('\n'), /run-cowork-handoff\.mjs/u)
  assert.equal(f.read('.tmp/post-close/cowork-handoff-latest.json'), DELIVERED_RECEIPT('ep53'))
  // 診斷寫在既有 log，不另開 witness／alert 收據家族。
  assert.deepEqual(f.alerts, [])
  const log = f.logText()
  assert.match(log, /RETRY_BLOCKED episode=ep53 mode=delivered phase=cowork-brief-recheck exit=6 witness_preserved=true/u)
})

test('重試 negative：既有 canonical 壞掉時 BLOCK，且保留舊 witness bytes', t => {
  const f = makeFixture(t, RETRY_FAKE_NODE(
    'if [[ "$1" == *check-sector-board.mjs ]]; then exit 7; fi',
  ), DELIVERED_EP53)
  assert.equal(f.child.status, 7, `${f.child.stdout}${f.child.stderr}`)
  assert.equal(f.witnessBytesAfter, f.witnessBytesBefore)
  assert.doesNotMatch(f.lines('invocations').join('\n'), /run-cowork-handoff\.mjs/u)
  assert.match(
    f.logText(),
    /RETRY_BLOCKED episode=ep53 mode=delivered phase=sector-board-check exit=7/u,
  )
})

test('重試：交接失敗過但沒人消費 staged 時，補跑交接；仍不重抓、不改 witness', t => {
  const f = makeFixture(t, RETRY_FAKE_NODE(), {
    ...WEDNESDAY_EP53,
    existingArtifacts: EXISTING_CANONICALS,
    existingWitness: CURRENT_WITNESS,
    existingFiles: { '.tmp/post-close/cowork-handoff-latest.json': BLOCKED_RECEIPT('ep53') },
  })
  assert.equal(f.child.status, 0, `${f.child.stdout}${f.child.stderr}`)
  assert.deepEqual(f.lines('invocations'), [
    'tools/check-post-close-witness.mjs --check --episode ep53',
    'tools/check-editorial-intake.mjs auto --phase preclose',
    'tools/check-editorial-intake.mjs auto --phase postclose',
    'tools/check-market-pack.mjs --pack ep53/market-pack.json',
    'tools/check-sector-board.mjs --scan ep53/sector-board.json --market-pack ep53/market-pack.json',
    'tools/verify-weekly-scorecard.mjs --episode ep53 --data-only',
    'tools/run-cowork-handoff.mjs --episode ep53 --phase research --mode prepare',
    'tools/check-cowork-brief.mjs --episode ep53 --phase research --check',
  ])
  assert.equal(f.witnessBytesAfter, f.witnessBytesBefore)
  const receipt = JSON.parse(f.read('.tmp/post-close/cowork-handoff-latest.json'))
  assert.equal(receipt.status, 'RESEARCH_INPUT_READY')
  assert.match(f.logText(), /RETRY_HANDOFF ep53/u)
})

test('重試 negative：staged 產出已存在但交接沒成功時停下，不在消費者背後重建 brief', t => {
  const f = makeFixture(t, RETRY_FAKE_NODE(), {
    ...WEDNESDAY_EP53,
    existingArtifacts: EXISTING_CANONICALS,
    existingWitness: CURRENT_WITNESS,
    existingFiles: {
      '.tmp/post-close/cowork-handoff-latest.json': BLOCKED_RECEIPT('ep53'),
      'ep53/cowork/staged/research-pack.md': '# Cowork 已經開始讀了\n',
    },
  })
  assert.equal(f.child.status, 4, `${f.child.stdout}${f.child.stderr}`)
  assert.equal(f.witnessBytesAfter, f.witnessBytesBefore)
  // 只有分類用的 witness checker 跑過，其餘一律沒動。
  assert.deepEqual(f.lines('invocations'), ['tools/check-post-close-witness.mjs --check --episode ep53'])
  assert.equal(f.read('.tmp/post-close/cowork-handoff-latest.json'), BLOCKED_RECEIPT('ep53'))
  assert.match(
    f.logText(),
    /RETRY_BLOCKED episode=ep53 mode=consumed-drift phase=cowork-staged-consumed exit=4/u,
  )
})

// ---- brief 已落地、交接收據還沒寫完（process 死在 prepare_cowork 中間）----
// prepare_cowork() 先叫 run-cowork-handoff.mjs 寫 brief.research.json，最後才寫
// cowork-handoff-latest.json。process 若剛好死在兩步之間，receipt 會是缺檔或 BLOCKED，
// 但 brief 已經是 Cowork 讀得到的位元組。舊邏輯只看 receipt 的 status==READY 判斷
// 「有沒有人可能已經在讀」，這個窗口會被判成 handoff-retry 而補跑 prepare，
// 在 Cowork 讀到一半時把來源換掉。

for (const [label, receiptFile] of [
  ['交接收據完全缺失（process 死在寫 receipt 之前）', null],
  ['交接收據是 BLOCKED（prepare 或 check 失敗，但 brief 已寫出）', BLOCKED_RECEIPT('ep53')],
]) {
  test(`重試：brief 已落地、${label}、且沒有 staged 產出時，只重驗 brief，不得重跑 prepare`, t => {
    const existingFiles = { 'ep53/cowork/brief.research.json': '{"fixture":"brief"}\n' }
    if (receiptFile !== null) {
      existingFiles['.tmp/post-close/cowork-handoff-latest.json'] = receiptFile
    }
    const f = makeFixture(t, RETRY_FAKE_NODE(), {
      ...WEDNESDAY_EP53,
      existingArtifacts: EXISTING_CANONICALS,
      existingWitness: CURRENT_WITNESS,
      existingFiles,
    })
    assert.equal(f.child.status, 0, `${f.child.stdout}${f.child.stderr}`)
    const calls = f.lines('invocations').join('\n')
    // 地面事實是 brief 已經落地：只准重驗（check-cowork-brief），不准補跑 prepare
    // 或任一 collector——那兩個動作都會在消費者背後換掉已經暴露的位元組。
    assert.doesNotMatch(calls, /run-cowork-handoff\.mjs/u)
    assert.doesNotMatch(calls, /collect-market-pack\.mjs|collect-sector-board\.mjs|collect-weekly-scorecard\.mjs/u)
    assert.match(calls, /check-cowork-brief\.mjs --episode ep53 --phase research --check --allow-late-preview/u)
    // witness bytes 逐 byte 不變：這輪是唯讀重驗，不是新交付。
    assert.equal(f.witnessBytesAfter, f.witnessBytesBefore)
    assert.equal(digest(f.witnessBytesAfter), digest(f.witnessBytesBefore))
    // brief 本體也不准被覆寫。
    assert.equal(f.read('ep53/cowork/brief.research.json'), '{"fixture":"brief"}\n')
    // receipt 沒被重寫：prepare 沒跑過，就不該有新 run_id／新 status。
    assert.equal(f.read('.tmp/post-close/cowork-handoff-latest.json'), receiptFile)
    assert.match(f.logText(), /RETRY_NOOP ep53/u)
  })
}

test('重試 negative：brief 已落地但與 current 來源漂移（receipt 缺失）時 BLOCK，不得補跑 prepare', t => {
  const f = makeFixture(t, RETRY_FAKE_NODE(
    'if [[ "$1" == *check-cowork-brief.mjs ]]; then exit 6; fi',
  ), {
    ...WEDNESDAY_EP53,
    existingArtifacts: EXISTING_CANONICALS,
    existingWitness: CURRENT_WITNESS,
    existingFiles: { 'ep53/cowork/brief.research.json': '{"fixture":"brief"}\n' },
  })
  assert.equal(f.child.status, 6, `${f.child.stdout}${f.child.stderr}`)
  assert.equal(f.witnessBytesAfter, f.witnessBytesBefore)
  assert.doesNotMatch(f.lines('invocations').join('\n'), /run-cowork-handoff\.mjs/u)
  assert.equal(f.read('ep53/cowork/brief.research.json'), '{"fixture":"brief"}\n')
  assert.equal(fs.existsSync(path.join(f.podcastDir, '.tmp/post-close/cowork-handoff-latest.json')), false)
  assert.match(
    f.logText(),
    /RETRY_BLOCKED episode=ep53 mode=delivered phase=cowork-brief-recheck exit=6 witness_preserved=true/u,
  )
})

for (const witnessState of ['current', 'missing']) {
  for (const targetState of ['present', 'dangling']) {
    test(`brief symlink ${targetState} 與 ${witnessState} witness：保留連結並擋下，不視為可補建`, t => {
      const targetBytes = '{"fixture":"outside-brief"}\n'
      const f = makeFixture(t, RETRY_FAKE_NODE(), {
        ...WEDNESDAY_EP53,
        existingWitness: witnessState === 'current' ? CURRENT_WITNESS : null,
        existingFiles: targetState === 'present' ? { 'source.json': targetBytes } : {},
        existingSymlinks: { 'ep53/cowork/brief.research.json': '../../source.json' },
      })
      assert.equal(f.child.status, 4, `${f.child.stdout}${f.child.stderr}`)
      assert.deepEqual(f.lines('invocations'), [])
      assert.equal(f.witnessBytesAfter, f.witnessBytesBefore)
      assert.equal(fs.readlinkSync(path.join(f.podcastDir, 'ep53/cowork/brief.research.json')), '../../source.json')
      assert.equal(f.read('source.json'), targetState === 'present' ? targetBytes : null)
      assert.match(f.logText(), /phase=cowork-brief-path exit=4/u)
    })
  }
}

for (const state of ['missing', 'invalid']) {
  test(`重試 ${state} witness 加既有 brief 必須保留版本，不退成首次交付`, t => {
    const f = makeFixture(t, RETRY_FAKE_NODE(
      'if [[ "$1" == *check-post-close-witness.mjs ]]; then exit 1; fi',
    ), { ...DELIVERED_EP53, existingWitness: state === 'missing' ? null : { status: 'BROKEN' } })
    assert.notEqual(f.child.status, 0)
    assert.equal(f.witnessBytesAfter, f.witnessBytesBefore)
    assert.equal(f.read('ep53/cowork/brief.research.json'), '{"fixture":"brief"}\n')
    assert.doesNotMatch(f.lines('invocations').join('\n'), /collect-|run-cowork-handoff|run-slot/u)
  })
}

test('重試：舊 witness 過不了 checker 就當首次交付，允許重建', t => {
  const f = makeFixture(t, RETRY_FAKE_NODE(
    'if [[ "$1" == *check-post-close-witness.mjs ]]; then exit 1; fi',
  ), {
    ...WEDNESDAY_EP53,
    existingArtifacts: EXISTING_CANONICALS,
    existingWitness: { schema_version: 'fixture', status: 'BLOCKED' },
  })
  assert.equal(f.child.status, 0, `${f.child.stdout}${f.child.stderr}`)
  assert.equal(f.witness.status, 'RECORDING_DATA_READY_RELEASE_BLOCKED')
  assert.notEqual(f.witnessBytesAfter, f.witnessBytesBefore)
  assert.match(f.lines('invocations').join('\n'), /run-cowork-handoff\.mjs/u)
})

test('EP52 及更早：重試分類完全不介入，舊路徑仍照原樣重跑', t => {
  const f = makeFixture(t, RETRY_FAKE_NODE(), {
    ...fridayOptions(),
    existingWitness: CURRENT_WITNESS,
    existingFiles: { '.tmp/post-close/cowork-handoff-latest.json': DELIVERED_RECEIPT('ep52') },
  })
  assert.equal(f.child.status, 0, `${f.child.stdout}${f.child.stderr}`)
  assert.doesNotMatch(f.lines('invocations').join('\n'), /check-post-close-witness\.mjs/u)
  assert.equal(f.witness.status, 'READY')
})

test('EP52 pilot 不由排程追溯重建 Cowork brief', t => {
  const f = makeFixture(t, `#!/bin/bash
if [ "$1" = "--version" ]; then echo v24.13.1; exit 0; fi
if [[ "$1" == *run-cowork-handoff.mjs || "$1" == *check-cowork-brief.mjs ]]; then
  printf '%s\\n' "$*" >> cowork-invocations
fi
exit 0
`, fridayOptions())
  assert.equal(f.child.status, 0, f.child.stderr)
  assert.equal(f.witness.status, 'READY')
  assert.equal(fs.existsSync(path.join(f.podcastDir, 'cowork-invocations')), false)
  assert.equal(fs.existsSync(path.join(f.podcastDir, '.tmp/post-close/cowork-handoff-latest.json')), false)
})

test('EP53 播出日仍 active EP52 時，在任何 producer 與 Cowork 呼叫前停止', t => {
  const f = makeFixture(t, `#!/bin/bash
if [ "$1" = "--version" ]; then echo v24.13.1; exit 0; fi
printf '%s\\n' "$*" >> invocations
exit 0
`, {
    today: '2026-09-09', dow: '3', now: '2026-09-09T15:01:00+08:00',
    registryEntry: { episode: 52, air_date: '2026-09-04', weekday: 'fri', slot_type: 'fri', previous_published_episode: 'ep51' },
  })
  assert.equal(f.child.status, 2, f.child.stderr)
  assert.equal(f.witness.status, 'BLOCKED')
  assert.equal(f.witness.phase, 'episode-registry')
  assert.equal(fs.existsSync(path.join(f.podcastDir, 'invocations')), false)
  assert.equal(fs.existsSync(path.join(f.podcastDir, '.tmp/post-close/cowork-handoff-latest.json')), false)
})

for (const [handoffExit, checkExit] of [[0, 0], [9, -1], [0, 8]]) {
  test(`EP54 週五 raw-first：intake→recording→witness→交接，release 不跑；prepare=${handoffExit}/check=${checkExit}`, t => {
    const f = makeFixture(t, RAW_FIRST_FAKE_NODE(handoffExit, checkExit), {
      ...fridayOptions(), today: '2026-09-11', now: '2026-09-11T15:30:00+08:00',
      registryEntry: { episode: 54, air_date: '2026-09-11', weekday: 'fri', slot_type: 'fri', previous_published_episode: 'ep53' },
    })
    assert.equal(f.child.status, handoffExit || checkExit, f.child.stderr)
    assert.deepEqual(f.lines('invocations'), [
      'tools/check-editorial-intake.mjs auto --phase preclose',
      'tools/collect-editorial-intake.mjs --episode auto --phase postclose --week 2026-09-07 --baseline 2026-09-04',
      'tools/check-editorial-intake.mjs auto --phase postclose',
      'tools/prepare-reveal-inputs.mjs --episode ep54 --source previous-window --price-start 2026-09-04 --write',
      'tools/check-definition-lock.mjs ep54',
      'tools/init-reveal-adjudication.mjs ep54',
      'tools/run-slot.mjs --episode auto --lane recording --dry-run --week 2026-09-07 --baseline 2026-09-04 --end 2026-09-11',
      'tools/run-slot.mjs --episode auto --lane recording --week 2026-09-07 --baseline 2026-09-04 --end 2026-09-11',
      'tools/strategy-evaluation-loop.mjs --as-of 2026-09-11',
      'tools/run-cowork-handoff.mjs --episode ep54 --phase research --mode prepare',
      ...(handoffExit === 0 ? ['tools/check-cowork-brief.mjs --episode ep54 --phase research --check'] : []),
    ])
    // 週五線的原料是 postclose delta + recording lane；週三那組 market/sector/scorecard
    // 不屬於 fri slot，這裡一次都不該出現。
    const calls = f.lines('invocations').join('\n')
    assert.doesNotMatch(calls, /collect-market-pack\.mjs/u)
    assert.doesNotMatch(calls, /collect-sector-board\.mjs/u)
    assert.doesNotMatch(calls, /weekly-scorecard/u)
    assert.equal(f.witness.status, 'RECORDING_DATA_READY_RELEASE_BLOCKED')
    assert.equal(f.witness.phase, 'release-best-effort')
    assert.equal(f.witness.release_lane_exit_code, -1)
    assert.match(f.witness.message, /postclose editorial intake 已就緒/u)
    const receipt = JSON.parse(fs.readFileSync(path.join(f.podcastDir, '.tmp/post-close/cowork-handoff-latest.json'), 'utf8'))
    assert.equal(receipt.status, handoffExit === 0 && checkExit === 0 ? 'RESEARCH_INPUT_READY' : 'BLOCKED')
    assert.equal(receipt.cowork_execution_verified, false)
    assert.equal(receipt.prepare_exit_code, handoffExit)
    assert.equal(receipt.check_exit_code, checkExit)
  })
}

test('negative：Node <22 在 producer 前 fail-closed，寫 witness＋alert', (t) => {
  const fixture = makeFixture(t, `#!/bin/bash\nif [ "$1" = "--version" ]; then echo v15.7.0; exit 0; fi\necho SHOULD_NOT_RUN >> "$(dirname "$0")/invoked"\n`)
  assert.equal(fixture.child.status, 2, `${fixture.child.stdout}${fixture.child.stderr}`)
  assert.equal(fixture.witness.status, 'BLOCKED')
  assert.equal(fixture.witness.phase, 'node-runtime')
  assert.equal(fixture.witness.node_version, 'v15.7.0')
  assert.match(fixture.witness.message, /Node >=22/)
  assert.equal(fixture.alerts.length, 1)
  assert.equal(fs.existsSync(path.join(fixture.podcastDir, 'invoked')), false)
})

test('negative：真 producer 非零會留下 argv、exit、alert，不再只躺在 launchd log', (t) => {
  const fixture = makeFixture(t, `#!/bin/bash
if [ "$1" = "--version" ]; then echo v24.13.1; exit 0; fi
printf '%s\n' "$*" >> "$(dirname "$0")/invocations"
case " $* " in
  *" --dry-run "*) exit 0 ;;
  *) exit 9 ;;
esac
`)
  assert.equal(fixture.child.status, 9, `${fixture.child.stdout}${fixture.child.stderr}`)
  assert.equal(fixture.witness.status, 'BLOCKED')
  assert.equal(fixture.witness.phase, 'recording-producer')
  assert.equal(fixture.witness.exit_code, 9)
  assert.equal(fixture.alerts.length, 1)
  const invocations = fs.readFileSync(path.join(fixture.podcastDir, 'invocations'), 'utf8')
  assert.match(invocations, /tools\/run-slot\.mjs --episode auto --lane recording --dry-run/)
  assert.match(invocations, /tools\/run-slot\.mjs --episode auto --lane recording --week/)
  assert.doesNotMatch(invocations, /--lane release/)
  assert.doesNotMatch(invocations, /strategy-evaluation-loop\.mjs/)
})

test('P0 negative：active 還是過期 EP48 時，在 producer 前 fail-closed，不得重跑舊集', (t) => {
  const fixture = makeFixture(t, `#!/bin/bash
if [ "$1" = "--version" ]; then echo v24.13.1; exit 0; fi
printf '%s\n' "$*" >> "$(dirname "$0")/invocations"
exit 0
`, {
    today: '2026-08-26',
    registryEntry: {
      episode: 48,
      air_date: '2026-08-21',
      weekday: 'fri',
      slot_type: 'fri',
      previous_published_episode: 'ep47',
    },
  })
  assert.equal(fixture.child.status, 2, `${fixture.child.stdout}${fixture.child.stderr}`)
  assert.equal(fixture.witness.status, 'BLOCKED')
  assert.equal(fixture.witness.phase, 'episode-registry')
  assert.match(fixture.witness.message, /拒絕.*重跑舊集/)
  assert.equal(fixture.alerts.length, 1)
  assert.equal(fs.existsSync(path.join(fixture.podcastDir, 'invocations')), false)
})

test('成功也有 READY witness，但不建 alert', (t) => {
  const fixture = makeFixture(t, `#!/bin/bash
if [ "$1" = "--version" ]; then echo v24.13.1; exit 0; fi
exit 0
  `)
  assert.equal(fixture.child.status, 0, `${fixture.child.stdout}${fixture.child.stderr}`)
  assert.equal(fixture.witness.status, 'READY')
  assert.equal(fixture.witness.phase, 'complete')
  assert.equal(fixture.witness.exit_code, 0)
  assert.equal(fixture.witness.recording_lane_exit_code, 0)
  assert.equal(fixture.witness.release_lane_exit_code, 0)
  assert.deepEqual(fixture.alerts, [])
})

const OK_NODE = `#!/bin/bash
if [ "$1" = "--version" ]; then echo v24.13.1; exit 0; fi
exit 0
`

// 前集 ep48 在 registry 還是 in_production；RSS fixture 證明它已上架。
function rssSyncFixture(t) {
  const fixture = setupFixtureDir(t)
  const registryFile = path.join(fixture.podcastDir, 'episode-registry.json')
  const registry = JSON.parse(fs.readFileSync(registryFile, 'utf8'))
  registry.episodes = {
    ep48: { episode: 48, air_date: '2026-08-21', weekday: 'fri', slot_type: 'fri', previous_published_episode: 'ep47', status: 'in_production', exception: null },
    ...registry.episodes,
  }
  fs.writeFileSync(registryFile, `${JSON.stringify(registry, null, 2)}\n`)
  const rssFile = path.join(fixture.podcastDir, 'rss.xml')
  fs.writeFileSync(rssFile, '<rss><channel><item><title>EP.48｜已上架</title><guid>g48</guid>'
    + '<pubDate>Fri, 21 Aug 2026 15:00:00 GMT</pubDate><enclosure url="https://cdn.example/48.mp3" /></item></channel></rss>')
  return { fixture, registryFile, registry, rssFile }
}

test('RSS 對帳找不到指定 Python 必須停止，不能用系統 Python 改 registry', t => {
  const { fixture, registryFile, rssFile } = rssSyncFixture(t)
  const before = fs.readFileSync(registryFile)
  const run = runTrigger(fixture, OK_NODE, {
    env: { PODCAST_FIRSTORY_RSS_FILE: rssFile, PODCAST_PYTHON_BIN: '/missing/python' },
  })
  assert.notEqual(run.child.status, 0)
  assert.match(run.logText(), /PINNED_PYTHON_MISSING/u)
  assert.deepEqual(fs.readFileSync(registryFile), before)
})

test('RSS 上架對帳接線：排程在接班前把 RSS 證實的前集標 published，只動 status', (t) => {
  const { fixture, registryFile, registry, rssFile } = rssSyncFixture(t)
  const run = runTrigger(fixture, OK_NODE, { env: { PODCAST_FIRSTORY_RSS_FILE: rssFile } })
  assert.equal(run.child.status, 0, `${run.child.stdout}${run.child.stderr}`)
  const expected = structuredClone(registry)
  expected.episodes.ep48.status = 'published'
  assert.equal(fs.readFileSync(registryFile, 'utf8'), `${JSON.stringify(expected, null, 2)}\n`)
  assert.match(run.logText(), /PUBLISHED_REGISTRY_SYNC rc=0 \{"status": "UPDATED"/)
  assert.doesNotMatch(run.logText(), /ALERT Firstory RSS/)
  const again = runTrigger(fixture, OK_NODE, { env: { PODCAST_FIRSTORY_RSS_FILE: rssFile } })
  assert.equal(again.child.status, 0, `${again.child.stdout}${again.child.stderr}`)
  assert.match(again.logText(), /PUBLISHED_REGISTRY_SYNC rc=0 \{"status": "NOOP"/)
})

test('RSS 對帳失敗只告警、照常收料，registry bytes 不動', (t) => {
  const { fixture, registryFile, rssFile } = rssSyncFixture(t)
  const before = fs.readFileSync(registryFile)
  fs.rmSync(rssFile)
  const run = runTrigger(fixture, OK_NODE, { env: { PODCAST_FIRSTORY_RSS_FILE: rssFile } })
  assert.equal(run.child.status, 0, `${run.child.stdout}${run.child.stderr}`)
  assert.equal(run.witness.status, 'READY')
  assert.match(run.logText(), /PUBLISHED_REGISTRY_SYNC rc=3 PUBLISHED_REGISTRY_SYNC_UNAVAILABLE/)
  assert.match(run.logText(), /ALERT Firstory RSS 上架對帳失敗（rc=3）/)
  assert.deepEqual(fs.readFileSync(registryFile), before)
})

test('JP-81：RSS 存檔失敗進本輪合併通知且同日只送一次、隔日再送，結束碼不變；存檔成功不通知；與跳過通知合併為一則', (t) => {
  const setupLiveSyncFixture = ({ withBadSkip = false } = {}) => {
    const fixture = setupFixtureDir(t, { today: '2026-08-26', dow: '3' })
    installTestSender(fixture)
    fs.copyFileSync(path.join(import.meta.dirname, 'flush-round-alerts.mjs'), path.join(fixture.toolsDir, 'flush-round-alerts.mjs'))
    fs.copyFileSync(path.join(import.meta.dirname, 'lib/input-tolerance.mjs'), path.join(fixture.toolsDir, 'lib/input-tolerance.mjs'))
    // 把真 sync-published-registry.py 移到實檔名，再用薄 wrapper 換掉 urlopen（不連外網）並走真實 main()
    fs.renameSync(path.join(fixture.toolsDir, 'sync-published-registry.py'), path.join(fixture.toolsDir, 'real-sync-published-registry.py'))
    fs.writeFileSync(path.join(fixture.toolsDir, 'sync-published-registry.py'), `#!/usr/bin/env python3
import importlib.util, io, os, sys, urllib.request
from pathlib import Path
spec = importlib.util.spec_from_file_location('real_spr', Path(__file__).with_name('real-sync-published-registry.py'))
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)
feed = os.environ['SYNTHETIC_RSS_FEED']
urllib.request.urlopen = lambda *args, **kwargs: io.BytesIO(Path(feed).read_bytes())
args = sys.argv[1:]
if '--rss-file' in args:
    idx = args.index('--rss-file')
    del args[idx:idx + 2]
raise SystemExit(mod.main(args))
`, { mode: 0o755 })
    const feed = path.join(fixture.podcastDir, 'live-rss.xml')
    const registryFile = path.join(fixture.podcastDir, 'episode-registry.json')
    const registry = JSON.parse(fs.readFileSync(registryFile, 'utf8'))
    registry.episodes = {
      ep47: { episode: 47, air_date: '2026-08-19', weekday: 'wed', slot_type: 'wed', previous_published_episode: 'ep46', status: 'in_production', exception: null },
      ep48: { episode: 48, air_date: '2026-08-21', weekday: 'fri', slot_type: 'fri', previous_published_episode: 'ep47', status: 'in_production', exception: null },
      ...registry.episodes,
    }
    fs.writeFileSync(registryFile, `${JSON.stringify(registry, null, 2)}\n`)
    const badItem = withBadSkip
      ? '<item><title>EP.47｜壞日期</title><guid>g47</guid><pubDate>not-a-date</pubDate><enclosure url="https://cdn.example/47.mp3" /></item>'
      : ''
    fs.writeFileSync(feed, `<rss><channel>${badItem}<item><title>EP.48｜已上架</title><guid>g48</guid><pubDate>Fri, 21 Aug 2026 15:00:00 GMT</pubDate><enclosure url="https://cdn.example/48.mp3" /></item></channel></rss>`)
    const nodeBody = `#!/bin/bash
if [ "$1" = "--version" ]; then echo v24.13.1; exit 0; fi
case "$1" in
  *flush-round-alerts.mjs|*send-ops-alert.mjs) exec "${process.execPath}" "$@" ;;
esac
exit 0
`
    return {
      fixture,
      run: (today = '2026-08-26', now = `${today}T17:30:00+08:00`) => runTrigger(fixture, nodeBody, {
        today,
        now,
        dow: '3',
        env: {
          HOME: fixture.podcastDir,
          PODCAST_DISABLE_DESKTOP_ALERT: '1',
          PODCAST_DISABLE_TELEGRAM_ALERT: '0',
          PODCAST_FIRSTORY_RSS_FILE: feed,
          SYNTHETIC_RSS_FEED: feed,
        },
      }),
    }
  }

  // 1. 存檔成功：不告警、不發通知
  const okCase = setupLiveSyncFixture()
  const okRun = okCase.run()
  assert.equal(okRun.child.status, 0, `${okRun.child.stdout}${okRun.child.stderr}`)
  assert.equal(fs.existsSync(path.join(okCase.fixture.podcastDir, 'data/rss-last-good/last-good.json')), true)
  assert.doesNotMatch(okRun.logText(), /PUBLISHED_REGISTRY_LAST_GOOD_WARN|ALERT Firstory RSS/u)
  assert.deepEqual(okRun.lines('sent'), [])

  // 2. 存檔失敗：結束碼不變，進本輪合併通知一次；同日再跑（隔兩小時）不重送；隔日再送一次
  const warnCase = setupLiveSyncFixture()
  fs.writeFileSync(path.join(warnCase.fixture.podcastDir, 'data/rss-last-good'), '擋住資料夾建立')
  const warn1 = warnCase.run('2026-08-26', '2026-08-26T15:30:00+08:00')
  assert.equal(warn1.child.status, 0, `${warn1.child.stdout}${warn1.child.stderr}`)
  assert.match(warn1.logText(), /PUBLISHED_REGISTRY_LAST_GOOD_WARN/u)
  assert.match(warn1.logText(), /ALERT .*RSS 存檔失敗/u)
  assert.equal(warn1.lines('sent').length, 1, warn1.logText())
  assert.match(JSON.parse(warn1.lines('sent')[0]).body, /rss-last-good|PUBLISHED_REGISTRY_LAST_GOOD_WARN/u)

  const warn2 = warnCase.run('2026-08-26', '2026-08-26T18:00:00+08:00')
  assert.equal(warn2.child.status, 0, `${warn2.child.stdout}${warn2.child.stderr}`)
  assert.equal(warn2.lines('sent').length, 1, '同一天只提醒一次')
  assert.equal((warn2.logText().match(/ALERT .*RSS 存檔失敗/gu) ?? []).length, 1, '同一天應由 daily marker 擋下，不該再呼叫 emit_alert')

  const nextDay = warnCase.run('2026-08-27', '2026-08-27T15:30:00+08:00')
  assert.equal(nextDay.lines('sent').length, 2, '隔日應再提醒一次')

  // 3. 同一輪同時有跳過集數與存檔失敗：合併成一則通知，兩件事都在裡面
  const bothCase = setupLiveSyncFixture({ withBadSkip: true })
  fs.writeFileSync(path.join(bothCase.fixture.podcastDir, 'data/rss-last-good'), '擋住資料夾建立')
  const bothRun = bothCase.run()
  assert.equal(bothRun.child.status, 0, `${bothRun.child.stdout}${bothRun.child.stderr}`)
  assert.equal(bothRun.lines('sent').length, 1, bothRun.logText())
  const merged = JSON.parse(bothRun.lines('sent')[0]).body
  assert.match(merged, /sync-published-registry/u)
  assert.match(merged, /rss-last-good/u)
})

test('JP-139 策略成績失敗只通知一次，不替後續交接失敗回報 handled', t => {
  const fixture = setupFixtureDir(t, WEDNESDAY_EP53)
  installTestSender(fixture)
  const run = (handoffExit) => runTrigger(fixture, RAW_FIRST_FAKE_NODE(handoffExit, 0, `
if [[ "$1" == *strategy-evaluation-loop.mjs ]]; then exit 7; fi
if [[ "$1" == *send-ops-alert.mjs ]]; then exec "${process.execPath}" "$@"; fi
`), {
    ...WEDNESDAY_EP53, env: { HOME: fixture.podcastDir, PODCAST_DISABLE_TELEGRAM_ALERT: '0' },
  })
  const first = run(0)
  const body = '2026-09-09 策略成績沒算成（結束碼 7），交稿不受影響'
  assert.equal(first.child.status, 0, first.logText())
  assert.equal(first.witness.strategy_evaluation_exit_code, 7)
  assert.deepEqual(first.lines('sent').map(line => JSON.parse(line).body), [body])
  assert.equal(first.child.output[3], '')

  // 重跑計算，保留同一天的通知去重紀錄。
  fs.unlinkSync(fixture.witnessPath)
  const next = run(9)
  assert.equal(next.child.status, 9, next.logText())
  assert.equal(next.lines('invocations').filter(line => line.endsWith(`--postclose-missing ${body}`)).length, 2)
  assert.equal(next.lines('sent').length, 2)
  assert.match(JSON.parse(next.lines('sent')[1]).body, /cowork-prepare（EXIT_9）/u)
  assert.equal(next.child.output[3], 'handled\n')
})

test('strategy evaluation 非零且停用 Telegram 時保留 release witness，不擋錄音、不發送', (t) => {
  const fixture = makeFixture(t, `#!/bin/bash
if [ "$1" = "--version" ]; then echo v24.13.1; exit 0; fi
printf '%s\n' "$*" >> "$(dirname "$0")/invocations"
case "$1" in
  *strategy-evaluation-loop.mjs) exit 7 ;;
  *) exit 0 ;;
esac
`)
  assert.equal(fixture.child.status, 0, `${fixture.child.stdout}${fixture.child.stderr}`)
  assert.equal(fixture.witness.status, 'RECORDING_DATA_READY_RELEASE_BLOCKED')
  assert.equal(fixture.witness.phase, 'release-best-effort')
  assert.equal(fixture.witness.strategy_evaluation_exit_code, 7)
  assert.deepEqual(fixture.alerts, [])
  const invocations = fs.readFileSync(path.join(fixture.podcastDir, 'invocations'), 'utf8')
  assert.match(invocations, /strategy-evaluation-loop\.mjs --as-of 2026-08-26/)
  assert.doesNotMatch(invocations, /send-ops-alert/u)
})

test('release lane producer 紅只寫低嚴重度 witness，recording ready 仍 exit 0', (t) => {
  const fixture = makeFixture(t, `#!/bin/bash
if [ "$1" = "--version" ]; then echo v24.13.1; exit 0; fi
printf '%s\n' "$*" >> "$(dirname "$0")/invocations"
case " $* " in
  *" --dry-run "*) exit 0 ;;
  *" --lane release "*) exit 9 ;;
  *" tools/run-slot.mjs "*) exit 3 ;;
  *) exit 0 ;;
esac
`)
  assert.equal(fixture.child.status, 0, `${fixture.child.stdout}${fixture.child.stderr}`)
  assert.equal(fixture.witness.status, 'RECORDING_DATA_READY_RELEASE_BLOCKED')
  assert.equal(fixture.witness.recording_lane_exit_code, 3)
  assert.equal(fixture.witness.release_lane_exit_code, 9)
  assert.deepEqual(fixture.alerts, [])
})

test('release dry-run 紅就跳過 actual，留下明示 sentinel 且不擋錄音', (t) => {
  const fixture = makeFixture(t, `#!/bin/bash
if [ "$1" = "--version" ]; then echo v24.13.1; exit 0; fi
printf '%s\n' "$*" >> "$(dirname "$0")/invocations"
case " $* " in
  *" --lane release --dry-run "*) exit 8 ;;
  *" --lane recording --dry-run "*) exit 0 ;;
  *" --lane recording "*) exit 3 ;;
  *) exit 0 ;;
esac
`)
  assert.equal(fixture.child.status, 0, `${fixture.child.stdout}${fixture.child.stderr}`)
  assert.equal(fixture.witness.status, 'RECORDING_DATA_READY_RELEASE_BLOCKED')
  assert.equal(fixture.witness.phase, 'release-best-effort')
  assert.equal(fixture.witness.recording_lane_exit_code, 3)
  assert.equal(fixture.witness.release_lane_exit_code, -2)
  assert.match(fixture.witness.message, /release dry-run exit 8/)
  assert.match(fixture.witness.message, /release actual exit -2/)
  assert.deepEqual(fixture.alerts, [])

  const releaseInvocations = fs.readFileSync(
    path.join(fixture.podcastDir, 'invocations'),
    'utf8',
  ).trim().split('\n').filter((line) => line.includes('--lane release'))
  assert.equal(releaseInvocations.length, 1)
  assert.match(releaseInvocations[0], /--dry-run/)
})

test('P1 Friday：15:30 不等無關晚場法說，先 collect＋check postclose intake，通過才跑 recording', (t) => {
  const fixture = makeFixture(t, `#!/bin/bash
if [ "$1" = "--version" ]; then echo v24.13.1; exit 0; fi
printf '%s\n' "$*" >> "$(dirname "$0")/invocations"
exit 0
  `, fridayOptions())
  assert.equal(fixture.child.status, 0, `${fixture.child.stdout}${fixture.child.stderr}`)
  assert.equal(fixture.witness.status, 'READY')
  assert.match(fixture.witness.message, /postclose editorial intake 已就緒/u)
  const invocations = fs.readFileSync(path.join(fixture.podcastDir, 'invocations'), 'utf8').trim().split('\n')
  assert.deepEqual(invocations, [
    'tools/check-editorial-intake.mjs auto --phase preclose',
    'tools/collect-editorial-intake.mjs --episode auto --phase postclose --week 2026-08-31 --baseline 2026-08-28',
    'tools/check-editorial-intake.mjs auto --phase postclose',
    'tools/run-slot.mjs --episode auto --lane recording --dry-run --week 2026-08-31 --baseline 2026-08-28 --end 2026-09-04',
    'tools/run-slot.mjs --episode auto --lane recording --week 2026-08-31 --baseline 2026-08-28 --end 2026-09-04',
    'tools/run-slot.mjs --episode auto --lane release --dry-run --week 2026-08-31 --baseline 2026-08-28 --end 2026-09-04',
    'tools/run-slot.mjs --episode auto --lane release --week 2026-08-31 --baseline 2026-08-28 --end 2026-09-04',
    'tools/strategy-evaluation-loop.mjs --as-of 2026-09-04',
  ])
})

test('P1 Friday negative：postclose collect 未具名非零時 fail-closed，不宣稱 READY', (t) => {
  const fixture = makeFixture(t, `#!/bin/bash
if [ "$1" = "--version" ]; then echo v24.13.1; exit 0; fi
printf '%s\n' "$*" >> "$(dirname "$0")/invocations"
case "$1" in
  *collect-editorial-intake.mjs) exit 7 ;;
  *) exit 0 ;;
esac
`, fridayOptions())
  assert.equal(fixture.child.status, 7, `${fixture.child.stdout}${fixture.child.stderr}`)
  assert.equal(fixture.witness.status, 'BLOCKED')
  assert.equal(fixture.witness.phase, 'editorial-intake-postclose-collect')
  assert.match(fixture.witness.message, /COLLECT_FAILED_EXIT_7.*editorial-intake.postclose-delta.json/u)
  assert.equal(fixture.alerts.length, 1)
  const invocations = fs.readFileSync(path.join(fixture.podcastDir, 'invocations'), 'utf8')
  assert.match(invocations, /collect-editorial-intake\.mjs --episode auto --phase postclose/u)
  assert.doesNotMatch(invocations, /check-editorial-intake\.mjs auto --phase postclose/u)
  assert.doesNotMatch(invocations, /run-slot\.mjs/u)
  assert.doesNotMatch(invocations, /--lane release/u)
  assert.doesNotMatch(invocations, /strategy-evaluation-loop\.mjs/u)
})

test('P1 Friday negative：postclose checker 非零時 fail-closed，release／evaluation 不得先跑', (t) => {
  const fixture = makeFixture(t, `#!/bin/bash
if [ "$1" = "--version" ]; then echo v24.13.1; exit 0; fi
printf '%s\n' "$*" >> "$(dirname "$0")/invocations"
case " $* " in
  *" tools/check-editorial-intake.mjs auto --phase postclose "*) exit 8 ;;
  *) exit 0 ;;
esac
`, fridayOptions())
  assert.equal(fixture.child.status, 8, `${fixture.child.stdout}${fixture.child.stderr}`)
  assert.equal(fixture.witness.status, 'BLOCKED')
  assert.equal(fixture.witness.phase, 'editorial-intake-postclose-check')
  assert.equal(fixture.alerts.length, 1)
  const invocations = fs.readFileSync(path.join(fixture.podcastDir, 'invocations'), 'utf8')
  assert.match(invocations, /collect-editorial-intake\.mjs/u)
  assert.match(invocations, /check-editorial-intake\.mjs auto --phase postclose/u)
  assert.doesNotMatch(invocations, /run-slot\.mjs/u)
  assert.doesNotMatch(invocations, /--lane release/u)
  assert.doesNotMatch(invocations, /strategy-evaluation-loop\.mjs/u)
})

test('JP-44 凍結來源重驗失敗仍 BLOCKED，不借用缺件訊息', t => {
  const f = makeFixture(t, `#!/bin/bash
if [ "$1" = "--version" ]; then echo v24.13.1; exit 0; fi
if [[ "$*" == *check-editorial-intake.mjs*postclose* ]]; then
  echo 'MARKET_PACK_FAILURE TPEX_NOT_PUBLISHED 2026-09-04'
  exit 1
fi
exit 0
`, { ...fridayOptions(), postcloseCanonical: { schema_version: 'fixture' } })
  assert.equal(f.child.status, 1)
  assert.equal(f.witness.phase, 'editorial-intake-postclose-check')
  assert.equal(f.witness.status, 'BLOCKED')
})

test('P1 Friday：15:30 hard floor 未到只 DEFERRED，任何 producer 與 canonical collect 都不跑', (t) => {
  const fixture = makeFixture(t, `#!/bin/bash
if [ "$1" = "--version" ]; then echo v24.13.1; exit 0; fi
printf '%s\n' "$*" >> "$(dirname "$0")/invocations"
exit 0
`, {
    ...fridayOptions(),
    now: '2026-09-04T15:29:59+08:00',
  })
  assert.equal(fixture.child.status, 0, `${fixture.child.stdout}${fixture.child.stderr}`)
  assert.equal(fixture.witness.status, 'DEFERRED')
  assert.equal(fixture.witness.phase, 'editorial-intake-postclose-not-before')
  assert.match(fixture.witness.message, /not_before=2026-09-04T15:30:00\+08:00/u)
  assert.deepEqual(fixture.alerts, [])
  const invocations = fs.readFileSync(path.join(fixture.podcastDir, 'invocations'), 'utf8').trim().split('\n')
  assert.deepEqual(invocations, ['tools/check-editorial-intake.mjs auto --phase preclose'])
})

test('P1 Friday 17:30：canonical＋READY witness 已存在時保留 witness bytes，不重跑 collect／recording', (t) => {
  const readyWitness = { schema_version: 'fixture', status: 'READY', phase: 'complete' }
  const fixture = makeFixture(t, `#!/bin/bash
if [ "$1" = "--version" ]; then echo v24.13.1; exit 0; fi
printf '%s\n' "$*" >> "$(dirname "$0")/invocations"
exit 0
  `, {
    ...fridayOptions(),
    now: '2026-09-04T17:30:00+08:00',
    postcloseCanonical: { schema_version: 'fixture' },
    existingWitness: readyWitness,
  })
  assert.equal(fixture.child.status, 0, `${fixture.child.stdout}${fixture.child.stderr}`)
  assert.deepEqual(fixture.witness, readyWitness)
  assert.equal(digest(fixture.witnessBytesAfter), digest(fixture.witnessBytesBefore))
  const invocations = fs.readFileSync(path.join(fixture.podcastDir, 'invocations'), 'utf8').trim().split('\n')
  assert.deepEqual(invocations, [
    'tools/check-editorial-intake.mjs auto --phase preclose',
    'tools/check-editorial-intake.mjs auto --phase postclose',
    'tools/check-post-close-witness.mjs --check --episode ep52',
  ])
})

for (const [prepareExit, checkExit] of [[0, 0], [9, -1], [0, 8]]) {
  test(`EP54 Friday 17:30 補交 Cowork、保留原 witness；prepare=${prepareExit}/check=${checkExit}`, t => {
    // 真 shell 分支、stub 下游；不把接線測試稱為真 EP54 原料或 Desktop 驗收。
    const readyWitness = { schema_version: 'fixture', status: 'READY', phase: 'complete' }
    const f = makeFixture(t, `#!/bin/bash
if [ "$1" = "--version" ]; then echo v24.13.1; exit 0; fi
printf '%s\\n' "$*" >> invocations
if [[ "$1" == *run-cowork-handoff.mjs ]]; then exit ${prepareExit}; fi
if [[ "$1" == *check-cowork-brief.mjs ]]; then exit ${checkExit}; fi
exit 0
`, {
      today: '2026-09-11', dow: '5', now: '2026-09-11T17:30:00+08:00',
      registryEntry: { episode: 54, air_date: '2026-09-11', weekday: 'fri', slot_type: 'fri', previous_published_episode: 'ep53' },
      postcloseCanonical: { schema_version: 'fixture' }, existingWitness: readyWitness,
    })
    assert.equal(f.child.status, prepareExit || checkExit, f.child.stderr)
    assert.equal(f.witnessBytesAfter, f.witnessBytesBefore)
    const calls = fs.readFileSync(path.join(f.podcastDir, 'invocations'), 'utf8').trim().split('\n')
    // 重試分類先跑（witness 有效但沒有成功交接收據＝handoff-retry），
    // 所以 witness checker 排在最前面，後面只有唯讀 checker 與補跑的交接。
    assert.deepEqual(calls, [
      'tools/check-post-close-witness.mjs --check --episode ep54',
      'tools/check-editorial-intake.mjs auto --phase preclose',
      'tools/check-editorial-intake.mjs auto --phase postclose',
      'tools/run-cowork-handoff.mjs --episode ep54 --phase research --mode prepare',
      ...(prepareExit === 0 ? ['tools/check-cowork-brief.mjs --episode ep54 --phase research --check'] : []),
    ])
    // 週三那組 canonical 不屬於 fri slot，重試路徑一樣不該碰。
    assert.doesNotMatch(calls.join('\n'), /check-market-pack\.mjs|check-sector-board\.mjs|weekly-scorecard/u)
    const receipt = JSON.parse(fs.readFileSync(path.join(f.podcastDir, '.tmp/post-close/cowork-handoff-latest.json'), 'utf8'))
    assert.equal(receipt.episode, 'ep54')
    assert.equal(receipt.status, prepareExit === 0 && checkExit === 0 ? 'RESEARCH_INPUT_READY' : 'BLOCKED')
    assert.equal(receipt.cowork_execution_verified, false)
    assert.equal(receipt.prepare_exit_code, prepareExit)
    assert.equal(receipt.check_exit_code, checkExit)
  })
}

test('P1 Friday 17:30 negative：canonical 存在但 READY witness checker 紅時 fail-closed，不靜默 SKIP', (t) => {
  const fixture = makeFixture(t, `#!/bin/bash
if [ "$1" = "--version" ]; then echo v24.13.1; exit 0; fi
printf '%s\n' "$*" >> "$(dirname "$0")/invocations"
case "$1" in
  *check-post-close-witness.mjs) exit 9 ;;
  *) exit 0 ;;
esac
  `, {
    ...fridayOptions(),
    now: '2026-09-04T17:30:00+08:00',
    postcloseCanonical: { schema_version: 'fixture' },
    existingWitness: { status: 'BLOCKED' },
  })
  assert.equal(fixture.child.status, 9, `${fixture.child.stdout}${fixture.child.stderr}`)
  assert.equal(fixture.witness.status, 'BLOCKED')
  assert.equal(fixture.witness.phase, 'post-close-ready-witness')
  assert.equal(fixture.alerts.length, 1)
  const invocations = fs.readFileSync(path.join(fixture.podcastDir, 'invocations'), 'utf8')
  assert.doesNotMatch(invocations, /collect-editorial-intake\.mjs/u)
  assert.doesNotMatch(invocations, /run-slot\.mjs/u)
})

test('P1 Wednesday：不建立 Friday-only postclose delta', (t) => {
  const fixture = makeFixture(t, `#!/bin/bash
if [ "$1" = "--version" ]; then echo v24.13.1; exit 0; fi
printf '%s\n' "$*" >> "$(dirname "$0")/invocations"
exit 0
  `)
  assert.equal(fixture.child.status, 0, `${fixture.child.stdout}${fixture.child.stderr}`)
  assert.doesNotMatch(fixture.witness.message, /postclose editorial intake/u)
  const invocations = fs.readFileSync(path.join(fixture.podcastDir, 'invocations'), 'utf8')
  assert.doesNotMatch(invocations, /editorial-intake/u)
})

// ---- T-1 lane（週二／週四只收盤前底）----
// 這條擋在 same-day gate 之前，所以測試要證明兩件事：該跑的日子真的只跑 preclose，
// 不該跑的日子完全不碰它（而不是靠後面的 gate 收拾）。

// collect 被叫到就真的把盤前底覆寫掉——「沒重收」這件事要能從檔案 bytes 反證，
// 不能只靠讀 shell 說服自己。
const T_MINUS_1_FAKE_NODE = (precloseCollectExit = 0, precloseCheckExit = 0, scorecardExit = 0, q4DueExit = 0) => `#!/bin/bash
if [ "$1" = "--version" ]; then echo v24.13.1; exit 0; fi
printf '%s\\n' "$*" >> invocations
case "$1" in
  *check-industry-q4-due.mjs) exit ${q4DueExit} ;;
  *collect-editorial-intake.mjs)
    echo '{"clobbered":"preclose"}' > "$(ls -d ep*/ | head -1)editorial-intake.preclose.json"
    exit ${precloseCollectExit} ;;
  *check-editorial-intake.mjs) exit ${precloseCheckExit} ;;
  *run-weekly-scorecard.mjs) exit ${scorecardExit} ;;
esac
exit 0
`

for (const [label, options, episodeArg] of [
  ['週二對週三集', {
    today: '2026-09-08', dow: '2',
    registryEntry: { episode: 53, air_date: '2026-09-09', weekday: 'wed', slot_type: 'wed', previous_published_episode: 'ep52' },
  }, 'ep53'],
  ['週四對週五集', {
    today: '2026-09-10', dow: '4',
    registryEntry: { episode: 54, air_date: '2026-09-11', weekday: 'fri', slot_type: 'fri', previous_published_episode: 'ep53' },
  }, 'ep54'],
]) {
  test(`T-1 lane ${label}：週二先獨立出卡，preclose 不写 T 日 witness`, t => {
    const f = makeFixture(t, T_MINUS_1_FAKE_NODE(), options)
    assert.equal(f.child.status, 0, `${f.child.stdout}${f.child.stderr}`)
    // 盤前底已凍結：只重驗，collector 一次都不叫。
    assert.deepEqual(f.lines('invocations'), [
      ...(options.dow === '2' ? [`tools/run-weekly-scorecard.mjs --episode ${episodeArg} --prepare`] : []),
      'tools/check-editorial-intake.mjs auto --phase preclose',
    ])
    // T 日 witness 不得存在：它代表「播出日盤後原料就緒」，前一天寫就是冒充。
    assert.equal(f.witnessBytesAfter, null)
    assert.equal(f.witness, null)
    assert.deepEqual(f.alerts, [])
    assert.equal(f.preclose.receipt.status, 'PRECLOSE_READY')
    assert.equal(f.preclose.receipt.episode, episodeArg)
    assert.equal(f.preclose.receipt.ran_on, options.today)
    assert.equal(f.preclose.receipt.post_close_witness_written, false)
    // 沒跑過的 collector 不給它 exit code：0 只能代表「跑了而且成功」。
    assert.equal(f.preclose.receipt.collect_disposition, 'skipped-existing')
    assert.equal(f.preclose.receipt.collect_exit_code, null)
    // 凍結原件逐 byte 不變。fake node 只要被叫到 collect 就會覆寫它，所以這條有牙。
    assert.equal(f.preclose.bytesAfter, f.preclose.bytesBefore)
  })

  test(`T-1 lane ${label}：還沒有盤前底時才 collect，並在同一輪 check`, t => {
    const f = makeFixture(t, T_MINUS_1_FAKE_NODE(), { ...options, preclose: false })
    assert.equal(f.child.status, 0, `${f.child.stdout}${f.child.stderr}`)
    assert.deepEqual(f.lines('invocations'), [
      ...(options.dow === '2' ? [`tools/run-weekly-scorecard.mjs --episode ${episodeArg} --prepare`] : []),
      // 09-08(Tue) 與 09-10(Thu) 同屬 2026-09-07 那一週，窗參數本來就一樣。
      'tools/collect-editorial-intake.mjs --episode auto --phase preclose --week 2026-09-07 --baseline 2026-09-04',
      'tools/check-editorial-intake.mjs auto --phase preclose',
    ])
    assert.equal(f.witnessBytesAfter, null)
    assert.equal(f.preclose.receipt.status, 'PRECLOSE_READY')
    assert.equal(f.preclose.receipt.episode, episodeArg)
    assert.equal(f.preclose.receipt.collect_disposition, 'ran')
    assert.equal(f.preclose.receipt.collect_exit_code, 0)
  })
}

test('T-1 baseline：雙市場公告確認 2026-09-25 休市時，排程改用最後完整交易日 2026-09-24', t => {
  const f = makeFixture(t, T_MINUS_1_FAKE_NODE(), {
    today: '2026-09-29', dow: '2', preclose: false,
    registryEntry: { episode: 59, air_date: '2026-09-30', weekday: 'wed', slot_type: 'wed', previous_published_episode: 'ep58' },
  })
  assert.equal(f.child.status, 0, `${f.child.stdout}${f.child.stderr}`)
  assert.ok(f.lines('invocations').includes(
    'tools/collect-editorial-intake.mjs --episode auto --phase preclose --week 2026-09-28 --baseline 2026-09-24',
  ))
  assert.equal(f.preclose.receipt.status, 'PRECLOSE_READY')
})

test('T-1 W04 到期：TPEx collect 失敗仍先告警研究未採用，原收料錯誤也保留', t => {
  const f = makeFixture(t, T_MINUS_1_FAKE_NODE(4, 0, 0, 3), {
    today: '2026-09-29', dow: '2', preclose: false,
    registryEntry: { episode: 59, air_date: '2026-09-30', weekday: 'wed', slot_type: 'wed', previous_published_episode: 'ep58' },
  })
  assert.equal(f.child.status, 4, `${f.child.stdout}${f.child.stderr}`)
  const calls = f.lines('invocations')
  assert.equal(calls[0], 'tools/check-industry-q4-due.mjs --episode ep59 --today 2026-09-29')
  assert.ok(calls.includes('tools/collect-editorial-intake.mjs --episode auto --phase preclose --week 2026-09-28 --baseline 2026-09-24'))
  assert.match(f.logText(), /ALERT T-1 產業地圖 W04 到期未完成：ep59/u)
  assert.match(f.logText(), /ALERT T-1 preclose lane 未完成：ep59 collect=4/u)
  assert.equal(f.witnessBytesAfter, null)
})

test('T-1 W04 桌面通知正文具名到期；其他告警仍用原通用正文且 W04 只發一次', t => {
  const options = {
    today: '2026-09-29', dow: '2', preclose: false,
    registryEntry: { episode: 59, air_date: '2026-09-30', weekday: 'wed', slot_type: 'wed', previous_published_episode: 'ep58' },
  }
  const fixture = setupFixtureDir(t, options)
  const osascript = path.join(fixture.podcastDir, 'fake-osascript.sh')
  fs.writeFileSync(osascript, '#!/bin/bash\nprintf "%s\\n" "${@: -1}" >> notification-payloads\n', { mode: 0o755 })
  const f = runTrigger(fixture, T_MINUS_1_FAKE_NODE(4, 0, 7, 3), {
    ...options, env: { PODCAST_DISABLE_DESKTOP_ALERT: '0', PODCAST_OSASCRIPT_BIN: osascript },
  })
  assert.equal(f.child.status, 4, `${f.child.stdout}${f.child.stderr}`)
  const payloads = f.lines('notification-payloads')
  assert.equal(payloads.filter((item) => item.includes('W04 到期未完成')).length, 1)
  assert.ok(payloads.includes('W04 到期未完成：ep59，請看本輪盤後紀錄'))
  assert.ok(payloads.includes('盤後流程需要檢查，請看本輪執行紀錄'))
})

test('T-1 W04 已採用：到期檢查通過，收卡與盤前底照跑', t => {
  const f = makeFixture(t, T_MINUS_1_FAKE_NODE(), {
    today: '2026-09-29', dow: '2',
    registryEntry: { episode: 59, air_date: '2026-09-30', weekday: 'wed', slot_type: 'wed', previous_published_episode: 'ep58' },
  })
  assert.equal(f.child.status, 0, `${f.child.stdout}${f.child.stderr}`)
  assert.equal(f.lines('invocations')[0], 'tools/check-industry-q4-due.mjs --episode ep59 --today 2026-09-29')
  assert.doesNotMatch(f.logText(), /產業地圖 W04 到期未完成/u)
  assert.equal(f.preclose.receipt.status, 'PRECLOSE_READY')
  assert.equal(f.witnessBytesAfter, null)
})

test('T-1 非 W04：不啟動 W04 到期檢查', t => {
  const f = makeFixture(t, T_MINUS_1_FAKE_NODE(), {
    today: '2026-09-08', dow: '2',
    registryEntry: { episode: 53, air_date: '2026-09-09', weekday: 'wed', slot_type: 'wed', previous_published_episode: 'ep52' },
  })
  assert.equal(f.child.status, 0, `${f.child.stdout}${f.child.stderr}`)
  assert.doesNotMatch(f.lines('invocations').join('\n'), /check-industry-q4-due/u)
  assert.doesNotMatch(f.logText(), /產業地圖 W04 到期未完成/u)
})

test('T-1 EP61 非 W04：仍呼叫共用檢查器，NOT_APPLICABLE 不告警且盤前收料照跑', t => {
  const f = makeFixture(t, T_MINUS_1_FAKE_NODE(), {
    today: '2026-10-06', dow: '2', preclose: false,
    registryEntry: { episode: 61, air_date: '2026-10-07', weekday: 'wed', slot_type: 'wed', previous_published_episode: 'ep60' },
  })
  assert.equal(f.child.status, 0, `${f.child.stdout}${f.child.stderr}`)
  const calls = f.lines('invocations')
  assert.equal(calls[0], 'tools/check-industry-q4-due.mjs --episode ep61 --today 2026-10-06')
  assert.ok(calls.some((call) => call.startsWith('tools/collect-editorial-intake.mjs --episode auto --phase preclose')))
  assert.doesNotMatch(f.logText(), /產業地圖 W04 到期未完成/u)
  assert.equal(f.preclose.receipt.status, 'PRECLOSE_READY')
})

test('T-1 lane wrongday：active 已排在更晚日期時，初始化 gate 擋下且不碰 preclose', t => {
  const f = makeFixture(t, T_MINUS_1_FAKE_NODE(), {
    today: '2026-09-08', dow: '2',
    registryEntry: { episode: 54, air_date: '2026-09-11', weekday: 'fri', slot_type: 'fri', previous_published_episode: 'ep53' },
  })
  assert.equal(f.child.status, 2, `${f.child.stdout}${f.child.stderr}`)
  assert.equal(f.witness.status, 'BLOCKED')
  assert.equal(f.witness.phase, 'episode-initialization')
  assert.deepEqual(f.lines('invocations'), [])
  assert.equal(f.preclose.receipt, null)
})

test('T-1 lane：EP52 及更早不適用，維持舊路徑由 same-day gate 處理', t => {
  const f = makeFixture(t, T_MINUS_1_FAKE_NODE(), {
    today: '2026-09-03', dow: '4',
    registryEntry: { episode: 52, air_date: '2026-09-04', weekday: 'fri', slot_type: 'fri', previous_published_episode: 'ep51' },
  })
  assert.equal(f.child.status, 2, `${f.child.stdout}${f.child.stderr}`)
  assert.equal(f.witness.phase, 'episode-registry')
  assert.deepEqual(f.lines('invocations'), [])
  assert.equal(f.preclose.receipt, null)
})

test('T-1 lane negative：collect 紅時 fail closed，留 BLOCKED 收據但不寫 T 日 witness', t => {
  const f = makeFixture(t, T_MINUS_1_FAKE_NODE(4), {
    today: '2026-09-08', dow: '2', preclose: false,
    registryEntry: { episode: 53, air_date: '2026-09-09', weekday: 'wed', slot_type: 'wed', previous_published_episode: 'ep52' },
  })
  assert.equal(f.child.status, 4, `${f.child.stdout}${f.child.stderr}`)
  assert.equal(f.witnessBytesAfter, null)
  assert.equal(f.preclose.receipt.status, 'BLOCKED')
  assert.equal(f.preclose.receipt.collect_disposition, 'ran')
  assert.equal(f.preclose.receipt.collect_exit_code, 4)
  assert.equal(f.preclose.receipt.check_exit_code, -1)
  // collect 紅就不跑 checker——不拿「檢查也過了」掩護沒建成的盤前底。
  assert.deepEqual(f.lines('invocations'), [
    'tools/run-weekly-scorecard.mjs --episode ep53 --prepare',
    'tools/collect-editorial-intake.mjs --episode auto --phase preclose --week 2026-09-07 --baseline 2026-09-04',
  ])
})

test('週二出卡失敗仍完成 preclose；整體回非零且不冒充 T 日 witness', t => {
  const f = makeFixture(t, T_MINUS_1_FAKE_NODE(0, 0, 7), {
    today: '2026-09-08', dow: '2',
    registryEntry: { episode: 53, air_date: '2026-09-09', weekday: 'wed', slot_type: 'wed', previous_published_episode: 'ep52' },
  })
  assert.equal(f.child.status, 7)
  assert.equal(f.preclose.receipt.status, 'PRECLOSE_READY')
  assert.equal(f.witnessBytesAfter, null)
  assert.match(f.logText(), /每週對帳單.*需處理/)
  assert.deepEqual(f.lines('invocations'), [
    'tools/run-weekly-scorecard.mjs --episode ep53 --prepare',
    'tools/check-editorial-intake.mjs auto --phase preclose',
  ])
})

test('T-1 lane negative：checker 紅時一樣 fail closed，收據記下 check exit', t => {
  const f = makeFixture(t, T_MINUS_1_FAKE_NODE(0, 6), {
    today: '2026-09-08', dow: '2',
    registryEntry: { episode: 53, air_date: '2026-09-09', weekday: 'wed', slot_type: 'wed', previous_published_episode: 'ep52' },
  })
  assert.equal(f.child.status, 6, `${f.child.stdout}${f.child.stderr}`)
  assert.equal(f.witnessBytesAfter, null)
  assert.equal(f.preclose.receipt.status, 'BLOCKED')
  // 盤前底已凍結，所以這輪沒 collect；checker 紅照樣 fail closed，原件不動。
  assert.equal(f.preclose.receipt.collect_disposition, 'skipped-existing')
  assert.equal(f.preclose.receipt.collect_exit_code, null)
  assert.equal(f.preclose.receipt.check_exit_code, 6)
  assert.equal(f.preclose.bytesAfter, f.preclose.bytesBefore)
})

test('launchd plist 明帶 >=22 的絕對 Node，不依賴預設 PATH', () => {
  const plist = fs.readFileSync(plistSource, 'utf8')
  const match = plist.match(/<string>(\/Users\/[^<]+\/node)<\/string>/)
  assert.ok(match, 'ProgramArguments 必須明帶絕對 Node path')
  assert.equal(path.isAbsolute(match[1]), true)
  if (process.platform === 'darwin' && fs.existsSync(match[1])) {
    const version = spawnSync(match[1], ['--version'], { encoding: 'utf8' }).stdout.trim()
    assert.ok(Number(version.match(/^v(\d+)/)?.[1]) >= 22, `plist Node 太舊：${version}`)
  }
})

// ---- 週三補跑格（16:00／17:30）：同一個 fixture 連跑三次 ----
// 2026-09-09(Wed) 真實現場（.tmp/post-close/2026-09-09.log）：15:01 TPEx highlight 回「查無資料」，
// collect-editorial-intake 內的兩市配對失敗 → trigger BLOCKED（phase=editorial-intake-postclose-collect，
// exit 1）；16:57 用未修改的已安裝 trigger 再跑，資料已齊 → first-delivery 寫 witness、交 brief。
// plist 新增的週三 16:00／17:30 就是把那次人工重跑變成排程。這條測試把整個現場放進同一個
// podcastDir 跑三輪，從程序外面斷言：第二輪真的重收、第三輪沒重抓、沒換 witness、沒重建 brief。

const SEQUENCE_FAKE_NODE = `#!/bin/bash
if [ "$1" = "--version" ]; then echo v24.13.1; exit 0; fi
printf '%s\\n' "$*" >> invocations
mode="$(cat fake-mode)"
case "$1" in
  *check-post-close-witness.mjs)
    # 分類當下看到的 witness bytes 留一份：證明分類讀的是「上一輪留下的」，不是本輪改寫後的。
    cp .tmp/post-close/latest.json "witness-at-classify-$mode.json"
    # 規則同真 checker（status 只收 READY／RECORDING_DATA_READY_RELEASE_BLOCKED）；
    # 真 checker 對同一份 bytes 的裁決另外在測試裡用 --podcast-dir 跑一次對照。
    /usr/bin/python3 -c 'import json,sys; w=json.load(open(".tmp/post-close/latest.json")); sys.exit(0 if w.get("status") in ("READY","RECORDING_DATA_READY_RELEASE_BLOCKED") else 1)'
    exit $? ;;
  *collect-editorial-intake.mjs)
    if [ "$mode" = "1501-tpex-missing" ]; then ${writeStepResultShell(stepResultPayloadForMarker('MARKET_PACK_FAILURE TPEX_NOT_PUBLISHED 2026-09-09'))}; echo 'MARKET_PACK_FAILURE TPEX_NOT_PUBLISHED 2026-09-09'; exit 1; fi
    if [ "$mode" = "historical-gap" ]; then ${writeStepResultShell(stepResultPayloadForMarker('MARKET_PACK_FAILURE TPEX_NOT_PUBLISHED 2026-09-08'))}; echo 'MARKET_PACK_FAILURE TPEX_NOT_PUBLISHED 2026-09-08'; exit 1; fi
    echo "{\\"run\\":\\"$mode\\"}" > ep53/editorial-intake.postclose-delta.json; exit 0 ;;
  *collect-market-pack.mjs) echo "{\\"run\\":\\"$mode\\"}" > ep53/market-pack.draft.json; exit 0 ;;
  *collect-sector-board.mjs) echo "{\\"run\\":\\"$mode\\"}" > ep53/sector-board.draft.json; exit 0 ;;
  *promote-draft.mjs) mv "ep53/$3.draft.json" "ep53/$3.json"; exit 0 ;;
  *collect-weekly-scorecard.mjs) echo "{\\"run\\":\\"$mode\\"}" > ep53/weekly-scorecard-2026-09-09-data.json; exit 0 ;;
  *run-cowork-handoff.mjs)
    # 真 prepare 在 brief 已存在時會拒絕（run-cowork-handoff.mjs：「已交接研究來源…請用 --mode check」）。
    # 這裡反過來讓它「被叫到就覆寫」：第三輪 brief bytes 不變，才是它沒被叫到的外部證據。
    mkdir -p ep53/cowork
    cp .tmp/post-close/latest.json "witness-at-handoff-$mode.json"
    /usr/bin/python3 -c 'import hashlib,json,sys; m=sys.argv[1]; b=open(".tmp/post-close/latest.json","rb").read(); json.dump({"run":m,"witness_sha256":hashlib.sha256(b).hexdigest()}, open("ep53/cowork/brief.research.json","w"))' "$mode"
    exit 0 ;;
esac
exit 0
`

function taipeiDate(isoTimestamp) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date(isoTimestamp))
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]))
  return `${values.year}-${values.month}-${values.day}`
}

// 拿真的 check-post-close-witness.mjs 對「trigger 實際寫出的那份 bytes」裁決一次。
// fixture 裡的 fake checker 只是把規則搬進 shell；真 checker 還會驗 started_at 的台北日期
// 等於 air_date，所以這裡的 registry 用 witness 自己的日期，不受測試在哪一天跑影響。
function realWitnessVerdict(t, witnessBytes) {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'post-close-witness-verdict-'))
  t.after(() => fs.rmSync(scratch, { recursive: true, force: true }))
  const witness = JSON.parse(witnessBytes)
  fs.writeFileSync(path.join(scratch, 'episode-registry.json'), `${JSON.stringify({
    schema_version: 1,
    active_episode: 'ep53',
    episodes: { ep53: { episode: 53, air_date: taipeiDate(witness.started_at), weekday: 'wed', slot_type: 'wed', previous_published_episode: 'ep52', status: 'in_production', exception: null } },
  })}\n`)
  fs.mkdirSync(path.join(scratch, '.tmp', 'post-close'), { recursive: true })
  fs.writeFileSync(path.join(scratch, '.tmp', 'post-close', 'latest.json'), witnessBytes)
  return spawnSync(process.execPath, [
    path.join(import.meta.dirname, 'check-post-close-witness.mjs'),
    '--check', '--episode', 'ep53', '--podcast-dir', scratch,
  ], { encoding: 'utf8' })
}

const WED_RAW_FIRST_CALLS = [
  'tools/check-editorial-intake.mjs auto --phase preclose',
  'tools/collect-editorial-intake.mjs --episode auto --phase postclose --week 2026-09-07 --baseline 2026-09-04',
  'tools/check-editorial-intake.mjs auto --phase postclose',
  'tools/collect-market-pack.mjs --episode ep53 --week 2026-09-07 --baseline 2026-09-04',
  'tools/check-market-pack.mjs --pack ep53/market-pack.draft.json',
  'tools/promote-draft.mjs ep53 market-pack',
  'tools/check-market-pack.mjs --pack ep53/market-pack.json',
  'tools/collect-sector-board.mjs --episode ep53 --baseline 2026-09-04 --end 2026-09-09',
  'tools/check-sector-board.mjs --scan ep53/sector-board.draft.json --market-pack ep53/market-pack.json',
  'tools/promote-draft.mjs ep53 sector-board',
  'tools/check-sector-board.mjs --scan ep53/sector-board.json --market-pack ep53/market-pack.json',
  'tools/collect-weekly-scorecard.mjs --episode ep53',
  'tools/verify-weekly-scorecard.mjs --episode ep53 --data-only',
  'tools/run-slot.mjs --episode auto --lane recording --dry-run --week 2026-09-07 --baseline 2026-09-04 --end 2026-09-09',
  'tools/run-slot.mjs --episode auto --lane recording --week 2026-09-07 --baseline 2026-09-04 --end 2026-09-09',
  'tools/strategy-evaluation-loop.mjs --as-of 2026-09-09',
  'tools/run-cowork-handoff.mjs --episode ep53 --phase research --mode prepare',
  'tools/check-cowork-brief.mjs --episode ep53 --phase research --check',
]
const WED_DELIVERED_RETRY_CALLS = [
  'tools/check-post-close-witness.mjs --check --episode ep53',
  'tools/check-editorial-intake.mjs auto --phase preclose',
  'tools/check-editorial-intake.mjs auto --phase postclose',
  'tools/check-market-pack.mjs --pack ep53/market-pack.json',
  'tools/check-sector-board.mjs --scan ep53/sector-board.json --market-pack ep53/market-pack.json',
  'tools/verify-weekly-scorecard.mjs --episode ep53 --data-only',
  'tools/check-cowork-brief.mjs --episode ep53 --phase research --check --allow-late-preview',
]
const WED_CANONICALS = [
  'ep53/editorial-intake.postclose-delta.json',
  'ep53/market-pack.json',
  'ep53/sector-board.json',
  'ep53/weekly-scorecard-2026-09-09-data.json',
]

test('週三補跑格：15:01 PENDING → 16:00 補跑 first-delivery 交付 → 17:30 delivered 只重驗，不重抓、不換 witness、不重建 brief', t => {
  const fixture = setupFixtureDir(t, WEDNESDAY_EP53)
  const at = (relative) => path.join(fixture.podcastDir, relative)
  const setMode = (mode) => fs.writeFileSync(at('fake-mode'), mode)
  const takeInvocations = () => {
    const file = at('invocations')
    const calls = fs.existsSync(file) ? fs.readFileSync(file, 'utf8').trim().split('\n') : []
    if (fs.existsSync(file)) fs.unlinkSync(file)
    return calls
  }
  const witnessBytes = () => fs.readFileSync(at('.tmp/post-close/latest.json'), 'utf8')

  // 15:01：TPEx 缺 → collect-editorial-intake 非零 → PENDING。phase／exit 與真 log 同。
  setMode('1501-tpex-missing')
  const first = runTrigger(fixture, SEQUENCE_FAKE_NODE, WEDNESDAY_EP53)
  assert.equal(first.child.status, 1, `${first.child.stdout}${first.child.stderr}`)
  assert.equal(first.witness.status, 'PENDING_OFFICIAL_DATA')
  assert.equal(first.witness.phase, 'editorial-intake-postclose-collect')
  assert.equal(first.witness.exit_code, 1)
  assert.equal(first.alerts.length, 1)
  const scorecard = WED_CANONICALS.at(-1)
  assert.deepEqual(takeInvocations(), [WED_RAW_FIRST_CALLS[0], ...Array(3).fill(WED_RAW_FIRST_CALLS[1]),
    ...WED_RAW_FIRST_CALLS.filter(call => call.includes('weekly-scorecard'))])
  assert.equal(JSON.parse(first.read(scorecard)).run, '1501-tpex-missing')
  for (const relative of [...WED_CANONICALS.slice(0, -1), 'ep53/cowork/brief.research.json', '.tmp/post-close/cowork-handoff-latest.json']) {
    assert.equal(fs.existsSync(at(relative)), false, `${relative} 不該在 15:01 失敗後存在`)
  }
  assert.match(first.logText(), /RAW_FIRST_MODE=first-delivery reason=no-witness/u)
  const blockedWitnessBytes = witnessBytes()
  const blockedVerdict = realWitnessVerdict(t, blockedWitnessBytes)
  assert.equal(blockedVerdict.status, 1, blockedVerdict.stdout)
  assert.match(blockedVerdict.stderr, /status 只能是 READY 或 RECORDING_DATA_READY_RELEASE_BLOCKED/u)

  // 16:00：資料已齊。分類看到的是 15:01 留下的 PENDING bytes → first-delivery → 全套原料 → witness → brief。
  setMode('1600-retry')
  const second = runTrigger(fixture, SEQUENCE_FAKE_NODE, { ...WEDNESDAY_EP53, now: '2026-09-09T16:00:00+08:00' })
  assert.equal(second.child.status, 0, `${second.child.stdout}${second.child.stderr}`)
  assert.deepEqual(takeInvocations(), ['tools/check-post-close-witness.mjs --check --episode ep53',
    ...WED_RAW_FIRST_CALLS.filter(call => !call.includes('collect-weekly-scorecard'))])
  assert.equal(fs.readFileSync(at('witness-at-classify-1600-retry.json'), 'utf8'), blockedWitnessBytes)
  assert.match(second.logText(), /RAW_FIRST_MODE=first-delivery reason=witness-checker-exit-1/u)
  assert.equal(second.witness.status, 'RECORDING_DATA_READY_RELEASE_BLOCKED')
  assert.equal(second.witness.phase, 'release-best-effort')
  assert.notEqual(second.witness.run_id, first.witness.run_id)
  const deliveredWitnessBytes = witnessBytes()
  assert.equal(fs.readFileSync(at('witness-at-handoff-1600-retry.json'), 'utf8'), deliveredWitnessBytes)
  const brief = JSON.parse(fs.readFileSync(at('ep53/cowork/brief.research.json'), 'utf8'))
  assert.deepEqual(brief, { run: '1600-retry', witness_sha256: digest(deliveredWitnessBytes) })
  const receiptAfterSecond = fs.readFileSync(at('.tmp/post-close/cowork-handoff-latest.json'), 'utf8')
  assert.equal(JSON.parse(receiptAfterSecond).status, 'RESEARCH_INPUT_READY')
  assert.equal(JSON.parse(receiptAfterSecond).run_id, second.witness.run_id)
  const canonicalBytes = Object.fromEntries(WED_CANONICALS.map((relative) => [relative, fs.readFileSync(at(relative), 'utf8')]))
  for (const [relative, bytes] of Object.entries(canonicalBytes)) assert.equal(JSON.parse(bytes).run, relative === scorecard ? '1501-tpex-missing' : '1600-retry', relative)
  assert.equal(fs.existsSync(at('ep53/market-pack.draft.json')), false)
  assert.equal(fs.existsSync(at('ep53/sector-board.draft.json')), false)
  // alerts 目錄是累積的：16:00 成功不新增，仍只有 15:01 那一份。
  assert.deepEqual(second.alerts, first.alerts)
  const deliveredVerdict = realWitnessVerdict(t, deliveredWitnessBytes)
  assert.equal(deliveredVerdict.status, 0, deliveredVerdict.stderr)
  assert.match(deliveredVerdict.stdout, /POST_CLOSE_WITNESS_PASS ep53 .*status=RECORDING_DATA_READY_RELEASE_BLOCKED/u)

  // 17:30：合法 witness＋brief → delivered → 唯讀重驗。collector／prepare 若被叫到會把 bytes 蓋成 run=1730-retry。
  setMode('1730-retry')
  const third = runTrigger(fixture, SEQUENCE_FAKE_NODE, { ...WEDNESDAY_EP53, now: '2026-09-09T17:30:00+08:00' })
  assert.equal(third.child.status, 0, `${third.child.stdout}${third.child.stderr}`)
  assert.deepEqual(takeInvocations(), WED_DELIVERED_RETRY_CALLS)
  assert.equal(fs.readFileSync(at('witness-at-classify-1730-retry.json'), 'utf8'), deliveredWitnessBytes)
  assert.equal(witnessBytes(), deliveredWitnessBytes)
  assert.equal(digest(witnessBytes()), digest(deliveredWitnessBytes))
  for (const [relative, bytes] of Object.entries(canonicalBytes)) {
    assert.equal(fs.readFileSync(at(relative), 'utf8'), bytes, `${relative} 在 17:30 被重抓`)
  }
  assert.deepEqual(JSON.parse(fs.readFileSync(at('ep53/cowork/brief.research.json'), 'utf8')), brief)
  assert.equal(fs.readFileSync(at('.tmp/post-close/cowork-handoff-latest.json'), 'utf8'), receiptAfterSecond)
  assert.equal(fs.existsSync(at('witness-at-handoff-1730-retry.json')), false)
  assert.deepEqual(third.alerts, first.alerts)
  assert.match(third.logText(), /RETRY_NOOP ep53/u)
  assert.doesNotMatch(third.logText(), /RETRY_BLOCKED/u)
})

// 兩格補跑都失敗也不能假綠：16:00 資料仍缺 → 再 BLOCKED；17:30 才齊 → first-delivery。
// 中間每一輪的 witness 都是 BLOCKED（不是合法當日 witness），所以後一輪永遠允許重收。
test('週三補跑格：15:01、16:00 連續 BLOCKED 時 17:30 仍走 first-delivery，不會被前一輪的 BLOCKED witness 判成已交付', t => {
  const fixture = setupFixtureDir(t, WEDNESDAY_EP53)
  const at = (relative) => path.join(fixture.podcastDir, relative)
  const setMode = (mode) => fs.writeFileSync(at('fake-mode'), mode)
  setMode('historical-gap')
  const first = runTrigger(fixture, SEQUENCE_FAKE_NODE, WEDNESDAY_EP53)
  assert.equal(first.child.status, 1)
  setMode('historical-gap')
  const second = runTrigger(fixture, SEQUENCE_FAKE_NODE, { ...WEDNESDAY_EP53, now: '2026-09-09T16:00:00+08:00' })
  assert.equal(second.child.status, 1, `${second.child.stdout}${second.child.stderr}`)
  assert.equal(second.witness.status, 'BLOCKED')
  assert.notEqual(second.witness.run_id, first.witness.run_id)
  assert.equal(second.alerts.length, 2)
  assert.equal(fs.existsSync(at('ep53/cowork/brief.research.json')), false)
  setMode('1730-retry')
  const third = runTrigger(fixture, SEQUENCE_FAKE_NODE, { ...WEDNESDAY_EP53, now: '2026-09-09T17:30:00+08:00' })
  assert.equal(third.child.status, 0, `${third.child.stdout}${third.child.stderr}`)
  assert.equal(third.witness.status, 'RECORDING_DATA_READY_RELEASE_BLOCKED')
  assert.equal(JSON.parse(fs.readFileSync(at('ep53/cowork/brief.research.json'), 'utf8')).run, '1730-retry')
  for (const relative of WED_CANONICALS) assert.equal(JSON.parse(fs.readFileSync(at(relative), 'utf8')).run,
    relative === WED_CANONICALS.at(-1) ? 'historical-gap' : '1730-retry', relative)
  assert.equal(third.alerts.length, 2)
  assert.match(third.logText(), /RAW_FIRST_MODE=first-delivery reason=witness-checker-exit-1/u)
})

// plist 用真 parser（python plistlib）解析，不靠 regex／字串 grep。週三 15:01＋16:00＋17:30，
// 週二／四／五既有格一格不動；每格只有 Weekday/Hour/Minute（多一個 Day 之類的 wildcard
// 就會變成每天都響）；補跑格都落在它要餵的 Cowork 時段（16:30／18:30）之前。
test('launchd plist 真解析：週三五各有五次機會，最後重試在 Cowork 18:30 前', () => {
  const child = spawnSync('/usr/bin/python3', ['-c', 'import json, plistlib, sys; print(json.dumps(plistlib.load(open(sys.argv[1], "rb"))))', plistSource], { encoding: 'utf8' })
  assert.equal(child.status, 0, child.stderr)
  const plist = JSON.parse(child.stdout)
  assert.equal(plist.Label, 'com.jiucai.podcast.postclose')
  assert.equal(plist.RunAtLoad, false)
  for (const entry of plist.StartCalendarInterval) {
    assert.deepEqual(Object.keys(entry).sort(), ['Hour', 'Minute', 'Weekday'], JSON.stringify(entry))
  }
  const slots = plist.StartCalendarInterval.map(({ Weekday, Hour, Minute }) => `${Weekday}@${String(Hour).padStart(2, '0')}:${String(Minute).padStart(2, '0')}`)
  assert.equal(new Set(slots).size, slots.length, '排程有重複格')
  assert.deepEqual([...slots].sort(), [
    '2@18:30', '2@20:30',
    '3@15:01', '3@16:00', '3@17:00', '3@17:30', '3@18:00',
    '4@18:30',
    '5@15:30', '5@16:00', '5@17:00', '5@17:30', '5@18:00',
  ])
  // cowork-workflow.md §Scheduled：Cowork 週三 16:30 開始、18:30 補跑（UTC cron 30 8,10 * * 3,5）。
  const minutes = (slot) => { const [hour, minute] = slot.split('@')[1].split(':').map(Number); return hour * 60 + minute }
  const wednesday = slots.filter((slot) => slot.startsWith('3@')).map(minutes).sort((a, b) => a - b)
  assert.deepEqual(wednesday, [15 * 60 + 1, 16 * 60, 17 * 60, 17 * 60 + 30, 18 * 60])
  const friday = slots.filter((slot) => slot.startsWith('5@')).map(minutes).sort((a, b) => a - b)
  assert.deepEqual(friday, [15 * 60 + 30, 16 * 60, 17 * 60, 17 * 60 + 30, 18 * 60])
  assert.ok(wednesday.at(-1) < 18 * 60 + 30 && friday.at(-1) < 18 * 60 + 30)
  assert.ok(wednesday[0] < 16 * 60 + 30 && wednesday[1] < 16 * 60 + 30, '15:01／16:00 要在 Cowork 16:30 前')
  assert.ok(wednesday[2] > 16 * 60 + 30 && wednesday[2] < 18 * 60 + 30, '17:00 要在 Cowork 16:30 後、18:30 前')
  assert.ok(wednesday[3] > 16 * 60 + 30 && wednesday[3] < 18 * 60 + 30, '17:30 要在 Cowork 16:30 後、18:30 前')
  assert.equal(plist.ProgramArguments[0], '/bin/bash')
  assert.equal(path.isAbsolute(plist.ProgramArguments[1]), true)
  assert.equal(path.basename(plist.ProgramArguments[1]), 'post-close-trigger.sh')
  if (fs.existsSync(plist.ProgramArguments[1])) {
    assert.equal(fs.realpathSync(plist.ProgramArguments[1]), fs.realpathSync(triggerSource))
  }
  if (process.platform === 'darwin') {
    const lint = spawnSync('/usr/bin/plutil', ['-lint', plistSource], { encoding: 'utf8' })
    assert.equal(lint.status, 0, lint.stdout + lint.stderr)
  }
})

// EP54 事故回歸：raw 已凍結、recording/config 中斷，不能再重收 raw，
// 也不能因 canonical 存在就省略剩下工序。真 shell／假下游；不是正式行情驗收。
const RESUME_FRIDAY_EP54 = {
  today: '2026-09-11', dow: '5', now: '2026-09-11T17:16:00+08:00',
  registryEntry: { episode: 54, air_date: '2026-09-11', weekday: 'fri', slot_type: 'fri', previous_published_episode: 'ep53' },
}
const RESUME_DELTA = { schema_version: 'fixture', frozen_at: '2026-09-11T16:57:00+08:00', source_sha256: 'fixture-original-source' }
const RESUME_SOURCE = '{"fixture":"original-postclose-source","date":"20260911"}\n'
const RESUME_BLOCKED_WITNESS = { schema_version: 'fixture', status: 'BLOCKED', phase: 'recording-dry-run', run_id: 'before-resume' }
const RESUME_FAKE_NODE = ({
  witnessExit = 9, postcloseExit = 0, dryExit = 0, recordingExit = 0,
  evaluationExit = 0, handoffExit = 0, briefCheckExit = 0,
  revealPrepareExit = 0, definitionExit = 0, adjudicationExit = 0,
} = {}) => `#!/bin/bash
if [ "$1" = "--version" ]; then echo v24.13.1; exit 0; fi
printf '%s\\n' "$*" >> invocations
case "$1" in
  *check-post-close-witness.mjs) exit ${witnessExit} ;;
  *check-editorial-intake.mjs)
    if [[ "$*" == *"--phase postclose"* ]]; then exit ${postcloseExit}; fi
    exit 0 ;;
  *collect-editorial-intake.mjs)
    printf '%s\\n' '{"clobbered":true}' > ep54/editorial-intake.preclose.json
    printf '%s\\n' '{"clobbered":true}' > ep54/editorial-intake.postclose-delta.json
    exit 97 ;;
  *prepare-reveal-inputs.mjs)
    if [ ${revealPrepareExit} -ne 0 ]; then exit ${revealPrepareExit}; fi
    if [[ "$*" == *"--write"* ]]; then printf '%s\\n' '{"fixture":"fresh-definition"}' > ep54/definition-lock.json; fi
    exit 0 ;;
  *check-definition-lock.mjs) exit ${definitionExit} ;;
  *init-reveal-adjudication.mjs)
    if [ ${adjudicationExit} -ne 0 ]; then exit ${adjudicationExit}; fi
    printf '%s\\n' '{"fixture":"fresh-adjudication"}' > ep54/reveal-adjudication.json
    exit 0 ;;
  *run-slot.mjs)
    if [[ "$*" == *"--dry-run"* ]]; then exit ${dryExit}; fi
    exit ${recordingExit} ;;
  *strategy-evaluation-loop.mjs) exit ${evaluationExit} ;;
  *run-cowork-handoff.mjs)
    cp .tmp/post-close/latest.json witness-at-resume-handoff.json
    exit ${handoffExit} ;;
  *check-cowork-brief.mjs) exit ${briefCheckExit} ;;
esac
exit 0
`

function resumeFixture(t, { now, ...options } = {}) {
  return setupFixtureDir(t, {
    ...RESUME_FRIDAY_EP54,
    postcloseCanonical: RESUME_DELTA,
    existingWitness: RESUME_BLOCKED_WITNESS,
    existingFiles: { 'ep54/editorial-intake-sources/postclose/market-pack.postclose.json': RESUME_SOURCE },
    ...options,
  })
}

function assertResumeRawPreserved(f) {
  assert.equal(f.preclose.bytesAfter, f.preclose.bytesBefore)
  assert.equal(f.read('ep54/editorial-intake.postclose-delta.json'), `${JSON.stringify(RESUME_DELTA, null, 2)}\n`)
  assert.equal(f.read('ep54/editorial-intake-sources/postclose/market-pack.postclose.json'), RESUME_SOURCE)
  assert.doesNotMatch(f.lines('invocations').join('\n'), /collect-|promote-draft|--lane release/u)
}

for (const time of ['17:16', '17:30']) {
  for (const witnessState of ['blocked', 'missing']) {
    test(`RESUME_AFTER_RAW EP54 ${time} ${witnessState} witness：重驗既有raw後續recording與交接，原preclose/delta bytes不變`, t => {
      const fixture = resumeFixture(t, { existingWitness: witnessState === 'missing' ? null : RESUME_BLOCKED_WITNESS })
      const f = runTrigger(fixture, RESUME_FAKE_NODE(), { ...RESUME_FRIDAY_EP54, now: `2026-09-11T${time}:00+08:00` })
      assert.equal(f.child.status, 0, `${f.child.stdout}${f.child.stderr}`)
      assertResumeRawPreserved(f)
      assert.deepEqual(f.lines('invocations'), [
        ...(witnessState === 'blocked' ? ['tools/check-post-close-witness.mjs --check --episode ep54'] : []),
        'tools/check-editorial-intake.mjs auto --phase preclose',
        'tools/check-editorial-intake.mjs auto --phase postclose',
        'tools/check-post-close-witness.mjs --check --episode ep54',
        'tools/prepare-reveal-inputs.mjs --episode ep54 --source previous-window --price-start 2026-09-04 --write',
        'tools/check-definition-lock.mjs ep54',
        'tools/init-reveal-adjudication.mjs ep54',
        'tools/run-slot.mjs --episode auto --lane recording --dry-run --week 2026-09-07 --baseline 2026-09-04 --end 2026-09-11',
        'tools/run-slot.mjs --episode auto --lane recording --week 2026-09-07 --baseline 2026-09-04 --end 2026-09-11',
        'tools/strategy-evaluation-loop.mjs --as-of 2026-09-11',
        'tools/run-cowork-handoff.mjs --episode ep54 --phase research --mode prepare',
        'tools/check-cowork-brief.mjs --episode ep54 --phase research --check',
      ])
      assert.match(f.logText(), /RESUME_AFTER_RAW ep54/u)
      assert.equal(f.witness.status, 'RECORDING_DATA_READY_RELEASE_BLOCKED')
      assert.equal(f.witness.recording_lane_exit_code, 0)
      assert.equal(f.witness.release_lane_exit_code, -1)
      assert.notEqual(f.witnessBytesAfter, f.witnessBytesBefore)
      assert.equal(f.read('witness-at-resume-handoff.json'), f.witnessBytesAfter, '交接後不得再換 witness bytes')
      const receipt = JSON.parse(f.read('.tmp/post-close/cowork-handoff-latest.json'))
      assert.equal(receipt.episode, 'ep54')
      assert.equal(receipt.status, 'RESEARCH_INPUT_READY')
      assert.equal(receipt.run_id, f.witness.run_id)
      assert.equal(receipt.cowork_execution_verified, false)
    })
  }

  for (const [failure, controls, exitCode, phase] of [
    ['postclose-check', { postcloseExit: 8 }, 8, 'editorial-intake-postclose-check'],
    ['recording-dry-run', { dryExit: 6 }, 6, 'recording-dry-run'],
    ['recording-producer', { recordingExit: 7 }, 7, 'recording-producer'],
  ]) {
    test(`RESUME_AFTER_RAW EP54 ${time} ${failure}失敗：保留raw、BLOCKED，evaluation/交接不先跑`, t => {
      const f = runTrigger(resumeFixture(t), RESUME_FAKE_NODE(controls), { ...RESUME_FRIDAY_EP54, now: `2026-09-11T${time}:00+08:00` })
      assert.equal(f.child.status, exitCode, `${f.child.stdout}${f.child.stderr}`)
      assertResumeRawPreserved(f)
      assert.equal(f.witness.status, 'BLOCKED')
      assert.equal(f.witness.phase, phase)
      assert.equal(f.witness.exit_code, exitCode)
      assert.doesNotMatch(f.lines('invocations').join('\n'), /strategy-evaluation-loop|run-cowork-handoff|check-cowork-brief/u)
      assert.equal(f.read('.tmp/post-close/cowork-handoff-latest.json'), null)
      if (failure === 'postclose-check') assert.doesNotMatch(f.lines('invocations').join('\n'), /run-slot/u)
    })
  }

  for (const artifact of ['brief', 'staged']) {
    for (const witnessState of ['blocked', 'missing']) {
      test(`RESUME_AFTER_RAW EP54 ${time} 已有${artifact}與${witnessState} witness：保留所有來源，不重新交接或改witness`, t => {
        const protectedFile = artifact === 'brief' ? 'ep54/cowork/brief.research.json' : 'ep54/cowork/staged/research-pack.md'
        const protectedBytes = artifact === 'brief' ? '{"fixture":"already-exposed-brief"}\n' : '# 已交付研究\n保留原版本\n'
        const fixture = resumeFixture(t, {
          existingWitness: witnessState === 'missing' ? null : RESUME_BLOCKED_WITNESS,
          existingFiles: {
            'ep54/editorial-intake-sources/postclose/market-pack.postclose.json': RESUME_SOURCE,
            [protectedFile]: protectedBytes,
          },
        })
        const f = runTrigger(fixture, RESUME_FAKE_NODE(), { ...RESUME_FRIDAY_EP54, now: `2026-09-11T${time}:00+08:00` })
        assert.notEqual(f.child.status, 0, `${f.child.stdout}${f.child.stderr}`)
        assertResumeRawPreserved(f)
        assert.equal(f.witnessBytesAfter, f.witnessBytesBefore, '已被消費的 witness bytes／缺檔狀態不得被新 BLOCKED 覆寫')
        assert.equal(f.read(protectedFile), protectedBytes)
        assert.doesNotMatch(f.lines('invocations').join('\n'), /run-slot|strategy-evaluation-loop|run-cowork-handoff/u)
        assert.equal(f.read('.tmp/post-close/cowork-handoff-latest.json'), null)
      })
    }
  }

  test(`RESUME_AFTER_RAW EP52 ${time}：既有raw但witness RED仍fail-closed，不追溯套用EP53+續跑`, t => {
    const options = { ...fridayOptions(), now: `2026-09-04T${time}:00+08:00`, postcloseCanonical: RESUME_DELTA, existingWitness: RESUME_BLOCKED_WITNESS }
    const f = makeFixture(t, RESUME_FAKE_NODE(), options)
    assert.equal(f.child.status, 9, `${f.child.stdout}${f.child.stderr}`)
    assert.equal(f.preclose.bytesAfter, f.preclose.bytesBefore)
    assert.equal(f.read('ep52/editorial-intake.postclose-delta.json'), `${JSON.stringify(RESUME_DELTA, null, 2)}\n`)
    assert.equal(f.witness.status, 'BLOCKED')
    assert.equal(f.witness.phase, 'post-close-ready-witness')
    assert.doesNotMatch(f.lines('invocations').join('\n'), /collect-|run-slot|strategy-evaluation-loop|run-cowork-handoff/u)
    assert.doesNotMatch(f.logText(), /RESUME_AFTER_RAW ep52/u)
  })
}

test('REVEAL_INPUTS EP54：prepare或definition checker失敗就BLOCKED，不進recording、初始化裁定或交Cowork', t => {
  for (const [controls, exitCode, phase] of [
    [{ revealPrepareExit: 11 }, 11, 'reveal-inputs-prepare'],
    [{ definitionExit: 12 }, 12, 'definition-lock-check'],
  ]) {
    const f = runTrigger(resumeFixture(t), RESUME_FAKE_NODE(controls), RESUME_FRIDAY_EP54)
    assert.equal(f.child.status, exitCode, `${f.child.stdout}${f.child.stderr}`)
    assertResumeRawPreserved(f)
    assert.equal(f.witness.status, 'BLOCKED')
    assert.equal(f.witness.phase, phase)
    assert.equal(f.witness.exit_code, exitCode)
    const calls = f.lines('invocations').join('\n')
    assert.match(calls, /prepare-reveal-inputs\.mjs --episode ep54 --source previous-window --price-start 2026-09-04 --write/u)
    assert.doesNotMatch(calls, /init-reveal-adjudication|run-slot|strategy-evaluation-loop|run-cowork-handoff|check-cowork-brief/u)
    if (phase === 'reveal-inputs-prepare') assert.doesNotMatch(calls, /check-definition-lock/u)
    else assert.match(calls, /check-definition-lock\.mjs ep54/u)
    assert.equal(f.read('.tmp/post-close/cowork-handoff-latest.json'), null)
  }
})

test('REVEAL_INPUTS EP54：缺裁定檔時初始化失敗就BLOCKED，不進recording或交Cowork', t => {
  const f = runTrigger(resumeFixture(t), RESUME_FAKE_NODE({ adjudicationExit: 13 }), RESUME_FRIDAY_EP54)
  assert.equal(f.child.status, 13, `${f.child.stdout}${f.child.stderr}`)
  assertResumeRawPreserved(f)
  assert.equal(f.witness.status, 'BLOCKED')
  assert.equal(f.witness.phase, 'reveal-adjudication-init')
  assert.equal(f.witness.exit_code, 13)
  const calls = f.lines('invocations')
  assert.deepEqual(calls.slice(-3), [
    'tools/prepare-reveal-inputs.mjs --episode ep54 --source previous-window --price-start 2026-09-04 --write',
    'tools/check-definition-lock.mjs ep54',
    'tools/init-reveal-adjudication.mjs ep54',
  ])
  assert.doesNotMatch(calls.join('\n'), /run-slot|strategy-evaluation-loop|run-cowork-handoff|check-cowork-brief/u)
  assert.equal(f.read('ep54/reveal-adjudication.json'), null)
  assert.equal(f.read('.tmp/post-close/cowork-handoff-latest.json'), null)
})

test('REVEAL_INPUTS EP54：既有definition-lock只check、既有裁定不init，完整保留bytes後再recording', t => {
  const definitionBytes = '{"fixture":"frozen-definition","price_start":"2026-09-04(Fri)"}\n'
  const adjudicationBytes = '{"fixture":"existing-adjudication","decisions":["preserve"]}\n'
  const fixture = resumeFixture(t, { existingFiles: {
    'ep54/editorial-intake-sources/postclose/market-pack.postclose.json': RESUME_SOURCE,
    'ep54/definition-lock.json': definitionBytes,
    'ep54/reveal-adjudication.json': adjudicationBytes,
  } })
  const f = runTrigger(fixture, RESUME_FAKE_NODE(), RESUME_FRIDAY_EP54)
  assert.equal(f.child.status, 0, `${f.child.stdout}${f.child.stderr}`)
  assertResumeRawPreserved(f)
  const calls = f.lines('invocations')
  assert.ok(calls.includes('tools/prepare-reveal-inputs.mjs --episode ep54 --source previous-window --price-start 2026-09-04 --check'))
  assert.ok(calls.includes('tools/check-definition-lock.mjs ep54'))
  assert.doesNotMatch(calls.join('\n'), /--write|init-reveal-adjudication/u)
  assert.ok(calls.indexOf('tools/check-definition-lock.mjs ep54') < calls.findIndex(value => value.includes('run-slot.mjs')))
  assert.equal(f.read('ep54/definition-lock.json'), definitionBytes)
  assert.equal(f.read('ep54/reveal-adjudication.json'), adjudicationBytes)
  assert.equal(f.witness.status, 'RECORDING_DATA_READY_RELEASE_BLOCKED')
  assert.equal(f.read('witness-at-resume-handoff.json'), f.witnessBytesAfter)
})

// EP62 2026-10-09（國慶補假週五）：T−1 週四沒建 preclose，週五也走已驗 late-start，不硬驗 preclose。
test('EP62 週五 late-start：已驗 late-start 取代 preclose/postclose 後照常交接', t => {
  const lateStartBytes = '{"schema_version":"editorial-intake/late-start-v1","episode":"EP62","phase":"late-start"}\n'
  const f = makeFixture(t, RAW_FIRST_FAKE_NODE(0, 0), {
    today: '2026-10-09', dow: '5', now: '2026-10-09T17:00:00+08:00', preclose: false,
    registryEntry: { episode: 62, air_date: '2026-10-09', weekday: 'fri', slot_type: 'fri', previous_published_episode: 'ep61' },
    existingFiles: { 'ep62/editorial-intake.late-start.json': lateStartBytes },
  })
  const calls = f.lines('invocations')
  assert.ok(calls.includes('tools/check-editorial-intake.mjs auto --phase late-start'), calls.join('\n'))
  assert.doesNotMatch(calls.join('\n'), /--phase (?:preclose|postclose)/u)
  assert.equal(f.read('ep62/editorial-intake.late-start.json'), lateStartBytes)
  assert.equal(f.read('ep62/editorial-intake.postclose-delta.json'), null)
  assert.doesNotMatch(f.logText(), /preclose editorial intake checker 未通過/u)
})

test('EP62 週五 late-start negative：與 preclose 並存時停止，不混用候選底', t => {
  const f = makeFixture(t, RAW_FIRST_FAKE_NODE(0, 0), {
    today: '2026-10-09', dow: '5', now: '2026-10-09T17:00:00+08:00', preclose: true,
    registryEntry: { episode: 62, air_date: '2026-10-09', weekday: 'fri', slot_type: 'fri', previous_published_episode: 'ep61' },
    existingFiles: { 'ep62/editorial-intake.late-start.json': '{"phase":"late-start"}\n' },
  })
  assert.equal(f.child.status, 2, `${f.child.stdout}${f.child.stderr}`)
  assert.equal(f.witness.phase, 'editorial-intake-provenance-conflict')
})

test('EP62 週五重試：late-start 集補跑交接只驗 late-start，不因 preclose ENOENT 空轉', t => {
  const f = makeFixture(t, RETRY_FAKE_NODE('if [[ "$*" == *"--phase preclose"* ]]; then echo "preclose ENOENT" >&2; exit 1; fi'), {
    today: '2026-10-09', dow: '5', now: '2026-10-09T17:10:00+08:00', preclose: false,
    registryEntry: { episode: 62, air_date: '2026-10-09', weekday: 'fri', slot_type: 'fri', previous_published_episode: 'ep61' },
    existingWitness: CURRENT_WITNESS,
    existingFiles: {
      '.tmp/post-close/cowork-handoff-latest.json': BLOCKED_RECEIPT('ep62'),
      'ep62/editorial-intake.late-start.json': '{"phase":"late-start"}\n',
    },
  })
  const calls = f.lines('invocations')
  assert.ok(calls.includes('tools/check-editorial-intake.mjs auto --phase late-start'), calls.join('\n'))
  assert.doesNotMatch(calls.join('\n'), /--phase (?:preclose|postclose)/u)
  assert.ok(calls.includes('tools/run-cowork-handoff.mjs --episode ep62 --phase research --mode prepare'), calls.join('\n'))
  assert.doesNotMatch(f.logText(), /RETRY_BLOCKED/u)
})


test('IMAP_NOT_YET 可重試：post-close 保留 witness，不寫交接失敗收據／不發故障通知', t => {
  const f = makeFixture(t, RAW_FIRST_FAKE_NODE(75, -1), WEDNESDAY_EP53)
  assert.equal(f.child.status, 0, f.child.stderr)
  assert.equal(f.lines('invocations').some(line => line.includes('check-cowork-brief.mjs')), false)
  assert.equal(fs.existsSync(path.join(f.podcastDir, '.tmp/post-close/cowork-handoff-latest.json')), false)
  assert.deepEqual(f.alerts, [])
  assert.equal(digest(fs.readFileSync(path.join(f.podcastDir, 'witness-at-handoff.json'))), digest(f.witnessBytesAfter))
})

test('bug7: official postclose data pending preserves failed command exit and retries in same tree', t => {
 const f=setupFixtureDir(t,{registryEntry:{episode:54,air_date:'2026-08-28',weekday:'fri',slot_type:'fri'}})
 const pending=runTrigger(f,`#!/bin/bash
 if [ "$1" = "--version" ]; then echo v24.13.1; exit 0; fi
 echo "$*" >> calls.log
 if [[ "$*" == *collect-editorial-intake.mjs* && "$*" == *postclose* ]]; then
   ${writeStepResultShell(stepResultPayloadForMarker('MARKET_PACK_FAILURE TPEX_NOT_PUBLISHED 2026-08-28'))}
   echo 'MARKET_PACK_FAILURE TPEX_NOT_PUBLISHED 2026-08-28'; exit 1
 fi
 exit 0
 `,{today:'2026-08-28',dow:'5',now:'2026-08-28T15:40:00+08:00'})
 assert.equal(pending.child.status,1,pending.logText())
 assert.equal(pending.witness.status,'PENDING_OFFICIAL_DATA')
 assert.equal(pending.witness.exit_code,1)
 assert.doesNotMatch(pending.lines('calls.log').join('\n'),/run-slot.mjs/)
 const next=runTrigger(f,`#!/bin/bash
 if [ "$1" = "--version" ]; then echo v24.13.1; exit 0; fi
 echo "$*" >> calls.log
 exit 0
 `,{today:'2026-08-28',dow:'5',now:'2026-08-28T15:50:00+08:00'})
 assert.equal(next.child.status,0)
 assert.ok(next.lines('calls.log').some(line=>line.includes('collect-editorial-intake.mjs')&&line.includes('postclose')))
})
test('bug7: dense but finite formal retry calendar covers official-data gap',()=>{
 const timer=fs.readFileSync(path.resolve(import.meta.dirname,'../..','deploy/systemd-user-formal/jcv-podcast-postclose.timer'),'utf8')
 for(const day of ['Wed','Fri'])for(const time of ['15:40','15:50','16:10','16:20','16:30','16:40','16:50','17:10','17:20','17:40','17:50'])assert.ok(timer.includes(`OnCalendar=${day} *-*-* ${time}:00 Asia/Taipei`),`${day} ${time}`)
 assert.doesNotMatch(timer,/OnUnitActiveSec|OnCalendar=(?:Wed|Fri).* (?:19|20|21):/)
})

test('bug7: Wednesday retries start ten minutes after the 15:01 first attempt',()=>{
 const timer=fs.readFileSync(path.resolve(import.meta.dirname,'../..','deploy/systemd-user-formal/jcv-podcast-postclose.timer'),'utf8')
 for(const time of ['15:10','15:20','15:30'])assert.ok(timer.includes(`OnCalendar=Wed *-*-* ${time}:00 Asia/Taipei`),time)
})

test('review R1 bug7: official schema faults stay BLOCKED and last slot does not promise another retry', t=>{
 const options={today:'2026-08-28',dow:'5',now:'2026-08-28T18:00:00+08:00',registryEntry:{episode:54,air_date:'2026-08-28',weekday:'fri',slot_type:'fri'}}
 const fake=message=>`#!/bin/bash
 if [ "$1" = "--version" ]; then echo v24.13.1; exit 0; fi
 if [[ "$*" == *collect-editorial-intake.mjs* && "$*" == *postclose* ]]; then ${writeStepResultShell(stepResultPayloadForMarker(message))}; echo '${message}';exit 1;fi
 exit 0
 `
 const schema=makeFixture(t,fake('TPEx exDailyQ 缺必要表格或欄位'),options)
 assert.equal(schema.witness.status,'BLOCKED')
 const pending=makeFixture(t,fake('MARKET_PACK_FAILURE TPEX_NOT_PUBLISHED 2026-08-28'),options)
 assert.equal(pending.witness.status,'PENDING_OFFICIAL_DATA')
 assert.doesNotMatch(pending.witness.message,/下個排程補跑/)
 assert.match(pending.witness.message,/末輪|截止/)
})

// ── JP-30（2026-12-09 本人裁示）：當日 T86 未公布不再整輪擋住 ───────────────
// 重現 2026-12-09 16:00 那輪：價格／廣度已到、TPEx 已到，TWSE T86 回
// 「很抱歉，沒有符合條件的資料!」。這組測試的 collect-market-pack／check-market-pack／
// promote-draft 都是**真程式**（離線 cache fixture，PODCAST_OFFICIAL_OFFLINE=1，不打任何網路），
// 只有與本題無關的 intake／族群榜／對帳單／交接仍由 fake node 代答。
// 日期用 2026-09-07～09（EP53 週三）：離實際執行日超過 7 天，collector 不會對它 forceRefresh。
const JP30_DATES = ['2026-09-07', '2026-09-08', '2026-09-09']
const T86_NOT_FOUND = { stat: '很抱歉，沒有符合條件的資料!' }

function installRealMarketPackTools(podcastDir, { t86Missing = ['2026-09-09'], tpexMissing = [], dates = JP30_DATES, stockCode = '9999', stockName = '假股甲' } = {}) {
  const toolsDir = path.join(podcastDir, 'tools')
  const libDir = path.join(toolsDir, 'lib')
  for (const name of ['collect-market-pack.mjs', 'check-market-pack.mjs', 'promote-draft.mjs', 'market-pack.schema.json']) {
    fs.copyFileSync(path.join(import.meta.dirname, name), path.join(toolsDir, name))
  }
  for (const name of fs.readdirSync(path.join(import.meta.dirname, 'lib')).filter((file) => (file.endsWith('.mjs') || file.endsWith('.json')) && !file.endsWith('.test.mjs'))) {
    fs.copyFileSync(path.join(import.meta.dirname, 'lib', name), path.join(libDir, name))
  }
  // check-market-pack 以 createRequire 載 ajv 跑 schema；fixture 在 tmp，接回 repo 的 node_modules。
  fs.symlinkSync(path.resolve(import.meta.dirname, '../../node_modules'), path.join(podcastDir, 'node_modules'))
  fs.mkdirSync(path.join(podcastDir, 'data'), { recursive: true })
  fs.copyFileSync(path.resolve(import.meta.dirname, '../data/ordinary-share-rule.json'), path.join(podcastDir, 'data', 'ordinary-share-rule.json'))
  fs.copyFileSync(path.resolve(import.meta.dirname, '../data/official-empty-means-zero-fields.json'), path.join(podcastDir, 'data', 'official-empty-means-zero-fields.json'))
  const cacheDir = path.join(podcastDir, '.cache', 'official')
  fs.mkdirSync(cacheDir, { recursive: true })
  const cache = (name, value) => fs.writeFileSync(path.join(cacheDir, `${name}.json`), JSON.stringify(value))
  cache('tpex_master', [{ SecuritiesCompanyCode: stockCode, SecuritiesIndustryCode: '01' }])
  const t86Fields = [
    '證券代號',
    '外陸資買進股數(不含外資自營商)', '外陸資賣出股數(不含外資自營商)',
    '外資自營商買進股數', '外資自營商賣出股數',
    '投信買進股數', '投信賣出股數',
    '自營商買進股數(自行買賣)', '自營商賣出股數(自行買賣)',
    '自營商買進股數(避險)', '自營商賣出股數(避險)',
  ]
  const tpexDetailFields = [
    '代號', '名稱',
    ...Array.from({ length: 7 }, () => ['買進股數', '賣出股數', '買賣超股數']).flat(),
    '三大法人買賣超股數合計',
  ]
  const legs = [
    ['自營商(自行買賣)', 300, 100], ['自營商(避險)', 200, 150], ['投信', 400, 200],
    ['外資及陸資(不含外資自營商)', 1000, 600], ['外資自營商', 50, 50],
  ]
  for (const [index, iso] of dates.entries()) {
    const compact = iso.replaceAll('-', '')
    const roc = rocSlash(iso)
    const close = 25000 + index * 100
    cache(`mi_${compact}`, {
      stat: 'OK',
      tables: [
        { title: '價格指數(臺灣證券交易所)', fields: ['指數', '收盤指數', '漲跌(+/-)', '漲跌點數'], data: [['發行量加權股價指數', close, 'red', 10]] },
        { title: '漲跌證券數合計', fields: ['漲跌證券數', '股票'], data: [['上漲(漲停)', '5(1)'], ['下跌(跌停)', '3(1)'], ['持平', '2'], ['未成交', '0'], ['無比價', '0']] },
        { title: '每日收盤行情', fields: ['證券代號', '成交股數', '成交金額'], data: [[stockCode, 100, 10000]] },
      ],
    })
    cache(`fmtqik_${compact}`, { fields: ['日期', '成交金額', '發行量加權股價指數'], data: [[roc, 1_000_000, close]] })
    const flowFields = ['單位名稱', '買進金額', '賣出金額']
    // 合計＝外資(不含自營)＋投信＋自營兩腿（外資自營商不入合計，同官方口徑）。
    const total = [1900, 1050]
    cache(`bfi_${compact}`, { stat: 'OK', date: compact, fields: [...flowFields, '買賣差額'], data: [...legs, ['合計', ...total]].map(([name, buy, sell]) => [name, buy, sell, buy - sell]) })
    cache(`t86_${compact}`, t86Missing.includes(iso)
      ? T86_NOT_FOUND
      : { stat: 'OK', fields: t86Fields, data: [[stockCode, 10, 4, 1, 1, 3, 1, 2, 1, 1, 1]] })
    if (!tpexMissing.includes(iso)) {
      cache(`tpex_hl_${compact}`, {
        tables: [{
          fields: ['上櫃家數', '上漲家數', '下跌家數', '平盤家數', '未成交(含暫停交易)家數', '收市指數', '指數漲跌', '本日總成交值(佰萬元)', '漲停家數', '跌停家數'],
          data: [[1, 1, 0, 0, 0, 250, 1, 10, 0, 0]],
        }],
      })
    } else {
      cache(`tpex_hl_${compact}`, { tables: [{ data: [] }] })
    }
    cache(`tpex_q_${compact}`, { tables: [{ fields: ['代號', '收盤', '漲跌', '成交股數', '成交金額'], data: [[stockCode, 100, 1, 100, 10000]] }] })
    cache(`tpex_index_${compact}`, { tables: [{ title: '日成交量值指數', fields: ['日期', '櫃買指數'], data: [[roc, 250]] }] })
    cache(`tpex_insti_${compact}`, { date: compact, tables: [{ title: '三大法人買賣金額彙總表', fields: [...flowFields, '買賣超(元)'], data: [...legs, ['三大法人合計', ...total]].map(([name, buy, sell]) => [name.replace('(不含外資自營商)', '(不含自營商)'), buy, sell, buy - sell]) }] })
    cache(`tpex_detail_${compact}`, {
      tables: [{ title: '三大法人買賣明細', fields: tpexDetailFields, data: [[stockCode, stockName, 10, 4, 6, 1, 1, 0, 11, 5, 6, 3, 1, 2, 2, 1, 1, 1, 1, 0, 3, 2, 1, 9]] }],
    })
  }
  // 週四、週五還沒開盤：官方查無資料（離線模式下照用），collector 視為非交易日略過。
  for (const iso of ['2026-09-10', '2026-09-11'].filter(day => !dates.includes(day))) cache(`mi_${iso.replaceAll('-', '')}`, { stat: '很抱歉，沒有符合條件的資料!' })
}

// 真的 collect／check／promote 交給 node；其餘照 RAW_FIRST_FAKE_NODE 記錄並回 0。
const JP30_FAKE_NODE = `#!/bin/bash
if [ "$1" = "--version" ]; then echo v24.13.1; exit 0; fi
printf '%s\\n' "$*" >> invocations
case "$1" in
  *collect-market-pack.mjs|*check-market-pack.mjs|*promote-draft.mjs) PODCAST_OFFICIAL_OFFLINE=1 exec "${process.execPath}" "$@" ;;
  *collect-sector-board.mjs) echo '{"fixture":"board"}' > ep53/sector-board.draft.json; exit 0 ;;
  *check-sector-board.mjs) exit 0 ;;
esac
exit 0
`
// promote-draft 升格 sector-board 時會呼叫真 check-sector-board；fixture 換成永遠 PASS 的替身，
// 並記下它被接上的 --market-pack，證明族群榜錨接的是 recording pack。
function installBoardCheckerStub(podcastDir) {
  fs.writeFileSync(path.join(podcastDir, 'tools', 'check-sector-board.mjs'), `
import fs from 'node:fs'
fs.appendFileSync('board-checker-args', process.argv.slice(2).join(' ') + '\\n')
console.log('PASS stub')
`)
}

const JP30_WED_16 = { ...WEDNESDAY_EP53, now: '2026-09-09T16:00:00+08:00' }

test('JP-30 重現 12/09 16:00：當日 T86「很抱歉，沒有符合條件的資料!」、TPEx 已到 → recording pack 升格，研究 brief 照交，as-of 標對', t => {
  const fixture = setupFixtureDir(t, JP30_WED_16)
  installRealMarketPackTools(fixture.podcastDir)
  installBoardCheckerStub(fixture.podcastDir)
  const f = runTrigger(fixture, JP30_FAKE_NODE, JP30_WED_16)
  assert.equal(f.child.status, 0, `${f.child.stderr}\n${f.logText()}`)

  assert.deepEqual(f.lines('invocations'), [
    'tools/check-editorial-intake.mjs auto --phase preclose',
    'tools/collect-editorial-intake.mjs --episode auto --phase postclose --week 2026-09-07 --baseline 2026-09-04',
    'tools/check-editorial-intake.mjs auto --phase postclose',
    // canonical 照舊先收；唯一缺件是今天的 T86，才改收 recording pack。
    'tools/collect-market-pack.mjs --episode ep53 --week 2026-09-07 --baseline 2026-09-04',
    'tools/collect-market-pack.mjs --episode ep53 --week 2026-09-07 --baseline 2026-09-04 --recording',
    'tools/check-market-pack.mjs --pack ep53/recording-market-pack.draft.json --profile recording',
    'tools/promote-draft.mjs ep53 recording-market-pack',
    'tools/check-market-pack.mjs --pack ep53/recording-market-pack.json --profile recording',
    'tools/collect-sector-board.mjs --episode ep53 --baseline 2026-09-04 --end 2026-09-09 --market-pack ep53/recording-market-pack.json',
    'tools/check-sector-board.mjs --scan ep53/sector-board.draft.json --market-pack ep53/recording-market-pack.json',
    'tools/promote-draft.mjs ep53 sector-board',
    'tools/check-sector-board.mjs --scan ep53/sector-board.json --market-pack ep53/recording-market-pack.json',
    'tools/collect-weekly-scorecard.mjs --episode ep53',
    'tools/verify-weekly-scorecard.mjs --episode ep53 --data-only',
    'tools/run-slot.mjs --episode auto --lane recording --dry-run --week 2026-09-07 --baseline 2026-09-04 --end 2026-09-09',
    'tools/run-slot.mjs --episode auto --lane recording --week 2026-09-07 --baseline 2026-09-04 --end 2026-09-09',
    'tools/strategy-evaluation-loop.mjs --as-of 2026-09-09',
    'tools/run-cowork-handoff.mjs --episode ep53 --phase research --mode prepare',
    'tools/check-cowork-brief.mjs --episode ep53 --phase research --check',
  ])
  // canonical 完整 pack 沒有被偽造：market-pack.json 不存在，標準 checker 的 all-or-nothing 沒動。
  assert.equal(f.read('ep53/market-pack.json'), null)
  assert.equal(f.read('ep53/market-pack.draft.json'), null)
  const pack = JSON.parse(f.read('ep53/recording-market-pack.json'))
  assert.deepEqual(pack.session_dates, JP30_DATES)
  assert.equal(pack.as_of, '2026-09-09')
  assert.equal(pack.extensions.recording_freshness.price_as_of, '2026-09-09')
  assert.equal(pack.extensions.recording_freshness.institutional_as_of, '2026-09-08')
  assert.equal(pack.extensions.recording_freshness.is_fallback, true)
  assert.match(pack.extensions.recording_freshness.fallback_reason, /TWSE T86 個股法人尚未發布.*很抱歉，沒有符合條件的資料!/u)
  for (const row of pack.rows.filter((item) => item.date === '2026-09-09')) {
    assert.ok(Object.values(row.institutional_flows).every((leg) => leg.data_status === 'not_published' && leg.net_ntd === 0), `${row.market} 當日法人不得貼前一日數字`)
  }
  for (const row of pack.rows.filter((item) => item.date === '2026-09-08')) {
    assert.ok(Object.values(row.institutional_flows).every((leg) => leg.data_status === 'published'), `${row.market} 前一日法人必須完整`)
  }
  const realPodcastDir = fs.realpathSync(f.podcastDir)
  assert.deepEqual(f.lines('board-checker-args'), [`--scan ${path.join(realPodcastDir, 'ep53/sector-board.draft.json')} --market-pack ${path.join(realPodcastDir, 'ep53/recording-market-pack.json')}`])
  assert.equal(f.witness.status, 'RECORDING_DATA_READY_RELEASE_BLOCKED')
  assert.deepEqual(f.alerts, [])
  const log = f.logText()
  assert.match(log, /MARKET_PACK_T86_FALLBACK ep53/u)
  assert.match(log, /REVIEW_REQUIRED recording_freshness price_as_of=2026-09-09 institutional_as_of=2026-09-08/u)
  assert.match(log, /MARKET_PACK_INSTITUTIONAL_FALLBACK ep53 price_as_of=2026-09-09 institutional_as_of=2026-09-08/u)
})

test('JP-30 不放寬：較早交易日（09-08）T86 也缺時仍 fail-closed，不升格任何 pack、不交接', t => {
  const fixture = setupFixtureDir(t, JP30_WED_16)
  installRealMarketPackTools(fixture.podcastDir, { t86Missing: ['2026-09-08', '2026-09-09'] })
  installBoardCheckerStub(fixture.podcastDir)
  const f = runTrigger(fixture, JP30_FAKE_NODE, JP30_WED_16)
  assert.equal(f.child.status, 1, f.logText())
  assert.equal(f.witness.phase, 'market-pack-collect')
  const calls = f.lines('invocations')
  // canonical 錯了兩項（09-08、09-09），不是「只有今天 T86」，所以連 recording 都不嘗試。
  assert.equal(calls.filter((line) => line.includes('collect-market-pack.mjs')).length, 1)
  assert.doesNotMatch(calls.join('\n'), /--recording|promote-draft|collect-sector-board|run-cowork-handoff/u)
  assert.equal(f.read('ep53/recording-market-pack.json'), null)
  assert.equal(f.read('ep53/market-pack.json'), null)
})

test('JP-30 不放寬：今天 TPEx 沒到（兩市不成對）時，退回 recording 也照樣擋下', t => {
  const fixture = setupFixtureDir(t, JP30_WED_16)
  installRealMarketPackTools(fixture.podcastDir, { tpexMissing: ['2026-09-09'] })
  installBoardCheckerStub(fixture.podcastDir)
  const f = runTrigger(fixture, JP30_FAKE_NODE, JP30_WED_16)
  assert.equal(f.child.status, 1, f.logText())
  assert.equal(f.witness.phase, 'market-pack-collect')
  assert.match(f.logText(), /上市有資料但上櫃沒有 — 兩市必須成對/u)
  assert.equal(f.witness.status, 'PENDING_OFFICIAL_DATA')
  assert.equal(f.witness.exit_code, 1)
  assert.match(f.witness.message, /下個排程補跑/u)
  assert.doesNotMatch(f.lines('invocations').join('\n'), /check-market-pack|promote-draft|collect-sector-board|run-cowork-handoff/u)
  assert.equal(f.read('ep53/recording-market-pack.json'), null)
})

for (const [slot, today, time] of [['wed', '2026-09-09', '15:01'], ['fri', '2026-09-11', '15:30'], ['fri', '2026-09-11', '18:00']]) {
  test(`JP-44 ${slot} ${time} 當日 TPEx 未到：真 intake 與 collector 擋下，不交 pack 或 brief`, t => {
    const friday = slot === 'fri'
    const options = { today, dow: friday ? '5' : '3', now: `${today}T${time}:00+08:00`,
      registryEntry: { episode: friday ? 54 : 53, air_date: today, weekday: slot, slot_type: slot, previous_published_episode: friday ? 'ep53' : 'ep52' } }
    const fixture = setupFixtureDir(t, options)
    installRealMarketPackTools(fixture.podcastDir, { dates: friday ? [...JP30_DATES, '2026-09-10', today] : JP30_DATES,
      tpexMissing: [today], t86Missing: [today] })
    for (const name of ['collect-editorial-intake.mjs', 'sync-tracking-universe.mjs']) {
      fs.copyFileSync(path.join(import.meta.dirname, name), path.join(fixture.toolsDir, name))
    }
    const f = runTrigger(fixture, JP30_FAKE_NODE.replace('*collect-market-pack.mjs', '*collect-editorial-intake.mjs|*collect-market-pack.mjs'), options)
    assert.equal(f.child.status, 1, f.logText())
    assert.match(f.logText(), /上市有資料但上櫃沒有/u, f.logText())
    assert.equal(f.witness.phase, 'editorial-intake-postclose-collect')
    assert.equal(f.witness.exit_code, 1)
    assert.equal(f.witness.status, 'PENDING_OFFICIAL_DATA')
    assert.match(f.witness.message, time === '18:00' ? /已到18:00末輪，請查本輪回執與官方資料/u : /下個排程補跑/u)
    assert.equal(f.alerts.length, 1)
    assert.doesNotMatch(f.lines('invocations').join('\n'), /promote-draft|run-cowork-handoff|run-slot/u)
    assert.deepEqual(fs.readdirSync(path.join(f.podcastDir, fixture.episodeArg), { recursive: true })
      .filter(name => /market-pack.*json|brief.research.json|postclose-delta.json/u.test(name)), [])
  })
}

for (const [name, missing, t86, badHighlight] of [
  ['歷史缺口', ['2026-09-08'], []],
  ['歷史缺口與今天 T86 未到同輪', ['2026-09-08'], ['2026-09-09']],
  ['歷史與當日都缺', ['2026-09-08', '2026-09-09'], []],
  ['highlight schema 壞掉', [], [], { tables: [{}] }],
  ['highlight 日期不符', [], [], { date: '20260908', tables: [{ data: [] }] }],
]) test(`JP-44 ${name} 仍 BLOCKED`, t => {
  const fixture = setupFixtureDir(t, JP30_WED_16)
  installRealMarketPackTools(fixture.podcastDir, { tpexMissing: missing, t86Missing: t86 })
  if (badHighlight) fs.writeFileSync(path.join(fixture.podcastDir, '.cache/official/tpex_hl_20260909.json'), JSON.stringify(badHighlight))
  const f = runTrigger(fixture, JP30_FAKE_NODE, JP30_WED_16)
  assert.equal(f.child.status, 1, f.logText())
  assert.equal(f.witness.phase, 'market-pack-collect')
  assert.equal(f.witness.status, 'BLOCKED')
  assert.doesNotMatch(f.lines('invocations').join('\n'), /promote-draft|run-cowork-handoff/u)
})

const jp30RecordingPack = (overrides = {}) => `${JSON.stringify({
  schema_version: 'market-pack/v1',
  as_of: '2026-09-09',
  extensions: {
    recording_freshness: {
      price_as_of: '2026-09-09',
      institutional_as_of: '2026-09-08',
      is_fallback: true,
      fallback_reason: '2026-09-09 TWSE T86 個股法人尚未發布',
      ...overrides,
    },
  },
}, null, 2)}\n`

test('JP-30 T86 晚到：recording pack 已升格時 18:00 那輪不補建 market-pack.json、不覆寫已交接 bytes，只重驗', t => {
  const options = { ...WEDNESDAY_EP53, now: '2026-09-09T18:00:00+08:00', existingArtifacts: { 'recording-market-pack.json': jp30RecordingPack(), 'sector-board.json': '{"fixture":"board"}\n' } }
  const fixture = setupFixtureDir(t, options)
  const before = fs.readFileSync(path.join(fixture.podcastDir, 'ep53/recording-market-pack.json'), 'utf8')
  const f = runTrigger(fixture, RAW_FIRST_FAKE_NODE(0, 0), options)
  assert.equal(f.child.status, 0, f.logText())
  const calls = f.lines('invocations')
  assert.doesNotMatch(calls.join('\n'), /collect-market-pack|collect-sector-board|promote-draft/u)
  assert.ok(calls.includes('tools/check-market-pack.mjs --pack ep53/recording-market-pack.json --profile recording'), calls.join('\n'))
  assert.ok(calls.includes('tools/check-sector-board.mjs --scan ep53/sector-board.json --market-pack ep53/recording-market-pack.json'), calls.join('\n'))
  assert.equal(f.read('ep53/recording-market-pack.json'), before)
  assert.equal(f.read('ep53/market-pack.json'), null)
  assert.match(f.logText(), /T86 晚到也不補建 market-pack\.json/u)
})

for (const [label, overrides] of [
  ['昨天的 recording pack', { price_as_of: '2026-09-08', institutional_as_of: '2026-09-07' }],
  ['非 fallback 的 recording pack', { is_fallback: false, institutional_as_of: '2026-09-09', fallback_reason: null }],
]) {
  test(`JP-30 negative：${label}不能冒充今天的市場錨，BLOCK 且不交接`, t => {
    const options = { ...JP30_WED_16, existingArtifacts: { 'recording-market-pack.json': jp30RecordingPack(overrides), 'sector-board.json': '{"fixture":"board"}\n' } }
    const f = makeFixture(t, RAW_FIRST_FAKE_NODE(0, 0), options)
    assert.equal(f.child.status, 2, f.logText())
    assert.equal(f.witness.phase, 'market-pack-check')
    assert.match(f.witness.message, /recording market pack 不是今天的法人 fallback/u)
    assert.doesNotMatch(f.lines('invocations').join('\n'), /run-cowork-handoff/u)
  })
}

test('JP-30 重試：已交付的 recording fallback 集只唯讀重驗 recording 錨，不重抓、不換 witness', t => {
  const options = {
    ...WEDNESDAY_EP53,
    now: '2026-09-09T17:30:00+08:00',
    existingWitness: CURRENT_WITNESS,
    postcloseCanonical: { fixture: 'postclose' },
    existingArtifacts: { 'recording-market-pack.json': jp30RecordingPack(), 'sector-board.json': '{"fixture":"board"}\n', 'weekly-scorecard-2026-09-09-data.json': '{}\n' },
    existingFiles: { 'ep53/cowork/brief.research.json': '{"fixture":"brief"}\n', '.tmp/post-close/cowork-handoff-latest.json': DELIVERED_RECEIPT('ep53') },
  }
  const f = makeFixture(t, RAW_FIRST_FAKE_NODE(0, 0), options)
  assert.equal(f.child.status, 0, f.logText())
  assert.equal(f.witnessBytesAfter, f.witnessBytesBefore)
  const calls = f.lines('invocations')
  assert.ok(calls.includes('tools/check-market-pack.mjs --pack ep53/recording-market-pack.json --profile recording'), calls.join('\n'))
  assert.ok(calls.includes('tools/check-sector-board.mjs --scan ep53/sector-board.json --market-pack ep53/recording-market-pack.json'), calls.join('\n'))
  assert.doesNotMatch(calls.join('\n'), /collect-|promote-draft|run-cowork-handoff/u)
})

test('JP-30＋#232 minor 1：既有 recording-market-pack 壞掉或非 fallback 且無 sector-board 時，先於 market-pack 擋下，不留已升格 sector-board', t => {
  for (const [label, body] of [
    ['同日非 fallback', jp30RecordingPack({ is_fallback: false, institutional_as_of: '2026-09-09', fallback_reason: null })],
    ['JSON 損壞', '{corrupt json'],
  ]) {
    const options = { ...JP30_WED_16, existingArtifacts: { 'recording-market-pack.json': body } }
    const f = makeFixture(t, RAW_FIRST_FAKE_NODE(0, 0), options)
    assert.equal(f.child.status, 2, `${label}: ${f.logText()}`)
    assert.equal(f.witness.phase, 'market-pack-check', label)
    assert.doesNotMatch(f.lines('invocations').join('\n'), /collect-sector-board|promote-draft|run-cowork-handoff/u, label)
    assert.equal(f.read('ep53/sector-board.json'), null, `${label} 不應升格 sector-board.json`)
    assert.equal(f.read('ep53/sector-board.draft.json'), null, `${label} 不應收集 sector-board.draft.json`)
  }
})

for (const [label, badDate] of [
  ['空字串', ''],
  ['非 ISO 字串', 'bad-date'],
  ['無連字號緊湊格式', '20260908'],
  ['無效曆日（2026-02-30）', '2026-02-30'],
]) {
  test(`JP-30＋#232 minor 2：institutional_as_of=${label} 須以 date.fromisoformat 嚴格拒收，不留 sector-board`, t => {
    const options = { ...JP30_WED_16, existingArtifacts: { 'recording-market-pack.json': jp30RecordingPack({ institutional_as_of: badDate }) } }
    const f = makeFixture(t, RAW_FIRST_FAKE_NODE(0, 0), options)
    assert.equal(f.child.status, 2, f.logText())
    assert.equal(f.witness.phase, 'market-pack-check')
    assert.match(f.witness.message, /不是早於 2026-09-09 的有效 ISO 日期/u)
    assert.doesNotMatch(f.lines('invocations').join('\n'), /collect-sector-board|promote-draft|run-cowork-handoff/u)
    assert.equal(f.read('ep53/sector-board.json'), null)
  })
}

// ── EP78 PARTIAL_RESEARCH_ONLY 主流程行為測試（Opus 審查 major 1） ────────────────
const PARTIAL_FRI_OPTIONS = {
  today: '2026-09-11',
  dow: '5',
  now: '2026-09-11T15:30:00+08:00',
  registryEntry: {
    episode: 54,
    air_date: '2026-09-11',
    weekday: 'fri',
    slot_type: 'fri',
    previous_published_episode: 'ep53',
  },
}

const partialRevealFakeNode = (revealStderr, revealExit = 1) => `#!/bin/bash
if [ "$1" = "--version" ]; then echo v24.13.1; exit 0; fi
if [ "$1" = "-e" ]; then exec ${JSON.stringify(process.execPath)} "$@"; fi
printf '%s\\n' "$*" >> invocations
if [[ "$1" == *prepare-reveal-inputs.mjs ]]; then
  ${writeStepResultShell(revealStderr.includes('previous-window 必須exact一集，找到 0：') ? { reveal_previous_window_missing: true } : {})}
  echo ${JSON.stringify(revealStderr)} >&2
  exit ${revealExit}
fi
exit 0
`

function checkPartialWitnessCli(t, witnessBytes, allowPartial) {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'post-close-partial-verdict-'))
  t.after(() => fs.rmSync(scratch, { recursive: true, force: true }))
  const witness = JSON.parse(witnessBytes)
  // 真 witness 會檢查 started_at 台北日期 === air_date；測試用固定歷史日期，故只對照齊日期戳，其餘欄位皆為 trigger 實產。
  witness.started_at = `${witness.partial.air_date}T07:30:00Z`
  fs.writeFileSync(path.join(scratch, 'episode-registry.json'), `${JSON.stringify({
    schema_version: 1,
    active_episode: witness.partial.episode,
    episodes: {
      [witness.partial.episode]: {
        episode: Number(witness.partial.episode.slice(2)),
        air_date: witness.partial.air_date,
        weekday: 'fri',
        slot_type: 'fri',
        previous_published_episode: 'ep53',
        status: 'in_production',
        exception: null,
      },
    },
  })}\n`)
  fs.mkdirSync(path.join(scratch, '.tmp', 'post-close'), { recursive: true })
  fs.writeFileSync(path.join(scratch, '.tmp', 'post-close', 'latest.json'), `${JSON.stringify(witness)}\n`)
  const args = [
    path.join(import.meta.dirname, 'check-post-close-witness.mjs'),
    '--check', '--episode', witness.partial.episode, '--podcast-dir', scratch,
    ...(allowPartial ? ['--allow-partial-research'] : []),
  ]
  return spawnSync(process.execPath, args, { encoding: 'utf8' })
}

test('EP78 PARTIAL 主流程：previous-window 找到 0 份且無 definition-lock／adjudication → 寫 PARTIAL witness 只交研究，不跑 recording／release', t => {
  const f = makeFixture(t, partialRevealFakeNode('previous-window 必須exact一集，找到 0：無任何已發布前集'), PARTIAL_FRI_OPTIONS)
  assert.equal(f.child.status, 0, `${f.child.stdout}${f.child.stderr}\n${f.logText()}`)
  assert.equal(f.witness.status, 'PARTIAL_RESEARCH_ONLY')
  assert.equal(f.witness.phase, 'research-only')
  assert.equal(f.witness.exit_code, 0)
  assert.equal(f.witness.recording_lane_exit_code, -1)
  assert.equal(f.witness.release_lane_exit_code, -1)
  assert.equal(f.witness.strategy_evaluation_exit_code, -1)
  assert.deepEqual(f.witness.partial, {
    schema: 'post-close-partial-research/v1',
    episode: 'ep54',
    air_date: '2026-09-11',
    run_id: f.witness.run_id,
    skipped: ['REVEAL_PREVIOUS_WINDOW_SOURCE_MISSING'],
    missing_sections: [
      '上集公開預告母體（previous-window published-calls）：上集開獎、計分、勝率與事件判定未執行',
      '研究財報輸入（候選財報）：若本輪未成檔，不得引用財報數字',
    ],
    recording_ready: false,
    release_ready: false,
    publish_ready: false,
  })
  const calls = f.lines('invocations')
  assert.ok(calls.includes('tools/run-cowork-handoff.mjs --episode ep54 --phase research --mode prepare'), calls.join('\n'))
  assert.ok(calls.includes('tools/check-cowork-brief.mjs --episode ep54 --phase research --check'), calls.join('\n'))
  assert.doesNotMatch(calls.join('\n'), /run-slot\.mjs|strategy-evaluation-loop\.mjs|check-definition-lock\.mjs|init-reveal-adjudication\.mjs/u)
  const receipt = JSON.parse(f.read('.tmp/post-close/cowork-handoff-latest.json'))
  assert.equal(receipt.status, 'RESEARCH_INPUT_READY')
  const rejectedWithoutAllow = checkPartialWitnessCli(t, f.witnessBytesAfter, false)
  assert.equal(rejectedWithoutAllow.status, 1, `${rejectedWithoutAllow.stdout}${rejectedWithoutAllow.stderr}`)
  assert.match(rejectedWithoutAllow.stderr, /PARTIAL_RESEARCH_ONLY 只供研究交接/u)
  const allowedPartial = checkPartialWitnessCli(t, f.witnessBytesAfter, true)
  assert.equal(allowedPartial.status, 0, `${allowedPartial.stdout}${allowedPartial.stderr}`)
  assert.match(allowedPartial.stdout, /POST_CLOSE_WITNESS_PASS ep54 .*status=PARTIAL_RESEARCH_ONLY/u)
})

for (const [label, stderrText] of [
  ['previous-window 找到 2 份（歧義）', 'previous-window 必須exact一集，找到 2：ep50、ep52'],
  ['其他 reveal 來源錯誤', 'previous-window 來源 hash 不符'],
]) {
  test(`EP78 PARTIAL negative：${label} 時照舊 BLOCK，不走 PARTIAL、不交接`, t => {
    const f = makeFixture(t, partialRevealFakeNode(stderrText), PARTIAL_FRI_OPTIONS)
    assert.equal(f.child.status, 1, `${label}: ${f.logText()}`)
    assert.equal(f.witness.status, 'BLOCKED', label)
    assert.equal(f.witness.phase, 'reveal-inputs-prepare', label)
    assert.doesNotMatch(f.lines('invocations').join('\n'), /run-cowork-handoff\.mjs|run-slot\.mjs/u, label)
    assert.equal(f.read('.tmp/post-close/cowork-handoff-latest.json'), null, label)
  })
}

for (const existingName of ['definition-lock.json', 'reveal-adjudication.json']) {
  test(`EP78 PARTIAL negative：已存在 ${existingName} 時即使缺 previous-window 也照舊 BLOCK，不退成 PARTIAL`, t => {
    const f = makeFixture(t, partialRevealFakeNode('previous-window 必須exact一集，找到 0：無任何已發布前集'), {
      ...PARTIAL_FRI_OPTIONS,
      existingArtifacts: { [existingName]: '{"fixture":true}\n' },
    })
    assert.equal(f.child.status, 1, `${existingName}: ${f.logText()}`)
    assert.equal(f.witness.status, 'BLOCKED', existingName)
    assert.equal(f.witness.phase, 'reveal-inputs-prepare', existingName)
    assert.doesNotMatch(f.lines('invocations').join('\n'), /run-cowork-handoff\.mjs|run-slot\.mjs/u, existingName)
  })
}

for (const [today, episode, hour] of [
  ['2026-12-18', 82, '16:00'], ['2026-12-25', 84, '10:00'], ['2027-01-01', 86, '10:00'],
  ['2026-10-09', 62, '10:00'], ['2026-10-23', 66, '10:00'],
]) {
  test(`JP-59 ${today} 盤後失敗仍保留事前宣告，休市日不等 15:30`, t => {
    const options = { today, dow: '5', now: `${today}T${hour}:00+08:00`,
      registryEntry: { episode, air_date: today, weekday: 'fri', slot_type: 'fri' } }
    const fixture = setupFixtureDir(t, options)
    const declare = today >= '2026-11-06'
    const result = runTrigger(fixture, `#!/bin/bash
case "$1" in
  --version) echo v24.13.1 ;;
  *friday-release-route.mjs) echo "$2" >> order ;;
  *collect-editorial-intake.mjs) echo collect >> order; exit 1 ;;
  *check-post-close-witness.mjs) exit 1 ;;
esac
`, options)
    assert.equal(result.witness.phase, 'editorial-intake-postclose-collect', result.logText())
    assert.deepEqual(result.lines('order'), declare ? ['--declare', 'collect'] : ['collect'])
    assert.match(result.logText(), new RegExp('not_before=' + today + (episode === 82 ? 'T15:30' : 'T00:00')))
  })
}

test('JP-59 正常交易日未到點保留盤前底失敗，宣告失敗也不可繼續收料', t => {
  const today = '2026-12-18'
  const options = { today, dow: '5', registryEntry: { episode: 82, air_date: today, slot_type: 'fri', weekday: 'fri' } }
  const fail = `#!/bin/bash
case "$1" in
  --version) echo v24.13.1 ;;
  *check-editorial-intake.mjs) exit 1 ;;
  *friday-release-route.mjs) echo route >> order; exit 2 ;;
  *collect-editorial-intake.mjs) echo collect >> order ;;
esac
`
  const early = makeFixture(t, fail, { ...options, now: today + 'T15:29:59+08:00' })
  assert.equal(early.witness.phase, 'editorial-intake-preclose-check')
  assert.deepEqual(early.lines('order'), [])
  const due = makeFixture(t, fail, { ...options, now: today + 'T15:30:00+08:00' })
  assert.equal(due.witness.phase, 'friday-route-declare')
  assert.deepEqual(due.lines('order'), ['route'])
})

function installTestSender(fixture, formal = fixture.podcastDir) {
  const tools = fixture.toolsDir
  const notify = path.join(formal, 'data/production-notify')
  fs.mkdirSync(notify, { recursive: true })
  fs.chmodSync(formal, 0o755)
  fs.writeFileSync(path.join(notify, 'telegram-channel.json'), JSON.stringify({ enabled: true, env_file: '/unused' }))
  const sender = fs.readFileSync(path.join(import.meta.dirname, 'send-ops-alert.mjs'), 'utf8')
  fs.writeFileSync(path.join(tools, 'send-ops-alert.mjs'), sender.replace('/Volumes/JCV-Projects/runtime/jcv-podcast/podcast', formal))
  fs.copyFileSync(path.join(import.meta.dirname, 'lib/telegram-channel-config.mjs'), path.join(tools, 'lib/telegram-channel-config.mjs'))
  fs.copyFileSync(path.join(import.meta.dirname, 'lib/tls-alert-hint.mjs'), path.join(tools, 'lib/tls-alert-hint.mjs'))
  fs.writeFileSync(path.join(tools, 'lib/telegram-transport.mjs'), `
    import fs from 'node:fs'
    export { TELEGRAM_MAX_TEXT_LENGTH } from ${JSON.stringify(new URL('./lib/telegram-transport.mjs', import.meta.url).href)}
    export const readTelegramCredentials = () => null
    export const telegramTransport = () => async message => {
      fs.appendFileSync('sent', JSON.stringify(message) + '\\n')
      return { outcome: 'sent' }
    }`)
  return formal
}

test('JP-67 週五晚發行，重驗漂移保留 witness、寫 STOPPED，重跑只通知一次', async t => {
  const { compareReceipts } = await import('./check-cowork-brief.mjs')
  const options = {
    today: '2026-12-04', dow: '5', now: '2026-12-04T17:30:00+08:00',
    registryEntry: { episode: 978, air_date: '2026-12-04', weekday: 'fri', slot_type: 'fri', previous_published_episode: 'ep977' },
    existingWitness: CURRENT_WITNESS,
    existingFiles: {
      'ep978/cowork/brief.research.json': '{"required_inputs":[]}',
      'ep978/research-mainline-shadow-issuance.json': JSON.stringify({
        episode: 'ep978', selection_date: '2026-12-04', status: 'FROZEN',
        calls: [{ kind: 'STOCK', stock_id: '0007', name: '測試七號' }],
      }),
    },
  }
  const fixture = setupFixtureDir(t, options)
  const root = fs.realpathSync(fixture.podcastDir)
  const formal = installTestSender(fixture, path.join(root, 'formal'))
  const actual = JSON.parse(fs.readFileSync(path.join(root, 'ep978/cowork/brief.research.json')))
  const name = 'ep978/research-mainline-shadow-issuance.json'
  const raw = fs.readFileSync(path.join(root, name))
  const issuance = { path: name, bytes: raw.length, sha256: digest(raw) }
  fs.mkdirSync(path.join(formal, 'ep978'))
  fs.copyFileSync(path.join(root, issuance.path), path.join(formal, issuance.path))
  const run = (role, now = options.now) => {
    const [error] = compareReceipts(actual, { required_inputs: [{ role, ...issuance }] }, { podcastDir: root, episodeArg: 'ep978' })
    const body = RETRY_FAKE_NODE(`
      if [[ "$1" == *check-cowork-brief.mjs ]]; then ${writeStepResultShell(role === 'current_research_mainline_issuance' ? { mainline_issuance_drift: true } : {})}; echo "COWORK_BRIEF_BLOCKED ${error}" >&2; exit 1; fi
      if [[ "$1" == *send-ops-alert.mjs ]]; then exec "${process.execPath}" "$@"; fi`)
    const f = runTrigger(fixture, body, { ...options, now, env: { HOME: root, PODCAST_DISABLE_TELEGRAM_ALERT: '0' } })
    assert.equal(f.child.status, 1, f.child.stderr + f.logText())
    assert.match(f.logText(), /RETRY_BLOCKED episode=ep978 mode=delivered phase=cowork-brief-recheck exit=1/u)
    assert.equal(f.witnessBytesAfter, f.witnessBytesBefore)
    assert.equal(f.read('ep978/cowork/brief.research.json'), options.existingFiles['ep978/cowork/brief.research.json'])
    return f
  }
  const runs = path.join(root, '.local/state/jcv-podcast/drive-feed/runs')
  assert.deepEqual(run('source_research_mainline_issuance').lines('sent'), [])
  assert.equal(fs.existsSync(runs), false)
  const role = 'current_research_mainline_issuance'
  assert.deepEqual(run(role, '2026-12-04T17:00:00+08:00').lines('sent'), [], '補送前不告警')
  assert.equal(fs.existsSync(runs), false)
  const key = '2026-12-04-fri-mainline'
  const dir = path.join(runs, key)
  const state = path.join(runs, '../state', key + '.json')
  fs.mkdirSync(dir, { recursive: true })
  fs.mkdirSync(path.dirname(state), { recursive: true })
  const writePin = (file, obj) => {
    const raw = JSON.stringify(obj)
    fs.writeFileSync(file, raw)
    return crypto.createHash('sha256').update(raw).digest('hex')
  }
  const manifest = path.join(dir, 'upload-manifest.json')
  const readback = path.join(dir, 'drive-api-readback.json')
  const done = files => writePin(state, {
    date: options.today, slot: 'fri', feed_number: 'mainline', status: 'DONE',
    preparation: { episode: 'ep978', manifest, manifest_sha256: writePin(manifest, { allowed_root: 'fake-inbox', files }) },
    upload: { status: 'DONE', episode: 'ep978', readback_path: readback,
      readback_sha256: writePin(readback, { schema: 'drive-api-readback/v1', files }) },
  })
  const delivered = sha256 => ({ root: 'fake-inbox', sha256,
    relative_path: `EP978-ep978__research-mainline-shadow-issuance-${sha256.slice(0, 16)}.json` })
  done([delivered(issuance.sha256)])
  assert.deepEqual(run(role).lines('sent'), [], '同集同版補送成功不告警')
  assert.deepEqual(fs.readdirSync(runs), [key])
  done([{ root: 'fake-inbox', relative_path: 'START-HERE-EP978-mainline.md' }])
  assert.equal(run(role).lines('sent').length, 1, '只送缺件說明仍須告警')
  done([delivered('b'.repeat(64))])
  const f = run(role)
  const receipts = fs.existsSync(runs) ? fs.readdirSync(runs).filter(n => n.endsWith('.alert.json'))
    .map(n => JSON.parse(fs.readFileSync(path.join(runs, n)))) : []
  assert.deepEqual([f.lines('sent').length, receipts.length], [1, 2], f.logText())
  assert.deepEqual(f.lines('sent').map(line => JSON.parse(line)), [{
    title: '週五放料 STOPPED', body: '2026-12-04 ep978 本週研究主線名單沒送到寫稿端，原因是名單重驗跟發行時不一致。請 t11 處理。',
  }])
  assert.deepEqual(receipts.map(r => r.notification.action).sort(), ['deduped', 'notified'])
  for (const r of receipts) {
    assert.equal(r.status, 'STOPPED')
    assert.equal(r.reason, 'SOURCE_MAINLINE_RECHECK_DRIFT')
    assert.doesNotMatch(JSON.stringify(r), /測試七號|stock_id|calls/u)
  }
})

const JP72_FRI = {
  today: '2026-12-04', dow: '5', now: '2026-12-04T15:30:00+08:00',
  registryEntry: { episode: 978, air_date: '2026-12-04', weekday: 'fri', slot_type: 'fri', previous_published_episode: 'ep977' },
}
const JP72_PENDING = 'MARKET_PACK_FAILURE TPEX_NOT_PUBLISHED 2026-12-04'
function postcloseScenario(t, failure, { recover = false, options = JP72_FRI } = {}) {
  const fixture = setupFixtureDir(t, options)
  installTestSender(fixture)
  const body = RETRY_FAKE_NODE(`
    case "$1" in
      *send-ops-alert.mjs) exec "${process.execPath}" "$@" ;;
      *friday-release-route.mjs) echo '{"route":"fixture"}' > ep978/friday-release-route.json ;;
      *check-post-close-witness.mjs) exit 1 ;;
      *collect-editorial-intake.mjs)
        echo try >> attempts
        if [ "${recover}" = true ] && [ "$(wc -l < attempts)" -eq 2 ]; then
          echo '{"source":"second"}' > ep978/editorial-intake.postclose-delta.json
        else
          ${writeStepResultShell(stepResultPayloadForMarker(failure))}
          echo '${failure}' >&2
          exit 1
        fi ;;
    esac`)
  return (now = options.now) => runTrigger(fixture, body, { ...options, now,
    env: { HOME: fixture.podcastDir, PODCAST_DISABLE_TELEGRAM_ALERT: '0' } })
}

test('JP-72 當日未公布，第二次同輪產出 delta，路線只宣告一次', t => {
  const f = postcloseScenario(t, JP72_PENDING, { recover: true })()
  assert.equal(f.child.status, 0, f.logText())
  assert.deepEqual(f.lines('attempts'), ['try', 'try'])
  assert.equal(JSON.parse(f.read('ep978/editorial-intake.postclose-delta.json')).source, 'second')
  assert.equal(f.lines('invocations').filter(s => s.includes('--declare')).length, 1)
  assert.deepEqual(f.lines('sent'), [])
})

test('JP-72 三敗仍有週五路線，缺 delta 與 brief，不交接，同一天只送一則', t => {
  const run = postcloseScenario(t, JP72_PENDING)
  const f = run()
  assert.equal(f.child.status, 1, f.logText())
  assert.equal(f.lines('attempts').length, 3)
  assert.ok(f.witness, f.child.stderr + f.logText())
  assert.equal(f.witness.status, 'PENDING_OFFICIAL_DATA')
  assert.ok(f.read('ep978/friday-release-route.json'))
  assert.doesNotMatch(f.lines('invocations').join('\n'), /run-slot|run-cowork-handoff/u)
  assert.match(f.witness.message, /ep978\/cowork\/brief.research.json/u)
  assert.equal(f.lines('sent').length, 1)
  const message = JSON.parse(f.lines('sent')[0])
  assert.match(message.body, /2026-12-04 ep978.*editorial-intake-postclose-collect.*TPEX_NOT_PUBLISHED.*ep978\/editorial-intake.postclose-delta.json/u)
  console.log('fake transport', message)
  const next = run('2026-12-04T17:30:00+08:00')
  assert.equal(next.lines('attempts').length, 6)
  assert.deepEqual(next.lines('sent'), [JSON.stringify(message)])
  assert.equal(f.child.output[3], 'handled\n')
  assert.equal(next.child.output[3], 'handled\n')
})

for (const [marker, attempts] of [
  ['POSTCLOSE_FAILURE DATA_CONFLICT', 1], ['POSTCLOSE_FAILURE SCHEMA', 1],
  ['POSTCLOSE_FAILURE TIMEOUT', 3], ['POSTCLOSE_FAILURE HTTP_5XX', 3],
  ['SECTOR_BOARD_FAILURE QUOTES_NOT_PUBLISHED 2026-12-04', 3],
  ['MARKET_PACK_FAILURE TWSE_NOT_PUBLISHED 2026-12-04', 3],
  ['MARKET_PACK_FAILURE MULTIPLE', 1], ['MARKET_PACK_FAILURE TPEX_NOT_PUBLISHED 2026-12-03', 1],
  ['TPEx 尚未發布 HTTP 503 timeout', 1],
]) test(`JP-72 ${marker} 嘗試 ${attempts} 次`, t => {
  const f = postcloseScenario(t, marker)()
  assert.equal(f.child.status, 1, f.logText())
  assert.equal(f.lines('attempts').length, attempts)
  assert.equal(f.lines('sent').length, 1)
  if (marker.startsWith('POSTCLOSE_FAILURE ')) assert.ok(JSON.parse(f.lines('sent')[0]).body.includes(marker.split(' ')[1]))
})

test('JP-72 下一輪前沒有時間就不重試', t => {
  const f = postcloseScenario(t, JP72_PENDING)('2026-12-04T15:39:58+08:00')
  assert.equal(f.lines('attempts').length, 1)
  assert.match(f.logText(), /RETRY_BUDGET/u)
  assert.equal(f.lines('sent').length, 1)
})

test('JP-72 週三 intake 的事件來源失敗，行情、族群與對帳單各自驗收，不交 brief', t => {
  const options = { ...WEDNESDAY_EP53, registryEntry: { ...WEDNESDAY_EP53.registryEntry, episode: 953, previous_published_episode: 'ep952' } }
  const f = makeFixture(t, RETRY_FAKE_NODE(`
    case "$1" in
      *collect-editorial-intake.mjs) ${writeStepResultShell({ sources: ['MOPS'] })}; echo 'POSTCLOSE_SOURCE MOPS'; exit 1 ;;
      *collect-market-pack.mjs) echo '{}' > ep953/market-pack.draft.json ;;
      *collect-sector-board.mjs) echo '{}' > ep953/sector-board.draft.json ;;
      *promote-draft.mjs) mv "ep953/$3.draft.json" "ep953/$3.json" ;;
      *collect-weekly-scorecard.mjs) echo '{}' > ep953/weekly-scorecard-2026-09-09-data.json ;;
    esac`), options)
  assert.equal(f.child.status, 1, f.child.stderr + f.logText())
  assert.equal(f.witness.phase, 'editorial-intake-postclose-collect')
  for (const name of ['market-pack.json', 'sector-board.json', 'weekly-scorecard-2026-09-09-data.json']) assert.ok(f.read('ep953/' + name), name)
  assert.match(f.witness.message, /ep953\/editorial-intake.postclose-delta.json/u)
  assert.match(f.lines('invocations').join('\n'), /verify-weekly-scorecard.mjs/u)
  assert.doesNotMatch(f.lines('invocations').join('\n'), /run-slot|run-cowork-handoff/u)
})

test('JP-75 盤後交接帶共用截止，缺件清單改變也只送一次', t => {
  const options = { ...WEDNESDAY_EP53, existingArtifacts: EXISTING_CANONICALS, existingWitness: CURRENT_WITNESS,
    env: { PODCAST_DISABLE_TELEGRAM_ALERT: '0' } }
  const fixture = setupFixtureDir(t, options)
  installTestSender(fixture)
  const run = ids => runTrigger(fixture, RETRY_FAKE_NODE(`
    if [[ "$1" == *run-cowork-handoff.mjs ]]; then
      echo "$JCV_MOPS_DEADLINE_MS" >> deadlines
      ${writeStepResultShell({ mops_systemic_stock_ids: ids })}
      echo "COWORK_MATERIALS_BLOCKED MOPS_SYSTEMIC_UNAVAILABLE exhausted=3 planned=5 threshold=3 stock_ids=${ids}" >&2
      exit 1
    fi
    if [[ "$1" == *send-ops-alert.mjs ]]; then exec "${process.execPath}" "$@"; fi
  `), options)
  const start = Date.now()
  const first = run('000001,000002,000003,000004,000005')
  assert.equal(first.child.status, 1, first.logText())
  const retry = run('000002,000003,000004,000005')
  assert.equal(retry.child.status, 1)
  console.log('fake Telegram', retry.lines('sent'))
  assert.equal(retry.lines('sent').length, 1, retry.logText() + retry.child.stderr)
  assert.match(JSON.parse(retry.lines('sent')[0]).body, /ep53 cowork-prepare.*MOPS_SYSTEMIC_UNAVAILABLE.*缺 5 檔.*000001,000002,000003,000004,000005/)
  const at = Number(first.lines('deadlines')[0])
  assert.ok(at > start && at <= Date.now() + 510000)
  assert.match(retry.logText(), /POSTCLOSE_NOTIFICATION deduped/)
})

test('JP-75 只在末輪前保留跨輪續抓機會，未完成不建 brief', t => {
  for (const [hour, expected] of [['17:50', '1'], ['18:00', '0']]) {
    const options = { ...WEDNESDAY_EP53, existingArtifacts: EXISTING_CANONICALS, existingWitness: CURRENT_WITNESS,
      now: '2026-09-09T' + hour + ':00+08:00' }
    const result = makeFixture(t, RETRY_FAKE_NODE(`
      if [[ "$1" == *run-cowork-handoff.mjs ]]; then
        echo "$JCV_MOPS_RESUME_ON_DEADLINE" > resume
        ${writeStepResultShell({})}
        echo 'COWORK_MATERIALS_BLOCKED MOPS_DEADLINE_PENDING stock_ids=000001,000002' >&2
        exit 1
      fi
    `), options)
    assert.deepEqual(result.lines('resume'), [expected])
    assert.equal(result.witnessBytesAfter, result.witnessBytesBefore)
    assert.doesNotMatch(result.lines('invocations').join(' '), /check-cowork-brief/)
    if (expected === '0') assert.equal(result.child.status, 1)
  }
})

test('JP-78 當日產業地圖被退件：記錄原因、同日同原因只通知一次、不同原因再送；單純未發布不通知', t => {
  const options = {
    ...WEDNESDAY_EP53,
    registryEntry: { ...WEDNESDAY_EP53.registryEntry, episode: 981, previous_published_episode: 'ep980' },
    existingArtifacts: EXISTING_CANONICALS,
    existingWitness: CURRENT_WITNESS,
    env: { PODCAST_DISABLE_TELEGRAM_ALERT: '0' },
  }
  const fixture = setupFixtureDir(t, options)
  installTestSender(fixture)
  const runHandoff = (reason, rc = 75) => runTrigger(fixture, RETRY_FAKE_NODE(`
    if [[ "$1" == *run-cowork-handoff.mjs ]]; then
      ${writeStepResultShell(reason ? { imap_reject: { episode: 'ep981', date: '2026-09-09', reason } } : {})}
      if [ -n "${reason}" ]; then
        echo "IMAP_CANDIDATE_REJECTED episode=ep981 date=2026-09-09 reason=${reason} release=20260909-1510-0a1b2c3d"
      fi
      exit ${rc}
    fi
    if [[ "$1" == *send-ops-alert.mjs ]]; then exec "${process.execPath}" "$@"; fi
  `), options)

  const notPublished = runHandoff('')
  assert.equal(notPublished.child.status, 0, notPublished.logText())
  assert.deepEqual(notPublished.lines('sent'), [])
  assert.match(notPublished.logText(), /IMAP_NOT_YET ep981；下個 tick 重試/u)

  const firstReject = runHandoff('judgment-not-approved')
  assert.equal(firstReject.child.status, 0, firstReject.logText())
  assert.match(firstReject.logText(), /IMAP_CANDIDATE_REJECTED ep981 reason=judgment-not-approved/u)
  assert.match(firstReject.logText(), /IMAP_NOT_YET ep981 當日產業地圖已發布但被退件（reason=judgment-not-approved）/u)
  assert.equal(firstReject.lines('sent').length, 1, firstReject.logText())
  const firstMsg = JSON.parse(firstReject.lines('sent')[0])
  assert.match(firstMsg.body, /2026-09-09 ep981 industry-map-rejected（judgment-not-approved）.*ep981\/cowork\/industry-map-packet\.json$/u)

  const sameReject = runHandoff('judgment-not-approved')
  assert.equal(sameReject.child.status, 0, sameReject.logText())
  assert.equal(sameReject.lines('sent').length, 1, sameReject.logText())
  assert.match(sameReject.logText(), /POSTCLOSE_NOTIFICATION deduped/u)

  const secondReason = runHandoff('coverage-incomplete')
  assert.equal(secondReason.child.status, 0, secondReason.logText())
  assert.equal(secondReason.lines('sent').length, 2, secondReason.logText())
  assert.match(JSON.parse(secondReason.lines('sent')[1]).body, /industry-map-rejected（coverage-incomplete）/u)
})

// ── JP-83：真實 collect-market-pack → post-close-trigger 串接（離線 cache，不打官方站）──
const JP83_HL_NOT_PUBLISHED = { date: '20260909', stat: '查無資料，請重新輸入日期查詢。' }
const JP83_DQ_NOT_PUBLISHED = (compact, roc) => ({
  date: compact,
  tables: [{
    title: '上櫃股票行情',
    subtitle: '上櫃家數: 0家',
    date: roc,
    listedCompanies: '0',
    totalTradingAmount: '0',
    data: [],
  }],
})

function setupJp83RealCollectorTrigger(t, { cacheFile, initialPayload, swapOnSecond = false }) {
  const fixture = setupFixtureDir(t, JP30_WED_16)
  installRealMarketPackTools(fixture.podcastDir, { t86Missing: [], tpexMissing: [] })
  installBoardCheckerStub(fixture.podcastDir)
  installTestSender(fixture)
  const cachePath = path.join(fixture.podcastDir, '.cache/official', cacheFile)
  const publishedPath = `${cachePath}.published`
  fs.copyFileSync(cachePath, publishedPath)
  fs.writeFileSync(cachePath, JSON.stringify(initialPayload))
  const swapSnippet = swapOnSecond
    ? `if [ "\${JCV_POSTCLOSE_ATTEMPT:-1}" = "2" ]; then cp "${publishedPath}" "${cachePath}"; fi`
    : ''
  const fakeNode = `#!/bin/bash
if [ "$1" = "--version" ]; then echo v24.13.1; exit 0; fi
printf '%s\\n' "$*" >> invocations
case "$1" in
  *send-ops-alert.mjs) exec "${process.execPath}" "$@" ;;
  *collect-market-pack.mjs)
    echo try >> attempts
    ${swapSnippet}
    PODCAST_OFFICIAL_OFFLINE=1 exec "${process.execPath}" "$@" ;;
  *check-market-pack.mjs|*promote-draft.mjs) PODCAST_OFFICIAL_OFFLINE=1 exec "${process.execPath}" "$@" ;;
  *collect-sector-board.mjs) echo '{"fixture":"board"}' > ep53/sector-board.draft.json; exit 0 ;;
  *check-sector-board.mjs) exit 0 ;;
esac
exit 0
`
  return () => runTrigger(fixture, fakeNode, {
    ...JP30_WED_16,
    env: { HOME: fixture.podcastDir, PODCAST_DISABLE_TELEGRAM_ALERT: '0' },
  })
}

test('JP-83 2：真 collector → trigger，首次 highlight 尚未公布、第二次已公布 → 同輪成功且不告警', (t) => {
  const f = setupJp83RealCollectorTrigger(t, {
    cacheFile: 'tpex_hl_20260909.json',
    initialPayload: JP83_HL_NOT_PUBLISHED,
    swapOnSecond: true,
  })()
  assert.equal(f.child.status, 0, `${f.child.stderr}\n${f.logText()}`)
  assert.equal(f.lines('attempts').length, 2)
  assert.match(f.logText(), /POSTCLOSE_RETRY phase=market-pack-collect kind=TPEX_NOT_PUBLISHED attempt=1 wait=60/u)
  const pack = JSON.parse(f.read('ep53/market-pack.json'))
  assert.equal(pack.as_of, '2026-09-09')
  assert.equal(f.witness.status, 'RECORDING_DATA_READY_RELEASE_BLOCKED')
  assert.deepEqual(f.lines('sent'), [])
})

test('JP-83 4 串接：highlight 已公布、dailyQuotes 首次當日空表、第二次已公布 → 同輪成功且不告警', (t) => {
  const f = setupJp83RealCollectorTrigger(t, {
    cacheFile: 'tpex_q_20260909.json',
    initialPayload: JP83_DQ_NOT_PUBLISHED('20260909', '115/09/09'),
    swapOnSecond: true,
  })()
  assert.equal(f.child.status, 0, `${f.child.stderr}\n${f.logText()}`)
  assert.equal(f.lines('attempts').length, 2)
  assert.match(f.logText(), /POSTCLOSE_RETRY phase=market-pack-collect kind=TPEX_NOT_PUBLISHED attempt=1 wait=60/u)
  assert.equal(JSON.parse(f.read('ep53/market-pack.json')).as_of, '2026-09-09')
  assert.deepEqual(f.lines('sent'), [])
})

test('JP-83 5：真 collector → trigger，三次 highlight 都尚未公布 → 停下、只告警一次並寫出缺哪個檔', (t) => {
  const f = setupJp83RealCollectorTrigger(t, {
    cacheFile: 'tpex_hl_20260909.json',
    initialPayload: JP83_HL_NOT_PUBLISHED,
    swapOnSecond: false,
  })()
  assert.equal(f.child.status, 1, f.logText())
  assert.equal(f.lines('attempts').length, 3)
  assert.equal(f.witness.status, 'PENDING_OFFICIAL_DATA')
  assert.equal(f.witness.phase, 'market-pack-collect')
  assert.equal(f.lines('sent').length, 1)
  const message = JSON.parse(f.lines('sent')[0])
  assert.match(message.body, /TPEX_NOT_PUBLISHED/u)
  assert.match(message.body, /ep53\/market-pack\.json/u)
  assert.match(message.body, /ep53\/cowork\/brief\.research\.json/u)
  assert.equal(f.read('ep53/market-pack.json'), null)
})

for (const [label, cacheFile, payload] of [
  ['系統錯誤 stat', 'tpex_hl_20260909.json', { date: '20260909', stat: '系統錯誤' }],
  ['查無資料但錯日', 'tpex_hl_20260909.json', { date: '20260908', stat: '查無資料，請重新輸入日期查詢。' }],
  ['空 tables 陣列無 stat', 'tpex_hl_20260909.json', { tables: [] }],
  ['欄位消失（空物件）', 'tpex_hl_20260909.json', {}],
  ['歷史日 dailyQuotes 空表', 'tpex_q_20260908.json', JP83_DQ_NOT_PUBLISHED('20260908', '115/09/08')],
]) {
  test(`JP-83 3 串接反例：${label} 只跑 1 次不重試，witness BLOCKED`, (t) => {
    const f = setupJp83RealCollectorTrigger(t, { cacheFile, initialPayload: payload })()
    assert.equal(f.child.status, 1, f.logText())
    assert.equal(f.lines('attempts').length, 1)
    assert.equal(f.witness.status, 'BLOCKED')
    assert.doesNotMatch(f.logText(), /POSTCLOSE_RETRY/u)
    assert.equal(f.read('ep53/market-pack.json'), null)
  })
}

// ── JP-83 R2 minor 3：被截止時間砍掉時，保留「還沒公布」原因 ──
function runDeadlineScenario(t, { now, scriptBody }) {
  const fixture = setupFixtureDir(t, JP72_FRI)
  installTestSender(fixture)
  const body = RETRY_FAKE_NODE(`
    case "$1" in
      *send-ops-alert.mjs) exec "${process.execPath}" "$@" ;;
      *friday-release-route.mjs) echo '{"route":"fixture"}' > ep978/friday-release-route.json ;;
      *check-post-close-witness.mjs) exit 1 ;;
      *collect-editorial-intake.mjs)
        echo try >> attempts
        ${scriptBody} ;;
    esac`)
  return runTrigger(fixture, body, {
    ...JP72_FRI,
    now,
    env: { HOME: fixture.podcastDir, PODCAST_DISABLE_TELEGRAM_ALERT: '0' },
  })
}

test('JP-83 截止時間砍掉：前一次 TPEX_NOT_PUBLISHED 被砍後保留 PENDING_OFFICIAL_DATA 與原原因', (t) => {
  const f = runDeadlineScenario(t, {
    now: '2026-12-04T15:35:25+08:00',
    scriptBody: `
      if [ "$(wc -l < attempts)" -le 2 ]; then
        ${writeStepResultShell(stepResultPayloadForMarker('MARKET_PACK_FAILURE TPEX_NOT_PUBLISHED 2026-12-04'))}
        echo 'MARKET_PACK_FAILURE TPEX_NOT_PUBLISHED 2026-12-04' >&2
        exit 1
      fi
      sleep 20`,
  })
  assert.equal(f.child.status, 1, f.logText())
  assert.equal(f.lines('attempts').length, 3, f.logText())
  assert.equal(f.witness.status, 'PENDING_OFFICIAL_DATA', f.logText())
  assert.match(f.logText(), /POSTCLOSE_DEADLINE_KILLED/u)
  assert.match(f.logText(), /RETRY_BUDGET phase=editorial-intake-postclose-collect kind=TPEX_NOT_PUBLISHED attempt=3 killed=1/u)
  assert.equal(f.lines('sent').length, 1, f.logText())
  const message = JSON.parse(f.lines('sent')[0])
  assert.match(message.body, /TPEX_NOT_PUBLISHED/u)
  assert.doesNotMatch(message.body, /TIMEOUT/u)
})

test('JP-83 截止時間砍掉：前一次 TIMEOUT 被砍後仍為 BLOCKED 與 TIMEOUT', (t) => {
  const f = runDeadlineScenario(t, {
    now: '2026-12-04T15:37:26+08:00',
    scriptBody: `
      if [ "$(wc -l < attempts)" -eq 1 ]; then
        ${writeStepResultShell(stepResultPayloadForMarker('POSTCLOSE_FAILURE TIMEOUT'))}
        echo 'POSTCLOSE_FAILURE TIMEOUT' >&2
        exit 1
      fi
      sleep 20`,
  })
  assert.equal(f.child.status, 1, f.logText())
  assert.equal(f.lines('attempts').length, 2, f.logText())
  assert.equal(f.witness.status, 'BLOCKED', f.logText())
  assert.match(f.logText(), /POSTCLOSE_DEADLINE_KILLED/u)
  assert.match(f.logText(), /RETRY_BUDGET phase=editorial-intake-postclose-collect kind=TIMEOUT attempt=2 killed=1/u)
  assert.equal(f.lines('sent').length, 1, f.logText())
  const message = JSON.parse(f.lines('sent')[0])
  assert.match(message.body, /TIMEOUT/u)
})

test('JP-83 截止時間砍掉：前一次 TPEX_NOT_PUBLISHED，第二次 collector 自己印 TIMEOUT → 仍為 BLOCKED 與 TIMEOUT', (t) => {
  const f = runDeadlineScenario(t, {
    now: '2026-12-04T15:37:26+08:00',
    scriptBody: `
      if [ "$(wc -l < attempts)" -eq 1 ]; then
        ${writeStepResultShell(stepResultPayloadForMarker('MARKET_PACK_FAILURE TPEX_NOT_PUBLISHED 2026-12-04'))}
        echo 'MARKET_PACK_FAILURE TPEX_NOT_PUBLISHED 2026-12-04' >&2
        exit 1
      fi
      ${writeStepResultShell(stepResultPayloadForMarker('POSTCLOSE_FAILURE TIMEOUT'))}
      echo 'POSTCLOSE_FAILURE TIMEOUT' >&2
      exit 1`,
  })
  assert.equal(f.child.status, 1, f.logText())
  assert.equal(f.lines('attempts').length, 2, f.logText())
  assert.equal(f.witness.status, 'BLOCKED', f.logText())
  assert.doesNotMatch(f.logText(), /POSTCLOSE_DEADLINE_KILLED|killed=1/u)
  assert.match(f.logText(), /RETRY_BUDGET phase=editorial-intake-postclose-collect kind=TIMEOUT attempt=2$/m)
  assert.equal(f.lines('sent').length, 1, f.logText())
  const message = JSON.parse(f.lines('sent')[0])
  assert.match(message.body, /TIMEOUT/u)
})

// ── JP-93：盤後三處「失敗卻像成功」串接測試（第 1、3 處）─────────────────────
test('JP-93 1e 串接：盤後那天 MI_INDEX 回忙線 → 本輪停下不重試並告警；下一輪恢復後照常產出', (t) => {
  const fixture = setupFixtureDir(t, JP30_WED_16)
  fs.copyFileSync(path.join(import.meta.dirname, 'check-post-close-witness.mjs'), path.join(fixture.toolsDir, 'check-post-close-witness.mjs'))
  installRealMarketPackTools(fixture.podcastDir, { t86Missing: [], tpexMissing: [] })
  installBoardCheckerStub(fixture.podcastDir)
  installTestSender(fixture)
  const miPath = path.join(fixture.podcastDir, '.cache/official/mi_20260909.json')
  const publishedBytes = fs.readFileSync(miPath, 'utf8')
  fs.writeFileSync(miPath, JSON.stringify({ stat: '請稍候再試' }))
  const fakeNode = `#!/bin/bash
if [ "$1" = "--version" ]; then echo v24.13.1; exit 0; fi
printf '%s\\n' "$*" >> invocations
case "$1" in
  *check-post-close-witness.mjs) exec "${process.execPath}" "$@" ;;
  *send-ops-alert.mjs) exec "${process.execPath}" "$@" ;;
  *collect-market-pack.mjs)
    echo try >> attempts
    PODCAST_OFFICIAL_OFFLINE=1 exec "${process.execPath}" "$@" ;;
  *check-market-pack.mjs|*promote-draft.mjs) PODCAST_OFFICIAL_OFFLINE=1 exec "${process.execPath}" "$@" ;;
  *collect-sector-board.mjs) echo '{"fixture":"board"}' > ep53/sector-board.draft.json; exit 0 ;;
  *check-sector-board.mjs) exit 0 ;;
esac
exit 0
`
  const env = { HOME: fixture.podcastDir, PODCAST_DISABLE_TELEGRAM_ALERT: '0' }
  const round1 = runTrigger(fixture, fakeNode, { ...JP30_WED_16, env })
  assert.equal(round1.child.status, 1, round1.logText())
  assert.equal(round1.lines('attempts').length, 1, round1.logText())
  assert.doesNotMatch(round1.logText(), /POSTCLOSE_RETRY/u)
  assert.equal(round1.witness.status, 'BLOCKED', round1.logText())
  assert.equal(round1.witness.phase, 'market-pack-collect', round1.logText())
  assert.equal(round1.read('ep53/market-pack.json'), null)
  assert.equal(round1.lines('sent').length, 1, round1.logText())

  fs.writeFileSync(miPath, publishedBytes)
  const round2 = runTrigger(fixture, fakeNode, { ...JP30_WED_16, now: '2026-09-09T16:30:00+08:00', env })
  assert.equal(round2.child.status, 0, `${round2.child.stderr}\n${round2.logText()}`)
  const pack = JSON.parse(round2.read('ep53/market-pack.json'))
  assert.equal(pack.as_of, '2026-09-09')
  assert.ok(pack.session_dates.includes('2026-09-09'))
  assert.equal(round2.witness.status, 'RECORDING_DATA_READY_RELEASE_BLOCKED')
})

const JP93_FRI_1225 = {
  today: '2026-12-25',
  dow: '5',
  now: '2026-12-25T16:03:00+08:00',
  postcloseCanonical: { schema_version: 'editorial-intake/postclose-delta-v1', episode: 'EP984' },
  registryEntry: {
    episode: 984,
    air_date: '2026-12-25',
    weekday: 'fri',
    slot_type: 'fri',
    previous_published_episode: 'ep983',
  },
}

function setupJp93PartialResearchFixture(t) {
  const fixture = setupFixtureDir(t, JP93_FRI_1225)
  fs.copyFileSync(path.join(import.meta.dirname, 'check-post-close-witness.mjs'), path.join(fixture.toolsDir, 'check-post-close-witness.mjs'))
  installTestSender(fixture)
  return fixture
}

function jp93PartialFakeNode(overrides = '') {
  return `#!/bin/bash
if [ "$1" = "--version" ]; then echo v24.13.1; exit 0; fi
if [ "$1" = "-e" ]; then exec "${process.execPath}" "$@"; fi
printf '%s\\n' "$*" >> invocations
case "$1" in
  *check-post-close-witness.mjs) exec "${process.execPath}" "$@" ;;
  *send-ops-alert.mjs) exec "${process.execPath}" "$@" ;;
esac
${overrides}
exit 0
`
}

function alignWitnessDate(fixture, isoUtc) {
  const witness = JSON.parse(fs.readFileSync(fixture.witnessPath, 'utf8'))
  witness.started_at = isoUtc
  fs.writeFileSync(fixture.witnessPath, `${JSON.stringify(witness, null, 2)}\n`)
}

test('JP-93 3a：重演 12/25 第一輪只交研究成功，第二輪開頭 → exit 0、0 通知、收據與研究重點雜湊不變、log 明寫只交研究', (t) => {
  const fixture = setupJp93PartialResearchFixture(t)
  const env = { HOME: fixture.podcastDir, PODCAST_DISABLE_TELEGRAM_ALERT: '0' }
  const round1 = runTrigger(fixture, jp93PartialFakeNode(`
if [[ "$1" == *prepare-reveal-inputs.mjs ]]; then
  ${writeStepResultShell({ reveal_previous_window_missing: true })}
  echo 'previous-window 必須exact一集，找到 0：無任何已發布前集' >&2
  exit 1
fi
if [[ "$1" == *run-cowork-handoff.mjs ]]; then
  mkdir -p ep984/cowork
  printf '%s\\n' '{"fixture":"jp93-partial-brief"}' > ep984/cowork/brief.research.json
  exit 0
fi
`), { ...JP93_FRI_1225, env })
  assert.equal(round1.child.status, 0, `${round1.child.stderr}\n${round1.logText()}`)
  assert.equal(round1.witness.status, 'PARTIAL_RESEARCH_ONLY')
  assert.deepEqual(round1.lines('sent'), [])
  const round1Calls = round1.lines('invocations')
  assert.ok(round1Calls.includes('tools/check-cowork-brief.mjs --episode ep984 --phase research --check'), round1Calls.join('\n'))
  assert.doesNotMatch(round1Calls.join('\n'), /--allow-late-preview/u)

  alignWitnessDate(fixture, '2026-12-25T08:03:00Z')
  const witnessHashBefore = digest(fs.readFileSync(fixture.witnessPath))
  const briefPath = path.join(fixture.podcastDir, 'ep984/cowork/brief.research.json')
  const briefHashBefore = digest(fs.readFileSync(briefPath))
  fs.writeFileSync(path.join(fixture.podcastDir, 'invocations'), '')

  const round2 = runTrigger(fixture, jp93PartialFakeNode(), { ...JP93_FRI_1225, now: '2026-12-25T17:00:00+08:00', env })
  assert.equal(round2.child.status, 0, `${round2.child.stderr}\n${round2.logText()}`)
  assert.deepEqual(round2.lines('sent'), [])
  assert.equal(digest(fs.readFileSync(fixture.witnessPath)), witnessHashBefore)
  assert.equal(digest(fs.readFileSync(briefPath)), briefHashBefore)
  const calls = round2.lines('invocations')
  assert.ok(calls.includes('tools/check-post-close-witness.mjs --check --episode ep984'), calls.join('\n'))
  assert.ok(calls.includes('tools/check-post-close-witness.mjs --check --allow-partial-research --episode ep984'), calls.join('\n'))
  assert.ok(calls.includes('tools/check-editorial-intake.mjs auto --phase preclose'), calls.join('\n'))
  assert.ok(calls.includes('tools/check-editorial-intake.mjs auto --phase postclose'), calls.join('\n'))
  assert.ok(calls.includes('tools/check-cowork-brief.mjs --episode ep984 --phase research --check --allow-late-preview'), calls.join('\n'))
  assert.doesNotMatch(calls.join('\n'), /collect-editorial-intake\.mjs|run-cowork-handoff\.mjs|run-slot\.mjs/u)
  assert.match(round2.logText(), /只交研究/u)
  assert.match(round2.logText(), /非錄音／發布就緒/u)
})

test('JP-93 3a 守門：PARTIAL_RESEARCH_ONLY 已有 staged 但研究重點不在 → 照舊擋下並通知', (t) => {
  const fixture = setupJp93PartialResearchFixture(t)
  const env = { HOME: fixture.podcastDir, PODCAST_DISABLE_TELEGRAM_ALERT: '0' }
  const round1 = runTrigger(fixture, jp93PartialFakeNode(`
if [[ "$1" == *prepare-reveal-inputs.mjs ]]; then
  ${writeStepResultShell({ reveal_previous_window_missing: true })}
  echo 'previous-window 必須exact一集，找到 0：無任何已發布前集' >&2
  exit 1
fi
if [[ "$1" == *run-cowork-handoff.mjs ]]; then
  mkdir -p ep984/cowork/staged
  printf '%s\\n' '# staged' > ep984/cowork/staged/research-pack.md
  exit 1
fi
`), { ...JP93_FRI_1225, env })
  assert.equal(round1.child.status, 1, round1.logText())
  alignWitnessDate(fixture, '2026-12-25T08:03:00Z')
  fs.rmSync(path.join(fixture.podcastDir, 'sent'), { force: true })

  const round2 = runTrigger(fixture, jp93PartialFakeNode(), { ...JP93_FRI_1225, now: '2026-12-25T17:00:00+08:00', env })
  assert.notEqual(round2.child.status, 0, round2.logText())
  assert.match(round2.logText(), /phase=cowork-witness-drift/u)
  assert.equal(round2.lines('sent').length, 1, round2.logText())
})

test('JP-93 3b：只交研究後，研究重點來源檔被改過（brief 漂移／postclose 漂移）→ 照舊擋下並通知', async (t) => {
  const { compareReceipts } = await import('./check-cowork-brief.mjs')
  // 子案例 1：實際竄改 postclose-delta bytes，由真實 compareReceipts() 判定 brief 漂移 → RETRY_BLOCKED + ALERT + 桌面通知，不重跑 prepare
  {
    const fixture = setupJp93PartialResearchFixture(t)
    const osascript = path.join(fixture.podcastDir, 'fake-osascript.sh')
    fs.writeFileSync(osascript, `#!/bin/bash\nprintf '%s\\n' "$*" >> "${path.join(fixture.podcastDir, 'desktop-alerts')}"\n`, { mode: 0o755 })
    const env = { HOME: fixture.podcastDir, PODCAST_DISABLE_TELEGRAM_ALERT: '0', PODCAST_DISABLE_DESKTOP_ALERT: '0', PODCAST_OSASCRIPT_BIN: osascript }
    const postclosePath = path.join(fixture.podcastDir, 'ep984/editorial-intake.postclose-delta.json')
    const briefPath = path.join(fixture.podcastDir, 'ep984/cowork/brief.research.json')
    const originalPostclose = fs.readFileSync(postclosePath)
    const briefPayload = JSON.stringify({
      required_inputs: [{
        role: 'editorial_intake_postclose',
        path: 'ep984/editorial-intake.postclose-delta.json',
        bytes: originalPostclose.length,
        sha256: digest(originalPostclose),
        producer_lane: 'recording',
      }],
    })
    const round1 = runTrigger(fixture, jp93PartialFakeNode(`
if [[ "$1" == *prepare-reveal-inputs.mjs ]]; then
  ${writeStepResultShell({ reveal_previous_window_missing: true })}
  echo 'previous-window 必須exact一集，找到 0：無任何已發布前集' >&2
  exit 1
fi
if [[ "$1" == *run-cowork-handoff.mjs ]]; then
  mkdir -p ep984/cowork
  printf '%s\\n' ${JSON.stringify(briefPayload)} > ep984/cowork/brief.research.json
  exit 0
fi
`), { ...JP93_FRI_1225, env })
    assert.equal(round1.child.status, 0, round1.logText())
    alignWitnessDate(fixture, '2026-12-25T08:03:00Z')
    const witnessHashBefore = digest(fs.readFileSync(fixture.witnessPath))
    const briefHashBefore = digest(fs.readFileSync(briefPath))
    fs.writeFileSync(path.join(fixture.podcastDir, 'invocations'), '')

    // 實際改動來源檔 bytes，再用真實 compareReceipts() 重算漂移錯誤。
    fs.writeFileSync(postclosePath, `${JSON.stringify({ schema_version: 'editorial-intake/postclose-delta-v1', episode: 'EP984', tampered: true }, null, 2)}\n`)
    const tamperedPostclose = fs.readFileSync(postclosePath)
    const driftErrors = compareReceipts(
      JSON.parse(fs.readFileSync(briefPath, 'utf8')),
      {
        required_inputs: [{
          role: 'editorial_intake_postclose',
          path: 'ep984/editorial-intake.postclose-delta.json',
          bytes: tamperedPostclose.length,
          sha256: digest(tamperedPostclose),
          producer_lane: 'recording',
        }],
      },
      { podcastDir: fixture.podcastDir, episodeArg: 'ep984' },
    )
    assert.ok(driftErrors.some((msg) => msg.includes('SHA 漂移')), driftErrors.join('\n'))

    const round2 = runTrigger(fixture, jp93PartialFakeNode(`
if [[ "$1" == *check-cowork-brief.mjs ]]; then
  ${writeStepResultShell({})}
  printf '%s\\n' ${JSON.stringify(`COWORK_BRIEF_BLOCKED ${driftErrors.join('; ')}`)} >&2
  exit 1
fi
`), { ...JP93_FRI_1225, now: '2026-12-25T17:00:00+08:00', env })
    assert.equal(round2.child.status, 1, round2.logText())
    assert.match(round2.logText(), /SHA 漂移 role=editorial_intake_postclose/u)
    assert.match(round2.logText(), /RETRY_BLOCKED .*phase=cowork-brief-recheck exit=1/u)
    assert.match(round2.logText(), /ALERT /u)
    assert.equal(round2.lines('desktop-alerts').length, 1, round2.logText())
    assert.equal(digest(fs.readFileSync(fixture.witnessPath)), witnessHashBefore)
    assert.equal(digest(fs.readFileSync(briefPath)), briefHashBefore)
    assert.doesNotMatch(round2.lines('invocations').join('\n'), /run-cowork-handoff\.mjs/u)
  }
  // 子案例 2：實際竄改 postclose-delta bytes，checker 比對雜湊不符（exit 2）→ RETRY_BLOCKED + Telegram 通知
  {
    const fixture = setupJp93PartialResearchFixture(t)
    const env = { HOME: fixture.podcastDir, PODCAST_DISABLE_TELEGRAM_ALERT: '0' }
    const postclosePath = path.join(fixture.podcastDir, 'ep984/editorial-intake.postclose-delta.json')
    const expectedHash = digest(fs.readFileSync(postclosePath))
    const round1 = runTrigger(fixture, jp93PartialFakeNode(`
if [[ "$1" == *prepare-reveal-inputs.mjs ]]; then
  ${writeStepResultShell({ reveal_previous_window_missing: true })}
  echo 'previous-window 必須exact一集，找到 0：無任何已發布前集' >&2
  exit 1
fi
if [[ "$1" == *run-cowork-handoff.mjs ]]; then
  mkdir -p ep984/cowork
  printf '%s\\n' '{"fixture":"jp93-partial-brief"}' > ep984/cowork/brief.research.json
  exit 0
fi
`), { ...JP93_FRI_1225, env })
    assert.equal(round1.child.status, 0, round1.logText())
    alignWitnessDate(fixture, '2026-12-25T08:03:00Z')
    const witnessHashBefore = digest(fs.readFileSync(fixture.witnessPath))
    const briefPath = path.join(fixture.podcastDir, 'ep984/cowork/brief.research.json')
    const briefHashBefore = digest(fs.readFileSync(briefPath))
    fs.writeFileSync(postclosePath, `${JSON.stringify({ schema_version: 'editorial-intake/postclose-delta-v1', episode: 'EP984', tampered: true }, null, 2)}\n`)

    const round2 = runTrigger(fixture, jp93PartialFakeNode(`
if [[ "$1" == *check-editorial-intake.mjs && "$*" == *"--phase postclose"* ]]; then
  actual="$(/usr/bin/shasum -a 256 ${JSON.stringify(postclosePath)} | awk '{print $1}')"
  if [ "$actual" != ${JSON.stringify(expectedHash)} ]; then
    echo "POSTCLOSE_DELTA_HASH_MISMATCH expected=${expectedHash} actual=$actual" >&2
    exit 2
  fi
fi
`), { ...JP93_FRI_1225, now: '2026-12-25T17:00:00+08:00', env })
    assert.equal(round2.child.status, 2, round2.logText())
    assert.match(round2.logText(), /POSTCLOSE_DELTA_HASH_MISMATCH/u)
    assert.match(round2.logText(), /RETRY_BLOCKED .*phase=editorial-intake-postclose-check exit=2/u)
    assert.equal(round2.lines('sent').length, 1, round2.logText())
    assert.equal(digest(fs.readFileSync(fixture.witnessPath)), witnessHashBefore)
    assert.equal(digest(fs.readFileSync(briefPath)), briefHashBefore)
  }
})

test('JP-93 3c：PARTIAL_RESEARCH_ONLY 收據日期是別天 → 照舊擋下並通知', (t) => {
  const fixture = setupJp93PartialResearchFixture(t)
  const env = { HOME: fixture.podcastDir, PODCAST_DISABLE_TELEGRAM_ALERT: '0' }
  const round1 = runTrigger(fixture, jp93PartialFakeNode(`
if [[ "$1" == *prepare-reveal-inputs.mjs ]]; then
  ${writeStepResultShell({ reveal_previous_window_missing: true })}
  echo 'previous-window 必須exact一集，找到 0：無任何已發布前集' >&2
  exit 1
fi
if [[ "$1" == *run-cowork-handoff.mjs ]]; then
  mkdir -p ep984/cowork
  printf '%s\\n' '{"fixture":"jp93-partial-brief"}' > ep984/cowork/brief.research.json
  exit 0
fi
`), { ...JP93_FRI_1225, env })
  assert.equal(round1.child.status, 0, round1.logText())
  const witness = JSON.parse(fs.readFileSync(fixture.witnessPath, 'utf8'))
  witness.started_at = '2026-12-24T08:03:00Z'
  witness.partial.air_date = '2026-12-24'
  fs.writeFileSync(fixture.witnessPath, `${JSON.stringify(witness, null, 2)}\n`)
  const witnessHashBefore = digest(fs.readFileSync(fixture.witnessPath))
  const briefPath = path.join(fixture.podcastDir, 'ep984/cowork/brief.research.json')
  const briefHashBefore = digest(fs.readFileSync(briefPath))

  const round2 = runTrigger(fixture, jp93PartialFakeNode(), { ...JP93_FRI_1225, now: '2026-12-25T17:00:00+08:00', env })
  assert.equal(round2.child.status, 1, round2.logText())
  assert.match(round2.logText(), /RETRY_BLOCKED .*phase=cowork-witness-drift exit=1/u)
  assert.equal(round2.lines('sent').length, 1, round2.logText())
  assert.equal(digest(fs.readFileSync(fixture.witnessPath)), witnessHashBefore)
  assert.equal(digest(fs.readFileSync(briefPath)), briefHashBefore)
})

test('JP-93 3d：第一輪財報沒抓完（研究重點不在，15:38 情境）→ 照舊通知一則', (t) => {
  const fixture = setupJp93PartialResearchFixture(t)
  const env = { HOME: fixture.podcastDir, PODCAST_DISABLE_TELEGRAM_ALERT: '0' }
  const round1 = runTrigger(fixture, jp93PartialFakeNode(`
if [[ "$1" == *prepare-reveal-inputs.mjs ]]; then
  ${writeStepResultShell({ reveal_previous_window_missing: true })}
  echo 'previous-window 必須exact一集，找到 0：無任何已發布前集' >&2
  exit 1
fi
if [[ "$1" == *run-cowork-handoff.mjs ]]; then
  ${writeStepResultShell({ mops_systemic_stock_ids: '000001,000002,000003' })}
  echo 'COWORK_MATERIALS_BLOCKED MOPS_SYSTEMIC_UNAVAILABLE exhausted=3 planned=3 threshold=3 stock_ids=000001,000002,000003'
  exit 1
fi
`), { ...JP93_FRI_1225, now: '2026-12-25T15:38:00+08:00', env })
  assert.equal(round1.child.status, 1, round1.logText())
  assert.equal(round1.witness.status, 'PARTIAL_RESEARCH_ONLY')
  assert.equal(round1.read('ep984/cowork/brief.research.json'), null)
  assert.equal(round1.lines('sent').length, 1, round1.logText())
  assert.match(JSON.parse(round1.lines('sent')[0]).body, /MOPS_SYSTEMIC_UNAVAILABLE/u)
})

test('JP-113：寫收據拿不到鎖時不讓外層中斷，照舊回 75、寫 log、發原通知文案', (t) => {
  const f = setupFixtureDir(t, WEDNESDAY_EP53)
  const lockPath = path.join(f.podcastDir, '.tmp/post-close', RECEIPT_LOCK_DIRNAME)
  fs.mkdirSync(path.dirname(lockPath), { recursive: true })
  const lock = openRuntimeFlock(lockPath)
  assert.ok('release' in lock)
  t.after(lock.release)
  const r = runTrigger(f, RAW_FIRST_FAKE_NODE(0, 0), WEDNESDAY_EP53)
  assert.equal(r.child.status, 75, r.logText())
  assert.match(r.logText(), /COWORK_HANDOFF_RECEIPT_BUSY/u)
  assert.match(r.logText(), /Cowork 交接收據寫入失敗：ep53 exit=75；原錄音 witness 保留/u)
  assert.deepEqual(openRuntimeFlock(lockPath), { busy: true })
})

test('JP-127 測試13：週三 15:01 已有休市調整卡只重驗；02-10 無交易週不收不驗且重試也跳過', (t) => {
  // 1) 2027-02-03：已有 2027-02-01 對帳 JSON，只重驗不重收。
  const f0203 = setupFixtureDir(t, {
    today: '2027-02-03',
    dow: '3',
    now: '2027-02-03T15:01:00+08:00',
    registryEntry: { episode: 93, air_date: '2027-02-03', weekday: 'wed', slot_type: 'wed', status: 'in_production' },
    existingArtifacts: {
      'market-pack.json': '{"fixture":"mp"}\n',
      'sector-board.json': '{"fixture":"sb"}\n',
      'weekly-scorecard-2027-02-01-data.json': '{"episode":"EP93","window":{"week_start":"2027-01-26","end":"2027-02-01","completeness":"full"}}\n',
    },
  })
  const r0203 = runTrigger(f0203, RAW_FIRST_FAKE_NODE(0, 0), {
    today: '2027-02-03', dow: '3', now: '2027-02-03T15:01:00+08:00',
  })
  assert.equal(r0203.child.status, 0, r0203.logText())
  const calls0203 = r0203.lines('invocations')
  assert.equal(calls0203.some((c) => c.includes('collect-weekly-scorecard.mjs')), false)
  assert.equal(calls0203.some((c) => c.includes('verify-weekly-scorecard.mjs --episode ep93 --data-only')), true)

  // 2) 2027-02-10：NO_TRADING_WEEK 收據，首次與 delivered 重試都跳過 collect / verify。
  const wed0210 = {
    today: '2027-02-10',
    dow: '3',
    now: '2027-02-10T15:01:00+08:00',
    registryEntry: { episode: 95, air_date: '2027-02-10', weekday: 'wed', slot_type: 'wed', status: 'in_production' },
    existingArtifacts: {
      'market-pack.json': '{"fixture":"mp"}\n',
      'sector-board.json': '{"fixture":"sb"}\n',
      'weekly-scorecard-delivery.json': JSON.stringify({
        status: 'NO_TRADING_WEEK',
        episode: 'ep95',
        reason: '本週沒有交易日，沒有新的對帳單',
        window: { nominal_tuesday: '2027-02-09', week_start: '2027-02-01', end: '2027-02-01' },
      }),
    },
  }
  const f0210 = setupFixtureDir(t, wed0210)
  const r0210 = runTrigger(f0210, RAW_FIRST_FAKE_NODE(0, 0), wed0210)
  assert.equal(r0210.child.status, 0, r0210.logText())
  assert.equal(r0210.lines('invocations').some((c) => c.includes('weekly-scorecard')), false)
  assert.match(r0210.logText(), /SKIP weekly-scorecard：ep95 本週沒有交易日/)

  // delivered 重試
  fs.unlinkSync(path.join(f0210.podcastDir, 'invocations'))
  fs.mkdirSync(path.join(f0210.podcastDir, 'ep95/cowork'), { recursive: true })
  fs.writeFileSync(path.join(f0210.podcastDir, 'ep95/cowork/brief.research.json'), '{}')
  const retry0210 = runTrigger(f0210, RAW_FIRST_FAKE_NODE(0, 0), { ...wed0210, now: '2027-02-10T17:30:00+08:00' })
  assert.equal(retry0210.child.status, 0, retry0210.logText())
  assert.equal(retry0210.lines('invocations').some((c) => c.includes('weekly-scorecard')), false)
  assert.match(retry0210.logText(), /SKIP weekly-scorecard retry verify：ep95 本週沒有交易日/)

  // 3) 2027-02-09 T-1 週二：NO_TRADING_WEEK exit 0，不發圖片備妥通知，照常跑 preclose。
  const tue0209 = {
    today: '2027-02-09',
    dow: '2',
    now: '2027-02-09T18:45:00+08:00',
    preclose: false,
    registryEntry: { episode: 95, air_date: '2027-02-10', weekday: 'wed', slot_type: 'wed', status: 'in_production' },
    existingArtifacts: {
      'weekly-scorecard-delivery.json': JSON.stringify({
        status: 'NO_TRADING_WEEK',
        episode: 'ep95',
        reason: '本週沒有交易日，沒有新的對帳單',
        window: { nominal_tuesday: '2027-02-09', week_start: '2027-02-01', end: '2027-02-01' },
      }),
    },
  }
  const f0209 = setupFixtureDir(t, tue0209)
  const r0209 = runTrigger(f0209, RAW_FIRST_FAKE_NODE(0, 0), tue0209)
  assert.equal(r0209.child.status, 0, r0209.logText())
  assert.match(r0209.logText(), /每週對帳單無交易週：ep95/)
  assert.doesNotMatch(r0209.logText(), /每週對帳單完成：ep95/)
  assert.equal(r0209.lines('invocations').some((c) => c.includes('collect-editorial-intake.mjs --episode auto --phase preclose')), true)

  // 3b) 2027-02-10 漏跑週二無交易週收據：週三自動呼叫 run-weekly-scorecard.mjs --prepare 補寫收據。
  const wed0210Missed = {
    today: '2027-02-10',
    dow: '3',
    now: '2027-02-10T15:01:00+08:00',
    registryEntry: { episode: 95, air_date: '2027-02-10', weekday: 'wed', slot_type: 'wed', status: 'in_production' },
    existingArtifacts: {
      'market-pack.json': '{"fixture":"mp"}\n',
      'sector-board.json': '{"fixture":"sb"}\n',
    },
  }
  const f0210Missed = setupFixtureDir(t, wed0210Missed)
  const regMissedPath = path.join(f0210Missed.podcastDir, 'episode-registry.json')
  const regMissed = JSON.parse(fs.readFileSync(regMissedPath, 'utf8'))
  regMissed.episodes.ep93 = {
    episode: 93, air_date: '2027-02-03', weekday: 'wed', slot_type: 'wed', previous_published_episode: 'ep92', status: 'published', exception: null,
  }
  fs.writeFileSync(regMissedPath, JSON.stringify(regMissed))
  fs.mkdirSync(path.join(f0210Missed.podcastDir, 'ep93'), { recursive: true })
  fs.writeFileSync(
    path.join(f0210Missed.podcastDir, 'ep93', 'weekly-scorecard-2027-02-01-data.json'),
    '{"episode":"EP93","window":{"week_start":"2027-01-26","end":"2027-02-01","expected_full_end":"2027-02-01","completeness":"full"}}\n',
  )
  const r0210Missed = runTrigger(f0210Missed, RAW_FIRST_FAKE_NODE(0, 0), wed0210Missed)
  assert.equal(r0210Missed.child.status, 0, r0210Missed.logText())
  const callsMissed = r0210Missed.lines('invocations')
  assert.equal(callsMissed.some((c) => c.includes('run-weekly-scorecard.mjs --episode ep95 --prepare')), true)
  assert.equal(callsMissed.some((c) => c.includes('collect-weekly-scorecard.mjs')), false)
  assert.equal(callsMissed.some((c) => c.includes('verify-weekly-scorecard.mjs')), false)
  assert.match(r0210Missed.logText(), /已補寫無交易週收據/)

  // 4) 週三 15:01 開盤週缺前卡 / 官方缺價：collector exit 2，整輪停且不寫資料檔。
  const wedFail = {
    today: '2026-09-09',
    dow: '3',
    now: '2026-09-09T15:01:00+08:00',
    registryEntry: { episode: 53, air_date: '2026-09-09', weekday: 'wed', slot_type: 'wed', status: 'in_production' },
    existingArtifacts: {
      'market-pack.json': '{"fixture":"mp"}\n',
      'sector-board.json': '{"fixture":"sb"}\n',
    },
  }
  const fFail = setupFixtureDir(t, wedFail)
  const failNode = RAW_FIRST_FAKE_NODE(0, 0).replace(
    /^exit 0$/mu,
    'if [[ "$1" == *collect-weekly-scorecard.mjs ]]; then echo "missing prior" >&2; exit 2; fi\nexit 0',
  )
  const rFail = runTrigger(fFail, failNode, wedFail)
  assert.equal(rFail.child.status, 2, rFail.logText())
  assert.equal(rFail.witness.status, 'BLOCKED')
  assert.equal(rFail.witness.phase, 'weekly-scorecard-collect')
  assert.equal(
    fs.readdirSync(path.join(fFail.podcastDir, 'ep53')).some((n) => /^weekly-scorecard-.*-data\.json$/u.test(n)),
    false,
  )
})
test('Commit 1：開盤日兩個市場官方皆回無資料 → 不自動當休市，既有失敗通知多提示登記 emergency-closures.json', (t) => {
  const cacheClock = '2027-05-01T16:00:00+08:00'
  const runCase = (label, { twseNoData, tpexNoData }) => t.test(label, (st) => {
    const fixture = setupFixtureDir(st, JP30_WED_16)
    installRealMarketPackTools(fixture.podcastDir, { t86Missing: [], tpexMissing: [] })
    installBoardCheckerStub(fixture.podcastDir)
    installTestSender(fixture)
    const clockPath = installDrillClock(fixture.podcastDir)
    if (twseNoData) {
      fs.writeFileSync(path.join(fixture.podcastDir, '.cache/official/mi_20260909.json'), JSON.stringify({ stat: '很抱歉，沒有符合條件的資料!' }))
    }
    if (tpexNoData) {
      fs.writeFileSync(path.join(fixture.podcastDir, '.cache/official/tpex_hl_20260909.json'), JSON.stringify({ stat: '查無資料', date: '115/09/09', tables: [{ data: [] }] }))
    }
    const fakeNode = `#!/bin/bash
if [ "$1" = "--version" ]; then echo v24.13.1; exit 0; fi
printf '%s\\n' "$*" >> invocations
case "$1" in
  *send-ops-alert.mjs) exec "${process.execPath}" "$@" ;;
  *collect-market-pack.mjs|*check-market-pack.mjs|*promote-draft.mjs) "${process.execPath}" -e "const fs=require('node:fs');const p='.cache/official/tpex_master.json';if(fs.existsSync(p)){const d=new Date('${cacheClock}');fs.utimesSync(p,d,d);}" && PODCAST_OFFICIAL_OFFLINE=1 DRILL_FIXED_NOW=${cacheClock} exec "${process.execPath}" "--import=${clockPath}" "$@" ;;
  *collect-sector-board.mjs) echo '{"fixture":"board"}' > ep53/sector-board.draft.json; exit 0 ;;
  *check-sector-board.mjs) exit 0 ;;
esac
exit 0
`
    const env = { HOME: fixture.podcastDir, PODCAST_DISABLE_TELEGRAM_ALERT: '0' }
    const f = runTrigger(fixture, fakeNode, { ...JP30_WED_16, env })
    assert.equal(f.child.status, 1, f.logText())
    assert.equal(f.read('ep53/market-pack.json'), null)
    assert.equal(f.lines('sent').length, 1, f.logText())
    const body = JSON.parse(f.lines('sent')[0]).body
    const hint = '今天可能臨時停市，確認公告後登記 lib/emergency-closures.json'
    const sendCalls = f.lines('invocations').filter((line) => line.startsWith('tools/send-ops-alert.mjs'))
    assert.equal(sendCalls.length, 1, sendCalls.join('\n'))
    if (twseNoData && tpexNoData) {
      assert.ok(body.includes(hint), `應含提示：${body}`)
      assert.ok(f.witness.message.includes(hint), `witness 應含提示：${f.witness.message}`)
      assert.ok(sendCalls[0].includes('--dedup-body'), `雙市場無資料應傳 --dedup-body：${sendCalls[0]}`)
    } else {
      assert.ok(!body.includes(hint), `單市場無資料不應含提示：${body}`)
      assert.ok(!sendCalls[0].includes('--dedup-body'), `單市場無資料不應傳 --dedup-body：${sendCalls[0]}`)
    }
  })
  return Promise.all([
    runCase('雙市場皆無資料', { twseNoData: true, tpexNoData: true }),
    runCase('僅 TWSE 無資料', { twseNoData: true, tpexNoData: false }),
    runCase('僅 TPEx 無資料', { twseNoData: false, tpexNoData: true }),
  ])
})

test('JP-128 P1：休市的週三族群榜 --end 傳最後交易日（含正式與 recording pack 兩條）', async (t) => {
  const cases = [
    { today: '2027-02-03', ep: 95, prev: 'ep94', week: '2027-02-01', baseline: '2027-01-29', end: '2027-02-01', recording: false },
    { today: '2027-02-10', ep: 97, prev: 'ep96', week: '2027-02-01', baseline: '2027-01-29', end: '2027-02-01', recording: false },
    { today: '2027-06-09', ep: 129, prev: 'ep128', week: '2027-06-07', baseline: '2027-06-04', end: '2027-06-08', institutional: '2027-06-07', recording: true },
    { today: '2027-09-15', ep: 157, prev: 'ep156', week: '2027-09-13', baseline: '2027-09-10', end: '2027-09-14', recording: false },
  ]
  for (const c of cases) {
    await t.test(`${c.today} recording=${c.recording}`, (st) => {
      const options = {
        today: c.today, dow: '3', now: `${c.today}T16:00:00+08:00`,
        registryEntry: { episode: c.ep, air_date: c.today, weekday: 'wed', slot_type: 'wed', previous_published_episode: c.prev },
        existingArtifacts: c.recording
          ? { 'recording-market-pack.json': JSON.stringify({ as_of: c.end, extensions: { recording_freshness: { price_as_of: c.end, institutional_as_of: c.institutional, is_fallback: true } } }) }
          : { 'market-pack.json': JSON.stringify({ as_of: c.end }) },
      }
      const fixture = setupFixtureDir(st, options)
      const f = runTrigger(fixture, `#!/bin/bash
if [ "$1" = "--version" ]; then echo v24.13.1; exit 0; fi
printf '%s\\n' "$*" >> invocations
exit 0
`, options)
      assert.equal(f.child.status, 0, `${f.child.stderr}\n${f.logText()}`)
      const calls = f.lines('invocations')
      const sectorCall = calls.find((line) => line.startsWith('tools/collect-sector-board.mjs '))
      assert.ok(sectorCall, `缺 collect-sector-board 呼叫：${calls.join('\n')}`)
      assert.ok(sectorCall.includes(`--baseline ${c.baseline} --end ${c.end}`), `實際呼叫：${sectorCall}`)
      assert.ok(calls.includes(`tools/collect-editorial-intake.mjs --episode auto --phase postclose --week ${c.week} --baseline ${c.baseline}`), calls.join('\n'))
    })
  }
})

test('JP-128 P2：週一二都休市時 T-1 預備輪從最後交易週起算，週三不再缺盤前底', async (t) => {
  for (const c of [
    { tue: '2027-02-09', wed: '2027-02-10', ep: 97, prev: 'ep96', week: '2027-02-01', baseline: '2027-01-29' },
    { tue: '2027-04-06', wed: '2027-04-07', ep: 113, prev: 'ep112', week: '2027-03-29', baseline: '2027-03-26' },
  ]) {
    await t.test(`${c.tue} → ${c.wed}`, (st) => {
      const options = {
        today: c.tue, dow: '2', now: `${c.tue}T16:30:00+08:00`, preclose: false,
        registryEntry: { episode: c.ep, air_date: c.wed, weekday: 'wed', slot_type: 'wed', previous_published_episode: c.prev },
      }
      const f = makeFixture(st, T_MINUS_1_FAKE_NODE(), options)
      assert.equal(f.child.status, 0, `${f.child.stdout}${f.child.stderr}`)
      assert.ok(f.lines('invocations').includes(
        `tools/collect-editorial-intake.mjs --episode auto --phase preclose --week ${c.week} --baseline ${c.baseline}`,
      ), f.lines('invocations').join('\n'))
      assert.equal(f.preclose.receipt.status, 'PRECLOSE_READY')
    })
  }
})

test('JP-128 P2 反例：週一有開盤或週一二休市後週三開盤，缺官方資料時照舊失敗，不回退上週', async (t) => {
  const cases = [
    {
      label: '2027-02-01 週一開盤缺價（不退回 01-29）',
      today: '2027-02-03', ep: 95, prev: 'ep94', dates: ['2027-02-01'], missingDate: '2027-02-01',
    },
    {
      label: '2027-04-05/06 休市、04-07 週三開盤缺價（不退回 04-02）',
      today: '2027-04-07', ep: 113, prev: 'ep112', dates: ['2027-04-07'], missingDate: '2027-04-07',
    },
  ]
  const cacheClock = '2027-05-01T16:00:00+08:00'
  for (const c of cases) {
    await t.test(c.label, (st) => {
      const options = {
        today: c.today, dow: '3', now: `${c.today}T16:00:00+08:00`,
        registryEntry: { episode: c.ep, air_date: c.today, weekday: 'wed', slot_type: 'wed', previous_published_episode: c.prev },
      }
      const fixture = setupFixtureDir(st, options)
      installRealMarketPackTools(fixture.podcastDir, { dates: c.dates, t86Missing: [] })
      installBoardCheckerStub(fixture.podcastDir)
      const clockPath = installDrillClock(fixture.podcastDir)
      const miPath = path.join(fixture.podcastDir, `.cache/official/mi_${c.missingDate.replaceAll('-', '')}.json`)
      fs.writeFileSync(miPath, JSON.stringify({ stat: '請稍候再試' }))
      const fakeNode = `#!/bin/bash
if [ "$1" = "--version" ]; then echo v24.13.1; exit 0; fi
printf '%s\\n' "$*" >> invocations
case "$1" in
  *collect-market-pack.mjs|*check-market-pack.mjs|*promote-draft.mjs) "${process.execPath}" -e "const fs=require('node:fs');const p='.cache/official/tpex_master.json';if(fs.existsSync(p)){const d=new Date('${cacheClock}');fs.utimesSync(p,d,d);}" && PODCAST_OFFICIAL_OFFLINE=1 DRILL_FIXED_NOW=${cacheClock} exec "${process.execPath}" "--import=${clockPath}" "$@" ;;
  *collect-sector-board.mjs) echo '{"fixture":"board"}' > ep${c.ep}/sector-board.draft.json; exit 0 ;;
  *check-sector-board.mjs) exit 0 ;;
esac
exit 0
`
      const f = runTrigger(fixture, fakeNode, options)
      assert.equal(f.child.status, 1, f.logText())
      assert.equal(f.read(`ep${c.ep}/market-pack.json`), null)
      assert.equal(f.witness.status, 'BLOCKED')
    })
  }
})

test('JP-128 R2 重 1：週四 T-1 預備輪遇到 MOPS 第一次 503、第二次成功，維持原版重試兩次後通過', (t) => {
  const options = {
    today: '2027-01-07', dow: '4', now: '2027-01-07T16:30:00+08:00', preclose: false,
    registryEntry: { episode: 88, air_date: '2027-01-08', weekday: 'fri', slot_type: 'fri', previous_published_episode: 'ep87' },
  }
  const fixture = setupFixtureDir(t, options)
  for (const name of ['collect-editorial-intake.mjs', 'sync-tracking-universe.mjs']) {
    fs.copyFileSync(path.join(import.meta.dirname, name), path.join(fixture.toolsDir, name))
  }
  for (const name of fs.readdirSync(path.join(import.meta.dirname, 'lib')).filter((file) => (file.endsWith('.mjs') || file.endsWith('.json')) && !file.endsWith('.test.mjs'))) {
    fs.copyFileSync(path.join(import.meta.dirname, 'lib', name), path.join(fixture.toolsDir, 'lib', name))
  }
  installRealCheckEditorialIntake(fixture.podcastDir)
  const wsRoot = path.join(fixture.podcastDir, '.fake-ws')
  fs.mkdirSync(path.join(wsRoot, 'docs/podcast'), { recursive: true })
  fs.writeFileSync(path.join(wsRoot, 'docs/podcast/tracking-universe.md'), '# tracking\n')
  const clockPath = installDrillClock(fixture.podcastDir)
  const mopsLog = path.join(fixture.podcastDir, 'mops-fetches.jsonl')
  const mopsStub = path.join(fixture.podcastDir, 'mops-fetch-stub.mjs')
  fs.writeFileSync(mopsStub, `
import fs from 'node:fs'
const logFile = ${JSON.stringify(mopsLog)}
let siiCount = 0
globalThis.fetch = async (url, init) => {
  const body = String(init?.body ?? '')
  const market = body.includes('TYPEK=sii') ? 'sii' : 'otc'
  fs.appendFileSync(logFile, JSON.stringify({ url: String(url), market }) + '\\n')
  if (market === 'sii') {
    siiCount += 1
    if (siiCount === 1) return new Response('unavailable', { status: 503 })
  }
  return new Response(
    '<html><head><title>公開資訊觀測站</title></head><body><div id="div01"><font color="red">查無資料</font></div></body></html>',
    { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } },
  )
}
`)
  fs.writeFileSync(path.join(fixture.toolsDir, 'collect-market-pack.mjs'), `
import fs from 'node:fs'
import path from 'node:path'
const args = process.argv.slice(2)
const outDir = args[args.indexOf('--out') + 1]
fs.mkdirSync(outDir, { recursive: true })
fs.writeFileSync(path.join(outDir, 'recording-market-pack.draft.json'), JSON.stringify({ as_of: '2027-01-06', session_dates: ['2027-01-06'] }) + '\\n')
`)
  fs.writeFileSync(path.join(fixture.toolsDir, 'collect-sector-board.mjs'), `
import fs from 'node:fs'
import path from 'node:path'
const args = process.argv.slice(2)
const outDir = args[args.indexOf('--out') + 1]
fs.mkdirSync(outDir, { recursive: true })
fs.writeFileSync(path.join(outDir, 'sector-board.draft.json'), JSON.stringify({
  universe: { twse: { scanned_count: 1 }, tpex: { scanned_count: 1 } },
  rows: [{ security: { stock_id: '9999', name: '假股甲', market: 'twse' }, measures: { eligible: true, published_return_pct: 1.5, turnover_ntd: 1000 }, memberships: {} }],
}) + '\\n')
`)
  installBoardCheckerStub(fixture.podcastDir)
  const fakeNode = `#!/bin/bash
if [ "$1" = "--version" ]; then echo v24.13.1; exit 0; fi
printf '%s\\n' "$*" >> invocations
case "$1" in
  *collect-editorial-intake.mjs) exec "${process.execPath}" "--import=${clockPath}" "--import=${mopsStub}" "$@" ;;
  *check-editorial-intake.mjs) exec "${process.execPath}" "--import=${clockPath}" "$@" ;;
esac
exit 0
`
  const f = runTrigger(fixture, fakeNode, {
    ...options,
    env: {
      PODCAST_WORKSPACE_ROOT: wsRoot,
      DRILL_FIXED_NOW: options.now,
    },
  })
  assert.equal(f.child.status, 0, `${f.child.stderr}\n${f.logText()}`)
  const fetches = f.lines('mops-fetches.jsonl').map((line) => JSON.parse(line))
  assert.deepEqual(fetches.filter((item) => item.market === 'sii').length, 2, JSON.stringify(fetches))
  assert.deepEqual(fetches.filter((item) => item.market === 'otc').length, 1, JSON.stringify(fetches))
  assert.equal(f.preclose.receipt.status, 'PRECLOSE_READY')
})

test('JP-128 重 2：同集同階段第一輪雙市場無資料（含提示，即使提示文字改過）、第二輪只缺上市 → 去重鍵用原文，只送一次 Telegram', async (t) => {
  const fixture = setupFixtureDir(t, JP30_WED_16)
  installTestSender(fixture)
  const baseBody = '2026-09-09 ep53 market-pack-collect（TWSE_NOT_PUBLISHED）缺少或未通過驗證：ep53/market-pack.json、ep53/cowork/brief.research.json'
  const alteredHintedBody = `${baseBody}；今天可能臨時停市，確認公告後新增 lib/emergency-closures.json`
  const r1 = spawnSync(process.execPath, [
    path.join(fixture.toolsDir, 'send-ops-alert.mjs'),
    '--postclose-missing', alteredHintedBody, '--dedup-body', baseBody,
  ], { cwd: fixture.podcastDir, encoding: 'utf8', env: { ...process.env, HOME: fixture.podcastDir, PODCAST_DISABLE_TELEGRAM_ALERT: '0' } })
  const r2 = spawnSync(process.execPath, [
    path.join(fixture.toolsDir, 'send-ops-alert.mjs'),
    '--postclose-missing', baseBody,
  ], { cwd: fixture.podcastDir, encoding: 'utf8', env: { ...process.env, HOME: fixture.podcastDir, PODCAST_DISABLE_TELEGRAM_ALERT: '0' } })
  assert.equal(r1.status, 0, r1.stderr)
  assert.equal(r2.status, 0, r2.stderr)
  assert.equal(r1.stdout.trim(), 'notified')
  assert.equal(r2.stdout.trim(), 'deduped')
  const sent = fs.readFileSync(path.join(fixture.podcastDir, 'sent'), 'utf8').trim().split('\n').map((line) => JSON.parse(line))
  assert.equal(sent.length, 1)
  assert.equal(sent[0].body, alteredHintedBody)
})

test('JP-128 重 3a：週四 T-1 預備輪遇到雙市場無資料時，log 與桌面通知都帶出臨時停市提示；一般失敗不帶', async (t) => {
  const hint = '今天可能臨時停市，確認公告後登記 lib/emergency-closures.json'
  for (const [label, bothNoData] of [['雙市場無資料', true], ['一般失敗', false]]) {
    await t.test(label, (st) => {
      const options = {
        today: '2026-09-10', dow: '4', now: '2026-09-10T16:30:00+08:00', preclose: false,
        registryEntry: { episode: 54, air_date: '2026-09-11', weekday: 'fri', slot_type: 'fri', previous_published_episode: 'ep53' },
      }
      const fixture = setupFixtureDir(st, options)
      const desktopLog = path.join(fixture.podcastDir, 'desktop-alerts.log')
      const osascript = path.join(fixture.podcastDir, 'fake-osascript.sh')
      fs.writeFileSync(osascript, `#!/bin/bash\nprintf '%s\\n' "\${@: -1}" >> "${desktopLog}"\n`, { mode: 0o755 })
      const fake = `#!/bin/bash
if [ "$1" = "--version" ]; then echo v24.13.1; exit 0; fi
if [[ "$1" == *collect-editorial-intake.mjs ]]; then
  ${writeStepResultShell({ both_markets_no_data: bothNoData })}
  exit 1
fi
exit 0
`
      const f = runTrigger(fixture, fake, {
        ...options,
        env: { PODCAST_DISABLE_DESKTOP_ALERT: '0', PODCAST_OSASCRIPT_BIN: osascript },
      })
      assert.equal(f.child.status, 1, f.logText())
      const desktopLines = f.lines('desktop-alerts.log')
      assert.equal(desktopLines.length, 1, f.logText())
      if (bothNoData) {
        assert.ok(f.logText().includes(hint), f.logText())
        assert.ok(desktopLines[0].includes(hint), `桌面通知應含提示：${desktopLines[0]}`)
      } else {
        assert.ok(!f.logText().includes(hint), f.logText())
        assert.ok(!desktopLines[0].includes(hint), `一般失敗桌面通知不應含提示：${desktopLines[0]}`)
      }
    })
  }
})

test('JP-128 R3 重 1：週三（2027-01-06）與週五（2027-01-08）雙市場無資料且 Telegram 停用時，桌面通知仍帶出臨時停市提示；一般失敗不帶', async (t) => {
  const hint = '今天可能臨時停市，確認公告後登記 lib/emergency-closures.json'
  const cases = [
    {
      label: '週三 2027-01-06 market-pack-collect',
      options: {
        today: '2027-01-06', dow: '3', now: '2027-01-06T16:00:00+08:00',
        registryEntry: { episode: 87, air_date: '2027-01-06', weekday: 'wed', slot_type: 'wed', previous_published_episode: 'ep86' },
      },
      failScript: '*collect-market-pack.mjs',
    },
    {
      label: '週五 2027-01-08 editorial-intake-postclose-collect',
      options: {
        today: '2027-01-08', dow: '5', now: '2027-01-08T16:00:00+08:00',
        registryEntry: { episode: 88, air_date: '2027-01-08', weekday: 'fri', slot_type: 'fri', previous_published_episode: 'ep87' },
      },
      failScript: '*collect-editorial-intake.mjs',
    },
  ]
  for (const c of cases) {
    for (const [modeLabel, bothNoData] of [['雙市場無資料', true], ['一般失敗', false]]) {
      await t.test(`${c.label} ${modeLabel}`, (st) => {
        const fixture = setupFixtureDir(st, c.options)
        const desktopLog = path.join(fixture.podcastDir, 'desktop-alerts.log')
        const osascript = path.join(fixture.podcastDir, 'fake-osascript.sh')
        fs.writeFileSync(osascript, `#!/bin/bash\nprintf '%s\\n' "\${@: -1}" >> "${desktopLog}"\n`, { mode: 0o755 })
        const marker = bothNoData ? `MARKET_PACK_FAILURE TWSE_NOT_PUBLISHED ${c.options.today}` : 'SCHEMA_ERROR'
        const payload = stepResultPayloadForMarker(marker)
        if (bothNoData) payload.both_markets_no_data = true
        const fake = `#!/bin/bash
if [ "$1" = "--version" ]; then echo v24.13.1; exit 0; fi
if [[ "$1" == ${c.failScript} ]]; then
  ${writeStepResultShell(payload)}
  exit 1
fi
exit 0
`
        const f = runTrigger(fixture, fake, {
          ...c.options,
          env: {
            PODCAST_DISABLE_TELEGRAM_ALERT: '1',
            PODCAST_DISABLE_DESKTOP_ALERT: '0',
            PODCAST_OSASCRIPT_BIN: osascript,
          },
        })
        assert.equal(f.child.status, 1, f.logText())
        const desktopLines = f.lines('desktop-alerts.log')
        assert.equal(desktopLines.length, 1, `${f.logText()}\n${desktopLines.join('\n')}`)
        if (bothNoData) {
          assert.ok(desktopLines[0].includes(hint), `桌面通知應含提示：${desktopLines[0]}`)
        } else {
          assert.ok(!desktopLines[0].includes(hint), `一般失敗桌面通知不應含提示：${desktopLines[0]}`)
        }
      })
    }
  }
})

test('JP-128 R4 重 1：週三（2027-01-06）與週五（2027-01-08）前兩次雙市場無資料 → 第三次自己 TIMEOUT／斷線／混合傳輸錯誤／逾時被砍均保留提示且原因照正式版；單市場回答拿掉提示', async (t) => {
  const hint = '今天可能臨時停市，確認公告後登記 lib/emergency-closures.json'
  const cases = [
    {
      label: '週三 2027-01-06 market-pack-collect',
      options: {
        today: '2027-01-06', dow: '3', now: '2027-01-06T15:35:25+08:00',
        registryEntry: { episode: 87, air_date: '2027-01-06', weekday: 'wed', slot_type: 'wed', previous_published_episode: 'ep86' },
      },
      failScript: '*collect-market-pack.mjs',
    },
    {
      label: '週五 2027-01-08 editorial-intake-postclose-collect',
      options: {
        today: '2027-01-08', dow: '5', now: '2027-01-08T15:35:25+08:00',
        registryEntry: { episode: 88, air_date: '2027-01-08', weekday: 'fri', slot_type: 'fri', previous_published_episode: 'ep87' },
      },
      failScript: '*collect-editorial-intake.mjs',
    },
  ]
  const modes = [
    {
      name: 'self-timeout',
      payload: () => stepResultPayloadForMarker('POSTCLOSE_FAILURE TIMEOUT'),
      status: 'BLOCKED',
      kindRe: /TIMEOUT/u,
      expectHint: true,
    },
    {
      name: 'disconnect',
      payload: () => ({ failures: [], sources: ['MARKET'] }),
      status: 'BLOCKED',
      kindRe: /COLLECT_FAILED_EXIT_1/u,
      expectHint: true,
    },
    {
      name: 'mixed-transport',
      payload: () => ({
        failures: [
          { emitter: 'POSTCLOSE_FAILURE', code: 'TIMEOUT' },
          { emitter: 'POSTCLOSE_FAILURE', code: 'HTTP_5XX' },
        ],
        sources: ['MARKET'],
      }),
      status: 'BLOCKED',
      kindRe: /COLLECT_FAILED_EXIT_1/u,
      expectHint: true,
    },
    {
      name: 'deadline-killed',
      sleep: true,
      status: 'PENDING_OFFICIAL_DATA',
      kindRe: /TWSE_NOT_PUBLISHED/u,
      expectHint: true,
    },
    {
      name: 'written-then-killed',
      priorBothNoData: false,
      sleep: true,
      writeBeforeSleep: true,
      status: 'PENDING_OFFICIAL_DATA',
      kindRe: /TWSE_NOT_PUBLISHED/u,
      expectHint: true,
    },
    {
      name: 'single-market',
      payload: (today) => stepResultPayloadForMarker(`MARKET_PACK_FAILURE TPEX_NOT_PUBLISHED ${today}`),
      status: 'PENDING_OFFICIAL_DATA',
      kindRe: /TPEX_NOT_PUBLISHED/u,
      expectHint: false,
    },
  ]
  for (const c of cases) {
    for (const m of modes) {
      await t.test(`${c.label} ${m.name}`, (st) => {
        const fixture = setupFixtureDir(st, c.options)
        installTestSender(fixture)
        const desktopLog = path.join(fixture.podcastDir, 'desktop-alerts.log')
        const osascript = path.join(fixture.podcastDir, 'fake-osascript.sh')
        fs.writeFileSync(osascript, `#!/bin/bash\nprintf '%s\\n' "\${@: -1}" >> "${desktopLog}"\n`, { mode: 0o755 })
        const bothPayload = {
          ...stepResultPayloadForMarker(`MARKET_PACK_FAILURE TWSE_NOT_PUBLISHED ${c.options.today}`),
          both_markets_no_data: true,
        }
        const priorPayload = m.priorBothNoData === false
          ? stepResultPayloadForMarker(`MARKET_PACK_FAILURE TWSE_NOT_PUBLISHED ${c.options.today}`)
          : bothPayload
        const thirdAttempt = m.writeBeforeSleep
          ? `${writeStepResultShell(bothPayload)}\n    sleep 20`
          : m.sleep
            ? 'sleep 20'
            : `${writeStepResultShell(m.payload(c.options.today))}\n  exit 1`
        const fake = `#!/bin/bash
if [ "$1" = "--version" ]; then echo v24.13.1; exit 0; fi
case "$1" in
  *send-ops-alert.mjs) exec "${process.execPath}" "$@" ;;
  ${c.failScript})
    echo try >> attempts
    if [ "$(wc -l < attempts)" -le 2 ]; then
      ${writeStepResultShell(priorPayload)}
      echo 'MARKET_PACK_FAILURE TWSE_NOT_PUBLISHED ${c.options.today}' >&2
      exit 1
    fi
    ${thirdAttempt} ;;
esac
exit 0
`
        const f = runTrigger(fixture, fake, {
          ...c.options,
          env: {
            HOME: fixture.podcastDir,
            PODCAST_DISABLE_TELEGRAM_ALERT: '0',
            PODCAST_DISABLE_DESKTOP_ALERT: '0',
            PODCAST_OSASCRIPT_BIN: osascript,
          },
        })
        assert.equal(f.child.status, 1, f.logText())
        assert.equal(f.lines('attempts').length, 3, f.logText())
        assert.equal(f.witness.status, m.status, f.logText())
        const desktopLines = f.lines('desktop-alerts.log')
        assert.equal(desktopLines.length, 1, `${f.logText()}\n${desktopLines.join('\n')}`)
        const sent = f.lines('sent').map((line) => JSON.parse(line))
        assert.equal(sent.length, 1, f.logText())
        assert.match(sent[0].body, m.kindRe)
        if (m.name === 'deadline-killed' || m.name === 'written-then-killed') {
          assert.match(f.logText(), /POSTCLOSE_DEADLINE_KILLED/u)
          assert.match(f.logText(), /kind=TWSE_NOT_PUBLISHED attempt=3 killed=1/u)
        }
        if (m.expectHint) {
          assert.ok(sent[0].body.includes(hint), `Telegram 應含提示：${sent[0].body}`)
          assert.ok(desktopLines[0].includes(hint), `桌面通知應含提示：${desktopLines[0]}`)
          assert.ok(f.witness.message.includes(hint), `witness 應含提示：${f.witness.message}`)
        } else {
          assert.ok(!sent[0].body.includes(hint), `單市場不應含提示：${sent[0].body}`)
          assert.ok(!desktopLines[0].includes(hint), `單市場桌面通知不應含提示：${desktopLines[0]}`)
          assert.ok(!f.witness.message.includes(hint), `單市場 witness 不應含提示：${f.witness.message}`)
        }
      })
    }
  }
})

test('JP-128 重 3b：collect-market-pack 同時有雙市場無資料與其他缺件（MULTIPLE）時，仍保留 both_markets_no_data 提示', async (t) => {
  const { readPostcloseStepResult } = await import('./lib/postclose-step-result.mjs')
  const fixture = setupFixtureDir(t, JP30_WED_16)
  installRealMarketPackTools(fixture.podcastDir, { t86Missing: [], tpexMissing: [] })
  const clockPath = installDrillClock(fixture.podcastDir)
  const cacheClock = '2027-05-01T16:00:00+08:00'
  const masterPath = path.join(fixture.podcastDir, '.cache/official/tpex_master.json')
  const d = new Date(cacheClock)
  fs.utimesSync(masterPath, d, d)
  // 09-08 改成非公布錯誤（製造第 2 個錯誤 → MULTIPLE），09-09 雙市場皆回查無資料
  fs.writeFileSync(path.join(fixture.podcastDir, '.cache/official/mi_20260908.json'), JSON.stringify({ stat: '請稍候再試' }))
  fs.writeFileSync(path.join(fixture.podcastDir, '.cache/official/mi_20260909.json'), JSON.stringify({ stat: '很抱歉，沒有符合條件的資料!' }))
  fs.writeFileSync(path.join(fixture.podcastDir, '.cache/official/tpex_hl_20260909.json'), JSON.stringify({ stat: '查無資料', date: '115/09/09', tables: [{ data: [] }] }))
  const resultFile = path.join(fixture.podcastDir, 'step-result.json')
  const run = spawnSync(process.execPath, [
    `--import=${clockPath}`,
    path.join(fixture.toolsDir, 'collect-market-pack.mjs'),
    '--episode', 'ep53', '--week', '2026-09-07', '--baseline', '2026-09-04',
  ], {
    cwd: fixture.podcastDir,
    encoding: 'utf8',
    env: {
      ...process.env,
      DRILL_FIXED_NOW: cacheClock,
      PODCAST_OFFICIAL_OFFLINE: '1',
      JCV_POSTCLOSE_DATE: '2026-09-09',
      JCV_POSTCLOSE_ATTEMPT: '1',
      JCV_POSTCLOSE_RESULT_FILE: resultFile,
    },
  })
  assert.equal(run.status, 1, `${run.stdout}\n${run.stderr}`)
  const stepResult = readPostcloseStepResult(resultFile)
  assert.deepEqual(stepResult.failures, [{ emitter: 'MARKET_PACK_FAILURE', code: 'MULTIPLE' }])
  assert.equal(stepResult.both_markets_no_data, true)
})

// ── JP-128 四天整條演練（從 T-1 預備輪一路跑到當日交接，不預放盤前底） ──
function installVerifyingSectorBoardStub(podcastDir) {
  fs.writeFileSync(path.join(podcastDir, 'tools', 'collect-sector-board.mjs'), `
import fs from 'node:fs'
import path from 'node:path'
const args = process.argv.slice(2)
const readArg = (flag) => {
  const i = args.indexOf(flag)
  return i >= 0 ? args[i + 1] : null
}
const ep = readArg('--episode')
const baseline = readArg('--baseline')
const end = readArg('--end')
const packPath = readArg('--market-pack') || path.join(ep, 'market-pack.json')
const pack = JSON.parse(fs.readFileSync(packPath, 'utf8'))
if (baseline !== pack.baseline_date || end !== pack.as_of) {
  console.error('SECTOR_ARGS_MISMATCH ' + JSON.stringify({ baseline, end, packBaseline: pack.baseline_date, packAsOf: pack.as_of }))
  process.exit(9)
}
fs.appendFileSync('sector-board-verified', JSON.stringify({ ep, baseline, end, packBaseline: pack.baseline_date, packAsOf: pack.as_of }) + '\\n')
fs.writeFileSync(path.join(ep, 'sector-board.draft.json'), JSON.stringify({ as_of: end, baseline_date: baseline, stub: true }) + '\\n')
`)
  installBoardCheckerStub(podcastDir)
}

function installDrillClock(podcastDir) {
  const clockPath = path.join(podcastDir, 'tools', 'test-fake-clock.mjs')
  fs.writeFileSync(clockPath, `
const fixed = process.env.DRILL_FIXED_NOW
if (fixed) {
  const RealDate = Date
  const fixedMs = RealDate.parse(fixed)
  if (!Number.isNaN(fixedMs)) {
    const startWall = RealDate.now()
    const nowMs = () => fixedMs + (RealDate.now() - startWall)
    class FakeDate extends RealDate {
      constructor(...args) {
        super(...(args.length === 0 ? [nowMs()] : args))
      }
      static now() { return nowMs() }
    }
    globalThis.Date = FakeDate
  }
}
`)
  return clockPath
}

function installRealCheckEditorialIntake(podcastDir) {
  fs.copyFileSync(path.join(import.meta.dirname, 'check-editorial-intake.mjs'), path.join(podcastDir, 'tools', 'check-editorial-intake.mjs'))
  for (const name of ['editorial-intake.mjs', 'twse-flow-estimate-basis.mjs']) {
    fs.copyFileSync(path.join(import.meta.dirname, 'lib', name), path.join(podcastDir, 'tools', 'lib', name))
  }
}

function assertDrillHandoff(rows, expected) {
  assert.deepEqual(
    rows.map((row) => ({
      phase: row.phase,
      argsWeek: row.argsWeek,
      argsBaseline: row.argsBaseline,
      packBaseline: row.packBaseline,
      packAsOf: row.packAsOf,
      ...(row.precloseMarketAsOf !== undefined ? { precloseMarketAsOf: row.precloseMarketAsOf } : {}),
      ...(row.beforeAsOf !== undefined ? { beforeAsOf: row.beforeAsOf, afterAsOf: row.afterAsOf } : {}),
    })),
    expected,
  )
}

function makeDrillFakeNode(episodeArg, {
  clockPath,
  t1ScorecardFile = null,
  realReveal = false,
  onHandoff = true,
  onSectorBoard = true,
  cacheClock = '2027-05-01T16:00:00+08:00',
  tamperPrecloseBaseline = null,
  tamperPostcloseWeek = null,
} = {}) {
  const clockImport = `--import=${clockPath}`
  const cases = []
  cases.push(`  *collect-market-pack.mjs|*check-market-pack.mjs|*promote-draft.mjs) "${process.execPath}" -e "const fs=require('node:fs');const p='.cache/official/tpex_master.json';if(fs.existsSync(p)){const d=new Date('${cacheClock}');fs.utimesSync(p,d,d);}" && PODCAST_OFFICIAL_OFFLINE=1 DRILL_FIXED_NOW=${cacheClock} exec "${process.execPath}" "${clockImport}" "$@" ;;`)
  if (onSectorBoard) {
    cases.push(`  *collect-sector-board.mjs|*check-sector-board.mjs) exec "${process.execPath}" "${clockImport}" "$@" ;;`)
  }
  if (realReveal) {
    cases.push(`  *prepare-reveal-inputs.mjs|*check-definition-lock.mjs|*init-reveal-adjudication.mjs) exec "${process.execPath}" "${clockImport}" "$@" ;;`)
  }
  if (t1ScorecardFile) {
    cases.push(`  *run-weekly-scorecard.mjs) printf '%s\\n' '{"stub":true}' > ${episodeArg}/${t1ScorecardFile}; exit 0 ;;`)
  }
  cases.push(`  *check-editorial-intake.mjs) exec "${process.execPath}" "${clockImport}" "$@" ;;`)
  cases.push(`  *collect-editorial-intake.mjs)
    PHASE=""
    ARG_WEEK=""
    ARG_BASELINE=""
    PREV=""
    for tok in "$@"; do
      if [ "$PREV" = "--phase" ]; then PHASE="$tok"; fi
      if [ "$PREV" = "--week" ]; then ARG_WEEK="$tok"; fi
      if [ "$PREV" = "--baseline" ]; then ARG_BASELINE="$tok"; fi
      PREV="$tok"
    done
    if [ "$PHASE" = "preclose" ] && [ -n "${tamperPrecloseBaseline ?? ''}" ]; then
      ARG_BASELINE="${tamperPrecloseBaseline ?? ''}"
    fi
    if [ "$PHASE" = "postclose" ] && [ -n "${tamperPostcloseWeek ?? ''}" ]; then
      ARG_WEEK="${tamperPostcloseWeek ?? ''}"
    fi
    "${process.execPath}" -e "const fs=require('node:fs');const p='.cache/official/tpex_master.json';if(fs.existsSync(p)){const d=new Date('${cacheClock}');fs.utimesSync(p,d,d);}" || exit $?
    if [ "$PHASE" = "preclose" ]; then
      mkdir -p ${episodeArg}/.preclose-stage
      PODCAST_OFFICIAL_OFFLINE=1 DRILL_FIXED_NOW=${cacheClock} "${process.execPath}" "${clockImport}" tools/collect-market-pack.mjs --episode ${episodeArg} --week "$ARG_WEEK" --baseline "$ARG_BASELINE" --recording --provisional --out ${episodeArg}/.preclose-stage || exit $?
      exec "${process.execPath}" "${clockImport}" --input-type=module -e "
        import fs from 'node:fs'
        import { buildPrecloseIntake, sha256Bytes } from './tools/lib/editorial-intake.mjs'
        const argWeek = process.argv[1]
        const argBaseline = process.argv[2]
        const reg = JSON.parse(fs.readFileSync('episode-registry.json', 'utf8'))
        const entry = reg.episodes['${episodeArg}']
        const stage = '${episodeArg}/.intake-sources'
        fs.mkdirSync(stage, { recursive: true })
        const put = (name, body, extra = {}) => {
          const rel = stage + '/' + name
          const text = typeof body === 'string' ? body : JSON.stringify(body, null, 2) + '\\n'
          fs.writeFileSync(rel, text)
          return { path: rel, sha256: sha256Bytes(text), ...extra }
        }
        const packPath = '${episodeArg}/.preclose-stage/recording-market-pack.draft.json'
        const packBytes = fs.readFileSync(packPath)
        const pack = JSON.parse(packBytes.toString('utf8'))
        const pre = buildPrecloseIntake({
          episode: '${episodeArg.toUpperCase()}',
          airDate: entry.air_date,
          slotType: entry.slot_type,
          capturedAt: process.env.PODCAST_TEST_NOW,
          weekStart: argWeek,
          marketPack: pack,
          marketPackReceipt: { path: packPath, sha256: sha256Bytes(packBytes) },
          sectorBoard: {
            universe: { twse: { scanned_count: 1 }, tpex: { scanned_count: 1 } },
            rows: [{
              security: { stock_id: '9999', name: '假股甲', market: 'twse' },
              measures: { eligible: true, published_return_pct: 5.5, turnover_ntd: 1000 },
              memberships: {},
            }],
          },
          sectorBoardReceipt: put('preclose-sector-board.json', { as_of: pack.as_of, baseline_date: pack.baseline_date }),
          conferenceEvents: [],
          conferenceReceipts: [
            put('mops-sii.html', '<html></html>', { market: 'sii' }),
            put('mops-otc.html', '<html></html>', { market: 'otc' }),
          ],
          trackingStocks: [],
          trackingReceipt: put('tracking.md', '# tracking\\n'),
        })
        fs.writeFileSync('${episodeArg}/editorial-intake.preclose.json', JSON.stringify(pre, null, 2) + '\\n')
        fs.appendFileSync('step-handoff.jsonl', JSON.stringify({
          phase: 'preclose',
          argsWeek: argWeek,
          argsBaseline: argBaseline,
          packBaseline: pack.baseline_date,
          packAsOf: pack.as_of,
          precloseMarketAsOf: pre.data_cutoff.market_as_of.slice(0, 10),
        }) + '\\n')
      " "$ARG_WEEK" "$ARG_BASELINE"
    else
      mkdir -p ${episodeArg}/.intake-stage
      PODCAST_OFFICIAL_OFFLINE=1 DRILL_FIXED_NOW=${cacheClock} "${process.execPath}" "${clockImport}" tools/collect-market-pack.mjs --episode ${episodeArg} --week "$ARG_WEEK" --baseline "$ARG_BASELINE" --out ${episodeArg}/.intake-stage || exit $?
      exec "${process.execPath}" "${clockImport}" --input-type=module -e "
        import fs from 'node:fs'
        import { buildPostcloseDelta, sha256Bytes } from './tools/lib/editorial-intake.mjs'
        const argWeek = process.argv[1]
        const argBaseline = process.argv[2]
        const stage = '${episodeArg}/.intake-sources'
        fs.mkdirSync(stage, { recursive: true })
        const put = (name, body, extra = {}) => {
          const rel = stage + '/' + name
          const text = typeof body === 'string' ? body : JSON.stringify(body, null, 2) + '\\n'
          fs.writeFileSync(rel, text)
          return { path: rel, sha256: sha256Bytes(text), ...extra }
        }
        const preBytes = fs.readFileSync('${episodeArg}/editorial-intake.preclose.json')
        const pre = JSON.parse(preBytes.toString('utf8'))
        const packPath = '${episodeArg}/.intake-stage/market-pack.draft.json'
        const packBytes = fs.readFileSync(packPath)
        const pack = JSON.parse(packBytes.toString('utf8'))
        const delta = buildPostcloseDelta({
          preclose: pre,
          precloseReceipt: { path: '${episodeArg}/editorial-intake.preclose.json', sha256: sha256Bytes(preBytes) },
          builtAt: process.env.PODCAST_TEST_NOW,
          currentMarketPack: pack,
          currentMarketPackReceipt: { path: packPath, sha256: sha256Bytes(packBytes) },
          currentSectorBoard: {
            rows: [{
              security: { stock_id: '9999', name: '假股甲', market: 'twse' },
              measures: { eligible: true, published_return_pct: -2.1, turnover_ntd: 1500 },
              memberships: {},
            }],
          },
          currentSectorBoardReceipt: put('postclose-sector-board.json', { as_of: pack.as_of, baseline_date: pack.baseline_date }),
          currentConferenceEvents: [],
          currentConferenceReceipts: [
            put('mops-sii-post.html', '<html></html>', { market: 'sii' }),
            put('mops-otc-post.html', '<html></html>', { market: 'otc' }),
          ],
        })
        fs.writeFileSync('${episodeArg}/editorial-intake.postclose-delta.json', JSON.stringify(delta, null, 2) + '\\n')
        fs.appendFileSync('step-handoff.jsonl', JSON.stringify({
          phase: 'postclose',
          argsWeek: argWeek,
          argsBaseline: argBaseline,
          packBaseline: pack.baseline_date,
          packAsOf: pack.as_of,
          beforeAsOf: delta.market_delta.before_as_of.slice(0, 10),
          afterAsOf: delta.market_delta.after_as_of.slice(0, 10),
        }) + '\\n')
      " "$ARG_WEEK" "$ARG_BASELINE"
    fi
    exit 0 ;;`)
  cases.push(`  *run-slot.mjs) printf '%s\\n' "$*" >> run-slot-calls; exit 0 ;;`)
  cases.push(`  *strategy-evaluation-loop.mjs) printf '%s\\n' "$*" >> strategy-calls; exit 0 ;;`)
  if (onHandoff) {
    cases.push(`  *run-cowork-handoff.mjs)
    mkdir -p ${episodeArg}/cowork
    printf '%s\\n' '{"fixture":"jp128-drill-brief"}' > ${episodeArg}/cowork/brief.research.json
    exit 0 ;;`)
    cases.push(`  *check-cowork-brief.mjs)
    test -f ${episodeArg}/cowork/brief.research.json
    exit $? ;;`)
  }
  return `#!/bin/bash
if [ "$1" = "--version" ]; then echo v24.13.1; exit 0; fi
printf '%s\\n' "$*" >> invocations
case "$1" in
${cases.join('\n')}
esac
exit 0
`
}

function drillClockEnv(clockPath, now, podcastDir = null) {
  const env = { DRILL_FIXED_NOW: now, NODE_OPTIONS: `--import=${clockPath}` }
  if (podcastDir) {
    const binDir = path.join(podcastDir, '.drill-bin')
    fs.mkdirSync(binDir, { recursive: true })
    const utcIso = new Date(now).toISOString().replace(/\.\d{3}Z$/u, 'Z')
    const dateBin = path.join(binDir, 'date')
    fs.writeFileSync(dateBin, `#!/bin/bash\nif [ "$*" = "-u +%Y-%m-%dT%H:%M:%SZ" ]; then echo "${utcIso}"; exit 0; fi\nexec /bin/date "$@"\n`, { mode: 0o755 })
    env.PATH = `${binDir}:${process.env.PATH}`
  }
  return env
}

test('JP-128 blocker 回歸：TWSE 查無資料＋TPEx HTTP 503／timeout 時探測不污染失敗清單，維持 TWSE_NOT_PUBLISHED 可重試', async (t) => {
  const { readPostcloseStepResult } = await import('./lib/postclose-step-result.mjs')
  const { classifyStepFailure } = await import('./lib/post-close/retry-collect.mjs')
  const cacheClock = '2027-05-01T16:00:00+08:00'
  for (const [label, tpexMode] of [['HTTP 503', 'http503'], ['timeout', 'timeout']]) {
    await t.test(label, (st) => {
      const fixture = setupFixtureDir(st, JP30_WED_16)
      installRealMarketPackTools(fixture.podcastDir, { t86Missing: [], tpexMissing: [] })
      const clockPath = installDrillClock(fixture.podcastDir)
      const masterPath = path.join(fixture.podcastDir, '.cache/official/tpex_master.json')
      const d = new Date(cacheClock)
      fs.utimesSync(masterPath, d, d)
      // 移除 TPEx cache，讓探測真的觸發 fetch 並遇到 503/timeout
      fs.rmSync(path.join(fixture.podcastDir, '.cache/official/tpex_hl_20260909.json'), { force: true })
      fs.writeFileSync(path.join(fixture.podcastDir, '.cache/official/mi_20260909.json'), JSON.stringify({ stat: '很抱歉，沒有符合條件的資料!' }))
      const fetchStubPath = path.join(fixture.podcastDir, 'fetch-stub.mjs')
      fs.writeFileSync(fetchStubPath, `
globalThis.fetch = async (url) => {
  if (String(url).includes('tpex.org.tw')) {
    ${tpexMode === 'http503'
      ? "return new Response('unavailable', { status: 503 })"
      : "const e = new Error('timed out'); e.name = 'TimeoutError'; throw e"}
  }
  if (String(url).includes('MI_INDEX')) {
    return new Response(JSON.stringify({ stat: '很抱歉，沒有符合條件的資料!' }), { status: 200, headers: { 'content-type': 'application/json' } })
  }
  throw new Error('unexpected fetch: ' + url)
}
`)
      const resultFile = path.join(fixture.podcastDir, 'step-result.json')
      const run = spawnSync(process.execPath, [
        `--import=${clockPath}`,
        `--import=${fetchStubPath}`,
        path.join(fixture.toolsDir, 'collect-market-pack.mjs'),
        '--episode', 'ep53', '--week', '2026-09-07', '--baseline', '2026-09-04',
      ], {
        cwd: fixture.podcastDir,
        encoding: 'utf8',
        env: {
          ...process.env,
          DRILL_FIXED_NOW: cacheClock,
          PODCAST_OFFICIAL_OFFLINE: '0',
          PODCAST_OFFICIAL_RELAY_SSH: '0',
          JCV_POSTCLOSE_DATE: '2026-09-09',
          JCV_POSTCLOSE_ATTEMPT: '1',
          JCV_POSTCLOSE_RESULT_FILE: resultFile,
        },
      })
      assert.equal(run.status, 1, `${run.stdout}\n${run.stderr}`)
      assert.doesNotMatch(run.stderr, /POSTCLOSE_FAILURE/u)
      const stepResult = readPostcloseStepResult(resultFile)
      assert.deepEqual(stepResult.failures, [{ emitter: 'MARKET_PACK_FAILURE', code: 'TWSE_NOT_PUBLISHED', date: '2026-09-09' }])
      assert.equal(stepResult.both_markets_no_data ?? false, false)
      assert.deepEqual(
        classifyStepFailure({ phase: 'market-pack-collect', rc: 1, today: '2026-09-09', stepResult }),
        { kind: 'TWSE_NOT_PUBLISHED', retry: true, missingResult: false },
      )
    })
  }
})

test('JP-128 演練 1：02-02 (T-1) → 02-03 (週三 EP95 休市)：完整六天對帳卡只重驗、02-01 族群榜與研究交接', (t) => {
  const t1Options = {
    today: '2027-02-02', dow: '2', now: '2027-02-02T19:00:00+08:00', preclose: false,
    registryEntry: { episode: 95, air_date: '2027-02-03', weekday: 'wed', slot_type: 'wed', previous_published_episode: 'ep94' },
  }
  const fixture = setupFixtureDir(t, t1Options)
  installRealMarketPackTools(fixture.podcastDir, { dates: ['2027-02-01'], t86Missing: [] })
  installRealCheckEditorialIntake(fixture.podcastDir)
  installVerifyingSectorBoardStub(fixture.podcastDir)
  const clockPath = installDrillClock(fixture.podcastDir)
  const fakeNode = makeDrillFakeNode('ep95', { clockPath, t1ScorecardFile: 'weekly-scorecard-2027-02-01-data.json' })

  const r1 = runTrigger(fixture, fakeNode, { ...t1Options, env: drillClockEnv(clockPath, t1Options.now) })
  assert.equal(r1.child.status, 0, `${r1.child.stderr}\n${r1.logText()}`)
  assert.equal(r1.preclose.receipt.status, 'PRECLOSE_READY')
  assert.ok(r1.read('ep95/weekly-scorecard-2027-02-01-data.json'))
  assert.ok(r1.lines('invocations').includes('tools/collect-editorial-intake.mjs --episode auto --phase preclose --week 2027-02-01 --baseline 2027-01-29'))

  fs.rmSync(path.join(fixture.podcastDir, 'invocations'))
  const r2Now = '2027-02-03T16:00:00+08:00'
  const r2 = runTrigger(fixture, fakeNode, {
    ...t1Options, today: '2027-02-03', dow: '3', now: r2Now, env: drillClockEnv(clockPath, r2Now),
  })
  assert.equal(r2.child.status, 0, `${r2.child.stderr}\n${r2.logText()}`)
  assertDrillHandoff(r2.lines('step-handoff.jsonl').map((l) => JSON.parse(l)), [
    { phase: 'preclose', argsWeek: '2027-02-01', argsBaseline: '2027-01-29', packBaseline: '2027-01-29', packAsOf: '2027-02-01', precloseMarketAsOf: '2027-02-01' },
    { phase: 'postclose', argsWeek: '2027-02-01', argsBaseline: '2027-01-29', packBaseline: '2027-01-29', packAsOf: '2027-02-01', beforeAsOf: '2027-02-01', afterAsOf: '2027-02-01' },
  ])
  const pack = JSON.parse(r2.read('ep95/market-pack.json'))
  assert.equal(pack.as_of, '2027-02-01')
  assert.equal(pack.baseline_date, '2027-01-29')
  assert.deepEqual(r2.lines('sector-board-verified').map((l) => JSON.parse(l)), [
    { ep: 'ep95', baseline: '2027-01-29', end: '2027-02-01', packBaseline: '2027-01-29', packAsOf: '2027-02-01' },
  ])
  const calls = r2.lines('invocations')
  assert.doesNotMatch(calls.join('\n'), /collect-weekly-scorecard\.mjs/u)
  assert.ok(calls.includes('tools/verify-weekly-scorecard.mjs --episode ep95 --data-only'), calls.join('\n'))
  assert.ok(calls.includes('tools/check-cowork-brief.mjs --episode ep95 --phase research --check'), calls.join('\n'))
  assert.deepEqual(r2.lines('run-slot-calls'), [
    'tools/run-slot.mjs --episode auto --lane recording --dry-run --week 2027-02-01 --baseline 2027-01-29 --end 2027-02-03',
    'tools/run-slot.mjs --episode auto --lane recording --week 2027-02-01 --baseline 2027-01-29 --end 2027-02-03',
  ])
  assert.equal(JSON.parse(r2.read('.tmp/post-close/cowork-handoff-latest.json')).status, 'RESEARCH_INPUT_READY')
  assert.equal(r2.witness.status, 'RECORDING_DATA_READY_RELEASE_BLOCKED')
})

function setupDrill2Fixture(t) {
  const t1Options = {
    today: '2027-02-04', dow: '4', now: '2027-02-04T16:30:00+08:00', preclose: false,
    registryEntry: { episode: 96, air_date: '2027-02-05', weekday: 'fri', slot_type: 'fri', previous_published_episode: 'ep94' },
  }
  const fixture = setupFixtureDir(t, t1Options)
  installRealMarketPackTools(fixture.podcastDir, { dates: ['2027-02-01'], t86Missing: [] })
  const clockPath = installDrillClock(fixture.podcastDir)
  const regPath = path.join(fixture.podcastDir, 'episode-registry.json')
  const reg = JSON.parse(fs.readFileSync(regPath, 'utf8'))
  reg.episodes.ep94 = {
    episode: 94, air_date: '2027-01-29', weekday: 'fri', slot_type: 'fri',
    previous_published_episode: 'ep92', status: 'published', exception: null,
  }
  fs.writeFileSync(regPath, `${JSON.stringify(reg, null, 2)}\n`)
  fs.mkdirSync(path.join(fixture.podcastDir, 'ep94'), { recursive: true })
  const cardHtml = '<p>fake ep94 card</p>'
  fs.writeFileSync(path.join(fixture.podcastDir, 'ep94/card.html'), cardHtml)
  fs.writeFileSync(path.join(fixture.podcastDir, 'ep94/published-calls.json'), `${JSON.stringify({
    episode: 'EP94', forecast_role_policy: 'quadrants-v2', published_at: null, published_versions: [],
    window: { start: '2027-02-01', end: '2027-02-01' }, card_source: 'ep94/card.html',
    card_html_sha256: digest(cardHtml),
    calls: [{ code: '9999', call_id: 'EP94-9999', scored: true }, { code: '9998', call_id: 'EP94-9998', scored: false }],
  }, null, 2)}\n`)
  fs.writeFileSync(path.join(fixture.podcastDir, 'ep94/forecast-contracts.json'), `${JSON.stringify({
    episode: 'EP94', parent_population: 'published-calls.json', window: { start: '2027-02-01', end: '2027-02-01' },
    benchmark: 'profile-specific', evaluation_order: ['data_pending', 'invalidation', 'threshold', 'large_hit_upgrade'],
    contracts: [{ call_id: 'EP94-9999', contract_profile: 'q2@1' }], profile_snapshots: { 'q2@1': {} },
  }, null, 2)}\n`)
  for (const rel of [
    'prepare-reveal-inputs.mjs', 'check-definition-lock.mjs', 'init-reveal-adjudication.mjs', 'preflight-new-call.mjs',
  ]) {
    fs.copyFileSync(path.join(import.meta.dirname, rel), path.join(fixture.toolsDir, rel))
  }
  installRealCheckEditorialIntake(fixture.podcastDir)
  return { t1Options, fixture, clockPath }
}

test('JP-128 演練 2：02-04 (T-1) → 02-05 (週五 EP96 休市)：真 prepare-reveal / check-definition-lock 過 02-01 單日開獎窗', (t) => {
  const { t1Options, fixture, clockPath } = setupDrill2Fixture(t)
  const fakeNode = makeDrillFakeNode('ep96', { clockPath, realReveal: true, onSectorBoard: false })
  const expected = [
    { phase: 'preclose', argsWeek: '2027-02-01', argsBaseline: '2027-01-29', packBaseline: '2027-01-29', packAsOf: '2027-02-01', precloseMarketAsOf: '2027-02-01' },
    { phase: 'postclose', argsWeek: '2027-02-01', argsBaseline: '2027-01-29', packBaseline: '2027-01-29', packAsOf: '2027-02-01', beforeAsOf: '2027-02-01', afterAsOf: '2027-02-01' },
  ]

  const r1 = runTrigger(fixture, fakeNode, { ...t1Options, env: drillClockEnv(clockPath, t1Options.now) })
  assert.equal(r1.child.status, 0, `${r1.child.stderr}\n${r1.logText()}`)
  assert.equal(r1.preclose.receipt.status, 'PRECLOSE_READY')

  fs.rmSync(path.join(fixture.podcastDir, 'invocations'))
  const r2Now = '2027-02-05T15:30:00+08:00'
  const r2 = runTrigger(fixture, fakeNode, {
    ...t1Options, today: '2027-02-05', dow: '5', now: r2Now, env: drillClockEnv(clockPath, r2Now),
  })
  assert.equal(r2.child.status, 0, `${r2.child.stderr}\n${r2.logText()}`)
  assertDrillHandoff(r2.lines('step-handoff.jsonl').map((l) => JSON.parse(l)), expected)
  const lock = JSON.parse(r2.read('ep96/definition-lock.json'))
  assert.equal(lock.evaluation_window.start, '2027-02-01')
  assert.equal(lock.evaluation_window.end, '2027-02-01')
  assert.equal(lock.price_window.start_expected, '2027-01-29')
  assert.equal(lock.price_window.end, '2027-02-01')
  assert.deepEqual(lock.scoring_population.codes, ['9999'])
  assert.ok(r2.read('ep96/reveal-adjudication.json'))
  assert.deepEqual(r2.lines('run-slot-calls'), [
    'tools/run-slot.mjs --episode auto --lane recording --dry-run --week 2027-02-01 --baseline 2027-01-29 --end 2027-02-05',
    'tools/run-slot.mjs --episode auto --lane recording --week 2027-02-01 --baseline 2027-01-29 --end 2027-02-05',
  ])
  assert.deepEqual(r2.lines('strategy-calls'), ['tools/strategy-evaluation-loop.mjs --as-of 2027-02-05'])
  assert.ok(r2.lines('invocations').includes('tools/check-cowork-brief.mjs --episode ep96 --phase research --check'))
  assert.equal(JSON.parse(r2.read('.tmp/post-close/cowork-handoff-latest.json')).status, 'RESEARCH_INPUT_READY')
})

function assertPrecloseBaselineMismatch(rows, expected, wrongBaseline) {
  assert.equal(rows.length, expected.length, '交接紀錄列數必須與預期一致')
  assert.deepEqual(rows.slice(1), expected.slice(1), '盤後交接列必須維持與預期一致')
  assert.equal(rows[0].phase, 'preclose')
  assert.equal(rows[0].argsWeek, expected[0].argsWeek, 'preclose 週窗必須一致，只錯基期')
  assert.equal(rows[0].packAsOf, expected[0].packAsOf, 'preclose packAsOf 必須一致')
  assert.equal(rows[0].precloseMarketAsOf, expected[0].precloseMarketAsOf, 'preclose market_as_of 必須一致')
  assert.equal(rows[0].argsBaseline, wrongBaseline, 'preclose argsBaseline 必須是故意傳錯的基期')
  assert.equal(rows[0].packBaseline, wrongBaseline, 'preclose packBaseline 必須反映錯誤基期')
  assert.notEqual(rows[0].argsBaseline, expected[0].argsBaseline)
  assert.throws(() => assertDrillHandoff(rows, expected), { code: 'ERR_ASSERTION' })
}

test('JP-128 演練 2 反例：02-05 故意把預備輪基期傳錯成 2027-02-01 → 接線核對失敗', (t) => {
  const { t1Options, fixture, clockPath } = setupDrill2Fixture(t)
  const fakeNode = makeDrillFakeNode('ep96', {
    clockPath, realReveal: true, onSectorBoard: false, tamperPrecloseBaseline: '2027-02-01',
  })
  const expected = [
    { phase: 'preclose', argsWeek: '2027-02-01', argsBaseline: '2027-01-29', packBaseline: '2027-01-29', packAsOf: '2027-02-01', precloseMarketAsOf: '2027-02-01' },
    { phase: 'postclose', argsWeek: '2027-02-01', argsBaseline: '2027-01-29', packBaseline: '2027-01-29', packAsOf: '2027-02-01', beforeAsOf: '2027-02-01', afterAsOf: '2027-02-01' },
  ]
  const r1 = runTrigger(fixture, fakeNode, { ...t1Options, env: drillClockEnv(clockPath, t1Options.now) })
  assert.equal(r1.child.status, 0, `${r1.child.stderr}\n${r1.logText()}`)
  const r2 = runTrigger(fixture, fakeNode, {
    ...t1Options, today: '2027-02-05', dow: '5', now: '2027-02-05T15:30:00+08:00', env: drillClockEnv(clockPath, '2027-02-05T15:30:00+08:00'),
  })
  assert.equal(r2.child.status, 0, `${r2.child.stderr}\n${r2.logText()}`)
  const actualRows = r2.lines('step-handoff.jsonl').map((l) => JSON.parse(l))
  assertPrecloseBaselineMismatch(actualRows, expected, '2027-02-01')
  // 三種假情況（空紀錄、只剩盤前、只改錯週窗）都不准誤過反例
  assert.throws(() => assertPrecloseBaselineMismatch([], expected, '2027-02-01'), { code: 'ERR_ASSERTION' })
  assert.throws(() => assertPrecloseBaselineMismatch([actualRows[0]], expected, '2027-02-01'), { code: 'ERR_ASSERTION' })
  assert.throws(
    () => assertPrecloseBaselineMismatch([{ ...expected[0], argsWeek: '2027-01-25' }, expected[1]], expected, '2027-02-01'),
    { code: 'ERR_ASSERTION' },
  )
})

test('JP-128 演練 3：02-09 (T-1) → 02-10 (週三 EP97 休市)＋重試：對帳單暫代通過，02-01 行情與原始 witness 重試穩過', (t) => {
  const t1Options = {
    today: '2027-02-09', dow: '2', now: '2027-02-09T19:00:00+08:00', preclose: false,
    registryEntry: { episode: 97, air_date: '2027-02-10', weekday: 'wed', slot_type: 'wed', previous_published_episode: 'ep96' },
  }
  const fixture = setupFixtureDir(t, t1Options)
  installRealMarketPackTools(fixture.podcastDir, { dates: ['2027-02-01'], t86Missing: [] })
  installRealCheckEditorialIntake(fixture.podcastDir)
  installVerifyingSectorBoardStub(fixture.podcastDir)
  const clockPath = installDrillClock(fixture.podcastDir)
  // 對帳單那半由另一張並行 PR 負責，這裡以回 0 假對帳單頂著。
  const fakeNode = makeDrillFakeNode('ep97', { clockPath })

  const r1 = runTrigger(fixture, fakeNode, { ...t1Options, env: drillClockEnv(clockPath, t1Options.now) })
  assert.equal(r1.child.status, 0, `${r1.child.stderr}\n${r1.logText()}`)
  assert.equal(r1.preclose.receipt.status, 'PRECLOSE_READY')
  assert.ok(r1.lines('invocations').includes('tools/collect-editorial-intake.mjs --episode auto --phase preclose --week 2027-02-01 --baseline 2027-01-29'))

  fs.rmSync(path.join(fixture.podcastDir, 'invocations'))
  const r2Now = '2027-02-10T16:00:00+08:00'
  const r2 = runTrigger(fixture, fakeNode, {
    ...t1Options, today: '2027-02-10', dow: '3', now: r2Now, env: drillClockEnv(clockPath, r2Now, fixture.podcastDir),
  })
  assert.equal(r2.child.status, 0, `${r2.child.stderr}\n${r2.logText()}`)
  assertDrillHandoff(r2.lines('step-handoff.jsonl').map((l) => JSON.parse(l)), [
    { phase: 'preclose', argsWeek: '2027-02-01', argsBaseline: '2027-01-29', packBaseline: '2027-01-29', packAsOf: '2027-02-01', precloseMarketAsOf: '2027-02-01' },
    { phase: 'postclose', argsWeek: '2027-02-01', argsBaseline: '2027-01-29', packBaseline: '2027-01-29', packAsOf: '2027-02-01', beforeAsOf: '2027-02-01', afterAsOf: '2027-02-01' },
  ])
  const pack = JSON.parse(r2.read('ep97/market-pack.json'))
  assert.equal(pack.as_of, '2027-02-01')
  assert.equal(pack.baseline_date, '2027-01-29')
  assert.deepEqual(r2.lines('sector-board-verified').map((l) => JSON.parse(l)), [
    { ep: 'ep97', baseline: '2027-01-29', end: '2027-02-01', packBaseline: '2027-01-29', packAsOf: '2027-02-01' },
  ])
  assert.ok(r2.lines('invocations').includes('tools/check-cowork-brief.mjs --episode ep97 --phase research --check'))
  assert.deepEqual(r2.lines('run-slot-calls'), [
    'tools/run-slot.mjs --episode auto --lane recording --dry-run --week 2027-02-01 --baseline 2027-01-29 --end 2027-02-10',
    'tools/run-slot.mjs --episode auto --lane recording --week 2027-02-01 --baseline 2027-01-29 --end 2027-02-10',
  ])
  assert.equal(JSON.parse(r2.read('.tmp/post-close/cowork-handoff-latest.json')).status, 'RESEARCH_INPUT_READY')
  // 驗證原始 witness bytes 未被改寫
  const originalWitnessBytes = r2.witnessBytesAfter
  assert.match(r2.witness.started_at, /^2027-02-10T/u)

  fs.rmSync(path.join(fixture.podcastDir, 'invocations'))
  const r3Now = '2027-02-10T17:30:00+08:00'
  const r3 = runTrigger(fixture, fakeNode, {
    ...t1Options, today: '2027-02-10', dow: '3', now: r3Now, env: drillClockEnv(clockPath, r3Now, fixture.podcastDir),
  })
  assert.equal(r3.child.status, 0, `${r3.child.stderr}\n${r3.logText()}`)
  assert.equal(r3.witnessBytesAfter, originalWitnessBytes)
  assert.doesNotMatch(r3.lines('invocations').join('\n'), /collect-market-pack\.mjs|collect-sector-board\.mjs|run-cowork-handoff\.mjs/u)
})

function setupDrill4Fixture(t) {
  const t1Options = {
    today: '2027-04-06', dow: '2', now: '2027-04-06T19:00:00+08:00', preclose: false,
    registryEntry: { episode: 113, air_date: '2027-04-07', weekday: 'wed', slot_type: 'wed', previous_published_episode: 'ep112' },
  }
  const fixture = setupFixtureDir(t, t1Options)
  installRealMarketPackTools(fixture.podcastDir, {
    dates: ['2027-03-29', '2027-03-30', '2027-03-31', '2027-04-01', '2027-04-02', '2027-04-07'],
    t86Missing: [],
  })
  // 週四、週五還沒開盤：離線模式官方查無資料，collector 視為尚未開盤略過。
  for (const futureCompact of ['20270408', '20270409']) {
    fs.writeFileSync(path.join(fixture.podcastDir, '.cache/official', `mi_${futureCompact}.json`), JSON.stringify({ stat: '很抱歉，沒有符合條件的資料!' }))
  }
  installVerifyingSectorBoardStub(fixture.podcastDir)
  installRealCheckEditorialIntake(fixture.podcastDir)
  const clockPath = installDrillClock(fixture.podcastDir)
  return { t1Options, fixture, clockPath }
}

test('JP-128 演練 4：04-06 (T-1) → 04-07 (週三 EP113 開盤)：真 T-1 盤前底配 04-07 收市，跨週不比', (t) => {
  const { t1Options, fixture, clockPath } = setupDrill4Fixture(t)
  const fakeNode = makeDrillFakeNode('ep113', { clockPath })
  const expected = [
    { phase: 'preclose', argsWeek: '2027-03-29', argsBaseline: '2027-03-26', packBaseline: '2027-03-26', packAsOf: '2027-04-02', precloseMarketAsOf: '2027-04-02' },
    { phase: 'postclose', argsWeek: '2027-04-05', argsBaseline: '2027-04-02', packBaseline: '2027-04-02', packAsOf: '2027-04-07', beforeAsOf: '2027-04-02', afterAsOf: '2027-04-07' },
  ]

  const r1 = runTrigger(fixture, fakeNode, { ...t1Options, env: drillClockEnv(clockPath, t1Options.now) })
  assert.equal(r1.child.status, 0, `${r1.child.stderr}\n${r1.logText()}`)
  assert.equal(r1.preclose.receipt.status, 'PRECLOSE_READY')
  assert.ok(r1.lines('invocations').includes('tools/collect-editorial-intake.mjs --episode auto --phase preclose --week 2027-03-29 --baseline 2027-03-26'))
  const t1Preclose = JSON.parse(r1.read('ep113/editorial-intake.preclose.json'))
  assert.equal(t1Preclose.data_cutoff.market_as_of.slice(0, 10), '2027-04-02')

  fs.rmSync(path.join(fixture.podcastDir, 'invocations'))
  const r2Now = '2027-04-07T16:00:00+08:00'
  const r2 = runTrigger(fixture, fakeNode, {
    ...t1Options, today: '2027-04-07', dow: '3', now: r2Now, env: drillClockEnv(clockPath, r2Now),
  })
  assert.equal(r2.child.status, 0, `${r2.child.stderr}\n${r2.logText()}`)
  assertDrillHandoff(r2.lines('step-handoff.jsonl').map((l) => JSON.parse(l)), expected)
  const pack = JSON.parse(r2.read('ep113/market-pack.json'))
  assert.equal(pack.as_of, '2027-04-07')
  assert.equal(pack.baseline_date, '2027-04-02')
  assert.deepEqual(pack.session_dates, ['2027-04-07'])
  assert.deepEqual(r2.lines('sector-board-verified').map((l) => JSON.parse(l)), [
    { ep: 'ep113', baseline: '2027-04-02', end: '2027-04-07', packBaseline: '2027-04-02', packAsOf: '2027-04-07' },
  ])
  assert.ok(r2.lines('invocations').includes('tools/check-cowork-brief.mjs --episode ep113 --phase research --check'))
  assert.deepEqual(r2.lines('run-slot-calls'), [
    'tools/run-slot.mjs --episode auto --lane recording --dry-run --week 2027-04-05 --baseline 2027-04-02 --end 2027-04-07',
    'tools/run-slot.mjs --episode auto --lane recording --week 2027-04-05 --baseline 2027-04-02 --end 2027-04-07',
  ])
  assert.equal(JSON.parse(r2.read('.tmp/post-close/cowork-handoff-latest.json')).status, 'RESEARCH_INPUT_READY')

  // 直接檢查 r2 流程內實際寫出的 ep113/editorial-intake.postclose-delta.json
  const delta = JSON.parse(r2.read('ep113/editorial-intake.postclose-delta.json'))
  assert.equal(delta.market_delta.before_as_of.slice(0, 10), '2027-04-02')
  assert.equal(delta.market_delta.after_as_of.slice(0, 10), '2027-04-07')
  assert.deepEqual(delta.candidate_delta.changed_returns, [])
  assert.ok(delta.required_rechecks.some((line) => line.includes('上週的底，不比')), JSON.stringify(delta.required_rechecks))
})

test('JP-128 演練 4 反例：04-07 故意把上游週窗傳錯成 2027-03-29 → 接線核對失敗', (t) => {
  const { t1Options, fixture, clockPath } = setupDrill4Fixture(t)
  const fakeNode = makeDrillFakeNode('ep113', { clockPath, tamperPostcloseWeek: '2027-03-29' })
  const r1 = runTrigger(fixture, fakeNode, { ...t1Options, env: drillClockEnv(clockPath, t1Options.now) })
  assert.equal(r1.child.status, 0, `${r1.child.stderr}\n${r1.logText()}`)
  const r2 = runTrigger(fixture, fakeNode, {
    ...t1Options, today: '2027-04-07', dow: '3', now: '2027-04-07T16:00:00+08:00', env: drillClockEnv(clockPath, '2027-04-07T16:00:00+08:00'),
  })
  assert.equal(r2.child.status, 1, `${r2.child.stderr}\n${r2.logText()}`)
  assert.match(r2.logText(), /postclose market pack as_of 必須是 air_date 2027-04-07，收到 2027-04-02/u)
})

test('JP-128 一般週回歸：2026-12-16 (週三) 與 2026-12-18 (週五) invocations 逐項一致且綠燈零通知', async (t) => {
  const cases = [
    {
      label: '2026-12-16 週三 EP81',
      options: {
        today: '2026-12-16', dow: '3', now: '2026-12-16T15:01:00+08:00',
        registryEntry: { episode: 81, air_date: '2026-12-16', weekday: 'wed', slot_type: 'wed', previous_published_episode: 'ep80' },
      },
      expected: [
        'tools/check-editorial-intake.mjs auto --phase preclose',
        'tools/collect-editorial-intake.mjs --episode auto --phase postclose --week 2026-12-14 --baseline 2026-12-11',
        'tools/check-editorial-intake.mjs auto --phase postclose',
        'tools/collect-market-pack.mjs --episode ep81 --week 2026-12-14 --baseline 2026-12-11',
        'tools/check-market-pack.mjs --pack ep81/market-pack.draft.json',
        'tools/promote-draft.mjs ep81 market-pack',
        'tools/check-market-pack.mjs --pack ep81/market-pack.json',
        'tools/collect-sector-board.mjs --episode ep81 --baseline 2026-12-11 --end 2026-12-16',
        'tools/check-sector-board.mjs --scan ep81/sector-board.draft.json --market-pack ep81/market-pack.json',
        'tools/promote-draft.mjs ep81 sector-board',
        'tools/check-sector-board.mjs --scan ep81/sector-board.json --market-pack ep81/market-pack.json',
        'tools/collect-weekly-scorecard.mjs --episode ep81',
        'tools/verify-weekly-scorecard.mjs --episode ep81 --data-only',
        'tools/run-slot.mjs --episode auto --lane recording --dry-run --week 2026-12-14 --baseline 2026-12-11 --end 2026-12-16',
        'tools/run-slot.mjs --episode auto --lane recording --week 2026-12-14 --baseline 2026-12-11 --end 2026-12-16',
        'tools/strategy-evaluation-loop.mjs --as-of 2026-12-16',
        'tools/run-cowork-handoff.mjs --episode ep81 --phase research --mode prepare',
        'tools/check-cowork-brief.mjs --episode ep81 --phase research --check',
      ],
    },
    {
      label: '2026-12-18 週五 EP82',
      options: {
        today: '2026-12-18', dow: '5', now: '2026-12-18T15:30:00+08:00',
        registryEntry: { episode: 82, air_date: '2026-12-18', weekday: 'fri', slot_type: 'fri', previous_published_episode: 'ep81' },
      },
      expected: [
        'tools/check-editorial-intake.mjs auto --phase preclose',
        'tools/lib/friday-release-route.mjs --declare',
        'tools/collect-editorial-intake.mjs --episode auto --phase postclose --week 2026-12-14 --baseline 2026-12-11',
        'tools/check-editorial-intake.mjs auto --phase postclose',
        'tools/prepare-reveal-inputs.mjs --episode ep82 --source previous-window --price-start 2026-12-11 --write',
        'tools/check-definition-lock.mjs ep82',
        'tools/init-reveal-adjudication.mjs ep82',
        'tools/run-slot.mjs --episode auto --lane recording --dry-run --week 2026-12-14 --baseline 2026-12-11 --end 2026-12-18',
        'tools/run-slot.mjs --episode auto --lane recording --week 2026-12-14 --baseline 2026-12-11 --end 2026-12-18',
        'tools/strategy-evaluation-loop.mjs --as-of 2026-12-18',
        'tools/run-cowork-handoff.mjs --episode ep82 --phase research --mode prepare',
        'tools/check-cowork-brief.mjs --episode ep82 --phase research --check',
      ],
    },
  ]
  for (const c of cases) {
    for (const disableTg of ['1', '0', undefined]) {
      await t.test(`${c.label} PODCAST_DISABLE_TELEGRAM_ALERT=${disableTg ?? 'unset'}`, (st) => {
        const fixture = setupFixtureDir(st, c.options)
        if (disableTg !== '1') installTestSender(fixture)
        const realResolver = path.join(fixture.toolsDir, 'resolve-market-baseline.real.mjs')
        fs.renameSync(path.join(fixture.toolsDir, 'resolve-market-baseline.mjs'), realResolver)
        fs.writeFileSync(path.join(fixture.toolsDir, 'resolve-market-baseline.mjs'), `
import fs from 'node:fs'
fs.appendFileSync('baseline-calls', process.argv.slice(2).join(' ') + '\\n')
await import('./resolve-market-baseline.real.mjs')
`)
        const fakeNode = `#!/bin/bash
if [ "$1" = "--version" ]; then echo v24.13.1; exit 0; fi
printf '%s\\n' "$*" >> invocations
if [[ "$1" == *send-ops-alert.mjs ]]; then exec "${process.execPath}" "$@"; fi
exit 0
`
        const env = { HOME: fixture.podcastDir, PODCAST_DISABLE_TELEGRAM_ALERT: disableTg }
        const f = runTrigger(fixture, fakeNode, { ...c.options, env })
        assert.equal(f.child.status, 0, `${f.child.stderr}\n${f.logText()}`)
        assert.deepEqual(f.lines('invocations'), c.expected)
        assert.deepEqual(f.alerts, [])
        assert.equal(f.lines('sent').length, 0)
        // 週五不再重複呼叫 resolve-market-baseline.mjs（preflight 一次算完，friday-intake 直接重用 ctx.marketAsOf）
        if (c.options.dow === '5') {
          const calls = f.lines('baseline-calls')
          assert.equal(calls.filter((line) => line.endsWith(c.options.today)).length, 1, calls.join('\n'))
        }
      })
    }
  }
})
