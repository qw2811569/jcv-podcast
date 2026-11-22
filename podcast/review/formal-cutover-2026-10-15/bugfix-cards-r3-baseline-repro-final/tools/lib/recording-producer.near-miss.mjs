// Case decoding, call recording, near-miss inputs and digest for the recording checker's inspectProducer, built from the
// artifact-path character families (Unicode properties over the BMP, Node 24.13.1, Unicode 17.0). Copied verbatim into lib.
import crypto from 'node:crypto'
import { types } from 'node:util'
import { NEAR_MISS_FAMILY_CHARS as F } from './recording-artifact-path.near-miss.mjs'

export const SYMBOL_VALUE = Symbol.for('recording-producer-value')
export const INJECTED_MESSAGE = 'recording-producer injected failure'
const isObject = (v) => v !== null && (typeof v === 'object' || typeof v === 'function')
const deepFreeze = (v) => { if (isObject(v) && !Object.isFrozen(v)) { Object.freeze(v); for (const k of Reflect.ownKeys(v)) deepFreeze(v[k]) } return v }
export const valueFromSpec = (spec) => 's' in spec ? spec.s : 'num' in spec ? spec.num : 'null' in spec ? null : 'undef' in spec ? undefined : 'bool' in spec ? spec.bool
  : 'sym' in spec ? SYMBOL_VALUE : 'strobj' in spec ? new String(spec.strobj) : 'arr' in spec ? spec.arr.map(valueFromSpec) : 'set' in spec ? new Set(spec.set.map(valueFromSpec))
  : 'frozen' in spec ? deepFreeze(valueFromSpec(spec.frozen)) : 'obj' in spec ? Object.fromEntries(Object.entries(spec.obj).map(([k, v]) => [k, valueFromSpec(v)]))
  : (() => { throw Error('bad spec') })()
// A case is the argument object (a value spec) plus what the four dependencies do. `safe` (the artifact-path check) and
// `json` (the producer JSON check) and `runs` (running a node tool) answer call by call from their lists; a call past the
// end of a list gets the default (safe: the string 'file-<n>', json: null, run: { ok: true }). `commands` is the single
// answer of the command list for the producer. Every answer is { value: spec } (returned) or { error: 'plain' | 'value' |
// 'null', message? } (an Error with that message, default the injected one; a thrown non-Error value; a thrown null).
const answerFromSpec = (a) => 'value' in a ? { value: valueFromSpec(a.value) } : { ...a }
export const inputFromSpec = (spec) => ({ arg: valueFromSpec(spec.arg), safe: spec.safe.map(answerFromSpec), json: spec.json.map(answerFromSpec),
  commands: answerFromSpec(spec.commands), runs: spec.runs.map(answerFromSpec) })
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
// Inputs are checked before and after the call at every depth (the argument object holds the definition and its file list;
// the command list holds commands; run results are objects): prototype, extensibility, own keys, attributes, values by
// identity, and Set contents.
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
// The shape of an options object handed to a dependency: prototype, extensibility, own keys in order and full property
// descriptors (values by type tag).
const shapeOf = (o) => isObject(o) ? { plainObject: Object.getPrototypeOf(o) === Object.prototype, extensible: Object.isExtensible(o), keys: Reflect.ownKeys(o).map(String),
  descriptors: Reflect.ownKeys(o).map((k) => { const d = Object.getOwnPropertyDescriptor(o, k)
    return { value: 'value' in d ? tagValue(d.value) : '\u0000accessor', writable: d.writable, enumerable: d.enumerable, configurable: d.configurable } }) } : { value: tagValue(o) }
// The call goes through four fresh recording dependencies. Every call is recorded: its this value, how many arguments and
// each argument (by type tag), and whether the arguments are the very values the function was given or got back: the
// episode folder, podcast folder, id, episode argument and episode number from the argument object; the rel as the n-th
// item of the file list; the file the artifact-path check returned for this rel; the command as the n-th item of the command
// list (arrays, Sets and strings). Options objects handed to the
// command list and to the tool runner are recorded by shape and kept, and must look the same after the call as when handed
// over. Errors thrown by the dependencies are kept so a throw of the function can be matched to them by identity.
// Everything handed back is an input too and must not be changed by the call.
const makeError = (a) => a.error === 'plain' ? Error(a.message ?? INJECTED_MESSAGE) : a.error === 'null' ? null : INJECTED_MESSAGE
const own = (o, k) => isObject(o) && Object.prototype.hasOwnProperty.call(o, k) ? o[k] : undefined
// The items a for...of over a list yields, for the lists the cases use (array, Set, string); otherwise null.
const listItems = (x) => x instanceof Set || typeof x === 'string' ? [...x] : Array.isArray(x) ? x : null
const indexIn = (items, v) => items === null ? null : items.findIndex((item) => Object.is(item, v))
export function callResult(fn, input) {
  const answers = [...input.safe, ...input.json, input.commands, ...input.runs]
  const watched = [input.arg, ...answers.filter((a) => 'value' in a).map((a) => a.value)]
  const before = watched.map((v) => deepState(v))
  const calls = [], thrownByDeps = [], handedToDeps = []
  const arg = input.arg
  const answer = (list, n, fallback) => {
    const a = Array.isArray(list) ? (n < list.length ? list[n] : { value: fallback }) : list
    if ('value' in a) return a.value
    const err = makeError(a)
    thrownByDeps.push(err)
    throw err
  }
  let safeCount = 0, jsonCount = 0, runCount = 0, lastFile = Symbol('none')
  const fileItems = listItems(own(own(arg, 'definition'), 'canonical_files'))
  const commandItems = listItems('value' in input.commands ? input.commands.value : undefined)
  const jsonReturned = []
  const safeArtifactPath = function (...args) {
    calls.push({ dep: 'safeArtifactPath', self: tagValue(this), args: args.map(tagValue), sameDir: Object.is(args[0], own(arg, 'episodeDir')), relIndex: indexIn(fileItems, args[1]) })
    const n = safeCount++
    const file = answer(input.safe, n, `file-${n}`)
    lastFile = file
    return file
  }
  const inspectProducerJson = function (...args) {
    calls.push({ dep: 'inspectProducerJson', self: tagValue(this), args: args.map(tagValue), sameFile: Object.is(args[0], lastFile), sameId: Object.is(args[1], own(arg, 'id')),
      sameEpisodeArg: Object.is(args[2], own(arg, 'episodeArg')), sameEpisodeNumber: Object.is(args[3], own(arg, 'episodeNumber')) })
    const problem = answer(input.json, jsonCount++, null)
    jsonReturned.push(problem)
    return problem
  }
  const commandForProducer = function (...args) {
    const o = args[1]
    calls.push({ dep: 'commandForProducer', self: tagValue(this), argCount: args.length, id: tagValue(args[0]), sameId: Object.is(args[0], own(arg, 'id')), options: shapeOf(o),
      sameValues: [['episodeArg', 'episodeArg'], ['episodeDir', 'episodeDir'], ['podcastDir', 'podcastDir']].map(([k, a]) => Object.is(own(o, k), own(arg, a))), rest: args.slice(2).map(tagValue) })
    handedToDeps.push([o, deepState(o)])
    return answer(input.commands, 0, undefined)
  }
  const runNodeTool = function (...args) {
    const o = args[1]
    calls.push({ dep: 'runNodeTool', self: tagValue(this), argCount: args.length, command: tagValue(args[0]),
      commandIndex: indexIn(commandItems, args[0]), options: shapeOf(o),
      samePodcastDir: Object.is(own(o, 'podcastDir'), own(arg, 'podcastDir')), rest: args.slice(2).map(tagValue) })
    handedToDeps.push([o, deepState(o)])
    return answer(input.runs, runCount++, { ok: true })
  }
  let threw = false, returned, thrown
  try { returned = fn(input.arg, safeArtifactPath, inspectProducerJson, commandForProducer, runNodeTool) } catch (err) { threw = true; thrown = err }
  const injectedIndex = threw ? thrownByDeps.findIndex((e) => Object.is(e, thrown)) : -1
  // Each element the caller's spread yields is also matched by identity against what the producer JSON check handed back.
  const fromJson = (v) => { try { return [...v].map((element) => jsonReturned.findIndex((r) => Object.is(r, element))) } catch { return null } }
  const outcome = !threw ? { returned: encodeReturned(returned), returnedFromJson: fromJson(returned) } : injectedIndex !== -1 ? { throws: 'injected' } : thrownEncoding(thrown)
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
const ARG = (over = {}) => ({ definition: { canonical_files: ['a.json'] }, id: 'verdicts', episodeArg: 'ep62', episodeDir: '/w/ep62', episodeNumber: 62, podcastDir: '/w', ...over })
const CMD = () => ['x/c.mjs', '--episode', 'ep62']
const FAIL = (exitCode = 1, diagnostic = 'boom') => ({ ok: false, exitCode, diagnostic })
const LISTS = () => [[], ['a.json'], ['a.json', 'b.json'], ['a.json', 'a.json'], new Set(['a.json']), 'ab', null, undefined, {}, [5], [undefined]]
const SAFE = () => [[], [error('plain', 'bad a')], [error('value')], [error('null')], [value('f')], [value(undefined), error('plain', 'bad b')]]
const JSONS = () => [value(null), value(''), value('p'), value(0), value(false), value({}), value(SYMBOL_VALUE), error('plain'), error('value')]
const COMMANDS = () => [value([]), value([CMD()]), value([CMD(), ['y/d.mjs']]), value(new Set([CMD()])), value(null), value(undefined), value({}), value('xy'), error('plain'), error('value')]
const SHAPES = () => [['x/c.mjs'], [], ['/abs/c.mjs', '--a'], [5], [undefined], 'x/c.mjs', { 0: 'x/c.mjs' }]
const RUNS = () => [value({ ok: true }), value(FAIL()), value({ ok: false }), value({ ok: 0, exitCode: 0, diagnostic: '' }), value({ ok: 'yes' }), value({ ok: 1 }), value({}), value(null),
  value(FAIL(null, null)), value(FAIL('x', 5)), value(FAIL(SYMBOL_VALUE)), value(FAIL(1, SYMBOL_VALUE)), error('plain'), error('value')]
export function nearMissResults() {
  const out = []
  // The base case reaches the tool runs: one file that is fine, one command whose run fails.
  const push = (input, rule) => out.push([{ arg: ARG(), safe: [], json: [], commands: value([CMD()]), runs: [value(FAIL())], ...input }, rule])
  const seen = new Set()
  const once = (rule, make) => (v, how) => { const key = `${rule}|${v}`; if (seen.has(key)) return; seen.add(key); push(make(v), `${rule}-${how}`) }
  // The producer id "verdicts" as it shows in the failed-run message and is handed to the command list: every general family
  // character inserted or substituted at every position, lookalikes, deletions.
  variants('verdicts', once('id', (v) => ({ arg: ARG({ id: v }) })))
  // The message of an Error thrown by the artifact-path check ("bad a"): the same rules.
  variants('bad a', once('errmsg', (v) => ({ safe: [error('plain', v)] })))
  // The tool path "x/c.mjs" at the head of the failed command, whose last segment is the label: the same rules.
  variants('x/c.mjs', once('tool', (v) => ({ commands: value([[v, '--episode', 'ep62']]) })))
  // The diagnostic of the failed run ("boom"): the same rules.
  variants('boom', once('diag', (v) => ({ runs: [value(FAIL(1, v))] })))
  // Every general family character as the whole problem reported by the producer JSON check.
  for (const ch of GENERAL) push({ json: [value(ch)] }, 'problem-alone')
  // Shapes: file lists x artifact-path answers x a JSON answer; JSON answers; command lists x all runs fine or failing;
  // command shapes; run answers; two runs; argument objects; ids; passed-through values.
  for (const list of LISTS()) for (const safe of SAFE()) for (const json of [value(null), value('p')]) push({ arg: ARG({ definition: { canonical_files: list } }), safe, json: [json, json] }, 'shape-files')
  for (const json of JSONS()) push({ arg: ARG({ definition: { canonical_files: ['a.json', 'b.json'] } }), json: [json, value(null)] }, 'shape-json')
  for (const commands of COMMANDS()) for (const run of [value({ ok: true }), value(FAIL())]) push({ commands, runs: [run, run] }, 'shape-commands')
  for (const command of SHAPES()) push({ commands: value([command]) }, 'shape-command')
  for (const run of RUNS()) push({ runs: [run] }, 'shape-run')
  for (const runs of [[value(FAIL(1, 'a')), value(FAIL(2, 'b'))], [value({ ok: true }), value(FAIL())], [value(FAIL()), value({ ok: true })]]) push({ commands: value([CMD(), ['y/d.mjs']]), runs }, 'shape-runs')
  for (const arg of [undefined, null, {}, { definition: {} }, { definition: null }, deepFreeze(ARG()), { ...ARG(), extra: 1 }, Object.assign(Object.create({ id: 'verdicts' }), (({ id, ...rest }) => rest)(ARG()))]) push({ arg }, 'shape-arg')
  for (const id of [undefined, null, 5, '', ['verdicts'], new String('verdicts'), SYMBOL_VALUE]) for (const safe of [[], [error('plain', 'bad a')]]) push({ arg: ARG({ id }), safe }, 'shape-id')
  for (const over of [{ episodeDir: undefined }, { episodeDir: { d: 1 } }, { podcastDir: undefined }, { podcastDir: ['/w'] }, { episodeArg: { e: 1 } }, { episodeNumber: { n: 62 } }]) push({ arg: ARG(over) }, 'shape-pass')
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
