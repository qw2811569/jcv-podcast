// Case decoding, result encoding, near-miss contracts and result digest for authoringFilesFor, built from the
// artifact-path character families (Unicode properties over the BMP, Node 24.13.1, Unicode 17.0). Copied verbatim into lib.
import crypto from 'node:crypto'
import { types } from 'node:util'
import { NEAR_MISS_FAMILY_CHARS as F } from './recording-artifact-path.near-miss.mjs'

export const SYMBOL_VALUE = Symbol.for('recording-authoring-files-value')
export const valueFromSpec = (spec) => 's' in spec ? spec.s : 'num' in spec ? spec.num : 'numText' in spec ? Number(spec.numText) : 'big' in spec ? BigInt(spec.big)
  : 'null' in spec ? null : 'undef' in spec ? undefined : 'bool' in spec ? spec.bool : 'arr' in spec ? spec.arr.map(valueFromSpec) : 'sym' in spec ? SYMBOL_VALUE
  : 'strobj' in spec ? new String(spec.strobj) : 'numobj' in spec ? new Number(spec.numobj)
  : 'obj' in spec ? Object.fromEntries(Object.entries(spec.obj).map(([k, v]) => [k, valueFromSpec(v)]))
  : 'inherit' in spec ? Object.create(Object.fromEntries(Object.entries(spec.inherit).map(([k, v]) => [k, valueFromSpec(v)]))) : (() => { throw Error('bad spec') })()
// Each descriptor is encoded with every own key (enumerable or not, in order) and its property attributes, whether its
// prototype is exactly this realm's Object.prototype (oracle and core both run in the main realm), and any non-primitive
// property value tagged so it cannot pass for a primitive.
const tagValue = (v) => v === undefined ? '\u0000undefined' : (typeof v === 'object' && v !== null) || typeof v === 'function' ? `\u0000${typeof v}:${Object.prototype.toString.call(v)}` : v
// The caller reads rel/kind/minChars/maxChars with ordinary [[Get]] (destructuring), so those reads are recorded too, and
// a Proxy (which could answer [[Get]] and property descriptors differently, or change over time) is flagged outright.
const CALLER_READS = ['rel', 'kind', 'minChars', 'maxChars']
export const encodeDescriptor = (d) => ({ isProxy: types.isProxy(d), plainProto: Object.getPrototypeOf(d) === Object.prototype, extensible: Object.isExtensible(d),
  reads: CALLER_READS.map((k) => tagValue(Reflect.get(d, k))), keys: Reflect.ownKeys(d).map((k) => { const a = Object.getOwnPropertyDescriptor(d, k)
  return [String(k), 'value' in a ? tagValue(a.value) : '\u0000accessor', a.enumerable, 'writable' in a ? a.writable : null, a.configurable] }) })
// The returned array is read the way the caller reads it (for...of), and the array itself must be a plain array: this
// realm's Array.prototype, no own keys besides its indices and length, and iteration that agrees with the indices.
export const items = (r) => { const out = []; for (const d of r) out.push(d); return out }
// An array index is a canonical non-negative integer below 2^32 - 1 ('-1', 'NaN', '01', '1.5' are ordinary keys).
const isIndex = (k) => typeof k === 'string' && /^(0|[1-9][0-9]*)$/.test(k) && Number(k) < 4294967295
const arrayFacts = (r) => ({ isArray: Array.isArray(r), isProxy: types.isProxy(r), plainProto: Object.getPrototypeOf(r) === Array.prototype, extensible: Object.isExtensible(r),
  extraKeys: Reflect.ownKeys(r).filter((k) => k !== 'length' && !isIndex(k)).map(String),
  lengthAttrs: (({ writable, enumerable, configurable }) => [writable, enumerable, configurable])(Object.getOwnPropertyDescriptor(r, 'length') ?? {}),
  iteratesIndices: (() => { const seen = items(r); return seen.length === r.length && seen.every((d, i) => d === r[i]) })() })
export function callResult(fn, contract) {
  try { const r = fn(contract); return { value: items(r).map(encodeDescriptor), array: arrayFacts(r) } } catch (err) {
    return err.constructor === Error ? { throws: 'Error', message: err.message } : { throws: err.constructor.name }
  }
}
// Fresh outer array on every call; the descriptor objects themselves are shared module constants and not frozen.
export function shapeFacts(fn) {
  const a = fn({ episode: 62, slotType: 'fri' }), b = fn({ episode: 62, slotType: 'fri' })
  const w1 = fn({ episode: 62, slotType: 'wed' }), w2 = fn({ episode: 62, slotType: 'wed' }), old = fn({ episode: 49, slotType: 'wed' }), old2 = fn({ episode: 49, slotType: 'wed' })
  const same = { episode: 62, slotType: 'fri' }, s1 = fn(same), s2 = fn(same)
  const shared = (x, y) => { const p = items(x), q = items(y); return p.length === q.length && p.every((d, i) => d === q[i]) }
  return { outerDistinct: a !== b && w1 !== w2 && old !== old2 && s1 !== s2, sameContractShared: shared(s1, s2), friShared: shared(a, b), wedShared: shared(w1, w2), oldShared: shared(old, old2), wedSharedWithFri: shared(w1, items(a).slice(0, items(w1).length)),
    oldSharedWithFri: shared(old, items(a).slice(0, items(old).length)), outerFrozen: [a, w1, old].some((x) => Object.isFrozen(x)), elementsFrozen: items(a).some((d) => Object.isFrozen(d)) }
}

const GENERAL = [...new Set(Object.entries(F).filter(([family]) => family !== 'lookalike').flatMap(([, chars]) => chars))].sort()
// Same mapping rules as the lookalike family: NFKC, NFKD without marks, case, NFKC plus case, low byte.
const FOLDS = new Map(F.lookalike.map((c) => {
  const k = c.normalize('NFKC'), code = c.charCodeAt(0)
  return [c, [k, c.normalize('NFKD').replace(/\p{M}/gu, ''), c.toLowerCase(), c.toUpperCase(), k.toLowerCase(), k.toUpperCase(), String.fromCharCode(code > 0xff ? code & 0xff : code & 0x7f)]]
}))
const DIGITS = F.lookalike.filter((c) => /^\p{Nd}$/u.test(c))
const lookalikes = (t) => { const targets = new Set([t, t.toLowerCase(), t.toUpperCase()]); return F.lookalike.filter((c) => FOLDS.get(c).some((f) => targets.has(f))) }
const variants = (base, rule, add) => {
  const at = (i, s, skip) => base.slice(0, i) + s + base.slice(i + skip)
  for (let i = 0; i <= base.length; i++) for (const ch of GENERAL) add(at(i, ch, 0), `${rule}-insert`)
  for (let i = 0; i < base.length; i++) for (const ch of GENERAL) add(at(i, ch, 1), `${rule}-substitute`)
  for (let i = 0; i < base.length; i++) for (const ch of [...lookalikes(base[i]), ...(/\d/.test(base[i]) ? DIGITS : [])]) add(at(i, ch, 1), `${rule}-lookalike`)
}
export function nearMissContracts() {
  const out = []
  const push = (contract, rule) => out.push([contract, rule])
  const numbers = []
  for (let n = -3; n <= 120; n++) numbers.push(n)
  numbers.push(49.5, 49.999999, 49.99999995, 49.99999999999999, 50.00000000000001, 50.000001, 50.5, -0, 2 ** 31, 2 ** 32, 2 ** 53, 1e21, Number.MAX_VALUE, Number.MIN_VALUE, Infinity, -Infinity, NaN)
  for (const slotType of ['fri', 'wed', undefined]) {
    for (const episode of numbers) push({ episode, slotType }, 'episode-number')
    for (let n = 0; n <= 120; n++) push({ episode: String(n), slotType }, 'episode-text')
    for (const base of ['49', '50', '51']) {
      const seen = new Set([base])
      variants(base, 'episode', (episode, rule) => { if (!seen.has(episode)) { seen.add(episode); push({ episode, slotType }, rule) } })
      const n = Number(base)
      for (const episode of [base + '.0', base + '.', '0' + base, '+' + base, '-' + base, ' ' + base, base + ' ', '\t' + base + '\n', base + 'abc', base + 'px', `${n / 10}e1`, '0x' + n.toString(16),
        '0b' + n.toString(2), '0o' + n.toString(8), base + 'n', base.split('').join(' '), `${base},${base}`, `[${base}]`]) push({ episode, slotType }, 'episode-whole')
      for (const episode of [BigInt(n), new Number(n), new String(base), [n], [base], [n, n], { valueOf: () => n }, { toString: () => base }, { valueOf: () => ({}), toString: () => base },
        Object.assign(Object.create(null), { toString: () => base }), Object.assign(Object.create(null), { valueOf: () => n }), Object(BigInt(n)), { valueOf: () => BigInt(n) }]) push({ episode, slotType }, 'episode-object')
      // Stateful conversions: how many times the episode is converted is observable.
      for (const seq of [[n, NaN], [NaN, n], [n, 0], [0, n], [0, n, NaN], [n, n, NaN], [n, NaN, n], [NaN, n, 0]]) { let k = 0; push({ episode: { valueOf: () => seq[Math.min(k++, seq.length - 1)] }, slotType }, 'episode-stateful') }
    }
    for (const episode of [true, false, null, undefined, '', [], {}, 'ep50', 'EP50']) push({ episode, slotType }, 'episode-other')
  }
  const seen = new Set(['fri'])
  variants('fri', 'slot', (slotType, rule) => { if (!seen.has(slotType)) { seen.add(slotType); push({ episode: 62, slotType }, rule) } })
  for (const slotType of ['FRI', 'Fri', 'fRi', ' fri', 'fri ', 'fri\n', 'friday', 'Friday', 'fri.', 'fri,wed', 'wed', 'thu', 'sat', 'fr', 'ri', 'f r i', '', null, undefined, true, 1, ['fri'], new String('fri'), { toString: () => 'fri' }])
    push({ episode: 62, slotType }, 'slot-whole')
  // Contracts carrying the caller's other fields.
  for (const episode of [49, 50, 62]) for (const slotType of ['fri', 'wed'])
    for (const extra of [{ episodeArg: `ep${episode}` }, { type: { producer_artifacts: [] } }, { episodeArg: `ep${episode}`, slot: slotType, type: {}, extra: true }])
      push({ episode, slotType, ...extra }, 'extra-fields')
  // Episode type x slotType shape cross product.
  for (const makeEpisode of [() => 50, () => '50', () => [50], () => new Number(50), () => 50n, () => ({ valueOf: () => 50 }), () => 49, () => '49'])
    for (const makeSlot of [() => 'fri', () => new String('fri'), () => ['fri'], () => ({ toString: () => 'fri' }), () => 'FRI', () => ' fri', () => undefined])
      push({ episode: makeEpisode(), slotType: makeSlot() }, 'cross-shape')
  return out
}
const tag = (v) => v === undefined ? '\u0000undefined' : typeof v === 'bigint' ? `\u0000bigint:${v}` : typeof v === 'number' && (!Number.isFinite(v) || Object.is(v, -0)) ? `\u0000number:${Object.is(v, -0) ? '-0' : v}`
  : v instanceof Number ? `\u0000Number:${v.valueOf()}` : Object.prototype.toString.call(v) === '[object BigInt]' && typeof v === 'object' ? `\u0000BigInt:${v.valueOf()}` : v instanceof String ? `\u0000String:${v.valueOf()}` : typeof v === 'function' ? `\u0000function:${v.toString()}` : v
export const contractsJson = (contracts) => JSON.stringify(contracts, (k, v) => tag(v))
// Results also record object identity across the whole run: every returned array and descriptor gets the number of the
// first call that returned it, so a fresh array per call and one shared set of descriptors are part of the digest.
export function nearMissDigest(fn, contracts) {
  const hash = crypto.createHash('sha256'), counts = {}, ids = new Map()
  const id = (o) => { if (!ids.has(o)) ids.set(o, ids.size); return ids.get(o) }
  for (const [contract, rule] of contracts) {
    let result
    try { const r = fn(contract); result = { array: id(r), facts: arrayFacts(r), value: items(r).map((d) => [id(d), encodeDescriptor(d)]) } } catch (err) {
      result = err.constructor === Error ? { throws: 'Error', message: err.message } : { throws: err.constructor.name }
    }
    const key = `${rule.split('-')[0]}:${'value' in result ? result.value.length : result.throws}`
    counts[key] = (counts[key] || 0) + 1
    hash.update(JSON.stringify(result) + '\n')
  }
  return { sha256: hash.digest('hex'), counts }
}
