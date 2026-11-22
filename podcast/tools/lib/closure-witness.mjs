import fs from 'node:fs'
import path from 'node:path'
import { createHash, randomUUID } from 'node:crypto'
import { parseResearchMainlineTradingCalendar } from './research-mainline-strategy.mjs'

export const CLOSURE_WITNESS_CONTRACT = 'trading-calendar-closure-source-bundle/v2'
const sha256 = value => createHash('sha256').update(value).digest('hex')
const isObject = value => value && typeof value === 'object' && !Array.isArray(value)
const hex = value => typeof value === 'string' && /^[a-f0-9]{64}$/u.test(value)
// A verified snapshot deliberately carries no public authority metadata.  The
// provenance needed to re-read it lives only in this module, keyed by object
// identity, so clones and caller-authored lookalikes cannot acquire a brand.
const verifiedBundles = new WeakMap()
function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`
  if (isObject(value)) return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(',')}}`
  return JSON.stringify(value)
}

function physicalRoot(root) {
  const lexical = path.resolve(root)
  const stat = fs.lstatSync(lexical)
  if (!stat.isDirectory() || stat.isSymbolicLink() || fs.realpathSync(lexical) !== lexical) throw Error('ROOT_NOT_PHYSICAL_DIRECTORY')
  return lexical
}
function contained(root, relative, { allowMissing = false } = {}) {
  if (typeof relative !== 'string' || !relative || path.isAbsolute(relative) || relative.split(/[\\/]/u).some(part => !part || part === '..')) throw Error('SOURCE_PATH_ESCAPE')
  const target = path.resolve(root, relative)
  if (target === root || !target.startsWith(`${root}${path.sep}`)) throw Error('SOURCE_PATH_ESCAPE')
  let current = root
  for (const part of path.relative(root, target).split(path.sep)) {
    current = path.join(current, part)
    try {
      const stat = fs.lstatSync(current)
      if (stat.isSymbolicLink()) throw Error('PATH_ANCESTOR_SYMLINK')
      if (current !== target && !stat.isDirectory()) throw Error('PATH_ANCESTOR_NOT_DIRECTORY')
    } catch (error) {
      if (error.code === 'ENOENT' && allowMissing) continue
      throw error
    }
  }
  return target
}
function regularFile(root, relative, maximum = 2 * 1024 * 1024) {
  const target = contained(root, relative)
  const stat = fs.lstatSync(target)
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size > maximum) throw Error('SOURCE_NOT_BOUNDED_REGULAR_FILE')
  const bytes = fs.readFileSync(target)
  const after = fs.lstatSync(target)
  if (after.ino !== stat.ino || after.size !== stat.size || after.mtimeMs !== stat.mtimeMs) throw Error('SOURCE_CHANGED_DURING_READ')
  return { target, stat: after, bytes }
}
function validInstant(value, localDate) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/u.test(value)
    && Number.isFinite(Date.parse(value)) && value.startsWith(localDate)
}
function validateAnnual(root, annual) {
  const keys = ['path', 'bytes', 'sha256']
  if (!isObject(annual) || Object.keys(annual).sort().join() !== keys.sort().join() || !hex(annual.sha256)) throw Error('ANNUAL_REFERENCE_REQUIRED')
  const source = regularFile(root, annual.path, 256 * 1024)
  if (source.stat.size !== annual.bytes || sha256(source.bytes) !== annual.sha256) throw Error('ANNUAL_HASH_OR_SIZE_MISMATCH')
  let parsed
  try { parsed = parseResearchMainlineTradingCalendar(source.bytes) } catch { throw Error('ANNUAL_CALENDAR_INVALID') }
  if (parsed.year !== 2026) throw Error('ANNUAL_CALENDAR_YEAR_INVALID')
  return { ...annual }
}
function validateDescriptor(root, descriptor) {
  const required = ['issuer', 'market', 'source_type', 'affected_date', 'scope', 'published_at', 'retrieved_at', 'url', 'id', 'raw_path', 'raw_bytes', 'raw_sha256', 'text_path', 'text_bytes', 'text_sha256']
  if (!isObject(descriptor) || Object.keys(descriptor).sort().join() !== required.sort().join()) throw Error('SOURCE_DESCRIPTOR_SHAPE_INVALID')
  const expected = descriptor.market === 'twse'
    ? { issuer: 'Taiwan Stock Exchange', type: 'TWSE_CLOSURE_PDF', host: 'www.twse.com.tw', id: '8a8216d6a0fa351b01a1638507a10203', raw: '07cdb8663b36ad6a89f4568fd653f6bdb8c2699af60781187c1d8e77279cbd5f', text: '7aa1cf01b845b86910d4e391e50578bf5871250261263ea97f037951d2f453f7' }
    : descriptor.market === 'tpex' ? { issuer: 'Taipei Exchange', type: 'TPEX_CLOSURE_JSON', host: 'www.tpex.org.tw', id: '23117', raw: '5f4f06dbe27a1bf5c4cf8731dda35ad29e15a1338e8cf3e23cef15f53d0bc220' } : null
  if (!expected || descriptor.issuer !== expected.issuer || descriptor.source_type !== expected.type || descriptor.id !== expected.id) throw Error('SOURCE_ISSUER_OR_TYPE_INVALID')
  let url
  try { url = new URL(descriptor.url) } catch { throw Error('SOURCE_URL_INVALID') }
  const exactUrl = descriptor.market === 'twse' ? 'https://www.twse.com.tw/staticFiles/news/news/tsecnews/8a8216d6a0fa351b01a1638507940202.pdf' : 'https://www.tpex.org.tw/www/zh-tw/news/detail?id=23117'
  if (url.protocol !== 'https:' || url.hostname !== expected.host || url.href !== exactUrl) throw Error('SOURCE_URL_INVALID')
  if (descriptor.affected_date !== '2026-10-23' || descriptor.scope !== 'FULL_DAY' || !validInstant(descriptor.published_at, '2026-10-22') || !validInstant(descriptor.retrieved_at, '2026-10-23')) throw Error('SOURCE_DATE_OR_SCOPE_INVALID')
  const raw = regularFile(root, descriptor.raw_path, 256 * 1024)
  const text = regularFile(root, descriptor.text_path, 64 * 1024)
  if (!hex(descriptor.raw_sha256) || sha256(raw.bytes) !== descriptor.raw_sha256 || raw.stat.size !== descriptor.raw_bytes || descriptor.raw_sha256 !== expected.raw) throw Error('SOURCE_RAW_HASH_OR_SIZE_MISMATCH')
  if (!hex(descriptor.text_sha256) || sha256(text.bytes) !== descriptor.text_sha256 || text.stat.size !== descriptor.text_bytes) throw Error('SOURCE_TEXT_HASH_OR_SIZE_MISMATCH')
  if (descriptor.market === 'twse') {
    if (!raw.bytes.subarray(0, 5).equals(Buffer.from('%PDF-')) || descriptor.text_sha256 !== expected.text) throw Error('TWSE_NATIVE_EXTRACTION_MISMATCH')
  } else {
    let extracted
    try { extracted = Buffer.from(JSON.parse(raw.bytes.toString('utf8')).data.content) } catch { throw Error('TPEX_JSON_BODY_INVALID') }
    if (!extracted.equals(text.bytes)) throw Error('TPEX_RAW_TEXT_MISMATCH')
  }
  const body = text.bytes.toString('utf8')
  if (/照常開市|正常交易|公告已撤銷/u.test(body) || !body.includes('10') || !body.includes('23') || !(body.includes('全日休市') || body.includes('停止交易一日'))) throw Error('SOURCE_TEXT_DOES_NOT_PROVE_FULL_DAY_CLOSURE')
  return { ...descriptor }
}
function validateBundleObject(root, manifest) {
  if (!isObject(manifest) || Object.keys(manifest).sort().join() !== ['schema_version', 'affected_date', 'full_day', 'annual', 'previous_generation', 'sources'].sort().join()
    || manifest.schema_version !== CLOSURE_WITNESS_CONTRACT || manifest.affected_date !== '2026-10-23' || manifest.full_day !== true || !Array.isArray(manifest.sources) || manifest.sources.length !== 2) throw Error('MANIFEST_CONTRACT_INVALID')
  if (manifest.previous_generation !== null && !hex(manifest.previous_generation)) throw Error('PREVIOUS_GENERATION_INVALID')
  const annual = validateAnnual(root, manifest.annual)
  const sources = manifest.sources.map(item => validateDescriptor(root, item))
  if (sources.map(item => item.market).sort().join(',') !== 'tpex,twse') throw Error('BOTH_MARKETS_REQUIRED')
  return { schema_version: CLOSURE_WITNESS_CONTRACT, affected_date: manifest.affected_date, full_day: true, annual, previous_generation: manifest.previous_generation, sources }
}
export function validateClosureManifest({ root, manifestPath, expectedSha256 }) {
  root = physicalRoot(root)
  if (!hex(expectedSha256)) throw Error('EXPECTED_MANIFEST_SHA_INVALID')
  const source = regularFile(root, manifestPath)
  if (sha256(source.bytes) !== expectedSha256) throw Error('MANIFEST_SHA_MISMATCH')
  let manifest
  try { manifest = JSON.parse(source.bytes) } catch { throw Error('MANIFEST_JSON_INVALID') }
  const bundle = validateBundleObject(root, manifest)
  const canonical = Buffer.from(canonicalJson(bundle))
  return { generation: sha256(canonical), manifest_sha256: expectedSha256, bundle }
}
function preflightOutput(root, bundleRoot, generation = null) {
  const destinationRoot = contained(root, bundleRoot, { allowMissing: true })
  contained(root, `${bundleRoot}.lock`, { allowMissing: true })
  if (generation) contained(root, path.join(bundleRoot, `${generation}.json`), { allowMissing: true })
  return destinationRoot
}
export function appendClosureBundle({ root, manifestPath, expectedSha256, bundleRoot = 'data/calendar-source-bundles', beforeAppend = null }) {
  root = physicalRoot(root)
  const validated = validateClosureManifest({ root, manifestPath, expectedSha256 })
  let destinationRoot = preflightOutput(root, bundleRoot, validated.generation)
  fs.mkdirSync(destinationRoot, { recursive: true })
  destinationRoot = contained(root, bundleRoot)
  const lock = contained(root, `${bundleRoot}.lock`, { allowMissing: true })
  try { fs.mkdirSync(lock) } catch (error) { if (error.code === 'EEXIST') throw Error('CALENDAR_SOURCE_BUSY'); throw error }
  try {
    const targetRelative = path.join(bundleRoot, `${validated.generation}.json`)
    const target = contained(root, targetRelative, { allowMissing: true })
    if (fs.existsSync(target)) {
      const current = regularFile(root, targetRelative).bytes
      if (sha256(Buffer.from(canonicalJson(JSON.parse(current)))) !== validated.generation) throw Error('GENERATION_CONTENT_CORRUPT')
      validateBundleObject(root, JSON.parse(current))
      return { status: 'READY', ...validated, path: targetRelative, source_state: 'identical_noop' }
    }
    const previous = validated.bundle.previous_generation
    if (previous !== null) {
      const previousBytes = regularFile(root, path.join(bundleRoot, `${previous}.json`)).bytes
      if (sha256(Buffer.from(canonicalJson(JSON.parse(previousBytes)))) !== previous) throw Error('PREVIOUS_GENERATION_MISMATCH')
      let previousBundle
      try { previousBundle = JSON.parse(previousBytes) } catch { throw Error('PREVIOUS_GENERATION_INVALID') }
      validateBundleObject(root, previousBundle)
    }
    beforeAppend?.(validated)
    const fresh = validateClosureManifest({ root, manifestPath, expectedSha256 })
    if (fresh.generation !== validated.generation) throw Error('GENERATION_CHANGED_BEFORE_APPEND')
    preflightOutput(root, bundleRoot, fresh.generation)
    const bytes = Buffer.from(canonicalJson(fresh.bundle))
    const temporaryRelative = path.join(bundleRoot, `.${fresh.generation}.${randomUUID()}.tmp`)
    const temporary = contained(root, temporaryRelative, { allowMissing: true })
    fs.writeFileSync(temporary, bytes, { flag: 'wx', mode: 0o600 })
    try { fs.linkSync(temporary, contained(root, targetRelative, { allowMissing: true })) } catch (error) {
      if (error.code !== 'EEXIST' || sha256(Buffer.from(canonicalJson(JSON.parse(regularFile(root, targetRelative).bytes)))) !== fresh.generation) throw error
    } finally { fs.unlinkSync(temporary) }
    return { status: 'WRITTEN', ...fresh, path: targetRelative, source_state: 'append_only' }
  } finally { fs.rmdirSync(lock) }
}
function freezeVerifiedSnapshot(value) {
  if (value !== null && typeof value === 'object') {
    for (const child of Object.values(value)) freezeVerifiedSnapshot(child)
    Object.freeze(value)
  }
  return value
}

export function readClosureBundle({ root, bundlePath, expectedGeneration }) {
  root = physicalRoot(root)
  if (!hex(expectedGeneration)) throw Error('EXPECTED_GENERATION_INVALID')
  const source = regularFile(root, bundlePath)
  // Generation is over canonical content, not incidental JSON key insertion
  // order, but corrupt bytes still report generation drift before parsing.
  if (sha256(source.bytes) !== expectedGeneration) {
    try {
      if (sha256(Buffer.from(canonicalJson(JSON.parse(source.bytes)))) !== expectedGeneration) throw Error('BUNDLE_GENERATION_MISMATCH')
    } catch { throw Error('BUNDLE_GENERATION_MISMATCH') }
  }
  let parsed
  try { parsed = JSON.parse(source.bytes) } catch { throw Error('BUNDLE_JSON_INVALID') }
  const bundle = validateBundleObject(root, parsed)
  if (sha256(Buffer.from(canonicalJson(bundle))) !== expectedGeneration) throw Error('BUNDLE_GENERATION_MISMATCH')
  const result = freezeVerifiedSnapshot({ ...bundle, generation: expectedGeneration })
  verifiedBundles.set(result, Object.freeze({ physicalRoot: root, bundlePath, expectedGeneration }))
  return result
}
export const isVerifiedClosureBundle = value => isObject(value) && verifiedBundles.has(value)

function exactExpectedRef(expectedRef) {
  const keys = ['root', 'bundlePath', 'expectedGeneration']
  if (!isObject(expectedRef) || Object.keys(expectedRef).sort().join() !== keys.sort().join()) throw Error('CLOSURE_EXPECTED_REF_INVALID')
  if (typeof expectedRef.root !== 'string' || typeof expectedRef.bundlePath !== 'string' || !hex(expectedRef.expectedGeneration)) throw Error('CLOSURE_EXPECTED_REF_INVALID')
  return expectedRef
}

// This is the sole brand-to-fresh bridge.  Supplying expectedRef is mandatory
// for new durable consumers; the omitted form exists only so the established
// two-argument market adapter can remain source-compatible while losing its
// stale-brand fast path.
export function refreshVerifiedClosureBundle(snapshot, expectedRef = undefined) {
  if (!isObject(snapshot) || !verifiedBundles.has(snapshot)) throw Error('CLOSURE_SOURCE_BUNDLE_INVALID')
  const provenance = verifiedBundles.get(snapshot)
  if (expectedRef !== undefined) {
    const expected = exactExpectedRef(expectedRef)
    let expectedRoot
    try { expectedRoot = physicalRoot(expected.root) } catch (error) { throw error }
    if (expectedRoot !== provenance.physicalRoot || expected.bundlePath !== provenance.bundlePath || expected.expectedGeneration !== provenance.expectedGeneration) throw Error('CLOSURE_EXPECTED_REF_MISMATCH')
  }
  return readClosureBundle({ root: provenance.physicalRoot, bundlePath: provenance.bundlePath, expectedGeneration: provenance.expectedGeneration })
}
