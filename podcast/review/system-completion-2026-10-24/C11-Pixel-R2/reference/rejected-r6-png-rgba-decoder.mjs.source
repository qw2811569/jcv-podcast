import { createHash } from 'node:crypto'
import { inflateSync } from 'node:zlib'

const SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
const MAX_INPUT = 64 * 1024 * 1024
const MAX_RGBA = 128 * 1024 * 1024
const invalid = (message) => { throw new Error(`PNG invalid: ${message}`) }
const unsupported = (message) => {
  const error = new Error(`PNG unsupported: ${message}`)
  error.code = 'PNG_UNSUPPORTED'
  throw error
}
const crcTable = Uint32Array.from({ length: 256 }, (_, index) => {
  let value = index
  for (let bit = 0; bit < 8; bit++) value = (value >>> 1) ^ ((value & 1) ? 0xedb88320 : 0)
  return value >>> 0
})
function crc32(bytes) {
  let crc = 0xffffffff
  for (const byte of bytes) crc = crcTable[(crc ^ byte) & 255] ^ (crc >>> 8)
  return (crc ^ 0xffffffff) >>> 0
}
function paeth(left, above, corner) {
  const p = left + above - corner
  const a = Math.abs(p - left); const b = Math.abs(p - above); const c = Math.abs(p - corner)
  return a <= b && a <= c ? left : b <= c ? above : corner
}

// Static PNG only. Hash raw row-major, unpremultiplied RGBA8, matching ffmpeg
// -pix_fmt rgba and Pillow convert('RGBA'). Color profiles/metadata do not transform pixels.
export function decodePngRgba(bytes) {
  if (!Buffer.isBuffer(bytes) || bytes.length > MAX_INPUT) invalid('encoded input limit')
  if (bytes.length < 8 || !bytes.subarray(0, 8).equals(SIGNATURE)) unsupported('signature')
  let offset = 8; let width; let height; let channels; let seenData = false; let endedData = false
  let ended = false; let seenPalette = false
  const idats = []
  while (offset < bytes.length) {
    if (bytes.length - offset < 12) invalid('truncated chunk')
    const length = bytes.readUInt32BE(offset)
    if (length > bytes.length - offset - 12) invalid('truncated chunk data')
    const typeBytes = bytes.subarray(offset + 4, offset + 8)
    const type = typeBytes.toString('ascii')
    if (!typeBytes.every(byte => (byte >= 65 && byte <= 90) || (byte >= 97 && byte <= 122)) || (typeBytes[2] & 32)) invalid('chunk type')
    const data = bytes.subarray(offset + 8, offset + 8 + length)
    if (crc32(bytes.subarray(offset + 4, offset + 8 + length)) !== bytes.readUInt32BE(offset + 8 + length)) invalid(`CRC ${type}`)
    if (width === undefined && type !== 'IHDR') invalid('IHDR must be first')
    offset += length + 12
    if (type === 'IHDR') {
      if (width !== undefined || length !== 13) invalid('IHDR duplicate/length')
      width = data.readUInt32BE(0); height = data.readUInt32BE(4)
      if (!width || !height || width > 16384 || height > 16384 || width * height * 4 > MAX_RGBA) invalid('dimensions/pixel limit')
      if (data[10] !== 0 || data[11] !== 0) invalid('compression/filter method')
      if (data[8] !== 8 || ![2, 6].includes(data[9]) || data[12] !== 0) unsupported('requires RGB/RGBA8 noninterlaced')
      channels = data[9] === 2 ? 3 : 4
    } else if (type === 'IDAT') {
      if (endedData) invalid('non-contiguous IDAT')
      seenData = true; idats.push(data)
    } else if (type === 'IEND') {
      if (length || !seenData || offset !== bytes.length) invalid('IEND length/order/trailing bytes')
      ended = true; break
    } else {
      if (seenData) endedData = true
      if (['acTL', 'fcTL', 'fdAT', 'tRNS'].includes(type)) unsupported(`animation/transparency ${type}`)
      if (type === 'PLTE') {
        if (seenPalette || seenData || !length || length > 768 || length % 3) invalid('PLTE length/order')
        seenPalette = true
      } else if (!(typeBytes[0] & 32)) unsupported(`unknown critical ${type}`)
    }
  }
  if (!ended) invalid('missing IEND')
  const stride = width * channels
  const expected = (stride + 1) * height
  const compressed = Buffer.concat(idats)
  let raw
  try {
    const decoded = inflateSync(compressed, { maxOutputLength: expected, info: true })
    if (decoded.engine.bytesWritten !== compressed.length) invalid('trailing compressed bytes')
    raw = decoded.buffer
  } catch (error) { invalid(`deflate/limit: ${error.message}`) }
  if (raw.length !== expected) invalid('scanline length')
  const rgba = Buffer.alloc(width * height * 4)
  let previous = Buffer.alloc(stride)
  let row = Buffer.alloc(stride)
  for (let y = 0; y < height; y++) {
    const start = y * (stride + 1)
    const filter = raw[start]
    if (filter > 4) invalid('scanline filter')
    for (let x = 0; x < stride; x++) {
      const left = x >= channels ? row[x - channels] : 0
      const above = previous[x]
      const corner = x >= channels ? previous[x - channels] : 0
      const predictor = filter === 0 ? 0 : filter === 1 ? left : filter === 2 ? above
        : filter === 3 ? Math.floor((left + above) / 2) : paeth(left, above, corner)
      row[x] = (raw[start + 1 + x] + predictor) & 255
    }
    if (channels === 4) row.copy(rgba, y * width * 4)
    else for (let x = 0; x < width; x++) {
      const target = (y * width + x) * 4
      row.copy(rgba, target, x * 3, x * 3 + 3)
      rgba[target + 3] = 255
    }
    ;[previous, row] = [row, previous]
  }
  return { rgba, hash: createHash('sha256').update(rgba).digest('hex'), size: `${width}x${height}`, method: 'rgba_pixels' }
}
