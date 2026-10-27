// Case decoding, call recording, near-miss inputs and digest for the recording checker's inspectEditorialIntakePresence, built from the
// artifact-path character families (Unicode properties over the BMP, Node 24.13.1, Unicode 17.0). Copied verbatim into lib.
import crypto from 'node:crypto'
import { types } from 'node:util'
import { NEAR_MISS_FAMILY_CHARS as F } from './recording-artifact-path.near-miss.mjs'

export const SYMBOL_VALUE = Symbol.for('recording-intake-presence-value')
export const INJECTED_MESSAGE = 'recording-intake-presence injected failure'
const isObject = (v) => v !== null && (typeof v === 'object' || typeof v === 'function')
const deepFreeze = (v) => { if (isObject(v) && !Object.isFrozen(v)) { Object.freeze(v); for (const k of Reflect.ownKeys(v)) deepFreeze(v[k]) } return v }
export const valueFromSpec = (spec) => 's' in spec ? spec.s : 'num' in spec ? spec.num : 'numstr' in spec ? Number(spec.numstr) : 'big' in spec ? BigInt(spec.big)
  : 'null' in spec ? null : 'undef' in spec ? undefined : 'bool' in spec ? spec.bool : 'sym' in spec ? SYMBOL_VALUE
  : 'strobj' in spec ? new String(spec.strobj) : 'valueof' in spec ? { valueOf: () => spec.valueof, ...('tostr' in spec ? { toString: () => spec.tostr } : {}) } : 'tostr' in spec ? { toString: () => spec.tostr }
  : 'arr' in spec ? spec.arr.map(valueFromSpec) : 'set' in spec ? new Set(spec.set.map(valueFromSpec)) : 'frozen' in spec ? deepFreeze(valueFromSpec(spec.frozen))
  : 'obj' in spec ? Object.fromEntries(Object.entries(spec.obj).map(([k, v]) => [k, valueFromSpec(v)])) : (() => { throw Error('bad spec') })()
// A case is { contract, episodeDir } value specs plus the answers of the existence check: `answers` maps a file name (the
// last path segment asked about) to the value to return, anything else gets `fallback` (false unless given); `existsThrows`
// 'error' or 'value' with `throwAt` (0-based call number) makes that call throw instead.
export const inputFromSpec = (spec) => ({ contract: valueFromSpec(spec.contract), episodeDir: valueFromSpec(spec.episodeDir),
  answers: Object.fromEntries(Object.entries(spec.answers ?? {}).map(([k, v]) => [k, valueFromSpec(v)])), fallback: 'fallback' in spec ? valueFromSpec(spec.fallback) : false,
  ...('existsThrows' in spec ? { existsThrows: spec.existsThrows, throwAt: spec.throwAt ?? 0 } : {}) })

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
// The issue list is recorded the way the caller uses it (spread into another array: what the spread yields, or what it
// throws, kept apart from a throw of the function itself), and also element by element with its prototype, its own keys
// and whether it is a Proxy, so any other shape shows.
const encodeReturned = (v) => {
  let spread, spreadThrew = false, spreadError
  try { spread = [...v] } catch (err) { spreadThrew = true; spreadError = err }
  return { spread: spreadThrew ? thrownEncoding(spreadError) : spread.map(tagValue),
    ...(Array.isArray(v) ? { array: v.map(tagValue), arrayProto: Object.getPrototypeOf(v) === Array.prototype, ownKeys: Reflect.ownKeys(v).map(String), proxy: types.isProxy(v) } : { value: tagValue(v) }) }
}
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
// The call goes through a fresh existence check that records every call: its this value and all of its arguments; it
// answers by the last path segment asked about. The call is made first and encoded afterwards, so an encoding problem
// can never pass for a throw.
export function callResult(fn, input) {
  const watched = [input.contract, input.episodeDir]
  const before = watched.map((v) => deepState(v))
  const calls = []
  const injected = input.existsThrows === 'error' ? Error(INJECTED_MESSAGE) : input.existsThrows === 'value' ? INJECTED_MESSAGE : undefined
  const exists = function (...args) {
    calls.push({ self: tagValue(this), args: args.map(tagValue) })
    if (injected !== undefined && calls.length - 1 === input.throwAt) throw injected
    const name = typeof args[0] === 'string' ? args[0].split('/').pop() : null
    return name !== null && Object.hasOwn(input.answers, name) ? input.answers[name] : input.fallback
  }
  let threw = false, returned, thrown
  try { returned = fn(input.contract, input.episodeDir, exists) } catch (err) { threw = true; thrown = err }
  const outcome = !threw ? { returned: encodeReturned(returned) } : injected !== undefined && thrown === injected ? { throws: 'injected' } : thrownEncoding(thrown)
  return { calls, ...outcome, inputUntouched: watched.every((v, i) => sameDeep(before[i], deepState(v))) }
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
const PRE = 'editorial-intake.preclose.json', LATE = 'editorial-intake.late-start.json'
const ANSWERS = { none: {}, pre: { [PRE]: true }, late: { [LATE]: true }, both: { [PRE]: true, [LATE]: true } }
const EPISODES = () => [-1, 0, -0, 1, 48, 49, 49.5, 49.999, 50, 50.0001, 50.5, 51, 62, 1e3, Infinity, -Infinity, NaN, '50', '49', '050', '5e1', ' 50', '50 ', '0x32', '', 'abc',
  '\u0665\u0660', '\uff15\uff10', 49n, 50n, 51n, true, false, null, undefined, { valueOf: () => 49 }, { valueOf: () => 50 }, { valueOf: () => 49n }, { toString: () => '49' }, [49], [50], new Number(49), SYMBOL_VALUE]
const DIRS = ['ep62', '', '.', '/', 'ep62/', './ep62', '../ep62', 'a//b', '/srv/podcast/ep62', 'ep62/.', 'ep62/..', 'C:\\ep62', 'ep62\n', ' ep62', 'ep62 ']
const ANSWER_VALUES = () => [true, false, 1, 0, -0, '', 'x', null, undefined, NaN, {}, [], 0n, 1n, SYMBOL_VALUE]
export function nearMissResults() {
  const out = []
  const push = (input, rule) => out.push([{ fallback: false, ...input }, rule])
  const seen = new Set()
  const once = (rule, make) => (v, how) => { const key = `${rule}|${v}`; if (seen.has(key)) return; seen.add(key); push(make(v), `${rule}-${how}`) }
  // The episode number as a string around "50": every general family character inserted or substituted at every position,
  // lookalikes (decimal digits of every script at the digit positions), deletions; nothing exists, so the gate decides.
  variants('50', once('episode', (v) => ({ contract: { episode: v }, episodeDir: 'ep62', answers: ANSWERS.none })))
  // The episode directory: the same rules on "ep62"; the paths asked about show how the directory is joined.
  variants('ep62', once('dir', (v) => ({ contract: { episode: 62 }, episodeDir: v, answers: ANSWERS.none })))
  // Shapes: episode values x which files exist; directories x which files exist; answer values of the two checks; contracts;
  // directories that are not strings; a throwing check on either call.
  for (const episode of EPISODES()) for (const answers of Object.values(ANSWERS)) push({ contract: { episode }, episodeDir: 'ep62', answers }, 'shape-episode')
  for (const episodeDir of DIRS) for (const answers of Object.values(ANSWERS)) push({ contract: { episode: 62 }, episodeDir, answers }, 'shape-dir')
  for (const a of ANSWER_VALUES()) for (const b of ANSWER_VALUES()) push({ contract: { episode: 62 }, episodeDir: 'ep62', answers: { [PRE]: a, [LATE]: b } }, 'shape-answer')
  for (const contract of [undefined, null, 0, 'x', {}, { episode: undefined }, deepFreeze({ episode: 62 }), { episode: 62, extra: true }, Object.create(null), new String('62'), [62]])
    for (const answers of [ANSWERS.none, ANSWERS.both]) push({ contract, episodeDir: 'ep62', answers }, 'shape-contract')
  for (const episodeDir of [undefined, null, 5, {}, ['ep62'], new String('ep62'), SYMBOL_VALUE]) push({ contract: { episode: 62 }, episodeDir, answers: ANSWERS.none }, 'shape-dirvalue')
  for (const existsThrows of ['error', 'value']) for (const throwAt of [0, 1]) for (const answers of [ANSWERS.none, ANSWERS.pre]) push({ contract: { episode: 62 }, episodeDir: 'ep62', answers, existsThrows, throwAt }, 'shape-throw')
  return out
}
const tag = (k, v) => v === undefined ? '\u0000undefined' : typeof v === 'bigint' ? `\u0000bigint:${v}` : typeof v === 'symbol' ? `\u0000symbol:${v.description}`
  : typeof v === 'number' && (!Number.isFinite(v) || Object.is(v, -0)) ? `\u0000number:${Object.is(v, -0) ? '-0' : v}` : typeof v === 'function' ? `\u0000function:${v}`
  : v instanceof String ? `\u0000String:${v.valueOf()}` : v instanceof Number ? `\u0000Number:${v.valueOf()}` : isObject(v) && Object.getPrototypeOf(v) === null ? { '\u0000nullproto': { ...v } }
  : isObject(v) && Object.isFrozen(v) ? { '\u0000frozen': Array.isArray(v) ? [...v] : { ...v } } : v
export const resultsJson = (results) => JSON.stringify(results, tag)
export function nearMissDigest(fn, results) {
  const hash = crypto.createHash('sha256'), counts = {}
  for (const [input, rule] of results) {
    const r = callResult(fn, input)
    const key = `${rule.split('-')[0]}:${'returned' in r ? (r.returned?.array ? `issues${r.returned.array.length}` : 'other') : r.throws}`
    counts[key] = (counts[key] || 0) + 1
    hash.update(JSON.stringify(r) + '\n')
  }
  return { sha256: hash.digest('hex'), counts }
}
