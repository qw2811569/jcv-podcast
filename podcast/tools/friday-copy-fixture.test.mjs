import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import test from 'node:test'
import { installFridayCopyFixture } from './testlib/friday-copy-fixture.mjs'

test('Friday copy fixture loads real cyclic imports without parent checkout or workspace', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'friday-copy-closure-'))
  const tools = path.join(root, 'tools')
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  installFridayCopyFixture(tools)
  const run = () => spawnSync(process.execPath, ['--input-type=module', '-e',
    `const m = await import('./lib/friday-copy-amendment.mjs'); console.log(m.hasFridayCopy(process.cwd()))`,
  ], { cwd: tools, encoding: 'utf8', env: { PATH: process.env.PATH } })

  const loaded = run()
  assert.equal(loaded.status, 0, `${loaded.stdout}${loaded.stderr}`)
  assert.equal(loaded.stdout.trim(), 'false')
  fs.unlinkSync(path.join(tools, 'lib/ep62-promotion-state.mjs'))
  const missing = run()
  assert.notEqual(missing.status, 0)
  assert.match(missing.stderr, /ERR_MODULE_NOT_FOUND/u)
  assert.match(missing.stderr, /ep62-promotion-state\.mjs/u)
})
