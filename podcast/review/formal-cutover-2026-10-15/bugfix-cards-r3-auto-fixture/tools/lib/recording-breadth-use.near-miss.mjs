// Case decoding, call recording, near-miss inputs and digest for the recording checker's firstSegmentUsesAirDateBreadth.
// Copied verbatim into lib.
import crypto from 'node:crypto'
import { types } from 'node:util'

export const SYMBOL_VALUE = Symbol.for('recording-breadth-use-value')
export const INJECTED_MESSAGE = 'recording-breadth-use injected failure'
export const NO_ANSWER_MESSAGE = 'recording-breadth-use no answer left'
const isObject = (v) => v !== null && (typeof v === 'object' || typeof v === 'function')
const deepFreeze = (v) => { if (isObject(v) && !Object.isFrozen(v)) { Object.freeze(v); for (const k of Reflect.ownKeys(v)) deepFreeze(v[k]) } return v }
export const valueFromSpec = (spec) => 's' in spec ? spec.s : 'num' in spec ? spec.num : 'numstr' in spec ? Number(spec.numstr) : 'big' in spec ? BigInt(spec.big)
  : 'null' in spec ? null : 'undef' in spec ? undefined : 'bool' in spec ? spec.bool : 'sym' in spec ? SYMBOL_VALUE : 'strobj' in spec ? new String(spec.strobj)
  : 'arr' in spec ? spec.arr.map(valueFromSpec) : 'set' in spec ? new Set(spec.set.map(valueFromSpec)) : 'frozen' in spec ? deepFreeze(valueFromSpec(spec.frozen))
  : 'json' in spec ? JSON.stringify(valueFromSpec(spec.json))
  : 'obj' in spec ? Object.fromEntries(Object.entries(spec.obj).map(([k, v]) => [k, valueFromSpec(v)])) : (() => { throw Error('bad spec') })()
// The function takes the contract, the episode folder and two dependencies, in this order: speech (the first segment's
// visible text) and mentions (the air-date breadth mention lines of a speech). An answer is { value } (returned on every
// call), { error: 'plain' | 'value' | 'null', message? } (thrown on every call: a fresh Error with that message, default the
// injected one; a non-Error value; null) or { seq: [answer, ...] } (one per call in order; a call past the end throws an
// Error with the no-answer message).
const DEPS = ['speech', 'mentions']
const value = (v) => ({ value: v }), error = (e, message) => ({ error: e, ...(message === undefined ? {} : { message }) }), seq = (...answers) => ({ seq: answers })
const NO_ANSWER = error('plain', NO_ANSWER_MESSAGE)
const CONTRACT = (over = {}) => ({ episode: 62, episodeArg: 'ep62', slotType: 'fri', registry: { air_date: '2026-10-09' }, ...over })
// The base case: the first segment has text and it mentions the air-date breadth once; the function returns true.
const BASE = () => ({ contract: CONTRACT(), episodeDir: '/w/ep62', speech: value('first segment text'), mentions: value(['breadth line']) })
// A case spec lists only what differs from the base: contract and episodeDir are value specs; any dependency name is an
// answer spec.
const answerFromSpec = (a) => 'value' in a ? value(valueFromSpec(a.value)) : 'seq' in a ? { seq: a.seq.map(answerFromSpec) } : { ...a }
export const inputFromSpec = (spec) => {
  const input = BASE()
  for (const [k, s] of Object.entries(spec)) {
    if (k === 'contract' || k === 'episodeDir') input[k] = valueFromSpec(s)
    else if (DEPS.includes(k)) input[k] = answerFromSpec(s)
    else throw Error('bad spec key ' + k)
  }
  return input
}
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
// Inputs are checked before and after the call at every depth: prototype, extensibility, own keys, attributes, values by
// identity, Set contents, and a prototype that is not a built-in one is checked the same way.
const BUILTIN_PROTOS = new Set([Object.prototype, Array.prototype, Function.prototype, Set.prototype, String.prototype])
const deepState = (v, seen = new Set()) => {
  if (!isObject(v) || seen.has(v)) return { v }
  seen.add(v)
  const proto = Object.getPrototypeOf(v)
  return { v, proto, protoState: proto === null || BUILTIN_PROTOS.has(proto) ? null : deepState(proto, seen), extensible: Object.isExtensible(v), set: v instanceof Set ? [...v].map((x) => deepState(x, seen)) : null,
    entries: Reflect.ownKeys(v).map((k) => { const d = Object.getOwnPropertyDescriptor(v, k); return [k, d, 'value' in d ? deepState(d.value, seen) : null] }) }
}
const sameDescriptor = (a, b) => ['value', 'get', 'set', 'writable', 'enumerable', 'configurable'].every((f) => Object.is(a[f], b[f]))
const sameDeep = (a, b) => Object.is(a.v, b.v) && ('proto' in a) === ('proto' in b) && (!('proto' in a) || (a.proto === b.proto && a.extensible === b.extensible
  && (a.protoState === null ? b.protoState === null : b.protoState !== null && sameDeep(a.protoState, b.protoState))
  && (a.set === null ? b.set === null : b.set !== null && a.set.length === b.set.length && a.set.every((s, i) => sameDeep(s, b.set[i])))
  && a.entries.length === b.entries.length && a.entries.every(([k, d, s], i) => Object.is(k, b.entries[i][0]) && sameDescriptor(d, b.entries[i][1])
    && (s === null ? b.entries[i][2] === null : b.entries[i][2] !== null && sameDeep(s, b.entries[i][2])))))
const makeError = (a) => a.error === 'plain' ? Error(a.message ?? INJECTED_MESSAGE) : a.error === 'null' ? null : INJECTED_MESSAGE
// Every call goes through two fresh recording dependencies and is recorded as one array: the dependency, its this value and
// each argument. Every object reachable from the inputs and the answers (and every dependency itself) is named by its path
// first, e.g. "contract.registry" or "mentions#1"; an argument or a returned value that is one of them is recorded as
// "\u0000ref:<path>", so passing the very object (not a copy) shows. Any other object is recorded by content: a plain
// extensible array (with a writable length) or object of plain data properties as itself, anything else as { "\u0000odd":
// prototype, extensibility, Proxy, keys with attributes and values }. Objects a call hands over that the inputs did not hold
// must look the same after the call as when handed over; each is also named "handed#<n>" once handed. Inside the returned
// value, a new object met a second time is recorded as "\u0000alias:<path of its first place>".
export function callResult(fn, input) {
  const refs = new Map()
  const name = (v, p, depth = 0) => {
    if (!isObject(v) || refs.has(v) || depth > 8) return
    refs.set(v, p)
    for (const k of Reflect.ownKeys(v)) { const d = Object.getOwnPropertyDescriptor(v, k); if ('value' in d) name(d.value, `${p}.${String(k)}`, depth + 1) }
    if (v instanceof Set) [...v].forEach((x, i) => name(x, `${p}<${i}>`, depth + 1))
  }
  const roots = [['contract', input.contract], ['episodeDir', input.episodeDir]]
  for (const dep of DEPS) { const a = input[dep]; if ('value' in a) roots.push([dep, a.value]); if ('seq' in a) a.seq.forEach((x, i) => { if ('value' in x) roots.push([`${dep}#${i}`, x.value]) }) }
  for (const [p, v] of roots) name(v, p)
  const before = roots.map(([, v]) => deepState(v))
  const enc = (v, depth = 0, fresh = null, at = '') => {
    if (isObject(v) && refs.has(v)) return `\u0000ref:${refs.get(v)}`
    if (!isObject(v)) return tagValue(v)
    if (typeof v === 'function') return '\u0000function'
    if (depth > 6) return '\u0000deep'
    if (fresh !== null) { if (fresh.has(v)) return `\u0000alias:${fresh.get(v)}`; fresh.set(v, at) }
    const proto = Object.getPrototypeOf(v), keys = Reflect.ownKeys(v), isArr = Array.isArray(v)
    const own = keys.filter((k) => !(isArr && k === 'length'))
    const plainData = !types.isProxy(v) && Object.isExtensible(v) && (!isArr || Object.getOwnPropertyDescriptor(v, 'length').writable === true)
      && own.every((k) => { const d = Object.getOwnPropertyDescriptor(v, k); return typeof k === 'string' && 'value' in d && d.enumerable && d.writable && d.configurable })
    if (plainData && isArr && proto === Array.prototype && own.length === v.length) return v.map((x, i) => enc(x, depth + 1, fresh, `${at}.${i}`))
    if (plainData && !isArr && proto === Object.prototype) return Object.fromEntries(own.map((k) => [k, enc(v[k], depth + 1, fresh, `${at}.${k}`)]))
    return { '\u0000odd': { proto: proto === null ? null : proto === Object.prototype ? 'Object' : proto === Array.prototype ? 'Array' : refs.has(proto) ? `\u0000ref:${refs.get(proto)}` : tagValue(proto),
      extensible: Object.isExtensible(v), proxy: types.isProxy(v), keys: keys.map((k) => { const d = Object.getOwnPropertyDescriptor(v, k)
        return [String(k), 'value' in d ? enc(d.value, depth + 1, fresh, `${at}.${String(k)}`) : '\u0000accessor', Boolean(d.enumerable), Boolean(d.writable), Boolean(d.configurable)] }) } }
  }
  const calls = [], thrownByDeps = [], handed = [], count = {}
  const answer = (dep) => {
    const a = input[dep], i = count[dep] = (count[dep] ?? -1) + 1
    const one = 'seq' in a ? (a.seq[i] ?? NO_ANSWER) : a
    if ('value' in one) return one.value
    const err = makeError(one); thrownByDeps.push(err); throw err
  }
  const fakes = Object.fromEntries(DEPS.map((dep) => [dep, function (...args) {
    calls.push([dep, tagValue(this), ...args.map((a) => enc(a))])
    for (const a of args) if (isObject(a) && !refs.has(a)) { handed.push([a, deepState(a)]); refs.set(a, `handed#${handed.length - 1}`) }
    return answer(dep)
  }]))
  for (const dep of DEPS) refs.set(fakes[dep], `dep:${dep}`)
  let threw = false, returned, thrown
  try {
    returned = fn(input.contract, input.episodeDir, fakes.speech, fakes.mentions)
  } catch (err) { threw = true; thrown = err }
  const outcome = !threw ? { returned: enc(returned, 0, new Map(), 'returned') } : thrownByDeps.some((e) => Object.is(e, thrown)) ? { throws: 'injected' } : thrownEncoding(thrown)
  return { calls, ...outcome, inputUntouched: roots.every(([, v], i) => sameDeep(before[i], deepState(v))), handedUntouched: handed.every(([v, state]) => sameDeep(state, deepState(v))) }
}

export function nearMissResults() {
  const out = []
  const push = (over, rule) => out.push([{ ...BASE(), ...over }, rule])
  // There is no string compared, so the inputs are shapes only: every speech answer crossed with every mention answer (the
  // length compared with 0 included), then contracts and folders.
  for (const speech of [value(null), value(undefined), value(''), value('x'), value(0), value(false), value([]), value({}), error('plain')])
    for (const mentions of [value([]), value(['a']), value(['a', 'b']), value('ab'), value(''), value({ length: 1 }), value({ length: 0 }), value({ length: '1' }), value({ length: NaN }),
      value({ length: -1 }), value({ length: 0.5 }), value({ length: 1n }), value({}), value(null), error('value')]) push({ speech, mentions }, 'shape-answers')
  for (const contract of [undefined, null, {}, CONTRACT({ registry: null }), CONTRACT({ registry: {} }), CONTRACT({ registry: { air_date: 5 } }), deepFreeze(CONTRACT()), CONTRACT({ extra: 1 })])
    for (const speech of [value('x'), value(null)]) push({ contract, speech }, 'shape-contract')
  for (const episodeDir of ['/w/ep62/', 'ep62', '', 5, undefined, null]) push({ episodeDir }, 'shape-dir')
  return out
}
const tag = (k, v) => v === undefined ? '\u0000undefined' : typeof v === 'bigint' ? `\u0000bigint:${v}` : typeof v === 'symbol' ? `\u0000symbol:${v.description}`
  : typeof v === 'number' && (!Number.isFinite(v) || Object.is(v, -0)) ? `\u0000number:${Object.is(v, -0) ? '-0' : v}` : typeof v === 'function' ? `\u0000function:${v}`
  : v instanceof String ? `\u0000String:${v.valueOf()}` : v instanceof Set ? { '\u0000Set': [...v] } : isObject(v) && !Array.isArray(v) && Object.getPrototypeOf(v) !== Object.prototype && Object.getPrototypeOf(v) !== null ? { '\u0000proto': Object.getPrototypeOf(v), own: { ...v } }
  : isObject(v) && Object.isFrozen(v) ? { '\u0000frozen': Array.isArray(v) ? [...v] : { ...v } } : v
export const resultsJson = (results) => JSON.stringify(results, tag)
export function nearMissDigest(fn, results) {
  const hash = crypto.createHash('sha256'), counts = {}
  for (const [input, rule] of results) {
    const r = callResult(fn, input)
    const status = 'returned' in r ? `returned:${typeof r.returned === 'string' ? r.returned.replace(/[^\x20-\x7e]/g, '?').slice(0, 20) : r.returned}` : r.throws
    const key = `${rule.split('-')[0]}:${status}`
    counts[key] = (counts[key] || 0) + 1
    hash.update(JSON.stringify(r) + '\n')
  }
  return { sha256: hash.digest('hex'), counts }
}
