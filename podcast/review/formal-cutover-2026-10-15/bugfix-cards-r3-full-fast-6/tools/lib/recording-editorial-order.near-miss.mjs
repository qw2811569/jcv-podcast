// Case decoding, call recording, near-miss inputs and digest for the recording checker's inspectEditorialOrder, built
// from the artifact-path character families (Unicode properties over the BMP, Node 24.13.1, Unicode 17.0). Copied verbatim
// into lib.
import crypto from 'node:crypto'
import { types } from 'node:util'
import { NEAR_MISS_FAMILY_CHARS as F } from './recording-artifact-path.near-miss.mjs'

export const SYMBOL_VALUE = Symbol.for('recording-editorial-order-value')
export const INJECTED_MESSAGE = 'recording-editorial-order injected failure'
export const MISSING_MESSAGE = 'recording-editorial-order no such file'
const isObject = (v) => v !== null && (typeof v === 'object' || typeof v === 'function')
const deepFreeze = (v) => { if (isObject(v) && !Object.isFrozen(v)) { Object.freeze(v); for (const k of Reflect.ownKeys(v)) deepFreeze(v[k]) } return v }
export const valueFromSpec = (spec) => 's' in spec ? spec.s : 'num' in spec ? spec.num : 'numstr' in spec ? Number(spec.numstr) : 'big' in spec ? BigInt(spec.big)
  : 'null' in spec ? null : 'undef' in spec ? undefined : 'bool' in spec ? spec.bool : 'sym' in spec ? SYMBOL_VALUE : 'strobj' in spec ? new String(spec.strobj)
  : 'arr' in spec ? spec.arr.map(valueFromSpec) : 'set' in spec ? new Set(spec.set.map(valueFromSpec)) : 'frozen' in spec ? deepFreeze(valueFromSpec(spec.frozen))
  : 'json' in spec ? JSON.stringify(valueFromSpec(spec.json))
  : 'obj' in spec ? Object.fromEntries(Object.entries(spec.obj).map(([k, v]) => [k, valueFromSpec(v)])) : (() => { throw Error('bad spec') })()
// A case is the contract and the episode folder (value specs) plus the episode folder's files: for each listed file name,
// the answers of the three file operations the function is given (exists, stat, readFile). Each answer is { value: spec }
// (returned, the same value on every call) or { error: 'plain' | 'value' | 'null', message? } (a fresh Error with that
// message, default the injected one; a thrown non-Error value; a thrown null, on every call). A listed file exists unless
// its `exists` answer says otherwise; `mtime: spec` is short for a stat answer { mtimeMs: value }; a stat or read answer
// that is not given throws an Error with the missing-file message. A file that is not listed (or a path that is not a
// string) does not exist: exists returns false, stat and read throw that same missing-file Error. `{ json: spec }` is the
// JSON text of a value.
const MISSING = { error: 'plain', message: MISSING_MESSAGE }
const NOT_THERE = { exists: { value: false }, stat: MISSING, read: MISSING }
const answerFromSpec = (a) => 'value' in a ? { value: valueFromSpec(a.value) } : { ...a }
const fileFromSpec = (f) => ({ exists: 'exists' in f ? answerFromSpec(f.exists) : { value: true },
  stat: 'stat' in f ? answerFromSpec(f.stat) : 'mtime' in f ? { value: { mtimeMs: valueFromSpec(f.mtime) } } : MISSING, read: 'read' in f ? answerFromSpec(f.read) : MISSING })
export const inputFromSpec = (spec) => ({ contract: valueFromSpec(spec.contract), episodeDir: valueFromSpec(spec.episodeDir),
  files: Object.fromEntries(Object.entries(spec.files).map(([name, f]) => [name, fileFromSpec(f)])) })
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
// throws, kept apart from a throw of the function itself), and also element by element with its prototype, whether it
// can still be extended, its own keys and whether it is a Proxy, so any other shape shows.
const encodeReturned = (v) => {
  let spread, spreadThrew = false, spreadError
  try { spread = [...v] } catch (err) { spreadThrew = true; spreadError = err }
  return { spread: spreadThrew ? thrownEncoding(spreadError) : spread.map(tagValue),
    ...(Array.isArray(v) ? { array: v.map(tagValue), arrayProto: Object.getPrototypeOf(v) === Array.prototype, extensible: Object.isExtensible(v), ownKeys: Reflect.ownKeys(v).map(String), proxy: types.isProxy(v) } : { value: tagValue(v) }) }
}
// Inputs are checked before and after the call at every depth (the contract; stat answers are objects): prototype,
// extensibility, own keys, attributes, values by identity, Set contents, and a prototype that is not a built-in one is
// checked the same way (an inherited property is part of the input too).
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
// The call goes through three fresh recording file operations. Every call is recorded in order: which operation, its this
// value and each argument (by type tag; a path is recorded as the full string). A path is answered by its last segment
// (after the last '/'), so a path built another way still reaches the same answers but shows in the record. Errors thrown
// by the operations are kept so a throw of the function can be matched to them by identity. Everything handed back is an
// input too and must not change.
const makeError = (a) => a.error === 'plain' ? Error(a.message ?? INJECTED_MESSAGE) : a.error === 'null' ? null : INJECTED_MESSAGE
export function callResult(fn, input) {
  const answers = Object.values(input.files).flatMap((f) => [f.exists, f.stat, f.read]).filter((a) => 'value' in a).map((a) => a.value)
  const watched = [input.contract, input.episodeDir, ...answers]
  const before = watched.map((v) => deepState(v))
  const calls = [], thrownByDeps = []
  const fileOf = (p) => { const name = typeof p === 'string' ? p.split('/').pop() : null; return name !== null && Object.prototype.hasOwnProperty.call(input.files, name) ? input.files[name] : NOT_THERE }
  const answer = (a) => { if ('value' in a) return a.value; const err = makeError(a); thrownByDeps.push(err); throw err }
  const op = (dep) => function (...args) { calls.push({ dep, self: tagValue(this), args: args.map(tagValue) }); return answer(fileOf(args[0])[dep]) }
  let threw = false, returned, thrown
  try { returned = fn(input.contract, input.episodeDir, op('exists'), op('stat'), op('read')) } catch (err) { threw = true; thrown = err }
  const outcome = !threw ? { returned: encodeReturned(returned) } : thrownByDeps.some((e) => Object.is(e, thrown)) ? { throws: 'injected' } : thrownEncoding(thrown)
  return { calls, ...outcome, inputUntouched: watched.every((v, i) => sameDeep(before[i], deepState(v))) }
}

const GENERAL = [...new Set(Object.entries(F).filter(([family]) => family !== 'lookalike').flatMap(([, chars]) => chars))].sort()
// Same mapping rules as the lookalike family: NFKC, NFKD without marks, case, NFKC plus case, low byte.
const FOLDS = new Map(F.lookalike.map((c) => {
  const k = c.normalize('NFKC'), code = c.charCodeAt(0)
  return [c, [k, c.normalize('NFKD').replace(/\p{M}/gu, ''), c.toLowerCase(), c.toUpperCase(), k.toLowerCase(), k.toUpperCase(), String.fromCharCode(code > 0xff ? code & 0xff : code & 0x7f)]]
}))
const lookalikes = (t) => { const targets = new Set([t, t.toLowerCase(), t.toUpperCase()]); return F.lookalike.filter((c) => FOLDS.get(c).some((f) => targets.has(f))) }
const variants = (base, add) => {
  const at = (i, s, skip) => base.slice(0, i) + s + base.slice(i + skip)
  for (let i = 0; i <= base.length; i++) for (const ch of GENERAL) add(at(i, ch, 0), 'insert')
  for (let i = 0; i < base.length; i++) for (const ch of GENERAL) add(at(i, ch, 1), 'substitute')
  for (let i = 0; i < base.length; i++) for (const ch of lookalikes(base[i])) add(at(i, ch, 1), 'lookalike')
  for (let i = 0; i < base.length; i++) add(at(i, '', 1), 'delete')
}
const value = (v) => ({ value: v }), error = (e, message) => ({ error: e, ...(message === undefined ? {} : { message }) })
const at = (mtime) => ({ exists: value(true), stat: value({ mtimeMs: mtime }), read: MISSING })
const FILE_NAMES = ['editorial-thesis.md', 'editorial-intake.late-start.json', 'editorial-intake.preclose.json', 'research-codex.md', 'research-claude.md',
  'editorial-intake.postclose-delta.json', 'editorial-debate.md', 'audience-brief.json', 'research.md', 'rundown.md', 'draft.md']
const CANDIDATE_KEYS = ['top_entered', 'top_exited', 'bottom_entered', 'bottom_exited'], CONFERENCE_KEYS = ['added_events', 'removed_events', 'presentation_added']
const CONTRACT = (over = {}) => ({ episode: 55, episodeArg: 'ep55', slotType: 'fri', ...over })
const DELTA = (candidate, conference) => JSON.stringify({ ...(candidate === undefined ? {} : { candidate_delta: candidate }), ...(conference === undefined ? {} : { conference_delta: conference }) })
const CHANGED = DELTA({ top_entered: ['2330'] }, {})
// The base case is a Friday EP55 where every check that can fire together does: both memos are older than the late-start
// intake (2 issues), the postclose delta changed the candidates after the thesis (1), both memos are newer than the debate
// (2), and all four later files are older than the thesis (4); the debate is older than the thesis and the preclose intake
// is not used.
const BASE_FILES = () => ({ 'editorial-thesis.md': at(100), 'editorial-intake.late-start.json': at(50), 'editorial-intake.preclose.json': at(10), 'research-codex.md': at(40),
  'research-claude.md': at(45), 'editorial-intake.postclose-delta.json': { ...at(150), read: value(CHANGED) }, 'editorial-debate.md': at(30), 'audience-brief.json': at(90),
  'research.md': at(90), 'rundown.md': at(90), 'draft.md': at(90) })
const BASE = () => ({ contract: CONTRACT(), episodeDir: '/w/ep55', files: BASE_FILES() })
// Values around every time comparison: below, equal, above, fractions, and values that compare in other ways.
const TIMES = () => [99, 99.5, 100, 100.5, 101, NaN, undefined, null, '100', '99', '', -0, Infinity, -Infinity, 100n, true]
const TRUTHY = () => [value(true), value(false), value('yes'), value(0), value(''), value(null), value(undefined), value({}), error('plain'), error('value')]
export function nearMissResults() {
  const out = []
  const push = (input, rule) => out.push([{ ...BASE(), ...input }, rule])
  const withFile = (name, over) => { const files = BASE_FILES(); files[name] = { ...files[name], ...over }; return { files } }
  const seen = new Set()
  const once = (rule, make) => (v, how) => { const key = `${rule}|${v}`; if (seen.has(key)) return; seen.add(key); push(make(v), `${rule}-${how}`) }
  // The slot type "fri" (compared to decide whether the postclose delta is checked): every general family character
  // inserted or substituted at every position, lookalikes, deletions.
  variants('fri', once('slot', (v) => ({ contract: CONTRACT({ slotType: v }) })))
  // Every time comparison over the same value grid on both sides, with only the files that comparison needs.
  for (const a of TIMES()) for (const b of TIMES()) {
    push({ files: { 'editorial-thesis.md': at(100), 'editorial-intake.late-start.json': at(a), 'research-codex.md': at(b) } }, 'grid-intake')
    push({ files: { 'editorial-thesis.md': at(a), 'editorial-intake.postclose-delta.json': { ...at(b), read: value(CHANGED) } } }, 'grid-postclose')
    push({ files: { 'editorial-thesis.md': at(1000), 'editorial-debate.md': at(a), 'research-codex.md': at(b) } }, 'grid-debatememo')
    push({ files: { 'editorial-thesis.md': at(a), 'editorial-debate.md': at(b) } }, 'grid-debatethesis')
    for (const name of FILE_NAMES.slice(7)) push({ files: { 'editorial-thesis.md': at(a), [name]: at(b) } }, 'grid-target')
  }
  // Shapes: episodes; every file's exists, stat and read answers; the delta's text, keys and containers; slot types;
  // contracts and folders.
  for (const episode of [49, 50, 49.5, 50.5, '50', '49', NaN, undefined, null, 49n, 50n, -0, Infinity, true, SYMBOL_VALUE, {}]) push({ contract: CONTRACT({ episode }) }, 'shape-episode')
  for (const name of FILE_NAMES) for (const exists of TRUTHY()) push(withFile(name, { exists }), 'shape-exists')
  for (const name of FILE_NAMES) for (const stat of [value(null), value(undefined), value({}), value({ mtimeMs: '95' }), value(5), value([]), error('plain'), error('value'), error('null')]) push(withFile(name, { stat }), 'shape-stat')
  for (const read of [value('{'), value(''), value('null'), value('[]'), value('5'), value('"x"'), value(5), value(null), value(undefined), error('plain'), error('value'), error('null'), value('{}')])
    push(withFile('editorial-intake.postclose-delta.json', { read }), 'shape-read')
  for (const key of [...CANDIDATE_KEYS, ...CONFERENCE_KEYS]) {
    const put = (k, v, misplaced = false) => (CANDIDATE_KEYS.includes(key) !== misplaced ? DELTA({ [k]: v }, {}) : DELTA({}, { [k]: v }))
    for (const v of [[], ['a'], [null], [[]], 'a', 1, null, {}, { length: 1 }, true, [0]]) push(withFile('editorial-intake.postclose-delta.json', { read: value(put(key, v)) }), 'shape-key')
    for (const k of [key.toUpperCase(), key + ' ', ' ' + key, key.replace('_', '-')]) push(withFile('editorial-intake.postclose-delta.json', { read: value(put(k, ['a'])) }), 'shape-keyname')
    push(withFile('editorial-intake.postclose-delta.json', { read: value(put(key, ['a'], true)) }), 'shape-keyname')
  }
  for (const candidate of [undefined, null, [], 'top_entered', ['top_entered'], { top_entered: ['a'] }]) for (const conference of [undefined, null, [], { added_events: ['e'] }])
    push(withFile('editorial-intake.postclose-delta.json', { read: value(DELTA(candidate, conference)) }), 'shape-container')
  for (const slotType of ['wed', 'FRI', 'fri ', undefined, null, ['fri'], new String('fri'), 5]) push({ contract: CONTRACT({ slotType }) }, 'shape-slot')
  for (const contract of [undefined, null, {}, { episode: 55 }, deepFreeze(CONTRACT()), CONTRACT({ extra: 1 }), CONTRACT({ episode: undefined })]) push({ contract }, 'shape-contract')
  for (const episodeDir of ['/w/ep55/', 'ep55', '', '.', '/', 5, undefined, null, new String('/w/ep55')]) push({ episodeDir }, 'shape-dir')
  push({ files: deepFreeze(BASE_FILES()) }, 'shape-frozen')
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
