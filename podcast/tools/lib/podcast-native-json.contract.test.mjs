import assert from 'node:assert/strict'
import { contractCase, EXPECTED, HarnessError, requireError } from '../testlib/native-writer-contract-fixture.mjs'

async function api(context) {
  try { return await import('./podcast-native-json.mjs') }
  catch (cause) { throw new HarnessError('JSON module load failed', { cause }) }
}
function rejected(context, parser, bytes, label) {
  let error
  try { parser(bytes) } catch (cause) { error = cause }
  context.artifact(label + '.json', { inputBase64: bytes.toString('base64'), error: error ?
    { name: error.name, code: error.code, message: error.message, stack: error.stack } : null })
  context.check(() => { assert.ok(error, 'actual parser must refuse ' + label); assert.equal(error.code, 'NATIVE_JSON_INVALID') }, label)
}
for (const id of EXPECTED.required_case_ids.filter(value => value.startsWith('J-'))) {
  contractCase(id, async (context, t) => {
    const { parseNativeJson, hasExactKeys } = await api(context)
    if (id === 'J-LEGAL-UTF8') {
      const bytes = Buffer.from(' \t\r\n{"b":2,"a":"奎叔","nested":[true,null,{"x":-2.5}]} \n')
      const value = parseNativeJson(bytes)
      context.artifact('actual.json', { inputBase64: bytes.toString('base64'), value })
      assert.deepEqual(value, { b: 2, a: '奎叔', nested: [true, null, { x: -2.5 }] })
      assert.equal(hasExactKeys({ b: 2, a: 1 }, ['a', 'b']), true)
    } else if (id === 'J-LEGAL-ESCAPES') {
      const bytes = Buffer.from('{"text":"\\\\uD800 / \\"quote\\" 韭菜","line":"a\\nb","slash":"\\/"}')
      const value = parseNativeJson(bytes)
      context.artifact('actual.json', { inputBase64: bytes.toString('base64'), value })
      assert.deepEqual(value, { text: '\\uD800 / "quote" 韭菜', line: 'a\nb', slash: '/' })
    } else if (id === 'J-EXACT-KEYS') {
      const values = [
        [hasExactKeys({ a: 1, b: 2 }, ['b', 'a']), true],
        [hasExactKeys({ a: 1, b: 2, extra: 3 }, ['a', 'b']), false],
        [hasExactKeys(Object.create({ a: 1 }), ['a']), false],
        [hasExactKeys(null, []), false], [hasExactKeys([], []), false],
      ]
      context.artifact('actual.json', { values })
      for (const [actual, expected] of values) context.check(() => assert.equal(actual, expected), 'own exact keys')
    } else if (id === 'J-BOM') {
      const bytes = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from('{}')])
      rejected(context, parseNativeJson, bytes, 'bom')
      let error
      try { parseNativeJson(bytes, { code: 'CONTRACT_CUSTOM_JSON' }) } catch (cause) { error = cause }
      context.artifact('custom-code.json', { code: error?.code, message: error?.message })
      context.check(() => assert.equal(error?.code, 'CONTRACT_CUSTOM_JSON'), 'custom error code')
    } else if (id === 'J-UTF8-INVALID') {
      rejected(context, parseNativeJson, Buffer.from([0xc3, 0x28]), 'invalid-pair')
      rejected(context, parseNativeJson, Buffer.from([0xc0, 0x80]), 'overlong')
    } else if (id === 'J-DUPLICATE') {
      rejected(context, parseNativeJson, Buffer.from('{"a":1,"a":2}'), 'duplicate')
    } else if (id === 'J-DUPLICATE-ESCAPED') {
      rejected(context, parseNativeJson, Buffer.from('{"a":1,"\\u0061":2}'), 'escaped-duplicate')
    } else if (id === 'J-DUPLICATE-NESTED') {
      rejected(context, parseNativeJson, Buffer.from('{"outer":[{"x":{"a":1,"a":2}}]}'), 'nested-duplicate')
    } else if (id === 'J-UNICODE-WHITESPACE') {
      for (const [name, character] of [['nbsp', '\u00a0'], ['feff', '\ufeff'], ['line-separator', '\u2028']]) {
        rejected(context, parseNativeJson, Buffer.from('{' + character + '"a":1}'), name)
        const bytes = Buffer.from('{"s":"' + character + '"}')
        const actual = parseNativeJson(bytes)
        context.artifact(name + '-inside.json', { actual })
        context.check(() => assert.equal(actual.s, character), name + ' legal string')
      }
    } else if (id === 'J-PROTO-OWN') {
      const originalKeys = Reflect.ownKeys(Object.prototype)
      const value = parseNativeJson(Buffer.from('{"__proto__":{"polluted":true},"ok":2}'))
      context.artifact('actual.json', { ownKeys: Object.keys(value), ownProto: Object.hasOwn(value, '__proto__'),
        inheritedPolluted: value.polluted ?? null, serialized: JSON.stringify(value) })
      context.check(() => assert.equal(Object.hasOwn(value, '__proto__'), true), 'proto own property')
      context.check(() => assert.equal(value.polluted, undefined), 'no inherited pollution')
      context.check(() => assert.deepEqual(Reflect.ownKeys(Object.prototype), originalKeys), 'global prototype unchanged')
      const f = await context.fixture(t)
      const result = await context.call({ operation: 'request', podcastDir: f.root,
        request: { ...f.request, ['__proto__']: { polluted: true } } })
      context.check(() => requireError(result, 'NATIVE_WRITER_REQUEST_INVALID'), 'closed K extra own property')
    } else if (id === 'J-NONFINITE') {
      for (const [name, value] of [['positive', '1e999'], ['negative', '-1e999'], ['malformed', '01']]) {
        rejected(context, parseNativeJson, Buffer.from('{"x":' + value + '}'), name)
      }
      const actual = parseNativeJson(Buffer.from('{"x":1.25e3}'))
      context.artifact('finite-positive.json', { actual })
      context.check(() => assert.deepEqual(actual, { x: 1250 }), 'finite positive')
    } else {
      throw new HarnessError('JSON case missing actual implementation: ' + id)
    }
  })
}
