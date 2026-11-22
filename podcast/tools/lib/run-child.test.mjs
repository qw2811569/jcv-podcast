import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { runChild } from './run-child.mjs'

test('C02-S2-runChild invokes startGuard at actual spawn', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'c02-run-child-'))
  let guards = 0; let spawns = 0
  const result = await runChild(process.execPath, ['-e', 'process.exit(0)'], { cwd: dir, log: path.join(dir, 'child.log'),
    startGuard(start) { guards += 1; start() }, onSpawn() { spawns += 1 } })
  assert.equal(result.code, 0); assert.equal(guards, 1); assert.equal(spawns, 1)
})

test('C02-S2-runChild refuses a guard that does not initiate', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'c02-run-child-'))
  const result = await runChild(process.execPath, ['-e', 'process.exit(9)'], { cwd: dir, log: path.join(dir, 'child.log'), startGuard() {} })
  assert.equal(result.code, 127); assert.match(result.error, /DID_NOT_START/u)
})
