import test from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import { inspectLateStartVisibleAsOf } from './recording-late-start-asof.mjs'
import { inputFromSpec, callResult, nearMissResults, resultsJson, nearMissDigest } from './recording-late-start-asof.near-miss.mjs'
import { CASES_A } from './recording-late-start-asof.cases-a.mjs'
import { CASES_B } from './recording-late-start-asof.cases-b.mjs'

export const CASES = [...CASES_A, ...CASES_B]
const UNICODE_VERSION = "17.0"
const NEAR_MISS_COUNT = 179865
const NEAR_MISS_INPUTS_SHA256 = "37967f700746d9aabb68e1e93bc9753763a69d63b535107ef18b9ed917538939"
const NEAR_MISS_RESULTS_SHA256 = "13e4d45468e73fc551187358fa51ce638f6986f0c7b09614b59cf24a4dbf783b"
const NEAR_MISS_COUNTS = {"asof:issues0":38833,"asof:issues2":1769,"air:issues2":40601,"form:issues2":17182,"asofbreadth:issues0":38833,"asofbreadth:issues5":1769,"airbreadth:issues5":40601,"shape:issues0":43,"shape:issues2":76,"shape:TypeError":20,"shape:issues1":48,"shape:injected":62,"shape:other":4,"shape:issues3":13,"shape:issues4":9,"shape:issues5":2}

for (const { name, spec, result } of CASES) {
  test(name, () => {
    assert.deepStrictEqual(callResult(inspectLateStartVisibleAsOf, inputFromSpec(spec)), result)
  })
}

test('near-miss inputs are pinned', () => {
  assert.equal(process.versions.unicode, UNICODE_VERSION)
  const inputs = nearMissResults()
  assert.equal(inputs.length, NEAR_MISS_COUNT)
  assert.equal(crypto.createHash('sha256').update(resultsJson(inputs)).digest('hex'), NEAR_MISS_INPUTS_SHA256)
})

test('near-miss output matches the original', () => {
  const { sha256, counts } = nearMissDigest(inspectLateStartVisibleAsOf, nearMissResults())
  assert.deepStrictEqual(counts, NEAR_MISS_COUNTS)
  assert.equal(sha256, NEAR_MISS_RESULTS_SHA256)
})
