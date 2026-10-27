import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { gunzipSync } from 'node:zlib'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const programSource = fs.readFileSync(path.join(repo, 'podcast/tools/test-desktop-ci-contracts.mjs'))
const isolationSource = fs.readFileSync(path.join(repo, 'podcast/tools/test-isolated-runtime.mjs'))
const sha = bytes => createHash('sha256').update(bytes).digest('hex')

function write(root, relative, bytes, mode = 0o600) {
  const target = path.join(root, relative)
  fs.mkdirSync(path.dirname(target), { recursive: true, mode: 0o700 })
  fs.writeFileSync(target, bytes, { mode })
  return target
}

function pin(root, relative) {
  const bytes = fs.readFileSync(path.join(root, relative))
  return { path: relative, bytes: bytes.length, sha256: sha(bytes) }
}

const nodeProgram = String.raw`import test from 'node:test';import fs from 'node:fs';import path from 'node:path';import {createHash}from'node:crypto';
const root=process.env.PODCAST_NATIVE_PROOF_ROOT;const mode=process.env.SYNTHETIC_MODE||'pass';
const sum=b=>createHash('sha256').update(b).digest('hex');
test('synthetic receiver producer',async()=>{if(mode==='hang'){await new Promise(r=>setTimeout(r,60000));return}if(mode==='nonzero')throw Error('synthetic red');
fs.mkdirSync(root,{recursive:true});const evidence=Buffer.from('synthetic-node-evidence');fs.writeFileSync(path.join(root,'node.bin'),evidence);
const row={case_id:'node.case',status:mode==='case-red'?'HARNESS_ERROR':'PASS',evidence:[{path:'node.bin',bytes:evidence.length,sha256:sum(evidence)}]};
const cases=mode==='missing'?[]:mode==='extra'?[row,{...row,case_id:'extra.case'}]:mode==='duplicate'?[row,row]:[row];
let body=JSON.stringify({schema:'podcast-conformance-case-index/v1',cases});if(mode==='json-duplicate')body='{"schema":"podcast-conformance-case-index/v1","schema":"podcast-conformance-case-index/v1","cases":[]}';fs.writeFileSync(path.join(root,'index.json'),body);console.log('synthetic-node-stdout')});`

const pythonProgram = String.raw`import os,json,hashlib,pathlib
root=pathlib.Path(os.environ['PODCAST_APPS_TRANSPORT_PROOF_ROOT']);root.mkdir(parents=True,exist_ok=True)
b=b'synthetic-python-evidence';(root/'python.bin').write_bytes(b)
(root/'index.json').write_text(json.dumps({'schema':'podcast-conformance-case-index/v1','cases':[{'case_id':'python.case','status':'PASS','evidence':[{'path':'python.bin','bytes':len(b),'sha256':hashlib.sha256(b).hexdigest()}]}]}))
print('synthetic-python-stdout')
`

function fixture({ both = false, nodeMode = 'pass', timeout = 10_000, catalogMutate } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'desktop-ci-consumer-test-'))
  fs.chmodSync(root, 0o700)
  write(root, 'podcast/tools/test-desktop-ci-contracts.mjs', programSource, 0o500)
  write(root, 'podcast/tools/test-isolated-runtime.mjs', isolationSource)
  const fixtureRoot = path.join(repo, 'podcast/tools/fixtures/launcher-snapshot')
  fs.cpSync(fixtureRoot, path.join(root, 'podcast/tools/fixtures/launcher-snapshot'), { recursive: true })
  write(root, 'podcast/tools/synthetic-node.test.mjs', nodeProgram.replace("process.env.SYNTHETIC_MODE||'pass'", `'${nodeMode}'`))
  write(root, 'podcast/tools/synthetic-python.test.py', pythonProgram)
  fs.mkdirSync(path.join(root, 'output'), { mode: 0o700 })
  const groups = [{ group_id: 'synthetic-node', engine: 'node-test', tests: ['podcast/tools/synthetic-node.test.mjs'], required_cases: ['node.case'], golden_case_ids: ['node.case'], input_pins: [pin(root, 'podcast/tools/synthetic-node.test.mjs')], with_workspace: false, timeout_ms: timeout }]
  if (both) groups.push({ group_id: 'synthetic-python', engine: 'python-script', tests: ['podcast/tools/synthetic-python.test.py'], required_cases: ['python.case'], golden_case_ids: ['python.case'], input_pins: [pin(root, 'podcast/tools/synthetic-python.test.py')], with_workspace: false, timeout_ms: timeout })
  let catalog = { schema: 'podcast-desktop-ci-contract-catalog/v1', groups }
  if (catalogMutate) catalog = catalogMutate(catalog, root) || catalog
  const catalogBytes = Buffer.from(`${JSON.stringify(catalog)}\n`)
  write(root, 'catalog.json', catalogBytes)
  return { root, catalogBytes }
}

function run(subject, extra = [], options = {}) {
  const argv = ['podcast/tools/test-desktop-ci-contracts.mjs', '--checkout-root', subject.root, '--catalog', path.join(subject.root, 'catalog.json'), '--catalog-sha256', options.catalogSha || sha(subject.catalogBytes), '--output-parent', path.join(subject.root, 'output'), ...extra]
  return spawnSync(process.execPath, argv, { cwd: subject.root, encoding: 'utf8', timeout: options.timeout || 30_000 })
}

function frames(stdout) {
  const lines = stdout.trim().split('\n'), result = []
  for (let at = 0; at < lines.length; at++) {
    if (!lines[at].startsWith('P3_DESKTOP_CONTRACT_PROOF_V1_BEGIN ')) continue
    const begin = JSON.parse(lines[at].slice(lines[at].indexOf(' ') + 1)); let encoded = ''; at++
    while (!lines[at].startsWith('P3_DESKTOP_CONTRACT_PROOF_V1_END ')) encoded += lines[at++]
    const end = JSON.parse(lines[at].slice(lines[at].indexOf(' ') + 1)); result.push({ begin, end, archive: JSON.parse(gunzipSync(Buffer.from(encoded, 'base64'))) })
  }
  return result
}

test('synthetic node and Python OS children produce complete restorable proof frames', () => {
  const subject = fixture({ both: true }); const result = run(subject)
  assert.equal(result.status, 0, result.stderr)
  const restored = frames(result.stdout); assert.deepEqual(restored.map(row => row.begin.group_id), ['synthetic-node', 'synthetic-python'])
  for (const row of restored) {
    assert.equal(row.archive.schema, 'podcast-desktop-ci-proof-archive/v1')
    assert.equal(row.archive.members.length, row.end.file_count)
    assert.ok(row.archive.members.some(member => member.path === 'capture/stdout.bin'))
    assert.ok(row.archive.members.some(member => member.path === 'proof/index.json'))
    for (const member of row.archive.members) assert.equal(sha(Buffer.from(member.content, 'base64')), member.sha256)
  }
})

test('a normal first RED is archived and a later sentinel group still executes', () => {
  const subject = fixture({ both: true, nodeMode: 'case-red' }); const result = run(subject)
  assert.equal(result.status, 1); const restored = frames(result.stdout)
  assert.deepEqual(restored.map(row => row.begin.group_id), ['synthetic-node', 'synthetic-python'])
  assert.ok(restored[1].archive.members.some(member => member.path === 'proof/python.bin'))
})

for (const mode of ['nonzero', 'missing', 'extra', 'duplicate', 'case-red', 'json-duplicate']) {
  test(`receiver rejects synthetic ${mode}`, () => {
    const result = run(fixture({ nodeMode: mode })); assert.equal(result.status, 1); assert.equal(frames(result.stdout).length, 1)
  })
}

test('catalog SHA, closed engine, argv path, pins, and cross-group IDs fail closed', () => {
  assert.equal(run(fixture(), [], { catalogSha: '0'.repeat(64) }).status, 1)
  for (const mutate of [
    catalog => { catalog.groups[0].engine = 'shell'; return catalog },
    catalog => { catalog.groups[0].tests = ['../escape.test.mjs']; return catalog },
    catalog => { catalog.groups[0].input_pins[0].sha256 = '0'.repeat(64); return catalog },
    catalog => { catalog.groups.push({ ...structuredClone(catalog.groups[0]), group_id: 'second' }); return catalog },
  ]) assert.equal(run(fixture({ catalogMutate: mutate })).status, 1)
})

test('evidence byte/hash mismatch, symlink, escape, and nonregular alias are rejected', () => {
  for (const replacement of [
    ["fs.writeFileSync(path.join(root,'node.bin'),evidence);", "fs.writeFileSync(path.join(root,'node.bin'),evidence);row.evidence[0].sha256='0'.repeat(64);"],
    ["fs.writeFileSync(path.join(root,'node.bin'),evidence);", "fs.symlinkSync('/etc/passwd',path.join(root,'node.bin'));"],
    ["fs.writeFileSync(path.join(root,'node.bin'),evidence);", "fs.mkdirSync(path.join(root,'node.bin'));"],
  ]) {
    const subject = fixture(); const target = path.join(subject.root, 'podcast/tools/synthetic-node.test.mjs')
    const source = fs.readFileSync(target, 'utf8').replace(replacement[0], replacement[1]); fs.writeFileSync(target, source)
    const catalog = JSON.parse(subject.catalogBytes); catalog.groups[0].input_pins = [pin(subject.root, 'podcast/tools/synthetic-node.test.mjs')]
    subject.catalogBytes = Buffer.from(JSON.stringify(catalog)); fs.writeFileSync(path.join(subject.root, 'catalog.json'), subject.catalogBytes)
    assert.equal(run(subject).status, 1)
  }
  const escape = fixture(); const target = path.join(escape.root, 'podcast/tools/synthetic-node.test.mjs')
  fs.writeFileSync(target, fs.readFileSync(target, 'utf8').replace("path:'node.bin'", "path:'../outside.bin'"))
  const catalog = JSON.parse(escape.catalogBytes); catalog.groups[0].input_pins = [pin(escape.root, 'podcast/tools/synthetic-node.test.mjs')]
  escape.catalogBytes = Buffer.from(JSON.stringify(catalog)); fs.writeFileSync(path.join(escape.root, 'catalog.json'), escape.catalogBytes)
  assert.equal(run(escape).status, 1)
})

test('source drift is detected after the child and timeout owns child process-group cleanup', () => {
  const drift = fixture(); const target = path.join(drift.root, 'podcast/tools/synthetic-node.test.mjs')
  fs.writeFileSync(target, fs.readFileSync(target, 'utf8').replace("console.log('synthetic-node-stdout')", `fs.appendFileSync(${JSON.stringify(target)},'\\n// drift');console.log('synthetic-node-stdout')`))
  let catalog = JSON.parse(drift.catalogBytes); catalog.groups[0].input_pins = [pin(drift.root, 'podcast/tools/synthetic-node.test.mjs')]
  drift.catalogBytes = Buffer.from(JSON.stringify(catalog)); fs.writeFileSync(path.join(drift.root, 'catalog.json'), drift.catalogBytes)
  assert.equal(run(drift).status, 1)
  const timeout = fixture({ nodeMode: 'hang', timeout: 50 }); const result = run(timeout)
  assert.equal(result.status, 1); const restored = frames(result.stdout)
  const receipt = restored[0].archive.members.find(member => member.path === 'capture/child-receipt.json')
  assert.equal(JSON.parse(Buffer.from(receipt.content, 'base64')).timed_out, true)
})

test('export cap and primary-plus-archive failure remain failures', () => {
  const cap = fixture(); const result = spawnSync(process.execPath, ['--input-type=module', '--eval', `import {runDesktopContracts} from ${JSON.stringify(path.join(cap.root, 'podcast/tools/test-desktop-ci-contracts.mjs'))};process.chdir(${JSON.stringify(cap.root)});await runDesktopContracts({checkoutRoot:${JSON.stringify(cap.root)},catalogPath:${JSON.stringify(path.join(cap.root, 'catalog.json'))},catalogSha256:${JSON.stringify(sha(cap.catalogBytes))},outputParent:${JSON.stringify(path.join(cap.root, 'output'))},maxEncodedBytes:1})`], { cwd: cap.root, encoding: 'utf8' })
  assert.notEqual(result.status, 0)
  const both = fixture({ nodeMode: 'case-red' }); const target = path.join(both.root, 'podcast/tools/synthetic-node.test.mjs')
  fs.writeFileSync(target, fs.readFileSync(target, 'utf8').replace("fs.writeFileSync(path.join(root,'index.json'),body)", "fs.writeFileSync(path.join(root,'index.json'),body);fs.symlinkSync('/etc/passwd',path.join(root,'bad-link'))"))
  const catalog = JSON.parse(both.catalogBytes); catalog.groups[0].input_pins = [pin(both.root, 'podcast/tools/synthetic-node.test.mjs')]
  both.catalogBytes = Buffer.from(JSON.stringify(catalog)); fs.writeFileSync(path.join(both.root, 'catalog.json'), both.catalogBytes)
  assert.equal(run(both).status, 1)
})
