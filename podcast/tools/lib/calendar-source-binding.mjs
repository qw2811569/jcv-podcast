import fs from 'node:fs'
import path from 'node:path'
import { createHash, randomUUID } from 'node:crypto'

export const CALENDAR_SOURCE_PROFILE = 'TWSE_CALENDAR_YEAR_VIEW_KNOWN_EXCEPTIONS/v1'
export const CALENDAR_BINDING_CONTRACT = 'calendar-source-binding/v1'
export const EPISODE_PIN_CONTRACT = 'calendar-source-episode-pin/v1'
const handles = new WeakMap()
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const hex = value => typeof value === 'string' && /^[a-f0-9]{64}$/u.test(value)
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const keys = (value, expected) => object(value) && Object.keys(value).sort().join('\0') === [...expected].sort().join('\0')

export class CalendarSourceCriticalError extends Error {
  constructor(code, detail = '') { super(`${code}${detail ? `: ${detail}` : ''}`); this.name = 'CalendarSourceCriticalError'; this.code = code; this.critical = true }
}
const fail = (code, detail) => { throw new CalendarSourceCriticalError(code, detail) }
function rootOf(root) {
  const resolved = path.resolve(root)
  let stat
  try { stat = fs.lstatSync(resolved) } catch (error) { fail('CALENDAR_ROOT_INVALID', error.code) }
  if (!stat.isDirectory() || stat.isSymbolicLink() || fs.realpathSync(resolved) !== resolved) fail('CALENDAR_ROOT_INVALID')
  return resolved
}
function target(root, relative, missing = false) {
  if (typeof relative !== 'string' || !relative || path.isAbsolute(relative) || relative.split(/[\\/]/u).some(x => !x || x === '..')) fail('CALENDAR_PATH_INVALID')
  const result = path.resolve(root, relative)
  if (!result.startsWith(`${root}${path.sep}`)) fail('CALENDAR_PATH_INVALID')
  let cursor = root
  for (const part of path.relative(root, result).split(path.sep)) {
    cursor = path.join(cursor, part)
    try { if (fs.lstatSync(cursor).isSymbolicLink()) fail('CALENDAR_PATH_SYMLINK') }
    catch (error) { if (error.code === 'ENOENT' && missing) continue; throw error }
  }
  return result
}
function readRef(root, ref) {
  if (!keys(ref, ['path', 'bytes', 'sha256']) || !Number.isSafeInteger(ref.bytes) || ref.bytes < 0 || !hex(ref.sha256)) fail('CALENDAR_REF_INVALID')
  const absolute = target(root, ref.path)
  const stat = fs.lstatSync(absolute)
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size !== ref.bytes) fail('CALENDAR_REF_DRIFT', ref.path)
  const bytes = fs.readFileSync(absolute)
  const after = fs.lstatSync(absolute)
  if (after.ino !== stat.ino || after.size !== stat.size || sha(bytes) !== ref.sha256) fail('CALENDAR_REF_DRIFT', ref.path)
  return bytes
}
function deepFreeze(value) { if (object(value) || Array.isArray(value)) { for (const child of Object.values(value)) deepFreeze(child); Object.freeze(value) } return value }
function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`
  if (object(value)) return `{${Object.keys(value).sort().map(k => `${JSON.stringify(k)}:${canonical(value[k])}`).join(',')}}`
  return JSON.stringify(value)
}
function validateRange(range, outer) {
  if (!keys(range, ['from', 'to']) || !/^\d{4}-\d{2}-\d{2}$/u.test(range.from) || range.from > range.to) fail('CALENDAR_RANGE_INVALID')
  if (outer && (range.from < outer.from || range.to > outer.to)) fail('CALENDAR_RANGE_OUTSIDE_BOUND')
}
function readJsonRef(root, ref) { try { return JSON.parse(readRef(root, ref)) } catch (error) { if (error.critical) throw error; fail('CALENDAR_JSON_INVALID', ref.path) } }

export function readCalendarSourceBinding({ root, bindingPath, expectedBindingSha256, profile = CALENDAR_SOURCE_PROFILE, demandRange, cutoff }) {
  root = rootOf(root)
  if (!hex(expectedBindingSha256)) fail('CALENDAR_BINDING_SHA_INVALID')
  const bytes = fs.readFileSync(target(root, bindingPath))
  if (sha(bytes) !== expectedBindingSha256) fail('CALENDAR_BINDING_DRIFT')
  let binding
  try { binding = JSON.parse(bytes) } catch { fail('CALENDAR_BINDING_INVALID') }
  if (!keys(binding, ['schema_version', 'profile', 'view_ref', 'range', 'bound_at']) || binding.schema_version !== CALENDAR_BINDING_CONTRACT || binding.profile !== profile) fail('CALENDAR_BINDING_INVALID')
  validateRange(binding.range)
  validateRange(demandRange, binding.range)
  if (typeof cutoff !== 'string' || typeof binding.bound_at !== 'string' || binding.bound_at > cutoff) fail('CALENDAR_CUTOFF_INVALID')
  const view = readJsonRef(root, binding.view_ref)
  if (view.profile !== profile || !object(view.scope)) fail('CALENDAR_VIEW_INVALID')
  validateRange(binding.range, view.scope)
  for (const ref of view.required_refs ?? []) readRef(root, ref)
  const result = deepFreeze({ profile, binding_ref: { path: bindingPath, bytes: bytes.length, sha256: expectedBindingSha256 }, view_generation: binding.view_ref.sha256, range: binding.range, view })
  handles.set(result, Object.freeze({ root, bindingPath, expectedBindingSha256, profile, demandRange: { ...demandRange }, cutoff }))
  return result
}
export const isVerifiedCalendarSourceBinding = value => object(value) && handles.has(value)
export function refreshCalendarSourceBinding(handle) {
  if (!handles.has(handle)) fail('CALENDAR_HANDLE_INVALID')
  return readCalendarSourceBinding(handles.get(handle))
}
export function withFreshCalendarSourceLeaf(handle, effect, { lockRoot = 'data/calendar-source-bundles' } = {}) {
  if (!handles.has(handle) || typeof effect !== 'function') fail('CALENDAR_HANDLE_INVALID')
  const provenance = handles.get(handle)
  const lock = target(provenance.root, `${lockRoot}.lock`, true)
  try { fs.mkdirSync(lock) } catch (error) { if (error.code === 'EEXIST') fail('CALENDAR_SOURCE_BUSY'); throw error }
  try { return effect(refreshCalendarSourceBinding(handle)) } finally { fs.rmdirSync(lock) }
}
export function episodePinPath(episode) {
  if (!/^ep\d+$/u.test(episode)) fail('CALENDAR_EPISODE_INVALID')
  return `${episode}/calendar-source-pin.json`
}
export function readEpisodeCalendarPin({ root, episode, required = false, profile = CALENDAR_SOURCE_PROFILE, demandRange, cutoff }) {
  root = rootOf(root); const relative = episodePinPath(episode); const absolute = target(root, relative, true)
  if (!fs.existsSync(absolute)) { if (required) fail('CALENDAR_PIN_REQUIRED'); return null }
  let pin
  try { pin = JSON.parse(fs.readFileSync(absolute)) } catch { fail('CALENDAR_PIN_INVALID') }
  if (!keys(pin, ['schema_version', 'episode', 'profile', 'binding_ref']) || pin.schema_version !== EPISODE_PIN_CONTRACT || pin.episode !== episode || pin.profile !== profile) fail('CALENDAR_PIN_INVALID')
  return readCalendarSourceBinding({ root, bindingPath: pin.binding_ref.path, expectedBindingSha256: pin.binding_ref.sha256, profile, demandRange, cutoff })
}
export function writeImmutableJson({ root, relative, value }) {
  root = rootOf(root); const absolute = target(root, relative, true); fs.mkdirSync(path.dirname(absolute), { recursive: true })
  const bytes = Buffer.from(`${canonical(value)}\n`); const temporary = `${absolute}.${randomUUID()}.tmp`
  try { fs.writeFileSync(temporary, bytes, { flag: 'wx', mode: 0o600 }); fs.linkSync(temporary, absolute) }
  catch (error) { if (error.code !== 'EEXIST' || !fs.readFileSync(absolute).equals(bytes)) fail('CALENDAR_IMMUTABLE_CONFLICT', relative) }
  finally { try { fs.unlinkSync(temporary) } catch (error) { if (error.code !== 'ENOENT') throw error } }
  return { path: relative, bytes: bytes.length, sha256: sha(bytes) }
}
