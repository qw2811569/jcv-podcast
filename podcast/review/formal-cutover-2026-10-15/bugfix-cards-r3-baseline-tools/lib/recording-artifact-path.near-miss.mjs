// Deterministic near-miss [episodeDir, rel, rule] triples for safeArtifactPath. Character families are
// defined by Unicode properties and code-point rules over the BMP (Node 24.13.1, Unicode 17.0), not
// hand-picked lists; the only listed characters are PROBES (glyph look-alikes named in reviews, not a
// closed family). Copied verbatim into fixtures.
const BMP = []
for (let c = 0; c < 0x10000; c++) if (c < 0xd800 || c > 0xdfff) BMP.push(String.fromCharCode(c))
const byProperty = (prop) => { const re = new RegExp(`^\\p{${prop}}$`, 'u'); return BMP.filter((ch) => re.test(ch)) }
const ASCII = BMP.slice(0x20, 0x7f)
const DIGIT_VALUE = new Map()
const DIGITS = byProperty('Nd')
for (let i = 0, run = 0; i < DIGITS.length; i++) {
  run = i > 0 && run < 9 && DIGITS[i].charCodeAt(0) === DIGITS[i - 1].charCodeAt(0) + 1 ? run + 1 : 0
  DIGIT_VALUE.set(DIGITS[i], String(run))
}
// Every General_Category value, and every binary property ECMAScript (and Node 24.13.1) accepts in \p{...}.
const GENERAL_CATEGORIES = ['Lu', 'Ll', 'Lt', 'Lm', 'Lo', 'Mn', 'Mc', 'Me', 'Nd', 'Nl', 'No', 'Pc', 'Pd', 'Ps', 'Pe', 'Pi', 'Pf', 'Po', 'Sm', 'Sc', 'Sk', 'So', 'Zs', 'Zl', 'Zp', 'Cc', 'Cf', 'Cs', 'Co', 'Cn']
const BINARY_PROPERTIES = ['ASCII', 'ASCII_Hex_Digit', 'Alphabetic', 'Any', 'Assigned', 'Bidi_Control', 'Bidi_Mirrored', 'Case_Ignorable', 'Cased', 'Changes_When_Casefolded', 'Changes_When_Casemapped',
  'Changes_When_Lowercased', 'Changes_When_NFKC_Casefolded', 'Changes_When_Titlecased', 'Changes_When_Uppercased', 'Dash', 'Default_Ignorable_Code_Point', 'Deprecated', 'Diacritic', 'Emoji', 'Emoji_Component',
  'Emoji_Modifier', 'Emoji_Modifier_Base', 'Emoji_Presentation', 'Extended_Pictographic', 'Extender', 'Grapheme_Base', 'Grapheme_Extend', 'Hex_Digit', 'IDS_Binary_Operator', 'IDS_Trinary_Operator', 'ID_Continue',
  'ID_Start', 'Ideographic', 'Join_Control', 'Logical_Order_Exception', 'Lowercase', 'Math', 'Noncharacter_Code_Point', 'Pattern_Syntax', 'Pattern_White_Space', 'Quotation_Mark', 'Radical', 'Regional_Indicator',
  'Sentence_Terminal', 'Soft_Dotted', 'Terminal_Punctuation', 'Unified_Ideograph', 'Uppercase', 'Variation_Selector', 'White_Space', 'XID_Continue', 'XID_Start']
const endpoints = (prop) => { const re = new RegExp(`^\\p{${prop}}$`, 'u'); return [BMP.find((ch) => re.test(ch)), BMP.findLast((ch) => re.test(ch))].filter((ch) => ch !== undefined) }
const PROBES = { '/': ['\u2044', '\u2215', '\u2571', '\u29f8'], '\\': ['\u00a5', '\u20a9', '\u2216', '\u2572', '\u29f5', '\u29f9'], '.': ['\u2e33', '\u3002', '\uff61'] }
const folds = (ch) => { const k = ch.normalize('NFKC'); return [k, ch.normalize('NFKD').replace(/\p{M}/gu, ''), ch.toLowerCase(), ch.toUpperCase(), k.toLowerCase(), k.toUpperCase()] }
const LOOKALIKE = new Map(ASCII.map((t) => [t, new Set()]))
for (const ch of BMP) {
  const c = ch.charCodeAt(0)
  if (c < 0x80) continue
  for (const f of folds(ch)) if (LOOKALIKE.has(f)) LOOKALIKE.get(f).add(ch)
  if (DIGIT_VALUE.has(ch)) LOOKALIKE.get(DIGIT_VALUE.get(ch)).add(ch)
  const low = c > 0xff ? c & 0xff : c & 0x7f
  if (low >= 0x20 && low < 0x7f) LOOKALIKE.get(String.fromCharCode(low)).add(ch)
}
// Lone surrogate code units are outside BMP above but still collide by low byte.
for (let c = 0xd800; c <= 0xdfff; c++) if ((c & 0xff) >= 0x20 && (c & 0xff) < 0x7f) LOOKALIKE.get(String.fromCharCode(c & 0xff)).add(String.fromCharCode(c))
for (const [t, chs] of Object.entries(PROBES)) for (const ch of chs) LOOKALIKE.get(t).add(ch)
const lookalikes = (t) => [...new Set([t, t.toLowerCase(), t.toUpperCase()].flatMap((x) => [...(LOOKALIKE.get(x) ?? [])]))].sort()
export const NEAR_MISS_FAMILY_CHARS = {
  ascii: ASCII,
  control: byProperty('Cc'),
  whitespace: byProperty('White_Space'),
  ignorable: byProperty('Default_Ignorable_Code_Point'),
  dash: byProperty('Dash'),
  mark: byProperty('M'),
  surrogate: ['\ud800', '\udbff', '\udc00', '\udfff', '\ufffd'],
  category: [...new Set([...GENERAL_CATEGORIES, ...BINARY_PROPERTIES].flatMap(endpoints))].sort(),
  lookalike: [...new Set([...LOOKALIKE.values()].flatMap((s) => [...s]))].sort(),
}
const FAMILY_OF = new Map()
for (const [family, chars] of Object.entries(NEAR_MISS_FAMILY_CHARS)) if (family !== 'lookalike') for (const ch of chars) if (!FAMILY_OF.has(ch)) FAMILY_OF.set(ch, family)
const GENERAL = [...FAMILY_OF.keys()].sort()
const encodings = (ch) => {
  const c = ch.charCodeAt(0), h = c.toString(16), h2 = h.padStart(2, '0'), h4 = h.padStart(4, '0')
  const pct = c < 0x80 ? ['%' + h2, '%' + h2.toUpperCase(), '%25' + h2] : [encodeURIComponent(ch), encodeURIComponent(ch).toLowerCase(), encodeURIComponent(ch).replace(/%/g, '%25')]
  return [...pct, '%u' + h4, '&#' + c + ';', '&#x' + h + ';', '\\u' + h4, '\\u{' + h + '}', ...(c < 0x100 ? ['\\x' + h2] : [])]
}
const wholeVariants = (name) => [name.toUpperCase(), name.toLowerCase(), [...name].sort().join(''), [...name].reverse().join(''), name.normalize('NFD'), name.normalize('NFC'), name.normalize('NFKC'),
  name.normalize('NFKD'), encodeURIComponent(name), encodeURIComponent(name).toLowerCase(), name + '0', '0' + name, name + '.0', '.0' + name, name + name, name + '.', name + '..']
const SEPARATORS = [...new Set(['%2F', '%2f', '%5C', '%5c', '%252F', '%252f', ...ASCII.filter((ch) => !/[A-Za-z0-9/]/.test(ch)), ...lookalikes('/'), ...lookalikes('\\')])]
const INSIDE = [...new Set([...GENERAL, ...['*', '?', '[', ']', '/', '.', '\\'].flatMap(lookalikes)])]
export function nearMissPairs() {
  const out = [], seenByDir = new Map()
  const adder = (dir) => {
    if (!seenByDir.has(dir)) seenByDir.set(dir, new Set())
    const seen = seenByDir.get(dir)
    return (rel, rule) => { if (!seen.has(rel)) { seen.add(rel); out.push([dir, rel, rule]) } }
  }
  const around = (dir, parent, name, mode) => {
    const add = adder(dir)
    const names = new Map()
    const put = (n, rule) => { if (n !== name && !names.has(n)) names.set(n, rule) }
    const at = (i, s, skip) => name.slice(0, i) + s + name.slice(i + skip)
    if (mode === 'full') {
      for (const ch of GENERAL) for (let i = 0; i < name.length; i++) put(at(i, ch, 1), 'substitute:' + FAMILY_OF.get(ch))
      for (const ch of GENERAL) for (let i = 0; i <= name.length; i++) put(at(i, ch, 0), 'insert:' + FAMILY_OF.get(ch))
    }
    if (mode !== 'self') for (let i = 0; i < name.length; i++) for (const ch of lookalikes(name[i])) put(at(i, ch, 1), 'lookalike')
    if (mode !== 'self') for (let i = 0; i < name.length; i++) for (const e of encodings(name[i])) put(at(i, e, 1), 'encode')
    if (mode === 'full') {
      for (let i = 0; i < name.length; i++) put(at(i, '', 1), 'delete')
      for (let i = 0; i + 1 < name.length; i++) put(at(i, name[i + 1] + name[i], 2), 'swap')
      for (const v of wholeVariants(name)) put(v, 'whole')
    }
    for (const [n, rule] of names) for (const r of [`../${n}`, `../${n}/a.json`, `${parent}/${n}`]) add(r, rule)
    if (mode === 'full') {
      for (const sep of SEPARATORS) for (const r of [`${parent}${sep}${name}`, `../${name}${sep}a.json`, dir.split('/').join(sep), `${dir}${sep}a.json`, `..${sep}${name}`]) add(r, 'separator')
      for (const ch of INSIDE) for (const r of [`a${ch}.json`, ch, `sub/${ch}x.json`]) add(r, 'inside')
      for (const r of ['..a', '...', '..json', 'a..', 'sub/..x', '.hidden', 'a/.', 'a/..', 'a/../..', ...wholeVariants('a.json')]) add(r, 'inside')
    }
    for (const r of [name, `./${name}`, `../${name}`, `../${name}/`, `../${name}/.`, dir, `${dir}/`, `${dir}/.`, `${dir}/a.json`, `${dir}/./a.json`, parent, `${parent}/`, '.', './', 'a.json', './a.json', '..', '../..', '/',
      `${dir}/..`, `${dir}/../${name}`, `${parent}//${name}`, `${parent}/./${name}`]) add(r, 'self')
    const segments = dir.split('/')
    for (let k = 2; k < segments.length; k++) for (const r of ['/' + segments.slice(k).join('/'), '/' + segments.slice(k).join('/') + '/a.json']) add(r, 'self')
  }
  // Inside names carrying every look-alike character and every encoding of every ASCII character (return-value side).
  const insideAll = (dir) => {
    const add = adder(dir)
    for (const ch of NEAR_MISS_FAMILY_CHARS.lookalike) add(`a${ch}.json`, 'inside')
    for (const ch of ASCII) for (const e of encodings(ch)) add(`a${e}.json`, 'inside')
  }
  around('/srv/podcast/ep62', '/srv/podcast', 'ep62', 'full')
  around('/srv/podcast/\u00e9pisode', '/srv/podcast', '\u00e9pisode', 'full')
  around('/srv/podcast/e\u0301pisode', '/srv/podcast', 'e\u0301pisode', 'full')
  around('/srv/podcast.v1/ep(62)+', '/srv/podcast.v1', 'ep(62)+', 'full')
  around('/srv/jcv-podcast/\u97ed\u83dc\u4e4b\u8072/ep62', '/srv/jcv-podcast/\u97ed\u83dc\u4e4b\u8072', 'ep62', 'full')
  around('/srv/jcv-podcast', '/srv', 'jcv-podcast', 'full')
  around('/srv/my podcast/ep 62', '/srv/my podcast', 'ep 62', 'full')
  around('/srv/podcast/wk-62', '/srv/podcast', 'wk-62', 'full')
  around('/srv/podcast/ep\ufffd62', '/srv/podcast', 'ep\ufffd62', 'full')
  around('/srv/Podcast/EP62', '/srv/Podcast', 'EP62', 'full')
  around('/srv/podcast/ep62 ', '/srv/podcast', 'ep62 ', 'full')
  around('/srv/podcast/abcdefghijklmnopqrstuvwxyz0123456789', '/srv/podcast', 'abcdefghijklmnopqrstuvwxyz0123456789', 'lookalike')
  const punctuation = ASCII.filter((ch) => !/[A-Za-z0-9/*?[\]]/.test(ch)).join('')
  around(`/srv/podcast/${punctuation}`, '/srv/podcast', punctuation, 'lookalike')
  insideAll('/srv/podcast/ep62')
  around('/srv/./podcast/ep62', '/srv/./podcast', 'ep62', 'self')
  around('/srv//podcast/ep62', '/srv//podcast', 'ep62', 'self')
  around('/srv/x/../podcast/ep62', '/srv/x/../podcast', 'ep62', 'self')
  around('/srv/podcast/ep62/.', '/srv/podcast/ep62', '.', 'self')
  return out
}
// Classifies one call result for the near-miss set. Copied verbatim into fixtures.
export function nearMissKind(fn, path, dir, rel) {
  let value, error
  try { value = fn(dir, rel) } catch (err) { error = err }
  if (error === undefined) return value === path.resolve(dir, rel) ? 'A' : 'a'
  if (error.constructor === Error && error.message === `canonical_files 逃出本集目錄：「${rel}」`) return 'X'
  if (error.constructor === Error && error.message === `canonical_files 只能是明確檔名，收到「${String(rel)}」`) return 'G'
  return 'e'
}
