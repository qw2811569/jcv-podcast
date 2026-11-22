// Case decoding, call recording, near-miss inputs and digest for the recording checker's commandsForAuthoring, built from the
// artifact-path character families (Unicode properties over the BMP, Node 24.13.1, Unicode 17.0). Copied verbatim into lib.
import crypto from 'node:crypto'
import { types } from 'node:util'
import { NEAR_MISS_FAMILY_CHARS as F } from './recording-artifact-path.near-miss.mjs'

export const SYMBOL_VALUE = Symbol.for('recording-authoring-commands-value')
export const INJECTED_MESSAGE = 'recording-authoring-commands injected failure'
const isObject = (v) => v !== null && (typeof v === 'object' || typeof v === 'function')
const deepFreeze = (v) => { if (isObject(v) && !Object.isFrozen(v)) { Object.freeze(v); for (const k of Reflect.ownKeys(v)) deepFreeze(v[k]) } return v }
export const valueFromSpec = (spec) => 's' in spec ? spec.s : 'num' in spec ? spec.num : 'numstr' in spec ? Number(spec.numstr) : 'big' in spec ? BigInt(spec.big)
  : 'null' in spec ? null : 'undef' in spec ? undefined : 'bool' in spec ? spec.bool : 'sym' in spec ? SYMBOL_VALUE : 'strobj' in spec ? new String(spec.strobj)
  : 'arr' in spec ? spec.arr.map(valueFromSpec) : 'set' in spec ? new Set(spec.set.map(valueFromSpec)) : 'frozen' in spec ? deepFreeze(valueFromSpec(spec.frozen))
  : 'obj' in spec ? Object.fromEntries(Object.entries(spec.obj).map(([k, v]) => [k, valueFromSpec(v)]))
  : 'inherit' in spec ? Object.assign(Object.create(valueFromSpec(spec.inherit.proto)), valueFromSpec(spec.inherit.own)) : (() => { throw Error('bad spec') })()
// A case is the argument object (a value spec) plus what the five dependencies do. `exists` answers by the last path segment
// asked about: `preclose` for editorial-intake.preclose.json, `lateStart` for editorial-intake.late-start.json, anything else
// false. `uses` (the Wednesday projection test) answers call by call from its list (past the end: false). `resolve` (the
// projection), `commands` (the projection's command list) and `breadth` (the air-date breadth test) give one answer each.
// Every answer is { value: spec } (returned) or { error: 'plain' | 'value' | 'null', message? } (an Error with that message,
// default the injected one; a thrown non-Error value; a thrown null).
const answerFromSpec = (a) => 'value' in a ? { value: valueFromSpec(a.value) } : { ...a }
export const inputFromSpec = (spec) => ({ arg: valueFromSpec(spec.arg), exists: { preclose: answerFromSpec(spec.exists.preclose), lateStart: answerFromSpec(spec.exists.lateStart) },
  uses: spec.uses.map(answerFromSpec), resolve: answerFromSpec(spec.resolve), commands: answerFromSpec(spec.commands), breadth: answerFromSpec(spec.breadth) })
const tagValue = (v) => v === undefined ? '\u0000undefined' : typeof v === 'symbol' ? '\u0000symbol' : typeof v === 'bigint' ? `\u0000bigint:${v}`
  : typeof v === 'number' && (!Number.isFinite(v) || Object.is(v, -0)) ? `\u0000number:${Object.is(v, -0) ? '-0' : v}`
  : isObject(v) ? `\u0000${typeof v}:${Object.prototype.toString.call(v)}` : v
// A command is recorded with its contents: arrays element by element (nested arrays too), anything else by type tag.
const deepTag = (v, depth = 0) => Array.isArray(v) && depth < 4 ? v.map((x) => deepTag(x, depth + 1)) : tagValue(v)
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
// The command list is recorded the way the caller uses it (iterated with for...of: what the iteration yields, or what it
// throws, kept apart from a throw of the function itself), each command with its contents, and also as an array with its
// prototype, its own keys and whether it is a Proxy, so any other shape shows.
const encodeReturned = (v) => {
  let items, threw = false, error
  try { items = [...v] } catch (err) { threw = true; error = err }
  return { iterated: threw ? thrownEncoding(error) : items.map((x) => deepTag(x)),
    ...(Array.isArray(v) ? { arrayProto: Object.getPrototypeOf(v) === Array.prototype, ownKeys: Reflect.ownKeys(v).map(String), proxy: types.isProxy(v),
      commandProtos: v.map((c) => isObject(c) ? (Array.isArray(c) ? Object.getPrototypeOf(c) === Array.prototype : 'not-array') : 'primitive') } : { value: tagValue(v) }) }
}
// Inputs are checked before and after the call at every depth (the argument object holds the contract; the projection and
// its command list are objects and arrays): prototype, extensibility, own keys, attributes, values by identity, Set contents,
// and a prototype that is not a built-in one is checked the same way (an inherited property is part of the input too).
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
// The call goes through five fresh recording dependencies. Every call is recorded: its this value, how many arguments and
// each argument (by type tag), and whether the arguments are the very values the function was given or got back: the
// contract, episode folder and podcast folder from the argument object; the projection the projection call returned.
// Options objects handed to the projection call and to the command list call are recorded by shape and kept, and must look
// the same after the call as when handed over. Each returned command is also matched by identity against the items of the
// projection's command list. Errors thrown by the dependencies are kept so a throw of the function can be matched to them by
// identity. Everything handed back is an input too and must not be changed by the call.
const makeError = (a) => a.error === 'plain' ? Error(a.message ?? INJECTED_MESSAGE) : a.error === 'null' ? null : INJECTED_MESSAGE
const own = (o, k) => isObject(o) && Object.prototype.hasOwnProperty.call(o, k) ? o[k] : undefined
const listItems = (x) => x instanceof Set || typeof x === 'string' ? [...x] : Array.isArray(x) ? x : null
const PRECLOSE = 'editorial-intake.preclose.json', LATE_START = 'editorial-intake.late-start.json'
export function callResult(fn, input) {
  const answers = [input.exists.preclose, input.exists.lateStart, ...input.uses, input.resolve, input.commands, input.breadth]
  const watched = [input.arg, ...answers.filter((a) => 'value' in a).map((a) => a.value)]
  const before = watched.map((v) => deepState(v))
  const calls = [], thrownByDeps = [], handedToDeps = []
  const arg = input.arg, contract = own(arg, 'contract')
  const answer = (a) => { if ('value' in a) return a.value; const err = makeError(a); thrownByDeps.push(err); throw err }
  let usesCount = 0, projection = Symbol('none')
  const commandItems = listItems('value' in input.commands ? input.commands.value : undefined)
  const exists = function (...args) {
    calls.push({ dep: 'exists', self: tagValue(this), args: args.map(tagValue) })
    const name = typeof args[0] === 'string' ? args[0].split('/').pop() : null
    return name === PRECLOSE ? answer(input.exists.preclose) : name === LATE_START ? answer(input.exists.lateStart) : false
  }
  const usesWednesdayMarketProjection = function (...args) {
    calls.push({ dep: 'usesWednesdayMarketProjection', self: tagValue(this), argCount: args.length, sameContract: Object.is(args[0], contract), rest: args.slice(1).map(tagValue) })
    const n = usesCount++
    return answer(n < input.uses.length ? input.uses[n] : { value: false })
  }
  const resolveWednesdayMarketProjection = function (...args) {
    const o = args[0]
    calls.push({ dep: 'resolveWednesdayMarketProjection', self: tagValue(this), argCount: args.length, options: shapeOf(o), sameContract: Object.is(own(o, 'contract'), contract),
      samePodcastDir: Object.is(own(o, 'podcastDir'), own(arg, 'podcastDir')), rest: args.slice(1).map(tagValue) })
    handedToDeps.push([o, deepState(o)])
    projection = answer(input.resolve)
    return projection
  }
  const wednesdayProjectionCommands = function (...args) {
    const o = args[0]
    calls.push({ dep: 'wednesdayProjectionCommands', self: tagValue(this), argCount: args.length, options: shapeOf(o), samePodcastDir: Object.is(own(o, 'podcastDir'), own(arg, 'podcastDir')),
      sameProjection: Object.is(own(o, 'projection'), projection), rest: args.slice(1).map(tagValue) })
    handedToDeps.push([o, deepState(o)])
    return answer(input.commands)
  }
  const firstSegmentUsesAirDateBreadth = function (...args) {
    calls.push({ dep: 'firstSegmentUsesAirDateBreadth', self: tagValue(this), argCount: args.length, sameContract: Object.is(args[0], contract),
      sameDir: Object.is(args[1], own(arg, 'episodeDir')), rest: args.slice(2).map(tagValue) })
    return answer(input.breadth)
  }
  let threw = false, returned, thrown
  try { returned = fn(input.arg, exists, usesWednesdayMarketProjection, resolveWednesdayMarketProjection, wednesdayProjectionCommands, firstSegmentUsesAirDateBreadth) } catch (err) { threw = true; thrown = err }
  const injectedIndex = threw ? thrownByDeps.findIndex((e) => Object.is(e, thrown)) : -1
  const fromProjection = (v) => { try { return [...v].map((c) => commandItems === null ? null : commandItems.findIndex((item) => Object.is(item, c))) } catch { return null } }
  const outcome = !threw ? { returned: encodeReturned(returned), returnedFromProjection: fromProjection(returned) } : injectedIndex !== -1 ? { throws: 'injected' } : thrownEncoding(thrown)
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
const CONTRACT = (over = {}) => ({ episode: 62, episodeArg: 'ep62', slotType: 'fri', registry: { air_date: '2026-10-09' }, ...over })
const ARG = (over = {}, contractOver = {}) => ({ contract: CONTRACT(contractOver), episodeDir: '/w/ep62', podcastDir: '/w', ...over })
const PROJECTION = () => ({ kind: 'projection', marker: 1 })
const PCMDS = () => [['/w/tools/check-market-projection.mjs', '--episode', 'ep62'], ['/w/tools/check-sector-board.mjs']]
const EXISTS = () => [[value(false), value(false)], [value(true), value(false)], [value(false), value(true)], [value(true), value(true)], [value('yes'), value(0)], [value(0), value('')],
  [value(1), value(null)], [error('plain'), value(false)], [value(false), error('value')], [value(true), error('null')]]
const EPISODES = () => [49, 50, 50.5, 51, 52, 62, '62', '49', NaN, undefined, null, 49n, 51n, SYMBOL_VALUE, { valueOf: () => 51 }]
const SLOTS = () => ['fri', 'wed', 'mon', 'FRI', 'Wed', '', undefined, null, new String('fri'), ['wed']]
const COMMAND_LISTS = () => [value([]), value(PCMDS()), value(new Set(PCMDS())), value(null), value(undefined), value('ab'), value({}), value([[], 5]), error('plain'), error('value')]
const ANSWERS = () => [value(false), value(true), value('yes'), value(0), value(null), error('plain'), error('value')]
export function nearMissResults() {
  const out = []
  // The base case is a Friday with a preclose intake: preclose and postclose intake checks, lint, Friday events.
  const push = (input, rule) => out.push([{ arg: ARG(), exists: { preclose: value(true), lateStart: value(false) }, uses: [], resolve: value(PROJECTION()), commands: value(PCMDS()),
    breadth: value(false), ...input }, rule])
  const seen = new Set()
  const once = (rule, make) => (v, how) => { const key = `${rule}|${v}`; if (seen.has(key)) return; seen.add(key); push(make(v), `${rule}-${how}`) }
  // The episode argument "ep62" as it goes into three commands: every general family character inserted or substituted at
  // every position, lookalikes (decimal digits of every script at the digit positions), deletions.
  variants('ep62', once('episode', (v) => ({ arg: ARG({}, { episodeArg: v }) })))
  // The slot type "fri" (compared strictly, twice): the same rules.
  variants('fri', once('slot', (v) => ({ arg: ARG({}, { slotType: v }) })))
  // The episode folder "/w/ep62" (asked about twice, joined into the draft path): the same rules.
  variants('/w/ep62', once('dir', (v) => ({ arg: ARG({ episodeDir: v }) })))
  // The podcast folder "/w" (joined into every tool path, handed to the projection call): the same rules.
  variants('/w', once('podcast', (v) => ({ arg: ARG({ podcastDir: v }) })))
  // Shapes: intake files x episode numbers x slot types; the Wednesday projection test answers; the projection's command
  // lists; the breadth answers on a late start; argument objects; projection answers.
  for (const [preclose, lateStart] of EXISTS()) for (const episode of [49, 50, 51, 62]) for (const slotType of ['fri', 'wed']) push({ arg: ARG({}, { episode, slotType }), exists: { preclose, lateStart } }, 'shape-exists')
  for (const episode of EPISODES()) for (const slotType of SLOTS()) push({ arg: ARG({}, { episode, slotType }) }, 'shape-contract')
  for (const first of ANSWERS()) for (const second of ANSWERS()) push({ arg: ARG({}, { slotType: 'wed' }), uses: [first, second] }, 'shape-uses')
  for (const commands of COMMAND_LISTS()) push({ arg: ARG({}, { slotType: 'wed' }), uses: [value(true), value(true)], commands }, 'shape-commands')
  for (const breadth of ANSWERS()) for (const uses of [[value(false)], [value(true)]]) push({ arg: ARG({}, { slotType: 'wed' }), exists: { preclose: value(false), lateStart: value(true) }, uses, breadth }, 'shape-breadth')
  for (const resolve of [value(PROJECTION()), value(null), value(undefined), value(deepFreeze(PROJECTION())), error('plain'), error('value')]) for (const uses of [[], [value(true), value(true)]])
    push({ arg: ARG({}, { slotType: 'wed' }), resolve, uses }, 'shape-resolve')
  for (const arg of [undefined, null, {}, { contract: null, episodeDir: '/w/ep62', podcastDir: '/w' }, deepFreeze(ARG()), { ...ARG(), extra: 1 }, ARG({ episodeDir: 5 }), ARG({ podcastDir: undefined }),
    ARG({ episodeDir: '' }), ARG({ podcastDir: '' }), Object.assign(Object.create({ podcastDir: '/w' }), (({ podcastDir, ...rest }) => rest)(ARG()))]) push({ arg }, 'shape-arg')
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
    const key = `${rule.split('-')[0]}:${'returned' in r ? (Array.isArray(r.returned.iterated) ? `commands${r.returned.iterated.length}` : 'other') : r.throws}`
    counts[key] = (counts[key] || 0) + 1
    hash.update(JSON.stringify(r) + '\n')
  }
  return { sha256: hash.digest('hex'), counts }
}
