import test from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import { parseArgs } from './recording-cli-args.mjs'
import { valueFromSpec, callResult, shapeFacts, nearMissCalls, callsJson, nearMissDigest } from './recording-cli-args.near-miss.mjs'

export const CASES = [
  {"name":"ep-only","argvSpec":{"arr":[{"s":"ep62"}]},"defaultSpec":{"s":"/srv/default"},"result":{"value":{"isProxy":false,"plainProto":true,"extensible":true,"reads":["ep62","/srv/default"],"keys":[["episodeArg","ep62",true,true,true],["podcastDir","/srv/default",true,true,true]]},"argvUntouched":true}},
  {"name":"upper-ep","argvSpec":{"arr":[{"s":"EP62"}]},"defaultSpec":{"s":"/srv/default"},"result":{"value":{"isProxy":false,"plainProto":true,"extensible":true,"reads":["ep62","/srv/default"],"keys":[["episodeArg","ep62",true,true,true],["podcastDir","/srv/default",true,true,true]]},"argvUntouched":true}},
  {"name":"mixed-case","argvSpec":{"arr":[{"s":"Ep62"}]},"defaultSpec":{"s":"/srv/default"},"result":{"value":{"isProxy":false,"plainProto":true,"extensible":true,"reads":["ep62","/srv/default"],"keys":[["episodeArg","ep62",true,true,true],["podcastDir","/srv/default",true,true,true]]},"argvUntouched":true}},
  {"name":"leading-zero","argvSpec":{"arr":[{"s":"ep062"}]},"defaultSpec":{"s":"/srv/default"},"result":{"value":{"isProxy":false,"plainProto":true,"extensible":true,"reads":["ep062","/srv/default"],"keys":[["episodeArg","ep062",true,true,true],["podcastDir","/srv/default",true,true,true]]},"argvUntouched":true}},
  {"name":"ep0","argvSpec":{"arr":[{"s":"ep0"}]},"defaultSpec":{"s":"/srv/default"},"result":{"value":{"isProxy":false,"plainProto":true,"extensible":true,"reads":["ep0","/srv/default"],"keys":[["episodeArg","ep0",true,true,true],["podcastDir","/srv/default",true,true,true]]},"argvUntouched":true}},
  {"name":"four-digits","argvSpec":{"arr":[{"s":"ep1234"}]},"defaultSpec":{"s":"/srv/default"},"result":{"value":{"isProxy":false,"plainProto":true,"extensible":true,"reads":["ep1234","/srv/default"],"keys":[["episodeArg","ep1234",true,true,true],["podcastDir","/srv/default",true,true,true]]},"argvUntouched":true}},
  {"name":"many-leading-zeros","argvSpec":{"arr":[{"s":"ep00000062"}]},"defaultSpec":{"s":"/srv/default"},"result":{"value":{"isProxy":false,"plainProto":true,"extensible":true,"reads":["ep00000062","/srv/default"],"keys":[["episodeArg","ep00000062",true,true,true],["podcastDir","/srv/default",true,true,true]]},"argvUntouched":true}},
  {"name":"no-number","argvSpec":{"arr":[{"s":"ep"}]},"defaultSpec":{"s":"/srv/default"},"result":{"throws":"Error","message":"\u7528\u6cd5\uff1anode tools/check-recording-ready.mjs ep<N> [--podcast-dir path]","argvUntouched":true}},
  {"name":"trailing-letter","argvSpec":{"arr":[{"s":"ep6x"}]},"defaultSpec":{"s":"/srv/default"},"result":{"throws":"Error","message":"\u7528\u6cd5\uff1anode tools/check-recording-ready.mjs ep<N> [--podcast-dir path]","argvUntouched":true}},
  {"name":"letters-only","argvSpec":{"arr":[{"s":"epx"}]},"defaultSpec":{"s":"/srv/default"},"result":{"throws":"Error","message":"\u7528\u6cd5\uff1anode tools/check-recording-ready.mjs ep<N> [--podcast-dir path]","argvUntouched":true}},
  {"name":"missing-p","argvSpec":{"arr":[{"s":"e62"}]},"defaultSpec":{"s":"/srv/default"},"result":{"throws":"Error","message":"\u7528\u6cd5\uff1anode tools/check-recording-ready.mjs ep<N> [--podcast-dir path]","argvUntouched":true}},
  {"name":"empty-argv","argvSpec":{"arr":[]},"defaultSpec":{"s":"/srv/default"},"result":{"throws":"Error","message":"\u7528\u6cd5\uff1anode tools/check-recording-ready.mjs ep<N> [--podcast-dir path]","argvUntouched":true}},
  {"name":"two-episodes","argvSpec":{"arr":[{"s":"ep62"},{"s":"ep63"}]},"defaultSpec":{"s":"/srv/default"},"result":{"throws":"Error","message":"\u7528\u6cd5\uff1anode tools/check-recording-ready.mjs ep<N> [--podcast-dir path]","argvUntouched":true}},
  {"name":"same-episode-twice","argvSpec":{"arr":[{"s":"ep62"},{"s":"ep62"}]},"defaultSpec":{"s":"/srv/default"},"result":{"throws":"Error","message":"\u7528\u6cd5\uff1anode tools/check-recording-ready.mjs ep<N> [--podcast-dir path]","argvUntouched":true}},
  {"name":"flag-after","argvSpec":{"arr":[{"s":"ep62"},{"s":"--podcast-dir"},{"s":"/srv/p"}]},"defaultSpec":{"s":"/srv/default"},"result":{"value":{"isProxy":false,"plainProto":true,"extensible":true,"reads":["ep62","/srv/p"],"keys":[["episodeArg","ep62",true,true,true],["podcastDir","/srv/p",true,true,true]]},"argvUntouched":true}},
  {"name":"flag-before","argvSpec":{"arr":[{"s":"--podcast-dir"},{"s":"/srv/p"},{"s":"ep62"}]},"defaultSpec":{"s":"/srv/default"},"result":{"value":{"isProxy":false,"plainProto":true,"extensible":true,"reads":["ep62","/srv/p"],"keys":[["episodeArg","ep62",true,true,true],["podcastDir","/srv/p",true,true,true]]},"argvUntouched":true}},
  {"name":"flag-without-value","argvSpec":{"arr":[{"s":"ep62"},{"s":"--podcast-dir"}]},"defaultSpec":{"s":"/srv/default"},"result":{"throws":"Error","message":"\u7528\u6cd5\uff1anode tools/check-recording-ready.mjs ep<N> [--podcast-dir path]","argvUntouched":true}},
  {"name":"flag-empty-value","argvSpec":{"arr":[{"s":"ep62"},{"s":"--podcast-dir"},{"s":""}]},"defaultSpec":{"s":"/srv/default"},"result":{"throws":"Error","message":"\u7528\u6cd5\uff1anode tools/check-recording-ready.mjs ep<N> [--podcast-dir path]","argvUntouched":true}},
  {"name":"flag-relative-value","argvSpec":{"arr":[{"s":"ep62"},{"s":"--podcast-dir"},{"s":"rel/p"}]},"defaultSpec":{"s":"/srv/default"},"result":{"value":{"isProxy":false,"plainProto":true,"extensible":true,"reads":["ep62","/rel/p"],"keys":[["episodeArg","ep62",true,true,true],["podcastDir","/rel/p",true,true,true]]},"argvUntouched":true}},
  {"name":"flag-dotdot-value","argvSpec":{"arr":[{"s":"ep62"},{"s":"--podcast-dir"},{"s":".."}]},"defaultSpec":{"s":"/srv/default"},"result":{"value":{"isProxy":false,"plainProto":true,"extensible":true,"reads":["ep62","/"],"keys":[["episodeArg","ep62",true,true,true],["podcastDir","/",true,true,true]]},"argvUntouched":true}},
  {"name":"flag-value-is-episode","argvSpec":{"arr":[{"s":"ep62"},{"s":"--podcast-dir"},{"s":"ep63"}]},"defaultSpec":{"s":"/srv/default"},"result":{"throws":"Error","message":"\u7528\u6cd5\uff1anode tools/check-recording-ready.mjs ep<N> [--podcast-dir path]","argvUntouched":true}},
  {"name":"flag-value-only-episode","argvSpec":{"arr":[{"s":"--podcast-dir"},{"s":"ep62"}]},"defaultSpec":{"s":"/srv/default"},"result":{"value":{"isProxy":false,"plainProto":true,"extensible":true,"reads":["ep62","/ep62"],"keys":[["episodeArg","ep62",true,true,true],["podcastDir","/ep62",true,true,true]]},"argvUntouched":true}},
  {"name":"flag-twice","argvSpec":{"arr":[{"s":"ep62"},{"s":"--podcast-dir"},{"s":"/a"},{"s":"--podcast-dir"},{"s":"/b"}]},"defaultSpec":{"s":"/srv/default"},"result":{"throws":"Error","message":"\u7528\u6cd5\uff1anode tools/check-recording-ready.mjs ep<N> [--podcast-dir path]","argvUntouched":true}},
  {"name":"flag-uppercase","argvSpec":{"arr":[{"s":"ep62"},{"s":"--PODCAST-DIR"},{"s":"/a"}]},"defaultSpec":{"s":"/srv/default"},"result":{"throws":"Error","message":"\u7528\u6cd5\uff1anode tools/check-recording-ready.mjs ep<N> [--podcast-dir path]","argvUntouched":true}},
  {"name":"flag-equals","argvSpec":{"arr":[{"s":"ep62"},{"s":"--podcast-dir=/a"}]},"defaultSpec":{"s":"/srv/default"},"result":{"throws":"Error","message":"\u7528\u6cd5\uff1anode tools/check-recording-ready.mjs ep<N> [--podcast-dir path]","argvUntouched":true}},
  {"name":"unknown-short-flag","argvSpec":{"arr":[{"s":"ep62"},{"s":"-x"}]},"defaultSpec":{"s":"/srv/default"},"result":{"throws":"Error","message":"\u7528\u6cd5\uff1anode tools/check-recording-ready.mjs ep<N> [--podcast-dir path]","argvUntouched":true}},
  {"name":"empty-token","argvSpec":{"arr":[{"s":"ep62"},{"s":""}]},"defaultSpec":{"s":"/srv/default"},"result":{"throws":"Error","message":"\u7528\u6cd5\uff1anode tools/check-recording-ready.mjs ep<N> [--podcast-dir path]","argvUntouched":true}},
  {"name":"leading-space","argvSpec":{"arr":[{"s":" ep62"}]},"defaultSpec":{"s":"/srv/default"},"result":{"throws":"Error","message":"\u7528\u6cd5\uff1anode tools/check-recording-ready.mjs ep<N> [--podcast-dir path]","argvUntouched":true}},
  {"name":"trailing-space","argvSpec":{"arr":[{"s":"ep62 "}]},"defaultSpec":{"s":"/srv/default"},"result":{"throws":"Error","message":"\u7528\u6cd5\uff1anode tools/check-recording-ready.mjs ep<N> [--podcast-dir path]","argvUntouched":true}},
  {"name":"trailing-newline","argvSpec":{"arr":[{"s":"ep62\n"}]},"defaultSpec":{"s":"/srv/default"},"result":{"throws":"Error","message":"\u7528\u6cd5\uff1anode tools/check-recording-ready.mjs ep<N> [--podcast-dir path]","argvUntouched":true}},
  {"name":"fullwidth-digits","argvSpec":{"arr":[{"s":"ep\uff16\uff12"}]},"defaultSpec":{"s":"/srv/default"},"result":{"throws":"Error","message":"\u7528\u6cd5\uff1anode tools/check-recording-ready.mjs ep<N> [--podcast-dir path]","argvUntouched":true}},
  {"name":"arabic-digits","argvSpec":{"arr":[{"s":"ep\u0666\u0662"}]},"defaultSpec":{"s":"/srv/default"},"result":{"throws":"Error","message":"\u7528\u6cd5\uff1anode tools/check-recording-ready.mjs ep<N> [--podcast-dir path]","argvUntouched":true}},
  {"name":"fullwidth-letters","argvSpec":{"arr":[{"s":"\uff45\uff5062"}]},"defaultSpec":{"s":"/srv/default"},"result":{"throws":"Error","message":"\u7528\u6cd5\uff1anode tools/check-recording-ready.mjs ep<N> [--podcast-dir path]","argvUntouched":true}},
  {"name":"upper-with-flag","argvSpec":{"arr":[{"s":"EP62"},{"s":"--podcast-dir"},{"s":"/srv/p"}]},"defaultSpec":{"s":"/srv/default"},"result":{"value":{"isProxy":false,"plainProto":true,"extensible":true,"reads":["ep62","/srv/p"],"keys":[["episodeArg","ep62",true,true,true],["podcastDir","/srv/p",true,true,true]]},"argvUntouched":true}},
  {"name":"flag-value-trailing-slash","argvSpec":{"arr":[{"s":"ep62"},{"s":"--podcast-dir"},{"s":"/srv/p/"}]},"defaultSpec":{"s":"/srv/default"},"result":{"value":{"isProxy":false,"plainProto":true,"extensible":true,"reads":["ep62","/srv/p"],"keys":[["episodeArg","ep62",true,true,true],["podcastDir","/srv/p",true,true,true]]},"argvUntouched":true}},
  {"name":"number-token","argvSpec":{"arr":[{"num":62}]},"defaultSpec":{"s":"/srv/default"},"result":{"throws":"Error","message":"\u7528\u6cd5\uff1anode tools/check-recording-ready.mjs ep<N> [--podcast-dir path]","argvUntouched":true}},
  {"name":"array-token","argvSpec":{"arr":[{"arr":[{"s":"ep62"}]}]},"defaultSpec":{"s":"/srv/default"},"result":{"throws":"TypeError","argvUntouched":true}},
  {"name":"tostring-token","argvSpec":{"arr":[{"tostr":"ep62"}]},"defaultSpec":{"s":"/srv/default"},"result":{"throws":"TypeError","argvUntouched":true}},
  {"name":"null-token","argvSpec":{"arr":[{"null":1}]},"defaultSpec":{"s":"/srv/default"},"result":{"throws":"Error","message":"\u7528\u6cd5\uff1anode tools/check-recording-ready.mjs ep<N> [--podcast-dir path]","argvUntouched":true}},
  {"name":"undefined-token","argvSpec":{"arr":[{"undef":1}]},"defaultSpec":{"s":"/srv/default"},"result":{"throws":"Error","message":"\u7528\u6cd5\uff1anode tools/check-recording-ready.mjs ep<N> [--podcast-dir path]","argvUntouched":true}},
  {"name":"null-after-episode","argvSpec":{"arr":[{"s":"ep62"},{"null":1}]},"defaultSpec":{"s":"/srv/default"},"result":{"throws":"Error","message":"\u7528\u6cd5\uff1anode tools/check-recording-ready.mjs ep<N> [--podcast-dir path]","argvUntouched":true}},
  {"name":"string-object-token","argvSpec":{"arr":[{"strobj":"ep62"}]},"defaultSpec":{"s":"/srv/default"},"result":{"value":{"isProxy":false,"plainProto":true,"extensible":true,"reads":["ep62","/srv/default"],"keys":[["episodeArg","ep62",true,true,true],["podcastDir","/srv/default",true,true,true]]},"argvUntouched":true}},
  {"name":"number-dir","argvSpec":{"arr":[{"s":"ep62"},{"s":"--podcast-dir"},{"num":5}]},"defaultSpec":{"s":"/srv/default"},"result":{"throws":"TypeError","argvUntouched":true}},
  {"name":"symbol-token","argvSpec":{"arr":[{"sym":1}]},"defaultSpec":{"s":"/srv/default"},"result":{"throws":"TypeError","argvUntouched":true}},
  {"name":"argv-string","argvSpec":{"s":"ep62"},"defaultSpec":{"s":"/srv/default"},"result":{"throws":"Error","message":"\u7528\u6cd5\uff1anode tools/check-recording-ready.mjs ep<N> [--podcast-dir path]","argvUntouched":true}},
  {"name":"argv-undefined","argvSpec":{"undef":1},"defaultSpec":{"s":"/srv/default"},"result":{"throws":"TypeError","argvUntouched":true}},
  {"name":"argv-null","argvSpec":{"null":1},"defaultSpec":{"s":"/srv/default"},"result":{"throws":"TypeError","argvUntouched":true}},
  {"name":"argv-set","argvSpec":{"set":[{"s":"ep62"}]},"defaultSpec":{"s":"/srv/default"},"result":{"value":{"isProxy":false,"plainProto":true,"extensible":true,"reads":["ep62","/srv/default"],"keys":[["episodeArg","ep62",true,true,true],["podcastDir","/srv/default",true,true,true]]},"argvUntouched":true}},
  {"name":"argv-arraylike","argvSpec":{"arraylike":[{"s":"ep62"}]},"defaultSpec":{"s":"/srv/default"},"result":{"throws":"TypeError","argvUntouched":true}},
  {"name":"argv-number","argvSpec":{"num":5},"defaultSpec":{"s":"/srv/default"},"result":{"throws":"TypeError","argvUntouched":true}},
  {"name":"default-undefined-ep-only","argvSpec":{"arr":[{"s":"ep62"}]},"defaultSpec":{"undef":1},"result":{"throws":"Error","message":"\u7528\u6cd5\uff1anode tools/check-recording-ready.mjs ep<N> [--podcast-dir path]","argvUntouched":true}},
  {"name":"default-undefined-with-flag","argvSpec":{"arr":[{"s":"ep62"},{"s":"--podcast-dir"},{"s":"/srv/p"}]},"defaultSpec":{"undef":1},"result":{"value":{"isProxy":false,"plainProto":true,"extensible":true,"reads":["ep62","/srv/p"],"keys":[["episodeArg","ep62",true,true,true],["podcastDir","/srv/p",true,true,true]]},"argvUntouched":true}},
  {"name":"default-empty-ep-only","argvSpec":{"arr":[{"s":"ep62"}]},"defaultSpec":{"s":""},"result":{"throws":"Error","message":"\u7528\u6cd5\uff1anode tools/check-recording-ready.mjs ep<N> [--podcast-dir path]","argvUntouched":true}},
  {"name":"default-empty-with-flag","argvSpec":{"arr":[{"s":"ep62"},{"s":"--podcast-dir"},{"s":"/srv/p"}]},"defaultSpec":{"s":""},"result":{"value":{"isProxy":false,"plainProto":true,"extensible":true,"reads":["ep62","/srv/p"],"keys":[["episodeArg","ep62",true,true,true],["podcastDir","/srv/p",true,true,true]]},"argvUntouched":true}},
  {"name":"default-relative-ep-only","argvSpec":{"arr":[{"s":"ep62"}]},"defaultSpec":{"s":"rel"},"result":{"value":{"isProxy":false,"plainProto":true,"extensible":true,"reads":["ep62","/rel"],"keys":[["episodeArg","ep62",true,true,true],["podcastDir","/rel",true,true,true]]},"argvUntouched":true}},
  {"name":"default-relative-with-flag","argvSpec":{"arr":[{"s":"ep62"},{"s":"--podcast-dir"},{"s":"/srv/p"}]},"defaultSpec":{"s":"rel"},"result":{"value":{"isProxy":false,"plainProto":true,"extensible":true,"reads":["ep62","/srv/p"],"keys":[["episodeArg","ep62",true,true,true],["podcastDir","/srv/p",true,true,true]]},"argvUntouched":true}},
  {"name":"default-zero-ep-only","argvSpec":{"arr":[{"s":"ep62"}]},"defaultSpec":{"num":0},"result":{"throws":"Error","message":"\u7528\u6cd5\uff1anode tools/check-recording-ready.mjs ep<N> [--podcast-dir path]","argvUntouched":true}},
  {"name":"default-zero-with-flag","argvSpec":{"arr":[{"s":"ep62"},{"s":"--podcast-dir"},{"s":"/srv/p"}]},"defaultSpec":{"num":0},"result":{"value":{"isProxy":false,"plainProto":true,"extensible":true,"reads":["ep62","/srv/p"],"keys":[["episodeArg","ep62",true,true,true],["podcastDir","/srv/p",true,true,true]]},"argvUntouched":true}},
  {"name":"default-number-ep-only","argvSpec":{"arr":[{"s":"ep62"}]},"defaultSpec":{"num":5},"result":{"throws":"TypeError","argvUntouched":true}},
  {"name":"default-number-with-flag","argvSpec":{"arr":[{"s":"ep62"},{"s":"--podcast-dir"},{"s":"/srv/p"}]},"defaultSpec":{"num":5},"result":{"value":{"isProxy":false,"plainProto":true,"extensible":true,"reads":["ep62","/srv/p"],"keys":[["episodeArg","ep62",true,true,true],["podcastDir","/srv/p",true,true,true]]},"argvUntouched":true}},
  {"name":"default-dotdot-ep-only","argvSpec":{"arr":[{"s":"ep62"}]},"defaultSpec":{"s":".."},"result":{"value":{"isProxy":false,"plainProto":true,"extensible":true,"reads":["ep62","/"],"keys":[["episodeArg","ep62",true,true,true],["podcastDir","/",true,true,true]]},"argvUntouched":true}},
  {"name":"default-dotdot-with-flag","argvSpec":{"arr":[{"s":"ep62"},{"s":"--podcast-dir"},{"s":"/srv/p"}]},"defaultSpec":{"s":".."},"result":{"value":{"isProxy":false,"plainProto":true,"extensible":true,"reads":["ep62","/srv/p"],"keys":[["episodeArg","ep62",true,true,true],["podcastDir","/srv/p",true,true,true]]},"argvUntouched":true}},
  {"name":"default-tostring-ep-only","argvSpec":{"arr":[{"s":"ep62"}]},"defaultSpec":{"tostr":"/srv/t"},"result":{"throws":"TypeError","argvUntouched":true}},
  {"name":"default-tostring-with-flag","argvSpec":{"arr":[{"s":"ep62"},{"s":"--podcast-dir"},{"s":"/srv/p"}]},"defaultSpec":{"tostr":"/srv/t"},"result":{"value":{"isProxy":false,"plainProto":true,"extensible":true,"reads":["ep62","/srv/p"],"keys":[["episodeArg","ep62",true,true,true],["podcastDir","/srv/p",true,true,true]]},"argvUntouched":true}}
]
const UNICODE_VERSION = "17.0"
const NEAR_MISS_COUNT = 208959
const NEAR_MISS_CALLS_SHA256 = "0a70c56b399ef397393cae9afa520bfa9447c365028c3546e9c22bde83452c1d"
const NEAR_MISS_RESULTS_SHA256 = "adff4867c40bb9e16d234194b441e0bd99eb13183b158bb2c1af3d01abe2f286"
const NEAR_MISS_COUNTS = {"episode:Error":144312,"episode:value":444,"flag:Error":51374,"dir:value":5050,"dir:Error":4,"arrangement:Error":7701,"arrangement:value":74}
const SHAPE = {"fresh":true,"argvUnchanged":true,"argvExtensible":true,"resultFrozen":false}

// Relative podcast dirs resolve against the working directory; pin it so results do not depend on where the test runs.
process.chdir('/')

for (const { name, argvSpec, defaultSpec, result } of CASES) {
  test(name, () => {
    assert.deepStrictEqual(callResult(parseArgs, valueFromSpec(argvSpec), valueFromSpec(defaultSpec)), result)
  })
}

test('returns a fresh result and leaves argv untouched', () => {
  assert.deepStrictEqual(shapeFacts(parseArgs), SHAPE)
})

test('near-miss calls are pinned', () => {
  assert.equal(process.versions.unicode, UNICODE_VERSION)
  const calls = nearMissCalls()
  assert.equal(calls.length, NEAR_MISS_COUNT)
  assert.equal(crypto.createHash('sha256').update(callsJson(calls)).digest('hex'), NEAR_MISS_CALLS_SHA256)
})

test('near-miss results match the original', () => {
  const { sha256, counts } = nearMissDigest(parseArgs, nearMissCalls())
  assert.deepStrictEqual(counts, NEAR_MISS_COUNTS)
  assert.equal(sha256, NEAR_MISS_RESULTS_SHA256)
})
