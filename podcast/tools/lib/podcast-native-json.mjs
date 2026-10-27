import { TextDecoder } from 'node:util'

const decoder = new TextDecoder('utf-8', { fatal: true })

export function hasExactKeys(value, keys) {
  if (value === null || typeof value !== 'object' || Array.isArray(value) || !Array.isArray(keys)) return false
  const actual = Reflect.ownKeys(value)
  return new Set(keys).size === keys.length && actual.length === keys.length &&
    actual.every(key => typeof key === 'string' && keys.includes(key))
}

export function parseNativeJson(bytes, { code = 'NATIVE_JSON_INVALID' } = {}) {
  const bad = (detail, cause) => {
    throw Object.assign(new Error(`${code}${detail ? ` ${detail}` : ''}`, { cause }), { code })
  }
  let source, result
  try {
    const raw = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes)
    // TextDecoder consumes a leading UTF-8 BOM by default; inspect the bytes first.
    if (raw.length >= 3 && raw[0] === 0xef && raw[1] === 0xbb && raw[2] === 0xbf) bad('BOM')
    source = decoder.decode(raw)
    // JSON.parse supplies the grammar, including precisely SP, HT, CR and LF.
    // It preserves __proto__ as an own data property, without invoking a setter.
    result = JSON.parse(source)
  } catch (cause) {
    if (cause?.code === code) throw cause
    bad('syntax or UTF-8', cause)
  }

  // Inspect the same grammar-checked text with one decoded key set per object.
  const stack = []
  for (const match of source.matchAll(/"(?:\\[\s\S]|[^"\\])*"|[{}\[\],:]|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/gu)) {
    const token = match[0], frame = stack.at(-1)
    if (token === '{') stack.push({ keys: new Set(), expectingKey: true })
    else if (token === '[') stack.push({ keys: null })
    else if (token === '}' || token === ']') stack.pop()
    else if (frame?.keys && token === ',') frame.expectingKey = true
    else if (frame?.keys && token === ':') frame.expectingKey = false
    else if (token.startsWith('"')) {
      if (frame?.keys && frame.expectingKey) {
        const key = JSON.parse(token)
        if (frame.keys.has(key)) bad('duplicate key')
        frame.keys.add(key)
      }
    } else if (/^[\d-]/u.test(token) && !Number.isFinite(Number(token))) bad('nonfinite number')
  }
  return result
}
