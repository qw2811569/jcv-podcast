// Case decoding, result encoding, near-miss argv lists and result digest for the recording checker's parseArgs, built from
// the artifact-path character families (Unicode properties over the BMP, Node 24.13.1, Unicode 17.0). Copied verbatim into lib.
// Relative podcast dirs resolve against the working directory, so callers of this helper run with process.cwd() === '/'.
import crypto from 'node:crypto'
import { types } from 'node:util'
import { NEAR_MISS_FAMILY_CHARS as F } from './recording-artifact-path.near-miss.mjs'

export const SYMBOL_VALUE = Symbol.for('recording-cli-args-value')
export const valueFromSpec = (spec) => 's' in spec ? spec.s : 'num' in spec ? spec.num : 'null' in spec ? null : 'undef' in spec ? undefined : 'bool' in spec ? spec.bool
  : 'arr' in spec ? spec.arr.map(valueFromSpec) : 'sym' in spec ? SYMBOL_VALUE : 'strobj' in spec ? new String(spec.strobj) : 'set' in spec ? new Set(spec.set.map(valueFromSpec))
  : 'arraylike' in spec ? Object.assign({ length: spec.arraylike.length }, spec.arraylike.map(valueFromSpec)) : 'tostr' in spec ? { toString: () => spec.tostr }
  : 'obj' in spec ? Object.fromEntries(Object.entries(spec.obj).map(([k, v]) => [k, valueFromSpec(v)])) : (() => { throw Error('bad spec') })()

// main() hands the result to checkRecordingReady({ episodeArg, podcastDir }), i.e. ordinary [[Get]] reads; those reads are
// recorded along with every own key and its attributes, the prototype, extensibility, and whether the object is a Proxy.
const tagValue = (v) => v === undefined ? '\u0000undefined' : (typeof v === 'object' && v !== null) || typeof v === 'function' ? `\u0000${typeof v}:${Object.prototype.toString.call(v)}` : v
const CALLER_READS = ['episodeArg', 'podcastDir']
export const encodeResult = (o) => (o === null || (typeof o !== 'object' && typeof o !== 'function') ? { primitive: tagValue(o) } : { isProxy: types.isProxy(o), plainProto: Object.getPrototypeOf(o) === Object.prototype, extensible: Object.isExtensible(o),
  reads: CALLER_READS.map((k) => tagValue(Reflect.get(o, k))), keys: Reflect.ownKeys(o).map((k) => { const a = Object.getOwnPropertyDescriptor(o, k)
    return [String(k), 'value' in a ? tagValue(a.value) : '\u0000accessor', a.enumerable, 'writable' in a ? a.writable : null, a.configurable] }) })
// What the function threw (if it threw) is kept apart from encoding what it returned, so a value that later fails to
// encode can never pass for a thrown error.
const thrownEncoding = (err) => (err instanceof Error && err.constructor === Error ? { throws: 'Error', message: err.message } : { throws: err === null || err === undefined ? String(err) : Object(err).constructor?.name ?? 'unknown' })
// Every call also checks that the argv it was given is left exactly as it was (own keys, attributes, values by identity,
// extensibility; Set contents in order), on the success and the error path alike.
const objectState = (o) => ({ proto: Object.getPrototypeOf(o), extensible: Object.isExtensible(o), entries: Reflect.ownKeys(o).map((k) => [k, Object.getOwnPropertyDescriptor(o, k)]) })
const isObject = (v) => v !== null && (typeof v === 'object' || typeof v === 'function')
const argvState = (argv) => {
  if (!isObject(argv)) return { primitive: true }
  const state = objectState(argv)
  const set = argv instanceof Set ? [...argv] : null
  // Object-valued elements (own property values and Set members) are checked one level deep as well.
  const inner = [...state.entries.map(([, d]) => d.value), ...(set ?? [])].filter(isObject).map((v) => [v, objectState(v)])
  return { ...state, set, inner }
}
const sameObjectState = (a, b) => a.proto === b.proto && a.extensible === b.extensible && a.entries.length === b.entries.length
  && a.entries.every(([k, d], i) => Object.is(k, b.entries[i][0]) && sameDescriptor(d, b.entries[i][1]))
const sameDescriptor = (a, b) => !!a && !!b && ['value', 'get', 'set', 'writable', 'enumerable', 'configurable'].every((f) => Object.is(a[f], b[f]))
const argvUntouched = (before, argv) => {
  if (before.primitive) return true
  const after = argvState(argv)
  return sameObjectState(before, after)
    && (before.set === null ? after.set === null : after.set !== null && before.set.length === after.set.length && before.set.every((v, i) => Object.is(v, after.set[i])))
    && before.inner.every(([v, state]) => sameObjectState(state, objectState(v)))
}
export function callResult(fn, argv, defaultPodcastDir) {
  const before = argvState(argv)
  let threw = false, returned, thrown
  try { returned = fn(argv, defaultPodcastDir) } catch (err) { threw = true; thrown = err }
  const result = threw ? thrownEncoding(thrown) : { value: encodeResult(returned) }
  return { ...result, argvUntouched: argvUntouched(before, argv) }
}
// A fresh result object per call, and the argv array the caller passes in is left exactly as it was.
export function shapeFacts(fn) {
  const argv = ['ep62', '--podcast-dir', '/srv/p'], before = [...argv]
  const a = fn(argv, '/srv/default'), b = fn(argv, '/srv/default')
  return { fresh: a !== b, argvUnchanged: argv.length === before.length && argv.every((v, i) => v === before[i]) && Reflect.ownKeys(argv).length === before.length + 1,
    argvExtensible: Object.isExtensible(argv), resultFrozen: Object.isFrozen(a) }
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
const DIR = '/srv/p', DEFAULT = '/srv/default'
export function nearMissCalls() {
  const out = []
  const push = (argv, dflt, rule) => out.push([argv, dflt, rule])
  // Episode token: every variant alone, before the flag pair and after it.
  for (const base of ['ep62', 'EP62', 'ep0']) {
    const seen = new Set([base])
    const add = (v, how) => { if (seen.has(v)) return; seen.add(v); for (const argv of [[v], [v, '--podcast-dir', DIR], ['--podcast-dir', DIR, v]]) push(argv, DEFAULT, `episode-${how}`) }
    variants(base, add)
    for (const v of [' ' + base, base + ' ', base + '\n', '\n' + base, base + '\r', base + '\u0000', base.slice(0, 2) + '-' + base.slice(2), base.slice(0, 2) + '_' + base.slice(2), base.slice(0, 2) + ' ' + base.slice(2),
      base + '.', base + 'a', 'a' + base, base + base, base + '0', base + '00', base + '000', base + '1234567890', base.slice(0, 2) + '0'.repeat(30) + base.slice(2), base.slice(0, 2) + '9'.repeat(100) + base.slice(2), base.toUpperCase(), base.toLowerCase(), base[0].toUpperCase() + base.slice(1), base.slice(0, 2), base.slice(2), `${base},ep63`, `--${base}`, `${base}=`]) add(v, 'whole')
  }
  // Flag spelling.
  const flagSeen = new Set(['--podcast-dir'])
  const addFlag = (v, how) => { if (flagSeen.has(v)) return; flagSeen.add(v); push(['ep62', v, DIR], DEFAULT, `flag-${how}`) }
  variants('--podcast-dir', addFlag)
  for (const v of ['--podcast-dir=', '--podcast-dir=/srv/p', '--podcastdir', '--podcast_dir', '-podcast-dir', '---podcast-dir', '--Podcast-Dir', '--PODCAST-DIR', '--podcast-dir ', ' --podcast-dir', '--podcast-dir\n', '--dir', '--podcast', '-p'])
    addFlag(v, 'whole')
  // Directory value.
  for (const ch of GENERAL) for (const v of [DIR + ch, ch + DIR, '/srv' + ch + '/p']) push(['ep62', '--podcast-dir', v], DEFAULT, 'dir-char')
  for (const v of ['', ' ', '.', '..', '/', '//', 'rel', './rel', '../rel', '/srv/p/', '/srv//p', '/srv/./p', '/srv/x/../p', '~', '~/p', 'ep63', 'EP63', '--podcast-dir', '-', 'C:\\p'])
    push(['ep62', '--podcast-dir', v], DEFAULT, 'dir-shape')
  // Token arrangement: every sequence of up to four tokens from a small alphabet, under five defaults.
  const TOKENS = ['ep62', 'ep63', '--podcast-dir', DIR, '/srv/q', 'x']
  const sequences = [[]]
  for (let len = 1; len <= 4; len++) for (let n = 0; n < TOKENS.length ** len; n++) { const seq = []; for (let k = 0, m = n; k < len; k++, m = Math.floor(m / TOKENS.length)) seq.push(TOKENS[m % TOKENS.length]); sequences.push(seq) }
  for (const dflt of [DEFAULT, undefined, '', 'rel', 0]) for (const seq of sequences) push(seq, dflt, 'arrangement')
  return out
}
const tag = (v) => v === undefined ? '\u0000undefined' : typeof v === 'function' ? `\u0000function:${v.toString()}` : v
export const callsJson = (calls) => JSON.stringify(calls, (k, v) => tag(v))
// Results also record object identity across the whole run (every call must return a new object).
export function nearMissDigest(fn, calls) {
  const hash = crypto.createHash('sha256'), counts = {}, ids = new Map()
  const id = (o) => { if (!ids.has(o)) ids.set(o, ids.size); return ids.get(o) }
  for (const [argv, dflt, rule] of calls) {
    const before = argvState(argv)
    let threw = false, returned, thrown
    try { returned = fn(argv, dflt) } catch (err) { threw = true; thrown = err }
    const result = threw ? thrownEncoding(thrown) : { id: isObject(returned) ? id(returned) : null, value: encodeResult(returned) }
    result.argvUntouched = argvUntouched(before, argv)
    const key = `${rule.split('-')[0]}:${'value' in result ? 'value' : result.throws}`
    counts[key] = (counts[key] || 0) + 1
    hash.update(JSON.stringify(result) + '\n')
  }
  return { sha256: hash.digest('hex'), counts }
}
