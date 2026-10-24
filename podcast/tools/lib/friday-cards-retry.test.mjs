import assert from 'node:assert/strict'
import test from 'node:test'
import { fridayCardsRetryPolicy } from './friday-cards-retry.mjs'
test('新週五15:30至22:00每十分鐘收料，界外與週三不啟動', () => {
  for (const [date, time, expected] of [
    ['2026-10-23', '15:29', false], ['2026-10-23', '15:30', true],
    ['2026-10-23', '18:10', true], ['2026-10-23', '21:50', true],
    ['2026-10-23', '22:00', true], ['2026-10-23', '22:01', false],
    ['2026-10-21', '18:10', false], ['2026-10-16', '18:10', false],
  ]) assert.equal(fridayCardsRetryPolicy(new Date(`${date}T${time}:00+08:00`)).retryPreview, expected, `${date} ${time}`)
})

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'

test('R2 真postclose已delivered不啟preview；獨立preview故障不拖research/witness', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'friday-postclose-retry-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  fs.mkdirSync(path.join(root, 'tools/lib'), { recursive: true })
  fs.mkdirSync(path.join(root, 'ep66/cowork/staged'), { recursive: true })
  fs.mkdirSync(path.join(root, '.tmp/post-close'), { recursive: true })
  fs.copyFileSync(path.resolve(import.meta.dirname, '../post-close-trigger.sh'), path.join(root, 'tools/post-close-trigger.sh'))
  fs.copyFileSync(path.join(import.meta.dirname, 'friday-cards-retry.mjs'), path.join(root, 'tools/lib/friday-cards-retry.mjs'))
  fs.writeFileSync(path.join(root, 'episode-registry.json'), JSON.stringify({ active_episode: 'ep66', episodes: { ep66: { air_date: '2026-10-23', slot_type: 'fri' } } }))
  const protectedFiles = { 'ep66/cowork/brief.research.json': '{"source":"frozen"}', 'ep66/cowork/staged/draft.md': '稿件原件',
    'ep66/editorial-intake.preclose.json': '{"frozen":true}', 'ep66/editorial-intake.postclose-delta.json': '{"frozen":true}',
    '.tmp/post-close/latest.json': '{"status":"RECORDING_DATA_READY_RELEASE_BLOCKED"}' }
  for (const [file, bytes] of Object.entries(protectedFiles)) fs.writeFileSync(path.join(root, file), bytes)
  const fake = path.join(root, 'node-fixture.sh')
  fs.writeFileSync(fake, `#!/bin/bash
if [ "$1" = '--version' ]; then echo v24.13.1; exit 0; fi
printf '%s\\n' "$*" >> invocations
case "$1" in
 *friday-cards-retry.mjs) exec '${process.execPath}' "$@" ;;
 *resolve-market-baseline.mjs) echo 2026-10-16; exit 0 ;;
 *podcast-biaotai-preview.mjs) if [ -f retry-ready ]; then printf 'complete' > preview-complete; exit 0; else exit 3; fi ;;
esac
exit 0
`, { mode: 0o700 })
  const run = time => spawnSync('/bin/bash', [path.join(root, 'tools/post-close-trigger.sh'), fake], { cwd: root, encoding: 'utf8', env: {
    ...process.env, PODCAST_TEST_DOW: '5', PODCAST_TEST_TODAY: '2026-10-23', PODCAST_TEST_NOW: `2026-10-23T${time}:00+08:00`, PODCAST_DISABLE_DESKTOP_ALERT: '1' } })
  for (const time of ['15:30', '21:50', '22:00', '22:01']) {
    const result = run(time)
    assert.equal(result.status, 0, result.stderr)
  }
  const calls = fs.readFileSync(path.join(root, 'invocations'), 'utf8')
  assert.doesNotMatch(calls, /podcast-biaotai-preview/u)
  assert.doesNotMatch(calls, /collect-editorial-intake|run-slot|run-cowork-handoff/u)
  for (const [file, bytes] of Object.entries(protectedFiles)) assert.equal(fs.readFileSync(path.join(root, file), 'utf8'), bytes, file)
})

test('正式timer Friday每10分鐘延至22:00，Wed slots逐字保全', () => {
  const source = path.resolve(import.meta.dirname, '../../../deploy/systemd-user-formal/jcv-podcast-postclose.timer')
  const timer = fs.readFileSync(source, 'utf8')
  for (let m = 18 * 60; m <= 22 * 60; m += 10) {
    const time = `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}:00`
    assert.ok(timer.includes(`OnCalendar=Fri *-*-* ${time} Asia/Taipei`), time)
  }
  // Exact ba8d9cd baseline; CI uses a depth-one checkout without historical objects.
  const originalWednesdaySlots = [
      "OnCalendar=Wed *-*-* 15:01:00 Asia/Taipei",
      "OnCalendar=Wed *-*-* 15:10:00 Asia/Taipei",
      "OnCalendar=Wed *-*-* 15:20:00 Asia/Taipei",
      "OnCalendar=Wed *-*-* 15:30:00 Asia/Taipei",
      "OnCalendar=Wed *-*-* 16:00:00 Asia/Taipei",
      "OnCalendar=Wed *-*-* 17:00:00 Asia/Taipei",
      "OnCalendar=Wed *-*-* 17:30:00 Asia/Taipei",
      "OnCalendar=Wed *-*-* 18:00:00 Asia/Taipei",
      "OnCalendar=Wed *-*-* 15:40:00 Asia/Taipei",
      "OnCalendar=Wed *-*-* 15:50:00 Asia/Taipei",
      "OnCalendar=Wed *-*-* 16:10:00 Asia/Taipei",
      "OnCalendar=Wed *-*-* 16:20:00 Asia/Taipei",
      "OnCalendar=Wed *-*-* 16:30:00 Asia/Taipei",
      "OnCalendar=Wed *-*-* 16:40:00 Asia/Taipei",
      "OnCalendar=Wed *-*-* 16:50:00 Asia/Taipei",
      "OnCalendar=Wed *-*-* 17:10:00 Asia/Taipei",
      "OnCalendar=Wed *-*-* 17:20:00 Asia/Taipei",
      "OnCalendar=Wed *-*-* 17:40:00 Asia/Taipei",
      "OnCalendar=Wed *-*-* 17:50:00 Asia/Taipei"
  ]
  assert.deepEqual(timer.split('\n').filter(x => x.startsWith('OnCalendar=Wed')), originalWednesdaySlots)
})


test('R2 獨立preview timer每10分鐘15:30至22:00，保留18:25舊slot', () => {
  const timer = fs.readFileSync(path.resolve(import.meta.dirname, '../../../deploy/systemd-user-formal/jcv-podcast-biaotai-preview.timer'), 'utf8')
  const slots = timer.split('\n').filter(x => x.startsWith('OnCalendar=')).map(x => {
    const m = /^OnCalendar=Fri \*-\*-\* (\d{2}):(\d{2}):00 Asia\/Taipei$/.exec(x)
    assert.ok(m, x)
    return Number(m[1]) * 60 + Number(m[2])
  }).sort((a,b) => a-b)
  assert.deepEqual(slots, [...Array.from({ length: 40 }, (_, i) => 930 + i * 10), 1105].sort((a,b) => a-b))
})

test('R2 真preview CLI用retry policy：21:50缺料→22:00可重抓→完整不換generation；新時窗外不抓，舊date行為保留', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'friday-preview-cli-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  fs.mkdirSync(path.join(root, 'tools/lib'), { recursive: true })
  fs.mkdirSync(path.join(root, 'bin'))
  const tools = path.resolve(import.meta.dirname, '..')
  for (const rel of ['podcast-biaotai-preview.mjs', 'lib/biaotai-preview-complete.mjs', 'lib/market-closure.mjs', 'lib/closure-witness.mjs', 'lib/research-mainline-strategy.mjs', 'lib/friday-cards-retry.mjs']) {
    fs.copyFileSync(path.join(tools, rel), path.join(root, 'tools', rel))
  }
  const clock = path.join(root, 'clock.mjs')
  fs.writeFileSync(clock, `const NativeDate = Date; globalThis.Date = class extends NativeDate { constructor(...args) { super(...(args.length ? args : [process.env.FIXTURE_NOW])) } };`)
  const scanner = path.join(root, 'scanner.mjs')
  fs.writeFileSync(scanner, `import fs from 'node:fs'; import path from 'node:path';
const root = ${JSON.stringify(root)}, args = process.argv;
fs.appendFileSync(path.join(root, 'fetches'), process.env.FIXTURE_NOW + '\\n');
if (!fs.existsSync(path.join(root, 'raw-ready'))) process.exit(2);
const out = args[args.indexOf('--output-dir') + 1];
fs.writeFileSync(path.join(out, 'biaotai-scan.json'), '{"main_ranking":[{"name":"fixture"}]}');
fs.writeFileSync(path.join(out, 'biaotai-scan.md'), 'fixture');`)
  // 真CLI/真worker/真flock，僅python scanner換成本機fixture；不連行情。
  fs.writeFileSync(path.join(root, 'bin/python3'), `#!/bin/bash\nexec '${process.execPath}' '${scanner}' "$@"\n`, { mode: 0o700 })
  const run = (date, time) => {
    fs.writeFileSync(path.join(root, 'episode-registry.json'), JSON.stringify({ active_episode: 'ep66', episodes: { ep66: { air_date: date, slot_type: 'fri' } } }))
    return spawnSync(process.execPath, ['--import', clock, path.join(root, 'tools/podcast-biaotai-preview.mjs')], { encoding: 'utf8', timeout: 5_000,
      env: { ...process.env, PATH: `${root}/bin:${process.env.PATH}`, FIXTURE_NOW: `${date}T${time}:00+08:00` } })
  }
  const result = (date, time, status, code) => {
    const child = run(date, time)
    assert.equal(child.status, code, child.stderr)
    assert.equal(JSON.parse(child.stdout).status, status, child.stdout)
  }
  result('2026-10-23', '15:29', 'NOT_DUE', 0)
  assert.equal(fs.existsSync(path.join(root, 'fetches')), false)
  fs.mkdirSync(path.join(root, 'ep66/biaotai-preview'), { recursive: true })
  const lock = path.join(root, 'ep66/biaotai-preview/.run.lock')
  const fd = fs.openSync(lock, 'a')
  try {
    assert.equal(spawnSync('/usr/bin/flock', ['-n', '3'], { stdio: ['ignore', 'ignore', 'ignore', fd] }).status, 0)
    result('2026-10-23', '21:50', 'PREVIEW_BUSY', 3)
    assert.equal(fs.existsSync(path.join(root, 'fetches')), false, 'busy CLI不得fetch')
    assert.equal(fs.existsSync(path.join(root, 'ep66/biaotai-preview/preview-complete.json')), false)
  } finally { fs.closeSync(fd) }
  result('2026-10-23', '15:30', 'PREVIEW_NOT_READY', 3)
  result('2026-10-23', '21:50', 'PREVIEW_NOT_READY', 3)
  fs.writeFileSync(path.join(root, 'raw-ready'), '')
  result('2026-10-23', '22:00', 'PREVIEW_WRITTEN', 0)
  const marker = path.join(root, 'ep66/biaotai-preview/preview-complete.json')
  const before = fs.readFileSync(marker)
  result('2026-10-23', '22:00', 'ALREADY_READY', 0)
  assert.deepEqual(fs.readFileSync(marker), before)
  const fetches = fs.readFileSync(path.join(root, 'fetches'))
  result('2026-10-23', '22:01', 'NOT_DUE', 0)
  assert.deepEqual(fs.readFileSync(path.join(root, 'fetches')), fetches)
  // 舊date不套新時窗；只在fixture移除marker，以驗仍可fetch。
  fs.rmSync(marker)
  result('2026-10-16', '23:00', 'PREVIEW_WRITTEN', 0)
})
