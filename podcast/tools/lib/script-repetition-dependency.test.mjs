import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import test from 'node:test'

test('名稱表缺失只讓掃描 fail closed，staged checker import 不拖垮其他lane', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'repetition-dependency-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const tools = path.resolve(import.meta.dirname, '..')
  fs.cpSync(tools, path.join(root, 'tools'), { recursive: true, filter: src => fs.statSync(src).isDirectory() ? !/(browser|__pycache__)$/u.test(src) : /\.(mjs|json)$/u.test(src) })
  fs.symlinkSync(path.resolve(tools, '../../node_modules'), path.join(root, 'node_modules'))
  const result = spawnSync(process.execPath, ['--input-type=module', '-e', `
    import './tools/check-cowork-staged.mjs'
    import { inspectScriptRepetition } from './tools/lib/script-repetition.mjs'
    console.log('IMPORT_OK')
    console.log(JSON.stringify(inspectScriptRepetition('鴻海比較便宜。')))
  `], { cwd: root, encoding: 'utf8' })
  assert.equal(result.status, 0, result.stderr)
  assert.match(result.stdout, /IMPORT_OK/u)
  assert.match(result.stdout, /SCRIPT_REPETITION 名稱表無法讀取/u)
})
