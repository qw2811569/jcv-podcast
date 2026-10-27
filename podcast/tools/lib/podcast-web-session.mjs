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
//   - 額度只在固定 authority（B1）：P=realpath(podcastDir) 必須是同一 repo 的直接 R/podcast（R/.git 為 regular
//     file／directory、git top-level 精確為 R、origin 正規化為 qw2811569/jcv-podcast），
//     A=dirname(R)/.jcv-podcast-state/web-normal-authorities/sha256(UTF-8(P)) 由程式算出，不收任何 override。
//     consumer 先算 A 再核 binding.authority_root；不等即 AUTHORITY_MIGRATION_REQUIRED，不跟隨舊指標。
//     只有獨立 controller 入口 provisionWebNormalAuthority 會建立 anchor→binding（O_EXCL、不覆寫）；
//     export／stage／readback／plan 從不呼叫它。partial、衝突、非空未知 A 一律具名 fail closed，不刪、不重建。
//     caller 的 outputRoot 只放 packet 副本，不能另起 counter。P 搬遷／掛載別名／跨 checkout 合併額度不支援。
//     這是程式選址與受控 provision 的邊界，不是同 OS 帳號任意改檔的防護。
//   - 新 reservation 前（B3）在 A 內寫 content-addressed、write-once revision context（packet core、歷史 research
//     與 merge base exact bytes、prior_adopted、writing brief），reservation 綁 context digest。已完成 revision
//     每次 retry／r1 前置／readback／plan 都經同一唯讀驗證器：以已驗 raw3＋context＋reservation 經唯一生成器
//     （原 completeSelfReview＋mergeReviewMarkdown）逐 byte 重建 merged／envelope／receipt；缺檔、漂移、
//     外來改動後重算 receipt 都保留現場 fail closed，不重算壞收據、不重產。
//   - v1（R1 前）lineage 沒有可認證 context：不改寫、不遷移，只回 LEGACY_REVISION_CONTEXT_UNAVAILABLE，
//     保留原 cap／bytes，不再 reserve。
//   - 週五：SOURCE_READY 前唯讀重跑原 promote-friday-events 驗證（write:false），staged 與 canonical
//     必須是同一對且 writing brief 綁同一 bytes；checker／verifier／inspect 不接受注入。
//   - 產出只是可 review 的 envelope／plan 與候選收據，不標 ACCEPTED／ADOPTED／READY；
//     canonical 切換須沿用同一 lineage，缺 binding 證據時一律 WAITING_CANONICAL_LINEAGE_BINDING。
//   - D1–D3 native 依賴沒有實作驗證器，任何申報（Artifact、GitHub sync、CLI fixture、actor code）
//     都只回對應 WAITING，不升格。
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'

import { loadEpisodeContract } from './episode-contract.mjs'
import { AUTHOR_TRANSACTION_RELATIVE } from './podcast-author-policy.mjs'
import { COWORK_SELF_REVIEW_FENCE_TAG, COWORK_SELF_REVIEW_SCHEMA_VERSION } from './cowork-editorial-review.mjs'
import { inspectSourceFreeze } from './podcast-source-freeze.mjs'
import { inspectCoworkHandoff } from '../run-cowork-handoff.mjs'
import { checkCoworkBrief } from '../check-cowork-brief.mjs'
import { checkCoworkStaged, checkStagedContent } from '../check-cowork-staged.mjs'
import { INBOX_SCHEMA_VERSION, mergeReviewMarkdown } from '../run-podcast-inbox-job.mjs'
import { FRIDAY_EVENT_FILES, promoteFridayEvents } from '../promote-friday-events.mjs'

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
export const AUTHORITY_BINDING_FILE = 'web-normal-authority-binding.json'
export const AUTHORITY_BINDING_SCHEMA = 'podcast-web-normal-authority-binding/v2'
export const LEGACY_AUTHORITY_BINDING_SCHEMA = 'podcast-web-normal-authority-binding/v1'
export const AUTHORITY_ANCHOR_FILE = 'authority.json'
export const AUTHORITY_ANCHOR_SCHEMA = 'podcast-web-normal-authority/v2'
export const AUTHORITY_BINDING_WAITING = 'WAITING_WEB_NORMAL_AUTHORITY_BINDING'
export const AUTHORITY_MIGRATION_REQUIRED = 'AUTHORITY_MIGRATION_REQUIRED'
export const AUTHORITY_REPO_IDENTITY = 'qw2811569/jcv-podcast'
export const AUTHORITY_STATE_DIR = '.jcv-podcast-state'
export const AUTHORITY_NAMESPACE = 'web-normal-authorities'
// v2 lineage（subject／reservation／receipt）與 revision context；v1 原件沿用 WEB_NORMAL_STAGING_SCHEMA。
export const WEB_NORMAL_LINEAGE_SCHEMA = 'podcast-web-normal-lineage/v2'
export const WEB_NORMAL_CONTEXT_SCHEMA = 'podcast-web-normal-revision-context/v2'
export const LEGACY_CONTEXT_UNAVAILABLE = 'LEGACY_REVISION_CONTEXT_UNAVAILABLE'
const AUTHORITY_SCOPE = 'web normal staging budget authority; canonical consumer not enabled'
const AUTHORITY_BINDING_KEYS = ['schema', 'binding_id', 'podcast_root', 'repo_root', 'repo_identity', 'authority_root', 'approved_by', 'approved_at', 'scope', 'canonical_consumer_enabled']
const AUTHORITY_ANCHOR_KEYS = ['schema', 'binding_id', 'podcast_root', 'authority_root']
const LEGACY_RESERVATION_KEYS = ['schema', 'subject_id', 'subject_key', 'authority_binding_id', 'revision', 'parent_digest', 'raw3_digest', 'raw3', 'packet_id', 'observed_at', 'reserving_request_id']
const RESERVATION_KEYS = ['schema', 'subject_id', 'subject_key', 'authority_binding_id', 'revision', 'parent_digest', 'raw3_digest', 'raw3', 'packet_id', 'context_digest', 'observed_at', 'reserving_request_id']
const CONTEXT_KEYS = ['schema', 'subject_id', 'subject_key', 'authority_binding_id', 'packet_id', 'core', 'research', 'merge_base', 'prior_adopted', 'writing_brief']
const PRIOR_ADOPTED_FILES = ['broadcast-script.md', 'title-and-description.md']
const COMPLETION_EVENTS = new Set(['CANDIDATE_STAGED', 'RESUMED_COMPLETE', 'NOOP_SAME_INTENT'])
// 這些入口只走原 checker；注入替代 checker／verifier／inspect 或另指 authority 都是繞過，不收。
const REFUSED_OVERRIDES = ['briefChecker', 'stagedChecker', 'inspect', 'verifySelectionValidation', 'authorityRoot', 'stagingRoot', 'stateBase', 'repoRoot']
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
  if (process.platform !== 'linux' || ['O_DIRECTORY', 'O_NOFOLLOW', 'O_NONBLOCK'].some(key =>
    typeof fs.constants[key] !== 'number')) fail('STAGING_READ_UNSUPPORTED', process.platform)
  if (typeof root !== 'string' || typeof file !== 'string' || !path.isAbsolute(root) || !path.isAbsolute(file) ||
      root.includes('\0') || file.includes('\0') || path.resolve(root) !== root || path.resolve(file) !== file ||
      !within(root, file) || root === file) fail('STAGING_UNSAFE_PATH', String(file))
  const descriptors = [], directories = []
  const directoryFlags = fs.constants.O_RDONLY | fs.constants.O_DIRECTORY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK
  const sameFile = (left, right) => ['dev', 'ino', 'mode', 'uid', 'gid', 'size', 'mtimeMs', 'ctimeMs', 'nlink']
    .every(key => left[key] === right[key])
  const regular = stat => stat.isFile() && stat.nlink === 1
  const verifyDirectories = () => {
    for (const directory of directories) {
      const held = fs.fstatSync(directory.fd)
      const named = fs.lstatSync(directory.named)
      if (!held.isDirectory() || !named.isDirectory() || held.nlink < 1 ||
          ['dev', 'ino', 'mode', 'uid', 'gid'].some(key => held[key] !== directory.stat[key] || named[key] !== directory.stat[key]) ||
          fs.readlinkSync(`/proc/self/fd/${directory.fd}`) !== directory.path) fail('STAGING_UNSAFE_PATH', file)
    }
  }
  let primary
  try {
    // Walk from / so a symlink above root cannot redirect the descriptor walk.
    // Linux's descriptor namespace anchors each child lookup to its held parent.
    let currentPath = '/', parent = null
    for (const part of ['', ...path.dirname(file).slice(1).split('/').filter(Boolean)]) {
      const named = parent === null ? '/' : `/proc/self/fd/${parent}/${part}`
      if (parent !== null) currentPath = path.join(currentPath, part)
      verifyDirectories()
      const before = fs.lstatSync(named)
      if (!before.isDirectory() || before.isSymbolicLink()) fail('STAGING_UNSAFE_PATH', file)
      const fd = fs.openSync(named, directoryFlags)
      descriptors.push(fd)
      const held = fs.fstatSync(fd), after = fs.lstatSync(named)
      if (!held.isDirectory() || held.nlink < 1 || !after.isDirectory() ||
          ['dev', 'ino', 'mode', 'uid', 'gid'].some(key => held[key] !== before[key] || after[key] !== held[key]) ||
          fs.readlinkSync(`/proc/self/fd/${fd}`) !== currentPath) fail('STAGING_UNSAFE_PATH', file)
      directories.push({ fd, named, path: currentPath, stat: held })
      parent = fd
    }
    verifyDirectories()
    const named = `/proc/self/fd/${parent}/${path.basename(file)}`
    const before = fs.lstatSync(named)
    if (!regular(before)) fail('STAGING_UNSAFE_PATH', file)
    const fd = fs.openSync(named, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK)
    descriptors.push(fd)
    // A swapped FIFO must be rejected before any read, rather than waiting for a writer.
    const held = fs.fstatSync(fd)
    if (!regular(held) || !sameFile(before, held) || fs.readlinkSync(`/proc/self/fd/${fd}`) !== file) fail('STAGING_UNSAFE_PATH', file)
    verifyDirectories()
    const bytes = fs.readFileSync(fd)
    const after = fs.fstatSync(fd), current = fs.lstatSync(named)
    if (!regular(after) || !regular(current) || !sameFile(held, after) || !sameFile(after, current) ||
        bytes.length !== after.size) fail('STAGING_UNSAFE_PATH', file)
    verifyDirectories()
    return bytes
  } catch (error) { primary = error; throw error }
  finally {
    let cleanup
    for (const fd of descriptors.reverse()) {
      try { fs.closeSync(fd) } catch (error) { cleanup ??= error }
    }
    if (!primary && cleanup) throw cleanup
  }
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

function refuseOverrides(options) {
  const named = REFUSED_OVERRIDES.filter(key => options[key] !== undefined)
  return named.length ? { status: 'OVERRIDE_REFUSED', errors: [`不接受 ${named.join('、')}；只走原 checker 與固定 authority binding`],
    native: { ...NATIVE_DEPENDENCIES }, claims: { ...CLAIMS } } : null
}

// 週五研究三件中的兩事件：唯讀重跑原 promote（write:false）同一套 pair／schema／roster／source_register
// 驗證；只有 staged 與 canonical 已是同一對（idempotent）才算 writing prepare 已升格。
// writing brief 必須綁同一份 canonical bytes；缺件、不同版或 binding 不符都在 packet 前擋下。
function inspectFridayEventPair(root, episode, sources) {
  let promotion
  try { promotion = promoteFridayEvents({ podcastDir: root, episodeArg: episode, write: false }) }
  catch (error) { return { status: 'SOURCE_GAP_FRIDAY_EVENT_CONTRACT', errors: [error.message] } }
  if (promotion.state !== 'idempotent') {
    return { status: promotion.state === 'would_promote' ? 'WAITING_WRITING_PREPARE' : 'WAITING_RESEARCH',
      errors: [`Friday 事件 pair state=${promotion.state}；staged 與 canonical 尚非已升格的同一對`] }
  }
  const pair = []
  for (const [index, name] of FRIDAY_EVENT_FILES.entries()) {
    const role = ['event_review_verdicts', 'event_forward_register'][index]
    const canonical = receiptFor(root, `${episode}/${name}`, role)
    const bound = sources.filter(input => input.role === role)
    if (bound.length !== 1 || bound[0].path !== canonical.path || bound[0].sha256 !== canonical.sha256 || bound[0].bytes !== canonical.bytes) {
      return { status: 'SOURCE_GAP_FRIDAY_EVENT_BINDING', errors: [`writing brief role=${role} 未 exact 綁定 canonical ${canonical.path} ${canonical.sha256}`] }
    }
    pair.push(canonical)
  }
  return { status: 'FRIDAY_EVENT_PAIR_BOUND', pair, promotion_state: promotion.state }
}

export function inspectWebNormalSource({ podcastDir, now = new Date(), mode = 'normal', actor, replay, ...overrides }) {
  const refused = refuseOverrides(overrides)
  if (refused) return { schema: WEB_NORMAL_STAGING_SCHEMA, read_only: true, ...refused }
  const briefChecker = checkCoworkBrief, stagedChecker = checkCoworkStaged, inspect = inspectCoworkHandoff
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
  let fridayEvents = null
  if (entry.slot_type === 'fri') {
    const checked = inspectFridayEventPair(root, episode, sources)
    if (checked.status !== 'FRIDAY_EVENT_PAIR_BOUND') return { ...base, status: checked.status, errors: checked.errors }
    fridayEvents = { promotion_state: checked.promotion_state, canonical: checked.pair }
  }
  return {
    ...base, status: 'SOURCE_READY', handoff_state: observed.state,
    core: {
      episode, air_date: entry.air_date, slot_type: entry.slot_type,
      research_brief: freeze.research_brief, writing_brief: writingBrief.receipt,
      source_freeze: freeze.freeze, method_manifest: freeze.method_manifest,
      research_stage: researchStage, sources, ...(fridayEvents ? { friday_events: fridayEvents } : {}),
    },
  }
}

// ---- fixed lineage authority ----

const exactKeys = (value, keys) => value && typeof value === 'object' && !Array.isArray(value) &&
  JSON.stringify(Object.keys(value)) === JSON.stringify(keys)

export function authorityBindingId({ podcastRoot, repoRoot, repoIdentity, authorityRoot, approvedBy, approvedAt }) {
  return stableSha({ schema: AUTHORITY_BINDING_SCHEMA, podcast_root: podcastRoot, repo_root: repoRoot, repo_identity: repoIdentity,
    authority_root: authorityRoot, approved_by: approvedBy, approved_at: approvedAt })
}

// origin 身分：只認 github.com 的 https／ssh／git／scp 形式，去掉 .git 與結尾斜線後取 owner/repo（大小寫保留）。
export function normalizeOriginIdentity(url) {
  const value = String(url ?? '').trim()
  const match = /^(?:https?|ssh|git):\/\/(?:[^@/\s]+@)?github\.com(?::\d+)?\/([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?$/iu.exec(value) ??
    /^(?:[^@/\s]+@)?github\.com:([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?$/iu.exec(value)
  return match ? `${match[1]}/${match[2]}` : null
}

// git 只讀查詢：清掉 GIT_* 環境，避免 GIT_DIR／GIT_WORK_TREE 改變選址。失敗回 null。
function gitRead(repoRoot, args) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')))
  const timeoutMs = 5000, maxOutputBytes = 64 * 1024
  let child
  try {
    child = spawnSync('git', ['-C', repoRoot, ...args], { encoding: 'utf8', env, stdio: ['ignore', 'pipe', 'pipe'],
      timeout: timeoutMs, killSignal: 'SIGKILL', maxBuffer: maxOutputBytes })
  } catch { return null }
  return !child.error && child.status === 0 && child.signal === null && typeof child.stdout === 'string'
    ? child.stdout.replace(/\r?\n$/u, '') : null
}

// B1 固定選址：只由 P 推出 R 與 A；不向上另找 repo、不用 MODULE_REPO_ROOT、不收 stateBase／authority override。
export function resolveFixedAuthorityRoot({ podcastDir }) {
  if (typeof podcastDir !== 'string' || !podcastDir || podcastDir.includes('\0')) fail('AUTHORITY_LAYOUT_INVALID', String(podcastDir))
  let podcastRoot
  try { podcastRoot = fs.realpathSync(path.resolve(podcastDir)) } catch (error) { fail('AUTHORITY_LAYOUT_INVALID', `${podcastDir} ${error.code ?? ''}`) }
  if (path.basename(podcastRoot) !== 'podcast') fail('AUTHORITY_LAYOUT_INVALID', `${podcastRoot} 不是 <repo>/podcast`)
  const repoRoot = path.dirname(podcastRoot)
  let stat
  try { stat = fs.lstatSync(path.join(repoRoot, '.git')) } catch { fail('AUTHORITY_REPO_INVALID', `${repoRoot}/.git 不存在`) }
  if (stat.isSymbolicLink() || !(stat.isFile() || stat.isDirectory())) fail('AUTHORITY_REPO_INVALID', `${repoRoot}/.git 必須是 regular file 或 directory`)
  const top = gitRead(repoRoot, ['rev-parse', '--show-toplevel'])
  let topReal = null
  try { topReal = top ? fs.realpathSync(top) : null } catch { topReal = null }
  if (topReal !== repoRoot) fail('AUTHORITY_REPO_INVALID', `git top-level=${top} ≠ ${repoRoot}`)
  const origin = gitRead(repoRoot, ['config', '--local', '--get', 'remote.origin.url'])
  if (normalizeOriginIdentity(origin) !== AUTHORITY_REPO_IDENTITY) fail('AUTHORITY_REPO_IDENTITY_MISMATCH', `origin=${origin} 不是 ${AUTHORITY_REPO_IDENTITY}`)
  const authorityRoot = path.join(path.dirname(repoRoot), AUTHORITY_STATE_DIR, AUTHORITY_NAMESPACE, sha(Buffer.from(podcastRoot, 'utf8')))
  return { podcast_root: podcastRoot, repo_root: repoRoot, repo_identity: AUTHORITY_REPO_IDENTITY, authority_root: authorityRoot }
}

function bindingDocument(location, approvedBy, approvedAt) {
  const bindingId = authorityBindingId({ podcastRoot: location.podcast_root, repoRoot: location.repo_root, repoIdentity: location.repo_identity,
    authorityRoot: location.authority_root, approvedBy, approvedAt })
  return {
    binding: { schema: AUTHORITY_BINDING_SCHEMA, binding_id: bindingId, podcast_root: location.podcast_root, repo_root: location.repo_root,
      repo_identity: location.repo_identity, authority_root: location.authority_root, approved_by: approvedBy, approved_at: approvedAt,
      scope: AUTHORITY_SCOPE, canonical_consumer_enabled: false },
    anchor: { schema: AUTHORITY_ANCHOR_SCHEMA, binding_id: bindingId, podcast_root: location.podcast_root, authority_root: location.authority_root },
  }
}

const authorityResult = (status, errors) => ({ status, errors: [].concat(errors), writes: 0, native: { ...NATIVE_DEPENDENCIES }, claims: { ...CLAIMS } })

// 唯一額度 authority（consumer 端）：先算固定 A，再讀 P 內 binding 與 A 內 anchor 互綁。
// 本函式不建立、不修復、不改指；partial、指向他處或 v1 binding 都在任何寫入前回具名狀態。
export function resolveLineageAuthority({ podcastDir, stagingRoot = null, protectedRoots = [] }) {
  let location
  try { location = resolveFixedAuthorityRoot({ podcastDir }) }
  catch (error) { if (!(error instanceof WebSessionError)) throw error; return authorityResult(error.code, error.message) }
  const { podcast_root: podcastRoot, authority_root: fixedRoot } = location
  const file = path.join(podcastRoot, AUTHORITY_BINDING_FILE)
  let stat
  try { stat = fs.lstatSync(file) } catch (error) {
    if (error.code !== 'ENOENT') return authorityResult('AUTHORITY_BINDING_INVALID', error.message)
    if (lexists(fixedRoot)) return authorityResult('AUTHORITY_PARTIAL_INITIALIZATION', `${fixedRoot} 已存在但 ${AUTHORITY_BINDING_FILE} 未發佈；不自動刪除或重建`)
    return authorityResult(AUTHORITY_BINDING_WAITING, `${AUTHORITY_BINDING_FILE} 不存在；未經 controller provision 前不寫 packet、不保留額度`)
  }
  if (stat.isSymbolicLink() || !stat.isFile()) return authorityResult('AUTHORITY_BINDING_INVALID', `${AUTHORITY_BINDING_FILE} 必須是 regular file`)
  let binding, bindingBytes
  try { bindingBytes = readRegularIn(podcastRoot, file); binding = JSON.parse(bindingBytes) }
  catch (error) { return authorityResult('AUTHORITY_BINDING_INVALID', error.message) }
  if (binding?.schema === LEGACY_AUTHORITY_BINDING_SCHEMA) return authorityResult(AUTHORITY_MIGRATION_REQUIRED, 'v1 binding 指向舊 authority；搬遷不在本票，舊原件不動')
  if (binding?.authority_root !== fixedRoot) {
    return authorityResult(AUTHORITY_MIGRATION_REQUIRED, `binding authority_root=${binding?.authority_root} ≠ 固定 ${fixedRoot}；不跟隨舊指標`)
  }
  const expected = bindingDocument(location, binding.approved_by, binding.approved_at)
  if (!exactKeys(binding, AUTHORITY_BINDING_KEYS) || typeof binding.approved_by !== 'string' || !binding.approved_by.trim() ||
      !Number.isFinite(Date.parse(binding.approved_at)) || !bindingBytes.equals(jsonBytes(expected.binding))) {
    return authorityResult('AUTHORITY_BINDING_INVALID', 'binding schema／root／repo／binding_id／scope／canonical_consumer_enabled 不符')
  }
  let authorityRoot
  try {
    authorityRoot = resolveStagingRoot({ outputRoot: fixedRoot, podcastDir: podcastRoot,
      protectedRoots: [...protectedRoots, location.repo_root, ...(stagingRoot ? [stagingRoot] : [])] })
  } catch (error) {
    if (!(error instanceof WebSessionError)) throw error
    return authorityResult('AUTHORITY_BINDING_INVALID', `authority_root ${error.message}`)
  }
  let anchorBytes
  try { anchorBytes = readRegularIn(authorityRoot, path.join(authorityRoot, AUTHORITY_ANCHOR_FILE)) }
  catch (error) { return authorityResult('AUTHORITY_BINDING_INVALID', `${AUTHORITY_ANCHOR_FILE}：${error.message}`) }
  if (!anchorBytes.equals(jsonBytes(expected.anchor))) return authorityResult('AUTHORITY_BINDING_INVALID', `${AUTHORITY_ANCHOR_FILE} 未與 binding 互綁`)
  return { status: 'AUTHORITY_BOUND', root: authorityRoot, binding_id: binding.binding_id }
}

// 受控 provision（只給 controller；export／stage／readback／plan 不呼叫）。不接受可選 A。
// 順序：核 layout／安全祖先 → 建空 A → O_EXCL anchor → O_EXCL binding。已完成同設定只重讀；
// 衝突、partial、非空未知 A、指向他處的既有 binding 都回具名錯誤，不刪、不覆寫、不建空 A。
export function provisionWebNormalAuthority({ podcastDir, approvedBy, approvedAt, faults = null, ...options }) {
  const named = Object.keys(options)
  if (named.length) return authorityResult('PROVISION_OPTION_REFUSED', `不接受 ${named.join('、')}；A 只由 P 推出`)
  if (typeof approvedBy !== 'string' || !approvedBy.trim() || typeof approvedAt !== 'string' || !Number.isFinite(Date.parse(approvedAt))) {
    return authorityResult('AUTHORITY_PROVISION_INVALID', 'approvedBy／approvedAt 必須是非空字串與 ISO 時間')
  }
  let location
  try { location = resolveFixedAuthorityRoot({ podcastDir }) }
  catch (error) { if (!(error instanceof WebSessionError)) throw error; return authorityResult(error.code, error.message) }
  const { podcast_root: podcastRoot, repo_root: repoRoot, authority_root: fixedRoot } = location
  const { binding, anchor } = bindingDocument(location, approvedBy, approvedAt)
  const bindingFile = path.join(podcastRoot, AUTHORITY_BINDING_FILE)
  if (lexists(bindingFile)) {
    let existing, bytes
    try { bytes = readRegularIn(podcastRoot, bindingFile); existing = JSON.parse(bytes) }
    catch (error) { return authorityResult('AUTHORITY_BINDING_INVALID', error.message) }
    if (existing?.schema === LEGACY_AUTHORITY_BINDING_SCHEMA || existing?.authority_root !== fixedRoot) {
      return authorityResult(AUTHORITY_MIGRATION_REQUIRED, `既有 binding 指向 ${existing?.authority_root}；不建空 A、不搬遷`)
    }
    if (!bytes.equals(jsonBytes(binding))) return authorityResult('AUTHORITY_PROVISION_CONFLICT', '既有 binding 與本次設定不同；不覆寫')
    const bound = resolveLineageAuthority({ podcastDir: podcastRoot })
    return bound.status === 'AUTHORITY_BOUND' ? { ...bound, status: 'AUTHORITY_ALREADY_PROVISIONED', writes: 0 } : bound
  }
  // 安全祖先：dirname(R) 來自 realpath，本身無 symlink；往上不得有任何 .git，state 不落工作樹。
  for (let dir = path.dirname(repoRoot); ; dir = path.dirname(dir)) {
    if (lexists(path.join(dir, '.git'))) return authorityResult('AUTHORITY_STATE_INSIDE_REPOSITORY', dir)
    if (path.dirname(dir) === dir) break
  }
  for (let dir = fixedRoot; dir !== path.dirname(repoRoot); dir = path.dirname(dir)) {
    if (!lexists(dir)) continue
    const stat = fs.lstatSync(dir)
    if (stat.isSymbolicLink() || !stat.isDirectory()) return authorityResult('AUTHORITY_STATE_UNSAFE_PATH', dir)
  }
  if (lexists(fixedRoot)) {
    const names = fs.readdirSync(fixedRoot)
    if (names.includes(AUTHORITY_ANCHOR_FILE)) return authorityResult('AUTHORITY_PARTIAL_INITIALIZATION', `${fixedRoot} 已有 anchor 但 binding 未發佈；不自動完成或重建`)
    if (names.length) return authorityResult('AUTHORITY_ROOT_NOT_EMPTY_UNKNOWN', `${fixedRoot} 含未知項目 ${names.sort().join('、')}`)
  }
  let authorityRoot
  try {
    stagingDir(path.dirname(repoRoot), [AUTHORITY_STATE_DIR, AUTHORITY_NAMESPACE, path.basename(fixedRoot)])
    authorityRoot = resolveStagingRoot({ outputRoot: fixedRoot, podcastDir: podcastRoot, protectedRoots: [repoRoot] })
  } catch (error) { if (!(error instanceof WebSessionError)) throw error; return authorityResult('AUTHORITY_STATE_UNSAFE_PATH', error.message) }
  const exclusive = (file, bytes) => {
    const fd = fs.openSync(file, 'wx', 0o600)
    try { fs.writeFileSync(fd, bytes); fs.fsyncSync(fd) } finally { fs.closeSync(fd) }
  }
  try { exclusive(path.join(authorityRoot, AUTHORITY_ANCHOR_FILE), jsonBytes(anchor)) }
  catch (error) { if (error.code !== 'EEXIST') throw error; return authorityResult('AUTHORITY_PROVISION_RACE_LOST', '另一 provision 已發佈 anchor；保留現場，完成後重讀') }
  faults?.('anchor')
  try { exclusive(bindingFile, jsonBytes(binding)) }
  catch (error) { if (error.code !== 'EEXIST') throw error; return { ...authorityResult('AUTHORITY_PROVISION_CONFLICT', 'binding 在 anchor 後被另一方發佈；保留現場'), writes: 1 } }
  return { status: 'AUTHORITY_PROVISIONED', root: authorityRoot, binding_id: binding.binding_id, writes: 2, native: { ...NATIVE_DEPENDENCIES }, claims: { ...CLAIMS } }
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
  // packet 也是輸出：未具固定 authority 前零寫入。
  const authority = resolveLineageAuthority({ podcastDir: root, stagingRoot, protectedRoots })
  if (authority.status !== 'AUTHORITY_BOUND') return authority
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

// ---- normal durable lineage（只在固定 authority root）----

export function normalSubject({ episode, airDate, slotType }) {
  const key = `normal-author:${episode}:${airDate}:${slotType}`
  return { key, id: sha(Buffer.from(key, 'utf8')) }
}

function lineagePaths(authorityRoot, subject, episode, create = true) {
  if (!create) {
    const dir = path.join(authorityRoot, episode, 'normal-lineage', subject.id)
    return { dir, reservations: path.join(dir, 'reservations'), revisions: path.join(dir, 'revisions') }
  }
  const dir = stagingDir(authorityRoot, [episode, 'normal-lineage', subject.id])
  return { dir, reservations: stagingDir(dir, ['reservations']), revisions: stagingDir(dir, ['revisions']) }
}

function readJsonIfPresent(root, file) {
  try { fs.lstatSync(file) } catch (error) { if (error.code === 'ENOENT') return null; throw error }
  try { return JSON.parse(readRegularIn(root, file)) }
  catch (error) { if (error instanceof WebSessionError) throw error; fail('LINEAGE_UNREADABLE_PRESERVED', file) }
}

function realDirectory(file) {
  const stat = fs.lstatSync(file)
  if (stat.isSymbolicLink() || !stat.isDirectory()) fail('STAGING_UNSAFE_PATH', file)
}

function onlyEntries(dir, allowed) {
  if (!lexists(dir)) return []
  realDirectory(dir)
  const names = fs.readdirSync(dir).sort()
  for (const name of names) if (!allowed(name)) fail('LINEAGE_FOREIGN_ENTRY_PRESERVED', path.join(dir, name))
  return names
}

function subjectDocument(subject, identity) {
  return { schema: WEB_NORMAL_LINEAGE_SCHEMA, subject_key: subject.key, subject_id: subject.id,
    episode: identity.episode, air_date: identity.air_date, slot_type: identity.slot_type, authority_binding_id: identity.authority_binding_id,
    cap: { revisions: ['r0', 'r1'], max_revision: NORMAL_REVISION_CAP, rule: 'r0 then one exact-parent r1; r2 rejected' },
    budget_scope: 'single fixed authority lineage shared with any future canonical consumer; output roots hold copies only; not a canonical allowance',
    canonical_binding: CANONICAL_BINDING_WAITING }
}

function receiptDocument(reservation, { reservationSha, envelopeSha, mergedSha }) {
  return {
    schema: WEB_NORMAL_LINEAGE_SCHEMA, status: 'CANDIDATE_STAGED_FOR_REVIEW',
    subject_id: reservation.subject_id, subject_key: reservation.subject_key, authority_binding_id: reservation.authority_binding_id,
    revision: reservation.revision, parent_digest: reservation.parent_digest, raw3_digest: reservation.raw3_digest, raw3: reservation.raw3,
    packet_id: reservation.packet_id, context_digest: reservation.context_digest,
    reservation_sha256: reservationSha, envelope_sha256: envelopeSha, merged_review_sha256: mergedSha,
    budget: { cap_max_revision: NORMAL_REVISION_CAP, consumed_through: reservation.revision, remaining_revisions: NORMAL_REVISION_CAP - reservation.revision },
    canonical_binding: CANONICAL_BINDING_WAITING, native: { ...NATIVE_DEPENDENCIES }, claims: { ...CLAIMS },
    note: '可 review 候選與 staging 額度證據；不是採用、可錄或 canonical 額度。',
  }
}

function raw3Metadata(raw3) {
  return Array.isArray(raw3) && raw3.length === RAW3_FILES.length && raw3.every((item, index) =>
    exactKeys(item, ['name', 'sha256', 'bytes']) && item.name === RAW3_FILES[index] && SHA_RE.test(item.sha256) && Number.isInteger(item.bytes) && item.bytes > 0)
}

// reservation 原件：exact key／順序／序列化 bytes、raw3 metadata 自證 digest、r0 parent=null、r1 parent=r0。
// v1（無 context_digest）只辨識、不認證：標 legacy，保留原 cap／bytes，由呼叫端回 LEGACY_REVISION_CONTEXT_UNAVAILABLE。
function loadReservations(root, paths, subject, identity) {
  const found = [], bytes = []
  let legacy = false
  for (const name of onlyEntries(paths.reservations, name => /^r[01]\.json$/u.test(name) || (name.startsWith('.') && name.endsWith('.tmp')))) {
    if (name.startsWith('.')) continue
    const file = path.join(paths.reservations, name)
    const value = readJsonIfPresent(root, file)
    const raw = readRegularIn(root, file)
    if (value?.schema === WEB_NORMAL_STAGING_SCHEMA) {
      if (!exactKeys(value, LEGACY_RESERVATION_KEYS) || `r${value.revision}.json` !== name) fail('LINEAGE_RESERVATION_INVALID_PRESERVED', name)
      legacy = true; found[value.revision] = value; bytes[value.revision] = raw
      continue
    }
    if (!exactKeys(value, RESERVATION_KEYS) || !raw.equals(jsonBytes(value)) || value.schema !== WEB_NORMAL_LINEAGE_SCHEMA ||
        value.subject_id !== subject.id || value.subject_key !== subject.key || value.authority_binding_id !== identity.authority_binding_id ||
        `r${value.revision}.json` !== name || !SHA_RE.test(value.raw3_digest ?? '') || !raw3Metadata(value.raw3) ||
        stableSha(value.raw3.map(item => [item.name, item.sha256, item.bytes])) !== value.raw3_digest ||
        !SHA_RE.test(value.packet_id ?? '') || !SHA_RE.test(value.context_digest ?? '') || !Number.isFinite(Date.parse(value.observed_at)) ||
        !(value.reserving_request_id === null || typeof value.reserving_request_id === 'string')) fail('LINEAGE_RESERVATION_INVALID_PRESERVED', name)
    found[value.revision] = value; bytes[value.revision] = raw
  }
  if (found[0] && found[0].parent_digest !== null) fail('LINEAGE_RESERVATION_INVALID_PRESERVED', 'r0 parent')
  if (found[1] && (!found[0] || found[1].parent_digest !== found[0].raw3_digest)) fail('LINEAGE_RESERVATION_INVALID_PRESERVED', 'r1 parent')
  return { found, bytes, legacy }
}

// ---- immutable revision context（B3）----

const receiptOf = item => ({ path: item.path, sha256: item.sha256, bytes: item.bytes })
const sameReceipt = (a, b) => exactKeys(a, ['path', 'sha256', 'bytes']) && a.path === b?.path && a.sha256 === b?.sha256 && a.bytes === b?.bytes

// 新 reservation 前從真來源（podcast root）讀：research／merge base exact bytes、prior_adopted、writing brief。
// 不從待驗 derived 反抄；research 與 brief bytes 必須仍等於 inspect 當下 core 的收據。
function captureRevisionContext({ root, core, packetId, subject, identity }) {
  const researchItem = core.research_stage[0]
  const research = podcastRegular(root, researchItem.path)
  if (sha(research) !== researchItem.sha256 || research.length !== researchItem.bytes) fail('SOURCE_GAP_DRIFT', 'research-pack 在 inspect 後變動')
  const brief = podcastRegular(root, core.writing_brief.path)
  if (sha(brief) !== core.writing_brief.sha256 || brief.length !== core.writing_brief.bytes) fail('SOURCE_GAP_DRIFT', 'writing brief 在 inspect 後變動')
  const mergeRelative = `${core.episode}/cowork/review.md`
  const mergeBase = lexists(path.join(root, mergeRelative)) ? podcastRegular(root, mergeRelative) : null
  const priorAdopted = Object.fromEntries(PRIOR_ADOPTED_FILES.map(name => {
    const relative = `${core.episode}/cowork/staged/${name}`
    return [name, lexists(path.join(root, relative)) ? sha(podcastRegular(root, relative)) : null]
  }))
  const document = {
    schema: WEB_NORMAL_CONTEXT_SCHEMA, subject_id: subject.id, subject_key: subject.key, authority_binding_id: identity.authority_binding_id,
    packet_id: packetId, core, research: receiptOf(researchItem),
    merge_base: mergeBase ? { path: mergeRelative, sha256: sha(mergeBase), bytes: mergeBase.length } : { path: mergeRelative, absent: true },
    prior_adopted: priorAdopted, writing_brief: receiptOf(core.writing_brief),
  }
  const bytes = jsonBytes(document)
  return { document, bytes, digest: sha(bytes), research, mergeBase, writingBrief: brief }
}

function writeRevisionContext(paths, context) {
  const blobs = stagingDir(paths.dir, ['blobs'])
  for (const bytes of [context.research, context.mergeBase, context.writingBrief].filter(Boolean)) writeOnce(path.join(blobs, sha(bytes)), bytes)
  writeOnce(path.join(stagingDir(paths.dir, ['contexts']), `${context.digest}.json`), context.bytes)
}

function readBlob(root, paths, receipt, label) {
  const file = path.join(paths.dir, 'blobs', receipt.sha256)
  if (!lexists(file)) fail('LINEAGE_CONTEXT_MISSING_PRESERVED', `blobs/${receipt.sha256} (${label})`)
  const bytes = readRegularIn(root, file)
  if (sha(bytes) !== receipt.sha256 || bytes.length !== receipt.bytes) fail('LINEAGE_CONTEXT_INVALID_PRESERVED', `blobs/${receipt.sha256} (${label})`)
  return bytes
}

// context 唯讀驗證：檔名＝digest＝reservation 綁定、exact 序列化、packet core 自證 packet_id、
// research／brief 收據等於 core、merge base 與 research 歷史 bytes 重 hash。
function loadRevisionContext(root, paths, reservation, subject, identity) {
  const label = `r${reservation.revision} context ${reservation.context_digest}`
  const file = path.join(paths.dir, 'contexts', `${reservation.context_digest}.json`)
  if (!lexists(file)) fail('LINEAGE_CONTEXT_MISSING_PRESERVED', label)
  const bytes = readRegularIn(root, file)
  let document
  try { document = JSON.parse(bytes) } catch { fail('LINEAGE_CONTEXT_INVALID_PRESERVED', label) }
  const core = document?.core
  const researchItem = core?.research_stage?.[0]
  const merge = document?.merge_base
  const mergePath = `${identity.episode}/cowork/review.md`
  const mergeOk = merge && (merge.absent === true ? exactKeys(merge, ['path', 'absent']) && merge.path === mergePath
    : exactKeys(merge, ['path', 'sha256', 'bytes']) && merge.path === mergePath && SHA_RE.test(merge.sha256) && Number.isInteger(merge.bytes))
  const priorOk = exactKeys(document?.prior_adopted, PRIOR_ADOPTED_FILES) &&
    PRIOR_ADOPTED_FILES.every(name => document.prior_adopted[name] === null || SHA_RE.test(String(document.prior_adopted[name])))
  if (sha(bytes) !== reservation.context_digest || !exactKeys(document, CONTEXT_KEYS) || !bytes.equals(jsonBytes(document)) ||
      document.schema !== WEB_NORMAL_CONTEXT_SCHEMA || document.subject_id !== subject.id || document.subject_key !== subject.key ||
      document.authority_binding_id !== identity.authority_binding_id || document.packet_id !== reservation.packet_id ||
      !core || typeof core !== 'object' || webNormalPacketId(core) !== reservation.packet_id ||
      core.episode !== identity.episode || core.air_date !== identity.air_date || core.slot_type !== identity.slot_type ||
      !researchItem || !sameReceipt(document.research, researchItem) || !sameReceipt(document.writing_brief, core.writing_brief) ||
      !mergeOk || !priorOk) fail('LINEAGE_CONTEXT_INVALID_PRESERVED', label)
  return {
    document, digest: reservation.context_digest,
    research: readBlob(root, paths, document.research, 'research'),
    mergeBase: merge.absent === true ? null : readBlob(root, paths, merge, 'merge_base'),
    writingBrief: readBlob(root, paths, document.writing_brief, 'writing_brief'),
  }
}

// 唯一 deterministic 生成器：已驗 raw3＋context＋（勝者）reservation → merged／envelope bytes。
// 重用原 completeSelfReview 與 mergeReviewMarkdown；主筆四問／anchor／lessons／時間／findings／散文逐字保留，
// 只補原契約 metadata（schema／episode／sources、request_id、brief、prior_adopted）。
function buildRevisionDerived({ raw, context, reservation }) {
  const { core } = context.document
  const research = context.research.toString('utf8')
  const script = raw['broadcast-script.md'].toString('utf8'), title = raw['title-and-description.md'].toString('utf8')
  const completed = completeSelfReview({ reviewText: raw['candidate-review.md'].toString('utf8'), episode: core.episode, research, script, title })
  let merged
  try {
    merged = mergeReviewMarkdown({ existing: context.mergeBase ? context.mergeBase.toString('utf8') : '', episode: core.episode,
      selfReview: completed.selfReview, reviewAppend: completed.reviewAppend,
      requestId: `web-normal-${reservation.subject_id.slice(0, 12)}-r${reservation.revision}`, observedAt: reservation.observed_at })
  } catch (error) { fail('SELF_REVIEW_MERGE_REJECTED', error.message) }
  const envelope = {
    schema_version: INBOX_SCHEMA_VERSION, request_id: reservation.reserving_request_id, episode: core.episode, air_date: core.air_date,
    phase: 'writing', brief_sha256: context.document.writing_brief.sha256, prior_adopted: { ...context.document.prior_adopted },
    files: { 'broadcast-script.md': script, 'title-and-description.md': title },
    self_review: completed.selfReview, review_append: completed.reviewAppend,
  }
  return { completed, research, merged, mergedBytes: Buffer.from(merged, 'utf8'), envelope, envelopeBytes: jsonBytes(envelope) }
}

// 只有最後一行可能是 crash 半行（沒有換行結尾）；其他行壞掉就是外來改動。
function readJournal(root, dir) {
  const file = path.join(dir, 'journal.jsonl')
  if (!lexists(file)) return []
  const text = readRegularIn(root, file).toString('utf8')
  const lines = text.split('\n')
  const tail = lines.pop()
  const events = lines.map(line => { try { return JSON.parse(line) } catch { fail('LINEAGE_UNREADABLE_PRESERVED', file) } })
  if (tail) { try { events.push(JSON.parse(tail)) } catch { /* crash 半行保留不解讀 */ } }
  return events
}

// 同一唯讀驗證器：retry、r1 前置、readback、plan 都走這裡。每個 v2 reservation 先驗自己綁的 context；
// 完成（receipt 存在、journal 記完成、或已有 r1）的 revision 以 raw3＋context＋reservation 經唯一生成器
// 逐 byte 重建 merged／envelope／receipt 比對；未完成的只驗已落地 raw，其餘由 writeOnce 續接比對。
function validateLineage(root, paths, subject, identity) {
  const state = { reservations: [], completed: [false, false], receipts: [], reservationBytes: [], contexts: [], journal: [], legacy: false }
  if (!lexists(paths.dir)) return state
  onlyEntries(paths.dir, name => ['subject.json', 'reservations', 'revisions', 'contexts', 'blobs', 'journal.jsonl'].includes(name))
  onlyEntries(path.join(paths.dir, 'contexts'), name => /^[a-f0-9]{64}\.json$/u.test(name))
  onlyEntries(path.join(paths.dir, 'blobs'), name => SHA_RE.test(name))
  const subjectFile = path.join(paths.dir, 'subject.json')
  const subjectPresent = lexists(subjectFile)
  state.journal = readJournal(root, paths.dir)
  const { found, bytes, legacy } = loadReservations(root, paths, subject, identity)
  const subjectBytes = subjectPresent ? readRegularIn(root, subjectFile) : null
  let subjectLegacy = false
  if (subjectBytes && !subjectBytes.equals(jsonBytes(subjectDocument(subject, identity)))) {
    try { subjectLegacy = JSON.parse(subjectBytes)?.schema === WEB_NORMAL_STAGING_SCHEMA } catch { subjectLegacy = false }
    if (!subjectLegacy) fail('LINEAGE_SUBJECT_INVALID_PRESERVED', subjectFile)
  }
  if (legacy || subjectLegacy) {
    // v1 原件沒有可認證的歷史 context：不重建、不改寫、不遷移，只回報已用 cap。
    return { ...state, legacy: true, reservations: found, reservationBytes: bytes }
  }
  if (found.some(Boolean) && !subjectPresent) fail('LINEAGE_SUBJECT_MISSING_PRESERVED', subjectFile)
  onlyEntries(paths.revisions, name => /^r[01]$/u.test(name) && Boolean(found[Number(name.slice(1))]))
  for (const reservation of found.filter(Boolean)) {
    state.contexts[reservation.revision] = loadRevisionContext(root, paths, reservation, subject, identity)
  }
  for (const reservation of found.filter(Boolean)) {
    const n = reservation.revision
    const dir = path.join(paths.revisions, `r${n}`)
    onlyEntries(dir, name => ['raw', 'derived', 'receipt.json'].includes(name))
    onlyEntries(path.join(dir, 'raw'), name => RAW3_FILES.includes(name))
    onlyEntries(path.join(dir, 'derived'), name => ['review.merged.md', 'envelope.json'].includes(name))
    const receiptFile = path.join(dir, 'receipt.json')
    const finished = lexists(receiptFile) || Boolean(n === 0 && found[1]) ||
      state.journal.some(event => COMPLETION_EVENTS.has(event?.event) && event.revision === n)
    const raw = {}
    for (const item of reservation.raw3) {
      const file = path.join(dir, 'raw', item.name)
      if (!lexists(file)) { if (finished) fail('LINEAGE_COMPLETED_MISSING_PRESERVED', `r${n}/raw/${item.name}`); continue }
      const back = readRegularIn(root, file)
      if (sha(back) !== item.sha256 || back.length !== item.bytes) fail('RAW3_READBACK_MISMATCH', `r${n}/${item.name}`)
      raw[item.name] = back
    }
    if (!finished) continue
    const derived = {}
    for (const name of ['envelope.json', 'review.merged.md']) {
      const file = path.join(dir, 'derived', name)
      if (!lexists(file)) fail('LINEAGE_COMPLETED_MISSING_PRESERVED', `r${n}/derived/${name}`)
      derived[name] = readRegularIn(root, file)
    }
    if (!lexists(receiptFile)) fail('LINEAGE_COMPLETED_MISSING_PRESERVED', `r${n}/receipt.json`)
    let rebuilt
    try { rebuilt = buildRevisionDerived({ raw, context: state.contexts[n], reservation }) }
    catch (error) { if (!(error instanceof WebSessionError)) throw error; fail('LINEAGE_DERIVED_INVALID_PRESERVED', `r${n} 無法由 raw3＋context 重建：${error.message}`) }
    if (!derived['review.merged.md'].equals(rebuilt.mergedBytes)) fail('LINEAGE_DERIVED_INVALID_PRESERVED', `r${n}/derived/review.merged.md`)
    if (!derived['envelope.json'].equals(rebuilt.envelopeBytes)) fail('LINEAGE_DERIVED_INVALID_PRESERVED', `r${n}/derived/envelope.json`)
    const expected = jsonBytes(receiptDocument(reservation, { reservationSha: sha(bytes[n]),
      envelopeSha: sha(rebuilt.envelopeBytes), mergedSha: sha(rebuilt.mergedBytes) }))
    if (!readRegularIn(root, receiptFile).equals(expected)) fail('LINEAGE_RECEIPT_INVALID_PRESERVED', `r${n}/receipt.json`)
    state.completed[n] = true
    state.receipts[n] = JSON.parse(expected)
  }
  state.reservations = found
  state.reservationBytes = bytes
  return state
}

function writeSubject(paths, subject, identity) {
  // validateLineage 已核既有 subject 的 exact bytes；這裡只在缺檔時 O_EXCL 建立，存在者 writeOnce 再比一次。
  writeOnce(path.join(paths.dir, 'subject.json'), jsonBytes(subjectDocument(subject, identity)))
}

function completeRevision({ authorityRoot, paths, reservation, raw, derived, faults }) {
  const dir = stagingDir(paths.revisions, [`r${reservation.revision}`])
  const rawDir = stagingDir(dir, ['raw'])
  for (const name of RAW3_FILES) {
    writeOnce(path.join(rawDir, name), raw[name])
    faults?.(`raw:${name}`)
  }
  for (const name of RAW3_FILES) {
    const back = readRegularIn(authorityRoot, path.join(rawDir, name))
    const expected = reservation.raw3.find(item => item.name === name)
    if (sha(back) !== expected.sha256 || back.length !== expected.bytes) fail('RAW3_READBACK_MISMATCH', name)
  }
  const derivedDir = stagingDir(dir, ['derived'])
  const { mergedBytes, envelopeBytes } = derived
  writeOnce(path.join(derivedDir, 'review.merged.md'), mergedBytes)
  writeOnce(path.join(derivedDir, 'envelope.json'), envelopeBytes)
  faults?.('derived')
  const receipt = receiptDocument(reservation, {
    reservationSha: sha(readRegularIn(authorityRoot, path.join(paths.reservations, `r${reservation.revision}.json`))),
    envelopeSha: sha(envelopeBytes), mergedSha: sha(mergedBytes) })
  writeOnce(path.join(dir, 'receipt.json'), jsonBytes(receipt))
  faults?.('receipt')
  return receipt
}

export function stageWebNormalRaw3({
  enabled = WEB_NORMAL_ENABLED_BY_DEFAULT, podcastDir, outputRoot, protectedRoots = [], packetId, raw3,
  parentDigest = null, requestId = null, now = new Date(), mode = 'normal', actor, replay, faults = null, ...overrides
}) {
  if (enabled !== true) return { status: 'DISABLED_BY_DEFAULT', writes: 0 }
  const stagingRoot = resolveStagingRoot({ outputRoot, podcastDir, protectedRoots })
  const refused = refuseOverrides(overrides)
  if (refused) return { ...refused, writes: 0 }
  const root = fs.realpathSync(path.resolve(podcastDir))
  const source = inspectWebNormalSource({ podcastDir: root, now, mode, actor, replay })
  if (source.status !== 'SOURCE_READY') return { ...source, writes: 0 }
  // 額度 namespace 只有固定 authority；缺 binding 在 packet 讀取、journal、reservation 之前回 WAITING。
  const authority = resolveLineageAuthority({ podcastDir: root, stagingRoot, protectedRoots })
  if (authority.status !== 'AUTHORITY_BOUND') return authority
  const { core } = source
  const subject = normalSubject({ episode: core.episode, airDate: core.air_date, slotType: core.slot_type })
  const identity = { episode: core.episode, air_date: core.air_date, slot_type: core.slot_type, authority_binding_id: authority.binding_id }
  const reject = (status, errors) => ({ status, subject_id: subject.id, authority_root: authority.root, errors: [].concat(errors), budget_consumed: false,
    native: { ...NATIVE_DEPENDENCIES }, claims: { ...CLAIMS } })
  // 1. packet 必須是本 output root 內、與現行來源同版的那一份；舊包不消耗額度。packet 只是副本。
  let packet
  try { packet = readWebNormalPacket({ stagingRoot, episode: core.episode, packetId }) }
  catch (error) { if (!(error instanceof WebSessionError)) throw error; return reject(error.code, error.message) }
  // 2. 先正規化 raw3 並識別 exact-intent winner。既有 reservation 必須先由
  // validateLineage 綁回 immutable historical context；只有新 reservation 才用現行 source。
  // 這保留所有新請求的 current-source integrity gate，同時避免合法的 historical receipt
  // 在研究更新後被錯拿 current research 驗證。
  let raw
  try { raw = normalizeRaw3(raw3) }
  catch (error) { if (!(error instanceof WebSessionError)) throw error; return reject(error.code, error.message) }
  const digest = raw3Digest(raw)
  const paths = lineagePaths(authority.root, subject, core.episode, false)
  const validate = () => validateLineage(authority.root, paths, subject, identity)
  let state
  try { state = validate() }
  catch (error) { if (!(error instanceof WebSessionError)) throw error; return reject(error.code, error.message) }
  // v1 lineage 沒有可認證的歷史 context：保留原 cap／bytes，不 NOOP、不續接、不再 reserve。
  if (state.legacy) return reject(LEGACY_CONTEXT_UNAVAILABLE, 'v1 reservation／subject 沒有 revision context；不遷移、不改寫、不再 reserve')
  const { reservations } = state
  const noopResult = (current, revision) => {
    appendJournal(paths.dir, { event: 'NOOP_SAME_INTENT', revision, raw3_digest: digest, request_id: requestId })
    return { status: 'NOOP_SAME_INTENT', subject_id: subject.id, authority_root: authority.root, revision, raw3_digest: digest,
      budget_consumed: false, receipt: current.receipts[revision], native: { ...NATIVE_DEPENDENCIES }, claims: { ...CLAIMS } }
  }
  // 3. 同一 logical intent（同 bytes）不論 request ID 都是同一 revision；但 parent 仍須 exact（r0=null、r1=r0），
  //    錯／null／舊 parent 即使 bytes 相同也拒絕，不以 NOOP 或續接繞過 CAS。
  const sameIndex = reservations.findIndex(item => item?.raw3_digest === digest)
  let reservation = sameIndex >= 0 ? reservations[sameIndex] : null
  let target
  if (reservation) {
    target = reservation.revision
    const expectedParent = target === 0 ? null : reservations[0].raw3_digest
    if (parentDigest !== expectedParent) {
      return reject(target === 0 || parentDigest === null ? 'REJECTED_WRONG_PARENT' : 'REJECTED_STALE_PARENT',
        `同一原件 r${target} 的 parent 必須 exact 為 ${expectedParent}；同 bytes 重送不略過 CAS`)
    }
    if (reservation.packet_id !== packetId) {
      return reject(state.completed[target] ? 'STALE_PACKET' : 'REJECTED_PACKET_MISMATCH', '同一原件已綁另一 packet；不重綁')
    }
    if (state.completed[target]) return noopResult(state, target)
  } else if (!reservations[0]) {
    if (packetId !== webNormalPacketId(core)) return reject('STALE_PACKET', `packet ${packetId} 不是現行來源版本 ${webNormalPacketId(core)}`)
    if (parentDigest !== null) return reject('REJECTED_WRONG_PARENT', 'r0 不得帶 parent')
    target = 0
  } else if (!reservations[1]) {
    if (!state.completed[0]) return reject('RESERVATION_INCOMPLETE_RESUME_REQUIRED', 'r0 reservation 未完成；以同一 r0 原件續接，不能改送新內容')
    if (parentDigest !== reservations[0].raw3_digest) return reject(parentDigest === null ? 'REJECTED_WRONG_PARENT' : 'REJECTED_STALE_PARENT', `r1 parent 必須 exact 等於 r0 ${reservations[0].raw3_digest}`)
    target = 1
  } else return reject('REJECTED_REVISION_CAP', 'normal lineage 已用 r0＋r1；r2 拒絕，新 ID／session／packet／content／output root 不重設')
  if (!reservation && packetId !== webNormalPacketId(core)) {
    return reject('STALE_PACKET', `packet ${packetId} 不是現行來源版本 ${webNormalPacketId(core)}`)
  }
  // 4. context：續接既有 reservation 只用它自己保存的 context；新 reservation 才從現行真來源擷取。
  let context = reservation ? state.contexts[target] : null
  if (!context) {
    try { context = captureRevisionContext({ root, core, packetId, subject, identity }) }
    catch (error) { if (!(error instanceof WebSessionError)) throw error; return reject(error.code, error.message) }
  }
  const draft = reservation ?? { subject_id: subject.id, revision: target, observed_at: now.toISOString(), reserving_request_id: requestId }
  let derived
  try { derived = buildRevisionDerived({ raw, context, reservation: draft }) }
  catch (error) { if (!(error instanceof WebSessionError)) throw error; return reject(error.code, error.message) }
  if (Object.hasOwn(derived.completed.selfReview, 'voice_revision')) {
    return reject('GAP_VOICE_REVISION_UNSUPPORTED', 'voice-only revision 需在同集 cowork/ 內比對原稿；staging 不寫 podcast root')
  }
  // 真 consumer preflight：context 綁定的 writing brief、research 歷史 bytes、合併後 review 走 checkStagedContent。
  const briefBytes = context.writingBrief
  const preflight = checkStagedContent({ root, brief: JSON.parse(briefBytes), phase: 'writing', research: derived.research,
    script: raw['broadcast-script.md'].toString('utf8'), title: raw['title-and-description.md'].toString('utf8'), reviewText: derived.merged, now })
  if (preflight.errors.length) {
    appendJournal(lineagePaths(authority.root, subject, core.episode).dir, { event: 'PREFLIGHT_REJECTED', raw3_digest: digest, request_id: requestId, errors: preflight.errors.slice(0, 20) })
    return reject('REJECTED_PREFLIGHT', preflight.errors)
  }
  // 5. context（content-addressed write-once）→ reservation：authority 內 O_EXCL 唯一贏家；
  //    輸家同 bytes 視為同一 intent，不同 bytes 拒絕且不覆寫。
  lineagePaths(authority.root, subject, core.episode)
  writeSubject(paths, subject, identity)
  let noop = Boolean(reservation)
  if (!reservation) {
    try { writeRevisionContext(paths, context) }
    catch (error) { if (!(error instanceof WebSessionError)) throw error; return reject(error.code, error.message) }
    const candidate = {
      schema: WEB_NORMAL_LINEAGE_SCHEMA, subject_id: subject.id, subject_key: subject.key, authority_binding_id: authority.binding_id,
      revision: target, parent_digest: target === 0 ? null : reservations[0].raw3_digest, raw3_digest: digest,
      raw3: RAW3_FILES.map(name => ({ name, sha256: sha(raw[name]), bytes: raw[name].length })),
      packet_id: packetId, context_digest: context.digest, observed_at: draft.observed_at, reserving_request_id: requestId,
    }
    faults?.('before-reserve')
    try {
      // 'existing' = 同一呼叫者以逐位元相同的 reservation 重放：仍是同一 intent，不另計額度。
      noop = writeOnce(path.join(paths.reservations, `r${target}.json`), jsonBytes(candidate)) === 'existing'
    }
    catch (error) {
      if (!(error instanceof WebSessionError)) throw error
      const winner = readJsonIfPresent(authority.root, path.join(paths.reservations, `r${target}.json`))
      if (winner?.raw3_digest !== digest) {
        appendJournal(paths.dir, { event: 'RACE_LOST', revision: target, raw3_digest: digest, winner_digest: winner?.raw3_digest ?? null, request_id: requestId })
        return reject('RACE_LOST_PRESERVED', `r${target} 已由另一 consumer 保留；不覆寫、不另計額度`)
      }
      noop = true
    }
    if (!noop) appendJournal(paths.dir, { event: 'RESERVED', revision: target, raw3_digest: digest, request_id: requestId })
    faults?.('reserved')
    // 同 bytes 的贏家可能已由另一 consumer 完成：重新驗一次 authority 現況（含勝者 context），不憑記憶判斷。
    try { state = validate() }
    catch (error) { if (!(error instanceof WebSessionError)) throw error; return reject(error.code, error.message) }
    if (state.completed[target]) return noopResult(state, target)
    reservation = state.reservations[target]
    // 勝者 reservation＋其 context 重新生成：不沿用本呼叫者的 observed_at、request 或現行 research／staged／review。
    try { derived = buildRevisionDerived({ raw, context: state.contexts[target], reservation }) }
    catch (error) { if (!(error instanceof WebSessionError)) throw error; return reject(error.code, error.message) }
  }
  let receipt
  try {
    receipt = completeRevision({ authorityRoot: authority.root, paths, reservation, raw, derived, faults })
  } catch (error) {
    if (!(error instanceof WebSessionError)) throw error
    appendJournal(paths.dir, { event: 'RESUME_BLOCKED', revision: reservation.revision, error: error.message, request_id: requestId })
    return reject(error.code, error.message)
  }
  appendJournal(paths.dir, { event: noop ? 'RESUMED_COMPLETE' : 'CANDIDATE_STAGED', revision: reservation.revision, raw3_digest: digest, request_id: requestId })
  return {
    status: 'CANDIDATE_STAGED_FOR_REVIEW', resumed: noop, subject_id: subject.id, authority_root: authority.root, revision: reservation.revision,
    raw3_digest: digest, context_digest: reservation.context_digest, budget_consumed: !noop, receipt, native: { ...NATIVE_DEPENDENCIES }, claims: { ...CLAIMS },
  }
}

// ---- lineage readback / cutover planning ----

// readback 只認固定 authority；同一驗證器，任何完成後漂移都 throw 具名錯誤（原件保留）。
export function readNormalLineage({ podcastDir, episode, airDate, slotType }) {
  const subject = normalSubject({ episode, airDate, slotType })
  const authority = resolveLineageAuthority({ podcastDir })
  const empty = { subject_id: subject.id, subject_key: subject.key, reservations: [], receipts: [], journal: [] }
  if (authority.status !== 'AUTHORITY_BOUND') return { ...empty, status: authority.status, errors: authority.errors }
  const identity = { episode, air_date: airDate, slot_type: slotType, authority_binding_id: authority.binding_id }
  const state = validateLineage(authority.root, lineagePaths(authority.root, subject, episode, false), subject, identity)
  if (state.legacy) {
    return { ...empty, status: LEGACY_CONTEXT_UNAVAILABLE, authority_root: authority.root, authority_binding_id: authority.binding_id,
      reservations: state.reservations.filter(Boolean), journal: state.journal,
      errors: ['v1 lineage 沒有可認證 revision context；原 cap／bytes 保留，不承認為 LINEAGE_READ、不遷移'] }
  }
  return { ...empty, status: 'LINEAGE_READ', authority_root: authority.root, authority_binding_id: authority.binding_id,
    reservations: state.reservations.filter(Boolean), receipts: state.receipts.filter(Boolean),
    completed: state.completed, journal: state.journal }
}

// 切換規劃從固定 authority 讀共同 0→1 上限；不靠 caller 列 root。列出的 output root 若自帶舊式
// per-root lineage 就是第二個 counter，直接拒絕。本票沒有 canonical consumer：結果永遠是具名 WAITING。
export function planCanonicalCutover({ podcastDir, stagingRoots = [], episode, airDate, slotType }) {
  const subject = normalSubject({ episode, airDate, slotType })
  const base = { subject_id: subject.id, subject_key: subject.key, canonical_consumer_enabled: false, claims: { ...CLAIMS } }
  const authority = resolveLineageAuthority({ podcastDir })
  if (authority.status !== 'AUTHORITY_BOUND') return { ...base, status: authority.status, errors: authority.errors }
  const foreign = stagingRoots.filter(root => lexists(path.join(root, episode, 'normal-lineage')))
  if (foreign.length) return { ...base, status: 'REJECTED_SECOND_COUNTER', roots: foreign, authority_root: authority.root,
    errors: ['output root 內另有 normal lineage；切換不得初始化或承認第二個 counter'] }
  let lineage
  try { lineage = readNormalLineage({ podcastDir, episode, airDate, slotType }) }
  catch (error) { if (!(error instanceof WebSessionError)) throw error; return { ...base, status: error.code, authority_root: authority.root, errors: [error.message] } }
  if (lineage.status === LEGACY_CONTEXT_UNAVAILABLE) {
    const used = lineage.reservations.length ? lineage.reservations.at(-1).revision : null
    return { ...base, status: LEGACY_CONTEXT_UNAVAILABLE, authority_root: authority.root,
      shared_cap: { max_revision: NORMAL_REVISION_CAP, reserved_through: used, remaining_revisions: used === null ? null : NORMAL_REVISION_CAP - used },
      errors: lineage.errors }
  }
  if (!lineage.reservations.length) return { ...base, status: 'WAITING_CANDIDATE_LINEAGE', authority_root: authority.root, errors: [] }
  const last = lineage.reservations.at(-1).revision
  return {
    ...base, status: CANONICAL_BINDING_WAITING, authority_root: authority.root, authority_binding_id: authority.binding_id,
    shared_cap: { max_revision: NORMAL_REVISION_CAP, reserved_through: last, remaining_revisions: NORMAL_REVISION_CAP - last },
    reservation_digests: lineage.reservations.map(item => ({ revision: item.revision, raw3_digest: item.raw3_digest, parent_digest: item.parent_digest })),
    receipt_sha256: lineage.receipts.map(item => ({ revision: item.revision, sha256: sha(jsonBytes(item)) })),
    requirement: '未來 canonical consumer 必須逐位元匯入同一 authority／subject／reservation／receipt 並共用此 0→1 上限；不可複製 raw 後另起額度。',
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
