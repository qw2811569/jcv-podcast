// Case decoding, call recording, near-miss results and digest for the recording checker's printResult, built from the
// artifact-path character families (Unicode properties over the BMP, Node 24.13.1, Unicode 17.0). Copied verbatim into lib.
import crypto from 'node:crypto'
import { NEAR_MISS_FAMILY_CHARS as F } from './recording-artifact-path.near-miss.mjs'

export const SYMBOL_VALUE = Symbol.for('recording-result-print-value')
export const valueFromSpec = (spec) => 's' in spec ? spec.s : 'num' in spec ? spec.num : 'null' in spec ? null : 'undef' in spec ? undefined : 'bool' in spec ? spec.bool
  : 'arr' in spec ? spec.arr.map(valueFromSpec) : 'set' in spec ? new Set(spec.set.map(valueFromSpec)) : 'gen' in spec ? (function* () { yield* spec.gen.map(valueFromSpec) })()
  : 'sym' in spec ? SYMBOL_VALUE : 'strobj' in spec ? new String(spec.strobj) : 'tostr' in spec ? { toString: () => spec.tostr }
  : 'obj' in spec ? Object.fromEntries(Object.entries(spec.obj).map(([k, v]) => [k, valueFromSpec(v)])) : (() => { throw Error('bad spec') })()

const tagValue = (v) => v === undefined ? '\u0000undefined' : typeof v === 'symbol' ? '\u0000symbol' : (typeof v === 'object' && v !== null) || typeof v === 'function' ? `\u0000${typeof v}:${Object.prototype.toString.call(v)}` : v
const thrownEncoding = (err) => (err instanceof Error && err.constructor === Error ? { throws: 'Error', message: err.message } : { throws: err === null || err === undefined ? String(err) : Object(err).constructor?.name ?? 'unknown' })
// The input is checked before and after the call: own keys, attributes, values by identity, prototype, extensibility,
// and the same one level down for object-valued properties (issues, reviewReasons, ...).
const isObject = (v) => v !== null && (typeof v === 'object' || typeof v === 'function')
const objectState = (o) => ({ proto: Object.getPrototypeOf(o), extensible: Object.isExtensible(o), entries: Reflect.ownKeys(o).map((k) => [k, Object.getOwnPropertyDescriptor(o, k)]),
  set: o instanceof Set ? [...o] : null, map: o instanceof Map ? [...o] : null })
const sameDescriptor = (a, b) => !!a && !!b && ['value', 'get', 'set', 'writable', 'enumerable', 'configurable'].every((f) => Object.is(a[f], b[f]))
const sameState = (a, b) => a.proto === b.proto && a.extensible === b.extensible && a.entries.length === b.entries.length && a.entries.every(([k, d], i) => Object.is(k, b.entries[i][0]) && sameDescriptor(d, b.entries[i][1]))
  && (a.set === null ? b.set === null : b.set !== null && a.set.length === b.set.length && a.set.every((v, i) => Object.is(v, b.set[i])))
  && (a.map === null ? b.map === null : b.map !== null && a.map.length === b.map.length && a.map.every(([k, v], i) => Object.is(k, b.map[i][0]) && Object.is(v, b.map[i][1])))
const inputState = (input) => {
  if (!isObject(input)) return { primitive: true }
  const top = objectState(input)
  return { top, inner: top.entries.map(([, d]) => d.value).filter(isObject).map((v) => [v, objectState(v)]) }
}
const inputUntouched = (before, input) => before.primitive || (sameState(before.top, objectState(input)) && before.inner.every(([v, s]) => sameState(s, objectState(v))))
// Every log call is recorded with all of its arguments, in order, including the lines printed before a throw.
export function callResult(fn, input) {
  const before = inputState(input), calls = []
  const log = (...args) => { calls.push(args.map(tagValue)) }
  let threw = false, returned, thrown
  try { returned = fn(input, log) } catch (err) { threw = true; thrown = err }
  return { calls, ...(threw ? thrownEncoding(thrown) : { returned: tagValue(returned) }), inputUntouched: inputUntouched(before, input) }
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
const BASE = { status: 'BLOCK', episodeArg: 'ep62', slotType: 'wed', issues: ['missing draft'], reviewReasons: ['check card'] }
export function nearMissResults() {
  const out = []
  const push = (input, rule) => out.push([input, rule])
  // Characters whose case mapping or compatibility form changes length or script, tried as the whole value of every field.
  const SPECIAL = ['\u00df', '\u01c6', '\u0149', '\ufb01', 'i', '\u0131', '\u023f', '\u0390']
  for (const [field, base, whole] of [['episodeArg', 'ep62', ['EP62', 'Ep62', ' ep62', 'ep62 ', '']], ['status', 'READY', ['ready', 'Ready', ' READY', 'READY ', 'READY\n', 'REVIEW', 'BLOCK', '', 'READY!']],
    ['slotType', 'wed', ['WED', 'fri', '', ' ', '0', 'false', 'undefined', 'null']]]) {
    const seen = new Set([base])
    const add = (v, how) => { if (seen.has(v)) return; seen.add(v); push({ ...BASE, status: field === 'status' ? v : BASE.status, [field]: v }, `${field}-${how}`) }
    variants(base, add)
    for (const v of [...whole, ...SPECIAL]) add(v, 'whole')
  }
  // Every general family character as a whole issue and review line, alone and around text.
  for (const ch of GENERAL) for (const line of [ch, `a${ch}b`]) { push({ ...BASE, issues: [line], reviewReasons: [] }, 'issue-char'); push({ ...BASE, issues: [], reviewReasons: [line] }, 'reason-char') }
  // Shapes of the fields: falsy and odd values, iterables, counts, and the READY branch with and without lines.
  const values = [undefined, null, 0, 1, '', 'x', true, false, NaN, 62n, ['a'], { toString: () => 't' }, new String('s')]
  for (const v of values) for (const field of ['episodeArg', 'slotType']) push({ ...BASE, [field]: v }, 'shape-scalar')
  for (const make of [() => [], () => ['a', 'b', 'c'], () => new Set(['a', 'b']), () => 'ab', () => (function* () { yield 'g1'; yield 'g2' })(), () => [1, null, undefined, ['n']], () => new Map([['k', 'v']]), () => undefined, () => null, () => 5, () => ({})])
    for (const field of ['issues', 'reviewReasons']) for (const status of ['READY', 'BLOCK']) push({ ...BASE, status, [field]: make() }, 'shape-iterable')
  for (const status of ['READY', 'BLOCK', 'REVIEW', undefined, null, 0, new String('READY'), ['READY'], { toString: () => 'READY' }, SYMBOL_VALUE]) push({ ...BASE, status }, 'shape-status')
  return out
}
const tag = (v) => v === undefined ? '\u0000undefined' : typeof v === 'bigint' ? `\u0000bigint:${v}` : typeof v === 'number' && !Number.isFinite(v) ? `\u0000number:${v}` : typeof v === 'function' ? `\u0000function:${v.toString()}`
  : v instanceof String ? `\u0000String:${v.valueOf()}` : v instanceof Set ? { '\u0000Set': [...v] } : v instanceof Map ? { '\u0000Map': [...v] } : v
export const resultsJson = (results) => JSON.stringify(results.map(([input, rule]) => [Object.entries(input).map(([k, v]) => [k, typeof v === 'object' && v !== null && typeof v.next === 'function' ? '\u0000generator' : v]), rule]), (k, v) => tag(v))
export function nearMissDigest(fn, results) {
  const hash = crypto.createHash('sha256'), counts = {}
  for (const [input, rule] of results) {
    const r = callResult(fn, input)
    const key = `${rule.split('-')[0]}:${'returned' in r ? r.calls.length : r.throws}`
    counts[key] = (counts[key] || 0) + 1
    hash.update(JSON.stringify(r) + '\n')
  }
  return { sha256: hash.digest('hex'), counts }
}
