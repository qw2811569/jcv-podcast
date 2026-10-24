import { createHash } from 'node:crypto'
import fs from 'node:fs'
import { inflateSync } from 'node:zlib'

const SIGNATURE = Buffer.from('89504e470d0a1a0a', 'hex')
export const PNG_LIMITS = Object.freeze({
  maxInputBytes: 64 * 1024 * 1024,
  maxDimension: 16384,
  maxRgbaBytes: 128 * 1024 * 1024,
  maxFilteredBytes: 128 * 1024 * 1024,
})
const fail = (message, code = 'PNG_INVALID') => {
  const error = new Error(`PNG invalid: ${message}`); error.code = code; throw error
}
const crcTable = Uint32Array.from({ length: 256 }, (_, index) => {
  let value = index
  for (let bit = 0; bit < 8; bit++) value = (value >>> 1) ^ ((value & 1) ? 0xedb88320 : 0)
  return value >>> 0
})
const crc32 = (bytes) => {
  let crc = 0xffffffff
  for (const byte of bytes) crc = crcTable[(crc ^ byte) & 255] ^ (crc >>> 8)
  return (crc ^ 0xffffffff) >>> 0
}
const safeProduct = (values, label, limit = Number.MAX_SAFE_INTEGER) => {
  let result = 1
  for (const value of values) {
    if (!Number.isSafeInteger(value) || value <= 0 || result > Math.floor(limit / value)) fail(label, 'PNG_LIMIT')
    result *= value
  }
  return result
}
const validDepths = new Map([[0, [1, 2, 4, 8, 16]], [2, [8, 16]], [3, [1, 2, 4, 8]], [4, [8, 16]], [6, [8, 16]]])
const paeth = (left, above, corner) => {
  const prediction = left + above - corner
  const dl = Math.abs(prediction - left); const da = Math.abs(prediction - above); const dc = Math.abs(prediction - corner)
  return dl <= da && dl <= dc ? left : da <= dc ? above : corner
}

export const hasPngSignature = (bytes) => Buffer.isBuffer(bytes) && bytes.length >= 8 && bytes.subarray(0, 8).equals(SIGNATURE)

export function readPngFileBounded(file) {
  const fd = fs.openSync(file, 'r')
  try {
    const stat = fs.fstatSync(fd)
    if (!stat.isFile() || stat.size > PNG_LIMITS.maxInputBytes) fail('encoded input limit', 'PNG_LIMIT')
    const bytes = Buffer.allocUnsafe(stat.size)
    let offset = 0
    while (offset < bytes.length) {
      const count = fs.readSync(fd, bytes, offset, bytes.length - offset, offset)
      if (!count) fail('encoded input changed while reading')
      offset += count
    }
    const probe = Buffer.alloc(1)
    if (fs.readSync(fd, probe, 0, 1, offset)) fail('encoded input changed while reading')
    return bytes
  } finally { fs.closeSync(fd) }
}

export function decodePngRgba(bytes) {
  if (!Buffer.isBuffer(bytes)) fail('input must be a Buffer')
  if (bytes.length > PNG_LIMITS.maxInputBytes) fail('encoded input limit', 'PNG_LIMIT')
  if (!hasPngSignature(bytes)) fail('signature')
  let offset = 8; let width; let height; let depth; let color; let channels
  let seenIdat = false; let idatEnded = false; let seenIend = false; let seenPlte = false; let plteEntries = 0; let seenTrns = false
  let unsupportedReason = null
  const idats = []
  while (offset < bytes.length) {
    if (bytes.length - offset < 12) fail('truncated chunk envelope')
    const length = bytes.readUInt32BE(offset)
    if (length > bytes.length - offset - 12) fail('truncated chunk data')
    const typeBytes = bytes.subarray(offset + 4, offset + 8)
    if (![...typeBytes].every((byte) => (byte >= 65 && byte <= 90) || (byte >= 97 && byte <= 122)) || (typeBytes[2] & 32)) fail('chunk type/reserved bit')
    const type = typeBytes.toString('ascii')
    const data = bytes.subarray(offset + 8, offset + 8 + length)
    const expectedCrc = bytes.readUInt32BE(offset + 8 + length)
    if (crc32(bytes.subarray(offset + 4, offset + 8 + length)) !== expectedCrc) fail(`CRC ${type}`)
    offset += 12 + length
    if (width === undefined && type !== 'IHDR') fail('IHDR must be first')
    if (type === 'IHDR') {
      if (width !== undefined || length !== 13) fail('IHDR duplicate/length')
      width = data.readUInt32BE(0); height = data.readUInt32BE(4); depth = data[8]; color = data[9]
      if (!width || !height || width > PNG_LIMITS.maxDimension || height > PNG_LIMITS.maxDimension) fail('dimensions', 'PNG_LIMIT')
      if (!validDepths.get(color)?.includes(depth)) fail('illegal bit depth/color type combination')
      if (data[10] !== 0 || data[11] !== 0) fail('compression/filter method')
      if (![0, 1].includes(data[12])) fail('interlace method')
      if (depth !== 8 || ![2, 6].includes(color) || data[12] !== 0) unsupportedReason = 'requires static RGB8/RGBA8 noninterlaced'
      channels = color === 2 ? 3 : color === 6 ? 4 : null
      safeProduct([width, height, 4], 'RGBA limit', PNG_LIMITS.maxRgbaBytes)
    } else if (type === 'PLTE') {
      if (seenPlte || seenIdat || seenTrns || !length || length > 768 || length % 3 || [0, 4].includes(color)) fail('PLTE length/order')
      if (color === 3 && length / 3 > 2 ** depth) fail('PLTE exceeds bit depth')
      seenPlte = true; plteEntries = length / 3
    } else if (type === 'tRNS') {
      if (seenTrns || seenIdat || [4, 6].includes(color) || (color === 3 && !seenPlte)) fail('tRNS length/order/color type')
      if ((color === 0 && length !== 2) || (color === 2 && length !== 6) || (color === 3 && (!length || length > 2 ** depth))) fail('tRNS length/order/color type')
      if (color === 3 && length > plteEntries) fail('tRNS exceeds PLTE entries')
      seenTrns = true; unsupportedReason ??= 'tRNS transparency'
    } else if (type === 'IDAT') {
      if (idatEnded) fail('non-contiguous IDAT')
      if (color === 3 && !seenPlte) fail('palette PNG missing PLTE')
      seenIdat = true; idats.push(data)
    } else if (type === 'IEND') {
      if (length || !seenIdat || seenIend) fail('IEND length/order')
      seenIend = true
      if (offset !== bytes.length) fail('trailing bytes after IEND')
    } else {
      if (seenIdat) idatEnded = true
      if (!(typeBytes[0] & 32)) unsupportedReason ??= `unknown critical chunk ${type}`
      if (['acTL', 'fcTL', 'fdAT'].includes(type)) unsupportedReason ??= 'animated PNG'
    }
    if (seenIend) break
  }
  if (!seenIend) fail('missing IEND')
  if (unsupportedReason) {
    const error = new Error(`PNG unsupported: ${unsupportedReason}`); error.code = 'PNG_UNSUPPORTED'; throw error
  }
  const stride = safeProduct([width, channels], 'filtered scanline limit', PNG_LIMITS.maxFilteredBytes)
  const filteredBytes = safeProduct([stride + 1, height], 'filtered scanline limit', PNG_LIMITS.maxFilteredBytes)
  const rgbaBytes = safeProduct([width, height, 4], 'RGBA limit', PNG_LIMITS.maxRgbaBytes)
  const compressed = Buffer.concat(idats)
  let raw
  try {
    const result = inflateSync(compressed, { maxOutputLength: filteredBytes, info: true })
    raw = result.buffer
    if (result.engine.bytesWritten !== compressed.length) fail('trailing compressed stream')
  } catch (error) {
    if (error?.code === 'PNG_INVALID' || error?.code === 'PNG_LIMIT') throw error
    fail(`deflate/limit: ${error.message}`, error?.code === 'ERR_BUFFER_TOO_LARGE' ? 'PNG_LIMIT' : 'PNG_INVALID')
  }
  if (raw.length !== filteredBytes) fail('scanline length')
  const rgba = Buffer.allocUnsafe(rgbaBytes)
  let prior = Buffer.alloc(stride); let row = Buffer.allocUnsafe(stride)
  for (let y = 0; y < height; y++) {
    const start = y * (stride + 1); const filter = raw[start]
    if (filter > 4) fail('scanline filter')
    for (let index = 0; index < stride; index++) {
      const left = index >= channels ? row[index - channels] : 0
      const above = prior[index]; const corner = index >= channels ? prior[index - channels] : 0
      const predictor = filter === 0 ? 0 : filter === 1 ? left : filter === 2 ? above
        : filter === 3 ? Math.floor((left + above) / 2) : paeth(left, above, corner)
      row[index] = (raw[start + 1 + index] + predictor) & 255
    }
    if (channels === 4) row.copy(rgba, y * stride)
    else for (let x = 0; x < width; x++) {
      const target = (y * width + x) * 4
      rgba[target] = row[x * 3]; rgba[target + 1] = row[x * 3 + 1]; rgba[target + 2] = row[x * 3 + 2]; rgba[target + 3] = 255
    }
    ;[prior, row] = [row, prior]
  }
  return { rgba, hash: createHash('sha256').update(rgba).digest('hex'), size: `${width}x${height}`, method: 'rgba_pixels' }
}
