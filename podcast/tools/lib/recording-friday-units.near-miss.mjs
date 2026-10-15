// Case decoding, call recording, near-miss inputs and digest for the recording checker's inspectFridaySpokenUnits, built from the
// artifact-path character families (Unicode properties over the BMP, Node 24.13.1, Unicode 17.0). Copied verbatim into lib.
import crypto from 'node:crypto'
import { types } from 'node:util'
import { NEAR_MISS_FAMILY_CHARS as F } from './recording-artifact-path.near-miss.mjs'

export const SYMBOL_VALUE = Symbol.for('recording-friday-units-value')
export const INJECTED_MESSAGE = 'recording-friday-units injected failure'
const isObject = (v) => v !== null && (typeof v === 'object' || typeof v === 'function')
const deepFreeze = (v) => { if (isObject(v) && !Object.isFrozen(v)) { Object.freeze(v); for (const k of Reflect.ownKeys(v)) deepFreeze(v[k]) } return v }
export const valueFromSpec = (spec) => 's' in spec ? spec.s : 'num' in spec ? spec.num : 'numstr' in spec ? Number(spec.numstr) : 'big' in spec ? BigInt(spec.big)
  : 'null' in spec ? null : 'undef' in spec ? undefined : 'bool' in spec ? spec.bool : 'sym' in spec ? SYMBOL_VALUE
  : 'strobj' in spec ? new String(spec.strobj) : 'valueof' in spec ? { valueOf: () => spec.valueof, ...('tostr' in spec ? { toString: () => spec.tostr } : {}) } : 'tostr' in spec ? { toString: () => spec.tostr }
  : 'arr' in spec ? spec.arr.map(valueFromSpec) : 'set' in spec ? new Set(spec.set.map(valueFromSpec)) : 'frozen' in spec ? deepFreeze(valueFromSpec(spec.frozen))
  : 'obj' in spec ? Object.fromEntries(Object.entries(spec.obj).map(([k, v]) => [k, valueFromSpec(v)])) : (() => { throw Error('bad spec') })()
// A case is { contract, episodeDir } value specs plus what the two dependencies do: `draft` and `fixed` are each
// { value: spec } (returned) or { error: 'plain' | 'value' } (an Error, or a thrown non-Error value).
const answerFromSpec = (a) => 'value' in a ? { value: valueFromSpec(a.value) } : { error: a.error }
export const inputFromSpec = (spec) => ({ contract: valueFromSpec(spec.contract), episodeDir: valueFromSpec(spec.episodeDir), draft: answerFromSpec(spec.draft), fixed: answerFromSpec(spec.fixed) })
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
// The call goes through a fresh readDraft and a fresh fixed-unit check. Every call of either is recorded: its this value
// and arguments; for readDraft whether the argument is the episodeDir given (identity), for the fixed-unit check the
// argument object's prototype, extensibility and own keys in order, whether its script is the draft readDraft returned and its contract
// the contract given (identity), and every other value. Errors thrown by either are kept so a throw of the function can
// be matched to them by identity. Everything handed back is an input too and must not be changed by the call.
const makeError = (kind) => kind === 'plain' ? Error(INJECTED_MESSAGE) : INJECTED_MESSAGE
export function callResult(fn, input) {
  const handedBack = [input.draft, input.fixed].filter((a) => 'value' in a).map((a) => a.value)
  const watched = [input.contract, input.episodeDir, ...handedBack]
  const before = watched.map((v) => deepState(v))
  const calls = [], thrownByDeps = []
  const answer = (a) => { if ('value' in a) return a.value; const err = makeError(a.error); thrownByDeps.push(err); throw err }
  const readDraft = function (...args) {
    calls.push({ dep: 'readDraft', self: tagValue(this), args: args.map(tagValue), sameEpisodeDir: Object.is(args[0], input.episodeDir) })
    return answer(input.draft)
  }
  const inspectFixedUnits = function (...args) {
    const a = args[0]
    const shape = isObject(a) ? { plainObject: Object.getPrototypeOf(a) === Object.prototype, extensible: Object.isExtensible(a), keys: Reflect.ownKeys(a).map(String),
      values: Reflect.ownKeys(a).map((k) => { const d = Object.getOwnPropertyDescriptor(a, k); if (!('value' in d)) return '\u0000accessor'
        return k === 'script' && 'value' in input.draft && Object.is(d.value, input.draft.value) ? '\u0000same-as-draft' : k === 'contract' && Object.is(d.value, input.contract) ? '\u0000same-as-contract' : tagValue(d.value) }) } : { value: tagValue(a) }
    calls.push({ dep: 'fixedUnits', self: tagValue(this), argCount: args.length, arg: shape })
    return answer(input.fixed)
  }
  let threw = false, returned, thrown
  try { returned = fn(input.contract, input.episodeDir, readDraft, inspectFixedUnits) } catch (err) { threw = true; thrown = err }
  const injectedIndex = threw ? thrownByDeps.findIndex((e) => e === thrown) : -1
  const outcome = !threw ? { returned: encodeReturned(returned) } : injectedIndex !== -1 ? { throws: 'injected' } : thrownEncoding(thrown)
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
const value = (v) => ({ value: v }), error = (e) => ({ error: e })
const issues = (...xs) => ({ issues: xs })
const DRAFT_TEXT = '## S1\nfriday\n'
const DRAFT_ANSWERS = () => [value(DRAFT_TEXT), value(''), value(null), value(undefined), value(0), value({}), value(new String(DRAFT_TEXT)), error('plain'), error('value')]
const FIXED_ANSWERS = () => [value(issues()), value(issues('x')), value(issues('x', 'y')), value(issues(1, null, undefined, {})), value({ issues: 'ab' }), value({ issues: new Set(['x']) }),
  value({ issues: null }), value({}), value(null), value(undefined), value(issues(SYMBOL_VALUE)), value({ issues: { map: () => ['custom'] } }), value({ issues: ['x'], extra: 1 }), error('plain'), error('value')]
const DIRS = ['ep62', '', '.', '/', 'a/b/c', 'a/b/', '/srv/podcast/ep62', '../ep62', 'ep62/..', 'a//b', 'ep62/', 'pod/ ', 'pod/\t', undefined, null, 5, {}, SYMBOL_VALUE]
export function nearMissResults() {
  const out = []
  const push = (input, rule) => out.push([{ contract: { episode: 62 }, episodeDir: 'pod/ep62', draft: value(DRAFT_TEXT), fixed: value(issues('x')), ...input }, rule])
  const seen = new Set()
  const once = (rule, make) => (v, how) => { const key = `${rule}|${v}`; if (seen.has(key)) return; seen.add(key); push(make(v), `${rule}-${how}`) }
  // The episode directory "pod/ep62": every general family character inserted or substituted at every position,
  // lookalikes, deletions; the directory handed to the fixed-unit check shows how it was derived.
  variants('pod/ep62', once('dir', (v) => ({ episodeDir: v })))
  // Every general family character as an issue alone and inside text: the prefix and how each issue is rendered.
  for (const ch of GENERAL) { push({ fixed: value(issues(ch)) }, 'issue-alone'); push({ fixed: value(issues(`a${ch}b`)) }, 'issue-inside') }
  // Shapes: what readDraft gives x what the fixed-unit check gives; directories; contracts.
  for (const draft of DRAFT_ANSWERS()) for (const fixed of FIXED_ANSWERS()) push({ draft, fixed }, 'shape-answers')
  for (const episodeDir of DIRS) push({ episodeDir }, 'shape-dir')
  for (const contract of [undefined, null, 0, 'x', {}, deepFreeze({ episode: 62, slotType: 'fri' }), Object.create(null), [62]]) push({ contract }, 'shape-contract')
  return out
}
const tag = (k, v) => v === undefined ? '\u0000undefined' : typeof v === 'bigint' ? `\u0000bigint:${v}` : typeof v === 'symbol' ? `\u0000symbol:${v.description}`
  : typeof v === 'number' && (!Number.isFinite(v) || Object.is(v, -0)) ? `\u0000number:${Object.is(v, -0) ? '-0' : v}` : typeof v === 'function' ? `\u0000function:${v}`
  : v instanceof String ? `\u0000String:${v.valueOf()}` : v instanceof Set ? { '\u0000Set': [...v] } : isObject(v) && Object.getPrototypeOf(v) === null ? { '\u0000nullproto': { ...v } }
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
