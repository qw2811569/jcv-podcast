// Case decoding, call recording, near-miss inputs and digest for the recording checker's inspectProducerJson, built from the
// artifact-path character families (Unicode properties over the BMP, Node 24.13.1, Unicode 17.0). Copied verbatim into lib.
import crypto from 'node:crypto'
import { types } from 'node:util'
import { NEAR_MISS_FAMILY_CHARS as F } from './recording-artifact-path.near-miss.mjs'

export const SYMBOL_VALUE = Symbol.for('recording-producer-json-value')
export const INJECTED_MESSAGE = 'recording-producer-json injected failure'
const isObject = (v) => v !== null && (typeof v === 'object' || typeof v === 'function')
const deepFreeze = (v) => { if (isObject(v) && !Object.isFrozen(v)) { Object.freeze(v); for (const k of Reflect.ownKeys(v)) deepFreeze(v[k]) } return v }
export const valueFromSpec = (spec) => 's' in spec ? spec.s : 'num' in spec ? spec.num : 'numstr' in spec ? Number(spec.numstr) : 'big' in spec ? BigInt(spec.big)
  : 'null' in spec ? null : 'undef' in spec ? undefined : 'bool' in spec ? spec.bool : 'sym' in spec ? SYMBOL_VALUE
  : 'strobj' in spec ? new String(spec.strobj) : 'valueof' in spec ? { valueOf: () => spec.valueof, ...('tostr' in spec ? { toString: () => spec.tostr } : {}) } : 'tostr' in spec ? { toString: () => spec.tostr }
  : 'arr' in spec ? spec.arr.map(valueFromSpec) : 'set' in spec ? new Set(spec.set.map(valueFromSpec)) : 'frozen' in spec ? deepFreeze(valueFromSpec(spec.frozen))
  : 'obj' in spec ? Object.fromEntries(Object.entries(spec.obj).map(([k, v]) => [k, valueFromSpec(v)])) : (() => { throw Error('bad spec') })()
// A case is { file, id, episodeArg, episodeNumber } value specs plus what the two dependencies do: `required` (the
// required-file check) and `read` (reading the file) are each { value: spec } (returned) or { error: 'plain' | 'value' }.
const answerFromSpec = (a) => 'value' in a ? { value: valueFromSpec(a.value) } : { error: a.error }
export const inputFromSpec = (spec) => ({ file: valueFromSpec(spec.file), id: valueFromSpec(spec.id), episodeArg: valueFromSpec(spec.episodeArg), episodeNumber: valueFromSpec(spec.episodeNumber),
  required: answerFromSpec(spec.required), read: answerFromSpec(spec.read) })
const tagValue = (v) => v === undefined ? '\u0000undefined' : typeof v === 'symbol' ? '\u0000symbol' : typeof v === 'bigint' ? `\u0000bigint:${v}`
  : typeof v === 'number' && (!Number.isFinite(v) || Object.is(v, -0)) ? `\u0000number:${Object.is(v, -0) ? '-0' : v}`
  : isObject(v) ? `\u0000${typeof v}:${Object.prototype.toString.call(v)}` : v
// A thrown value counts as an error only if it is a real error object (Error.isError, which a look-alike object cannot
// fake). It is recorded as the nearest built-in error class on its prototype chain; a subclass of it (Node's own argument
// errors are) also records how many steps down it is and its code. A plain Error records its message.
const ERROR_CLASSES = [Error, TypeError, RangeError, SyntaxError, ReferenceError, EvalError, URIError]
const thrownEncoding = (err) => {
  if (!Error.isError(err)) return { throws: 'not-an-error', value: tagValue(err) }
  let proto = Object.getPrototypeOf(err), depth = 0
  while (proto !== null && !ERROR_CLASSES.some((E) => E.prototype === proto)) { proto = Object.getPrototypeOf(proto); depth++ }
  const cls = ERROR_CLASSES.find((E) => E.prototype === proto)
  if (!cls) return { throws: 'other-error', value: tagValue(err) }
  return { throws: cls.name, ...(cls === Error && depth === 0 ? { message: err.message } : {}), ...(depth ? { subclassDepth: depth, code: tagValue(err.code) } : {}) }
}
// The caller only tests the result for truth and pushes it as is, so the result is recorded as the value itself (a string or
// null; anything else by type tag) together with its truthiness.
const encodeReturned = (v) => ({ value: tagValue(v), truthy: !!v })
// Inputs are checked before and after the call at every depth (the contract is nested: type, segment_roles, each role,
// its token list): prototype, extensibility, own keys, attributes, values by identity, and Set contents.
const deepState = (v, seen = new Set()) => {
  if (!isObject(v) || seen.has(v)) return { v }
  seen.add(v)
  return { v, proto: Object.getPrototypeOf(v), extensible: Object.isExtensible(v), set: v instanceof Set ? [...v].map((x) => deepState(x, seen)) : null,
    entries: Reflect.ownKeys(v).map((k) => { const d = Object.getOwnPropertyDescriptor(v, k); return [k, d, 'value' in d ? deepState(d.value, seen) : null] }) }
}
const sameDescriptor = (a, b) => ['value', 'get', 'set', 'writable', 'enumerable', 'configurable'].every((f) => Object.is(a[f], b[f]))
const sameDeep = (a, b) => Object.is(a.v, b.v) && ('proto' in a) === ('proto' in b) && (!('proto' in a) || (a.proto === b.proto && a.extensible === b.extensible
  && (a.set === null ? b.set === null : b.set !== null && a.set.length === b.set.length && a.set.every((s, i) => sameDeep(s, b.set[i])))
  && a.entries.length === b.entries.length && a.entries.every(([k, d, s], i) => Object.is(k, b.entries[i][0]) && sameDescriptor(d, b.entries[i][1])
    && (s === null ? b.entries[i][2] === null : b.entries[i][2] !== null && sameDeep(s, b.entries[i][2])))))
// The call goes through a fresh required-file check and a fresh file reader. Every call of either is recorded: its this value
// and all arguments; for the required-file check whether the file is the one given (identity) and the options object's
// prototype, extensibility, own keys in order and full property descriptors; for the reader whether the file is the one given. Errors thrown
// by either are kept so a throw of the function can be matched to them by identity. Everything handed back is an input
// too and must not be changed by the call.
const makeError = (kind) => kind === 'plain' ? Error(INJECTED_MESSAGE) : INJECTED_MESSAGE
const shapeOf = (o) => isObject(o) ? { plainObject: Object.getPrototypeOf(o) === Object.prototype, extensible: Object.isExtensible(o), keys: Reflect.ownKeys(o).map(String),
  descriptors: Reflect.ownKeys(o).map((k) => { const d = Object.getOwnPropertyDescriptor(o, k)
    return { value: 'value' in d ? tagValue(d.value) : '\u0000accessor', writable: d.writable, enumerable: d.enumerable, configurable: d.configurable } }) } : { value: tagValue(o) }
export function callResult(fn, input) {
  const answers = [input.required, input.read]
  const watched = [input.file, input.id, input.episodeArg, input.episodeNumber, ...answers.filter((a) => 'value' in a).map((a) => a.value)]
  const before = watched.map((v) => deepState(v))
  const calls = [], thrownByDeps = [], handedToDeps = []
  const answer = (a) => { if ('value' in a) return a.value; const err = makeError(a.error); thrownByDeps.push(err); throw err }
  const inspectRequiredFile = function (...args) {
    calls.push({ dep: 'inspectRequiredFile', self: tagValue(this), argCount: args.length, sameFile: Object.is(args[0], input.file), file: tagValue(args[0]), options: shapeOf(args[1]), rest: args.slice(2).map(tagValue) })
    handedToDeps.push([args[1], deepState(args[1])])
    return answer(input.required)
  }
  const readFile = function (...args) {
    calls.push({ dep: 'readFile', self: tagValue(this), args: args.map(tagValue), sameFile: Object.is(args[0], input.file) })
    return answer(input.read)
  }
  let threw = false, returned, thrown
  try { returned = fn(input.file, input.id, input.episodeArg, input.episodeNumber, inspectRequiredFile, readFile) } catch (err) { threw = true; thrown = err }
  const injectedIndex = threw ? thrownByDeps.findIndex((e) => e === thrown) : -1
  const outcome = !threw ? { returned: encodeReturned(returned) } : injectedIndex !== -1 ? { throws: 'injected' } : thrownEncoding(thrown)
  // What the function handed to the required-file check (the options object) must look the same after the call as when it
  // was handed over: a change made later by the function would be visible to a dependency that kept it.
  return { calls, ...outcome, inputUntouched: watched.every((v, i) => sameDeep(before[i], deepState(v))), handedUntouched: handedToDeps.every(([v, state]) => sameDeep(state, deepState(v))) }
}

const GENERAL = [...new Set(Object.entries(F).filter(([family]) => family !== 'lookalike').flatMap(([, chars]) => chars))].sort()
// Same mapping rules as the lookalike family: NFKC, NFKD without marks, case, NFKC plus case, low byte.
const FOLDS = new Map(F.lookalike.map((c) => {
  const k = c.normalize('NFKC'), code = c.charCodeAt(0)
  return [c, [k, c.normalize('NFKD').replace(/\p{M}/gu, ''), c.toLowerCase(), c.toUpperCase(), k.toLowerCase(), k.toUpperCase(), String.fromCharCode(code > 0xff ? code & 0xff : code & 0x7f)]]
}))
const DIGITS = F.lookalike.filter((c) => /^\p{Nd}$/u.test(c))
const lookalikes = (t) => { const targets = new Set([t, t.toLowerCase(), t.toUpperCase()]); return F.lookalike.filter((c) => FOLDS.get(c).some((f) => targets.has(f))) }
const variants = (base, add) => {
  const at = (i, s, skip) => base.slice(0, i) + s + base.slice(i + skip)
  for (let i = 0; i <= base.length; i++) for (const ch of GENERAL) add(at(i, ch, 0), 'insert')
  for (let i = 0; i < base.length; i++) for (const ch of GENERAL) add(at(i, ch, 1), 'substitute')
  for (let i = 0; i < base.length; i++) for (const ch of [...lookalikes(base[i]), ...(/\d/.test(base[i]) ? DIGITS : [])]) add(at(i, ch, 1), 'lookalike')
  for (let i = 0; i < base.length; i++) add(at(i, '', 1), 'delete')
}
const value = (v) => ({ value: v }), error = (e) => ({ error: e })
const OK = '{"episode":"ep62"}', OTHER = '{"episode":"ep61"}'
const REQUIRED = () => [value(null), value(''), value('missing x.json'), value(0), value(false), value(undefined), value({}), value(SYMBOL_VALUE), error('plain'), error('value')]
const READS = () => [value(OK), value(OTHER), value('{"episode":62}'), value('{"episode":null}'), value('{}'), value('[]'), value('null'), value('"x"'), value('1'), value('{'), value(''), value('\ufeff{}'),
  value('{"episode":"EP62"}'), value('{"episode":" ep62"}'), value('{"episode":["ep62"]}'), value(5), value(null), value({}), error('plain'), error('value')]
const IDS = () => ['revealDaily', 'verdicts', 'revealScan', 'other', '', 'RevealDaily', 'verdicts ', undefined, null, 5, ['verdicts'], new String('verdicts'), SYMBOL_VALUE]
const FILES = ['/srv/ep62/reveal-daily.json', 'reveal-daily.json', '', '/', 'a/b/', 'a/.json', 'ep62/..', undefined, null, 5, {}, SYMBOL_VALUE]
export function nearMissResults() {
  const out = []
  const push = (input, rule) => out.push([{ file: 'a/b.json', id: 'verdicts', episodeArg: 'ep62', episodeNumber: 62, required: value(null), read: value(OTHER), ...input }, rule])
  const seen = new Set()
  const once = (rule, make) => (v, how) => { const key = `${rule}|${v}`; if (seen.has(key)) return; seen.add(key); push(make(v), `${rule}-${how}`) }
  // The file "a/b.json": every general family character inserted or substituted at every position, lookalikes, deletions;
  // its last segment shows in what the required-file check gets and in the episode message.
  variants('a/b.json', once('file', (v) => ({ file: v })))
  // The producer id "verdicts" (one of the two ids whose episode is checked): the same rules.
  variants('verdicts', once('id', (v) => ({ id: v })))
  // The episode argument "ep62" against a file whose episode is "ep62": the same rules (decimal digits of every script at the
  // digit positions); any change makes the strict comparison fail and shows in the message.
  variants('ep62', once('episode', (v) => ({ episodeArg: v, read: value(OK) })))
  // Every general family character as the whole problem reported by the required-file check.
  for (const ch of GENERAL) push({ required: value(ch) }, 'problem-alone')
  // Shapes: required-file answers x read answers (for an id whose episode is checked and one whose is not); ids; files;
  // episode numbers (unused by the function, passed through untouched).
  for (const required of REQUIRED()) for (const read of READS()) for (const id of ['verdicts', 'revealScan']) push({ id, required, read }, 'shape-answers')
  for (const id of IDS()) for (const read of [value(OK), value(OTHER)]) for (const required of [value(null), value('missing x.json')]) push({ id, read, required }, 'shape-id')
  for (const file of FILES) for (const required of [value(null), value('missing x.json')]) push({ file, required }, 'shape-file')
  for (const episodeNumber of [62, undefined, null, '62', {}, deepFreeze({ n: 62 }), SYMBOL_VALUE]) push({ episodeNumber }, 'shape-number')
  for (const episodeArg of ['ep62', 'ep61', '', undefined, null, 62, ['ep62'], new String('ep62'), SYMBOL_VALUE]) for (const read of [value(OK), value('{"episode":62}'), value('null')]) push({ episodeArg, read }, 'shape-arg')
  return out
}
const tag = (k, v) => v === undefined ? '\u0000undefined' : typeof v === 'bigint' ? `\u0000bigint:${v}` : typeof v === 'symbol' ? `\u0000symbol:${v.description}`
  : typeof v === 'number' && (!Number.isFinite(v) || Object.is(v, -0)) ? `\u0000number:${Object.is(v, -0) ? '-0' : v}` : typeof v === 'function' ? `\u0000function:${v}`
  : v instanceof String ? `\u0000String:${v.valueOf()}` : isObject(v) && Object.isFrozen(v) ? { '\u0000frozen': Array.isArray(v) ? [...v] : { ...v } } : v
export const resultsJson = (results) => JSON.stringify(results, tag)
export function nearMissDigest(fn, results) {
  const hash = crypto.createHash('sha256'), counts = {}
  for (const [input, rule] of results) {
    const r = callResult(fn, input)
    const key = `${rule.split('-')[0]}:${'returned' in r ? (r.returned.value === null ? 'null' : r.returned.truthy ? 'problem' : 'falsy') : r.throws}`
    counts[key] = (counts[key] || 0) + 1
    hash.update(JSON.stringify(r) + '\n')
  }
  return { sha256: hash.digest('hex'), counts }
}
