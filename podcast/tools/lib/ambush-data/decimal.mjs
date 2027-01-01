/** Exact base-10 arithmetic matching Python Decimal ROUND_HALF_UP (no floats / toFixed).
 * @typedef {{ readonly sign: 1 | -1, readonly abs: bigint, readonly scale: number }} Dec */

export const NO = '沒有'
const DEC_RE = /^([+-]?)(\d+)(?:\.(\d+))?$/u
const STRIP_WS_RE = /[,\s\u3000]/gu
/** @type {Map<number, bigint>} */
const POW10 = new Map([[0, 1n], [1, 10n], [2, 100n], [3, 1000n]])

/** @param {number} n @returns {bigint} */
function pow10(n) {
  let v = POW10.get(n)
  if (v === undefined) { v = 10n ** BigInt(n); POW10.set(n, v) }
  return v
}

/** Parse decimal string; preserves explicit negative sign even when abs === 0n.
 * @param {unknown} val @returns {Dec | null} */
export function dec(val) {
  const s = (val !== null && val !== undefined ? String(val) : '').replace(STRIP_WS_RE, '')
  const m = DEC_RE.exec(s)
  if (!m) return null
  const frac = m[3] ?? ''
  return { sign: m[1] === '-' ? -1 : 1, abs: BigInt((m[2] ?? '0') + frac), scale: frac.length }
}

/** @param {number | bigint} n @returns {Dec} */
export function decFromInt(n) {
  const b = typeof n === 'bigint' ? n : BigInt(n)
  return { sign: b < 0n ? -1 : 1, abs: b < 0n ? -b : b, scale: 0 }
}

/** @param {Dec} a @param {Dec} b @returns {Dec} */
export function decAdd(a, b) {
  const scale = a.scale >= b.scale ? a.scale : b.scale
  const sum = (a.sign < 0 ? -a.abs : a.abs) * pow10(scale - a.scale)
    + (b.sign < 0 ? -b.abs : b.abs) * pow10(scale - b.scale)
  if (sum === 0n) return { sign: a.sign < 0 && b.sign < 0 ? -1 : 1, abs: 0n, scale }
  return { sign: sum < 0n ? -1 : 1, abs: sum < 0n ? -sum : sum, scale }
}

/** @param {Dec} a @param {Dec} b @returns {Dec} */
export function decSub(a, b) {
  return decAdd(a, { sign: b.sign === -1 ? 1 : -1, abs: b.abs, scale: b.scale })
}

/** @param {Dec} a @returns {Dec} */
export const decAbs = (a) => ({ sign: 1, abs: a.abs, scale: a.scale })

/** @param {Dec} a @param {Dec} b @returns {-1 | 0 | 1} */
export function decCmp(a, b) {
  const scale = a.scale >= b.scale ? a.scale : b.scale
  const sa = (a.sign < 0 ? -a.abs : a.abs) * pow10(scale - a.scale)
  const sb = (b.sign < 0 ? -b.abs : b.abs) * pow10(scale - b.scale)
  return sa < sb ? -1 : (sa > sb ? 1 : 0)
}

/** @param {bigint} mag @param {1 | -1} sign @param {number} places @returns {string} */
function formatScaled(mag, sign, places) {
  const p = sign < 0 ? '-' : ''
  const d = mag.toString()
  if (places <= 0) return p + d
  if (d.length <= places) return `${p}0.${'0'.repeat(places - d.length)}${d}`
  const sp = d.length - places
  return `${p}${d.slice(0, sp)}.${d.slice(sp)}`
}

/** Quantize with ROUND_HALF_UP; preserves signed zero like Python Decimal.quantize.
 * @param {Dec | null} val @param {number} [places] @returns {string} */
export function fmtDec(val, places = 2) {
  if (val === null) return NO
  let mag = val.abs
  if (places > val.scale) mag *= pow10(places - val.scale)
  else if (places < val.scale) {
    const factor = pow10(val.scale - places)
    const q = mag / factor
    mag = (mag % factor) * 2n >= factor ? q + 1n : q
  }
  return formatScaled(mag, val.sign, places)
}

/** Fixed-point string with trailing zeros stripped and '-0' -> '0'.
 * @param {Dec | null} val @returns {string} */
export function fmtPrice(val) {
  if (val === null) return NO
  let s = formatScaled(val.abs, val.sign, val.scale)
  if (s.includes('.')) s = s.replace(/0+$/u, '').replace(/\.$/u, '')
  return s === '-0' ? '0' : s
}

/** @param {Dec | null} val @returns {string} */
export const fmtPlain = (val) => fmtPrice(val)

/** @param {bigint} numInt @param {bigint} denInt @param {1 | -1} sign @param {number} places @returns {string} */
export function divQuantizeHalfUp(numInt, denInt, sign, places) {
  const scaled = numInt * pow10(places)
  const q = scaled / denInt
  return formatScaled((scaled % denInt) * 2n >= denInt ? q + 1n : q, sign, places)
}

/** @param {Dec | null} num @param {Dec | null} den @returns {string} */
export function fmtRatio(num, den) {
  if (num === null || den === null || den.abs === 0n) return NO
  return divQuantizeHalfUp(num.abs * 100n * pow10(den.scale), den.abs * pow10(num.scale), num.sign === den.sign ? 1 : -1, 2)
}

/** @param {Dec | null} cur @param {Dec | null} prev @returns {string} */
export function fmtYoy(cur, prev) {
  if (cur === null || prev === null || prev.sign < 0 || prev.abs === 0n) return NO
  const diff = decSub(cur, prev)
  return divQuantizeHalfUp(diff.abs * 100n * pow10(prev.scale), prev.abs * pow10(diff.scale), diff.abs === 0n ? 1 : diff.sign, 2)
}

/** @param {Dec | null} p0 @param {Dec | null} p1 @returns {{ chgStr: string, bucket: string }} */
export function weeklyChangeAndBucket(p0, p1) {
  if (p0 === null || p1 === null || p0.sign < 0 || p0.abs === 0n || p1.sign < 0 || p1.abs === 0n) {
    return { chgStr: NO, bucket: NO }
  }
  const diff = decSub(p1, p0)
  const lhs = (diff.sign < 0 ? -diff.abs : diff.abs) * 100n * pow10(p0.scale)
  const rhs = p0.abs * pow10(diff.scale)
  const bucket = lhs < -3n * rhs ? '反轉' : (lhs > 3n * rhs ? '動能' : '安靜')
  return { chgStr: fmtYoy(p1, p0), bucket }
}

/** Exact int((v / 1000).quantize(Decimal('1'), ROUND_HALF_UP)).
 * @param {Dec} v @returns {number} */
export function sharesToLots(v) {
  const denInt = 1000n * pow10(v.scale)
  const q = v.abs / denInt
  const mag = (v.abs % denInt) * 2n >= denInt ? q + 1n : q
  return mag === 0n ? 0 : Number(v.sign < 0 ? -mag : mag)
}
