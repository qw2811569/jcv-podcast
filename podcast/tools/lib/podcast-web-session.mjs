// C08-U27-WEB-NORMAL-1：預設關閉的 Claude web normal staging helper。
//
// 邊界（不是 native web 接通、不是 canonical 主筆切換）：
//   - 沒有任何 tick／inbox／author job import 這支；每個會寫檔的入口都要 enabled === true，
//     而且只寫 caller 明示、已存在、與 podcast root／repo／受保護 root 都不重疊的隔離 output root。
//   - podcast root 一律唯讀：不取 writer guard、不寫 staged／review／inbox／source-freeze，
//     缺有效凍結回 WAITING_SOURCE_FREEZE，不替正在製作的原料先凍結。
//   - 來源只認原 producer 已落地的 brief／source-freeze／method snapshot 與真 checker 狀態；
//     研究階段（週三 1 件、週五 3 件）沒過就 WAITING_RESEARCH，寫稿三原件不能代替研究。
//   - raw3（broadcast-script.md、title-and-description.md、candidate-review.md）exact UTF-8
//     bytes 不可變。程式只代算 SHA、補 schema／episode／sources 完整性欄、用原 mergeReviewMarkdown
//     合併唯一 fence；四問、anchor、lessons、reviewed_at、blocking_findings 與散文由主筆交。
//   - normal budget：穩定 subject = episode＋air_date＋slot＋normal-author，r0 → 一次 exact-parent r1。
//     request／session／packet／content 都不是額度鍵；O_EXCL reservation 決定唯一贏家，
//     crash 保留 reservation／原件／journal 精確續接，不刪、不重建、不 reset。
//   - 產出只是可 review 的 envelope／plan 與候選收據，不標 ACCEPTED／ADOPTED／READY；
//     canonical 切換須沿用同一 lineage，缺 binding 證據時一律 WAITING_CANONICAL_LINEAGE_BINDING。
//   - D1–D3 native 依賴沒有實作驗證器，任何申報（Artifact、GitHub sync、CLI fixture、actor code）
//     都只回對應 WAITING，不升格。
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

import { loadEpisodeContract } from './episode-contract.mjs'
import { AUTHOR_TRANSACTION_RELATIVE } from './podcast-author-policy.mjs'
import { COWORK_SELF_REVIEW_FENCE_TAG, COWORK_SELF_REVIEW_SCHEMA_VERSION } from './cowork-editorial-review.mjs'
import { inspectSourceFreeze } from './podcast-source-freeze.mjs'
import { inspectCoworkHandoff } from '../run-cowork-handoff.mjs'
import { checkCoworkBrief } from '../check-cowork-brief.mjs'
import { checkCoworkStaged, checkStagedContent } from '../check-cowork-staged.mjs'
import { INBOX_SCHEMA_VERSION, mergeReviewMarkdown } from '../run-podcast-inbox-job.mjs'
import { FRIDAY_EVENT_FILES } from '../promote-friday-events.mjs'

export const WEB_NORMAL_STAGING_SCHEMA = 'podcast-web-normal-staging/v1'
export const WEB_NORMAL_PACKET_SCHEMA = 'podcast-web-normal-packet/v1'
export const WEB_NORMAL_ENABLED_BY_DEFAULT = false
export const RAW3_FILES = Object.freeze(['broadcast-script.md', 'title-and-description.md', 'candidate-review.md'])
export const NORMAL_REVISION_CAP = 1
export const NATIVE_DEPENDENCIES = Object.freeze({
  D1: 'WAITING_PRIVATE_DRIVE_IDENTITY',
  D2: 'WAITING_WEB_SOURCE_READ',
  D3: 'WAITING_RAW3_TRANSPORT',
})
export const CANONICAL_BINDING_WAITING = 'WAITING_CANONICAL_LINEAGE_BINDING'
const WRITING_READY_STATES = new Set(['WRITING_REQUIRED', 'WRITING_REVIEW_REQUIRED', 'SELF_REVIEWED_DRAFT'])
const RESEARCH_WAIT_STATES = new Set(['RESEARCH_REQUIRED', 'RESEARCH_REPAIR_REQUIRED'])
const PREPARE_WAIT_STATES = new Set(['WRITING_PREPARE_REQUIRED', 'WRITING_BINDING_BLOCKED'])
const PROTECTED_STATES = new Set(['RECORDED_PROTECTED', 'RECORDING_STATE_BLOCKED', 'INBOX_TRANSACTION_BLOCKED', 'SKIPPED'])
const MODULE_REPO_ROOT = path.resolve(import.meta.dirname, '../../..')
const SHA_RE = /^[a-f0-9]{64}$/u
const CLAIMS = Object.freeze({ accepted: false, adopted: false, ready: false, recording_ready: false, canonical: false, published: false })

const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
const stableSha = value => sha(Buffer.from(JSON.stringify(value), 'utf8'))
const jsonBytes = value => Buffer.from(`${JSON.stringify(value, null, 2)}\n`, 'utf8')

export class WebSessionError extends Error {
  constructor(code, detail = '') { super(detail ? `${code} ${detail}` : code); this.name = 'WebSessionError'; this.code = code }
}
const fail = (code, detail) => { throw new WebSessionError(code, detail) }
const within = (root, candidate) => {
  const relative = path.relative(root, candidate)
  return relative === '' || (!relative.startsWith(`..${path.sep}`) && relative !== '..' && !path.isAbsolute(relative))
}

// ---- isolated output root ----

// 只接受 caller 先建立好的絕對真目錄：每層 lstat 拒 symlink，realpath 必須等於字面路徑，
// 與 podcast root、本 repo、caller 指定的受保護 root 互不包含，也不能是同一 inode 的掛載別名。
export function resolveStagingRoot({ outputRoot, podcastDir, protectedRoots = [] }) {
  if (typeof outputRoot !== 'string' || !path.isAbsolute(outputRoot) || outputRoot.includes('\0') ||
      outputRoot.split(/[\\/]/u).includes('..')) fail('STAGING_ROOT_NOT_ABSOLUTE', String(outputRoot))
  const lexical = path.resolve(outputRoot)
  let current = path.parse(lexical).root
  for (const part of lexical.slice(current.length).split(path.sep).filter(Boolean)) {
    current = path.join(current, part)
    let stat
    try { stat = fs.lstatSync(current) } catch (error) { fail('STAGING_ROOT_MISSING', `${current} ${error.code ?? ''}`) }
    if (stat.isSymbolicLink()) fail('STAGING_ROOT_SYMLINK', current)
    if (!stat.isDirectory()) fail('STAGING_ROOT_NOT_DIRECTORY', current)
  }
  const real = fs.realpathSync(lexical)
  if (real !== lexical) fail('STAGING_ROOT_ALIAS', lexical)
  // 其他 repo／worktree 內一律拒絕：staging 不得落在任何 git 工作樹裡（含本 repo 以外的 checkout）。
  for (let dir = real; ; dir = path.dirname(dir)) {
    if (lexists(path.join(dir, '.git'))) fail('STAGING_ROOT_INSIDE_REPOSITORY', dir)
    if (path.dirname(dir) === dir) break
  }
  const realStat = fs.statSync(real)
  const guarded = [podcastDir, MODULE_REPO_ROOT, ...protectedRoots].map(value => {
    if (typeof value !== 'string' || !value) fail('PROTECTED_ROOT_INVALID', String(value))
    const resolved = path.resolve(value)
    try { return fs.realpathSync(resolved) } catch { return resolved }
  })
  for (const root of guarded) {
    if (within(root, real) || within(real, root)) fail('STAGING_ROOT_OVERLAPS_PROTECTED', `${real} ~ ${root}`)
    try {
      const stat = fs.statSync(root)
      if (stat.dev === realStat.dev && stat.ino === realStat.ino) fail('STAGING_ROOT_OVERLAPS_PROTECTED', `${real} inode ${root}`)
    } catch (error) { if (error instanceof WebSessionError) throw error }
  }
  return real
}

// staging root 內的子目錄：逐層 lstat，已存在者必須是真目錄，缺的才 mkdir（不 recursive 跟隨別名）。
function stagingDir(stagingRoot, relativeParts) {
  let current = stagingRoot
  for (const part of relativeParts) {
    if (!part || part === '.' || part === '..' || part.includes('/') || part.includes('\\')) fail('STAGING_UNSAFE_PATH', relativeParts.join('/'))
    current = path.join(current, part)
    try { fs.mkdirSync(current, { mode: 0o700 }) } catch (error) { if (error.code !== 'EEXIST') throw error }
    const stat = fs.lstatSync(current)
    if (stat.isSymbolicLink() || !stat.isDirectory()) fail('STAGING_UNSAFE_PATH', current)
  }
  return current
}

function readRegularIn(root, file) {
  const stat = fs.lstatSync(file)
  if (stat.isSymbolicLink() || !stat.isFile() || !within(root, fs.realpathSync(file))) fail('STAGING_UNSAFE_PATH', file)
  return fs.readFileSync(file)
}

// 不可變寫入：O_EXCL 建檔＋fsync；已存在時 bytes 必須逐位元相同，否則保留現場 fail closed。
function writeOnce(file, bytes) {
  try {
    const fd = fs.openSync(file, 'wx', 0o600)
    try { fs.writeFileSync(fd, bytes); fs.fsyncSync(fd) } finally { fs.closeSync(fd) }
    return 'written'
  } catch (error) {
    if (error.code !== 'EEXIST') throw error
    const stat = fs.lstatSync(file)
    if (stat.isSymbolicLink() || !stat.isFile() || !fs.readFileSync(file).equals(bytes)) fail('FOREIGN_MUTATION_PRESERVED', file)
    return 'existing'
  }
}

function appendJournal(dir, event) {
  const file = path.join(dir, 'journal.jsonl')
  try { const stat = fs.lstatSync(file); if (stat.isSymbolicLink() || !stat.isFile()) fail('STAGING_UNSAFE_PATH', file) }
  catch (error) { if (error instanceof WebSessionError || error.code !== 'ENOENT') throw error }
  fs.appendFileSync(file, `${JSON.stringify({ ...event, at: new Date().toISOString() })}\n`, { mode: 0o600 })
}

// ---- read-only source inspection ----

function podcastRegular(root, relative) {
  if (typeof relative !== 'string' || !relative || path.isAbsolute(relative) || relative.includes('\\') ||
      relative.split('/').some(part => !part || part === '.' || part === '..')) fail('SOURCE_GAP_UNSAFE_PATH', String(relative))
  let current = root
  for (const part of relative.split('/')) {
    current = path.join(current, part)
    const stat = fs.lstatSync(current)
    if (stat.isSymbolicLink()) fail('SOURCE_GAP_SYMLINK', relative)
  }
  if (!fs.lstatSync(current).isFile()) fail('SOURCE_GAP_NOT_FILE', relative)
  return fs.readFileSync(current)
}

function lexists(file) {
  try { fs.lstatSync(file); return true } catch (error) { return error.code !== 'ENOENT' }
}

function receiptFor(root, relative, role = null) {
  const bytes = podcastRegular(root, relative)
  return { ...(role ? { role } : {}), path: relative, sha256: sha(bytes), bytes: bytes.length }
}

// mutation 前的分流：EP65 與 comparison 不在本 helper；actor／replay 不得改變身分或 root 模式。
function routeGate({ episode, mode, actor, replay }) {
  if (actor !== undefined) return { status: 'ACTOR_OVERRIDE_REFUSED', errors: ['staging 不收 actor；不得用 code／cowork／trusted actor 改變現行 role guard'] }
  if (replay !== undefined && replay !== false) return { status: 'REPLAY_REFUSED', errors: ['staging 不走 replay root 模式'] }
  if (episode === 'ep65') return { status: 'GAP_EP65_ORIGINAL_COMPARISON_ROUTE_ONLY', errors: ['EP65 只走原兩臂比較／本人採用入口；staging 不初始化、修復或採用'] }
  if (mode !== 'normal') return { status: 'GAP_COMPARISON_UNSUPPORTED', errors: [`mode=${String(mode)}；非 EP65 comparison 沒有已核契約`] }
  return null
}

export function inspectWebNormalSource({
  podcastDir, now = new Date(), mode = 'normal', actor, replay,
  briefChecker = checkCoworkBrief, stagedChecker = checkCoworkStaged, inspect = inspectCoworkHandoff,
}) {
  const root = fs.realpathSync(path.resolve(podcastDir))
  const contract = loadEpisodeContract({ podcastDir: root, episodeArg: 'auto' })
  const episode = contract.episodeArg
  const entry = contract.registry
  const base = { schema: WEB_NORMAL_STAGING_SCHEMA, episode, air_date: entry.air_date, slot_type: entry.slot_type,
    read_only: true, native: { ...NATIVE_DEPENDENCIES }, claims: { ...CLAIMS } }
  const routed = routeGate({ episode, mode, actor, replay })
  if (routed) return { ...base, ...routed }
  // guard／author 交易：lexists 即擋（含 dangling symlink 或讀不到），不讀內容決定放行。
  if (lexists(path.join(root, episode, 'cowork', '.session-lock'))) {
    return { ...base, status: 'GUARD_BUSY', errors: ['writer guard 持有中；staging 不讀半寫來源、不搶鎖'] }
  }
  if (lexists(path.join(root, episode, AUTHOR_TRANSACTION_RELATIVE))) {
    return { ...base, status: 'AUTHOR_TRANSACTION_BLOCKED', errors: [`${episode}/${AUTHOR_TRANSACTION_RELATIVE} 存在`] }
  }
  const observed = inspect({ podcastDir: root, episodeArg: episode, now, briefChecker, stagedChecker })
  if (PROTECTED_STATES.has(observed.state)) return { ...base, status: observed.state, errors: observed.errors ?? [], next_action: observed.next_action }
  if (observed.state === 'INPUT_BLOCKED') return { ...base, status: 'WAITING_SOURCE', errors: observed.errors ?? [] }
  if (RESEARCH_WAIT_STATES.has(observed.state)) return { ...base, status: 'WAITING_RESEARCH', handoff_state: observed.state, errors: observed.errors ?? [] }
  if (PREPARE_WAIT_STATES.has(observed.state)) return { ...base, status: 'WAITING_WRITING_PREPARE', handoff_state: observed.state, errors: observed.errors ?? [] }
  if (!WRITING_READY_STATES.has(observed.state)) return { ...base, status: 'SOURCE_GAP_UNEXPECTED_STATE', handoff_state: observed.state, errors: observed.errors ?? [] }

  const freeze = inspectSourceFreeze({ podcastDir: root, episode, entry })
  if (freeze.status !== 'SOURCE_FREEZE_VALID') return { ...base, status: freeze.status, errors: freeze.errors }
  // 研究階段原件：週三 1、週五 3，exact 集合，真檔 readback。
  const researchFiles = entry.slot_type === 'fri' ? ['research-pack.md', ...FRIDAY_EVENT_FILES] : ['research-pack.md']
  const researchStage = []
  for (const name of researchFiles) {
    try { researchStage.push(receiptFor(root, `${episode}/cowork/staged/${name}`, 'research_stage')) }
    catch (error) { return { ...base, status: 'WAITING_RESEARCH', errors: [`研究階段原件 ${name}：${error.message}`] } }
  }
  let writingBrief
  try {
    const bytes = podcastRegular(root, `${episode}/cowork/brief.writing.json`)
    writingBrief = { receipt: { path: `${episode}/cowork/brief.writing.json`, sha256: sha(bytes), bytes: bytes.length }, value: JSON.parse(bytes) }
  } catch (error) { return { ...base, status: 'WAITING_WRITING_PREPARE', errors: [error.message] } }
  const brief = writingBrief.value
  if (brief.episode !== episode || brief.phase !== 'writing' || brief.air_date !== entry.air_date || brief.slot_type !== entry.slot_type) {
    return { ...base, status: 'SOURCE_GAP_BRIEF_IDENTITY', errors: ['writing brief episode／phase／date／slot 不符'] }
  }
  // brief 收據逐件 readback：缺檔、路徑越界或 bytes／SHA 漂移即 SOURCE_GAP，不補造。
  const sources = []
  for (const input of brief.required_inputs ?? []) {
    let actual
    try { actual = receiptFor(root, input.path, input.role) }
    catch (error) { return { ...base, status: 'SOURCE_GAP', errors: [`role=${input.role} ${error.message}`] } }
    if (actual.sha256 !== input.sha256 || actual.bytes !== input.bytes) {
      return { ...base, status: 'SOURCE_GAP_DRIFT', errors: [`role=${input.role} path=${input.path} brief=${input.sha256}/${input.bytes} actual=${actual.sha256}/${actual.bytes}`] }
    }
    sources.push(actual)
  }
  const researchPack = researchStage[0]
  if (!sources.some(input => input.role === 'staged_research_pack' && input.sha256 === researchPack.sha256)) {
    return { ...base, status: 'WAITING_RESEARCH', errors: ['writing brief 未綁定現行 staged research-pack；研究採用後須重跑 writing prepare'] }
  }
  return {
    ...base, status: 'SOURCE_READY', handoff_state: observed.state,
    core: {
      episode, air_date: entry.air_date, slot_type: entry.slot_type,
      research_brief: freeze.research_brief, writing_brief: writingBrief.receipt,
      source_freeze: freeze.freeze, method_manifest: freeze.method_manifest,
      research_stage: researchStage, sources,
    },
  }
}

// ---- packet export ----

function packetFiles(core) {
  const seen = new Map()
  const add = item => { if (item && !seen.has(item.path)) seen.set(item.path, { path: item.path, sha256: item.sha256, bytes: item.bytes }) }
  add(core.research_brief); add(core.writing_brief); add(core.source_freeze)
  if (core.method_manifest) { add(core.method_manifest); for (const input of core.method_manifest.inputs) add(input) }
  for (const item of core.research_stage) add(item)
  for (const item of core.sources) add(item)
  return [...seen.values()].sort((a, b) => a.path.localeCompare(b.path, 'en'))
}

export function webNormalPacketId(core) {
  return stableSha({ schema: WEB_NORMAL_PACKET_SCHEMA, core })
}

export function exportWebNormalPacket({ enabled = WEB_NORMAL_ENABLED_BY_DEFAULT, podcastDir, outputRoot, protectedRoots = [], ...options }) {
  if (enabled !== true) return { status: 'DISABLED_BY_DEFAULT', writes: 0 }
  const stagingRoot = resolveStagingRoot({ outputRoot, podcastDir, protectedRoots })
  const root = fs.realpathSync(path.resolve(podcastDir))
  const source = inspectWebNormalSource({ podcastDir: root, ...options })
  if (source.status !== 'SOURCE_READY') return { ...source, writes: 0 }
  const { core } = source
  const packetId = webNormalPacketId(core)
  const dir = stagingDir(stagingRoot, [core.episode, 'packets', packetId])
  const files = []
  for (const item of packetFiles(core)) {
    // 單次讀取→比對收據→寫副本→副本 readback；讀到的 bytes 與 inspect 當下不同即 drift。
    const bytes = podcastRegular(root, item.path)
    if (sha(bytes) !== item.sha256 || bytes.length !== item.bytes) fail('SOURCE_GAP_DRIFT', item.path)
    const parts = ['files', ...item.path.split('/')]
    const target = path.join(stagingDir(dir, parts.slice(0, -1)), parts.at(-1))
    writeOnce(target, bytes)
    const copy = readRegularIn(stagingRoot, target)
    if (sha(copy) !== item.sha256 || copy.length !== item.bytes) fail('PACKET_READBACK_MISMATCH', item.path)
    files.push({ ...item, packet_path: parts.join('/') })
  }
  const manifest = {
    schema: WEB_NORMAL_PACKET_SCHEMA, packet_id: packetId, staging_only: true,
    provenance: 'program readback of existing producer artifacts under podcast root; not native web transport',
    core, files, native: { ...NATIVE_DEPENDENCIES }, claims: { ...CLAIMS },
  }
  writeOnce(path.join(dir, 'manifest.json'), jsonBytes(manifest))
  return { status: 'PACKET_STAGED', packet_id: packetId, episode: core.episode, file_count: files.length,
    manifest_path: path.join(dir, 'manifest.json'), native: { ...NATIVE_DEPENDENCIES }, claims: { ...CLAIMS } }
}

// 從 staging root 讀回 packet：manifest 自證 packet_id，所有副本逐件 SHA／bytes readback。
export function readWebNormalPacket({ stagingRoot, episode, packetId }) {
  if (!SHA_RE.test(String(packetId ?? ''))) fail('PACKET_ID_INVALID', String(packetId))
  const dir = path.join(stagingRoot, episode, 'packets', packetId)
  let manifest
  try { manifest = JSON.parse(readRegularIn(stagingRoot, path.join(dir, 'manifest.json'))) }
  catch (error) { if (error instanceof WebSessionError) throw error; fail('PACKET_NOT_FOUND', `${episode}/${packetId}`) }
  if (manifest.schema !== WEB_NORMAL_PACKET_SCHEMA || manifest.packet_id !== packetId || webNormalPacketId(manifest.core) !== packetId ||
      manifest.core?.episode !== episode) fail('PACKET_MANIFEST_DRIFT', packetId)
  const expected = packetFiles(manifest.core)
  if (JSON.stringify(expected.map(({ path: p, sha256, bytes }) => [p, sha256, bytes])) !==
      JSON.stringify(manifest.files.map(({ path: p, sha256, bytes }) => [p, sha256, bytes]))) fail('PACKET_MANIFEST_DRIFT', 'file list')
  for (const item of manifest.files) {
    const bytes = readRegularIn(stagingRoot, path.join(dir, ...item.packet_path.split('/')))
    if (sha(bytes) !== item.sha256 || bytes.length !== item.bytes) fail('PACKET_READBACK_MISMATCH', item.path)
  }
  return manifest
}

// ---- raw3 + self-review ----

function fenceRegex() { return new RegExp('```' + COWORK_SELF_REVIEW_FENCE_TAG + '[ \\t]*\\r?\\n([\\s\\S]*?)```', 'gu') }

export function raw3Digest(raw3) {
  return stableSha(RAW3_FILES.map(name => [name, sha(raw3[name]), raw3[name].length]))
}

function normalizeRaw3(raw3) {
  if (!raw3 || typeof raw3 !== 'object' || Array.isArray(raw3)) fail('RAW3_SHAPE', 'raw3 必須是 object')
  const names = Object.keys(raw3).sort()
  if (JSON.stringify(names) !== JSON.stringify([...RAW3_FILES].sort())) fail('RAW3_FILE_SET', `需恰為 ${RAW3_FILES.join('、')}，實際 ${names.join('、') || '（空）'}`)
  const out = {}
  for (const name of RAW3_FILES) {
    const value = raw3[name]
    const bytes = Buffer.isBuffer(value) ? Buffer.from(value) : typeof value === 'string' ? Buffer.from(value, 'utf8') : null
    if (!bytes || !bytes.length) fail('RAW3_CONTENT', `${name} 必須是非空 UTF-8`)
    let text
    try { text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes) } catch { fail('RAW3_CONTENT', `${name} 不是合法 UTF-8`) }
    if (text.startsWith('﻿')) fail('RAW3_CONTENT', `${name} 不得以 BOM 開頭`)
    if (!text.trim()) fail('RAW3_CONTENT', `${name} 不得為空白`)
    out[name] = bytes
  }
  return out
}

// candidate-review.md：唯一 fence 是主筆自審 JSON，fence 外散文是 review_append。
// 程式只補 schema_version／episode／sources 三個完整性欄；主筆已寫的值不同就拒絕，不覆蓋。
export function completeSelfReview({ reviewText, episode, research, script, title }) {
  const blocks = [...reviewText.matchAll(fenceRegex())]
  if (blocks.length !== 1) fail('SELF_REVIEW_FENCE', `candidate-review.md 需唯一 ${COWORK_SELF_REVIEW_FENCE_TAG} fence，實際 ${blocks.length}`)
  let review
  try { review = JSON.parse(blocks[0][1]) } catch (error) { fail('SELF_REVIEW_JSON', error.message) }
  if (!review || typeof review !== 'object' || Array.isArray(review)) fail('SELF_REVIEW_JSON', '頂層必須是 object')
  if (JSON.stringify(review).includes('`')) fail('SELF_REVIEW_JSON', 'self_review 內不得含 backtick')
  for (const key of ['reviewed_at', 'answers', 'lessons', 'blocking_findings']) {
    if (!Object.hasOwn(review, key)) fail('SELF_REVIEW_AUTHOR_FIELD_MISSING', `${key} 必須由主筆提供，程式不代填`)
  }
  const fill = (key, value) => {
    if (review[key] === undefined) review[key] = value
    else if (review[key] !== value) fail('SELF_REVIEW_INTEGRITY_MISMATCH', `${key}=${JSON.stringify(review[key])}，應為 ${JSON.stringify(value)}`)
  }
  fill('schema_version', COWORK_SELF_REVIEW_SCHEMA_VERSION)
  fill('episode', episode)
  const actual = { research: sha(research), script: sha(script), title: sha(title) }
  if (review.sources !== undefined && (review.sources === null || typeof review.sources !== 'object' || Array.isArray(review.sources))) fail('SELF_REVIEW_INTEGRITY_MISMATCH', 'sources 必須是 object')
  const sources = { ...(review.sources ?? {}) }
  for (const [key, value] of Object.entries(actual)) {
    const claimed = sources[key]?.sha256
    if (claimed !== undefined && claimed !== value) fail('SELF_REVIEW_INTEGRITY_MISMATCH', `sources.${key}.sha256 不是本版原件`)
    sources[key] = { ...(sources[key] ?? {}), sha256: value }
  }
  review.sources = sources
  const prose = reviewText.replace(fenceRegex(), '').trim()
  // 只有標題列不算散文；review_append 原樣保留主筆全文（含標題），程式不改寫。
  if (!prose.split(/\r?\n/u).some(line => line.trim() && !/^#{1,6}\s/u.test(line))) {
    fail('SELF_REVIEW_PROSE_MISSING', 'candidate-review.md 需主筆散文（稿錄回看、採用理由、缺件）')
  }
  return { selfReview: review, reviewAppend: prose }
}

// ---- normal durable lineage ----

export function normalSubject({ episode, airDate, slotType }) {
  const key = `normal-author:${episode}:${airDate}:${slotType}`
  return { key, id: sha(Buffer.from(key, 'utf8')) }
}

function lineagePaths(stagingRoot, subject, episode, create = true) {
  if (!create) {
    const dir = path.join(stagingRoot, episode, 'normal-lineage', subject.id)
    return { dir, reservations: path.join(dir, 'reservations'), revisions: path.join(dir, 'revisions') }
  }
  const dir = stagingDir(stagingRoot, [episode, 'normal-lineage', subject.id])
  return { dir, reservations: stagingDir(dir, ['reservations']), revisions: stagingDir(dir, ['revisions']) }
}

function readJsonIfPresent(stagingRoot, file) {
  try { fs.lstatSync(file) } catch (error) { if (error.code === 'ENOENT') return null; throw error }
  try { return JSON.parse(readRegularIn(stagingRoot, file)) }
  catch (error) { if (error instanceof WebSessionError) throw error; fail('LINEAGE_UNREADABLE_PRESERVED', file) }
}

function loadReservations(stagingRoot, paths, subject) {
  const found = []
  if (!lexists(paths.reservations)) return found
  const stat = fs.lstatSync(paths.reservations)
  if (stat.isSymbolicLink() || !stat.isDirectory()) fail('STAGING_UNSAFE_PATH', paths.reservations)
  for (const name of fs.readdirSync(paths.reservations).sort()) {
    if (name.startsWith('.') && name.endsWith('.tmp')) continue
    if (!/^r[01]\.json$/u.test(name)) fail('LINEAGE_FOREIGN_ENTRY_PRESERVED', name)
    const value = readJsonIfPresent(stagingRoot, path.join(paths.reservations, name))
    if (value?.schema !== WEB_NORMAL_STAGING_SCHEMA || value.subject_id !== subject.id || value.subject_key !== subject.key ||
        `r${value.revision}.json` !== name || !SHA_RE.test(value.raw3_digest ?? '')) fail('LINEAGE_RESERVATION_INVALID_PRESERVED', name)
    found[value.revision] = value
  }
  if (found[1] && (!found[0] || found[1].parent_digest !== found[0].raw3_digest)) fail('LINEAGE_RESERVATION_INVALID_PRESERVED', 'r1 parent')
  return found
}

function writeSubject(stagingRoot, paths, subject, identity) {
  const value = { schema: WEB_NORMAL_STAGING_SCHEMA, subject_key: subject.key, subject_id: subject.id, ...identity,
    cap: { revisions: ['r0', 'r1'], max_revision: NORMAL_REVISION_CAP, rule: 'r0 then one exact-parent r1; r2 rejected' },
    budget_scope: 'staging candidate evidence shared with any future canonical consumer; not a canonical allowance',
    canonical_binding: CANONICAL_BINDING_WAITING }
  const file = path.join(paths.dir, 'subject.json')
  const existing = readJsonIfPresent(stagingRoot, file)
  if (existing) {
    if (existing.subject_id !== subject.id || existing.subject_key !== subject.key) fail('LINEAGE_SUBJECT_INVALID_PRESERVED', file)
    return
  }
  writeOnce(file, jsonBytes(value))
}

function completeRevision({ stagingRoot, paths, reservation, raw, derived, faults }) {
  const dir = stagingDir(paths.revisions, [`r${reservation.revision}`])
  const rawDir = stagingDir(dir, ['raw'])
  for (const name of RAW3_FILES) {
    writeOnce(path.join(rawDir, name), raw[name])
    faults?.(`raw:${name}`)
  }
  for (const name of RAW3_FILES) {
    const back = readRegularIn(stagingRoot, path.join(rawDir, name))
    const expected = reservation.raw3.find(item => item.name === name)
    if (sha(back) !== expected.sha256 || back.length !== expected.bytes) fail('RAW3_READBACK_MISMATCH', name)
  }
  const derivedDir = stagingDir(dir, ['derived'])
  writeOnce(path.join(derivedDir, 'review.merged.md'), Buffer.from(derived.merged, 'utf8'))
  writeOnce(path.join(derivedDir, 'envelope.json'), jsonBytes(derived.envelope))
  faults?.('derived')
  const receipt = {
    schema: WEB_NORMAL_STAGING_SCHEMA, status: 'CANDIDATE_STAGED_FOR_REVIEW',
    subject_id: reservation.subject_id, subject_key: reservation.subject_key, revision: reservation.revision,
    parent_digest: reservation.parent_digest, raw3_digest: reservation.raw3_digest, raw3: reservation.raw3,
    packet_id: reservation.packet_id, reservation_sha256: sha(fs.readFileSync(path.join(paths.reservations, `r${reservation.revision}.json`))),
    envelope_sha256: sha(jsonBytes(derived.envelope)), merged_review_sha256: sha(Buffer.from(derived.merged, 'utf8')),
    budget: { cap_max_revision: NORMAL_REVISION_CAP, consumed_through: reservation.revision, remaining_revisions: NORMAL_REVISION_CAP - reservation.revision },
    canonical_binding: CANONICAL_BINDING_WAITING, native: { ...NATIVE_DEPENDENCIES }, claims: { ...CLAIMS },
    note: '可 review 候選與 staging 額度證據；不是採用、可錄或 canonical 額度。',
  }
  writeOnce(path.join(dir, 'receipt.json'), jsonBytes(receipt))
  faults?.('receipt')
  return receipt
}

export function stageWebNormalRaw3({
  enabled = WEB_NORMAL_ENABLED_BY_DEFAULT, podcastDir, outputRoot, protectedRoots = [], packetId, raw3,
  parentDigest = null, requestId = null, now = new Date(), mode = 'normal', actor, replay,
  briefChecker = checkCoworkBrief, stagedChecker = checkCoworkStaged, inspect = inspectCoworkHandoff, faults = null,
}) {
  if (enabled !== true) return { status: 'DISABLED_BY_DEFAULT', writes: 0 }
  const stagingRoot = resolveStagingRoot({ outputRoot, podcastDir, protectedRoots })
  const root = fs.realpathSync(path.resolve(podcastDir))
  const source = inspectWebNormalSource({ podcastDir: root, now, mode, actor, replay, briefChecker, stagedChecker, inspect })
  if (source.status !== 'SOURCE_READY') return { ...source, writes: 0 }
  const { core } = source
  const subject = normalSubject({ episode: core.episode, airDate: core.air_date, slotType: core.slot_type })
  const reject = (status, errors) => ({ status, subject_id: subject.id, errors: [].concat(errors), budget_consumed: false,
    native: { ...NATIVE_DEPENDENCIES }, claims: { ...CLAIMS } })
  // 1. packet 必須是本 staging root 內、與現行來源同版的那一份；舊包不消耗額度。
  let packet
  try { packet = readWebNormalPacket({ stagingRoot, episode: core.episode, packetId }) }
  catch (error) { if (!(error instanceof WebSessionError)) throw error; return reject(error.code, error.message) }
  if (packetId !== webNormalPacketId(core)) return reject('STALE_PACKET', `packet ${packetId} 不是現行來源版本 ${webNormalPacketId(core)}`)
  // 2. raw3 形狀與自審完整性；任何錯誤都在 reservation 之前，不能鑄額度。
  let raw, completed
  const researchBytes = podcastRegular(root, core.research_stage[0].path)
  if (sha(researchBytes) !== core.research_stage[0].sha256) return reject('SOURCE_GAP_DRIFT', 'research-pack 在 inspect 後變動')
  const research = researchBytes.toString('utf8')
  try {
    raw = normalizeRaw3(raw3)
    completed = completeSelfReview({ reviewText: raw['candidate-review.md'].toString('utf8'), episode: core.episode, research,
      script: raw['broadcast-script.md'].toString('utf8'), title: raw['title-and-description.md'].toString('utf8') })
  } catch (error) { if (!(error instanceof WebSessionError)) throw error; return reject(error.code, error.message) }
  if (Object.hasOwn(completed.selfReview, 'voice_revision')) {
    return reject('GAP_VOICE_REVISION_UNSUPPORTED', 'voice-only revision 需在同集 cowork/ 內比對原稿；staging 不寫 podcast root')
  }
  const digest = raw3Digest(raw)
  const paths = lineagePaths(stagingRoot, subject, core.episode)
  let reservations
  try { reservations = loadReservations(stagingRoot, paths, subject) }
  catch (error) { if (!(error instanceof WebSessionError)) throw error; return reject(error.code, error.message) }
  // 3. 同一 logical intent（同 bytes）不論 request ID 都是同一 revision。
  const sameIndex = reservations.findIndex(item => item?.raw3_digest === digest)
  let reservation = sameIndex >= 0 ? reservations[sameIndex] : null
  let target
  if (reservation) target = reservation.revision
  else if (!reservations[0]) {
    if (parentDigest !== null) return reject('REJECTED_WRONG_PARENT', 'r0 不得帶 parent')
    target = 0
  } else if (!reservations[1]) {
    if (!fs.existsSync(path.join(paths.revisions, 'r0', 'receipt.json'))) return reject('RESERVATION_INCOMPLETE_RESUME_REQUIRED', 'r0 reservation 未完成；以同一 r0 原件續接，不能改送新內容')
    if (parentDigest !== reservations[0].raw3_digest) return reject(parentDigest === null ? 'REJECTED_WRONG_PARENT' : 'REJECTED_STALE_PARENT', `r1 parent 必須 exact 等於 r0 ${reservations[0].raw3_digest}`)
    target = 1
  } else return reject('REJECTED_REVISION_CAP', 'normal lineage 已用 r0＋r1；r2 拒絕，新 ID／session／packet／content 不重設')
  if (reservation && reservation.packet_id !== packetId) return reject('REJECTED_PACKET_MISMATCH', '同一原件已綁另一 packet；不重綁')
  // 4. 真 consumer preflight：原 writing brief、research 原件、合併後 review 走 checkStagedContent。
  const observedAt = reservation?.observed_at ?? now.toISOString()
  const mergeLabel = `web-normal-${subject.id.slice(0, 12)}-r${target}`
  let merged
  try {
    merged = mergeReviewMarkdown({ existing: lexists(path.join(root, core.episode, 'cowork/review.md')) ? podcastRegular(root, `${core.episode}/cowork/review.md`).toString('utf8') : '',
      episode: core.episode, selfReview: completed.selfReview, reviewAppend: completed.reviewAppend, requestId: mergeLabel, observedAt })
  } catch (error) { return reject('SELF_REVIEW_MERGE_REJECTED', error.message) }
  const writingBrief = JSON.parse(podcastRegular(root, core.writing_brief.path))
  const preflight = checkStagedContent({ root, brief: writingBrief, phase: 'writing', research,
    script: raw['broadcast-script.md'].toString('utf8'), title: raw['title-and-description.md'].toString('utf8'), reviewText: merged, now })
  if (preflight.errors.length) {
    appendJournal(paths.dir, { event: 'PREFLIGHT_REJECTED', raw3_digest: digest, request_id: requestId, errors: preflight.errors.slice(0, 20) })
    return reject('REJECTED_PREFLIGHT', preflight.errors)
  }
  // 5. reservation：O_EXCL 唯一贏家；輸家同 bytes 視為同一 intent，不同 bytes 拒絕且不覆寫。
  writeSubject(stagingRoot, paths, subject, { episode: core.episode, air_date: core.air_date, slot_type: core.slot_type })
  let noop = Boolean(reservation)
  if (!reservation) {
    const candidate = {
      schema: WEB_NORMAL_STAGING_SCHEMA, subject_id: subject.id, subject_key: subject.key, revision: target,
      parent_digest: target === 0 ? null : reservations[0].raw3_digest, raw3_digest: digest,
      raw3: RAW3_FILES.map(name => ({ name, sha256: sha(raw[name]), bytes: raw[name].length })),
      packet_id: packetId, observed_at: observedAt, reserving_request_id: requestId,
    }
    faults?.('before-reserve')
    try {
      // 'existing' = 同一呼叫者以逐位元相同的 reservation 重放：仍是同一 intent，不另計額度。
      noop = writeOnce(path.join(paths.reservations, `r${target}.json`), jsonBytes(candidate)) === 'existing'
      reservation = candidate
    }
    catch (error) {
      if (!(error instanceof WebSessionError)) throw error
      const winner = readJsonIfPresent(stagingRoot, path.join(paths.reservations, `r${target}.json`))
      if (winner?.raw3_digest !== digest) {
        appendJournal(paths.dir, { event: 'RACE_LOST', revision: target, raw3_digest: digest, winner_digest: winner?.raw3_digest ?? null, request_id: requestId })
        return reject('RACE_LOST_PRESERVED', `r${target} 已由另一 consumer 保留；不覆寫、不另計額度`)
      }
      reservation = winner; noop = true
    }
    if (!noop) appendJournal(paths.dir, { event: 'RESERVED', revision: target, raw3_digest: digest, request_id: requestId })
    faults?.('reserved')
  }
  const receiptFile = path.join(paths.revisions, `r${reservation.revision}`, 'receipt.json')
  const existingReceipt = readJsonIfPresent(stagingRoot, receiptFile)
  if (existingReceipt) {
    // 同一 intent 已完成：只做 raw readback，不重產 derived、不改任何既有檔。
    try {
      for (const item of reservation.raw3) {
        const back = readRegularIn(stagingRoot, path.join(paths.revisions, `r${reservation.revision}`, 'raw', item.name))
        if (sha(back) !== item.sha256 || back.length !== item.bytes) fail('RAW3_READBACK_MISMATCH', item.name)
      }
      if (existingReceipt.raw3_digest !== digest || existingReceipt.revision !== reservation.revision) fail('LINEAGE_RECEIPT_INVALID_PRESERVED', receiptFile)
    } catch (error) {
      if (!(error instanceof WebSessionError)) throw error
      appendJournal(paths.dir, { event: 'NOOP_BLOCKED', revision: reservation.revision, error: error.message, request_id: requestId })
      return reject(error.code, error.message)
    }
    appendJournal(paths.dir, { event: 'NOOP_SAME_INTENT', revision: reservation.revision, raw3_digest: digest, request_id: requestId })
    return { status: 'NOOP_SAME_INTENT', subject_id: subject.id, revision: reservation.revision, raw3_digest: digest,
      budget_consumed: false, receipt: existingReceipt, native: { ...NATIVE_DEPENDENCIES }, claims: { ...CLAIMS } }
  }
  const priorAdopted = Object.fromEntries(['broadcast-script.md', 'title-and-description.md'].map(name => {
    const relative = `${core.episode}/cowork/staged/${name}`
    return [name, lexists(path.join(root, relative)) ? sha(podcastRegular(root, relative)) : null]
  }))
  const envelope = {
    schema_version: INBOX_SCHEMA_VERSION, request_id: reservation.reserving_request_id, episode: core.episode, air_date: core.air_date,
    phase: 'writing', brief_sha256: core.writing_brief.sha256, prior_adopted: priorAdopted,
    files: { 'broadcast-script.md': raw['broadcast-script.md'].toString('utf8'), 'title-and-description.md': raw['title-and-description.md'].toString('utf8') },
    self_review: completed.selfReview, review_append: completed.reviewAppend,
  }
  let receipt
  try {
    receipt = completeRevision({ stagingRoot, paths, reservation, raw, derived: { merged, envelope }, faults })
  } catch (error) {
    if (!(error instanceof WebSessionError)) throw error
    appendJournal(paths.dir, { event: 'RESUME_BLOCKED', revision: reservation.revision, error: error.message, request_id: requestId })
    return reject(error.code, error.message)
  }
  appendJournal(paths.dir, { event: noop ? 'RESUMED_COMPLETE' : 'CANDIDATE_STAGED', revision: reservation.revision, raw3_digest: digest, request_id: requestId })
  return {
    status: 'CANDIDATE_STAGED_FOR_REVIEW', resumed: noop, subject_id: subject.id, revision: reservation.revision,
    raw3_digest: digest, budget_consumed: !noop, receipt, native: { ...NATIVE_DEPENDENCIES }, claims: { ...CLAIMS },
  }
}

// ---- lineage readback / cutover planning ----

export function readNormalLineage({ stagingRoot, episode, airDate, slotType }) {
  const subject = normalSubject({ episode, airDate, slotType })
  const dir = path.join(stagingRoot, episode, 'normal-lineage', subject.id)
  if (!lexists(dir)) return { subject_id: subject.id, subject_key: subject.key, reservations: [], receipts: [], journal: [] }
  const paths = lineagePaths(stagingRoot, subject, episode, false)
  const reservations = loadReservations(stagingRoot, paths, subject).filter(Boolean)
  const receipts = []
  for (const reservation of reservations) {
    const dirRev = path.join(paths.revisions, `r${reservation.revision}`)
    for (const item of reservation.raw3) {
      const file = path.join(dirRev, 'raw', item.name)
      if (!lexists(file)) continue
      const bytes = readRegularIn(stagingRoot, file)
      if (sha(bytes) !== item.sha256 || bytes.length !== item.bytes) fail('RAW3_READBACK_MISMATCH', `r${reservation.revision}/${item.name}`)
    }
    const receipt = readJsonIfPresent(stagingRoot, path.join(dirRev, 'receipt.json'))
    if (receipt) receipts.push(receipt)
  }
  const journalFile = path.join(paths.dir, 'journal.jsonl')
  const journal = lexists(journalFile) ? readRegularIn(stagingRoot, journalFile).toString('utf8').split('\n').filter(Boolean).map(line => JSON.parse(line)) : []
  return { subject_id: subject.id, subject_key: subject.key, reservations, receipts, journal }
}

// 切換規劃只核同一 subject 的唯一 lineage；第二個 staging root 為同 subject 另起 counter 即拒絕。
// 本票沒有 canonical consumer，也沒有 binding 證據：結果永遠是具名 WAITING，不回可採用。
export function planCanonicalCutover({ stagingRoots, episode, airDate, slotType }) {
  const subject = normalSubject({ episode, airDate, slotType })
  const lineages = stagingRoots.map(root => ({ root, lineage: readNormalLineage({ stagingRoot: root, episode, airDate, slotType }) }))
    .filter(item => item.lineage.reservations.length)
  const base = { subject_id: subject.id, subject_key: subject.key, canonical_consumer_enabled: false, claims: { ...CLAIMS } }
  if (lineages.length > 1) return { ...base, status: 'REJECTED_SECOND_COUNTER', roots: lineages.map(item => item.root),
    errors: ['同一 normal subject 有多條 staging lineage；切換不得初始化第二個 counter'] }
  if (!lineages.length) return { ...base, status: 'WAITING_CANDIDATE_LINEAGE', errors: [] }
  const { lineage, root } = lineages[0]
  return {
    ...base, status: CANONICAL_BINDING_WAITING, lineage_root: root,
    shared_cap: { max_revision: NORMAL_REVISION_CAP, reserved_through: lineage.reservations.at(-1).revision,
      remaining_revisions: NORMAL_REVISION_CAP - lineage.reservations.at(-1).revision },
    reservation_digests: lineage.reservations.map(item => ({ revision: item.revision, raw3_digest: item.raw3_digest, parent_digest: item.parent_digest })),
    receipt_sha256: lineage.receipts.map(item => ({ revision: item.revision, sha256: stableSha(item) })),
    requirement: '未來 canonical consumer 必須逐位元匯入同一 subject／reservation／receipt 並共用此 0→1 上限；不可複製 raw 後另起額度。',
    errors: ['canonical lineage binding 證據不存在；本票不啟用 canonical consumer'],
  }
}

// native 申報分類：本票沒有 D1–D3 驗證器，任何申報只記錄、不升格。
export function classifyNativeEvidence(claims = []) {
  const notes = []
  for (const claim of [].concat(claims)) {
    const kind = claim?.kind ?? String(claim)
    const reason = {
      artifact_demo: 'Artifact 示範沒有 runtime 讀寫證據',
      github_sync: 'GitHub 同步不是 raw3 回寫 transport',
      cli_fixture: 'CLI fixture 不是 native web session',
      actor_code: 'actor:code 不是 web 身分或主筆授權',
      replay: 'replay 不是 native 收件',
      session_url: 'session URL／visible model 只是申報',
    }[kind] ?? '未知申報'
    notes.push({ kind, accepted: false, reason })
  }
  return { ...NATIVE_DEPENDENCIES, canonical_success: false, evidence: notes }
}
