import fs from 'node:fs'
import path from 'node:path'
import { createHash, randomUUID } from 'node:crypto'
import { parseResearchMainlineTradingCalendar } from './research-mainline-strategy.mjs'

export const YEAR_VIEW_CONTRACT = 'closure-bundle/v3'
export const YEAR_VIEW_PROFILE = 'TWSE_CALENDAR_YEAR_VIEW_KNOWN_EXCEPTIONS/v1'
export const CALENDAR_BINDING_CONTRACT = 'episode-calendar-source-binding/v1'
export const FORWARD_ISSUANCE_CONTRACT = 'research-mainline-shadow-issuance-v4'
export const YEAR_VIEW_SCOPE = Object.freeze({ market: 'TWSE', calendar_year: 2026, from: '2026-01-01', through: '2026-12-31' })
export const YEAR_VIEW_SOURCE_AS_OF = '2026-10-24T01:58:52.525577+00:00'
export const YEAR_VIEW_INVENTORY = 'EXPLICIT_KNOWN_FACTS_NOT_FUTURE_COMPLETENESS'

const hash = bytes => createHash('sha256').update(bytes).digest('hex')
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const hex = value => typeof value === 'string' && /^[0-9a-f]{64}$/u.test(value)
const brands = new WeakMap()

export function canonicalCalendarJson(value) {
  const walk = item => Array.isArray(item) ? item.map(walk) : object(item)
    ? Object.fromEntries(Object.keys(item).sort().map(key => [key, walk(item[key])])) : item
  return Buffer.from(JSON.stringify(walk(value)))
}

function rootDirectory(value) {
  const root = path.resolve(value)
  const stat = fs.lstatSync(root)
  if (!stat.isDirectory() || stat.isSymbolicLink() || fs.realpathSync(root) !== root) throw Error('CALENDAR_ROOT_NOT_PHYSICAL')
  return root
}
function target(root, relative, missing = false) {
  if (typeof relative !== 'string' || !relative || path.isAbsolute(relative) || relative.split(/[\\/]/u).some(part => !part || part === '..')) throw Error('CALENDAR_PATH_ESCAPE')
  const result = path.resolve(root, relative)
  if (!result.startsWith(`${root}${path.sep}`)) throw Error('CALENDAR_PATH_ESCAPE')
  let cursor = root
  for (const part of path.relative(root, result).split(path.sep)) {
    cursor = path.join(cursor, part)
    try {
      const stat = fs.lstatSync(cursor)
      if (stat.isSymbolicLink()) throw Error('CALENDAR_PATH_SYMLINK')
      if (cursor !== result && !stat.isDirectory()) throw Error('CALENDAR_PATH_ANCESTOR_NOT_DIRECTORY')
    } catch (error) { if (missing && error.code === 'ENOENT') continue; throw error }
  }
  return result
}
function readRef(root, ref, maximum = 2 * 1024 * 1024) {
  if (!object(ref) || Object.keys(ref).sort().join() !== 'bytes,path,sha256' || !Number.isSafeInteger(ref.bytes) || ref.bytes < 0 || !hex(ref.sha256)) throw Error('CALENDAR_REF_INVALID')
  const file = target(root, ref.path)
  const before = fs.lstatSync(file)
  if (!before.isFile() || before.isSymbolicLink() || before.size !== ref.bytes || before.size > maximum) throw Error('CALENDAR_REF_FILE_INVALID')
  const bytes = fs.readFileSync(file)
  const after = fs.lstatSync(file)
  if (after.ino !== before.ino || after.size !== before.size || after.mtimeNs !== before.mtimeNs || hash(bytes) !== ref.sha256) throw Error('CALENDAR_REF_DRIFT')
  return bytes
}
function instantMicros(value) {
  if (typeof value !== 'string') throw Error('CALENDAR_INSTANT_INVALID')
  const match = value.match(/^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,9}))?(Z|[+-]\d{2}:\d{2})$/u)
  if (!match || !Number.isFinite(Date.parse(value))) throw Error('CALENDAR_INSTANT_INVALID')
  const fraction = (match[5] ?? '').padEnd(6, '0').slice(0, 6)
  const base = BigInt(Date.parse(value.replace(/\.\d+(?=Z|[+-])/u, '')))
  return base * 1000n + BigInt(fraction)
}
export const compareCalendarInstants = (left, right) => Number(instantMicros(left) - instantMicros(right))

function validateSource(root, source) {
  if (!object(source) || !['twse', 'tpex'].includes(source.market)) throw Error('CALENDAR_SOURCE_INVALID')
  const expected = source.market === 'twse'
    ? { issuer: 'Taiwan Stock Exchange', source_type: 'TWSE_CLOSURE_PDF', id: '8a8216d6a0fa351b01a1638507a10203', retrieved_at: '2026-10-24T01:55:00.844667+00:00', raw: '07cdb8663b36ad6a89f4568fd653f6bdb8c2699af60781187c1d8e77279cbd5f', text: '7aa1cf01b845b86910d4e391e50578bf5871250261263ea97f037951d2f453f7' }
    : { issuer: 'Taipei Exchange', source_type: 'TPEX_CLOSURE_JSON', id: '23117', retrieved_at: '2026-10-24T01:54:05.494118+00:00', raw: '5f4f06dbe27a1bf5c4cf8731dda35ad29e15a1338e8cf3e23cef15f53d0bc220' }
  for (const key of ['issuer', 'source_type', 'id', 'retrieved_at']) if (source[key] !== expected[key]) throw Error('CALENDAR_SOURCE_IDENTITY_INVALID')
  if (!object(source.publication) || source.publication.date !== '2026-10-22' || source.publication.at !== null || source.publication.precision !== 'date') throw Error('CALENDAR_PUBLICATION_PRECISION_INVALID')
  if (source.affected_date !== '2026-10-23' || source.closure !== 'FULL_DAY') throw Error('CALENDAR_CLOSURE_INVALID')
  if (source.raw_ref?.sha256 !== expected.raw || (expected.text && source.text_ref?.sha256 !== expected.text)) throw Error('CALENDAR_OFFICIAL_HASH_INVALID')
  const raw = readRef(root, source.raw_ref, 256 * 1024)
  const text = readRef(root, source.text_ref, 64 * 1024)
  readRef(root, source.retrieval_receipt_ref)
  readRef(root, source.extraction_receipt_ref, 8 * 1024 * 1024)
  if (source.market === 'twse' && !raw.subarray(0, 5).equals(Buffer.from('%PDF-'))) throw Error('CALENDAR_TWSE_PDF_INVALID')
  if (source.market === 'tpex') {
    let content
    try { content = Buffer.from(JSON.parse(raw).data.content) } catch { throw Error('CALENDAR_TPEX_RAW_INVALID') }
    if (!content.equals(text)) throw Error('CALENDAR_TPEX_EXTRACTION_INVALID')
  }
  return structuredClone(source)
}
function validateYearView(root, value) {
  if (!object(value) || value.contract !== YEAR_VIEW_CONTRACT || value.profile !== YEAR_VIEW_PROFILE || JSON.stringify(value.scope) !== JSON.stringify(YEAR_VIEW_SCOPE)
    || value.source_as_of !== YEAR_VIEW_SOURCE_AS_OF || value.exception_inventory !== YEAR_VIEW_INVENTORY) throw Error('YEAR_VIEW_CONTRACT_INVALID')
  const annual = readRef(root, value.annual_ref, 512 * 1024)
  let calendar
  try { calendar = parseResearchMainlineTradingCalendar(annual) } catch { throw Error('YEAR_VIEW_ANNUAL_INVALID') }
  if (calendar.year !== 2026) throw Error('YEAR_VIEW_ANNUAL_YEAR_INVALID')
  if (!Array.isArray(value.exceptions) || value.exceptions.length !== 1 || value.exceptions[0]?.date !== '2026-10-23' || value.exceptions[0]?.closure !== 'FULL_DAY'
    || !Array.isArray(value.exceptions[0].sources) || value.exceptions[0].sources.length !== 2) throw Error('YEAR_VIEW_INVENTORY_INVALID')
  const sources = value.exceptions[0].sources.map(source => validateSource(root, source))
  if (sources.map(source => source.market).sort().join() !== 'tpex,twse') throw Error('YEAR_VIEW_BOTH_ISSUERS_REQUIRED')
  return { ...structuredClone(value), exceptions: [{ date: '2026-10-23', closure: 'FULL_DAY', sources }] }
}

function createOnly(root, bankRoot, value, previousRef, kind) {
  const bytes = canonicalCalendarJson(value); const generation = hash(bytes)
  target(root, bankRoot, true); target(root, `${bankRoot}.lock`, true)
  fs.mkdirSync(target(root, bankRoot, true), { recursive: true })
  const lock = target(root, `${bankRoot}.lock`, true)
  try { fs.mkdirSync(lock) } catch (error) { if (error.code === 'EEXIST') throw Error('CALENDAR_SOURCE_BUSY'); throw error }
  try {
    if (previousRef !== null && previousRef !== undefined) readRef(root, previousRef)
    const relative = path.join(bankRoot, `${generation}.json`); const file = target(root, relative, true)
    if (fs.existsSync(file)) {
      if (!fs.readFileSync(file).equals(bytes)) throw Error(`${kind}_GENERATION_CORRUPT`)
      return { status: 'READY', path: relative, bytes: bytes.length, sha256: generation, generation, source_state: 'identical_noop' }
    }
    const temporary = target(root, path.join(bankRoot, `.${generation}.${randomUUID()}.tmp`), true)
    fs.writeFileSync(temporary, bytes, { flag: 'wx', mode: 0o600 })
    try { fs.linkSync(temporary, file) } finally { fs.unlinkSync(temporary) }
    return { status: 'WRITTEN', path: relative, bytes: bytes.length, sha256: generation, generation, source_state: 'append_only' }
  } finally { fs.rmdirSync(lock) }
}

export function appendCalendarYearView({ root, yearView, bankRoot = 'data/calendar-source-bundles', beforeAppend = null }) {
  root = rootDirectory(root); const checked = validateYearView(root, yearView); beforeAppend?.(checked)
  const fresh = validateYearView(root, yearView)
  return createOnly(root, bankRoot, fresh, fresh.previous_view_ref, 'YEAR_VIEW')
}
function branded(root, relative, expected, type, validator) {
  const bytes = readRef(root, { path: relative, bytes: fs.lstatSync(target(root, relative)).size, sha256: expected })
  const parsed = JSON.parse(bytes); const checked = validator(root, parsed)
  if (hash(canonicalCalendarJson(checked)) !== expected) throw Error(`${type}_GENERATION_MISMATCH`)
  const frozen = deepFreeze({ ...checked, generation: expected })
  brands.set(frozen, Object.freeze({ root, path: relative, expected, type }))
  return frozen
}
function deepFreeze(value) { if (object(value) || Array.isArray(value)) { for (const child of Object.values(value)) deepFreeze(child); Object.freeze(value) } return value }
export function readCalendarYearView({ root, viewPath, expectedGeneration }) { return branded(rootDirectory(root), viewPath, expectedGeneration, 'YEAR_VIEW', validateYearView) }

function validateBinding(root, value) {
  if (!object(value) || value.contract !== CALENDAR_BINDING_CONTRACT || value.source_profile !== YEAR_VIEW_PROFILE || !['FORWARD_ISSUANCE', 'RECORDING_KNOWN_FACTS'].includes(value.purpose)) throw Error('CALENDAR_BINDING_CONTRACT_INVALID')
  if (!/^ep\d+$/u.test(value.episode) || !/^\d{4}-\d{2}-\d{2}$/u.test(value.registry_air_date) || !/^\d{4}-\d{2}-\d{2}$/u.test(value.selection_date)) throw Error('CALENDAR_BINDING_EPISODE_INVALID')
  for (const ref of [value.view_ref, value.registry_ref, value.policy_ref, ...(value.authority_refs ?? [])]) readRef(root, ref)
  const view = readCalendarYearView({ root, viewPath: value.view_ref.path, expectedGeneration: value.view_ref.sha256 })
  if (value.view_ref.bytes !== fs.lstatSync(target(root, value.view_ref.path)).size) throw Error('CALENDAR_BINDING_VIEW_REF_INVALID')
  const range = value.required_calendar_range
  if (!object(range) || range.from > range.through || range.from < view.scope.from || range.through > view.scope.through) throw Error('CALENDAR_BINDING_RANGE_INVALID')
  if (value.selection_date < range.from || value.selection_date > range.through) throw Error('CALENDAR_BINDING_DEMAND_NOT_COVERED')
  instantMicros(value.bound_at); instantMicros(value.source_cutoff_at)
  if (compareCalendarInstants(value.bound_at, value.source_cutoff_at) > 0) throw Error('CALENDAR_BINDING_AFTER_CUTOFF')
  for (const source of view.exceptions[0].sources) if (compareCalendarInstants(source.retrieved_at, value.source_cutoff_at) > 0) throw Error('CALENDAR_SOURCE_UNAVAILABLE_AT_CUTOFF')
  if (value.previous_binding_ref !== null) readRef(root, value.previous_binding_ref)
  return structuredClone(value)
}
export function appendCalendarBinding({ root, binding, bankRoot = 'data/calendar-source-bindings', beforeAppend = null }) {
  root = rootDirectory(root); const checked = validateBinding(root, binding); beforeAppend?.(checked)
  const fresh = validateBinding(root, binding)
  return createOnly(root, bankRoot, fresh, fresh.previous_binding_ref, 'CALENDAR_BINDING')
}
export function readCalendarBinding({ root, bindingPath, expectedBinding }) { return branded(rootDirectory(root), bindingPath, expectedBinding, 'CALENDAR_BINDING', validateBinding) }

export function refreshCalendarSource(value) {
  const brand = brands.get(value)
  if (!brand) throw Error('CALENDAR_SOURCE_NOT_VERIFIED')
  return brand.type === 'YEAR_VIEW' ? readCalendarYearView({ root: brand.root, viewPath: brand.path, expectedGeneration: brand.expected })
    : readCalendarBinding({ root: brand.root, bindingPath: brand.path, expectedBinding: brand.expected })
}
export function isVerifiedCalendarSource(value) { return brands.has(value) }
export function withFreshCalendarBinding(binding, effect) {
  if (typeof effect !== 'function') throw Error('CALENDAR_EFFECT_INVALID')
  const fresh = refreshCalendarSource(binding)
  if (brands.get(fresh).type !== 'CALENDAR_BINDING') throw Error('CALENDAR_BINDING_REQUIRED')
  return effect(fresh)
}
export function verifyForwardCalendarSource({ root, calendarSource, episode, purpose = 'FORWARD_ISSUANCE', requiredRange = null, cutoffAt = null }) {
  if (!object(calendarSource) || calendarSource.profile !== YEAR_VIEW_PROFILE || !object(calendarSource.binding_ref) || !hex(calendarSource.view_generation)) throw Error('FORWARD_CALENDAR_SOURCE_INVALID')
  const binding = readCalendarBinding({ root, bindingPath: calendarSource.binding_ref.path, expectedBinding: calendarSource.binding_ref.sha256 })
  if (binding.source_profile !== calendarSource.profile || binding.view_ref.sha256 !== calendarSource.view_generation || binding.episode !== episode || binding.purpose !== purpose) throw Error('FORWARD_CALENDAR_BINDING_MISMATCH')
  if (requiredRange && (requiredRange.from < binding.required_calendar_range.from || requiredRange.through > binding.required_calendar_range.through)) throw Error('FORWARD_CALENDAR_DEMAND_UNBOUND')
  if (cutoffAt && compareCalendarInstants(binding.source_cutoff_at, cutoffAt) > 0) throw Error('FORWARD_CALENDAR_CUTOFF_INVALID')
  return binding
}
