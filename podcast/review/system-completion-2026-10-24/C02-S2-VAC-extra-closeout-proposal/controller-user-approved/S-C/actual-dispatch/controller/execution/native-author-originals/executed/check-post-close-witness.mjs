#!/usr/bin/env node

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import { TextDecoder } from 'node:util'
import {
  CALENDAR_SOURCE_PROFILE,
  readCalendarSourceBinding,
  consumeCalendarSourceBindingLeaf,
} from './lib/calendar-source-binding.mjs'

export const POST_CLOSE_WITNESS_PATH = '.tmp/post-close/latest.json'
export const POST_CLOSE_WITNESS_SCHEMA_VERSION = 'post-close-operational-witness/v1'
export const POST_CLOSE_READY_STATUSES = Object.freeze([
  'READY',
  'RECORDING_DATA_READY_RELEASE_BLOCKED',
])

const DEFAULT_PODCAST_DIR = path.resolve(import.meta.dirname, '..')
const POST_CLOSE_WITNESS_KEYS = Object.freeze([
  'schema_version',
  'run_id',
  'started_at',
  'updated_at',
  'status',
  'phase',
  'exit_code',
  'episode',
  'node_path',
  'node_version',
  'recording_lane_exit_code',
  'release_lane_exit_code',
  'strategy_evaluation_exit_code',
  'message',
  'log_path',
])
const WRITER_STATUSES = Object.freeze([
  'RUNNING', 'READY', 'RECORDING_DATA_READY_RELEASE_BLOCKED', 'BLOCKED',
  'PENDING_OFFICIAL_DATA', 'DEFERRED', 'SKIPPED', 'REVIEW_REQUIRED',
])
const PRECLOSE_KEYS = Object.freeze([
  'schema_version', 'episode', 'run_id', 'ran_on', 'checked_at', 'status',
  'collect_disposition', 'collect_exit_code', 'check_exit_code', 'artifact_path',
  'post_close_witness_written',
])
const SHA256 = /^[a-f0-9]{64}$/u
const RUN_ID = /^\d{8}T\d{6}Z-\d+$/u

export class PostCloseWitnessError extends Error {
  constructor(message) {
    super(message)
    this.name = 'PostCloseWitnessError'
    this.code = 'POST_CLOSE_WITNESS_BLOCKED'
  }
}

function fail(message) {
  throw new PostCloseWitnessError(message)
}

const hash = raw => createHash('sha256').update(raw).digest('hex')
const refFor = (relative, raw) => ({ path: relative, bytes: raw.length, sha256: hash(raw) })
function exactKeys(value, keys, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail(`${label} 根節點必須是 object`)
  const actual = Object.keys(value)
  const unknown = actual.filter(key => !keys.includes(key))
  const missing = keys.filter(key => !Object.hasOwn(value, key))
  if (unknown.length || missing.length) fail(`${label} keys 必須 closed（unknown=${unknown.join(',')} missing=${missing.join(',')}）`)
}
function parseClosedJson(raw, label) {
  let text
  try {
    text = Buffer.isBuffer(raw) || raw instanceof Uint8Array
      ? new TextDecoder('utf-8', { fatal: true }).decode(raw)
      : String(raw)
  } catch {
    fail(`${label} 必須是有效 UTF-8`)
  }
  let at = 0
  const ws = () => { while (/\s/u.test(text[at] ?? '')) at += 1 }
  const string = () => { const start = at++; while (at < text.length) { if (text[at] === '\\') at += 2; else if (text[at++] === '"') return JSON.parse(text.slice(start, at)) }; throw new Error('unterminated string') }
  const value = () => {
    ws()
    if (text[at] === '{') { at += 1; ws(); const keys = new Set(); if (text[at] !== '}') for (;;) { ws(); if (text[at] !== '"') throw new Error('object key'); const key = string(); if (keys.has(key)) fail(`${label} 有重複 key：${key}`); keys.add(key); ws(); if (text[at++] !== ':') throw new Error('colon'); value(); ws(); if (text[at] === '}') break; if (text[at++] !== ',') throw new Error('comma') }; at += 1; return }
    if (text[at] === '[') { at += 1; ws(); if (text[at] !== ']') for (;;) { value(); ws(); if (text[at] === ']') break; if (text[at++] !== ',') throw new Error('comma') }; at += 1; return }
    if (text[at] === '"') { string(); return }
    const match = /^(?:true|false|null|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?)/u.exec(text.slice(at)); if (!match) throw new Error('value'); at += match[0].length
  }
  try { value(); ws(); if (at !== text.length) throw new Error('trailing bytes'); return JSON.parse(text) } catch (error) { if (error instanceof PostCloseWitnessError) throw error; fail(`${label} 無法解析：${error.message}`) }
}
function sameRef(actual, expected) {
  return actual.path === expected.path && actual.bytes === expected.bytes && actual.sha256 === expected.sha256
}
function parseDate(value, label) {
  if (!/^\d{4}-\d{2}-\d{2}$/u.test(String(value))) fail(`${label} 必須是 YYYY-MM-DD`)
  const date = new Date(`${value}T00:00:00Z`)
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) fail(`${label} 不是有效日期`)
}
function safeTarget(root, relative, label) {
  if (typeof relative !== 'string' || !relative || path.isAbsolute(relative) || relative.includes('\\') || relative.split('/').includes('..')) fail(`${label} path 不合法`)
  const target = path.resolve(root, relative)
  if (target !== root && !target.startsWith(`${root}${path.sep}`)) fail(`${label} 越出 podcast root`)
  let cursor = root
  for (const part of relative.split('/')) {
    cursor = path.join(cursor, part)
    if (fs.existsSync(cursor) && fs.lstatSync(cursor).isSymbolicLink()) fail(`${label} path 不得包含 symlink`)
  }
  return target
}
function validateWriterPayload(mode, payload, alert) {
  if (!['post-close', 'preclose'].includes(mode) || !Number.isInteger(alert) || ![0, 1].includes(alert)) fail('writer mode/alert 不合法')
  if (mode === 'post-close') {
    exactKeys(payload, POST_CLOSE_WITNESS_KEYS, 'post-close witness')
    if (payload.schema_version !== POST_CLOSE_WITNESS_SCHEMA_VERSION) fail('post-close schema_version 不合法')
    if (!RUN_ID.test(payload.run_id)) fail('run_id 不合法')
    if (!WRITER_STATUSES.includes(payload.status)) fail('writer status 不在 closed8')
    for (const field of ['run_id','started_at','updated_at','status','phase','episode','node_path','node_version','message','log_path']) assertString(payload[field], field)
    for (const field of ['exit_code','recording_lane_exit_code','release_lane_exit_code','strategy_evaluation_exit_code']) assertInteger(payload[field], field)
    if (payload.episode !== 'auto') fail('episode 必須是 auto')
    const started = Date.parse(payload.started_at), updated = Date.parse(payload.updated_at)
    if (!Number.isFinite(started) || !Number.isFinite(updated) || updated < started) fail('witness timestamps/順序不合法')
    if (payload.status === 'RUNNING' && (payload.phase !== 'preflight' || payload.exit_code !== 0 || alert !== 0)) fail('RUNNING phase/exit/alert 語意不合法')
    if (payload.status === 'READY' && (payload.phase !== 'complete' || payload.exit_code !== 0 || payload.recording_lane_exit_code !== 0 || alert !== 0)) fail('READY phase/exit/recording 語意不合法')
    if (payload.status === 'RECORDING_DATA_READY_RELEASE_BLOCKED' && (payload.phase !== 'release-best-effort' || payload.exit_code !== 0)) fail('blocked-release phase/exit 語意不合法')
    if (payload.status === 'DEFERRED' && (payload.exit_code !== 0 || alert !== 0)) fail('DEFERRED phase/exit/alert 語意不合法')
    if (payload.status === 'SKIPPED' && (payload.phase !== 'calendar' || payload.exit_code !== 0 || alert !== 0)) fail('SKIPPED phase/exit/alert 語意不合法')
    if (['BLOCKED','PENDING_OFFICIAL_DATA','REVIEW_REQUIRED'].includes(payload.status) && alert !== 1) fail('阻擋狀態必須 alert=1')
    if (payload.status === 'REVIEW_REQUIRED' && payload.exit_code !== 3) fail('REVIEW_REQUIRED exit 必須是 3')
    return
  }
  exactKeys(payload, PRECLOSE_KEYS, 'preclose receipt')
  if (alert !== 0) fail('preclose 只允許 --alert 0')
  if (payload.schema_version !== 'post-close-preclose-lane/v1' || !/^ep[1-9]\d*$/u.test(payload.episode)) fail('preclose identity 不合法')
  if (!RUN_ID.test(payload.run_id)) fail('preclose run_id 不合法')
  parseDate(payload.ran_on, 'ran_on')
  if (!Number.isFinite(Date.parse(payload.checked_at))) fail('checked_at 必須是有效 timestamp')
  if (!['PRECLOSE_READY','BLOCKED'].includes(payload.status)) fail('preclose status 不合法')
  if (!['created','skipped-existing'].includes(payload.collect_disposition)) fail('collect_disposition 不合法')
  if (payload.collect_disposition === 'skipped-existing' ? payload.collect_exit_code !== null : !Number.isInteger(payload.collect_exit_code)) fail('collect_exit_code/disposition 不一致')
  assertInteger(payload.check_exit_code, 'check_exit_code')
  if ((payload.status === 'PRECLOSE_READY') !== (payload.check_exit_code === 0 && (payload.collect_disposition === 'skipped-existing' || payload.collect_exit_code === 0))) fail('preclose status 與 collect/check exit 不一致')
  if (payload.artifact_path !== `${payload.episode}/editorial-intake.preclose.json` || payload.post_close_witness_written !== false) fail('preclose artifact/witness 語意不合法')
}
function parseDescriptor(raw) {
  const descriptor = parseClosedJson(raw, '--calendar-source-json')
  exactKeys(descriptor, ['profile','binding_ref','view_generation'], 'calendar source descriptor')
  exactKeys(descriptor.binding_ref, ['path','bytes','sha256'], 'binding_ref')
  if (descriptor.profile !== CALENDAR_SOURCE_PROFILE || !Number.isSafeInteger(descriptor.binding_ref.bytes) || descriptor.binding_ref.bytes < 0 || !SHA256.test(descriptor.binding_ref.sha256) || !SHA256.test(descriptor.view_generation)) fail('calendar source descriptor 不合法')
  return descriptor
}
function companion(handle, artifactRef, episode) {
  return {
    contract: 'calendar-source-companion/v1', artifact_ref: artifactRef,
    binding_ref: handle.binding_ref, episode, date: handle.data.B.selection_date,
    purpose: handle.data.B.purpose, generations: { view_generation: handle.view_generation },
  }
}
function atomicReplace(file, raw) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const temporary = `${file}.tmp-${process.pid}`
  fs.writeFileSync(temporary, raw, { flag: 'wx' })
  fs.renameSync(temporary, file)
}
function publishOne({ root, relative, raw, handle, episode }) {
  const stageRel = `${relative}.stage-${process.pid}`
  const stageFile = safeTarget(root, stageRel, 'stage payload')
  const stageCompRel = `${stageRel}.calendar-source.json`
  const stageCompFile = safeTarget(root, stageCompRel, 'stage companion')
  fs.mkdirSync(path.dirname(stageFile), { recursive: true })
  fs.writeFileSync(stageFile, raw, { flag: 'wx' })
  const stageCompRaw = Buffer.from(`${JSON.stringify(companion(handle, refFor(stageRel, raw), episode), null, 2)}\n`)
  fs.writeFileSync(stageCompFile, stageCompRaw, { flag: 'wx' })
  // The stage checker consumes the exact raw pair; it is deliberately not the ready-only public reader.
  if (!fs.readFileSync(stageFile).equals(raw)) fail('stage payload drifted before promotion')
  const checkedPayloadRaw = fs.readFileSync(stageFile)
  const checkedCompRaw = fs.readFileSync(stageCompFile)
  const checkedComp = parseClosedJson(checkedCompRaw, 'companion')
  exactKeys(checkedComp, ['contract','artifact_ref','binding_ref','episode','date','purpose','generations'], 'companion')
  exactKeys(checkedComp.artifact_ref, ['path','bytes','sha256'], 'companion.artifact_ref')
  exactKeys(checkedComp.binding_ref, ['path','bytes','sha256'], 'companion.binding_ref')
  exactKeys(checkedComp.generations, ['view_generation'], 'companion.generations')
  const expectedStageRef = refFor(stageRel, checkedPayloadRaw)
  if (checkedComp.contract !== 'calendar-source-companion/v1' || !sameRef(checkedComp.artifact_ref, expectedStageRef) ||
      !sameRef(checkedComp.binding_ref, handle.binding_ref) || checkedComp.episode !== episode ||
      checkedComp.date !== handle.data.B.selection_date || checkedComp.purpose !== handle.data.B.purpose ||
      checkedComp.generations.view_generation !== handle.view_generation) fail('checked companion 語意不合法')
  const finalRef = refFor(relative, raw)
  consumeCalendarSourceBindingLeaf({ podcastDir: root, handle, effect: fresh => {
    const leafPayload = fs.readFileSync(stageFile), leafCompRaw = fs.readFileSync(stageCompFile)
    if (!leafPayload.equals(checkedPayloadRaw) || !leafCompRaw.equals(checkedCompRaw) || fresh.view_generation !== handle.view_generation ||
        !sameRef(fresh.binding_ref, handle.binding_ref) || fresh.data.B.episode !== episode ||
        fresh.data.B.selection_date !== checkedComp.date || fresh.data.B.purpose !== checkedComp.purpose) fail('checked pair/source drifted before publication')
    const target = safeTarget(root, relative, 'witness target')
    const sidecar = safeTarget(root, `${relative}.calendar-source.json`, 'witness companion')
    const finalComp = structuredClone(checkedComp)
    finalComp.artifact_ref.path = relative
    const finalCompRaw = Buffer.from(`${JSON.stringify(finalComp, null, 2)}\n`)
    atomicReplace(target, raw)
    atomicReplace(sidecar, finalCompRaw)
    if (!fs.readFileSync(target).equals(raw) || !fs.readFileSync(sidecar).equals(finalCompRaw)) fail('published pair readback drifted')
    if (!sameRef(parseClosedJson(fs.readFileSync(sidecar), 'published companion').artifact_ref, finalRef)) fail('published companion triple drifted')
  } })
  fs.unlinkSync(stageFile)
  fs.unlinkSync(stageCompFile)
  return { artifact_ref: finalRef, companion_ref: refFor(`${relative}.calendar-source.json`, fs.readFileSync(path.join(root, `${relative}.calendar-source.json`))) }
}

export function writeBoundPostCloseWitness({ podcastRoot, calendarSourceEpisode, selectionDate, calendarSourceJson, mode, alert, raw }) {
  if (typeof podcastRoot !== 'string' || !path.isAbsolute(podcastRoot)) fail('--podcast-root 必須是 physical ABS path')
  const root = fs.realpathSync(podcastRoot)
  if (path.normalize(podcastRoot) !== root) fail('--podcast-root 必須是 physical ABS repo/podcast path')
  if (!Buffer.isBuffer(raw) || raw.length === 0) fail('stdin 必須是一份完整非空 UTF-8 JSON')
  const payload = parseClosedJson(raw, 'stdin JSON')
  validateWriterPayload(mode, payload, alert)
  const descriptor = parseDescriptor(calendarSourceJson)
  const active = activeEpisodeContract(root)
  const handle = readCalendarSourceBinding({ podcastDir: root, bindingRef: descriptor.binding_ref, episode: calendarSourceEpisode })
  if (descriptor.view_generation !== handle.view_generation || handle.data.B.episode !== calendarSourceEpisode || active.episodeArg !== calendarSourceEpisode || handle.data.B.selection_date !== selectionDate || active.airDate !== selectionDate) fail('operation/context/B identity 不一致')
  if (handle.data.B.purpose !== 'FORWARD_ISSUANCE' && handle.data.B.purpose !== 'RECORDING_KNOWN_FACTS') fail('binding purpose 不適用 witness writer')
  if (mode === 'preclose' && payload.episode !== calendarSourceEpisode) fail('preclose payload episode 與 operation target 不一致')
  const targets = mode === 'preclose'
    ? ['.tmp/post-close/preclose-latest.json']
    : [`.tmp/post-close/runs/${payload.run_id}.json`, '.tmp/post-close/latest.json', ...(alert ? [`.tmp/post-close/alerts/${payload.run_id}.json`] : [])]
  return { mode, targets: targets.map(relative => publishOne({ root, relative, raw, handle, episode: calendarSourceEpisode })) }
}

function readJsonObject(file, label) {
  let value
  try {
    value = JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch (error) {
    fail(`${label} 無法讀取或解析：${error.message}`)
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    fail(`${label} 根節點必須是 object`)
  }
  return value
}

function resolveRegularFile(podcastDir, relativePath, label) {
  const root = path.resolve(podcastDir)
  const target = path.resolve(root, relativePath)
  const relative = path.relative(root, target)
  if (relative.startsWith(`..${path.sep}`) || relative === '..' || path.isAbsolute(relative)) {
    fail(`${label} 越出 podcast root：${relativePath}`)
  }
  let stats
  try {
    stats = fs.lstatSync(target)
  } catch (error) {
    fail(`${label} 缺檔或無法讀取：${relativePath}（${error.message}）`)
  }
  if (stats.isSymbolicLink() || !stats.isFile()) {
    fail(`${label} 必須是 regular file 且不得為 symlink：${relativePath}`)
  }
  const rootReal = fs.realpathSync(root)
  const targetReal = fs.realpathSync(target)
  const realRelative = path.relative(rootReal, targetReal)
  if (realRelative.startsWith(`..${path.sep}`) || realRelative === '..' || path.isAbsolute(realRelative)) {
    fail(`${label} realpath 越出 podcast root：${relativePath}`)
  }
  return targetReal
}

function activeEpisodeContract(podcastDir, expectedEpisodeArg = null) {
  if (expectedEpisodeArg === null) {
    const registryPath = resolveRegularFile(podcastDir, 'episode-registry.json', 'episode registry')
    expectedEpisodeArg = readJsonObject(registryPath, 'episode registry').active_episode
  }
  if (!/^ep[1-9][0-9]*$/.test(String(expectedEpisodeArg ?? ''))) {
    fail(`--episode 必須是 ep<N>，收到「${String(expectedEpisodeArg ?? '')}」`)
  }
  const registryPath = resolveRegularFile(podcastDir, 'episode-registry.json', 'episode registry')
  const registry = readJsonObject(registryPath, 'episode registry')
  if (registry.active_episode !== expectedEpisodeArg) {
    fail(`只允許 active_episode：requested=${expectedEpisodeArg} active=${String(registry.active_episode)}`)
  }
  const entry = registry.episodes?.[expectedEpisodeArg]
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
    fail(`episode registry 缺 active entry=${expectedEpisodeArg}`)
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(entry.air_date ?? ''))) {
    fail(`active air_date 不合法：${String(entry.air_date ?? '')}`)
  }
  return { episodeArg: expectedEpisodeArg, airDate: entry.air_date }
}

function assertString(value, field) {
  if (typeof value !== 'string' || !value.trim()) fail(`${field} 必須是非空字串`)
}

function assertInteger(value, field) {
  if (!Number.isInteger(value)) fail(`${field} 必須是 integer`)
}

function taipeiCalendarDate(isoTimestamp) {
  if (typeof isoTimestamp !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/.test(isoTimestamp)) {
    fail('started_at 必須是帶 Z 的完整 ISO-8601 UTC timestamp')
  }
  const instant = new Date(isoTimestamp)
  if (Number.isNaN(instant.getTime())) fail('started_at 不是有效 timestamp')
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Taipei',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(instant)
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]))
  return `${values.year}-${values.month}-${values.day}`
}

export function validatePostCloseWitnessValue(witness, { airDate }) {
  if (!witness || typeof witness !== 'object' || Array.isArray(witness)) {
    fail('witness 根節點必須是 object')
  }
  const actualKeys = Object.keys(witness)
  const unknownKeys = actualKeys.filter((key) => !POST_CLOSE_WITNESS_KEYS.includes(key))
  const missingKeys = POST_CLOSE_WITNESS_KEYS.filter((key) => !Object.hasOwn(witness, key))
  if (unknownKeys.length) fail(`witness schema 有未知欄位：${unknownKeys.join('、')}`)
  if (missingKeys.length) fail(`witness schema 缺必要欄位：${missingKeys.join('、')}`)
  if (witness.schema_version !== POST_CLOSE_WITNESS_SCHEMA_VERSION) {
    fail(`schema_version 必須是 ${POST_CLOSE_WITNESS_SCHEMA_VERSION}`)
  }
  for (const field of [
    'run_id', 'started_at', 'updated_at', 'status', 'phase', 'episode',
    'node_path', 'node_version', 'message', 'log_path',
  ]) assertString(witness[field], field)
  for (const field of [
    'exit_code', 'recording_lane_exit_code', 'release_lane_exit_code',
    'strategy_evaluation_exit_code',
  ]) assertInteger(witness[field], field)
  if (witness.episode !== 'auto') fail('episode 必須是 auto')
  if (!POST_CLOSE_READY_STATUSES.includes(witness.status)) {
    fail('status 只能是 READY 或 RECORDING_DATA_READY_RELEASE_BLOCKED')
  }
  if (witness.status === 'READY' && witness.phase !== 'complete') {
    fail('status=READY 時 phase 必須是 complete')
  }
  if (witness.status === 'RECORDING_DATA_READY_RELEASE_BLOCKED' && witness.phase !== 'release-best-effort') {
    fail('status=RECORDING_DATA_READY_RELEASE_BLOCKED 時 phase 必須是 release-best-effort')
  }
  if (witness.exit_code !== 0) fail('exit_code 必須是 0')
  if (![0, 3].includes(witness.recording_lane_exit_code)) {
    fail('recording_lane_exit_code 只能是 0 或 3')
  }
  const witnessDate = taipeiCalendarDate(witness.started_at)
  if (witnessDate !== airDate) {
    fail(`started_at Asia/Taipei 日期漂移：active air_date=${airDate} witness=${witnessDate}`)
  }
  return {
    status: witness.status,
    recordingLaneExitCode: witness.recording_lane_exit_code,
    witnessDate,
  }
}

export function validateCurrentPostCloseWitness({
  podcastDir = DEFAULT_PODCAST_DIR,
  episodeArg,
  podcastRoot = null,
  calendarSourceEpisode = null,
  selectionDate = null,
  calendarSourceJson = null,
}) {
  const active = activeEpisodeContract(podcastDir, episodeArg)
  const witnessFile = resolveRegularFile(podcastDir, POST_CLOSE_WITNESS_PATH, 'post-close witness')
  const sidecarRelative = `${POST_CLOSE_WITNESS_PATH}.calendar-source.json`
  const postCloseDir = path.resolve(podcastDir, '.tmp/post-close')
  const hasOwnedResidue = fs.existsSync(postCloseDir) && fs.readdirSync(postCloseDir, { recursive: true })
    .some(entry => String(entry).includes('.calendar-source.json') || String(entry).includes('.stage-'))
  const hasBoundEvidence = fs.existsSync(path.resolve(podcastDir, sidecarRelative)) || hasOwnedResidue
  const supplied = [podcastRoot, calendarSourceEpisode, selectionDate, calendarSourceJson].filter(value => value !== null)
  if (hasBoundEvidence || supplied.length) {
    if (supplied.length !== 4) fail('bound --check 缺完整 calendar source context')
    if (!path.isAbsolute(podcastRoot) || fs.realpathSync(podcastRoot) !== fs.realpathSync(podcastDir)) fail('bound --check podcast root 不一致')
    const descriptor = parseDescriptor(calendarSourceJson)
    const selected = activeEpisodeContract(podcastDir)
    if (selected.episodeArg !== calendarSourceEpisode || selected.episodeArg !== episodeArg || selected.airDate !== selectionDate) fail('bound --check operation/context 不一致')
    const handle = readCalendarSourceBinding({ podcastDir, bindingRef: descriptor.binding_ref, episode: calendarSourceEpisode })
    const raw = fs.readFileSync(witnessFile)
    const compRaw = fs.readFileSync(resolveRegularFile(podcastDir, sidecarRelative, 'post-close witness companion'))
    const comp = parseClosedJson(compRaw, 'post-close witness companion')
    exactKeys(comp, ['contract','artifact_ref','binding_ref','episode','date','purpose','generations'], 'post-close witness companion')
    exactKeys(comp.artifact_ref, ['path','bytes','sha256'], 'companion.artifact_ref')
    exactKeys(comp.binding_ref, ['path','bytes','sha256'], 'companion.binding_ref')
    exactKeys(comp.generations, ['view_generation'], 'companion.generations')
    if (comp.contract !== 'calendar-source-companion/v1' || !sameRef(comp.artifact_ref, refFor(POST_CLOSE_WITNESS_PATH, raw)) ||
        !sameRef(comp.binding_ref, handle.binding_ref) || comp.episode !== calendarSourceEpisode ||
        comp.date !== selectionDate || comp.purpose !== handle.data.B.purpose || comp.generations.view_generation !== descriptor.view_generation ||
        descriptor.view_generation !== handle.view_generation) fail('bound --check pair/source linkage 不一致')
  }
  const witnessRaw = fs.readFileSync(witnessFile)
  const witness = hasBoundEvidence || supplied.length
    ? parseClosedJson(witnessRaw, 'post-close witness')
    : readJsonObject(witnessFile, 'post-close witness')
  const validated = validatePostCloseWitnessValue(witness, { airDate: active.airDate })
  return {
    ...active,
    ...validated,
    witness,
    path: POST_CLOSE_WITNESS_PATH,
  }
}

function parseCli(argv) {
  const options = {
    podcastDir: DEFAULT_PODCAST_DIR,
    episodeArg: null,
    check: false,
    writeWitness: null,
    alert: null,
    podcastRoot: null,
    calendarSourceEpisode: null,
    selectionDate: null,
    calendarSourceJson: null,
  }
  const seen = new Set()
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index]
    if (token === '--check') {
      if (options.check) fail('--check 重複')
      options.check = true
      continue
    }
    if (token === '--episode' || token === '--podcast-dir' || token === '--write-witness' || token === '--alert' ||
        token === '--podcast-root' || token === '--calendar-source-episode' || token === '--selection-date' || token === '--calendar-source-json') {
      if (seen.has(token)) fail(`${token} 重複`)
      seen.add(token)
      const value = argv[index + 1]
      if (!value || value.startsWith('--')) fail(`${token} 缺值`)
      index += 1
      if (token === '--episode') options.episodeArg = value
      if (token === '--podcast-dir') options.podcastDir = path.resolve(value)
      if (token === '--write-witness') options.writeWitness = value
      if (token === '--alert') { if (!/^[01]$/u.test(value)) fail('--alert 只允許字面 0 或 1'); options.alert = Number(value) }
      if (token === '--podcast-root') options.podcastRoot = value
      if (token === '--calendar-source-episode') options.calendarSourceEpisode = value
      if (token === '--selection-date') options.selectionDate = value
      if (token === '--calendar-source-json') options.calendarSourceJson = value
      continue
    }
    fail(`未知參數：${token}`)
  }
  if (options.check === Boolean(options.writeWitness)) fail('--check 與 --write-witness 必須且只能選一個')
  if (options.check && !options.episodeArg) fail('缺 --episode ep<N>')
  if (options.check) {
    const supplied = ['podcastRoot','calendarSourceEpisode','selectionDate','calendarSourceJson'].filter(key => options[key] !== null)
    if (supplied.length !== 0 && supplied.length !== 4) fail('bound --check 缺完整 calendar source context')
  }
  if (options.writeWitness) {
    if (!['post-close','preclose'].includes(options.writeWitness)) fail('--write-witness 只允許 post-close 或 preclose')
    if (![0, 1].includes(options.alert)) fail('--alert 只允許 0 或 1')
    for (const key of ['podcastRoot','calendarSourceEpisode','selectionDate','calendarSourceJson']) if (!options[key]) fail(`writer 缺 ${key}`)
    if (options.episodeArg || options.podcastDir !== DEFAULT_PODCAST_DIR) fail('writer 不接受 reader --episode/--podcast-dir')
  }
  return options
}

async function main() {
  try {
    const options = parseCli(process.argv.slice(2))
    if (options.writeWitness) {
      const chunks = []
      for await (const chunk of process.stdin) chunks.push(chunk)
      const result = writeBoundPostCloseWitness({
        podcastRoot: options.podcastRoot, calendarSourceEpisode: options.calendarSourceEpisode,
        selectionDate: options.selectionDate, calendarSourceJson: options.calendarSourceJson,
        mode: options.writeWitness, alert: options.alert, raw: Buffer.concat(chunks),
      })
      console.log(JSON.stringify({ status: 'WRITTEN', ...result }))
      return
    }
    const result = validateCurrentPostCloseWitness(options)
    console.log(
      `POST_CLOSE_WITNESS_PASS ${result.episodeArg} air_date=${result.airDate} ` +
      `status=${result.status} recording_lane_exit_code=${result.recordingLaneExitCode} ` +
      `path=${result.path}`,
    )
  } catch (error) {
    const cause = error?.cause ? ` cause=${error.cause.code ?? error.cause.name ?? 'Error'}:${error.cause.message}` : ''
    if (error?.critical === true) console.error(`POST_CLOSE_WITNESS_BLOCKED name=${error.name ?? 'Error'} code=${error.code ?? 'UNKNOWN'} critical=true ${error.message}${cause}`)
    else console.error(`POST_CLOSE_WITNESS_BLOCKED ${error.message}${cause}`)
    process.exit(error instanceof PostCloseWitnessError ? 1 : 2)
  }
}

const isMain = process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))
if (isMain) await main()
