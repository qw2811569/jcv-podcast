// Decodes JSON case specs into call arguments and encodes call results. Copied verbatim into fixtures.
export const SYMBOL_ARG = Symbol.for('recording-producer-command-arg')
export const valueFromSpec = (spec) => 's' in spec ? spec.s : 'num' in spec ? spec.num : 'null' in spec ? null : 'undef' in spec ? undefined : 'bool' in spec ? spec.bool
  : 'obj' in spec ? Object.fromEntries(Object.entries(spec.obj).map(([k, v]) => [k, valueFromSpec(v)])) : 'arr' in spec ? spec.arr.map(valueFromSpec)
  : 'sym' in spec ? SYMBOL_ARG : 'strobj' in spec ? new String(spec.strobj) : (() => { throw Error('bad spec') })()
export const encodeValue = (v) => typeof v === 'string' ? { s: v } : typeof v === 'number' ? { num: v } : v === null ? { null: 1 } : v === undefined ? { undef: 1 }
  : typeof v === 'boolean' ? { bool: v } : typeof v === 'symbol' ? { sym: v === SYMBOL_ARG ? 1 : 0 } : Array.isArray(v) ? { arr: v.map(encodeValue) }
  : v instanceof String ? { strobj: String(v) } : typeof v === 'object' ? { obj: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, encodeValue(x)])) } : (() => { throw Error('cannot encode') })()
export function callResult(fn, id, options) {
  try { return { value: encodeValue(fn(id, options)) } } catch (err) { return err.constructor === Error ? { throws: 'Error', message: err.message } : { throws: err.constructor.name } }
}
