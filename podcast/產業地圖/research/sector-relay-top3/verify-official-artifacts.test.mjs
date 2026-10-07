import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'
import {execFileSync} from 'node:child_process'
import {fileURLToPath, pathToFileURL} from 'node:url'
import {main, sha} from './run.mjs'
import {verifyOfficialArtifacts} from './verify-official-artifacts.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const codeFiles = ['spec.json', 'contract.mjs', 'contract.test.mjs', 'collect.mjs', 'collect.test.mjs', 'input.mjs', 'input.test.mjs', 'engine.mjs', 'engine.test.mjs', 'run.mjs', 'run.test.mjs', 'execution-notes.md']

function fixture() {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'official-consumer-check-'))
  for (const file of codeFiles) fs.copyFileSync(path.join(here, file), path.join(directory, file))
  // Share frozen raw packets read-only; never duplicate the archive or mutate through this link.
  fs.symlinkSync(path.join(here, 'data'), path.join(directory, 'data'), 'dir')
  main({directory})
  return directory
}

test('stored official outputs are verified against a fresh source reconstruction without writes', () => {
  const directory = fixture()
  try {
    const files = fs.readdirSync(path.join(directory, 'results')).sort()
    const hashes = files.map(file => sha(fs.readFileSync(path.join(directory, 'results', file))))
    const verified = verifyOfficialArtifacts({directory})
    assert.equal(verified.status, 'PASS')
    assert.equal(verified.artifacts_verified, 4)
    assert.equal(verified.rows_verified, 180)
    assert.equal(verified.primary_rows_verified, 90)
    assert.equal(verified.summary_groups_verified, 24)
    assert.equal(verified.checkpoints_verified, 45)
    assert.equal(verified.independent_math, false)
    assert.deepEqual(files.map(file => sha(fs.readFileSync(path.join(directory, 'results', file)))), hashes)
  } finally { fs.rmSync(directory, {recursive: true, force: true}) }
})

test('tampered rows, summary, rendered report, receipt, and omitted code hashes cannot pass', () => {
  const directory = fixture()
  try {
    const read = file => fs.readFileSync(path.join(directory, 'results', file))
    const write = (file, value) => fs.writeFileSync(path.join(directory, 'results', file), value)
    const receiptName = 'official-receipt.json'
    const goodReceipt = read(receiptName)
    for (const file of ['official-summary.json', 'official-rows.jsonl.gz', 'official-report.md']) {
      const good = read(file)
      let changed
      if (file.endsWith('.gz')) {
        const rows = zlib.gunzipSync(good).toString().trim().split('\n').map(JSON.parse)
        rows[0].decision_date_label = '2025-01-03(Fri)'
        changed = zlib.gzipSync(Buffer.from(rows.map(row => JSON.stringify(row)).join('\n') + '\n'))
      } else if (file.endsWith('.json')) {
        const summary = JSON.parse(good)
        summary.groups[0].settled += 1
        changed = Buffer.from(JSON.stringify(summary, null, 2) + '\n')
      } else changed = Buffer.concat([good, Buffer.from('\nUNVERIFIED REPORT CHANGE\n')])
      write(file, changed)
      // Updating its receipt hash too must not conceal wrong content or a stale denominator.
      const receipt = JSON.parse(goodReceipt)
      receipt.outputs[file] = sha(changed)
      write(receiptName, JSON.stringify(receipt, null, 2) + '\n')
      assert.throws(() => verifyOfficialArtifacts({directory}), /OFFICIAL_ARTIFACT_MISMATCH/, file)
      write(file, good)
      write(receiptName, goodReceipt)
    }
    for (const mutate of [
      receipt => { receipt.inputs.manifest_sha256 = '0'.repeat(64) },
      receipt => { receipt.inputs.source_packets[0].sha256_raw = '0'.repeat(64) },
      receipt => { receipt.inputs.code['engine.mjs'] = '0'.repeat(64) },
      receipt => { delete receipt.inputs.code['engine.mjs'] },
      receipt => { receipt.rows_n = 0 },
    ]) {
      const receipt = JSON.parse(goodReceipt)
      mutate(receipt)
      write(receiptName, JSON.stringify(receipt, null, 2) + '\n')
      assert.throws(() => verifyOfficialArtifacts({directory}), /OFFICIAL_RECEIPT_MISMATCH/)
    }
    write(receiptName, goodReceipt)
    fs.appendFileSync(path.join(directory, 'engine.mjs'), '\n// changed after receipt\n')
    assert.throws(() => verifyOfficialArtifacts({directory}), /OFFICIAL_RECEIPT_MISMATCH/)
  } finally { fs.rmSync(directory, {recursive: true, force: true}) }
})

test('a missing official consumer artifact fails closed', () => {
  const directory = fixture()
  try {
    fs.unlinkSync(path.join(directory, 'results', 'official-report.md'))
    assert.throws(() => verifyOfficialArtifacts({directory}), /ENOENT/)
  } finally { fs.rmSync(directory, {recursive: true, force: true}) }
})

test('importing the checker neither executes a consumer nor writes artifacts', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'official-import-check-'))
  try {
    const moduleUrl = pathToFileURL(path.join(here, 'verify-official-artifacts.mjs')).href
    const output = execFileSync(process.execPath, ['--input-type=module', '-e', `await import(${JSON.stringify(moduleUrl)}); console.log('IMPORTED')`], {cwd: directory, encoding: 'utf8', timeout: 10000})
    assert.equal(output.trim(), 'IMPORTED')
    assert.deepEqual(fs.readdirSync(directory), [])
  } finally { fs.rmSync(directory, {recursive: true, force: true}) }
})
