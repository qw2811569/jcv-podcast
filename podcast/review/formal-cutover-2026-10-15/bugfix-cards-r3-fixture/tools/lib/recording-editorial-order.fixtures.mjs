import test from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import { inspectEditorialOrder } from './recording-editorial-order.mjs'
import { inputFromSpec, callResult, nearMissResults, resultsJson, nearMissDigest } from './recording-editorial-order.near-miss.mjs'
import { CASES_A } from './recording-editorial-order.cases-a.mjs'
import { CASES_B } from './recording-editorial-order.cases-b.mjs'

export const CASES = [...CASES_A, ...CASES_B]
const UNICODE_VERSION = "17.0"
const NEAR_MISS_COUNT = 15775
const NEAR_MISS_INPUTS_SHA256 = "176e6eb7ae5ae9190862ce75b08da79e6cbb0a67d6faf8dd73c05540b6009a2a"
const NEAR_MISS_RESULTS_SHA256 = "52ef464d971cd7b0ddc017831e18de500f93de3a1c3e3e999fd75638ac4a7caa"
const NEAR_MISS_COUNTS = {"slot:issues8":13327,"slot:issues9":1,"grid:issues0":1360,"grid:issues1":688,"shape:issues0":17,"shape:issues9":109,"shape:TypeError":7,"shape:injected":16,"shape:issues7":50,"shape:issues5":7,"shape:issues8":190,"shape:issues4":3}

for (const { name, spec, result } of CASES) {
  test(name, () => {
    assert.deepStrictEqual(callResult(inspectEditorialOrder, inputFromSpec(spec)), result)
  })
}

test('near-miss inputs are pinned', () => {
  assert.equal(process.versions.unicode, UNICODE_VERSION)
  const inputs = nearMissResults()
  assert.equal(inputs.length, NEAR_MISS_COUNT)
  assert.equal(crypto.createHash('sha256').update(resultsJson(inputs)).digest('hex'), NEAR_MISS_INPUTS_SHA256)
})

test('near-miss output matches the original', () => {
  const { sha256, counts } = nearMissDigest(inspectEditorialOrder, nearMissResults())
  assert.deepStrictEqual(counts, NEAR_MISS_COUNTS)
  assert.equal(sha256, NEAR_MISS_RESULTS_SHA256)
})
