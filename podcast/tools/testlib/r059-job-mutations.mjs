// 可重跑的 TDD 防線移除驗證。只改 mkdtemp 的副本；工作樹 production 不寫入。
// 用法：node podcast/tools/testlib/r059-job-mutations.mjs /tmp/r059-b4-evidence
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'

const TOOLS = path.resolve(import.meta.dirname, '..')
const TEST = 'podcast/tools/r059-delivery-card-integration.test.mjs'
const sha = file => createHash('sha256').update(fs.readFileSync(file)).digest('hex')
const output = path.resolve(process.argv[2] ?? fs.mkdtempSync(path.join(os.tmpdir(), 'r059-mutation-evidence-')))
fs.mkdirSync(output, { recursive: true })
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'r059-job-mutations-'))
const pristine = path.join(scratch, 'pristine')
fs.cpSync(TOOLS, path.join(pristine, 'podcast/tools'), { recursive: true })
fs.mkdirSync(path.join(pristine, 'podcast/data'), { recursive: true })
fs.copyFileSync(path.resolve(TOOLS, '../data/shared-rules.json'), path.join(pristine, 'podcast/data/shared-rules.json'))
fs.symlinkSync(fs.realpathSync(path.resolve(TOOLS, '../../node_modules')), path.join(pristine, 'node_modules'))
const deliveryFile = 'podcast/tools/run-podcast-delivery-job.mjs', cardFile = 'podcast/tools/run-podcast-card-job.mjs'
const guardFiles = [deliveryFile, cardFile]
const before = Object.fromEntries(guardFiles.map(file => [file, sha(path.resolve(TOOLS, '../..', file))]))
const removeProjectionGuard = index => source => {
  const matches = [...source.matchAll(/^\s*requireMarketProjection\(\)$/gmu)]
  assert.equal(matches.length, 4, 'mutation must identify all four current delivery guards')
  const hit = matches[index]
  return source.slice(0, hit.index) + '\n    // isolated mutation: guard removed\n' + source.slice(hit.index + hit[0].length)
}
const replaceOnce = (needle, replacement) => source => {
  assert.equal(source.split(needle).length, 2, `mutation anchor is not unique: ${needle}`)
  return source.replace(needle, replacement)
}
const bypassCardGuard = replaceOnce("if (!['READY', 'NOT_APPLICABLE'].includes(projection.status)) return { ...base, status: 'INPUT_BLOCKED', model_calls: 0,",
  "if (false) return { ...base, status: 'INPUT_BLOCKED', model_calls: 0,")
const mutations = [
  { id: 'ready-accepted-reuse', pattern: '^B4 READY', file: deliveryFile,
    change: replaceOnce('    if (!state.accepted) {', '    if (true) {') },
  { id: 'late-full-adoption-guard', pattern: '^B4 late full', file: deliveryFile, change: removeProjectionGuard(1) },
  { id: 'signed-to-adoption-guard', pattern: '^B4 source changes after signed', file: deliveryFile, change: removeProjectionGuard(1) },
  { id: 'recording-to-notion-guard', pattern: '^B4 source changes after recording', file: deliveryFile, change: removeProjectionGuard(2) },
  { id: 'final-receipt-guard', pattern: '^B4 source changes during Notion', file: deliveryFile, change: removeProjectionGuard(3) },
  { id: 'adoption-bytes-guard', pattern: '^B4 adoption source bytes', file: deliveryFile, change: removeProjectionGuard(1) },
  { id: 'notion-bytes-input-guard', pattern: '^B4 Notion source bytes', file: deliveryFile,
    change: replaceOnce("    if (!unchanged()) throw Error('DELIVERY_INPUT_CHANGED_AFTER_GATE')", '    // isolated mutation: source equality guard removed') },
  { id: 'delivered-readonly-guard', pattern: '^B4 delivered EP62', file: deliveryFile,
    change: replaceOnce("if (!['READY', 'NOT_APPLICABLE'].includes(projection.status)) return { ...base, status: 'REPAIR_REQUIRED', read_only: true,",
      "if (false) return { ...base, status: 'REPAIR_REQUIRED', read_only: true,") },
  ...['check', 'post-deadline'].flatMap(fastPath => ['raw', 'checker'].map(damage => ({
    id: `card-${fastPath}-${damage}-guard`, pattern: `^B4 card ${fastPath} ALREADY_VERIFIED:.* ${damage} projection`, file: cardFile, change: bypassCardGuard,
  }))),
]
const receipts = []
for (const mutation of mutations) {
  const root = path.join(scratch, mutation.id)
  fs.cpSync(pristine, root, { recursive: true, verbatimSymlinks: true })
  const file = path.join(root, mutation.file)
  fs.writeFileSync(file, mutation.change(fs.readFileSync(file, 'utf8')))
  const args = ['--test', '--test-reporter=tap', `--test-name-pattern=${mutation.pattern}`, TEST]
  const result = spawnSync(process.execPath, args, { cwd: root, encoding: 'utf8', timeout: 60_000, maxBuffer: 2 * 1024 * 1024 })
  const log = `${result.stdout ?? ''}${result.stderr ?? ''}`
  fs.writeFileSync(path.join(output, `${mutation.id}.tap`), log)
  assert.equal(result.error, undefined, `mutation ${mutation.id} had infrastructure failure`)
  assert.equal(result.status, 1, `mutation ${mutation.id} must turn its normal test red`)
  assert.match(log, /not ok [0-9]+ - B4/u, 'must fail the named test, not module loading')
  assert.match(log, /ERR_ASSERTION|AssertionError/u)
  assert.match(log, /# tests 1\b/u, 'mutation must select exactly one scenario')
  receipts.push({ id: mutation.id, pattern: mutation.pattern, file: mutation.file, exit_code: result.status,
    command: [process.execPath, ...args], cwd: root, log: path.join(output, `${mutation.id}.tap`),
    mutation_sha256: sha(file), outcome: 'RED' })
  console.log(`${mutation.id}: RED exit=${result.status}`)
}
const after = Object.fromEntries(guardFiles.map(file => [file, sha(path.resolve(TOOLS, '../..', file))]))
assert.deepEqual(after, before, 'original production files must remain byte-identical')
fs.writeFileSync(path.join(output, 'mutations.json'), JSON.stringify({ scratch, original_production_sha256: before,
  original_production_unchanged: true, receipts }, null, 2) + '\n')
console.log(`MUTATIONS_PASS ${receipts.length}/${mutations.length}; source=${scratch}; evidence=${output}`)
