import { TextDecoder } from 'node:util'

const decoder = new TextDecoder('utf-8', { fatal: true })

export function hasExactKeys(value, keys) {
  return value !== null && typeof value === 'object' && !Array.isArray(value) &&
    JSON.stringify(Object.keys(value).sort()) === JSON.stringify([...keys].sort())
}

export function parseNativeJson(bytes, { code = 'NATIVE_JSON_INVALID' } = {}) {
  let source
  try { source = decoder.decode(Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes)) }
  catch (cause) { throw Object.assign(new Error(code, { cause }), { code }) }
  const bad = (detail = '') => { throw Object.assign(new Error(`${code}${detail ? ` ${detail}` : ''}`), { code }) }
  if (source.startsWith('\uFEFF')) bad('BOM')
  let at = 0
  const ws = () => { while (/\s/u.test(source[at] ?? '')) at++ }
  const value = () => {
    ws(); const c = source[at]
    if (c === '{') return object()
    if (c === '[') return array()
    if (c === '"') return string()
    for (const [word, result] of [['true', true], ['false', false], ['null', null]]) {
      if (source.startsWith(word, at)) { at += word.length; return result }
    }
    const match = source.slice(at).match(/^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/u)
    if (!match) bad(`token@${at}`)
    at += match[0].length
    const result = Number(match[0])
    if (!Number.isFinite(result)) bad('nonfinite')
    return result
  }
  const string = () => {
    const start = at++
    while (at < source.length) {
      const c = source[at++]
      if (c === '"') {
        const literal = source.slice(start, at)
        if (/\\u(?:[dD][89aAbB][0-9a-fA-F]{2})(?!\\u[dD][c-fC-F][0-9a-fA-F]{2})/u.test(literal)) bad('surrogate')
        try { return JSON.parse(literal) } catch { bad('string') }
      }
      if (c === '\\') at++
      else if (c.charCodeAt(0) < 0x20) bad('control')
    }
    bad('string-eof')
  }
  const object = () => {
    at++; ws(); const out = {}; const seen = new Set()
    if (source[at] === '}') { at++; return out }
    while (true) {
      ws(); if (source[at] !== '"') bad('object-key')
      const key = string(); if (seen.has(key)) bad(`duplicate:${key}`); seen.add(key)
      ws(); if (source[at++] !== ':') bad('colon')
      out[key] = value(); ws()
      if (source[at] === '}') { at++; return out }
      if (source[at++] !== ',') bad('comma')
    }
  }
  const array = () => {
    at++; ws(); const out = []
    if (source[at] === ']') { at++; return out }
    while (true) {
      out.push(value()); ws()
      if (source[at] === ']') { at++; return out }
      if (source[at++] !== ',') bad('comma')
    }
  }
  const result = value(); ws(); if (at !== source.length) bad(`trailing@${at}`)
  return result
}
