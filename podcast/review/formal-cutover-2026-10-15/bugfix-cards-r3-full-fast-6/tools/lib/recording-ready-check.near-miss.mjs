// Case decoding, call recording, near-miss inputs and digest for the recording checker's checkRecordingReady (with the
// industry-map check the main line added in 7b7236f), built from
// the artifact-path character families (Unicode properties over the BMP, Node 24.13.1, Unicode 17.0). Copied verbatim
// into lib.
import crypto from 'node:crypto'
import { types } from 'node:util'
import { NEAR_MISS_FAMILY_CHARS as F } from './recording-artifact-path.near-miss.mjs'

export const SYMBOL_VALUE = Symbol.for('recording-ready-check-value')
export const INJECTED_MESSAGE = 'recording-ready-check injected failure'
export const NO_ANSWER_MESSAGE = 'recording-ready-check no answer left'
const isObject = (v) => v !== null && (typeof v === 'object' || typeof v === 'function')
const deepFreeze = (v) => { if (isObject(v) && !Object.isFrozen(v)) { Object.freeze(v); for (const k of Reflect.ownKeys(v)) deepFreeze(v[k]) } return v }
export const valueFromSpec = (spec) => 's' in spec ? spec.s : 'num' in spec ? spec.num : 'numstr' in spec ? Number(spec.numstr) : 'big' in spec ? BigInt(spec.big)
  : 'null' in spec ? null : 'undef' in spec ? undefined : 'bool' in spec ? spec.bool : 'sym' in spec ? SYMBOL_VALUE : 'strobj' in spec ? new String(spec.strobj)
  : 'arr' in spec ? spec.arr.map(valueFromSpec) : 'set' in spec ? new Set(spec.set.map(valueFromSpec)) : 'frozen' in spec ? deepFreeze(valueFromSpec(spec.frozen))
  : 'json' in spec ? JSON.stringify(valueFromSpec(spec.json))
  : 'obj' in spec ? Object.fromEntries(Object.entries(spec.obj).map(([k, v]) => [k, valueFromSpec(v)])) : (() => { throw Error('bad spec') })()
// The function takes the episode argument, the podcast folder, the industry-map reader (a value), seventeen dependencies
// and the producer checker table, in this order: load (the episode contract), imap (the industry-map recording check),
// resolve (the Wednesday market projection; called again with the first result bound), delivery (the delivery evidence), files (the authoring file descriptors), required (one call per descriptor),
// draft, wed, fri, late, order, intake, focus, valuation (the per-episode checks), commands (the authoring commands), run
// (one call per command), mapping (the table, a value), producer (one call per producer definition).
// An answer is { value } (returned on every call), { error: 'plain' | 'value' | 'null', message? } (thrown on every call:
// a fresh Error with that message, default the injected one; a non-Error value; null) or { seq: [answer, ...] } (one per
// call in order; a call past the end throws an Error with the no-answer message).
const DEPS = ['load', 'imap', 'resolve', 'delivery', 'files', 'required', 'draft', 'wed', 'fri', 'late', 'order', 'intake', 'focus', 'valuation', 'commands', 'run', 'producer']
const value = (v) => ({ value: v }), error = (e, message) => ({ error: e, ...(message === undefined ? {} : { message }) }), seq = (...answers) => ({ seq: answers })
const NO_ANSWER = error('plain', NO_ANSWER_MESSAGE)
const ARTIFACTS = () => [{ id: 'revealScan', lane: 'recording', canonical_files: ['reveal-scan-contract.json'] }, { id: 'revealDaily', lane: 'recording', canonical_files: ['reveal-daily.json'] },
  { id: 'verdicts', lane: 'recording', canonical_files: ['verdicts.computed.json'] }, { id: 'cards', lane: 'release', canonical_files: ['cards.json'] }]
const CONTRACT = (over = {}) => ({ episode: 62, episodeArg: 'ep62', slotType: 'fri', type: { producer_artifacts: ARTIFACTS() }, ...over })
const MAPPING = () => deepFreeze({ wed: {}, fri: { revealScan: ['reveal-scan-contract.json'], revealDaily: ['reveal-daily.json'], verdicts: ['verdicts.computed.json'] } })
// The base case is a Friday EP62 where everything passes: the projection does not apply, the delivery evidence is good and
// adopted the review memo, both authoring files are fine, every check returns nothing, both authoring commands pass and the
// three recording producers report nothing; the industry-map check gets a reader object and reports nothing. The result
// is READY. Answers that would only show if called wrongly carry an
// issue (the projection's and the delivery's issues, the editorial-order check).
const READER = () => ({ source: 'imap-reader' })
const BASE = () => ({ episodeArg: 'ep62', podcastDir: '/w/podcast', imapReader: READER(), load: value(CONTRACT()), imap: value([]), resolve: value({ status: 'NOT_APPLICABLE', issues: ['projection issue'] }),
  delivery: value({ ok: true, mode: 'code-delivery', review_memo_adopted: true, issues: ['delivery issue'] }),
  files: value([{ rel: 'research-claude.md', kind: 'memo', minChars: 100, maxChars: 1800 }, { rel: 'draft.md', kind: 'draft', minChars: 200 }]),
  required: value(null), draft: value([]), wed: value([]), fri: value([]), late: value([]), order: value(['order issue']), intake: value([]), focus: value([]), valuation: value([]),
  commands: value([['/w/podcast/tools/check-a.mjs', 'ep62'], ['/w/podcast/tools/check-b.mjs', '--episode', 'ep62']]), run: value({ ok: true, exitCode: 0, diagnostic: '' }),
  mapping: MAPPING(), producer: value([]) })
// A case spec lists only what differs from the base: episodeArg, podcastDir, imapReader and mapping are value specs
// (imapReader is never undefined: the checker's wrapper turns a missing reader into null before calling the core); contract is a set
// of field value specs replacing those fields of the base contract (the load answer); any dependency name is an answer
// spec ({ value: spec }, { error, message? } or { seq: [answer specs] }).
const answerFromSpec = (a) => 'value' in a ? value(valueFromSpec(a.value)) : 'seq' in a ? { seq: a.seq.map(answerFromSpec) } : { ...a }
export const inputFromSpec = (spec) => {
  const input = BASE()
  for (const [k, s] of Object.entries(spec)) {
    if (k === 'contract') input.load = value(CONTRACT(Object.fromEntries(Object.entries(s).map(([f, v]) => [f, valueFromSpec(v)]))))
    else if (k === 'episodeArg' || k === 'podcastDir' || k === 'imapReader' || k === 'mapping') input[k] = valueFromSpec(s)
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
// Every call goes through seventeen fresh recording dependencies and is recorded as one array: the dependency, its this value
// and each argument. Every object reachable from the inputs and the answers (and every dependency itself) is named by its
// path first, e.g. "load.type.producer_artifacts.0" or "resolve#1" (the second answer of a sequence); an argument or a
// returned value that is one of them is recorded as "\u0000ref:<path>", so passing the very object (not a copy) shows. Any
// other object is recorded by content: a plain extensible array (with a writable length) or object of plain data
// properties as itself (values
// recorded the same way), anything else as { "\u0000odd": prototype, extensibility, Proxy, keys with attributes and
// values }. Objects a call hands over that the inputs did not hold must look the same after the call as when handed over;
// each is also named "handed#<n>" once handed, so handing the very same new object over again is recorded as a ref.
// Inside the returned value, a new object met a second time is recorded as "\u0000alias:<path of its first place>", so
// two places that share one object (rather than holding equal ones) show. Every Error a dependency throws is also checked
// after the call the same way as the inputs (injectedUntouched, present when the call made a dependency throw an Error), so
// an error passed on unchanged and one whose message or other state was changed before it went on do not look the same.
// V8 keeps an Error's stack behind an accessor, so its value is read and compared as well (D0 r2).
export function callResult(fn, input) {
  const refs = new Map()
  const name = (v, p, depth = 0) => {
    if (!isObject(v) || refs.has(v) || depth > 8) return
    refs.set(v, p)
    for (const k of Reflect.ownKeys(v)) { const d = Object.getOwnPropertyDescriptor(v, k); if ('value' in d) name(d.value, `${p}.${String(k)}`, depth + 1) }
    if (v instanceof Set) [...v].forEach((x, i) => name(x, `${p}<${i}>`, depth + 1))
  }
  const roots = [['episodeArg', input.episodeArg], ['podcastDir', input.podcastDir], ['imapReader', input.imapReader], ['mapping', input.mapping]]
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
  const calls = [], thrownByDeps = [], handed = [], injected = [], count = {}
  const answer = (dep) => {
    const a = input[dep], i = count[dep] = (count[dep] ?? -1) + 1
    const one = 'seq' in a ? (a.seq[i] ?? NO_ANSWER) : a
    if ('value' in one) return one.value
    const err = makeError(one); if (isObject(err)) injected.push([err, deepState(err), Error.isError(err) ? err.stack : undefined]); thrownByDeps.push(err); throw err
  }
  const fakes = Object.fromEntries(DEPS.map((dep) => [dep, function (...args) {
    calls.push([dep, tagValue(this), ...args.map((a) => enc(a))])
    for (const a of args) if (isObject(a) && !refs.has(a)) { handed.push([a, deepState(a)]); refs.set(a, `handed#${handed.length - 1}`) }
    return answer(dep)
  }]))
  for (const dep of DEPS) refs.set(fakes[dep], `dep:${dep}`)
  let threw = false, returned, thrown
  try {
    returned = fn(input.episodeArg, input.podcastDir, input.imapReader, fakes.load, fakes.imap, fakes.resolve, fakes.delivery, fakes.files, fakes.required, fakes.draft, fakes.wed, fakes.fri, fakes.late, fakes.order,
      fakes.intake, fakes.focus, fakes.valuation, fakes.commands, fakes.run, input.mapping, fakes.producer)
  } catch (err) { threw = true; thrown = err }
  const outcome = !threw ? { returned: enc(returned, 0, new Map(), 'returned') } : thrownByDeps.some((e) => Object.is(e, thrown)) ? { throws: 'injected' } : thrownEncoding(thrown)
  return { calls, ...outcome, inputUntouched: roots.every(([, v], i) => sameDeep(before[i], deepState(v))), handedUntouched: handed.every(([v, state]) => sameDeep(state, deepState(v))),
    ...(injected.length ? { injectedUntouched: injected.every(([e, state, stack]) => sameDeep(state, deepState(e)) && Object.is(stack, Error.isError(e) ? e.stack : undefined)) } : {}) }
}

// The seven families other than lookalike and mark (combining marks; letters with marks are still reached through the
// lookalike family): their union is inserted and substituted.
const GENERAL = [...new Set(Object.entries(F).filter(([family]) => family !== 'lookalike' && family !== 'mark').flatMap(([, chars]) => chars))].sort()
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
export function nearMissResults() {
  const out = []
  const push = (over, rule) => out.push([{ ...BASE(), ...over }, rule])
  const seen = new Set()
  const once = (rule, make) => (v, how) => { const key = `${rule}|${v}`; if (seen.has(key)) return; seen.add(key); push(make(v), `${rule}-${how}`) }
  // The projection status "READY" (allowed, and then checked again with the first result bound): every character of the
  // seven families inserted or substituted at every position, lookalikes (decimal digits of every script at digit
  // positions), deletions; the same rules for each string below.
  variants('READY', once('ready', (v) => ({ resolve: seq(value({ status: v, issues: ['projection issue'] }), value({ status: 'READY', issues: [] })) })))
  // The projection status "NOT_APPLICABLE" (allowed).
  variants('NOT_APPLICABLE', once('notapplicable', (v) => ({ resolve: value({ status: v, issues: ['projection issue'] }) })))
  // The bound projection's status "READY" (no drift issue).
  variants('READY', once('final', (v) => ({ resolve: seq(value({ status: 'READY', issues: [] }), value({ status: v, issues: ['drift issue'] })) })))
  // The descriptor rel "research-claude.md" (the adopted review memo has no upper limit).
  variants('research-claude.md', once('rel', (v) => ({ files: value([{ rel: v, kind: 'memo', minChars: 100, maxChars: 1800 }]) })))
  // The producer lane "recording" of the first producer definition.
  variants('recording', once('lane', (v) => ({ load: value(CONTRACT({ type: { producer_artifacts: [{ ...ARTIFACTS()[0], lane: v }, ...ARTIFACTS().slice(1)] } })) })))
  // The contract's episode argument "ep59" without delivery evidence (EP59 and later may not use the old editorial path).
  variants('ep59', once('ep59', (v) => ({ delivery: value(null), load: value(CONTRACT({ episodeArg: v, episode: 59 })) })))
  // The contract's slot type "fri" (looked up in the producer checker table).
  variants('fri', once('slot', (v) => ({ load: value(CONTRACT({ slotType: v })) })))
  // Shapes: inputs; the contract; every dependency's answers; the producer table. Each shape that does not set the
  // projection itself is pushed three times: on the base (the projection does not apply); with both projections READY and
  // the second one drifting, so the second projection check also runs after earlier issues; and with the first projection
  // BLOCKED with one issue (the earliest issue the function can push), so every later step also runs after an issue.
  const LATE = () => seq(value({ status: 'READY', issues: [] }), value({ status: 'BLOCKED', issues: ['drift issue'] }))
  const shapes = (push) => {
    for (const episodeArg of ['EP62', '', 5, null, undefined, SYMBOL_VALUE, new String('ep62')]) for (const load of [value(CONTRACT()), error('plain')]) push({ episodeArg, load }, 'shape-arg')
    for (const podcastDir of ['/w/podcast/', '/w/x/../podcast', '/', 5, null, new String('/w/podcast')]) for (const resolve of [value({ status: 'NOT_APPLICABLE', issues: ['projection issue'] }), seq(value({ status: 'READY', issues: [] }), value({ status: 'READY', issues: [] }))])
      push({ podcastDir, resolve }, 'shape-dir')
    for (const load of [error('plain', 'bad registry'), error('value'), error('null'), value(null), value(undefined), value({}), value(CONTRACT({ type: null })), value(CONTRACT({ type: {} })),
      value(CONTRACT({ episodeArg: 'ep58' })), value(CONTRACT({ episodeArg: 5 })), value(CONTRACT({ episode: '62' })), value(deepFreeze(CONTRACT()))]) push({ load }, 'shape-load')
    for (const status of ['READY', 'NOT_APPLICABLE', 'BLOCKED', '', undefined, null]) for (const issues of [[], ['p1', 'p2'], 'pq', null]) push({ resolve: value({ status, issues }) }, 'shape-resolve')
    for (const resolve of [value(null), error('plain'), value({}), seq(value({ status: 'READY', issues: [] }), value(null)), seq(value({ status: 'READY', issues: [] }), error('value')),
      seq(value({ status: 'READY', issues: [] }), value({ status: 'BLOCKED', issues: [] })), seq(value({ status: 'READY', issues: [] }), value({ status: 'BLOCKED', issues: [], reason: 'why' })),
      seq(value({ status: 'READY', issues: [] }), value({ status: 'BLOCKED', issues: ['d1', 'd2'], reason: 'why' })), seq(value({ status: 'READY', issues: [] }), value({ issues: [] })),
      seq(value({ status: 'READY', issues: [] }), value({ status: 'BLOCKED', issues: 'ab' })), seq(value({ status: 'READY', issues: [] }), value({ status: 'BLOCKED', issues: null })),
      seq(value({ status: 'READY', issues: [] }), value({ status: 'BLOCKED' }))]) push({ resolve }, 'shape-resolve')
    for (const delivery of [value(null), value(undefined), value({ ok: false, issues: ['d1', 'd2'] }), value({ ok: false, issues: 'ab' }), value({ ok: 'yes', mode: 'm', review_memo_adopted: true, issues: [] }),
      value({ ok: true, review_memo_adopted: true }), value({ ok: true, mode: 'm', review_memo_adopted: 'yes' }), value({ ok: true, mode: 'm', review_memo_adopted: false }), value({ ok: 0, issues: [] }), error('plain')])
      for (const episodeArg of ['ep58', 'ep59']) push({ delivery, load: value(CONTRACT({ episodeArg })) }, 'shape-delivery')
    for (const files of [value([]), value([{ rel: 'research-claude.md' }]), value([{ rel: 'research-claude.md', kind: 'k', maxChars: 5 }]), value([null]), value('x'), value(null),
      value(new Set([{ rel: 'draft.md' }])), value([{ rel: 'research-claude.md', maxChars: 0 }, { rel: 'research-claude.md', minChars: 3 }]), value({ length: 1, 0: { rel: 'draft.md' } }), error('value')])
      for (const adopted of [true, false, 1]) push({ files, delivery: value({ ok: true, mode: 'code-delivery', review_memo_adopted: adopted, issues: [] }) }, 'shape-files')
    for (const required of [value(''), value('problem'), value(0), value(undefined), value({}), seq(value('first'), value(null)), seq(value(null), value('second')), error('plain')]) push({ required }, 'shape-required')
    for (const dep of ['imap', 'draft', 'wed', 'fri', 'late', 'intake', 'focus', 'valuation']) for (const a of [value(['a', 'b']), value('ab'), value(new Set(['s'])), value(null), value([{ o: 1 }]), value({ length: 1, 0: 'x' }), value(5), error('plain')]) push({ [dep]: a }, 'shape-check')
    for (const order of [value([]), value(['a', 'b']), value('ab'), value(null), error('plain')]) for (const episodeArg of ['ep58', 'ep5x']) push({ order, delivery: value(null), load: value(CONTRACT({ episodeArg })) }, 'shape-order')
    for (const commands of [value([]), value([['/a/x.mjs']]), value([['x']]), value('ab'), value([null]), value(new Set([['/a/y.mjs', '1']])), value({ length: 1, 0: ['/a/z.mjs'] }), value(null), error('plain')])
      for (const run of [value({ ok: true }), value({ ok: false, exitCode: 2, diagnostic: 'd' }), value({ ok: false }), value({ ok: 'yes' }), value(null), error('value')]) push({ commands, run }, 'shape-commands')
    for (const slotType of ['wed', 'mon', undefined, '__proto__', 'constructor', 'toString']) push({ load: value(CONTRACT({ slotType })) }, 'shape-slot')
    // The industry-map reader: null (what the command line passes), other primitives, a String object and a frozen object.
    for (const imapReader of [null, '', 'reader', 0, new String('reader'), deepFreeze({ r: 1 })]) push({ imapReader }, 'shape-reader')
    const A = ARTIFACTS()
    for (const producer_artifacts of [[], [A[0]], [A[2], A[1], A[0]], [A[0], A[0], A[1], A[2]], [...A, { id: 'extra', lane: 'recording', canonical_files: ['x.json'] }],
      [{ ...A[0], canonical_files: ['other.json'] }, A[1], A[2]], [{ ...A[0], canonical_files: 'reveal-scan-contract.json' }, A[1], A[2]], [{ ...A[0], lane: undefined }, A[1], A[2]],
      [{ ...A[1], canonical_files: [] }, A[0], A[2]], [A[0], { ...A[1], id: 'zeta' }, A[2]], null]) push({ load: value(CONTRACT({ type: { producer_artifacts } })) }, 'shape-artifacts')
    for (const producer of [value(['p1', 'p2']), value('ab'), value(null), error('plain'), seq(value(['one']), value([]), value(['three'])), seq(value([]))]) push({ producer }, 'shape-producer')
    for (const mapping of [{}, { fri: {} }, { fri: null }, { wed: {}, fri: { revealScan: ['reveal-scan-contract.json'] } }, { fri: { verdicts: ['verdicts.computed.json'], revealDaily: ['reveal-daily.json'], revealScan: ['reveal-scan-contract.json'] } }])
      push({ mapping }, 'shape-mapping')
    for (const ok of [true, false, 'yes', 0, 1, '', null, undefined, {}]) push({ delivery: value({ ok, mode: 'm', review_memo_adopted: true, issues: ['d'] }) }, 'shape-ok')
    // Canonical files with two names: the table and the definition in another order (mismatch) and in the same order.
    for (const files of [['b.json', 'a.json'], ['a.json', 'b.json']]) push({ load: value(CONTRACT({ type: { producer_artifacts: [{ ...A[0], canonical_files: files }, A[1], A[2]] } })),
      mapping: { wed: {}, fri: { revealScan: ['a.json', 'b.json'], revealDaily: ['reveal-daily.json'], verdicts: ['verdicts.computed.json'] } } }, 'shape-canonical')
    // Every dependency throwing null (the editorial-order check on the old path, the final projection after a READY one).
    for (const dep of DEPS) push(dep === 'order' ? { order: error('null'), delivery: value(null), load: value(CONTRACT({ episodeArg: 'ep58' })) }
      : dep === 'resolve' ? { resolve: seq(value({ status: 'READY', issues: [] }), error('null')) } : { [dep]: error('null') }, 'shape-null')
  }
  shapes(push)
  shapes((over, rule) => { if (!('resolve' in over)) push({ ...over, resolve: LATE() }, `${rule}-late`) })
  shapes((over, rule) => { if (!('resolve' in over)) push({ ...over, resolve: value({ status: 'BLOCKED', issues: ['early issue'] }) }, `${rule}-early`) })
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
    const status = 'returned' in r ? (typeof r.returned === 'object' && r.returned !== null && 'status' in r.returned ? `${r.returned.status}${Array.isArray(r.returned.issues) ? r.returned.issues.length : ''}` : 'other') : r.throws
    const key = `${rule.split('-')[0]}:${status}`
    counts[key] = (counts[key] || 0) + 1
    hash.update(JSON.stringify(r) + '\n')
  }
  return { sha256: hash.digest('hex'), counts }
}
