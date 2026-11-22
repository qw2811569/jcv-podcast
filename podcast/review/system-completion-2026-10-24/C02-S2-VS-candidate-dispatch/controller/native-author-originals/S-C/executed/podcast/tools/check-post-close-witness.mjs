#!/usr/bin/env node

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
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
  if (mode === 'post-close') {
    exactKeys(payload, POST_CLOSE_WITNESS_KEYS, 'post-close witness')
    if (payload.schema_version !== POST_CLOSE_WITNESS_SCHEMA_VERSION) fail('post-close schema_version 不合法')
    if (!RUN_ID.test(payload.run_id)) fail('run_id 不合法')
    if (!WRITER_STATUSES.includes(payload.status)) fail('writer status 不在 closed8')
    for (const field of ['run_id','started_at','updated_at','status','phase','episode','node_path','node_version','message','log_path']) assertString(payload[field], field)
    for (const field of ['exit_code','recording_lane_exit_code','release_lane_exit_code','strategy_evaluation_exit_code']) assertInteger(payload[field], field)
    if (payload.episode !== 'auto') fail('episode 必須是 auto')
    if (payload.status === 'READY' && (payload.phase !== 'complete' || payload.exit_code !== 0)) fail('READY phase/exit 語意不合法')
    if (payload.status === 'RECORDING_DATA_READY_RELEASE_BLOCKED' && (payload.phase !== 'release-best-effort' || payload.exit_code !== 0)) fail('blocked-release phase/exit 語意不合法')
    if (alert === 1 && !['BLOCKED','PENDING_OFFICIAL_DATA','REVIEW_REQUIRED'].includes(payload.status)) fail('alert=1 只允許阻擋狀態')
    return
  }
  exactKeys(payload, PRECLOSE_KEYS, 'preclose receipt')
  if (alert !== 0) fail('preclose 只允許 --alert 0')
  if (payload.schema_version !== 'post-close-preclose-lane/v1' || !/^ep[1-9]\d*$/u.test(payload.episode)) fail('preclose identity 不合法')
  if (!RUN_ID.test(payload.run_id)) fail('preclose run_id 不合法')
  parseDate(payload.ran_on, 'ran_on')
  if (!['PRECLOSE_READY','BLOCKED'].includes(payload.status)) fail('preclose status 不合法')
  if (!['created','skipped-existing'].includes(payload.collect_disposition)) fail('collect_disposition 不合法')
  if (payload.collect_disposition === 'skipped-existing' ? payload.collect_exit_code !== null : !Number.isInteger(payload.collect_exit_code)) fail('collect_exit_code/disposition 不一致')
  assertInteger(payload.check_exit_code, 'check_exit_code')
  if (payload.artifact_path !== `${payload.episode}/editorial-intake.preclose.json` || payload.post_close_witness_written !== false) fail('preclose artifact/witness 語意不合法')
}
function parseDescriptor(raw) {
  let descriptor
  try { descriptor = JSON.parse(raw) } catch (error) { fail(`--calendar-source-json 無法解析：${error.message}`) }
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
  const checkedComp = JSON.parse(fs.readFileSync(stageCompFile))
  exactKeys(checkedComp, ['contract','artifact_ref','binding_ref','episode','date','purpose','generations'], 'companion')
  const finalRef = refFor(relative, raw)
  consumeCalendarSourceBindingLeaf({ podcastDir: root, handle, effect: fresh => {
    if (!fs.readFileSync(stageFile).equals(raw) || fresh.view_generation !== handle.view_generation || fresh.data.B.episode !== episode) fail('checked pair/source drifted before publication')
    const target = safeTarget(root, relative, 'witness target')
    const sidecar = safeTarget(root, `${relative}.calendar-source.json`, 'witness companion')
    atomicReplace(target, raw)
    atomicReplace(sidecar, Buffer.from(`${JSON.stringify(companion(fresh, finalRef, episode), null, 2)}\n`))
    if (!fs.readFileSync(target).equals(raw)) fail('published payload readback drifted')
  } })
  fs.unlinkSync(stageFile)
  fs.unlinkSync(stageCompFile)
  return { artifact_ref: finalRef, companion_ref: refFor(`${relative}.calendar-source.json`, fs.readFileSync(path.join(root, `${relative}.calendar-source.json`))) }
}

export function writeBoundPostCloseWitness({ podcastRoot, calendarSourceEpisode, selectionDate, calendarSourceJson, mode, alert, raw }) {
  const root = fs.realpathSync(podcastRoot)
  if (!Buffer.isBuffer(raw) || raw.length === 0) fail('stdin 必須是一份完整非空 UTF-8 JSON')
  let payload
  try { payload = JSON.parse(raw.toString('utf8')) } catch (error) { fail(`stdin JSON 無法解析：${error.message}`) }
  validateWriterPayload(mode, payload, alert)
  const descriptor = parseDescriptor(calendarSourceJson)
  const active = activeEpisodeContract(root, calendarSourceEpisode)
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

function activeEpisodeContract(podcastDir, expectedEpisodeArg) {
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
}) {
  const active = activeEpisodeContract(podcastDir, episodeArg)
  const witnessFile = resolveRegularFile(podcastDir, POST_CLOSE_WITNESS_PATH, 'post-close witness')
  const witness = readJsonObject(witnessFile, 'post-close witness')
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
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index]
    if (token === '--check') {
      if (options.check) fail('--check 重複')
      options.check = true
      continue
    }
    if (token === '--episode' || token === '--podcast-dir' || token === '--write-witness' || token === '--alert' ||
        token === '--podcast-root' || token === '--calendar-source-episode' || token === '--selection-date' || token === '--calendar-source-json') {
      const value = argv[index + 1]
      if (!value || value.startsWith('--')) fail(`${token} 缺值`)
      index += 1
      if (token === '--episode') options.episodeArg = value
      if (token === '--podcast-dir') options.podcastDir = path.resolve(value)
      if (token === '--write-witness') options.writeWitness = value
      if (token === '--alert') options.alert = Number(value)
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
  if (options.writeWitness) {
    if (!['post-close','preclose'].includes(options.writeWitness)) fail('--write-witness 只允許 post-close 或 preclose')
    if (![0, 1].includes(options.alert)) fail('--alert 只允許 0 或 1')
    for (const key of ['podcastRoot','calendarSourceEpisode','selectionDate','calendarSourceJson']) if (!options[key]) fail(`writer 缺 ${key}`)
    if (options.episodeArg || options.podcastDir !== DEFAULT_PODCAST_DIR) fail('writer 不接受 reader --episode/--podcast-dir')
  }
  return options
}

function main() {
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
    console.error(`POST_CLOSE_WITNESS_BLOCKED name=${error.name ?? 'Error'} code=${error.code ?? 'UNKNOWN'} critical=${error.critical === true} ${error.message}${cause}`)
    process.exit(error instanceof PostCloseWitnessError ? 1 : 2)
  }
}

const isMain = process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))
if (isMain) main()
