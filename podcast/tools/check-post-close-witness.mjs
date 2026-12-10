#!/usr/bin/env node

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const POST_CLOSE_WITNESS_PATH = '.tmp/post-close/latest.json'
export const POST_CLOSE_WITNESS_SCHEMA_VERSION = 'post-close-operational-witness/v1'
export const POST_CLOSE_READY_STATUSES = Object.freeze([
  'READY',
  'RECORDING_DATA_READY_RELEASE_BLOCKED',
])

// EP78 HA 12/4 20:3x：研究專用 PARTIAL witness。只有明示 allowPartialResearch（研究 prepare／研究 brief）才接受；
// recording、release、publish 與其他 READY 路徑一律照舊拒收。PARTIAL 不是任何就緒聲明。
export const POST_CLOSE_PARTIAL_STATUS = 'PARTIAL_RESEARCH_ONLY'
export const POST_CLOSE_PARTIAL_PHASE = 'research-only'
export const POST_CLOSE_PARTIAL_SKIPS = Object.freeze({
  REVEAL_PREVIOUS_WINDOW_SOURCE_MISSING: '上集公開預告母體（previous-window published-calls）缺件：reveal／definition-lock／adjudication／recording lane／strategy evaluation 未執行',
})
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

function validatePartialWitness(witness, { airDate, episode }) {
  const partial = witness.partial
  if (witness.phase !== POST_CLOSE_PARTIAL_PHASE) fail(`status=${POST_CLOSE_PARTIAL_STATUS} 時 phase 必須是 ${POST_CLOSE_PARTIAL_PHASE}`)
  if (witness.exit_code !== 0) fail('exit_code 必須是 0')
  if (witness.recording_lane_exit_code !== -1 || witness.release_lane_exit_code !== -1 || witness.strategy_evaluation_exit_code !== -1) {
    fail('PARTIAL witness 的 recording／release／evaluation exit 必須都是 -1（未執行）')
  }
  if (!partial || typeof partial !== 'object' || Array.isArray(partial)) fail('PARTIAL witness 缺 partial 物件')
  const keys = ['schema', 'episode', 'air_date', 'run_id', 'skipped', 'missing_sections', 'recording_ready', 'release_ready', 'publish_ready']
  if (Object.keys(partial).sort().join(',') !== [...keys].sort().join(',')) fail('PARTIAL witness 的 partial 欄位不符')
  if (partial.schema !== 'post-close-partial-research/v1') fail('partial.schema 不符')
  if (episode && partial.episode !== episode) fail(`partial.episode ${partial.episode} 不是 active ${episode}`)
  if (partial.air_date !== airDate) fail(`partial.air_date ${partial.air_date} 不是 active air_date ${airDate}`)
  if (partial.run_id !== witness.run_id) fail('partial.run_id 與 witness.run_id 不符')
  if (partial.recording_ready !== false || partial.release_ready !== false || partial.publish_ready !== false) {
    fail('PARTIAL witness 不得宣稱 recording／release／publish 就緒')
  }
  if (!Array.isArray(partial.skipped) || !partial.skipped.length || partial.skipped.some((code) => !Object.hasOwn(POST_CLOSE_PARTIAL_SKIPS, code))) {
    fail('partial.skipped 必須是具名、已知的 skip 代碼')
  }
  if (!Array.isArray(partial.missing_sections) || !partial.missing_sections.length || partial.missing_sections.some((item) => typeof item !== 'string' || !item.trim())) {
    fail('partial.missing_sections 必須是非空字串陣列')
  }
}

export function validatePostCloseWitnessValue(witness, { airDate, allowPartialResearch = false, episode = null }) {
  if (!witness || typeof witness !== 'object' || Array.isArray(witness)) {
    fail('witness 根節點必須是 object')
  }
  if (witness.status === POST_CLOSE_PARTIAL_STATUS) {
    if (!allowPartialResearch) fail(`status=${POST_CLOSE_PARTIAL_STATUS} 只供研究交接，這條路徑不接受`)
    const required = [...POST_CLOSE_WITNESS_KEYS, 'partial']
    const extra = Object.keys(witness).filter((key) => !required.includes(key))
    const missing = required.filter((key) => !Object.hasOwn(witness, key))
    if (extra.length || missing.length) fail(`PARTIAL witness schema 不符：多 ${extra.join('、') || '無'}／缺 ${missing.join('、') || '無'}`)
    if (witness.schema_version !== POST_CLOSE_WITNESS_SCHEMA_VERSION) fail(`schema_version 必須是 ${POST_CLOSE_WITNESS_SCHEMA_VERSION}`)
    if (witness.episode !== 'auto') fail('episode 必須是 auto')
    validatePartialWitness(witness, { airDate, episode })
    const witnessDate = taipeiCalendarDate(witness.started_at)
    if (witnessDate !== airDate) fail(`started_at Asia/Taipei 日期漂移：active air_date=${airDate} witness=${witnessDate}`)
    return { status: witness.status, recordingLaneExitCode: -1, witnessDate, partial: witness.partial }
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
  allowPartialResearch = false,
}) {
  const active = activeEpisodeContract(podcastDir, episodeArg)
  const witnessFile = resolveRegularFile(podcastDir, POST_CLOSE_WITNESS_PATH, 'post-close witness')
  const witness = readJsonObject(witnessFile, 'post-close witness')
  const validated = validatePostCloseWitnessValue(witness, { airDate: active.airDate, allowPartialResearch, episode: active.episodeArg ?? episodeArg })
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
  }
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index]
    if (token === '--check') {
      if (options.check) fail('--check 重複')
      options.check = true
      continue
    }
    if (token === '--allow-partial-research') {
      options.allowPartialResearch = true
      continue
    }
    if (token === '--episode' || token === '--podcast-dir') {
      const value = argv[index + 1]
      if (!value || value.startsWith('--')) fail(`${token} 缺值`)
      index += 1
      if (token === '--episode') options.episodeArg = value
      if (token === '--podcast-dir') options.podcastDir = path.resolve(value)
      continue
    }
    fail(`未知參數：${token}`)
  }
  if (!options.check) fail('必須指定 --check')
  if (!options.episodeArg) fail('缺 --episode ep<N>')
  return options
}

function main() {
  try {
    const options = parseCli(process.argv.slice(2))
    const result = validateCurrentPostCloseWitness(options)
    console.log(
      `POST_CLOSE_WITNESS_PASS ${result.episodeArg} air_date=${result.airDate} ` +
      `status=${result.status} recording_lane_exit_code=${result.recordingLaneExitCode} ` +
      `path=${result.path}`,
    )
  } catch (error) {
    console.error(`POST_CLOSE_WITNESS_BLOCKED ${error.message}`)
    process.exit(error instanceof PostCloseWitnessError ? 1 : 2)
  }
}

const isMain = process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))
if (isMain) main()
