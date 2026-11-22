import test from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import { authoringFilesFor } from './recording-authoring-files.mjs'
import { valueFromSpec, callResult, shapeFacts, nearMissContracts, contractsJson, nearMissDigest } from './recording-authoring-files.near-miss.mjs'

export const CASES = [
  {"name":"fri-episode-49","contractSpec":{"obj":{"episode":{"num":49},"slotType":{"s":"fri"}}},"result":{"value":[0,1,2,3],"array":0}},
  {"name":"fri-episode-50","contractSpec":{"obj":{"episode":{"num":50},"slotType":{"s":"fri"}}},"result":{"value":[0,1,2,3,4,5,6,7,8,9],"array":0}},
  {"name":"fri-episode-51","contractSpec":{"obj":{"episode":{"num":51},"slotType":{"s":"fri"}}},"result":{"value":[0,1,2,3,4,5,6,7,8,9],"array":0}},
  {"name":"fri-episode-62","contractSpec":{"obj":{"episode":{"num":62},"slotType":{"s":"fri"}}},"result":{"value":[0,1,2,3,4,5,6,7,8,9],"array":0}},
  {"name":"fri-episode-0","contractSpec":{"obj":{"episode":{"num":0},"slotType":{"s":"fri"}}},"result":{"value":[0,1,2,3],"array":0}},
  {"name":"fri-episode-neg1","contractSpec":{"obj":{"episode":{"num":-1},"slotType":{"s":"fri"}}},"result":{"value":[0,1,2,3],"array":0}},
  {"name":"fri-episode-49-9","contractSpec":{"obj":{"episode":{"num":49.9},"slotType":{"s":"fri"}}},"result":{"value":[0,1,2,3],"array":0}},
  {"name":"fri-episode-50-0001","contractSpec":{"obj":{"episode":{"num":50.0001},"slotType":{"s":"fri"}}},"result":{"value":[0,1,2,3,4,5,6,7,8,9],"array":0}},
  {"name":"fri-episode-text-50","contractSpec":{"obj":{"episode":{"s":"50"},"slotType":{"s":"fri"}}},"result":{"value":[0,1,2,3,4,5,6,7,8,9],"array":0}},
  {"name":"fri-episode-text-49","contractSpec":{"obj":{"episode":{"s":"49"},"slotType":{"s":"fri"}}},"result":{"value":[0,1,2,3],"array":0}},
  {"name":"fri-episode-text-spaced-50","contractSpec":{"obj":{"episode":{"s":" 50 "},"slotType":{"s":"fri"}}},"result":{"value":[0,1,2,3,4,5,6,7,8,9],"array":0}},
  {"name":"fri-episode-text-5e1","contractSpec":{"obj":{"episode":{"s":"5e1"},"slotType":{"s":"fri"}}},"result":{"value":[0,1,2,3,4,5,6,7,8,9],"array":0}},
  {"name":"fri-episode-text-hex-50","contractSpec":{"obj":{"episode":{"s":"0x32"},"slotType":{"s":"fri"}}},"result":{"value":[0,1,2,3,4,5,6,7,8,9],"array":0}},
  {"name":"fri-episode-text-50abc","contractSpec":{"obj":{"episode":{"s":"50abc"},"slotType":{"s":"fri"}}},"result":{"value":[0,1,2,3],"array":0}},
  {"name":"fri-episode-text-empty","contractSpec":{"obj":{"episode":{"s":""},"slotType":{"s":"fri"}}},"result":{"value":[0,1,2,3],"array":0}},
  {"name":"fri-episode-null","contractSpec":{"obj":{"episode":{"null":1},"slotType":{"s":"fri"}}},"result":{"value":[0,1,2,3],"array":0}},
  {"name":"fri-episode-undefined","contractSpec":{"obj":{"episode":{"undef":1},"slotType":{"s":"fri"}}},"result":{"value":[0,1,2,3],"array":0}},
  {"name":"fri-episode-nan","contractSpec":{"obj":{"episode":{"numText":"NaN"},"slotType":{"s":"fri"}}},"result":{"value":[0,1,2,3],"array":0}},
  {"name":"fri-episode-infinity","contractSpec":{"obj":{"episode":{"numText":"Infinity"},"slotType":{"s":"fri"}}},"result":{"value":[0,1,2,3,4,5,6,7,8,9],"array":0}},
  {"name":"fri-episode-neg-infinity","contractSpec":{"obj":{"episode":{"numText":"-Infinity"},"slotType":{"s":"fri"}}},"result":{"value":[0,1,2,3],"array":0}},
  {"name":"fri-episode-neg-zero","contractSpec":{"obj":{"episode":{"numText":"-0"},"slotType":{"s":"fri"}}},"result":{"value":[0,1,2,3],"array":0}},
  {"name":"fri-episode-true","contractSpec":{"obj":{"episode":{"bool":true},"slotType":{"s":"fri"}}},"result":{"value":[0,1,2,3],"array":0}},
  {"name":"fri-episode-array-50","contractSpec":{"obj":{"episode":{"arr":[{"num":50}]},"slotType":{"s":"fri"}}},"result":{"value":[0,1,2,3,4,5,6,7,8,9],"array":0}},
  {"name":"fri-episode-array-text-50","contractSpec":{"obj":{"episode":{"arr":[{"s":"50"}]},"slotType":{"s":"fri"}}},"result":{"value":[0,1,2,3,4,5,6,7,8,9],"array":0}},
  {"name":"fri-episode-array-49-50","contractSpec":{"obj":{"episode":{"arr":[{"num":49},{"num":50}]},"slotType":{"s":"fri"}}},"result":{"value":[0,1,2,3],"array":0}},
  {"name":"fri-episode-object","contractSpec":{"obj":{"episode":{"obj":{}},"slotType":{"s":"fri"}}},"result":{"value":[0,1,2,3],"array":0}},
  {"name":"fri-episode-number-object-50","contractSpec":{"obj":{"episode":{"numobj":50},"slotType":{"s":"fri"}}},"result":{"value":[0,1,2,3,4,5,6,7,8,9],"array":0}},
  {"name":"fri-episode-string-object-50","contractSpec":{"obj":{"episode":{"strobj":"50"},"slotType":{"s":"fri"}}},"result":{"value":[0,1,2,3,4,5,6,7,8,9],"array":0}},
  {"name":"fri-episode-bigint-50","contractSpec":{"obj":{"episode":{"big":"50"},"slotType":{"s":"fri"}}},"result":{"value":[0,1,2,3,4,5,6,7,8,9],"array":0}},
  {"name":"fri-episode-bigint-49","contractSpec":{"obj":{"episode":{"big":"49"},"slotType":{"s":"fri"}}},"result":{"value":[0,1,2,3],"array":0}},
  {"name":"fri-episode-symbol","contractSpec":{"obj":{"episode":{"sym":1},"slotType":{"s":"fri"}}},"result":{"throws":"TypeError"}},
  {"name":"wed-episode-49","contractSpec":{"obj":{"episode":{"num":49},"slotType":{"s":"wed"}}},"result":{"value":[0,1,2,3],"array":0}},
  {"name":"wed-episode-50","contractSpec":{"obj":{"episode":{"num":50},"slotType":{"s":"wed"}}},"result":{"value":[0,1,2,3,4,5,6,7],"array":0}},
  {"name":"wed-episode-51","contractSpec":{"obj":{"episode":{"num":51},"slotType":{"s":"wed"}}},"result":{"value":[0,1,2,3,4,5,6,7],"array":0}},
  {"name":"wed-episode-62","contractSpec":{"obj":{"episode":{"num":62},"slotType":{"s":"wed"}}},"result":{"value":[0,1,2,3,4,5,6,7],"array":0}},
  {"name":"wed-episode-0","contractSpec":{"obj":{"episode":{"num":0},"slotType":{"s":"wed"}}},"result":{"value":[0,1,2,3],"array":0}},
  {"name":"wed-episode-neg1","contractSpec":{"obj":{"episode":{"num":-1},"slotType":{"s":"wed"}}},"result":{"value":[0,1,2,3],"array":0}},
  {"name":"wed-episode-49-9","contractSpec":{"obj":{"episode":{"num":49.9},"slotType":{"s":"wed"}}},"result":{"value":[0,1,2,3],"array":0}},
  {"name":"wed-episode-50-0001","contractSpec":{"obj":{"episode":{"num":50.0001},"slotType":{"s":"wed"}}},"result":{"value":[0,1,2,3,4,5,6,7],"array":0}},
  {"name":"wed-episode-text-50","contractSpec":{"obj":{"episode":{"s":"50"},"slotType":{"s":"wed"}}},"result":{"value":[0,1,2,3,4,5,6,7],"array":0}},
  {"name":"wed-episode-text-49","contractSpec":{"obj":{"episode":{"s":"49"},"slotType":{"s":"wed"}}},"result":{"value":[0,1,2,3],"array":0}},
  {"name":"wed-episode-text-spaced-50","contractSpec":{"obj":{"episode":{"s":" 50 "},"slotType":{"s":"wed"}}},"result":{"value":[0,1,2,3,4,5,6,7],"array":0}},
  {"name":"wed-episode-text-5e1","contractSpec":{"obj":{"episode":{"s":"5e1"},"slotType":{"s":"wed"}}},"result":{"value":[0,1,2,3,4,5,6,7],"array":0}},
  {"name":"wed-episode-text-hex-50","contractSpec":{"obj":{"episode":{"s":"0x32"},"slotType":{"s":"wed"}}},"result":{"value":[0,1,2,3,4,5,6,7],"array":0}},
  {"name":"wed-episode-text-50abc","contractSpec":{"obj":{"episode":{"s":"50abc"},"slotType":{"s":"wed"}}},"result":{"value":[0,1,2,3],"array":0}},
  {"name":"wed-episode-text-empty","contractSpec":{"obj":{"episode":{"s":""},"slotType":{"s":"wed"}}},"result":{"value":[0,1,2,3],"array":0}},
  {"name":"wed-episode-null","contractSpec":{"obj":{"episode":{"null":1},"slotType":{"s":"wed"}}},"result":{"value":[0,1,2,3],"array":0}},
  {"name":"wed-episode-undefined","contractSpec":{"obj":{"episode":{"undef":1},"slotType":{"s":"wed"}}},"result":{"value":[0,1,2,3],"array":0}},
  {"name":"wed-episode-nan","contractSpec":{"obj":{"episode":{"numText":"NaN"},"slotType":{"s":"wed"}}},"result":{"value":[0,1,2,3],"array":0}},
  {"name":"wed-episode-infinity","contractSpec":{"obj":{"episode":{"numText":"Infinity"},"slotType":{"s":"wed"}}},"result":{"value":[0,1,2,3,4,5,6,7],"array":0}},
  {"name":"wed-episode-neg-infinity","contractSpec":{"obj":{"episode":{"numText":"-Infinity"},"slotType":{"s":"wed"}}},"result":{"value":[0,1,2,3],"array":0}},
  {"name":"wed-episode-neg-zero","contractSpec":{"obj":{"episode":{"numText":"-0"},"slotType":{"s":"wed"}}},"result":{"value":[0,1,2,3],"array":0}},
  {"name":"wed-episode-true","contractSpec":{"obj":{"episode":{"bool":true},"slotType":{"s":"wed"}}},"result":{"value":[0,1,2,3],"array":0}},
  {"name":"wed-episode-array-50","contractSpec":{"obj":{"episode":{"arr":[{"num":50}]},"slotType":{"s":"wed"}}},"result":{"value":[0,1,2,3,4,5,6,7],"array":0}},
  {"name":"wed-episode-array-text-50","contractSpec":{"obj":{"episode":{"arr":[{"s":"50"}]},"slotType":{"s":"wed"}}},"result":{"value":[0,1,2,3,4,5,6,7],"array":0}},
  {"name":"wed-episode-array-49-50","contractSpec":{"obj":{"episode":{"arr":[{"num":49},{"num":50}]},"slotType":{"s":"wed"}}},"result":{"value":[0,1,2,3],"array":0}},
  {"name":"wed-episode-object","contractSpec":{"obj":{"episode":{"obj":{}},"slotType":{"s":"wed"}}},"result":{"value":[0,1,2,3],"array":0}},
  {"name":"wed-episode-number-object-50","contractSpec":{"obj":{"episode":{"numobj":50},"slotType":{"s":"wed"}}},"result":{"value":[0,1,2,3,4,5,6,7],"array":0}},
  {"name":"wed-episode-string-object-50","contractSpec":{"obj":{"episode":{"strobj":"50"},"slotType":{"s":"wed"}}},"result":{"value":[0,1,2,3,4,5,6,7],"array":0}},
  {"name":"wed-episode-bigint-50","contractSpec":{"obj":{"episode":{"big":"50"},"slotType":{"s":"wed"}}},"result":{"value":[0,1,2,3,4,5,6,7],"array":0}},
  {"name":"wed-episode-bigint-49","contractSpec":{"obj":{"episode":{"big":"49"},"slotType":{"s":"wed"}}},"result":{"value":[0,1,2,3],"array":0}},
  {"name":"wed-episode-symbol","contractSpec":{"obj":{"episode":{"sym":1},"slotType":{"s":"wed"}}},"result":{"throws":"TypeError"}},
  {"name":"slot-upper-episode-62","contractSpec":{"obj":{"episode":{"num":62},"slotType":{"s":"FRI"}}},"result":{"value":[0,1,2,3,4,5,6,7],"array":0}},
  {"name":"slot-title-episode-62","contractSpec":{"obj":{"episode":{"num":62},"slotType":{"s":"Fri"}}},"result":{"value":[0,1,2,3,4,5,6,7],"array":0}},
  {"name":"slot-leading-space-episode-62","contractSpec":{"obj":{"episode":{"num":62},"slotType":{"s":" fri"}}},"result":{"value":[0,1,2,3,4,5,6,7],"array":0}},
  {"name":"slot-trailing-space-episode-62","contractSpec":{"obj":{"episode":{"num":62},"slotType":{"s":"fri "}}},"result":{"value":[0,1,2,3,4,5,6,7],"array":0}},
  {"name":"slot-friday-episode-62","contractSpec":{"obj":{"episode":{"num":62},"slotType":{"s":"friday"}}},"result":{"value":[0,1,2,3,4,5,6,7],"array":0}},
  {"name":"slot-empty-episode-62","contractSpec":{"obj":{"episode":{"num":62},"slotType":{"s":""}}},"result":{"value":[0,1,2,3,4,5,6,7],"array":0}},
  {"name":"slot-null-episode-62","contractSpec":{"obj":{"episode":{"num":62},"slotType":{"null":1}}},"result":{"value":[0,1,2,3,4,5,6,7],"array":0}},
  {"name":"slot-undefined-episode-62","contractSpec":{"obj":{"episode":{"num":62},"slotType":{"undef":1}}},"result":{"value":[0,1,2,3,4,5,6,7],"array":0}},
  {"name":"slot-string-object-episode-62","contractSpec":{"obj":{"episode":{"num":62},"slotType":{"strobj":"fri"}}},"result":{"value":[0,1,2,3,4,5,6,7],"array":0}},
  {"name":"slot-array-episode-62","contractSpec":{"obj":{"episode":{"num":62},"slotType":{"arr":[{"s":"fri"}]}}},"result":{"value":[0,1,2,3,4,5,6,7],"array":0}},
  {"name":"slot-symbol-episode-62","contractSpec":{"obj":{"episode":{"num":62},"slotType":{"sym":1}}},"result":{"value":[0,1,2,3,4,5,6,7],"array":0}},
  {"name":"slot-number-episode-62","contractSpec":{"obj":{"episode":{"num":62},"slotType":{"num":5}}},"result":{"value":[0,1,2,3,4,5,6,7],"array":0}},
  {"name":"contract-undefined","contractSpec":{"undef":1},"result":{"throws":"TypeError"}},
  {"name":"contract-null","contractSpec":{"null":1},"result":{"throws":"TypeError"}},
  {"name":"contract-zero","contractSpec":{"num":0},"result":{"value":[0,1,2,3],"array":0}},
  {"name":"contract-empty-string","contractSpec":{"s":""},"result":{"value":[0,1,2,3],"array":0}},
  {"name":"contract-text-fri","contractSpec":{"s":"fri"},"result":{"value":[0,1,2,3],"array":0}},
  {"name":"contract-array","contractSpec":{"arr":[]},"result":{"value":[0,1,2,3],"array":0}},
  {"name":"contract-empty-object","contractSpec":{"obj":{}},"result":{"value":[0,1,2,3],"array":0}},
  {"name":"contract-true","contractSpec":{"bool":true},"result":{"value":[0,1,2,3],"array":0}},
  {"name":"contract-missing-slot-62","contractSpec":{"obj":{"episode":{"num":62}}},"result":{"value":[0,1,2,3,4,5,6,7],"array":0}},
  {"name":"contract-missing-episode-fri","contractSpec":{"obj":{"slotType":{"s":"fri"}}},"result":{"value":[0,1,2,3],"array":0}},
  {"name":"contract-inherited-62-fri","contractSpec":{"inherit":{"episode":{"num":62},"slotType":{"s":"fri"}}},"result":{"value":[0,1,2,3,4,5,6,7,8,9],"array":0}},
  {"name":"contract-extra-fields","contractSpec":{"obj":{"episode":{"num":62},"slotType":{"s":"fri"},"episodeArg":{"s":"ep62"},"type":{"obj":{}}}},"result":{"value":[0,1,2,3,4,5,6,7,8,9],"array":0}}
]
const UNICODE_VERSION = "17.0"
const NEAR_MISS_COUNT = 101031
const NEAR_MISS_CONTRACTS_SHA256 = "17b618dca8cecc5b611ad7d4a8288d3ff93b8c55740242e4a5e4a781d0300e21"
const NEAR_MISS_RESULTS_SHA256 = "ed29997f2c830fc777d5d1eec9980879d6f54481de7420b25ac1b64c626a7d2b"
const NEAR_MISS_COUNTS = {"episode:4":86320,"episode:10":421,"episode:8":860,"episode:6":8,"slot:8":13348,"extra:4":6,"extra:10":6,"extra:8":6,"cross:10":6,"cross:8":36,"cross:4":14}
const SHAPE = {"outerDistinct":true,"sameContractShared":true,"friShared":true,"wedShared":true,"oldShared":true,"wedSharedWithFri":true,"oldSharedWithFri":true,"outerFrozen":false,"elementsFrozen":false}
const DESCRIPTORS = [
  {"isProxy":false,"plainProto":true,"extensible":true,"reads":["audience-brief.json","json","\u0000undefined","\u0000undefined"],"keys":[["rel","audience-brief.json",true,true,true],["kind","json",true,true,true]]},
  {"isProxy":false,"plainProto":true,"extensible":true,"reads":["research.md","text","\u0000undefined","\u0000undefined"],"keys":[["rel","research.md",true,true,true],["kind","text",true,true,true]]},
  {"isProxy":false,"plainProto":true,"extensible":true,"reads":["rundown.md","text","\u0000undefined","\u0000undefined"],"keys":[["rel","rundown.md",true,true,true],["kind","text",true,true,true]]},
  {"isProxy":false,"plainProto":true,"extensible":true,"reads":["draft.md","text","\u0000undefined","\u0000undefined"],"keys":[["rel","draft.md",true,true,true],["kind","text",true,true,true]]},
  {"isProxy":false,"plainProto":true,"extensible":true,"reads":["research-codex.md","text",600,1800],"keys":[["rel","research-codex.md",true,true,true],["kind","text",true,true,true],["minChars",600,true,true,true],["maxChars",1800,true,true,true]]},
  {"isProxy":false,"plainProto":true,"extensible":true,"reads":["research-claude.md","text",600,1800],"keys":[["rel","research-claude.md",true,true,true],["kind","text",true,true,true],["minChars",600,true,true,true],["maxChars",1800,true,true,true]]},
  {"isProxy":false,"plainProto":true,"extensible":true,"reads":["editorial-debate.md","text",200,"\u0000undefined"],"keys":[["rel","editorial-debate.md",true,true,true],["kind","text",true,true,true],["minChars",200,true,true,true]]},
  {"isProxy":false,"plainProto":true,"extensible":true,"reads":["editorial-thesis.md","text",150,"\u0000undefined"],"keys":[["rel","editorial-thesis.md",true,true,true],["kind","text",true,true,true],["minChars",150,true,true,true]]},
  {"isProxy":false,"plainProto":true,"extensible":true,"reads":["event-review-verdicts.json","json","\u0000undefined","\u0000undefined"],"keys":[["rel","event-review-verdicts.json",true,true,true],["kind","json",true,true,true]]},
  {"isProxy":false,"plainProto":true,"extensible":true,"reads":["event-forward-register.json","json","\u0000undefined","\u0000undefined"],"keys":[["rel","event-forward-register.json",true,true,true],["kind","json",true,true,true]]}
]
const ARRAY_FACTS = [{"isArray":true,"isProxy":false,"plainProto":true,"extensible":true,"extraKeys":[],"lengthAttrs":[true,false,false],"iteratesIndices":true}]

// CASES store table numbers for the repeated descriptor and array encodings; expand them back before comparing.
const expand = (result) => ('value' in result ? { value: result.value.map((i) => DESCRIPTORS[i]), array: ARRAY_FACTS[result.array] } : result)

for (const { name, contractSpec, result } of CASES) {
  test(name, () => {
    assert.deepStrictEqual(callResult(authoringFilesFor, valueFromSpec(contractSpec)), expand(result))
  })
}

test('returns a fresh array of shared descriptors', () => {
  assert.deepStrictEqual(shapeFacts(authoringFilesFor), SHAPE)
})

test('near-miss contracts are pinned', () => {
  assert.equal(process.versions.unicode, UNICODE_VERSION)
  const contracts = nearMissContracts()
  assert.equal(contracts.length, NEAR_MISS_COUNT)
  assert.equal(crypto.createHash('sha256').update(contractsJson(contracts)).digest('hex'), NEAR_MISS_CONTRACTS_SHA256)
})

test('near-miss results match the original', () => {
  const { sha256, counts } = nearMissDigest(authoringFilesFor, nearMissContracts())
  assert.deepStrictEqual(counts, NEAR_MISS_COUNTS)
  assert.equal(sha256, NEAR_MISS_RESULTS_SHA256)
})
