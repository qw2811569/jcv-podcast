import test from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import { checkRecordingReady } from './recording-ready-check.mjs'
import { inputFromSpec, callResult, nearMissResults, resultsJson, nearMissDigest } from './recording-ready-check.near-miss.mjs'
import { CASES_A } from './recording-ready-check.cases-a.mjs'
import { CASES_B } from './recording-ready-check.cases-b.mjs'
import { CASES_C } from './recording-ready-check.cases-c.mjs'

export const CASES = [...CASES_A, ...CASES_B, ...CASES_C]
const UNICODE_VERSION = "17.0"
const NEAR_MISS_COUNT = 73710
const NEAR_MISS_INPUTS_SHA256 = "3783c897f6c76cadcf416308313cb6963f6974fde1e31e91f9e3751654e6ab3e"
const NEAR_MISS_RESULTS_SHA256 = "a06b8ece3e271bca50edc3122b0b22c50b6cd0c97bd1c75fd4bb888ff8794acb"
const NEAR_MISS_COUNTS = {"ready:BLOCKED1":6491,"ready:READY0":1,"notapplicable:BLOCKED1":17219,"notapplicable:READY0":1,"final:BLOCKED1":6491,"final:READY0":1,"rel:READY0":21871,"lane:BLOCKED1":11380,"lane:READY0":1,"ep59:BLOCKED1":5392,"slot:BLOCKED1":3993,"slot:READY0":1,"shape:READY0":87,"shape:BLOCKED1":220,"shape:TypeError":223,"shape:BLOCKED2":139,"shape:injected":135,"shape:BLOCKED6":2,"shape:BLOCKED3":58,"shape:BLOCKED7":4}

for (const { name, spec, result } of CASES) {
  test(name, () => {
    assert.deepStrictEqual(callResult(checkRecordingReady, inputFromSpec(spec)), result)
  })
}

test('near-miss inputs are pinned', () => {
  assert.equal(process.versions.unicode, UNICODE_VERSION)
  const inputs = nearMissResults()
  assert.equal(inputs.length, NEAR_MISS_COUNT)
  assert.equal(crypto.createHash('sha256').update(resultsJson(inputs)).digest('hex'), NEAR_MISS_INPUTS_SHA256)
})

test('near-miss output matches the original', () => {
  const { sha256, counts } = nearMissDigest(checkRecordingReady, nearMissResults())
  assert.deepStrictEqual(counts, NEAR_MISS_COUNTS)
  assert.equal(sha256, NEAR_MISS_RESULTS_SHA256)
})
