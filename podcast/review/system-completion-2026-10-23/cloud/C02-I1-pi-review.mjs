import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { readClosureBundle } from '../../../tools/lib/closure-witness.mjs'
import { confirmedDualMarketClosure } from '../../../tools/lib/market-closure.mjs'

const W = '/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-20261023'
const oldRoot = '/tmp/C02b-R1-pi-review-xvLiLC6w'
const root = `${oldRoot}/sandbox/podcast/cases/g1-thin`
const sha = b => createHash('sha256').update(b).digest('hex')
const rows = []
const check = (label, actual, expected = true) => {
  const pass = JSON.stringify(actual) === JSON.stringify(expected)
  rows.push({ label, actual, expected, pass })
}
function manifest(dir) {
  const result = {}
  const walk = (p, prefix = '') => {
    for (const name of fs.readdirSync(p).sort()) {
      const file = path.join(p, name), rel = prefix + name, s = fs.lstatSync(file)
      if (s.isSymbolicLink()) result[rel] = { symlink: fs.readlinkSync(file), inode: s.ino }
      else if (s.isDirectory()) { result[rel + '/'] = { inode: s.ino }; walk(file, rel + '/') }
      else result[rel] = { bytes: s.size, inode: s.ino, sha256: sha(fs.readFileSync(file)) }
    }
  }
  walk(dir); return result
}
const before = manifest(oldRoot)
const helperPath = 'podcast/tools/lib/closure-witness.mjs'
const testPath = 'podcast/tools/lib/closure-witness.test.mjs'
const source = Object.fromEntries([helperPath, testPath].map(p => [p, sha(fs.readFileSync(path.join(W, p)))]))
check('exact I1 helper SHA', source[helperPath], 'aec70c85ed89c5c0480b65fa7e22ee026fc35581a078b4a283c22bcefc3e7932')
check('exact I1 test SHA', source[testPath], '03776c8f377c46c06d5213b22d7db4e86883ccac7659e692f73aae762e2b08c6')
const recovery = JSON.parse(fs.readFileSync(`${oldRoot}/source-before.json`))
for (const file of recovery.files.filter(f => ![helperPath, testPath].includes(f.path))) {
  source[file.path] = sha(fs.readFileSync(path.join(W, file.path)))
  check(`unchanged other R1 source: ${file.path}`, source[file.path], file.sha256)
}
const bundleDir = 'data/calendar-source-bundles'
const file = fs.readdirSync(path.join(root, bundleDir)).find(n => n.endsWith('.json'))
const generation = file.slice(0, -5)
const bundlePath = `${bundleDir}/${file}`
const value = readClosureBundle({ root, bundlePath, expectedGeneration: generation })
const original = JSON.stringify(value)
const frozenNodes = []
function inspectFrozen(node, location = '$') {
  if (node !== null && typeof node === 'object') {
    frozenNodes.push({ location, frozen: Object.isFrozen(node), type: Array.isArray(node) ? 'array' : 'object' })
    for (const [key, child] of Object.entries(node)) inspectFrozen(child, `${location}.${key}`)
  }
}
inspectFrozen(value)
check('every verified plain object/array recursively frozen', frozenNodes.every(n => n.frozen))
for (const [label, target, key, newValue] of [
  ['original counterexample date', value, 'affected_date', '2026-10-26'],
  ['original counterexample full_day', value, 'full_day', false],
  ['original counterexample sources.length', value.sources, 'length', 0],
  ['original counterexample generation', value, 'generation', '0'.repeat(64)],
  ['nested TWSE raw hash', value.sources[0], 'raw_sha256', '0'.repeat(64)],
  ['nested TPEx market', value.sources[1], 'market', 'twse'],
  ['replace array source', value.sources, '0', {}],
  ['nested annual path', value.annual, 'path', '../outside'],
  ['nested annual hash', value.annual, 'sha256', '0'.repeat(64)],
]) check(`Reflect.set rejected: ${label}`, Reflect.set(target, key, newValue), false)
check('Reflect.deleteProperty annual rejected', Reflect.deleteProperty(value, 'annual'), false)
check('nested descriptor deletion rejected', Reflect.deleteProperty(value.sources[0], 'raw_path'), false)
check('nested annual deletion rejected', Reflect.deleteProperty(value.annual, 'sha256'), false)
let strictError
try { value.affected_date = '2026-10-26' } catch (e) { strictError = e.name }
check('strict assignment throws TypeError (not a successful alteration)', strictError, 'TypeError')
check('all actual snapshot values unchanged', JSON.stringify(value), original)
const reject = (label, fn) => {
  let actual
  try { actual = { returned: fn() } } catch (e) { actual = { threw: e.message } }
  check(label, actual, { threw: 'CLOSURE_SOURCE_BUNDLE_INVALID' })
}
reject('true adapter rejects changed requested date 10/26', () => confirmedDualMarketClosure('2026-10-26', value))
const originalDate = confirmedDualMarketClosure('2026-10-23', value)
check('true adapter accepts original date and original generation', originalDate.source_generation, generation)
reject('structuredClone still unverified', () => confirmedDualMarketClosure('2026-10-23', structuredClone(value)))
reject('spread still unverified', () => confirmedDualMarketClosure('2026-10-23', { ...value }))
reject('thin object still unverified', () => confirmedDualMarketClosure('2026-10-23', {
  schema_version: value.schema_version, affected_date: '2026-10-23', full_day: true, generation,
  sources: [{ market: 'twse' }, { market: 'tpex' }],
}))
check('static 10/23→10/22 retained', confirmedDualMarketClosure('2026-10-23').last_complete_session, '2026-10-22')
const after = manifest(oldRoot)
check('entire original R1 evidence/fixture tree inode and SHA unchanged', JSON.stringify(after), JSON.stringify(before))
for (const [p, h] of Object.entries(source)) check(`review source remained unchanged: ${p}`, sha(fs.readFileSync(path.join(W, p))), h)
const report = {
  verdict: rows.every(r => r.pass) ? 'ACCEPT_NARROW_IMMUTABLE_SNAPSHOT' : 'REJECT',
  scope: 'I1 immutable verified in-memory snapshot only; original R1 REJECT retained; no full consumer/native/formal/fresh-fencing acceptance',
  command: [process.execPath, process.argv[1]], source,
  input: { root, bundlePath, generation, serializedSnapshotSha256: sha(original), annual: value.annual, sources: value.sources },
  frozenNodes, originalDate,
  preservation: { beforeTreeSha256: sha(JSON.stringify(before)), afterTreeSha256: sha(JSON.stringify(after)), entryCount: Object.keys(before).length, fileMutation: false },
  rows: rows.map(r => r.label.includes('entire original') ? { ...r, actual: sha(r.actual), expected: sha(r.expected), encoding: 'sha256 of complete inode/hash tree JSON' } : r),
}
console.log(JSON.stringify(report, null, 2))
process.exitCode = report.verdict === 'REJECT' ? 1 : 0
