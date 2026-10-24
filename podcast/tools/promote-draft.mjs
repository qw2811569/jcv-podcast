#!/usr/bin/env node
// promote-draft.mjs — draft 通過 checker 才升格成 canonical（R31 §B1）
//
// 為什麼要這一步：collector 直接寫 market-pack.json 的話，FAIL 的產出也會留在那裡，
// 下游（render、卡、口播）分不出「這份驗過了」還是「這份只是跑過了」。
// 所以 collector 只寫 .draft.json，通過 checker 才 rename——
// **任何 FAIL/DATA_CONFLICT 都不留下可被下游誤吃的 canonical artifact。**
//
// 用法：node tools/promote-draft.mjs ep42 market-pack
//       node tools/promote-draft.mjs ep42 recording-market-pack
//       node tools/promote-draft.mjs ep42 sector-board
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import crypto from 'node:crypto'
import { CalendarSourceBindingError, readCalendarSourceBinding, consumeCalendarSourceBindingLeaf } from './lib/calendar-source-binding.mjs'

const fail = (code, message, cause) => { throw new CalendarSourceBindingError(code, message, cause === undefined ? {} : { cause }) }
const sha256 = raw => crypto.createHash('sha256').update(raw).digest('hex')
const exactKeys = (value, keys, label) => {
  if (!value || typeof value !== 'object' || Array.isArray(value)
    || Object.keys(value).sort().join(',') !== [...keys].sort().join(',')) fail('SCHEMA_INVALID', `${label} keys are not closed`)
}
const sameRef = (left, right, label) => {
  exactKeys(left, ['path', 'bytes', 'sha256'], label)
  exactKeys(right, ['path', 'bytes', 'sha256'], label)
  if (left.path !== right.path || left.bytes !== right.bytes || left.sha256 !== right.sha256) fail('CALENDAR_SOURCE_COMPANION_MISMATCH', `${label} drifted`)
}

const defaultPodcastDir = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..')
const [epArg, kind] = process.argv.slice(2, 4)
const value = flag => { const i = process.argv.indexOf(flag); return i < 0 ? null : process.argv[i + 1] }
const requestedRoot = value('--podcast-root')
const podcastDir = requestedRoot ? fs.realpathSync(requestedRoot) : defaultPodcastDir
const sourceJson = value('--calendar-source-json')
const sourceEpisode = value('--calendar-source-episode')
const sourceDate = value('--selection-date')
const sourceFlags = [sourceJson, sourceEpisode, sourceDate, requestedRoot]
if (sourceFlags.some(Boolean) && !sourceFlags.every(Boolean)) throw new Error('CALENDAR_SOURCE_CONTEXT_INCOMPLETE')
let calendarHandle = null
if (sourceJson) {
  let descriptor
  try { descriptor = JSON.parse(sourceJson) } catch { throw new Error('CALENDAR_SOURCE_JSON_INVALID') }
  if (Object.keys(descriptor).sort().join(',') !== 'binding_ref,profile,view_generation' || sourceEpisode !== epArg) throw new Error('CALENDAR_SOURCE_CONTEXT_MISMATCH')
  calendarHandle = readCalendarSourceBinding({ podcastDir, bindingRef: descriptor.binding_ref, episode: sourceEpisode })
  if (calendarHandle.profile !== descriptor.profile || calendarHandle.view_generation !== descriptor.view_generation || calendarHandle.data.B.selection_date !== sourceDate) throw new Error('CALENDAR_SOURCE_CONTEXT_MISMATCH')
}
if (!epArg || !['market-pack', 'recording-market-pack', 'sector-board'].includes(kind)) {
  console.error('用法：node tools/promote-draft.mjs ep42 market-pack｜recording-market-pack｜sector-board')
  process.exit(2)
}
const draft = path.join(podcastDir, epArg, `${kind}.draft.json`)
const final = path.join(podcastDir, epArg, `${kind}.json`)
if (!fs.existsSync(draft)) { console.error(`找不到 ${path.relative(podcastDir, draft)}`); process.exit(2) }

const isMarketPack = ['market-pack', 'recording-market-pack'].includes(kind)
const checker = isMarketPack ? 'check-market-pack.mjs' : 'check-sector-board.mjs'
const flag = isMarketPack ? '--pack' : '--scan'
const contextArgs = calendarHandle ? ['--podcast-root', podcastDir, '--calendar-source-episode', sourceEpisode, '--selection-date', sourceDate, '--calendar-source-json', sourceJson] : []
const extra = kind === 'sector-board' && fs.existsSync(path.join(podcastDir, epArg, 'market-pack.json'))
  ? ['--market-pack', path.join(podcastDir, epArg, 'market-pack.json')] : []
if (kind === 'recording-market-pack') extra.push('--profile', 'recording')

const sidecarPath = `${draft}.calendar-source.json`
const checkedPayload = calendarHandle ? fs.readFileSync(draft) : null
const checkedCompanion = calendarHandle ? fs.readFileSync(sidecarPath) : null
try {
  const out = execFileSync(process.execPath, [path.join(podcastDir, 'tools', checker), flag, draft, ...extra, ...contextArgs],
    { cwd: podcastDir, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 })
  console.log(out.trim().split('\n').slice(-1)[0])
} catch (e) {
  console.error(`${e.stdout ?? ''}${e.stderr ?? ''}`.trim())
  console.error(`\nBLOCK: ${kind} 沒通過 checker，不升格。canonical 位置維持原狀（或保持不存在）。`)
  process.exit(1)
}

// Checker success is not a lease: a bound promotion re-reads the exact pair and B/G in the final leaf.
const promote = () => {
  if (!calendarHandle) { fs.renameSync(draft, final); return }
  if (!fs.existsSync(sidecarPath)) throw new Error('CALENDAR_SOURCE_COMPANION_MISSING')
  const payload = fs.readFileSync(draft)
  const companionRaw = fs.readFileSync(sidecarPath)
  if (!payload.equals(checkedPayload) || !companionRaw.equals(checkedCompanion)) fail('CHECKED_PAIR_DRIFT', 'draft payload or companion changed after checker')
  let companion
  try { companion = JSON.parse(companionRaw) } catch { throw new Error('CALENDAR_SOURCE_COMPANION_INVALID') }
  exactKeys(companion, ['contract', 'artifact_ref', 'binding_ref', 'episode', 'date', 'purpose', 'generations'], 'companion')
  exactKeys(companion.artifact_ref, ['path', 'bytes', 'sha256'], 'companion.artifact_ref')
  exactKeys(companion.binding_ref, ['path', 'bytes', 'sha256'], 'companion.binding_ref')
  exactKeys(companion.generations, ['view_generation'], 'companion.generations')
  const sha = sha256(payload)
  const draftRel = path.relative(podcastDir, draft).split(path.sep).join('/')
  if (Object.keys(companion).sort().join(',') !== 'artifact_ref,binding_ref,contract,date,episode,generations,purpose'
    || companion.contract !== 'calendar-source-companion/v1' || companion.artifact_ref?.path !== draftRel
    || companion.artifact_ref?.bytes !== payload.length || companion.artifact_ref?.sha256 !== sha
    || companion.artifact_ref?.sha256 !== sha
    || companion.episode !== sourceEpisode || companion.date !== sourceDate
    || companion.purpose !== calendarHandle.data.B.purpose
    || companion.generations?.view_generation !== calendarHandle.view_generation) throw new Error('CALENDAR_SOURCE_COMPANION_MISMATCH')
  sameRef(companion.binding_ref, calendarHandle.binding_ref, 'companion.binding_ref')
  const finalRel = path.relative(podcastDir, final).split(path.sep).join('/')
  const finalCompanion = { ...companion, artifact_ref: { ...companion.artifact_ref, path: finalRel } }
  const finalSidecar = `${final}.calendar-source.json`
  if (fs.existsSync(final) || fs.existsSync(finalSidecar)) throw new Error('CALENDAR_SOURCE_TARGET_EXISTS')
  const finalCompanionRaw = Buffer.from(`${JSON.stringify(finalCompanion, null, 2)}\n`)
  fs.renameSync(draft, final)
  try { fs.writeFileSync(finalSidecar, finalCompanionRaw, { flag: 'wx', mode: 0o600 }) }
  catch (error) {
    // Roll back only our exact rename.  Never overwrite a concurrent draft winner.
    const ownsFinal = fs.existsSync(final) && fs.readFileSync(final).equals(checkedPayload)
    const draftAbsent = !fs.existsSync(draft)
    if (ownsFinal && draftAbsent) fs.renameSync(final, draft)
    throw error
  }
  if (!fs.readFileSync(final).equals(checkedPayload) || !fs.readFileSync(finalSidecar).equals(finalCompanionRaw)) fail('PROMOTION_READBACK_FAILED', 'promoted pair readback differs')
  if (!fs.readFileSync(sidecarPath).equals(checkedCompanion)) fail('CHECKED_PAIR_DRIFT', 'draft companion changed before cleanup')
  fs.unlinkSync(sidecarPath)
}
if (calendarHandle) consumeCalendarSourceBindingLeaf({ podcastDir, handle: calendarHandle, effect: promote })
else promote()
console.log(`PROMOTED: ${path.relative(podcastDir, final)}`)
