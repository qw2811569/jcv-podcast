import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { checkWritingStyle } from './lib/cowork-style.mjs'

const root = fileURLToPath(new URL('../..', import.meta.url))
let temp, kit
before(() => {
  temp = fs.mkdtempSync(path.join(os.tmpdir(), 'acceptance-kit-test-'))
  kit = path.join(temp, 'bundle')
  const child = spawnSync('python3', [path.join(root, 'podcast/tools/package-acceptance-kit.py'), '--out', kit], { encoding: 'utf8' })
  assert.equal(child.status, 0, child.stderr)
})
after(() => fs.rmSync(temp, { recursive: true, force: true }))
function invoke(outbox = path.join(kit, 'samples/ep70-r4'), extra = []) {
  const child = spawnSync(process.execPath, [path.join(kit, 'acceptance-kit-v1.0.0.mjs'), '--outbox', outbox,
    '--episode', 'ep70', '--revision', '4', '--slot', 'fri', ...extra], { encoding: 'utf8', env: { PATH: process.env.PATH } })
  return { ...child, value: JSON.parse(child.stdout) }
}
function copySample() {
  const outbox = fs.mkdtempSync(path.join(temp, 'outbox-'))
  fs.cpSync(path.join(kit, 'samples/ep70-r4'), outbox, { recursive: true })
  return outbox
}

test('real EP70 r4 matches independent known missing units; canonical style and fixed checker parity; readonly inputs', () => {
  const outbox = path.join(kit, 'samples/ep70-r4')
  const beforeBytes = fs.readdirSync(outbox).map(f => [f, fs.readFileSync(path.join(outbox, f))])
  const result = invoke(outbox)
  assert.equal(result.status, 1)
  assert.equal(result.value.formal_checks, 'NOT_RUN')
  assert.equal(result.stderr.trim().split('\n').length, 1)
  const fixed = result.value.checks.find(c => c.name === 'fixed-units')
  assert.deepEqual(fixed.result.missing, ['大小事後來呢', '每週台股大小事'])
  const canonical = spawnSync('python3', ['-I', '-B', path.join(root, 'podcast/app-tools/check-fixed-units/check-fixed-units-v1.0.1.py'),
    '--slot', 'fri', '--contract', path.join(root, 'podcast/tools/episode-types.json'), path.join(outbox, 'broadcast-script.md')], { encoding: 'utf8' })
  assert.equal(canonical.status, 1)
  assert.deepEqual(fixed.result, JSON.parse(canonical.stdout))
  const style = checkWritingStyle({ episodeNumber: 70, script: fs.readFileSync(path.join(outbox, 'broadcast-script.md'), 'utf8'),
    title: fs.readFileSync(path.join(outbox, 'title-and-description.md'), 'utf8') })
  assert.deepEqual(result.value.checks.find(c => c.name === 'writing-style').audits, style.audits)
  assert.equal(result.value.checks.find(c => c.name === 'title-and-description').status, 'PASS')
  for (const [f, bytes] of beforeBytes) assert.deepEqual(fs.readFileSync(path.join(outbox, f)), bytes)
})
test('portable source bytes and extracted title function equal canonical source, with no copied gate dependency', () => {
  assert.deepEqual(fs.readFileSync(path.join(kit, 'lib/cowork-style.mjs')), fs.readFileSync(path.join(root, 'podcast/tools/lib/cowork-style.mjs')))
  const source = fs.readFileSync(path.join(root, 'podcast/tools/check-cowork-staged.mjs'), 'utf8')
  const copied = fs.readFileSync(path.join(kit, 'lib/title-output.mjs'), 'utf8')
  assert.ok(source.includes(copied))
  assert.ok(copied.startsWith('export function checkTitleAndDescriptionOutput('))
  assert.ok(!copied.includes('import '))
})
test('malformed title and explicit style errors retain same canonical findings as warnings', () => {
  const outbox = copySample()
  fs.appendFileSync(path.join(outbox, 'broadcast-script.md'), '\n各位好，**今天——看看。**\n')
  fs.writeFileSync(path.join(outbox, 'title-and-description.md'), '缺標題與描述')
  const { value, status } = invoke(outbox)
  assert.equal(status, 1)
  assert.equal(value.checks.find(c => c.name === 'title-and-description').status, 'WARN')
  assert.ok(value.checks.find(c => c.name === 'writing-style').audits.flatMap(a => a.findings).some(f => f.rule === 'owner-rejected-phrase'))
})
test('declared hashes distinguish omitted, exact and one-byte drift without declaring native receipt', () => {
  const outbox = copySample(), first = invoke(outbox)
  assert.equal(first.value.checks.find(c => c.name === 'declared-receipt-bytes').status, 'NOT_RUN')
  const manifest = path.join(temp, 'manifest.json')
  fs.writeFileSync(manifest, JSON.stringify({ files: first.value.files }))
  const exact = invoke(outbox, ['--manifest', manifest])
  const check = exact.value.checks.find(c => c.name === 'declared-receipt-bytes')
  assert.equal(check.status, 'PASS')
  assert.equal(check.provenance, 'LOCAL_DECLARATION_NOT_NATIVE_DRIVE_VERIFICATION')
  fs.appendFileSync(path.join(outbox, 'candidate-review.md'), '\n')
  const drift = invoke(outbox, ['--manifest', manifest])
  assert.equal(drift.status, 2)
  assert.equal(drift.value.checks.find(c => c.name === 'declared-receipt-bytes').status, 'ERROR')
})
test('missing file, invalid UTF-8 and symlink never turn into full acceptance', () => {
  const outbox = copySample()
  fs.unlinkSync(path.join(outbox, 'candidate-review.md'))
  assert.equal(invoke(outbox).status, 1)
  fs.writeFileSync(path.join(outbox, 'candidate-review.md'), Buffer.from([0xff]))
  assert.equal(invoke(outbox).status, 2)
  fs.unlinkSync(path.join(outbox, 'candidate-review.md'))
  fs.symlinkSync(path.join(outbox, 'broadcast-script.md'), path.join(outbox, 'candidate-review.md'))
  assert.equal(invoke(outbox).status, 2)
})
test('refuses source tamper and output inside outbox; JSON and summary stay separate', () => {
  const outbox = copySample()
  const result = invoke(outbox, ['--output', path.join(outbox, 'result.json')])
  assert.equal(result.status, 2)
  assert.equal(fs.existsSync(path.join(outbox, 'result.json')), false)
  const contract = path.join(kit, 'episode-types.json'), original = fs.readFileSync(contract)
  fs.appendFileSync(contract, '\n')
  const tampered = invoke(outbox)
  assert.equal(tampered.status, 2)
  assert.match(tampered.value.reason, /KIT_SOURCE_DRIFT/u)
  fs.writeFileSync(contract, original)
})
