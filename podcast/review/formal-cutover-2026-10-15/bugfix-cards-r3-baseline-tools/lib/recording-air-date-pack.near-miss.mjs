// Case decoding, call recording, near-miss inputs and digest for the recording checker's inspectAirDateRecordingPack, built from the
// artifact-path character families (Unicode properties over the BMP, Node 24.13.1, Unicode 17.0). Copied verbatim into lib.
import crypto from 'node:crypto'
import { types } from 'node:util'
import { NEAR_MISS_FAMILY_CHARS as F } from './recording-artifact-path.near-miss.mjs'

export const SYMBOL_VALUE = Symbol.for('recording-air-date-pack-value')
export const INJECTED_MESSAGE = 'recording-air-date-pack injected failure'
const isObject = (v) => v !== null && (typeof v === 'object' || typeof v === 'function')
const deepFreeze = (v) => { if (isObject(v) && !Object.isFrozen(v)) { Object.freeze(v); for (const k of Reflect.ownKeys(v)) deepFreeze(v[k]) } return v }
export const valueFromSpec = (spec) => 's' in spec ? spec.s : 'num' in spec ? spec.num : 'numstr' in spec ? Number(spec.numstr) : 'big' in spec ? BigInt(spec.big)
  : 'null' in spec ? null : 'undef' in spec ? undefined : 'bool' in spec ? spec.bool : 'sym' in spec ? SYMBOL_VALUE
  : 'strobj' in spec ? new String(spec.strobj) : 'valueof' in spec ? { valueOf: () => spec.valueof, ...('tostr' in spec ? { toString: () => spec.tostr } : {}) } : 'tostr' in spec ? { toString: () => spec.tostr }
  : 'arr' in spec ? spec.arr.map(valueFromSpec) : 'set' in spec ? new Set(spec.set.map(valueFromSpec)) : 'frozen' in spec ? deepFreeze(valueFromSpec(spec.frozen))
  : 'obj' in spec ? Object.fromEntries(Object.entries(spec.obj).map(([k, v]) => [k, valueFromSpec(v)])) : (() => { throw Error('bad spec') })()
// A case is { contract, episodeDir, claimLines } value specs plus what the two file dependencies do for the pack file:
// `exists` is the value the existence check returns for it (spec), `read` is { text: spec } or { error: 'plain' | 'value' |
// 'null' } (an Error whose message is shown, a thrown non-Error value, or a thrown null). Any other file: not there.
export const inputFromSpec = (spec) => ({ contract: valueFromSpec(spec.contract), episodeDir: valueFromSpec(spec.episodeDir), claimLines: valueFromSpec(spec.claimLines),
  exists: valueFromSpec(spec.exists), read: 'text' in spec.read ? { text: valueFromSpec(spec.read.text) } : { error: spec.read.error } })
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
// Inputs are checked before and after the call at every depth (the contract holds its registry; the claim lines are an
// array; a Set of lines is also checked): prototype, extensibility, own keys, attributes, values by identity, Set contents.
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
// The call goes through a fresh existence check and a fresh file reader. Every call of either is recorded: its this value
// and all of its arguments; both answer by the last path segment asked about (only the pack file is there). Errors thrown
// by the reader are kept so that a throw of the function can be matched to them by identity. The inputs and every value
// the dependencies hand back must not be changed by the call.
const PACK = 'recording-market-pack.json'
const makeError = (kind) => kind === 'plain' ? Error(INJECTED_MESSAGE) : kind === 'null' ? null : INJECTED_MESSAGE
export function callResult(fn, input) {
  const watched = [input.contract, input.episodeDir, input.claimLines, input.exists, ...('text' in input.read ? [input.read.text] : [])]
  const before = watched.map((v) => deepState(v))
  const calls = [], thrownByDeps = []
  const named = (args) => typeof args[0] === 'string' ? args[0].split('/').pop() : null
  const exists = function (...args) {
    calls.push({ dep: 'exists', self: tagValue(this), args: args.map(tagValue) })
    return named(args) === PACK ? input.exists : false
  }
  const readFile = function (...args) {
    calls.push({ dep: 'readFile', self: tagValue(this), args: args.map(tagValue) })
    const answer = named(args) === PACK ? input.read : { error: 'plain' }
    if ('text' in answer) return answer.text
    const err = makeError(answer.error)
    thrownByDeps.push(err)
    throw err
  }
  let threw = false, returned, thrown
  try { returned = fn(input.contract, input.episodeDir, input.claimLines, exists, readFile) } catch (err) { threw = true; thrown = err }
  const injectedIndex = threw ? thrownByDeps.findIndex((e) => Object.is(e, thrown)) : -1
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
const AIR = '2026-10-09'
const CONTRACT = () => ({ episode: 62, registry: { air_date: AIR } })
const row = (market, advancing, universe, date = AIR) => ({ date, market, breadth: { advancing, universe_count: universe } })
// A field given as undefined stays undefined (so JSON.stringify leaves it out); only a field not given takes its default.
const packOf = (given = {}) => {
  const pick = (key, fallback) => (key in given ? given[key] : fallback)
  return { episode: pick('episode', 62), as_of: pick('asOf', AIR), extensions: { recording_freshness: { price_as_of: pick('priceAsOf', AIR) } },
    rows: pick('rows', [row('twse', 600, 1000), row('tpex', 504, 800)]) }
}
// 1104 of 1800 advancing = 61.333...%: "61.3%", "61%", "\u516d\u6210\u4e00".
const GOOD_LINE = '\u4eca\u5929\u4e0a\u6f32\u5bb6\u6578\u516d\u6210\u4e00'
const text = (v) => ({ text: v }), error = (e) => ({ error: e })
export function nearMissResults() {
  const out = []
  const push = (input, rule) => out.push([{ contract: CONTRACT(), episodeDir: 'ep62', claimLines: [GOOD_LINE], exists: true, read: text(JSON.stringify(packOf())), ...input }, rule])
  const seen = new Set()
  const once = (rule, make) => (v, how) => { const key = `${rule}|${v}`; if (seen.has(key)) return; seen.add(key); push(make(v), `${rule}-${how}`) }
  // The air date as written in the pack's as_of: every general family character inserted or substituted at every position,
  // lookalikes (decimal digits of every script at the digit positions), deletions.
  variants(AIR, once('asof', (v) => ({ read: text(JSON.stringify(packOf({ asOf: v }))) })))
  // The market name "twse" of the first row (a row of another market is dropped, so both markets must still be there).
  variants('twse', once('market', (v) => ({ read: text(JSON.stringify(packOf({ rows: [row(v, 600, 1000), row('tpex', 504, 800)] }))) })))
  // The spoken claim line: the same rules on the line that carries "\u516d\u6210\u4e00".
  variants(GOOD_LINE, once('claim', (v) => ({ claimLines: [v] })))
  // The percent written with digits: the same rules on "61.3%" inside a claim line.
  variants('61.3%', once('percent', (v) => ({ claimLines: [`\u4e0a\u6f32\u5bb6\u6578${v}`] })))
  // Shapes: pack field values; breadth numbers; rows; claim line lists; what the two dependencies give; contracts.
  const values = () => [62, '62', 62.0000001, 61, null, undefined, true, [62], { valueOf: () => 62 }]
  for (const episode of values()) push({ read: text(JSON.stringify(packOf({ episode }))) }, 'shape-episode')
  for (const v of [AIR, '2026-10-08', '2026/10/09', ' 2026-10-09', null, undefined, 20261009, [AIR]]) {
    push({ read: text(JSON.stringify(packOf({ asOf: v }))) }, 'shape-asof'); push({ read: text(JSON.stringify(packOf({ priceAsOf: v }))) }, 'shape-priceasof')
  }
  const nums = [600, '600', 600.5, -1, 0, null, undefined, 'x', 1001, 1e9, true, [600]]
  for (const a of nums) for (const u of [1000, '1000', 0, -5, null, 599, 1e9, 1000.5]) push({ read: text(JSON.stringify(packOf({ rows: [row('twse', a, u), row('tpex', 504, 800)] }))) }, 'shape-breadth')
  const rowSets = () => [[], [row('twse', 1, 2)], [row('tpex', 1, 2)], [row('twse', 1, 2), row('twse', 3, 4)], [row('twse', 1, 2), row('tpex', 1, 2), row('otc', 9, 9)],
    [row('twse', 1, 2), row('tpex', 1, 2, '2026-10-08')], [row('twse', 1, 2), row('tpex', 1, 2), row('tpex', 3, 4)], [null, row('twse', 1, 2), row('tpex', 1, 2)],
    [row('TWSE', 1, 2), row('tpex', 1, 2)], [{ date: AIR, market: 'twse' }, row('tpex', 1, 2)], [row('twse', 0, 2), row('tpex', 0, 2)], [row('twse', 2, 2), row('tpex', 2, 2)]]
  for (const rows of rowSets()) push({ read: text(JSON.stringify(packOf({ rows }))), claimLines: ['\u96f6\u6210', '0.0%', '100%', '50%', '\u4e94\u6210'] }, 'shape-rows')
  for (const rows of [null, {}, 'rows', 5]) push({ read: text(JSON.stringify({ ...packOf(), rows })) }, 'shape-rows')
  for (const claimLines of [[], [''], ['\u516d\u6210\u4e00', '\u4e94\u6210'], ['\u516d \u6210 \u4e00'], ['\uff16\uff11\uff0e\uff13\uff05'], ['61.33%'], ['61.4%'], ['\u516d\u6210'], ['\u4eca\u5929\n\u516d\u6210\u4e00'], [GOOD_LINE, GOOD_LINE]]) push({ claimLines }, 'shape-claims')
  for (const claimLines of [null, undefined, 'six', [61.3], [null], new Set([GOOD_LINE])]) push({ claimLines }, 'shape-claimvalue')
  for (const exists of [true, false, 1, 0, '', 'yes', null, undefined]) push({ exists }, 'shape-exists')
  for (const read of [text('{'), text(''), text('null'), text('[]'), text('5'), text('"x"'), text(5), text(null), text({}), error('plain'), error('value'), error('null')]) push({ read }, 'shape-read')
  for (const contract of [undefined, null, {}, { episode: 62 }, { episode: 62, registry: {} }, { episode: 62, registry: { air_date: '2026-10-08' } }, deepFreeze(CONTRACT()), { episode: '62', registry: { air_date: AIR } }])
    push({ contract }, 'shape-contract')
  for (const episodeDir of ['ep62', '', '/srv/podcast/ep62', 'ep62/', undefined, 5]) push({ episodeDir }, 'shape-dir')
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
