// Case decoding, call recording, near-miss inputs and digest for the recording checker's segmentVisibleText, built from the
// artifact-path character families (Unicode properties over the BMP, Node 24.13.1, Unicode 17.0). Copied verbatim into lib.
import crypto from 'node:crypto'
import { NEAR_MISS_FAMILY_CHARS as F } from './recording-artifact-path.near-miss.mjs'

export const SYMBOL_VALUE = Symbol.for('recording-segment-text-value')
export const INJECTED_MESSAGE = 'recording-segment-text injected failure'
const isObject = (v) => v !== null && (typeof v === 'object' || typeof v === 'function')
const deepFreeze = (v) => { if (isObject(v) && !Object.isFrozen(v)) { Object.freeze(v); for (const k of Reflect.ownKeys(v)) deepFreeze(v[k]) } return v }
export const valueFromSpec = (spec) => 's' in spec ? spec.s : 'num' in spec ? spec.num : 'numstr' in spec ? Number(spec.numstr) : 'big' in spec ? BigInt(spec.big)
  : 'null' in spec ? null : 'undef' in spec ? undefined : 'bool' in spec ? spec.bool : 'sym' in spec ? SYMBOL_VALUE
  : 'strobj' in spec ? new String(spec.strobj) : 'valueof' in spec ? { valueOf: () => spec.valueof, ...('tostr' in spec ? { toString: () => spec.tostr } : {}) } : 'tostr' in spec ? { toString: () => spec.tostr }
  : 'arr' in spec ? spec.arr.map(valueFromSpec) : 'set' in spec ? new Set(spec.set.map(valueFromSpec)) : 'frozen' in spec ? deepFreeze(valueFromSpec(spec.frozen))
  : 'obj' in spec ? Object.fromEntries(Object.entries(spec.obj).map(([k, v]) => [k, valueFromSpec(v)])) : (() => { throw Error('bad spec') })()
// A case is { contract, episodeDir, segmentNumber, draft } value specs; draftThrows 'error' or 'value' makes readDraft throw instead.
export const inputFromSpec = (spec) => ({ contract: valueFromSpec(spec.contract), episodeDir: valueFromSpec(spec.episodeDir), segmentNumber: valueFromSpec(spec.segmentNumber),
  draft: 'draft' in spec ? valueFromSpec(spec.draft) : undefined, ...('draftThrows' in spec ? { draftThrows: spec.draftThrows } : {}) })

const tagValue = (v) => v === undefined ? '\u0000undefined' : typeof v === 'symbol' ? '\u0000symbol' : typeof v === 'bigint' ? `\u0000bigint:${v}`
  : typeof v === 'number' && (!Number.isFinite(v) || Object.is(v, -0)) ? `\u0000number:${Object.is(v, -0) ? '-0' : v}`
  : isObject(v) ? `\u0000${typeof v}:${Object.prototype.toString.call(v)}` : v
// A thrown value counts as a built-in error class only if it is a real error object (Error.isError, which a look-alike
// object cannot fake) whose prototype is that class's own prototype; anything else is recorded as what it is.
const ERROR_CLASSES = [Error, TypeError, RangeError, SyntaxError, ReferenceError, EvalError, URIError]
const thrownEncoding = (err) => {
  const cls = Error.isError(err) ? ERROR_CLASSES.find((E) => Object.getPrototypeOf(err) === E.prototype) : undefined
  return cls === Error ? { throws: 'Error', message: err.message } : cls ? { throws: cls.name } : { throws: Error.isError(err) ? 'other-error' : 'not-an-error', value: tagValue(err) }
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
// The call goes through a fresh readDraft that records every call: its this value, all of its arguments, and whether the
// first argument is the episodeDir it was given (identity); the call is made first and encoded afterwards, so an encoding
// problem can never pass for a throw.
export function callResult(fn, input) {
  const watched = [input.contract, input.episodeDir, input.segmentNumber, input.draft]
  const before = watched.map((v) => deepState(v))
  const calls = []
  const injected = input.draftThrows === 'error' ? Error(INJECTED_MESSAGE) : input.draftThrows === 'value' ? INJECTED_MESSAGE : undefined
  const readDraft = function (...args) {
    calls.push({ self: tagValue(this), args: args.map(tagValue), sameEpisodeDir: Object.is(args[0], input.episodeDir) })
    if (injected !== undefined) throw injected
    return input.draft
  }
  let threw = false, returned, thrown
  try { returned = fn(input.contract, input.episodeDir, input.segmentNumber, readDraft) } catch (err) { threw = true; thrown = err }
  const outcome = !threw ? { returned: tagValue(returned) } : injected !== undefined && thrown === injected ? { throws: 'injected' } : thrownEncoding(thrown)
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
const LINK = 'a [x](y) b', HEAD2 = '## S2'
const draftOf = ({ link = LINK, head2 = HEAD2, last = 'd', end = '\n' } = {}) => ['# T', 'intro', '## S1', link, head2, 'c', '## S3', last].join('\n') + end
const role = (n, tokens) => ({ n, heading_lint_any_of: tokens })
const CONTRACTS = {
  c3: () => ({ type: { segment_roles: [role(1, ['S1']), role(2, ['S2']), role(3, ['S3'])] } }),
  c4: () => ({ type: { segment_roles: [role(1, ['S1']), role(2, ['S2']), role(3, ['S3']), role(4, ['S4'])] } }),
  c2: () => ({ type: { segment_roles: [role(1, ['S1']), role(2, ['S2'])] } }),
  c0: () => ({ type: { segment_roles: [] } }),
  unsorted: () => ({ type: { segment_roles: [role(3, ['S3']), role(1, ['S1']), role(2, ['S2'])] } }),
  any: () => ({ type: { segment_roles: [role(1, ['']), role(2, ['']), role(3, [''])] } }),
  frozen: () => deepFreeze({ type: { segment_roles: [role(1, ['S1']), role(2, ['S2']), role(3, ['S3'])] } }),
}
const DRAFTS = {
  full: draftOf(),
  noS3: draftOf().replace('## S3', 'S3'),
  onlyS1: '# T\n## S1\nx\n',
  none: 'no headings\n',
  reversed: '## S2\nb\n## S1\na\n## S3\nd\n',
  sublevel: '## S1\n### S2\nsub\n## S2\nc\n## S3\nd',
  fenced: '## S1\n```\n## S2\n```\nx\n## S2\nc\n## S3\nd',
  comment: '## S1\n<!--\n## S2\n-->\nx <!-- hidden --> y\n## S2\nc\n## S3\nd',
  crlf: draftOf().split('\n').join('\r\n'),
  empty: '',
  noEndNewline: draftOf({ end: '' }),
  dupS1: '## S1\na\n## S1\nb\n## S2\nc\n## S3\nd\n',
  bodyTokens: '## T\nS1 S2 S3 in body\n',
  emptySegments: '## S1\n## S2\n## S3\n',
  mixedLevels: '# S1\n## S2\n### S3\n',
  links: '## S1\n[a](b) and [c](d)\n![e](f)\n[g\nh](i)\n[j](k\nl)\n## S2\nc\n## S3\nd\n',
  four: '## S1\na\n## S2\nb\n## S3\nc\n## S4\nd\n',
}
const LINK_WHOLE = ['[x](y)', '[](y)', '[x]()', '[x] (y)', '[[x]](y)', '[x](y))', '[x](y(z))', '[x\\]y](z)', '[x](y) [z](w)', '\\[x](y)', '![x](y)', '[x](<y>)',
  '[x](y "t")', '[x]', '(y)', '[x][y]', '[x]: y', '[x](y', 'x](y)', '[x(y)', '[x]](y)', '[[x](y)', '[x](()', '[ ](y)', '[x]( )', '[\u00e9](y)', '[e\u0301](y)',
  '[\uff58](y)', '[x](y)[z](w)', '[x](y)\n[z](w)', '[x\ny](z)', '[x](y\nz)', '[x\n## S2\n](y)', '', ' ', '\t', 'a  b', 'a\u00a0b', 'a\u200bb']
const NUMBERS = () => [-1, 0, -0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, NaN, Infinity, -Infinity, '1', '2', '3', '01', ' 2', '', true, false, null, undefined, [], [2], {},
  1n, 2n, 3n, 4n, 0n, new String('2'), { valueOf: () => 2 }, { valueOf: () => 3, toString: () => '1' }, { valueOf: () => 1, toString: () => '0' }, SYMBOL_VALUE]
export function nearMissResults() {
  const out = []
  const push = (input, rule) => out.push([{ episodeDir: 'ep', ...input }, rule])
  const seen = new Set()
  const once = (rule, segmentNumber, opts) => (v, how) => { const key = `${rule}|${segmentNumber}|${v}`; if (seen.has(key)) return; seen.add(key); push({ contract: CONTRACTS.c3(), segmentNumber, draft: draftOf(opts(v)) }, `${rule}-${how}`) }
  // The link line of segment 1: every general family character inserted or substituted at every position, lookalikes, deletions.
  const link = once('link', 1, (v) => ({ link: v }))
  link(LINK, 'base'); variants(LINK, link)
  for (const v of LINK_WHOLE) link(v, 'whole')
  // Every general family character as a whole line, and at the very end of the last segment with no final newline.
  for (const ch of GENERAL) { push({ contract: CONTRACTS.c3(), segmentNumber: 1, draft: draftOf({ link: ch }) }, 'line-alone'); push({ contract: CONTRACTS.c3(), segmentNumber: 3, draft: draftOf({ last: `d${ch}`, end: '' }) }, 'line-last') }
  // The heading that ends segment 1: the same character rules on the line "## S2".
  const head = once('head', 1, (v) => ({ head2: v }))
  variants(HEAD2, head)
  // Shapes: segment numbers x draft structures x contracts; draft values; contract values; episode directories.
  for (const [cname, contract] of Object.entries(CONTRACTS)) for (const draft of Object.values(DRAFTS)) for (const segmentNumber of NUMBERS()) push({ contract: contract(), segmentNumber, draft }, `shape-${cname}`)
  const draftValues = () => [[null], [undefined], [''], [0], [5], [true], [['## S1']], [{}], [new String(draftOf())], [{ toString: () => draftOf() }], [SYMBOL_VALUE], [undefined, 'error'], [undefined, 'value']]
  for (const segmentNumber of [1, 4]) for (const contract of [CONTRACTS.c3, () => undefined]) for (const [draft, draftThrows] of draftValues())
    push({ contract: contract(), segmentNumber, draft, ...(draftThrows ? { draftThrows } : {}) }, 'draftshape')
  const contractValues = () => [undefined, null, 0, 'x', {}, { type: null }, { type: {} }, { type: { segment_roles: null } }, { type: { segment_roles: 'S1' } },
    { type: { segment_roles: new Set([role(1, ['S1']), role(2, ['S2'])]) } }, { type: { segment_roles: [{ heading_lint_any_of: ['S1'] }, { heading_lint_any_of: ['S2'] }] } },
    { type: { segment_roles: [role('2', ['S2']), role('1', ['S1'])] } }, { type: { segment_roles: [{ n: 1 }] } }, { type: { segment_roles: [role(1, 'S1')] } },
    { type: { segment_roles: [role(1, [])] } }, { type: { segment_roles: [role(1, ['S1', 'S2'])] } }, { type: { segment_roles: [role(1, ['S2']), role(2, ['S1'])] } }]
  for (const draft of [draftOf(), null]) for (const segmentNumber of [1, 2]) for (const contract of contractValues()) push({ contract, segmentNumber, draft }, 'contractshape')
  for (const episodeDir of ['ep', '', undefined, null, 0, {}, ['a'], SYMBOL_VALUE]) push({ contract: CONTRACTS.c3(), episodeDir, segmentNumber: 1, draft: draftOf() }, 'dir')
  return out
}
const tag = (k, v) => v === undefined ? '\u0000undefined' : typeof v === 'bigint' ? `\u0000bigint:${v}` : typeof v === 'symbol' ? `\u0000symbol:${v.description}`
  : typeof v === 'number' && (!Number.isFinite(v) || Object.is(v, -0)) ? `\u0000number:${Object.is(v, -0) ? '-0' : v}` : typeof v === 'function' ? `\u0000function:${v}`
  : v instanceof String ? `\u0000String:${v.valueOf()}` : v instanceof Set ? { '\u0000Set': [...v] } : isObject(v) && Object.isFrozen(v) ? { '\u0000frozen': Array.isArray(v) ? [...v] : { ...v } } : v
export const resultsJson = (results) => JSON.stringify(results, tag)
export function nearMissDigest(fn, results) {
  const hash = crypto.createHash('sha256'), counts = {}
  for (const [input, rule] of results) {
    const r = callResult(fn, input)
    const key = `${rule.split('-')[0]}:${'returned' in r ? (r.returned === null ? 'null' : typeof r.returned === 'string' && !r.returned.startsWith('\u0000') ? 'text' : 'other') : r.throws}`
    counts[key] = (counts[key] || 0) + 1
    hash.update(JSON.stringify(r) + '\n')
  }
  return { sha256: hash.digest('hex'), counts }
}
