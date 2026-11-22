import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { runChild } from './run-child.mjs'

test('guard encloses actual spawn and synchronous PID bookkeeping', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'run-child-')); let guarded = false; let pid = null
  const result = await runChild(process.execPath, ['-e', 'process.exit(0)'], { cwd: dir, log: `${dir}/log`, groupGraceMs: 1000,
    startGuard(start) { guarded = true; return start() }, onSpawn(value) { assert.equal(guarded, true); pid = value.pid } })
  assert.equal(result.code, 0); assert.equal(result.pid, pid); assert.equal(result.group_gone, true)
})

test('guard rejection and async guard spawn no child and write no bookkeeping', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'run-child-')); let count = 0
  const rejected = await runChild(process.execPath, ['-e', 'process.exit(0)'], { cwd: dir, log: `${dir}/log`, startGuard() { throw Error('CALENDAR_REF_DRIFT') }, onSpawn() { count++ } })
  assert.equal(rejected.code, 127); assert.equal(rejected.pid, null); assert.equal(count, 0)
  const asyncResult = await runChild(process.execPath, [], { cwd: dir, log: `${dir}/log`, startGuard: async start => start(), onSpawn() { count++ } })
  assert.equal(asyncResult.code, 127)
})
