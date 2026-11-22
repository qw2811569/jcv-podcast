// Case decoding, call recording, near-miss inputs and digest for the recording checker's inspectLateStartVisibleAsOf, built
// from the artifact-path character families (Unicode properties over the BMP, Node 24.13.1, Unicode 17.0). Copied verbatim
// into lib.
import crypto from 'node:crypto'
import { types } from 'node:util'
import { NEAR_MISS_FAMILY_CHARS as F } from './recording-artifact-path.near-miss.mjs'

export const SYMBOL_VALUE = Symbol.for('recording-late-start-asof-value')
export const INJECTED_MESSAGE = 'recording-late-start-asof injected failure'
const isObject = (v) => v !== null && (typeof v === 'object' || typeof v === 'function')
const deepFreeze = (v) => { if (isObject(v) && !Object.isFrozen(v)) { Object.freeze(v); for (const k of Reflect.ownKeys(v)) deepFreeze(v[k]) } return v }
export const valueFromSpec = (spec) => 's' in spec ? spec.s : 'num' in spec ? spec.num : 'numstr' in spec ? Number(spec.numstr) : 'big' in spec ? BigInt(spec.big)
  : 'null' in spec ? null : 'undef' in spec ? undefined : 'bool' in spec ? spec.bool : 'sym' in spec ? SYMBOL_VALUE : 'strobj' in spec ? new String(spec.strobj)
  : 'arr' in spec ? spec.arr.map(valueFromSpec) : 'set' in spec ? new Set(spec.set.map(valueFromSpec)) : 'frozen' in spec ? deepFreeze(valueFromSpec(spec.frozen))
  : 'json' in spec ? JSON.stringify(valueFromSpec(spec.json))
  : 'obj' in spec ? Object.fromEntries(Object.entries(spec.obj).map(([k, v]) => [k, valueFromSpec(v)])) : (() => { throw Error('bad spec') })()
// A case is the contract and the episode folder (value specs) plus one answer for each of the twelve dependencies, each
// called at most once: exists (the late-start intake file; any other file is not there), read (reading it), uses (the
// Wednesday projection test), resolve (the projection), speech (the first segment's visible text), wedSpeech (the
// Wednesday speech check), breadth (the air-date breadth test), excludes (the speech excludes the air date), scope (the
// breadth scope check), pack (the air-date pack check), forms (the as-of speech forms), asOf (the speech says the as-of).
// Every answer is { value: spec } (returned) or { error: 'plain' | 'value' | 'null', message? } (an Error with that
// message, default the injected one; a thrown non-Error value; a thrown null). `{ json: spec }` is the JSON text of a value.
const DEPS = ['exists', 'read', 'uses', 'resolve', 'speech', 'wedSpeech', 'breadth', 'excludes', 'scope', 'pack', 'forms', 'asOf']
const answerFromSpec = (a) => 'value' in a ? { value: valueFromSpec(a.value) } : { ...a }
export const inputFromSpec = (spec) => ({ contract: valueFromSpec(spec.contract), episodeDir: valueFromSpec(spec.episodeDir), ...Object.fromEntries(DEPS.map((d) => [d, answerFromSpec(spec[d])])) })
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
// Inputs are checked before and after the call at every depth (the contract holds its registry; answers may be objects and
// arrays): prototype, extensibility, own keys, attributes, values by identity, Set contents, and a prototype that is not a
// built-in one is checked the same way (an inherited property is part of the input too).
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
// The shape of an options object handed to a dependency: prototype, extensibility, own keys in order and full property
// descriptors (values by type tag).
const shapeOf = (o) => isObject(o) ? { plainObject: Object.getPrototypeOf(o) === Object.prototype, extensible: Object.isExtensible(o), keys: Reflect.ownKeys(o).map(String),
  descriptors: Reflect.ownKeys(o).map((k) => { const d = Object.getOwnPropertyDescriptor(o, k)
    return { value: 'value' in d ? tagValue(d.value) : '\u0000accessor', writable: d.writable, enumerable: d.enumerable, configurable: d.configurable } }) } : { value: tagValue(o) }
// The call goes through twelve fresh recording dependencies. Every call is recorded: its this value, how many arguments and
// each argument (by type tag, options objects by shape), and whether arguments are the very values the function was given
// or got back: the contract and the episode folder; the air date read from the contract; the file asked about; the speech
// the speech dependency returned; the projection; the claim lines the scope check returned. Options objects handed over are
// kept and must look the same after the call. The returned list is matched by identity against what the Wednesday speech
// check returned, and each element against the items the pack check returned. Errors thrown by the dependencies are kept so
// a throw of the function can be matched to them by identity. Everything handed back is an input too and must not change.
const makeError = (a) => a.error === 'plain' ? Error(a.message ?? INJECTED_MESSAGE) : a.error === 'null' ? null : INJECTED_MESSAGE
const own = (o, k) => isObject(o) && Object.prototype.hasOwnProperty.call(o, k) ? o[k] : undefined
// The items a spread of a list yields, for the lists the cases use (array, Set, string); otherwise null.
const listItems = (x) => x instanceof Set || typeof x === 'string' ? [...x] : Array.isArray(x) ? x : null
const NONE = Symbol('none')
const LATE_START = 'editorial-intake.late-start.json'
export function callResult(fn, input) {
  const watched = [input.contract, input.episodeDir, ...DEPS.map((d) => input[d]).filter((a) => 'value' in a).map((a) => a.value)]
  const before = watched.map((v) => deepState(v))
  const calls = [], thrownByDeps = [], handedToDeps = []
  const got = Object.fromEntries(DEPS.map((d) => [d, NONE]))
  const answer = (d) => { const a = input[d]; if ('value' in a) { got[d] = a.value; return a.value } const err = makeError(a); thrownByDeps.push(err); throw err }
  const airDate = own(own(input.contract, 'registry'), 'air_date')
  let fileAsked = NONE
  const same = (x, y) => y !== NONE && Object.is(x, y)
  const base = (dep, self, args) => ({ dep, self: tagValue(self), argCount: args.length })
  const deps = {
    exists: function (...args) { calls.push({ ...base('exists', this, args), args: args.map(tagValue) }); fileAsked = args[0]
      return typeof args[0] === 'string' && args[0].split('/').pop() === LATE_START ? answer('exists') : false },
    read: function (...args) { calls.push({ ...base('read', this, args), args: args.map(tagValue), sameFile: same(args[0], fileAsked) }); return answer('read') },
    uses: function (...args) { calls.push({ ...base('uses', this, args), sameContract: Object.is(args[0], input.contract), rest: args.slice(1).map(tagValue) }); return answer('uses') },
    resolve: function (...args) { const o = args[0]; calls.push({ ...base('resolve', this, args), options: shapeOf(o), sameContract: Object.is(own(o, 'contract'), input.contract), rest: args.slice(1).map(tagValue) })
      handedToDeps.push([o, deepState(o)]); return answer('resolve') },
    speech: function (...args) { calls.push({ ...base('speech', this, args), sameContract: Object.is(args[0], input.contract), sameDir: Object.is(args[1], input.episodeDir), rest: args.slice(2).map(tagValue) }); return answer('speech') },
    wedSpeech: function (...args) { const o = args[0]; calls.push({ ...base('wedSpeech', this, args), options: shapeOf(o), sameSpeech: same(own(o, 'speech'), got.speech), sameProjection: same(own(o, 'projection'), got.resolve), rest: args.slice(1).map(tagValue) })
      handedToDeps.push([o, deepState(o)]); return answer('wedSpeech') },
    breadth: function (...args) { calls.push({ ...base('breadth', this, args), sameContract: Object.is(args[0], input.contract), sameDir: Object.is(args[1], input.episodeDir), rest: args.slice(2).map(tagValue) }); return answer('breadth') },
    excludes: function (...args) { const o = args[2]; calls.push({ ...base('excludes', this, args), sameSpeech: same(args[0], got.speech), sameAirDate: Object.is(args[1], airDate), airDate: tagValue(args[1]), options: shapeOf(o), rest: args.slice(3).map(tagValue) })
      handedToDeps.push([o, deepState(o)]); return answer('excludes') },
    scope: function (...args) { calls.push({ ...base('scope', this, args), sameSpeech: same(args[0], got.speech), sameAirDate: Object.is(args[1], airDate), args: args.map((a, i) => (i === 0 ? null : tagValue(a))) }); return answer('scope') },
    pack: function (...args) { calls.push({ ...base('pack', this, args), sameContract: Object.is(args[0], input.contract), sameDir: Object.is(args[1], input.episodeDir), sameClaimLines: same(args[2], got.scope === NONE ? NONE : own(got.scope, 'claimLines')), rest: args.slice(3).map(tagValue) })
      return answer('pack') },
    forms: function (...args) { calls.push({ ...base('forms', this, args), args: args.map(tagValue) }); return answer('forms') },
    asOf: function (...args) { calls.push({ ...base('asOf', this, args), sameSpeech: same(args[0], got.speech), args: args.map((a, i) => (i === 0 ? null : tagValue(a))) }); return answer('asOf') },
  }
  let threw = false, returned, thrown
  try { returned = fn(input.contract, input.episodeDir, deps.exists, deps.read, deps.uses, deps.resolve, deps.speech, deps.wedSpeech, deps.breadth, deps.excludes, deps.scope, deps.pack, deps.forms, deps.asOf) } catch (err) { threw = true; thrown = err }
  const injectedIndex = threw ? thrownByDeps.findIndex((e) => Object.is(e, thrown)) : -1
  const packItems = got.pack === NONE ? null : listItems(got.pack)
  const fromPack = (v) => { try { return [...v].map((e) => packItems === null ? null : packItems.findIndex((item) => Object.is(item, e))) } catch { return null } }
  const outcome = !threw ? { returned: encodeReturned(returned), returnedIsWedSpeechResult: same(returned, got.wedSpeech), returnedFromPack: fromPack(returned) }
    : injectedIndex !== -1 ? { throws: 'injected' } : thrownEncoding(thrown)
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
const value = (v) => ({ value: v }), error = (e, message) => ({ error: e, ...(message === undefined ? {} : { message }) })
const AIR = '2026-10-09', PRICE = '2026-10-08', GAP = 'air_date_market_session_intentionally_excluded'
const CONTRACT = (over = {}) => ({ episode: 62, episodeArg: 'ep62', slotType: 'fri', registry: { air_date: AIR }, ...over })
const INTAKE = (over = {}) => ({ gap_labels: [{ id: 'other' }, { id: GAP }], data_cutoff: { price_as_of: PRICE }, ...over })
const SCOPE = (over = {}) => ({ explicitOptIn: true, frozenScope: true, broadClaim: false, claimLines: ['line'], ...over })
// The base case is a late-start Friday on the old path, no breadth claim: the as-of is not said and the air date is not
// excluded, so both issues are pushed.
const BASE = () => ({ contract: CONTRACT(), episodeDir: '/w/ep62', exists: value(true), read: value(JSON.stringify(INTAKE())), uses: value(false), resolve: value({ kind: 'projection' }),
  speech: value('speech'), wedSpeech: value(['wed issue']), breadth: value(false), excludes: value(false), scope: value(SCOPE()), pack: value(['pack issue']), forms: value([PRICE, '10/8']), asOf: value(false) })
const TRUTHY = () => [value(true), value(false), value('yes'), value(0), value(''), value(null), value(undefined), value({}), error('plain'), error('value')]
export function nearMissResults() {
  const out = []
  const push = (input, rule) => out.push([{ ...BASE(), ...input }, rule])
  const seen = new Set()
  const once = (rule, make) => (v, how) => { const key = `${rule}|${v}`; if (seen.has(key)) return; seen.add(key); push(make(v), `${rule}-${how}`) }
  // The intake's price as-of "2026-10-08" (tested against the date pattern, cut to ten characters, handed on, shown in the
  // message): every general family character inserted or substituted at every position, lookalikes (decimal digits of every
  // script at the digit positions), deletions.
  variants(PRICE, once('asof', (v) => ({ read: value(JSON.stringify(INTAKE({ data_cutoff: { price_as_of: v } }))) })))
  // The registry air date "2026-10-09" (handed on, shown in the message): the same rules.
  variants(AIR, once('air', (v) => ({ contract: CONTRACT({ registry: { air_date: v } }) })))
  // The second as-of speech form "10/8" (shown in the message): the same rules.
  variants('10/8', once('form', (v) => ({ forms: value([PRICE, v]) })))
  // The same two dates on the breadth path with every breadth issue raised (no opt-in, no frozen scope, broad claim, the air
  // date excluded), so each of the four messages that carry a date shows them: the same rules.
  const ALL_BAD = { breadth: value(true), scope: value(SCOPE({ explicitOptIn: false, frozenScope: false, broadClaim: true })), excludes: value(true) }
  variants(PRICE, once('asofbreadth', (v) => ({ ...ALL_BAD, read: value(JSON.stringify(INTAKE({ data_cutoff: { price_as_of: v } }))) })))
  variants(AIR, once('airbreadth', (v) => ({ ...ALL_BAD, contract: CONTRACT({ registry: { air_date: v } }) })))
  // Shapes: episodes; the projection path's answers; the intake file and its content; the speech; the breadth path's scope,
  // exclusion and pack answers; the old path's forms and as-of answers; the gap label; contracts and folders.
  for (const episode of [49, 50, 51, '62', '49', NaN, undefined, null, 49n, SYMBOL_VALUE]) push({ contract: CONTRACT({ episode }) }, 'shape-episode')
  for (const uses of TRUTHY()) for (const speech of [value('speech'), value(null), value(undefined)]) push({ uses, speech }, 'shape-uses')
  for (const resolve of [value(null), value(undefined), error('plain')]) for (const wedSpeech of [value([]), value(['a', 'b']), value('ab'), value(null), error('value')]) push({ uses: value(true), resolve, wedSpeech }, 'shape-projection')
  for (const exists of TRUTHY()) push({ exists }, 'shape-exists')
  for (const read of [value('{'), value(''), value('null'), value('[]'), value(5), value(null), error('plain'), error('value'), error('null'), value(JSON.stringify(INTAKE({ gap_labels: null }))),
    value(JSON.stringify(INTAKE({ gap_labels: [] }))), value(JSON.stringify(INTAKE({ gap_labels: [null, { id: GAP }] }))), value(JSON.stringify(INTAKE({ gap_labels: [GAP] }))),
    value(JSON.stringify(INTAKE({ gap_labels: [{ id: GAP.toUpperCase() }] }))), value(JSON.stringify(INTAKE({ gap_labels: [{ id: GAP + ' ' }] }))), value(JSON.stringify(INTAKE({ gap_labels: { 0: { id: GAP }, length: 1 } }))),
    value(JSON.stringify(INTAKE({ data_cutoff: null }))), value(JSON.stringify(INTAKE({ data_cutoff: {} }))), value(JSON.stringify(INTAKE({ data_cutoff: { price_as_of: 20261008 } }))),
    value(JSON.stringify(INTAKE({ data_cutoff: { price_as_of: '2026-10-08T15:00:00+08:00' } }))), value(JSON.stringify(INTAKE({ data_cutoff: { price_as_of: '2026-10-08 ' } })))]) push({ read }, 'shape-read')
  for (const speech of [value(null), value(undefined), value(''), value(5), error('plain')]) push({ speech }, 'shape-speech')
  for (const optIn of [true, false, 'yes', 0]) for (const frozen of [true, false]) for (const broad of [true, false]) for (const excludes of [value(true), value(false)])
    push({ breadth: value(true), scope: value(SCOPE({ explicitOptIn: optIn, frozenScope: frozen, broadClaim: broad })), excludes }, 'shape-scope')
  for (const scope of [value(null), value({}), value(SCOPE({ claimLines: undefined })), error('plain')]) for (const pack of [value([]), value(['p1', 'p2']), value(new Set(['p'])), value(null), error('value')])
    push({ breadth: value(true), scope, pack }, 'shape-pack')
  for (const breadth of TRUTHY()) push({ breadth }, 'shape-breadth')
  for (const excludes of TRUTHY()) for (const asOf of TRUTHY()) push({ excludes, asOf }, 'shape-old')
  for (const forms of [value([]), value([PRICE]), value('ab'), value(null), value({ 1: 'x' }), error('plain')]) push({ forms }, 'shape-forms')
  for (const contract of [undefined, null, {}, { episode: 62 }, CONTRACT({ registry: null }), CONTRACT({ registry: {} }), deepFreeze(CONTRACT()), CONTRACT({ extra: 1 })]) push({ contract }, 'shape-contract')
  for (const episodeDir of ['/w/ep62/', 'ep62', '', 5, undefined]) for (const uses of [value(false), value(true)]) push({ episodeDir, uses }, 'shape-dir')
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
    const key = `${rule.split('-')[0]}:${'returned' in r ? (r.returned?.array ? `issues${r.returned.array.length}` : 'other') : r.throws}`
    counts[key] = (counts[key] || 0) + 1
    hash.update(JSON.stringify(r) + '\n')
  }
  return { sha256: hash.digest('hex'), counts }
}
