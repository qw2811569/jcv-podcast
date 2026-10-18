import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { deflateSync } from 'node:zlib'
import test from 'node:test'

// 真 scanline PNG，expected pixels 直接由測試原色陣列給定，不從 decoder 推算。
const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
function crc32(bytes) {
  let crc = 0xffffffff
  for (const byte of bytes) {
    crc ^= byte
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0)
  }
  return (crc ^ 0xffffffff) >>> 0
}
function chunk(type, data = Buffer.alloc(0)) {
  const result = Buffer.alloc(data.length + 12)
  result.writeUInt32BE(data.length); result.write(type, 4, 'ascii'); data.copy(result, 8)
  result.writeUInt32BE(crc32(result.subarray(4, -4)), result.length - 4)
  return result
}
const rows = [
  [0, 17, 250, 0, 255, 128, 64, 127, 99, 1, 201, 255],
  [45, 201, 2, 88, 7, 199, 222, 254, 55, 66, 77, 1],
]
function png({ color = 6, depth = 8, interlace = 0, width = 3, height = 2,
  filter = 0, extra = [], tail = [], raw, compressed, split = false } = {}) {
  const channels = color === 2 ? 3 : 4
  const dataRows = rows.map(row => color === 2 ? row.filter((_, i) => i % 4 !== 3) : row)
  const filtered = []
  for (let y = 0; y < 2; y++) {
    filtered.push(filter)
    for (let i = 0; i < dataRows[y].length; i++) {
      const left = i < channels ? 0 : dataRows[y][i - channels]
      const above = y ? dataRows[y - 1][i] : 0
      const corner = y && i >= channels ? dataRows[y - 1][i - channels] : 0
      // Independent fixture encoder: nearest-to-predictor ordering, ties L/U/UL.
      const near = [left, above, corner].map((value, order) => ({ value, order, distance: Math.abs(left + above - corner - value) }))
        .sort((a, b) => a.distance - b.distance || a.order - b.order)[0].value
      const predictor = [0, left, above, Math.floor((left + above) / 2), near][filter] ?? 0
      filtered.push((dataRows[y][i] - predictor) & 255)
    }
  }
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width); header.writeUInt32BE(height, 4)
  header[8] = depth; header[9] = color; header[12] = interlace
  const packed = compressed ?? deflateSync(raw ?? Buffer.from(filtered))
  const idats = split ? [chunk('IDAT', packed.subarray(0, 3)), chunk('IDAT', packed.subarray(3))] : [chunk('IDAT', packed)]
  return Buffer.concat([signature, chunk('IHDR', header), ...extra, ...idats, ...tail, chunk('IEND')])
}
const decoder = async () => (await import('./png-rgba-decoder.mjs')).decodePngRgba
for (const color of [2, 6]) {
  for (const filter of [0, 1, 2, 3, 4]) {
    test(`PNG color ${color} filter ${filter}: canonical unpremultiplied RGBA`, async () => {
      const decode = await decoder()
      const result = decode(png({ color, filter, split: true, extra: [chunk('tEXt', Buffer.from('x\0metadata'))] }))
      const expected = Buffer.from(rows.flat().map((v, i) => color === 2 && i % 4 === 3 ? 255 : v))
      assert.deepEqual(result.rgba, expected)
      assert.equal(result.size, '3x2')
      assert.equal(result.hash, createHash('sha256').update(expected).digest('hex'))
      assert.equal(result.method, 'rgba_pixels')
    })
  }
}
const brokenCrc = png(); brokenCrc[29] ^= 1
const invalidType = png({ extra: [chunk('aa1a')] })
const badReserved = png({ extra: [chunk('abca')] })
const rawTooLong = png({ raw: Buffer.alloc(1000) })
for (const [label, bytes] of [
  ['CRC', brokenCrc], ['truncated signature', signature.subarray(0, 5)],
  ['truncated chunk', png().subarray(0, -3)], ['trailing bytes', Buffer.concat([png(), Buffer.from([0])])],
  ['unknown critical', png({ extra: [chunk('ABCD')] })], ['invalid chunk type', invalidType], ['reserved bit', badReserved],
  ['APNG', png({ extra: [chunk('acTL', Buffer.alloc(8))] })], ['interlace', png({ interlace: 1 })],
  ['indexed', png({ color: 3 })], ['16 bit', png({ depth: 16 })], ['RGB transparency', png({ color: 2, extra: [chunk('tRNS', Buffer.alloc(6))] })],
  ['zero dimensions', png({ width: 0 })], ['huge dimension', png({ width: 0xffffffff })],
  ['pixel budget', png({ width: 16384, height: 16384 })], ['bad filter', png({ filter: 5 })],
  ['short inflated scanlines', png({ raw: Buffer.alloc(2) })], ['inflate limit', rawTooLong],
  ['bad deflate', png({ compressed: Buffer.from([1, 2, 3]) })],
  ['trailing compressed stream', png({ compressed: Buffer.concat([deflateSync(Buffer.alloc(26)), Buffer.from([0])]) })],
  ['duplicate IHDR', png({ extra: [chunk('IHDR', Buffer.alloc(13))] })],
  ['non-contiguous IDAT', png({ tail: [chunk('tEXt'), chunk('IDAT')] })],
]) {
  test(`PNG rejects ${label}`, async () => {
    const decode = await decoder()
    assert.throws(() => decode(bytes), /PNG/)
  })
}
test('PNG rejects encoded input above bounded allocation budget', async () => {
  const decode = await decoder()
  assert.throws(() => decode(Buffer.alloc(64 * 1024 * 1024 + 1)), /PNG/)
})
