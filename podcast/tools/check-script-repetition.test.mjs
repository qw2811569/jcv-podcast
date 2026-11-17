import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import test from 'node:test'

const cli = path.join(import.meta.dirname, 'check-script-repetition.mjs')
const fixture = name => path.join(import.meta.dirname, 'fixtures/script-repetition', name)
const run = args => spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' })

test('CLI exit 0 並警告 EP64 重播，exit 0 允許 EP63 跨段引用', () => {
  const blocked = run([fixture('ep64-recorded.md')])
  assert.equal(blocked.status, 0)
  assert.match(blocked.stdout, /WARN SCRIPT_REPETITION.*鴻海/u)
  assert.equal(run([fixture('ep63-draft.md')]).status, 0)
})

test('CLI 缺檔、空稿與錯誤參數 exit 2，不能冒充完成檢查', t => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'script-repetition-cli-'))
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }))
  const empty = path.join(tmp, 'empty.md')
  fs.writeFileSync(empty, '')
  for (const args of [[], ['--skip'], [empty], [path.join(tmp, 'missing')]]) assert.equal(run(args).status, 2)
})
