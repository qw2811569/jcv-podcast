#!/usr/bin/env node
// Bridge the independent raw-math audit to the actual stored official consumers.
// Reuses the production renderer intentionally: independent-check.mjs owns math independence.
// Importing this module performs no reads, writes, network calls or evaluation.
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import assert from 'node:assert/strict'
import {fileURLToPath} from 'node:url'
import {loadInput} from './input.mjs'
import {evaluate} from './engine.mjs'
import {buildResult, buildReceipt, renderReport, sha} from './run.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
// An exact list, not receipt-controlled: deleting a receipt entry must never bypass verification.
const CODE_FILES = ['spec.json', 'contract.mjs', 'contract.test.mjs', 'collect.mjs', 'collect.test.mjs', 'input.mjs', 'input.test.mjs', 'engine.mjs', 'engine.test.mjs', 'run.mjs', 'run.test.mjs', 'execution-notes.md']
const OUTPUTS = ['official-summary.json', 'official-rows.jsonl.gz', 'official-report.md', 'official-receipt.json']

export function verifyOfficialArtifacts({directory = here} = {}) {
  const read = file => fs.readFileSync(path.join(directory, file))
  const sourceFiles = [...CODE_FILES, 'data/manifest.json']
  const before = Object.fromEntries(sourceFiles.map(file => [file, sha(read(file))]))
  const spec = JSON.parse(read('spec.json'))
  const input = loadInput(path.join(directory, 'data'))
  const evaluation = evaluate({...input, evaluationStart: spec.evaluation_start})
  const result = buildResult({input, evaluation, spec})
  const {rows, ...summary} = result
  const actual = Object.fromEntries(OUTPUTS.map(file => [file, read(`results/${file}`)]))

  const expectBytes = (name, bytes, expected) => {
    assert.equal(sha(bytes), sha(expected), `OFFICIAL_ARTIFACT_MISMATCH ${name}`)
  }
  // Includes metadata, horizons, dates, paired denominators, status counts and all summary cells.
  expectBytes('official-summary.json', actual['official-summary.json'], Buffer.from(`${JSON.stringify(summary, null, 2)}\n`))
  const expectedRows = Buffer.from(`${rows.map(row => JSON.stringify(row)).join('\n')}\n`)
  expectBytes('official-rows.jsonl.gz payload', zlib.gunzipSync(actual['official-rows.jsonl.gz']), expectedRows)
  expectBytes('official-report.md', actual['official-report.md'], Buffer.from(renderReport(result)))

  const receipt = JSON.parse(actual['official-receipt.json'])
  assert.deepEqual(Object.keys(receipt.environment ?? {}).sort(), ['arch', 'node', 'platform'], 'OFFICIAL_RECEIPT_ENVIRONMENT')
  for (const value of Object.values(receipt.environment)) assert(typeof value === 'string' && value.length > 0, 'OFFICIAL_RECEIPT_ENVIRONMENT')
  const artifactHashes = Object.fromEntries(OUTPUTS.filter(file => file !== 'official-receipt.json').map(file => [file, sha(actual[file])]))
  const codeHashes = Object.fromEntries(CODE_FILES.map(file => [file, before[file]]))
  const expectedReceipt = buildReceipt({result, input, codeHashes, artifactHashes, environment: receipt.environment})
  // Environment describes the original writer; it is not an independently certified machine.
  assert.deepEqual(receipt, expectedReceipt, 'OFFICIAL_RECEIPT_MISMATCH')
  for (const [file, expected] of Object.entries(before)) {
    assert.equal(sha(read(file)), expected, `OFFICIAL_SOURCE_CHANGED_DURING_CHECK ${file}`)
  }
  for (const file of OUTPUTS) {
    assert.equal(sha(read(`results/${file}`)), sha(actual[file]), `OFFICIAL_OUTPUT_CHANGED_DURING_CHECK ${file}`)
  }

  return {
    status: 'PASS', checker: 'stored-official-consumers-v1', independent_math: false,
    scope: result.published_scopes.length === 1 ? result.published_scopes[0] : result.published_scopes,
    artifacts_verified: OUTPUTS.length, rows_verified: rows.length,
    primary_rows_verified: rows.filter(row => row.horizon === spec.primary_horizon_sessions).length,
    summary_groups_verified: summary.groups.length, checkpoints_verified: result.checkpoints.n,
    manifest_sha256: input.manifest_sha256,
    source_code_files_verified: CODE_FILES.length,
    artifact_hashes: Object.fromEntries(OUTPUTS.map(file => [file, sha(actual[file])])),
    limitation: 'Stored-consumer equivalence only; independent-check.mjs separately verifies raw mathematics. No full-market, six-chain or semantic validation claim.',
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  console.log(JSON.stringify(verifyOfficialArtifacts(), null, 2))
}
