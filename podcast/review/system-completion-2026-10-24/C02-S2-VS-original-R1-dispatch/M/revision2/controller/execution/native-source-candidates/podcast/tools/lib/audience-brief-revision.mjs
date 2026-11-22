// 受眾簡報送審修訂收據（2026-10-08，EP61 事後無法補證的教訓；R2 審查後重寫）。
// 主筆升格的 audience-brief 在錄前互審被要求修正時，delivery 在採用該次雙方接受時，
// 從已持久化的 state.accepted 把被接受的受眾簡報、accepted 原件、兩份審查原文、
// 稿件快照與口吻帳本複製成 create-once 快照，最後才寫 record 與 pointer。
// 圖卡 gate 以 delivery 同一份簽名契約離線重驗；不認任何人事後另寫的證明。
// 收據只宣稱「互審接受並採用了這些 bytes」，不宣稱 delivery 產生了它們。
// 0o444 與 create-once 是程式寫入契約，不是檔案系統不可偽造或作者身分證明。
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { signedDeliveryReview, verifiedFacts } from './delivery-review-signature.mjs'
import { SUPPORT, COPIES } from './delivery-proposal-files.mjs'
import { podcastAuthorRole } from './podcast-author-policy.mjs'
import { renderRevisionDiff, REVISION_DIFF_FILES } from './revision-diff.mjs'
import { baselineWitnessIssue } from './revision-baseline.mjs'
import { validateBoundMethodManifest } from './bound-method-snapshots.mjs'
import { checkpointBriefPolicy, normalizeCheckpointDocument } from './trading-checkpoint.mjs'
import { loadEpisodeContract } from './episode-contract.mjs'

export const AUDIENCE_BRIEF_REVISION_SCHEMA = 'audience-brief-revision/v1'
const POINTER_SCHEMA = 'audience-brief-revision-pointer/v1'
const HEX64 = /^[a-f0-9]{64}$/u
const REVIEW_ROLES = ['codex-review', 'claude-final-review']
const STEP_LABELS = ['claude-review', 'codex-review', 'claude-final-review']
const MAX_LINEAGE = 32
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
const digest = value => sha(JSON.stringify(value))
const pointerPath = ep => `${ep}/cowork/audience-brief-revision.json`
const revisionDir = ep => `${ep}/cowork/audience-brief-revisions`

// 所有修訂入口共用原checkpoint契約；無policy的已消費brief不追溯。
// 日期只取既有episode contract，不能用收據或提案自填的air_date改變policy。
export function validateAudienceRevisionCheckpoint({ root, ep, bytes, airDate }) {
  const context = { podcastDir: root, episodeArg: ep }
  if (checkpointBriefPolicy(context) === false) return
  const contract = loadEpisodeContract(context)
  if (airDate !== undefined && airDate !== contract.registry.air_date) throw Error('AUDIENCE_REVISION_AIR_DATE_DRIFT')
  normalizeCheckpointDocument(bytes, { ...context, kind: 'audience', airDate: contract.registry.air_date })
}

// Root-contained relative path; every component must exist as a non-symlink.
function safePath(root, relative, prefix = '') {
  if (typeof relative !== 'string' || !relative || path.isAbsolute(relative)
    || relative.split('/').some(part => !part || part === '.' || part === '..')
    || (prefix && !relative.startsWith(`${prefix}/`))) throw Error(`AUDIENCE_REVISION_PATH_INVALID ${relative}`)
  let cursor = root
  for (const part of relative.split('/')) {
    cursor = path.join(cursor, part)
    if (fs.lstatSync(cursor).isSymbolicLink()) throw Error(`AUDIENCE_REVISION_SYMLINK ${relative}`)
  }
  return cursor
}
function regularBytes(root, relative, prefix) {
  const file = safePath(root, relative, prefix)
  if (!fs.lstatSync(file).isFile()) throw Error(`AUDIENCE_REVISION_NOT_REGULAR ${relative}`)
  return fs.readFileSync(file)
}

// Atomic create-once: a crash leaves either no file or the complete bytes.
function createOnce(root, relative, bytes) {
  const file = path.join(root, relative)
  if (fs.existsSync(file)) {
    if (!regularBytes(root, relative).equals(bytes)) throw Error(`AUDIENCE_REVISION_CONFLICT ${relative}`)
  } else {
    const temporary = `${file}.${process.pid}.${crypto.randomUUID()}.tmp`
    fs.writeFileSync(temporary, bytes, { flag: 'wx', mode: 0o444 })
    try { fs.linkSync(temporary, file) } catch (error) {
      if (error.code !== 'EEXIST' || !regularBytes(root, relative).equals(bytes)) throw error
    } finally { fs.rmSync(temporary, { force: true }) }
  }
  return { path: relative, sha256: sha(bytes), bytes: bytes.length }
}

function readPointer(root, ep) {
  const relative = pointerPath(ep)
  if (!fs.existsSync(path.join(root, relative))) return null
  const pointer = JSON.parse(regularBytes(root, relative))
  if (pointer?.schema_version !== POINTER_SCHEMA || pointer.episode !== ep || !HEX64.test(pointer.sha256 ?? '')) {
    throw Error('AUDIENCE_REVISION_POINTER_INVALID')
  }
  safePath(root, pointer.path, revisionDir(ep))
  return pointer
}

const REVIEW_ROLE_SETS = [
  { author: 'claude-code', claude: 'same-model-second-read', codex: 'cross-model-independent-review' },
  { author: 'cowork', claude: 'second-session-review', codex: 'cross-model-independent-review' },
]
const SNAPSHOT_NAMES = ['broadcast-script.md', 'research-pack.md', 'title-and-description.md']
// The role set delivery used is fixed by the episode's author authority (registry slot_type/air_date).
function expectedRoles(root, ep) {
  const entry = JSON.parse(fs.readFileSync(path.join(root, 'episode-registry.json'), 'utf8')).episodes?.[ep]
  const author = podcastAuthorRole(entry)
  return REVIEW_ROLE_SETS.find(roles => roles.author === author)
}
const roundOf = (relative, ep, name, ext) => relative?.match(new RegExp(`^data/delivery-jobs/${ep}/${name}-(\\d+)\\.${ext}$`, 'u'))?.[1] ?? null

// Every original the accepted object points at, with the hash it declared.
function referencedInputs(accepted, ep, inputs) {
  const items = Object.entries(accepted.snapshot ?? {}).map(([source, declared]) => ({ source, declared }))
  // The two briefs the reviewer context was built from, so the context can be rebuilt offline.
  for (const phase of ['research', 'writing']) items.push({ source: `${ep}/cowork/brief.${phase}.json`, declared: inputs?.[`${ep}/cowork/brief.${phase}.json`] ?? null })
  // Bound method snapshots redirect source paths in the reviewer context; keep the manifest that did it.
  const manifest = `${ep}/cowork/method-snapshots/manifest.json`
  if (inputs?.[manifest]) items.push({ source: manifest, declared: inputs[manifest] })
  // A diff review compares against the rejected baseline round; keep its script and title snapshots.
  const scope = accepted.review_scope
  if ((scope?.diff !== undefined || scope?.mode === 'diff' || scope?.claude_mode === 'diff') && Number.isInteger(scope?.baseline_round)) {
    for (const name of ['broadcast-script.md', 'title-and-description.md']) items.push({ source: `data/delivery-jobs/${ep}/round-${scope.baseline_round}/snapshot/${name}`, declared: null })
  }
  if (accepted.reviewer_context?.path) items.push({ source: accepted.reviewer_context.path, declared: accepted.reviewer_context.sha256 })
  if (accepted.claude_memo) items.push({ source: accepted.claude_memo, declared: null })
  if (accepted.review_scope?.diff) items.push({ source: accepted.review_scope.diff, declared: accepted.review_scope.diff_sha256 })
  return items
}

// Mirrors what runDeliveryJob persists in state.accepted; anything less is not a delivery acceptance.
const PROPOSAL_FILES = JSON.stringify([...SUPPORT, ...Object.keys(COPIES)].sort())
function acceptedShapeIssue(accepted, ep, attempt, inputs, root) {
  if (accepted.review_mode !== 'post-writing-mutual-review') return 'review_mode 不是錄前互審'
  if (JSON.stringify(Object.keys(accepted.proposal ?? {}).sort()) !== PROPOSAL_FILES) return '採用提案檔案集合不是 delivery 的完整集合'
  if (JSON.stringify(accepted.review_roles) !== JSON.stringify(expectedRoles(root, ep))) return '角色紀錄不符合本集主筆身分'
  if (!Array.isArray(accepted.reviews) || accepted.reviews.length !== 2) return '缺兩份審查原文'
  const codexRound = roundOf(accepted.reviews[0], ep, 'codex-review', 'json')
  const claudeRound = roundOf(accepted.reviews[1], ep, 'claude-final', 'json')
  const memoRound = roundOf(accepted.claude_memo, ep, 'claude-review', 'md')
  if (!codexRound || codexRound !== claudeRound || codexRound !== memoRound) return '審查原文與 Claude 初讀不是同一輪 delivery 的 codex-review／claude-final／claude-review'
  if (codexRound !== String(attempt)) return '審查輪次與收據的 delivery attempt 不同'
  if (Number(ep.slice(2)) >= 58) {
    const names = Object.keys(accepted.snapshot ?? {}).map(file => file.split('/').pop()).sort()
    if (!accepted.reviewer_context?.path || JSON.stringify(names) !== JSON.stringify([...SNAPSHOT_NAMES].sort())) return '缺互審讀入契約或稿／研究包／標題三件快照'
    // Each snapshot must be the very version both reviewers signed and delivery adopted.
    for (const [canonical, staged] of Object.entries(COPIES)) {
      const key = Object.keys(accepted.snapshot).find(file => file.endsWith(`/snapshot/${staged}`))
      const adopted = accepted.proposal?.[canonical]?.after
      if (!adopted || accepted.snapshot[key] !== adopted || inputs?.[`${ep}/cowork/staged/${staged}`] !== adopted) return `${staged} 快照不是雙方採用的版本`
    }
  }
  return null
}
// delivery: when research-claude.md had no prior canonical, it is the exact Claude memo.
// Replays planReviewScope: a diff (Codex diff or Claude-only diff) must be rebuilt from a genuinely
// rejected baseline round record and the adopted snapshots, byte for byte.
function scopeIssue(accepted, codexReview, ep, fileBytes, baselineRecord) {
  const scope = accepted.review_scope
  if (!scope || !['full', 'diff'].includes(scope.mode)) return '審查範圍不合法'
  const diffNeeded = scope.mode === 'diff' || scope.claude_mode === 'diff'
  if (diffNeeded && (typeof scope.diff !== 'string' || !HEX64.test(scope.diff_sha256 ?? '') || !Array.isArray(scope.facts)
    || !Number.isInteger(scope.baseline_round))) return '審查範圍不合法：diff 審查缺差異依據'
  if (scope.diff !== undefined || diffNeeded) {
    try {
      const entry = baselineRecord(scope.baseline_round)
      const dir = `data/delivery-jobs/${ep}/round-${scope.baseline_round}`
      if (entry?.round !== scope.baseline_round) return 'diff 審查的基準不是真的被退回那一輪'
      // Same judgement delivery used to choose diff: every archived original verified, and a
      // rejecting original that names this baseline's snapshot fingerprint.
      const witnessIssue = baselineWitnessIssue({ ep, entry, read: fileBytes })
      if (witnessIssue) return witnessIssue
      const text = relative => { const raw = relative ? fileBytes(relative) : null; if (!raw) throw Error(`缺 ${relative}`); return raw }
      const oldTexts = {}, newTexts = {}
      for (const name of REVISION_DIFF_FILES) {
        const baselineFile = `${dir}/snapshot/${name}`
        const raw = text(baselineFile)
        if (entry.snapshot?.[baselineFile] !== sha(raw)) return 'diff 審查的基準快照與基準輪次紀錄不符'
        oldTexts[name] = raw.toString('utf8')
        newTexts[name] = text(Object.keys(accepted.snapshot ?? {}).find(file => file.endsWith(`/snapshot/${name}`))).toString('utf8')
      }
      const rendered = renderRevisionDiff({ ep, baseline: entry, oldTexts, newTexts })
      if (sha(Buffer.from(rendered.text)) !== scope.diff_sha256 || sha(text(scope.diff)) !== scope.diff_sha256) return 'diff 審查的 diff 原文與封存原件重建結果不同'
      if (JSON.stringify(rendered.facts) !== JSON.stringify(scope.facts)) return 'diff 審查的改動事實清單與封存前後快照不符'
    } catch (error) { return `diff 審查無法重建：${error.message}` }
  }
  return scope.mode === 'diff' && verifiedFacts(codexReview, scope.facts).length ? 'diff 審查的改動事實沒有逐一驗證' : null
}
function memoAdoptionIssue(accepted, memoBytes) {
  const item = accepted.proposal?.['research-claude.md']
  return item?.before === null && sha(memoBytes) !== item.after ? 'Claude 初讀原文不是被採用的 research-claude.md' : null
}
// The reviewer context must describe this episode (content, not just a hash).
function contextIssue(bytes, ep, inputs, fileBytes) {
  try {
    const context = JSON.parse(bytes)
    if (context.schema_version !== 'podcast-review-context/v1' || context.episode !== ep) return '互審讀入契約不是本集'
    // Rebuild exactly what delivery's reviewerContext derives (run-podcast-delivery-job.mjs) and compare whole.
    const manifestPath = `${ep}/cowork/method-snapshots/manifest.json`
    let methods = null
    if (inputs?.[manifestPath]) {
      const raw = fileBytes(manifestPath)
      if (!raw || sha(raw) !== inputs[manifestPath]) throw Error('方法快照紀錄與被審 inputs 不符')
      const research = fileBytes(`${ep}/cowork/brief.research.json`)
      const manifest = JSON.parse(raw)
      // Same contract readBoundMethodSnapshots enforces, plus each content-addressed snapshot's bytes.
      validateBoundMethodManifest({ manifest, brief: JSON.parse(research), briefSha256: inputs[`${ep}/cowork/brief.research.json`], episode: ep })
      for (const input of manifest.inputs) {
        const bytes = fileBytes(input.snapshot_path)
        if (!bytes || bytes.length !== input.bytes || sha(bytes) !== input.sha256) throw Error(`方法快照原件不符：${input.role}`)
      }
      methods = new Map(manifest.inputs.map(input => [input.role, input]))
    }
    const sourceIndex = new Map()
    const briefs = ['research', 'writing'].map(phase => {
      const relative = `${ep}/cowork/brief.${phase}.json`
      const raw = fileBytes(relative)
      if (!raw || !inputs?.[relative] || sha(raw) !== inputs[relative]) throw Error(`${phase} brief 與被審 inputs 不符`)
      const { required_inputs: requiredInputs, ...contract } = JSON.parse(raw)
      if (!Array.isArray(requiredInputs)) throw Error(`${phase} brief 沒有 required_inputs`)
      for (const { sha256, bytes: size, ...semantic } of requiredInputs) {
        const bound = methods?.get(semantic.role)
        if (bound) {
          if (semantic.path !== bound.source_path || sha256 !== bound.sha256 || size !== bound.bytes) throw Error(`方法快照與 brief 來源不符：${semantic.role}`)
          if (bound.snapshot_path !== semantic.path) { semantic.source_path = semantic.path; semantic.path = bound.snapshot_path }
        }
        const key = JSON.stringify(semantic)
        if (!sourceIndex.has(key)) sourceIndex.set(key, { ...semantic, phases: [] })
        sourceIndex.get(key).phases.push(phase)
      }
      return { phase, path: relative, sha256: inputs[relative], required_inputs_count: requiredInputs.length,
        required_inputs_sha256: digest(requiredInputs), contract }
    })
    const rebuilt = { schema_version: 'podcast-review-context/v1', episode: ep, briefs, source_index: [...sourceIndex.values()] }
    return JSON.stringify(context) === JSON.stringify(rebuilt) ? null : '互審讀入契約與封存 brief／方法快照重建結果不同'
  } catch (error) { return `互審讀入契約無法重建：${error.message}` }
}


function reviewFinishedAt(accepted) {
  const steps = accepted.model_steps
  if (!Array.isArray(steps) || JSON.stringify(steps.map(step => step.label)) !== JSON.stringify(STEP_LABELS)) return NaN
  let previous = -Infinity
  for (const step of steps) {
    const start = Date.parse(step.started_at), end = Date.parse(step.finished_at)
    if (step.code !== 0 || Number.isNaN(start) || Number.isNaN(end) || start < previous || end < start) return NaN
    previous = end
  }
  return previous
}

// Offline replay of the delivery acceptance from snapshots only (never current staged files).
function checkAcceptance(root, ep, record, dir) {
  const acceptance = record.acceptance ?? {}
  const acceptedBytes = regularBytes(root, acceptance.accepted_snapshot?.path, dir)
  if (sha(acceptedBytes) !== acceptance.accepted_snapshot.sha256) throw Error('accepted 快照不符')
  const accepted = JSON.parse(acceptedBytes)
  if (digest(accepted) !== acceptance.accepted_sha256 || accepted.subject !== acceptance.subject
    || !HEX64.test(acceptance.subject ?? '')) throw Error('accepted 原件與 digest／subject 不符')
  if (digest({ inputs: acceptance.inputs, proposal: accepted.proposal }) !== acceptance.subject) throw Error('採用 subject 無法由收據重算')
  const shape = acceptedShapeIssue(accepted, ep, record.producer?.attempt, acceptance.inputs, root)
  if (shape) throw Error(shape)
  const expectedInputs = referencedInputs(accepted, ep, acceptance.inputs)
  const archived = acceptance.inputs_snapshots ?? []
  // Offline replays read archived copies only, never current staged files.
  const archivedFile = relative => {
    const item = archived.find(entry => entry.source_path === relative)
      ?? (acceptance.baseline_reviews ?? []).find(entry => entry.source_path === relative)
    if (item) {
      const raw = regularBytes(root, item.path, dir)
      if (sha(raw) !== item.sha256) throw Error(`封存原件快照不符：${relative}`)
      return raw
    }
    // Method snapshots are content-addressed (<sha256>.bin, verified by hash by the caller).
    return /^ep\d+\/cowork\/method-snapshots\/[a-f0-9]{64}\.bin$/u.test(relative ?? '') ? regularBytes(root, relative) : null
  }
  if (archived.length !== expectedInputs.length) throw Error('當輪原件封存數量不符')
  expectedInputs.forEach(({ source, declared }, index) => {
    const item = archived[index]
    if (item?.source_path !== source || (declared && item.sha256 !== declared)) throw Error(`當輪原件與 accepted 宣告不符：${source}`)
    const bytes = regularBytes(root, item.path, dir)
    if (sha(bytes) !== item.sha256) throw Error(`當輪原件快照不符：${source}`)
    if (source === accepted.reviewer_context?.path) {
      // Rebuild from the archived briefs only, never the current staged files.
      const problem = contextIssue(bytes, ep, acceptance.inputs, archivedFile)
      if (problem) throw Error(problem)
    }
    if (source === accepted.claude_memo && memoAdoptionIssue(accepted, bytes)) throw Error(memoAdoptionIssue(accepted, bytes))
  })
  let scriptFile = null, candidateReceipt = null
  if (Number(ep.slice(2)) >= 59) {
    const script = acceptance.script_snapshot, voice = acceptance.voice_candidates_snapshot
    const scriptSource = Object.keys(accepted.snapshot ?? {}).find(file => file.endsWith('/snapshot/broadcast-script.md'))
    if (!script || !voice || !scriptSource || script.source_path !== scriptSource || accepted.snapshot[scriptSource] !== script.sha256
      || voice.source_path !== accepted.voice_candidates?.path || voice.sha256 !== accepted.voice_candidates?.sha256) throw Error('稿件快照或口吻帳本與 accepted 不符')
    scriptFile = safePath(root, script.path, dir)
    if (sha(fs.readFileSync(scriptFile)) !== script.sha256) throw Error('稿件快照不符')
    candidateReceipt = { file: safePath(root, voice.path, dir), sha256: voice.sha256 }
  }
  const reviews = acceptance.reviews ?? []
  if (reviews.length !== 2) throw Error('缺 Codex 與 Claude 兩方審查')
  reviews.forEach((review, index) => {
    if (review.role !== REVIEW_ROLES[index] || review.source_path !== accepted.reviews[index]) throw Error(`審查角色／來源不符：${review.role}`)
    const file = safePath(root, review.path, dir)
    if (sha(fs.readFileSync(file)) !== review.sha256) throw Error(`審查原文快照不符：${review.role}`)
    if (!signedDeliveryReview(file, acceptance.subject, ep, scriptFile, candidateReceipt, accepted.review_scope)) throw Error(`審查原文未通過 delivery 簽名契約：${review.role}`)
  })
  const baselineArchive = acceptance.baseline_round_record
  const baselineRecord = round => {
    if (!baselineArchive) return null
    const raw = regularBytes(root, baselineArchive.path, dir)
    if (sha(raw) !== baselineArchive.sha256) throw Error('基準輪次紀錄快照不符')
    const entry = JSON.parse(raw)
    return entry?.round === round ? entry : null
  }
  // The archived baseline originals are exactly the ones the baseline round record lists, no extras.
  const baselineSources = (acceptance.baseline_reviews ?? []).map(item => item.source_path).sort()
  const listed = baselineArchive ? Object.keys(baselineRecord(accepted.review_scope?.baseline_round)?.archived_reviews ?? {}).sort() : []
  if (JSON.stringify(baselineSources) !== JSON.stringify(listed)) throw Error('基準審查原文封存與基準輪次紀錄不符')
  const scopeProblem = scopeIssue(accepted, JSON.parse(regularBytes(root, reviews[0].path, dir)), ep, archivedFile, baselineRecord)
  if (scopeProblem) throw Error(scopeProblem)
  const finished = reviewFinishedAt(accepted)
  if (Number.isNaN(finished) || finished !== Date.parse(acceptance.review_finished_at)) throw Error('三階段審查執行紀錄不符')
  return accepted
}

// delivery 呼叫點：雙方接受已複驗、仍持 writer guard、採用該次 accepted 的當輪。
export function recordAudienceBriefRevision({ root, ep, airDate, accepted, acceptedSha256, inputs, attempt, clock = () => new Date(),
  prepared = null, onPrepared = () => {}, rounds = [], sourceEffect = effect => effect() }) {
  const promotionPath = `${ep}/cowork/audience-brief-promotion.json`
  const audiencePath = `${ep}/audience-brief.json`
  const item = accepted?.proposal?.['audience-brief.json']
  if (!item || !fs.existsSync(path.join(root, promotionPath))) return null
  const promotionBytes = regularBytes(root, promotionPath)
  const promotion = JSON.parse(promotionBytes)
  const audienceBytes = regularBytes(root, audiencePath)
  validateAudienceRevisionCheckpoint({ root, ep, bytes: audienceBytes, airDate })
  const audienceSha = sha(audienceBytes)
  if (audienceSha !== item.after) throw Error('AUDIENCE_REVISION_ADOPTED_MISMATCH')
  if (promotion.canonical?.sha256 === audienceSha) return null
  const reviewFiles = accepted.reviews ?? []
  const shapeIssue = acceptedShapeIssue(accepted, ep, attempt, inputs, root)
    ?? (accepted.claude_memo ? memoAdoptionIssue(accepted, regularBytes(root, accepted.claude_memo)) : null)
    ?? (accepted.reviews?.[0] ? scopeIssue(accepted, JSON.parse(regularBytes(root, accepted.reviews[0])), ep, relative => {
      try { return regularBytes(root, relative) } catch { return null }
    }, round => (Array.isArray(rounds) ? rounds : []).find(entry => entry?.round === round) ?? null) : null)
  if (shapeIssue) throw Error(`AUDIENCE_REVISION_REVIEW_INVALID ${shapeIssue}`)
  if (digest(accepted) !== acceptedSha256 || digest({ inputs, proposal: accepted.proposal }) !== accepted.subject) throw Error('AUDIENCE_REVISION_SUBJECT_MISMATCH')
  const finished = reviewFinishedAt(accepted)
  if (Number.isNaN(finished)) throw Error('AUDIENCE_REVISION_REVIEW_INVALID')
  // A unit correction and a review revision are never chained: the correction's own source and
  // corrected bytes cannot be re-verified offline, so the combination is refused (owner decision needed).
  if (fs.existsSync(path.join(root, `${ep}/cowork/audience-brief-correction.json`))) throw Error('AUDIENCE_REVISION_CORRECTION_UNSUPPORTED')

  const dir = `${revisionDir(ep)}/${audienceSha}-${accepted.subject}`
  const recordPath = `${dir}/record.json`
  const previous = readPointer(root, ep)
  if (previous && previous.path === recordPath) {
    // Same version again: re-verify the whole archive before handing the old record back.
    const again = verifyRecordChain(root, ep, recordPath, previous.sha256, { airDate })
    if (!again.ok || JSON.parse(regularBytes(root, recordPath, dir)).acceptance?.accepted_sha256 !== acceptedSha256) {
      throw Error(`AUDIENCE_REVISION_CONFLICT ${again.issues?.join('；') ?? 'accepted 不同'}`)
    }
    return { path: previous.path, sha256: previous.sha256 }
  }
  fs.mkdirSync(path.join(root, dir), { recursive: true })
  safePath(root, dir)
  const snapshot = (name, bytes, extra = {}) => ({ ...extra, ...createOnce(root, `${dir}/${name}`, bytes) })
  const scriptSource = Object.keys(accepted.snapshot ?? {}).find(file => file.endsWith('/snapshot/broadcast-script.md'))
  const voiceSource = accepted.voice_candidates?.path
  const reviews = reviewFiles.map((source, index) => snapshot(`review-${index}.json`, regularBytes(root, source), { role: REVIEW_ROLES[index], source_path: source }))
  const diffScope = accepted.review_scope
  const baselineEntry = Number.isInteger(diffScope?.baseline_round)
    && (diffScope?.diff !== undefined || diffScope?.mode === 'diff' || diffScope?.claude_mode === 'diff')
    ? (Array.isArray(rounds) ? rounds : []).find(entry => entry?.round === diffScope.baseline_round) ?? null : null
  const inputsSnapshots = referencedInputs(accepted, ep, inputs).map(({ source, declared }, index) => {
    const bytes = regularBytes(root, source)
    if (declared && sha(bytes) !== declared) throw Error(`AUDIENCE_REVISION_INPUT_DRIFT ${source}`)
    const contextProblem = source === accepted.reviewer_context?.path ? contextIssue(bytes, ep, inputs, relative => regularBytes(root, relative)) : null
    if (contextProblem) throw Error(`AUDIENCE_REVISION_REVIEW_INVALID ${contextProblem}`)
    return snapshot(`input-${index}-${path.posix.basename(source)}`, bytes, { source_path: source })
  })
  // Commit protocol without a second intent file: delivery persists the expected
  // record SHA and time (onPrepared) before the record exists, so a crash retry
  // rebuilds the same bytes and an unexplained record is never re-claimed.
  const expected = prepared?.path === recordPath ? prepared : null
  if (fs.existsSync(path.join(root, recordPath))) {
    if (!expected || sha(regularBytes(root, recordPath, dir)) !== expected.sha256) throw Error('AUDIENCE_REVISION_ORPHAN record 存在但沒有對應的預期紀錄')
  } else {
    const recordedAt = expected ? new Date(expected.recorded_at) : clock()
    if (!(finished <= recordedAt.getTime())) throw Error('AUDIENCE_REVISION_TIME_ORDER')
    const record = {
      schema_version: AUDIENCE_BRIEF_REVISION_SCHEMA, episode: ep, air_date: airDate,
      producer: { lane: 'run-podcast-delivery-job', attempt },
      promotion: { path: promotionPath, sha256: sha(promotionBytes), bytes: promotionBytes.length,
        canonical_sha256: promotion.canonical?.sha256 ?? null, promoted_at: promotion.promoted_at ?? null },
      correction: null,
      author_authority: { role: expectedRoles(root, ep)?.author ?? null },
      previous_revision: previous ? { path: previous.path, sha256: previous.sha256 } : null,
      audience: { path: audiencePath, sha256: audienceSha, bytes: audienceBytes.length, snapshot: snapshot('audience-brief.json', audienceBytes) },
      acceptance: {
        subject: accepted.subject, accepted_sha256: acceptedSha256, inputs,
        accepted_snapshot: snapshot('accepted.json', Buffer.from(JSON.stringify(accepted))),
        reviews,
        script_snapshot: scriptSource ? snapshot('broadcast-script.md', regularBytes(root, scriptSource), { source_path: scriptSource }) : null,
        voice_candidates_snapshot: voiceSource ? snapshot('voice-candidates.json', regularBytes(root, voiceSource), { source_path: voiceSource }) : null,
        inputs_snapshots: inputsSnapshots,
        baseline_reviews: Object.entries(baselineEntry?.archived_reviews ?? {}).map(([source, declared], index) => {
          const bytes = regularBytes(root, source)
          if (sha(bytes) !== declared) throw Error(`AUDIENCE_REVISION_INPUT_DRIFT ${source}`)
          return snapshot(`baseline-review-${index}${path.posix.extname(source)}`, bytes, { source_path: source })
        }),
        baseline_round_record: Number.isInteger(accepted.review_scope?.baseline_round)
          && (accepted.review_scope?.diff !== undefined || accepted.review_scope?.mode === 'diff' || accepted.review_scope?.claude_mode === 'diff')
          ? snapshot('baseline-round.json', Buffer.from(JSON.stringify((rounds ?? []).find(entry => entry?.round === accepted.review_scope.baseline_round) ?? null)))
          : null,
        review_finished_at: new Date(finished).toISOString(),
      },
      recorded_at: recordedAt.toISOString(),
    }
    const bytes = Buffer.from(`${JSON.stringify(record, null, 2)}\n`)
    if (expected && sha(bytes) !== expected.sha256) throw Error('AUDIENCE_REVISION_ORPHAN 重建結果與預期紀錄不同')
    if (!expected) onPrepared({ path: recordPath, sha256: sha(bytes), recorded_at: record.recorded_at })
    sourceEffect(() => createOnce(root, recordPath, bytes))
  }
  const recordSha = sha(regularBytes(root, recordPath, dir))
  const result = verifyRecordChain(root, ep, recordPath, recordSha)
  if (!result.ok) throw Error(`AUDIENCE_REVISION_SELF_CHECK ${result.issues.join('；')}`)
  const temporary = path.join(root, `${pointerPath(ep)}.${process.pid}.tmp`)
  sourceEffect(() => {
    fs.writeFileSync(temporary, `${JSON.stringify({ schema_version: POINTER_SCHEMA, episode: ep, path: recordPath, sha256: recordSha }, null, 2)}\n`, { flag: 'wx' })
    fs.renameSync(temporary, path.join(root, pointerPath(ep)))
  })
  return { path: recordPath, sha256: recordSha }
}

// Content-addressed method snapshots the reviewer context was redirected to; bound into card sources.
function methodSnapshotFiles(root, ep, record, dir) {
  const manifest = (record.acceptance?.inputs_snapshots ?? []).find(item => item.source_path === `${ep}/cowork/method-snapshots/manifest.json`)
  if (!manifest) return []
  return (JSON.parse(regularBytes(root, manifest.path, dir)).inputs ?? []).map(input => input.snapshot_path)
}

function verifyRecordChain(root, ep, recordPath, recordSha, { airDate, current = true } = {}) {
  const files = []
  const visited = new Set()
  let promotionSha = null
  let later = null
  let ref = { path: recordPath, sha256: recordSha }
  let first = null
  try {
    for (let depth = 0; ref; depth++) {
      if (depth >= MAX_LINEAGE || visited.has(ref.path)) throw Error('修訂來源鏈過長或循環')
      visited.add(ref.path)
      const recordBytes = regularBytes(root, ref.path, revisionDir(ep))
      if (!HEX64.test(ref.sha256 ?? '') || sha(recordBytes) !== ref.sha256) throw Error('修訂收據與參照 SHA 不符')
      const dir = path.posix.dirname(ref.path)
      const record = JSON.parse(recordBytes)
      if (record.schema_version !== AUDIENCE_BRIEF_REVISION_SCHEMA || record.episode !== ep
        || record.producer?.lane !== 'run-podcast-delivery-job' || !Number.isInteger(record.producer?.attempt)
        || (airDate && record.air_date !== airDate)) throw Error('收據 schema／集數／產生者不符')
      if (dir !== `${revisionDir(ep)}/${record.audience?.sha256}-${record.acceptance?.subject}`) throw Error('收據目錄與內容身分不符')
      if (first && JSON.stringify(record.promotion) !== JSON.stringify(first.promotion)) throw Error('來源鏈的升格原件不一致')
      promotionSha = record.promotion?.sha256
      if (!(Date.parse(record.acceptance?.review_finished_at) > Date.parse(record.promotion?.promoted_at))) throw Error('審查早於升格')
      const recordedAt = Date.parse(record.recorded_at)
      if (Number.isNaN(recordedAt) || (later !== null && !(recordedAt < later))) throw Error('來源鏈時間順序不符')
      later = recordedAt
      const snap = record.audience?.snapshot
      if (sha(regularBytes(root, snap?.path, dir)) !== record.audience.sha256 || snap.sha256 !== record.audience.sha256) throw Error('受眾簡報快照不符')
      validateAudienceRevisionCheckpoint({ root, ep, bytes: regularBytes(root, snap.path, dir), airDate: record.air_date })
      checkAcceptance(root, ep, record, dir)
      if (record.acceptance.accepted_snapshot && JSON.parse(regularBytes(root, record.acceptance.accepted_snapshot.path, dir)).proposal?.['audience-brief.json']?.after !== record.audience.sha256) throw Error('採用提案未包含這一版受眾簡報')
      if (!(Date.parse(record.acceptance.review_finished_at) <= recordedAt)) throw Error('審查完成晚於記錄')
      if (record.correction !== null) throw Error('單位更正與送審修訂不得同鏈')
      if (record.author_authority?.role !== expectedRoles(root, ep)?.author) throw Error('收據記錄的主筆身分與本集不符')
      files.push(ref.path, snap.path, record.acceptance.accepted_snapshot.path, ...record.acceptance.reviews.map(review => review.path),
        ...(record.acceptance.inputs_snapshots ?? []).map(item => item.path),
        ...[record.acceptance.script_snapshot?.path, record.acceptance.voice_candidates_snapshot?.path, record.acceptance.baseline_round_record?.path].filter(Boolean),
        ...(record.acceptance.baseline_reviews ?? []).map(item => item.path),
        ...methodSnapshotFiles(root, ep, record, dir))
      first ??= record
      ref = record.previous_revision
    }
    if (current) {
      const promotionPath = `${ep}/cowork/audience-brief-promotion.json`
      const promotionBytes = regularBytes(root, promotionPath)
      const promotion = JSON.parse(promotionBytes)
      if (first.promotion?.path !== promotionPath || first.promotion.sha256 !== sha(promotionBytes) || first.promotion.bytes !== promotionBytes.length
        || first.promotion.canonical_sha256 !== promotion.canonical?.sha256 || first.promotion.promoted_at !== promotion.promoted_at) throw Error('升格收據與修訂收據不一致')
      if (!(Date.parse(first.acceptance.review_finished_at) > Date.parse(promotion.promoted_at))) throw Error('審查早於升格')
      const audienceBytes = regularBytes(root, `${ep}/audience-brief.json`)
      if (first.audience.path !== `${ep}/audience-brief.json` || first.audience.sha256 !== sha(audienceBytes)
        || first.audience.bytes !== audienceBytes.length) throw Error('目前受眾簡報不是收據採用的那一版')
    }
    return { ok: true, recordedAt: first.recorded_at, files }
  } catch (error) {
    return { ok: false, issues: [error.message] }
  }
}

// 圖卡 gate：逐檔重算，任一不符就不認；回傳記錄時間供錄後保護比對。
export function verifyAudienceBriefRevision(root, ep, { airDate } = {}) {
  try {
    const pointer = readPointer(root, ep)
    if (!pointer) return { ok: false, issues: ['缺送審修訂收據'] }
    const result = verifyRecordChain(root, ep, pointer.path, pointer.sha256, { airDate })
    return result.ok ? { ...result, files: [pointerPath(ep), ...result.files] } : result
  } catch (error) {
    return { ok: false, issues: [error.message] }
  }
}

// cardSourceSnapshot 綁目前採用收據的完整證據閉包（含來源鏈）；不綁整個歷史目錄。
export function audienceBriefRevisionFiles(root, ep) {
  if (!fs.existsSync(path.join(root, pointerPath(ep)))) return []
  const result = verifyAudienceBriefRevision(root, ep)
  return result.ok ? result.files : [pointerPath(ep)]
}
