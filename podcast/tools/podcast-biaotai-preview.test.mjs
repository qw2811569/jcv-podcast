import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

import { spawn as spawnChild, spawnSync } from 'node:child_process'

import { fridayTarget, runBiaotaiPreview } from './podcast-biaotai-preview.mjs'
import { discardPreviewGeneration, publishPreviewGeneration, readCompletePreview } from './lib/biaotai-preview-complete.mjs'

// 假 scanner：成功時照真 scan_biaotai 的順序先寫 JSON 再寫 markdown；name 讓兩次產出可分辨。
const writeOutputs = (args, { md = true, name = '瑞昱' } = {}) => {
  const out = args[args.indexOf('--output-dir') + 1]
  fs.mkdirSync(out, { recursive: true })
  fs.writeFileSync(path.join(out, 'biaotai-scan.json'), `{"main_ranking":[{"name":"${name}"}]}\n`)
  if (md) fs.writeFileSync(path.join(out, 'biaotai-scan.md'), `| ${name} |\n`)
}
const generations = (root, ep) => {
  const dir = path.join(root, ep, 'biaotai-preview', 'generations')
  return fs.existsSync(dir) ? fs.readdirSync(dir) : []
}
const readPair = (root, ep) => {
  const preview = readCompletePreview(root, ep)
  return preview && [preview.scan.main_ranking[0].name, fs.readFileSync(path.join(root, preview.mdRel), 'utf8')]
}
const tempRoot = (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'biaotai-preview-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  return root
}

test('上週五休市就往前一天找基期；成功即停，成功後才標完成', (t) => {
  const root = tempRoot(t)
  const calls = []
  const spawn = (_cmd, args) => {
    const start = args[args.indexOf('--price-start') + 1]
    calls.push(start)
    if (start === '2026-09-24') writeOutputs(args)
    return { status: start === '2026-09-24' ? 0 : 2, stdout: '', stderr: 'ABORT: 價格窗缺目標交易日' }
  }
  const result = runBiaotaiPreview(root, { episodeArg: 'ep60', slotType: 'fri', airDate: '2026-10-02' }, { spawn })
  assert.equal(result.status, 'PREVIEW_WRITTEN')
  assert.ok(readCompletePreview(root, 'ep60'), '成功要留完成標記')
  assert.deepEqual(calls, ['2026-09-25', '2026-09-24'])
  assert.equal(result.price_start, '2026-09-24')
})

test('資料還沒齊：三個基期都失敗回 PREVIEW_NOT_READY，帶最後一行原因；失敗的 generation 都清掉', (t) => {
  const root = tempRoot(t)
  const spawn = () => ({ status: 2, stdout: '', stderr: 'ABORT: 2026-10-02(Fri) 法人資料未完整涵蓋上市與上櫃' })
  const result = runBiaotaiPreview(root, { episodeArg: 'ep60', slotType: 'fri', airDate: '2026-10-02' }, { spawn })
  assert.equal(result.status, 'PREVIEW_NOT_READY')
  assert.match(result.reason, /法人資料未完整/u)
  assert.deepEqual(generations(root, 'ep60'), [])
})

test('不寫正式歷史：一定帶 --no-history-write 與 --no-policy-ledger-write，每次嘗試輸出到自己的 generation', (t) => {
  const root = tempRoot(t)
  const seen = []
  const spawn = (_cmd, args) => { seen.push(args); return { status: 2 } }
  runBiaotaiPreview(root, { episodeArg: 'ep61', slotType: 'fri', airDate: '2026-10-09' }, { spawn })
  assert.equal(seen.length, 3)
  for (const args of seen) {
    assert.ok(args.includes('--no-history-write'))
    assert.ok(args.includes('--no-policy-ledger-write'))
    assert.match(args[args.indexOf('--output-dir') + 1], new RegExp(`^${root}/ep61/biaotai-preview/generations/g\\d{13}-\\d+-[0-9a-f]{8}$`, 'u'))
    assert.equal(args[args.indexOf('--week-start') + 1], '2026-10-05')
  }
  assert.equal(new Set(seen.map((args) => args[args.indexOf('--output-dir') + 1])).size, 3, '三次嘗試三個不同目錄')
  assert.equal(runBiaotaiPreview(root, { episodeArg: 'ep61', slotType: 'wed', airDate: '2026-10-07' }, { spawn }).status, 'NOT_FRIDAY')
})

test('只有今天是週五集才跑', () => {
  assert.equal(fridayTarget('/nonexistent', new Date('2026-10-02T09:00:00Z')), null)
})

// R2 single-flight：完整 winner 一旦被消費就不能因另一個 caller 重跑而替換。
test('已有完整winner：不重抓、不換generation，上一份完整版原樣可讀', (t) => {
  const root = tempRoot(t)
  const target = { episodeArg: 'ep62', slotType: 'fri', airDate: '2026-10-09' }
  const ok = (_cmd, args) => { writeOutputs(args, { name: '瑞昱' }); return { status: 0 } }
  assert.equal(runBiaotaiPreview(root, target, { spawn: ok }).status, 'PREVIEW_WRITTEN')
  const before = readCompletePreview(root, 'ep62')
  assert.equal(runBiaotaiPreview(root, target, { spawn: () => { throw Error('完整winner不得重抓') } }).status, 'ALREADY_READY')
  assert.deepEqual(readPair(root, 'ep62'), ['瑞昱', '| 瑞昱 |\n'])
  assert.equal(readCompletePreview(root, 'ep62').marker.generation, before.marker.generation)
  assert.deepEqual(generations(root, 'ep62'), [before.marker.generation])
})

// Codex R11 H2：A 的子程序寫好兩檔、還沒退出時，B 整輪跑完。舊版兩者共用目錄，B 的 JSON 蓋掉 A 的，
// A 成功後對「當下」兩檔標完成＝替 JSON B＋markdown A 背書。現在 B 直接 busy，不啟 scanner。
for (const [label, bStatus, expected] of [
  ['B 失敗', 1, '瑞昱'],
  ['B scanner原本可成功', 0, '瑞昱'],
]) {
  test(`R11 H2 交錯：A 寫完未退出時 ${label}，讀到的兩檔永遠出自同一次成功`, (t) => {
    const root = tempRoot(t)
    const target = { episodeArg: 'ep62', slotType: 'fri', airDate: '2026-10-09' }
    let bResult = null
    const a = (_cmd, args) => {
      writeOutputs(args, { name: '瑞昱' })
      bResult = runBiaotaiPreview(root, target, { spawn: (_c, bArgs) => {
        writeOutputs(bArgs, { name: '聯發科', md: bStatus === 0 })
        return { status: bStatus, stdout: '', stderr: 'EIO markdown' }
      } })
      return { status: 0 }
    }
    assert.equal(runBiaotaiPreview(root, target, { spawn: a }).status, 'PREVIEW_WRITTEN')
    assert.equal(bResult.status, 'PREVIEW_BUSY')
    assert.deepEqual(readPair(root, 'ep62'), [expected, `| ${expected} |\n`])
  })
}

test('scanner 回成功但 markdown 沒寫出：不標完成', (t) => {
  const root = tempRoot(t)
  const spawn = (_cmd, args) => { writeOutputs(args, { md: false }); return { status: 0 } }
  const result = runBiaotaiPreview(root, { episodeArg: 'ep62', slotType: 'fri', airDate: '2026-10-09' }, { spawn })
  assert.equal(result.status, 'PREVIEW_NOT_READY')
  assert.equal(readCompletePreview(root, 'ep62'), null)
})

// Codex R12 H2：發布（rename）之後的回收出錯。雙程序實測是 A 先刪掉了舊目錄、B 的 lstat 拿到 ENOENT，
// 例外讓 B 以為沒發布、把已被標記指著的自己那組丟掉——標記指向不存在的目錄。這裡在同程序內重現同一個交錯：
// lstat 舊目錄之前先把它刪掉（就像另一個程序剛刪），再呼叫真的 lstat，拿到的是檔案系統給的 ENOENT。
// 寫入程序已結束的 pid：跑一個立刻結束的子程序，拿它的 pid（R13 起回收只刪寫入程序不在的 generation）。
const DEAD_PID = spawnSync(process.execPath, ['-e', '']).pid
const staleGeneration = (root, ep, id) => {
  const dir = path.join(root, ep, 'biaotai-preview', 'generations', id)
  fs.mkdirSync(dir, { recursive: true })
  const old = new Date(Date.now() - 3 * 60 * 60_000)
  fs.utimesSync(dir, old, old)
  return dir
}
test('R12 H2：回收時舊目錄已被別的程序刪掉（真 ENOENT）：照常發布，其餘舊目錄照樣回收', (t) => {
  const root = tempRoot(t)
  const target = { episodeArg: 'ep62', slotType: 'fri', airDate: '2026-10-09' }
  const goneFirst = staleGeneration(root, 'ep62', `g1000000000000-${DEAD_PID}-aaaaaaaa`)
  const stillThere = staleGeneration(root, 'ep62', `g1000000000001-${DEAD_PID}-bbbbbbbb`)
  const realLstat = fs.lstatSync
  let raced = false
  t.mock.method(fs, 'lstatSync', (file, ...rest) => {
    if (!raced && (file === goneFirst || file === stillThere)) {
      raced = true
      fs.rmSync(file, { recursive: true, force: true })
    }
    return realLstat(file, ...rest)
  })
  const errors = t.mock.method(console, 'error', () => {})
  const result = runBiaotaiPreview(root, target, { spawn: (_cmd, args) => { writeOutputs(args); return { status: 0 } } })
  t.mock.restoreAll()
  assert.equal(result.status, 'PREVIEW_WRITTEN')
  assert.ok(raced, '交錯有發生')
  assert.deepEqual(readPair(root, 'ep62'), ['瑞昱', '| 瑞昱 |\n'])
  assert.deepEqual(generations(root, 'ep62'), [readCompletePreview(root, 'ep62').marker.generation], '另一個舊目錄也回收了')
  assert.equal(errors.mock.callCount(), 0, '別人先刪掉不是錯誤')
})

test('R12 H2：回收碰到別的錯誤（EACCES）：已提交的那組仍算發布、仍可讀', (t) => {
  const root = tempRoot(t)
  const target = { episodeArg: 'ep62', slotType: 'fri', airDate: '2026-10-09' }
  const stale = staleGeneration(root, 'ep62', `g1000000000000-${DEAD_PID}-aaaaaaaa`)
  const realLstat = fs.lstatSync
  t.mock.method(fs, 'lstatSync', (file, ...rest) => {
    if (file === stale) { const error = Error(`EACCES: permission denied, lstat '${file}'`); error.code = 'EACCES'; throw error }
    return realLstat(file, ...rest)
  })
  const errors = t.mock.method(console, 'error', () => {})
  const result = runBiaotaiPreview(root, target, { spawn: (_cmd, args) => { writeOutputs(args); return { status: 0 } } })
  t.mock.restoreAll()
  assert.equal(result.status, 'PREVIEW_WRITTEN')
  assert.deepEqual(readPair(root, 'ep62'), ['瑞昱', '| 瑞昱 |\n'])
  assert.match(String(errors.mock.calls[0]?.arguments[0]), /PREVIEW_GC_SKIPPED/u)
})

test('R12 H2：丟棄不會刪掉標記正指著的那組', (t) => {
  const root = tempRoot(t)
  const target = { episodeArg: 'ep62', slotType: 'fri', airDate: '2026-10-09' }
  assert.equal(runBiaotaiPreview(root, target, { spawn: (_cmd, args) => { writeOutputs(args); return { status: 0 } } }).status, 'PREVIEW_WRITTEN')
  const current = readCompletePreview(root, 'ep62').marker.generation
  assert.equal(discardPreviewGeneration(root, 'ep62', current), false)
  assert.deepEqual(readPair(root, 'ep62'), ['瑞昱', '| 瑞昱 |\n'])
})

// Codex R13 H2：A 的兩檔已備妥、還沒發布就被暫停超過兩小時（目錄 mtime 很舊），B 發布並回收；舊版只看年齡＋
// 刪前重讀標記，B 判 A 過期，A 醒來發布後 B 才 rm，標記指向已刪的 A。現在 A 的寫入程序還在，就不回收。
test('R13 H2：寫入程序還在的舊 generation 不回收；它之後發布照樣可讀', (t) => {
  const root = tempRoot(t)
  const target = { episodeArg: 'ep62', slotType: 'fri', airDate: '2026-10-09' }
  const paused = staleGeneration(root, 'ep62', `g1000000000000-${process.pid}-cccccccc`)
  writeOutputs(['--output-dir', paused], { name: '聯發科' })
  const old = new Date(Date.now() - 3 * 60 * 60_000)
  fs.utimesSync(paused, old, old)
  assert.equal(runBiaotaiPreview(root, target, { spawn: (_cmd, args) => { writeOutputs(args); return { status: 0 } } }).status, 'PREVIEW_WRITTEN')
  assert.ok(fs.existsSync(paused), '寫入程序還在，不能回收')
  assert.equal(publishPreviewGeneration(root, 'ep62', path.basename(paused)), true)
  assert.deepEqual(readPair(root, 'ep62'), ['聯發科', '| 聯發科 |\n'])
})

// EP62 2026-10-09（國慶補假週五）：照 run-slot 的作法傳已驗休市的最後交易日；本週時段日期仍是週五。
test('播出日休市：傳 --verified-closure-last-session，週末時段日期維持週五', (t) => {
  const root = tempRoot(t)
  const calls = []
  const spawn = (_cmd, args) => {
    const i = args.indexOf('--verified-closure-last-session')
    calls.push([args[args.indexOf('--week-end') + 1], i >= 0 ? args[i + 1] : null])
    writeOutputs(args)
    return { status: 0, stdout: '', stderr: '' }
  }
  assert.equal(runBiaotaiPreview(root, { episodeArg: 'ep62', slotType: 'fri', airDate: '2026-10-09' }, { spawn }).status, 'PREVIEW_WRITTEN')
  assert.deepEqual(calls, [['2026-10-09', '2026-10-08']])
  const normal = []
  runBiaotaiPreview(tempRoot(t), { episodeArg: 'ep60', slotType: 'fri', airDate: '2026-10-02' }, { spawn: (_c, args) => { normal.push(args.includes('--verified-closure-last-session')); writeOutputs(args); return { status: 0 } } })
  assert.deepEqual(normal, [false])
})


const waitFor = async predicate => {
  const until = Date.now() + 5_000
  while (!predicate()) {
    if (Date.now() >= until) throw Error('fixture barrier timeout')
    await new Promise(resolve => setTimeout(resolve, 10))
  }
}
const resultOf = child => new Promise((resolve, reject) => {
  let stdout = '', stderr = ''
  child.stdout.on('data', bytes => { stdout += bytes })
  child.stderr.on('data', bytes => { stderr += bytes })
  child.once('error', reject)
  child.once('close', (code, signal) => resolve({ code, signal, stdout, stderr }))
})

test('R2 真兩process single-flight：busy不fetch/寫空cache；winner完整後重入不換marker，persistent inode不變', async t => {
  const root = tempRoot(t)
  const worker = path.join(root, 'worker.mjs')
  fs.writeFileSync(worker, `
import fs from 'node:fs'
import path from 'node:path'
import { runBiaotaiPreview } from ${JSON.stringify(new URL('./podcast-biaotai-preview.mjs', import.meta.url).href)}
const root = process.argv[2], owner = process.argv[3]
const result = runBiaotaiPreview(root, { episodeArg: 'ep66', slotType: 'fri', airDate: '2026-10-23' }, { spawn: (_cmd, args) => {
  fs.appendFileSync(path.join(root, 'fetches'), owner + '\\n')
  const out = args[args.indexOf('--output-dir') + 1]
  fs.writeFileSync(path.join(out, 'biaotai-scan.json'), JSON.stringify({ generated_at: owner, main_ranking: [{ name: owner }] }))
  fs.writeFileSync(path.join(out, 'biaotai-scan.md'), owner)
  if (owner === 'A') {
    fs.writeFileSync(path.join(root, 'entered'), '')
    const until = Date.now() + 8_000
    while (!fs.existsSync(path.join(root, 'release'))) {
      if (Date.now() >= until) throw Error('worker timeout')
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10)
    }
  }
  return { status: 0 }
} })
console.log(JSON.stringify(result))
`)
  const child = spawnChild(process.execPath, [worker, root, 'A'], { stdio: ['ignore', 'pipe', 'pipe'] })
  const finished = resultOf(child)
  t.after(() => { if (child.exitCode === null) child.kill('SIGKILL') })
  await waitFor(() => fs.existsSync(path.join(root, 'entered')))
  const b = spawnSync(process.execPath, [worker, root, 'B'], { encoding: 'utf8', timeout: 5_000 })
  const before = fs.existsSync(path.join(root, 'ep66/biaotai-preview/.run.lock'))
    ? fs.statSync(path.join(root, 'ep66/biaotai-preview/.run.lock')).ino : null
  const during = readCompletePreview(root, 'ep66')
  fs.writeFileSync(path.join(root, 'release'), '')
  const a = await finished
  assert.equal(b.status, 0, b.stderr)
  assert.equal(JSON.parse(b.stdout).status, 'PREVIEW_BUSY')
  assert.equal(during, null, 'busy不得標空cache或搶先發布')
  assert.equal(a.code, 0, a.stderr)
  assert.equal(JSON.parse(a.stdout).status, 'PREVIEW_WRITTEN')
  const marker = fs.readFileSync(path.join(root, 'ep66/biaotai-preview/preview-complete.json'))
  const again = spawnSync(process.execPath, [worker, root, 'C'], { encoding: 'utf8', timeout: 5_000 })
  assert.equal(again.status, 0, again.stderr)
  assert.equal(JSON.parse(again.stdout).status, 'ALREADY_READY')
  assert.deepEqual(fs.readFileSync(path.join(root, 'ep66/biaotai-preview/preview-complete.json')), marker)
  assert.equal(fs.readFileSync(path.join(root, 'fetches'), 'utf8').trim(), 'A')
  assert.equal(fs.statSync(path.join(root, 'ep66/biaotai-preview/.run.lock')).ino, before)
})

test('R2 scanner例外與損毀partial：不標完成；OS lock釋放後可重試，原partial保留', t => {
  const root = tempRoot(t), target = { episodeArg: 'ep66', slotType: 'fri', airDate: '2026-10-23' }
  assert.throws(() => runBiaotaiPreview(root, target, { spawn: (_cmd, args) => { writeOutputs(args, { md: false }); throw Error('scanner threw') } }), /scanner threw/)
  assert.equal(readCompletePreview(root, 'ep66'), null)
  const dir = path.join(root, 'ep66/biaotai-preview')
  const damaged = '{broken-marker'
  fs.writeFileSync(path.join(dir, 'preview-complete.json'), damaged)
  const partial = path.join(dir, 'generations/g1000000000000-999999-aaaaaaaa')
  fs.mkdirSync(partial, { recursive: true })
  fs.writeFileSync(path.join(partial, 'biaotai-scan.json'), 'original partial')
  assert.equal(runBiaotaiPreview(root, target, { spawn: () => ({ status: 2 }) }).status, 'PREVIEW_NOT_READY')
  assert.equal(fs.readFileSync(path.join(dir, 'preview-complete.json'), 'utf8'), damaged)
  assert.equal(runBiaotaiPreview(root, target, { spawn: (_cmd, args) => { writeOutputs(args); return { status: 0 } } }).status, 'PREVIEW_WRITTEN')
  assert.ok(readCompletePreview(root, 'ep66'))
  assert.equal(fs.readFileSync(path.join(partial, 'biaotai-scan.json'), 'utf8'), 'original partial')
})


test('R2 持鎖process被SIGKILL後核心解鎖，同inode可重試，不按年齡搶鎖', async t => {
  const root = tempRoot(t), target = { episodeArg: 'ep66', slotType: 'fri', airDate: '2026-10-23' }
  const worker = path.join(root, 'holder.mjs')
  fs.writeFileSync(worker, `import fs from 'node:fs'; import path from 'node:path';
import { runBiaotaiPreview } from ${JSON.stringify(new URL('./podcast-biaotai-preview.mjs', import.meta.url).href)};
runBiaotaiPreview(${JSON.stringify(root)}, ${JSON.stringify(target)}, { spawn: () => {
  fs.writeFileSync(${JSON.stringify(path.join(root, 'entered'))}, '');
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 8_000);
  throw Error('fixture timeout');
} });`)
  const child = spawnChild(process.execPath, [worker], { stdio: ['ignore', 'pipe', 'pipe'] })
  const finished = resultOf(child)
  t.after(() => { if (child.exitCode === null) child.kill('SIGKILL') })
  await waitFor(() => fs.existsSync(path.join(root, 'entered')))
  const lock = path.join(root, 'ep66/biaotai-preview/.run.lock')
  const inode = fs.statSync(lock).ino
  assert.equal(runBiaotaiPreview(root, target, { spawn: () => { throw Error('busy不得重抓') } }).status, 'PREVIEW_BUSY')
  child.kill('SIGKILL')
  assert.equal((await finished).signal, 'SIGKILL')
  assert.equal(runBiaotaiPreview(root, target, { spawn: (_cmd, args) => { writeOutputs(args); return { status: 0 } } }).status, 'PREVIEW_WRITTEN')
  assert.equal(fs.statSync(lock).ino, inode)
})

test('R2 不合法lock拒絕而非誤報busy，不刪原件', t => {
  const root = tempRoot(t), target = { episodeArg: 'ep66', slotType: 'fri', airDate: '2026-10-23' }
  const dir = path.join(root, 'ep66/biaotai-preview')
  fs.mkdirSync(dir, { recursive: true })
  const original = path.join(root, 'original')
  fs.writeFileSync(original, 'keep')
  fs.symlinkSync(original, path.join(dir, '.run.lock'))
  assert.throws(() => runBiaotaiPreview(root, target, { spawn: () => { throw Error('must not fetch') } }), /ELOOP/)
  assert.equal(fs.readFileSync(original, 'utf8'), 'keep')
  assert.equal(fs.lstatSync(path.join(dir, '.run.lock')).isSymbolicLink(), true)
})
