import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const lib = fileURLToPath(new URL('./fixtures/launcher-snapshot/scripts/lib/', import.meta.url))
const script = path.join(lib, 'compose-agent-brief.sh')
const preamble = fs.readFileSync(path.join(lib, 'agent-data-integrity-preamble.md'), 'utf8')

function fixture(t) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'launcher-context-'))
  t.after(() => fs.rmSync(home, { recursive: true, force: true }))
  const config = path.join(home, '.config')
  const defaultRoot = path.join(config, 'jcv-development')
  const customRoot = path.join(home, 'custom')
  function compose(env = {}) {
    return spawnSync('bash', ['-c', 'source "$1" && compose_agent_brief_text "BODY"', 'bash', script], {
      env: { PATH: process.env.PATH, HOME: home, ...env },
      encoding: 'utf8',
    })
  }
  return { config, defaultRoot, customRoot, compose }
}

function assertPortable(result) {
  assert.equal(result.status, 0, result.stderr)
  assert.equal(result.stdout, preamble + 'BODY')
}

function assertMissingLoader(result) {
  assert.equal(result.status, 3)
  assert.match(result.stderr, /shared context loader 缺檔/u)
  assert.equal(result.stdout, '')
}

test('只有舊資料夾仍完整帶入 preamble', t => {
  const { defaultRoot, compose } = fixture(t)
  fs.mkdirSync(defaultRoot, { recursive: true })
  assertPortable(compose())
  assertPortable(compose({ JCV_SHARED_CONTEXT_ROOT: '' }))
})

test('明確指定的 root 缺 loader 時拒絕派工', t => {
  const { customRoot, compose } = fixture(t)
  fs.mkdirSync(customRoot)
  assertMissingLoader(compose({ JCV_SHARED_CONTEXT_ROOT: customRoot }))
})

test('只有標記檔且預設目錄缺 loader 時拒絕派工', t => {
  const { config, defaultRoot, compose } = fixture(t)
  fs.mkdirSync(defaultRoot, { recursive: true })
  fs.writeFileSync(path.join(config, 'jcv-shared-context-required'), '')
  assertMissingLoader(compose())
})

test('指定 root 時由 loader 組合 preamble 和 stdin', t => {
  const { customRoot, compose } = fixture(t)
  fs.mkdirSync(customRoot)
  fs.writeFileSync(path.join(customRoot, 'shared-context.py'), `
import sys
from pathlib import Path

root = Path(__file__).parent
if sys.argv[1:5] != ["--root", str(root), "compose", "--preamble"]:
    sys.exit(1)
print("loader called", file=sys.stderr)
sys.stdout.buffer.write(Path(sys.argv[5]).read_bytes() + sys.stdin.buffer.read())
`)
  const result = compose({ JCV_SHARED_CONTEXT_ROOT: customRoot })
  assert.equal(result.status, 0, result.stderr)
  assert.match(result.stderr, /loader called/u)
  assert.equal(result.stdout, preamble + 'BODY')
})

test('全新 HOME 未宣告時仍完整帶入 preamble', t => {
  assertPortable(fixture(t).compose())
})
