// Case decoding, call recording, near-miss inputs and digest for the recording checker's inspectForwardValuationClaims, built from the
// artifact-path character families (Unicode properties over the BMP, Node 24.13.1, Unicode 17.0). Copied verbatim into lib.
import crypto from 'node:crypto'
import { types } from 'node:util'
import { NEAR_MISS_FAMILY_CHARS as F } from './recording-artifact-path.near-miss.mjs'

export const SYMBOL_VALUE = Symbol.for('recording-valuation-claims-value')
export const INJECTED_MESSAGE = 'recording-valuation-claims injected failure'
const isObject = (v) => v !== null && (typeof v === 'object' || typeof v === 'function')
const deepFreeze = (v) => { if (isObject(v) && !Object.isFrozen(v)) { Object.freeze(v); for (const k of Reflect.ownKeys(v)) deepFreeze(v[k]) } return v }
export const valueFromSpec = (spec) => 's' in spec ? spec.s : 'num' in spec ? spec.num : 'numstr' in spec ? Number(spec.numstr) : 'big' in spec ? BigInt(spec.big)
  : 'null' in spec ? null : 'undef' in spec ? undefined : 'bool' in spec ? spec.bool : 'sym' in spec ? SYMBOL_VALUE
  : 'strobj' in spec ? new String(spec.strobj) : 'valueof' in spec ? { valueOf: () => spec.valueof, ...('tostr' in spec ? { toString: () => spec.tostr } : {}) } : 'tostr' in spec ? { toString: () => spec.tostr }
  : 'arr' in spec ? spec.arr.map(valueFromSpec) : 'set' in spec ? new Set(spec.set.map(valueFromSpec)) : 'frozen' in spec ? deepFreeze(valueFromSpec(spec.frozen))
  : 'obj' in spec ? Object.fromEntries(Object.entries(spec.obj).map(([k, v]) => [k, valueFromSpec(v)])) : (() => { throw Error('bad spec') })()
// A case is { contract, episodeDir } value specs plus what reading each file does: `files` maps a file name (the last path
// segment asked for) to { text: spec } (returned as is) or { error: 'enoent' | 'plain' | 'value' } (an Error with code
// ENOENT, an Error without a code, or a thrown non-Error value); any other file gets `fallback` (ENOENT unless given).
export const inputFromSpec = (spec) => ({ contract: valueFromSpec(spec.contract), episodeDir: valueFromSpec(spec.episodeDir),
  files: Object.fromEntries(Object.entries(spec.files ?? {}).map(([k, v]) => [k, 'text' in v ? { text: valueFromSpec(v.text) } : { error: v.error }])), fallback: spec.fallback ?? { error: 'enoent' } })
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
// The call goes through a fresh file reader that records every call: its this value and all of its arguments; it answers by
// the last path segment asked for, returning the given value or throwing a fresh error of the given kind. Thrown errors
// of the reader are kept so that a throw of the function can be matched to them by identity. The call is made first
// and encoded afterwards, so an encoding problem can never pass for a throw.
const makeError = (kind) => kind === 'enoent' ? Object.assign(Error(INJECTED_MESSAGE + ': ENOENT'), { code: 'ENOENT' }) : kind === 'plain' ? Error(INJECTED_MESSAGE) : INJECTED_MESSAGE
export function callResult(fn, input) {
  // Values the reader hands back are inputs too: an object returned as a file's content must not be changed by the call.
  const watched = [input.contract, input.episodeDir, ...[...Object.values(input.files), input.fallback].filter((a) => isObject(a) && 'text' in a).map((a) => a.text)]
  const before = watched.map((v) => deepState(v))
  const calls = [], thrownByReader = []
  const readFile = function (...args) {
    calls.push({ self: tagValue(this), args: args.map(tagValue) })
    const name = typeof args[0] === 'string' ? args[0].split('/').pop() : null
    const answer = name !== null && Object.hasOwn(input.files, name) ? input.files[name] : input.fallback
    if ('text' in answer) return answer.text
    const err = makeError(answer.error)
    thrownByReader.push(err)
    throw err
  }
  let threw = false, returned, thrown
  try { returned = fn(input.contract, input.episodeDir, readFile) } catch (err) { threw = true; thrown = err }
  const injectedIndex = threw ? thrownByReader.findIndex((e) => e === thrown) : -1
  const outcome = !threw ? { returned: encodeReturned(returned) } : injectedIndex !== -1 ? { throws: 'injected', call: injectedIndex } : thrownEncoding(thrown)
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
const DRAFT = 'draft.md', BRIEF = 'audience-brief.json'
const D = { claim: '\u53f0\u7a4d\u96fb\u5408\u7406\u50f9 1200 \u5143\n', plain: '\u4eca\u5929\u5929\u6c23\u5f88\u597d\n', target: '\u76ee\u6a19\u50f9\u8981\u770b\u672a\u4f86\u7372\u5229\n', two: '\u5408\u7406\u50f9\u8207\u76ee\u6a19\u50f9\n', negated: '\u9019\u4e0d\u662f\u5408\u7406\u50f9\n' }
const B = { none: '{}', applies: '{"conditional_topics":{"valuation":{"applies":true}}}', emptySubjects: '{"conditional_topics":{"valuation":{"applies":true,"method_by_subject":[]}}}',
  notApplies: '{"conditional_topics":{"valuation":{"applies":false}}}' }
const text = (t) => ({ text: t }), error = (e) => ({ error: e })
const files = (draft, brief) => ({ [DRAFT]: draft, [BRIEF]: brief })
const BRIEF_WHOLE = ['null', '[]', '"x"', '1', 'true', '{', '', ' {} ', '{}\n', '{"conditional_topics":null}', '{"conditional_topics":{}}', '{"conditional_topics":{"valuation":null}}',
  '{"conditional_topics":{"valuation":{"applies":"true"}}}', '{"conditional_topics":{"valuation":{"applies":1}}}', '{"conditional_topics":{"valuation":{"applies":true,"method_by_subject":{}}}}',
  '{"conditional_topics":{"valuation":{"applies":true,"method_by_subject":[null]}}}', '{"Conditional_topics":{"valuation":{"applies":true}}}', '{"conditional_topics":[{"valuation":{"applies":true}}]}',
  '\ufeff{}', '{"a":1,"a":2}', '{"conditional_topics":{"valuation":{"applies":true}}} x']
const EPISODES = () => [-1, 0, -0, 60, 60.5, 60.999, 61, 61.0001, 62, Infinity, NaN, '61', '60', '061', '6.1e1', ' 60', '', 'abc', '\uff16\uff11', 60n, 61n, true, null, undefined,
  { valueOf: () => 60 }, { valueOf: () => 61 }, { valueOf: () => 60n }, [60], [61], new Number(60), SYMBOL_VALUE]
export function nearMissResults() {
  const out = []
  const push = (input, rule) => out.push([input, rule])
  const seen = new Set()
  const once = (rule, make) => (v, how) => { const key = `${rule}|${v}`; if (seen.has(key)) return; seen.add(key); push(make(v), `${rule}-${how}`) }
  // The episode number as a string around "61": every general family character inserted or substituted at every position,
  // lookalikes (decimal digits of every script at the digit positions), deletions; the draft talks about a fair price.
  variants('61', once('episode', (v) => ({ contract: { episode: v }, episodeDir: 'ep62', files: files(text(D.claim), text(B.none)) })))
  // The whole draft "\u5408\u7406\u50f9" (a fair-price signal): the same rules; what reaches the valuation check shows in the issues.
  variants('\u5408\u7406\u50f9', once('draft', (v) => ({ contract: { episode: 62 }, episodeDir: 'ep62', files: files(text(v), text(B.none)) })))
  // The brief JSON "{}": the same rules (most variants are not JSON, so reading must give up), plus whole variants.
  variants('{}', once('brief', (v) => ({ contract: { episode: 62 }, episodeDir: 'ep62', files: files(text(D.claim), text(v)) })))
  for (const v of BRIEF_WHOLE) once('brief', (w) => ({ contract: { episode: 62 }, episodeDir: 'ep62', files: files(text(D.claim), text(w)) }))(v, 'whole')
  // Shapes: what reading the draft gives x what reading the brief gives; episode values; contracts; directories.
  const draftAnswers = () => [...Object.values(D).map(text), text(''), text(5), text(null), text({}), text({ toString: () => D.claim }), text('\uff30\uff25 20 \u500d \u2248 1000 \u5143\n'), error('enoent'), error('plain'), error('value')]
  const briefAnswers = () => [...Object.values(B).map(text), text('null'), text('[]'), text('{'), text(''), text(5), text(null), text({}), error('enoent'), error('plain'), error('value')]
  for (const d of draftAnswers()) for (const b of briefAnswers()) push({ contract: { episode: 62 }, episodeDir: 'ep62', files: files(d, b) }, 'shape-answers')
  for (const episode of EPISODES()) for (const draft of [D.claim, D.plain]) push({ contract: { episode }, episodeDir: 'ep62', files: files(text(draft), text(B.none)) }, 'shape-episode')
  for (const contract of [undefined, null, 0, 'x', {}, { episode: undefined }, deepFreeze({ episode: 62 }), Object.create(null), new String('62'), [62]])
    push({ contract, episodeDir: 'ep62', files: files(text(D.claim), text(B.none)) }, 'shape-contract')
  for (const episodeDir of ['ep62', '', '.', 'ep62/', '../ep62', 'a//b', '/srv/podcast/ep62', undefined, null, 5, {}, ['ep62'], new String('ep62'), SYMBOL_VALUE])
    push({ contract: { episode: 62 }, episodeDir, files: files(text(D.claim), text(B.none)) }, 'shape-dir')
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
